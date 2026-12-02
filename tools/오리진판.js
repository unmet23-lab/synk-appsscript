#!/usr/bin/env node
'use strict';
/**
 * 오리진 판(2026-12-02) — 총괄 · 수집 · 기획 · 구현이 이어 달릴 때 넘기는 「만들 것 한 장」들이 놓이는 곳의 약속을 기계로 지킨다.
 *
 * 왜: 12-02 유호님이 한 몸으로 수집부터 검사까지 하던 바퀴를 없애고 역할이 한 줄로 이어 달리게 바꾸셨다.
 *   역할 사이에 넘어가는 것은 기획 한 장뿐이라, 그 한 장의 약속이 무너지면 뒤 역할이 모두 흔들린다. 지키는 것은 셋이다.
 *   ① 기획 한 장이 근거 · 참고 사례 · 완료 조건을 갖췄는지 본다(구현이 뭘 만들지 몰라 평균적인 결과물을 내는 것을 막는다).
 *   ② 검수를 거치지 않고는 「반영됨」으로 못 간다(만든 쪽이 스스로 통과시키는 것을 막는다).
 *   ③ 역할마다 재는 숫자를 낸다(숫자가 나빠진 역할의 지시문을 총괄이 고친다).
 *
 * 쓰는 법:
 *   node tools/오리진판.js 보기 [--부서 <부서>] [--상태 <상태>|전부] [--원격] [--json]
 *   node tools/오리진판.js 다음 [--수 2] [--원격] [--json]
 *   node tools/오리진판.js 새로 <부서> <slug> --제목 "<제목>" [--크기 작음|중간|큼] [--차례 N] [--상태 기획됨|설계중] [--누가 "<역할>"]
 *   node tools/오리진판.js 상태 <id> <새 상태> --누가 "<역할 · 회차>" [--글 "<한 줄>"] [--검수 "<값>"] [--검수자 "<누가 봤나>"] [--검수묶음 "<이름>"] [--결과 "<경로 · 주소>"] [--유호님 "<값>"]
 *   node tools/오리진판.js 적기 <id> --글 "<한 줄>" [--지적 | --놓음 | --설계검토] [--누가 "<역할 · 회차>"]
 *   node tools/오리진판.js 점검 [<id>…] [--원격] [--json]
 *   node tools/오리진판.js 숫자 [--일수 14] [--원격] [--json]
 *
 * 판 폴더: docs/오리진/판/<id>.md. 시험과 다른 뿌리는 SYNK_ORIGIN_BOARD_DIR로 덮는다. README.md와 . · _로 시작하는 파일은 장이 아니다.
 * 크기: 작음은 바로 만든다. 중간은 만들기 전에 Fable 설계 검토 기록(적기 --설계검토)만 있으면 되고, 큼은 거기에 유호님 「보셨음:」까지 있어야 한다.
 * --원격(읽는 명령만): 저장소 뿌리에서 origin master를 받아(60초, 실패해도 계속) origin/master의 docs/오리진/판/을 읽는다.
 *   공용 작업본이 origin을 못 따라간 날에도 새 장을 놓치지 않게 하려는 것이다. git이 안 되면 이 사본의 판으로 읽고 첫 줄에 알린다.
 *   저장소 뿌리는 SYNK_ORIGIN_BOARD_GIT로 덮는다(시험이 실제 저장소의 원격을 건드리지 않게).
 * 적기: 상태는 그대로 두고 기록 줄 하나만 덧붙인다. 상태 자리와 받는 상태는 이렇다(버림인 장에는 어느 것도 적지 않는다).
 *   적음(기본): 메모. 오래 걸리는 회차가 살아 있다고 알리는 데도 쓴다.
 *   지적(--지적): 반영됨 · 닫음에만. 반영된 결과물에 다시 지적이 왔는데 그 자리에서 고쳐져 장을 다시 열지 않은 경우.
 *   놓음(--놓음): 만드는중 · 검수중에만. 회차가 못 끝내고 손을 뗄 때 남긴다. 마지막 줄이 놓음이면 다음이 시간을 따지지 않고 바로 이어받기로 낸다.
 *   설계검토(--설계검토): 설계중 · 유호님께 · 기획됨 · 보류에만. 누가 봤고 무엇을 고쳤는지 적는다. 중간 · 큼은 이 줄이 있어야 만들기 시작한다.
 * 끝 코드: 0 됨, 1 점검에 걸림 · 장 파일이 깨짐 · 읽는 사이 남이 고침, 2 쓰는 법이 틀림(잘못된 id · 없는 장 포함), 3 옮김이나 새로 만들기 · 적기를 거절함.
 *
 * 규칙:
 *   - 기획됨 → 만드는중은 그 장이 점검을 통과해야 한다(다음이 빼는 장을 상태로 바로 집지 못하게).
 *   - --검수 · --검수자 · --검수묶음은 검수중에서 반영됨 · 기획됨으로 나갈 때만 받는다. 만드는중 · 검수중으로 들어갈 때는 머리의 검수 값을 비운다
 *     (지난 회차의 「첫 검수 통과」가 남아 다시 지적받은 장이 검수 없이 반영되지 않게).
 *   - 「검수 없음(내부 도구)」는 검수 행이 내부 도구인 장만 받고(부서와 무관), 검수 행이 내부 도구인 장의 통과 값은 그것뿐이다.
 *     「통과 못 함」으로 되돌리는 것은 어느 검수 행이든 된다.
 *   - 검수중에서 나갈 때는 --검수자가 있어야 한다(검수 없음(내부 도구)만 빼고). 검수자 글에 「대체」가 든 통과는 「대체 검수로 통과」로 따로 센다.
 *     --검수묶음은 막지 않고(영상 관문처럼 검수묶음을 쓰지 않는 검수도 있다), 이름 없이 통과한 판정을 숫자에서 따로 센다.
 *   - 기록 줄의 글 앞에는 이번에 준 값이 「검수 「…」 검수자 「…」 검수묶음 「…」 결과 「…」 유호님 「…」」로 붙는다. 숫자는 이 기록을 센다.
 *   - 상태 꼴이 아닌 기록 줄(바퀴 시절에서 옮겨 온 줄 등)은 점검을 막지 않고 「참고」로만 알리며, 숫자에서 빠진다.
 *   - 다음은 마지막 줄이 놓음이거나 마지막 기록이 3시간 넘게 지난(한 회차 한도가 2시간) 만드는중 · 검수중을 「이어받기」로 먼저 낸다.
 *   - 점검: 머리의 상태가 기록의 마지막 상태 줄(적음 · 지적 · 놓음 · 설계검토 줄은 빼고)과 같아야 한다.
 *     「완료 조건」에 「검수 행: 고객 화면|백엔드|콘텐츠|내부 도구」 줄이 꼭 하나 있어야 하고(끝 마침표는 받음),
 *     검수 행이 고객 화면이면 「재는 값」에 「- 들어올 길: …」과 「- 핵심 행동: …」이 내용과 함께 있어야 한다.
 *   - 숫자의 기획 비율은 이 기간에 한 번이라도 집힌(만드는중에 간) 장 가운데, 이 기간에 되돌림(만드는중 · 검수중 → 기획됨) 없이 간 장이다.
 *
 * 시험: node --test tests/오리진판.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 상태목록 = ['설계중', '유호님께', '기획됨', '만드는중', '검수중', '반영됨', '닫음', '보류', '버림'];
const 부서목록 = ['LAB', 'SHIFT', 'PULSE', 'PATH', '전체'];
const 크기목록 = ['작음', '중간', '큼'];
const 설계검토크기 = new Set(['중간', '큼']);
const 머리열쇠 = ['상태', '부서', '크기', '차례', '만든날', '결과', '검수', '유호님'];
const 절이름 = ['한 문장', '근거', '참고할 최고 사례', '만들 것', '하지 않을 것', '완료 조건', '재는 값', '기록'];
const 보기차례 = ['유호님께', '검수중', '만드는중', '기획됨', '설계중', '반영됨', '보류', '닫음', '버림'];
const 초안상태 = new Set(['설계중', '보류', '버림']);
const 끝상태 = new Set(['닫음', '버림']);
const 옮김표 = {
  설계중: ['유호님께', '기획됨', '보류', '버림'],
  유호님께: ['기획됨', '설계중', '보류', '버림'],
  기획됨: ['만드는중', '설계중', '보류', '버림'],
  만드는중: ['검수중', '기획됨', '보류'],
  검수중: ['반영됨', '만드는중', '기획됨', '보류'],
  반영됨: ['닫음', '만드는중'],
  보류: ['기획됨', '버림'],
  닫음: [],
  버림: [],
};
const 검수값식 = /^(?:첫 검수 통과|고쳐서 통과\(([1-9]\d*)회\)|통과 못 함|검수 없음\(내부 도구\))$/;
const 통과검수식 = /^(?:첫 검수 통과|고쳐서 통과\([1-9]\d*회\)|검수 없음\(내부 도구\))$/;
const 유호님값식 = /^(?:보일 것|보셨음|차례):\s*\S/;
const 유호님기다림식 = /^(?:보일 것|차례):\s*\S/;
const 슬러그식 = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const 아이디식 = new RegExp(`^(\\d{2})(\\d{2})(\\d{2})-(${부서목록.join('|')})-(.+)$`);
// 적기 줄의 종류와, 그 줄을 받는 장의 상태(버림은 어느 것도 받지 않는다).
const 적기받는상태 = {
  적음: 상태목록.filter((s) => s !== '버림'),
  지적: ['반영됨', '닫음'],
  놓음: ['만드는중', '검수중'],
  설계검토: ['설계중', '유호님께', '기획됨', '보류'],
};
const 적기종류 = Object.keys(적기받는상태);
const 기록식 = new RegExp(`^- (\\d{4}-\\d{2}-\\d{2}) (\\d{2}:\\d{2}) (.+?): (${[...상태목록, ...적기종류].join('|')})(?: — (.*))?$`);
const 검수행목록 = ['고객 화면', '백엔드', '콘텐츠', '내부 도구'];
const 이어받을상태 = new Set(['만드는중', '검수중']);
const 원격경로 = 'docs/오리진/판';
const 원격받기MS = 60 * 1000;
// 한 회차 한도가 2시간이라, 놓음 없이 3시간 넘게 조용하면 그 회차는 죽은 것으로 본다.
const 끊김MS = 3 * 3600 * 1000;
const 기본수 = 2;
const 기본일수 = 14;
const 기본누가 = '기획';
const 기본적은이 = '총괄';

class 판오류 extends Error {
  constructor(코드, 글) {
    super(글);
    this.name = '판오류';
    this.코드 = 코드;
  }
}

// ── 날짜(한국 시각) ─────────────────────────────────────────────────────

function KST(ms = Date.now()) {
  const iso = new Date(ms + 9 * 3600 * 1000).toISOString();
  return { 날: iso.slice(0, 10), 시각: iso.slice(11, 16), 짧은날: `${iso.slice(2, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}` };
}

/** 'YYYY-MM-DD' → 그날 UTC 0시 ms(날 셈 전용). 틀리면 null. */
function 날ms(날) {
  if (typeof 날 !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(날)) return null;
  const [y, m, d] = 날.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return t;
}

