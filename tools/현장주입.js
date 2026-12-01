#!/usr/bin/env node
'use strict';
/**
 * 현장 지식 카드 자동 주입 및 최신화 점검기(2026-12-01, 영상·브라우저·배포·운영 전 영역).
 *
 * 왜: 거대한 현장 노트(docs/현장노트/*.md)를 AI가 매번 찾아 읽게 두면 주의력 분산과 문맥 압축 때문에
 *   실행 시점에 자주 스킵되고, 낡은 모델 기준과 코드로 이미 막은 항목이 뒤섞여 품질을 떨어뜨린다.
 *   docs/현장카드/*.json 원장에서 지금 실행하는 단계와 도구에 맞는 「활성」 카드만 최대 5장(1,500자 안쪽)
 *   자동으로 꽂아 주고, 스택 변경·유통기한 만료·미사용 카드를 자동으로 걸러낸다.
 *
 * 쓰는 법:
 *   node tools/현장주입.js 뽑기 [--단계 시댄스,영상지시문] [--도구 시드림그림.py] [--명령 "..."] [--파일 "..."] [--최대 5] [--json]
 *   node tools/현장주입.js 훅                                 Claude Code PreToolUse 훅(stdin JSON) — 끝 코드 늘 0
 *   node tools/현장주입.js 점검 [--기준일 YYYY-MM-DD] [--노트제외] [--json]
 *   node tools/현장주입.js 훅설치 [--실행] [--설정 <경로>] [--운영사본 <경로>] [--json]
 *
 * 일시 끄기: SYNK_FIELD_CARDS=off. 시험: node --test tests/현장주입.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 공용작업본 } = require('./lib/공용작업본.js');

const MARK = '〔현장 지식 카드〕';
const 기본최대 = 5;
const 기본최대글자 = 1500;
const 기본유통일 = 45;
const 재주입간격MS = 30 * 60 * 1000;
const 행동최대글자 = 280;
const 꼬리바이트 = 2 * 1024 * 1024;
const 허용상태 = new Set(['활성', '코드승격', '은퇴']);
const 허용중요도 = new Set(['높음', '보통', '낮음']);

const 문맥규칙 = [
  // 영상 제작·편집·검수 (영상.json)
  { 식: /시드림그림|seedream|이미지지시문|영역합성/i, 단계: ['시드림', '그림지시문'], 도구: ['시드림그림.py', 'seedream', '이미지지시문'] },
  { 식: /꾸러미만들기|드리미나내기|크레딧내기|seedance|영상지시문/i, 단계: ['시댄스', '영상지시문'], 도구: ['꾸러미만들기.py', '드리미나내기.py', '영상지시문'] },
  { 식: /플로우영상|영상칸[\\/]|omni[_\s-]?1\.2/i, 단계: ['플로우'], 도구: ['플로우영상.js', 'omni', '영상칸'] },
  { 식: /\bffmpeg\b|\bffprobe\b|음량마감|나레이션굽기|대본정렬/i, 단계: ['편집', '소리'], 도구: ['ffmpeg', '음량마감.mjs', '나레이션굽기.mjs'] },
  { 식: /remotion|Film\.tsx|Song\.tsx|화면글검사/i, 단계: ['편집', '자막'], 도구: ['remotion', 'Film.tsx', 'Song.tsx'] },
  { 식: /영상관문판.*굽기전|굽기전검수/i, 단계: ['굽기전검수'], 도구: ['영상관문판.py'] },
  { 식: /영상관문판.*마감|마감작업|최종본검사/i, 단계: ['마감검수'], 도구: ['최종본검사.py', '영상관문판.py'] },
  { 식: /영상관문판/i, 단계: ['굽기전검수', '마감검수'], 도구: ['영상관문판.py'] },
  { 식: /받은뒤검사|첫컷검사/i, 단계: ['받은뒤검수'], 도구: ['받은뒤검사.py', '첫컷검사.py'] },
  { 식: /낯선이시험/i, 단계: ['마감검수', '받은뒤검수'], 도구: ['낯선이시험.js'] },
  { 식: /아르곤웹|미학맹검|카본판심사/i, 단계: ['카본검수'], 도구: ['아르곤웹.js', '미학맹검.js', '카본판심사.js'] },
  { 식: /영상묻기/i, 단계: ['마감검수', '카본검수'], 도구: ['영상묻기.py'] },

  // 브라우저·SNS 게시·메일·웹 AI (브라우저.json)
  { 식: /ego-browser|\bego\s+(?:nodejs|run|open|tabs|eval)\b|taskSpace\s*\(/i, 단계: ['브라우저', 'ego'], 도구: ['ego-browser', 'ego', 'taskSpace'] },
  { 식: /aside-chain|aside-steps|블로그붙여넣기|\baside\b/i, 단계: ['브라우저', 'SNS게시'], 도구: ['aside', 'aside-chain.cjs', '블로그붙여넣기.js'] },
  { 식: /돌림표|게시장부/i, 단계: ['SNS게시'], 도구: ['돌림표.js', '게시장부.js'] },
  { 식: /작업실예약|예약큐|th-post|준비\.json/i, 단계: ['SNS게시'], 도구: ['작업실예약.js', '예약큐.js', 'th-post.mjs'] },
  { 식: /sns-발행|유튜브이어올리기/i, 단계: ['SNS게시'], 도구: ['sns-발행.js', '유튜브이어올리기.cjs'] },
  { 식: /게시성과|채널성과/i, 단계: ['SNS게시', '성과판정'], 도구: ['게시성과.js', '채널성과.js'] },
  { 식: /mail\.google\.com|\bgmail\b|창고\.py/i, 단계: ['브라우저', '메일'], 도구: ['gmail', '창고.py'] },
  { 식: /카본조사|딥리서치|deep[\s_-]?research/i, 단계: ['브라우저', '딥리서치'], 도구: ['카본조사.js'] },
  { 식: /claude\.ai|gemini\.google\.com/i, 단계: ['브라우저', '카본검수'], 도구: ['아르곤웹.js', 'ego-browser'] },
  { 식: /dreamina-canvas|dreamina\.capcut/i, 단계: ['브라우저', '시댄스'], 도구: ['dreamina-canvas', '드리미나내기.py'] },

  // 배포·공개·Apps Script·회사 서버·PC 앱 (배포.json)
  { 식: /tools[\\/](?:검수묶음\.mjs|lib[\\/]검수증명\.mjs|공개\.js)/i, 파일전용: true, 단계: ['검수', 'AI_CLI', '공개'], 도구: ['검수묶음.mjs', '검수증명.mjs', '공개.js'] },
  { 식: /공개\.js|synk-policy|SYNK-website|site-visit-scope|account[\\/]dist[\\/]platform\.js/i, 단계: ['공개', '배포'], 도구: ['공개.js', 'synk-policy', 'SYNK-website', 'platform.js'] },
  { 식: /deploy-security-check|\bclasp\b|(?:^|[\\/])(?:Code|엔진_synkbrief)\.js\b/i, 단계: ['배포', '앱스스크립트'], 도구: ['deploy-security-check.js', 'clasp', 'Code.js'] },
  { 식: /company-release|(?:\b|[\\/])(?:train|operator|local-qa)\.cjs\b|workspace[\\/]server\.mjs|rearm-ops/i, 단계: ['배포', '회사서버'], 도구: ['company-release', 'train.cjs', 'operator.cjs', 'local-qa.cjs', 'server.mjs'] },
  { 식: /publish-platform-release|watch-auto-update|native-smoke|native-verifier|desktop[\\/](?:src|installer|tools)|\belectron\b/i, 단계: ['배포', 'PC앱'], 도구: ['publish-platform-release.cjs', 'desktop/installer', 'desktop/src', 'desktop/tools', 'watch-auto-update.cjs', 'electron', 'native-smoke'] },

  // Git·AI CLI·셸·자동 시험·화면 QA (운영_도구.json)
  { 식: /바로올리기|내커밋/i, 단계: ['git', '올리기'], 도구: ['바로올리기.js'] },
  { 식: /\bgit\s+(?:add|commit|push|checkout|merge|rebase|reset|branch|stash|pull)\b/i, 단계: ['git', '올리기'], 도구: ['git', '바로올리기.js'] },
  { 식: /\bworktree\b|워크트리/i, 단계: ['git', '워크트리'], 도구: ['worktree', '바로올리기.js'] },
  { 식: /검수묶음|검수증명/i, 단계: ['검수', 'AI_CLI'], 도구: ['검수묶음.mjs'] },
  { 식: /codex계정|그림굽기|\bcodex(?:\.exe)?\b|CODEX_HOME/i, 단계: ['AI_CLI', '검수'], 도구: ['codex', 'codex계정.js', '그림굽기.js'] },
  { 식: /\bagy(?:\.exe)?\b|제미나이구독호출/i, 단계: ['AI_CLI', '검수'], 도구: ['agy', '제미나이구독호출.js'] },
  { 식: /그록호출|\bgrok(?:\.exe)?\b|크레딧실행|클로드키\.js/i, 단계: ['AI_CLI'], 도구: ['그록호출.js', 'grok', '크레딧실행.js'] },
  { 식: /\bpwsh(?:\.exe)?\b|\bpowershell(?:\.exe)?\b|\btaskkill\b|\bnpx\b|MSYS_NO_PATHCONV/i, 단계: ['셸'], 도구: ['powershell', 'pwsh', 'taskkill', 'npx'] },
  { 식: /\bnode\s+--test\b|관련시험|ci읽기대조|conditional-qa/i, 단계: ['시험'], 도구: ['node --test', '관련시험.js', 'ci읽기대조.cjs', 'conditional-qa'] },
  { 식: /playwright|화면시험|화면배율/i, 단계: ['시험', '화면확인'], 도구: ['playwright', '화면시험.cjs', '화면배율.mjs'] },
];

function 오늘문자열(now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  return kst.toISOString().slice(0, 10);
}

function 날파싱(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return t;
}

function 일수차(기준일, 확인일) {
  const a = 날파싱(기준일);
  const b = 날파싱(확인일);
  if (a === null || b === null) return null;
  return Math.floor((a - b) / 86400000);
}

function 기본뿌리() {
  return path.resolve(process.env.SYNK_FIELD_CARDS_ROOT || path.join(__dirname, '..'));
}

function 상태폴더() {
  return process.env.SYNK_FIELD_CARDS_STATE || path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'synk', '현장주입');
}

function 저장소찾기(cwd) {
  if (!cwd) return null;
  let dir = path.resolve(cwd);
  while (true) {
    if (fs.existsSync(path.join(dir, 'docs', '현장카드'))) return dir;
    if (fs.existsSync(path.join(dir, '.git'))) {
      try {
        const shared = 공용작업본(dir);
        if (fs.existsSync(path.join(shared, 'docs', '현장카드'))) return shared;
      } catch { /* ignore */ }
      return null;
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

