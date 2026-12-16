// 물어보기의 「공식 자료에서 찾기」(설계 4절, 6절). 앱이 AI에게 근거로 주는 묶음(ask-sources: 낡은 항목은 빠진다)의 문장에서
// 질문에 닿는 줄을 찾는다. 받아 둔 자료 안에서만 찾고 쓴 글은 어디에도 보내지 않는다(서버 호출이 늘지 않는다).
// 문장은 고쳐 쓰지 않고 그대로 보인다. 여권번호 같은 번호는 공개 앱의 물어보기와 같은 함수(maskAsk)로 가린 뒤에 찾고 남긴다.
// 창, DOM, 저장소를 쓰지 않는 순수 함수다. 셈은 시안(docs/디자인/PATH_클라이언트_20261214/자료.mjs askFind)과 같고 영어를 더했다.
import { buildAskSources } from './ask-sources.mjs';
import { maskAsk, MASK_TOKEN } from './ask-shape.mjs';
import { financeRule } from './study-data.mjs';
import { splitProgramName } from './home-feed.mjs';

const tidy = (s) => String(s ?? '').replace(/\s·\s/g, ', ');

// 말마다 다른 것: 빼는 낱말, 묻는 말과 자료의 말을 잇는 짝(자료 문장은 바꾸지 않는다), 끝말 떼기, 범위를 정하는 말.
const KO = {
  stop: new Set(['이', '그', '저', '이거', '과정', '대학', '어떻게', '있어야', '좀', '제가', '저는', '내가', '나는', '수', '할', '하는', '되는', '있는', '있나', '들어갈', '뭐', '무엇']),
  syn: {
    한국어: ['한국어', 'TOPIK'], 토픽: ['TOPIK'], topik: ['TOPIK'], 급수: ['한국어 성적', 'TOPIK'], 없이: ['없어도', '필수가 아니'], 필요: ['필요', '필수', '없어도'],
    얼마나: ['#원'], 얼마: ['#원'], 언제: ['까지', '기간'], 돈: ['잔고', '금액'], 비용: ['비용', '등록금', '수업료'], 졸업증명서: ['졸업(예정)증명서', '졸업증명서', '학력인증'],
    성적증명서: ['성적증명서'], 등록금: ['등록금', '수업료'], 비자: ['비자', 'D-2', 'D-4'], 마감: ['마감', '접수'], 외국: ['외국에'],
  },
  trim(w) {
    const cut = (s, re) => s.replace(re, (m) => (m.length === 1 && s.length < 3 && !Object.hasOwn(KO.syn, s.slice(0, -1)) ? m : ''));
    w = cut(w, /(해야|어야|아야|하나요|되나요|있나요|인가요|해요|돼요|봐요|내요|나요|어요|아요|에요|예요|으면|면)$/);
    return cut(w, /(에서는|에서|으로는|으로|에게|까지|부터|은|는|이|가|을|를|에|의|로|와|과|도|만)$/) || w;
  },
  skip: /^(한국어)?학당$|^학부$|^어학$|^어학당$/,
  lang: /어학|학당|연수|교육센터/, ug: /학부|신입/,
  self: /이\s*(과정|대학|학교)|여기/, across: /있나요|어느|어디|어떤 (과정|대학)/,
  selfWord: '이 과정', masked: '[가린 번호]',
};
const EN = {
  stop: new Set(['the', 'a', 'an', 'is', 'are', 'am', 'was', 'were', 'do', 'does', 'did', 'i', 'my', 'me', 'to', 'of', 'for', 'in', 'on', 'at', 'how', 'what', 'when', 'where', 'which', 'who',
    'can', 'could', 'need', 'needs', 'this', 'that', 'it', 'its', 'with', 'and', 'or', 'be', 'have', 'has', 'much', 'many', 'about', 'should', 'there', 'any', 'will', 'would', 'if', 'from',
    'by', 'as', 'get', 'your', 'you', 'program', 'programme', 'course', 'school', 'university', 'college', 'please', 'national', 'take', 'there']),
  syn: {
    korean: ['korean', 'topik'], topik: ['topik'], level: ['topik', 'level'], cost: ['tuition', 'fee', '#₩'], costs: ['tuition', 'fee', '#₩'], money: ['balance', 'bank', '#₩'],
    fee: ['fee', 'tuition'], fees: ['fee', 'tuition'], tuition: ['tuition'], visa: ['visa', 'd-2', 'd-4'], deadline: ['deadline', 'until', 'apply'], when: ['until', 'period', 'deadline'],
    diploma: ['diploma', 'graduation'], graduation: ['graduation'], transcript: ['transcript'], bank: ['bank', 'balance'], account: ['bank', 'balance'], balance: ['balance'],
    without: ['not required', 'without'], required: ['required', 'must'], abroad: ['abroad', 'overseas', 'outside korea'],
  },
  trim(w) {
    w = w.replace(/'s$/, '');
    return w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w;
  },
  skip: /^$/,
  lang: /language|korean course|institute|cent(er|re)/, ug: /undergrad|bachelor|freshman|degree/,
  self: /\bthis (program|programme|course|school|university)\b|\bhere\b/, across: /\bwhich\b|\bany (program|programme|course|school|university)\b|\bwhere can\b/,
  selfWord: 'this program', masked: '[hidden number]',
};

const uniKo = (p) => splitProgramName(p).uni.ko;
const uniKey = (p, en) => (en ? splitProgramName(p).uni.en.split(/\s+/)[0].toLowerCase() : `${uniKo(p).slice(0, 2)}대`);

const synOf = (L, w) => (Object.hasOwn(L.syn, w) ? L.syn[w] : null);
/** 찾을 낱말 묶음. 한 묶음 안의 말 가운데 하나만 맞아도 그 낱말이 맞은 것이다. */
function terms(q, L, keys) {
  const out = [];
  for (let w of String(q).replace(/[?？!.,()「」"“”‘’]/g, ' ').split(/\s+/)) {
    if (!w) continue;
    if (L === EN) w = w.toLowerCase();
    if (synOf(L, w)) { out.push(synOf(L, w)); continue; }
    w = L.trim(w);
    if (synOf(L, w)) { out.push(synOf(L, w)); continue; }
    // 대학 이름과 과정 갈래는 찾을 범위를 정하는 데만 쓴다(focus)
    if (L.stop.has(w) || w.length < 2 || keys.some((u) => w.startsWith(u)) || L.skip.test(w)) continue;
    out.push(synOf(L, w.toLowerCase()) || [w]);
  }
  return out;
}
const has = (text, t) => (t === '#원' ? /\d원/.test(text) : t === '#₩' ? /₩\s?\d/.test(text) : text.includes(t));

let CACHE = { key: '', lines: [] };
function lines(now, en) {
  const day = new Date(now).toISOString().slice(0, 10), key = `${day}|${en}`;
  if (CACHE.key === key) return CACHE.lines;
  const out = [];
  for (const it of buildAskSources(now).items) {
    const ls = en ? it.lines.en : it.lines.ko, title = tidy(en ? it.title.en : it.title.ko);
    if (!Array.isArray(ls) || !title) continue;
    ls.forEach((raw, i) => { const line = tidy(raw); if (line) out.push({ it, i, line, title, low: en ? line.toLowerCase() : line, lowTitle: en ? title.toLowerCase() : title }); });
  }
  CACHE = { key, lines: out };
  return out;
}

/** 근거 항목을 앱 안에서 어디로 여는가. 화면 이름은 ask-sources의 screen(univDetail/id, post/id, path/id)이다. */
function goOf(it) {
  const sc = String(it.screen || '');
  if (sc.startsWith('univDetail/')) return { action: 'univOpen', id: sc.slice(11) };
  if (sc.startsWith('post/')) return { action: 'postOpen', id: sc.slice(5) };
  if (sc === 'path' || sc.startsWith('path/')) return { action: 'nav', page: 'path' };
  if (it.program) return { action: 'univOpen', id: it.program };
  return null;
}

/**
 * 질문에 닿는 근거 문장 넷까지. 드문 낱말일수록 무겁게 센다(아포스티유, 화상 같은 말이 한국어, 필요 같은 말보다 앞선다).
 * 질문에 대학 이름이 있으면 그 대학, 「이 과정」이면 고른 과정, 「있나요」처럼 여러 과정을 묻는 말이면 고루, 그 밖에는 고른 과정을 조금 앞에 둔다.
 * o: { lang, programs, rules, target(고른 과정 id), now }
 * 돌려줌: { q(가린 질문), hits: [{ key, item, kind, program, line, title, checked, src, go }], count(과정 수), focus(먼저 본 과정 이름) }
 */
export function findEvidence(raw, o = {}) {
  const en = o.lang === 'en', L = en ? EN : KO;
  const programs = o.programs || [], now = o.now || new Date();
  const q = maskAsk(String(raw ?? '').trim()).replaceAll(MASK_TOKEN, L.masked);
  const p = programs.find((x) => x.id === o.target) || null;
  // 고른 과정 이름으로 시작하는 질문(보기 질문이 그렇다)은 「이 과정」으로 찾는다. 이름 낱말이 줄의 차례를 흔들지 않게 하고, 보이는 질문은 쓴 그대로 둔다.
  let ask = q;
  if (p) {
    const nm = splitProgramName(p), full = en ? `${nm.uni.en} ${nm.name.en}` : `${nm.uni.ko} ${nm.name.ko}`;
    if (full.trim() && q.startsWith(full)) ask = `${L.selfWord}${q.slice(full.length).replace(/^\s*(은|는)/, '은')}`;
  }
  const low = en ? ask.toLowerCase() : ask, keys = [...new Set(programs.map((x) => uniKey(x, en)))];
  const ts = terms(ask, L, keys), all = lines(now, en), N = all.length;
  if (!ts.length || !N) return { q, hits: [], count: programs.length, focus: '' };
  const named = programs.filter((x) => low.includes(uniKey(x, en)));
  let focus = null;
  if (named.length) {
    const lang = L.lang.test(low), ug = L.ug.test(low);
    const pick = named.filter((x) => (lang ? x.level === 'language' : ug ? x.level !== 'language' : true));
    focus = (pick.length ? pick : named).map((x) => x.id);
  } else if (p && L.self.test(low)) focus = [p.id];
  const across = !focus && L.across.test(low);
  const fin = p ? financeRule(o.rules || [], p.visa, p.region) : null;
  const idf = ts.map((set) => Math.log((N + 1) / (1 + all.filter((l) => set.some((t) => has(l.low, t))).length)));
  const hits = [];
  for (const { it, i, line, title, low: ll, lowTitle } of all) {
    let s = 0, inLine = 0, met = 0;
    ts.forEach((set, k) => {
      if (set.some((t) => has(ll, t))) { s += idf[k]; inLine++; met++; } else if (set.some((t) => has(lowTitle, t))) { s += idf[k] * 0.4; met++; }
    });
    // 낱말이 둘 이상이면 줄이나 그 제목에서 둘 이상 겹쳐야 한다(「필요」 한 낱말만 겹친 줄은 빼기)
    if (!inLine || met < Math.min(2, ts.length)) continue;
    let mult = 1;
    if (focus) mult = it.program ? (focus.includes(it.program) ? 2 : 0.2) : 0.7;
    else if (it.program && p && !across) mult = it.program === p.id ? 1.4 : 0.8;
    else if (it.kind === 'rule' && p) mult = fin && it.id === `rule-${fin.id}` ? 1.8 : it.title.ko.includes(`(${p.visa})`) ? 1.3 : it.title.ko.includes('(D-') ? 0.6 : 1;
    if (it.kind === 'channel') mult *= 0.8;
    hits.push({ key: `${it.id}#${i}`, item: it.id, kind: it.kind, program: it.program, line, title, score: s * mult, checked: it.checked || '', src: it.source || '', go: goOf(it) });
  }
  hits.sort((x, y) => y.score - x.score);
  const top = hits[0]?.score || 0, out = [], per = new Map();
  for (const h of hits) {
    if (out.length >= 4 || h.score < Math.max(2.5, top * 0.45)) break;
    const n = per.get(h.item) || 0;
    if (n >= 2) continue;
    per.set(h.item, n + 1);
    out.push(h);
  }
  const fp = focus ? programs.filter((x) => focus.includes(x.id)) : !across && p && out.some((h) => h.program === p.id) ? [p] : [];
  const name = (x) => { const v = splitProgramName(x); return en ? `${v.uni.en} ${v.name.en}`.trim() : `${v.uni.ko} ${v.name.ko}`.trim(); };
  return { q, hits: out, count: programs.length, focus: fp.map(name).join(', ') };
}
