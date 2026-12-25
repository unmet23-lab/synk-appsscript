'use strict';

const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { cargoExecutable } = require('../../tools/lib/cargo-artifact.cjs');
const bridge = require('../../tools/lib/cortex-native-bridge.cjs');

// Exercise the release candidate under a private manifest before both platforms are sealed.
module.exports = function testPin(binDir) {
  const exe = process.env.SYNK_CORTEX_TEST_EXE || cargoExecutable(execFileSync('cargo',
    ['build', '--locked', '--release', '-p', 'cortex-cli', '--message-format=json'], {
      cwd: path.resolve(__dirname, '../../tools'), encoding: 'utf8', windowsHide: true, maxBuffer: 16 << 20,
    }), 'synk-cortex');
  const bytes = fs.readFileSync(exe);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const pinsPath = path.join(binDir, 'test-manifest.json');
  // 다른 시험이 같은 빌드 폴더에 새로 지으면 exe가 바뀐다. 다시 읽어 베끼지 않고 위에서 읽은 것을 그대로 적는다.
  fs.writeFileSync(path.join(binDir, bridge.hashedBinaryName(sha256)), bytes, { mode: 0o755 });
  fs.writeFileSync(pinsPath, JSON.stringify({
    schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
    binaries: { [bridge.platformKey()]: { sha256, size: bytes.length } },
  }));
  return { pinsPath, binDir };
};
