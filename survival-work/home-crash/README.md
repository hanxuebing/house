# 首页直升机资产

- `utility-helicopter.blend`：可编辑的机体、独立的旋翼轴心和模型预览灯光。打开后可直接切到摄像机视图检查轮廓。
- `build-model.py`：从网格截面重建当前基础模型。需要重建时才运行；脚本会覆盖 `.blend` 和网页用的 `.glb`。

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' --background --factory-startup --python-exit-code 1 --python survival-work/home-crash/build-model.py -- --preview
```

`--preview` 可省略；启用时在 `work/home-crash/utility-helicopter-preview.png` 生成模型预览。手动编辑 `.blend` 后，选择 `UtilityHelicopter` 及其子对象导出到 `public/survival/assets/home-crash/utility-helicopter.glb`，不要选择摄影棚。保留 `MainRotor` 和 `TailRotor` 节点名、各自的轴心以及 glTF 的 Y-up 转换。飞行、遮挡和特效在 `src/game/home-crash` 中独立制作，不需要嵌入模型动画。
