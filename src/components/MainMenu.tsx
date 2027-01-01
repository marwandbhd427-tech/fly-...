import React from 'react';
import { Compass, Info, Plane, Play, Settings, ShieldCheck } from 'lucide-react';
import { AircraftSpec } from '../game/types';

interface MainMenuProps {
  selectedAircraft: AircraftSpec;
  totalFlightMinutes: number;
  onQuickFly: () => void;
  onOpenModes: () => void;
  onOpenHangar: () => void;
  onOpenTraining: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  selectedAircraft,
  totalFlightMinutes,
  onQuickFly,
  onOpenModes,
  onOpenHangar,
  onOpenTraining,
  onOpenSettings,
  onOpenAbout,
}) => {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 sm:p-10">
      {/* Subtle left-side scrim so text stays razor-sharp against any sky time */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-full max-w-xl bg-gradient-to-r from-[#060b14]/88 via-[#060b14]/55 to-transparent" />

      {/* Top Brand Lockup */}
      <div className="relative z-10 flex items-start justify-between">
        <div className="pointer-events-auto max-w-md">
          {/* Bespoke Inline SVG Title Lockup */}
          <svg
            viewBox="0 0 380 68"
            className="h-14 w-auto sm:h-16"
            role="img"
            aria-label="PROJECT SKYFORCE"
          >
            <path
              d="M 6 38 L 44 24 L 30 38 L 44 50 Z"
              fill="#38bdf8"
            />
            <line x1="6" y1="56" x2="220" y2="56" stroke="#38bdf8" strokeOpacity="0.45" strokeWidth="1.5" />
            <text
              x="58"
              y="22"
              fill="#94a3b8"
              fontSize="11"
              fontWeight="600"
              letterSpacing="5"
              fontFamily="Chakra Petch, sans-serif"
            >
              OPEN-WORLD FLIGHT SIMULATOR
            </text>
            <text
              x="58"
              y="48"
              fill="#f8fafc"
              fontSize="28"
              fontWeight="700"
              letterSpacing="2.5"
              fontFamily="Chakra Petch, sans-serif"
            >
              PROJECT SKYFORCE
            </text>
          </svg>

          <div className="mt-3 flex items-center gap-2.5 text-xs text-slate-300">
            <span>{selectedAircraft.name}</span>
            <span className="text-slate-600">·</span>
            <span>Skyforce Coastal Airfield</span>
            {totalFlightMinutes > 0 && (
              <>
                <span className="text-slate-600">·</span>
                <span className="font-mono-tabular">{totalFlightMinutes.toFixed(1)} min logged</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Navigation Stack (Left Column, leaving 65%+ viewport open to live 3D aircraft) */}
      <div className="relative z-10 my-auto flex w-full max-w-xs flex-col gap-2.5 pointer-events-auto">
        <button
          type="button"
          onClick={onQuickFly}
          className="flex items-center justify-between rounded-xl border border-sky-400/50 bg-sky-500 px-5 py-3.5 text-left text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap shrink-0"
        >
          <span className="flex items-center gap-2.5">
            <Play className="h-4 w-4 fill-current" />
            <span>Play · Free Flight</span>
          </span>
          <span className="font-mono-tabular text-xs opacity-75">RUNWAY 36</span>
        </button>

        <button
          type="button"
          onClick={onOpenModes}
          className="flex items-center gap-3 rounded-xl border border-white/12 bg-[#0b1220]/90 px-4 py-3 text-left text-sm font-medium text-slate-100 transition-colors hover:border-sky-400/45 hover:bg-[#111c30] whitespace-nowrap shrink-0"
        >
          <Compass className="h-4 w-4 text-sky-400" />
          <span>Flight Modes & Challenges</span>
        </button>

        <button
          type="button"
          onClick={onOpenHangar}
          className="flex items-center justify-between rounded-xl border border-white/12 bg-[#0b1220]/90 px-4 py-3 text-left text-sm font-medium text-slate-100 transition-colors hover:border-sky-400/45 hover:bg-[#111c30] whitespace-nowrap shrink-0"
        >
          <span className="flex items-center gap-3">
            <Plane className="h-4 w-4 text-sky-400" />
            <span>Aircraft Hangar</span>
          </span>
          <span className="text-xs text-slate-400">{selectedAircraft.name}</span>
        </button>

        <button
          type="button"
          onClick={onOpenTraining}
          className="flex items-center gap-3 rounded-xl border border-white/12 bg-[#0b1220]/90 px-4 py-3 text-left text-sm font-medium text-slate-100 transition-colors hover:border-sky-400/45 hover:bg-[#111c30] whitespace-nowrap shrink-0"
        >
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Flight Training</span>
        </button>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#0b1220]/90 px-4 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/30 hover:bg-[#111c30] whitespace-nowrap shrink-0"
          >
            <Settings className="h-3.5 w-3.5 text-slate-400" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={onOpenAbout}
            className="flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#0b1220]/90 px-4 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/30 hover:bg-[#111c30] whitespace-nowrap shrink-0"
          >
            <Info className="h-3.5 w-3.5 text-slate-400" />
            <span>About</span>
          </button>
        </div>
      </div>

      {/* Bottom Flat Control Hint Line */}
      <div className="relative z-10 flex items-center justify-between text-xs text-slate-300/90">
        <div className="rounded-lg border border-white/10 bg-[#080e18]/84 px-3.5 py-2 font-mono-tabular tracking-wide">
          W/S Pitch · A/D Roll · Q/E Yaw · Shift/Ctrl Throttle · G Gear · C Camera · Space Pause
        </div>
      </div>
    </div>
  );
};
