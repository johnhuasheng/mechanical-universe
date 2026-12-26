import { useEffect, useRef, useState } from 'react';
import { computeExhibitReadouts } from '../engine/kinematics';
import type { ComputedReadout, Vec3Tuple } from '../types/museum';
import type { WorkerRequest, WorkerResponse } from './engineering.worker';

export function useEngineeringWorker(
  exhibitId: string,
  params: Record<string, number>,
  cycleRad: number
) {
  const [readouts, setReadouts] = useState<ComputedReadout[]>(() =>
    computeExhibitReadouts(exhibitId, params, cycleRad)
  );
  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);
  const ikCallbackRef = useRef<
    ((res: { jointsDeg: number[]; tcpErrorMm: number }) => void) | null
  >(null);

  useEffect(() => {
    const worker = new Worker(
      new URL('./engineering.worker.ts', import.meta.url),
      { type: 'module' }
    );
    workerRef.current = worker;
    worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      if (ev.data.type === 'readouts_result') {
        setReadouts(ev.data.readouts);
      } else if (ev.data.type === 'ik_result' && ikCallbackRef.current) {
        ikCallbackRef.current({
          jointsDeg: ev.data.jointsDeg,
          tcpErrorMm: ev.data.tcpErrorMm,
        });
      }
    };
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  // Quantize cycleRad to ~12Hz updates for UI numeric readouts to avoid excess React renders
  const quantizedRad = Math.round(cycleRad * 5) / 5;

  useEffect(() => {
    if (!workerRef.current) {
      setReadouts(computeExhibitReadouts(exhibitId, params, quantizedRad));
      return;
    }
    const id = ++reqIdRef.current;
    const msg: WorkerRequest = {
      id,
      type: 'compute_readouts',
      exhibitId,
      params,
      cycleRad: quantizedRad,
    };
    workerRef.current.postMessage(msg);
  }, [exhibitId, params, quantizedRad]);

  const requestRobotIK = (
    target: Vec3Tuple,
    seedDeg: number[],
    onSolved: (res: { jointsDeg: number[]; tcpErrorMm: number }) => void
  ) => {
    ikCallbackRef.current = onSolved;
    if (!workerRef.current) return;
    const id = ++reqIdRef.current;
    const msg: WorkerRequest = {
      id,
      type: 'solve_ik',
      target,
      seedDeg,
    };
    workerRef.current.postMessage(msg);
  };

  return { readouts, requestRobotIK };
}
