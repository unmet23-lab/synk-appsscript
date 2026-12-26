#!/usr/bin/env bash
# 깃허브의 리눅스 실행기에서 안드로이드 에뮬레이터를 화면 없이 띄우고 크롬을 준비한다. 손가락은 phone.mjs가 댄다
#   APIS='36 35 34'(앞에서부터 되는 판. new는 지금 받을 수 있는 가장 새 판)  GPU=swangle_indirect  CHROME_FLAGS='--disable-3d-apis'(그림 장치를 끌 때)
set -uo pipefail
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
export ANDROID_AVD_HOME="$HOME/.android/avd" # 만드는 도구와 켜는 도구가 서로 다른 자리를 보면 「Unknown AVD name」으로 멈춘다
mkdir -p out "$ANDROID_AVD_HOME"
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules > /dev/null
sudo udevadm control --reload-rules; sudo udevadm trigger --name-match=kvm; ls -l /dev/kvm; nproc; free -g | head -2; df -h / | tail -1
yes | sdkmanager --licenses > /dev/null 2>&1 || true
sdkmanager --list 2>/dev/null | grep -oE 'system-images;android-[0-9.]+;google_apis(_ps16k)?;x86_64' | sort -t- -k3 -V -u > out/images.txt || true; tail -6 out/images.txt
IMG=""
for api in $APIS; do
  if [ "$api" = new ]; then p="$(tail -1 out/images.txt)"; [ -n "$p" ] || continue; else p="system-images;android-$api;google_apis;x86_64"; fi
  if sdkmanager --install platform-tools emulator "$p" > out/sdk-$api.txt 2>&1; then IMG="$p"; break; fi
  tail -3 out/sdk-$api.txt
done
[ -n "$IMG" ] || { echo "시스템 이미지를 못 받음"; exit 1; }
echo "이미지 $IMG"
echo no | avdmanager create avd -n phone -k "$IMG" -d pixel_6 --force > out/avd.txt 2>&1 || { tail -20 out/avd.txt; exit 1; }
emulator -list-avds | grep -qx phone || { echo "가상 휴대폰이 안 보임"; ls -la "$ANDROID_AVD_HOME" "$HOME/.config/.android/avd" 2>&1; exit 1; }
nohup "$ANDROID_HOME/emulator/emulator" -avd phone -no-window -no-audio -no-snapshot -no-boot-anim -camera-back none -camera-front none -gpu "${GPU:-swiftshader_indirect}" -memory 4096 -cores 4 -partition-size 4096 > out/emulator.txt 2>&1 &
EMU=$!; sleep 5; kill -0 $EMU 2>/dev/null || { echo "에뮬레이터가 바로 꺼짐"; tail -20 out/emulator.txt; exit 1; }
timeout 300 adb wait-for-device || { tail -20 out/emulator.txt; exit 1; }
for i in $(seq 1 200); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 3; done
for i in $(seq 1 60); do adb shell pm path com.android.chrome 2>/dev/null | grep -q package && break; sleep 3; done
echo "부팅 $(adb shell getprop sys.boot_completed) 크롬 $(adb shell pm path com.android.chrome)"
# 흔한 휴대폰 크기(가로 360점)로 맞추고, 첫 실행 안내를 건너뛴다
adb shell wm size 720x1560; adb shell wm density 320
adb shell input keyevent 82; adb shell wm dismiss-keyguard
# 느린 실행기에서는 안드로이드의 바탕 화면이 「응답하지 않습니다」 상자를 띄워 크롬을 가린다
adb shell settings put global hide_error_dialogs 1
adb shell pm grant com.android.chrome android.permission.POST_NOTIFICATIONS || true
adb shell pm grant com.android.chrome android.permission.RECORD_AUDIO || true
adb shell settings put secure show_ime_with_hard_keyboard 1 # 글 칸에 화면 자판이 뜨게 한다
adb shell settings put system screen_off_timeout 1800000
adb shell am set-debug-app --persistent com.android.chrome
# 영어 휴대폰에서는 크롬이 번역하겠느냐는 상자를 띄워 단추를 가린다. 한국 손님의 휴대폰처럼 크롬을 한국어로 둔다
adb shell cmd locale set-app-locales com.android.chrome --user 0 --locales ko-KR || true
adb shell "echo '_ --disable-fre --no-first-run --no-default-browser-check --ignore-gpu-blocklist --disable-features=Translate ${CHROME_FLAGS:-}' > /data/local/tmp/chrome-command-line; chmod 644 /data/local/tmp/chrome-command-line"
sleep 20; adb exec-out screencap -p > out/00-boot.png
