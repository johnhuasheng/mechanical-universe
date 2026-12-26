import { Html } from '@react-three/drei';
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildDefaultParams } from '../../data';
import {
  computePartExplosionOffset,
  solveAeroTurbofan,
  solveAutoDifferential,
  solveCameraZoomLens,
  solveFourStrokeEngine,
  solvePlanetaryGearbox,
  solvePmsmMotor,
  solveScaraRobot,
  solveSixAxisRobotIK,
  solveThreePhaseMotor,
  solveV8Engine,
  solveWatchEscapement,
} from '../../engine/kinematics';
import { tText } from '../../i18n/translations';
import { loadCachedGlbUrl } from '../../storage/museumDb';
import { useMuseumStore } from '../../store/useMuseumStore';
import type { ExhibitDefinition, PartSpec, Vec3Tuple } from '../../types/museum';
import {
  applyCadSectionShader,
  buildActiveClippingPlanes,
  SectionPlaneFrames,
} from './ClippingHelpers';
import {
  EngineStrokeOverlay,
  MotorMagneticFieldOverlay,
  OpticalRayOverlay,
  PmsmVectorOverlay,
  RobotKinematicsOverlay,
  TurbofanStreamlinesOverlay,
} from './PhysicsOverlays';
import { createMachinedGrainTexture } from './ProceduralStudioEnv';

interface RestNodeRecord {
  object: THREE.Object3D;
  meshes: THREE.Mesh[];
  baseMaterials: THREE.MeshStandardMaterial[];
  restPos: THREE.Vector3;
  restQuat: THREE.Quaternion;
  restScale: THREE.Vector3;
  localCenter: THREE.Vector3;
}

interface LabelRenderItem {
  nodeName: string;
  title: string;
  worldPos: Vec3Tuple;
  isSelected: boolean;
  isHovered: boolean;
}

