/// <reference lib="webworker" />
import {
  computeExhibitReadouts,
  solveSixAxisRobotIK,
} from '../engine/kinematics';
import type { Vec3Tuple } from '../types/museum';

export type WorkerRequest =
  | {
      id: number;
      type: 'compute_readouts';
      exhibitId: string;
      params: Record<string, number>;
      cycleRad: number;
    }
  | {
      id: number;
      type: 'solve_ik';
      target: Vec3Tuple;
      seedDeg: number[];
    };

export type WorkerResponse =
  | {
      id: number;
      type: 'readouts_result';
      readouts: ReturnType<typeof computeExhibitReadouts>;
    }
  | {
      id: number;
      type: 'ik_result';
      jointsDeg: number[];
      tcpErrorMm: number;
    };

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'compute_readouts') {
    const readouts = computeExhibitReadouts(msg.exhibitId, msg.params, msg.cycleRad);
    const resp: WorkerResponse = {
      id: msg.id,
      type: 'readouts_result',
      readouts,
    };
    self.postMessage(resp);
  } else if (msg.type === 'solve_ik') {
    const { jointsDeg, tcpErrorMm } = solveSixAxisRobotIK(msg.target, msg.seedDeg, 24);
    const resp: WorkerResponse = {
      id: msg.id,
      type: 'ik_result',
      jointsDeg,
      tcpErrorMm,
    };
    self.postMessage(resp);
  }
};
