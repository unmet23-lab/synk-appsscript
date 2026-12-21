// 미리 서울 — Day 8부터의 걸음 (2026-12-15)
//
// 글자를 다 읽게 된 뒤로는 말이 통하는 재미다. 낱말 조각을 놓아 말하면, 말한 대로 카운터에 나온다.
// 벽의 판에는 점원의 말이, 아래 판에는 내가 할 말이 선다. 말이 되지 않으면 점원이 「네?」 하고 되묻고, 다른 것을 시켰으면 그것이 나온다.
// 자료는 street-days.mjs, 늘 쓰는 글은 street-copy.mjs, 화면과 기록의 도구는 week.mjs가 건네준다(K).
import { ink, liveWord, loadAllPaths, tile, widthOf } from './ink.mjs';
import { isSyllable, split } from './lib/compose.mjs';
import { walkPicks } from './lib/picks.mjs';
import { itemOf } from './lib/record.mjs';
import { PARTS, groupsOf, readOrder, sameItems } from './lib/order.mjs';
import { cardsView } from './lib/frame.mjs';
import { STREET_COPY } from './street-copy.mjs';
import { GLUE, KIN, OB, POSE, cardSay, endingSay, haveRights, hourSay, isOrder, joinTiles, meanOf, placeSay, placeShort, priceLine, rowSay, saysOf, sayPrice, sino, topicOf, totalOf, unitsFor, wordsMet } from './street-days.mjs';
import { PEOPLE, STAND_IN } from './street-3.mjs';
import { MEMO } from './street-8.mjs';
import { PICS, WORDS, recallPool, recallWords, signOf, wordsUpTo } from './week-days.mjs';

export const letters = (s) => [...s].filter(isSyllable).join('');
// 엔진의 이름 칸은 120자까지다(Atlas 이름 꼴). 넘는 긴 말은 빈칸과 문장부호를 빼고 적고, 그래도 넘으면 앞부분에 짧은 표를 붙인다
// 단위가 빈 문항은 엔진이 「family:」와 열쇠를 이어 단위로 쓰고 그것도 120자까지라, 그 몫(7자)을 미리 뺀다(Day 17의 되묻는 차례가 125자로 거절됐다)
// 뜻 표시(「_1」)도 열쇠에 들어 이 한도 안에서 잰다
const KEY_MAX = 120 - 'family:'.length;
const mark = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return h.toString(36); };
// 첫 주에 배운 뜻과 거리에서 쓰는 뜻이 갈리는 낱말. 거리에서 다시 만나기 전의 아침 길은 첫 주의 뜻으로 묻고(recall), 그 문항은 열쇠에 뜻 표시 '1'을 단다.
// 값은 그 뜻의 단위다. 비어 있으면 엔진이 문항 자체를 단위로 쓴다(family:).
//   개: 첫 주의 개(동물)는 지도의 「동물 개」(ko.word.w0041)다. 거리의 세는 말 「개」(한 개, 두 개)는 세는 말 단위(w2001, street-days.mjs WORD_ID)를 쓴다.
//   한국어: 뜻은 같고 영어 뜻풀이만 다르다(첫 주 Korean, 거리 Korean language). 한 열쇠에 뜻풀이가 둘 들지 않게 가르고 단위는 같은 낱말이다.
//   배: 첫 주의 배(타는 것)는 지도의 낱말 w0338이다. Day 24의 과일 배는 지도에 낱말이 없어 단위를 비워 둔다.
export const FIRST_SENSE = Object.freeze({ 개: Object.freeze(['ko.word.w0041']), 한국어: Object.freeze(['ko.word.w0678']), 배: Object.freeze(['ko.word.w0338']) });
const senseUnits = (text, sense) => (sense === '1' && Object.hasOwn(FIRST_SENSE, text) ? [...FIRST_SENSE[text]] : []);
// sense: 뜻 표시(없으면 null). 열쇠에만 붙고 글과 난도는 그대로다. 표시가 있으면 단위는 그 뜻의 것(senseUnits)이다
export function itemFor(kind, text, format, sense = null) {
  const units = sense ? senseUnits(text, sense) : unitsFor(text, kind), it = itemOf({ kind, text, sense, units, format });
  if (it.itemKey.length <= KEY_MAX) return it;
  const bare = letters(text), short = itemOf({ kind, text: bare, sense, units, format });
  if (short.itemKey.length <= KEY_MAX) return short;
  const tag = mark(text), chars = [...bare];
  for (let n = chars.length - 1; ; n -= 1) { const cut = itemOf({ kind, text: `${chars.slice(0, n).join('')}~${tag}`, sense, units, format }); if (cut.itemKey.length <= KEY_MAX || n <= 1) return cut; }
}
// 낱말이나 말의 뜻: 거리의 뜻표가 먼저, 없으면 첫 주의 뜻(「네.」처럼 마침표만 붙은 첫 주 낱말도). 밤 정리와 아침 길이 보기로 보인다
export const meanIn = (ko, L) => meanOf(ko, L) ?? WORDS[ko]?.[L][1] ?? WORDS[ko.replace(/[.!?]$/, '')]?.[L][1] ?? '';
// 아침 길의 낱말 하나(met: 거리에서 이미 다시 만난 말의 Set). 아직 다시 만나지 않은 첫 주 낱말은 첫 주에 배운 뜻으로 묻고(「개」는 첫 주에 нохой로 배웠고,
// ширхэг은 Day 10의 세는 말이다), 뜻이 갈리는 낱말이면 열쇠에 뜻 표시를 단다. 후보와 제시가 같은 열쇠를 쓰도록 둘 다 이것으로 짓는다
export const recallMean = (ko, met, L) => (met.has(ko) ? meanIn(ko, L) : WORDS[ko]?.[L][1] ?? meanIn(ko, L));
export const recallSense = (ko, met) => (!met.has(ko) && Object.hasOwn(FIRST_SENSE, ko) ? '1' : null);

