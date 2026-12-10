import {
    pgTable,
    serial,
    integer,
    varchar,
    text,
    boolean,
    timestamp,
    date,
    unique,
    check,
    uniqueIndex,
    index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { relations } from 'drizzle-orm/_relations';

// ─────────────────────────────────────────────────────────────────────────────
// TYPESCRIPT ENUM CONSTANTS
// (Type-safe string unions paired with PostgreSQL CHECK constraints for
//  effortless migrations without ALTER TYPE lock overhead)
// ─────────────────────────────────────────────────────────────────────────────

export const EVENT_TYPES = ['upcoming', 'past'] as const;
export type EventType = typeof EVENT_TYPES[number];

export const REGISTRATION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type RegistrationStatus = typeof REGISTRATION_STATUSES[number];

export const MEDIA_TYPES = ['image', 'video'] as const;
export type MediaType = typeof MEDIA_TYPES[number];

export const DEPARTMENTS = [
    'Computer Engineering',
    'Computer Science and Business Systems',
    'Information Technology',
    'Electronics and Telecommunication',
    'Electrical Engineering',
    'Automation and Robotics',
    'Mechanical Engineering',
    'Civil Engineering',
    'Bachelor of Computer Applications',
] as const;
export type Department = typeof DEPARTMENTS[number];

export const ROLE_TYPES = ['institution', 'student'] as const;
export type RoleType = typeof ROLE_TYPES[number];

/** regular = counts toward the 100-per-AY cap; backup = overflow list */
export const VOLUNTEER_STATUSES = ['regular', 'backup'] as const;
export type VolunteerStatus = typeof VOLUNTEER_STATUSES[number];

export const ATTENDANCE_STATUSES = ['present', 'absent', 'late'] as const;
export type AttendanceStatus = typeof ATTENDANCE_STATUSES[number];

// ─────────────────────────────────────────────────────────────────────────────
// ADMINS
// ─────────────────────────────────────────────────────────────────────────────

export const admins = pgTable('admins', {
    id: serial('id').primaryKey(),
    username: varchar('username', { length: 255 }).notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    isSuperadmin: boolean('is_superadmin').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// ACADEMIC YEARS
// ─────────────────────────────────────────────────────────────────────────────

export const academicYears = pgTable('academic_years', {
    id: serial('id').primaryKey(),
    label: varchar('label', { length: 20 }).notNull().unique(),   // "2024-25"
    startDate: date('start_date', { mode: 'date' }).notNull(),
    endDate: date('end_date', { mode: 'date' }).notNull(),
    /** Enforced by partial unique index: UNIQUE (is_current) WHERE is_current = true */
    isCurrent: boolean('is_current').default(false).notNull(),
    /** Write-lock. All volunteer/core-team/camp mutations blocked when true. */
    isLocked: boolean('is_locked').default(false).notNull(),
    /** Archived AYs are fully read-only and hidden from active management views. */
    isArchived: boolean('is_archived').default(false).notNull(),
    volunteerCap: integer('volunteer_cap').default(100).notNull(),
    lockedAt: timestamp('locked_at'),
    lockedById: integer('locked_by_id').references(() => admins.id),
    regularActivityReportUrl: varchar('regular_activity_report_url', { length: 1024 }),
    specialCampReportUrl: varchar('special_camp_report_url', { length: 1024 }),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    uniqueIndex('unq_is_current').on(t.isCurrent).where(sql`${t.isCurrent} = true`),
]);

// ─────────────────────────────────────────────────────────────────────────────
// ACTIVITY CALENDAR
// ─────────────────────────────────────────────────────────────────────────────

export const activityCalendar = pgTable('activity_calendar', {
    id: serial('id').primaryKey(),
    academicYearId: integer('academic_year_id').references(() => academicYears.id, { onDelete: 'cascade' }).notNull(),
    month: varchar('month', { length: 50 }).notNull(),
    tentativeDate: varchar('tentative_date', { length: 255 }).notNull(),
    activity: varchar('activity', { length: 500 }).notNull(),
    type: varchar('type', { length: 50 }).notNull(), // 'Field Work', 'Health', 'Campus', 'National'
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    index('idx_activity_calendar_ay').on(t.academicYearId),
]);

// ─────────────────────────────────────────────────────────────────────────────
// VOLUNTEERS (auth + identity)
// ─────────────────────────────────────────────────────────────────────────────

export const volunteers = pgTable('volunteers', {
    id: serial('id').primaryKey(),
    academicYearId: integer('academic_year_id').references(() => academicYears.id).notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    isActive: boolean('is_active').default(true),
    department: varchar('department', { length: 100 }).notNull(),
    /** regular = counts toward 100-per-AY cap; backup = overflow */
    status: varchar('status', { length: 20 }).default('regular').notNull(),
    createdById: integer('created_by_id').references(() => admins.id),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
}, (t) => [
    check('chk_volunteers_department', sql`${t.department} IN ('Computer Engineering','Computer Science and Business Systems','Information Technology','Electronics and Telecommunication','Electrical Engineering','Automation and Robotics','Mechanical Engineering','Civil Engineering','Bachelor of Computer Applications')`),
    check('chk_volunteers_status', sql`${t.status} IN ('regular','backup')`),
    index('idx_volunteers_ay_status').on(t.academicYearId, t.status),
    index('idx_volunteers_ay_dept').on(t.academicYearId, t.department),
]);

// ─────────────────────────────────────────────────────────────────────────────
// VOLUNTEER PROFILES (self-filled personal details — kept split from auth)
// ─────────────────────────────────────────────────────────────────────────────

export const volunteerProfiles = pgTable('volunteer_profiles', {
    id: serial('id').primaryKey(),
    volunteerId: integer('volunteer_id')
        .references(() => volunteers.id, { onDelete: 'cascade' })
        .notNull()
        .unique(),
    fullName: varchar('full_name', { length: 255 }),
    prnNo: varchar('prn_no', { length: 50 }),
    /** FE / SE / TE / BE — the student's college year at NSS enrollment time. */
    collegeYearAtEnrollment: varchar('college_year_at_enrollment', { length: 20 }),
    nssYear: integer('nss_year'),
    marksheetUrl: text('marksheet_url'),
    cgpa: varchar('cgpa', { length: 10 }),
    eligibilityNo: varchar('eligibility_no', { length: 50 }),
    religion: varchar('religion', { length: 50 }),
    caste: varchar('caste', { length: 100 }),
    casteCategory: varchar('caste_category', { length: 50 }),
    phoneNo: varchar('phone_no', { length: 20 }),
    emailId: varchar('email_id', { length: 255 }),
    department: varchar('department', { length: 100 }),
    profilePhotoUrl: text('profile_photo_url'),
    experienceText: text('experience_text'),
    isExperienceApproved: boolean('is_experience_approved').default(false),
    portfolioChoices: text('portfolio_choices'),
    updatedAt: timestamp('updated_at').defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// CORE TEAM ROLES (master reference — seeded once)
// ─────────────────────────────────────────────────────────────────────────────

export const coreTeamRoles = pgTable('core_team_roles', {
    id: serial('id').primaryKey(),
    name: varchar('name', { length: 100 }).notNull().unique(),
    /** Stable code used for programmatic validation (e.g. 'department_coordinator'). */
    code: varchar('code', { length: 50 }).notNull().unique(),
    roleType: varchar('role_type', { length: 20 }).notNull(),
    isUniquePerAy: boolean('is_unique_per_ay').default(true).notNull(),
    displayOrder: integer('display_order').default(0).notNull(),
    category: varchar('category', { length: 100 }),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    check('chk_core_team_roles_role_type', sql`${t.roleType} IN ('institution','student')`),
]);

// ─────────────────────────────────────────────────────────────────────────────
// CORE TEAM ASSIGNMENTS (per-AY selection)
// ─────────────────────────────────────────────────────────────────────────────

export const coreTeamAssignments = pgTable('core_team_assignments', {
    id: serial('id').primaryKey(),
    academicYearId: integer('academic_year_id').notNull().references(() => academicYears.id),
    coreTeamRoleId: integer('core_team_role_id').notNull().references(() => coreTeamRoles.id),
    volunteerId: integer('volunteer_id').references(() => volunteers.id, { onDelete: 'set null' }),
    /** For institution roles (principal, nss_po). NULL for student roles. */
    displayName: varchar('display_name', { length: 255 }),
    displayPhotoUrl: text('display_photo_url'),
    /** For department_coordinator only — which dept this coordinator manages. */
    department: varchar('department', { length: 100 }),
    displayOrder: integer('display_order').default(0),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    index('idx_core_team_ay').on(t.academicYearId),
    index('idx_core_team_volunteer').on(t.volunteerId),
]);

// ─────────────────────────────────────────────────────────────────────────────
// SPECIAL CAMPS
// ─────────────────────────────────────────────────────────────────────────────

export const specialCamps = pgTable('special_camps', {
    id: serial('id').primaryKey(),
    academicYearId: integer('academic_year_id').notNull().references(() => academicYears.id),
    name: varchar('name', { length: 255 }).notNull(),
    location: varchar('location', { length: 255 }).notNull(),
    startDate: date('start_date', { mode: 'date' }).notNull(),
    endDate: date('end_date', { mode: 'date' }).notNull(),
    description: text('description'),
    volunteerCap: integer('volunteer_cap').default(50).notNull(),
    isFinalized: boolean('is_finalized').default(false).notNull(),
    finalizedAt: timestamp('finalized_at'),
    finalizedById: integer('finalized_by_id').references(() => admins.id),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    index('idx_special_camps_ay').on(t.academicYearId),
]);

// ─────────────────────────────────────────────────────────────────────────────
// SPECIAL CAMP PARTICIPANTS (snapshot)
// snap_* columns are frozen at finalization time and never updated after.
// ─────────────────────────────────────────────────────────────────────────────

export const specialCampParticipants = pgTable('special_camp_participants', {
    id: serial('id').primaryKey(),
    specialCampId: integer('special_camp_id').notNull().references(() => specialCamps.id, { onDelete: 'cascade' }),
    volunteerId: integer('volunteer_id').references(() => volunteers.id, { onDelete: 'set null' }),
    snapName: varchar('snap_name', { length: 255 }).notNull(),
    snapPrnNo: varchar('snap_prn_no', { length: 50 }),
    snapDepartment: varchar('snap_department', { length: 100 }),
    snapCollegeYearAtEnrollment: varchar('snap_college_year_at_enrollment', { length: 20 }),
    snapNssYear: integer('snap_nss_year'),
    snapCgpa: varchar('snap_cgpa', { length: 10 }),
    snapPhoneNo: varchar('snap_phone_no', { length: 20 }),
    snapFinalizedAt: timestamp('snap_finalized_at'),
    addedAt: timestamp('added_at').defaultNow(),
}, (t) => [
    index('idx_camp_participants_camp').on(t.specialCampId),
]);

// ─────────────────────────────────────────────────────────────────────────────
// ATTENDANCE SESSIONS
// ─────────────────────────────────────────────────────────────────────────────

export const attendanceSessions = pgTable('attendance_sessions', {
    id: serial('id').primaryKey(),
    academicYearId: integer('academic_year_id').notNull().references(() => academicYears.id),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'set null' }),
    title: varchar('title', { length: 255 }).notNull(),
    date: date('date', { mode: 'date' }).notNull(),
    description: text('description'),
    createdById: integer('created_by_id').references(() => admins.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    index('idx_attendance_sessions_ay_event').on(t.academicYearId, t.eventId),
]);

// ─────────────────────────────────────────────────────────────────────────────
// ATTENDANCE RECORDS
// ─────────────────────────────────────────────────────────────────────────────

export const attendanceRecords = pgTable('attendance_records', {
    id: serial('id').primaryKey(),
    sessionId: integer('session_id').notNull().references(() => attendanceSessions.id, { onDelete: 'cascade' }),
    volunteerId: integer('volunteer_id').notNull().references(() => volunteers.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 20 }).notNull(),
    notes: text('notes'),
    recordedById: integer('recorded_by_id').references(() => admins.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    unique('unq_session_volunteer').on(t.sessionId, t.volunteerId),
    check('chk_attendance_records_status', sql`${t.status} IN ('present','absent','late')`),
    index('idx_attendance_records_volunteer').on(t.volunteerId),
]);

// ─────────────────────────────────────────────────────────────────────────────
// AUDIT LOGS
// ─────────────────────────────────────────────────────────────────────────────

export const auditLogs = pgTable('audit_logs', {
    id: serial('id').primaryKey(),
    /** e.g. 'volunteer.create', 'academic_year.lock', 'special_camp.finalize' */
    action: varchar('action', { length: 100 }).notNull(),
    /** e.g. 'volunteer', 'academic_year', 'special_camp' */
    entityType: varchar('entity_type', { length: 50 }).notNull(),
    entityId: integer('entity_id'),
    performedById: integer('performed_by_id'),
    performedByRole: varchar('performed_by_role', { length: 20 }).default('admin').notNull(),
    academicYearId: integer('academic_year_id'),
    /** JSON string with relevant context (before/after values, params). */
    details: text('details'),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    index('idx_audit_logs_created_at').on(t.createdAt),
    index('idx_audit_logs_ay').on(t.academicYearId),
]);

// ─────────────────────────────────────────────────────────────────────────────
// EVENTS
// ─────────────────────────────────────────────────────────────────────────────

export const events = pgTable('events', {
    id: serial('id').primaryKey(),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    date: timestamp('date').notNull(),
    location: varchar('location', { length: 255 }).notNull(),
    imageUrl: text('image_url'),
    type: varchar('type', { length: 20 }).default('upcoming'),
    reportUrl: text('report_url'),
    driveLink: text('drive_link'),
    volunteersCount: integer('volunteers_count').default(0),
    approvalStatus: varchar('approval_status', { length: 20 }).default('pending').notNull(),
    approvedById: integer('approved_by_id').references(() => admins.id),
    approvedAt: timestamp('approved_at'),
    academicYearId: integer('academic_year_id').references(() => academicYears.id),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    check('chk_events_type', sql`${t.type} IN ('upcoming','past')`),
    check('chk_events_approval_status', sql`${t.approvalStatus} IN ('pending','approved','rejected')`),
    index('idx_events_ay_date').on(t.academicYearId, t.date),
    index('idx_events_approval_date').on(t.approvalStatus, t.date),
]);

export const eventImages = pgTable('event_images', {
    id: serial('id').primaryKey(),
    eventId: integer('event_id').references(() => events.id).notNull(),
    url: text('url').notNull(),
    isMaster: boolean('is_master').default(false),
    caption: varchar('caption', { length: 255 }),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    index('idx_event_images_event').on(t.eventId),
]);

export const homeSliderImages = pgTable('home_slider_images', {
    id: serial('id').primaryKey(),
    url: text('url').notNull(),
    description: varchar('description', { length: 255 }).default(''),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'set null' }),
    approvalStatus: varchar('approval_status', { length: 20 }).default('pending').notNull(),
    approvedById: integer('approved_by_id').references(() => admins.id),
    approvedAt: timestamp('approved_at'),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    check('chk_slider_approval_status', sql`${t.approvalStatus} IN ('pending','approved','rejected')`),
]);

export const eventRegistrations = pgTable('event_registrations', {
    id: serial('id').primaryKey(),
    eventId: integer('event_id').references(() => events.id).notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    phone: varchar('phone', { length: 20 }).notNull(),
    department: varchar('department', { length: 100 }).notNull(),
    year: varchar('year', { length: 20 }).notNull(),
    visitorPassId: varchar('visitor_pass_id', { length: 50 }).unique(),
    hasAttended: boolean('has_attended').default(false).notNull(),
    /** Admin approval workflow: pending → approved | rejected */
    status: varchar('status', { length: 20 }).default('pending').notNull(),
    approvedAt: timestamp('approved_at'),
    approvedById: integer('approved_by_id').references(() => admins.id),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    check('chk_event_registrations_status', sql`${t.status} IN ('pending','approved','rejected')`),
    unique('unq_event_email').on(t.eventId, t.email),
    index('idx_event_registrations_event_status').on(t.eventId, t.status),
]);

// ─────────────────────────────────────────────────────────────────────────────
// GALLERY
// ─────────────────────────────────────────────────────────────────────────────

export const gallery = pgTable('gallery', {
    id: serial('id').primaryKey(),
    title: varchar('title', { length: 255 }),
    description: text('description').notNull().default(''),
    url: text('url').notNull(),
    type: varchar('type', { length: 20 }).default('image'),
    eventId: integer('event_id').references(() => events.id),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    submittedById: integer('submitted_by_id').references(() => admins.id),
    reviewedById: integer('reviewed_by_id').references(() => admins.id),
    rejectionReason: text('rejection_reason'),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    check('chk_gallery_type', sql`${t.type} IN ('image','video')`),
    check('chk_gallery_status', sql`${t.status} IN ('pending','approved','rejected')`),
    index('idx_gallery_status_event').on(t.status, t.eventId),
]);

// ─────────────────────────────────────────────────────────────────────────────
// SITE SETTINGS
// ─────────────────────────────────────────────────────────────────────────────

export const siteSettings = pgTable('site_settings', {
    id: serial('id').primaryKey(),
    key: varchar('key', { length: 100 }).notNull().unique(),
    value: text('value').notNull(),
    updatedAt: timestamp('updated_at').defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// RELATIONS
// ─────────────────────────────────────────────────────────────────────────────

export const adminsRelations = relations(admins, ({ many }: any) => ({
    createdVolunteers: many(volunteers),
    lockedYears: many(academicYears),
    finalizedCamps: many(specialCamps),
    attendanceSessions: many(attendanceSessions),
}));

export const academicYearsRelations = relations(academicYears, ({ many, one }: any) => ({
    volunteers: many(volunteers),
    coreTeamAssignments: many(coreTeamAssignments),
    specialCamps: many(specialCamps),
    events: many(events),
    attendanceSessions: many(attendanceSessions),
    lockedBy: one(admins, { fields: [academicYears.lockedById], references: [admins.id] }),
}));

export const volunteersRelations = relations(volunteers, ({ one, many }: any) => ({
    academicYear: one(academicYears, { fields: [volunteers.academicYearId], references: [academicYears.id] }),
    profile: one(volunteerProfiles, { fields: [volunteers.id], references: [volunteerProfiles.volunteerId] }),
    createdBy: one(admins, { fields: [volunteers.createdById], references: [admins.id] }),
    coreTeamAssignments: many(coreTeamAssignments),
    specialCampParticipations: many(specialCampParticipants),
    attendanceRecords: many(attendanceRecords),
    innovativeIdeas: many(innovativeIdeas),
}));

export const volunteerProfilesRelations = relations(volunteerProfiles, ({ one }: any) => ({
    volunteer: one(volunteers, { fields: [volunteerProfiles.volunteerId], references: [volunteers.id] }),
}));

export const coreTeamRolesRelations = relations(coreTeamRoles, ({ many }: any) => ({
    assignments: many(coreTeamAssignments),
}));

export const coreTeamAssignmentsRelations = relations(coreTeamAssignments, ({ one }: any) => ({
    academicYear: one(academicYears, { fields: [coreTeamAssignments.academicYearId], references: [academicYears.id] }),
    role: one(coreTeamRoles, { fields: [coreTeamAssignments.coreTeamRoleId], references: [coreTeamRoles.id] }),
    volunteer: one(volunteers, { fields: [coreTeamAssignments.volunteerId], references: [volunteers.id] }),
}));

export const specialCampsRelations = relations(specialCamps, ({ one, many }: any) => ({
    academicYear: one(academicYears, { fields: [specialCamps.academicYearId], references: [academicYears.id] }),
    finalizedBy: one(admins, { fields: [specialCamps.finalizedById], references: [admins.id] }),
    participants: many(specialCampParticipants),
}));

export const specialCampParticipantsRelations = relations(specialCampParticipants, ({ one }: any) => ({
    specialCamp: one(specialCamps, { fields: [specialCampParticipants.specialCampId], references: [specialCamps.id] }),
    volunteer: one(volunteers, { fields: [specialCampParticipants.volunteerId], references: [volunteers.id] }),
}));

export const attendanceSessionsRelations = relations(attendanceSessions, ({ one, many }: any) => ({
    academicYear: one(academicYears, { fields: [attendanceSessions.academicYearId], references: [academicYears.id] }),
    event: one(events, { fields: [attendanceSessions.eventId], references: [events.id] }),
    createdBy: one(admins, { fields: [attendanceSessions.createdById], references: [admins.id] }),
    records: many(attendanceRecords),
}));

export const attendanceRecordsRelations = relations(attendanceRecords, ({ one }: any) => ({
    session: one(attendanceSessions, { fields: [attendanceRecords.sessionId], references: [attendanceSessions.id] }),
    volunteer: one(volunteers, { fields: [attendanceRecords.volunteerId], references: [volunteers.id] }),
    recordedBy: one(admins, { fields: [attendanceRecords.recordedById], references: [admins.id] }),
}));

export const eventsRelations = relations(events, ({ many, one }: any) => ({
    registrations: many(eventRegistrations),
    gallery: many(gallery),
    images: many(eventImages),
    academicYear: one(academicYears, { fields: [events.academicYearId], references: [academicYears.id] }),
    attendanceSessions: many(attendanceSessions),
}));

export const eventImagesRelations = relations(eventImages, ({ one }: any) => ({
    event: one(events, { fields: [eventImages.eventId], references: [events.id] }),
}));

export const registrationRelations = relations(eventRegistrations, ({ one }: any) => ({
    event: one(events, { fields: [eventRegistrations.eventId], references: [events.id] }),
}));

export const galleryRelations = relations(gallery, ({ one }: any) => ({
    event: one(events, { fields: [gallery.eventId], references: [events.id] }),
}));

// ─────────────────────────────────────────────────────────────────────────────
// MEETINGS
// ─────────────────────────────────────────────────────────────────────────────

export const meetings = pgTable('meetings', {
    id: serial('id').primaryKey(),
    academicYearId: integer('academic_year_id').notNull().references(() => academicYears.id),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    meetingType: varchar('meeting_type', { length: 50 }).notNull(), // 'regular' | 'core_team' | 'special_camp'
    status: varchar('status', { length: 50 }).default('scheduled').notNull(), // 'scheduled' | 'active' | 'ended'
    scheduledDate: timestamp('scheduled_date').notNull(),
    location: varchar('location', { length: 255 }).notNull(),
    startedAt: timestamp('started_at'),
    endedAt: timestamp('ended_at'),
    durationMinutes: integer('duration_minutes'),
    specialCampId: integer('special_camp_id').references(() => specialCamps.id, { onDelete: 'set null' }),
    createdById: integer('created_by_id').references(() => admins.id),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    check('chk_meetings_meeting_type', sql`${t.meetingType} IN ('regular','core_team','special_camp')`),
    check('chk_meetings_status', sql`${t.status} IN ('scheduled','active','ended')`),
    index('idx_meetings_ay_status').on(t.academicYearId, t.status),
]);

export const meetingAttendance = pgTable('meeting_attendance', {
    id: serial('id').primaryKey(),
    meetingId: integer('meeting_id').notNull().references(() => meetings.id, { onDelete: 'cascade' }),
    volunteerId: integer('volunteer_id').notNull().references(() => volunteers.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 20 }).notNull(),
    volunteerType: varchar('volunteer_type', { length: 20 }).notNull(),
    notes: text('notes'),
    markedById: integer('marked_by_id').references(() => admins.id),
    markedAt: timestamp('marked_at').defaultNow(),
}, (t) => [
    unique('unq_meeting_volunteer').on(t.meetingId, t.volunteerId),
    check('chk_meeting_attendance_status', sql`${t.status} IN ('present','absent','late')`),
    check('chk_meeting_attendance_volunteer_type', sql`${t.volunteerType} IN ('regular','backup')`),
    index('idx_meeting_attendance_volunteer').on(t.volunteerId),
]);

// ─────────────────────────────────────────────────────────────────────────────
// NOTIFICATIONS
// ─────────────────────────────────────────────────────────────────────────────

export const notifications = pgTable('notifications', {
    id: serial('id').primaryKey(),
    volunteerId: integer('volunteer_id').notNull().references(() => volunteers.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 50 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    body: text('body').notNull(),
    isRead: boolean('is_read').default(false).notNull(),
    emailSent: boolean('email_sent').default(false).notNull(),
    referenceType: varchar('reference_type', { length: 50 }),
    referenceId: integer('reference_id'),
    createdAt: timestamp('created_at').defaultNow(),
}, (t) => [
    index('idx_notifications_volunteer_read').on(t.volunteerId, t.isRead),
]);

// ─────────────────────────────────────────────────────────────────────────────
// HOD CONTACTS (department Head of Department email list)
// ─────────────────────────────────────────────────────────────────────────────

export const hodContacts = pgTable('hod_contacts', {
    id: serial('id').primaryKey(),
    department: varchar('department', { length: 100 }).notNull().unique(),
    name: varchar('name', { length: 255 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// EMAIL LOGS (audit trail of all emails sent by the system)
// ─────────────────────────────────────────────────────────────────────────────

export const EMAIL_TYPES = [
    'volunteer_welcome',
    'volunteer_backup',
    'volunteer_regular',
    'hod_attendance',
    'meeting_notification',
    'pass_approval',
] as const;
export type EmailType = typeof EMAIL_TYPES[number];

export const emailLogs = pgTable('email_logs', {
    id: serial('id').primaryKey(),
    emailType: varchar('email_type', { length: 50 }).notNull(),
    subject: varchar('subject', { length: 500 }).notNull(),
    recipientEmail: text('recipient_email').notNull(),
    recipientName: varchar('recipient_name', { length: 255 }),
    status: varchar('status', { length: 20 }).notNull().default('sent'), // 'sent' | 'failed'
    errorMessage: text('error_message'),
    /** JSON blob: extra info like eventId, sessionId, ayLabel etc. */
    metadata: text('metadata'),
    sentByAdminId: integer('sent_by_admin_id').references(() => admins.id, { onDelete: 'set null' }),
    sentAt: timestamp('sent_at').defaultNow(),
}, (t) => [
    check('chk_email_logs_status', sql`${t.status} IN ('sent','failed')`),
    index('idx_email_logs_sent_at').on(t.sentAt),
]);

// ─────────────────────────────────────────────────────────────────────────────
// INNOVATIVE IDEAS
// ─────────────────────────────────────────────────────────────────────────────

export const innovativeIdeas = pgTable('innovative_ideas', {
    id: serial('id').primaryKey(),
    volunteerId: integer('volunteer_id').notNull().references(() => volunteers.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description').notNull(),
    category: varchar('category', { length: 255 }).notNull(),
    article: text('article'),
    methodology: text('methodology'),
    benefits: text('benefits'),
    supportingDocumentUrl: text('supporting_document_url'),
    status: varchar('status', { length: 20 }).default('pending').notNull(),
    rejectionReason: text('rejection_reason'),
    approvedById: integer('approved_by_id').references(() => admins.id),
    approvedAt: timestamp('approved_at'),
    deleteRequested: boolean('delete_requested').default(false).notNull(),
    pendingUpdateData: text('pending_update_data'),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
    updatedById: integer('updated_by_id').references(() => admins.id),
    deletedById: integer('deleted_by_id').references(() => admins.id),
    deletedAt: timestamp('deleted_at'),
}, (t) => [
    check('chk_innovative_ideas_status', sql`${t.status} IN ('pending','approved','rejected')`),
    index('idx_innovative_ideas_status_vol').on(t.status, t.volunteerId),
]);

export const innovativeIdeasRelations = relations(innovativeIdeas, ({ one }: any) => ({
    volunteer: one(volunteers, { fields: [innovativeIdeas.volunteerId], references: [volunteers.id] }),
    approvedBy: one(admins, { fields: [innovativeIdeas.approvedById], references: [admins.id] }),
}));

// ─────────────────────────────────────────────────────────────────────────────
// ACHIEVEMENTS
// ─────────────────────────────────────────────────────────────────────────────

export const achievements = pgTable('achievements', {
    id:             serial('id').primaryKey(),
    title:          varchar('title', { length: 255 }).notNull(),
    description:    text('description').notNull(),
    imageUrl:       text('image_url').notNull(),
    date:           timestamp('date').notNull(),
    academicYearId: integer('academic_year_id').references(() => academicYears.id),
    createdById:    integer('created_by_id').references(() => admins.id),
    createdAt:      timestamp('created_at').defaultNow(),
    updatedAt:      timestamp('updated_at').defaultNow(),
    updatedById:    integer('updated_by_id').references(() => admins.id),
    deletedById:    integer('deleted_by_id').references(() => admins.id),
    deletedAt:      timestamp('deleted_at'),
}, (t) => [
    index('idx_achievements_ay_date').on(t.academicYearId, t.date),
]);

export const achievementsRelations = relations(achievements, ({ one }: any) => ({
    academicYear: one(academicYears, { fields: [achievements.academicYearId], references: [academicYears.id] }),
    createdBy:    one(admins,        { fields: [achievements.createdById],    references: [admins.id] }),
}));
