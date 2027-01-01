import * as THREE from 'three';
import { AircraftManager, AircraftRig } from './AircraftManager';
import { FlightPhysics } from './FlightPhysics';
import { TerrainGenerator } from './TerrainGenerator';
import { AircraftCustomization, WingmanFormation } from './types';

const _targetWorld = new THREE.Vector3();
const _localOffset = new THREE.Vector3();
const _delta = new THREE.Vector3();
const _velDir = new THREE.Vector3();

/**
 * Non-combat companion wingman aircraft system.
 * Uses a distinct liveried instance of one of the existing airframes (lightweight LOD mode
 * on software GL / mobile) that smoothly tracks the player's actual flight path in formation.
 */
export class WingmanManager {
  public enabled = false;
  public formation: WingmanFormation = 'echelon_right';
  public formationDistanceM = 42;
  public actualDistanceM = 0;
  public speedKts = 0;

  private scene: THREE.Scene;
  private rig: AircraftRig | null = null;
  private isLowSpec: boolean;
  private maxAniso: number;
  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  private wingmanSpecId = 'sf22_peregrine';

  constructor(scene: THREE.Scene, isLowSpec: boolean, maxAniso: number) {
    this.scene = scene;
    this.isLowSpec = isLowSpec;
    this.maxAniso = maxAniso;
  }

  public setConfig(
    enabled: boolean,
    formation: WingmanFormation,
    distanceM: number,
    playerPhysics: FlightPhysics
  ): void {
    const wasEnabled = this.enabled;
    this.enabled = enabled;
    this.formation = formation;
    this.formationDistanceM = THREE.MathUtils.clamp(distanceM, 24, 110);

    if (enabled && !this.rig) {
      this.spawnRig(playerPhysics);
    }
    if (this.rig) {
      this.rig.root.visible = enabled;
      if (enabled && !wasEnabled) {
        this.snapToFormation(playerPhysics);
      }
    }
  }

  public setPlayerAircraftId(playerAircraftId: string): void {
    // Pick a complementary wingman silhouette for visual contrast
    const companionId =
      playerAircraftId === 'sf22_peregrine'
        ? 'sf7x_albatross'
        : playerAircraftId === 'sf7x_albatross'
          ? 'sf22_peregrine'
          : 'sf22_peregrine';
    if (companionId === this.wingmanSpecId && this.rig) return;
    this.wingmanSpecId = companionId;
    if (this.rig) {
      this.scene.remove(this.rig.root);
      this.rig.dispose();
      this.rig = null;
    }
  }

