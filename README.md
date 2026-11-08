# 14号线高+园站 · Vue 3 + TypeScript + Phaser + Tailwind CSS v4

城市求生游戏的实际入口已迁到 `src/survival/`，终端、库存、按钮、火力仪表、阶段故事和弹窗由 Vue 响应式状态与事件管理。完整原生规则、事件目录、居民交涉、Phaser 场景和 ASCII / CRT 后处理均来自 TypeScript 源码。保留现有素材、数值、操作入口及存档格式。

## 运行

需要 Node.js 22.12 以上（建议 Node.js 24）及 pnpm 11。

```powershell
pnpm install
pnpm dev
```

开发入口为 `http://127.0.0.1:5173/`。该命令先编译核心包，再同时运行核心 TypeScript watch、Vite 和 4178 的 Jev 接口。修改核心会重新编译并整页刷新，避免重复创建原生订阅。

```powershell
pnpm build
pnpm start
```

正式入口为 `http://127.0.0.1:4177/`。`pnpm preview` 使用相同 Node 服务，包含可选 Jev 接口。也可双击 `start.cmd` 在后台启动；依赖需先安装，源码改动后需重新构建。服务默认只监听本机，不结束未知进程。`PORT` / `HOST` 可配置生产服务；开发 API 端口改动时同步修改 Vite 代理。

## 源码结构

| 目录 | 职责 |
| --- | --- |
| `src/survival/ui/` | Vue 3 + TS 组件，包含终端、行动、仪表、阶段故事、Key、居民与情报弹窗 |
| `src/survival/controller.ts` | 类型化响应式状态、输入、交涉、工作区与生命周期协调 |
| `src/survival/domain/` | 居民、路线、存档扩展、模型选择、本地反馈、字形和场景投影 |
| `src/survival/render/` | Phaser 人物、场景、炉火、肖像、ASCII 与 CRT 后处理 |
| `src/survival/engine/` | 完整原生规则及事件目录的 TypeScript 工作区包 |
| `src/survival/styles/` | 已迁入构建流程的原生布局与终端皮肤 |
| `src/styles/tailwind.css` | Tailwind CSS 4.3.4、终端色彩主题及工具类 |
| `src/game/runtime.ts` | 唯一组合入口：构造核心、显式初始化、连接 Vue 与 Phaser |
| `server/` | 本地 / 生产静态服务与可选 Jev API |
| `public/survival/assets/` | 保持原始字节的素材与方向稿分层 |
| `public/survival/` 的旧 JS | 保留的旧版兼容入口、许可证和回归对照源码；新主入口不加载这些应用模块 |

核心通过 `@district17/survival-engine` 包导入，`build:engine` 真实编译全部规则并生成声明。Vue、领域逻辑和渲染使用严格类型检查。仅核心包保留原 JS 的省略参数、阶段性空值及动态状态路径兼容选项，细节见 `src/survival/engine/README.md`；没有使用 `@ts-nocheck` 或 `noCheck` 跳过逻辑。

原生地图、战斗、建造、分工、背包、制造和飞行的完整操作台仍保留 jQuery DOM 兼容接口；对应玩法实现已迁为 TS。第三方 jQuery 和三个插件仍使用原版本，不升级其运行行为。Vue 使用稳定的 DOM 岛承载这些节点，单独负责新增终端与弹窗。游戏按整页生命周期运行，刷新会恢复同一存档。

菜单提供“立即保存”，成功写入当前浏览器后显示“已保存”，存储失败会显示失败反馈。原有状态变化触发的自动保存继续保留，另每 2 秒及页面隐藏、离开前补存运行现场；主动导入存档后暂停旧页面的写入，避免刷新前覆盖刚导入的进度。`expedition-save.ts`、`event-save.ts` 和 `flight-save.ts` 使用独立版本字段保存探索、事件战斗与飞行现场；初始化后恢复，兼容没有这些字段的旧存档。探索地图仍在返营时才正式提交，死亡清除本次现场，恢复过程不会再次扣除出发物资或重发场景奖励。FIELD LOG 沿用最近 24 条的显示与清理规则。

首次进入游戏会询问是否开启声音，可选“开启声音”或“静音进入”，按 Esc 也可静音进入。菜单中可直接开启或关闭声音，同时控制游玩背景音乐和按钮音效。背景音乐使用 44.1 kHz、192 kbps MP3，在首次点击或按键后启动；通常按 140 BPM、32 小节精确循环，静音或页面隐藏时暂停并保留位置，返回后续播。声音选择独立保存在当前浏览器，不写入或改变游戏存档；浏览器无法保存偏好时，本页仍可正常切换。素材来源与编码信息见 `public/survival/assets/audio/README.md`。

“情报记录”位于下方“街区记录”标题旁，解锁城市地图或已有情报时显示。探索期间仍有未核验路线时，入口边框循环流光；返营或全部核验后停止，减少动态效果时保留静态提示。弹窗按地点、相对炉火方位和核验状态对齐，未核验以红字标注，可勾选全部、已核验或未核验进行筛选；筛选只影响本页显示，不写入存档。

Tailwind v4 使用 `@tailwindcss/vite`、`@theme` 和工具类。未加载全局 preflight reset，保留原生 700px 地图与滑动面板几何。CSS 模块进入 Vite 构建流程，动态深色模式样式仍从原静态路径兼容加载。

