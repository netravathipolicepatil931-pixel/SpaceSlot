import type {
  Block,
  DayOfWeek,
  ProgramSection,
  Room,
  SourceDocument,
  TimetableEntry,
  UniversityDatabase,
} from '../shared/types.ts';

export const SEED_BLOCKS: Block[] = [
  {
    id: 'block-svb',
    name: 'SVB',
    floors: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor'],
  },
  {
    id: 'block-smvb',
    name: 'SMVB',
    floors: ['Ground Floor', '1st Floor', '2nd Floor'],
  },
];

export const SEED_ROOMS: Room[] = [
  // SVB - Ground Floor (4)
  { id: 'svb-g1', blockId: 'block-svb', blockName: 'SVB', floor: 'Ground Floor', roomNumber: 'G1', label: 'Lab (DS)', roomType: 'Lab', isTeachable: true },
  { id: 'svb-g2', blockId: 'block-svb', blockName: 'SVB', floor: 'Ground Floor', roomNumber: 'G2', label: 'Seminar Hall', roomType: 'Seminar Hall', isTeachable: true },
  { id: 'svb-g3', blockId: 'block-svb', blockName: 'SVB', floor: 'Ground Floor', roomNumber: 'G3', label: 'Lab (Chem)', roomType: 'Lab', isTeachable: true },
  { id: 'svb-g4', blockId: 'block-svb', blockName: 'SVB', floor: 'Ground Floor', roomNumber: 'G4', label: 'Store Room', roomType: 'Store Room', isTeachable: false },

  // SVB - 1st Floor (4)
  { id: 'svb-001', blockId: 'block-svb', blockName: 'SVB', floor: '1st Floor', roomNumber: '001', label: 'Classroom', roomType: 'Classroom', isTeachable: true },
  { id: 'svb-002', blockId: 'block-svb', blockName: 'SVB', floor: '1st Floor', roomNumber: '002', label: 'Staff Room', roomType: 'Staff Room', isTeachable: false },
  { id: 'svb-003', blockId: 'block-svb', blockName: 'SVB', floor: '1st Floor', roomNumber: '003', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
  { id: 'svb-004', blockId: 'block-svb', blockName: 'SVB', floor: '1st Floor', roomNumber: '004', label: 'Lab (Bio)', roomType: 'Lab', isTeachable: true },

  // SVB - 2nd Floor (4)
  { id: 'svb-005', blockId: 'block-svb', blockName: 'SVB', floor: '2nd Floor', roomNumber: '005', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
  { id: 'svb-006', blockId: 'block-svb', blockName: 'SVB', floor: '2nd Floor', roomNumber: '006', label: 'Lab (C.S)', roomType: 'Lab', isTeachable: true },
  { id: 'svb-007', blockId: 'block-svb', blockName: 'SVB', floor: '2nd Floor', roomNumber: '007', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
  { id: 'svb-008', blockId: 'block-svb', blockName: 'SVB', floor: '2nd Floor', roomNumber: '008', label: 'Library', roomType: 'Library', isTeachable: true },

  // SVB - 3rd Floor (4)
  { id: 'svb-009', blockId: 'block-svb', blockName: 'SVB', floor: '3rd Floor', roomNumber: '009', label: 'Lab (Phy)', roomType: 'Lab', isTeachable: true },
  { id: 'svb-010', blockId: 'block-svb', blockName: 'SVB', floor: '3rd Floor', roomNumber: '010', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
  { id: 'svb-011', blockId: 'block-svb', blockName: 'SVB', floor: '3rd Floor', roomNumber: '011', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
  { id: 'svb-012', blockId: 'block-svb', blockName: 'SVB', floor: '3rd Floor', roomNumber: '012', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },

  // SMVB - Ground Floor (5)
  { id: 'smvb-g1', blockId: 'block-smvb', blockName: 'SMVB', floor: 'Ground Floor', roomNumber: 'G1', label: 'Enquiry Room', roomType: 'Enquiry Room', isTeachable: false },
  { id: 'smvb-g2', blockId: 'block-smvb', blockName: 'SMVB', floor: 'Ground Floor', roomNumber: 'G2', label: 'Lab (DBMS)', roomType: 'Lab', isTeachable: true },
  { id: 'smvb-g3', blockId: 'block-smvb', blockName: 'SMVB', floor: 'Ground Floor', roomNumber: 'G3', label: 'Lab (OOPP)', roomType: 'Lab', isTeachable: true },
  { id: 'smvb-g4', blockId: 'block-smvb', blockName: 'SMVB', floor: 'Ground Floor', roomNumber: 'G4', label: 'Staff Room', roomType: 'Staff Room', isTeachable: false },
  { id: 'smvb-g5', blockId: 'block-smvb', blockName: 'SMVB', floor: 'Ground Floor', roomNumber: 'G5', label: 'Seminar Hall', roomType: 'Seminar Hall', isTeachable: true },

  // SMVB - 1st Floor (5)
  { id: 'smvb-001', blockId: 'block-smvb', blockName: 'SMVB', floor: '1st Floor', roomNumber: '001', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
  { id: 'smvb-002', blockId: 'block-smvb', blockName: 'SMVB', floor: '1st Floor', roomNumber: '002', label: 'Lab (WD/PB)', roomType: 'Lab', isTeachable: true },
  { id: 'smvb-003', blockId: 'block-smvb', blockName: 'SMVB', floor: '1st Floor', roomNumber: '003', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
  { id: 'smvb-004', blockId: 'block-smvb', blockName: 'SMVB', floor: '1st Floor', roomNumber: '004', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
  { id: 'smvb-005', blockId: 'block-smvb', blockName: 'SMVB', floor: '1st Floor', roomNumber: '005', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },

  // SMVB - 2nd Floor (5)
  { id: 'smvb-006', blockId: 'block-smvb', blockName: 'SMVB', floor: '2nd Floor', roomNumber: '006', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
  { id: 'smvb-007', blockId: 'block-smvb', blockName: 'SMVB', floor: '2nd Floor', roomNumber: '007', label: 'Library', roomType: 'Library', isTeachable: true },
  { id: 'smvb-008', blockId: 'block-smvb', blockName: 'SMVB', floor: '2nd Floor', roomNumber: '008', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
  { id: 'smvb-009', blockId: 'block-smvb', blockName: 'SMVB', floor: '2nd Floor', roomNumber: '009', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
  { id: 'smvb-010', blockId: 'block-smvb', blockName: 'SMVB', floor: '2nd Floor', roomNumber: '010', label: 'Classroom (C.R)', roomType: 'Classroom', isTeachable: true },
];

export const SEED_SECTIONS: ProgramSection[] = [
  {
    id: 'sec-1st-pcmc',
    academicYear: '1st Year',
    courseName: 'PCMC',
    sectionName: 'PCMC',
    homeRoomId: 'svb-001',
    subjects: ['Math', 'C.S', 'Phy', 'Eng', 'San/Kan', 'Chem', 'C.S lab', 'Phy lab', 'Chem lab', 'Library'],
  },
  {
    id: 'sec-1st-pcmb',
    academicYear: '1st Year',
    courseName: 'PCMB',
    sectionName: 'PCMB',
    homeRoomId: 'svb-003',
    subjects: ['Phy', 'Botony', 'Math', 'Chem', 'Zoology', 'Eng', 'San/Kan', 'Botony lab', 'Phy lab', 'Zoology lab', 'Chem lab', 'Library'],
  },
  {
    id: 'sec-2nd-pcmc',
    academicYear: '2nd Year',
    courseName: 'PCMC',
    sectionName: 'PCMC',
    homeRoomId: 'svb-005',
    subjects: ['Math', 'Phy', 'San/Kan', 'C.S', 'Phy lab', 'Chem', 'C.S lab', 'Eng', 'Chem lab'],
  },
  {
    id: 'sec-2nd-pcmb',
    academicYear: '2nd Year',
    courseName: 'PCMB',
    sectionName: 'PCMB',
    homeRoomId: 'svb-006',
    subjects: ['Botony', 'Phy', 'Zoology', 'Chem', 'Zoology lab', 'Chem lab', 'Botony lab', 'Phy lab', 'San/Kan', 'Eng', 'Math', 'Library'],
  },
  {
    id: 'sec-aids-a',
    academicYear: 'AI & DS',
    courseName: 'AI & DS',
    sectionName: 'AIDS A',
    homeRoomId: 'smvb-001',
    subjects: ['Math', 'Library', 'FME', 'DBMS lab', 'OOPP lab', 'EVS', 'DS lab', 'Mentoring', 'WD', 'OOPP', 'BASD', 'DS', 'DBMS'],
  },
  {
    id: 'sec-aids-b',
    academicYear: 'AI & DS',
    courseName: 'AI & DS',
    sectionName: 'AIDS B',
    homeRoomId: 'smvb-004',
    subjects: ['FME', 'BASD', 'DBMS lab', 'Math', 'WD', 'DBMS', 'DS lab', 'EVS', 'Library', 'OOPP lab', 'OOPP', 'DS', 'Mentoring'],
  },
  {
    id: 'sec-aiml-a',
    academicYear: 'AI & ML',
    courseName: 'AI & ML',
    sectionName: 'AIML A',
    homeRoomId: 'smvb-008',
    subjects: ['DBMS lab', 'OOPP lab', 'Math', 'Library', 'DBMS', 'OOPP', 'Mentoring', 'PB', 'PAI', 'EVS', 'DS', 'DS lab'],
  },
  {
    id: 'sec-aiml-b',
    academicYear: 'AI & ML',
    courseName: 'AI & ML',
    sectionName: 'AIML B',
    homeRoomId: 'smvb-009',
    subjects: ['Math', 'Library', 'PB', 'DS', 'DBMS lab', 'OOPP lab', 'EVS', 'PAI', 'DBMS', 'DS lab', 'Mentoring', 'OOPP'],
  },
  {
    id: 'sec-aiml-c',
    academicYear: 'AI & ML',
    courseName: 'AI & ML',
    sectionName: 'AIML C',
    homeRoomId: 'smvb-010',
    subjects: ['DS lab', 'EVS', 'Math', 'Mentoring', 'OOPP lab', 'PAI', 'DBMS', 'DS', 'DBMS lab', 'Library', 'OOPP', 'PB'],
  },
];

const SLOTS = [
  { startTime: '08:30', endTime: '09:25' },
  { startTime: '09:25', endTime: '10:20' },
  { startTime: '10:40', endTime: '11:35' },
  { startTime: '11:35', endTime: '12:30' },
] as const;

type RawCell = string | { subject: string; roomId: string };
type RawWeekSchedule = Record<DayOfWeek, [RawCell, RawCell, RawCell, RawCell]>;

function buildSectionEntries(params: {
  sourceDocId: string;
  section: ProgramSection;
  libraryRoomId: string;
  week: Partial<RawWeekSchedule>;
}): TimetableEntry[] {
  const entries: TimetableEntry[] = [];
  const days: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thurs', 'Fri'];

  for (const day of days) {
    const cells = params.week[day];
    if (!cells) continue;
    cells.forEach((cell, idx) => {
      const slot = SLOTS[idx];
      if (!cell || cell === '---') return;

      let subject = typeof cell === 'string' ? cell : cell.subject;
      let roomId = typeof cell === 'string' ? params.section.homeRoomId : cell.roomId;

      if (typeof cell === 'string' && cell.toLowerCase() === 'library') {
        roomId = params.libraryRoomId;
      }

      entries.push({
        id: `tt-${params.section.id}-${day.toLowerCase()}-p${idx + 1}`,
        sourceDocId: params.sourceDocId,
        academicYear: params.section.academicYear,
        courseName: params.section.courseName,
        sectionId: params.section.id,
        sectionName: params.section.sectionName,
        day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        subject,
        roomId,
      });
    });
  }
  return entries;
}

const secById = Object.fromEntries(SEED_SECTIONS.map((s) => [s.id, s])) as Record<string, ProgramSection>;

export const SEED_TIMETABLES: TimetableEntry[] = [
  // 1st Year - PCMC (Home: SVB 001)
  ...buildSectionEntries({
    sourceDocId: 'doc-1st-year',
    section: secById['sec-1st-pcmc'],
    libraryRoomId: 'svb-008',
    week: {
      Mon: ['Math', 'C.S', 'Phy', 'Eng'],
      Tue: ['Phy', 'San/Kan', 'Chem', { subject: 'C.S lab', roomId: 'svb-006' }],
      Wed: ['Math', { subject: 'Phy lab', roomId: 'svb-009' }, { subject: 'Chem lab', roomId: 'svb-g3' }, 'Library'],
      Thurs: ['Chem', 'Math', 'Phy', 'San/Kan'],
      Fri: ['Phy', 'Chem', 'Math', 'C.S'],
    },
  }),

  // 1st Year - PCMB (Home: SVB 003)
  ...buildSectionEntries({
    sourceDocId: 'doc-1st-year',
    section: secById['sec-1st-pcmb'],
    libraryRoomId: 'svb-008',
    week: {
      Mon: ['Phy', 'Botony', 'Math', 'Chem'],
      Tue: ['Zoology', 'Phy', 'Eng', 'San/Kan'],
      Wed: ['Math', 'Zoology', { subject: 'Botony lab', roomId: 'svb-004' }, 'Chem'],
      Thurs: [{ subject: 'Phy lab', roomId: 'svb-009' }, { subject: 'Chem', roomId: 'svb-g3' }, { subject: 'Zoology lab', roomId: 'svb-004' }, 'Math'],
      Fri: ['Math', { subject: 'Chem lab', roomId: 'svb-g3' }, 'Phy', 'Library'],
    },
  }),

  // 2nd Year - PCMC (Home: SVB 005)
  ...buildSectionEntries({
    sourceDocId: 'doc-2nd-year',
    section: secById['sec-2nd-pcmc'],
    libraryRoomId: 'svb-008',
    week: {
      Mon: ['Math', 'Phy', 'San/Kan', 'C.S'],
      Tue: [{ subject: 'Phy lab', roomId: 'svb-009' }, 'Chem', { subject: 'C.S lab', roomId: 'svb-006' }, 'Eng'],
      Wed: ['Math', 'Phy', 'Chem', 'San/Kan'],
      Thurs: [{ subject: 'Chem lab', roomId: 'svb-g3' }, 'Math', 'Phy', 'Chem'],
      Fri: ['Phy', 'Chem', 'Math', 'C.S'],
    },
  }),

  // 2nd Year - PCMB (Home: SVB 006)
  ...buildSectionEntries({
    sourceDocId: 'doc-2nd-year',
    section: secById['sec-2nd-pcmb'],
    libraryRoomId: 'svb-008',
    week: {
      Mon: ['Botony', 'Phy', 'Zoology', 'Chem'],
      Tue: [{ subject: 'Zoology lab', roomId: 'svb-004' }, 'Phy', { subject: 'Chem lab', roomId: 'svb-g3' }, 'Botony'],
      Wed: [{ subject: 'Botony lab', roomId: 'svb-004' }, { subject: 'Phy lab', roomId: 'svb-009' }, 'San/Kan', 'Eng'],
      Thurs: ['Math', 'Chem', 'Library', 'Zoology'],
      Fri: ['Botony', 'Zoology', 'Phy', 'Math'],
    },
  }),

  // AI & DS - AIDS A (Home: SMVB 001)
  ...buildSectionEntries({
    sourceDocId: 'doc-aids',
    section: secById['sec-aids-a'],
    libraryRoomId: 'smvb-007',
    week: {
      Mon: ['Math', 'Library', 'FME', { subject: 'DBMS lab', roomId: 'smvb-g2' }],
      Tue: ['FME', 'Math', { subject: 'OOPP lab', roomId: 'smvb-g3' }, 'EVS'],
      Wed: ['Math', { subject: 'DS lab', roomId: 'svb-g1' }, 'Math', 'Mentoring'],
      Thurs: [{ subject: 'WD', roomId: 'smvb-002' }, { subject: 'WD', roomId: 'smvb-002' }, 'OOPP', '---'],
      Fri: ['BASD', 'DS', 'Math', 'DBMS'],
    },
  }),

  // AI & DS - AIDS B (Home: SMVB 004)
  ...buildSectionEntries({
    sourceDocId: 'doc-aids',
    section: secById['sec-aids-b'],
    libraryRoomId: 'smvb-007',
    week: {
      Mon: ['FME', 'BASD', { subject: 'DBMS lab', roomId: 'smvb-g2' }, 'Math'],
      Tue: [{ subject: 'WD', roomId: 'smvb-002' }, { subject: 'WD', roomId: 'smvb-002' }, 'Math', 'DBMS'],
      Wed: [{ subject: 'DS lab', roomId: 'svb-g1' }, 'EVS', 'Math', 'Library'],
      Thurs: ['Math', 'DBMS', { subject: 'OOPP lab', roomId: 'smvb-g3' }, 'FME'],
      Fri: ['OOPP', 'Math', 'DS', 'Mentoring'],
    },
  }),

  // AI & ML - AIML A (Home: SMVB 008)
  ...buildSectionEntries({
    sourceDocId: 'doc-aiml',
    section: secById['sec-aiml-a'],
    libraryRoomId: 'smvb-007',
    week: {
      Mon: [{ subject: 'DBMS lab', roomId: 'smvb-g2' }, { subject: 'OOPP lab', roomId: 'smvb-g3' }, 'Math', 'Library'],
      Tue: ['Math', 'DBMS', 'OOPP', 'Mentoring'],
      Wed: [{ subject: 'PB', roomId: 'smvb-002' }, { subject: 'PB', roomId: 'smvb-002' }, 'PAI', 'Math'],
      Thurs: ['EVS', 'PAI', 'Math', 'Math'],
      Fri: ['Math', 'DS', { subject: 'DS lab', roomId: 'svb-g1' }, 'DBMS'],
    },
  }),

  // AI & ML - AIML B (Home: SMVB 009)
  ...buildSectionEntries({
    sourceDocId: 'doc-aiml',
    section: secById['sec-aiml-b'],
    libraryRoomId: 'smvb-007',
    week: {
      Mon: ['Math', 'Library', { subject: 'PB', roomId: 'smvb-002' }, { subject: 'PB', roomId: 'smvb-002' }],
      Tue: ['DS', { subject: 'DBMS lab', roomId: 'smvb-g2' }, 'Math', { subject: 'OOPP lab', roomId: 'smvb-g3' }],
      Wed: ['EVS', 'Math', 'PAI', 'DS'],
      Thurs: ['Math', 'DBMS', { subject: 'DS lab', roomId: 'svb-g1' }, 'Mentoring'],
      Fri: ['DS', 'OOPP', 'Math', 'DBMS'],
    },
  }),

  // AI & ML - AIML C (Home: SMVB 010)
  ...buildSectionEntries({
    sourceDocId: 'doc-aiml',
    section: secById['sec-aiml-c'],
    libraryRoomId: 'smvb-007',
    week: {
      Mon: [{ subject: 'DS lab', roomId: 'svb-g1' }, 'EVS', 'Math', 'Mentoring'],
      Tue: [{ subject: 'OOPP lab', roomId: 'smvb-g3' }, 'Math', 'PAI', 'DBMS'],
      Wed: ['Math', 'DS', { subject: 'DBMS lab', roomId: 'smvb-g2' }, 'Library'],
      Thurs: ['DBMS', 'Math', 'DS', 'OOPP'],
      Fri: ['Math', 'OOPP', { subject: 'PB', roomId: 'smvb-002' }, { subject: 'PB', roomId: 'smvb-002' }],
    },
  }),
];

export const SEED_SOURCE_DOCUMENTS: SourceDocument[] = [
  {
    id: 'doc-1st-year',
    title: '1st Year Timetable (PCMC & PCMB)',
    fileName: '1st_year_TT_4ea4bfb6.pdf',
    filePath: '/assets/aistudio/1st_year_TT_4ea4bfb6.pdf',
    uploadedAt: '2026-12-09T07:53:26Z',
    uploadedBy: 'University Timetable Archive',
    entryCount: SEED_TIMETABLES.filter((t) => t.sourceDocId === 'doc-1st-year').length,
  },
  {
    id: 'doc-2nd-year',
    title: '2nd Year Timetable (PCMC & PCMB)',
    fileName: '2nd_Year_TT_6b219561.pdf',
    filePath: '/assets/aistudio/2nd_Year_TT_6b219561.pdf',
    uploadedAt: '2026-12-09T07:53:26Z',
    uploadedBy: 'University Timetable Archive',
    entryCount: SEED_TIMETABLES.filter((t) => t.sourceDocId === 'doc-2nd-year').length,
  },
  {
    id: 'doc-aids',
    title: 'AI & DS Timetable (AIDS A & AIDS B)',
    fileName: 'AI_DS_TT_e331b69b.pdf',
    filePath: '/assets/aistudio/AI_DS_TT_e331b69b.pdf',
    uploadedAt: '2026-12-09T07:53:26Z',
    uploadedBy: 'University Timetable Archive',
    entryCount: SEED_TIMETABLES.filter((t) => t.sourceDocId === 'doc-aids').length,
  },
  {
    id: 'doc-aiml',
    title: 'AI & ML Timetable (AIML A, AIML B & AIML C)',
    fileName: 'AI_ML_TT_74f41322.pdf',
    filePath: '/assets/aistudio/AI_ML_TT_74f41322.pdf',
    uploadedAt: '2026-12-09T07:53:26Z',
    uploadedBy: 'University Timetable Archive',
    entryCount: SEED_TIMETABLES.filter((t) => t.sourceDocId === 'doc-aiml').length,
  },
];

export function createSeedDatabase(): UniversityDatabase {
  return {
    blocks: structuredClone(SEED_BLOCKS),
    rooms: structuredClone(SEED_ROOMS),
    sections: structuredClone(SEED_SECTIONS),
    faculty: [], // No faculty names were provided in the source documents
    timetables: structuredClone(SEED_TIMETABLES),
    sourceDocuments: structuredClone(SEED_SOURCE_DOCUMENTS),
  };
}
