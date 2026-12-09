import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { requestTeacherModel } from "@/lib/ai/provider";
import { requireDatabase } from "@/lib/db";
import { exercises, skills } from "@/lib/db/schema";

const requestSchema = z.object({ skillId: z.string().uuid(), prompt: z.string().trim().min(1).max(8_000) });
const difficulty = z.enum(["基础", "进阶", "挑战"]);
const rubricSchema = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const text = value.trim();
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {
    // Some compatible models serialize a plain rubric as a string instead of an object.
  }
  return text ? { criteria: text.slice(0, 8_000) } : {};
}, z.record(z.string(), z.unknown()).default({}));
const extractionSchema = z.object({
  quantity: z.number().int().min(1).max(30).optional(),
  difficultyPlan: z.array(difficulty).min(1).max(30).optional(),
  contentScope: z.string().trim().min(1).max(500).optional(),
  nonCodeRequested: z.boolean().optional(),
});
const questionSchema = z.object({
  type: z.string(),
  title: z.string().min(1).max(180),
  statement: z.string().min(1).max(8_000),
  prompt: z.string().max(2_000).default(""),
  difficulty,
  starterCode: z.string().max(10_000).default(""),
  tests: z.array(z.object({ input: z.string().max(2_000), expected: z.string().max(2_000), visible: z.boolean() })).max(30).default([]),
  rubric: rubricSchema,
  explanation: z.string().max(8_000).default(""),
});
const generationSchema = z.object({ questions: z.array(questionSchema).max(30) });

