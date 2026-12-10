import {
  OPERATING_DAYS,
  STANDARD_PERIODS,
  detectTimetableConflicts,
  intervalsOverlap,
  parseTimeToMinutes,
} from '../../shared/availability.ts';
import type {
  Block,
  ConflictItem,
  DayOfWeek,
  FacultyMember,
  ProgramSection,
  Room,
  RoomAvailabilityItem,
  RoomType,
  TimetableEntry,
} from '../../shared/types.ts';

export interface RoomRecommendation {
  item: RoomAvailabilityItem;
  score: number;
  reasons: string[];
  freeMinutesAfterSlot: number | null;
}

export function isConfiguredRoom(room: Room | undefined | null): room is Room {
  return Boolean(
    room &&
      room.id &&
      room.blockName?.trim() &&
      room.roomNumber?.trim() &&
      room.roomType?.trim(),
  );
}

/**
 * Recommends suitable available teachable rooms strictly from real RoomAvailabilityItem data
 * and user preferences (never inventing capacity, equipment, or facilities).
 */
export function buildRoomRecommendations(params: {
  items: RoomAvailabilityItem[];
  startTime: string;
  endTime: string;
  preferredRoomType?: string;
  favouriteRoomIds?: string[];
  limit?: number;
}): RoomRecommendation[] {
  const qEnd = parseTimeToMinutes(params.endTime);
  const favSet = new Set(params.favouriteRoomIds ?? []);
  const candidates: RoomRecommendation[] = [];

  for (const item of params.items) {
    if (!isConfiguredRoom(item.room)) continue;
    if (!item.room.isTeachable) continue;
    if (item.status !== 'available') continue;

    let score = 0;
    const reasons: string[] = [];

    if (favSet.has(item.room.id)) {
      score += 35;
      reasons.push('Saved in your favourite rooms');
    }

    if (
      params.preferredRoomType &&
      params.preferredRoomType !== 'teaching' &&
      item.room.roomType === params.preferredRoomType
    ) {
      score += 20;
      reasons.push(`Matches selected type (${item.room.roomType})`);
    } else if (item.room.roomType === 'Classroom') {
      score += 12;
      reasons.push('Standard teaching classroom');
    } else {
      score += 6;
      reasons.push(`${item.room.roomType} available`);
    }

    let freeMinutesAfterSlot: number | null = null;
    if (!item.nextEntryOnDay) {
      score += 30;
      reasons.push('Free for the remainder of the day');
    } else {
      const nextStart = parseTimeToMinutes(item.nextEntryOnDay.startTime);
      if (!Number.isNaN(nextStart) && !Number.isNaN(qEnd)) {
        freeMinutesAfterSlot = Math.max(0, nextStart - qEnd);
        if (freeMinutesAfterSlot >= 60) {
          score += 20;
          reasons.push(`Free until ${item.nextEntryOnDay.startTime} (${freeMinutesAfterSlot} min buffer)`);
        } else {
          score += 10;
          reasons.push(`Free until ${item.nextEntryOnDay.startTime}`);
        }
      }
    }

    if (item.dayEntries.length === 0) {
      score += 15;
      reasons.push('No classes scheduled all day');
    } else if (item.dayEntries.length <= 2) {
      score += 8;
      reasons.push(`Light schedule (${item.dayEntries.length} session${item.dayEntries.length === 1 ? '' : 's'} today)`);
    }

    candidates.push({
      item,
      score,
      reasons: reasons.slice(0, 3),
      freeMinutesAfterSlot,
    });
  }

  return candidates
    .sort((a, b) => b.score - a.score || a.item.room.roomNumber.localeCompare(b.item.room.roomNumber))
    .slice(0, params.limit ?? 4);
}

export interface RoomUtilizationStat {
  room: Room;
  sessionCount: number;
  occupiedSlots: number;
  totalStandardSlots: number;
  utilizationPct: number;
}

export interface BuildingUtilizationStat {
  block: Block;
  totalRooms: number;
  teachableRooms: number;
  sessionCount: number;
  occupiedSlots: number;
  totalStandardSlots: number;
  utilizationPct: number;
}

export interface DayLoadStat {
  day: DayOfWeek;
  sessionCount: number;
  occupiedRoomSlots: number;
  totalTeachableRooms: number;
  utilizationPct: number;
}

export interface TimeSlotLoadStat {
  label: string;
  startTime: string;
  endTime: string;
  sessionCount: number;
  utilizationPct: number;
}

export interface RoomTypeDistributionStat {
  roomType: RoomType;
  count: number;
  percentage: number;
  teachable: boolean;
}

