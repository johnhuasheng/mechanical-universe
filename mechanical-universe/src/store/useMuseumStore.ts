import { create } from 'zustand';
import {
  buildDefaultParams,
  getExhibitById,
  PLANETARY_GEARBOX_EXHIBIT,
} from '../data';
import type {
  AppMode,
  CameraPreset,
  ExplosionMode,
  HallId,
  Locale,
  QualityTier,
  Vec3Tuple,
} from '../types/museum';

export interface SectionPlaneState {
  enabled: boolean;
  xEnabled: boolean;
  xOffset: number;
  yEnabled: boolean;
  yOffset: number;
  zEnabled: boolean;
  zOffset: number;
  customEnabled: boolean;
  customYawDeg: number;
  customPitchDeg: number;
  customOffset: number;
  stencilCap: boolean;
}

export interface MuseumState {
  // Navigation & Global UI
  locale: Locale;
  quality: QualityTier;
  appMode: AppMode;
  activeHallId: HallId;
  activeExhibitId: string;
  globalSearchQuery: string;
  partTreeFilter: string;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  bottomBarOpen: boolean;
  rightTab: 'knowledge' | 'params' | 'part';

  // Camera & Viewport
  cameraPreset: CameraPreset;
  cameraRequestNonce: number;
  focusTargetWorld: Vec3Tuple | null;
  orthographic: boolean;
  autoRotate: boolean;
  showLabels: boolean;
  globalOpacity: number;
  shellTransparent: boolean;
  hideOuterShell: boolean;

  // Part Selection & Visibility
  selectedParts: string[];
  hoveredPart: string | null;
  hiddenParts: string[];
  isolatedMode: boolean;

  // Explosion Disassembly
  explodeAmount: number;
  explodeTarget: number | null; // non-null when animating auto-explode/assemble
  explodeMode: ExplosionMode;
  explodeSpeed: number;

  // Sectioning
  section: SectionPlaneState;

  // Motion & Engineering Parameters
  motionPlaying: boolean;
  motionSpeed: number;
  engineCycleRad: number;
  paramsByExhibit: Record<string, Record<string, number>>;

  // Virtual Mechanical Assembly Mode
  assemblyInstalled: string[];
  assemblyHistory: string[][];
  assemblyCandidate: string | null;
  assemblyDragPos: Vec3Tuple;
  assemblyAngleErrorDeg: number;
  assemblyMistakes: number;
  assemblyStartedAt: number;
  assemblyLastFeedback: { ok: boolean; zh: string; en: string } | null;

  // Immersive Auto-Cruise Mode
  cruiseStageIndex: number;
  cruisePlaying: boolean;
  cruiseStageElapsed: number;
  cruiseSpeed: number;
  cruiseHideChrome: boolean;
  cruiseVoiceEnabled: boolean;
  cruiseBgmEnabled: boolean;

  // Actions
  setLocale: (locale: Locale) => void;
  setQuality: (quality: QualityTier) => void;
  setAppMode: (mode: AppMode) => void;
  selectHall: (hallId: HallId) => void;
  selectExhibit: (exhibitId: string) => void;
  setGlobalSearch: (q: string) => void;
  setPartTreeFilter: (q: string) => void;
  togglePanel: (which: 'left' | 'right' | 'bottom') => void;
  setRightTab: (tab: 'knowledge' | 'params' | 'part') => void;

  triggerCameraPreset: (preset: CameraPreset, customFocus?: Vec3Tuple | null) => void;
  setOrthographic: (ortho: boolean) => void;
  setAutoRotate: (v: boolean) => void;
  setShowLabels: (v: boolean) => void;
  setGlobalOpacity: (v: number) => void;
  setShellTransparent: (v: boolean) => void;
  setHideOuterShell: (v: boolean) => void;

  selectPart: (nodeName: string | null, multi?: boolean) => void;
  setHoveredPart: (nodeName: string | null) => void;
  togglePartVisibility: (nodeName: string) => void;
  showAllParts: () => void;
  toggleIsolateSelected: () => void;

