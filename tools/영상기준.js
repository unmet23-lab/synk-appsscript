'use strict';

// 새 편과 이어받은 편이 한 번의 읽기로 같은 원칙, 지적, 승인 사례를 확인한다.
// 기준판은 작업본 전체 커밋 대신 실제로 읽은 원문 내용으로 만든다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const { 원문작업본 } = require('./lib/공용작업본.js');
const 장부 = require('./흠장부.js');
const 현장주입 = require('./현장주입.js');
const 슬롭색인 = require('./슬롭색인짓기.js');

const 양식 = 'docs/마케팅/제작양식/';
const 출처 = {
  스킬: '.claude/skills/synk-video/SKILL.md',
  제작규칙: 양식 + 'AI광고영상_제작규칙.md',
  제작절차: 'docs/마케팅/기획장부/제작절차.md',
  점검표: 양식 + '광고영상_슬롭점검표.md',
  만족사례: 양식 + '만족사례_장부.md',
  흠갈래: 양식 + '흠갈래.json',
  모음: 양식 + '슬롭점검_모음.json',
  LAB교훈: 양식 + 'LAB_교훈.json',
};
// PULSE 실사 자동 학습(12-07 — tools/실사학습환류.js 수집이 만든다). 원문(출처 · 원문읽기)이 아니다 — 원문으로 읽으면 공용 · 원격이 함께 고친
// 참고 파일 하나 때문에 기준 읽기와 첫컷검사.py까지 멈추고 「원격원문」에 섞였다(12-07 교차 검수 GB2 · B1). 공용 작업본의 파일만 따로 가볍게 읽어
// [PULSE 실사 자동 학습] 참고 블록으로만 보인다(렌즈자리 · 기법자리 · 주전자리처럼 기준판 지문에 넣지 않는다). 없거나 깨져도 예외 없이 넘어간다.
// 실사 편(준비.json 형식 · 포맷 오팔린실사 또는 실사 true · 폴더 이름 PULSE_ · 오팔린 · 컷표.json이 있는 광고 · 공모전 · 실사 편)에만 넣고, 펠트 LAB 이야기 ·
// 그래픽 편에는 넣지 않는다. 머리에 갱신시각을 보이고 7일 넘게 묵었으면 「낡음 — 수집 다시」를 단다. 학습 파일이 없거나 깨진 것만 조용히 넘기고,
// tools/실사학습환류.js를 못 불러오면 표준 오류에 한 줄 알린다(12-07 2차 교차 검수 CC1 · CC2 · CC3 · GC13).
const 실사학습자리 = 양식 + 'PULSE_실사학습.json';
const 실사학습낡음일 = 7;
const 방식 = ['LAB', '그래픽', '컷표영상'];
// 컨셉 팩(2026-11-24 유호님 「코믹으로 시작」) — 컷표 맨 위 「컨셉」에 이름을 적은 편만 그 컨셉의 팩을 함께 읽는다.
// 설계: docs/마케팅/제작양식/영상양식/컨셉팩_설계_20261124.md. 「컨셉」이 없는 편은 출력과 기준판이 전과 같다.
const 팩자리 = 양식 + '영상양식/컨셉팩/';
const 팩이름꼴 = /^[\p{L}\p{N}]{1,20}$/u;
// 렌즈 계획(11-25 유호님 「카메라감독한테 몇미리(렌즈mm) 이것도 설정하는게 있어야」) — 팩이 있는 편은 「컨셉마다 출발 묶음」 표의 그 컨셉 줄을 함께 보인다.
//   출발값이라 기준판에는 넣지 않는다(바뀌어도 첫 컷 확인을 다시 받지 않는다). 표나 줄이 없으면 보이지 않고 넘어간다.
const 렌즈자리 = 양식 + '영상양식/렌즈_계획.md';
// 카메라 기법(11-25 유호님 「불릿샷이나 이런거 카메라 앵글 효과가 이것보다 훨씬 많을텐데 너무 없는데?」) — 팩이 있는 편은 기법 사전의 그 컨셉 줄
//   (자주 · 한 방 · 피함)을 함께 보인다. 렌즈 계획처럼 기준판에는 넣지 않는다. 사전을 못 읽거나 그 컨셉 줄이 없으면 보이지 않고 넘어간다.
const 기법자리 = 양식 + '영상양식/카메라기법.json';
// 글자 · CG(11-25 유호님 「각 컨셉마다 자막이나 CG나 모션그래픽을 어떻게 넣을지 … 특히 자막이 가장 문제야」) — 팩이 있는 편은 글자 · CG 사전의
//   그 컨셉 줄(자주 · 한 방 · 피함 · 요령 · 말자막 꼴)을 함께 보인다. 기법 사전처럼 기준판에는 넣지 않는다. 못 읽으면 보이지 않고 넘어간다.
const 글자자리 = 양식 + '영상양식/글자CG.json';
// 색감 기본(11-29 유호님 「말그대로 기본이고 기본에서 추가로 여러 색감을 적용할수있게 준비해두자 … 컨셉에따라 스토리에따라 골라쓰면 되니까」) —
//   팩이 있는 편은 색감 이름 표 「컨셉」의 그 컨셉 줄(기본 하나 · 스토리에 따라 고를 것)을 보인다. 글자 · CG처럼 기준판에는 넣지 않는다. 못 읽으면 넘어간다.
const 색감자리 = 양식 + '영상양식/색감이름.json';
// 3사 주전 배치(12-01 유호님 확정) — 컨셉 · 일일 갈래마다 클로드 · 제미나이 · GPT의 전반전 · 후반전 주전과 타사 교차 검수를 보인다. 기준판 지문에는 넣지 않는다.
const 주전자리 = 양식 + '영상양식/컨셉주전.json';
const 감독칸 = ['미술감독', '작가', '캐스팅디렉터', '촬영감독', '음향감독', '편집감독'];
const 정규화 = 글 => 글.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const 지문 = 글 => crypto.createHash('sha256').update(글).digest('hex');

function git(뿌리, 인자, 옵션 = {}) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', ...인자], {
    cwd: 뿌리, encoding: 'utf8', windowsHide: true, timeout: 옵션.제한 || 60000, maxBuffer: 8 << 20,
    input: 옵션.입력, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
  });
  if (r.error || r.status !== 0) throw Error(`Git ${인자[0]} 확인 실패. ${r.error?.message || r.stderr.trim()}`);
  return r.stdout;
}

function 원문읽기(작업본, 더할 = {}) {
  const 뿌리 = 원문작업본(작업본);
  // origin을 따라가기 전인 공용본에서도 이미 받아 놓은 최신 기준을 쓴다.
  // 같은 원문을 양쪽에서 고쳤으면 어느 쪽의 지적도 조용히 잃지 않는다.
  // 「더할」은 있을 때만 읽는 원문(컨셉 팩)이다. 공용본과 받은 원격 어디에도 없으면 읽지 않고 넘어간다.
  const 모두 = { ...출처, ...더할 };
  const ref = 'refs/remotes/origin/master';
  const [공용커밋, 원격커밋 = ''] = git(뿌리, ['rev-parse', '--revs-only', 'HEAD', ref]).trim().split(/\r?\n/);
  if (!/^[0-9a-f]{40,64}$/.test(공용커밋)) throw Error('공용 작업본의 HEAD 커밋을 확인할 수 없습니다.');
  const 기준점 = 원격커밋 && 원격커밋 !== 공용커밋 ? git(뿌리, ['merge-base', 공용커밋, 원격커밋]).trim() : '';
  const 받은변경 = 기준점 && 기준점 !== 원격커밋
    ? new Set(git(뿌리, ['diff', '--name-only', '-z', 기준점, 원격커밋, '--', ...Object.values(모두)]).split('\0'))
    : new Set();
  const 내용 = {}, 원격원문 = [];
  for (const [이름, 상대] of Object.entries(모두)) {
    const 파일 = path.join(뿌리, 상대);
    const 골라읽음 = 이름 in 더할;
    const 있음 = fs.existsSync(파일);
    if (골라읽음 && !있음 && !받은변경.has(상대)) continue;
    let 글 = 골라읽음 && !있음 ? '' : 정규화(fs.readFileSync(파일, 'utf8'));
    if (받은변경.has(상대)) {
      let 새글 = null;
      try { 새글 = 정규화(git(뿌리, ['show', 원격커밋 + ':' + 상대])); } catch (e) { if (!골라읽음) throw e; }
      let 옛글 = '';
      try { 옛글 = 정규화(git(뿌리, ['show', 기준점 + ':' + 상대])); } catch (e) { if (!골라읽음) throw e; }
      if (새글 === null) {
        // 원격에서 지운 팩: 공용본에서도 그대로면 없는 것으로 본다.
        if (글 === 옛글) continue;
        throw Error(`${파일}의 공용 수정과 받은 원격 기준을 함께 확인하고 다시 실행하세요.`);
      }
      if (글 !== 새글 && 글 !== 옛글) {
        throw Error(`${파일}의 공용 수정과 받은 원격 기준을 함께 확인하고 다시 실행하세요.`);
      }
      글 = 새글;
      원격원문.push(이름);
    }
    if (!글.trim()) throw Error(`${파일}이 비어 있습니다.`);
    내용[이름] = 글;
  }
  return { 뿌리, 공용커밋, 원격커밋, 원격원문, 내용 };
}

// 부분 사본(CI의 blob:none)에서 blame은 점검표의 옛 판을 하나씩 따로 받아 온다. 판이 157개라 GitHub이 느린 때는 아래 180초를 넘겨
// 12-19 아침 안전 시험이 잇달아 깨졌다. 빠진 판을 먼저 한 번에 받는다. 온전한 사본이면 아무것도 하지 않고, 못 받으면 전처럼 blame이 받는다.
function 옛판받기(뿌리, 커밋, 상대) {
  try {
    if (git(뿌리, ['config', '--type=bool', '--default', 'false', '--get', 'remote.origin.promisor']).trim() !== 'true') return;
    const 빠진판 = git(뿌리, ['rev-list', '--objects', '--missing=print', 커밋, '--', 상대], { 제한: 20000 })
      .split('\n').filter(줄 => 줄.startsWith('?')).map(줄 => 줄.slice(1));
    if (빠진판.length < 2) return;
    git(뿌리, ['-c', 'fetch.negotiationAlgorithm=noop', 'fetch', 'origin', '--no-tags', '--no-write-fetch-head',
      '--recurse-submodules=no', '--filter=blob:none', '--stdin'], { 입력: 빠진판.join('\n') + '\n', 제한: 40000 });
  } catch { /* 아래 blame이 하나씩 받는다 */ }
}

