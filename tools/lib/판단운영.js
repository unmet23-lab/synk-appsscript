'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// 운영 기기에서 로컬로만 지정한다. 별도 시험 원장이나 다른 계정에는 권한을 전파하지 않는다.
function 운영자리() {
  if (process.env.CI || process.env.NODE_TEST_CONTEXT || process.env.SYNK_DECISION_STATE_DIR) return null;
  try {
    const home = os.homedir();
    const file = path.join(home, 'SYNK_보안', '판단운영.json');
    if (!fs.lstatSync(file).isFile()) return null;
    const { role } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (role === 'collect' && process.platform === 'linux' && home === '/var/lib/synk-collect') return role;
    if (role === 'pc' && process.platform === 'win32') return role;
  } catch { /* 등록하지 않은 장비 */ }
  return null;
}
function 무료사용(env = process.env, role) {
  if (env?.SYNK_ENABLE_GEMINI_DECISION !== undefined) return env.SYNK_ENABLE_GEMINI_DECISION === '1';
  return env === process.env && role==='공개마케팅분류' && 운영자리() === 'pc';
}
// 분류 전용 Snap은 공개 분류에서 명시적으로 요청한 때만 읽는다. 민감 자료용 키와 분리한다.
function 공개키() {
  if (!운영자리()) return null;
  try {
    const file = path.join(os.homedir(),'SYNK_보안','판단전용','snap.txt');
    if (!fs.lstatSync(file).isFile()) return null;
    const key=fs.readFileSync(file,'utf8').trim();
    if (/^[\x21-\x7e]{20,256}$/.test(key)) return key;
  } catch { /* 등록하지 않은 장비 */ }
  return null;
}
module.exports = { 운영자리, 무료사용, 공개키 };
