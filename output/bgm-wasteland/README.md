# 开场 BGM · 空旷废土版试听

原曲：杉森雅和《序章 ～“夜”の始まり》，沿用用户提供的素材及现有“主旋律降全音”版本。本说明记录加工来源，不构成原创或授权证明。

- `夜之始_空旷废土_试听.mp3`：约 55 秒完整试听，首尾加短淡入淡出，方便单独播放。
- `gameplay-bgm-wasteland-v2.wav`：24-bit 无损循环母版，44.1 kHz、双声道、2,419,200 帧，140 BPM、32 小节、54.857142857 秒。
- `gameplay-bgm-wasteland-v2.mp3`：已接入游戏的 192 kbps 循环文件，保留作者 ID3 署名；首尾包含各 1,536 帧编码保护区，运行时参考签名已同步更新。新签名、有效帧数及解码偏移记录于 `render-report.json`。
- `loop-boundary-check.wav`：实际 MP3 解码后的循环末 6 秒与起始 6 秒拼接，供检查接缝。

处理保留现有音高、速度与旋律结构。通过双声道共享频谱掩模减弱瞬态，柔化高频，加入稀疏交错回声、长尾空间和微弱风声。频谱处理不是独立分轨，部分和声与短音也会连带变化。空间尾音回绕到循环开头，循环母版不作整段淡出。

游戏现使用 `public/survival/assets/audio/gameplay-bgm-wasteland-v2.mp3`，原版 `gameplay-bgm-v1.mp3` 原样保留。离港音乐、声音开关、游戏逻辑与存档均未修改。

复现：使用带 numpy、scipy、soundfile、lameenc 的 Python 运行 `scripts/render-wasteland-bgm.py 原有无损参考.wav --output-dir output/bgm-wasteland`。脚本校验输入 WAV 的 SHA-256，并在报告中记录输出校验和、峰值、削波数和解码签名匹配结果。
