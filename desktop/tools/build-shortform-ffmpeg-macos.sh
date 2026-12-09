#!/usr/bin/env bash
# 쇼트폼 FFmpeg macOS 정적 빌드(LGPL-2.1 + OpenH264 BSD-2 + FreeType FTL + HarfBuzz Old MIT + FriBidi LGPL-2.1).
#
# - 공식 업스트림 소스 5종만 내려받고, 아래 고정 SHA-256과 다르면 즉시 멈춘다(fail-closed).
# - fribidi · freetype · harfbuzz · openh264를 격리된 DEPS_PREFIX에 정적 라이브러리로만 빌드하고,
#   PKG_CONFIG_LIBDIR을 그 한 곳으로 묶어 Homebrew dylib이 링크될 길을 막는다.
# - 빌드 뒤 다섯 가지(아키텍처, 외부 dylib 0건, 라이선스, 컴포넌트, 실제 1초 인코딩)를 검증한다.
# - shortform-ffmpeg-runtime.cjs가 읽는 모양(<root>/bin/ffmpeg, <root>/bin/ffprobe, <root>/LICENSE.txt)의
#   ZIP과 핀 JSON(pins-darwin-<arch>.json)을 만든다.
#
# 사용: bash desktop/tools/build-shortform-ffmpeg-macos.sh --arch <arm64|x64> --out <출력폴더>
#       (--arch=arm64 --out=out/arm64 모양도 받는다)
# macOS 기본 bash 3.2에서도 돌도록 연관 배열 · mapfile · 빈 배열 전개를 쓰지 않는다.
set -euo pipefail

FFMPEG_VERSION="8.1.4"
DEPLOYMENT_TARGET="12.0"

FFMPEG_FILE="ffmpeg-8.1.4.tar.xz"
FFMPEG_URL="https://ffmpeg.org/releases/ffmpeg-8.1.4.tar.xz"
FFMPEG_SHA="8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac"
FFMPEG_DIR="ffmpeg-8.1.4"

OPENH264_FILE="openh264-2.7.0.tar.gz"
OPENH264_URL="https://github.com/cisco/openh264/archive/refs/tags/v2.7.0.tar.gz"
OPENH264_SHA="5178775c8b440073e70920e97d195efff721c0e56d0a78cc82c919e95d54924d"
OPENH264_DIR="openh264-2.7.0"

FREETYPE_FILE="freetype-2.15.0.tar.xz"
FREETYPE_URL="https://downloads.sourceforge.net/project/freetype/freetype2/2.15.0/freetype-2.15.0.tar.xz"
FREETYPE_SHA="93cd47eb719c325107f2d3cf087d06299e944c3b48a40b55537302304dea1dd5"
FREETYPE_DIR="freetype-2.15.0"

HARFBUZZ_FILE="harfbuzz-15.2.0.tar.xz"
HARFBUZZ_URL="https://github.com/harfbuzz/harfbuzz/releases/download/15.2.0/harfbuzz-15.2.0.tar.xz"
HARFBUZZ_SHA="e2ec49090744383cdbe7df808c1cedaafba06a97be8dc4211fe546ba585f12cb"
HARFBUZZ_DIR="harfbuzz-15.2.0"

FRIBIDI_FILE="fribidi-1.0.18.tar.xz"
FRIBIDI_URL="https://github.com/fribidi/fribidi/releases/download/v1.0.18/fribidi-1.0.18.tar.xz"
FRIBIDI_SHA="1de5e8073d035388b71d0b2d452b1da1f8caeea8a7702997b401fe1b6250727f"
FRIBIDI_DIR="fribidi-1.0.18"

SMOKE_FONT="/System/Library/Fonts/Helvetica.ttc"

log() { printf '[shortform-ffmpeg] %s\n' "$*" >&2; }
die() { printf '[shortform-ffmpeg] 오류: %s\n' "$*" >&2; exit 1; }

usage() {
  cat >&2 <<'EOF'
사용: build-shortform-ffmpeg-macos.sh --arch <arm64|x64> --out <출력폴더>
EOF
  exit 2
}