export function streetSteps(K) {
  const { COLOR, $, aimOf, calm, cap, ear, el, esc, flash, goButton, inkOn, lang, later, litOn, nl, play, put, reveal, scene, sheet, shot, showHand, shuffle, sleep, speak, t, tone, until, whole } = K;
  const T = () => STREET_COPY[lang()];
  const L2 = (pair) => (pair == null ? '' : typeof pair === 'string' ? pair : pair[lang() === 'mn' ? 0 : 1]);
  const mean = (ko) => meanIn(ko, lang());
  const ask = (kind, text, format, sense = null) => K.askItem(itemFor(kind, text, format, sense));
  const sayMine = async (text) => { const r = await play(`hana:${text}`); return r === false ? speak(text) : r; };
  // 낱말 하나도 나의 말(hana)로 읽는다. Day 8부터의 새 낱말은 낱말 소리 파일이 없고 말 소리로만 굽는다(street-days.mjs linesIn). 「네,」처럼 끝의 쉼표는 소리에 없다
  const sayWord = (w) => sayMine(String(w).replace(/,$/, ''));
  const sayAs = async (who, text) => (who ? play(`${who}:${text}`) : sayMine(text));
  // 점원의 말을 듣고 답하는 문항은 그 말이 실제로 난 뒤에 들은 것으로 센다(엔진은 답보다 앞선 마지막 소리만 본다). said: talk()의 staff가 남긴 { text, p }
  const heardBy = (q, said) => { said?.p.then((r) => { if (r !== null) q?.heard(r); }); };
  // 누르는 물건 그림은 글쇠(Tab으로 가서 Enter나 빈칸)와 화면 읽기 프로그램으로도 누른다
  const live = (x) => { x.classList.add('live'); x.tabIndex = 0; x.setAttribute('role', 'button'); x.setAttribute('aria-label', L2(OB[x.dataset.ob]?.name) || x.dataset.ob || ''); };
  const dead = (x, ...more) => { x.classList.remove('live', ...more); x.removeAttribute('tabindex'); x.removeAttribute('role'); x.onclick = null; };
  globalThis.document?.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('.ob.live')) { e.preventDefault(); e.target.click(); } });
  // 두 가지 넘게 잇는 주문은 조합이 걸음마다 수백 가지라 통째 소리를 굽지 않는다. 바르게 지은 주문이면 묶음마다 끊은 토막(lib/order.mjs groupsOf)을 차례로 읽는다(「콜라 하나」 「버거 하나 주세요」, 「그리고」는 따로).
  // seq는 놓은 조각, whole은 통째로 구워 둔 자료의 주문이다. 주문으로 읽을 수 없게 지은 말은 여기 오지 않고 놓은 조각을 읽는다(readTiles)
  const sayOrder = async (seq, items, whole = []) => {
    const said = joinTiles(seq), parts = items?.length && !whole.includes(said) ? groupsOf(seq) : null;
    if (!parts || parts.length < 2) return sayMine(said);
    let r = true;
    for (const part of parts) { r = await sayMine(joinTiles(part)); if (r === null) break; }
    return r;
  };
  // 보낸 문자: 주문으로 읽을 수 있으면 sayOrder처럼 묶음마다 끊어 읽는다
  const saySent = (sent) => { const seq = cutBy(sent, Object.keys(PARTS)); return seq ? sayOrder(seq, readOrder(seq).items) : sayMine(sent); };
  // 손님의 이름(조각 '@'): 기기의 이름 카드(한글 이름)가 있으면 그것, 없으면 오늘 연습할 이름(사라). 이름은 소리를 내지 않고, 기록에는 이름 대신 ○○를 적는다
  const myName = () => K.state().name?.ko || STAND_IN;
  const myOwn = () => (K.state().name?.ko ? K.state().name.own || K.state().name.ko : L2(PEOPLE[STAND_IN]));
  // 끝 글자에 받침이 있으면 이에요, 없으면 예요(한글이 아닌 끝은 이에요)
  const tailOf = (w) => { const ch = [...w].at(-1); return ch && isSyllable(ch) && split(ch).length === 2 ? '예요' : '이에요'; };
  const named = (x) => String(x).replace('@이에요', () => myName() + tailOf(myName())).replace('@', () => myName());
  const shownTile = (x) => (x === '@' ? myName() : x);
  const MINE = '저는 ○○이에요';
  // 받침을 보고 고르는 꼬리 네 짝. 꼬리만 틀린 말이면 처음 틀린 꼬리의 규칙을 다시 보여 준다(없으면 null)
  const TAILS = [['이에요', '예요', 'tail'], ['이', '가', 'tailSubject'], ['을', '를', 'tailObject'], ['과', '와', 'tailAnd'], ['이랑', '랑', 'tailWith'], ['에', '에서', 'tailPlace']], tailIn = (x) => TAILS.find((p) => p.indexOf(x) === 0 || p.indexOf(x) === 1);
  // 때(시, 반, 요일) 뒤에는 늘 에다. 곳 뒤의 에와 에서와 달리 말해 준다
  const WHEN = /(^|[^가-힣])시$|시 반$|^반$|요일$/;
  const tailSlip = (got, list, tiles) => {
    for (const right of list) {
      const want = cutBy(right, tiles);
      if (want?.length !== got.length || !want.every((x, i) => x === got[i] || (tailIn(x) && tailIn(x) === tailIn(got[i])))) continue;
      const at = want.findIndex((x, i) => x !== got[i]);
      if (at >= 0) { const k = tailIn(want[at])[2]; return T()[k === 'tailPlace' && WHEN.test(want[at - 1] ?? '') ? 'tailWhen' : k]; }
    }
    return null;
  };
  // 빼고 말해도 통하는 조각: 을과 를, 과와 와, 하고, 이랑과 랑, 이와 가. 맞는 말에서 이것만 빠졌으면(「우유 사요」) 틀렸다고 적지 않고, 빠진 것을 붙여 한 번 더 말하게 한다(아니면 null)
  const LINKS = { 하고: 'withAnd', 이랑: 'withRang', 랑: 'withRang', 이: 'withSubject', 가: 'withSubject', 을: 'withObject', 를: 'withObject', 과: 'withJoin', 와: 'withJoin', 에: 'withAt', 에서: 'withFrom', 의: 'withOf' };
  const linkLost = (got, list, tiles) => {
    for (const right of list) {
      const want = cutBy(right, tiles) ?? [], lost = []; let i = 0;
      const same = want.every((x, k) => { if (got[i] === x) { i += 1; return true; } if (LINKS[x]) lost.push(x === '에' && WHEN.test(want[k - 1] ?? '') ? 'withWhen' : LINKS[x]); return Boolean(LINKS[x]); });
      if (same && lost.length && i === got.length) return T()[lost[0]];
    }
    return null;
  };
  // 틀리게 지은 말은 통째로 부르지 않고 놓은 조각을 차례로 읽는다(조각마다 소리가 있다). 이름 조각은 건너뛴다
  const readTiles = async (got) => { for (const x of got) { if (x === '@') continue; if ((await sayWord(x)) === null) return; } };
  const jolt = (b) => { if (b && !calm()) b.animate([{ translate: '0 0' }, { translate: '-6px 0' }, { translate: '5px 0' }, { translate: '0 0' }], { duration: 240 }); };
  const earButton = () => `<button class="ear" data-ear aria-label="${esc(t().listen)}">${K.icon.ear}</button>`;

  /* ── 아래 판의 높이: 말이 오가는 동안에는 높이를 바꾸지 않는다. 주소줄이 있는 짧은 화면에서는 조각과 단추를 조금 줄인다 ── */
  const tight = () => !K.dim().desk && K.dim().H < 800;
  const talkSh = () => (K.dim().desk ? 372 : Math.round(Math.max(316, Math.min(376, 316 + (K.dim().H - 744) * .6))));
  const panel = (html, sh) => { if (sh && shot.opt.sh !== sh) { shot.opt = { ...shot.opt, sh }; K.aim(); } return sheet(html, { cls: tight() ? 'tight' : '' }); };
  // 글 한 줄뿐일 때: 사진을 넓게 본다. 다만 사진이 화면 너비보다 커져 양옆(진열장 끝, 몽글)이 잘리지 않을 만큼만 낮춘다
  const lowSh = (pic = shot.name) => { const d = K.dim(), P = PICS[pic]; return d.desk ? 372 : Math.max(214, Math.ceil(d.H + 40 - d.pw * (P.size[1] / P.size[0]))); };

  /* ── 무대: 벽의 판, 진열장, 카운터 위 ── */
  const bare = () => { const b = shot.board; b.replaceChildren(); b.removeAttribute('role'); b.tabIndex = -1; b.removeAttribute('aria-label'); b.onclick = null; shot.word = null; return b; };
  // 줄이 바뀌어도 갈라지지 않는 말
  const KEEP = ['먹고 싶어요?', '먹고 싶어요', '안 매워요', '안 비싸요', '안 작아요', '안 커요', '안 사요', '안 팔아요', '안 신어요', '안 먹어요', '안 좋아해요', '두 개에', '세 개에', '네 개에', '한 마리에', '두 마리에', '한 마리', '두 마리', '너무 많아요', '너무 커요!', '너무 작아요', '아주 매워요', '조금 매워요', '무슨 반찬', '무슨 색이에요?', '몇 시에 끝나요?', '조금만 기다리세요', '조금만 주세요', '지금 여섯 시예요', '두 시 반이에요', '이번 역은', '다음 역이에요?', '몽골 거리에서', '몽골 거리에', '나가는 곳이', '타는 곳', '몇 시부터', '몇 시까지예요?', '몇 시예요?', '몇 시에', '두 시에', '열 시부터', '여섯 시까지예요', '네 명이', '두 개!', '더 주세요!', '네 개예요', '네 개예요?', '더 주세요', '할인 카드', '삼 층에', '사 층에', '한 달에', '책상 위에', '침대 위에', '침대 아래에', '책상 아래에', '가방 안에', '창문 앞에', '의자 뒤에', '거울 옆에', '부엌 옆에', '부엌 위에', '화장실 위에', '방 안에', '식탁 위에', '제 방은', '삼백이 호예요', '원 플러스 원이에요', '원 플러스 원', '한국어 책을', '한국어 책은', '한국어 책'];
  const HOUR = /(^|[^가-힣])((?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두|몇) 시(?: 반)?)(?=$|[\s.?!,]|에|부터|까지|예요|이에요)/g; // 「두 시 반」 같은 시각도 가르지 않는다
  const wordsOf = (text) => KEEP.reduce((s, k) => s.replaceAll(k, k.replaceAll(' ', '\u00a0')), text).replace(HOUR, (_, a, b) => a + b.replaceAll(' ', '\u00a0')).split(' ').map((w) => w.replaceAll('\u00a0', ' '));
  // 판에 말을 적는다. 길면 두세 줄로 나누고, 판에 가득 차는 크기를 고른다. 크기가 비슷하면(다섯에 하나까지) 문장이 끝나는 곳에서 나눈다. units를 주면 그 덩이(「초코 케이크」 같은 조각) 안에서는 줄을 바꾸지 않는다
  function lines(text, { color = inkOn(), max = 66, fill = .88, tall = .8, units = null } = {}) {
    const a = aimOf(shot.name, shot.opt), [, , w, h] = PICS[shot.name].box, BW = (a.W * w) / 100, BH = (a.Hp * h) / 100, ws = units ?? wordsOf(text);
    let best = null;
    const cut = (from, left, acc) => {
      if (left === 1) {
        const rows = [...acc, ws.slice(from).join(' ')], wide = Math.max(...rows.map((r) => widthOf(r, 1000) / 1000));
        const px = Math.min(max * K.dim().k, (BW * fill) / wide, (BH * tall) / (rows.length + (rows.length - 1) * .2));
        const score = px * (rows.length > 1 && rows.slice(0, -1).every((r) => /[.?!]$/.test(r)) ? 1.2 : 1);
        if (!best || score > best.score * 1.06) best = { px, rows, score };
        return;
      }
      for (let i = from + 1; i <= ws.length - left + 1; i += 1) cut(i, left - 1, [...acc, ws.slice(from, i).join(' ')]);
    };
    for (let n = 1; n <= Math.min(3, ws.length); n += 1) cut(0, n, []);
    const box = document.createElement('span'), dark = PICS[shot.name].tone === 'dark';
    box.className = 'lines'; box.style.gap = `${best.px * .2}px`;
    const rows = best.rows.map((r) => { const lw = liveWord(r, best.px, { color, shadow: dark ? 'dark' : 'light' }); box.appendChild(lw.el); return lw; });
    const b = shot.board;
    b.replaceChildren(box); b.setAttribute('aria-label', text);
    if (!calm()) box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    return { el: box, px: best.px, lit() { rows.forEach((r) => { r.all(litOn(), { pop: true }); if (dark) r.el.classList.add('lit'); }); }, all: (c) => rows.forEach((r) => r.all(c)) };
  }
  // 물건이 서는 높이(그림 높이의 %): 판에 가리지 않는 만큼 앞으로 당긴다
  const footOf = () => {
    const a = aimOf(shot.name, shot.opt), d = K.dim(), seen = (((d.desk ? a.ph : d.H - (shot.opt.sh ?? 356)) - a.y) / a.Hp) * 100;
    return Math.min(PICS[shot.name].base ?? 78, seen - (d.desk ? 4.5 : 2.6));
  };
  // 화면에 보이는 사진의 왼쪽 끝과 오른쪽 끝(그림 너비의 %). 세로로 긴 화면에서는 사진이 커져 양옆이 잘린다
  const seenX = () => { const a = aimOf(shot.name, shot.opt); return [(-a.x / a.W) * 100, ((K.dim().pw - a.x) / a.W) * 100]; };
  const MATE = 12.4 * 1.5, mateLeft = () => Math.min(88.5 - MATE / 2, seenX()[1] - MATE - .6); // 몽글의 너비와 왼쪽 끝. 잘린 쪽에 서지 않는다
  // 물건 한 겹. 자리는 그림의 %라서 카메라가 움직이거나 넓은 화면에서 커져도 함께 간다. base는 서는 높이(%)이고, 물건마다 다르면 배열로 준다
  function things(list, { at = null, base = null, tall = 1, wide = null, gap = 2.2, drop = true, mark = 'got' } = {}) {
    const foots = [base ?? footOf()].flat(), all = list.flatMap(([ob, n = 1]) => Array.from({ length: n }, () => ob));
    const mate_ = shot.cam.querySelector('.mate'), [left, right] = seenX();
    const lo = Math.max(mate_ ? 6 : 5, left + 1.5), hi = Math.min(mate_ ? 76 : 95, (mate_ ? mateLeft() : right) - 1.5), mid = (lo + hi) / 2, room = wide ?? hi - lo;
    const high = (ob) => OB[ob].h * tall, broad = (ob) => high(ob) * 1.5 * OB[ob].r;
    const two = all.length > 3 && !at, front = two ? all.slice(0, Math.ceil(all.length / 2)) : all, back = two ? all.slice(front.length) : [];
    const span = (xs) => xs.reduce((s, ob) => s + broad(ob), 0) + gap * Math.max(0, xs.length - 1);
    const k = Math.min(two ? .9 : 1, room / Math.max(1, span(front), span(back)));
    const out = [];
    const row = (xs, lift, size) => {
      let x = mid - (span(xs) * k * size) / 2;
      xs.forEach((ob, i) => {
        const w = broad(ob) * k * size, im = document.createElement('img');
        im.className = `ob ${mark}`; im.alt = ''; im.src = `assets/img/ob-${ob}.webp`; im.dataset.ob = ob;
        Object.assign(im.style, { left: `${at ? at[i] - w / 2 : x}%`, bottom: `${100 - (foots[i] ?? foots[0]) + lift}%`, width: `${w}%` });
        x += w + gap * k * size;
        shot.cam.appendChild(im); out.push(im);
        if (drop && !calm()) im.animate([{ opacity: 0, transform: 'translateY(-16px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: out.length * 60, easing: 'cubic-bezier(.3,.9,.4,1)', fill: 'backwards' });
      });
    };
    if (back.length) row(back, 6.5, .9);
    row(front, 0, 1);
    return out;
  }
  const clear = (mark = 'got') => shot.cam.querySelectorAll(mark === '*' ? '.ob' : `.ob.${mark}`).forEach((x) => { x.classList.remove(mark); if (calm()) x.remove(); else { x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }); setTimeout(() => x.remove(), 170); } });
  // 진열장. 앞 걸음과 같은 진열이면 그대로 둔다
  function stock(list, pic) {
    const P = PICS[pic], had = [...shot.cam.querySelectorAll('.ob.onshelf')], n = list.length;
    had.forEach((x) => { dead(x, 'picked', 'faded'); });
    if (had.map((x) => x.dataset.ob).join() === list.join()) return had;
    clear('onshelf');
    const spot = (i) => [P.spots?.[i] ?? 50 + (i - (n - 1) / 2) * (n > 3 ? 22 : 27)].flat(); // [가운데, 바닥 높이?]
    return things(list.map((x) => [x, 1]), { at: list.map((_, i) => spot(i)[0]), base: list.map((_, i) => spot(i)[1] ?? P.shelf), tall: P.small ?? .62, drop: false, mark: 'onshelf' });
  }
  // 몽글: 카운터 끝에 서서 함께 기다린다. 말이 통하면 깡충 뛰고, 점원이 되물으면 갸웃한다
  // 자세 그림을 처음 설 때 모두 받아 둔다. 받는 중에 자세가 바뀌거나 사진이 바뀌어도 받던 그림이 끊기지 않는다
  const warm = [];
  const mate = {
    stand() { if (!warm.length) Object.values(POSE).forEach((x) => { const im = new Image(); im.src = `assets/img/ob-${x}.webp`; warm.push(im); }); if (shot.cam.querySelector('.mate')) { mate.pose('look'); return; } const m = document.createElement('img'); m.className = 'mate'; m.alt = ''; shot.cam.appendChild(m); mate.pose('look'); mate.fit(); },
    fit() { const m = shot.cam?.querySelector('.mate'); if (!m) return; Object.assign(m.style, { width: `${MATE}%`, left: `${mateLeft()}%`, bottom: `${100 - footOf()}%` }); },
    pose(name) { const m = shot.cam?.querySelector('.mate'); if (m && m.dataset.pose !== name) { m.dataset.pose = name; m.src = `assets/img/ob-${POSE[name]}.webp`; } },
    hop() { const m = shot.cam?.querySelector('.mate'); if (!m) return; mate.pose('hop'); if (!calm()) m.animate([{ transform: 'none' }, { transform: 'scale(1.06,.9)', offset: .16 }, { transform: 'translateY(-22%) scale(.96,1.06)', offset: .5 }, { transform: 'scale(1.05,.93)', offset: .84 }, { transform: 'none' }], { duration: 460, easing: 'ease-out' }); later(() => mate.pose('look'), 1100); },
    puzzled() { mate.pose('puzzled'); later(() => mate.pose('look'), 2000); },
  };
  // 카운터 앞에 선다
  function counter(pic, { sh = talkSh(), dim = false, shelf = null, alone = false, hands = null } = {}) {
    const P = PICS[pic], d = K.dim(), same = shot.name === pic;
    tone(false);
    scene(pic, { bw: P.bw ?? 328, yc: (P.yc ?? 106) + (d.desk ? 0 : Math.max(0, Math.min(14, (d.H - 744) * .14))), sh, dim });
    if (same) { clear('got'); clear('given'); cool(); if (!shelf) clear('onshelf'); clear('home'); const fronts = [...shot.cam.querySelectorAll('.front')]; setTimeout(() => fronts.forEach((x) => x.remove()), 170); shot.cam.querySelectorAll('.pcard,.slipno,.zone,.veil,.opened,.dial,.train,.fog,.ob.mine,.ob.ware,.ob.cake,.ob.iron,.ob.ready').forEach((x) => x.remove()); }
    bare();
    if (P.dial) dial(...(hands ?? P.hands)); // 빈 시계판이 보이지 않게 늘 바늘을 세운다
    if (!alone && !P.alone) mate.stand();
    mate.fit();
    return shelf ? stock(shelf, pic) : null;
  }
  // 매운 것을 먹으면 사진이 천천히 붉어지고(hot), 우유를 마시면 식는다(cool). 크게 움직이거나 깜박이지 않는다
  const hot = () => { if (shot.cam.querySelector('.heat')) return; const x = document.createElement('div'); x.className = 'heat'; shot.cam.querySelector('img').after(x); x.getBoundingClientRect(); x.classList.add('on'); };
  const cool = () => shot.cam?.querySelectorAll('.heat').forEach((x) => { x.classList.remove('on'); setTimeout(() => x.remove(), 900); });

  /* ── 사진 속 자리(고시원 거리): 어둠 덮개, 누르는 자리, 놓는 자리, 팻말 ── */
  // 아래쪽까지 눌러야 하는 사진은 가장 낮은 자리(그림의 %)가 아래 판에 가리지 않게 올린다. 벽의 판은 화면에 남긴다
  const aimLow = (foot) => {
    if (K.dim().desk) return;
    const a = aimOf(shot.name, shot.opt), [, top, , h] = PICS[shot.name].box, edge = K.dim().H - (shot.opt.sh ?? 356) - 8;
    const y = Math.max(30 - (a.Hp * top) / 100, a.ph - a.Hp, Math.min(a.y, edge - (a.Hp * foot) / 100));
    if (y < a.y - .5) { shot.opt = { ...shot.opt, yc: y + (a.Hp * (top + h / 2)) / 100 - K.dim().st }; K.aim(); }
  };
  // 어둠 덮개: 사진 바로 뒤에 깔아 벽의 판은 위에 남는다. 덮개가 있는 동안 자리에 놓는 물건은 settle이 덮개 아래에 넣어 방과 같은 빛을 받게 한다. on은 자리마다 구멍을 내고, beam은 손끝을 따라다니는 불빛 하나다(사진의 비율이 1:1.5라 세로는 1.5배로 센다)
  let veils = 0;
  function veil(deep) {
    const id = `veil${(veils += 1)}`, x = document.createElement('div'); let at = null, held = null; // held: 두 번 어긋난 뒤 밝혀 두는 맞는 자리
    x.className = 'veil';
    x.innerHTML = `<svg viewBox="0 0 100 150" preserveAspectRatio="none" aria-hidden="true"><defs><radialGradient id="${id}g"><stop offset=".6" stop-color="#000"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient><mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="150"><rect width="100" height="150" fill="#fff"/><g></g></mask></defs><rect width="100" height="150" fill="#070a14" fill-opacity="${deep}" mask="url(#${id}m)"/></svg>`;
    shot.cam.querySelector('img').after(x); x.getBoundingClientRect(); x.classList.add('on');
    const holes = x.querySelector('mask g'), oval = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#${id}g)"/>`;
    const over = ([l, top, w, h]) => oval(l + w / 2, (top + h / 2) * 1.5, w * .68 + 3, h * 1.02 + 3), draw = (zones = []) => { holes.innerHTML = [...zones.map(over), ...(at ? [oval(at[0], at[1] * 1.5, at[2], at[2])] : []), ...(held ? [over(held)] : [])].join(''); };
    return {
      on: (zones) => { at = null; held = null; draw(zones); },
      beam: (cx, cy, r = 19) => { at = [cx, cy, r]; draw(); },
      hold: (zone) => { held = zone; draw(); },
      // 불빛의 가장자리는 거의 어두워 빼고 본다
      lit: ([x, y]) => Boolean(at && Math.hypot(x - at[0], (y - at[1]) * 1.5) < at[2] * .8) || Boolean(held && x >= held[0] && x <= held[0] + held[2] && y >= held[1] && y <= held[1] + held[3]),
      off: () => { x.classList.remove('on'); setTimeout(() => x.remove(), 420); },
    };
  }
  // 사진 속 누르는 자리. 이름표(label)는 화면을 귀로 읽는 사람에게 들린다
  const zoneOf = (name) => PICS[shot.name].zones?.[name] ?? PICS[shot.name].places[name].zone;
  const pointIn = (e) => { const r = shot.cam.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100]; }; // 누른 곳(그림의 %)
  const noZones = () => shot.cam.querySelectorAll('.zone').forEach((x) => x.remove());
  const zoneButtons = (names, label = (x) => x) => names.map((name) => {
    const [l, top, w, h] = zoneOf(name), b = document.createElement('button');
    b.className = 'zone'; b.dataset.zone = name; b.setAttribute('aria-label', label(name));
    Object.assign(b.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` });
    shot.cam.appendChild(b); return b;
  });
  // 문마다의 팻말. 글이 비면 빈 팻말이고 알아낸 뒤에 적는다
  // at: 이름마다의 자리. 주지 않으면 그 사진의 팻말 자리(plates)다
  function signsOn(cards, at = PICS[shot.name].plates) {
    const P = PICS[shot.name], W0 = shot.base, H0 = (W0 * P.size[1]) / P.size[0];
    return Object.fromEntries(Object.entries(cards).map(([name, label]) => {
      const [l, top, w, h] = at[name], x = document.createElement('span');
      x.className = 'pcard sign_'; Object.assign(x.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` });
      x.show = (text, color = COLOR.brown) => x.replaceChildren(...(text ? [ink(text, Math.min(((H0 * h) / 100) * .76, (((W0 * w) / 100) * .84) / (widthOf(text, 1000) / 1000)), color, { pad: 2, k: .3 })] : []));
      x.show(label); shot.cam.appendChild(x); return [name, x];
    }));
  }
  // 사진 속 자리(places)에 물건을 놓는다. 낮은 곳(room)에 긴 물건은 눕히고 나머지는 줄인다. 그늘(shade)은 어둡게, 앞을 가리는 것(front)은 그 부분만 남긴 같은 사진을 위에 겹친다
  function settle(ob, name, { drop = true, mark = 'home' } = {}) {
    const p = PICS[shot.name].places[name], { h, r } = OB[ob], lie = Boolean(p.room) && h * (p.tall ?? .56) > p.room && r < .6;
    let tall = p.tall ?? .56;
    if (lie) tall = Math.min(tall, (p.wide ?? 24) / (h * 1.5)); else if (p.room) tall = Math.min(tall, p.room / h);
    const [im] = things([[ob, 1]], { at: [p.x], base: p.base + (lie ? (h * tall * (1 - r)) / 2 : 0), tall, wide: 400, drop, mark });
    im.dataset.at = name;
    if (lie) im.style.rotate = '-86deg';
    if (p.shade) im.style.filter = `brightness(${p.shade}) drop-shadow(0 3px 4px rgba(45,22,6,.3))`;
    const put = [im];
    if (p.front) { const f = document.createElement('img'); f.className = 'front'; f.alt = ''; f.src = shot.cam.querySelector('img').src; f.style.clipPath = p.front; im.after(f); put.push(f); }
    shot.cam.querySelector('.veil')?.before(...put); // 어둠 위에 두면 앞면 조각만 밝게 남아 잘린 선이 보인다
    aimLow(p.base + 2);
    return im;
  }
  // 앞에서 놓아 둔 살림(place가 남긴 것)을 같은 자리에 다시 세운다
  const homeAgain = (keep) => { for (const x of K.state().mine?.[keep] ?? ['chair:책상 앞']) { const [ob, at] = String(x).split(':'); if (OB[ob] && PICS[shot.name].places?.[at]) settle(ob, at, { drop: false }); } };
  // 친구의 글: 얼굴과 이름, 그 곁의 안내
  const whoRow = (id, text) => `<div class="row want who"><img src="assets/img/${FACE[id]}.webp" alt=""><p class="say" style="font-size:24px"><b>${esc(T().names[id])}</b><span data-say>${nl(text)}</span></p></div>`;
  // 그린 뒤에 안내 글을 바꿀 때: 앞 글에 맞춰 줄였던 크기를 풀고 두 줄에 다시 맞춘다(작은 화면에서 세 줄로 꺾이지 않게)
  const retell = (n, text) => { const x = $('[data-say]', n), p = x.closest('.say'); x.innerHTML = nl(text); p.style.fontSize = '24px'; K.fitLines(p); K.growSheet(n); };
  // 친구는 글로만 말한다. 벽의 글을 스스로 읽은 뒤 누르면 나의 말로 들려주고 뜻을 보인다. 낸 소리의 결과는 p로 돌려준다(그 말에 답하는 고르기가 들은 것으로 센다)
  async function friendLine({ line, face }) {
    const w = lines(line); let p = null;
    await until((ok) => {
      const n = panel(`${whoRow(face, T().friendRead)}${goButton(ear(t().check), 'data-go', 'push')}`, talkSh());
      $('[data-go]', n).onclick = () => {
        p = sayMine(line); w.lit(); $('[data-go]', n).outerHTML = goButton(esc(t().next), 'data-go', 'push'); $('[data-go]', n).onclick = ok;
        retell(n, mean(line).replace(/([.!?]) (?=\S)/g, '$1\n')); // 두 문장이면 두 줄로
      };
    });
    return { text: line, p };
  }
  // 사진 속 것을 누르면 열린다: 앞 사진의 그 자리만 새 사진 위에 남겨 두었다가 아래에서부터 걷어 올린다(블라인드)
  // plain: 덮개가 없는 것(문손잡이)은 사진만 바뀐다
  async function openUp({ open: next, zone, text, plain = false }) {
    const [l, top, w, h] = zoneOf(zone), [b] = zoneButtons([zone]), was = shot.cam.querySelector('img').src;
    await until((ok) => { panel(head(L2(text)), talkSh()); b.onclick = ok; showHand(b, 'hand:open', 1200); });
    b.remove(); counter(next); panel('', talkSh());
    if (plain) { play('earn'); jolt(shot.cam.querySelector('img')); await sleep(900); return; }
    const lid = (up) => `inset(${top}% ${100 - l - w}% ${100 - top - h * (1 - up)}% ${l}%)`, photo = shot.cam.querySelector('img'), f = document.createElement('img');
    f.className = 'front'; f.alt = ''; f.src = was; f.style.clipPath = lid(0); photo.after(f);
    await photo.decode().catch(() => {}); await sleep(calm() ? 60 : 440); // 새 사진이 다 떠오른 뒤에 걷는다
    play('earn');
    if (!calm()) await f.animate([{ clipPath: lid(0) }, { clipPath: lid(1) }], { duration: 760, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }).finished.catch(() => {});
    f.remove(); await sleep(480);
  }

  /* ── 아래 판의 조각들 ── */
  // 물건 그림 여럿. 다 합친 너비가 wide를 넘으면 함께 줄인다(네 칸의 한 칸, 안내 글 옆)
  const pics = (list, h = 52, wide = 999, snug = false) => {
    const all = list.flatMap(([ob, n = 1]) => Array.from({ length: n }, () => ob)), hOf = (ob) => Math.min(1, OB[ob].h / 22 + .16) * h;
    const k = Math.min(1, (wide - 5 * Math.max(0, all.length - 1)) / all.reduce((s, ob) => s + hOf(ob) * OB[ob].r, 0));
    return `<span class="pics" style="height:${Math.round((snug ? Math.max(...all.map(hOf)) : h) * k)}px">${all.map((ob) => `<img src="assets/img/ob-${ob}.webp" alt="" style="height:${Math.round(hOf(ob) * k)}px;width:${Math.round(hOf(ob) * k * OB[ob].r)}px">`).join('')}</span>`; // 너비도 적는다: 그림이 늦게 실려도 안내 글의 줄이 다시 나뉘지 않는다
  };
  const head = (text, goal, size = 24) => `<div class="row want"><p class="say" style="font-size:${size}px">${nl(text)}</p>${goal?.length ? pics(goal, 52, 150, true) : ''}</div>`;
  const plate = (text, w, h, px) => tile(text, w, h, { px });
  const plateW = (text, px, pad) => Math.round(widthOf(text, px) + pad);
  // 조각이 두 줄 안에 들어가는 가장 큰 크기
  const fitTiles = (list) => {
    const small = tight(), rowsAt = (px, pad) => { let rows = 1, x = 0; for (const w of list.map((s) => plateW(s, px, pad))) { if (x && x + 8 + w > 342) { rows += 1; x = w; } else x += (x ? 8 : 0) + w; } return rows; };
    for (let px = small ? 30 : 32; px > 25; px -= 1) if (rowsAt(px, 26) === 1) return { px, pad: 26, h: small ? 50 : 56 };
    for (let px = small ? 24 : 26; ; px -= 1) { const pad = px < 22 ? 18 : 24; if (rowsAt(px, pad) <= 2 || px <= 17) return { px, pad, h: small ? 46 : 52 }; }
  };
  // 조각을 눌러 말을 짓는다. judge(놓은 차례)가 true를 내면 끝난다. { hint: true }면 다음 조각을 짚어 준다
  function build({ text, goal, tiles, want = null, judge, label = null, sh = talkSh() }) {
    return until((ok) => {
      const face = tiles.map(shownTile), fit = fitTiles(face), W = (s) => plateW(s, fit.px, fit.pad);
      const n = panel(`${head(text, goal)}<div class="line" data-line style="height:${fit.h + 6}px"></div><div class="tiles push" data-tiles>${face.map((x, i) => `<button class="tl" data-i="${i}" aria-label="${esc(x)}" style="width:${W(x)}px;height:${fit.h}px"></button>`).join('')}</div>${goButton(esc(label ?? T().judgeIt), 'data-go disabled', 'say-go')}`, sh);
      const line = $('[data-line]', n), go = $('[data-go]', n), seq = [];
      let busy = false;
      const home = [...n.querySelectorAll('.tiles .tl')];
      home.forEach((b, i) => b.appendChild(plate(face[i], W(face[i]), fit.h, fit.px)));
      const draw = (moved = null, from = null) => {
        // 문장이 길어지면 줄 안에 들어오게 함께 줄인다
        const wide = seq.reduce((s, i) => s + W(face[i]), 0) + Math.max(0, seq.length - 1) * 5, k = Math.min(1, 342 / Math.max(1, wide));
        line.replaceChildren(...seq.map((i, j) => {
          const b = document.createElement('button'), w = Math.floor(W(face[i]) * k);
          b.className = 'tl'; b.setAttribute('aria-label', face[i]); b.dataset.k = String(j);
          b.appendChild(plate(face[i], w, Math.round(fit.h * Math.max(.78, k)), fit.px * k));
          b.onclick = () => { if (busy) return; seq.splice(j, 1); draw(); };
          return b;
        }));
        home.forEach((b, i) => { b.disabled = seq.includes(i); b.classList.remove('want'); });
        go.disabled = !seq.length;
        if (moved != null && from && !calm()) {
          const b = line.querySelector(`[data-k="${moved}"]`), r = b.getBoundingClientRect(), s = el.getBoundingClientRect().width / 390;
          b.animate([{ transform: `translate(${(from.left - r.left) / s}px,${(from.top - r.top) / s}px)` }, { transform: 'none' }], { duration: 190, easing: 'cubic-bezier(.3,.9,.4,1)' });
        }
      };
      home.forEach((b, i) => { b.onclick = () => { if (busy || seq.includes(i)) return; const r = b.getBoundingClientRect(); seq.push(i); if (tiles[i] !== '@') sayWord(tiles[i]); draw(seq.length - 1, r); }; });
      go.onclick = async () => {
        if (busy || !seq.length) return;
        busy = true; go.disabled = true;
        const got = await judge(seq.map((i) => tiles[i]), n);
        if (got === true) { ok(seq.map((i) => tiles[i])); return; }
        busy = false; go.disabled = false;
        if (got?.hint && want) { const k = want.findIndex((x, i) => tiles[seq[i]] !== x), i = k < 0 ? -1 : tiles.findIndex((x, j) => x === want[k] && !seq.slice(0, k).includes(j)); if (i >= 0) { seq.splice(k); draw(); home[i].classList.add('want'); } else if (seq.length > want.length) { seq.splice(want.length); draw(); } }
      };
      showHand(home[want ? Math.max(0, tiles.indexOf(want[0])) : 0], 'hand:tiles', 1800);
    });
  }
  // 틀린 까닭처럼 처음 글보다 긴 글로 바뀌면 줄이 늘 수 있어, 판도 그만큼 키운다
  const setHead = (n, text) => { const p = $('.want .say', n); if (p) { p.innerHTML = nl(text); p.style.fontSize = '24px'; K.fitLines(p); K.growSheet(n); } };
  // 할 말 고르기: 한국말 두세 줄
  function replies({ text, goal, list, right = null, judge, sh = talkSh() }) {
    return until((ok) => {
      const n = panel(`${head(text, goal)}<div class="picks push">${list.map((x, i) => `<button data-i="${i}" aria-label="${esc(x)}"></button>`).join('')}</div>`, sh);
      const px = Math.min(tight() ? 28 : 31, 318 / Math.max(...list.map((x) => widthOf(x, 1000) / 1000)));
      const btns = [...n.querySelectorAll('[data-i]')];
      btns.forEach((b, i) => { b.appendChild(ink(list[i], px, COLOR.cream, { k: .35 })); b.onclick = async () => {
        if (btns.some((x) => x.classList.contains('busy'))) return;
        b.classList.add('busy');
        const good = right == null || list[i] === right;
        if (good) { btns.forEach((x) => { x.disabled = true; if (x !== b) x.classList.add('no'); }); b.replaceChildren(ink(list[i], px, COLOR.butter, { k: .35 })); }
        const done = await judge(list[i], good, n);
        if (done) { ok(list[i]); return; }
        b.classList.remove('busy'); b.disabled = true; b.classList.add('no');
      }; });
    });
  }
  // 네 칸 고르기. 칸에는 글이나 물건이 선다
  // 한국말 칸({ ko })은 글자를 펠트로 그려 넣는다(pickOne이 그린다)
  const cellHtml = (c) => (Array.isArray(c) ? pics(c, 64, 172) : c?.ko ? `<span data-ko="${esc(c.ko)}"></span>` : `<span lang="${lang()}">${whole(c)}</span>`);
  const namesOf = (list) => list.map(([ob, n = 1]) => `${L2(OB[ob]?.name) || ob}${n > 1 ? ` ${n}` : ''}`).join(', '); // 그림 보기 단추의 이름(화면 읽기 프로그램)
  const four = (cells) => `<div class="four push${cells.some((c) => typeof c === 'string' && [...c].length > 13) ? ' long' : ''}">${cells.map((c, i) => `<button data-i="${i}"${Array.isArray(c) ? ` aria-label="${esc(namesOf(c))}"` : c?.ko ? ` aria-label="${esc(c.ko)}"` : ''}>${cellHtml(c)}</button>`).join('')}</div>`;
  const inkFour = (n) => n.querySelectorAll('[data-ko]').forEach((x) => x.replaceChildren(ink(x.dataset.ko, Math.min(30, 150 / (widthOf(x.dataset.ko, 1000) / 1000)), COLOR.cream, { k: .3, pad: 2 })));
  const tucked = (n) => { n.style.paddingBottom = 'calc(8px + var(--sb))'; return n; };
  // 네 칸에서 하나를 고른다. 다시 고른 답도 모두 싣는다(개정안 5-6. 엔진은 첫 답만 혼자 낸 근거로 센다). ok에는 처음에 맞혔는지를 넘긴다
  function pickOne(n, q, { right, idOf = (k) => `c${k}`, miss, win, wait = 760 }, ok) {
    let first = true;
    inkFour(n);
    const all = [...n.querySelectorAll('[data-i]')];
    all.forEach((b, k) => { b.onclick = async () => {
      const good = k === right;
      q.answer({ correct: good, selected: idOf(k), right: idOf(right) });
      const was = first && good; first = false;
      if (!good) { b.classList.add('no'); b.disabled = true; miss?.(); return; }
      all.forEach((x) => { x.disabled = true; if (x !== b) x.classList.add('no'); }); b.classList.add('ok');
      win?.(); await sleep(wait); ok(was);
    }; });
  }

  /* ── 간판을 읽고 들어간다 ── */
  async function sign({ pic, word, text }) {
    tone(false);
    scene(pic, { bw: 332, yc: 190, sh: 300 });
    const w = put(word, { color: inkOn() });
    await until((ok) => {
      const n = sheet(`<p class="say" style="margin-top:14px">${nl(L2(text) || T().signAsk)}</p>${goButton(ear(t().check), 'data-go', 'push')}`);
      let on = false;
      const hear = async () => { if (on) return; on = true; $('[data-go]', n).disabled = true; await sayWord(word); await K.light(w, { white: true }); ok(); };
      $('[data-go]', n).onclick = hear; shot.board.onclick = hear;
    });
    await reveal({ big: cap(mean(word) || word.split(' ').map(mean).join(' ')), small: '', size: 40 }, () => sayWord(word));
  }

  /* ── 새 말 하나: 스스로 읽고, 들어서 맞추고, 뜻을 안다 ── */
  async function say({ pic, who, text, word = null, intro, note, ob = null, on = null, fixed = [], shelf = null }) {
    counter(pic, { dim: true, shelf });
    fixed.forEach(([, x, at]) => settle(x, at, { drop: false }));
    if (ob && on) ob.forEach(([x]) => settle(x, on, { drop: false })); else if (ob) things(ob, { drop: false });
    const w = lines(text);
    await until((ok) => {
      const n = panel(`<p class="say" style="margin-top:10px;font-size:26px">${nl(L2(intro) || T().readSelf)}</p>${goButton(ear(t().check), 'data-go', 'push')}`);
      let on = false;
      const hear = async () => { if (on) return; on = true; $('[data-go]', n).disabled = true; await sayAs(who, text); w.lit(); play('achieve'); shot.cam.classList.remove('dim'); await sleep(260); ok(); };
      $('[data-go]', n).onclick = hear; shot.board.onclick = hear;
    });
    await until((ok) => {
      const n = panel(`<p class="say" style="font-size:38px;margin-top:2px">${esc(cap(mean(word ?? text)))}</p>${note ? `<p class="body" style="font-size:19px;line-height:1.36">${nl(L2(note))}</p>` : ''}<div class="push"></div><div class="dual">${earButton()}${goButton(esc(T().saidIt), 'data-go')}</div>`);
      K.fitLines($('.say', n), 26);
      const hear = () => sayAs(who, text);
      $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; $('[data-go]', n).onclick = ok;
    });
  }

  /* ── 새 낱말 여럿: 읽고 누르면 그것이 나온다 ── */
  async function meet({ pic, words, text, done }) {
    counter(pic);
    await until((ok) => {
      const n = panel(`<p class="say" style="font-size:24px;min-height:54px">${nl(L2(text) || T().meet)}</p><div class="words w${words.length} push">${words.map(([w], i) => `<button data-i="${i}" aria-label="${esc(w)}"><span data-ink></span><small></small></button>`).join('')}</div>${goButton(esc(t().next), 'data-go disabled')}`);
      const seen = new Set(), px = Math.min(words.length > 2 ? 32 : 42, (words.length > 2 ? 150 : 160) / Math.max(...words.map(([w]) => widthOf(w, 1000) / 1000)));
      let due = 0; // 물건을 세우는 예약. 잇달아 누르면 앞의 것을 버리고, 다음으로 넘어갈 때도 버려 마침 풀이의 물건을 지우지 않는다
      n.querySelectorAll('[data-i]').forEach((b, i) => {
        const [w, ob] = words[i], lw = liveWord(w, px, { color: COLOR.cream });
        $('[data-ink]', b).appendChild(lw.el);
        b.onclick = () => {
          sayWord(w);
          clear(); clearTimeout(due); due = later(() => { clear(); things([[ob, 1]]); }, 120); lines(w).lit();
          lw.all(COLOR.butter, { pop: !seen.has(i) }); $('small', b).textContent = mean(w);
          seen.add(i); if (seen.size === words.length) $('[data-go]', n).disabled = false;
        };
      });
      $('[data-go]', n).onclick = () => { clearTimeout(due); ok(); };
      showHand(n.querySelector('[data-i]'), 'hand:meet', 1600);
    });
    // 마침 풀이: done의 셋째가 풀이하는 말이다. 마지막에 누른 말 대신 그 말과 그 물건을 세운다. 없으면 판을 비우고 물건만 모두 세운다
    if (!done) return;
    clear(); if (done[2]) lines(done[2]).lit(); else bare();
    things(words.filter(([w]) => !done[2] || w === done[2]).map(([, ob]) => [ob, 1]), { drop: false });
    await flash(L2(done[0]), L2(done[1]));
  }

  /* ── 말이 오간다. 자료의 차례(turns)를 그대로 걷는다 ── */
  async function talk({ pic, who, shelf = null, prices = null, keep = null, cards = null, turns }, ctx) {
    const onshelf = counter(pic, { shelf });
    if (cards) (Array.isArray(cards) ? labels : signsOn)(cards); // 문마다 팻말이 붙은 사진. 배열이면 사진의 이름표 차례다
    if (keep) homeAgain(keep); // Day 37에 놓은 살림이 그대로 있다
    if (turns.some((x) => x.knock)) K.warm(['knock']);
    if (prices && PICS[pic].cards) priceCards(prices, PICS[pic]); // 값표가 붙은 진열장: 값을 보고 말한다
    if (turns[0].s || turns[0].put || turns[0].knock) panel('', talkSh()); // 점원의 말이나 놓이는 물건으로 시작하면 앞 걸음의 판을 비운다
    const S = { who, point: null, shelf: onshelf };
    // 낸 소리의 결과(끝까지 남 true, 나지 않음 false, 끊김 null)를 판의 글과 함께 S.said에 남긴다. 그 말을 듣고 답하는 걸음이 heardBy로 쓴다
    const staff = (text) => { const w = lines(text), p = sayAs(S.who, text); S.said = { text, p }; return p.then(() => w); };
    // 점원의 말만 나는 동안 판이 비어 있으면 기다리는지 눌러야 하는지 알 수 없다(시험관들의 답, 2026-12-20). 듣는 때라고 적어 둔다
    const hush = () => { if (!$('#sheet').textContent.trim()) panel(`<div class="row"><span class="ear" aria-hidden="true">${K.icon.ear}</span><p class="say" style="font-size:24px">${esc(T().hush)}</p></div>`, talkSh()); };
    const pointAt = (ob) => S.shelf?.forEach((x) => { x.classList.toggle('picked', x.dataset.ob === ob); x.classList.toggle('faded', Boolean(ob) && x.dataset.ob !== ob); x.classList.remove('taken'); });
    for (const turn of turns) {
      if (turn.heat) hot();
      if (turn.s) { if (turn.at) pointAt(turn.at); const p = staff(turn.s); if (turn.wait) { hush(); await p; await sleep(260); } } // 점원의 말. 듣는 동안 먼저 답해도 된다
      else if (turn.hear) await hearPick(S, turn); // 말을 듣고 뜻이 맞는 칸을 고른다
      else if (turn.clock) await shot.cam.querySelector('.dial').go(...turn.clock); // 벽시계가 그 시각까지 간다
      else if (turn.open) { await openUp(turn); S.shelf = null; }
      else if (turn.knock) { const w = lines(turn.line); S.said = { text: turn.line, p: play('knock') }; jolt(w.el); await sleep(turn.stay ?? 700); } // 문 두드리는 소리. 판에 똑똑이 남는다
      else if (turn.line && turn.face) S.said = await friendLine(turn);
      else if (turn.line && turn.by) { lines(turn.line); S.said = null; play('earn'); await sleep(420); } // 짧은 글은 판에 남긴 채 바로 답한다(읽는 단추와 소리가 없다)
      else if (turn.put && turn.on) { turn.put.forEach(([ob]) => settle(ob, turn.on)); play('earn'); await sleep(turn.stay ?? 700); } // 사진 속 정한 자리에 놓는다
      else if (turn.put) { if (turn.line) lines(turn.line); clear(); things(turn.put, turn.at ? { at: turn.at, base: turn.put.flatMap(([, n = 1]) => Array(n).fill(0)).map((_, i) => footOf() - (turn.lift?.[i] ?? 0)), tall: turn.tall ?? 1, wide: 400 } : {}); play('earn'); mate.hop(); await sleep(turn.stay ?? 700); } // line: 다른 사람이 한 말이 판에 남는다. at, lift, tall: 여럿을 차린 상은 자리(왼쪽에서 몇 %)와 안쪽으로 들인 만큼과 크기를 자료가 정한다
      else if (turn.total) { const n = totalOf(readOrder(S.seq ?? []).items ?? []); if (n) { await staff(priceLine(n)); await sleep(260); } } // 내가 마음대로 시킨 것의 값을 점원이 말한다
      else if (turn.clear) { clear(); pointAt(null); S.point = null; bare(); await sleep(200); }
      else if (turn.tell) await flash(L2(turn.tell[0]), L2(turn.tell[1]));
      else if (turn.eat) await eat(turn);
      else if (turn.tap) await tap(S, turn, pointAt);
      else if (turn.yn) await yesNo(S, turn, staff, pointAt);
      else if (turn.order || turn.free) await order(S, turn, pointAt);
      else if (turn.build) await sentence(S, turn);
      else if (turn.pick) await choose(S, turn);
      else if (turn.price) await howMuch(S, turn);
      else if (turn.who) S.who = turn.who; // 다음 손님이 온다
      else if (turn.pic) { const sh = turn.low ? Math.max(lowSh(turn.pic), 252) : talkSh(); counter(turn.pic, { hands: turn.hands, sh }); panel('', sh); S.shelf = null; await sleep(420); } // 장면이 바뀐다(비가 그친 창밖). 앞 장면의 판도 비운다. hands: 벽시계의 처음 시각, low: 글이 짧은 장면이라 판을 낮춘다
      if (turn.cool) cool();
    }
    cool();
    mate.hop(); play('achieve'); await sleep(620);
  }
  // 앞에 놓인 음식을 눌러 먹는다: 누를 때마다 그릇이 비어 간다. 묻는 것이 아니라 기록하지 않는다
  // eat: [가득한 그릇, 빈 그릇]. 두 그림은 너비가 같아 빈 그릇을 같은 자리 뒤에 깔아 두고 앞의 것을 옅게 한다
  async function eat({ eat: [full, empty], taps = 3, text }) {
    const list = [...shot.cam.querySelectorAll('.ob.got')].filter((x) => x.dataset.ob === full), x = list[0];
    if (!x) return;
    const plates = list.map((y) => { const p = document.createElement('img'); p.className = 'ob got under'; p.alt = ''; p.src = `assets/img/ob-${empty}.webp`; p.dataset.ob = empty; Object.assign(p.style, { left: y.style.left, bottom: y.style.bottom, width: y.style.width, opacity: 0 }); y.before(p); return p; });
    // 납작한 접시도 손끝으로 누르기 쉽게 그림 둘레까지 누를 자리로 둔다(높이 60px까지. 320 너비에서 46px). 그림 아래에 깔고 그림과 같은 일을 한다
    const wide = aimOf(shot.name, shot.opt).W, reach = list.map((y) => {
      const r = document.createElement('i'), h = ((parseFloat(y.style.width) / 100) * wide) / OB[full].r, up = Math.max(8, (60 - h) / 2);
      r.className = 'reach'; r.setAttribute('aria-hidden', 'true'); r.onclick = () => y.onclick?.();
      Object.assign(r.style, { left: `calc(${y.style.left} - 8px)`, width: `calc(${y.style.width} + 16px)`, bottom: `calc(${y.style.bottom} - ${up}px)`, height: `${h + up * 2}px` });
      y.before(r); return r;
    });
    await until((ok) => {
      panel(head(L2(text)), talkSh());
      let left = taps;
      list.forEach((y) => { live(y); y.onclick = () => {
        if (!left) return;
        left -= 1;
        plates.forEach((p) => { p.style.opacity = '1'; });
        list.forEach((z) => { z.style.opacity = String([0, .34, .66, .86][Math.min(3, Math.ceil((left / taps) * 3))]); if (!calm()) z.animate([{ transform: 'none' }, { transform: 'scale(1.05,.92)', offset: .35 }, { transform: 'none' }], { duration: 240, easing: 'ease-out' }); });
        if (left) return;
        list.forEach((z) => dead(z)); reach.forEach((r) => r.remove()); play('earn'); mate.hop(); sleep(760).then(() => { list.forEach((z) => z.remove()); ok(); });
      }; });
      showHand(x, 'hand:eat', 1100);
    });
  }
  // 이름을 몰라도 가리키면 된다
  async function tap(S, { tap: tag, text, word = '이거' }, pointAt) {
    pointAt(null); S.point = null;
    await until((ok) => {
      panel(head(L2(text)), lowSh());
      let on = false;
      S.shelf.forEach((x) => { live(x); x.onclick = async () => {
        if (on) return; on = true; S.point = x.dataset.ob; pointAt(S.point);
        const w = lines(word, { color: COLOR.coral });
        S.shelf.forEach((y) => { dead(y); });
        await sayMine(word); w.all(COLOR.cream);
        if (tag === 'learn') await flash(cap(mean(word)), '', () => sayMine(word));
        ok();
      }; });
      showHand(S.shelf[1] ?? S.shelf[0], 'hand:shelf', 1500);
    });
  }
  // 점원이 하나씩 가리키며 묻는다. 내가 바란 것이면 네, 아니면 아니요
  async function yesNo(S, { yn, want, text }, staff, pointAt) {
    const q = ask('turn', '이거요?', 'binary-choice'); // 무엇을 가리키든 같은 말을 알아듣는 문항이다
    for (const ob of yn) {
      pointAt(ob); staff('이거요?'); heardBy(q, S.said);
      const right = ob === want ? '네' : '아니요';
      await until((ok) => {
        const n = panel(`${head(L2(text) || T().ynWant, [[want, 1]])}<div class="duo push big">${['네', '아니요'].map((w) => `<button data-w="${w}" aria-label="${w}"><span data-ink></span></button>`).join('')}</div>`, talkSh());
        n.querySelectorAll('[data-w]').forEach((b) => {
          const lw = liveWord(b.dataset.w, 52, { color: COLOR.cream }); $('[data-ink]', b).appendChild(lw.el);
          b.onclick = async () => {
            const good = b.dataset.w === right;
            sayWord(b.dataset.w);
            // 누를 때마다 싣는다 — 가리킨 물건마다 정답이 다르니(바란 것이면 네, 아니면 아니요) 그 자리의 정답과 함께, 고쳐 누른 답까지
            q.answer({ correct: good, selected: b.dataset.w, right });
            if (!good) { b.classList.add('no'); jolt(b); return; }
            n.querySelectorAll('[data-w]').forEach((x) => { x.disabled = true; if (x !== b) x.classList.add('no'); }); lw.all(COLOR.butter, { pop: true });
            await sleep(560); ok();
          };
        });
      });
      if (ob === want) break;
    }
    // 점원의 「네!」도 소리 결과를 S.said에 남긴다. 판에 남은 이 말을 듣고 답하는 다음 걸음이 heardBy로 센다
    const w = lines('네!'); S.said = { text: '네!', p: sayAs(S.who, '네!') }; w.lit();
    clear(); things([[want, 1]]); play('earn'); mate.hop(); pointAt(null); S.shelf?.forEach((x) => x.classList.toggle('taken', x.dataset.ob === want));
    await sleep(1100);
  }
  // 조각 목록으로 말을 나눈다(「딸기 주스」처럼 빈칸이 든 조각도 한 조각이다). 이에요, 예요처럼 앞말에 붙는 조각은 빈칸 없이 이어진다
  const cutBy = (text, tiles) => {
    const out = [], byLen = [...new Set(tiles)].sort((a, b) => b.length - a.length);
    const glued = (rest) => byLen.some((g) => GLUE.has(g) && rest.startsWith(g));
    let rest = text;
    while (rest) { const hit = byLen.find((x) => rest === x || rest.startsWith(`${x} `) || (rest.startsWith(x) && glued(rest.slice(x.length)))); if (!hit) return null; out.push(hit); rest = rest.slice(hit.length).trimStart(); }
    return out;
  };
  // 점원이 못 알아듣는다
  const huh = async (S) => { const w = lines('네?'); jolt(w.el); mate.puzzled(); await sayAs(S.who, '네?'); };
  // 말한 대로 나온다
  async function order(S, turn, pointAt) {
    const { free = false, tiles, text } = turn, goal = turn.goal === 'point' ? [[S.point, 1]] : turn.goal ?? null;
    const say_ = typeof turn.order === 'string' ? turn.order : null, want = say_ ? cutBy(say_, tiles) : null;
    const q = say_ ? ask('line', say_, 'cup-compose') : null;
    let misses = 0, loose = 0; // loose: 틀리지는 않았지만 「하고」를 빼고 말한 횟수
    const wrong = (said) => { misses += 1; q?.answer({ correct: false, selected: said, right: say_ }); }; // 다시 지은 답도 모두 싣는다
    const seq = await build({
      text: L2(text) || (free ? T().orderFree : T().order), goal: free || turn.hide ? null : goal, tiles, want, // hide: 그림 대신 친구들의 글을 읽고 짓는다
      judge: async (got, n) => {
        // also: 물건 이름을 빼도 통하는 말(「하나 주세요」). 바란 물건이 그대로 나온다
        const said = joinTiles(got), other = turn.also?.includes(said), r = other ? { items: goal.map(([ob, k = 1]) => ({ ob, n: k, odd: false })) } : readOrder(got, { point: S.point });
        await (r.why ? readTiles(got) : other ? sayMine(said) : sayOrder(got, r.items, [say_])); // 읽을 수 없는 말은 통째 소리가 없으니 조각을 읽는다
        if (r.why) {
          wrong(said); await huh(S); setHead(n, T().why[r.why]);
          if (misses >= 2) q?.help('hint');
          return { hint: misses >= 2 };
        }
        const good = free ? !turn.fits || turn.fits(r.items) : sameItems(r.items, goal.map(([ob, k = 1]) => ({ ob, n: k })));
        clear(); things(r.items.map((x) => [x.ob, x.n])); S.shelf?.forEach((x) => x.classList.toggle('taken', x.dataset.ob === S.point && r.items.some((y) => y.ob === S.point)));
        const w = lines('네!'); S.said = { text: '네!', p: sayAs(S.who, '네!') }; play('earn'); // 판에 남는 「네!」를 듣고 고르는 걸음이 센다(Day 9, 11)
        // 「하고」를 익히는 주문을 「사과 포도 주세요」라고 해도 물건은 나온다. 틀린 말이 아니니 틀렸다고 적지 않고, 하고로 이어 한 번 더 말해 보게 한다
        if (good && want?.includes('하고') && !got.includes('하고')) { w.lit(); await sleep(700); setHead(n, T().withAnd); loose += 1; if (loose >= 2) q?.help('hint'); return { hint: loose >= 2 }; }
        if (good) { w.lit(); mate.hop(); q?.answer({ correct: true, selected: said, right: say_ }); await sleep(1250); return true; }
        wrong(said); mate.puzzled();
        setHead(n, free ? L2(turn.miss) || T().notThat : r.items.some((x) => x.odd) ? T().inCup : T().notThat);
        await sleep(900);
        if (misses >= 3) q?.help('hint');
        return { hint: misses >= 3 };
      },
    });
    if (free && turn.save) K.keepMine(turn.save, seq);
    S.seq = seq;
    if (!turn.stay) { clear(); pointAt(null); S.point = null; bare(); }
  }
  // 주문이 아닌 말 짓기. 받아 주는 차례는 자료에 적힌 것뿐이다
  // mine: 손님의 이름을 넣어 말한다(「저는 @이에요」, 꼬리는 이름의 받침을 따른다). hidden: 나라, 하는 일, 나이처럼 손님이 고르는 말이다.
  // 둘 다 지은 말을 기록에 남기지 않고 ○○로 적는다. hidden은 고를 수 있는 말의 소리를 모두 미리 받아, 무엇을 골랐는지 받는 요청으로 드러나지 않게 한다
  const choicesOf = (turn) => { const fix = (x) => x.replace('@이에요', `@${tailOf(myName())}`); return { list: [turn.build, ...(turn.also ?? [])].map(fix), right: fix(turn.build), secret: turn.mine ? MINE : turn.hidden ?? null }; };
  async function sentence(S, turn) {
    if (turn.mine) await loadAllPaths();
    const { list, right, secret } = choicesOf(turn), want = cutBy(right, turn.tiles), q = ask('line', secret ?? turn.build, 'cup-compose');
    if (turn.hidden) K.warm(list.map((x) => `hana:${x}`));
    const note = (said, good) => (secret ? (good ? secret : 'other') : said);
    let misses = 0, loose = 0;
    await build({
      text: L2(turn.text), goal: turn.goal, tiles: turn.tiles, want, label: turn.label ? L2(turn.label) : null,
      judge: async (got, n) => {
        const said = joinTiles(got), good = list.includes(said);
        if (good) { if (!turn.mine) await sayMine(said); q.answer({ correct: true, selected: note(said, true), right: secret ?? turn.build }); mate.hop(); return true; }
        await readTiles(got);
        const soft = linkLost(got, list, turn.tiles);
        if (soft) { setHead(n, soft); loose += 1; if (loose >= 2) q.help('hint'); return { hint: loose >= 2 }; }
        misses += 1; q.answer({ correct: false, selected: note(said, false), right: secret ?? turn.build });
        if (S.who) await huh(S);
        setHead(n, tailSlip(got, list, turn.tiles) ?? T().tryAgain);
        if (misses >= 2) q.help('hint');
        return { hint: misses >= 2 };
      },
    });
  }
  async function hearPick(S, { hear, opts, right, text }) {
    const q = ask('said', hear, 'single-choice'), at = shuffle(opts.map((_, i) => i)), say = () => sayAs(S.who, hear).then((r) => { if (r !== null) q.heard(r); });
    bare();
    await until((ok) => {
      const n = tucked(panel(`<div class="row" style="min-height:54px">${earButton()}<p class="say" style="font-size:24px">${nl(L2(text))}</p></div>${four(at.map((i) => L2(opts[i])))}`, talkSh()));
      $('[data-ear]', n).onclick = say; shot.board.onclick = say; later(say, 360);
      pickOne(n, q, { right: at.indexOf(right), idOf: (k) => `c${at[k]}`, miss: () => { lines(hear); q.help('hint'); say(); }, win: () => { play('earn'); lines(hear).lit(); }, wait: 1300 }, (v) => { shot.board.onclick = null; ok(v); });
    });
  }
  async function choose(S, turn) {
    const heard = shot.board.getAttribute('aria-label') ?? '', q = turn.right ? ask('turn', heard ? `${letters(heard)}${letters(turn.right)}` : turn.right, 'single-choice') : null;
    if (heard && S.said?.text === heard) heardBy(q, S.said); // 판의 말이 점원의 소리로 났을 때만, 그 소리가 끝난 뒤에 센다
    // 점원의 말은 판을 눌러 다시 듣는다. 틀리면 「네?」 뒤에 점원이 그 말을 한 번 더 한다 — 점원이 말하는 동안 먼저 눌러 첫 소리가 끊겼어도
    // 다시 끝까지 들은 때 센다(값 고르기의 miss와 같다)
    const hear = heard && S.who ? () => sayAs(S.who, heard).then((r) => { if (r !== null) q?.heard(r); }) : null;
    if (hear) shot.board.onclick = hear;
    try {
      await replies({
        text: L2(turn.text), goal: turn.goal, list: turn.keepOrder ? turn.pick : shuffle(turn.pick), right: turn.right ?? null,
        judge: async (x, good) => {
          await sayMine(x);
          if (!good) { q?.answer({ correct: false, selected: x, right: turn.right }); if (S.who) { await huh(S); if (heard) { lines(heard); await hear?.(); } } return false; }
          q?.answer({ correct: true, selected: x, right: turn.right ?? x });
          await sleep(260); return true;
        },
      });
    } finally { if (hear && shot.board.onclick === hear) shot.board.onclick = null; }
  }

  /* ── 손님의 말을 듣고 내가 내어 준다 ── */
  async function serve({ pic, shelf, rounds, text }) {
    counter(pic);
    for (const [i, [who, said, want]] of rounds.entries()) {
      const q = ask('said', said, 'action');
      clear(); bare();
      await until((ok) => {
        const n = panel(`<div class="row" style="min-height:52px">${earButton()}<p class="say" style="font-size:24px">${nl(L2(text) || T().serve)}</p></div><div class="goods push">${shelf.map((ob, k) => `<button data-i="${k}" aria-label="${esc(L2(OB[ob].name))}"><img src="assets/img/ob-${ob}.webp" alt="" style="height:${Math.round(Math.min(1, OB[ob].h / 22 + .16) * (tight() ? 54 : 62))}px"></button>`).join('')}</div>${goButton(esc(T().serveGo), 'data-go disabled', 'say-go')}`, talkSh());
        let closed = false; // 다 내준 뒤에는 늦게 걸린 소리와 귀 단추가 손님의 말을 다시 틀지 않는다
        const hear = async () => { if (closed) return; const r = await sayAs(who, said); if (r !== null) q.heard(r); };
        $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; later(hear, i ? 260 : 480);
        const out = []; let misses = 0, lock = false;
        const go = $('[data-go]', n);
        const show = () => { shot.cam.querySelectorAll('.ob.got').forEach((x) => x.remove()); const made = things(out, { drop: false }); made.forEach((x) => { live(x); x.onclick = () => { if (lock) return; const k = out.findIndex(([ob]) => ob === x.dataset.ob); out[k][1] -= 1; if (!out[k][1]) out.splice(k, 1); show(); }; }); go.disabled = !out.length; return made; };
        n.querySelectorAll('[data-i]').forEach((b, k) => { b.onclick = () => {
          if (lock || out.reduce((s, x) => s + x[1], 0) >= 6) return;
          const ob = shelf[k], had = out.find((x) => x[0] === ob); if (had) had[1] += 1; else out.push([ob, 1]);
          const made = show(), x = made.filter((y) => y.dataset.ob === ob).at(-1);
          if (!calm()) x?.animate([{ opacity: 0, transform: 'translateY(-16px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.3,.9,.4,1)' });
        }; });
        go.onclick = async () => {
          if (lock || !out.length) return;
          lock = true; go.disabled = true;
          const good = sameItems(out.map(([ob, k]) => ({ ob, n: k })), want.map(([ob, k = 1]) => ({ ob, n: k })));
          if (good) { closed = true; q.answer({ correct: true, selected: said, right: said }); lines(said).lit(); play('earn'); mate.hop(); sayAs(who, said); await sleep(1350); ok(); return; }
          misses += 1; q.answer({ correct: false, selected: 'other', right: said }); // 다시 담은 답도 싣는다. 담은 물건은 넘기지 않는다
          mate.puzzled(); jolt($('.goods', n)); out.length = 0; show();
          if (misses >= 2) { lines(said); q.help('hint'); } // 두 번 어긋나면 글로도 보여 준다
          await hear(); lock = false;
        };
        if (!i) showHand($('[data-ear]', n), 'hand:serve', 2600);
      });
    }
  }

  /* ── 친구에게 건넨다: 친구가 바라는 것을 글로 읽고, 그 친구 앞에 놓아 준다 ── */
  // rounds: [친구, 그 친구의 말, 건넬 물건]. 친구 넷은 목소리가 없어 글로만 말하고, 맞게 건네면 나의 말로 읽는다. 자리는 그림의 seats(왼쪽부터 솔리오, 노야, 유주, 비토)
  const SEAT = { solio: 0, noya: 1, yuzu: 2, bito: 3 };
  async function share({ pic, foods, rounds, text }) {
    counter(pic, { alone: true });
    for (const [i, [who, said, want]] of rounds.entries()) {
      const q = ask('page', said, 'single-choice'), w = lines(said), list = shuffle(foods);
      await until((ok) => {
        const n = panel(`<div class="row want who"><img src="assets/img/${FACE[who]}.webp" alt=""><p class="say" style="font-size:24px"><b>${esc(T().names[who])}</b><span data-say>${nl(i ? T().shareAsk : L2(text) || T().shareAsk)}</span></p></div><div class="goods push">${list.map((ob, k) => `<button data-i="${k}" aria-label="${esc(L2(OB[ob].name))}"><img src="assets/img/ob-${ob}.webp" alt="" style="height:${Math.round(Math.min(1, OB[ob].h / 22 + .16) * (tight() ? 54 : 62))}px"></button>`).join('')}</div>`, talkSh());
        let misses = 0, lock = false;
        n.querySelectorAll('[data-i]').forEach((b, k) => { b.onclick = async () => {
          if (lock) return;
          const ob = list[k], good = ob === want;
          q.answer({ correct: good, selected: ob, right: want }); // 다시 고른 답도 싣는다
          if (!good) { misses += 1; jolt(b); b.classList.add('no'); if (misses >= 2) { retell(n, mean(said)); q.help('hint'); } return; } // 두 번 어긋나면 뜻을 보여 준다
          lock = true; n.querySelectorAll('[data-i]').forEach((y) => { y.disabled = true; y.classList.toggle('no', y !== b); });
          things([[ob, 1]], { at: [PICS[pic].seats[SEAT[who]]], wide: 21, tall: .86, mark: 'given' });
          w.lit(); play('earn'); await sayMine(said); await sleep(520); ok();
        }; });
      });
    }
    play('achieve'); await sleep(620);
  }

  /* ── 키오스크: 그림 속 화면을 직접 눌러 시킨다 ── */
  // where: 두 칸에서 here를 고른다 → list: [말, 물건, 값] 네 칸에서 order의 것을 그 수만큼 누른다 → push: 더 권하는 창마다 아니요 → 주문 → pay(카드 그림 이름)가 있으면 결제
  // 화면의 말은 누르면 나의 말로 읽고, 권하는 창은 who가 묻는다. 아래 판에는 무엇을 할지만 적는다
  async function kiosk({ pic, who, where, here, list, order: wants, push = [], pay = null, text }) {
    counter(pic, { sh: lowSh(pic), alone: true });
    const P = PICS[pic], a = aimOf(pic, shot.opt), W = (a.W * P.box[2]) / 100, H = (a.Hp * P.box[3]) / 100, u = W / 318, unit = (s) => widthOf(s, 1000) / 1000;
    const kio = document.createElement('div'); kio.className = 'kio'; bare().appendChild(kio);
    const felt = (s, px, c = COLOR.brown) => ink(s, px, c, { pad: 2, k: .35 });
    const guide = (pair, small = '') => panel(`${head(L2(pair))}${small ? `<p class="body" style="font-size:18px;margin-top:6px">${esc(small)}</p>` : ''}`, lowSh(pic));
    const fill = (cls, html) => { kio.className = `kio ${cls}`; kio.innerHTML = html; if (!calm()) kio.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 }); return [...kio.querySelectorAll('button')]; };
    // 여기서 먹을지 가져갈지
    let q = ask('page', here, 'binary-choice');
    await until((ok) => {
      guide(text.where, T().kioskTap);
      const px = Math.min(62 * u, (W * .4) / Math.max(...where.map(unit)));
      fill('two', where.map((w) => `<button aria-label="${esc(w)}"></button>`).join('')).forEach((b, i, all) => {
        const w = where[i]; b.appendChild(felt(w, px));
        b.onclick = async () => {
          const good = w === here; sayWord(w);
          q.answer({ correct: good, selected: w, right: here }); // 다시 누른 답도 싣는다
          if (!good) { jolt(b); b.classList.add('no'); return; }
          all.forEach((x) => { x.disabled = true; x.classList.toggle('no', x !== b); }); b.classList.add('on'); play('earn'); await sleep(900); ok();
        };
      });
    });
    // 무엇을 몇 개
    const left = new Map(wants), got = new Map(), sum = () => [...got].reduce((s, [w, n]) => s + n * list.find((x) => x[0] === w)[2], 0);
    q = null;
    const asked = new Map(wants.map(([w]) => [w, ask('page', w, 'single-choice')])), slips = new Set(); // slips: 틀리게 누르고 아직 바로잡지 않은 것
    await until((ok) => {
      guide(text.list);
      const px = Math.min(27 * u, (W * .42) / Math.max(...list.map(([w]) => unit(w))));
      const btns = fill('four_', `${list.map(([w, ob]) => `<button aria-label="${esc(w)}"><img src="assets/img/ob-${ob}.webp" alt="" style="height:${Math.round(Math.min(.88, OB[ob].h / 22 + .16) * 62 * u)}px"><span data-name></span><span data-won></span><i data-n></i></button>`).join('')}<p class="sum"></p>`);
      const total = () => $('.sum', kio).replaceChildren(felt('모두', 22 * u), felt(won(sum()), 22 * u));
      total();
      let lock = false;
      btns.forEach((b, i) => {
        const [w, , price] = list[i]; $('[data-name]', b).appendChild(felt(w, px)); $('[data-won]', b).appendChild(felt(won(price), 19 * u));
        b.onclick = async () => {
          if (lock) return;
          sayWord(w);
          const good = left.get(w) > 0, want = good ? w : [...left].find(([, n]) => n > 0)?.[0];
          if (!got.get(w) || !good || slips.has(w)) asked.get(want).answer({ correct: good, selected: w, right: want }); // 다시 누른 답도 싣는다
          if (!good) { slips.add(want); jolt(b); return; }
          slips.delete(w);
          got.set(w, (got.get(w) ?? 0) + 1); left.set(w, left.get(w) - 1);
          b.classList.add('on'); if (got.get(w) > 1 || left.get(w)) $('[data-n]', b).replaceChildren(felt(String(got.get(w)), 26 * u, RED)); total();
          if (!calm()) $('img', b).animate([{ transform: 'none' }, { transform: 'scale(1.12)', offset: .4 }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
          if ([...left.values()].some((n) => n > 0)) return;
          lock = true; btns.forEach((x) => { x.disabled = true; }); play('earn'); await sleep(900); ok();
        };
      });
    });
    // 더 사라고 권하는 창. 거절할 때까지 하나씩 뜬다
    for (const [k, line] of push.entries()) {
      const p = ask('page', line, 'binary-choice');
      await until((ok) => {
        guide(text.push[k]);
        const box = document.createElement('div'); box.className = 'pop';
        const rows = line.split(' '), px = Math.min(36 * u, (W * .74) / Math.max(...rows.map(unit)));
        box.innerHTML = `<button class="line_" aria-label="${esc(line)}"></button>${['네', '아니요'].map((w) => `<button data-w="${w}" aria-label="${w}"></button>`).join('')}`;
        rows.forEach((r) => $('.line_', box).appendChild(felt(r, px)));
        kio.appendChild(box); kio.classList.add('dim_');
        if (!calm()) box.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
        const hear = () => sayAs(who, line); $('.line_', box).onclick = hear; later(hear, 240);
        box.querySelectorAll('[data-w]').forEach((b) => {
          b.appendChild(felt(b.dataset.w, 34 * u));
          b.onclick = async () => {
            const good = b.dataset.w === '아니요';
            p.answer({ correct: good, selected: b.dataset.w, right: '아니요' }); // 다시 누른 답도 싣는다
            if (!good) { b.classList.add('no'); jolt(b); sayWord(b.dataset.w); return; }
            box.querySelectorAll('button').forEach((x) => { x.disabled = true; }); b.classList.add('on');
            await sayWord('아니요'); await sleep(200); box.remove(); kio.classList.remove('dim_'); ok();
          };
        });
      });
    }
    // 시킨 것을 보고 주문, 이어서 결제
    const stage = async (word, pair, after) => until((ok) => {
      guide(pair);
      const b = $('.act', kio); b.disabled = false; b.setAttribute('aria-label', word); b.replaceChildren(felt(word, 40 * u, COLOR.cream)); b.classList.remove('done');
      b.onclick = async () => { b.disabled = true; b.classList.add('done'); await sayWord(word); await after?.(); ok(); };
    });
    const rows = wants.map(([w, n]) => [w, n, list.find((x) => x[0] === w)]);
    fill('bill', `<div class="what">${rows.map(([, n, [, ob]]) => Array.from({ length: n }, () => `<img src="assets/img/ob-${ob}.webp" alt="" style="height:${Math.round((n > 1 ? 60 : 88) * u)}px">`).join('')).join('')}</div><p class="sum"></p><button class="act"></button>`);
    $('.sum', kio).replaceChildren(felt('모두', 27 * u), felt(won(sum()), 27 * u));
    await stage('주문', text.send, pay ? null : () => sleep(300));
    if (pay) await stage('결제', text.pay, async () => {
      // 카드가 투입구로 들어간다
      const [l, top, w] = P.slot, c = document.createElement('img');
      c.className = 'ob got'; c.alt = ''; c.src = `assets/img/ob-${pay}.webp`;
      Object.assign(c.style, { left: `${l + w * .28}%`, top: `${top - .6}%`, width: `${w * .44}%` }); shot.cam.appendChild(c);
      if (!calm()) await c.animate([{ opacity: 0, transform: 'translateY(150%)' }, { opacity: 1, transform: 'translateY(60%)', offset: .45 }, { opacity: 1, transform: 'translateY(0)' }], { duration: 720, easing: 'cubic-bezier(.3,.8,.3,1)' }).finished.catch(() => {});
      await sleep(260);
    });
    play('achieve'); await sleep(700);
  }

  /* ── 손님이 묻는다: 진열장과 내 앞을 보고 있는지, 어디 있는지 답한다 ── */
  // shelf는 저쪽 진열장, near는 내 앞 계산대에 놓인 물건이다. rounds: [누가, 묻는 말, 찾는 물건]. 맞는 답은 자료에 적지 않고 그림이 정한다(street-days.mjs haveRights).
  // 있다고 답하면 손님이 그 물건을 가져가 자리가 빈다. 다음 손님이 같은 물건을 찾으면 이번에는 없다
  async function have({ pic, shelf, near = [], answers, rounds, text }) {
    const far = counter(pic, { shelf }), here = near.length ? things(near.map((x) => [x, 1]), { drop: false, mark: 'near' }) : [], all = [...far, ...here], rights = haveRights({ shelf, near, answers, rounds });
    all.forEach((x) => x.classList.remove('taken'));
    const point = (ob) => all.forEach((x) => { x.classList.toggle('picked', x.dataset.ob === ob); x.classList.toggle('faded', Boolean(ob) && x.dataset.ob !== ob); });
    const two = answers.length === 2, long = Math.max(...answers.map((x) => widthOf(x, 1000) / 1000)); // 둘이면 나란히, 셋이면 한 줄씩
    for (const [i, [who, said, ob]] of rounds.entries()) {
      const q = ask('said', said, 'single-choice'), right = rights[i], there = right === answers.at(-1) ? null : all.find((x) => x.dataset.ob === ob);
      bare(); point(null);
      await until((ok) => {
        const n = panel(`<div class="row" style="min-height:54px">${earButton()}<p class="say" style="font-size:24px">${nl(L2(text))}</p></div><div class="${two ? 'duo push big' : 'picks push'}">${answers.map((w) => `<button data-w="${esc(w)}" aria-label="${esc(w)}">${two ? '<span data-ink></span>' : ''}</button>`).join('')}</div>`, talkSh());
        const px = two ? Math.min(46, 142 / long) : Math.min(tight() ? 28 : 31, 318 / long), btns = [...n.querySelectorAll('[data-w]')];
        const face = (b, color) => (two ? $('[data-ink]', b) : b).replaceChildren(ink(b.dataset.w, px, color, { k: .35 }));
        let lock = false;
        const hear = async () => { if (lock) return; const r = await sayAs(who, said); if (r !== null) q.heard(r); }; // 맞힌 뒤에는 묻는 말을 다시 틀지 않는다
        $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; later(hear, i ? 320 : 480);
        btns.forEach((b) => { face(b, COLOR.cream); b.onclick = async () => {
          if (lock) return;
          const w = b.dataset.w, good = w === right;
          q.answer({ correct: good, selected: w, right }); // 다시 고른 답도 싣는다
          if (!good) { b.classList.add('no'); jolt(b); mate.puzzled(); lines(said); q.help('hint'); hear(); return; } // 어긋나면 묻는 말을 글로도 보여 주고 다시 들려준다
          lock = true; shot.board.onclick = null;
          btns.forEach((x) => { x.disabled = true; x.classList.toggle('no', x !== b); }); face(b, COLOR.butter);
          lines(said).lit(); point(there ? ob : null); play('earn'); mate.hop();
          await sayMine(w); there?.classList.add('taken'); await sleep(560); ok();
        }; });
      });
    }
    point(null); clear('near');
  }

  /* ── 값: 카드의 숫자를 읽고, 듣고, 묻는다 ── */
  const won = (n) => n.toLocaleString('en-US');
  const RED = '#C23B2A';
  function priceCards(list, P) {
    shot.cam.querySelectorAll('.pcard').forEach((x) => x.remove());
    const a = aimOf(shot.name, shot.opt);
    return list.map((n, i) => {
      const [l, top, w, h] = P.cards[i], b = document.createElement('button');
      b.className = 'pcard'; b.disabled = true; b.setAttribute('aria-label', won(n));
      Object.assign(b.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` });
      const px = Math.min(((a.Hp * h) / 100) * .62, (((a.W * w) / 100) * .84) / (widthOf('0,000', 1000) / 1000));
      b.show = (v, color = COLOR.brown) => b.replaceChildren(...(v == null ? [] : [ink(won(v), px, color, { pad: 2, k: .3 })]));
      b.show(n); b.n = n;
      shot.cam.appendChild(b);
      return b;
    });
  }
  // 들은 값을 숫자로 고른다
  async function howMuch(S, { price, text, opts }) {
    const said = shot.board.getAttribute('aria-label'), q = ask('said', sayPrice(price), 'single-choice');
    if (S.said?.text === said) heardBy(q, S.said);
    const list = opts ?? [price, ...shuffle([1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 12000].filter((x) => x !== price)).slice(0, 3)].sort((a, b) => a - b);
    await until((ok) => {
      const n = tucked(panel(`<div class="row" style="min-height:54px">${earButton()}<p class="say" style="font-size:24px">${nl(L2(text) || T().howMuch)}</p></div>${four(list.map(won))}`, talkSh()));
      const hear = () => sayAs(S.who, said).then((r) => { if (r !== null) q.heard(r); });
      $('[data-ear]', n).onclick = hear; shot.board.onclick = hear;
      // 걸음을 마치면 판의 다시 듣기를 뗀다(뒤 차례에서 판을 눌러 닫힌 문항의 값을 다시 듣지 않게)
      pickOne(n, q, { right: list.indexOf(price), idOf: (k) => String(list[k]), miss: hear, win: () => play('earn') }, (v) => { if (shot.board.onclick === hear) shot.board.onclick = null; ok(v); });
    });
  }
  async function cards({ pic, shelf, cards: list, rounds = 4, done = null, text: intro = null }) {
    const P = PICS[pic];
    counter(pic, { shelf });
    const made = priceCards(list, P);
    await until((ok) => {
      const n = panel(`<p class="say" style="font-size:24px;min-height:54px">${nl(L2(intro) || T().readPrice)}</p><div class="cols n${list.length}">${list.map((x) => `<p><span>${won(x)}</span><b></b></p>`).join('')}</div>${goButton(esc(t().next), 'data-go disabled', 'push')}`, talkSh());
      const seen = new Set();
      made.forEach((b, i) => { b.disabled = false; b.onclick = () => {
        const text = sayPrice(list[i]); lines(text).lit(); sayMine(text);
        seen.add(i); made.forEach((x, k) => x.show(x.n, seen.has(k) ? RED : COLOR.brown));
        const at = n.querySelectorAll('.cols b')[i]; const num = text.replace(/ 원$/, ''); at.replaceChildren(ink(num, Math.min(30, (342 / list.length - 8) / (widthOf(num, 1000) / 1000)), COLOR.cream, { k: .3, pad: 2 })); // 「육천팔백」처럼 긴 값은 칸 너비에 맞춘다
        if (seen.size === list.length) $('[data-go]', n).disabled = false;
      }; });
      $('[data-go]', n).onclick = ok;
      showHand(made[0], 'hand:price', 1500);
    });
    if (done) await flash(L2(done[0]), L2(done[1])); // 값표를 다 읽은 뒤, 듣고 고르기 앞에서 「천」을 풀어 준다
    made.forEach((x) => x.show(x.n));
    for (const want of shuffle(list).slice(0, rounds)) {
      const text = sayPrice(want), q = ask('said', text, 'single-choice');
      bare();
      await until((ok) => {
        const n = panel(`<div class="row" style="margin-top:14px">${earButton()}<p class="say" style="font-size:26px">${nl(T().tapPrice)}</p></div>`, talkSh());
        const hear = () => sayMine(text).then((r) => { if (r !== null) q.heard(r); });
        $('[data-ear]', n).onclick = hear; later(hear, 380);
        let lock = false;
        made.forEach((b, i) => { b.disabled = false; b.onclick = async () => {
          if (lock) return;
          const good = list[i] === want;
          q.answer({ correct: good, selected: String(list[i]), right: String(want) }); // 다시 누른 답도 싣는다
          if (!good) { jolt(b); hear(); return; }
          lock = true; b.show(b.n, RED); lines(text).lit(); play('earn'); await sleep(900); b.show(b.n); ok();
        }; });
      });
    }
  }

  /* ── 숫자판: 눌러서 듣고, 듣고 누른다 ── */
  async function digits({ pic = 'terminal', keys, old = [], rounds = 5, text = null }) {
    tone(false);
    scene(pic, { bw: PICS[pic].bw, yc: PICS[pic].yc, sh: talkSh(), dim: false });
    bare();
    const name = (k) => sino(k), big = (k) => lines(name(k), { max: 92 });
    const pad = (open, text, ear_) => panel(`<div class="row" style="min-height:${tight() ? 50 : 56}px">${ear_ ? earButton() : ''}<p class="say" style="font-size:24px">${nl(text)}</p></div><div class="pad push">${Array.from({ length: 9 }, (_, i) => `<button data-n="${i + 1}" aria-label="${i + 1}"${open.includes(i + 1) ? '' : ' disabled'}><b>${i + 1}</b><small></small></button>`).join('')}</div>`, talkSh());
    await until((ok) => {
      const n = tucked(pad(keys, L2(text) || T().digitsRead)), seen = new Set();
      n.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => { const k = Number(b.dataset.n); big(k).lit(); $('small', b).replaceChildren(ink(name(k), 19, COLOR.butter, { k: .3, pad: 2 })); const r = sayWord(name(k)); seen.add(k); if (seen.size === keys.length) r.then(() => sleep(380)).then(ok); }; });
      showHand(n.querySelector('[data-n]:not([disabled])'), 'hand:digits', 1500);
    });
    const list = []; while (list.length < rounds) list.push(...shuffle([...keys, ...old]).filter((k, i) => i || k !== list.at(-1)));
    for (const k of list.slice(0, rounds)) {
      const q = ask('said', name(k), 'single-choice');
      bare();
      await until((ok) => {
        const n = tucked(pad([...keys, ...old], T().digitsTap, true)), hear = () => sayWord(name(k)).then((r) => { if (r !== null) q.heard(r); });
        $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; later(hear, 380);
        let lock = false;
        n.querySelectorAll('[data-n]').forEach((b) => { b.onclick = async () => {
          if (lock) return;
          const got = Number(b.dataset.n), good = got === k;
          q.answer({ correct: good, selected: String(got), right: String(k) }); // 다시 누른 답도 싣는다
          if (!good) { b.disabled = true; jolt(b); hear(); return; }
          lock = true; b.classList.add('ok'); big(k).lit(); play('earn'); await sleep(760); ok();
        }; });
      });
    }
  }

  /* ── 값 묻기: 물건을 가리키고, 묻고, 들은 값을 적는다 ── */
  async function asks({ pic, who, shelf, prices, rounds = 3 }) {
    const on = counter(pic, { shelf }), made = priceCards(prices, PICS[pic]), left = new Set(shelf.map((_, i) => i)), S = { who };
    made.forEach((x) => x.show(null));
    for (let r = 0; r < rounds; r += 1) {
      bare();
      const at = await until((ok) => {
        panel(head(T().asks), lowSh());
        on.forEach((x, i) => { x.classList.remove('picked'); x.classList.toggle('faded', !left.has(i)); if (!left.has(i)) return; live(x); x.onclick = () => { on.forEach((y, j) => { dead(y); y.classList.toggle('faded', j !== i); }); x.classList.add('picked'); ok(i); }; });
        if (!r) showHand(on[1], 'hand:shelf', 1500);
      });
      left.delete(at);
      await sentence(S, { build: '이거 얼마예요?', tiles: shuffle(['이거', '얼마예요?', r % 2 ? '네' : '주세요']), text: T().asksSay, goal: [[shelf[at], 1]] });
      const said = `${sayPrice(prices[at])}이에요.`, q = ask('said', sayPrice(prices[at]), 'single-choice'), list = [...new Set([prices[at], ...shuffle(prices), ...shuffle([1000, 2000, 3000, 4000, 5000, 6000])])].slice(0, 4).sort((a, b) => a - b);
      bare();
      await until((ok) => {
        const n = tucked(panel(`<div class="row" style="min-height:54px">${earButton()}<p class="say" style="font-size:24px">${nl(T().asksPick)}</p></div>${four(list.map(won))}`, talkSh()));
        const hear = () => sayAs(who, said).then((z) => { if (z !== null) q.heard(z); });
        $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; later(hear, 320);
        pickOne(n, q, { right: list.indexOf(prices[at]), idOf: (k) => String(list[k]), miss: hear, win: () => { made[at].show(prices[at], RED); lines(said).lit(); play('earn'); mate.hop(); }, wait: 1200 }, ok);
      });
      made[at].show(prices[at]);
    }
    play('achieve'); await sleep(420);
  }

  /* ── 하나, 둘, 셋: 누를 때마다 하나씩 늘어난다 ── */
  async function count({ pic, ob, first = null, then, note, after }) {
    counter(pic);
    const pass = async (names, text, hot) => {
      clear(); bare();
      await until((ok) => {
        const n = panel(`<p class="say" style="font-size:25px;min-height:58px;margin-top:6px">${nl(text)}</p>${goButton(`<span class="plus">+</span>${pics([[ob, 1]], 42)}`, 'data-go', 'push')}`, talkSh());
        let k = 0;
        $('[data-go]', n).onclick = async () => {
          if (k >= names.length) return;
          k += 1; const name = names[k - 1], b = $('[data-go]', n);
          shot.cam.querySelectorAll('.ob.got').forEach((x) => x.remove()); things([[ob, k]], { drop: false });
          const w = lines(name, { max: 84, color: hot ? (i) => (i === 0 ? COLOR.coral : COLOR.cream) : COLOR.cream });
          const r = sayWord(name);
          if (k === names.length) { b.disabled = true; await r; w.lit(); play('achieve'); mate.hop(); await sleep(900); ok(); }
        };
        showHand($('[data-go]', n), 'hand:count', 1400);
      });
    };
    if (first) await pass(first, T().countOne, false);
    await pass(then, L2(note), true);
    if (after) await flash(L2(after[0]), L2(after[1]));
  }

  /* ── 말의 뼈대: 조각마다의 뜻을 보고, 한 자리만 바꿔 다른 말을 만든다 ── */
  async function frame({ chunks, gloss, whole, swap, note, quick = false }) {
    tone(false);
    scene('board', { bw: 352, yc: 178, sh: 352 });
    const b = bare(), a = aimOf('board', shot.opt), BW = (a.W * PICS.board.box[2]) / 100, k_ = K.dim().k;
    // 붙는 꼬리(예요, 이에요 같은 것)는 따로 누르는 조각이어도 앞 말에 바짝 붙인다. 띄우면 「진희 예요」처럼 틀린 띄어쓰기로 보인다
    const gapW = .85, gaps = (list) => list.filter((c, i) => i && !GLUE.has(c)).length, glued = (list, i) => Boolean(i && GLUE.has(list[i]));
    const total = chunks.reduce((s, c) => s + widthOf(c, 1000) / 1000, 0) + gapW * gaps(chunks), px = Math.min(72 * k_, (BW * .9) / total);
    const row = document.createElement('div'); row.className = 'chunks'; row.style.gap = `${px * gapW}px`; b.appendChild(row);
    const cells = chunks.map((c, i) => { const lw = liveWord(c, px, { color: COLOR.cream }), x = document.createElement('button'); x.className = 'chunk'; x.setAttribute('aria-label', c); if (glued(chunks, i)) x.style.marginLeft = `${-px * gapW}px`; x.appendChild(lw.el); row.appendChild(x); return { x, lw, c }; });
    // quick: 이미 여러 번 지어 본 문장이면 조각을 하나씩 눌러 보는 앞 단계 없이 바로 바꿔 끼운다
    if (!quick) await until((ok) => {
      const n = panel(`<p class="say" style="font-size:24px;min-height:30px">${nl(T().bones)}</p><div class="gloss n${chunks.length}">${chunks.map(() => '<p></p>').join('')}</div><p class="say" data-whole style="font-size:30px;min-height:36px;margin-top:14px"></p>${goButton(esc(t().next), 'data-go disabled', 'push')}`);
      const seen = new Set(), slots = n.querySelectorAll('.gloss p');
      // 아직 차례가 아닌 조각은 옅게 두어 어디까지가 한 조각인지 보인다(어느 것을 먼저 눌러도 된다)
      const dim = () => { const next = chunks.findIndex((_, i) => !seen.has(i)); cells.forEach(({ x }, i) => x.classList.toggle('later', next >= 0 && i > next && !seen.has(i))); };
      dim();
      cells.forEach(({ x, lw, c }, i) => { x.onclick = () => {
        sayWord(c); lw.all(COLOR.butter, { pop: true });
        slots[i].textContent = L2(gloss[i]); seen.add(i); dim();
        if (seen.size === chunks.length) { $('[data-whole]', n).textContent = L2(whole); $('[data-go]', n).disabled = false; later(() => sayMine(joinTiles(chunks)), 600); }
      }; });
      $('[data-go]', n).onclick = ok;
      showHand(cells[0].x, 'hand:bones', 1500);
    });
    if (note) await flash(L2(note[0]), L2(note[1]));
    if (!swap) return;
    // 바꿔 끼우기: 아는 낱말이면 무엇이든 들어간다. 바꿀 자리가 여럿이면(swap이 목록) 자리마다 한 줄이고, 두 자리를 함께 바꿔 볼 수 있다
    const slots = [swap].flat().map((s) => ({ at: s.at ?? 0, words: s.words })), now_ = [...chunks], touched = new Set();
    const fit = slots.map((s) => fitTiles(s.words)).reduce((a, b) => (b.px < a.px ? b : a));
    const words = slots.flatMap((s, r) => s.words.map((w) => ({ w, r })));
    await until((ok) => {
      const n = panel(`<p class="say" style="font-size:24px;min-height:54px">${nl(T().swapIn)}</p>${slots.map((s, r) => `<div class="tiles" data-row="${r}" style="margin-top:8px">${s.words.map((w) => { const i = words.findIndex((x) => x.w === w && x.r === r); return `<button class="tl" data-i="${i}" aria-label="${esc(w)}" style="width:${plateW(w, fit.px, fit.pad)}px;height:${fit.h}px"></button>`; }).join('')}</div>`).join('')}<p class="say" data-mean style="font-size:28px;min-height:34px;margin-top:${slots.length > 1 ? 12 : 18}px"></p>${goButton(`${esc(t().next)}<small>0/${Math.min(3, words.length)}</small>`, 'data-go disabled', 'push')}`);
      const seen = new Set(), all = [...n.querySelectorAll('[data-i]')], byI = (i) => all.find((x) => Number(x.dataset.i) === i);
      if (quick) { // 앞 단계가 없으니 처음 문장의 소리와 뜻부터 보인다
        $('[data-mean]', n).textContent = L2(whole); later(() => { if (!seen.size) sayMine(joinTiles(chunks)); }, 500);
        cells.forEach(({ x, lw, c }) => { x.onclick = () => { sayWord(c); lw.all(COLOR.butter, { pop: true }); }; });
      }
      words.forEach(({ w, r }, i) => { const x = byI(i), { at } = slots[r]; x.appendChild(plate(w, plateW(w, fit.px, fit.pad), fit.h, fit.px)); x.onclick = () => {
        words.forEach((y, j) => { if (y.r === r) byI(j).classList.toggle('used', j === i); });
        now_[at] = w; touched.add(at);
        const text = joinTiles(now_);
        const p2 = Math.min(72 * k_, (BW * .9) / (now_.reduce((s, c) => s + widthOf(c, 1000) / 1000, 0) + gapW * gaps(now_)));
        row.style.gap = `${p2 * gapW}px`;
        cells.forEach((c, k) => { c.x.style.marginLeft = glued(now_, k) ? `${-p2 * gapW}px` : ''; });
        // 칠판 조각을 누르면 지금 적힌 낱말을 읽는다(첫 단계의 옛 낱말과 옛 문장이 아니라)
        cells.forEach((c, k) => { const lw = liveWord(now_[k], p2, { color: touched.has(k) ? COLOR.butter : COLOR.cream }); c.x.replaceChildren(lw.el); c.x.setAttribute('aria-label', now_[k]); c.x.onclick = () => { sayWord(now_[k]); lw.all(COLOR.butter, { pop: true }); }; });
        if (!calm()) cells[at].x.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 200 });
        // 바꿀 조각이 두 줄이고 뜻도 두 줄이면(320 너비 Day 18) 「다음」 단추와 붙지 않을 만큼 뜻 글을 줄인다
        const p = $('[data-mean]', n), go = $('[data-go]', n);
        sayMine(text); p.style.fontSize = '28px'; p.textContent = mean(text);
        for (let k = 27; k >= 20 && go.offsetTop - p.offsetTop - p.offsetHeight < 10; k -= 1) p.style.fontSize = `${k}px`;
        seen.add(i); const need = Math.min(3, words.length), small = $('[data-go] small', n);
        const done = seen.size >= need && slots.every((s) => touched.has(s.at)); // 자리가 둘이면 두 자리를 다 바꿔 봐야 한다
        if (small) small.textContent = done ? '' : `${Math.min(seen.size, need - 1)}/${need}`;
        if (done) go.disabled = false;
        else if (slots.length > 1 && seen.size >= need - 1) { const r2 = slots.findIndex((s) => !touched.has(s.at)); if (r2 >= 0) showHand(n.querySelector('[data-row="' + r2 + '"] .tl'), 'hand:swap:row', 200, n.closest('#phone')); } // 한 줄만 바꿔 보고 멈추면 아직 안 바꾼 줄을 한 번 짚어 준다
      }; });
      $('[data-go]', n).onclick = ok;
    });
  }

  /* ── 메뉴판, 안내문, 영수증: 줄을 읽고 찾는다 ── */
  // rows: [왼쪽, 오른쪽?, { big }?]. 줄마다 그림의 자리(slots)가 있으면 거기, 없으면 고르게 나눈다
  // low: 아래 판이 높은 걸음을 낮은 화면에서 볼 때, 줄들을 아래 판에 가려지지 않는 만큼 안에 모은다(판을 먼저 세우고 부른다). 줄 자리가 사진에 박힌 판(slots)은 마지막 줄이 보이게 사진을 올린다
  function page(pic, rows, { tap: live = false, low = false, two = false } = {}) {
    const P = PICS[pic], a = aimOf(pic, shot.opt), b = bare(), W = (a.W * P.box[2]) / 100, H = (a.Hp * P.box[3]) / 100, dark = P.tone === 'dark', unit = (s) => widthOf(s, 1000) / 1000, u = a.W / 390;
    const weigh = rows.map((r) => r[2]?.big ?? 1), sum = weigh.reduce((x, y) => x + y, 0), pad = P.pad ?? 5;
    const edge = K.dim().H - (shot.opt.sh ?? 356) + 4, foot = low ? Math.min(100 - pad, ((edge - a.y - (a.Hp * P.box[1]) / 100) / H) * 100) : 100 - pad;
    if (low && P.slots) { const [s, h] = P.slots[rows.length - 1], yc = edge - H * ((s + h) / 100 - .5) - K.dim().st; if (yc < (shot.opt.yc ?? 190)) { shot.opt = { ...shot.opt, yc }; K.aim(); } }
    let y = pad;
    const spots = rows.map((_, i) => { if (P.slots) return P.slots[i]; const h = ((foot - pad) * weigh[i]) / sum, out = [y, h]; y += h; return out; });
    const base = dark ? COLOR.cream : COLOR.brown, each = rows.map(([l, r = '', o = {}], i) => (two ? Math.min(((H * spots[i][1]) / 100) * .36, (W - 30 * u) / Math.max(unit(l), unit(r)), (o.max ?? 44) * u) : Math.min(((H * spots[i][1]) / 100) * .6, (W - 30 * u) / (unit(l) + (r ? unit(r) + (P.gap ?? .5) : 0)), (o.max ?? 44) * u * (o.big ?? 1)))); // two: 한 줄에 다 안 들어가는 짧은 광고는 왼쪽 글 밑에 오른쪽 글을 적는다
    const px = Math.min(...each.filter((_, i) => !(rows[i][2]?.big > 1)));
    return rows.map(([l, r = '', o = {}], i) => {
      const x = document.createElement(live ? 'button' : 'div'), p = o.big > 1 ? Math.min(each[i], px * 1.5) : px;
      x.className = `rowb${o.mid ? ' mid' : ''}${two ? ' two' : ''}`; x.setAttribute('aria-label', `${l} ${r}`.trim());
      Object.assign(x.style, { top: `${spots[i][0]}%`, height: `${spots[i][1]}%`, padding: `0 ${15 * u}px` });
      const draw = (c) => x.replaceChildren(ink(l, p, c, { pad: 3, k: .4 }), ...(r ? [ink(r, p, c, { pad: 3, k: .3 })] : []));
      draw(o.color ?? base); b.appendChild(x);
      return { x, l, r, say: rowSay(rows[i]), draw, lit: () => { draw(COLOR[o.lit] ?? (dark ? COLOR.butter : RED)); if (dark) x.classList.add('lit'); }, plain: () => { draw(o.color ?? base); x.classList.remove('lit'); } }; // 붉은 띠 위의 줄은 자료가 색을 정한다(lit)
    });
  }
  const sheetPic = (pic, sh, low = false) => { tone(false); scene(pic, { bw: PICS[pic].bw ?? 340, yc: PICS[pic].yc ?? 250, sh, dim: false, low }); shot.cam.querySelectorAll('.pcard,.dial,.train').forEach((x) => x.remove()); };
  const recede = (boxes, seen, now) => boxes.forEach((x, k) => { x.style.opacity = k !== now && seen.has(k) && seen.size < boxes.length ? .42 : ''; }); // 읽은 것은 옅게 물러나고, 다 읽으면 모두 다시 또렷하다
  async function menu({ pic, rows, text, finds = [], two = false, done }) {
    sheetPic(pic, 260);
    const made = page(pic, rows, { tap: true, two });
    await until((ok) => {
      const n = panel(`<p class="say" style="font-size:25px;min-height:58px">${nl(L2(text))}</p><p class="say" data-mean style="font-size:32px;min-height:40px;margin-top:6px"></p>${goButton(esc(t().next), 'data-go disabled', 'push')}`);
      const seen = new Set();
      made.forEach((m, i) => { m.x.onclick = () => { sayWord(m.say); seen.add(i); made.forEach((y) => { if (y !== m) y.plain(); }); m.lit(); recede(made.map((y) => y.x), seen, i); $('[data-mean]', n).textContent = cap(mean(m.say)); if (seen.size === made.length) $('[data-go]', n).disabled = false; }; });
      $('[data-go]', n).onclick = ok;
      showHand(made[0].x, 'hand:menu', 1600);
    });
    for (const { q: text2, right } of finds) {
      const fresh = page(pic, rows, { tap: true, two }), q = ask('page', right, 'single-choice');
      await until((ok) => {
        panel(`<p class="say" style="font-size:28px;margin-top:16px">${nl(L2(text2))}</p>`);
        let lock = false;
        fresh.forEach((m) => { m.x.onclick = async () => {
          if (lock) return;
          const good = m.l === right;
          q.answer({ correct: good, selected: m.l, right }); // 다시 누른 답도 싣는다
          if (!good) { jolt(m.x); return; }
          lock = true; m.lit(); play('earn'); sayWord(m.say); await sleep(900); ok();
        }; });
      });
    }
    if (done) await flash(L2(done[0]), L2(done[1]));
  }
  const choice = (o) => (Array.isArray(o?.[0]) || o?.ko ? o : L2(o));
  // 읽고 묻는 한 가지를 고른다. id는 문항의 이름(기록에 쓴다)
  async function reading({ pic, rows, id, text, opts = null, right, tapRow = false, done }) {
    sheetPic(pic, tapRow ? 220 : 300);
    const made = page(pic, rows, { tap: tapRow }), q = ask('page', id, 'single-choice');
    await until((ok) => {
      const at = opts ? shuffle(opts.map((_, i) => i)) : [];
      const n = panel(`<p class="say" style="font-size:24px;min-height:54px">${nl(L2(text))}</p>${opts ? four(at.map((i) => choice(opts[i]))) : ''}`);
      if (opts) { tucked(n); pickOne(n, q, { right: at.indexOf(right), idOf: (k) => `c${at[k]}`, win: () => play('earn'), wait: 900 }, ok); return; }
      let lock = false; // 다시 누른 답도 싣는다
      made.forEach((m, i) => { m.x.onclick = async () => { if (lock) return; const good = i === right; q.answer({ correct: good, selected: `c${i}`, right: `c${right}` }); if (!good) { jolt(m.x); return; } lock = true; m.lit(); play('earn'); await sleep(900); ok(); }; });
    });
    if (done) await flash(L2(done[0]), L2(done[1]));
  }

  /* ── 듣기 한 편: 두 사람의 말을 듣고 무슨 일인지 고른다. 맞힌 뒤에는 글로도 본다 ── */
  async function listen({ pic, id, talk: script, text, opts, right, cards = null }) {
    counter(pic, { dim: true }); if (cards) labels(cards);
    const q = ask('talk', id, 'single-choice'), at = shuffle(opts.map((_, i) => i));
    let token = 0;
    // 한 줄이라도 소리가 나지 않았으면(false) 끝까지 읽고 false를 낸다. 들은 것으로 세지 않는다(lib/record.mjs)
    const roll = async () => { const mine = (token += 1); let all = true; for (const { w, t: line } of script) { const r = await play(`${w}:${line}`); if (r === null || mine !== token) return null; if (r === false) all = false; await sleep(280); if (mine !== token) return null; } return all; };
    await until((ok) => {
      const n = tucked(panel(`<div class="row" style="min-height:54px">${earButton()}<p class="say" style="font-size:24px">${nl(L2(text))}</p></div>${four(at.map((i) => choice(opts[i])))}`));
      const hear = () => roll().then((r) => { if (r !== null) q.heard(Boolean(r)); });
      $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; later(hear, 420);
      pickOne(n, q, { right: at.indexOf(right), idOf: (k) => `c${at[k]}`, miss: hear, win: () => { token += 1; K.hush(); shot.cam.classList.remove('dim'); if (Array.isArray(opts[right]?.[0])) things(opts[right]); play('earn'); mate.hop(); }, wait: 1100 }, ok);
    });
    token += 1;
    await until((ok) => {
      clear(); bare();
      const n = panel(`<div class="script">${script.map(({ t: line }, i) => `<button data-i="${i}" aria-label="${esc(line)}"><span data-ink style="display:block;height:${Math.ceil(Math.min(22, 320 / (widthOf(line, 1000) / 1000))) + 4}px"></span><small>${esc(cap(mean(line)))}</small></button>`).join('')}</div>${goButton(esc(t().next), 'data-go', 'push')}`, Math.max(talkSh(), 112 + script.length * 54));
      n.querySelectorAll('[data-i]').forEach((b, i) => { const { w, t: line } = script[i], px = Math.min(22, 320 / (widthOf(line, 1000) / 1000)); $('[data-ink]', b).appendChild(ink(line, px, w === 'hana' ? COLOR.butter : COLOR.cream, { k: .3, pad: 2 })); b.onclick = () => { lines(line); play(`${w}:${line}`); }; });
      $('[data-go]', n).onclick = ok;
    });
  }

  /* ── 문자: 친구들의 글을 읽고 답을 짓는다 ── */
  const FACE = { mongle: 'f-mongle', noya: 'f-noya', yuzu: 'f-yuzu', bito: 'f-bito', solio: 'f-solio', moru: 'f-moru' };
  // 그림이 없는 모임 사람은 이름 첫 글자를 둥근 판에 적는다
  const TINT = { 진희: '#F2D7C8', 재영: '#EFE2C2', 범수: '#D6E2EA', 린: '#E5D8EA', 톰: '#DDE6CF', 볼드: '#D9E6DF' };
  function thread(pic = 'chat') {
    const P = PICS[pic], a = aimOf(pic, shot.opt), W = (a.W * P.box[2]) / 100, u = W / 264, b = bare();
    const box = document.createElement('div'); box.className = 'thread'; b.appendChild(box);
    return (({ who = null, me = false, text }) => {
      const row = document.createElement('div'); row.className = `msg${me ? ' me' : ''}`;
      // 글이 설 너비: 문자 칸(판의 89%)에서 말풍선 안쪽 여백과, 친구 글이면 얼굴과 그 사이를 뺀다
      const inner = W * .89, room = inner - 24 * u - (me ? 2 : 42 * u + 9), px0 = 25 * u;
      let rows = [text];
      const told = text.match(/[^.?!]+[.?!]+/g)?.map((x) => x.trim()) ?? [];
      if (widthOf(text, px0 * .86) > room && told.length > 1 && told.join(' ') === text && told.every((r) => widthOf(r, px0 * .8) <= room)) rows = told; // 두 문장이면 문장마다 한 줄
      else if (widthOf(text, px0 * .86) > room) { rows = []; let cur = ''; for (const w of wordsOf(text)) { const next = cur ? `${cur} ${w}` : w; if (widthOf(next, px0) > room && cur) { rows.push(cur); cur = w; } else cur = next; } rows.push(cur); } // 조금 줄여 한 줄에 들면 한 줄로 둔다
      const px = Math.min(px0, room / Math.max(...rows.map((r) => widthOf(r, 1000) / 1000))), w = Math.max(...rows.map((r) => widthOf(r, px))) + 24 * u, h = rows.length * px * 1.24 + 17 * u;
      const bub = document.createElement('div'); bub.className = 'bub'; Object.assign(bub.style, { width: `${w}px`, height: `${h}px`, flex: 'none' });
      const bg = tile('', w, h, { base: me ? COLOR.butter : '#FFFFFF' }); bg.classList.add('bg');
      const txt = document.createElement('div'); txt.className = 'txts'; txt.style.gap = `${px * .24}px`; rows.forEach((r) => txt.appendChild(ink(r, px, COLOR.brown, { pad: 0, k: .35 })));
      txt.setAttribute('role', 'img'); txt.setAttribute('aria-label', text); txt.lang = 'ko'; // 글자를 그림으로 그리므로 화면 읽기 프로그램에는 글로 준다
      bub.append(bg, txt);
      if (who && FACE[who]) { const f = document.createElement('img'); f.src = `assets/img/${FACE[who]}.webp`; f.alt = T().names[who]; f.style.width = f.style.height = `${42 * u}px`; row.appendChild(f); }
      else if (who) { const f = tile([...who][0], Math.round(42 * u), Math.round(42 * u), { px: 21 * u, base: TINT[who] ?? '#EFE2C2' }); f.classList.add('init'); f.removeAttribute('aria-hidden'); f.setAttribute('role', 'img'); f.setAttribute('aria-label', L2(PEOPLE[who]) || who); row.appendChild(f); }
      row.appendChild(bub); box.appendChild(row);
      if (!calm()) row.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
      const tall = () => [...box.children].reduce((s, c) => s + c.offsetHeight + 9, -9);
      while (tall() > box.clientHeight && box.children.length > 1) box.firstChild.remove(); // 넘치면 위의 글부터 올라가 사라진다
    });
  }
  async function chat({ msgs, asks = [], reply = null, after = [], done = null }) {
    tone(false);
    scene('chat', { bw: 264, yc: 206, sh: talkSh(), dim: false });
    const add = thread();
    sheet('');
    for (const m of msgs) { add(m); play('earn'); await sleep(680); }
    for (const { id, text, opts, right } of asks) {
      const q = ask('page', id, 'single-choice'), at = shuffle(opts.map((_, i) => i)), face = (o) => typeof o === 'string' && FACE[o];
      await until((ok) => {
        const n = tucked(panel(`<p class="say" style="font-size:24px;min-height:54px">${nl(L2(text))}</p>${four(at.map((i) => (face(opts[i]) ? ' ' : choice(opts[i]))))}`, talkSh()));
        n.querySelectorAll('[data-i]').forEach((b, k) => { const o = opts[at[k]]; if (face(o)) b.innerHTML = `<span class="facecell"><img src="assets/img/${FACE[o]}.webp" alt="">${esc(T().names[o])}</span>`; });
        pickOne(n, q, { right: at.indexOf(right), idOf: (k) => `c${at[k]}`, win: () => play('earn') }, ok);
      });
    }
    if (!reply) return;
    // 답이 여럿이면(Day 20의 내 소개 네 줄) 하나씩 지어 차례로 보낸다
    const turns = [reply].flat();
    if (turns.some((r) => r.mine)) await loadAllPaths();
    let last = null;
    for (const r of turns) {
      const sent = await answer(r);
      sheet(''); add({ me: true, text: r.mine ? named(sent) : sent }); play('achieve');
      if (!r.mine) await saySent(sent);
      await sleep(300);
      last = { r, sent };
    }
    for (const m of after) { add(m); play('earn'); await sleep(820); }
    if (done) { await flash(L2(done), T().sent); return; } // 이야기를 닫는 글이라 스스로 넘길 때까지 남긴다
    const { r, sent } = last;
    await flash(r.mine ? T().iAm(myOwn()) : L2(r.mean) || mean(sent), T().sent, r.mine ? null : () => saySent(sent), { stay: false });
  }
  // 문자 답 하나를 짓는다. 보낸 말(놓은 조각을 이은 글. 이름 조각은 @ 그대로)을 낸다
  async function answer(reply) {
    const { list, right, secret } = choicesOf(reply), want = cutBy(right, reply.tiles), q = ask('line', secret ?? reply.build, 'cup-compose');
    if (reply.hidden) K.warm(list.map((x) => `hana:${x}`));
    const note = (said, good) => (secret ? (good ? secret : 'other') : said);
    let misses = 0, loose = 0, sent = '';
    await build({
      text: L2(reply.text), goal: reply.goal, tiles: reply.tiles, want, label: T().send,
      judge: async (got, n) => {
        // free: 말이 되는 주문이면 무엇을 시켜도 보낸다. goal: 그 물건이 나오는 주문이면 차례가 달라도 된다(「주세요」로 끝나는 답일 때만. 다른 답의 goal은 곁에 보이는 그림이다)
        const said = joinTiles(got), r = isOrder(reply) ? readOrder(got) : null;
        const good = list.includes(said) || Boolean(r?.items?.length && (reply.free || sameItems(r.items, reply.goal.map(([ob, k = 1]) => ({ ob, n: k })))));
        if (good) { q.answer({ correct: true, selected: note(said, true), right: secret ?? reply.build }); sent = said; return true; }
        const soft = linkLost(got, list, reply.tiles);
        if (soft) { setHead(n, soft); loose += 1; if (loose >= 2) q.help('hint'); return { hint: loose >= 2 }; }
        misses += 1; q.answer({ correct: false, selected: note(said, false), right: secret ?? reply.build }); // 다시 지은 답도 싣는다
        setHead(n, tailSlip(got, list, reply.tiles) ?? (r?.why ? T().why[r.why] : T().tryAgain)); if (misses >= 2) q.help('hint');
        return { hint: misses >= 2 };
      },
    });
    return sent;
  }

  /* ── 끝소리에 따라 달라지는 꼬리: 이에요/예요, 이/가, 은/는, 을/를, 과/와 ── */
  // after: 꼬리 뒤에 늘 붙는 말(「학생이 아니에요」의 「 아니에요」). 줄마다 다르면(「칫솔과 치약」) 그 줄의 끝 칸에 적는다(rule.show의 셋째, items의 넷째).
  // 판에는 그대로 서고, 소리와 기록은 낱말과 꼬리와 함께다
  // 아요와 어요는 줄기의 끝 홀소리를 보고 고르고, 만나서 줄어든다(오 + 아요 → 와요). 줄어든 꼴은 rule.show의 넷째, items의 다섯째다. 맞히면 두 조각이 그 꼴로 바뀐다
  async function ending({ pic = 'board', pair, items, rule, done, after = '' }) {
    tone(false);
    scene(pic, { bw: 352, yc: 178, sh: 320 });
    const boxW = (aimOf(pic, shot.opt).W * PICS[pic].box[2]) / 100, wideOf = (x) => widthOf(x, 1000) / 1000;
    await until((ok) => {
      const row = document.createElement('div'); row.className = 'chunks col'; bare().appendChild(row);
      const joined = rule.show.filter((r) => r[3]), px3 = joined.length ? Math.min(52 * K.dim().k, (boxW * .92) / (Math.max(...joined.map(([w, e, , m]) => wideOf(w) + wideOf(e) + wideOf(m))) + 2.1)) : 0;
      rule.show.forEach(([w, e, own, merged]) => {
        if (!merged) return;
        const all = endingSay({ after }, w, e, own, merged), last = [...w].length - 1, x = document.createElement('button');
        x.className = 'chunk chunks'; x.setAttribute('aria-label', all); x.onclick = () => sayMine(all);
        const [plus, to] = ['plus', 'to'].map((c) => { const s = document.createElement('span'); s.className = c; s.style.width = `${px3 * (c === 'to' ? .6 : .34)}px`; s.style.margin = `0 ${px3 * (c === 'to' ? .28 : .3)}px`; return s; });
        x.append(liveWord(w, px3, { color: (i, p) => (i === last && p === 1 ? COLOR.coral : COLOR.cream) }).el, plus, liveWord(e, px3, { color: COLOR.butter }).el, to, liveWord(merged, px3, { color: COLOR.cream }).el);
        row.appendChild(x);
      });
      rule.show.forEach(([w, e, own, merged]) => { if (merged) return; const n = [...w].length, m = [...e].length, all = endingSay({ after }, w, e, own), a = liveWord(all, Math.min(60 * K.dim().k, (boxW * .9) / wideOf(all)), { color: (i, p) => (i >= n && i < n + m ? COLOR.butter : i === n - 1 && p === 2 ? COLOR.coral : COLOR.cream) }), x = document.createElement('button'); x.className = 'chunk'; x.setAttribute('aria-label', all); x.appendChild(a.el); x.onclick = () => sayMine(all); row.appendChild(x); });
      const n = panel(`<p class="say" style="font-size:25px;margin-top:8px">${nl(L2(rule.text))}</p>${goButton(esc(t().next), 'data-go', 'push')}`);
      $('[data-go]', n).onclick = ok;
    });
    const longer = pair.reduce((x, y) => ([...y].length > [...x].length ? y : x));
    for (const [w, right, means, own, merged = null] of items) {
      const tail = own ?? after, whole = endingSay({ after }, w, right, own, merged), q = ask('line', whole, 'binary-choice'), b = bare(), px = Math.min(96 * K.dim().k, (boxW * .88) / wideOf(w + longer + tail));
      const lw = liveWord(w, px, { color: COLOR.cream }), hole = document.createElement('span'), row = document.createElement('div');
      row.className = 'chunks'; row.style.gap = '0px'; hole.className = 'hole'; Object.assign(hole.style, { width: `${widthOf(longer, px)}px`, height: `${px}px` }); row.append(lw.el, hole); b.appendChild(row); // 빈칸은 늘 긴 꼬리의 너비라 길이로 답을 알 수 없다
      if (tail) row.appendChild(liveWord(tail, px, { color: COLOR.cream }).el);
      await until((ok) => {
        const n = panel(`<p class="say" style="font-size:26px;min-height:34px;margin-top:4px">${esc(cap(L2(means)))}</p><div class="duo push big">${pair.map((x) => `<button data-w="${x}" aria-label="${x}"><span data-ink></span></button>`).join('')}</div>`, 300);
        n.querySelectorAll('[data-w]').forEach((x) => {
          const l2 = liveWord(x.dataset.w, 46, { color: COLOR.cream }); $('[data-ink]', x).appendChild(l2.el);
          x.onclick = async () => {
            const good = x.dataset.w === right;
            q.answer({ correct: good, selected: x.dataset.w, right }); // 다시 고른 답도 싣는다
            if (!good) { x.classList.add('no'); jolt(x); return; }
            n.querySelectorAll('[data-w]').forEach((y) => { y.disabled = true; if (y !== x) y.classList.add('no'); }); l2.all(COLOR.butter, { pop: true });
            hole.style.width = `${widthOf(right, px)}px`; hole.replaceChildren(liveWord(right, px, { color: COLOR.butter }).el); hole.classList.add('on'); lw.all(COLOR.butter);
            play('earn');
            if (merged) { await sleep(520); const m = liveWord(merged, px * 1.12, { color: COLOR.butter }); row.replaceChildren(m.el); if (!calm()) m.el.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' }); }
            await sayMine(whole); await sleep(merged ? 620 : 340); ok();
          };
        });
      });
    }
    if (done) await flash(L2(done[0]), L2(done[1]));
  }

  /* ── 번호를 부른다. 내 번호가 들리면 손을 든다 ── */
  async function call({ pic, who, rounds }) {
    counter(pic, { alone: true });
    const P = PICS[pic];
    for (const { mine, calls } of rounds) {
      shot.cam.querySelectorAll('.slipno').forEach((x) => x.remove());
      bare();
      const a = aimOf(pic, shot.opt), [l, top, w, h] = P.slip, s = document.createElement('div');
      s.className = 'slipno'; Object.assign(s.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` });
      s.appendChild(ink(String(mine), ((a.Hp * h) / 100) * .78, COLOR.brown, { pad: 2, k: .35 })); shot.cam.appendChild(s);
      const right = calls.find((c) => c.n === mine), q = ask('said', right.say, 'single-choice');
      await until((ok) => {
        const n = panel(`<p class="say" style="font-size:27px;margin-top:10px">${nl(T().callAsk)}</p>${goButton(esc(T().callMe), 'data-go', 'push')}`);
        let now_ = null, over = false;
        (async () => {
          await sleep(700);
          for (let k = 0; !over; k = (k + 1) % calls.length) {
            now_ = calls[k]; bare();
            const r = await play(`${who}:${now_.say}`); if (over || r === null) return;
            if (now_.n === mine) q.heard(Boolean(r));
            await sleep(1500);
          }
        })();
        $('[data-go]', n).onclick = async () => {
          if (over || !now_) return;
          const good = now_.n === mine, w2 = lines(String(now_.n), { max: 92 });
          q.answer({ correct: good, selected: String(now_.n), right: String(mine) }); // 다시 누른 답도 싣는다
          if (!good) { jolt(w2.el); const p = $('.say', n); p.innerHTML = nl(T().callNo); later(() => { if (p.isConnected) p.innerHTML = nl(T().callAsk); }, 1400); return; }
          over = true; w2.lit(); play('achieve'); $('[data-go]', n).disabled = true; await sleep(950); ok();
        };
      });
    }
    shot.cam.querySelectorAll('.slipno').forEach((x) => x.remove());
  }

  /* ── 내 목소리로: 내 차례에 말하고, 처음부터 끝까지 이어 듣는다. 하고 싶은 사람만 한다 ── */
  async function voice({ pic, who, talk: script }) {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return;
    counter(pic);
    const go = await until((ok) => {
      const n = panel(`<p class="say" style="font-size:28px;margin-top:2px">${nl(T().voice)}</p><p class="body" style="font-size:17px">${nl(T().voiceNote)}</p>${goButton(`${K.icon.mic}<span>${esc(T().voiceOn)}</span>`, 'data-go', 'push')}<button class="txt" data-skip>${esc(T().voiceSkip)}</button>`);
      $('[data-go]', n).onclick = () => ok(true); $('[data-skip]', n).onclick = () => ok(false);
    });
    if (!go) return;
    // 마이크 허락을 묻는 동안이나 녹음하는 동안 길을 나가면(닫기) 마이크를 닫고 이 걸음의 남은 일(그리기, 녹음 재생)을 버린다
    let stream = null, left = false;
    const takes = new Map(), drop = () => { left = true; stream?.getTracks().forEach((x) => x.stop()); stream = null; K.mic(false); };
    K.onLeave(drop);
    try { K.mic(true); stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { K.mic(false); if (left) return new Promise(() => {}); await flash(T().voiceNo, ''); return; }
    if (left) { drop(); return new Promise(() => {}); }
    for (const [i, { me, t: line }] of script.entries()) {
      if (!me) { const w = lines(line); await play(`${who}:${line}`); w.all(COLOR.cream); await sleep(200); continue; }
      await until((ok) => {
        const px = Math.min(34, 338 / (widthOf(line, 1000) / 1000));
        const n = panel(`<div class="row">${earButton()}<p class="body" style="margin:0;font-size:18px">${esc(cap(mean(line)))}</p></div><div data-ink style="margin-top:18px;min-height:44px"></div>${goButton(`${K.icon.mic}<span>${esc(T().rec)}</span>`, 'data-go', 'push')}<button class="txt" data-next style="visibility:hidden">${esc(t().next)}</button>`);
        $('[data-ink]', n).appendChild(ink(line, px, COLOR.butter, { k: .35 })); Object.assign($('[data-ink]', n), { lang: 'ko' }).setAttribute('aria-label', line); $('[data-ink]', n).setAttribute('role', 'img');
        const hear = () => sayMine(line); $('[data-ear]', n).onclick = hear; later(hear, 300);
        const b = $('[data-go]', n); let rec = null, limit = 0;
        b.onclick = () => {
          if (rec) { rec.stop(); return; }
          if (!stream) { ok(); return; }
          K.hush(); const bits = []; rec = new MediaRecorder(stream);
          rec.ondataavailable = (e) => { if (e.data.size) bits.push(e.data); };
          rec.onstop = async () => { clearTimeout(limit); if (left) { rec = null; return; } const blob = new Blob(bits, { type: rec.mimeType }); rec = null; takes.set(i, blob); b.classList.remove('on'); $('span', b).textContent = T().recAgain; $('[data-next]', n).style.visibility = 'visible'; await K.playBlob(blob); };
          rec.start(); b.classList.add('on'); $('span', b).textContent = T().recStop; limit = setTimeout(() => rec?.stop(), 1800 + [...line].length * 320);
        };
        $('[data-next]', n).onclick = () => { if (rec) return; K.hush(); ok(); };
      });
    }
    drop();
    // 전체 듣기를 다시 누르면 앞 차례를 멈추고 처음부터 듣는다(두 차례가 겹치지 않는다)
    let pass = 0;
    const whole = async () => { const mine = (pass += 1); K.hush(); for (const [i, { me, t: line }] of script.entries()) { if (mine !== pass) return; const w = lines(line); if (me) w.all(COLOR.butter); const r = me && takes.has(i) ? await K.playBlob(takes.get(i)) : await play(`${me ? 'hana' : who}:${line}`); if (r === null || mine !== pass) return; await sleep(160); } mate.hop(); };
    await until((ok) => {
      const n = panel(`<p class="say" style="font-size:32px;margin-top:6px">${nl(T().voiceAll)}</p>${goButton(`${K.icon.ear}<span>${esc(T().voicePlay)}</span>`, 'data-play', 'push')}<button class="txt" data-go>${esc(t().next)}</button>`);
      $('[data-play]', n).onclick = whole; $('[data-go]', n).onclick = () => { K.hush(); ok(); }; later(whole, 500);
    });
    takes.clear();
  }

  /* ── 이름표, 꼬리표, 번호판: 하나씩 눌러 읽고, 들은 사람이나 번호를 찾는다 ── */
  // title: 판에 걸린 말(「셀프」). cards: 칸마다의 글(이름, 나라, 번호. '@'는 손님의 이름). rounds: [{ who, say, right }] 그 사람의 말을 듣고 맞는 칸(right)을 누른다
  // read: false면 이미 읽은 이름표라 듣고 찾기부터 한다. 이름표와 판의 높이를 돌려준다(노선도 map이 이어 쓴다)
  async function tags({ pic, title = null, cards: list, rounds = [], text, ask: askText, read = true }) {
    const P = PICS[pic], spots = P.cards ?? [P.box], mine = list.includes('@');
    if (mine) await loadAllPaths();
    tone(false);
    // 맨 아래 이름표가 판의 그늘에 묻히는 낮은 화면에서는 판을 그만큼 낮춘다(글이 길면 판이 저절로 커진다)
    const d = K.dim(), end = (Math.max(...spots.map(([, t, , h]) => t + h)) / 100) * d.pw * (P.size[1] / P.size[0]);
    const sh = d.desk ? talkSh() : Math.max(236, Math.min(talkSh(), Math.round(d.H - 30 - end)));
    scene(pic, { bw: P.bw ?? 330, yc: P.yc ?? 230, sh, dim: false, low: sh < talkSh(), see: cardsView(P, Boolean(title)) });
    bare();
    const top = title ? lines(title) : null;
    if (top) { shot.board.setAttribute('role', 'button'); shot.board.tabIndex = 0; shot.board.onclick = () => { top.lit(); sayWord(title); const p = $('[data-mean]'); if (p) p.textContent = cap(mean(title)); }; }
    shot.cam.querySelectorAll('.pcard').forEach((x) => x.remove());
    // 글씨 크기는 카메라 안의 크기(사진을 처음 놓은 너비)로 잰다. 사진이 커지고 작아지면 함께 커지고 작아진다
    const W0 = shot.base, H0 = (W0 * P.size[1]) / P.size[0], face = (c) => (c === '@' ? myName() : String(c));
    const made = list.map((c, i) => {
      const [l, top, w, h] = spots[i], b = document.createElement('button'), label = face(c);
      b.className = 'pcard tagc'; b.disabled = true; b.setAttribute('aria-label', label);
      Object.assign(b.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` });
      const px = Math.min(((H0 * h) / 100) * (P.fill ?? .58), (((W0 * w) / 100) * .8) / (widthOf(label, 1000) / 1000));
      b.show = (color = COLOR.brown) => b.replaceChildren(ink(label, px, color, { pad: 2, k: .3 }));
      b.show(); shot.cam.appendChild(b);
      return b;
    });
    const meanCard = (c) => (c === '@' ? myOwn() : PEOPLE[c] ? L2(PEOPLE[c]) : cap(mean(cardSay(c))));
    if (read) await until((ok) => {
      const stand = mine && !K.state().name?.ko ? `<p class="body" style="font-size:17px;margin-top:4px">${nl(T().standIn)}</p>` : '';
      const n = panel(`<p class="say" style="font-size:24px;min-height:54px">${nl(L2(text) || T().tagsRead)}</p>${stand}<p class="say" data-mean style="font-size:30px;min-height:38px;margin-top:6px"></p>${goButton(esc(t().next), 'data-go disabled', 'push')}`, sh);
      if (stand) aimLow(Math.max(...spots.map(([, top, , h]) => top + h)));
      const seen = new Set();
      made.forEach((b, i) => { b.disabled = false; b.onclick = () => {
        if (list[i] !== '@') sayWord(cardSay(list[i]));
        seen.add(i); made.forEach((x, k) => x.show(k === i ? RED : COLOR.brown)); recede(made, seen, i);
        $('[data-mean]', n).textContent = meanCard(list[i]);
        if (seen.size === made.length) $('[data-go]', n).disabled = false;
      }; });
      $('[data-go]', n).onclick = ok;
    });
    made.forEach((x) => { x.show(); x.style.opacity = ''; x.disabled = true; x.onclick = null; });
    for (const { who, say: said, right } of rounds) {
      const q = ask('said', said, 'single-choice');
      await until((ok) => {
        const n = panel(`<div class="row" style="margin-top:14px">${earButton()}<p class="say" style="font-size:24px">${nl(L2(askText) || T().tagsHear)}</p></div>`, sh);
        const hear = () => sayAs(who, said).then((r) => { if (r !== null) q.heard(r); });
        $('[data-ear]', n).onclick = hear; later(hear, 380);
        let lock = false;
        made.forEach((b, i) => { b.disabled = false; b.onclick = async () => {
          if (lock) return;
          const good = i === right;
          q.answer({ correct: good, selected: `c${i}`, right: `c${right}` }); // 다시 누른 답도 싣는다
          if (!good) { jolt(b); hear(); return; }
          lock = true; b.show(RED); play('earn'); await sleep(900); b.show(); ok();
        }; });
      });
    }
    made.forEach((x) => { x.disabled = true; x.onclick = null; });
    return { made, sh };
  }

  /* ── 사진 속에서 찾기: 자리를 눌러 이름을 만나고(words), 듣거나 읽은 곳을 누른다(finds) ── */
  // words는 아직 만나지 않은 것만 밝다. finds는 듣기(귀)와 읽기(read: 친구의 글) 두 꼴이다. cards가 있으면 문마다 팻말을 걸고, 맞힌 문에 label을 적는다
  // dark: 불이 꺼져 있어 손끝의 불빛이 닿는 곳만 보인다. 밝아지지 않은 곳을 누르면 불빛만 옮겨 가고, 보이는 것을 누르면 답이다(더듬어 본 것을 틀렸다고 적지 않는다)
  // gift: 맞힌 문에서 건네는 말. knock이면 문을 두드려 안에서 묻고(asks, 없으면 누구냐고), 답하면 문이 열린다. gift가 없으면 두드리자마자 연다. knock이 없는 곳(부엌)은 바로 들어가 건넨다(give: 그때의 안내)
  async function spot({ pic, words = [], cards = null, finds = [], text, dark = false, done = null }) {
    const sh = Math.max(lowSh(pic), 252);
    counter(pic, { sh, alone: true });
    const P = PICS[pic], names = Object.keys(P.zones), signs = cards ? signsOn(cards) : {}, known = { ...cards }, label = (x) => (cards ? known[x] || T().noSign : x);
    aimLow(Math.max(...names.map((x) => P.zones[x][1] + P.zones[x][3])));
    if (finds.some((f) => f.knock)) K.warm(['knock']);
    let v = dark || words.length ? veil(dark ? .9 : .52) : null;
    if (words.length) {
      await until((ok) => {
        const n = panel(`<p class="say" style="font-size:24px;min-height:54px">${nl(L2(text) || T().spotAll)}</p><p class="say" data-mean style="font-size:30px;min-height:38px;margin-top:6px"></p>${goButton(esc(t().next), 'data-go disabled', 'push')}`, sh);
        const left = new Set(words), zones = zoneButtons(words), light = (now) => v?.on([...new Set([...(now ? [now] : []), ...left])].map((x) => P.zones[x]));
        light(null);
        zones.forEach((b) => { b.onclick = () => {
          const w = b.dataset.zone;
          left.delete(w); sayWord(w); lines(w).lit(); $('[data-mean]', n).textContent = cap(mean(w));
          if (left.size) { light(w); return; }
          if (dark) v.on(words.map((x) => P.zones[x])); else { v?.off(); v = null; }
          $('[data-go]', n).disabled = false;
        }; });
        $('[data-go]', n).onclick = ok;
        showHand(zones[0], 'hand:spot', 1600);
      });
      noZones(); bare();
    }
    for (const [i, f] of finds.entries()) {
      const q = ask(f.read ? 'page' : 'said', f.say, 'single-choice'), zones = zoneButtons(names, label);
      let w = null;
      if (f.read) w = lines(f.say); else bare();
      if (dark) {
        v ??= veil(.9); v.beam(50, 60);
        const move = (e) => v.beam(...pointIn(e));
        shot.cam.style.touchAction = 'none'; shot.cam.onpointermove = move; shot.cam.onpointerdown = move;
      }
      await until((ok) => {
        const say = L2(f.text) || (f.read ? T().spotRead : T().spotHear);
        const n = panel(f.read ? (f.face === false ? `<p class="say" data-say style="font-size:26px;margin-top:12px">${nl(say)}</p>` : whoRow(f.who, say)) : `<div class="row" style="margin-top:14px">${earButton()}<p class="say" data-say style="font-size:24px">${nl(say)}</p></div>${dark ? `<p class="body" style="font-size:18px;line-height:1.4;margin-top:14px">${nl(K.dim().desk && matchMedia('(hover: hover) and (pointer: fine)').matches ? T().beamMouse : T().beam)}</p>` : ''}`, sh);
        const hear = () => sayAs(f.who, f.say).then((r) => { if (r !== null) q.heard(r); });
        if (!f.read) { $('[data-ear]', n).onclick = hear; later(hear, 380); }
        let misses = 0, lock = false, seen = true;
        zones.forEach((b) => {
          const name = b.dataset.zone;
          if (dark) { b.onpointerdown = (e) => { seen = v.lit(pointIn(e)); }; b.onfocus = () => { if (!b.matches(':focus-visible')) return; const [l, top, zw, zh] = P.zones[name]; v.beam(l + zw / 2, top + zh / 2); }; }
          b.onclick = async (e) => {
            if (lock || (e.detail && !seen)) return; // 자판과 화면 읽기로 누른 것(detail 0)은 불빛과 상관없이 받는다
            const good = name === f.right;
            q.answer({ correct: good, selected: name, right: f.right }); // 다시 누른 답도 싣는다
            if (!good) {
              misses += 1;
              if (signs[name]) jolt(signs[name]); else if (!dark) { const x = veil(.52); x.on([P.zones[name]]); later(x.off, 460); }
              if (!w) { w = lines(f.say); q.help('hint'); } // 들은 말을 글로도 보인다
              if (misses >= 2) { // 두 번 어긋나면 뜻을 보여 주고 맞는 자리를 밝힌다
                retell(n, mean(f.say)); q.help('hint');
                if (dark) v.hold(P.zones[f.right]); else later(() => { if (!lock) { v ??= veil(.52); v.hold(P.zones[f.right]); } }, 480);
              }
              if (!f.read) hear();
              return;
            }
            lock = true; zones.forEach((z) => { z.disabled = true; });
            if (dark) { v.off(); shot.cam.onpointermove = null; shot.cam.onpointerdown = null; shot.cam.style.touchAction = ''; } else { v ??= veil(.52); v.on([P.zones[name]]); }
            if (f.label) { signs[name].show(f.label, RED); known[name] = f.label; }
            (w ?? lines(f.say)).lit(); play(dark ? 'achieve' : 'earn');
            if (f.read) { await sayMine(f.say); await sleep(320); ok(); return; }
            // 들은 말은 글과 뜻으로 한 번 더 보고, 스스로 넘긴다
            const m = panel(`<div class="row" style="margin-top:14px">${earButton()}<p class="say" style="font-size:24px">${esc(mean(f.say))}</p></div>${goButton(esc(t().next), 'data-go', 'push')}`, sh);
            $('[data-ear]', m).onclick = () => sayAs(f.who, f.say); $('[data-go]', m).onclick = ok;
          };
        });
      });
      noZones();
      if (!dark) v?.off();
      v = null;
      if (f.gift || f.knock) await greet(f, !f.pass, sh); // 처음 하는 말이면 뜻을 보이고 스스로 넘긴다. 이미 해 본 말(pass)은 소리가 끝나면 이어 간다
    }
    if (done) await flash(L2(done[0]), L2(done[1]));
  }
  // 문을 두드리면 안에서 묻는다(글로). 열린 문은 그대로 남는다. 이웃마다 되풀이하지 않게, 묻지 않고 바로 여는 친구도 있다
  async function greet({ who, right, gift = null, give = null, knock = false, asks = '누구세요?' }, first, sh) {
    const open = () => {
      const [l, top, w, h] = PICS[shot.name].doors[right], d = document.createElement('span');
      d.className = 'opened'; d.innerHTML = `<img src="assets/img/${FACE[who]}.webp" alt="${esc(T().names[who])}">`;
      Object.assign(d.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` });
      shot.cam.appendChild(d); play('earn');
      if (!calm()) d.animate([{ clipPath: 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 380, easing: 'cubic-bezier(.3,.8,.3,1)' });
    };
    if (knock) { play('knock'); await sleep(760); }
    if (!gift) { open(); await sleep(1100); return; }
    if (knock) lines(asks); else { open(); bare(); await sleep(460); }
    await until((ok) => {
      const n = panel(`${whoRow(who, L2(give) || T().knockWho)}${goButton(ear(gift), 'data-gift', 'push')}`, sh), b = $('[data-gift]', n);
      b.onclick = async () => {
        b.disabled = true; lines(gift).lit();
        const heard = sayMine(gift);
        if (knock) open(); else mate.hop();
        const m = panel(`${whoRow(who, mean(gift))}${first ? goButton(esc(t().next), 'data-go', 'push') : ''}`, sh); // 말하고 나면 안내 대신 그 뜻을 보인다
        if (first) $('[data-go]', m).onclick = ok; else { await heard; await sleep(600); ok(); }
      };
    });
  }

  /* ── 살림 놓기: 물건마다 빈 자리를 고르면 놓은 자리를 말로 듣는다. 다 놓은 뒤에는 어디에 두었는지 묻는다 ── */
  // 놓는 차례에는 맞고 틀림이 없어 기록하지 않는다. 벽의 말과 뜻은 다음 물건을 놓을 때까지 남는다. keep이면 놓은 자리를 이 기기에 남겨 뒤의 날에 다시 세운다
  // hint: 첫 물건을 놓기 전, 아래 작은 글 자리에 두는 새말 풀이
  async function place({ pic, fixed = [], things: list, spots, keep = null, text, hint = null, asks = [], ask: askText, tiles }) {
    const sh = Math.max(lowSh(pic), 252), where = {}, kept = fixed.map(([, ob, at]) => `${ob}:${at}`);
    counter(pic, { sh, alone: true });
    const v = veil(.46), free = new Set(spots);
    fixed.forEach(([, ob, at]) => settle(ob, at, { drop: false }));
    aimLow(Math.max(...spots.map((x) => { const z = zoneOf(x); return z[1] + z[3]; })));
    let last = L2(hint);
    for (const [w, ob] of list) {
      await until((ok) => {
        const n = panel(`<div class="row want"><p class="say" style="font-size:24px">${nl(L2(text))}</p>${pics([[ob, 1]], 66, 120, true)}</div><p class="body" data-mean style="font-size:19px;line-height:1.36;min-height:52px;margin-top:8px">${nl(last)}</p><div class="push" data-word style="display:grid;place-items:center;min-height:52px"></div>`, sh);
        $('[data-word]', n).appendChild(ink(w, 40, COLOR.cream, { k: .35 })); $('[data-word]', n).setAttribute('aria-label', w);
        const zones = zoneButtons([...free]);
        v.on([...free].map(zoneOf));
        zones.forEach((b) => { b.onclick = async () => {
          const at = b.dataset.zone, said = placeSay(w, at);
          noZones(); free.delete(at); where[w] = at; kept.push(`${ob}:${at}`); $('.pics', n).style.visibility = 'hidden'; // 판의 물건이 방으로 옮겨 간다
          settle(ob, at); play('earn'); v.on([zoneOf(at)]);
          lines(said).lit(); last = mean(said); $('[data-mean]', n).textContent = last;
          await sayMine(said); await sleep(260); ok();
        }; });
        showHand(zones[0], 'hand:place', 1500);
      });
    }
    v.off();
    if (keep) K.keepMine(keep, kept);
    for (const w of asks) {
      const at = where[w], question = `${topicOf(w)} 어디 있어요?`;
      lines(question); sayMine(question);
      await sentence({ who: null }, { build: `${at}에 있어요`, also: [placeSay(w, at), ...placeShort(at)], tiles, goal: [[list.find(([x]) => x === w)[1], 1]], text: askText });
    }
    play('achieve'); await sleep(520);
  }

  /* ── 확인하는 날의 문항 넷: TOPIK I과 같은 꼴로 새로 쓴 문항. 점수와 시간 제한 없이 풀고, 끝에 맞은 자리와 바른 답만 본다 ── */
  // 듣기는 짧은 대화(talk)를 듣고 어디인지, 읽기는 판(pic의 rows)을 읽고 맞지 않는 것을 고른다. 보기는 한국말이다
  async function topik({ items }, ctx) {
    const got = [];
    let token = 0;
    // 마지막 말까지 다 들었으면 바로 들은 것으로 센다(끝의 쉼 동안 답을 눌러도 들은 기록이 빠지지 않게)
    // listen의 roll과 같다: 한 줄이라도 소리가 나지 않았으면 false
    const roll = async (script) => { const me = (token += 1); let all = true; for (const [j, { w, t: line }] of script.entries()) { const r = await play(`${w}:${line}`); if (r === null || me !== token) return null; if (r === false) all = false; if (j === script.length - 1) break; await sleep(280); if (me !== token) return null; } return all; };
    for (const [i, it] of items.entries()) {
      const heard = Boolean(it.talk), q = ask(heard ? 'talk' : 'page', it.id, 'single-choice'), at = shuffle(it.opts.map((_, k) => k));
      if (heard) { tone(false); scene('board', { bw: 352, yc: 178, sh: 420, dim: false, fresh: i > 0, slide: i > 0 }); bare(); } else sheetPic(it.pic, 420, tight());
      got.push(await until((ok) => {
        const top = heard ? `<div class="row" style="min-height:54px">${earButton()}<p class="say" style="font-size:24px">${nl(L2(it.text))}</p></div>` : `<p class="say" style="font-size:24px;min-height:30px">${nl(L2(it.text))}</p>`;
        const n = panel(`${top}<div class="picks push">${at.map((k) => `<button data-i="${k}" aria-label="${esc(it.opts[k])}"></button>`).join('')}</div>`, 420);
        if (!heard) page(it.pic, it.rows, { low: tight() });
        const px = Math.min(tight() ? 26 : 28, 318 / Math.max(...it.opts.map((x) => widthOf(x, 1000) / 1000))), btns = [...n.querySelectorAll('[data-i]')];
        btns.forEach((b) => { const k = Number(b.dataset.i); b.appendChild(ink(it.opts[k], px, COLOR.cream, { k: .35 })); b.onclick = async () => {
          if (btns.some((x) => x.disabled)) return;
          btns.forEach((x) => { x.disabled = true; if (x !== b) x.classList.add('no'); });
          b.replaceChildren(ink(it.opts[k], px, COLOR.butter, { k: .35 }));
          token += 1; K.hush();
          q.answer({ correct: k === it.right, selected: `c${k}`, right: `c${it.right}` });
          await sleep(650); ok(k);
        }; });
        // 답을 고른 뒤에는 대화를 다시 틀지 않는다(골라 둔 문항의 소리가 다음 문항 위로 흐르지 않게)
        if (heard) { const hear = () => { if (btns.some((x) => x.disabled)) return; roll(it.talk).then((r) => { if (r !== null) q.heard(Boolean(r)); }); }; $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; later(hear, 420); }
      }));
      token += 1; K.hush();
    }
    // 한 장으로 본다: 문항마다 맞았는지, 틀렸으면 바른 답. 점수는 세지 않는다
    play('achieve');
    const ears = (i) => items.slice(0, i + 1).filter((x) => Boolean(x.talk) === Boolean(items[i].talk)).length;
    await until((ok) => {
      tone(true);
      scene(`sign${ctx.day}`, { bw: 332, yc: 150, sh: 220 + items.length * 64, dim: false });
      bare(); const w = put(signOf(ctx.day, lang()), { color: COLOR.butter }); w.el.classList.add('lit');
      const rows = items.map((it, i) => `<div><p><b>${esc(it.talk ? T().checkEar : T().checkEye)} ${ears(i)}</b><small>${esc(T().checkForm(...it.topik))}</small></p>${got[i] === it.right ? `<span class="ok">${esc(T().checkRight)}</span>` : `<span class="ans"><small>${esc(T().checkMiss)}</small><span data-ans="${i}"></span></span>`}</div>`).join('');
      const n = sheet(`<p class="say" style="font-size:31px">${nl(T().checkDone)}</p><div class="qres">${rows}</div>${goButton(esc(t().next), 'data-go', 'push')}`);
      n.querySelectorAll('[data-ans]').forEach((x) => { const it = items[Number(x.dataset.ans)], right = it.opts[it.right]; x.setAttribute('role', 'img'); x.setAttribute('aria-label', right); x.lang = 'ko'; x.appendChild(ink(right, Math.min(22, 190 / (widthOf(right, 1000) / 1000)), '#000000', { k: .25, pad: 2 })); });
      $('[data-go]', n).onclick = ok;
    });
  }

  /* ── 뜻 고르기 하나: 아침 길과 밤 정리가 함께 쓴다 ── */
  const isLine = (x) => /[ ?.!]/.test(x) || [...x].length > 4;
  const others = (ko, n = 3, meanBy = mean) => {
    const m = meanBy(ko), kin = KIN.find((x) => x.includes(ko)) ?? [], pool = [...new Set([...saysOf(K.dayOf()), ...wordsMet(K.dayOf()), ...wordsUpTo(7, lang())])].filter((x) => x !== ko && !kin.includes(x) && meanBy(x) && meanBy(x) !== m);
    const seen = new Set([m.toLowerCase()]), out = [];
    for (const x of [...shuffle(pool.filter((y) => isLine(y) === isLine(ko))), ...shuffle(pool)]) { const y = meanBy(x).toLowerCase(); if (seen.has(y)) continue; seen.add(y); out.push(x); if (out.length === n) break; }
    return out;
  };
  async function quiz(ko, kind, { text, show = false, onRight, meanBy = mean, sense = null }) {
    const q = ask(kind, ko, 'single-choice', sense), hear = () => sayMine(ko).then((r) => { if (r !== null) q.heard(r); }), list = shuffle([ko, ...others(ko, 3, meanBy)]);
    return until((ok) => {
      const n = tucked(panel(`<div class="row" style="min-height:54px">${kind === 'said' ? earButton() : ''}${show ? '<div data-ink></div>' : `<p class="say" style="font-size:24px">${nl(text)}</p>`}</div>${four(list.map((x) => cap(meanBy(x))))}`));
      if (show) { const box = $('[data-ink]', n); box.appendChild(ink(ko, Math.min(38, 336 / (widthOf(ko, 1000) / 1000)), COLOR.cream, { k: .35 })); box.setAttribute('role', 'img'); box.setAttribute('aria-label', ko); box.lang = 'ko'; }
      if (kind === 'said') { $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; later(hear, 380); }
      pickOne(n, q, { right: list.indexOf(ko), idOf: (k) => list[k], miss: kind === 'said' ? hear : null, win: () => { onRight?.(); if (kind !== 'said') sayMine(ko); }, wait: 900 }, ok);
    });
  }

  /* ── 아침 길: 어제까지의 말을 뜻으로 만난다. 무엇을 낼지는 새 엔진이 고른다 ── */
  const PLACES = ['cafe', 'shop', 'board', 'tv', 'taxi', 'office', 'ticket', 'bunsik', 'wifi', 'restroom'];
  // 판은 하루 걷기가 걸음 표의 차례로 열어 넘긴다(아침 길은 morning, 돌아온 날은 return, 다시 걷기는 more — 개정안 5-4).
  // 무엇을 낼지와 놓친 것을 다시 내는 길은 lib/picks.mjs가 맡는다(다시 만나는 말은 다른 자리 board에서 만난다)
  async function recall({ n: turns = 8, onTurn = null }, ctx) {
    const { met, known } = recallWords(ctx.day, lang());
    // 거리에서 아직 다시 만나지 않은 첫 주 낱말은 첫 주에 배운 뜻으로 묻고, 뜻이 갈리는 낱말은 열쇠에 뜻 표시를 단다(recallMean, recallSense)
    const metSet = new Set(met), meanBy = (ko) => recallMean(ko, metSet, lang());
    const pool = [...met, ...shuffle(known)].slice(0, recallPool(met)), items = new Map();
    // 걸음에서 적은 문항과 같은 열쇠가 되게 itemFor로 짓는다(긴 주문은 줄인 열쇠라야 엔진이 받는다). 제시(quiz)도 같은 뜻 표시로 짓는다
    pool.forEach((ko, i) => { const kind = i % 2 ? 'said' : 'word', sense = recallSense(ko, metSet), it = itemFor(kind, ko, 'single-choice', sense); items.set(it.itemKey, { it, ko, kind, sense }); });
    const places = shuffle(PLACES);
    const meetAgain = async (ko, kind, sense, pic, k) => {
      tone(false);
      scene(pic, { bw: PICS[pic].bw ?? 332, yc: PICS[pic].yc ?? 190, sh: 318, slide: k > 0, fresh: true });
      bare(); let w = kind === 'word' ? lines(ko, { max: 96 }) : null;
      return quiz(ko, kind, { text: kind === 'said' ? T().hearMean : T().readMean, meanBy, sense, onRight: () => { w ??= lines(ko, { max: 96 }); w.lit(); shot.cam.classList.remove('dim'); play('earn'); } });
    };
    await walkPicks({
      bags: [[...items.values()].map((x) => x.it)], order: Array(turns).fill(0), pick: K.pick,
      meet: async (it, { k, again, extra }) => {
        const { ko, kind, sense } = items.get(it.itemKey), good = await meetAgain(ko, kind, sense, again ? 'board' : places[k % places.length], k);
        if (!extra) onTurn?.(k + 1);
        return good;
      },
    });
  }

  /* ── 밤 정리: 불 켜진 창 여덟. 하나 맞힐 때마다 창 하나가 잠든다 ── */
  // 판은 하루 걷기가 연다(거리 날 끝 걸음은 night, 다시 걷기는 more — 개정안 5-4)
  async function night({ list }) {
    tone(false);
    scene('windows', { bw: PICS.windows.bw, yc: PICS.windows.yc, sh: 318, dim: false });
    bare();
    const shades = PICS.windows.panes.map(([l, top, w, h]) => { const s = document.createElement('div'); s.className = 'shade1'; Object.assign(s.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` }); shot.cam.appendChild(s); return s; });
    const turn = shuffle(shades.map((_, i) => i)), asks = shuffle(list).slice(0, shades.length);
    for (const [i, ko] of asks.entries()) await quiz(ko, i % 2 ? 'said' : 'word', { text: T().hearMean, show: !(i % 2), onRight: () => { shades[turn[i]].classList.add('off'); play('earn'); } });
    turn.slice(asks.length).forEach((i) => shades[i].classList.add('off'));
    await sleep(500);
    await until((ok) => { const n = panel(`<p class="say" style="font-size:34px;margin-top:10px">${nl(T().nightDone)}</p>${goButton(esc(t().next), 'data-go', 'push')}`); $('[data-go]', n).onclick = ok; });
  }

  /* ── 내 상: 같은 날 혼자 지은 주문(save)이 상에 놓인다. 판에 내 말이 남고, 다시 들을 수 있다 ── */
  async function table({ pic, from, or = null, text }) {
    const P = PICS[pic], kept = K.state().mine?.[from], fine = (seq) => Boolean(seq?.length && readOrder(seq).items?.length);
    const seq = fine(kept) ? kept : or ? cutBy(or, Object.keys(PARTS)) : null; // 지은 주문이 없으면(기록이 지워졌을 때) 자료의 주문으로 차린다
    if (!fine(seq)) return;
    const said = joinTiles(seq), items = readOrder(seq).items;
    tone(false);
    scene(pic, { bw: P.bw ?? 300, yc: P.yc ?? 120, sh: lowSh(pic), dim: false });
    bare(); mate.stand();
    const w = lines(said, { units: seq.reduce((u, x) => (GLUE.has(x) && u.length ? [...u.slice(0, -1), u.at(-1) + x] : [...u, x]), []) });
    // 서는 높이는 보이는 자리 안(footOf, 그림의 base까지), 물건의 키는 글의 아랫끝까지 남은 만큼이다(주문이 세 줄이면 넓은 화면에서 케이크 끝이 글자에 닿는다)
    const photo = shot.cam.querySelector('img').getBoundingClientRect(), end = ((Math.max(...[...w.el.children].map((x) => x.getBoundingClientRect().bottom)) - photo.top) / photo.height) * 100;
    const two = items.reduce((s, x) => s + x.n, 0) > 3, high = Math.max(...items.map((x) => OB[x.ob].h)) * (two ? .81 : 1);
    things(items.map((x) => [x.ob, x.n]), { tall: Math.min(P.tall ?? 1, Math.max(.5, (footOf() - end - 1 - (two ? 6.5 : 0)) / high)) });
    let on = false, gone = false;
    const hear = async () => { if (on || gone) return; on = true; await sayOrder(seq, items, [or]); on = false; };
    later(async () => { if (gone) return; await hear(); if (gone) return; w.lit(); mate.hop(); play('achieve'); }, 700); // 물건이 다 놓이면 내 주문을 한 번 들려준다
    await until((ok) => {
      const n = panel(`<p class="say" style="font-size:30px;margin-top:6px">${nl(L2(text))}</p><div class="push"></div><div class="dual">${earButton()}${goButton(esc(t().next), 'data-go')}</div>`, lowSh(pic));
      K.fitLines($('.say', n), 22);
      $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; $('[data-go]', n).onclick = ok;
    });
    gone = true; K.hush();
  }

  /* ── 하루 끝: 이제 할 수 있는 말 ── */
  async function finish({ says }, ctx) {
    play('achieve');
    if (says.some((x) => x.includes('@'))) await loadAllPaths();
    await until((ok) => {
      tone(true);
      scene(`sign${ctx.day}`, { bw: 332, yc: 150, sh: 216 + says.length * 60, dim: false });
      bare(); const w = put(signOf(ctx.day, lang()), { color: COLOR.butter }); w.el.classList.add('lit');
      // 글씨 자리의 높이를 먼저 정해 둔다. 판은 처음 그릴 때 재므로, 나중에 붙는 글씨가 단추를 밀어내지 않게
      // 손님의 이름이 든 말(@)은 이름을 넣어 보이고, 소리가 없어 누르지 않는 줄이다
      const pxOf = (x) => Math.min(27, 336 / (widthOf(named(x), 1000) / 1000)), mine = (x) => x.includes('@');
      const row = (x, i) => (mine(x) ? `<div class="still" data-i="${i}" role="group" aria-label="${esc(named(x))}">` : `<button data-i="${i}" aria-label="${esc(x)}">`) + `<span data-ink style="display:block;height:${Math.ceil(pxOf(x)) + 4}px"></span><small>${esc(mine(x) ? T().iAm(myOwn()) : cap(mean(x)))}</small>${mine(x) ? '</div>' : '</button>'}`;
      const n = sheet(`<p class="say" style="font-size:31px">${nl(T().canSay)}</p><div class="script">${says.map(row).join('')}</div>${goButton(esc(t().next), 'data-go', 'push')}`);
      n.querySelectorAll('[data-i]').forEach((b) => { const x = says[Number(b.dataset.i)]; $('[data-ink]', b).appendChild(ink(named(x), pxOf(x), '#000000', { k: .25, pad: 2 })); if (!mine(x)) b.onclick = () => sayMine(x); });
      $('[data-go]', n).onclick = ok;
    });
  }

  /* ── 노선도: 역 이름을 읽고, 듣고 찾고, 열차를 보낸다 ── */
  // ride: { text, ways: [{ at: 누를 이름표, legs: [{ ob, path, to }] }], end, done }. 길이 둘이면 어느 쪽을 골라도 닿으므로 묻는 것이 아니고 기록하지 않는다.
  // legs: 갈아타면 열차가 바뀐다. path는 그림의 %로 적은 꺾인 길이고, 열차는 한 번만 달리고 선다. 이름표 아래층으로 지나간다
  async function map({ ride: trip, ...d }) {
    K.warm(['chime']);
    const { made, sh } = await tags(d);
    const way = await until((ok) => {
      panel(`<p class="say" style="font-size:24px;margin-top:14px">${nl(L2(trip.text))}</p>`, sh);
      trip.ways.forEach((w) => { const b = made[w.at]; b.show(RED); b.disabled = false; b.onclick = () => { trip.ways.forEach((x) => { const y = made[x.at]; y.disabled = true; y.onclick = null; if (x !== w) y.show(); }); ok(w); }; });
      showHand(made[trip.ways[0].at], `hand:map${trip.ways.length}`, 1800); // 갈 길이 하나인 날은 무엇을 누르는지 한 번 더 보인다
    });
    for (const { ob, path, to = trip.end } of way.legs) {
      const part = path.slice(1).map(([x, y], i) => Math.hypot(x - path[i][0], (y - path[i][1]) * 1.5)), all = part.reduce((s, x) => s + x, 0), car = document.createElement('img');
      let gone = 0;
      const frames = path.map(([l, top], i) => { gone += i ? part[i - 1] : 0; return { left: `${l}%`, top: `${top}%`, offset: i === path.length - 1 ? 1 : gone / all }; }), ms = Math.max(900, all * 26);
      car.className = 'ob train'; car.alt = ''; car.src = `assets/img/ob-${ob}.webp`; car.dataset.ob = ob; Object.assign(car.style, { left: frames.at(-1).left, top: frames.at(-1).top });
      shot.cam.querySelectorAll('.train').forEach((x) => x.remove()); shot.cam.querySelector('img').after(car);
      play('chime');
      if (calm()) await sleep(500); else { car.animate(frames, { duration: ms, easing: 'cubic-bezier(.45,0,.3,1)' }); await sleep(ms + 120); }
      made[to].show(RED); play('earn'); await sleep(640);
    }
    if (trip.done) await flash(L2(trip.done[0]), L2(trip.done[1]));
  }

  /* ── 벽시계: 사진의 빈 시계판에 눈금과 바늘을 앱이 그린다. 누르는 것이 아니라 시각을 보이는 배경이다 ── */
  // go(시, 분): 늘 앞으로 돈다. 긴바늘은 지난 시간만큼 함께 돌고(한 시간에 한 바퀴), 다 돌면 끝난다. point(시): 표에서 고른 시각으로 가까운 쪽으로 간다
  function dial(h, m = 0) {
    const [l, top, w, hh] = PICS[shot.name].dial, x = document.createElement('div');
    shot.cam.querySelectorAll('.dial').forEach((y) => y.remove());
    x.className = 'dial'; x.setAttribute('role', 'img'); Object.assign(x.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${hh}%` });
    x.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<path d="M50 6.5V${i % 3 ? 11.5 : 15.5}" stroke-width="${i % 3 ? 1.5 : 2.6}" transform="rotate(${i * 30} 50 50)"/>`).join('')}</svg><i class="hour"></i><i class="min"></i>`;
    const short = $('.hour', x), long = $('.min', x);
    let now = h + m / 60, at = now * 30, turn = now * 360; // 각도를 이어 세어 열두 시를 지나도 거꾸로 돌지 않는다
    const show = (ms) => {
      for (const y of [short, long]) y.style.transitionDuration = `${calm() ? 0 : ms}ms`;
      short.style.rotate = `${at}deg`; long.style.rotate = `${turn}deg`;
      x.setAttribute('aria-label', `${Math.floor(now) % 12 || 12}:${String(Math.round((now % 1) * 60)).padStart(2, '0')}`);
    };
    x.go = async (H, M = 0) => { const to = H + M / 60, by = (((to - now) % 12) + 12) % 12, ms = 400 + by * 250; now = to; at += by * 30; turn += by * 360; show(ms); await sleep(calm() ? 300 : ms + 160); };
    x.point = (H) => { const by = ((((H - now) % 12) + 18) % 12) - 6; now = H; at += by * 30; show(420); };
    show(0); shot.cam.appendChild(x); return x;
  }
  // hours [첫 시, 끝 시]: 시각을 표 하나에 모두 보인다. 칸을 누르면 벽시계가 그 시각을 가리키고 읽어 준다(묻는 것이 아니다). 다 누르면 저절로 넘어간다(숫자 읽기와 같다)
  async function clock({ pic, hours: [first, last], text }) {
    const sh = Math.max(lowSh(pic), 252), list = Array.from({ length: last - first + 1 }, (_, i) => first + i);
    counter(pic, { sh, alone: true, hands: [first - 1, 0] });
    const x = shot.cam.querySelector('.dial'); lines(hourSay(first - 1));
    await until((ok) => {
      const n = tucked(panel(`<div class="row" style="min-height:${tight() ? 50 : 56}px"><p class="say" style="font-size:24px">${nl(L2(text))}</p></div><div class="pad hours push">${list.map((h) => `<button data-h="${h}" aria-label="${hourSay(h)}"><b>${h}:00</b><small></small></button>`).join('')}</div>`, sh));
      const cells = [...n.querySelectorAll('[data-h]')], seen = new Set(), face = (k, c) => $('small', cells[k]).replaceChildren(ink(hourSay(list[k]), 23, c, { k: .3, pad: 2 }));
      cells.forEach((c, i) => {
        face(i, COLOR.cream);
        c.onclick = () => {
          x.point(list[i]); lines(hourSay(list[i])).lit();
          seen.add(i); cells.forEach((_, k) => face(k, k === i ? COLOR.butter : COLOR.cream)); recede(cells, seen, i);
          const said = sayWord(hourSay(list[i]));
          if (seen.size === list.length) said.then(() => sleep(520)).then(ok);
        };
      });
      showHand(cells[0], 'hand:clock', 1600);
    });
  }

  /* ── 처음과 끝: 들은 만큼 줄을 긋는다(부터와 까지) ── */
  // 첫 줄에서 끝 줄까지 끌거나, 첫 줄과 끝 줄을 차례로 누른다. 거꾸로 그어도 같은 자리면 맞다
  async function span({ pic, who = null, rows, text, rounds, done = null }) {
    for (const [i, r] of rounds.entries()) {
      sheetPic(pic, 260);
      const made = page(pic, rows, { tap: true }), q = ask('said', r.say, 'single-choice'), base = PICS[pic].tone === 'dark' ? COLOR.cream : COLOR.brown, b = shot.board;
      const paint = (f = null, e = f) => made.forEach((m, k) => { const on = f != null && k >= Math.min(f, e) && k <= Math.max(f, e); m.draw(on ? RED : base); m.x.classList.toggle('held', on); });
      await until((ok) => {
        const n = panel(`<div class="row" style="margin-top:6px">${earButton()}<p class="say" data-say style="font-size:24px">${nl(L2(text))}</p></div><div data-line style="margin-top:12px"></div>`, 260);
        const hear = () => sayAs(who, r.say).then((y) => { if (y !== null) q.heard(y); });
        $('[data-ear]', n).onclick = hear; later(hear, i ? 620 : 420);
        const write = (to) => to.replaceChildren(ink(r.say, Math.min(25, 336 / (widthOf(r.say, 1000) / 1000)), COLOR.cream, { pad: 2, k: .3 }));
        let first = null, held = null, last = null, lock = false, misses = 0;
        const judge = async (x, y) => {
          const f = Math.min(x, y), e = Math.max(x, y), good = f === r.from && e === r.to;
          first = null; paint(f, e);
          q.answer({ correct: good, selected: `c${f}-${e}`, right: `c${r.from}-${r.to}` }); // 다시 그은 답도 싣는다
          if (!good) { misses += 1; lock = true; jolt(b); write($('[data-line]', n)); if (misses >= 2) retell(n, mean(r.say)); q.help('hint'); hear(); await sleep(520); paint(); lock = false; return; }
          lock = true; b.onpointerdown = null; b.onpointermove = null; b.onpointerup = null; b.onpointercancel = null; b.classList.remove('drawn'); made.forEach((m) => { m.x.onclick = null; m.x.disabled = true; });
          play('earn');
          const m = panel(`<div class="row" style="margin-top:6px">${earButton()}<p class="say" style="font-size:24px">${esc(mean(r.say))}</p></div><div data-line style="margin-top:12px"></div>${goButton(esc(t().next), 'data-go', 'push')}`, 260);
          write($('[data-line]', m)); $('[data-ear]', m).onclick = () => sayAs(who, r.say); $('[data-go]', m).onclick = ok;
        };
        const press = (k) => { if (lock) return; if (first == null) { first = k; paint(k); } else if (first === k) { first = null; paint(); } else judge(first, k); };
        const rowAt = (e) => made.findIndex((m) => m.x === document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.rowb'));
        b.classList.add('drawn'); // 손끝으로 긋는 동안 화면이 밀리지 않게 한다
        b.onpointerdown = (e) => { const k = rowAt(e); if (lock || k < 0) return; held = k; last = k; try { b.setPointerCapture(e.pointerId); } catch { /* 이미 손을 뗐다 */ } }; // 판 밖에서 놓아도 마지막에 지난 줄까지 그은 것으로 친다
        b.onpointermove = (e) => { if (held == null || lock) return; const k = rowAt(e); if (k < 0 || k === last) return; last = k; first = null; paint(held, k); };
        b.onpointerup = () => { if (held == null) return; const from = held; held = null; if (last === from) press(from); else judge(from, last); };
        b.onpointercancel = () => { held = null; first = null; paint(); };
        made.forEach((m, k) => { m.x.onclick = (e) => { if (e.detail === 0) press(k); }; });
        if (!i) showHand(made[r.from].x, 'hand:span', 2600);
      });
    }
    if (done) await flash(L2(done[0]), L2(done[1]));
  }

  /* ── 열차 안: 정거장마다 내릴지 그대로 갈지 정한다 ── */
  // stops [{ show, say, off }]: say가 있으면 방송을 듣고, 없으면 창밖의 이름판(show)을 읽는다. eyes면 눈을 감아 글이 없고, 「눈 뜨기」를 누르면 글이 보인다(도움을 받은 것으로 적는다).
  // 내릴 곳을 지나쳐도 벌이 없다: 둥근 2호선은 그 역이 다시 온다. door: 마지막에 어느 쪽 문이 열리는지 듣고 사진 속 문을 누른다
  async function ride({ pic, who = null, face = null, stops, stay, off, text, eyes = false, first = null, door = null, done = null }) {
    K.warm(['chime']);
    if (first) { // 셋째 칸은 내릴 역의 이름: 판에 적어 보이고 한 번 들려준다
      const name = first[2]; let due = 0; counter(pic, { dim: !name });
      if (name) { lines(name); due = later(() => sayMine(name), 700); }
      await flash(L2(first[0]), L2(first[1]), name ? () => sayMine(name) : null);
      clearTimeout(due); // 안내를 바로 넘기면 첫 정거장에서 이 이름이 뒤늦게 나지 않게 한다
    }
    counter(pic);
    let v = eyes ? veil(.93) : null;
    for (const [i, s] of stops.entries()) {
      const right = s.off ? off : stay, q = ask(s.say ? 'said' : 'page', s.say ?? s.show, 'binary-choice'), px = Math.min(46, 150 / (Math.max(widthOf(stay, 1000), widthOf(off, 1000)) / 1000));
      let w = null;
      if (s.say) bare(); else w = lines(s.show);
      await until((ok) => {
        const n = panel(`${face ? whoRow(face, L2(text)) : `<div class="row" style="min-height:54px">${s.say ? earButton() : ''}<p class="say" data-say style="font-size:24px">${nl(L2(text))}</p></div>`}${eyes ? `<button class="txt" data-eyes>${esc(T().openEyes)}</button>` : ''}<div class="duo push big">${[stay, off].map((x) => `<button data-w="${x}" aria-label="${x}"><span data-ink></span></button>`).join('')}</div>`, talkSh());
        let lock = false;
        const hear = () => { if (!lock) sayAs(who, s.say).then((y) => { if (y !== null) q.heard(y); }); }; // 정한 뒤에는 늦게 걸린 방송을 틀지 않는다
        const show = () => { w ??= lines(s.say); q.help('hint'); if (eyes) $('[data-eyes]', n).style.visibility = 'hidden'; }; // 방송 글이 뜨면 「눈 뜨기」는 할 일이 없다
        if (s.say) { const b = $('[data-ear]', n); if (b) b.onclick = hear; shot.board.onclick = hear; later(hear, i ? 560 : 760); }
        if (eyes) $('[data-eyes]', n).onclick = show;
        const all = [...n.querySelectorAll('[data-w]')];
        all.forEach((b) => {
          const lw = liveWord(b.dataset.w, px, { color: COLOR.cream }); $('[data-ink]', b).appendChild(lw.el);
          b.onclick = async () => {
            if (lock) return;
            const good = b.dataset.w === right;
            q.answer({ correct: good, selected: b.dataset.w, right }); // 다시 정한 답도 싣는다
            if (!good) { jolt(b); retell(n, s.off ? T().rideMissed : T().rideNotYet); if (s.say) { show(); hear(); } return; }
            lock = true; all.forEach((x) => { x.disabled = true; if (x !== b) x.classList.add('no'); }); lw.all(COLOR.butter, { pop: true });
            (w ?? lines(s.say)).lit(); play(s.off ? 'chime' : 'earn'); if (!s.say) await sayWord(s.show); await sayMine(b.dataset.w); await sleep(s.say ? 620 : 320); ok();
          };
        });
      });
    }
    if (door) {
      v?.off(); v = null; bare();
      const q = ask('said', door.say, 'binary-choice'), zones = zoneButtons(['왼쪽', '오른쪽'], mean), both = zones.map((b) => zoneOf(b.dataset.zone)), x = veil(.46); let w = null;
      x.on(both); // 고를 문 둘만 밝다
      await until((ok) => {
        const n = panel(`<div class="row" style="margin-top:14px">${earButton()}<p class="say" data-say style="font-size:24px">${nl(L2(door.text))}</p></div><p class="body" style="font-size:19px;line-height:1.36;margin-top:16px">${nl(L2(door.note))}</p>`, Math.max(lowSh(pic), 252));
        const hear = () => sayAs(who, door.say).then((y) => { if (y !== null) q.heard(y); });
        $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; later(hear, 700);
        let lock = false;
        zones.forEach((b) => { b.onclick = async () => {
          if (lock) return;
          const good = b.dataset.zone === door.right;
          x.on([zoneOf(b.dataset.zone)]);
          q.answer({ correct: good, selected: b.dataset.zone, right: door.right }); // 다시 누른 답도 싣는다
          w ??= lines(door.say);
          if (!good) { later(() => { if (!lock) x.on(both); }, 460); q.help('hint'); hear(); return; }
          lock = true; zones.forEach((z) => { z.disabled = true; }); w.lit(); play('earn'); await sleep(1500); x.off(); ok();
        }; });
      });
      noZones();
    }
    v?.off();
    play('achieve');
    if (done) await flash(L2(done[0]), L2(done[1])); else await sleep(620);
  }

  /* ── 시장 거리의 손놀림: 끌어 옮기기, 이름표 적기 ── */
  const SIDES = ['왼쪽', '오른쪽'], midOf = ([l, , w]) => l + w / 2;
  // 들은 말의 뜻: 들은 말이 문장이면 뜻도 문장으로 맺는다(낱말로 적어 둔 뜻에는 끝점이 없다)
  const told = (ko) => { const a = cap(mean(ko)), m = /[.!?]$/.test(ko) && !/[.!?…]$/.test(a) ? a + ko.slice(-1) : a; return m.length > 22 ? m.replace(/([.!?]) (?=\S)/g, '$1\n') : m; };
  // 사진의 빈 이름표(cards의 차례)에 글을 하나씩 적는다
  const labels = (list, color = COLOR.brown) => { const P = PICS[shot.name], made = Object.values(signsOn(Object.fromEntries(list.map((x) => [x, x])), Object.fromEntries(list.map((x, i) => [x, P.cards[i]])))); made.forEach((b, i) => b.show(list[i], color)); return made; };
  // 물건을 정한 자리(그림의 %)로 미끄러뜨린다
  const slideTo = async (x, to, ms = 470) => { x.classList.toggle('slide', !calm()); x.getBoundingClientRect(); Object.assign(x.style, to); await sleep(calm() ? 0 : ms); };
  // 물건을 손끝으로 끈다. 손을 떼면 그 자리(그림의 %)를 넘긴다. 거의 움직이지 않았으면 그냥 누른 것이라 넘기지 않는다. flat이면 옆으로만 움직인다
  function drag(x, drop, { flat = false } = {}) {
    let from = null, left = 0, low = 0, far = 0;
    const w = parseFloat(x.style.width);
    x.draggable = false; x.classList.add('grab');
    x.onpointerdown = (e) => { from = pointIn(e); left = parseFloat(x.style.left); low = parseFloat(x.style.bottom); far = 0; x.classList.remove('slide'); try { x.setPointerCapture(e.pointerId); } catch { /* 이미 손을 뗐다 */ } };
    x.onpointermove = (e) => {
      if (!from) return;
      const p = pointIn(e), dx = p[0] - from[0], dy = p[1] - from[1];
      far = Math.max(far, Math.hypot(dx, dy * 1.5));
      if (far < 2.4) return;
      x.style.left = `${Math.max(1, Math.min(99 - w, left + dx))}%`; if (!flat) x.style.bottom = `${low - dy}%`;
    };
    x.onpointerup = (e) => { if (!from) return; const p = pointIn(e); from = null; if (far >= 2.4) drop(p); };
    x.onpointercancel = () => { if (!from) return; from = null; if (far >= 2.4) drop(null); };
    return () => { x.classList.remove('grab'); x.onpointerdown = null; x.onpointermove = null; x.onpointerup = null; x.onpointercancel = null; };
  }

  /* ── 접힌 장보기 목록: 하루에 한 줄씩 편다. 지난 줄은 그어져 있다. 남은 줄이 몇인지는 말하지 않는다 ── */
  // 종이는 일곱 칸으로 접힌 긴 그림 한 장(assets/img/c-memostrip)이고, 칸마다 잘라 보인다. folds: 접힌 선의 자리(그림 높이의 %)
  async function memo({ n: today, text, done = null }) {
    const sh = Math.max(lowSh('memo'), 252), P = PICS.memo;
    counter('memo', { sh, alone: true });
    const a = aimOf('memo', shot.opt), b = bare(), W = (shot.base * P.box[2]) / 100, all = W * P.strip.r, u = shot.base / 390;
    const roll = document.createElement('div'); roll.className = 'roll'; roll.style.width = `${W}px`;
    const folds = MEMO.slice(0, today).map((line, i) => {
      const [top, end] = [P.strip.folds[i], P.strip.folds[i + 1]].map((x) => (all * x) / 100), x = document.createElement(i === today - 1 ? 'button' : 'div');
      x.className = 'fold'; Object.assign(x.style, { height: `${(end - top).toFixed(2)}px`, backgroundImage: `url("assets/img/${P.strip.src}.webp")`, backgroundSize: `${W}px ${all}px`, backgroundPosition: `0 ${-top}px` });
      const px = Math.min((end - top) * .6, (W * .8) / (widthOf(line, 1000) / 1000)), word = ink(line, px, COLOR.brown, { pad: 3, k: .34 });
      x.appendChild(word); roll.appendChild(x);
      if (i < today - 1) { x.classList.add('past'); x.style.setProperty('--lw', `${Math.round((widthOf(line, 1000) / 1000) * px + 14)}px`); } else { x.classList.add('shut'); x.setAttribute('aria-label', T().unfold); }
      return x;
    });
    b.appendChild(roll);
    // 낮은 화면에서는 종이를 위로 올려 오늘 줄이 늘 아래 판 위에 있게 한다
    const k = a.W / shot.base, foot = (a.y + (a.Hp * P.box[1]) / 100) + ((all * P.strip.folds[today]) / 100) * k, edge = (K.dim().desk ? a.ph : K.dim().H - (shot.opt.sh ?? sh)) - 14 * u;
    if (foot > edge) roll.style.marginTop = `${-((foot - edge) / k).toFixed(1)}px`;
    if (today === 1) roll.style.marginTop = `${Math.round(W * .42)}px`; // 첫날에는 접힌 한 장뿐이라 구석에 두면 못 보고 지나친다
    const x = folds.at(-1), word = MEMO[today - 1];
    await until((ok) => {
      panel(`<p class="say" style="margin-top:12px;font-size:26px">${nl(L2(text))}</p>`, sh);
      x.onclick = () => { x.onclick = null; ok(); };
      showHand(x, 'hand:memo', 1300);
    });
    x.classList.remove('shut'); x.classList.add('open'); x.setAttribute('aria-label', word); play('earn');
    await sleep(calm() ? 0 : 420);
    await until((ok) => {
      const n = panel(`<p class="say" style="font-size:38px;margin-top:8px">${esc(cap(mean(word)))}</p><div class="push"></div><div class="dual">${earButton()}${goButton(esc(t().next), 'data-go')}</div>`, sh), hear = () => sayWord(word);
      $('[data-ear]', n).onclick = hear; x.onclick = hear; hear(); $('[data-go]', n).onclick = ok;
    });
    x.onclick = null;
    if (done) await flash(L2(done[0]), L2(done[1]), () => sayWord(word));
  }

  /* ── 두 가게가 같은 것의 값을 부른다: 듣고 싼 쪽으로 수레를 민다(가게를 눌러도 된다) ── */
  // 맞히면 두 값이 값표에 적히고, 비싸요와 싸요가 아래 판에서 그 가게와 같은 쪽에 선다
  async function cart({ pic, who, rounds, text }) {
    const sh = Math.max(lowSh(pic), 252), P = PICS[pic];
    counter(pic, { sh, alone: true }); aimLow(P.floor + 1);
    const [car] = things([['cart', 1]], { at: [50], base: P.floor, wide: 400, drop: false, mark: 'mine' }), w = parseFloat(car.style.width), stand = (x) => ({ left: `${x - w / 2}%` });
    for (const [i, r] of rounds.entries()) {
      const low = r.cost[0] < r.cost[1] ? 0 : 1, q = ask('said', r.say[low], 'binary-choice'), [ob, n = 1] = r.ob, one = OB[ob].h * 1.5 * OB[ob].r, tall = Math.min(.8, 33 / (n * one * 1.06)), step = one * tall * 1.06;
      const goods = SIDES.map((_, k) => things([[ob, n]], { at: Array.from({ length: n }, (__, j) => P.stalls[k] + (j - (n - 1) / 2) * step), base: P.shelf, tall, wide: 400, mark: 'ware' }));
      const price = priceCards(r.cost, P); price.forEach((b) => { b.show(null); b.removeAttribute('aria-label'); });
      bare();
      await until((ok) => {
        let lock = false, over = false, open = false, misses = 0, heard = 0; car.style.pointerEvents = '';
        const point = (k) => goods.forEach((list, j) => list.forEach((x) => x.classList.toggle('faded', k != null && j !== k)));
        const hear = async () => {
          const me = (heard += 1), got = [];
          for (const k of [0, 1]) { if (over) return; point(k); if (open) lines(r.say[k]); const y = await sayAs(who[k], r.say[k]); if (y === null || over) { if (!over && me === heard) point(null); return; } got.push(y); await sleep(160); } // 다른 소리에 끊기면 흐린 가게를 되돌린다(새로 들은 것이 끊은 때는 그대로 둔다)
          point(null); q.heard(got.every(Boolean));
        };
        const m = panel(`<div class="row" style="margin-top:14px">${earButton()}<p class="say" data-say style="font-size:24px">${nl(L2(text))}</p></div>`, sh);
        $('[data-ear]', m).onclick = hear; later(hear, i ? 420 : 620);
        const zones = zoneButtons(SIDES, mean), stop = drag(car, (p) => { const at = parseFloat(car.style.left) + w / 2; if (!p || Math.abs(at - 50) < 12) slideTo(car, stand(50)); else pick(at < 50 ? 0 : 1); }, { flat: true });
        async function pick(k) {
          if (lock) return; lock = true; car.style.pointerEvents = 'none'; // 수레가 가는 동안에는 다시 끌지 못한다
          const good = k === low;
          q.answer({ correct: good, selected: SIDES[k], right: SIDES[low] }); // 다시 고른 답도 싣는다
          if (good) over = true;
          await slideTo(car, stand(P.stalls[k]));
          if (!good) { // 들은 말을 글로도 보이고, 두 번 어긋나면 값표에 값을 적어 준다
            misses += 1; open = true; q.help('hint'); jolt(car); if (misses >= 2) price.forEach((b, j) => b.show(r.cost[j]));
            await slideTo(car, stand(50)); lock = false; car.style.pointerEvents = ''; hear(); return;
          }
          stop(); zones.forEach((z) => { z.disabled = true; }); point(null);
          price.forEach((b, j) => b.show(r.cost[j], j === low ? RED : COLOR.brown)); lines(r.say[low]).lit(); play('earn');
          goods[low].forEach((x, j) => later(() => { slideTo(x, { left: `${P.stalls[low] - parseFloat(x.style.width) / 2}%`, bottom: `${100 - P.floor + OB.cart.h * .62}%` }, 0); x.classList.add('into'); }, j * 90));
          const word = ['싸요', '비싸요'], side = low ? [word[1], word[0]] : word, f = panel(`<div class="sides push">${side.map((x) => `<button data-w="${x}" aria-label="${esc(x)}, ${esc(cap(mean(x)))}"><span data-ink></span><small>${esc(cap(mean(x)))}</small></button>`).join('')}</div>${goButton(esc(t().next), 'data-go')}`, sh);
          f.querySelectorAll('[data-w]').forEach((b) => { $('[data-ink]', b).appendChild(ink(b.dataset.w, 40, b.dataset.w === word[0] ? COLOR.butter : COLOR.cream, { k: .35 })); b.onclick = () => sayWord(b.dataset.w); });
          let gone = false; $('[data-go]', f).onclick = () => { gone = true; ok(); }; // 다음 판으로 넘어가면 남은 새말 소리를 내지 않는다
          if (!i) { await sleep(260); if (!gone && (await sayWord(word[1])) !== null) { await sleep(200); if (!gone) sayWord(word[0]); } } else { await sleep(260); if (!gone) sayWord(word[0]); } // 첫 판에서는 새말을 먼저 들려준다
        }
        zones.forEach((z, k) => { z.onclick = () => pick(k); });
        if (!i) showHand(car, 'hand:cart', 5200, shot.cam);
      });
      noZones(); clear('ware'); await slideTo(car, stand(50), 300);
    }
    clear('mine'); shot.cam.querySelectorAll('.pcard').forEach((x) => x.remove()); bare(); play('achieve'); await sleep(320);
  }

  /* ── 점원이 하나씩 권한다. 들은 말이 답이다: 바란 것이면 받고, 아니면 사양한다 ── */
  // answers: [받는 말, 사양하는 말]. 고른 뒤에는 들은 말을 글과 뜻으로 보이고, 다음 것으로는 스스로 넘긴다
  async function offer({ pic, who, answers, rounds, text }) {
    counter(pic);
    const px = Math.min(46, 142 / Math.max(...answers.map((x) => widthOf(x, 1000) / 1000)));
    for (const [i, r] of rounds.entries()) {
      const q = ask('said', r.say, 'binary-choice'), right = answers[r.take ? 0 : 1];
      bare(); clear(); things([[r.ob, 1]], { tall: r.tall ?? 1, wide: 400 });
      await until((ok) => {
        const n = panel(`<div class="row" style="min-height:54px">${earButton()}<p class="say" style="font-size:24px">${nl(L2(text))}</p></div><div class="duo push big">${answers.map((w) => `<button data-w="${esc(w)}" aria-label="${esc(w)}"><span data-ink></span></button>`).join('')}</div>`, talkSh());
        const btns = [...n.querySelectorAll('[data-w]')], face = (b, color) => $('[data-ink]', b).replaceChildren(ink(b.dataset.w, px, color, { k: .35 }));
        let lock = false;
        const hear = async () => { if (lock) return; const y = await sayAs(who, r.say); if (y !== null) q.heard(y); };
        $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; later(hear, i ? 420 : 620);
        btns.forEach((b) => { face(b, COLOR.cream); b.onclick = async () => {
          if (lock) return;
          const good = b.dataset.w === right;
          q.answer({ correct: good, selected: b.dataset.w, right }); // 다시 고른 답도 싣는다
          if (!good) { b.classList.add('no'); jolt(b); lines(r.say); q.help('hint'); hear(); return; } // 어긋나면 들은 말을 글로도 보이고 다시 들려준다
          lock = true; shot.board.onclick = null; btns.forEach((x) => { x.disabled = true; x.classList.toggle('no', x !== b); }); face(b, COLOR.butter);
          lines(r.say).lit(); play('earn'); if (!r.take) clear();
          await sayMine(right); await sleep(220);
          const m = panel(`<div class="row" style="min-height:54px">${earButton()}<p class="say" style="font-size:24px">${nl(told(r.say))}</p></div>${r.note ? `<p class="body" style="font-size:18px">${nl(L2(r.note))}</p>` : ''}${goButton(esc(t().next), 'data-go', 'push')}`, talkSh()), again = () => sayAs(who, r.say);
          $('[data-ear]', m).onclick = again; shot.board.onclick = again; $('[data-go]', m).onclick = ok;
        }; });
      });
      shot.board.onclick = null;
    }
    play('achieve'); await sleep(320);
  }

  /* ── 김 서린 유리: 문지른 자리만 맑아진다. 이름표를 그냥 눌러도 그 자리가 닦인다 ── */
  // glass [왼쪽, 위, 너비, 높이](그림의 %). 이름표(tags: 이름 → 자리)의 글이 거의 다 드러나면 마저 닦고 seen을 부른다
  function frost([l, top, w, h], board, tags, seen) {
    const W = 360, H = Math.round((W * h * 1.5) / w), R = 30, c = document.createElement('canvas'), g = c.getContext('2d'), shown = new Set();
    c.width = W; c.height = H; c.className = 'fog'; c.setAttribute('aria-hidden', 'true'); Object.assign(c.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` });
    const at = ([x, y]) => [((x - l) / w) * W, ((y - top) / h) * H], boxOf = ([x, y, bw, bh]) => { const [a, b] = at([x, y]), [d, e] = at([x + bw, y + bh]); return [a, b, d, e]; };
    const dotsOf = () => Object.fromEntries(Object.entries(tags).map(([name, box]) => { const [a, b, d, e] = boxOf(box); return [name, Array.from({ length: 20 }, (_, i) => [a + ((d - a) * ((i % 10) + .5)) / 10, b + ((e - b) * (Math.floor(i / 10) + .5)) / 2])]; }));
    const dots = dotsOf(); let last = null;
    // 매끈한 김: 등불에 물든 흰색이 유리 위쪽에서는 비치고 접시 높이부터 짙다. 무늬는 없다. 유리 앞에 걸린 간판은 비켜 간다
    const full = document.createElement('canvas'), f = full.getContext('2d'); full.width = W; full.height = H;
    {
      const [a, b, d, e] = boxOf(board), s = f.createLinearGradient(0, 0, 0, H), low = e / H;
      for (const [at, v] of [[0, 0], [low * .55, .34], [low * 1.02, .9], [Math.min(.94, low + .16), .965], [1, .965]]) s.addColorStop(at, `rgba(240,232,220,${v})`);
      f.fillStyle = s; f.fillRect(0, 0, W, H); f.globalCompositeOperation = 'destination-out';
      for (const [x0, y0, x1, y1] of [[0, 0, 12, 0], [W, 0, W - 12, 0], [0, H, 0, H - 14]]) { const k = f.createLinearGradient(x0, y0, x1, y1); k.addColorStop(0, 'rgba(0,0,0,1)'); k.addColorStop(1, 'rgba(0,0,0,0)'); f.fillStyle = k; f.fillRect(0, 0, W, H); }
      f.fillStyle = '#000'; f.fillRect(a, b, d - a, e - b); f.lineJoin = 'round'; f.strokeStyle = 'rgba(0,0,0,.28)';
      for (let i = 1; i <= 7; i += 1) { f.lineWidth = i * 2.6; f.strokeRect(a, b, d - a, e - b); }
    }
    const fill = () => { g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, W, H); g.drawImage(full, 0, 0); };
    const dab = (x, y, r = R) => { const s = g.createRadialGradient(x, y, r * .5, x, y, r); s.addColorStop(0, 'rgba(0,0,0,1)'); s.addColorStop(1, 'rgba(0,0,0,0)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); };
    const open = (name) => { const [a, b, d, e] = boxOf(tags[name]), y = (b + e) / 2; for (let x = a; x <= d; x += R * .5) { dab(x, y); dab(x, y - (e - b) * .5); dab(x, y + (e - b) * .5); } dots[name] = []; if (!shown.has(name)) { shown.add(name); seen(name); } };
    fill();
    return {
      el: c, open, has: (name) => shown.has(name),
      lift: () => { last = null; },
      rub(p) {
        const [x, y] = at(p), [a, b] = last ?? [x, y], steps = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / (R * .4)));
        for (let i = 1; i <= steps; i += 1) { const px = a + ((x - a) * i) / steps, py = b + ((y - b) * i) / steps; dab(px, py); for (const name of Object.keys(dots)) dots[name] = dots[name].filter(([dx, dy]) => Math.hypot(dx - px, dy - py) > R * .78); }
        last = [x, y];
        for (const name of Object.keys(dots)) if (!shown.has(name) && dots[name].length <= 5) open(name);
      },
    };
  }
  async function wipe({ pic, cards, rounds, text, ask: askText }) {
    const sh = Math.max(lowSh(pic), 252), P = PICS[pic];
    counter(pic, { sh, alone: true });
    const made = labels(cards), tag = Object.fromEntries(cards.map((x, i) => [x, made[i]])), box = Object.fromEntries(cards.map((x, i) => [x, P.cards[i]]));
    aimLow(Math.max(...P.cards.map(([, top, , h]) => top + h)) + 2);
    let seen = () => {}; const [bx, by, bw, bh] = P.box, fog = frost(P.glass, [bx - 2, by - 1.2, bw + 4, bh + 2.5], box, (name) => seen(name)); // 간판 테까지 비킨다
    shot.cam.appendChild(fog.el);
    for (const [i, r] of rounds.entries()) {
      made.forEach((b, k) => b.show(cards[k]));
      const w = lines(r.say), q = ask('page', r.say, 'single-choice');
      await until((ok) => {
        const n = panel(whoRow(r.face, L2(i ? askText : text)), sh), zones = zoneButtons(cards, (x) => (fog.has(x) ? x : T().steamed)), cam = shot.cam, glass = P.glass;
        let from = null, far = 0, slid = false, lock = false, misses = 0, openAt = null;
        seen = (name) => { const z = zones.find((x) => x.dataset.zone === name); z?.setAttribute('aria-label', name); if (!i && !misses) retell(n, L2(askText)); };
        // 손끝이 닿은 동안만 닦인다(마우스는 누른 채로)
        const inGlass = ([x, y]) => x > glass[0] - 4 && x < glass[0] + glass[2] + 4 && y > glass[1] - 4 && y < glass[1] + glass[3] + 4;
        cam.style.touchAction = 'none'; cam.querySelector('img').draggable = false; // 마우스로 닦을 때 브라우저가 사진을 집어 가지 않게
        cam.onpointerdown = (e) => { from = pointIn(e); far = 0; slid = false; openAt = new Set(cards.filter((x) => fog.has(x))); if (lock || !inGlass(from)) return; fog.lift(); fog.rub(from); };
        cam.onpointermove = (e) => { if (!from || lock || !e.buttons) return; const p = pointIn(e); far = Math.max(far, Math.hypot(p[0] - from[0], (p[1] - from[1]) * 1.5)); if (far > 3) slid = true; if (inGlass(p)) fog.rub(p); };
        cam.onpointerup = () => { from = null; fog.lift(); }; cam.onpointercancel = cam.onpointerup;
        zones.forEach((z) => { z.onclick = (e) => {
          const name = z.dataset.zone;
          if (lock || (e.detail && slid)) return; // 문지르다 이름표 위에서 손을 뗀 것은 고른 것이 아니다
          if (!fog.has(name) || (e.detail && openAt && !openAt.has(name))) { fog.open(name); return; } // 누르는 손끝이 마저 닦아 막 드러난 이름표는 이번에는 열기만 한다(읽기 전에 고른 것으로 적지 않는다)
          const good = name === r.right;
          q.answer({ correct: good, selected: name, right: r.right }); // 다시 고른 답도 싣는다
          if (!good) { misses += 1; jolt(tag[name]); sayWord(name); q.help('hint'); if (misses >= 2) { retell(n, told(r.say)); fog.open(r.right); tag[r.right].show(r.right, RED); } return; } // 잘못 고른 이름표는 소리로 읽어 준다
          lock = true; zones.forEach((x) => { x.disabled = true; }); cam.style.touchAction = ''; cam.onpointerdown = null; cam.onpointermove = null; cam.onpointerup = null; cam.onpointercancel = null;
          tag[name].show(name, RED); w.lit(); play('earn');
          const m = panel(`${whoRow(r.face, mean(r.say))}${goButton(esc(t().next), 'data-go', 'push')}`, sh); $('[data-go]', m).onclick = ok; later(() => sayMine(r.say), 320);
        }; });
        if (!i) showHand(zones[0], 'hand:wipe', 1700, shot.cam);
      });
      noZones();
    }
    seen = () => {}; fog.el.remove(); bare(); play('achieve'); await sleep(320);
  }

  /* ── 손의 빠르기로 듣는다: 천천히는 길게 누르고, 빨리는 톡 누른다 ── */
  // 처음 둘(learn)은 글과 뜻을 보며 해 보는 것이라 적지 않는다. 뒤의 것(rounds)은 소리만 듣고 누른다. 두 번 누르면 호떡 한 장이 된다
  async function press({ pic, who, first = null, learn, rounds, text, done = null }) {
    const sh = talkSh(), P = PICS[pic], HOLD = 620, words = ['천천히', '빨리'], plates = [[25, 49], [75, 49]];
    counter(pic, { alone: true, sh });
    if (first) { const w = lines(first.say), hear = () => sayAs(who, first.say); w.lit(); later(hear, 360); await flash(L2(first.tell[0]), L2(first.tell[1]), hear); }
    const all = [...learn.map((x) => ({ ...x, learn: true })), ...rounds];
    let cake = [], step = 0, made = 0;
    const show = (k) => cake.forEach((x, j) => { x.style.opacity = j === k ? '1' : '0'; });
    const fresh = () => { cake = things([['dough', 1], ['hotteokraw', 1], ['hotteok', 1]], { at: [50, 50, 50], base: [P.hob - 2.5, P.hob, P.hob], tall: P.tall ?? 1, wide: 400, drop: false, mark: 'cake' }); step = 0; show(0); if (!calm()) cake[0].animate([{ opacity: 0, transform: 'translateY(-16px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.3,.9,.4,1)' }); };
    const [iron] = things([['press', 1]], { at: [50], base: P.hob - 6, tall: P.tall ?? 1, wide: 400, drop: false, mark: 'iron' });
    for (const [i, r] of all.entries()) {
      if (i % 2 === 0) fresh();
      const q = r.learn ? null : ask('said', r.say, 'binary-choice'), [b] = zoneButtons(['호떡'], () => T().pressIt);
      b.style.touchAction = 'none'; // 길게 누르는 동안 손끝이 조금 밀려도 브라우저가 쓸기로 받아 눌림을 취소하지 않게(누르기 전에 걸어야 듣는다)
      let w = r.learn ? lines(r.say) : null; if (!w) bare();
      await until((ok) => {
        const n = panel(r.learn ? `<p class="say" style="font-size:38px;margin-top:4px">${esc(cap(mean(r.say)))}</p><p class="say" style="font-size:24px;margin-top:10px">${nl(L2(r.text))}</p><div data-two></div>` : `<div class="row" style="margin-top:8px">${earButton()}<p class="say" data-say style="font-size:24px">${nl(L2(text))}</p></div><div data-two></div>`, sh);
        const hear = () => sayAs(who, r.say).then((y) => { if (y !== null) q?.heard(y); });
        const e0 = $('[data-ear]', n); if (e0) e0.onclick = hear; shot.board.onclick = hear; later(hear, i ? 360 : 520);
        let lock = false, since = 0, timer = 0, misses = 0;
        const top = () => cake[Math.min(step, 2)];
        const rise = () => { iron.classList.remove('down'); top().classList.remove('sink'); };
        async function judge(slow) {
          if (lock) return; lock = true; clearTimeout(timer); since = 0;
          const good = slow === Boolean(r.slow);
          q?.answer({ correct: good, selected: words[slow ? 0 : 1], right: words[r.slow ? 0 : 1] }); // 다시 누른 답도 싣는다
          rise();
          if (!good) { // 호떡은 제자리로 돌아온다. 들은 말을 글과 뜻으로 보이고 다시 들려준다
            misses += 1; jolt(top()); w ??= lines(r.say); q?.help('hint'); if (!r.learn) retell(n, told(r.say)); else jolt($('.say', n));
            await sleep(260); lock = false; hear(); return;
          }
          b.onpointerdown = null; b.disabled = true; shot.board.onclick = null;
          const was = top(); step += 1;
          if (!slow && !calm()) was.animate([{ transform: 'none' }, { transform: 'translateY(-38%) rotateX(90deg)' }], { duration: 200, easing: 'ease-out' });
          await sleep(slow || calm() ? 0 : 180); show(step); play('earn');
          if (!calm()) top().animate(slow ? [{ transform: 'scale(.94,1.1)' }, { transform: 'none' }] : [{ transform: 'translateY(-38%) rotateX(-90deg)' }, { transform: 'none' }], { duration: slow ? 260 : 240, easing: 'ease-in' });
          (w ?? lines(r.say)).lit();
          if (!r.learn) { retell(n, told(r.say)); await sleep(180); await sayAs(who, r.say); }
          await sleep(620); ok();
        }
        b.oncontextmenu = (e) => e.preventDefault(); // 길게 눌러도 브라우저 메뉴가 뜨지 않는다
        b.onpointerdown = (e) => { if (lock) return; since = performance.now(); try { b.setPointerCapture(e.pointerId); } catch { /* 이미 손을 뗐다 */ } iron.classList.add('down'); top().classList.add('sink'); timer = later(() => judge(true), HOLD); };
        b.onpointerup = () => { if (since && !lock) judge(false); };
        b.onpointercancel = () => { if (!since || lock) return; clearTimeout(timer); since = 0; rise(); };
        // 자판과 화면 읽기로는 길이를 잴 수 없어 두 단추로 고른다
        b.onclick = (e) => { if (e.detail || lock) return; const x = $('[data-two]', n); if (x.firstChild) return; x.innerHTML = `<div class="duo push">${[true, false].map((s) => `<button data-s="${s ? 1 : ''}">${esc(T()[s ? 'pressLong' : 'pressTap'])}</button>`).join('')}</div>`; x.querySelectorAll('button').forEach((y) => { y.onclick = () => judge(Boolean(y.dataset.s)); }); x.querySelector('button').focus(); };
        if (!i) showHand(b, 'hand:press', 1900);
      });
      noZones();
      if (i % 2 === 1 && i < all.length - 1) { // 다 구운 것은 철판 뒤쪽으로 비켜 둔다
        const [x, base] = plates[made % 2]; made += 1;
        const ready = cake[2]; cake.slice(0, 2).forEach((y) => y.remove()); ready.classList.replace('cake', 'ready'); const k = .56, ow = parseFloat(ready.style.width) * k;
        await slideTo(ready, { left: `${x - ow / 2}%`, bottom: `${100 - base}%`, width: `${ow}%` }, 420); iron.before(ready);
      }
    }
    iron.remove(); bare(); play('achieve');
    if (done) await flash(L2(done[0]), L2(done[1])); else await sleep(520);
    clear('cake'); clear('ready');
  }

  /* ── 길 묻기: 한 번 묻고, 갈림길마다 들은 쪽으로 간다 ── */
  async function way({ pic, who, ask: first, legs, text }) {
    counter(pic, { alone: true });
    await sentence({ who, point: null, shelf: null }, first);
    for (const leg of legs) { await spot({ pic: leg.pic ?? pic, finds: [{ who, say: leg.say, right: leg.right, text: leg.text ?? text }] }); await sleep(260); }
  }

  /* ── 친구의 부탁을 읽고 갈 가게를 스스로 고른다. 맞으면 그 가게 안에서 말이 오간다 ── */
  async function errand({ pic, signs, stops, text }) {
    for (const s of stops) {
      const sh = Math.max(lowSh(pic), 286), q = ask('page', s.line, 'single-choice');
      counter(pic, { sh, alone: true });
      const made = labels(signs, COLOR.cream), zones = zoneButtons(signs), px = Math.min(34, 268 / (widthOf(s.line, 1000) / 1000));
      const note = (n, color) => { const x = $('[data-line]', n); x.setAttribute('role', 'img'); x.setAttribute('aria-label', s.line); x.lang = 'ko'; x.replaceChildren(ink(s.line, px, color, { pad: 3, k: .35 })); return n; };
      aimLow(Math.max(...PICS[pic].cards.map(([, top, , h]) => top + h)) + 2);
      await until((ok) => {
        const n = note(panel(`${whoRow(s.face, L2(text))}<div class="asked" data-line></div>`, sh), COLOR.cream); let lock = false, misses = 0, v = null;
        zones.forEach((z, k) => { z.onclick = () => {
          if (lock) return;
          const name = z.dataset.zone, good = name === s.at;
          q.answer({ correct: good, selected: name, right: s.at }); // 다시 고른 답도 싣는다
          if (!good) { misses += 1; jolt(made[k]); q.help('hint'); retell(n, told(s.line)); if (misses >= 2) { v ??= veil(.5); v.hold(zoneOf(s.at)); } return; } // 어긋나면 글의 뜻을 보이고, 두 번째에는 맞는 가게를 밝힌다
          lock = true; zones.forEach((x) => { x.disabled = true; }); v?.off(); made[k].show(name, COLOR.butter); play('earn');
          const m = note(panel(`${whoRow(s.face, mean(s.line))}<div class="asked" data-line></div>${goButton(esc(T().goIn), 'data-go', 'push')}`, sh), COLOR.butter); $('[data-go]', m).onclick = ok; later(() => sayMine(s.line), 280);
        }; });
      });
      noZones();
      await talk({ pic: s.pic, who: s.who, turns: s.turns });
    }
  }

  return { recall, sign, say, meet, talk, spot, place, serve, share, kiosk, have, digits, cards, asks, count, frame, menu, reading, listen, chat, ending, call, voice, tags, map, clock, span, ride, memo, cart, offer, wipe, press, way, errand, quiz: topik, table, night, finish };
}
