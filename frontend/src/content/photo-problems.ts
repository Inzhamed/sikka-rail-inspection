import type { PhotoProblem } from "@/lib/api/types";

const NAMES: Record<PhotoProblem, string> = {
  noisy: "grainy",
  blurred: "blurred",
  dark: "very dark",
  overexposed: "overexposed",
};

/** What is wrong with a photo and what that does to the result. Null for a good photo. */
export function photoWarning(problems: PhotoProblem[]): string | null {
  if (problems.length === 0) return null;
  const effects = [
    problems.includes("noisy") && "In grainy photos the model often sees damage that is not there.",
    problems.some((problem) => problem !== "noisy") && "The model can miss damage in it.",
  ];
  return [`The photo is ${problems.map((problem) => NAMES[problem]).join(" and ")}.`, ...effects.filter(Boolean)].join(
    " ",
  );
}