function 변경순서({ 뿌리, 공용커밋, 원격커밋, 원격원문, 내용 }) {
  const 원격 = 원격원문.includes('점검표');
  옛판받기(뿌리, 원격 ? 원격커밋 : 공용커밋, 출처.점검표);
  // 점검표 blame은 큰 저장소에서 다른 일과 겹치면 60초를 넘겼다(11-24 두 번). 부르는 도구들의 제한(240초) 안에서 넉넉히 기다린다.
  const 글 = git(뿌리, ['blame', '--incremental', ...(원격 ? [원격커밋] : ['--contents', '-']), '--', 출처.점검표],
    { ...(원격 ? {} : { 입력: 내용.점검표 }), 제한: 180000 });
  const 시각 = new Map(), 변경 = new Map();
  let 조각;
  for (const 줄 of 글.split('\n')) {
    const m = /^([0-9a-f]{40,64}) \d+ (\d+) (\d+)$/.exec(줄);
    if (m) { 조각 = { 커밋: m[1], 첫줄: Number(m[2]), 수: Number(m[3]) }; continue; }
    if (줄.startsWith('committer-time ') && 조각) 시각.set(조각.커밋, Number(줄.slice(15)));
    if (줄.startsWith('filename ') && 조각) {
      const 순서 = /^0+$/.test(조각.커밋) ? Infinity : 시각.get(조각.커밋);
      if (순서 === undefined) throw Error('점검표 변경 이력에서 커밋 시각을 읽을 수 없습니다.');
      for (let i = 조각.첫줄; i < 조각.첫줄 + 조각.수; i++) 변경.set(i, 순서);
    }
  }
  return 변경;
}

// 말씀 칸의 날짜(MM-DD · YYYY-MM-DD) 가운데 가장 늦은 날(초). 흠장부 말씀다시세기와 같은 꼴로 읽는다.
// 해가 없는 날은 그 줄을 마지막으로 고친 해로 읽고, 고친 때보다 이틀 넘게 뒤면 한 해 앞으로 본다(12월 지적을 1월에 고친 줄).
const 말씀날 = /(?<![\d:.~/-])(?:(20\d\d)-)?(\d{1,2})-(\d{1,2})(?![\d:])/g;
function 마지막말씀날(말씀, 고친시각) {
  const 기준 = Number.isFinite(고친시각) ? 고친시각 : Date.now() / 1000;
  const 기준해 = new Date(기준 * 1000).getUTCFullYear();
  let 늦은 = null;
  for (const m of String(말씀).matchAll(말씀날)) {
    const 월 = Number(m[2]), 일 = Number(m[3]);
    if (월 < 1 || 월 > 12 || 일 < 1 || 일 > 31) continue;
    let 날 = Date.UTC(m[1] ? Number(m[1]) : 기준해, 월 - 1, 일) / 1000;
    if (!m[1] && 날 > 기준 + 2 * 86400) 날 = Date.UTC(기준해 - 1, 월 - 1, 일) / 1000;
    if (늦은 === null || 날 > 늦은) 늦은 = 날;
  }
  return 늦은;
}

function 지적읽기(글, 변경) {
  const 표 = [];
  for (const [i, 행] of 글.split('\n').entries()) {
    if (!/^\|\s*\d+\s*\|/.test(행)) continue;
    const 칸 = 행.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(x => x.trim());
    if (칸.length !== 5 || 칸.some(x => !x)) throw Error(`점검표 ${i + 1}행의 다섯 칸을 확인하세요.`);
    const [n, 이름, 말씀, 확인, 고침] = 칸;
    if (!변경.has(i + 1)) throw Error(`점검표 ${i + 1}행의 버전을 확인할 수 없습니다.`);
    표.push({ 번호: Number(n), 이름, 말씀, 확인, 고침, 줄: i + 1, 지문: 지문(행) });
  }
  if (!표.length) throw Error('슬롭 점검표에서 지적을 읽을 수 없습니다.');
  // 「최근」은 말씀 칸의 가장 늦은 날이다. 표를 한꺼번에 다시 쓴 커밋이 모든 줄을 최근으로 만들지 않게 한다(11-23 점검표 압축).
  // 날짜가 없는 줄만 그 줄을 마지막으로 고친 때(git blame)로 센다.
  const 순서 = new Map(표.map(x => [x.줄, 마지막말씀날(x.말씀, 변경.get(x.줄)) ?? 변경.get(x.줄)]));
  표.sort((a, b) => (순서.get(b.줄) - 순서.get(a.줄)) || (변경.get(b.줄) - 변경.get(a.줄)) || b.번호 - a.번호);
  // 같은 날 한꺼번에 받은 새 지적도 모두 나오게 한다. 이전 판은 비교용 지문과 함께 JSON에 남긴다.
  const 최근값 = 순서.get(표[0].줄);
  const 최근지적 = 표.filter((x, i) => i < 3 || 순서.get(x.줄) === 최근값);
  return { 최근지적, 점검표: 표 };
}

// 편 폴더나 컷표 파일에서 그 편의 표(컷표.json, 없으면 옛 컷순서.json)를 읽는다. 표가 없으면 null이다.
function 편표읽기(입력) {
  if (!입력 || 방식.includes(입력)) return null;
  const p = path.resolve(입력);
  const 파일 = fs.existsSync(p) && fs.statSync(p).isFile();
  const 폴더 = 파일 ? path.dirname(p) : p;
  const 후보 = 파일 ? [p] : [path.join(폴더, '컷표.json'), path.join(폴더, '컷순서.json')];
  const 표 = 후보.find(x => path.extname(x).toLowerCase() === '.json' && fs.existsSync(x));
  return 표 ? JSON.parse(정규화(fs.readFileSync(표, 'utf8'))) : null;
}

const 컨셉이름 = 표 => (표 && typeof 표.컨셉 === 'string' ? 표.컨셉.trim() : '');

// 컨셉 팩을 읽는다. 「컨셉」이 없으면 null이다. 팩 파일이 없거나 이름 꼴이 아니면 「없음」으로 두고 공통 기준만 쓴다(멈추지 않는다).
function 팩읽기(컨셉, 자료, 점검표) {
  if (!컨셉) return null;
  if (!팩이름꼴.test(컨셉)) return { 컨셉, 없음: true, 까닭: '팩 이름은 빈칸 없는 글자와 숫자 스무 자 안쪽이다' };
  const 상대 = 팩자리 + 컨셉 + '.json';
  if (자료.내용.컨셉팩 === undefined) return { 컨셉, 상대, 없음: true };
  let 팩;
  try { 팩 = JSON.parse(자료.내용.컨셉팩); } catch (e) { throw Error(`컨셉 팩 ${상대}을 읽을 수 없습니다. ${e.message}`); }
  if (팩?.컨셉 !== 컨셉) throw Error(`컨셉 팩 ${상대}의 「컨셉」이 파일 이름과 다릅니다.`);
  const 줄 = [];
  for (const 칸 of 감독칸) {
    const 값 = 팩[칸] ?? [];
    if (!Array.isArray(값)) throw Error(`컨셉 팩 ${상대}의 「${칸}」은 줄 목록이어야 합니다.`);
    for (const x of 값) {
      if (typeof x?.번 !== 'string' || typeof x.기준 !== 'string' || !x.기준.trim()) {
        throw Error(`컨셉 팩 ${상대}의 「${칸}」 줄마다 「번」과 「기준」이 있어야 합니다.`);
      }
      줄.push({ 칸, 번: x.번, 기준: x.기준, 근거: String(x.근거 || ''), ...(x.공통과다름 != null ? { 공통과다름: Number(x.공통과다름) } : {}) });
    }
  }
  const 먼저볼 = 팩.컨셉감독?.먼저볼공통줄?.줄 ?? [];
  if (!Array.isArray(먼저볼)) throw Error(`컨셉 팩 ${상대}의 먼저볼공통줄.줄은 번호 목록이어야 합니다.`);
  const 번호들 = new Set(점검표.map(x => x.번호));
  for (const n of [...먼저볼, ...줄.filter(x => '공통과다름' in x).map(x => x.공통과다름)]) {
    if (!번호들.has(n)) throw Error(`컨셉 팩 ${상대}이 점검표에 없는 번호 ${n}을 가리킵니다.`);
  }
  // 기승전결 모양(11-24) — 띠마다 한 문장. 「검사」가 있으면 컷 연속성 검사 T24가 감정흐름으로 본다.
  const 판 = 팩.기승전결;
  let 모양 = null;
  if (판 != null) {
    if (typeof 판 !== 'object' || typeof 판.모양 !== 'object' || ![...'기승전결'].every(k => typeof 판.모양?.[k] === 'string' && 판.모양[k].trim())) {
      throw Error(`컨셉 팩 ${상대}의 기승전결.모양은 기 · 승 · 전 · 결마다 한 문장이어야 합니다.`);
    }
    모양 = { ...Object.fromEntries([...'기승전결'].map(k => [k, 판.모양[k].trim()])), 검사: !!판.검사 };
  }
  // 앵글 견줄 값(11-24) — 본보기 둘의 컷을 컷표 앵글 낱말로 매긴 비율(%). 「만족」은 유호님이 만족하신 우리 편을 같은 낱말로 잰 비율이다.
  //   20컷 넘게 잰 쪽을 컷 연속성 검사 T29가 견주고, 둘 다 넘으면 만족 쪽이다.
  const 앵글판 = 팩.앵글;
  let 앵글 = null;
  if (앵글판 != null) {
    const 비율 = ['가까이', '눈높이밖', '정면밖', '뻔한앵글'];
    const 수 = n => Number.isFinite(n) && n >= 0 && n <= 100;
    const 꼴 = x => x && typeof x === 'object' && Number.isInteger(x.잰컷) && x.잰컷 >= 1 && 비율.every(k => 수(x[k]));
    if (!꼴(앵글판) || (앵글판.만족 != null && !꼴(앵글판.만족))) {
      throw Error(`컨셉 팩 ${상대}의 앵글(과 앵글.만족)은 잰컷(수)과 가까이 · 눈높이밖 · 정면밖 · 뻔한앵글(0~100)이 있어야 합니다.`);
    }
    const 뽑기 = x => ({ 잰컷: x.잰컷, ...Object.fromEntries(비율.map(k => [k, x[k]])) });
    앵글 = { ...뽑기(앵글판), ...(앵글판.만족 ? { 만족: 뽑기(앵글판.만족) } : {}) };
  }
  return { 컨셉, 상대, 지문: 지문(자료.내용.컨셉팩), 이기나: String(팩.컨셉감독?.무엇으로이기나 || ''), 줄, 먼저볼, ...(모양 ? { 모양 } : {}), ...(앵글 ? { 앵글 } : {}) };
}

// 팩이 공통 줄과 다르게 정한 번호는 확인 · 고침을 팩 줄로 바꾸고, 팩이 먼저 볼 공통 줄은 최근 지적에 더한다.
// 첫 컷 검사가 이 두 목록으로 다른 눈에게 묻는다. 팩대로 만든 판을 점검표 원문으로 「다시」라고 하지 않게 한다.
function 팩적용(지적, 팩) {
  if (!팩 || 팩.없음) return 지적;
  const 덮음 = new Map(팩.줄.filter(x => '공통과다름' in x).map(x => [x.공통과다름, x]));
  const 바꿈 = x => {
    const p = 덮음.get(x.번호);
    return p ? { ...x, 확인: `이 편은 컨셉 「${팩.컨셉}」이라 점검표 원문 대신 팩 줄을 기준으로 본다(${p.번}). ${p.기준}`,
      고침: `팩 줄을 따른다(${p.번}). ${p.기준}`, 팩줄: p.번 } : x;
  };
  const 점검표 = 지적.점검표.map(바꿈);
  const 최근지적 = 지적.최근지적.map(바꿈);
  const 있는 = new Set(최근지적.map(x => x.번호));
  for (const n of 팩.먼저볼) {
    const x = 점검표.find(r => r.번호 === n);
    if (x && !있는.has(n)) { 최근지적.push({ ...x, 먼저볼: 팩.컨셉 }); 있는.add(n); }
  }
  return { 최근지적, 점검표 };
}

