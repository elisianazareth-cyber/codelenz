import React, { useEffect, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CityPlace } from './cityLayout';

interface PlaceMeshProps {
  place: CityPlace;
  revealed: boolean;
  skipAnimation: boolean;
  isInspecting: boolean;
  isSelected: boolean;
  reducedMotion: boolean;
  isTabVisible: boolean;
  onSelect: (place: CityPlace) => void;
}

const DUST_OFFSETS: Array<[number, number, number]> = [
  [-0.5, 0.12, -0.5],
  [0.5, 0.14, -0.4],
  [-0.4, 0.15, 0.5],
  [0.48, 0.12, 0.48],
  [0.0, 0.18, -0.6],
  [0.0, 0.16, 0.6],
];

const DASHED_EDGE_OFFSETS: Array<{ pos: [number, number, number]; args: [number, number, number] }> = [
  // North dashes
  { pos: [-0.52, 0.036, -0.78], args: [0.34, 0.02, 0.05] },
  { pos: [0.0, 0.036, -0.78], args: [0.34, 0.02, 0.05] },
  { pos: [0.52, 0.036, -0.78], args: [0.34, 0.02, 0.05] },
  // South dashes
  { pos: [-0.52, 0.036, 0.78], args: [0.34, 0.02, 0.05] },
  { pos: [0.0, 0.036, 0.78], args: [0.34, 0.02, 0.05] },
  { pos: [0.52, 0.036, 0.78], args: [0.34, 0.02, 0.05] },
  // West dashes
  { pos: [-0.78, 0.036, -0.52], args: [0.05, 0.02, 0.34] },
  { pos: [-0.78, 0.036, 0.0], args: [0.05, 0.02, 0.34] },
  { pos: [-0.78, 0.036, 0.52], args: [0.05, 0.02, 0.34] },
  // East dashes
  { pos: [0.78, 0.036, -0.52], args: [0.05, 0.02, 0.34] },
  { pos: [0.78, 0.036, 0.0], args: [0.05, 0.02, 0.34] },
  { pos: [0.78, 0.036, 0.52], args: [0.05, 0.02, 0.34] },
];

function placeMeaning(place: CityPlace): string {
  const payload = place.payload;
  switch (payload.kind) {
    case 'analysis-languages': return `${payload.languageName ?? 'Detected languages'} show which programming languages the repository uses.`;
    case 'analysis-frameworks': return 'Frameworks and tools detected in the repository.';
    case 'analysis-dependencies': return 'Third-party packages the repository depends on.';
    case 'analysis-structure': return 'A summary of the repository folders and file organization.';
    case 'analysis-quality': return 'Repository health checks and codebase size signals.';
    case 'analysis-purpose': return 'A summary of what the repository is built to do.';
    case 'task': return `A coding task generated from the repository: ${payload.task.problem_statement}`;
    case 'solution': return `Generated implementation for ${payload.task?.title ?? `task ${payload.solution.task_id}`}.`;
    case 'test': return `A ${payload.testSuite.framework} test suite that checks ${payload.task?.title ?? `task ${payload.testSuite.task_id}`} against its requirements.`;
    case 'validation': return `Sandbox validation for ${payload.task?.title ?? `task ${payload.result.task_id}`}: ${payload.result.tests_passed} of ${payload.result.tests_total} tests passed.`;
    case 'not-constructed': return `${payload.reason}${payload.detail ? ` ${payload.detail}` : ''}`;
  }
}

function placeStatusLabel(place: CityPlace): string {
  if (place.status === 'constructing') return 'Under construction';
  if (place.status === 'not-constructed') return 'Not constructed';
  if (place.status === 'demolishing') return 'Removed from this run';
  if (place.status === 'passed') return 'Validation passed';
  if (place.status === 'failed') return 'Validation failed';
  return 'Built';
}

