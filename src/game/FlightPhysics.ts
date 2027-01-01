import * as THREE from 'three';
import { TerrainGenerator, MAIN_AIRPORT, NORTH_AIRSTRIP } from './TerrainGenerator';
import { AircraftSpec, AutopilotState, EngineState, FlightHandlingMode } from './types';

export interface ControlInputs {
  pitch: number; // -1..+1 (+1 = pitch up / pull back)
  roll: number;  // -1..+1 (+1 = roll right)
  yaw: number;   // -1..+1 (+1 = yaw right)
  throttleDelta: number; // -1..+1 continuous change
  throttleDirect: number | null; // 0..1 from mobile slider
  brakes: boolean;
}

// Pre-allocated scratch objects to guarantee zero GC in physics loop
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _airVel = new THREE.Vector3();
const _force = new THREE.Vector3();
const _aeroForce = new THREE.Vector3();
const _liftDir = new THREE.Vector3();
const _dragDir = new THREE.Vector3();
const _sideDir = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _worldDq = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

const RUNWAY_SURFACE_OFFSET = 0.295; // Matches paved runway box top in WorldManager
const GEAR_REST_CLEARANCE = 0.04;    // Tire bottoms sit flush on pavement

export class FlightPhysics {
  public spec: AircraftSpec;
  public position = new THREE.Vector3(0, MAIN_AIRPORT.elevation + RUNWAY_SURFACE_OFFSET + GEAR_REST_CLEARANCE, 360);
  public velocity = new THREE.Vector3(0, 0, 0);
  public quaternion = new THREE.Quaternion();
  public angularVel = new THREE.Vector3(0, 0, 0); // local pitch(x), yaw(y), roll(z) rates rad/s

  public throttle = 0.0; // 0..1
  public engineRpm = 0.0; // 0..1
  public engineState: EngineState = 'OFF';
  public gearDown = true;
  public gearTransition = 1.0; // 1 = fully down, 0 = fully retracted
  public flapsOn = false;
  public brakesOn = false;

  public onGround = true;
  public airspeedMps = 0;
  public groundSpeedMps = 0;
  public aoaDeg = 0;
  public verticalSpeedMps = 0;
  public gForce = 1.0;
  public pitchDeg = 0;
  public rollDeg = 0;
  public headingDeg = 0;
  public aglMeters = 0;
  public stallWarning = false;
  public overspeedWarning = false;
  public crashed = false;
  public crashReason = '';

  public justTouchedDown = false;
  public lastTouchdownSinkMps = 0;

  // Phase 3.0 Advanced Handling, Autopilot & Environmental Interaction
  public handlingMode: FlightHandlingMode = 'cruise';
  public autopilot: AutopilotState = {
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
  };
  public apBlend = 0; // Smooth 0..1 engagement ramp
  public waterProximityFactor = 0; // 0..1 when low over water
  public overWater = false;
  public turbulenceLevel = 0;
  private turbTime = 0;
  private apPitchTrim = 0;
  private apThrottleTrim = 0.45;
  private lastAirspeedMps = 0;
  private apAccelFiltered = 0;

  constructor(spec: AircraftSpec) {
    this.spec = spec;
  }

  public setAircraftSpec(spec: AircraftSpec): void {
    this.spec = spec;
  }

