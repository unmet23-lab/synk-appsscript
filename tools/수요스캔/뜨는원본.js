#!/usr/bin/env node
'use strict';
/* 뜨는 원본 — 최근 N일(기본 14) 안에 올라와 지금 반응이 뜨거운 쇼츠를 조회순으로 모아, 채널 평소(최근 쇼츠 조회 중앙값) 대비
 * 배수를 붙인다. 오마주 원본 고르기(docs/마케팅/기획장부/제작절차.md 「오마주」 1 · 「근거 · 틀 · 화면」)의 재료다.
 *
 * 10-29 유호님 「반응이 핫한것들을 제대로 크롤링해줘야해」. 시드 채널 증분 스캔(스캔.js)은 지난 회차 뒤 새로 튄 편만 그날 요약에 싣고
 * (10-28 yuhobuilds 새 튄 편 3편 — 하나는 GPU 꿀팁, 하나는 웹툰 예고), yt-dlp 검색은 관련순 첫 쪽이라 쇼츠가 회차마다 열 편 남짓이었다.
 * 그래서 이 도구는 ① YouTube Data API search.list를 조회순(order=viewCount) · 최근 N일 · 4분 이하로 갈래(AI 활용 · 1인 창업 ·
 * 업무 자동화 · LAB 영어 · LAB 몽골)마다 그 갈래의 지역 · 언어로 불러 시드 밖에서 뜬 편을 찾고(11-02 아르곤 딥리서치 시험에서 시드 밖
 * LAB 영어 원본 둘을 이 도구가 못 봤다 — 그때까지 검색이 한국 · 한국어 고정이었다), ② 스캔 누적(tools/수요스캔/누적)의 튄 편 가운데 N일 안 편을 합친 뒤,
 * ③ 채널마다 최근 쇼츠 30편 조회 중앙값(그 편은 빼고)으로 배수를 잰다. 기준은 스캔과 같다 — 튄 편 ×3 · 최소 조회,
 * 「형식만」 원본 가능 ×5 · 10만(제작 절차 「오마주」 1).
 *
 *   node tools/수요스캔/뜨는원본.js [--일수 14] [--검색 12] [--최소 5000] [--날짜 YYYY-MM-DD] [--출력 <폴더>] [--갈래 "LAB 영어,LAB 몽골"] [--지문상위 3]
 *   node tools/수요스캔/뜨는원본.js --어 "AI 목소리 어색,TTS 자연스럽게" [--이름 실화] [--갈래 "LAB 영어"]   이 검색어만(설정 갈래 대신) — 실화 한 줄의
 *     「남도 겪나」 근거와 형식 원본을 찾을 때(--갈래를 주면 그 갈래의 지역 · 언어 · 최소 조회로). 결과는 뜨는원본_<이름>.md(같은 날 기본 판을 덮지 않게)
 *
 * 읽기만 한다(LAB YouTube 자격 — 값은 찍지 않는다). 검색 한 번 100단위, 영상 · 채널 묶음은 1단위 — 회차당 1,900단위 안팎.
 * 설정 「갈래」마다 몫(회차당 검색 수) · 지역 · 언어 · 최소 조회를 두고, 회차 전체는 「회차당」까지, 하루(태평양 날짜 — 한도가 풀리는 때)는
 * 이 도구 몫 「하루몫」까지만 쓴다 — 검색뿐 아니라 검색 뒤 영상 · 채널 · 쇼츠 목록 부르기도 몫에 닿으면 그친다(설정 「예산까닭」). 쓴 단위는
 * <공용 작업본>/.tmp/수요스캔/뜨는원본_단위.json, 같은 장부를 쓰는 회차는 OS 잠금(<장부>.lock.sqlite)으로 하나씩 돈다.
 * 결과: <공용 작업본>/.tmp/수요스캔/<날짜>/뜨는원본.md · 뜨는원본.json(git 밖 — 남의 제목이 들어 있다).
 * --지문상위 N(기본 0 — 30분 예약은 그대로)이면 튄 편 상위 N편만 잠깐 받아(D:\tmp\synk-viral-fp-*, 끝나면 바로 지움) tools/미디어지문.js로
 *   소리를 재 「소리」 칸(BGM 의존 의심 · 첫 3초 효과음 · 분당 효과음 · 컷 간격)을 붙인다. 못 재도 후보 목록은 그대로 남는다.
 * 틱톡 · 릴스는 이 도구가 못 찾는다(틱톡 검색 · 릴스 검색은 로그인 벽) — 스캔.js의 틱톡 프로필 · 릴스.js 결과를 함께 본다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 수집 = require('./수요수집.js');
const 수요판정 = require('./수요판정.js');
const { median, multiple } = require('../lib/평소배수.js');
const { 공용작업본 } = require('../lib/공용작업본.js');
const { OS잠금 } = require('../lib/OS잠금.js');

const 여기 = __dirname;
// 광고 의심: 좋아요가 조회의 0.3%보다 적은 편(10-29 첫 회차 — KT 320만 회 · 좋아요 55, 현대차 13만 · 105처럼 광고비로 키운 기업 영상이 ×100~2000으로 맨 위에 섰다)
// 평소채널상한 · 누적편상한(12-07 교차 검수 GA7) — 검색 뒤 단위(videos · channels · playlistItems)에 끝을 둬 한 회차 최악 단위를 설정에서 셀 수 있게 한다
const 기본 = { 일수: 14, 최소: 5000, 튄배수: 3, 형식만배수: 5, 형식만조회: 100000, 최대길이: 181, 기준편수: 30, 광고좋아요율: 0.003, 지역: 'KR', 언어: 'ko', 하루몫: 3800, 검색뒤여유: 300, 평소채널상한: 130, 누적편상한: 250 };
const 검색단위 = 100;
const 묶음 = 50; // search.list 한 번에 50편, videos · channels.list 한 번(1단위)에 50개
// 채널 핸들 제외로 빠진 자리를 다음 채널로 메우는 channels.list 보충 — 회차에 많아야 이만큼, 한 번에 50곳(1단위)까지(교차 검수 CB1 · GB15)
const 채널보충회수 = 2;

/**
 * 한 회차 최악 단위(12-07 교차 검수 GA7) — 검색 「회차당」번(100씩) + 검색 뒤:
 *   videos.list(검색마다 50편 + 누적 편 「누적편상한」, 50편에 1) + channels.list(평소 잴 채널 「평소채널상한」, 50곳에 1)
 *   + 핸들 제외 뒤 보충 channels.list(채널보충회수번, 50곳씩 1) + 채널마다 playlistItems.list 1 · 그 쇼츠 30편 videos.list 1.
 * 설정 「검색뒤여유」는 이 「뒤」보다 작으면 안 되고, 하루 두 회차 「합」×2가 「하루몫」 안이어야 두 회차 모두 검색을 끝까지 돈다.
 */
function 회차최악(설정 = {}, 검색수 = 설정.회차당 ?? 0) {
  const 채널 = 설정.평소채널상한 ?? 기본.평소채널상한;
  const 누적편수 = 설정.누적편상한 ?? 기본.누적편상한;
  const 영상 = Math.ceil((검색수 * 묶음 + 누적편수) / 묶음);
  const 뒤 = 영상 + Math.ceil(채널 / 묶음) + 채널보충회수 + 채널 * 2;
  // 검색호출수(search.list 부른 번) · 일반조회단위(나머지 1단위 부르기)는 가중 예산(합 — 검색 한 번 100)과 따로 보인다(12-07 v2 확인 검수 GC12)
  return { 검색: 검색수 * 검색단위, 영상, 채널목록: Math.ceil(채널 / 묶음), 채널보충: 채널보충회수, 쇼츠: 채널 * 2, 뒤, 합: 검색수 * 검색단위 + 뒤, 검색호출수: 검색수, 일반조회단위: 뒤 };
}

