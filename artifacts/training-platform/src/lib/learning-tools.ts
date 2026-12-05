import { useQuery } from "@tanstack/react-query";

type LearningTools = {
  quizGeneration: boolean;
  writtenExamGeneration: boolean;
  writtenMarking: boolean;
};

export function useLearningToolCapabilities() {
  return useQuery({
    queryKey: ["learning-tool-capabilities"],
    queryFn: async ({ signal }): Promise<LearningTools> => {
      const response = await fetch("/api/learning-tools/capabilities", {
        credentials: "include",
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      });
      if (!response.ok) throw new Error("Learning tool availability could not be checked.");
      return response.json();
    },
    retry: false,
    staleTime: 60_000,
  });
}
