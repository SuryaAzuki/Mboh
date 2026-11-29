import { CIRCUIT_SPECS } from './trackMath';
import {
  getLiveryById,
  type BikeClassId,
  type CircuitId,
  type NationalityCode,
  type StartingGridHudSlot,
  type TeamLivery,
} from './types';

export const GRID_PAGE_SIZE = 6;
export const GRID_PAGE_DURATION_MS = 3800;

export const CIRCUIT_COUNTRY_CODE: Record<CircuitId, NationalityCode> = {
  phillips_island: 'AU',
  lusail: 'QA',
  mugello: 'IT',
  assen: 'NL',
  motegi: 'JP',
  mandalika: 'ID',
  sepang: 'MY',
};

const BASE_POLE_LAP_MS: Record<CircuitId, number> = {
  phillips_island: 87412,
  lusail: 111742,
  mugello: 105118,
  assen: 91284,
  motegi: 104390,
  mandalika: 89615,
  sepang: 118303,
};

const CLASS_LAP_OFFSET_MS: Record<BikeClassId, number> = {
  motogp: 0,
  moto2: 4320,
  moto3: 10640,
};

export interface StartingGridCardEntry extends StartingGridHudSlot {
  livery: TeamLivery;
  qualTimeMs: number;
  gapMs: number;
  formattedMark: string;
}

export interface StartingGridPageState {
  pageIndex: number;
  totalPages: number;
  startIdx: number;
  endIdx: number;
  rangeLabel: string;
  pageElapsedMs: number;
  revealedOnPage: number;
  revealedTotal: number;
}

export function getCircuitCountryCode(circuitId: CircuitId): NationalityCode {
  return CIRCUIT_COUNTRY_CODE[circuitId] ?? 'MY';
}

export function getStartingGridTotalDurationMs(
  totalRiders: number,
  pageDurationMs = GRID_PAGE_DURATION_MS,
): number {
  const safeCount = Math.max(1, totalRiders);
  const pages = Math.max(1, Math.ceil(safeCount / GRID_PAGE_SIZE));
  return pages * pageDurationMs;
}

export function formatQualiTimeMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const millis = safe % 1000;
  return `${mins}:${secs.toString().padStart(2, '0')}.${millis.toString().padStart(3, '0')}`;
}

export function formatQualiGapMs(gapMs: number): string {
  const safe = Math.max(0, Math.round(gapMs));
  return `+${(safe / 1000).toFixed(3)}`;
}

export function buildStartingGridEntries(
  slots: StartingGridHudSlot[],
  circuitId: CircuitId,
  bikeClass: BikeClassId,
): StartingGridCardEntry[] {
  const circuitBase = BASE_POLE_LAP_MS[circuitId] ?? 108500;
  const classOffset = CLASS_LAP_OFFSET_MS[bikeClass] ?? 0;
  const poleMs = circuitBase + classOffset;

  let cumulativeGap = 0;
  return slots.map((slot, idx) => {
    if (idx > 0) {
      // Deterministic realistic qualifying gap progression (+0.08..+0.26s steps)
      const jitter = ((slot.number * 37 + idx * 53) % 145) + 42;
      const step = idx <= 5 ? Math.round(jitter * 0.72) : jitter;
      cumulativeGap += step;
    }
    const qualTimeMs = poleMs + cumulativeGap;
    const livery = getLiveryById(slot.liveryId, bikeClass);
    return {
      ...slot,
      livery,
      qualTimeMs,
      gapMs: cumulativeGap,
      formattedMark: idx === 0 ? formatQualiTimeMs(qualTimeMs) : formatQualiGapMs(cumulativeGap),
    };
  });
}

export function getStartingGridPageState(
  elapsedMs: number,
  totalRiders: number,
  pageDurationMs = GRID_PAGE_DURATION_MS,
): StartingGridPageState {
  const safeCount = Math.max(1, totalRiders);
  const totalPages = Math.max(1, Math.ceil(safeCount / GRID_PAGE_SIZE));
  const safeElapsed = Math.max(0, elapsedMs);
  const rawPage = Math.floor(safeElapsed / Math.max(100, pageDurationMs));
  const pageIndex = Math.min(totalPages - 1, Math.max(0, rawPage));
  const startIdx = pageIndex * GRID_PAGE_SIZE;
  const endIdx = Math.min(safeCount, startIdx + GRID_PAGE_SIZE);
  const pageCount = Math.max(1, endIdx - startIdx);
  const pageElapsedMs =
    rawPage >= totalPages
      ? pageDurationMs
      : safeElapsed - pageIndex * Math.max(100, pageDurationMs);
  const revealedOnPage = Math.min(pageCount, Math.max(1, Math.floor(pageElapsedMs / 80) + 1));
  const revealedTotal = Math.min(safeCount, startIdx + revealedOnPage);

  return {
    pageIndex,
    totalPages,
    startIdx,
    endIdx,
    rangeLabel: `${startIdx + 1}-${endIdx}`,
    pageElapsedMs,
    revealedOnPage,
    revealedTotal,
  };
}

export function buildStartingGridFormationRows(
  entries: StartingGridCardEntry[],
): StartingGridCardEntry[][] {
  const rows: StartingGridCardEntry[][] = [];
  for (let i = 0; i < entries.length; i += 3) {
    rows.push(entries.slice(i, i + 3));
  }
  return rows;
}

export function getCircuitBroadcastHeadline(circuitId: CircuitId): string {
  const spec = CIRCUIT_SPECS[circuitId] ?? CIRCUIT_SPECS.lusail;
  return `${spec.country.toUpperCase()} · ${spec.name.toUpperCase()}`;
}
