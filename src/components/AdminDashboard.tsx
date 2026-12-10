import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { OPERATING_DAYS, STANDARD_PERIODS } from '../../shared/availability.ts';
import type {
  AuthUser,
  Block,
  ConflictItem,
  DayOfWeek,
  FacultyMember,
  ProgramSection,
  Room,
  RoomType,
  SourceDocument,
  TimetableEntry,
  UserRole,
} from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { AvailabilityFinder } from './AvailabilityFinder.tsx';
import { TimetableExplorer } from './TimetableExplorer.tsx';

export type AdminSectionTab =
  | 'overview'
  | 'conflicts'
  | 'timetables'
  | 'blocks-rooms'
  | 'courses-sections'
  | 'faculty-users';

interface AdminDashboardProps {
  activeTab: AdminSectionTab;
  onTabChange: (tab: AdminSectionTab) => void;
  blocks: Block[];
  rooms: Room[];
  sections: ProgramSection[];
  faculty: FacultyMember[];
  timetables: TimetableEntry[];
  sourceDocuments: SourceDocument[];
  onRefresh: () => Promise<void>;
}

const ROOM_TYPES: RoomType[] = [
  'Classroom',
  'Lab',
  'Seminar Hall',
  'Library',
  'Staff Room',
  'Store Room',
  'Enquiry Room',
];