/** docs/현장카드/*.json 읽기. 없으면 []. strict=true면 깨진 JSON을 던진다. */
function 원장읽기(뿌리 = 기본뿌리(), { strict = false } = {}) {
  const 폴더 = path.join(뿌리, 'docs', '현장카드');
  if (!fs.existsSync(폴더)) return [];
  const 파일들 = fs.readdirSync(폴더).filter((f) => f.endsWith('.json')).sort();
  const out = [];
  for (const 이름 of 파일들) {
    const 경로 = path.join(폴더, 이름);
    try {
      const 내용 = JSON.parse(fs.readFileSync(경로, 'utf8').replace(/^\uFEFF/, ''));
      out.push({ 이름, 경로, 내용 });
    } catch (e) {
      if (strict) throw Error(`${경로} JSON 파싱 실패: ${e.message}`);
    }
  }
  return out;
}

function 스택판정(카드, 원장) {
  const 활성값 = new Set(Object.values((원장 && 원장.활성스택) || {}));
  const 은퇴값 = new Set(Array.isArray(원장 && 원장.은퇴스택) ? 원장.은퇴스택 : []);
  const 스택 = String(카드.스택 || '').trim();
  if (!스택) return { 유효: false, 까닭: '스택 누락' };
  if (은퇴값.has(스택)) return { 유효: false, 까닭: `은퇴스택(${스택})` };
  if (활성값.size && !활성값.has(스택)) return { 유효: false, 까닭: `활성스택에 없음(${스택})` };
  return { 유효: true, 까닭: '' };
}

