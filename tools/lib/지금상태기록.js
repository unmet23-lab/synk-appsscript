'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

// 훅의 끝읽기·기록풀기·세션읽기와 같은 단위다.
const 기록한도 = 24 * 1024 * 1024;
const 문맥한도 = 4 * 1024 * 1024; // 기존 세션읽기는 raw.length(UTF-16)로 센다.
const 큰줄 = 300 * 1024;
const 머리한도 = 256 * 1024;
// 로컬 파일시스템의 시각 눈금(거친 볼륨의 2초 포함)이 닫힌 뒤 확인한 크기·mtime·ctime은 이후 덮어쓰기와 구분된다.
const 시각여유 = 5000;
const 해시 = (자료) => createHash('sha256').update(자료).digest('hex');
let 해석기판;
function 현재형식() {
  // 훅의 도구경로와 이 모듈이 기록의 뜻을 함께 정한다. 판이 바뀌면 이전 색인을 재사용하지 않는다.
  if (!해석기판) 해석기판 = 해시(Buffer.concat([fs.readFileSync(__filename), fs.readFileSync(path.join(__dirname, '..', '지금상태.js'))]));
  return 해석기판;
}

function 읽기(fd, 시작, 크기) {
  const buf = Buffer.allocUnsafe(크기);
  let n = 0;
  while (n < 크기) {
    const 수 = fs.readSync(fd, buf, n, 크기 - n, 시작 + n);
    if (!수) throw new Error('기록을 읽는 동안 파일이 줄었다');
    n += 수;
  }
  return buf;
}

// 한 훅이 캐시를 쓰는 중에도 다른 훅은 완성된 색인만 본다. 쓰기 실패는 다음 실행이 복구한다.
function 캐시읽기(파일) {
  try {
    const 글 = fs.readFileSync(파일, 'utf8');
    const 본문 = 글.slice(65);
    if (글[64] === '\n' && 해시(본문) === 글.slice(0, 64)) return JSON.parse(본문);
  } catch { /* 처음 또는 손상 */ }
  return null;
}

function 캐시쓰기(파일, 색인) {
  const 임시 = 파일 + '.' + randomUUID() + '.tmp';
  try {
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    const 본문 = JSON.stringify(색인);
    fs.writeFileSync(임시, 해시(본문) + '\n' + 본문, { mode: 0o600 });
    fs.renameSync(임시, 파일);
  } catch { /* 훅을 막지 않는다 */ }
  finally { try { fs.unlinkSync(임시); } catch { /* 이미 옮김 */ } }
}

// 덧붙인 JSONL은 이전 양 끝의 내용 지문을 확인하고 새 바이트부터 읽는다.
function 지문(fd, 크기) {
  const n = Math.min(256, 크기);
  return 해시(Buffer.concat([읽기(fd, 0, n), 읽기(fd, 크기 - n, n)]));
}

// 크기가 그대로면 덧붙임과 달리 중간 줄이 바뀌었을 수 있다. 훅이 쓰는 시작 시각 구간과 끝 24MB를 함께 확인한다.
function 입력지문(fd, 창, 끝) {
  const hash = createHash('sha256');
  if (창 > 0) hash.update(읽기(fd, 0, Math.min(창, 머리한도)));
  return hash.update(끝).digest('hex');
}

function 시각키(stat) { return [stat.mtimeNs, stat.ctimeNs].join('/'); }

