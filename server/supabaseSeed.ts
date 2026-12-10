import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeTimeString, parseTimeToMinutes } from '../shared/availability.ts';
import type {
  Block,
  DayOfWeek,
  FacultyMember,
  ProgramSection,
  Room,
  RoomType,
  SourceDocument,
  TimetableEntry,
  UniversityDatabase,
} from '../shared/types.ts';
import {
  SEED_BLOCKS,
  SEED_ROOMS,
  SEED_SECTIONS,
  SEED_SOURCE_DOCUMENTS,
  SEED_TIMETABLES,
} from './seedData.ts';
import { supabaseAdmin } from './supabase.ts';

export function floorNumberToLabel(num: number): string {
  if (num === 0) return 'Ground Floor';
  if (num === 1) return '1st Floor';
  if (num === 2) return '2nd Floor';
  if (num === 3) return '3rd Floor';
  return `${num}th Floor`;
}

export function floorLabelToNumber(label: string): number {
  const clean = label.trim().toLowerCase();
  if (clean.startsWith('ground') || clean === 'g' || clean === '0') return 0;
  const match = clean.match(/\d+/);
  return match ? Number(match[0]) : 0;
}

export function dayNumberToLabel(num: number): DayOfWeek {
  const map: Record<number, DayOfWeek> = {
    0: 'Sun',
    1: 'Mon',
    2: 'Tue',
    3: 'Wed',
    4: 'Thurs',
    5: 'Fri',
    6: 'Sat',
  };
  return map[num] ?? 'Mon';
}

export function dayLabelToNumber(day: DayOfWeek): number {
  const map: Record<DayOfWeek, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thurs: 4,
    Fri: 5,
    Sat: 6,
  };
  return map[day] ?? 1;
}

export function isTeachableRoomType(roomType: string): boolean {
  return (
    roomType === 'Classroom' ||
    roomType === 'Lab' ||
    roomType === 'Seminar Hall' ||
    roomType === 'Library'
  );
}

interface DbBlockRow {
  id: string;
  block_name: string;
}

interface DbFloorRow {
  id: string;
  block_id: string;
  floor_number: number;
}

interface DbRoomRow {
  id: string;
  floor_id: string;
  room_number: string;
  room_type: string;
  capacity: number | null;
  facilities: string[] | null;
}

interface DbCourseRow {
  id: string;
  course_code: string | null;
  course_name: string;
}

interface DbSectionRow {
  id: string;
  academic_year: string;
  program: string;
  section_name: string;
}

interface DbProfileRow {
  id: string;
  full_name: string | null;
  email: string | null;
  role: 'admin' | 'faculty' | 'student';
}

interface DbTimetableRow {
  id: string;
  room_id: string;
  course_id: string | null;
  section_id: string | null;
  faculty_id: string | null;
  session_title: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
}

export async function ensureSupabaseSeeded(): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('blocks')
    .select('id')
    .limit(1);

  if (error) {
    throw new Error(`Failed to check Supabase blocks table: ${error.message}`);
  }
  if (data && data.length > 0) {
    return;
  }

  await seedSupabaseFromSourceDocuments();
}

