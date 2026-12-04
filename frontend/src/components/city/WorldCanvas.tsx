import React, { Component, useImperativeHandle, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { SavedCityRecord, WorldCountry } from '../../utils/worldStorage';
import type { QualityLevel } from './ReportDistrict';

export interface WorldCanvasHandle {
  resetCamera: () => void;
  flyTo: (cameraPos: [number, number, number], target: [number, number, number]) => void;
  focusCity: (repoKey: string) => void;
}

interface WorldCanvasProps {
  country: WorldCountry;
  selectedCityRepoKey: string | null;
  quality: QualityLevel;
  reducedMotion: boolean;
  isTabVisible: boolean;
  onSelectCity: (city: SavedCityRecord) => void;
  onWebGLUnavailable: (reason: string) => void;
}

interface FlyRequest {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  active: boolean;
}

const LANGUAGE_ISLAND_COLORS: Record<string, { grass: string; rim: string; accent: string }> = {
  Python: { grass: '#53b859', rim: '#3f9946', accent: '#35ACBE' },
  TypeScript: { grass: '#55be73', rim: '#3ea15b', accent: '#38bdf8' },
  JavaScript: { grass: '#72bf52', rim: '#589d3b', accent: '#fbbf24' },
  Go: { grass: '#47b89c', rim: '#34987e', accent: '#7DE2DF' },
  Rust: { grass: '#6bb05b', rim: '#528e45', accent: '#fb923c' },
  Java: { grass: '#63b45b', rim: '#4b9244', accent: '#f43f5e' },
};

function getLanguageColors(language: string): { grass: string; rim: string; accent: string } {
  return (
    LANGUAGE_ISLAND_COLORS[language] ?? {
      grass: '#59bb5d',
      rim: '#449949',
      accent: '#7DE2DF',
    }
  );
}

/**
 * Deterministic serpentine slot inside a state (10 columns x 5 rows = 50 slots)
 * plus state offset so multiple states never overlap and consecutive cities connect cleanly.
 */
export function getWorldSlotCoord(stateIdx: number, slotInState: number): [number, number] {
  const cols = 10;
  const row = Math.floor(slotInState / cols);
  const colInRow = slotInState % cols;
  const col = row % 2 === 0 ? colInRow : cols - 1 - colInRow;
  const spacing = 9.2;
  const stateOffsetX = (stateIdx % 4) * (cols * spacing + 14);
  const stateOffsetZ = Math.floor(stateIdx / 4) * (5 * spacing + 14);
  return [stateOffsetX + col * spacing, stateOffsetZ + row * spacing];
}

class WorldCanvasErrorBoundary extends Component<
  { onError: (msg: string) => void; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    this.props.onError(error.message || 'WebGL world canvas failed');
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function OceanPlane({
  reducedMotion,
  isTabVisible,
  quality,
}: {
  reducedMotion: boolean;
  isTabVisible: boolean;
  quality: QualityLevel;
}) {
  const ringRef = useRef<THREE.Mesh>(null);
  const pulseRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (reducedMotion || !isTabVisible) return;
    const t = clock.getElapsedTime();
    if (ringRef.current) {
      ringRef.current.position.y = -3.35 + Math.sin(t * 0.7) * 0.05;
      ringRef.current.rotation.z = t * 0.015;
    }
    if (pulseRef.current) {
      const s = 1 + Math.sin(t * 0.9) * 0.015;
      pulseRef.current.scale.set(s, s, 1);
    }
  });

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.55, 0]}>
        <circleGeometry args={[320, quality === 'high' ? 64 : 32]} />
        <meshStandardMaterial color="#35ACBE" roughness={0.55} metalness={0.08} />
      </mesh>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.35, 0]}>
        <ringGeometry args={[28, 290, quality === 'high' ? 48 : 24]} />
        <meshStandardMaterial color="#7DE2DF" transparent opacity={0.14} roughness={0.35} />
      </mesh>
      <mesh ref={pulseRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.3, 0]}>
        <ringGeometry args={[10, 36, quality === 'high' ? 40 : 20]} />
        <meshStandardMaterial color="#7DE2DF" transparent opacity={0.18} roughness={0.3} />
      </mesh>
    </group>
  );
}