  public spawnAt(
    x: number,
    y: number,
    z: number,
    headingDeg: number,
    speedKts: number,
    gearDown: boolean,
    engineRunning: boolean
  ): void {
    this.position.set(x, y, z);
    const yawRad = THREE.MathUtils.degToRad(-headingDeg);
    this.quaternion.setFromAxisAngle(_axisY, yawRad);
    _forward.set(0, 0, -1).applyQuaternion(this.quaternion);

    const speedMps = speedKts * 0.514444;
    this.velocity.copy(_forward).multiplyScalar(speedMps);
    this.angularVel.set(0, 0, 0);

    this.gearDown = gearDown;
    this.gearTransition = gearDown ? 1.0 : 0.0;
    this.flapsOn = false;
    this.brakesOn = false;
    this.crashed = false;
    this.crashReason = '';
    this.justTouchedDown = false;
    this.onGround = speedKts < 5;
    this.gForce = 1.0;
    this.stallWarning = false;
    this.overspeedWarning = false;
    this.autopilot.master = false;
    this.autopilot.altHold = false;
    this.autopilot.hdgHold = false;
    this.autopilot.spdHold = false;
    this.autopilot.vsHold = false;
    this.apBlend = 0;
    this.apPitchTrim = 0;
    this.apThrottleTrim = speedKts > 10 ? 0.42 : 0.04;
    this.lastAirspeedMps = speedMps;
    this.apAccelFiltered = 0;
    this.waterProximityFactor = 0;
    this.overWater = false;

    if (engineRunning) {
      this.engineState = 'RUNNING';
      this.throttle = speedKts > 10 ? 0.65 : 0.04;
      this.engineRpm = speedKts > 10 ? 0.72 : 0.24;
      this.apThrottleTrim = this.throttle;
    } else {
      this.engineState = 'OFF';
      this.throttle = 0;
      this.engineRpm = 0;
    }
    this.updateDerivedAngles();
  }

  public toggleEngine(): void {
    if (this.engineState === 'OFF' || this.engineState === 'SHUTDOWN') {
      this.engineState = 'STARTING';
    } else {
      this.engineState = 'SHUTDOWN';
    }
  }

  public toggleGear(): void {
    this.gearDown = !this.gearDown;
  }

  public toggleFlaps(): void {
    this.flapsOn = !this.flapsOn;
  }

  public setHandlingMode(mode: FlightHandlingMode): void {
    this.handlingMode = mode;
  }

  public toggleHandlingMode(): FlightHandlingMode {
    this.handlingMode = this.handlingMode === 'cruise' ? 'fighter' : 'cruise';
    return this.handlingMode;
  }

  public engageAutopilot(enable: boolean): void {
    if (enable && (this.onGround || this.crashed)) return;
    this.autopilot.master = enable;
    if (enable) {
      this.autopilot.targetAltFt = Math.max(250, Math.round((this.position.y * 3.28084) / 50) * 50);
      this.autopilot.targetHdgDeg = Math.round(this.headingDeg) % 360;
      this.autopilot.targetSpdKts = Math.max(
        Math.round(this.spec.stallSpeedKts * 1.25),
        Math.round((this.airspeedMps / 0.514444) / 5) * 5
      );
      this.autopilot.targetVsFpm = Math.round((this.verticalSpeedMps * 196.8504) / 100) * 100;
      if (!this.autopilot.altHold && !this.autopilot.hdgHold && !this.autopilot.vsHold) {
        this.autopilot.altHold = true;
        this.autopilot.hdgHold = true;
        this.autopilot.spdHold = true;
      }
      this.apPitchTrim = 0;
      this.apThrottleTrim = THREE.MathUtils.clamp(this.throttle, 0.12, 0.36);
      this.lastAirspeedMps = this.airspeedMps;
      this.apAccelFiltered = 0;
    }
  }

  public toggleAutopilotMode(mode: 'altHold' | 'hdgHold' | 'spdHold' | 'vsHold' | 'wingLevel'): void {
    const next = !this.autopilot[mode];
    this.autopilot[mode] = next;
    if (mode === 'vsHold' && next) {
      this.autopilot.altHold = false;
      this.autopilot.targetVsFpm = Math.round((this.verticalSpeedMps * 196.8504) / 100) * 100;
    } else if (mode === 'altHold' && next) {
      this.autopilot.vsHold = false;
      this.autopilot.targetAltFt = Math.max(250, Math.round((this.position.y * 3.28084) / 50) * 50);
    } else if (mode === 'hdgHold' && next) {
      this.autopilot.targetHdgDeg = Math.round(this.headingDeg) % 360;
    } else if (mode === 'spdHold' && next) {
      this.autopilot.targetSpdKts = Math.max(
        Math.round(this.spec.stallSpeedKts * 1.25),
        Math.round((this.airspeedMps / 0.514444) / 5) * 5
      );
    }
    if (next && !this.autopilot.master && !this.onGround && !this.crashed && mode !== 'wingLevel') {
      this.autopilot.master = true;
    }
  }

