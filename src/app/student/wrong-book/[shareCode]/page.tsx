import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import WrongBookRoundView from "./view";

export default async function WrongBookRoundPage({ params }: { params: Promise<{ shareCode: string }> }) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (user.role !== "student") redirect(user.role === "admin" ? "/admin" : "/");
  const { shareCode } = await params;
  return <WrongBookRoundView shareCode={shareCode}/>;
}