function CityIslandIcon({
  city,
  position,
  isSelected,
  reducedMotion,
  isTabVisible,
  onSelect,
}: {
  city: SavedCityRecord;
  position: [number, number, number];
  isSelected: boolean;
  reducedMotion: boolean;
  isTabVisible: boolean;
  onSelect: (city: SavedCityRecord, pos: [number, number, number]) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const colors = getLanguageColors(city.dominantLanguage);
  const buildingCount = Math.max(1, Math.min(9, Math.round((city.placeCount / 30) * 9)));
  const hasFailures = city.failedTasks > 0;
  const pct = city.progressPct ?? Math.round((city.placeCount / 30) * 100);

  useFrame(({ clock }) => {
    if (!groupRef.current || reducedMotion || !isTabVisible) return;
    const t = clock.getElapsedTime();
    groupRef.current.position.y =
      position[1] + Math.sin(t * 0.75 + position[0] * 0.25 + position[2] * 0.2) * 0.1;
  });

  return (
    <group
      ref={groupRef}
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(city, position);
      }}
      onPointerOver={() => {
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Rocky underside */}
      <mesh position={[0, -1.15, 0]}>
        <cylinderGeometry args={[2.5, 1.0, 1.5, 7]} />
        <meshStandardMaterial color="#704c38" roughness={0.95} flatShading />
      </mesh>
      <mesh position={[0, -0.22, 0]}>
        <boxGeometry args={[4.8, 0.65, 4.8]} />
        <meshStandardMaterial color="#966a4d" roughness={0.9} />
      </mesh>
      {/* Grass cap */}
      <mesh position={[0, 0.22, 0]}>
        <boxGeometry args={[5.1, 0.3, 5.1]} />
        <meshStandardMaterial color={colors.grass} roughness={0.85} />
      </mesh>

      {/* Simplified LOD miniature skyline proportional to real places */}
      {Array.from({ length: buildingCount }).map((_, idx) => {
        const bx = ((idx % 3) - 1) * 1.15;
        const bz = (Math.floor(idx / 3) - 1) * 1.15;
        const h = 0.45 + ((idx * 7) % 4) * 0.18;
        const palette = ['#fb923c', '#38bdf8', '#f472b6', '#facc15', '#4ade80'];
        return (
          <mesh key={idx} position={[bx, 0.37 + h / 2, bz]}>
            <boxGeometry args={[0.62, h, 0.62]} />
            <meshStandardMaterial
              color={hasFailures && idx === 0 ? '#ff6b7a' : palette[idx % palette.length]}
              roughness={0.6}
            />
          </mesh>
        );
      })}

      {/* Selection ring */}
      {isSelected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.4, 0]}>
          <ringGeometry args={[2.85, 3.3, 24]} />
          <meshBasicMaterial color="#7DE2DF" />
        </mesh>
      )}

      {/* Repo Banner Signboard */}
      <Html position={[0, 2.0, 0]} center distanceFactor={25}>
        <button
          type="button"
          onClick={() => onSelect(city, position)}
          className={`px-2.5 py-1 rounded-lg border text-left shadow-lg whitespace-nowrap transition-colors font-mono ${
            isSelected
              ? 'bg-[#35ACBE] border-[#F9FAFB] text-[#1A1D2E]'
              : 'bg-[#1A1D2E]/95 border-[#7DE2DF]/65 text-[#F9FAFB] hover:border-[#7DE2DF]'
          }`}
        >
          <div className="text-[11px] font-bold leading-tight flex items-center gap-1.5">
            <span>{city.repoName}</span>
            <span className={isSelected ? 'text-[#1A1D2E]' : 'text-[#4ade80]'}>{pct}%</span>
          </div>
          <div className="text-[9px] opacity-85 mt-0.5">
            {city.placeCount}/30 places · {city.dominantLanguage}
          </div>
        </button>
      </Html>
    </group>
  );
}