function 날더하기(날, n) {
  return new Date(날ms(날) + n * 86400000).toISOString().slice(0, 10);
}

function 날차(뒤, 앞) {
  return Math.round((날ms(뒤) - 날ms(앞)) / 86400000);
}

function 기록시점(날, 시각) {
  const t = Date.parse(`${날}T${시각}:00+09:00`);
  return Number.isFinite(t) ? t : null;
}

// ── id ──────────────────────────────────────────────────────────────────

/** '<YYMMDD>-<부서>-<slug>' → { 날, 부서, slug } 또는 null. */
function id풀기(id) {
  const m = 아이디식.exec(String(id || ''));
  if (!m) return null;
  const 날 = `20${m[1]}-${m[2]}-${m[3]}`;
  if (날ms(날) === null || !슬러그식.test(m[5])) return null;
  return { 날, 부서: m[4], slug: m[5] };
}

// ── 판 폴더와 장 읽기 ───────────────────────────────────────────────────

function 판폴더(옵션 = {}) {
  return path.resolve(옵션.폴더 || process.env.SYNK_ORIGIN_BOARD_DIR || path.join(__dirname, '..', 'docs', '오리진', '판'));
}

function 장파일인가(이름) {
  return 이름.endsWith('.md') && 이름 !== 'README.md' && !이름.startsWith('.') && !이름.startsWith('_');
}

function 장파일들(폴더) {
  if (!fs.existsSync(폴더)) return [];
  return fs.readdirSync(폴더, { withFileTypes: true })
    .filter((d) => d.isFile() && 장파일인가(d.name))
    .map((d) => d.name)
    .sort();
}

/** 줄끝을 줄마다 그대로 들고 나눈다. 다시 이으면 원래 글과 한 글자도 다르지 않다. */
function 줄나누기(글) {
  const 조각 = 글.split(/(\r\n|\n)/);
  const 줄들 = [];
  for (let i = 0; i < 조각.length; i += 2) 줄들.push({ 글: 조각[i], 끝: 조각[i + 1] || '' });
  const 끝줄 = 줄들[줄들.length - 1];
  if (끝줄 && 끝줄.글 === '' && 끝줄.끝 === '') 줄들.pop();
  return 줄들;
}

function 줄잇기(줄들) {
  return 줄들.map((l) => l.글 + l.끝).join('');
}

function 주된줄끝(줄들) {
  let crlf = 0;
  let lf = 0;
  for (const l of 줄들) {
    if (l.끝 === '\r\n') crlf += 1;
    else if (l.끝 === '\n') lf += 1;
  }
  return crlf > 0 && crlf >= lf ? '\r\n' : '\n';
}

function 기록덧말풀기(글) {
  const 값 = {};
  let 남은 = String(글 || '');
  for (;;) {
    const m = /^(검수묶음|검수자|검수|결과|유호님) 「([^」]*)」\s*/.exec(남은);
    if (!m) break;
    값[m[1]] = m[2];
    남은 = 남은.slice(m[0].length);
  }
  return { 값, 글: 남은 };
}

/** 장 파일의 글 → 장 객체. 파일 이름이 있으면 id로 쓴다. */
function 장풀기(raw, 경로 = '') {
  const bom = raw.startsWith('\uFEFF');
  const 줄들 = 줄나누기(bom ? raw.slice(1) : raw);
  const 파일 = 경로 ? path.basename(경로) : '';
  const id = 파일.replace(/\.md$/, '');
  const 장 = {
    파일, 경로, id, id정보: id풀기(id), bom, 줄들,
    제목: null, 제목줄: -1, 머리: {}, 머리줄: {}, 겹친열쇠: [],
    절: new Map(), 겹친절: [], 기록: [], 적은기록: [], 깨진기록: [], 마지막줄: null,
  };

  let 첫절 = 줄들.length;
  for (let i = 0; i < 줄들.length; i += 1) {
    if (/^##(?!#)[ \t]+\S/.test(줄들[i].글)) { 첫절 = i; break; }
  }
  for (let i = 0; i < 첫절; i += 1) {
    const t = 줄들[i].글;
    if (장.제목 === null) {
      const m = /^#(?!#)[ \t]*(.*?)[ \t]*$/.exec(t);
      if (m) { 장.제목 = m[1]; 장.제목줄 = i; continue; }
    }
    const k = /^- (상태|부서|크기|차례|만든날|결과|검수|유호님):(.*)$/.exec(t);
    if (!k) continue;
    if (Object.prototype.hasOwnProperty.call(장.머리, k[1])) 장.겹친열쇠.push(k[1]);
    else { 장.머리[k[1]] = k[2].trim(); 장.머리줄[k[1]] = i; }
  }

  let 지금 = null;
  for (let i = 첫절; i < 줄들.length; i += 1) {
    const m = /^##(?!#)[ \t]+(.+?)[ \t]*$/.exec(줄들[i].글);
    if (!m) continue;
    if (지금) 지금.끝 = i;
    지금 = { 이름: m[1], 머리줄: i, 시작: i + 1, 끝: 줄들.length };
    if (장.절.has(m[1])) 장.겹친절.push(m[1]);
    else 장.절.set(m[1], 지금);
  }

  for (const 줄 of 절줄(장, '기록')) {
    const t = 줄.trim();
    if (!t || t.startsWith('<!--')) continue;
    const m = 기록식.exec(t);
    const 시점 = m && 날ms(m[1]) !== null ? 기록시점(m[1], m[2]) : null;
    if (!m || 시점 === null) { 장.깨진기록.push(t); continue; }
    // 적기 줄(적음 · 지적 · 놓음 · 설계검토)은 상태를 바꾸지 않으므로 옮김 사슬(이전 상태)에 끼우지 않는다.
    if (적기종류.includes(m[4])) {
      장.마지막줄 = { 날: m[1], 시각: m[2], 누가: m[3], 종류: m[4], 글: m[5] || '', ms: 시점 };
      장.적은기록.push(장.마지막줄);
      continue;
    }
    const 덧 = 기록덧말풀기(m[5]);
    장.마지막줄 = { 날: m[1], 시각: m[2], 누가: m[3], 종류: '상태', 상태: m[4], 글: 덧.글, 덧말: 덧.값, ms: 시점 };
    장.기록.push(장.마지막줄);
  }
  장.기록.forEach((e, i) => { e.이전 = i ? 장.기록[i - 1].상태 : null; });
  return 장;
}

function 장불러오기(경로) {
  return 장풀기(fs.readFileSync(경로, 'utf8'), 경로);
}

function 판읽기(옵션 = {}) {
  const 폴더 = 판폴더(옵션);
  return 장파일들(폴더).map((f) => 장불러오기(path.join(폴더, f)));
}

function 저장소뿌리(옵션 = {}) {
  return path.resolve(옵션.저장소 || process.env.SYNK_ORIGIN_BOARD_GIT || path.join(__dirname, '..'));
}

function git(뿌리, args, 한도 = 30000) {
  return spawnSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd: 뿌리, timeout: 한도, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
}

const git됨 = (r) => !r.error && r.status === 0;

/** origin/master의 판. 읽지 못하면 null(받아 오기 실패만으로는 null이 아니다 — 마지막으로 받은 origin/master를 읽는다). */
function 원격판읽기(옵션 = {}) {
  const 뿌리 = 저장소뿌리(옵션);
  if (!fs.existsSync(뿌리)) return null;
  const 받기 = git(뿌리, ['fetch', 'origin', 'master', '--quiet'], 원격받기MS);
  const 목록 = git(뿌리, ['ls-tree', '-r', '-z', '--name-only', 'origin/master', '--', `${원격경로}/`]);
  if (!git됨(목록)) return null;
  const 경로들 = 목록.stdout.toString('utf8').split('\0')
    .filter((p) => p && path.posix.dirname(p) === 원격경로 && 장파일인가(path.posix.basename(p)))
    .sort();
  const 장들 = [];
  for (const p of 경로들) {
    const 글 = git(뿌리, ['show', `origin/master:${p}`]);
    if (!git됨(글)) return null;
    장들.push(장풀기(글.stdout.toString('utf8'), `origin/master:${p}`));
  }
  return { 장들, 안내: git됨(받기) ? [] : ['원격에서 새로 받아 오지 못해 마지막으로 받은 origin/master로 봄'] };
}

/** 읽는 명령이 쓰는 판. 옵션.원격이면 origin/master, 못 읽으면 이 사본으로 돌아가고 안내를 붙인다. */
function 판불러오기(옵션 = {}) {
  if (옵션.원격) {
    const r = 원격판읽기(옵션);
    if (r) return { 장들: r.장들, 출처: 'origin/master', 안내: r.안내 };
    return { 장들: 판읽기(옵션), 출처: '이 사본', 안내: ['원격을 못 읽어 이 사본의 판으로 봄'] };
  }
  return { 장들: 판읽기(옵션), 출처: '이 사본', 안내: [] };
}

function 절줄(장, 이름) {
  const s = 장.절.get(이름);
  if (!s) return [];
  return 장.줄들.slice(s.시작, s.끝).map((l) => l.글);
}

/** 절의 내용 줄(빈 줄, 주석, 글 없는 목록 표시만 있는 줄은 뺀다). */
function 내용줄(장, 이름) {
  return 절줄(장, 이름).join('\n').replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && l.replace(/^[-*+]\s*(?:\[[ xX]\]\s*)?/, '').trim());
}

