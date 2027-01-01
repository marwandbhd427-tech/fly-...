import React, { useState } from 'react';
import { ArrowLeft, Check, Eye, Palette, Play, Scale, SlidersHorizontal } from 'lucide-react';
import { AIRCRAFT_CATALOG } from '../game/AircraftManager';
import {
  AircraftCustomization,
  CockpitThemeId,
  HangarViewMode,
  LiveryStyleId,
} from '../game/types';

interface HangarModalProps {
  selectedId: string;
  customizations: Record<string, AircraftCustomization>;
  onSelect: (id: string) => void;
  onUpdateCustomization: (id: string, patch: Partial<AircraftCustomization>) => void;
  onViewModeChange: (mode: HangarViewMode) => void;
  onLaunchFlight: () => void;
  onClose: () => void;
}

const PRIMARY_PRESETS = ['#e6ebf2', '#b7c2d0', '#1e293b', '#f5f0e6', '#334155', '#0f2b3c'];
const ACCENT_PRESETS = ['#0369a1', '#b91c1c', '#d97706', '#059669', '#0284c7', '#e11d48'];
const LIVERIES: { id: LiveryStyleId; label: string }[] = [
  { id: 'factory', label: 'Factory' },
  { id: 'racing_stripe', label: 'Stripe' },
  { id: 'expedition', label: 'Expedition' },
  { id: 'stealth_matte', label: 'Matte' },
];
const COCKPIT_THEMES: { id: CockpitThemeId; label: string }[] = [
  { id: 'night_glass', label: 'Night Glass' },
  { id: 'amber_analog', label: 'Warm Amber' },
  { id: 'arctic_slate', label: 'Arctic Slate' },
];

