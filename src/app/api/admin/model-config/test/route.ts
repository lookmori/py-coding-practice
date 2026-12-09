import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { requestTeacherModel } from "@/lib/ai/provider";
import { requireDatabase } from "@/lib/db";
import { teacherModelConfigs } from "@/lib/db/schema";

export async function POST() {
  const admin = await getSession();
  if (!admin) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (admin.role !== "admin") return NextResponse.json({ error: "只有管理员可以测试平台模型配置。" }, { status: 403 });
  try {
    const [config] = await requireDatabase().select({ provider: teacherModelConfigs.provider, model: teacherModelConfigs.model }).from(teacherModelConfigs)
      .where(and(eq(teacherModelConfigs.teacherId, admin.id), eq(teacherModelConfigs.active, true))).orderBy(desc(teacherModelConfigs.updatedAt)).limit(1);
    if (!config) return NextResponse.json({ error: "请先保存平台模型配置。" }, { status: 422 });
    const startedAt = Date.now();
    const content = await requestTeacherModel(admin.id, [
      { role: "system", content: "你正在执行模型连通性测试。只返回 JSON：{\"ok\":true}。" },
      { role: "user", content: "请返回约定的连通性 JSON。" },
    ], 100);
    const result = JSON.parse(content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")) as { ok?: unknown };
    if (result.ok !== true) return NextResponse.json({ error: "模型已响应，但没有通过连通性格式校验。" }, { status: 502 });
    return NextResponse.json({ ok: true, provider: config.provider, model: config.model, elapsedMs: Date.now() - startedAt });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "未知错误";
    const message = detail === "MODEL_URL_NOT_ALLOWED" ? "模型服务地址不在允许列表中。"
      : detail.startsWith("MODEL_HTTP_") ? `模型服务返回错误（${detail.replace("MODEL_HTTP_", "HTTP ")}）。请检查 API Key、模型名及账户额度。`
      : detail.includes("timed out") || detail.includes("Timeout") ? "模型请求超时，请检查网络或稍后重试。"
      : "无法连接模型服务，请检查网络与模型配置。";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