export function AdminDashboard({
  activeTab,
  onTabChange,
  blocks,
  rooms,
  sections,
  faculty,
  timetables,
  sourceDocuments,
  onRefresh,
}: AdminDashboardProps) {
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Timetable Editor & Filter state
  const [ttView, setTtView] = useState<'editor' | 'matrix'>('editor');
  const [ttFilterSection, setTtFilterSection] = useState('');
  const [ttFilterDay, setTtFilterDay] = useState('');
  const [ttFilterRoom, setTtFilterRoom] = useState('');

  // Session modal (Add / Edit)
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimetableEntry | null>(null);
  const [sessionForm, setSessionForm] = useState({
    sectionId: '',
    roomId: '',
    day: 'Mon' as DayOfWeek,
    startTime: '08:30',
    endTime: '09:25',
    subject: '',
    facultyId: '',
  });

  // Upload Timetable modal
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadFileName, setUploadFileName] = useState('');
  const [uploadBase64, setUploadBase64] = useState('');
  const [parsedEntries, setParsedEntries] = useState<Partial<TimetableEntry>[]>([]);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  // Block & Room forms
  const [newBlockName, setNewBlockName] = useState('');
  const [newBlockFloors, setNewBlockFloors] = useState('Ground Floor, 1st Floor');
  const [editingBlock, setEditingBlock] = useState<Block | null>(null);
  const [editBlockFloorsText, setEditBlockFloorsText] = useState('');

  const [roomForm, setRoomForm] = useState({
    id: '',
    blockId: blocks[0]?.id ?? '',
    floor: blocks[0]?.floors[0] ?? 'Ground Floor',
    roomNumber: '',
    label: '',
    roomType: 'Classroom' as RoomType,
  });

  // Section form
  const [sectionForm, setSectionForm] = useState({
    id: '',
    academicYear: '',
    courseName: '',
    sectionName: '',
    homeRoomId: rooms.find((r) => r.isTeachable)?.id ?? '',
    subjectsText: '',
  });

  // Faculty form
  const [facultyForm, setFacultyForm] = useState({
    id: '',
    name: '',
    department: '',
    email: '',
    subjectsText: '',
    assignedRoomId: '',
  });

  const [confirmReset, setConfirmReset] = useState(false);

  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  async function loadAdminExtras() {
    try {
      const [cRes, uRes] = await Promise.all([api.getConflicts(), api.getUsers()]);
      setConflicts(cRes.conflicts);
      setUsers(uRes.users);
    } catch {
      // Handled gracefully
    }
  }

  useEffect(() => {
    loadAdminExtras();
  }, [timetables, rooms]);

  async function refreshAll(message?: string) {
    await onRefresh();
    await loadAdminExtras();
    setRefreshKey((k) => k + 1);
    if (message) {
      setFeedback({ kind: 'ok', text: message });
    }
  }

  function showError(err: unknown) {
    setFeedback({
      kind: 'err',
      text: err instanceof Error ? err.message : 'Operation failed.',
    });
  }

  function openNewSessionModal() {
    const firstSec = sections[0];
    setEditingEntry(null);
    setSessionForm({
      sectionId: firstSec?.id ?? '',
      roomId: firstSec?.homeRoomId ?? rooms[0]?.id ?? '',
      day: 'Mon',
      startTime: '08:30',
      endTime: '09:25',
      subject: firstSec?.subjects[0] ?? '',
      facultyId: '',
    });
    setSessionModalOpen(true);
  }

  function openEditSessionModal(entry: TimetableEntry) {
    setEditingEntry(entry);
    setSessionForm({
      sectionId: entry.sectionId,
      roomId: entry.roomId,
      day: entry.day,
      startTime: entry.startTime,
      endTime: entry.endTime,
      subject: entry.subject,
      facultyId: entry.facultyId ?? '',
    });
    setSessionModalOpen(true);
  }

  async function handleSaveSession(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      if (editingEntry) {
        await api.updateTimetableEntry(editingEntry.id, {
          ...sessionForm,
          facultyId: sessionForm.facultyId || undefined,
        });
        setSessionModalOpen(false);
        await refreshAll('Timetable session updated without conflicts.');
      } else {
        await api.createTimetableEntry({
          ...sessionForm,
          facultyId: sessionForm.facultyId || undefined,
        });
        setSessionModalOpen(false);
        await refreshAll('Timetable session added.');
      }
    } catch (err) {
      showError(err);
    }
  }

  async function handleDeleteSession(id: string) {
    setFeedback(null);
    try {
      await api.deleteTimetableEntry(id);
      await refreshAll('Timetable session deleted.');
    } catch (err) {
      showError(err);
    }
  }

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseWarnings([]);
    setParsedEntries([]);
    setUploadFileName(file.name);
    if (!uploadTitle) {
      setUploadTitle(file.name.replace(/\.[^.]+$/, ''));
    }

    const ext = file.name.split('.').pop()?.toLowerCase();
    const fileType = ext === 'pdf' ? 'pdf' : ext === 'csv' ? 'csv' : ext === 'json' ? 'json' : null;
    if (!fileType) {
      setParseWarnings(['Unsupported file type. Upload a .pdf, .csv, or .json timetable file.']);
      return;
    }

    setUploading(true);
    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);
      setUploadBase64(base64);

      const res = await api.parseTimetableFile({
        fileName: file.name,
        fileType,
        contentBase64: base64,
      });
      setParsedEntries(res.entries);
      setParseWarnings(res.warnings);
    } catch (err) {
      setParseWarnings([err instanceof Error ? err.message : 'Unable to parse file.']);
    } finally {
      setUploading(false);
    }
  }

  async function handleImportParsedEntries() {
    if (parsedEntries.length === 0) return;
    setUploading(true);
    try {
      const res = await api.importTimetableEntries({
        docId: `doc-${Date.now().toString(36)}`,
        title: uploadTitle || uploadFileName,
        fileName: uploadFileName,
        contentBase64: uploadBase64,
        entries: parsedEntries,
      });
      setUploadModalOpen(false);
      setParsedEntries([]);
      setParseWarnings([]);
      const note =
        res.skippedConflicts.length > 0
          ? ` (${res.skippedConflicts.length} overlapping rows skipped)`
          : '';
      await refreshAll(`Imported ${res.importedCount} timetable entries${note}.`);
    } catch (err) {
      showError(err);
    } finally {
      setUploading(false);
    }
  }

  async function handleCreateBlock(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await api.createBlock({
        name: newBlockName,
        floors: newBlockFloors.split(',').map((f) => f.trim()).filter(Boolean),
      });
      setNewBlockName('');
      await refreshAll('Block created.');
    } catch (err) {
      showError(err);
    }
  }

  async function handleUpdateBlock(e: FormEvent) {
    e.preventDefault();
    if (!editingBlock) return;
    try {
      await api.updateBlock(editingBlock.id, {
        name: editingBlock.name,
        floors: editBlockFloorsText.split(',').map((f) => f.trim()).filter(Boolean),
      });
      setEditingBlock(null);
      await refreshAll('Block floors updated.');
    } catch (err) {
      showError(err);
    }
  }

  async function handleDeleteBlock(id: string) {
    try {
      await api.deleteBlock(id);
      await refreshAll('Block removed.');
    } catch (err) {
      showError(err);
    }
  }

  async function handleSaveRoom(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      if (roomForm.id) {
        await api.updateRoom(roomForm.id, {
          floor: roomForm.floor,
          roomNumber: roomForm.roomNumber,
          label: roomForm.label,
          roomType: roomForm.roomType,
        });
        await refreshAll('Room updated.');
      } else {
        await api.createRoom({
          blockId: roomForm.blockId || blocks[0]?.id || '',
          floor: roomForm.floor,
          roomNumber: roomForm.roomNumber,
          label: roomForm.label,
          roomType: roomForm.roomType,
        });
        await refreshAll('Room added.');
      }
      setRoomForm({
        id: '',
        blockId: blocks[0]?.id ?? '',
        floor: blocks[0]?.floors[0] ?? 'Ground Floor',
        roomNumber: '',
        label: '',
        roomType: 'Classroom',
      });
    } catch (err) {
      showError(err);
    }
  }

  async function handleDeleteRoom(id: string) {
    try {
      await api.deleteRoom(id);
      await refreshAll('Room removed.');
    } catch (err) {
      showError(err);
    }
  }

  async function handleSaveSection(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const subjects = sectionForm.subjectsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      if (sectionForm.id) {
        await api.updateSection(sectionForm.id, {
          academicYear: sectionForm.academicYear,
          courseName: sectionForm.courseName,
          sectionName: sectionForm.sectionName,
          homeRoomId: sectionForm.homeRoomId,
          subjects,
        });
        await refreshAll('Course & section updated.');
      } else {
        await api.createSection({
          academicYear: sectionForm.academicYear,
          courseName: sectionForm.courseName,
          sectionName: sectionForm.sectionName,
          homeRoomId: sectionForm.homeRoomId,
          subjects,
        });
        await refreshAll('Course & section created.');
      }
      setSectionForm({
        id: '',
        academicYear: '',
        courseName: '',
        sectionName: '',
        homeRoomId: rooms.find((r) => r.isTeachable)?.id ?? '',
        subjectsText: '',
      });
    } catch (err) {
      showError(err);
    }
  }

  async function handleDeleteSection(id: string) {
    try {
      await api.deleteSection(id);
      await refreshAll('Section deleted.');
    } catch (err) {
      showError(err);
    }
  }

  async function handleSaveFaculty(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const subjects = facultyForm.subjectsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      if (facultyForm.id) {
        await api.updateFaculty(facultyForm.id, {
          name: facultyForm.name,
          department: facultyForm.department,
          email: facultyForm.email,
          subjects,
          assignedRoomId: facultyForm.assignedRoomId || undefined,
        });
        await refreshAll('Faculty record updated.');
      } else {
        await api.createFaculty({
          name: facultyForm.name,
          department: facultyForm.department,
          email: facultyForm.email,
          subjects,
          assignedRoomId: facultyForm.assignedRoomId || undefined,
        });
        await refreshAll('Faculty member added.');
      }
      setFacultyForm({
        id: '',
        name: '',
        department: '',
        email: '',
        subjectsText: '',
        assignedRoomId: '',
      });
    } catch (err) {
      showError(err);
    }
  }

  async function handleDeleteFaculty(id: string) {
    try {
      await api.deleteFaculty(id);
      await refreshAll('Faculty record removed.');
    } catch (err) {
      showError(err);
    }
  }

  async function handleChangeUserRole(userId: string, role: UserRole) {
    try {
      await api.updateUserRole(userId, role);
      await loadAdminExtras();
      setFeedback({ kind: 'ok', text: 'User role updated.' });
    } catch (err) {
      showError(err);
    }
  }

  async function handleResetData() {
    try {
      await api.resetUniversityData();
      setConfirmReset(false);
      await refreshAll('Restored original university blocks, rooms, and 4 timetable documents.');
    } catch (err) {
      showError(err);
    }
  }

  const filteredTimetables = useMemo(() => {
    return timetables.filter((t) => {
      if (ttFilterSection && t.sectionId !== ttFilterSection) return false;
      if (ttFilterDay && t.day !== ttFilterDay) return false;
      if (ttFilterRoom && t.roomId !== ttFilterRoom) return false;
      return true;
    });
  }, [timetables, ttFilterSection, ttFilterDay, ttFilterRoom]);

  const criticalConflictCount = conflicts.filter((c) => c.severity === 'critical').length;

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-lg border text-sm ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 hover:opacity-70 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: OVERVIEW & AVAILABILITY */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">University Blocks</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {blocks.length}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {blocks.map((b) => b.name).join(' · ')}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">Total Campus Rooms</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {rooms.length}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {rooms.filter((r) => r.isTeachable).length} teaching · {rooms.filter((r) => !r.isTeachable).length} utility
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs font-medium text-slate-500">Scheduled Sessions</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {timetables.length}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Across {sections.length} course sections
              </div>
            </div>
            <button
              type="button"
              onClick={() => onTabChange('conflicts')}
              className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-lg p-4 transition-colors cursor-pointer"
            >
              <div className="text-xs font-medium text-slate-500">Timetable Conflicts</div>
              <div
                className={`mt-1 text-2xl font-semibold font-mono tabular-nums ${
                  criticalConflictCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {criticalConflictCount}
              </div>
              <div className="mt-1 text-xs text-blue-700 font-medium">
                {criticalConflictCount > 0 ? 'Inspect & resolve overlaps →' : 'No critical overlaps'}
              </div>
            </button>
          </div>

          <AvailabilityFinder role="admin" blocks={blocks} refreshKey={refreshKey} />
        </div>
      )}

      {/* TAB 2: CONFLICTS */}
      {activeTab === 'conflicts' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Timetable Conflict Audit
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatically compares room assignments and section timings across all uploaded timetables.
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-600">
                {criticalConflictCount} Critical · {conflicts.length - criticalConflictCount} Shared Library Notices
              </div>
            </div>

            {conflicts.length === 0 ? (
              <div className="mt-6 p-6 bg-emerald-50 border border-emerald-200 rounded-md flex items-center gap-3 text-sm text-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                <span>Zero room or section conflicts detected across all timetables.</span>
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                {conflicts.map((conflict) => (
                  <div
                    key={conflict.id}
                    className={`border rounded-lg p-4 ${
                      conflict.severity === 'critical'
                        ? 'bg-amber-50/50 border-amber-300'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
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
                      <span
                        className={`text-xs font-semibold ${
                          conflict.severity === 'critical' ? 'text-amber-800' : 'text-slate-600'
                        }`}
                      >
                        {conflict.severity === 'critical'
                          ? 'Critical Room Overlap'
                          : 'Shared Library Facility'}
                      </span>
                    </div>

                    <p className="mt-2 text-xs text-slate-700">{conflict.description}</p>

                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {conflict.entries.map((entry) => (
                        <div
                          key={entry.id}
                          className="bg-white border border-slate-200 rounded-md p-3 flex items-center justify-between gap-2"
                        >
                          <div className="text-xs">
                            <div className="font-semibold text-slate-900">
                              {entry.academicYear} · {entry.sectionName} — {entry.subject}
                            </div>
                            <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                              {entry.day} {entry.startTime}–{entry.endTime}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditSessionModal(entry)}
                              className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-blue-200 rounded cursor-pointer"
                            >
                              Reassign
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSession(entry.id)}
                              className="p-1.5 text-rose-700 hover:bg-rose-50 border border-rose-200 rounded cursor-pointer"
                              aria-label="Delete conflicting session"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TIMETABLES */}
      {activeTab === 'timetables' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setTtView('editor')}
                className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
                  ttView === 'editor' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Session Manager
              </button>
              <button
                type="button"
                onClick={() => setTtView('matrix')}
                className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
                  ttView === 'matrix' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Weekly Grids & PDFs
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setUploadModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Timetable (PDF / CSV)
              </button>
              <button
                type="button"
                onClick={openNewSessionModal}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Class Session
              </button>
            </div>
          </div>

          {ttView === 'matrix' ? (
            <TimetableExplorer
              sections={sections}
              rooms={rooms}
              timetables={timetables}
              sourceDocuments={sourceDocuments}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="p-4 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={ttFilterSection}
                  onChange={(e) => setTtFilterSection(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="">All Sections ({sections.length})</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.academicYear} · {s.sectionName}
                    </option>
                  ))}
                </select>
                <select
                  value={ttFilterDay}
                  onChange={(e) => setTtFilterDay(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="">All Days</option>
                  {OPERATING_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={ttFilterRoom}
                  onChange={(e) => setTtFilterRoom(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="">All Rooms</option>
                  {rooms
                    .filter((r) => r.isTeachable)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.blockName} {r.roomNumber} · {r.label}
                      </option>
                    ))}
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-4">Day & Time</th>
                      <th className="py-2.5 px-4">Academic Year / Section</th>
                      <th className="py-2.5 px-4">Subject</th>
                      <th className="py-2.5 px-4">Room</th>
                      <th className="py-2.5 px-4">Faculty</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredTimetables.map((entry) => {
                      const room = roomById.get(entry.roomId);
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap text-slate-900">
                            {entry.day} · {entry.startTime}–{entry.endTime}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700">
                            {entry.academicYear} · {entry.sectionName}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">
                            {entry.subject}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700">
                            {room ? `${room.blockName} ${room.roomNumber} (${room.label})` : entry.roomId}
                          </td>
                          <td className="py-2.5 px-4 text-slate-500">
                            {entry.facultyName || 'Not Assigned'}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                            <button
                              type="button"
                              onClick={() => openEditSessionModal(entry)}
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                              aria-label="Edit session"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSession(entry.id)}
                              className="p-1.5 text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                              aria-label="Delete session"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: BLOCKS & ROOMS */}
      {activeTab === 'blocks-rooms' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Blocks Manager */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Blocks & Floors</h2>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                {blocks.map((block) => (
                  <div key={block.id} className="p-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{block.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {block.floors.join(' · ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBlock(block);
                          setEditBlockFloorsText(block.floors.join(', '));
                        }}
                        className="px-2 py-1 text-xs font-medium text-blue-700 border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
                      >
                        Edit Floors
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBlock(block.id)}
                        className="p-1 text-rose-700 border border-rose-200 rounded hover:bg-rose-50 cursor-pointer"
                        aria-label={`Delete ${block.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {editingBlock && (
                <form
                  onSubmit={handleUpdateBlock}
                  className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2"
                >
                  <div className="text-xs font-semibold text-slate-900">
                    Editing Floors for {editingBlock.name}
                  </div>
                  <input
                    type="text"
                    required
                    value={editBlockFloorsText}
                    onChange={(e) => setEditBlockFloorsText(e.target.value)}
                    placeholder="Comma-separated floors"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded cursor-pointer"
                    >
                      Save Floors
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingBlock(null)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <form onSubmit={handleCreateBlock} className="pt-2 border-t border-slate-200 space-y-2.5">
                <div className="text-xs font-semibold text-slate-700">Add New Block</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={newBlockName}
                    onChange={(e) => setNewBlockName(e.target.value)}
                    placeholder="Block name (e.g. NCB)"
                    className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  />
                  <input
                    type="text"
                    required
                    value={newBlockFloors}
                    onChange={(e) => setNewBlockFloors(e.target.value)}
                    placeholder="Floors (comma-separated)"
                    className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                >
                  Add Block
                </button>
              </form>
            </div>

            {/* Room Form */}
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-4">
                {roomForm.id ? 'Edit Room' : 'Add Room'}
              </h2>
              <form onSubmit={handleSaveRoom} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Block</label>
                    <select
                      disabled={Boolean(roomForm.id)}
                      value={roomForm.blockId}
                      onChange={(e) => {
                        const b = blocks.find((bl) => bl.id === e.target.value);
                        setRoomForm((f) => ({
                          ...f,
                          blockId: e.target.value,
                          floor: b?.floors[0] ?? 'Ground Floor',
                        }));
                      }}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md disabled:bg-slate-100"
                    >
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
                      value={roomForm.floor}
                      onChange={(e) => setRoomForm((f) => ({ ...f, floor: e.target.value }))}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {(blocks.find((b) => b.id === roomForm.blockId)?.floors ?? []).map((fl) => (
                        <option key={fl} value={fl}>
                          {fl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Room Number
                    </label>
                    <input
                      type="text"
                      required
                      value={roomForm.roomNumber}
                      onChange={(e) => setRoomForm((f) => ({ ...f, roomNumber: e.target.value }))}
                      placeholder="e.g. 013 or G6"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Room Type
                    </label>
                    <select
                      value={roomForm.roomType}
                      onChange={(e) =>
                        setRoomForm((f) => ({ ...f, roomType: e.target.value as RoomType }))
                      }
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {ROOM_TYPES.map((rt) => (
                        <option key={rt} value={rt}>
                          {rt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Room Label / Purpose
                  </label>
                  <input
                    type="text"
                    required
                    value={roomForm.label}
                    onChange={(e) => setRoomForm((f) => ({ ...f, label: e.target.value }))}
                    placeholder="e.g. Classroom (C.R) or Lab (DS)"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                  >
                    {roomForm.id ? 'Update Room' : 'Add Room'}
                  </button>
                  {roomForm.id && (
                    <button
                      type="button"
                      onClick={() =>
                        setRoomForm({
                          id: '',
                          blockId: blocks[0]?.id ?? '',
                          floor: blocks[0]?.floors[0] ?? 'Ground Floor',
                          roomNumber: '',
                          label: '',
                          roomType: 'Classroom',
                        })
                      }
                      className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-md cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </div>
          </div>

          {/* All Rooms Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Room Directory ({rooms.length} Rooms)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Room</th>
                    <th className="py-2.5 px-4">Block & Floor</th>
                    <th className="py-2.5 px-4">Label</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {rooms.map((room) => (
                    <tr key={room.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 tabular-nums">
                        {room.blockName} {room.roomNumber}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {room.blockName} · {room.floor}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{room.label}</td>
                      <td className="py-2.5 px-4 text-slate-600">{room.roomType}</td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          onClick={() =>
                            setRoomForm({
                              id: room.id,
                              blockId: room.blockId,
                              floor: room.floor,
                              roomNumber: room.roomNumber,
                              label: room.label,
                              roomType: room.roomType,
                            })
                          }
                          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                          aria-label={`Edit ${room.blockName} ${room.roomNumber}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRoom(room.id)}
                          className="p-1.5 text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                          aria-label={`Delete ${room.blockName} ${room.roomNumber}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: COURSES, SUBJECTS & SECTIONS */}
      {activeTab === 'courses-sections' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 h-fit">
            <h2 className="text-sm font-semibold text-slate-900 mb-4">
              {sectionForm.id ? 'Edit Course & Section' : 'Add Course & Section'}
            </h2>
            <form onSubmit={handleSaveSection} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Academic Year / Program
                </label>
                <input
                  type="text"
                  required
                  value={sectionForm.academicYear}
                  onChange={(e) =>
                    setSectionForm((f) => ({ ...f, academicYear: e.target.value }))
                  }
                  placeholder="e.g. 1st Year, AI & DS"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Course Name
                  </label>
                  <input
                    type="text"
                    required
                    value={sectionForm.courseName}
                    onChange={(e) =>
                      setSectionForm((f) => ({ ...f, courseName: e.target.value }))
                    }
                    placeholder="e.g. PCMC"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Section Name
                  </label>
                  <input
                    type="text"
                    required
                    value={sectionForm.sectionName}
                    onChange={(e) =>
                      setSectionForm((f) => ({ ...f, sectionName: e.target.value }))
                    }
                    placeholder="e.g. AIDS A"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Home Classroom
                </label>
                <select
                  value={sectionForm.homeRoomId}
                  onChange={(e) =>
                    setSectionForm((f) => ({ ...f, homeRoomId: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {rooms
                    .filter((r) => r.isTeachable)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.blockName} {r.roomNumber} · {r.label}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Subjects (comma-separated)
                </label>
                <textarea
                  rows={3}
                  value={sectionForm.subjectsText}
                  onChange={(e) =>
                    setSectionForm((f) => ({ ...f, subjectsText: e.target.value }))
                  }
                  placeholder="Math, Phy, Chem, C.S"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                >
                  {sectionForm.id ? 'Update Section' : 'Add Section'}
                </button>
                {sectionForm.id && (
                  <button
                    type="button"
                    onClick={() =>
                      setSectionForm({
                        id: '',
                        academicYear: '',
                        courseName: '',
                        sectionName: '',
                        homeRoomId: rooms.find((r) => r.isTeachable)?.id ?? '',
                        subjectsText: '',
                      })
                    }
                    className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Courses, Sections & Subjects ({sections.length})
              </h3>
            </div>
            <div className="divide-y divide-slate-200">
              {sections.map((sec) => {
                const home = roomById.get(sec.homeRoomId);
                return (
                  <div key={sec.id} className="p-4 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {sec.academicYear} · {sec.sectionName}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Course: {sec.courseName} · Home Room:{' '}
                        <span className="font-mono">
                          {home ? `${home.blockName} ${home.roomNumber}` : sec.homeRoomId}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 mt-2">
                        <span className="font-medium text-slate-700">Subjects:</span>{' '}
                        {sec.subjects.join(' · ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setSectionForm({
                            id: sec.id,
                            academicYear: sec.academicYear,
                            courseName: sec.courseName,
                            sectionName: sec.sectionName,
                            homeRoomId: sec.homeRoomId,
                            subjectsText: sec.subjects.join(', '),
                          })
                        }
                        className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                        aria-label={`Edit ${sec.sectionName}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSection(sec.id)}
                        className="p-1.5 text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                        aria-label={`Delete ${sec.sectionName}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: FACULTY & USERS */}
      {activeTab === 'faculty-users' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 h-fit">
              <h2 className="text-sm font-semibold text-slate-900 mb-1">
                {facultyForm.id ? 'Edit Faculty Member' : 'Add Faculty Member'}
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                No faculty records were listed in the four timetable PDFs. Add real faculty here to assign them to classes.
              </p>
              <form onSubmit={handleSaveFaculty} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={facultyForm.name}
                    onChange={(e) => setFacultyForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Faculty full name"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Department
                    </label>
                    <input
                      type="text"
                      required
                      value={facultyForm.department}
                      onChange={(e) =>
                        setFacultyForm((f) => ({ ...f, department: e.target.value }))
                      }
                      placeholder="e.g. AI & DS"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      required
                      value={facultyForm.email}
                      onChange={(e) => setFacultyForm((f) => ({ ...f, email: e.target.value }))}
                      placeholder="name@university.edu"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Subjects Taught (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={facultyForm.subjectsText}
                    onChange={(e) =>
                      setFacultyForm((f) => ({ ...f, subjectsText: e.target.value }))
                    }
                    placeholder="e.g. DBMS, OOPP"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Staff Room / Assigned Room (Optional)
                  </label>
                  <select
                    value={facultyForm.assignedRoomId}
                    onChange={(e) =>
                      setFacultyForm((f) => ({ ...f, assignedRoomId: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="">None</option>
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.blockName} {r.roomNumber} · {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                  >
                    {facultyForm.id ? 'Update Faculty' : 'Add Faculty'}
                  </button>
                  {facultyForm.id && (
                    <button
                      type="button"
                      onClick={() =>
                        setFacultyForm({
                          id: '',
                          name: '',
                          department: '',
                          email: '',
                          subjectsText: '',
                          assignedRoomId: '',
                        })
                      }
                      className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-md cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </div>

            <div className="lg:col-span-7 space-y-6">
              {/* Faculty Directory */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Faculty Directory ({faculty.length})
                  </h3>
                </div>
                {faculty.length === 0 ? (
                  <div className="p-6 text-xs text-slate-500">
                    No faculty records added yet. Use the form on the left to register university faculty members.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {faculty.map((member) => (
                      <div key={member.id} className="p-4 flex items-center justify-between gap-3">
                        <div className="text-xs">
                          <div className="text-sm font-semibold text-slate-900">{member.name}</div>
                          <div className="text-slate-500 mt-0.5">
                            {member.department} · {member.email}
                          </div>
                          {member.subjects.length > 0 && (
                            <div className="text-slate-600 mt-1">
                              Subjects: {member.subjects.join(', ')}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setFacultyForm({
                                id: member.id,
                                name: member.name,
                                department: member.department,
                                email: member.email,
                                subjectsText: member.subjects.join(', '),
                                assignedRoomId: member.assignedRoomId ?? '',
                              })
                            }
                            className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                            aria-label={`Edit ${member.name}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteFaculty(member.id)}
                            className="p-1.5 text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                            aria-label={`Delete ${member.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* User Accounts & RBAC */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    SpaceSlot User Accounts & Roles ({users.length})
                  </h3>
                </div>
                <div className="divide-y divide-slate-200">
                  {users.map((u) => (
                    <div key={u.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="text-xs">
                        <div className="font-semibold text-slate-900">{u.name}</div>
                        <div className="text-slate-500">{u.email}</div>
                      </div>
                      <select
                        value={u.role}
                        onChange={(e) => handleChangeUserRole(u.id, e.target.value as UserRole)}
                        className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="admin">Admin</option>
                        <option value="faculty">Faculty</option>
                        <option value="student">Student</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Reset Data Action */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">
                    Restore Source University Dataset
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Revert blocks, 31 rooms, and timetables back to the 5 uploaded source documents.
                  </div>
                </div>
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Dataset
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetData}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-md cursor-pointer"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded-md cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT TIMETABLE SESSION */}
      {sessionModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingEntry ? 'Edit Timetable Session' : 'Add Timetable Session'}
              </h3>
              <button
                type="button"
                onClick={() => setSessionModalOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSession} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Course & Section
                </label>
                <select
                  value={sessionForm.sectionId}
                  onChange={(e) =>
                    setSessionForm((f) => ({ ...f, sectionId: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.academicYear} · {s.sectionName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Day</label>
                  <select
                    value={sessionForm.day}
                    onChange={(e) =>
                      setSessionForm((f) => ({ ...f, day: e.target.value as DayOfWeek }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {OPERATING_DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Room</label>
                  <select
                    value={sessionForm.roomId}
                    onChange={(e) =>
                      setSessionForm((f) => ({ ...f, roomId: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {rooms
                      .filter((r) => r.isTeachable)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.blockName} {r.roomNumber} · {r.label}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Start Time
                  </label>
                  <input
                    type="time"
                    required
                    value={sessionForm.startTime}
                    onChange={(e) =>
                      setSessionForm((f) => ({ ...f, startTime: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    End Time
                  </label>
                  <input
                    type="time"
                    required
                    value={sessionForm.endTime}
                    onChange={(e) =>
                      setSessionForm((f) => ({ ...f, endTime: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {STANDARD_PERIODS.filter((p) => p.id !== 'break').map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      setSessionForm((f) => ({
                        ...f,
                        startTime: p.startTime,
                        endTime: p.endTime,
                      }))
                    }
                    className="px-2 py-1 text-[11px] font-mono border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                  >
                    {p.startTime}–{p.endTime}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                <input
                  type="text"
                  required
                  value={sessionForm.subject}
                  onChange={(e) =>
                    setSessionForm((f) => ({ ...f, subject: e.target.value }))
                  }
                  placeholder="e.g. Math, DBMS lab"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assigned Faculty (Optional)
                </label>
                <select
                  value={sessionForm.facultyId}
                  onChange={(e) =>
                    setSessionForm((f) => ({ ...f, facultyId: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="">Not Assigned</option>
                  {faculty.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.department})
                    </option>
                  ))}
                </select>
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSessionModalOpen(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                >
                  Save Session
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: UPLOAD TIMETABLE PDF / CSV / JSON */}
      {uploadModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Upload University Timetable (PDF, CSV, or JSON)
              </h3>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-auto space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Document Title
                </label>
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="e.g. 3rd Year Timetable"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Select Timetable File (.pdf, .csv, .json)
                </label>
                <input
                  type="file"
                  accept=".pdf,.csv,.json"
                  onChange={handleFileSelect}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-md file:border file:border-slate-300 file:text-xs file:font-medium file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  CSV columns: day, startTime, endTime, subject, room, section. PDF grids matching the university format are extracted automatically for review.
                </p>
              </div>

              {parseWarnings.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 space-y-1">
                  {parseWarnings.map((w, i) => (
                    <div key={i}>{w}</div>
                  ))}
                </div>
              )}

              {parsedEntries.length > 0 && (
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                    Parsed Preview ({parsedEntries.length} sessions)
                  </div>
                  <div className="max-h-56 overflow-auto divide-y divide-slate-200 text-xs">
                    {parsedEntries.map((pe, idx) => (
                      <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-900">{pe.subject}</span>
                          <span className="text-slate-500 ml-2">
                            {pe.academicYear} · {pe.sectionName}
                          </span>
                        </div>
                        <div className="font-mono tabular-nums text-slate-600">
                          {pe.day} {pe.startTime}–{pe.endTime} · {roomById.get(pe.roomId ?? '')?.roomNumber ?? pe.roomId}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={uploading || parsedEntries.length === 0}
                onClick={handleImportParsedEntries}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md cursor-pointer"
              >
                {uploading ? 'Processing...' : `Import ${parsedEntries.length} Sessions`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