  setExplodeAmount: (val: number) => void;
  startAutoExplode: (target: number) => void;
  stepExplosion: (delta: number) => void;
  setExplodeMode: (mode: ExplosionMode) => void;
  setExplodeSpeed: (speed: number) => void;

  updateSection: (patch: Partial<SectionPlaneState>) => void;
  resetSection: () => void;

  setMotionPlaying: (playing: boolean) => void;
  setMotionSpeed: (speed: number) => void;
  setEngineCycleRad: (rad: number) => void;
  setExhibitParam: (key: string, value: number) => void;
  setExhibitParamsBatch: (patch: Record<string, number>) => void;
  resetExhibitParams: () => void;

  // Assembly actions
  resetAssemblySession: (exhibitId?: string) => void;
  pickAssemblyCandidate: (nodeName: string | null) => void;
  setAssemblyDragTransform: (pos: Vec3Tuple, angleErrDeg?: number) => void;
  commitAssemblyPart: (
    nodeName: string,
    feedback: { ok: boolean; zh: string; en: string }
  ) => void;
  recordAssemblyMistake: (feedback: { zh: string; en: string }) => void;
  undoAssemblyStep: () => void;

  // Cruise actions
  startCruise: () => void;
  stopCruise: () => void;
  setCruiseStage: (index: number) => void;
  setCruisePlaying: (playing: boolean) => void;
  tickCruise: (dt: number) => void;
  setCruiseSpeed: (speed: number) => void;
  setCruiseHideChrome: (hide: boolean) => void;
  setCruiseVoiceEnabled: (v: boolean) => void;
  setCruiseBgmEnabled: (v: boolean) => void;
}

const DEFAULT_SECTION: SectionPlaneState = {
  enabled: false,
  xEnabled: true,
  xOffset: 0,
  yEnabled: false,
  yOffset: 0,
  zEnabled: false,
  zOffset: 0,
  customEnabled: false,
  customYawDeg: 35,
  customPitchDeg: 20,
  customOffset: 0,
  stencilCap: true,
};

