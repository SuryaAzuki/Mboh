import React from 'react';

interface SettingsModalProps {
  muted: boolean;
  bgmEnabled: boolean;
  sfxVolume: number;
  bgmVolume: number;
  steeringSensitivity: number;
  chaseCamHeight: number;
  chaseCamZoom: number;
  onToggleMute: () => void;
  onToggleBgm: () => void;
  onChangeSfxVolume: (value: number) => void;
  onChangeBgmVolume: (value: number) => void;
  onChangeSteeringSensitivity: (value: number) => void;
  onChangeChaseCamHeight: (value: number) => void;
  onChangeChaseCamZoom: (value: number) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  muted,
  bgmEnabled,
  sfxVolume,
  bgmVolume,
  steeringSensitivity,
  chaseCamHeight,
  chaseCamZoom,
  onToggleMute,
  onToggleBgm,
  onChangeSfxVolume,
  onChangeBgmVolume,
  onChangeSteeringSensitivity,
  onChangeChaseCamHeight,
  onChangeChaseCamZoom,
  onClose,
}) => {
  const sensPct = Math.round(steeringSensitivity * 100);
  const sfxPct = Math.round(sfxVolume * 100);
  const bgmPct = Math.round(bgmVolume * 100);

  return (
    <div
      className="fixed inset-0 z-30 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Setting"
    >
      <div className="w-full max-w-md bg-gradient-to-b from-[#131b2e] to-[#0b101b] border border-emerald-400/40 rounded-2xl overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        <div className="moto-stripe-bar h-1.5 w-full shrink-0" />
        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between border-b border-slate-700/70 pb-3">
            <h2 className="text-xl font-black italic uppercase tracking-wide text-white">Setting</h2>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 text-xs font-bold uppercase cursor-pointer"
            >
              Close
            </button>
          </div>

          {/* Sound + SFX Volume */}
          <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-bold uppercase tracking-wider text-slate-100">Sound</span>
              <button
                type="button"
                data-testid="setting-sound-btn"
                onClick={onToggleMute}
                className={`min-w-[84px] py-1.5 px-4 rounded-lg border text-xs font-black uppercase tracking-wider cursor-pointer ${
                  !muted
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-500 border-emerald-300 text-white shadow'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                {muted ? 'Off' : 'On'}
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="sfx-volume-slider" className="font-bold uppercase tracking-wider text-emerald-300">
                  SFX Volume
                </label>
                <span data-testid="setting-sfx-value" className="font-black text-white tabular-nums">
                  {sfxPct}%
                </span>
              </div>
              <input
                id="sfx-volume-slider"
                data-testid="setting-sfx-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sfxVolume}
                onChange={(e) => onChangeSfxVolume(Number(e.target.value))}
                className="w-full accent-emerald-400 cursor-pointer h-2 bg-slate-800 rounded-lg"
              />
            </div>

            <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-800/80">
              <span className="text-sm font-bold uppercase tracking-wider text-slate-100">BGM</span>
              <button
                type="button"
                data-testid="setting-bgm-btn"
                onClick={onToggleBgm}
                className={`min-w-[84px] py-1.5 px-4 rounded-lg border text-xs font-black uppercase tracking-wider cursor-pointer ${
                  bgmEnabled
                    ? 'bg-gradient-to-r from-cyan-600 to-blue-600 border-cyan-300 text-white shadow'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                {bgmEnabled ? 'On' : 'Off'}
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="bgm-volume-slider" className="font-bold uppercase tracking-wider text-cyan-300">
                  BGM Volume
                </label>
                <span data-testid="setting-bgm-value" className="font-black text-white tabular-nums">
                  {bgmPct}%
                </span>
              </div>
              <input
                id="bgm-volume-slider"
                data-testid="setting-bgm-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={bgmVolume}
                onChange={(e) => onChangeBgmVolume(Number(e.target.value))}
                className="w-full accent-cyan-400 cursor-pointer h-2 bg-slate-800 rounded-lg"
              />
            </div>
          </div>

          {/* Chase Camera Height & Zoom */}
          <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800 space-y-3">
            <div className="text-xs font-black uppercase tracking-wider text-sky-300">Chase Camera</div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="chase-cam-height-slider" className="font-bold uppercase tracking-wider text-slate-200">
                  Camera Height
                </label>
                <span data-testid="setting-cam-height-value" className="font-black text-sky-300 tabular-nums">
                  {chaseCamHeight.toFixed(2)}m
                </span>
              </div>
              <input
                id="chase-cam-height-slider"
                data-testid="setting-cam-height-slider"
                type="range"
                min={1.1}
                max={3.4}
                step={0.05}
                value={chaseCamHeight}
                onChange={(e) => onChangeChaseCamHeight(Number(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer h-2 bg-slate-800 rounded-lg"
              />
              <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span>Low (1.1m)</span>
                <span>Default (1.82m)</span>
                <span>High (3.4m)</span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="chase-cam-zoom-slider" className="font-bold uppercase tracking-wider text-slate-200">
                  Camera Zoom
                </label>
                <span data-testid="setting-cam-zoom-value" className="font-black text-sky-300 tabular-nums">
                  {chaseCamZoom.toFixed(1)}m
                </span>
              </div>
              <input
                id="chase-cam-zoom-slider"
                data-testid="setting-cam-zoom-slider"
                type="range"
                min={2.6}
                max={7.5}
                step={0.1}
                value={chaseCamZoom}
                onChange={(e) => onChangeChaseCamZoom(Number(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer h-2 bg-slate-800 rounded-lg"
              />
              <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span>Close (2.6m)</span>
                <span>Default (4.2m)</span>
                <span>Wide (7.5m)</span>
              </div>
            </div>
          </div>

          {/* Right and Left Sensitivity */}
          <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-sm">
              <label htmlFor="steer-sensitivity-slider" className="font-bold uppercase tracking-wider text-slate-100">
                Right and Left Sensitivity
              </label>
              <span data-testid="setting-sensitivity-value" className="font-black text-amber-400 tabular-nums">
                {sensPct}%
              </span>
            </div>
            <input
              id="steer-sensitivity-slider"
              data-testid="setting-sensitivity-slider"
              type="range"
              min={0.25}
              max={1.2}
              step={0.05}
              value={steeringSensitivity}
              onChange={(e) => onChangeSteeringSensitivity(Number(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer h-2 bg-slate-800 rounded-lg"
            />
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span>Smooth (25%)</span>
              <span>Default (60%)</span>
              <span>Sharp (120%)</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#e10600] to-[#f97316] hover:from-[#ef4444] hover:to-[#fb923c] text-white font-black text-xs uppercase tracking-wider cursor-pointer shadow-lg"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
