#!/usr/bin/env bash
set -euo pipefail
umask 077

deploy_root=$1
run_id=$2
release=$3
expected_current=$4
archive_hash=$5
target=${6:-all}
[[ $run_id =~ ^[0-9a-f]{32}$ && $release =~ ^[0-9a-f]{40}$ &&
   ( $expected_current == bootstrap || $expected_current =~ ^[0-9a-f]{40}$ ) &&
   $archive_hash =~ ^[0-9a-f]{64}$ &&
   ( $target == all || $target == game || $target == admin ) ]]
stage="$deploy_root/build/deploy-$run_id"
[[ $(realpath -- "$stage") == "$stage" && -f "$stage/source.tar.gz" ]]
cd "$deploy_root"
unset DISTRICT17_IMAGE DISTRICT17_ADMIN_IMAGE
revision_label='{{index .Config.Labels "org.opencontainers.image.revision"}}'
image="district17-house:$release"
admin_image="district17-admin:$release"
deploy_game=0
deploy_admin=0
[[ $target == all || $target == game ]] && deploy_game=1
[[ $target == all || $target == admin ]] && deploy_admin=1
rollback=0
records_changed=0

compose() {
  docker compose --env-file release.env "$@"
}

admin_compose() {
  docker compose --env-file release.env -f compose.admin.yaml "$@"
}

check_admin() {
  curl --noproxy '*' -fsS --retry 8 --retry-delay 2 --max-time 10 https://asi.antnest.top/api/content |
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
  if [[ $expected_current == bootstrap ]]; then
    if (( deploy_game )); then DISTRICT17_IMAGE="$image" compose rm -sf app || restored=1; fi
    if (( deploy_admin )); then DISTRICT17_ADMIN_IMAGE="$admin_image" admin_compose rm -sf admin mysql || restored=1; fi
    return "$restored"
  fi
  if (( deploy_admin )); then
    if [[ -n "$previous_admin" ]]; then
      DISTRICT17_ADMIN_IMAGE="$previous_admin" admin_compose up -d --wait --wait-timeout 120 admin && check_admin || restored=1
    else
      DISTRICT17_ADMIN_IMAGE="$admin_image" admin_compose stop admin || restored=1
    fi
  fi
  if (( deploy_game )) && [[ -n "$current_image" ]]; then
    DISTRICT17_IMAGE="$current_image" compose up -d --pull missing --wait --wait-timeout 90 app && check_site || restored=1
  fi
  return "$restored"
}