function 만료판정(카드, 원장, 기준일 = 오늘문자열()) {
  const 한도 = Number.isInteger(카드.유통일) && 카드.유통일 > 0
    ? 카드.유통일
    : (Number.isInteger(원장 && 원장.기본유통일) && 원장.기본유통일 > 0 ? 원장.기본유통일 : 기본유통일);
  const 경과 = 일수차(기준일, 카드.확인일);
  if (경과 === null) return { 만료: true, 경과: null, 한도, 까닭: '확인일 형식 오류' };
  return { 만료: 경과 > 한도, 경과, 한도, 까닭: 경과 > 한도 ? `확인일 ${카드.확인일}로부터 ${경과}일 경과(한도 ${한도}일)` : '' };
}

function 목록정규화(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v.flatMap((x) => String(x || '').split(',')).map((s) => s.trim()).filter(Boolean);
  return String(v).split(',').map((s) => s.trim()).filter(Boolean);
}

function 문맥추론(명령 = '', 파일 = '') {
  const 전체 = [명령, 파일].filter(Boolean).join('\n');
  const 파일만 = String(파일 || '');
  const 단계 = new Set();
  const 도구 = new Set();
  if (!전체) return { 단계: [], 도구: [] };
  for (const r of 문맥규칙) {
    const 대상 = r.파일전용 ? 파일만 : 전체;
    if (대상 && r.식.test(대상)) {
      for (const s of r.단계) 단계.add(s);
      for (const t of r.도구) 도구.add(t);
    }
  }
  return { 단계: [...단계], 도구: [...도구] };
}

function 한줄모양(카드) {
  return `- [${카드.id}] ${카드.제목} → ${카드.행동}`;
}

