import * as THREE from 'three';
import { WeatherPresetId } from './types';

export interface WeatherState {
  preset: WeatherPresetId;
  timeOfDayHours: number; // 0..24
  windDirectionDeg: number;
  windSpeedMps: number;
  rainIntensity: number; // 0..1
  fogDensity: number;
  cloudCoverage: number;
  sunElevationRad: number;
  sunDirection: THREE.Vector3;
  horizonColor: THREE.Color;
  zenithColor: THREE.Color;
  isNight: boolean;
  recommendedExposure: number;
  turbulenceLevel: number;
  lightningFlash: number;
}

const _windVec = new THREE.Vector3();
const _zeroVec = new THREE.Vector3();
const _dayZenith = new THREE.Color(0x1f5ca8);
const _dayHorizon = new THREE.Color(0xa6cde8);
const _goldenZenith = new THREE.Color(0x3a4a78);
const _goldenHorizon = new THREE.Color(0xf29f66);
const _nightZenith = new THREE.Color(0x050a16);
const _nightHorizon = new THREE.Color(0x132036);
const _stormTint = new THREE.Color(0x4f5c6b);
const _sunBase = new THREE.Color(0xfff5e0);
const _sunGold = new THREE.Color(0xff9248);
const _sunCol = new THREE.Color();
const _white = new THREE.Color(0xffffff);

export class WeatherManager {
  public readonly state: WeatherState;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly fog: THREE.FogExp2;

  private skyMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private starsPoints: THREE.Points;
  private starsMat: THREE.PointsMaterial;
  private rainLines: THREE.LineSegments;
  private rainGeo: THREE.BufferGeometry;
  private rainMat: THREE.LineBasicMaterial;
  private rainDrops: { x: number; y: number; z: number }[] = [];
  private rainCount = 520;
  private dynamicCycle = true;
  private gustTime = 0;
  private targetWindDirDeg = 240;
  private targetWindSpeedMps = 4.0;
  private targetRainIntensity = 0;
  private targetFogDensity = 0.00012;
  private targetCloudCoverage = 0.42;
  private targetTimeOfDay = 10.0;
  private transitioningTime = false;
  private lightningTimer = 8.0;

