import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import type { QualityTier } from '../../types/museum';

/**
 * Generates a zero-network, museum-grade HDRI studio reflection environment
 * (overhead key softbox, warm industrial amber rim panel, cool engineering fill
 * strip, and dark graphite studio floor) using Three.js PMREMGenerator.
 */
export function ProceduralStudioEnv({ quality }: { quality: QualityTier }) {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0b0e13);

    const makeLightPanel = (
      w: number,
      h: number,
      colorHex: number,
      intensity: number,
      pos: [number, number, number],
      lookAt: [number, number, number]
    ) => {
      const geo = new THREE.PlaneGeometry(w, h);
      const color = new THREE.Color(colorHex).multiplyScalar(intensity);
      const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(...pos);
      mesh.lookAt(...lookAt);
      envScene.add(mesh);
      return { geo, mat };
    };

    const resources = [
      // Overhead main photography softbox
      makeLightPanel(10, 6, 0xf4f7fb, 3.6, [0, 8, 2], [0, 0, 0]),
      // Left-front cool brushed-metal specular strip
      makeLightPanel(5, 8, 0xd0e4ff, 2.2, [-7, 3, 6], [0, 0, 0]),
      // Right-back warm precision rim highlight
      makeLightPanel(5, 7, 0xffd29d, 2.0, [7, 4, -5], [0, 0, 0]),
      // Subtle front horizon reflection band for gears & shafts
      makeLightPanel(12, 2.2, 0xcbd5e1, 1.35, [0, 1.2, 9], [0, 0, 0]),
      // Ground bounce ring
      makeLightPanel(14, 14, 0x1a202c, 0.55, [0, -6, 0], [0, 0, 0]),
    ];

    const renderTarget = pmrem.fromScene(envScene, 0.035);
    const prevEnv = scene.environment;
    scene.environment = renderTarget.texture;
    scene.environmentIntensity =
      quality === 'low' ? 0.75 : quality === 'medium' ? 0.95 : 1.15;

    return () => {
      scene.environment = prevEnv;
      renderTarget.dispose();
      pmrem.dispose();
      for (const r of resources) {
        r.geo.dispose();
        r.mat.dispose();
      }
    };
  }, [gl, scene, quality]);

  const shadowMapSize =
    quality === 'ultra' ? 4096 : quality === 'high' ? 2048 : 1024;
  const castShadows = quality !== 'low';

  return (
    <>
      <ambientLight intensity={0.28} color="#cbd5e1" />
      <hemisphereLight
        args={['#dbeafe', '#111827', 0.42]}
        position={[0, 5, 0]}
      />
      <directionalLight
        position={[2.8, 4.2, 3.2]}
        intensity={1.75}
        color="#f8fafc"
        castShadow={castShadows}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-bias={-0.00025}
        shadow-camera-near={0.1}
        shadow-camera-far={16}
        shadow-camera-left={-2.2}
        shadow-camera-right={2.2}
        shadow-camera-top={2.2}
        shadow-camera-bottom={-2.2}
      />
      <directionalLight
        position={[-3.2, 2.0, -2.6]}
        intensity={0.72}
        color="#93c5fd"
      />
      <directionalLight
        position={[1.5, -2.2, 2.5]}
        intensity={0.32}
        color="#f59e0b"
      />
    </>
  );
}

/**
 * Generates a subtle procedural CNC-machined brushed-metal bump DataTexture
 * so metallic surfaces display authentic micro-machining grain at close zoom.
 */
export function createMachinedGrainTexture(): THREE.DataTexture {
  const width = 256;
  const height = 256;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    // Coherent lathe/brushed streak along U with subtle harmonic variation
    const rowWave = Math.sin(y * 0.85) * 18 + Math.sin(y * 3.1) * 12;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const noise = (hash - Math.floor(hash) - 0.5) * 22;
      const val = Math.max(0, Math.min(255, Math.round(128 + rowWave + noise)));
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.needsUpdate = true;
  return tex;
}
