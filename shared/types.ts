export type UserRole = 'admin' | 'faculty' | 'student';

export type RoomType =
  | 'Classroom'
  | 'Lab'
  | 'Seminar Hall'
  | 'Library'
  | 'Staff Room'
  | 'Store Room'
  | 'Enquiry Room';

export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thurs' | 'Fri' | 'Sat' | 'Sun';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department?: string;
}

export interface Block {
  id: string;
  name: string;
  floors: string[];
}

export interface Room {
  id: string;
  blockId: string;
  blockName: string;
  floor: string;
  roomNumber: string;
  label: string;
  roomType: RoomType;
  isTeachable: boolean;
}

export interface ProgramSection {
  id: string;
  academicYear: string;
  courseName: string;
  sectionName: string;
  homeRoomId: string;
  subjects: string[];
}

export interface FacultyMember {
  id: string;
  name: string;
  department: string;
  email: string;
  subjects: string[];
  assignedRoomId?: string;
}

export interface TimetableEntry {
  id: string;
  sourceDocId: string;
  academicYear: string;
  courseName: string;
  sectionId: string;
  sectionName: string;
  day: DayOfWeek;
  startTime: string;
  endTime: string;
  subject: string;
  roomId: string;
  facultyId?: string;
  facultyName?: string;
  notes?: string;
}

export interface SourceDocument {
  id: string;
  title: string;
  fileName: string;
  filePath: string;
  uploadedAt: string;
  uploadedBy: string;
  entryCount: number;
}

export type RoomAvailabilityStatus =
  | 'available'
  | 'occupied'
  | 'conflict'
  | 'non_teaching';

export interface RoomAvailabilityItem {
  room: Room;
  status: RoomAvailabilityStatus;
  matchingEntries: TimetableEntry[];
  nextEntryOnDay: TimetableEntry | null;
  dayEntries: TimetableEntry[];
  isBreakWindow: boolean;
  reason: string;
}

export interface ConflictItem {
  id: string;
  kind: 'room_overlap' | 'library_overlap' | 'section_overlap';
  severity: 'critical' | 'notice';
  day: DayOfWeek;
  startTime: string;
  endTime: string;
  roomId: string;
  roomLabel: string;
  sectionLabel?: string;
  entries: TimetableEntry[];
  description: string;
}

export interface UniversityDatabase {
  blocks: Block[];
  rooms: Room[];
  sections: ProgramSection[];
  faculty: FacultyMember[];
  timetables: TimetableEntry[];
  sourceDocuments: SourceDocument[];
}
