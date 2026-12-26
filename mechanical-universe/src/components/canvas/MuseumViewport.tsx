import {
  ContactShadows,
  Grid,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
} from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { getExhibitById } from '../../data';
import { useMuseumStore } from '../../store/useMuseumStore';
import type { ExhibitDefinition } from '../../types/museum';
import { ExhibitStage } from './ExhibitStage';
import { ProceduralStudioEnv } from './ProceduralStudioEnv';

function CameraRig({ exhibit }: { exhibit: ExhibitDefinition }) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);

  const cameraPreset = useMuseumStore((s) => s.cameraPreset);
  const cameraRequestNonce = useMuseumStore((s) => s.cameraRequestNonce);
  const focusTargetWorld = useMuseumStore((s) => s.focusTargetWorld);
  const autoRotate = useMuseumStore((s) => s.autoRotate);
  const appMode = useMuseumStore((s) => s.appMode);
  const cruiseStageIndex = useMuseumStore((s) => s.cruiseStageIndex);

  const goalPosRef = useRef<THREE.Vector3 | null>(null);
  const goalTargetRef = useRef<THREE.Vector3 | null>(null);

  const prevExhibitIdRef = useRef<string>(exhibit.id);

  // Trigger smooth camera transitions on preset request, or instant reframe on exhibit switch
  useEffect(() => {
    const [dx, dy, dz] = exhibit.defaultCameraPos;
    const [tx, ty, tz] = exhibit.defaultCameraTarget;
    const dist = Math.hypot(dx - tx, dy - ty, dz - tz);

    if (prevExhibitIdRef.current !== exhibit.id) {
      prevExhibitIdRef.current = exhibit.id;
      camera.position.set(dx, dy, dz);
      if (controlsRef.current) {
        controlsRef.current.target.set(tx, ty, tz);
        controlsRef.current.update();
      }
      goalPosRef.current = null;
      goalTargetRef.current = null;
      return;
    }

    if (cameraPreset === 'focus' && focusTargetWorld) {
      const [fx, fy, fz] = focusTargetWorld;
      const dir = camera.position
        .clone()
        .sub(controlsRef.current?.target ?? new THREE.Vector3(tx, ty, tz))
        .normalize();
      goalTargetRef.current = new THREE.Vector3(fx, fy, fz);
      goalPosRef.current = new THREE.Vector3(fx, fy, fz).addScaledVector(
        dir,
        Math.max(0.14, dist * 0.48)
      );
      return;
    }

    goalTargetRef.current = new THREE.Vector3(tx, ty, tz);
    if (cameraPreset === 'front') {
      goalPosRef.current = new THREE.Vector3(tx, ty, tz + dist);
    } else if (cameraPreset === 'side') {
      goalPosRef.current = new THREE.Vector3(tx + dist, ty, tz);
    } else if (cameraPreset === 'top') {
      goalPosRef.current = new THREE.Vector3(tx + 0.001, ty + dist * 1.08, tz);
    } else {
      goalPosRef.current = new THREE.Vector3(dx, dy, dz);
    }
  }, [cameraPreset, cameraRequestNonce, focusTargetWorld, exhibit, camera]);

  // Smooth documentary camera tracking during Auto-Cruise
  useEffect(() => {
    if (appMode !== 'cruise' || exhibit.cruiseStages.length === 0) return;
    const stage = exhibit.cruiseStages[cruiseStageIndex] ?? exhibit.cruiseStages[0];
    goalPosRef.current = new THREE.Vector3(...stage.cameraPos);
    goalTargetRef.current = new THREE.Vector3(...stage.cameraTarget);
  }, [appMode, cruiseStageIndex, exhibit]);

  useFrame((_, rawDt) => {
    const dt = Math.min(0.05, rawDt);
    const controls = controlsRef.current;
    if (!controls) return;

    if (goalPosRef.current && goalTargetRef.current) {
      const lerpFactor = 1 - Math.exp(-5.5 * dt);
      camera.position.lerp(goalPosRef.current, lerpFactor);
      controls.target.lerp(goalTargetRef.current, lerpFactor);
      if (
        camera.position.distanceTo(goalPosRef.current) < 0.002 &&
        controls.target.distanceTo(goalTargetRef.current) < 0.002
      ) {
        camera.position.copy(goalPosRef.current);
        controls.target.copy(goalTargetRef.current);
        goalPosRef.current = null;
        goalTargetRef.current = null;
      }
    }

    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      autoRotate={autoRotate || appMode === 'cruise'}
      autoRotateSpeed={appMode === 'cruise' ? 0.55 : 1.2}
      minDistance={0.07}
      maxDistance={6.5}
      onStart={() => {
        // Cancel programmatic glide immediately if user grabs mouse!
        goalPosRef.current = null;
        goalTargetRef.current = null;
      }}
    />
  );
}

export function MuseumViewport() {
  const activeExhibitId = useMuseumStore((s) => s.activeExhibitId);
  const quality = useMuseumStore((s) => s.quality);
  const orthographic = useMuseumStore((s) => s.orthographic);
  const selectPart = useMuseumStore((s) => s.selectPart);

  const exhibit = useMemo(() => getExhibitById(activeExhibitId), [activeExhibitId]);

  const dpr: [number, number] =
    quality === 'low'
      ? [1, 1]
      : quality === 'medium'
      ? [1, 1.5]
      : quality === 'high'
      ? [1, 2]
      : [1.5, 2.5];

  const floorY = exhibit.sectionBounds.y[0] - 0.025;

  return (
    <div className="relative w-full h-full select-none bg-[radial-gradient(ellipse_at_center,#171d27_0%,#090b0f_78%)]">
      <Canvas
        shadows={quality !== 'low'}
        dpr={dpr}
        gl={{
          antialias: quality !== 'low',
          localClippingEnabled: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        onPointerMissed={(ev) => {
          if (ev.type === 'click') selectPart(null);
        }}
      >
        <color attach="background" args={['#0b0e13']} />
        <fog attach="fog" args={['#0b0e13', 4.5, 13]} />

        {orthographic ? (
          <OrthographicCamera
            makeDefault
            position={exhibit.defaultCameraPos}
            zoom={950}
            near={-10}
            far={25}
          />
        ) : (
          <PerspectiveCamera
            makeDefault
            position={exhibit.defaultCameraPos}
            fov={38}
            near={0.01}
            far={30}
          />
        )}

        <ProceduralStudioEnv quality={quality} />
        <CameraRig exhibit={exhibit} />

        <ExhibitStage exhibit={exhibit} />

        {/* Subtle Studio Engineering Reference Grid & Soft Contact Shadow */}
        <Grid
          position={[0, floorY, 0]}
          args={[8, 8]}
          cellSize={0.05}
          cellThickness={0.45}
          cellColor="#1e293b"
          sectionSize={0.25}
          sectionThickness={0.9}
          sectionColor="#334155"
          fadeDistance={3.6}
          fadeStrength={1.5}
          infiniteGrid
        />

        {(quality === 'high' || quality === 'ultra') && (
          <ContactShadows
            position={[0, floorY + 0.001, 0]}
            opacity={0.55}
            scale={3.2}
            blur={2.2}
            far={1.6}
            resolution={quality === 'ultra' ? 1024 : 512}
            color="#020617"
          />
        )}
      </Canvas>
    </div>
  );
}
