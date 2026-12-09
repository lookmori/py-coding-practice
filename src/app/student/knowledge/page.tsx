import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import KnowledgeBrowser from "./view";

export default async function KnowledgeHomePage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "student") redirect(user.role === "admin" ? "/admin" : "/");
  return <KnowledgeBrowser displayName={user.displayName} mode="home" />;
}