// 행은 [파일 시작 바이트, 줄바꿈을 뺀 바이트 수, raw.length, 경계 여부, 주입 시각, 경로 기여].
// 도구의 명령, 주고받은 글, 편집할 내용은 저장하지 않는다.
function 한줄(buf, 시작, 도구경로) {
  if (buf[0] !== 123 || buf.length > 큰줄 * 4) return null;
  const raw = buf.toString('utf8');
  if (raw.length > 큰줄) return null;
  let o;
  try { o = JSON.parse(raw); } catch { return null; }
  const 행 = [시작, buf.length, raw.length];
  if (o.type === 'system' && o.subtype === 'compact_boundary') 행[3] = true;
  if (o.type === 'attachment' && o.attachment?.type === 'hook_additional_context' && raw.includes('〔지금 상태〕') && o.timestamp) 행[4] = o.timestamp;
  if (o.type === 'assistant' && !o.isSidechain && Array.isArray(o.message?.content)) {
    const 길들 = [];
    for (const b of o.message.content) {
      if (b?.type !== 'tool_use' || !b.input) continue;
      for (const 길 of 도구경로({ 이름: b.name, 입력: b.input, cwd: o.cwd || null })) 길들.push(길);
    }
    if (길들.length) 행[5] = 길들;
  }
  return 행;
}

function 기록준비(fd, 파일, stat, 이전, 도구경로) {
  const 형식 = 현재형식();
  const 크기 = Number(stat.size);
  const 키 = [path.resolve(파일), stat.dev, stat.ino, stat.birthtimeNs].join('|');
  const 창 = Math.max(0, 크기 - 기록한도);
  const 최근시각 = stat.mtimeNs > stat.ctimeNs ? stat.mtimeNs : stat.ctimeNs;
  const 시각확정 = Date.now() - Number(최근시각 / 1000000n) > 시각여유;
  let 재사용 = 이전?.형식 === 형식 && 이전.키 === 키 && 이전.크기 >= 창 && 이전.크기 <= 크기;
  let 전체창, 확인한지문;
  if (재사용 && 이전.크기 === 크기) {
    // 같은 파일시스템 시각 눈금 안에서 동일 길이로 덮어쓸 수 있어 크기와 두 시각만으로는 구별할 수 없다.
    if (이전.수정 === 시각키(stat)) {
      if (이전.시각확정 && 시각확정) return { 색인: 이전, 바뀜: false };
      if (이전.입력지문) {
        전체창 = 읽기(fd, 창, 크기 - 창);
        확인한지문 = 입력지문(fd, 창, 전체창);
        if (이전.입력지문 === 확인한지문)
          return { 색인: { ...이전, 시각확정 }, 바뀜: 이전.시각확정 !== 시각확정, 새부분: 전체창, 시작: 창 };
      }
    }
    재사용 = false;
  } else if (재사용) 재사용 = 이전.지문 === 지문(fd, 이전.크기);

  // 마지막 줄에 LF가 없었으면 그 줄만 다시 해석한다. 거대한 미완성 줄은 다음 LF까지 건너뛴다.
  const 미완 = 재사용 ? Math.max(창, 이전.다음) : 창;
  const 긴미완 = 재사용 && 이전.크기 - 미완 > 큰줄 * 4;
  const 시작 = 긴미완 ? 이전.크기 : 미완;
  const 행들 = 재사용 ? 이전.행들.filter(행 => 행[0] >= 창 && 행[0] < 미완) : [];
  const 새부분 = 전체창 || 읽기(fd, 시작, 크기 - 시작);
  let 다음 = 미완;
  let i = 0;
  while (i < 새부분.length) {
    const lf = 새부분.indexOf(10, i);
    const 끝 = lf === -1 ? 새부분.length : lf;
    if (!(긴미완 && i === 0)) {
      const 행 = 한줄(새부분.subarray(i, 끝), 시작 + i, 도구경로);
      if (행) 행들.push(행);
    }
    if (lf === -1) break;
    다음 = 시작 + lf + 1;
    i = lf + 1;
  }

  // 24MB의 새 첫 바이트가 원래의 잘못된 줄 중간 '{'일 수 있다. 이전 훅처럼 그 조각도 JSON으로 판정한다.
  if (재사용 && 창 > Math.max(0, 이전.크기 - 기록한도) && 창 < 시작 && 행들[0]?.[0] !== 창 && 읽기(fd, 창, 1)[0] === 123) {
    const 첫 = 읽기(fd, 창, Math.min(크기 - 창, 큰줄 * 4 + 1));
    const lf = 첫.indexOf(10);
    const 행 = 한줄(lf === -1 ? 첫 : 첫.subarray(0, lf), 창, 도구경로);
    if (행) 행들.unshift(행);
  }

  let 시작때 = 재사용 ? 이전.시작때 : null;
  if (!시작때 && (!재사용 || 이전.크기 < 머리한도)) {
    const n = Math.min(크기, 머리한도);
    const 머리 = 시작 === 0 ? 새부분.subarray(0, n) : 읽기(fd, 0, n);
    시작때 = /"timestamp":"([^"]+)"/.exec(머리.toString('utf8'))?.[1] || null;
  }
  const 색인 = { 형식, 키, 수정: 시각키(stat), 시각확정, 지문: 지문(fd, 크기), 크기, 다음, 시작때, 행들, 검색: 재사용 ? 이전.검색 : {} };
  // 덧붙인 회차에는 이전 24MB를 읽지 않는다. 다음에 크기가 그대로면 한 번 다시 해석해 이 지문도 만든다.
  if (!재사용 && !시각확정) 색인.입력지문 = 확인한지문 || 입력지문(fd, 창, 새부분);
  return { 색인, 바뀜: true, 새부분, 시작 };
}