export function ExhibitStage({ exhibit }: { exhibit: ExhibitDefinition }) {
  const { camera } = useThree();

  const locale = useMuseumStore((s) => s.locale);
  const quality = useMuseumStore((s) => s.quality);
  const appMode = useMuseumStore((s) => s.appMode);
  const section = useMuseumStore((s) => s.section);

  const selectPart = useMuseumStore((s) => s.selectPart);
  const setHoveredPart = useMuseumStore((s) => s.setHoveredPart);
  const triggerCameraPreset = useMuseumStore((s) => s.triggerCameraPreset);

  const rawParams = useMuseumStore((s) => s.paramsByExhibit[exhibit.id]);
  const params = useMemo(
    () => rawParams ?? buildDefaultParams(exhibit),
    [rawParams, exhibit]
  );

  // Assembly candidate subscribed only for rebuilding wireframe datum preview
  const assemblyCandidate = useMuseumStore((s) => s.assemblyCandidate);

  const [loadedRoot, setLoadedRoot] = useState<THREE.Group | null>(null);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [visibleLabels, setVisibleLabels] = useState<LabelRenderItem[]>([]);

  const nodeMapRef = useRef<Map<string, RestNodeRecord>>(new Map());
  const ghostMeshRef = useRef<THREE.Group | null>(null);

  // Live animation accumulators
  const sunAngleRef = useRef(0);
  const motorFieldAngleRef = useRef(0);
  const motorRotorAngleRef = useRef(0);
  const engineCycleRadRef = useRef(0);
  const n1AngleRef = useRef(0);
  const n2AngleRef = useRef(0);
  const watchElapsedRef = useRef(0);
  const v8CrankAngleRef = useRef(0);
  const pmsmAngleRef = useRef(0);
  const diffInAngleRef = useRef(0);
  const diffCarrierAngleRef = useRef(0);
  const diffLeftAngleRef = useRef(0);
  const diffRightAngleRef = useRef(0);
  const diffSpiderAngleRef = useRef(0);
  const scaraElapsedRef = useRef(0);
  const lensElapsedRef = useRef(0);
  const liveRobotJointsRef = useRef<number[]>([18, 14, -16, 25, -32, 40]);
  const labelFrameCounterRef = useRef(0);

  const partLookup = useMemo(() => {
    const map = new Map<string, PartSpec>();
    for (const p of exhibit.parts) map.set(p.nodeName, p);
    return map;
  }, [exhibit]);

  const clippingPlanes = useMemo(() => buildActiveClippingPlanes(section), [section]);

  // -------------------------------------------------------------------------
  // Load GLB & Strictly Dispose Previous GPU Geometries / Materials / Textures
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (exhibit.status !== 'ready' || !exhibit.glbPath) {
      setLoadedRoot(null);
      nodeMapRef.current.clear();
      return;
    }

    let cancelled = false;
    let blobUrlToRevoke: string | null = null;
    let disposedGroup: THREE.Group | null = null;
    const grainTex = createMachinedGrainTexture();

    setLoadingError(null);
    setLoadedRoot(null);
    setVisibleLabels([]);

    (async () => {
      try {
        const resolvedUrl = await loadCachedGlbUrl(exhibit.glbPath!);
        if (resolvedUrl.startsWith('blob:')) {
          blobUrlToRevoke = resolvedUrl;
        }
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(resolvedUrl);
        if (cancelled) {
          if (blobUrlToRevoke) URL.revokeObjectURL(blobUrlToRevoke);
          grainTex.dispose();
          return;
        }

        const root = gltf.scene;
        disposedGroup = root;
        const records = new Map<string, RestNodeRecord>();

        // Map known part nodes
        for (const spec of exhibit.parts) {
          const obj = root.getObjectByName(spec.nodeName);
          if (!obj) continue;

          const meshes: THREE.Mesh[] = [];
          const baseMaterials: THREE.MeshStandardMaterial[] = [];
          const localBox = new THREE.Box3();

          obj.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const m = child as THREE.Mesh;
              // Only collect meshes belonging directly to this part (not child part nodes!)
              let owner: THREE.Object3D | null = m;
              while (owner && owner !== obj && !partLookup.has(owner.name)) {
                owner = owner.parent;
              }
              if (owner !== obj && m !== obj) return;

              m.geometry = m.geometry.clone();
              m.geometry.computeBoundingBox();
              if (m.geometry.boundingBox) {
                localBox.union(m.geometry.boundingBox);
              }

              const origMat = m.material as THREE.MeshStandardMaterial;
              const clonedMat = origMat.clone();
              clonedMat.bumpMap = grainTex;
              clonedMat.bumpScale = 0.00055;
              clonedMat.envMapIntensity = 1.15;
              applyCadSectionShader(clonedMat);

              m.material = clonedMat;
              m.castShadow = true;
              m.receiveShadow = true;
              m.userData.partNodeName = spec.nodeName;

              meshes.push(m);
              baseMaterials.push(clonedMat.clone());
            }
          });

          const localCenter = localBox.isEmpty()
            ? new THREE.Vector3()
            : localBox.getCenter(new THREE.Vector3());

          records.set(spec.nodeName, {
            object: obj,
            meshes,
            baseMaterials,
            restPos: obj.position.clone(),
            restQuat: obj.quaternion.clone(),
            restScale: obj.scale.clone(),
            localCenter,
          });
        }

        // Reset animation accumulators
        sunAngleRef.current = 0;
        motorFieldAngleRef.current = 0;
        motorRotorAngleRef.current = 0;
        engineCycleRadRef.current = 0;
        n1AngleRef.current = 0;
        n2AngleRef.current = 0;
        watchElapsedRef.current = 0;

        nodeMapRef.current = records;
        setLoadedRoot(root);
      } catch (err) {
        if (!cancelled) {
          setLoadingError(err instanceof Error ? err.message : 'Failed to load GLB');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (blobUrlToRevoke) URL.revokeObjectURL(blobUrlToRevoke);
      grainTex.dispose();
      if (disposedGroup) {
        disposedGroup.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh;
            m.geometry?.dispose();
            if (Array.isArray(m.material)) {
              m.material.forEach((mat) => mat.dispose());
            } else {
              m.material?.dispose();
            }
          }
        });
      }
      nodeMapRef.current.clear();
    };
  }, [exhibit, partLookup]);

  // Build ghost datum preview for Virtual Assembly candidate
  const candidateGhostClone = useMemo(() => {
    if (appMode !== 'assembly' || !assemblyCandidate || !loadedRoot) return null;
    const rec = nodeMapRef.current.get(assemblyCandidate);
    if (!rec) return null;

    const grp = new THREE.Group();
    grp.position.copy(rec.restPos);
    grp.quaternion.copy(rec.restQuat);
    grp.scale.copy(rec.restScale);

    for (const srcMesh of rec.meshes) {
      const ghostMat = new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        wireframe: true,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const gm = new THREE.Mesh(srcMesh.geometry, ghostMat);
      grp.add(gm);
    }
    return grp;
  }, [appMode, assemblyCandidate, loadedRoot]);

  useEffect(() => {
    return () => {
      if (candidateGhostClone) {
        candidateGhostClone.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            ((c as THREE.Mesh).material as THREE.Material).dispose();
          }
        });
      }
    };
  }, [candidateGhostClone]);

  // -------------------------------------------------------------------------
  // Unified 60fps Mechanical Kinematics, Explosion, Clipping & Highlight Loop
  // -------------------------------------------------------------------------
  const tempVec = useMemo(() => new THREE.Vector3(), []);
  const tempQuat = useMemo(() => new THREE.Quaternion(), []);
  const projVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, rawDelta) => {
    const dt = Math.min(0.05, rawDelta);
    const store = useMuseumStore.getState();

    // Advance Auto-Cruise timer if active
    if (store.appMode === 'cruise' && store.cruisePlaying) {
      store.tickCruise(dt);
    }

    // Smooth auto-explode / auto-assemble interpolation
    let curExplode = store.explodeAmount;
    if (store.explodeTarget !== null) {
      const diff = store.explodeTarget - curExplode;
      const step = dt * 0.65 * store.explodeSpeed;
      if (Math.abs(diff) <= step) {
        curExplode = store.explodeTarget;
        useMuseumStore.setState({ explodeAmount: curExplode, explodeTarget: null });
      } else {
        curExplode += Math.sign(diff) * step;
        useMuseumStore.setState({ explodeAmount: curExplode });
      }
    }

    const records = nodeMapRef.current;
    if (!loadedRoot || records.size === 0) return;

    // 1. Reset every part to its clean CAD rest pose first
    for (const [, rec] of records) {
      rec.object.position.copy(rec.restPos);
      rec.object.quaternion.copy(rec.restQuat);
      rec.object.scale.copy(rec.restScale);
    }

    const simDt = store.motionPlaying ? dt * store.motionSpeed : 0;

    // 2. Apply Exhibit-Specific Exact Mechanical Kinematics
    if (exhibit.id === 'planetary-gearbox') {
      const k = solvePlanetaryGearbox(params);
      sunAngleRef.current += k.sunOmegaRad * simDt;
      const sunA = sunAngleRef.current;
      const carrierA = sunA / 5.0;
      const planetWorldA = -sunA / 3.0; // Exact rolling on 72T Ring & 18T Sun!
      const rc = 0.05625;

      const sun = records.get('sun_gear_shaft');
      if (sun) sun.object.rotation.z = sunA;

      const carrier = records.get('planet_carrier');
      if (carrier) carrier.object.rotation.z = carrierA;

      const pins = records.get('planet_pins');
      if (pins) pins.object.rotation.z = carrierA;

      for (let i = 0; i < 3; i++) {
        const pRec = records.get(`planet_gear_${i + 1}`);
        if (!pRec) continue;
        const baseOrbit = (i * 2 * Math.PI) / 3;
        const curOrbit = baseOrbit + carrierA;
        pRec.object.position.set(rc * Math.cos(curOrbit), rc * Math.sin(curOrbit), 0);
        pRec.object.rotation.z = planetWorldA;
      }
    } else if (exhibit.id === 'motor-3phase') {
      const m = solveThreePhaseMotor(params);
      motorFieldAngleRef.current += m.fieldOmegaRad * simDt;
      motorRotorAngleRef.current += m.rotorOmegaRad * simDt;

      for (const rName of ['rotor_shaft', 'rotor_core_cage', 'cooling_fan']) {
        const rec = records.get(rName);
        if (rec) rec.object.rotation.z = motorRotorAngleRef.current;
      }
    } else if (exhibit.id === 'engine-4stroke') {
      const rpm = params.engineRpm ?? 900;
      if (store.motionPlaying) {
        // Scale 900 RPM into smooth ~1.6 cycles/sec observable kinematics
        const visOmega = ((rpm * 2 * Math.PI) / 60) * (1 / 9.5);
        engineCycleRadRef.current =
          (engineCycleRadRef.current + visOmega * simDt) % (4 * Math.PI);
        // Sync coarse angle to store for parameter readout
        if (Math.floor(state.clock.elapsedTime * 10) % 2 === 0) {
          store.setEngineCycleRad(engineCycleRadRef.current);
        }
      } else {
        engineCycleRadRef.current = THREE.MathUtils.degToRad(
          params.crankAngleManual ?? 0
        );
      }

      const st = solveFourStrokeEngine(params, engineCycleRadRef.current);
      const crank = records.get('crankshaft');
      if (crank) crank.object.rotation.z = -st.crankRad;

      const fw = records.get('flywheel');
      if (fw) fw.object.rotation.z = -st.crankRad;

      const piston = records.get('piston_assembly');
      if (piston) piston.object.position.y = st.pistonY;

      const rod = records.get('connecting_rod');
      if (rod) {
        rod.object.position.y = st.pistonY;
        rod.object.rotation.z = st.conrodBetaRad;
      }

      const camIn = records.get('camshaft_intake');
      if (camIn) camIn.object.rotation.z = -st.camRad;

      const camEx = records.get('camshaft_exhaust');
      if (camEx) camEx.object.rotation.z = -st.camRad;

      const tilt = THREE.MathUtils.degToRad(15);
      const vIn = records.get('valve_intake');
      if (vIn) {
        vIn.object.position.x = vIn.restPos.x + Math.sin(tilt) * st.intakeLiftM;
        vIn.object.position.y = vIn.restPos.y - Math.cos(tilt) * st.intakeLiftM;
      }
      const vEx = records.get('valve_exhaust');
      if (vEx) {
        vEx.object.position.x = vEx.restPos.x - Math.sin(tilt) * st.exhaustLiftM;
        vEx.object.position.y = vEx.restPos.y - Math.cos(tilt) * st.exhaustLiftM;
      }
    } else if (exhibit.id === 'aero-turbofan') {
      const tf = solveAeroTurbofan(params);
      n1AngleRef.current += tf.n1OmegaVis * simDt;
      n2AngleRef.current += tf.n2OmegaVis * simDt;

      for (const n1Part of ['fan_rotor', 'lpc_booster', 'spool_shaft_n1', 'lpt_stages']) {
        const rec = records.get(n1Part);
        if (rec) rec.object.rotation.z = n1AngleRef.current;
      }
      for (const n2Part of ['hpc_rotor_stator', 'spool_shaft_n2', 'hpt_stage']) {
        const rec = records.get(n2Part);
        if (rec) rec.object.rotation.z = n2AngleRef.current;
      }
    } else if (exhibit.id === 'robot-6axis') {
      const ikMode = Math.round(params.ikMode ?? 0) === 1;
      let jAngles = [
        params.j1Deg ?? 18,
        params.j2Deg ?? 14,
        params.j3Deg ?? -16,
        params.j4Deg ?? 25,
        params.j5Deg ?? -32,
        params.j6Deg ?? 40,
      ];

      if (ikMode) {
        let tx = params.ikTargetX ?? 1.02;
        let ty = params.ikTargetY ?? 1.18;
        let tz = params.ikTargetZ ?? 0.28;
        if (store.motionPlaying) {
          const t = state.clock.elapsedTime * store.motionSpeed;
          ty += Math.sin(t * 1.4) * 0.12;
          tz += Math.cos(t * 1.4) * 0.16;
        }
        const solved = solveSixAxisRobotIK([tx, ty, tz], liveRobotJointsRef.current, 12);
        jAngles = solved.jointsDeg;
      } else if (store.motionPlaying) {
        const t = state.clock.elapsedTime * store.motionSpeed;
        jAngles = [
          jAngles[0] + Math.sin(t * 0.75) * 28,
          jAngles[1] + Math.sin(t * 1.1) * 16,
          jAngles[2] + Math.cos(t * 1.1) * 14,
          jAngles[3] + Math.sin(t * 1.6) * 42,
          jAngles[4] + Math.cos(t * 1.3) * 22,
          jAngles[5] + t * 45,
        ];
      }
      liveRobotJointsRef.current = jAngles;

      const applyAxisAngle = (name: string, axis: [number, number, number], deg: number) => {
        const r = records.get(name);
        if (!r) return;
        tempVec.set(axis[0], axis[1], axis[2]);
        tempQuat.setFromAxisAngle(tempVec, THREE.MathUtils.degToRad(deg));
        r.object.quaternion.copy(r.restQuat).multiply(tempQuat);
      };

      applyAxisAngle('j1_turret', [0, 1, 0], jAngles[0]);
      applyAxisAngle('j2_lower_arm', [0, 0, -1], jAngles[1]);
      applyAxisAngle('j3_upper_arm', [0, 0, -1], jAngles[2]);
      applyAxisAngle('j4_forearm', [1, 0, 0], jAngles[3]);
      applyAxisAngle('j5_wrist', [0, 0, -1], jAngles[4]);
      applyAxisAngle('j6_flange', [1, 0, 0], jAngles[5]);

      // Subtle parallel jaw grip cycle during motion
      const jaws = records.get('end_gripper_jaws');
      if (jaws && store.motionPlaying) {
        const pinch = 0.88 + 0.12 * Math.sin(state.clock.elapsedTime * 2.5);
        jaws.object.scale.set(1, 1, pinch);
      }
    } else if (exhibit.id === 'watch-escapement') {
      watchElapsedRef.current += simDt;
      const w = solveWatchEscapement(params, watchElapsedRef.current);

      const bal = records.get('balance_wheel');
      if (bal) bal.object.rotation.z = w.balanceRad;

      const hs = records.get('hairspring');
      if (hs) hs.object.scale.set(w.hairspringScale, w.hairspringScale, 1);

      const fork = records.get('pallet_fork');
      if (fork) fork.object.rotation.z = w.palletForkRad;

      const esc = records.get('escape_wheel');
      if (esc) esc.object.rotation.z = w.escapeWheelRad;

      const bar = records.get('barrel_wheel');
      if (bar) bar.object.rotation.z = w.barrelWheelRad;
    } else if (exhibit.id === 'engine-v8') {
      const rpm = params.v8Rpm ?? 1600;
      const visOmega = ((rpm * 2 * Math.PI) / 60) * (1 / 14);
      v8CrankAngleRef.current = (v8CrankAngleRef.current + visOmega * simDt) % (4 * Math.PI);
      const v8 = solveV8Engine(params, v8CrankAngleRef.current);

      const crank = records.get('v8_crankshaft');
      if (crank) crank.object.rotation.z = -v8CrankAngleRef.current;

      const fw = records.get('v8_flywheel');
      if (fw) fw.object.rotation.z = -v8CrankAngleRef.current;

      const camL = records.get('v8_cam_left');
      if (camL) camL.object.rotation.z = -v8.camRad;

      const camR = records.get('v8_cam_right');
      if (camR) camR.object.rotation.z = -v8.camRad;

      for (const cyl of v8.cylinders) {
        const pObj = loadedRoot.getObjectByName(`piston_${cyl.bank}${cyl.index}`);
        if (pObj) {
          pObj.position.set(cyl.wristX, cyl.wristY, cyl.wristZ);
          pObj.rotation.set(0, 0, cyl.pistonRotZ);
        }
        const rObj = loadedRoot.getObjectByName(`conrod_${cyl.bank}${cyl.index}`);
        if (rObj) {
          rObj.position.set(cyl.wristX, cyl.wristY, cyl.wristZ);
          rObj.rotation.set(0, 0, cyl.conrodRotZ);
        }
      }
    } else if (exhibit.id === 'motor-pmsm') {
      const pm = solvePmsmMotor(params);
      pmsmAngleRef.current += pm.visOmegaRad * simDt;
      for (const n of ['pmsm_rotor_core', 'pmsm_ndfeb_magnets', 'pmsm_shaft', 'pmsm_resolver']) {
        const rec = records.get(n);
        if (rec) rec.object.rotation.z = pmsmAngleRef.current;
      }
    } else if (exhibit.id === 'auto-differential') {
      const d = solveAutoDifferential(params);
      diffInAngleRef.current += d.inOmega * simDt;
      diffCarrierAngleRef.current += d.carrierOmega * simDt;
      diffLeftAngleRef.current += d.leftOmega * simDt;
      diffRightAngleRef.current += d.rightOmega * simDt;
      diffSpiderAngleRef.current += d.spiderOmega * simDt;

      const pin = records.get('input_pinion_shaft');
      if (pin) pin.object.rotation.z = diffInAngleRef.current;

      const crown = records.get('ring_crown_gear');
      if (crown) crown.object.rotation.x = diffCarrierAngleRef.current;

      const cage = records.get('diff_carrier_cage');
      if (cage) cage.object.rotation.x = diffCarrierAngleRef.current;

      const leftAx = records.get('axle_left_gear');
      if (leftAx) leftAx.object.rotation.x = diffLeftAngleRef.current;

      const rightAx = records.get('axle_right_gear');
      if (rightAx) rightAx.object.rotation.x = diffRightAngleRef.current;

      // Spider bevels spin around local Y axis inside the revolving carrier cage!
      const spTop = loadedRoot.getObjectByName('spider_top');
      if (spTop) spTop.rotation.y = diffSpiderAngleRef.current;
      const spBot = loadedRoot.getObjectByName('spider_bot');
      if (spBot) spBot.rotation.y = -diffSpiderAngleRef.current;
    } else if (exhibit.id === 'robot-scara') {
      scaraElapsedRef.current += simDt;
      const sc = solveScaraRobot(params, scaraElapsedRef.current, store.motionPlaying);

      const arm1 = records.get('scara_arm1');
      if (arm1) arm1.object.rotation.y = THREE.MathUtils.degToRad(sc.j1Deg);

      const arm2 = records.get('scara_arm2_chassis');
      if (arm2) arm2.object.rotation.y = THREE.MathUtils.degToRad(sc.j2Deg);

      const nut = records.get('scara_ball_nut_spline');
      if (nut) nut.object.rotation.y = THREE.MathUtils.degToRad(sc.zMm * 8 + sc.j4Deg);

      const quill = records.get('scara_quill_shaft');
      if (quill) {
        quill.object.position.y = quill.restPos.y - sc.zMm / 1000;
        quill.object.rotation.y = THREE.MathUtils.degToRad(sc.j4Deg);
      }
    } else if (exhibit.id === 'camera-zoom-lens') {
      lensElapsedRef.current += simDt;
      const ln = solveCameraZoomLens(params, lensElapsedRef.current, store.motionPlaying);

      const zRing = records.get('lens_zoom_ring');
      if (zRing) zRing.object.rotation.z = ln.camAngleRad;

      const cam = records.get('lens_cam_cylinder');
      if (cam) cam.object.rotation.z = ln.camAngleRad;

      const comp = records.get('lens_compensator_group');
      if (comp) comp.object.position.z = comp.restPos.z + ln.compensatorDeltaZ;

      const vari = records.get('lens_variator_group');
      if (vari) vari.object.position.z = vari.restPos.z + ln.variatorDeltaZ;

      const usm = records.get('lens_usm_focus');
      if (usm) usm.object.rotation.z = -ln.camAngleRad * 0.4;

      // Live 9-blade iris diaphragm pivoting in unison!
      for (let b = 0; b < 9; b++) {
        const blade = loadedRoot.getObjectByName(`iris_blade_${b}`);
        if (blade) {
          const baseAng = (2 * Math.PI * b) / 9;
          blade.rotation.z = baseAng + ln.bladeSwingRad;
        }
      }
    }

    // 3. Apply Multi-Mode Explosion Offsets OR Virtual Assembly Drag Pose
    const totalParts = exhibit.parts.length;
    const worldOffsets = new Map<string, THREE.Vector3>();

    for (const spec of exhibit.parts) {
      const off = computePartExplosionOffset(
        spec,
        totalParts,
        store.appMode === 'assembly' ? 0 : curExplode,
        store.explodeMode,
        store.selectedParts
      );
      worldOffsets.set(spec.nodeName, new THREE.Vector3(off[0], off[1], off[2]));
    }

    for (const spec of exhibit.parts) {
      const rec = records.get(spec.nodeName);
      if (!rec) continue;

      if (store.appMode === 'assembly') {
        const isInstalled = store.assemblyInstalled.includes(spec.nodeName);
        const isCandidate = store.assemblyCandidate === spec.nodeName;
        rec.object.visible = isInstalled || isCandidate;

        if (isCandidate && !isInstalled) {
          rec.object.position.set(
            store.assemblyDragPos[0],
            store.assemblyDragPos[1],
            store.assemblyDragPos[2]
          );
          rec.object.rotation.y = THREE.MathUtils.degToRad(store.assemblyAngleErrorDeg);
        }
      } else {
        // Explore / Cruise visibility rules
        const isHiddenManual = store.hiddenParts.includes(spec.nodeName);
        const isHiddenShell = store.hideOuterShell && spec.isOuterShell;
        const isHiddenIsolate =
          store.isolatedMode &&
          store.selectedParts.length > 0 &&
          !store.selectedParts.includes(spec.nodeName);

        rec.object.visible = !(isHiddenManual || isHiddenShell || isHiddenIsolate);

        const myOff = worldOffsets.get(spec.nodeName);
        if (myOff && myOff.lengthSq() > 1e-8) {
          const parentObj = rec.object.parent;
          if (parentObj && parentObj !== loadedRoot && records.has(parentObj.name)) {
            const parentOff = worldOffsets.get(parentObj.name) ?? new THREE.Vector3();
            const deltaWorld = myOff.clone().sub(parentOff);
            parentObj.updateWorldMatrix(true, false);
            const invParentQuat = parentObj.getWorldQuaternion(tempQuat).invert();
            deltaWorld.applyQuaternion(invParentQuat);
            rec.object.position.add(deltaWorld);
          } else {
            rec.object.position.add(myOff);
          }
        }
      }

      // 4. Material Appearance: Opacity, Shell X-Ray, Clipping Planes & Selection Highlight
      const isSelected = store.selectedParts.includes(spec.nodeName);
      const isHovered = store.hoveredPart === spec.nodeName;
      const isCandidateActive =
        store.appMode === 'assembly' &&
        store.assemblyCandidate === spec.nodeName &&
        !store.assemblyInstalled.includes(spec.nodeName);

      let targetOpacity = store.globalOpacity;
      const isOpticalGlass =
        exhibit.id === 'camera-zoom-lens' &&
        (spec.nodeName === 'lens_front_element' ||
          spec.nodeName === 'lens_variator_group' ||
          spec.nodeName === 'lens_compensator_group' ||
          spec.nodeName === 'lens_rear_group');
      if (isOpticalGlass) {
        targetOpacity = Math.min(targetOpacity, 0.48);
      }
      if (store.shellTransparent && spec.isOuterShell && store.appMode !== 'assembly') {
        targetOpacity = Math.min(targetOpacity, 0.20);
      }

      for (let mIdx = 0; mIdx < rec.meshes.length; mIdx++) {
        const mesh = rec.meshes[mIdx];
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const baseMat = rec.baseMaterials[mIdx];

        const transparent = targetOpacity < 0.995;
        if (mat.transparent !== transparent) {
          mat.transparent = transparent;
          mat.depthWrite = !transparent;
          mat.needsUpdate = true;
        }
        mat.opacity = targetOpacity;
        mat.metalness = transparent
          ? baseMat.metalness * targetOpacity * 0.45
          : baseMat.metalness;
        mat.envMapIntensity = transparent ? 1.15 * targetOpacity : 1.15;

        // Clipping planes & DoubleSide interior hatch fill
        const hasClips = clippingPlanes.length > 0;
        mat.clippingPlanes = hasClips ? clippingPlanes : null;
        const desiredSide =
          hasClips && section.stencilCap ? THREE.DoubleSide : THREE.FrontSide;
        if (mat.side !== desiredSide) {
          mat.side = desiredSide;
          mat.needsUpdate = true;
        }

        // Precision Industrial Highlight (Amber for selected, Cyan for hover/candidate)
        mat.color.copy(baseMat.color);
        if (isSelected) {
          mat.emissive.setHex(0xd97706);
          mat.emissiveIntensity = 0.38;
        } else if (isCandidateActive) {
          mat.emissive.setHex(0x0284c7);
          mat.emissiveIntensity = 0.32;
        } else if (isHovered) {
          mat.emissive.setHex(0x38bdf8);
          mat.emissiveIntensity = 0.22;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
    }

    // 5. Compute Anti-Overlap 3D Tracking Labels (~15Hz screen-bin check)
    labelFrameCounterRef.current++;
    if (labelFrameCounterRef.current % 4 === 0) {
      if (!store.showLabels || store.appMode === 'assembly') {
        if (visibleLabels.length > 0) setVisibleLabels([]);
      } else {
        loadedRoot.updateMatrixWorld(true);
        const candidates: Array<LabelRenderItem & { ndcX: number; ndcY: number; depth: number; priority: number }> = [];

        for (const spec of exhibit.parts) {
          const rec = records.get(spec.nodeName);
          if (!rec || !rec.object.visible) continue;
          if (store.shellTransparent && spec.isOuterShell && !store.selectedParts.includes(spec.nodeName)) {
            continue;
          }

          projVec.copy(rec.localCenter).applyMatrix4(rec.object.matrixWorld);
          const worldTuple: Vec3Tuple = [projVec.x, projVec.y, projVec.z];
          projVec.project(camera);

          if (projVec.z < -1 || projVec.z > 1) continue;
          if (Math.abs(projVec.x) > 0.92 || Math.abs(projVec.y) > 0.90) continue;

          const isSel = store.selectedParts.includes(spec.nodeName);
          const isHov = store.hoveredPart === spec.nodeName;
          // Show labels when exploded (>8%), hovered, selected, or core featured parts
          if (!isSel && !isHov && curExplode < 0.08 && spec.layerIndex > 1) {
            continue;
          }

          candidates.push({
            nodeName: spec.nodeName,
            title: tText(spec.name, store.locale),
            worldPos: worldTuple,
            isSelected: isSel,
            isHovered: isHov,
            ndcX: projVec.x,
            ndcY: projVec.y,
            depth: projVec.z,
            priority: isSel ? 100 : isHov ? 80 : 10 - projVec.z,
          });
        }

        candidates.sort((a, b) => b.priority - a.priority);
        const occupiedBins = new Set<string>();
        const accepted: LabelRenderItem[] = [];

        for (const c of candidates) {
          const bx = Math.round(c.ndcX * 4.2);
          const by = Math.round(c.ndcY * 6.5);
          const binKey = `${bx}:${by}`;
          if (!c.isSelected && !c.isHovered && occupiedBins.has(binKey)) {
            continue;
          }
          occupiedBins.add(binKey);
          accepted.push({
            nodeName: c.nodeName,
            title: c.title,
            worldPos: c.worldPos,
            isSelected: c.isSelected,
            isHovered: c.isHovered,
          });
          if (accepted.length >= 8) break;
        }
        setVisibleLabels(accepted);
      }
    }
  });

  // -------------------------------------------------------------------------
  // Pointer Picking & Double-Click Part Focus
  // -------------------------------------------------------------------------
  const resolvePartFromEvent = (e: ThreeEvent<MouseEvent>): string | null => {
    let cur: THREE.Object3D | null = e.object;
    while (cur) {
      if (cur.userData?.partNodeName) return cur.userData.partNodeName as string;
      if (partLookup.has(cur.name)) return cur.name;
      cur = cur.parent;
    }
    return null;
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (appMode === 'assembly') return;
    e.stopPropagation();
    const partName = resolvePartFromEvent(e);
    if (partName) {
      selectPart(partName, e.ctrlKey || e.metaKey || e.shiftKey);
    }
  };

  const handleDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    if (appMode === 'assembly') return;
    e.stopPropagation();
    const partName = resolvePartFromEvent(e);
    if (!partName) return;
    selectPart(partName, false);
    const rec = nodeMapRef.current.get(partName);
    if (rec) {
      rec.object.updateWorldMatrix(true, false);
      const wp = rec.localCenter.clone().applyMatrix4(rec.object.matrixWorld);
      triggerCameraPreset('focus', [wp.x, wp.y, wp.z]);
    }
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (appMode === 'assembly') return;
    e.stopPropagation();
    const partName = resolvePartFromEvent(e as unknown as ThreeEvent<MouseEvent>);
    if (partName) {
      setHoveredPart(partName);
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = () => {
    setHoveredPart(null);
    document.body.style.cursor = 'auto';
  };

  if (exhibit.status !== 'ready') {
    return (
      <Html center>
        <div className="w-[420px] bg-[#10141b]/95 border border-amber-500/40 p-5 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-700/50 pb-2.5 mb-3">
            <span className="text-xs font-mono-tech uppercase tracking-wider text-amber-400">
              [{exhibit.codeName}] · {locale === 'zh' ? '待完善模型档案' : 'PLANNED CAD ASSET'}
            </span>
          </div>
          <h3 className="text-base font-semibold text-slate-100 mb-2">
            {tText(exhibit.name, locale)}
          </h3>
          <p className="text-xs leading-relaxed text-slate-300 mb-3">
            {tText(exhibit.simulationNotice, locale)}
          </p>
          <p className="text-[11px] text-slate-400">
            {locale === 'zh'
              ? '请在右侧面板查阅该设备的结构原理与核心公式，或在左侧切换带【完整可交互】标识的展品体验拆解与运动仿真。'
              : 'Inspect engineering formulas in the right panel, or select an [INTERACTIVE] exhibit on the left for full 3D disassembly & simulation.'}
          </p>
        </div>
      </Html>
    );
  }

  return (
    <group>
      {loadingError && (
        <Html center>
          <div className="bg-red-950/90 border border-red-500/50 px-4 py-2 text-xs text-red-200">
            GLB Load Error: {loadingError}
          </div>
        </Html>
      )}

      {loadedRoot && (
        <primitive
          object={loadedRoot}
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
        />
      )}

      {/* Virtual Assembly Ghost Blueprint Datum */}
      {candidateGhostClone && <primitive ref={ghostMeshRef} object={candidateGhostClone} />}

      {/* Active Section Plane Laser Frames */}
      <SectionPlaneFrames section={section} bounds={exhibit.sectionBounds} />

      {/* Exhibit-Specific Real-Time Physics & Flow Overlays */}
      {loadedRoot && appMode !== 'assembly' && exhibit.id === 'engine-4stroke' && (
        <EngineStrokeOverlay
          params={params}
          cycleRadRef={engineCycleRadRef}
          explodeAmount={useMuseumStore.getState().explodeAmount}
          quality={quality}
        />
      )}

      {loadedRoot && appMode !== 'assembly' && exhibit.id === 'motor-3phase' && (
        <MotorMagneticFieldOverlay
          params={params}
          fieldAngleRef={motorFieldAngleRef}
          rotorAngleRef={motorRotorAngleRef}
          locale={locale}
        />
      )}

      {loadedRoot && appMode !== 'assembly' && exhibit.id === 'aero-turbofan' && (
        <TurbofanStreamlinesOverlay params={params} quality={quality} />
      )}

      {loadedRoot && appMode !== 'assembly' && exhibit.id === 'robot-6axis' && (
        <RobotKinematicsOverlay params={params} liveJointsRef={liveRobotJointsRef} />
      )}

      {loadedRoot && appMode !== 'assembly' && exhibit.id === 'motor-pmsm' && (
        <PmsmVectorOverlay
          params={params}
          rotorAngleRef={pmsmAngleRef}
          locale={locale}
        />
      )}

      {loadedRoot && appMode !== 'assembly' && exhibit.id === 'camera-zoom-lens' && (
        <OpticalRayOverlay
          params={params}
          elapsedRef={lensElapsedRef}
          playing={useMuseumStore.getState().motionPlaying}
        />
      )}

      {/* Collision-Free 3D Tracking Part Labels */}
      {visibleLabels.map((lbl) => (
        <Html
          key={lbl.nodeName}
          position={lbl.worldPos}
          center
          zIndexRange={[20, 0]}
        >
          <button
            type="button"
            onClick={(ev) => {
              ev.stopPropagation();
              selectPart(lbl.nodeName, ev.ctrlKey || ev.metaKey);
            }}
            className={`pointer-events-auto flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap border transition-colors ${
              lbl.isSelected
                ? 'bg-amber-500/90 text-slate-950 border-amber-300 shadow-lg'
                : lbl.isHovered
                ? 'bg-sky-500/85 text-slate-950 border-sky-300'
                : 'bg-[#0d1118]/85 text-slate-200 border-slate-600/50 hover:border-amber-400/70'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 ${
                lbl.isSelected ? 'bg-slate-950' : 'bg-amber-400'
              }`}
            />
            <span>{lbl.title}</span>
          </button>
        </Html>
      ))}
    </group>
  );
}
