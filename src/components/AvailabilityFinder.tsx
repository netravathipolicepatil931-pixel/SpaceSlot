import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  Search,
} from 'lucide-react';
import { STANDARD_PERIODS } from '../../shared/availability.ts';
import type {
  Block,
  Room,
  RoomAvailabilityItem,
  TimetableEntry,
  UserRole,
} from '../../shared/types.ts';
import { api, type AvailabilityResponse } from '../lib/api.ts';
import { RoomScheduleModal } from './RoomScheduleModal.tsx';

interface AvailabilityFinderProps {
  role: UserRole;
  blocks: Block[];
  refreshKey?: number;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function AvailabilityFinder({ role, blocks, refreshKey = 0 }: AvailabilityFinderProps) {
  const [date, setDate] = useState<string>(getTodayDateString);
  const [startTime, setStartTime] = useState<string>('08:30');
  const [endTime, setEndTime] = useState<string>('09:25');
  const [blockId, setBlockId] = useState<string>('');
  const [floor, setFloor] = useState<string>('');
  const [roomType, setRoomType] = useState<string>(role === 'student' ? 'Classroom' : 'teaching');
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'occupied'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [data, setData] = useState<AvailabilityResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedRoom, setSelectedRoom] = useState<{
    room: Room;
    entries: TimetableEntry[];
  } | null>(null);

  const availableFloors = useMemo(() => {
    if (blockId) {
      return blocks.find((b) => b.id === blockId)?.floors ?? [];
    }
    const set = new Set<string>();
    blocks.forEach((b) => b.floors.forEach((f) => set.add(f)));
    return Array.from(set);
  }, [blocks, blockId]);

  useEffect(() => {
    if (floor && !availableFloors.includes(floor)) {
      setFloor('');
    }
  }, [availableFloors, floor]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getAvailability({
          date,
          startTime,
          endTime,
          blockId: blockId || undefined,
          floor: floor || undefined,
          roomType: roomType || undefined,
          q: searchQuery.trim() || undefined,
        });
        if (!cancelled) {
          setData(res);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to calculate room availability.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [date, startTime, endTime, blockId, floor, roomType, searchQuery, refreshKey]);

  const visibleItems = useMemo(() => {
    if (!data) return [];
    return data.items.filter((item) => {
      if (statusFilter === 'available') return item.status === 'available';
      if (statusFilter === 'occupied') {
        return item.status === 'occupied' || item.status === 'conflict';
      }
      return true;
    });
  }, [data, statusFilter]);

  async function handleInspectRoom(item: RoomAvailabilityItem) {
    if (role === 'student') return;
    try {
      const res = await api.getRoomSchedule(item.room.id);
      setSelectedRoom(res);
    } catch {
      // Fall back to already loaded day entries if detail fetch fails
      setSelectedRoom({ room: item.room, entries: item.dayEntries });
    }
  }

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Matching Rooms</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {data?.summary.total ?? '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {data ? `${data.day} · ${data.startTime}–${data.endTime}` : 'Calculating...'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Available Now</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {data?.summary.available ?? '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Unscheduled in selected slot</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Occupied</div>
          <div className="mt-1 text-2xl font-semibold text-rose-700 font-mono tabular-nums">
            {data?.summary.occupied ?? '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Active timetable session</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">
            {role === 'admin' ? 'Slot Conflicts' : 'Non-Teaching Spaces'}
          </div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {role === 'admin'
              ? (data?.summary.conflicts ?? 0)
              : (data?.summary.nonTeaching ?? 0)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {role === 'admin' ? 'Overlapping room assignments' : 'Staff, Store & Enquiry rooms'}
          </div>
        </div>
      </div>

      {/* Query & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Date
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full pl-8 pr-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Start Time
            </label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              End Time
            </label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Block
            </label>
            <select
              value={blockId}
              onChange={(e) => setBlockId(e.target.value)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">All Blocks</option>
              {blocks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Floor
            </label>
            <select
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">All Floors</option>
              {availableFloors.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          {role !== 'student' ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Room Type
              </label>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value)}
                className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="teaching">Teaching Spaces</option>
                <option value="">All 31 Rooms</option>
                <option value="Classroom">Classroom</option>
                <option value="Lab">Lab</option>
                <option value="Seminar Hall">Seminar Hall</option>
                <option value="Library">Library</option>
                <option value="Staff Room">Staff Room</option>
                <option value="Store Room">Store Room</option>
                <option value="Enquiry Room">Enquiry Room</option>
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Space Filter
              </label>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value)}
                className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="Classroom">Classrooms Only</option>
                <option value="teaching">All Study & Class Spaces</option>
                <option value="Library">Libraries</option>
                <option value="Seminar Hall">Seminar Halls</option>
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          {/* Quick Period Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500 mr-1">Timetable Periods:</span>
            {STANDARD_PERIODS.filter((p) => p.id !== 'break').map((p) => {
              const active = startTime === p.startTime && endTime === p.endTime;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setStartTime(p.startTime);
                    setEndTime(p.endTime);
                  }}
                  className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {p.startTime}–{p.endTime}
                </button>
              );
            })}
          </div>

          {/* Search & Availability Status Switch */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search room or label..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              {(['all', 'available', 'occupied'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all' ? 'All' : tab === 'available' ? 'Available' : 'Occupied'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="text-sm font-semibold text-slate-900">
            Room Availability Results
          </div>
          {data && (
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              {data.date} ({data.day}) · {data.startTime}–{data.endTime}
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-6 space-y-2.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-900">No rooms match your current filters.</p>
            <p className="text-xs text-slate-500 mt-1">
              Adjust the block, floor, room type, or availability status filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Room</th>
                  <th className="py-2.5 px-4">Location</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Scheduled Session / Note</th>
                  {role !== 'student' && <th className="py-2.5 px-4 text-right">Details</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleItems.map((item) => (
                  <tr
                    key={item.room.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        {item.room.blockName} {item.room.roomNumber}
                      </div>
                      <div className="text-xs text-slate-500">{item.room.label}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {item.room.blockName} · {item.room.floor}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {item.room.roomType}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {item.status === 'available' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          Available
                        </span>
                      )}
                      {item.status === 'occupied' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                          <Clock className="w-4 h-4 shrink-0" />
                          Occupied
                        </span>
                      )}
                      {item.status === 'conflict' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          Conflict
                        </span>
                      )}
                      {item.status === 'non_teaching' && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                          <Info className="w-4 h-4 shrink-0" />
                          Non-Teaching
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {item.matchingEntries.length > 0 ? (
                        <div className="space-y-1">
                          {item.matchingEntries.map((entry) => (
                            <div key={entry.id}>
                              <span className="font-semibold text-slate-900">{entry.subject}</span>
                              <span className="text-slate-500">
                                {' '}
                                · {entry.academicYear} ({entry.sectionName}) ·{' '}
                              </span>
                              <span className="font-mono tabular-nums text-slate-600">
                                {entry.startTime}–{entry.endTime}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-500">{item.reason}</span>
                      )}
                    </td>
                    {role !== 'student' && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleInspectRoom(item)}
                          className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-blue-200 rounded transition-colors cursor-pointer"
                        >
                          View Schedule
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedRoom && (
        <RoomScheduleModal
          room={selectedRoom.room}
          entries={selectedRoom.entries}
          onClose={() => setSelectedRoom(null)}
        />
      )}
    </div>
  );
}