# ── 인자 ────────────────────────────────────────────────────────────────
ARCH=""
OUT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --arch) [ $# -ge 2 ] || usage; ARCH="$2"; shift 2 ;;
    --arch=*) ARCH="${1#--arch=}"; shift ;;
    --out) [ $# -ge 2 ] || usage; OUT="$2"; shift 2 ;;
    --out=*) OUT="${1#--out=}"; shift ;;
    -h|--help) usage ;;
    *) printf '알 수 없는 인자: %s\n' "$1" >&2; usage ;;
  esac
done
[ -n "$ARCH" ] || { printf -- '--arch가 필요합니다\n' >&2; usage; }
[ -n "$OUT" ] || { printf -- '--out이 필요합니다\n' >&2; usage; }

case "$ARCH" in
  arm64) MACHO_ARCH="arm64" ;;
  x64) MACHO_ARCH="x86_64" ;;
  *) die "--arch는 arm64 또는 x64만 받습니다: $ARCH" ;;
esac

# ── 호스트 확인 ────────────────────────────────────────────────────────
[ "$(uname -s)" = "Darwin" ] || die "macOS에서만 빌드합니다(현재: $(uname -s))"
HOST_ARCH="$(uname -m)"
[ "$HOST_ARCH" = "$MACHO_ARCH" ] || die "호스트 아키텍처($HOST_ARCH)가 대상($ARCH → $MACHO_ARCH)과 다릅니다"
if [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = "1" ]; then
  die "Rosetta 번역 셸에서는 빌드하지 않습니다"
fi

need() { command -v "$1" >/dev/null 2>&1 || die "필요한 도구가 없습니다: $1"; }
for tool in curl shasum tar make clang meson ninja pkg-config zip unzip lipo otool xcrun codesign; do need "$tool"; done
if [ "$ARCH" = "x64" ]; then need nasm; fi

JOBS="$(sysctl -n hw.ncpu 2>/dev/null || echo 4)"
SDKROOT="$(xcrun --sdk macosx --show-sdk-path)"
[ -d "$SDKROOT" ] || die "macOS SDK를 찾지 못했습니다"

mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd -P)"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/shortform-ffmpeg-${ARCH}.XXXXXX")"
WORK="$(cd "$WORK" && pwd -P)"
cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

DL="$WORK/downloads"
SRC="$WORK/src"
DEPS_PREFIX="$WORK/deps"
FFMPEG_PREFIX="$WORK/ffmpeg-install"
mkdir -p "$DL" "$SRC" "$DEPS_PREFIX/lib/pkgconfig" "$DEPS_PREFIX/include" "$FFMPEG_PREFIX"

# ── 격리 환경: Homebrew 검색 경로와 외부 플래그를 모두 비운다 ──────────────
unset CPATH C_INCLUDE_PATH CPLUS_INCLUDE_PATH OBJC_INCLUDE_PATH LIBRARY_PATH \
  CFLAGS CXXFLAGS CPPFLAGS OBJCFLAGS LDFLAGS PKG_CONFIG_SYSROOT_DIR \
  DYLD_LIBRARY_PATH DYLD_FALLBACK_LIBRARY_PATH CMAKE_PREFIX_PATH 2>/dev/null || true
export SDKROOT
export MACOSX_DEPLOYMENT_TARGET="$DEPLOYMENT_TARGET"
export PKG_CONFIG_LIBDIR="${DEPS_PREFIX}/lib/pkgconfig"
export PKG_CONFIG_PATH=""
export CC=clang
export CXX=clang++
MINFLAG="-mmacosx-version-min=${DEPLOYMENT_TARGET}"

# ── 내려받기와 SHA-256 검증(fail-closed) ─────────────────────────────────
fetch() {
  local file="$1" url="$2" sha="$3" got
  log "내려받기: $url"
  curl -fsSL --proto '=https' --tlsv1.2 --retry 5 --retry-delay 3 --connect-timeout 30 -o "$DL/$file" "$url" \
    || die "내려받기 실패: $url"
  got="$(shasum -a 256 "$DL/$file" | awk '{print $1}')"
  if [ "$got" != "$sha" ]; then
    rm -f "$DL/$file"
    die "SHA-256 불일치: $file (기대 $sha, 실제 $got)"
  fi
  log "SHA-256 일치: $file"
}