  public adjustAutopilotTarget(
    field: 'targetAltFt' | 'targetHdgDeg' | 'targetSpdKts' | 'targetVsFpm',
    delta: number
  ): void {
    if (field === 'targetAltFt') {
      this.autopilot.targetAltFt = THREE.MathUtils.clamp(this.autopilot.targetAltFt + delta, 200, 35000);
    } else if (field === 'targetHdgDeg') {
      this.autopilot.targetHdgDeg = ((this.autopilot.targetHdgDeg + delta) % 360 + 360) % 360;
    } else if (field === 'targetSpdKts') {
      this.autopilot.targetSpdKts = THREE.MathUtils.clamp(
        this.autopilot.targetSpdKts + delta,
        Math.round(this.spec.stallSpeedKts * 1.18),
        this.spec.maxSpeedKts
      );
    } else {
      this.autopilot.targetVsFpm = THREE.MathUtils.clamp(this.autopilot.targetVsFpm + delta, -3000, 4000);
    }
  }

  private isOnPavedRunway(x: number, z: number): boolean {
    const onMain =
      Math.abs(x - MAIN_AIRPORT.x) <= MAIN_AIRPORT.width * 0.62 &&
      Math.abs(z - MAIN_AIRPORT.z) <= MAIN_AIRPORT.length * 0.52;
    const onNorth =
      Math.abs(x - NORTH_AIRSTRIP.x) <= NORTH_AIRSTRIP.width * 0.65 &&
      Math.abs(z - NORTH_AIRSTRIP.z) <= NORTH_AIRSTRIP.length * 0.52;
    return onMain || onNorth;
  }

  private getSurfaceElevation(x: number, z: number, terrain: TerrainGenerator): { height: number; onRunway: boolean; isWater: boolean } {
    const terrainH = terrain.getHeightAt(x, z);
    const onRunway = this.isOnPavedRunway(x, z);
    if (onRunway) {
      const rwyBase = Math.abs(x - MAIN_AIRPORT.x) < 400 ? MAIN_AIRPORT.elevation : NORTH_AIRSTRIP.elevation;
      return { height: rwyBase + RUNWAY_SURFACE_OFFSET, onRunway: true, isWater: false };
    }
    return {
      height: Math.max(0, terrainH),
      onRunway: false,
      isWater: terrainH <= 0.05,
    };
  }

  public step(
    dt: number,
    inputs: ControlInputs,
    terrain: TerrainGenerator,
    windVec: THREE.Vector3
  ): void {
    this.justTouchedDown = false;
    if (this.crashed || dt <= 0) return;

    // Sub-step integration when frame delta is large (>20ms) to guarantee zero oscillation or terrain tunneling
    const substeps = dt > 0.022 ? 2 : 1;
    const subDt = dt / substeps;
    for (let s = 0; s < substeps; s++) {
      this.stepSingle(subDt, inputs, terrain, windVec);
      if (this.crashed) break;
    }

    // Safety guard against any non-finite numbers
    if (!Number.isFinite(this.position.x) || !Number.isFinite(this.position.y) || !Number.isFinite(this.position.z)) {
      this.position.set(0, MAIN_AIRPORT.elevation + 1.0, 360);
      this.velocity.set(0, 0, 0);
      this.quaternion.identity();
      this.angularVel.set(0, 0, 0);
    }
  }

