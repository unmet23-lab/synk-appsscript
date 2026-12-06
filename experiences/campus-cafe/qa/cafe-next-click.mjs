// 화면 확인용 자동 진행. 지금 상태와 화면에 보이는 단추(data-k)를 보고 다음에 누를 단추 하나를 고른다.
// 엔진과 내용만 읽고 화면은 만지지 않는다. 실제로 누르는 일은 부르는 쪽(브라우저 시험)이 진짜 마우스로 한다.
import { CONTENT } from '../core/cafe-content.mjs';
import { stepById, dayOf } from '../core/cafe-engine.mjs';

/**
 * @param {object} state 엔진 상태
 * @param {string[]} keys 지금 누를 수 있는 단추의 data-k(화면 차례대로)
 * @param {object} [o]
 * @param {'right'|'wrongFirst'|'wrong'} [o.answers] right는 늘 맞힘, wrongFirst는 차례마다 한 번 틀린 뒤 맞힘, wrong은 끝까지 틀림
 * @param {boolean} [o.fit] false면 소식과 안 맞는 메뉴와 홍보를 고른다
 * @param {'study'|'group'} [o.seat]
 * @param {'speak'|'tap'} [o.mode]
 * @param {boolean} [o.skipSay] 말하기 차례를 넘긴다
 * @param {boolean} [o.secondFirst] 두 손님이 오면 두 번째 손님부터 맞는다
 * @param {boolean} [o.skipWriting] 글쓰기를 서하에게 맡긴다
 * @param {boolean} [o.buy] 꾸미기에서 살 수 있는 가장 싼 물건을 하나 산다(기본 참)
 * @returns {{ click: string } | { wait: true } | { done: true }}
 */
export function nextClick(state, keys, o = {}) {
  const has = (k) => keys.includes(k);
  const first = (pre) => keys.find((k) => k.startsWith(pre));
  const content = o.content || CONTENT;
  const answers = o.answers || 'right';

  switch (state.phase) {
    case 'open': {
      const d = dayOf(state, content);
      const wantMenu = o.fit === false
        ? d.offer.menu.filter((m) => m !== d.fit.menu).slice(0, 2)
        : [d.fit.menu, d.offer.menu.find((m) => m !== d.fit.menu)];
      const menu = state.choices.menu;
      for (const m of menu) if (!wantMenu.includes(m) && has(`slot:${m}`)) return { click: `slot:${m}` };
      for (const m of wantMenu) if (!menu.includes(m) && has(`drink:${m}`)) return { click: `drink:${m}` };
      const promo = o.fit === false ? d.offer.promos.find((p) => p !== d.fit.promo) : d.fit.promo;
      if (state.choices.promo !== promo && has(`promo:${promo}`)) return { click: `promo:${promo}` };
      const seat = o.seat || 'study';
      if (state.choices.seat !== seat && has(`seat:${seat}`)) return { click: `seat:${seat}` };
      const mode = o.mode || 'speak';
      if (state.choices.mode !== mode && has(`mode:${mode}`)) return { click: `mode:${mode}` };
      return has('openShop') ? { click: 'openShop' } : { wait: true };
    }
    case 'hall':
      return { wait: true };
    case 'arrival': {
      const greets = keys.filter((k) => k.startsWith('greet:'));
      if (!greets.length) return { wait: true };
      return { click: o.secondFirst ? greets[greets.length - 1] : greets[0] };
    }
    case 'counter':
    case 'afterhours':
      return counterClick(state, keys, { ...o, answers, content });
    case 'reviews':
      return has('next:reviews') ? { click: 'next:reviews' } : { wait: true };
    case 'writing':
      return writingClick(state, keys, { ...o, answers, content });
    case 'grant':
      return has('next:grant') ? { click: 'next:grant' } : { wait: true };
    case 'ledger':
      return has('next:ledger') ? { click: 'next:ledger' } : { wait: true };
    case 'shop': {
      if (o.buy !== false) {
        const buys = keys.filter((k) => k.startsWith('buy:'));
        const already = (state.log || []).some((e) => e.day === state.day && e.t === 'buy');
        if (buys.length && !already) {
          const price = (k) => priceOf(k.slice(4), content);
          buys.sort((a, b) => price(a) - price(b));
          return { click: buys[0] };
        }
      }
      return has('endDay') ? { click: 'endDay' } : { wait: true };
    }
    case 'week':
      return { done: true };
    default:
      return { wait: true };
  }
}

function priceOf(id, content) {
  for (const slot of Object.values(content.shop.slots)) {
    const it = slot.options.find((x) => x.id === id);
    if (it) return it.price || 0;
  }
  return Infinity;
}

