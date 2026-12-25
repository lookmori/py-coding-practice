import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { wrongBookRounds } from "@/lib/db/schema";
import { getWrongBookQuestions } from "@/lib/wrong-book";

async function student() {
  const user = await getSession();
  if (!user || user.role !== "student") return null;
  return user;
}

export async function GET() {
  const user = await student();
  if (!user) return NextResponse.json({ error: "请使用学生账号登录。" }, { status: 401 });
  try {
    const db = requireDatabase();
    const [questions, rounds] = await Promise.all([
      getWrongBookQuestions(user.id),
      db.select({ shareCode: wrongBookRounds.shareCode, count: wrongBookRounds.assignmentIds, createdAt: wrongBookRounds.createdAt })
        .from(wrongBookRounds).where(eq(wrongBookRounds.studentId, user.id)).orderBy(desc(wrongBookRounds.createdAt)).limit(10),
    ]);
    return NextResponse.json({ count: questions.length, rounds: rounds.map((round) => ({ shareCode: round.shareCode, count: round.count.length, createdAt: round.createdAt })) });
  } catch (error) {
    console.error("Could not load wrong book", error);
    return NextResponse.json({ error: "暂时无法读取错题本。" }, { status: 503 });
  }
}

export async function POST() {
  const user = await student();
  if (!user) return NextResponse.json({ error: "请使用学生账号登录。" }, { status: 401 });
  try {
    const questions = await getWrongBookQuestions(user.id);
    if (!questions.length) return NextResponse.json({ error: "目前没有低于 60 分的练习题。" }, { status: 400 });
    const db = requireDatabase();
    const shareCode = crypto.randomUUID().replaceAll("-", "").slice(0, 20);
    await db.insert(wrongBookRounds).values({ studentId: user.id, shareCode, assignmentIds: questions.map((item) => item.assignmentId) });
    return NextResponse.json({ shareCode, count: questions.length, url: `/student/wrong-book/${shareCode}` }, { status: 201 });
  } catch (error) {
    console.error("Could not create wrong book round", error);
    return NextResponse.json({ error: "生成错题链接失败，请稍后重试。" }, { status: 503 });
  }
}
