import * as THREE from 'three';
import { AircraftController } from './AircraftController';
import { AircraftManager } from './AircraftManager';
import { AIRCRAFT_ASSET_REGISTRY, AssetManager } from './AssetManager';
import { AudioManager } from './AudioManager';
import { CameraManager } from './CameraManager';
import { FlightPhysics } from './FlightPhysics';
import { HUDManager, MissionSnapshot } from './HUDManager';
import { InputManager } from './InputManager';
import { buildAviationEnvironmentMap } from './MaterialLibrary';
import { SaveSystem } from './SaveSystem';
import { MAIN_AIRPORT, NORTH_AIRSTRIP, SETTLEMENTS } from './TerrainGenerator';
import { WeatherManager } from './WeatherManager';
import { WorldManager, WorldQualityConfig } from './WorldManager';
import { WingmanManager } from './WingmanManager';
import {
  AircraftCustomization,
  CameraMode,
  FlightHandlingMode,
  FlightTelemetry,
  GameModeId,
  GameSettings,
  GraphicsQuality,
  HangarViewMode,
  SaveData,
  Waypoint,
  WeatherPresetId,
  WingmanFormation,
} from './types';

function resolveWorldQuality(preset: GraphicsQuality, _isSoftwareGl: boolean): WorldQualityConfig {
  const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
  const eff: Exclude<GraphicsQuality, 'auto'> =
    preset === 'auto'
      ? isMobile
        ? 'medium'
        : 'high'
      : preset;

  switch (eff) {
    case 'low':
      return {
        terrainSegments: 168,
        oceanSegments: 68,
        coniferCount: 780,
        broadleafCount: 580,
        shrubCount: 440,
        rockCount: 120,
        cloudLayerCount: 48,
      };
    case 'medium':
      return {
        terrainSegments: 204,
        oceanSegments: 96,
        coniferCount: 1180,
        broadleafCount: 860,
        shrubCount: 680,
        rockCount: 180,
        cloudLayerCount: 62,
      };
    case 'ultra':
      return {
        terrainSegments: 256,
        oceanSegments: 148,
        coniferCount: 1950,
        broadleafCount: 1450,
        shrubCount: 1150,
        rockCount: 280,
        cloudLayerCount: 92,
      };
    case 'high':
    default:
      return {
        terrainSegments: 232,
        oceanSegments: 120,
        coniferCount: 1550,
        broadleafCount: 1150,
        shrubCount: 900,
        rockCount: 220,
        cloudLayerCount: 72,
      };
  }
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

const EXPLORATION_LANDMARKS: Waypoint[] = [
  { id: 'alpine_peak', name: 'Mount Meridian Peak', x: -950, y: 690, z: -2100, radius: 340, type: 'landmark' },
  { id: 'aurora_strip', name: 'Aurora Ridge Airstrip', x: NORTH_AIRSTRIP.x, y: 120, z: NORTH_AIRSTRIP.z, radius: 360, type: 'runway' },
  { id: 'azure_cove', name: 'Azure Cove Settlement', x: SETTLEMENTS[2].x, y: 110, z: SETTLEMENTS[2].z, radius: 320, type: 'landmark' },
  { id: 'lighthouse', name: 'Point Beacon Lighthouse', x: -960, y: 100, z: 880, radius: 300, type: 'landmark' },
];

const NAV_COURSE_GATES: Waypoint[] = [
  { id: 'gate_1', name: 'Departure Climb Gate', x: 0, y: 140, z: -950, radius: 55, type: 'ring' },
  { id: 'gate_2', name: 'Ridge Entry Gate', x: -450, y: 240, z: -1750, radius: 55, type: 'ring' },
  { id: 'gate_3', name: 'Canyon Turn Gate', x: 350, y: 290, z: -2450, radius: 55, type: 'ring' },
  { id: 'gate_4', name: 'Aurora Overflight Gate', x: 1450, y: 200, z: -2450, radius: 55, type: 'ring' },
  { id: 'gate_5', name: 'Azure Coast Gate', x: 1250, y: 150, z: -950, radius: 55, type: 'ring' },
  { id: 'gate_6', name: 'Final Approach Gate', x: 0, y: 115, z: 950, radius: 60, type: 'ring' },
];

const LOW_ALT_GATES: Waypoint[] = [
  { id: 'la_1', name: 'Bay Entry Skim', x: 1100, y: 22, z: 1200, radius: 95, type: 'ring' },
  { id: 'la_2', name: 'Lighthouse Pass', x: -960, y: 24, z: 1250, radius: 95, type: 'ring' },
  { id: 'la_3', name: 'West Reef Corridor', x: -1650, y: 22, z: -200, radius: 95, type: 'ring' },
  { id: 'la_4', name: 'North Cove Exit', x: -1200, y: 26, z: -1850, radius: 95, type: 'ring' },
];

const CLOUD_NAV_GATES: Waypoint[] = [
  { id: 'cn_1', name: 'Deck Entry Gate', x: -300, y: 580, z: -900, radius: 110, type: 'ring' },
  { id: 'cn_2', name: 'Stratus Waypoint', x: 750, y: 690, z: -2100, radius: 110, type: 'ring' },
  { id: 'cn_3', name: 'Meridian Break', x: -650, y: 740, z: -2850, radius: 110, type: 'ring' },
  { id: 'cn_4', name: 'Approach Descent', x: 0, y: 420, z: 1150, radius: 115, type: 'ring' },
];

const LONG_DIST_ROUTE: Waypoint[] = [
  { id: 'ld_1', name: 'Azure Cove Overflight', x: SETTLEMENTS[2].x, y: 420, z: SETTLEMENTS[2].z, radius: 340, type: 'landmark' },
  { id: 'ld_2', name: 'Aurora Ridge Airstrip', x: NORTH_AIRSTRIP.x, y: 460, z: NORTH_AIRSTRIP.z, radius: 380, type: 'landmark' },
  { id: 'ld_3', name: 'Meridian North Pass', x: -1350, y: 620, z: -2650, radius: 360, type: 'landmark' },
  { id: 'ld_4', name: 'Point Beacon Lighthouse', x: -960, y: 260, z: 880, radius: 340, type: 'landmark' },
  { id: 'ld_5', name: 'Return KISF Threshold', x: 0, y: 120, z: 420, radius: 320, type: 'runway' },
];

const TIME_TRIAL_GATES: Waypoint[] = [
  { id: 'tt_1', name: 'Launch Sprint Gate', x: 0, y: 115, z: -1150, radius: 60, type: 'ring' },
  { id: 'tt_2', name: 'West Ridge Chicane', x: -820, y: 210, z: -1950, radius: 60, type: 'ring' },
  { id: 'tt_3', name: 'Summit Dive Gate', x: -320, y: 310, z: -2750, radius: 60, type: 'ring' },
  { id: 'tt_4', name: 'East Canyon Straight', x: 960, y: 215, z: -2250, radius: 60, type: 'ring' },
  { id: 'tt_5', name: 'Coastal Turn Gate', x: 1450, y: 140, z: -850, radius: 60, type: 'ring' },
  { id: 'tt_6', name: 'Finish Pylon Gate', x: 0, y: 110, z: 650, radius: 65, type: 'ring' },
];

export class GameManager {
  public readonly isSoftwareGl: boolean;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly world: WorldManager;
  public readonly weather: WeatherManager;
  public readonly physics: FlightPhysics;
  public readonly aircraftController: AircraftController;
  public readonly wingman: WingmanManager;
  public readonly assetManager: AssetManager;
  public readonly cameraManager: CameraManager;
  public readonly input: InputManager;
  public readonly audio: AudioManager;

  public saveData: SaveData;
  public isPlaying = false;
  public isPaused = false;
  public isHangarPreview = false;
  public contextLost = false;

  private container: HTMLElement;
  private onTelemetry: (t: FlightTelemetry) => void;
  private onPauseRequested: () => void;
  private onAudioToggleRequested: (muted: boolean) => void;

  private frameId = 0;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private hudEmitTimer = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private disposed = false;

  // Mission state
  private mission: MissionSnapshot = {
    modeId: 'free_flight',
    objectiveText: 'Cleared for takeoff · Runway 36',
    objectiveProgress: 0,
    waypointsCleared: 0,
    waypointsTotal: 0,
    distanceToTargetNm: 0,
    bearingToTargetDeg: 0,
    missionComplete: false,
    missionTimeSec: 0,
    landingScore: null,
  };
  private activeWaypoints: Waypoint[] = [];
  private currentWaypointIdx = 0;
  private takeoffStage = 0; // 0: start engine, 1: accelerate & rotate, 2: climb > 400ft & retract gear
  private landingStage = 0; // 0: approach, 1: touchdown & brake to stop
  private cruiseStableTimer = 0;
  private apHoldTimer = 0;

  constructor(
    container: HTMLElement,
    callbacks: {
      onTelemetry: (t: FlightTelemetry) => void;
      onPauseRequested: () => void;
      onAudioToggleRequested: (muted: boolean) => void;
    }
  ) {
    this.container = container;
    this.onTelemetry = callbacks.onTelemetry;
    this.onPauseRequested = callbacks.onPauseRequested;
    this.onAudioToggleRequested = callbacks.onAudioToggleRequested;

    this.saveData = SaveSystem.load();
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.applyQualityPixelRatio();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    // WebGL context loss safety
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);

    this.scene = new THREE.Scene();

    // Outdoor aviation sky/sun/horizon PMREM environment map for crisp aluminum & glass reflections
    this.scene.environment = buildAviationEnvironmentMap(this.renderer);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.assetManager = new AssetManager(maxAniso);

    // Initialize World, Weather, Aircraft, Physics, Camera, Input, Audio
    this.weather = new WeatherManager(this.scene, !this.isSoftwareGl);
    const worldQuality = resolveWorldQuality(this.saveData.settings.graphicsQuality, this.isSoftwareGl);
    this.world = new WorldManager(this.scene, maxAniso, worldQuality);

    const spec = AircraftManager.getSpec(this.saveData.selectedAircraftId);
    const custom = this.saveData.customizations[spec.id];
    this.physics = new FlightPhysics(spec);
    this.physics.setHandlingMode(this.saveData.settings.flightHandlingMode);
    this.physics.autopilot.wingLevel = this.saveData.settings.autopilotDefaultWingLevel;
    const rig = AircraftManager.createAircraft(spec, this.isSoftwareGl, maxAniso, custom);
    // Validate procedural aircraft rig through the unified GLB/procedural asset pipeline
    const assetDesc = AIRCRAFT_ASSET_REGISTRY[spec.id];
    if (assetDesc) {
      AssetManager.validateObject(rig.root, assetDesc.expectedMaxDimM ?? 20);
    }
    this.aircraftController = new AircraftController(this.scene, rig);

    const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
    this.wingman = new WingmanManager(this.scene, this.isSoftwareGl || isMobile, maxAniso);
    this.wingman.setPlayerAircraftId(spec.id);

    this.cameraManager = new CameraManager(width / Math.max(1, height), this.renderer.domElement);
    this.input = new InputManager();
    this.audio = new AudioManager();

    this.applySettings(this.saveData.settings, true);

    // Spawn parked on Runway 36 for the live Title Screen showcase (0.295 deck + 0.04 tire clearance)
    this.physics.spawnAt(0, MAIN_AIRPORT.elevation + 0.335, 360, 0, 0, true, true);
    this.cameraManager.snapToAircraft(this.physics);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraManager.camera);
    }

    window.addEventListener('resize', this.onResize);
    this.lastTimeMs = performance.now();
    this.tick();
  }

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
  };

  private applyQualityPixelRatio(): void {
    const q = this.saveData.settings.graphicsQuality;
    let maxDpr = 2;
    let shadowSize = 2048;
    if (this.isSoftwareGl || q === 'low') {
      maxDpr = 1;
      shadowSize = 1024;
    } else if (q === 'medium') {
      maxDpr = 1.5;
      shadowSize = 1024;
    } else if (q === 'ultra') {
      maxDpr = 2.5;
      shadowSize = 4096;
    } else if (q === 'auto') {
      const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
      maxDpr = isMobile ? 1.35 : 2;
      shadowSize = isMobile ? 1024 : 2048;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));

    if (this.weather) {
      this.weather.sunLight.castShadow = !this.isSoftwareGl && q !== 'low';
      if (this.weather.sunLight.shadow.mapSize.width !== shadowSize) {
        this.weather.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
        if (this.weather.sunLight.shadow.map) {
          this.weather.sunLight.shadow.map.dispose();
          this.weather.sunLight.shadow.map = null;
        }
      }
    }
  }

  public applySettings(settings: GameSettings, instantWeather = false): void {
    this.saveData.settings = { ...settings };
    SaveSystem.save(this.saveData);

    this.applyQualityPixelRatio();
    this.input.setOptions(settings.invertPitch, settings.sensitivity);
    this.audio.setSettings(settings.masterVolume, settings.muted);
    this.weather.setDynamicCycle(settings.dynamicDayCycle);
    this.weather.applyPreset(settings.weatherPreset, instantWeather);

    this.cameraManager.setFovOffset(settings.fovOffsetDeg);
    this.physics.setHandlingMode(settings.flightHandlingMode);
    this.physics.autopilot.wingLevel = settings.autopilotDefaultWingLevel;

    const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
    const effScale =
      this.isSoftwareGl || settings.effectsQuality === 'low'
        ? 0.45
        : settings.effectsQuality === 'high'
          ? 1.0
          : isMobile
            ? 0.6
            : 1.0;
    this.aircraftController.setEffectsScale(effScale);
    this.wingman.setConfig(
      settings.wingmanEnabled && this.isPlaying,
      settings.wingmanFormation,
      settings.wingmanDistanceM,
      this.physics
    );
  }

  public selectAircraft(aircraftId: string): void {
    const spec = AircraftManager.getSpec(aircraftId);
    this.saveData.selectedAircraftId = spec.id;
    SaveSystem.save(this.saveData);

    this.physics.setAircraftSpec(spec);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const custom = this.saveData.customizations[spec.id];
    const newRig = AircraftManager.createAircraft(spec, this.isSoftwareGl, maxAniso, custom);
    this.aircraftController.swapRig(this.scene, newRig);
    this.wingman.setPlayerAircraftId(spec.id);
    if (this.wingman.enabled) {
      this.wingman.setConfig(true, this.wingman.formation, this.wingman.formationDistanceM, this.physics);
    }
  }

  public updateAircraftCustomization(aircraftId: string, patch: Partial<AircraftCustomization>): void {
    const curr = this.saveData.customizations[aircraftId];
    if (!curr) return;
    const next: AircraftCustomization = { ...curr, ...patch };
    this.saveData.customizations[aircraftId] = next;
    SaveSystem.save(this.saveData);

    if (aircraftId === this.saveData.selectedAircraftId) {
      const spec = AircraftManager.getSpec(aircraftId);
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const newRig = AircraftManager.createAircraft(spec, this.isSoftwareGl, maxAniso, next);
      this.aircraftController.swapRig(this.scene, newRig);
    }
  }

  public setHangarPreview(active: boolean, viewMode: HangarViewMode = 'orbit'): void {
    this.isHangarPreview = active;
    this.cameraManager.setHangarViewMode(viewMode);
    if (active && !this.isPlaying) {
      this.physics.spawnAt(0, MAIN_AIRPORT.elevation + 0.335, 360, 0, 0, true, false);
    }
  }

  public setHangarViewMode(mode: HangarViewMode): void {
    this.cameraManager.setHangarViewMode(mode);
  }

  public setHandlingMode(mode: FlightHandlingMode): void {
    this.physics.setHandlingMode(mode);
    this.saveData.settings.flightHandlingMode = mode;
    SaveSystem.save(this.saveData);
    this.audio.playModeClick();
  }

  public toggleAutopilotMaster(): void {
    const next = !this.physics.autopilot.master;
    this.physics.engageAutopilot(next);
    this.audio.playAutopilotChime(this.physics.autopilot.master);
  }

  public toggleAutopilotMode(mode: 'altHold' | 'hdgHold' | 'spdHold' | 'vsHold' | 'wingLevel'): void {
    const prevMaster = this.physics.autopilot.master;
    this.physics.toggleAutopilotMode(mode);
    if (this.physics.autopilot.master !== prevMaster) {
      this.audio.playAutopilotChime(this.physics.autopilot.master);
    } else {
      this.audio.playModeClick();
    }
  }

  public adjustAutopilotTarget(
    field: 'targetAltFt' | 'targetHdgDeg' | 'targetSpdKts' | 'targetVsFpm',
    delta: number
  ): void {
    this.physics.adjustAutopilotTarget(field, delta);
    this.audio.playModeClick();
  }

  public setWingmanConfig(enabled: boolean, formation?: WingmanFormation, distanceM?: number): void {
    const fmt = formation ?? this.saveData.settings.wingmanFormation;
    const dist = distanceM ?? this.saveData.settings.wingmanDistanceM;
    this.saveData.settings.wingmanEnabled = enabled;
    this.saveData.settings.wingmanFormation = fmt;
    this.saveData.settings.wingmanDistanceM = dist;
    SaveSystem.save(this.saveData);
    this.wingman.setConfig(enabled, fmt, dist, this.physics);
    this.audio.playModeClick();
  }

  private markModeCompleted(modeId: GameModeId): void {
    if (!this.saveData.completedModes.includes(modeId)) {
      this.saveData.completedModes.push(modeId);
      SaveSystem.save(this.saveData);
    }
  }

  public startMission(modeId: GameModeId, airborneStart = false): void {
    this.audio.unlock();
    this.isPlaying = true;
    this.isPaused = false;
    this.isHangarPreview = false;
    this.aircraftController.clearTrails();
    this.cameraManager.setMode(this.saveData.settings.preferredCamera || 'chase');

    this.mission = {
      modeId,
      objectiveText: '',
      objectiveProgress: 0,
      waypointsCleared: 0,
      waypointsTotal: 0,
      distanceToTargetNm: 0,
      bearingToTargetDeg: 0,
      missionComplete: false,
      missionTimeSec: 0,
      landingScore: null,
    };
    this.activeWaypoints = [];
    this.currentWaypointIdx = 0;
    this.takeoffStage = 0;
    this.landingStage = 0;
    this.cruiseStableTimer = 0;
    this.apHoldTimer = 0;

    if (modeId === 'free_flight') {
      if (airborneStart) {
        this.physics.spawnAt(0, 420, 1400, 0, 220, false, true);
        this.mission.objectiveText = 'Free Flight · Coastal Airspace';
      } else {
        this.physics.spawnAt(0, MAIN_AIRPORT.elevation + 0.335, 420, 0, 0, true, true);
        this.mission.objectiveText = 'Runway 36 · Ready for departure';
      }
      this.world.setWaypoints([]);
    } else if (modeId === 'takeoff_practice') {
      this.physics.spawnAt(0, MAIN_AIRPORT.elevation + 0.335, 430, 0, 0, true, false);
      this.mission.objectiveText = '1/3: Press I (or Throttle up) to start turbine';
      this.world.setWaypoints([]);
    } else if (modeId === 'landing_practice' || modeId === 'precision_landing') {
      this.physics.spawnAt(0, modeId === 'precision_landing' ? 320 : 290, 2650, 0, 145, false, true);
      if (modeId === 'precision_landing') {
        this.weather.applyPreset('overcast_wind', false);
      }
      this.mission.objectiveText =
        modeId === 'precision_landing'
          ? 'Crosswind Final · Land gently on Runway 36 centerline'
          : 'Lower landing gear (G) and align with Runway 36';
      const rwyWp: Waypoint[] = [{ id: 'rwy36', name: 'Runway 36 Threshold', x: 0, y: 28, z: 380, radius: 75, type: 'runway' }];
      this.world.setWaypoints(rwyWp);
      this.activeWaypoints = rwyWp;
      this.world.highlightWaypointIndex(0);
    } else if (modeId === 'navigation_challenge') {
      this.physics.spawnAt(0, 240, 600, 0, 230, false, true);
      this.activeWaypoints = NAV_COURSE_GATES;
      this.mission.waypointsTotal = NAV_COURSE_GATES.length;
      this.mission.objectiveText = `Fly through Gate 1: ${NAV_COURSE_GATES[0].name}`;
      this.world.setWaypoints(NAV_COURSE_GATES);
      this.world.highlightWaypointIndex(0);
    } else if (modeId === 'exploration') {
      this.physics.spawnAt(0, 360, 1100, 0, 210, false, true);
      this.activeWaypoints = EXPLORATION_LANDMARKS;
      this.mission.waypointsTotal = EXPLORATION_LANDMARKS.length;
      this.mission.objectiveText = `Explore Landmark 1: ${EXPLORATION_LANDMARKS[0].name}`;
      this.world.setWaypoints(EXPLORATION_LANDMARKS);
      this.world.highlightWaypointIndex(0);
    } else if (modeId === 'cruise_training') {
      this.physics.setHandlingMode('cruise');
      this.physics.spawnAt(0, 480, 1500, 0, 215, false, true);
      this.mission.objectiveText = 'Cruise Training · Hold 1,600–2,000 FT & 200–260 KTS for 12s';
      this.world.setWaypoints([]);
    } else if (modeId === 'autopilot_training') {
      this.physics.setHandlingMode('cruise');
      this.physics.spawnAt(0, 520, 1600, 0, 235, false, true);
      this.mission.objectiveText = 'Autopilot Training · Engage AP (P) with ALT & HDG Hold for 10s';
      this.world.setWaypoints([]);
    } else if (modeId === 'low_altitude_practice') {
      this.physics.spawnAt(1100, 40, 2150, 0, 245, false, true);
      this.activeWaypoints = LOW_ALT_GATES;
      this.mission.waypointsTotal = LOW_ALT_GATES.length;
      this.mission.objectiveText = `Low-Alt Skim · Pass Gate 1: ${LOW_ALT_GATES[0].name}`;
      this.world.setWaypoints(LOW_ALT_GATES);
      this.world.highlightWaypointIndex(0);
    } else if (modeId === 'cloud_navigation') {
      this.weather.applyPreset('storm', false);
      this.physics.spawnAt(-250, 580, 550, 0, 230, false, true);
      this.activeWaypoints = CLOUD_NAV_GATES;
      this.mission.waypointsTotal = CLOUD_NAV_GATES.length;
      this.mission.objectiveText = `IFR Cloud Nav · Gate 1: ${CLOUD_NAV_GATES[0].name}`;
      this.world.setWaypoints(CLOUD_NAV_GATES);
      this.world.highlightWaypointIndex(0);
    } else if (modeId === 'long_distance') {
      this.physics.setHandlingMode('cruise');
      this.physics.spawnAt(0, 440, 1450, 0, 250, false, true);
      this.activeWaypoints = LONG_DIST_ROUTE;
      this.mission.waypointsTotal = LONG_DIST_ROUTE.length;
      this.mission.objectiveText = `Cross-Island Leg 1: ${LONG_DIST_ROUTE[0].name}`;
      this.world.setWaypoints(LONG_DIST_ROUTE);
      this.world.highlightWaypointIndex(0);
    } else if (modeId === 'time_trial') {
      this.physics.setHandlingMode('fighter');
      this.physics.spawnAt(0, 180, 550, 0, 295, false, true);
      this.activeWaypoints = TIME_TRIAL_GATES;
      this.mission.waypointsTotal = TIME_TRIAL_GATES.length;
      this.mission.objectiveText = `Time Trial · Sprint Gate 1: ${TIME_TRIAL_GATES[0].name}`;
      this.world.setWaypoints(TIME_TRIAL_GATES);
      this.world.highlightWaypointIndex(0);
    }

    this.wingman.setConfig(
      this.saveData.settings.wingmanEnabled,
      this.saveData.settings.wingmanFormation,
      this.saveData.settings.wingmanDistanceM,
      this.physics
    );
    this.cameraManager.snapToAircraft(this.physics);
    this.emitTelemetryNow();
  }

  public setPaused(paused: boolean): void {
    if (!this.isPlaying) return;
    this.isPaused = paused;
  }

  public returnToMenu(): void {
    this.isPlaying = false;
    this.isPaused = false;
    this.world.setWaypoints([]);
    this.physics.spawnAt(0, MAIN_AIRPORT.elevation + 0.335, 360, 0, 0, true, true);
  }

  public setWeatherPreset(preset: WeatherPresetId, instant = false): void {
    this.saveData.settings.weatherPreset = preset;
    SaveSystem.save(this.saveData);
    this.weather.applyPreset(preset, instant);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraManager.setMode(mode);
    this.saveData.settings.preferredCamera = mode;
    SaveSystem.save(this.saveData);
  }

  private updateMissionLogic(dt: number): void {
    if (this.mission.missionComplete || this.physics.crashed) return;
    this.mission.missionTimeSec += dt;

    const altFt = this.physics.position.y * 3.28084;
    const iasKts = this.physics.airspeedMps / 0.514444;

    if (this.mission.modeId === 'free_flight') {
      if (this.physics.onGround) {
        this.mission.objectiveText =
          iasKts > 20 ? 'Rolling on runway · Rotate at 105 KTS' : 'Runway 36 · Increase throttle (Shift) to depart';
      } else {
        this.mission.objectiveText = `Airborne · ${Math.round(altFt)} FT · Island Free Flight`;
      }
      return;
    }

    if (this.mission.modeId === 'takeoff_practice') {
      if (this.takeoffStage === 0) {
        this.mission.objectiveProgress = 0.15;
        if (this.physics.engineState === 'RUNNING') {
          this.takeoffStage = 1;
          this.mission.objectiveText = '2/3: Apply full throttle (Shift) & rotate (S) above 100 KTS';
        }
      } else if (this.takeoffStage === 1) {
        this.mission.objectiveProgress = Math.min(0.65, 0.25 + (iasKts / 120) * 0.4);
        if (!this.physics.onGround && altFt > 120) {
          this.takeoffStage = 2;
          this.mission.objectiveText = '3/3: Climb past 450 FT and retract landing gear (G)';
        }
      } else if (this.takeoffStage === 2) {
        this.mission.objectiveProgress = Math.min(0.95, 0.65 + (altFt / 450) * 0.25);
        if (!this.physics.gearDown && altFt >= 450) {
          this.mission.objectiveProgress = 1;
          this.mission.missionComplete = true;
          this.mission.objectiveText = 'Takeoff Training Complete · Positive Climb!';
          this.markModeCompleted('takeoff_practice');
          this.audio.playWaypointChime();
        }
      }
      return;
    }

    if (this.mission.modeId === 'cruise_training') {
      const inBand = altFt >= 1550 && altFt <= 2050 && iasKts >= 195 && iasKts <= 265 && Math.abs(this.physics.rollDeg) < 12;
      if (inBand) {
        this.cruiseStableTimer = Math.min(12, this.cruiseStableTimer + dt);
      }
      this.mission.objectiveProgress = this.cruiseStableTimer / 12;
      this.mission.objectiveText = inBand
        ? `Steady Cruise! Hold ${Math.ceil(12 - this.cruiseStableTimer)}s more`
        : 'Hold 1,550–2,050 FT, 195–265 KTS & wings level';
      if (this.cruiseStableTimer >= 12) {
        this.mission.missionComplete = true;
        this.mission.objectiveText = 'Cruise Training Complete · Stabilized Flight!';
        this.markModeCompleted('cruise_training');
        this.audio.playWaypointChime();
      }
      return;
    }

    if (this.mission.modeId === 'autopilot_training') {
      const apGood = this.physics.autopilot.master && this.physics.autopilot.altHold && this.physics.autopilot.hdgHold;
      if (apGood) {
        this.apHoldTimer = Math.min(10, this.apHoldTimer + dt);
      }
      this.mission.objectiveProgress = this.apHoldTimer / 10;
      this.mission.objectiveText = apGood
        ? `Autopilot Active · Tracking ${Math.round(this.physics.autopilot.targetAltFt)} FT / ${String(Math.round(this.physics.autopilot.targetHdgDeg)).padStart(3, '0')}° (${Math.ceil(10 - this.apHoldTimer)}s)`
        : 'Engage AP (P) with both ALT Hold & HDG Hold active';
      if (this.apHoldTimer >= 10) {
        this.mission.missionComplete = true;
        this.mission.objectiveText = 'Autopilot Training Complete!';
        this.markModeCompleted('autopilot_training');
        this.audio.playWaypointChime();
      }
      return;
    }

    if (this.mission.modeId === 'landing_practice' || this.mission.modeId === 'precision_landing') {
      const distToRwyM = Math.hypot(this.physics.position.x - 0, this.physics.position.z - 0);
      this.mission.distanceToTargetNm = distToRwyM / 1852;
      const bearingRad = Math.atan2(0 - this.physics.position.x, -(0 - this.physics.position.z));
      this.mission.bearingToTargetDeg = ((THREE.MathUtils.radToDeg(bearingRad) % 360) + 360) % 360;

      if (this.landingStage === 0) {
        if (!this.physics.gearDown) {
          this.mission.objectiveText = 'Deploy Landing Gear (G) on final approach';
        } else {
          this.mission.objectiveText =
            this.mission.modeId === 'precision_landing'
              ? 'Crosswind Final · Kiss the centerline & brake to stop'
              : 'Hold 120–145 KTS · Flare gently over Runway 36';
        }
        this.mission.objectiveProgress = Math.max(0, 1 - distToRwyM / 2800) * 0.7;

        const onMainRwy =
          Math.abs(this.physics.position.x) < MAIN_AIRPORT.width * 0.7 &&
          Math.abs(this.physics.position.z) < MAIN_AIRPORT.length * 0.52;

        if (this.physics.onGround && onMainRwy) {
          this.landingStage = 1;
          this.mission.objectiveText = 'Touchdown! Hold brakes (B) / Throttle 0 to stop';
          this.world.setWaypoints([]);
        }
      } else if (this.landingStage === 1) {
        this.mission.objectiveProgress = 0.85;
        if (this.physics.groundSpeedMps < 4.5) {
          const centerOffset = Math.abs(this.physics.position.x);
          const sinkScore = Math.max(0, 50 - this.physics.lastTouchdownSinkMps * 7);
          const alignScore = Math.max(0, 50 - centerOffset * (this.mission.modeId === 'precision_landing' ? 3.2 : 2.2));
          const totalScore = Math.round(THREE.MathUtils.clamp(sinkScore + alignScore, 40, 100));

          this.mission.landingScore = totalScore;
          this.mission.objectiveProgress = 1;
          this.mission.missionComplete = true;
          this.mission.objectiveText =
            this.mission.modeId === 'precision_landing'
              ? `Precision Landing Complete · Grade ${totalScore}/100`
              : `Safe Full-Stop Landing · Grade ${totalScore}/100`;
          this.markModeCompleted(this.mission.modeId);
          this.audio.playWaypointChime();

          if (this.mission.modeId === 'precision_landing') {
            if (this.saveData.bestPrecisionScore === null || totalScore > this.saveData.bestPrecisionScore) {
              this.saveData.bestPrecisionScore = totalScore;
              SaveSystem.save(this.saveData);
            }
          } else if (this.saveData.bestLandingScore === null || totalScore > this.saveData.bestLandingScore) {
            this.saveData.bestLandingScore = totalScore;
            SaveSystem.save(this.saveData);
          }
        }
      }
      return;
    }

    // Navigation Challenge & Exploration Mode
    if (this.activeWaypoints.length > 0 && this.currentWaypointIdx < this.activeWaypoints.length) {
      const wp = this.activeWaypoints[this.currentWaypointIdx];
      const dx = wp.x - this.physics.position.x;
      const dy = wp.y - this.physics.position.y;
      const dz = wp.z - this.physics.position.z;
      const dist3d = Math.hypot(dx, dy, dz);
      const distHoriz = Math.hypot(dx, dz);

      this.mission.distanceToTargetNm = distHoriz / 1852;
      const bearingRad = Math.atan2(dx, -dz);
      this.mission.bearingToTargetDeg = ((THREE.MathUtils.radToDeg(bearingRad) % 360) + 360) % 360;

      const hitDist = wp.type === 'ring' ? wp.radius : wp.radius;
      const checkDist = wp.type === 'ring' ? dist3d : distHoriz;

      if (checkDist <= hitDist) {
        this.audio.playWaypointChime();
        if (this.mission.modeId === 'exploration' && !this.saveData.landmarksVisited.includes(wp.id)) {
          this.saveData.landmarksVisited.push(wp.id);
          SaveSystem.save(this.saveData);
        }

        this.currentWaypointIdx++;
        this.mission.waypointsCleared = this.currentWaypointIdx;
        this.mission.objectiveProgress = this.currentWaypointIdx / this.activeWaypoints.length;

        if (this.currentWaypointIdx >= this.activeWaypoints.length) {
          this.mission.missionComplete = true;
          this.world.setWaypoints([]);
          this.markModeCompleted(this.mission.modeId);
          const t = Math.round(this.mission.missionTimeSec);
          if (this.mission.modeId === 'navigation_challenge') {
            this.mission.objectiveText = `Course Complete in ${t}s!`;
            if (this.saveData.bestNavTimeSec === null || t < this.saveData.bestNavTimeSec) {
              this.saveData.bestNavTimeSec = t;
              SaveSystem.save(this.saveData);
            }
          } else if (this.mission.modeId === 'time_trial') {
            this.mission.objectiveText = `Time Trial Complete in ${t}s!`;
            if (this.saveData.bestTimeTrialSec === null || t < this.saveData.bestTimeTrialSec) {
              this.saveData.bestTimeTrialSec = t;
              SaveSystem.save(this.saveData);
            }
          } else if (this.mission.modeId === 'low_altitude_practice') {
            this.mission.objectiveText = `Low-Altitude Course Cleared in ${t}s!`;
          } else if (this.mission.modeId === 'cloud_navigation') {
            this.mission.objectiveText = `Cloud Navigation Complete in ${t}s!`;
          } else if (this.mission.modeId === 'long_distance') {
            this.mission.objectiveText = `Long-Distance Route Complete in ${t}s!`;
          } else {
            this.mission.objectiveText = 'All Island Landmarks Discovered!';
          }
        } else {
          const next = this.activeWaypoints[this.currentWaypointIdx];
          this.world.highlightWaypointIndex(this.currentWaypointIdx);
          this.mission.objectiveText = `Gate ${this.currentWaypointIdx + 1}/${this.activeWaypoints.length}: ${next.name}`;
        }
      }
    }
  }

  private emitTelemetryNow(): void {
    const t = HUDManager.buildTelemetry(
      this.physics,
      this.weather,
      this.cameraManager.mode,
      this.currentFps,
      this.mission,
      {
        wingman: this.wingman,
        vaporIntensity: this.aircraftController.lastVaporIntensity,
        fovDeg: this.cameraManager.camera.fov,
      }
    );
    this.onTelemetry(t);
  }

  private onResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.cameraManager.camera.aspect = width / Math.max(1, height);
    this.cameraManager.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const nowMs = performance.now();
    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    // Consume discrete edge-triggered actions
    const actions = this.input.consumeActions();
    if (this.isPlaying) {
      if (actions.togglePause) {
        this.onPauseRequested();
      }
      if (actions.toggleMute) {
        const nextMuted = !this.saveData.settings.muted;
        this.saveData.settings.muted = nextMuted;
        SaveSystem.save(this.saveData);
        this.audio.setSettings(this.saveData.settings.masterVolume, nextMuted);
        this.onAudioToggleRequested(nextMuted);
      }
      if (!this.isPaused) {
        if (actions.toggleGear) {
          this.physics.toggleGear();
          this.audio.playGearSound(this.physics.gearDown);
        }
        if (actions.cycleCamera) {
          this.cameraManager.cycleMode();
        }
        if (actions.toggleEngine) {
          this.physics.toggleEngine();
        }
        if (actions.toggleFlaps) {
          this.physics.toggleFlaps();
        }
        if (actions.toggleAutopilot) {
          this.toggleAutopilotMaster();
        }
        if (actions.toggleFlightMode) {
          const nextMode = this.physics.toggleHandlingMode();
          this.saveData.settings.flightHandlingMode = nextMode;
          SaveSystem.save(this.saveData);
          this.audio.playModeClick();
        }
        if (actions.toggleWingman) {
          this.setWingmanConfig(!this.wingman.enabled);
        }
      }
    }

    const activeSim = this.isPlaying && !this.isPaused;
    const inputs = activeSim
      ? this.input.sampleControls()
      : { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, throttleDirect: null, brakes: false };

    if (activeSim) {
      this.elapsedSec += dt;
      const wind = this.weather.getWindVector();
      this.physics.step(dt, inputs, this.world.terrain, wind);

      if (this.physics.justTouchedDown) {
        this.audio.playTouchdown(this.physics.lastTouchdownSinkMps);
      }

      this.updateMissionLogic(dt);
    } else if (!this.isPlaying) {
      this.elapsedSec += dt;
    }

    const worldPaused = this.isPlaying && this.isPaused;
    this.weather.update(activeSim ? dt : dt * 0.25, this.physics.position, worldPaused);
    this.world.update(activeSim ? dt : worldPaused ? 0 : dt * 0.35, this.elapsedSec, this.weather, this.physics.position);

    // Smoothly adapt ACESFilmic exposure to dawn, midday, golden hour, storm, or night
    if (Math.abs(this.renderer.toneMappingExposure - this.weather.state.recommendedExposure) > 0.005) {
      this.renderer.toneMappingExposure = THREE.MathUtils.damp(
        this.renderer.toneMappingExposure,
        this.weather.state.recommendedExposure,
        2.5,
        dt
      );
    }

    if (activeSim) {
      this.wingman.update(dt, this.elapsedSec, this.physics, this.world.terrain, this.weather.state.isNight);
    }

    const telemetrySnapshot = HUDManager.buildTelemetry(
      this.physics,
      this.weather,
      this.cameraManager.mode,
      this.currentFps,
      this.mission,
      {
        wingman: this.wingman,
        vaporIntensity: this.aircraftController.lastVaporIntensity,
        fovDeg: this.cameraManager.camera.fov,
      }
    );

    this.aircraftController.update(
      dt,
      this.elapsedSec,
      this.physics,
      inputs,
      telemetrySnapshot,
      this.weather.state.isNight
    );

    this.cameraManager.update(
      dt,
      this.physics,
      this.aircraftController.rig,
      this.world.terrain,
      !this.isPlaying && !this.isHangarPreview,
      this.isHangarPreview
    );

    this.audio.update(
      dt,
      this.physics.engineRpm,
      telemetrySnapshot.airspeedKts,
      telemetrySnapshot.stallWarning,
      this.cameraManager.mode === 'cockpit',
      !activeSim,
      {
        rainIntensity: this.weather.state.rainIntensity,
        windSpeedKts: telemetrySnapshot.windSpeedKts,
        onGround: this.physics.onGround,
        groundSpeedKts: this.physics.groundSpeedMps / 0.514444,
        turbulenceLevel: telemetrySnapshot.turbulenceLevel,
        wingmanEnabled: this.wingman.enabled,
        wingmanDistM: this.wingman.actualDistanceM,
      }
    );

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.04) {
      this.hudEmitTimer = 0;
      this.onTelemetry(telemetrySnapshot);
    }

    if (!this.contextLost) {
      this.renderer.render(this.scene, this.cameraManager.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.cameraManager.dispose(this.renderer.domElement);
    this.input.dispose();
    this.audio.dispose();
    this.wingman.dispose();
    this.aircraftController.dispose();
    this.world.dispose();
    this.weather.dispose();
    this.assetManager.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
