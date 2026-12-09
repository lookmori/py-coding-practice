import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import KnowledgeBrowser from "../view";

export default async function KnowledgeFolderPage({ params }: PageProps<"/student/knowledge/[folderId]">) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "student") redirect(user.role === "admin" ? "/admin" : "/");
  const { folderId } = await params;
  return <KnowledgeBrowser displayName={user.displayName} mode="folder" folderId={folderId} />;
}
