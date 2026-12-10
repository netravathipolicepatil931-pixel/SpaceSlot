import type {
  ConflictItem,
  DayOfWeek,
  Room,
  RoomAvailabilityItem,
  TimetableEntry,
} from '../../shared/types.ts';
import type { CampusAnalytics } from './analytics.ts';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return lines.join('\r\n');
}

export function triggerFileDownload(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportAvailabilityCsv(params: {
  date: string;
  day: DayOfWeek;
  startTime: string;
  endTime: string;
  items: RoomAvailabilityItem[];
}): void {
  const headers = [
    'Date',
    'Day',
    'Slot Start',
    'Slot End',
    'Block',
    'Floor',
    'Room Number',
    'Room Label',
    'Room Type',
    'Status',
    'Details / Assigned Session',
  ];

  const rows = params.items.map((item) => [
    params.date,
    params.day,
    params.startTime,
    params.endTime,
    item.room.blockName,
    item.room.floor,
    item.room.roomNumber,
    item.room.label,
    item.room.roomType,
    item.status,
    item.matchingEntries.length > 0
      ? item.matchingEntries
          .map((e) => `${e.academicYear} ${e.sectionName}: ${e.subject} (${e.startTime}-${e.endTime})`)
          .join(' | ')
      : item.reason,
  ]);

  const csv = buildCsvContent(headers, rows);
  triggerFileDownload(
    csv,
    `spaceslot-availability-${params.date}-${params.startTime.replace(':', '')}.csv`,
    'text/csv;charset=utf-8;',
  );
}

export function exportConflictsCsv(conflicts: ConflictItem[]): void {
  const headers = [
    'Conflict ID',
    'Severity',
    'Kind',
    'Day',
    'Overlap Start',
    'Overlap End',
    'Room',
    'Section Scope',
    'Description',
    'Conflicting Sessions',
  ];

  const rows = conflicts.map((c) => [
    c.id,
    c.severity,
    c.kind,
    c.day,
    c.startTime,
    c.endTime,
    c.roomLabel,
    c.sectionLabel ?? '',
    c.description,
    c.entries
      .map(
        (e) =>
          `[${e.id}] ${e.academicYear} ${e.sectionName} - ${e.subject} (${e.startTime}-${e.endTime})`,
      )
      .join(' | '),
  ]);

  const csv = buildCsvContent(headers, rows);
  const stamp = new Date().toISOString().slice(0, 10);
  triggerFileDownload(csv, `spaceslot-conflicts-${stamp}.csv`, 'text/csv;charset=utf-8;');
}

export function exportUtilizationCsv(analytics: CampusAnalytics): void {
  const headers = [
    'Block',
    'Floor',
    'Room Number',
    'Room Label',
    'Room Type',
    'Scheduled Sessions',
    'Occupied Standard Periods (Weekly)',
    'Total Standard Periods (Weekly)',
    'Utilization (%)',
  ];

  const rows = analytics.allRoomStats.map((stat) => [
    stat.room.blockName,
    stat.room.floor,
    stat.room.roomNumber,
    stat.room.label,
    stat.room.roomType,
    stat.sessionCount,
    stat.occupiedSlots,
    stat.totalStandardSlots,
    stat.utilizationPct,
  ]);

  const csv = buildCsvContent(headers, rows);
  const stamp = new Date().toISOString().slice(0, 10);
  triggerFileDownload(csv, `spaceslot-utilization-${stamp}.csv`, 'text/csv;charset=utf-8;');
}

const ICS_BYDAY: Record<DayOfWeek, string> = {
  Mon: 'MO',
  Tue: 'TU',
  Wed: 'WE',
  Thurs: 'TH',
  Fri: 'FR',
  Sat: 'SA',
  Sun: 'SU',
};

const JS_DAY_BY_LABEL: Record<DayOfWeek, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thurs: 4,
  Fri: 5,
  Sat: 6,
};

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsDateTime(date: Date, timeHHMM: string): string {
  const [hh, mm] = timeHHMM.split(':').map(Number);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hStr = String(Number.isFinite(hh) ? hh : 8).padStart(2, '0');
  const mStr = String(Number.isFinite(mm) ? mm : 30).padStart(2, '0');
  return `${y}${m}${d}T${hStr}${mStr}00`;
}

function getNextOccurrenceDate(day: DayOfWeek, referenceDate = new Date()): Date {
  const targetJsDay = JS_DAY_BY_LABEL[day] ?? 1;
  const startOfWeek = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const currentJsDay = startOfWeek.getDay();
  const diff = (targetJsDay - currentJsDay + 7) % 7;
  startOfWeek.setDate(startOfWeek.getDate() + diff);
  return startOfWeek;
}

export function exportTimetableIcs(params: {
  entries: TimetableEntry[];
  rooms: Room[];
  calendarName?: string;
  fileName?: string;
}): void {
  const roomById = new Map(params.rooms.map((r) => [r.id, r]));
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SpaceSlot//University Timetable//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(params.calendarName || 'SpaceSlot Timetable')}`,
  ];

  for (const entry of params.entries) {
    const room = roomById.get(entry.roomId);
    const roomLabel = room
      ? `${room.blockName} ${room.roomNumber} (${room.label})`
      : entry.roomId;
    const occDate = getNextOccurrenceDate(entry.day);
    const dtStart = formatIcsDateTime(occDate, entry.startTime);
    const dtEnd = formatIcsDateTime(occDate, entry.endTime);
    const byDay = ICS_BYDAY[entry.day] || 'MO';

    const descParts = [
      `Academic Year: ${entry.academicYear}`,
      `Course: ${entry.courseName}`,
      `Section: ${entry.sectionName}`,
      `Room: ${roomLabel}`,
    ];
    if (entry.facultyName) descParts.push(`Faculty: ${entry.facultyName}`);
    if (entry.notes) descParts.push(`Notes: ${entry.notes}`);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:spaceslot-${entry.id}@spaceslot.local`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${dtStart}`);
    lines.push(`DTEND:${dtEnd}`);
    lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${byDay}`);
    lines.push(`SUMMARY:${escapeIcsText(`${entry.subject} (${entry.sectionName})`)}`);
    lines.push(`LOCATION:${escapeIcsText(roomLabel)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  const stamp = new Date().toISOString().slice(0, 10);
  triggerFileDownload(
    lines.join('\r\n'),
    params.fileName || `spaceslot-timetable-${stamp}.ics`,
    'text/calendar;charset=utf-8;',
  );
}
