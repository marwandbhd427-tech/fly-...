import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type AssetSourceKind = 'glb' | 'procedural_fallback';

export interface AssetDescriptor {
  id: string;
  label: string;
  /** Optional relative/verified URL to a legally licensed .glb/.gltf file (omit to use procedural fallback without 404s). */
  url?: string;
  license?: string;
  attribution?: string;
  expectedMaxDimM?: number;
  lodDistances?: [number, number, number];
}

export interface AssetValidationReport {
  valid: boolean;
  meshCount: number;
  triangleCount: number;
  materialCount: number;
  size: THREE.Vector3;
  issues: string[];
}

export interface LoadedAssetRecord {
  id: string;
  source: AssetSourceKind;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  mixer: THREE.AnimationMixer | null;
  validation: AssetValidationReport;
  license: string;
}

export interface AssetLoadProgress {
  loaded: number;
  total: number;
  percent: number;
  currentId: string;
}

/**
 * Registry of supported aircraft asset descriptors.
 * NOTE: No unverified third-party external URLs are hardcoded to avoid 404s and licensing issues.
 * To integrate a legally licensed GLB model, place it in /public/assets/aircraft/<id>.glb
 * and set `url`, `license`, and `attribution` on the matching entry below.
 */
export const AIRCRAFT_ASSET_REGISTRY: Record<string, AssetDescriptor> = {
  sf22_peregrine: {
    id: 'sf22_peregrine',
    label: 'SF-22 Peregrine',
    license: 'Original Procedural (Project Skyforce)',
    expectedMaxDimM: 18,
    lodDistances: [0, 95, 340],
  },
  sf7x_albatross: {
    id: 'sf7x_albatross',
    label: 'SF-7X Albatross',
    license: 'Original Procedural (Project Skyforce)',
    expectedMaxDimM: 20,
    lodDistances: [0, 105, 380],
  },
  sf14_horizon: {
    id: 'sf14_horizon',
    label: 'SF-14 Horizon',
    license: 'Original Procedural (Project Skyforce)',
    expectedMaxDimM: 19,
    lodDistances: [0, 100, 360],
  },
};

/**
 * Production GLB/GLTF Asset Pipeline Manager supporting:
 * - LoadingManager progress callbacks
 * - Structural geometry & bounds validation
 * - PBR material normalization (color space, anisotropy, shadow flags, envMapIntensity)
 * - AnimationMixer clip binding
 * - Three.js LOD group construction
 * - Caching and deterministic disposal
 * - Zero-404 graceful fallback to procedural aircraft builders
 */
export class AssetManager {
  private readonly loadingManager: THREE.LoadingManager;
  private readonly gltfLoader: GLTFLoader;
  private readonly cache = new Map<string, LoadedAssetRecord>();
  private readonly maxAnisotropy: number;
  private progressListener: ((p: AssetLoadProgress) => void) | null = null;
  private currentLoadingId = '';

