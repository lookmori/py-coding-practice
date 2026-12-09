ALTER TABLE "exams" ADD COLUMN "parent_share_code" text NOT NULL;--> statement-breakpoint
ALTER TABLE "exercises" ADD COLUMN "question_type" text DEFAULT 'code' NOT NULL;--> statement-breakpoint
ALTER TABLE "exercises" ADD COLUMN "explanation" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "exams_parent_share_code_unique" ON "exams" USING btree ("parent_share_code");