/** 서울 반나절 회차 번호 — 하루 두 회차(오전 · 오후)가 서로 다른 번호를 갖는다. 검색어 돌림(GA8)의 시작 자리 */
const 회차번호 = (ms = Date.now()) => Math.floor((ms + 9 * 3600e3) / (12 * 3600e3));

function 인자(argv) {
  const o = { 일수: 기본.일수, 검색: null, 최소: null, 날짜: null, 출력: null, 어: null, 이름: null, 갈래: null, 지문상위: 0, 도움: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const 수 = () => { const v = Number(argv[++i]); if (!Number.isFinite(v) || v < 0) throw new Error(`${a} 뒤에 0 이상의 수`); return v; };
    if (a === '--일수') o.일수 = 수();
    else if (a === '--검색') o.검색 = 수();
    else if (a === '--최소') o.최소 = 수();
    else if (a === '--날짜') o.날짜 = argv[++i];
    else if (a === '--지문상위') o.지문상위 = Math.floor(수());
    else if (a === '--출력') o.출력 = argv[++i];
    else if (a === '--어') o.어 = String(argv[++i] || '').split(',').map(q => q.trim()).filter(Boolean);
    else if (a === '--갈래') o.갈래 = String(argv[++i] || '').split(',').map(q => q.trim()).filter(Boolean);
    else if (a === '--이름') o.이름 = String(argv[++i] || '').replace(/[^\w가-힣-]/g, '');
    else if (a === '--도움' || a === '-h') o.도움 = true;
    else throw new Error(`모르는 선택 ${a}`);
  }
  return o;
}

const 서울날짜 = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);

/** 설정의 꼴 오류 — 갈래마다 「제외채널」 · 「제외어」(수요판정.제외검사)를 보고 오류를 모두 모은다(교차 검수 CB3 — 예전에는 버렸다) */
function 설정오류(설정 = {}) {
  const 오류 = [];
  for (const [이름, 값] of Object.entries(설정.갈래 || {})) {
    if (Array.isArray(값)) continue;
    if (!값 || typeof 값 !== 'object') { 오류.push(`갈래 「${이름}」가 객체나 검색어 목록이 아니다`); continue; }
    수요판정.제외검사(값, `갈래 「${이름}」 `, 오류);
  }
  return 오류;
}

/** 갈래 한 칸 → {어, 몫, 지역, 언어, 최소, 누적}. 옛 모양(검색어 배열)은 몫 없이 전부 · 설정 기본 지역 · 언어. 지역 null은 지역 제한 없이.
 *  「제외채널」 · 「제외어」 꼴이 틀리면 던진다(틀린 제외를 조용히 버리면 노이즈가 그대로 들어온다) */
function 갈래칸(값, 설정 = {}, 이름 = '') {
  const 칸 = Array.isArray(값) ? { 어: 값 } : (값 || {});
  const 제외오류 = [];
  const 제외 = 수요판정.제외검사(칸, 이름 ? `갈래 「${이름}」 ` : '', 제외오류);
  if (제외오류.length) throw new Error(`뜨는원본 설정 오류 — ${제외오류.join(' · ')}`);
  const 고름 = (k, 기) => (Object.prototype.hasOwnProperty.call(칸, k) ? 칸[k] : 기);
  return {
    어: 칸.어 || [], 몫: 칸.몫 ?? null,
    지역: 고름('지역', 설정.기본지역 !== undefined ? 설정.기본지역 : 기본.지역) || null,
    언어: 고름('언어', 설정.기본언어 !== undefined ? 설정.기본언어 : 기본.언어) || null,
    최소: 칸.최소 ?? null, 누적: 칸.누적 || [],
    // 「돌림」(12-07 교차 검수 GA8) — 몫보다 검색어가 많은 갈래는 회차마다 몫만큼 시작 자리를 옮겨, 몫 밖 검색어도 돌아가며 찾는다
    돌림: 칸.돌림 === true,
    // 어린이 만화 · 동요 노이즈 차단(12-07) — 「제외채널」 · 「제외어」가 있는 갈래만(없으면 null — 예전과 같다)
    제외,
  };
}

/** 설정 「갈래」의 검색어를 갈래마다 몫까지 잘라 번갈아 한 줄로 — 앞에서 수만큼(갈래 하나가 회차를 다 쓰지 않게, 회차가 모자라면 갈래마다 고르게 빠진다).
 * 「돌림」 갈래는 회차(서울 반나절 번호)마다 시작 자리를 몫만큼 옮겨 고리처럼 자른다 — 회차 0이면 앞에서부터(돌림이 없는 갈래는 늘 앞에서부터) */
function 검색차례(갈래, 수, 설정 = {}, 회차 = 0) {
  const 줄 = Object.entries(갈래 || {}).map(([이름, 값]) => {
    const { 어, 몫, 지역, 언어, 최소, 제외, 돌림 } = 갈래칸(값, 설정, 이름);
    let 고른 = 몫 == null ? 어 : 어.slice(0, 몫);
    if (돌림 && 몫 != null && 몫 > 0 && 어.length > 몫) {
      const 시작 = ((회차 * 몫) % 어.length + 어.length) % 어.length;
      고른 = Array.from({ length: 몫 }, (_, i) => 어[(시작 + i) % 어.length]);
    }
    return 고른.map(q => ({ 갈래: 이름, q, 지역, 언어, 최소, ...(제외 ? { 제외 } : {}) }));
  });
  const 섞음 = [];
  for (let i = 0; 줄.some(l => i < l.length); i += 1) for (const l of 줄) if (i < l.length) 섞음.push(l[i]);
  return 수 == null ? 섞음 : 섞음.slice(0, 수);
}

/** search.list 인자 — 지역이 없으면 regionCode를 빼고(지역 제한 없이), 언어가 없으면 relevanceLanguage를 뺀다 */
function 검색값({ q, 지역, 언어 }, publishedAfter) {
  const 값 = { part: 'snippet', type: 'video', videoDuration: 'short', order: 'viewCount', publishedAfter, maxResults: '50', q };
  if (지역) 값.regionCode = 지역;
  if (언어) 값.relevanceLanguage = 언어;
  return 값;
}

/** 태평양 날짜 — YouTube Data API 하루 한도가 풀리는 날 기준 */
const 태평양날짜 = (ms = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);

/** 파일을 임시 파일에 다 쓴 뒤 rename으로 바꿔 끼운다 — 쓰다 끊겨도 반쯤 쓴 파일이 남지 않는다 */
function 원자쓰기(파일, 글) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    fs.writeFileSync(임시, 글);
    fs.renameSync(임시, 파일);
  } catch (e) {
    try { fs.rmSync(임시, { force: true }); } catch { /* 무시 */ }
    throw e;
  }
}

/** 이 도구의 하루 단위 장부 — {태평양날짜: 쓴 단위}, 14일 넘은 날은 버린다.
 *  파일이 없을 때(ENOENT)만 빈 장부다. 읽기 · JSON 실패면 원본을 <장부>.corrupt-<때>로 떠 두고 던진다 —
 *  깨진 장부를 0으로 읽어 오늘 쓴 단위를 지우고 하루몫을 넘기지 않게(12-07 v2 확인 검수 GC11) */
