import { X, Clock, MapPin } from 'lucide-react';
import { OPERATING_DAYS, STANDARD_PERIODS } from '../../shared/availability.ts';
import type { Room, TimetableEntry } from '../../shared/types.ts';

interface RoomScheduleModalProps {
  room: Room | null;
  entries: TimetableEntry[];
  onClose: () => void;
}

export function RoomScheduleModal({ room, entries, onClose }: RoomScheduleModalProps) {
  if (!room) return null;

  const classPeriods = STANDARD_PERIODS.filter((p) => p.id !== 'break');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-schedule-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <h2 id="room-schedule-title" className="text-lg font-semibold text-slate-900">
              {room.blockName} {room.roomNumber} · {room.label}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {room.blockName} · {room.floor}
              </span>
              <span aria-hidden="true">·</span>
              <span>Type: {room.roomType}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {entries.length} scheduled sessions / week
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room schedule"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-auto space-y-5">
          {!room.isTeachable ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md text-sm text-slate-700">
              This space is designated as a <strong>{room.roomType}</strong> and is not scheduled for teaching sessions.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 font-semibold w-24">Day</th>
                    {classPeriods.map((period) => (
                      <th key={period.id} className="py-2.5 px-3 font-semibold">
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
                      <td className="py-3 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        {day}
                      </td>
                      {classPeriods.map((period) => {
                        const slotEntries = entries.filter(
                          (e) =>
                            e.day === day &&
                            e.startTime === period.startTime &&
                            e.endTime === period.endTime,
                        );

                        if (slotEntries.length === 0) {
                          return (
                            <td key={period.id} className="py-3 px-3 text-emerald-700">
                              <span className="font-medium">Available</span>
                            </td>
                          );
                        }

                        return (
                          <td key={period.id} className="py-3 px-3 align-top">
                            <div className="space-y-1.5">
                              {slotEntries.map((entry) => (
                                <div
                                  key={entry.id}
                                  className={`p-2 rounded border ${
                                    slotEntries.length > 1 && room.roomType !== 'Library'
                                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                                      : 'bg-slate-50 border-slate-200 text-slate-900'
                                  }`}
                                >
                                  <div className="font-semibold">{entry.subject}</div>
                                  <div className="text-[11px] text-slate-600 mt-0.5">
                                    {entry.academicYear} · {entry.sectionName}
                                  </div>
                                  {entry.facultyName && (
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      Faculty: {entry.facultyName}
                                    </div>
                                  )}
                                </div>
                              ))}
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

          {entries.some(
            (e) =>
              !classPeriods.some(
                (p) => p.startTime === e.startTime && p.endTime === e.endTime,
              ),
          ) && (
            <div>
              <h3 className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Additional Custom-Time Sessions
              </h3>
              <div className="border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
                {entries
                  .filter(
                    (e) =>
                      !classPeriods.some(
                        (p) => p.startTime === e.startTime && p.endTime === e.endTime,
                      ),
                  )
                  .map((e) => (
                    <div key={e.id} className="px-3 py-2 flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-slate-900">{e.subject}</span>
                        <span className="text-slate-500 ml-2">
                          {e.academicYear} · {e.sectionName}
                        </span>
                      </div>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {e.day} {e.startTime}–{e.endTime}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
