import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import PlatformModelSettings from "./view";

export default async function AdminModelConfigPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect(user.role === "student" ? "/student" : "/");
  return <PlatformModelSettings displayName={user.displayName} />;
}
