# 千钧一发自建部署

生产入口为 [https://asi.antnest.top](https://asi.antnest.top)，部署主机的 SSH 登录地址为 `root@211.101.246.225`。宿主机的 `nginx-public` 管理 `80/443`，通过 `district17-ingress` 网络转发到游戏和 Go 后台。游戏发布后可从宿主机访问 `127.0.0.1:14177` 检查应用。网关配置和运维文档在 `/www/nginx`。

## 公网 ASI 发布

服务器发布统一走 ASI 线上流程。提交并推送 `dev` 后，在 Windows 或 macOS 的仓库根目录运行以下命令。需要项目要求的 Node.js、pnpm，以及能访问 Git 远端和部署服务器的 Git、SSH 和 SCP。

```sh
# 一键全量部署（同时构建并发布游戏 + 遥测管理后台）
node deploy/self-hosted/deploy.mjs

# 分开脚本独立部署：仅构建并发布游戏（不影响线上遥测后台）
node deploy/self-hosted/deploy-game.mjs

# 分开脚本独立部署：仅构建并发布遥测管理后台（无需构建游戏镜像）
node deploy/self-hosted/deploy-admin.mjs
```

也可以先检查远程分支、线上版本和公网连通性。

```sh
node deploy/self-hosted/deploy.mjs --dry-run
node deploy/self-hosted/deploy-game.mjs --dry-run
node deploy/self-hosted/deploy-admin.mjs --dry-run
```

如果宿主机已启动公网 Nginx 且生产应用尚未部署，常规发布和预检命令会自动识别首次发布。先将待发布版本推送到 `origin/dev`。公网网关及后台所需的 Compose 配置、秘密文件与路由由宿主机提前准备，运维记录在 `/www/nginx/operations/gateways-only/`。

首次发布需要线上游戏、后台和数据库容器均未创建。也可以传入 `--bootstrap`，要求脚本严格检查这一状态。首次发布失败时移除本次新建的线上容器，保留数据卷。

脚本在独立工作树里把已推送的 `origin/dev` 合入 `master`，测试和构建通过后推送到 `origin/master`。服务器用已部署的 Dockerfile 构建镜像并更新游戏容器。服务端验证失败时，脚本会恢复上一个应用镜像。遇到合并冲突或 `master` 的部署配置有变动时，脚本会保留工作树供检查。

## 内容后台首次接入

后台和 MySQL 使用单独的 Compose 项目 `district17-content`。游戏容器使用宿主机的 `compose.yaml` 和 Dockerfile。首次发布需要在 `/www/district17-house` 准备 `compose.admin.yaml`。ASI 的生效路由在 `/www/nginx/public/conf.d/10-asi-https.conf`，宿主机首次发布前已配置后台路径。后续更改路由后，用 `/www/nginx/public/reload.sh` 检查配置并重载。

在部署服务器首次生成以下秘密文件。命令保留已存在的值。父目录仅 root 可访问，文件通过 Compose secret 单独挂入需要它的非 root 容器。

```bash
cd /www/district17-house
install -d -m 0700 secrets
( set -euC; umask 077
  for key in mysql_root mysql_password admin_initial; do
    if [ ! -e "secrets/$key" ]; then
      openssl rand -hex 24 > "secrets/$key"
    fi
    test -s "secrets/$key"
    chmod 0444 "secrets/$key"
  done
)
```

MySQL 8.4.13 仅连接内部数据库网络，数据卷名为 `district17-content_content_data`。保管三个秘密，备份该数据库，恢复演练时在独立实例还原后核对用户、语言和译文。浏览器游戏进度沿用原有本地存档。

常规发布仍使用上方的一条命令。开发机还需 Go 1.26 或更高版本运行后台单测。服务器需能获取 Go 构建镜像和 MySQL 镜像，并能用 python3 解析健康检查 JSON。发布程序先构建与验证同 SHA 的游戏、后台镜像，再启动 MySQL 和后台，探测同域目录及登录页，切换并检查游戏，最后写入两个镜像引用。后台容器通过 `/admin health` 检查目录服务及数据库。路由仅将 `/admin/`、`/api/content` 和 `/api/player-entry` 交给 Gin。

## 运维登录和口令轮换

首次登录使用 `https://asi.antnest.top/admin/`、账号 `admin` 和存放于服务器 `secrets/admin_initial` 的初始口令。请通过受控的密码管理器交付。普通账号在「用户管理」里创建，停用后需重新启用才能登录。

在服务器的 Bash 终端中执行以下命令可轮换高级管理员口令。新口令须为 12–72 个 UTF-8 字节，输入时不回显。成功后旧密码和旧管理会话同时失效。仅修改初始秘密文件不会轮换现有数据库账号。

```bash
cd /www/district17-house
read -rs -p '输入新的管理员口令：' new_admin_password
printf '\n'
printf '%s\n' "$new_admin_password" | docker compose --env-file release.env \
  -f compose.admin.yaml exec -T admin /admin rotate-admin
unset new_admin_password
```

## 手动发布与回滚

手工执行时，同样从已合并和验证的远程 master 的完整 SHA 打包 `git archive`。使用部署脚本中的服务器入口 `deploy-app.sh`，参数依次为部署目录、32 位十六进制 run ID、发布 SHA、当前容器 SHA 和归档 SHA-256；归档须放在 `build/deploy-<run ID>/source.tar.gz`。该入口持有与自动流程相同的发布锁，负责校验、双镜像构建、切换及失败恢复。

已完成发布后回退，先核对 `release.previous.env` 为预期版本，确保两个应用镜像仍在本机，以 root 从部署目录执行。首次上线前的版本只有游戏镜像时，停止后台容器并保留 MySQL。回退验证失败时脚本恢复当前记录对应的服务。

```bash
(
  set -euo pipefail
  cd /www/district17-house
  exec 9>.deploy.lock
  flock -n 9
  unset DISTRICT17_IMAGE DISTRICT17_ADMIN_IMAGE
  apply_release() {
    local record=$1
    if grep -q '^DISTRICT17_ADMIN_IMAGE=' "$record"; then
      docker compose --env-file "$record" -f compose.admin.yaml up -d --wait admin || return 1
      curl -fsS --max-time 10 https://asi.antnest.top/api/content |
        python3 -c 'import json,sys; assert "zh-Hans" in json.load(sys.stdin)["languages"]' || return 1
    else
      docker compose --env-file release.env -f compose.admin.yaml stop admin || return 1
    fi
    docker compose --env-file "$record" up -d --wait app &&
      curl -fsS --max-time 10 -o /dev/null https://asi.antnest.top/ &&
      curl -fsS --max-time 10 https://asi.antnest.top/api/health
  }
  if apply_release release.previous.env; then
    cp -p release.previous.env release.next.env
    mv release.next.env release.env
  else
    apply_release release.env
    exit 1
  fi
)
```

## 本地联合开发

1. 使用 MySQL 8 建立独立开发库及有该库建表、读写权限的账号。将 `MYSQL_ADDRESS` 设为 `127.0.0.1:3306` 或实际监听地址，设置 `MYSQL_DATABASE`、`MYSQL_USER`。通过 `MYSQL_PASSWORD_FILE`、`ADMIN_INITIAL_PASSWORD_FILE` 指向仓库外的凭据文件。初始管理员密码仅在创建账号时使用。
2. 在仓库安装前端依赖，执行 `pnpm run admin:catalog` 和 `pnpm run admin:build`（或直接 `pnpm run build:admin`）。将 `CONTENT_CATALOG` 设为刚生成的 `backend/admin/catalog.json` 的绝对路径。Go 默认从 `../../frontend/admin/dist` 提供 React 后台，也可用 `ADMIN_WEB_ROOT` 指定产物目录。
3. 设置 `PUBLIC_ORIGIN=http://127.0.0.1:5173`，进入 `backend/admin` 目录运行 `go run -tags=nomsgpack .`（或在根目录执行 `pnpm run dev:admin:api`）。默认监听 `127.0.0.1:4180`。
4. 另开终端，在仓库根目录设 `DISTRICT17_ADMIN=1` 后运行 `pnpm dev`。在同一浏览器访问 `http://127.0.0.1:5173/admin/` 和游戏首页。开发代理保留同源请求与 Cookie 语义。单独开发后台前端时可改用 `pnpm run dev:admin`，并将 Go 服务的 `PUBLIC_ORIGIN` 设为 `http://127.0.0.1:5180`。
5. 引擎默认语言包变化后重新导出目录并重启 Go 服务。数据库中的译文编辑直接在下一次打开游戏时读取。

常规验证为 `pnpm test`、`pnpm run build`（或分别 `pnpm run build:game`、`pnpm run build:admin`）和 `backend/admin` 目录下的 `go test -tags=nomsgpack ./...`。运行真实数据库集成测试时，先准备名称以 `district17_test_` 开头的全新空库，设置上述数据库变量与目录路径，在 `backend/admin` 目录执行 `go test -count=1 -tags="nomsgpack integration" ./...`。测试自行生成临时用户密码，保留测试库供核对。

## 域名和证书

- `asi.antnest.top` 的 A 记录指向 `211.101.246.225`。公网 `80` 和 `443` 由唯一的公网 Nginx 提供。HTTP 验证使用 `acme-webroot/`，其余 HTTP 请求跳转到 HTTPS。
- 公网 Nginx 由 `/www/nginx/public/compose.yaml` 管理，加载 `public/conf.d/` 内的站点配置。
- 宿主机的 root cron 每天北京时间 11:17 运行 `/www/district17-house/renew-cert.sh`。Certbot 续期成功后调用 `/www/nginx/public/reload.sh`。正式证书及其续期配置在 `/www/district17-house/letsencrypt/`，日志在 `/www/district17-house/certbot-logs/`。

```bash
cd /www/district17-house
sh renew-cert.sh --dry-run --no-random-sleep-on-renew --run-deploy-hooks
```

重新搭建服务器时，先准备 `district17-ingress` 网络和应用服务别名，再恢复公网 Compose、站点配置、证书目录和续期任务。需要重新签发证书时，先让公网 HTTP 的验证路径可访问，再运行下面的命令。证书签发成功后启用 HTTPS 配置，并运行 `/www/nginx/public/reload.sh`。

```bash
cd /www/district17-house
certbot certonly --webroot -w "$PWD/acme-webroot" --cert-name asi.antnest.top -d asi.antnest.top \
  --config-dir "$PWD/letsencrypt" --work-dir "$PWD/certbot-work" --logs-dir "$PWD/certbot-logs"
```

## 服务器文件

| 路径 | 用途 |
| --- | --- |
| `Dockerfile`、`compose.yaml` | 构建并运行应用镜像 |
| `release.env`、`release.previous.env` | 当前和上一版镜像记录 |
| `/www/nginx/public/` | 公网 Nginx 的 Compose、路由和重载脚本 |
| `/www/nginx/operations/gateways-only/` | 保留数据卷清理 Docker 的操作记录、首次发布说明和恢复材料 |
| `renew-cert.sh`、`letsencrypt/`、`acme-webroot/`、`certbot-work/`、`certbot-logs/` | 证书续期、验证和排障 |
| `build/` | 发布归档和构建使用的临时目录 |

游戏存档保存在浏览器站点数据中。在同一个 HTTPS 地址更新应用时，玩家可以继续读取原来的存档。换域名或端口时，先从旧地址导出，再到新地址导入。
