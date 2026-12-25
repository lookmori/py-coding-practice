import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { requireDatabase } from "@/lib/db";
import { classroomStudents, classrooms, exercises, practiceAssignments, submissions, wrongBookAttempts, wrongBookRounds } from "@/lib/db/schema";
import { latestWrongScores } from "@/lib/wrong-book-selection";

export async function getWrongBookQuestions(studentId: string) {
  const db = requireDatabase();
  const assignments = await db.select({
    assignmentId: practiceAssignments.id,
    exerciseId: exercises.id,
    teacherId: practiceAssignments.teacherId,
    title: exercises.title,
    statement: exercises.statement,
    difficulty: exercises.difficulty,
    classroomName: classrooms.name,
    tests: exercises.tests,
    rubric: exercises.rubric,
  }).from(practiceAssignments)
    .innerJoin(exercises, eq(practiceAssignments.exerciseId, exercises.id))
    .innerJoin(classrooms, eq(practiceAssignments.classroomId, classrooms.id))
    .innerJoin(classroomStudents, eq(classroomStudents.classroomId, classrooms.id))
    .where(and(eq(classroomStudents.studentId, studentId), eq(classroomStudents.active, true), ne(exercises.status, "archived")));
  if (!assignments.length) return [];
  const ids = assignments.map((item) => item.assignmentId);
  const [originals, retries] = await Promise.all([
    db.select({ assignmentId: submissions.assignmentId, score: submissions.aiCorrectness, teacherScore: submissions.teacherScore, analysis: submissions.aiAnalysis, submittedAt: submissions.submittedAt })
      .from(submissions).where(and(eq(submissions.studentId, studentId), inArray(submissions.assignmentId, ids))).orderBy(desc(submissions.submittedAt)),
    db.select({ assignmentId: wrongBookAttempts.assignmentId, score: wrongBookAttempts.aiCorrectness, state: wrongBookAttempts.state, submittedAt: wrongBookAttempts.submittedAt })
      .from(wrongBookAttempts).where(and(eq(wrongBookAttempts.studentId, studentId), inArray(wrongBookAttempts.assignmentId, ids))).orderBy(desc(wrongBookAttempts.submittedAt)),
  ]);
  const latest = latestWrongScores(originals, retries);
  return assignments.filter((item) => {
    const score = latest.get(item.assignmentId)?.score;
    return score !== null && score !== undefined && score < 60;
  }).map((item) => ({ ...item, score: latest.get(item.assignmentId)!.score! }));
}

export async function getStudentWrongBookRound(studentId: string, shareCode: string) {
  const db = requireDatabase();
  const [round] = await db.select().from(wrongBookRounds).where(and(eq(wrongBookRounds.studentId, studentId), eq(wrongBookRounds.shareCode, shareCode))).limit(1);
  if (!round) return null;
  const questions = await db.select({
    assignmentId: practiceAssignments.id,
    title: exercises.title,
    statement: exercises.statement,
    difficulty: exercises.difficulty,
    classroomName: classrooms.name,
    tests: exercises.tests,
  }).from(practiceAssignments)
    .innerJoin(exercises, eq(practiceAssignments.exerciseId, exercises.id))
    .innerJoin(classrooms, eq(practiceAssignments.classroomId, classrooms.id))
    .where(inArray(practiceAssignments.id, round.assignmentIds));
  const attempts = await db.select().from(wrongBookAttempts).where(and(eq(wrongBookAttempts.roundId, round.id), eq(wrongBookAttempts.studentId, studentId)));
  const byId = new Map(questions.map((item) => [item.assignmentId, item]));
  const byAttempt = new Map(attempts.map((item) => [item.assignmentId, item]));
  return {
    id: round.id,
    createdAt: round.createdAt,
    questions: round.assignmentIds.flatMap((id) => {
      const question = byId.get(id);
      if (!question) return [];
      const attempt = byAttempt.get(id);
      return [{
        assignmentId: id,
        title: question.title,
        statement: question.statement,
        difficulty: question.difficulty,
        classroomName: question.classroomName,
        attempt: attempt ? { code: attempt.code, state: attempt.state, score: attempt.aiCorrectness, analysis: attempt.aiAnalysis } : null,
      }];
    }),
  };
}
