# Wishroom — Antigravity Asset Import Contract

This document defines the exact folder layout, manifest format, animation naming, and material rules for dropping Antigravity's production Blender `.glb` assets into Wishroom with zero engine rewrites.

## 1. Directory Layout

Place production assets under `public/wishroom/`:

```text
public/wishroom/
  previews/
    love-letter.webp          # Replace placeholder SVG with studio render (4:3 or 4:5)
  assets/
    love-letter/
      envelope-letter.glb     # Modular option: burgundy envelope + LetterTextSurface
      origami-rose.glb        # Modular option: blooming rose
      burgundy-monarch.glb    # Modular option: parent flight + independent wing flaps
      botanicals.glb          # Optional transparent cutout foliage/hearts
      love-letter-standard.glb # Or self-contained Standard scene GLB
      love-letter-grand.glb    # Or self-contained Grand scene GLB
  audio/
    love-letter-chime.mp3     # Optional browser-only audio (skipped in iOS Quick Look)
  templates/
    love-letter.manifest.json # Example validated manifest
```

## 2. Two Supported Assembly Modes

Each variant (`standard` or `grand`) in `src/wishroom/templates/registry.ts` (or a JSON manifest validated by `validateTemplateManifest`) supports:

1. **`assemblyMode: "self-contained"`** — One integrated `.glb` (`glbUrl`) containing the entire scene and named animation clips (`EnvelopeReveal`, `RoseBloom`, `ButterflyFlight`, `GoldShimmer`).
2. **`assemblyMode: "modular"`** — An array of `assets[]`, each specifying:
   - `glbUrl` (self-contained binary `.glb`)
   - `position` `[x, y, z]` in meters, `rotationDeg` `[x, y, z]`, `scale` `[x, y, z]`
   - `animations[]`: `{ clipName, startDelaySec, mode: "once-hold" | "loop", timeScale? }`
   - `alphaMode`: `"opaque" | "cutout" | "blend"` (and optional `alphaTest`, default `0.5`)

To switch *The Love Letter* from the built-in placeholder to Antigravity's production files, simply change `assemblyMode` in `src/wishroom/templates/registry.ts` from `'placeholder'` to `'modular'` or `'self-contained'` and point `glbUrl` / `assets` at the files under `/wishroom/assets/love-letter/`.

## 3. Animation Sequencing Rules

- **One-shot reveals (`mode: "once-hold"`):** Envelope flap opening, wax seal lifting, letter card rising, and rose blooming play once from `startDelaySec` and **clamp on their final keyframe** (`clampWhenFinished = true`). The letter card must be completely stationary on its final frame so the personalized message remains crisp and readable.
- **Continuous loops (`mode: "loop"`):** Butterflies, floating hearts, and golden shimmer start at `startDelaySec` and loop smoothly forever while the letter stays still.
- **iPhone Quick Look note:** Apple Quick Look plays a single continuous looping timeline per USDZ. The Wishroom engine automatically builds a Quick Look-compatible baked clip that plays the one-shot reveal once, holds the letter stationary for a comfortable reading window, and keeps the looping butterflies active inside the exported USDZ.

## 4. Personalized Text Surface (`LetterTextSurface`)

- Name the flat planar-UV (`0..1`) paper face **`LetterTextSurface`**.
- Keep it upright when facing `+Z` in glTF (`-Y` in Blender) with clean non-overlapping UVs.
- Wishroom injects a `1024×1024` `CanvasTexture` at runtime with automatic font scaling and safe margins so recipient name, multiline message, and sender name never clip or overlap.

## 5. Transparent PNG Cutouts & Materials

- **Preferred:** `alphaMode: "cutout"` (`alphaTest: 0.5`) for crisp paper filigree, botanical leaves, lace edges, and butterfly wing contours. Cutouts sort cleanly in both Android WebXR and iPhone Quick Look.
- **Avoid when possible:** Stacked semi-transparent (`alphaMode: "blend"`) layers, which can depth-sort inconsistently in iPhone Quick Look.
- **Paper thickness:** Add a subtle `0.5–1 mm` Solidify modifier to flaps, petals, and wings instead of relying on double-sided zero-thickness planes.
- **All Blender export rules** from `docs/greetings/BLENDER_EXPORT_CHECKLIST.md` still apply (1 unit = 1 m, rigid object transforms only, no armatures/morphs/negative/zero scale, PNG/JPEG textures ≤ 1024 px, total scene < 2.5 MB).
