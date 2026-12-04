import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Report } from '../../types/api';
import { ISLAND_CENTERS } from './cityLayout';

export type QualityLevel = 'high' | 'low';

interface ReportDistrictProps {
  report: Report;
  quality: QualityLevel;
  reducedMotion: boolean;
  isTabVisible: boolean;
  isReportSelected: boolean;
  onSelectReport: () => void;
  onSelectIsland: (island: 'report' | 'park') => void;
}

const DROPLET_COUNT = 16;
const CONFETTI_COUNT = 36;

export const ReportDistrict: React.FC<ReportDistrictProps> = ({
  report,
  quality,
  reducedMotion,
  isTabVisible,
  isReportSelected,
  onSelectReport,
  onSelectIsland,
}) => {
  const [hoveredHall, setHoveredHall] = useState(false);

  const dropletRef = useRef<THREE.InstancedMesh>(null);
  const confettiRef = useRef<THREE.InstancedMesh>(null);
  const hallBeaconRef = useRef<THREE.Mesh>(null);
  const waveEastRef = useRef<THREE.Mesh>(null);
  const waveWestRef = useRef<THREE.Mesh>(null);

  const failedCount = report.per_task_results.filter((r) => !r.passed).length;
  const highCelebration = report.reliability_score >= 75 && failedCount === 0;
  const mediumCelebration = report.reliability_score >= 40;

  useEffect(() => {
    if (!hoveredHall) return;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hoveredHall]);

  // Deterministic confetti colors
  useEffect(() => {
    if (!confettiRef.current) return;
    const palette = [
      new THREE.Color('#4ade80'),
      new THREE.Color('#7DE2DF'),
      new THREE.Color('#fbbf24'),
      new THREE.Color('#ff6b7a'),
      new THREE.Color('#c084fc'),
    ];
    for (let i = 0; i < CONFETTI_COUNT; i += 1) {
      confettiRef.current.setColorAt(i, palette[i % palette.length]);
    }
    if (confettiRef.current.instanceColor) {
      confettiRef.current.instanceColor.needsUpdate = true;
    }
  }, [highCelebration, quality]);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }) => {
    if (!isTabVisible) return;
    const t = clock.getElapsedTime();

    if (hallBeaconRef.current && isReportSelected) {
      hallBeaconRef.current.rotation.y = reducedMotion ? 0 : t * 1.6;
      hallBeaconRef.current.position.y = reducedMotion ? 3.55 : 3.55 + Math.sin(t * 3) * 0.12;
    }

    if (!reducedMotion) {
      if (waveEastRef.current) {
        const s = 1 + Math.sin(t * 1.3) * 0.03;
        waveEastRef.current.scale.set(s, 1, s);
      }
      if (waveWestRef.current) {
        const s = 1 + Math.cos(t * 1.2) * 0.03;
        waveWestRef.current.scale.set(s, 1, s);
      }
    }

    // Animated fountain droplets on Park Island
    if (dropletRef.current && mediumCelebration && quality === 'high') {
      for (let i = 0; i < DROPLET_COUNT; i += 1) {
        const angle = (i / DROPLET_COUNT) * Math.PI * 2;
        const phase = reducedMotion ? 0.5 : (t * 0.9 + (i % 4) * 0.25) % 1;
        const radius = 0.25 + phase * 0.85;
        const y = 0.72 + Math.sin(phase * Math.PI) * 0.95;
        dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
        dummy.scale.setScalar(0.08 * (1 - phase * 0.4));
        dummy.updateMatrix();
        dropletRef.current.setMatrixAt(i, dummy.matrix);
      }
      dropletRef.current.instanceMatrix.needsUpdate = true;
    }

    // Celebratory fireworks/confetti over Park & Report Hall when reliability is high
    if (confettiRef.current && highCelebration && quality === 'high') {
      for (let i = 0; i < CONFETTI_COUNT; i += 1) {
        const isEast = i % 2 === 0;
        const baseX = isEast ? ISLAND_CENTERS.report.center[0] : ISLAND_CENTERS.park.center[0];
        const angle = ((i * 137.5) * Math.PI) / 180;
        const cycle = reducedMotion ? 0.45 : (t * 0.45 + (i % 9) * 0.11) % 1;
        const spread = 0.5 + cycle * 2.8;
        const y = 2.6 + Math.sin(cycle * Math.PI) * 2.6;
        dummy.position.set(
          baseX + Math.cos(angle) * spread,
          y,
          Math.sin(angle) * spread
        );
        dummy.rotation.set(t + i, t * 1.2 + i, i);
        const s = Math.sin(cycle * Math.PI) * 0.13;
        dummy.scale.set(s, s * 0.6, s);
        dummy.updateMatrix();
        confettiRef.current.setMatrixAt(i, dummy.matrix);
      }
      confettiRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const relHeight = Math.max(0.25, (report.reliability_score / 100) * 2.2);
  const divHeight = Math.max(0.25, (report.diversity_score / 100) * 2.2);

  const eastX = ISLAND_CENTERS.report.center[0];
  const westX = ISLAND_CENTERS.park.center[0];

  return (
    <group>
      {/* ===================== BRIDGES CONNECTING ISLANDS ===================== */}
      {[19.9, -19.9].map((bx, bIdx) => (
        <group key={bIdx} position={[bx, 0, 0]}>
          {/* Bridge deck */}
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[5.4, 0.14, 1.55]} />
            <meshStandardMaterial color="#334155" roughness={0.75} />
          </mesh>
          {/* Bridge road surface */}
          <mesh position={[0, 0.11, 0]}>
            <boxGeometry args={[5.4, 0.03, 1.1]} />
            <meshStandardMaterial color="#1e293b" roughness={0.8} />
          </mesh>
          {/* Side railings */}
          <mesh position={[0, 0.24, 0.72]}>
            <boxGeometry args={[5.4, 0.22, 0.08]} />
            <meshStandardMaterial color="#7DE2DF" />
          </mesh>
          <mesh position={[0, 0.24, -0.72]}>
            <boxGeometry args={[5.4, 0.22, 0.08]} />
            <meshStandardMaterial color="#7DE2DF" />
          </mesh>
          {/* Arch pillars */}
          {[-1.8, 0, 1.8].map((px, pIdx) => (
            <mesh key={pIdx} position={[px, -0.35, 0]}>
              <boxGeometry args={[0.35, 0.8, 1.25]} />
              <meshStandardMaterial color="#5a4032" roughness={0.9} />
            </mesh>
          ))}
        </group>
      ))}

      {/* ===================== REPORT ISLAND (EAST) ===================== */}
      <group position={[eastX, 0, 0]}>
        {/* Water pool */}
        <mesh position={[0, -0.82, 0]}>
          <cylinderGeometry args={[8.4, 8.0, 0.34, 14]} />
          <meshStandardMaterial color="#35ACBE" roughness={0.3} flatShading />
        </mesh>
        <mesh ref={waveEastRef} position={[0, -0.63, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[6.9, 7.45, 20]} />
          <meshBasicMaterial color="#7DE2DF" transparent opacity={0.55} side={THREE.DoubleSide} />
        </mesh>

        {/* Grass & rocky underside */}
        <mesh position={[0, -0.22, 0]}>
          <boxGeometry args={[10.8, 0.44, 10.8]} />
          <meshStandardMaterial color="#4ade80" roughness={0.78} flatShading />
        </mesh>
        <mesh position={[0, -0.95, 0]}>
          <cylinderGeometry args={[7.2, 4.8, 1.2, 7]} />
          <meshStandardMaterial color="#7b5843" roughness={0.92} flatShading />
        </mesh>
        <mesh position={[0, -2.05, 0]}>
          <coneGeometry args={[4.6, 1.4, 6]} />
          <meshStandardMaterial color="#5a4032" roughness={0.95} flatShading />
        </mesh>

        {/* Plaza paving */}
        <mesh position={[0, 0.02, 0]}>
          <boxGeometry args={[6.6, 0.04, 6.2]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.8} />
        </mesh>

        {/* Clickable Report Town Hall & Score Monument */}
        <group
          onClick={(e) => {
            e.stopPropagation();
            onSelectReport();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHoveredHall(true);
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            setHoveredHall(false);
          }}
        >
          {/* Town Hall stepped podium */}
          <mesh position={[0, 0.14, 0]}>
            <boxGeometry args={[3.4, 0.24, 2.8]} />
            <meshStandardMaterial color={hoveredHall ? '#7DE2DF' : '#e2e8f0'} roughness={0.65} />
          </mesh>
          {/* Main hall */}
          <mesh position={[0, 0.92, 0]}>
            <boxGeometry args={[2.8, 1.35, 2.1]} />
            <meshStandardMaterial color="#F9FAFB" roughness={0.6} />
          </mesh>
          {/* Front colonnade pillars */}
          {[-1.0, -0.35, 0.35, 1.0].map((px, i) => (
            <mesh key={i} position={[px, 0.92, 1.15]}>
              <cylinderGeometry args={[0.09, 0.1, 1.3, 8]} />
              <meshStandardMaterial color="#7DE2DF" />
            </mesh>
          ))}
          {/* Roof cornice + Laguna dome */}
          <mesh position={[0, 1.66, 0]}>
            <boxGeometry args={[3.05, 0.16, 2.45]} />
            <meshStandardMaterial color="#1A1D2E" />
          </mesh>
          <mesh position={[0, 2.08, 0]}>
            <sphereGeometry args={[0.78, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#35ACBE" roughness={0.35} flatShading />
          </mesh>
          <mesh position={[0, 2.68, 0]}>
            <cylinderGeometry args={[0.04, 0.06, 0.45, 6]} />
            <meshStandardMaterial color="#fbbf24" emissive="#fbbf24" emissiveIntensity={0.45} />
          </mesh>

          {/* Dual 3D Score Pillars (Reliability & Diversity) */}
          <group position={[-2.35, 0, 1.5]}>
            <mesh position={[0, 0.08, 0]}>
              <boxGeometry args={[0.75, 0.16, 0.75]} />
              <meshStandardMaterial color="#1A1D2E" />
            </mesh>
            <mesh position={[0, 0.16 + relHeight / 2, 0]}>
              <boxGeometry args={[0.52, relHeight, 0.52]} />
              <meshStandardMaterial
                color={report.reliability_score >= 70 ? '#4ade80' : '#fbbf24'}
                emissive={report.reliability_score >= 70 ? '#4ade80' : '#fbbf24'}
                emissiveIntensity={0.3}
              />
            </mesh>
          </group>

          <group position={[2.35, 0, 1.5]}>
            <mesh position={[0, 0.08, 0]}>
              <boxGeometry args={[0.75, 0.16, 0.75]} />
              <meshStandardMaterial color="#1A1D2E" />
            </mesh>
            <mesh position={[0, 0.16 + divHeight / 2, 0]}>
              <boxGeometry args={[0.52, divHeight, 0.52]} />
              <meshStandardMaterial
                color="#7DE2DF"
                emissive="#35ACBE"
                emissiveIntensity={0.35}
              />
            </mesh>
          </group>

          {/* Crisp floating Report Score badge */}
          <Html position={[0, 3.15, 0]} center distanceFactor={20} style={{ pointerEvents: 'none' }}>
            <div className="whitespace-nowrap rounded-xl border border-[#7DE2DF]/60 bg-[#1A1D2E]/95 px-2.5 py-1 text-center font-mono text-[10px] shadow-xl">
              <div className="font-bold text-[#7DE2DF]">REPORT TOWN HALL</div>
              <div className="text-[#F9FAFB]">
                Rel <span className="text-[#4ade80]">{report.reliability_score.toFixed(0)}%</span> · Div{' '}
                <span className="text-[#7DE2DF]">{report.diversity_score.toFixed(0)}%</span>
              </div>
            </div>
          </Html>
        </group>

        {isReportSelected && (
          <mesh ref={hallBeaconRef} position={[0, 3.55, 0]}>
            <octahedronGeometry args={[0.3, 0]} />
            <meshStandardMaterial color="#7DE2DF" emissive="#7DE2DF" emissiveIntensity={0.9} flatShading />
          </mesh>
        )}
      </group>

      {/* ===================== PARK / CELEBRATION ISLAND (WEST) ===================== */}
      <group
        position={[westX, 0, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectIsland('park');
        }}
      >
        <mesh position={[0, -0.82, 0]}>
          <cylinderGeometry args={[8.4, 8.0, 0.34, 14]} />
          <meshStandardMaterial color="#35ACBE" roughness={0.3} flatShading />
        </mesh>
        <mesh ref={waveWestRef} position={[0, -0.63, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[6.9, 7.45, 20]} />
          <meshBasicMaterial color="#7DE2DF" transparent opacity={0.55} side={THREE.DoubleSide} />
        </mesh>

        {/* Grass & rocky underside */}
        <mesh position={[0, -0.22, 0]}>
          <boxGeometry args={[10.8, 0.44, 10.8]} />
          <meshStandardMaterial color="#4ade80" roughness={0.78} flatShading />
        </mesh>
        <mesh position={[0, -0.95, 0]}>
          <cylinderGeometry args={[7.2, 4.8, 1.2, 7]} />
          <meshStandardMaterial color="#7b5843" roughness={0.92} flatShading />
        </mesh>
        <mesh position={[0, -2.05, 0]}>
          <coneGeometry args={[4.6, 1.4, 6]} />
          <meshStandardMaterial color="#5a4032" roughness={0.95} flatShading />
        </mesh>

        {/* Park cobblestone cross paths */}
        <mesh position={[0, 0.02, 0]}>
          <boxGeometry args={[8.4, 0.03, 0.9]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.02, 0]}>
          <boxGeometry args={[0.9, 0.03, 8.4]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
        </mesh>

        {/* Park Pine Trees */}
        {[
          [-3.4, -3.4],
          [3.4, -3.4],
          [-3.4, 3.4],
          [3.4, 3.4],
        ].map(([tx, tz], idx) => (
          <group key={idx} position={[tx, 0, tz]}>
            <mesh position={[0, 0.25, 0]}>
              <cylinderGeometry args={[0.1, 0.14, 0.5, 6]} />
              <meshStandardMaterial color="#6b4c3b" />
            </mesh>
            <mesh position={[0, 0.72, 0]}>
              <coneGeometry args={[0.52, 0.9, 6]} />
              <meshStandardMaterial color="#22c55e" flatShading />
            </mesh>
            <mesh position={[0, 1.18, 0]}>
              <coneGeometry args={[0.38, 0.7, 6]} />
              <meshStandardMaterial color="#4ade80" flatShading />
            </mesh>
          </group>
        ))}

        {/* Fountain (unlocked at >= 40% reliability) */}
        {mediumCelebration && (
          <group position={[0, 0, 0]}>
            <mesh position={[0, 0.14, 0]}>
              <cylinderGeometry args={[1.45, 1.6, 0.26, 12]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.6} flatShading />
            </mesh>
            <mesh position={[0, 0.24, 0]}>
              <cylinderGeometry args={[1.22, 1.22, 0.1, 12]} />
              <meshStandardMaterial color="#35ACBE" roughness={0.2} />
            </mesh>
            <mesh position={[0, 0.52, 0]}>
              <cylinderGeometry args={[0.24, 0.34, 0.6, 8]} />
              <meshStandardMaterial color="#cbd5e1" />
            </mesh>
            <mesh position={[0, 0.85, 0]}>
              <sphereGeometry args={[0.22, 8, 6]} />
              <meshStandardMaterial color="#7DE2DF" emissive="#35ACBE" emissiveIntensity={0.45} />
            </mesh>

            {quality === 'high' && (
              <instancedMesh ref={dropletRef} args={[undefined, undefined, DROPLET_COUNT]}>
                <dodecahedronGeometry args={[1, 0]} />
                <meshStandardMaterial color="#7DE2DF" emissive="#35ACBE" emissiveIntensity={0.4} />
              </instancedMesh>
            )}
          </group>
        )}

        {/* Waterpark & Slide (unlocked at high reliability & zero failures) */}
        {highCelebration && (
          <group position={[-2.1, 0, 2.2]}>
            {/* Splash Pool */}
            <mesh position={[0, 0.08, 0]}>
              <boxGeometry args={[2.8, 0.16, 2.2]} />
              <meshStandardMaterial color="#F9FAFB" />
            </mesh>
            <mesh position={[0, 0.15, 0]}>
              <boxGeometry args={[2.45, 0.06, 1.85]} />
              <meshStandardMaterial color="#7DE2DF" emissive="#35ACBE" emissiveIntensity={0.28} />
            </mesh>
            {/* Slide Tower & Flume */}
            <mesh position={[-0.9, 0.8, -0.5]}>
              <boxGeometry args={[0.45, 1.55, 0.45]} />
              <meshStandardMaterial color="#fbbf24" />
            </mesh>
            <mesh position={[-0.1, 0.85, -0.15]} rotation={[0.25, 0, -0.55]}>
              <boxGeometry args={[1.65, 0.14, 0.42]} />
              <meshStandardMaterial color="#ff6b7a" />
            </mesh>
            {/* Umbrella */}
            <mesh position={[1.15, 0.45, 0.65]}>
              <cylinderGeometry args={[0.04, 0.04, 0.85, 6]} />
              <meshStandardMaterial color="#F9FAFB" />
            </mesh>
            <mesh position={[1.15, 0.9, 0.65]}>
              <coneGeometry args={[0.55, 0.3, 6]} />
              <meshStandardMaterial color="#fbbf24" flatShading />
            </mesh>
          </group>
        )}
      </group>

      {/* High-Reliability Celebratory Confetti / Fireworks */}
      {highCelebration && quality === 'high' && (
        <instancedMesh ref={confettiRef} args={[undefined, undefined, CONFETTI_COUNT]}>
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial color="#ffffff" />
        </instancedMesh>
      )}
    </group>
  );
};
