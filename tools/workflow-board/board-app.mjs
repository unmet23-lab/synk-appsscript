import { createWorkflowBoardAdapter } from './solio-adapter.mjs';

/* 솔리오 「워크플로우」 방의 계기판 화면(2026-12-03 다시 지음, 시안 가 「멈춘 것부터」, 유호님 「가로 넣어줘」).
   맨 위 큰 문장이 멈춘 예약을 말하고, 그 아래 「지금 볼 일」, 단계마다 한 줄, 도구와 모델 용량, 시스템 건강이 이어진다.
   탭은 넷(한눈에, 모든 예약, 도구와 모델, 쉬운 설명)이다. 시안과 까닭: docs/디자인/솔리오_워크플로우계기판_20261203/README.md
   - 도구 줄(탭, 찾기, 쉬운 설명, 다시 읽기)은 index.html에 한 번만 있고 다시 그리지 않는다. 한글을 치는 동안 찾기 칸이 바뀌면 조합이 끊긴다
   - 자료 통로는 solio-adapter.mjs 하나다(솔리오 앱, 로컬 서버, 저장된 HTML). 오프라인 내보내기(tools/워크플로우계기판.js)가 이 파일을
     함수 안에 그대로 넣으므로 모듈 밖 문법(import.meta, 맨 위 await)을 쓰지 않는다 */

const $ = (sel) => document.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const arr = (v) => (Array.isArray(v) ? v : []);

// 오프라인 HTML 내보내기용 내장 JSON 읽기
try {
  const inlineEl = document.getElementById('inline-snapshot');
  if (inlineEl && inlineEl.textContent && inlineEl.textContent.trim() !== 'null') {
    window.__WORKFLOW_BOARD_SNAPSHOT__ = JSON.parse(inlineEl.textContent);
  }
} catch { /* ignore */ }

const adapter = createWorkflowBoardAdapter(window);

