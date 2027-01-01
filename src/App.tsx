import { useCallback, useEffect, useRef, useState } from 'react';
import { AboutModal } from './components/AboutModal';
import { CockpitRainOverlay } from './components/CockpitRainOverlay';
import { FlightHUD } from './components/FlightHUD';
import { FlightModesModal } from './components/FlightModesModal';
import { HangarModal } from './components/HangarModal';
import { MainMenu } from './components/MainMenu';
import { MobileControls } from './components/MobileControls';
import { PauseCrashOverlay } from './components/PauseCrashOverlay';
import { SettingsModal } from './components/SettingsModal';
import { AircraftManager } from './game/AircraftManager';
import { GameManager } from './game/GameManager';
import { DEFAULT_SAVE, SaveSystem } from './game/SaveSystem';
import {
  AircraftCustomization,
  CameraMode,
  FlightHandlingMode,
  FlightTelemetry,
  GameModeId,
  GameScreen,
  GameSettings,
  HangarViewMode,
  SaveData,
  WeatherPresetId,
  WingmanFormation,
} from './game/types';

const INITIAL_TELEMETRY: FlightTelemetry = {
  airspeedKts: 0,
  groundSpeedKts: 0,
  mach: 0,
  altitudeFt: 23,
  aglFt: 0,
  headingDeg: 0,
  verticalSpeedFpm: 0,
  pitchDeg: 0,
  rollDeg: 0,
  aoaDeg: 0,
  gForce: 1,
  throttlePct: 0,
  engineRpmPct: 0,
  engineState: 'RUNNING',
  gearDown: true,
  gearTransition: 1,
  flapsOn: false,
  brakesOn: true,
  onGround: true,
  stallWarning: false,
  overspeedWarning: false,
  windSpeedKts: 8,
  windDirDeg: 240,
  timeOfDayHours: 10,
  cameraMode: 'chase',
  fps: 60,
  crashed: false,
  crashReason: '',
  handlingMode: 'cruise',
  autopilot: {
    master: false,
    altHold: false,
    hdgHold: false,
    spdHold: false,
    vsHold: false,
    wingLevel: true,
    targetAltFt: 1500,
    targetHdgDeg: 0,
    targetSpdKts: 220,
    targetVsFpm: 0,
  },
  weatherPreset: 'clear',
  rainIntensity: 0,
  cloudCoverage: 0.42,
  turbulenceLevel: 0,
  waterProximityFactor: 0,
  vaporIntensity: 0,
  wingmanEnabled: false,
  wingmanFormation: 'echelon_right',
  wingmanDistanceM: 42,
  wingmanActualDistM: 0,
  wingmanSpeedKts: 0,
  fovDeg: 64,
  modeId: 'free_flight',
  objectiveText: 'Runway 36 · Ready for departure',
  objectiveProgress: 0,
  waypointsCleared: 0,
  waypointsTotal: 0,
  distanceToTargetNm: 0,
  bearingToTargetDeg: 0,
  missionComplete: false,
  missionTimeSec: 0,
  landingScore: null,
};