export async function seedSupabaseFromSourceDocuments(): Promise<void> {
  // 1. Insert Blocks
  const blockInsertPayload = SEED_BLOCKS.map((b) => ({ block_name: b.name }));
  const { data: insertedBlocks, error: blockErr } = await supabaseAdmin
    .from('blocks')
    .insert(blockInsertPayload)
    .select('id, block_name');
  if (blockErr || !insertedBlocks) {
    throw new Error(`Failed seeding blocks: ${blockErr?.message}`);
  }
  const blockUuidByName = new Map(insertedBlocks.map((b) => [b.block_name, b.id]));

  // 2. Insert Floors
  const floorPayloads: Array<{ block_id: string; floor_number: number }> = [];
  for (const b of SEED_BLOCKS) {
    const blockUuid = blockUuidByName.get(b.name);
    if (!blockUuid) continue;
    for (const flLabel of b.floors) {
      floorPayloads.push({
        block_id: blockUuid,
        floor_number: floorLabelToNumber(flLabel),
      });
    }
  }
  const { data: insertedFloors, error: floorErr } = await supabaseAdmin
    .from('floors')
    .insert(floorPayloads)
    .select('id, block_id, floor_number');
  if (floorErr || !insertedFloors) {
    throw new Error(`Failed seeding floors: ${floorErr?.message}`);
  }
  const floorUuidByKey = new Map(
    insertedFloors.map((f) => [`${f.block_id}:${f.floor_number}`, f.id]),
  );

  // 3. Insert Rooms
  const roomPayloads = SEED_ROOMS.map((r) => {
    const blockUuid = blockUuidByName.get(r.blockName)!;
    const floorNum = floorLabelToNumber(r.floor);
    const floorUuid = floorUuidByKey.get(`${blockUuid}:${floorNum}`)!;
    return {
      floor_id: floorUuid,
      room_number: r.roomNumber,
      room_type: r.roomType,
      facilities: [r.label],
    };
  });
  const { data: insertedRooms, error: roomErr } = await supabaseAdmin
    .from('rooms')
    .insert(roomPayloads)
    .select('id, floor_id, room_number');
  if (roomErr || !insertedRooms) {
    throw new Error(`Failed seeding rooms: ${roomErr?.message}`);
  }
  const floorRowById = new Map(insertedFloors.map((f) => [f.id, f]));
  const blockNameById = new Map(insertedBlocks.map((b) => [b.id, b.block_name]));
  const roomUuidBySeedId = new Map<string, string>();
  for (const seedRoom of SEED_ROOMS) {
    const matched = insertedRooms.find((ir) => {
      const fl = floorRowById.get(ir.floor_id);
      const bName = fl ? blockNameById.get(fl.block_id) : undefined;
      return bName === seedRoom.blockName && ir.room_number === seedRoom.roomNumber;
    });
    if (matched) {
      roomUuidBySeedId.set(seedRoom.id, matched.id);
    }
  }

  // 4. Insert unique Subjects/Courses from the 4 timetable PDFs
  const uniqueSubjects = Array.from(
    new Set(SEED_TIMETABLES.map((t) => t.subject.trim())),
  );
  const coursePayloads = uniqueSubjects.map((subj) => ({
    course_code: subj.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || subj,
    course_name: subj,
  }));
  const { data: insertedCourses, error: courseErr } = await supabaseAdmin
    .from('courses')
    .insert(coursePayloads)
    .select('id, course_name');
  if (courseErr || !insertedCourses) {
    throw new Error(`Failed seeding courses: ${courseErr?.message}`);
  }
  const courseUuidByName = new Map(insertedCourses.map((c) => [c.course_name, c.id]));

  // 5. Insert Sections
  const sectionPayloads = SEED_SECTIONS.map((s) => ({
    academic_year: s.academicYear,
    program: s.courseName,
    section_name: s.sectionName,
  }));
  const { data: insertedSections, error: secErr } = await supabaseAdmin
    .from('sections')
    .insert(sectionPayloads)
    .select('id, academic_year, program, section_name');
  if (secErr || !insertedSections) {
    throw new Error(`Failed seeding sections: ${secErr?.message}`);
  }
  const sectionUuidBySeedId = new Map<string, string>();
  for (const seedSec of SEED_SECTIONS) {
    const matched = insertedSections.find(
      (is) =>
        is.academic_year === seedSec.academicYear &&
        is.section_name === seedSec.sectionName,
    );
    if (matched) {
      sectionUuidBySeedId.set(seedSec.id, matched.id);
    }
  }

  // 6. Insert Timetable Entries
  const timetablePayloads = SEED_TIMETABLES.map((t) => ({
    room_id: roomUuidBySeedId.get(t.roomId)!,
    course_id: courseUuidByName.get(t.subject) ?? null,
    section_id: sectionUuidBySeedId.get(t.sectionId)!,
    faculty_id: null,
    session_title: t.subject,
    day_of_week: dayLabelToNumber(t.day),
    start_time: `${t.startTime}:00`,
    end_time: `${t.endTime}:00`,
  }));

  const { error: ttErr } = await supabaseAdmin
    .from('timetable_entries')
    .insert(timetablePayloads);
  if (ttErr) {
    throw new Error(`Failed seeding timetable entries: ${ttErr.message}`);
  }
}

