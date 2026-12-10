import type {
  ConflictItem,
  DayOfWeek,
  Room,
  RoomAvailabilityItem,
  TimetableEntry,
} from './types.ts';

export const OPERATING_DAYS: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thurs', 'Fri'];

export const STANDARD_PERIODS = [
  { id: 'p1', label: 'Period 1', startTime: '08:30', endTime: '09:25' },
  { id: 'p2', label: 'Period 2', startTime: '09:25', endTime: '10:20' },
  { id: 'break', label: 'Break', startTime: '10:20', endTime: '10:40' },
  { id: 'p3', label: 'Period 3', startTime: '10:40', endTime: '11:35' },
  { id: 'p4', label: 'Period 4', startTime: '11:35', endTime: '12:30' },
] as const;

export function parseTimeToMinutes(timeStr: string): number {
  const trimmed = timeStr.trim();
  const [hPart, mPart] = trimmed.split(':');
  const hours = Number(hPart);
  const minutes = Number(mPart);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return NaN;
  }
  return hours * 60 + minutes;
}

export function normalizeTimeString(timeStr: string): string {
  const mins = parseTimeToMinutes(timeStr);
  if (Number.isNaN(mins)) return timeStr;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function intervalsOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  const a1 = parseTimeToMinutes(startA);
  const a2 = parseTimeToMinutes(endA);
  const b1 = parseTimeToMinutes(startB);
  const b2 = parseTimeToMinutes(endB);
  if ([a1, a2, b1, b2].some((v) => Number.isNaN(v))) return false;
  return a1 < b2 && b1 < a2;
}

export function getDayOfWeekFromDate(dateStr: string): DayOfWeek {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return 'Mon';
  }
  const [year, month, day] = parts;
  const dt = new Date(Date.UTC(year, month - 1, day));
  const jsDay = dt.getUTCDay();
  const map: Record<number, DayOfWeek> = {
    0: 'Sun',
    1: 'Mon',
    2: 'Tue',
    3: 'Wed',
    4: 'Thurs',
    5: 'Fri',
    6: 'Sat',
  };
  return map[jsDay] ?? 'Mon';
}

export function isWithinBreakWindow(startTime: string, endTime: string): boolean {
  const qStart = parseTimeToMinutes(startTime);
  const qEnd = parseTimeToMinutes(endTime);
  const bStart = parseTimeToMinutes('10:20');
  const bEnd = parseTimeToMinutes('10:40');
  return qStart >= bStart && qEnd <= bEnd;
}

export function computeRoomAvailability(params: {
  rooms: Room[];
  timetables: TimetableEntry[];
  date: string;
  startTime: string;
  endTime: string;
}): { day: DayOfWeek; items: RoomAvailabilityItem[] } {
  const day = getDayOfWeekFromDate(params.date);
  const qStart = parseTimeToMinutes(params.startTime);
  const qEnd = parseTimeToMinutes(params.endTime);
  const breakWindow =
    day !== 'Sat' && day !== 'Sun' && isWithinBreakWindow(params.startTime, params.endTime);

  const items: RoomAvailabilityItem[] = params.rooms.map((room) => {
    const dayEntries = params.timetables
      .filter((entry) => entry.roomId === room.id && entry.day === day)
      .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));

    if (!room.isTeachable) {
      return {
        room,
        status: 'non_teaching',
        matchingEntries: [],
        nextEntryOnDay: null,
        dayEntries,
        isBreakWindow: breakWindow,
        reason: `${room.roomType} (Non-teaching facility)`,
      };
    }

    const matchingEntries =
      qEnd > qStart
        ? dayEntries.filter((entry) =>
            intervalsOverlap(entry.startTime, entry.endTime, params.startTime, params.endTime),
          )
        : [];

    const nextEntryOnDay =
      dayEntries.find((entry) => parseTimeToMinutes(entry.startTime) >= qEnd) ?? null;

    if (matchingEntries.length > 1 && room.roomType !== 'Library') {
      return {
        room,
        status: 'conflict',
        matchingEntries,
        nextEntryOnDay,
        dayEntries,
        isBreakWindow: breakWindow,
        reason: `Timetable overlap: ${matchingEntries.length} classes assigned`,
      };
    }

    if (matchingEntries.length >= 1) {
      const first = matchingEntries[0];
      return {
        room,
        status: 'occupied',
        matchingEntries,
        nextEntryOnDay,
        dayEntries,
        isBreakWindow: breakWindow,
        reason: `${first.sectionName} · ${first.subject} (${first.startTime}–${first.endTime})`,
      };
    }

    if (day === 'Sat' || day === 'Sun') {
      return {
        room,
        status: 'available',
        matchingEntries: [],
        nextEntryOnDay: null,
        dayEntries: [],
        isBreakWindow: false,
        reason: 'No classes scheduled in university timetables on weekends',
      };
    }

    if (breakWindow) {
      return {
        room,
        status: 'available',
        matchingEntries: [],
        nextEntryOnDay,
        dayEntries,
        isBreakWindow: true,
        reason: 'University Break (10:20–10:40)',
      };
    }

    return {
      room,
      status: 'available',
      matchingEntries: [],
      nextEntryOnDay,
      dayEntries,
      isBreakWindow: false,
      reason: nextEntryOnDay
        ? `Free until ${nextEntryOnDay.startTime}`
        : 'No classes scheduled for this slot',
    };
  });

  return { day, items };
}

