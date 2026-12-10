import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { OPERATING_DAYS } from '../../shared/availability.ts';
import type {
  Block,
  ConflictItem,
  ProgramSection,
  Room,
  TimetableEntry,
} from '../../shared/types.ts';
import { exportConflictsCsv } from '../lib/exportUtils.ts';

interface ConflictAuditViewProps {
  conflicts: ConflictItem[];
  blocks: Block[];
  rooms: Room[];
  sections: ProgramSection[];
  onEditEntry: (entry: TimetableEntry) => void;
  onDeleteEntry: (entryId: string) => void;
}

function explainConflictWhy(conflict: ConflictItem): string {
  if (conflict.kind === 'room_overlap') {
    return `Two or more teaching sessions are assigned to ${conflict.roomLabel} during the overlapping time interval ${conflict.startTime}–${conflict.endTime} on ${conflict.day}. Because a non-library room can only host one class at a time, one session must be moved to an available room or another time slot.`;
  }
  if (conflict.kind === 'section_overlap') {
    return `Section ${
      conflict.sectionLabel ?? 'listed'
    } is scheduled for two different classes at the same time (${conflict.day} ${
      conflict.startTime
    }–${conflict.endTime}). Students in one section cannot attend simultaneous classes.`;
  }
  return `Multiple sections are scheduled in ${conflict.roomLabel} during ${conflict.day} ${conflict.startTime}–${conflict.endTime}. Libraries permit shared occupancy, so this is surfaced as an informational notice rather than a critical conflict.`;
}

