import { Attempt, ChartSettings, StoreData } from "@/lib/types";
import { parseTitleMeta } from "@/lib/duration";

export const DEFAULT_SETTINGS: ChartSettings = {
  easyGoalMins: 10,
  mediumGoalMins: 25,
  hardGoalMins: 40,
  yAxisCapMins: 120,
};

interface RawSeedRow {
  date: string;
  durationSeconds: number;
  difficulty: "Easy" | "Medium" | "Hard";
  title: string;
  remarks: string;
  solved: boolean;
}

/**
 * Exact 19 attempts imported from Mridul LC.xlsx (Attempts sheet rows 2–20).
 */
const RAW_SEED_ROWS: RawSeedRow[] = [
  {
    date: "2026-12-13",
    durationSeconds: 7 * 60,
    difficulty: "Medium",
    title: "2186. Minimum Number of Steps to Make Two Strings Anagram II",
    remarks: "can use (c1-c2).total()",
    solved: true,
  },
  {
    date: "2026-12-13",
    durationSeconds: 60 * 60,
    difficulty: "Medium",
    title: "962. Maximum Width Ramp",
    remarks: "Mono Stack or. use rightmax arr",
    solved: false,
  },
  {
    date: "2026-12-13",
    durationSeconds: 40 * 60,
    difficulty: "Easy",
    title: "2848. Points That Intersect With Cars",
    remarks: "",
    solved: true,
  },
  {
    date: "2026-12-14",
    durationSeconds: 3 * 60 + 4,
    difficulty: "Easy",
    title: "3065. Minimum Operations to Exceed Threshold Value I",
    remarks: "simple for loop",
    solved: true,
  },
  {
    date: "2026-12-15",
    durationSeconds: 60 * 60,
    difficulty: "Medium",
    title: "1958. Check if Move is Legal",
    remarks: "",
    solved: false,
  },
  {
    date: "2026-12-15",
    durationSeconds: 14 * 60 + 52,
    difficulty: "Easy",
    title: "2946. Matrix Similarity After Cyclic Shifts",
    remarks: "",
    solved: true,
  },
  {
    date: "2026-12-15",
    durationSeconds: 60 * 60,
    difficulty: "Medium",
    title: "464. Can I Win",
    remarks: "",
    solved: false,
  },
  {
    date: "2026-12-16",
    durationSeconds: 12 * 60 + 40,
    difficulty: "Easy",
    title: "4065. Rearrange Array by Removing Distinct Values",
    remarks: "can use still_left for n+k log k instead of k",
    solved: true,
  },
  {
    date: "2026-12-16",
    durationSeconds: 10 * 60 + 42,
    difficulty: "Medium",
    title: "3111. Minimum Rectangles to Cover Points",
    remarks: "only sort x's its faster than sorting pair",
    solved: true,
  },
  {
    date: "2026-12-16",
    durationSeconds: 60 * 60,
    difficulty: "Medium",
    title: "1367. Linked List in Binary Tree",
    remarks: "Could use Match and then recurse on the same fucntion",
    solved: false,
  },
  {
    date: "2026-12-17",
    durationSeconds: 5 * 60 + 46,
    difficulty: "Easy",
    title: "1716. Calculate Money in Leetcode Bank",
    remarks: "",
    solved: true,
  },
  {
    date: "2026-12-18",
    durationSeconds: 60 * 60,
    difficulty: "Medium",
    title: "1997. First Day Where You Have Been in All the Rooms",
    remarks:
      "if the answer wants u to mod simmulating wont work because its too large of a input.  becauwe we come back to room i and only jump to i + 1 on even we can use DP to compute the current visits and then revisit",
    solved: false,
  },
  {
    date: "2026-12-19",
    durationSeconds: 60 * 60,
    difficulty: "Hard",
    title: "3500. Minimum Cost to Divide Array Into Subarrays",
    remarks: "k*cost",
    solved: false,
  },
  {
    date: "2026-12-19",
    durationSeconds: 60 * 60,
    difficulty: "Hard",
    title: "1563. Stone Game V",
    remarks:
      "need to calculate all the lines instead of going thru just one which is bad",
    solved: false,
  },
  {
    date: "2026-12-19",
    durationSeconds: 18 * 60,
    difficulty: "Medium",
    title: "877. Stone Game",
    remarks: "",
    solved: true,
  },
  {
    date: "2026-12-20",
    durationSeconds: 60 * 60,
    difficulty: "Medium",
    title: "3937. Minimum Operations to Make Array Modulo Alternating I",
    remarks:
      "Mod is directional meaning going from 3-> 0 when mod = 4 costs 3 but 3->4 costs 1 so min is one not 3  also can compute x and y differently getting time down from nk^2 to nk",
    solved: false,
  },
  {
    date: "2026-12-20",
    durationSeconds: 6 * 60 + 29,
    difficulty: "Medium",
    title: "3365. Rearrange K Substrings to Form Target String",
    remarks: "Counter is faster cause it reduces down the time for sorting",
    solved: true,
  },
  {
    date: "2026-12-21",
    durationSeconds: 60 * 60,
    difficulty: "Medium",
    title: "3443. Maximum Manhattan Distance After K Changes",
    remarks: "",
    solved: false,
  },
  {
    date: "2026-12-22",
    durationSeconds: 40 * 60 + 42,
    difficulty: "Medium",
    title: "1190. Reverse Substrings Between Each Pair of Parentheses",
    remarks: "Order of reverse dosnt matter",
    solved: true,
  },
];

export function createSeedData(): StoreData {
  const attempts: Attempt[] = RAW_SEED_ROWS.map((row, idx) => {
    const { problemNumber, slug } = parseTitleMeta(row.title);
    const ts = `${row.date}T12:${String(idx).padStart(2, "0")}:00.000Z`;
    return {
      id: `seed-${String(idx + 1).padStart(3, "0")}`,
      date: row.date,
      durationSeconds: row.durationSeconds,
      difficulty: row.difficulty,
      title: row.title,
      problemNumber,
      slug,
      remarks: row.remarks,
      solved: row.solved,
      tags: [],
      createdAt: ts,
      updatedAt: ts,
    };
  });

  return {
    attempts,
    settings: { ...DEFAULT_SETTINGS },
    meta: {
      version: 1,
      lastQuestionBankSync: null,
      questionBankCount: 0,
    },
  };
}