fetch "$FFMPEG_FILE" "$FFMPEG_URL" "$FFMPEG_SHA"
fetch "$OPENH264_FILE" "$OPENH264_URL" "$OPENH264_SHA"
fetch "$FREETYPE_FILE" "$FREETYPE_URL" "$FREETYPE_SHA"
fetch "$HARFBUZZ_FILE" "$HARFBUZZ_URL" "$HARFBUZZ_SHA"
fetch "$FRIBIDI_FILE" "$FRIBIDI_URL" "$FRIBIDI_SHA"

for f in "$FFMPEG_FILE" "$OPENH264_FILE" "$FREETYPE_FILE" "$HARFBUZZ_FILE" "$FRIBIDI_FILE"; do
  tar -xf "$DL/$f" -C "$SRC"
done
for d in "$FFMPEG_DIR" "$OPENH264_DIR" "$FREETYPE_DIR" "$HARFBUZZ_DIR" "$FRIBIDI_DIR"; do
  [ -d "$SRC/$d" ] || die "압축을 푼 소스 폴더가 없습니다: $d"
done

# ── 시스템 zlib · bzip2를 가리키는 최소 pc(격리된 pkg-config가 SDK 라이브러리만 보게) ──
ZLIB_VERSION="$(sed -n 's/^#define ZLIB_VERSION "\([^"]*\)".*/\1/p' "$SDKROOT/usr/include/zlib.h" | head -n 1)"
[ -n "$ZLIB_VERSION" ] || ZLIB_VERSION="1.2.11"
cat > "$PKG_CONFIG_LIBDIR/zlib.pc" <<EOF
Name: zlib
Description: macOS SDK system zlib
Version: ${ZLIB_VERSION}
Libs: -lz
Cflags:
EOF
cat > "$PKG_CONFIG_LIBDIR/bzip2.pc" <<EOF
Name: bzip2
Description: macOS SDK system bzip2
Version: 1.0.8
Libs: -lbz2
Cflags:
EOF

MESON_COMMON="--prefix=${DEPS_PREFIX} --libdir=lib --buildtype=release --default-library=static --wrap-mode=nofallback -Dauto_features=disabled -Db_ndebug=true"
export CFLAGS="$MINFLAG"
export CXXFLAGS="$MINFLAG"
export LDFLAGS="$MINFLAG"

# ── fribidi (LGPL-2.1) ───────────────────────────────────────────────────
log "fribidi 빌드"
# shellcheck disable=SC2086
meson setup "$WORK/build-fribidi" "$SRC/$FRIBIDI_DIR" $MESON_COMMON -Ddocs=false -Dbin=false -Dtests=false
ninja -C "$WORK/build-fribidi" -j "$JOBS" install

# ── freetype (FTL; zlib/bzip2는 시스템, png · brotli · harfbuzz 순환 끔) ─────
log "freetype 빌드"
# shellcheck disable=SC2086
meson setup "$WORK/build-freetype" "$SRC/$FREETYPE_DIR" $MESON_COMMON \
  -Dzlib=system -Dbzip2=enabled -Dpng=disabled -Dbrotli=disabled -Dharfbuzz=disabled -Dtests=disabled
ninja -C "$WORK/build-freetype" -j "$JOBS" install

# ── harfbuzz (Old MIT; freetype 연동, cairo · glib · icu · graphite 끔) ──────
log "harfbuzz 빌드"
# shellcheck disable=SC2086
meson setup "$WORK/build-harfbuzz" "$SRC/$HARFBUZZ_DIR" $MESON_COMMON \
  -Dfreetype=enabled -Dcairo=disabled -Dglib=disabled -Dgobject=disabled -Dicu=disabled \
  -Dgraphite2=disabled -Ddocs=disabled -Dtests=disabled
ninja -C "$WORK/build-harfbuzz" -j "$JOBS" install

# ── openh264 (BSD-2-Clause; 정적 libopenh264.a만) ─────────────────────────
log "openh264 빌드"
make -C "$SRC/$OPENH264_DIR" -j "$JOBS" OS=darwin ARCH="$MACHO_ARCH" PREFIX="$DEPS_PREFIX" \
  BUILDTYPE=Release USE_ASM=Yes SDK_MIN="$DEPLOYMENT_TARGET" install-static
[ -f "$DEPS_PREFIX/lib/libopenh264.a" ] || die "libopenh264.a가 만들어지지 않았습니다"

# ── 의존 접두 검사: 정적 라이브러리만 있어야 한다 ───────────────────────────
DYLIBS="$(find "$DEPS_PREFIX" \( -name '*.dylib' -o -name '*.tbd' \) -print)"
[ -z "$DYLIBS" ] || die "DEPS_PREFIX에 동적 라이브러리가 생겼습니다: $DYLIBS"
for lib in libfribidi.a libfreetype.a libharfbuzz.a libopenh264.a; do
  [ -f "$DEPS_PREFIX/lib/$lib" ] || die "정적 라이브러리가 없습니다: $lib"
done
for pc in fribidi freetype2 harfbuzz openh264; do
  pkg-config --exists "$pc" || die "격리된 pkg-config에서 $pc를 찾지 못했습니다"
  log "pkg-config --static --libs $pc: $(pkg-config --static --libs "$pc")"
done

# ── FFmpeg 8.1.4 (LGPL-2.1) ──────────────────────────────────────────────
log "FFmpeg 구성"
unset CFLAGS CXXFLAGS LDFLAGS
FFMPEG_BUILD="$WORK/build-ffmpeg"
mkdir -p "$FFMPEG_BUILD"
(
  cd "$FFMPEG_BUILD"
  "$SRC/$FFMPEG_DIR/configure" \
    --prefix="$FFMPEG_PREFIX" \
    --cc=clang --cxx=clang++ \
    --pkg-config=pkg-config \
    --pkg-config-flags="--static" \
    --extra-cflags="-I${DEPS_PREFIX}/include ${MINFLAG}" \
    --extra-cxxflags="${MINFLAG}" \
    --extra-ldflags="-L${DEPS_PREFIX}/lib ${MINFLAG}" \
    --extra-libs="-lc++" \
    --disable-gpl --disable-nonfree --disable-version3 --disable-autodetect \
    --enable-static --disable-shared \
    --disable-programs --enable-ffmpeg --enable-ffprobe \
    --disable-doc --disable-debug \
    --enable-zlib --enable-bzlib --enable-videotoolbox --enable-audiotoolbox \
    --enable-libfreetype --enable-libharfbuzz --enable-libfribidi --enable-libopenh264
)
log "FFmpeg 빌드"
make -C "$FFMPEG_BUILD" -j "$JOBS"
make -C "$FFMPEG_BUILD" install

FFMPEG_BIN="$FFMPEG_PREFIX/bin/ffmpeg"
FFPROBE_BIN="$FFMPEG_PREFIX/bin/ffprobe"
[ -x "$FFMPEG_BIN" ] || die "ffmpeg가 만들어지지 않았습니다"
[ -x "$FFPROBE_BIN" ] || die "ffprobe가 만들어지지 않았습니다"

# ── 검증 1: 아키텍처 ─────────────────────────────────────────────────────
for bin in "$FFMPEG_BIN" "$FFPROBE_BIN"; do
  archs="$(lipo -archs "$bin")"
  [ "$archs" = "$MACHO_ARCH" ] || die "검증 1 실패: $(basename "$bin") 아키텍처가 '$archs'입니다(기대 $MACHO_ARCH)"
done
log "검증 1 통과: 아키텍처 $MACHO_ARCH"

# ── 검증 2: /System/ · /usr/lib/ 밖 dylib 의존 0건 ──────────────────────────
for bin in "$FFMPEG_BIN" "$FFPROBE_BIN"; do
  bad="$(otool -L "$bin" | tail -n +2 | awk '{print $1}' | grep -Ev '^(/System/|/usr/lib/)' || true)"
  [ -z "$bad" ] || die "검증 2 실패: $(basename "$bin")가 외부 dylib에 의존합니다: $bad"
done
log "검증 2 통과: 외부 dylib 의존 0건"

# ── 검증 3: 라이선스 ─────────────────────────────────────────────────────
LICENSE_OUT="$("$FFMPEG_BIN" -hide_banner -L 2>&1)"
# LGPLv2.1 고지는 72컬럼으로 줄바꿈되어 'GNU Lesser General Public\nLicense'처럼 나뉜다.
# 줄바꿈 · 연속 공백을 공백 1칸으로 합친 뒤 bash 내장 case로 본다(pipefail 아래 grep -q SIGPIPE 회피).
LICENSE_NORM="$(printf '%s' "$LICENSE_OUT" | tr '\r\n' '  ' | tr -s ' ')"
case "$LICENSE_NORM" in
  *'GNU Lesser General Public License'*) ;;
  *) die "검증 3 실패: ffmpeg -L에 LGPL 고지가 없습니다: $(printf '%s' "$LICENSE_NORM" | cut -c1-240)" ;;
