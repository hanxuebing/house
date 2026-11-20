# 从改一个物品名开始学开发、测试和部署

这份指南以“修改木材的英文名，下次进入游戏时看到新名称”为练习。完成后，你可以沿着一次请求找到管理页面、Go 处理函数、MySQL 记录和游戏里的显示位置，也能判断一次修改需要改代码、重建镜像，还是只需在后台保存。

## 先认清正在运行的服务

| 浏览器访问哪个入口 | 当前由谁处理 | 去哪里读代码 |
| --- | --- | --- |
| 游戏首页、资源、`/api/health`、`/api/decision` | Vue 3 游戏 + Node 游戏服务。Jev 决策请求走游戏服务 | [游戏服务入口](../server/index.ts)、[静态资源处理](../server/app.ts)、[Jev 处理函数](../server/legacy-api.mjs) |
| `/admin/`、内容编辑、玩家记录、用户管理 | Go/Gin 渲染 HTML 表单，验证会话及角色并访问 MySQL | [路由与权限](../server/admin/http.go)、[页面模板](../server/admin/templates/)、[数据库表](../server/admin/schema.sql) |
| `GET /api/content`、`POST /api/player-entry` | Gin 向游戏提供多语言配置，并接收匿名进入记录 | [内容读写](../server/admin/catalog.go)、[玩家记录](../server/admin/players.go) |