function 문맥행들(행들, 문맥비움) {
  if (문맥비움) return [];
  let 첫 = 행들.length, 길이 = 0;
  while (첫 > 0 && 길이 < 문맥한도 && !행들[첫 - 1][3]) 길이 += 행들[--첫][2];
  return 행들.slice(첫);
}

function 찾기준비(fd, 준비, 문맥비움) {
  const { 색인, 새부분, 시작 } = 준비;
  const 문맥 = 문맥행들(색인.행들, 문맥비움);
  const 원문 = new Map();
  // 붙은 유효 줄을 한 번에 읽되 중간에 낀 base64 그림 등 큰 무효 줄은 읽지 않는다.
  function 채우기(대상) {
    const 모름 = 대상.filter(행 => !원문.has(행[0]));
    for (let i = 0; i < 모름.length;) {
      const 첫 = i++, 앞 = 모름[첫][0];
      let 끝 = 앞 + 모름[첫][1];
      while (i < 모름.length && 모름[i][0] - 끝 < 8192) {
        끝 = 모름[i][0] + 모름[i][1]; i++;
      }
      const 조각 = 새부분 && 시작 <= 앞 && 끝 <= 시작 + 새부분.length
        ? 새부분.subarray(앞 - 시작, 끝 - 시작) : 읽기(fd, 앞, 끝 - 앞);
      for (let k = 첫; k < i; k++) {
        const [p, n] = 모름[k];
        원문.set(p, 조각.toString('utf8', p - 앞, p - 앞 + n));
      }
    }
  }
  let 전체;
  function 전체글() {
    if (전체 === undefined) {
      채우기(문맥);
      전체 = 문맥.map(행 => 원문.get(행[0])).join('\n');
    }
    return 전체;
  }
  const 완료 = 문맥.filter(행 => 행[0] < 색인.다음);
  const 미완 = 문맥.length > 완료.length ? 문맥.at(-1) : null;
  const 첫자리 = 완료[0]?.[0], 끝자리 = 색인.다음;
  // 창의 첫 행은 원래 한 줄의 중간일 수 있어 창이 움직일 때 그 조각만 다시 검색한다.
  const 잘린첫 = 첫자리 > 0 && 첫자리 === 색인.크기 - 기록한도 ? 완료[0] : null;
  const 새검색 = new Map();
  const 덧붙인줄 = new Map();
  function 문맥포함(바늘) {
    if (!바늘) return true;
    if (바늘.includes('\n')) return 전체글().includes(바늘);
    if (미완) {
      채우기([미완]);
      if (원문.get(미완[0]).includes(바늘)) return true;
    }
    if (!완료.length) return false;
    const 키 = 해시(바늘);
    // [확인한 첫 줄, 확인한 끝(미완 줄 직전), 마지막으로 바늘이 있었던 줄].
    // 창이 오른쪽으로 옮겨도 마지막 일치가 남았는지 시작 위치 하나로 판정할 수 있다.
    const 전 = 새검색.get(키) || 색인.검색[키];
    const 유효 = 전 && 전[0] <= 첫자리 && 전[1] <= 끝자리;
    let 일치 = 유효 && 전[2] >= 첫자리 ? 전[2] : -1;
    const 이음 = 유효 ? 전[1] : 0;
    let 찾아볼줄 = 덧붙인줄.get(이음);
    if (!찾아볼줄) {
      찾아볼줄 = 이음 ? 완료.filter(행 => 행[0] >= 이음) : 완료;
      if (잘린첫 && 잘린첫[0] < 이음) 찾아볼줄 = [잘린첫, ...찾아볼줄];
      채우기(찾아볼줄);
      덧붙인줄.set(이음, 찾아볼줄);
    }
    for (let i = 찾아볼줄.length - 1; i >= 0; i--) {
      const p = 찾아볼줄[i][0];
      if (원문.get(p).includes(바늘)) { 일치 = Math.max(일치, p); break; }
    }
    if (!전 || 전[0] !== 첫자리 || 전[1] !== 끝자리 || 전[2] !== 일치) 새검색.set(키, [첫자리, 끝자리, 일치]);
    return 일치 >= 0;
  }
  return { 전체글, 문맥포함, 새검색 };
}

