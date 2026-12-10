import { useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  FolderKanban,
  Layers,
  Users,
} from 'lucide-react';
import type {
  Block,
  ConflictItem,
  FacultyMember,
  ProgramSection,
  Room,
  TimetableEntry,
} from '../../shared/types.ts';
import { computeCampusAnalytics } from '../lib/analytics.ts';
import { exportUtilizationCsv } from '../lib/exportUtils.ts';

interface CampusAnalyticsDashboardProps {
  blocks: Block[];
  rooms: Room[];
  sections: ProgramSection[];
  faculty: FacultyMember[];
  timetables: TimetableEntry[];
  conflicts?: ConflictItem[];
  onInspectConflicts?: () => void;
}

export function CampusAnalyticsDashboard({
  blocks,
  rooms,
  sections,
  faculty,
  timetables,
  conflicts,
  onInspectConflicts,
}: CampusAnalyticsDashboardProps) {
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

  const hasSessions = analytics.scheduledSessions > 0;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Campus Analytics Dashboard</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live utilization, occupancy, and conflict metrics computed strictly from existing
              Supabase records.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={analytics.allRoomStats.length === 0}
          onClick={() => exportUtilizationCsv(analytics)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export Utilization CSV
        </button>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Buildings</span>
            <Building2 className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {analytics.totalBuildings}
          </div>
          <div className="mt-1 text-xs text-slate-500 truncate">
            {blocks.length > 0 ? blocks.map((b) => b.name).join(' · ') : 'Data unavailable'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Rooms</span>
            <Layers className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {analytics.totalRooms}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {analytics.teachableRoomsCount} teachable · {analytics.nonTeachingRoomsCount}{' '}
            non-teaching
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Sections</span>
            <FolderKanban className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {analytics.totalSections}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {analytics.scheduledSessions} scheduled sessions
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Registered Faculty</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {analytics.totalFaculty > 0 ? analytics.totalFaculty : '0'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {analytics.totalFaculty > 0
              ? 'Active faculty profiles'
              : 'Data unavailable (none registered)'}
          </div>
        </div>
      </div>

      {/* Period Capacity & Utilization Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Scheduled Sessions</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {analytics.scheduledSessions}
          </div>
          <div className="mt-1 text-xs text-slate-500">Weekly timetable records</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Occupied Room Periods</div>
          <div className="mt-1 text-2xl font-semibold text-blue-800 font-mono tabular-nums">
            {analytics.occupiedRoomPeriods}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Out of {analytics.totalWeeklyRoomPeriods} teachable weekly slots
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Available Room Periods</div>
          <div className="mt-1 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {analytics.availableRoomPeriods}
          </div>
          <div className="mt-1 text-xs text-slate-500">Unscheduled teachable slots / week</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Campus Utilization Rate</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {analytics.totalWeeklyRoomPeriods > 0
              ? `${analytics.overallUtilizationPct}%`
              : 'Data unavailable'}
          </div>
          <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-700 rounded-full"
              style={{ width: `${Math.min(100, analytics.overallUtilizationPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Building Utilization & Room Type Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Building-Wise Utilization</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Weekly standard period occupancy across teachable rooms in each block.
            </p>
          </div>
          {analytics.buildingUtilization.length === 0 ? (
            <p className="text-xs text-slate-500">Data unavailable</p>
          ) : (
            <div className="space-y-4">
              {analytics.buildingUtilization.map((b) => (
                <div key={b.block.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">
                      {b.block.name}{' '}
                      <span className="font-normal text-slate-500">
                        ({b.teachableRooms} teachable / {b.totalRooms} total rooms)
                      </span>
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {b.totalStandardSlots > 0 ? `${b.utilizationPct}%` : 'Data unavailable'}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-800 rounded-full transition-all"
                      style={{ width: `${Math.min(100, b.utilizationPct)}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {b.occupiedSlots} / {b.totalStandardSlots} weekly room-periods ·{' '}
                    {b.sessionCount} scheduled sessions
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Room-Type Distribution</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Breakdown of all {analytics.totalRooms} configured campus spaces by type.
            </p>
          </div>
          {analytics.roomTypeDistribution.length === 0 ? (
            <p className="text-xs text-slate-500">Data unavailable</p>
          ) : (
            <div className="space-y-2.5">
              {analytics.roomTypeDistribution.map((rt) => (
                <div key={rt.roomType} className="flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-slate-900 truncate">{rt.roomType}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded ${
                        rt.teachable
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {rt.teachable ? 'Teachable' : 'Utility'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full"
                        style={{ width: `${Math.min(100, rt.percentage)}%` }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-slate-700 w-16 text-right">
                      {rt.count} ({rt.percentage}%)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Busiest Days & Busiest Time Slots */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-blue-700" />
            <h3 className="text-sm font-semibold text-slate-900">Busiest Days</h3>
          </div>
          {!hasSessions ? (
            <p className="text-xs text-slate-500">Data unavailable (no scheduled sessions)</p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
              {analytics.busiestDays.map((d, idx) => (
                <div key={d.day} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5">
                    <span className="w-5 h-5 rounded bg-slate-100 text-slate-700 font-mono text-[11px] flex items-center justify-center font-semibold">
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-slate-900">{d.day}</span>
                  </div>
                  <div className="font-mono tabular-nums text-slate-600">
                    {d.sessionCount} sessions · {d.utilizationPct}% room-slot occupancy
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-blue-700" />
            <h3 className="text-sm font-semibold text-slate-900">Busiest Time Slots</h3>
          </div>
          {!hasSessions ? (
            <p className="text-xs text-slate-500">Data unavailable (no scheduled sessions)</p>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
              {analytics.busiestTimeSlots.map((slot, idx) => (
                <div
                  key={slot.label}
                  className="px-3.5 py-2.5 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-5 h-5 rounded bg-slate-100 text-slate-700 font-mono text-[11px] flex items-center justify-center font-semibold">
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-slate-900">{slot.label}</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {slot.startTime}–{slot.endTime}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-slate-600">
                    {slot.sessionCount} sessions · {slot.utilizationPct}%
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Most-Used & Least-Used Rooms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Most-Used Teachable Rooms</h3>
          </div>
          {analytics.mostUsedRooms.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">Data unavailable</div>
          ) : (
            <div className="divide-y divide-slate-200">
              {analytics.mostUsedRooms.map((stat) => (
                <div
                  key={stat.room.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-slate-900">
                      {stat.room.blockName} {stat.room.roomNumber}
                    </span>
                    <span className="text-slate-500 ml-2">{stat.room.label}</span>
                  </div>
                  <div className="font-mono tabular-nums text-slate-700">
                    {stat.occupiedSlots}/{stat.totalStandardSlots} slots ({stat.utilizationPct}%)
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Least-Used Teachable Rooms</h3>
          </div>
          {analytics.leastUsedRooms.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">Data unavailable</div>
          ) : (
            <div className="divide-y divide-slate-200">
              {analytics.leastUsedRooms.map((stat) => (
                <div
                  key={stat.room.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-slate-900">
                      {stat.room.blockName} {stat.room.roomNumber}
                    </span>
                    <span className="text-slate-500 ml-2">{stat.room.label}</span>
                  </div>
                  <div className="font-mono tabular-nums text-emerald-700">
                    {stat.occupiedSlots}/{stat.totalStandardSlots} slots ({stat.utilizationPct}%)
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Timetable Conflict Summary */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {analytics.conflictSummary.critical > 0 ? (
              <AlertTriangle className="w-5 h-5 text-amber-700" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-700" />
            )}
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Timetable Conflict Summary</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {analytics.conflictSummary.critical} critical overlaps (
                {analytics.conflictSummary.roomOverlaps} room ·{' '}
                {analytics.conflictSummary.sectionOverlaps} section) ·{' '}
                {analytics.conflictSummary.libraryNotices} shared library notices
              </p>
            </div>
          </div>
          {onInspectConflicts && (
            <button
              type="button"
              onClick={onInspectConflicts}
              className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer"
            >
              Open Conflict Audit →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
