'use strict';
// GCS 2차 암호 백업(tools/복원/GCS백업.mjs) 영수증을 읽어 아침 점검에 낼 한 줄을 판정한다. 네트워크를 쓰지 않는 순수 판정이다.
//   GCS백업점검({ 경로, 지금, 최대경과시간 = 48 }) → { 상태: '미실행'|'정상'|'실패'|'오래됨'|'읽기실패', 문제: [한 줄], 경과시간, 영수증, 안내: [한 줄] }
//   안내는 빨간불이 아닌 참고 줄이다. 크기 초과(tooLarge>0)로 건너뛴 암호 파일은 백업 누락이므로 실패로 문제에 적는다.
const fs = require('fs');
const os = require('os');
const path = require('path');

const 스키마 = 'synk-gcs-backup/v1';

function 기본영수증경로(env = process.env) {
  const 로컬 = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(로컬, 'synk', 'gcs-backup', 'latest.json');
}

function GCS백업점검({ 경로 = 기본영수증경로(), 지금 = Date.now(), 최대경과시간 = 48 } = {}) {
  const 지금ms = 지금 instanceof Date ? 지금.getTime() : Number(지금);
  let 글;
  try { 글 = fs.readFileSync(경로, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { 상태: '미실행', 문제: [], 경과시간: null, 영수증: null, 안내: [] };
    return { 상태: '읽기실패', 문제: [`GCS 2차 백업 영수증을 읽지 못했어요(${e.code || e.message}).`], 경과시간: null, 영수증: null, 안내: [] };
  }
  let r;
  try { r = JSON.parse(글); } catch { r = null; }
  if (!r || typeof r !== 'object' || r.schema !== 스키마) {
    return { 상태: '읽기실패', 문제: ['GCS 2차 백업 영수증 형식이 맞지 않아요. 백업을 한 번 다시 돌려 주세요.'], 경과시간: null, 영수증: null, 안내: [] };
  }
  const 안내 = [];
  const 큰것 = Number(r.tooLarge) || 0;
  const 큰것문제 = 큰것 > 0 ? [`GCS 2차 백업에서 크기 초과(${r.maxFileMB || 4096}MB↑)로 건너뛴 암호 파일이 ${큰것}건 있어요.`] : [];
  const 돈때 = Date.parse(r.ranAt);
  const 경과시간 = Number.isFinite(돈때) ? Math.max(0, (지금ms - 돈때) / 3600000) : null;
  const 실패수 = Number(r.failed) || 0;
  if (r.ok === false || 실패수 > 0) {
    const 첫오류 = Array.isArray(r.errors) && r.errors.length ? ` 첫 오류: ${String(r.errors[0]).slice(0, 160)}` : '';
    const 본문 = r.ok === false && 실패수 === 0 && 큰것 > 0 ? [] : [`GCS 2차 백업이 실패했어요(실패 ${실패수}건, ${String(r.ranAt || '').slice(0, 16)}).${첫오류}`];
    return { 상태: '실패', 문제: [...본문, ...큰것문제], 경과시간, 영수증: r, 안내 };
  }
  // 크기 한도를 넘겨 건너뛴 암호 파일은 2차 백업에 빠진 것이므로 빨간불로 알린다(조용한 누락 방지).
  if (큰것 > 0) return { 상태: '실패', 문제: 큰것문제, 경과시간, 영수증: r, 안내 };
  if (경과시간 === null || 경과시간 > 최대경과시간) {
    const 얼마 = 경과시간 === null ? '언제 돌았는지 알 수 없어요' : `${Math.floor(경과시간)}시간째 새로 돌지 않았어요`;
    return { 상태: '오래됨', 문제: [`GCS 2차 백업이 ${얼마}(기준 ${최대경과시간}시간). 예약 「SYNK 2차 GCS 암호백업」을 확인해 주세요.`], 경과시간, 영수증: r, 안내 };
  }
  return { 상태: '정상', 문제: [], 경과시간, 영수증: r, 안내 };
}

module.exports = { GCS백업점검, 기본영수증경로, 스키마 };
