import * as THREE from 'three';

export const PLACEHOLDER_DURATION_SECONDS = 12;
export const PLACEHOLDER_FPS = 30;
export const TEXT_SURFACE_NAMES = ['LetterTextSurface', 'CardTextSurface', 'TextSurface'] as const;

export interface PlaceholderCard {
  root: THREE.Group;
  clips: THREE.AnimationClip[];
  textMesh: THREE.Mesh;
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Envelope open envelope (0 closed -> 1 open -> 0 closed) for a clean Quick Look loop. */
function openPhase(t: number): number {
  if (t < 0.6) return 0;
  if (t < 2.2) return smoothstep(0.6, 2.2, t);
  if (t < 10.4) return 1;
  if (t < 11.7) return 1 - smoothstep(10.4, 11.7, t);
  return 0;
}

function buildSampleTimes(duration: number, fps: number): number[] {
  const count = Math.round(duration * fps);
  const times: number[] = [];
  for (let i = 0; i <= count; i++) times.push(Number((i / fps).toFixed(4)));
  return times;
}

function quatTrack(nodeName: string, times: number[], eulerAt: (t: number) => THREE.Euler): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  for (const t of times) {
    q.setFromEuler(eulerAt(t));
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values);
}

function vec3Track(
  nodeName: string,
  property: 'position' | 'scale',
  times: number[],
  vecAt: (t: number) => [number, number, number],
): THREE.VectorKeyframeTrack {
  const values: number[] = [];
  for (const t of times) {
    const [x, y, z] = vecAt(t);
    values.push(x, y, z);
  }
  return new THREE.VectorKeyframeTrack(`${nodeName}.${property}`, times, values);
}

