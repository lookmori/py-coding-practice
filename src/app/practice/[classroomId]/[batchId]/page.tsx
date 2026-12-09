import { and, eq, ne } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import StudentPortal from "@/app/student/view";
import { getSession } from "@/lib/auth/session";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, exercises, practiceAssignments } from "@/lib/db/schema";

export default async function SharedPracticePage({ params }: { params: Promise<{ classroomId: string; batchId: string }> }) {
  const parsed = z.object({ classroomId: z.string().uuid(), batchId: z.string().uuid() }).safeParse(await params);
  if (!parsed.success) notFound();
  const { classroomId, batchId } = parsed.data;
  const path = `/practice/${classroomId}/${batchId}`;
  const user = await getSession();
  if (!user || user.role !== "student") redirect(`/login?next=${encodeURIComponent(path)}`);
  const [assignment] = await requireDatabase().select({ id: practiceAssignments.id }).from(practiceAssignments)
    .innerJoin(exercises, eq(practiceAssignments.exerciseId, exercises.id))
    .innerJoin(classroomStudents, eq(classroomStudents.classroomId, practiceAssignments.classroomId))
    .where(and(
      eq(practiceAssignments.classroomId, classroomId),
      eq(exercises.batchId, batchId),
      ne(exercises.status, "archived"),
      eq(classroomStudents.studentId, user.id),
      eq(classroomStudents.active, true),
    )).limit(1);
  if (!assignment) notFound();
  return <StudentPortal displayName={user.displayName} practiceScope={{ classroomId, batchId }} />;
}
