export type CameraMode = 'chase' | 'cockpit' | 'free' | 'cinematic';

export type HangarViewMode = 'orbit' | 'cockpit';

export type GameScreen = 'menu' | 'hangar' | 'training' | 'settings' | 'about' | 'playing' | 'paused';

export type FlightHandlingMode = 'cruise' | 'fighter';

export type WingmanFormation = 'echelon_right' | 'echelon_left' | 'trail' | 'wedge';

export type CockpitThemeId = 'night_glass' | 'amber_analog' | 'arctic_slate';

export type LiveryStyleId = 'factory' | 'racing_stripe' | 'expedition' | 'stealth_matte';

export type EffectsQuality = 'auto' | 'low' | 'high';

export type GameModeId =
  | 'free_flight'
  | 'takeoff_practice'
  | 'landing_practice'
  | 'navigation_challenge'
  | 'exploration'
  | 'cruise_training'
  | 'autopilot_training'
  | 'low_altitude_practice'
  | 'cloud_navigation'
  | 'precision_landing'
  | 'long_distance'
  | 'time_trial';

export type WeatherPresetId = 'clear' | 'golden_hour' | 'overcast_wind' | 'storm' | 'night_clear';

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high' | 'ultra';

export type EngineState = 'OFF' | 'STARTING' | 'RUNNING' | 'SHUTDOWN';

export interface AircraftCustomization {
  primaryHex: string;
  accentHex: string;
  livery: LiveryStyleId;
  registration: string;
  cockpitTheme: CockpitThemeId;
}

export interface AutopilotState {
  master: boolean;
  altHold: boolean;
  hdgHold: boolean;
  spdHold: boolean;
  vsHold: boolean;
  wingLevel: boolean;
  targetAltFt: number;
  targetHdgDeg: number;
  targetSpdKts: number;
  targetVsFpm: number;
}

export interface AircraftSpec {
  id: string;
  name: string;
  designation: string;
  role: string;
  description: string;
  primaryColor: number;
  accentColor: number;
  massKg: number;
  wingAreaM2: number;
  maxThrustN: number;
  maxSpeedKts: number;
  stallSpeedKts: number;
  climbRateFpm: number;
  rollRateDegPerSec: number;
  pitchAuthority: number;
  yawAuthority: number;
  dragCoeffZero: number;
  inducedDragFactor: number;
  liftSlope: number;
  criticalAoADeg: number;
  wingSpanM: number;
  fuselageLengthM: number;
  twinEngine: boolean;
}

export interface FlightTelemetry {
  airspeedKts: number;
  groundSpeedKts: number;
  mach: number;
  altitudeFt: number;
  aglFt: number;
  headingDeg: number;
  verticalSpeedFpm: number;
  pitchDeg: number;
  rollDeg: number;
  aoaDeg: number;
  gForce: number;
  throttlePct: number;
  engineRpmPct: number;
  engineState: EngineState;
  gearDown: boolean;
  gearTransition: number; // 0 = up, 1 = down
  flapsOn: boolean;
  brakesOn: boolean;
  onGround: boolean;
  stallWarning: boolean;
  overspeedWarning: boolean;
  windSpeedKts: number;
  windDirDeg: number;
  timeOfDayHours: number;
  cameraMode: CameraMode;
  fps: number;
  crashed: boolean;
  crashReason: string;
  // Phase 3.0 Advanced Flight Systems
  handlingMode: FlightHandlingMode;
  autopilot: AutopilotState;
  weatherPreset: WeatherPresetId;
  rainIntensity: number;
  cloudCoverage: number;
  turbulenceLevel: number;
  waterProximityFactor: number;
  vaporIntensity: number;
  wingmanEnabled: boolean;
  wingmanFormation: WingmanFormation;
  wingmanDistanceM: number;
  wingmanActualDistM: number;
  wingmanSpeedKts: number;
  fovDeg: number;
  // Active mission / mode telemetry
  modeId: GameModeId;
  objectiveText: string;
  objectiveProgress: number; // 0..1
  waypointsCleared: number;
  waypointsTotal: number;
  distanceToTargetNm: number;
  bearingToTargetDeg: number;
  missionComplete: boolean;
  missionTimeSec: number;
  landingScore: number | null;
}

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  effectsQuality: EffectsQuality;
  invertPitch: boolean;
  masterVolume: number;
  muted: boolean;
  showTouchControls: 'auto' | 'always' | 'off';
  dynamicDayCycle: boolean;
  weatherPreset: WeatherPresetId;
  sensitivity: number;
  fovOffsetDeg: number;
  preferredCamera: CameraMode;
  flightHandlingMode: FlightHandlingMode;
  autopilotDefaultWingLevel: boolean;
  wingmanEnabled: boolean;
  wingmanFormation: WingmanFormation;
  wingmanDistanceM: number;
}

export interface SaveData {
  selectedAircraftId: string;
  customizations: Record<string, AircraftCustomization>;
  settings: GameSettings;
  bestNavTimeSec: number | null;
  bestTimeTrialSec: number | null;
  bestLandingScore: number | null;
  bestPrecisionScore: number | null;
  totalFlightMinutes: number;
  landmarksVisited: string[];
  completedModes: GameModeId[];
}

export interface Waypoint {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  type: 'ring' | 'landmark' | 'runway';
}
