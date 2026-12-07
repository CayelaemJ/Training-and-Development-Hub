import { useQuery } from "@tanstack/react-query";

export type PortalRole =
  | "superadmin" | "national_director" | "provincial_director" | "district_director"
  | "group_executive" | "governing_body_chair" | "headmaster" | "deputy_headmaster"
  | "department_head" | "grade_head" | "teacher" | "assessor" | "administrator"
  | "parent" | "learner";

export type Portal = {
  role: PortalRole;
  summary: Record<string, number>;
  cards: { label: string; href: string }[];
  countryScopedRecordsRequired?: boolean;
};

export function usePortal(accountId: string) {
  return useQuery({
    queryKey: ["portal", accountId],
    queryFn: async ({ signal }): Promise<Portal> => {
      const response = await fetch("/api/portal/me", {
        credentials: "include",
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
      });
      if (!response.ok) throw new Error("Could not open your workspace.");
      return response.json();
    },
    retry: false,
    staleTime: 60_000,
  });
}
