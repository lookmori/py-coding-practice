import { redirect } from "next/navigation";
import TeacherDashboard from "./TeacherDashboard";
import { getSession } from "@/lib/auth/session";
import { databaseConfigured } from "@/lib/db";

export default async function HomePage() {
  if (!databaseConfigured) return <TeacherDashboard demoMode />;
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "student") redirect("/student");
  if (session.role === "admin") redirect("/admin");
  return <TeacherDashboard displayName={session.displayName} />;
}
