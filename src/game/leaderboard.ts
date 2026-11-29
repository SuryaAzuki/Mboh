import type { LeaderboardEntry } from './types';

export const LEADERBOARD_CYCLE_MS = 3000;
export const LEADERBOARD_FULLNAME_INTERVAL_MS = 10000;
export const LEADERBOARD_FULLNAME_DURATION_MS = 3000;

export const LEADERBOARD_PAGE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0, 4], // Ranks 1-4
  [4, 9], // Ranks 5-9
  [9, 14], // Ranks 10-14
  [14, 18], // Ranks 15-18
  [18, 22], // Ranks 19-22
];

export interface LeaderboardSliceResult {
  pageIndex: number;
  totalPages: number;
  rangeLabel: string;
  rows: LeaderboardEntry[];
  pinnedPlayer: LeaderboardEntry | null;
}

export function formatLeaderboardRiderCode(fullName: string): string {
  const tokens = fullName.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 'RDR';
  // Prefer surname token (skipping initial-only prefixes like "M.") for authentic MotoGP timing codes
  const target = tokens.length > 1 ? tokens[tokens.length - 1] : tokens[0];
  const clean = target.replace(/[^a-zA-Z0-9]/g, '');
  const slice = (clean.length >= 3 ? clean : tokens[0].replace(/[^a-zA-Z0-9]/g, '')).slice(0, 3);
  if (!slice) return 'RDR';
  return slice[0].toUpperCase() + slice.slice(1).toLowerCase();
}

export function shouldShowFullLeaderboardNames(elapsedMs: number): boolean {
  if (!Number.isFinite(elapsedMs) || elapsedMs < LEADERBOARD_FULLNAME_INTERVAL_MS) {
    return false;
  }
  const mod = elapsedMs % LEADERBOARD_FULLNAME_INTERVAL_MS;
  return mod < LEADERBOARD_FULLNAME_DURATION_MS;
}

export function getLeaderboardPageSlice(
  leaderboard: LeaderboardEntry[],
  rawPageIndex: number,
): LeaderboardSliceResult {
  const activeRanges = LEADERBOARD_PAGE_RANGES.filter(([start]) => start < leaderboard.length);
  const ranges = activeRanges.length > 0 ? activeRanges : [LEADERBOARD_PAGE_RANGES[0]];
  const totalPages = ranges.length;
  const pageIndex = ((rawPageIndex % totalPages) + totalPages) % totalPages;
  const [startIdx, maxEndIdx] = ranges[pageIndex];
  const end = Math.min(leaderboard.length, maxEndIdx);
  const rows = leaderboard.slice(startIdx, end);
  const rangeLabel = rows.length > 0 ? `${startIdx + 1}-${end}` : '1-4';

  const playerInSlice = rows.some((r) => r.isPlayer);
  const playerEntry = leaderboard.find((r) => r.isPlayer) ?? null;

  return {
    pageIndex,
    totalPages,
    rangeLabel,
    rows,
    pinnedPlayer: playerInSlice ? null : playerEntry,
  };
}

