import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { teacherModelConfigs } from "@/lib/db/schema";
import { encryptSecret } from "@/lib/security/secret";
import { isAllowedProviderUrl } from "@/lib/security/provider-url";

const configSchema = z.object({ provider: z.enum(["deepseek", "openai", "custom"]), model: z.string().trim().min(1).max(120), apiKey: z.string().trim().min(1).max(500), baseUrl: z.string().url().max(500).optional() });

export async function GET() {
  const admin = await getSession();
  if (!admin) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (admin.role !== "admin") return NextResponse.json({ error: "只有管理员可以管理平台模型配置。" }, { status: 403 });
  try {
    const configs = await requireDatabase().select({ provider: teacherModelConfigs.provider, model: teacherModelConfigs.model, baseUrl: teacherModelConfigs.baseUrl, active: teacherModelConfigs.active })
      .from(teacherModelConfigs).where(eq(teacherModelConfigs.teacherId, admin.id)).orderBy(desc(teacherModelConfigs.updatedAt));
    return NextResponse.json({ configs });
  } catch (error) {
    console.error("Could not read platform model configuration", error);
    return NextResponse.json({ error: "暂时无法读取平台模型配置。" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const admin = await getSession();
  if (!admin) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (admin.role !== "admin") return NextResponse.json({ error: "只有管理员可以管理平台模型配置。" }, { status: 403 });
  const parsed = configSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "模型、服务商或 API 密钥格式不正确。" }, { status: 400 });
  if (parsed.data.provider === "custom" && !parsed.data.baseUrl) return NextResponse.json({ error: "自定义服务商需要填写兼容 OpenAI 的接口地址。" }, { status: 400 });
  if (parsed.data.provider === "custom" && !isAllowedProviderUrl(parsed.data.baseUrl!)) return NextResponse.json({ error: "该地址需要使用 HTTPS，且域名必须由平台配置为允许的模型服务。" }, { status: 400 });
  try {
    const encryptedApiKey = encryptSecret(parsed.data.apiKey);
    const values = { teacherId: admin.id, provider: parsed.data.provider, model: parsed.data.model, baseUrl: parsed.data.provider === "custom" ? parsed.data.baseUrl : parsed.data.provider === "deepseek" ? "https://api.deepseek.com" : "https://api.openai.com/v1", encryptedApiKey, active: true, updatedAt: new Date() };
    await requireDatabase().insert(teacherModelConfigs).values(values).onConflictDoUpdate({
      target: [teacherModelConfigs.teacherId, teacherModelConfigs.provider],
      set: { model: values.model, baseUrl: values.baseUrl, encryptedApiKey, active: true, updatedAt: values.updatedAt },
    });
    return NextResponse.json({ saved: true, provider: values.provider, model: values.model });
  } catch (error) {
    console.error("Could not save platform model configuration", error);
    return NextResponse.json({ error: "保存平台模型配置失败，请检查服务器加密密钥。" }, { status: 503 });
  }
}
