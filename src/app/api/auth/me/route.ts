import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  return NextResponse.json({ user });
}
