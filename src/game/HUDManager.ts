import { FlightPhysics } from './FlightPhysics';
import { WeatherManager } from './WeatherManager';
import { WingmanManager } from './WingmanManager';
import { CameraMode, FlightTelemetry, GameModeId } from './types';

export interface MissionSnapshot {
  modeId: GameModeId;
  objectiveText: string;
  objectiveProgress: number;
  waypointsCleared: number;
  waypointsTotal: number;
  distanceToTargetNm: number;
  bearingToTargetDeg: number;
  missionComplete: boolean;
  missionTimeSec: number;
  landingScore: number | null;
}

export class HUDManager {
  public static buildTelemetry(
    physics: FlightPhysics,
    weather: WeatherManager,
    cameraMode: CameraMode,
    fps: number,
    mission: MissionSnapshot,
    extras?: {
      wingman?: WingmanManager;
      vaporIntensity?: number;
      fovDeg?: number;
    }
  ): FlightTelemetry {
    const airspeedKts = physics.airspeedMps / 0.514444;
    const groundSpeedKts = physics.groundSpeedMps / 0.514444;
    const altitudeFt = Math.max(0, physics.position.y * 3.28084);
    const aglFt = Math.max(0, physics.aglMeters * 3.28084);
    const verticalSpeedFpm = physics.verticalSpeedMps * 196.8504;
    const mach = physics.airspeedMps / 340.29;
    const wm = extras?.wingman;

    return {
      airspeedKts,
      groundSpeedKts,
      mach,
      altitudeFt,
      aglFt,
      headingDeg: physics.headingDeg,
      verticalSpeedFpm,
      pitchDeg: physics.pitchDeg,
      rollDeg: physics.rollDeg,
      aoaDeg: physics.aoaDeg,
      gForce: physics.gForce,
      throttlePct: physics.throttle * 100,
      engineRpmPct: physics.engineRpm * 100,
      engineState: physics.engineState,
      gearDown: physics.gearDown,
      gearTransition: physics.gearTransition,
      flapsOn: physics.flapsOn,
      brakesOn: physics.brakesOn,
      onGround: physics.onGround,
      stallWarning: physics.stallWarning,
      overspeedWarning: physics.overspeedWarning,
      windSpeedKts: weather.state.windSpeedMps / 0.514444,
      windDirDeg: weather.state.windDirectionDeg,
      timeOfDayHours: weather.state.timeOfDayHours,
      cameraMode,
      fps,
      crashed: physics.crashed,
      crashReason: physics.crashReason,
      handlingMode: physics.handlingMode,
      autopilot: { ...physics.autopilot },
      weatherPreset: weather.state.preset,
      rainIntensity: weather.state.rainIntensity,
      cloudCoverage: weather.state.cloudCoverage,
      turbulenceLevel: Math.max(physics.turbulenceLevel, weather.state.turbulenceLevel),
      waterProximityFactor: physics.waterProximityFactor,
      vaporIntensity: extras?.vaporIntensity ?? 0,
      wingmanEnabled: wm?.enabled ?? false,
      wingmanFormation: wm?.formation ?? 'echelon_right',
      wingmanDistanceM: wm?.formationDistanceM ?? 42,
      wingmanActualDistM: wm?.actualDistanceM ?? 0,
      wingmanSpeedKts: wm?.speedKts ?? 0,
      fovDeg: Math.round(extras?.fovDeg ?? 64),
      modeId: mission.modeId,
      objectiveText: mission.objectiveText,
      objectiveProgress: mission.objectiveProgress,
      waypointsCleared: mission.waypointsCleared,
      waypointsTotal: mission.waypointsTotal,
      distanceToTargetNm: mission.distanceToTargetNm,
      bearingToTargetDeg: mission.bearingToTargetDeg,
      missionComplete: mission.missionComplete,
      missionTimeSec: mission.missionTimeSec,
      landingScore: mission.landingScore,
    };
  }
}
