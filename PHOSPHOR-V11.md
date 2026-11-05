# 第17街区 · PHOSPHOR 1.1

日期：2026-11-04。用户已确认本轮生成的风格方向。

本轮使用内置 image_gen。图集与方向稿基于用户两张参考图生成，旧的灰棕废城图集保留作回退。方向稿是生成的视觉研究图，包含参考式字符生物示意，不是运行中的游戏截图；游戏中使用的是下列16件城市与生活物件，不使用方向稿里的生物插图。

## 交付文件

- 游戏源图集：public/survival/assets/phosphor-objects-v11.png
- 裁切与底锚：public/survival/assets/phosphor-objects-v11.json
- 只读alpha检查：public/survival/assets/inspection-phosphor-v11.json
- 已确认的视觉方向稿：public/survival/assets/phosphor-study-v11.png
- 生成图集原件：C:/Users/hanxuebing/.codex/generated_images/01a181f0-cf85-7d33-9f25-a9a513bdc99d/exec-eafd9e80-ff09-4454-8983-79952a6021d8.png
- 方向稿原件：C:/Users/hanxuebing/.codex/generated_images/01a181f0-cf85-7d33-9f25-a9a513bdc99d/exec-c8cd07d7-3137-49dd-9748-fecd42543e50.png

参考图：C:/Users/hanxuebing/Downloads/下载 (1).jpg；C:/Users/hanxuebing/Downloads/Shark.jpg。

## 风格与运行实现

新的源素材是青白/浅绿扫描轮廓、断续光带和点阵光团，辅以琥珀设备亮点。物件源图不烘焙ASCII字形，游戏内统一进行一次真实字符转换。独立phosphor-ascii.js使用19个真实5×7字形，默认8×12格、均色字符、5%底色，取消近景原图混入；旧共享过滤器不改。

界面采用深色底、磷光绿/琥珀/青白、角标与刻度。火力仪表只记录原生0–4档，不生成虚构的心电数值。UI正文清晰；场景有局部扫描和光晕，停动/系统减少动态时冻结。所有玩家可见的相关称呼改为SI，技术接口和原作来源键保持有效。

图集源PNG为1261×1247，16帧，330251个完全透明像素。index-phosphor.ps1只读取alpha进行安全沟槽裁切，不编辑源像素；alpha≥24的切线穿越数为0。原色在字符笔画里保留，底色被压到近黑。素材原件/索引/字形与源码检查不等于浏览器GPU效果验收。

## 图集完整提示词

```text
Create a NEW transparent production asset atlas for DISTRICT 17, a post-nuclear urban survival game, using both provided images as visual references. The first reference defines aged scientific/military CRT aesthetics, the second defines ghostly blue-white electronic organisms emerging from near-black. The visual direction is PHOSPHOR SCAN IMAGERY. These objects must look like intangible electronic reconstructions, made of broken horizontal luminous bands, sparse dot clusters, medium-thick vector contours and suspended rectangular light fragments. Material surfaces are represented by fragments of signal, with much of the interior absent. Icy cyan and white dominate, some pale terminal green; only stove and selected tiny instrument lights use amber. Strong object silhouettes, dark/transparent holes, soft confined halation, discontinuous edge fragments. NOT painted gray/brown post-apocalyptic pixel art, NOT realistic textures, NOT rusty 3D renders, NO full opaque surfaces, NO smooth solid plastic forms. SOURCE ART NOTE: the game applies its own single real alphanumeric ASCII grid at runtime, so this source atlas must NOT contain baked letters, numerals, labels or UI panels. Use scan bands/dots/contours to describe the shapes, and leave the eventual glyphs to the renderer. Keep enough medium-bright luminous interior clusters for the shapes to remain recognizable after grid sampling; not hairline wireframe alone. Exact 4-column by 4-row square atlas with sixteen ISOLATED objects, each wholly inside its cell with 15% fully transparent padding, no shared scenery, no floor tiles, no cast shadows, no cross-cell bloom. Row 1 left to right: ruined tall office tower; broken apartment block; damaged hospital; silent factory with chimney. Row 2: improvised tarp shelter; boarded storefront; subway stair entrance; abandoned bus. Row 3: barrel stove unlit; salvaged generator; portable radio; improvised water filter. Row 4: stacked supply crates; medical case; folding camp cot; leaning broken streetlamp. Consistent shallow front 3/4 diorama view, bases downward. True alpha transparency, no black rectangle background, no checkerboard. This is a new original set inspired by the references, do not reproduce poster layouts or the shark. Crisp signal clusters with restrained blue-white/green optical spread, tangible readable silhouette but spectral fragmented interior.
```

## 方向稿完整提示词

```text
Generate one polished visual-direction study board for a fictional post-nuclear city survival game called DISTRICT 17. Use both provided references closely in aesthetic: old scientific instrument and military CRT plates from the collage, and the ghostlike blue-white shark built from distinct monospaced characters in the second image. The board itself must feel like an aged black CRT print: near-black/deep navy negative space, thin phosphor green calibration frames, pale amber headings, restrained cyan-white luminous specimens, subtle grain, scanline texture, faded tiny technical registration markings. A landscape composition with two related plates, visibly labeled VISUAL STUDY and PHOSPHOR 1.1 so it reads as art direction, not a real screenshot. Left larger plate: a ruined building facade, a lone human silhouette and a barrel of warm light, reconstructed entirely from VISIBLE monospaced ASCII letters and digits 0 8 X S @ # plus sparse lit square cells; dark interiors and discontinuous edges, very bright icy white/cyan core fragments and soft halo around only luminous strokes. Lots of nearly empty darkness; forms seem to be materializing from residual electronic signals. The human must be recognizable without any conventional painted pixel sprite underneath. Right smaller plate: close-up samples of an actual usable retro terminal interface, with measured hairline borders, corner brackets, readable restrained typography, a few little analog-style trace lines and a small three-bar heat meter. Exact main labels only: DISTRICT 17, SIGNAL / SHELTER, HEAT 02 / 04, FIELD LOG, STOKE, SCAVENGE, PACK, EXPLORE, SI / RESIDUAL LINK. Small log sentences: 'The radio is silent.' 'Someone stopped by the fire.' Keep body text crisp and minimally glowing; only specimen forms and active controls have local phosphor bloom. Avoid modern dashboard cards, rounded buttons, a bustling neon city, brown realistic ruins, gradients filling entire panels, global blur, rainbow colors, photorealism, a shark, copied logos, or any phrase AI. This must capture cold isolation, digital life, a functioning old machine in a damaged world.
```
