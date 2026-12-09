ALTER TABLE "exercises" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
WITH "exercise_batches" AS (
	SELECT "teacher_id", "skill_id", "created_at", gen_random_uuid() AS "batch_id"
	FROM "exercises"
	GROUP BY "teacher_id", "skill_id", "created_at"
)
UPDATE "exercises" AS exercise
SET "batch_id" = batch."batch_id"
FROM "exercise_batches" AS batch
WHERE exercise."teacher_id" = batch."teacher_id"
	AND exercise."skill_id" IS NOT DISTINCT FROM batch."skill_id"
	AND exercise."created_at" = batch."created_at";--> statement-breakpoint
ALTER TABLE "exercises" ALTER COLUMN "batch_id" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "exercises_batch_idx" ON "exercises" USING btree ("teacher_id","batch_id");
