import { redirect } from "next/navigation";
import StudentPortal from "./view";
import { getSession } from "@/lib/auth/session";

export default async function StudentPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "student") redirect(user.role === "admin" ? "/admin" : "/");
  return <StudentPortal displayName={user.displayName} />;
}
