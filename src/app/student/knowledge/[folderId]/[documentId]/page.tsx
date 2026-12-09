import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import KnowledgeBrowser from "../../view";

export default async function KnowledgeDocumentPage({ params }: PageProps<"/student/knowledge/[folderId]/[documentId]">) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "student") redirect(user.role === "admin" ? "/admin" : "/");
  const { folderId, documentId } = await params;
  return <KnowledgeBrowser displayName={user.displayName} mode="document" folderId={folderId} documentId={documentId} />;
}