export async function resetSupabaseToSeed(): Promise<void> {
  // Delete in FK-safe order
  await supabaseAdmin.from('timetable_entries').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('rooms').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('floors').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('blocks').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('sections').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabaseAdmin.from('courses').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await seedSupabaseFromSourceDocuments();
}

export async function fetchUniversityFromSupabase(
  client: SupabaseClient,
  includeFaculty: boolean,
): Promise<UniversityDatabase & { courses: DbCourseRow[] }> {
  const [blocksRes, floorsRes, roomsRes, coursesRes, sectionsRes, ttRes, profilesRes] =
    await Promise.all([
      client.from('blocks').select('id, block_name').order('created_at', { ascending: true }),
      client.from('floors').select('id, block_id, floor_number').order('floor_number', { ascending: true }),
      client.from('rooms').select('id, floor_id, room_number, room_type, capacity, facilities').order('room_number', { ascending: true }),
      client.from('courses').select('id, course_code, course_name').order('course_name', { ascending: true }),
      client.from('sections').select('id, academic_year, program, section_name').order('academic_year', { ascending: true }),
      client.from('timetable_entries').select('id, room_id, course_id, section_id, faculty_id, session_title, day_of_week, start_time, end_time'),
      includeFaculty
        ? supabaseAdmin
            .from('profiles')
            .select('id, full_name, email, role')
            .eq('role', 'faculty')
        : Promise.resolve({ data: [] as DbProfileRow[], error: null }),
    ]);

  if (blocksRes.error) throw new Error(blocksRes.error.message);
  if (floorsRes.error) throw new Error(floorsRes.error.message);
  if (roomsRes.error) throw new Error(roomsRes.error.message);
  if (coursesRes.error) throw new Error(coursesRes.error.message);
  if (sectionsRes.error) throw new Error(sectionsRes.error.message);
  if (ttRes.error) throw new Error(ttRes.error.message);

  const dbBlocks = (blocksRes.data ?? []) as DbBlockRow[];
  const dbFloors = (floorsRes.data ?? []) as DbFloorRow[];
  const dbRooms = (roomsRes.data ?? []) as DbRoomRow[];
  const dbCourses = (coursesRes.data ?? []) as DbCourseRow[];
  const dbSections = (sectionsRes.data ?? []) as DbSectionRow[];
  const dbTimetables = (ttRes.data ?? []) as DbTimetableRow[];
  const dbFacultyProfiles = (profilesRes.data ?? []) as DbProfileRow[];

  const blockById = new Map(dbBlocks.map((b) => [b.id, b]));
  const floorById = new Map(dbFloors.map((f) => [f.id, f]));
  const courseById = new Map(dbCourses.map((c) => [c.id, c]));
  const sectionById = new Map(dbSections.map((s) => [s.id, s]));
  const profileById = new Map(dbFacultyProfiles.map((p) => [p.id, p]));

  const blocks: Block[] = dbBlocks.map((b) => {
    const bFloors = dbFloors
      .filter((f) => f.block_id === b.id)
      .sort((a, c) => a.floor_number - c.floor_number);
    return {
      id: b.id,
      name: b.block_name,
      floors: bFloors.map((f) => floorNumberToLabel(f.floor_number)),
    };
  });

  const rooms: Room[] = dbRooms
    .map((r) => {
      const fl = floorById.get(r.floor_id);
      const bl = fl ? blockById.get(fl.block_id) : undefined;
      const roomType = (r.room_type as RoomType) || 'Classroom';
      return {
        id: r.id,
        blockId: bl?.id ?? '',
        blockName: bl?.block_name ?? '',
        floor: fl ? floorNumberToLabel(fl.floor_number) : 'Ground Floor',
        floorNumber: fl?.floor_number ?? 0,
        roomNumber: r.room_number,
        label: r.facilities?.[0] || roomType,
        roomType,
        isTeachable: isTeachableRoomType(roomType),
      };
    })
    .sort((a, b) => {
      if (a.blockName !== b.blockName) {
        return a.blockName === 'SVB' ? -1 : b.blockName === 'SVB' ? 1 : a.blockName.localeCompare(b.blockName);
      }
      if (a.floorNumber !== b.floorNumber) return a.floorNumber - b.floorNumber;
      return a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true });
    })
    .map(({ floorNumber: _fn, ...rest }) => rest);

  const roomById = new Map(rooms.map((r) => [r.id, r]));

  const timetables: TimetableEntry[] = dbTimetables
    .map((t) => {
      const sec = t.section_id ? sectionById.get(t.section_id) : undefined;
      const course = t.course_id ? courseById.get(t.course_id) : undefined;
      const fac = t.faculty_id ? profileById.get(t.faculty_id) : undefined;
      const subject = t.session_title || course?.course_name || 'Scheduled Class';
      const academicYear = sec?.academic_year || 'General';
      const sourceDocId =
        academicYear === '1st Year'
          ? 'doc-1st-year'
          : academicYear === '2nd Year'
            ? 'doc-2nd-year'
            : academicYear === 'AI & DS'
              ? 'doc-aids'
              : academicYear === 'AI & ML'
                ? 'doc-aiml'
                : 'manual-admin';

      return {
        id: t.id,
        sourceDocId,
        academicYear,
        courseName: sec?.program || academicYear,
        sectionId: sec?.id || '',
        sectionName: sec?.section_name || 'Unassigned',
        day: dayNumberToLabel(t.day_of_week),
        startTime: normalizeTimeString(t.start_time.slice(0, 5)),
        endTime: normalizeTimeString(t.end_time.slice(0, 5)),
        subject,
        roomId: t.room_id,
        facultyId: t.faculty_id || undefined,
        facultyName: fac?.full_name || fac?.email || undefined,
      };
    })
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

  const sections: ProgramSection[] = dbSections.map((s) => {
    const secEntries = timetables.filter((t) => t.sectionId === s.id);
    const roomCounts = new Map<string, number>();
    for (const e of secEntries) {
      const rm = roomById.get(e.roomId);
      if (rm && rm.roomType === 'Classroom') {
        roomCounts.set(rm.id, (roomCounts.get(rm.id) ?? 0) + 1);
      }
    }
    let homeRoomId = rooms.find((r) => r.isTeachable)?.id ?? '';
    let bestCount = -1;
    for (const [rId, cnt] of roomCounts.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        homeRoomId = rId;
      }
    }
    const subjects = Array.from(new Set(secEntries.map((e) => e.subject)));
    return {
      id: s.id,
      academicYear: s.academic_year,
      courseName: s.program,
      sectionName: s.section_name,
      homeRoomId,
      subjects,
    };
  });

  const faculty: FacultyMember[] = dbFacultyProfiles.map((p) => {
    const facEntries = timetables.filter((t) => t.facultyId === p.id);
    return {
      id: p.id,
      name: p.full_name || p.email || 'Faculty Member',
      department: 'University Faculty',
      email: p.email || '',
      subjects: Array.from(new Set(facEntries.map((e) => e.subject))),
    };
  });

  const sourceDocuments: SourceDocument[] = SEED_SOURCE_DOCUMENTS.map((doc) => ({
    ...doc,
    entryCount: timetables.filter((t) => t.sourceDocId === doc.id).length,
  }));

  return {
    blocks,
    rooms,
    sections,
    faculty,
    timetables,
    sourceDocuments,
    courses: dbCourses,
  };
}
