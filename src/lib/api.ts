import type {
  AuthUser,
  Block,
  ConflictItem,
  DayOfWeek,
  FacultyMember,
  ProgramSection,
  Room,
  RoomAvailabilityItem,
  RoomType,
  SourceDocument,
  TimetableEntry,
  UserRole,
} from '../../shared/types.ts';
import { supabase } from './supabase.ts';

let portalAccessToken: string | null = null;

export function setPortalAccessToken(token: string | null): void {
  portalAccessToken = token;
}

async function getAccessToken(explicitToken?: string): Promise<string | null> {
  if (explicitToken) return explicitToken;
  if (portalAccessToken) return portalAccessToken;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(
  url: string,
  options: RequestInit = {},
  explicitToken?: string,
): Promise<T> {
  const token = await getAccessToken(explicitToken);
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      (data as { error?: string }).error || `Request failed (${res.status})`,
      res.status,
    );
  }
  return data as T;
}

export interface UniversityPayload {
  blocks: Block[];
  rooms: Room[];
  sections: ProgramSection[];
  timetables: TimetableEntry[];
  sourceDocuments: SourceDocument[];
  faculty: FacultyMember[];
}

export interface AvailabilityResponse {
  date: string;
  day: DayOfWeek;
  startTime: string;
  endTime: string;
  summary: {
    total: number;
    available: number;
    occupied: number;
    nonTeaching: number;
    conflicts: number;
  };
  items: RoomAvailabilityItem[];
}

export const api = {
  createPortalSession: (payload: {
    role: 'faculty' | 'student';
    name: string;
    password?: string;
  }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/portal-session', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  claimAdminOtpSession: (accessToken: string) =>
    request<{ user: AuthUser }>(
      '/api/auth/session/admin-otp',
      { method: 'POST' },
      accessToken,
    ),

  me: (accessToken?: string) =>
    request<{ user: AuthUser }>('/api/auth/me', {}, accessToken),

  getUniversity: () => request<UniversityPayload>('/api/university'),

  getAvailability: (params: {
    date: string;
    startTime: string;
    endTime: string;
    blockId?: string;
    floor?: string;
    roomType?: string;
    q?: string;
  }) => {
    const qs = new URLSearchParams();
    qs.set('date', params.date);
    qs.set('startTime', params.startTime);
    qs.set('endTime', params.endTime);
    if (params.blockId) qs.set('blockId', params.blockId);
    if (params.floor) qs.set('floor', params.floor);
    if (params.roomType) qs.set('roomType', params.roomType);
    if (params.q) qs.set('q', params.q);
    return request<AvailabilityResponse>(`/api/availability?${qs.toString()}`);
  },

  getRoomSchedule: (roomId: string) =>
    request<{ room: Room; entries: TimetableEntry[] }>(`/api/rooms/${roomId}/schedule`),

  getConflicts: () => request<{ conflicts: ConflictItem[] }>('/api/admin/conflicts'),

  createBlock: (payload: { name: string; floors: string[] }) =>
    request<{ block: Block }>('/api/admin/blocks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBlock: (id: string, payload: { name: string; floors: string[] }) =>
    request<{ ok: boolean }>(`/api/admin/blocks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteBlock: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/blocks/${id}`, { method: 'DELETE' }),

  createRoom: (payload: {
    blockId: string;
    floor: string;
    roomNumber: string;
    label: string;
    roomType: RoomType;
  }) =>
    request<{ room: Room }>('/api/admin/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRoom: (
    id: string,
    payload: { floor: string; roomNumber: string; label: string; roomType: RoomType },
  ) =>
    request<{ ok: boolean }>(`/api/admin/rooms/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteRoom: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/rooms/${id}`, { method: 'DELETE' }),

  createSection: (payload: {
    academicYear: string;
    courseName: string;
    sectionName: string;
    homeRoomId: string;
    subjects: string[];
  }) =>
    request<{ section: ProgramSection }>('/api/admin/sections', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSection: (
    id: string,
    payload: {
      academicYear: string;
      courseName: string;
      sectionName: string;
      homeRoomId: string;
      subjects: string[];
    },
  ) =>
    request<{ ok: boolean }>(`/api/admin/sections/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteSection: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/sections/${id}`, { method: 'DELETE' }),

  createFaculty: (payload: {
    name: string;
    department: string;
    email: string;
    subjects: string[];
    assignedRoomId?: string;
  }) =>
    request<{ ok: boolean }>('/api/admin/faculty', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateFaculty: (
    id: string,
    payload: {
      name: string;
      department: string;
      email: string;
      subjects: string[];
      assignedRoomId?: string;
    },
  ) =>
    request<{ ok: boolean }>(`/api/admin/faculty/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteFaculty: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/faculty/${id}`, { method: 'DELETE' }),

  createTimetableEntry: (payload: Partial<TimetableEntry>) =>
    request<{ id: string }>('/api/admin/timetables', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTimetableEntry: (id: string, payload: Partial<TimetableEntry>) =>
    request<{ ok: boolean }>(`/api/admin/timetables/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteTimetableEntry: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/timetables/${id}`, { method: 'DELETE' }),

  parseTimetableFile: (payload: {
    fileName: string;
    fileType: 'pdf' | 'csv' | 'json';
    contentBase64: string;
  }) =>
    request<{
      docId: string;
      entries: Partial<TimetableEntry>[];
      warnings: string[];
    }>('/api/admin/timetables/parse', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  importTimetableEntries: (payload: {
    docId: string;
    title: string;
    fileName: string;
    contentBase64?: string;
    entries: Partial<TimetableEntry>[];
  }) =>
    request<{ importedCount: number; skippedConflicts: string[] }>(
      '/api/admin/timetables/import',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  getUsers: () => request<{ users: AuthUser[] }>('/api/admin/users'),

  updateUserRole: (id: string, role: UserRole) =>
    request<{ user: AuthUser }>(`/api/admin/users/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  resetUniversityData: () =>
    request<{ ok: boolean }>('/api/admin/reset', { method: 'POST' }),
};
