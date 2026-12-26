import { Html, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  solveAeroTurbofan,
  solveCameraZoomLens,
  solveFourStrokeEngine,
  solvePmsmMotor,
  solveSixAxisRobotFK,
  solveThreePhaseMotor,
} from '../../engine/kinematics';
import type { Locale, QualityTier } from '../../types/museum';

// ============================================================================
// 1. Four-Stroke Engine Gas & Spark Particle Overlay (`engine-4stroke`)
// ============================================================================

export function EngineStrokeOverlay({
  params,
  cycleRadRef,
  explodeAmount,
  quality,
}: {
  params: Record<string, number>;
  cycleRadRef: React.MutableRefObject<number>;
  explodeAmount: number;
  quality: QualityTier;
}) {
  const count = quality === 'low' ? 48 : quality === 'ultra' ? 140 : 96;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const chamberMeshRef = useRef<THREE.Mesh>(null);
  const sparkMeshRef = useRef<THREE.Mesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  const seeds = useMemo(() => {
    return Array.from({ length: count }, (_, i) => ({
      rFrac: Math.sqrt(((i * 73) % 97) / 97) * 0.88,
      theta: ((i * 137.5) % 360) * (Math.PI / 180),
      yFrac: ((i * 41) % 89) / 89,
      phase: (i / count) * Math.PI * 2,
    }));
  }, [count]);

  useFrame(({ clock }) => {
    const inst = meshRef.current;
    if (!inst) return;
    if (explodeAmount > 0.35) {
      inst.visible = false;
      if (chamberMeshRef.current) chamberMeshRef.current.visible = false;
      if (sparkMeshRef.current) sparkMeshRef.current.visible = false;
      return;
    }
    inst.visible = true;

    const st = solveFourStrokeEngine(params, cycleRadRef.current);
    const t = clock.getElapsedTime();
    const crownY = st.pistonY + 0.028;
    const headY = 0.203;
    const chamberH = Math.max(0.006, headY - crownY);

    // Phase color palette: Intake=CyanBlue, Compression=ElectricBlue->Amber, Power=FlameOrange, Exhaust=SmokyGrayAmber
    let baseHex = 0x38bdf8;
    const subProg = (st.crankDeg720 % 180) / 180;
    if (st.strokePhase === 'intake') {
      colorObj.setHex(0x38bdf8);
    } else if (st.strokePhase === 'compression') {
      colorObj.setHex(0x38bdf8).lerp(new THREE.Color(0xfbbf24), subProg * 0.85);
    } else if (st.strokePhase === 'power') {
      colorObj.setHex(0xffedd5).lerp(new THREE.Color(0xea580c), Math.min(1, subProg * 1.4));
    } else {
      colorObj.setHex(0xd97706).lerp(new THREE.Color(0x64748b), subProg * 0.9);
    }
    baseHex = colorObj.getHex();

    for (let i = 0; i < count; i++) {
      const s = seeds[i];
      let px = 0;
      let py = 0;
      let pz = 0;
      let scale = 0.0022;

      if (st.strokePhase === 'intake' && i < count * 0.28) {
        // Stream from -X intake port (-0.095.. -0.02) into cylinder
        const flow = (s.yFrac + t * 2.4) % 1;
        px = -0.092 + flow * 0.075;
        py = 0.224 - flow * 0.028;
        pz = Math.sin(s.theta) * 0.012;
        scale = 0.0024;
      } else if (st.strokePhase === 'exhaust' && i < count * 0.28) {
        // Scavenge stream exiting +X exhaust port (+0.02.. +0.098)
        const flow = (s.yFrac + t * 2.8) % 1;
        px = 0.020 + flow * 0.078;
        py = 0.200 + flow * 0.025;
        pz = Math.cos(s.theta) * 0.012;
        scale = 0.0025;
      } else {
        const swirl = s.theta + t * 3.2;
        const rad = s.rFrac * 0.035;
        const yNorm = (s.yFrac + Math.sin(t * 2 + s.phase) * 0.08 + 1) % 1;
        px = Math.cos(swirl) * rad;
        pz = Math.sin(swirl) * rad;
        py = crownY + 0.003 + yNorm * (chamberH - 0.005);
        scale = st.strokePhase === 'power' ? 0.0029 : 0.0021;
      }

      dummy.position.set(px, py, pz);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, colorObj.setHex(baseHex));
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

    if (chamberMeshRef.current) {
      chamberMeshRef.current.visible = true;
      chamberMeshRef.current.position.set(0, crownY + chamberH * 0.5, 0);
      chamberMeshRef.current.scale.set(1, chamberH, 1);
      const mat = chamberMeshRef.current.material as THREE.MeshBasicMaterial;
      mat.color.setHex(baseHex);
      mat.opacity = st.strokePhase === 'power' ? 0.34 : 0.16;
    }

    if (sparkMeshRef.current) {
      sparkMeshRef.current.visible = st.sparkActive;
      sparkMeshRef.current.scale.setScalar(0.8 + Math.sin(t * 60) * 0.35);
    }
  });

  return (
    <group>
      <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
        <sphereGeometry args={[1, 8, 8]} />
        <meshBasicMaterial transparent opacity={0.88} toneMapped={false} />
      </instancedMesh>

      <mesh ref={chamberMeshRef}>
        <cylinderGeometry args={[0.0365, 0.0365, 1, 32]} />
        <meshBasicMaterial
          color="#38bdf8"
          transparent
          opacity={0.18}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <mesh ref={sparkMeshRef} position={[0, 0.201, 0]} visible={false}>
        <sphereGeometry args={[0.009, 14, 14]} />
        <meshBasicMaterial color="#fef08a" transparent opacity={0.95} toneMapped={false} />
      </mesh>
    </group>
  );
}