function 사례읽기(글, 편표) {
  const 목차 = /^## 분야별 찾기[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(글)?.[1];
  const 분야 = (목차 || '').split('\n').filter(x => /^\|/.test(x) && !/^\|\s*(분야\s*\||-)/.test(x));
  if (!분야.length) throw Error('만족 사례 장부의 분야별 찾기를 읽을 수 없습니다.');
  const 지정 = String(편표?.가까운사례 || '');
  const 선택 = [];
  for (const id of new Set(지정.match(/\bS\d+\b/g) || [])) {
    const m = new RegExp('^### (' + id + '\\b[^\\n]*)\\n([\\s\\S]*?)(?=^###? |(?![\\s\\S]))', 'm').exec(글);
    if (!m) throw Error(`컷표에 적은 ${id}를 만족 사례 장부에서 찾지 못했습니다.`);
    선택.push({ id, 제목: m[1], 지문: 지문(m[0].trim()), 적용: m[2].split('\n').filter(x => /^- \*\*(좋았던 범위|방법)[:：]?\*\*/.test(x)) });
  }
  // 「사례에서 나온 공통 원칙」 번호 줄(12-08) — 기획 · 콘티 슬라이스가 굵은 제목만 보인다. 절이 없는 장부(최소 시험 원문)는 빈 목록이다.
  //   적용판(기준판 지문)에는 넣지 않는다 — 승인 사례 지문은 컷표가 고른 사례만 센다.
  const 원칙절 = /^## 사례에서 나온 공통 원칙[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(글)?.[1] || '';
  const 공통원칙 = 원칙절.split('\n').filter(x => /^\d+\.\s+/.test(x));
  return { 지정, 선택, 분야, 공통원칙 };
}

function 기준읽기(입력 = '', { 작업본 = path.resolve(__dirname, '..'), 편이력 = true, 종류 = '' } = {}) {
  if (종류 && (!방식.includes(종류) || !입력 || 방식.includes(입력))) throw Error('--종류는 편 폴더나 컷표 파일과 함께 LAB, 그래픽, 컷표영상 중 하나로 지정하세요.');
  const 편표 = 편표읽기(입력);
  const 컨셉 = 컨셉이름(편표);
  const 자료 = 원문읽기(작업본, {
    컨셉주전: 주전자리,
    ...(컨셉 && 팩이름꼴.test(컨셉) ? { 컨셉팩: 팩자리 + 컨셉 + '.json', 렌즈계획: 렌즈자리, 카메라기법: 기법자리, 글자CG: 글자자리, 색감이름: 색감자리 } : {}),
  });
  const 규칙 = { 흠갈래: JSON.parse(자료.내용.흠갈래), 모음: JSON.parse(자료.내용.모음),
    점검표: 자료.내용.점검표, LAB교훈: 자료.내용.LAB교훈 };
  if (!Array.isArray(규칙.흠갈래.줄) || !Array.isArray(규칙.모음.지적)) throw Error('흠갈래나 슬롭점검 모음의 규칙 목록을 읽을 수 없습니다.');
  const 한장 = /^## 열두 원칙[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(자료.내용.스킬)?.[1];
  if (!한장?.trim()) throw Error('synk-video 스킬의 열두 원칙을 읽을 수 없습니다.');
  const 기본원칙 = 한장.split('\n').filter(x => /^\d+\. /.test(x));
  if (!기본원칙.length) throw Error('synk-video 스킬에 제작 원칙이 없습니다.');
  const 원지적 = 지적읽기(자료.내용.점검표, 변경순서(자료));
  const 팩 = 팩읽기(컨셉, 자료, 원지적.점검표);
  const 렌즈 = 팩 && !팩.없음 ? 렌즈줄(자료.내용.렌즈계획, 컨셉) : null;
  if (렌즈) 팩.렌즈 = 렌즈;
  const 기법 = 팩 && !팩.없음 ? 기법줄(자료.내용.카메라기법, 컨셉) : null;
  if (기법) 팩.기법 = 기법;
  const 글자 = 팩 && !팩.없음 ? 글자줄(자료.내용.글자CG, 컨셉) : null;
  if (글자) 팩.글자 = 글자;
  const 색감 = 팩 && !팩.없음 ? 색감줄(자료.내용.색감이름, 컨셉) : null;
  if (색감) 팩.색감 = 색감;
  const 컨셉주전 = 팩 && !팩.없음 ? 컨셉주전줄(자료.내용.컨셉주전, 컨셉) : null;
  if (컨셉주전) 팩.주전 = 컨셉주전;
  const 지적 = 팩적용(원지적, 팩);
  const 만족사례 = 사례읽기(자료.내용.만족사례, 편표);
  let 이력 = null;
  if (편이력 && 입력) {
    const 폴더 = process.env.SYNK_FLAW_LEDGER_DIR || path.join(자료.뿌리, 'docs', '마케팅');
    fs.accessSync(폴더, fs.constants.R_OK);
    if (!fs.statSync(폴더).isDirectory()) throw Error(`편 이력을 읽을 폴더가 아닙니다. ${폴더}`);
    이력 = 장부.시작(종류 || 입력, { 폴더, 기준뿌리: 자료.뿌리, 원문: 규칙, 범위밖허용: true });
    if (이력.까닭 && 이력.까닭 !== 'SYNK_FLAW_LEDGER=off') throw Error(이력.까닭);
    if (이력.길 === 'LAB' && (!이력.LAB교훈 || 이력.LAB교훈.표없음)) throw Error('LAB 교훈 원문을 읽을 수 없습니다.');
  }
  const 길 = 종류 || 이력?.길 || (방식.includes(입력) ? 입력 : 입력 ? 장부.시작길(입력, []).길 : '') || '';
  const 일일주전 = 길 ? 일일주전줄(자료.내용.컨셉주전, 길) : null;
  const 원문 = Object.entries(출처).filter(([이름]) => 이름 !== 'LAB교훈' || 길 === 'LAB')
    .map(([이름, 상대]) => ({ 이름, 경로: path.join(자료.뿌리, 상대), 지문: 지문(자료.내용[이름]),
      ...(자료.원격원문.includes(이름) ? { Git원문: 자료.원격커밋 + ':' + 상대 } : {}) }));
  // 팩이 있는 편만 원문과 기준판에 팩이 든다. 팩이 바뀌면 그 컨셉 편의 첫 컷 확인을 다시 받는다.
  if (팩 && !팩.없음) {
    원문.push({ 이름: '컨셉팩', 경로: path.join(자료.뿌리, 팩.상대), 지문: 팩.지문,
      ...(자료.원격원문.includes('컨셉팩') ? { Git원문: 자료.원격커밋 + ':' + 팩.상대 } : {}) });
  }
  if (렌즈) {
    원문.push({ 이름: '렌즈계획', 경로: path.join(자료.뿌리, 렌즈자리), 지문: 지문(자료.내용.렌즈계획),
      ...(자료.원격원문.includes('렌즈계획') ? { Git원문: 자료.원격커밋 + ':' + 렌즈자리 } : {}) });
  }
  if (기법) {
    원문.push({ 이름: '카메라기법', 경로: path.join(자료.뿌리, 기법자리), 지문: 지문(자료.내용.카메라기법),
      ...(자료.원격원문.includes('카메라기법') ? { Git원문: 자료.원격커밋 + ':' + 기법자리 } : {}) });
  }
  if (글자) {
    원문.push({ 이름: '글자CG', 경로: path.join(자료.뿌리, 글자자리), 지문: 지문(자료.내용.글자CG),
      ...(자료.원격원문.includes('글자CG') ? { Git원문: 자료.원격커밋 + ':' + 글자자리 } : {}) });
  }
  if (색감) {
    원문.push({ 이름: '색감이름', 경로: path.join(자료.뿌리, 색감자리), 지문: 지문(자료.내용.색감이름),
      ...(자료.원격원문.includes('색감이름') ? { Git원문: 자료.원격커밋 + ':' + 색감자리 } : {}) });
  }
  if (컨셉주전 || 일일주전) {
    원문.push({ 이름: '컨셉주전', 경로: path.join(자료.뿌리, 주전자리), 지문: 지문(자료.내용.컨셉주전),
      ...(자료.원격원문.includes('컨셉주전') ? { Git원문: 자료.원격커밋 + ':' + 주전자리 } : {}) });
  }
  const 길에맞는 = 항목 => !길 || !Array.isArray(항목.길) || 항목.길.includes(길);
  const 검사자리 = 항목 => Object.fromEntries(['올린검사', '올린곳'].map(k => [k, (항목[k] || []).filter(길에맞는)]));
  const 경로기준 = {
    점검표: 규칙.흠갈래.줄.map(x => ({ 번호: x.번호, ...검사자리(x) })),
    항목: Object.fromEntries(Object.entries(규칙.흠갈래.항목 || {}).map(([k, v]) => [k, 검사자리(v)])),
  };
  // 다른 편의 새 승인과 LAB 이력의 통계 변동으로 기존 컷의 판정을 무효로 만들지 않는다.
  const 적용판 = 원문.filter(x => !['만족사례', 'LAB교훈', '흠갈래', '렌즈계획', '카메라기법', '글자CG', '색감이름', '컨셉주전'].includes(x.이름)).map(x => [x.이름, x.지문]);
  if (길 === 'LAB') {
    const 교훈 = JSON.parse(규칙.LAB교훈).교훈;
    if (!Array.isArray(교훈)) throw Error('LAB 교훈 목록을 읽을 수 없습니다.');
    경로기준.LAB교훈 = 교훈.map(({id, 단계, 할것, 올린곳, 자리}) => ({id, 단계, 할것, 올린곳, 자리}));
  }
  적용판.push(['길', 길], ['검사와 기본값', 경로기준], ['승인 사례', 만족사례.지정, 만족사례.선택.map(x => x.지문)]);
  // PULSE 실사 자동 학습 — 실사 편에만 참고 블록(기준판 · 원문 목록 밖). 못 읽거나 비면 넣지 않는다
  const 실사학습 = 실사편인가(입력) ? 실사학습참고읽기(자료.뿌리) : null;
  // 유호님 취향(docs/오리진/취향.md) — 실사 학습처럼 기준판 · 원문 목록 밖 참고다. 단계 슬라이스(기획 · 콘티 · 편집)만 보인다. 못 읽으면 넣지 않는다
  const 취향 = 취향참고읽기(자료.뿌리, { 컨셉, 입력 });
  const 결과 = { 기준판: 지문(JSON.stringify(적용판)), 피드백판: 지문(자료.내용.점검표), 길,
    공용작업본: 자료.뿌리, 공용커밋: 자료.공용커밋, 원격커밋: 자료.원격커밋, 원격원문: 자료.원격원문,
    원문, 기본원칙, ...지적, 만족사례, 경로기준, 이력, ...(팩 ? { 팩 } : {}), ...(일일주전 ? { 일일주전 } : {}), ...(실사학습 ? { 실사학습 } : {}),
    ...(취향 ? { 취향 } : {}) };
  // 실제로 읽은 흠갈래 원문(받은 원격이 최신이면 origin/master의 글) — 색인고르기가 색인을 그 자리에서 다시 지을 때 디스크의 옛 파일 대신 쓴다
  //   (12-07 GPT 교차 검수 GF1). 열거되지 않는 칸이라 --json 출력과 기준판 지문은 전과 같다.
  Object.defineProperty(결과, '흠갈래글', { value: 자료.내용.흠갈래, enumerable: false });
  return 결과;
}