function 유호님봄(값) {
  return /^보셨음:\s*\S/.test(String(값 || ''));
}

function 차례값(장) {
  const v = String(장.머리.차례 || '');
  return /^[1-9]\d*$/.test(v) ? Number(v) : Infinity;
}

function 장비교(a, b) {
  return (차례값(a) - 차례값(b))
    || String(a.머리.만든날 || '').localeCompare(String(b.머리.만든날 || ''))
    || a.id.localeCompare(b.id);
}

function 요약(장) {
  const h = 장.머리;
  const 차례 = /^[1-9]\d*$/.test(String(h.차례 || '')) ? Number(h.차례) : (h.차례 ?? null);
  return {
    id: 장.id, 상태: h.상태 ?? null, 부서: h.부서 ?? null, 크기: h.크기 ?? null, 차례,
    제목: 장.제목 || '', 만든날: h.만든날 ?? null, 결과: h.결과 ?? '', 검수: h.검수 ?? '', 유호님: h.유호님 ?? '',
    경로: 장.경로,
  };
}

function 마지막기록ms(장) {
  let 최근 = null;
  for (const e of [...장.기록, ...장.적은기록]) if (최근 === null || e.ms > 최근) 최근 = e.ms;
  return 최근;
}

function 자르기(글, 최대 = 40) {
  const s = String(글 || '');
  return s.length <= 최대 ? s : `${s.slice(0, 최대 - 1)}…`;
}