export function ConflictAuditView({
  conflicts,
  blocks,
  rooms,
  sections,
  onEditEntry,
  onDeleteEntry,
}: ConflictAuditViewProps) {
  const [blockFilter, setBlockFilter] = useState('');
  const [roomFilter, setRoomFilter] = useState('');
  const [dayFilter, setDayFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'notice'>('all');
  const [selectedConflict, setSelectedConflict] = useState<ConflictItem | null>(null);

  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const filteredConflicts = useMemo(() => {
    return conflicts.filter((c) => {
      if (severityFilter !== 'all' && c.severity !== severityFilter) return false;
      if (dayFilter && c.day !== dayFilter) return false;
      if (roomFilter) {
        const matchesRoom =
          c.roomId === roomFilter || c.entries.some((e) => e.roomId === roomFilter);
        if (!matchesRoom) return false;
      }
      if (blockFilter) {
        const matchesBlock = c.entries.some(
          (e) => roomById.get(e.roomId)?.blockId === blockFilter,
        );
        if (!matchesBlock) return false;
      }
      if (sectionFilter) {
        const matchesSection = c.entries.some((e) => e.sectionId === sectionFilter);
        if (!matchesSection) return false;
      }
      return true;
    });
  }, [conflicts, severityFilter, dayFilter, roomFilter, blockFilter, sectionFilter, roomById]);

  const criticalCount = conflicts.filter((c) => c.severity === 'critical').length;
  const noticeCount = conflicts.length - criticalCount;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-5 print-clean">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Enhanced Timetable Conflict Audit
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Powered by <span className="font-mono">detectTimetableConflicts()</span> across all
              rooms and sections. No conflicting entries are altered automatically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <span className="text-xs font-mono tabular-nums text-slate-600 mr-2">
              {criticalCount} Critical · {noticeCount} Shared Notices
            </span>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Audit
            </button>
            <button
              type="button"
              disabled={filteredConflicts.length === 0}
              onClick={() => exportConflictsCsv(filteredConflicts)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV ({filteredConflicts.length})
            </button>
          </div>
        </div>

        {/* Multi-dimensional Filters */}
        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 no-print">
          <select
            value={blockFilter}
            onChange={(e) => {
              setBlockFilter(e.target.value);
              setRoomFilter('');
            }}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="">All Buildings</option>
            {blocks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={roomFilter}
            onChange={(e) => setRoomFilter(e.target.value)}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="">All Rooms</option>
            {rooms
              .filter((r) => !blockFilter || r.blockId === blockFilter)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.blockName} {r.roomNumber} · {r.label}
                </option>
              ))}
          </select>

          <select
            value={dayFilter}
            onChange={(e) => setDayFilter(e.target.value)}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="">All Days</option>
            {OPERATING_DAYS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="">All Courses & Sections</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.academicYear} · {s.sectionName}
              </option>
            ))}
          </select>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as 'all' | 'critical' | 'notice')}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
          >
            <option value="all">All Severities ({conflicts.length})</option>
            <option value="critical">Critical Conflicts ({criticalCount})</option>
            <option value="notice">Shared Notices ({noticeCount})</option>
          </select>
        </div>

        {conflicts.length === 0 ? (
          <div className="mt-6 p-6 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-3 text-sm text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>Zero room or section conflicts detected across all timetables.</span>
          </div>
        ) : filteredConflicts.length === 0 ? (
          <div className="mt-6 p-6 bg-slate-50 border border-slate-200 rounded-md text-center text-xs text-slate-600">
            No conflicts match the selected building, room, day, or section filters.
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            {filteredConflicts.map((conflict) => (
              <div
                key={conflict.id}
                className={`border rounded-lg p-4 ${
                  conflict.severity === 'critical'
                    ? 'bg-amber-50/50 border-amber-300'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        conflict.severity === 'critical' ? 'text-amber-700' : 'text-slate-500'
                      }`}
                    />
                    <span className="text-sm font-semibold text-slate-900">
                      {conflict.roomLabel}
                    </span>
                    <span className="text-xs text-slate-500">·</span>
                    <span className="text-xs font-mono tabular-nums text-slate-700">
                      {conflict.day} {conflict.startTime}–{conflict.endTime}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded ${
                        conflict.severity === 'critical'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {conflict.kind === 'room_overlap'
                        ? 'Critical Room Overlap'
                        : conflict.kind === 'section_overlap'
                          ? 'Critical Section Overlap'
                          : 'Shared Library Facility'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedConflict(conflict)}
                      className="no-print inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Inspect Detail
                    </button>
                  </div>
                </div>

                <p className="mt-2 text-xs text-slate-800 font-medium">{conflict.description}</p>
                <p className="mt-1 text-xs text-slate-600">{explainConflictWhy(conflict)}</p>

                <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {conflict.entries.map((entry) => {
                    const room = roomById.get(entry.roomId);
                    return (
                      <div
                        key={entry.id}
                        className="bg-white border border-slate-200 rounded-md p-3 flex items-center justify-between gap-2"
                      >
                        <div className="text-xs min-w-0">
                          <div className="font-semibold text-slate-900 truncate">
                            {entry.academicYear} · {entry.sectionName} — {entry.subject}
                          </div>
                          <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                            {entry.day} {entry.startTime}–{entry.endTime} ·{' '}
                            {room ? `${room.blockName} ${room.roomNumber}` : entry.roomId}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 no-print">
                          <button
                            type="button"
                            onClick={() => onEditEntry(entry)}
                            className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-blue-200 rounded cursor-pointer"
                          >
                            Reassign
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(entry.id)}
                            className="p-1.5 text-rose-700 hover:bg-rose-50 border border-rose-200 rounded cursor-pointer"
                            aria-label="Delete conflicting session"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Conflict Detail Modal */}
      {selectedConflict && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Conflict Detail Audit</h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {selectedConflict.day} · {selectedConflict.startTime}–{selectedConflict.endTime} ·{' '}
                  {selectedConflict.roomLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedConflict(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Close conflict detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[75vh] overflow-auto">
              <div className="p-3.5 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                <div className="font-semibold">Why this conflict exists</div>
                <p>{explainConflictWhy(selectedConflict)}</p>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-700 mb-2">
                  Conflicting Timetable Entries ({selectedConflict.entries.length})
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {selectedConflict.entries.map((entry, idx) => {
                    const room = roomById.get(entry.roomId);
                    return (
                      <div
                        key={entry.id}
                        className="p-3.5 border border-slate-200 rounded-md space-y-2 text-xs"
                      >
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Entry #{idx + 1} · ID {entry.id}
                        </div>
                        <div className="text-sm font-semibold text-slate-900">{entry.subject}</div>
                        <dl className="space-y-1 text-slate-600">
                          <div>
                            <dt className="inline font-medium text-slate-700">Section: </dt>
                            <dd className="inline">
                              {entry.academicYear} · {entry.sectionName}
                            </dd>
                          </div>
                          <div>
                            <dt className="inline font-medium text-slate-700">Room: </dt>
                            <dd className="inline font-mono">
                              {room
                                ? `${room.blockName} ${room.roomNumber} (${room.label})`
                                : entry.roomId}
                            </dd>
                          </div>
                          <div>
                            <dt className="inline font-medium text-slate-700">Time: </dt>
                            <dd className="inline font-mono tabular-nums">
                              {entry.day} {entry.startTime}–{entry.endTime}
                            </dd>
                          </div>
                          <div>
                            <dt className="inline font-medium text-slate-700">Faculty: </dt>
                            <dd className="inline">{entry.facultyName || 'Not Assigned'}</dd>
                          </div>
                        </dl>
                        <div className="pt-2 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedConflict(null);
                              onEditEntry(entry);
                            }}
                            className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer"
                          >
                            Reassign Session
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedConflict(null);
                              onDeleteEntry(entry.id);
                            }}
                            className="px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 border border-rose-200 rounded cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