function counterClick(state, keys, o) {
  const has = (k) => keys.includes(k);
  const cur = state.current;
  if (!cur) return { wait: true };
  if (cur.finished) return has(`leave:${cur.conv}`) ? { click: `leave:${cur.conv}` } : { wait: true };
  if (cur.say) {
    const k = o.skipSay ? 'skipSay' : 'said';
    return has(k) ? { click: k } : { wait: true };
  }
  const step = stepById(cur.steps[cur.i], o.content);
  if (!step) return { wait: true };
  const wrong = o.answers === 'wrong' || (o.answers === 'wrongFirst' && cur.attempt === 0);
  if (step.type === 'taste') return pickKey(keys, `opt:${step.id}:`, 0);
  if (step.type === 'pick') {
    const i = step.options.findIndex((x) => (wrong ? !x.ok : x.ok));
    return pickKey(keys, `opt:${step.id}:`, i);
  }
  return buildClick(keys, `${step.id}:${cur.attempt}`, wrong ? wrongChunks(step) : step.answers[0]);
}

function writingClick(state, keys, o) {
  const has = (k) => keys.includes(k);
  if (has('finishWriting')) return { click: 'finishWriting' };
  if (o.skipWriting && has('skipWriting')) return { click: 'skipWriting' };
  const w = state.today.writing;
  if (!w) return { wait: true };
  const defs = o.content.writing[w.task].blanks;
  const key = Object.keys(defs).find((k) => !w.blanks[k].done);
  if (!key) return { wait: true };
  const def = defs[key];
  const st = w.blanks[key];
  if (def.taste) {
    const k = keys.find((x) => x.startsWith(`wopt:${key}:`));
    return k ? { click: k } : { wait: true };
  }
  const wrong = o.answers === 'wrong' || (o.answers === 'wrongFirst' && st.attempt === 0);
  return buildClick(keys, `w:${w.task}:${key}:${st.attempt}`, wrong ? wrongChunks(def) : def.answers[0]);
}

function pickKey(keys, pre, i) {
  const k = `${pre}${i}`;
  return keys.includes(k) ? { click: k } : { wait: true };
}

// 정답 어디에도 없는 조각 하나. 없으면 첫 정답을 거꾸로 놓는다.
function wrongChunks(step) {
  const stray = step.chunks.find((c) => !step.answers.some((a) => a.includes(c)));
  if (stray) return [stray];
  const rev = [...step.answers[0]].reverse();
  return step.answers.some((a) => a.join('|') === rev.join('|')) ? [step.answers[0][0]] : rev;
}

function buildClick(keys, key, target) {
  const placed = keys.filter((k) => k.startsWith(`placed:${key}:`)).map((k) => k.slice(`placed:${key}:`.length));
  const prefixOk = placed.every((c, i) => target[i] === c);
  if (!prefixOk) return keys.includes(`clear:${key}`) ? { click: `clear:${key}` } : { wait: true };
  if (placed.length === target.length) return keys.includes(`submit:${key}`) ? { click: `submit:${key}` } : { wait: true };
  const k = `chunk:${key}:${target[placed.length]}`;
  return keys.includes(k) ? { click: k } : { wait: true };
}

/** 화면에서 지금 누를 수 있는 단추 목록(잠기거나 inert 안에 있는 것은 뺀다). 브라우저 안에서 부른다. */
export function liveKeys(doc = globalThis.document) {
  return [...doc.querySelectorAll('[data-k]')]
    .filter((e) => !e.disabled && !e.closest('[inert]') && !e.closest('[hidden]') && e.getClientRects().length)
    .map((e) => e.dataset.k);
}

/**
 * CSS 속성 선택자의 값 자리에 넣는 따옴표 문자열. 역슬래시 · 따옴표 · 줄바꿈 같은 제어 글자가 열쇠에 섞여도 선택자가 깨지지 않는다.
 * 브라우저의 CSS.escape가 없는 Node 시험에서도 같은 결과를 내도록 직접 이스케이프한다(JSON.stringify의 \uXXXX는 CSS 이스케이프가 아니다).
 */
export function cssString(value) {
  return `"${String(value).replace(/[\\"]/g, '\\$&').replace(/[\0-\x1f\x7f]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;
}

/** 단추 열쇠(data-k) 하나를 찾는 선택자. */
export const keySelector = (key) => `[data-k=${cssString(key)}]`;

/**
 * 고른 단추가 판을 다시 받은 뒤(다른 기기에서 이어 하기, 새로 고침) 서 있을 칸의 선택자.
 * 음료는 고르면 메뉴(drink:)에서 메뉴 칸(slot:)으로, 다시 누르면 메뉴로 돌아가 열쇠 머리가 바뀌므로 음료 이름표(data-drink)로 찾는다.
 * 음료 이름에 쌍점이 있어도 첫 쌍점 뒤를 모두 이름으로 본다. 그 밖의 단추(seat: · promo: · mode: 등)는 같은 열쇠 그대로다.
 */
export function cellAfterPick(key) {
  const m = /^(?:drink|slot):([\s\S]+)$/.exec(String(key));
  return m ? `[data-drink=${cssString(m[1])}]` : keySelector(key);
}