// 실사 편인가 — 준비.json 형식 · 포맷 오팔린실사 또는 실사 true, 폴더 이름 PULSE_ · 오팔린 · OPALIN, 컷표.json(광고 · 공모전 · 실사 컷표 편)
// 12-07 v2 확인 검수 GD12 · CD4 — 편 폴더의 준비.json과 게시/준비.json을 둘 다 읽고(tools/실사학습환류.js 실사편인가 · 비공개편인가처럼 적힌 칸을 그대로),
// 어느 하나라도 「실사」 false이거나 실사가 아닌 형식(이야기 · 그래픽 · 손글씨이름 — 형식 · 포맷 · 돌림.형식)이나 코믹 컨셉(준비.json · 컷표.json 「컨셉」)을
// 적었으면 컷표.json이 있거나 폴더 이름이 실사처럼 보여도 실사 편이 아니다. 적힌 부정이 이름 · 컷표 추정보다 먼저다.
const 비실사형식 = new Set(['이야기', '그래픽', '손글씨이름']);
const 코믹컨셉꼴 = /코믹|만화|comic/i;
function 실사편인가(입력) {
  if (!입력 || 방식.includes(입력)) return false;
  let 폴더 = path.resolve(입력);
  try { if (fs.statSync(폴더).isFile()) 폴더 = path.dirname(폴더); } catch { return false; }
  const json = f => { try { const v = JSON.parse(정규화(fs.readFileSync(f, 'utf8'))); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };
  const 준비들 = [path.join(폴더, '게시', '준비.json'), path.join(폴더, '준비.json')].map(json).filter(Boolean);
  const 컷표 = json(path.join(폴더, '컷표.json'));
  const 형식들 = 준비 => [준비.형식, 준비.포맷, 준비.돌림?.형식].map(x => String(x ?? '').replace(/\s+/g, ''));
  for (const 준비 of 준비들) {
    if (준비.실사 === false) return false;
    if (형식들(준비).some(x => 비실사형식.has(x))) return false;
    if (코믹컨셉꼴.test(String(준비.컨셉 ?? ''))) return false;
  }
  if (컷표 && 코믹컨셉꼴.test(컨셉이름(컷표))) return false;
  if (준비들.some(준비 => 형식들(준비).some(x => x === 'PULSE실사' || x === '오팔린실사') || 준비.실사 === true)) return true;
  if (/(?:^|_)PULSE_|^PULSE(?=_|실사|$)|(?:^|_)(?:OPALIN|RIVET|NOCTIN|PULSE)(?=_|실사|$)|오팔린|리벳|녹틴|^LAB_(?:윤슬|노아|시우)(?=_|실사|$)/i.test(path.basename(폴더))) return true;
  return fs.existsSync(path.join(폴더, '컷표.json'));
}

// 공용 작업본의 PULSE_실사학습.json → { 표본상태, 갱신시각, 마지막수집시각, 낡음, 착오(최대 3), 규칙(최대 4), 성과글, 지문글 } | null
// 학습 파일이 없거나 비거나 깨지면 조용히 null, 실사학습환류.js를 못 불러오면 표준 오류에 한 줄 알리고 null(예외를 던지지 않는다)
// 12-07 v2 확인 검수 GA8 · GD14 — 낡음(7일)은 git 밖 .tmp/실사학습_마지막수집.json의 마지막수집시각(tools/lib/실사학습상태.js)으로 잰다.
// 내용이 같아 갱신시각 · 바이트를 그대로 둔 판도 최근에 수집을 확인했으면 낡지 않았다. 그 기록이 없거나 못 읽으면 갱신시각으로 잰다.
function 실사학습참고읽기(공용뿌리, { 지금 = Date.now(), 알림 = (x) => process.stderr.write(x + '\n') } = {}) {
  let 판;
  try {
    const 글 = 정규화(fs.readFileSync(path.join(공용뿌리, 실사학습자리), 'utf8'));
    if (!글.trim()) return null;
    판 = JSON.parse(글);
  } catch { return null; }
  let 환류;
  try { 환류 = require('./실사학습환류.js'); } catch (e) {
    알림(`[PULSE 실사 자동 학습] tools/실사학습환류.js를 불러오지 못해 블록을 뺐다 — ${String(e && e.message || e).split('\n')[0]}`);
    return null;
  }
  let 마지막수집시각 = null;
  try { 마지막수집시각 = require('./lib/실사학습상태.js').마지막수집읽기(공용뿌리, 실사학습자리); } catch { /* 기록이 없으면 갱신시각으로 잰다 */ }
  try {
    const r = 환류.요약줄(판);
    if (!r) return null;
    const 갱신 = Date.parse(String(r.갱신시각 || ''));
    const 수집 = Date.parse(String(마지막수집시각 || ''));
    const 시각 = Number.isFinite(수집) ? (Number.isFinite(갱신) ? Math.max(수집, 갱신) : 수집) : 갱신;
    return { ...r, ...(Number.isFinite(수집) ? { 마지막수집시각 } : {}), 낡음: !Number.isFinite(시각) || 지금 - 시각 >= 실사학습낡음일 * 86_400_000 };
  } catch (e) {
    알림(`[PULSE 실사 자동 학습] 요약을 만들지 못해 블록을 뺐다 — ${String(e && e.message || e).split('\n')[0]}`);
    return null;
  }
}

// 유호님 취향 장부(12-08) — 「먼저 볼 것」의 수집 근거 / 취향 비중과 「지금까지 보인 취향」 가운데 영상에 닿는 줄만 정본 문구에서 뽑는다.
//   전역(모든 편)과 컨셉 한정을 나눈다: 뮤직비디오 · 아이돌 줄은 뮤직 컨셉이나 오팔린 · 뮤직 · 아이돌 · MV 편에만, 긴 영상 멀미 줄은 뮤직 · 스펙터클 편에서 뺀다.
//   기준판 · 원문 목록 밖 참고라 바뀌어도 첫 컷 확인을 다시 받지 않는다. 파일이 없거나 비었거나 꼴을 못 읽으면 null(예외를 던지지 않는다).
const 취향자리 = 'docs/오리진/취향.md';
function 취향판단읽기(먼저) {
  if (!/수집된 근거|\d+\s*%/.test(먼저)) return { 근거비중: null, 취향비중: null, 판단순서: '' };
  const 수들 = [...먼저.matchAll(/(\d{1,3})\s*%/g)].map(m => Number(m[1])).filter(x => x >= 1 && x <= 99);
  const 근거맞음 = /수집된 근거[^%\n]{0,30}?(\d{1,3})\s*%/.exec(먼저);
  const 근거후보 = 근거맞음 ? Number(근거맞음[1]) : (수들.length ? 수들[0] : null);
  const 근거비중 = 근거후보 !== null && 근거후보 >= 1 && 근거후보 <= 99 ? 근거후보 : null;
  const 취향비중 = 근거비중 !== null ? 100 - 근거비중 : null;
  const 판단순서 = 근거비중 !== null
    ? `대중 만족 수집 근거 ${근거비중}% 우선, 개인 취향은 나머지 ${취향비중}% 보조(근거와 부딪치면 근거 우선)`
    : '대중 만족 수집 근거 우선, 개인 취향은 보조(근거와 부딪치면 근거 우선)';
  return { 근거비중, 취향비중, 판단순서 };
}
function 편이름(입력) {
  if (!입력 || 방식.includes(입력)) return '';
  let p = path.resolve(String(입력));
  try { if (fs.statSync(p).isFile()) p = path.dirname(p); } catch { /* 아직 없는 편 폴더도 이름으로 본다 */ }
  return path.basename(p);
}
function 취향참고읽기(공용뿌리, { 컨셉 = '', 입력 = '' } = {}) {
  let 글;
  try { 글 = 정규화(fs.readFileSync(path.join(공용뿌리, 취향자리), 'utf8')); } catch { return null; }
  if (!글.trim()) return null;
  try {
    const 문장들 = x => x.split(/(?<=\.)\s+/).map(s => s.trim()).filter(Boolean);
    const 먼저 = /\*\*먼저 볼 것\.?\*\*([^\n]*)/.exec(글)?.[1] || '';
    const { 근거비중, 취향비중, 판단순서 } = 취향판단읽기(먼저);
    const 절 = /^## 지금까지 보인 취향[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(글)?.[1] || '';
    const 항목 = 절.split('\n').filter(x => /^\s*[-*]\s+/.test(x)).map(x => x.replace(/^\s*[-*]\s+/, '').trim());
    const 이름 = 편이름(입력);
    const 뮤직편 = 컨셉 === '뮤직' || /오팔린|OPALIN|뮤직|아이돌|(?:^|[^A-Za-z])MV(?:[^A-Za-z]|$)/i.test(이름);
    const 멀미뺌 = 뮤직편 || 컨셉 === '스펙터클';
    const 공통 = [], 컨셉한정 = [];
    const 참고 = 항목.find(x => x.includes('바깥 참고'));
    const 참고글 = 참고 ? 문장들(참고).filter(y => /바깥 참고|참고 다섯 편/.test(y)) : [];
    if (참고글.length) 공통.push(참고글.join(' '));
    const 감정 = 항목.find(x => x.includes('감정 장면을 클로즈업'));
    if (감정) {
      const 마디 = 감정.replace(/\.\s*$/, '').split(/,\s*/);
      const 일반 = 마디.filter(y => !/뮤직|아이돌/.test(y));
      const 뮤직 = 마디.filter(y => /뮤직|아이돌/.test(y));
      if (일반.length) 공통.push(일반.join(', '));
      if (뮤직편 && 뮤직.length) 컨셉한정.push(뮤직.join(', '));
    }
    const 멀미 = 항목.find(x => x.includes('길게 보는 영상에서 화면이 계속 움직이면 멀미'));
    if (멀미 && !멀미뺌) 공통.push(문장들(멀미.slice(멀미.indexOf('길게 보는 영상'))).slice(0, 2).join(' '));
    if (!판단순서 && !공통.length && !컨셉한정.length) return null;
    return { 근거비중, 취향비중, 판단순서, 공통, 컨셉한정 };
  } catch { return null; }
}

// 앵글 줄 — 만족하신 편을 20컷 넘게 쟀으면 검사는 그 값과 견주고 본보기는 참고로 남는다(컷연속성검사.py 팩앵글검사와 같은 고름).
function 앵글줄(a) {
  const 글 = x => `가까운 컷 ${x.가까이}% · 눈높이 밖 ${x.눈높이밖}% · 정면 밖 ${x.정면밖}% · 사람 컷의 허리 위 · 눈높이 · 정면 ${x.뻔한앵글}%`;
  const 만족씀 = !!a.만족 && a.만족.잰컷 >= 20;
  const 꼬리 = (x, 씀) => (x.잰컷 < 20 ? ' — 컷이 적어 참고만 한다' : 씀 ? ' — 컷 연속성 검사 T29가 견준다' : ' — 참고');
  return [
    ...(a.만족 ? [`  만족하신 편의 앵글  ${글(a.만족)}  (${a.만족.잰컷}컷${꼬리(a.만족, 만족씀)})`] : []),
    `  촬영 견줄 값  ${글(a)}  (본보기 ${a.잰컷}컷${꼬리(a, !만족씀)})`,
  ];
}

// 렌즈 계획의 「컨셉마다 출발 묶음」 표에서 그 컨셉 줄 → { 묶음, 까닭 } | null.
function 렌즈줄(글, 컨셉) {
  const 절 = /^## 컨셉마다[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(글 || '')?.[1] || '';
  for (const 줄 of 절.split('\n')) {
    const 칸 = 줄.split('|').map(x => x.trim());
    if (칸.length >= 5 && 칸[1] === 컨셉 && /^\d/.test(칸[2]) && 칸[3]) return { 묶음: 칸[2], 까닭: 칸[3] };
  }
  return null;
}

// 카메라 기법 사전의 「컨셉」에서 그 컨셉 줄 → { 최소, 자주, 한방, 피함 } | null. 사전이 깨졌거나 줄이 없으면 null(멈추지 않는다 — 사전 꼴은 시험이 본다).
function 기법줄(글, 컨셉) {
  let 사전;
  try { 사전 = JSON.parse(글 || ''); } catch { return null; }
  const 줄 = 사전?.컨셉?.[컨셉];
  if (!줄 || typeof 줄 !== 'object') return null;
  const 목록 = k => (Array.isArray(줄[k]) ? 줄[k].filter(x => typeof x === 'string' && x.trim()) : []);
  const 값 = { 최소: Number.isInteger(줄.최소) ? 줄.최소 : null, 자주: 목록('자주'), 한방: 목록('한방'), 피함: 목록('피함'),
    요령: typeof 줄.요령 === 'string' ? 줄.요령.trim() : '' };
  return 값.자주.length || 값.한방.length ? 값 : null;
}

// 글자 · CG 사전의 「컨셉」에서 그 컨셉 줄 → { 자주, 한방, 피함, 요령, 자막 } | null. 기법줄처럼 사전이 깨졌거나 줄이 없으면 null.
function 글자줄(글, 컨셉) {
  let 사전;
  try { 사전 = JSON.parse(글 || ''); } catch { return null; }
  const 줄 = 사전?.컨셉?.[컨셉];
  if (!줄 || typeof 줄 !== 'object') return null;
  const 목록 = k => (Array.isArray(줄[k]) ? 줄[k].filter(x => typeof x === 'string' && x.trim()) : []);
  const 자막 = 줄.자막 && typeof 줄.자막 === 'object' ? 줄.자막 : {};
  const 값 = { 자주: 목록('자주'), 한방: 목록('한방'), 피함: 목록('피함'), 요령: typeof 줄.요령 === 'string' ? 줄.요령.trim() : '',
    자막: { 상태: typeof 자막.상태 === 'string' ? 자막.상태.trim() : '', 꼴: typeof 자막.꼴 === 'string' ? 자막.꼴.trim() : '',
      견본: typeof 자막.견본 === 'string' ? 자막.견본.trim() : '' } };
  return 값.자주.length || 값.한방.length ? 값 : null;
}

// 색감 이름 표의 「컨셉」에서 그 컨셉 줄 → { 기본, 상태, 고를것 } | null. 표의 「이름」에 없는 색감은 뺀다. 표가 깨졌거나 줄이 없으면 null.
function 색감줄(글, 컨셉) {
  let 표;
  try { 표 = JSON.parse(글 || ''); } catch { return null; }
  const 줄 = 표?.컨셉?.[컨셉];
  if (!줄 || typeof 줄 !== 'object') return null;
  const 이름들 = new Set((Array.isArray(표.이름) ? 표.이름 : []).map(x => x?.이름).filter(x => typeof x === 'string'));
  const 적은기본 = typeof 줄.기본 === 'string' ? 줄.기본.trim() : '';
  const 기본 = 이름들.has(적은기본) ? 적은기본 : '';
  const 틀린기본 = 적은기본 && !기본 ? 적은기본 : '';   // 오타를 「기본 없음 — 견본부터」로 보이지 않는다(11-29 GPT 검수 GA1)
  const 고를것 = [...new Set((Array.isArray(줄.고를것) ? 줄.고를것 : []).filter(x => typeof x === 'string' && 이름들.has(x) && x !== 기본))];
  const 상태 = typeof 줄.상태 === 'string' ? 줄.상태.trim() : '';
  return 기본 || 틀린기본 || 고를것.length ? { 기본, 상태, 고를것, ...(틀린기본 ? { 틀린기본 } : {}) } : null;
}

// 컨셉 주전 배정 사전의 「컨셉」에서 그 컨셉 줄 → { 방식, 전반전, 후반전, 교차검수, 카본맹검생략, 한창완결 } | null.
function 컨셉주전줄(글, 컨셉) {
  let 표;
  try { 표 = JSON.parse(글 || ''); } catch { return null; }
  const 줄 = 표?.컨셉?.[컨셉];
  if (!줄 || typeof 줄 !== 'object') return null;
  const 문자 = k => (typeof 줄[k] === 'string' ? 줄[k].trim() : '');
  const 한창완결 = typeof 표?.공통원칙?.한창완결 === 'string' ? 표.공통원칙.한창완결.trim() : '';
  const 값 = { 방식: 문자('방식'), 전반전: 문자('전반전'), 후반전: 문자('후반전'), 교차검수: 문자('교차검수'), 카본맹검생략: 줄.카본맹검생략 === true, ...(한창완결 ? { 한창완결 } : {}) };
  return 값.방식 && 값.전반전 && 값.후반전 ? 값 : null;
}

// 컨셉 주전 배정 사전의 「일일갈래」에서 그 제작 길 줄 → { 항목: 설명 } | null.
function 일일주전줄(글, 길) {
  let 표;
  try { 표 = JSON.parse(글 || ''); } catch { return null; }
  const 줄 = 표?.일일갈래?.[길];
  if (!줄 || typeof 줄 !== 'object') return null;
  const 항목 = Object.entries(줄).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, v.trim()]);
  if (!항목.length) return null;
  const 한창완결 = typeof 표?.공통원칙?.한창완결 === 'string' ? 표.공통원칙.한창완결.trim() : '';
  return { ...(한창완결 ? { 한창완결 } : {}), ...Object.fromEntries(항목) };
}

