#!/usr/bin/env bash
# 깃허브의 맥에서: iOS 시뮬레이터의 사파리를 애플의 화면 시험 도구로 진짜 누르듯 눌러 본다
#   IOS=18|26  DEVICE='iPhone SE (3rd generation)'  XCODE=<Xcode 자리(없으면 기본)>  TAGS='old calm'
set -uo pipefail
cd "$(dirname "$0")"; export SHARE=/Users/Shared/seoul; mkdir -p "$SHARE" ../out; chmod 777 "$SHARE"
[ -n "${XCODE:-}" ] && sudo xcode-select -s "$XCODE"
xcodebuild -version | tr '\n' ' '; echo
xcodebuild build-for-testing -project Fingers.xcodeproj -scheme Fingers -destination 'generic/platform=iOS Simulator' -derivedDataPath dd ARCHS="$(uname -m)" CODE_SIGNING_ALLOWED=NO > ../out/build.txt 2>&1 || { grep -E "error:|rror " ../out/build.txt | head -20; tail -25 ../out/build.txt; exit 1; }
RUN=$(ls "$PWD"/dd/Build/Products/*.xctestrun | head -1); echo "지음 $RUN"
RT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys,os; r=[x for x in json.load(sys.stdin)['runtimes'] if x.get('isAvailable') and x['name'].startswith('iOS') and x['version'].startswith(os.environ['IOS']+'.')]; r.sort(key=lambda x:[int(n) for n in x['version'].split('.')]); print(r[-1]['identifier'])")
UDID=$(xcrun simctl create fingers "$DEVICE" "$RT") || exit 1; echo "기기 $DEVICE $RT $UDID"
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b > /dev/null; echo "켜짐 $(uptime)"
node serve.mjs > ../out/serve.txt 2>&1 & sleep 2
xcrun simctl openurl "$UDID" "http://127.0.0.1:8123/ok?tag=warm" || true
for i in $(seq 1 16); do sleep 15; L=$(sysctl -n vm.loadavg | awk '{print int($2)}'); [ "$i" -ge 4 ] && [ "$L" -lt 8 ] && break; done; echo "기다림 끝 $(uptime)"
for tag in $TAGS; do for try in 1 2 3; do
  # 맥이 바쁘면 시험 도구가 못 켜지거나 쪽의 기록이 끊긴다. 앱 탓이 아니니 새로 열어 다시 한다
  rm -f "$SHARE/hand-$tag.log" "$SHARE/$tag.json"; echo "$tag" > "$SHARE/now.txt"; xcrun simctl terminate "$UDID" com.apple.mobilesafari 2>/dev/null || true; sleep 2
  xcrun simctl openurl "$UDID" "http://127.0.0.1:8123/ok?tag=$tag&next=/try/travel/" || true; sleep 10
  TEST_RUNNER_SHARE="$SHARE" TEST_RUNNER_TAG="$tag" xcodebuild test-without-building -xctestrun "$RUN" -destination "id=$UDID" -derivedDataPath dd > "../out/test-$tag-$try.txt" 2>&1; echo "$tag ${try}번째 끝 코드 $? $(uptime)"
  cat "$SHARE/hand-$tag.log" 2>/dev/null || tail -12 "../out/test-$tag-$try.txt"
  cp "$SHARE"/* ../out/ 2>/dev/null || true
  grep -q "통과 앱이 열린다" "$SHARE/hand-$tag.log" 2>/dev/null && break; sleep 20
done; done
cp "$SHARE"/* ../out/ 2>/dev/null || true