  constructor(maxAnisotropy: number) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
    this.loadingManager = new THREE.LoadingManager();
    this.loadingManager.onProgress = (_url, loaded, total) => {
      if (this.progressListener) {
        this.progressListener({
          loaded,
          total,
          percent: total > 0 ? Math.round((loaded / total) * 100) : 100,
          currentId: this.currentLoadingId,
        });
      }
    };
    this.gltfLoader = new GLTFLoader(this.loadingManager);
  }

  public setProgressListener(cb: ((p: AssetLoadProgress) => void) | null): void {
    this.progressListener = cb;
  }

  /**
   * Validates any loaded Group/GLTF scene graph for finite bounds, meshes, and triangle counts.
   */
  public static validateObject(root: THREE.Object3D, expectedMaxDimM = 40): AssetValidationReport {
    let meshCount = 0;
    let triangleCount = 0;
    const matSet = new Set<THREE.Material>();
    const issues: string[] = [];

    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount++;
        const geo = obj.geometry;
        if (geo) {
          if (geo.index) triangleCount += Math.round(geo.index.count / 3);
          else if (geo.attributes.position) triangleCount += Math.round(geo.attributes.position.count / 3);
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m) matSet.add(m);
        }
      }
    });

    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    if (!box.isEmpty()) {
      box.getSize(size);
      const maxDim = Math.max(size.x, size.y, size.z);
      if (!Number.isFinite(maxDim) || maxDim <= 0) {
        issues.push('Invalid non-finite or zero bounding box');
      } else if (maxDim > expectedMaxDimM * 3) {
        issues.push(`Bounding box (${maxDim.toFixed(1)}m) exceeds expected scale (${expectedMaxDimM}m)`);
      }
    } else {
      issues.push('Empty bounding box');
    }

    if (meshCount === 0) issues.push('No meshes found in asset');

    return {
      valid: issues.length === 0,
      meshCount,
      triangleCount,
      materialCount: matSet.size,
      size,
      issues,
    };
  }

  /**
   * Normalizes imported GLTF PBR materials for consistent ACESFilmic aviation rendering.
   */
  public convertMaterials(root: THREE.Object3D, envMapIntensity = 1.15): void {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat instanceof THREE.MeshStandardMaterial) {
          if (mat.map) {
            mat.map.colorSpace = THREE.SRGBColorSpace;
            mat.map.anisotropy = this.maxAnisotropy;
          }
          if (mat.emissiveMap) {
            mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
            mat.emissiveMap.anisotropy = this.maxAnisotropy;
          }
          if (mat.normalMap) mat.normalMap.anisotropy = this.maxAnisotropy;
          if (mat.roughnessMap) mat.roughnessMap.anisotropy = this.maxAnisotropy;
          if (mat.metalnessMap) mat.metalnessMap.anisotropy = this.maxAnisotropy;
          mat.envMapIntensity = Math.min(2.2, Math.max(0.4, envMapIntensity));
          mat.needsUpdate = true;
        }
      }
    });
  }

  /**
   * Wraps high, medium, and low detail versions of a prop or structure in a Three.js LOD node.
   */
  public static createLODGroup(
    high: THREE.Object3D,
    medium?: THREE.Object3D,
    low?: THREE.Object3D,
    distances: [number, number, number] = [0, 180, 620]
  ): THREE.LOD {
    const lod = new THREE.LOD();
    lod.addLevel(high, distances[0]);
    if (medium) lod.addLevel(medium, distances[1]);
    if (low) lod.addLevel(low, distances[2]);
    return lod;
  }

  /**
   * Attempts to load a verified GLB/GLTF descriptor, validates it, normalizes materials,
   * binds animations, caches it, or invokes the procedural fallback cleanly without 404s.
   */
  public async loadAsset(
    descriptor: AssetDescriptor,
    proceduralFallback: () => THREE.Group
  ): Promise<LoadedAssetRecord> {
    const cached = this.cache.get(descriptor.id);
    if (cached) return cached;

    this.currentLoadingId = descriptor.id;

    // Only issue a network request when a verified URL is explicitly configured.
    if (descriptor.url && descriptor.url.trim().length > 0) {
      try {
        const gltf = await new Promise<GLTF>((resolve, reject) => {
          this.gltfLoader.load(descriptor.url!, resolve, undefined, reject);
        });
        const root = gltf.scene;
        this.convertMaterials(root);
        const validation = AssetManager.validateObject(root, descriptor.expectedMaxDimM ?? 24);
        if (validation.valid) {
          let mixer: THREE.AnimationMixer | null = null;
          if (gltf.animations.length > 0) {
            mixer = new THREE.AnimationMixer(root);
            gltf.animations.forEach((clip) => mixer!.clipAction(clip).play());
          }
          const rec: LoadedAssetRecord = {
            id: descriptor.id,
            source: 'glb',
            scene: root,
            animations: gltf.animations,
            mixer,
            validation,
            license: descriptor.license ?? 'Verified External GLB',
          };
          this.cache.set(descriptor.id, rec);
          return rec;
        }
      } catch {
        // Gracefully fall back to procedural builder if asset is unavailable or fails validation
      }
    }

    const fallbackGroup = proceduralFallback();
    const validation = AssetManager.validateObject(fallbackGroup, descriptor.expectedMaxDimM ?? 24);
    const rec: LoadedAssetRecord = {
      id: descriptor.id,
      source: 'procedural_fallback',
      scene: fallbackGroup,
      animations: [],
      mixer: null,
      validation,
      license: descriptor.license ?? 'Original Procedural (Project Skyforce)',
    };
    this.cache.set(descriptor.id, rec);
    return rec;
  }

  public getCachedReport(): Array<{
    id: string;
    source: AssetSourceKind;
    license: string;
    meshes: number;
    triangles: number;
  }> {
    return Array.from(this.cache.values()).map((r) => ({
      id: r.id,
      source: r.source,
      license: r.license,
      meshes: r.validation.meshCount,
      triangles: r.validation.triangleCount,
    }));
  }

  public dispose(): void {
    this.cache.forEach((rec) => {
      if (rec.mixer) rec.mixer.stopAllAction();
      rec.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m?.dispose());
        }
      });
    });
    this.cache.clear();
  }
}
