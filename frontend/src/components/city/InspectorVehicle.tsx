import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface InspectorVehicleProps {
  target: { x: number; z: number } | null;
  reducedMotion?: boolean;
  isTabVisible?: boolean;
}

/**
 * Low-poly validation inspector van that drives smoothly to each building during Stage 5.
 */
export const InspectorVehicle: React.FC<InspectorVehicleProps> = ({
  target,
  reducedMotion = false,
  isTabVisible = true,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const sirenRef = useRef<THREE.Mesh>(null);
  const currentPos = useRef(new THREE.Vector3(0, 0.04, 1.6));

  useFrame(({ clock }, delta) => {
    const group = groupRef.current;
    if (!group || !target || !isTabVisible) return;

    const goalX = target.x * 0.82;
    const goalZ = target.z * 0.82;
    const dx = goalX - currentPos.current.x;
    const dz = goalZ - currentPos.current.z;
    const dist = Math.hypot(dx, dz);

    if (reducedMotion) {
      currentPos.current.set(goalX, 0.04, goalZ);
    } else if (dist > 0.05) {
      const step = Math.min(1, delta * 5.2);
      currentPos.current.x += dx * step;
      currentPos.current.z += dz * step;
      group.rotation.y = Math.atan2(dx, dz);
    }

    group.position.set(currentPos.current.x, 0.04, currentPos.current.z);

    if (sirenRef.current && !reducedMotion) {
      const pulse = 0.5 + 0.5 * Math.sin(clock.getElapsedTime() * 10);
      const mat = sirenRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.4 + pulse * 0.8;
    }
  });

  if (!target) return null;

  return (
    <group ref={groupRef} position={[0, 0.04, 1.6]}>
      {/* Inspector van chassis */}
      <mesh position={[0, 0.16, 0]}>
        <boxGeometry args={[0.36, 0.22, 0.62]} />
        <meshStandardMaterial color="#F9FAFB" roughness={0.4} />
      </mesh>
      {/* Laguna accent stripe */}
      <mesh position={[0, 0.14, 0]}>
        <boxGeometry args={[0.37, 0.07, 0.63]} />
        <meshStandardMaterial color="#35ACBE" roughness={0.4} />
      </mesh>
      {/* Amber/Cold Blue inspection beacon */}
      <mesh ref={sirenRef} position={[0, 0.31, 0.08]}>
        <boxGeometry args={[0.18, 0.08, 0.12]} />
        <meshStandardMaterial color="#fbbf24" emissive="#fbbf24" emissiveIntensity={0.8} />
      </mesh>
      {/* Wheels */}
      {[
        [-0.18, 0.18],
        [0.18, 0.18],
        [-0.18, -0.18],
        [0.18, -0.18],
      ].map(([wx, wz], i) => (
        <mesh key={i} position={[wx, 0.06, wz]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.065, 0.065, 0.05, 8]} />
          <meshStandardMaterial color="#1A1D2E" />
        </mesh>
      ))}
    </group>
  );
};
