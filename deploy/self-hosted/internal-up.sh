#!/usr/bin/env bash
# Run from an extracted, versioned source snapshot on the ASI host.
set -euo pipefail
umask 077
release=${1:?Supply the source commit or Git tree ID}
[[ $release =~ ^[0-9a-f]{40}$ ]]
src=$(cd "$(dirname "$0")/../.." && pwd -P)
root=/www/district17-internal
install -d -m 0700 "$root" "$root/secrets"
exec 9>"$root/deploy.lock"
flock -n 9
project_filter=label=com.docker.compose.project=district17-internal
gateway_filter=label=com.docker.compose.service=gateway
active=$(docker ps -q --filter "$project_filter")
previous=''
if [[ -n "$active" ]]; then
  previous=$(readlink -f "$root/current")
  test -s "$previous/internal.env"
fi
for key in mysql_root mysql_password admin_initial; do
  if [[ ! -e "$root/secrets/$key" ]]; then
    openssl rand -hex 24 > "$root/secrets/$key"
  fi
  test -s "$root/secrets/$key"
  chmod 0444 "$root/secrets/$key"
done

game="district17-internal-game:$release"
admin="district17-internal-admin:$release"
docker build -f "$src/deploy/self-hosted/Dockerfile" --build-arg "GIT_COMMIT=$release" -t "$game" "$src"
docker build -f "$src/server/admin/Dockerfile" --build-arg "GIT_COMMIT=$release" \
  --build-arg "GAME_IMAGE=$game" -t "$admin" "$src"

# The secrets and volume are shared by revisions of this private installation.
compose_at() {
  local source=$1
  shift
  docker compose -p district17-internal --project-directory "$root" --env-file "$source/internal.env" \
    -f "$source/deploy/self-hosted/compose.admin.yaml" -f "$source/deploy/self-hosted/compose.internal.yaml" "$@"
}
printf 'DISTRICT17_IMAGE=%s\nDISTRICT17_ADMIN_IMAGE=%s\nCONTENT_MYSQL_IMAGE=%s\n' \
  "$game" "$admin" \
  "${CONTENT_MYSQL_IMAGE:-public.ecr.aws/docker/library/mysql:8.4.13}" > "$src/internal.env"
compose_at "$src" config -q
check() {
  curl -fsS --max-time 10 http://127.0.0.1:14179/api/health | python3 -c 'import sys,json; assert json.load(sys.stdin)["ok"]' &&
  curl -fsS --max-time 10 http://127.0.0.1:14179/api/content | python3 -c 'import sys,json; assert "zh-Hans" in json.load(sys.stdin)["languages"]' &&
  curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:14179/admin/login &&
  curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:14179/
}
gateway=$(docker ps -aq --filter "$project_filter" --filter "$gateway_filter")
running_gateway=$(docker ps -q --filter "$project_filter" --filter "$gateway_filter")
if [[ -n "$gateway" && ! "$gateway" =~ ^[0-9a-f]{12}$ ]]; then
  echo 'Unexpected number of legacy gateway containers.' >&2
  exit 1
fi
if { [[ -z "$running_gateway" ]] || docker stop "$running_gateway"; } &&
    compose_at "$src" up -d --wait --wait-timeout 180 && check; then
  if [[ -n "$gateway" ]]; then docker rm "$gateway"; fi
  ln -sfn "$src" "$root/current.next"
  mv -Tf "$root/current.next" "$root/current"
  compose_at "$src" ps
else
  if [[ -n "$previous" ]]; then
    compose_at "$src" stop game
    compose_at "$previous" up -d --wait --wait-timeout 180
    check
  else
    compose_at "$src" rm -sf game admin mysql
  fi
  exit 1
fi
