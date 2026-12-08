'use strict';
/**
 * synkbrief 주간 AI 레이더 고정 틀(2026-12-08) — 정본 JSON(synk-weekly-ai-radar/v1) 한 벌을 검증하고
 * 8장 캐러셀 post.html과 캡션 · 스레드 · 블로그 정리본 마크다운으로 바꾼다. Node 내장 모듈만 쓴다.
 *
 * 디자인 정본: docs/마케팅/synkbrief_주간AI레이더_20261208/post.html(1호 확정본). 이 파일의 CSS · 마크업을 그대로 옮겼다.
 * 1호를 고치면 여기도 같이 고친다(tests/주간AI레이더.test.js가 1호 데이터로 8장 · 24종을 다시 그려 본다).
 *
 *   const 틀 = require('./tools/lib/주간AI레이더틀.js');
 *   const { ok, 오류 } = 틀.검증(data);
 *   fs.writeFileSync('post.html', 틀.html렌더(data));
 *   fs.writeFileSync('캡션과전체목록.md', 틀.문서렌더(data));
 */

const crypto = require('node:crypto');

const SCHEMA = 'synk-weekly-ai-radar/v1';
/** 굽기가 만든 파일에 남기는 표식(사람이 읽는 안내). 덮어써도 되는지는 이 표식이 아니라 맨 끝 줄의 자기 SHA-256(생성본인가)으로 가른다. */
const 만든표식 = 'tools/주간AI레이더.js 굽기';

/* ── 자기 SHA-256 주석(r3 GA1 · GA8) ─────────────────────────
 * 굽기가 만든 post.html · 캡션과전체목록.md는 맨 끝 줄에 <!-- synk-radar-sha256:<본문 해시> -->를 단다.
 * 본문 해시는 BOM을 떼고 줄끝을 LF로 맞춘 뒤 맨 끝 해시 주석 줄을 뺀 글의 SHA-256이다. 체크아웃의 CRLF · BOM만으로는 「고침」이 되지 않고,
 * 사람이 한 바이트라도 문장을 고치면(생성 표식이 남아 있어도) 해시가 어긋나 생성본이 아니게 된다. */
const 해시주석꼴 = /\n?<!-- synk-radar-sha256:[0-9a-f]{64} -->\s*$/;
const 정규화 = (글) => String(글 ?? '').replace(/^﻿/, '').replace(/\r\n/g, '\n');
/** BOM · CRLF를 맞추고 맨 끝 해시 주석 줄(과 뒤 공백 · 개행)을 뺀 본문의 SHA-256(64자리 hex). */
function 본문해시(글) {
  return crypto.createHash('sha256').update(정규화(글).replace(해시주석꼴, ''), 'utf8').digest('hex');
}
/** 마지막 비어 있지 않은 줄이 정확히 해시 주석이고, 그 해시가 지금 본문 해시와 같을 때만 true(굽기가 만든 그대로). */
function 생성본인가(글) {
  const 줄 = 정규화(글).split('\n').filter((l) => l.trim());
  const m = /^<!-- synk-radar-sha256:([0-9a-f]{64}) -->$/.exec(줄[줄.length - 1] || '');
  return !!m && m[1] === 본문해시(글);
}
/** 본문 끝에 자기 해시 주석 줄을 붙인다. */
const 해시달기 = (본문) => `${본문}\n<!-- synk-radar-sha256:${본문해시(본문)} -->\n`;
const 도식종류 = Object.freeze(['pixel-to-vector', 'focus-shift', 'audio-video-sync', 'speed-compare']);
const 요일표 = ['일', '월', '화', '수', '목', '금', '토'];

/* ── 대외 문구 금칙어 ─────────────────────────────────────── */

