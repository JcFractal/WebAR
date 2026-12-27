# Wishroom — Paper Magic | Batch 07: The Cinematic Love Letter (V2) Production Handoff

**Collection:** Wishroom — Paper Magic Valentine's Collection  
**Production Pass:** Batch 07 (Versioned V2 — all Batch 01–06 deliverables preserved untouched)  
**Authoring Environment:** Blender 4.3.2 (`--background --factory-startup`, metric meters, Z-up → glTF Y-up)  
**Target Platforms:** Three.js / WebXR (Android), Apple Quick Look (iOS — physical iPhone validation pending)

---

## 1. Executive Summary & Artistic Direction

Batch 07 transforms the validated Batch 06 technical prototype into a choreographed 28-second miniature AR film unfolding inside the recipient's room, structured around a five-beat emotional progression:

> **Curiosity (0–5 s) → Anticipation (5–8 s) → Surprise (8–12 s) → Wonder (12–24 s) → Intimacy (24–28 s+)**

Rather than revealing objects uniformly in space or flying butterflies on mechanical circular rings, Batch 07 introduces:
1. **Living Procedural Butterfly Behavior (`07A`):** Irregular 64-bit Catmull-Rom spline paths, organic air turbulence, aerodynamic roll banking, climb/hover pitch, variable wingbeat cadence with brief gliding sails, precision soft landing onto the burgundy envelope's upper edge, calm resting wing breaths, and an immediate startled rapid-beat takeoff responding directly to the opening envelope flap.
2. **Organic Procedural Garden Growth (`07C`):** Pure rigid-transform growth animations (glTF/USDZ-safe, zero vertex deformation or shaders): vertical origami stem emergence with non-squashing sibling rose-head tracking, hinged sage leaf clusters unfolding from folded upright buds, full 15-petal Hero rose blooms, merged single-mesh peripheral roses, and sequential 4-segment champagne-gold botanical branches unfolding segment-by-segment.
3. **Art-Directed Luxury Spatial Sanctuary (`07D`):** A dominant, elevated personalized Love Letter (`1.08×` scale, unobstructed sightline, exact `LetterTextSurface` preserved) cradled by a dense overlapping bouquet of Burgundy, Dusty Blush, and Champagne Ivory origami roses, surrounded by asymmetrical stemmed floral clusters, towering golden arches, swirling monarchs, floating origami hearts, drifting petals, and subtle rear-perimeter 2.5D botanical silhouettes (`~2.28 m` wide in Standard; **`3.80 m` wide** in Grand).
4. **Cross-Platform Draw-Call Optimization (`07E`):** Despite adding more roses, stems, leaf clusters, and golden branches than Batch 06, Batch 07 **reduces draw calls by 16.5% in Standard (`436 → 364`) and 27.3% in Grand (`696 → 506`)** while keeping strictly **3 deduplicated embedded textures (`3.33 MB` GPU VRAM)** and `extensionsUsed: []`.

---

## 2. Storytelling Timeline & Future Audio Synchronization (`07F`)