export interface CampusAnalytics {
  totalBuildings: number;
  totalRooms: number;
  teachableRoomsCount: number;
  nonTeachingRoomsCount: number;
  totalSections: number;
  totalFaculty: number;
  scheduledSessions: number;
  totalWeeklyRoomPeriods: number;
  occupiedRoomPeriods: number;
  availableRoomPeriods: number;
  overallUtilizationPct: number;
  mostUsedRooms: RoomUtilizationStat[];
  leastUsedRooms: RoomUtilizationStat[];
  allRoomStats: RoomUtilizationStat[];
  busiestDays: DayLoadStat[];
  busiestTimeSlots: TimeSlotLoadStat[];
  buildingUtilization: BuildingUtilizationStat[];
  roomTypeDistribution: RoomTypeDistributionStat[];
  conflictSummary: {
    total: number;
    critical: number;
    notices: number;
    roomOverlaps: number;
    sectionOverlaps: number;
    libraryNotices: number;
    conflicts: ConflictItem[];
  };
}

export function computeCampusAnalytics(params: {
  blocks: Block[];
  rooms: Room[];
  sections: ProgramSection[];
  faculty: FacultyMember[];
  timetables: TimetableEntry[];
  conflicts?: ConflictItem[];
}): CampusAnalytics {
  const { blocks, rooms, sections, faculty, timetables } = params;
  const classPeriods = STANDARD_PERIODS.filter((p) => p.id !== 'break');
  const slotsPerRoomPerWeek = OPERATING_DAYS.length * classPeriods.length; // 5 * 4 = 20

  const teachableRooms = rooms.filter((r) => r.isTeachable);
  const nonTeachingRooms = rooms.filter((r) => !r.isTeachable);
  const totalWeeklyRoomPeriods = teachableRooms.length * slotsPerRoomPerWeek;

  // Map each teachable room to unique occupied standard (day, period) slots
  const roomOccupiedSlotKeys = new Map<string, Set<string>>();
  const roomSessionCounts = new Map<string, number>();

  for (const r of teachableRooms) {
    roomOccupiedSlotKeys.set(r.id, new Set());
    roomSessionCounts.set(r.id, 0);
  }

  for (const entry of timetables) {
    roomSessionCounts.set(entry.roomId, (roomSessionCounts.get(entry.roomId) ?? 0) + 1);
    const set = roomOccupiedSlotKeys.get(entry.roomId);
    if (!set) continue;
    if (!OPERATING_DAYS.includes(entry.day)) continue;
    for (const period of classPeriods) {
      if (intervalsOverlap(entry.startTime, entry.endTime, period.startTime, period.endTime)) {
        set.add(`${entry.day}__${period.id}`);
      }
    }
  }

  let occupiedRoomPeriods = 0;
  const allRoomStats: RoomUtilizationStat[] = teachableRooms.map((room) => {
    const occupiedSlots = roomOccupiedSlotKeys.get(room.id)?.size ?? 0;
    const sessionCount = roomSessionCounts.get(room.id) ?? 0;
    occupiedRoomPeriods += occupiedSlots;
    const utilizationPct =
      slotsPerRoomPerWeek > 0 ? Math.round((occupiedSlots / slotsPerRoomPerWeek) * 1000) / 10 : 0;
    return {
      room,
      sessionCount,
      occupiedSlots,
      totalStandardSlots: slotsPerRoomPerWeek,
      utilizationPct,
    };
  });

  const availableRoomPeriods = Math.max(0, totalWeeklyRoomPeriods - occupiedRoomPeriods);
  const overallUtilizationPct =
    totalWeeklyRoomPeriods > 0
      ? Math.round((occupiedRoomPeriods / totalWeeklyRoomPeriods) * 1000) / 10
      : 0;

  const mostUsedRooms = [...allRoomStats]
    .sort((a, b) => b.occupiedSlots - a.occupiedSlots || b.sessionCount - a.sessionCount)
    .slice(0, 6);

  const leastUsedRooms = [...allRoomStats]
    .sort((a, b) => a.occupiedSlots - b.occupiedSlots || a.sessionCount - b.sessionCount)
    .slice(0, 6);

  // Busiest days
  const busiestDays: DayLoadStat[] = OPERATING_DAYS.map((day) => {
    const dayEntries = timetables.filter((t) => t.day === day);
    const uniqueSlots = new Set<string>();
    for (const e of dayEntries) {
      if (!roomOccupiedSlotKeys.has(e.roomId)) continue;
      for (const period of classPeriods) {
        if (intervalsOverlap(e.startTime, e.endTime, period.startTime, period.endTime)) {
          uniqueSlots.add(`${e.roomId}__${period.id}`);
        }
      }
    }
    const dayCapacity = teachableRooms.length * classPeriods.length;
    return {
      day,
      sessionCount: dayEntries.length,
      occupiedRoomSlots: uniqueSlots.size,
      totalTeachableRooms: teachableRooms.length,
      utilizationPct:
        dayCapacity > 0 ? Math.round((uniqueSlots.size / dayCapacity) * 1000) / 10 : 0,
    };
  }).sort((a, b) => b.sessionCount - a.sessionCount);

  // Busiest time slots
  const busiestTimeSlots: TimeSlotLoadStat[] = classPeriods
    .map((period) => {
      const matching = timetables.filter((e) =>
        intervalsOverlap(e.startTime, e.endTime, period.startTime, period.endTime),
      );
      const uniqueRoomDay = new Set(
        matching
          .filter((e) => OPERATING_DAYS.includes(e.day) && roomOccupiedSlotKeys.has(e.roomId))
          .map((e) => `${e.roomId}__${e.day}`),
      );
      const slotCapacity = teachableRooms.length * OPERATING_DAYS.length;
      return {
        label: period.label,
        startTime: period.startTime,
        endTime: period.endTime,
        sessionCount: matching.length,
        utilizationPct:
          slotCapacity > 0 ? Math.round((uniqueRoomDay.size / slotCapacity) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.sessionCount - a.sessionCount);

  // Building-wise utilization
  const buildingUtilization: BuildingUtilizationStat[] = blocks.map((block) => {
    const blockRooms = rooms.filter((r) => r.blockId === block.id);
    const blockTeachable = blockRooms.filter((r) => r.isTeachable);
    const blockRoomIds = new Set(blockRooms.map((r) => r.id));
    const blockSessions = timetables.filter((t) => blockRoomIds.has(t.roomId));
    let blockOccupiedSlots = 0;
    for (const r of blockTeachable) {
      blockOccupiedSlots += roomOccupiedSlotKeys.get(r.id)?.size ?? 0;
    }
    const totalStandardSlots = blockTeachable.length * slotsPerRoomPerWeek;
    return {
      block,
      totalRooms: blockRooms.length,
      teachableRooms: blockTeachable.length,
      sessionCount: blockSessions.length,
      occupiedSlots: blockOccupiedSlots,
      totalStandardSlots,
      utilizationPct:
        totalStandardSlots > 0
          ? Math.round((blockOccupiedSlots / totalStandardSlots) * 1000) / 10
          : 0,
    };
  });

  // Room type distribution
  const typeCountMap = new Map<RoomType, { count: number; teachable: boolean }>();
  for (const room of rooms) {
    const existing = typeCountMap.get(room.roomType);
    if (existing) {
      existing.count += 1;
    } else {
      typeCountMap.set(room.roomType, { count: 1, teachable: room.isTeachable });
    }
  }
  const roomTypeDistribution: RoomTypeDistributionStat[] = Array.from(typeCountMap.entries())
    .map(([roomType, info]) => ({
      roomType,
      count: info.count,
      percentage: rooms.length > 0 ? Math.round((info.count / rooms.length) * 1000) / 10 : 0,
      teachable: info.teachable,
    }))
    .sort((a, b) => b.count - a.count);

  const conflicts = params.conflicts ?? detectTimetableConflicts(rooms, timetables);
  const critical = conflicts.filter((c) => c.severity === 'critical').length;
  const notices = conflicts.length - critical;

  return {
    totalBuildings: blocks.length,
    totalRooms: rooms.length,
    teachableRoomsCount: teachableRooms.length,
    nonTeachingRoomsCount: nonTeachingRooms.length,
    totalSections: sections.length,
    totalFaculty: faculty.length,
    scheduledSessions: timetables.length,
    totalWeeklyRoomPeriods,
    occupiedRoomPeriods,
    availableRoomPeriods,
    overallUtilizationPct,
    mostUsedRooms,
    leastUsedRooms,
    allRoomStats,
    busiestDays,
    busiestTimeSlots,
    buildingUtilization,
    roomTypeDistribution,
    conflictSummary: {
      total: conflicts.length,
      critical,
      notices,
      roomOverlaps: conflicts.filter((c) => c.kind === 'room_overlap').length,
      sectionOverlaps: conflicts.filter((c) => c.kind === 'section_overlap').length,
      libraryNotices: conflicts.filter((c) => c.kind === 'library_overlap').length,
      conflicts,
    },
  };
}