/** 낱말 끝 글자에 받침이 있으면 「은」, 없으면 「는」. */
function 은는(낱말) {
  const c = String(낱말).charCodeAt(String(낱말).length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '은' : '는';
}

/** 「완료 조건」의 검수 행. { 값: 허용 값 하나 또는 null, 까닭: 걸린 까닭 또는 null } */
function 검수행풀기(장) {
  if (!장.절.has('완료 조건')) return { 값: null, 까닭: null };
  const 행들 = 내용줄(장, '완료 조건').map((l) => /^(?:[-*]\s+)?검수 행:\s*(.*?)\.?\s*$/.exec(l)).filter(Boolean).map((m) => m[1]);
  if (!행들.length) return { 값: null, 까닭: `「완료 조건」에 「검수 행: ${검수행목록.join('|')}」 줄이 없다` };
  if (행들.length > 1) return { 값: null, 까닭: `「완료 조건」의 검수 행 줄이 ${행들.length}개다(하나만)` };
  if (!검수행목록.includes(행들[0])) return { 값: null, 까닭: `검수 행은 ${검수행목록.join(', ')} 가운데 하나다: ${행들[0] || '비어 있음'}` };
  return { 값: 행들[0], 까닭: null };
}

function 설계검토있음(장) {
  return 장.적은기록.some((e) => e.종류 === '설계검토');
}

// ── 점검 ────────────────────────────────────────────────────────────────

/** 장 하나의 까닭 목록. 빈 배열이면 통과. 설계중 · 보류 · 버림은 머리와 절 이름만 본다. */
function 장점검(장) {
  const 까닭 = [];
  const h = 장.머리;
  if (!장.id정보) 까닭.push(`파일 이름이 id 꼴(YYMMDD-부서-slug.md)이 아니다: ${장.파일 || '(이름 없음)'}`);
  if (!장.제목) 까닭.push('제목 줄(# …)이 없거나 비었다');
  for (const k of 머리열쇠) if (!(k in h)) 까닭.push(`머리 열쇠 「${k}」가 없다`);
  for (const k of 장.겹친열쇠) 까닭.push(`머리 열쇠 「${k}」가 두 번 있다`);
  if ('상태' in h && !상태목록.includes(h.상태)) 까닭.push(`상태 값이 허용 값이 아니다: ${h.상태 || '비어 있음'}`);
  if ('부서' in h && !부서목록.includes(h.부서)) 까닭.push(`부서 값이 허용 값이 아니다: ${h.부서 || '비어 있음'}`);
  if ('크기' in h && !크기목록.includes(h.크기)) 까닭.push(`크기 값이 허용 값이 아니다: ${h.크기 || '비어 있음'}`);
  if ('차례' in h && !/^[1-9]\d*$/.test(h.차례)) 까닭.push(`차례는 1 이상 정수여야 한다: ${h.차례 || '비어 있음'}`);
  if ('만든날' in h && 날ms(h.만든날) === null) 까닭.push(`만든날이 YYYY-MM-DD 날짜가 아니다: ${h.만든날 || '비어 있음'}`);
  if ('검수' in h && h.검수 && !검수값식.test(h.검수)) 까닭.push(`검수 값이 허용 값이 아니다: ${h.검수}`);
  if ('유호님' in h && h.유호님 && !유호님값식.test(h.유호님)) 까닭.push(`유호님 값은 빈칸이거나 「보일 것: …」 「보셨음: …」 「차례: …」여야 한다: ${h.유호님}`);
  if (장.id정보 && 부서목록.includes(h.부서) && 장.id정보.부서 !== h.부서) 까닭.push(`파일 이름의 부서(${장.id정보.부서})와 머리의 부서(${h.부서})가 다르다`);
  for (const n of 절이름) if (!장.절.has(n)) 까닭.push(`절 「## ${n}」이 없다`);
  for (const n of 장.겹친절) if (절이름.includes(n)) 까닭.push(`절 「## ${n}」이 두 번 있다`);
  // 손으로 머리만 고친 장이 숫자를 틀리게 하지 않게, 머리의 상태는 기록의 마지막 상태 줄과 같아야 한다(초안도 본다).
  if (장.절.has('기록')) {
    const 마지막상태 = 장.기록.length ? 장.기록[장.기록.length - 1].상태 : null;
    if (!마지막상태) 까닭.push('기록에 상태 줄이 없다');
    else if ('상태' in h && h.상태 !== 마지막상태) 까닭.push(`머리의 상태(${h.상태 || '비어 있음'})와 기록의 마지막 상태 줄(${마지막상태})이 다르다`);
  }
  if (초안상태.has(h.상태)) return 까닭;

  const 있음 = (n) => 장.절.has(n);
  if (있음('한 문장') && !내용줄(장, '한 문장').length) 까닭.push('「한 문장」이 비었다');
  if (있음('만들 것') && !내용줄(장, '만들 것').length) 까닭.push('「만들 것」이 비었다');
  let 검수행 = null;
  if (있음('완료 조건')) {
    const n = 내용줄(장, '완료 조건').filter((l) => /^- \[[ xX]\]\s+\S/.test(l)).length;
    if (n < 3) 까닭.push(`「완료 조건」이 ${n}줄이다(「- [ ] …」 꼴로 3줄 이상)`);
    const 행 = 검수행풀기(장);
    if (행.까닭) 까닭.push(행.까닭);
    검수행 = 행.값;
  }
  if (h.검수 === '검수 없음(내부 도구)' && 검수행 !== '내부 도구') 까닭.push('「검수 없음(내부 도구)」는 검수 행이 내부 도구인 장에만 쓴다');
  if (검수행 === '내부 도구' && /^(?:첫 검수 통과|고쳐서 통과)/.test(h.검수 || '')) 까닭.push('검수 행이 내부 도구인 장의 통과 값은 「검수 없음(내부 도구)」뿐이다');
  if (있음('근거')) {
    const 줄 = 내용줄(장, '근거');
    if (!줄.length) 까닭.push('「근거」가 비었다');
    else if (h.부서 !== '전체' && !줄.some((l) => /https?:\/\/\S/.test(l) || l.includes('수집함/'))) {
      까닭.push('「근거」에 http(s) 주소나 수집함/ 경로가 든 줄이 없다');
    }
  }
  if (있음('참고할 최고 사례') && h.부서 !== '전체' && !내용줄(장, '참고할 최고 사례').some((l) => /https?:\/\/\S/.test(l))) {
    까닭.push('「참고할 최고 사례」에 http(s) 주소가 든 줄이 없다');
  }
  if (있음('재는 값')) {
    const 줄 = 내용줄(장, '재는 값');
    if (!줄.length) 까닭.push('「재는 값」이 비었다');
    // 공개한 화면은 손님이 어디서 들어오는지와 서버에서 셀 수 있는 행동 하나를 기획이 정해 둔다.
    if (검수행 === '고객 화면') {
      for (const 열쇠 of ['들어올 길', '핵심 행동']) {
        if (!줄.some((l) => new RegExp(`^- ${열쇠}:\\s*\\S`).test(l))) 까닭.push(`검수 행이 고객 화면인 장은 「재는 값」에 「- ${열쇠}: …」 줄이 내용과 함께 있어야 한다`);
      }
    }
  }
  return 까닭;
}

/** 통과를 막지는 않지만 알려 둘 것. 바퀴 시절에서 옮겨 온 기록 줄처럼 상태 꼴이 아닌 줄은 숫자에서 빠진다. */
function 장경고(장) {
  if (!장.깨진기록.length) return [];
  return [`「기록」 줄 ${장.깨진기록.length}개는 「- YYYY-MM-DD HH:MM 누가: 상태 — 글」 꼴이 아니라 숫자에서 빠진다(첫 줄: ${자르기(장.깨진기록[0])})`];
}

/** 판 전체나 고른 id들을 점검한다. ids의 꼴이 틀리면 판오류(2). */
function 점검(옵션 = {}) {
  const ids = Array.isArray(옵션.ids) ? 옵션.ids : [];
  for (const id of ids) if (!id풀기(id)) throw new 판오류(2, `id 꼴이 틀렸다: ${id} (YYMMDD-부서-slug)`);
  const { 장들, 출처, 안내 } = 판불러오기(옵션);
  const 결과 = [];
  const 한장 = (장) => {
    const 까닭 = 장점검(장);
    return { id: 장.id, 파일: 장.파일, 상태: 장.머리.상태 ?? null, 통과: !까닭.length, 까닭, 경고: 장경고(장) };
  };
  if (ids.length) {
    for (const id of ids) {
      const 장 = 장들.find((x) => x.id === id);
      결과.push(장 ? 한장(장) : { id, 파일: `${id}.md`, 상태: null, 통과: false, 까닭: ['장 파일이 없다'], 경고: [] });
    }
  } else {
    for (const 장 of 장들) 결과.push(한장(장));
  }
  return { 장수: 결과.length, 걸린수: 결과.filter((r) => !r.통과).length, 장: 결과, 출처, 안내 };
}

// ── 보기 · 다음 ─────────────────────────────────────────────────────────

function 보기순위(상태) {
  const i = 보기차례.indexOf(상태);
  return i === -1 ? 보기차례.length : i;
}

function 보기(옵션 = {}) {
  const 거를상태 = 옵션.상태 || '';
  if (거를상태 && 거를상태 !== '전부' && !상태목록.includes(거를상태)) throw new 판오류(2, `--상태는 ${상태목록.join(', ')}, 전부 가운데 하나다: ${거를상태}`);
  if (옵션.부서 && !부서목록.includes(옵션.부서)) throw new 판오류(2, `--부서는 ${부서목록.join(', ')} 가운데 하나다: ${옵션.부서}`);
  const { 장들: 전체, 출처, 안내 } = 판불러오기(옵션);
  const 장들 = 전체.filter((장) => {
    const s = 장.머리.상태;
    if (!거를상태) { if (끝상태.has(s)) return false; }
    else if (거를상태 !== '전부' && s !== 거를상태) return false;
    if (옵션.부서 && 장.머리.부서 !== 옵션.부서) return false;
    return true;
  });
  장들.sort((a, b) => (보기순위(a.머리.상태) - 보기순위(b.머리.상태)) || 장비교(a, b));
  return { 장: 장들.map(요약), 출처, 안내 };
}

/**
 * 구현이 집을 장. 이어받을 만드는중 · 검수중(마지막 줄이 놓음이거나, 마지막 기록이 3시간 넘게 지남)이 먼저,
 * 그다음 기획됨을 차례 · 만든날 순으로.
 */
function 다음(옵션 = {}) {
  const 지금 = typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now();
  const 수 = Number.isInteger(옵션.수) && 옵션.수 > 0 ? 옵션.수 : 기본수;
  const { 장들, 출처, 안내 } = 판불러오기(옵션);
  const 이어 = [];
  const 새 = [];
  const 뺀것 = [];
  for (const 장 of 장들) {
    const s = 장.머리.상태;
    let 이어받기 = false;
    let 놓임 = false;
    const 마지막 = 마지막기록ms(장);
    if (이어받을상태.has(s)) {
      // 못 끝낸 회차가 놓음을 남겼으면 시간을 따지지 않고 바로 넘긴다(끝에 적은 줄이 문턱을 다시 늘리지 않게).
      놓임 = Boolean(장.마지막줄 && 장.마지막줄.종류 === '놓음');
      if (!놓임 && 마지막 !== null && 지금 - 마지막 <= 끊김MS) continue;
      이어받기 = true;
    } else if (s !== '기획됨') continue;
    const 까닭 = [];
    if (장.머리.크기 === '큼' && !유호님봄(장.머리.유호님)) 까닭.push('크기 큼인데 유호님 값이 「보셨음:」이 아니다');
    if (설계검토크기.has(장.머리.크기) && !설계검토있음(장)) 까닭.push('설계 검토 기록이 없다');
    for (const x of 장점검(장)) 까닭.push(`점검: ${x}`);
    const 항목 = {
      ...요약(장), 이어받기, 끊긴상태: 이어받기 ? s : null, 놓임,
      마지막기록: 마지막 === null ? null : `${KST(마지막).날} ${KST(마지막).시각}`,
    };
    if (까닭.length) { 뺀것.push({ ...항목, 까닭 }); continue; }
    (이어받기 ? 이어 : 새).push({ 장, 항목 });
  }
  이어.sort((a, b) => 장비교(a.장, b.장));
  새.sort((a, b) => 장비교(a.장, b.장));
  return { 장: [...이어, ...새].slice(0, 수).map((x) => x.항목), 뺀것, 출처, 안내 };
}

// ── 새로 ────────────────────────────────────────────────────────────────

function 한줄값(이름, v) {
  if (v === undefined || v === null) return undefined;
  const s = String(v);
  if (/[\r\n]/.test(s)) throw new 판오류(2, `--${이름} 값은 한 줄이어야 한다`);
  return s.trim();
}

function 새장글({ 제목, 부서, 크기, 차례, 상태, 날, 시각, 누가 }) {
  const 줄 = [
    `# ${제목}`,
    '',
    `- 상태: ${상태}`,
    `- 부서: ${부서}`,
    `- 크기: ${크기}`,
    `- 차례: ${차례}`,
    `- 만든날: ${날}`,
    '- 결과:',
    '- 검수:',
    '- 유호님:',
    '',
  ];
  for (const n of 절이름) {
    줄.push(`## ${n}`, '');
    if (n === '기록') 줄.push(`- ${날} ${시각} ${누가}: ${상태} — 새로 만듦`);
  }
  if (줄[줄.length - 1] === '') 줄.pop();
  return `${줄.join('\n')}\n`;
}

function 새로(옵션 = {}) {
  const 부서 = String(옵션.부서 || '');
  const slug = String(옵션.slug || '');
  if (!부서목록.includes(부서)) throw new 판오류(2, `부서는 ${부서목록.join(', ')} 가운데 하나다: ${부서 || '(없음)'}`);
  if (!슬러그식.test(slug)) throw new 판오류(2, `slug는 영문 소문자 · 숫자 · 대시 3~40자이고 대시로 시작하거나 끝나지 않는다: ${slug || '(없음)'}`);
  const 제목 = 한줄값('제목', 옵션.제목);
  if (!제목) throw new 판오류(2, '--제목이 필요하다');
  const 크기 = 옵션.크기 === undefined ? '작음' : String(옵션.크기);
  if (!크기목록.includes(크기)) throw new 판오류(2, `--크기는 ${크기목록.join(', ')} 가운데 하나다: ${크기}`);
  const 상태 = 옵션.상태 === undefined ? '기획됨' : String(옵션.상태);
  if (!['기획됨', '설계중'].includes(상태)) throw new 판오류(2, `새 장의 --상태는 기획됨, 설계중 가운데 하나다: ${상태}`);
  const 누가 = 한줄값('누가', 옵션.누가) || 기본누가;
  let 차례 = 옵션.차례;
  if (차례 !== undefined && !/^[1-9]\d*$/.test(String(차례))) throw new 판오류(2, `--차례는 1 이상 정수다: ${차례}`);

  const 폴더 = 판폴더(옵션);
  const 때 = KST(typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now());
  const id = `${때.짧은날}-${부서}-${slug}`;
  const 경로 = path.join(폴더, `${id}.md`);
  if (fs.existsSync(경로)) throw new 판오류(3, `같은 id의 장이 이미 있다: ${id}`);
  if (차례 === undefined) {
    // 차례를 안 주면 아직 끝나지 않은 장들의 맨 뒤에 선다(줄을 새치기하지 않게).
    const 큰차례 = 판읽기({ 폴더 })
      .filter((장) => !끝상태.has(장.머리.상태) && 장.머리.상태 !== '반영됨')
      .map(차례값)
      .filter(Number.isFinite);
    차례 = 큰차례.length ? Math.max(...큰차례) + 1 : 1;
  }
  차례 = Number(차례);
  fs.mkdirSync(폴더, { recursive: true });
  try {
    fs.writeFileSync(경로, 새장글({ 제목, 부서, 크기, 차례, 상태, 날: 때.날, 시각: 때.시각, 누가 }), { encoding: 'utf8', flag: 'wx' });
  } catch (e) {
    if (e.code === 'EEXIST') throw new 판오류(3, `같은 id의 장이 이미 있다: ${id}`);
    throw e;
  }
  return { id, 경로, 상태, 차례, 크기 };
}

// ── 상태 옮기기 ─────────────────────────────────────────────────────────

/** 옮김이 규칙에 맞는지. 맞으면 null, 아니면 거절 까닭 한 줄. 효력은 이번 명령의 값을 덮은 머리다. */
function 옮김판정({ 이전, 새상태, 효력, 준값 = {}, 장 = null }) {
  if (끝상태.has(이전)) return `${이전}에서는 옮길 수 없다`;
  const 갈곳 = 옮김표[이전];
  if (!갈곳) return `지금 상태를 알 수 없다: ${이전}`;
  if (!갈곳.includes(새상태)) return `${이전} → ${새상태}는 허용된 옮김이 아니다(${이전}에서는 ${갈곳.join(', ')}로만 간다)`;
  const 검수에서나감 = 이전 === '검수중' && (새상태 === '반영됨' || 새상태 === '기획됨');
  if ((준값.검수 !== undefined || 준값.검수자 !== undefined || 준값.검수묶음 !== undefined) && !검수에서나감) {
    return '검수 값 · 검수자 · 검수묶음은 검수중에서 반영됨이나 기획됨으로 나갈 때만 적는다(만든 쪽이 미리 적어 두고 통과시키지 못하게)';
  }
  if (이전 === '유호님께' && 새상태 === '기획됨' && !유호님봄(효력.유호님)) {
    return '유호님께 → 기획됨은 유호님 값이 「보셨음:」으로 시작해야 한다';
  }
  if (이전 === '기획됨' && 새상태 === '만드는중') {
    if (효력.크기 === '큼' && !유호님봄(효력.유호님)) return '크기 큼인 장은 유호님 값이 「보셨음:」일 때만 만드는중으로 간다';
    if (설계검토크기.has(효력.크기) && 장 && !설계검토있음(장)) {
      return `크기 ${효력.크기}인 장은 설계 검토 기록(적기 --설계검토)이 있어야 만들기 시작한다`;
    }
    if (장) {
      const 까닭 = 장점검({ ...장, 머리: { ...장.머리, ...효력 } });
      if (까닭.length) return `점검에 걸린 장은 만들기 시작할 수 없다: ${까닭.join(' / ')}`;
    }
  }
  if (이전 === '만드는중' && 새상태 === '기획됨' && !준값.글) return '만드는중 → 기획됨(되돌림)은 --글로 까닭을 적어야 한다';
  if (이전 === '검수중' && 새상태 === '반영됨') {
    if (!통과검수식.test(효력.검수 || '')) {
      return `검수중 → 반영됨은 검수 값이 「첫 검수 통과」 「고쳐서 통과(N회)」 「검수 없음(내부 도구)」 가운데 하나여야 한다(지금: ${효력.검수 || '비어 있음'})`;
    }
    // 검수를 받지 않아도 되는지는 부서가 아니라 검수 행이 정한다.
    const 행 = 장 ? 검수행풀기(장).값 : null;
    if (행 === '내부 도구' && 효력.검수 !== '검수 없음(내부 도구)') return '검수 행이 내부 도구인 장의 통과 값은 「검수 없음(내부 도구)」뿐이다';
    if (행 !== '내부 도구' && 효력.검수 === '검수 없음(내부 도구)') return '「검수 없음(내부 도구)」는 검수 행이 내부 도구인 장에만 쓴다';
  }
  if (이전 === '검수중' && 새상태 === '기획됨') {
    if (준값.검수 !== '통과 못 함') return '검수중 → 기획됨은 --검수 "통과 못 함"이 필요하다';
    if (!준값.글) return '검수중 → 기획됨은 --글로 까닭을 적어야 한다';
  }
  // 누가 봤는지 모르는 판정을 막는다. 검수를 받지 않는 내부 도구만 뺀다.
  if (검수에서나감 && 효력.검수 !== '검수 없음(내부 도구)' && !준값.검수자) {
    return `검수중 → ${새상태}는 --검수자로 누가 봤는지 적어야 한다(예: "카본 → Fable", "Opus 대체(카본 한도)")`;
  }
  if (이전 === '반영됨' && 새상태 === '만드는중' && !준값.글) return '반영됨 → 만드는중(다시 지적)은 --글로 지적을 적어야 한다';
  return null;
}

function 잠깐(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** 읽은 뒤 남이 고치지 않았는지 보고, 임시 파일에 쓴 뒤 이름을 바꿔 넣는다. */
function 바꿔쓰기(경로, 원래글, 새글) {
  if (fs.readFileSync(경로, 'utf8') !== 원래글) throw new 판오류(1, '읽는 사이 다른 쪽이 이 장을 고쳤다. 다시 실행한다');
  const 임시 = path.join(path.dirname(경로), `.${path.basename(경로)}.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(임시, 새글, { encoding: 'utf8', flag: 'wx' });
  try {
    for (let n = 0; ; n += 1) {
      try { fs.renameSync(임시, 경로); return; } catch (e) {
        // Windows에서 편집기 · 백신이 잠깐 잡고 있으면 EPERM · EBUSY가 난다.
        if (n >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
        잠깐(50 * (n + 1));
      }
    }
  } catch (e) {
    try { fs.unlinkSync(임시); } catch { /* 이미 없음 */ }
    throw e;
  }
}

/** 고친 줄들을 원래 BOM과 함께 다시 잇는다. */
function 장글잇기(장) {
  return (장.bom ? '\uFEFF' : '') + 줄잇기(장.줄들);
}

/** 「## 기록」 절 끝에 한 줄을 넣는다. 파일 끝에 줄바꿈이 없던 모양도 지킨다. */
function 기록넣기(장, 새줄글) {
  const 줄들 = 장.줄들;
  const 줄끝 = 주된줄끝(줄들);
  const s = 장.절.get('기록');
  let 뒤 = -1;
  for (let i = s.끝 - 1; i >= s.시작; i -= 1) if (줄들[i].글.trim()) { 뒤 = i; break; }
  const 넣을것 = [];
  if (뒤 === -1) {
    if (s.시작 < s.끝) 뒤 = s.시작; // 제목 다음 빈 줄 뒤
    else { 뒤 = s.머리줄; 넣을것.push({ 글: '', 끝: 줄끝 }); }
  }
  const 앞줄 = 줄들[뒤];
  const 끝없던끝줄 = 뒤 === 줄들.length - 1 && 앞줄.끝 === '';
  if (끝없던끝줄) 앞줄.끝 = 줄끝;
  넣을것.push({ 글: 새줄글, 끝: 끝없던끝줄 ? '' : 줄끝 });
  줄들.splice(뒤 + 1, 0, ...넣을것);
}

/** 쓰는 명령(상태 · 적기)이 고칠 장을 연다. 없는 장은 2, 머리 · 기록 절이 깨진 장은 1. */
function 장열기(옵션, id) {
  if (!id풀기(id)) throw new 판오류(2, `id 꼴이 틀렸다: ${id || '(없음)'} (YYMMDD-부서-slug)`);
  const 경로 = path.join(판폴더(옵션), `${id}.md`);
  if (!fs.existsSync(경로)) throw new 판오류(2, `그런 장이 없다: ${id}`);
  const 원래글 = fs.readFileSync(경로, 'utf8');
  const 장 = 장풀기(원래글, 경로);
  const 빠진 = 머리열쇠.filter((k) => !(k in 장.머리));
  if (빠진.length) throw new 판오류(1, `머리 열쇠가 빠졌다(${빠진.join(', ')}). 점검으로 고친 뒤 다시 한다`);
  if (장.겹친열쇠.length) throw new 판오류(1, `머리 열쇠가 두 번 있다(${[...new Set(장.겹친열쇠)].join(', ')}). 점검으로 고친 뒤 다시 한다`);
  if (!장.절.has('기록')) throw new 판오류(1, '「## 기록」 절이 없다. 점검으로 고친 뒤 다시 한다');
  if (!상태목록.includes(장.머리.상태)) throw new 판오류(1, `지금 상태 값이 틀렸다: ${장.머리.상태 || '비어 있음'}`);
  return { 경로, 원래글, 장 };
}

function 상태옮기기(옵션 = {}) {
  const id = String(옵션.id || '');
  const 새상태 = String(옵션.새상태 || '');
  if (!id풀기(id)) throw new 판오류(2, `id 꼴이 틀렸다: ${id || '(없음)'} (YYMMDD-부서-slug)`);
  if (!상태목록.includes(새상태)) throw new 판오류(2, `상태는 ${상태목록.join(', ')} 가운데 하나다: ${새상태 || '(없음)'}`);
  const 누가 = 한줄값('누가', 옵션.누가);
  if (!누가) throw new 판오류(2, '--누가가 필요하다');
  const 준값 = {
    글: 한줄값('글', 옵션.글),
    검수: 한줄값('검수', 옵션.검수),
    검수자: 한줄값('검수자', 옵션.검수자),
    검수묶음: 한줄값('검수묶음', 옵션.검수묶음),
    결과: 한줄값('결과', 옵션.결과),
    유호님: 한줄값('유호님', 옵션.유호님),
  };
  if (준값.검수 !== undefined && !검수값식.test(준값.검수)) {
    throw new 판오류(2, `--검수는 「첫 검수 통과」 「고쳐서 통과(N회)」 「통과 못 함」 「검수 없음(내부 도구)」 가운데 하나다: ${준값.검수}`);
  }
  if (준값.유호님 && !유호님값식.test(준값.유호님)) throw new 판오류(2, `--유호님은 빈칸이거나 「보일 것: …」 「보셨음: …」 「차례: …」다: ${준값.유호님}`);

  const { 경로, 원래글, 장 } = 장열기(옵션, id);
  const 이전 = 장.머리.상태;

  const 효력 = { ...장.머리 };
  for (const k of ['결과', '검수', '유호님']) if (준값[k] !== undefined) 효력[k] = 준값[k];
  const 거절 = 옮김판정({ 이전, 새상태, 효력, 준값, 장 });
  if (거절) throw new 판오류(3, 거절);

  const 바꿀 = { 상태: 새상태 };
  for (const k of ['결과', '검수', '유호님']) if (준값[k] !== undefined) 바꿀[k] = 준값[k];
  if (준값.검수 === undefined && (새상태 === '만드는중' || 새상태 === '검수중') && 장.머리.검수) 바꿀.검수 = '';
  for (const [k, v] of Object.entries(바꿀)) {
    장.줄들[장.머리줄[k]].글 = v ? `- ${k}: ${v}` : `- ${k}:`;
  }

  const 때 = KST(typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now());
  const 덧말 = [];
  const 기록검수 = 준값.검수 !== undefined ? 준값.검수 : (새상태 === '반영됨' ? 효력.검수 : '');
  if (기록검수) 덧말.push(`검수 「${기록검수}」`);
  if (준값.검수자) 덧말.push(`검수자 「${준값.검수자}」`);
  if (준값.검수묶음) 덧말.push(`검수묶음 「${준값.검수묶음}」`);
  if (준값.결과) 덧말.push(`결과 「${준값.결과}」`);
  if (준값.유호님) 덧말.push(`유호님 「${준값.유호님}」`);
  if (준값.글) 덧말.push(준값.글);
  const 기록줄 = `- ${때.날} ${때.시각} ${누가}: ${새상태}${덧말.length ? ` — ${덧말.join(' ')}` : ''}`;
  기록넣기(장, 기록줄);

  바꿔쓰기(경로, 원래글, 장글잇기(장));
  return { id, 이전, 새상태, 경로, 기록줄 };
}

/**
 * 상태는 그대로 두고 기록 줄 하나만 덧붙인다. 종류는 적음(기본) · 지적 · 놓음 · 설계검토 가운데 하나이고,
 * 종류마다 받는 상태는 적기받는상태를 따른다. 버림인 장에는 어느 것도 적지 않는다.
 */
function 적기(옵션 = {}) {
  const id = String(옵션.id || '');
  if (!id풀기(id)) throw new 판오류(2, `id 꼴이 틀렸다: ${id || '(없음)'} (YYMMDD-부서-slug)`);
  const 고른 = ['지적', '놓음', '설계검토'].filter((k) => 옵션[k]);
  if (고른.length > 1) throw new 판오류(2, `--지적, --놓음, --설계검토는 하나만 준다(받은 것: ${고른.join(', ')})`);
  const 종류 = 고른[0] || '적음';
  const 글 = 한줄값('글', 옵션.글);
  if (!글) throw new 판오류(2, '--글이 필요하다');
  const 누가 = 한줄값('누가', 옵션.누가) || 기본적은이;
  const { 경로, 원래글, 장 } = 장열기(옵션, id);
  const 상태 = 장.머리.상태;
  if (상태 === '버림') throw new 판오류(3, '버림인 장에는 적지 않는다');
  if (!적기받는상태[종류].includes(상태)) {
    const 덧 = 종류 === '지적' ? '. 다시 고칠 일이면 상태로 옮긴다' : '';
    throw new 판오류(3, `--${종류}${은는(종류)} ${적기받는상태[종류].join(', ')}인 장에만 적는다(지금 ${상태}${덧})`);
  }
  const 때 = KST(typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now());
  const 기록줄 = `- ${때.날} ${때.시각} ${누가}: ${종류} — ${글}`;
  기록넣기(장, 기록줄);
  바꿔쓰기(경로, 원래글, 장글잇기(장));
  return { id, 상태, 종류, 경로, 기록줄 };
}

// ── 숫자 ────────────────────────────────────────────────────────────────

function 비율(분자, 분모) {
  return { 분자, 분모, 비율: 분모 ? 분자 / 분모 : null };
}

function 중간값(수들) {
  if (!수들.length) return null;
  const s = [...수들].sort((a, b) => a - b);
  const h = Math.floor(s.length / 2);
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

/** 최근 N일(오늘 포함, 한국 날짜, 기록 줄의 날짜 기준)로 역할별 숫자를 센다. */
function 숫자(옵션 = {}) {
  const 일수 = Number.isInteger(옵션.일수) && 옵션.일수 > 0 ? 옵션.일수 : 기본일수;
  const 오늘 = KST(typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now()).날;
  const 시작 = 날더하기(오늘, -(일수 - 1));
  const 안 = (날) => typeof 날 === 'string' && 날 >= 시작 && 날 <= 오늘;
  const { 장들, 출처, 안내 } = 판불러오기(옵션);

  const 상태별 = Object.fromEntries(상태목록.map((s) => [s, 0]));
  for (const 장 of 장들) {
    const s = 상태목록.includes(장.머리.상태) ? 장.머리.상태 : '알 수 없음';
    상태별[s] = (상태별[s] || 0) + 1;
  }

  // 기획: 이 기간에 한 번이라도 집힌(만드는중에 간) 장 가운데, 이 기간에 되돌림(만드는중 · 검수중 → 기획됨) 없이 간 장.
  // 아직 아무도 집지 않은 장은 기획이 좋은지 나쁜지 모르므로 분모에 넣지 않는다.
  const 만든 = 장들.filter((장) => 날ms(장.머리.만든날) !== null && 안(장.머리.만든날));
  const 집힌 = 장들.filter((장) => 장.기록.some((e) => e.상태 === '만드는중' && 안(e.날)));
  const 깨끗 = 집힌.filter((장) => !장.기록.some((e) => 안(e.날) && e.상태 === '기획됨' && (e.이전 === '만드는중' || e.이전 === '검수중')));

  // 검수: 이 기간에 검수중으로 들어간 장의, 이 기간 판정(검수중에서 나가며 적힌 검수 값)
  let 들어간장 = 0;
  let 첫통과 = 0;
  let 고쳐통과 = 0;
  let 고침합 = 0;
  let 통과못함 = 0;
  let 검수없음 = 0;
  let 대체통과 = 0;
  let 묶음없는통과 = 0;
  let 다시지적옮김 = 0;
  let 지적줄 = 0;
  const 반영일들 = [];
  for (const 장 of 장들) {
    if (장.기록.some((e) => e.상태 === '검수중' && 안(e.날))) {
      들어간장 += 1;
      for (const e of 장.기록) {
        if (!안(e.날) || e.이전 !== '검수중') continue;
        const v = e.덧말.검수 || '';
        const 대체 = String(e.덧말.검수자 || '').includes('대체');
        const 진짜통과 = v === '첫 검수 통과' || /^고쳐서 통과\([1-9]\d*회\)$/.test(v);
        if (진짜통과) {
          if (대체) 대체통과 += 1;
          if (!e.덧말.검수묶음) 묶음없는통과 += 1;
        }
        if (v === '첫 검수 통과') 첫통과 += 1;
        else if (/^고쳐서 통과\(([1-9]\d*)회\)$/.test(v)) {
          고쳐통과 += 1;
          고침합 += Number(/\((\d+)회\)/.exec(v)[1]);
        } else if (v === '통과 못 함') 통과못함 += 1;
        else if (v === '검수 없음(내부 도구)') 검수없음 += 1;
      }
    }
    // 반영 뒤 다시 지적: 장을 다시 연 옮김(반영됨 → 만드는중)과, 다시 열지 않고 적어 둔 지적 줄을 합친다.
    for (const e of 장.기록) if (안(e.날) && e.이전 === '반영됨' && e.상태 === '만드는중') 다시지적옮김 += 1;
    for (const e of 장.적은기록) if (안(e.날) && e.종류 === '지적') 지적줄 += 1;
    const 첫반영 = 장.기록.find((e) => e.상태 === '반영됨');
    if (첫반영 && 안(첫반영.날) && 날ms(장.머리.만든날) !== null) 반영일들.push(날차(첫반영.날, 장.머리.만든날));
  }
  const 판정 = 첫통과 + 고쳐통과 + 통과못함;
  const 통과 = 첫통과 + 고쳐통과;

  // 유호님: 상태가 유호님께이거나 유호님 값이 「보일 것:」 「차례:」인 열린 장. 기다림은 그 값을 적은(유호님께로 간) 마지막 기록부터.
  const 기다림 = [];
  for (const 장 of 장들) {
    if (끝상태.has(장.머리.상태)) continue;
    if (장.머리.상태 !== '유호님께' && !유호님기다림식.test(장.머리.유호님 || '')) continue;
    let 시작날 = null;
    for (let i = 장.기록.length - 1; i >= 0; i -= 1) {
      const e = 장.기록[i];
      if ((e.상태 === '유호님께' && e.이전 !== '유호님께') || 유호님기다림식.test(e.덧말.유호님 || '')) { 시작날 = e.날; break; }
    }
    if (!시작날 && 날ms(장.머리.만든날) !== null) 시작날 = 장.머리.만든날;
    기다림.push({ id: 장.id, 일: 시작날 ? Math.max(0, 날차(오늘, 시작날)) : null });
  }
  const 가장 = 기다림.filter((x) => x.일 !== null).sort((a, b) => b.일 - a.일)[0] || null;

  return {
    기간: { 일수, 시작, 끝: 오늘 },
    장수: 장들.length,
    상태별,
    열린장: 상태별.기획됨 + 상태별.만드는중 + 상태별.검수중,
    유호님께장: 상태별.유호님께,
    기획: { 만든장: 만든.length, 집힌장: 집힌.length, 깨끗이간장: 깨끗.length, 되돌림없이: 비율(깨끗.length, 집힌.length) },
    검수: {
      들어간장, 판정, 첫통과: 비율(첫통과, 판정), 고쳐서통과: 고쳐통과,
      평균고침: 통과 ? 고침합 / 통과 : null, 통과못함, 검수없음, 대체통과, 검수묶음없는통과: 묶음없는통과,
      반영뒤다시지적: 다시지적옮김 + 지적줄, 다시지적옮김, 지적줄,
    },
    반영까지: { 장수: 반영일들.length, 중간값일: 중간값(반영일들) },
    유호님: { 기다리는장: 기다림.length, 가장오래일: 가장 ? 가장.일 : null, 가장오래장: 가장 ? 가장.id : null },
    출처,
    안내,
  };
}

// ── 명령 줄 ─────────────────────────────────────────────────────────────

const 사용법 = [
  '쓰는 법:',
  '  node tools/오리진판.js 보기 [--부서 <부서>] [--상태 <상태>|전부] [--원격] [--json]',
  '  node tools/오리진판.js 다음 [--수 2] [--원격] [--json]',
  '  node tools/오리진판.js 새로 <부서> <slug> --제목 "<제목>" [--크기 작음|중간|큼] [--차례 N] [--상태 기획됨|설계중] [--누가 "<역할>"]',
  '  node tools/오리진판.js 상태 <id> <새 상태> --누가 "<역할 · 회차>" [--글 "<한 줄>"] [--검수 "<값>"] [--검수자 "<누가 봤나>"] [--검수묶음 "<이름>"] [--결과 "<경로 · 주소>"] [--유호님 "<값>"]',
  '  node tools/오리진판.js 적기 <id> --글 "<한 줄>" [--지적 | --놓음 | --설계검토] [--누가 "<역할 · 회차>"]',
  '  node tools/오리진판.js 점검 [<id>…] [--원격] [--json]',
  '  node tools/오리진판.js 숫자 [--일수 14] [--원격] [--json]',
].join('\n');

const 명령깃발 = {
  보기: { 값: ['--부서', '--상태'], 켬: ['--json', '--원격'] },
  다음: { 값: ['--수'], 켬: ['--json', '--원격'] },
  새로: { 값: ['--제목', '--크기', '--차례', '--상태', '--누가'], 켬: [] },
  상태: { 값: ['--누가', '--글', '--검수', '--검수자', '--검수묶음', '--결과', '--유호님'], 켬: [] },
  적기: { 값: ['--글', '--누가'], 켬: ['--지적', '--놓음', '--설계검토'] },
  점검: { 값: [], 켬: ['--json', '--원격'] },
  숫자: { 값: ['--일수'], 켬: ['--json', '--원격'] },
};

function 인자풀기(argv) {
  const 명령 = argv[0] || '';
  const 규칙 = 명령깃발[명령];
  if (!규칙) throw new 판오류(2, `${명령 ? `모르는 명령: ${명령}\n` : ''}${사용법}`);
  const 위치 = [];
  const 깃발 = {};
  for (let i = 1; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      if (규칙.값.includes(a)) {
        if (i + 1 >= argv.length) throw new 판오류(2, `${a} 뒤에 값이 없다`);
        깃발[a.slice(2)] = argv[++i];
      } else if (규칙.켬.includes(a)) 깃발[a.slice(2)] = true;
      else if (a === '--원격') throw new 판오류(2, `--원격은 읽는 명령(보기, 다음, 점검, 숫자)에만 쓴다. ${명령}은 이 사본의 장을 고친다`);
      else throw new 판오류(2, `${명령}에 없는 깃발: ${a}\n${사용법}`);
    } else 위치.push(a);
  }
  return { 명령, 위치, 깃발 };
}

function 양의정수(이름, v) {
  if (v === undefined) return undefined;
  if (!/^[1-9]\d*$/.test(String(v))) throw new 판오류(2, `--${이름}는 1 이상 정수다: ${v}`);
  return Number(v);
}

function 위치수(명령, 위치, n) {
  if (위치.length !== n) throw new 판오류(2, `${명령}에는 위치 인자가 ${n}개 필요하다(받은 것 ${위치.length}개)\n${사용법}`);
}

function 비율글(r) {
  return r.비율 === null ? '없음' : `${Math.round(r.비율 * 100)}%(${r.분자}/${r.분모})`;
}

function 장한줄(x) {
  const 유 = x.유호님 ? `  (유호님 ${x.유호님})` : '';
  return `${x.id}  ${x.부서 ?? '?'}, ${x.크기 ?? '?'}, 차례 ${x.차례 ?? '?'}  ${x.제목 || '(제목 없음)'}${유}`;
}

/** 원격을 못 읽은 것 같은 안내는 사람이 읽는 출력이면 첫 줄에, json이면 stderr에 찍는다(json 꼴을 깨지 않게). */
function 안내찍기(r, json) {
  for (const 줄 of r.안내 || []) {
    if (json) console.error(줄);
    else console.log(줄);
  }
}

function main(argv = process.argv.slice(2)) {
  try {
    const { 명령, 위치, 깃발 } = 인자풀기(argv);
    const 원격 = Boolean(깃발.원격);

    if (명령 === '보기') {
      위치수(명령, 위치, 0);
      const r = 보기({ 부서: 깃발.부서, 상태: 깃발.상태, 원격 });
      안내찍기(r, 깃발.json);
      if (깃발.json) { console.log(JSON.stringify(r, null, 2)); return 0; }
      if (!r.장.length) { console.log('[오리진 판] 보일 장 없음'); return 0; }
      const 뺌 = 깃발.상태 ? '' : '(닫음과 버림은 --상태 전부로 봅니다)';
      console.log(`[오리진 판] 장 ${r.장.length}개${뺌}`);
      for (const x of r.장) console.log(`${(x.상태 || '?').padEnd(4, ' ')}  ${장한줄(x)}`);
      return 0;
    }

    if (명령 === '다음') {
      위치수(명령, 위치, 0);
      const r = 다음({ 수: 양의정수('수', 깃발.수), 원격 });
      안내찍기(r, 깃발.json);
      if (깃발.json) { console.log(JSON.stringify(r, null, 2)); return 0; }
      if (!r.장.length) console.log('집을 장 없음');
      else {
        console.log(`[다음] 집을 장 ${r.장.length}개`);
        r.장.forEach((x, i) => {
          const 이어 = x.이어받기 ? `이어받기(${x.끊긴상태}${x.놓임 ? ', 놓음' : ''}, 마지막 기록 ${x.마지막기록 || '없음'})  ` : '';
          console.log(`${i + 1}. ${이어}${장한줄(x)}`);
        });
      }
      if (r.뺀것.length) {
        console.log(`뺀 장 ${r.뺀것.length}개`);
        for (const x of r.뺀것) console.log(`  ${x.id}: ${x.까닭.join(' / ')}`);
      }
      return 0;
    }

    if (명령 === '새로') {
      위치수(명령, 위치, 2);
      const r = 새로({ 부서: 위치[0], slug: 위치[1], 제목: 깃발.제목, 크기: 깃발.크기, 차례: 깃발.차례, 상태: 깃발.상태, 누가: 깃발.누가 });
      console.log(`새 장 ${r.id}(${r.상태}, ${r.크기}, 차례 ${r.차례}): ${r.경로}`);
      return 0;
    }

    if (명령 === '상태') {
      위치수(명령, 위치, 2);
      const r = 상태옮기기({
        id: 위치[0], 새상태: 위치[1], 누가: 깃발.누가, 글: 깃발.글, 검수: 깃발.검수, 검수자: 깃발.검수자, 검수묶음: 깃발.검수묶음,
        결과: 깃발.결과, 유호님: 깃발.유호님,
      });
      console.log(`${r.id}: ${r.이전} → ${r.새상태}`);
      return 0;
    }

    if (명령 === '적기') {
      위치수(명령, 위치, 1);
      const r = 적기({ id: 위치[0], 글: 깃발.글, 지적: Boolean(깃발.지적), 놓음: Boolean(깃발.놓음), 설계검토: Boolean(깃발.설계검토), 누가: 깃발.누가 });
      console.log(`${r.id}(${r.상태}): ${r.종류} 한 줄을 적었다`);
      return 0;
    }

    if (명령 === '점검') {
      const r = 점검({ ids: 위치, 원격 });
      안내찍기(r, 깃발.json);
      if (깃발.json) console.log(JSON.stringify(r, null, 2));
      else if (!r.장수) console.log('[판 점검] 판에 장이 없다');
      else {
        console.log(r.걸린수 ? `[판 점검] 장 ${r.장수}개 가운데 ${r.걸린수}개가 걸렸다` : `[판 점검] 장 ${r.장수}개 모두 통과`);
        for (const x of r.장.filter((y) => !y.통과)) {
          console.log(`✗ ${x.id}${x.상태 ? `(${x.상태})` : ''}`);
          for (const c of x.까닭) console.log(`  - ${c}`);
        }
        for (const x of r.장.filter((y) => y.경고.length)) {
          for (const w of x.경고) console.log(`참고 ${x.id}: ${w}`);
        }
      }
      return r.걸린수 ? 1 : 0;
    }

    if (명령 === '숫자') {
      위치수(명령, 위치, 0);
      const r = 숫자({ 일수: 양의정수('일수', 깃발.일수), 원격 });
      안내찍기(r, 깃발.json);
      if (깃발.json) { console.log(JSON.stringify(r, null, 2)); return 0; }
      const 상태줄 = [...보기차례, '알 수 없음'].filter((s) => r.상태별[s]).map((s) => `${s} ${r.상태별[s]}`).join(', ') || '없음';
      const 평균 = r.검수.평균고침 === null ? '없음' : `${r.검수.평균고침.toFixed(1)}회`;
      const 중간 = r.반영까지.중간값일 === null ? '없음' : `${r.반영까지.중간값일}일(${r.반영까지.장수}장)`;
      const 가장 = r.유호님.가장오래일 === null ? '없음' : `${r.유호님.가장오래일}일(${r.유호님.가장오래장})`;
      console.log(`[오리진 판 숫자] 최근 ${r.기간.일수}일(${r.기간.시작} ~ ${r.기간.끝}), 판의 장 ${r.장수}개`);
      console.log(`지금 상태: ${상태줄}`);
      console.log(`열린 장 ${r.열린장}개(기획됨 · 만드는중 · 검수중), 유호님께 ${r.유호님께장}개`);
      console.log(`기획: 이 기간에 만든 장 ${r.기획.만든장}개, 집힌 장 ${r.기획.집힌장}개 가운데 되돌림 없이 간 비율 ${비율글(r.기획.되돌림없이)}`);
      console.log(`검수: 검수중에 들어간 장 ${r.검수.들어간장}개, 판정 ${r.검수.판정}건 가운데 첫 검수 통과 ${비율글(r.검수.첫통과)}, 평균 고침 ${평균}, 대체 검수로 통과 ${r.검수.대체통과}건, 검수묶음 이름 없는 통과 ${r.검수.검수묶음없는통과}건, 통과 못 함 ${r.검수.통과못함}건, 반영 뒤 다시 지적 ${r.검수.반영뒤다시지적}건`);
      console.log(`속도: 만든날부터 반영됨까지 중간값 ${중간}`);
      console.log(`유호님: 기다리는 장 ${r.유호님.기다리는장}개, 가장 오래 기다린 장 ${가장}`);
      return 0;
    }
    throw new 판오류(2, 사용법);
  } catch (e) {
    if (e instanceof 판오류) {
      console.error(e.코드 === 3 ? `거절: ${e.message}` : e.message);
      return e.코드;
    }
    console.error(`[오리진판] 실패: ${e.message}`);
    return 1;
  }
}

if (require.main === module) process.exitCode = main();
module.exports = {
  보기, 다음, 새로, 상태옮기기, 적기, 점검, 숫자,
  장풀기, 장불러오기, 판읽기, 판불러오기, 원격판읽기, 저장소뿌리, 장점검, 장경고, 검수행풀기, 설계검토있음, 옮김판정, 새장글, id풀기, 판폴더, KST, main, 판오류,
  상태목록, 부서목록, 크기목록, 머리열쇠, 절이름, 옮김표, 검수행목록, 적기받는상태, 끊김MS,
};
