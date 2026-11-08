# Fireside woman — filled body with denser large ASCII v14

Tool: built-in imagegen; no CLI/API fallback.

User direction: v13 has too little ASCII text. Increase surface coverage while preserving the large characters, filled color blocks and volume shading.

Input: `public/survival/assets/builder-ascii-v3/woman-camera-volume-coarse-v13.png`.
Final: `public/survival/assets/builder-ascii-v3/woman-camera-volume-dense-v14.png`.
Unchanged output copy: `output/imagegen/woman-camera-volume-dense-v14.png`.

## Prompt

Edit this exact filled-body coarse ASCII woman. The user says there is TOO LITTLE ASCII TEXT. Make the ASCII much more present across the WHOLE BODY while preserving the current filled shading blocks and current LARGE GLYPH SIZE.
Main change: increase visible glyph count and surface coverage about 2–2.5 TIMES. KEEP individual characters roughly the SAME SIZE as the large characters in this image; do not solve this by shrinking everything into microtext. Fill the currently empty broad areas of the shirt, sleeves, neck, hair/braid, skirt, thighs, shins, socks and shoes with additional upright rough bitmap letters, numbers and punctuation. Around 65–75% of the body surface should be occupied by readable character clusters/cell patterns with small breathable gaps. The woman must strongly read as ASCII ART across her body, not as a normal pixel-art person decorated with a handful of text stickers.
Use a varied balanced alphabet: A C E F H K M N R S T U V W X Y Z, lowercase a c e f h k m n r s t u v w x y z, digits0–9 and symbols @ # $ % & * + = : ; . , - _ / | ( ) [ ]. Keep loose upright monospace rows or broken clusters following the forms; no single repeated letter or number dominates. No readable words, captions or labels. The lettering must be coarse and easy to see when the full figure is displayed at168 pixels high.
Integrate ASCII into the light and shadow: bright pale-cyan/off-white characters on lit planes; medium gray-cyan characters on midtones; dim desaturated teal characters in shadow; a few dark characters on bright faces. Vary density and character brightness without removing the body fill. Cover the chest, skirt and long leg planes substantially more evenly than now. Keep the underlying 3–4 broad cold blue-gray/slate-teal/gray-cyan block planes plainly readable so knees, sleeves, collar, folds and limbs keep their volume. Avoid solid white text blankets, noisy tiny dots or uniform flat brightness.
LOCK everything else: exact seated pose and anatomy, right-facing profile, braid, camera with lens and wrist strap, hand/finger shapes, collar and rolled sleeves, skirt silhouette and pleats, bent leg angles, socks and full shoes, proportions and framing. Keep the body near-opaque and fully filled under the glyphs. Retain the same coarse hard pixel edges and large connected color blocks. Do not make a hollow ghost or a realistic photo.
Output one transparent-alpha PNG sprite. Exterior background and actual gaps between limbs/around strap stay transparent. No new background, halo, fog, glow, bloom, floor, shadow outside the figure, chair, scenery, frame or extra objects.

## Integration

The PNG RGBA bytes are unchanged. Atlas alpha >32 bounds have four source pixels of padding. Retain display height168, anchor(207,611), reference authored alpha.9±.015, six-second seated breathing, shared fire illumination, hover, reduced-motion and prior pose/fallback routing. No gameplay or save changes.

## Verification

Rendering regression:30/30 passed. `pnpm run typecheck` and `git diff --check` passed. Native browser screenshots confirmed visibly denser large characters in the live scene while the filled body planes and fire illumination remain clear; no browser error logs were captured. All alpha≥8 content remains inside the atlas crop; body core alpha is near-opaque. PNG:1024×1536; frame:(27,7,876,1522); SHA-256:`039f90af7ccd067090c3dded96b2a9c50cdd6126104f0f75be1032cfda4440f3`. Evidence:`woman-camera-volume-dense-v14-scene.png` and `woman-camera-volume-dense-v14-scene-detail.png`.

