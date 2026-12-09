import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, classrooms, exercises, practiceAssignments } from "@/lib/db/schema";
import { runIsolatedPython } from "@/lib/runner";

const schema = z.object({ assignmentId: z.string().uuid(), code: z.string().min(1).max(100_000) });

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "只有学生账号可以运行练习代码。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "代码或练习信息无效。" }, { status: 400 });
  try {
    const db = requireDatabase();
    const [assignment] = await db.select({ tests: exercises.tests }).from(practiceAssignments)
      .innerJoin(classrooms, eq(practiceAssignments.classroomId, classrooms.id))
      .innerJoin(classroomStudents, eq(classroomStudents.classroomId, classrooms.id))
      .innerJoin(exercises, eq(practiceAssignments.exerciseId, exercises.id))
      .where(and(eq(practiceAssignments.id, parsed.data.assignmentId), eq(classroomStudents.studentId, user.id), eq(classroomStudents.active, true))).limit(1);
    if (!assignment) return NextResponse.json({ error: "找不到这项练习，或你没有访问权限。" }, { status: 404 });
    const execution = await runIsolatedPython(parsed.data.code, assignment.tests);
    if (!execution.configured) return NextResponse.json({ error: "安全运行环境尚未配置。代码没有在本机服务器执行，请稍后再试。" }, { status: 503 });
    const visibleTests = assignment.tests.map((test, index) => ({ test, result: execution.result.results[index] })).filter(({ test }) => test.visible);
    return NextResponse.json({
      stdout: execution.result.stdout,
      stderr: execution.result.stderr,
      timedOut: execution.result.timedOut,
      visiblePassed: visibleTests.filter(({ result }) => result?.passed).length,
      visibleTotal: visibleTests.length,
      results: visibleTests.map(({ result }) => ({ passed: result?.passed ?? false, message: result?.message ?? "未返回测试结果。" })),
    });
  } catch (error) {
    console.error("Isolated Python run failed", error);
    return NextResponse.json({ error: "运行失败，请检查代码或稍后重试。" }, { status: 503 });
  }
}
