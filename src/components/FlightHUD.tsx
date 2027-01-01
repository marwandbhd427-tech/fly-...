import React, { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  CloudSun,
  Gauge,
  Pause,
  Power,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CameraMode,
  FlightHandlingMode,
  FlightTelemetry,
  WeatherPresetId,
  WingmanFormation,
} from '../game/types';

interface FlightHUDProps {
  telemetry: FlightTelemetry;
  muted: boolean;
  weatherPreset: WeatherPresetId;
  hudCollapsed: boolean;
  onToggleCollapse: () => void;
  onToggleGear: () => void;
  onToggleFlaps: () => void;
  onToggleEngine: () => void;
  onCycleCamera: () => void;
  onSelectCamera: (mode: CameraMode) => void;
  onCycleWeather: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onSetHandlingMode: (mode: FlightHandlingMode) => void;
  onToggleApMaster: () => void;
  onToggleApMode: (mode: 'altHold' | 'hdgHold' | 'spdHold' | 'vsHold' | 'wingLevel') => void;
  onAdjustApTarget: (field: 'targetAltFt' | 'targetHdgDeg' | 'targetSpdKts' | 'targetVsFpm', delta: number) => void;
  onSetWingman: (enabled: boolean, formation?: WingmanFormation, distanceM?: number) => void;
}

const WEATHER_LABELS: Record<WeatherPresetId, string> = {
  clear: 'Clear',
  golden_hour: 'Golden Hr',
  overcast_wind: 'Windy',
  storm: 'Storm',
  night_clear: 'Night',
};

const FORMATIONS: { id: WingmanFormation; label: string }[] = [
  { id: 'echelon_right', label: 'Ech R' },
  { id: 'echelon_left', label: 'Ech L' },
  { id: 'trail', label: 'Trail' },
  { id: 'wedge', label: 'Wedge' },
];

function formatClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const FlightHUD: React.FC<FlightHUDProps> = ({
  telemetry,
  muted,
  weatherPreset,
  hudCollapsed,
  onToggleCollapse,
  onToggleGear,
  onToggleFlaps,
  onToggleEngine,
  onCycleCamera,
  onCycleWeather,
  onToggleMute,
  onPause,
  onSetHandlingMode,
  onToggleApMaster,
  onToggleApMode,
  onAdjustApTarget,
  onSetWingman,
}) => {
  const [panelOpen, setPanelOpen] = useState<'none' | 'ap' | 'wingman'>('none');

  const headingInt = Math.round(telemetry.headingDeg) % 360;
  const iasInt = Math.round(telemetry.airspeedKts);
  const altInt = Math.round(telemetry.altitudeFt);
  const aglInt = Math.round(telemetry.aglFt);
  const vsiInt = Math.round(telemetry.verticalSpeedFpm / 10) * 10;
  const throttleInt = Math.round(telemetry.throttlePct);
  const rpmInt = Math.round(telemetry.engineRpmPct);

  const pitchOffsetPx = Math.max(-75, Math.min(75, telemetry.pitchDeg * 2.1));
  const rollDeg = telemetry.rollDeg;
  const isCockpit = telemetry.cameraMode === 'cockpit';
  const ap = telemetry.autopilot;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Row: Status/Mode + Heading/Objective + Systems/Pause */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left: Aircraft, Time, Wind & Handling Mode Switch */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-lg border border-white/12 bg-[#090f1a]/88 px-2.5 py-1.5 text-xs text-slate-200">
          <span className="font-display font-semibold tracking-wide text-sky-400">SKYFORCE</span>
          <span className="font-mono-tabular text-slate-300">{formatClock(telemetry.timeOfDayHours)}</span>
          <span className="hidden md:inline font-mono-tabular text-slate-400">
            {String(Math.round(telemetry.windDirDeg)).padStart(3, '0')}°/{Math.round(telemetry.windSpeedKts)}KT
          </span>
          <div className="flex rounded-md border border-white/10 bg-slate-900/90 p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => onSetHandlingMode('cruise')}
              className={`rounded px-1.5 py-0.5 font-semibold transition-colors ${
                telemetry.handlingMode === 'cruise' ? 'bg-sky-500/30 text-sky-200' : 'text-slate-400 hover:text-white'
              }`}
              title="Smooth stabilized handling (V)"
            >
              CRZ
            </button>
            <button
              type="button"
              onClick={() => onSetHandlingMode('fighter')}
              className={`rounded px-1.5 py-0.5 font-semibold transition-colors ${
                telemetry.handlingMode === 'fighter' ? 'bg-amber-500/30 text-amber-200' : 'text-slate-400 hover:text-white'
              }`}
              title="Responsive agile handling (V)"
            >
              FTR
            </button>
          </div>
        </div>

        {/* Top-Center: Heading Compass, AP indicator & Objective */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-2.5 rounded-lg border border-emerald-400/25 bg-[#08111b]/88 px-3.5 py-1.5">
            <span className="text-[11px] font-medium text-emerald-300/80">HDG</span>
            <span className="font-mono-tabular text-base font-semibold text-emerald-300">
              {String(headingInt).padStart(3, '0')}°
            </span>
            {ap.master && (
              <>
                <span className="text-slate-600">|</span>
                <span className="font-mono-tabular text-[11px] font-semibold text-sky-300">
                  AP{[ap.altHold ? ' ALT' : '', ap.hdgHold ? ' HDG' : '', ap.spdHold ? ' SPD' : '', ap.vsHold ? ' VS' : ''].join('')}
                </span>
              </>
            )}
            {telemetry.distanceToTargetNm > 0.05 && (
              <>
                <span className="text-slate-600">|</span>
                <span className="font-mono-tabular text-xs text-sky-300">
                  {String(Math.round(telemetry.bearingToTargetDeg)).padStart(3, '0')}° ·{' '}
                  {telemetry.distanceToTargetNm.toFixed(1)}NM
                </span>
              </>
            )}
          </div>

          {telemetry.objectiveText && (
            <div className="rounded-md border border-white/10 bg-[#08111b]/84 px-3 py-1 text-center text-xs font-medium text-slate-100">
              {telemetry.objectiveText}
              {telemetry.waypointsTotal > 0 && (
                <span className="ml-2 font-mono-tabular text-sky-400">
                  ({telemetry.waypointsCleared}/{telemetry.waypointsTotal})
                </span>
              )}
              {telemetry.objectiveProgress > 0 && telemetry.objectiveProgress < 1 && (
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-sky-400"
                    style={{ width: `${Math.round(telemetry.objectiveProgress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-Right: AP / Wingman drawers + Mute & Pause */}
        <div className="pointer-events-auto relative flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPanelOpen((p) => (p === 'ap' ? 'none' : 'ap'))}
              title="Autopilot Panel (P to engage)"
              className={`flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                ap.master
                  ? 'border-emerald-400/60 bg-emerald-950/75 text-emerald-200'
                  : panelOpen === 'ap'
                    ? 'border-sky-400/50 bg-sky-950/70 text-sky-200'
                    : 'border-white/12 bg-[#090f1a]/88 text-slate-200 hover:border-sky-400/40'
              }`}
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>AP</span>
            </button>
            <button
              type="button"
              onClick={() => setPanelOpen((p) => (p === 'wingman' ? 'none' : 'wingman'))}
              title="Wingman Companion (N)"
              className={`flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                telemetry.wingmanEnabled
                  ? 'border-sky-400/60 bg-sky-950/75 text-sky-200'
                  : panelOpen === 'wingman'
                    ? 'border-sky-400/50 bg-slate-800 text-sky-200'
                    : 'border-white/12 bg-[#090f1a]/88 text-slate-200 hover:border-sky-400/40'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">WM</span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              title="Toggle Audio (M)"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-[#090f1a]/88 text-slate-200 transition-colors hover:border-sky-400/50 hover:text-white"
            >
              {muted ? <VolumeX className="h-4 w-4 text-amber-400" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onPause}
              title="Pause Simulation (Space)"
              className="flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-[#090f1a]/88 px-2.5 text-xs font-medium text-slate-100 transition-colors hover:border-sky-400/50 hover:bg-[#111b2e]"
            >
              <Pause className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pause</span>
            </button>
          </div>

          {/* Compact Autopilot Control Drawer */}
          {panelOpen === 'ap' && (
            <div className="w-64 rounded-xl border border-white/12 bg-[#090f1b]/95 p-3 text-xs text-slate-200">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-display font-semibold text-white">Autopilot</span>
                <button
                  type="button"
                  onClick={onToggleApMaster}
                  className={`rounded-md px-2.5 py-1 font-mono-tabular text-[11px] font-bold ${
                    ap.master ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {ap.master ? 'AP ON' : 'ENGAGE'}
                </button>
              </div>

              <div className="mt-2 grid grid-cols-5 gap-1 text-[10px]">
                {(
                  [
                    ['altHold', 'ALT'],
                    ['hdgHold', 'HDG'],
                    ['spdHold', 'SPD'],
                    ['vsHold', 'VS'],
                    ['wingLevel', 'LVL'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onToggleApMode(key)}
                    className={`rounded border py-1 font-semibold ${
                      ap[key]
                        ? 'border-sky-400/60 bg-sky-500/25 text-sky-200'
                        : 'border-white/10 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="mt-2.5 flex flex-col gap-1.5 font-mono-tabular text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">ALT</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => onAdjustApTarget('targetAltFt', -500)} className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700">-</button>
                    <span className="w-16 text-center">{Math.round(ap.targetAltFt)} FT</span>
                    <button type="button" onClick={() => onAdjustApTarget('targetAltFt', 500)} className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700">+</button>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">HDG</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => onAdjustApTarget('targetHdgDeg', -10)} className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700">-</button>
                    <span className="w-16 text-center">{String(Math.round(ap.targetHdgDeg)).padStart(3, '0')}°</span>
                    <button type="button" onClick={() => onAdjustApTarget('targetHdgDeg', 10)} className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700">+</button>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">SPD</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => onAdjustApTarget('targetSpdKts', -15)} className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700">-</button>
                    <span className="w-16 text-center">{Math.round(ap.targetSpdKts)} KT</span>
                    <button type="button" onClick={() => onAdjustApTarget('targetSpdKts', 15)} className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700">+</button>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">VS</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => onAdjustApTarget('targetVsFpm', -200)} className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700">-</button>
                    <span className="w-16 text-center">{ap.targetVsFpm >= 0 ? '+' : ''}{Math.round(ap.targetVsFpm)}</span>
                    <button type="button" onClick={() => onAdjustApTarget('targetVsFpm', 200)} className="rounded bg-slate-800 px-1.5 py-0.5 hover:bg-slate-700">+</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Compact Wingman Control Drawer */}
          {panelOpen === 'wingman' && (
            <div className="w-60 rounded-xl border border-white/12 bg-[#090f1b]/95 p-3 text-xs text-slate-200">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-display font-semibold text-white">Wingman Companion</span>
                <button
                  type="button"
                  onClick={() => onSetWingman(!telemetry.wingmanEnabled)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                    telemetry.wingmanEnabled ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {telemetry.wingmanEnabled ? 'ACTIVE' : 'SPAWN'}
                </button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1">
                {FORMATIONS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onSetWingman(true, f.id)}
                    className={`rounded border py-1 font-medium ${
                      telemetry.wingmanFormation === f.id
                        ? 'border-sky-400/60 bg-sky-500/25 text-sky-200'
                        : 'border-white/10 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="mt-2.5">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Separation</span>
                  <span className="font-mono-tabular text-slate-200">{telemetry.wingmanDistanceM}m</span>
                </div>
                <input
                  type="range"
                  min={24}
                  max={110}
                  step={2}
                  value={telemetry.wingmanDistanceM}
                  onChange={(e) => onSetWingman(telemetry.wingmanEnabled, telemetry.wingmanFormation, Number(e.target.value))}
                  className="mt-1 w-full accent-sky-400"
                />
              </div>
              {telemetry.wingmanEnabled && (
                <div className="mt-2 flex justify-between border-t border-white/10 pt-2 font-mono-tabular text-[11px] text-sky-300">
                  <span>DIST {Math.round(telemetry.wingmanActualDistM)}M</span>
                  <span>SPD {Math.round(telemetry.wingmanSpeedKts)}KT</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Middle Band: Airspeed (Left), Center Artificial Horizon SVG, Altitude/VSI (Right) */}
      <div className="relative flex flex-1 items-center justify-between px-1 sm:px-4">
        <div className="flex flex-col gap-1.5 rounded-lg border border-emerald-400/20 bg-[#08111b]/80 px-3 py-2.5 text-emerald-300">
          <div className="text-[10px] font-medium tracking-wider text-emerald-400/75">AIRSPEED</div>
          <div className="font-mono-tabular text-2xl font-semibold leading-none">
            {iasInt}
            <span className="ml-1 text-xs font-normal text-emerald-400/80">KTS</span>
          </div>
          <div className="mt-1 flex items-center gap-2.5 border-t border-emerald-400/15 pt-1.5 font-mono-tabular text-[11px] text-emerald-200/85">
            <span>M {telemetry.mach.toFixed(2)}</span>
            <span>AOA {telemetry.aoaDeg.toFixed(1)}°</span>
            <span>{telemetry.gForce.toFixed(1)}G</span>
          </div>
        </div>

        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <svg
            width="240"
            height="210"
            viewBox="-120 -105 240 210"
            className={isCockpit ? 'opacity-90' : 'opacity-65'}
          >
            <defs>
              <clipPath id="hud-horizon-clip">
                <rect x="-95" y="-82" width="190" height="164" />
              </clipPath>
            </defs>
            <g clipPath="url(#hud-horizon-clip)">
              <g transform={`rotate(${rollDeg}) translate(0, ${pitchOffsetPx})`}>
                <line x1="-88" y1="0" x2="-24" y2="0" stroke="#34d399" strokeWidth="1.6" />
                <line x1="24" y1="0" x2="88" y2="0" stroke="#34d399" strokeWidth="1.6" />
                {[-20, -10, 10, 20].map((deg) => {
                  const y = -deg * 2.1;
                  const dash = deg < 0 ? '4 4' : undefined;
                  return (
                    <g key={deg}>
                      <line x1="-44" y1={y} x2="-16" y2={y} stroke="#34d399" strokeWidth="1.2" strokeDasharray={dash} />
                      <line x1="16" y1={y} x2="44" y2={y} stroke="#34d399" strokeWidth="1.2" strokeDasharray={dash} />
                      <text x="-52" y={y + 3} fill="#34d399" fontSize="9" textAnchor="end" fontFamily="JetBrains Mono, monospace">
                        {deg}
                      </text>
                    </g>
                  );
                })}
              </g>
            </g>
            <path d="M -18 0 L -6 0 L 0 6 L 6 0 L 18 0" fill="none" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" />
            <polygon points="0,-88 -5,-96 5,-96" fill="#34d399" opacity="0.85" />
          </svg>

          {(telemetry.stallWarning || telemetry.overspeedWarning) && (
            <div className="mt-1 flex justify-center">
              <div className="rounded border border-red-500/70 bg-red-950/90 px-3 py-1 font-mono-tabular text-xs font-semibold tracking-wider text-red-200">
                {telemetry.stallWarning ? 'STALL WARNING · PITCH DOWN' : 'OVERSPEED · REDUCE THROTTLE'}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col items-end gap-1.5 rounded-lg border border-emerald-400/20 bg-[#08111b]/80 px-3 py-2.5 text-emerald-300">
          <div className="text-[10px] font-medium tracking-wider text-emerald-400/75">ALTITUDE</div>
          <div className="font-mono-tabular text-2xl font-semibold leading-none">
            {altInt.toLocaleString()}
            <span className="ml-1 text-xs font-normal text-emerald-400/80">FT</span>
          </div>
          <div className="mt-1 flex items-center gap-2.5 border-t border-emerald-400/15 pt-1.5 font-mono-tabular text-[11px] text-emerald-200/85">
            <span>AGL {aglInt}FT</span>
            <span>VS {vsiInt >= 0 ? '+' : ''}{vsiInt}</span>
          </div>
        </div>
      </div>

      {/* Bottom Row: Engine/Systems Status + Collapsible Controls Dock */}
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="pointer-events-auto flex items-center gap-1 rounded-t-md border border-b-0 border-white/12 bg-[#090f1a]/88 px-3 py-0.5 text-[11px] font-medium text-slate-300 hover:text-white"
        >
          {hudCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span>{hudCollapsed ? 'Show Systems' : 'Hide Systems'}</span>
        </button>

        {!hudCollapsed && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#090f1a]/90 px-3 py-2 text-xs">
            <div className="flex items-center gap-2.5 border-r border-white/10 pr-3">
              <div className="flex flex-col">
                <span className="text-[10px] text-slate-400">THROTTLE</span>
                <span className="font-mono-tabular text-sm font-semibold text-sky-300">{throttleInt}%</span>
              </div>
              <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-800">
                <div className="h-full bg-sky-400 transition-transform" style={{ width: `${Math.min(100, throttleInt)}%` }} />
              </div>
              <div className="hidden md:flex flex-col">
                <span className="text-[10px] text-slate-400">RPM</span>
                <span className="font-mono-tabular text-xs font-medium text-slate-200">{rpmInt}%</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleEngine}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium whitespace-nowrap shrink-0 transition-colors ${
                telemetry.engineState === 'RUNNING'
                  ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
                  : telemetry.engineState === 'STARTING'
                    ? 'border-amber-500/40 bg-amber-950/60 text-amber-300'
                    : 'border-white/12 bg-slate-800/80 text-slate-300'
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              <span>ENG: {telemetry.engineState}</span>
            </button>

            <button
              type="button"
              onClick={onToggleGear}
              className={`rounded-lg border px-2.5 py-1.5 font-mono-tabular font-medium whitespace-nowrap shrink-0 transition-colors ${
                telemetry.gearDown
                  ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-300'
                  : 'border-white/12 bg-slate-800/80 text-slate-300'
              }`}
            >
              GEAR: {telemetry.gearDown ? 'DOWN' : 'UP'} (G)
            </button>

            <button
              type="button"
              onClick={onToggleFlaps}
              className={`hidden sm:inline-flex rounded-lg border px-2.5 py-1.5 font-mono-tabular font-medium whitespace-nowrap shrink-0 transition-colors ${
                telemetry.flapsOn
                  ? 'border-sky-500/40 bg-sky-950/60 text-sky-300'
                  : 'border-white/12 bg-slate-800/80 text-slate-300'
              }`}
            >
              FLAPS: {telemetry.flapsOn ? 'ON' : 'OFF'} (F)
            </button>

            <button
              type="button"
              onClick={onCycleCamera}
              className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-slate-800/80 px-2.5 py-1.5 font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors hover:border-sky-400/50"
            >
              <Camera className="h-3.5 w-3.5 text-sky-400" />
              <span className="uppercase">{telemetry.cameraMode}</span>
              <span className="hidden sm:inline text-slate-400">(C)</span>
            </button>

            <button
              type="button"
              onClick={onCycleWeather}
              className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/12 bg-slate-800/80 px-2.5 py-1.5 font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors hover:border-sky-400/50"
            >
              <CloudSun className="h-3.5 w-3.5 text-amber-300" />
              <span>{WEATHER_LABELS[weatherPreset]}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
