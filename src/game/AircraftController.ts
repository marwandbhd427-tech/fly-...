import * as THREE from 'three';
import { AircraftManager, AircraftRig } from './AircraftManager';
import { ControlInputs, FlightPhysics } from './FlightPhysics';
import { FlightTelemetry } from './types';
import { createContactShadowTexture } from './MaterialLibrary';

const _tipL = new THREE.Vector3();
const _tipR = new THREE.Vector3();
const _exhaustPos = new THREE.Vector3();
const _gearLPos = new THREE.Vector3();
const _gearRPos = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _shadowEuler = new THREE.Euler(0, 0, 0, 'YXZ');

function createSoftPuffTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.35, 'rgba(240,246,255,0.5)');
  g.addColorStop(0.7, 'rgba(220,234,250,0.14)');
  g.addColorStop(1, 'rgba(220,234,250,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class AircraftController {
  public rig: AircraftRig;
  private mfdTimer = 0;

  // Pooled soft vapor / contrail / smoke particles (Points for crisp alpha billboard rendering)
  private vaporPoints: THREE.Points;
  private vaporGeo: THREE.BufferGeometry;
  private vaporMat: THREE.PointsMaterial;
  private vaporTex: THREE.CanvasTexture;
  private vaporPos: Float32Array;
  private vaporCol: Float32Array;
  private vaporLife: Float32Array;
  private vaporVel: Float32Array;
  private readonly vaporMax = 280;
  private vaporIndex = 0;
  private trailSpawnTimer = 0;
  private contrailSpawnTimer = 0;
  private wheelSpinAngle = 0;

  // Separate crisp smoke puff pool for touchdown tire smoke & water skim spray
  private smokePoints: THREE.Points;
  private smokeGeo: THREE.BufferGeometry;
  private smokeMat: THREE.PointsMaterial;
  private smokePos: Float32Array;
  private smokeVel: Float32Array;
  private smokeLife: Float32Array;
  private readonly smokeMax = 120;
  private smokeIndex = 0;
  private sprayTimer = 0;
  private effectsScale = 1.0;
  public lastVaporIntensity = 0;

  // Dynamic over-wing condensation vapor sheets & engine heat-haze shimmer plumes
  private vaporSheets: THREE.Mesh[] = [];
  private vaporSheetMat: THREE.MeshBasicMaterial;
  private heatPlumes: THREE.Mesh[] = [];
  private heatPlumeMat: THREE.MeshBasicMaterial;
  private attachedRoot: THREE.Group | null = null;

  // Dynamic ground contact shadow so parked/taxiing/low aircraft feel solidly grounded
  private contactShadowMesh: THREE.Mesh;
  private contactShadowGeo: THREE.PlaneGeometry;
  private contactShadowMat: THREE.MeshBasicMaterial;
  private contactShadowTex: THREE.CanvasTexture;

  constructor(scene: THREE.Scene, rig: AircraftRig) {
    this.rig = rig;
    scene.add(this.rig.root);

    this.vaporTex = createSoftPuffTexture();

    this.contactShadowTex = createContactShadowTexture();
    this.contactShadowGeo = new THREE.PlaneGeometry(16, 18);
    this.contactShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.contactShadowMesh = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    this.contactShadowMesh.renderOrder = 1;
    scene.add(this.contactShadowMesh);

    this.vaporSheetMat = new THREE.MeshBasicMaterial({
      map: this.vaporTex,
      color: 0xf4f8ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.heatPlumeMat = new THREE.MeshBasicMaterial({
      map: this.vaporTex,
      color: 0xffd7aa,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.attachAirframeVfx();

    // 1. Soft billboarded vapor & high-altitude contrails
    this.vaporPos = new Float32Array(this.vaporMax * 3);
    this.vaporCol = new Float32Array(this.vaporMax * 3);
    this.vaporVel = new Float32Array(this.vaporMax * 3);
    this.vaporLife = new Float32Array(this.vaporMax);
    for (let i = 0; i < this.vaporMax; i++) {
      this.vaporPos[i * 3 + 1] = -9999;
      this.vaporCol[i * 3] = 1;
      this.vaporCol[i * 3 + 1] = 1;
      this.vaporCol[i * 3 + 2] = 1;
    }
    this.vaporGeo = new THREE.BufferGeometry();
    this.vaporGeo.setAttribute('position', new THREE.BufferAttribute(this.vaporPos, 3));
    this.vaporGeo.setAttribute('color', new THREE.BufferAttribute(this.vaporCol, 3));

    this.vaporMat = new THREE.PointsMaterial({
      map: this.vaporTex,
      size: 3.8,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.42,
      vertexColors: true,
      depthWrite: false,
    });
    this.vaporPoints = new THREE.Points(this.vaporGeo, this.vaporMat);
    this.vaporPoints.frustumCulled = false;
    scene.add(this.vaporPoints);

    // 2. Soft touchdown tire smoke & low-altitude water spray
    this.smokePos = new Float32Array(this.smokeMax * 3);
    this.smokeVel = new Float32Array(this.smokeMax * 3);
    this.smokeLife = new Float32Array(this.smokeMax);
    for (let i = 0; i < this.smokeMax; i++) {
      this.smokePos[i * 3 + 1] = -9999;
    }
    this.smokeGeo = new THREE.BufferGeometry();
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePos, 3));

    this.smokeMat = new THREE.PointsMaterial({
      map: this.vaporTex,
      color: 0xe6edf5,
      size: 5.2,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.smokePoints = new THREE.Points(this.smokeGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    scene.add(this.smokePoints);
  }

  private attachAirframeVfx(): void {
    // Clean old VFX from previous rig
    if (this.attachedRoot) {
      for (const m of this.vaporSheets) {
        this.attachedRoot.remove(m);
        m.geometry.dispose();
      }
      for (const m of this.heatPlumes) {
        this.attachedRoot.remove(m);
        m.geometry.dispose();
      }
    }
    this.vaporSheets = [];
    this.heatPlumes = [];
    this.attachedRoot = this.rig.root;

    // Soft over-wing condensation vapor sheets (fade in on high-AoA/high-G turns)
    const isDelta = this.rig.spec.id === 'sf7x_albatross';
    const sheetGeo = new THREE.PlaneGeometry(isDelta ? 3.2 : 2.8, isDelta ? 4.4 : 2.6);
    sheetGeo.rotateX(-Math.PI / 2);
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(sheetGeo.clone(), this.vaporSheetMat);
      m.position.set(side * (isDelta ? 2.5 : 2.2), 1.66, isDelta ? 1.55 : 0.75);
      m.visible = false;
      this.rig.root.add(m);
      this.vaporSheets.push(m);
    }
    sheetGeo.dispose();

    // Subtle exhaust heat-haze shimmer cones behind turbine nozzles
    const exZ = isDelta ? 8.35 : 7.15;
    const offsets = this.rig.spec.twinEngine ? [-0.58, 0.58] : [0];
    const hGeo = new THREE.ConeGeometry(0.62, 3.6, 12, 1, true);
    hGeo.rotateX(Math.PI / 2);
    hGeo.translate(0, 0, 1.8);
    for (const ox of offsets) {
      const m = new THREE.Mesh(hGeo.clone(), this.heatPlumeMat);
      m.position.set(ox, 1.62, exZ);
      m.visible = false;
      this.rig.root.add(m);
      this.heatPlumes.push(m);
    }
    hGeo.dispose();
  }

  public setEffectsScale(scale: number): void {
    this.effectsScale = THREE.MathUtils.clamp(scale, 0.25, 1.25);
  }

  public swapRig(scene: THREE.Scene, newRig: AircraftRig): void {
    scene.remove(this.rig.root);
    this.rig.dispose();
    this.rig = newRig;
    scene.add(this.rig.root);
    this.attachAirframeVfx();
  }

  public clearTrails(): void {
    for (let i = 0; i < this.vaporMax; i++) {
      this.vaporLife[i] = 0;
      this.vaporPos[i * 3 + 1] = -9999;
    }
    for (let i = 0; i < this.smokeMax; i++) {
      this.smokeLife[i] = 0;
      this.smokePos[i * 3 + 1] = -9999;
    }
    (this.vaporGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.smokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private spawnVapor(worldPos: THREE.Vector3, brightness: number, driftY = 0.4): void {
    const i = this.vaporIndex;
    this.vaporPos[i * 3] = worldPos.x;
    this.vaporPos[i * 3 + 1] = worldPos.y;
    this.vaporPos[i * 3 + 2] = worldPos.z;
    this.vaporVel[i * 3] = (Math.random() - 0.5) * 1.2;
    this.vaporVel[i * 3 + 1] = driftY + (Math.random() - 0.5) * 0.6;
    this.vaporVel[i * 3 + 2] = (Math.random() - 0.5) * 1.2;
    this.vaporCol[i * 3] = brightness;
    this.vaporCol[i * 3 + 1] = brightness * 0.99;
    this.vaporCol[i * 3 + 2] = brightness * 1.02;
    this.vaporLife[i] = 1.0;
    this.vaporIndex = (this.vaporIndex + 1) % this.vaporMax;
  }

  private spawnSmoke(worldPos: THREE.Vector3, spread = 2.6, rise = 1.8): void {
    const i = this.smokeIndex;
    this.smokePos[i * 3] = worldPos.x + (Math.random() - 0.5) * 0.8;
    this.smokePos[i * 3 + 1] = worldPos.y + 0.15;
    this.smokePos[i * 3 + 2] = worldPos.z + (Math.random() - 0.5) * 0.8;
    this.smokeVel[i * 3] = (Math.random() - 0.5) * spread;
    this.smokeVel[i * 3 + 1] = rise * (0.6 + Math.random() * 0.6);
    this.smokeVel[i * 3 + 2] = (Math.random() - 0.5) * spread;
    this.smokeLife[i] = 1.0;
    this.smokeIndex = (this.smokeIndex + 1) % this.smokeMax;
  }

  public update(
    dt: number,
    elapsed: number,
    physics: FlightPhysics,
    inputs: ControlInputs,
    telemetry: FlightTelemetry,
    isNight: boolean
  ): void {
    // 1. Sync main root transform
    this.rig.root.position.copy(physics.position);
    this.rig.root.quaternion.copy(physics.quaternion);
    this.rig.root.updateMatrixWorld();

    // Dynamic ground contact shadow (fades out gently as aircraft climbs above 18m AGL)
    const showGroundShadow = !physics.overWater && physics.aglMeters < 18.0;
    this.contactShadowMesh.visible = showGroundShadow;
    if (showGroundShadow) {
      const h = Math.max(0, physics.aglMeters);
      const t = THREE.MathUtils.clamp(h / 18.0, 0, 1);
      const groundY = physics.position.y - h + 0.10;
      _shadowEuler.setFromQuaternion(physics.quaternion, 'YXZ');
      this.contactShadowMesh.position.set(physics.position.x, groundY, physics.position.z);
      this.contactShadowMesh.rotation.set(0, _shadowEuler.y, 0);
      const sc = (1.02 + t * 0.55) * (this.rig.spec.wingSpanM / 13.5);
      const lenScale = this.rig.spec.id === 'sf7x_albatross' ? 1.12 : this.rig.spec.id === 'sf14_horizon' ? 0.94 : 1.0;
      this.contactShadowMesh.scale.set(sc, 1, sc * lenScale);
      this.contactShadowMat.opacity = (isNight ? 0.42 : 0.88) * (1 - t * t);
    }

    // 2. Smooth control surface deflections (aerodynamically corrected signs)
    const targetAil = inputs.roll * 0.42;
    this.rig.aileronLeft.rotation.x = THREE.MathUtils.damp(this.rig.aileronLeft.rotation.x, targetAil, 14, dt);
    this.rig.aileronRight.rotation.x = THREE.MathUtils.damp(this.rig.aileronRight.rotation.x, -targetAil, 14, dt);

    // Flaps deploy downward cleanly when toggled
    const targetFlap = physics.flapsOn ? 0.52 : 0;
    this.rig.flapLeft.rotation.x = THREE.MathUtils.damp(this.rig.flapLeft.rotation.x, targetFlap, 6, dt);
    this.rig.flapRight.rotation.x = THREE.MathUtils.damp(this.rig.flapRight.rotation.x, targetFlap, 6, dt);

    this.rig.elevatorPivot.rotation.x = THREE.MathUtils.damp(
      this.rig.elevatorPivot.rotation.x,
      -inputs.pitch * 0.36,
      14,
      dt
    );
    for (const rPivot of this.rig.rudderPivots) {
      rPivot.rotation.y = THREE.MathUtils.damp(rPivot.rotation.y, -inputs.yaw * 0.38, 14, dt);
    }

    // Animate interior cockpit throttle lever, HOTAS stick & rudder pedals
    this.rig.throttleLever.rotation.x = THREE.MathUtils.damp(
      this.rig.throttleLever.rotation.x,
      0.38 - physics.throttle * 0.88,
      10,
      dt
    );
    this.rig.controlStick.rotation.x = THREE.MathUtils.damp(
      this.rig.controlStick.rotation.x,
      inputs.pitch * 0.28,
      14,
      dt
    );
    this.rig.controlStick.rotation.z = THREE.MathUtils.damp(
      this.rig.controlStick.rotation.z,
      -inputs.roll * 0.32,
      14,
      dt
    );
    this.rig.rudderPedals.rotation.y = THREE.MathUtils.damp(
      this.rig.rudderPedals.rotation.y,
      -inputs.yaw * 0.22,
      12,
      dt
    );

    // 3. Smooth landing gear retraction + nosewheel steering + wheel spin
    const eased = physics.gearTransition * physics.gearTransition * (3 - 2 * physics.gearTransition);
    const retractAngle = (1 - eased) * (Math.PI * 0.48);
    this.rig.noseGearPivot.rotation.x = retractAngle;
    this.rig.leftGearPivot.rotation.z = -retractAngle;
    this.rig.rightGearPivot.rotation.z = retractAngle;
    const gearVisible = physics.gearTransition > 0.03;
    this.rig.noseGearPivot.visible = gearVisible;
    this.rig.leftGearPivot.visible = gearVisible;
    this.rig.rightGearPivot.visible = gearVisible;

    const steerTarget = physics.onGround ? -THREE.MathUtils.clamp(inputs.yaw + inputs.roll * 0.42, -1, 1) * 0.38 : 0;
    this.rig.noseWheelSteer.rotation.y = THREE.MathUtils.damp(this.rig.noseWheelSteer.rotation.y, steerTarget, 10, dt);

    if (physics.onGround && physics.groundSpeedMps > 0.3) {
      this.wheelSpinAngle -= (physics.groundSpeedMps / 0.28) * dt;
      for (const w of this.rig.wheels) {
        w.rotation.x = this.wheelSpinAngle;
      }
    }

    // 4. Engine afterburner plume + hot inner core + pulsing shock diamonds
    const abActive = physics.engineState === 'RUNNING' && physics.throttle > 0.44;
    const flicker = 0.9 + Math.sin(elapsed * 52) * 0.07 + Math.cos(elapsed * 79) * 0.03;
    const abScale = abActive ? ((physics.throttle - 0.44) / 0.56) * 1.55 * flicker : 0;
    for (let i = 0; i < this.rig.afterburners.length; i++) {
      const flame = this.rig.afterburners[i];
      const core = this.rig.burnerCores[i];
      const dia = this.rig.shockDiamonds[i];
      flame.visible = abActive;
      core.visible = abActive && physics.throttle > 0.58;
      dia.visible = abActive && physics.throttle > 0.72;
      if (abActive) {
        flame.scale.set(0.65 + abScale * 0.22, 0.65 + abScale * 0.22, Math.max(0.18, abScale));
        if (core.visible) {
          core.scale.set(0.55 + abScale * 0.14, 0.55 + abScale * 0.14, Math.max(0.16, abScale * 0.74));
        }
        if (dia.visible) {
          dia.scale.setScalar(0.75 + Math.sin(elapsed * 64 + i) * 0.22);
        }
      }
    }

    // 5. Navigation lights, tail strobe & wing-root landing lights
    const strobeOn = Math.sin(elapsed * 6.5) > 0.88;
    for (let i = 0; i < this.rig.navLights.length; i++) {
      const mat = this.rig.navLights[i].material as THREE.MeshStandardMaterial;
      if (i === this.rig.navLights.length - 1) {
        mat.emissiveIntensity = strobeOn ? 3.5 : 0.22;
      } else {
        mat.emissiveIntensity = isNight ? 2.4 : 1.15;
      }
    }
    const llOn = (physics.gearDown && physics.engineState === 'RUNNING') || isNight;
    for (const ll of this.rig.landingLights) {
      const mat = ll.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = llOn ? (isNight ? 3.2 : 1.8) : 0.1;
    }

    // 6. Wingtip vortices, over-wing condensation vapor, exhaust heat distortion & contrails
    const humidity = 0.25 + telemetry.rainIntensity * 0.65 + telemetry.cloudCoverage * 0.35;
    const aoaLoad = Math.max(0, (Math.abs(physics.aoaDeg) - 6.5) / 10);
    const gLoad = Math.max(0, (Math.abs(physics.gForce) - 1.5) / 2.5);
    const spdLoad = Math.max(0, (physics.airspeedMps - 85) / 140);
    const vaporTarget = !physics.onGround
      ? THREE.MathUtils.clamp((aoaLoad * 0.65 + gLoad * 0.55) * (0.55 + humidity * 0.55) * Math.min(1, spdLoad + 0.35), 0, 1)
      : 0;
    this.lastVaporIntensity = THREE.MathUtils.damp(this.lastVaporIntensity, vaporTarget, 6.0, dt);

    // Over-wing condensation vapor sheets
    const showSheets = this.lastVaporIntensity > 0.05;
    this.vaporSheetMat.opacity = this.lastVaporIntensity * (isNight ? 0.22 : 0.44);
    for (const s of this.vaporSheets) {
      s.visible = showSheets;
      if (showSheets) {
        const sc = 0.85 + this.lastVaporIntensity * 0.45 + Math.sin(elapsed * 24) * 0.04;
        s.scale.set(sc, 1, sc);
      }
    }

    // Engine heat-haze distortion shimmer cones (visible when turbine runs at mid-high throttle)
    const heatFactor =
      physics.engineState === 'RUNNING' && physics.engineRpm > 0.38
        ? THREE.MathUtils.clamp((physics.engineRpm - 0.38) / 0.62, 0, 1)
        : 0;
    const showHeat = heatFactor > 0.05 && this.effectsScale >= 0.45;
    this.heatPlumeMat.opacity = heatFactor * (isNight ? 0.16 : 0.085);
    for (let i = 0; i < this.heatPlumes.length; i++) {
      const hp = this.heatPlumes[i];
      hp.visible = showHeat;
      if (showHeat) {
        const wobble = 0.92 + Math.sin(elapsed * 42 + i * 2.1) * 0.08;
        const speedShrink = THREE.MathUtils.clamp(1.2 - physics.airspeedMps / 360, 0.55, 1.15);
        hp.scale.set(wobble, wobble, (0.7 + heatFactor * 1.1) * speedShrink);
      }
    }

    // Wingtip condensation vortices (scaled by atmospheric conditions & effects quality)
    const highLoad =
      !physics.onGround &&
      (this.lastVaporIntensity > 0.16 || Math.abs(physics.aoaDeg) > 7.5 || Math.abs(physics.gForce) > 1.85 || physics.airspeedMps > 125);
    if (highLoad) {
      this.trailSpawnTimer += dt;
      const interval = 0.028 / this.effectsScale;
      if (this.trailSpawnTimer > interval) {
        this.trailSpawnTimer = 0;
        const halfSpan = this.rig.spec.wingSpanM * 0.5;
        const tipZ = this.rig.spec.id === 'sf7x_albatross' ? 3.65 : 2.1;
        _tipL.set(-halfSpan, 1.54, tipZ).applyMatrix4(this.rig.root.matrixWorld);
        _tipR.set(halfSpan, 1.54, tipZ).applyMatrix4(this.rig.root.matrixWorld);
        this.spawnVapor(_tipL, isNight ? 0.52 : 0.96, 0.2);
        this.spawnVapor(_tipR, isNight ? 0.52 : 0.96, 0.2);
      }
    }

    const highAltContrail =
      !physics.onGround &&
      physics.engineState === 'RUNNING' &&
      physics.engineRpm > 0.45 &&
      physics.position.y > 950;
    if (highAltContrail) {
      this.contrailSpawnTimer += dt;
      const interval = 0.032 / this.effectsScale;
      if (this.contrailSpawnTimer > interval) {
        this.contrailSpawnTimer = 0;
        const exZ = this.rig.spec.id === 'sf7x_albatross' ? 8.1 : 6.9;
        const offsets = this.rig.spec.twinEngine ? [-0.6, 0.6] : [0];
        for (const ox of offsets) {
          _exhaustPos.set(ox, 1.62, exZ).applyMatrix4(this.rig.root.matrixWorld);
          this.spawnVapor(_exhaustPos, isNight ? 0.45 : 0.98, 0.55);
        }
      }
    }

    // Touchdown tire smoke burst
    if (physics.justTouchedDown) {
      _gearLPos.set(-1.38, 0.05, 0.85).applyMatrix4(this.rig.root.matrixWorld);
      _gearRPos.set(1.38, 0.05, 0.85).applyMatrix4(this.rig.root.matrixWorld);
      const bursts = Math.max(2, Math.round(Math.min(10, 4 + physics.lastTouchdownSinkMps * 1.2) * this.effectsScale));
      for (let b = 0; b < bursts; b++) {
        this.spawnSmoke(_gearLPos, 3.2, 1.6);
        this.spawnSmoke(_gearRPos, 3.2, 1.6);
      }
    }

    // Low-altitude ocean surface spray & wake plumes tied directly to waterProximityFactor
    if (physics.waterProximityFactor > 0.08 && physics.airspeedMps > 38) {
      this.sprayTimer += dt;
      const interval = (0.065 - physics.waterProximityFactor * 0.038) / this.effectsScale;
      if (this.sprayTimer > interval) {
        this.sprayTimer = 0;
        const spreadX = (Math.random() - 0.5) * 4.5 * physics.waterProximityFactor;
        _exhaustPos.set(physics.position.x + spreadX, 0.45, physics.position.z + 2.0);
        this.spawnSmoke(_exhaustPos, 5.2 + physics.waterProximityFactor * 4.0, 2.2 + physics.waterProximityFactor * 2.8);
      }
    }

    // Integrate vapor & smoke particles
    const vAttr = this.vaporGeo.attributes.position as THREE.BufferAttribute;
    let vDirty = false;
    for (let i = 0; i < this.vaporMax; i++) {
      if (this.vaporLife[i] > 0) {
        this.vaporLife[i] = Math.max(0, this.vaporLife[i] - dt * 0.55);
        if (this.vaporLife[i] <= 0.01) {
          this.vaporPos[i * 3 + 1] = -9999;
        } else {
          this.vaporPos[i * 3] += this.vaporVel[i * 3] * dt;
          this.vaporPos[i * 3 + 1] += this.vaporVel[i * 3 + 1] * dt;
          this.vaporPos[i * 3 + 2] += this.vaporVel[i * 3 + 2] * dt;
        }
        vDirty = true;
      }
    }
    if (vDirty) vAttr.needsUpdate = true;

    const sAttr = this.smokeGeo.attributes.position as THREE.BufferAttribute;
    let sDirty = false;
    for (let i = 0; i < this.smokeMax; i++) {
      if (this.smokeLife[i] > 0) {
        this.smokeLife[i] = Math.max(0, this.smokeLife[i] - dt * 0.72);
        if (this.smokeLife[i] <= 0.01) {
          this.smokePos[i * 3 + 1] = -9999;
        } else {
          this.smokePos[i * 3] += this.smokeVel[i * 3] * dt;
          this.smokePos[i * 3 + 1] += this.smokeVel[i * 3 + 1] * dt;
          this.smokePos[i * 3 + 2] += this.smokeVel[i * 3 + 2] * dt;
        }
        sDirty = true;
      }
    }
    if (sDirty) sAttr.needsUpdate = true;

    // Dummy unused silence guard
    _dummy.position.set(0, 0, 0);

    // 7. Update 3D Cockpit MFD screen (~15Hz)
    this.mfdTimer += dt;
    if (this.mfdTimer >= 0.066) {
      this.mfdTimer = 0;
      AircraftManager.updateCockpitMFD(this.rig, telemetry);
    }
  }

  public dispose(): void {
    for (const m of this.vaporSheets) m.geometry.dispose();
    for (const m of this.heatPlumes) m.geometry.dispose();
    this.vaporSheetMat.dispose();
    this.heatPlumeMat.dispose();
    this.vaporGeo.dispose();
    this.vaporMat.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.vaporTex.dispose();
    this.contactShadowGeo.dispose();
    this.contactShadowMat.dispose();
    this.contactShadowTex.dispose();
    this.rig.dispose();
  }
}
