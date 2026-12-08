# 第17街区：核战城市素材

工具：内置image_gen，2026-11-04。用户提交的两张图只作为终端色彩、ASCII荧光和气氛参考，没有作为图集素材直接复制。

参考：`C:/Users/hanxuebing/Downloads/下载 (1).jpg`、`C:/Users/hanxuebing/Downloads/Shark.jpg`。

原始生成文件：`C:/Users/hanxuebing/.codex/generated_images/01a181f0-cf85-7d33-9f25-a9a513bdc99d/exec-f98b28b4-5547-40db-b21a-8a6d10986af2.png`。

项目副本：`public/survival/assets/urban-ruins.png`。源PNG不重采样、不编辑；`index-urban.ps1`只读取alpha投影，寻找四行/每行四列的安全透明沟槽，再输出JSON裁切与共享底锚。1254×1254、16帧、753736完全透明像素、601520个alpha≥24像素、所有切线可见穿越数0。源SHA256见atlas.meta与inspection.json。

完整生成提示词：

> Create ONE production-ready original transparent PNG sprite atlas for a 2D post-nuclear urban survival game. Use the two supplied references for a late-1980s CRT instrument mood, muted jade/cyan and amber phosphor colors, isolated luminous details and strong readable silhouettes. This is a NEW game asset, not a copy of either reference, no shark or poster layouts. Art must be crisp 16-bit pixel art source sprites; the game will dynamically convert RGB to ASCII, so DO NOT bake letters, ASCII glyphs, text, UI panels, logos, scanlines or a screen background into this atlas. A perfectly regular 4-column by 4-row grid, sixteen clearly isolated objects in EXACT following row-major order. Row 1: ruined tall office tower with broken upper stories; partly collapsed apartment block; damaged hospital block without text; derelict factory with smokestack. Row 2: small improvised tarp shelter with empty open doorway; boarded broken storefront without text; concrete subway entrance stairs descending into darkness; abandoned rusted bus. Row 3: unlit barrel stove with an open top; compact salvaged power generator; battered portable radio with a small cyan display; improvised water filter with tanks and hoses. Row 4: modest stack of scavenged supply crates; old metal medical case with a small abstract cross; simple folding camp cot with worn blanket; broken streetlamp leaning slightly, lamp intact with one amber light. Buildings are viewed from a consistent shallow front 3/4 side-scroller/diorama camera, props likewise, feet/base downward. Each object must remain entirely within its grid cell with at least 12% completely transparent padding all around. Objects are never connected, no shared scenery, no floor slabs spanning cells, no title labels, no separators. True alpha transparency with absolutely no checkerboard/solid background. Detailed but restrained worn steel, dusty concrete, frayed canvas, stepped pixel edges and selective pale desaturated highlights; cyan instrument light and a few amber window pinpoints. Favor medium-light gray/green material faces over very dark silhouettes, readable on near-black. Tiny highlights only, no broad external glow, no blurry gradients, no soft photographic shading, no neon metropolis or moving cars. Keep exact 4x4 ordering. Each object distinct and ready for runtime alpha-bound cropping. Square composition.

运行时再使用真实ASCII字形与源RGB着色，避免把生成图里不可控的字符当作游戏文字。CRT与局部辉光由Phaser处理，UI文字仍在DOM中清晰显示。