export const PlaceMesh: React.FC<PlaceMeshProps> = ({
  place,
  revealed,
  skipAnimation,
  isInspecting,
  isSelected,
  reducedMotion,
  isTabVisible,
  onSelect,
}) => {
  const { plot, placeKind, palette, status, badgeText } = place;
  const [hovered, setHovered] = useState(false);

  const animRef = useRef<THREE.Group>(null);
  const scaffoldRef = useRef<THREE.Mesh>(null);
  const persistentScaffoldRef = useRef<THREE.Mesh>(null);
  const dustRefs = useRef<Array<THREE.Mesh | null>>([]);
  const beaconRef = useRef<THREE.Mesh>(null);
  const flagRef = useRef<THREE.Mesh>(null);
  const warnRef = useRef<THREE.Mesh>(null);
  const spinRef = useRef<THREE.Mesh>(null);

  const animStartRef = useRef<number | null>(null);
  const demolitionStartRef = useRef<number | null>(null);
  const completedRef = useRef(skipAnimation || reducedMotion);

  const isNotConstructed = status === 'not-constructed';
  const isConstructing = status === 'constructing';
  const isDemolishing = status === 'demolishing';
  const isPassed = status === 'passed';
  const isFailed = status === 'failed';

  useEffect(() => {
    if (isDemolishing) {
      completedRef.current = false;
      demolitionStartRef.current = null;
      return;
    }
    if (!revealed) {
      completedRef.current = false;
      animStartRef.current = null;
      return;
    }
    if (skipAnimation || reducedMotion || isNotConstructed) {
      completedRef.current = true;
      if (animRef.current) {
        animRef.current.scale.set(1, 1, 1);
        animRef.current.position.y = 0;
      }
      if (scaffoldRef.current) scaffoldRef.current.visible = false;
      dustRefs.current.forEach((m) => {
        if (m) m.visible = false;
      });
    } else {
      completedRef.current = false;
      animStartRef.current = null;
    }
  }, [revealed, skipAnimation, reducedMotion, isNotConstructed, isDemolishing]);

  useEffect(() => {
    if (!hovered) return;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered]);

  const heightApprox = isNotConstructed
    ? 0.9
    : placeKind === 'tower' || placeKind === 'lighthouse'
    ? 2.65
    : placeKind === 'office' || placeKind === 'observatory' || placeKind === 'monument' || placeKind === 'inspection-hall'
    ? 2.1
    : placeKind === 'park' || placeKind === 'garden'
    ? 1.1
    : 1.55;

  useFrame(({ clock }) => {
    if (!revealed || !isTabVisible) return;
    const now = clock.getElapsedTime();

    if (isDemolishing) {
      if (demolitionStartRef.current === null) demolitionStartRef.current = now;
      const fade = reducedMotion ? 1 : Math.min(1, (now - demolitionStartRef.current) / 2.1);
      if (animRef.current) {
        animRef.current.scale.setScalar(1 - fade);
        animRef.current.position.y = -fade * 0.28;
      }
      return;
    }

    if (beaconRef.current && isSelected) {
      beaconRef.current.rotation.y = reducedMotion ? 0 : now * 1.8;
      beaconRef.current.position.y = reducedMotion
        ? heightApprox + 0.65
        : heightApprox + 0.65 + Math.sin(now * 3.2) * 0.1;
    }

    if (flagRef.current && isPassed && !reducedMotion) {
      flagRef.current.rotation.y = Math.sin(now * 4.2) * 0.25;
    }

    if (warnRef.current && isFailed && !reducedMotion) {
      const pulse = 0.85 + Math.sin(now * 5.5) * 0.24;
      warnRef.current.scale.setScalar(pulse);
    }

    if (spinRef.current && !reducedMotion && !isNotConstructed) {
      spinRef.current.rotation.y = now * 1.4;
    }

    if (completedRef.current) {
      if (animRef.current) {
        const lift = hovered || isSelected ? 0.06 : 0;
        animRef.current.position.y = THREE.MathUtils.lerp(
          animRef.current.position.y,
          lift,
          0.18
        );
      }
      return;
    }

    if (animStartRef.current === null) animStartRef.current = now;
    const t = Math.min(1, (now - animStartRef.current) / 0.65);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const easeOutBack = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);

    if (animRef.current) {
      animRef.current.scale.set(
        0.6 + 0.4 * Math.min(1, t * 1.2),
        Math.max(0.05, easeOutBack),
        0.6 + 0.4 * Math.min(1, t * 1.2)
      );
    }
    if (scaffoldRef.current) {
      scaffoldRef.current.visible = t < 0.88;
    }
    dustRefs.current.forEach((dust, idx) => {
      if (!dust) return;
      if (t >= 0.92) {
        dust.visible = false;
        return;
      }
      dust.visible = true;
      const [ox, oy, oz] = DUST_OFFSETS[idx];
      const s = Math.sin(t * Math.PI) * 0.2;
      dust.position.set(ox * (1 + t), oy + t * 0.35, oz * (1 + t));
      dust.scale.setScalar(Math.max(0.01, s));
    });

    if (t >= 1) {
      completedRef.current = true;
      if (animRef.current) animRef.current.scale.set(1, 1, 1);
      if (scaffoldRef.current) scaffoldRef.current.visible = false;
      dustRefs.current.forEach((m) => {
        if (m) m.visible = false;
      });
    }
  });

  if (!revealed) return null;

  const padColor = isSelected
    ? '#7DE2DF'
    : isNotConstructed
    ? '#475569'
    : isFailed
    ? '#ff6b7a'
    : isPassed
    ? '#4ade80'
    : hovered
    ? '#e2e8f0'
    : '#94a3b8';

  const renderNotConstructedFoundation = () => (
    <group>
      {/* Faded grey concrete slab */}
      <mesh position={[0, 0.03, 0]}>
        <boxGeometry args={[1.4, 0.04, 1.4]} />
        <meshStandardMaterial color="#334155" roughness={0.95} transparent opacity={0.82} />
      </mesh>
      {/* Construction barricade / sign */}
      <mesh position={[-0.25, 0.2, 0.12]}>
        <boxGeometry args={[0.06, 0.34, 0.06]} />
        <meshStandardMaterial color="#94a3b8" />
      </mesh>
      <mesh position={[0.25, 0.2, 0.12]}>
        <boxGeometry args={[0.06, 0.34, 0.06]} />
        <meshStandardMaterial color="#94a3b8" />
      </mesh>
      <mesh position={[0, 0.32, 0.12]}>
        <boxGeometry args={[0.72, 0.18, 0.08]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.32, 0.165]}>
        <boxGeometry args={[0.54, 0.1, 0.025]} />
        <meshStandardMaterial color="#1A1D2E" />
      </mesh>
      {[-0.19, -0.07, 0.07, 0.19].map((x) => <mesh key={x} position={[x, 0.32, 0.185]} rotation={[0, 0, -0.65]}>
        <boxGeometry args={[0.055, 0.14, 0.018]} />
        <meshStandardMaterial color="#fbbf24" />
      </mesh>)}
    </group>
  );

  const renderArchitecture = () => {
    if (isDemolishing) return <group><mesh position={[-0.28, 0.12, 0.14]} rotation={[0.2, 0.4, -0.25]}><boxGeometry args={[0.62, 0.22, 0.48]}/><meshStandardMaterial color="#64748b" roughness={0.95}/></mesh><mesh position={[0.26, 0.1, -0.18]} rotation={[-0.3, 0.9, 0.15]}><boxGeometry args={[0.54, 0.18, 0.36]}/><meshStandardMaterial color="#475569" roughness={0.95}/></mesh><mesh position={[0.05, 0.08, 0.3]} rotation={[0.1, 0.1, 0.2]}><boxGeometry args={[0.42, 0.14, 0.3]}/><meshStandardMaterial color="#94a3b8" roughness={0.95}/></mesh></group>;
    if (isNotConstructed) return renderNotConstructedFoundation();
    if (place.payload.kind === 'solution') {
      const stripe = palette.roof;
      return <group><mesh position={[0, 0.58, 0]}><boxGeometry args={[1.18, 1.08, 1.1]}/><meshStandardMaterial color="#F9FAFB" roughness={0.55}/></mesh><mesh position={[0, 1.18, 0]} rotation={[0, Math.PI / 4, 0]}><coneGeometry args={[0.86, 0.34, 4]}/><meshStandardMaterial color="#F9FAFB" roughness={0.6} flatShading/></mesh>{[-0.38, 0, 0.38].map((x) => <mesh key={x} position={[x, 0.58, 0.56]}><boxGeometry args={[0.12, 0.94, 0.04]}/><meshStandardMaterial color={stripe} emissive={stripe} emissiveIntensity={0.12}/></mesh>)}</group>;
    }

    const bodyColor = isFailed ? '#475569' : palette.primary;
    switch (placeKind) {
      case 'park':
      case 'garden':
        return (
          <group>
            <mesh position={[0, 0.05, 0]}>
              <boxGeometry args={[1.45, 0.08, 1.45]} />
              <meshStandardMaterial color="#86efac" roughness={0.85} />
            </mesh>
            <mesh position={[0, 0.14, 0]}>
              <cylinderGeometry args={[0.38, 0.44, 0.12, 8]} />
              <meshStandardMaterial color="#e2e8f0" />
            </mesh>
            <mesh position={[0, 0.22, 0]}>
              <cylinderGeometry args={[0.26, 0.26, 0.06, 8]} />
              <meshStandardMaterial color="#35ACBE" emissive="#35ACBE" emissiveIntensity={0.25} />
            </mesh>
            {[
              [-0.45, -0.45],
              [0.45, -0.45],
              [-0.45, 0.45],
              [0.45, 0.45],
            ].map(([tx, tz], i) => (
              <mesh key={i} position={[tx, 0.34, tz]}>
                <coneGeometry args={[0.22, 0.52, 6]} />
                <meshStandardMaterial color={i % 2 === 0 ? '#22c55e' : '#4ade80'} flatShading />
              </mesh>
            ))}
          </group>
        );

      case 'observatory':
        return (
          <group>
            <mesh position={[0, 0.62, 0]}>
              <cylinderGeometry args={[0.56, 0.64, 1.18, 10]} />
              <meshStandardMaterial color={bodyColor} roughness={0.6} flatShading />
            </mesh>
            <mesh ref={spinRef} position={[0, 1.32, 0]}>
              <sphereGeometry args={[0.56, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshStandardMaterial color={palette.roof} roughness={0.45} flatShading />
            </mesh>
            <mesh position={[0.25, 1.56, 0.32]} rotation={[0.7, 0.4, 0]}>
              <cylinderGeometry args={[0.08, 0.1, 0.55, 8]} />
              <meshStandardMaterial color="#7DE2DF" />
            </mesh>
          </group>
        );

      case 'lighthouse':
        return (
          <group>
            <mesh position={[0, 0.55, 0]}>
              <cylinderGeometry args={[0.38, 0.52, 1.05, 8]} />
              <meshStandardMaterial color="#F9FAFB" flatShading />
            </mesh>
            <mesh position={[0, 1.38, 0]}>
              <cylinderGeometry args={[0.3, 0.38, 0.65, 8]} />
              <meshStandardMaterial color={palette.roof} flatShading />
            </mesh>
            <mesh ref={spinRef} position={[0, 1.85, 0]}>
              <cylinderGeometry args={[0.26, 0.26, 0.32, 8]} />
              <meshStandardMaterial color="#fbbf24" emissive="#fbbf24" emissiveIntensity={0.8} />
            </mesh>
            <mesh position={[0, 2.15, 0]}>
              <coneGeometry args={[0.34, 0.32, 8]} />
              <meshStandardMaterial color="#1A1D2E" flatShading />
            </mesh>
          </group>
        );

      case 'harbour':
        return (
          <group>
            <mesh position={[0, 0.08, 0]}>
              <boxGeometry args={[1.45, 0.12, 1.35]} />
              <meshStandardMaterial color="#926239" roughness={0.85} />
            </mesh>
            <mesh position={[-0.25, 0.42, -0.18]}>
              <boxGeometry args={[0.75, 0.56, 0.72]} />
              <meshStandardMaterial color={bodyColor} />
            </mesh>
            <mesh position={[0.38, 0.28, 0.22]}>
              <boxGeometry args={[0.38, 0.32, 0.42]} />
              <meshStandardMaterial color={palette.roof} />
            </mesh>
            <mesh position={[0.36, 0.58, 0.22]}>
              <boxGeometry args={[0.32, 0.26, 0.34]} />
              <meshStandardMaterial color="#fbbf24" />
            </mesh>
            <mesh position={[0.35, 0.75, -0.35]}>
              <cylinderGeometry args={[0.04, 0.05, 1.25, 6]} />
              <meshStandardMaterial color="#35ACBE" />
            </mesh>
          </group>
        );

      case 'stadium':
        return (
          <group>
            <mesh position={[0, 0.3, 0]}>
              <cylinderGeometry args={[0.72, 0.76, 0.56, 10]} />
              <meshStandardMaterial color={bodyColor} flatShading />
            </mesh>
            <mesh position={[0, 0.59, 0]}>
              <cylinderGeometry args={[0.56, 0.56, 0.05, 10]} />
              <meshStandardMaterial color="#4ade80" />
            </mesh>
            <mesh position={[0, 0.6, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.56, 0.74, 10]} />
              <meshStandardMaterial color={palette.roof} side={THREE.DoubleSide} />
            </mesh>
          </group>
        );

      case 'market':
        return (
          <group>
            <mesh position={[0, 0.34, 0]}>
              <boxGeometry args={[1.18, 0.64, 0.96]} />
              <meshStandardMaterial color={bodyColor} />
            </mesh>
            <mesh position={[0, 0.76, 0]} rotation={[0, Math.PI / 4, 0]}>
              <coneGeometry args={[0.88, 0.36, 4]} />
              <meshStandardMaterial color={palette.roof} flatShading />
            </mesh>
            <mesh position={[0, 0.42, 0.56]} rotation={[0.25, 0, 0]}>
              <boxGeometry args={[1.05, 0.08, 0.32]} />
              <meshStandardMaterial color="#fbbf24" />
            </mesh>
          </group>
        );

      case 'museum':
      case 'library':
        return (
          <group>
            <mesh position={[0, 0.1, 0]}>
              <boxGeometry args={[1.32, 0.16, 1.15]} />
              <meshStandardMaterial color="#e2e8f0" />
            </mesh>
            <mesh position={[0, 0.56, -0.05]}>
              <boxGeometry args={[1.14, 0.78, 0.88]} />
              <meshStandardMaterial color={bodyColor} />
            </mesh>
            {[-0.4, -0.14, 0.14, 0.4].map((px, i) => (
              <mesh key={i} position={[px, 0.54, 0.45]}>
                <cylinderGeometry args={[0.045, 0.05, 0.74, 6]} />
                <meshStandardMaterial color="#F9FAFB" />
              </mesh>
            ))}
            <mesh position={[0, 1.12, 0]} rotation={[0, Math.PI / 4, 0]}>
              <coneGeometry args={[0.86, 0.42, 4]} />
              <meshStandardMaterial color={palette.roof} flatShading />
            </mesh>
          </group>
        );

      case 'monument':
        return (
          <group>
            <mesh position={[0, 0.16, 0]}>
              <cylinderGeometry args={[0.62, 0.74, 0.28, 6]} />
              <meshStandardMaterial color="#cbd5e1" flatShading />
            </mesh>
            <mesh position={[0, 0.92, 0]}>
              <cylinderGeometry args={[0.18, 0.34, 1.25, 4]} />
              <meshStandardMaterial color={palette.roof} flatShading />
            </mesh>
            <mesh ref={spinRef} position={[0, 1.85, 0]}>
              <octahedronGeometry args={[0.26, 0]} />
              <meshStandardMaterial color="#7DE2DF" emissive="#35ACBE" emissiveIntensity={0.6} flatShading />
            </mesh>
          </group>
        );

      case 'school':
      case 'lab':
        return (
          <group>
            <mesh position={[0, 0.4, 0]}>
              <boxGeometry args={[1.16, 0.76, 0.96]} />
              <meshStandardMaterial color="#F9FAFB" />
            </mesh>
            <mesh position={[0, 0.98, 0]} rotation={[0, Math.PI / 4, 0]}>
              <coneGeometry args={[0.86, 0.44, 4]} />
              <meshStandardMaterial color="#35ACBE" flatShading />
            </mesh>
            <mesh ref={spinRef} position={[0, 1.3, 0]}>
              <octahedronGeometry args={[0.2, 0]} />
              <meshStandardMaterial color="#7DE2DF" emissive="#35ACBE" emissiveIntensity={0.65} flatShading />
            </mesh>
          </group>
        );

      case 'inspection-hall':
        return (
          <group>
            <mesh position={[0, 0.48, 0]}><boxGeometry args={[1.28, 0.92, 1.08]} /><meshStandardMaterial color={bodyColor} roughness={0.55} /></mesh>
            {[-0.46, 0, 0.46].map((x) => <mesh key={x} position={[x, 0.48, 0.56]}><boxGeometry args={[0.11, 0.9, 0.07]} /><meshStandardMaterial color={palette.trim} /></mesh>)}
            <mesh position={[0, 1.05, 0]}><boxGeometry args={[1.42, 0.16, 1.2]} /><meshStandardMaterial color={palette.roof} /></mesh>
            <mesh ref={flagRef} position={[0.42, 1.55, 0]}><boxGeometry args={[0.045, 0.9, 0.045]} /><meshStandardMaterial color={palette.trim} /></mesh>
            <mesh position={[0.58, 1.78, 0]}><boxGeometry args={[0.38, 0.24, 0.035]} /><meshStandardMaterial color={isFailed ? '#ff6b7a' : '#4ade80'} /></mesh>
          </group>
        );

      case 'office':
      case 'workshop':
      case 'tower': {
        const floors = placeKind === 'tower' ? 4 : placeKind === 'office' ? 3 : 2;
        const h = 0.45 + floors * 0.46;
        return (
          <group>
            <mesh position={[0, h / 2 + 0.03, 0]}>
              <boxGeometry args={[1.16, h, 1.1]} />
              <meshStandardMaterial color={bodyColor} roughness={0.45} />
            </mesh>
            <mesh position={[0, h + 0.08, 0]}>
              <boxGeometry args={[1.22, 0.12, 1.16]} />
              <meshStandardMaterial color={isPassed ? '#4ade80' : palette.roof} />
            </mesh>
            {Array.from({ length: floors }, (_, f) => (
              <mesh key={f} position={[0, 0.5 + f * 0.42, 0.56]}>
                <boxGeometry args={[0.86, 0.2, 0.04]} />
                <meshStandardMaterial
                  color={isFailed ? '#fecdd3' : '#7DE2DF'}
                  emissive={isFailed ? '#ff6b7a' : '#35ACBE'}
                  emissiveIntensity={0.45}
                />
              </mesh>
            ))}
            <mesh position={[0.25, h + 0.28, 0]}>
              <cylinderGeometry args={[0.03, 0.04, 0.34, 6]} />
              <meshStandardMaterial color="#7DE2DF" emissive="#35ACBE" emissiveIntensity={0.45} />
            </mesh>
          </group>
        );
      }

      case 'house':
      default:
        return (
          <group>
            <mesh position={[0, 0.4, 0]}>
              <boxGeometry args={[1.04, 0.76, 0.98]} />
              <meshStandardMaterial color={bodyColor} roughness={0.75} />
            </mesh>
            <mesh position={[0, 1.02, 0]} rotation={[0, Math.PI / 4, 0]}>
              <coneGeometry args={[0.84, 0.52, 4]} />
              <meshStandardMaterial color={palette.roof} flatShading />
            </mesh>
            <mesh position={[0, 0.22, 0.5]}>
              <boxGeometry args={[0.24, 0.4, 0.04]} />
              <meshStandardMaterial color={palette.accent} />
            </mesh>
            {[-0.28, 0.28].map((wx, i) => (
              <mesh key={i} position={[wx, 0.46, 0.5]}>
                <boxGeometry args={[0.18, 0.18, 0.04]} />
                <meshStandardMaterial color="#fef08a" emissive="#fbbf24" emissiveIntensity={0.35} />
              </mesh>
            ))}
          </group>
        );
    }
  };

  return (
    <group position={[plot.x, 0, plot.z]} rotation={[0, plot.rotationY, 0]}>
      {/* Ground plot pad */}
      <mesh position={[0, 0.015, 0]}>
        <boxGeometry args={[1.65, 0.03, 1.65]} />
        <meshStandardMaterial
          color={padColor}
          roughness={0.85}
          transparent={isNotConstructed}
          opacity={isNotConstructed ? 0.55 : 1}
        />
      </mesh>

      {/* Dashed perimeter outline for Not Constructed plots */}
      {isNotConstructed &&
        DASHED_EDGE_OFFSETS.map((dash, idx) => (
          <mesh key={idx} position={dash.pos}>
            <boxGeometry args={dash.args} />
            <meshStandardMaterial color="#94a3b8" roughness={0.8} />
          </mesh>
        ))}

      {/* Passed green glow ring */}
      {isPassed && (
        <mesh position={[0, 0.038, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.88, 1.04, 16]} />
          <meshBasicMaterial color="#4ade80" transparent opacity={0.8} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Active Stage 5 inspection ring */}
      {isInspecting && !isNotConstructed && (
        <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.92, 1.12, 8]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.9} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Construction scaffold wireframe during build queue */}
      {!isNotConstructed && (
        <mesh
          ref={scaffoldRef}
          position={[0, heightApprox / 2, 0]}
          visible={!skipAnimation && !reducedMotion}
        >
          <boxGeometry args={[1.45, heightApprox, 1.45]} />
          <meshBasicMaterial color="#fbbf24" wireframe transparent opacity={0.78} />
        </mesh>
      )}

      {isConstructing && <mesh ref={persistentScaffoldRef} position={[0, heightApprox / 2, 0]}><boxGeometry args={[1.5, heightApprox + 0.15, 1.5]}/><meshBasicMaterial color="#fbbf24" wireframe transparent opacity={0.72}/></mesh>}

      {/* Needs-repair scaffold if validation failed (building exists, validation failed) */}
      {isFailed && (
        <mesh position={[0, heightApprox / 2, 0]}>
          <boxGeometry args={[1.5, heightApprox + 0.08, 1.5]} />
          <meshBasicMaterial color="#ff6b7a" wireframe transparent opacity={0.85} />
        </mesh>
      )}

      {/* Dust puffs */}
      {!isNotConstructed &&
        DUST_OFFSETS.map((pos, idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              dustRefs.current[idx] = el;
            }}
            position={pos}
            visible={false}
          >
            <dodecahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color="#F9FAFB" flatShading />
          </mesh>
        ))}

      {/* Clickable place or foundation */}
      <group
        ref={animRef}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(place);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);
        }}
      >
        <group scale={[place.footprintScale ?? 1, place.heightScale ?? 1, place.footprintScale ?? 1]}>{renderArchitecture()}</group>
      </group>

      {isConstructing && <Html position={[0, heightApprox + 0.75, 0]} center distanceFactor={18} style={{ pointerEvents: 'none' }}><div className="whitespace-nowrap rounded border border-[#fbbf24] bg-[#1A1D2E]/95 px-2 py-0.5 font-mono text-[9px] font-bold text-[#fbbf24]">Under construction</div></Html>}

      {hovered && <Html position={[0, heightApprox + 1.2, 0]} center distanceFactor={18} style={{ pointerEvents: 'none' }}>
        <div className="w-56 rounded-lg border border-[#7DE2DF]/50 bg-[#1A1D2E]/95 px-3 py-2 text-left shadow-xl backdrop-blur-md">
          <div className="font-mono text-[11px] font-bold text-[#F9FAFB]">{place.title}</div>
          <div className="mt-0.5 text-[10px] text-[#7DE2DF]">{placeStatusLabel(place)} · {place.subtitle}</div>
          <p className="mt-1 whitespace-normal text-[10px] leading-relaxed text-slate-200">{placeMeaning(place)}</p>
        </div>
      </Html>}

      {/* Not-Constructed warning pill */}
      {isNotConstructed && (
        <Html position={[0, 0.92, 0]} center distanceFactor={20} style={{ pointerEvents: 'none' }}>
          <div className="flex items-center gap-1 whitespace-nowrap rounded-full border border-[#fbbf24] bg-[#1A1D2E]/95 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#fbbf24] shadow-md">
            <span>!</span>
            <span>Not built</span>
          </div>
        </Html>
      )}

      {/* Passed Flag */}
      {isPassed && (
        <group position={[0.4, heightApprox - 0.15, 0]}>
          <mesh position={[0, 0.28, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 0.56, 6]} />
            <meshStandardMaterial color="#F9FAFB" />
          </mesh>
          <mesh ref={flagRef} position={[0.18, 0.45, 0]}>
            <boxGeometry args={[0.34, 0.2, 0.03]} />
            <meshStandardMaterial color="#4ade80" emissive="#4ade80" emissiveIntensity={0.45} />
          </mesh>
        </group>
      )}

      {/* Validation Failed Warning Beacon */}
      {isFailed && (
        <mesh ref={warnRef} position={[0, heightApprox + 0.15, 0]}>
          <octahedronGeometry args={[0.22, 0]} />
          <meshStandardMaterial color="#ff6b7a" emissive="#ff6b7a" emissiveIntensity={0.95} flatShading />
        </mesh>
      )}

      {/* Validation score pill over Stage 5 places */}
      {badgeText && !isNotConstructed && (
        <Html position={[0, heightApprox + 0.45, 0]} center distanceFactor={18} style={{ pointerEvents: 'none' }}>
          <div
            className="whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold shadow-lg"
            style={{
              backgroundColor: '#1A1D2E',
              borderColor: isPassed ? '#4ade80' : '#ff6b7a',
              color: isPassed ? '#4ade80' : '#ff6b7a',
            }}
          >
            {badgeText}
          </div>
        </Html>
      )}

      {isSelected && (
        <mesh ref={beaconRef} position={[0, heightApprox + 0.65, 0]}>
          <octahedronGeometry args={[0.24, 0]} />
          <meshStandardMaterial color="#7DE2DF" emissive="#7DE2DF" emissiveIntensity={0.85} flatShading />
        </mesh>
      )}
    </group>
  );
};
