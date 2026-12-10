import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkPlus,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Info,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  OPERATING_DAYS,
  STANDARD_PERIODS,
  getDayOfWeekFromDate,
} from '../../shared/availability.ts';
import type {
  Block,
  DayOfWeek,
  Room,
  RoomAvailabilityItem,
  TimetableEntry,
  UserRole,
} from '../../shared/types.ts';
import { buildRoomRecommendations, isConfiguredRoom } from '../lib/analytics.ts';
import { api, type AvailabilityResponse } from '../lib/api.ts';
import { exportAvailabilityCsv } from '../lib/exportUtils.ts';
import { useLocalPreferences, type SavedRoomSearch } from '../lib/preferences.ts';
import { RoomScheduleModal } from './RoomScheduleModal.tsx';

interface AvailabilityFinderProps {
  role: UserRole;
  blocks: Block[];
  refreshKey?: number;
  initialShowFavouritesOnly?: boolean;
}

const ALL_DAYS: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thurs', 'Fri', 'Sat', 'Sun'];

const JS_DAY_BY_LABEL: Record<DayOfWeek, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thurs: 4,
  Fri: 5,
  Sat: 6,
};

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getNextDateForDay(targetDay: DayOfWeek): string {
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetJsDay = JS_DAY_BY_LABEL[targetDay] ?? 1;
  const diff = (targetJsDay - base.getDay() + 7) % 7;
  base.setDate(base.getDate() + diff);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function AvailabilityFinder({
  role,
  blocks,
  refreshKey = 0,
  initialShowFavouritesOnly = false,
}: AvailabilityFinderProps) {
  const [date, setDate] = useState<string>(getTodayDateString);
  const [startTime, setStartTime] = useState<string>('08:30');
  const [endTime, setEndTime] = useState<string>('09:25');
  const [blockId, setBlockId] = useState<string>('');
  const [floor, setFloor] = useState<string>('');
  const [roomType, setRoomType] = useState<string>(role === 'student' ? 'Classroom' : 'teaching');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'available' | 'occupied' | 'conflict' | 'favourites'
  >(initialShowFavouritesOnly ? 'favourites' : 'all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [data, setData] = useState<AvailabilityResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedRoom, setSelectedRoom] = useState<{
    room: Room;
    entries: TimetableEntry[];
  } | null>(null);

  const [studentDayPreview, setStudentDayPreview] = useState<RoomAvailabilityItem | null>(null);

  const [savePromptOpen, setSavePromptOpen] = useState(false);
  const [saveSearchName, setSaveSearchName] = useState('');
  const [confirmClearPrefs, setConfirmClearPrefs] = useState(false);

  const {
    favouriteRoomIds,
    savedSearches,
    toggleFavouriteRoom,
    saveSearch,
    removeSavedSearch,
    clearAllPreferences,
  } = useLocalPreferences();

  const favouriteSet = useMemo(() => new Set(favouriteRoomIds), [favouriteRoomIds]);
  const selectedDay = useMemo(() => getDayOfWeekFromDate(date), [date]);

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

  const safeItems = useMemo(() => {
    if (!data) return [];
    // Never classify an unconfigured or unknown room as available
    return data.items.map((item) => {
      if (!isConfiguredRoom(item.room) && item.status === 'available') {
        return {
          ...item,
          status: 'non_teaching' as const,
          reason: 'Unconfigured room metadata (cannot be verified as available)',
        };
      }
      return item;
    });
  }, [data]);

  const recommendations = useMemo(
    () =>
      buildRoomRecommendations({
        items: safeItems,
        startTime,
        endTime,
        preferredRoomType: roomType,
        favouriteRoomIds,
        limit: 4,
      }),
    [safeItems, startTime, endTime, roomType, favouriteRoomIds],
  );

  const visibleItems = useMemo(() => {
    return safeItems.filter((item) => {
      if (statusFilter === 'available') return item.status === 'available';
      if (statusFilter === 'occupied') {
        return item.status === 'occupied' || item.status === 'conflict';
      }
      if (statusFilter === 'conflict') return item.status === 'conflict';
      if (statusFilter === 'favourites') return favouriteSet.has(item.room.id);
      return true;
    });
  }, [safeItems, statusFilter, favouriteSet]);

  async function handleInspectRoom(item: RoomAvailabilityItem) {
    if (role === 'student') {
      setStudentDayPreview(item);
      return;
    }
    try {
      const res = await api.getRoomSchedule(item.room.id);
      setSelectedRoom(res);
    } catch {
      setSelectedRoom({ room: item.room, entries: item.dayEntries });
    }
  }

  function handleSaveCurrentSearch() {
    const blockLabel = blocks.find((b) => b.id === blockId)?.name ?? 'All Blocks';
    const defaultName = `${selectedDay} ${startTime}–${endTime} · ${blockLabel}${
      floor ? ` · ${floor}` : ''
    }`;
    saveSearch({
      name: saveSearchName.trim() || defaultName,
      date,
      day: selectedDay,
      startTime,
      endTime,
      blockId,
      floor,
      roomType,
      searchQuery,
    });
    setSaveSearchName('');
    setSavePromptOpen(false);
  }

  function handleRestoreSavedSearch(preset: SavedRoomSearch) {
    if (preset.date && /^\d{4}-\d{2}-\d{2}$/.test(preset.date)) {
      setDate(preset.date);
    } else if (preset.day) {
      setDate(getNextDateForDay(preset.day));
    }
    setStartTime(preset.startTime);
    setEndTime(preset.endTime);
    setBlockId(preset.blockId);
    setFloor(preset.floor);
    setRoomType(role === 'student' ? 'Classroom' : preset.roomType);
    setSearchQuery(preset.searchQuery);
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
          <div className="mt-1 text-xs text-slate-500">Verified unscheduled teachable rooms</div>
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
            {role === 'admin' ? 'Slot Conflicts' : 'Favourite Rooms'}
          </div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {role === 'admin' ? (data?.summary.conflicts ?? 0) : favouriteRoomIds.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {role === 'admin'
              ? 'Overlapping room assignments'
              : 'Saved locally in your browser'}
          </div>
        </div>
      </div>

      {/* Query & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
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
            <label className="block text-xs font-medium text-slate-700 mb-1">Day</label>
            <select
              value={selectedDay}
              onChange={(e) => setDate(getNextDateForDay(e.target.value as DayOfWeek))}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {ALL_DAYS.map((d) => (
                <option key={d} value={d}>
                  {d} {OPERATING_DAYS.includes(d) ? '' : '(Weekend)'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">End Time</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Building</label>
            <select
              value={blockId}
              onChange={(e) => setBlockId(e.target.value)}
              className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
            <label className="block text-xs font-medium text-slate-700 mb-1">Floor</label>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Room Type</label>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value)}
                className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="teaching">Teaching Spaces</option>
                <option value="">All Rooms</option>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Space Type</label>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value)}
                className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="Classroom">Classrooms Only</option>
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-2 border-t border-slate-100">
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

          {/* Search, Status Switch & Save Search */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Room number or name..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'available', label: 'Available' },
                  { id: 'occupied', label: 'Occupied' },
                  { id: 'conflict', label: 'Conflicts' },
                  { id: 'favourites', label: `Favourites (${favouriteRoomIds.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSavePromptOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Save Search
            </button>
          </div>
        </div>

        {/* Save Search Inline Bar */}
        {savePromptOpen && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={saveSearchName}
              onChange={(e) => setSaveSearchName(e.target.value)}
              placeholder="Optional search label (e.g. Morning SVB Classrooms)"
              className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="button"
              onClick={handleSaveCurrentSearch}
              className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
            >
              Save to Local Preferences
            </button>
            <button
              type="button"
              onClick={() => setSavePromptOpen(false)}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Saved Searches & Local Preferences Bar */}
        {(savedSearches.length > 0 || favouriteRoomIds.length > 0) && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1">
                <Bookmark className="w-3.5 h-3.5 text-blue-700" />
                Saved Searches:
              </span>
              {savedSearches.length === 0 ? (
                <span className="text-[11px] text-slate-400">
                  No saved filters yet (favourites saved: {favouriteRoomIds.length})
                </span>
              ) : (
                savedSearches.map((preset) => (
                  <div
                    key={preset.id}
                    className="inline-flex items-center bg-slate-50 border border-slate-200 rounded-md overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => handleRestoreSavedSearch(preset)}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer"
                    >
                      {preset.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSavedSearch(preset.id)}
                      aria-label={`Remove saved search ${preset.name}`}
                      className="px-1.5 py-1 text-slate-400 hover:text-rose-700 border-l border-slate-200 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {!confirmClearPrefs ? (
              <button
                type="button"
                onClick={() => setConfirmClearPrefs(true)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-700 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Clear Local Preferences
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-600">Clear favourites & searches?</span>
                <button
                  type="button"
                  onClick={() => {
                    clearAllPreferences();
                    setConfirmClearPrefs(false);
                    if (statusFilter === 'favourites') setStatusFilter('all');
                  }}
                  className="px-2 py-0.5 text-[11px] font-medium text-white bg-rose-700 rounded cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearPrefs(false)}
                  className="px-2 py-0.5 text-[11px] font-medium text-slate-600 border border-slate-300 rounded cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Smart Recommendations Panel */}
      {!loading && !error && recommendations.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-md bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Recommended Spaces for {selectedDay} · {startTime}–{endTime}
                </h3>
                <p className="text-xs text-slate-500">
                  Ranked strictly by schedule availability, free buffer duration, room type, and your local favourites.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {recommendations.map((rec, idx) => {
              const isFav = favouriteSet.has(rec.item.room.id);
              return (
                <div
                  key={rec.item.room.id}
                  className="border border-slate-200 hover:border-blue-300 rounded-lg p-3.5 bg-slate-50/50 flex flex-col justify-between gap-3 transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">
                            #{idx + 1} Best Match
                          </span>
                          <span className="text-[11px] font-medium text-emerald-700">
                            Available
                          </span>
                        </div>
                        <div className="mt-1.5 font-mono font-semibold text-sm text-slate-900 tabular-nums">
                          {rec.item.room.blockName} {rec.item.room.roomNumber}
                        </div>
                        <div className="text-xs text-slate-600">
                          {rec.item.room.label} · {rec.item.room.floor}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleFavouriteRoom(rec.item.room.id)}
                        aria-label={
                          isFav
                            ? `Remove ${rec.item.room.blockName} ${rec.item.room.roomNumber} from favourites`
                            : `Save ${rec.item.room.blockName} ${rec.item.room.roomNumber} to favourites`
                        }
                        className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                          isFav
                            ? 'bg-amber-50 border-amber-200 text-amber-600'
                            : 'bg-white border-slate-200 text-slate-400 hover:text-amber-600'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-500' : ''}`} />
                      </button>
                    </div>

                    <ul className="mt-2.5 space-y-1">
                      {rec.reasons.map((reason) => (
                        <li key={reason} className="text-[11px] text-slate-600 flex items-start gap-1.5">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleInspectRoom(rec.item)}
                    className="w-full py-1.5 px-2.5 text-xs font-medium text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded transition-colors cursor-pointer"
                  >
                    {role === 'student' ? "View Today's Slots" : 'Inspect Room Schedule'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden print-clean">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Room Availability Results ({visibleItems.length})
            </div>
            {data && (
              <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                {data.date} ({data.day}) · {data.startTime}–{data.endTime}
              </div>
            )}
          </div>
          {data && visibleItems.length > 0 && (
            <button
              type="button"
              onClick={() =>
                exportAvailabilityCsv({
                  date: data.date,
                  day: data.day,
                  startTime: data.startTime,
                  endTime: data.endTime,
                  items: visibleItems,
                })
              }
              className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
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
            <p className="text-sm font-medium text-slate-900">
              No rooms match your current filters.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {statusFilter === 'favourites'
                ? 'Star any room to add it to your local favourites list.'
                : 'Adjust the building, floor, room type, or availability status filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-3 w-10 no-print">Fav</th>
                  <th className="py-2.5 px-4">Room</th>
                  <th className="py-2.5 px-4">Location</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Scheduled Session / Note</th>
                  <th className="py-2.5 px-4 text-right no-print">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleItems.map((item) => {
                  const isFav = favouriteSet.has(item.room.id);
                  return (
                    <tr
                      key={item.room.id}
                      className={`transition-colors ${
                        item.status === 'conflict'
                          ? 'bg-amber-50/40 hover:bg-amber-50/70'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 px-3 no-print">
                        <button
                          type="button"
                          onClick={() => toggleFavouriteRoom(item.room.id)}
                          aria-label={
                            isFav
                              ? `Remove ${item.room.blockName} ${item.room.roomNumber} from favourites`
                              : `Add ${item.room.blockName} ${item.room.roomNumber} to favourites`
                          }
                          className={`p-1.5 rounded transition-colors cursor-pointer ${
                            isFav
                              ? 'text-amber-500 hover:bg-amber-50'
                              : 'text-slate-300 hover:text-amber-500 hover:bg-slate-100'
                          }`}
                        >
                          <Star className={`w-4 h-4 ${isFav ? 'fill-amber-500' : ''}`} />
                        </button>
                      </td>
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
                                <span className="font-semibold text-slate-900">
                                  {entry.subject}
                                </span>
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
                      <td className="py-3 px-4 text-right whitespace-nowrap no-print">
                        <button
                          type="button"
                          onClick={() => handleInspectRoom(item)}
                          className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-blue-200 rounded transition-colors cursor-pointer"
                        >
                          {role === 'student' ? "Day's Slots" : 'View Schedule'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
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

      {/* Student Day-Only Schedule Modal (uses only data returned by /api/availability) */}
      {studentDayPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {studentDayPreview.room.blockName} {studentDayPreview.room.roomNumber} ·{' '}
                  {studentDayPreview.room.label}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {studentDayPreview.room.floor} · {date} ({selectedDay})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStudentDayPreview(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[70vh] overflow-auto">
              {studentDayPreview.dayEntries.length === 0 ? (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-900">
                  No classes scheduled in this classroom on {selectedDay}.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                  {studentDayPreview.dayEntries.map((entry) => (
                    <div key={entry.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">{entry.subject}</div>
                        <div className="text-slate-500 mt-0.5">
                          {entry.academicYear} · {entry.sectionName}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-slate-700 shrink-0">
                        {entry.startTime}–{entry.endTime}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