/** 현재 단계·도구·명령·파일에 맞는 살아있는 활성 카드 최대 N장을 점수로 뽑는다. */
function 뽑기(옵션 = {}) {
  if (process.env.SYNK_FIELD_CARDS === 'off' && !옵션.강제) return [];
  const 뿌리 = 옵션.뿌리 || 기본뿌리();
  const 기준일 = 옵션.기준일 || 오늘문자열();
  const 최대 = Number.isInteger(옵션.최대) && 옵션.최대 > 0 ? 옵션.최대 : 기본최대;
  const 최대글자 = Number.isInteger(옵션.최대글자) && 옵션.최대글자 > 0 ? 옵션.최대글자 : 기본최대글자;

  const 추론 = 문맥추론(옵션.명령 || '', 옵션.파일 || '');
  const 단계들 = new Set([...목록정규화(옵션.단계), ...추론.단계]);
  const 도구들 = new Set([...목록정규화(옵션.도구), ...추론.도구].map((x) => x.toLowerCase()));
  const 원문글 = [옵션.명령 || '', 옵션.파일 || ''].join(' ').toLowerCase();

  if (!단계들.size && !도구들.size) return [];

  const 후보 = [];
  for (const { 이름, 내용 } of 원장읽기(뿌리)) {
    const 카드들 = Array.isArray(내용.카드) ? 내용.카드 : [];
    for (const c of 카드들) {
      if (!c || c.상태 !== '활성') continue;
      if (!스택판정(c, 내용).유효) continue;
      if (!옵션.만료포함 && 만료판정(c, 내용, 기준일).만료) continue;

      let 점수 = 0;
      const 카드도구 = (Array.isArray(c.도구) ? c.도구 : []).map((x) => String(x).toLowerCase());
      const 카드단계 = Array.isArray(c.단계) ? c.단계 : [];
      for (const t of 카드도구) {
        const 직접언급 = Boolean(원문글 && t.length >= 4 && 원문글.includes(t));
        if (도구들.has(t)) 점수 += 직접언급 ? 14 : 10;
        else if (직접언급) 점수 += 8;
      }
      for (const s of 카드단계) {
        if (단계들.has(s)) 점수 += 5;
      }
      if (점수 <= 0) continue;
      if (c.중요도 === '높음') 점수 += 2;
      else if (c.중요도 === '보통') 점수 += 1;
      후보.push({ 카드: c, 원장: 이름, 점수, 확인: 날파싱(c.확인일) || 0 });
    }
  }

  후보.sort((a, b) => (b.점수 - a.점수) || (b.확인 - a.확인) || String(a.카드.id).localeCompare(String(b.카드.id)));

  const 결과 = [];
  let 글자 = 0;
  for (const h of 후보) {
    if (결과.length >= 최대) break;
    const 줄길이 = 한줄모양(h.카드).length + 1;
    if (결과.length > 0 && 글자 + 줄길이 > 최대글자) break;
    결과.push(h.카드);
    글자 += 줄길이;
  }
  return 결과;
}

function 줄글(카드들, { 머리말 = '', 말머리 = '[현장 지식 카드]' } = {}) {
  if (!Array.isArray(카드들) || !카드들.length) return '';
  const 머리 = 머리말 ? `${말머리} ${머리말} (${카드들.length}건)` : `${말머리} 지금 작업에 맞는 살아있는 함정 (${카드들.length}건)`;
  return [머리, ...카드들.map(한줄모양)].join('\n');
}

/**
 * CLI 도구 실행 시 stderr에 살아있는 현장 지식 카드를 30분 중복 억제와 함께 안전하게 띄운다.
 * - Antigravity(Gemini)·Codex(GPT)처럼 PreToolUse 훅이 없는 실행 환경에서도 핵심 CLI에서 자동 안내를 받게 한다.
 * - --json, NODE_TEST_CONTEXT(자동 시험), SYNK_FIELD_CARDS=off 일 때는 조용히 생략한다.
 */
function 도구안내(옵션 = {}) {
  try {
    if (process.env.SYNK_FIELD_CARDS === 'off' && !옵션.강제) return '';
    if (옵션.json) return '';
    if (옵션.테스트생략 !== false && process.env.NODE_TEST_CONTEXT) return '';
    const 카드들 = 뽑기({
      뿌리: 옵션.뿌리,
      단계: 옵션.단계,
      도구: 옵션.도구,
      명령: 옵션.명령,
      파일: 옵션.파일,
      최대: 옵션.최대 || 3,
      기준일: 옵션.기준일,
      강제: 옵션.강제,
    });
    if (!카드들.length) return '';
    const 지금 = typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now();
    const 폴더 = 옵션.상태폴더 || 상태폴더();
    const 도구라벨 = Array.isArray(옵션.도구) ? 옵션.도구[0] : (옵션.도구 || 'cli');
    const 상태파일 = 세션상태경로(옵션.세션키 || `cli_${도구라벨}`, 폴더);
    const 상태 = 세션상태읽기(상태파일);
    if (!상태.주입됨 || typeof 상태.주입됨 !== 'object') 상태.주입됨 = {};
    const 새카드 = 옵션.중복허용
      ? 카드들
      : 카드들.filter((c) => {
        const 이전 = Number(상태.주입됨[c.id] || 0);
        return !이전 || (지금 - 이전) >= 재주입간격MS;
      });
    if (!새카드.length) return '';
    for (const c of 새카드) 상태.주입됨[c.id] = 지금;
    세션상태쓰기(상태파일, 상태);
    발동기록쓰기(폴더, {
      ts: new Date(지금).toISOString(),
      source: 'cli',
      tool: 도구라벨,
      ids: 새카드.map((c) => c.id),
    });
    const 글 = 줄글(새카드, { 머리말: 옵션.머리말 });
    if (글 && 옵션.출력 !== false) process.stderr.write(`\n${글}\n`);
    return 글;
  } catch {
    return '';
  }
}