esac
case "$LICENSE_NORM" in
  *'GNU General Public License'*) die "검증 3 실패: ffmpeg -L에 GPL 고지가 있습니다" ;;
esac
case "$LICENSE_NORM" in
  *[Nn][Oo][Nn][Ff][Rr][Ee][Ee]*) die "검증 3 실패: ffmpeg -L에 nonfree가 있습니다" ;;
esac
BUILDCONF="$("$FFMPEG_BIN" -hide_banner -buildconf 2>&1)"
if grep -Eq -- '--enable-(gpl|nonfree|version3)([^A-Za-z0-9_-]|$)' <<EOF
$BUILDCONF
EOF
then
  die "검증 3 실패: 구성에 gpl/nonfree/version3가 켜져 있습니다"
fi
log "검증 3 통과: LGPL만"

# ── 검증 4: 컴포넌트 ─────────────────────────────────────────────────────
# ffmpeg 목록 출력의 둘째 칸(이름, 쉼표로 묶인 이름 포함)에 정확히 같은 이름이 있는지 본다.
list_has() {
  printf '%s\n' "$1" | awk -v want="$2" '
    { n = split($2, names, ","); for (i = 1; i <= n; i++) if (names[i] == want) found = 1 }
    END { exit found ? 0 : 1 }'
}
ENCODERS="$("$FFMPEG_BIN" -hide_banner -encoders 2>/dev/null)"
DECODERS="$("$FFMPEG_BIN" -hide_banner -decoders 2>/dev/null)"
FILTERS="$("$FFMPEG_BIN" -hide_banner -filters 2>/dev/null)"
MUXERS="$("$FFMPEG_BIN" -hide_banner -muxers 2>/dev/null)"
DEMUXERS="$("$FFMPEG_BIN" -hide_banner -demuxers 2>/dev/null)"

