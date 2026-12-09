import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { runIsolatedPython } from "@/lib/runner";

const schema = z.object({ code: z.string().min(1).max(100_000) });

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以预览运行代码。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "代码内容无效。" }, { status: 400 });
  try {
    const execution = await runIsolatedPython(parsed.data.code, []);
    if (!execution.configured) return NextResponse.json({ error: "安全运行环境尚未配置。代码没有在本机服务器执行。" }, { status: 503 });
    return NextResponse.json(execution.result);
  } catch (error) {
    console.error("Teacher preview run failed", error);
    return NextResponse.json({ error: "运行失败，请稍后重试。" }, { status: 503 });
  }
}
