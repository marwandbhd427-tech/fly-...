import * as THREE from 'three';
import { AircraftRig } from './AircraftManager';
import { FlightPhysics } from './FlightPhysics';
import { TerrainGenerator } from './TerrainGenerator';
import { CameraMode, HangarViewMode } from './types';

const _desiredPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _cockpitWorld = new THREE.Vector3();
const _cockpitQuat = new THREE.Quaternion();
const _offsetVec = new THREE.Vector3();

export class CameraManager {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'chase';

  private currentPos = new THREE.Vector3(0, 14, 385);
  private currentLook = new THREE.Vector3(0, 9, 360);
  private freeAzimuth = 0.45;
  private freeElevation = 0.25;
  private freeDistance = 22;
  private cinematicAngle = 0.6;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private shakeTime = 0;
  private headLagY = 0;
  private headLagX = 0;
  private modeBlend = 1.0;
  private lastActiveMode: CameraMode = 'chase';
  public fovOffsetDeg = 0;
  public hangarViewMode: HangarViewMode = 'orbit';
  private isHangarActive = false;

  constructor(aspect: number, domElement: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(64, aspect, 0.2, 24000);

    domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    domElement.addEventListener('wheel', this.onWheel, { passive: true });
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.mode !== 'free' && this.mode !== 'cinematic' && !(this.isHangarActive && this.hangarViewMode === 'orbit')) return;
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.freeAzimuth -= dx * 0.006;
    this.freeElevation = THREE.MathUtils.clamp(this.freeElevation + dy * 0.005, -0.35, 1.35);
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.mode !== 'free' && !(this.isHangarActive && this.hangarViewMode === 'orbit')) return;
    this.freeDistance = THREE.MathUtils.clamp(this.freeDistance + e.deltaY * 0.02, 10, 65);
  };

  public setFovOffset(deg: number): void {
    this.fovOffsetDeg = THREE.MathUtils.clamp(deg, -10, 15);
  }

  public setHangarViewMode(mode: HangarViewMode): void {
    this.hangarViewMode = mode;
  }

  public cycleMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'cockpit', 'free'];
    const idx = order.indexOf(this.mode);
    this.mode = order[(idx + 1) % order.length];
    return this.mode;
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  public snapToAircraft(physics: FlightPhysics): void {
    _forward.set(0, 0, -1).applyQuaternion(physics.quaternion);
    this.currentPos
      .copy(physics.position)
      .addScaledVector(_forward, -20)
      .add(_offsetVec.set(0, 5.5, 0));
    this.currentLook.copy(physics.position).addScaledVector(_forward, 12);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
    this.headLagX = 0;
    this.headLagY = 0;
    this.modeBlend = 1.0;
    this.lastActiveMode = this.mode;
  }

  public update(
    dt: number,
    physics: FlightPhysics,
    rig: AircraftRig,
    terrain: TerrainGenerator,
    isShowcaseMode: boolean,
    isHangarPreview = false
  ): void {
    this.isHangarActive = isHangarPreview;
    const activeMode: CameraMode = isHangarPreview
      ? this.hangarViewMode === 'cockpit'
        ? 'cockpit'
        : 'cinematic'
      : isShowcaseMode
        ? 'cinematic'
        : this.mode;
    if (activeMode !== this.lastActiveMode) {
      this.lastActiveMode = activeMode;
      this.modeBlend = 0.0;
    }
    this.modeBlend = Math.min(1.0, this.modeBlend + dt * 3.8);
    this.shakeTime += dt;

    // Tactile micro-buffet from stall warning, runway rollout, high speed, turbulence, or water skim
    let buffetAmp = 0;
    if (!isShowcaseMode && !isHangarPreview && !physics.crashed) {
      if (physics.stallWarning) {
        buffetAmp += 0.045;
      }
      if (physics.onGround && physics.groundSpeedMps > 8) {
        buffetAmp += Math.min(0.032, (physics.groundSpeedMps / 75) * 0.025);
      } else {
        if (physics.airspeedMps > 210) {
          buffetAmp += Math.min(0.018, ((physics.airspeedMps - 210) / 140) * 0.018);
        }
        if (physics.turbulenceLevel > 0.05) {
          buffetAmp += physics.turbulenceLevel * 0.018;
        }
        if (physics.waterProximityFactor > 0.1) {
          buffetAmp += physics.waterProximityFactor * 0.012;
        }
      }
    }
    const shakeX = Math.sin(this.shakeTime * 37.0) * buffetAmp;
    const shakeY = Math.cos(this.shakeTime * 43.0) * buffetAmp * 0.85;

    if (activeMode === 'cockpit') {
      // Exact pilot eye placement inside 3D cockpit with damped G-force head lag.
      // Snap immediately into the cockpit so the camera never clips through the dorsal spine or tail during transitions.
      rig.cockpitAnchor.getWorldPosition(_cockpitWorld);
      rig.root.getWorldQuaternion(_cockpitQuat);
      _up.set(0, 1, 0).applyQuaternion(_cockpitQuat);
      _right.set(1, 0, 0).applyQuaternion(_cockpitQuat);

      const targetLagY = THREE.MathUtils.clamp(-(physics.gForce - 1.0) * 0.022, -0.055, 0.055);
      const targetLagX = THREE.MathUtils.clamp(-physics.angularVel.y * 0.045, -0.035, 0.035);
      this.headLagY = THREE.MathUtils.damp(this.headLagY, targetLagY, 8, dt);
      this.headLagX = THREE.MathUtils.damp(this.headLagX, targetLagX, 8, dt);

      _cockpitWorld
        .addScaledVector(_up, this.headLagY + shakeY * 0.45)
        .addScaledVector(_right, this.headLagX + shakeX * 0.45);

      this.camera.position.copy(_cockpitWorld);
      this.camera.quaternion.copy(_cockpitQuat);
      this.currentPos.copy(_cockpitWorld);
      this.modeBlend = 1.0;

      const targetFov = THREE.MathUtils.clamp(74 + this.fovOffsetDeg, 54, 94);
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (activeMode === 'cinematic') {
      const forward = _forward.set(0, 0, -1).applyQuaternion(physics.quaternion).normalize();
      const baseYaw = Math.atan2(forward.x, forward.z);
      if (!this.isDragging) {
        this.cinematicAngle += dt * (isHangarPreview ? 0.16 : 0.14);
      } else {
        this.cinematicAngle = this.freeAzimuth;
      }
      // Frame a dramatic front-3/4 aviation hero view on title & Hangar instead of staring down the tailpipe
      const angle = isHangarPreview
        ? baseYaw + 0.72 + (this.cinematicAngle - 0.6) * 0.55
        : baseYaw + 0.62 + Math.sin(this.cinematicAngle * 0.45) * 0.34;
      const dist = isHangarPreview ? THREE.MathUtils.clamp(this.freeDistance, 14, 30) : 16.5;
      const elev = isHangarPreview
        ? THREE.MathUtils.clamp(3.0 + Math.sin(this.freeElevation) * 5.5, 1.8, 11.0)
        : 3.1 + Math.sin(this.cinematicAngle * 0.4) * 0.55;

      _desiredPos.set(
        physics.position.x + Math.sin(angle) * dist,
        physics.position.y + elev,
        physics.position.z + Math.cos(angle) * dist
      );

      // Compute camera-right vector so Hangar & Title aircraft sit cleanly in the open right 62% of the viewport
      _lookTarget.copy(physics.position).add(_offsetVec.set(0, 1.75, 0));
      const toCenterX = _lookTarget.x - _desiredPos.x;
      const toCenterZ = _lookTarget.z - _desiredPos.z;
      const lenXZ = Math.hypot(toCenterX, toCenterZ) || 1;
      // Right vector = normalize(forward x up) = (-fwdZ, 0, fwdX)
      const camRightX = -toCenterZ / lenXZ;
      const camRightZ = toCenterX / lenXZ;
      const screenLeftOffset = isHangarPreview ? -3.4 : -2.6;
      _lookTarget.x += camRightX * screenLeftOffset;
      _lookTarget.z += camRightZ * screenLeftOffset;

      // Snap immediately when entering Hangar or title showcase so frames are crisp right away
      if (this.modeBlend < 0.25) {
        this.currentPos.copy(_desiredPos);
        this.currentLook.copy(_lookTarget);
      } else {
        this.currentPos.x = THREE.MathUtils.damp(this.currentPos.x, _desiredPos.x, 6, dt);
        this.currentPos.y = THREE.MathUtils.damp(this.currentPos.y, _desiredPos.y, 6, dt);
        this.currentPos.z = THREE.MathUtils.damp(this.currentPos.z, _desiredPos.z, 6, dt);
        this.currentLook.lerp(_lookTarget, 1 - Math.exp(-8 * dt));
      }
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLook);

      const targetFov = THREE.MathUtils.clamp((isHangarPreview ? 48 : 50) + this.fovOffsetDeg * 0.5, 42, 74);
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (activeMode === 'free') {
      const cosE = Math.cos(this.freeElevation);
      _desiredPos.set(
        physics.position.x + Math.cos(this.freeAzimuth) * cosE * this.freeDistance,
        physics.position.y + 2.0 + Math.sin(this.freeElevation) * this.freeDistance,
        physics.position.z + Math.sin(this.freeAzimuth) * cosE * this.freeDistance
      );
      const minH = Math.max(1.5, terrain.getHeightAt(_desiredPos.x, _desiredPos.z) + 2.2);
      if (_desiredPos.y < minH) _desiredPos.y = minH;

      this.currentPos.lerp(_desiredPos, 1 - Math.exp(-10 * dt));
      _lookTarget.copy(physics.position).add(_offsetVec.set(0, 1.8, 0));
      this.currentLook.lerp(_lookTarget, 1 - Math.exp(-12 * dt));
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLook);

      const targetFov = 62;
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 8, dt);
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    // Default: Smooth Third-Person Chase Camera
    _forward.set(0, 0, -1).applyQuaternion(physics.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(physics.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(physics.quaternion).normalize();

    const speedRatio = THREE.MathUtils.clamp(physics.airspeedMps / 220, 0, 1);
    const chaseDist = 17.5 + speedRatio * 4.5;
    const chaseHeight = 4.2 + speedRatio * 0.8;

    _desiredPos
      .copy(physics.position)
      .addScaledVector(_forward, -chaseDist)
      .addScaledVector(_up, chaseHeight);

    // Prevent camera from clipping below terrain or ocean
    const groundFloor = Math.max(1.8, terrain.getHeightAt(_desiredPos.x, _desiredPos.z) + 2.4);
    if (_desiredPos.y < groundFloor) {
      _desiredPos.y = groundFloor;
    }

    const posAlpha = 1 - Math.exp(-9.5 * dt);
    this.currentPos.lerp(_desiredPos, posAlpha);

    _lookTarget
      .copy(physics.position)
      .addScaledVector(_forward, 16)
      .addScaledVector(_up, 1.4);

    const lookAlpha = 1 - Math.exp(-14 * dt);
    this.currentLook.lerp(_lookTarget, lookAlpha);

    this.camera.position
      .copy(this.currentPos)
      .addScaledVector(_right, shakeX * 2.2)
      .addScaledVector(_up, shakeY * 2.2);
    this.camera.lookAt(this.currentLook);

    // Dynamic speed FOV widening + user offset
    const targetFov = THREE.MathUtils.clamp(62 + speedRatio * 14 + this.fovOffsetDeg, 48, 96);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  public dispose(domElement: HTMLElement): void {
    domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    domElement.removeEventListener('wheel', this.onWheel);
  }
}