  private spawnRig(playerPhysics: FlightPhysics): void {
    const spec = AircraftManager.getSpec(this.wingmanSpecId);
    const companionCustom: AircraftCustomization = {
      primaryHex: spec.id === 'sf7x_albatross' ? '#cbd5e1' : '#f1f5f9',
      accentHex: '#0ea5e9',
      livery: 'racing_stripe',
      registration: 'SF-W2',
      cockpitTheme: 'night_glass',
    };
    this.rig = AircraftManager.createAircraft(spec, this.isLowSpec, this.maxAniso, companionCustom);
    this.rig.root.name = 'WingmanCompanion';
    // Lightweight LOD optimization: disable shadow casting on distant companion on low spec
    if (this.isLowSpec) {
      this.rig.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = false;
        }
      });
    }
    this.scene.add(this.rig.root);
    this.snapToFormation(playerPhysics);
  }

  private getFormationOffset(out: THREE.Vector3): THREE.Vector3 {
    const d = this.formationDistanceM;
    switch (this.formation) {
      case 'echelon_left':
        out.set(-d * 0.85, 2.2, d * 0.62);
        break;
      case 'trail':
        out.set(4.0, 3.0, d * 1.15);
        break;
      case 'wedge':
        out.set(d * 0.65, -1.5, d * 0.85);
        break;
      case 'echelon_right':
      default:
        out.set(d * 0.85, 2.2, d * 0.62);
        break;
    }
    return out;
  }

  public snapToFormation(playerPhysics: FlightPhysics): void {
    this.getFormationOffset(_localOffset).applyQuaternion(playerPhysics.quaternion);
    this.pos.copy(playerPhysics.position).add(_localOffset);
    this.vel.copy(playerPhysics.velocity);
    this.quat.copy(playerPhysics.quaternion);
    if (this.rig) {
      this.rig.root.position.copy(this.pos);
      this.rig.root.quaternion.copy(this.quat);
    }
    this.actualDistanceM = this.pos.distanceTo(playerPhysics.position);
  }

  public update(
    dt: number,
    elapsed: number,
    playerPhysics: FlightPhysics,
    terrain: TerrainGenerator,
    isNight: boolean
  ): void {
    if (!this.enabled) {
      this.actualDistanceM = 0;
      this.speedKts = 0;
      return;
    }
    if (!this.rig) {
      this.spawnRig(playerPhysics);
    }
    const rig = this.rig!;
    rig.root.visible = true;

    // 1. Desired world position in player's frame (plus gentle organic pilot station-keeping drift)
    this.getFormationOffset(_localOffset);
    _localOffset.x += Math.sin(elapsed * 0.45) * 1.6;
    _localOffset.y += Math.cos(elapsed * 0.62) * 0.9;
    _localOffset.z += Math.sin(elapsed * 0.35 + 1.2) * 1.8;
    _localOffset.applyQuaternion(playerPhysics.quaternion);
    _targetWorld.copy(playerPhysics.position).add(_localOffset);

    // 2. Separation safety guard (prevent wingman from colliding with player aircraft)
    _delta.copy(this.pos).sub(playerPhysics.position);
    const sepDist = _delta.length();
    if (sepDist < 18) {
      if (sepDist < 0.1) _delta.set(1, 0.2, 0);
      _delta.normalize().multiplyScalar(18 - sepDist);
      _targetWorld.add(_delta.multiplyScalar(1.4));
    }

    // 3. Smooth spring-damped pursuit following player's actual velocity + correction
    const desiredPos = _targetWorld;
    const prevX = this.pos.x;
    const prevY = this.pos.y;
    const prevZ = this.pos.z;

    const stiffness = playerPhysics.onGround ? 4.2 : 2.6;
    const alpha = 1 - Math.exp(-stiffness * dt);
    this.pos.lerp(desiredPos, alpha);

    // Re-sync if player teleported (mission restart/spawn)
    if (this.pos.distanceTo(playerPhysics.position) > 450) {
      this.snapToFormation(playerPhysics);
    }

    // Terrain clearance guard
    const minGround = Math.max(playerPhysics.onGround ? playerPhysics.position.y : 2.5, terrain.getHeightAt(this.pos.x, this.pos.z) + (playerPhysics.onGround ? 0.335 : 8.5));
    if (this.pos.y < minGround) {
      this.pos.y = minGround;
    }

    // Compute actual velocity & speed
    if (dt > 0.0005) {
      _velDir.set((this.pos.x - prevX) / dt, (this.pos.y - prevY) / dt, (this.pos.z - prevZ) / dt);
      this.vel.lerp(_velDir, 1 - Math.exp(-8 * dt));
    }
    this.speedKts = this.vel.length() / 0.514444;
    this.actualDistanceM = this.pos.distanceTo(playerPhysics.position);

    // Smooth orientation tracking player attitude
    this.quat.slerp(playerPhysics.quaternion, 1 - Math.exp(-3.4 * dt));

    rig.root.position.copy(this.pos);
    rig.root.quaternion.copy(this.quat);

    // Sync gear, strobe & afterburner visuals for cohesive presence
    const eased = playerPhysics.gearTransition * playerPhysics.gearTransition * (3 - 2 * playerPhysics.gearTransition);
    const retract = (1 - eased) * (Math.PI * 0.48);
    rig.noseGearPivot.rotation.x = retract;
    rig.leftGearPivot.rotation.z = -retract;
    rig.rightGearPivot.rotation.z = retract;
    const gv = playerPhysics.gearTransition > 0.03;
    rig.noseGearPivot.visible = gv;
    rig.leftGearPivot.visible = gv;
    rig.rightGearPivot.visible = gv;

    const abOn = playerPhysics.throttle > 0.58 && !playerPhysics.onGround;
    for (let i = 0; i < rig.afterburners.length; i++) {
      rig.afterburners[i].visible = abOn;
      rig.burnerCores[i].visible = false;
      rig.shockDiamonds[i].visible = false;
      if (abOn) {
        const sc = 0.6 + (playerPhysics.throttle - 0.58) * 1.4;
        rig.afterburners[i].scale.set(0.65, 0.65, sc);
      }
    }

    const strobeOn = Math.sin(elapsed * 6.5 + 1.1) > 0.88;
    for (let i = 0; i < rig.navLights.length; i++) {
      const m = rig.navLights[i].material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = i === rig.navLights.length - 1 ? (strobeOn ? 3.2 : 0.2) : isNight ? 2.2 : 1.0;
    }
  }

  public dispose(): void {
    if (this.rig) {
      this.scene.remove(this.rig.root);
      this.rig.dispose();
      this.rig = null;
    }
  }
}
