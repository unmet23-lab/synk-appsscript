#!/usr/bin/env bash
# 깃허브의 맥에서: 가상 아이폰의 사파리로 PULSE 손님 방을 진짜 손가락처럼 눌러 본다
#   IOS=18|26|27  DEVICE='iPhone 17'  XCODE=<Xcode 자리(없으면 기본)>  FLOWS=<걸을 순서>
set -uo pipefail
cd "$(dirname "$0")"; export SHARE=/Users/Shared/pulse OUT="$PWD/../out"; mkdir -p "$SHARE" "$OUT"; chmod 777 "$SHARE"
[ -n "${XCODE:-}" ] && sudo xcode-select -s "$XCODE"
xcodebuild -version | tr '\n' ' '; node --version
( cd fingers && xcodebuild build-for-testing -project Fingers.xcodeproj -scheme Fingers -destination 'generic/platform=iOS Simulator' -derivedDataPath dd ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO ) > "$OUT/build.txt" 2>&1 || { grep -E "error:" "$OUT/build.txt" | head -20; tail -25 "$OUT/build.txt"; exit 1; }
export XCTESTRUN=$(ls "$PWD"/fingers/dd/Build/Products/*.xctestrun | head -1); echo "지음 $XCTESTRUN"
RT=$(xcrun simctl list runtimes -j | python3 -c "
import json, sys, os
r = [x for x in json.load(sys.stdin)['runtimes'] if x.get('isAvailable') and x['name'].startswith('iOS') and x['version'].startswith(os.environ['IOS'] + '.')]
r = [x for x in r if any(d['name'] == os.environ['DEVICE'] for d in x.get('supportedDeviceTypes', []))] or r
print(max(r, key=lambda x: [int(n) for n in x['version'].split('.')])['identifier'])")
export UDID=$(xcrun simctl create fingers "$DEVICE" "$RT") || exit 1; echo "기기 $DEVICE $RT $UDID"
# 한국 손님의 휴대폰처럼: 말과 나라를 한국으로 두고 켠다
PREF="$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data/Library/Preferences"; mkdir -p "$PREF"
/usr/libexec/PlistBuddy -c "Add :AppleLanguages array" -c "Add :AppleLanguages:0 string ko-KR" -c "Add :AppleLocale string ko_KR" "$PREF/.GlobalPreferences.plist" || true
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null
echo "말 $(xcrun simctl spawn "$UDID" defaults read -g AppleLanguages 2>&1 | tr -d '\n ')"
if ! xcrun simctl spawn "$UDID" defaults read -g AppleLanguages 2>/dev/null | grep -q ko; then
  xcrun simctl spawn "$UDID" defaults write -g AppleLanguages -array ko-KR; xcrun simctl spawn "$UDID" defaults write -g AppleLocale -string ko_KR; xcrun simctl shutdown "$UDID"; xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null; echo "말 다시 $(xcrun simctl spawn "$UDID" defaults read -g AppleLanguages 2>&1 | tr -d '\n ')"
fi
echo "켜짐 $(uptime)"; xcrun simctl openurl "$UDID" "about:blank" || true
for i in $(seq 1 14); do sleep 15; L=$(sysctl -n vm.loadavg | awk '{print int($2)}'); [ "$i" -ge 3 ] && [ "$L" -lt 8 ] && break; done; echo "기다림 끝 $(uptime)"
HAND=ios PORT=8123 LIFE="${LIFE:-38}" node farm-phone.mjs; code=$?; echo "끝 코드 $code $(uptime)"
cp "$SHARE"/*.txt "$OUT"/ 2>/dev/null || true; exit 0