Machine-readable cue manifest: [`Documentation/Wishroom_Cinematic_Timeline_V2.json`](file:///C:/Projects/Wishroom-Assets/Documentation/Wishroom_Cinematic_Timeline_V2.json)  
Updated modular scene manifest: [`Documentation/Wishroom_Scene_Manifest_V2.json`](file:///C:/Projects/Wishroom-Assets/Documentation/Wishroom_Scene_Manifest_V2.json)

| Cue ID | Emotional Act | Window (s) | Frame (30 fps) | Visual Beat & Future Audio Hook |
| :--- | :--- | :---: | :---: | :--- |
| `butterfly_arrival` | Curiosity | `0.00 – 5.00` | `0` | Solitary sealed burgundy envelope; hero butterfly enters upper-left on irregular descending arc. |
| `butterfly_landing` | Curiosity | `5.00 – 5.30` | `150` | Hero butterfly settles softly onto envelope upper rim (`+0.70 mm` clearance, zero penetration). |
| `butterfly_resting` | Anticipation | `5.00 – 8.00` | `150` | Quiet 3 s perch with gentle resting wing breaths; 3 innermost rosebuds subtly peek up (`5.6–7.8 s`). |
| `seal_release` | Surprise | `8.00 – 10.65` | `240` | Champagne-gold embossed wax seal pops off the flap tip and glides beside front-right base. |
| `envelope_opening` | Surprise | `8.20 – 11.40` | `246` | Flap creeps slowly (`8.20–8.75 s`) then opens to `-182°`, revealing dusty-blush inner liner. |
| `startled_butterfly_takeoff` | Surprise | `8.22 – 11.60` | `247` | Immediate startled upward-left rapid-beat escape (`+64.33 mm` above rim by `8.60 s` — zero flap collision) into wide flight. |
| `letter_reveal` | Awakening | `12.00 – 16.60` | `360` | Ivory letter slides vertically clear (`12.0–14.3 s`) and rotates `90°` upright into stable hero reading pose. |
| `first_rose_bloom` | Awakening | `12.60 – 18.00` | `378` | 6–7 central Hero 15-petal roses, unfolding sage leaf fans, ivory blossoms & gold sprigs bloom outward. |
| `garden_expansion` | Wonder | `18.00 – 21.50` | `540` | Asymmetrical middle clusters, stemmed roses & sequential 4-segment gold branches unfold; extra butterflies emerge. |
| `transformation_climax` | Wonder | `21.50 – 24.00` | `645` | Full 3.8 m crescendo: outer butterflies swoop, hearts rise, petals drift, rear 2.5D foliage emerges. |
| `final_reading_state` | Intimacy | `24.00 – 28.00` | `720` | Living enchanted paper garden holds serenely around rock-solid readable letter (`36.0 s` in QuickLook V2). |
| `ambient_loop_transition` | Intimacy | `28.00+` | `840` | Recommended Three.js swap/crossfade into seamless `8.0 s` `Wishroom_Valentine_*_Ambient_V2.glb`. |

> **Note:** No audio files are generated or embedded in Batch 07. Devin can subscribe directly to `Wishroom_Cinematic_Timeline_V2.json` cue timestamps against `AnimationAction.time` for future narration, music, and SFX.

---

## 3. Reusable Procedural Systems

### 3.1 Butterfly Flight Engine (`Scripts/butterfly_flight_engine.py`)
Reusable across future butterflies, birds, fairies, and flying characters via deterministic `FlightProfile` parameters (`seed`, `center`, `radius_x/y`, `z_min/z_max`, `num_waypoints`, `speed_variation`, `hover_strength`, `turbulence_amp/freq`, `beats_per_sec`, `beat_freq_var`, `glide_prob`, `max_bank_deg`, `bank_gain`, `pitch_gain`, `bob_amp_m`):
- **64-bit Kinematics:** All closed/open Catmull-Rom spline positions, velocities, and lateral accelerations are computed in 64-bit Python floats (`dt = 0.002`) to eliminate float32 finite-difference banking jitter.
- **Exact Periodic Phase Integration:** Instantaneous wingbeat cadence rises during climbs/hovers and relaxes into poised open-V glides (`+18°`) during gentle descents, then normalizes total phase over `[0, duration]` to an exact integer beat count (`0.000 mm / 0.000°` loop seam error!).
- **Three Preserved Standalone Variations (`Exports/GLB/`):**
  1. `Butterfly_Flight_Graceful_V2.glb` — Wide sweeping arcs, generous gliding moments (`glide_prob = 0.34`, `1.95 Hz` base). **Strongest romantic outer-layer profile.**
  2. `Butterfly_Flight_Curious_V2.glb` — Hovering inspection pauses, inward curiosity dips (`hover_strength = 0.62`, `2.35 Hz` base). **Selected for Hero Butterfly #1's envelope interaction.**
  3. `Butterfly_Flight_Energetic_V2.glb` — Lively altitude changes, nimble banking (`max_bank_deg = 34°`, `2.85 Hz` base). Used for high outer-perimeter sparkle in Grand.
  4. `Butterfly_Landing_Takeoff_V2.glb` — Standalone 14 s choreographed approach → rim landing → resting wing breaths → startled takeoff.

### 3.2 Procedural Garden Growth Engine (`Scripts/garden_growth_engine.py`)
Pure rigid TRS transform utilities (strictly `scale >= 0.0025`, zero negative scales, zero vertex/shader deformation):
- **Hero Rose Foil Consolidation (`merge_rose_petal_foil_children`):** Merges `<Petal>_Foil` into its sibling `<Petal>` mesh on each of the 15 petal pivots, cutting Hero Rose objects from **28 → 18** with zero visual or animation change.
- **Single-Mesh Peripheral Roses (`build_merged_peripheral_rose_mesh`):** Combines open-pose petals, foils, center, base, and sepals into one 4-material mesh (~4 draw calls, 1 animated node vs 15).
- **Non-Squashing Stemmed Rose Growth (`create_and_bake_stemmed_peripheral_rose`):** Parents `Stem` and `Head` as siblings under `StemRoseRoot`; `Stem` scales vertically from `Z = 0` while `Head` tracks the stem tip with strictly uniform scale (zero squash/shear), helical unfurl (`-34° → 0°`), and gentle overshoot settle into living breeze sway.
- **Articulated Unfolding Sage Leaves (`create_and_bake_unfolding_leaf_cluster`):** Local base hinges unfold folded leaves from upright bud posture (`+68°`) into graceful arched fans (`+10–18°`).
- **Sequential Golden Branches (`create_and_bake_sequential_gold_branch`):** 4 chained rigid gold twig/foil-leaf segments reveal sequentially (`+0.42 s` stagger) from curled posture into airy shimmering arches.

---

## 4. Automated Round-Trip Validation & Baseline Comparison (`07E`)

Validation script: [`Tests/validate_batch07.py`](file:///C:/Projects/Wishroom-Assets/Tests/validate_batch07.py)  
JSON verification log: [`Tests/batch07_validation_report.json`](file:///C:/Projects/Wishroom-Assets/Tests/batch07_validation_report.json)  
**Overall Result:** **9 / 9 PASS (0 errors, 0 warnings)**

### 4.1 Complete V2 Asset Metrics

| Deliverable GLB | Size | Triangles | Unique Meshes | Nodes | Draw Calls (Est.) | Anim Nodes | Anim Channels | Embedded Images (VRAM) | Duration | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `Butterfly_Flight_Graceful_V2.glb` | `0.31 MB` | `1,332` | `7` | `10` | `16` | `3` | `4` | `2` (`0.67 MB`) | `12.0 s` (loop `0.000 mm`) | **PASS** |
| `Butterfly_Flight_Curious_V2.glb` | `0.31 MB` | `1,332` | `7` | `10` | `16` | `3` | `4` | `2` (`0.67 MB`) | `12.0 s` (loop `0.000 mm`) | **PASS** |
| `Butterfly_Flight_Energetic_V2.glb` | `0.31 MB` | `1,332` | `7` | `10` | `16` | `3` | `4` | `2` (`0.67 MB`) | `12.0 s` (loop `0.000 mm`) | **PASS** |
| `Butterfly_Landing_Takeoff_V2.glb` | `0.31 MB` | `1,332` | `7` | `10` | `16` | `3` | `4` | `2` (`0.67 MB`) | `14.0 s` | **PASS** |
| **`Wishroom_Valentine_Standard_Cinematic_V2.glb`** | **`4.86 MB`** | **`26,708`** | `91` | `375` | **`364`** | `181` | `292` | **`3` (`3.33 MB`)** | **`28.0 s`** | **PASS** |
| `Wishroom_Valentine_Standard_QuickLook_V2.glb` | `5.82 MB` | `26,708` | `91` | `375` | `364` | `181` | `292` | `3` (`3.33 MB`) | `36.0 s` | **PASS** |
| `Wishroom_Valentine_Standard_Ambient_V2.glb` | `2.15 MB` | `26,708` | `91` | `375` | `364` | `172` | `196` | `3` (`3.33 MB`) | `8.0 s` (loop `0.000 mm`) | **PASS** |
| **`Wishroom_Valentine_Grand_Cinematic_V2.glb`** | **`6.59 MB`** | **`40,438`** | `92` | `507` | **`506`** | `256` | `442` | **`3` (`3.33 MB`)** | **`28.0 s`** | **PASS** |
| `Wishroom_Valentine_Grand_Ambient_V2.glb` | `2.49 MB` | `40,438` | `92` | `507` | `506` | `242` | `282` | `3` (`3.33 MB`) | `8.0 s` (loop `0.000 mm`) | **PASS** |

*Every exported GLB passed with `extensionsUsed: []`, `0` skins/armatures, `0` morph targets, `0` external URIs, `0` negative/zero scales across sampled frames, and `0` studio/living-room proxy leaks.*

### 4.2 Batch 06 Baseline vs. Batch 07 V2 Comparison

| Metric | Standard (Batch 06) | Standard V2 (Batch 07) | Delta | Grand (Batch 06) | Grand V2 (Batch 07) | Delta |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Draw Calls (Est.)** | `436` | **`364`** | **`-72 (-16.5%)`** | `696` | **`506`** | **`-190 (-27.3%)`** |
| **GLB File Size** | `3.78 MB` | **`4.86 MB`** | `+1.08 MB` | `5.57 MB` | **`6.59 MB`** | `+1.02 MB` |
| **Roses in Scene** | `10` (all flat) | **`12`** (6 hero + 6 stemmed) | `+2 roses` | `16` (all flat) | **`18`** (7 hero + 11 stemmed) | `+2 roses` |
| **Duration** | `24.0 s` | **`28.0 s`** | `+4.0 s` | `24.0 s` | **`28.0 s`** | `+4.0 s` |
| **Spatial Footprint** | `~2.2 m` | **`2.28 × 1.44 × 1.42 m`** | Compact | `~3.5 m` | **`3.80 × 2.09 × 1.44 m`** | Full 3–4 m |
| **Embedded Textures** | `3` (`3.33 MB`) | **`3` (`3.33 MB`)** | `0 MB` | `3` (`3.33 MB`) | **`3` (`3.33 MB`)** | `0 MB` |

**Why draw calls fell while file size grew by ~1 MB:**
- Consolidating `<Petal>_Foil` meshes on Hero roses and switching peripheral/stemmed roses to single-mesh heads eliminated **72 draw calls in Standard** and **190 draw calls in Grand**, drastically cutting GPU submission overhead on mobile WebXR.
- The `+1.02–1.08 MB` binary growth comes strictly from the longer `28.0 s` (vs `24.0 s`) explicit 30 fps keyframe curves for irregular procedural butterfly flights, sequential 4-segment gold branches, unfolding leaf clusters, and the 3 shared merged peripheral rose mesh buffers.
- **Projected USDZ Impact:** Because Batch 06 USDZ conversions expanded ~4× over GLB (`15.1 MB` Standard / `22.75 MB` Grand), Standard V2 (`4.86 MB`) is projected near `~19–20 MB` USDZ and Grand V2 (`6.59 MB`) near `~25–27 MB` USDZ; Standard QuickLook V2 (`5.82 MB`, 36 s) may exceed ~23 MB in USDZ. Real iPhone conversion & physical testing are required to confirm exact USDZ sizes and memory behavior.

### 4.3 Contact & Runtime Text Verification
- **Hero Butterfly vs. Envelope Contact (both Standard & Grand V2):**
  - Scaled envelope upper rim height: `Z = 0.2052 m`
  - Landing perch clearance (`t = 5.0 s`): **`+0.70 mm`** (clean contact, zero penetration)
  - Resting clearance (`t = 6.5 s`): **`+0.70 mm`** (zero drift during wing breaths)
  - Startled escape clearance (`t = 8.6 s`): **`+64.33 mm`** above rim ahead of the rising flap (zero collision)
- **`LetterTextSurface` Verification:** Exact node name `LetterTextSurface` present in all 5 scene GLBs; `Mat_LetterTextSurface`; UV bounds `[0.0, 1.0, 0.0, 1.0]`; world normal `(0, -1, 0)` in Blender (`(0, 0, +1)` in glTF/Three.js, squarely facing recipient).

---

## 5. Visual Review Summary

All required MP4 previews and high-resolution Cycles still renders were generated and visually inspected:
- [`Renders/Batch07A_Butterfly_Comparison_V2.mp4`](file:///C:/Projects/Wishroom-Assets/Renders/Batch07A_Butterfly_Comparison_V2.mp4) — Verified distinct organic non-circular paths, glides, and banking across `Graceful`, `Curious`, and `Energetic`.
- [`Renders/Batch07A_Landing_Takeoff_Closeup_V2.mp4`](file:///C:/Projects/Wishroom-Assets/Renders/Batch07A_Landing_Takeoff_Closeup_V2.mp4) — Verified clean upper-rim landing, 3 s resting wing breaths, wax seal pop, and immediate zero-collision startled takeoff.
- [`Renders/Batch07C_Garden_Growth_Preview_V2.mp4`](file:///C:/Projects/Wishroom-Assets/Renders/Batch07C_Garden_Growth_Preview_V2.mp4) — Verified vertical stem growth, unfolding origami leaf fans, 15-petal hero rose blooms, stemmed peripheral roses, sequential gold branches, and soft rear 2.5D foliage.
- [`Renders/Wishroom_Standard_Cinematic_V2.mp4`](file:///C:/Projects/Wishroom-Assets/Renders/Wishroom_Standard_Cinematic_V2.mp4) & [`Renders/Wishroom_Grand_Cinematic_V2.mp4`](file:///C:/Projects/Wishroom-Assets/Renders/Wishroom_Grand_Cinematic_V2.mp4) — Verified complete 28 s emotional progression, unobstructed readable letter from `16.6 s` onward, and lush asymmetrical spatial expansion.
- [`Renders/Scene_Grand_Hero_ThreeQuarter_V2.png`](file:///C:/Projects/Wishroom-Assets/Renders/Scene_Grand_Hero_ThreeQuarter_V2.png), [`Renders/Scene_Grand_Overhead_V2.png`](file:///C:/Projects/Wishroom-Assets/Renders/Scene_Grand_Overhead_V2.png), [`Renders/Scene_Grand_Centerpiece_Closeup_V2.png`](file:///C:/Projects/Wishroom-Assets/Renders/Scene_Grand_Centerpiece_Closeup_V2.png), [`Renders/Scene_Grand_LivingRoom_EyeLevel_V2.png`](file:///C:/Projects/Wishroom-Assets/Renders/Scene_Grand_LivingRoom_EyeLevel_V2.png) — Verified silhouette depth, dense centerpiece composition, unobstructed `LetterTextSurface`, and grounded living-room scale (a minor sofa-armrest Z-fight and table width in the studio living-room proxy were spotted on first inspection and corrected cleanly).

---

## 6. Integration Guide for Devin (Three.js / WebXR / Quick Look)

1. **Drop-In Runtime Personalized Text (Zero Breaking Changes):**
   - Locate mesh `scene.getObjectByName("LetterTextSurface")` (`material.name === "Mat_LetterTextSurface"`).
   - Assign your `THREE.CanvasTexture` (standard `flipY = true`, `SRGBColorSpace`) to `material.map`; set `material.needsUpdate = true`.
   - Final readable dimensions at `1.08×` letter scale: **`14.90 cm × 23.33 cm`**, upright and stationary from **`t = 16.6 s`** onward at glTF world center `(0.0, 0.229, 0.030) m`.
2. **Two-Phase WebAR Playback (Recommended for Three.js / Android WebXR):**
   - Load `Wishroom_Valentine_Grand_Cinematic_V2.glb` (or `Standard_Cinematic_V2.glb` on lower-tier devices) and play clip `Wishroom_Valentine_Cinematic_V2` with `THREE.LoopOnce` + `clampWhenFinished = true`.
   - At `t = 28.0 s` (`ambient_loop_transition` cue), swap/crossfade smoothly to `Wishroom_Valentine_Grand_Ambient_V2.glb` (or `Standard_Ambient_V2.glb`, clip `Wishroom_Valentine_Ambient_V2`, `THREE.LoopRepeat`) for indefinite living-garden ambient motion.
3. **Standalone Apple Quick Look Evaluation (iOS):**
   - Convert `Wishroom_Valentine_Standard_QuickLook_V2.glb` (`36.0 s` continuous self-contained playback with 12 s reading hold — no JavaScript animation triggers required) and `Wishroom_Valentine_Standard_Cinematic_V2.glb` via the USDZ pipeline, then test on physical iPhone hardware.
4. **Audio / Narrative Synchronization:**
   - Load `Documentation/Wishroom_Cinematic_Timeline_V2.json` and fire future SFX/narration cues whenever `mixerAction.time >= cue.time_sec`.

---

## 7. Known Limitations & Pending Physical Device Tests

- **Physical Testing Status:** Blender round-trip validation does **not** prove physical mobile or iOS Quick Look runtime behavior. Neither Android nor iPhone physical device tests have been run yet on Batch 07 V2 assets.
- **USDZ Size & Alpha-Cutout Transparency on iOS:** `alphaMode: "MASK"` on the secondary rear-perimeter 2.5D foliage cards and the `~5.82 MB` QuickLook GLB size (~22–24 MB projected USDZ) must be verified on real iPhone Quick Look hardware for clean alpha cutout edges, animation playback continuity, and thermal/memory stability.
- **Recommended Physical Device Test Checklist:**
  1. **Android WebXR (Samsung S24 Ultra + mid-range Android):** Verify `Grand_Cinematic_V2.glb` and `Standard_Cinematic_V2.glb` load time, 60 fps stability during `18–24 s` climax, sharp CanvasTexture calligraphy on `LetterTextSurface`, clean butterfly perch/startled takeoff at `5–9 s`, and seamless `28 s` swap to `*_Ambient_V2.glb`.
  2. **iOS Apple Quick Look (Physical iPhone):** Convert `Standard_QuickLook_V2.glb`, `Standard_Cinematic_V2.glb`, and `Grand_Cinematic_V2.glb` to USDZ; verify playback doesn't stall or crash on load, verify butterfly perch & startled departure timing, verify 2.5D alpha cutout edges (no dark fringes or opaque boxes), and verify letter readability during the `24–36 s` hold.
