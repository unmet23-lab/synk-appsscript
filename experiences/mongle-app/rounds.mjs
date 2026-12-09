// 미리 서울 — 낱말을 읽는 장면 (2026-12-10)
//
// 아침 길 · 숙제 · 밤 정리 · 더 하기 · 돌아온 날이 함께 쓴다. 거리의 물건이나 간판에 놓인 낱말을 보고 두 소리 가운데 하나를 고른다.
// 그림의 빈 판(street.mjs SPOTS) 위에 펠트 글자를 얹고, 읽으면 그 글자가 버터색이 된다.
import { felted, glyphs } from './glyphs.mjs';
import { box, esc } from './frames.mjs';
import { OTHER, SIGN, SOUND_OF, SPOTS } from './street.mjs';

const CORAL = '#AE322A', BROWN = '#2a1f19', CREAM = '#F8EED9', BUTTER = '#F5C445';

// 그날 새로 배운 자모가 든 음절인지(오늘 글자만 코랄로 둔다)
const NEW_PARTS = {
  1: () => true,
  2: (i, v, f) => i === 7 || i === 8 || f === 21,
  3: (i, v) => v === 8 || i === 1,
};
export function hasTodaysLetter(ch, day) {
  const c = ch.codePointAt(0) - 0xac00;
  if (c < 0 || c > 11171 || !NEW_PARTS[day]) return false;
  return NEW_PARTS[day](Math.floor(c / 588), Math.floor((c % 588) / 28), c % 28);
}

// 틀린 소리를 짚어 주는 말은 그 짝이 맞는 간판에서만 쓴다(빵 간판의 「ㅂ이 둘」은 강을 읽을 때는 거짓말이다)
const WHY_PAIR = { 가: '나', 빵: '방', 꽃: '공' };

let meter = null;
function widthOf(text) {
  meter ??= document.createElement('canvas').getContext('2d');
  meter.font = '760 100px "SUIT Variable"';
  return meter.measureText(text).width / 100;
}
function wordCanvas(text, px, colorOf, cls) {
  const c = glyphs([...text].map((ch) => [ch, colorOf(ch)]), px, Math.ceil(widthOf(text) * px) + 4, Math.round(px * 1.26));
  felted(c, .56);
  c.className = cls;
  return c;
}

export function pairOf(text, day) {
  const other = OTHER[Math.min(3, day)]?.[text] ?? OTHER[3][text];
  return [[SOUND_OF[text], text], [SOUND_OF[other], other]];
}

// 낱말 하나의 판을 그린다. px는 그 줄의 글자 크기
function drawLine(line, text, px, { dark, day }) {
  const ln = document.createElement('div');
  ln.className = 'ln';
  for (const part of line) {
    const s = document.createElement('span');
    if (part === '*') {
      s.className = 'tg';
      s.style.padding = `0 ${Math.round(px * .1)}px`;
      s.append(
        wordCanvas(text, px, (ch) => (dark ? CREAM : hasTodaysLetter(ch, day) ? CORAL : BROWN), 'before'),
        wordCanvas(text, px, () => (dark ? BUTTER : BROWN), 'after'),
      );
      s.lastChild.style.left = `${Math.round(px * .1)}px`;
    } else {
      s.className = 'side';
      s.append(wordCanvas(part, px, () => (dark ? CREAM : BROWN), 'before'));
      if (part.startsWith(' ')) s.style.marginLeft = `${Math.round(px * .02)}px`;
    }
    ln.append(s);
  }
  return ln;
}

function fillPanel(node, panel, text, w, h, o) {
  if (panel.menu) {
    node.classList.add('menu');
    for (const [word, price] of panel.menu) {
      const now = word === text;
      const ln = drawLine(['*'], word, now ? 54 : 30, now ? o : { ...o, day: 0 });
      if (!now) { ln.classList.add('dim'); ln.firstChild.className = 'side'; ln.querySelector('.after').remove(); }
      const p = document.createElement('span');
      p.className = 'price'; p.textContent = price; ln.append(p);
      node.append(ln);
    }
    return;
  }
  const line = panel.lines[0];
  const full = line.map((x) => (x === '*' ? text : x)).join('');
  const room = panel.bubble ? .86 : .84;
  const px = Math.round(Math.min(panel.max ?? 120, (w * room) / (widthOf(full) + .2), (h * (panel.price ? .56 : .72)) / 1.1));
  node.append(drawLine(line, text, px, o));
  if (panel.price) {
    const p = document.createElement('span');
    p.className = 'price'; p.textContent = panel.price; node.append(p);
  }
}

