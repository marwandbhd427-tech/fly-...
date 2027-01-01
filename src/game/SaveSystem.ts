import { AircraftCustomization, GameModeId, GameSettings, SaveData } from './types';

const STORAGE_KEY = 'project_skyforce_save_v1';

export const DEFAULT_CUSTOMIZATIONS: Record<string, AircraftCustomization> = {
  sf22_peregrine: {
    primaryHex: '#e6ebf2',
    accentHex: '#0369a1',
    livery: 'factory',
    registration: 'N22-SF',
    cockpitTheme: 'night_glass',
  },
  sf7x_albatross: {
    primaryHex: '#b7c2d0',
    accentHex: '#b91c1c',
    livery: 'factory',
    registration: 'NX-7X',
    cockpitTheme: 'night_glass',
  },
  sf14_horizon: {
    primaryHex: '#1e293b',
    accentHex: '#d97706',
    livery: 'factory',
    registration: 'N14-HR',
    cockpitTheme: 'amber_analog',
  },
};

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsQuality: 'auto',
  effectsQuality: 'auto',
  invertPitch: false,
  masterVolume: 0.7,
  muted: false,
  showTouchControls: 'auto',
  dynamicDayCycle: true,
  weatherPreset: 'clear',
  sensitivity: 1.0,
  fovOffsetDeg: 0,
  preferredCamera: 'chase',
  flightHandlingMode: 'cruise',
  autopilotDefaultWingLevel: true,
  wingmanEnabled: false,
  wingmanFormation: 'echelon_right',
  wingmanDistanceM: 42,
};

export const DEFAULT_SAVE: SaveData = {
  selectedAircraftId: 'sf22_peregrine',
  customizations: structuredClone(DEFAULT_CUSTOMIZATIONS),
  settings: { ...DEFAULT_SETTINGS },
  bestNavTimeSec: null,
  bestTimeTrialSec: null,
  bestLandingScore: null,
  bestPrecisionScore: null,
  totalFlightMinutes: 0,
  landmarksVisited: [],
  completedModes: [],
};

export class SaveSystem {
  static load(): SaveData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_SAVE);
      const parsed = JSON.parse(raw) as Partial<SaveData>;

      const mergedCustomizations: Record<string, AircraftCustomization> = structuredClone(DEFAULT_CUSTOMIZATIONS);
      if (parsed.customizations && typeof parsed.customizations === 'object') {
        for (const key of Object.keys(DEFAULT_CUSTOMIZATIONS)) {
          if (parsed.customizations[key]) {
            mergedCustomizations[key] = {
              ...DEFAULT_CUSTOMIZATIONS[key],
              ...parsed.customizations[key],
            };
          }
        }
      }

      return {
        selectedAircraftId: parsed.selectedAircraftId ?? DEFAULT_SAVE.selectedAircraftId,
        customizations: mergedCustomizations,
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings ?? {}),
        },
        bestNavTimeSec: parsed.bestNavTimeSec ?? null,
        bestTimeTrialSec: parsed.bestTimeTrialSec ?? null,
        bestLandingScore: parsed.bestLandingScore ?? null,
        bestPrecisionScore: parsed.bestPrecisionScore ?? null,
        totalFlightMinutes: parsed.totalFlightMinutes ?? 0,
        landmarksVisited: Array.isArray(parsed.landmarksVisited) ? parsed.landmarksVisited : [],
        completedModes: Array.isArray(parsed.completedModes)
          ? (parsed.completedModes as GameModeId[])
          : [],
      };
    } catch {
      return structuredClone(DEFAULT_SAVE);
    }
  }

  static save(data: SaveData): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors in private browsing
    }
  }
}