// ============================================================================
// 2. Three-Phase Motor Rotating Magnetic Field & Flux Loops (`motor-3phase`)
// ============================================================================

export function MotorMagneticFieldOverlay({
  params,
  fieldAngleRef,
  rotorAngleRef,
  locale,
}: {
  params: Record<string, number>;
  fieldAngleRef: React.MutableRefObject<number>;
  rotorAngleRef: React.MutableRefObject<number>;
  locale: Locale;
}) {
  const fieldGroupRef = useRef<THREE.Group>(null);
  const rotorVecRef = useRef<THREE.Group>(null);
  const m = solveThreePhaseMotor(params);

  // Build 2p-pole closed flux loop points in XY plane
  const poleLoops = useMemo(() => {
    const p = m.polePairs;
    const loops: Array<{ pts: Array<[number, number, number]>; isNorth: boolean }> = [];
    const totalPoles = 2 * p;
    for (let k = 0; k < totalPoles; k++) {
      const centerAng = (k * 2 * Math.PI) / totalPoles;
      const span = (Math.PI / totalPoles) * 0.78;
      const pts: Array<[number, number, number]> = [];
      const steps = 28;
      for (let s = 0; s <= steps; s++) {
        const u = (s / steps) * Math.PI * 2;
        const a = centerAng + Math.sin(u) * span;
        const r = 0.067 + Math.cos(u) * 0.024;
        pts.push([r * Math.cos(a), r * Math.sin(a), 0]);
      }
      loops.push({ pts, isNorth: k % 2 === 0 });
    }
    return loops;
  }, [m.polePairs]);

  useFrame(() => {
    if (fieldGroupRef.current) {
      fieldGroupRef.current.rotation.z = fieldAngleRef.current;
    }
    if (rotorVecRef.current) {
      rotorVecRef.current.rotation.z = rotorAngleRef.current;
    }
  });

  return (
    <group position={[0, 0, 0.02]}>
      {/* Synchronous Rotating Magnetic Field Vector Bs + 2p Flux Loops */}
      <group ref={fieldGroupRef}>
        <Line
          points={[
            [0, 0, 0.13],
            [0.098, 0, 0.13],
          ]}
          color="#f59e0b"
          lineWidth={2.8}
        />
        <mesh position={[0.102, 0, 0.13]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.007, 0.018, 12]} />
          <meshBasicMaterial color="#f59e0b" toneMapped={false} />
        </mesh>

        {poleLoops.map((loop, idx) => (
          <Line
            key={idx}
            points={loop.pts}
            color={loop.isNorth ? '#f59e0b' : '#38bdf8'}
            lineWidth={1.4}
            transparent
            opacity={0.68}
          />
        ))}
      </group>

      {/* Rotor Mechanical Speed Vector wr (lags behind Bs by slip s!) */}
      <group ref={rotorVecRef}>
        <Line
          points={[
            [0, 0, 0.135],
            [0.064, 0, 0.135],
          ]}
          color="#38bdf8"
          lineWidth={2.4}
        />
        <mesh position={[0.068, 0, 0.135]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.006, 0.015, 12]} />
          <meshBasicMaterial color="#38bdf8" toneMapped={false} />
        </mesh>
      </group>

      <Html position={[0, -0.165, 0.12]} center distanceFactor={0.85}>
        <div className="pointer-events-none whitespace-nowrap bg-[#0b0e14]/90 border border-slate-600/40 px-2 py-0.5 text-[10px] font-mono-tech text-slate-300">
          <span className="text-amber-400">● Bs ({m.syncRpm.toFixed(0)} RPM)</span>
          <span className="mx-1.5 text-slate-500">|</span>
          <span className="text-sky-400">● nr ({m.rotorRpm.toFixed(0)} RPM)</span>
          <span className="ml-1.5 text-slate-400">
            [{locale === 'zh' ? '基波磁场原理示意' : 'MMF Schematic'}]
          </span>
        </div>
      </Html>
    </group>
  );
}

