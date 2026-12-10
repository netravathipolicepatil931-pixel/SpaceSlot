import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { normalizeTimeString } from '../shared/availability.ts';
import type { DayOfWeek, ProgramSection, Room, TimetableEntry } from '../shared/types.ts';

interface TextToken {
  text: string;
  x: number;
  y: number;
}

const DAY_TOKENS: Record<string, DayOfWeek> = {
  mon: 'Mon',
  monday: 'Mon',
  tue: 'Tue',
  tues: 'Tue',
  tuesday: 'Tue',
  wed: 'Wed',
  wednesday: 'Wed',
  thu: 'Thurs',
  thur: 'Thurs',
  thurs: 'Thurs',
  thursday: 'Thurs',
  fri: 'Fri',
  friday: 'Fri',
  sat: 'Sat',
  saturday: 'Sat',
};

function resolveRoomByText(text: string, rooms: Room[]): Room | undefined {
  const normalized = text.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const room of rooms) {
    const key = `${room.blockName}${room.roomNumber}`.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (normalized.includes(key)) {
      return room;
    }
  }
  return undefined;
}

export async function parseTimetablePdfBuffer(params: {
  buffer: Uint8Array;
  fileName: string;
  sourceDocId: string;
  rooms: Room[];
  sections: ProgramSection[];
}): Promise<{ entries: Partial<TimetableEntry>[]; warnings: string[]; rawLines: string[] }> {
  const loadingTask = getDocument({ data: params.buffer, useSystemFonts: true });
  const pdf = await loadingTask.promise;
  const warnings: string[] = [];
  const rawLines: string[] = [];
  const entries: Partial<TimetableEntry>[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const tokens: TextToken[] = [];

    for (const item of content.items) {
      if ('str' in item && item.str.trim()) {
        const transform = item.transform as number[];
        tokens.push({
          text: item.str.trim(),
          x: Math.round(transform[4] ?? 0),
          y: Math.round(transform[5] ?? 0),
        });
      }
    }

    // Group tokens into horizontal rows (tolerance 4px on y)
    tokens.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: { y: number; tokens: TextToken[] }[] = [];
    for (const tok of tokens) {
      const existingRow = rows.find((r) => Math.abs(r.y - tok.y) <= 5);
      if (existingRow) {
        existingRow.tokens.push(tok);
      } else {
        rows.push({ y: tok.y, tokens: [tok] });
      }
    }

    for (const row of rows) {
      row.tokens.sort((a, b) => a.x - b.x);
      rawLines.push(row.tokens.map((t) => t.text).join(' '));
    }

    // Scan blocks starting with "Room No:" and a header row containing time slots
    let currentHomeRoom: Room | undefined;
    let currentSection: ProgramSection | undefined;
    let currentAcademicYear = params.fileName.replace(/\.pdf$/i, '');
    let timeColumns: { x: number; startTime: string; endTime: string }[] = [];

    for (let i = 0; i < rows.length; i++) {
      const line = rows[i].tokens.map((t) => t.text).join(' ');
      if (/1st\s*year/i.test(line)) currentAcademicYear = '1st Year';
      if (/2nd\s*year/i.test(line)) currentAcademicYear = '2nd Year';

      const roomMatch = line.match(/room\s*no\s*:?\s*(.+)/i);
      if (roomMatch) {
        currentHomeRoom = resolveRoomByText(roomMatch[1], params.rooms);
        continue;
      }

      // Detect time header row (e.g. "PCMC 8:30-9:25 9:25-10:20 ...")
      const timeTokens = rows[i].tokens.filter((t) =>
        /\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}/.test(t.text),
      );
      if (timeTokens.length >= 2) {
        timeColumns = timeTokens
          .map((t) => {
            const m = t.text.match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
            if (!m) return null;
            return {
              x: t.x,
              startTime: normalizeTimeString(m[1]),
              endTime: normalizeTimeString(m[2]),
            };
          })
          .filter((x): x is { x: number; startTime: string; endTime: string } => x !== null);

        // First token before time slots is typically the section name
        const headerLabel = rows[i].tokens[0]?.text ?? '';
        currentSection =
          params.sections.find(
            (s) => s.sectionName.toLowerCase() === headerLabel.toLowerCase(),
          ) ??
          params.sections.find((s) =>
            headerLabel.toLowerCase().includes(s.sectionName.toLowerCase()),
          );
        continue;
      }

      // Detect day row
      const firstTok = rows[i].tokens[0]?.text.toLowerCase().replace(/[^a-z]/g, '') ?? '';
      const day = DAY_TOKENS[firstTok];
      if (day && timeColumns.length > 0) {
        // Assign remaining tokens to nearest time column (excluding BREAK column)
        const cellBuckets = new Map<number, string[]>();
        for (const tok of rows[i].tokens.slice(1)) {
          let bestIdx = 0;
          let bestDist = Infinity;
          timeColumns.forEach((col, cIdx) => {
            const dist = Math.abs(tok.x - col.x);
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = cIdx;
            }
          });
          const list = cellBuckets.get(bestIdx) ?? [];
          list.push(tok.text);
          cellBuckets.set(bestIdx, list);
        }

        // Handle wrapped 2nd line of room reference right below (e.g., "(svb 006)")
        const nextRow = rows[i + 1];
        if (nextRow) {
          const nextFirst = nextRow.tokens[0]?.text.toLowerCase().replace(/[^a-z]/g, '') ?? '';
          const isNextDay = Boolean(DAY_TOKENS[nextFirst]);
          const isNextRoom = /room\s*no/i.test(nextRow.tokens.map((t) => t.text).join(' '));
          const hasTimes = nextRow.tokens.some((t) => /\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}/.test(t.text));
          if (!isNextDay && !isNextRoom && !hasTimes) {
            for (const tok of nextRow.tokens) {
              let bestIdx = 0;
              let bestDist = Infinity;
              timeColumns.forEach((col, cIdx) => {
                const dist = Math.abs(tok.x - col.x);
                if (dist < bestDist) {
                  bestDist = dist;
                  bestIdx = cIdx;
                }
              });
              const list = cellBuckets.get(bestIdx) ?? [];
              list.push(tok.text);
              cellBuckets.set(bestIdx, list);
            }
            i += 1;
          }
        }

        timeColumns.forEach((col, cIdx) => {
          const text = (cellBuckets.get(cIdx) ?? []).join(' ').trim();
          if (!text || /^break$/i.test(text) || /^---$/.test(text)) return;

          const overrideRoom = resolveRoomByText(text, params.rooms);
          let assignedRoom = overrideRoom ?? currentHomeRoom;
          if (/^library$/i.test(text)) {
            const blockPrefix = currentHomeRoom?.blockName ?? 'SVB';
            assignedRoom = params.rooms.find(
              (r) => r.roomType === 'Library' && r.blockName === blockPrefix,
            );
          }

          const cleanSubject = text.replace(/\([^)]*\)/g, '').trim() || text;
          entries.push({
            sourceDocId: params.sourceDocId,
            academicYear: currentSection?.academicYear ?? currentAcademicYear,
            courseName: currentSection?.courseName ?? currentAcademicYear,
            sectionId: currentSection?.id ?? '',
            sectionName: currentSection?.sectionName ?? 'Unmatched Section',
            day,
            startTime: col.startTime,
            endTime: col.endTime,
            subject: cleanSubject,
            roomId: assignedRoom?.id ?? '',
          });
        });
      }
    }
  }

  if (entries.length === 0) {
    warnings.push(
      'No structured timetable grid was automatically detected in this PDF. You can still upload CSV/JSON or add entries manually.',
    );
  }

  return { entries, warnings, rawLines };
}

