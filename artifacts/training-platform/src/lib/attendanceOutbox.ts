export type AttendanceDraft = {
  organizationId: number;
  learnerId: string;
  day: string;
  status: "present" | "absent" | "late" | "excused";
};

export const attendanceDraftKey = (draft: Pick<AttendanceDraft, "organizationId" | "learnerId" | "day">) =>
  JSON.stringify([draft.organizationId, draft.learnerId, draft.day]);

/** Remove the old plaintext outbox on sign-out. New drafts live only in the open page. */
export async function clearLegacyAttendanceDrafts(): Promise<void> {
  if (!("indexedDB" in window)) return;
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.deleteDatabase("cabo-attendance-drafts-v1");
    } catch (error) {
      reject(error);
      return;
    }
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Close other CABO tabs to clear older attendance drafts."));
  });
}
