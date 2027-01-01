import React from 'react';
import { Award, Home, Play, RotateCcw, Settings } from 'lucide-react';
import { FlightTelemetry } from '../game/types';

interface PauseCrashOverlayProps {
  telemetry: FlightTelemetry;
  isPaused: boolean;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onMainMenu: () => void;
}

export const PauseCrashOverlay: React.FC<PauseCrashOverlayProps> = ({
  telemetry,
  isPaused,
  onResume,
  onRestart,
  onOpenSettings,
  onMainMenu,
}) => {
  if (!isPaused && !telemetry.crashed && !telemetry.missionComplete) {
    return null;
  }

  const isCrash = telemetry.crashed;
  const isComplete = telemetry.missionComplete && !isCrash;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040811]/72 p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#090f1b] p-6 text-center">
        {isCrash ? (
          <>
            <div className="font-display text-2xl font-bold tracking-wide text-red-400">Aircraft Impact</div>
            <p className="mt-2 text-xs text-slate-300">{telemetry.crashReason || 'Terrain collision detected.'}</p>
          </>
        ) : isComplete ? (
          <>
            <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
              <Award className="h-5 w-5" />
            </div>
            <div className="font-display text-2xl font-bold tracking-wide text-emerald-300">Objective Complete</div>
            <p className="mt-1.5 text-xs text-slate-200">{telemetry.objectiveText}</p>
            <div className="mt-3 flex justify-center gap-4 font-mono-tabular text-xs text-slate-400">
              <span>Time: {telemetry.missionTimeSec.toFixed(1)}s</span>
              {telemetry.landingScore !== null && <span>Grade: {telemetry.landingScore}/100</span>}
            </div>
          </>
        ) : (
          <>
            <div className="font-display text-2xl font-bold tracking-wide text-white">Simulation Paused</div>
            <p className="mt-1 text-xs text-slate-400">
              {telemetry.modeId.replace('_', ' ')} · {Math.round(telemetry.altitudeFt)} FT ·{' '}
              {Math.round(telemetry.airspeedKts)} KTS
            </p>
          </>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          {!isCrash && isPaused && (
            <button
              type="button"
              onClick={onResume}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-sky-400"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Resume Flight</span>
            </button>
          )}

          {isComplete && !isPaused && (
            <button
              type="button"
              onClick={onResume}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Continue Flying</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRestart}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-100 hover:border-sky-400/50"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Restart Mission</span>
          </button>

          {!isCrash && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-white/30"
            >
              <Settings className="h-4 w-4" />
              <span>Settings & Weather</span>
            </button>
          )}

          <button
            type="button"
            onClick={onMainMenu}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-transparent px-4 py-2.5 text-xs font-medium text-slate-400 hover:border-white/25 hover:text-white"
          >
            <Home className="h-3.5 w-3.5" />
            <span>Return to Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
};
