#!/usr/bin/env bash
# 상자가 뜰 때: 등록 정보가 있으면 그대로 쓰고, 한 시간짜리 등록 토큰이 있으면 한 번만 등록한 뒤 토큰을 지운다.
set -euo pipefail
config=/synk-ci/config
cd /home/runner/actions-runner
if [ -s "$config/token" ]; then
  token=$(cat "$config/token")
  rm -f "$config/token"
  ./config.sh --unattended --replace --url "$SYNK_CI_REPO" --token "$token" --name "$SYNK_CI_NAME" --labels synk-ci --work /home/runner/work
  unset token
  install -m 600 .runner .credentials .credentials_rsaparams "$config/"
elif [ -s "$config/.runner" ]; then
  install -m 600 "$config/.runner" "$config/.credentials" "$config/.credentials_rsaparams" .
else
  echo "등록 정보가 없다" >&2
  exit 78
fi
exec ./run.sh
