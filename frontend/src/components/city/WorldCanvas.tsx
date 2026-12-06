import React, { Component, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { WorldCountry, WorldRegion } from '../../utils/worldStorage';
import { PLACES_PER_CONTINENT } from '../../utils/worldStorage';
import type { QualityLevel } from './ReportDistrict';

export interface WorldCanvasHandle { resetCamera: () => void; flyTo: (cameraPos: [number, number, number], target: [number, number, number]) => void; focusCity: (repoKey: string) => void; focusContinent: (index: number) => void }
interface WorldCanvasProps { country: WorldCountry; selectedCityRepoKey: string | null; quality: QualityLevel; reducedMotion: boolean; isTabVisible: boolean; onSelectCity: (region: WorldRegion) => void; onWebGLUnavailable: (reason: string) => void }
interface FlyRequest { pos: THREE.Vector3; target: THREE.Vector3; active: boolean }
const RADIUS = 22;
const DEFAULT_CAMERA: [number, number, number] = [0, 11, 59];

function normalFor(index: number): THREE.Vector3 {
  const y = 1 - 2 * ((index + 0.5) / 10);
  const radius = Math.sqrt(1 - y * y);
  const angle = Math.PI * (1 + Math.sqrt(5)) * index;
  return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius).normalize();
}

function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => { value = (Math.imul(value ^ (value >>> 16), 0x45d9f3b) + 0x27100001) >>> 0; return value / 0xffffffff; };
}

function drawOrganicPatch(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, seed: number) {
  const random = seededRandom(seed + 193);
  const points = Array.from({ length: 100 }, (_, index) => {
    const angle = index / 100 * Math.PI * 2;
    const waves = 1 + 0.18 * Math.sin(angle * 3 + seed) + 0.11 * Math.cos(angle * 5 + seed * 0.3) + 0.07 * Math.sin(angle * 8 + seed * 0.7) + (random() - 0.5) * 0.08;
    return [x + Math.cos(angle) * rx * waves, y + Math.sin(angle) * ry * waves] as const;
  });
  const trace = (scale: number) => {
    ctx.beginPath();
    const first = points[0];
    ctx.moveTo((first[0] + points[points.length - 1][0]) / 2, (first[1] + points[points.length - 1][1]) / 2);
    for (let index = 0; index < points.length; index += 1) {
      const current = points[index];
      const next = points[(index + 1) % points.length];
      const midX = (current[0] + next[0]) / 2;
      const midY = (current[1] + next[1]) / 2;
      ctx.quadraticCurveTo(x + (current[0] - x) * scale, y + (current[1] - y) * scale, x + (midX - x) * scale, y + (midY - y) * scale);
    }
    ctx.closePath();
  };
  const coastGradient = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry) * 1.25);
  coastGradient.addColorStop(0, '#138d43'); coastGradient.addColorStop(0.76, '#11823f'); coastGradient.addColorStop(1, '#075e38');
  trace(1.12); ctx.fillStyle = '#079bd0'; ctx.fill();
  trace(1.04); ctx.fillStyle = '#e7ce92'; ctx.fill();
  trace(1); ctx.fillStyle = coastGradient; ctx.fill();
  ctx.save(); trace(1); ctx.clip();
  const shade = ctx.createLinearGradient(x - rx, y - ry, x + rx, y + ry);
  shade.addColorStop(0, 'rgba(125,226,223,0.22)'); shade.addColorStop(0.55, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.13)');
  ctx.fillStyle = shade; ctx.fillRect(x - rx * 1.2, y - ry * 1.2, rx * 2.4, ry * 2.4); ctx.restore();
}

