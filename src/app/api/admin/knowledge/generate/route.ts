import { NextResponse } from "next/server";
import { z } from "zod";
import { requestTeacherModel } from "@/lib/ai/provider";
import { getSession } from "@/lib/auth/session";
import { sanitizeKnowledgeMarkup } from "@/lib/knowledge/html";

const schema = z.object({ modelOwnerId: z.string().uuid(), prompt: z.string().trim().min(10).max(8_000) });
const outputSchema = z.object({ title: z.string().trim().min(1).max(160), summary: z.string().trim().min(1).max(500), sections: z.array(z.object({ title: z.string().trim().min(1).max(160), body: z.string().min(1).max(12_000) })).min(2).max(12) });

function parseOutput(value: string) {
  const cleaned = value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("MODEL_RESPONSE_INVALID");
  const output = outputSchema.parse(JSON.parse(cleaned.slice(start, end + 1)) as unknown);
  return { ...output, sections: output.sections.map((section) => ({ ...section, body: sanitizeKnowledgeMarkup(section.body) })) };
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: "只有管理员可以生成知识点文件。" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "请选择可用模型，并填写至少 10 个字符的生成要求。" }, { status: 400 });
  try {
    const response = await requestTeacherModel(parsed.data.modelOwnerId, [
      { role: "system", content: `你是面向中小学生的知识总结作者。根据管理员的提示词生成准确、循序渐进、适合阅读的学习笔记。输出简体中文。正文以有语义的 HTML 片段组织，使用 p、h3、h4、strong、em、ul、ol、li、blockquote、pre、code、table、thead、tbody、tr、th、td、hr 等标签；不要输出 script、style、iframe、图片、表单或内联事件。知识点章节要完整、示例清晰、语言适龄，重点概念用 strong 突出。至少包含 2 个章节。只输出 JSON：{title,summary,sections:[{title,body}]}，不要 Markdown 代码围栏。` },
      { role: "user", content: parsed.data.prompt },
    ], 7_000);
    const preview = parseOutput(response);
    return NextResponse.json({ preview, sourcePrompt: parsed.data.prompt }, { status: 200 });
  } catch (error) {
    console.error("AI knowledge generation failed", error);
    if (error instanceof Error && error.message === "NO_MODEL_CONFIGURED") return NextResponse.json({ error: "所选老师没有已启用的大模型配置。" }, { status: 422 });
    if (error instanceof Error && error.message.startsWith("MODEL_HTTP_")) return NextResponse.json({ error: `模型服务返回错误（HTTP ${error.message.slice("MODEL_HTTP_".length)}），请检查模型额度后重试。` }, { status: 502 });
    if (error instanceof Error && error.name === "ZodError") return NextResponse.json({ error: "模型生成内容格式不完整，请调整提示词后重试。" }, { status: 502 });
    return NextResponse.json({ error: "生成知识点文件失败，请检查模型配置后重试。" }, { status: 503 });
  }
}