function makeWingGeometry(side: 1 | -1): THREE.BufferGeometry {
  // Simple folded origami butterfly wing anchored at X = 0 (inner hinge edge)
  const s = side;
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array([
    // Upper forewing (front + back via thin extruded feel or double triangles)
    0, 0, 0.008,
    s * 0.032, 0.004, 0.024,
    s * 0.024, 0.002, -0.002,
    // Lower hindwing
    0, 0, 0.002,
    s * 0.024, 0.002, -0.002,
    s * 0.018, -0.002, -0.022,
    // Back faces (explicit geometry so Quick Look never culls the underside)
    0, -0.001, 0.008,
    s * 0.024, 0.001, -0.002,
    s * 0.032, 0.003, 0.024,
    0, -0.001, 0.002,
    s * 0.018, -0.003, -0.022,
    s * 0.024, 0.001, -0.002,
  ]);
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a procedural placeholder for "The Love Letter" using ONLY rigid hierarchical transforms
 * (position / quaternion / scale, no skinning, no morphs, no zero/negative scales) so the exact
 * same scene works on Desktop, Android WebXR, and iPhone Quick Look USDZExporter.
 */
export function buildPlaceholderLoveLetter(textTexture: THREE.Texture): PlaceholderCard {
  const root = new THREE.Group();
  root.name = 'LoveLetterRoot';

  // Materials (MeshStandardMaterial only for clean PBR + USDZ export)
  const burgundyPaper = new THREE.MeshStandardMaterial({ color: 0x6f1730, roughness: 0.84, metalness: 0.04 });
  const burgundyDark = new THREE.MeshStandardMaterial({ color: 0x521023, roughness: 0.88, metalness: 0.04 });
  const goldFoil = new THREE.MeshStandardMaterial({ color: 0xd9ad4b, roughness: 0.28, metalness: 0.85 });
  const rosePetal = new THREE.MeshStandardMaterial({ color: 0xc92a49, roughness: 0.72, metalness: 0.04 });
  const stemGreen = new THREE.MeshStandardMaterial({ color: 0x2e6b45, roughness: 0.8, metalness: 0.02 });
  const wingCrimson = new THREE.MeshStandardMaterial({ color: 0xe64865, roughness: 0.55, metalness: 0.15 });
  const cardBacking = new THREE.MeshStandardMaterial({ color: 0xf4e8d2, roughness: 0.85, metalness: 0.02 });
  const letterFace = new THREE.MeshStandardMaterial({ map: textTexture, roughness: 0.82, metalness: 0.02 });

  // Envelope body resting on Y = 0 (tabletop scale: 0.26 m wide)
  const envelopeGroup = new THREE.Group();
  envelopeGroup.name = 'EnvelopeGroup';
  envelopeGroup.position.set(0, 0.085, 0);
  root.add(envelopeGroup);

  const envBack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.17, 0.008), burgundyDark);
  envBack.name = 'EnvelopeBack';
  envBack.position.set(0, 0, -0.008);
  envelopeGroup.add(envBack);

  const envFront = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.125, 0.008), burgundyPaper);
  envFront.name = 'EnvelopeFront';
  envFront.position.set(0, -0.0225, 0.008);
  envelopeGroup.add(envFront);

  // Hinged top flap pivot at top edge of envelope back (y = +0.085)
  const flapPivot = new THREE.Group();
  flapPivot.name = 'EnvelopeFlapPivot';
  flapPivot.position.set(0, 0.085, -0.003);
  envelopeGroup.add(flapPivot);

  const flapMesh = new THREE.Mesh(new THREE.BoxGeometry(0.256, 0.095, 0.005), burgundyPaper);
  flapMesh.name = 'EnvelopeFlap';
  flapMesh.position.set(0, -0.0475, 0.011);
  flapPivot.add(flapMesh);

  // Gold wax seal on flap
  const waxSeal = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.006, 20), goldFoil);
  waxSeal.name = 'WaxSeal';
  waxSeal.rotation.x = Math.PI / 2;
  waxSeal.position.set(0, -0.085, 0.016);
  flapPivot.add(waxSeal);

  // Rising Letter Card with personalized CanvasTexture on named mesh `LetterTextSurface`
  const letterCard = new THREE.Group();
  letterCard.name = 'LetterCard';
  letterCard.position.set(0, 0.0, 0.0);
  envelopeGroup.add(letterCard);

  const cardBoard = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.21, 0.004), cardBacking);
  cardBoard.name = 'LetterCardBoard';
  letterCard.add(cardBoard);

  const textMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.202, 0.202), letterFace);
  textMesh.name = TEXT_SURFACE_NAMES[0];
  textMesh.position.set(0, 0, 0.0025);
  letterCard.add(textMesh);

  // Blooming placeholder paper rose (left side of envelope)
  const roseRoot = new THREE.Group();
  roseRoot.name = 'RoseRoot';
  roseRoot.position.set(-0.085, 0.055, 0.028);
  envelopeGroup.add(roseRoot);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0045, 0.09, 8), stemGreen);
  stem.name = 'RoseStem';
  stem.position.set(0, 0.045, 0);
  roseRoot.add(stem);

  const roseHead = new THREE.Group();
  roseHead.name = 'RoseHead';
  roseHead.position.set(0, 0.09, 0);
  roseRoot.add(roseHead);

  const roseCenter = new THREE.Mesh(new THREE.OctahedronGeometry(0.012, 0), rosePetal);
  roseCenter.name = 'RoseCenter';
  roseHead.add(roseCenter);

  const petalCount = 6;
  for (let i = 0; i < petalCount; i++) {
    const yawGroup = new THREE.Group();
    yawGroup.name = `PetalRing_${i}`;
    yawGroup.rotation.y = (i / petalCount) * Math.PI * 2;
    roseHead.add(yawGroup);

    const petalPivot = new THREE.Group();
    petalPivot.name = `PetalPivot_${i}`;
    yawGroup.add(petalPivot);

    const petal = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.032, 0.003), rosePetal);
    petal.name = `Petal_${i}`;
    petal.position.set(0, 0.016, 0.008);
    petalPivot.add(petal);
  }

  // Hierarchical Origami Butterfly: parent flight path + independent left/right wing pivots
  const butterflyRoot = new THREE.Group();
  butterflyRoot.name = 'ButterflyRoot';
  butterflyRoot.position.set(0.08, 0.14, 0.04);
  root.add(butterflyRoot);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 0.032), goldFoil);
  body.name = 'ButterflyBody';
  butterflyRoot.add(body);

  const wingLeftPivot = new THREE.Group();
  wingLeftPivot.name = 'WingLeftPivot';
  wingLeftPivot.position.set(-0.003, 0, 0);
  butterflyRoot.add(wingLeftPivot);

  const wingLeft = new THREE.Mesh(makeWingGeometry(-1), wingCrimson);
  wingLeft.name = 'WingLeft';
  wingLeftPivot.add(wingLeft);

  const wingRightPivot = new THREE.Group();
  wingRightPivot.name = 'WingRightPivot';
  wingRightPivot.position.set(0.003, 0, 0);
  butterflyRoot.add(wingRightPivot);

  const wingRight = new THREE.Mesh(makeWingGeometry(1), wingCrimson);
  wingRight.name = 'WingRight';
  wingRightPivot.add(wingRight);

  // Floating gold low-poly particles (USDZ-safe meshes, not THREE.Points)
  const particleCount = 8;
  const particleGeom = new THREE.OctahedronGeometry(0.0055, 0);
  for (let i = 0; i < particleCount; i++) {
    const p = new THREE.Mesh(particleGeom, goldFoil);
    p.name = `GoldParticle_${i}`;
    root.add(p);
  }

  // Keyframe tracks: 24 fps for fast butterfly wings/flight, 10 fps for smooth envelope/card/rose/particles.
  const fastTimes = buildSampleTimes(PLACEHOLDER_DURATION_SECONDS, 24);
  const smoothTimes = buildSampleTimes(PLACEHOLDER_DURATION_SECONDS, 10);
  const tracks: THREE.KeyframeTrack[] = [];

  // 1. Envelope flap opens backward
  tracks.push(
    quatTrack('EnvelopeFlapPivot', smoothTimes, (t) => {
      const p = openPhase(t);
      return new THREE.Euler(-p * THREE.MathUtils.degToRad(132), 0, 0);
    }),
  );

  // 2. Wax seal scales down slightly & pops off when flap opens
  tracks.push(
    vec3Track('WaxSeal', 'scale', smoothTimes, (t) => {
      const s = 1 - openPhase(t) * 0.25;
      return [s, s, s];
    }),
  );

  // 3. Letter card rises out of the envelope & tilts gently toward viewer
  tracks.push(
    vec3Track('LetterCard', 'position', smoothTimes, (t) => {
      const rise = smoothstep(1.3, 3.0, t) * (1 - smoothstep(10.0, 11.3, t));
      return [0, -0.015 + rise * 0.165, 0.002 + rise * 0.018];
    }),
  );
  tracks.push(
    vec3Track('LetterCard', 'scale', smoothTimes, (t) => {
      const rise = smoothstep(1.2, 2.8, t) * (1 - smoothstep(10.0, 11.4, t));
      const s = 0.72 + rise * 0.28;
      return [s, s, 1];
    }),
  );

  // 4. Rose grows & petals bloom outward
  tracks.push(
    vec3Track('RoseRoot', 'scale', smoothTimes, (t) => {
      const grow = smoothstep(1.4, 3.4, t) * (1 - smoothstep(10.2, 11.5, t));
      const s = 0.001 + grow * 0.999; // never 0 (USDZ singular matrix guard)
      return [s, s, s];
    }),
  );
  for (let i = 0; i < petalCount; i++) {
    tracks.push(
      quatTrack(`PetalPivot_${i}`, smoothTimes, (t) => {
        const bloom = smoothstep(2.0 + i * 0.1, 4.0 + i * 0.1, t) * (1 - smoothstep(10.0, 11.2, t));
        return new THREE.Euler(THREE.MathUtils.degToRad(10 + bloom * 56), 0, 0);
      }),
    );
  }

  // 5. Hierarchical Origami Butterfly: parent curved flight path + independent wing flapping
  tracks.push(
    vec3Track('ButterflyRoot', 'position', fastTimes, (t) => {
      const active = smoothstep(1.6, 3.2, t) * (1 - smoothstep(10.2, 11.6, t));
      const angle = (t / PLACEHOLDER_DURATION_SECONDS) * Math.PI * 2;
      const radius = 0.11 * active;
      const x = 0.03 + Math.cos(angle) * radius;
      const y = 0.12 + active * 0.17 + Math.sin(angle * 2) * 0.028 * active;
      const z = 0.03 + Math.sin(angle) * 0.075 * active;
      return [x, y, z];
    }),
  );
  tracks.push(
    quatTrack('ButterflyRoot', fastTimes, (t) => {
      const angle = (t / PLACEHOLDER_DURATION_SECONDS) * Math.PI * 2;
      const yaw = -angle;
      const pitch = Math.cos(angle * 2) * 0.22;
      const bank = Math.sin(angle) * 0.3;
      return new THREE.Euler(pitch, yaw, bank, 'YXZ');
    }),
  );
  tracks.push(
    vec3Track('ButterflyRoot', 'scale', smoothTimes, (t) => {
      const s = 0.001 + smoothstep(1.5, 2.5, t) * (1 - smoothstep(10.5, 11.6, t)) * 0.999;
      return [s, s, s];
    }),
  );

  // Independent wing rotations (child pivots under ButterflyRoot)
  const flapFreqHz = 3.5;
  tracks.push(
    quatTrack('WingLeftPivot', fastTimes, (t) => {
      const flap = Math.sin(t * Math.PI * 2 * flapFreqHz) * THREE.MathUtils.degToRad(52);
      return new THREE.Euler(0, 0, -flap);
    }),
  );
  tracks.push(
    quatTrack('WingRightPivot', fastTimes, (t) => {
      const flap = Math.sin(t * Math.PI * 2 * flapFreqHz) * THREE.MathUtils.degToRad(52);
      return new THREE.Euler(0, 0, flap);
    }),
  );

  // 6. Floating gold diamond particles (baked rigid transforms)
  for (let i = 0; i < particleCount; i++) {
    const seedAngle = (i / particleCount) * Math.PI * 2;
    const baseRadius = 0.09 + (i % 3) * 0.045;
    tracks.push(
      vec3Track(`GoldParticle_${i}`, 'position', smoothTimes, (t) => {
        const phase = (t / PLACEHOLDER_DURATION_SECONDS + i / particleCount) % 1;
        const a = seedAngle + phase * Math.PI * 1.5;
        return [Math.cos(a) * baseRadius, 0.08 + phase * 0.26, Math.sin(a) * (baseRadius * 0.7)];
      }),
    );
    tracks.push(
      quatTrack(`GoldParticle_${i}`, smoothTimes, (t) => new THREE.Euler(t * 1.2 + i, t * 2.1 + i, 0)),
    );
    tracks.push(
      vec3Track(`GoldParticle_${i}`, 'scale', smoothTimes, (t) => {
        const active = smoothstep(1.4, 2.6, t) * (1 - smoothstep(10.3, 11.6, t));
        const pulse = 0.65 + 0.35 * Math.sin(t * 3 + i * 1.3);
        const s = 0.001 + active * pulse * 0.999;
        return [s, s, s];
      }),
    );
  }

  const clip = new THREE.AnimationClip('LoveLetterSequence', PLACEHOLDER_DURATION_SECONDS, tracks);
  return { root, clips: [clip], textMesh };
}