function makeWorldTexture(regions: WorldRegion[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 4096; canvas.height = 2048;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const ocean = ctx.createLinearGradient(0, 0, 0, canvas.height);
  ocean.addColorStop(0, '#0b2c46'); ocean.addColorStop(0.52, '#071e33'); ocean.addColorStop(1, '#0a2940');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const region of regions) {
    const normal = normalFor(region.index);
    const theta = Math.atan2(normal.z, -normal.x);
    const phi = Math.acos(THREE.MathUtils.clamp(normal.y, -1, 1));
    const u = ((1 - theta / (Math.PI * 2)) % 1 + 1) % 1;
    const x = u * canvas.width;
    const y = (phi / Math.PI) * canvas.height;
    const countScale = Math.sqrt(Math.min(region.places.length / PLACES_PER_CONTINENT, 1));
    const degrees = 7 + countScale * 13;
    const latitude = Math.PI / 2 - phi;
    const rx = Math.max(44, (degrees / 360) * canvas.width / Math.max(0.28, Math.cos(latitude)));
    const ry = Math.max(44, (degrees / 180) * canvas.height);
    const seed = region.index * 937 + region.places.length * 101;
    drawOrganicPatch(ctx, x, y, Math.min(rx, canvas.width * 0.12), Math.min(ry, canvas.height * 0.12), seed);
    // Repeat across the map seam without creating a second continent.
    if (x < rx) drawOrganicPatch(ctx, x + canvas.width, y, Math.min(rx, canvas.width * 0.12), Math.min(ry, canvas.height * 0.12), seed);
    else if (x + rx > canvas.width) drawOrganicPatch(ctx, x - canvas.width, y, Math.min(rx, canvas.width * 0.12), Math.min(ry, canvas.height * 0.12), seed);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function ContinentHotspot({ region, onSelect }: { region: WorldRegion; onSelect: (region: WorldRegion) => void }) {
  const normal = useMemo(() => normalFor(region.index), [region.index]);
  const orientation = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal), [normal]);
  const countScale = Math.sqrt(Math.min(region.places.length / PLACES_PER_CONTINENT, 1));
  const size = 3.1 + countScale * 8;
  return <group position={normal.clone().multiplyScalar(RADIUS + 0.14).toArray()} quaternion={orientation}
    onClick={(event) => { event.stopPropagation(); onSelect(region); }}
    onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'auto'; }}>
    <mesh><planeGeometry args={[size, size * 0.72]}/><meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide}/></mesh>
    <Html position={[0, size * 0.58, 0.1]} center distanceFactor={72} style={{ pointerEvents: 'none' }}>
      <div className="rounded border border-[#7DE2DF]/60 bg-[#1A1D2E]/95 px-2 py-1 text-center font-mono text-[10px] text-white shadow whitespace-nowrap">
        <strong className="block text-[#7DE2DF]">{region.name}</strong><span>{region.places.length} built place{region.places.length === 1 ? '' : 's'}</span>
      </div>
    </Html>
  </group>;
}

function Rim({ segments }: { segments: number }) {
  return <mesh scale={1.012}>
    <sphereGeometry args={[RADIUS, segments, Math.max(32, segments / 2)]}/>
    <shaderMaterial transparent depthWrite={false} vertexShader={`varying vec3 vNormal; varying vec3 vView; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vNormal=normalize(normalMatrix*normal); vView=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`} fragmentShader={`varying vec3 vNormal; varying vec3 vView; void main(){ float rim=pow(1.0-max(0.0,dot(normalize(vNormal),normalize(vView))),2.5); gl_FragColor=vec4(0.02,0.38,0.58,rim*0.92); }`}/>
  </mesh>;
}

function WorldRig({ flyRef, controlsRef, reducedMotion, isTabVisible, initialFocus }: { flyRef: React.MutableRefObject<FlyRequest>; controlsRef: React.RefObject<OrbitControlsImpl>; reducedMotion: boolean; isTabVisible: boolean; initialFocus: THREE.Vector3 | null }) {
  const { camera } = useThree();
  useEffect(() => {
    if (!initialFocus || !controlsRef.current) return;
    const target = initialFocus.clone().multiplyScalar(RADIUS);
    const pos = initialFocus.clone().multiplyScalar(54).add(new THREE.Vector3(0, 3, 0));
    flyRef.current = { pos, target, active: !reducedMotion };
    if (reducedMotion) { camera.position.copy(pos); controlsRef.current.target.copy(target); controlsRef.current.update(); }
  }, [camera, controlsRef, flyRef, initialFocus, reducedMotion]);
  useFrame(() => {
    const request = flyRef.current;
    if (!request.active || reducedMotion || !isTabVisible || !controlsRef.current) return;
    camera.position.lerp(request.pos, 0.09);
    controlsRef.current.target.lerp(request.target, 0.11);
    controlsRef.current.update();
    if (camera.position.distanceTo(request.pos) < 0.12 && controlsRef.current.target.distanceTo(request.target) < 0.12) request.active = false;
  });
  return <OrbitControls ref={controlsRef} makeDefault enableDamping dampingFactor={0.07} enablePan={false} minDistance={26} maxDistance={95} minPolarAngle={0.03} maxPolarAngle={Math.PI - 0.03} touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }} onStart={() => { flyRef.current.active = false; }} />;
}