/* ── 주기 글 풀기 ── 스캐너가 주는 주기 글(cron, systemd, RRULE, 한글 글)을 셀 수 있는 꼴로. 시안 짓기.js의 parseSchedule과 같다 */
const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const KDOW = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
const pad = (n) => String(n).padStart(2, '0');
function expand(f, lo, hi) {
  const out = new Set();
  for (const part of f.split(',')) {
    let m;
    if (part === '*') for (let i = lo; i <= hi; i++) out.add(i);
    else if ((m = /^\*\/(\d+)$/.exec(part))) for (let i = lo; i <= hi; i += Math.max(1, +m[1])) out.add(i);
    else if ((m = /^(\d+)-(\d+)(?:\/(\d+))?$/.exec(part))) for (let i = +m[1]; i <= +m[2]; i += Math.max(1, +(m[3] || 1))) out.add(i);
    else if (/^\d+$/.test(part)) out.add(+part);
    else return null;
  }
  return [...out].sort((a, b) => a - b);
}
function parseSchedule(raw, name) {
  const s = String(raw || '').replace(/\*\*/g, '').trim();
  /* Windows 예약은 주기 글이 「Windows 예약 주기」뿐이고 이름 앞 【매일 22:10, 09:10】에 실제 주기가 있다 */
  if (/Windows 예약 주기/.test(s)) {
    const b = /^\s*[【[]([^】\]]+)[】\]]/.exec(String(name || ''));
    const r = b ? parseSchedule(b[1]) : null;
    return r && r.kind !== 'event' ? r : { kind: 'unknown' };
  }
  let m;
  if (/꺼 둠/.test(s)) return { kind: 'off' };
  if ((m = /^([\d*/,-]+)\s+([\d*/,-]+)\s+([\d*/,-]+)\s+([\d*/,-]+)\s+([\d*/,-]+)(\s|$)/.exec(s))) {
    const mins = expand(m[1], 0, 59), hours = expand(m[2], 0, 23);
    if (!mins || !hours || m[3] !== '*' || m[4] !== '*') return { kind: 'unknown' };
    const days = m[5] === '*' ? null : expand(m[5], 0, 7);
    if (m[5] !== '*' && !(days && days.length)) return { kind: 'unknown' };
    const dow = days ? [...new Set(days.map((d) => d % 7))].sort((a, b) => a - b) : null;
    return { kind: 'times', mins: hours.flatMap((h) => mins.map((x) => h * 60 + x)), dow };
  }
  if ((m = /^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+)?\*-\*-\*\s+(\d{1,2}):(\d{2})/.exec(s))) return { kind: 'times', mins: [+m[2] * 60 + +m[3]], dow: m[1] ? [DOW[m[1]]] : null };
  if ((m = /FREQ=MINUTELY;INTERVAL=(\d+)/.exec(s))) return { kind: 'every', min: Math.max(1, +m[1]) };
  if ((m = /FREQ=HOURLY;INTERVAL=(\d+)/.exec(s))) return { kind: 'every', min: Math.max(1, +m[1]) * 60 };
  if ((m = /^every\s+(\d+)m\b/.exec(s))) return { kind: 'every', min: Math.max(1, +m[1]) };
  if ((m = /^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}):(\d{2})/.exec(s))) return { kind: 'once', at: `${m[1]} ${pad(m[2])}:${m[3]}` };
  if ((m = /^(?:매주\s*)?([월화수목금토일])(?:요일)?\s+(\d{1,2}):(\d{2})/.exec(s))) return { kind: 'times', mins: [+m[2] * 60 + +m[3]], dow: [KDOW[m[1]]] };
  if ((m = /(\d+)일마다/.exec(s))) return { kind: 'every', min: Math.max(1, +m[1]) * 1440 };
  if (/이틀에 한 번/.test(s)) return { kind: 'every', min: 2880 };
  if (/^매일/.test(s)) { const t = [...s.replace(/\(.*$/, '').matchAll(/(\d{1,2}):(\d{2})/g)].map((x) => +x[1] * 60 + +x[2]); if (t.length) return { kind: 'times', mins: t, dow: null }; }
  if ((m = /^(\d+)분(마다|\()/.exec(s))) return { kind: 'every', min: Math.max(1, +m[1]) };
  if ((m = /^(\d+)시간(마다|\(|$)/.exec(s))) return { kind: 'every', min: Math.max(1, +m[1]) * 60 };
  return { kind: 'event' };
}

/* ── 때 ── 자료의 때는 모두 한국 시각 「YYYY-MM-DD HH:MM」이다. 분 단위 수로 바꿔 셈한다 */
const toMin = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s || ''); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) / 60000 : null; };
const kstNow = () => Math.floor((Date.now() + 9 * 3600000) / 60000);
let NOW = kstNow();
const hm = (min) => { const d = new Date(min * 60000); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const day = (min) => Math.floor(min / 1440);
const md = (min) => { const d = new Date(min * 60000); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
function whenLabel(t) {
  if (t == null) return '';
  const dd = day(NOW) - day(t);
  return dd <= 0 ? hm(t) : dd === 1 ? `어제 ${hm(t)}` : md(t);
}
function stampLabel(t) {
  if (t == null) return '';
  const dd = day(NOW) - day(t);
  return dd <= 0 ? hm(t) : dd === 1 ? `어제 ${hm(t)}` : `${md(t)} ${hm(t)}`;
}
function whenSpoken(t) {
  if (t == null) return '';
  const d = new Date(t * 60000), h = d.getUTCHours(), m = d.getUTCMinutes();
  const part = h < 6 ? '새벽' : h < 12 ? '오전' : h < 18 ? '오후' : '밤';
  const hh = h % 12 === 0 ? 12 : h % 12;
  const dd = day(NOW) - day(t);
  const dayWord = dd === 0 ? '오늘' : dd === 1 ? '어제' : dd === -1 ? '내일' : md(t);
  return `${dayWord} ${part} ${hh}시${m ? ` ${m}분` : ''}`;
}

/* ── 상태 ── */
const state = {
  snapshot: null, tab: 'flow', q: '', roles: true,
  stageA: null, st: 'all', actor: 'all', stage: 'all', grp: 'gh', sub: 'all',
  side: null, sideFrom: null, busy: false,
};

/* ── 자료 다듬기 ── 항목 객체에는 칸을 더하지 않는다(WeakMap). 주기 풀이와 찾기용 소문자 합본은 받을 때 한 번만 만든다 */
const spMap = new WeakMap();
const hayMap = new WeakMap();
const clean = (s) => String(s || '').replace(/\*\*/g, '').trim();
const hayOf = (fields) => fields.map((f) => String(f || '')).join('\u0000').toLowerCase();
const wfFields = (w) => [w.name, w.actorLabel, w.stageLabel, w.shortRole, w.description, w.model, w.codePath, w.sourceTag, clean(w.schedule)];
const assetFields = (a) => [a.name, a.category, a.task, a.shortRole, a.kindLabel, a.sourceDisplay, a.localPathDisplay];

function prepare(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('계기판 자료를 읽지 못했습니다.');
  const snap = {
    ...raw,
    summary: raw.summary && typeof raw.summary === 'object' ? raw.summary : {},
    rsi: raw.rsi && typeof raw.rsi === 'object' ? raw.rsi : {},
    stages: arr(raw.stages).filter((s) => s && typeof s === 'object').slice().sort((a, b) => (a.order || 0) - (b.order || 0)),
    actors: arr(raw.actors).filter((a) => a && typeof a === 'object'),
    workflows: arr(raw.workflows).filter((w) => w && typeof w === 'object'),
    githubAssets: arr(raw.githubAssets).filter((a) => a && typeof a === 'object'),
    huggingfaceAssets: arr(raw.huggingfaceAssets).filter((a) => a && typeof a === 'object'),
    hfTaskBreakdown: arr(raw.hfTaskBreakdown).filter((r) => r && typeof r === 'object'),
  };
  for (const w of snap.workflows) {
    spMap.set(w, parseSchedule(w.schedule, w.name));
    hayMap.set(w, hayOf(wfFields(w)));
  }
  for (const a of [...snap.githubAssets, ...snap.huggingfaceAssets]) hayMap.set(a, hayOf(assetFields(a)));
  return snap;
}
const spOf = (w) => spMap.get(w) || { kind: 'event' };
const match = (item, q) => !q || (hayMap.get(item) || '').includes(q);
const needle = () => state.q.trim().toLowerCase();

const STATUS = { active: '가동 중', running: '가동 중', attention: '확인 필요', paused: '꺼 둠', one_off: '한 번만' };
const isOn = (w) => w.status === 'active' || w.status === 'running';
const stCls = (w) => (w.status === 'attention' ? 'bad' : w.status === 'paused' ? 'off' : w.status === 'one_off' ? '' : 'on');
const lit = (w) => w.status !== 'paused';
const byRecent = (a, b) => (b.status === 'attention') - (a.status === 'attention') || (toMin(b.lastRun) ?? -1) - (toMin(a.lastRun) ?? -1) || String(a.name).localeCompare(String(b.name), 'ko');
/* 이름 앞에 붙은 【매일 19:30】 같은 주기 꼬리는 일정 칸이 따로 말하므로 뗀다 */
const NAME_SCHED = /^\s*[【[]([^】\]]*(?:\d{1,2}:\d{2}|마다|매일|매주)[^】\]]*)[】\]]\s*/;
const nm = (w) => clean(w.name).replace(NAME_SCHED, '') || clean(w.name) || '이름 없는 예약';
/* 하는 일 칸에 실행 파일 경로만 들어 있는 예약은 줄에서 비운다(옆 칸의 「자리」가 보인다) */
const roleOf = (w) => { const r = clean(w.shortRole); return /^[A-Za-z]:\\|^\//.test(r) ? '' : r; };
/* 받침이 있으면 이, 없으면 가 */
const ga = (t) => { const s = String(t), c = s.charCodeAt(s.length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '이' : '가'; };
/* 처음 보는 사람도 알게: 멈춘 예약은 하는 일을 먼저 말하고 이름은 괄호에 둔다. 오류 번호는 옆 칸에만 */
const doing = (w) => { const r = roleOf(w); if (!r) return ''; return /(등록|실행|확인|수집|동기화|정리|점검|감시|발행|게시|백업|생성|갱신|기록|알림|처리|분류|판정|조사)$/.test(r) ? `${r}하는 일` : ''; };
const whoFailed = (w) => { const d = doing(w); return d ? `${esc(d)}(<em>${esc(nm(w))}</em>)이` : `<em>${esc(nm(w))}</em>${ga(nm(w))}`; };
const resultWord = (w) => (w.status === 'attention' ? `실패${w.lastResult ? `(${w.lastResult})` : ''}` : (w.lastResult || '기록 있음'));
const DOWK = '일월화수목금토';
function sched(w) {
  const sp = spOf(w);
  if (sp.kind === 'every') { const m = sp.min; return m % 1440 === 0 ? (m === 1440 ? '하루에 한 번' : `${m / 1440}일마다`) : m % 60 === 0 ? `${m / 60}시간마다` : `${m}분마다`; }
  if (sp.kind === 'times') {
    const ms = [...new Set(sp.mins)].sort((a, b) => a - b);
    const step = ms.length > 2 ? ms[1] - ms[0] : 0;
    const even = step && ms.every((v, i) => !i || v - ms[i - 1] === step) && ms.length * step === 1440;
    const at = even ? (step % 60 ? `${step}분마다` : `${step / 60}시간마다`) : ms.length > 3 ? `하루 ${ms.length}번` : ms.map(hm).join(', ');
    if (!sp.dow) return even || ms.length > 3 ? at : `매일 ${at}`;
    return `${sp.dow.map((d) => DOWK[d]).join(', ')}요일 ${at}`;
  }
  if (sp.kind === 'once') { const t = toMin(sp.at); return t == null ? '한 번' : `${md(t)} ${hm(t)} 한 번`; }
  if (sp.kind === 'unknown') return 'Windows 예약표대로';
  if (sp.kind === 'off') return '정해진 때 없음';
  return clean(w.schedule).split(/[(,]/)[0].replace(/\s*\/\s*/g, ' 또는 ').trim() || '일이 생길 때';
}
/* 창 안에서 그 예약이 돌 때(분). 다음 실행을 셀 때만 쓴다 */
function planned(w, from, to) {
  const sp = spOf(w); const out = [];
  if (!lit(w)) return out;
  if (sp.kind === 'every') {
    const a = toMin(w.lastRun); if (a == null) return out;
    const step = sp.min; const k = Math.ceil((from - a) / step);
    for (let t = a + k * step; t <= to && out.length < 400; t += step) out.push(t);
  } else if (sp.kind === 'times') {
    for (let d = day(from); d <= day(to); d++) {
      const dow = new Date(d * 86400000).getUTCDay();
      if (sp.dow && !sp.dow.includes(dow)) continue;
      for (const m of sp.mins) { const t = d * 1440 + m; if (t >= from && t <= to) out.push(t); }
    }
    out.sort((a, b) => a - b);
  } else if (sp.kind === 'once') {
    const t = toMin(sp.at); if (t != null && t >= from && t <= to) out.push(t);
  }
  return out;
}
function nextRun(w) { const p = planned(w, NOW + 1, NOW + 2880); return p.length ? p[0] : null; }
const gb = (b) => (b >= 1e9 ? `${(b / 1073741824).toFixed(2)} GB` : `${Math.round(b / 1048576)} MB`);

/* ── 공통 부품 ── */
function seg(id, items, cur, label, sm) {
  return `<div class="seg${sm ? ' sm' : ''}" id="${id}" role="tablist" aria-label="${esc(label)}"><span class="jelly" aria-hidden="true"></span>${items.map((it) => `<button type="button" role="tab" data-k="${esc(it.k)}" aria-selected="${it.k === cur}">${esc(it.label)}${it.n != null ? `<small>${it.n}</small>` : ''}</button>`).join('')}</div>`;
}
/* 젤리는 화면을 다시 그려도 앞 자리에서 새 자리로 옮겨 간다. 처음 서는 젤리는 움직이지 않고 바로 선다 */
const lastJelly = {};
function placeJelly(el) {
  if (!el) return;
  const j = el.querySelector('.jelly'), b = el.querySelector('button[aria-selected="true"]');
  if (!j || !b || !b.offsetWidth) return;
  const to = { left: b.offsetLeft, top: b.offsetTop, width: b.offsetWidth };
  const set = (p) => { j.style.left = `${p.left}px`; j.style.top = `${p.top}px`; j.style.width = `${p.width}px`; };
  if (!j.style.width) { j.style.transition = 'none'; set(lastJelly[el.id] || to); void j.offsetWidth; j.style.transition = ''; }
  set(to); lastJelly[el.id] = to;
}
const SEGS = ['#tabs', '#grp', '#f-st', '#f-sub'];
const placeAll = () => SEGS.forEach((s) => placeJelly($(s)));

function wfLine(w, opt = {}) {
  const D = state.snapshot;
  const ac = D.actors.find((a) => a.id === w.actor), role = roleOf(w);
  return `<li><button type="button" class="ln${opt.big ? ' big' : ''}" data-wf="${esc(w.id)}">
    <span class="w">${esc(whenLabel(toMin(w.lastRun)) || '—')}</span>
    <span class="t">${opt.tag ? `<span class="tag${w.status === 'attention' ? ' bad' : ''}">${esc(opt.tag)}</span>` : ''}${esc(opt.title || nm(w))}${state.roles && role && !opt.big ? `<small>${esc(role)}</small>` : ''}</span>
    <span class="m" title="${esc(clean(w.schedule))}"><b>${esc(sched(w))}</b><small>${esc(ac ? ac.name : w.actorLabel)}</small></span>
    ${opt.go ? `<span class="go btn">${esc(opt.go)}</span>` : `<span class="s ${stCls(w)}">${esc(STATUS[w.status] || w.statusLabel || '')}</span>`}
  </button></li>`;
}
function barRow(n, v, small, bytes, max, top) {
  return `<div class="br${top ? ' top' : ''}"><span class="n">${esc(n)}</span><span class="bb"><i style="--v:${Math.max(2, Math.round(bytes / Math.max(1, max) * 100))}%"></i></span><span class="v">${esc(v)}${small ? `<small>${esc(small)}</small>` : ''}</span></div>`;
}
const ghBytes = (D) => D.githubAssets.filter((a) => a.kind !== 'own-repo').reduce((s, a) => s + (a.sizeBytes || 0), 0);
const hfBytes = (D) => (Number.isFinite(D.summary.hfTotalBytes) ? D.summary.hfTotalBytes : D.huggingfaceAssets.reduce((s, a) => s + (a.sizeBytes || 0), 0));
/* 「꺼 둔 6개와 한 번만 도는 7개는 쉬는 중입니다」. 없는 쪽은 말하지 않는다 */
function resting(paused, once) {
  const parts = [];
  if (paused) parts.push(`꺼 둔 ${paused}개`);
  if (once) parts.push(`한 번만 도는 ${once}개`);
  return parts.length ? `${parts.join('와 ')}는 쉬는 중입니다.` : '';
}

/* ── 한눈에: 멈춘 것부터 ── 솔리오 알림함 · 구독 방 그대로. 맨 위 한 문장이 멈춘 것을 말하고, 그 아래 단계마다 한 줄 */
function viewFlow(D) {
  const W = D.workflows, S = D.stages;
  const attention = W.filter((w) => w.status === 'attention').sort(byRecent);
  const att = attention[0];
  const on = W.filter(isOn).length, paused = W.filter((w) => w.status === 'paused').length, once = W.filter((w) => w.status === 'one_off').length;
  const rest = resting(paused, once);
  const onLine = rest ? `가동 중인 ${on}개는 제때 돌고 있고, ${rest}` : `가동 중인 ${on}개는 제때 돌고 있습니다.`;
  let say;
  if (!W.length) say = `아직 찾은 예약이 없습니다.<span class="then">이 PC의 Windows 예약, 헤르메스, Claude와 GPT 예약을 찾지 못했습니다. 잠시 뒤 다시 읽어 보세요.</span>`;
  else if (att) {
    const when = whenSpoken(toMin(att.lastRun));
    say = `예약 ${W.length}개 중 ${attention.length}개가 멈췄습니다.<span class="then">${attention.length > 1 ? '가장 최근에는 ' : ''}${whoFailed(att)} ${when ? `${esc(when)}에 ` : ''}<span class="bad">실패</span>했습니다. ${onLine}</span>`;
  } else say = `예약 ${W.length}개 가운데 멈춘 것이 없습니다.<span class="then">${onLine}</span>`;

  const stageOf = (id) => S.find((s) => s.id === id);
  const stageTag = (w) => { const s = stageOf(w.stage); return s ? `${s.order}단계 ${s.shortName || s.name}, 확인 필요` : '확인 필요'; };
  const open = state.stageA;
  const stageRows = S.map((s) => {
    const list = W.filter((w) => w.stage === s.id).sort(byRecent);
    const bad = list.some((w) => w.status === 'attention');
    const last = list.map((w) => toMin(w.lastRun)).filter((v) => v != null).sort((a, b) => b - a)[0];
    const allEvent = list.length > 0 && list.every((w) => spOf(w).kind === 'event');
    const ex = open === s.id;
    const count = Number.isFinite(s.count) ? s.count : list.length, active = Number.isFinite(s.activeCount) ? s.activeCount : list.filter(isOn).length;
    return `<button type="button" class="row${bad ? ' hot' : ''}" data-stage-a="${esc(s.id)}" aria-expanded="${ex}">
        <span class="nm">${esc(s.name)}${state.roles && s.role ? `<small>${esc(s.role)}</small>` : ''}</span>
        <span class="gauge"><i style="--v:${Math.round(active / Math.max(1, count) * 100)}%"></i></span>
        <span class="val">${active}<small> / ${count}</small></span>
        <span class="when${bad ? ' bad' : ''}">${bad ? '멈춘 것 있음' : last != null ? `마지막 ${esc(whenLabel(last))}` : allEvent ? '일이 생길 때 돎' : '실행 기록 없음'}</span>
        <span class="chev" aria-hidden="true"></span>
      </button>${ex ? `<div class="fold"><ul class="list">${list.length ? list.slice(0, 8).map((w) => wfLine(w)).join('') : '<li class="empty">이 단계에는 아직 예약이 없습니다.</li>'}${list.length > 8 ? `<li><button type="button" class="ln more-ln" data-jump-stage="${esc(s.id)}"><span class="w"></span><span class="t">이 단계 예약 ${list.length}개 모두 보기 ›</span></button></li>` : ''}</ul></div>` : ''}`;
  }).join('');

  const gh = ghBytes(D), hf = hfBytes(D), max = Math.max(gh, hf);
  const r = D.rsi.connected ? D.rsi.metrics : null;
  const doc = r && arr(r.bloatedDocs)[0];
  const pct = (v) => (v == null ? '집계 중' : `${v}%`);
  const body = `
    ${att ? `<h2 class="h">지금 볼 일 <small>${attention.length}</small></h2>
      <ul class="list">${attention.map((w) => wfLine(w, { big: true, tag: stageTag(w), title: `${nm(w)}${ga(nm(w))} 실패했습니다.`, go: '기록 보기' })).join('')}</ul>` : ''}
    <h2 class="h">단계마다 <small>가동 중 / 전체</small></h2>
    <div class="stg">${stageRows || '<p class="empty" style="grid-column:1 / -1">단계 자료가 없습니다.</p>'}</div>
    <h2 class="h">도구와 모델 <small>이 PC에 받아 둔 것</small><button type="button" class="quiet more" data-tab="assets">모두 보기</button></h2>
    <div class="bars">
      ${barRow('GitHub 도구', D.summary.githubTotalSizeLabel || gb(gh), `${D.githubAssets.length}개`, gh, max, gh >= hf)}
      ${barRow('허깅페이스와 로컬 모델', D.summary.hfTotalSizeLabel || gb(hf), `${D.huggingfaceAssets.length}개`, hf, max, hf > gh)}
    </div>
    ${r ? `<h2 class="h">시스템 건강 ${D.rsi.snapshotDate ? `<small>${esc(D.rsi.snapshotDate)} 기준</small>` : ''}</h2>
    <div class="diag">
      <div class="dl"><span>지침 문서 무게</span><b>${arr(r.bloatedDocs).length}개</b><span>${doc ? `${esc(doc.경로 || '문서 하나')}가 ${doc.상한비율 ? `상한의 ${esc(doc.상한비율)}%입니다.` : '상한을 넘었습니다.'}` : '상한에 닿은 문서가 없습니다.'}</span></div>
      <div class="dl"><span>첫 판 통과율</span><b>${esc(pct(r.firstPassRate))}</b><span>취향 적중 ${esc(pct(r.tasteHitRate))}, 수집 점검 ${esc(r.collectionIssues ?? 0)}건</span></div>
      <div class="dl"><span>다시 한 검수</span><b>${esc(r.repeatedReviews ?? 0)}건</b><span>자동으로 고칠 수 있는 곳 ${esc(r.autoFixCandidates ?? 0)}곳, 다시 짤 곳 ${arr(r.redesignCandidates).length}건</span></div>
    </div>` : ''}`;
  return { say, body };
}

/* ── 모든 예약 ── */
function viewAll(D) {
  const W = D.workflows, q = needle();
  const okSt = (w, k) => (k === 'on' ? isOn(w) : k === 'bad' ? w.status === 'attention' : k === 'paused' ? w.status === 'paused' : k === 'once' ? w.status === 'one_off' : true);
  const rows = W.filter((w) => okSt(w, state.st) && (state.actor === 'all' || w.actor === state.actor) && (state.stage === 'all' || w.stage === state.stage) && match(w, q)).sort(byRecent);
  const c = (k) => W.filter((w) => okSt(w, k)).length;
  const say = `예약 ${W.length}개${q ? ` 중 「${esc(state.q.trim())}」 ${rows.length}개` : ''}<span class="then">가동 중 ${c('on')}개, 확인 필요 <span class="${c('bad') ? 'bad' : ''}">${c('bad')}개</span>, 꺼 둔 것 ${c('paused')}개, 한 번만 도는 것 ${c('once')}개입니다. 줄을 누르면 하는 일과 기록이 열립니다.</span>`;
  const body = `
    <div class="picks">
      ${seg('f-st', [{ k: 'all', label: '모두', n: W.length }, { k: 'bad', label: '확인 필요', n: c('bad') }, { k: 'on', label: '가동 중', n: c('on') }, { k: 'paused', label: '꺼 둠', n: c('paused') }, { k: 'once', label: '한 번만', n: c('once') }], state.st, '상태', true)}
      <label><span class="sr">맡은 쪽</span><select id="f-actor"><option value="all">맡은 쪽 모두</option>${D.actors.map((a) => `<option value="${esc(a.id)}"${state.actor === a.id ? ' selected' : ''}>${esc(a.name)} ${esc(a.count ?? '')}</option>`).join('')}</select></label>
      <label><span class="sr">단계</span><select id="f-stage"><option value="all">단계 모두</option>${D.stages.map((s) => `<option value="${esc(s.id)}"${state.stage === s.id ? ' selected' : ''}>${esc(s.order)} ${esc(s.name)} ${esc(s.count ?? '')}</option>`).join('')}</select></label>
    </div>
    <ul class="list ruled" style="margin-top:8px">${rows.length ? rows.map((w) => wfLine(w)).join('') : '<li class="empty">맞는 예약이 없습니다. 찾는 말을 지우거나 고른 칸을 「모두」로 바꿔 보세요.</li>'}</ul>`;
  return { say, body };
}

/* ── 도구와 모델 ── */
const GH_SUB = [['all', '모두'], ['external-tool', '외부 도구'], ['comfy-node', 'ComfyUI 노드'], ['skill', '스킬과 플러그인'], ['own-skill', '자작 스킬'], ['own-repo', '내 저장소']];
const HF_SUB = [['all', '모두'], ['hf-model', '허깅페이스 모델'], ['hf-space', '스페이스'], ['lora-model', '로컬 가중치'], ['ollama', 'Ollama']];
const subOk = (a, k) => k === 'all' || (k === 'skill' ? (a.kind === 'external-skill' || a.kind === 'plugin') : a.kind === k);
function viewAssets(D) {
  const q = needle();
  const gh = state.grp === 'gh';
  const pool = gh ? D.githubAssets : D.huggingfaceAssets;
  const subs = (gh ? GH_SUB : HF_SUB).map(([k, l]) => ({ k, label: l, n: pool.filter((a) => subOk(a, k)).length })).filter((x) => x.k === 'all' || x.n);
  const sub = subs.some((x) => x.k === state.sub) ? state.sub : 'all';
  const rows = pool.filter((a) => subOk(a, sub) && match(a, q)).sort((a, b) => (b.sizeBytes || 0) - (a.sizeBytes || 0));
  const total = ghBytes(D) + hfBytes(D);
  const tb = D.hfTaskBreakdown, max = tb[0]?.bytes || 1;
  const count = D.githubAssets.length + D.huggingfaceAssets.length;
  const say = `도구와 모델 ${count}개가 ${gb(total)}를 씁니다.<span class="then">GitHub 도구 ${D.githubAssets.length}개(${esc(D.summary.githubTotalSizeLabel || gb(ghBytes(D)))})와 허깅페이스, 로컬 모델 ${D.huggingfaceAssets.length}개(${esc(D.summary.hfTotalSizeLabel || gb(hfBytes(D)))})입니다. 예약에서 쓰지 않는 큰 것부터 지우면 공간이 가장 많이 납니다.</span>`;
  const body = `
    ${gh || !tb.length ? '' : `<h2 class="h">모델이 쓰는 공간 <small>같은 파일은 한 번만 셉니다</small></h2><div class="bars">${tb.map((r, i) => `<div class="br${i === 0 ? ' top' : ''}"><span class="n">${esc(r.task)}</span><span class="bb"><i style="--v:${Math.max(2, Math.round((r.bytes || 0) / max * 100))}%"></i></span><span class="v">${esc(r.sizeLabel)}</span></div>`).join('')}</div>`}
    <h2 class="h bare">${seg('grp', [{ k: 'gh', label: 'GitHub 도구', n: D.githubAssets.length }, { k: 'hf', label: '허깅페이스와 로컬 모델', n: D.huggingfaceAssets.length }], state.grp, '자산 묶음')}</h2>
    <div class="picks">${seg('f-sub', subs, sub, '갈래', true)}</div>
    <ul class="list ruled">${rows.length ? rows.map((a) => `<li><button type="button" class="ln" data-asset="${esc(a.id)}">
      <span class="w">${esc(a.sizeBytes > 0 ? a.sizeLabel : '—')}</span>
      <span class="t">${esc(a.name)}${state.roles && a.shortRole ? `<small>${esc(a.shortRole)}</small>` : ''}</span>
      <span class="m">${esc(gh ? a.category : a.task)}</span>
      <span class="s ${a.usedInWorkflow ? 'on' : 'off'}">${a.usedInWorkflow ? '예약에서 씀' : '쓰지 않음'}</span>
    </button></li>`).join('') : '<li class="empty">맞는 도구나 모델이 없습니다.</li>'}</ul>`;
  return { say, body };
}

/* ── 쉬운 설명 ── */
const GUIDE = [
  ['모으기는 자동으로', '맨땅에서 만들지 말고 시장 자료부터 모읍니다', '인기 영상, X 반응, 디자인 사이트, 새 오픈소스를 정해진 시간에 모아 두면 AI가 뻔한 틀 대신 이미 통한 소재로 일합니다.'],
  ['AI 비용 나누기', '반복은 AI 없이, 어려운 판단만 비싼 모델에', '파일 정리, 디스크 확인, 서버 상태 같은 반복은 스크립트와 Windows 예약으로 돌려 0원으로 묶고, AI는 기획과 검수에만 씁니다.'],
  ['교차 검수', '만든 AI와 검사하는 AI를 다른 회사로', 'Claude가 만든 것은 GPT나 Gemini가 보고, 개인정보 유출이나 파일 크기 폭주는 코드로 된 관문이 막아야 혼자 두어도 사고가 나지 않습니다.'],
  ['도구 정리와 자가개선', '쓰는 것과 실험용을 나누고 지침 군살을 뺍니다', 'GitHub 도구와 모델을 실제로 쓰는 것과 시험용으로 나눠 두고, 지침이 길어지면 시스템 건강 숫자를 보고 낡은 규칙을 덜어 냅니다.'],
];
function viewGuide(D) {
  const say = `혼자서도 팀처럼 일하게 만드는 네 단계<span class="then">이 계기판의 예약 ${D.workflows.length}개가 모두 이 순서 위에 있습니다. 위에서부터 차례로 갖추면 됩니다.</span>`;
  const body = `
    <h2 class="h">순서</h2>
    <ul class="list">${GUIDE.map((g, i) => `<li><div class="ln still step"><span class="w">${i + 1}</span><span class="t"><span class="tag">${esc(g[0])}</span>${esc(g[1])}<small>${esc(g[2])}</small></span></div></li>`).join('')}</ul>
    <h2 class="h">누가 무엇을 맡나 <small>가동 중 / 전체</small></h2>
    <ul class="list">${D.actors.map((a) => `<li><button type="button" class="ln" data-jump-actor="${esc(a.id)}"><span class="w">${esc(a.activeCount ?? 0)} / ${esc(a.count ?? 0)}</span><span class="t">${esc(a.name)}<small>${esc(state.roles ? (a.roleSummary || a.subtitle) : a.subtitle)}</small></span><span class="m">${esc(a.subtitle)}</span><span class="go">예약 보기 ›</span></button></li>`).join('')}</ul>`;
  return { say, body };
}

/* ── 옆 칸(자세히) ── */
function sideHtml() {
  const s = state.side, D = state.snapshot;
  if (!s || !D) return '';
  let h = '';
  if (s.kind === 'wf') {
    const w = D.workflows.find((x) => x.id === s.id); if (!w) return '';
    const n = nextRun(w), sc = sched(w), raw = clean(w.schedule);
    h = `<span class="kind">${esc([w.stageLabel, w.actorLabel].filter(Boolean).join(', '))}</span><h2 id="side-title">${esc(nm(w))}</h2><span class="st ${stCls(w)}">${esc(STATUS[w.status] || w.statusLabel || '')}${w.status === 'attention' ? ', 실패' : ''}</span>
      <section><h4>하는 일</h4><p>${esc(roleOf(w) || w.description || w.shortRole || '적힌 설명이 없습니다.')}</p></section>
      ${state.roles && w.whyNeeded ? `<section><h4>왜 있나요</h4><p>${esc(w.whyNeeded)}</p></section>` : ''}
      ${state.roles && w.founderTip ? `<section><h4>혼자 일할 때 쓰는 법</h4><p>${esc(w.founderTip)}</p></section>` : ''}
      <section><dl>
        <dt>주기</dt><dd>${esc(sc)}${raw && sc !== raw ? `<small>${esc(raw)}</small>` : ''}</dd>
        ${w.lastRun ? `<dt>마지막 실행</dt><dd>${esc(whenSpoken(toMin(w.lastRun)) || w.lastRun)}, ${esc(resultWord(w))}</dd>` : ''}
        ${n != null ? `<dt>다음 실행</dt><dd>${esc(whenSpoken(n))}</dd>` : ''}
        ${w.model ? `<dt>모델</dt><dd>${esc(w.model)}</dd>` : ''}
        <dt>자리</dt><dd class="mono">${esc(w.codePath || '안에 정의됨')}</dd>
      </dl></section>
      ${w.description && w.description !== w.shortRole ? `<section><h4>자세히</h4><p>${esc(w.description)}</p></section>` : ''}`;
  } else {
    const a = [...D.githubAssets, ...D.huggingfaceAssets].find((x) => x.id === s.id); if (!a) return '';
    h = `<span class="kind">${esc(a.kindLabel)}${a.task ? `, ${esc(a.task)}` : ''}</span><h2 id="side-title">${esc(a.name)}</h2><span class="st ${a.usedInWorkflow ? '' : 'off'}">${esc(a.usageLabel || (a.usedInWorkflow ? '예약에서 씀' : '쓰지 않음'))}</span>
      <section><h4>하는 일</h4><p>${esc(a.shortRole || '적힌 설명이 없습니다.')}</p></section>
      ${state.roles && a.beginnerTip ? `<section><h4>혼자 일할 때 쓰는 법</h4><p>${esc(a.beginnerTip)}</p></section>` : ''}
      <section><dl>
        <dt>크기</dt><dd>${esc(a.sizeLabel || '—')}</dd>
        ${a.updatedAt ? `<dt>바뀐 때</dt><dd>${esc(a.updatedAt)}</dd>` : ''}
        ${a.licenseNote ? `<dt>참고</dt><dd>${esc(a.licenseNote)}</dd>` : ''}
        ${a.localPathDisplay ? `<dt>자리</dt><dd class="mono">${esc(a.localPathDisplay)}</dd>` : ''}
      </dl></section>
      <div class="acts">${/^https?:\/\//i.test(String(a.sourceUrl || '')) ? `<a class="quiet" href="${esc(a.sourceUrl)}" target="_blank" rel="noopener noreferrer">원본 쪽 열기</a>` : ''}${a.canOpenFolder && adapter.canOpenFolder ? `<button type="button" class="quiet" data-open-folder="${esc(a.id)}">이 PC 폴더 열기</button>` : ''}</div>`;
  }
  return `<div class="side-back" data-act="close"></div><aside class="side" role="dialog" aria-modal="true" aria-labelledby="side-title" tabindex="-1"><button type="button" class="quiet x" data-act="close">닫기</button>${h}</aside>`;
}
function renderSide() { $('#side-host').innerHTML = sideHtml(); }
function openSide(kind, id, from) {
  state.side = { kind, id };
  state.sideFrom = from ? focusKey(from) : null;
  renderSide();
  $('.side')?.focus();
}
function closeSide() {
  state.side = null;
  renderSide();
  const back = state.sideFrom && document.querySelector(state.sideFrom);
  state.sideFrom = null;
  back?.focus();
}

/* 다시 그린 뒤에도 누르던 단추에 초점을 돌려준다(줄 펼치기, 걸러 보기) */
const FOCUS_KEYS = ['stageA', 'wf', 'asset', 'jumpStage', 'jumpActor', 'tab'];
const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
function focusKey(el) {
  if (!el || !el.dataset) return null;
  const segEl = el.closest('.seg');
  if (segEl && segEl.id && el.dataset.k != null) return `#${segEl.id} button[data-k="${CSS.escape(el.dataset.k)}"]`;
  for (const k of FOCUS_KEYS) if (el.dataset[k] != null) return `#body [data-${kebab(k)}="${CSS.escape(el.dataset[k])}"]`;
  if (el.id) return `#${CSS.escape(el.id)}`;
  return null;
}

/* ── 그리기 ── */
function render() {
  const D = state.snapshot;
  if (!D) return;
  NOW = kstNow();
  const active = document.activeElement;
  const keep = active && active !== document.body && $('#body').contains(active) ? focusKey(active) : null;
  const view = state.tab === 'all' ? viewAll(D) : state.tab === 'assets' ? viewAssets(D) : state.tab === 'guide' ? viewGuide(D) : viewFlow(D);
  $('#say').innerHTML = view.say;
  $('#body').innerHTML = view.body;

  for (const b of document.querySelectorAll('#tabs button[data-k]')) b.setAttribute('aria-selected', String(b.dataset.k === state.tab));
  $('[data-count="all"]').textContent = String(D.workflows.length);
  $('[data-count="assets"]').textContent = String(D.githubAssets.length + D.huggingfaceAssets.length);
  const roles = $('#roles');
  roles.textContent = state.roles ? '쉬운 설명 끄기' : '쉬운 설명 켜기';
  roles.setAttribute('aria-pressed', String(state.roles));
  const read = stampLabel(toMin(D.scannedAtKst));
  $('#stamp').innerHTML = read ? `<b>${esc(read)}</b>에 읽음` : '';
  $('#rescan').hidden = !adapter.canRescan;
  $('#tools').hidden = false;
  placeAll();
  if (keep) document.querySelector(keep)?.focus({ preventScroll: true });
  if (state.side) renderSide();
}
function setTab(tab, { top = false } = {}) {
  state.tab = tab;
  render();
  if (top) window.scrollTo({ top: 0 });
}

/* ── 손 ── */
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
}

async function rescan() {
  if (state.busy || !adapter.canRescan) return;
  const btn = $('#rescan');
  state.busy = true; btn.disabled = true; btn.textContent = '읽는 중';
  try {
    state.snapshot = prepare(await adapter.rescan());
    render();
    const ms = state.snapshot.scanDurationMs;
    toast(Number.isFinite(ms) ? `이 PC를 다시 읽었습니다(${(ms / 1000).toFixed(1)}초).` : '이 PC를 다시 읽었습니다.');
  } catch (err) {
    toast(err?.message || '다시 읽지 못했습니다.');
  } finally {
    state.busy = false; btn.disabled = false; btn.textContent = '다시 읽기';
  }
}

function bindEvents() {
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('button, [data-act]');
    if (!t) return;
    const d = t.dataset;
    if (t.closest('#tabs') && d.k) { setTab(d.k); return; }
    if (t.closest('#grp') && d.k) { state.grp = d.k; state.sub = 'all'; render(); return; }
    if (t.closest('#f-st') && d.k) { state.st = d.k; render(); return; }
    if (t.closest('#f-sub') && d.k) { state.sub = d.k; render(); return; }
    if (t.id === 'roles') { state.roles = !state.roles; render(); return; }
    if (t.id === 'rescan') { void rescan(); return; }
    if (d.act === 'close') { closeSide(); return; }
    if (d.act === 'retry') { void init(); return; }
    if (d.openFolder != null) {
      const res = await adapter.openFolder(d.openFolder);
      toast(res?.ok ? '탐색기에서 폴더를 열었습니다.' : (res?.error || '폴더를 열지 못했습니다.'));
      return;
    }
    if (!state.snapshot) return;
    if (d.jumpStage) { state.stage = d.jumpStage; state.st = 'all'; state.actor = 'all'; setTab('all', { top: true }); return; }
    if (d.jumpActor) { state.actor = d.jumpActor; state.st = 'all'; state.stage = 'all'; setTab('all', { top: true }); return; }
    if (d.stageA) { state.stageA = state.stageA === d.stageA ? null : d.stageA; render(); return; }
    if (d.tab) { setTab(d.tab, { top: true }); return; }
    if (d.wf) { openSide('wf', d.wf, t); return; }
    if (d.asset) { openSide('asset', d.asset, t); }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'f-actor') { state.actor = e.target.value; render(); }
    else if (e.target.id === 'f-stage') { state.stage = e.target.value; render(); }
  });

  // 글자를 칠 때마다 다시 그리지 않고 80ms 멈추면 한 번 그린다. 지울 때(빈 칸)는 바로 그린다.
  // 「한눈에」와 「쉬운 설명」에서 찾기 시작하면 「모든 예약」으로 옮겨 맞는 줄을 보인다
  let searchTimer = null;
  $('#q').addEventListener('input', (e) => {
    const value = e.target.value;
    clearTimeout(searchTimer);
    const apply = () => {
      searchTimer = null;
      if (value === state.q) return;
      state.q = value;
      if (state.q.trim() && (state.tab === 'flow' || state.tab === 'guide')) state.tab = 'all';
      render();
    };
    if (!value.trim()) apply();
    else searchTimer = setTimeout(apply, 80);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.side) { e.preventDefault(); closeSide(); return; }
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) {
      e.preventDefault();
      $('#q').focus();
    }
  });

  window.addEventListener('resize', placeAll);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeAll).catch(() => {});
}

async function init() {
  $('#say').innerHTML = '이 PC의 예약과 도구를 읽고 있습니다.<span class="then">예약 작업, AI 에이전트, GitHub 도구, 허깅페이스 모델을 한 번에 살펴봅니다. 몇 초 걸립니다.</span>';
  $('#body').innerHTML = '';
  try {
    state.snapshot = prepare(await adapter.getSnapshot());
    render();
  } catch (err) {
    $('#tools').hidden = true;
    $('#say').innerHTML = `계기판을 읽지 못했습니다.<span class="then">${esc(err?.message || '계기판 자료를 불러오지 못했습니다.')}</span>`;
    $('#body').innerHTML = adapter.canRescan ? '<p><button type="button" class="quiet" data-act="retry">다시 읽기</button></p>' : '';
  }
}

bindEvents();
void init();