// ctx는 frames.mjs와 같은 것에 size()(휴대폰 안쪽의 높이와 옆 여백), onFit(화면 크기가 바뀔 때 다시 맞추는 일)을 더한 것
export function createRounds(ctx, frames) {
  const { t, img, play, later, top, size, onFit } = ctx;

  // o: { day, text, spot, lbl, tail, mid, how, last, say }
  function read(o) {
    const S = SPOTS[o.spot];
    const signed = S.sign ? (S.sign === 'day1' ? SIGN : SIGN[S.sign]) : null;
    const ov = (k, cls) => `<img class="ov ${cls}" src="${img(k)}" alt="" style="${box(signed[k])}">`;
    return {
      html: `<div class="scr scene"><div class="pic" id="pic"><img class="base" src="${img(S.img)}" alt="">
        ${signed ? S.off.map((k) => ov(k, 'dimmed')).join('') + S.on.map((k) => ov(k, 'lt')).join('') : S.panels.map((p) => `<div class="panel${S.dark ? ' dk' : ''}${p.bubble ? ' bubble' : ''}" lang="ko" style="${box(p)}"></div>`).join('')}</div>
        ${top(null, true)}${frames.readSheet(o.say ?? t().read[o.spot], t().mean[o.text] ?? '', { lbl: o.lbl, tail: o.tail, mid: o.mid, how: o.how })}</div>`,
      mount(r) {
        const pic = r.querySelector('#pic');
        const sheet = r.querySelector('.sheet');
        // 읽을 글자가 장면의 가운데쯤 오게 그림을 놓는다. 그림은 양옆 여백까지 덮는다
        const at = signed
          ? (S.sign === 'day1' ? (S.on.length > 1 ? [SIGN.ga, SIGN.bang] : [SIGN.ga]) : [signed.word])
          : S.panels;
        const mid = [at.reduce((a, p) => a + p.l + p.w / 2, 0) / at.length / 100, at.reduce((a, p) => a + p.t + p.h / 2, 0) / at.length / 100];
        const fit = () => {
          const { H, bleed, st } = size();
          const region = H - sheet.offsetHeight + 24;
          const ar = S.size[1] / S.size[0];
          const need = 390 + bleed * 2;
          const w = Math.max(need, region / ar, signed ? need * 1.12 : 0);
          const h = w * ar;
          const aim = st + 56 + (region - st - 56) * .47;
          const y = Math.min(0, Math.max(region - h, aim - mid[1] * h));
          const x = Math.min(-bleed, Math.max(390 + bleed - w, 195 - mid[0] * w));
          Object.assign(pic.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
          return [w, h];
        };
        const [w, h] = fit();
        onFit(fit);
        if (!signed) r.querySelectorAll('.panel').forEach((n, i) => fillPanel(n, S.panels[i], o.text, (S.panels[i].w / 100) * w, (S.panels[i].h / 100) * h, { dark: S.dark, day: o.day }));
        const ps = pairOf(o.text, o.day);
        const why = signed && WHY_PAIR[o.text] === ps[1][1] ? t().why : {};
        frames.readSign(r, {
          text: o.text, ps, ok: ps[0][0], why, say: t().youRead(o.text), last: o.last,
          right() {
            r.querySelectorAll('.panel').forEach((n) => n.classList.add('read'));
            r.querySelectorAll('.ov.lt').forEach((n) => { n.style.opacity = 1; });
            r.querySelectorAll('.ov.dimmed').forEach((n) => { n.style.opacity = 0; });
            play(ps[0][0]);
            later(() => play('earn'), 500);
          },
        });
      },
    };
  }

  // 밤 정리: 하루 끝 장면에 걸린 종이표의 낱말을 한 번 더 읽는다. 놓친 것이 없으면 오늘과 내일의 말만 남는다
  function night(o) {
    const asks = o.text != null;
    return {
      html: `<div class="scr scene night"><div class="cover" id="cv"><img src="${img(o.pic)}" alt="" style="object-position:50% 70%">${asks ? '<div class="tag" id="tag" lang="ko"><div class="panel" style="position:relative"></div></div>' : ''}</div>
        ${top(null, true)}${asks ? frames.readSheet(t().nightAsk, t().mean[o.text] ?? '', { lbl: o.lbl, how: false, mid: o.mid })
    : `<div class="sheet rs"><div class="lbl">${o.lbl}</div><p class="say">${esc(t().nightClear)}</p>${o.mid ?? ''}<button class="cta k" data-next>${esc(t().finish)}</button></div>`}</div>`,
      mount(r) {
        const sheet = r.querySelector('.sheet');
        const fit = () => { r.querySelector('#cv').style.height = `${size().H - sheet.offsetHeight + 24}px`; };
        fit(); onFit(fit);
        if (!asks) return;
        const tag = r.querySelector('#tag');
        const panel = tag.firstChild;
        panel.append(drawLine(['*'], o.text, o.text.length > 2 ? 38 : 48, { dark: false, day: o.day }));
        Object.assign(tag.style, { right: '64px', top: '54%' });
        const ps = pairOf(o.text, o.day);
        frames.readSign(r, { text: o.text, ps, ok: ps[0][0], say: t().youRead(o.text), last: o.last, right() { panel.classList.add('read'); play(ps[0][0]); later(() => play('earn'), 500); } });
      },
    };
  }

  return { read, night };
}
