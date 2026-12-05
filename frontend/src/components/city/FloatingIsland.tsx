import React, { useEffect, useMemo, useRef } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  DISTRICT_SPECS,
  PINE_TREES,
  type DistrictSummary,
  type PlaceStage,
  type TerrainTheme,
} from './cityLayout';
import type { QualityLevel } from './ReportDistrict';

interface FloatingIslandProps {
  hasAnalysis: boolean;
  repoName?: string;
  progressPct?: number;
  classification?: 'City' | 'Town';
  districtSummaries?: DistrictSummary[];
  terrain: TerrainTheme;
  quality?: QualityLevel;
  reducedMotion?: boolean;
  isTabVisible?: boolean;
  onSelectDistrict?: (stage: PlaceStage) => void;
}

const CARS = [
  { offset: 0.0, speed: 0.065, laneSign: 1 as const, color: '#ff6b7a' },
  { offset: 0.25, speed: 0.06, laneSign: -1 as const, color: '#fbbf24' },
  { offset: 0.52, speed: 0.072, laneSign: 1 as const, color: '#7DE2DF' },
  { offset: 0.78, speed: 0.064, laneSign: -1 as const, color: '#F9FAFB' },
];

// Rectangular avenue loop around the central plaza (x: ±13.6, z: ±1.4)
const LOOP_X = 13.6;
const LOOP_Z = 1.4;
const LOOP_PERIMETER = (LOOP_X * 2 + LOOP_Z * 2) * 2;

const ROCK_OUTCROPS: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }> = [
  { x: -13.2, y: -1.15, z: 7.2, sx: 2.6, sy: 2.0, sz: 2.2, ry: 0.4 },
  { x: 13.0, y: -1.3, z: -8.2, sx: 2.7, sy: 2.1, sz: 2.3, ry: 1.1 },
  { x: 9.8, y: -1.35, z: 11.4, sx: 2.4, sy: 2.0, sz: 2.1, ry: 2.2 },
  { x: -10.6, y: -1.25, z: -11.4, sx: 2.6, sy: 1.9, sz: 2.3, ry: 0.8 },
  { x: 0.8, y: -2.6, z: -7.2, sx: 3.4, sy: 2.5, sz: 2.9, ry: 1.6 },
  { x: -4.2, y: -2.6, z: 5.4, sx: 3.0, sy: 2.5, sz: 2.6, ry: 2.7 },
  { x: 5.4, y: -2.2, z: 3.5, sx: 2.8, sy: 2.2, sz: 2.5, ry: 0.3 },
];