页头的阶段故事以章节编号、标题和摘要呈现，展开后阅读正文并回看灾后背景。阶段文案集中在 `src/survival/domain/story.ts`，按已有游戏进度只读选择，不增加存档字段。后续扩写各阶段时可直接修改标题、摘要和段落。

页头保留 64px 设计高度，右侧“操作台”按钮打开独立弹出面板；建设、分工和背包快捷键也打开同一面板。营地内可用关闭按钮、Esc 或点击遮罩返回，开启与关闭不会重新创建原生控制节点。探索、制造、运输艇、飞行和事件期间自动显示必要面板，原有规则、地图和存档保持兼容。点火、搜集与陷阱统一使用右侧行动栏。显示设置入口已移除，场景沿用默认参数及系统减少动态偏好。

“新的一局”使用独立的终端风格确认窗口，保留“重开？”、“重开游戏？”和“是 / 否”按钮；不会触发操作台，取消或按 Esc 都保留当前进度。

新游戏首次点火时，径向火光从炉火中心缓慢扩散，3 秒后达到当前火力对应的照明范围；炉火与火星同步渐亮，远处保留暗场。已有存档读入与之后添柴不重播首次扩散；后续添柴及火力减弱时，火光亮度、周围照明范围与暖色均以约 1 秒平滑过渡。后台冻结视觉计时，系统减少动态效果时直接显示稳定光照。过渡仅存在本页内存中，不增加或更改存档字段。

## 按钮说明

鼠标停留约250毫秒显示按钮作用；键盘聚焦时立即显示。禁用按钮、动态生成的原生按钮、弹窗和职业／背包增减控件也有说明。费用、冷却和可用条件直接读取现有界面与状态，不触发动作或模型调用。提示沿用终端配色，自动避让窗口边缘。

文案与只读规则在 `src/survival/hints/button-help.ts`，浮层在 `src/survival/ui/ButtonHintLayer.vue`，事件委托和定位在 `src/survival/hints/overlay.ts`，样式在 `src/survival/styles/button-hints.css`。

## 动态地形地图

外出探索时，完整操作台默认显示实时 ASCII 地形指挥屏。原地图的 61×61 坐标、地标和迷雾直接驱动画面；扫描光带、玩家脉冲、探索显现、等高线与海拔剖面由 Canvas 实时绘制，不使用生成图片作为背景。山脊与高程是稳定的显示推演，不改变通行、补给消耗和原生规则，也不新增存档字段。未知区域不参与高度统计与剖面。

方向键 / WASD、地图方向点击与底部方向按钮均按原规则单步移动。1× / 2× / 4× 可切换地图比例，指针悬停查看已知格的地标与高程；顶部显示本次探索的全部物品与背包余量。可随时切换「原字符地图」，事件和战斗期间自动显示原生操作台，结束后恢复所选地图。场景动态开关与系统减少动态设置同样控制扫描和脉冲；安全返营保存发现，死亡按原规则丢弃本次发现。

地形模型在 `src/survival/domain/terrain.ts`，画面在 `src/survival/render/terrain-display.ts`，原生输入与生命周期连接在 `src/survival/terrain-runtime.ts`。

## 检查

```powershell
pnpm typecheck
pnpm test
pnpm build
```

检查覆盖新 TypeScript 核心的初始化、点火、资源、居民生产、地图、战斗、返营、死亡、运输艇、制造与销毁；完整事件和配方目录与保留的旧实现对照。还覆盖新领域模块的本地 / 模拟 Jev 互动、Vue 组件和控制器、场景及后处理。测试不会向真实模型账户发起收费调用。Node DOM / VM 检查不能替代浏览器 GPU 画面验收。

## 存档与 Jev

存档键保持 `district17-survival-state-v1`，语言键保持 `district17-survival-language`。同一入口刷新可继续已有进度；不同协议、主机或端口的浏览器存储独立。从原 4176 迁移到 4177 / 5173 时，在旧操作台导出，再到新入口导入。

不配置 Key 也可完成全部生存、探索及结局。Jev 仅在主动居民交涉时增加回应变化，物资、奖励和线索仍由本地规则结算。Key 仅在本页内存中，经同源接口转发到固定 `https://api.360.cn/v1/systemone`，模型 `typesafe/jev-latest`，不进入存档、配置或日志。模型连接失败、限流和超时会使用本地反馈；主动调用产生对应账户费用。

依赖由 `pnpm-lock.yaml` 固定；`pnpm-workspace.yaml` 仅允许 esbuild 所需安装脚本，将缓存放在 `.cache`。Git 忽略依赖、构建产物、缓存、日志及环境密钥文件。

## 来源

原生系统衍生自 [A Dark Room](https://github.com/doublespeakgames/adarkroom)，固定上游提交 `1fada4620b6c66bd07bf15a3f1eb8223df8bc1d7`。保留 MPL-2.0、原作者声明、源文件分段注释及导入清单。见 `src/survival/engine/LICENSE.md`、`source-receipt.json`、`public/survival/LICENSE.md` 和 `survival-work/upstream-lock.json`。Phaser、Vue、Tailwind 及其他依赖遵循各自许可证。方向稿切片记录见 `STUDY-CUTS.md` 与 `STUDY-LAYERS.md`。
