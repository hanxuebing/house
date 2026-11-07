# Scene-matched ASCII stone memorials v4

Generated with the built-in image_gen tool. The v3 atlas supplied layout and
silhouette reference; study-live-v1/wide-extension-v2.png supplied the definitive
ASCII art style and cold cyan palette. Exact prompt is in prompt.txt.

Twelve filled stone slabs use character-density shading for natural thickness,
weathering and simple chips. graves.png is the untouched transparent RGBA atlas;
grave-00.png through grave-11.png are lossless cell crops. graves.json defines
the 4-column, 3-row Phaser frames and per-frame ground pivots measured from each
sprite's last substantial visible ink row, ignoring isolated alpha noise.

Runtime uses these pivots to align the foot with its ground site. The sprites
remain in litWorld with the existing cool multiply tint and shared radial fire
exposure, warmth and Canvas fallback. Death count, twelve-grave limit, saved
shuffle, exterior sites and missing-atlas bitmap fallback remain unchanged.
The earlier v1-v3 assets remain in their original directories.
