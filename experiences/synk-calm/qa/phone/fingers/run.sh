#!/usr/bin/env bash
# 깃허브의 맥에서: iOS 시뮬레이터의 사파리를 애플의 화면 시험 도구로 진짜 누르듯 눌러 본다
#   IOS=18|26|27  DEVICE='iPhone SE (3rd generation)'  XCODE=<Xcode 자리(없으면 기본)>  PLAN='home curtain lock …'(Fingers.swift 머리)
set -uo pipefail
cd "$(dirname "$0")"; export SHARE=/Users/Shared/calm SITE="$PWD/../site"; mkdir -p "$SHARE" ../out; chmod 777 "$SHARE"
[ -n "${XCODE:-}" ] && sudo xcode-select -s "$XCODE"
xcodebuild -version | tr '\n' ' '; echo
xcodebuild build-for-testing -project Fingers.xcodeproj -scheme Fingers -destination 'generic/platform=iOS Simulator' -derivedDataPath dd ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO > ../out/build.txt 2>&1 || { grep -E "error:|rror " ../out/build.txt | head -20; tail -25 ../out/build.txt; exit 1; }
RUN=$(ls "$PWD"/dd/Build/Products/*.xctestrun | head -1); echo "지음 $RUN"
# 접히는 아이폰은 같은 판이라도 iOS가 따로 들어 있다. 이 기기에 맞는 것 가운데 가장 새 판을 고른다
RT=$(xcrun simctl list runtimes -j | python3 -c "
import json, sys, os
r = [x for x in json.load(sys.stdin)['runtimes'] if x.get('isAvailable') and x['name'].startswith('iOS') and x['version'].startswith(os.environ['IOS'] + '.')]
r = [x for x in r if any(d['name'] == os.environ['DEVICE'] for d in x.get('supportedDeviceTypes', []))] or r
print(max(r, key=lambda x: [int(n) for n in x['version'].split('.')])['identifier'])")
UDID=$(xcrun simctl create fingers "$DEVICE" "$RT") || exit 1; echo "기기 $DEVICE $RT $UDID"
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null; echo "켜짐 $(uptime)"
node ../serve.mjs > ../out/serve.txt 2>&1 & sleep 2
xcrun simctl openurl "$UDID" "http://127.0.0.1:8123/ok" || true
for i in $(seq 1 16); do sleep 15; L=$(sysctl -n vm.loadavg | awk '{print int($2)}'); [ "$i" -ge 4 ] && [ "$L" -lt 8 ] && break; done; echo "기다림 끝 $(uptime)"
xcrun simctl terminate "$UDID" com.apple.mobilesafari 2>/dev/null || true; sleep 2; rm -f "$SHARE/state.json"
xcrun simctl openurl "$UDID" "http://127.0.0.1:8123/ok?next=/calm/" || true; sleep 10
# 느린 기계에서는 화면 시험 도구가 켜지다 말거나(AX loaded notification) 아예 굳는다. 6분 안에 손가락이 움직이지 않으면 끊고 다시 한다.
# 처음부터 47분이 되면 손가락을 거둔다. 그래야 그때까지의 그림과 기록이라도 남는다
for try in 1 2 3; do
  TEST_RUNNER_SHARE="$SHARE" TEST_RUNNER_PLAN="$PLAN" xcodebuild test-without-building -xctestrun "$RUN" -destination "id=$UDID" -derivedDataPath dd > ../out/test.txt 2>&1 & TEST=$!
  for i in $(seq 1 36); do sleep 10; [ -s "$SHARE/hand.log" ] && break; kill -0 $TEST 2>/dev/null || break; done
  [ -s "$SHARE/hand.log" ] || kill $TEST 2>/dev/null
  (sleep $((2820 - SECONDS > 300 ? 2820 - SECONDS : 300)); kill $TEST 2>/dev/null) & DOG=$!; wait $TEST; echo "${try}번째 끝 코드 $? $(uptime)"; kill $DOG 2>/dev/null; [ -s "$SHARE/hand.log" ] && break; sleep 20
done
cat "$SHARE/hand.log" 2>/dev/null || tail -40 ../out/test.txt
cp "$SHARE"/* ../out/ 2>/dev/null || true
# 쪽이 저절로 다시 열렸다면 사파리가 왜 그 쪽을 거뒀는지 아이폰의 기록에 남아 있다
perl -e 'alarm 150; exec @ARGV' xcrun simctl spawn "$UDID" log show --last 40m --style compact --predicate 'subsystem == "com.apple.WebKit" && (eventMessage CONTAINS[c] "terminat" || eventMessage CONTAINS[c] "crash" || eventMessage CONTAINS[c] "suspend" || eventMessage CONTAINS[c] "memory limit" || eventMessage CONTAINS[c] "unresponsive")' 2>/dev/null | tail -500 > ../out/webkit.txt
cp ~/Library/Logs/DiagnosticReports/*WebKit* ../out/ 2>/dev/null || true
! grep -q " 실패 " "$SHARE/hand.log" 2>/dev/null
