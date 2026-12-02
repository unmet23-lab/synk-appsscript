#!/usr/bin/env node
'use strict';

// 지원사업 보관함 → 워크스페이스 공모전 칸. 실행 옵션이 없으면 로컬 입력만 읽는다.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const 지도 = require('../공모지도.js');
const { 찾은날 } = require('../공모늦음.js');
const 그록 = require('../lib/grok-contests.cjs');
const { includeReviews } = require('../lib/contest-map-review.cjs');
const { 판정읽기 } = require('../lib/contest-eligibility.cjs');
const { atomicJson } = require('../lib/backup-primitives.cjs');
const { 잠그기 } = require('../팁장부동기.js');
const { collectedRow, collectedLink, COLLECTED_LIMITS: 한도, COLLECTED_STATUSES: 상태들 } =
  require('../../docs/마케팅/온라인마케팅지도/engagement/company/collected.mjs');

const 칸 = '/api/collected/contest';
const 이력폴더 = '공모전워크스페이스';
const sha = (값) => createHash('sha256').update(값).digest('hex');
const 올바른날 = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(Date.parse(v)).toISOString().slice(0, 10) === v;
const 유효id = (v) => typeof v === 'string' && v.trim() && v.isWellFormed() &&
  v.length <= 한도.id && !/[\u0000-\u001f\u007f]/.test(v);
const 짧게 = (v, n) => String(v ?? '').toWellFormed().replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim()
  .slice(0, n).replace(/[\uD800-\uDBFF]$/u, '').trimEnd();

function 출처id(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw Error('열린 공고의 출처 id가 없습니다.');
  return 유효id(raw) && !raw.startsWith('map-sha256:') ? raw : 'map-sha256:' + sha(JSON.stringify(raw));
}

function 공고읽기(폴더, 지금) {
  // 지도에서 불완전한 목록을 빈 판으로 읽어 앞 판을 지우지 않도록 병합 전에 검사한다.
  function 목록(파일) {
    const data = JSON.parse(fs.readFileSync(path.join(폴더, 파일), 'utf8').replace(/^\uFEFF/, ''));
    if (!Array.isArray(data?.items)) throw Error(파일 + '에 items 목록이 없습니다.');
    return data;
  }
  const 현황 = 목록('신청현황.json');
  const 통합 = 그록.합치기(목록('통합목록.json'), includeReviews(폴더, 그록.보고서읽기(폴더)));
  const 자격 = 판정읽기(폴더);
  if (Array.isArray(자격.items)) throw Error('자격판정.json의 items 형식이 맞지 않습니다.');
  const 오늘 = 지도.오늘(지금);
  return {
    오늘, 날짜: new Map(통합.items.map(o => [o.id, 찾은날(o)])),
    열린: 지도.열린영상(통합, 현황, 오늘, 지금, 자격).filter(o => !(o.공고조건?.접수시작 > 오늘)),
  };
}

function 판단목록(자료) {
  if (!Array.isArray(자료) || 자료.length > 한도.decisions) throw Error('공모전 판단 목록을 확인해 주세요.');
  const 결과 = new Map();
  for (const d of 자료) {
    if (!유효id(d?.id) || !상태들.includes(d.status) || 결과.has(d.id)) throw Error('공모전 판단 항목이 올바르지 않습니다.');
    결과.set(d.id, d.status);
  }
  return 결과;
}

