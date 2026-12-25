import {
  boolean, index, integer, jsonb, pgEnum, pgTable, primaryKey, type AnyPgColumn,
  text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["admin", "teacher", "student"]);
export const exerciseStatus = pgEnum("exercise_status", ["draft", "published", "archived"]);
export const submissionState = pgEnum("submission_state", ["pending", "ai_review", "needs_teacher", "confirmed"]);
export const examState = pgEnum("exam_state", ["draft", "scheduled", "open", "ended", "archived"]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  username: text("username").notNull(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull(),
  createdBy: uuid("created_by").references((): AnyPgColumn => users.id),
  active: boolean("active").notNull().default(true),
  modelFallbackStartedAt: timestamp("model_fallback_started_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("users_username_unique").on(table.username), index("users_role_idx").on(table.role)]);

export const classrooms = pgTable("classrooms", {
  id: uuid("id").defaultRandom().primaryKey(),
  teacherId: uuid("teacher_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  grade: text("grade"),
  archived: boolean("archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("classrooms_teacher_idx").on(table.teacherId)]);

export const classroomStudents = pgTable("classroom_students", {
  classroomId: uuid("classroom_id").notNull().references(() => classrooms.id),
  studentId: uuid("student_id").notNull().references(() => users.id),
  active: boolean("active").notNull().default(true),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  leftAt: timestamp("left_at", { withTimezone: true }),
}, (table) => [primaryKey({ columns: [table.classroomId, table.studentId] }), index("classroom_students_student_idx").on(table.studentId)]);

export const skills = pgTable("skills", {
  id: uuid("id").defaultRandom().primaryKey(),
  teacherId: uuid("teacher_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  prompt: text("prompt").notNull(),
  version: integer("version").notNull().default(1),
  archived: boolean("archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("skills_teacher_idx").on(table.teacherId)]);

export const exercises = pgTable("exercises", {
  id: uuid("id").defaultRandom().primaryKey(),
  batchId: uuid("batch_id").notNull(),
  batchTitle: text("batch_title").notNull().default(""),
  teacherId: uuid("teacher_id").notNull().references(() => users.id),
  skillId: uuid("skill_id").references(() => skills.id),
  skillVersion: integer("skill_version"),
  title: text("title").notNull(),
  questionType: text("question_type").notNull().default("code"),
  prompt: text("prompt").notNull(),
  statement: text("statement").notNull(),
  explanation: text("explanation").notNull().default(""),
  difficulty: text("difficulty").notNull(),
  language: text("language").notNull().default("python"),
  starterCode: text("starter_code").notNull().default(""),
  tests: jsonb("tests").$type<Array<{ input: string; expected: string; visible: boolean }>>().notNull().default([]),
  rubric: jsonb("rubric").$type<Record<string, unknown>>().notNull().default({}),
  status: exerciseStatus("status").notNull().default("draft"),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("exercises_teacher_idx").on(table.teacherId), index("exercises_status_idx").on(table.status), index("exercises_batch_idx").on(table.teacherId, table.batchId)]);

export const practiceAssignments = pgTable("practice_assignments", {
  id: uuid("id").defaultRandom().primaryKey(),
  teacherId: uuid("teacher_id").notNull().references(() => users.id),
  classroomId: uuid("classroom_id").notNull().references(() => classrooms.id),
  exerciseId: uuid("exercise_id").notNull().references(() => exercises.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("practice_assignments_class_idx").on(table.classroomId)]);

export const submissions = pgTable("submissions", {
  id: uuid("id").defaultRandom().primaryKey(),
  assignmentId: uuid("assignment_id").references(() => practiceAssignments.id),
  exerciseId: uuid("exercise_id").notNull().references(() => exercises.id),
  studentId: uuid("student_id").notNull().references(() => users.id),
  code: text("code").notNull(),
  state: submissionState("state").notNull().default("pending"),
  aiCorrectness: integer("ai_correctness"),
  aiAnalysis: text("ai_analysis"),
  runtimeResult: jsonb("runtime_result").$type<Record<string, unknown>>(),
  teacherScore: integer("teacher_score"),
  teacherFeedback: text("teacher_feedback"),
  reviewedBy: uuid("reviewed_by").references(() => users.id),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
}, (table) => [index("submissions_student_idx").on(table.studentId, table.submittedAt), index("submissions_review_idx").on(table.state, table.submittedAt)]);

export const wrongBookRounds = pgTable("wrong_book_rounds", {
  id: uuid("id").defaultRandom().primaryKey(),
  studentId: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  shareCode: text("share_code").notNull(),
  assignmentIds: jsonb("assignment_ids").$type<string[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("wrong_book_rounds_share_code_unique").on(table.shareCode), index("wrong_book_rounds_student_idx").on(table.studentId, table.createdAt)]);

export const wrongBookAttempts = pgTable("wrong_book_attempts", {
  id: uuid("id").defaultRandom().primaryKey(),
  roundId: uuid("round_id").notNull().references(() => wrongBookRounds.id, { onDelete: "cascade" }),
  assignmentId: uuid("assignment_id").notNull().references(() => practiceAssignments.id, { onDelete: "cascade" }),
  studentId: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  state: submissionState("state").notNull().default("ai_review"),
  aiCorrectness: integer("ai_correctness"),
  aiAnalysis: text("ai_analysis"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("wrong_book_attempt_round_assignment_unique").on(table.roundId, table.assignmentId), index("wrong_book_attempt_student_idx").on(table.studentId, table.submittedAt)]);

export const submissionComments = pgTable("submission_comments", {
  id: uuid("id").defaultRandom().primaryKey(),
  submissionId: uuid("submission_id").notNull().references(() => submissions.id),
  authorId: uuid("author_id").notNull().references(() => users.id),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("submission_comments_submission_idx").on(table.submissionId, table.createdAt)]);

export const studentNotifications = pgTable("student_notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  studentId: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  submissionId: uuid("submission_id").notNull().references(() => submissions.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp("read_at", { withTimezone: true }),
}, (table) => [index("student_notifications_student_idx").on(table.studentId, table.createdAt)]);

export const studentFeedbackReports = pgTable("student_feedback_reports", {
  id: uuid("id").defaultRandom().primaryKey(),
  teacherId: uuid("teacher_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  studentId: uuid("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  classroomId: uuid("classroom_id").notNull().references(() => classrooms.id, { onDelete: "cascade" }),
  shareCode: text("share_code").notNull(),
  periodDays: integer("period_days").notNull(),
  periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
  periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
  reportData: jsonb("report_data").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("feedback_reports_share_code_unique").on(table.shareCode), index("feedback_reports_teacher_student_idx").on(table.teacherId, table.studentId, table.createdAt)]);

export const exams = pgTable("exams", {
  id: uuid("id").defaultRandom().primaryKey(),
  teacherId: uuid("teacher_id").notNull().references(() => users.id),
  classroomId: uuid("classroom_id").notNull().references(() => classrooms.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  shareCode: text("share_code").notNull(),
  parentShareCode: text("parent_share_code").notNull(),
  state: examState("state").notNull().default("draft"),
  durationMinutes: integer("duration_minutes").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  solutionsReleaseAt: timestamp("solutions_release_at", { withTimezone: true }),
  questionsSnapshot: jsonb("questions_snapshot").$type<Array<Record<string, unknown>>>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("exams_share_code_unique").on(table.shareCode), uniqueIndex("exams_parent_share_code_unique").on(table.parentShareCode), index("exams_teacher_idx").on(table.teacherId), index("exams_classroom_idx").on(table.classroomId)]);

export const examAttempts = pgTable("exam_attempts", {
  id: uuid("id").defaultRandom().primaryKey(),
  examId: uuid("exam_id").notNull().references(() => exams.id),
  studentId: uuid("student_id").notNull().references(() => users.id),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  answers: jsonb("answers").$type<Record<string, unknown>>().notNull().default({}),
  score: integer("score"),
  aiSummary: text("ai_summary"),
  teacherScore: integer("teacher_score"),
  teacherFeedback: text("teacher_feedback"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
}, (table) => [uniqueIndex("exam_attempt_student_unique").on(table.examId, table.studentId), index("exam_attempts_student_idx").on(table.studentId)]);

export const teacherModelConfigs = pgTable("teacher_model_configs", {
  id: uuid("id").defaultRandom().primaryKey(),
  teacherId: uuid("teacher_id").notNull().references(() => users.id),
  provider: text("provider").notNull(),
  baseUrl: text("base_url"),
  model: text("model").notNull(),
  encryptedApiKey: text("encrypted_api_key").notNull(),
  active: boolean("active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("teacher_model_unique").on(table.teacherId, table.provider)]);

export const auditEvents = pgTable("audit_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorId: uuid("actor_id").references(() => users.id),
  subjectId: uuid("subject_id").references(() => users.id),
  action: text("action").notNull(),
  detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("audit_events_actor_idx").on(table.actorId, table.createdAt)]);

export const loginAttempts = pgTable("login_attempts", {
  keyHash: text("key_hash").primaryKey(),
  failures: integer("failures").notNull().default(0),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
  blockedUntil: timestamp("blocked_until", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const knowledgeFolders = pgTable("knowledge_folders", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("knowledge_folders_created_by_idx").on(table.createdBy)]);

export const knowledgeDocuments = pgTable("knowledge_documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  folderId: uuid("folder_id").notNull().references(() => knowledgeFolders.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  fileName: text("file_name").notNull(),
  contentHtml: text("content_html").notNull(),
  sourcePrompt: text("source_prompt").notNull(),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("knowledge_documents_folder_idx").on(table.folderId), index("knowledge_documents_created_by_idx").on(table.createdBy)]);
