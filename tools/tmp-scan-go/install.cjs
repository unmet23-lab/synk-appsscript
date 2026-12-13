'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { sha256 } = require('../lib/windows-helper.cjs');
const { installation, verifiedHelper } = require('./batch.cjs');
const { build } = require('../windows-helper/install.cjs');

function install(args) {
  if (args.length && !(args.length === 2 && args[0] === '--from' && args[1])) {
    throw new Error('사용법: node tools/tmp-scan-go/install.cjs [--from <exe>]');
  }
  const { file, digest } = installation();
  let existing;
  try { existing = verifiedHelper(); } catch { /* Check the source before installing. */ }
  const { verifyInstalled } = require('./verify-installed.cjs');
  if (existing) {
    verifyInstalled();
    return existing;
  }
  const staging = file + '.' + randomUUID() + '.stage.exe';
  try {
    const candidate = args.length ? path.resolve(args[1]) : build();
    const bytes = fs.readFileSync(candidate);
    if (sha256(bytes) !== digest) throw new Error('실행 파일이 현재 배포 해시와 다릅니다.');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(staging, bytes, { flag: 'wx' });
    verifyInstalled(staging);
    try { fs.renameSync(staging, file); } catch (error) {
      // Windows may deny the rename while another installer has already installed and opened the same verified build.
      try { verifiedHelper(); } catch { throw error; }
    }
    return verifiedHelper();
  } finally {
    fs.rmSync(staging, { force: true });
  }
}

if (require.main === module) {
  try {
    console.log(install(process.argv.slice(2)));
  }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { build, install };
