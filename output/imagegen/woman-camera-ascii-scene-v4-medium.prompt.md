# Balanced medium-grain ASCII woman — v4

Tool: built-in `imagegen`, transparent background enabled.

Edit target: `woman-camera-ascii-scene-v2.png`.
Grain comparison: `woman-camera-ascii-scene-v3-coarse.png`.
Output: `woman-camera-ascii-scene-v4-medium.png`.

Goal: larger glyphs than v2 and more recognizable detail than v3, retaining the main scene's cool shadows and an abstract-but-readable subject.

## Prompt

Use case: style-transfer. Create a MEDIUM-GRAIN ASCII revision between the two references. Image1 is the main edit target: the scene-matched seated woman with camera, correct identity/pose/palette but characters too fine. Image2 shows the most recent overly coarse attempt: its characters are too huge and it becomes a flat pixel cartoon; do NOT copy those solid pixel shapes. Preserve image1's exact seated woman, head/gaze toward screen-right, braid, held small camera and strap, shirt/skirt/socks/shoes, hands and leg positions and portrait framing. Desired grain: glyphs about1.7–2 times the linear size of image1, and roughly half the size of image2's largest glyphs; about60–75 character rows for the complete visible figure. Restore some detail relative to image2: readable eye direction, nose/mouth hints, separated fingers, a clear rectangular camera with round lens, braid structure, collar and major clothing folds. Still simplify fine fabric texture and tiny hair strands; do not return to photographic microtext. Rich varied uppercase/lowercase letters, digits0–9 and punctuation with distinguishable empty gaps. The actual silhouette and shading must be made of GLYPH CLUSTERS and their density, not an opaque pixel-painted body with a few random letters on top. No continuous blocky contour, no flat blue face or broad painted skin/cloth areas. Keep a middle ground: recognizable subject and pose, atmospheric lost detail, neither a detailed photograph nor unreadable noise. Match image1's dark navy/charcoal and desaturated cyan-blue shadows, restrained cool off-white strokes, tiny warm-gray edge on screen-right. Face, white shirt and legs should remain mostly shaded; no white blobs, no bright neon glow. Exactly one independent transparent-alpha woman and camera, no chair/scenery/floor/cast shadow/fog halo/border/labels/words. Preserve true transparent background and spaces around limbs. Output one new portrait PNG, more nuanced than image2 but clearly coarser than image1.

