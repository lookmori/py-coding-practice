import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { studentFeedbackReports } from "@/lib/db/schema";

export async function DELETE(_request: Request, context: { params: Promise<{ reportId: string }> }) {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以撤销分享。" }, { status: 403 });
  const { reportId } = await context.params;
  if (!/^[0-9a-f-]{36}$/.test(reportId)) return NextResponse.json({ error: "报告编号无效。" }, { status: 400 });
  try {
    const db = requireDatabase();
    const deleted = await db.delete(studentFeedbackReports).where(and(eq(studentFeedbackReports.id, reportId), eq(studentFeedbackReports.teacherId, teacher.id))).returning({ id: studentFeedbackReports.id });
    if (!deleted.length) return NextResponse.json({ error: "报告不存在或你没有权限。" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Could not delete student feedback report", error);
    return NextResponse.json({ error: "撤销分享失败。" }, { status: 503 });
  }
}