// ── Claude Code PreToolUse 훅 ────────────────────────────────────────────

function 마지막압축시각(transcriptPath) {
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return 0;
  try {
    const size = fs.statSync(transcriptPath).size;
    const fd = fs.openSync(transcriptPath, 'r');
    let text = '';
    try {
      const n = Math.min(size, 꼬리바이트);
      const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, size - n);
      text = buf.toString('utf8');
    } finally { fs.closeSync(fd); }
    let 최근 = 0;
    for (const raw of text.split('\n')) {
      if (!raw || !raw.includes('compact_boundary')) continue;
      try {
        const o = JSON.parse(raw);
        if (o.type === 'system' && o.subtype === 'compact_boundary') {
          const t = Date.parse(o.timestamp || '');
          if (Number.isFinite(t) && t > 최근) 최근 = t;
          else if (최근 === 0) 최근 = 1;
        }
      } catch { /* 잘린 줄 */ }
    }
    return 최근;
  } catch { return 0; }
}

function 세션상태경로(sessionId, 폴더) {
  const 안전 = String(sessionId || 'default').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
  return path.join(폴더, `${안전}.json`);
}

function 세션상태읽기(파일) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return { 압축시각: 0, 주입됨: {} }; }
}

function 세션상태쓰기(파일, 상태) {
  try {
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    fs.writeFileSync(파일, JSON.stringify(상태), 'utf8');
  } catch { /* 상태 저장 실패로 훅을 깨지 않는다 */ }
}

function 발동기록쓰기(폴더, 행) {
  try {
    fs.mkdirSync(폴더, { recursive: true });
    fs.appendFileSync(path.join(폴더, '기록.jsonl'), JSON.stringify(행) + '\n', 'utf8');
  } catch { /* 기록 실패로 훅을 깨지 않는다 */ }
}

/** PreToolUse 훅 입력 → { additionalContext, ids } 또는 null */
function 훅처리(입력, 옵션 = {}) {
  const 시작 = Date.now();
  if (process.env.SYNK_FIELD_CARDS === 'off' && !옵션.강제) return null;
  if (!입력 || typeof 입력 !== 'object') return null;

  const 도구명 = String(입력.tool_name || '');
  const ti = 입력.tool_input && typeof 입력.tool_input === 'object' ? 입력.tool_input : {};
  let 명령 = '';
  let 파일 = '';
  if (도구명 === 'Bash') 명령 = String(ti.command || '');
  else if (도구명 === 'Write' || 도구명 === 'Edit' || 도구명 === 'MultiEdit') 파일 = String(ti.file_path || ti.path || '');
  else return null;

  const 뿌리 = 옵션.뿌리 || 저장소찾기(입력.cwd);
  if (!뿌리) return null;

  const 후보 = 뽑기({ 뿌리, 명령, 파일, 최대: 기본최대, 최대글자: 기본최대글자, 기준일: 옵션.기준일, 강제: 옵션.강제 });
  if (!후보.length) return null;

  const 지금 = typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now();
  const 폴더 = 옵션.상태폴더 || 상태폴더();
  const 상태파일 = 세션상태경로(입력.session_id, 폴더);
  const 상태 = 세션상태읽기(상태파일);
  const 압축 = 마지막압축시각(입력.transcript_path);
  if (압축 > (상태.압축시각 || 0)) {
    상태.압축시각 = 압축;
    상태.주입됨 = {};
  }
  if (!상태.주입됨 || typeof 상태.주입됨 !== 'object') 상태.주입됨 = {};

  const 새카드 = 후보.filter((c) => {
    const 이전 = Number(상태.주입됨[c.id] || 0);
    return !이전 || (지금 - 이전) >= 재주입간격MS;
  });
  if (!새카드.length) return null;

  for (const c of 새카드) 상태.주입됨[c.id] = 지금;
  세션상태쓰기(상태파일, 상태);

  const ids = 새카드.map((c) => c.id);
  발동기록쓰기(폴더, { ts: new Date(지금).toISOString(), session: 입력.session_id || '', tool: 도구명, ids, ms: Date.now() - 시작 });

  const 본문 = 줄글(새카드, { 말머리: MARK, 머리말: `${도구명} 실행 직전 자동 주입` });
  return { additionalContext: 본문, ids };
}

// ── 자동 최신화·유통기한·스택 충돌 점검 ──────────────────────────────────

function 발동집계읽기(폴더, 기준일) {
  const 파일 = path.join(폴더, '기록.jsonl');
  if (!fs.existsSync(파일)) return { 있음: false, 첫날: null, 횟수: new Map() };
  const 기준ms = 날파싱(기준일) || Date.now();
  const 한달전 = 기준ms - 30 * 86400000;
  const 횟수 = new Map();
  let 첫ms = Infinity;
  for (const 줄 of fs.readFileSync(파일, 'utf8').split('\n')) {
    if (!줄.trim()) continue;
    try {
      const o = JSON.parse(줄);
      const t = Date.parse(o.ts || '');
      if (Number.isFinite(t)) {
        if (t < 첫ms) 첫ms = t;
        if (t >= 한달전 && Array.isArray(o.ids)) {
          for (const id of o.ids) 횟수.set(id, (횟수.get(id) || 0) + 1);
        }
      }
    } catch { /* ignore */ }
  }
  return { 있음: Number.isFinite(첫ms), 충분함: Number.isFinite(첫ms) && (기준ms - 첫ms) >= 30 * 86400000, 횟수 };
}

