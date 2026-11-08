# Fireside woman — protagonist-style detail v11

Tool: built-in imagegen, no CLI/API fallback.

User direction: render like the actual protagonist while preserving more detail.

Primary style reference: `public/survival/assets/study-live-v1/person.png`.
Subject/pose reference: `/Users/hanxuebing/Downloads/ComfyUI_00001.png`.

Selected asset: `public/survival/assets/builder-ascii-v3/woman-camera-protagonist-v11.png`.
Unchanged output copy: `output/imagegen/woman-camera-protagonist-v11.png`.
Opaque artwork pass: `output/imagegen/woman-camera-protagonist-v11-black.png`.

## Artwork prompt

Use case: style-transfer. One standalone ASCII female game sprite.
Image 1 is the PRIMARY STYLE, the actual game protagonist. Match its crunchy 5x7 bitmap glyphs, sparse broken silhouette, pale cyan-white ink and gray-teal shadow characters. Image 2 is ONLY the subject and pose: preserve this adult woman's seated pose, right-facing profile, long side braid, collared rolled-sleeve shirt, skirt, lifted camera with round lens and wrist strap, relaxed other hand, bent legs, socks and complete shoes.
The user wants more preserved detail in the braid, collar, sleeves, fingers, camera and skirt folds, while the woman looks like the protagonist. Build the main body from LARGE upright pixel letters/digits/punctuation at the SAME VISUAL GRAIN as image1. Think a native 120x180 pixel sprite enlarged with nearest-neighbor: about 24 major glyph rows from head to feet, main glyphs 5x7 pixels with clear single strokes. Then use a few HALF-SIZE secondary symbols locally to retain camera lens/controls, braid segments, hand shape, collar, sleeve folds, skirt pleats and facial profile. Use varied characters and varied gray-cyan brightness, broken clusters and open gaps. Avoid blanket repeated SSSS or 8888 patterns. No microtext mesh or smooth modern font. No realistic face or clothing paint; form is entirely glyph ink and negative space.
Artwork pass background: PURE FLAT BLACK #000000, including all inter-character holes. Bright cool off-white/cyan foreground characters; dim gray-teal secondary marks. ZERO glow, bloom, haze or gradients. Never a dark teal silhouette. No solid skin/fabric fill behind letters. No continuous outline.
One coherent seated woman only, portrait framing, all shoes/limbs inside frame, small black margin. No chair, fire, scenery, ground, shadow, captions or watermarks.

## Alpha extraction prompt

Background extraction only. Preserve this exact ASCII woman artwork: all bright pale-cyan/off-white glyph strokes AND all dim gray-teal shadow glyph strokes, identical color, brightness, seated pose, camera/lens, strap, braid, clothing details, hands and shoes. Make every black background pixel and every black hole between letter strokes truly transparent alpha, including holes inside the silhouette. The dim teal characters are part of the woman and must stay. Retain opaque crisp character strokes; do not dim, blur, fade, recolor, outline or redraw them. No solid body fill, no added white edges, no halo, no glow, no fog, no black rectangle. Output one clean transparent PNG cutout of the character ink only, preserving full composition and all details exactly.

## Integration

The generated PNG pixels/alpha are unchanged. The atlas crops alpha >32 bounds with four source pixels of padding. Keep display height 168, anchor (207,611), six-second seated breathing, fire shading, hover, reduced-motion and existing pose/fallback routing. Authored reference artwork uses .9±.015 alpha; legacy/non-reference art retains .5±.015. No gameplay/save changes.

## Verification

Rendering regression: 30/30 passed. `pnpm run typecheck` and `git diff --check` passed. Native browser screenshots verified the transparent image on dark/checker backgrounds and the live scene with fire levels 0/2/4 and motion off/on. No browser error logs were captured. Evidence: `woman-camera-protagonist-v11-scene.png` and `woman-camera-protagonist-v11-scene-detail.png`. All alpha ≥8 content remains inside the atlas crop; its outside margin only contains 160 pixels with alpha1–7. PNG size:1024×1536; atlas frame:(34,35,842,1460); SHA-256:`8735b512c66ab613f0fbe0341cc3a4650e673d3d7631a12dacd5b9e5a8feb9bf`.

