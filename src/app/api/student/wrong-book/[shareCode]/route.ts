import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getStudentWrongBookRound } from "@/lib/wrong-book";

export async function GET(_request: Request, context: { params: Promise<{ shareCode: string }> }) {
  const user = await getSession();
  if (!user || user.role !== "student") return NextResponse.json({ error: "请使用学生账号登录。" }, { status: 401 });
  try {
    const { shareCode } = await context.params;
    const round = await getStudentWrongBookRound(user.id, shareCode);
    if (!round) return NextResponse.json({ error: "找不到这份错题本。" }, { status: 404 });
    return NextResponse.json({ round });
  } catch (error) {
    console.error("Could not load wrong book round", error);
    return NextResponse.json({ error: "暂时无法读取错题本。" }, { status: 503 });
  }
}
