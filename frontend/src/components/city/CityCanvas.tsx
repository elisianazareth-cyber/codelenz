import React, { Component, useImperativeHandle, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { Report } from '../../types/api';
import { FloatingIsland } from './FloatingIsland';
import { InspectorVehicle } from './InspectorVehicle';
import { PlaceMesh } from './PlaceMesh';
import { ReportDistrict, type QualityLevel } from './ReportDistrict';
import { WorldLife } from './WorldLife';
import {
  DISTRICT_SPECS,
  ISLAND_CENTERS,
  type CityPlace,
  type DistrictSummary,
  type TerrainTheme,
} from './cityLayout';

export interface CityCanvasHandle {
  resetCamera: () => void;
  flyTo: (cameraPos: [number, number, number], target: [number, number, number]) => void;
}

export interface CitySelection {
  kind: 'place' | 'report' | 'analysis';
  placeId?: string;
}

interface FlyRequest {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  active: boolean;
}

interface CityCanvasProps {
  hasAnalysis: boolean;
  repoName: string;
  progressPct?: number;
  classification: 'City' | 'Town';
  isFinished?: boolean;
  terrain: TerrainTheme;
  report: Report | null;
  places: CityPlace[];
  districtSummaries?: DistrictSummary[];
  revealedPlaceIds: Set<string>;
  skipAnimationIds: Set<string>;
  inspectingPlaceId: string | null;
  selection: CitySelection | null;
  quality: QualityLevel;
  reducedMotion: boolean;
  isTabVisible: boolean;
  onSelect: (selection: CitySelection | null) => void;
  onSelectIsland: (island: 'main' | 'report' | 'park') => void;
  onSceneReady: () => void;
  onWebGLUnavailable: (reason: string) => void;
}

const DEFAULT_CAMERA_POS: [number, number, number] = [34.0, 28.0, 34.0];
const EXPANDED_CAMERA_POS: [number, number, number] = [0, 34.0, 52.0];

export function isWebGLSupported(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

interface BoundaryProps {
  onError: (reason: string) => void;
  children: React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

class CanvasErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    this.props.onError(error.message || 'WebGL rendering failed.');
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

const SceneControls: React.FC<{
  controlsRef: React.RefObject<OrbitControlsImpl>;
  flyRef: React.MutableRefObject<FlyRequest>;
  hasReport: boolean;
  reducedMotion: boolean;
}> = ({ controlsRef, flyRef, hasReport, reducedMotion }) => {
  const maxPanX = hasReport ? 34 : 15;

  useFrame((_, delta) => {
    const ctrl = controlsRef.current;
    if (!ctrl || !flyRef.current.active) return;

    if (reducedMotion) {
      ctrl.object.position.copy(flyRef.current.pos);
      ctrl.target.copy(flyRef.current.target);
      ctrl.update();
      flyRef.current.active = false;
      return;
    }

    const alpha = Math.min(1, delta * 5.2);
    ctrl.object.position.lerp(flyRef.current.pos, alpha);
    ctrl.target.lerp(flyRef.current.target, alpha);
    ctrl.update();

    if (
      ctrl.object.position.distanceTo(flyRef.current.pos) < 0.08 &&
      ctrl.target.distanceTo(flyRef.current.target) < 0.08
    ) {
      ctrl.object.position.copy(flyRef.current.pos);
      ctrl.target.copy(flyRef.current.target);
      ctrl.update();
      flyRef.current.active = false;
    }
  });

  const handleControlChange = () => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    ctrl.target.x = THREE.MathUtils.clamp(ctrl.target.x, -maxPanX, maxPanX);
    ctrl.target.y = THREE.MathUtils.clamp(ctrl.target.y, -2, 4);
    ctrl.target.z = THREE.MathUtils.clamp(ctrl.target.z, -14, 14);
  };

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.07}
      minDistance={12}
      maxDistance={hasReport ? 92 : 66}
      minPolarAngle={0.32}
      maxPolarAngle={Math.PI / 2.22}
      panSpeed={0.8}
      rotateSpeed={0.7}
      zoomSpeed={0.85}
      touches={{
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      }}
      onStart={() => {
        flyRef.current.active = false;
      }}
      onChange={handleControlChange}
    />
  );
};

