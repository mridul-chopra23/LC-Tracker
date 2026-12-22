import { Difficulty } from "@/lib/types";

const STYLES: Record<Difficulty, string> = {
  Easy: "bg-[#7dd8a3]/12 text-[#7dd8a3] ring-1 ring-[#7dd8a3]/30",
  Medium: "bg-[#f2c46d]/12 text-[#f2c46d] ring-1 ring-[#f2c46d]/30",
  Hard: "bg-[#f27d87]/12 text-[#f27d87] ring-1 ring-[#f27d87]/30",
};

const DOTS: Record<Difficulty, string> = {
  Easy: "bg-[#7dd8a3]",
  Medium: "bg-[#f2c46d]",
  Hard: "bg-[#f27d87]",
};

export function DifficultyBadge({
  difficulty,
  compact = false,
}: {
  difficulty: Difficulty;
  compact?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs"
      } ${STYLES[difficulty]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOTS[difficulty]}`} />
      {difficulty}
    </span>
  );
}
