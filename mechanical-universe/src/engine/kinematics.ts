import * as THREE from 'three';
import type {
  ComputedReadout,
  ExplosionMode,
  PartSpec,
  Vec3Tuple,
} from '../types/museum';

// ============================================================================
// 1. Multi-Mode Collision-Free Explosion Vector Calculator
// ============================================================================

export function computePartExplosionOffset(
  part: PartSpec,
  totalParts: number,
  amount: number,
  mode: ExplosionMode,
  selectedParts: string[]
): Vec3Tuple {
  if (amount <= 0.0001) return [0, 0, 0];

  // Smooth cubic ease-in-out feel for mechanical precision
  const smooth = amount * amount * (3 - 2 * amount);

  switch (mode) {
    case 'axial': {
      const [ax, ay, az] = part.explosion.axial;
      return [ax * smooth, ay * smooth, az * smooth];
    }
    case 'radial': {
      const [rx, ry, rz] = part.explosion.radial;
      return [rx * smooth, ry * smooth, rz * smooth];
    }
    case 'modular': {
      const [mx, my, mz] = part.explosion.modular;
      return [mx * smooth, my * smooth, mz * smooth];
    }
    case 'layered': {
      // Outer layers (layerIndex 3 -> 2 -> 1 -> 0) peel off first!
      const maxLayer = 3;
      const reverseRank = maxLayer - part.layerIndex; // 0 for outer fasteners, 3 for core
      const windowStart = reverseRank * 0.20;
      const windowSpan = 0.40;
      const localT = Math.min(1, Math.max(0, (amount - windowStart) / windowSpan));
      const eased = localT * localT * (3 - 2 * localT);
      const [ax, ay, az] = part.explosion.axial;
      const [rx, ry, rz] = part.explosion.radial;
      return [
        (0.65 * ax + 0.45 * rx) * eased,
        (0.65 * ay + 0.45 * ry) * eased,
        (0.65 * az + 0.45 * rz) * eased,
      ];
    }
    case 'sequence': {
      // Reverse shop-floor assembly order: last installed (step N) disassembles first!
      const n = Math.max(1, totalParts);
      const disassemblyOrder = n - part.assemblyStep; // 0 .. n-1
      const slot = 1 / n;
      const start = disassemblyOrder * slot * 0.82;
      const span = Math.max(0.18, slot * 2.2);
      const localT = Math.min(1, Math.max(0, (amount - start) / span));
      const eased = localT * localT * (3 - 2 * localT);
      const [ax, ay, az] = part.explosion.axial;
      return [ax * 1.15 * eased, ay * 1.15 * eased, az * 1.15 * eased];
    }
    case 'isolated': {
      // Only selected parts extract cleanly along their primary disassembly vector!
      if (!selectedParts.includes(part.nodeName)) {
        return [0, 0, 0];
      }
      const [ax, ay, az] = part.explosion.axial;
      const [rx, ry, rz] = part.explosion.radial;
      const dx = Math.abs(ax) + Math.abs(ay) + Math.abs(az) > 0.02 ? ax : rx;
      const dy = Math.abs(ax) + Math.abs(ay) + Math.abs(az) > 0.02 ? ay : ry;
      const dz = Math.abs(ax) + Math.abs(ay) + Math.abs(az) > 0.02 ? az : rz;
      const len = Math.hypot(dx, dy, dz) || 1;
      const pull = 0.24 * smooth;
      return [(dx / len) * pull, (dy / len) * pull, (dz / len) * pull];
    }
  }
}

// ============================================================================
// 2. Planetary Gearbox Kinematics (`planetary-gearbox`)
// ============================================================================

export interface PlanetaryKinematics {
  ratio: number;
  sunOmegaRad: number;
  carrierOmegaRad: number;
  planetRelOmegaRad: number;
  planetAbsOmegaRad: number;
  outputRpm: number;
  outputTorqueNm: number;
  assemblyValid: boolean;
}

export function solvePlanetaryGearbox(params: Record<string, number>): PlanetaryKinematics {
  const inputRpm = params.inputRpm ?? 1500;
  const zs = Math.max(9, Math.round(params.sunTeeth ?? 18));
  const zr = Math.max(36, Math.round(params.ringTeeth ?? 72));
  const inputTorque = params.inputTorque ?? 18;

  const zp = 0.5 * (zr - zs);
  const ratio = 1 + zr / zs;
  const outputRpm = inputRpm / ratio;
  const eta = 0.97;
  const outputTorqueNm = inputTorque * ratio * eta;

  // Visual 3D mesh has exact Zs=18, Zp=27, Zr=72:
  // Keep 3D mesh tooth engagement locked to the physical 18/27/72 geometry!
  const meshRatio = 1 + 72 / 18; // 5.0
  // Scale visual angular speed smoothly so teeth remain visible at 60fps
  const visualScale = 1 / 12; // 1500 RPM -> ~13.1 rad/s visual
  const sunOmegaRad = ((inputRpm * 2 * Math.PI) / 60) * visualScale;
  const carrierOmegaRad = sunOmegaRad / meshRatio;
  // Relative to rotating carrier, planet spins backward by -(Zs / Zp) * (w_sun - w_carrier)
  const planetRelOmegaRad = -(18 / 27) * (sunOmegaRad - carrierOmegaRad);
  const planetAbsOmegaRad = carrierOmegaRad + planetRelOmegaRad;

  const assemblyValid = (zs + zr) % 3 === 0 && Number.isInteger(zp) && zp >= 12;

  return {
    ratio,
    sunOmegaRad,
    carrierOmegaRad,
    planetRelOmegaRad,
    planetAbsOmegaRad,
    outputRpm,
    outputTorqueNm,
    assemblyValid,
  };
}

// ============================================================================
// 3. Three-Phase Squirrel-Cage Induction Motor (`motor-3phase`)
// ============================================================================

