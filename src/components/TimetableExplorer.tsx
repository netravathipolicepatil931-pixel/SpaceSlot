import { useMemo, useState } from 'react';
import { ExternalLink, FileText, Image as ImageIcon } from 'lucide-react';
import { OPERATING_DAYS, STANDARD_PERIODS } from '../../shared/availability.ts';
import type {
  ProgramSection,
  Room,
  SourceDocument,
  TimetableEntry,
} from '../../shared/types.ts';

interface TimetableExplorerProps {
  sections: ProgramSection[];
  rooms: Room[];
  timetables: TimetableEntry[];
  sourceDocuments: SourceDocument[];
}

export function TimetableExplorer({
  sections,
  rooms,
  timetables,
  sourceDocuments,
}: TimetableExplorerProps) {
  const [viewBy, setViewBy] = useState<'section' | 'room'>('section');
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    sections[0]?.id ?? '',
  );
  const [selectedRoomId, setSelectedRoomId] = useState<string>(
    rooms.find((r) => r.isTeachable)?.id ?? rooms[0]?.id ?? '',
  );
  const [showFloorPlan, setShowFloorPlan] = useState<boolean>(false);

  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const classPeriods = STANDARD_PERIODS.filter((p) => p.id !== 'break');

  const activeSection = sections.find((s) => s.id === selectedSectionId) ?? sections[0];
  const activeRoom = rooms.find((r) => r.id === selectedRoomId) ?? rooms[0];

  const relevantEntries = useMemo(() => {
    if (viewBy === 'section' && activeSection) {
      return timetables.filter((t) => t.sectionId === activeSection.id);
    }
    if (viewBy === 'room' && activeRoom) {
      return timetables.filter((t) => t.roomId === activeRoom.id);
    }
    return [];
  }, [viewBy, activeSection, activeRoom, timetables]);

  return (
    <div className="space-y-6">
      {/* Mode & Selector Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
          <button
            type="button"
            onClick={() => setViewBy('section')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
              viewBy === 'section'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Course & Section
          </button>
          <button
            type="button"
            onClick={() => setViewBy('room')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
              viewBy === 'room'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Room
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {viewBy === 'section' ? (
            <select
              value={activeSection?.id ?? ''}
              onChange={(e) => setSelectedSectionId(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.academicYear} · {s.sectionName}
                </option>
              ))}
            </select>
          ) : (
            <select
              value={activeRoom?.id ?? ''}
              onChange={(e) => setSelectedRoomId(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {rooms
                .filter((r) => r.isTeachable)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.blockName} {r.roomNumber} — {r.label}
                  </option>
                ))}
            </select>
          )}
        </div>
      </div>

      {/* Weekly Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {viewBy === 'section' && activeSection
                ? `${activeSection.academicYear} · ${activeSection.sectionName}`
                : activeRoom
                  ? `${activeRoom.blockName} ${activeRoom.roomNumber} · ${activeRoom.label}`
                  : 'Weekly Schedule'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {viewBy === 'section' && activeSection
                ? `Home Room: ${roomById.get(activeSection.homeRoomId)?.blockName ?? ''} ${roomById.get(activeSection.homeRoomId)?.roomNumber ?? ''}`
                : activeRoom
                  ? `${activeRoom.blockName} · ${activeRoom.floor} · ${activeRoom.roomType}`
                  : ''}
            </p>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Break: 10:20–10:40
          </div>
        </div>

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
                    const cellEntries = relevantEntries.filter(
                      (e) =>
                        e.day === day &&
                        e.startTime === period.startTime &&
                        e.endTime === period.endTime,
                    );
                    if (cellEntries.length === 0) {
                      return (
                        <td key={period.id} className="py-3 px-4 text-slate-400">
                          {viewBy === 'room' ? (
                            <span className="text-emerald-700 font-medium">Available</span>
                          ) : (
                            '---'
                          )}
                        </td>
                      );
                    }
                    return (
                      <td key={period.id} className="py-3 px-4 align-top">
                        <div className="space-y-1.5">
                          {cellEntries.map((entry) => {
                            const r = roomById.get(entry.roomId);
                            return (
                              <div
                                key={entry.id}
                                className="p-2 bg-slate-50 border border-slate-200 rounded"
                              >
                                <div className="font-semibold text-slate-900">
                                  {entry.subject}
                                </div>
                                <div className="text-[11px] text-slate-600 mt-0.5">
                                  {viewBy === 'section'
                                    ? `${r ? `${r.blockName} ${r.roomNumber}` : entry.roomId}`
                                    : `${entry.academicYear} · ${entry.sectionName}`}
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
      </div>

      {/* Reference Source Documents */}
      <div className="bg-white border border-slate-200 rounded-lg p-4">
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
