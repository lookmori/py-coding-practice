import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getEffectiveModelConfig, requestTeacherModel } from "@/lib/ai/provider";

export async function POST() {
  const teacher = await getSession();
  if (!teacher) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (teacher.role !== "teacher") return NextResponse.json({ error: "只有老师可以测试模型配置。" }, { status: 403 });
  try {
    const effective = await getEffectiveModelConfig(teacher.id);
    if (effective?.source === "expired") return NextResponse.json({ error: "管理员模型试用期已到期，请配置自己的 API Key。" }, { status: 403 });
    const config = effective?.config;
    if (!config) return NextResponse.json({ error: "当前老师还没有可用的模型配置。" }, { status: 422 });
    const startedAt = Date.now();
    const content = await requestTeacherModel(teacher.id, [
      { role: "system", content: "你正在执行模型连通性测试。只返回 JSON：{\"ok\":true,\"message\":\"模型可用\"}。" },
      { role: "user", content: "请返回约定的连通性 JSON。" },
    ], 100);
    const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const result = JSON.parse(cleaned) as { ok?: unknown };
    if (result.ok !== true) return NextResponse.json({ error: "模型已响应，但没有通过连通性格式校验。" }, { status: 502 });
    return NextResponse.json({ ok: true, provider: config.provider, model: config.model, elapsedMs: Date.now() - startedAt });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "未知错误";
    console.error("Teacher model connectivity check failed", detail);
    const message = detail === "ADMIN_MODEL_FALLBACK_EXPIRED" ? "管理员模型试用期已到期，请配置自己的 API Key。"
      : detail === "NO_MODEL_CONFIGURED" ? "当前老师还没有已启用的模型配置。"
      : detail === "MODEL_URL_NOT_ALLOWED" ? "模型服务地址不在允许列表中。"
      : detail.startsWith("MODEL_HTTP_") ? `模型服务返回错误（${detail.replace("MODEL_HTTP_", "HTTP ")}）。请检查 API Key、模型名及账户额度。`
      : detail.includes("timed out") || detail.includes("Timeout") ? "模型请求超时，请检查网络或稍后重试。"
      : "无法连接模型服务，请检查网络与模型配置。";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
