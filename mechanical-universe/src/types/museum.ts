export type Locale = 'zh' | 'en';

export type BilingualText = {
  zh: string;
  en: string;
};

export type HallId =
  | 'power'
  | 'electrical'
  | 'transmission'
  | 'automation'
  | 'precision';

export type ExhibitStatus = 'ready' | 'planned';

export type ExplosionMode =
  | 'axial'
  | 'radial'
  | 'layered'
  | 'modular'
  | 'sequence'
  | 'isolated';

export type CameraPreset = 'iso' | 'front' | 'side' | 'top' | 'focus';

export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';

export type AppMode = 'explore' | 'assembly' | 'cruise';

export type Vec3Tuple = [number, number, number];

export interface FormulaEntry {
  label: BilingualText;
  expression: string;
  note: BilingualText;
}

export interface PartSpec {
  nodeName: string;
  name: BilingualText;
  moduleId: string;
  moduleName: BilingualText;
  layerIndex: number; // 0=core, 1=transmission/internal, 2=housing, 3=cover/fasteners
  assemblyStep: number; // 1..N shop-floor assembly order
  assemblyPrereqs: string[]; // nodeNames that must be installed prior to this part
  assemblyApproach: Vec3Tuple; // unit direction from which part approaches datum
  assemblyHint: BilingualText;
  isOuterShell: boolean;
  explosion: {
    axial: Vec3Tuple;
    radial: Vec3Tuple;
    modular: Vec3Tuple;
  };
  material: {
    code: string;
    zh: string;
    en: string;
  };
  structure: BilingualText;
  functionDesc: BilingualText;
  workingPrinciple: BilingualText;
  relations: BilingualText;
  applications: BilingualText;
  failureModes: BilingualText;
}

export type ParamKind = 'user_input' | 'kinematic_calc' | 'indicative';

export interface ExhibitParamSlider {
  key: string;
  label: BilingualText;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  kind: 'user_input' | 'indicative';
  description: BilingualText;
}

export interface ComputedReadout {
  key: string;
  label: BilingualText;
  value: string;
  unit: string;
  formula: string;
  kind: ParamKind;
}

export interface CruiseStage {
  id: string;
  title: BilingualText;
  subtitle: BilingualText;
  durationSec: number;
  cameraPos: Vec3Tuple;
  cameraTarget: Vec3Tuple;
  explodeAmount: number;
  explodeMode: ExplosionMode;
  shellTransparent: boolean;
  sectionEnabled: boolean;
  sectionAxis?: 'x' | 'y' | 'z';
  sectionOffset?: number;
  motionPlaying: boolean;
  motionSpeed: number;
  highlightPart: string | null;
}

export interface ReferenceItem {
  title: string;
  authorOrStandard: string;
  year: string;
  note: BilingualText;
}

export interface ExhibitDefinition {
  id: string;
  hallId: HallId;
  status: ExhibitStatus;
  glbPath?: string;
  codeName: string;
  name: BilingualText;
  categoryTag: BilingualText;
  summary: BilingualText;
  scaleNote?: BilingualText;
  defaultCameraPos: Vec3Tuple;
  defaultCameraTarget: Vec3Tuple;
  sectionBounds: {
    x: [number, number];
    y: [number, number];
    z: [number, number];
  };
  supportsAssemblyMode?: boolean;
  simulationNotice: BilingualText; // Honest engineering boundary statement
  overviewKnowledge: {
    structure: BilingualText;
    principle: BilingualText;
    materials: BilingualText;
    applications: BilingualText;
    failureModes: BilingualText;
    formulas: FormulaEntry[];
    references: ReferenceItem[];
  };
  paramSliders: ExhibitParamSlider[];
  parts: PartSpec[];
  cruiseStages: CruiseStage[];
}

export interface HallDefinition {
  id: HallId;
  code: string;
  name: BilingualText;
  subtitle: BilingualText;
  accentHex: string;
}

export interface AssemblyRecord {
  id?: number;
  exhibitId: string;
  score: number;
  durationSec: number;
  mistakes: number;
  completedAt: string;
}