for name in libopenh264 aac h264_videotoolbox png mjpeg; do
  list_has "$ENCODERS" "$name" || die "검증 4 실패: 인코더 $name이 없습니다"
done
if list_has "$ENCODERS" libx264; then die "검증 4 실패: libx264 인코더가 들어 있습니다"; fi
for name in h264 aac mp3 png mjpeg webp; do
  list_has "$DECODERS" "$name" || die "검증 4 실패: 디코더 $name이 없습니다"
done
for name in drawtext loudnorm overlay anullsrc scale crop pad format setsar fps concat color atrim asetpts aresample apad; do
  list_has "$FILTERS" "$name" || die "검증 4 실패: 필터 $name이 없습니다"
done
for name in mp4 mov image2 wav mp3 webp; do
  list_has "$MUXERS" "$name" || die "검증 4 실패: 먹서 $name이 없습니다"
done
for name in mov mp4 image2 wav mp3; do
  list_has "$DEMUXERS" "$name" || die "검증 4 실패: 디먹서 $name이 없습니다"
done
log "검증 4 통과: 필요한 인코더 · 디코더 · 필터 · 먹서 · 디먹서"

# ── 검증 5: 실제 1초 인코딩 ──────────────────────────────────────────────
[ -f "$SMOKE_FONT" ] || die "검증 5 실패: 시험 글꼴이 없습니다($SMOKE_FONT)"
SMOKE_DIR="$WORK/smoke"
mkdir -p "$SMOKE_DIR"
printf 'SYNK shortform 100%% : test\n' > "$SMOKE_DIR/text.txt"
"$FFMPEG_BIN" -hide_banner -nostdin -y -loglevel error \
  -f lavfi -i "color=c=black:s=1080x1920:r=30:d=1" \
  -f lavfi -i "sine=frequency=440:sample_rate=48000:duration=1" \
  -filter_complex "[0:v]drawtext=fontfile=${SMOKE_FONT}:textfile=${SMOKE_DIR}/text.txt:expansion=none:fontsize=72:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2[v];[1:a]atrim=0:1,loudnorm=I=-14.5:TP=-1.5:LRA=11,aresample=48000[a]" \
  -map "[v]" -map "[a]" \
  -c:v libopenh264 -pix_fmt yuv420p -colorspace bt709 \
  -c:a aac -ar 48000 -ac 2 -t 1 -movflags +faststart \
  "$SMOKE_DIR/smoke.mp4" || die "검증 5 실패: 시험 인코딩이 실패했습니다"