export function parseTimetableCsv(params: {
  csvText: string;
  sourceDocId: string;
  rooms: Room[];
  sections: ProgramSection[];
}): { entries: Partial<TimetableEntry>[]; warnings: string[] } {
  const lines = params.csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const warnings: string[] = [];
  const entries: Partial<TimetableEntry>[] = [];

  if (lines.length < 2) {
    return {
      entries: [],
      warnings: ['CSV must contain a header row and at least one timetable row.'],
    };
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idxDay = headers.findIndex((h) => h.includes('day'));
  const idxStart = headers.findIndex((h) => h.includes('start'));
  const idxEnd = headers.findIndex((h) => h.includes('end'));
  const idxSubject = headers.findIndex((h) => h.includes('subject'));
  const idxRoom = headers.findIndex((h) => h.includes('room'));
  const idxSection = headers.findIndex((h) => h.includes('section'));

  if ([idxDay, idxStart, idxEnd, idxSubject, idxRoom, idxSection].some((i) => i === -1)) {
    return {
      entries: [],
      warnings: ['CSV header must include: day, startTime, endTime, subject, room, section'],
    };
  }

  for (let r = 1; r < lines.length; r++) {
    const cols = lines[r].split(',').map((c) => c.trim());
    const rawDay = (cols[idxDay] ?? '').toLowerCase().replace(/[^a-z]/g, '');
    const day = DAY_TOKENS[rawDay];
    const startTime = normalizeTimeString(cols[idxStart] ?? '');
    const endTime = normalizeTimeString(cols[idxEnd] ?? '');
    const subject = cols[idxSubject] ?? '';
    const roomText = cols[idxRoom] ?? '';
    const sectionText = cols[idxSection] ?? '';

    const room =
      params.rooms.find((rm) => rm.id.toLowerCase() === roomText.toLowerCase()) ??
      resolveRoomByText(roomText, params.rooms);
    const section = params.sections.find(
      (s) =>
        s.id.toLowerCase() === sectionText.toLowerCase() ||
        s.sectionName.toLowerCase() === sectionText.toLowerCase(),
    );

    if (!day || !subject || !room || !section) {
      warnings.push(`Row ${r + 1} skipped: could not resolve day, subject, room, or section.`);
      continue;
    }

    entries.push({
      sourceDocId: params.sourceDocId,
      academicYear: section.academicYear,
      courseName: section.courseName,
      sectionId: section.id,
      sectionName: section.sectionName,
      day,
      startTime,
      endTime,
      subject,
      roomId: room.id,
    });
  }

  return { entries, warnings };
}
