export function isLegacyHintAttempt(analysis: string | null | undefined) {
  if (!analysis) return false;
  try {
    const value = JSON.parse(analysis) as { explanation?: unknown; studentApproach?: unknown };
    const text = `${typeof value.explanation === "string" ? value.explanation : ""} ${typeof value.studentApproach === "string" ? value.studentApproach : ""}`;
    return /学生(?:标记为|表示).{0,24}不会做|尚未提交代码.{0,16}不会做/.test(text);
  } catch {
    return false;
  }
}
