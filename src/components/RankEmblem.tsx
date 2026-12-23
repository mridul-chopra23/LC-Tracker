import { TIERS } from "@/lib/rank";

/** Shield whose chevrons, star and crown build up with the tier. */
export function RankEmblem({ tier, size = 24 }: { tier: number; size?: number }) {
  const { color } = TIERS[tier];
  const chevrons = tier < 3 ? tier + 1 : tier < 6 ? tier - 3 : 0;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
      <path
        d="M24 3 42 9v14c0 11-7.5 18-18 22C13.5 41 6 34 6 23V9z"
        fill={`${color}26`}
        stroke={color}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {tier >= 3 && (
        <path
          d="m24 10 2.9 6 6.6.9-4.8 4.6 1.2 6.5L24 24.9 18.1 28l1.2-6.5-4.8-4.6 6.6-.9z"
          fill={color}
        />
      )}
      {tier >= 6 && (
        <path d="M14 38V30l5 3 5-5 5 5 5-3v8z" fill={color} opacity={tier === 7 ? 1 : 0.6} />
      )}
      {Array.from({ length: chevrons }, (_, i) => {
        const y = tier < 3 ? 20 + (chevrons - 1) * 3.5 - i * 7 : 36 - i * 5;
        const half = tier < 3 ? 9 : 7;
        return (
          <path
            key={i}
            d={`M${24 - half} ${y}l${half} 5 ${half}-5`}
            fill="none"
            stroke={color}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
}
