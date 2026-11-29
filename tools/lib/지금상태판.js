'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { gzipSync, gunzipSync } = require('node:zlib');

const 문서경로 = (판, 종류) => `${판}:docs/_ops/${종류}.md`;
const 해시꼴 = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;

// 곳이 없는 훅은 이 파일들을 열지 않는다. 파싱·저장 원천이 바뀐 뒤에는 같은 blob도 새로 푼다.
let 해석기해시;
function 해석기판() {
  if (해석기해시 !== undefined) return 해석기해시;
  try {
    const 해시 = createHash('sha256');
    for (const 파일 of [path.join(__dirname, '..', '지금상태.js'), path.join(__dirname, '표.js'), __filename]) {
      해시.update(fs.readFileSync(파일)).update('\0');
    }
    해석기해시 = 해시.digest('hex').slice(0, 24);
  } catch { 해석기해시 = null; }
  return 해석기해시;
}

function 캐시읽기(폴더, 이름) {
  if (!폴더) return null;
  try {
    // gzip의 CRC가 깨지거나 다른 키의 정상 파일이 여기에 놓였으면 다시 읽는다.
    const 저장 = JSON.parse(gunzipSync(fs.readFileSync(path.join(폴더, 이름))).toString('utf8'));
    return 저장.이름 === 이름 ? 저장.값 : null;
  } catch { return null; }
}

function 캐시쓰기(폴더, 이름, 값) {
  if (!폴더) return;
  const 파일 = path.join(폴더, 이름), 임시 = `${파일}.${randomUUID()}.tmp`;
  try {
    fs.mkdirSync(폴더, { recursive: true });
    fs.writeFileSync(임시, gzipSync(JSON.stringify({ 이름, 값 }), { level: 1 }), { flag: 'wx', mode: 0o600 });
    fs.renameSync(임시, 파일);
  } catch {
    try { fs.rmSync(임시, { force: true }); } catch { /* 다음 청소 */ }
  }
}

// git replace는 같은 커밋·트리 이름을 다른 내용으로 바꿀 수 있다. 일반 refs 사본에서만 판→blob을 재사용한다.
function 판이불변인가(git폴더) {
  if (!git폴더 || process.env.GIT_COMMON_DIR || process.env.GIT_REPLACE_REF_BASE || process.env.GIT_NAMESPACE) return false;
  let 공용 = git폴더;
  try { 공용 = path.resolve(git폴더, fs.readFileSync(path.join(git폴더, 'commondir'), 'utf8').trim()); }
  catch (e) { if (e.code !== 'ENOENT') return false; }
  if (fs.existsSync(path.join(공용, 'reftable')) || fs.existsSync(path.join(공용, 'refs', 'replace'))) return false;
  try { return !fs.readFileSync(path.join(공용, 'packed-refs'), 'utf8').includes(' refs/replace/'); }
  catch (e) { return e.code === 'ENOENT'; }
}

/** git show -s --format=%ct와 같은 초를 밀리초로 바꾼다. 본문의 인용이나 작성자 시각은 보지 않는다. */
function 커밋시각(본문) {
  const 빈줄 = 본문.indexOf('\n\n');
  const 머리 = 본문.subarray(0, 빈줄 < 0 ? 본문.length : 빈줄).toString('utf8');
  const m = /^committer [^\n]*> (\d+) [+-]\d{4}$/m.exec(머리);
  return m ? Number(m[1]) * 1000 || null : null;
}

