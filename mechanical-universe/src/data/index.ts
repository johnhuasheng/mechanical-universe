import type { ExhibitDefinition, HallId } from '../types/museum';
import {
  SIX_AXIS_ROBOT_EXHIBIT,
  WATCH_ESCAPEMENT_EXHIBIT,
} from './exhibitsAutomationPrecision';
import {
  PLANETARY_GEARBOX_EXHIBIT,
  THREE_PHASE_MOTOR_EXHIBIT,
} from './exhibitsElectricalTransmission';
import {
  AERO_TURBOFAN_EXHIBIT,
  FOUR_STROKE_ENGINE_EXHIBIT,
} from './exhibitsPower';
import {
  AUTO_DIFFERENTIAL_EXHIBIT,
  CAMERA_ZOOM_LENS_EXHIBIT,
  PMSM_MOTOR_EXHIBIT,
  SCARA_ROBOT_EXHIBIT,
  V8_ENGINE_EXHIBIT,
} from './exhibitsWave2';
import { HALLS } from './halls';
import { PLANNED_EXHIBITS } from './plannedCatalog';

export const READY_EXHIBITS: ExhibitDefinition[] = [
  PLANETARY_GEARBOX_EXHIBIT,
  AUTO_DIFFERENTIAL_EXHIBIT,
  THREE_PHASE_MOTOR_EXHIBIT,
  PMSM_MOTOR_EXHIBIT,
  FOUR_STROKE_ENGINE_EXHIBIT,
  AERO_TURBOFAN_EXHIBIT,
  V8_ENGINE_EXHIBIT,
  SIX_AXIS_ROBOT_EXHIBIT,
  SCARA_ROBOT_EXHIBIT,
  WATCH_ESCAPEMENT_EXHIBIT,
  CAMERA_ZOOM_LENS_EXHIBIT,
];

const READY_ID_SET = new Set(READY_EXHIBITS.map((e) => e.id));

export const ALL_EXHIBITS: ExhibitDefinition[] = [
  ...READY_EXHIBITS,
  ...PLANNED_EXHIBITS.filter((e) => !READY_ID_SET.has(e.id)),
];

export {
  HALLS,
  PLANETARY_GEARBOX_EXHIBIT,
  AUTO_DIFFERENTIAL_EXHIBIT,
  THREE_PHASE_MOTOR_EXHIBIT,
  PMSM_MOTOR_EXHIBIT,
  FOUR_STROKE_ENGINE_EXHIBIT,
  AERO_TURBOFAN_EXHIBIT,
  V8_ENGINE_EXHIBIT,
  SIX_AXIS_ROBOT_EXHIBIT,
  SCARA_ROBOT_EXHIBIT,
  WATCH_ESCAPEMENT_EXHIBIT,
  CAMERA_ZOOM_LENS_EXHIBIT,
};

export function getExhibitById(id: string): ExhibitDefinition {
  return ALL_EXHIBITS.find((e) => e.id === id) ?? PLANETARY_GEARBOX_EXHIBIT;
}

export function getExhibitsByHall(hallId: HallId): ExhibitDefinition[] {
  return ALL_EXHIBITS.filter((e) => e.hallId === hallId).sort((a, b) => {
    if (a.status === b.status) return 0;
    return a.status === 'ready' ? -1 : 1;
  });
}

export function buildDefaultParams(exhibit: ExhibitDefinition): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of exhibit.paramSliders) {
    out[p.key] = p.defaultValue;
  }
  return out;
}
