import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { requireDatabase } from "@/lib/db";
import { teacherModelConfigs, users } from "@/lib/db/schema";
import { decryptSecret } from "@/lib/security/secret";
import { isAllowedProviderUrl } from "@/lib/security/provider-url";

const ADMIN_FALLBACK_DURATION_MS = 3 * 24 * 60 * 60 * 1000;

export async function getEffectiveModelConfig(userId: string, activateFallback = false) {
  const db = requireDatabase();
  const [personal] = await db.select().from(teacherModelConfigs).where(and(
    eq(teacherModelConfigs.teacherId, userId),
    eq(teacherModelConfigs.active, true),
  )).orderBy(desc(teacherModelConfigs.updatedAt)).limit(1);
  if (personal) return { config: personal, source: "personal" as const, fallbackStartedAt: null, fallbackExpiresAt: null };

  const [teacher] = await db.select({ role: users.role, fallbackStartedAt: users.modelFallbackStartedAt }).from(users).where(eq(users.id, userId)).limit(1);
  if (!teacher || teacher.role !== "teacher") return null;

  const [platform] = await db.select({ config: teacherModelConfigs }).from(teacherModelConfigs)
    .innerJoin(users, eq(users.id, teacherModelConfigs.teacherId))
    .where(and(eq(users.role, "admin"), eq(users.active, true), eq(teacherModelConfigs.active, true)))
    .orderBy(asc(users.createdAt), desc(teacherModelConfigs.updatedAt)).limit(1);
  if (!platform) return null;

  let fallbackStartedAt = teacher.fallbackStartedAt;
  if (!fallbackStartedAt && activateFallback) {
    const now = new Date();
    const [initialized] = await db.update(users).set({ modelFallbackStartedAt: now }).where(and(eq(users.id, userId), isNull(users.modelFallbackStartedAt))).returning({ fallbackStartedAt: users.modelFallbackStartedAt });
    fallbackStartedAt = initialized?.fallbackStartedAt ?? (await db.select({ fallbackStartedAt: users.modelFallbackStartedAt }).from(users).where(eq(users.id, userId)).limit(1))[0]?.fallbackStartedAt ?? now;
  }
  const fallbackExpiresAt = fallbackStartedAt ? new Date(fallbackStartedAt.getTime() + ADMIN_FALLBACK_DURATION_MS) : null;
  if (fallbackExpiresAt && Date.now() >= fallbackExpiresAt.getTime()) return { config: null, source: "expired" as const, fallbackStartedAt, fallbackExpiresAt };
  return { config: platform.config, source: "admin" as const, fallbackStartedAt, fallbackExpiresAt };
}

export async function requestTeacherModel(teacherId: string, messages: Array<{ role: "system" | "user"; content: string }>, maxTokens = 4_000) {
  const effective = await getEffectiveModelConfig(teacherId, true);
  const model = effective?.config;
  if (effective?.source === "expired") throw new Error("ADMIN_MODEL_FALLBACK_EXPIRED");
  if (!model) throw new Error("NO_MODEL_CONFIGURED");
  const base = model.baseUrl ?? (model.provider === "deepseek" ? "https://api.deepseek.com" : "https://api.openai.com/v1");
  if (!isAllowedProviderUrl(base)) throw new Error("MODEL_URL_NOT_ALLOWED");
  const response = await fetch(`${base.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
    headers: { authorization: `Bearer ${decryptSecret(model.encryptedApiKey)}`, "content-type": "application/json" },
    body: JSON.stringify({ model: model.model, temperature: 0.2, max_tokens: maxTokens, response_format: { type: "json_object" }, messages }),
  });
  if (!response.ok) throw new Error(`MODEL_HTTP_${response.status}`);
  const body = await response.json() as { choices?: Array<{ finish_reason?: string; message?: { content?: string } }> };
  if (body.choices?.[0]?.finish_reason === "length") throw new Error("MODEL_OUTPUT_TRUNCATED");
  const content = body.choices?.[0]?.message?.content;
  if (!content || content.length > 50_000) throw new Error("MODEL_RESPONSE_INVALID");
  return content;
}
