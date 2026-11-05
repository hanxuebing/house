# 主楼源素材 · Phosphor 1.3

生成日期：2026-11-04。使用内置 `image_gen`，透明背景模式；没有使用CLI/API fallback。该文件是一张实际游戏源精灵，不是方向稿，也不是游戏截图。运行时仍由游戏执行ASCII字符转换。

## 输入参考

- `public/survival/assets/phosphor-study-v11.png`：已批准的构图和冷青白建筑明暗参考。
- `public/survival/assets/phosphor-objects-v11.png`：反例参考，要求避免原有水平扫描细线和线框质感。
- `public/survival/assets/urban-ruins.png`：实体破损建筑几何参考。

## 输出与索引

- 内置工具原始输出：`C:/Users/hanxuebing/.codex/generated_images/01a1a5d0-26d3-71d2-bc3e-4a3deba547da/exec-bfe802d2-ddd2-45bb-af51-68c422b44f24.png`。
- 项目PNG：`C:/Users/hanxuebing/Documents/Codex/2026-10-28/phaser-2/outputs/last-stall-game/wasteland/public/survival/assets/phosphor-hero-building-v13.png`。
- 项目atlas：同目录 `phosphor-hero-building-v13.json`，仅一个frame `ruin-block`。
- 检查数据：同目录 `inspection-hero-v13.json`。
- 原PNG尺寸：1312×1199；SHA256：`3764410eaca7f994efa2e30c7da32931849730509e11134820060c5d4533f7f1`。
- 原PNG完全透明像素：532458；alpha≥240像素：988161，该部分平均亮度约0.36455。
- alpha>0总边界：x0/y17/w1296/h1182，包含很淡的外围像素。
- 使用alpha≥24有效边界向外增加6px安全边距，得到frame：`x=66, y=37, w=1181, h=1135`。`trimmed=false`，`spriteSourceSize={x:0,y:0,w:1181,h:1135}`，`sourceSize={w:1181,h:1135}`。
- PNG仅复制，没有重采样、抠图、调色或修改像素。atlas只是索引；在原478逻辑px高度下，宽度约497.37px，接近上一版主楼比例。

## 素材检查与边界

已查看内置工具生成结果，root也查看了落盘PNG。它有清楚的厚楼板、立柱、大面积窗洞、灰青墙面和更暗的侧面，不再以细密水平扫描线作为主体纹理。画面中只有单体破楼与紧凑碎石基座，保持透明背景，没有UI、文字、人物或炉子。原图中没有烘焙ASCII字形。

这是源素材检查；没有访问游戏页面，没有浏览器截图、GPU/Shader编译或最终缩放验收。100px缩略与实际ASCII输出可辨性，仍需运行时或用户截图确认。

## 完整生成提示词

```text
Use case: stylized-concept. Asset type: ONE production-ready isolated game sprite SOURCE raster, transparent PNG, not a concept sheet or UI screenshot. Input Image 1 is art direction and building composition reference ONLY; use its single large broken apartment on the right. Image 2 is a negative example: DO NOT repeat its dense horizontal scanlines, wireframe lines, or tiny diagram details. Image 3 provides believable ruined building geometry, especially the broken apartment second object in first row. Primary request: one large ruined four-storey concrete apartment shell, three-quarter view, coherent realistic building proportions, irregular collapsed upper roof, thick concrete floor slabs and thick pillars, large clear black window and doorway openings, modest rubble footing. Cold cyan-white directional illumination, broad mid-bright gray-cyan opaque wall faces, a distinctly darker navy side face, deep nearly black window cavities, just a few bright icy-white window panes and lit broken edges. Strong readable volumetric light and shadow masses and a clean silhouette that still reads as a building at 100-pixel thumbnail size. Style: carefully crafted 1990s 16-bit game environmental sprite, chunky pixel clusters and deliberate stair-step edges; large structural forms take priority over gritty microtexture. This raster will be converted into ASCII letters by the game at runtime, therefore the source itself must have NO ASCII, letters, digits, text, scanlines, grids, blueprint overlays, calibration marks, UI, layout frames or patterns. Do not make a neon wireframe. Do not turn all edges into equal-bright thin lines. One building only, no skyline, no background scene, no people, no stove, no other props. True transparent background, no floor rectangle, no painted black backdrop, no halo cloud, no full-frame glow, no atmospheric particles. The complete building occupies most of the image with small safe transparent padding, and the rubble footing is compact. Keep bright cyan concrete faces as filled masses separated by black voids so runtime ASCII conversion can preserve obvious floors, windows and columns.
```
