import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CloudFog,
  Compass,
  Gauge,
  MapPin,
  PlaneLanding,
  PlaneTakeoff,
  Route,
  Timer,
  Waves,
  Wind,
} from 'lucide-react';
import { GameModeId, SaveData } from '../game/types';

interface FlightModesModalProps {
  initialTab: 'modes' | 'training';
  saveData: SaveData;
  onStartMode: (modeId: GameModeId, airborne?: boolean) => void;
  onClose: () => void;
}

interface ModeCardDef {
  id: GameModeId;
  title: string;
  desc: string;
  cta: string;
  color: string;
  icon: React.ReactNode;
  badge?: string | null;
}

export const FlightModesModal: React.FC<FlightModesModalProps> = ({
  initialTab,
  saveData,
  onStartMode,
  onClose,
}) => {
  const [tab, setTab] = useState<'modes' | 'training' | 'challenges'>(
    initialTab === 'training' ? 'training' : 'modes'
  );

  const isDone = (id: GameModeId) => saveData.completedModes.includes(id);

  const trainingModes: ModeCardDef[] = [
    {
      id: 'takeoff_practice',
      title: 'Takeoff Practice',
      desc: 'Start cold on Runway 36. Spool turbine, rotate cleanly, climb above 450 FT, and retract gear.',
      cta: 'Start Takeoff',
      color: 'emerald',
      icon: <PlaneTakeoff className="h-4 w-4 text-emerald-400" />,
    },
    {
      id: 'landing_practice',
      title: 'Landing Practice',
      desc: '3-mile final approach to Runway 36. Lower gear, manage speed, flare smoothly, and stop.',
      cta: 'Start Approach',
      color: 'amber',
      icon: <PlaneLanding className="h-4 w-4 text-amber-400" />,
      badge: saveData.bestLandingScore !== null ? `Best ${saveData.bestLandingScore}/100` : null,
    },
    {
      id: 'cruise_training',
      title: 'Cruise Training',
      desc: 'Practice smooth stabilized flight in Cruise Mode: hold 1,550–2,050 FT, 195–265 KTS, wings level.',
      cta: 'Start Cruise Drill',
      color: 'sky',
      icon: <Wind className="h-4 w-4 text-sky-400" />,
    },
    {
      id: 'autopilot_training',
      title: 'Autopilot Training',
      desc: 'Engage AP (P) with Altitude Hold and Heading Hold active and verify steady flight tracking.',
      cta: 'Start AP Training',
      color: 'cyan',
      icon: <Gauge className="h-4 w-4 text-cyan-400" />,
    },
    {
      id: 'low_altitude_practice',
      title: 'Low-Altitude Practice',
      desc: 'Skim safely across bay corridors and ocean spray gates below 90 FT without ditching.',
      cta: 'Start Low-Alt Run',
      color: 'teal',
      icon: <Waves className="h-4 w-4 text-teal-400" />,
    },
  ];

  const challengeModes: ModeCardDef[] = [
    {
      id: 'navigation_challenge',
      title: 'Navigation Challenge',
      desc: 'Timed 6-gate canyon and coastal route weaving past Aurora Ridge back to Runway 36.',
      cta: 'Start Course',
      color: 'cyan',
      icon: <Compass className="h-4 w-4 text-cyan-400" />,
      badge: saveData.bestNavTimeSec !== null ? `Best ${saveData.bestNavTimeSec}s` : null,
    },
    {
      id: 'cloud_navigation',
      title: 'Cloud Navigation (IFR)',
      desc: 'Navigate storm cloud decks at altitude using heading, bearing, and MFD attitude cues.',
      cta: 'Launch Storm IFR',
      color: 'indigo',
      icon: <CloudFog className="h-4 w-4 text-indigo-400" />,
    },
    {
      id: 'precision_landing',
      title: 'Precision Landing',
      desc: 'Crosswind gust approach to Runway 36. Scored tightly on sink rate and centerline offset.',
      cta: 'Start Precision Final',
      color: 'amber',
      icon: <PlaneLanding className="h-4 w-4 text-amber-400" />,
      badge: saveData.bestPrecisionScore !== null ? `Best ${saveData.bestPrecisionScore}/100` : null,
    },
    {
      id: 'time_trial',
      title: 'Time Trial Sprint',
      desc: 'Fighter Mode sprint through 6 technical high-speed ridge and canyon gates.',
      cta: 'Start Time Trial',
      color: 'rose',
      icon: <Timer className="h-4 w-4 text-rose-400" />,
      badge: saveData.bestTimeTrialSec !== null ? `Best ${saveData.bestTimeTrialSec}s` : null,
    },
  ];

  const activeList = tab === 'training' ? trainingModes : challengeModes;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040811]/75 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/12 bg-[#090f1b] p-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 className="font-display text-xl font-bold tracking-wide text-white">
              Flight Operations & Training
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {saveData.completedModes.length} missions completed · {saveData.landmarksVisited.length}/4 landmarks discovered
            </p>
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

        {/* Navigation Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-900 p-1 text-xs">
          {(['modes', 'training', 'challenges'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg py-2 font-semibold capitalize transition-colors ${
                tab === t ? 'bg-sky-500/25 text-sky-200' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t === 'modes' ? 'Open World' : t === 'training' ? 'Training (5)' : 'Challenges (4)'}
            </button>
          ))}
        </div>

        {tab === 'modes' && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {/* Free Flight */}
            <div className="flex flex-col justify-between rounded-xl border border-white/10 bg-slate-900/70 p-4">
              <div>
                <div className="flex items-center gap-2 font-display text-base font-semibold text-white">
                  <Wind className="h-4 w-4 text-sky-400" />
                  <span>Free Flight</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Open-world aviation across mountains, coastal bays, and two airfields with dynamic weather and optional wingman.
                </p>
              </div>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => onStartMode('free_flight', false)}
                  className="flex-1 rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Runway Start
                </button>
                <button
                  type="button"
                  onClick={() => onStartMode('free_flight', true)}
                  className="flex-1 rounded-lg border border-white/15 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:border-sky-400/50"
                >
                  Airborne Start
                </button>
              </div>
            </div>

            {/* Exploration */}
            <div className="flex flex-col justify-between rounded-xl border border-white/10 bg-slate-900/70 p-4">
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-display text-base font-semibold text-white">
                    <MapPin className="h-4 w-4 text-indigo-400" />
                    <span>Exploration Mode</span>
                  </div>
                  {isDone('exploration') && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Discover Mount Meridian Peak, Aurora Ridge Airstrip, Azure Cove, and Point Beacon Lighthouse.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onStartMode('exploration')}
                className="mt-4 w-full rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/30"
              >
                Launch Exploration ({saveData.landmarksVisited.length}/4)
              </button>
            </div>

            {/* Long Distance Cross-Island Flight */}
            <div className="flex flex-col justify-between rounded-xl border border-white/10 bg-slate-900/70 p-4 sm:col-span-2">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2 font-display text-base font-semibold text-white">
                    <Route className="h-4 w-4 text-emerald-400" />
                    <span>Long Distance Island Route</span>
                    {isDone('long_distance') && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    Multi-leg cruise flight linking Azure Cove, Aurora Ridge, Meridian North Pass, Lighthouse, and return to KISF.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onStartMode('long_distance')}
                  className="rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-4 py-2.5 text-xs font-semibold text-emerald-200 whitespace-nowrap shrink-0 hover:bg-emerald-500/30"
                >
                  Start Route
                </button>
              </div>
            </div>
          </div>
        )}

        {tab !== 'modes' && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {activeList.map((m) => (
              <div
                key={m.id}
                className="flex flex-col justify-between rounded-xl border border-white/10 bg-slate-900/70 p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-display text-base font-semibold text-white">
                      {m.icon}
                      <span>{m.title}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {m.badge && (
                        <span className="font-mono-tabular text-[11px] text-amber-300">{m.badge}</span>
                      )}
                      {isDone(m.id) && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{m.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onStartMode(m.id)}
                  className="mt-4 w-full rounded-lg border border-white/15 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:border-sky-400/50 hover:bg-sky-500/20"
                >
                  {m.cta}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