export const CityCanvas = React.forwardRef<CityCanvasHandle, CityCanvasProps>(
  (
    {
      hasAnalysis,
      repoName,
      progressPct = 0,
      classification,
      terrain,
      report,
      places,
      districtSummaries = [],
      revealedPlaceIds,
      skipAnimationIds,
      inspectingPlaceId,
      selection,
      quality,
      reducedMotion,
      isTabVisible,
      onSelect,
      onSelectIsland,
      onSceneReady,
      onWebGLUnavailable,
    },
    ref
  ) => {
    const controlsRef = useRef<OrbitControlsImpl>(null);
    const flyRef = useRef<FlyRequest>({
      pos: new THREE.Vector3(...DEFAULT_CAMERA_POS),
      target: new THREE.Vector3(0, 0, 0),
      active: false,
    });

    const triggerFlyTo = (
      cameraPos: [number, number, number],
      target: [number, number, number]
    ) => {
      flyRef.current.pos.set(...cameraPos);
      flyRef.current.target.set(...target);
      flyRef.current.active = true;
    };

    useImperativeHandle(ref, () => ({
      resetCamera: () => {
        const overviewPos = report ? EXPANDED_CAMERA_POS : DEFAULT_CAMERA_POS;
        triggerFlyTo(overviewPos, [0, 0, 0]);
      },
      flyTo: (cameraPos, target) => {
        triggerFlyTo(cameraPos, target);
      },
    }));

    const inspectingPlace = inspectingPlaceId
      ? places.find((p) => p.id === inspectingPlaceId) ?? null
      : null;

    return (
      <CanvasErrorBoundary onError={onWebGLUnavailable}>
        <Canvas
          className="touch-none"
          dpr={quality === 'high' ? [1, 1.5] : 1}
          frameloop={isTabVisible ? 'always' : 'demand'}
          shadows={false}
          camera={{
            position: DEFAULT_CAMERA_POS,
            fov: 28,
            near: 0.5,
            far: 240,
          }}
          gl={{
            antialias: quality === 'high',
            powerPreference: 'high-performance',
            alpha: false,
          }}
          onCreated={({ gl }) => {
            gl.setClearColor('#1A1D2E', 1);
            gl.domElement.addEventListener(
              'webglcontextlost',
              (e) => {
                e.preventDefault();
                onWebGLUnavailable('WebGL context lost.');
              },
              false
            );
            onSceneReady();
          }}
          onPointerMissed={() => onSelect(null)}
        >
          <color attach="background" args={['#1A1D2E']} />
          <fog attach="fog" args={['#1A1D2E', 80, 175]} />

          <ambientLight intensity={0.78} color="#F9FAFB" />
          <hemisphereLight args={['#7DE2DF', '#1A1D2E', 0.65]} />
          <directionalLight position={[18, 28, 16]} intensity={1.15} color="#fff7ed" />
          <directionalLight position={[-14, 10, -16]} intensity={0.4} color="#7DE2DF" />

          <SceneControls
            controlsRef={controlsRef}
            flyRef={flyRef}
            hasReport={Boolean(report)}
            reducedMotion={reducedMotion}
          />

          <FloatingIsland
            hasAnalysis={hasAnalysis}
            repoName={repoName}
            progressPct={progressPct}
            classification={classification}
            districtSummaries={districtSummaries}
            terrain={terrain}
            quality={quality}
            reducedMotion={reducedMotion}
            isTabVisible={isTabVisible}
            onSelectDistrict={(stage) => {
              const spec = DISTRICT_SPECS.find((d) => d.stage === stage);
              if (spec) {
                triggerFlyTo(
                  [spec.center[0] + 12, 13, spec.center[1] + 13],
                  [spec.center[0], 0.5, spec.center[1]]
                );
                if (stage === 'analysis') onSelect({ kind: 'analysis' });
              }
            }}
          />

          <WorldLife
            hasReport={Boolean(report)}
            quality={quality}
            reducedMotion={reducedMotion}
            isTabVisible={isTabVisible}
          />

          {places.map((place) => (
            <PlaceMesh
              key={place.id}
              place={place}
              revealed={revealedPlaceIds.has(place.id)}
              skipAnimation={skipAnimationIds.has(place.id)}
              isInspecting={inspectingPlaceId === place.id}
              isSelected={selection?.kind === 'place' && selection.placeId === place.id}
              reducedMotion={reducedMotion}
              isTabVisible={isTabVisible}
              onSelect={(clicked) => {
                triggerFlyTo(
                  [clicked.plot.x + 11, 10.5, clicked.plot.z + 11],
                  [clicked.plot.x, 0.8, clicked.plot.z]
                );
                onSelect({ kind: 'place', placeId: clicked.id });
              }}
            />
          ))}

          <InspectorVehicle
            target={
              inspectingPlace && inspectingPlace.status !== 'not-constructed'
                ? { x: inspectingPlace.plot.x, z: inspectingPlace.plot.z }
                : null
            }
            reducedMotion={reducedMotion}
            isTabVisible={isTabVisible}
          />

          {report && (
            <ReportDistrict
              report={report}
              quality={quality}
              reducedMotion={reducedMotion}
              isTabVisible={isTabVisible}
              isReportSelected={selection?.kind === 'report'}
              onSelectReport={() => {
                triggerFlyTo(
                  ISLAND_CENTERS.report.cameraPos,
                  ISLAND_CENTERS.report.center
                );
                onSelect({ kind: 'report' });
              }}
              onSelectIsland={(island) => {
                const meta = ISLAND_CENTERS[island];
                triggerFlyTo(meta.cameraPos, meta.center);
                onSelectIsland(island);
              }}
            />
          )}
        </Canvas>
      </CanvasErrorBoundary>
    );
  }
);

CityCanvas.displayName = 'CityCanvas';