// ============================================================================
// 3. High-Bypass Turbofan Dual-Stream Flow Streamlines (`aero-turbofan`)
// ============================================================================

export function TurbofanStreamlinesOverlay({
  params,
  quality,
}: {
  params: Record<string, number>;
  quality: QualityTier;
}) {
  const beadsRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);

  const numLines = quality === 'low' ? 6 : 10;
  const totalBeads = numLines * 6;

  const { bypassLines, coreLines } = useMemo(() => {
    const bLines: Array<Array<[number, number, number]>> = [];
    const cLines: Array<Array<[number, number, number]>> = [];
    for (let i = 0; i < numLines / 2; i++) {
      // Place streamlines chiefly on upper/left/bottom quadrants for crisp cutaway view
      const baseAng = (i / (numLines / 2)) * Math.PI * 2 + 0.35;
      const bPts: Array<[number, number, number]> = [];
      const cPts: Array<[number, number, number]> = [];
      const segs = 28;
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const z = 0.34 - u * 0.68; // +0.34 intake -> -0.34 exhaust
        // Bypass path: enters at r=0.135, curves over core splitter r=0.142, exits r=0.132
        const rb = 0.132 + Math.sin(u * Math.PI) * 0.016;
        const swirlB = baseAng + (u < 0.25 ? u * 0.45 : 0.112); // straightened by OGVs!
        bPts.push([rb * Math.cos(swirlB), rb * Math.sin(swirlB), z]);

        // Core path: enters at r=0.072, compresses to r=0.068 in HPC/combustor, expands to r=0.088 in LPT
        const rc =
          u < 0.55
            ? 0.074 - u * 0.012
            : 0.067 + (u - 0.55) * 0.048;
        const swirlC = baseAng + Math.sin(u * Math.PI * 3) * 0.25;
        cPts.push([rc * Math.cos(swirlC), rc * Math.sin(swirlC), z]);
      }
      bLines.push(bPts);
      cLines.push(cPts);
    }
    return { bypassLines: bLines, coreLines: cLines };
  }, [numLines]);

  const tf = solveAeroTurbofan(params);

  useFrame(({ clock }) => {
    const inst = beadsRef.current;
    if (!inst) return;
    const speed = 0.45 + (tf.n1Rpm / 4650) * 0.85;
    const t = clock.getElapsedTime() * speed;

    let idx = 0;
    const allStreams = [
      ...bypassLines.map((pts) => ({ pts, isCore: false })),
      ...coreLines.map((pts) => ({ pts, isCore: true })),
    ];

    for (let sIdx = 0; sIdx < allStreams.length; sIdx++) {
      const { pts, isCore } = allStreams[sIdx];
      for (let b = 0; b < 6; b++) {
        if (idx >= totalBeads) break;
        const u = ((t + b / 6 + sIdx * 0.13) % 1 + 1) % 1;
        const fIdx = u * (pts.length - 1);
        const i0 = Math.floor(fIdx);
        const i1 = Math.min(pts.length - 1, i0 + 1);
        const frac = fIdx - i0;
        const px = pts[i0][0] + (pts[i1][0] - pts[i0][0]) * frac;
        const py = pts[i0][1] + (pts[i1][1] - pts[i0][1]) * frac;
        const pz = pts[i0][2] + (pts[i1][2] - pts[i0][2]) * frac;

        dummy.position.set(px, py, pz);
        dummy.scale.set(0.0032, 0.0032, 0.012);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);

        if (!isCore) {
          colorObj.setHex(0x38bdf8);
        } else if (u < 0.48) {
          colorObj.setHex(0x38bdf8).lerp(new THREE.Color(0xfbbf24), u / 0.48);
        } else if (u < 0.68) {
          colorObj.setHex(0xf97316);
        } else {
          colorObj.setHex(0xf97316).lerp(new THREE.Color(0xfb7185), (u - 0.68) / 0.32);
        }
        inst.setColorAt(idx, colorObj);
        idx++;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      {bypassLines.map((pts, i) => (
        <Line
          key={`bp-${i}`}
          points={pts}
          color="#38bdf8"
          lineWidth={1.1}
          transparent
          opacity={0.38}
        />
      ))}
      {coreLines.map((pts, i) => (
        <Line
          key={`cr-${i}`}
          points={pts}
          color="#f59e0b"
          lineWidth={1.2}
          transparent
          opacity={0.46}
        />
      ))}
      <instancedMesh ref={beadsRef} args={[undefined, undefined, totalBeads]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial transparent opacity={0.92} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

// ============================================================================
// 4. Six-Axis Robot TCP Triad & Interactive IK Target (`robot-6axis`)
// ============================================================================

export function RobotKinematicsOverlay({
  params,
  liveJointsRef,
}: {
  params: Record<string, number>;
  liveJointsRef: React.MutableRefObject<number[]>;
}) {
  const tcpGroupRef = useRef<THREE.Group>(null);
  const ikMode = Math.round(params.ikMode ?? 0) === 1;
  const target: [number, number, number] = [
    params.ikTargetX ?? 1.02,
    params.ikTargetY ?? 1.18,
    params.ikTargetZ ?? 0.28,
  ];

  useFrame(() => {
    if (!tcpGroupRef.current) return;
    const fk = solveSixAxisRobotFK(liveJointsRef.current);
    tcpGroupRef.current.position.set(...fk.tcpPosition);
    tcpGroupRef.current.rotation.set(
      THREE.MathUtils.degToRad(fk.tcpEulerDeg[0]),
      THREE.MathUtils.degToRad(fk.tcpEulerDeg[1]),
      THREE.MathUtils.degToRad(fk.tcpEulerDeg[2])
    );
  });

  return (
    <group>
      {/* World Base Frame {0} */}
      <group position={[0, 0.005, 0]}>
        <Line points={[[0, 0, 0], [0.22, 0, 0]]} color="#ef4444" lineWidth={2} />
        <Line points={[[0, 0, 0], [0, 0.22, 0]]} color="#22c55e" lineWidth={2} />
        <Line points={[[0, 0, 0], [0, 0, 0.22]]} color="#3b82f6" lineWidth={2} />
      </group>

      {/* Live End-Effector TCP Coordinate Triad */}
      <group ref={tcpGroupRef}>
        <Line points={[[0, 0, 0], [0.12, 0, 0]]} color="#ef4444" lineWidth={2.2} />
        <Line points={[[0, 0, 0], [0, 0.12, 0]]} color="#22c55e" lineWidth={2.2} />
        <Line points={[[0, 0, 0], [0, 0, 0.12]]} color="#3b82f6" lineWidth={2.2} />
        <mesh>
          <sphereGeometry args={[0.014, 12, 12]} />
          <meshBasicMaterial color="#f59e0b" toneMapped={false} />
        </mesh>
      </group>

      {/* IK 3D Target Reticle Sphere */}
      {ikMode && (
        <group position={target}>
          <mesh>
            <sphereGeometry args={[0.028, 20, 20]} />
            <meshBasicMaterial
              color="#38bdf8"
              transparent
              opacity={0.45}
              wireframe
              toneMapped={false}
            />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.012, 14, 14]} />
            <meshBasicMaterial color="#f59e0b" toneMapped={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}

// ============================================================================
// 5. PMSM Zero-Slip Synchronous d-q Vector Field Overlay (`motor-pmsm`)
// ============================================================================

export function PmsmVectorOverlay({
  params,
  rotorAngleRef,
  locale,
}: {
  params: Record<string, number>;
  rotorAngleRef: React.MutableRefObject<number>;
  locale: Locale;
}) {
  const dqGroupRef = useRef<THREE.Group>(null);
  const pm = solvePmsmMotor(params);
  const deltaRad = THREE.MathUtils.degToRad(pm.loadAngleDeg);

  useFrame(() => {
    if (dqGroupRef.current) {
      dqGroupRef.current.rotation.z = rotorAngleRef.current;
    }
  });

  return (
    <group position={[0, 0, 0.02]}>
      <group ref={dqGroupRef}>
        {/* Rotor d-axis (Permanent Magnet Pole Axis - Amber) */}
        <Line points={[[0, 0, 0.14], [0.088, 0, 0.14]]} color="#f59e0b" lineWidth={2.6} />
        <mesh position={[0.092, 0, 0.14]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.0065, 0.016, 12]} />
          <meshBasicMaterial color="#f59e0b" toneMapped={false} />
        </mesh>
        {/* Stator Synchronized Field Vector Bs leading by exact Load Angle δ (Zero Slip!) */}
        <Line
          points={[
            [0, 0, 0.145],
            [0.095 * Math.cos(deltaRad), 0.095 * Math.sin(deltaRad), 0.145],
          ]}
          color="#38bdf8"
          lineWidth={2.4}
        />
        <mesh
          position={[0.099 * Math.cos(deltaRad), 0.099 * Math.sin(deltaRad), 0.145]}
          rotation={[0, 0, deltaRad - Math.PI / 2]}
        >
          <coneGeometry args={[0.006, 0.015, 12]} />
          <meshBasicMaterial color="#38bdf8" toneMapped={false} />
        </mesh>
      </group>

      <Html position={[0, -0.165, 0.12]} center distanceFactor={0.85}>
        <div className="pointer-events-none whitespace-nowrap bg-[#0b0e14]/90 border border-slate-600/40 px-2 py-0.5 text-[10px] font-mono-tech text-slate-300">
          <span className="text-amber-400">● d-Axis ({pm.syncRpm.toFixed(0)} RPM)</span>
          <span className="mx-1.5 text-slate-500">|</span>
          <span className="text-sky-400">● Bs (δ={pm.loadAngleDeg.toFixed(0)}°, s≡0%)</span>
          <span className="ml-1.5 text-slate-400">
            [{locale === 'zh' ? '零转差FOC示意' : 'Zero-Slip FOC'}]
          </span>
        </div>
      </Html>
    </group>
  );
}

// ============================================================================
// 6. Camera Zoom Lens Paraxial Optical Ray Path (`camera-zoom-lens`)
// ============================================================================

export function OpticalRayOverlay({
  params,
  elapsedRef,
  playing,
}: {
  params: Record<string, number>;
  elapsedRef: React.MutableRefObject<number>;
  playing: boolean;
}) {
  const ln = solveCameraZoomLens(params, elapsedRef.current, playing);
  // Effective aperture radius shrinks as f-stop increases (f/2.8 -> 0.026m, f/22 -> 0.0045m)
  const rIris = 0.025 * (1 - 0.82 * ln.stopFrac);
  const rFront = Math.min(0.044, rIris * 1.45 + 0.006);

  const rays = useMemo(() => {
    const out: Array<Array<[number, number, number]>> = [];
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2 + Math.PI / 4;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      out.push([
        [rFront * 1.15 * ca, rFront * 1.15 * sa, 0.165],
        [rFront * ca, rFront * sa, 0.104],
        [rIris * 1.12 * ca, rIris * 1.12 * sa, 0.032 + ln.variatorDeltaZ],
        [rIris * ca, rIris * sa, -0.008],
        [rIris * 0.72 * ca, rIris * 0.72 * sa, -0.046 + ln.compensatorDeltaZ],
        [rIris * 0.35 * ca, rIris * 0.35 * sa, -0.092],
        [0, 0, -0.138], // Parfocal sensor focal plane!
      ]);
    }
    return out;
  }, [rFront, rIris, ln.variatorDeltaZ, ln.compensatorDeltaZ]);

  return (
    <group>
      {rays.map((pts, i) => (
        <Line
          key={i}
          points={pts}
          color={i % 2 === 0 ? '#38bdf8' : '#f59e0b'}
          lineWidth={1.3}
          transparent
          opacity={0.72}
        />
      ))}
      {/* Sensor Focal Plane Indicator Disc at z = -0.138 */}
      <mesh position={[0, 0, -0.138]}>
        <ringGeometry args={[0.003, 0.014, 24]} />
        <meshBasicMaterial color="#f59e0b" side={THREE.DoubleSide} transparent opacity={0.75} />
      </mesh>
    </group>
  );
}
