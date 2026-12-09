import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import AdminKnowledgeLibrary from "./view";

export default async function AdminKnowledgePage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect(user.role === "student" ? "/student" : "/");
  return <AdminKnowledgeLibrary displayName={user.displayName} />;
}