/** 지금 판의 시각과 두 기준 판에서 필요한 문서를 한 번에 읽는다. 기준 판에 없던 문서는 빈 행이다. */
function 판문서읽기({ git, 판, 기준, 밖기준 = 기준, 상태폴더, git폴더, 결정들, 트랙들 }) {
  const 요청 = new Map(), 행들 = new Map(), 블롭행 = new Map();
  const 버전 = 상태폴더 && 해석기판();
  if (!버전) 상태폴더 = null;
  const 캐시이름 = (종류, 해시, 확장자) => `.판문서-v1-${버전}-${종류}-${해시}.${확장자}`;
  const 불변 = 상태폴더 && 판이불변인가(git폴더);
  const 저장된행 = (이름) => {
    if (!블롭행.has(이름)) {
      const 행 = 캐시읽기(상태폴더, 이름);
      if (Array.isArray(행)) 블롭행.set(이름, 행);
    }
    return 블롭행.get(이름);
  };
  const 더하기 = (rev, 종류) => {
    if (!rev) return;
    if (/[\r\n\0]/.test(rev)) throw new Error('잘못된 지금상태 문서 판');
    const 경로 = 문서경로(rev, 종류);
    if (요청.has(경로) || 행들.has(경로)) return;
    const 지도 = 불변 && 해시꼴.test(rev) ? 캐시이름(종류, rev, 'ref') : null;
    if (지도) {
      const blob = 캐시읽기(상태폴더, 지도);
      if (typeof blob === 'string' && 해시꼴.test(blob)) {
        const 행 = 저장된행(캐시이름(종류, blob, 'gz'));
        if (행) { 행들.set(경로, 행); return; }
      }
    }
    요청.set(경로, { 종류, 지도 });
  };
  for (const rev of [판, 기준]) {
    더하기(rev, '결정');
    더하기(rev, '트랙');
  }
  더하기(밖기준, '결정');
  const 시각파일 = 불변 && 해시꼴.test(판) ? 캐시이름('시각', 판, 'ref') : null;
  let 판시각 = 시각파일 ? 캐시읽기(상태폴더, 시각파일) : null;
  if (!Number.isSafeInteger(판시각)) {
    판시각 = null;
    if (판) 요청.set(판, { 종류: '시각', 지도: 시각파일 });
  }
  if (요청.size) {
    const 출력 = git(['cat-file', '--batch'], { input: Buffer.from([...요청.keys()].join('\n') + '\n'), encoding: 'buffer' });
    let 위치 = 0;
    for (const [경로, { 종류, 지도 }] of 요청) {
      const 끝 = 출력.indexOf(10, 위치);
      if (끝 < 0) throw new Error('지금상태 git 문서 머리가 잘렸다');
      const 머리 = 출력.subarray(위치, 끝).toString('utf8');
      위치 = 끝 + 1;
      if (머리 === `${경로} missing`) continue;
      const m = /^([a-f0-9]{40}(?:[a-f0-9]{24})?) (\w+) (\d+)$/.exec(머리);
      if (!m) throw new Error('지금상태 git 문서 머리를 읽지 못했다');
      const 본문끝 = 위치 + Number(m[3]);
      if (출력[본문끝] !== 10) throw new Error('지금상태 git 문서 본문이 잘렸다');
      const 본문 = 출력.subarray(위치, 본문끝);
      if (종류 === '시각') {
        if (m[2] === 'commit') 판시각 = 커밋시각(본문);
        if (지도 && 판시각 !== null) 캐시쓰기(상태폴더, 지도, 판시각);
      } else if (m[2] === 'blob') {
        // replace가 blob 자체에 걸리면 git 머리에는 옛 이름이 들어간다.
        const blob = 불변 ? m[1] : createHash(m[1].length === 40 ? 'sha1' : 'sha256').update(`blob ${본문.length}\0`).update(본문).digest('hex');
        const 이름 = 캐시이름(종류, blob, 'gz');
        if (!저장된행(이름)) {
          const 풀기 = 종류 === '결정' ? 결정들 : 트랙들;
          const 행 = 풀기(본문.toString('utf8'));
          블롭행.set(이름, 행);
          캐시쓰기(상태폴더, 이름, 행);
        }
        if (지도) 캐시쓰기(상태폴더, 지도, blob);
        행들.set(경로, 블롭행.get(이름));
      }
      위치 = 본문끝 + 1;
    }
    if (위치 !== 출력.length) throw new Error('지금상태 git 문서 수가 맞지 않는다');
  }
  const 행 = (rev, 종류) => 행들.get(문서경로(rev, 종류)) || [];
  return {
    판시각,
    결정지금: 행(판, '결정'), 트랙지금: 행(판, '트랙'), 결정기준: 행(기준, '결정'), 트랙기준: 행(기준, '트랙'),
    결정기준밖: 밖기준 === 기준 ? undefined : 행(밖기준, '결정'),
  };
}

module.exports = { 판문서읽기 };
