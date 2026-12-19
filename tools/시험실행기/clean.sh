#!/usr/bin/env bash
# 작업 앞뒤로 앞 작업의 흔적을 지운다. 호스팅 실행기는 늘 새것이라, 시험이 남긴 파일이 다음 시험에 닿지 않게 맞춘다.
# 내려받은 꾸러미(npm · pip · cargo)와 도구만 남긴다. 실행기가 쓰는 _temp와 _actions는 건드리지 않는다.
set -u
[ "$(id -un)" = runner ] && [ "$HOME" = /home/runner ] && [ -d /synk-ci/config ] || { echo "시험 상자 밖에서는 지우지 않는다" >&2; exit 1; }
work=/home/runner/work
case "${GITHUB_WORKSPACE:-}" in
  "$work"/?*/?*) sudo rm -rf -- "$GITHUB_WORKSPACE"; mkdir -p "$GITHUB_WORKSPACE" ;;
esac
find "$HOME" -mindepth 1 -maxdepth 1 ! -name actions-runner ! -name work ! -name .npm ! -name .cargo ! -name .rustup ! -name .cache \
  ! -name .bashrc ! -name .profile ! -name .bash_logout -exec sudo rm -rf -- {} +
[ ! -d "$HOME/.cache" ] || find "$HOME/.cache" -mindepth 1 -maxdepth 1 ! -name pip -exec sudo rm -rf -- {} +
find /tmp -mindepth 1 -maxdepth 1 ! -name '.X11-unix' ! -name 'clr-debug-pipe-*' ! -name 'dotnet-diagnostic-*' -exec sudo rm -rf -- {} + 2>/dev/null
exit 0