const 금칙 = Object.freeze([
  { 이름: '가운뎃점(·)', 꼴: /·/ },
  { 이름: '줄표(—)', 꼴: /—/ },
  // 유니코드 이모지 프로퍼티 전체(\p{Emoji} · Extended_Pictographic) + 국기(지역 지시자) · 키캡(U+20E3) · 변형 선택자(U+FE0F) · 태그(r3 GA15). 단독 ZWJ는 싱할라어 등 문자 결합에도 쓰여 빼고, ZWJ 이모지 시퀀스는 구성 문자로 막는다(r4 GA5)
  // \p{Emoji}에 드는 글자 가운데 숫자 · # · * · 화살표(U+2190~21FF) · ©®™는 글자로 쓰므로 지우고 본다. 지우고 남은 키캡 · 변형 선택자는 그대로 걸린다
  { 이름: '이모지', 꼴: /(?:\p{Emoji}|\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|\u20E3|\uFE0F|[\u{E0020}-\u{E007F}])/u, 앞손질: (s) => s.replace(/[0-9#*←-⇿©®™]/g, '') },
  { 이름: '과잉 해요체', 꼴: /(?:해요|드려요|봐요|줘요|예요|에요)(?:[.!?,]|\s|$)/ },
  { 이름: '억지 순우리말', 꼴: /(?:견줘\s*봐|챙겨\s*드|손에\s*남아|이어\s*붙인\s*강의|쪽\s*안\s*길)/ },
]);

/** 글 하나에 걸린 금칙 이름들. */
function 금칙찾기(글) {
  const s = String(글 ?? '');
  return 금칙.filter((k) => k.꼴.test(k.앞손질 ? k.앞손질(s) : s)).map((k) => k.이름);
}

/** 객체 전체를 돌며 문자열마다 금칙을 본다(url 칸은 뺀다). → ['경로: 금칙 「글」', …] */
function 금칙린트(값, 경로 = '') {
  const 오류 = [];
  const 걷기 = (v, p) => {
    if (typeof v === 'string') {
      for (const 이름 of 금칙찾기(v)) 오류.push(`${p || '(뿌리)'}: ${이름} 「${v.length > 40 ? `${v.slice(0, 40)}…` : v}」`);
    } else if (Array.isArray(v)) v.forEach((x, i) => 걷기(x, `${p}[${i}]`));
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) { if (k !== 'url') 걷기(x, p ? `${p}.${k}` : k); }
    }
  };
  걷기(값, 경로);
  return 오류;
}

/* ── 검증 ─────────────────────────────────────────────────── */

const 객체인가 = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const 글인가 = (v) => typeof v === 'string' && v.trim().length > 0;

function 검증(data) {
  const 오류 = [];
  const 글칸 = (o, 경로, 칸들) => {
    for (const k of 칸들) if (!글인가(o?.[k])) 오류.push(`${경로}.${k}: 빈 글이 아닌 문자열이어야 한다`);
  };
  if (!객체인가(data)) return { ok: false, 오류: ['데이터가 객체가 아니다'] };

  if (data.schema !== SCHEMA) 오류.push(`schema: ${SCHEMA}이어야 한다(받은 값 ${JSON.stringify(data.schema)})`);
  if (!Number.isInteger(data.issue) || data.issue < 1) 오류.push('issue: 1 이상의 정수여야 한다');
  if (!/^\d{4}\.\d{2} W[1-6]$/.test(String(data.weekCode || ''))) 오류.push('weekCode: 「YYYY.MM WN」 꼴이어야 한다');
  if (!글인가(data.weekLabel)) 오류.push('weekLabel: 빈 글이 아닌 문자열이어야 한다');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data.publishDate || '')) || !Number.isFinite(Date.parse(`${data.publishDate}T00:00:00Z`))) 오류.push('publishDate: YYYY-MM-DD 꼴이어야 한다');
  if (!/^\d{4}\.\d{2}\.\d{2}$/.test(String(data.checkedDate || ''))) 오류.push('checkedDate: YYYY.MM.DD 꼴이어야 한다');
  if (!글인가(data.scheduleLabel)) 오류.push('scheduleLabel: 빈 글이 아닌 문자열이어야 한다');

  // channel
  if (!객체인가(data.channel)) 오류.push('channel: 객체여야 한다');
  else 글칸(data.channel, 'channel', ['series', 'handle', 'brand', 'ctaSub', 'ctaMain']);

  // cover
  const cover = data.cover;
  if (!객체인가(cover)) 오류.push('cover: 객체여야 한다');
  else {
    글칸(cover, 'cover', ['kicker', 'totalCaption', 'pickCaption', 'titleLine1', 'titleLine2Highlight', 'titleLine2Rest', 'subLine1', 'subLine2']);
    if (!Number.isInteger(cover.totalCount) || cover.totalCount < 12 || cover.totalCount > 32) 오류.push('cover.totalCount: 12~32 정수여야 한다');
    if (cover.pickCount !== 8) 오류.push('cover.pickCount: 8이어야 한다');
  }

  // mapSlide
  const 지도 = data.mapSlide;
  const 핵심이름 = [];
  let 전체수 = 0;
  if (!객체인가(지도)) 오류.push('mapSlide: 객체여야 한다');
  else {
    글칸(지도, 'mapSlide', ['labelNum', 'labelText', 'title', 'lede', 'sourceNote']);
    const cats = 지도.categories;
    if (!Array.isArray(cats) || cats.length < 3 || cats.length > 6) 오류.push('mapSlide.categories: 3~6개여야 한다');
    const 본이름 = new Set();
    (Array.isArray(cats) ? cats : []).forEach((c, ci) => {
      const p = `mapSlide.categories[${ci}]`;
      if (!객체인가(c)) { 오류.push(`${p}: 객체여야 한다`); return; }
      if (!글인가(c.name)) 오류.push(`${p}.name: 빈 글이 아닌 문자열이어야 한다`);
      if (!Array.isArray(c.models) || !c.models.length) { 오류.push(`${p}.models: 한 개 이상이어야 한다`); return; }
      c.models.forEach((m, mi) => {
        const q = `${p}.models[${mi}]`;
        if (!객체인가(m)) { 오류.push(`${q}: 객체여야 한다`); return; }
        전체수 += 1;
        글칸(m, q, ['name', 'dev', 'access', 'summary']);
        if (typeof m.featured !== 'boolean') 오류.push(`${q}.featured: true 또는 false여야 한다`);
        if (!/^https?:\/\/\S+$/.test(String(m.url || ''))) 오류.push(`${q}.url: http(s) 주소여야 한다`);
        if (글인가(m.name)) {
          if (본이름.has(m.name)) 오류.push(`${q}.name: 「${m.name}」이 지도에 두 번 있다`);
          본이름.add(m.name);
          if (m.featured === true) 핵심이름.push(m.name);
        }
      });
    });
    if (객체인가(cover) && Number.isInteger(cover.totalCount) && 전체수 !== cover.totalCount) 오류.push(`mapSlide 모델 합계 ${전체수} ≠ cover.totalCount ${cover.totalCount}`);
    if (전체수 < 12 || 전체수 > 32) 오류.push(`mapSlide 모델 합계 ${전체수}: 12~32개여야 한다`);
    if (핵심이름.length !== 8) 오류.push(`mapSlide featured 모델 ${핵심이름.length}개: 정확히 8개여야 한다`);
    if (객체인가(cover) && cover.pickCount !== 핵심이름.length) 오류.push(`mapSlide featured ${핵심이름.length}개 ≠ cover.pickCount ${cover.pickCount}`);
  }

  // detailSlides
  const 상세 = data.detailSlides;
  const 상세이름 = [];
  if (!Array.isArray(상세) || 상세.length !== 4) 오류.push('detailSlides: 정확히 4장이어야 한다');
  (Array.isArray(상세) ? 상세 : []).forEach((s, si) => {
    const p = `detailSlides[${si}]`;
    if (!객체인가(s)) { 오류.push(`${p}: 객체여야 한다`); return; }
    글칸(s, p, ['name', 'labelNum', 'labelText']);
    if (!Array.isArray(s.titleLines) || s.titleLines.length < 1 || s.titleLines.length > 2 || !s.titleLines.every(글인가)) 오류.push(`${p}.titleLines: 글 1~2줄이어야 한다`);
    if (!Array.isArray(s.models) || s.models.length !== 2) { 오류.push(`${p}.models: 정확히 2개여야 한다`); return; }
    s.models.forEach((m, mi) => {
      const q = `${p}.models[${mi}]`;
      if (!객체인가(m)) { 오류.push(`${q}: 객체여야 한다`); return; }
      글칸(m, q, ['name', 'dev', 'badge', 'summary', 'useCase']);
      if (typeof m.devKo !== 'boolean') 오류.push(`${q}.devKo: true 또는 false여야 한다`);
      if (글인가(m.name)) 상세이름.push(m.name);
      const st = m.strip;
      if (!객체인가(st)) { 오류.push(`${q}.strip: 객체여야 한다`); return; }
      if (st.kind === 'metrics') {
        for (const side of ['left', 'right']) {
          if (!객체인가(st[side])) { 오류.push(`${q}.strip.${side}: 객체여야 한다`); continue; }
          글칸(st[side], `${q}.strip.${side}`, ['value', 'label']);
        }
      } else if (st.kind === 'diagram') {
        if (!도식종류.includes(st.diagramType)) 오류.push(`${q}.strip.diagramType: ${도식종류.join(' | ')} 가운데 하나여야 한다`);
        글칸(st, `${q}.strip`, ['headline', 'caption']);
      } else 오류.push(`${q}.strip.kind: 'metrics' 또는 'diagram'이어야 한다`);
    });
  });
  if (Array.isArray(상세) && 상세.length === 4) {
    const 셈 = (arr) => arr.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());
    const 겹 = [...셈(상세이름)].filter(([, n]) => n > 1).map(([x]) => x);
    if (겹.length) 오류.push(`detailSlides 모델 중복: ${겹.join(', ')}`);
    const 핵심 = new Set(핵심이름), 상 = new Set(상세이름);
    const 빠짐 = 핵심이름.filter((x) => !상.has(x));
    const 남음 = 상세이름.filter((x) => !핵심.has(x));
    if (빠짐.length) 오류.push(`detailSlides에 없는 featured 모델: ${빠짐.join(', ')}`);
    if (남음.length) 오류.push(`mapSlide featured가 아닌 detailSlides 모델: ${남음.join(', ')}`);
    if (상세이름.length !== 8) 오류.push(`detailSlides 모델 ${상세이름.length}개: 정확히 8개여야 한다`);
  }

  // weeklyCheck
  const wc = data.weeklyCheck;
  if (!객체인가(wc)) 오류.push('weeklyCheck: 객체여야 한다');
  else {
    글칸(wc, 'weeklyCheck', ['labelNum', 'labelText', 'title', 'thisWeekHeading', 'nextWeekHeading', 'note']);
    for (const k of ['thisWeek', 'nextWeek']) {
      if (!Array.isArray(wc[k]) || wc[k].length !== 2) { 오류.push(`weeklyCheck.${k}: 정확히 2개여야 한다`); continue; }
      wc[k].forEach((it, i) => (객체인가(it) ? 글칸(it, `weeklyCheck.${k}[${i}]`, ['title', 'badge', 'body']) : 오류.push(`weeklyCheck.${k}[${i}]: 객체여야 한다`)));
    }
  }

  // closing · caption · threads · blogIntro
  if (!객체인가(data.closing)) 오류.push('closing: 객체여야 한다');
  else 글칸(data.closing, 'closing', ['titleLine1', 'titleLine2Highlight', 'subLine1', 'subLine2', 'actionLine', 'shareLine']);
  const cap = data.caption;
  if (!객체인가(cap)) 오류.push('caption: 객체여야 한다');
  else {
    글칸(cap, 'caption', ['intro', 'outro']);
    if (!Array.isArray(cap.hashtags) || cap.hashtags.length < 1 || cap.hashtags.length > 5) 오류.push('caption.hashtags: 1~5개여야 한다');
    else cap.hashtags.forEach((h, i) => { if (!/^#\S+$/.test(String(h || ''))) 오류.push(`caption.hashtags[${i}]: 「#낱말」 꼴이어야 한다`); });
  }
  if (!Array.isArray(data.threads) || data.threads.length < 1 || data.threads.length > 6 || !data.threads.every(글인가)) 오류.push('threads: 글 1~6개여야 한다');
  if (!글인가(data.blogIntro)) 오류.push('blogIntro: 빈 글이 아닌 문자열이어야 한다');

  오류.push(...금칙린트(data));
  return { ok: 오류.length === 0, 오류 };
}

/* ── HTML ─────────────────────────────────────────────────── */

const 이스케이프 = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/** 글자 →만 1호처럼 그린 화살표 자리로 바꾼다(복사 · 낭독용 원문은 그대로). */
const 화살표글 = (s) => 이스케이프(s).replace(/→/g, '<span class="r-arw">→</span>');
const 줄들 = (lines) => (lines.length > 1 ? lines.map((l) => `<span class="ln">${이스케이프(l)}</span>`).join('') : 이스케이프(lines[0]));
const 주석 = (s) => String(s ?? '').replace(/-{2,}/g, '-').replace(/[<>]/g, '');
const 두자리 = (n) => String(n).padStart(2, '0');

const CSS = `  body{margin:0;background:#d9dbe0;display:flex;flex-direction:column;gap:40px;padding:40px;align-items:flex-start}

  /* 이 편에만 쓰는 배치. 색 역할은 brief 테마 고정값만 쓴다 */
  .k-slide{--ink:#0a0a0a;--ink-2:#3a3f47;--meta:#5b616e;--hair:#dfe3e9;--lapis:#3d6bc9;--lapis-ink:#24448c;--butter:#ffebb0}
  .k-slide.k-field.k-corners{--corner-inset:52px}
  .k-field .k-logo-tag{box-shadow:none;border-radius:12px}
  .k-paper .k-in{top:172px;bottom:154px}
  .k-paper .k-label{font:700 26px/1.3 var(--k-sans);letter-spacing:-.01em;color:var(--lapis-ink)}
  .k-paper .k-label .num{font-family:var(--k-mono);font-weight:500;margin-right:8px}
  .k-paper .k-foot .k-handle{font-size:26px}
  .r-title{margin:14px 0 0;font:800 58px/1.18 var(--k-sans);letter-spacing:-.04em;color:var(--ink);text-wrap:balance}
  .r-hl{color:var(--butter)}

  /* 01 표지 */
  .r-cover{top:186px;bottom:214px;justify-content:space-between}
  .r-cover-top{display:flex;flex-direction:column}
  .r-cover .k-label{font-size:28px;letter-spacing:.08em;color:rgba(255,255,255,.86)}
  .r-nums{display:grid;grid-template-columns:352px 176px 1fr;margin-top:44px}
  .r-nums .n{font:700 1px/1 var(--k-latin);font-variant-numeric:tabular-nums;letter-spacing:-.05em;align-self:end}
  .r-nums .n24{font-size:268px;line-height:.74;color:rgba(255,255,255,.42)}
  .r-nums .n8{font-size:440px;line-height:.74;color:var(--butter)}
  .r-nums .arr{align-self:end;margin-bottom:72px;width:132px;height:36px}
  .r-nums .cap{margin-top:42px;padding-top:18px;border-top:1px solid rgba(255,255,255,.42);font:600 26px/1.3 var(--k-sans);letter-spacing:-.01em;color:rgba(255,255,255,.86)}
  .r-nums .cap.on{color:var(--butter)}
  .r-cover-bot{padding-bottom:14px}
  .r-cover-title{margin:0;font:800 78px/1.14 var(--k-sans);letter-spacing:-.045em;color:#fff}
  .r-cover-sub{margin:28px 0 0;font:600 34px/1.45 var(--k-sans);letter-spacing:-.02em;color:rgba(255,255,255,.86)}

  /* 02 전체 지도 — 핵심 8종만 청금석 강조, 나머지는 배경 없는 에디토리얼 인덱스 */
  .r-lede{margin:16px 0 0;font:500 26px/1.42 var(--k-sans);letter-spacing:-.01em;color:var(--ink-2)}
  .r-map{margin:34px 0 0;padding:0;list-style:none;border-bottom:1px solid var(--hair)}
  .r-map li{padding:22px 0 24px;border-top:1px solid var(--hair)}
  .r-map h3{margin:0;font:800 26px/1.3 var(--k-sans);letter-spacing:-.02em;color:var(--ink)}
  .r-map h3 .c{font:500 24px/1 var(--k-mono);color:var(--meta);letter-spacing:0;margin-left:4px}
  .r-tags{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin-top:14px}
  .r-tag{display:inline-block;padding:4px 0;background:none;color:#2c313a;font:600 24px/1.25 var(--k-sans);letter-spacing:-.02em;white-space:nowrap}
  .r-tag.on{padding:5px 12px 6px;border-radius:6px;background:var(--lapis-ink);color:#fff;font-weight:700}
  .r-src{margin:24px 0 0;font:500 24px/1.4 var(--k-sans);color:var(--meta)}

  /* 03~06 핵심 모델 — 회색 상자 대신 1px 헤어라인 에디토리얼 데이터 바 + 좌측 주수치 위계 */
  .r-models{flex:1;display:flex;flex-direction:column;justify-content:space-evenly;margin-top:26px}
  .r-m+.r-m{padding-top:44px;border-top:1px solid var(--hair)}
  .r-m-top{display:flex;align-items:baseline;gap:18px}
  .r-m-top h3{margin:0;font:800 46px/1.15 var(--k-sans);letter-spacing:-.035em;color:var(--ink);white-space:nowrap}
  .r-m-top .dev{font:500 25px/1.2 var(--k-mono);color:var(--meta);white-space:nowrap}
  .r-m-top .dev.ko{font:600 25px/1.2 var(--k-sans);letter-spacing:-.01em}
  .r-badge{margin-left:auto;align-self:center;padding:5px 12px 6px;border-radius:6px;background:#ebf1fc;color:var(--lapis-ink);font:700 24px/1.2 var(--k-sans);letter-spacing:-.01em;white-space:nowrap}
  .r-strip{display:grid;grid-template-columns:1.05fr 1fr;margin-top:22px;padding:22px 0;border-top:1px solid var(--hair);border-bottom:1px solid var(--hair);background:none}
  .r-strip>div{display:flex;flex-direction:column;gap:6px;min-width:0}
  .r-strip>div+div{padding-left:30px;border-left:1px solid var(--hair)}
  .r-strip b{font:800 34px/1.15 var(--k-sans);letter-spacing:-.03em;font-variant-numeric:tabular-nums;color:var(--ink)}
  .r-strip>div:first-child b{font-size:44px;color:var(--lapis-ink)}
  .r-strip span{font:600 24px/1.3 var(--k-sans);letter-spacing:-.01em;color:#4f535a}
  /* 글자 →는 원문 그대로 두고(복사·낭독용), 서체의 꺾쇠 모양 대신 같은 자리에 화살표를 그린다 */
  .r-strip b .r-arw{display:inline-block;width:1.1em;margin:0 .06em;font:inherit;color:transparent;text-align:center;vertical-align:-.06em;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 42 24' fill='none' stroke='%230a0a0a' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 12H38M28 3L38 12L28 21'/%3E%3C/svg%3E") center/100% auto no-repeat}
  .r-strip.dia{grid-template-columns:auto 1fr;align-items:center}
  .r-strip.dia svg{display:block;width:276px;height:84px}
  .r-strip.dia>div+div{padding-left:32px}
  .r-strip.dia>div+div b{font-size:38px;color:var(--ink)}
  .r-sum{margin:24px 0 0;font:700 30px/1.38 var(--k-sans);letter-spacing:-.025em;color:var(--ink)}
  .r-use{display:flex;align-items:baseline;gap:16px;margin:14px 0 0}
  .r-use b{flex:none;font:800 24px/1.42 var(--k-sans);color:var(--lapis-ink)}
  .r-use span{font:500 26px/1.42 var(--k-sans);letter-spacing:-.015em;color:var(--ink-2)}

  /* 07 주간 체크 — 장식선 최소화한 에디토리얼 브리핑 */
  .r-sec{margin:0;font:800 26px/1.3 var(--k-sans);letter-spacing:-.02em;color:var(--lapis-ink)}
  .r-now{margin-top:34px}
  .r-now .r-sec{margin-bottom:14px}
  .r-it{padding:18px 0 20px;border-top:1px solid var(--hair)}
  .r-it:first-of-type{border-top:2px solid var(--lapis)}
  .r-it-top{display:flex;align-items:center;gap:16px}
  .r-it-top h3{margin:0;font:800 32px/1.25 var(--k-sans);letter-spacing:-.03em;color:var(--ink)}
  .r-it-top .r-badge{margin-left:auto}
  .r-it p{margin:8px 0 0;font:500 26px/1.42 var(--k-sans);letter-spacing:-.015em;color:#2d323b}
  .r-next{margin-top:26px;padding:24px 28px 26px;border-radius:10px;background:#f4f7fc}
  .r-next .r-sec{margin-bottom:14px}
  .r-nx+.r-nx{margin-top:18px;padding-top:18px;border-top:1px solid #dce4f2}
  .r-nx .r-it-top .r-badge{background:#fff}
  .r-nx p{margin:8px 0 0;font:500 26px/1.42 var(--k-sans);letter-spacing:-.015em;color:#2d323b}
  .r-note{margin:24px 0 0;font:500 24px/1.4 var(--k-sans);color:var(--meta)}

  /* 08 끝 */
  .r-end{top:186px;bottom:214px;justify-content:center}
  .r-end .k-label{font:700 28px/1.3 var(--k-sans);letter-spacing:-.01em;color:rgba(255,255,255,.88)}
  .r-end-title{margin:24px 0 0;font:800 96px/1.1 var(--k-sans);letter-spacing:-.05em;color:#fff}
  .r-end-sub{margin:30px 0 0;font:600 34px/1.45 var(--k-sans);letter-spacing:-.02em;color:rgba(255,255,255,.86)}
  .r-cta{display:inline-flex;align-self:flex-start;align-items:center;gap:22px;margin-top:52px;padding:24px 32px;border-radius:14px;background:#fff;color:var(--ink)}
  .r-cta-txt{display:flex;flex-direction:column;gap:4px}
  .r-cta-sub{font:700 24px/1.2 var(--k-sans);letter-spacing:-.01em;color:var(--lapis-ink)}
  .r-cta-main{font:800 34px/1.2 var(--k-sans);letter-spacing:-.025em;color:var(--ink)}
  .r-cta svg{flex:none;width:30px;height:30px}
  .r-act{margin:40px 0 0;font:700 30px/1.4 var(--k-sans);letter-spacing:-.02em;color:#fff}
  .r-share{margin:12px 0 0;font:500 28px/1.4 var(--k-sans);letter-spacing:-.015em;color:rgba(255,255,255,.86)}`;

/* 미니 도식 넷. 1호 팔레트(청금석 #24448c · 회청 #94a3b8 · 옅은 청 #ebf1fc)만 쓰고, 글자 없는 순수 도형이다.
 * pixel-to-vector · focus-shift는 1호 확정본의 도형 그대로다. */
const 도식 = Object.freeze({
  'pixel-to-vector': `<svg viewBox="0 0 270 82" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <!-- 픽셀 블록: 계단처럼 끊긴 곡선 -->
              <g fill="#94a3b8" stroke="none">
                <rect x="4" y="54" width="16" height="16" rx="2"/><rect x="22" y="38" width="16" height="16" rx="2"/>
                <rect x="40" y="22" width="16" height="16" rx="2"/><rect x="58" y="22" width="16" height="16" rx="2"/>
                <rect x="76" y="38" width="16" height="16" rx="2"/><rect x="94" y="54" width="16" height="16" rx="2"/>
              </g>
              <path d="M124 46H150M141 37L150 46L141 55" stroke="#94a3b8"/>
              <!-- 벡터: 매끈한 베지어 곡선과 핸들 -->
              <path d="M168 66C176 18 250 18 258 66" stroke="#24448c"/>
              <path d="M168 66L176 18M258 66L250 18" stroke="#94a3b8" stroke-width="1.5"/>
              <circle cx="176" cy="18" r="4.5" fill="#fff" stroke="#24448c"/><circle cx="250" cy="18" r="4.5" fill="#fff" stroke="#24448c"/>
              <rect x="162.5" y="60.5" width="11" height="11" rx="1.5" fill="#24448c" stroke="none"/><rect x="252.5" y="60.5" width="11" height="11" rx="1.5" fill="#24448c" stroke="none"/>
            </svg>`,
  'focus-shift': `<svg viewBox="0 0 276 84" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <!-- 왼쪽 컷: 앞 피사체(산/원) 선명 + 뒤 피사체 점선 흐림 -->
              <rect x="4" y="6" width="104" height="72" rx="6" stroke="#24448c"/>
              <path d="M52 60L72 34L94 60" stroke="#94a3b8" stroke-dasharray="3 4"/>
              <circle cx="80" cy="24" r="7" stroke="#94a3b8" stroke-dasharray="3 4"/>
              <circle cx="34" cy="48" r="14" fill="#ebf1fc" stroke="#24448c"/>
              <path d="M16 36V30H22M46 30H52V36M16 60V66H22M46 66H52V60" stroke="#24448c" stroke-width="2"/>
              <!-- 중앙 초점 전환 화살표 -->
              <path d="M120 42H156M128 34L120 42L128 50M148 34L156 42L148 50" stroke="#24448c"/>
              <!-- 오른쪽 컷: 앞 피사체 점선 흐림 + 뒤 피사체 선명 초점 -->
              <rect x="168" y="6" width="104" height="72" rx="6" stroke="#24448c"/>
              <circle cx="198" cy="48" r="14" stroke="#94a3b8" stroke-dasharray="3 4"/>
              <path d="M216 60L236 34L258 60Z" fill="#ebf1fc" stroke="#24448c"/>
              <circle cx="244" cy="24" r="7" fill="#ebf1fc" stroke="#24448c"/>
              <path d="M214 24V18H220M256 18H262V24M214 58V64H220M256 64H262V58" stroke="#24448c" stroke-width="2"/>
            </svg>`,
  'audio-video-sync': `<svg viewBox="0 0 276 84" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <!-- 위 트랙: 영상 컷 네 칸 -->
              <rect x="4" y="6" width="268" height="30" rx="6" fill="#ebf1fc" stroke="#24448c"/>
              <path d="M71 6V36M138 6V36M205 6V36" stroke="#24448c"/>
              <!-- 아래 트랙: 소리 파형 -->
              <path d="M12 59V65M24 56V68M36 50V74M48 58V66M60 52V72M72 60V64M84 54V70M96 48V76M108 56V68M120 60V64M156 60V64M168 54V70M180 50V74M192 58V66M204 52V72M216 56V68M228 60V64M240 54V70M252 58V66M264 59V65" stroke="#94a3b8"/>
              <path d="M132 50V74M144 50V74" stroke="#24448c"/>
              <!-- 가운데 동기선: 영상과 소리가 같은 자리에 맞물린다 -->
              <path d="M138 2V82" stroke="#24448c"/>
            </svg>`,
  'speed-compare': `<svg viewBox="0 0 276 84" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <!-- 위: 이전 처리 시간(긴 막대) -->
              <rect x="4" y="12" width="268" height="20" rx="10" fill="#ebf1fc" stroke="#94a3b8"/>
              <!-- 아래: 새 처리 시간(짧은 막대)과 빨라짐 꺾쇠 -->
              <rect x="4" y="52" width="104" height="20" rx="10" fill="#24448c" stroke="#24448c"/>
              <path d="M126 52L136 62L126 72M146 52L156 62L146 72" stroke="#24448c"/>
            </svg>`,
});

function 머리(data, 번호) {
  return `<div class="k-head"><b>${이스케이프(data.channel.series)}</b><span class="k-count">${번호}</span></div>`;
}
const 발 = (data) => `<div class="k-foot"><span class="k-handle">${이스케이프(data.channel.handle)}</span><span>${이스케이프(data.channel.brand)}</span></div>`;
const 로고발 = (data, logoPath) => `<div class="k-foot"><span class="k-logo-tag"><img class="k-logo" src="${이스케이프(logoPath)}" alt="${이스케이프(data.channel.brand)}"></span><span class="k-handle">${이스케이프(data.channel.handle)}</span></div>`;

/** 표지 숫자 자릿수가 1호(전체 2자리 · 핵심 1자리)와 다르면 같은 칸 폭에 맞게 글자 크기만 줄인다. */
function 숫자모양(n, 기준자리, 기준크기) {
  const 자리 = String(n).length;
  return 자리 > 기준자리 ? ` style="font-size:${Math.floor((기준크기 * 기준자리) / 자리)}px"` : '';
}

function 표지(data, logoPath) {
  const c = data.cover;
  return `<!-- 01 표지 -->
<section class="k-slide k-field k-corners" data-fmt="feed34" data-name="표지">
  ${머리(data, 이스케이프(data.weekCode))}
  <div class="k-in r-cover">
    <div class="r-cover-top">
      <p class="k-label">${이스케이프(c.kicker)}</p>
      <div class="r-nums">
        <span class="n n24"${숫자모양(c.totalCount, 2, 268)}>${이스케이프(c.totalCount)}</span>
        <svg class="arr" viewBox="0 0 132 36" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 18H128M112 3L128 18L112 33"/></svg>
        <span class="n n8"${숫자모양(c.pickCount, 1, 440)}>${이스케이프(c.pickCount)}</span>
        <span class="cap">${이스케이프(c.totalCaption)}</span>
        <span class="cap" aria-hidden="true"></span>
        <span class="cap on">${이스케이프(c.pickCaption)}</span>
      </div>
    </div>
    <div class="r-cover-bot">
      <h1 class="r-cover-title"><span class="ln">${이스케이프(c.titleLine1)}</span><span class="ln"><span class="r-hl">${이스케이프(c.titleLine2Highlight)}</span> ${이스케이프(c.titleLine2Rest)}</span></h1>
      <p class="r-cover-sub"><span class="ln">${이스케이프(c.subLine1)}</span><span class="ln">${이스케이프(c.subLine2)}</span></p>
    </div>
  </div>
  ${로고발(data, logoPath)}
</section>`;
}

function 지도장(data) {
  const m = data.mapSlide;
  const 줄 = m.categories.map((c) => `      <li><h3>${이스케이프(c.name)} <span class="c">(${c.models.length})</span></h3>
        <div class="r-tags">${c.models.map((x) => `<span class="r-tag${x.featured ? ' on' : ''}">${이스케이프(x.name)}</span>`).join('')}</div></li>`).join('\n');
  return `<!-- 02 전체 지도 -->
<section class="k-slide k-paper" data-fmt="feed34" data-name="전체지도">
  ${머리(data, '02 / 08')}
  <div class="k-in">
    <p class="k-label"><span class="num">${이스케이프(m.labelNum)}</span>${이스케이프(m.labelText)}</p>
    <h2 class="r-title">${이스케이프(m.title)}</h2>
    <p class="r-lede">${이스케이프(m.lede)}</p>
    <ul class="r-map">
${줄}
    </ul>
    <p class="r-src">${이스케이프(m.sourceNote)}</p>
  </div>
  ${발(data)}
</section>`;
}

function 띠(st) {
  if (st.kind === 'diagram') {
    return `<div class="r-strip dia">
          <div>
            ${도식[st.diagramType]}
          </div>
          <div><b>${화살표글(st.headline)}</b><span>${이스케이프(st.caption)}</span></div>
        </div>`;
  }
  return `<div class="r-strip"><div><b>${이스케이프(st.left.value)}</b><span>${이스케이프(st.left.label)}</span></div><div><b>${이스케이프(st.right.value)}</b><span>${이스케이프(st.right.label)}</span></div></div>`;
}

function 상세장(data, s, i) {
  const 번호 = 두자리(i + 3);
  const 모델 = s.models.map((m) => `      <article class="r-m">
        <div class="r-m-top"><h3>${이스케이프(m.name)}</h3><span class="dev${m.devKo ? ' ko' : ''}">${이스케이프(m.dev)}</span><span class="r-badge">${이스케이프(m.badge)}</span></div>
        ${띠(m.strip)}
        <p class="r-sum">${이스케이프(m.summary)}</p>
        <p class="r-use"><b>활용</b><span>${이스케이프(m.useCase)}</span></p>
      </article>`).join('\n');
  return `<!-- ${번호} ${주석(s.labelText)} -->
<section class="k-slide k-paper" data-fmt="feed34" data-name="${이스케이프(s.name)}">
  ${머리(data, `${번호} / 08`)}
  <div class="k-in">
    <p class="k-label"><span class="num">${이스케이프(s.labelNum)}</span>${이스케이프(s.labelText)}</p>
    <h2 class="r-title">${줄들(s.titleLines)}</h2>
    <div class="r-models">
${모델}
    </div>
  </div>
  ${발(data)}
</section>`;
}

function 주간장(data) {
  const w = data.weeklyCheck;
  const 항목 = (it, cls) => `      <div class="${cls}">
        <div class="r-it-top"><h3>${이스케이프(it.title)}</h3><span class="r-badge">${이스케이프(it.badge)}</span></div>
        <p>${이스케이프(it.body)}</p>
      </div>`;
  return `<!-- 07 이번 주와 다음 주 -->
<section class="k-slide k-paper" data-fmt="feed34" data-name="주간체크">
  ${머리(data, '07 / 08')}
  <div class="k-in">
    <p class="k-label"><span class="num">${이스케이프(w.labelNum)}</span>${이스케이프(w.labelText)}</p>
    <h2 class="r-title">${이스케이프(w.title)}</h2>
    <div class="r-now">
      <h3 class="r-sec">${이스케이프(w.thisWeekHeading)}</h3>
${w.thisWeek.map((it) => 항목(it, 'r-it')).join('\n')}
    </div>
    <div class="r-next">
      <h3 class="r-sec">${이스케이프(w.nextWeekHeading)}</h3>
${w.nextWeek.map((it) => 항목(it, 'r-nx')).join('\n')}
    </div>
    <p class="r-note">${이스케이프(w.note)}</p>
  </div>
  ${발(data)}
</section>`;
}

function 끝장(data, logoPath) {
  const c = data.closing;
  return `<!-- 08 끝 -->
<section class="k-slide k-field k-corners" data-fmt="feed34" data-name="끝">
  ${머리(data, '08 / 08')}
  <div class="k-in r-end">
    <p class="k-label">${이스케이프(data.scheduleLabel)}</p>
    <h2 class="r-end-title"><span class="ln">${이스케이프(c.titleLine1)}</span><span class="ln r-hl">${이스케이프(c.titleLine2Highlight)}</span></h2>
    <p class="r-end-sub"><span class="ln">${이스케이프(c.subLine1)}</span><span class="ln">${이스케이프(c.subLine2)}</span></p>
    <div class="r-cta"><div class="r-cta-txt"><span class="r-cta-sub">${이스케이프(data.channel.ctaSub)}</span><span class="r-cta-main">${이스케이프(data.channel.ctaMain)}</span></div><svg viewBox="0 0 30 30" fill="none" stroke="#3d6bc9" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15H26M17 6L26 15L17 24"/></svg></div>
    <p class="r-act">${이스케이프(c.actionLine)}</p>
    <p class="r-share">${이스케이프(c.shareLine)}</p>
  </div>
  ${로고발(data, logoPath)}
</section>`;
}

function html렌더(data, { kitCssPath = '../../디자인/SNS키트/kit.css', logoPath = '../../디자인/SNS키트/assets/logo-shift.webp' } = {}) {
  const v = 검증(data);
  if (!v.ok) throw new Error(`주간 AI 레이더 데이터가 틀에 맞지 않는다:\n- ${v.오류.join('\n- ')}`);
  const 장들 = [
    표지(data, logoPath),
    지도장(data),
    ...data.detailSlides.map((s, i) => 상세장(data, s, i)),
    주간장(data),
    끝장(data, logoPath),
  ];
  return 해시달기(`<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="generator" content="${만든표식}">
<title>${이스케이프(data.channel.series)} 주간 AI 레이더 ${data.issue}호 (${이스케이프(data.weekCode)}) 캐러셀</title>
<link rel="stylesheet" href="${이스케이프(kitCssPath)}">
<style>
${CSS}
</style>
</head>
<body data-acc="brief">

${장들.join('\n\n')}

</body>
</html>
`);
}

/* ── 마크다운(캡션 · 스레드 · 블로그) ─────────────────────── */

function 날짜글(checkedDate) {
  const m = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(String(checkedDate || ''));
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : String(checkedDate || '');
}

function 문서렌더(data) {
  const v = 검증(data);
  if (!v.ok) throw new Error(`주간 AI 레이더 데이터가 틀에 맞지 않는다:\n- ${v.오류.join('\n- ')}`);
  const 전체 = data.cover.totalCount;
  const 핵심 = data.detailSlides.flatMap((s) => s.models);
  const 나머지 = 전체 - 핵심.length;
  const 줄 = [];
  줄.push(`# ${data.channel.series.replace(/\s*뉴스$/, '')} 주간 AI 레이더 ${data.issue}호 (${data.weekLabel}) 캡션과 ${전체}개 전체 정리본`, '');
  줄.push(`> 발행 예정: ${data.publishDate} (${data.scheduleLabel}) / 확인 기준: ${data.checkedDate}`);
  줄.push(`> 이 문서는 데이터.json(${SCHEMA})에서 ${만든표식}가 만들었습니다. 고칠 때는 데이터.json을 고치고 다시 굽습니다.`, '', '---', '');

  // 1. 인스타그램 캡션
  줄.push(`## 1. 인스타그램 캡션 (\`${data.channel.handle}\`)`, '');
  줄.push(data.caption.intro, '');
  줄.push(`이번 주 꼭 볼 핵심 ${핵심.length}종`);
  핵심.forEach((m, i) => 줄.push(`${i + 1}. ${m.name} (${m.dev}) : ${m.summary}`));
  줄.push('', data.caption.outro, '');
  줄.push(data.caption.hashtags.join(' '), '');
  줄.push(`*(해시태그 ${data.caption.hashtags.length}개, 5개 상한 준수)*`, '', '---', '');

  // 2. 스레드
  줄.push('## 2. 스레드 요약 타래', '');
  data.threads.forEach((t, i) => { 줄.push(`**${i + 1}번 글**`, t, ''); });
  줄.push('---', '');

  // 3. 블로그
  줄.push(`## 3. 네이버 블로그 도착지 원고 (${data.channel.ctaMain}, ${전체}개 전체 정리본)`, '');
  줄.push('### 제목');
  줄.push(`[주간 AI 레이더 ${data.issue}호] 지난주 새 AI 모델 ${전체}개 총정리, 실무에 바로 쓰는 핵심 ${핵심.length}종과 이번 주 일정 (${data.weekLabel})`, '');
  줄.push('### 도입', data.blogIntro, '');
  let n = 0;
  data.mapSlide.categories.forEach((c, ci) => {
    줄.push(`### ${ci + 1}. ${c.name.split(/\s*\/\s*/).join(', ')} (${c.models.length}종)`);
    for (const m of c.models) {
      n += 1;
      const 들 = ' '.repeat(String(n).length + 2);
      줄.push(`${n}. **${m.name} (${m.dev} / ${m.access})**${m.featured ? ' (핵심)' : ''}`);
      줄.push(`${들}${m.summary}`);
      줄.push(`${들}공식 링크: ${m.url}`);
    }
    줄.push('');
  });
  줄.push(`### 이번 주와 다음 주 체크포인트 (${날짜글(data.checkedDate)} 기준)`);
  for (const it of data.weeklyCheck.thisWeek) 줄.push(`- **이번 주 / ${it.title} (${it.badge}):** ${it.body}`);
  for (const it of data.weeklyCheck.nextWeek) 줄.push(`- **다음 주 이후 / ${it.title} (${it.badge}):** ${it.body}`);
  줄.push('', `소개하지 못한 나머지 ${나머지}종까지 포함한 전체 목록입니다. ${data.scheduleLabel}에 다음 호를 정리합니다.`, '');
  return 해시달기(줄.join('\n'));
}

/* ── 날짜 ─────────────────────────────────────────────────── */

const 서울날 = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const 날더하기 = (날짜, 일) => new Date(Date.parse(`${날짜}T00:00:00Z`) + 일 * 864e5).toISOString().slice(0, 10);
const 요일번호 = (날짜) => new Date(Date.parse(`${날짜}T12:00:00+09:00`)).getUTCDay();

/** 한국 시각 기준 발행 월요일: 일요일 → 다음 날, 월요일 → 당일, 화~토 → 다가오는 월요일. → 'YYYY-MM-DD' */
function 발행월요일(기준날짜Ms = Date.now()) {
  const 날 = 서울날(기준날짜Ms);
  const d = 요일번호(날);
  return 날더하기(날, d === 1 ? 0 : (8 - d) % 7 || 7);
}

/** 발행일(보통 월요일) → { weekCode: 'YYYY.MM WN', weekLabel: 'YYYY년 M월 N주차', thisWeekRange: 'M월 D일 ~ D일', 월요일, 지난주: { 시작, 끝 } }
 *  주차는 그 날이 든 주의 월요일이 그 달 몇 번째 월요일인지다(2026-12-08 화 → 12-07 월 → 1주차, 12-14 → 2주차). */
function 주차정보(월요일날짜Str) {
  const 날 = String(월요일날짜Str || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(날) || !Number.isFinite(Date.parse(`${날}T00:00:00Z`))) throw new Error(`날짜 꼴이 아니다: ${날}`);
  const d = 요일번호(날);
  const 월요일 = 날더하기(날, -((d + 6) % 7));
  const [y, m, dd] = 월요일.split('-').map(Number);
  const N = Math.floor((dd - 1) / 7) + 1;
  const 끝 = 날더하기(날, 6);
  const [, m1, d1] = 날.split('-').map(Number);
  const [, m2, d2] = 끝.split('-').map(Number);
  return {
    weekCode: `${y}.${String(m).padStart(2, '0')} W${N}`,
    weekLabel: `${y}년 ${m}월 ${N}주차`,
    thisWeekRange: m1 === m2 ? `${m1}월 ${d1}일 ~ ${d2}일` : `${m1}월 ${d1}일 ~ ${m2}월 ${d2}일`,
    월요일,
    지난주: { 시작: 날더하기(월요일, -7), 끝: 날더하기(월요일, -1) },
  };
}

module.exports = {
  SCHEMA, 만든표식, 본문해시, 생성본인가, 도식종류, 요일표, 금칙찾기, 금칙린트, 검증, 이스케이프, html렌더, 문서렌더, 발행월요일, 주차정보, 날더하기, 서울날, 요일번호, 숫자모양,
};
