import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  computeRoomAvailability,
  detectTimetableConflicts,
  findConflictingEntriesForSlot,
  normalizeTimeString,
  parseTimeToMinutes,
} from './shared/availability.ts';
import type { AuthUser, DayOfWeek, RoomType, TimetableEntry, UserRole } from './shared/types.ts';
import {
  createPortalToken,
  extractBearerToken,
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { parseTimetableCsv, parseTimetablePdfBuffer } from './server/pdfParser.ts';
import { createUserSupabaseClient, hasOtpAuthMethod, supabaseAdmin } from './server/supabase.ts';
import {
  dayLabelToNumber,
  ensureSupabaseSeeded,
  fetchUniversityFromSupabase,
  floorLabelToNumber,
  resetSupabaseToSeed,
} from './server/supabaseSeed.ts';

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');

function ensureUploadsDir(): void {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

async function resolveCourseId(
  client: ReturnType<typeof createUserSupabaseClient>,
  subjectName: string,
): Promise<string | null> {
  const clean = subjectName.trim();
  if (!clean) return null;
  const { data: existing } = await client
    .from('courses')
    .select('id')
    .ilike('course_name', clean)
    .limit(1)
    .maybeSingle();
  if (existing?.id) return existing.id;

  const code = clean.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || clean;
  const { data: created, error } = await client
    .from('courses')
    .insert({ course_code: code, course_name: clean })
    .select('id')
    .single();
  if (error) return null;
  return created?.id ?? null;
}

async function startServer() {
  ensureUploadsDir();
  try {
    await ensureSupabaseSeeded();
  } catch (err) {
    console.error(
      'Initial Supabase seed check warning:',
      err instanceof Error ? err.message : err,
    );
  }

  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'SpaceSlot', backend: 'supabase' });
  });

  // --- Supabase Session & Role Verification Endpoints ---
  app.post('/api/auth/session/admin-otp', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Supabase session token required.' });
      return;
    }

    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userData?.user || !userData.user.email) {
      res.status(401).json({ error: 'Invalid or expired OTP session.' });
      return;
    }

    if (!userData.user.email_confirmed_at) {
      res.status(403).json({
        error: 'Email address must be verified via OTP before accessing SpaceSlot.',
      });
      return;
    }

    if (!hasOtpAuthMethod(token)) {
      res.status(403).json({
        error: 'Admin access requires 6-digit Email OTP verification.',
      });
      return;
    }

    const supaUser = userData.user;
    const { data: existingProfile } = await supabaseAdmin
      .from('profiles')
      .select('full_name')
      .eq('id', supaUser.id)
      .maybeSingle();

    const defaultName =
      existingProfile?.full_name ||
      (supaUser.user_metadata?.full_name as string | undefined) ||
      supaUser.email!.split('@')[0];

    const { data: upserted, error: upsertErr } = await supabaseAdmin
      .from('profiles')
      .upsert(
        {
          id: supaUser.id,
          email: supaUser.email!.toLowerCase(),
          full_name: defaultName,
          role: 'admin',
        },
        { onConflict: 'id' },
      )
      .select('id, full_name, email, role')
      .single();

    if (upsertErr || !upserted) {
      res.status(500).json({ error: upsertErr?.message || 'Unable to activate Admin profile.' });
      return;
    }

    const user: AuthUser = {
      id: upserted.id,
      name: upserted.full_name || upserted.email || 'Admin',
      email: upserted.email || supaUser.email!,
      role: 'admin',
    };
    res.json({ user });
  });

  // Faculty (Name + Password) & Student (Name) Portal Login (no dummy DB users created)
  app.post('/api/auth/portal-session', (req, res) => {
    const { role, name, password } = req.body as {
      role?: string;
      name?: string;
      password?: string;
    };
    if (role !== 'faculty' && role !== 'student') {
      res.status(400).json({
        error: 'Portal login is only available for Faculty or Student roles.',
      });
      return;
    }

    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) {
      res.status(400).json({
        error: role === 'faculty' ? 'Faculty name is required.' : 'Student name is required.',
      });
      return;
    }

    if (role === 'faculty') {
      const hasPassword = typeof password === 'string' && password.trim().length > 0;
      if (!hasPassword) {
        res.status(400).json({
          error: 'Password is required for Faculty login.',
        });
        return;
      }
    }

    const token = createPortalToken(role, cleanName);
    const user: AuthUser = {
      id: `portal-${role}`,
      name: cleanName,
      email: '',
      role,
    };
    res.json({ token, user });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // --- Shared University Data & Availability ---
  app.get('/api/university', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const isAdmin = req.authUser!.role === 'admin' && !req.isPortalSession && Boolean(req.accessToken);
      const isStudent = req.authUser!.role === 'student';
      const client = isAdmin ? createUserSupabaseClient(req.accessToken!) : supabaseAdmin;
      const db = await fetchUniversityFromSupabase(client, isAdmin);
      res.json({
        blocks: db.blocks,
        rooms: db.rooms,
        sections: isStudent ? [] : db.sections,
        timetables: isStudent ? [] : db.timetables,
        sourceDocuments: isStudent ? [] : db.sourceDocuments,
        faculty: isAdmin ? db.faculty : [],
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load university data.',
      });
    }
  });

  app.get('/api/availability', requireAuth, async (req: AuthenticatedRequest, res) => {
    const date = String(req.query.date ?? '').trim();
    const startTime = normalizeTimeString(String(req.query.startTime ?? '08:30'));
    const endTime = normalizeTimeString(String(req.query.endTime ?? '09:25'));
    const blockId = String(req.query.blockId ?? '').trim();
    const floor = String(req.query.floor ?? '').trim();
    const rawRoomType = String(req.query.roomType ?? '').trim();
    const roomType = req.authUser!.role === 'student' ? 'Classroom' : rawRoomType;
    const q = String(req.query.q ?? '').trim().toLowerCase();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required.' });
      return;
    }

    const startMin = parseTimeToMinutes(startTime);
    const endMin = parseTimeToMinutes(endTime);
    if (Number.isNaN(startMin) || Number.isNaN(endMin) || endMin <= startMin) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }

    try {
      const isAdmin = req.authUser!.role === 'admin' && !req.isPortalSession && Boolean(req.accessToken);
      const client = isAdmin ? createUserSupabaseClient(req.accessToken!) : supabaseAdmin;
      const db = await fetchUniversityFromSupabase(client, isAdmin);
      const { day, items } = computeRoomAvailability({
        rooms: db.rooms,
        timetables: db.timetables,
        date,
        startTime,
        endTime,
      });

      const filtered = items.filter((item) => {
        if (blockId && item.room.blockId !== blockId) return false;
        if (floor && item.room.floor !== floor) return false;
        if (roomType) {
          if (roomType === 'teaching') {
            if (!item.room.isTeachable) return false;
          } else if (item.room.roomType !== roomType) {
            return false;
          }
        }
        if (q) {
          const hay = `${item.room.blockName} ${item.room.roomNumber} ${item.room.label} ${item.room.floor} ${item.room.roomType}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const summary = {
        total: filtered.length,
        available: filtered.filter((i) => i.status === 'available').length,
        occupied: filtered.filter((i) => i.status === 'occupied' || i.status === 'conflict').length,
        nonTeaching: filtered.filter((i) => i.status === 'non_teaching').length,
        conflicts: filtered.filter((i) => i.status === 'conflict').length,
      };

      res.json({ date, day, startTime, endTime, summary, items: filtered });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to compute availability.',
      });
    }
  });

  app.get('/api/rooms/:roomId/schedule', requireAuth, requireRole(['admin', 'faculty']), async (req: AuthenticatedRequest, res) => {
    try {
      const isAdmin = req.authUser!.role === 'admin' && !req.isPortalSession && Boolean(req.accessToken);
      const client = isAdmin ? createUserSupabaseClient(req.accessToken!) : supabaseAdmin;
      const db = await fetchUniversityFromSupabase(client, isAdmin);
      const room = db.rooms.find((r) => r.id === req.params.roomId);
      if (!room) {
        res.status(404).json({ error: 'Room not found.' });
        return;
      }
      const entries = db.timetables
        .filter((t) => t.roomId === room.id)
        .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
      res.json({ room, entries });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch room schedule.',
      });
    }
  });

  app.get('/uploads/:fileName', requireAuth, (req, res) => {
    const safeName = path.basename(req.params.fileName);
    const fullPath = path.resolve(UPLOADS_DIR, safeName);
    if (!fullPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Uploaded file not found.' });
      return;
    }
    res.sendFile(fullPath);
  });

  // --- Admin: Conflicts ---
  app.get('/api/admin/conflicts', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    try {
      const client = createUserSupabaseClient(req.accessToken!);
      const db = await fetchUniversityFromSupabase(client, true);
      const conflicts = detectTimetableConflicts(db.rooms, db.timetables);
      res.json({ conflicts });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to audit conflicts.',
      });
    }
  });

  // --- Admin: Blocks & Floors ---
  app.post('/api/admin/blocks', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const { name, floors } = req.body as { name?: string; floors?: string[] };
    const cleanName = name?.trim();
    if (!cleanName) {
      res.status(400).json({ error: 'Block name is required.' });
      return;
    }

    const client = createUserSupabaseClient(req.accessToken!);
    const { data: existing } = await client
      .from('blocks')
      .select('id')
      .ilike('block_name', cleanName)
      .maybeSingle();
    if (existing) {
      res.status(409).json({ error: 'A block with this name already exists.' });
      return;
    }

    const { data: block, error: bErr } = await client
      .from('blocks')
      .insert({ block_name: cleanName })
      .select('id, block_name')
      .single();
    if (bErr || !block) {
      res.status(403).json({ error: bErr?.message || 'Failed to create block.' });
      return;
    }

    const floorLabels =
      Array.isArray(floors) && floors.length > 0
        ? floors.map((f) => f.trim()).filter(Boolean)
        : ['Ground Floor'];
    const uniqueNums = Array.from(new Set(floorLabels.map(floorLabelToNumber)));
    await client
      .from('floors')
      .insert(uniqueNums.map((num) => ({ block_id: block.id, floor_number: num })));

    res.status(201).json({
      block: { id: block.id, name: block.block_name, floors: floorLabels },
    });
  });

  app.put('/api/admin/blocks/:id', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const { name, floors } = req.body as { name?: string; floors?: string[] };
    const client = createUserSupabaseClient(req.accessToken!);

    if (name?.trim()) {
      const { error: uErr } = await client
        .from('blocks')
        .update({ block_name: name.trim() })
        .eq('id', req.params.id);
      if (uErr) {
        res.status(403).json({ error: uErr.message });
        return;
      }
    }

    if (Array.isArray(floors)) {
      const desiredNums = Array.from(new Set(floors.map((f) => floorLabelToNumber(f))));
      if (desiredNums.length === 0) {
        res.status(400).json({ error: 'At least one floor is required.' });
        return;
      }
      const { data: currentFloors } = await client
        .from('floors')
        .select('id, floor_number')
        .eq('block_id', req.params.id);
      const existingNums = new Set((currentFloors ?? []).map((f) => f.floor_number));

      const toAdd = desiredNums.filter((n) => !existingNums.has(n));
      if (toAdd.length > 0) {
        await client
          .from('floors')
          .insert(toAdd.map((n) => ({ block_id: req.params.id, floor_number: n })));
      }

      const toRemove = (currentFloors ?? []).filter((f) => !desiredNums.includes(f.floor_number));
      for (const fl of toRemove) {
        const { count } = await client
          .from('rooms')
          .select('id', { count: 'exact', head: true })
          .eq('floor_id', fl.id);
        if ((count ?? 0) > 0) {
          res.status(409).json({
            error: `Cannot remove floor ${fl.floor_number} while rooms are still assigned to it.`,
          });
          return;
        }
        await client.from('floors').delete().eq('id', fl.id);
      }
    }

    res.json({ ok: true });
  });

  app.delete('/api/admin/blocks/:id', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const client = createUserSupabaseClient(req.accessToken!);
    const { data: blockFloors } = await client
      .from('floors')
      .select('id')
      .eq('block_id', req.params.id);
    const floorIds = (blockFloors ?? []).map((f) => f.id);
    if (floorIds.length > 0) {
      const { count } = await client
        .from('rooms')
        .select('id', { count: 'exact', head: true })
        .in('floor_id', floorIds);
      if ((count ?? 0) > 0) {
        res.status(409).json({ error: 'Remove all rooms in this block before deleting it.' });
        return;
      }
      await client.from('floors').delete().eq('block_id', req.params.id);
    }
    const { error } = await client.from('blocks').delete().eq('id', req.params.id);
    if (error) {
      res.status(403).json({ error: error.message });
      return;
    }
    res.json({ ok: true });
  });

  // --- Admin: Rooms ---
  app.post('/api/admin/rooms', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const { blockId, floor, roomNumber, label, roomType } = req.body as {
      blockId?: string;
      floor?: string;
      roomNumber?: string;
      label?: string;
      roomType?: RoomType;
    };
    if (!blockId || !floor?.trim() || !roomNumber?.trim() || !label?.trim() || !roomType) {
      res.status(400).json({ error: 'Block, floor, room number, label, and room type are required.' });
      return;
    }

    const client = createUserSupabaseClient(req.accessToken!);
    const floorNum = floorLabelToNumber(floor);
    let { data: floorRow } = await client
      .from('floors')
      .select('id')
      .eq('block_id', blockId)
      .eq('floor_number', floorNum)
      .maybeSingle();

    if (!floorRow) {
      const { data: createdFloor, error: flErr } = await client
        .from('floors')
        .insert({ block_id: blockId, floor_number: floorNum })
        .select('id')
        .single();
      if (flErr || !createdFloor) {
        res.status(403).json({ error: flErr?.message || 'Unable to create floor.' });
        return;
      }
      floorRow = createdFloor;
    }

    const { data: room, error: rErr } = await client
      .from('rooms')
      .insert({
        floor_id: floorRow.id,
        room_number: roomNumber.trim(),
        room_type: roomType,
        facilities: [label.trim()],
      })
      .select('id, room_number, room_type, facilities')
      .single();

    if (rErr || !room) {
      res.status(403).json({ error: rErr?.message || 'Unable to create room.' });
      return;
    }

    res.status(201).json({ room });
  });

  app.put('/api/admin/rooms/:id', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const { floor, roomNumber, label, roomType } = req.body as {
      floor?: string;
      roomNumber?: string;
      label?: string;
      roomType?: RoomType;
    };
    const client = createUserSupabaseClient(req.accessToken!);

    const { data: currentRoom } = await client
      .from('rooms')
      .select('id, floor_id')
      .eq('id', req.params.id)
      .maybeSingle();
    if (!currentRoom) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }

    let nextFloorId = currentRoom.floor_id;
    if (floor?.trim()) {
      const { data: curFl } = await client
        .from('floors')
        .select('block_id')
        .eq('id', currentRoom.floor_id)
        .single();
      if (curFl) {
        const flNum = floorLabelToNumber(floor);
        let { data: targetFl } = await client
          .from('floors')
          .select('id')
          .eq('block_id', curFl.block_id)
          .eq('floor_number', flNum)
          .maybeSingle();
        if (!targetFl) {
          const { data: insertedFl } = await client
            .from('floors')
            .insert({ block_id: curFl.block_id, floor_number: flNum })
            .select('id')
            .single();
          targetFl = insertedFl;
        }
        if (targetFl) nextFloorId = targetFl.id;
      }
    }

    const updatePayload: Record<string, unknown> = { floor_id: nextFloorId };
    if (roomNumber?.trim()) updatePayload.room_number = roomNumber.trim();
    if (roomType) updatePayload.room_type = roomType;
    if (label?.trim()) updatePayload.facilities = [label.trim()];

    const { error } = await client.from('rooms').update(updatePayload).eq('id', req.params.id);
    if (error) {
      res.status(403).json({ error: error.message });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/admin/rooms/:id', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const client = createUserSupabaseClient(req.accessToken!);
    const { count } = await client
      .from('timetable_entries')
      .select('id', { count: 'exact', head: true })
      .eq('room_id', req.params.id);
    if ((count ?? 0) > 0) {
      res.status(409).json({
        error: 'Cannot delete a room that has scheduled timetable classes. Reassign or remove those classes first.',
      });
      return;
    }
    const { error } = await client.from('rooms').delete().eq('id', req.params.id);
    if (error) {
      res.status(403).json({ error: error.message });
      return;
    }
    res.json({ ok: true });
  });

  // --- Admin: Courses & Sections ---
  app.post('/api/admin/sections', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const { academicYear, courseName, sectionName, subjects } = req.body as {
      academicYear?: string;
      courseName?: string;
      sectionName?: string;
      subjects?: string[];
    };
    if (!academicYear?.trim() || !courseName?.trim() || !sectionName?.trim()) {
      res.status(400).json({ error: 'Academic year, course, and section name are required.' });
      return;
    }
    const client = createUserSupabaseClient(req.accessToken!);
    const { data: section, error } = await client
      .from('sections')
      .insert({
        academic_year: academicYear.trim(),
        program: courseName.trim(),
        section_name: sectionName.trim(),
      })
      .select('id, academic_year, program, section_name')
      .single();

    if (error || !section) {
      res.status(403).json({ error: error?.message || 'Unable to create section.' });
      return;
    }

    if (Array.isArray(subjects)) {
      for (const s of subjects) {
        if (s.trim()) await resolveCourseId(client, s.trim());
      }
    }

    res.status(201).json({ section });
  });

  app.put('/api/admin/sections/:id', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const { academicYear, courseName, sectionName, subjects } = req.body as {
      academicYear?: string;
      courseName?: string;
      sectionName?: string;
      subjects?: string[];
    };
    const client = createUserSupabaseClient(req.accessToken!);
    const payload: Record<string, string> = {};
    if (academicYear?.trim()) payload.academic_year = academicYear.trim();
    if (courseName?.trim()) payload.program = courseName.trim();
    if (sectionName?.trim()) payload.section_name = sectionName.trim();

    const { error } = await client.from('sections').update(payload).eq('id', req.params.id);
    if (error) {
      res.status(403).json({ error: error.message });
      return;
    }
    if (Array.isArray(subjects)) {
      for (const s of subjects) {
        if (s.trim()) await resolveCourseId(client, s.trim());
      }
    }
    res.json({ ok: true });
  });

  app.delete('/api/admin/sections/:id', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const client = createUserSupabaseClient(req.accessToken!);
    const { count } = await client
      .from('timetable_entries')
      .select('id', { count: 'exact', head: true })
      .eq('section_id', req.params.id);
    if ((count ?? 0) > 0) {
      res.status(409).json({
        error: 'Cannot delete a section with scheduled timetable entries. Remove its classes first.',
      });
      return;
    }
    const { error } = await client.from('sections').delete().eq('id', req.params.id);
    if (error) {
      res.status(403).json({ error: error.message });
      return;
    }
    res.json({ ok: true });
  });

  // --- Admin: Faculty Profiles ---
  app.post('/api/admin/faculty', requireAuth, requireRole(['admin']), async (req, res) => {
    const { name, email } = req.body as { name?: string; email?: string };
    if (!name?.trim() || !email?.trim()) {
      res.status(400).json({ error: 'Faculty name and email are required.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    const { data: existing } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .ilike('email', cleanEmail)
      .maybeSingle();

    let userId = existing?.id;
    if (!userId) {
      const { data: createdAuth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
        email: cleanEmail,
        email_confirm: true,
        user_metadata: { full_name: cleanName },
      });
      if (authErr || !createdAuth.user) {
        res.status(400).json({ error: authErr?.message || 'Unable to provision faculty account.' });
        return;
      }
      userId = createdAuth.user.id;
    }

    const { error: profErr } = await supabaseAdmin.from('profiles').upsert(
      {
        id: userId,
        email: cleanEmail,
        full_name: cleanName,
        role: 'faculty',
      },
      { onConflict: 'id' },
    );
    if (profErr) {
      res.status(500).json({ error: profErr.message });
      return;
    }
    res.status(201).json({ ok: true });
  });

  app.put('/api/admin/faculty/:id', requireAuth, requireRole(['admin']), async (req, res) => {
    const { name, email } = req.body as { name?: string; email?: string };
    const updatePayload: Record<string, string> = {};
    if (name?.trim()) updatePayload.full_name = name.trim();
    if (email?.trim()) updatePayload.email = email.trim().toLowerCase();
    const { error } = await supabaseAdmin
      .from('profiles')
      .update(updatePayload)
      .eq('id', req.params.id);
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/admin/faculty/:id', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const client = createUserSupabaseClient(req.accessToken!);
    await client
      .from('timetable_entries')
      .update({ faculty_id: null })
      .eq('faculty_id', req.params.id);

    await supabaseAdmin
      .from('profiles')
      .update({ role: 'student' })
      .eq('id', req.params.id);
    res.json({ ok: true });
  });

  // --- Admin: Timetables (with Strict Overlap Prevention + RLS) ---
  app.post('/api/admin/timetables', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const body = req.body as Partial<TimetableEntry>;
    if (!body.sectionId || !body.roomId || !body.day || !body.startTime || !body.endTime || !body.subject?.trim()) {
      res.status(400).json({ error: 'Section, room, day, start time, end time, and subject are required.' });
      return;
    }
    const startTime = normalizeTimeString(body.startTime);
    const endTime = normalizeTimeString(body.endTime);
    if (parseTimeToMinutes(endTime) <= parseTimeToMinutes(startTime)) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }

    const client = createUserSupabaseClient(req.accessToken!);
    const db = await fetchUniversityFromSupabase(client, true);
    const section = db.sections.find((s) => s.id === body.sectionId);
    const room = db.rooms.find((r) => r.id === body.roomId);
    if (!section || !room) {
      res.status(400).json({ error: 'Valid section and room are required.' });
      return;
    }

    const { roomConflicts, sectionConflicts } = findConflictingEntriesForSlot({
      timetables: db.timetables,
      roomId: room.id,
      sectionId: section.id,
      day: body.day,
      startTime,
      endTime,
      allowLibraryShared: true,
      rooms: db.rooms,
    });

    if (roomConflicts.length > 0) {
      const c = roomConflicts[0];
      res.status(409).json({
        error: `Room overlap prevented: ${room.blockName} ${room.roomNumber} is already occupied by ${c.sectionName} (${c.subject}) on ${c.day} ${c.startTime}–${c.endTime}.`,
      });
      return;
    }
    if (sectionConflicts.length > 0) {
      const c = sectionConflicts[0];
      res.status(409).json({
        error: `Section overlap prevented: ${section.sectionName} already has ${c.subject} scheduled on ${c.day} ${c.startTime}–${c.endTime}.`,
      });
      return;
    }

    const courseId = await resolveCourseId(client, body.subject.trim());
    const { data: inserted, error } = await client
      .from('timetable_entries')
      .insert({
        room_id: room.id,
        course_id: courseId,
        section_id: section.id,
        faculty_id: body.facultyId || null,
        session_title: body.subject.trim(),
        day_of_week: dayLabelToNumber(body.day),
        start_time: `${startTime}:00`,
        end_time: `${endTime}:00`,
      })
      .select('id')
      .single();

    if (error || !inserted) {
      res.status(403).json({ error: error?.message || 'Failed to add timetable entry.' });
      return;
    }
    res.status(201).json({ id: inserted.id });
  });

  app.put('/api/admin/timetables/:id', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const body = req.body as Partial<TimetableEntry>;
    const client = createUserSupabaseClient(req.accessToken!);
    const db = await fetchUniversityFromSupabase(client, true);

    const existing = db.timetables.find((t) => t.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Timetable entry not found.' });
      return;
    }

    const section = db.sections.find((s) => s.id === (body.sectionId ?? existing.sectionId));
    const room = db.rooms.find((r) => r.id === (body.roomId ?? existing.roomId));
    if (!section || !room) {
      res.status(400).json({ error: 'Valid section and room are required.' });
      return;
    }

    const day = (body.day ?? existing.day) as DayOfWeek;
    const startTime = normalizeTimeString(body.startTime ?? existing.startTime);
    const endTime = normalizeTimeString(body.endTime ?? existing.endTime);
    if (parseTimeToMinutes(endTime) <= parseTimeToMinutes(startTime)) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }

    const { roomConflicts, sectionConflicts } = findConflictingEntriesForSlot({
      timetables: db.timetables,
      roomId: room.id,
      sectionId: section.id,
      day,
      startTime,
      endTime,
      excludeEntryId: existing.id,
      allowLibraryShared: true,
      rooms: db.rooms,
    });

    if (roomConflicts.length > 0) {
      const c = roomConflicts[0];
      res.status(409).json({
        error: `Room overlap prevented: ${room.blockName} ${room.roomNumber} is occupied by ${c.sectionName} (${c.subject}) on ${c.day} ${c.startTime}–${c.endTime}.`,
      });
      return;
    }
    if (sectionConflicts.length > 0) {
      const c = sectionConflicts[0];
      res.status(409).json({
        error: `Section overlap prevented: ${section.sectionName} already has ${c.subject} on ${c.day} ${c.startTime}–${c.endTime}.`,
      });
      return;
    }

    const subject = body.subject?.trim() || existing.subject;
    const courseId = await resolveCourseId(client, subject);

    const { error } = await client
      .from('timetable_entries')
      .update({
        room_id: room.id,
        section_id: section.id,
        course_id: courseId,
        faculty_id: body.facultyId ? body.facultyId : null,
        session_title: subject,
        day_of_week: dayLabelToNumber(day),
        start_time: `${startTime}:00`,
        end_time: `${endTime}:00`,
      })
      .eq('id', req.params.id);

    if (error) {
      res.status(403).json({ error: error.message });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/admin/timetables/:id', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const client = createUserSupabaseClient(req.accessToken!);
    const { error } = await client.from('timetable_entries').delete().eq('id', req.params.id);
    if (error) {
      res.status(403).json({ error: error.message });
      return;
    }
    res.json({ ok: true });
  });

  // --- Admin: Upload & Parse Timetable PDF / CSV / JSON ---
  app.post('/api/admin/timetables/parse', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const { fileName, fileType, contentBase64 } = req.body as {
      fileName?: string;
      fileType?: 'pdf' | 'csv' | 'json';
      contentBase64?: string;
    };
    if (!fileName || !fileType || !contentBase64) {
      res.status(400).json({ error: 'File name, type, and content are required.' });
      return;
    }

    const client = createUserSupabaseClient(req.accessToken!);
    const db = await fetchUniversityFromSupabase(client, true);
    const docId = `doc-upload-${Date.now().toString(36)}`;
    const buffer = Buffer.from(contentBase64, 'base64');

    try {
      if (fileType === 'pdf') {
        const parsed = await parseTimetablePdfBuffer({
          buffer: new Uint8Array(buffer),
          fileName,
          sourceDocId: docId,
          rooms: db.rooms,
          sections: db.sections,
        });
        res.json({ docId, ...parsed });
        return;
      }
      const text = buffer.toString('utf8');
      if (fileType === 'csv') {
        const parsed = parseTimetableCsv({
          csvText: text,
          sourceDocId: docId,
          rooms: db.rooms,
          sections: db.sections,
        });
        res.json({ docId, ...parsed });
        return;
      }
      const rawJson = JSON.parse(text) as Partial<TimetableEntry>[];
      if (!Array.isArray(rawJson)) {
        res.status(400).json({ error: 'JSON upload must be an array of timetable entries.' });
        return;
      }
      res.json({ docId, entries: rawJson, warnings: [] });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to parse uploaded timetable file.',
      });
    }
  });

  app.post('/api/admin/timetables/import', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const { entries } = req.body as { entries?: Partial<TimetableEntry>[] };
    if (!Array.isArray(entries) || entries.length === 0) {
      res.status(400).json({ error: 'At least one timetable entry is required to import.' });
      return;
    }

    const client = createUserSupabaseClient(req.accessToken!);
    const db = await fetchUniversityFromSupabase(client, true);
    const workingTimetables = [...db.timetables];
    const insertRows: Array<Record<string, unknown>> = [];
    const skippedConflicts: string[] = [];

    for (const raw of entries) {
      const section = db.sections.find((s) => s.id === raw.sectionId);
      const room = db.rooms.find((r) => r.id === raw.roomId);
      if (!section || !room || !raw.day || !raw.startTime || !raw.endTime || !raw.subject?.trim()) {
        skippedConflicts.push(`Skipped incomplete row (${raw.subject ?? 'unknown'}).`);
        continue;
      }
      const startTime = normalizeTimeString(raw.startTime);
      const endTime = normalizeTimeString(raw.endTime);
      const { roomConflicts, sectionConflicts } = findConflictingEntriesForSlot({
        timetables: workingTimetables,
        roomId: room.id,
        sectionId: section.id,
        day: raw.day,
        startTime,
        endTime,
        allowLibraryShared: true,
        rooms: db.rooms,
      });

      if (roomConflicts.length > 0 || sectionConflicts.length > 0) {
        skippedConflicts.push(
          `${raw.day} ${startTime}–${endTime} (${section.sectionName} · ${raw.subject} in ${room.blockName} ${room.roomNumber}) skipped due to overlap.`,
        );
        continue;
      }

      const courseId = await resolveCourseId(client, raw.subject.trim());
      insertRows.push({
        room_id: room.id,
        course_id: courseId,
        section_id: section.id,
        session_title: raw.subject.trim(),
        day_of_week: dayLabelToNumber(raw.day),
        start_time: `${startTime}:00`,
        end_time: `${endTime}:00`,
      });
      workingTimetables.push({
        id: `temp-${insertRows.length}`,
        sourceDocId: 'import',
        academicYear: section.academicYear,
        courseName: section.courseName,
        sectionId: section.id,
        sectionName: section.sectionName,
        day: raw.day,
        startTime,
        endTime,
        subject: raw.subject.trim(),
        roomId: room.id,
      });
    }

    if (insertRows.length > 0) {
      const { error } = await client.from('timetable_entries').insert(insertRows);
      if (error) {
        res.status(403).json({ error: error.message });
        return;
      }
    }

    res.status(201).json({
      importedCount: insertRows.length,
      skippedConflicts,
    });
  });

  // --- Admin: User Accounts & Reset ---
  app.get('/api/admin/users', requireAuth, requireRole(['admin']), async (_req, res) => {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, email, role')
      .order('created_at', { ascending: true });
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    const users: AuthUser[] = (data ?? []).map((p) => ({
      id: p.id,
      name: p.full_name || p.email || 'User',
      email: p.email || '',
      role: p.role as UserRole,
    }));
    res.json({ users });
  });

  app.patch('/api/admin/users/:id/role', requireAuth, requireRole(['admin']), async (req: AuthenticatedRequest, res) => {
    const { role } = req.body as { role?: UserRole };
    if (role !== 'admin' && role !== 'faculty' && role !== 'student') {
      res.status(400).json({ error: 'Valid role (admin, faculty, student) is required.' });
      return;
    }
    if (req.params.id === req.authUser?.id && role !== 'admin') {
      res.status(400).json({ error: 'Cannot remove your own admin role while signed in.' });
      return;
    }
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update({ role })
      .eq('id', req.params.id)
      .select('id, full_name, email, role')
      .single();
    if (error || !data) {
      res.status(404).json({ error: error?.message || 'User not found.' });
      return;
    }
    res.json({
      user: {
        id: data.id,
        name: data.full_name || data.email || 'User',
        email: data.email || '',
        role: data.role as UserRole,
      },
    });
  });

  app.post('/api/admin/reset', requireAuth, requireRole(['admin']), async (_req, res) => {
    try {
      await resetSupabaseToSeed();
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to reset dataset.',
      });
    }
  });

  // --- Vite / Static Frontend Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SpaceSlot server listening on http://localhost:${PORT}`);
  });
}

startServer();
