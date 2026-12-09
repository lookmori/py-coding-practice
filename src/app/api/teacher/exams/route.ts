import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classrooms, exams, exercises } from "@/lib/db/schema";

const schema = z.object({
  classroomId: z.string().uuid(),
  title: z.string().trim().min(1).max(180),
  description: z.string().trim().max(4_000).default(""),
  durationMinutes: z.number().int().min(1).max(300),
  exerciseIds: z.array(z.string().uuid()).min(1).max(100),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime(),
  solutionsReleaseAt: z.string().datetime().optional(),
});

export async function GET() {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以管理考试。" }, { status: 403 });
  try {
    const rows = await requireDatabase().select({ id: exams.id, title: exams.title, description: exams.description, shareCode: exams.shareCode, parentShareCode: exams.parentShareCode, state: exams.state, durationMinutes: exams.durationMinutes, startsAt: exams.startsAt, endsAt: exams.endsAt, createdAt: exams.createdAt })
      .from(exams).where(and(eq(exams.teacherId, teacher.id), ne(exams.state, "archived"))).orderBy(desc(exams.createdAt));
    return NextResponse.json({ exams: rows });
  } catch (error) {
    console.error("Could not load teacher exams", error);
    return NextResponse.json({ error: "暂时无法读取考试。" }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以删除考试。" }, { status: 403 });
  const parsed = z.object({ id: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "考试信息无效。" }, { status: 400 });
  try {
    const [archived] = await requireDatabase().update(exams).set({ state: "archived" })
      .where(and(eq(exams.id, parsed.data.id), eq(exams.teacherId, teacher.id), ne(exams.state, "archived")))
      .returning({ id: exams.id });
    if (!archived) return NextResponse.json({ error: "考试不存在或已删除。" }, { status: 404 });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Could not archive teacher exam", error);
    return NextResponse.json({ error: "删除考试失败。" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以创建考试。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请检查考试标题、时长、班级和题目。" }, { status: 400 });
  const startsAt = parsed.data.startsAt ? new Date(parsed.data.startsAt) : null;
  const endsAt = new Date(parsed.data.endsAt);
  const solutionsReleaseAt = parsed.data.solutionsReleaseAt ? new Date(parsed.data.solutionsReleaseAt) : null;
  if (startsAt && endsAt && startsAt >= endsAt) return NextResponse.json({ error: "考试结束时间必须晚于开始时间。" }, { status: 400 });
  if (endsAt <= new Date()) return NextResponse.json({ error: "考试结束时间必须在未来。" }, { status: 400 });
  if (solutionsReleaseAt && endsAt && solutionsReleaseAt < endsAt) return NextResponse.json({ error: "答案解析不能早于考试结束时间开放。" }, { status: 400 });
  try {
    const db = requireDatabase();
    const [classroom] = await db.select({ id: classrooms.id }).from(classrooms).where(and(eq(classrooms.id, parsed.data.classroomId), eq(classrooms.teacherId, teacher.id), eq(classrooms.archived, false))).limit(1);
    if (!classroom) return NextResponse.json({ error: "找不到班级或没有管理权限。" }, { status: 404 });
    const uniqueExerciseIds = [...new Set(parsed.data.exerciseIds)];
    const selected = await db.select().from(exercises).where(and(eq(exercises.teacherId, teacher.id), ne(exercises.status, "archived"), inArray(exercises.id, uniqueExerciseIds)));
    if (selected.length !== uniqueExerciseIds.length) return NextResponse.json({ error: "考试中的题目必须属于你的有效练习题。" }, { status: 400 });
    const questionsSnapshot = selected.map((exercise) => ({
      exerciseId: exercise.id,
      title: exercise.title,
      type: exercise.questionType,
      statement: exercise.statement,
      prompt: exercise.prompt,
      difficulty: exercise.difficulty,
      starterCode: exercise.starterCode,
      tests: exercise.tests,
      rubric: exercise.rubric,
      explanation: exercise.explanation,
    }));
    const now = new Date();
    const [exam] = await db.insert(exams).values({
      teacherId: teacher.id,
      classroomId: classroom.id,
      title: parsed.data.title,
      description: parsed.data.description,
      shareCode: randomBytes(15).toString("base64url"),
      parentShareCode: randomBytes(24).toString("base64url"),
      state: startsAt && startsAt > now ? "scheduled" : "open",
      durationMinutes: parsed.data.durationMinutes,
      startsAt,
      endsAt,
      solutionsReleaseAt,
      questionsSnapshot,
    }).returning({ id: exams.id, title: exams.title, shareCode: exams.shareCode, parentShareCode: exams.parentShareCode, state: exams.state, durationMinutes: exams.durationMinutes, startsAt: exams.startsAt, endsAt: exams.endsAt });
    return NextResponse.json({ exam, sharePath: `/exam/${exam.shareCode}`, parentSharePath: `/parent/exams/${exam.parentShareCode}` }, { status: 201 });
  } catch (error) {
    console.error("Could not create exam", error);
    const detail = error instanceof Error ? error.message : "未知错误";
    return NextResponse.json({ error: process.env.NODE_ENV === "development" ? `创建考试失败：${detail}` : "创建考试失败。" }, { status: 503 });
  }
}
