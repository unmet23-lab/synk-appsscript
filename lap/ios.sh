#!/usr/bin/env bash
# 깃허브의 맥에서: 시뮬레이터의 사파리를 애플의 화면 시험 도구(XCUITest)로 진짜 손가락처럼 누른다. 무엇을 누를지는 phone.mjs가 정한다
#   IOS=18|26|27  DEVICE='iPhone 17'  XCODE=<Xcode 자리(없으면 기본)>  STEPS, UI, LIMIT_MIN은 phone.mjs의 것
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; cd "$HERE"; export SHARE=/Users/Shared/level OUT="$HERE/out" SITE="$HERE/site" MODE=ios; mkdir -p "$SHARE" "$OUT"; chmod 777 "$SHARE"; rm -f "${SHARE:?}"/cmd.json "${SHARE:?}"/done.json
[ -n "${XCODE:-}" ] && sudo xcode-select -s "$XCODE"
xcodebuild -version | tr '\n' ' '; echo; node -v
xcodebuild build-for-testing -project fingers/Fingers.xcodeproj -scheme Fingers -destination 'generic/platform=iOS Simulator' -derivedDataPath dd ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO > "$OUT/build.txt" 2>&1 || { grep -E "error:|rror " "$OUT/build.txt" | head -20; tail -25 "$OUT/build.txt"; exit 1; }
RUN=$(ls "$PWD"/dd/Build/Products/*.xctestrun | head -1); echo "지음 $RUN"
RT=$(xcrun simctl list runtimes -j | python3 -c "
import json, sys, os
r = [x for x in json.load(sys.stdin)['runtimes'] if x.get('isAvailable') and x['name'].startswith('iOS') and x['version'].startswith(os.environ['IOS'] + '.')]
r = [x for x in r if any(d['name'] == os.environ['DEVICE'] for d in x.get('supportedDeviceTypes', []))] or r
print(max(r, key=lambda x: [int(n) for n in x['version'].split('.')])['identifier'])")
export UDID=$(xcrun simctl create fingers "$DEVICE" "$RT") || exit 1; echo "기기 $DEVICE $RT $UDID" | tee "$OUT/device.txt"
# 화면 글자판이 올라오게 한다(맥의 글쇠판이 이어진 것으로 두면 올라오지 않는다)
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
# 인텔 맥은 아이폰을 켜자마자 부하가 500을 넘고 10분쯤 지나야 가라앉는다. 그 사이에 손가락을 켜면 굳어 버린다. 그래서 켜기는 한 번만 하고, 더 오래 기다리고, 끊기까지도 더 오래 둔다
CALM=8 ROUNDS=16 PATIENCE=72; [ "$(uname -m)" = x86_64 ] && { CALM=60; ROUNDS=48; PATIENCE=168; }
# 언어와 글자판은 처음 켜기 전에 적어 둔다. 켠 뒤에 바꾸면 한 번 더 껐다 켜야 한다
PREF="$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data/Library/Preferences"; mkdir -p "$PREF"
python3 -c "
import plistlib, sys
plistlib.dump({'AppleLanguages': ['ko-KR', 'en-US'], 'AppleLocale': 'ko_KR', 'AppleKeyboards': ['ko_KR@sw=Korean;hw=Automatic', 'en_US@sw=QWERTY;hw=Automatic', 'emoji@sw=Emoji']}, open(sys.argv[1], 'wb'))" "$PREF/.GlobalPreferences.plist"
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null; echo "켜짐 $(uptime)"
SAYS=$(xcrun simctl spawn "$UDID" defaults read -g AppleLanguages 2>/dev/null | tr -d ' \n'); echo "기기의 말 $SAYS"
if ! echo "$SAYS" | grep -q ko && [ "$(uname -m)" != x86_64 ]; then
  xcrun simctl spawn "$UDID" defaults write -g AppleLanguages -array ko-KR en-US; xcrun simctl spawn "$UDID" defaults write -g AppleLocale ko_KR; xcrun simctl spawn "$UDID" defaults write -g AppleKeyboards -array "ko_KR@sw=Korean;hw=Automatic" "en_US@sw=QWERTY;hw=Automatic" "emoji@sw=Emoji"
  xcrun simctl shutdown "$UDID"; xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null; echo "한국어로 다시 켬 $(uptime)"
fi
xcrun simctl privacy "$UDID" grant microphone com.apple.mobilesafari || true
for i in $(seq 1 $ROUNDS); do sleep 15; L=$(sysctl -n vm.loadavg | awk '{print int($2)}'); [ "$i" -ge 3 ] && [ "$L" -lt $CALM ] && break; done; echo "기다림 끝 $(uptime)"
xcrun simctl openurl "$UDID" "http://127.0.0.1:9/" || true; sleep 15
# 느린 기계에서는 시험 도구가 켜지다 말거나 굳는다. 정한 동안 손가락이 움직이지 않으면 끊고 다시 한다
( for try in 1 2 3; do
    TEST_RUNNER_SHARE="$SHARE" xcodebuild test-without-building -xctestrun "$RUN" -destination "id=$UDID" -derivedDataPath dd > "$OUT/test-$try.txt" 2>&1 & T=$!
    for i in $(seq 1 $PATIENCE); do sleep 5; [ -f "$SHARE/done.json" ] && break; kill -0 $T 2>/dev/null || break; done
    [ -f "$SHARE/done.json" ] || kill $T 2>/dev/null; wait $T; echo "손가락 ${try}번째 끝 $? $(uptime)"; [ -f "$SHARE/done.json" ] && break; sleep 15
  done ) &
node phone.mjs; echo "대본 끝 $?"
cp "$SHARE"/tree-*.txt "$OUT/" 2>/dev/null || true
# 쪽이 저절로 다시 열렸다면 사파리가 왜 그 쪽을 거뒀는지 아이폰의 기록에 남아 있다
perl -e 'alarm 120; exec @ARGV' xcrun simctl spawn "$UDID" log show --last 45m --style compact --predicate 'subsystem == "com.apple.WebKit" && (eventMessage CONTAINS[c] "terminat" || eventMessage CONTAINS[c] "crash" || eventMessage CONTAINS[c] "memory limit" || eventMessage CONTAINS[c] "unresponsive")' 2>/dev/null | tail -300 > "$OUT/webkit.txt"
for d in ~/Library/Logs/DiagnosticReports /Library/Logs/DiagnosticReports; do cp "$d"/*WebKit* "$d"/*SimMetal* "$d"/*MTLSim* "$OUT/" 2>/dev/null || true; done
# 가상 아이폰의 그림은 맥의 SimMetalHost가 대신 그린다. 그것이 죽으면 사파리도 함께 죽는다. 앱 탓인지 가리려고 맥의 기록을 거둔다
perl -e 'alarm 120; exec @ARGV' sudo log show --last 45m --style compact --predicate 'process == "SimMetalHost" || eventMessage CONTAINS "SimMetalHost"' 2>/dev/null | tail -200 > "$OUT/metal.txt"
python3 shrink.py "$OUT" || true