export interface MotorKinematics {
  syncRpm: number;
  slip: number;
  rotorRpm: number;
  slipRpm: number;
  rotorFreqHz: number;
  fieldOmegaRad: number;
  rotorOmegaRad: number;
  polePairs: number;
}

export function solveThreePhaseMotor(params: Record<string, number>): MotorKinematics {
  const f = params.supplyFreq ?? 50;
  const p = Math.max(1, Math.round(params.polePairs ?? 2));
  const loadPct = params.loadPercent ?? 75;

  const syncRpm = (60 * f) / p;
  // Rated slip ~3.2% at 100% load; minimum no-load slip 0.2%
  const slip = Math.min(0.18, Math.max(0.002, 0.002 + (loadPct / 100) * 0.036));
  const rotorRpm = syncRpm * (1 - slip);
  const slipRpm = syncRpm - rotorRpm;
  const rotorFreqHz = slip * f;

  // Exaggerate visual slip difference slightly in 3D vector display? NO — keep exact ratio
  // (1 - s), scaled down into observable rad/s so user sees the field vector gradually overtake rotor!
  const visualScale = 1 / 18;
  const fieldOmegaRad = ((syncRpm * 2 * Math.PI) / 60) * visualScale;
  const rotorOmegaRad = fieldOmegaRad * (1 - slip * 2.2); // amplified visual lag noted in HUD

  return {
    syncRpm,
    slip,
    rotorRpm,
    slipRpm,
    rotorFreqHz,
    fieldOmegaRad,
    rotorOmegaRad,
    polePairs: p,
  };
}

// ============================================================================
// 4. Single-Cylinder 4-Stroke DOHC Engine (`engine-4stroke`)
// ============================================================================

export type EngineStrokePhase = 'intake' | 'compression' | 'power' | 'exhaust';

export interface FourStrokeState {
  crankRad: number; // 0 .. 4π (0..720° CA)
  crankDeg720: number;
  strokePhase: EngineStrokePhase;
  pistonY: number; // exact wrist-pin world Y (m)
  conrodBetaRad: number; // exact conrod tilt about +Z
  camRad: number;
  intakeLiftM: number;
  exhaustLiftM: number;
  pistonSpeedMs: number;
  ottoEfficiencyPct: number;
  sparkActive: boolean;
}

export function solveFourStrokeEngine(
  params: Record<string, number>,
  cycleRad: number
): FourStrokeState {
  const R = 0.036; // 36 mm crank throw
  const L = 0.126; // 126 mm connecting rod
  const rpm = params.engineRpm ?? 900;
  const eps = params.compressionRatio ?? 10.8;

  const twoTurn = 4 * Math.PI;
  const theta = ((cycleRad % twoTurn) + twoTurn) % twoTurn;
  const deg = (theta * 180) / Math.PI;

  let strokePhase: EngineStrokePhase = 'intake';
  if (deg < 180) strokePhase = 'intake';
  else if (deg < 360) strokePhase = 'compression';
  else if (deg < 540) strokePhase = 'power';
  else strokePhase = 'exhaust';

  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const root = Math.sqrt(Math.max(1e-8, L * L - R * R * sinT * sinT));
  const pistonY = R * cosT + root;
  const conrodBetaRad = Math.asin((R / L) * sinT);

  const omegaReal = (rpm * 2 * Math.PI) / 60;
  const pistonSpeedMs =
    -R * omegaReal * (sinT + (R * sinT * cosT) / root);

  // Smooth raised-cosine valve lift profiles (max lift 7.5 mm = 0.0075 m):
  // Intake opens -12°..198° CA; Exhaust opens 515°..732° CA (with realistic TDC overlap!)
  let intakeLiftM = 0;
  const degIn = deg > 680 ? deg - 720 : deg;
  if (degIn >= -12 && degIn <= 198) {
    const u = (degIn - -12) / 210;
    intakeLiftM = 0.0075 * Math.sin(Math.PI * u) ** 2;
  }

  let exhaustLiftM = 0;
  const degEx = deg < 30 ? deg + 720 : deg;
  if (degEx >= 515 && degEx <= 732) {
    const u = (degEx - 515) / 217;
    exhaustLiftM = 0.0075 * Math.sin(Math.PI * u) ** 2;
  }

  const sparkActive = deg >= 348 && deg <= 382;
  const gamma = 1.35;
  const ottoEfficiencyPct = (1 - Math.pow(eps, 1 - gamma)) * 100;

  return {
    crankRad: theta,
    crankDeg720: deg,
    strokePhase,
    pistonY,
    conrodBetaRad,
    camRad: 0.5 * theta,
    intakeLiftM,
    exhaustLiftM,
    pistonSpeedMs,
    ottoEfficiencyPct,
    sparkActive,
  };
}

// ============================================================================
// 5. High-Bypass Twin-Spool Turbofan (`aero-turbofan`)
// ============================================================================

export interface TurbofanKinematics {
  n1Rpm: number;
  n2Rpm: number;
  n1OmegaVis: number;
  n2OmegaVis: number;
  bypassRatio: number;
  braytonEffPct: number;
  netThrustKn: number;
  coreMassFlowKgs: number;
  bypassMassFlowKgs: number;
}

