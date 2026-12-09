import { redirect } from "next/navigation";
import ExamRoom from "./view";
import { getSession } from "@/lib/auth/session";

export default async function ExamPage({ params }: { params: Promise<{ shareCode: string }> }) {
  const { shareCode } = await params;
  const loginUrl = `/login?next=${encodeURIComponent(`/exam/${shareCode}`)}`;
  const user = await getSession();
  if (!user || user.role !== "student") redirect(loginUrl);
  return <ExamRoom shareCode={shareCode} displayName={user.displayName} />;
}
