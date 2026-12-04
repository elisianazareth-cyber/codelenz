import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { QualityLevel } from './ReportDistrict';

interface WorldLifeProps {
  hasReport: boolean;
  quality: QualityLevel;
  reducedMotion: boolean;
  isTabVisible: boolean;
}

const BOATS = [
  { radiusX: 20.5, radiusZ: 19.0, speed: 0.2, offset: 0.0, color: '#F9FAFB', sail: '#ff6b7a' },
  { radiusX: 22.0, radiusZ: 20.5, speed: -0.15, offset: 2.1, color: '#fbbf24', sail: '#F9FAFB' },
  { radiusX: 19.8, radiusZ: 21.0, speed: 0.17, offset: 4.3, color: '#7DE2DF', sail: '#35ACBE' },
];

const CLOUDS = [
  { baseX: -14, y: 11.5, z: -10, speed: 0.55, scale: 1.2 },
  { baseX: 4, y: 12.2, z: 8, speed: 0.42, scale: 1.0 },
  { baseX: 16, y: 11.0, z: -4, speed: 0.48, scale: 1.35 },
];

export const WorldLife: React.FC<WorldLifeProps> = ({
  hasReport,
  quality,
  reducedMotion,
  isTabVisible,
}) => {
  const boatRefs = useRef<Array<THREE.Group | null>>([]);
  const cloudRefs = useRef<Array<THREE.Group | null>>([]);
  const shadowRefs = useRef<Array<THREE.Mesh | null>>([]);

  useFrame(({ clock }) => {
    if (!isTabVisible) return;
    const t = reducedMotion ? 0 : clock.getElapsedTime();

    // Boats sailing around the turquoise water
    BOATS.forEach((boat, idx) => {
      const grp = boatRefs.current[idx];
      if (!grp) return;
      const rx = hasReport && idx === 1 ? 26.5 : boat.radiusX;
      const rz = boat.radiusZ;
      const angle = t * boat.speed + boat.offset;
      const x = Math.cos(angle) * rx;
      const z = Math.sin(angle) * rz;
      const dx = -Math.sin(angle) * rx * boat.speed;
      const dz = Math.cos(angle) * rz * boat.speed;

      grp.position.set(x, -0.58 + Math.sin(t * 2.2 + idx) * 0.03, z);
      grp.rotation.y = Math.atan2(dx, dz);
    });

    // High-quality drifting clouds and ground cloud shadows
    if (quality === 'high') {
      CLOUDS.forEach((cloud, idx) => {
        const span = 48;
        const x = ((((cloud.baseX + t * cloud.speed) + span / 2) % span) + span) % span - span / 2;
        const grp = cloudRefs.current[idx];
        const shadow = shadowRefs.current[idx];
        if (grp) grp.position.set(x, cloud.y, cloud.z);
        if (shadow) shadow.position.set(x, 0.025, cloud.z);
      });
    }
  });

  return (
    <group>
      {/* Low-poly sailboats on the turquoise water */}
      {BOATS.map((boat, idx) => (
        <group
          key={idx}
          ref={(el) => {
            boatRefs.current[idx] = el;
          }}
          position={[boat.radiusX, -0.58, 0]}
        >
          {/* Hull */}
          <mesh position={[0, 0.06, 0]}>
            <boxGeometry args={[0.38, 0.16, 0.85]} />
            <meshStandardMaterial color={boat.color} roughness={0.5} />
          </mesh>
          {/* Mast */}
          <mesh position={[0, 0.42, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 0.65, 6]} />
            <meshStandardMaterial color="#6b4c3b" />
          </mesh>
          {/* Sail */}
          <mesh position={[0, 0.44, 0.12]}>
            <coneGeometry args={[0.26, 0.52, 3]} />
            <meshStandardMaterial color={boat.sail} flatShading />
          </mesh>
        </group>
      ))}

      {/* Gentle low-poly clouds + soft ground shadows (High quality mode) */}
      {quality === 'high' &&
        CLOUDS.map((cloud, idx) => (
          <React.Fragment key={idx}>
            <group
              ref={(el) => {
                cloudRefs.current[idx] = el;
              }}
              position={[cloud.baseX, cloud.y, cloud.z]}
              scale={cloud.scale}
            >
              <mesh position={[0, 0, 0]}>
                <dodecahedronGeometry args={[0.95, 0]} />
                <meshBasicMaterial color="#F9FAFB" transparent opacity={0.82} />
              </mesh>
              <mesh position={[0.85, -0.15, 0.15]}>
                <dodecahedronGeometry args={[0.72, 0]} />
                <meshBasicMaterial color="#F9FAFB" transparent opacity={0.82} />
              </mesh>
              <mesh position={[-0.82, -0.18, -0.1]}>
                <dodecahedronGeometry args={[0.68, 0]} />
                <meshBasicMaterial color="#F9FAFB" transparent opacity={0.82} />
              </mesh>
            </group>

            <mesh
              ref={(el) => {
                shadowRefs.current[idx] = el;
              }}
              position={[cloud.baseX, 0.025, cloud.z]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <circleGeometry args={[1.65 * cloud.scale, 12]} />
              <meshBasicMaterial color="#1A1D2E" transparent opacity={0.14} />
            </mesh>
          </React.Fragment>
        ))}
    </group>
  );
};