export function solveAeroTurbofan(params: Record<string, number>): TurbofanKinematics {
  const tla = params.throttlePct ?? 82;
  const bpr = params.bypassRatio ?? 8.5;
  const opr = params.overallPressureRatio ?? 38;

  const n1Rated = 4650;
  const n2Rated = 13800;
  const n1Rpm = n1Rated * (tla / 100);
  // Core N2 runs proportionally higher at idle (~58% N2 at 20% N1)
  const n2Pct = Math.min(108, 42 + 0.58 * tla);
  const n2Rpm = n2Rated * (n2Pct / 100);

  const n1OmegaVis = (tla / 100) * 9.5;
  const n2OmegaVis = -(n2Pct / 100) * 19.0; // Counter-rotating twin-spool architecture!

  const gamma = 1.4;
  const braytonEffPct = (1 - Math.pow(opr, -(gamma - 1) / gamma)) * 100;
  const coreMassFlowKgs = 48 * Math.pow(tla / 100, 1.15);
  const bypassMassFlowKgs = coreMassFlowKgs * bpr;
  const netThrustKn = 142 * Math.pow(tla / 100, 1.65) * (0.65 + 0.35 * (bpr / 8.5));

  return {
    n1Rpm,
    n2Rpm,
    n1OmegaVis,
    n2OmegaVis,
    bypassRatio: bpr,
    braytonEffPct,
    netThrustKn,
    coreMassFlowKgs,
    bypassMassFlowKgs,
  };
}

// ============================================================================
// 6. IRB-2400 6-Axis Industrial Robot FK & CCD IK (`robot-6axis`)
// ============================================================================

export const ROBOT_JOINT_LIMITS: Array<[number, number]> = [
  [-180, 180],
  [-95, 105],
  [-60, 65],
  [-200, 200],
  [-120, 120],
  [-360, 360],
];

const JOINT_OFFSETS: Vec3Tuple[] = [
  [0, 0, 0],         // J1 about +Y
  [0.1, 0.615, 0],   // J2 about -Z
  [0, 0.705, 0],     // J3 about -Z
  [0.258, 0.135, 0], // J4 about +X
  [0.497, 0, 0],     // J5 about -Z
  [0.085, 0, 0],     // J6 about +X
];

const JOINT_AXES: Vec3Tuple[] = [
  [0, 1, 0],
  [0, 0, -1],
  [0, 0, -1],
  [1, 0, 0],
  [0, 0, -1],
  [1, 0, 0],
];

const TCP_LOCAL_OFFSET = new THREE.Vector3(0.142, 0, 0);

export interface RobotFKResult {
  jointOrigins: Vec3Tuple[];
  jointWorldAxes: Vec3Tuple[];
  tcpPosition: Vec3Tuple;
  tcpEulerDeg: Vec3Tuple;
  nearWristSingularity: boolean;
}

export function solveSixAxisRobotFK(jDeg: number[]): RobotFKResult {
  const mat = new THREE.Matrix4().identity();
  const rotMat = new THREE.Matrix4();
  const transMat = new THREE.Matrix4();
  const axisVec = new THREE.Vector3();
  const posVec = new THREE.Vector3();
  const worldAxis = new THREE.Vector3();

  const jointOrigins: Vec3Tuple[] = [];
  const jointWorldAxes: Vec3Tuple[] = [];

  for (let i = 0; i < 6; i++) {
    const [ox, oy, oz] = JOINT_OFFSETS[i];
    transMat.makeTranslation(ox, oy, oz);
    mat.multiply(transMat);

    posVec.setFromMatrixPosition(mat);
    jointOrigins.push([posVec.x, posVec.y, posVec.z]);

    const [ax, ay, az] = JOINT_AXES[i];
    worldAxis.set(ax, ay, az).transformDirection(mat).normalize();
    jointWorldAxes.push([worldAxis.x, worldAxis.y, worldAxis.z]);

    const rad = THREE.MathUtils.degToRad(jDeg[i] ?? 0);
    axisVec.set(ax, ay, az);
    rotMat.makeRotationAxis(axisVec, rad);
    mat.multiply(rotMat);
  }

  const tcp = TCP_LOCAL_OFFSET.clone().applyMatrix4(mat);
  const euler = new THREE.Euler().setFromRotationMatrix(mat, 'XYZ');

  return {
    jointOrigins,
    jointWorldAxes,
    tcpPosition: [tcp.x, tcp.y, tcp.z],
    tcpEulerDeg: [
      THREE.MathUtils.radToDeg(euler.x),
      THREE.MathUtils.radToDeg(euler.y),
      THREE.MathUtils.radToDeg(euler.z),
    ],
    nearWristSingularity: Math.abs(jDeg[4] ?? 0) < 5.0,
  };
}

export function solveSixAxisRobotIK(
  target: Vec3Tuple,
  seedDeg: number[],
  iterations = 18
): { jointsDeg: number[]; tcpErrorMm: number } {
  const angles = seedDeg.slice(0, 6);
  const targetVec = new THREE.Vector3(target[0], target[1], target[2]);
  const vCur = new THREE.Vector3();
  const vGoal = new THREE.Vector3();
  const jPos = new THREE.Vector3();
  const jAxis = new THREE.Vector3();
  const cross = new THREE.Vector3();

  // Optimize positioning & wrist pitch joints (0..4) via damped CCD
  const activeIndices = [4, 2, 1, 0, 3];

  for (let iter = 0; iter < iterations; iter++) {
    for (const idx of activeIndices) {
      const fk = solveSixAxisRobotFK(angles);
      const tcp = new THREE.Vector3(...fk.tcpPosition);
      if (tcp.distanceTo(targetVec) < 0.0005) break;

      jPos.set(...fk.jointOrigins[idx]);
      jAxis.set(...fk.jointWorldAxes[idx]);

      vCur.subVectors(tcp, jPos);
      vGoal.subVectors(targetVec, jPos);

      // Project onto plane perpendicular to joint world axis
      vCur.addScaledVector(jAxis, -vCur.dot(jAxis));
      vGoal.addScaledVector(jAxis, -vGoal.dot(jAxis));

      const lenProd = vCur.length() * vGoal.length();
      if (lenProd < 1e-5) continue;

      vCur.normalize();
      vGoal.normalize();
      cross.crossVectors(vCur, vGoal);
      const sinA = THREE.MathUtils.clamp(cross.dot(jAxis), -1, 1);
      const cosA = THREE.MathUtils.clamp(vCur.dot(vGoal), -1, 1);
      const deltaDeg = THREE.MathUtils.radToDeg(Math.atan2(sinA, cosA)) * 0.65;

      const [minD, maxD] = ROBOT_JOINT_LIMITS[idx];
      angles[idx] = THREE.MathUtils.clamp(angles[idx] + deltaDeg, minD, maxD);
    }
  }

  const finalFk = solveSixAxisRobotFK(angles);
  const errMm =
    new THREE.Vector3(...finalFk.tcpPosition).distanceTo(targetVec) * 1000;
  return { jointsDeg: angles, tcpErrorMm: errMm };
}