  constructor(scene: THREE.Scene, enableShadows: boolean) {
    this.state = {
      preset: 'clear',
      timeOfDayHours: 9.5,
      windDirectionDeg: 245,
      windSpeedMps: 4.5,
      rainIntensity: 0,
      fogDensity: 0.00014,
      cloudCoverage: 0.45,
      sunElevationRad: 0.5,
      sunDirection: new THREE.Vector3(0.4, 0.7, -0.5).normalize(),
      horizonColor: new THREE.Color(0xaed2ee),
      zenithColor: new THREE.Color(0x2867a8),
      isNight: false,
      recommendedExposure: 1.04,
      turbulenceLevel: 0,
      lightningFlash: 0,
    };

    // Horizon-matched exponential fog
    this.fog = new THREE.FogExp2(0xaed2ee, 0.00014);
    scene.fog = this.fog;

    // Warm key sunlight with tight aircraft-following shadow frustum
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
    this.sunLight.castShadow = enableShadows;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    const d = 170;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 950;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.03;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Cool sky / warm earth hemisphere fill
    this.hemiLight = new THREE.HemisphereLight(0x8ec5f8, 0x3b4834, 0.85);
    scene.add(this.hemiLight);

    // Subtle cool rim/backlight for aircraft metallic definition
    this.rimLight = new THREE.DirectionalLight(0x8ab8e8, 0.45);
    this.rimLight.position.set(-100, 60, 120);
    scene.add(this.rimLight);
    scene.add(this.rimLight.target);

    // Atmospheric scattering sky dome with built-in drifting FBM high-altitude cloud deck
    const skyGeo = new THREE.SphereGeometry(18000, 40, 24);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenithColor: { value: new THREE.Color(0x2867a8) },
        uHorizonColor: { value: new THREE.Color(0xaed2ee) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.5) },
        uSunColor: { value: new THREE.Color(0xfff4d6) },
        uNightFactor: { value: 0.0 },
        uTime: { value: 0.0 },
        uCloudCoverage: { value: 0.45 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        uniform float uTime;
        uniform float uCloudCoverage;
        varying vec3 vWorldDir;

        float sHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float sNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x),
            mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * sNoise(p);
            p = rot * p * 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          vec3 sunD = normalize(uSunDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float below = clamp(-dir.y * 4.0, 0.0, 1.0);

          // Rayleigh-style vertical gradient with warm horizon atmospheric band
          float curve = pow(h, 0.52);
          vec3 sky = mix(uHorizonColor, uZenithColor, curve);
          float horizonBand = exp(-h * 9.0) * (1.0 - uNightFactor * 0.72);
          sky = mix(sky, mix(uHorizonColor, uSunColor, 0.35), horizonBand * 0.42);
          sky = mix(sky, uHorizonColor * 0.72, below);

          // Mie scattering glow + solar disc
          float sunDot = max(dot(dir, sunD), 0.0);
          float halo = pow(sunDot, 10.0) * (0.45 - uNightFactor * 0.38);
          float corona = pow(sunDot, 180.0) * (0.78 - uNightFactor * 0.72);
          float disc = smoothstep(0.99925, 0.99968, sunDot) * (1.0 - uNightFactor * 0.96);
          sky += uSunColor * (halo + corona + disc * 1.5);

          // Procedural drifting high-altitude cirrus & altocumulus sky deck
          if (dir.y > 0.02) {
            vec2 skyUv = dir.xz / (dir.y + 0.16) * 1.35;
            vec2 drift1 = skyUv + vec2(uTime * 0.0085, uTime * 0.004);
            vec2 drift2 = skyUv * 2.15 - vec2(uTime * 0.005, -uTime * 0.006);
            float c1 = fbm(drift1);
            float c2 = fbm(drift2);
            float cMix = c1 * 0.68 + c2 * 0.32;
            float thresh = mix(0.68, 0.36, clamp(uCloudCoverage, 0.0, 1.0));
            float cloudMask = smoothstep(thresh, thresh + 0.24, cMix) * smoothstep(0.02, 0.22, dir.y);

            // Calibrated linear-space luminous sunlit cloud tops & cool sky-blue scattering undersides
            float dayLit = 1.0 - uNightFactor;
            vec3 cloudBase = mix(vec3(0.08, 0.12, 0.22), mix(vec3(0.86, 0.90, 0.96), uSunColor * 1.05, 0.24), dayLit);
            vec3 cloudShadow = mix(vec3(0.03, 0.05, 0.11), mix(vec3(0.36, 0.45, 0.60), uHorizonColor * 0.85, 0.35), dayLit);
            float lit = smoothstep(thresh, thresh + 0.19, c1 * 0.85 + c2 * 0.15);
            vec3 cloudCol = mix(cloudShadow, cloudBase, lit);
            // Sunlit silver-lining scatter toward sun
            float silver = pow(sunDot, 6.0) * (1.0 - cloudMask * 0.38) * dayLit;
            cloudCol += uSunColor * silver * 0.72;
            sky = mix(sky, cloudCol, cloudMask * mix(0.28, 0.86, dayLit));
          }

          // Moon disc & halo at night
          vec3 moonDir = normalize(vec3(-sunD.x, abs(sunD.y) * 0.7 + 0.25, -sunD.z));
          float moonDot = max(dot(dir, moonDir), 0.0);
          float moonDisc = smoothstep(0.99945, 0.99972, moonDot) * uNightFactor;
          float moonHalo = pow(moonDot, 42.0) * 0.18 * uNightFactor;
          sky += vec3(0.76, 0.86, 1.0) * (moonDisc + moonHalo);

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);

