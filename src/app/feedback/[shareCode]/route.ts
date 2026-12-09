import { eq } from "drizzle-orm";
import { requireDatabase } from "@/lib/db";
import { studentFeedbackReports } from "@/lib/db/schema";
import { renderStudentFeedbackHtml, type StudentFeedbackReport } from "@/lib/reports/student-feedback";

export async function GET(request: Request, context: { params: Promise<{ shareCode: string }> }) {
  const { shareCode } = await context.params;
  if (!/^[0-9a-f]{48}$/.test(shareCode)) return new Response("报告不存在。", { status: 404 });
  try {
    const db = requireDatabase();
    const [record] = await db.select({ reportData: studentFeedbackReports.reportData }).from(studentFeedbackReports)
      .where(eq(studentFeedbackReports.shareCode, shareCode)).limit(1);
    if (!record) return new Response("报告不存在或分享已撤销。", { status: 404 });
    const report = record.reportData as unknown as StudentFeedbackReport;
    const download = new URL(request.url).searchParams.get("download") === "1";
    const filename = `student-feedback-${shareCode.slice(0, 8)}.html`;
    return new Response(renderStudentFeedbackHtml(report), { headers: {
      "content-type": "text/html; charset=utf-8",
      "content-disposition": download ? `attachment; filename="${filename}"` : "inline",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex, nofollow, noarchive",
      "referrer-policy": "no-referrer",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    } });
  } catch (error) {
    console.error("Could not open student feedback report", error);
    return new Response("报告暂时无法打开。", { status: 503 });
  }
}