function 현장노트비대화점검(뿌리) {
  const 폴더 = path.join(뿌리, 'docs', '현장노트');
  if (!fs.existsSync(폴더)) return [];
  const 경보 = [];
  for (const 이름 of fs.readdirSync(폴더).filter((f) => f.endsWith('.md') && f !== 'README.md').sort()) {
    const 글 = fs.readFileSync(path.join(폴더, 이름), 'utf8').replace(/\r\n/g, '\n');
    const 줄수 = 글.split('\n').length;
    const 절 = /^## 먼저 볼 것[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(글)?.[1] || '';
    const 항목수 = 절.split('\n').filter((l) => /^- /.test(l)).length;
    if (항목수 > 15 || 줄수 > 1500) {
      경보.push({ 파일: `docs/현장노트/${이름}`, 줄수, 먼저볼것항목수: 항목수 });
    }
  }
  return 경보;
}

/** 원장 전체의 스키마, 스택 충돌, 유통기한 만료, 원문 존재, 미사용 카드를 점검한다. */
function 점검(옵션 = {}) {
  const 뿌리 = 옵션.뿌리 || 기본뿌리();
  const 기준일 = 옵션.기준일 || 오늘문자열();
  const 노트확인 = 옵션.노트확인 !== false;
  const 오류 = [];
  const 스택충돌 = [];
  const 만료 = [];
  const 미사용 = [];
  let 원장수 = 0;
  let 활성수 = 0;
  let 코드승격수 = 0;
  let 은퇴수 = 0;
  const 본아이디 = new Set();
  const 활성카드들 = [];

  const 폴더 = path.join(뿌리, 'docs', '현장카드');
  if (!fs.existsSync(폴더)) {
    return { 기준일, 원장수: 0, 활성수: 0, 코드승격수: 0, 은퇴수: 0, 오류: ['docs/현장카드 폴더가 없다'], 스택충돌, 만료, 미사용, 노트경보: [] };
  }

  for (const 이름 of fs.readdirSync(폴더).filter((f) => f.endsWith('.json')).sort()) {
    const 경로 = path.join(폴더, 이름);
    let 내용;
    try {
      내용 = JSON.parse(fs.readFileSync(경로, 'utf8').replace(/^\uFEFF/, ''));
    } catch (e) {
      오류.push(`${이름}: JSON 파싱 실패(${e.message})`);
      continue;
    }
    원장수 += 1;
    if (!Array.isArray(내용.카드)) {
      오류.push(`${이름}: 카드 배열이 없다`);
      continue;
    }
    for (const c of 내용.카드) {
      const id = String(c && c.id || '').trim();
      if (!id) { 오류.push(`${이름}: id 없는 카드`); continue; }
      if (본아이디.has(id)) 오류.push(`${이름}: 중복 id ${id}`);
      본아이디.add(id);

      if (!허용상태.has(c.상태)) 오류.push(`${id}: 알 수 없는 상태(${c.상태})`);
      if (!허용중요도.has(c.중요도)) 오류.push(`${id}: 알 수 없는 중요도(${c.중요도})`);
      if (!Array.isArray(c.단계) || !c.단계.length) 오류.push(`${id}: 단계 배열 비어 있음`);
      if (!Array.isArray(c.도구) || !c.도구.length) 오류.push(`${id}: 도구 배열 비어 있음`);
      if (!String(c.제목 || '').trim()) 오류.push(`${id}: 제목 비어 있음`);
      const 행동 = String(c.행동 || '').trim();
      if (!행동) 오류.push(`${id}: 행동 비어 있음`);
      else if (행동.length > 행동최대글자) 오류.push(`${id}: 행동이 ${행동.length}자로 상한(${행동최대글자}자)을 넘음`);
      if (날파싱(c.확인일) === null) 오류.push(`${id}: 확인일 형식 오류(${c.확인일})`);

      const 원문파일 = String(c.원문 || '').split('#')[0].trim();
      if (!원문파일) 오류.push(`${id}: 원문 경로 누락`);
      else if (노트확인 && !fs.existsSync(path.join(뿌리, 원문파일))) 오류.push(`${id}: 원문 파일 없음(${원문파일})`);

      if (c.상태 === '코드승격') { 코드승격수 += 1; continue; }
      if (c.상태 === '은퇴') { 은퇴수 += 1; continue; }
      활성수 += 1;
      활성카드들.push({ id, 제목: c.제목, 원장: 이름 });

      const 스 = 스택판정(c, 내용);
      if (!스.유효) 스택충돌.push({ id, 제목: c.제목, 까닭: 스.까닭 });
      const 만 = 만료판정(c, 내용, 기준일);
      if (만.만료) 만료.push({ id, 제목: c.제목, 확인일: c.확인일, 까닭: 만.까닭 });
    }
  }

  const 집계 = 발동집계읽기(옵션.상태폴더 || 상태폴더(), 기준일);
  if (집계.충분함) {
    for (const c of 활성카드들) {
      if (!집계.횟수.get(c.id)) 미사용.push(c);
    }
  }
  const 노트경보 = 노트확인 ? 현장노트비대화점검(뿌리) : [];
  return { 기준일, 원장수, 활성수, 코드승격수, 은퇴수, 오류, 스택충돌, 만료, 미사용, 노트경보 };
}