export const useMuseumStore = create<MuseumState>((set, get) => ({
  locale: 'zh',
  quality: 'high',
  appMode: 'explore',
  activeHallId: PLANETARY_GEARBOX_EXHIBIT.hallId,
  activeExhibitId: PLANETARY_GEARBOX_EXHIBIT.id,
  globalSearchQuery: '',
  partTreeFilter: '',
  leftPanelOpen: true,
  rightPanelOpen: true,
  bottomBarOpen: true,
  rightTab: 'knowledge',

  cameraPreset: 'iso',
  cameraRequestNonce: 1,
  focusTargetWorld: null,
  orthographic: false,
  autoRotate: false,
  showLabels: true,
  globalOpacity: 1.0,
  shellTransparent: false,
  hideOuterShell: false,

  selectedParts: [],
  hoveredPart: null,
  hiddenParts: [],
  isolatedMode: false,

  explodeAmount: 0,
  explodeTarget: null,
  explodeMode: 'axial',
  explodeSpeed: 1.0,

  section: { ...DEFAULT_SECTION },

  motionPlaying: true,
  motionSpeed: 1.0,
  engineCycleRad: 0,
  paramsByExhibit: {
    [PLANETARY_GEARBOX_EXHIBIT.id]: buildDefaultParams(PLANETARY_GEARBOX_EXHIBIT),
  },

  assemblyInstalled: [],
  assemblyHistory: [],
  assemblyCandidate: null,
  assemblyDragPos: [0, 0.14, 0.22],
  assemblyAngleErrorDeg: 0,
  assemblyMistakes: 0,
  assemblyStartedAt: Date.now(),
  assemblyLastFeedback: null,

  cruiseStageIndex: 0,
  cruisePlaying: false,
  cruiseStageElapsed: 0,
  cruiseSpeed: 1.0,
  cruiseHideChrome: false,
  cruiseVoiceEnabled: false,
  cruiseBgmEnabled: false,

  setLocale: (locale) => set({ locale }),
  setQuality: (quality) => set({ quality }),

  setAppMode: (mode) => {
    const state = get();
    const curExhibit = getExhibitById(state.activeExhibitId);
    if (mode === 'assembly') {
      // Switch to planetary-gearbox if current exhibit isn't an assembly-enabled exhibit
      const targetExId = curExhibit.supportsAssemblyMode
        ? curExhibit.id
        : 'planetary-gearbox';
      const targetEx = getExhibitById(targetExId);
      set({
        appMode: 'assembly',
        activeExhibitId: targetEx.id,
        activeHallId: targetEx.hallId,
        explodeAmount: 0,
        explodeTarget: null,
        shellTransparent: false,
        hideOuterShell: false,
        section: { ...DEFAULT_SECTION },
        motionPlaying: false,
        selectedParts: [],
        hiddenParts: [],
        isolatedMode: false,
        assemblyInstalled: [],
        assemblyHistory: [],
        assemblyCandidate: targetEx.parts.find((p) => p.assemblyStep === 1)?.nodeName ?? null,
        assemblyDragPos: [0, 0.12, 0.24],
        assemblyAngleErrorDeg: 0,
        assemblyMistakes: 0,
        assemblyStartedAt: Date.now(),
        assemblyLastFeedback: null,
        cameraPreset: 'iso',
        cameraRequestNonce: state.cameraRequestNonce + 1,
      });
      return;
    }

    if (mode === 'cruise') {
      get().startCruise();
      return;
    }

    set({
      appMode: 'explore',
      cruisePlaying: false,
      cruiseHideChrome: false,
    });
  },

  selectHall: (hallId) => set({ activeHallId: hallId }),

  selectExhibit: (exhibitId) => {
    const ex = getExhibitById(exhibitId);
    const state = get();
    const existingParams =
      state.paramsByExhibit[exhibitId] ?? buildDefaultParams(ex);
    set({
      activeExhibitId: exhibitId,
      activeHallId: ex.hallId,
      appMode: state.appMode === 'cruise' && ex.status !== 'ready' ? 'explore' : state.appMode,
      selectedParts: [],
      hoveredPart: null,
      hiddenParts: [],
      isolatedMode: false,
      explodeAmount: 0,
      explodeTarget: null,
      shellTransparent: false,
      hideOuterShell: false,
      section: { ...DEFAULT_SECTION },
      motionPlaying: ex.status === 'ready',
      engineCycleRad: 0,
      focusTargetWorld: null,
      cameraPreset: 'iso',
      cameraRequestNonce: state.cameraRequestNonce + 1,
      paramsByExhibit: {
        ...state.paramsByExhibit,
        [exhibitId]: existingParams,
      },
      cruiseStageIndex: 0,
      cruiseStageElapsed: 0,
    });
  },

  setGlobalSearch: (q) => set({ globalSearchQuery: q }),
  setPartTreeFilter: (q) => set({ partTreeFilter: q }),

  togglePanel: (which) =>
    set((s) => ({
      leftPanelOpen: which === 'left' ? !s.leftPanelOpen : s.leftPanelOpen,
      rightPanelOpen: which === 'right' ? !s.rightPanelOpen : s.rightPanelOpen,
      bottomBarOpen: which === 'bottom' ? !s.bottomBarOpen : s.bottomBarOpen,
    })),

  setRightTab: (tab) => set({ rightTab: tab }),

  triggerCameraPreset: (preset, customFocus = null) =>
    set((s) => ({
      cameraPreset: preset,
      focusTargetWorld: customFocus,
      cameraRequestNonce: s.cameraRequestNonce + 1,
    })),

  setOrthographic: (orthographic) => set({ orthographic }),
  setAutoRotate: (autoRotate) => set({ autoRotate }),
  setShowLabels: (showLabels) => set({ showLabels }),
  setGlobalOpacity: (globalOpacity) => set({ globalOpacity }),
  setShellTransparent: (shellTransparent) => set({ shellTransparent }),
  setHideOuterShell: (hideOuterShell) => set({ hideOuterShell }),

  selectPart: (nodeName, multi = false) =>
    set((s) => {
      if (!nodeName) {
        return { selectedParts: [], isolatedMode: false };
      }
      if (multi) {
        const exists = s.selectedParts.includes(nodeName);
        const next = exists
          ? s.selectedParts.filter((n) => n !== nodeName)
          : [...s.selectedParts, nodeName];
        return {
          selectedParts: next,
          rightTab: next.length > 0 ? 'part' : s.rightTab,
          rightPanelOpen: true,
        };
      }
      return {
        selectedParts: [nodeName],
        rightTab: 'part',
        rightPanelOpen: true,
      };
    }),

  setHoveredPart: (hoveredPart) => set({ hoveredPart }),

  togglePartVisibility: (nodeName) =>
    set((s) => ({
      hiddenParts: s.hiddenParts.includes(nodeName)
        ? s.hiddenParts.filter((p) => p !== nodeName)
        : [...s.hiddenParts, nodeName],
    })),

  showAllParts: () => set({ hiddenParts: [], isolatedMode: false, hideOuterShell: false }),

  toggleIsolateSelected: () =>
    set((s) => {
      if (s.selectedParts.length === 0) return { isolatedMode: false };
      return { isolatedMode: !s.isolatedMode };
    }),

  setExplodeAmount: (val) =>
    set({
      explodeAmount: Math.min(1, Math.max(0, val)),
      explodeTarget: null,
    }),

  startAutoExplode: (target) =>
    set({ explodeTarget: Math.min(1, Math.max(0, target)) }),

  stepExplosion: (delta) =>
    set((s) => ({
      explodeAmount: Math.min(1, Math.max(0, Number((s.explodeAmount + delta).toFixed(3)))),
      explodeTarget: null,
    })),

  setExplodeMode: (explodeMode) => set({ explodeMode }),
  setExplodeSpeed: (explodeSpeed) => set({ explodeSpeed }),

  updateSection: (patch) =>
    set((s) => ({
      section: { ...s.section, ...patch },
    })),

  resetSection: () => set({ section: { ...DEFAULT_SECTION } }),

  setMotionPlaying: (motionPlaying) => set({ motionPlaying }),
  setMotionSpeed: (motionSpeed) => set({ motionSpeed }),
  setEngineCycleRad: (engineCycleRad) => set({ engineCycleRad }),

  setExhibitParam: (key, value) =>
    set((s) => {
      const ex = getExhibitById(s.activeExhibitId);
      const cur = s.paramsByExhibit[s.activeExhibitId] ?? buildDefaultParams(ex);
      return {
        paramsByExhibit: {
          ...s.paramsByExhibit,
          [s.activeExhibitId]: { ...cur, [key]: value },
        },
      };
    }),

  setExhibitParamsBatch: (patch) =>
    set((s) => {
      const ex = getExhibitById(s.activeExhibitId);
      const cur = s.paramsByExhibit[s.activeExhibitId] ?? buildDefaultParams(ex);
      return {
        paramsByExhibit: {
          ...s.paramsByExhibit,
          [s.activeExhibitId]: { ...cur, ...patch },
        },
      };
    }),

  resetExhibitParams: () =>
    set((s) => {
      const ex = getExhibitById(s.activeExhibitId);
      return {
        paramsByExhibit: {
          ...s.paramsByExhibit,
          [s.activeExhibitId]: buildDefaultParams(ex),
        },
      };
    }),

  // Assembly Mode Actions
  resetAssemblySession: (exhibitId) => {
    const state = get();
    const targetId = exhibitId ?? state.activeExhibitId;
    const ex = getExhibitById(targetId);
    const firstPart =
      [...ex.parts].sort((a, b) => a.assemblyStep - b.assemblyStep)[0]?.nodeName ??
      null;
    set({
      activeExhibitId: ex.id,
      activeHallId: ex.hallId,
      appMode: 'assembly',
      assemblyInstalled: [],
      assemblyHistory: [],
      assemblyCandidate: firstPart,
      assemblyDragPos: [0, 0.12, 0.24],
      assemblyAngleErrorDeg: 0,
      assemblyMistakes: 0,
      assemblyStartedAt: Date.now(),
      assemblyLastFeedback: null,
      motionPlaying: false,
      explodeAmount: 0,
      cameraPreset: 'iso',
      cameraRequestNonce: state.cameraRequestNonce + 1,
    });
  },

  pickAssemblyCandidate: (nodeName) => {
    const state = get();
    const ex = getExhibitById(state.activeExhibitId);
    const spec = ex.parts.find((p) => p.nodeName === nodeName);
    const app = spec?.assemblyApproach ?? [0, 0, 1];
    set({
      assemblyCandidate: nodeName,
      assemblyDragPos: [app[0] * 0.22, app[1] * 0.22 + 0.04, app[2] * 0.22],
      assemblyAngleErrorDeg: 0,
      assemblyLastFeedback: null,
    });
  },

  setAssemblyDragTransform: (pos, angleErrDeg) =>
    set((s) => ({
      assemblyDragPos: pos,
      assemblyAngleErrorDeg: angleErrDeg ?? s.assemblyAngleErrorDeg,
    })),

  commitAssemblyPart: (nodeName, feedback) =>
    set((s) => {
      const ex = getExhibitById(s.activeExhibitId);
      const nextInstalled = s.assemblyInstalled.includes(nodeName)
        ? s.assemblyInstalled
        : [...s.assemblyInstalled, nodeName];
      const remaining = [...ex.parts]
        .sort((a, b) => a.assemblyStep - b.assemblyStep)
        .filter((p) => !nextInstalled.includes(p.nodeName));
      const nextCand = remaining[0]?.nodeName ?? null;
      const app = remaining[0]?.assemblyApproach ?? [0, 0, 1];
      const allDone = nextInstalled.length === ex.parts.length;
      return {
        assemblyHistory: [...s.assemblyHistory, s.assemblyInstalled],
        assemblyInstalled: nextInstalled,
        assemblyCandidate: nextCand,
        assemblyDragPos: [app[0] * 0.22, app[1] * 0.22 + 0.04, app[2] * 0.22],
        assemblyAngleErrorDeg: 0,
        assemblyLastFeedback: feedback,
        motionPlaying: allDone,
      };
    }),

  recordAssemblyMistake: (feedback) =>
    set((s) => ({
      assemblyMistakes: s.assemblyMistakes + 1,
      assemblyLastFeedback: { ok: false, ...feedback },
    })),

  undoAssemblyStep: () =>
    set((s) => {
      if (s.assemblyHistory.length === 0) return {};
      const prev = s.assemblyHistory[s.assemblyHistory.length - 1];
      const nextHist = s.assemblyHistory.slice(0, -1);
      const ex = getExhibitById(s.activeExhibitId);
      const remaining = [...ex.parts]
        .sort((a, b) => a.assemblyStep - b.assemblyStep)
        .filter((p) => !prev.includes(p.nodeName));
      return {
        assemblyInstalled: prev,
        assemblyHistory: nextHist,
        assemblyCandidate: remaining[0]?.nodeName ?? null,
        motionPlaying: false,
        assemblyLastFeedback: null,
      };
    }),

  // Immersive Auto-Cruise Actions
  startCruise: () => {
    const state = get();
    let ex = getExhibitById(state.activeExhibitId);
    if (ex.status !== 'ready' || ex.cruiseStages.length === 0) {
      ex = PLANETARY_GEARBOX_EXHIBIT;
    }
    const stage0 = ex.cruiseStages[0];
    set({
      appMode: 'cruise',
      activeExhibitId: ex.id,
      activeHallId: ex.hallId,
      cruiseStageIndex: 0,
      cruisePlaying: true,
      cruiseStageElapsed: 0,
      explodeAmount: stage0.explodeAmount,
      explodeMode: stage0.explodeMode,
      shellTransparent: stage0.shellTransparent,
      section: {
        ...DEFAULT_SECTION,
        enabled: stage0.sectionEnabled,
        xEnabled: stage0.sectionAxis === 'x',
        yEnabled: stage0.sectionAxis === 'y',
        zEnabled: stage0.sectionAxis === 'z',
        xOffset: stage0.sectionAxis === 'x' ? stage0.sectionOffset ?? 0 : 0,
        yOffset: stage0.sectionAxis === 'y' ? stage0.sectionOffset ?? 0 : 0,
        zOffset: stage0.sectionAxis === 'z' ? stage0.sectionOffset ?? 0 : 0,
      },
      motionPlaying: stage0.motionPlaying,
      motionSpeed: stage0.motionSpeed,
      selectedParts: stage0.highlightPart ? [stage0.highlightPart] : [],
    });
  },

  stopCruise: () =>
    set({
      appMode: 'explore',
      cruisePlaying: false,
      cruiseHideChrome: false,
    }),

  setCruiseStage: (index) => {
    const state = get();
    const ex = getExhibitById(state.activeExhibitId);
    if (ex.cruiseStages.length === 0) return;
    const clamped = ((index % ex.cruiseStages.length) + ex.cruiseStages.length) % ex.cruiseStages.length;
    const st = ex.cruiseStages[clamped];
    set({
      cruiseStageIndex: clamped,
      cruiseStageElapsed: 0,
      explodeTarget: st.explodeAmount,
      explodeMode: st.explodeMode,
      shellTransparent: st.shellTransparent,
      section: {
        ...DEFAULT_SECTION,
        enabled: st.sectionEnabled,
        xEnabled: st.sectionAxis === 'x',
        yEnabled: st.sectionAxis === 'y',
        zEnabled: st.sectionAxis === 'z',
        xOffset: st.sectionAxis === 'x' ? st.sectionOffset ?? 0 : 0,
        yOffset: st.sectionAxis === 'y' ? st.sectionOffset ?? 0 : 0,
        zOffset: st.sectionAxis === 'z' ? st.sectionOffset ?? 0 : 0,
      },
      motionPlaying: st.motionPlaying,
      motionSpeed: st.motionSpeed,
      selectedParts: st.highlightPart ? [st.highlightPart] : [],
    });
  },

  setCruisePlaying: (cruisePlaying) => set({ cruisePlaying }),

  tickCruise: (dt) => {
    const s = get();
    if (s.appMode !== 'cruise' || !s.cruisePlaying) return;
    const ex = getExhibitById(s.activeExhibitId);
    if (ex.cruiseStages.length === 0) return;
    const curStage = ex.cruiseStages[s.cruiseStageIndex];
    const nextElapsed = s.cruiseStageElapsed + dt * s.cruiseSpeed;
    if (nextElapsed >= curStage.durationSec) {
      const nextIdx = (s.cruiseStageIndex + 1) % ex.cruiseStages.length;
      get().setCruiseStage(nextIdx);
    } else {
      set({ cruiseStageElapsed: nextElapsed });
    }
  },

  setCruiseSpeed: (cruiseSpeed) => set({ cruiseSpeed }),
  setCruiseHideChrome: (cruiseHideChrome) => set({ cruiseHideChrome }),
  setCruiseVoiceEnabled: (cruiseVoiceEnabled) => set({ cruiseVoiceEnabled }),
  setCruiseBgmEnabled: (cruiseBgmEnabled) => set({ cruiseBgmEnabled }),
}));