export function findConflictingEntriesForSlot(params: {
  timetables: TimetableEntry[];
  roomId: string;
  sectionId: string;
  day: DayOfWeek;
  startTime: string;
  endTime: string;
  excludeEntryId?: string;
  allowLibraryShared?: boolean;
  rooms?: Room[];
}): { roomConflicts: TimetableEntry[]; sectionConflicts: TimetableEntry[] } {
  const targetRoom = params.rooms?.find((r) => r.id === params.roomId);
  const isLibrary = targetRoom?.roomType === 'Library';

  const sameDay = params.timetables.filter(
    (entry) => entry.day === params.day && entry.id !== params.excludeEntryId,
  );

  const roomConflicts =
    params.allowLibraryShared && isLibrary
      ? []
      : sameDay.filter(
          (entry) =>
            entry.roomId === params.roomId &&
            intervalsOverlap(entry.startTime, entry.endTime, params.startTime, params.endTime),
        );

  const sectionConflicts = sameDay.filter(
    (entry) =>
      entry.sectionId === params.sectionId &&
      intervalsOverlap(entry.startTime, entry.endTime, params.startTime, params.endTime),
  );

  return { roomConflicts, sectionConflicts };
}

export function detectTimetableConflicts(
  rooms: Room[],
  timetables: TimetableEntry[],
): ConflictItem[] {
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const conflicts: ConflictItem[] = [];
  const seenKeys = new Set<string>();

  // 1. Room time overlaps
  const byRoomDay = new Map<string, TimetableEntry[]>();
  for (const entry of timetables) {
    const key = `${entry.roomId}__${entry.day}`;
    const list = byRoomDay.get(key) ?? [];
    list.push(entry);
    byRoomDay.set(key, list);
  }

  for (const [, entries] of byRoomDay.entries()) {
    const sorted = [...entries].sort(
      (a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime),
    );
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const a = sorted[i];
        const b = sorted[j];
        if (intervalsOverlap(a.startTime, a.endTime, b.startTime, b.endTime)) {
          const room = roomById.get(a.roomId);
          const isLibrary = room?.roomType === 'Library';
          const overlapStart =
            parseTimeToMinutes(a.startTime) >= parseTimeToMinutes(b.startTime)
              ? a.startTime
              : b.startTime;
          const overlapEnd =
            parseTimeToMinutes(a.endTime) <= parseTimeToMinutes(b.endTime)
              ? a.endTime
              : b.endTime;

          const dedupKey = `room:${a.roomId}:${a.day}:${overlapStart}:${overlapEnd}:${[a.id, b.id].sort().join(',')}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);

          conflicts.push({
            id: dedupKey,
            kind: isLibrary ? 'library_overlap' : 'room_overlap',
            severity: isLibrary ? 'notice' : 'critical',
            day: a.day,
            startTime: overlapStart,
            endTime: overlapEnd,
            roomId: a.roomId,
            roomLabel: room ? `${room.blockName} ${room.roomNumber} (${room.label})` : a.roomId,
            entries: [a, b],
            description: isLibrary
              ? `Multiple sections scheduled in ${room?.blockName ?? ''} Library during ${a.day} ${overlapStart}–${overlapEnd}`
              : `${a.sectionName} (${a.subject}) and ${b.sectionName} (${b.subject}) are both assigned to ${room ? `${room.blockName} ${room.roomNumber}` : a.roomId} on ${a.day} ${overlapStart}–${overlapEnd}`,
          });
        }
      }
    }
  }

  // 2. Section double-booking
  const bySectionDay = new Map<string, TimetableEntry[]>();
  for (const entry of timetables) {
    const key = `${entry.sectionId}__${entry.day}`;
    const list = bySectionDay.get(key) ?? [];
    list.push(entry);
    bySectionDay.set(key, list);
  }

  for (const [, entries] of bySectionDay.entries()) {
    const sorted = [...entries].sort(
      (a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime),
    );
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const a = sorted[i];
        const b = sorted[j];
        if (intervalsOverlap(a.startTime, a.endTime, b.startTime, b.endTime)) {
          const roomA = roomById.get(a.roomId);
          const roomB = roomById.get(b.roomId);
          const overlapStart =
            parseTimeToMinutes(a.startTime) >= parseTimeToMinutes(b.startTime)
              ? a.startTime
              : b.startTime;
          const overlapEnd =
            parseTimeToMinutes(a.endTime) <= parseTimeToMinutes(b.endTime)
              ? a.endTime
              : b.endTime;
          const dedupKey = `section:${a.sectionId}:${a.day}:${overlapStart}:${overlapEnd}:${[a.id, b.id].sort().join(',')}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);

          conflicts.push({
            id: dedupKey,
            kind: 'section_overlap',
            severity: 'critical',
            day: a.day,
            startTime: overlapStart,
            endTime: overlapEnd,
            roomId: a.roomId,
            roomLabel: `${roomA ? `${roomA.blockName} ${roomA.roomNumber}` : a.roomId} / ${roomB ? `${roomB.blockName} ${roomB.roomNumber}` : b.roomId}`,
            sectionLabel: `${a.academicYear} · ${a.sectionName}`,
            entries: [a, b],
            description: `Section ${a.sectionName} has overlapping classes (${a.subject} and ${b.subject}) on ${a.day} ${overlapStart}–${overlapEnd}`,
          });
        }
      }
    }
  }

  return conflicts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
    return a.day.localeCompare(b.day);
  });
}
