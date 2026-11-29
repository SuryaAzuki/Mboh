import React, { useEffect, useMemo, useState } from 'react';
import {
  buildStartingGridEntries,
  buildStartingGridFormationRows,
  getCircuitBroadcastHeadline,
  getCircuitCountryCode,
  getStartingGridPageState,
} from '../game/startingGrid';
import {
  BIKE_CLASSES,
  type BikeClassId,
  type CircuitId,
  type StartingGridHudSlot,
} from '../game/types';
import { NationalFlag, RiderMiniFace } from './RiderAvatarBadge';

interface StartingGridOverlayProps {
  circuitId: CircuitId;
  bikeClass: BikeClassId;
  slots: StartingGridHudSlot[];
  elapsedMs: number;
  onSkip: () => void;
}

function getReadableNumberColor(primaryHex: string, accentHex: string): string {
  const hex = primaryHex.replace('#', '');
  if (hex.length === 6) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum < 95) {
      return accentHex.toLowerCase() !== '#18181b' && accentHex.toLowerCase() !== '#09090b'
        ? accentHex
        : '#f8fafc';
    }
  }
  return primaryHex;
}

export const StartingGridOverlay: React.FC<StartingGridOverlayProps> = ({
  circuitId,
  bikeClass,
  slots,
  elapsedMs,
  onSkip,
}) => {
  const [wallElapsedMs, setWallElapsedMs] = useState(0);

  useEffect(() => {
    const startWall = performance.now();
    setWallElapsedMs(0);
    const timer = window.setInterval(() => {
      setWallElapsedMs(performance.now() - startWall);
    }, 80);
    return () => window.clearInterval(timer);
  }, [circuitId, bikeClass, slots.length]);

  const effectiveElapsedMs = Math.max(elapsedMs, wallElapsedMs);
  const countryCode = getCircuitCountryCode(circuitId);
  const headline = getCircuitBroadcastHeadline(circuitId);
  const classSpec = BIKE_CLASSES[bikeClass];

  const entries = useMemo(
    () => buildStartingGridEntries(slots, circuitId, bikeClass),
    [slots, circuitId, bikeClass],
  );

  const pageState = useMemo(
    () => getStartingGridPageState(effectiveElapsedMs, entries.length),
    [effectiveElapsedMs, entries.length],
  );

  const visibleEntries = entries.slice(pageState.startIdx, pageState.endIdx);
  const formationRows = useMemo(
    () => buildStartingGridFormationRows(entries),
    [entries],
  );

  if (entries.length === 0) return null;

  return (
    <div
      data-testid="starting-grid-overlay"
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-7"
      style={{
        background:
          'linear-gradient(180deg, rgba(6,9,15,0.82) 0%, rgba(6,9,15,0.44) 24%, rgba(6,9,15,0.48) 76%, rgba(6,9,15,0.86) 100%)',
      }}
    >
      {/* Top Broadcast Title Bar matching official MotoGP Starting Grid */}
      <div className="w-full max-w-6xl mx-auto">
        <div className="flex items-center justify-between gap-3 pb-2.5 border-b-2 border-white/85">
          <div className="flex items-center gap-3 min-w-0">
            <NationalFlag code={countryCode} size="md" className="rounded-[3px]" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] sm:text-xs font-black uppercase tracking-[0.22em] text-red-400 font-display">
                  {classSpec.label} STARTING GRID
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                  · POS {pageState.rangeLabel}
                </span>
              </div>
              <h2 className="text-base sm:text-2xl font-black uppercase tracking-wide text-white truncate font-display leading-tight">
                {headline}
              </h2>
            </div>
          </div>

          <button
            type="button"
            data-testid="skip-grid-btn"
            onClick={onSkip}
            className="pointer-events-auto shrink-0 px-3 py-1.5 rounded-lg bg-[rgba(15,23,42,0.85)] hover:bg-red-600/85 border border-white/30 text-[11px] sm:text-xs font-black uppercase tracking-wider text-white transition-colors"
          >
            Skip Grid [Space]
          </button>
        </div>
      </div>

      {/* Main Split: 3x2 Rider Cards (Left) + 3-Wide Staggered Starting Grid Diagram (Right) */}
      <div className="w-full max-w-6xl mx-auto my-auto py-3 grid grid-cols-1 lg:grid-cols-[1.58fr_1fr] gap-5 items-center">
        {/* Left: 3x2 MotoGP Rider Cards */}
        <div className="flex flex-col gap-3">
          <div
            data-testid="starting-grid-cards"
            className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5"
          >
            {visibleEntries.map((entry, localIdx) => {
              const revealed = localIdx < pageState.revealedOnPage;
              const isPole = entry.gridPos === 1;
              const numColor = getReadableNumberColor(entry.primaryHex, entry.accentHex);
              return (
                <div
                  key={entry.id}
                  data-testid={`grid-card-${entry.gridPos}`}
                  className={`relative rounded-xl overflow-hidden transition-all duration-200 border ${
                    entry.isPlayer
                      ? 'border-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.32)]'
                      : 'border-white/20 shadow-xl'
                  } ${
                    revealed
                      ? 'opacity-100 translate-y-0 scale-100'
                      : 'opacity-0 translate-y-2 scale-95'
                  }`}
                  style={{
                    background:
                      'linear-gradient(155deg, rgba(22,29,43,0.92) 0%, rgba(9,13,20,0.96) 100%)',
                  }}
                >
                  {/* Top Team Accent & Header Row: Position + Stylized Colored Rider Number */}
                  <div
                    className="h-1.5 w-full"
                    style={{
                      background: `linear-gradient(90deg, ${entry.primaryHex} 0%, ${entry.accentHex} 100%)`,
                    }}
                  />
                  <div className="px-3 pt-2 pb-1 flex items-start justify-between">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-2xl sm:text-3xl font-black italic leading-none tabular-nums font-display ${
                          isPole ? 'text-amber-300' : 'text-white'
                        }`}
                      >
                        {entry.gridPos}
                      </span>
                      {entry.isPlayer && (
                        <span className="px-1.5 py-0.5 rounded bg-red-600 text-[9px] font-black uppercase tracking-wider text-white">
                          YOU
                        </span>
                      )}
                    </div>

                    {/* Stylized Racing Number Badge */}
                    <span
                      className="text-2xl sm:text-3xl font-black italic tracking-tighter leading-none tabular-nums font-display"
                      style={{
                        color: numColor,
                        textShadow: '0 2px 8px rgba(0,0,0,0.95), 0 0 2px rgba(248,250,252,0.35)',
                      }}
                    >
                      {entry.number}
                    </span>
                  </div>

                  {/* Center Portrait + National Flag */}
                  <div className="px-3 py-1.5 flex items-center justify-between gap-2">
                    <RiderMiniFace livery={entry.livery} size="md" />
                    <div className="flex flex-col items-end gap-1">
                      <NationalFlag code={entry.nationality} size="md" />
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                        {entry.livery.shortCode}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Rider Identity + Qualifying Time / Gap */}
                  <div className="px-3 py-2 bg-[rgba(5,8,14,0.88)] border-t border-white/10">
                    <div className="text-xs sm:text-sm font-black uppercase tracking-wide text-white truncate font-display leading-tight">
                      {entry.name}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-[10px] font-semibold text-slate-400 truncate">
                        {entry.teamName}
                      </span>
                      <span
                        className={`text-xs sm:text-sm font-extrabold tabular-nums font-mono shrink-0 ${
                          isPole ? 'text-amber-300' : 'text-slate-100'
                        }`}
                      >
                        {entry.formattedMark}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Subtle Page Progress Dots (1-6 / 7-12 / 13-18 / 19-22) */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-1.5">
              {Array.from({ length: pageState.totalPages }).map((_, idx) => {
                const start = idx * 6 + 1;
                const end = Math.min(entries.length, (idx + 1) * 6);
                const active = idx === pageState.pageIndex;
                return (
                  <span
                    key={idx}
                    className={`px-2 py-0.5 rounded text-[10px] font-black tabular-nums font-display transition-colors ${
                      active
                        ? 'bg-red-600 text-white border border-white/40'
                        : 'bg-black/55 text-slate-400 border border-white/10'
                    }`}
                  >
                    {start}-{end}
                  </span>
                );
              })}
            </div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-300">
              {entries.length} RIDERS · LIVE GRID
            </span>
          </div>
        </div>

        {/* Right: Official MotoGP 3-Wide Staggered Starting Grid Formation */}
        <div
          data-testid="starting-grid-formation"
          className="hidden sm:flex flex-col justify-center lg:border-l lg:border-white/30 lg:pl-6 py-1"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-200 font-display">
              GRID FORMATION
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 font-mono">
              POLE LEFT · 3-WIDE
            </span>
          </div>

          <div className="bg-[rgba(8,12,20,0.82)] border border-white/20 rounded-xl p-3 flex flex-col gap-1.5 shadow-xl">
            {formationRows.map((row, rowIdx) => (
              <div
                key={rowIdx}
                className="grid grid-cols-3 gap-2.5 items-start"
              >
                {[0, 1, 2].map((colIdx) => {
                  const slot = row[colIdx];
                  if (!slot) {
                    return <div key={colIdx} className="h-7" />;
                  }
                  const onActivePage =
                    slot.gridPos - 1 >= pageState.startIdx &&
                    slot.gridPos - 1 < pageState.endIdx;
                  const revealedSoFar = slot.gridPos <= pageState.revealedTotal;
                  // Classic MotoGP diagonal starting box stagger across 3 columns
                  const staggerCls =
                    colIdx === 0 ? 'mt-0' : colIdx === 1 ? 'mt-1.5' : 'mt-3';
                  const slotColor = getReadableNumberColor(slot.primaryHex, slot.accentHex);

                  return (
                    <div
                      key={slot.id}
                      className={`${staggerCls} border-t-2 px-1.5 py-0.5 rounded-b transition-all duration-200 flex items-center justify-between ${
                        slot.isPlayer
                          ? 'border-amber-400 bg-amber-500/25 text-white'
                          : onActivePage
                          ? 'border-white bg-white/15 text-white'
                          : revealedSoFar
                          ? 'border-white/55 bg-white/5 text-slate-200'
                          : 'border-white/25 bg-transparent text-slate-500'
                      }`}
                    >
                      <span className="text-[10px] font-bold tabular-nums text-slate-300">
                        {slot.gridPos}
                      </span>
                      <span
                        className="text-xs sm:text-sm font-black italic tabular-nums font-display"
                        style={{
                          color:
                            onActivePage || slot.isPlayer
                              ? slotColor
                              : 'rgba(226,232,240,0.78)',
                          textShadow:
                            onActivePage || slot.isPlayer
                              ? '0 1px 4px rgba(0,0,0,0.95)'
                              : undefined,
                        }}
                      >
                        {slot.number}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Broadcast Hint */}
      <div className="w-full max-w-6xl mx-auto flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-slate-300">
        <span>LIGHTS SEQUENCE STANDING BY</span>
        <span className="hidden sm:inline text-slate-400">
          SPACE OR ENTER TO SKIP DIRECTLY TO LIGHTS
        </span>
      </div>
    </div>
  );
};
