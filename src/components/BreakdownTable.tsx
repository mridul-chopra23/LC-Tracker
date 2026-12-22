import { Attempt } from "@/lib/types";
import { computeDifficultyStats, DIFFICULTY_COLORS } from "@/lib/stats";
import { secondsToMinutes } from "@/lib/duration";

export function BreakdownTable({ attempts }: { attempts: Attempt[] }) {
  const stats = computeDifficultyStats(attempts);
  const total = attempts.length;
  const totalSolved = attempts.filter((a) => a.solved).length;
  const overallSuccess = total > 0 ? Math.round((totalSolved / total) * 100) : 0;
  const totalAvg =
    total > 0
      ? secondsToMinutes(
          attempts.reduce((sum, a) => sum + a.durationSeconds, 0) / total
        )
      : 0;

  return (
    <div className="overflow-hidden rounded-xl border border-[#232732] bg-[#14171f]">
      <div className="flex items-center justify-between border-b border-[#232732] px-5 py-3.5">
        <h3 className="text-sm font-semibold text-[#f1f3f7]">Breakdown Summary</h3>
        <span className="text-xs text-[#7d8597]">Mirrors Summary sheet</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#232732] text-xs font-medium text-[#8b93a7]">
              <th className="px-5 py-3 text-left">Metric</th>
              {stats.map((s) => (
                <th key={s.difficulty} className="px-4 py-3 text-right">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: DIFFICULTY_COLORS[s.difficulty] }}
                    />
                    {s.difficulty}
                  </span>
                </th>
              ))}
              <th className="px-5 py-3 text-right text-[#d8dce6]">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1e222c] font-mono tabular-nums">
            <tr className="hover:bg-[#1a1e28]">
              <td className="px-5 py-3 font-sans font-medium text-[#c5cad6]">
                Count
              </td>
              {stats.map((s) => (
                <td key={s.difficulty} className="px-4 py-3 text-right text-[#f1f3f7]">
                  {s.count}
                </td>
              ))}
              <td className="px-5 py-3 text-right font-semibold text-white">
                {total}
              </td>
            </tr>
            <tr className="hover:bg-[#1a1e28]">
              <td className="px-5 py-3 font-sans font-medium text-[#c5cad6]">
                Proportion
              </td>
              {stats.map((s) => (
                <td key={s.difficulty} className="px-4 py-3 text-right text-[#aeb5c5]">
                  {s.proportion}%
                </td>
              ))}
              <td className="px-5 py-3 text-right text-[#aeb5c5]">
                {total > 0 ? "100%" : "0%"}
              </td>
            </tr>
            <tr className="hover:bg-[#1a1e28]">
              <td className="px-5 py-3 font-sans font-medium text-[#c5cad6]">
                Success rate
              </td>
              {stats.map((s) => (
                <td
                  key={s.difficulty}
                  className="px-4 py-3 text-right font-medium"
                  style={{
                    color:
                      s.count === 0
                        ? "#6d7486"
                        : s.successRate >= 70
                        ? "#7dd8a3"
                        : s.successRate >= 40
                        ? "#f2c46d"
                        : "#f27d87",
                  }}
                >
                  {s.successRate}%
                </td>
              ))}
              <td className="px-5 py-3 text-right font-semibold text-[#f1f3f7]">
                {overallSuccess}%
              </td>
            </tr>
            <tr className="hover:bg-[#1a1e28]">
              <td className="px-5 py-3 font-sans font-medium text-[#c5cad6]">
                Avg time
              </td>
              {stats.map((s) => (
                <td key={s.difficulty} className="px-4 py-3 text-right text-[#aeb5c5]">
                  {s.count > 0 ? `${s.avgMins}m` : "—"}
                </td>
              ))}
              <td className="px-5 py-3 text-right text-[#aeb5c5]">
                {total > 0 ? `${totalAvg}m` : "—"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