const WEATHER_ORDER: WeatherPresetId[] = ['clear', 'golden_hour', 'overcast_wind', 'storm', 'night_clear'];

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<GameManager | null>(null);

  const [screen, setScreen] = useState<GameScreen>('menu');
  const [modesTab, setModesTab] = useState<'modes' | 'training'>('modes');
  const [settingsReturnScreen, setSettingsReturnScreen] = useState<GameScreen>('menu');
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [completeDismissed, setCompleteDismissed] = useState(false);
  const [telemetry, setTelemetry] = useState<FlightTelemetry>(INITIAL_TELEMETRY);
  const [saveData, setSaveData] = useState<SaveData>(() => SaveSystem.load() ?? DEFAULT_SAVE);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [lastModeArgs, setLastModeArgs] = useState<{ mode: GameModeId; airborne: boolean }>({
    mode: 'free_flight',
    airborne: false,
  });

  useEffect(() => {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
    setIsTouchDevice(Boolean(coarse));
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const manager = new GameManager(mount, {
      onTelemetry: (t) => {
        setTelemetry(t);
      },
      onPauseRequested: () => {
        setScreen((prev) => {
          if (prev === 'playing') {
            manager.setPaused(true);
            return 'paused';
          }
          if (prev === 'paused') {
            manager.setPaused(false);
            return 'playing';
          }
          return prev;
        });
      },
      onAudioToggleRequested: (muted) => {
        setSaveData((prev) => ({
          ...prev,
          settings: { ...prev.settings, muted },
        }));
      },
    });
    gameRef.current = manager;
    setSaveData({ ...manager.saveData });

    return () => {
      manager.dispose();
      gameRef.current = null;
    };
  }, []);

  // Track flight hours while airborne
  useEffect(() => {
    if (screen !== 'playing' || telemetry.onGround) return;
    const timer = window.setInterval(() => {
      const gm = gameRef.current;
      if (!gm) return;
      gm.saveData.totalFlightMinutes += 0.25;
      SaveSystem.save(gm.saveData);
      setSaveData({ ...gm.saveData });
    }, 15000);
    return () => window.clearInterval(timer);
  }, [screen, telemetry.onGround]);

  const startMission = useCallback((modeId: GameModeId, airborne = false) => {
    const gm = gameRef.current;
    if (!gm) return;
    setLastModeArgs({ mode: modeId, airborne });
    setCompleteDismissed(false);
    gm.startMission(modeId, airborne);
    setScreen('playing');
  }, []);

  const handleSelectAircraft = useCallback((id: string) => {
    const gm = gameRef.current;
    if (!gm) return;
    gm.selectAircraft(id);
    setSaveData({ ...gm.saveData });
  }, []);

  const handleUpdateCustomization = useCallback((id: string, patch: Partial<AircraftCustomization>) => {
    const gm = gameRef.current;
    if (!gm) return;
    gm.updateAircraftCustomization(id, patch);
    setSaveData({ ...gm.saveData, customizations: { ...gm.saveData.customizations } });
  }, []);

  const handleHangarViewMode = useCallback((mode: HangarViewMode) => {
    gameRef.current?.setHangarViewMode(mode);
  }, []);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    const gm = gameRef.current;
    if (!gm) return;
    gm.applySettings(next, false);
    setSaveData({ ...gm.saveData });
  }, []);

  const handlePause = useCallback(() => {
    const gm = gameRef.current;
    if (!gm) return;
    gm.setPaused(true);
    setScreen('paused');
  }, []);

  const handleResume = useCallback(() => {
    const gm = gameRef.current;
    if (!gm) return;
    if (telemetry.missionComplete) {
      setCompleteDismissed(true);
    }
    gm.setPaused(false);
    setScreen('playing');
  }, [telemetry.missionComplete]);

  const handleReturnMenu = useCallback(() => {
    const gm = gameRef.current;
    if (!gm) return;
    gm.returnToMenu();
    setSaveData({ ...gm.saveData });
    setScreen('menu');
  }, []);

  const handleCycleWeather = useCallback(() => {
    const gm = gameRef.current;
    if (!gm) return;
    const curr = gm.saveData.settings.weatherPreset;
    const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(curr) + 1) % WEATHER_ORDER.length];
    gm.setWeatherPreset(next, false);
    setSaveData({ ...gm.saveData });
  }, []);

  const handleToggleMute = useCallback(() => {
    const gm = gameRef.current;
    if (!gm) return;
    const nextSettings = { ...gm.saveData.settings, muted: !gm.saveData.settings.muted };
    gm.applySettings(nextSettings, true);
    setSaveData({ ...gm.saveData });
  }, []);

  const handleSetHandlingMode = useCallback((mode: FlightHandlingMode) => {
    gameRef.current?.setHandlingMode(mode);
  }, []);

  const handleSetWingman = useCallback((enabled: boolean, formation?: WingmanFormation, distanceM?: number) => {
    const gm = gameRef.current;
    if (!gm) return;
    gm.setWingmanConfig(enabled, formation, distanceM);
    setSaveData({ ...gm.saveData });
  }, []);

  const selectedAircraft = AircraftManager.getSpec(saveData.selectedAircraftId);
  const showMobileControls =
    screen === 'playing' &&
    !telemetry.crashed &&
    (saveData.settings.showTouchControls === 'always' ||
      (saveData.settings.showTouchControls === 'auto' && isTouchDevice));

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#070b12]">
      {/* Isolated WebGL 2 Viewport Container */}
      <div ref={canvasMountRef} className="fixed inset-0 h-full w-full" />

      {/* Cockpit Glass Rain Droplet & Streak Overlay (active only in cockpit rain) */}
      <CockpitRainOverlay
        active={screen === 'playing' && telemetry.cameraMode === 'cockpit'}
        rainIntensity={telemetry.rainIntensity}
        airspeedKts={telemetry.airspeedKts}
        rollDeg={telemetry.rollDeg}
        windSpeedKts={telemetry.windSpeedKts}
      />

      {/* Title Screen */}
      {screen === 'menu' && (
        <MainMenu
          selectedAircraft={selectedAircraft}
          totalFlightMinutes={saveData.totalFlightMinutes}
          onQuickFly={() => startMission('free_flight', false)}
          onOpenModes={() => {
            setModesTab('modes');
            setScreen('training');
          }}
          onOpenHangar={() => {
            gameRef.current?.setHangarPreview(true, 'orbit');
            setScreen('hangar');
          }}
          onOpenTraining={() => {
            setModesTab('training');
            setScreen('training');
          }}
          onOpenSettings={() => {
            setSettingsReturnScreen('menu');
            setScreen('settings');
          }}
          onOpenAbout={() => setScreen('about')}
        />
      )}

      {/* Aircraft Hangar (Live 3D Preview + Livery Customization + Compare) */}
      {screen === 'hangar' && (
        <HangarModal
          selectedId={saveData.selectedAircraftId}
          customizations={saveData.customizations}
          onSelect={handleSelectAircraft}
          onUpdateCustomization={handleUpdateCustomization}
          onViewModeChange={handleHangarViewMode}
          onLaunchFlight={() => startMission('free_flight', false)}
          onClose={() => {
            gameRef.current?.setHangarPreview(false);
            setScreen('menu');
          }}
        />
      )}

      {/* Flight Modes, Training & Challenges Selector */}
      {screen === 'training' && (
        <FlightModesModal
          initialTab={modesTab}
          saveData={saveData}
          onStartMode={startMission}
          onClose={() => setScreen('menu')}
        />
      )}

      {/* Settings Modal */}
      {screen === 'settings' && (
        <SettingsModal
          settings={saveData.settings}
          onChange={handleSettingsChange}
          onClose={() => setScreen(settingsReturnScreen)}
        />
      )}

      {/* About Modal */}
      {screen === 'about' && <AboutModal onClose={() => setScreen('menu')} />}

      {/* Active Flight HUD */}
      {(screen === 'playing' || screen === 'paused') && (
        <FlightHUD
          telemetry={telemetry}
          muted={saveData.settings.muted}
          weatherPreset={saveData.settings.weatherPreset}
          hudCollapsed={hudCollapsed}
          onToggleCollapse={() => setHudCollapsed((c) => !c)}
          onToggleGear={() => gameRef.current?.input.triggerAction('toggleGear')}
          onToggleFlaps={() => gameRef.current?.input.triggerAction('toggleFlaps')}
          onToggleEngine={() => gameRef.current?.input.triggerAction('toggleEngine')}
          onCycleCamera={() => gameRef.current?.input.triggerAction('cycleCamera')}
          onSelectCamera={(mode: CameraMode) => gameRef.current?.setCameraMode(mode)}
          onCycleWeather={handleCycleWeather}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onSetHandlingMode={handleSetHandlingMode}
          onToggleApMaster={() => gameRef.current?.toggleAutopilotMaster()}
          onToggleApMode={(m) => gameRef.current?.toggleAutopilotMode(m)}
          onAdjustApTarget={(f, d) => gameRef.current?.adjustAutopilotTarget(f, d)}
          onSetWingman={handleSetWingman}
        />
      )}

      {/* Mobile / Touch Virtual Controls */}
      {showMobileControls && gameRef.current && (
        <MobileControls
          input={gameRef.current.input}
          throttlePct={telemetry.throttlePct}
          gearDown={telemetry.gearDown}
          onToggleGear={() => gameRef.current?.input.triggerAction('toggleGear')}
          onCycleCamera={() => gameRef.current?.input.triggerAction('cycleCamera')}
          onPause={handlePause}
        />
      )}

      {/* Pause / Mission Complete / Crash Overlay */}
      {(screen === 'playing' || screen === 'paused') && (
        <PauseCrashOverlay
          telemetry={{
            ...telemetry,
            missionComplete: telemetry.missionComplete && !completeDismissed,
          }}
          isPaused={screen === 'paused'}
          onResume={handleResume}
          onRestart={() => startMission(lastModeArgs.mode, lastModeArgs.airborne)}
          onOpenSettings={() => {
            setSettingsReturnScreen('paused');
            setScreen('settings');
          }}
          onMainMenu={handleReturnMenu}
        />
      )}
    </div>
  );
}
