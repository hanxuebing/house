# 第17街区 · Vue 3 + TypeScript + Phaser

基于现有第17街区 1.4 游戏建立的独立项目。Vue 3 承载终端界面，TypeScript 负责启动、集成边界和本地服务，Phaser 负责场景、人物、炉火及显示效果。继续使用已经认可的方向稿切片、ASCII / CRT 配色与动画。

完整玩法内核和当前适配层保留为 JavaScript，位于 `public/survival/`。这次迁移没有删减采集、炉火、建造、居民分工、背包、城市地图、战斗、科技、运输艇和结局，也没有把原内核全部改写为 TypeScript。Vue 静态游戏壳里的指定 DOM 区域交由原玩法更新，避免两个框架同时管理同一批动态节点。

原内核按整页生命周期运行。开发时修改游戏集成会整页刷新，以免重复安装原生状态订阅；本版不支持在同一文档内反复挂载游戏或用路由切换重启。Vue 卸载会取消适配层的模型请求、仪表和 Phaser 实例，原结局中少数直接计时器仍以整页销毁为边界。

## 安装与运行

建议使用 Node.js 22.12 以上或 Node.js 24，并安装 pnpm 11。在本项目目录运行：

```powershell
pnpm install
pnpm dev
```

开发入口为 `http://127.0.0.1:5173/`，Vite 将 `/api` 转发至本地 `4178` 接口服务。`dev` 同时启动前端和接口；只启动其中一项可运行 `pnpm dev:client` 或 `pnpm dev:api`。

构建并启动正式入口：

```powershell
pnpm build
pnpm start
```

正式入口为 `http://127.0.0.1:4177/`，前端文件与 Jev 接口由同一个 Node 服务提供。`pnpm preview` 使用同一个服务，因此也包含可选 Jev 接口。

也可双击 `start.cmd`，或执行 `pwsh.exe -NoProfile -File .\scripts\start-local.ps1`，在后台启动正式服务。脚本要求依赖已安装；没有构建文件时会先构建。它不会结束其他占用端口的进程，也不会自动打开浏览器。需要其他端口时使用 `-Port 4180`。修改过源码后请先重新执行构建。

依赖版本由 `pnpm-lock.yaml` 固定。`pnpm-workspace.yaml` 仅允许 esbuild 所需安装脚本，并将安装缓存与 store 放在项目 `.cache` 中。接口默认只监听 `127.0.0.1`；可以用 `PORT` / `HOST` 环境变量配置服务地址。若单独修改开发接口端口，需要同步修改 Vite 代理目标。

## 检查

```powershell
pnpm typecheck
pnpm test
pnpm build
```

测试包括保留下来的原生规则、素材与适配层回归测试，以及新增的 Vue 壳结构和本地服务测试。本地服务测试使用模拟模型响应，不会向真实智脑账户发起收费请求。自动化检查不能代替真实浏览器中的画面和交互验收。

## 存档迁移

存档键仍为 `district17-survival-state-v1`，语言键仍为 `district17-survival-language`，不会覆盖其他游戏存档。浏览器存储按协议、主机与端口隔离，因此原来的 `127.0.0.1:4176` 与新的 `5173` / `4177` 各自保存进度。

要继续原来的进度，请在旧游戏的完整操作台中导出存档，再到新游戏中导入。同一端口上的页面刷新会继续使用该入口已有的进度。迁移项目不会自动读取另一个浏览器源的存档，也不会清除原 C 盘项目。

## 可选 Jev

不配置 Key 时使用本地角色反应，全部生存、探索和结局都能完成。配置 Key 后，主动与居民交涉时可使用 Jev 为回应选择增添变化；物资、奖励、路线和存档仍由本地规则验证和结算。

Key 只保存在当前页面内存中，通过同源接口短暂转发到固定的 `https://api.360.cn/v1/systemone`，模型为 `typesafe/jev-latest`。它不会写入存档、配置文件或日志；刷新后需要重新输入。调用失败、限流或超时会回到本地回应。主动调用会产生对应智脑账户的费用。

`server/legacy-api.mjs` 保留原接口校验、来源检查、请求体限制、每 Key 限流和并发限制。`server/app.ts` 负责新项目的路由与构建文件服务；开发代理不改写 Host，以便保留原来源校验。

## 目录

| 路径 | 用途 |
| --- | --- |
| `src/components/GameShell.vue` | Vue 终端壳，保留所有现有操作入口与 DOM 锚点 |
| `src/game/` | TypeScript 游戏启动与生命周期边界 |
| `public/survival/script/` | 保留的完整原生生存玩法 |
| `public/survival/adaptation/` | 城市故事、居民交涉、Phaser 场景和终端适配 |
| `public/survival/assets/study-live-v1/` | 按认可方向稿拆出的实际场景图层 |
| `public/survival/index.html` | 原版兼容入口；主入口是根目录 `/` 的 Vue 应用 |
| `server/` | TypeScript 本地 / 生产服务及原 API 实现 |
| `survival-work/tests/` | 保留的规则、显示、素材与接口逻辑回归测试 |
| `tests/` | 新项目集成测试 |

原始项目保留在 C 盘原路径；新项目不依赖该目录才能运行。详细的旧项目记录见 `SOURCE-README.md`，视觉切片说明见 `STUDY-CUTS.md` 与 `STUDY-LAYERS.md`。

## 来源与许可证

原生生存系统衍生自 [A Dark Room](https://github.com/doublespeakgames/adarkroom)，固定上游提交为 `1fada4620b6c66bd07bf15a3f1eb8223df8bc1d7`。保留 MPL-2.0 许可证及原作者声明，见 `public/survival/LICENSE.md`、`public/survival/README.md` 与 `survival-work/upstream-lock.json`。原生源码来源校验仍由回归测试执行。Phaser、Vue 及其他依赖分别遵守各自许可证。
