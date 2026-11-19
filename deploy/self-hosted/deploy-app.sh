#!/usr/bin/env bash
set -euo pipefail
umask 077

deploy_root=$1
run_id=$2
release=$3
expected_current=$4
archive_hash=$5
[[ $run_id =~ ^[0-9a-f]{32}$ && $release =~ ^[0-9a-f]{40}$ &&
   $expected_current =~ ^[0-9a-f]{40}$ && $archive_hash =~ ^[0-9a-f]{64}$ ]]
stage="$deploy_root/build/deploy-$run_id"
[[ $(realpath -- "$stage") == "$stage" && -f "$stage/source.tar.gz" ]]
cd "$deploy_root"
unset DISTRICT17_IMAGE DISTRICT17_ADMIN_IMAGE
revision_label='{{index .Config.Labels "org.opencontainers.image.revision"}}'
image="district17-house:$release"
admin_image="district17-admin:$release"
rollback=0
records_changed=0

compose() {
  docker compose --env-file release.env "$@"
}

admin_compose() {
  docker compose --env-file release.env -f compose.admin.yaml "$@"
}

check_admin() {
  curl --noproxy '*' -fsS --max-time 10 https://asi.antnest.top/api/content |
    python3 -c 'import json,sys; assert "zh-Hans" in json.load(sys.stdin)["languages"]' &&
    curl --noproxy '*' -fsS --max-time 10 -o /dev/null https://asi.antnest.top/admin/login
}

check_site() {
  curl --noproxy '*' -fsS --max-time 10 -o /dev/null http://127.0.0.1:14177/ &&
    curl --noproxy '*' -fsS --max-time 10 -o /dev/null http://127.0.0.1:14177/api/health &&
    curl --noproxy '*' -fsS --retry 8 --retry-delay 2 --max-time 10 -o /dev/null https://asi.antnest.top/ &&
    curl --noproxy '*' -fsS --max-time 10 -o /dev/null https://asi.antnest.top/api/health
}

restore_release() {
  local restored=0
  if (( records_changed )); then
    cp -p "$stage/current.env" release.env || return 1
    if [[ -f "$stage/previous.env" ]]; then
      cp -p "$stage/previous.env" release.previous.env || return 1
    else
      rm -f -- release.previous.env || return 1
    fi
  fi
  if [[ -n "$previous_admin" ]]; then
    DISTRICT17_ADMIN_IMAGE="$previous_admin" admin_compose up -d --wait --wait-timeout 120 admin && check_admin || restored=1
  else
    DISTRICT17_ADMIN_IMAGE="$admin_image" admin_compose stop admin || restored=1
  fi
  DISTRICT17_IMAGE="$current_image" compose up -d --pull missing --wait --wait-timeout 90 app && check_site || restored=1
  return "$restored"
}

finish() {
  result=$?
  trap - EXIT
  if (( rollback )); then
    echo 'Release failed. Restoring the previous application image.' >&2
    compose logs --tail 30 app >&2 || true
    if ! restore_release; then
      echo "Rollback could not be verified. Recovery files are in $stage." >&2
      exit 1
    fi
    echo 'Previous application restored and verified.' >&2
  fi
  rm -rf -- "$stage"
  exit "$result"
}

trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' HUP TERM
exec 9>.deploy.lock
if ! flock -n 9; then
  echo 'Another application deployment is running. Try again when it completes.' >&2
  exit 1
fi

current_image=$(compose config --images)
[[ -r compose.admin.yaml && -s secrets/mysql_password && -s secrets/mysql_root && -s secrets/admin_initial ]] || {
  echo 'Provision the ASI content service files listed in deploy/self-hosted/README.md first.' >&2
  exit 1
}
previous_admin=""
previous_id=$(DISTRICT17_ADMIN_IMAGE="$admin_image" admin_compose ps -q admin)
if [[ -n "$previous_id" ]]; then previous_admin=$(docker inspect --format '{{.Config.Image}}' "$previous_id"); fi
if [[ $(docker image inspect --format "$revision_label" "$current_image") != "$expected_current" ||
      $(docker inspect --format "$revision_label" district17-house-app-1) != "$expected_current" ]]; then
  echo 'Production changed while the release was being prepared. Run the deployment again.' >&2
  exit 1
fi

printf '%s  %s\n' "$archive_hash" "$stage/source.tar.gz" | sha256sum --check --quiet
mkdir "$stage/source"
tar -xzf "$stage/source.tar.gz" -C "$stage/source"
docker build --file Dockerfile --build-arg "GIT_COMMIT=$release" --tag "$image" "$stage/source"
[[ $(docker image inspect --format "$revision_label" "$image") == "$release" ]]
docker build --file "$stage/source/server/admin/Dockerfile" --build-arg "GAME_IMAGE=$image" \
  --build-arg "GIT_COMMIT=$release" --tag "$admin_image" "$stage/source"
[[ $(docker image inspect --format "$revision_label" "$admin_image") == "$release" ]]

cp -p release.env "$stage/current.env"
if [[ -f release.previous.env ]]; then cp -p release.previous.env "$stage/previous.env"; fi
cp -p release.env "$stage/next-previous.env"
printf 'DISTRICT17_IMAGE=%s\nDISTRICT17_ADMIN_IMAGE=%s\n' "$image" "$admin_image" > "$stage/next-current.env"
rollback=1
DISTRICT17_ADMIN_IMAGE="$admin_image" admin_compose up -d --pull missing --wait --wait-timeout 180 admin
admin_id=$(DISTRICT17_ADMIN_IMAGE="$admin_image" admin_compose ps -q admin)
[[ $(docker inspect --format "$revision_label" "$admin_id") == "$release" ]]
check_admin
DISTRICT17_IMAGE="$image" compose up -d --pull never --wait --wait-timeout 90 app
[[ $(docker inspect --format "$revision_label" district17-house-app-1) == "$release" ]]
check_site

records_changed=1
mv "$stage/next-previous.env" release.previous.env
mv "$stage/next-current.env" release.env
rollback=0
echo "Production application revision $release"