class WorldCanvasErrorBoundary extends Component<{ onError: (msg: string) => void; children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error: Error) { this.props.onError(error.message || 'WebGL world canvas failed'); }
  render() { return this.state.hasError ? null : this.props.children; }
}

export const WorldCanvas = React.forwardRef<WorldCanvasHandle, WorldCanvasProps>(function WorldCanvas({ country, quality, reducedMotion, isTabVisible, onSelectCity, onWebGLUnavailable }, ref) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const flyRef = useRef<FlyRequest>({ pos: new THREE.Vector3(...DEFAULT_CAMERA), target: new THREE.Vector3(), active: false });
  const texture = useMemo(() => makeWorldTexture(country.continents), [country.continents]);
  useEffect(() => () => texture.dispose(), [texture]);
  const latest = useMemo(() => country.places.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0], [country.places]);
  const initialFocus = useMemo(() => latest ? normalFor(latest.address.continent) : null, [latest]);
  const requestFly = (position: THREE.Vector3, target: THREE.Vector3) => {
    flyRef.current = { pos: position, target, active: !reducedMotion };
    if (reducedMotion && controlsRef.current) { controlsRef.current.object.position.copy(position); controlsRef.current.target.copy(target); controlsRef.current.update(); }
  };
  useImperativeHandle(ref, () => ({
    resetCamera: () => { const normal = initialFocus; requestFly(normal ? normal.clone().multiplyScalar(54).add(new THREE.Vector3(0, 3, 0)) : new THREE.Vector3(...DEFAULT_CAMERA), normal ? normal.clone().multiplyScalar(RADIUS) : new THREE.Vector3()); },
    flyTo: (cameraPos, target) => requestFly(new THREE.Vector3(...cameraPos), new THREE.Vector3(...target)),
    focusCity: (repoKey) => { const place = country.places.find((item) => item.repoKey === repoKey); if (place) { const normal = normalFor(place.address.continent); requestFly(normal.clone().multiplyScalar(48).add(new THREE.Vector3(0, 3, 0)), normal.clone().multiplyScalar(RADIUS)); } },
    focusContinent: (index) => { const normal = normalFor(index); requestFly(normal.clone().multiplyScalar(48).add(new THREE.Vector3(0, 3, 0)), normal.clone().multiplyScalar(RADIUS)); },
  }), [country.places, initialFocus, reducedMotion]);

  return <WorldCanvasErrorBoundary onError={onWebGLUnavailable}><div className="h-full w-full">
    <Canvas dpr={quality === 'high' ? [1, 1.5] : 1} camera={{ position: DEFAULT_CAMERA, fov: 38, near: 0.5, far: 140 }} frameloop={isTabVisible ? 'always' : 'demand'} gl={{ antialias: quality === 'high', powerPreference: 'high-performance' }}>
      <color attach="background" args={['#1A1D2E']} />
      <mesh><sphereGeometry args={[RADIUS, quality === 'high' ? 128 : 64, quality === 'high' ? 96 : 48]}/><meshBasicMaterial color="#000000" map={texture}/></mesh>
      <Rim segments={quality === 'high' ? 128 : 64}/>
      {country.continents.map((region) => <ContinentHotspot key={region.key} region={region} onSelect={onSelectCity}/>)}
      <WorldRig flyRef={flyRef} controlsRef={controlsRef} reducedMotion={reducedMotion} isTabVisible={isTabVisible} initialFocus={initialFocus}/>
    </Canvas>
  </div></WorldCanvasErrorBoundary>;
});