// ============================================================================
// 7. Swiss Lever Watch Escapement (`watch-escapement`)
// ============================================================================

export interface EscapementKinematics {
  balanceRad: number;
  hairspringScale: number;
  palletForkRad: number;
  escapeWheelRad: number;
  barrelWheelRad: number;
  vph: number;
  escapeRpm: number;
}

export function solveWatchEscapement(
  params: Record<string, number>,
  elapsedSec: number
): EscapementKinematics {
  const freq = params.beatFreqHz ?? 2.5;
  const ampDeg = params.balanceAmplitudeDeg ?? 275;
  const ampRad = THREE.MathUtils.degToRad(ampDeg);

  // Visual slow-motion factor so the 2.5–4 Hz beat is mesmerizingly clear in 3D
  const simTime = elapsedSec * 0.45;
  const phase = 2 * Math.PI * freq * simTime;
  const balanceRad = ampRad * Math.sin(phase);
  const hairspringScale = 1 + 0.045 * Math.sin(phase);

  // Two beats per full cycle: halfCycles counts discrete pallet flips!
  const halfCyclesExact = 2 * freq * simTime;
  const beatIndex = Math.floor(halfCyclesExact + 0.5);
  const frac = halfCyclesExact + 0.5 - beatIndex;
  // Crisp pallet flip near zero-crossing (frac near 0)
  const flipWindow = Math.min(1, frac / 0.14);
  const smoothFlip = flipWindow * flipWindow * (3 - 2 * flipWindow);

  const prevSign = beatIndex % 2 === 0 ? -1 : 1;
  const nextSign = -prevSign;
  const forkSign = prevSign + (nextSign - prevSign) * smoothFlip;
  const palletForkRad = THREE.MathUtils.degToRad(7.5) * forkSign;

  // 15-tooth escape wheel advances 12° (2π / 30) on every single beat!
  const stepRad = (2 * Math.PI) / 30;
  const escapeWheelRad = -(beatIndex - 1 + smoothFlip) * stepRad;
  const barrelWheelRad = -escapeWheelRad * (10 / 48);

  const vph = Math.round(freq * 7200);
  const escapeRpm = (60 * freq) / 15;

  return {
    balanceRad,
    hairspringScale,
    palletForkRad,
    escapeWheelRad,
    barrelWheelRad,
    vph,
    escapeRpm,
  };
}

// ============================================================================
// 7B. Wave-2 Kinematic Solvers: V8, PMSM, Differential, SCARA, Zoom Lens
// ============================================================================

export interface V8CylinderPose {
  bank: 'L' | 'R';
  index: number;
  wristX: number;
  wristY: number;
  wristZ: number;
  pistonRotZ: number;
  conrodRotZ: number;
}

export function solveV8Engine(
  params: Record<string, number>,
  crankRad: number
): {
  cylinders: V8CylinderPose[];
  camRad: number;
  estTorqueNm: number;
  estPowerKw: number;
  firingFreqHz: number;
} {
  const R = 0.03;
  const L = 0.108;
  const zThrows = [0.105, 0.035, -0.035, -0.105];
  const throwPhases = [0, Math.PI * 0.5, Math.PI * 1.5, Math.PI];
  const cylinders: V8CylinderPose[] = [];

  for (const bank of ['L', 'R'] as const) {
    const sign = bank === 'L' ? -1 : 1;
    const alpha = sign * (Math.PI / 4);
    for (let i = 0; i < 4; i++) {
      const zCyl = zThrows[i] + sign * 0.008;
      const psi = crankRad - throwPhases[i] - alpha;
      const sinP = Math.sin(psi);
      const cosP = Math.cos(psi);
      const s = R * cosP + Math.sqrt(Math.max(1e-8, L * L - R * R * sinP * sinP));
      const beta = Math.asin((R / L) * sinP);
      cylinders.push({
        bank,
        index: i,
        wristX: s * Math.sin(alpha),
        wristY: s * Math.cos(alpha),
        wristZ: zCyl,
        pistonRotZ: -alpha,
        conrodRotZ: -alpha + beta,
      });
    }
  }

  const rpm = params.v8Rpm ?? 1600;
  const dispL = params.v8DisplacementL ?? 4.0;
  // T = BMEP * Vd / (4π) for 4-stroke; BMEP ≈ 1.25 MPa -> 1250 kPa
  const estTorqueNm = (1250 * dispL) / (4 * Math.PI);
  const estPowerKw = (estTorqueNm * rpm) / 9549;
  const firingFreqHz = (rpm / 60) * 4; // 4 firing events per revolution

  return {
    cylinders,
    camRad: 0.5 * crankRad,
    estTorqueNm,
    estPowerKw,
    firingFreqHz,
  };
}

export function solvePmsmMotor(params: Record<string, number>) {
  const fe = params.inverterFreqHz ?? 200;
  const iq = params.iqCurrentA ?? 220;
  const id = params.idCurrentA ?? -70;
  const p = 4; // 8-pole motor
  const syncRpm = (60 * fe) / p;
  const psiF = 0.095; // Wb PM flux linkage
  const ld = 0.00022; // H
  const lq = 0.00058; // H (saliency ratio Lq/Ld ≈ 2.64!)

  const pmTorqueNm = 1.5 * p * psiF * iq;
  const relTorqueNm = 1.5 * p * (ld - lq) * id * iq; // positive when id < 0 and Lq > Ld!
  const totalTorqueNm = pmTorqueNm + relTorqueNm;
  const powerKw = (totalTorqueNm * syncRpm) / 9549;
  const loadAngleDeg = Math.min(48, (totalTorqueNm / 320) * 38);
  const visOmegaRad = ((syncRpm * 2 * Math.PI) / 60) * (1 / 28);

  return {
    syncRpm,
    pmTorqueNm,
    relTorqueNm,
    totalTorqueNm,
    powerKw,
    loadAngleDeg,
    visOmegaRad,
  };
}

