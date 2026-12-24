# Blender Export Checklist — Animated AR Greeting Cards (WebXR + iOS Quick Look)

Use this checklist when building and exporting Blender assets (starting with the animated origami butterfly and "The Love Letter") so a **single `.glb` file** plays identically in Desktop preview, Android Chrome WebXR, and browser-generated iPhone AR Quick Look (`.usdz`).

---

## 1. Scene Scale, Orientation & Origin

- **Units:** Metric, `1 Blender unit = 1 meter`.
- **Tabletop size:** Keep the full experience around **0.20 m – 0.45 m** wide (e.g., an envelope ~0.26 m wide, origami butterfly ~0.06–0.12 m wingspan).
- **Origin:** Place the resting base of the card/scene at world `(0, 0, 0)` sitting on `Z = 0` in Blender (which exports as `Y = 0` floor plane in glTF/Three.js/Quick Look).
- **Forward direction:** Face the front of the card/butterfly toward **-Y in Blender** (so it faces **+Z** toward the viewer in Three.js and Quick Look).

## 2. Hierarchy & Animation (Critical for iPhone USDZ)

Three.js `USDZExporter` exports **rigid object transform keyframes only** (`Location`, `Rotation`, `Scale`).

- **Use parent–child object hierarchies:**
  - Example (origami butterfly):
    - `ButterflyRoot` (Empty or body parent) → animated along the **flight path** (`Location` + `Rotation`).
    - `WingLeftPivot` (child of `ButterflyRoot`, origin on the left hinge edge) → animated with **independent wing rotation**.
    - `WingRightPivot` (child of `ButterflyRoot`, origin on the right hinge edge) → animated with **independent wing rotation**.
  - Example (envelope/roses): hinged `EnvelopeFlapPivot`, `LetterCard`, `RoseRoot`, `PetalPivot_0..N`.
- **NO Armatures / Skinned Meshes:** Do not use bone weights or mesh deformation.
- **NO Shape Keys (Morph Targets):** Skipped by `USDZExporter` on iPhone.
- **NO Unbaked Constraints / Follow Path / Drivers / Geometry Nodes:** Bake all motion to plain object keyframes (`Object → Animation → Bake Action`, with **Visual Keying** + **Clear Constraints** checked) at **24–30 fps**.
- **NO Negative Scales:** Apply transforms (`Ctrl+A → Scale`) before animating. Negative scale determinants break USDZ normals/winding.
- **NO Zero Scales (`0.0`):** To hide an object before it emerges/blooms, keyframe its scale to **`0.001`** instead of `0.0` (zero scale creates singular matrices in USDZ).
- **Single Looping Clip:** Author as one clean **10–16 second** timeline (e.g. `LoveLetterSequence` or `ButterflyFlight`) with a **6–8 second reading hold** while open, then a graceful return to rest for Apple Quick Look's continuous loop.
- **Unique, Clean Node Names:** Use ASCII letters, numbers, and underscores only (no spaces or dots), e.g., `ButterflyRoot`, `WingLeftPivot`, `LetterTextSurface`.

## 3. Materials, Geometry & Transparency

- **Principled BSDF only:** Stick to Base Color, Metallic, Roughness, Normal Map, and Alpha. Avoid procedural Blender shader nodes that don't export to glTF (bake them to image textures first).
- **Paper thickness (no single-sided thin planes for key meshes):** Add a subtle `Solidify` modifier (`0.5–1.0 mm`) to envelope flaps, card backing, petals, and origami wings so undersides render cleanly in Quick Look without backface culling glitches.
- **Transparency:** Prefer **opaque PBR meshes** and **Alpha Clip (`alphaTest`)** for crisp paper cutouts/filigree. Avoid stacking multiple semi-transparent (`Alpha Blend`) meshes on top of each other.
- **Textures:** Embed **PNG or JPEG** textures inside the `.glb` (`≤ 1024×1024` per map). Do **not** use KTX2/BasisU compression inside `.glb` files destined for browser-side `USDZExporter`.
- **Target file size:** Keep the exported `.glb` under **2.5 MB** (and generated `.usdz` under **4 MB** so both Blob and HTTPS fallback are fast on mobile).

## 4. Dynamic Personalized Text Slot (`LetterTextSurface`)

- Create a flat rectangular mesh named exactly **`LetterTextSurface`** (case-insensitive) for the printable letter face.
- Give it clean **0–1 planar UVs** (upright in Blender's UV Editor, no mirroring or tiling).
- At runtime, `?card-spike` automatically detects `LetterTextSurface` and swaps its Base Color map with the live 1024×1024 personalized `CanvasTexture` (matching glTF `flipY = false`).
- If you are testing a standalone asset like the **origami butterfly** without a letter mesh, leave `LetterTextSurface` out — `?card-spike` will automatically show a toggleable floating text card beside your model.

## 5. Blender glTF 2.0 Export Settings (`File → Export → glTF 2.0`)

- **Format:** `glTF Binary (.glb)`
- **Transform:** `+Y Up` checked
- **Geometry:**
  - `Apply Modifiers`: **checked**
  - `UVs`, `Normals`: **checked**
  - `Compression (Draco)`: **unchecked** during initial spike testing (keeps client decode simple; can be evaluated later)
- **Animation:**
  - `Animation`: **checked**
  - `Group by NLA Track` or `Active Actions`: export as **one merged clip** (`Always Sample Animations`: **checked**, `Sampling Rate`: `1` at 30 fps)
  - `Optimize Animation Size`: **checked**

## 6. Quick Self-Check in `?card-spike`

1. Open the preview URL with `?card-spike` on desktop, Android Chrome, or iPhone Safari.
2. Open **Personalize text · Substitute .glb · Diagnostics** and pick your `.glb` file.
3. Confirm the **Diagnostics** box reports:
   - `warnings: none` (or only the expected `No "LetterTextSurface" mesh found` note for a standalone butterfly)
   - `tracks: N/N TRS` (100% rigid transform tracks)
   - `usdz(blob): ready` under 4 MiB
4. Test **Enter AR (Android)** on S24 and **iPhone AR (Blob)** / **Prepare HTTPS USDZ → iPhone AR (HTTPS)** on iPhone Safari.
