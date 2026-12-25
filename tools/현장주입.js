#!/usr/bin/env node
'use strict';
/**
 * 현장 지식 카드 자동 주입 및 최신화 점검기(2026-12-01, 영상·브라우저·배포·운영 전 영역).
 *
 * 왜: 거대한 현장 노트(docs/현장노트/*.md)를 AI가 매번 찾아 읽게 두면 주의력 분산과 문맥 압축 때문에
 *   실행 시점에 자주 스킵되고, 낡은 모델 기준과 코드로 이미 막은 항목이 뒤섞여 품질을 떨어뜨린다.
 *   docs/현장카드/*.json 원장에서 지금 실행하는 단계와 도구에 맞는 「활성」 카드만 자동으로 꽂아 주고,
 *   스택 변경·유통기한 만료·미사용 카드를 자동으로 걸러낸다.
 *
 * 훅은 두 순간에 돈다(2026-12-24). 한 세션에 가운데값 3만 6천 자가 들어가 정작 볼 것이 묻혀서 줄였다.
 *   실행 직전(PreToolUse): 실제로 도는 명령이나 고치는 파일에 맞는 카드를 두 장까지, 합쳐 700자 안에서 넣는다.
 *   실패 직후(PostToolUseFailure): 오류 글에 맞는 현장 노트 항목이나 「실패」 단계 카드 하나를 400자 안에서 넣는다. 확신이 없으면 넣지 않는다.
 *   어느 쪽이든 같은 것은 대화가 압축되기 전까지 한 번만 넣고, 하위 에이전트는 따로 센다.
 *
 * 쓰는 법:
 *   node tools/현장주입.js 뽑기 [--단계 시댄스,영상지시문] [--도구 시드림그림.py] [--명령 "..."] [--파일 "..."] [--최대 5] [--최대글자 1500] [--json]
 *   node tools/현장주입.js 훅                                 Claude Code 훅(stdin JSON) — 끝 코드 늘 0
 *   node tools/현장주입.js 점검 [--기준일 YYYY-MM-DD] [--노트제외] [--json]
 *   node tools/현장주입.js 훅설치 [--실행] [--설정 <경로>] [--운영사본 <경로>] [--json]
 *   node tools/현장주입.js 수확 [--시간 24] [--최대 30] [--기록폴더 <경로>] [--실행] [--json]
 *
 * 수확(2026-12-02): 카드는 사람이 손으로 쓰지 않으면 생기지 않아 같은 실수가 처음 한 번은 꼭 다시 터진다.
 *   최근 N시간의 Claude Code, Codex, Antigravity 세션 기록에서 유호님의 지적과 같은 명령 머리의 반복 오류를 찾아 「후보」 카드를 만든다.
 *   기본은 미리 보기이고 --실행일 때만 docs/현장카드/후보.json에 덧붙인다. 후보는 뽑기와 훅이 꽂지 않는다.
 *   세션 기록에는 개인정보와 비밀값이 섞이므로 40자 안쪽 요약, 도구 이름, 명령 머리만 남기고 비밀처럼 보이는 글은 지운다.
 *   수확은 훅에서 부르지 않는다(훅은 빠르고 끝 코드 0이어야 한다).
 *
 * 일시 끄기: SYNK_FIELD_CARDS=off. 시험: node --test tests/현장주입.test.js
 * 시험용 환경 변수: SYNK_FIELD_CARDS_ROOT(원장 뿌리), SYNK_FIELD_CARDS_STATE(발동 기록 폴더), SYNK_FIELD_HARVEST_DIR(세션 기록 뿌리)
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 공용작업본 } = require('./lib/공용작업본.js');
const { 프로젝트폴더이름 } = require('./lib/세션기록.js');
const { 도는명령, 읽기만하나 } = require('./lib/도는명령.js');
const { 함정하나, 함정글 } = require('./lib/함정찾기.js');

const MARK = '〔현장 지식 카드〕';
const 기본최대 = 5;
const 기본최대글자 = 1500;
const 훅최대 = 2;
const 훅최대글자 = 700;
const 함정최대글자 = 400;
const 다시읽기최대 = 8 * 1024 * 1024;
const 실패단계 = '실패';   // 오류가 난 뒤에만 쓸모가 있는 카드. 실행 직전에는 꽂지 않는다.
const 기본유통일 = 45;
const 재주입간격MS = 30 * 60 * 1000;
const 행동최대글자 = 280;
const 허용상태 = new Set(['활성', '코드승격', '은퇴', '후보']);
const 후보원장이름 = '후보.json';
const 허용중요도 = new Set(['높음', '보통', '낮음']);

// 식은 낱말째 나온 것만 맞는다. 대본 이름은 확장자까지 적어 이름이 더 긴 대본과 시험 파일에 걸리지 않게 하고, 경로는 /로 적는다.
const 문맥규칙 = [
  // 영상 제작·편집·검수 (영상.json)
  { 식: /시드림그림\.py|seedream|이미지지시문|영역합성\.py/i, 단계: ['시드림', '그림지시문'], 도구: ['시드림그림.py', 'seedream', '이미지지시문', '영역합성.py'] },
  { 식: /꾸러미만들기\.py|드리미나내기\.py|크레딧내기\.py|seedance|영상지시문/i, 단계: ['시댄스', '영상지시문'], 도구: ['꾸러미만들기.py', '드리미나내기.py', '영상지시문'] },
  { 식: /플로우영상\.js|영상칸\/|omni[_\s-]?1\.2/i, 단계: ['플로우'], 도구: ['플로우영상.js', 'omni', '영상칸'] },
  { 식: /ffmpeg|ffprobe|음량마감\.mjs|나레이션굽기\.mjs|대본정렬\.py/i, 단계: ['편집', '소리'], 도구: ['ffmpeg', '음량마감.mjs', '나레이션굽기.mjs', '대본정렬.py'] },
  { 식: /remotion|Film\.tsx|Song\.tsx|화면글검사/i, 단계: ['편집', '자막'], 도구: ['remotion', 'Film.tsx', 'Song.tsx'] },
  { 식: /굽기전검수/i, 단계: ['굽기전검수'], 도구: ['영상관문판.py'] },
  { 식: /에펙_조립\.mjs|마감레일\.mjs|어도비점검\.mjs|비트그리드\.mjs|AfterFX|aerender/i, 단계: ['AE마감', '편집'], 도구: ['에펙_조립.mjs', '마감레일.mjs', '어도비점검.mjs', '비트그리드.mjs'] },
  { 식: /마감작업|최종본검사\.py|모션색연속성\.js|영상직시청관문\.mjs|영상관문대조\.js/i, 단계: ['마감검수'], 도구: ['최종본검사.py', '영상관문판.py', '모션색연속성.js', '영상직시청관문.mjs', '영상관문대조.js'] },
  { 식: /영상관문판\.py/i, 단계: ['굽기전검수', '마감검수'], 도구: ['영상관문판.py'] },
  { 식: /받은뒤검사\.py|첫컷검사\.py/i, 단계: ['받은뒤검수'], 도구: ['받은뒤검사.py', '첫컷검사.py'] },
  { 식: /입모양검사\.py|컷연속성검사\.py|노래검수\.py/i, 단계: ['받은뒤검수'], 도구: ['입모양검사.py', '컷연속성검사.py', '노래검수.py'] },
  { 식: /낯선이시험\.js/i, 단계: ['마감검수', '받은뒤검수'], 도구: ['낯선이시험.js'] },
  { 식: /아르곤웹\.js|미학맹검\.js/i, 단계: ['카본검수'], 도구: ['아르곤웹.js', '미학맹검.js'] },

  // 브라우저·SNS 게시·메일·웹 AI (브라우저.json)
  { 식: /ego-browser|ego\s+(?:nodejs|run|open|tabs|eval)|taskSpace\s*\(/i, 단계: ['브라우저', 'ego'], 도구: ['ego-browser', 'ego', 'taskSpace'] },
  { 식: /블로그붙여넣기\.js|aside/i, 단계: ['브라우저', 'SNS게시'], 도구: ['aside', 'aside-chain.cjs', '블로그붙여넣기.js'] },
  { 식: /돌림표\.js|게시장부\.js/i, 단계: ['SNS게시'], 도구: ['돌림표.js', '게시장부.js'] },
  { 식: /작업실예약\.js|예약큐\.js|th-post|준비\.json/i, 단계: ['SNS게시'], 도구: ['작업실예약.js', '예약큐.js', 'th-post.mjs'] },
  { 식: /sns-발행\.js|유튜브이어올리기\.cjs/i, 단계: ['SNS게시'], 도구: ['sns-발행.js', '유튜브이어올리기.cjs'] },
  { 식: /게시성과\.js|채널성과\.js/i, 단계: ['SNS게시', '성과판정'], 도구: ['게시성과.js', '채널성과.js'] },
  { 식: /mail\.google\.com|gmail|창고\.py/i, 단계: ['브라우저', '메일'], 도구: ['gmail', '창고.py'] },
  { 식: /카본조사\.js|딥리서치|deep[\s_-]?research/i, 단계: ['브라우저', '딥리서치'], 도구: ['카본조사.js'] },
  { 식: /claude\.ai|gemini\.google\.com/i, 단계: ['브라우저', '카본검수'], 도구: ['아르곤웹.js', 'ego-browser'] },
  { 식: /dreamina-canvas|dreamina\.capcut/i, 단계: ['브라우저', '시댄스'], 도구: ['dreamina-canvas', '드리미나내기.py'] },

  // 배포·공개·Apps Script·회사 서버·PC 앱 (배포.json)
  { 식: /공개\.js|synk-policy|SYNK-website|site-visit-scope|account\/dist\/platform\.js/i, 단계: ['공개', '배포'], 도구: ['공개.js', 'synk-policy', 'SYNK-website', 'platform.js'] },
  { 식: /deploy-security-check|clasp|Code\.js|엔진_synkbrief\.js/i, 단계: ['배포', '앱스스크립트'], 도구: ['deploy-security-check.js', 'clasp', 'Code.js'] },
  { 식: /company-release|(?:train|operator|local-qa)\.cjs|workspace\/server\.mjs|rearm-ops/i, 단계: ['배포', '회사서버'], 도구: ['company-release', 'train.cjs', 'operator.cjs', 'local-qa.cjs', 'server.mjs'] },
  { 식: /(?:publish|build)-platform-release|run-macos-qa|watch-auto-update|native-smoke|native-verifier|desktop\/(?:src|installer|tools)|electron/i, 단계: ['배포', 'PC앱'], 도구: ['publish-platform-release.cjs', 'build-platform-release.cjs', 'run-macos-qa.cjs', 'desktop/installer', 'desktop/src', 'desktop/tools', 'watch-auto-update.cjs', 'electron', 'native-smoke'] },

  // Git·AI CLI·셸·자동 시험·화면 QA (운영_도구.json)
  { 식: /바로올리기\.js|내커밋\.js|문지기\.js/i, 단계: ['git', '올리기'], 도구: ['문지기.js', '바로올리기.js', '내커밋.js'] },
  { 식: /git\s+(?:add|commit|push|checkout|merge|rebase|reset|branch|stash|pull)/i, 단계: ['git', '올리기'], 도구: ['git', '바로올리기.js'] },
  { 식: /worktree|워크트리/i, 단계: ['git', '워크트리'], 도구: ['worktree', '바로올리기.js'] },
  { 식: /codex계정\.js|그림굽기\.js|codex|CODEX_HOME/i, 단계: ['AI_CLI', '검수'], 도구: ['codex', 'codex계정.js', '그림굽기.js'] },
  { 식: /agy|제미나이구독호출\.js/i, 단계: ['AI_CLI', '검수'], 도구: ['agy', '제미나이구독호출.js'] },
  { 식: /그록호출\.js|grok|크레딧실행\.js|클로드키\.js/i, 단계: ['AI_CLI'], 도구: ['그록호출.js', 'grok', '크레딧실행.js', '클로드키.js'] },
  { 식: /pwsh|powershell|taskkill|npx|MSYS_NO_PATHCONV/i, 단계: ['셸'], 도구: ['powershell', 'pwsh', 'taskkill', 'npx'] },
  { 식: /node\s+--test|관련시험\.js|ci읽기대조\.cjs|conditional-qa/i, 단계: ['시험'], 도구: ['node --test', '관련시험.js', 'ci읽기대조.cjs', 'conditional-qa'] },
  { 식: /playwright|화면시험\.cjs|화면배율\.mjs/i, 단계: ['시험', '화면확인'], 도구: ['playwright', '화면시험.cjs', '화면배율.mjs'] },

  // 수집·리서치·리뷰 크롤링 (수집.json)
  { 식: /yt-dlp|수요수집\.js|수요스캔\/스캔\.js|뜨는원본\.js/i, 단계: ['수집', '유튜브'], 도구: ['yt-dlp', '수요수집.js', '스캔.js', '뜨는원본.js'] },
  { 식: /수요스캔\/릴스\.js|릴스읽기\.mjs/i, 단계: ['수집', '인스타'], 도구: ['릴스.js', '릴스읽기.mjs'] },
  { 식: /수집\/(?:디자인참고|돌리기)\.js|awwwards|recent\.design|cosmos\.so/i, 단계: ['수집', '디자인참고'], 도구: ['디자인참고.js', '돌리기.js'] },
  { 식: /공모찾기\.js|공개쪽읽기\.js|공고첨부\.cjs|datalab\.naver|sec\.gov/i, 단계: ['수집', '웹수집'], 도구: ['공모찾기.js', '공개쪽읽기.js', '공고첨부.cjs', 'sec-edgar'] },
  { 식: /ajaxappreviews|itunes\.apple\.com|customerreviews/i, 단계: ['수집', '리뷰수집'], 도구: ['ajaxappreviews', 'itunes-rss'] },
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

/** docs 아래 그 폴더가 있는 저장소. 가벼운 사본에 없으면 공용 작업본에서 읽는다. */
function 저장소찾기(cwd, 폴더 = '현장카드') {
  if (!cwd) return null;
  let dir = path.resolve(cwd);
  while (true) {
    if (fs.existsSync(path.join(dir, 'docs', 폴더))) return dir;
    if (fs.existsSync(path.join(dir, '.git'))) {
      try {
        const shared = 공용작업본(dir);
        if (fs.existsSync(path.join(shared, 'docs', 폴더))) return shared;
      } catch { /* ignore */ }
      return null;
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

/** docs/현장카드/*.json 읽기. 없으면 []. strict=true면 깨진 JSON을 던진다. 제외에 든 파일 이름은 읽지 않는다. */
function 원장읽기(뿌리 = 기본뿌리(), { strict = false, 제외 = [] } = {}) {
  const 폴더 = path.join(뿌리, 'docs', '현장카드');
  if (!fs.existsSync(폴더)) return [];
  const 뺄것 = new Set(제외);
  const 파일들 = fs.readdirSync(폴더).filter((f) => f.endsWith('.json') && !뺄것.has(f)).sort();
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

/** 지금 꽂아도 되는 카드. 후보 원장은 대기실이라 읽지 않는다. */
function 산카드들(뿌리, { 기준일 = 오늘문자열(), 만료포함 = false } = {}) {
  return 원장읽기(뿌리, { 제외: [후보원장이름] }).flatMap(({ 내용 }) => (Array.isArray(내용.카드) ? 내용.카드 : [])
    .filter((c) => c && c.상태 === '활성' && 스택판정(c, 내용).유효 && (만료포함 || !만료판정(c, 내용, 기준일).만료)));
}

function 목록정규화(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v.flatMap((x) => String(x || '').split(',')).map((s) => s.trim()).filter(Boolean);
  return String(v).split(',').map((s) => s.trim()).filter(Boolean);
}

const 말글자 = /[A-Za-z0-9_가-힣]/;
const 이어지나 = (글, i) => i > 0 && i < 글.length && 말글자.test(글[i - 1]) && 말글자.test(글[i]);

/** 글의 이 토막이 낱말째인가. 링크드인공개.js를 고칠 때 공개.js가 나왔다고 보지 않는다. */
const 낱말째 = (글, 처음, 끝) => !이어지나(글, 처음) && !이어지나(글, 끝);

function 나왔나(글, 이름) {
  for (let i = 글.indexOf(이름); i >= 0; i = 글.indexOf(이름, i + 1)) if (낱말째(글, i, i + 이름.length)) return true;
  return false;
}

/** 이름을 견줄 글. Windows 경로의 역슬래시도 /로 맞춘다. */
const 견줄글 = (명령, 파일) => [명령, 파일].filter(Boolean).join('\n').replaceAll('\\', '/').toLowerCase();

function 문맥추론(명령 = '', 파일 = '') {
  const 글 = 견줄글(명령, 파일);
  const 단계 = new Set();
  const 도구 = new Set();
  for (const r of 문맥규칙) {
    if (![...글.matchAll(new RegExp(r.식, 'gi'))].some((m) => 낱말째(글, m.index, m.index + m[0].length))) continue;
    for (const s of r.단계) 단계.add(s);
    // 글에 나온 도구가 있으면 그것만 센다. npx를 돌릴 때 taskkill 카드가 같은 점수로 오지 않게 한다.
    const 나온것 = r.도구.filter((t) => 나왔나(글, t.toLowerCase()));
    for (const t of 나온것.length ? 나온것 : r.도구) 도구.add(t);
  }
  return { 단계: [...단계], 도구: [...도구] };
}

function 한줄모양(카드) {
  return `- [${카드.id}] ${카드.제목} → ${카드.행동}`;
}

/** 현재 단계·도구·명령·파일에 맞는 살아있는 활성 카드를 점수가 높은 차례로 모두 고른다. 도구만이면 단계 이름만 같은 다른 도구의 카드를 뺀다. */
function 맞는카드(옵션 = {}) {
  if (process.env.SYNK_FIELD_CARDS === 'off' && !옵션.강제) return [];
  const 뿌리 = 옵션.뿌리 || 기본뿌리();

  const 추론 = 문맥추론(옵션.명령 || '', 옵션.파일 || '');
  const 단계들 = new Set([...목록정규화(옵션.단계), ...추론.단계]);
  const 도구들 = new Set([...목록정규화(옵션.도구), ...추론.도구].map((x) => x.toLowerCase()));
  const 원문글 = 견줄글(옵션.명령, 옵션.파일);

  if (!단계들.size && !도구들.size) return [];

  const 후보 = [];
  for (const c of 산카드들(뿌리, { 기준일: 옵션.기준일 || undefined, 만료포함: 옵션.만료포함 })) {
    let 점수 = 0;
    const 카드도구 = (Array.isArray(c.도구) ? c.도구 : []).map((x) => String(x).toLowerCase());
    const 카드단계 = Array.isArray(c.단계) ? c.단계 : [];
    if (카드단계.includes(실패단계) && !단계들.has(실패단계)) continue;
    for (const t of 카드도구) {
      const 직접언급 = t.length >= 4 && 나왔나(원문글, t);
      if (도구들.has(t)) 점수 += 직접언급 ? 14 : 10;
      else if (직접언급) 점수 += 8;
    }
    if (옵션.도구만 && !점수) continue;
    for (const s of 카드단계) {
      if (단계들.has(s)) 점수 += 5;
    }
    if (점수 <= 0) continue;
    if (c.중요도 === '높음') 점수 += 2;
    else if (c.중요도 === '보통') 점수 += 1;
    후보.push({ 카드: c, 점수, 확인: 날파싱(c.확인일) || 0 });
  }

  후보.sort((a, b) => (b.점수 - a.점수) || (b.확인 - a.확인) || String(a.카드.id).localeCompare(String(b.카드.id)));
  return 후보.map((h) => h.카드);
}

/** 맞는 카드를 최대 N장, 최대글자까지만 뽑는다. */
function 뽑기(옵션 = {}) {
  const 최대 = Number.isInteger(옵션.최대) && 옵션.최대 > 0 ? 옵션.최대 : 기본최대;
  const 최대글자 = Number.isInteger(옵션.최대글자) && 옵션.최대글자 > 0 ? 옵션.최대글자 : 기본최대글자;
  const 결과 = [];
  let 글자 = 0;
  for (const c of 맞는카드(옵션)) {
    if (결과.length >= 최대) break;
    const 줄길이 = 한줄모양(c).length + 1;
    if (결과.length > 0 && 글자 + 줄길이 > 최대글자) break;
    결과.push(c);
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
      도구만: true,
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

// ── Claude Code 훅 ───────────────────────────────────────────────────────

/** 대화 기록에서 앞서 본 자리(부터) 뒤로 쌓인 줄만 읽는다(수백 MB짜리가 있다). 그사이 압축됐는지와 다음에 이어 읽을 자리를 돌려준다. */
function 이어읽기(기록, 부터, 크기) {
  let 압축 = false;
  const fd = fs.openSync(기록, 'r');
  try {
    const 끝 = require('./회고뽑기.js').줄훑기(fd, 부터, 크기, (줄) => {
      if (압축 || !줄 || !줄.includes('compact_boundary')) return;
      try {
        const o = JSON.parse(줄);
        압축 = o.type === 'system' && o.subtype === 'compact_boundary';   // 대화에 인용된 말은 압축이 아니다
      } catch { /* 깨진 줄 */ }
    });
    return { 압축, 끝 };
  } finally { fs.closeSync(fd); }
}

function 세션상태경로(sessionId, 폴더) {
  const 안전 = String(sessionId || 'default').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
  return path.join(폴더, `${안전}.json`);
}

function 세션상태읽기(파일) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return { 주입됨: {} }; }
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

/**
 * 이 맥락의 대화 기록. 훅이 주는 transcript_path는 하위 에이전트 안에서도 본 세션의 것이라,
 * 하위 에이전트가 압축된 것을 알려면 제 기록을 찾아야 한다.
 */
function 대화기록({ transcript_path: 본기록, agent_id: 아이디 }) {
  if (!본기록 || !아이디) return 본기록;
  const 폴더 = path.join(String(본기록).replace(/\.jsonl$/, ''), 'subagents');
  let 묶음 = [];
  try { 묶음 = fs.readdirSync(path.join(폴더, 'workflows')).map((d) => path.join('workflows', d)); } catch { /* 워크플로를 쓰지 않은 세션 */ }
  return ['', ...묶음].map((d) => path.join(폴더, d, `agent-${아이디}.jsonl`)).find((p) => fs.existsSync(p)) || '';
}

/** 이 맥락에 넣은 것들. 그사이 압축됐으면 비운다. 하위 에이전트는 본 세션과 session_id가 같아 agent_id로 나눈다. 읽음은 이번에 읽은 바이트 수다. */
function 맥락열기(입력, 폴더) {
  const 상태파일 = 세션상태경로([입력.session_id, 입력.agent_id].filter(Boolean).join('_'), 폴더);
  const 상태 = 세션상태읽기(상태파일);
  const 기록 = 대화기록(입력) || '';
  const 크기 = fs.statSync(기록, { throwIfNoEntry: false })?.size;
  let 읽음 = 0;
  if (크기 !== undefined) {
    // 이어 읽을 자리가 없거나 기록이 줄었으면 그사이를 알 수 없어 압축된 것으로 본다.
    const { 압축, 끝 } = 상태.읽은곳 <= 크기 ? 이어읽기(기록, 상태.읽은곳, 크기) : { 압축: true, 끝: 크기 };
    if (압축) 상태.주입됨 = {};
    읽음 = 끝 - 상태.읽은곳;
    상태.읽은곳 = 끝;
  } else 상태.읽은곳 ??= 0;   // 첫 명령이 기록보다 먼저 돌았다. 생기면 처음부터 읽어 압축됐는지 본다.
  if (!상태.주입됨 || typeof 상태.주입됨 !== 'object') 상태.주입됨 = {};
  return { 상태파일, 상태, 읽음 };
}

/** 저장소에서 잰 파일 경로. 저장소 밖이면 ''. 작업 사본의 이름에 든 「codex」 같은 낱말에 걸리지 않게 한다. */
function 저장소안경로(파일, cwd) {
  if (!파일) return '';
  const 온 = path.resolve(cwd || '.', 파일);
  for (let dir = path.dirname(온); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.git'))) return path.relative(dir, 온);
    if (path.dirname(dir) === dir) return '';
  }
}

/** 실행 직전: 실제로 도는 명령이나 고치는 파일에 맞는 카드들. */
function 카드고르기(입력, 뿌리, 옵션) {
  const { tool_name: 도구명, tool_input: ti } = 입력;
  let 명령 = '';
  let 파일 = '';
  if (도구명 === 'Bash') 명령 = 도는명령(ti.command);
  else if (도구명 === 'PowerShell') 명령 = `powershell\n${도는명령(ti.command, true)}`;
  else 파일 = 저장소안경로(ti.file_path || ti.path, 입력.cwd);
  if (/\.md$/i.test(파일)) return [];   // 문서에 도구 이름이 들었어도 그 도구를 돌리는 것이 아니다
  return 맞는카드({ 뿌리, 명령, 파일, 도구만: true, 기준일: 옵션.기준일, 강제: 옵션.강제 });
}

const 훅글 = (카드들, 도구명) => 줄글(카드들, { 말머리: MARK, 머리말: `${도구명} 실행 직전 자동 주입` });

/** 실패 직후: 오류 글에 맞는 함정 하나. 읽기만 하는 명령이 찍은 남의 오류 글은 이번 실패의 까닭이 아니다. 끝줄이 셸이 낸 말이면 이번 실패다. */
function 함정고르기(입력, 뿌리, 옵션) {
  const { tool_name: 도구명, tool_input: ti } = 입력;
  const 파워셸 = 도구명 === 'PowerShell';
  const 오류 = String(입력.error || '');
  const 셸이낸말 = 오류.trim().split('\n').pop().split(' ')[0].endsWith('bash:');
  if ((파워셸 || 도구명 === 'Bash') && !셸이낸말 && 읽기만하나(도는명령(ti.command, 파워셸))) return [];
  const 하나 = 함정하나({
    뿌리: 옵션.뿌리 || 저장소찾기(입력.cwd, '현장노트'),
    카드들: 산카드들(뿌리, 옵션),
    오류,
  });
  return 하나 ? [하나] : [];
}

const 훅도구 = ['Bash', 'PowerShell', 'Write', 'Edit', 'MultiEdit'];

/** 훅 입력 → { additionalContext, ids } 또는 null */
function 훅처리(입력, 옵션 = {}) {
  const 시작 = Date.now();
  if (process.env.SYNK_FIELD_CARDS === 'off' && !옵션.강제) return null;
  if (!입력 || typeof 입력 !== 'object') return null;
  const 도구명 = String(입력.tool_name || '');
  const 실패 = 입력.hook_event_name === 'PostToolUseFailure';
  if (실패 ? 입력.is_interrupt : !훅도구.includes(도구명)) return null;
  const 뿌리 = 옵션.뿌리 || 저장소찾기(입력.cwd);
  if (!뿌리) return null;

  const 풀이 = { ...입력, tool_name: 도구명, tool_input: 입력.tool_input || {} };
  const 고른것 = (실패 ? 함정고르기 : 카드고르기)(풀이, 뿌리, 옵션);
  if (!고른것.length) return null;

  const 폴더 = 옵션.상태폴더 || 상태폴더();
  const { 상태파일, 상태, 읽음 } = 맥락열기(입력, 폴더);
  // 두 장을 넘는 나머지는 그 도구를 다시 쓸 때 들어간다.
  const 새것 = 고른것.filter((h) => !상태.주입됨[h.id]).slice(0, 훅최대);
  // 넣을 것이 없으면 적지 않는다. 많이 읽었을 때만 다음에 또 읽지 않게 자리를 옮겨 적는다.
  if (!새것.length && !(읽음 > 다시읽기최대)) return null;
  if (!실패 && 새것.length > 1 && 훅글(새것, 도구명).length > 훅최대글자) 새것.pop();

  const 지금 = typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now();
  for (const h of 새것) 상태.주입됨[h.id] = 지금;
  세션상태쓰기(상태파일, 상태);
  if (!새것.length) return null;

  const 글 = 실패 ? 함정글(새것[0], 함정최대글자) : 훅글(새것, 도구명);
  const ids = 새것.map((h) => h.id);
  발동기록쓰기(폴더, {
    ts: new Date(지금).toISOString(),
    session: String(입력.session_id || ''),
    agent: 입력.agent_id ? String(입력.agent_id) : undefined,
    tool: 도구명,
    ids,
    chars: 글.length,
    ms: Date.now() - 시작,
  });
  return { additionalContext: 글, ids };
}

// ── 자동 최신화·유통기한·스택 충돌 점검 ──────────────────────────────────

/** 발동 사건 하나의 열쇠. 수확이 잰 재발(재발.json)과 점검의 발동 기록을 이 열쇠로 잇는다. */
function 발동열쇠(session, ts, id) {
  return `${session}|${ts}|${id}`;
}

function 발동집계읽기(폴더, 기준일) {
  const 파일 = path.join(폴더, '기록.jsonl');
  if (!fs.existsSync(파일)) return { 있음: false, 첫날: null, 횟수: new Map(), 열쇠: new Map() };
  const 기준ms = 날파싱(기준일) || Date.now();
  const 한달전 = 기준ms - 30 * 86400000;
  const 횟수 = new Map();
  const 열쇠 = new Map();
  let 첫ms = Infinity;
  for (const 줄 of fs.readFileSync(파일, 'utf8').split('\n')) {
    if (!줄.trim()) continue;
    try {
      const o = JSON.parse(줄);
      const t = Date.parse(o.ts || '');
      if (Number.isFinite(t)) {
        if (t < 첫ms) 첫ms = t;
        if (t >= 한달전 && Array.isArray(o.ids)) {
          for (const id of o.ids) {
            횟수.set(id, (횟수.get(id) || 0) + 1);
            if (o.session) {
              if (!열쇠.has(id)) 열쇠.set(id, []);
              열쇠.get(id).push(발동열쇠(o.session, o.ts, id));
            }
          }
        }
      }
    } catch { /* ignore */ }
  }
  return { 있음: Number.isFinite(첫ms), 충분함: Number.isFinite(첫ms) && (기준ms - 첫ms) >= 30 * 86400000, 횟수, 열쇠 };
}

function 재발기록경로(폴더) {
  return path.join(폴더, '재발.json');
}

function 재발기록읽기(폴더) {
  try {
    const o = JSON.parse(fs.readFileSync(재발기록경로(폴더), 'utf8'));
    return { 갱신: o.갱신 || null, 사건: o.사건 && typeof o.사건 === 'object' ? o.사건 : {} };
  } catch { return { 갱신: null, 사건: {} }; }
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
  let 후보수 = 0;
  const 본아이디 = new Set();
  const 활성카드들 = [];
  const 규칙의도구 = new Set(문맥규칙.flatMap((r) => r.도구.map((x) => x.toLowerCase())));

  const 폴더 = path.join(뿌리, 'docs', '현장카드');
  if (!fs.existsSync(폴더)) {
    return { 기준일, 원장수: 0, 활성수: 0, 코드승격수: 0, 은퇴수: 0, 후보수: 0, 오류: ['docs/현장카드 폴더가 없다'], 스택충돌, 만료, 미사용, 카드별: [], 재발측정: { 갱신: null }, 노트경보: [] };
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
      if (c.상태 === '후보') { 후보수 += 1; continue; }
      if (이름 === 후보원장이름) {
        // 뽑기는 후보.json을 읽지 않으므로 여기서 활성으로 바꿔도 꽂히지 않는다.
        오류.push(`${id}: ${후보원장이름}에서 「${c.상태}」로 올렸지만 꽂히지 않는다 — 행동을 고쳐 쓰고 영역 원장으로 옮긴다`);
        continue;
      }
      if (c.상태 !== '활성') continue;
      for (const t of c.단계?.includes(실패단계) ? [] : c.도구 || []) {
        if (/\.(?:[cm]?js|py)$/.test(t) && !규칙의도구.has(t.toLowerCase())) 오류.push(`${id}: 문맥규칙이 ${t}를 몰라 그 대본을 돌려도 이 카드가 나오지 않는다`);
      }
      활성수 += 1;
      활성카드들.push({ id, 제목: c.제목, 원장: 이름 });

      const 스 = 스택판정(c, 내용);
      if (!스.유효) 스택충돌.push({ id, 제목: c.제목, 까닭: 스.까닭 });
      const 만 = 만료판정(c, 내용, 기준일);
      if (만.만료) 만료.push({ id, 제목: c.제목, 확인일: c.확인일, 까닭: 만.까닭 });
    }
  }

  const 기록폴더 = 옵션.상태폴더 || 상태폴더();
  const 집계 = 발동집계읽기(기록폴더, 기준일);
  if (집계.충분함) {
    for (const c of 활성카드들) {
      if (!집계.횟수.get(c.id)) 미사용.push(c);
    }
  }
  // 카드별 발동 횟수(30일)와 재발. 재발은 수확이 세션 기록을 읽어 재발.json에 남긴 사건만 센다.
  // 잰 사건이 없으면(세션 없는 CLI 발동, 아직 수확 전) 「재지 못함」.
  const 재발표 = 재발기록읽기(기록폴더);
  const 카드별 = 활성카드들.map((c) => {
    const 열쇠들 = 집계.열쇠.get(c.id) || [];
    let 잰 = 0;
    let 재발 = 0;
    for (const k of 열쇠들) {
      const r = 재발표.사건[k];
      if (!r) continue;
      잰 += 1;
      if (r.재발) 재발 += 1;
    }
    return { id: c.id, 제목: c.제목, 원장: c.원장, 발동: 집계.횟수.get(c.id) || 0, 잰, 재발, 재발칸: 잰 ? `${재발}/${잰}` : '재지 못함' };
  });
  const 노트경보 = 노트확인 ? 현장노트비대화점검(뿌리) : [];
  return { 기준일, 원장수, 활성수, 코드승격수, 은퇴수, 후보수, 오류, 스택충돌, 만료, 미사용, 카드별, 재발측정: { 갱신: 재발표.갱신 }, 노트경보 };
}

// ── 수확: 세션 기록의 지적과 반복 오류에서 후보 카드 만들기 ─────────────────

const 요약최대 = 40;
const 기본수확시간 = 24;
const 기본수확최대 = 30;

// 유호님 지적 표지. 강한 표지는 길이와 상관없이, 약한 표지(아니·왜·다시)는 짧은 말에서만 지적으로 본다.
const 강한지적 = /하지\s?마|하지\s?말|잘못|몇\s?번(?:을|이나|째)?\s?(?:말|얘기|이야기)|몇번말|틀렸|틀린|말했잖|했잖아|그랬잖|아니라고|아니잖|왜\s?자꾸|왜\s?또|또\s?그러|제대로\s?(?:해|하|안)|엉뚱|멋대로|마음대로/;
const 약한지적 = /(?:^|[^가-힣])(?:아니(?!면|었|겠|던|라면|더라도|어도|지만)|왜(?!곡|소)|다시)/;
// 직전 행동으로 치지 않는 기록용 도구(계획표 · 마무리 · 장 표시 · 도구 찾기).
const 기록용도구 = /^(?:mcp__ccd_turn__|mcp__ccd_session__mark_chapter$|ToolSearch$|TodoWrite$|TaskStop$|Monitor$|SubagentHandback$)/;
const 약한지적최대글자 = 200;
// 앱의 재시도 단추 · 이어서 깨우기처럼 사람이 친 지적이 아닌 말. 같은 글이 10분 안에 세 세션 이상 들어오면 일괄 발송으로 본다.
const 자동말 = /^(?:다시 ?시도해 ?(?:주세요|줘)|이어서 ?(?:해|해줘|해 ?주세요)?|계속(?: ?해| ?해줘| ?진행해)?|continue|retry|try again)[.!。\s]*$/i;
const 일괄발송세션 = 3;
const 일괄발송간격MS = 10 * 60 * 1000;
const 답줄여유MS = 30 * 60 * 1000;

// 사람 손이 막은 것과 연결 끊김은 실수가 아니다(지적은 사람 말에서 따로 줍는다).
const 오류제외 = /^(?:The user doesn't want to proceed|The user declined|\[Request interrupted|\[Tool call interrupted|Permission for this action was denied|The server-side auto mode classifier|Sibling tool call errored|Cancelled|Interrupted by user)/i;
const 없음이정상인명령 = new Set(['grep', 'rg', 'test', '[', 'diff', 'cmp', 'findstr', 'select-string', 'where', 'which']);
const 해석기 = new Set(['node', 'python', 'python3', 'py', 'bash', 'sh', 'pwsh', 'powershell', 'deno', 'bun', 'npx', 'tsx', 'uv', 'uvx']);
const 값받는깃발 = new Set(['-X', '-W', '--test-name-pattern', '--test-reporter', '--test-reporter-destination', '--test-concurrency', '-r', '--require', '--import', '--loader', '--max-old-space-size', '-File', '-ExecutionPolicy']);
const 건너뛸명령 = new Set(['cd', 'set-location', 'push-location', 'pop-location', 'pushd', 'popd', 'export', 'set', 'echo', 'printf', 'write-host', 'write-output', 'sleep', 'start-sleep', 'true', ':', 'local', 'if', 'for', 'foreach', 'while', 'fi', 'done', 'esac', '}', '{', 'mkdir', 'new-item', 'date', 'get-date', 'pwd', 'whoami', 'hostname', 'clear']);
const 앞말 = new Set(['&', 'env', 'time', 'then', 'do', 'else', 'sudo', 'exec', '!', 'nohup', 'stdbuf']);

const 조사꼬리 = /(?:으로|에서|에게|까지|부터|처럼|보다|이나|으면|하면|해서|하고|이다|였다|한다|된다|는|은|이|가|을|를|에|의|로|와|과|도|만|면)$/;
const 불용어 = new Set([
  'the', 'and', 'for', 'with', 'not', 'was', 'this', 'that', 'from', 'are', 'you', 'your', 'has', 'have', 'been', 'but', 'its', 'use',
  'file', 'error', 'exit', 'code', 'line', 'node', 'tools', 'docs', 'json', 'md', 'js', 'py', 'tmp',
  '하다', '있다', '없다', '먼저', '다시', '지금', '그것', '이것', '때문', '경우', '그리고', '그래서', '하지만', '그냥', '이번', '해줘', '해요', '입니다', '합니다',
]);

/** 경로는 마지막 이름만 남긴다(사용자 폴더 이름이 새지 않게). */
function 경로줄이기(글) {
  return String(글 || '').replace(/(?:[A-Za-z]:)?(?:[\\/]?[^\s\\/"'`<>|:*?]+)?(?:[\\/][^\s\\/"'`<>|:*?]+)+[\\/]?/g, (m) => {
    const 끝 = m.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
    return 끝 || m;
  });
}

/**
 * API 키 · 토큰 · 비밀번호 · 메일 · 전화 · 주민번호처럼 보이는 글을 지운다. 주소는 호스트만, 경로는 마지막 이름만 남긴다.
 * 순서: 이름 있는 비밀 → 빗금 섞인 긴 base64 → 경로 줄이기 → 빗금 없는 긴 토큰(경로가 먼저 잘려야 폴더 이름이 토큰으로 오인되지 않는다).
 */
function 비밀지우기(글) {
  const 앞 = String(글 || '')
    .replace(/-----BEGIN [A-Z ]+-----[\s\S]*?(?:-----END [A-Z ]+-----|$)/g, '[지움]')
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}/g, '[지움]')
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,}|xox[abprs]-[A-Za-z0-9-]{8,}|AIza[0-9A-Za-z_-]{16,}|AKIA[0-9A-Z]{12,}|ya29\.[0-9A-Za-z_-]{10,})/g, '[지움]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]{4,})?/g, '[지움]')
    .replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [지움]')
    .replace(/((?<![A-Za-z])(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|key|token|secret|password|passwd|pwd|비밀번호|비번|암호|토큰|키)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|\S+)/gi, '$1[지움]')
    .replace(/((?:비밀번호|비번|암호|password)\s*(?:은|는|이|가)?\s+)\S+/gi, '$1[지움]')
    .replace(/https?:\/\/([^\s/?#]+)\S*/gi, '$1')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[메일]')
    .replace(/\b01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}\b/g, '[전화]')
    .replace(/\b\d{6}-?[1-4]\d{6}\b/g, '[지움]')
    .replace(/[A-Za-z0-9+/]{40,}={0,2}/g, '[지움]');
  return 경로줄이기(앞).replace(/[A-Za-z0-9+_-]{32,}={0,2}/g, '[지움]');
}

function 자르기(글, 최대 = 요약최대) {
  const s = String(글 || '').trim();
  if (s.length <= 최대) return s;
  return `${s.slice(0, 최대 - 1).trimEnd()}…`;
}

/** 세션 글 → 남겨도 되는 40자 안쪽 요약. 비밀을 먼저 지우고 경로를 줄인 뒤 자른다. */
function 요약하기(글, 최대 = 요약최대) {
  const 정리 = 비밀지우기(String(글 || '')
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>\n]{1,80}>/g, ' '))
    .replace(/[`*#>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return 자르기(정리, 최대);
}

function 낱말들(글) {
  const out = new Set();
  for (let w of String(글 || '').toLowerCase().split(/[^0-9a-z가-힣._-]+/)) {
    w = w.replace(/^[._-]+|[._-]+$/g, '');
    if (/[가-힣]/.test(w) && w.length > 2) w = w.replace(조사꼬리, '');
    if (w.length < 2 || 불용어.has(w) || /^[\d._-]+$/.test(w)) continue;
    out.add(w);
  }
  return out;
}

/** 한글 낱말은 어간이 같으면(짧은 쪽이 2자 이상이고 긴 쪽의 앞머리) 같은 낱말로 본다. 예: 만료 · 만료되면, 로그인 · 로그인하세요 */
function 낱말같음(a, b) {
  if (a === b) return true;
  if (!/[가-힣]/.test(a) || !/[가-힣]/.test(b)) return false;
  const [짧, 긴] = a.length <= b.length ? [a, b] : [b, a];
  return 짧.length >= 2 && 긴.startsWith(짧);
}

function 겹친낱말수(가, 나) {
  let n = 0;
  for (const w of 가) {
    if (나.has(w)) { n += 1; continue; }
    for (const v of 나) {
      if (낱말같음(w, v)) { n += 1; break; }
    }
  }
  return n;
}

function 토큰나누기(마디) {
  return (마디.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((t) => t.replace(/^["']|["']$/g, ''));
}

function 해석기머리(프로그램, 토큰) {
  let 시험 = false;
  for (let i = 1; i < 토큰.length; i += 1) {
    const t = 토큰[i];
    if (t === '-') return `${프로그램} -`;
    if ((프로그램.startsWith('python') || 프로그램 === 'py') && (t === '-m' || t === '-c')) {
      return t === '-m' && 토큰[i + 1] ? `${프로그램} -m ${path.basename(토큰[i + 1])}` : `${프로그램} -c`;
    }
    if (프로그램 === 'node' && (t === '-e' || t === '--eval' || t === '-p')) return 'node -e';
    if (t === '--test') { 시험 = true; continue; }
    if (t.startsWith('-')) { if (값받는깃발.has(t)) i += 1; continue; }
    if (/^[<>]/.test(t)) break;
    const 대본 = path.basename(t.replace(/\\/g, '/'));
    const 다음 = 토큰[i + 1];
    const 부명령 = !시험 && 다음 && /^[a-z가-힣][a-z가-힣_-]{1,15}$/i.test(다음) ? ` ${다음}` : '';
    return `${프로그램}${시험 ? ' --test' : ''} ${대본}${부명령}`;
  }
  return `${프로그램}${시험 ? ' --test' : ''}`;
}

/**
 * 셸 명령 → { 머리, 마디 }. 머리는 「프로그램 대본 부명령」, 마디는 그 머리가 나온 명령 조각(문맥 추론용).
 * 예: `cd x && timeout 600 python -I -X utf8 tools/시드림그림.py C1` → 머리 `python 시드림그림.py`
 */
function 명령풀기(명령) {
  for (const 줄 of String(명령 || '').split(/\r?\n/)) {
    for (const 원마디 of 줄.split(/&&|\|\||;|\|/)) {
      const 마디 = 원마디.trim();
      if (!마디 || 마디.startsWith('#')) continue;
      let 토큰 = 토큰나누기(마디);
      for (;;) {
        if (토큰.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(토큰[0]) || 앞말.has(토큰[0].toLowerCase()))) { 토큰.shift(); continue; }
        // timeout 600 <명령>, timeout -k 5 60 <명령>: 감싼 명령을 본다.
        if (토큰.length && 토큰[0].toLowerCase() === 'timeout') {
          토큰.shift();
          while (토큰.length && (/^-/.test(토큰[0]) || /^\d+(?:\.\d+)?[smhd]?$/.test(토큰[0]))) 토큰.shift();
          continue;
        }
        break;
      }
      if (토큰.length >= 2 && /^\$[\w:]+$/.test(토큰[0]) && 토큰[1] === '=') 토큰 = 토큰.slice(2);
      if (!토큰.length) continue;
      const 프로그램 = path.basename(토큰[0].replace(/\\/g, '/')).replace(/\.exe$/i, '').toLowerCase();
      if (!프로그램 || 건너뛸명령.has(프로그램) || /^[$(]/.test(프로그램)) continue;
      if (해석기.has(프로그램)) return { 머리: 해석기머리(프로그램, 토큰), 마디 };
      const 다음 = 토큰.slice(1).find((t) => !t.startsWith('-'));
      const 머리 = 다음 && /^[a-z가-힣][a-z가-힣0-9_-]{1,20}$/i.test(다음) ? `${프로그램} ${다음.toLowerCase()}` : 프로그램;
      return { 머리, 마디 };
    }
  }
  return { 머리: '', 마디: '' };
}

function 명령머리(명령) {
  return 명령풀기(명령).머리;
}

/** 명령 머리에서 카드 도구로 쓸 이름(대본 파일 이름 또는 프로그램). */
function 머리도구(머리) {
  const 토큰 = String(머리 || '').split(' ').filter(Boolean);
  const 대본 = 토큰.slice(1).find((t) => /\.[A-Za-z0-9]{1,5}$/.test(t));
  return 대본 || 토큰[0] || '';
}

function 결과글(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((b) => (b && b.type === 'text' ? String(b.text || '') : '')).join('\n');
  return '';
}

/** 오류 결과 글 → { 끝코드, 요약, 머리글(묶음용 정규화) } */
function 오류풀기(글) {
  const 원 = String(글 || '').replace(/<\/?tool_use_error>/g, '').trim();
  const m = /^Exit code (\d+)\s*/.exec(원);
  const 줄들 = (m ? 원.slice(m[0].length) : 원).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  // 스택 줄 · 코드 줄 · 꺾쇠 표시는 원인 설명이 아니므로 건너뛴다.
  const 설명줄 = 줄들.filter((s) => !/^(?:at\s|throw\s|\^+$|\d+\s*[|:]\s|node:internal|[{}()[\];]+$|[-+]\s|Node\.js v\d)/.test(s));
  const 고른줄 = (m && (설명줄.find((s) => /^\w*(?:Error|Exception)\b|오류|실패|fatal|denied|not found|no such|없|cannot|can't|failed|✖|✗|멈춤|invalid/i.test(s)) || 설명줄[0])) || 줄들[0] || '';
  const 요약 = 요약하기(고른줄) || (m ? `끝 코드 ${m[1]}` : '');
  const 머리글 = 자르기(비밀지우기(줄들[0] || '')
    .replace(/"[^"]*"|'[^']*'|「[^」]*」/g, '…')
    .replace(/\d+/g, 'N')
    .replace(/\s+/g, ' '), 요약최대);
  return { 끝코드: m ? Number(m[1]) : null, 요약, 머리글 };
}

/** 사람 말에서 지적이 담긴 문장 하나를 고른다. 지적이 아니면 ''. */
function 지적문장(글) {
  const 본문 = String(글 || '').replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, ' ').trim();
  if (!본문 || 본문.startsWith('<') || 본문.startsWith('/') || 자동말.test(본문)) return '';
  const 강함 = 강한지적.test(본문);
  if (!강함 && !(본문.length <= 약한지적최대글자 && 약한지적.test(본문))) return '';
  const 문장들 = 본문.split(/(?<=[.!?。])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  return 문장들.find((s) => 강한지적.test(s)) || 문장들.find((s) => 약한지적.test(s)) || 문장들[0] || '';
}

// 훅의 시작 비용을 늘리지 않도록 수확을 호출할 때만 회고 판독기를 읽는다.
function 세션훑기(f, 이후ms, 모음, 판독기, 알던) {
  const 세션 = f.세션;
  const 쓰임 = new Map();
  let 직전 = null;
  const fd = fs.openSync(f.경로, 'r');
  try {
    return 판독기.줄훑기(fd, 0, fs.fstatSync(fd).size, (줄, 자리, 큼) => {
      const 판 = 판독기.줄가르기(줄, 알던, 큼, f.형식);
      const o = 판.o;
      if (!o || o.isSidechain || 판.종류 === '모름') return;
      const t = 판독기.줄시각(o);
      const 내용 = o.message?.content;
      if (판.종류 === '답' && t < 이후ms - 답줄여유MS) return;

      if (o.type === 'assistant' && Array.isArray(내용)) {
        for (const b of 내용) {
          if (!b) continue;
          if (b.type === 'tool_use') {
            const 입력 = b.input && typeof b.input === 'object' ? b.input : {};
            const 명령 = typeof 입력.command === 'string' ? 입력.command.slice(0, 4000) : '';
            const 파일경로 = typeof (입력.file_path || 입력.notebook_path) === 'string' ? (입력.file_path || 입력.notebook_path) : '';
            const 풀이 = 명령 ? 명령풀기(명령) : { 머리: '', 마디: '' };
            const 기록 = { 도구: String(b.name || ''), 머리: 풀이.머리, 마디: 풀이.마디, 파일: 파일경로 };
            쓰임.set(b.id, 기록);
            if (!기록용도구.test(기록.도구)) 직전 = { ...기록, 글: (직전 && 직전.글) || '' };
          } else if (b.type === 'text' && String(b.text || '').trim()) {
            직전 = { ...(직전 || { 도구: '', 머리: '', 마디: '', 파일: '' }), 글: String(b.text).slice(0, 2000) };
          }
        }
        return;
      }

      if (판.종류 === '걸러냄' && 판.표식) { 직전 = null; return; }
      if (판.종류 === '사람말') {
        const 글 = 판.말.글;
        if (Number.isFinite(t) && t >= 이후ms && 직전) {
          const 문장 = 지적문장(글);
          const 요약 = 문장 ? 요약하기(문장) : '';
          if (요약) {
            const 행동요약 = 직전.도구
              ? 자르기(비밀지우기(`${직전.도구} ${직전.머리 || (직전.파일 ? path.basename(직전.파일.replace(/\\/g, '/')) : '')}`.trim()))
              : 요약하기(직전.글);
            모음.지적.push({
              세션, t,
              요약,
              행동요약,
              문맥: 문맥추론([직전.마디, 문장].filter(Boolean).join('\n'), 직전.파일),
              직전도구: 직전.도구,
              직전머리: 직전.머리,
            });
          }
        }
        직전 = null;
        return;
      }

      if (o.type !== 'user' || !Array.isArray(내용) || !Number.isFinite(t) || t < 이후ms) return;
      for (const b of 내용) {
        if (!b || b.type !== 'tool_result' || !b.is_error) continue;
        const 글 = 결과글(b.content);
        if (!글.trim() || 오류제외.test(글.trim())) continue;
        const 쓴것 = 쓰임.get(b.tool_use_id);
        if (!쓴것) continue; // 창보다 30분 넘게 앞선 부름의 결과는 무엇을 불렀는지 몰라 넘긴다
        const 풀이 = 오류풀기(글);
        const 셸 = 쓴것.도구 === 'Bash' || 쓴것.도구 === 'PowerShell';
        const 프로그램 = (쓴것.머리 || '').split(' ')[0];
        if (셸 && 풀이.끝코드 === 1 && 없음이정상인명령.has(프로그램)) continue;
        const 머리 = 셸 && 풀이.끝코드 !== null && 쓴것.머리 ? 비밀지우기(쓴것.머리) : '';
        const 묶음 = `${쓴것.도구}|${머리 || 풀이.머리글}`;
        const 문맥 = 문맥추론(쓴것.마디, 쓴것.파일);
        const 도구들 = [...new Set([...문맥.도구, ...(머리 ? [머리도구(머리)] : []), ...(셸 ? [] : [쓴것.도구])].filter(Boolean))];
        모음.오류.push({ 세션, t, 도구: 쓴것.도구, 머리, 묶음, 요약: 풀이.요약, 머리글: 풀이.머리글, 문맥: { 단계: 문맥.단계, 도구: 도구들 } });
      }
    });
  } finally { fs.closeSync(fd); }
}

function 수확지문(종류, 열쇠) {
  return require('node:crypto').createHash('sha1').update(`${종류}|${열쇠}`).digest('hex');
}

function 지적카드(묶음, 확인일) {
  const x = 묶음.대표;
  const 도구 = x.문맥.도구.length ? x.문맥.도구 : [x.직전도구 || '대화'];
  const 단계 = x.문맥.단계.length ? x.문맥.단계 : ['지적'];
  return {
    id: `CAND-${묶음.지문.slice(0, 8)}`,
    단계,
    도구,
    스택: '',
    상태: '후보',
    중요도: '보통',
    확인일,
    제목: `${x.행동요약 || '직전 행동'} 뒤 지적: 「${x.요약}」`,
    행동: `(초안) 「${x.요약}」 지적을 받은 직전 행동(${x.행동요약 || '알 수 없음'})을 되풀이하지 않는다. 활성으로 올릴 때 바른 행동 한 줄로 고쳐 쓴다.`,
    원문: `docs/현장카드/${후보원장이름}`,
    수확: { 종류: '지적', 지문: 묶음.지문, 횟수: 묶음.횟수, 세션수: 묶음.세션.size, 처음: new Date(묶음.처음).toISOString(), 마지막: new Date(묶음.마지막).toISOString(), 직전행동: x.행동요약 },
  };
}

function 오류카드(묶음, 확인일) {
  const x = 묶음.대표;
  const 무엇 = x.머리 || `${x.도구} 도구`;
  const 도구 = x.문맥.도구.length ? x.문맥.도구 : [x.도구];
  const 단계 = x.문맥.단계.length ? x.문맥.단계 : ['미분류'];
  return {
    id: `CAND-${묶음.지문.slice(0, 8)}`,
    단계,
    도구,
    스택: '',
    상태: '후보',
    중요도: '보통',
    확인일,
    제목: `${무엇} ${묶음.횟수}번 실패(${묶음.세션.size}세션): ${x.요약 || x.머리글}`,
    행동: `(초안) ${무엇} 실행 전에 「${x.요약 || x.머리글}」의 원인을 먼저 확인한다. 활성으로 올릴 때 바른 행동 한 줄로 고쳐 쓴다.`,
    원문: `docs/현장카드/${후보원장이름}`,
    수확: { 종류: '반복오류', 지문: 묶음.지문, 횟수: 묶음.횟수, 세션수: 묶음.세션.size, 처음: new Date(묶음.처음).toISOString(), 마지막: new Date(묶음.마지막).toISOString(), 도구: x.도구, 명령머리: x.머리 },
  };
}

/** 이미 있는 카드(후보 말고 활성·코드승격)와 도구 하나 이상, 핵심 낱말 둘 이상이 겹치면 그 카드 id. */
function 겹친카드찾기(도구, 낱말, 기존) {
  const 도구집합 = new Set(도구.map((x) => String(x).toLowerCase()));
  for (const c of 기존) {
    if (!c.도구.some((t) => 도구집합.has(t))) continue;
    if (겹친낱말수(낱말, c.낱말) >= 2) return c.id;
  }
  return '';
}

function 후보원장쓰기(뿌리, 새카드들) {
  const 폴더 = path.join(뿌리, 'docs', '현장카드');
  const 경로 = path.join(폴더, 후보원장이름);
  let 원장;
  let 줄끝 = '\n';
  if (fs.existsSync(경로)) {
    const raw = fs.readFileSync(경로, 'utf8');
    if (raw.includes('\r\n')) 줄끝 = '\r\n';
    원장 = JSON.parse(raw.replace(/^﻿/, ''));
    if (!원장 || !Array.isArray(원장.카드)) throw Error(`${경로}: 카드 배열이 없다`);
  } else {
    fs.mkdirSync(폴더, { recursive: true });
    원장 = {
      판: 1,
      설명: '수확(node tools/현장주입.js 수확 --실행)이 세션 기록의 지적과 반복 오류에서 만든 후보 카드 대기실. 뽑기와 훅은 이 원장을 읽지 않는다. 사람이나 오리진이 행동을 고쳐 쓰고 스택을 정해 영역 원장으로 옮기며 상태를 활성으로 올린다. 버릴 후보는 상태를 은퇴로 둔다(같은 후보가 다시 수확되지 않게).',
      기본유통일: 30,
      활성스택: {},
      은퇴스택: [],
      카드: [],
    };
  }
  원장.카드.push(...새카드들);
  const 임시 = `${경로}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(임시, JSON.stringify(원장, null, 2).replace(/\n/g, 줄끝) + 줄끝, 'utf8');
  fs.renameSync(임시, 경로);
  return 경로;
}

function 재발기록쓰기(폴더, 새사건, 지금) {
  const 옛 = 재발기록읽기(폴더);
  const 한도 = 지금 - 45 * 86400000;
  const 사건 = {};
  for (const [k, v] of Object.entries({ ...옛.사건, ...새사건 })) {
    const t = Date.parse((v && v.t) || '');
    if (Number.isFinite(t) && t >= 한도) 사건[k] = v;
  }
  try {
    fs.mkdirSync(폴더, { recursive: true });
    const 임시 = `${재발기록경로(폴더)}.tmp-${process.pid}`;
    fs.writeFileSync(임시, JSON.stringify({ 갱신: new Date(지금).toISOString(), 사건 }), 'utf8');
    fs.renameSync(임시, 재발기록경로(폴더));
  } catch { /* 재발 기록 실패로 수확을 깨지 않는다 */ }
}

/**
 * 최근 N시간 세션 기록에서 지적과 반복 오류를 찾아 후보 카드를 만든다. 실행: true일 때만 후보.json에 덧붙인다.
 * 함께 발동 기록(기록.jsonl)의 창 안 사건마다 「발동 뒤 같은 세션에서 카드 도구와 낱말이 겹치는 오류가 났는지」를 재서 재발.json에 남긴다.
 */
function 수확(옵션 = {}) {
  const 시작 = Date.now();
  const 지금 = typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now();
  const 시간 = Number(옵션.시간) > 0 ? Math.min(Number(옵션.시간), 24 * 60) : 기본수확시간;
  const 이후ms = 지금 - 시간 * 3600 * 1000;
  const 뿌리 = 옵션.뿌리 || 기본뿌리();
  const 판독기 = require('./회고뽑기.js');
  const 알던 = 판독기.알던만들기(옵션.알던줄);
  const 기록뿌리 = 옵션.기록뿌리 || process.env.SYNK_FIELD_HARVEST_DIR;
  const 폴더규칙 = 옵션.접두들?.length ? { 접두: 옵션.접두들 } : (옵션.폴더규칙 || 판독기.기본폴더규칙(뿌리));
  const 최대 = Number.isInteger(옵션.최대) && 옵션.최대 > 0 ? 옵션.최대 : 기본수확최대;
  const 확인일 = 오늘문자열(new Date(지금));
  const 폴더 = 옵션.상태폴더 || 상태폴더();

  const 못오름 = [];
  const 파일들 = 판독기.세션기록목록({ ...옵션, 저장소: 옵션.저장소 || 뿌리, 기록뿌리, 폴더규칙 }, 못오름, 이후ms);
  const 모음 = { 지적: [], 오류: [] };
  let 읽은바이트 = 0;
  const 읽은세션 = new Set();
  let 읽은파일 = 0;
  for (const f of 파일들) {
    try {
      const 이번 = { 지적: [], 오류: [] };
      읽은바이트 += 세션훑기(f, 이후ms, 이번, 판독기, 알던);
      for (const x of 이번.지적) 모음.지적.push(x);
      for (const x of 이번.오류) 모음.오류.push(x);
      읽은세션.add(f.세션);
      읽은파일 += 1;
    } catch (e) { 못오름.push({ 자리: f.경로, 까닭: e.code || '읽기 오류' }); }
  }

  // 지적은 요약 글로, 오류는 도구와 명령 머리(셸 끝 코드) 또는 오류 첫 줄로 묶는다.
  const 지적묶음 = new Map();
  for (const x of 모음.지적) {
    const 지문 = 수확지문('지적', x.요약.replace(/\s+/g, ' ').toLowerCase());
    const g = 지적묶음.get(지문) || { 지문, 횟수: 0, 세션: new Set(), 처음: x.t, 마지막: x.t, 대표: x };
    g.횟수 += 1; g.세션.add(x.세션);
    if (x.t < g.처음) g.처음 = x.t;
    if (x.t >= g.마지막) { g.마지막 = x.t; g.대표 = x; }
    지적묶음.set(지문, g);
  }
  const 오류묶음 = new Map();
  for (const x of 모음.오류) {
    const 지문 = 수확지문('반복오류', x.묶음);
    const g = 오류묶음.get(지문) || { 지문, 횟수: 0, 세션: new Set(), 처음: x.t, 마지막: x.t, 대표: x, 요약들: new Map() };
    g.횟수 += 1; g.세션.add(x.세션);
    if (x.t < g.처음) g.처음 = x.t;
    if (x.t >= g.마지막) g.마지막 = x.t;
    if (x.요약) g.요약들.set(x.요약, (g.요약들.get(x.요약) || 0) + 1);
    오류묶음.set(지문, g);
  }
  for (const g of 오류묶음.values()) {
    // 가장 자주 나온 오류 요약을 대표로 쓴다.
    const 많은 = [...g.요약들.entries()].sort((a, b) => b[1] - a[1])[0];
    if (많은) g.대표 = { ...g.대표, 요약: 많은[0] };
  }

  // 이미 있는 카드: 지문이 같은 후보(어느 상태든)와, 도구·핵심 낱말이 겹치는 활성·코드승격 카드는 넣지 않는다.
  const 본지문 = new Set();
  const 기존 = [];
  const 카드표 = new Map();
  for (const { 내용 } of 원장읽기(뿌리)) {
    for (const c of Array.isArray(내용.카드) ? 내용.카드 : []) {
      if (!c || !c.id) continue;
      if (c.수확 && c.수확.지문) 본지문.add(c.수확.지문);
      const 도구 = (Array.isArray(c.도구) ? c.도구 : []).map((x) => String(x).toLowerCase());
      const 낱말 = 낱말들(`${c.제목 || ''} ${c.행동 || ''}`);
      카드표.set(c.id, { 도구: new Set(도구), 낱말 });
      if (c.상태 === '활성' || c.상태 === '코드승격') 기존.push({ id: c.id, 도구, 낱말 });
    }
  }

  const 후보 = [];
  const 겹침 = [];
  let 이미후보 = 0;
  const 넣기 = (카드, 낱말원) => {
    if (본지문.has(카드.수확.지문)) { 이미후보 += 1; return; }
    const 도구이름 = new Set(카드.도구.map((x) => String(x).toLowerCase()));
    const 낱말 = new Set([...낱말들(낱말원)].filter((w) => !도구이름.has(w)));
    const 겹친 = 겹친카드찾기(카드.도구, 낱말, 기존);
    if (겹친) { 겹침.push({ id: 카드.id, 제목: 카드.제목, 겹친카드: 겹친 }); return; }
    본지문.add(카드.수확.지문);
    후보.push(카드);
  };
  const 일괄발송 = (g) => g.세션.size >= 일괄발송세션 && (g.마지막 - g.처음) <= 일괄발송간격MS;
  const 지적들 = [...지적묶음.values()].filter((g) => !일괄발송(g)).sort((a, b) => b.마지막 - a.마지막);
  for (const g of 지적들) {
    const x = g.대표;
    넣기(지적카드(g, 확인일), `${x.요약} ${x.행동요약}`);
  }
  const 오류들 = [...오류묶음.values()].filter((g) => g.횟수 >= 2).sort((a, b) => (b.세션.size - a.세션.size) || (b.횟수 - a.횟수) || (b.마지막 - a.마지막));
  for (const g of 오류들) {
    const x = g.대표;
    넣기(오류카드(g, 확인일), `${x.요약} ${x.머리글}`);
  }
  const 남긴후보 = 후보.slice(0, 최대);

  // 재발: 창 안의 발동 사건마다, 같은 세션에서 발동 뒤 카드 도구와 낱말이 겹치는 오류가 났는지.
  const 세션오류 = new Map();
  for (const x of 모음.오류) {
    if (!세션오류.has(x.세션)) 세션오류.set(x.세션, []);
    // 재발 비교에는 부른 도구 이름(PowerShell 등)도 넣는다. 셸 카드가 그 이름으로 묶여 있다.
    세션오류.get(x.세션).push({ t: x.t, 도구: new Set([...x.문맥.도구, x.도구].map((s) => String(s).toLowerCase())), 낱말: 낱말들(x.요약) });
  }
  const 새사건 = {};
  let 잰사건 = 0;
  let 재발사건 = 0;
  const 기록파일 = path.join(폴더, '기록.jsonl');
  if (fs.existsSync(기록파일)) {
    for (const 줄 of fs.readFileSync(기록파일, 'utf8').split('\n')) {
      if (!줄.trim()) continue;
      let ev;
      try { ev = JSON.parse(줄); } catch { continue; }
      const t = Date.parse(ev.ts || '');
      if (!ev.session || !Number.isFinite(t) || t < 이후ms || !읽은세션.has(ev.session) || !Array.isArray(ev.ids)) continue;
      const 오류목록 = 세션오류.get(ev.session) || [];
      for (const id of ev.ids) {
        const c = 카드표.get(id);
        if (!c) continue;
        // 도구 이름 자체(powershell 등)가 겹치는 것은 낱말 겹침으로 치지 않는다.
        const 재발 = 오류목록.some((e) => e.t > t && [...e.도구].some((d) => c.도구.has(d))
          && 겹친낱말수(new Set([...e.낱말].filter((w) => !c.도구.has(w))), c.낱말) >= 1);
        새사건[발동열쇠(ev.session, ev.ts, id)] = { t: ev.ts, 재발 };
        잰사건 += 1;
        if (재발) 재발사건 += 1;
      }
    }
  }
  if (잰사건) 재발기록쓰기(폴더, 새사건, 지금);

  let 저장 = null;
  if (옵션.실행 && 남긴후보.length) 저장 = 후보원장쓰기(뿌리, 남긴후보);

  return {
    시간,
    읽은파일,
    못오름,
    읽은바이트,
    지적수: 모음.지적.length,
    오류수: 모음.오류.length,
    반복오류묶음: 오류들.length,
    후보: 남긴후보,
    더있음: Math.max(0, 후보.length - 남긴후보.length),
    겹침,
    이미후보,
    재발: { 잰사건, 재발사건 },
    실행: Boolean(옵션.실행),
    저장,
    ms: Date.now() - 시작,
  };
}

// ── Claude Code 훅 안전 설치 ─────────────────────────────────────────────

function 기본운영사본() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'synk', 'ops', 'SYNK-appsscript');
}

function 백업시각문자열(now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  return kst.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

// Node 훅(현장주입.js)이나 같은 일을 하는 Rust 판(synk-field-cards-hook[.exe])이 이미 있으면 등록된 것으로 본다.
const 훅표지 = ['현장주입.js', 'synk-field-cards-hook'];
// Windows 파일 이름은 대소문자를 가리지 않으므로(SYNK-FIELD-CARDS-HOOK.EXE도 같은 파일) 소문자로 맞춰 본다.
const 훅표지포함 = (v) => { const t = String(v || '').toLowerCase(); return 훅표지.some((m) => t.includes(m.toLowerCase())); };

function 훅등록여부(cfg) {
  const 목록 = cfg && cfg.hooks && Array.isArray(cfg.hooks.PreToolUse) ? cfg.hooks.PreToolUse : [];
  for (const entry of 목록) {
    const 하위 = entry && Array.isArray(entry.hooks) ? entry.hooks : [];
    for (const h of 하위) {
      if (!h || typeof h !== 'object') continue;
      if (훅표지포함(h.command)) return true;
      if (Array.isArray(h.args) && h.args.some(훅표지포함)) return true;
    }
  }
  return false;
}

/** ~/.claude/settings.json의 실행 직전과 실패 직후 자리에 운영 사본의 현장주입 훅을 멱등·백업 후 추가한다(autoMode 불간섭). */
function 훅설치(옵션 = {}) {
  const 설정경로 = path.resolve(옵션.설정 || path.join(os.homedir(), '.claude', 'settings.json'));
  const 운영사본경로 = path.resolve(옵션.운영사본 || 기본운영사본());
  const 스크립트경로 = path.join(운영사본경로, 'tools', '현장주입.js');
  const 노드경로 = String(옵션.노드 || process.execPath).replace(/\\/g, '/');
  const 스크립트슬래시 = 스크립트경로.replace(/\\/g, '/');
  const hooks = [{ type: 'command', command: `"${노드경로}" "${스크립트슬래시}" 훅`, timeout: 10 }];
  const 항목 = { matcher: 'Bash|PowerShell|Write|Edit', hooks };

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
      메시지: '이미 PreToolUse 훅에 현장주입 훅(현장주입.js 또는 synk-field-cards-hook)이 등록되어 있습니다.',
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
  for (const [사건, 새항목] of [['PreToolUse', 항목], ['PostToolUseFailure', { hooks }]]) {
    if (!Array.isArray(cfg.hooks[사건])) cfg.hooks[사건] = [];
    cfg.hooks[사건].push(새항목);
  }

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
    메시지: `PreToolUse와 PostToolUseFailure 훅에 현장주입.js를 등록했습니다(백업: ${백업경로}).`,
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
    최대지정: false,
    기준일: '',
    설정: '',
    운영사본: '',
    노드: '',
    시간: 기본수확시간,
    기록폴더: '',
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
    else if (a === '--최대') { o.최대 = Number(argv[++i]) || 기본최대; o.최대지정 = true; }
    else if (a === '--최대글자') o.최대글자 = Number(argv[++i]);
    else if (a === '--시간') o.시간 = Number(argv[++i]) || 기본수확시간;
    else if (a === '--기록폴더') o.기록폴더 = argv[++i] || '';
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
          hookSpecificOutput: { hookEventName: 입력.hook_event_name || 'PreToolUse', additionalContext: res.additionalContext },
        }));
      }
    } catch { /* 훅 오류는 조용히 넘긴다 */ }
    return 0;
  }
  if (o.명령 === '뽑기') {
    const 카드들 = 뽑기({ 단계: o.단계, 도구: o.도구, 명령: o.대상명령, 파일: o.파일, 최대: o.최대, 최대글자: o.최대글자, 기준일: o.기준일 || undefined });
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
      console.log(`[현장 카드 점검] 기준일 ${r.기준일} | 원장 ${r.원장수}개 | 활성 ${r.활성수} · 코드승격 ${r.코드승격수} · 은퇴 ${r.은퇴수} · 후보 ${r.후보수}`);
      for (const e of r.오류) console.log(`  ✗ 오류: ${e}`);
      for (const s of r.스택충돌) console.log(`  ✗ 스택충돌 [${s.id}] ${s.제목} (${s.까닭})`);
      for (const m of r.만료) console.log(`  ? 유통기한 만료 [${m.id}] ${m.제목} (${m.까닭})`);
      for (const u of r.미사용) console.log(`  · 30일 미발동 [${u.id}] ${u.제목}`);
      for (const n of r.노트경보) console.log(`  · 비대화 노트 ${n.파일}: ${n.줄수}줄, 먼저 볼 것 ${n.먼저볼것항목수}개`);
      const 발동한것 = r.카드별.filter((c) => c.발동 > 0).sort((a, b) => (b.발동 - a.발동) || a.id.localeCompare(b.id));
      console.log(`  발동(30일) ${발동한것.length}장 / 활성 ${r.활성수}장 · 재발 측정 ${r.재발측정.갱신 ? `${r.재발측정.갱신} 수확 기준` : '없음(수확 전)'}`);
      for (const c of 발동한것) console.log(`    ${String(c.발동).padStart(3)}회 · 재발 ${c.재발칸.padEnd(5)} [${c.id}] ${c.제목}`);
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
  if (o.명령 === '수확') {
    let r;
    try {
      r = 수확({
        시간: o.시간,
        최대: o.최대지정 ? o.최대 : 기본수확최대,
        기록뿌리: o.기록폴더 || undefined,
        실행: o.실행,
      });
    } catch (e) {
      console.error(`[현장 카드 수확] 실패: ${e.message}`);
      return 1;
    }
    if (o.json) {
      console.log(JSON.stringify(r, null, 2));
      return 0;
    }
    if (r.못오름.length) console.error('읽지 못한 기록 위치 ' + r.못오름.length + '곳 (--json의 못오름 참조)');
    const 크기 = r.읽은바이트 >= 1e9 ? `${(r.읽은바이트 / 1e9).toFixed(1)}GB` : `${(r.읽은바이트 / 1e6).toFixed(1)}MB`;
    console.log(`[현장 카드 수확] 최근 ${r.시간}시간 · 세션 기록 ${r.읽은파일}개(${크기}) · 지적 ${r.지적수} · 오류 ${r.오류수}(두 번 이상 묶음 ${r.반복오류묶음}) → 후보 ${r.후보.length}장${r.더있음 ? ` (+${r.더있음}장 더, --최대로 늘림)` : ''} · 겹쳐서 뺌 ${r.겹침.length} · 이미 후보 ${r.이미후보} · ${(r.ms / 1000).toFixed(1)}초`);
    for (const c of r.후보) {
      console.log(`  + [${c.id}] (${c.수확.종류} ${c.수확.횟수}회/${c.수확.세션수}세션 · ${c.도구.join(', ')}) ${c.제목}`);
    }
    for (const x of r.겹침) console.log(`  = 겹침 [${x.겹친카드}] ${x.제목}`);
    if (r.재발.잰사건) console.log(`  재발 측정: 발동 ${r.재발.잰사건}건 중 같은 실수로 보이는 오류 ${r.재발.재발사건}건(점검에 반영)`);
    if (r.실행) console.log(r.저장 ? `  후보 ${r.후보.length}장을 ${r.저장}에 덧붙였습니다.` : '  덧붙일 새 후보가 없습니다.');
    else if (r.후보.length) console.log(`  미리 보기입니다. --실행을 붙이면 docs/현장카드/${후보원장이름}에 덧붙입니다.`);
    return 0;
  }
  console.error('사용: node tools/현장주입.js <뽑기|훅|점검|훅설치|수확> [옵션]');
  return 2;
}

if (require.main === module) process.exitCode = main();
module.exports = {
  뽑기, 산카드들, 줄글, 도구안내, 훅처리, 점검, 훅설치, 수확, 문맥추론, 원장읽기, 스택판정, 만료판정, MARK, 기본최대글자,
  명령머리, 비밀지우기, 요약하기, 지적문장, 프로젝트폴더이름,
};
