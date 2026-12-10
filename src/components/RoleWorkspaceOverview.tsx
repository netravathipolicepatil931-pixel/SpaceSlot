import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Clock,
  Compass,
  FileText,
  Info,
  Star,
  Trash2,
} from 'lucide-react';
import {
  OPERATING_DAYS,
  getDayOfWeekFromDate,
  parseTimeToMinutes,
} from '../../shared/availability.ts';
import type {
  AuthUser,
  Block,
  Room,
  RoomAvailabilityItem,
  SourceDocument,
  TimetableEntry,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { useLocalPreferences } from '../lib/preferences.ts';

interface RoleWorkspaceOverviewProps {
  user: AuthUser;
  blocks: Block[];
  rooms: Room[];
  timetables: TimetableEntry[];
  sourceDocuments: SourceDocument[];
  onNavigate: (tab: string) => void;
}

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

export function RoleWorkspaceOverview({
  user,
  blocks,
  rooms,
  timetables,
  sourceDocuments,
  onNavigate,
}: RoleWorkspaceOverviewProps) {
  const todayIso = useMemo(getTodayIsoDate, []);
  const todayDay = useMemo(() => getDayOfWeekFromDate(todayIso), [todayIso]);
  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const { favouriteRoomIds, removeFavouriteRoom } = useLocalPreferences();

  const favouriteRooms = useMemo(
    () => favouriteRoomIds.map((id) => roomById.get(id)).filter((r): r is Room => Boolean(r)),
    [favouriteRoomIds, roomById],
  );

  // Student-only read-only fetch of today's classroom schedule via authorized /api/availability
  const [studentTodayItems, setStudentTodayItems] = useState<RoomAvailabilityItem[]>([]);
  const [studentLoading, setStudentLoading] = useState(false);

  useEffect(() => {
    if (user.role !== 'student' || timetables.length > 0) return;
    let cancelled = false;
    async function loadTodayClassrooms() {
      setStudentLoading(true);
      try {
        const res = await api.getAvailability({
          date: todayIso,
          startTime: '08:30',
          endTime: '12:30',
          roomType: 'Classroom',
        });
        if (!cancelled) setStudentTodayItems(res.items);
      } catch {
        // Non-blocking
      } finally {
        if (!cancelled) setStudentLoading(false);
      }
    }
    loadTodayClassrooms();
    return () => {
      cancelled = true;
    };
  }, [user.role, timetables.length, todayIso]);

  // Faculty matching entries (never assuming assignment if none match)
  const personalFacultyEntries = useMemo(() => {
    if (user.role !== 'faculty') return [];
    const targetName = user.name.trim().toLowerCase();
    return timetables.filter(
      (t) => t.facultyName && t.facultyName.trim().toLowerCase() === targetName,
    );
  }, [user.role, user.name, timetables]);

  const effectiveTodayEntries = useMemo(() => {
    if (user.role === 'faculty') {
      const source = personalFacultyEntries.length > 0 ? personalFacultyEntries : timetables;
      return source
        .filter((e) => e.day === todayDay)
        .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
    }
    if (timetables.length > 0) {
      return timetables
        .filter((e) => e.day === todayDay)
        .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
    }
    // Student fallback strictly from authorized /api/availability classroom dayEntries
    const entries: TimetableEntry[] = [];
    studentTodayItems.forEach((item) => {
      entries.push(...item.dayEntries);
    });
    return entries.sort(
      (a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime),
    );
  }, [user.role, personalFacultyEntries, timetables, todayDay, studentTodayItems]);

  const upcomingEntries = useMemo(() => {
    const nowMin = parseTimeToMinutes(getCurrentTimeHHMM());
    const remainingToday = effectiveTodayEntries.filter(
      (e) => parseTimeToMinutes(e.startTime) > nowMin,
    );
    if (remainingToday.length > 0) {
      return { title: `Upcoming Today (${todayDay})`, items: remainingToday.slice(0, 6) };
    }
    if (timetables.length === 0) {
      return { title: 'Upcoming Classes', items: [] as TimetableEntry[] };
    }
    const source =
      user.role === 'faculty' && personalFacultyEntries.length > 0
        ? personalFacultyEntries
        : timetables;
    const currentIdx = OPERATING_DAYS.indexOf(todayDay);
    for (let offset = 1; offset <= OPERATING_DAYS.length; offset++) {
      const nextDay = OPERATING_DAYS[(Math.max(0, currentIdx) + offset) % OPERATING_DAYS.length];
      const nextList = source
        .filter((e) => e.day === nextDay)
        .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
      if (nextList.length > 0) {
        return { title: `Next Operating Day (${nextDay})`, items: nextList.slice(0, 6) };
      }
    }
    return { title: 'Upcoming Classes', items: [] as TimetableEntry[] };
  }, [effectiveTodayEntries, todayDay, timetables, user.role, personalFacultyEntries]);

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-slate-900 text-white rounded-lg p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-blue-300 uppercase tracking-wider">
            {user.role === 'faculty' ? 'Faculty Workspace' : 'Student Workspace'}
          </div>
          <h2 className="mt-1 text-xl font-bold tracking-tight">Welcome back, {user.name}</h2>
          <p className="mt-1 text-xs text-slate-300 max-w-2xl">
            {user.role === 'faculty'
              ? 'Access live classroom & lab availability, department timetables, source PDFs, and export tools across SVB and SMVB blocks.'
              : 'Find available classrooms across SVB and SMVB blocks, inspect today’s classroom schedule, and manage your local favourite rooms.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('availability')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5" />
            Smart Room Finder
          </button>
          {user.role === 'faculty' && (
            <button
              type="button"
              onClick={() => onNavigate('timetables')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md cursor-pointer"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Timetable Explorer
            </button>
          )}
        </div>
      </div>

      {/* Role-Specific Context Notice */}
      {user.role === 'faculty' && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-start gap-3 text-xs">
          <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
          <div>
            {personalFacultyEntries.length > 0 ? (
              <span className="text-slate-700">
                Found <strong>{personalFacultyEntries.length}</strong> personal timetable sessions
                assigned to <strong>{user.name}</strong>.
              </span>
            ) : (
              <span className="text-slate-700">
                No sessions are explicitly assigned to <strong>{user.name}</strong> in the current
                university timetable records (faculty assignments are not populated in the source
                PDFs). Showing campus-wide department sessions below without assuming an assignment.
              </span>
            )}
          </div>
        </div>
      )}

      {user.role === 'student' && timetables.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-start gap-3 text-xs">
          <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
          <div className="text-slate-700">
            Student sessions receive classroom availability and today&apos;s scheduled classroom
            slots from <span className="font-mono">/api/availability</span> across{' '}
            <strong>{blocks.map((b) => b.name).join(' & ')}</strong>. Full multi-day section
            records remain restricted by <span className="font-mono">/api/university</span>{' '}
            permissions.
          </div>
        </div>
      )}

      {/* Today's Schedule & Upcoming Sessions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-blue-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                {user.role === 'faculty' && personalFacultyEntries.length > 0
                  ? `Your Classes Today (${todayDay})`
                  : user.role === 'student'
                    ? `Today's Classroom Schedule (${todayDay})`
                    : `Today's Campus Timetable (${todayDay})`}
              </h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {effectiveTodayEntries.length} sessions
            </span>
          </div>

          {studentLoading ? (
            <div className="space-y-2">
              <div className="h-10 bg-slate-100 rounded animate-pulse" />
              <div className="h-10 bg-slate-100 rounded animate-pulse" />
            </div>
          ) : effectiveTodayEntries.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              {OPERATING_DAYS.includes(todayDay)
                ? 'No scheduled sessions recorded for today.'
                : 'No regular university classes scheduled on weekends.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-auto pr-1">
              {effectiveTodayEntries.slice(0, 12).map((entry) => {
                const room = roomById.get(entry.roomId);
                return (
                  <div
                    key={entry.id}
                    className="p-2.5 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{entry.subject}</div>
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

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-700" />
              <h3 className="text-sm font-semibold text-slate-900">{upcomingEntries.title}</h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {upcomingEntries.items.length} listed
            </span>
          </div>

          {upcomingEntries.items.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No upcoming sessions remaining in the visible schedule for today.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-auto pr-1">
              {upcomingEntries.items.map((entry) => {
                const room = roomById.get(entry.roomId);
                return (
                  <div
                    key={entry.id}
                    className="p-2.5 bg-white border border-slate-200 rounded-md flex items-center justify-between gap-3 text-xs"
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

      {/* Favourite Rooms & Quick Resources */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
              <h3 className="text-sm font-semibold text-slate-900">
                Your Favourite Rooms ({favouriteRooms.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('availability')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
            >
              Find Rooms
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {favouriteRooms.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              No favourite rooms saved yet. Click the star icon on any room in the Smart Room
              Finder to save it locally in your browser.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
              {favouriteRooms.map((room) => (
                <div
                  key={room.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-slate-900">
                      {room.blockName} {room.roomNumber}
                    </span>
                    <span className="text-slate-500 ml-2">
                      {room.label} · {room.floor}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFavouriteRoom(room.id)}
                    aria-label={`Remove ${room.blockName} ${room.roomNumber} from favourites`}
                    className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Source Documents (Faculty) or Quick Actions (Student) */}
        {user.role === 'faculty' ? (
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Timetable Source Documents ({sourceDocuments.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('timetables')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
              >
                View All →
              </button>
            </div>
            <div className="space-y-2">
              {sourceDocuments.map((doc) => (
                <div
                  key={doc.id}
                  className="px-3 py-2 border border-slate-200 rounded-md flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-medium text-slate-900 truncate">{doc.title}</span>
                  {doc.filePath && (
                    <a
                      href={doc.filePath}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-700 hover:underline shrink-0"
                    >
                      PDF
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Quick Student Actions</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('availability')}
                className="p-3 text-left border border-slate-200 hover:border-blue-300 rounded-md transition-colors cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-900">Find Empty Classrooms</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Search SVB & SMVB by date, period & floor
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('exports')}
                className="p-3 text-left border border-slate-200 hover:border-blue-300 rounded-md transition-colors cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-900">Export Availability CSV</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Download classroom availability snapshot
                </div>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
