#!/usr/bin/env bash
# 깃허브의 맥에서: 가상 아이폰을 켜고 why.mjs를 돌린 뒤, 맥이 남긴 기록까지 out/에 모은다
#   IOS=18|26|27  DEVICE='iPhone 17'  XCODE=<Xcode 자리(없으면 기본)>  TRY, LIMIT_MIN은 why.mjs의 것
set -uo pipefail
cd "$(dirname "$0")"; export OUT="$PWD/out" SITE="$PWD/site" MODE=ios; mkdir -p "$OUT"
[ -n "${XCODE:-}" ] && sudo xcode-select -s "$XCODE"
sw_vers | tr '\n' ' '; sysctl -n machdep.cpu.brand_string; xcodebuild -version | tr '\n' ' '; echo; node -v
RT=$(xcrun simctl list runtimes -j | python3 -c "
import json, sys, os
r = [x for x in json.load(sys.stdin)['runtimes'] if x.get('isAvailable') and x['name'].startswith('iOS') and x['version'].startswith(os.environ['IOS'] + '.')]
r = [x for x in r if any(d['name'] == os.environ['DEVICE'] for d in x.get('supportedDeviceTypes', []))] or r
print(max(r, key=lambda x: [int(n) for n in x['version'].split('.')])['identifier'])")
export UDID=$(xcrun simctl create rally "$DEVICE" "$RT") || exit 1; echo "기기 $DEVICE $RT $UDID" | tee "$OUT/device.txt"
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null; echo "켜짐 $(uptime)"
for i in $(seq 1 16); do sleep 15; L=$(sysctl -n vm.loadavg | awk '{print int($2)}'); [ "$i" -ge 3 ] && [ "$L" -lt 8 ] && break; done; echo "기다림 끝 $(uptime)"
xcrun simctl openurl "$UDID" "http://127.0.0.1:9/" || true; sleep 12
node why.mjs; echo "대본 끝 $? $(uptime)"
perl -e 'alarm 90; exec @ARGV' xcrun simctl spawn "$UDID" log show --last 30m --style compact --predicate 'subsystem == "com.apple.WebKit" && (eventMessage CONTAINS[c] "terminat" || eventMessage CONTAINS[c] "crash" || eventMessage CONTAINS[c] "memory limit" || eventMessage CONTAINS[c] "unresponsive" || eventMessage CONTAINS[c] "context lost")' 2>/dev/null | tail -300 > "$OUT/webkit.txt"
# 가상 아이폰의 그림은 맥의 SimMetalHost가 대신 그린다. 그것이 왜 죽었는지는 맥의 기록에 남는다
perl -e 'alarm 90; exec @ARGV' sudo log show --last 30m --style compact --predicate 'process == "SimMetalHost" || eventMessage CONTAINS "SimMetalHost"' 2>/dev/null | tail -400 > "$OUT/metal.txt"
ls "$OUT"