export function solveAutoDifferential(params: Record<string, number>) {
  const inRpm = params.driveshaftRpm ?? 900;
  const bias = (params.turnBiasPct ?? 45) / 100; // -1 .. +1
  const i0 = 39 / 13; // 3.0
  const carrierRpm = inRpm / i0;
  const leftRpm = carrierRpm * (1 - bias);
  const rightRpm = carrierRpm * (1 + bias);
  // Spider spin relative to carrier cross-pin
  const spiderSpinRpm = (16 / 12) * ((rightRpm - leftRpm) * 0.5);

  const scale = 1 / 14;
  const inOmega = ((inRpm * 2 * Math.PI) / 60) * scale;
  const carrierOmega = inOmega / i0;
  const leftOmega = carrierOmega * (1 - bias);
  const rightOmega = carrierOmega * (1 + bias);
  const spiderOmega = (16 / 12) * ((rightOmega - leftOmega) * 0.5);

  return {
    ratio: i0,
    carrierRpm,
    leftRpm,
    rightRpm,
    spiderSpinRpm,
    inOmega,
    carrierOmega,
    leftOmega,
    rightOmega,
    spiderOmega,
  };
}

export function solveScaraRobot(
  params: Record<string, number>,
  elapsedSec = 0,
  playing = false
) {
  const L1 = 0.325;
  const L2 = 0.275;
  const ikMode = Math.round(params.scaraIkMode ?? 0) === 1;

  let j1Deg = params.scaraJ1Deg ?? 22;
  let j2Deg = params.scaraJ2Deg ?? -48;
  let zMm = params.scaraZmm ?? 45;
  let j4Deg = 0;

  if (ikMode) {
    let tx = params.scaraTargetX ?? 0.44;
    let tz = params.scaraTargetZ ?? 0.18;
    if (playing) {
      tx += Math.cos(elapsedSec * 1.6) * 0.06;
      tz += Math.sin(elapsedSec * 1.6) * 0.08;
      zMm = 35 + 45 * (0.5 + 0.5 * Math.sin(elapsedSec * 3.2));
    }
    // Clamp radius inside reachable annulus [|L1-L2|+0.02, L1+L2-0.01]
    const rRaw = Math.hypot(tx, tz);
    const rClamped = THREE.MathUtils.clamp(rRaw, 0.09, L1 + L2 - 0.008);
    if (rRaw > 1e-5) {
      tx = (tx / rRaw) * rClamped;
      tz = (tz / rRaw) * rClamped;
    }
    const cosT2 = THREE.MathUtils.clamp(
      (tx * tx + tz * tz - L1 * L1 - L2 * L2) / (2 * L1 * L2),
      -1,
      1
    );
    const t2 = -Math.acos(cosT2); // Right-handed elbow solution
    // Note: in Three.js rotating (+X) around +Y by +theta gives (cos(theta), 0, -sin(theta))
    const phi = Math.atan2(-tz, tx);
    const psi = Math.atan2(L2 * Math.sin(t2), L1 + L2 * Math.cos(t2));
    const t1 = phi - psi;
    j1Deg = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(t1), -135, 135);
    j2Deg = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(t2), -145, 145);
    j4Deg = -(j1Deg + j2Deg);
  } else if (playing) {
    // High-speed SCARA gate pick-and-place cycle
    const cycle = (elapsedSec * 0.9) % (Math.PI * 2);
    j1Deg += Math.sin(cycle) * 38;
    j2Deg += Math.cos(cycle) * 34;
    const dip = Math.max(0, Math.abs(Math.sin(cycle)) - 0.72) / 0.28;
    zMm = 20 + dip * 115;
    j4Deg = elapsedSec * 90;
  }

  const r1 = THREE.MathUtils.degToRad(j1Deg);
  const r2 = THREE.MathUtils.degToRad(j2Deg);
  const tcpX = L1 * Math.cos(r1) + L2 * Math.cos(r1 + r2);
  const tcpZ = -(L1 * Math.sin(r1) + L2 * Math.sin(r1 + r2));
  const tcpY = 0.175 - zMm / 1000;

  return {
    j1Deg,
    j2Deg,
    zMm,
    j4Deg,
    tcpX,
    tcpY,
    tcpZ,
    reachMm: Math.hypot(tcpX, tcpZ) * 1000,
  };
}

export function solveCameraZoomLens(
  params: Record<string, number>,
  elapsedSec = 0,
  playing = false
) {
  let focalMm = params.focalLengthMm ?? 35;
  let fStop = params.apertureF ?? 5.6;

  if (playing) {
    const zWave = 0.5 + 0.5 * Math.sin(elapsedSec * 0.85);
    focalMm = 24 + zWave * 46;
    const aWave = 0.5 + 0.5 * Math.sin(elapsedSec * 1.15 + 1.1);
    fStop = 2.8 + aWave * 19.2;
  }

  const uZoom = THREE.MathUtils.clamp((focalMm - 24) / 46, 0, 1);
  const camAngleRad = uZoom * THREE.MathUtils.degToRad(85);
  // Variator shifts linearly forward (+Z), compensator follows parabolic turnaround curve!
  const variatorDeltaZ = (uZoom - 0.3) * 0.032;
  const compensatorDeltaZ = -0.018 * 4 * uZoom * (1 - uZoom) + 0.008 * uZoom;

  // Logarithmic stop ratio: f/2.8 -> 0 (wide open), f/22 -> 1 (stopped down)
  const stopFrac = THREE.MathUtils.clamp(
    Math.log2(fStop / 2.8) / Math.log2(22 / 2.8),
    0,
    1
  );
  const bladeSwingRad = stopFrac * THREE.MathUtils.degToRad(34);
  const pupilDiameterMm = focalMm / fStop;
  const fovHorizontalDeg = 2 * THREE.MathUtils.radToDeg(Math.atan(18 / focalMm));

  return {
    focalMm,
    fStop,
    uZoom,
    camAngleRad,
    variatorDeltaZ,
    compensatorDeltaZ,
    stopFrac,
    bladeSwingRad,
    pupilDiameterMm,
    fovHorizontalDeg,
  };
}