function 이력읽기(파일) {
  let data;
  try { data = JSON.parse(fs.readFileSync(파일, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return { 본것: new Map(), 판단: new Map() }; throw e; }
  if (data?.version !== 1 || !Array.isArray(data.items)) throw Error('공모전 본것.json 형식이 맞지 않습니다.');
  const 본것 = new Map();
  for (const x of data.items) {
    if (!유효id(x?.alias) || !유효id(x.id) || !올바른날(x.firstSeenAt) || 본것.has(x.alias)) throw Error('공모전 이력 항목을 확인해 주세요.');
    본것.set(x.alias, { id: x.id, firstSeenAt: x.firstSeenAt });
  }
  return { 본것, 판단: 판단목록(data.decisions) };
}

function 이력쓰기(파일, 본것, 판단) {
  atomicJson(파일, {
    version: 1, items: [...본것].map(([alias, 값]) => ({ alias, ...값 })),
    decisions: [...판단].map(([id, status]) => ({ id, status })),
  });
}

// 원문을 자른 주소가 다른 공고를 가리키지 않게, 한도를 넘는 주소는 줄에서 제외한다.
function 공고줄(o, id, url, 오늘, firstSeenAt, lastState, localPath) {
  const facts = [];
  for (const [label, v] of [['공모 종류', o.값], ['마감', o.마감글 || o.마감], ['응모 자격', o.자격],
    ['자격 근거', o.자격근거], ['AI 사용', o.AI허용], ['제출물', o.제출물?.join(', ')], ['지난 상태', lastState]]) {
    const value = 짧게(v, 한도.value);
    if (value) facts.push({ label, value });
  }
  return collectedRow({
    id, title: 짧게(o.전체이름, 한도.title), url, source: '공모 지도', collectedAt: 오늘, firstSeenAt, facts,
    readme: null, take: { where: '', how: '', gain: '', cost: '', risk: '' },
    reviewers: [...new Set((o.찾은곳 || []).map(v => 짧게(v, 한도.reviewer)).filter(Boolean))].slice(0, 한도.reviewers),
    localPath: localPath.length <= 한도.localPath ? localPath : '',
  });
}

// 서버는 정규화한 줄에서 객체 키를 정렬한 JSON의 SHA-256을 계산한다. 요청 본문에는 hash 칸을 받지 않는다.
function 판묶기(rows, generatedAt) {
  const body = { version: 1, generatedAt, rows: [] };
  let bytes = Buffer.byteLength(JSON.stringify(body));
  for (const row of rows) {
    if (body.rows.length === 한도.rows) break;
    const size = Buffer.byteLength(JSON.stringify(row)) + (body.rows.length ? 1 : 0);
    if (bytes + size > 한도.bytes) break;
    body.rows.push(row);
    bytes += size;
  }
  const canonical = JSON.stringify(body.rows, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
  return { body, bytes, contentHash: sha(canonical), 한도제외: rows.length - body.rows.length };
}

function 공모전판(지도자료, 이력, 판단, 보관함, generatedAt) {
  const { 열린, 날짜, 오늘 } = 지도자료;
  const 본것 = new Map(이력), rows = [], 판id = new Set();
  let 주소제외 = 0, 안씀제외 = 0;
  for (const o of 열린) {
    let url;
    try { url = collectedLink(o.주소, 'url', { required: true }); if (url.length > 한도.url) throw Error(); }
    catch { 주소제외++; continue; }
    const 원id들 = [o.id, ...(o.같은공고 || [])];
    const 별칭 = 원id들.map(출처id);
    const 기존 = 별칭.map(id => 이력.get(id)).filter(Boolean);
    const 후보id = [...new Set([...기존.map(v => v.id), ...별칭])];
    // 합쳐진 지도 카드의 대표 출처가 달라져도 과거 상태와 첫 발견일을 잇는다.
    const id = 후보id.find(k => 판단.get(k) === '안 씀') ?? 후보id.find(k => 판단.has(k)) ?? 후보id[0];
    const 첫날들 = [오늘, ...기존.map(v => v.firstSeenAt), ...원id들.map(k => 날짜.get(k))];
    const firstSeenAt = 첫날들.filter(올바른날).sort()[0];
    if (판id.has(id)) throw Error('열린 공고에 같은 출처 id가 두 번 있습니다.');
    판id.add(id);
    for (const alias of 별칭) 본것.set(alias, { id, firstSeenAt });
    if (판단.get(id) === '안 씀') { 안씀제외++; continue; }
    rows.push(공고줄(o, id, url, 오늘, firstSeenAt, 판단.get(id), path.join(보관함, '통합목록.json')));
  }
  return { ...판묶기(rows, generatedAt), 본것, 주소제외, 안씀제외 };
}

function 현재판반영(이력, 현재) {
  if (현재?.section !== 'contest' || typeof 현재.ready !== 'boolean' || !Array.isArray(현재.rows)) throw Error('워크스페이스의 공모전 판을 확인하지 못했습니다.');
  for (const row of 현재.rows) {
    if (!유효id(row?.id) || !올바른날(row.firstSeenAt)) throw Error('워크스페이스의 공모전 줄이 올바르지 않습니다.');
    const local = 이력.본것.get(row.id);
    if (!local || local.firstSeenAt > row.firstSeenAt) 이력.본것.set(row.id, { id: local?.id || row.id, firstSeenAt: row.firstSeenAt });
    if (row.decision === null) 이력.판단.delete(row.id);
    else if (상태들.includes(row.decision?.status)) 이력.판단.set(row.id, row.decision.status);
    else throw Error('워크스페이스의 공모전 판단이 올바르지 않습니다.');
  }
}

async function 동기화({ 보관함 = 지도.기본보관함, 실행 = false, 연결 = require('../작업실예약.js').connect,
  시계 = () => new Date() } = {}) {
  보관함 = path.resolve(보관함);
  const 자리 = path.join(보관함, 이력폴더), 파일 = path.join(자리, '본것.json');
  const 풀기 = 실행 ? 잠그기(자리) : null;
  let ws;
  try {
    const 지금 = 시계(), generatedAt = 지금.toISOString();
    const 자료 = 공고읽기(보관함, 지금), 이력 = 이력읽기(파일);
    if (실행) {
      ws = await 연결({ session: null }); // 셸의 SYNK_WORKSPACE_SESSION도 재사용하지 않는다.
      const 현재 = await ws.get(칸);
      현재판반영(이력, 현재);
      if (현재.ready) {
        // GET은 지금 보이는 줄의 판단만 준다. 판 밖의 「안 씀」까지 받아야 새 PC도 되살리지 않는다.
        // 계약상 이전 시각의 판은 저장하지 않고 모든 판단을 응답한다. 후보를 싣기 전에 이 응답을 확인한다.
        const 앞시각 = new Date(Date.parse(현재.generatedAt) - 1).toISOString();
        const 조회 = await ws.post(칸 + '/snapshot', { version: 1, generatedAt: 앞시각, rows: [] });
        if (조회?.stored !== false || 조회.changed !== false) throw Error('공모전 판단을 읽는 동안 서버 판이 바뀌었습니다.');
        이력.판단 = 판단목록(조회.decisions);
      } else {
        이력.판단 = new Map();
      }
    }
    let 판 = 공모전판(자료, 이력.본것, 이력.판단, 보관함, generatedAt);
    let changed = false;
    if (ws) {
      // 판단 조회와 실제 업로드 사이에도 사람이 결정할 수 있다. 그 사이 바뀐 것이 있으면 한 번 더 맞춘다.
      for (let 회 = 0; ; 회++) {
        const 답 = await ws.post(칸 + '/snapshot', 판.body);
        if (답?.stored === false) throw Error('서버에 더 최근 공모전 판이 있어 이 회차의 이력을 저장하지 않았습니다.');
        if (답?.stored !== true || typeof 답.changed !== 'boolean') throw Error('공모전 판의 저장 응답을 확인하지 못했습니다.');
        const 판단 = 판단목록(답.decisions);
        이력쓰기(파일, 판.본것, 판단);
        changed ||= 답.changed;
        const 다음 = 공모전판(자료, 이력.본것, 판단, 보관함, new Date(+지금 + 1).toISOString());
        if (다음.contentHash === 판.contentHash) break;
        if (회) throw Error('올리는 동안 공모전 판단이 다시 바뀌었습니다. 다음 회차에서 이어 주세요.');
        판 = 다음;
      }
    }
    const { 본것, ...결과 } = 판;
    return { ...결과, 실행, changed, 열린공고: 자료.열린.length };
  } finally {
    try { if (ws) await ws.post('/api/logout', {}); }
    finally { 풀기?.(); }
  }
}

async function main(argv) {
  let 보관함, 실행 = false, dry = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--보관함' && argv[i + 1] && !argv[i + 1].startsWith('--')) 보관함 = argv[++i];
    else if (argv[i] === '--실행') 실행 = true;
    else if (['--dry-run', '--드라이런'].includes(argv[i])) dry = true;
    else throw Error('쓰는 법: 공모전동기화.js [--보관함 폴더] [--dry-run | --실행]');
  }
  if (dry && 실행) throw Error('--dry-run과 --실행은 함께 쓸 수 없습니다.');
  const { body, ...결과 } = await 동기화({ 보관함, 실행 });
  console.log(JSON.stringify({ ...결과, 줄수: body.rows.length, ...(실행 ? {} : { snapshot: body }) }, null, 2));
}

if (require.main === module) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = e.끝코드 || 1; });
module.exports = { 동기화, 공모전판, 판묶기, 공고읽기, 이력폴더 };