/** 닫기()까지 동일하게 열린 파일을 본다. 이번에 쓴 검색어는 해시와 마지막 일치 위치만 저장한다. */
function 기록색인읽기(파일, 캐시파일, { 문맥비움 = false, 도구경로 }) {
  let fd;
  try {
    fd = fs.openSync(파일, 'r');
    const stat = fs.fstatSync(fd, { bigint: true });
    const 준비 = 기록준비(fd, 파일, stat, 캐시읽기(캐시파일), 도구경로);
    const { 색인 } = 준비;
    const 찾기 = 찾기준비(fd, 준비, 문맥비움);
    const 도구들 = [];
    let 지난주입 = null;
    for (const 행 of 색인.행들) {
      if (행[4]) 지난주입 = 행[4];
      if (행[5]) 도구들.push({ 기록경로: 행[5] });
    }
    return {
      시작때: 색인.시작때, 기록크기: 색인.크기,
      세션: { 도구들, 지난주입, 문맥포함: 찾기.문맥포함, get 문맥글() { return 찾기.전체글(); } },
      닫기() {
        if (fd === undefined) return;
        try {
          if (!준비.바뀜 && !찾기.새검색.size) return;
          if (시각키(fs.fstatSync(fd, { bigint: true })) !== 색인.수정) return;
          if (찾기.새검색.size) {
            const 검색 = new Map(Object.entries(색인.검색));
            for (const [키, 값] of 찾기.새검색) { 검색.delete(키); 검색.set(키, 값); }
            색인.검색 = Object.fromEntries([...검색].slice(-4096));
          }
          캐시쓰기(캐시파일, 색인);
        } finally { fs.closeSync(fd); fd = undefined; }
      },
    };
  } catch (e) {
    if (fd !== undefined) fs.closeSync(fd);
    if (!['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'EISDIR'].includes(e.code)) throw e;
    return { 시작때: null, 기록크기: null, 세션: { 도구들: [], 지난주입: null, 문맥글: '', 문맥포함: 바늘 => ''.includes(바늘) }, 닫기() {} };
  }
}

module.exports = { 기록색인읽기 };