// ============================================================================
// 8. Unified Engineering Readout Builder (for Right Panel & Web Worker)
// ============================================================================

export function computeExhibitReadouts(
  exhibitId: string,
  params: Record<string, number>,
  cycleRad = 0
): ComputedReadout[] {
  switch (exhibitId) {
    case 'planetary-gearbox': {
      const k = solvePlanetaryGearbox(params);
      const zs = Math.round(params.sunTeeth ?? 18);
      const zr = Math.round(params.ringTeeth ?? 72);
      const zp = 0.5 * (zr - zs);
      return [
        {
          key: 'ratio',
          label: { zh: '总减速传动比 i', en: 'Reduction Ratio i' },
          value: k.ratio.toFixed(2) + ' : 1',
          unit: '',
          formula: 'i = 1 + Zr / Zs',
          kind: 'kinematic_calc',
        },
        {
          key: 'planetTeeth',
          label: { zh: '同心匹配行星轮齿数 Zp', en: 'Matched Planet Teeth Zp' },
          value: zp.toFixed(1),
          unit: k.assemblyValid ? '齿 (满足均布)' : '齿 (非整数警告)',
          formula: 'Zp = (Zr - Zs) / 2',
          kind: 'kinematic_calc',
        },
        {
          key: 'outRpm',
          label: { zh: '行星架输出转速 n_out', en: 'Carrier Output Speed' },
          value: k.outputRpm.toFixed(1),
          unit: 'RPM',
          formula: 'n_out = n_in / i',
          kind: 'kinematic_calc',
        },
        {
          key: 'outTorque',
          label: { zh: '额定输出转矩 T_out (η=97%)', en: 'Output Torque (η=97%)' },
          value: k.outputTorqueNm.toFixed(1),
          unit: 'N·m',
          formula: 'T_out = T_in · i · η',
          kind: 'indicative',
        },
      ];
    }
    case 'motor-3phase': {
      const m = solveThreePhaseMotor(params);
      return [
        {
          key: 'syncRpm',
          label: { zh: '旋转磁场同步转速 ns', en: 'Synchronous Field Speed ns' },
          value: m.syncRpm.toFixed(0),
          unit: 'RPM',
          formula: 'ns = 60 · f / p',
          kind: 'kinematic_calc',
        },
        {
          key: 'rotorRpm',
          label: { zh: '实际鼠笼转子转速 n', en: 'Actual Rotor Speed n' },
          value: m.rotorRpm.toFixed(1),
          unit: 'RPM',
          formula: 'n = ns · (1 - s)',
          kind: 'kinematic_calc',
        },
        {
          key: 'slipPct',
          label: { zh: '异步转差率 s', en: 'Asynchronous Slip s' },
          value: (m.slip * 100).toFixed(2),
          unit: '%',
          formula: 's = (ns - n) / ns',
          kind: 'indicative',
        },
        {
          key: 'rotorFreq',
          label: { zh: '转子导条感应频率 f2', en: 'Rotor Induced Freq f2' },
          value: m.rotorFreqHz.toFixed(2),
          unit: 'Hz',
          formula: 'f2 = s · f1',
          kind: 'kinematic_calc',
        },
      ];
    }
    case 'engine-4stroke': {
      const e = solveFourStrokeEngine(params, cycleRad);
      const strokeMap: Record<EngineStrokePhase, string> = {
        intake: '进气 Intake',
        compression: '压缩 Compr.',
        power: '做功 Power',
        exhaust: '排气 Exhaust',
      };
      const rpm = params.engineRpm ?? 900;
      const meanSpeed = (2 * 0.072 * rpm) / 60;
      return [
        {
          key: 'stroke',
          label: { zh: '当前工作冲程', en: 'Active Otto Stroke' },
          value: strokeMap[e.strokePhase],
          unit: `${e.crankDeg720.toFixed(0)}°CA`,
          formula: 'θ ∈ [0°, 720°)',
          kind: 'kinematic_calc',
        },
        {
          key: 'pistonDisp',
          label: { zh: '活塞销距曲轴中心 y(θ)', en: 'Wrist-Pin Height y(θ)' },
          value: (e.pistonY * 1000).toFixed(1),
          unit: 'mm',
          formula: 'R cosθ + √(L² - R²sin²θ)',
          kind: 'kinematic_calc',
        },
        {
          key: 'meanSpeed',
          label: { zh: '平均活塞线速度 cm', en: 'Mean Piston Speed cm' },
          value: meanSpeed.toFixed(2),
          unit: 'm/s',
          formula: 'cm = 2 · S · n / 60',
          kind: 'kinematic_calc',
        },
        {
          key: 'ottoEff',
          label: { zh: '理论奥托热效率 η_th', en: 'Ideal Otto Efficiency' },
          value: e.ottoEfficiencyPct.toFixed(1),
          unit: '%',
          formula: '1 - ε^(1 - γ)',
          kind: 'indicative',
        },
      ];
    }
    case 'aero-turbofan': {
      const t = solveAeroTurbofan(params);
      return [
        {
          key: 'n1',
          label: { zh: 'N1 低压风扇轴转速', en: 'N1 LP Fan Spool Speed' },
          value: t.n1Rpm.toFixed(0),
          unit: 'RPM',
          formula: 'Fan + LPC + LPT',
          kind: 'kinematic_calc',
        },
        {
          key: 'n2',
          label: { zh: 'N2 高压核心轴转速', en: 'N2 HP Core Spool Speed' },
          value: t.n2Rpm.toFixed(0),
          unit: 'RPM',
          formula: 'HPC + HPT (Hollow Shaft)',
          kind: 'kinematic_calc',
        },
        {
          key: 'massFlow',
          label: { zh: '外涵 / 内涵空气流量', en: 'Bypass / Core Mass Flow' },
          value: `${t.bypassMassFlowKgs.toFixed(0)} / ${t.coreMassFlowKgs.toFixed(0)}`,
          unit: 'kg/s',
          formula: 'm_b = BPR · m_c',
          kind: 'indicative',
        },
        {
          key: 'thrust',
          label: { zh: '一维动量估算净推力 FN', en: 'Est. Net Thrust FN' },
          value: t.netThrustKn.toFixed(1),
          unit: 'kN',
          formula: 'Brayton η=' + t.braytonEffPct.toFixed(1) + '%',
          kind: 'indicative',
        },
      ];
    }
    case 'robot-6axis': {
      const jDeg = [
        params.j1Deg ?? 18,
        params.j2Deg ?? 14,
        params.j3Deg ?? -16,
        params.j4Deg ?? 25,
        params.j5Deg ?? -32,
        params.j6Deg ?? 40,
      ];
      const fk = solveSixAxisRobotFK(jDeg);
      const reach = Math.hypot(fk.tcpPosition[0], fk.tcpPosition[2]);
      return [
        {
          key: 'tcpXyz',
          label: { zh: '末端 TCP 世界坐标 (X,Y,Z)', en: 'TCP World Position (X,Y,Z)' },
          value: `(${fk.tcpPosition[0].toFixed(2)}, ${fk.tcpPosition[1].toFixed(2)}, ${fk.tcpPosition[2].toFixed(2)})`,
          unit: 'm',
          formula: 'T_0^6 = Π A_i(θ_i)',
          kind: 'kinematic_calc',
        },
        {
          key: 'tcpRpy',
          label: { zh: '末端姿态欧拉角 (Rx,Ry,Rz)', en: 'TCP Euler Angles' },
          value: `${fk.tcpEulerDeg[0].toFixed(0)}°, ${fk.tcpEulerDeg[1].toFixed(0)}°, ${fk.tcpEulerDeg[2].toFixed(0)}°`,
          unit: '',
          formula: 'SO(3) Orientation',
          kind: 'kinematic_calc',
        },
        {
          key: 'radialReach',
          label: { zh: '当前水平悬臂工作半径 R', en: 'Horizontal Radial Reach' },
          value: (reach * 1000).toFixed(0),
          unit: 'mm',
          formula: '√(Px² + Pz²)',
          kind: 'kinematic_calc',
        },
        {
          key: 'singularity',
          label: { zh: '手腕奇异状态监测 (J5)', en: 'Wrist Singularity Check' },
          value: fk.nearWristSingularity ? '接近奇异 |θ5|<5°' : '正常 Normal',
          unit: '',
          formula: 'det(J_wrist) ∝ sin(θ5)',
          kind: 'kinematic_calc',
        },
      ];
    }
    case 'watch-escapement': {
      const w = solveWatchEscapement(params, 0);
      const periodMs = 1000 / (params.beatFreqHz ?? 2.5);
      return [
        {
          key: 'vph',
          label: { zh: '每小时半振次 (Beat Rate)', en: 'Vibrations Per Hour' },
          value: w.vph.toLocaleString(),
          unit: 'vph',
          formula: 'vph = 7200 · f',
          kind: 'kinematic_calc',
        },
        {
          key: 'period',
          label: { zh: '摆轮全振荡周期 T', en: 'Full Oscillation Period T' },
          value: periodMs.toFixed(0),
          unit: 'ms',
          formula: 'T = 2π √(I / K)',
          kind: 'kinematic_calc',
        },
        {
          key: 'escRpm',
          label: { zh: '15齿擒纵轮平均转速', en: '15T Escape Wheel Speed' },
          value: w.escapeRpm.toFixed(2),
          unit: 'RPM',
          formula: 'n_esc = 60 · f / 15',
          kind: 'kinematic_calc',
        },
        {
          key: 'stepDeg',
          label: { zh: '每拍离散跳动步距角', en: 'Discrete Step per Beat' },
          value: '12.0',
          unit: '°/拍',
          formula: '360° / (2 × 15)',
          kind: 'kinematic_calc',
        },
      ];
    }
    case 'engine-v8': {
      const v8 = solveV8Engine(params, cycleRad);
      return [
        {
          key: 'v8FireFreq',
          label: { zh: '八缸发火频率 (90°间隔)', en: 'V8 Firing Freq (90° CA)' },
          value: v8.firingFreqHz.toFixed(1),
          unit: 'Hz',
          formula: 'f_fire = 4 · n / 60',
          kind: 'kinematic_calc',
        },
        {
          key: 'v8CamRpm',
          label: { zh: '双列凸轮轴转速', en: 'Dual-Bank Cam Speed' },
          value: ((params.v8Rpm ?? 1600) * 0.5).toFixed(0),
          unit: 'RPM',
          formula: 'n_cam = n_crank / 2',
          kind: 'kinematic_calc',
        },
        {
          key: 'v8Torque',
          label: { zh: '估算峰值扭矩 (BMEP=1.25MPa)', en: 'Est. Torque (1.25 MPa)' },
          value: v8.estTorqueNm.toFixed(0),
          unit: 'N·m',
          formula: 'BMEP · Vd / 4π',
          kind: 'indicative',
        },
        {
          key: 'v8Power',
          label: { zh: '当前转速估算输出功率', en: 'Est. Shaft Power' },
          value: v8.estPowerKw.toFixed(1),
          unit: 'kW',
          formula: 'P = T · n / 9549',
          kind: 'indicative',
        },
      ];
    }
    case 'motor-pmsm': {
      const pm = solvePmsmMotor(params);
      return [
        {
          key: 'pmsmSync',
          label: { zh: '零转差严格同步转速 (s≡0)', en: 'Zero-Slip Sync Speed' },
          value: pm.syncRpm.toFixed(0),
          unit: 'RPM',
          formula: 'n ≡ 60·fe / 4',
          kind: 'kinematic_calc',
        },
        {
          key: 'pmsmTotalT',
          label: { zh: '合成总电磁转矩 Te', en: 'Total EM Torque Te' },
          value: pm.totalTorqueNm.toFixed(1),
          unit: 'N·m',
          formula: 'T_PM + T_reluctance',
          kind: 'indicative',
        },
        {
          key: 'pmsmRelT',
          label: { zh: '永磁 / V型磁阻转矩分量', en: 'PM / Reluctance Split' },
          value: `${pm.pmTorqueNm.toFixed(0)} / ${pm.relTorqueNm.toFixed(0)}`,
          unit: 'N·m',
          formula: '1.5p(Ld-Lq)·id·iq',
          kind: 'indicative',
        },
        {
          key: 'pmsmPower',
          label: { zh: '估算电磁输出功率', en: 'Est. Shaft Power' },
          value: pm.powerKw.toFixed(1),
          unit: 'kW',
          formula: 'P = Te · ω_s',
          kind: 'indicative',
        },
      ];
    }
    case 'auto-differential': {
      const d = solveAutoDifferential(params);
      return [
        {
          key: 'diffCase',
          label: { zh: '差速器壳体公转转速', en: 'Carrier Cage Speed' },
          value: d.carrierRpm.toFixed(1),
          unit: 'RPM',
          formula: 'n_c = n_in / 3.0',
          kind: 'kinematic_calc',
        },
        {
          key: 'diffSpider',
          label: { zh: '行星锥齿轮自转速度', en: 'Spider Bevel Spin' },
          value: Math.abs(d.spiderSpinRpm).toFixed(1),
          unit: 'RPM',
          formula: '(16/12)·|n_R - n_L|/2',
          kind: 'kinematic_calc',
        },
        {
          key: 'diffLeft',
          label: { zh: '左半轴输出转速 n_L', en: 'Left Axle Speed n_L' },
          value: d.leftRpm.toFixed(1),
          unit: 'RPM',
          formula: 'n_L + n_R = 2·n_c',
          kind: 'kinematic_calc',
        },
        {
          key: 'diffRight',
          label: { zh: '右半轴输出转速 n_R', en: 'Right Axle Speed n_R' },
          value: d.rightRpm.toFixed(1),
          unit: 'RPM',
          formula: 'n_R = n_c(1 + bias)',
          kind: 'kinematic_calc',
        },
      ];
    }
    case 'robot-scara': {
      const sc = solveScaraRobot(params, 0, false);
      return [
        {
          key: 'scaraTcp',
          label: { zh: '末端真空头坐标 (X, Y, Z)', en: 'End-Effector TCP (X,Y,Z)' },
          value: `(${sc.tcpX.toFixed(3)}, ${sc.tcpY.toFixed(3)}, ${sc.tcpZ.toFixed(3)})`,
          unit: 'm',
          formula: 'L1=325mm, L2=275mm',
          kind: 'kinematic_calc',
        },
        {
          key: 'scaraAngles',
          label: { zh: '解析关节角 θ1 / θ2', en: 'Solved Angles θ1 / θ2' },
          value: `${sc.j1Deg.toFixed(1)}° / ${sc.j2Deg.toFixed(1)}°`,
          unit: '',
          formula: 'Analytical 2R Cosine Law',
          kind: 'kinematic_calc',
        },
        {
          key: 'scaraReach',
          label: { zh: '当前水平作业半径 R', en: 'Planar Reach Radius R' },
          value: sc.reachMm.toFixed(0),
          unit: 'mm',
          formula: 'Max = 600 mm',
          kind: 'kinematic_calc',
        },
      ];
    }
    case 'camera-zoom-lens': {
      const ln = solveCameraZoomLens(params, 0, false);
      return [
        {
          key: 'lensPupil',
          label: { zh: '有效入瞳通光口径 D', en: 'Entrance Pupil Ø D' },
          value: ln.pupilDiameterMm.toFixed(1),
          unit: 'mm',
          formula: 'D = f / N',
          kind: 'kinematic_calc',
        },
        {
          key: 'lensFov',
          label: { zh: '全画幅水平视场角 FOV', en: 'Full-Frame Horizontal FOV' },
          value: ln.fovHorizontalDeg.toFixed(1),
          unit: '°',
          formula: '2·arctan(18 / f)',
          kind: 'kinematic_calc',
        },
        {
          key: 'lensCamDeg',
          label: { zh: '螺旋变焦凸轮旋转角', en: 'Helical Cam Rotation' },
          value: THREE.MathUtils.radToDeg(ln.camAngleRad).toFixed(1),
          unit: '°',
          formula: '24mm(0°) → 70mm(85°)',
          kind: 'kinematic_calc',
        },
        {
          key: 'lensBladeDeg',
          label: { zh: '9叶虹膜光圈叶片摆角', en: '9-Blade Iris Swing' },
          value: THREE.MathUtils.radToDeg(ln.bladeSwingRad).toFixed(1),
          unit: '°',
          formula: 'f/2.8(0°) → f/22(34°)',
          kind: 'kinematic_calc',
        },
      ];
    }
    default:
      return [];
  }
}
