import { Line } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import type { SectionPlaneState } from '../../store/useMuseumStore';

export function buildActiveClippingPlanes(section: SectionPlaneState): THREE.Plane[] {
  if (!section.enabled) return [];
  const planes: THREE.Plane[] = [];
  if (section.xEnabled) {
    planes.push(new THREE.Plane(new THREE.Vector3(-1, 0, 0), section.xOffset));
  }
  if (section.yEnabled) {
    planes.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), section.yOffset));
  }
  if (section.zEnabled) {
    planes.push(new THREE.Plane(new THREE.Vector3(0, 0, -1), section.zOffset));
  }
  if (section.customEnabled) {
    const yaw = THREE.MathUtils.degToRad(section.customYawDeg);
    const pitch = THREE.MathUtils.degToRad(section.customPitchDeg);
    const normal = new THREE.Vector3(
      -Math.cos(pitch) * Math.sin(yaw),
      -Math.sin(pitch),
      -Math.cos(pitch) * Math.cos(yaw)
    ).normalize();
    planes.push(new THREE.Plane(normal, section.customOffset));
  }
  return planes;
}

/**
 * Enhances a cloned MeshStandardMaterial so that when sliced by Three.js clipping
 * planes, back-facing interior walls render as a bright CAD cross-section surface
 * with diagonal ISO engineering hatch lines (`!gl_FrontFacing`).
 */
export function applyCadSectionShader(mat: THREE.MeshStandardMaterial) {
  mat.customProgramCacheKey = () => 'cad-section-hatch-v1';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCadWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vCadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCadWorldPos;`
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        #ifdef USE_CLIPPING_PLANES
        if (!gl_FrontFacing) {
          float hatchCoord = (vCadWorldPos.x + vCadWorldPos.y + vCadWorldPos.z) * 340.0;
          float hatchLine = smoothstep(0.35, 0.65, abs(sin(hatchCoord)));
          vec3 capBase = vec3(0.76, 0.49, 0.20);
          vec3 capDark = vec3(0.28, 0.19, 0.10);
          gl_FragColor.rgb = mix(capDark, capBase, hatchLine);
        }
        #endif`
      );
  };
}

/**
 * Renders subtle precision CAD wireframe frames indicating active sectioning planes.
 */
export function SectionPlaneFrames({
  section,
  bounds,
}: {
  section: SectionPlaneState;
  bounds: { x: [number, number]; y: [number, number]; z: [number, number] };
}) {
  const span = useMemo(() => {
    const sx = bounds.x[1] - bounds.x[0];
    const sy = bounds.y[1] - bounds.y[0];
    const sz = bounds.z[1] - bounds.z[0];
    return Math.max(sx, sy, sz) * 0.68;
  }, [bounds]);

  const rectPts = useMemo<Array<[number, number, number]>>(
    () => [
      [-span, -span, 0],
      [span, -span, 0],
      [span, span, 0],
      [-span, span, 0],
      [-span, -span, 0],
    ],
    [span]
  );

  if (!section.enabled) return null;

  const cy = 0.5 * (bounds.y[0] + bounds.y[1]);

  return (
    <group>
      {section.xEnabled && (
        <group position={[section.xOffset, cy, 0]} rotation={[0, Math.PI / 2, 0]}>
          <Line points={rectPts} color="#e59934" lineWidth={1.2} transparent opacity={0.55} />
        </group>
      )}
      {section.yEnabled && (
        <group position={[0, section.yOffset, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <Line points={rectPts} color="#3b9eff" lineWidth={1.2} transparent opacity={0.55} />
        </group>
      )}
      {section.zEnabled && (
        <group position={[0, cy, section.zOffset]}>
          <Line points={rectPts} color="#22c55e" lineWidth={1.2} transparent opacity={0.55} />
        </group>
      )}
      {section.customEnabled && (
        <group
          position={[0, cy, 0]}
          rotation={[
            THREE.MathUtils.degToRad(section.customPitchDeg),
            THREE.MathUtils.degToRad(section.customYawDeg),
            0,
          ]}
        >
          <group position={[0, 0, section.customOffset]}>
            <Line points={rectPts} color="#f59e0b" lineWidth={1.2} transparent opacity={0.6} />
          </group>
        </group>
      )}
    </group>
  );
}
