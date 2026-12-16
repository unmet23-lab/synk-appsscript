#!/usr/bin/env node
'use strict';
/**
 * synkbrief 주간 AI 레이더 — 지난주 원천 모으기 → 카본 초안(정본 JSON) → 8장 캐러셀 굽기(2026-12-08).
 * 틀: tools/lib/주간AI레이더틀.js(1호 확정본 docs/마케팅/synkbrief_주간AI레이더_20261208/post.html을 옮긴 것).
 * 요청문: tools/수집/주간AI레이더요청문.md. 정기 실행은 tools/수집/목록.json 「주간AI레이더」(매주 일 21:00 → 다음 날 월 08:00 발행분).
 *
 *   node tools/주간AI레이더.js 모으기 [--날짜 YYYY-MM-DD] [--일수 7] [--출력 <폴더>]
 *       AI 없이 .tmp/라디오소재 · .tmp/수요스캔 · SYNK-보관함/오픈소스조사(SYNK_OSS_ARCHIVE_DIR)의 최근 N일을 모아
 *       원천묶음.json · 원천요약.md를 쓴다(기본 <공용 작업본>/.tmp/주간AI레이더/<발행 월요일>/).
 *   node tools/주간AI레이더.js 초안 [--날짜] [--원천 <원천묶음.json|원천요약.md>] [--모델 <모델>] [--답 <파일>] [--지시문만] [--다시] [--시간분 35] [--출력 <편 폴더>]
 *       요청문 + 이번 회차 기준 + 원천 요약(지시문 24,000자 안)으로 카본(agy -p)을 부르고, 답의 JSON을 검증해 편 폴더에 데이터.json을 쓴다.
 *       --답은 AI 없이 그 파일로 꺼내기 · 검증만 한다. 편 폴더에 데이터.json이 이미 있으면 --다시 없이는 다시 부르지 않는다.
 *   node tools/주간AI레이더.js 굽기 <폴더 | 데이터.json> [--건너뜀굽기]
 *       데이터.json → post.html · 캡션과전체목록.md → node tools/SNS키트굽기.js post.html --45 --pdf --sheet.
 *   node tools/주간AI레이더.js 전부 [--날짜] [--알림] [--다시] [--시간분 40] [--출력 <편 폴더>]
 *       모으기 → 초안 → 굽기. --알림은 완성 한 통(편 폴더 알림보냄.json으로 한 번만).
 *
 * 끝 코드(오픈소스조사.js와 같다): 0 받음 · 1 꼴 아님(JSON이 없거나 검증 탈락, 굽기 검사 실패) · 2 오류 · 3 못 부름(한도 · 로그인 · 설치).
 * 끝줄은 tools/수집/돌리기.js가 읽는 한 줄 JSON 요약이다.
 * 편 폴더: <공용 작업본>/docs/마케팅/synkbrief_주간AI레이더_<월요일YYYYMMDD>/(SYNK_RADAR_BASE로 docs/마케팅 자리를 바꿀 수 있다 — 시험용).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { 공용작업본 } = require('./lib/공용작업본.js');
const 틀 = require('./lib/주간AI레이더틀.js');

const 뿌리 = path.resolve(__dirname, '..');
const 공용 = () => process.env.SYNK_RADAR_SHARED || 공용작업본(뿌리);
const 마케팅폴더 = () => process.env.SYNK_RADAR_BASE || path.join(공용(), 'docs', '마케팅');
const 오픈소스보관 = () => process.env.SYNK_OSS_ARCHIVE_DIR || path.join(os.homedir(), 'Documents', 'SYNK-보관함', '오픈소스조사');
const 요청문파일 = path.join(뿌리, 'tools', '수집', '주간AI레이더요청문.md');
const 편접두 = 'synkbrief_주간AI레이더_';
const 지시문한도 = 24_000; // agy는 지시문을 명령줄 인자로 받는다. Windows 명령줄 32,767자, 오픈소스조사.js 28,000자보다 넉넉히 둔다
const 한도말 = /usage limit|rate limit|quota|resource_exhausted|429|한도|credit balance/i;
const 로그인말 = /not logged in|login required|please log ?in|unauthori[sz]ed|401|authenticate/i;
const 명령들 = Object.freeze(['모으기', '초안', '굽기', '전부']);

const 글 = (v, n = 220) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const 압축날 = (날짜) => 날짜.replace(/-/g, '');
const 기준일ms = (날짜) => Date.parse(`${날짜}T12:00:00+09:00`);

function 인자(argv) {
  const o = { 명령: '', 대상: '', 날짜: '', 일수: 7, 출력: '', 원천: '', 모델: '', 답: '', 지시문만: false, 다시: false, 알림: false, 건너뜀굽기: false, 시간분: 0 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const 값 = () => { const v = argv[i + 1]; if (v === undefined || /^--/.test(v)) throw new Error(`${a} 뒤에 값이 없다`); i += 1; return v; };
    if (a === '--날짜') o.날짜 = 값();
    else if (a === '--일수') o.일수 = Math.max(1, Math.min(31, Number(값()) || 7));
    else if (a === '--출력') o.출력 = 값();
    else if (a === '--원천') o.원천 = 값();
    else if (a === '--모델') o.모델 = 값();
    else if (a === '--답') o.답 = 값();
    else if (a === '--시간분') o.시간분 = Math.max(1, Number(값()) || 0);
    else if (a === '--지시문만') o.지시문만 = true;
    else if (a === '--다시') o.다시 = true;
    else if (a === '--알림') o.알림 = true;
    else if (a === '--건너뜀굽기') o.건너뜀굽기 = true;
    else if (!o.명령 && 명령들.includes(a)) o.명령 = a;
    else if (o.명령 === '굽기' && !o.대상 && !/^--/.test(a)) o.대상 = a;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!o.명령) throw new Error(`무엇을 할지 적어 주세요: ${명령들.join(' | ')}`);
  if (o.명령 === '굽기' && !o.대상) throw new Error('굽기 뒤에 편 폴더나 데이터.json을 적어 주세요');
  if (o.날짜 && (!/^\d{4}-\d{2}-\d{2}$/.test(o.날짜) || !Number.isFinite(기준일ms(o.날짜)))) throw new Error(`--날짜 꼴이 아니다: ${o.날짜}`);
  o.날짜 = o.날짜 || 틀.서울날(Date.now());
  o.시간분 = o.시간분 || (o.명령 === '전부' ? 40 : 35);
  return o;
}

/** 이번 회차의 날짜들 — 기준일(실행일) · 발행 월요일 · 주차 · 지난주 범위. */
function 회차(날짜) {
  const 월요일 = 틀.발행월요일(기준일ms(날짜));
  const 주 = 틀.주차정보(월요일);
  return { 기준일: 날짜, 월요일, ...주 };
}
const 편폴더 = (월요일) => path.join(마케팅폴더(), `${편접두}${압축날(월요일)}`);
const 작업폴더 = (월요일) => path.join(공용(), '.tmp', '주간AI레이더', 월요일);

function 쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(임시, typeof 값 === 'string' ? 값 : `${JSON.stringify(값, null, 2)}\n`);
    fs.renameSync(임시, 파일);
  } catch (e) {
    try { fs.rmSync(임시, { force: true }); } catch { /* 숨은 임시 파일이 남아도 정본에는 해가 없다 */ }
    throw e;
  }
}
const 읽기JSON = (파일) => { try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return null; } };
const 읽기글 = (파일) => { try { return fs.readFileSync(파일, 'utf8'); } catch { return ''; } };
const 폴더들 = (폴더) => { try { return fs.readdirSync(폴더); } catch { return []; } };

/* ── 1. 모으기 ───────────────────────────────────────────── */

function 날짜범위(기준일, 일수) {
  return Array.from({ length: 일수 }, (_, i) => 틀.날더하기(기준일, -(일수 - 1 - i)));
}

