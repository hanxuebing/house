# ASCII memorial sprites v1

Generated with the built-in image_gen tool, using `study-live-v1/base.png` as
style reference. The exact generation prompt is in `prompt.txt`.

`graves.png` is the original transparent RGBA atlas (1448 × 1086), with twelve
362 × 362 frames in four columns and three rows. `graves.json` describes the
Phaser atlas. `grave-00.png` through `grave-11.png` are lossless cell crops.
The original generated alpha channel is preserved without background removal.

`CampMemorials` draws the atlas sprites in the main `litWorld` container, with
normal blending and no baked fire lighting. The same radial fire exposure and
warmth as the scene surfaces affect these sprites, including the Canvas fallback.
Authored ASCII ink is used directly without a second conversion in reference mode.
The existing bitmap glyph rendering remains the fallback for an unavailable atlas.
