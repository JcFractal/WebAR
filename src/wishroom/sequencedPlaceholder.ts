import * as THREE from 'three';
import type { SceneVariantId } from './templates/types.ts';

export interface SequencedLoveLetterScene {
  root: THREE.Group;
  /** Separate clips driven by AnimationSequencer (one-shot reveal + independent loops). */
  clips: THREE.AnimationClip[];
  /** Single looping clip baked specifically for iPhone Quick Look USDZ export. */
  quickLookClip: THREE.AnimationClip;
  textMesh: THREE.Mesh;
}

const EPS = 0.001;

function sampleTimes(duration: number, fps: number): number[] {
  const steps = Math.max(2, Math.round(duration * fps));
  const times: number[] = [];
  for (let i = 0; i <= steps; i++) times.push(Number(((i / steps) * duration).toFixed(4)));
  return times;
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function vec3Track(
  name: string,
  prop: 'position' | 'scale',
  times: number[],
  fn: (t: number) => [number, number, number],
): THREE.VectorKeyframeTrack {
  const values: number[] = [];
  for (const t of times) {
    const [x, y, z] = fn(t);
    values.push(x, y, z);
  }
  return new THREE.VectorKeyframeTrack(`${name}.${prop}`, times, values);
}

function quatTrack(name: string, times: number[], fn: (t: number) => THREE.Euler): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  for (const t of times) {
    q.setFromEuler(fn(t));
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values);
}

function makeButterfly(
  id: string,
  wingMat: THREE.MeshStandardMaterial,
  goldMat: THREE.MeshStandardMaterial,
  scale = 1,
): { root: THREE.Group; leftName: string; rightName: string } {
  const root = new THREE.Group();
  root.name = id;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.003 * scale, 0.02 * scale, 4, 8), goldMat);
  body.rotation.x = Math.PI / 2;
  root.add(body);

  const upperWing = new THREE.Shape();
  upperWing.moveTo(0, 0);
  upperWing.lineTo(0.036 * scale, 0.024 * scale);
  upperWing.lineTo(0.028 * scale, -0.012 * scale);
  upperWing.lineTo(0, -0.016 * scale);
  upperWing.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(upperWing, { depth: 0.0014, bevelEnabled: false });
  wingGeo.rotateX(-Math.PI / 2);

  const leftName = `${id}_WingL`;
  const leftPivot = new THREE.Group();
  leftPivot.name = leftName;
  const leftMesh = new THREE.Mesh(wingGeo, wingMat);
  leftMesh.scale.x = -1;
  // Flip back to positive scale by rotating instead of negative scale (USDZ safe!)
  leftMesh.scale.set(1, 1, 1);
  leftMesh.rotation.y = Math.PI;
  leftPivot.add(leftMesh);
  root.add(leftPivot);

  const rightName = `${id}_WingR`;
  const rightPivot = new THREE.Group();
  rightPivot.name = rightName;
  const rightMesh = new THREE.Mesh(wingGeo, wingMat);
  rightPivot.add(rightMesh);
  root.add(rightPivot);

  return { root, leftName, rightName };
}

/**
 * Builds The Love Letter placeholder scene with coordinated multi-clip sequencing:
 * - EnvelopeReveal (once-hold): opens flap, lifts wax seal, raises LetterTextSurface to a steady readable pose
 * - RoseBloom (once-hold): blooms origami petals and holds open
 * - ButterflyFlight (loop): burgundy monarch(s) continuously orbit with independent wing rotations
 * - GoldShimmer (loop): gentle champagne-gold facet shimmer
 * Plus a single baked Quick Look looping clip for iPhone AR parity.
 */