function 주소열쇠(u) {
  const s = String(u || '').trim().toLowerCase();
  if (!/^https?:\/\//.test(s)) return '';
  return s.replace(/^https?:\/\/(www\.)?/, '').replace(/#.*$/, '').replace(/\/+$/, '');
}
const 제목열쇠 = (t) => String(t || '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
/** github.com/<owner>/<repo> · huggingface.co/[spaces|datasets/]<owner>/<repo> 한 저장소 주소인가(내보내기 호환용 — 합치기 조건으로는 쓰지 않는다, GA11). */
const 단일저장소 = (ku) => /^(?:github\.com|huggingface\.co(?:\/(?:spaces|datasets))?)\/[^/?#]+\/[^/?#]+$/.test(ku);
// 포함 관계일 때 남는 말이 공개 · 발표 꾸밈말뿐이어야 같은 모델이다(화이트리스트). mini · edge · pro · 숫자처럼 다른 말이 남으면 다른 모델(GA11)
const 꾸밈말 = /^(?:release|released|announcement|announce|introducing|introduce|launch|launched|new|update|updated|model|models|official|blog|paper|open|opensource|공개|발표|출시|업데이트|신규|새|모델|오픈소스|공식|소개)+$/i;
/** 두 제목 열쇠가 같은 모델을 가리키는가 — 같거나, 짧은 쪽이 6자 이상이고 긴 쪽에 들며 남는 말이 꾸밈말뿐일 때. */
function 제목같은모델(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const [짧, 긴] = a.length <= b.length ? [a, b] : [b, a];
  if (짧.length < 6 || !긴.includes(짧)) return false;
  return 꾸밈말.test(긴.replace(짧, ''));
}
/** 모델 고유명 없이 범용 말만 남은 제목 열쇠인가(「새 모델 공개」 · 「차세대 AI 모델 공개」 …) — 제목만으로는 어느 모델인지 모른다(GA2 · r3 GA9). */
const 일반제목 = (kt) => /^(?:차세대|최신|신규|새로운|새|오늘|이번주|주간|ai|생성형|new|next|latest|weekly|open|opensource|오픈|오픈소스|모델|model|models|공개|발표|출시|업데이트|release|released|announcement|announcing|launch|launched|update|updated|도구|tool|tools|소식|뉴스|news|정리|요약)+$/i.test(kt);

const 사실이름 = /라이선스|license|올린|발표|공개|출시|성능|벤치|반응|조회|가격|요금|파라미터|모델/i;
function 라디오항목(카드, 날짜) {
  const facts = Array.isArray(카드?.facts) ? 카드.facts : [];
  const 고른 = facts.filter((f) => f && f.name && f.value && f.name !== '갈래');
  const 먼저 = 고른.filter((f) => 사실이름.test(f.name));
  const 사실 = (먼저.length ? 먼저 : 고른).slice(0, 6).map((f) => `${글(f.name, 30)}: ${글(String(f.value), 120)}`);
  return { 제목: 글(카드?.title, 160), 주소: 카드?.officialUrl || 카드?.url || '', 요약: 글(카드?.summary, 600), 사실, 곳: ['라디오소재'], 날짜 };
}

function 오픈소스항목들(합침, 후보, 날짜) {
  const 맵 = new Map((Array.isArray(후보?.후보) ? 후보.후보 : []).filter((c) => c?.id).map((c) => [c.id, c]));
  const 꼴 = (id, 더 = {}) => {
    const c = 맵.get(id) || {};
    const 사실 = [];
    if (c.라이선스) 사실.push(`라이선스: ${c.라이선스}`);
    if (c.올린날 || c.만든날) 사실.push(`올린 날: ${c.올린날 || c.만든날}`);
    if (c.별 != null) 사실.push(`별: ${c.별}${c.오름주 ? ` (주간 +${c.오름주})` : ''}`);
    if (c.좋아요 != null) 사실.push(`좋아요: ${c.좋아요}`);
    if (더.지금) 사실.push(`반응: ${더.지금}`);
    return { 제목: 글(c.이름 || 더.이름 || String(id).replace(/^(gh|hf:model|hf:space):/, ''), 160), 주소: c.주소 || 더.url || '', 요약: 글(더.요약 || c.설명 || '', 600), 사실, 곳: ['오픈소스조사'], 날짜 };
  };
  const 줄 = [];
  for (const h of Array.isArray(합침?.hot) ? 합침.hot : []) 줄.push(꼴(h.id, { 요약: [h.말?.what, h.말?.why].filter(Boolean).join(' ') }));
  for (const f of Array.isArray(합침?.fit) ? 합침.fit : []) {
    const 의 = f.의견?.[0] || {};
    줄.push(꼴(f.id, { 요약: [의.where && `쓸 곳: ${의.where}`, 의.gain].filter(Boolean).join(' ') }));
  }
  for (const x of Array.isArray(합침?.extra) ? 합침.extra : []) {
    const 의 = x.의견?.[0] || {};
    줄.push(꼴(x.id, { 이름: x.이름, url: x.url, 지금: x.지금, 요약: 의.what || '' }));
  }
  // 합침이 없는 날은 후보 가운데 주간 오름이 큰 열 개만
  if (!줄.length && 맵.size) {
    [...맵.values()].sort((a, b) => (Number(b.오름주) || 0) - (Number(a.오름주) || 0)).slice(0, 10).forEach((c) => 줄.push(꼴(c.id)));
  }
  return 줄.filter((x) => x.제목);
}

/** 도구인기.md의 「통과」 표 → 항목. */
function 도구인기항목들(md, 날짜) {
  const 줄 = [];
  const 절 = md.split(/^## /m).find((s) => /^통과/.test(s)) || '';
  for (const l of 절.split(/\r?\n/)) {
    const 칸 = l.split('|').map((x) => x.trim());
    if (칸.length < 10 || !/^\d+$/.test(칸[1])) continue;
    const [, , 곳, 이름, 주소, 인기, 상승, 라이선스, , 전후] = 칸;
    줄.push({ 제목: 글(이름, 160), 주소, 요약: 글(`${곳}. ${전후 || ''}`, 300), 사실: [`반응: ${인기}, ${상승}`, `라이선스: ${라이선스}`].map((x) => 글(x, 140)), 곳: ['수요스캔'], 날짜 });
  }
  return 줄;
}

/** 서버_content-*.md의 「### N. 제목」 카드 → 항목. */
function 서버카드항목들(md, 날짜) {
  const 줄 = [];
  for (const 덩이 of md.split(/^### \d+\.\s*/m).slice(1)) {
    const [첫, ...나머] = 덩이.split(/\r?\n/);
    const 칸 = (이름) => { const l = 나머.find((x) => x.startsWith(`- ${이름}:`)); return l ? l.slice(이름.length + 3).trim() : ''; };
    const 주소 = (칸('공식 원문') || 칸('찾은 곳')).split(/\s/)[0];
    const 사실 = [['올린 날', 칸('올린 날')], ['반응', 칸('반응')]].filter(([, v]) => v).map(([k, v]) => `${k}: ${글(v.replace(/\s+—\s+https?:\S+$/, ''), 120)}`);
    줄.push({ 제목: 글(첫, 160), 주소, 요약: 글(칸('요약'), 600), 사실, 곳: ['수요스캔'], 날짜 });
  }
  return 줄.filter((x) => x.제목);
}

/** 모은 항목의 중복을 결정적으로 합친다(r3 GA3 · GA9 · GA14). → { 항목, 합친수 }
 *  ⓪ 전체를 먼저 훑어 제목마다 나온 공식 주소 수를 센다(둘 이상이면 모호한 제목) · (날짜, 첫 곳, 주소, 제목)으로 안정 정렬한다.
 *  ① 공식 주소가 있으면 같은 주소의 항목 안에서만 찾는다 — 고유 제목은 같은 모델 제목에, 일반 제목은 제목이 똑같고 두 요약이 모두 있고 같을 때만(r4 GA8 · GA14).
 *     그 주소에서 같은 모델을 못 찾은 모호하지 않은 고유 제목이면 주소가 아예 없는 같은 제목 항목에만 합친다(r4 GA3). 서로 다른 두 공식 주소는 절대 합치지 않는다.
 *  ② 공식 주소가 없으면 모호하지 않은 고유 제목일 때만 같은 제목 항목에 합친다. */
function 합치기(모든) {
  const 줄 = 모든.map((x, i) => ({ x, i, ku: 주소열쇠(x.주소), kt: 제목열쇠(x.제목) }));
  const 제목별주소 = new Map();
  for (const { ku, kt } of 줄) {
    if (!kt) continue;
    if (!제목별주소.has(kt)) 제목별주소.set(kt, new Set());
    if (ku) 제목별주소.get(kt).add(ku);
  }
  const 견줌 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  줄.sort((a, b) => 견줌(a.x.날짜, b.x.날짜) || 견줌(a.x.곳[0] || '', b.x.곳[0] || '') || 견줌(a.ku, b.ku) || 견줌(a.kt, b.kt) || a.i - b.i);
  const 모호 = (kt) => (제목별주소.get(kt)?.size || 0) > 1;

  const 항목 = [];
  const 주소맵 = new Map(), 제목맵 = new Map(), 열쇠들 = new Map();
  let 합친수 = 0;
  for (const { x, ku, kt } of 줄) {
    const 고유 = !!kt && !일반제목(kt);
    let 앞 = null;
    if (ku) {
      const 후보들 = 주소맵.get(ku) || [];
      앞 = 고유
        ? 후보들.find((후보) => [...열쇠들.get(후보)].some((k) => !일반제목(k) && 제목같은모델(kt, k)))
        : 후보들.find((후보) => !!kt && 열쇠들.get(후보).has(kt) && Boolean(x.요약 && 후보.요약 && x.요약 === 후보.요약));
      // 같은 주소에서 같은 모델을 못 찾았으면, 아직 공식 주소가 빈 같은 고유 제목 항목에 합친다(그 주소에 다른 모델이 있어도, r4 GA3)
      if (!앞 && 고유 && !모호(kt)) {
        const 제목앞 = 제목맵.get(kt);
        if (제목앞 && !제목앞.주소) 앞 = 제목앞;
      }
    } else if (고유 && !모호(kt)) 앞 = 제목맵.get(kt);
    앞 ||= null;
    if (앞) {
      합친수 += 1;
      for (const g of x.곳) if (!앞.곳.includes(g)) 앞.곳.push(g);
      for (const s of x.사실) if (!앞.사실.includes(s) && 앞.사실.length < 8) 앞.사실.push(s);
      if (!앞.요약 && x.요약) 앞.요약 = x.요약;
      if (!앞.주소 && x.주소) 앞.주소 = x.주소;
      if (x.날짜 < 앞.날짜) 앞.날짜 = x.날짜;
    } else {
      앞 = { ...x, 곳: [...x.곳], 사실: [...x.사실] };
      항목.push(앞);
      열쇠들.set(앞, new Set());
    }
    if (kt) 열쇠들.get(앞).add(kt);
    if (ku) { const 들 = 주소맵.get(ku) || []; if (!들.includes(앞)) 들.push(앞); 주소맵.set(ku, 들); }
    if (고유 && !제목맵.has(kt)) 제목맵.set(kt, 앞);
  }
  return { 항목, 합친수 };
}

/** 최근 일수일 원천을 모아 중복을 합친다. 없는 폴더 · 깨진 파일은 건너뛴다. → 원천묶음 */
function 모으기({ 기준일 = 틀.서울날(Date.now()), 일수 = 7, 공용: 공 = 공용(), 보관 = 오픈소스보관() } = {}) {
  const 날들 = 날짜범위(기준일, 일수);
  const 원천수 = { 라디오소재: 0, 오픈소스조사: 0, 수요스캔: 0 };
  const 모든 = [];
  for (const 날 of 날들) {
    const 라디오 = path.join(공, '.tmp', '라디오소재', 날);
    for (const f of 폴더들(라디오).filter((x) => /^서버_.*\.json$/.test(x)).sort()) {
      const j = 읽기JSON(path.join(라디오, f));
      const cards = j?.answer?.cards;
      if (!Array.isArray(cards)) continue;
      원천수.라디오소재 += 1;
      for (const c of cards) { const x = 라디오항목(c, 날); if (x.제목) 모든.push(x); }
    }
    const 오픈 = path.join(보관, 날);
    const 합침 = 읽기JSON(path.join(오픈, '합침.json'));
    const 후보 = 읽기JSON(path.join(오픈, '후보.json'));
    if (합침 || 후보) { 원천수.오픈소스조사 += (합침 ? 1 : 0) + (후보 ? 1 : 0); 모든.push(...오픈소스항목들(합침, 후보, 날)); }
    const 스캔 = path.join(공, '.tmp', '수요스캔', 날);
    const 도구 = 읽기글(path.join(스캔, '도구인기.md'));
    if (도구) { 원천수.수요스캔 += 1; 모든.push(...도구인기항목들(도구, 날)); }
    for (const f of 폴더들(스캔).filter((x) => /^서버_content-.*\.md$/.test(x)).sort()) {
      const md = 읽기글(path.join(스캔, f));
      if (!md) continue;
      원천수.수요스캔 += 1;
      모든.push(...서버카드항목들(md, 날));
    }
  }
  const { 항목, 합친수 } = 합치기(모든);
  return { schema: 'synk-weekly-ai-radar-sources/v1', 기준일, 일수, 범위: { 시작: 날들[0], 끝: 날들[날들.length - 1] }, 원천수, 읽은항목: 모든.length, 합친수, 항목수: 항목.length, 항목 };
}

const 곳차례 = ['라디오소재', '오픈소스조사', '수요스캔'];
/** 원천묶음 → 사람과 카본이 읽는 요약 마크다운. 요약길이 · 최대로 줄인다. */
function 원천요약글(묶음, { 요약길이 = 220, 최대 = Infinity } = {}) {
  const 줄 = ['# 주간 AI 레이더 원천 요약', '',
    `- 기간: ${묶음.범위.시작} ~ ${묶음.범위.끝} (한국 시각, ${묶음.일수}일)`,
    `- 읽은 원천: 라디오소재 ${묶음.원천수.라디오소재}개, 오픈소스조사 ${묶음.원천수.오픈소스조사}개, 수요스캔 ${묶음.원천수.수요스캔}개 / 항목 ${묶음.항목수}개(중복 ${묶음.합친수}개 합침)`];
  let 남은 = 최대;
  for (const 곳 of 곳차례) {
    const 들 = 묶음.항목.filter((x) => x.곳[0] === 곳);
    if (!들.length || 남은 <= 0) continue;
    const 실을 = 들.slice(0, 남은);
    남은 -= 실을.length;
    줄.push('', `## ${곳} (${실을.length}${실을.length < 들.length ? ` / ${들.length}` : ''})`);
    for (const x of 실을) {
      줄.push(`- ${x.제목}${x.주소 ? ` <${x.주소}>` : ''} (${x.날짜}${x.곳.length > 1 ? `, 함께 본 곳 ${x.곳.slice(1).join(', ')}` : ''})`);
      if (x.요약 && 요약길이 > 0) 줄.push(`  ${글(x.요약, 요약길이)}`);
      if (x.사실.length && 요약길이 >= 90) 줄.push(`  ${x.사실.slice(0, 4).join(' / ')}`);
    }
  }
  if (!묶음.항목.length) 줄.push('', '(이번 기간에 모인 로컬 원천이 없다. 웹 검색으로 채운다.)');
  return `${줄.join('\n')}\n`;
}

async function 명령_모으기(o) {
  const r = 회차(o.날짜);
  const 출력 = path.resolve(o.출력 || 작업폴더(r.월요일));
  // 원천 기간은 대상 주간(발행 월요일 직전 월~일)에 맞춘다 — 일요일에 돌든 월요일에 보충하든 같은 7일(GA5)
  const 묶음 = 모으기({ 기준일: r.지난주.끝, 일수: o.일수 });
  쓰기(path.join(출력, '원천묶음.json'), 묶음);
  쓰기(path.join(출력, '원천요약.md'), 원천요약글(묶음));
  const 요약 = { 결과: '받음', 단계: '모으기', 기간: 묶음.범위, 원천수: 묶음.원천수, 읽은항목: 묶음.읽은항목, 항목수: 묶음.항목수, 합친수: 묶음.합친수, 출력 };
  return { 코드: 0, 요약, 묶음, 출력 };
}

/* ── 2. 초안 ─────────────────────────────────────────────── */

/** 답 글에서 JSON 한 개를 꺼낸다 — 울타리 안 · 앞뒤 말이 붙은 답 모두(오픈소스조사.js와 같은 꼴). */
function JSON꺼내기(답) {
  const s = String(답 || '');
  const 울타리 = [...s.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
  for (const 후보 of [...울타리.reverse(), s]) {
    const i = 후보.indexOf('{'), j = 후보.lastIndexOf('}');
    if (i < 0 || j <= i) continue;
    try { return JSON.parse(후보.slice(i, j + 1)); } catch { /* 다음 후보 */ }
  }
  return null;
}

/** 이번 편의 호수 — 이미 알렸거나(알림보냄.json) 구운(out/검사.json) 편은 그 표식에 적힌 확정 호수를 지킨다.
 *  데이터.json의 issue는 표식 없이 믿지 않는다 — 표식이 없거나 호수 칸 없는 옛 표식이면 그보다 이른 편들의 가장 큰 호수 + 1(r3 GA13 · r4 GA13). */
function 다음호수(월요일, 바탕 = 마케팅폴더()) {
  const 이번이름 = `${편접두}${압축날(월요일)}`;
  const 확정호수 = (j) => (Number.isInteger(j?.호수) && j.호수 > 0 ? j.호수 : 0);
  const 알림 = 확정호수(읽기JSON(path.join(바탕, 이번이름, '알림보냄.json')));
  if (알림) return 알림;
  const 검사 = 확정호수(읽기JSON(path.join(바탕, 이번이름, 'out', '검사.json')));
  if (검사) return 검사;
  let 큰 = 0;
  for (const d of 폴더들(바탕)) {
    const m = new RegExp(`^${편접두}(\\d{8})$`).exec(d);
    if (!m || m[1] >= 압축날(월요일)) continue;
    const n = 읽기JSON(path.join(바탕, d, '데이터.json'))?.issue;
    if (Number.isInteger(n) && n > 큰) 큰 = n;
  }
  return 큰 + 1;
}

function 메타글(r, 호수) {
  const 요일 = 틀.요일표[틀.요일번호(r.기준일)];
  return ['## 이번 회차 기준', '',
    `- 기준일(오늘, 한국 시각): ${r.기준일} (${요일})`,
    `- 대상 주간(직전 주 월~일): ${r.지난주.시작} ~ ${r.지난주.끝}`,
    `- 발행 예정 월요일: ${r.월요일} (매주 월요일 오전 8시)`,
    `- 이번 호 번호: ${호수}호 → "issue": ${호수}`,
    `- 주차 표기: "weekCode": "${r.weekCode}", "weekLabel": "${r.weekLabel}"`,
    `- "publishDate": "${r.월요일}", "checkedDate": "${r.기준일.replace(/-/g, '.')}"`,
    `- 7번 장 "thisWeekHeading": "이번 주 주목 (${r.thisWeekRange})"`,
    '- 위 값은 그대로 쓰고, 모델과 일정은 대상 주간에 공개된 것만 싣는다.'].join('\n');
}

/** 요청문 + 원천 + 회차 기준(맨 아래)을 한도 안으로 짓는다. 원천은 요약을 줄이고, 그래도 넘으면 뒤 항목부터 뺀다. */
function 프롬프트({ 요청문 = 읽기글(요청문파일), 회차: r, 호수, 묶음 = null, 원천글 = '', 한도 = 지시문한도 }) {
  const 메타 = 메타글(r, 호수);
  const 짓기 = (원천) => `${요청문.trim()}\n\n## 로컬 수집 원천 (참고용, 사실은 공식 출처로 다시 확인)\n\n${원천.trim()}\n\n${메타}\n`;
  if (묶음) {
    for (const 요약길이 of [220, 140, 90, 50, 0]) {
      const p = 짓기(원천요약글(묶음, { 요약길이 }));
      if (p.length <= 한도) return p;
    }
    let 최대 = 묶음.항목.length;
    while (최대 > 0) {
      최대 = Math.floor(최대 * 0.8);
      const p = 짓기(원천요약글(묶음, { 요약길이: 0, 최대 }));
      if (p.length <= 한도) return p;
    }
    return 짓기('(원천이 너무 길어 싣지 못했다. 웹 검색으로 채운다.)');
  }
  let 원천 = 원천글 || '(로컬 원천 없음. 웹 검색으로 채운다.)';
  let p = 짓기(원천);
  if (p.length > 한도) {
    const 남길 = Math.max(0, 원천.length - (p.length - 한도) - 40);
    원천 = `${원천.slice(0, 남길).replace(/\n[^\n]*$/, '')}\n(이하 길이 한도로 줄임)`;
    p = 짓기(원천);
  }
  return p;
}

/** AI가 틀리기 쉬운 회차 고정값을 맞춘다. → 고친 칸 이름들 */
function 메타맞추기(data, r, 호수) {
  const 고침 = [];
  const 맞춤 = { schema: 틀.SCHEMA, issue: 호수, weekCode: r.weekCode, weekLabel: r.weekLabel, publishDate: r.월요일, checkedDate: r.기준일.replace(/-/g, '.') };
  for (const [k, v] of Object.entries(맞춤)) if (data[k] !== v) { data[k] = v; 고침.push(k); }
  const 머리 = `이번 주 주목 (${r.thisWeekRange})`;
  const wc = data.weeklyCheck;
  if (wc && typeof wc === 'object' && !Array.isArray(wc) && wc.thisWeekHeading !== 머리) { wc.thisWeekHeading = 머리; 고침.push('weeklyCheck.thisWeekHeading'); }
  return 고침;
}

/** 바이트 조각을 모아 꼬리 한도 바이트만 남기고, 끝에 한 번만 UTF-8로 읽는다(청크 경계에서 한글이 깨지지 않게, GA9). */
function 바이트모음(한도) {
  const 조각 = [];
  let 크기 = 0;
  return {
    넣기(d) {
      const b = Buffer.isBuffer(d) ? d : Buffer.from(String(d));
      조각.push(b); 크기 += b.length;
      while (조각.length > 1 && 크기 - 조각[0].length >= 한도) 크기 -= 조각.shift().length;
    },
    글() {
      let b = Buffer.concat(조각);
      if (b.length > 한도) {
        b = b.subarray(b.length - 한도);
        let i = 0;
        while (i < b.length && i < 3 && (b[i] & 0xc0) === 0x80) i += 1; // 잘린 글자의 이어지는 바이트는 버린다
        b = b.subarray(i);
      }
      return b.toString('utf8');
    },
  };
}

function 돌리기(파일, 인자들, { cwd, env, 시간ms }) {
  const 시작 = Date.now();
  return new Promise((resolve) => {
    const c = spawn(파일, 인자들, { cwd, env, windowsHide: true, detached: process.platform !== 'win32' });
    const 출 = 바이트모음(4_000_000), 오 = 바이트모음(64_000);
    let 덧 = '', 끝남 = false;
    c.stdout.on('data', (d) => 출.넣기(d));
    c.stderr.on('data', (d) => 오.넣기(d));
    const 타이머 = setTimeout(() => {
      덧 += '\n[주간AI레이더] 시간 넘김 — 끔';
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else { try { process.kill(-c.pid, 'SIGKILL'); } catch { try { c.kill('SIGKILL'); } catch { /* 이미 끝남 */ } } }
    }, 시간ms);
    const 끝 = (code) => { if (끝남) return; 끝남 = true; clearTimeout(타이머); resolve({ code, out: 출.글(), err: 오.글() + 덧, 초: Math.round((Date.now() - 시작) / 1000) }); };
    c.on('error', (e) => { 덧 += `\n${e.message}`; 끝(127); });
    c.on('close', (code) => 끝(code ?? 1));
    c.stdin.on('error', () => { /* 읽기 전에 끝난 자식 */ });
    c.stdin.end();
  });
}

/* 12-16 유호님 「이것도 전부 옮겨」 — 기본 카본은 Gemini Ultra 웹 카본(tools/lib/카본웹부르기.js, 종류 「글」)이 먼저 받는다.
 * 의뢰 전문은 글 파일로 붙이고, 웹이 던지면(못 보냄 · 늦음 · JSON 아님) 까닭 한 줄을 남기고 아래 agy -p로 한 번 넘긴다(agy는 예전 몫 그대로).
 * 웹은 짧은 일도 답이 늦어(12-16 실측) 답분 20 · 제한 35분(tools/lib/카본웹먼저.js)을 둔다. 웹 최대 시간 73분은 목록.json 시간분에 더해 두었다. */
const 카본웹먼저 = require('./lib/카본웹먼저.js');
const 웹 = 카본웹먼저.웹바닥;
const 웹최대ms = 카본웹먼저.웹최대ms(웹);
const 웹지시 = [
  '이 대화는 SYNK 「synkbrief 주간 AI 레이더」 원고 의뢰다. 첨부한 글 파일 「레이더의뢰」가 의뢰서 전문이다. 처음부터 끝까지 읽고 그 안의 지시를 그대로 따르라. 의뢰서가 파일 읽기 도구와 터미널 도구를 쓰지 말라고 한 것은 첨부 글 밖의 자료를 말하니, 첨부한 글 파일은 그대로 읽는다.',
  '의뢰서가 말하는 웹 검색은 Google 검색이다. 모델 이름 · 날짜 · 공식 주소 같은 사실은 Google 검색으로 공식 출처를 직접 열어 확인하고, 확인하지 못한 것은 쓰지 않는다.',
  '의뢰서는 답을 ```json 블록으로 달라고 하지만, 이 대화에서는 같은 JSON 하나를 아래 꼴대로 ```text 블록 하나에 담는다.',
].join('\n');
/** agy 도구 이름을 웹 말로 바꾼다 — 웹 카본에는 search_web 도구가 없고 Google 검색이 있다. */
const 웹의뢰글 = (지시문) => String(지시문).replace(/`?search_web`?/g, 'Google 검색');

/** 웹으로 먼저 갈까 — 기본 카본 모델이고 카본웹먼저.웹먼저인가가 「예」일 때(이 PC · 가짜 agy 시험 아님 · 손 스위치 꺼짐).
 *  통로를 주면(시험) 그대로 쓰고, 실행만 바꿔 끼운 시험은 진짜 웹에 가지 않는다. */
function 웹으로갈까(쓸모델, { 통로 = null, 웹묻기 = null, 실행 = 돌리기 } = {}) {
  if (쓸모델 !== require('./수집/모델.js').카본.모델) return false;
  if (통로) return 통로 === '웹';
  if (실행 !== 돌리기 && !웹묻기) return false;
  return 카본웹먼저.웹먼저인가();
}

/** 카본(웹 먼저, 막히면 agy -p)을 부른다 → { 답글, 초, 모델, 통로? } 또는 { 막힘: '한도' | '로그인' | '설치' | '실패', 까닭, 초 }
 *  웹묻기 · 통로 · 알리기는 시험이 바꿔 끼운다. */
async function 카본부르기(지시문, { 모델, 시간ms, 실행 = 돌리기, 웹묻기 = null, 통로 = null, 알리기 = (s) => console.error(s) } = {}) {
  const 쓸모델 = 모델 || require('./수집/모델.js').카본.모델;
  if (웹으로갈까(쓸모델, { 통로, 웹묻기, 실행 })) {
    try {
      const 묻기 = 웹묻기 || require('./lib/카본웹부르기.js').카본웹묻기;
      const r = await 묻기({ 지시: 웹지시, 글자료: [{ 이름: '레이더의뢰', 글: 웹의뢰글(지시문) }], 받을꼴: 'json', 역할: '기본', 답분: 웹.답분, 제한ms: 웹.제한ms, 알리기 });
      if (!String(r?.text || '').trim()) throw new Error('카본 웹 답이 비었다');
      return { 답글: r.text, 초: r.초, 모델: r.selectedModel, 통로: '웹' };
    } catch (e) {
      알리기(카본웹먼저.막힘줄(e));
    }
  }
  const exe = process.env.SYNK_AGY_BIN || [path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe')].find((p) => fs.existsSync(p)) || 'agy';
  const 초 = Math.max(60, Math.floor(시간ms / 1000) - 30);
  const 방 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-radar-')));
  const env = { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: 'true' };
  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_APPLICATION_CREDENTIALS', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  try {
    const r = await 실행(exe, ['-p', 지시문, '--model', 쓸모델, '--sandbox', '--disable-slash-commands', '--output-format', 'json', '--print-timeout', `${초}s`], { cwd: 방, env, 시간ms });
    let j = null, 답글 = '';
    try { j = JSON.parse(r.out.trim().split(/\r?\n/).filter(Boolean).pop() || ''); } catch { /* 아래에서 실패로 */ }
    if (j && /SUCCESS/i.test(j.status || '')) 답글 = String(j.response || '');
    else if (j) r.err += `\n${JSON.stringify(j).slice(0, 400)}`;
    const 거절 = (Array.isArray(j?.denied_actions) ? j.denied_actions : []).map((x) => 글(x?.action, 40)).filter(Boolean);
    if (!답글.trim() && 거절.length) return { 막힘: '실패', 까닭: `허용되지 않은 도구를 골라 답 없이 끝났다: ${[...new Set(거절)].join(', ')}`, 초: r.초 };
    if (답글.trim()) return { 답글, 초: r.초, 모델: 쓸모델 };
    const 말 = `${r.err}\n${r.out.slice(-2000)}`;
    if (r.code === 127) return { 막힘: '설치', 까닭: 글(말, 200), 초: r.초 };
    if (한도말.test(말)) return { 막힘: '한도', 까닭: 글(말.match(new RegExp(`.{0,80}(${한도말.source}).{0,80}`, 'i'))?.[0] || 말, 200), 초: r.초 };
    if (로그인말.test(말)) return { 막힘: '로그인', 까닭: 글(말, 200), 초: r.초 };
    return { 막힘: '실패', 까닭: 글(/시간 넘김/.test(말) ? '시간 넘김' : 말.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || `종료 ${r.code}`, 200), 초: r.초 };
  } finally {
    try { fs.rmSync(방, { recursive: true, force: true }); } catch { /* 남겨도 된다 */ }
  }
}

function 원천읽기(파일) {
  const p = path.resolve(파일);
  if (!fs.existsSync(p)) throw new Error(`--원천 파일이 없다: ${p}`);
  if (/\.json$/i.test(p)) {
    const j = 읽기JSON(p);
    if (!Array.isArray(j?.항목)) throw new Error(`원천묶음 꼴이 아니다: ${p}`);
    return { 묶음: j };
  }
  return { 원천글: 읽기글(p) };
}

/** 파일이 없을 때만 본문 전체를 한 번에 들인다 — 같은 폴더 임시 파일에 다 쓴 뒤 linkSync로 원자 배타 생성(GA4).
 *  link를 못 쓰는 파일시스템에서만 wx로 쓰고, 쓰다 터지면 빈(덜 쓴) 파일을 치운다. → true(썼다) | false(이미 있다) */
function 배타쓰기(파일, 본문) {
  const 폴더 = path.dirname(파일);
  fs.mkdirSync(폴더, { recursive: true });
  const 임시 = path.join(폴더, `.데이터.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}`);
  try {
    fs.writeFileSync(임시, 본문, { flag: 'wx' });
    try {
      fs.linkSync(임시, 파일);
      return true;
    } catch (e) {
      if (e.code === 'EEXIST') return false;
      if (!['EXDEV', 'EPERM', 'ENOTSUP', 'ENOSYS'].includes(e.code)) throw e;
    }
    let fd;
    try { fd = fs.openSync(파일, 'wx'); } catch (e) { if (e.code === 'EEXIST') return false; throw e; }
    const 연파일 = fs.fstatSync(fd, { bigint: true });
    try {
      const b = Buffer.from(본문);
      for (let 쓴 = 0; 쓴 < b.length;) 쓴 += fs.writeSync(fd, b, 쓴, b.length - 쓴);
    } catch (e) {
      try { fs.closeSync(fd); } catch { /* 아래에서 지운다 */ }
      fd = undefined;
      // 지금 그 경로가 내가 연 바로 그 파일일 때만 치운다 — 그사이 --다시가 바꿔 넣은 정본이나 ino를 못 주는 파일시스템이면 건드리지 않는다(r3 GA4)
      let 지금 = null;
      try { 지금 = fs.statSync(파일, { bigint: true }); } catch { /* 이미 없다 */ }
      if (지금 && 연파일.ino !== 0n && 지금.dev === 연파일.dev && 지금.ino === 연파일.ino) fs.rmSync(파일, { force: true });
      throw e;
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
    }
    return true;
  } finally {
    try { fs.rmSync(임시, { force: true }); } catch { /* 숨은 임시 파일이 남아도 정본에는 해가 없다 */ }
  }
}

async function 명령_초안(o, { 부르기 = 카본부르기 } = {}) {
  const r = 회차(o.날짜);
  const 편 = path.resolve(o.출력 || 편폴더(r.월요일));
  const 작업 = 작업폴더(r.월요일);
  const 데이터파일 = path.join(편, '데이터.json');
  const 바탕 = o.출력 ? path.dirname(편) : 마케팅폴더();
  const 호수 = 다음호수(r.월요일, 바탕);
  const 기본 = { 단계: '초안', 폴더: 편, 호수 };

  if (!o.답 && !o.지시문만 && !o.다시 && fs.existsSync(데이터파일)) {
    const 있 = 읽기JSON(데이터파일);
    const v = 틀.검증(있);
    // 발행일만이 아니라 호수 · 주차 · 7번 장 머리 · 확인일까지 이번 회차와 맞아야 다시 쓴다(GA10 · r3 GA13)
    // 확인일은 이번 실행일, 또는 대상 주간 끝날(일요일 정기)~발행 월요일(보충) 사이이면서 실행일보다 미래가 아니어야 한다
    const 기대머리 = `이번 주 주목 (${r.thisWeekRange})`;
    const 확인일 = String(있?.checkedDate || '');
    const 기준확인일 = r.기준일.replace(/-/g, '.');
    const 시작확인일 = r.지난주.끝.replace(/-/g, '.');
    const 끝확인일 = r.월요일.replace(/-/g, '.');
    const 확인일맞음 = 확인일 === 기준확인일 || (기준확인일 >= 시작확인일 && 확인일 >= 시작확인일 && 확인일 <= 기준확인일 && 확인일 <= 끝확인일);
    if (v.ok && 있.issue === 호수 && 있.publishDate === r.월요일 && 있.weekCode === r.weekCode && 있.weekLabel === r.weekLabel && 있.weeklyCheck?.thisWeekHeading === 기대머리 && 확인일맞음) {
      return { 코드: 0, 요약: { ...기본, 결과: '받음', 한줄: `${있.issue}호 데이터.json이 이미 있다(다시 부르려면 --다시)`, 호수: 있.issue }, data: 있 };
    }
    // 기존 정본은 절대 덮어쓰지 않는다(GA1)
    return { 코드: 1, 요약: { ...기본, 결과: '꼴 아님', 까닭: '기존 데이터.json이 검증에 떨어졌거나 다른 회차 파일이다 — 직접 고치거나 --다시로 덮는다' } };
  }

  // 원천: --원천 > 작업 폴더의 원천묶음.json(시작 · 끝 · 일수가 모두 대상 주간과 맞을 때만, GA9 · r3 GA12) > 지금 모으기
  let 원천 = null;
  const 작업묶음 = path.join(작업, '원천묶음.json');
  if (o.원천) 원천 = 원천읽기(o.원천);
  else if (fs.existsSync(작업묶음)) {
    const 캐시 = 읽기JSON(작업묶음);
    const 기대시작 = 틀.날더하기(r.지난주.끝, -(o.일수 - 1));
    if (Array.isArray(캐시?.항목) && 캐시.범위?.시작 === 기대시작 && 캐시.범위?.끝 === r.지난주.끝 && 캐시.일수 === o.일수) 원천 = { 묶음: 캐시 };
  }
  if (!원천) 원천 = { 묶음: 모으기({ 기준일: r.지난주.끝, 일수: o.일수 }) };

  const 지시문 = 프롬프트({ 회차: r, 호수, ...원천 });
  쓰기(path.join(작업, '지시문.txt'), 지시문);
  if (o.지시문만) return { 코드: 0, 요약: { ...기본, 결과: '받음', 한줄: `지시문만 지음 (${지시문.length}자)`, 지시문: path.join(작업, '지시문.txt'), 길이: 지시문.length }, 지시문 };

  let 답글 = '';
  if (o.답) {
    if (!fs.existsSync(o.답)) throw new Error(`--답 파일이 없다: ${o.답}`);
    답글 = fs.readFileSync(o.답, 'utf8');
  } else {
    const b = await 부르기(지시문, { 모델: o.모델, 시간ms: o.시간분 * 60e3 });
    if (b.막힘) {
      const 코드 = b.막힘 === '실패' ? 2 : 3;
      return { 코드, 요약: { ...기본, 결과: 코드 === 3 ? '못 부름' : '실패', 막힘: b.막힘, 까닭: `${b.막힘}: ${b.까닭}` } };
    }
    답글 = b.답글;
  }
  쓰기(path.join(작업, '답_원문.txt'), 답글);

  const data = JSON꺼내기(답글);
  if (!data || typeof data !== 'object') return { 코드: 1, 요약: { ...기본, 결과: '꼴 아님', 까닭: '답에서 JSON을 꺼내지 못했다' } };
  const 고침 = 메타맞추기(data, r, 호수);
  const v = 틀.검증(data);
  if (!v.ok) {
    쓰기(path.join(작업, '데이터_탈락.json'), data);
    return { 코드: 1, 요약: { ...기본, 결과: '꼴 아님', 까닭: `검증 탈락 ${v.오류.length}건: ${v.오류.slice(0, 3).join(' / ')}`, 오류: v.오류.slice(0, 20) } };
  }
  if (o.다시) 쓰기(데이터파일, data);
  else {
    // 부르는 사이 다른 실행이 정본을 썼으면 덮지 않는다 — 배타 쓰기(GA1)
    const 멈춤 = { 코드: 1, 요약: { ...기본, 결과: '실패', 까닭: '데이터.json이 그사이 생겼다(다른 실행) — 덮어쓰지 않았다. 덮으려면 --다시' } };
    if (fs.existsSync(데이터파일)) return 멈춤;
    if (!배타쓰기(데이터파일, `${JSON.stringify(data, null, 2)}\n`)) return 멈춤;
  }
  if (원천.묶음) 쓰기(path.join(편, '원천묶음.json'), 원천.묶음);
  return { 코드: 0, 요약: { ...기본, 결과: '받음', 한줄: `${data.issue}호 초안 받음 (전체 ${data.cover.totalCount}종, 핵심 8종)`, 호수: data.issue, ...(고침.length ? { 고친칸: 고침 } : {}) }, data };
}

/* ── 3. 굽기 ─────────────────────────────────────────────── */

/** 폴더 위로 올라가 docs 폴더를 찾아 kit.css · 로고의 상대 경로를 만든다(docs/마케팅/<편>/이면 1호와 같은 ../../디자인/…). */
function 키트경로(편) {
  let docs = '';
  for (let d = path.resolve(편); ; d = path.dirname(d)) {
    if (path.basename(d) === 'docs' && fs.existsSync(path.join(d, '디자인', 'SNS키트', 'kit.css'))) { docs = d; break; }
    if (path.dirname(d) === d) break;
  }
  docs ||= path.join(뿌리, 'docs');
  const 상대 = (p) => path.relative(path.resolve(편), path.join(docs, p)).split(path.sep).join('/');
  return { kitCssPath: 상대('디자인/SNS키트/kit.css'), logoPath: 상대('디자인/SNS키트/assets/logo-shift.webp') };
}

/** 굽기가 만든 그대로(맨 끝 자기 SHA-256이 본문과 맞음)가 아닌 파일은 덮어쓰기 전에 한 번 남긴다 — 손으로 쓴 판이든,
 *  생성 표식이 남은 채 한 글자라도 고친 판이든 모두(r3 GA1 · GA8). CRLF · BOM 차이만으로는 고침이 아니다. → 남긴 파일 경로 또는 '' */
function 손본본남기기(파일) {
  if (!fs.existsSync(파일)) return '';
  if (틀.생성본인가(fs.readFileSync(파일, 'utf8'))) return '';
  const { dir, name, ext } = path.parse(파일);
  const 지금 = fs.readFileSync(파일);
  // 같은 내용의 백업이 이미 있으면 그것을, 없으면 .손본본 · .손본본_2 · .손본본_3 … 가운데 빈 이름에 새로 남긴다(GA2)
  for (let n = 1; ; n += 1) {
    const 남김 = path.join(dir, `${name}.손본본${n === 1 ? '' : `_${n}`}${ext}`);
    if (!fs.existsSync(남김)) { fs.copyFileSync(파일, 남김, fs.constants.COPYFILE_EXCL); return 남김; }
    if (fs.readFileSync(남김).equals(지금)) return 남김;
  }
}

/** SNS키트굽기.js를 돌린다(시험에서는 바꿔 끼운다). */
function 키트굽기(html, outDir) {
  return spawnSync(process.execPath, [path.join(뿌리, 'tools', 'SNS키트굽기.js'), html, '--45', '--pdf', '--sheet', ...(outDir ? ['--out', outDir] : [])], { cwd: 뿌리, encoding: 'utf8', windowsHide: true, timeout: 15 * 60e3, maxBuffer: 64 * 1024 * 1024 });
}

const 바이트읽기 = (파일) => { try { return fs.readFileSync(파일); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const 같은바이트 = (a, b) => (a === null || b === null ? a === b : a.equals(b));
/** 찍어 둔 원본 바이트로 되돌린다(없던 파일이면 지운다). 이미 원본과 같으면 아무것도 쓰지 않고,
 *  쓸 때는 같은 폴더 임시 파일 → rename으로 써서 디스크가 차도 정본을 0바이트로 자르지 않는다(r4 GA1 · GA12). */
function 되살리기(파일, 원본) {
  if (원본 === null) { fs.rmSync(파일, { force: true }); return; }
  if (fs.existsSync(파일) && fs.readFileSync(파일).equals(원본)) return;
  const 임시 = path.join(path.dirname(파일), `.${path.basename(파일)}.restore.${process.pid}.${Date.now()}`);
  try {
    fs.writeFileSync(임시, 원본);
    fs.renameSync(임시, 파일);
  } finally {
    try { fs.rmSync(임시, { force: true }); } catch { /* 숨은 임시 파일만 남는다 */ }
  }
}
/** 글 안의 스테이징 폴더 조각(「.굽기임시-xxxx/」 · 「\\」 · JSON의 「\\\\」)을 지워 편 기준 최종 경로로 보이게 한다(r3 GA7). */
function 스테이징지우기(글, 스테이징) {
  const 이름 = path.basename(스테이징).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return String(글).replace(new RegExp(`${이름}[/\\\\]+`, 'g'), '');
}

/** 굽기는 편마다 하나만 — 굽기.lock(20분 지나면 15분 굽기 시간 넘김으로 보고 회수). → 풀기 함수 또는 null(다른 실행이 굽는 중) (r3 GA2 · GA11) */
const 굽기잠금낡음ms = 20 * 60e3;
const 굽기잠그기 = (편) => 배타잠그기(편, '굽기', 굽기잠금낡음ms);

/** 굽기: 편/굽기.lock 안에서
 *  ① 원고 두 파일의 바이트를 찍고 ② 편 아래 임시 자리에서 굽는다(실패하면 편은 한 바이트도 건드리지 않는다)
 *  ③ 굽는 사이 원고가 바뀌었으면 덮지 않고 멈춘다 ④ 새 원고 둘을 임시 파일에 다 써 둔 뒤 새 out을 들이고 원고는 rename으로만 바꾼다,
 *     바꾸다 터지면 실제로 바뀐 원고와 out만 되돌린다 ⑤ 셋 다 된 뒤에만 굽기 출력을 보이고 옛 out을 지운다(r3 GA1 · GA2 · GA7 · GA8 · GA11 · r4 GA1 · GA4 · GA12). */
function 명령_굽기(o, { 굽개 = 키트굽기 } = {}) {
  let 대상 = path.resolve(o.대상);
  if (fs.existsSync(대상) && fs.statSync(대상).isDirectory()) 대상 = path.join(대상, '데이터.json');
  if (!fs.existsSync(대상)) throw new Error(`데이터.json이 없다: ${대상}`);
  const 편 = path.dirname(대상);
  const data = JSON.parse(fs.readFileSync(대상, 'utf8'));
  const 기본 = { 단계: '굽기', 폴더: 편, 호수: data?.issue };
  const v = 틀.검증(data);
  if (!v.ok) return { 코드: 1, 요약: { ...기본, 결과: '꼴 아님', 까닭: `검증 탈락 ${v.오류.length}건: ${v.오류.slice(0, 3).join(' / ')}`, 오류: v.오류.slice(0, 20) } };
  const html = path.join(편, 'post.html');
  const md = path.join(편, '캡션과전체목록.md');
  const 풀기 = 굽기잠그기(편);
  if (!풀기) return { 코드: 1, 요약: { ...기본, 결과: '실패', 까닭: '이미 굽는 중' } };
  let 스테이징 = '', html임시 = '', md임시 = '';
  try {
    const 시작본 = { html: 바이트읽기(html), md: 바이트읽기(md) };
    const 새html = 틀.html렌더(data, 키트경로(편));
    const 새md = 틀.문서렌더(data);
    let 임시out = '', 구운 = null;
    if (!o.건너뜀굽기) {
      스테이징 = fs.mkdtempSync(path.join(편, '.굽기임시-'));
      const 임시html = path.join(스테이징, 'post.html');
      쓰기(임시html, 틀.html렌더(data, 키트경로(스테이징)));
      const s = 굽개(임시html, path.join(스테이징, 'out'));
      if (s.status !== 0) {
        if (s.stdout) process.stdout.write(String(s.stdout).replace(/^(\s*\{.*\}\s*)$/gm, '  $1'));
        if (s.stderr) process.stderr.write(String(s.stderr));
        // 편 폴더의 post.html · 캡션과전체목록.md · out/(굽는 사이 사람이 고친 것까지)은 그대로다 — 임시 자리만 치운다
        return { 코드: 1, 요약: { ...기본, post: html, 문서: md, 결과: '실패', 되돌림: true, 까닭: `SNS키트굽기 종료 ${s.status ?? s.error?.code ?? '모름'}: ${글(String(s.stderr || s.stdout || '').split(/\r?\n/).filter(Boolean).pop() || '', 160)}` } };
      }
      if (!같은바이트(바이트읽기(html), 시작본.html) || !같은바이트(바이트읽기(md), 시작본.md)) {
        return { 코드: 1, 요약: { ...기본, post: html, 문서: md, 결과: '실패', 까닭: '굽는 사이 원고가 바뀌어 덮어쓰지 않았다 — 확인 후 다시 굽는다' } };
      }
      if (fs.existsSync(path.join(스테이징, 'out'))) {
        임시out = path.join(스테이징, 'out');
        원고경로고치기(path.join(임시out, '검사.json'), 스테이징, { html: 틀.본문해시(새html), md: 틀.본문해시(새md) }, data.issue);
      }
      구운 = { stdout: 스테이징지우기(s.stdout || '', 스테이징), stderr: 스테이징지우기(s.stderr || '', 스테이징) };
    }
    // out을 건드리기 전에 새 원고 두 개를 같은 폴더 임시 파일에 다 써 둔다 — 디스크가 차면 여기서 멈추고 편은 1바이트도 안 바뀐다(r4 GA1)
    const 꼬리 = `${process.pid}.${Date.now()}`;
    html임시 = path.join(편, `.post.tmp.${꼬리}`);
    md임시 = path.join(편, `.md.tmp.${꼬리}`);
    fs.writeFileSync(html임시, 새html);
    fs.writeFileSync(md임시, 새md);
    const 남김 = [손본본남기기(html), 손본본남기기(md)].filter(Boolean);
    const 바꿈 = 임시out ? out바꾸기(편, 임시out) : null;
    let html바꿈 = false, md바꿈 = false;
    try {
      fs.renameSync(html임시, html); html바꿈 = true;
      fs.renameSync(md임시, md); md바꿈 = true;
    } catch (e) {
      // 실제로 바뀐 파일만 되살린다 — 바뀌지 않은 원고는 건드리지 않는다(r4 GA12)
      for (const [f, 원본, 바뀜] of [[html, 시작본.html, html바꿈], [md, 시작본.md, md바꿈]]) {
        if (바뀜) { try { 되살리기(f, 원본); } catch { /* 아래 out 되돌림은 이어 한다 */ } }
      }
      if (바꿈) out되돌리기(편, 바꿈);
      throw e;
    }
    // 변경 감지 · out · 원고 반영이 모두 끝난 뒤에만 최종 경로를 보인다(r4 GA4)
    if (구운?.stdout) process.stdout.write(구운.stdout.replace(/^(\s*\{.*\}\s*)$/gm, '  $1'));
    if (구운?.stderr) process.stderr.write(구운.stderr);
    if (바꿈?.있었음) { try { fs.rmSync(바꿈.이전, { recursive: true, force: true }); } catch { /* 남아도 새 out은 자리에 있다 */ } }
    const 요약 = { ...기본, 결과: '받음', post: html, 문서: md, ...(남김.length ? { 손본본: 남김 } : {}) };
    if (o.건너뜀굽기) return { 코드: 0, 요약: { ...요약, 한줄: `${data.issue}호 post.html · 캡션과전체목록.md 작성 (굽기 건너뜀)`, 굽기: '건너뜀' } };
    return { 코드: 0, 요약: { ...요약, 한줄: `${data.issue}호 8장 굽기 · 검사 통과`, 굽기: '통과', out: path.join(편, 'out') } };
  } finally {
    if (스테이징) { try { fs.rmSync(스테이징, { recursive: true, force: true }); } catch { /* 다음 굽기에 해가 없다 */ } }
    for (const f of [html임시, md임시]) if (f) { try { fs.rmSync(f, { force: true }); } catch { /* 숨은 임시 파일만 남는다 */ } }
    풀기();
  }
}

/** 검사.json의 「원고」가 곧 지울 임시 자리를 가리키지 않게 편의 post.html 경로로 바꾸고(슬래시 · 역슬래시 모두), 구운 원고 두 개의 SHA-256을 적는다. */
function 원고경로고치기(검사파일, 스테이징, 원고해시, 호수) {
  const j = 읽기JSON(검사파일);
  if (!j || typeof j !== 'object' || Array.isArray(j)) return;
  쓰기(검사파일, { ...j, ...(typeof j.원고 === 'string' ? { 원고: 스테이징지우기(j.원고, 스테이징) } : {}), ...(원고해시 ? { 원고해시 } : {}), ...(Number.isInteger(호수) ? { 호수 } : {}) });
}

/** 새로 구운 out을 편/out 자리에 들인다. 옛 out은 .out이전-*로 비켜 두기만 하고 지우지 않는다(원고까지 다 쓴 뒤 지운다).
 *  들이다 터지면 그 자리에서 되살린다. → { 이전, 있었음 } */
function out바꾸기(편, 새out) {
  const 자리 = path.join(편, 'out');
  const 이전 = path.join(편, `.out이전-${process.pid}-${Date.now()}`);
  const 있었음 = fs.existsSync(자리);
  if (있었음) fs.renameSync(자리, 이전);
  try {
    fs.renameSync(새out, 자리);
  } catch (e) {
    if (있었음) fs.renameSync(이전, 자리);
    throw e;
  }
  return { 이전, 있었음 };
}
/** out바꾸기를 되돌린다 — 새 out을 치우고 옛 out을 제자리에. */
function out되돌리기(편, { 이전, 있었음 }) {
  const 자리 = path.join(편, 'out');
  fs.rmSync(자리, { recursive: true, force: true });
  if (있었음) fs.renameSync(이전, 자리);
}

/* ── 4. 전부 · 알림 ──────────────────────────────────────── */

function 알림문(data, 폴더, { 구움 = true } = {}) {
  const 핵심 = data.detailSlides.flatMap((s) => s.models.map((m) => m.name));
  return [
    `[주간 AI 레이더 ${data.issue}호] ${data.weekLabel} 초안이 완성됐습니다.`,
    `발행 예정: ${data.publishDate} 월요일 오전 8시 (@synkbrief, 블로그 synkshift, 스레드)`,
    `전체 ${data.cover.totalCount}종 / 핵심 8종 / ${구움 ? '8장 검사 통과' : '(굽기 건너뜀)'}`,
    '',
    `핵심 8종: ${핵심.join(', ')}`,
    '',
    `확인할 것: 사실(공식 링크) 대조, ${구움 ? `시트 ${path.join(폴더, 'out', '_시트.png')}` : '시트 (굽기 건너뜀)'}`,
    `원고: ${path.join(폴더, 'post.html')}`,
    `캡션과 블로그: ${path.join(폴더, '캡션과전체목록.md')}`,
  ].join('\n');
}

const 알림잠금낡음ms = 10 * 60e3;
const 회수잠금낡음ms = 30e3;
/** 살아 있는 프로세스인가 — 신호 0을 보내 본다(권한 없음 EPERM은 살아 있음, ESRCH 등은 없음). */
function 살아있는PID(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
/** 폴더의 <이름>.lock을 배타로 잡는다(알림 · 굽기가 같이 쓴다). 잠금마다 고유 토큰을 쓰고 풀 때 제 토큰일 때만 지운다(GA5).
 *  낡음ms 지난 잠금 회수는 <이름>.reclaim.lock 안에서 한 실행만 하고, 회수 직전에 낡음을 다시 본다(GA12).
 *  회수 잠금이 30초 넘게 낡았어도 그 주인이 살아 있는 다른 프로세스면 치우지 않는다(r3 GA6).
 *  → 풀기 함수 또는 null(다른 실행이 잡고 있음) */
function 배타잠그기(폴더, 이름, 낡음ms) {
  const 잠금 = path.join(폴더, `${이름}.lock`);
  const 회수잠금 = path.join(폴더, `${이름}.reclaim.lock`);
  fs.mkdirSync(폴더, { recursive: true });
  const 배타열기 = (파일, 값) => {
    let fd;
    try { fd = fs.openSync(파일, 'wx'); } catch (e) { if (e.code === 'EEXIST') return false; throw e; }
    try { fs.writeSync(fd, JSON.stringify(값)); } finally { fs.closeSync(fd); }
    return true;
  };
  const 새토큰 = () => `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const 토큰읽기 = (파일) => 읽기JSON(파일)?.token;
  const 잡기 = () => {
    const token = 새토큰();
    if (!배타열기(잠금, { pid: process.pid, 때: new Date().toISOString(), token })) return null;
    return () => {
      try { if (토큰읽기(잠금) === token) fs.rmSync(잠금, { force: true }); } catch { /* 다음 실행이 낡은 잠금으로 치운다 */ }
    };
  };
  const 낡았나 = (파일, 한도) => { try { return Date.now() - fs.statSync(파일).mtimeMs > 한도; } catch { return null; } };
  const 첫 = 잡기();
  if (첫) return 첫;
  const 낡음 = 낡았나(잠금, 낡음ms);
  if (낡음 === null) return 잡기(); // 그사이 풀렸다
  if (!낡음) return null;
  // 시간이 지났어도 주인 PID가 살아 있으면 아직 쥐고 있는 잠금이다 — 죽은 PID거나 PID 없는 깨진 · 옛 잠금만 회수한다(r4 GA2 · GA7)
  const 주인살아있음 = () => { const 본정보 = 읽기JSON(잠금); return !!(본정보?.pid && 살아있는PID(본정보.pid)); };
  if (주인살아있음()) return null;
  // 회수는 한 실행만 — 회수 잠금이 30초 넘게 낡았고 주인이 살아 있지 않으면(회수하다 죽은 실행) 한 번 치우고 다시 잡는다
  const 회수토큰 = 새토큰();
  let 잡음 = 배타열기(회수잠금, { pid: process.pid, 때: new Date().toISOString(), token: 회수토큰 });
  if (!잡음 && 낡았나(회수잠금, 회수잠금낡음ms)) {
    const 회수정보 = 읽기JSON(회수잠금);
    if (회수정보?.pid && 회수정보.pid !== process.pid && 살아있는PID(회수정보.pid)) return null;
    try { fs.rmSync(회수잠금, { force: true }); } catch { /* 아래에서 다시 본다 */ }
    잡음 = 배타열기(회수잠금, { pid: process.pid, 때: new Date().toISOString(), token: 회수토큰 });
  }
  if (!잡음) return null;
  try {
    // 회수 잠금을 잡은 사이 다른 실행이 이미 회수해 새 잠금을 잡았을 수 있다 — 다시 보고 여전히 낡았을 때만 치운다
    const 다시 = 낡았나(잠금, 낡음ms);
    if (다시 === false) return null;
    if (다시 === true) {
      if (주인살아있음()) return null;
      fs.rmSync(잠금, { force: true });
    }
    return 잡기();
  } finally {
    try { if (토큰읽기(회수잠금) === 회수토큰) fs.rmSync(회수잠금, { force: true }); } catch { /* 30초 뒤 다음 실행이 치운다 */ }
  }
}
/** 편 폴더의 알림.lock(10분 지나면 회수). */
const 알림잠그기 = (폴더) => 배타잠그기(폴더, '알림', 알림잠금낡음ms);

/** 같은 편은 한 번만 보낸다. 굽기를 건너뛰고 보낸 편(구움 false)은 구운 뒤 한 번 더 보낸다(GA4).
 *  표식은 잠금을 잡기 전에 먼저 본다 — 이미 보낸 편은 다른 실행이 잠금을 쥐고 있어도 「이미 보냄」(r3 GA5 · GA10).
 *  → '보냄' | '이미 보냄' | '이미 보내는 중' | '못 보냄: …' */
function 알리기(data, 폴더, { 보내기 = null, 구움 = true } = {}) {
  const 표식 = path.join(폴더, '알림보냄.json');
  // 구움: true가 명시된 표식만 완료 알림으로 본다. 구움 칸이 없는 옛 표식은 실제 굽기(구움: true) 때 완료 알림을 다시 보낸다(GA8)
  const 이미보냄 = () => { const 전 = 읽기JSON(표식); return !!전 && (전.구움 === true || !구움); };
  if (이미보냄()) return '이미 보냄';
  const 풀기 = 알림잠그기(폴더);
  if (!풀기) return 이미보냄() ? '이미 보냄' : '이미 보내는 중'; // 잠금을 못 잡은 사이 다른 실행이 표식을 썼을 수 있다(r4 GA11)
  try {
    if (이미보냄()) return '이미 보냄';
    const 글파일 = path.join(폴더, '알림글.txt');
    쓰기(글파일, 알림문(data, 폴더, { 구움 }));
    let j = null;
    if (보내기) j = 보내기(글파일);
    else {
      const s = spawnSync(process.execPath, [path.join(뿌리, 'tools', 'lib', '헤르메스보내기.js'), '--파일', 글파일], { encoding: 'utf8', windowsHide: true, timeout: 240_000 });
      try { j = JSON.parse(String(s.stdout || '').trim().split(/\r?\n/).filter(Boolean).pop() || ''); } catch { j = { ok: false, error: s.error?.message || s.stderr || `종료 ${s.status}` }; }
    }
    if (j?.ok) { 쓰기(표식, { 때: new Date().toISOString(), 호수: data.issue, note: j.note || '', 구움 }); return '보냄'; }
    return `못 보냄: ${글(String(j?.error || '모름'), 160)}`;
  } finally { 풀기(); }
}

async function 명령_전부(o, 딸린 = {}) {
  const m = await 명령_모으기({ ...o, 출력: '' });
  console.log(JSON.stringify(m.요약));
  const 초 = await 명령_초안({ ...o, 원천: path.join(m.출력, '원천묶음.json'), 지시문만: false, 답: o.답 || '' }, 딸린);
  console.log(JSON.stringify(초.요약));
  if (초.코드 !== 0) return 초;
  const 굽 = 명령_굽기({ 대상: 초.요약.폴더, 건너뜀굽기: o.건너뜀굽기 }, 딸린);
  console.log(JSON.stringify(굽.요약));
  if (굽.코드 !== 0) return { 코드: 1, 요약: { ...굽.요약, 결과: '실패' } };
  const data = 초.data;
  const 구움 = !o.건너뜀굽기;
  const 알림 = o.알림 ? 알리기(data, 초.요약.폴더, { ...딸린, 구움 }) : '안 함';
  // 알림을 못 보냈으면 실패로 끝내 돌리기.js가 30분 뒤 다시 돌게 한다(데이터.json을 그대로 다시 쓰므로 카본을 또 부르지 않는다, GA11)
  // 다른 실행이 보내는 중이어도 실패로 끝내 30분 뒤 다시 본다 — 그 실행이 죽었으면 다음 차례에 보낸다(GA3)
  if (o.알림 && (알림 === '이미 보내는 중' || 알림.startsWith('못 보냄:'))) return { 코드: 1, 요약: { 결과: '실패', 까닭: 알림, 폴더: 초.요약.폴더, 호수: data.issue, 알림 } };
  return { 코드: 0, 요약: { 결과: '받음', 한줄: `${data.issue}호 초안 완성 (전체 ${data.cover.totalCount}종 · 핵심 8종 · ${구움 ? '8장 검사 통과' : '굽기 건너뜀'})`, 폴더: 초.요약.폴더, 호수: data.issue, 알림 } };
}

async function main(argv, 딸린 = {}) {
  let o;
  try { o = 인자(argv); } catch (e) { console.error(e.message); console.log(JSON.stringify({ 결과: '오류', 까닭: e.message })); return 2; }
  let r;
  if (o.명령 === '모으기') r = await 명령_모으기(o);
  else if (o.명령 === '초안') r = await 명령_초안(o, 딸린);
  else if (o.명령 === '굽기') r = 명령_굽기(o, 딸린);
  else r = await 명령_전부(o, 딸린);
  if (o.명령 === '초안' && o.지시문만 && r.지시문) console.log(r.지시문);
  console.log(JSON.stringify(r.요약));
  return r.코드;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => {
    console.error(e.stack || e.message);
    console.log(JSON.stringify({ 결과: '오류', 까닭: 글(e.message, 200) }));
    process.exitCode = 2;
  });
}

module.exports = {
  main, 인자, 회차, 모으기, 원천요약글, JSON꺼내기, 다음호수, 프롬프트, 메타맞추기, 카본부르기, 알림문, 알리기,
  손본본남기기, 돌리기, 바이트모음, 제목같은모델, 단일저장소, 일반제목, 합치기, 알림잠그기, 굽기잠그기, 배타잠그기, 살아있는PID, 배타쓰기, out바꾸기, 원고경로고치기,
  명령_모으기, 명령_초안, 명령_굽기, 명령_전부, 키트경로, 편폴더, 작업폴더, 지시문한도, 웹, 웹최대ms, 웹지시, 웹의뢰글,
};