[ -s "$SMOKE_DIR/smoke.mp4" ] || die "검증 5 실패: smoke.mp4가 비었습니다"
PROBE_V="$("$FFPROBE_BIN" -v error -select_streams v:0 -show_entries stream=codec_name,width,height,pix_fmt -of default=noprint_wrappers=1 "$SMOKE_DIR/smoke.mp4")"
PROBE_A="$("$FFPROBE_BIN" -v error -select_streams a:0 -show_entries stream=codec_name -of default=noprint_wrappers=1:nokey=1 "$SMOKE_DIR/smoke.mp4")"
printf '%s\n' "$PROBE_V" | grep -qx 'codec_name=h264' || die "검증 5 실패: 영상 코덱이 h264가 아닙니다: $PROBE_V"
printf '%s\n' "$PROBE_V" | grep -qx 'width=1080' || die "검증 5 실패: 폭이 1080이 아닙니다: $PROBE_V"
printf '%s\n' "$PROBE_V" | grep -qx 'height=1920' || die "검증 5 실패: 높이가 1920이 아닙니다: $PROBE_V"
printf '%s\n' "$PROBE_V" | grep -qx 'pix_fmt=yuv420p' || die "검증 5 실패: 픽셀 형식이 yuv420p가 아닙니다: $PROBE_V"
[ "$PROBE_A" = "aac" ] || die "검증 5 실패: 음성 코덱이 aac가 아닙니다: $PROBE_A"
log "검증 5 통과: h264 1080x1920 yuv420p + aac"

# ── 패키징 ───────────────────────────────────────────────────────────────
ROOT_NAME="shortform-ffmpeg-${FFMPEG_VERSION}-darwin-${ARCH}"
STAGE="$WORK/stage"
PKG="$STAGE/$ROOT_NAME"
mkdir -p "$PKG/bin"
cp "$FFMPEG_BIN" "$PKG/bin/ffmpeg"
cp "$FFPROBE_BIN" "$PKG/bin/ffprobe"
chmod 0755 "$PKG/bin/ffmpeg" "$PKG/bin/ffprobe"

# ── 검증 6: ad-hoc 코드 서명(ZIP · 해시 이전) ────────────────────────────
# Electron 패키징이 signIgnore로 재서명을 건너뛰어도 codesign --verify --deep --strict를 통과하도록 서명해 둔다.
codesign --force --sign - "$PKG/bin/ffmpeg"
codesign --force --sign - "$PKG/bin/ffprobe"
codesign --verify --strict --verbose=2 "$PKG/bin/ffmpeg"
codesign --verify --strict --verbose=2 "$PKG/bin/ffprobe"
log "검증 6 통과: ad-hoc 코드 서명"

