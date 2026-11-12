# 第17街区自建部署

生产入口为 [https://asi.antnest.top](https://asi.antnest.top)。Vue 页面和 API 由同一个应用镜像提供。服务器上现有的 `study-yii2` Nginx 根据域名把公网请求转到 `district17-ingress` 网络中的 `district17-house-app:8080`。从宿主机可用 `127.0.0.1:14177` 检查应用，`study-yii2` 的本机入口是 `127.0.0.1:18882`。

## 一条命令发布

在 Windows 或 macOS 上，提交并推送 `dev` 后，在仓库根目录运行以下命令。需要项目要求的 Node.js、pnpm，以及可访问 Git 远端和部署服务器的 Git、SSH 和 SCP。

```sh
node deploy/self-hosted/deploy.mjs
```

也可以先检查远程分支、线上版本和公网连通性。

```sh
node deploy/self-hosted/deploy.mjs --dry-run
```

脚本在独立工作树里把已推送的 `origin/dev` 合入 `master`，测试和构建通过后推送到 `origin/master`。服务器用已部署的 Dockerfile 构建镜像并更新游戏容器。服务端验证失败时，脚本会恢复上一个应用镜像。遇到合并冲突或 `master` 的部署配置有变动时，脚本会保留工作树供检查。

## 手动发布

1. 在 `dev` 开发，运行 `pnpm test` 和 `pnpm run build`，提交并推送。要发版时先同步远端，将最新 `dev` 合入 `master`，保留 `master` 上的部署配置。合并后再验证并推送到 `origin/master`。
2. 在本地 PowerShell 中从远程 `master` 打包本次提交。下面的命令只打包 Git 跟踪的文件，服务器端的构建配置由部署目录提供。

```powershell
git fetch origin
$sha = (git rev-parse origin/master).Trim()
$archive = Join-Path ([System.IO.Path]::GetTempPath()) "$sha.tar.gz"
git archive --format=tar.gz --output=$archive $sha
ssh root@211.101.246.225 'install -d -m 0700 /www/district17-house/build'
scp $archive "root@211.101.246.225:/www/district17-house/build/$sha.tar.gz"
$sha
```

3. 登录服务器，将 `sha` 换成本次发布的完整提交 SHA，再构建镜像。项目 Dockerfile 使用已验证的 Amazon ECR 官方 Node 镜像，按摘要固定基础镜像。

```bash
cd /www/district17-house
sha='替换为上一步输出的完整 SHA'
work="build/$sha"
image="district17-house:$sha"
mkdir -m 0700 "$work"
tar -xzf "build/$sha.tar.gz" -C "$work"
docker build --file Dockerfile --build-arg "GIT_COMMIT=$sha" --tag "$image" "$work"
docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image"
```

4. 核对镜像标签里的 SHA，再更新应用。单实例切换期间游戏可能短暂不可用。Nginx 通过 Docker 服务名连接更新后的容器。同一时间只执行一轮发布。

```bash
unset DISTRICT17_IMAGE
if test "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" = "$sha" &&
   DISTRICT17_IMAGE="$image" docker compose --env-file release.env up -d --pull never --wait --wait-timeout 90 app &&
   curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:14177/ &&
   curl -fsS --max-time 10 http://127.0.0.1:14177/api/health &&
   curl -fsS --retry 6 --retry-delay 2 --max-time 10 \
     --resolve asi.antnest.top:443:127.0.0.1 https://asi.antnest.top/api/health; then
  cp release.env release.previous.env &&
    printf 'DISTRICT17_IMAGE=%s\n' "$image" > release.next.env &&
    mv release.next.env release.env
else
  docker compose --env-file release.env logs --tail 50 app
  docker compose --env-file release.env up -d --pull missing --wait --wait-timeout 90 app
fi
```

5. 从服务器外打开生产首页，核对 `https://asi.antnest.top/api/health`，再确认运行容器的提交 SHA 与 `origin/master` 一致。验证完成后可以清理本次源码归档和解包目录。保留当前镜像及上一版镜像供回滚。

```bash
docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' district17-house-app-1
```

## 回滚

发布中验证失败时，`release.env` 仍记录上一个已确认版本，上面的命令会重新启动它。已完成发布后才发现问题时，用 `release.previous.env` 里的镜像回退。首版没有上一版记录。

```bash
cd /www/district17-house
unset DISTRICT17_IMAGE
if previous=$(docker compose --env-file release.previous.env config --images) &&
   DISTRICT17_IMAGE="$previous" docker compose --env-file release.env up -d --pull missing --wait --wait-timeout 90 app &&
   curl -fsS --retry 6 --retry-delay 2 --max-time 10 \
     --resolve asi.antnest.top:443:127.0.0.1 https://asi.antnest.top/api/health; then
  cp release.previous.env release.env
else
  docker compose --env-file release.env up -d --pull missing --wait --wait-timeout 90 app
fi
```

## 域名和证书

- `asi.antnest.top` 的 A 记录指向 `211.101.246.225`。公网 `80` 和 `443` 分别映射到 Nginx 容器的 `18080` 和 `18443`。HTTP 验证路径由 Nginx 从 `acme-webroot/` 提供，其余 HTTP 请求跳转到 HTTPS。
- `/www/studyii2/compose.override.yaml` 链接到 `/www/district17-house/nginx.override.yaml`。Nginx 使用 `nginx/asi-http.conf` 和 `nginx/enabled/asi-https.conf`。重建 Nginx 可能短暂中断 `18882`。
- 宿主机的 root cron 每天北京时间 11:17 运行 `renew-cert.sh`。Certbot 在续期成功后平滑重载 Nginx。正式证书及其续期配置在 `letsencrypt/`，日志在 `certbot-logs/`。

```bash
cd /www/district17-house
sh renew-cert.sh --dry-run --no-random-sleep-on-renew --run-deploy-hooks
```

重新搭建服务器时，先准备 `district17-ingress` 网络和同名的应用服务别名，再恢复 Nginx 的覆盖配置、证书目录和续期任务。需要重新签发证书时，先让公网 HTTP 的验证路径可访问，再运行下面的命令。证书签发成功后启用 HTTPS 配置，并运行 `nginx -t` 再重载。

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
| `nginx.override.yaml`、`nginx/` | 现有 Nginx 的域名配置、HTTPS 源文件和启用的配置 |
| `renew-cert.sh`、`letsencrypt/`、`acme-webroot/`、`certbot-work/`、`certbot-logs/` | 证书续期、验证和排障 |
| `build/` | 发布用临时目录。首版的 `build/984c87c/candidate.env` 仍由在运行的容器记录。下次发布后确认容器使用 `release.env`，再删除旧文件。 |

游戏存档保存在浏览器站点数据中。在同一个 HTTPS 地址更新应用时，玩家可以继续读取原来的存档。换域名或端口时，先从旧地址导出，再到新地址导入。
