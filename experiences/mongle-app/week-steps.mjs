// 미리 서울 — 새 한글 주 Day 2~7의 걸음 (2026-12-15)
//
// Day 1의 걸음(풀어 읽기, 치기, 바꾸기, 고르기)은 week.mjs에 있다. 여기에는 그다음 날부터 하나씩 나오는 새 꼴을 둔다.
// 화면과 기록의 도구는 week.mjs가 건네준다(K). 글자와 자리, 문구는 모두 자료(week-days.mjs, week-copy.mjs)에서 온다.
import { ink, liveWord, loadAllPaths, tile, widthOf } from './ink.mjs';
import { isSyllable, split } from './lib/compose.mjs';
import { itemOf, parseKey } from './lib/record.mjs';
import { PICS, SAID, SIGNS, SOUND, WEEK, WORDS, atlasUnits, meaningOf, nearSounds, signOf, soundOf, wordsUpTo } from './week-days.mjs';

const pcAt = (word, i, p) => [...word].slice(0, i).reduce((s, ch) => s + split(ch).length, 0) + p;

export function moreSteps(K) {
  const { within, COLOR, $, aimOf, ask, calm, cap, ear, esc, flash, fourOf, goButton, inkOn, lang, light, litOn, nl, now, optOf, own, play, put, reveal, scene, sheet, sender, shot, showHand, shuffle, sleep, t, told, tone, until } = K;
  const mean = (w) => meaningOf(w, lang());
  const sayLine = (text, size = 24) => `<p class="say" style="font-size:${size}px">${nl(text)}</p>`;
  const bareBoard = () => { const b = shot.board; b.replaceChildren(); b.removeAttribute('role'); b.tabIndex = -1; b.removeAttribute('aria-label'); b.onclick = null; shot.word = null; return b; };
  const jolt = (b) => { if (!calm()) b.animate([{ translate: '0 0' }, { translate: '-6px 0' }, { translate: '5px 0' }, { translate: '0 0' }], { duration: 240 }); };

  /* ── 아침 길: 어제까지의 글자를 처음 보는 간판에서 읽는다. 낱말은 새 엔진이 고른다 ── */
  async function morning({ fresh, again, order = 'morning', onTurn = null }, ctx) {
    const L = lang(), place = { ...fresh, ...again };
    const near = [...new Set([...Object.keys(place), ...wordsUpTo(ctx.day - 1, L)])];
    const items = (list) => Object.keys(list).map((w) => itemOf({ kind: 'read', text: w, units: atlasUnits(w), format: 'single-choice' }));
    // 처음 보는 낱말 셋 사이에, 어제 읽은 낱말 둘을 다른 자리에서 만난다
    const bags = [items(fresh), items(again)], turns = order === 'morning' ? [0, 1, 0, 1, 0] : [0, 1, 0, 1, 0, 1];
    const set = K.startSet(order, turns.length);
    const missed = [];
    let shown = 0;
    const one = async (word, pic) => {
      tone(false);
      scene(pic, { ...optOf(pic, 318), slide: shown > 0, fresh: true });
      shown += 1;
      const w = put(word, { color: inkOn() });
      const q = ask('read', word, 'single-choice');
      const good = await until((ok) => {
        const n = sheet(`${sayLine(shown === 1 ? t().morning : t().what)}${fourOf(shuffle([word, ...nearSounds(word, near, L, ctx.known)]), (x) => soundOf(x, L))}`);
        n.style.paddingBottom = 'calc(8px + var(--sb))';
        n.querySelectorAll('.four button').forEach((b) => { b.onclick = async () => {
          const right = b.dataset.w === word;
          q.answer({ correct: right, selected: b.dataset.w, right: word });
          n.querySelectorAll('.four button').forEach((x) => { x.disabled = true; x.classList.add(x.dataset.w === word ? 'ok' : 'no'); });
          play(word);
          if (right) { w.all(litOn(), { pop: true }); if (PICS[pic].tone === 'dark') w.el.classList.add('lit'); shot.cam.classList.remove('dim'); }
          const s = $('.say', n); s.textContent = cap(mean(word)); s.style.fontSize = '34px';
          await sleep(right ? 1050 : 1700);
          within(shown / (turns.length + 1));
          ok(right);
        }; });
      });
      return good;
    };
    for (const turn_ of turns) {
      const left = bags[turn_].length ? bags[turn_] : bags[1 - turn_];
      if (!left.length) break;
      const got = set.pick(left);
      const item = got?.item ?? left[0], at = left.findIndex((x) => x.itemKey === item.itemKey);
      left.splice(Math.max(0, at), 1);
      const word = parseKey(item.itemKey).text;
      if (!(await one(word, place[word]))) missed.push(word);
      onTurn?.(shown);
    }
    for (const word of missed.slice(0, 2)) await one(word, 'board'); // 놓친 낱말은 다른 자리에서 한 번 더 만난다
    K.endSet(true);
    if (order === 'morning') K.startSet(ctx.again ? 'more' : 'scene', 20);
  }

  /* ── 전광판과 메뉴판: 찾던 줄을 고른다 ── */
  async function rows({ pic, rows: list, asks, done }) {
    const P = PICS[pic], opt = optOf(pic, 292);
    tone(false);
    scene(pic, opt);
    const b = bareBoard(), a = aimOf(pic, shot.opt), W = (a.W * P.box[2]) / 100, H = (a.Hp * P.box[3]) / 100;
    const unit = (s) => widthOf(s, 1000) / 1000, pk = .56;
    const tall = Math.min(...P.slots.map(([, h]) => h)) / 100 * H;
    const px = Math.min(tall * .64, (W - 46) / (Math.max(...list.map(([w]) => unit(w))) + Math.max(...list.map(([, r]) => unit(r))) * pk + .25));
    const dark = P.tone === 'dark', base = inkOn();
    const made = list.map(([word, right], i) => {
      const r = document.createElement('button');
      r.className = 'rowb'; r.setAttribute('aria-label', word);
      Object.assign(r.style, { top: `${P.slots[i][0]}%`, height: `${P.slots[i][1]}%` });
      const draw = (c) => r.replaceChildren(ink(word, px, c, { pad: 3 }), ink(right, px * pk, c, { pad: 2, felt: false }));
      draw(base); b.appendChild(r);
      return { r, word, draw, on: false };
    });
    for (const [key, want, who] of asks) {
      await until((ok) => {
        sheet(`<div style="margin-top:22px">${told(t().rows[key], who, 24)}</div>`);
        // 두 줄을 찾을 때는 어느 것을 먼저 눌러도 된다. 기록은 낱말마다 따로 열고, 틀린 누름은 먼저 적힌 낱말의 것으로 센다
        const open = [...want], q = new Map(want.map((w) => [w, ask('read', w, 'single-choice')])), slips = new Set();
        let lock = false;
        made.forEach((m) => { m.r.disabled = m.on; m.r.onclick = async () => {
          if (lock || m.on) return;
          play(m.word);
          if (!open.includes(m.word)) { const w = open[0]; if (!slips.has(w)) q.get(w).answer({ correct: false, selected: m.word, right: w }); slips.add(w); jolt(m.r); return; }
          if (!slips.has(m.word)) q.get(m.word).answer({ correct: true, selected: m.word, right: m.word });
          m.on = true; m.r.disabled = true;
          m.draw(dark ? COLOR.butter : COLOR.brown); m.r.classList.add(dark ? 'lit' : 'fill');
          open.splice(open.indexOf(m.word), 1);
          if (open.length) return;
          lock = true; await sleep(820); within((asks.findIndex(([x]) => x === key) + 1) / (asks.length + .5)); ok();
        }; });
        showHand(made.find((m) => open.includes(m.word)).r, 'hand:rows', 5200);
      });
    }
    play('earn'); shot.cam.classList.remove('dim');
    const [big, small] = t().done[done];
    await flash(big, small);
  }

  /* ── 규칙 하나를 여러 글자에서: 획을 더하고, 겹치고, 합친다 ── */
  async function turn({ cells, say }) {
    const L = lang(), n = cells.length, ends = cells.every(([a, b]) => a === b);
    tone(false);
    scene('board', { bw: 352, yc: 208, sh: 300 });
    // 넓은 화면에서는 글자판이 커진 만큼 글자도 키운다
    const b = bareBoard(), grown = (aimOf('board', shot.opt).W * PICS.board.box[2]) / 100 / 352;
    const pairs = cells.some(([a]) => [...a].length === 2), px = (n === 2 ? 124 : n === 3 ? (pairs ? 66 : 92) : 98) * Math.max(1, grown);
    const grid = document.createElement('div'); grid.className = `cells c${n}`; b.appendChild(grid);
    const letter = (u) => (isSyllable(u) ? soundOf(u, L) : own(u)[0]);
    const small = ([from, to]) => (ends ? mean(to) : [...from].map(letter).join('+'));
    const over = (c) => { c.style.position = 'absolute'; c.style.left = '50%'; c.style.top = '50%'; c.style.translate = '-50% -50%'; return c; };
    const draw = (u, c) => over(ink(u, px, ends ? (_, p) => (p === 2 ? c : COLOR.cream) : c));
    await until((ok) => {
      const s = sheet(`${sayLine(t().turn[say])}<div class="cols n${n}">${cells.map((c) => `<p><span>${esc(small(c))}</span><b></b></p>`).join('')}</div><p class="hint push" data-hint>${esc(t().tapEach)}</p>`);
      const seen = new Set(), cream = new Map();
      const btns = cells.map(([from, to], i) => {
        const c = document.createElement('button');
        c.className = 'cell'; c.setAttribute('aria-label', to);
        const two = [...from].length === 2 || 'ㄲㄸㅃㅆㅉ'.includes(to), parts = [...from].length === 2 ? [...from] : [from];
        if (ends) c.appendChild(draw(to, COLOR.coral)); else parts.forEach((u, k) => { const x = draw(u, COLOR.cream); if (parts.length === 2) x.style.marginLeft = `${(k ? 1 : -1) * px * .31}px`; c.appendChild(x); });
        c.onclick = async () => {
          play(isSyllable(to) ? to : SOUND[to]);
          const first = !seen.has(i);
          seen.add(i); within(seen.size / (n + 1));
          for (const [k, redraw] of cream) if (k !== i) redraw();
          if (first) {
            if (!ends) {
              const was = [...c.children];
              if (!calm() && two) {
                if (parts.length === 1) { const twin = draw(from, COLOR.coral); c.appendChild(twin); was.push(twin); twin.animate([{ transform: `translateX(${px * .62}px)`, opacity: 0 }, { transform: `translateX(${px * .2}px)`, opacity: 1 }], { duration: 230, easing: 'cubic-bezier(.3,.9,.3,1)', fill: 'forwards' }); was[0].animate([{ transform: 'none' }, { transform: `translateX(${px * -.14}px)` }], { duration: 230, fill: 'forwards' }); } else was.forEach((x, k) => x.animate([{ transform: 'none' }, { transform: `translateX(${(k ? -1 : 1) * px * .2}px)` }], { duration: 230, easing: 'cubic-bezier(.5,0,.4,1)', fill: 'forwards' }));
                await sleep(210);
              }
              const x = draw(to, COLOR.coral); c.appendChild(x);
              if (!calm()) x.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'scale(1.06)', offset: .6 }, { opacity: 1, transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
              was.forEach((y) => { if (calm()) y.remove(); else { y.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }); setTimeout(() => y.remove(), 170); } });
            }
            const out = s.querySelectorAll('.cols b')[i]; out.textContent = letter(to);
            if (!calm()) out.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
            cream.set(i, () => { cream.delete(i); if (!ends) { const x = draw(to, COLOR.cream); c.replaceChildren(x); } });
          } else if (!calm()) c.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 240 });
          if (first && seen.size === n) { const h = $('[data-hint]', s); h.outerHTML = goButton(esc(t().next), 'data-go', 'push'); $('[data-go]', s).onclick = ok; }
        };
        grid.appendChild(c);
        return c;
      });
      showHand(btns[0], 'hand:turn', 1500);
    });
  }

  /* ── 휴지 한 장: 방에는 숨이 나오고 빵에는 나오지 않는다 ── */
  async function puff({ pair }) {
    tone(false);
    scene('puffbg', { bw: 168, yc: 180, sh: 360, dim: false });
    const b = bareBoard(), P = PICS.puffbg;
    b.style.placeItems = 'start center';
    const paper = document.createElement('img'); paper.src = 'assets/img/tissue.webp'; paper.alt = ''; paper.className = 'tissue'; b.appendChild(paper);
    // 집게는 휴지 앞에 온다: 같은 사진에서 집게 자리만 오려 한 겹 더 얹는다
    const peg = document.createElement('img'); peg.src = `assets/img/${P.src}.webp`; peg.alt = ''; peg.className = 'peg'; shot.cam.appendChild(peg);
    let move = null;
    const blow = (hard) => { move?.cancel(); if (!calm()) move = paper.animate(hard ? [{ transform: 'perspective(520px) rotateX(0)' }, { transform: 'perspective(520px) rotateX(-52deg) skewX(3deg)', offset: .16 }, { transform: 'perspective(520px) rotateX(16deg) skewX(-2deg)', offset: .42 }, { transform: 'perspective(520px) rotateX(-9deg)', offset: .66 }, { transform: 'perspective(520px) rotateX(4deg)', offset: .84 }, { transform: 'perspective(520px) rotateX(0)' }] : [{ transform: 'none' }, { transform: 'none' }], { duration: hard ? 1500 : 10, easing: 'ease-in-out' }); };
    await until((ok) => {
      const n = sheet(`${sayLine(t().puff)}<p class="body" data-note style="min-height:24px"></p><div class="duo low">${pair.map((w) => `<button data-w="${w}" aria-label="${w}"><span data-ink></span><span class="cap">${esc(mean(w))}</span></button>`).join('')}</div>${goButton(esc(t().next), 'data-go disabled', 'push')}`);
      const seen = new Set();
      n.querySelectorAll('[data-w]').forEach((x, i) => {
        $('[data-ink]', x).appendChild(liveWord(x.dataset.w, 78, { color: COLOR.cream }).el);
        x.onclick = () => {
          play(x.dataset.w); blow(i === 0);
          $('[data-note]', n).textContent = i === 0 ? t().puffYes : t().puffNo;
          seen.add(i);
          if (seen.size === pair.length) { $('[data-go]', n).disabled = false; }
        };
      });
      $('[data-go]', n).onclick = ok;
      showHand(n.querySelector('[data-w]'), 'hand:puff', 1700);
    });
  }

  /* ── 받침이 빈 ㅇ 자리로 넘어간다 ── */
  async function link({ pic, word, at, say, rule }, ctx) {
    const L = lang(), main = pic.startsWith('sign'), px = [...word].length > 2 ? 100 : 124, said = SAID[word];
    tone(false);
    scene(pic, optOf(pic, 374));
    const w = put(word, { color: inkOn() });
    await until((ok) => {
      const n = sheet(`${sayLine(rule ? t().link[rule] : t().ask[say])}<button class="joined" aria-label="${word}"></button><p class="hint">${esc(t().readSelf)}</p>${goButton(ear(t().check), 'data-go', 'push')}`);
      const host = $('.joined', n), a = liveWord(word, px, { color: (i, p) => (i === at && p === 2 ? COLOR.coral : COLOR.cream) });
      host.appendChild(a.el);
      let on = false;
      const hear = async () => {
        if (on) return;
        on = true; $('[data-go]', n).disabled = true;
        const pcs = a.el.querySelectorAll('.pc'), tail = pcs[pcAt(word, at, 2)], hole = pcs[pcAt(word, at + 1, 0)];
        if (!calm()) {
          hole.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' });
          tail.animate([{ transform: 'none' }, { transform: `translate(${px * .74}px,${px * -.36}px)` }], { duration: 420, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
          await sleep(430);
        }
        const tight = rule === 'tense';
        const b = liveWord(said, px, { color: (i, p) => ((i === at + 1 && p === 0) || (tight && i === at && p === 0) ? COLOR.coral : COLOR.cream) });
        host.replaceChildren(b.el);
        if (!calm()) b.el.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 180 });
        const h = $('.hint', n); h.textContent = soundOf(word, L); h.classList.add('said');
        await play(word);
        await sleep(620);
        await light(w, { white: main });
        ok();
      };
      $('[data-go]', n).onclick = hear; host.onclick = hear; shot.board.onclick = hear;
    });
    if (main) await reveal({ big: cap(mean(word)), small: '' }, () => play(word)); else await flash(cap(mean(word)), '', () => play(word));
  }

  /* ── 하루의 가운데 ── */
  async function rest({ left }, ctx) {
    if (ctx.again) return;
    within(1);
    scene(`sign${ctx.day}`, { bw: 320, yc: 196, sh: 316, dim: false });
    const w = put(signOf(ctx.day, lang()), { color: COLOR.butter }); w.el.classList.add('lit');
    tone(true);
    await until((ok) => {
      const n = sheet(`<p class="say" style="font-size:40px">${esc(t().halfBig)}</p><p class="body" style="font-size:19px">${esc(t().halfSmall(left))}</p>${goButton(esc(t().keepOn), 'data-go', 'push')}<button class="txt" data-rest>${esc(t().rest)}</button>`);
      $('[data-go]', n).onclick = ok;
      $('[data-rest]', n).onclick = () => K.stopAt(ctx);
    });
  }

  /* ── 문자에 내 이름이 왔다. 이름을 적지 않았으면 지나간다 ── */
  async function called({ who }, ctx) {
    const name = K.state().name;
    if (!name) return;
    await loadAllPaths();
    if (ctx.live?.() === false) return;
    const text = `${name.ko} 씨!`;
    tone(false);
    scene('phone', { bw: 224, yc: 190, sh: 300 });
    const px = K.fitPx(text, 'phone', shot.opt, { fill: .78, max: 60 }), w = put(text, { color: inkOn(), px });
    const b = tile('', widthOf(text, px) + 30, px + 34, { base: '#FFFFFF' }); b.style.gridArea = '1/1'; shot.board.prepend(b);
    sender(who, ctx.known);
    await until((ok) => {
      const n = sheet(`${sayLine(t().called, 27)}${goButton(esc(t().next), 'data-go', 'push')}`);
      const go = async () => { $('[data-go]', n).disabled = true; play('씨'); await light(w); ok(); };
      $('[data-go]', n).onclick = go; shot.board.onclick = go;
    });
    await flash(`${name.own}!`, t().calledBy, () => play('씨'));
  }

  /* ── 거리 전체: 불 꺼진 간판 일곱을 뜻만 듣고 찾아 켠다 ── */
  async function street(_, ctx) {
    const L = lang();
    tone(false);
    scene('street', { bw: 424, yc: 320, sh: 200, fresh: true, all: true }); // 짧은 화면에서도 맨 아래 간판이 판 위에 있어야 누를 수 있다
    const a = aimOf('street', shot.opt), days = Array.from({ length: WEEK }, (_x, i) => i + 1);
    const signs = days.map((day) => {
      const [l, top, w, h] = SIGNS[day - 1], text = signOf(day, L);
      const b = document.createElement('button');
      b.className = 'board find'; b.setAttribute('aria-label', text);
      Object.assign(b.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` });
      const px = Math.min(((a.Hp * h) / 100) * .86, (((a.W * w) / 100) * .9) / (widthOf(text, 1000) / 1000));
      const lw = liveWord(text, px, { color: COLOR.cream, k: .25 });
      b.appendChild(lw.el); shot.cam.appendChild(b);
      return { day, text, b, lw };
    });
    shot.board.remove();
    const t0 = now();
    for (const want of shuffle(signs)) {
      await until((ok) => {
        sheet(`<div style="margin-top:34px">${sayLine(t().find(mean(want.text)), 27)}</div>`);
        const q = ask('read', want.text, 'single-choice');
        let first = true;
        signs.forEach((s) => { s.b.onclick = async () => {
          if (s.lw.el.classList.contains('lit')) { play(s.text); return; }
          play(s.text);
          if (first) { q.answer({ correct: s === want, selected: s.text, right: want.text }); first = false; }
          if (s !== want) { jolt(s.b); return; }
          signs.forEach((x) => { x.b.onclick = null; });
          s.lw.all(COLOR.butter, { pop: true }); s.lw.el.classList.add('lit');
          within(signs.filter((x) => x.lw.el.classList.contains('lit')).length / (signs.length + 1));
          await sleep(560); ok();
        }; });
      });
    }
    const secs = Math.max(1, Math.round((now() - t0) / 1000)), span = (s) => t().span(Math.floor(s / 60), s % 60), first = K.state().first;
    play('achieve'); shot.cam.classList.remove('dim');
    await sleep(700);
    scene('street', { bw: 382, yc: 292, sh: 252, dim: false, all: true });
    tone(true);
    await until((ok) => {
      const n = sheet(`<p class="say" style="font-size:34px">${esc(t().streetDone)}</p><p class="body" style="font-size:17px">${nl(t().streetTook(first ? span(first) : '', span(secs)))}</p>${goButton(esc(t().next), 'data-go', 'push')}`);
      $('[data-go]', n).onclick = ok;
    });
  }

  return { morning, rows, turn, puff, link, rest, called, street };
}
