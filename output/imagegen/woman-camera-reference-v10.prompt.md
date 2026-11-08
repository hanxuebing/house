# Fireside camera woman — supplied reference v10

Tool: built-in imagegen; no CLI/API fallback.

Subject / pose reference: `/Users/hanxuebing/Downloads/ComfyUI_00001.png`.
Theme checked against: `public/survival/assets/study-live-v1/person.png` and the prior v7–v9 rough-fill / vague-face requirements.

Final asset: `public/survival/assets/builder-ascii-v3/woman-camera-reference-v10.png`.
Final unchanged tool output retained at: `output/imagegen/woman-camera-reference-v10.png`.
Opaque intermediate retained at: `output/imagegen/woman-camera-reference-v10-black.png`.

## Pass 1 — clear ASCII artwork

Redraw the supplied reference as high-contrast WHITE ASCII ART on a perfectly flat PURE BLACK background. This is a static terminal character picture, NOT a glowing hologram. White ink (#dce8e8), a little dim gray ink (#809699), absolute black background (#000000). NO LIGHT EFFECTS: no glow, no haze, no fog, no bloom, no blur, no diffuse teal clouds, no gradients.
Subject: the same seated adult woman, identical seated pose and proportions, profile facing right, long braid, rolled-sleeve collared shirt, knee-length skirt, camera held up in her leftward hand and camera wrist strap, relaxed other arm, bent/crossing legs, socks and shoes. Exactly one woman, include her complete shoes. No chair, no props beyond the camera, no scenery, no ground.
Medium: every part of the woman is made exclusively from easily visible chunky upright 5x7 bitmap ASCII glyphs. Varied Latin letters, numbers and punctuation in a loose monospace grid. Approximately 38 glyph rows total from her head to soles. Thin crisp square-pixel strokes, large rough character clusters, generous BLACK gaps between glyphs. FACE stays vague, a few profile-contour characters without detailed features. Clothing, braid and legs use big rough glyphs too. REMOVE all colored skin and clothing fills of the reference. REMOVE the navy background. No continuous outline, no painted skin or solid fabric under the text. The body is composed of WHITE CHARACTERS and BLACK HOLES, never dark glyphs in a bright silhouette. Keep the quiet seated pose and camera readable. No titles, labels or watermarks. Portrait artwork, small black safe margin on every side.

## Pass 2 — transparent cutout

Background extraction ONLY. Keep this EXACT crisp white-and-gray bitmap ASCII woman unchanged, with the same seated pose, glyph positions, camera, braid, hands, skirt, legs and full shoes. Replace EVERY pure-black and near-black area with true alpha transparency, including all black holes and spaces between ASCII strokes inside the body. Retain the pale white/cyan and gray ASCII strokes at their existing full bright RGB values and solid opacity. Output the same visible white ASCII artwork as a transparent PNG cutout. Do not redraw or recolor the figure, do not dim or fade the letters, do not add or remove characters. No backdrop, no glow, no halo, no fog, no dark teal cloud, no shadows, no solid silhouette behind the characters. This is an exact cutout of character INK ONLY; black becomes empty alpha. Preserve the full composition and clear hard bitmap edges.

## Integration

The PNG RGBA bytes are unchanged. The atlas crops alpha >32 bounds with four source pixels of padding. Keep display height 168, feet anchor (207,611), six-second seated breathing with ±0.35px drift / ±0.25% vertical scale, existing fire illumination, pixel-perfect hover, reduced-motion handling, earlier stages and load-failure fallback. No game-rule or save-format changes.

## Verification

`node --import tsx --test tests/survival-render.test.mjs`: 30/30 passed. `pnpm run typecheck`: passed. Browser screenshots confirmed transparent inter-character gaps against dark/checker backgrounds and the live seated figure with extinguished, low and high fire, plus motion toggling. No browser error logs were captured. Evidence: `woman-camera-reference-v10-scene.png` and `woman-camera-reference-v10-scene-detail.png`. Source PNG: 1027×1532; atlas frame: (39,28,786,1475); SHA-256: `f6ef3afac2e4d80f673cd62a7662f014cde66955c0255dc7be3ff7fb7e559e92`.