    // Night starfield dome
    const starCount = 1100;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.06 + Math.random() * 0.94);
      const r = 16500;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starsMat = new THREE.PointsMaterial({
      color: 0xe6f0ff,
      size: 28,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    this.starsPoints = new THREE.Points(starGeo, this.starsMat);
    this.starsPoints.frustumCulled = false;
    scene.add(this.starsPoints);

    // Speed-stretched local rain streak LineSegments around aircraft
    const rainPos = new Float32Array(this.rainCount * 6);
    this.rainDrops = [];
    for (let i = 0; i < this.rainCount; i++) {
      const x = (Math.random() - 0.5) * 140;
      const y = (Math.random() - 0.5) * 80;
      const z = (Math.random() - 0.5) * 140;
      this.rainDrops.push({ x, y, z });
      rainPos[i * 6] = x;
      rainPos[i * 6 + 1] = y;
      rainPos[i * 6 + 2] = z;
      rainPos[i * 6 + 3] = x;
      rainPos[i * 6 + 4] = y - 2.6;
      rainPos[i * 6 + 5] = z;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xcbe0f5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    scene.add(this.rainLines);

    this.applyPreset('clear');
  }

  public setDynamicCycle(enabled: boolean): void {
    this.dynamicCycle = enabled;
  }

  public applyPreset(preset: WeatherPresetId, instant = true): void {
    this.state.preset = preset;
    switch (preset) {
      case 'clear':
        this.targetTimeOfDay = 10.0;
        this.targetWindDirDeg = 240;
        this.targetWindSpeedMps = 4.0;
        this.targetRainIntensity = 0;
        this.targetFogDensity = 0.00012;
        this.targetCloudCoverage = 0.42;
        break;
      case 'golden_hour':
        this.targetTimeOfDay = 17.65;
        this.targetWindDirDeg = 285;
        this.targetWindSpeedMps = 6.2;
        this.targetRainIntensity = 0;
        this.targetFogDensity = 0.00017;
        this.targetCloudCoverage = 0.55;
        break;
      case 'overcast_wind':
        this.targetTimeOfDay = 13.5;
        this.targetWindDirDeg = 310;
        this.targetWindSpeedMps = 13.5;
        this.targetRainIntensity = 0.2;
        this.targetFogDensity = 0.00028;
        this.targetCloudCoverage = 0.85;
        break;
      case 'storm':
        this.targetTimeOfDay = 16.0;
        this.targetWindDirDeg = 215;
        this.targetWindSpeedMps = 18.0;
        this.targetRainIntensity = 0.92;
        this.targetFogDensity = 0.00042;
        this.targetCloudCoverage = 1.0;
        break;
      case 'night_clear':
        this.targetTimeOfDay = 22.5;
        this.targetWindDirDeg = 190;
        this.targetWindSpeedMps = 5.0;
        this.targetRainIntensity = 0;
        this.targetFogDensity = 0.00016;
        this.targetCloudCoverage = 0.3;
        break;
    }

    if (instant) {
      this.state.timeOfDayHours = this.targetTimeOfDay;
      this.state.windDirectionDeg = this.targetWindDirDeg;
      this.state.windSpeedMps = this.targetWindSpeedMps;
      this.state.rainIntensity = this.targetRainIntensity;
      this.state.fogDensity = this.targetFogDensity;
      this.state.cloudCoverage = this.targetCloudCoverage;
      this.transitioningTime = false;
      this.updateAtmosphere(0, _zeroVec);
    } else {
      this.transitioningTime = true;
    }
  }

  public setTimeOfDay(hours: number): void {
    this.state.timeOfDayHours = ((hours % 24) + 24) % 24;
  }

  public getWindVector(out = _windVec): THREE.Vector3 {
    const rad = THREE.MathUtils.degToRad(this.state.windDirectionDeg);
    const gust = 1 + Math.sin(this.gustTime * 0.7) * 0.14 + Math.cos(this.gustTime * 1.9) * 0.07;
    const spd = this.state.windSpeedMps * gust;
    // Wind blowing FROM direction -> velocity vector is opposite
    out.set(-Math.sin(rad) * spd, 0, Math.cos(rad) * spd);
    return out;
  }

  public update(dt: number, focusPos: THREE.Vector3, paused = false): void {
    if (!paused) {
      this.gustTime += dt;
      // Smoothly blend weather preset transitions over ~2 seconds
      this.state.rainIntensity = THREE.MathUtils.damp(this.state.rainIntensity, this.targetRainIntensity, 1.4, dt);
      this.state.fogDensity = THREE.MathUtils.damp(this.state.fogDensity, this.targetFogDensity, 1.2, dt);
      this.state.cloudCoverage = THREE.MathUtils.damp(this.state.cloudCoverage, this.targetCloudCoverage, 1.2, dt);
      this.state.windSpeedMps = THREE.MathUtils.damp(this.state.windSpeedMps, this.targetWindSpeedMps, 1.3, dt);
      const dirDiff = ((this.targetWindDirDeg - this.state.windDirectionDeg + 540) % 360) - 180;
      this.state.windDirectionDeg = ((this.state.windDirectionDeg + dirDiff * Math.min(1, dt * 1.4)) % 360 + 360) % 360;
      this.state.turbulenceLevel = THREE.MathUtils.clamp((this.state.windSpeedMps - 6) / 14, 0, 1);

      if (this.transitioningTime) {
        let tDiff = this.targetTimeOfDay - this.state.timeOfDayHours;
        if (tDiff > 12) tDiff -= 24;
        if (tDiff < -12) tDiff += 24;
        if (Math.abs(tDiff) < 0.08) {
          this.state.timeOfDayHours = this.targetTimeOfDay;
          this.transitioningTime = false;
        } else {
          this.state.timeOfDayHours = ((this.state.timeOfDayHours + tDiff * Math.min(1, dt * 1.9)) % 24 + 24) % 24;
        }
      } else if (this.dynamicCycle) {
        // 1 full day every ~16 minutes of flight for smooth visible progression
        this.state.timeOfDayHours = (this.state.timeOfDayHours + dt * 0.025) % 24;
      }

      // Subtle atmospheric lightning flash during heavy storm
      if (this.state.preset === 'storm' && this.state.rainIntensity > 0.6) {
        this.lightningTimer -= dt;
        if (this.lightningTimer <= 0) {
          this.state.lightningFlash = 0.85;
          this.lightningTimer = 7.5 + Math.random() * 11.0;
        }
      }
      this.state.lightningFlash = THREE.MathUtils.damp(this.state.lightningFlash, 0, 7.5, dt);
    }
    this.updateAtmosphere(paused ? 0 : dt, focusPos);
  }

  private updateAtmosphere(dt: number, focusPos: THREE.Vector3): void {
    const h = this.state.timeOfDayHours;
    // 6:00 sunrise (0 rad), 12:00 zenith (PI/2), 18:00 sunset (PI)
    const sunAngle = ((h - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(sunAngle);
    const azim = Math.cos(sunAngle);

    this.state.sunElevationRad = Math.asin(THREE.MathUtils.clamp(elev, -1, 1));
    this.state.sunDirection.set(azim * 0.85, elev, -0.45).normalize();

    const dayFactor = THREE.MathUtils.smoothstep(elev, -0.1, 0.25);
    const goldenFactor = Math.exp(-Math.pow((elev - 0.08) / 0.18, 2));
    const stormDim = this.state.preset === 'storm' ? 0.52 : this.state.preset === 'overcast_wind' ? 0.74 : 1.0;

    // Sky colors (using hoisted scratch Colors to prevent per-frame GC)
    this.state.zenithColor
      .copy(_nightZenith)
      .lerp(_dayZenith, dayFactor)
      .lerp(_goldenZenith, goldenFactor * 0.65);
    this.state.horizonColor
      .copy(_nightHorizon)
      .lerp(_dayHorizon, dayFactor)
      .lerp(_goldenHorizon, goldenFactor * 0.82);

    if (stormDim < 1) {
      this.state.zenithColor.lerp(_stormTint, (1 - stormDim) * 0.85);
      this.state.horizonColor.lerp(_stormTint, (1 - stormDim) * 0.72);
    }

    // Update sky shader & fog
    this.skyMat.uniforms.uZenithColor.value.copy(this.state.zenithColor);
    this.skyMat.uniforms.uHorizonColor.value.copy(this.state.horizonColor);
    this.skyMat.uniforms.uSunDir.value.copy(this.state.sunDirection);
    this.skyMat.uniforms.uNightFactor.value = 1 - dayFactor;
    this.skyMat.uniforms.uTime.value = this.gustTime;
    this.skyMat.uniforms.uCloudCoverage.value = this.state.cloudCoverage;

    _sunCol.copy(_sunBase).lerp(_sunGold, goldenFactor * 0.85);
    this.skyMat.uniforms.uSunColor.value.copy(_sunCol);

    this.fog.color.copy(this.state.horizonColor);
    this.fog.density = this.state.fogDensity * (1 + (1 - dayFactor) * 0.22);

    // Balanced ACESFilmic exposure per lighting condition
    this.state.recommendedExposure =
      elev < -0.02
        ? 1.15
        : this.state.preset === 'storm'
          ? 1.02
          : goldenFactor > 0.35
            ? 1.04
            : 0.96;

    // Keep sky dome & stars centered around the player
    this.skyMesh.position.copy(focusPos);
    this.starsPoints.position.copy(focusPos);
    this.starsMat.opacity = Math.max(0, (1 - dayFactor * 1.4) * (1 - this.state.rainIntensity * 0.8) * 0.9);
    this.starsPoints.visible = this.starsMat.opacity > 0.02;

    // Position directional sun & shadow frustum relative to aircraft/camera focus
    const lightDir = this.state.sunDirection;
    const isNight = elev < -0.02;
    this.state.isNight = isNight;

    if (!isNight) {
      this.sunLight.position.copy(focusPos).addScaledVector(lightDir, 420);
      this.sunLight.target.position.copy(focusPos);
      this.sunLight.color.copy(_sunCol);
      this.sunLight.intensity = (0.65 + dayFactor * 2.35) * stormDim;
    } else {
      this.sunLight.position.set(focusPos.x - 160, focusPos.y + 280, focusPos.z + 180);
      this.sunLight.target.position.copy(focusPos);
      this.sunLight.color.setHex(0x6c8ec4);
      this.sunLight.intensity = 0.24 * stormDim;
    }
    this.sunLight.target.updateMatrixWorld();

    // Keep cool rim backlight centered relative to aircraft anywhere on the island
    this.rimLight.position.set(focusPos.x - 100, focusPos.y + 60, focusPos.z + 120);
    this.rimLight.target.position.copy(focusPos);
    this.rimLight.target.updateMatrixWorld();
    this.rimLight.intensity = isNight ? 0.06 : 0.16 + dayFactor * 0.28;

    // Crisp warm/cool contrast (deep moody night, warm golden hour, crisp daylight)
    this.hemiLight.color.copy(this.state.zenithColor).lerp(_white, isNight ? 0.08 : 0.22);
    this.hemiLight.groundColor.setHex(isNight ? 0x050911 : 0x222e1a);
    this.hemiLight.intensity = (isNight ? 0.10 : 0.20 + dayFactor * 0.34) * stormDim + this.state.lightningFlash * 1.45;

    // Dynamically dim/warm PMREM sky reflection intensity so aircraft & terrain aren't washed bright white at night
    const hostScene = this.skyMesh.parent as THREE.Scene | null;
    if (hostScene) {
      hostScene.environmentIntensity = isNight
        ? 0.07
        : this.state.preset === 'storm'
          ? 0.34
          : this.state.preset === 'overcast_wind'
            ? 0.56
            : goldenFactor > 0.35
              ? 0.44
              : 0.94;
    }

    // Update speed-stretched wind-angled rain streaks around focus
    if (this.state.rainIntensity > 0.05) {
      this.rainLines.visible = true;
      this.rainMat.opacity = 0.22 + this.state.rainIntensity * 0.42;
      this.rainLines.position.set(focusPos.x, focusPos.y, focusPos.z);

      const posAttr = this.rainGeo.attributes.position as THREE.BufferAttribute;
      const wind = this.getWindVector();
      const fallSpeed = 42 + this.state.rainIntensity * 26;
      const streakX = wind.x * 0.09;
      const streakY = -2.4 - this.state.rainIntensity * 1.4;
      const streakZ = wind.z * 0.09;

      for (let i = 0; i < this.rainCount; i++) {
        const d = this.rainDrops[i];
        d.x += wind.x * dt * 0.55;
        d.y -= fallSpeed * dt;
        d.z += wind.z * dt * 0.55;
        if (d.y < -40) d.y += 80;
        if (d.x > 70) d.x -= 140;
        if (d.x < -70) d.x += 140;
        if (d.z > 70) d.z -= 140;
        if (d.z < -70) d.z += 140;
        posAttr.setXYZ(i * 2, d.x, d.y, d.z);
        posAttr.setXYZ(i * 2 + 1, d.x + streakX, d.y + streakY, d.z + streakZ);
      }
      posAttr.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }
  }

  public dispose(): void {
    this.skyMesh.geometry.dispose();
    this.skyMat.dispose();
    this.starsPoints.geometry.dispose();
    this.starsMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
  }
}