export const HangarModal: React.FC<HangarModalProps> = ({
  selectedId,
  customizations,
  onSelect,
  onUpdateCustomization,
  onViewModeChange,
  onLaunchFlight,
  onClose,
}) => {
  const [tab, setTab] = useState<'specs' | 'customize' | 'compare'>('specs');
  const [viewMode, setViewMode] = useState<HangarViewMode>('orbit');

  const current = AIRCRAFT_CATALOG.find((a) => a.id === selectedId) ?? AIRCRAFT_CATALOG[0];
  const custom = customizations[current.id] ?? {
    primaryHex: `#${current.primaryColor.toString(16).padStart(6, '0')}`,
    accentHex: `#${current.accentColor.toString(16).padStart(6, '0')}`,
    livery: 'factory' as LiveryStyleId,
    registration: 'N22-SF',
    cockpitTheme: 'night_glass' as CockpitThemeId,
  };

  const statRows = [
    { label: 'Max Airspeed', value: `${current.maxSpeedKts} KTS`, pct: Math.min(100, (current.maxSpeedKts / 650) * 100) },
    { label: 'Climb Rate', value: `${current.climbRateFpm.toLocaleString()} FPM`, pct: Math.min(100, (current.climbRateFpm / 11000) * 100) },
    { label: 'Roll Agility', value: `${current.rollRateDegPerSec}°/s`, pct: Math.min(100, (current.rollRateDegPerSec / 180) * 100) },
    { label: 'Stall Speed', value: `${current.stallSpeedKts} KTS`, pct: Math.min(100, (current.stallSpeedKts / 120) * 100) },
  ];

  const handleViewToggle = (mode: HangarViewMode) => {
    setViewMode(mode);
    onViewModeChange(mode);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex items-stretch justify-between p-3 sm:p-6">
      {/* Left Panel — leaves the center/right live 3D aircraft showcase open */}
      <div className="pointer-events-auto flex w-full max-w-md flex-col justify-between overflow-y-auto rounded-2xl border border-white/12 bg-[#090f1b]/95 p-5">
        <div>
          <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
            <div>
              <h2 className="font-display text-xl font-bold tracking-wide text-white">Aircraft Hangar</h2>
              <p className="mt-0.5 text-xs text-slate-400">Drag 3D viewport to orbit · Scroll to zoom</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-white/30"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
          </div>

          {/* Aircraft Selection */}
          <div className="mt-3 flex flex-col gap-1.5">
            {AIRCRAFT_CATALOG.map((aircraft) => {
              const active = aircraft.id === current.id;
              return (
                <button
                  key={aircraft.id}
                  type="button"
                  onClick={() => onSelect(aircraft.id)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-sky-400/60 bg-sky-950/50 text-white'
                      : 'border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div>
                    <div className="font-display text-sm font-semibold">{aircraft.name}</div>
                    <div className="text-[11px] text-slate-400">{aircraft.role}</div>
                  </div>
                  {active && <Check className="h-4 w-4 text-sky-400" />}
                </button>
              );
            })}
          </div>

          {/* Section Tabs */}
          <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-lg bg-slate-900/90 p-1">
            <button
              type="button"
              onClick={() => setTab('specs')}
              className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
                tab === 'specs' ? 'bg-sky-500/25 text-sky-200' : 'text-slate-400 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Specs</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('customize')}
              className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
                tab === 'customize' ? 'bg-sky-500/25 text-sky-200' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              <span>Livery</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('compare')}
              className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
                tab === 'compare' ? 'bg-sky-500/25 text-sky-200' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              <span>Compare</span>
            </button>
          </div>

          {/* TAB: SPECS */}
          {tab === 'specs' && (
            <div className="mt-4">
              <div className="flex items-baseline justify-between">
                <h3 className="font-display text-base font-semibold text-white">{current.name}</h3>
                <span className="font-mono-tabular text-xs text-sky-400">{current.designation}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{current.description}</p>

              <div className="mt-3.5 flex flex-col gap-2">
                {statRows.map((row) => (
                  <div key={row.label}>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-400">{row.label}</span>
                      <span className="font-mono-tabular text-slate-200">{row.value}</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full rounded-full bg-sky-400" style={{ width: `${row.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-3.5 flex items-center justify-between text-xs text-slate-400">
                <span>Span: {current.wingSpanM} m</span>
                <span>·</span>
                <span>Mass: {current.massKg.toLocaleString()} kg</span>
                <span>·</span>
                <span>{current.twinEngine ? 'Twin Jet' : 'Single Jet'}</span>
              </div>
            </div>
          )}

          {/* TAB: CUSTOMIZE LIVERY */}
          {tab === 'customize' && (
            <div className="mt-4 flex flex-col gap-3.5 text-xs">
              <div>
                <div className="mb-1.5 font-medium text-slate-400">Primary Hull Color</div>
                <div className="flex gap-2">
                  {PRIMARY_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onUpdateCustomization(current.id, { primaryHex: hex })}
                      className={`h-7 w-7 rounded-md border-2 transition-transform ${
                        custom.primaryHex === hex ? 'scale-110 border-sky-400' : 'border-white/20'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Primary ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 font-medium text-slate-400">Accent Stripe Color</div>
                <div className="flex gap-2">
                  {ACCENT_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onUpdateCustomization(current.id, { accentHex: hex })}
                      className={`h-7 w-7 rounded-md border-2 transition-transform ${
                        custom.accentHex === hex ? 'scale-110 border-white' : 'border-white/20'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Accent ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 font-medium text-slate-400">Livery Style</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {LIVERIES.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => onUpdateCustomization(current.id, { livery: l.id })}
                      className={`rounded-lg border py-1.5 font-medium ${
                        custom.livery === l.id
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'border-white/10 bg-slate-900 text-slate-300'
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 font-medium text-slate-400">Tail Registration Marking</div>
                <input
                  type="text"
                  maxLength={8}
                  value={custom.registration}
                  onChange={(e) => onUpdateCustomization(current.id, { registration: e.target.value.toUpperCase() })}
                  className="w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-2 font-mono-tabular text-sm uppercase tracking-wider text-white outline-none focus:border-sky-400"
                  placeholder="N22-SF"
                />
              </div>

              <div>
                <div className="mb-1.5 font-medium text-slate-400">Cockpit Theme</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {COCKPIT_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onUpdateCustomization(current.id, { cockpitTheme: t.id })}
                      className={`rounded-lg border py-1.5 font-medium ${
                        custom.cockpitTheme === t.id
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'border-white/10 bg-slate-900 text-slate-300'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB: COMPARE */}
          {tab === 'compare' && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400">
                    <th className="py-1.5 font-medium">Metric</th>
                    {AIRCRAFT_CATALOG.map((a) => (
                      <th
                        key={a.id}
                        className={`py-1.5 text-right font-semibold ${
                          a.id === current.id ? 'text-sky-400' : 'text-slate-300'
                        }`}
                      >
                        {a.name.split(' ')[0]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="font-mono-tabular text-slate-200">
                  <tr className="border-b border-white/5">
                    <td className="py-2 font-sans text-slate-400">Max KTS</td>
                    {AIRCRAFT_CATALOG.map((a) => (
                      <td key={a.id} className="py-2 text-right">{a.maxSpeedKts}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-white/5">
                    <td className="py-2 font-sans text-slate-400">Stall KTS</td>
                    {AIRCRAFT_CATALOG.map((a) => (
                      <td key={a.id} className="py-2 text-right">{a.stallSpeedKts}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-white/5">
                    <td className="py-2 font-sans text-slate-400">Climb FPM</td>
                    {AIRCRAFT_CATALOG.map((a) => (
                      <td key={a.id} className="py-2 text-right">{a.climbRateFpm}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-white/5">
                    <td className="py-2 font-sans text-slate-400">Roll °/s</td>
                    {AIRCRAFT_CATALOG.map((a) => (
                      <td key={a.id} className="py-2 text-right">{a.rollRateDegPerSec}</td>
                    ))}
                  </tr>
                  <tr className="border-b border-white/5">
                    <td className="py-2 font-sans text-slate-400">Mass kg</td>
                    {AIRCRAFT_CATALOG.map((a) => (
                      <td key={a.id} className="py-2 text-right">{a.massKg}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2 font-sans text-slate-400">Engines</td>
                    {AIRCRAFT_CATALOG.map((a) => (
                      <td key={a.id} className="py-2 text-right font-sans">{a.twinEngine ? 'Twin' : 'Single'}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onLaunchFlight}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Fly {current.name}</span>
        </button>
      </div>

      {/* Top-Right Hangar Camera View Toggle (Exterior Orbit / Cockpit Preview) */}
      <div className="pointer-events-auto hidden h-fit items-center gap-1.5 rounded-xl border border-white/12 bg-[#090f1b]/90 p-1.5 text-xs sm:flex">
        <Eye className="ml-1.5 h-3.5 w-3.5 text-sky-400" />
        <button
          type="button"
          onClick={() => handleViewToggle('orbit')}
          className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
            viewMode === 'orbit' ? 'bg-sky-500/25 text-sky-200' : 'text-slate-300 hover:text-white'
          }`}
        >
          Exterior
        </button>
        <button
          type="button"
          onClick={() => handleViewToggle('cockpit')}
          className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
            viewMode === 'cockpit' ? 'bg-sky-500/25 text-sky-200' : 'text-slate-300 hover:text-white'
          }`}
        >
          Cockpit
        </button>
      </div>
    </div>
  );
};