后续设计会把管理页面改为独立的 Vue 3 应用，把现有 Node 游戏服务迁到 Go。读现在的代码先从上表进入。目标目录、配置下发与监控设计见[目标架构](content-admin.md#目标架构与迁移范围)。

## 在本机跑起来

下面的命令使用 Windows PowerShell，两个终端都从仓库根目录开始。准备项目锁定的 pnpm、可运行项目的 Node（项目验证使用 Node 24）及 Go 1.26 或更高版本。后台联调另需一个 MySQL 8 开发库，以及能在该库中建表、读写的账号。仅学习游戏端时可直接安装依赖并运行 `pnpm dev`。

**终端一启动管理服务。** 先安装依赖并生成后台可搜索的默认内容目录。

```powershell
pnpm install --frozen-lockfile
pnpm run admin:catalog
$env:CONTENT_CATALOG = (Resolve-Path .\server\admin\catalog.json).Path
```

将下面的地址、开发库名、账号和两个文件路径换成你的本地值。口令文件放在仓库外，各存一行口令。首次启动会用初始管理员口令创建 `admin`，口令需为 12 至 72 个 UTF-8 字节。后续重启沿用数据库中的账号。

```powershell
$env:MYSQL_ADDRESS = '127.0.0.1:3306'
$env:MYSQL_DATABASE = 'district17_dev'
$env:MYSQL_USER = 'district17_dev'
$env:MYSQL_PASSWORD_FILE = 'C:\district17-local\mysql-password.txt'
$env:ADMIN_INITIAL_PASSWORD_FILE = 'C:\district17-local\admin-initial.txt'
$env:PUBLIC_ORIGIN = 'http://127.0.0.1:5173'
go -C server/admin run -tags=nomsgpack .
```

**终端二启动游戏并启用后台代理。** Vite 会将后台请求转到本机 4180 端口，将 Jev 请求转到本机游戏 API。浏览器始终使用与 `PUBLIC_ORIGIN` 一致的地址，以便登录和保存。

```powershell
$env:DISTRICT17_ADMIN = '1'
pnpm dev
```

打开 [本机游戏](http://127.0.0.1:5173/) 和 [本机后台](http://127.0.0.1:5173/admin/)。访问 [游戏健康检查](http://127.0.0.1:5173/api/health) 应看到 `ok: true`，访问 [内容接口](http://127.0.0.1:5173/api/content) 应看到 `languages` 与 `translations`。前者可单独检查游戏服务，后者会经过 Gin 和 MySQL。

## 跟踪一次英文改名

1. 在本机后台用 `admin` 登录。搜索 `term:item.wood`，打开条目，记下 English 当前的值，以及它来自默认值还是已有的运营修改。
2. 把英文临时改成 `Wood (local test)` 并保存。查看浏览器开发者工具的 Network，可以看到表单提交到 `POST /admin/entry`。Go 根据内容 ID、语言和当前版本校验，再写入 MySQL 的 `translations` 表。同一物品的不同语言可以独立编辑。
3. 打开内容接口，查找 `translations.en["term:item.wood"]`。看到刚保存的值，就说明服务端已完成发布。游戏在页面启动时读取一次快照，已打开的游戏继续使用进入时的那一版。
4. 在同一站点把游戏切到 English，重新进入已有存档，在显示木材的界面核对名称和数量。新名称应出现，原有数量与进度应保留。前端按照稳定 ID 取显示文本，存档仍用 `wood` 记录资源。[游戏启动时读取配置](../src/main.ts) · [语言快照](../src/survival/engine/i18n/publication.ts)
5. 练习结束后，原先使用默认值的条目点“恢复默认”，原先已有运营修改的条目填回步骤 1 记录的值。重新打开游戏核对。日常翻译编辑保存后即可生效；开发者在源码新增条目时，才需要重新生成目录并重启本地后台。[语言包分类](../src/survival/engine/i18n/README.md)

可以再用两个标签页打开同一条英文译文。第一个保存后，第二个用旧版本保存应收到 409。这个练习可以看到 `revision` 如何防止后提交的人覆盖先前的修改。

## 为一次改动选择测试

下列命令都从仓库根目录执行。前两项分别验证游戏侧和 Go 侧，真实数据库测试另外运行。

| 想确认的行为 | 命令或操作 | 通过时的证据 |
| --- | --- | --- |
| 游戏能读取语言覆盖，既有存档和匿名上报行为正常 | 先执行 `pnpm run build:engine`，再执行 `node --import tsx --test tests/content-catalog.test.mjs tests/content-save.test.ts tests/player-entry.test.ts` | 测试实际运行，均通过 |
| Go 能校验译文中的参数和术语占位符 | `go -C server/admin test -count=1 -tags=nomsgpack ./...` | Go 报告 `ok`。可再运行 `go -C server/admin vet -tags=nomsgpack ./...` 做静态检查 |
| 登录、只读权限、并发写入、撤销会话能与真实 MySQL 一起工作 | 使用下方的数据库测试命令 | 输出中出现并通过 `TestMySQLAdministration` |
| 玩家真的能看见新名称 | 在浏览器完成上节练习，再用只读账号登录查看条目 | 重进游戏显示新名称，存档数量一致；只读账号可查且没有编辑入口 |
| 游戏服务接口修改后兼容现有调用方 | 编译引擎后运行 `node --import tsx --test tests/server.test.ts` | 现有静态资源、健康和决策接口用例通过 |
| 准备交付跨模块改动 | `pnpm test`，再运行 `pnpm run build` | 全套 JS/TS 测试通过，类型检查和生产构建成功，生成 `dist/` |

**真实数据库测试会创建表和数据。** 在单独的 PowerShell 窗口中，按上面的方式设置 `CONTENT_CATALOG`、`MYSQL_ADDRESS`、`MYSQL_USER` 和 `MYSQL_PASSWORD_FILE`。让测试账号可以访问一个新建的空库，库名以 `district17_test_` 开头，然后运行以下示例。每次重跑都需要空库，测试结束会保留数据供检查。[实库测试源码](../server/admin/integration_test.go)

```powershell
$env:MYSQL_DATABASE = 'district17_test_learning_01'
go -C server/admin test -count=1 -tags="nomsgpack integration" -run TestMySQLAdministration -v ./...
```

## 从本机到 ASI

| 环境 | 操作与观察点 |
| --- | --- |
| 本机开发 | Vite 在 5173 提供浏览器入口，Gin 在 4180，游戏开发 API 默认在 4178。修改源码、调试表单和测试新译文都可以在这里完成。 |
| ASI 内部联调 | `district17-internal` 的游戏服务提供联调入口，后台和专用 MySQL 在同一个 Compose 项目。部署脚本从同一版本的源码构建两个镜像，检查首页、健康接口、内容接口和登录页，检查通过才更新 `current`。[内部环境操作](../deploy/self-hosted/README.md#内部联调环境) · [内部部署脚本](../deploy/self-hosted/internal-up.sh) |
| ASI 公网 | 生产发布同步远程分支，将最新 `dev` 合入 `master`，保留生产配置并验证，再推送 `origin/master`。发布脚本核对游戏和后台运行容器的提交 SHA。发布前可先执行下方只读预检。[公网发布流程](../deploy/self-hosted/README.md#公网-asi-发布) |

**查看内部环境**时，在有 SSH 权限的开发机打开隧道并保持窗口开启。在浏览器打开 [内部游戏](http://127.0.0.1:14179/) 或 [内部后台](http://127.0.0.1:14179/admin/)。不同端口对应不同浏览器存储，在 5173 创建的本机存档与 14179 的内部环境各自独立。

```powershell
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:14179:127.0.0.1:14179 root@211.101.246.225
```

**学习公网发布流程**时，可以先阅读脚本，或在具备 Git、SSH 和站点访问权限的开发机执行预检。带 `--dry-run` 的命令读取远程分支。已有线上游戏时，它核对生产容器版本并探测公网首页和健康接口。首次发布时，它检查公网网关和宿主机部署文件。去掉该参数会进入实际发布流程。[发布入口](../deploy/self-hosted/deploy.mjs)

```powershell
node deploy/self-hosted/deploy.mjs --dry-run
```

**回退时先判断改了什么。** 单条译文有误，在后台恢复原值。应用版本有问题，按运行手册核对上一版游戏与后台镜像，保留 MySQL 数据卷，回退后检查首页、健康、内容和后台登录。镜像回退保留期间写入的运营数据。历史验证记录分别列出在本机、内部环境和公网执行过的步骤。[手动发布与回滚](../deploy/self-hosted/README.md#手动发布与回滚) · [验证记录](changes/content-admin/change-record.yaml)

## 接下来如何读迁移方案

| 下一阶段 | 读代码或做验收时关注什么 |
| --- | --- |
| Gin 表单迁到 Vue 3 后台 | 先让现有权限和版本检查同时支持管理 JSON 接口，再迁页面。用同一组场景验证登录、只读访问、编辑冲突和刷新直达链接。 |
| Node 游戏服务迁到 Go | 用相同请求与模拟 Jev 上游对照两套服务。核对静态资源缓存、缺失文件、决策超时，以及本地双击启动和容器探测。 |
| 增加监控与服务配置 | 现有玩家表可看同一浏览器的新开和继续次数。启动耗时、内容回退等运行指标属于后续设计。具体服务参数仍待确定，每项需先明确默认值、消费方、生效时机和读取失败时的行为。 |

要看为什么这样划分服务，读[开发设计](content-admin.md)。要看每一步做完怎样验收，读[行为说明](changes/content-admin/spec.md)和[分阶段实施计划](changes/content-admin/plan.md)。
