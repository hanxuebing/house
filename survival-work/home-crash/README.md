# 首页直升机资产

- `utility-helicopter.blend`：可编辑的虚构军用运输直升机，包含独立的旋翼轴心和模型预览灯光。打开后可直接切到摄像机视图检查轮廓。
- `build-model.py`：重建机体、蒙皮细节与旋翼。网页导出按轴心和材质合批，Blender 源文件仍保留可分别编辑的部件。需要重建时才运行；脚本会覆盖 `.blend` 和网页用的 `.glb`。

- `weathering.py`：烘焙机体的掉漆、氧化、接缝积灰和排气热变色；颜色与粗糙度／金属度分别打包在两张 UV 图集内，随 `.blend` 和 `.glb` 保存，不需要网页额外请求贴图。

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python survival-work/home-crash/build-model.py -- --preview
```

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' --background --factory-startup --python-exit-code 1 --python survival-work/home-crash/build-model.py -- --preview
```

`--preview` 可省略；启用时在 `work/home-crash/` 生成三分之四侧视预览 `utility-helicopter-preview.png` 和近机头预览 `utility-helicopter-approach.png`。手动编辑 `.blend` 后，选择 `UtilityHelicopter` 及其子对象导出到 `public/survival/assets/home-crash/utility-helicopter.glb`，不要选择摄影棚。保留 `MainRotor` 和 `TailRotor` 节点名、各自的轴心以及 glTF 的 Y-up 转换。飞行、遮挡和特效在 `src/game/home-crash` 中独立制作，不需要嵌入模型动画。