function parseJson<T>(value: string, schema: z.ZodType<T>): T {
  const cleaned = value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{"); const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Model response did not contain JSON.");
  return schema.parse(JSON.parse(cleaned.slice(start, end + 1)) as unknown);
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "teacher") return NextResponse.json({ error: "只有老师可以生成练习。" }, { status: 403 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请选择 Skill 并填写题目要求。" }, { status: 400 });

  try {
    const db = requireDatabase();
    const [skill] = await db.select().from(skills).where(and(eq(skills.id, parsed.data.skillId), eq(skills.teacherId, user.id), eq(skills.archived, false))).limit(1);
    if (!skill) return NextResponse.json({ error: "找不到这个 Skill，或你没有访问权限。" }, { status: 404 });

    // First understand the teacher's natural-language request. Do not treat labels or keywords as required syntax.
    const extractionResponse = await requestTeacherModel(user.id, [
      { role: "system", content: `你是教学需求理解器。只分析老师本次输入的 teacherRequest，先从自然语言语义中提取数量、难度和内容范围；不要要求老师必须使用固定词、字段名或句式。比如“来一组代码练习，25道”“从容易逐步加难”“围绕循环、条件判断和变量”都要按实际含义理解。Skill 不得用来补齐本次请求遗漏的要求。
本系统只生成 Python 编程题，老师无需指定题型。如果老师明确要求选择题、填空题、简答题或混合非编程题型，设置 nonCodeRequested 为 true；表达“不要选择题”等排除要求时不要设置为 true。难度可映射为 基础、进阶、挑战；理解“由易到难/循序渐进”等为难度递进计划，并按题数平滑分布等级；只要求单一难度时，每项使用该级别。difficultyPlan 必须和 quantity 等长。
只有在语义上确实无法确定数量、难度或内容范围时，才省略对应字段。数量超出系统可生成的 1 到 30 道时省略 quantity。不要因为没有出现某个固定词就判为缺少。只返回 JSON，可包含 quantity?: number, difficultyPlan?: string[], contentScope?: string, nonCodeRequested?: boolean。` },
      { role: "user", content: JSON.stringify({ teacherRequest: parsed.data.prompt }) },
    ], 1_500);
    const extracted = parseJson(extractionResponse, extractionSchema);
    if (extracted.nonCodeRequested) return NextResponse.json({ error: "目前只支持生成 Python 编程题，请调整题目要求。" }, { status: 422 });
    // Validate the extracted meaning rather than trusting a possibly inconsistent missing-label list.
    const missing = new Set<"数量" | "难度" | "内容范围">();
    if (!extracted.quantity) missing.add("数量");
    if (!extracted.difficultyPlan?.length) missing.add("难度");
    if (!extracted.contentScope?.trim()) missing.add("内容范围");
    if (extracted.quantity && extracted.difficultyPlan && extracted.difficultyPlan.length !== extracted.quantity) missing.add("难度");

    if (missing.size) {
      const orderedMissing = (["数量", "难度", "内容范围"] as const).filter((item) => missing.has(item));
      return NextResponse.json({ needsClarification: true, missing: orderedMissing, message: `这次提示词还需要明确：${orderedMissing.join("、")}` }, { status: 422 });
    }

    const specification = {
      quantity: extracted.quantity!,
      difficultyPlan: extracted.difficultyPlan!,
      contentScope: extracted.contentScope!,
    };
    const questionPlan = specification.difficultyPlan.map((level, index) => ({ number: index + 1, type: "code" as const, difficulty: level }));
    const systemPrompt = "你帮助老师生成高质量 Python 编程题。请求规格已由独立步骤从老师原话中提取。questionPlan 是逐题的权威规格，questions 第 N 项必须严格对应 questionPlan 第 N 项的 difficulty，题数和顺序必须完全相同；所有题目的 type 必须是 code，不能生成选择题、填空题或简答题。内容要覆盖指定范围，并按老师原始要求设计。每题要有清晰题意和可验证测试；starterCode 必须为空字符串，绝不能把参考答案或解题代码放入 starterCode；评分标准写进 rubric；explanation 先简短说明思路，再给出可运行的 Python 参考代码，代码放在 explanation 字符串内的 ```python 换行代码块中，保留缩进，不要把伪代码冒充可运行代码。参考代码不得放入 starterCode。题目有教学价值、无歧义。只返回 JSON：{questions:[{type,title,statement,prompt,difficulty,starterCode,tests:[{input,expected,visible}],rubric,explanation}]}，不要 Markdown。";
    const generationRequest = { teacherRequest: parsed.data.prompt, specification, questionPlan, teacherSkill: skill.prompt, skillVersion: skill.version };
    let result: z.infer<typeof generationSchema> | undefined;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const repairInstruction = attempt === 0 ? "" : "上次结果没有严格匹配逐题规格。请重新生成整套题，不要解释原因。再次逐项核对数量、顺序，且每题 type 必须为 code。";
      const generationResponse = await requestTeacherModel(user.id, [
        { role: "system", content: `${systemPrompt} ${repairInstruction}` },
        { role: "user", content: JSON.stringify(generationRequest) },
      ], 8_000);
      let candidate: z.infer<typeof generationSchema>;
      try {
        candidate = parseJson(generationResponse, generationSchema);
      } catch (error) {
        if (attempt === 0) continue;
        throw error;
      }
      const countMatches = candidate.questions.length === specification.quantity;
      if (countMatches && candidate.questions.every((question) => question.type === "code")) {
        // Keep teacher-requested difficulty progression authoritative if the model labels it inconsistently.
        result = { questions: candidate.questions.map((question, index) => ({ ...question, type: "code", difficulty: specification.difficultyPlan[index] })) };
        break;
      }
    }
    if (!result) throw new Error("Generated content did not match the semantically extracted question plan.");
    const batchId = randomUUID();
    const rows = await db.insert(exercises).values(result.questions.map((question) => ({
      teacherId: user.id,
      batchId,
      batchTitle: specification.contentScope.replace(/\s+/g, " ").trim().slice(0, 50),
      skillId: skill.id,
      skillVersion: skill.version,
      title: question.title,
      questionType: "code",
      prompt: question.prompt,
      statement: question.statement,
      explanation: question.explanation,
      difficulty: question.difficulty,
      starterCode: "",
      tests: question.tests,
      rubric: question.rubric,
      status: "published" as const,
    }))).returning({ id: exercises.id, title: exercises.title, questionType: exercises.questionType, difficulty: exercises.difficulty, status: exercises.status });
    return NextResponse.json({ needsClarification: false, batchId, generated: rows.length, exercises: rows }, { status: 201 });
  } catch (error) {
    console.error("AI exercise generation failed", error);
    if (error instanceof Error && error.message === "ADMIN_MODEL_FALLBACK_EXPIRED") return NextResponse.json({ error: "管理员提供的临时模型已到期。请在模型设置中配置并测试你自己的 API Key 后继续。" }, { status: 403 });
    if (error instanceof Error && error.message === "NO_MODEL_CONFIGURED") return NextResponse.json({ error: "请先在设置中配置并测试一个大模型。" }, { status: 422 });
    if (error instanceof Error && error.message.startsWith("MODEL_HTTP_")) return NextResponse.json({ error: `模型服务返回错误（HTTP ${error.message.slice("MODEL_HTTP_".length)}），请检查模型额度后重试。` }, { status: 502 });
    if (error instanceof Error && error.name === "ZodError") return NextResponse.json({ error: "模型返回的题目格式不完整，请减少题量或稍后重试。" }, { status: 502 });
    if (error instanceof Error && error.message.includes("did not match the semantically extracted")) return NextResponse.json({ error: "模型生成结果与题目数量要求不一致，请重试。" }, { status: 502 });
    return NextResponse.json({ error: "生成练习失败，请检查模型配置后重试。" }, { status: 503 });
  }
}
