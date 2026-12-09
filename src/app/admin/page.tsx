import { redirect } from "next/navigation";
import AdminConsole from "./view";
import { getSession } from "@/lib/auth/session";

export default async function AdminPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect(user.role === "student" ? "/student" : "/");
  return <AdminConsole displayName={user.displayName} />;
}