function 팩글(팩) {
  if (팩.없음) {
    return [`컨셉 「${팩.컨셉}」의 팩이 아직 없습니다${팩.까닭 ? `(${팩.까닭})` : ''}. 공통 기준만 적용합니다.`,
      `  이 컨셉에서 나온 지적은 점검표에 적고, 다른 컨셉의 만족 사례나 지적과 반대일 때만 ${팩자리}<컨셉>.json을 만듭니다.`];
  }
  return [`컨셉 팩 「${팩.컨셉}」 ${팩.이기나}`.trimEnd(),
    ...(팩.주전 ? [`  3사 주전 배치  [${팩.주전.방식}] 전반전: ${팩.주전.전반전}  /  후반전: ${팩.주전.후반전}  (${주전자리})`,
      ...(팩.주전.교차검수 ? [`  타사 교차 검수  ${팩.주전.교차검수}${팩.주전.카본맹검생략 ? '  (제미나이 편집본은 카본 웹 맹검 생략)' : ''}`] : []),
      ...(팩.주전.한창완결 ? [`  한 창 완결  ${팩.주전.한창완결}`] : [])] : []),
    ...(팩.모양 ? [`  기승전결  ${[...'기승전결'].map(k => `${k} ${팩.모양[k]}`).join(' → ')}${팩.모양.검사 ? '  (컷 연속성 검사 T24가 감정흐름으로 본다)' : ''}`] : []),
    ...(팩.앵글 ? 앵글줄(팩.앵글) : []),
    ...(팩.렌즈 ? [`  렌즈 출발 묶음  ${팩.렌즈.묶음}mm — ${팩.렌즈.까닭}  (${렌즈자리} · 컷표 「렌즈」와 「앵글.렌즈」에 적는다)`] : []),
    ...(팩.색감 ? [`  색감  ${팩.색감.기본 ? `기본 ${팩.색감.기본}${팩.색감.상태 === '고르심' ? '' : '(제안 — 첫 편에서 같은 장면 비교로 여쭙는다)'}`
      : 팩.색감.틀린기본 ? `기본 「${팩.색감.틀린기본}」은 색감 이름 표에 없다 — 표를 고친다` : '기본 없음 — 같은 장면 견본을 먼저 보여 드려 고르시게 한다'}${팩.색감.고를것.length ? `  /  스토리에 따라 ${팩.색감.고를것.join(' · ')}` : ''}`
      + `  (${색감자리} · 컷표 「색감」에 하나를 적는다)`] : []),
    ...(팩.기법 ? [`  카메라 기법  ${[['자주', 팩.기법.자주], ['한 방', 팩.기법.한방], ['피함', 팩.기법.피함]].filter(([, v]) => v.length).map(([k, v]) => `${k} ${v.join(' · ')}`).join('  /  ')}`
      + `${팩.기법.최소 ? `  (고정 말고 ${팩.기법.최소}가지부터` : '  ('}${팩.기법.최소 ? ' · ' : ''}${기법자리} · 컷표 「앵글.기법」에 적는다)`,
      ...(팩.기법.요령 ? [`  카메라 기법 요령  ${팩.기법.요령}`] : [])] : []),
    ...(팩.글자 ? [`  글자 · CG  ${[['자주', 팩.글자.자주], ['한 방', 팩.글자.한방], ['피함', 팩.글자.피함]].filter(([, v]) => v.length).map(([k, v]) => `${k} ${v.join(' · ')}`).join('  /  ')}`
      + `  (${글자자리} · 컷표 「글자」의 종류에 적는다)`,
      ...(팩.글자.요령 ? [`  글자 요령  ${팩.글자.요령}`] : []),
      `  말자막 꼴  ${팩.글자.자막.상태 === '고르심' && 팩.글자.자막.꼴 ? 팩.글자.자막.꼴
        : `${팩.글자.자막.상태 || '기본값 없음'} — 실제 장면 위 시안 둘을 먼저 만들어 고르시게 한다${팩.글자.자막.견본 ? `(견본 ${팩.글자.자막.견본})` : ''}`}`] : []),
    ...팩.줄.map(x => `  ${x.번}  ${x.기준}${'공통과다름' in x ? `  (점검표 #${x.공통과다름} 대신)` : ''}`),
    ...(팩.먼저볼.length ? [`  이 컨셉에서 먼저 볼 점검표 줄  ${팩.먼저볼.map(n => '#' + n).join(' ')}`] : [])];
}

// 단계별 슬라이스(12-07 페이블 · 아스트라 · 카본 합의) — 「--단계」를 주면 그 단계에 필요한 것만 3,000~5,000자 안쪽으로 보인다.
//   만드는 단계(기획 · 콘티 · 그림 · 굽기)에는 금지 목록(점검표 · 최근 지적 장문)을 넣지 않고 원칙 · 팩 · 승인 사례 · 현장 카드 · 원문 자리만,
//   막는 단계(편집 · 마감)에는 슬롭 색인에서 기계가 아직 못 잡는 줄과 최근 지적 요약 · 현장 카드 · 원문 자리를 보인다.
//   단계를 주지 않으면 기준글은 전과 한 글자도 다르지 않고, 기준판은 단계와 상관없이 같다.
const 단계목록 = ['기획', '콘티', '그림', '굽기', '편집', '마감'];
// 「이미지」는 synk-video/SKILL.md 표의 「3 이미지」와 맞춘 한글 별칭이다(12-07 페이블 P2).
const 단계별칭 = { plan: '기획', conti: '콘티', image: '그림', 이미지: '그림', motion: '굽기', edit: '편집', finish: '마감' };
// 막는 단계는 기계가 못 잡는 줄을 모두 한 줄씩 보인다(12-10 — 편집 21 · 마감 27줄, 69번 「범위: 일부」 반영으로 상한 28). 넘치면 잘린 번호를 밝힌다.
const 막는줄최대 = 28;
const 색인자리 = 양식 + '슬롭점검_색인.json';
const 단계판 = {
  기획: { 만듦: true, 원칙: [1, 9, 11, 8], 팩: ['3사 주전 배치', '타사 교차 검수', '기승전결', '촬영 견줄 값', '만족하신 편의 앵글'],
    분야: /구성|인물 연기|고르실 것|뮤직비디오/, 카드: ['영상지시문', '그림지시문'], 일일주전: true },
  콘티: { 만듦: true, 원칙: [5, 3, 2, 8, 1], 팩: ['3사 주전 배치', '기승전결', '촬영 견줄 값', '만족하신 편의 앵글'],
    분야: /구도|구성|원본을 옮긴|전환/, 카드: ['그림지시문', '영상지시문'], 일일주전: true },
  그림: { 만듦: true, 원칙: [3, 6, 9, 10], 팩: ['색감', '렌즈 출발 묶음', '글자 · CG', '글자 요령', '말자막 꼴'],
    분야: /톤 · 색|정지컷|가상 모델|제품 로고/, 카드: ['시드림', '그림지시문'] },
  굽기: { 만듦: true, 원칙: [2, 4, 10, 5], 팩: ['카메라 기법', '카메라 기법 요령', '렌즈 출발 묶음'],
    분야: /장면을 한 번에|이음 컷|인물 연기|얼굴 · 영상/, 카드: ['시댄스', '영상지시문', '플로우'] },
  편집: { 원칙: [5, 7, 8, 6, 12], 카드: ['편집', '자막', '소리'] },
  마감: { 원칙: [12, 7, 6], 카드: ['마감검수', '굽기전검수', '받은뒤검수'], 이력: true },
};
const 줄임 = (글, n) => { const s = String(글 || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

// 「기획」 · 「plan」처럼 받은 단계 이름 → 한글 단계 이름. 비었으면 ''이고, 모르는 이름이면 null이다.
function 단계정규화(값) {
  if (값 == null) return '';
  const v = String(값).trim();
  if (!v) return '';
  if (단계목록.includes(v)) return v;
  // 자기 칸만 본다 — constructor · toString · __proto__ 따위 Object.prototype 이름이 단계로 읽히지 않게(GF12).
  if (Object.hasOwn(단계별칭, v)) return 단계별칭[v];
  const 작게 = v.toLowerCase();
  return Object.hasOwn(단계별칭, 작게) ? 단계별칭[작게] : null;
}

// 슬롭 색인을 읽는다. 파일이 없거나, 번호가 점검표와 다르거나, 원문 지문(sourceSha256 — 점검표 + 흠갈래 원문)이 지금 공용 작업본과 다르거나,
// 받은 원격이 점검표 · 흠갈래를 고쳐 디스크와 읽은 원문이 다르면 지금 읽은 점검표로 그 자리에서 짓는다(파일은 쓰지 않는다 — 12-07 페이블 P2).
// 그 자리에서 지을 때 담당 근거는 기준읽기가 실제로 읽은 흠갈래(r.흠갈래글 — 받은 원격이면 원격 글)이고, 그것이 없을 때만 디스크를 읽는다(GF1).
// 색인 항목은 개수뿐 아니라 번호가 겹치지 않아야 한다 — 「1, 1」처럼 겹치면 한 번호가 빠진 색인이다(GF13).
function 색인고르기(r) {
  const 번호들 = new Set(r.점검표.map(x => Number(x.번호)));
  const 원격 = (r.원격원문 || []).some(x => x === '점검표' || x === '흠갈래');
  let 흠갈래글 = '';
  try { 흠갈래글 = fs.readFileSync(path.join(r.공용작업본, 출처.흠갈래), 'utf8'); } catch { /* 없으면 빈 글로 잰다 */ }
  let 까닭 = '색인 없음';
  if (!원격) {
    try {
      const 색인 = JSON.parse(정규화(fs.readFileSync(path.join(r.공용작업본, 색인자리), 'utf8')));
      const 항목 = Array.isArray(색인?.items) ? 색인.items : [];
      까닭 = '색인 낡음';
      const 점검표글 = fs.readFileSync(path.join(r.공용작업본, 출처.점검표), 'utf8');
      if (색인?.sourceSha256 === 슬롭색인.원문지문(점검표글, 흠갈래글) && 항목.length === 번호들.size &&
          new Set(항목.map(x => Number(x.id))).size === 번호들.size && 항목.every(x => 번호들.has(Number(x.id)))) return { 항목, 출처: 색인자리 };
    } catch { /* 없으면 아래에서 짓는다 */ }
  } else 까닭 = '받은 원격 원문';
  // 읽은 흠갈래가 깨졌으면 낱말 가르기로 내려가지 않고 멈춘다(슬롭색인짓기 GE12와 같은 판단).
  const 흠갈래 = 슬롭색인.흠갈래풀기(typeof r.흠갈래글 === 'string' ? r.흠갈래글 : 흠갈래글);
  const 줄들 = r.점검표.map(x => ({ 번호: x.번호, 자리: x.이름, 말씀: x.말씀, 확인: x.확인, 고침: x.고침 }));
  return { 항목: 슬롭색인.줄색인(줄들, 흠갈래), 출처: `${출처.점검표}(그 자리에서 지음 — ${까닭})` };
}

function 원칙줄(r, 번호들, 길게) {
  return 번호들.map(n => r.기본원칙.find(x => x.startsWith(n + '. '))).filter(Boolean).map(x => {
    const m = /^(\d+\. )\*\*([^*]+)\*\*\s*(.*)$/.exec(x);
    if (!m) return 줄임(x, 길게 ? 200 : 60);
    return 길게 ? `${m[1]}${m[2]} ${줄임(m[3], 170)}`.trimEnd() : m[1] + m[2];
  });
}

function 원문자리줄(r) {
  return r.원문.map(x => `${x.이름}  ${x.Git원문 ? 'git show ' + x.Git원문 : path.relative(r.공용작업본, x.경로).split(path.sep).join('/')}`);
}

function 사례줄(r, 판) {
  if (r.만족사례.선택.length) {
    return ['[가까운 승인 사례 — 컷표 「가까운사례」]', ...r.만족사례.선택.slice(0, 3).map(x => [x.제목, ...x.적용.map(y => '  ' + 줄임(y, 220))].join('\n'))];
  }
  // 분야 줄은 다섯까지, 줄마다 220자 — 맨 앞에 둔 최근 사례(S78 같은)가 잘리지 않게 한다(12-08).
  const 맞음 = r.만족사례.분야.filter(x => 판.분야.test(x.split('|')[1] || '')).slice(0, 5);
  return ['[이 단계에서 견줄 승인 사례 — 컷표 「가까운사례」에 하나를 고르면 그 사례의 좋았던 범위 · 방법이 뜬다]',
    ...맞음.map(x => { const 칸 = x.split('|').map(y => y.trim()); return `${칸[1]}  ${줄임(칸[2].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'), 220)}`; })];
}

// 만족 사례 장부 「사례에서 나온 공통 원칙」의 굵은 제목만(기획 · 콘티). 본문은 장부에서 읽는다.
function 공통원칙줄(r) {
  const 줄 = (r.만족사례?.공통원칙 || []).map(x => {
    const m = /^(\d+\.)\s+\*\*([^*]+?)\.?\*\*/.exec(x);
    return m ? `${m[1]} ${m[2].trim()}` : 줄임(x, 80);
  });
  return 줄.length ? ['', `[만족 사례 공통 원칙] 굵은 제목만 — 본문은 ${출처.만족사례} 「사례에서 나온 공통 원칙」`, ...줄] : [];
}

// 유호님 취향 블록(기획 · 콘티 · 편집). r.취향은 기준읽기가 취향참고읽기로 채운다.
function 취향줄(r) {
  const x = r.취향;
  if (!x || (!x.판단순서 && !x.공통?.length && !x.컨셉한정?.length)) return [];
  const 비중표 = Number.isInteger(x.근거비중) && Number.isInteger(x.취향비중)
    ? `${x.근거비중}% 수집 근거 우선 / ${x.취향비중}% 보조`
    : '수집 근거 우선 / 취향 보조';
  return ['', `[유호님 취향 · ${비중표}] (${취향자리} · 기준판 밖 참고)`,
    ...(x.판단순서 ? [`  판단 순서  ${x.판단순서}`] : []),
    ...(x.공통 || []).map(y => `  · ${y}`),
    ...(x.컨셉한정 || []).map(y => `  · 이 편만  ${y}`)];
}

function 팩단계줄(r, 판) {
  if (!r.팩) return [];
  const 줄 = 팩글(r.팩);
  if (r.팩.없음) return ['', ...줄];
  const 고른 = 줄.slice(1).filter(x => 판.팩.some(k => x.startsWith('  ' + k + '  ')));
  // 감독 칸이 비었거나 한 줄뿐인 얇은 팩(멜로 · 스펙터클 · B급 · 홍보)은 팩만 믿고 시작하지 않게 한 줄 알린다(12-08).
  const 얇음 = Array.isArray(r.팩.줄) && r.팩.줄.length <= 1 ? ['  안내  이 컨셉 팩은 아직 비어 있어 바깥 검증 참고 5편부터 보고 시작한다'] : [];
  return ['', `[컨셉 팩 · 이 단계] ${줄[0]}`, ...고른.map(x => 줄임(x, 400)), ...얇음];
}

// 할 것 글의 첫 문장 — 괄호 깊이 밖의 마침표나 한국어 서술어(「…다」) 뒤 줄표 · 구분표에서만 끊어
// 보조사(-마다 · -보다 · -에다)나 괄호 조건을 문장 끝으로 잘못 자르지 않는다.
// 첫 문장이 40자 아래로 짧고 줄표(—) 풀이가 이어지면 그 풀이 문장 하나를 붙인다(한도 안일 때만).
function 종결어미(조각) {
  let t = 조각.trimEnd();
  while (t.endsWith(')')) {
    let d = 0, idx = -1;
    for (let j = t.length - 1; j >= 0; j--) {
      if (t[j] === ')') d++;
      else if (t[j] === '(') { d--; if (d === 0) { idx = j; break; } }
    }
    if (idx < 0) break;
    t = t.slice(0, idx).trimEnd();
  }
  if (t.length < 2 || !t.endsWith('다')) return false;
  const 앞 = t.charCodeAt(t.length - 2);
  if (앞 < 0xAC00 || 앞 > 0xD7A3) return false;
  const 종성 = (앞 - 0xAC00) % 28;
  return 종성 === 4 || 종성 === 20 || '없같많적크작좋맞높낮짧길쉽렵싶'.includes(t[t.length - 2]);
}
function 첫문장찾기(s) {
  let 깊이 = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') { 깊이++; continue; }
    if (ch === ')') { if (깊이 > 0) 깊이--; continue; }
    if (깊이 > 0) continue;
    if ((ch === '.' || ch === '?' || ch === '!') && (i === s.length - 1 || /\s/.test(s[i + 1]))) {
      if (i > 0 && /[가-힣)』」"'”’]/.test(s[i - 1])) return { 글: s.slice(0, i + 1).trimEnd(), 끝: i + 1, 줄표: false };
    }
    if (/\s/.test(ch)) {
      const 앞 = s.slice(0, i);
      const 뒤 = s.slice(i);
      const m줄표 = /^\s+—\s+/.exec(뒤);
      if (m줄표 && 종결어미(앞)) return { 글: 앞.trimEnd(), 끝: i + m줄표[0].length, 줄표: true };
      const m구분 = /^\s+(?:·|✓|❌)\s+/.exec(뒤);
      if (m구분 && 종결어미(앞)) return { 글: 앞.trimEnd(), 끝: i + m구분[0].length, 줄표: false };
    }
  }
  return { 글: s, 끝: s.length, 줄표: false };
}
function 첫문장정리(글, n) {
  const s = String(글 || '').replace(/\s+/g, ' ').trim();
  const 한도 = Math.round(n * 1.3);
  const m = 첫문장찾기(s);
  let 첫 = m.글;
  if (m.줄표 && 첫.length < 40) {
    const 둘 = 첫문장찾기(s.slice(m.끝));
    if (둘.글 && 첫.length + 3 + 둘.글.length <= 한도) 첫 = `${첫} — ${둘.글}`;
  }
  return 첫.length <= 한도 ? 첫 : 줄임(첫, n);
}

// 편 이력 → 단계 슬라이스 블록(12-08). 예전에는 흠 장부 시작글(LAB은 교훈 표까지 5,000자 넘게)을 마감에서만 700자로 잘라
// 문장 가운데서 끊기고, 기획 · 콘티 · 편집에는 LAB 교훈이 하나도 실리지 않았다. 이제 항목마다 완결된 한 줄로 낸다.
//   LAB 교훈 — 기획 · 콘티 · 편집 · 마감에 여섯 줄(그 단계 낱말이 첫 문장에 든 교훈을 먼저 고르고 표 순서 — 다시 · 횟수 · 최근 — 로 채운다).
//   흠 장부 — 마감에만, 검사가 아직 못 잡는 흠부터 세 줄. → { 줄, LAB교훈: 보인 교훈 수 }
const LAB표출수 = 6;
const LAB단계낱말 = {
  기획: /짜임|무대|반전|기획|풍습|소재|머리 글|이야기|편들/,
  콘티: /칸|장면|앵글|잇는다|자리|그림|이름표/,
  편집: /초|띄우|속도|글자 수|간격|소리|자막|길이|읽기/,
  마감: /화면 글|안전선|읽히|판본|이모지|끝|키운다|표시/,
};
function 이력단계줄(r, 단계) {
  const 이력 = r?.이력;
  if (!이력) return { 줄: [], LAB교훈: 0 };
  const 줄 = [];
  let LAB교훈 = 0;
  const 표 = 이력.LAB교훈;
  if (표 && !표.표없음 && LAB단계낱말[단계] && Array.isArray(표.줄) && 표.줄.length) {
    const 순위 = new Map(표.줄.map((e, i) => [e, i]));
    const 맞음 = 표.줄.filter(e => LAB단계낱말[단계].test(첫문장정리(e.할것, 110)));
    const 고른 = [...new Set([...맞음, ...표.줄])].slice(0, LAB표출수).sort((a, b) => 순위.get(a) - 순위.get(b));
    LAB교훈 = 고른.length;
    const 전체수 = Number.isInteger(표.교훈수) ? 표.교훈수 : 표.줄.length;
    줄.push('', `[LAB 교훈 · ${단계}] 이해 시험 · 판본 회차에서 떨어진 까닭 ${전체수}개 가운데 다시 나온 것부터 (${출처.LAB교훈})`,
      ...고른.map(e => `  · ${e.id} ${첫문장정리(e.할것, 110)}${e.다시 ? ` (재발 ${e.다시}회)` : ''}`));
    if (전체수 > 고른.length) 줄.push(`  (+ 외 ${전체수 - 고른.length}개 — node tools/LAB교훈.js 시작 ${표.단계} --모두)`);
    if (표.안올림) 줄.push(`  교훈 표에 아직 안 올린 기록 ${표.안올림}개 — 회차를 닫기 전에 node tools/LAB교훈.js --점검 ${표.단계 === '판본' ? '판본' : '이해'}이 0이 되게 표를 고친다`);
  }
  if (단계 === '마감') {
    const 흠들 = [...(Array.isArray(이력.줄) ? 이력.줄 : []).map(h => ({ h, 넘김: false })),
      ...(Array.isArray(이력.넘김줄) ? 이력.넘김줄 : []).map(h => ({ h, 넘김: true }))];
    if (흠들.length) {
      줄.push('', `[흠 장부 · 최근 반복 흠] ${이력.길} · 최근 ${이력.편수}편 — 검사가 아직 못 잡거나 넘겨서 다시 잡힌 흠을 직접 본다`);
      for (const { h, 넘김 } of 흠들.slice(0, 3)) {
        const 열쇠 = String(h.열쇠 || '');
        const 이름 = String(h.이름 || '').startsWith(열쇠) ? String(h.이름).slice(열쇠.length).trim() : String(h.이름 || '');
        const 할것 = Array.isArray(h.할것) ? h.할것[0] : h.할것;
        줄.push(`  · ${열쇠} ${줄임(이름, 45)} — ${h.편수}편${넘김 ? ' · 검사가 띄웠는데 넘김' : ''}${할것 ? ` → ${첫문장정리(할것, 95)}` : ''}`);
      }
      if (흠들.length > 3) 줄.push(`  (+ 외 ${흠들.length - 3}개 — node tools/흠장부.js 시작 ${이력.길})`);
    } else if (이력.까닭) 줄.push('', `[흠 장부] ${이력.까닭}`);
  }
  return { 줄, LAB교훈 };
}

// 현장 카드 블록 — 다섯 장까지(현장주입 훅과 같은 상한). 같은 단계의 살아 있는 카드가 더 있으면 빠진 번호를 한 줄로 밝힌다(12-08).
function 카드단계줄(r, 단계, 판) {
  // 만드는 단계는 공통 내용의 40% 분량에 맞춰 카드도 같은 비율로 줄인다. 카드 중간에서 자르지 않는다.
  const 최대글자 = 판.만듦 ? Math.floor(현장주입.기본최대글자 * 0.4) : 현장주입.기본최대글자;
  const 뽑힌 = 현장주입.뽑기({ 뿌리: r.공용작업본, 단계: 판.카드, 최대: 5, 최대글자 });
  const 카드 = 현장주입.줄글(뽑힌, { 머리말: `${단계} 단계에서 자주 놓치는 살아있는 함정` });
  if (!카드) return { 줄: [], 빠진: [] };
  const 있음 = new Set(뽑힌.map(c => c.id));
  const 전체글자 = 20000;
  const 전체 = 현장주입.뽑기({ 뿌리: r.공용작업본, 단계: 판.카드, 최대: 50, 최대글자: 전체글자 });
  const 빠진 = 전체.filter(c => !있음.has(c.id));
  const 안내최대 = Math.max(20, 전체.length);
  const 글자옵션 = 현장주입.줄글(전체).length > 현장주입.기본최대글자 ? ` --최대글자 ${전체글자}` : '';
  return { 줄: ['', 카드, ...(빠진.length ? [`(+ 외 ${빠진.length}장: ${빠진.map(c => c.id).join(', ')} — 전체는 node tools/현장주입.js 뽑기 --단계 ${판.카드.join(',')} --최대 ${안내최대}${글자옵션})`] : [])],
    빠진: 빠진.map(c => c.id) };
}

// PULSE 실사 자동 학습 참고 블록(단계 슬라이스용) — 기본 기준글의 같은 블록과 한 글자도 같은 줄이다. 고칠 때는 둘을 함께 고친다
// (실사 편에서만 r.실사학습이 있다. 시험이 두 출력의 블록이 같은지 본다).
function 실사학습줄(r) {
  const x = r.실사학습;
  if (!x) return [];
  return [`[PULSE 실사 자동 학습] (${실사학습자리} · 갱신 ${x.갱신시각 || '모름'}${x.마지막수집시각 && x.마지막수집시각 !== x.갱신시각 ? ` · 수집 확인 ${x.마지막수집시각}` : ''}${x.낡음 ? ' · 낡음 — 수집 다시' : ''}${x.표본상태 ? ` · ${x.표본상태}` : ''} · 기준판 밖 참고)`,
    ...x.착오.map((y, i) => `  시행착오 ${i + 1}. ${y.열쇠} (${y.출처} · ${y.횟수}편) — ${y.예방규칙}`),
    ...x.규칙.map((y, i) => `  적용 규칙 ${i + 1}. ${y}`),
    ...(x.성과글 ? [`  성과 지문  ${x.성과글}`] : []),
    ...(x.지문글 ? [`  상하위 지문  ${x.지문글}`] : [])];
}

// 단계 슬라이스 → { 글, 요약 }. 요약은 --json --단계가 돌려주는 단계별 숫자다.
function 단계자료(r, 단계) {
  const 판 = 단계판[단계];
  const 실사 = 실사학습줄(r);
  const 머리 = [`[영상 기준 · ${단계} 단계] ${r.기준판}`, ...(r.길 ? [`제작 방식 ${r.길}`] : [])];
  const 카드 = 카드단계줄(r, 단계, 판);
  const 꼬리 = [...(실사.length ? ['', ...실사] : []), ...카드.줄, '', '[원문 자리 — 이 슬라이스는 요약이다. 줄 원문은 rg -n "^\\| 26 \\|" 처럼 번호로 찾고, 전체 기준은 --단계 없이 부른다]', ...원문자리줄(r)];
  // 공통 원칙은 기획 · 콘티, 취향은 기획 · 콘티 · 편집에만 싣는다(그림 · 굽기 · 마감에 같은 글을 되풀이하지 않는다).
  const 공통원칙 = 단계 === '기획' || 단계 === '콘티' ? 공통원칙줄(r) : [];
  const 취향 = ['기획', '콘티', '편집'].includes(단계) ? 취향줄(r) : [];
  const 이력 = 이력단계줄(r, 단계);
  const 더한요약 = { 탈락카드: 카드.빠진, 취향: !!취향.length, 공통원칙: Math.max(0, 공통원칙.length - 2), LAB교훈: 이력.LAB교훈 };
  if (판.만듦) {
    const 주전 = 판.일일주전 && r.일일주전 && !r.팩 ? ['', `[3사 주전 배치 · ${r.길}]`, ...Object.entries(r.일일주전).map(([k, v]) => `  ${k}  ${줄임(v, 160)}`)] : [];
    const 글 = [...머리, '만드는 단계라 금지 목록(점검표 · 최근 지적)은 싣지 않는다 — 편집 · 마감 단계에서 막는 눈으로 본다.',
      '', `[${단계} 단계 원칙]`, ...원칙줄(r, 판.원칙, true), ...팩단계줄(r, 판), ...주전, ...공통원칙, ...취향, '', ...사례줄(r, 판),
      ...이력.줄, ...꼬리].join('\n');
    return { 글, 요약: { 단계, 만듦: true, 글자수: 글.length, 원칙: 판.원칙, 현장카드: !!카드.줄.length, 실사학습: !!실사.length, ...더한요약 } };
  }
  const 색인 = 색인고르기(r);
  const 자리 = new Map(색인.항목.map(x => [Number(x.id), x]));
  // 점검표는 최근 말씀 순이다. 그 순서대로 이 단계 줄 가운데 기계가 아직 못 잡는 줄(사람 눈 → 검수자)을 먼저 둔다.
  const 고른 = r.점검표.map(x => 자리.get(Number(x.번호))).filter(x => x && x.owner !== 'machine' && Array.isArray(x.stages) && x.stages.includes(단계));
  const 모두 = [...고른.filter(x => x.owner === 'human'), ...고른.filter(x => x.owner !== 'human')];
  const 순서 = 모두.slice(0, 막는줄최대), 잘림 = 모두.slice(막는줄최대);
  const 최근 = r.최근지적.slice(0, 4);
  // 막는줄최대를 넘으면 잘린 번호를 한 줄로 밝힌다 — 잘린 줄이 조용히 사라지지 않게(12-07 페이블 P2).
  const 글 = [...머리, `막는 단계 — 기계 검사가 아직 못 잡는 줄부터 본다(색인 ${색인.출처}).`,
    '', `[${단계} · 기계가 아직 못 잡는 점검표 줄]`,
    ...순서.map(x => `#${x.id} ${줄임(x.place, 32)}${x.owner === 'human' ? ' (유호님 눈)' : ''} — ${줄임(x.rule1line, 85)}`),
    ...(잘림.length ? [`(+ 외 ${잘림.length}줄: ${잘림.map(x => '#' + x.id).join(', ')} — 전체는 --단계 없이 확인)`] : []),
    '', '[최근 지적 요약]', ...최근.map(x => `#${x.번호} ${줄임(x.이름, 50)} — ${줄임(x.고침, 140)}`),
    '', `[${단계} 단계 원칙]`, ...원칙줄(r, 판.원칙, false),
    ...취향, ...이력.줄, ...꼬리].join('\n');
  return { 글, 요약: { 단계, 만듦: false, 글자수: 글.length, 원칙: 판.원칙, 색인: 색인.출처,
    막는줄: 순서.map(x => Number(x.id)), 잘린줄: 잘림.map(x => Number(x.id)), 최근지적: 최근.map(x => x.번호),
    현장카드: !!카드.줄.length, 실사학습: !!실사.length, ...더한요약 } };
}

function 단계이름(단계) {
  const 이름 = 단계정규화(단계);
  if (!이름) throw Error(`단계는 ${단계목록.join(' · ')} 또는 ${Object.keys(단계별칭).join(' · ')} 가운데 하나입니다.`);
  return 이름;
}

function 단계글(r, 단계) { return 단계자료(r, 단계이름(단계)).글; }

function 기준글(r, { 단계 } = {}) {
  if (단계) return 단계글(r, 단계);
  const lines = [`[영상 기준] ${r.기준판}`, `공용 작업본 ${r.공용작업본}`, ...(r.길 ? [`제작 방식 ${r.길}`] : []),
    '최근 지적이 붙은 점검표 항목', ...r.최근지적.map(x => `#${x.번호} ${x.이름}${x.먼저볼 ? `  (컨셉 「${x.먼저볼}」이 먼저 볼 줄)` : ''}\n  근거  ${x.말씀}\n  확인할 것  ${x.확인}\n  고칠 것  ${x.고침}`),
    '', ...r.기본원칙.map(x => /^(\d+\. )\*\*([^*]+)\*\*/.exec(x)?.slice(1, 3).join('') || x)];
  if (r.팩) lines.push('', ...팩글(r.팩));
  if (r.일일주전) {
    lines.push('', `[3사 주전 배치 · ${r.길}] (${주전자리})`, ...Object.entries(r.일일주전).map(([k, v]) => `  ${k}  ${v}`));
  }
  if (r.만족사례.선택.length) lines.push('', ...r.만족사례.선택.map(x => [x.제목, ...x.적용].join('\n')));
  else lines.push('', '컷표의 가까운사례에 이번 편과 가장 가까운 승인 사례를 고릅니다.',
    ...r.만족사례.분야.map(x => `${x.split('|')[1].trim()}  ${[...new Set(x.match(/\bS\d+\b/g) || [])].join(' ')}`));
  if (r.이력) lines.push('', 장부.시작글(r.이력) || (r.이력.까닭 || `최근 ${r.이력.편수}편의 ${r.이력.길} 이력에서 따로 띄울 흠이 없습니다.`));
  if (r.실사학습) {
    const x = r.실사학습;
    lines.push('', `[PULSE 실사 자동 학습] (${실사학습자리} · 갱신 ${x.갱신시각 || '모름'}${x.마지막수집시각 && x.마지막수집시각 !== x.갱신시각 ? ` · 수집 확인 ${x.마지막수집시각}` : ''}${x.낡음 ? ' · 낡음 — 수집 다시' : ''}${x.표본상태 ? ` · ${x.표본상태}` : ''} · 기준판 밖 참고)`,
      ...x.착오.map((y, i) => `  시행착오 ${i + 1}. ${y.열쇠} (${y.출처} · ${y.횟수}편) — ${y.예방규칙}`),
      ...x.규칙.map((y, i) => `  적용 규칙 ${i + 1}. ${y}`),
      ...(x.성과글 ? [`  성과 지문  ${x.성과글}`] : []),
      ...(x.지문글 ? [`  상하위 지문  ${x.지문글}`] : []));
  }
  for (const x of r.최근지적) {
    const 자리 = r.경로기준.점검표.find(row => row.번호 === x.번호);
    if (자리?.올린곳.length) lines.push(`#${x.번호} 적용 위치  ${자리.올린곳.map(row => row.자리).join(' / ')}`);
  }
  const 카드단계 = r.길 === 'LAB' ? ['플로우', '편집', '자막', '소리']
    : r.길 === '그래픽' ? ['편집', '자막', '소리']
    : ['시드림', '시댄스', '굽기전검수', '마감검수'];
  const 현장글 = 현장주입.줄글(현장주입.뽑기({ 뿌리: r.공용작업본, 단계: 카드단계, 최대: 5 }), { 머리말: '이번 제작에서 자주 놓치는 살아있는 함정' });
  if (현장글) lines.push('', 현장글);
  return lines.concat('', r.원문.map(x => `${x.이름}  ${x.Git원문 ? 'git show ' + x.Git원문 : x.경로}`)).join('\n');
}

function main(argv) {
  let 인자;
  try {
    인자 = parseArgs({ args: argv, allowPositionals: true, options: { 종류: { type: 'string' }, json: { type: 'boolean' },
      단계: { type: 'string' }, step: { type: 'string' } } });
    if (인자.positionals.length > 1 || (인자.values.종류 !== undefined &&
        (!방식.includes(인자.values.종류) || !인자.positionals.length || 방식.includes(인자.positionals[0])))) throw Error();
    // --단계(한글)와 --step(영문 별칭)은 같은 뜻이다. 둘 다 주면 같은 단계여야 하고, 모르는 이름이면 멈춘다.
    const 받은단계 = [인자.values.단계, 인자.values.step].filter(x => x !== undefined).map(단계정규화);
    if (받은단계.some(x => !x) || new Set(받은단계).size > 1) throw Error();
    인자.단계 = 받은단계[0] || '';
  } catch {
    console.error('사용: node tools/영상기준.js [편 폴더 | 컷표 파일 | 컷표영상 | 그래픽 | LAB] [--종류 LAB|그래픽|컷표영상] [--단계 기획|콘티|그림|굽기|편집|마감 (이미지=그림) | --step plan|conti|image|motion|edit|finish] [--json]'); return 2;
  }
  try {
    const 결과 = 기준읽기(인자.positionals[0], { 종류: 인자.values.종류 });
    const 단계 = 인자.단계;
    if (!단계) { console.log(인자.values.json ? JSON.stringify(결과) : 기준글(결과)); return 0; }
    // --json --단계 — 단계글과 단계 요약 중심. 대조에 쓰는 머리 칸(기준판 · 피드백판 · 공용/원격 커밋)만 함께 두고 점검표 · 원문 장문은 뺀다.
    const 자료 = 단계자료(결과, 단계);
    console.log(인자.values.json ? JSON.stringify({ 기준판: 결과.기준판, 피드백판: 결과.피드백판, 길: 결과.길, 공용작업본: 결과.공용작업본,
      공용커밋: 결과.공용커밋, 원격커밋: 결과.원격커밋, 원격원문: 결과.원격원문, 단계, 단계요약: 자료.요약, 단계글: 자료.글 }) : 자료.글); return 0;
  } catch (e) { console.error(`영상 기준을 읽지 못했습니다. ${e.message} 원문을 확인한 뒤 같은 명령으로 다시 실행하세요.`); return 1; }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { 기준읽기, 기준글, 단계자료, 단계정규화, 단계목록, 색인고르기, 출처, 팩자리, 실사학습자리, 실사편인가, 실사학습참고읽기,
  막는줄최대, 취향자리, 취향참고읽기, 이력단계줄, main };