// ── Claude Code PreToolUse 훅 안전 설치 ──────────────────────────────────

function 기본운영사본() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'synk', 'ops', 'SYNK-appsscript');
}

function 백업시각문자열(now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  return kst.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

function 훅등록여부(cfg) {
  const 목록 = cfg && cfg.hooks && Array.isArray(cfg.hooks.PreToolUse) ? cfg.hooks.PreToolUse : [];
  for (const entry of 목록) {
    const 하위 = entry && Array.isArray(entry.hooks) ? entry.hooks : [];
    for (const h of 하위) {
      if (!h || typeof h !== 'object') continue;
      if (String(h.command || '').includes('현장주입.js')) return true;
      if (Array.isArray(h.args) && h.args.some((a) => String(a || '').includes('현장주입.js'))) return true;
    }
  }
  return false;
}

/** ~/.claude/settings.json의 hooks.PreToolUse에 운영 사본 현장주입 훅을 멱등·백업 후 추가한다(autoMode 불간섭). */
function 훅설치(옵션 = {}) {
  const 설정경로 = path.resolve(옵션.설정 || path.join(os.homedir(), '.claude', 'settings.json'));
  const 운영사본경로 = path.resolve(옵션.운영사본 || 기본운영사본());
  const 스크립트경로 = path.join(운영사본경로, 'tools', '현장주입.js');
  const 노드경로 = String(옵션.노드 || process.execPath).replace(/\\/g, '/');
  const 스크립트슬래시 = 스크립트경로.replace(/\\/g, '/');
  const 항목 = {
    matcher: 'Bash|Write|Edit',
    hooks: [
      {
        type: 'command',
        command: `"${노드경로}" "${스크립트슬래시}" 훅`,
        timeout: 10,
      },
    ],
  };

  if (!fs.existsSync(스크립트경로)) {
    return {
      상태: '스크립트없음',
      적용됨: false,
      설정경로,
      스크립트경로,
      항목,
      메시지: `운영 사본에 tools/현장주입.js가 아직 없습니다(${스크립트경로}). 먼저 바로올리기.js로 push한 뒤 운영 사본을 동기화하세요.`,
    };
  }
  if (!fs.existsSync(설정경로)) {
    return {
      상태: '설정없음',
      적용됨: false,
      설정경로,
      스크립트경로,
      항목,
      메시지: `설정 파일이 없습니다: ${설정경로}`,
    };
  }

  let raw;
  let cfg;
  try {
    raw = fs.readFileSync(설정경로, 'utf8');
    cfg = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
      throw Error('최상위 JSON 객체가 아닙니다');
    }
  } catch (e) {
    return {
      상태: '설정오류',
      적용됨: false,
      설정경로,
      스크립트경로,
      항목,
      메시지: `설정 JSON 파싱 실패: ${e.message}`,
    };
  }

  if (훅등록여부(cfg)) {
    return {
      상태: '이미설치됨',
      적용됨: false,
      설정경로,
      스크립트경로,
      항목,
      메시지: '이미 PreToolUse 훅에 현장주입.js가 등록되어 있습니다.',
    };
  }
  if (!옵션.실행) {
    return {
      상태: '미리보기',
      적용됨: false,
      설정경로,
      스크립트경로,
      항목,
      메시지: '미리보기입니다. 실제 등록하려면 --실행 옵션을 붙이세요.',
    };
  }

  const 백업경로 = `${설정경로}.bak-${백업시각문자열()}-field-cards`;
  fs.copyFileSync(설정경로, 백업경로);

  if (!cfg.hooks || typeof cfg.hooks !== 'object' || Array.isArray(cfg.hooks)) cfg.hooks = {};
  if (!Array.isArray(cfg.hooks.PreToolUse)) cfg.hooks.PreToolUse = [];
  cfg.hooks.PreToolUse.push(항목);

  const 줄끝 = raw.includes('\r\n') ? '\r\n' : '\n';
  const 결과글 = JSON.stringify(cfg, null, 2).replace(/\n/g, 줄끝) + 줄끝;
  const 임시경로 = `${설정경로}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(임시경로, 결과글, 'utf8');
    fs.renameSync(임시경로, 설정경로);
  } catch (e) {
    try { if (fs.existsSync(임시경로)) fs.unlinkSync(임시경로); } catch { /* ignore */ }
    throw e;
  }

  return {
    상태: '설치됨',
    적용됨: true,
    설정경로,
    백업경로,
    스크립트경로,
    항목,
    메시지: `PreToolUse 훅에 현장주입.js를 등록했습니다(백업: ${백업경로}).`,
  };
}

function 인자풀기(argv) {
  const o = {
    명령: argv[0] || '',
    단계: '',
    도구: '',
    대상명령: '',
    파일: '',
    최대: 기본최대,
    기준일: '',
    설정: '',
    운영사본: '',
    노드: '',
    실행: false,
    json: false,
    노트제외: false,
  };
  for (let i = 1; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--단계') o.단계 = argv[++i] || '';
    else if (a === '--도구') o.도구 = argv[++i] || '';
    else if (a === '--명령') o.대상명령 = argv[++i] || '';
    else if (a === '--파일') o.파일 = argv[++i] || '';
    else if (a === '--최대') o.최대 = Number(argv[++i]) || 기본최대;
    else if (a === '--기준일') o.기준일 = argv[++i] || '';
    else if (a === '--설정') o.설정 = argv[++i] || '';
    else if (a === '--운영사본') o.운영사본 = argv[++i] || '';
    else if (a === '--노드') o.노드 = argv[++i] || '';
    else if (a === '--실행') o.실행 = true;
    else if (a === '--json') o.json = true;
    else if (a === '--노트제외') o.노트제외 = true;
  }
  return o;
}

function main(argv = process.argv.slice(2)) {
  const o = 인자풀기(argv);
  if (o.명령 === '훅') {
    try {
      const raw = fs.readFileSync(0, 'utf8');
      const 입력 = JSON.parse(raw || 'null');
      const res = 훅처리(입력);
      if (res && res.additionalContext) {
        process.stdout.write(JSON.stringify({
          hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: res.additionalContext },
        }));
      }
    } catch { /* 훅 오류는 조용히 넘긴다 */ }
    return 0;
  }
  if (o.명령 === '뽑기') {
    const 카드들 = 뽑기({ 단계: o.단계, 도구: o.도구, 명령: o.대상명령, 파일: o.파일, 최대: o.최대, 기준일: o.기준일 || undefined });
    if (o.json) { console.log(JSON.stringify(카드들, null, 2)); return 0; }
    const 글 = 줄글(카드들);
    if (글) console.log(글);
    return 0;
  }
  if (o.명령 === '점검') {
    const r = 점검({ 기준일: o.기준일 || undefined, 노트확인: !o.노트제외 });
    if (o.json) {
      console.log(JSON.stringify(r, null, 2));
    } else {
      console.log(`[현장 카드 점검] 기준일 ${r.기준일} | 원장 ${r.원장수}개 | 활성 ${r.활성수} · 코드승격 ${r.코드승격수} · 은퇴 ${r.은퇴수}`);
      for (const e of r.오류) console.log(`  ✗ 오류: ${e}`);
      for (const s of r.스택충돌) console.log(`  ✗ 스택충돌 [${s.id}] ${s.제목} (${s.까닭})`);
      for (const m of r.만료) console.log(`  ? 유통기한 만료 [${m.id}] ${m.제목} (${m.까닭})`);
      for (const u of r.미사용) console.log(`  · 30일 미발동 [${u.id}] ${u.제목}`);
      for (const n of r.노트경보) console.log(`  · 비대화 노트 ${n.파일}: ${n.줄수}줄, 먼저 볼 것 ${n.먼저볼것항목수}개`);
      if (!r.오류.length && !r.스택충돌.length && !r.만료.length) console.log('  통과 — 모든 활성 카드가 현재 스택과 유통기한 안에 있습니다.');
    }
    if (r.오류.length || r.스택충돌.length) return 1;
    if (r.만료.length) return 2;
    return 0;
  }
  if (o.명령 === '훅설치') {
    const r = 훅설치({
      실행: o.실행,
      설정: o.설정 || undefined,
      운영사본: o.운영사본 || undefined,
      노드: o.노드 || undefined,
    });
    if (o.json) {
      console.log(JSON.stringify(r, null, 2));
    } else {
      console.log(`[현장 훅 설치] ${r.상태}: ${r.메시지}`);
      console.log(`  대상 설정: ${r.설정경로}`);
      console.log(`  훅 명령: ${r.항목.hooks[0].command}`);
      if (r.백업경로) console.log(`  백업 파일: ${r.백업경로}`);
    }
    return (r.상태 === '스크립트없음' || r.상태 === '설정없음' || r.상태 === '설정오류') ? 1 : 0;
  }
  console.error('사용: node tools/현장주입.js <뽑기|훅|점검|훅설치> [옵션]');
  return 2;
}

if (require.main === module) process.exitCode = main();
module.exports = { 뽑기, 줄글, 도구안내, 훅처리, 점검, 훅설치, 문맥추론, 원장읽기, 스택판정, 만료판정, MARK };
