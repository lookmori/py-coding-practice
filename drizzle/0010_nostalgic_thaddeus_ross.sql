CREATE TABLE "wrong_book_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"round_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"code" text NOT NULL,
	"state" "submission_state" DEFAULT 'ai_review' NOT NULL,
	"ai_correctness" integer,
	"ai_analysis" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wrong_book_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"share_code" text NOT NULL,
	"assignment_ids" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wrong_book_attempts" ADD CONSTRAINT "wrong_book_attempts_round_id_wrong_book_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."wrong_book_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wrong_book_attempts" ADD CONSTRAINT "wrong_book_attempts_assignment_id_practice_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."practice_assignments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wrong_book_attempts" ADD CONSTRAINT "wrong_book_attempts_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wrong_book_rounds" ADD CONSTRAINT "wrong_book_rounds_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "wrong_book_attempt_round_assignment_unique" ON "wrong_book_attempts" USING btree ("round_id","assignment_id");--> statement-breakpoint
CREATE INDEX "wrong_book_attempt_student_idx" ON "wrong_book_attempts" USING btree ("student_id","submitted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "wrong_book_rounds_share_code_unique" ON "wrong_book_rounds" USING btree ("share_code");--> statement-breakpoint
CREATE INDEX "wrong_book_rounds_student_idx" ON "wrong_book_rounds" USING btree ("student_id","created_at");