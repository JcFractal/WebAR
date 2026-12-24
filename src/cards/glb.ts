import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { TEXT_SURFACE_NAMES } from './placeholder.ts';

export interface SceneReport {
  nodeCount: number;
  meshCount: number;
  triangleCount: number;
  clipCount: number;
  clipNames: string[];
  clipDuration: number;
  trackCount: number;
  supportedTracks: number;
  unsupportedTracks: string[];
  hasSkinnedMesh: boolean;
  hasMorphTargets: boolean;
  hasNegativeScale: boolean;
  hasZeroScale: boolean;
  nonStandardMaterials: string[];
  textSurfaceMesh: string | null;
  bounds: { width: number; height: number; depth: number };
  warnings: string[];
}

export interface LoadedGlb {
  root: THREE.Group;
  clips: THREE.AnimationClip[];
  name: string;
  bytes: number;
}

const SUPPORTED_PROPS = new Set(['position', 'quaternion', 'scale']);

export function findTextSurfaceMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  const seen = new Set<THREE.Mesh>();
  const targets = new Set<string>(TEXT_SURFACE_NAMES.map((n) => n.toLowerCase()));
  root.traverse((obj) => {
    if (!targets.has(obj.name.toLowerCase())) return;
    if (obj instanceof THREE.Mesh) {
      if (!seen.has(obj)) {
        seen.add(obj);
        meshes.push(obj);
      }
    } else {
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh && !seen.has(child)) {
          seen.add(child);
          meshes.push(child);
        }
      });
    }
  });
  return meshes;
}

export function findTextSurfaceMesh(root: THREE.Object3D): THREE.Mesh | null {
  return findTextSurfaceMeshes(root)[0] ?? null;
}

/**
 * Inspects a Three.js scene + clips for cross-platform compatibility (Android WebXR + iOS USDZExporter).
 */
export function inspectScene(root: THREE.Object3D, clips: THREE.AnimationClip[]): SceneReport {
  let nodeCount = 0;
  let meshCount = 0;
  let triangleCount = 0;
  let hasSkinnedMesh = false;
  let hasMorphTargets = false;
  let hasNegativeScale = false;
  let hasZeroScale = false;
  const nonStandard = new Set<string>();

  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    nodeCount++;
    if (obj.scale.x < 0 || obj.scale.y < 0 || obj.scale.z < 0) hasNegativeScale = true;
    if (obj.scale.x === 0 || obj.scale.y === 0 || obj.scale.z === 0) hasZeroScale = true;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) hasSkinnedMesh = true;
    if (obj instanceof THREE.Mesh) {
      meshCount++;
      const geom = obj.geometry;
      if (geom.morphAttributes && Object.keys(geom.morphAttributes).length > 0) hasMorphTargets = true;
      if (geom.index) triangleCount += Math.floor(geom.index.count / 3);
      else if (geom.attributes.position) triangleCount += Math.floor(geom.attributes.position.count / 3);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) nonStandard.add(m.type);
      }
    }
  });

  let trackCount = 0;
  let supportedTracks = 0;
  const unsupportedTracks: string[] = [];
  let clipDuration = 0;
  const clipNames: string[] = [];

  for (const clip of clips) {
    clipNames.push(clip.name || '(unnamed)');
    if (clip.duration > clipDuration) clipDuration = clip.duration;
    for (const track of clip.tracks) {
      trackCount++;
      const binding = THREE.PropertyBinding.parseTrackName(track.name);
      if (SUPPORTED_PROPS.has(binding.propertyName)) {
        supportedTracks++;
      } else {
        unsupportedTracks.push(track.name);
      }
      if (binding.propertyName === 'scale') {
        for (let i = 0; i < track.values.length; i++) {
          const v = track.values[i];
          if (v < 0) hasNegativeScale = true;
          if (v === 0) hasZeroScale = true;
        }
      }
    }
  }

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  if (!box.isEmpty()) box.getSize(size);

  const textMesh = findTextSurfaceMesh(root);
  const warnings: string[] = [];
  if (hasSkinnedMesh) warnings.push('SkinnedMesh detected: Three.js USDZExporter does not export skeletal skinning; use parent-child rigid object transforms.');
  if (hasMorphTargets) warnings.push('Morph targets (shape keys) detected: USDZExporter skips morphs on iPhone Quick Look.');
  if (hasNegativeScale) warnings.push('Negative scale detected: USDZ does not support negative scales (apply scale in Blender with Ctrl+A).');
  if (hasZeroScale) warnings.push('Zero scale detected in rest pose or keyframes: use 0.001 instead of 0 to avoid singular USDZ matrices.');
  if (unsupportedTracks.length > 0) warnings.push(`${unsupportedTracks.length} non-TRS animation track(s) skipped by USDZExporter (only position/quaternion/scale export).`);
  if (nonStandard.size > 0) warnings.push(`Non-PBR materials (${[...nonStandard].join(', ')}): use Principled BSDF / MeshStandardMaterial for Quick Look.`);
  if (clips.length === 0) warnings.push('No animation clips found in this asset (static playback only).');
  if (!textMesh) warnings.push(`No "${TEXT_SURFACE_NAMES[0]}" mesh found: a floating personalized text card will be shown alongside your model.`);
  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim > 2.0) warnings.push(`Model is large (${maxDim.toFixed(2)} m): tabletop AR works best around 0.20–0.45 m.`);
  if (maxDim > 0 && maxDim < 0.02) warnings.push(`Model is very small (${(maxDim * 1000).toFixed(1)} mm): check Blender unit scale (1 unit = 1 m).`);

  return {
    nodeCount,
    meshCount,
    triangleCount,
    clipCount: clips.length,
    clipNames,
    clipDuration,
    trackCount,
    supportedTracks,
    unsupportedTracks,
    hasSkinnedMesh,
    hasMorphTargets,
    hasNegativeScale,
    hasZeroScale,
    nonStandardMaterials: [...nonStandard],
    textSurfaceMesh: textMesh ? textMesh.name : null,
    bounds: {
      width: Number(size.x.toFixed(3)),
      height: Number(size.y.toFixed(3)),
      depth: Number(size.z.toFixed(3)),
    },
    warnings,
  };
}

/** Loads a local self-contained .glb file via GLTFLoader without uploading it anywhere. */
export async function loadGlbFile(file: File): Promise<LoadedGlb> {
  const ext = file.name.toLowerCase();
  if (!ext.endsWith('.glb')) {
    throw new Error('Please choose a self-contained .glb file (separate .gltf + .bin files cannot be loaded from a single-file picker).');
  }
  const url = URL.createObjectURL(file);
  const loader = new GLTFLoader();
  try {
    const gltf = await loader.loadAsync(url);
    const root = new THREE.Group();
    root.name = 'CustomGlbRoot';
    root.add(gltf.scene);
    return {
      root,
      clips: gltf.animations ?? [],
      name: file.name,
      bytes: file.size,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Exports the current scene + clips to binary .glb so artists can inspect the placeholder reference in Blender. */
export async function exportSceneToGlb(root: THREE.Object3D, clips: THREE.AnimationClip[]): Promise<Blob> {
  const exporter = new GLTFExporter();
  const buffer = (await exporter.parseAsync(root, { binary: true, animations: clips })) as ArrayBuffer;
  return new Blob([buffer], { type: 'model/gltf-binary' });
}
