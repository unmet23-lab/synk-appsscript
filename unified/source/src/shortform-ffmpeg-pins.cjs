'use strict';
// 가게 숏폼 제작에 동봉하는 공식 LGPL FFmpeg 빌드의 서명된 핀(GF1 · GF2 · GE1 · CE1).
// 이 파일은 서명된 app.asar 안에 봉인된다(asarUnpack에 넣지 않는다). 공식 아카이브 · 꺼낸 ffmpeg · ffprobe · LICENSE의 SHA-256을
// 모두 고정해, 포장 도구가 내려받거나 준비 폴더에서 읽은 바이트를 이 값과만 대조한다(준비 폴더 pin.json 자기 증명 방어).
// 실행 파일 · 아카이브는 Git에 넣지 않는다.

const fs = require('node:fs');
const crypto = require('node:crypto');

// 출처: BtbN/FFmpeg-Builds가 이전한 공식 GitHub 조직 FFmpeg-Builds/FFmpeg-Builds의 2년 장기보존 월말 안정 8.1 LGPL 빌드
// (2026-11-30 · 2026-12-09 HTTP 200 · 171,076,505B 실측). 아래 url은 그 조직 저장소의 릴리스 태그를 가리킨다(CA5 · A4)
const SHORTFORM_FFMPEG_VERSION = '8.1.3-20261130';
const SHORTFORM_FFMPEG_RELEASE_TAG = 'autobuild-2026-11-30-12-45';

const SHORTFORM_FFMPEG_ARCHIVE_PINS = Object.freeze({
  'win32-x64': Object.freeze({
    file: 'ffmpeg-n8.1.3-1018-g945159fc5b-win64-lgpl-8.1.zip',
    url: 'https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/ffmpeg-n8.1.3-1018-g945159fc5b-win64-lgpl-8.1.zip',
    sha256: 'a38f0e8a61686838186ac51e7b81afe3e23a5950b5e9346b38114689da8e02bc',
    format: 'zip',
    ffmpegSha256: '41053d0001dd78ea4858dfe90e8458bdefda1eab0a7a57797b8079b30b5cbdbf',
    ffprobeSha256: '6ffda21c011eebe768a70e8333a31ec9671b6b10b192e824dab3e82499a8ca37',
    licenseFile: 'LICENSE.txt',
    licenseSha256: 'da7eabb7bafdf7d3ae5e9f223aa5bdc1eece45ac569dc21b3b037520b4464768',
    licenses: Object.freeze(['LGPL', 'OpenH264']),
  }),
  // macOS 2단계: 공식 업스트림 FFmpeg 8.1.4 소스를 GitHub Actions에서 LGPL로 빌드 · 검증 · ad-hoc 서명해 공개한 릴리스
  // (shortform-ffmpeg-macos-8.1.4, 2026-12-09 실측). 대상별로 판(version)을 따로 적어 win32-x64 판과 섞이지 않게 한다
  'darwin-arm64': Object.freeze({
    version: '8.1.4-20261209',
    releaseTag: 'shortform-ffmpeg-macos-8.1.4',
    file: 'shortform-ffmpeg-8.1.4-darwin-arm64.zip',
    url: 'https://github.com/unmet23-lab/synk-appsscript/releases/download/shortform-ffmpeg-macos-8.1.4/shortform-ffmpeg-8.1.4-darwin-arm64.zip',
    sha256: '377282202a34471fe6bf496ec080e4212f7029797d771d6f6914437c81946382',
    format: 'zip',
    ffmpegSha256: 'dd6573ef5afabc9f5ebdcad158246be766145d39ad33d544a91d0f9ea152904c',
    ffprobeSha256: 'c3caddc296cc324b5faebf14510d9dd6b487d992f9724ed63445f73a4f5b8d39',
    licenseFile: 'LICENSE.txt',
    licenseSha256: 'ace464452a9be223a2fa633d5ac9474522c695705c47874fe5f71345032c062b',
    licenses: Object.freeze(['LGPL', 'OpenH264']),
  }),
  'darwin-x64': Object.freeze({
    version: '8.1.4-20261209',
    releaseTag: 'shortform-ffmpeg-macos-8.1.4',
    file: 'shortform-ffmpeg-8.1.4-darwin-x64.zip',
    url: 'https://github.com/unmet23-lab/synk-appsscript/releases/download/shortform-ffmpeg-macos-8.1.4/shortform-ffmpeg-8.1.4-darwin-x64.zip',
    sha256: '82fc149d4af97528ff8d52959c0f9eddda1e838deb9f0f67b3ff6fe29f270731',
    format: 'zip',
    ffmpegSha256: '706dfc03d9eb2ad3f5ef337c466843b7428b094ada266c90a9d744b1c5a44a44',
    ffprobeSha256: '51e82a267f8b9064d34719e607ac4231726d4775eab7c341d0ff07292cbafde3',
    licenseFile: 'LICENSE.txt',
    licenseSha256: '688b02637ec9e20e9c31c09fe413fbd0cda11740a164bcc1200af3b136b0ddde',
    licenses: Object.freeze(['LGPL', 'OpenH264']),
  }),
});

function shortformFfmpegBinaryNames(platform = process.platform) {
  return platform === 'win32' ? ['ffmpeg.exe', 'ffprobe.exe'] : ['ffmpeg', 'ffprobe'];
}

// 큰 바이너리(100MB 이상)를 통째로 메모리에 올리지 않도록 1MiB씩 읽는다.
// GA3와 같이 해시 캐시를 두지 않는다: 검증할 때마다 실제 바이트를 다시 읽는다
function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const buffer = Buffer.allocUnsafe(1 << 20);
  const fd = fs.openSync(file, 'r');
  try {
    let count;
    while ((count = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, count));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

module.exports = { SHORTFORM_FFMPEG_VERSION, SHORTFORM_FFMPEG_RELEASE_TAG, SHORTFORM_FFMPEG_ARCHIVE_PINS, shortformFfmpegBinaryNames, sha256File };
