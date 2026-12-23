import { LEVELS, type Level } from "@/lib/level";

const COLORS: Record<Level, string> = {
  1: "#8b93a7",
  2: "#6fb3e8",
  3: "#8f9bff",
  4: "#c08bf5",
  5: "#f08bd0",
};

export function LevelBadge({ level }: { level: Level | null | undefined }) {
  if (!level) {
    return (
      <span className="text-[#4c5363]" title="Not in the question bank, so it has no level">
        —
      </span>
    );
  }
  const color = COLORS[level];
  const { name, description } = LEVELS[level];
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium"
      style={{ color, backgroundColor: `${color}1f` }}
      title={`Level ${level} of 5: ${description} (estimate)`}
    >
      <span className="font-mono opacity-75">L{level}</span>
      {name}
    </span>
  );
}