function 장부읽기(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') return {};
    throw 장부망가짐(파일, e);
  }
  let 값;
  try { 값 = JSON.parse(글); } catch (e) { throw 장부망가짐(파일, e); }
  if (!값 || typeof 값 !== 'object' || Array.isArray(값)) throw 장부망가짐(파일, new Error('객체가 아님'));
  // 칸마다 본다 — 열쇠는 YYYY-MM-DD, 값은 0 이상 안전 정수. "오류" 같은 값을 0으로 읽어 하루몫을 넘기지 않게(12-07 검수 GD11)
  for (const [d, n] of Object.entries(값)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d)) throw 장부망가짐(파일, new Error(`날짜 칸 꼴이 틀림(${JSON.stringify(d)})`));
    if (!Number.isSafeInteger(n) || n < 0) throw 장부망가짐(파일, new Error(`${d} 단위가 0 이상 정수가 아님(${JSON.stringify(n)})`));
  }
  return 값;
}
function 장부망가짐(파일, 까닭) {
  const 떠둔곳 = `${파일}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  let 떴음 = false;
  try { fs.copyFileSync(파일, 떠둔곳, fs.constants.COPYFILE_EXCL); 떴음 = true; } catch { /* 읽지도 못하는 파일 — 원본은 그 자리에 둔다 */ }
  return new Error(`단위 장부(${path.basename(파일)})를 못 읽음 — ${까닭?.message || 까닭}${떴음 ? ` · 원본을 ${path.basename(떠둔곳)}로 떠 둠` : ''} · 0으로 덮지 않고 멈춘다(장부를 고친 뒤 다시)`);
}

/** 단위 장부 잠금(12-07 교차 검수 GB5) — 같은 장부를 쓰는 회차는 하나씩(장부를 읽고 → 부르고 → 적을 때까지 쥔다). 두 회차가 같은 「앞 회차 단위」를
 *  읽고 함께 몫을 써 하루몫을 넘기지 않게. 잠금은 <장부>.lock.sqlite(OS 커널 잠금 — 프로세스가 죽으면 풀린다).
 *  기다리는 동안 이벤트 루프를 막지 않게 0ms로 묻고 간격ms마다 다시 묻는다 → 손잡이(풀기 · 지키기) */
async function 장부잠그기(장부파일, { 기다림ms = 30 * 60e3, 간격ms = 1000 } = {}) {
  return 잠금기다리기(`${장부파일}.lock.sqlite`, { 기다림ms, 간격ms,
    바쁨글: () => `다른 뜨는원본 회차가 단위 장부(${path.basename(장부파일)})를 쥐고 있다 — ${Math.round(기다림ms / 1000)}초를 기다려도 안 풀려 멈춘다(하루 몫을 겹쳐 쓰지 않게)` });
}
/** OS 잠금을 0ms로 묻고 간격ms마다 다시 — 기다림ms가 지나면 바쁨글로 던진다 */
async function 잠금기다리기(파일, { 기다림ms = 30 * 60e3, 간격ms = 1000, 바쁨글 }) {
  const 끝 = Date.now() + 기다림ms;
  for (;;) {
    const 손 = OS잠금(파일, { 기다림ms: 0 });
    if (!손.busy) return 손;
    if (Date.now() >= 끝) throw new Error(바쁨글());
    await new Promise(r => setTimeout(r, 간격ms));
  }
}
/** 결과 저장(12-07 v2 확인 검수 GC9) — <출력>.lock.sqlite를 잠깐 쥐고, 이미 있는 결과의 실행시작시각이 이번 회차보다 뒤면 덮지 않는다(새 회차가 이긴다).
 *  덮을 때는 JSON · MD를 임시 파일 → rename으로. → {썼음, 앞선?} */
async function 결과쓰기(출력, 파일, { json, md, 실행시작시각, 기다림ms = 60e3, 간격ms = 200 }) {
  const 바탕 = path.join(출력, 파일);
  const 손 = await 잠금기다리기(`${바탕}.lock.sqlite`, { 기다림ms, 간격ms, 바쁨글: () => `다른 뜨는원본 회차가 결과(${파일})를 쓰고 있다 — ${Math.round(기다림ms / 1000)}초를 기다려도 안 풀려 멈춘다` });
  try {
    let 있는 = null;
    try { 있는 = JSON.parse(fs.readFileSync(`${바탕}.json`, 'utf8')); } catch { /* 없거나 깨짐 — 덮는다 */ }
    const 있는때 = Date.parse(있는?.실행시작시각 || '');
    if (Number.isFinite(있는때) && 있는때 > Date.parse(실행시작시각)) return { 썼음: false, 앞선: 있는.실행시작시각 };
    손.지키기();
    원자쓰기(`${바탕}.json`, json);
    원자쓰기(`${바탕}.md`, md);
    return { 썼음: true };
  } finally {
    손.풀기();
  }
}
function 장부쓰기(파일, 오늘, 더할) {
  const 장부 = 장부읽기(파일);
  장부[오늘] = (장부[오늘] || 0) + 더할;
  const 끝 = 태평양날짜(Date.parse(`${오늘}T12:00:00Z`) - 14 * 86400e3);
  for (const d of Object.keys(장부)) if (d < 끝) delete 장부[d];
  원자쓰기(파일, JSON.stringify(장부, null, 2));
  return 장부;
}

/** 한 편 판정 — 튄(×3 · 최소 조회) · 형식만(×5 · 10만) · 광고 의심(좋아요율 0.3% 밑 — 튄 편에서 뺀다) */
function 판정하기(편, { 최소 = 기본.최소 } = {}) {
  const 광고 = 편.조회 > 0 && 편.좋아요 != null && 편.좋아요 / 편.조회 < 기본.광고좋아요율;
  const 튄 = !광고 && 편.배수 != null && 편.배수 >= 기본.튄배수 && 편.조회 >= 최소;
  return { 튄, 광고, 형식만: 튄 && 편.배수 >= 기본.형식만배수 && 편.조회 >= 기본.형식만조회 };
}

/** 누적(수요_<브랜드>.json)의 튄 편 가운데 「날짜」가 시작날 이후인 유튜브 편 → [{id, 출처, 날짜, 브랜드, 갈래?}].
 *  스캔이 장부에 남긴 시드 「갈래」(오팔린실사 등)가 있으면 출처 · 갈래로 넘긴다 — 표에서 갈래 편을 가른다(12-07 v2 확인 검수 GC21 · CC8) */
function 누적편(누적들, 시작날) {
  const 나옴 = [];
  for (const [브랜드, 누적] of Object.entries(누적들)) {
    for (const [id, 편] of Object.entries(누적?.튄편 || {})) {
      if (편?.곳 !== '유튜브' || !/^[\w-]{11}$/.test(id) || String(편.날짜 || '') < 시작날) continue;
      const 갈래 = typeof 편.갈래 === 'string' && 편.갈래.trim() ? 편.갈래.trim() : null;
      나옴.push({ id, 출처: `스캔 누적 ${브랜드}${갈래 ? ` · ${갈래}` : ''}`, 날짜: String(편.날짜), 브랜드, ...(갈래 ? { 갈래 } : {}) });
    }
  }
  return 나옴;
}

const 천 = n => (n == null ? '?' : n >= 10000 ? `${Math.round(n / 1000) / 10}만` : n >= 1000 ? `${Math.round(n / 100) / 10}천` : String(n));
const 칸글 = s => String(s || '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

/** 소리 칸 한 줄 — 지문을 못 재면 까닭만 */
function 소리글(소리) {
  if (!소리) return '';
  if (소리.못잼) return `못 잼(${칸글(소리.못잼).slice(0, 40)})`;
  const 조각 = [];
  if (소리.BGM의존의심) 조각.push('BGM 의존 의심');
  if (소리.첫3초소리사건있음 != null) 조각.push(`첫 3초 효과음 ${소리.첫3초소리사건있음 ? '있음' : '없음'}`);
  if (소리.분당밀도 != null) 조각.push(`분당 ${소리.분당밀도}개`);
  if (소리.컷간격중앙초 != null) 조각.push(`컷 ${소리.컷간격중앙초}초`);
  // earshot이 못 들었으면 표에서 숨기지 않고 밝힌다 — 컷 간격만 보이면 효과음이 없는 편으로 읽힌다(12-07 교차 검수 P2)
  if (소리.효과음못들음 && !조각.includes('효과음 못 들음')) 조각.push('효과음 못 들음');
  return 조각.join(' · ') || '효과음 못 들음';
}

function 표(편들) {
  // 소리를 잰 편이 하나라도 있을 때만 「소리」 칸을 붙인다 — --지문상위 0(기본)이면 표가 예전과 같다
  const 소리칸 = 편들.some(p => p.소리);
  const 머리 = `| 갈래 · 출처 | 영상 | 날짜 | 조회 | 배수 | 좋아요 · 댓글 | 길이 | 채널(구독) | 제목 |${소리칸 ? ' 소리 |' : ''}\n|---|---|---|---|---|---|---|---|---|${소리칸 ? '---|' : ''}`;
  const 줄 = 편들.map(p => `| ${칸글(p.출처)}${p.형식만 ? ' · **형식만 가능**' : ''} | [${p.id}](https://www.youtube.com/shorts/${p.id}) | ${p.날짜} | ${천(p.조회)} | ×${p.배수} | ${천(p.좋아요)}(${p.조회 ? Math.round((p.좋아요 || 0) / p.조회 * 1000) / 10 : '?'}%) · ${천(p.댓글수)} | ${p.길이}초 | ${칸글(p.채널이름)}(${천(p.구독)}) | ${칸글(p.제목).slice(0, 70)} |${소리칸 ? ` ${소리글(p.소리)} |` : ''}`);
  return [머리, ...줄].join('\n');
}

/** 받기 임시 뿌리 — D:\tmp(없으면 만든다), D 드라이브가 없으면 OS 임시 폴더 */
function 임시뿌리() {
  if (process.platform === 'win32' && fs.existsSync('D:\\')) { try { fs.mkdirSync('D:\\tmp', { recursive: true }); return 'D:\\tmp'; } catch { /* 아래 */ } }
  return os.tmpdir();
}

/** yt-dlp로 쇼츠 한 편을 폴더에 받는다 → mp4 경로(못 받으면 throw) */
function 쇼츠받기(id, 폴더) {
  const ytdlp = process.env.SYNK_YTDLP || 'yt-dlp';
  const r = spawnSync(ytdlp, ['--ignore-config', '--no-playlist', '--no-progress', '-f', 'b[ext=mp4][height<=1280]/bv*[height<=1280]+ba/b', '--merge-output-format', 'mp4',
    '-o', path.join(폴더, '원본.%(ext)s'), `https://www.youtube.com/shorts/${id}`], { encoding: 'utf8', windowsHide: true, timeout: 5 * 60_000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, maxBuffer: 64 * 1024 * 1024 });
  const 파일 = fs.readdirSync(폴더).map(f => path.join(폴더, f)).find(f => /\.mp4$/i.test(f));
  if (r.status !== 0 || !파일) throw new Error(`못 받음: ${String(r.stderr || r.error?.message || '').trim().split('\n').slice(-1).join(' ').slice(0, 120)}`);
  return 파일;
}

const 고아나이ms = 2 * 3600e3;
// 이 도구가 만든 임시 폴더라는 표 — 이름만 같은 남의 폴더(예: D:\tmp\synk-viral-fp-backup-2026)는 지우지 않는다(12-07 2차 교차 검수 P1)
const 주인표 = '.synk-viral-fp-owner';
const 주인도구 = 'tools/수요스캔/뜨는원본.js';
/** 앞 회차가 강제로 끊겨 남긴 synk-viral-fp-* 폴더 가운데 2시간 지난 것만 지운다(이름 · 폴더 · 나이 · 주인표 넷 다 맞을 때만) */
function 고아치우기(뿌리, 지금 = Date.now()) {
  let 지운 = 0;
  let 목록 = [];
  try { 목록 = fs.readdirSync(뿌리, { withFileTypes: true }); } catch { return 0; }
  for (const d of 목록) {
    if (!d.isDirectory() || !/^synk-viral-fp-[A-Za-z0-9_-]+$/.test(d.name)) continue;
    const p = path.join(뿌리, d.name);
    try {
      const st = fs.lstatSync(p);
      if (!st.isDirectory() || 지금 - st.mtimeMs < 고아나이ms) continue;
      // 주인표가 없으면 lstat이 던져 아래 catch로 건너뛴다 — 이 도구가 만든 폴더만 지운다
      if (!fs.lstatSync(path.join(p, 주인표)).isFile()) continue;
      // 표 안의 도구 이름과 만든 자리가 지금 폴더와 같아야 한다 — 표째 다른 이름으로 복사한 백업은 자리가 달라 지우지 않는다(12-07 3차 교차 검수 P1)
      const marker = JSON.parse(fs.readFileSync(path.join(p, 주인표), 'utf8'));
      if (!marker || marker.tool !== 주인도구 || typeof marker.dir !== 'string' || path.resolve(marker.dir) !== path.resolve(p)) continue;
      fs.rmSync(p, { recursive: true, force: true });
      지운 += 1;
    } catch { /* 다른 회차가 쓰는 중이거나 이미 지움 */ }
  }
  return 지운;
}

/** 한 편의 소리 요약 — 받고, 재고, 받은 영상은 바로 지운다(Ctrl+C · 종료 신호로 끊겨도) */
async function 소리재기(id, 주입 = {}) {
  const 뿌리 = 주입.임시뿌리 || 임시뿌리();
  고아치우기(뿌리, (주입.지금 || Date.now)());
  const 폴더 = fs.mkdtempSync(path.join(뿌리, 'synk-viral-fp-'));
  fs.writeFileSync(path.join(폴더, 주인표), JSON.stringify({ tool: 주인도구, dir: path.resolve(폴더), pid: process.pid }) + '\n');
  // 끊김 정리 — 신호 손잡이를 다는 순간 기본 종료가 꺼지므로 지운 뒤 직접 끝낸다(SIGINT 130 · SIGTERM 143)
  const 신호곳 = 주입.신호곳 || process;
  const 끝내기 = 주입.끝내기 || (code => process.exit(code));
  const 신호들 = ['SIGINT', 'SIGTERM'];
  const 풀기 = () => { for (const s of 신호들) 신호곳.removeListener(s, 끊김); };
  function 끊김(sig) {
    풀기();
    try { fs.rmSync(폴더, { recursive: true, force: true }); } catch { /* 지우기 실패는 다음 회차 고아치우기가 맡는다 */ }
    끝내기(sig === 'SIGTERM' ? 143 : 130);
  }
  for (const s of 신호들) 신호곳.on(s, 끊김);
  try {
    const 파일 = await (주입.받기 || 쇼츠받기)(id, 폴더);
    const fp = await (주입.지문뽑기 || require('../미디어지문.js').지문뽑기)(파일, {});
    const 효 = fp?.효과음 || {};
    return { BGM의존의심: 효.BGM의존의심 ?? null, 첫3초소리사건있음: 효.첫3초소리사건있음 ?? null, 분당밀도: 효.분당밀도 ?? null, 컷간격중앙초: fp?.시각?.컷간격중앙초 ?? null,
      ...(효.분석가능 === false ? { 효과음못들음: 효.까닭 || true } : {}) };
  } finally {
    // 받기 · 재기는 동기 실행이라 그동안 온 신호는 아직 대기 중이다 — 한 바퀴 양보해 손잡이가 달린 채로 받게 한 뒤 푼다
    await new Promise(r => setImmediate(r));
    풀기();
    fs.rmSync(폴더, { recursive: true, force: true }); // 남의 영상은 재고 나면 남기지 않는다
  }
}

/** 갈래마다의 채널 줄(조회 큰 순) → 한 줄. 갈래를 돌아가며 한 곳씩, 이미 나온 채널은 건너뛴다(CB1 · GB15) */
function 돌림차례(줄들) {
  const 나옴 = [];
  const 본 = new Set();
  const 자리 = 줄들.map(() => 0);
  for (let 더 = true; 더;) {
    더 = false;
    for (const [i, 줄] of 줄들.entries()) {
      while (자리[i] < 줄.length && 본.has(줄[자리[i]])) 자리[i] += 1;
      if (자리[i] >= 줄.length) continue;
      const c = 줄[자리[i]];
      자리[i] += 1;
      본.add(c);
      나옴.push(c);
      더 = true;
    }
  }
  return 나옴;
}

async function 돌리기(o, 주입 = {}) {
  const 지금 = 주입.지금 || Date.now;
  // 이 회차가 시작한 때 — 같은 출력에 두 회차가 쓰면 늦게 시작한 회차의 결과를 남긴다(12-07 v2 확인 검수 GC9)
  const 실행시작시각 = new Date(지금()).toISOString();
  const 날짜 = o.날짜 || 서울날짜(지금());
  const 시작날 = 서울날짜(Date.parse(`${날짜}T00:00:00+09:00`) - o.일수 * 86400e3);
  const 스캔폴더 = path.join(공용작업본(path.resolve(여기, '..', '..')), '.tmp', '수요스캔');
  const 출력 = o.출력 || path.join(스캔폴더, 날짜);
  fs.mkdirSync(출력, { recursive: true });
  const 기록줄 = [];
  const 바탕api = 주입.api || new 수집.API부르개({ 기록: 줄 => 기록줄.push(줄) });
  const 설정 = 주입.설정 || JSON.parse(fs.readFileSync(path.join(여기, '설정', '뜨는원본.json'), 'utf8'));
  const 설정틀림 = 설정오류(설정);
  if (설정틀림.length) throw new Error(`뜨는원본 설정 오류 — ${설정틀림.join(' · ')}`);
  const 모든갈래 = 설정.갈래 || {};
  for (const g of o.갈래 || []) if (!모든갈래[g]) throw new Error(`설정에 없는 갈래 「${g}」 — ${Object.keys(모든갈래).join(' · ')}`);
  const 고른갈래 = o.갈래 ? Object.fromEntries(o.갈래.map(g => [g, 모든갈래[g]])) : 모든갈래;
  let 차례;
  if (o.어) {
    const 칸 = 갈래칸(o.갈래 ? 고른갈래[o.갈래[0]] : [], 설정);
    차례 = o.어.map(q => ({ 갈래: o.이름 || (o.갈래 ? o.갈래[0] : '직접'), q, 지역: 칸.지역, 언어: 칸.언어, 최소: 칸.최소, ...(칸.제외 ? { 제외: 칸.제외 } : {}) }));
  } else 차례 = 검색차례(고른갈래, o.검색 ?? 설정.회차당, 설정, 회차번호(지금()));
  const 못잼 = [];
  // 하루 몫 — 이 도구가 오늘(태평양 날짜) 이미 쓴 단위 + 이번 회차 단위(검색 100 · 나머지 1)에 검색 뒤 숫자 읽기 여유를 더해 넘으면 검색을 그친다
  const 장부파일 = 주입.장부 || path.join(스캔폴더, '뜨는원본_단위.json');
  const 하루몫 = 설정.하루몫 ?? 기본.하루몫;
  // 장부를 읽기 전에 잠근다 — 장부에 이번 단위를 적을 때까지 쥐고, 소리 재기(API 안 씀) 전에 푼다(GB5)
  const 잠금 = await 장부잠그기(장부파일, { 기다림ms: 주입.잠금기다림ms, 간격ms: 주입.잠금간격ms });
  // 단위를 적었는가 · 지금까지 쓴 단위 — API를 부르다 던져도 바깥 finally가 이미 쓴 단위를 장부에 남긴다(12-07 v2 확인 검수 GC14)
  let 단위적음 = false;
  let 쓴단위 = () => 0; // 지금 태평양 날짜 칸에 아직 안 적은 단위
  let 오늘 = null;
  // 부르기마다 태평양 날짜를 본다(12-07 검수 GD9) · search.list 실제 요청마다 가중 단위를 세고 다시 부르기 직전 몫을 본다(GD8).
  // 주입된 부르개를 고치지 않게 Proxy로 감싼다 — API부르개 안의 this.부르기 · this.fetch기도 이 손잡이를 거친다
  let 날짜확인 = () => {};
  let 요청확인 = () => {};
  const 감쌀 = new Set(['부르기', '영상들', '채널들', '쇼츠목록']);
  const api = new Proxy(바탕api, {
    get(t, k, 받는) {
      const v = Reflect.get(t, k, 받는);
      if (typeof v !== 'function') return v;
      if (감쌀.has(k)) return async function (...a) { 날짜확인(); return v.apply(this, a); };
      if (k === 'fetch기') return function (...a) { 요청확인(); return v.apply(this, a); };
      return v;
    },
  });
  const 요청을본다 = typeof 바탕api.fetch기 === 'function';
  try {
    // 태평양 날짜는 잠금을 얻은 뒤에 정한다 — 자정 무렵 잠금을 오래 기다린 회차가 어제 날짜 칸에 적지 않게(12-07 v2 확인 검수 GC13)
    오늘 = 태평양날짜(지금());
    let 이미 = 장부읽기(장부파일)[오늘] || 0;
    let 검색번 = 0;
    let 검색다시 = 0; // 한 검색 안의 다시 부르기(401 뒤 등) — 실제 요청마다 검색 가중을 더한다(GD8)
    let 검색호출수 = 0; // search.list를 실제로 부른 번(다시 부르기 포함) — 가중 예산과 따로 보인다(GC12)
    const 이번단위 = () => api.셈.호출 + (검색단위 - 1) * (검색번 + 검색다시);
    let 기록된 = 0; // 자정을 넘겨 앞 날짜 칸에 이미 적은 단위
    const 날단위 = () => 이번단위() - 기록된;
    쓴단위 = 날단위;
    const 앞날 = [];
    // 자정을 넘겼으면 앞 날짜에 쓴 단위를 그 칸에 적어 마감하고, 새 날짜 칸의 앞 회차 단위로 이어 센다(GD9)
    날짜확인 = () => {
      const d = 태평양날짜(지금());
      if (d === 오늘) return;
      const u = 날단위();
      잠금.지키기();
      장부쓰기(장부파일, 오늘, u);
      앞날.push({ 태평양날짜: 오늘, 단위: u, 하루누적: 이미 + u });
      기록된 += u;
      오늘 = d;
      이미 = 장부읽기(장부파일)[d] || 0;
    };
    const 검색뒤여유 = 설정.검색뒤여유 ?? 기본.검색뒤여유;
    let 검색중 = false;
    let 이번시도 = 0;
    let 다시막힘 = false;
    요청확인 = () => {
      if (!검색중) return;
      이번시도 += 1;
      if (이번시도 < 2) return;
      날짜확인();
      // 이 요청의 1단위는 셈.호출에 이미 들었다 — 검색 가중 나머지와 검색 뒤 여유까지 남을 때만 다시 부른다
      if (이미 + 날단위() + (검색단위 - 1) + 검색뒤여유 > 하루몫) {
        바탕api.셈.호출 -= 1;
        다시막힘 = true;
        throw Object.assign(new Error(`하루 몫 ${하루몫}단위 — search.list 다시 부르기를 그침`), { name: '하루몫' });
      }
      검색다시 += 1;
    };
    // 하루 몫에서 남은 단위(GB4) — 검색 뒤 부르기(영상 숫자 · 채널 · 쇼츠 목록)도 이 안에서만. 몫을 다 쓴 날은 하나도 더 부르지 않는다
    const 남은단위 = () => { 날짜확인(); return Math.max(0, 하루몫 - 이미 - 날단위()); };

    // ① 조회순 검색 — 갈래마다 그 지역 · 언어로
    // 후보: id → {출처들: [{출처, 최소, 제외}]}. 같은 편이 여러 갈래 · 누적에서 나오면 규칙을 모두 모은다 — 한 갈래의 제외어 · 최소 조회가
    // 다른 갈래의 정당한 편을 막지 않게, 규칙 가운데 하나라도 통과하면 싣는다(12-07 교차 검수 GA6)
    const 후보 = new Map();
    const 출처더하기 = (id, 칸) => {
      const 있음 = 후보.get(id);
      if (!있음) 후보.set(id, { 출처들: [칸] });
      else if (!있음.출처들.some(x => x.출처 === 칸.출처)) 있음.출처들.push(칸);
    };
    const 한검색 = [];
    const publishedAfter = new Date(Date.parse(`${시작날}T00:00:00+09:00`)).toISOString();
    for (const 줄 of 차례) {
      const { 갈래, q, 최소 } = 줄;
      날짜확인();
      if (이미 + 날단위() + 검색단위 + 검색뒤여유 > 하루몫) {
        못잼.push(`하루 몫 ${하루몫}단위(태평양 ${오늘} · 앞 회차 ${이미} · 이번 ${날단위()}) — 검색 ${차례.length - 한검색.length}번을 건너뜀(「${q}」부터)`);
        break;
      }
      검색번 += 1;
      한검색.push(줄);
      const 앞호출 = api.셈.호출;
      검색중 = true;
      이번시도 = 0;
      다시막힘 = false;
      let r;
      try { r = await api.부르기('search', 검색값(줄, publishedAfter), `검색 ${q}`); } finally { 검색중 = false; }
      const 이번호출 = api.셈.호출 - 앞호출;
      검색호출수 += 이번호출;
      // 요청을 볼 수 없는 부르개면 부른 뒤 센다 — 첫 요청은 검색번에 들었다
      if (!요청을본다) 검색다시 += Math.max(0, 이번호출 - 1);
      if (다시막힘) {
        못잼.push(`하루 몫 ${하루몫}단위(태평양 ${오늘} · 앞 회차 ${이미} · 이번 ${날단위()}) — 검색 「${q}」 다시 부르기를 그침 · 검색 ${차례.length - 한검색.length}번을 건너뜀`);
        break;
      }
      if (r.상태 !== '됨') { 못잼.push(`검색 「${q}」 — ${r.오류}`); if (r.상태 === '멈춤') break; continue; }
      for (const it of r.몸.items || []) {
        const id = it?.id?.videoId;
        if (/^[\w-]{11}$/.test(id || '')) 출처더하기(id, { 출처: `검색 ${갈래} 「${q}」`, 갈래, 최소: o.최소 ?? 최소 ?? 기본.최소, 제외: 줄.제외 || null });
      }
    }
    // ② 스캔 누적의 N일 안 튄 편 — 설정 「누적」(갈래를 고르면 빼고) + 고른 갈래의 누적, 최소 조회는 그 브랜드 판정 그대로
    const 누적들 = {};
    const 누적이름 = o.어 ? [] : [...new Set([...(o.갈래 ? [] : 설정.누적 || []), ...Object.values(고른갈래).flatMap(v => 갈래칸(v, 설정).누적)])];
    const 누적폴더 = 주입.누적폴더 || path.join(여기, '누적');
    for (const b of 누적이름) {
      try { 누적들[b] = JSON.parse(fs.readFileSync(path.join(누적폴더, `수요_${b}.json`), 'utf8')); } catch { 못잼.push(`누적 ${b} — 못 읽음`); }
    }
    const 브랜드최소 = b => { try { return JSON.parse(fs.readFileSync(path.join(여기, '설정', `수요_${b}.json`), 'utf8')).판정?.최소조회 ?? null; } catch { return null; } };
    // 누적 편의 제외 — 그 브랜드를 「누적」에 둔 갈래의 제외(갈래가 여럿이면 합친다)
    const 누적제외 = (b) => {
      const 칸들 = Object.entries(고른갈래).map(([g, v]) => 갈래칸(v, 설정, g)).filter(k => k.누적.includes(b) && k.제외);
      return 칸들.length ? { 채널: [...new Set(칸들.flatMap(k => k.제외.채널))], 어: [...new Set(칸들.flatMap(k => k.제외.어))] } : null;
    };
    // 누적 편은 최근 날짜부터 「누적편상한」까지 — 한 회차 최악 단위(회차최악)를 설정에서 셀 수 있게
    const 누적편상한 = 설정.누적편상한 ?? 기본.누적편상한;
    const 누적편들 = 누적편(누적들, 시작날);
    if (누적편들.length > 누적편상한) 못잼.push(`누적 편 ${누적편들.length}편 — 최근 ${누적편상한}편만(누적편상한)`);
    누적편들.sort((a, b) => b.날짜.localeCompare(a.날짜));
    // 누적 편의 갈래 — 그 브랜드를 「누적」에 둔 첫 갈래(없으면 「누적 <브랜드>」 — 설정 「누적」으로만 읽은 브랜드). 채널 돌림(④)의 열쇠다
    const 누적갈래 = b => Object.entries(고른갈래).find(([g, v]) => 갈래칸(v, 설정, g).누적.includes(b))?.[0] || `누적 ${b}`;
    for (const { id, 출처, 브랜드: b, 갈래 } of 누적편들.slice(0, 누적편상한)) 출처더하기(id, { 출처, 갈래: 갈래 || 누적갈래(b), 최소: o.최소 ?? 브랜드최소(b) ?? 기본.최소, 제외: 누적제외(b) });

    // ③ 숫자 · 길이 · 날짜 — 하루 몫에서 남은 만큼만(50편에 1단위). 몫을 다 쓴 날은 부르지 않는다(GB4)
    let 숫자볼 = [...후보.keys()];
    const 영상몫 = 남은단위() * 묶음;
    if (숫자볼.length > 영상몫) {
      못잼.push(`하루 몫 ${하루몫}단위(태평양 ${오늘} · 앞 회차 ${이미} · 이번 ${날단위()}) — 후보 ${숫자볼.length}편 가운데 ${영상몫}편만 숫자를 읽음`);
      숫자볼 = 숫자볼.slice(0, 영상몫);
    }
    const 상세 = 숫자볼.length ? (await api.영상들(숫자볼)).상세 : new Map();
    // 이 편을 통과시키는 규칙들 — 최소 조회를 넘고, 제외(갈래 「제외채널」 · 「제외어」 — 어린이 만화 · 동요 노이즈)에 안 걸리는 출처만. 제외가 없는 출처는 늘 통과
    const 통과출처 = (편, 출처들) => 출처들.filter(s => 편.조회 >= s.최소 && !(s.제외 && 수요판정.노이즈인가(s.제외, 편)));
    const 노이즈로만빠짐 = (편, 출처들) => 출처들.some(s => 편.조회 >= s.최소 && s.제외 && 수요판정.노이즈인가(s.제외, 편));
    // 통과한 출처를 모두 남긴다 — 같은 편이 검색 · 누적(오팔린실사 등) 여럿에 걸리면 첫 출처로 덮어 갈래를 잃지 않게(12-07 검수 GD7)
    const 출처묶기 = 통과 => ({ 출처: 통과.map(s => s.출처).join(' + '), 출처들: 통과.map(s => s.출처),
      갈래들: [...new Set(통과.map(s => s.갈래).filter(Boolean))], 최소: Math.min(...통과.map(s => s.최소)) });
    let 편들 = [];
    const 규칙 = new Map(); // 편 id → 통과한 출처들(채널 핸들을 안 뒤 다시 본다)
    let 제외수 = 0;
    // 제목 · 채널 이름 제외는 여기서 먼저 — 채널을 자르기(④) 전에 노이즈 편이 평소채널상한 자리를 차지하지 않게(CB1 ①)
    for (const [id, { 출처들 }] of 후보) {
      const d = 상세.get(id);
      if (!d || d.조회 == null || d.길이 == null || d.길이 > 기본.최대길이 || !d.날짜 || d.날짜 < 시작날) continue;
      const 통과 = 통과출처(d, 출처들);
      if (!통과.length) { if (노이즈로만빠짐(d, 출처들)) 제외수 += 1; continue; }
      규칙.set(id, 통과);
      편들.push({ ...d, ...출처묶기(통과) });
    }
    // ④ 채널 평소 — 최근 쇼츠 30편 중앙값(그 편 빼고). 채널은 「평소채널상한」곳까지(한 회차 최악 단위의 끝, GA7).
    //   고르는 차례(CB1 · GB15): 갈래를 모두 한 줄로 조회순 정렬하면 큰 한국 채널이 몽골 · 영어 갈래를 밀어낸다 — 갈래마다 조회 큰 채널부터
    //   한 곳씩 돌아가며 고른다. channels.list로 핸들을 안 뒤 핸들 제외로 빠진 자리는 다음 차례 채널로 메운다(남은 몫 · 채널보충회수 안에서)
    const 평소채널상한 = 설정.평소채널상한 ?? 기본.평소채널상한;
    const 갈래줄 = new Map(); // 갈래 → [채널id…] (그 갈래 편의 조회 큰 순)
    for (const p of [...편들].sort((a, b) => b.조회 - a.조회)) {
      for (const s of 규칙.get(p.id) || []) {
        // 12-09 개편: 누적에 남은 옛 「오팔린실사」와 새 「PULSE실사」를 같은 분산 버킷으로 묶어 실사 채널이 2배로 쏠리지 않게 한다
        const 열쇠 = s.갈래 === '오팔린실사' ? 'PULSE실사' : (s.갈래 || s.출처);
        const 줄 = 갈래줄.get(열쇠) || [];
        if (!줄.includes(p.채널id)) 줄.push(p.채널id);
        갈래줄.set(열쇠, 줄);
      }
    }
    const 채널차례 = 돌림차례([...갈래줄.values()]);
    const 채널칸 = new Map();
    const 고른 = new Set();
    const 핸들뺌 = new Set();
    let 다음 = 0;
    let 부른번 = 0;
    const 채널비용 = k => Math.ceil(k / 묶음) + 2 * k; // channels.list + 채널마다 쇼츠 목록 · 그 숫자
    while (고른.size < 평소채널상한 && 다음 < 채널차례.length && 부른번 <= 채널보충회수) {
      let k = Math.min(평소채널상한 - 고른.size, 채널차례.length - 다음, 부른번 ? 묶음 : Infinity);
      const 여유 = 남은단위() - 2 * 고른.size; // 이미 고른 채널의 쇼츠 몫은 남겨 둔다
      while (k > 0 && 채널비용(k) > 여유) k -= 1;
      if (k <= 0) { 못잼.push(`하루 몫 ${하루몫}단위(태평양 ${오늘} · 앞 회차 ${이미} · 이번 ${날단위()}) — 채널 ${채널차례.length - 다음}곳의 평소를 재지 않음`); break; }
      const 이번 = 채널차례.slice(다음, 다음 + k);
      다음 += k;
      부른번 += 1;
      const 칸들 = await api.채널들(이번);
      for (const 채널id of 이번) {
        const 칸 = 칸들.get(채널id);
        if (칸) 채널칸.set(채널id, 칸);
        // videos.list는 채널 핸들을 주지 않는다 — channels.list의 실제 핸들(@pinkfong 등)을 붙인 뒤 제외를 다시 본다(12-07 교차 검수 GA5)
        let 남은편 = 0;
        for (const p of 편들.filter(x => x.채널id === 채널id)) {
          if (칸?.핸들) p.핸들 = 칸.핸들;
          if (!p.채널이름 && 칸?.채널이름) p.채널이름 = 칸.채널이름;
          const 남은 = 통과출처(p, 규칙.get(p.id) || []);
          if (!남은.length) { p.빠짐 = true; 제외수 += 1; continue; }
          Object.assign(p, 출처묶기(남은));
          남은편 += 1;
        }
        if (남은편) 고른.add(채널id); else 핸들뺌.add(채널id);
      }
    }
    const 못고른 = 채널차례.length - 고른.size - 핸들뺌.size;
    if (못고른 > 0) {
      const 뺀 = 편들.filter(p => !p.빠짐 && !고른.has(p.채널id)).length;
      못잼.push(`채널 ${채널차례.length}곳 — 갈래마다 돌아가며 ${고른.size}곳만 평소를 잼(평소채널상한 ${평소채널상한}${핸들뺌.size ? ` · 핸들 제외 ${핸들뺌.size}곳 뒤 보충` : ''}, ${뺀}편 뺌)`);
    }
    편들 = 편들.filter(p => !p.빠짐 && 고른.has(p.채널id));
    const 평소 = new Map();
    const 잴채널 = [...new Set(편들.map(p => p.채널id))];
    for (const [i, 채널id] of 잴채널.entries()) {
      // 채널마다 쇼츠 목록 1 + 그 숫자 1 — 남은 몫이 모자라면 그친다(GB4)
      if (남은단위() < 2) { 못잼.push(`하루 몫 ${하루몫}단위(태평양 ${오늘} · 앞 회차 ${이미} · 이번 ${날단위()}) — 채널 ${잴채널.length - i}곳의 쇼츠 목록을 안 부름`); break; }
      const 목록 = await api.쇼츠목록(채널id, 기본.기준편수);
      if (목록.상태 !== '됨' || 목록.ids.length < 5) { 못잼.push(`채널 ${채널id} — 쇼츠 목록 ${목록.상태 === '됨' ? `${목록.ids.length}편(5편 안 됨)` : 목록.오류}`); continue; }
      if (남은단위() < 1) { 못잼.push(`하루 몫 ${하루몫}단위 — 채널 ${채널id} 쇼츠 숫자를 안 부름`); break; }
      const 숫자 = (await api.영상들(목록.ids)).상세;
      평소.set(채널id, 목록.ids.map(v => ({ id: v, 조회: 숫자.get(v)?.조회 ?? null })));
    }
    for (const p of 편들) {
      const 줄 = 평소.get(p.채널id);
      const 가운데 = 줄 ? median(줄.filter(x => x.id !== p.id).map(x => x.조회)) : null;
      Object.assign(p, { 구독: 채널칸.get(p.채널id)?.구독 ?? null, 중앙값: 가운데, 배수: multiple(p.조회, 가운데) });
      Object.assign(p, 판정하기(p, { 최소: p.최소 }));
    }
    const 튄 = 편들.filter(p => p.튄).sort((a, b) => (b.형식만 - a.형식만) || b.배수 - a.배수);
    const 큰데안튄 = 편들.filter(p => !p.튄 && !p.광고 && p.조회 >= 기본.형식만조회).sort((a, b) => b.조회 - a.조회).slice(0, 15);
    const 광고 = 편들.filter(p => p.광고 && p.조회 >= 기본.형식만조회).length;
    // API 단위는 소리 재기 전에 장부에 적는다 — 소리 재는 동안 Ctrl+C로 끊겨도 이미 쓴 YouTube Data API 단위가 빠지지 않게(12-07 교차 검수 P1)
    날짜확인();
    const 단위 = 이번단위();
    const 날몫 = 날단위();
    // 장부를 실제로 쓴 뒤에만 적었다고 표한다 — 못 쓰면 던지고, 바깥 finally가 잠금 안에서 안 적은 단위로 다시 적어 본다(12-07 검수 GD10)
    잠금.지키기();
    장부쓰기(장부파일, 오늘, 날몫);
    단위적음 = true;
    잠금.풀기(); // 아래 소리 재기는 API 단위를 쓰지 않는다 — 다음 회차를 기다리게 하지 않는다
    // 가중 예산(단위 — 검색 한 번 100)과 실제 부른 수를 따로 둔다(GC12): search.list 번 · 그 밖 1단위 부르기(videos · channels · playlistItems)
    const 일반조회단위 = Math.max(0, api.셈.호출 - 검색호출수);
    // ⑤ 상위 N편 소리 — 한 편이 실패해도 다음 편 · 전체 스캔은 그대로 간다(yt-dlp 받기라 API 단위를 쓰지 않는다)
    for (const p of 튄.slice(0, o.지문상위 || 0)) {
      try { p.소리 = await (주입.소리재기 || 소리재기)(p.id, 주입); } catch (e) { p.소리 = { 못잼: String(e?.message || e).slice(0, 160) }; 못잼.push(`소리 ${p.id} — ${p.소리.못잼}`); }
    }
    const 갈래글 = [...new Set(한검색.map(c => c.갈래))].map(g => {
      const 줄 = 한검색.filter(c => c.갈래 === g);
      return `${g} ${줄.length}번(${줄[0].지역 || '지역 제한 없이'} · ${줄[0].언어 || '언어 없이'})`;
    }).join(' · ');

    const 글 = [
      `# 뜨는 원본 · ${날짜} (최근 ${o.일수}일 · ${시작날}~)`,
      '',
      `> tools/수요스캔/뜨는원본.js — Data API 조회순 검색 ${한검색.length}번(${갈래글 || '없음'}) + 스캔 누적(${Object.keys(누적들).join(' · ') || '없음'})의 ${o.일수}일 안 튄 편, 쇼츠(3분 이하)만. 배수 = 조회 ÷ 그 채널 최근 쇼츠 30편 조회 중앙값(그 편 빼고). 튄 편 ×${기본.튄배수} · ${o.최소 != null ? 천(o.최소) : `갈래 · 브랜드 최소 조회(없으면 ${천(기본.최소)})`} 이상, **형식만 가능** ×${기본.형식만배수} · ${천(기본.형식만조회)} 이상(제작 절차 「오마주」 1). API ${api.셈.호출}번(search.list ${검색호출수}번 · 일반 조회 ${일반조회단위}단위) · 내부 가중 예산 약 ${단위.toLocaleString('en-US')}단위(검색 한 번 ${검색단위} — 태평양 ${오늘} 이 도구 누적 ${(이미 + 날몫).toLocaleString('en-US')} / 하루 몫 ${하루몫.toLocaleString('en-US')}${앞날.map(x => ` · 자정 넘김 — 태평양 ${x.태평양날짜}에 ${x.단위.toLocaleString('en-US')}단위 마감`).join('')})${api.셈.멈춤 ? ` · 멈춤(${api.셈.까닭})` : ''}.`,
      '',
      `## 튄 편 ${튄.length}편(형식만 가능 ${튄.filter(p => p.형식만).length})`,
      '',
      튄.length ? 표(튄) : '없음',
      '',
      `## 조회는 크지만 그 채널 평소 수준(×${기본.튄배수} 밑) — 원본으로 쓰지 않는다`,
      '',
      큰데안튄.length ? 표(큰데안튄) : '없음',
      '',
      `광고 의심으로 뺀 큰 편(10만 회 이상 · 좋아요율 ${기본.광고좋아요율 * 100}% 밑): ${광고}편`,
      '',
      `## 못 잰 것 ${못잼.length}`,
      '',
      ...(못잼.length ? 못잼.map(s => `- ${s}`) : ['- 없음']),
      '',
    ].join('\n');
    const 파일 = o.이름 ? `뜨는원본_${o.이름}` : '뜨는원본';
    const 셈칸 = { 검색호출수, 일반조회단위 };
    const json = JSON.stringify({ 날짜, 시작날, 일수: o.일수, 실행시작시각, 검색: 한검색, 튄, 큰데안튄, 못잼, ...(제외수 ? { 제외: 제외수 } : {}),
      api: { ...api.셈, ...셈칸, 단위, 태평양날짜: 오늘, 하루누적: 이미 + 날몫, 하루몫, ...(앞날.length ? { 앞날 } : {}) } }, null, 2);
    // 결과는 출력마다 짧은 OS 잠금 안에서 — 늦게 시작한 회차의 결과가 이미 있으면 덮지 않는다(GC9)
    const 저장 = await 결과쓰기(출력, 파일, { json, md: 글, 실행시작시각, 기다림ms: 주입.결과잠금기다림ms, 간격ms: 주입.잠금간격ms });
    if (!저장.썼음) 못잼.push(`결과 ${파일} — 더 늦게 시작한 회차(${저장.앞선})의 결과가 있어 덮지 않음`);
    fs.appendFileSync(path.join(출력, '기록.jsonl'), 기록줄.map(j => JSON.stringify({ 도구: '뜨는원본', ...j })).join('\n') + (기록줄.length ? '\n' : ''));
    return { 출력, 파일, 튄, 못잼, 검색: 한검색, 실행시작시각, 저장: 저장.썼음, ...(제외수 ? { 제외: 제외수 } : {}), api: { ...api.셈, ...셈칸, 단위, 태평양날짜: 오늘, ...(앞날.length ? { 앞날 } : {}) } };
  } finally {
    // API를 부르다 던졌으면 이미 쓴 단위를 여기서 적는다 — 장부를 못 쓰는 오류는 원래 오류를 가리지 않게 삼킨다(GC14)
    if (!단위적음 && 오늘) {
      const 쓴 = 쓴단위();
      if (쓴 > 0) { try { 잠금.지키기(); 장부쓰기(장부파일, 오늘, 쓴); } catch { /* 원래 오류가 먼저 */ } }
    }
    잠금.풀기();
  }
}

if (require.main === module) {
  let o;
  try { o = 인자(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  if (o.도움) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 25).join('\n')); process.exit(0); }
  돌리기(o).then(r => {
    console.log(`뜨는 원본 · 튄 편 ${r.튄.length}(형식만 가능 ${r.튄.filter(p => p.형식만).length}) · 못 잰 것 ${r.못잼.length} · API ${r.api.호출}번(search.list ${r.api.검색호출수}번 · 일반 조회 ${r.api.일반조회단위}단위) · 내부 가중 예산 약 ${r.api.단위}단위${r.api.멈춤 ? ` · 멈춤 ${r.api.까닭}` : ''}`);
    console.log(`  ${path.join(r.출력, `${r.파일}.md`)}`);
    process.exit(r.api.멈춤 && !r.튄.length ? 1 : 0);
  }).catch(e => { console.error(e?.stack || e); process.exit(1); });
}

module.exports = { 인자, 갈래칸, 설정오류, 돌림차례, 장부잠그기, 장부읽기, 결과쓰기, 검색차례, 검색값, 태평양날짜, 장부쓰기, 판정하기, 누적편, 표, 소리글, 소리재기, 고아치우기, 돌리기, 기본, 주인표, 회차최악, 회차번호 };
