import React from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  CameraMode,
  EffectsQuality,
  FlightHandlingMode,
  GameSettings,
  GraphicsQuality,
  WeatherPresetId,
} from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

const WEATHER_OPTIONS: { id: WeatherPresetId; label: string }[] = [
  { id: 'clear', label: 'Clear Skies' },
  { id: 'golden_hour', label: 'Golden Hour' },
  { id: 'overcast_wind', label: 'Coastal Gale' },
  { id: 'storm', label: 'Storm & Rain' },
  { id: 'night_clear', label: 'Night Flight' },
];

const QUALITY_OPTIONS: { id: GraphicsQuality; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

const EFFECTS_OPTIONS: { id: EffectsQuality; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'low', label: 'Low' },
  { id: 'high', label: 'High' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onChange, onClose }) => {
  const update = (patch: Partial<GameSettings>) => {
    onChange({ ...settings, ...patch });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#040811]/75 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/12 bg-[#090f1b] p-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <h2 className="font-display text-xl font-bold tracking-wide text-white">Simulator Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-white/30"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Done</span>
          </button>
        </div>

        <div className="mt-5 flex flex-col gap-4 text-sm">
          {/* Weather Preset */}
          <div>
            <label className="block text-xs font-medium text-slate-400">Weather & Time Preset</label>
            <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              {WEATHER_OPTIONS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => update({ weatherPreset: w.id })}
                  className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                    settings.weatherPreset === w.id
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-white/10 bg-slate-900 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>

          {/* Graphics Quality */}
          <div>
            <label className="block text-xs font-medium text-slate-400">Graphics Quality & Pixel Ratio</label>
            <div className="mt-2 grid grid-cols-5 gap-1.5">
              {QUALITY_OPTIONS.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => update({ graphicsQuality: q.id })}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    settings.graphicsQuality === q.id
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-white/10 bg-slate-900 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          {/* Adaptive Effects Quality */}
          <div>
            <label className="block text-xs font-medium text-slate-400">Atmospheric Effects Quality</label>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {EFFECTS_OPTIONS.map((ef) => (
                <button
                  key={ef.id}
                  type="button"
                  onClick={() => update({ effectsQuality: ef.id })}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    settings.effectsQuality === ef.id
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-white/10 bg-slate-900 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {ef.label}
                </button>
              ))}
            </div>
          </div>

          {/* Sliders: Sensitivity, Volume, Field of View */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Flight Control Sensitivity</span>
                <span className="font-mono-tabular text-slate-200">{settings.sensitivity.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.6}
                step={0.1}
                value={settings.sensitivity}
                onChange={(e) => update({ sensitivity: Number(e.target.value) })}
                className="mt-2 w-full accent-sky-400"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Audio Master Volume</span>
                <span className="font-mono-tabular text-slate-200">{Math.round(settings.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) => update({ masterVolume: Number(e.target.value) })}
                className="mt-2 w-full accent-sky-400"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Camera Field of View Offset</span>
                <span className="font-mono-tabular text-slate-200">
                  {settings.fovOffsetDeg >= 0 ? '+' : ''}
                  {settings.fovOffsetDeg}°
                </span>
              </div>
              <input
                type="range"
                min={-10}
                max={15}
                step={1}
                value={settings.fovOffsetDeg}
                onChange={(e) => update({ fovOffsetDeg: Number(e.target.value) })}
                className="mt-2 w-full accent-sky-400"
              />
            </div>
          </div>

          {/* Toggles */}
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                const next: FlightHandlingMode = settings.flightHandlingMode === 'cruise' ? 'fighter' : 'cruise';
                update({ flightHandlingMode: next });
              }}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs"
            >
              <span className="text-slate-300">Default Flight Mode</span>
              <span className="font-semibold uppercase text-sky-400">{settings.flightHandlingMode}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const order: CameraMode[] = ['chase', 'cockpit', 'free'];
                const idx = order.indexOf(settings.preferredCamera === 'cinematic' ? 'chase' : settings.preferredCamera);
                update({ preferredCamera: order[(idx + 1) % order.length] });
              }}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs"
            >
              <span className="text-slate-300">Preferred Camera</span>
              <span className="font-semibold uppercase text-sky-400">{settings.preferredCamera}</span>
            </button>

            <button
              type="button"
              onClick={() => update({ autopilotDefaultWingLevel: !settings.autopilotDefaultWingLevel })}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs"
            >
              <span className="text-slate-300">AP Wing Leveler</span>
              <span className={settings.autopilotDefaultWingLevel ? 'font-semibold text-emerald-400' : 'text-slate-500'}>
                {settings.autopilotDefaultWingLevel ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => update({ wingmanEnabled: !settings.wingmanEnabled })}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs"
            >
              <span className="text-slate-300">Wingman Companion</span>
              <span className={settings.wingmanEnabled ? 'font-semibold text-sky-400' : 'text-slate-500'}>
                {settings.wingmanEnabled ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => update({ invertPitch: !settings.invertPitch })}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs"
            >
              <span className="text-slate-300">Invert Pitch Axis</span>
              <span className={settings.invertPitch ? 'font-semibold text-sky-400' : 'text-slate-500'}>
                {settings.invertPitch ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => update({ dynamicDayCycle: !settings.dynamicDayCycle })}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs"
            >
              <span className="text-slate-300">Dynamic Day/Night</span>
              <span className={settings.dynamicDayCycle ? 'font-semibold text-sky-400' : 'text-slate-500'}>
                {settings.dynamicDayCycle ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => update({ muted: !settings.muted })}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs"
            >
              <span className="text-slate-300">Mute Web Audio</span>
              <span className={settings.muted ? 'font-semibold text-amber-400' : 'text-slate-500'}>
                {settings.muted ? 'MUTED' : 'ACTIVE'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const order: ('auto' | 'always' | 'off')[] = ['auto', 'always', 'off'];
                const next = order[(order.indexOf(settings.showTouchControls) + 1) % order.length];
                update({ showTouchControls: next });
              }}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2.5 text-xs"
            >
              <span className="text-slate-300">Touch Controls</span>
              <span className="font-semibold uppercase text-sky-400">{settings.showTouchControls}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
