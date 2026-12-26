#!/usr/bin/env bash
# 깃허브의 맥에서: iOS 시뮬레이터의 사파리를 애플의 화면 시험 도구로 진짜 누르듯 눌러 본다
set -uo pipefail
cd "$(dirname "$0")"; export SHARE=/Users/Shared/water; mkdir -p "$SHARE" ../out; chmod 777 "$SHARE"
[ -n "${XCODE:-}" ] && sudo xcode-select -s "$XCODE"
xcodebuild -version | tr '\n' ' '; echo
xcodebuild build-for-testing -project Fingers.xcodeproj -scheme Fingers -destination 'generic/platform=iOS Simulator' -derivedDataPath dd ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO > ../out/build.txt 2>&1 || { grep -E "error:|rror " ../out/build.txt | head -20; tail -25 ../out/build.txt; exit 1; }
RUN=$(ls "$PWD"/dd/Build/Products/*.xctestrun | head -1)
RT=$(xcrun simctl list runtimes -j | python3 -c "
import json, sys, os
r = [x for x in json.load(sys.stdin)['runtimes'] if x.get('isAvailable') and x['name'].startswith('iOS') and x['version'].startswith(os.environ['IOS'] + '.')]
r = [x for x in r if any(d['name'] == os.environ['DEVICE'] for d in x.get('supportedDeviceTypes', []))] or r
print(max(r, key=lambda x: [int(n) for n in x['version'].split('.')])['identifier'])")
UDID=$(xcrun simctl create water "$DEVICE" "$RT") || exit 1; echo "기기 $DEVICE $RT $UDID"
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null; echo "켜짐 $(uptime)"
( cd ..; SITE=site node serve.mjs > out/serve.txt 2>&1 ) & sleep 2
# 사파리가 화면을 칠하다 탈이 나면 제 기록에만 남긴다. 아이폰 18에서 글과 단추가 통째로 그려지지 않은 적이 한 번 있다(2026-12-26)
xcrun simctl spawn "$UDID" log stream --style compact --predicate 'subsystem == "com.apple.WebKit"' 2>/dev/null | head -c 30000000 > ../out/webkit.txt &
xcrun simctl openurl "$UDID" "http://127.0.0.1:8123/water/" || true
for i in $(seq 1 14); do sleep 15; L=$(sysctl -n vm.loadavg | awk '{print int($2)}'); [ "$i" -ge 4 ] && [ "$L" -lt 8 ] && break; done; echo "기다림 끝 $(uptime)"
xcrun simctl io "$UDID" screenshot "$SHARE/0-open.png" || true
# 시험 도구가 사파리에 붙지 못하고 40분 넘게 멈춰 있기도 한다. 18분 만에 끊고 다시 한다(맥에는 timeout이 없다). 기기까지 함께 멎었으면 다시 해도 안 되니 회차를 새로 올린다
for try in 1 2 3; do
  TEST_RUNNER_SHARE="$SHARE" perl -e 'alarm shift; exec @ARGV' 1100 xcodebuild test-without-building -xctestrun "$RUN" -destination "id=$UDID" -derivedDataPath dd > "../out/test.txt" 2>&1; echo "${try}번째 끝 코드 $? $(uptime)"
  [ -s "$SHARE/hand.log" ] && break; sleep 20
done
cat "$SHARE/hand.log" 2>/dev/null || tail -40 ../out/test.txt
cp "$SHARE"/* ../out/ 2>/dev/null || true
grep -q "끝까지 보았다" "$SHARE/hand.log" 2>/dev/null || { echo "탈   시험이 중간에 끊겼다"; exit 1; }      # 도구가 도중에 멈추면 앞에 적힌 「좋음」만 남는다
grep -q "^.*탈  " "$SHARE/hand.log" && exit 1 || exit 0