finish() {
  result=$?
  trap - EXIT
  if (( rollback )); then
    echo 'Release failed. Restoring the previous application state.' >&2
    if (( deploy_game )); then compose logs --tail 30 app >&2 || true; fi
    if ! restore_release; then
      echo "Rollback could not be verified. Recovery files are in $stage." >&2
      exit 1
    fi
    echo 'Previous application state restored.' >&2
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

if (( deploy_admin )); then
  [[ -r compose.admin.yaml && -s secrets/mysql_password && -s secrets/mysql_root && -s secrets/admin_initial ]] || {
    echo 'Provision the ASI content service files listed in deploy/self-hosted/README.md first.' >&2
    exit 1
  }
fi

current_image=""
previous_admin=""
recorded_game=$(grep '^DISTRICT17_IMAGE=' release.env | head -n1 | cut -d= -f2- || true)
recorded_admin=$(grep '^DISTRICT17_ADMIN_IMAGE=' release.env | head -n1 | cut -d= -f2- || true)

if [[ $expected_current == bootstrap ]]; then
  if (( deploy_game )); then
    existing_app=$(compose ps -aq app)
    if [[ -n "$existing_app" ]]; then
      echo 'A production application or database container already exists.' >&2
      exit 1
    fi
  fi
  if (( deploy_admin )); then
    existing_admin=$(DISTRICT17_ADMIN_IMAGE="$admin_image" admin_compose ps -aq admin mysql)
    if [[ -n "$existing_admin" ]]; then
      echo 'A production application or database container already exists.' >&2
      exit 1
    fi
  fi
else
  if [[ -r compose.admin.yaml ]]; then
    previous_id=$(DISTRICT17_ADMIN_IMAGE="${recorded_admin:-$admin_image}" admin_compose ps -q admin || true)
    if [[ -n "$previous_id" ]]; then previous_admin=$(docker inspect --format '{{.Config.Image}}' "$previous_id"); fi
  fi
  if (( deploy_game )); then
    current_image=$(compose config --images)
    if [[ $(docker image inspect --format "$revision_label" "$current_image") != "$expected_current" ||
          $(docker inspect --format "$revision_label" district17-house-app-1) != "$expected_current" ]]; then
      echo 'Production changed while the release was being prepared. Run the deployment again.' >&2
      exit 1
    fi
  elif (( deploy_admin )); then
    if [[ -z "$previous_admin" ||
          $(docker image inspect --format "$revision_label" "$previous_admin") != "$expected_current" ||
          $(docker inspect --format "$revision_label" district17-content-admin-1) != "$expected_current" ]]; then
      echo 'Production admin changed while the release was being prepared. Run the deployment again.' >&2
      exit 1
    fi
  fi
fi

printf '%s  %s\n' "$archive_hash" "$stage/source.tar.gz" | sha256sum --check --quiet
mkdir "$stage/source"
tar -xzf "$stage/source.tar.gz" -C "$stage/source"

if (( deploy_game )); then
  docker build --file "$stage/source/deploy/self-hosted/Dockerfile" --build-arg "GIT_COMMIT=$release" --tag "$image" "$stage/source"
  [[ $(docker image inspect --format "$revision_label" "$image") == "$release" ]]
fi

if (( deploy_admin )); then
  docker build --file "$stage/source/backend/admin/Dockerfile" --build-arg "GIT_COMMIT=$release" --tag "$admin_image" "$stage/source"
  [[ $(docker image inspect --format "$revision_label" "$admin_image") == "$release" ]]
fi

cp -p release.env "$stage/current.env"
if [[ -f release.previous.env ]]; then cp -p release.previous.env "$stage/previous.env"; fi
if [[ $expected_current != bootstrap ]]; then cp -p release.env "$stage/next-previous.env"; fi

next_game_image="$recorded_game"
next_admin_image="$recorded_admin"
(( deploy_game )) && next_game_image="$image"
(( deploy_admin )) && next_admin_image="$admin_image"

: > "$stage/next-current.env"
if [[ -n "$next_game_image" ]]; then printf 'DISTRICT17_IMAGE=%s\n' "$next_game_image" >> "$stage/next-current.env"; fi
if [[ -n "$next_admin_image" ]]; then printf 'DISTRICT17_ADMIN_IMAGE=%s\n' "$next_admin_image" >> "$stage/next-current.env"; fi

rollback=1
if (( deploy_admin )); then
  DISTRICT17_ADMIN_IMAGE="$admin_image" admin_compose up -d --pull missing --wait --wait-timeout 180 admin
  admin_id=$(DISTRICT17_ADMIN_IMAGE="$admin_image" admin_compose ps -q admin)
  [[ $(docker inspect --format "$revision_label" "$admin_id") == "$release" ]]
  check_admin
fi

if (( deploy_game )); then
  DISTRICT17_IMAGE="$image" compose up -d --pull never --wait --wait-timeout 90 app
  [[ $(docker inspect --format "$revision_label" district17-house-app-1) == "$release" ]]
  check_site
fi

records_changed=1
if [[ $expected_current == bootstrap ]]; then
  rm -f -- release.previous.env
else
  mv "$stage/next-previous.env" release.previous.env
fi
mv "$stage/next-current.env" release.env
rollback=0
echo "Production ($target) revision $release"
