# Fireside woman — filled volume and larger ASCII v13

Tool: built-in imagegen, no CLI/API fallback.

User direction: add color blocks and fill the body for shadow/light, then use larger blocks and ASCII characters. These instructions supersede the former hollow glyph-only requirement.

Input: `output/imagegen/woman-camera-protagonist-v11-black.png` (existing pose/character).
Intermediate: `output/imagegen/woman-camera-volume-v12.png` (filled body).
Final: `public/survival/assets/builder-ascii-v3/woman-camera-volume-coarse-v13.png`.
Unchanged output copy: `output/imagegen/woman-camera-volume-coarse-v13.png`.

## Pass 1 — filled body volume

Use case: precise-object-edit / style-transfer. Edit this exact seated ASCII woman into a VOLUMETRIC FILLED-BODY ASCII game sprite.
The user now explicitly wants the BODY FILLED WITH COLOR MASSES, so it can carry light and shadow. This replaces the earlier hollow glyph-only treatment.
Keep the exact seated pose, right-facing head, braid, camera with lens and wrist strap, collared rolled-sleeve shirt, skirt, hands, bent legs, socks and full shoes. Preserve proportions, framing and all these details.
Main change: FILL THE WHOLE ANATOMICAL BODY SILHOUETTE underneath the ASCII characters with coherent opaque, chunky pixel-art color planes. Face and neck, hair and braid, arms and hands, shirt, skirt, legs, socks and shoes must have SOLID INTERIOR VOLUME, not empty holes between letters. Keep only the true exterior background and negative spaces BETWEEN limbs/under the bent knees transparent. Do not fill a rectangle around the woman.
Shading: sculpt each form with 4–5 deliberate, broad stepped color masses: deep blue-gray / dark desaturated petrol shadows, medium slate-teal base, lighter gray-cyan lit planes, restrained pale cool-gray highlights. Clear darker hair mass, shirt folds and collar planes, skirt pleats with dark recesses, thigh/knee/calf planes, finger volumes and camera body/lens. The source key light is neutral and comes from upper screen-right; bright side planes and opposite shadow planes establish 3D volume. Keep moderate source values so the game's dynamic fire can later tint and expose the body naturally. No baked orange fire, no white-hot blown-out skin.
Retain upright rough pixel ASCII letters/digits/punctuation ON TOP of the filled body, in brighter pale cyan/off-white and darker shadow marks. Keep the character texture recognizable, varied, broken and integrated into the shading. The result should read as a solid dimensional woman with ASCII surface detail, rather than an empty ghost or a regular photo. Keep the face a simplified pixel profile, not a detailed photoreal portrait.
Aesthetic: bleak retro terminal survival game, coarse controlled pixel blocks and hard stepped edges, cold muted palette matching the existing protagonist's world. Color blocks are essential and must be plainly visible across the body, especially the shirt, face, arms and legs. Preserve readable camera, braid and clothing details.
Output one isolated transparent-alpha PNG character. Exterior background must be truly transparent with NO colored fog, glow, halo, cloud, floor, shadow outside the figure, chair, scenery, border, captions, watermark or extra people.

## Pass 2 — larger shading blocks and glyphs

Edit this exact filled-body ASCII woman. Make a controlled ONE-STEP COARSER version: both the colored shading blocks and the visible ASCII characters should be noticeably LARGER than they are now, about 30–40 percent larger in linear size. Preserve the exact seated silhouette, anatomy, proportions, camera and wrist strap, braid, head/gaze, rolled-sleeve shirt, skirt, hands, leg angles, socks and shoes.
The body must remain fully filled with near-opaque color planes so it carries light/shadow. Consolidate the small fragmented shading patches into fewer, broader, coherent stepped pixel-art planes. Use 3–4 broad tone masses per body/clothing region: deep dark blue-teal shadow, slate-teal midtone, gray-cyan lit plane and restrained pale highlight. Clearly describe the collar and sleeve volumes, skirt pleats, thigh/knee/calf volume and facial profile. Keep neutral source lighting from upper screen-right, moderate brightness and no orange baked fire. Do not flatten the woman into one uniform color.
Enlarge the upright rough bitmap ASCII letters/digits/punctuation on the body by 30–40 percent, with thicker clear single-pixel-style strokes and increased spacing. Use fewer, larger, readable characters instead of the current fine granular marks. Maintain an irregular varied mix of glyphs with bright pale-cyan/off-white on lit planes and dim gray-teal/dark glyphs in shadow. The ASCII must look clearly coarse and readable when the whole figure is displayed only 168 pixels tall. Keep the camera lens, wrist strap, braid segments, fingers, collar, sleeve folds and skirt hem recognizable through shape and a few deliberate larger marks. Avoid microtext, thin hairline glyphs, speckle noise and finely tessellated textures.
This is a moderate coarsening, not a massive 8-bit blob: retain the current expressive silhouette, pose and important details. Keep the existing restrained cold gray-cyan palette and filled volumetric body. Do not create a hollow glyph-only ghost.
Output one transparent-alpha PNG cutout. Preserve near-opaque body interiors, transparent exterior background, and true negative gaps between arms/torso, legs and wrist-strap loop. No halo, glowing fog, bloom, background color, chair, scenery, ground, external cast shadow, border or text captions.

## Integration

PNG RGBA pixels are unchanged. The atlas crops alpha >32 bounds with four source pixels of padding. Keep display height168, anchor(207,611), authored reference alpha .9±.015, six-second seated breathing, fire shading, hover, reduced-motion and previous pose/fallback routing. Body volume shading is baked into source color planes; the existing shared fire field dynamically changes exposure and warmth. No gameplay/save changes.

## Verification

Rendering regression:30/30 passed. `pnpm run typecheck` and `git diff --check` passed. Native browser screenshots verified filled body color planes and the live scene under fire levels0/2/4 with motion off/on; no browser error logs were captured. Body alpha is near-opaque, and all alpha≥8 content remains inside the atlas frame. Frame:(28,9,873,1521); PNG:1024×1536; SHA-256:`bc59efd91cd42b4a4a4756a9ad6b88aab5f52d585e7c853120b593ea22ed548f`. Evidence:`woman-camera-volume-coarse-v13-scene.png` and `woman-camera-volume-coarse-v13-scene-detail.png`.