export const FloatingIsland: React.FC<FloatingIslandProps> = ({
  hasAnalysis,
  repoName = '',
  progressPct = 0,
  classification = 'Town',
  districtSummaries = [],
  terrain,
  quality = 'high',
  reducedMotion = false,
  isTabVisible = true,
  onSelectDistrict,
}) => {
  const trunkMeshRef = useRef<THREE.InstancedMesh>(null);
  const coneLowMeshRef = useRef<THREE.InstancedMesh>(null);
  const coneHighMeshRef = useRef<THREE.InstancedMesh>(null);
  const dashMeshRef = useRef<THREE.InstancedMesh>(null);

  const waveRing1Ref = useRef<THREE.Mesh>(null);
  const waveRing2Ref = useRef<THREE.Mesh>(null);
  const crystalRef = useRef<THREE.Mesh>(null);
  const plazaRef = useRef<THREE.Group>(null);
  const plazaScaleRef = useRef(hasAnalysis ? 1 : 0);

  const carRefs = useRef<Array<THREE.Group | null>>([]);
  const treeDummy = useMemo(() => new THREE.Object3D(), []);

  // Precompute dashes along the East-West boulevard (z = 0) and North/South district feeder avenues
  const dashTransforms = useMemo(() => {
    const list: Array<{ x: number; z: number; rotY: number }> = [];
    for (let x = -14.2; x <= 14.2; x += 1.05) {
      if (Math.abs(x) < 1.6) continue;
      list.push({ x, z: 0, rotY: 0 });
    }
    [-10, 0, 10].forEach((ax) => {
      for (let z = -3.4; z <= -0.8; z += 0.9) {
        list.push({ x: ax, z, rotY: Math.PI / 2 });
      }
    });
    [-7, 7].forEach((ax) => {
      for (let z = 0.8; z <= 3.1; z += 0.9) {
        list.push({ x: ax, z, rotY: Math.PI / 2 });
      }
    });
    return list;
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const greenA = new THREE.Color('#22c55e');
    const greenB = new THREE.Color('#16a34a');
    const greenC = new THREE.Color(terrain.grassTop);

    PINE_TREES.forEach((tree, i) => {
      const s = tree.scale;
      dummy.position.set(tree.x, 0.25 * s, tree.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunkMeshRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tree.x, 0.72 * s, tree.z);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      coneLowMeshRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tree.x, 1.18 * s, tree.z);
      dummy.scale.set(s * 0.78, s * 0.85, s * 0.78);
      dummy.updateMatrix();
      coneHighMeshRef.current?.setMatrixAt(i, dummy.matrix);

      const tint = tree.variant === 0 ? greenA : tree.variant === 1 ? greenB : greenC;
      coneLowMeshRef.current?.setColorAt(i, tint);
      coneHighMeshRef.current?.setColorAt(i, tint);
    });

    if (trunkMeshRef.current) trunkMeshRef.current.instanceMatrix.needsUpdate = true;
    if (coneLowMeshRef.current) {
      coneLowMeshRef.current.instanceMatrix.needsUpdate = true;
      if (coneLowMeshRef.current.instanceColor) coneLowMeshRef.current.instanceColor.needsUpdate = true;
    }
    if (coneHighMeshRef.current) {
      coneHighMeshRef.current.instanceMatrix.needsUpdate = true;
      if (coneHighMeshRef.current.instanceColor) coneHighMeshRef.current.instanceColor.needsUpdate = true;
    }
  }, [terrain.grassTop]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    dashTransforms.forEach((d, idx) => {
      dummy.position.set(d.x, 0.032, d.z);
      dummy.rotation.set(0, d.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dashMeshRef.current?.setMatrixAt(idx, dummy.matrix);
    });
    if (dashMeshRef.current) dashMeshRef.current.instanceMatrix.needsUpdate = true;
  }, [dashTransforms]);

  useFrame(({ clock }, delta) => {
    if (!isTabVisible) return;
    const t = reducedMotion ? 0 : clock.getElapsedTime();

    if (waveRing1Ref.current && !reducedMotion) {
      const s1 = 1 + Math.sin(t * 1.4) * 0.025;
      waveRing1Ref.current.scale.set(s1, 1, s1);
      waveRing1Ref.current.rotation.y = t * 0.06;
    }
    if (waveRing2Ref.current && !reducedMotion && quality === 'high') {
      const s2 = 1 + Math.cos(t * 1.1) * 0.03;
      waveRing2Ref.current.scale.set(s2, 1, s2);
      waveRing2Ref.current.rotation.y = -t * 0.04;
    }

    if (!reducedMotion && quality === 'high' && coneLowMeshRef.current && coneHighMeshRef.current) {
      PINE_TREES.forEach((tree, i) => {
        const s = tree.scale;
        const sway = Math.sin(t * 1.6 + i * 0.9) * 0.045;
        treeDummy.position.set(tree.x, 0.72 * s, tree.z);
        treeDummy.rotation.set(sway * 0.6, i * 0.7, sway);
        treeDummy.scale.set(s, s, s);
        treeDummy.updateMatrix();
        coneLowMeshRef.current?.setMatrixAt(i, treeDummy.matrix);

        treeDummy.position.set(tree.x + sway * 0.5, 1.18 * s, tree.z);
        treeDummy.rotation.set(sway, i * 0.7, sway * 1.2);
        treeDummy.scale.set(s * 0.78, s * 0.85, s * 0.78);
        treeDummy.updateMatrix();
        coneHighMeshRef.current?.setMatrixAt(i, treeDummy.matrix);
      });
      coneLowMeshRef.current.instanceMatrix.needsUpdate = true;
      coneHighMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    const targetScale = hasAnalysis ? 1 : 0;
    plazaScaleRef.current = reducedMotion
      ? targetScale
      : THREE.MathUtils.lerp(plazaScaleRef.current, targetScale, Math.min(1, delta * 5));
    if (plazaRef.current) {
      const s = plazaScaleRef.current;
      plazaRef.current.visible = s > 0.02;
      plazaRef.current.scale.set(s, s, s);
    }
    if (crystalRef.current && hasAnalysis && !reducedMotion) {
      crystalRef.current.rotation.y = t * 0.9;
      crystalRef.current.position.y = 1.45 + Math.sin(t * 2.2) * 0.12;
    }

    const segW = LOOP_X * 2;
    const segH = LOOP_Z * 2;
    CARS.forEach((car, idx) => {
      const group = carRefs.current[idx];
      if (!group) return;
      const progress = (((t * car.speed * car.laneSign + car.offset) % 1) + 1) % 1;
      const d = progress * LOOP_PERIMETER;
      let x = 0;
      let z = 0;
      let rotY = 0;

      if (d < segW) {
        x = -LOOP_X + d;
        z = -LOOP_Z * 0.35 * car.laneSign;
        rotY = car.laneSign > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else if (d < segW + segH) {
        x = LOOP_X;
        z = -LOOP_Z + (d - segW);
        rotY = 0;
      } else if (d < segW * 2 + segH) {
        x = LOOP_X - (d - (segW + segH));
        z = LOOP_Z * 0.35 * car.laneSign;
        rotY = -Math.PI / 2;
      } else {
        x = -LOOP_X;
        z = LOOP_Z - (d - (segW * 2 + segH));
        rotY = Math.PI;
      }

      group.position.set(x, 0.04, z);
      group.rotation.y = rotY;
    });
  });

  const summaryMap = useMemo(() => {
    const map = new Map<PlaceStage, DistrictSummary>();
    districtSummaries.forEach((s) => map.set(s.stage, s));
    return map;
  }, [districtSummaries]);

  return (
    <group>
      {/* Surrounding animated turquoise water (#35ACBE with #7DE2DF highlights) */}
      <group position={[0, -0.82, 0]}>
        <mesh receiveShadow={false}>
          <cylinderGeometry args={[28.5, 27.6, 0.36, 18]} />
          <meshStandardMaterial color={terrain.water} roughness={0.28} metalness={0.08} flatShading />
        </mesh>

        <mesh ref={waveRing1Ref} position={[0, 0.195, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[22.8, 24.1, 28]} />
          <meshBasicMaterial color={terrain.waterHighlight} transparent opacity={0.56} side={THREE.DoubleSide} />
        </mesh>

        {quality === 'high' && (
          <mesh ref={waveRing2Ref} position={[0, 0.19, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[25.2, 26.2, 28]} />
            <meshBasicMaterial color={terrain.waterHighlight} transparent opacity={0.32} side={THREE.DoubleSide} />
          </mesh>
        )}
      </group>

      {/* Grassy floating island platform (34.4 x 30.4, top at y = 0) */}
      <mesh position={[0, -0.22, 0]}>
        <boxGeometry args={[34.4, 0.44, 30.4]} />
        <meshStandardMaterial color={terrain.grassTop} roughness={0.78} flatShading />
      </mesh>
      <mesh position={[0, -0.42, 0]}>
        <boxGeometry args={[34.6, 0.16, 30.6]} />
        <meshStandardMaterial color={terrain.grassRim} roughness={0.82} flatShading />
      </mesh>

      {/* Rocky / brown floating island underside */}
      <mesh position={[0, -1.15, 0]}>
        <cylinderGeometry args={[21.8, 15.2, 1.5, 8]} />
        <meshStandardMaterial color={terrain.rockTop} roughness={0.92} flatShading />
      </mesh>
      <mesh position={[0, -2.6, 0]} rotation={[0, Math.PI / 8, 0]}>
        <cylinderGeometry args={[14.8, 6.2, 1.95, 7]} />
        <meshStandardMaterial color={terrain.rockMid} roughness={0.94} flatShading />
      </mesh>
      <mesh position={[0, -4.0, 0]} rotation={[0, Math.PI / 5, 0]}>
        <coneGeometry args={[5.8, 1.7, 6]} />
        <meshStandardMaterial color={terrain.rockDeep} roughness={0.96} flatShading />
      </mesh>

      {ROCK_OUTCROPS.map((rock, idx) => (
        <mesh
          key={idx}
          position={[rock.x, rock.y, rock.z]}
          rotation={[0.15 * idx, rock.ry, 0.1]}
          scale={[rock.sx, rock.sy, rock.sz]}
        >
          <dodecahedronGeometry args={[0.85, 0]} />
          <meshStandardMaterial
            color={idx % 2 === 0 ? terrain.rockTop : terrain.rockMid}
            roughness={0.95}
            flatShading
          />
        </mesh>
      ))}

      {/* 5 Clear Districts with Borders, Corner Bollards, and Floating Labels */}
      {DISTRICT_SPECS.map((spec) => {
        const [cx, cz] = spec.center;
        const [w, h] = spec.size;
        const summary = summaryMap.get(spec.stage);
        const builtCount = summary?.built ?? 0;
        const missingCount = summary?.notConstructed ?? 0;
        const borderThickness = 0.08;

        return (
          <group key={spec.stage} position={[cx, 0, cz]}>
            {/* Tinted district lawn plate */}
            <mesh position={[0, 0.006, 0]}>
              <boxGeometry args={[w, 0.012, h]} />
              <meshStandardMaterial color="#1f2937" roughness={0.88} transparent opacity={0.14} />
            </mesh>

            {/* District colored border frame */}
            <mesh position={[0, 0.018, -h / 2]}>
              <boxGeometry args={[w + borderThickness, 0.036, borderThickness]} />
              <meshStandardMaterial color={spec.accent} emissive={spec.accent} emissiveIntensity={0.42} roughness={0.5} />
            </mesh>
            <mesh position={[0, 0.018, h / 2]}>
              <boxGeometry args={[w + borderThickness, 0.036, borderThickness]} />
              <meshStandardMaterial color={spec.accent} emissive={spec.accent} emissiveIntensity={0.42} roughness={0.5} />
            </mesh>
            <mesh position={[-w / 2, 0.018, 0]}>
              <boxGeometry args={[borderThickness, 0.036, h + borderThickness]} />
              <meshStandardMaterial color={spec.accent} emissive={spec.accent} emissiveIntensity={0.42} roughness={0.5} />
            </mesh>
            <mesh position={[w / 2, 0.018, 0]}>
              <boxGeometry args={[borderThickness, 0.036, h + borderThickness]} />
              <meshStandardMaterial color={spec.accent} emissive={spec.accent} emissiveIntensity={0.42} roughness={0.5} />
            </mesh>

            {/* 4 Corner Pillars */}
            {[
              [-w / 2, -h / 2],
              [w / 2, -h / 2],
              [-w / 2, h / 2],
              [w / 2, h / 2],
            ].map(([bx, bz], i) => (
              <mesh key={i} position={[bx, 0.14, bz]}>
                <cylinderGeometry args={[0.1, 0.12, 0.26, 6]} />
                <meshStandardMaterial color={spec.accent} emissive={spec.accent} emissiveIntensity={0.25} />
              </mesh>
            ))}

            {/* Floating District Label */}
            <Html
              position={[0, 2.75, spec.stageNumber <= 3 ? -h / 2 - 0.65 : h / 2 + 0.65]}
              center
              distanceFactor={28}
            >
              <button
                type="button"
                onClick={() => onSelectDistrict?.(spec.stage)}
                className="whitespace-nowrap rounded-lg border px-2.5 py-1 text-left font-mono text-[10px] font-bold shadow-lg transition-transform hover:scale-105"
                style={{
                  backgroundColor: 'rgba(26, 29, 46, 0.94)',
                  borderColor: spec.accent,
                  color: '#F9FAFB',
                }}
              >
                <span style={{ color: spec.accent }}>{spec.label}</span>
                <span className="ml-1.5 text-slate-300">
                  {builtCount}/6
                  {missingCount > 0 ? ` · ${missingCount} missing` : ''}
                </span>
              </button>
            </Html>
          </group>
        );
      })}

      {/* Connected Road Network between all 5 Districts */}
      <group>
        {/* Main East-West Boulevard (z = 0) */}
        <mesh position={[0, 0.008, 0]}>
          <boxGeometry args={[31.4, 0.016, 1.56]} />
          <meshStandardMaterial color="#64748b" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.018, 0]}>
          <boxGeometry args={[31.2, 0.018, 1.24]} />
          <meshStandardMaterial color="#24293d" roughness={0.8} />
        </mesh>

        {/* 3 Northern Feeder Avenues (Analysis x=-10, Tasks x=0, Solutions x=+10) */}
        {[-10, 0, 10].map((ax) => (
          <group key={`north-road-${ax}`}>
            <mesh position={[ax, 0.008, -2.1]}>
              <boxGeometry args={[1.45, 0.016, 3.3]} />
              <meshStandardMaterial color="#64748b" roughness={0.85} />
            </mesh>
            <mesh position={[ax, 0.018, -2.1]}>
              <boxGeometry args={[1.15, 0.018, 3.2]} />
              <meshStandardMaterial color="#24293d" roughness={0.8} />
            </mesh>
          </group>
        ))}

        {/* 2 Southern Feeder Avenues (Tests x=-7, Validation x=+7) */}
        {[-7, 7].map((ax) => (
          <group key={`south-road-${ax}`}>
            <mesh position={[ax, 0.008, 1.95]}>
              <boxGeometry args={[1.45, 0.016, 3.0]} />
              <meshStandardMaterial color="#64748b" roughness={0.85} />
            </mesh>
            <mesh position={[ax, 0.018, 1.95]}>
              <boxGeometry args={[1.15, 0.018, 2.9]} />
              <meshStandardMaterial color="#24293d" roughness={0.8} />
            </mesh>
          </group>
        ))}

        <instancedMesh ref={dashMeshRef} args={[undefined, undefined, dashTransforms.length]}>
          <boxGeometry args={[0.42, 0.01, 0.08]} />
          <meshBasicMaterial color="#F9FAFB" />
        </instancedMesh>
      </group>

      {/* Instanced low-poly pine trees */}
      <group>
        <instancedMesh ref={trunkMeshRef} args={[undefined, undefined, PINE_TREES.length]}>
          <cylinderGeometry args={[0.09, 0.13, 0.5, 6]} />
          <meshStandardMaterial color="#6b4c3b" roughness={0.9} flatShading />
        </instancedMesh>
        <instancedMesh ref={coneLowMeshRef} args={[undefined, undefined, PINE_TREES.length]}>
          <coneGeometry args={[0.48, 0.85, 6]} />
          <meshStandardMaterial color="#22c55e" roughness={0.8} flatShading />
        </instancedMesh>
        <instancedMesh ref={coneHighMeshRef} args={[undefined, undefined, PINE_TREES.length]}>
          <coneGeometry args={[0.38, 0.72, 6]} />
          <meshStandardMaterial color="#4ade80" roughness={0.8} flatShading />
        </instancedMesh>
      </group>

      {/* Small colorful low-poly cars */}
      {CARS.map((car, idx) => (
        <group
          key={idx}
          ref={(el) => {
            carRefs.current[idx] = el;
          }}
        >
          <mesh position={[0, 0.11, 0]}>
            <boxGeometry args={[0.28, 0.14, 0.48]} />
            <meshStandardMaterial color={car.color} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.22, -0.02]}>
            <boxGeometry args={[0.22, 0.11, 0.24]} />
            <meshStandardMaterial color="#F9FAFB" roughness={0.35} />
          </mesh>
          {[
            [-0.14, 0.14],
            [0.14, 0.14],
            [-0.14, -0.14],
            [0.14, -0.14],
          ].map(([wx, wz], wi) => (
            <mesh key={wi} position={[wx, 0.05, wz]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.055, 0.055, 0.04, 8]} />
              <meshStandardMaterial color="#1A1D2E" />
            </mesh>
          ))}
        </group>
      ))}

      {/* Central City Signboard & Tech Crystal Plaza */}
      <group position={[0, 0, 0]}>
        <group ref={plazaRef} visible={hasAnalysis}>
          <mesh position={[0, 0.03, 0]}>
            <cylinderGeometry args={[1.25, 1.35, 0.06, 8]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.75} flatShading />
          </mesh>
          <mesh position={[0, 0.065, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.72, 0.96, 8]} />
            <meshStandardMaterial color="#35ACBE" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.32, 0]}>
            <cylinderGeometry args={[0.38, 0.54, 0.52, 6]} />
            <meshStandardMaterial color="#1A1D2E" roughness={0.5} flatShading />
          </mesh>
          <mesh ref={crystalRef} position={[0, 1.45, 0]}>
            <octahedronGeometry args={[0.42, 0]} />
            <meshStandardMaterial
              color="#7DE2DF"
              emissive="#35ACBE"
              emissiveIntensity={0.65}
              roughness={0.2}
              flatShading
            />
          </mesh>
        </group>

        {repoName && (
          <Html position={[0, 2.7, 0]} center distanceFactor={25} style={{ pointerEvents: 'none' }}>
            <div className="whitespace-nowrap rounded-xl border border-[#7DE2DF]/75 bg-[#1A1D2E]/95 px-3 py-1 text-center font-mono text-[11px] font-bold text-[#F9FAFB] shadow-xl">
              <span className="text-[#7DE2DF]">{repoName}</span>
              <span className="ml-2 rounded bg-[#35ACBE]/25 px-1.5 py-0.5 text-[10px] text-[#7DE2DF]">
                {progressPct}%
              </span>
              <span className="ml-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] uppercase text-slate-300">
                {classification}
              </span>
            </div>
          </Html>
        )}
      </group>
    </group>
  );
};