function CityBridge({
  from,
  to,
}: {
  from: [number, number, number];
  to: [number, number, number];
}) {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const len = Math.hypot(dx, dz);
  if (len <= 0.1) return null;
  const cx = (from[0] + to[0]) / 2;
  const cz = (from[2] + to[2]) / 2;
  const angle = Math.atan2(dx, dz);

  return (
    <group position={[cx, 0.05, cz]} rotation={[0, angle, 0]}>
      <mesh>
        <boxGeometry args={[0.95, 0.16, Math.max(1.2, len - 5.1)]} />
        <meshStandardMaterial color="#b48358" roughness={0.9} />
      </mesh>
      <mesh position={[-0.42, 0.2, 0]}>
        <boxGeometry args={[0.08, 0.24, Math.max(1.2, len - 5.1)]} />
        <meshStandardMaterial color="#8d5f3c" roughness={0.9} />
      </mesh>
      <mesh position={[0.42, 0.2, 0]}>
        <boxGeometry args={[0.08, 0.24, Math.max(1.2, len - 5.1)]} />
        <meshStandardMaterial color="#8d5f3c" roughness={0.9} />
      </mesh>
    </group>
  );
}

function WorldRig({
  flyRequestRef,
  defaultTarget,
  controlsRef,
}: {
  flyRequestRef: React.MutableRefObject<FlyRequest>;
  defaultTarget: [number, number, number];
  controlsRef: React.RefObject<OrbitControlsImpl>;
}) {
  useFrame(({ camera }) => {
    const req = flyRequestRef.current;
    if (!req.active || !controlsRef.current) return;
    camera.position.lerp(req.pos, 0.14);
    controlsRef.current.target.lerp(req.target, 0.16);
    controlsRef.current.update();
    if (
      camera.position.distanceTo(req.pos) < 0.18 &&
      controlsRef.current.target.distanceTo(req.target) < 0.18
    ) {
      req.active = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      minDistance={10}
      maxDistance={120}
      minPolarAngle={0.28}
      maxPolarAngle={Math.PI / 2.2}
      target={defaultTarget}
      touches={{
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      }}
    />
  );
}

export const WorldCanvas = React.forwardRef<WorldCanvasHandle, WorldCanvasProps>(
  function WorldCanvas(
    {
      country,
      selectedCityRepoKey,
      quality,
      reducedMotion,
      isTabVisible,
      onSelectCity,
      onWebGLUnavailable,
    },
    ref
  ) {
    const controlsRef = useRef<OrbitControlsImpl>(null);
    const flyRequestRef = useRef<FlyRequest>({
      pos: new THREE.Vector3(24, 22, 24),
      target: new THREE.Vector3(0, 0, 0),
      active: false,
    });

    // Flatten states' real cities into stable deterministic coordinates, centered around real islands
    const { cityEntries, bridges } = useMemo(() => {
      const raw: Array<{ stateIdx: number; city: SavedCityRecord; coord: [number, number] }> = [];
      country.states.forEach((st, stateIdx) => {
        st.cities.forEach((city, slotInState) => {
          raw.push({
            stateIdx,
            city,
            coord: getWorldSlotCoord(stateIdx, slotInState),
          });
        });
      });

      if (raw.length === 0) {
        return {
          cityEntries: [] as Array<{ city: SavedCityRecord; pos: [number, number, number] }>,
          bridges: [] as Array<{ id: string; from: [number, number, number]; to: [number, number, number] }>,
        };
      }

      const avgX = raw.reduce((s, r) => s + r.coord[0], 0) / raw.length;
      const avgZ = raw.reduce((s, r) => s + r.coord[1], 0) / raw.length;

      const entries = raw.map((r) => ({
        stateIdx: r.stateIdx,
        city: r.city,
        pos: [r.coord[0] - avgX, 0, r.coord[1] - avgZ] as [number, number, number],
      }));

      const bridgeList: Array<{ id: string; from: [number, number, number]; to: [number, number, number] }> = [];
      for (let i = 0; i < entries.length - 1; i += 1) {
        if (entries[i].stateIdx === entries[i + 1].stateIdx) {
          bridgeList.push({
            id: `bridge-${entries[i].city.repoKey}-${entries[i + 1].city.repoKey}`,
            from: entries[i].pos,
            to: entries[i + 1].pos,
          });
        }
      }

      return { cityEntries: entries, bridges: bridgeList };
    }, [country.states]);

    const defaultCameraPos: [number, number, number] = [
      18 + Math.min(26, cityEntries.length * 2.5),
      19,
      20 + Math.min(26, cityEntries.length * 2.5),
    ];

    useImperativeHandle(
      ref,
      () => ({
        resetCamera: () => {
          flyRequestRef.current = {
            pos: new THREE.Vector3(...defaultCameraPos),
            target: new THREE.Vector3(0, 0, 0),
            active: true,
          };
        },
        flyTo: (cameraPos, target) => {
          flyRequestRef.current = {
            pos: new THREE.Vector3(...cameraPos),
            target: new THREE.Vector3(...target),
            active: true,
          };
        },
        focusCity: (repoKey) => {
          const entry = cityEntries.find((c) => c.city.repoKey === repoKey);
          if (!entry) return;
          const [x, y, z] = entry.pos;
          flyRequestRef.current = {
            pos: new THREE.Vector3(x + 9, y + 8, z + 9),
            target: new THREE.Vector3(x, y, z),
            active: true,
          };
        },
      }),
      [defaultCameraPos, cityEntries]
    );

    const handleIslandClick = (city: SavedCityRecord, pos: [number, number, number]) => {
      flyRequestRef.current = {
        pos: new THREE.Vector3(pos[0] + 9, pos[1] + 8, pos[2] + 9),
        target: new THREE.Vector3(pos[0], pos[1], pos[2]),
        active: true,
      };
      onSelectCity(city);
    };

    return (
      <WorldCanvasErrorBoundary onError={onWebGLUnavailable}>
        <div className="w-full h-full">
          <Canvas
            dpr={quality === 'high' ? [1, 1.75] : 1}
            camera={{ position: defaultCameraPos, fov: 38, near: 0.5, far: 480 }}
            frameloop={isTabVisible ? 'always' : 'demand'}
            gl={{ antialias: quality === 'high', powerPreference: 'high-performance' }}
            onPointerMissed={() => undefined}
          >
            <color attach="background" args={['#1A1D2E']} />
            <fog attach="fog" args={['#1A1D2E', 95, 250]} />
            <ambientLight intensity={0.95} color="#f3fafc" />
            <directionalLight position={[28, 42, 24]} intensity={1.15} color="#fff9eb" />
            <directionalLight position={[-22, 16, -24]} intensity={0.4} color="#7DE2DF" />

            <OceanPlane
              reducedMotion={reducedMotion}
              isTabVisible={isTabVisible}
              quality={quality}
            />

            {cityEntries.map(({ city, pos }) => (
              <CityIslandIcon
                key={city.repoKey}
                city={city}
                position={pos}
                isSelected={selectedCityRepoKey === city.repoKey}
                reducedMotion={reducedMotion}
                isTabVisible={isTabVisible}
                onSelect={handleIslandClick}
              />
            ))}

            {bridges.map((b) => (
              <CityBridge key={b.id} from={b.from} to={b.to} />
            ))}

            <WorldRig
              flyRequestRef={flyRequestRef}
              defaultTarget={[0, 0, 0]}
              controlsRef={controlsRef}
            />
          </Canvas>
        </div>
      </WorldCanvasErrorBoundary>
    );
  }
);
