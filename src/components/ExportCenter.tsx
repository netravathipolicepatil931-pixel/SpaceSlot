import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Download,
  FileSpreadsheet,
  Printer,
} from 'lucide-react';
import { STANDARD_PERIODS } from '../../shared/availability.ts';
import type {
  Block,
  ConflictItem,
  FacultyMember,
  ProgramSection,
  Room,
  TimetableEntry,
  UserRole,
} from '../../shared/types.ts';
import { computeCampusAnalytics } from '../lib/analytics.ts';
import { api } from '../lib/api.ts';
import {
  exportAvailabilityCsv,
  exportConflictsCsv,
  exportTimetableIcs,
  exportUtilizationCsv,
} from '../lib/exportUtils.ts';

interface ExportCenterProps {
  role: UserRole;
  blocks: Block[];
  rooms: Room[];
  sections: ProgramSection[];
  faculty: FacultyMember[];
  timetables: TimetableEntry[];
  conflicts?: ConflictItem[];
}

function getTodayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

export function ExportCenter({
  role,
  blocks,
  rooms,
  sections,
  faculty,
  timetables,
  conflicts = [],
}: ExportCenterProps) {
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const [availDate, setAvailDate] = useState<string>(getTodayDateString);
  const [availStart, setAvailStart] = useState<string>('08:30');
  const [availEnd, setAvailEnd] = useState<string>('09:25');
  const [availBlockId, setAvailBlockId] = useState<string>('');
  const [exportingAvail, setExportingAvail] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const filteredTimetableEntries = useMemo(() => {
    if (!selectedSectionId) return timetables;
    return timetables.filter((t) => t.sectionId === selectedSectionId);
  }, [timetables, selectedSectionId]);

  const analytics = useMemo(
    () =>
      computeCampusAnalytics({
        blocks,
        rooms,
        sections,
        faculty,
        timetables,
        conflicts,
      }),
    [blocks, rooms, sections, faculty, timetables, conflicts],
  );

  async function handleExportAvailabilityCsv() {
    setExportingAvail(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await api.getAvailability({
        date: availDate,
        startTime: availStart,
        endTime: availEnd,
        blockId: availBlockId || undefined,
        roomType: role === 'student' ? 'Classroom' : undefined,
      });
      exportAvailabilityCsv({
        date: res.date,
        day: res.day,
        startTime: res.startTime,
        endTime: res.endTime,
        items: res.items,
      });
      setStatusMessage(
        `Downloaded availability report (${res.items.length} rooms for ${res.date} ${res.startTime}–${res.endTime}).`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to export room availability report.',
      );
    } finally {
      setExportingAvail(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 no-print">
        <h2 className="text-base font-semibold text-slate-900">SpaceSlot Export Center</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Download read-only calendar files, CSV reports, and print-ready summaries generated from
          verified API responses.
        </p>

        {statusMessage && (
          <div className="mt-3 px-3.5 py-2.5 text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-md">
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div className="mt-3 px-3.5 py-2.5 text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-md">
            {errorMessage}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 no-print">
        {/* 1. Timetable ICS & Print */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Timetable ICS Calendar & Print
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Export weekly timetable sessions as an RFC 5545 .ics calendar or print a clean
                schedule sheet.
              </p>
            </div>
          </div>

          {timetables.length === 0 ? (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600">
              Full section timetable exports are available to Faculty and Admin sessions. Students
              can export Classroom Availability reports on the right.
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Timetable Scope
                </label>
                <select
                  value={selectedSectionId}
                  onChange={(e) => setSelectedSectionId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="">All Sections ({timetables.length} sessions)</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.academicYear} · {s.sectionName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={filteredTimetableEntries.length === 0}
                  onClick={() => {
                    exportTimetableIcs({
                      entries: filteredTimetableEntries,
                      rooms,
                      calendarName: selectedSectionId
                        ? `SpaceSlot - ${
                            sections.find((s) => s.id === selectedSectionId)?.sectionName ??
                            'Section'
                          }`
                        : 'SpaceSlot University Timetable',
                    });
                    setStatusMessage(
                      `Exported ${filteredTimetableEntries.length} timetable sessions to ICS.`,
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download ICS ({filteredTimetableEntries.length})
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Timetable Sheet
                </button>
              </div>
            </>
          )}
        </div>

        {/* 2. Room Availability CSV */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Room Availability Report (CSV)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Queries the live availability engine for the selected date and slot and exports a
                CSV report.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Date</label>
              <input
                type="date"
                value={availDate}
                onChange={(e) => setAvailDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Building</label>
              <select
                value={availBlockId}
                onChange={(e) => setAvailBlockId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value="">All Buildings</option>
                {blocks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Start Time
              </label>
              <input
                type="time"
                value={availStart}
                onChange={(e) => setAvailStart(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">End Time</label>
              <input
                type="time"
                value={availEnd}
                onChange={(e) => setAvailEnd(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {STANDARD_PERIODS.filter((p) => p.id !== 'break').map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setAvailStart(p.startTime);
                  setAvailEnd(p.endTime);
                }}
                className="px-2 py-1 text-[11px] font-mono border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
              >
                {p.startTime}–{p.endTime}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={exportingAvail}
            onClick={handleExportAvailabilityCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingAvail ? 'Generating CSV...' : 'Download Availability CSV'}
          </button>
        </div>

        {/* 3. Utilization Summary CSV */}
        {timetables.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Utilization Summary Report (CSV)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Per-room weekly occupancy, session counts, and utilization percentages across{' '}
                  {analytics.teachableRoomsCount} teachable rooms.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                exportUtilizationCsv(analytics);
                setStatusMessage(
                  `Downloaded utilization summary for ${analytics.allRoomStats.length} teachable rooms.`,
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Utilization CSV
            </button>
          </div>
        )}

        {/* 4. Conflict Report CSV (Admin Only) */}
        {role === 'admin' && (
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Conflict Audit Report (CSV)</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Exports all {conflicts.length} detected room/section overlaps and shared library
                  notices without altering any timetable records.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                exportConflictsCsv(conflicts);
                setStatusMessage(`Downloaded conflict audit CSV (${conflicts.length} records).`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Conflict Report CSV ({conflicts.length})
            </button>
          </div>
        )}
      </div>

      {/* Print-only Timetable Table */}
      {filteredTimetableEntries.length > 0 && (
        <div className="hidden print-only space-y-3">
          <div className="border-b border-slate-300 pb-2">
            <h1 className="text-lg font-bold text-slate-900">
              SpaceSlot Timetable Print Sheet
            </h1>
            <p className="text-xs text-slate-600">
              {filteredTimetableEntries.length} sessions · Printed {new Date().toLocaleString()}
            </p>
          </div>
          <table className="w-full text-left border-collapse text-xs border border-slate-300">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300">
                <th className="py-2 px-3">Day & Time</th>
                <th className="py-2 px-3">Academic Year / Section</th>
                <th className="py-2 px-3">Subject</th>
                <th className="py-2 px-3">Room</th>
                <th className="py-2 px-3">Faculty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredTimetableEntries.map((entry) => {
                const room = roomById.get(entry.roomId);
                return (
                  <tr key={entry.id}>
                    <td className="py-1.5 px-3 font-mono">
                      {entry.day} {entry.startTime}–{entry.endTime}
                    </td>
                    <td className="py-1.5 px-3">
                      {entry.academicYear} · {entry.sectionName}
                    </td>
                    <td className="py-1.5 px-3 font-semibold">{entry.subject}</td>
                    <td className="py-1.5 px-3 font-mono">
                      {room ? `${room.blockName} ${room.roomNumber}` : entry.roomId}
                    </td>
                    <td className="py-1.5 px-3">{entry.facultyName || 'Not Assigned'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