  private stepSingle(
    dt: number,
    inputs: ControlInputs,
    terrain: TerrainGenerator,
    windVec: THREE.Vector3
  ): void {
    // 1. Gear animation transition
    const gearTarget = this.gearDown ? 1 : 0;
    if (this.gearTransition !== gearTarget) {
      const rate = 0.55;
      if (this.gearTransition < gearTarget) {
        this.gearTransition = Math.min(1, this.gearTransition + rate * dt);
      } else {
        this.gearTransition = Math.max(0, this.gearTransition - rate * dt);
      }
    }

    // 2. Smooth Autopilot Engagement / Manual Override & Throttle
    this.turbTime += dt;
    const manualOverride = Math.abs(inputs.pitch) > 0.58 || Math.abs(inputs.roll) > 0.58;
    if (this.autopilot.master && (this.onGround || this.stallWarning || manualOverride)) {
      this.autopilot.master = false;
    }
    this.apBlend = THREE.MathUtils.damp(this.apBlend, this.autopilot.master ? 1 : 0, 3.6, dt);

    let effPitch = inputs.pitch;
    let effRoll = inputs.roll;
    let effYaw = inputs.yaw;

    // Compute smoothed airspeed acceleration for autothrottle derivative damping
    const rawAccelKts = dt > 1e-4 ? (this.airspeedMps - this.lastAirspeedMps) / dt / 0.514444 : 0;
    this.lastAirspeedMps = this.airspeedMps;
    this.apAccelFiltered = THREE.MathUtils.damp(this.apAccelFiltered, THREE.MathUtils.clamp(rawAccelKts, -40, 40), 5.0, dt);

    if (this.apBlend > 0.005 && !this.onGround) {
      const altFt = this.position.y * 3.28084;
      const vsFpm = this.verticalSpeedMps * 196.8504;
      const iasKts = this.airspeedMps / 0.514444;
      const pitchRateDeg = THREE.MathUtils.radToDeg(this.angularVel.x);

      // Vertical pitch command: flight-path angle + current AoA + slow anti-windup trim + pitch-rate damping
      let apPitch = 0;
      if (this.autopilot.altHold || this.autopilot.vsHold) {
        const desiredVsFpm = this.autopilot.altHold
          ? THREE.MathUtils.clamp((this.autopilot.targetAltFt - altFt) * 3.6, -2200, 2600)
          : this.autopilot.targetVsFpm;
        const desiredVsMps = desiredVsFpm / 196.8504;
        const vsErr = desiredVsFpm - vsFpm;

        // Exact kinematic flight-path angle needed for desired climb rate at current airspeed
        const gammaDeg = THREE.MathUtils.radToDeg(
          Math.asin(THREE.MathUtils.clamp(desiredVsMps / Math.max(25, this.airspeedMps), -0.32, 0.32))
        );
        const desiredPitchDeg = THREE.MathUtils.clamp(
          gammaDeg + this.aoaDeg + vsErr * 0.0042,
          -12,
          15
        );
        const pitchErr = desiredPitchDeg - this.pitchDeg;

        // Gentle integral trim to cancel longitudinal weathercock stability & airframe-specific trim AoA
        if (this.autopilot.master && Math.abs(pitchErr) < 10) {
          this.apPitchTrim = THREE.MathUtils.clamp(this.apPitchTrim + pitchErr * 0.025 * dt, -0.45, 0.45);
        }
        apPitch = THREE.MathUtils.clamp(
          pitchErr * 0.13 + this.apPitchTrim - pitchRateDeg * 0.028,
          -0.65,
          0.65
        );
      } else {
        // Gentle pitch stabilization to level
        this.apPitchTrim = THREE.MathUtils.damp(this.apPitchTrim, 0, 2.0, dt);
        apPitch = THREE.MathUtils.clamp(-this.pitchDeg * 0.06 - pitchRateDeg * 0.02, -0.35, 0.35);
      }

      // Lateral roll command from Heading Hold or Wing Leveler
      let apRoll = 0;
      if (this.autopilot.hdgHold) {
        const hdgErr = ((this.autopilot.targetHdgDeg - this.headingDeg + 540) % 360) - 180;
        const desiredBankDeg = THREE.MathUtils.clamp(hdgErr * 1.15, -26, 26); // +bank = right turn
        const currentRightBank = -this.rollDeg;
        const rollRateDeg = THREE.MathUtils.radToDeg(this.angularVel.z); // -z = right roll rate
        apRoll = THREE.MathUtils.clamp((desiredBankDeg - currentRightBank) * 0.055 + rollRateDeg * 0.008, -0.55, 0.55);
      } else if (this.autopilot.wingLevel) {
        apRoll = THREE.MathUtils.clamp(this.rollDeg * 0.05, -0.45, 0.45);
      }

      // Speed hold autothrottle (PD + anti-windup integral trim)
      if (this.autopilot.spdHold && inputs.throttleDirect === null && Math.abs(inputs.throttleDelta) < 0.01) {
        const spdErr = this.autopilot.targetSpdKts - iasKts;
        if (this.autopilot.master && (Math.abs(spdErr) < 28 || spdErr < 0)) {
          const iGain = spdErr < 0 ? 0.014 : 0.006;
          this.apThrottleTrim = THREE.MathUtils.clamp(this.apThrottleTrim + spdErr * iGain * dt, 0.02, 1.0);
        }
        const targetThr = THREE.MathUtils.clamp(
          this.apThrottleTrim + spdErr * 0.032 - this.apAccelFiltered * 0.09,
          0.01,
          1.0
        );
        this.throttle = THREE.MathUtils.damp(this.throttle, targetThr, 5.5, dt);
      }

      effPitch = THREE.MathUtils.lerp(inputs.pitch, apPitch, this.apBlend);
      effRoll = THREE.MathUtils.lerp(inputs.roll, apRoll, this.apBlend);
      effYaw = THREE.MathUtils.lerp(inputs.yaw, 0, this.apBlend * 0.8);
    } else if (
      this.handlingMode === 'cruise' &&
      this.autopilot.wingLevel &&
      !this.onGround &&
      Math.abs(inputs.roll) < 0.03 &&
      Math.abs(this.rollDeg) < 35
    ) {
      // Gentle cruise wing-level stability when stick is centered
      effRoll = THREE.MathUtils.clamp(this.rollDeg * 0.012, -0.18, 0.18);
    }

    if (inputs.throttleDirect !== null) {
      this.throttle = THREE.MathUtils.clamp(inputs.throttleDirect, 0, 1);
    } else if (inputs.throttleDelta !== 0) {
      this.throttle = THREE.MathUtils.clamp(this.throttle + inputs.throttleDelta * 0.55 * dt, 0, 1);
    }
    this.brakesOn = inputs.brakes || (this.onGround && this.throttle < 0.03 && this.groundSpeedMps < 14);

    // Auto-start engine if player advances throttle while parked
    if (this.engineState === 'OFF' && this.throttle > 0.12) {
      this.engineState = 'STARTING';
    }

    if (this.engineState === 'STARTING') {
      this.engineRpm = Math.min(0.26, this.engineRpm + 0.18 * dt);
      if (this.engineRpm >= 0.25) {
        this.engineState = 'RUNNING';
      }
    } else if (this.engineState === 'RUNNING') {
      const targetRpm = 0.22 + this.throttle * 0.78;
      this.engineRpm = THREE.MathUtils.damp(this.engineRpm, targetRpm, 2.3, dt);
    } else if (this.engineState === 'SHUTDOWN') {
      this.engineRpm = THREE.MathUtils.damp(this.engineRpm, 0, 1.15, dt);
      if (this.engineRpm < 0.02) {
        this.engineRpm = 0;
        this.engineState = 'OFF';
      }
    }

    // 3. Local aircraft basis vectors
    _forward.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(this.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();

    // 4. Air-relative velocity & atmospheric density (ISA exponential model)
    _airVel.copy(this.velocity).sub(windVec);
    this.airspeedMps = _airVel.length();
    this.groundSpeedMps = this.velocity.length();

    const altM = Math.max(0, this.position.y);
    const rho = 1.225 * Math.exp(-altM / 8500);
    const dynPressure = 0.5 * rho * this.airspeedMps * this.airspeedMps;

    const forwardAir = _airVel.dot(_forward);
    const upAir = _airVel.dot(_up);
    const rightAir = _airVel.dot(_right);

    // Angle of attack (clamped smoothly to avoid jumps when stationary/reversing)
    if (this.airspeedMps > 4.0) {
      const rawAoA = THREE.MathUtils.radToDeg(Math.atan2(-upAir, Math.max(2.0, forwardAir)));
      this.aoaDeg = THREE.MathUtils.clamp(rawAoA, -45, 45);
    } else {
      this.aoaDeg = 0;
    }

    // 5. Aerodynamic Lift, Drag, Sideforce, Thrust, Gravity
    const weightN = this.spec.massKg * 9.81;
    _force.set(0, -weightN, 0);
    _aeroForce.set(0, 0, 0);

    // Engine thrust (decreases naturally with altitude density; idle spool yields realistic ~2.5% residual thrust)
    const idleRpm = 0.22;
    const thrustNorm = Math.max(0, (this.engineRpm - idleRpm) / (1 - idleRpm));
    const thrustCurve =
      this.engineState === 'RUNNING'
        ? 0.025 + 0.975 * Math.pow(thrustNorm, 1.38)
        : this.engineRpm * 0.08;
    const thrustN = this.spec.maxThrustN * thrustCurve * (0.45 + 0.55 * (rho / 1.225));
    _force.addScaledVector(_forward, thrustN);

    // Lift calculation with realistic flaps bonus & post-stall dropoff
    const aoaRad = THREE.MathUtils.degToRad(this.aoaDeg);
    const critRad = THREE.MathUtils.degToRad(this.spec.criticalAoADeg + (this.flapsOn ? 1.5 : 0));
    const flapsBonus = this.flapsOn ? 0.34 : 0;
    const baseCl = 0.19 + flapsBonus;

    let cl = baseCl + this.spec.liftSlope * aoaRad;
    let isStalled = false;

    if (Math.abs(aoaRad) > critRad && this.airspeedMps > 14) {
      isStalled = true;
      const excess = Math.abs(aoaRad) - critRad;
      const stallDrop = Math.exp(-excess * 4.2);
      cl *= 0.36 + 0.64 * stallDrop;
    }

    // Surface probe for ground effect, AGL, and low-altitude water interaction
    const surf = this.getSurfaceElevation(this.position.x, this.position.z, terrain);
    const rawAgl = this.position.y - surf.height;
    this.aglMeters = Math.max(0, rawAgl);
    this.overWater = surf.isWater;
    this.waterProximityFactor =
      !this.onGround && surf.isWater && rawAgl < 24
        ? THREE.MathUtils.clamp(1 - rawAgl / 24, 0, 1)
        : 0;
    const groundEffect = rawAgl < 15 ? 1 + (1 - Math.max(0, rawAgl) / 15) * 0.2 : 1.0;

    if (this.airspeedMps > 1.0) {
      _dragDir.copy(_airVel).normalize().negate();
      _liftDir.crossVectors(_right, _airVel);
      if (_liftDir.lengthSq() > 1e-6) {
        _liftDir.normalize();
      } else {
        _liftDir.copy(_up);
      }

      const liftMag = dynPressure * this.spec.wingAreaM2 * cl * groundEffect;
      _aeroForce.addScaledVector(_liftDir, liftMag);

      // Parasitic + Induced + Gear + Flaps + Stall Drag
      const gearDrag = this.gearTransition * 0.022;
      const flapDrag = this.flapsOn ? 0.028 : 0;
      const stallDrag = isStalled ? 0.28 : 0;
      const cd =
        this.spec.dragCoeffZero +
        gearDrag +
        flapDrag +
        stallDrag +
        this.spec.inducedDragFactor * cl * cl;

      const dragMag = dynPressure * this.spec.wingAreaM2 * cd;
      _aeroForce.addScaledVector(_dragDir, dragMag);

      // Directional weathercock / sideslip restoring force
      _sideDir.copy(_right);
      const sideForce = -rightAir * dynPressure * this.spec.wingAreaM2 * 0.032;
      _aeroForce.addScaledVector(_sideDir, sideForce);

      _force.add(_aeroForce);
    }

    // Stall & overspeed warnings (account for flaps reducing stall speed)
    const iasKts = this.airspeedMps / 0.514444;
    const effectiveStallKts = this.spec.stallSpeedKts * (this.flapsOn ? 0.87 : 1.0);
    this.stallWarning =
      !this.onGround &&
      (isStalled || (iasKts < effectiveStallKts * 1.06 && this.aglMeters > 4.5));
    this.overspeedWarning = iasKts > this.spec.maxSpeedKts * 1.05;

    // 6. Integrate Linear Velocity & Position
    const invMass = 1 / this.spec.massKg;
    this.velocity.addScaledVector(_force, invMass * dt);
    this.position.addScaledVector(this.velocity, dt);

    // Soft world perimeter turnback (15km playable diameter)
    if (Math.abs(this.position.x) > 7400) {
      this.position.x = THREE.MathUtils.clamp(this.position.x, -7400, 7400);
      this.velocity.x *= -0.4;
    }
    if (Math.abs(this.position.z) > 7400) {
      this.position.z = THREE.MathUtils.clamp(this.position.z, -7400, 7400);
      this.velocity.z *= -0.4;
    }

    // 7. Ground / Water Contact & Landing Gear Physics
    const nextSurf = this.getSurfaceElevation(this.position.x, this.position.z, terrain);
    const contactOffset = this.gearTransition > 0.35 ? GEAR_REST_CLEARANCE : -0.4;
    const netVerticalLift = _force.y;

    // Release from ground cleanly once aerodynamic lift overcomes weight and aircraft pitches up
    const liftingOff = this.onGround && netVerticalLift > weightN * 0.08 && this.velocity.y > 0.05;

    if (!liftingOff && this.position.y <= nextSurf.height + contactOffset) {
      const impactSink = -this.velocity.y;

      // Impact damage checks
      if (nextSurf.isWater && (impactSink > 4.0 || this.groundSpeedMps > 6.5)) {
        this.crashed = true;
        this.crashReason = 'Water impact — ditching over open ocean';
        this.velocity.set(0, 0, 0);
        return;
      }
      if (!this.gearDown && impactSink > 3.5) {
        this.crashed = true;
        this.crashReason = 'Belly impact — landing gear was retracted';
        this.velocity.set(0, 0, 0);
        return;
      }
      if (impactSink > 14.5 || Math.abs(this.rollDeg) > 38) {
        this.crashed = true;
        this.crashReason =
          Math.abs(this.rollDeg) > 38
            ? 'Wing strike — excessive bank angle on touchdown'
            : 'Hard landing impact — excessive sink rate';
        this.velocity.set(0, 0, 0);
        return;
      }

      if (!this.onGround && impactSink > 0.55) {
        this.justTouchedDown = true;
        this.lastTouchdownSinkMps = impactSink;
      }

      this.onGround = true;
      this.position.y = nextSurf.height + contactOffset;
      if (this.velocity.y < 0) {
        this.velocity.y = 0;
      }

      // Rolling resistance + wheel brakes + lateral tire friction
      const forwardGround = this.velocity.dot(_forward);
      const sideGround = this.velocity.dot(_right);
      const rollingMu = nextSurf.onRunway
        ? (this.brakesOn ? 0.44 : 0.012)
        : (this.brakesOn ? 0.55 : 0.068);
      const decel = rollingMu * 9.81 * dt;
      const newForward =
        Math.abs(forwardGround) <= decel
          ? 0
          : forwardGround - Math.sign(forwardGround) * decel;

      const newSide = sideGround * Math.exp(-9.0 * dt);
      this.velocity.copy(_forward).multiplyScalar(newForward).addScaledVector(_right, newSide);

      // Level wings on ground and handle nosewheel steering + takeoff rotation
      _euler.setFromQuaternion(this.quaternion, 'YXZ');
      _euler.z = THREE.MathUtils.damp(_euler.z, 0, 12, dt);
      if (_euler.x < -0.02) {
        _euler.x = THREE.MathUtils.damp(_euler.x, 0, 10, dt);
      }

      const steerInput = THREE.MathUtils.clamp(inputs.yaw + inputs.roll * 0.42, -1, 1);
      const steerRate = steerInput * Math.min(1, this.groundSpeedMps / 7) * 0.65;
      _euler.y -= steerRate * dt;

      const rotSpeed = effectiveStallKts * 0.514444 * 0.72;
      if (this.airspeedMps > rotSpeed && inputs.pitch > 0) {
        _euler.x = Math.min(0.24, _euler.x + inputs.pitch * 0.62 * dt);
      } else if (inputs.pitch < 0 || this.airspeedMps < rotSpeed * 0.8) {
        _euler.x = THREE.MathUtils.damp(_euler.x, 0, 6.5, dt);
      }
      this.quaternion.setFromEuler(_euler);
      this.angularVel.set(0, 0, 0);
    } else {
      this.onGround = false;

      // 8. Airborne Rotational Dynamics (Cruise vs Fighter handling modes + real turbulence)
      const isFighter = this.handlingMode === 'fighter';
      const rollGain = isFighter ? 1.24 : 0.78;
      const pitchGain = isFighter ? 1.22 : 0.74;
      const yawGain = isFighter ? 1.18 : 0.85;
      const dampRoll = isFighter ? 9.5 : 5.0;
      const dampPitch = isFighter ? 8.2 : 4.6;
      const dampYaw = isFighter ? 6.8 : 4.2;

      const authority = THREE.MathUtils.clamp(this.airspeedMps / 34, 0.14, 1.32);
      const rollTargetRate = -effRoll * THREE.MathUtils.degToRad(this.spec.rollRateDegPerSec * rollGain) * authority;
      const pitchTargetRate = effPitch * this.spec.pitchAuthority * pitchGain * authority;
      const yawTargetRate = -effYaw * this.spec.yawAuthority * yawGain * authority;

      // Subtle atmospheric wind/storm turbulence (scaled realistically by wind speed)
      const windMag = windVec.length();
      this.turbulenceLevel = THREE.MathUtils.clamp((windMag - 6) / 14, 0, 1);
      const turbRoll =
        this.turbulenceLevel > 0.02
          ? (Math.sin(this.turbTime * 2.3) * 0.6 + Math.cos(this.turbTime * 5.7) * 0.4) * this.turbulenceLevel * 0.08
          : 0;
      const turbPitch =
        this.turbulenceLevel > 0.02
          ? Math.sin(this.turbTime * 3.1 + 1.4) * this.turbulenceLevel * 0.04
          : 0;

      // Natural longitudinal weathercock stability + gentle post-stall nose-drop
      let pitchStability = -this.aoaDeg * (isFighter ? 0.011 : 0.02) * authority;
      if (isStalled) {
        pitchStability -= 0.48;
      }

      this.angularVel.x = THREE.MathUtils.damp(this.angularVel.x, pitchTargetRate + pitchStability + turbPitch, dampPitch, dt);
      this.angularVel.y = THREE.MathUtils.damp(this.angularVel.y, yawTargetRate, dampYaw, dt);
      this.angularVel.z = THREE.MathUtils.damp(this.angularVel.z, rollTargetRate + turbRoll, dampRoll, dt);

      // Apply local control rotations
      _dq.setFromAxisAngle(_axisX, this.angularVel.x * dt);
      this.quaternion.multiply(_dq);
      _dq.setFromAxisAngle(_axisY, this.angularVel.y * dt);
      this.quaternion.multiply(_dq);
      _dq.setFromAxisAngle(_axisZ, this.angularVel.z * dt);
      this.quaternion.multiply(_dq);

      // Coordinated level-turn heading rotation around WORLD UP based on bank angle
      // In Three.js right-handed space: right bank => rollRad < 0 => right turn => negative Y rotation
      const rollRad = THREE.MathUtils.degToRad(this.rollDeg);
      const worldTurnRate = Math.sin(rollRad) * 0.24 * Math.min(1.15, authority);
      if (Math.abs(worldTurnRate) > 0.0005 && Math.abs(this.pitchDeg) < 75) {
        _worldDq.setFromAxisAngle(_axisY, worldTurnRate * dt);
        this.quaternion.premultiply(_worldDq);
      }

      this.quaternion.normalize();
    }

    // 9. Calibrated Telemetry (True load factor G-force along aircraft normal axis)
    this.verticalSpeedMps = this.velocity.y;
    const rawG = this.onGround ? 1.0 : _aeroForce.dot(_up) / weightN;
    this.gForce = THREE.MathUtils.damp(this.gForce, THREE.MathUtils.clamp(rawG, -3.5, 9.0), 8, dt);

    this.updateDerivedAngles();
  }

  private updateDerivedAngles(): void {
    _euler.setFromQuaternion(this.quaternion, 'YXZ');
    this.pitchDeg = THREE.MathUtils.radToDeg(_euler.x);
    this.rollDeg = THREE.MathUtils.radToDeg(_euler.z);
    // In Three.js: forward is -Z. Yaw = 0 -> Heading 000 (North).
    // Turning right = negative Y rotation -> Heading increases 0..360.
    const hdg = (-THREE.MathUtils.radToDeg(_euler.y)) % 360;
    this.headingDeg = (hdg + 360) % 360;
  }
}
