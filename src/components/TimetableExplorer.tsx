import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  OPERATING_DAYS,
  STANDARD_PERIODS,
  detectTimetableConflicts,
  getDayOfWeekFromDate,
  intervalsOverlap,
  parseTimeToMinutes,
} from '../../shared/availability.ts';
import type {
  DayOfWeek,
  ProgramSection,
  Room,
  SourceDocument,
  TimetableEntry,
} from '../../shared/types.ts';
import { exportTimetableIcs } from '../lib/exportUtils.ts';

interface TimetableExplorerProps {
  sections: ProgramSection[];
  rooms: Room[];
  timetables: TimetableEntry[];
  sourceDocuments: SourceDocument[];
  initialFacultyFilter?: string;
}

type ViewMode = 'weekly' | 'daily' | 'monthly';

function getTodayIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function TimetableExplorer({
  sections,
  rooms,
  timetables,
  sourceDocuments,
  initialFacultyFilter = '',
}: TimetableExplorerProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('weekly');
  const [courseFilter, setCourseFilter] = useState<string>('');
  const [sectionFilter, setSectionFilter] = useState<string>(sections[0]?.id ?? '');
  const [facultyFilter, setFacultyFilter] = useState<string>(initialFacultyFilter);
  const [roomFilter, setRoomFilter] = useState<string>('');
  const [subjectQuery, setSubjectQuery] = useState<string>('');

  const todayIso = useMemo(getTodayIsoDate, []);
  const todayDay = useMemo(() => getDayOfWeekFromDate(todayIso), [todayIso]);
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(
    OPERATING_DAYS.includes(todayDay) ? todayDay : 'Mon',
  );

  // Monthly calendar state
  const nowDate = useMemo(() => new Date(), []);
  const [calYear, setCalYear] = useState<number>(nowDate.getFullYear());
  const [calMonth, setCalMonth] = useState<number>(nowDate.getMonth()); // 0-indexed
  const [selectedMonthDate, setSelectedMonthDate] = useState<string>(todayIso);

  const [showFloorPlan, setShowFloorPlan] = useState<boolean>(false);

  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const classPeriods = useMemo(() => STANDARD_PERIODS.filter((p) => p.id !== 'break'), []);

  // Derive distinct courses/programs and faculty values strictly from real records
  const courseOptions = useMemo(() => {
    const set = new Set<string>();
    sections.forEach((s) => set.add(`${s.academicYear} · ${s.courseName}`));
    return Array.from(set);
  }, [sections]);

  const facultyOptions = useMemo(() => {
    const set = new Set<string>();
    timetables.forEach((t) => {
      if (t.facultyName?.trim()) set.add(t.facultyName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [timetables]);

  // Conflict map keyed by TimetableEntry.id using shared detectTimetableConflicts
  const conflictsByEntryId = useMemo(() => {
    const conflicts = detectTimetableConflicts(rooms, timetables);
    const map = new Map<string, { severity: 'critical' | 'notice'; reasons: string[] }>();
    for (const c of conflicts) {
      for (const e of c.entries) {
        const existing = map.get(e.id);
        if (!existing) {
          map.set(e.id, { severity: c.severity, reasons: [c.description] });
        } else {
          if (c.severity === 'critical') existing.severity = 'critical';
          existing.reasons.push(c.description);
        }
      }
    }
    return map;
  }, [rooms, timetables]);

  const filteredEntries = useMemo(() => {
    const q = subjectQuery.trim().toLowerCase();
    return timetables.filter((entry) => {
      if (courseFilter) {
        const entryCourseKey = `${entry.academicYear} · ${entry.courseName}`;
        if (entryCourseKey !== courseFilter) return false;
      }
      if (sectionFilter && entry.sectionId !== sectionFilter) return false;
      if (facultyFilter === '__unassigned__') {
        if (entry.facultyName?.trim()) return false;
      } else if (facultyFilter) {
        if ((entry.facultyName ?? '').trim().toLowerCase() !== facultyFilter.toLowerCase()) {
          return false;
        }
      }
      if (roomFilter && entry.roomId !== roomFilter) return false;
      if (q) {
        const room = roomById.get(entry.roomId);
        const hay = `${entry.subject} ${entry.sectionName} ${entry.academicYear} ${entry.courseName} ${
          entry.facultyName ?? ''
        } ${room ? `${room.blockName} ${room.roomNumber} ${room.label}` : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    timetables,
    courseFilter,
    sectionFilter,
    facultyFilter,
    roomFilter,
    subjectQuery,
    roomById,
  ]);

  const activeSection = sections.find((s) => s.id === sectionFilter) ?? null;
  const activeRoom = rooms.find((r) => r.id === roomFilter) ?? null;

  // Today's timetable & upcoming classes (using actual filtered records)
  const todaysEntries = useMemo(() => {
    return filteredEntries
      .filter((e) => e.day === todayDay)
      .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
  }, [filteredEntries, todayDay]);

  const upcomingInfo = useMemo(() => {
    const currentMin = parseTimeToMinutes(getCurrentTimeHHMM());
    const remainingToday = todaysEntries.filter(
      (e) => parseTimeToMinutes(e.startTime) > currentMin,
    );
    if (remainingToday.length > 0) {
      return {
        label: `Remaining Today (${todayDay})`,
        entries: remainingToday.slice(0, 5),
      };
    }
    const currentIdx = OPERATING_DAYS.indexOf(todayDay);
    for (let offset = 1; offset <= OPERATING_DAYS.length; offset++) {
      const nextDay = OPERATING_DAYS[(Math.max(0, currentIdx) + offset) % OPERATING_DAYS.length];
      const nextEntries = filteredEntries
        .filter((e) => e.day === nextDay)
        .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
      if (nextEntries.length > 0) {
        return {
          label: `Next Operating Day (${nextDay})`,
          entries: nextEntries.slice(0, 5),
        };
      }
    }
    return { label: 'Upcoming Classes', entries: [] as TimetableEntry[] };
  }, [todaysEntries, todayDay, filteredEntries]);

  // Monthly calendar cells
  const calendarGrid = useMemo(() => {
    const firstOfMonth = new Date(calYear, calMonth, 1);
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const startWeekday = firstOfMonth.getDay(); // 0=Sun..6=Sat
    const cells: Array<{ iso: string | null; dayNum: number | null; dayOfWeek: DayOfWeek | null }> =
      [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ iso: null, dayNum: null, dayOfWeek: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(
        2,
        '0',
      )}`;
      cells.push({ iso, dayNum: d, dayOfWeek: getDayOfWeekFromDate(iso) });
    }
    return cells;
  }, [calYear, calMonth]);

  const monthLabel = useMemo(() => {
    return new Date(calYear, calMonth, 1).toLocaleString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [calYear, calMonth]);

  const selectedMonthDayOfWeek = useMemo(
    () => getDayOfWeekFromDate(selectedMonthDate),
    [selectedMonthDate],
  );

  const selectedMonthEntries = useMemo(() => {
    return filteredEntries
      .filter((e) => e.day === selectedMonthDayOfWeek)
      .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
  }, [filteredEntries, selectedMonthDayOfWeek]);

  function resetFilters() {
    setCourseFilter('');
    setSectionFilter('');
    setFacultyFilter('');
    setRoomFilter('');
    setSubjectQuery('');
  }

  function handlePrevMonth() {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  }

  const scopeTitle = activeSection
    ? `${activeSection.academicYear} · ${activeSection.sectionName}`
    : activeRoom
      ? `${activeRoom.blockName} ${activeRoom.roomNumber} · ${activeRoom.label}`
      : courseFilter || 'Campus Timetable';

  const filteredConflictCount = useMemo(() => {
    return filteredEntries.filter((e) => conflictsByEntryId.get(e.id)?.severity === 'critical')
      .length;
  }, [filteredEntries, conflictsByEntryId]);

  return (
    <div className="space-y-6">
      {/* Print-only title */}
      <div className="hidden print-only border-b border-slate-300 pb-3 mb-4">
        <div className="text-lg font-bold text-slate-900">SpaceSlot — {scopeTitle}</div>
        <div className="text-xs text-slate-600 mt-0.5">
          {filteredEntries.length} scheduled sessions · Printed {new Date().toLocaleString()}
        </div>
      </div>

      {/* Controls & Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* View Mode Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'daily', label: 'Daily View' },
                { id: 'weekly', label: 'Weekly View' },
                { id: 'monthly', label: 'Monthly Calendar' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                  viewMode === mode.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {/* Export & Print Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              All Records
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Timetable
            </button>
            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={() =>
                exportTimetableIcs({
                  entries: filteredEntries,
                  rooms,
                  calendarName: `SpaceSlot - ${scopeTitle}`,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download ICS ({filteredEntries.length})
            </button>
          </div>
        </div>

        {/* Multi-Filter Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Course / Program
            </label>
            <select
              value={courseFilter}
              onChange={(e) => {
                setCourseFilter(e.target.value);
                setSectionFilter('');
              }}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">All Courses ({courseOptions.length})</option>
              {courseOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Section</label>
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">All Sections ({sections.length})</option>
              {sections
                .filter((s) => !courseFilter || `${s.academicYear} · ${s.courseName}` === courseFilter)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.academicYear} · {s.sectionName}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Faculty</label>
            <select
              value={facultyFilter}
              onChange={(e) => setFacultyFilter(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">All Faculty</option>
              <option value="__unassigned__">Unassigned Sessions</option>
              {facultyOptions.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Room</label>
            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">All Teachable Rooms</option>
              {rooms
                .filter((r) => r.isTeachable)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.blockName} {r.roomNumber} — {r.label}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Subject Search
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={subjectQuery}
                onChange={(e) => setSubjectQuery(e.target.value)}
                placeholder="Subject, room, or section..."
                className="w-full pl-8 pr-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Today's Timetable & Upcoming Classes Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 no-print">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-blue-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Today&apos;s Timetable ({todayDay})
              </h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {todaysEntries.length} session{todaysEntries.length === 1 ? '' : 's'}
            </span>
          </div>
          {todaysEntries.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              {OPERATING_DAYS.includes(todayDay)
                ? 'No sessions match your active filters today.'
                : 'No regular university classes scheduled on weekends.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-52 overflow-auto pr-1">
              {todaysEntries.map((entry) => {
                const room = roomById.get(entry.roomId);
                const conflict = conflictsByEntryId.get(entry.id);
                return (
                  <div
                    key={entry.id}
                    className={`p-2.5 rounded-md border flex items-center justify-between gap-3 text-xs ${
                      conflict?.severity === 'critical'
                        ? 'bg-amber-50 border-amber-300'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <span className="truncate">{entry.subject}</span>
                        {conflict && (
                          <AlertTriangle
                            className={`w-3.5 h-3.5 shrink-0 ${
                              conflict.severity === 'critical'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                            }`}
                          />
                        )}
                      </div>
                      <div className="text-slate-600 mt-0.5 truncate">
                        {entry.academicYear} · {entry.sectionName} ·{' '}
                        {room ? `${room.blockName} ${room.roomNumber}` : entry.roomId}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-slate-700 shrink-0">
                      {entry.startTime}–{entry.endTime}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-700" />
              <h3 className="text-sm font-semibold text-slate-900">{upcomingInfo.label}</h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Next {upcomingInfo.entries.length}
            </span>
          </div>
          {upcomingInfo.entries.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              No upcoming sessions match the current timetable filters.
            </p>
          ) : (
            <div className="space-y-2 max-h-52 overflow-auto pr-1">
              {upcomingInfo.entries.map((entry) => {
                const room = roomById.get(entry.roomId);
                return (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-md border border-slate-200 bg-white flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{entry.subject}</div>
                      <div className="text-slate-600 mt-0.5 truncate">
                        {entry.academicYear} · {entry.sectionName} ·{' '}
                        {room ? `${room.blockName} ${room.roomNumber}` : entry.roomId}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-blue-800 bg-blue-50 px-2 py-0.5 rounded shrink-0">
                      {entry.day} {entry.startTime}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Main Timetable Display */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden print-clean">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{scopeTitle}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {filteredEntries.length} matching sessions · Break: 10:20–10:40
              {filteredConflictCount > 0 && (
                <span className="ml-2 text-amber-700 font-medium">
                  · {filteredConflictCount} conflict-flagged session
                  {filteredConflictCount === 1 ? '' : 's'}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-100 border border-blue-300" />
              Scheduled / Occupied
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-100 border border-emerald-300" />
              Free Period
            </span>
            <span className="inline-flex items-center gap-1.5 text-amber-800">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-100 border border-amber-400" />
              Conflict
            </span>
          </div>
        </div>

        {/* WEEKLY VIEW */}
        {viewMode === 'weekly' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold w-24">Day</th>
                  {classPeriods.map((period) => (
                    <th key={period.id} className="py-2.5 px-4 font-semibold">
                      <div>{period.label}</div>
                      <div className="font-mono font-normal text-[11px] text-slate-500 tabular-nums">
                        {period.startTime}–{period.endTime}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {OPERATING_DAYS.map((day) => (
                  <tr key={day} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {day}
                    </td>
                    {classPeriods.map((period) => {
                      const cellEntries = filteredEntries.filter(
                        (e) =>
                          e.day === day &&
                          intervalsOverlap(
                            e.startTime,
                            e.endTime,
                            period.startTime,
                            period.endTime,
                          ),
                      );
                      if (cellEntries.length === 0) {
                        return (
                          <td key={period.id} className="py-3 px-4">
                            <span className="inline-block px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium">
                              Free Period
                            </span>
                          </td>
                        );
                      }
                      return (
                        <td key={period.id} className="py-3 px-4 align-top">
                          <div className="space-y-1.5">
                            {cellEntries.map((entry) => {
                              const r = roomById.get(entry.roomId);
                              const conflict = conflictsByEntryId.get(entry.id);
                              const isCritical = conflict?.severity === 'critical';
                              return (
                                <div
                                  key={entry.id}
                                  title={conflict ? conflict.reasons.join(' | ') : undefined}
                                  className={`p-2 rounded border ${
                                    isCritical
                                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                                      : 'bg-blue-50/60 border-blue-200 text-slate-900'
                                  }`}
                                >
                                  <div className="font-semibold flex items-center justify-between gap-1">
                                    <span>{entry.subject}</span>
                                    {conflict && (
                                      <AlertTriangle
                                        className={`w-3.5 h-3.5 shrink-0 ${
                                          isCritical ? 'text-amber-700' : 'text-slate-500'
                                        }`}
                                      />
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-700 mt-0.5">
                                    {r ? `${r.blockName} ${r.roomNumber}` : entry.roomId} ·{' '}
                                    {entry.sectionName}
                                  </div>
                                  {entry.facultyName && (
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      {entry.facultyName}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* DAILY VIEW */}
        {viewMode === 'daily' && (
          <div className="p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-1.5 no-print">
              {OPERATING_DAYS.map((day) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    selectedDay === day
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {day}
                </button>
              ))}
            </div>

            <div className="space-y-2.5">
              {STANDARD_PERIODS.map((period) => {
                if (period.id === 'break') {
                  return (
                    <div
                      key={period.id}
                      className="px-4 py-2.5 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-between text-xs text-slate-600"
                    >
                      <span className="font-semibold">University Break Window</span>
                      <span className="font-mono tabular-nums">
                        {period.startTime}–{period.endTime}
                      </span>
                    </div>
                  );
                }

                const slotEntries = filteredEntries.filter(
                  (e) =>
                    e.day === selectedDay &&
                    intervalsOverlap(e.startTime, e.endTime, period.startTime, period.endTime),
                );

                return (
                  <div
                    key={period.id}
                    className={`p-3.5 rounded-lg border ${
                      slotEntries.length === 0
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="text-xs font-semibold text-slate-900">
                        {period.label} ·{' '}
                        <span className="font-mono tabular-nums text-slate-600">
                          {period.startTime}–{period.endTime}
                        </span>
                      </div>
                      {slotEntries.length === 0 ? (
                        <span className="text-xs font-semibold text-emerald-700">Free Period</span>
                      ) : (
                        <span className="text-xs font-medium text-blue-800">
                          {slotEntries.length} session{slotEntries.length === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>

                    {slotEntries.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                        {slotEntries.map((entry) => {
                          const r = roomById.get(entry.roomId);
                          const conflict = conflictsByEntryId.get(entry.id);
                          const isCritical = conflict?.severity === 'critical';
                          return (
                            <div
                              key={entry.id}
                              className={`p-2.5 rounded border text-xs ${
                                isCritical
                                  ? 'bg-amber-50 border-amber-300'
                                  : 'bg-blue-50/50 border-blue-200'
                              }`}
                            >
                              <div className="font-semibold text-slate-900 flex items-center justify-between gap-1">
                                <span>{entry.subject}</span>
                                {conflict && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800">
                                    <AlertTriangle className="w-3 h-3" />
                                    {conflict.severity === 'critical' ? 'Conflict' : 'Shared'}
                                  </span>
                                )}
                              </div>
                              <div className="text-slate-600 mt-0.5">
                                {entry.academicYear} · {entry.sectionName}
                              </div>
                              <div className="text-slate-600 font-mono tabular-nums mt-0.5">
                                {r ? `${r.blockName} ${r.roomNumber} (${r.label})` : entry.roomId}
                              </div>
                              {entry.facultyName && (
                                <div className="text-slate-500 mt-0.5">
                                  Faculty: {entry.facultyName}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* MONTHLY CALENDAR VIEW */}
        {viewMode === 'monthly' && (
          <div className="p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-700" />
                <span className="text-sm font-semibold text-slate-900">{monthLabel}</span>
              </div>
              <div className="flex items-center gap-1 no-print">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  aria-label="Previous month"
                  className="p-1.5 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  aria-label="Next month"
                  className="p-1.5 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-slate-500">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarGrid.map((cell, idx) => {
                if (!cell.iso || !cell.dayOfWeek) {
                  return <div key={`empty-${idx}`} className="h-20 rounded bg-slate-50/50" />;
                }
                const dayCount = filteredEntries.filter((e) => e.day === cell.dayOfWeek).length;
                const isSelected = cell.iso === selectedMonthDate;
                const isToday = cell.iso === todayIso;
                const isWeekend = cell.dayOfWeek === 'Sat' || cell.dayOfWeek === 'Sun';

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedMonthDate(cell.iso!)}
                    className={`h-20 p-2 rounded-md border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600'
                        : isWeekend
                          ? 'border-slate-200 bg-slate-50 text-slate-400'
                          : 'border-slate-200 bg-white hover:border-blue-300'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-mono tabular-nums font-semibold ${
                          isToday ? 'text-blue-700' : 'text-slate-800'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {isToday && (
                        <span className="text-[9px] font-semibold px-1 py-0.2 bg-blue-700 text-white rounded">
                          Today
                        </span>
                      )}
                    </div>
                    <div className="text-[11px]">
                      {isWeekend ? (
                        <span className="text-slate-400">Weekend</span>
                      ) : dayCount > 0 ? (
                        <span className="inline-block px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-medium">
                          {dayCount} class{dayCount === 1 ? '' : 'es'}
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-medium">Free</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Calendar Date Breakdown */}
            <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60">
              <div className="text-xs font-semibold text-slate-900 mb-2">
                Schedule for {selectedMonthDate} ({selectedMonthDayOfWeek})
              </div>
              {selectedMonthEntries.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No scheduled classes for this weekday under your active filters.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                  {selectedMonthEntries.map((entry) => {
                    const r = roomById.get(entry.roomId);
                    return (
                      <div
                        key={entry.id}
                        className="p-2.5 bg-white border border-slate-200 rounded text-xs"
                      >
                        <div className="font-semibold text-slate-900">{entry.subject}</div>
                        <div className="text-slate-600 mt-0.5">
                          {entry.academicYear} · {entry.sectionName}
                        </div>
                        <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                          {entry.startTime}–{entry.endTime} ·{' '}
                          {r ? `${r.blockName} ${r.roomNumber}` : entry.roomId}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Reference Source Documents */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Source University Timetable Documents & Floor Plan
            </h3>
            <p className="text-xs text-slate-500">
              Verified university records loaded into SpaceSlot.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowFloorPlan((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            {showFloorPlan ? 'Hide Room Plan Reference' : 'View Room Plan Reference'}
          </button>
        </div>

        {showFloorPlan && (
          <div className="mb-4 p-3 bg-slate-50 border border-slate-200 rounded-md">
            <img
              src="/assets/aistudio/plan_b1f4444d.jpeg"
              alt="University SVB and SMVB blocks room plan"
              className="max-h-[480px] mx-auto rounded border border-slate-200 object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {sourceDocuments.map((doc) => (
            <div
              key={doc.id}
              className="flex items-center justify-between gap-3 p-3 border border-slate-200 rounded-md"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-900 truncate">
                  <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                  <span className="truncate">{doc.title}</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {doc.fileName} · {doc.entryCount} sessions
                </div>
              </div>
              {doc.filePath && (
                <a
                  href={doc.filePath}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-blue-200 rounded whitespace-nowrap shrink-0"
                >
                  Open PDF
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
