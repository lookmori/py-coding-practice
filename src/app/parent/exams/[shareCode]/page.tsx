import { redirect } from "next/navigation";
import ParentResult from "./view";
import { getSession } from "@/lib/auth/session";

export default async function ParentResultPage({ params }: { params: Promise<{ shareCode: string }> }) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "student") redirect(user.role === "admin" ? "/admin" : "/");
  const { shareCode } = await params;
  return <ParentResult shareCode={shareCode} displayName={user.displayName} />;
}
