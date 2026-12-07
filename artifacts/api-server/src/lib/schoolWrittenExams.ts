import { and, eq, isNull, or, type SQLWrapper } from "drizzle-orm";
import { writtenExamsTable as exams } from "@workspace/db";

// Material-backed exams predate school authorship. School-authored exams
// must stay in the school selected when they were created.
export function examForAssignedSchool(school: number | SQLWrapper) {
  return or(isNull(exams.organizationId), eq(exams.organizationId, school));
}

export function examAssignableBy(school: number, actor: string) {
  return or(
    eq(exams.organizationId, school),
    and(isNull(exams.organizationId), eq(exams.userId, actor)),
  );
}
