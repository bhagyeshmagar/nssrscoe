CREATE TABLE "academic_years" (
	"id" serial PRIMARY KEY,
	"label" varchar(20) NOT NULL UNIQUE,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	"is_locked" boolean DEFAULT false NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"volunteer_cap" integer DEFAULT 100 NOT NULL,
	"locked_at" timestamp,
	"locked_by_id" integer,
	"regular_activity_report_url" varchar(1024),
	"special_camp_report_url" varchar(1024),
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "achievements" (
	"id" serial PRIMARY KEY,
	"title" varchar(255) NOT NULL,
	"description" text NOT NULL,
	"image_url" text NOT NULL,
	"date" timestamp NOT NULL,
	"academic_year_id" integer,
	"created_by_id" integer,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	"updated_by_id" integer,
	"deleted_by_id" integer,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "activity_calendar" (
	"id" serial PRIMARY KEY,
	"academic_year_id" integer NOT NULL,
	"month" varchar(50) NOT NULL,
	"tentative_date" varchar(255) NOT NULL,
	"activity" varchar(500) NOT NULL,
	"type" varchar(50) NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "admins" (
	"id" serial PRIMARY KEY,
	"username" varchar(255) NOT NULL UNIQUE,
	"password_hash" text NOT NULL,
	"is_superadmin" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "attendance_records" (
	"id" serial PRIMARY KEY,
	"session_id" integer NOT NULL,
	"volunteer_id" integer NOT NULL,
	"status" varchar(20) NOT NULL,
	"notes" text,
	"recorded_by_id" integer,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "unq_session_volunteer" UNIQUE("session_id","volunteer_id"),
	CONSTRAINT "chk_attendance_records_status" CHECK ("status" IN ('present','absent','late'))
);
--> statement-breakpoint
CREATE TABLE "attendance_sessions" (
	"id" serial PRIMARY KEY,
	"academic_year_id" integer NOT NULL,
	"event_id" integer,
	"title" varchar(255) NOT NULL,
	"date" date NOT NULL,
	"description" text,
	"created_by_id" integer,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" serial PRIMARY KEY,
	"action" varchar(100) NOT NULL,
	"entity_type" varchar(50) NOT NULL,
	"entity_id" integer,
	"performed_by_id" integer,
	"performed_by_role" varchar(20) DEFAULT 'admin' NOT NULL,
	"academic_year_id" integer,
	"details" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "core_team_assignments" (
	"id" serial PRIMARY KEY,
	"academic_year_id" integer NOT NULL,
	"core_team_role_id" integer NOT NULL,
	"volunteer_id" integer,
	"display_name" varchar(255),
	"display_photo_url" text,
	"department" varchar(100),
	"display_order" integer DEFAULT 0,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "core_team_roles" (
	"id" serial PRIMARY KEY,
	"name" varchar(100) NOT NULL UNIQUE,
	"code" varchar(50) NOT NULL UNIQUE,
	"role_type" varchar(20) NOT NULL,
	"is_unique_per_ay" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"category" varchar(100),
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "chk_core_team_roles_role_type" CHECK ("role_type" IN ('institution','student'))
);
--> statement-breakpoint
CREATE TABLE "email_logs" (
	"id" serial PRIMARY KEY,
	"email_type" varchar(50) NOT NULL,
	"subject" varchar(500) NOT NULL,
	"recipient_email" text NOT NULL,
	"recipient_name" varchar(255),
	"status" varchar(20) DEFAULT 'sent' NOT NULL,
	"error_message" text,
	"metadata" text,
	"sent_by_admin_id" integer,
	"sent_at" timestamp DEFAULT now(),
	CONSTRAINT "chk_email_logs_status" CHECK ("status" IN ('sent','failed'))
);
--> statement-breakpoint
CREATE TABLE "event_images" (
	"id" serial PRIMARY KEY,
	"event_id" integer NOT NULL,
	"url" text NOT NULL,
	"is_master" boolean DEFAULT false,
	"caption" varchar(255),
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "event_registrations" (
	"id" serial PRIMARY KEY,
	"event_id" integer NOT NULL,
	"name" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL,
	"phone" varchar(20) NOT NULL,
	"department" varchar(100) NOT NULL,
	"year" varchar(20) NOT NULL,
	"visitor_pass_id" varchar(50) UNIQUE,
	"has_attended" boolean DEFAULT false NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"approved_at" timestamp,
	"approved_by_id" integer,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "unq_event_email" UNIQUE("event_id","email"),
	CONSTRAINT "chk_event_registrations_status" CHECK ("status" IN ('pending','approved','rejected'))
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" serial PRIMARY KEY,
	"title" varchar(255) NOT NULL,
	"description" text,
	"date" timestamp NOT NULL,
	"location" varchar(255) NOT NULL,
	"image_url" text,
	"type" varchar(20) DEFAULT 'upcoming',
	"report_url" text,
	"drive_link" text,
	"volunteers_count" integer DEFAULT 0,
	"approval_status" varchar(20) DEFAULT 'pending' NOT NULL,
	"approved_by_id" integer,
	"approved_at" timestamp,
	"academic_year_id" integer,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "chk_events_type" CHECK ("type" IN ('upcoming','past')),
	CONSTRAINT "chk_events_approval_status" CHECK ("approval_status" IN ('pending','approved','rejected'))
);
--> statement-breakpoint
CREATE TABLE "gallery" (
	"id" serial PRIMARY KEY,
	"title" varchar(255),
	"description" text DEFAULT '' NOT NULL,
	"url" text NOT NULL,
	"type" varchar(20) DEFAULT 'image',
	"event_id" integer,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"submitted_by_id" integer,
	"reviewed_by_id" integer,
	"rejection_reason" text,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "chk_gallery_type" CHECK ("type" IN ('image','video')),
	CONSTRAINT "chk_gallery_status" CHECK ("status" IN ('pending','approved','rejected'))
);
--> statement-breakpoint
CREATE TABLE "hod_contacts" (
	"id" serial PRIMARY KEY,
	"department" varchar(100) NOT NULL UNIQUE,
	"name" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "home_slider_images" (
	"id" serial PRIMARY KEY,
	"url" text NOT NULL,
	"description" varchar(255) DEFAULT '',
	"event_id" integer,
	"approval_status" varchar(20) DEFAULT 'pending' NOT NULL,
	"approved_by_id" integer,
	"approved_at" timestamp,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "chk_slider_approval_status" CHECK ("approval_status" IN ('pending','approved','rejected'))
);
--> statement-breakpoint
CREATE TABLE "innovative_ideas" (
	"id" serial PRIMARY KEY,
	"volunteer_id" integer NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text NOT NULL,
	"category" varchar(255) NOT NULL,
	"article" text,
	"methodology" text,
	"benefits" text,
	"supporting_document_url" text,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"rejection_reason" text,
	"approved_by_id" integer,
	"approved_at" timestamp,
	"delete_requested" boolean DEFAULT false NOT NULL,
	"pending_update_data" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	"updated_by_id" integer,
	"deleted_by_id" integer,
	"deleted_at" timestamp,
	CONSTRAINT "chk_innovative_ideas_status" CHECK ("status" IN ('pending','approved','rejected'))
);
--> statement-breakpoint
CREATE TABLE "meeting_attendance" (
	"id" serial PRIMARY KEY,
	"meeting_id" integer NOT NULL,
	"volunteer_id" integer NOT NULL,
	"status" varchar(20) NOT NULL,
	"volunteer_type" varchar(20) NOT NULL,
	"notes" text,
	"marked_by_id" integer,
	"marked_at" timestamp DEFAULT now(),
	CONSTRAINT "unq_meeting_volunteer" UNIQUE("meeting_id","volunteer_id"),
	CONSTRAINT "chk_meeting_attendance_status" CHECK ("status" IN ('present','absent','late')),
	CONSTRAINT "chk_meeting_attendance_volunteer_type" CHECK ("volunteer_type" IN ('regular','backup'))
);
--> statement-breakpoint
CREATE TABLE "meetings" (
	"id" serial PRIMARY KEY,
	"academic_year_id" integer NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text,
	"meeting_type" varchar(50) NOT NULL,
	"status" varchar(50) DEFAULT 'scheduled' NOT NULL,
	"scheduled_date" timestamp NOT NULL,
	"location" varchar(255) NOT NULL,
	"started_at" timestamp,
	"ended_at" timestamp,
	"duration_minutes" integer,
	"special_camp_id" integer,
	"created_by_id" integer,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "chk_meetings_meeting_type" CHECK ("meeting_type" IN ('regular','core_team','special_camp')),
	CONSTRAINT "chk_meetings_status" CHECK ("status" IN ('scheduled','active','ended'))
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY,
	"volunteer_id" integer NOT NULL,
	"type" varchar(50) NOT NULL,
	"title" varchar(255) NOT NULL,
	"body" text NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"email_sent" boolean DEFAULT false NOT NULL,
	"reference_type" varchar(50),
	"reference_id" integer,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "site_settings" (
	"id" serial PRIMARY KEY,
	"key" varchar(100) NOT NULL UNIQUE,
	"value" text NOT NULL,
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "special_camp_participants" (
	"id" serial PRIMARY KEY,
	"special_camp_id" integer NOT NULL,
	"volunteer_id" integer,
	"snap_name" varchar(255) NOT NULL,
	"snap_prn_no" varchar(50),
	"snap_department" varchar(100),
	"snap_college_year_at_enrollment" varchar(20),
	"snap_nss_year" integer,
	"snap_cgpa" varchar(10),
	"snap_phone_no" varchar(20),
	"snap_finalized_at" timestamp,
	"added_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "special_camps" (
	"id" serial PRIMARY KEY,
	"academic_year_id" integer NOT NULL,
	"name" varchar(255) NOT NULL,
	"location" varchar(255) NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"description" text,
	"volunteer_cap" integer DEFAULT 50 NOT NULL,
	"is_finalized" boolean DEFAULT false NOT NULL,
	"finalized_at" timestamp,
	"finalized_by_id" integer,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "volunteer_profiles" (
	"id" serial PRIMARY KEY,
	"volunteer_id" integer NOT NULL UNIQUE,
	"full_name" varchar(255),
	"prn_no" varchar(50),
	"college_year_at_enrollment" varchar(20),
	"nss_year" integer,
	"marksheet_url" text,
	"cgpa" varchar(10),
	"eligibility_no" varchar(50),
	"religion" varchar(50),
	"caste" varchar(100),
	"caste_category" varchar(50),
	"phone_no" varchar(20),
	"email_id" varchar(255),
	"department" varchar(100),
	"profile_photo_url" text,
	"experience_text" text,
	"is_experience_approved" boolean DEFAULT false,
	"portfolio_choices" text,
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "volunteers" (
	"id" serial PRIMARY KEY,
	"academic_year_id" integer NOT NULL,
	"name" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL UNIQUE,
	"password_hash" text NOT NULL,
	"is_active" boolean DEFAULT true,
	"department" varchar(100) NOT NULL,
	"status" varchar(20) DEFAULT 'regular' NOT NULL,
	"created_by_id" integer,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "chk_volunteers_department" CHECK ("department" IN ('Computer Engineering','Computer Science and Business Systems','Information Technology','Electronics and Telecommunication','Electrical Engineering','Automation and Robotics','Mechanical Engineering','Civil Engineering','Bachelor of Computer Applications')),
	CONSTRAINT "chk_volunteers_status" CHECK ("status" IN ('regular','backup'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "unq_is_current" ON "academic_years" ("is_current") WHERE "is_current" = true;--> statement-breakpoint
CREATE INDEX "idx_achievements_ay_date" ON "achievements" ("academic_year_id","date");--> statement-breakpoint
CREATE INDEX "idx_activity_calendar_ay" ON "activity_calendar" ("academic_year_id");--> statement-breakpoint
CREATE INDEX "idx_attendance_records_volunteer" ON "attendance_records" ("volunteer_id");--> statement-breakpoint
CREATE INDEX "idx_attendance_sessions_ay_event" ON "attendance_sessions" ("academic_year_id","event_id");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_created_at" ON "audit_logs" ("created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_ay" ON "audit_logs" ("academic_year_id");--> statement-breakpoint
CREATE INDEX "idx_core_team_ay" ON "core_team_assignments" ("academic_year_id");--> statement-breakpoint
CREATE INDEX "idx_core_team_volunteer" ON "core_team_assignments" ("volunteer_id");--> statement-breakpoint
CREATE INDEX "idx_email_logs_sent_at" ON "email_logs" ("sent_at");--> statement-breakpoint
CREATE INDEX "idx_event_images_event" ON "event_images" ("event_id");--> statement-breakpoint
CREATE INDEX "idx_event_registrations_event_status" ON "event_registrations" ("event_id","status");--> statement-breakpoint
CREATE INDEX "idx_events_ay_date" ON "events" ("academic_year_id","date");--> statement-breakpoint
CREATE INDEX "idx_events_approval_date" ON "events" ("approval_status","date");--> statement-breakpoint
CREATE INDEX "idx_gallery_status_event" ON "gallery" ("status","event_id");--> statement-breakpoint
CREATE INDEX "idx_innovative_ideas_status_vol" ON "innovative_ideas" ("status","volunteer_id");--> statement-breakpoint
CREATE INDEX "idx_meeting_attendance_volunteer" ON "meeting_attendance" ("volunteer_id");--> statement-breakpoint
CREATE INDEX "idx_meetings_ay_status" ON "meetings" ("academic_year_id","status");--> statement-breakpoint
CREATE INDEX "idx_notifications_volunteer_read" ON "notifications" ("volunteer_id","is_read");--> statement-breakpoint
CREATE INDEX "idx_camp_participants_camp" ON "special_camp_participants" ("special_camp_id");--> statement-breakpoint
CREATE INDEX "idx_special_camps_ay" ON "special_camps" ("academic_year_id");--> statement-breakpoint
CREATE INDEX "idx_volunteers_ay_status" ON "volunteers" ("academic_year_id","status");--> statement-breakpoint
CREATE INDEX "idx_volunteers_ay_dept" ON "volunteers" ("academic_year_id","department");--> statement-breakpoint
ALTER TABLE "academic_years" ADD CONSTRAINT "academic_years_locked_by_id_admins_id_fkey" FOREIGN KEY ("locked_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_academic_year_id_academic_years_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id");--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_created_by_id_admins_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_updated_by_id_admins_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_deleted_by_id_admins_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "activity_calendar" ADD CONSTRAINT "activity_calendar_academic_year_id_academic_years_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_session_id_attendance_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "attendance_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_volunteer_id_volunteers_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_recorded_by_id_admins_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_academic_year_id_academic_years_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id");--> statement-breakpoint
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_event_id_events_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_created_by_id_admins_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_team_assignments" ADD CONSTRAINT "core_team_assignments_academic_year_id_academic_years_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id");--> statement-breakpoint
ALTER TABLE "core_team_assignments" ADD CONSTRAINT "core_team_assignments_core_team_role_id_core_team_roles_id_fkey" FOREIGN KEY ("core_team_role_id") REFERENCES "core_team_roles"("id");--> statement-breakpoint
ALTER TABLE "core_team_assignments" ADD CONSTRAINT "core_team_assignments_volunteer_id_volunteers_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_sent_by_admin_id_admins_id_fkey" FOREIGN KEY ("sent_by_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "event_images" ADD CONSTRAINT "event_images_event_id_events_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id");--> statement-breakpoint
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_event_id_events_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id");--> statement-breakpoint
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_approved_by_id_admins_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_approved_by_id_admins_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_academic_year_id_academic_years_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id");--> statement-breakpoint
ALTER TABLE "gallery" ADD CONSTRAINT "gallery_event_id_events_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id");--> statement-breakpoint
ALTER TABLE "gallery" ADD CONSTRAINT "gallery_submitted_by_id_admins_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "gallery" ADD CONSTRAINT "gallery_reviewed_by_id_admins_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "home_slider_images" ADD CONSTRAINT "home_slider_images_event_id_events_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "home_slider_images" ADD CONSTRAINT "home_slider_images_approved_by_id_admins_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "innovative_ideas" ADD CONSTRAINT "innovative_ideas_volunteer_id_volunteers_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "innovative_ideas" ADD CONSTRAINT "innovative_ideas_approved_by_id_admins_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "innovative_ideas" ADD CONSTRAINT "innovative_ideas_updated_by_id_admins_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "innovative_ideas" ADD CONSTRAINT "innovative_ideas_deleted_by_id_admins_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "meeting_attendance" ADD CONSTRAINT "meeting_attendance_meeting_id_meetings_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "meeting_attendance" ADD CONSTRAINT "meeting_attendance_volunteer_id_volunteers_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "meeting_attendance" ADD CONSTRAINT "meeting_attendance_marked_by_id_admins_id_fkey" FOREIGN KEY ("marked_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_academic_year_id_academic_years_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id");--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_special_camp_id_special_camps_id_fkey" FOREIGN KEY ("special_camp_id") REFERENCES "special_camps"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_created_by_id_admins_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_volunteer_id_volunteers_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "special_camp_participants" ADD CONSTRAINT "special_camp_participants_special_camp_id_special_camps_id_fkey" FOREIGN KEY ("special_camp_id") REFERENCES "special_camps"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "special_camp_participants" ADD CONSTRAINT "special_camp_participants_volunteer_id_volunteers_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "special_camps" ADD CONSTRAINT "special_camps_academic_year_id_academic_years_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id");--> statement-breakpoint
ALTER TABLE "special_camps" ADD CONSTRAINT "special_camps_finalized_by_id_admins_id_fkey" FOREIGN KEY ("finalized_by_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "volunteer_profiles" ADD CONSTRAINT "volunteer_profiles_volunteer_id_volunteers_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "volunteers" ADD CONSTRAINT "volunteers_academic_year_id_academic_years_id_fkey" FOREIGN KEY ("academic_year_id") REFERENCES "academic_years"("id");--> statement-breakpoint
ALTER TABLE "volunteers" ADD CONSTRAINT "volunteers_created_by_id_admins_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "admins"("id");