export function buildSequencedLoveLetter(
  textTexture: THREE.Texture,
  variant: SceneVariantId = 'standard',
): SequencedLoveLetterScene {
  const root = new THREE.Group();
  root.name = variant === 'grand' ? 'LoveLetterGrand' : 'LoveLetterStandard';

  const burgundyMat = new THREE.MeshStandardMaterial({ color: 0x6b162e, roughness: 0.72, metalness: 0.06 });
  const blushMat = new THREE.MeshStandardMaterial({ color: 0x9c2848, roughness: 0.65, metalness: 0.05 });
  const ivoryMat = new THREE.MeshStandardMaterial({ color: 0xfbf6ed, roughness: 0.84, metalness: 0.02 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4ae5c, roughness: 0.28, metalness: 0.86 });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x2f5940, roughness: 0.78, metalness: 0.04 });
  const monarchMat = new THREE.MeshStandardMaterial({ color: 0x7e1c38, roughness: 0.52, metalness: 0.14 });
  const textMat = new THREE.MeshStandardMaterial({ map: textTexture, roughness: 0.84, metalness: 0.02 });

  // Envelope
  const envW = 0.27;
  const envH = 0.175;
  const envD = 0.022;
  const envGroup = new THREE.Group();
  envGroup.name = 'EnvelopeGroup';
  envGroup.position.set(0, envH / 2, 0);
  root.add(envGroup);

  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(envW, envH, 0.005), burgundyMat);
  backPanel.position.z = -envD / 2;
  envGroup.add(backPanel);

  const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(envW, envH * 0.84, 0.005), burgundyMat);
  frontPanel.position.set(0, -envH * 0.08, envD / 2);
  envGroup.add(frontPanel);

  const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(envW + 0.004, 0.005, envD + 0.004), goldMat);
  baseTrim.position.y = -envH / 2;
  envGroup.add(baseTrim);

  // Hinged flap
  const flapPivot = new THREE.Group();
  flapPivot.name = 'EnvelopeFlapPivot';
  flapPivot.position.set(0, envH / 2, -envD / 2 + 0.003);
  envGroup.add(flapPivot);

  const flapShape = new THREE.Shape();
  flapShape.moveTo(-envW / 2, 0);
  flapShape.lineTo(envW / 2, 0);
  flapShape.lineTo(0, -envH * 0.56);
  flapShape.closePath();
  const flapMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(flapShape, { depth: 0.003, bevelEnabled: false }), blushMat);
  flapPivot.add(flapMesh);

  // Wax seal
  const waxSeal = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.025, 0.007, 24), goldMat);
  waxSeal.name = 'WaxSeal';
  waxSeal.rotation.x = Math.PI / 2;
  waxSeal.position.set(0, 0.006, envD / 2 + 0.006);
  envGroup.add(waxSeal);

  // Rising personalized letter card
  const letterGroup = new THREE.Group();
  letterGroup.name = 'LetterCard';
  letterGroup.position.set(0, 0.09, 0);
  root.add(letterGroup);

  const cardBoard = new THREE.Mesh(new THREE.BoxGeometry(0.228, 0.228, 0.004), ivoryMat);
  letterGroup.add(cardBoard);

  const textMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.214, 0.214), textMat);
  textMesh.name = 'LetterTextSurface';
  textMesh.position.z = 0.0028;
  letterGroup.add(textMesh);

  // Origami rose
  const roseRoot = new THREE.Group();
  roseRoot.name = 'RoseRoot';
  roseRoot.position.set(-0.088, 0.015, 0.045);
  roseRoot.scale.setScalar(EPS);
  root.add(roseRoot);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0055, 0.14, 10), stemMat);
  stem.position.y = 0.07;
  roseRoot.add(stem);

  const roseHead = new THREE.Group();
  roseHead.name = 'RoseHead';
  roseHead.position.y = 0.145;
  roseRoot.add(roseHead);

  const petalCount = 6;
  for (let i = 0; i < petalCount; i++) {
    const pivot = new THREE.Group();
    pivot.name = `PetalPivot_${i}`;
    pivot.rotation.y = (i / petalCount) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.036, 0.004), i % 2 === 0 ? burgundyMat : blushMat);
    petal.position.set(0, 0.018, 0.012);
    pivot.add(petal);
    roseHead.add(pivot);
  }

  // Butterflies (1 for Standard, 2 for Grand)
  const butterflyCount = variant === 'grand' ? 2 : 1;
  const butterflies: Array<{ id: string; leftName: string; rightName: string }> = [];
  for (let i = 0; i < butterflyCount; i++) {
    const id = i === 0 ? 'ButterflyPrimary' : 'ButterflyCompanion';
    const b = makeButterfly(id, monarchMat, goldMat, i === 0 ? 1.05 : 0.85);
    b.root.position.set(i === 0 ? 0.08 : -0.1, 0.16, 0.04);
    b.root.scale.setScalar(EPS);
    root.add(b.root);
    butterflies.push({ id, leftName: b.leftName, rightName: b.rightName });
  }

  // Floating champagne-gold particles
  const particleCount = variant === 'grand' ? 10 : 6;
  const particleGeo = new THREE.OctahedronGeometry(0.0055, 0);
  const particleBases: Array<[number, number, number]> = [];
  for (let i = 0; i < particleCount; i++) {
    const ang = (i / particleCount) * Math.PI * 2;
    const rad = 0.14 + (i % 3) * 0.035;
    const base: [number, number, number] = [Math.cos(ang) * rad, 0.12 + (i % 4) * 0.055, Math.sin(ang) * 0.09];
    particleBases.push(base);
    const p = new THREE.Mesh(particleGeo, goldMat);
    p.name = `GoldParticle_${i}`;
    p.position.set(...base);
    p.scale.setScalar(EPS);
    root.add(p);
  }

  // --- Clip 1: EnvelopeReveal (one-shot, 2.8s, holds steady & readable at end) ---
  const envTimes = sampleTimes(2.8, 15);
  const envTracks: THREE.KeyframeTrack[] = [
    vec3Track('WaxSeal', 'scale', envTimes, (t) => {
      const s = Math.max(EPS, 1 - smoothstep(0.05, 0.55, t));
      return [s, s, s];
    }),
    quatTrack('EnvelopeFlapPivot', envTimes, (t) => {
      const open = smoothstep(0.35, 1.35, t);
      return new THREE.Euler(-open * Math.PI * 0.88, 0, 0);
    }),
    vec3Track('LetterCard', 'position', envTimes, (t) => {
      const rise = smoothstep(1.0, 2.55, t);
      return [0, 0.092 + rise * 0.145, 0.006 * rise];
    }),
    quatTrack('LetterCard', envTimes, (t) => {
      const rise = smoothstep(1.0, 2.55, t);
      return new THREE.Euler(-0.06 * rise, 0, 0);
    }),
  ];
  const envelopeClip = new THREE.AnimationClip('EnvelopeReveal', 2.8, envTracks);

  // --- Clip 2: RoseBloom (one-shot, 2.4s, holds full bloom) ---
  const roseTimes = sampleTimes(2.4, 15);
  const roseTracks: THREE.KeyframeTrack[] = [
    vec3Track('RoseRoot', 'scale', roseTimes, (t) => {
      const s = Math.max(EPS, smoothstep(0, 1.1, t));
      return [s, s, s];
    }),
  ];
  for (let i = 0; i < petalCount; i++) {
    const yaw = (i / petalCount) * Math.PI * 2;
    roseTracks.push(
      quatTrack(`PetalPivot_${i}`, roseTimes, (t) => {
        const bloom = smoothstep(0.65, 2.2, t);
        return new THREE.Euler(bloom * 0.82, yaw, 0, 'YXZ');
      }),
    );
  }
  const roseClip = new THREE.AnimationClip('RoseBloom', 2.4, roseTracks);

  // --- Clip 3: ButterflyFlight (continuous loop, 6.0s) ---
  const bDur = 6.0;
  const bTimes = sampleTimes(bDur, 24);
  const bTracks: THREE.KeyframeTrack[] = [];
  butterflies.forEach((b, idx) => {
    const phase = idx * Math.PI;
    const flapHz = idx === 0 ? 3.5 : 4.0;
    bTracks.push(
      vec3Track(b.id, 'scale', [0, bDur], () => [1, 1, 1]),
      vec3Track(b.id, 'position', bTimes, (t) => {
        const a = (t / bDur) * Math.PI * 2 + phase;
        const r = idx === 0 ? 0.145 : 0.18;
        const x = Math.cos(a) * r;
        const y = (idx === 0 ? 0.27 : 0.31) + Math.sin(a * 2) * 0.032;
        const z = 0.035 + Math.sin(a) * 0.085;
        return [x, y, z];
      }),
      quatTrack(b.id, bTimes, (t) => {
        const a = (t / bDur) * Math.PI * 2 + phase;
        return new THREE.Euler(0.18, -a + Math.PI / 2, Math.sin(a * 2) * 0.12);
      }),
      quatTrack(b.leftName, bTimes, (t) => {
        const flap = Math.sin(t * Math.PI * 2 * flapHz) * THREE.MathUtils.degToRad(50);
        return new THREE.Euler(0, 0, -flap);
      }),
      quatTrack(b.rightName, bTimes, (t) => {
        const flap = Math.sin(t * Math.PI * 2 * flapHz) * THREE.MathUtils.degToRad(50);
        return new THREE.Euler(0, 0, flap);
      }),
    );
  });
  const butterflyClip = new THREE.AnimationClip('ButterflyFlight', bDur, bTracks);

  // --- Clip 4: GoldShimmer (continuous loop, 5.0s) ---
  const gDur = 5.0;
  const gTimes = sampleTimes(gDur, 10);
  const gTracks: THREE.KeyframeTrack[] = [];
  particleBases.forEach((base, i) => {
    const ph = (i / particleCount) * Math.PI * 2;
    gTracks.push(
      vec3Track(`GoldParticle_${i}`, 'position', gTimes, (t) => {
        const a = (t / gDur) * Math.PI * 2 + ph;
        return [base[0] + Math.sin(a) * 0.012, base[1] + Math.cos(a) * 0.022, base[2] + Math.sin(a * 2) * 0.008];
      }),
      vec3Track(`GoldParticle_${i}`, 'scale', gTimes, (t) => {
        const a = (t / gDur) * Math.PI * 2 + ph;
        const s = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(a));
        return [s, s, s];
      }),
    );
  });
  const shimmerClip = new THREE.AnimationClip('GoldShimmer', gDur, gTracks);

  // --- Baked Quick Look Clip (14s single loop: reveal -> long steady hold -> close cleanly) ---
  const qlDur = 14.0;
  const qlSlow = sampleTimes(qlDur, 10);
  const qlFast = sampleTimes(qlDur, 20);
  const qlTracks: THREE.KeyframeTrack[] = [
    vec3Track('WaxSeal', 'scale', qlSlow, (t) => {
      const s = Math.max(EPS, 1 - smoothstep(0.1, 0.7, t) + smoothstep(13.1, 13.8, t));
      return [s, s, s];
    }),
    quatTrack('EnvelopeFlapPivot', qlSlow, (t) => {
      const open = smoothstep(0.4, 1.5, t) * (1 - smoothstep(12.6, 13.6, t));
      return new THREE.Euler(-open * Math.PI * 0.88, 0, 0);
    }),
    vec3Track('LetterCard', 'position', qlSlow, (t) => {
      const rise = smoothstep(1.1, 2.6, t) * (1 - smoothstep(12.0, 13.0, t));
      return [0, 0.092 + rise * 0.145, 0.006 * rise];
    }),
    vec3Track('RoseRoot', 'scale', qlSlow, (t) => {
      const s = Math.max(EPS, smoothstep(1.0, 2.2, t) * (1 - smoothstep(12.3, 13.3, t)));
      return [s, s, s];
    }),
  ];
  for (let i = 0; i < petalCount; i++) {
    const yaw = (i / petalCount) * Math.PI * 2;
    qlTracks.push(
      quatTrack(`PetalPivot_${i}`, qlSlow, (t) => {
        const bloom = smoothstep(1.6, 3.0, t) * (1 - smoothstep(12.0, 13.0, t));
        return new THREE.Euler(bloom * 0.82, yaw, 0, 'YXZ');
      }),
    );
  }
  butterflies.forEach((b, idx) => {
    const phase = idx * Math.PI;
    const flapHz = 3.5;
    qlTracks.push(
      vec3Track(b.id, 'scale', qlSlow, (t) => {
        const s = Math.max(EPS, smoothstep(1.5, 2.3, t) * (1 - smoothstep(12.4, 13.2, t)));
        return [s, s, s];
      }),
      vec3Track(b.id, 'position', qlFast, (t) => {
        const a = (t / qlDur) * Math.PI * 4 + phase;
        const r = idx === 0 ? 0.145 : 0.18;
        return [Math.cos(a) * r, (idx === 0 ? 0.27 : 0.31) + Math.sin(a * 2) * 0.03, 0.035 + Math.sin(a) * 0.085];
      }),
      quatTrack(b.leftName, qlFast, (t) => new THREE.Euler(0, 0, -Math.sin(t * Math.PI * 2 * flapHz) * THREE.MathUtils.degToRad(50))),
      quatTrack(b.rightName, qlFast, (t) => new THREE.Euler(0, 0, Math.sin(t * Math.PI * 2 * flapHz) * THREE.MathUtils.degToRad(50))),
    );
  });
  particleBases.forEach((_base, i) => {
    const ph = (i / particleCount) * Math.PI * 2;
    qlTracks.push(
      vec3Track(`GoldParticle_${i}`, 'scale', qlSlow, (t) => {
        const show = smoothstep(1.8, 2.6, t) * (1 - smoothstep(12.2, 13.0, t));
        const s = Math.max(EPS, show * (0.65 + 0.35 * Math.sin((t / qlDur) * Math.PI * 4 + ph)));
        return [s, s, s];
      }),
    );
  });
  const quickLookClip = new THREE.AnimationClip('LoveLetterQuickLook', qlDur, qlTracks);

  return {
    root,
    clips: [envelopeClip, roseClip, butterflyClip, shimmerClip],
    quickLookClip,
    textMesh,
  };
}