license_part() {
  local title="$1" file="$2"
  [ -f "$file" ] || die "라이선스 원문이 없습니다: $file"
  printf '\n\n==============================================================================\n%s\n==============================================================================\n\n' "$title"
  cat "$file"
}
{
  printf 'Shortform FFmpeg %s for macOS %s (darwin-%s)\n\n' "$FFMPEG_VERSION" "$MACHO_ARCH" "$ARCH"
  printf 'This package contains ffmpeg and ffprobe built from the official FFmpeg %s source\n' "$FFMPEG_VERSION"
  printf 'under the GNU Lesser General Public License version 2.1 (no GPL, no nonfree, no version3 components).\n'
  printf 'They are statically linked with OpenH264 (BSD-2-Clause), FreeType (FreeType License),\n'
  printf 'HarfBuzz (Old MIT) and FriBidi (LGPL-2.1). The complete corresponding source code is\n'
  printf 'available from the official upstream URLs below; each archive was verified with SHA-256.\n\n'
  printf 'Upstream sources:\n'
  printf '  %s\n    %s\n    sha256 %s\n' "$FFMPEG_FILE" "$FFMPEG_URL" "$FFMPEG_SHA"
  printf '  %s\n    %s\n    sha256 %s\n' "$OPENH264_FILE" "$OPENH264_URL" "$OPENH264_SHA"
  printf '  %s\n    %s\n    sha256 %s\n' "$FREETYPE_FILE" "$FREETYPE_URL" "$FREETYPE_SHA"
  printf '  %s\n    %s\n    sha256 %s\n' "$HARFBUZZ_FILE" "$HARFBUZZ_URL" "$HARFBUZZ_SHA"
  printf '  %s\n    %s\n    sha256 %s\n' "$FRIBIDI_FILE" "$FRIBIDI_URL" "$FRIBIDI_SHA"
  printf '\nFFmpeg build configuration:\n%s\n' "$BUILDCONF"
  license_part "FFmpeg ${FFMPEG_VERSION}: GNU Lesser General Public License v2.1 (COPYING.LGPLv2.1)" "$SRC/$FFMPEG_DIR/COPYING.LGPLv2.1"
  license_part "OpenH264 2.7.0: BSD-2-Clause (LICENSE)" "$SRC/$OPENH264_DIR/LICENSE"
  license_part "FreeType 2.15.0: The FreeType Project License (docs/FTL.TXT)" "$SRC/$FREETYPE_DIR/docs/FTL.TXT"
  license_part "HarfBuzz 15.2.0: Old MIT (COPYING)" "$SRC/$HARFBUZZ_DIR/COPYING"
  license_part "FriBidi 1.0.18: GNU Lesser General Public License v2.1 (COPYING)" "$SRC/$FRIBIDI_DIR/COPYING"
} > "$PKG/LICENSE.txt"
chmod 0644 "$PKG/LICENSE.txt"

LINKS="$(find "$STAGE" -type l -print)"
[ -z "$LINKS" ] || die "스테이징에 심볼릭 링크가 있습니다: $LINKS"

ZIP_NAME="${ROOT_NAME}.zip"
ZIP_PATH="$OUT/$ZIP_NAME"
rm -f "$ZIP_PATH"
# -X: 추가 파일 속성 빼기, -D: 폴더 항목 없이 일반 파일 세 개만, 기본 deflate
(cd "$STAGE" && zip -r -X -D -q "$ZIP_PATH" "$ROOT_NAME")

ENTRIES="$(unzip -Z1 "$ZIP_PATH" | LC_ALL=C sort)"
EXPECTED="$(printf '%s\n' "$ROOT_NAME/LICENSE.txt" "$ROOT_NAME/bin/ffmpeg" "$ROOT_NAME/bin/ffprobe" | LC_ALL=C sort)"
[ "$ENTRIES" = "$EXPECTED" ] || die "ZIP 항목이 예상과 다릅니다: $(printf '%s' "$ENTRIES" | tr '\n' ' ')"

sha_of() { shasum -a 256 "$1" | awk '{print $1}'; }
ARCHIVE_SHA="$(sha_of "$ZIP_PATH")"
FFMPEG_BIN_SHA="$(sha_of "$PKG/bin/ffmpeg")"
FFPROBE_BIN_SHA="$(sha_of "$PKG/bin/ffprobe")"
LICENSE_SHA="$(sha_of "$PKG/LICENSE.txt")"
ARCHIVE_BYTES="$(stat -f %z "$ZIP_PATH")"

PINS_PATH="$OUT/pins-darwin-${ARCH}.json"
cat > "$PINS_PATH" <<EOF
{
  "file": "${ZIP_NAME}",
  "archiveSha256": "${ARCHIVE_SHA}",
  "ffmpegSha256": "${FFMPEG_BIN_SHA}",
  "ffprobeSha256": "${FFPROBE_BIN_SHA}",
  "licenseSha256": "${LICENSE_SHA}",
  "bytes": ${ARCHIVE_BYTES}
}
EOF

log "완료: $ZIP_PATH"
cat "$PINS_PATH"
