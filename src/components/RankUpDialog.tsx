"use client";

import { useEffect, useRef } from "react";
import type { RankPosition } from "@/lib/rank";
import { RankEmblem } from "@/components/RankEmblem";

export function RankUpDialog({
  rank,
  onClose,
}: {
  rank: RankPosition | null;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (rank) ref.current?.showModal();
  }, [rank]);

  if (!rank) return null;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      aria-labelledby="rank-up-title"
      className="m-auto w-[min(20rem,90vw)] rounded-2xl border bg-[#14171f] text-center text-[#e6e8ee] shadow-2xl backdrop:bg-black/70"
      style={{ borderColor: `${rank.color}66` }}
    >
      <div className="flex flex-col items-center px-6 py-8">
        <div className="rank-pop">
          <RankEmblem tier={rank.tier} size={120} />
        </div>
        <p className="mt-4 text-sm text-[#aeb5c5]">Rank up!</p>
        <h2 id="rank-up-title" className="text-2xl font-bold" style={{ color: rank.color }}>
          {rank.label}
        </h2>
        <p className="mt-2 text-xs text-[#8b93a7]">
          {rank.nextAt === null
            ? "You reached the top of the ladder."
            : `${rank.nextAt - rank.points} pts to ${rank.nextLabel}`}
        </p>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          className="mt-6 rounded-lg bg-[#7dd8a3] px-5 py-2 text-xs font-semibold text-[#0d1117] transition hover:bg-[#95e2b5]"
        >
          Keep climbing
        </button>
      </div>
    </dialog>
  );
}
