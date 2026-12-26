// 1호 책 판매 쪽 한국어 판의 화면 틀(2026-12-19 다시 지은 판). build.mjs가 부른다.
//   기본은 매주 새 글을 앞세운 1년 구성이다. 기간별 구성표를 시험할 때는 본문을 먼저 보여 준다.
//   값 칸은 구성의 꼴을 따라간다. 기간이 다른 셋이면 buy, 1년 구성이면 buyYear다(text.mjs의 planKind).
//   글은 text.mjs, 미리보기 쪽은 peek.json, 목차는 toc.json, 주간 글은 웹북의 patchnotes.json, 작업 폴더는 웹북의 스타터킷 원본에서 온다.
//   여기에는 문장을 적지 않는다. 단추 이름처럼 짧은 말도 text.mjs의 UI에 있다.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const won = (n) => Number(n).toLocaleString('ko-KR');

/* ---------- 낱말 묶기 ---------- */
// 사파리는 여는 따옴표와 괄호, 파일 이름의 점 바로 뒤에서 줄을 바꾸고 마침표 다음의 닫는 따옴표도 홀로 넘긴다. 크롬도 닫는 따옴표와 조사를 다른 줄로 떼어 놓는다(2026-12-24에 두 엔진을 폭 19가지로 잼).
//   글은 한 글자도 바꾸지 않고, 그렇게 갈라질 수 있는 토막만 keep-word로 감싼다. span은 page.css가 자리마다 골라 쓰고 있어서 쓰지 않는다.
//   여는 괄호 앞, 빗금과 가운뎃점 뒤는 줄이 바뀌어도 읽는 데 걸리지 않으니 거기서 토막을 나눈다. 그래야 긴 낱말이 좁은 화면을 넘치지 않는다.
//   그렇게 나눠도 글자 크기의 열네 배보다 긴 토막(긴 주소, 긴 명령)은 묶지 않는다. 너비 320에서 본문 한 줄이 열여섯 배쯤이다.
const NOT_BODY = /<(script|style|title)\b[\s\S]*?<\/\1>|<aside class="sheet"[\s\S]*?<\/aside>|<[^>]*>|[^<]+/g;
const PIECE = /(?<!^|[\s([{‘“「『]|&#39;|&quot;)(?=\()|(?<=[^\s([{‘“「『;][/·])(?![\s/·)\]}’”」』.,]|&#39;|&quot;|$)/;
const SPLITS = /(?:[([{‘“「『]|&#39;|&quot;)\S|(?:[)\]}’”」』%]|&#39;|&quot;)(?:[가-힣)\]}’”」』.,!?:;…]|&#39;|&quot;)|[.,!?…](?:[)\]}’”」』]|&#39;|&quot;)|\.[A-Za-z0-9]|[A-Za-z0-9]-[A-Za-z0-9]/;
const tooLong = (x) => [...x.replace(/&#?\w+;/g, '-')].reduce((n, c) => n + (c > '\u2e80' ? 1 : 0.55), 0) > 14;
export const keepWords = (html) => html.replace(NOT_BODY, (m) => (m[0] === '<' ? m
  : m.replace(/\S+/g, (w) => w.split(PIECE).map((x) => (SPLITS.test(x) && !tooLong(x) ? `<keep-word>${x}</keep-word>` : x)).join(''))));

/** 어디로 사게 할지. 홈페이지 결제(direct-ko)가 approved면 홈페이지가 먼저고, 아니면 승인된 크몽이 먼저다. */
export function saleRoute(channels) {
  const list = Array.isArray(channels?.channels) ? channels.channels : [];
  const direct = list.find((c) => c.id === 'direct-ko');
  const kmong = list.find((c) => c.id === 'kmong' && c.status === 'approved' && /^https:\/\//.test(String(c.url || '')));
  const first = direct?.status === 'approved' ? 'direct' : kmong ? 'kmong' : null;
  if (!first) throw new Error('channels.json에 지금 살 수 있는 곳이 없습니다(direct-ko 또는 kmong이 approved여야 합니다)');
  return { first, kmong: kmong ? kmong.url : null };
}

const buyAttrs = (route) => (route.first === 'direct'
  ? 'href="#checkout" data-open-checkout'
  : `href="${esc(route.kmong)}" target="_blank" rel="noopener noreferrer" data-store="kmong"`);

/* ---------- 책 속 ---------- */
function block(b, asset) {
  const t = (s) => esc(s);
  switch (b.t) {
    case 'k': return `<p class="r-k">${t(b.v)}</p>`;
    case 'h2': return `<h3 class="r-h2">${t(b.v)}</h3>`;
    case 'h3': return `<h3 class="r-h3">${t(b.v)}</h3>`;
    case 'h4': return `<h4 class="r-h4">${t(b.v)}</h4>`;
    case 'step': return `<h4 class="r-step">${t(b.v)}</h4>`;
    case 'cap': return `<p class="r-cap">${t(b.v)}</p>`;
    case 'note': return `<p class="r-note">${t(b.v)}</p>`;
    case 'p': return `<p>${t(b.v)}</p>`;
    case 'ul': return `<ul>${b.v.map((x) => `<li>${t(x)}</li>`).join('')}</ul>`;
    case 'box': return `<blockquote><b>${t(b.v[0])}</b>${b.v.slice(1).map((x) => `<p>${t(x)}</p>`).join('')}</blockquote>`;
    case 'rows': return `<dl class="r-rows">${b.v.map(([h, ...rest]) => `<div><dt>${t(h)}</dt>${rest.map((x) => `<dd>${t(x)}</dd>`).join('')}</div>`).join('')}</dl>`;
    case 'fig': return `<img src="${asset(b.src)}" alt="" width="${b.w}" height="${b.h}" loading="lazy">`;
    default: throw new Error(`모르는 글 꼴: ${b.t}`);
  }
}

function peek(T, UI, data, asset) {
  const tabs = T.peek.map((x, i) => `<button type="button" role="tab" id="pt${i}" aria-controls="sp${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-i="${i}">${esc(x.q)}</button>`).join('');
  const spreads = data.spreads.map((pair, i) => `
      <div class="spread" role="tabpanel" id="sp${i}" aria-labelledby="pt${i}"${i ? ' hidden' : ''}>${pair.map((p, k) => {
        const pg = data.pages[p];
        return `
        <article class="pg" data-p="${p}" data-side="${k}">
          <img class="pg-img" src="${asset(`pages/${p}.webp`)}" alt="${esc(UI.pageAlt.replace('{쪽}', p))}" width="${pg.w}" height="${pg.h}"${i ? ' loading="lazy"' : ''} decoding="async">
          <div class="pg-txt">${pg.blocks.map((b) => block(b, asset)).join('')}<p class="r-no">${p}</p></div>
        </article>`;
      }).join('')}
      </div>`).join('');
  return `
<section class="peek dark" id="peek" aria-labelledby="peek-h">
  <div class="wrap">
    <div class="head"><h2 id="peek-h">${esc(T.peek_title)}</h2></div>
    <div class="peek-q" role="tablist" aria-labelledby="peek-h">${tabs}</div>
    <div class="peek-bar">
      <p class="peek-a" data-answer aria-live="polite">${esc(T.peek[0].a)}</p>
      <div class="peek-ctl">
        <button type="button" class="mode" data-view-toggle aria-pressed="false"><span class="v-img">${esc(UI.readText)}</span><span class="v-txt">${esc(UI.readPage)}</span></button>
        <span class="peek-no">${esc(UI.pagePre)} <b data-now>1, 2</b>${esc(UI.pageOf.replace('{수}', data.spreads.flat().length))}</span>
        <button type="button" class="arr" data-step="-1" aria-label="${esc(UI.prev)}">${ARROW_L}</button>
        <button type="button" class="arr" data-step="1" aria-label="${esc(UI.next)}">${ARROW_R}</button>
      </div>
    </div>
    <div class="stage" data-stage>${spreads}
    </div>
    <div class="peek-more"><button type="button" class="arr" data-step="-1" aria-label="${esc(UI.prev)}">${ARROW_L}</button><span class="peek-no">${esc(UI.pagePre)} <b data-now>1</b>${esc(UI.pageOf.replace('{수}', data.spreads.flat().length))}</span><button type="button" class="arr" data-step="1" aria-label="${esc(UI.next)}">${ARROW_R}</button></div>
  </div>
</section>
<script type="application/json" id="peek-answers">${JSON.stringify(T.peek.map((x) => x.a)).replace(/</g, '\\u003c')}</script>`;
}

const ARROW_L = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H5M11 5.5 4.5 12l6.5 6.5"/></svg>';
const ARROW_R = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 5.5l6.5 6.5-6.5 6.5"/></svg>';

/* ---------- 이번 주 업데이트 ---------- */
const weekName = (iso, UI) => { const [y, m, d] = iso.split('-').map(Number); return UI.week.replace('{년}', y).replace('{월}', m).replace('{일}', d); };

function weekly(T, UI, notes) {
  const weeks = [...notes.weeks].sort((a, b) => (a.week < b.week ? 1 : -1)).slice(0, 4);
  return `
<section class="weekly" id="weekly" aria-labelledby="weekly-h">
  <div class="wrap cols">
    <div class="side">
      <h2 id="weekly-h">${esc(T.weekly_title)}</h2>
      <p class="lead">${esc(T.weekly_lead)}</p>
      <div class="issues" role="tablist" aria-label="${esc(T.weekly_prev)}">${weeks.map((w, i) => `<button type="button" role="tab" id="wt${i}" aria-controls="wk${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-i="${i}"><time datetime="${esc(w.week)}">${esc(weekName(w.week, UI))}</time><span>${esc(w.verdict.headline)}</span></button>`).join('')}</div>
    </div>
    <div class="body">${weeks.map((w, i) => `
      <section class="issue" role="tabpanel" id="wk${i}" aria-labelledby="wt${i}"${i ? ' hidden' : ''}>
        <p class="lab">${esc(T.weekly_l1)}</p>
        <h3>${esc(w.verdict.headline)}</h3>
        <p>${esc(w.verdict.body)}</p>
        <p class="lab">${esc(T.weekly_l2)}</p>
        <h4>${esc(w.waste.name)}</h4>
        <p>${esc(w.waste.why)}</p>
        <p>${esc(w.waste.instead)}</p>
        <p class="lab">${esc(T.weekly_l3)}</p>
        <h4>${esc(w.recipe.title)}</h4>
        <p>${esc(w.recipe.when)}</p>
        <div class="prompt"><pre data-prompt>${esc(w.recipe.prompt)}</pre><button type="button" class="copy" data-copy data-done="${esc(UI.copied)}" data-fail="${esc(UI.copyFail)}">${esc(T.weekly_copy)}</button></div>
      </section>`).join('')}
    </div>
  </div>
</section>`;
}

/* ---------- 매주 새 글 1년 (YEAR 짜임) ---------- */
/** 산 사람의 작업 폴더 파일 이름이 든 문장은 처음 온 사람이 알 수 없어 뺀다. 나머지는 나온 글 그대로다. */
const forNew = (s) => s.split(/(?<=\.) /).filter((x) => !/\w_\w+\.md/.test(x)).join(' ');
/** 긴 요청문은 문장마다 줄을 바꿔 보인다. 복사되는 글은 원문 그대로다. */
const bySentence = (s) => s.split(/(?<=\. )/).map((x) => `<span>${esc(x)}</span>`).join('');
/** 왼쪽 목록에서 고르고 오른쪽에서 끝까지 읽는다. 목록은 나온 차례대로 세우고, 그 밑에 오늘 사면 언제까지 이어지는지 적는다. */
export function weeklyYear(T, UI, notes, YEAR) {
  const out = [...notes.weeks].sort((a, b) => a.week.localeCompare(b.week)).slice(-4), last = out.length - 1;
  return `
<section class="weekly year" id="weekly" aria-labelledby="weekly-h">
  <div class="wrap cols">
    <div class="side">
      <h2 id="weekly-h">${esc(T.weekly_title)}</h2>
      <p class="lead">${esc(T.weekly_lead)}</p>
      <p class="issues-h">${esc(T.issues_label)}</p>
      <div class="issues" role="tablist" aria-label="${esc(T.issues_label)}">${out.map((w, i) => `<button type="button" role="tab" id="wt${i}" aria-controls="wk${i}" aria-selected="${i === last}" tabindex="${i === last ? 0 : -1}" data-i="${i}"><time datetime="${esc(w.week)}">${esc(weekName(w.week, UI))}</time><span>${esc(w.verdict.headline)}</span></button>`).join('')}</div>
      <p class="today" data-today="${esc(T.year_today)}" data-days="${YEAR.weeks * 7}" hidden></p>
      <p class="after">${esc(T.year_lead)}</p>
    </div>
    <div class="body">${out.map((w, i) => `
      <section class="issue" role="tabpanel" id="wk${i}" aria-labelledby="wt${i}"${i !== last ? ' hidden' : ''}>
        <p class="lab">${esc(T.labels[0])}</p>
        <h3>${esc(w.verdict.headline)}</h3>
        <p>${esc(forNew(w.verdict.body))}</p>
        <p class="lab">${esc(T.labels[1])}</p>
        <h4>${esc(w.waste.name)}</h4>
        <p>${esc(w.waste.why)}</p>
        <p>${esc(w.waste.instead)}</p>
        <p class="lab">${esc(T.labels[2])}</p>
        <h4>${esc(w.recipe.title)}</h4>
        <p>${esc(w.recipe.when)}</p>
        <div class="prompt"><pre data-prompt>${bySentence(w.recipe.prompt)}</pre><button type="button" class="copy" data-copy data-done="${esc(UI.copied)}" data-fail="${esc(UI.copyFail)}">${esc(T.weekly_copy)}</button></div>
      </section>`).join('')}
    </div>
  </div>
</section>`;
}

/* ---------- 목차와 작업 폴더 ---------- */
function toc(T, UI, parts, data) {
  const shown = data.spreads.flat();
  const all = parts.flatMap((p) => p.chapters);
  const endOf = (c) => { const n = all[all.indexOf(c) + 1]; return n ? n.page - 1 : data.total; };
  const body = parts.filter((p) => /^\d부/.test(p.title));
  const row = (c) => {
    const [no, rest] = (c.title.match(/^(\d+장)\.\s*(.*)$/) || [, '', c.title]).slice(1);
    const i = rest.indexOf(': ');
    const [main, sub] = i > 0 ? [rest.slice(0, i), rest.slice(i + 2)] : [rest, ''];
    const hit = shown.find((p) => p >= c.page && p <= endOf(c));
    return `<li><span class="c-no">${esc(no)}</span><span class="c-t"><b>${esc(main)}</b>${sub ? ` <span>${esc(sub)}</span>` : ''}</span>${hit ? `<button type="button" class="txt c-see" data-goto="${hit}">${esc(UI.see)}</button>` : ''}<span class="c-p">${c.page}</span></li>`;
  };
  return `
    <div class="head"><h2 id="toc-h">${esc(T.toc_title)}</h2><p class="lead">${esc(T.toc_lead)}</p></div>
    <ol class="toc">${body.map((p, i) => {
      const [, no, name] = p.title.match(/^(\d부)\.\s*(.*)$/);
      return `
      <li class="part"><div class="part-h"><h3><span>${esc(no)}</span> ${esc(name.split(': ')[0])}</h3>${name.includes(': ') ? `<p class="part-s">${esc(name.split(': ').slice(1).join(': '))}</p>` : ''}<p class="part-p">${esc(T.toc_parts[i])}</p></div><ol>${p.chapters.map(row).join('')}</ol></li>`;
    }).join('')}
      <li class="part"><div class="part-h"><h3>${esc(UI.tocRest)}</h3></div><ol>${parts.filter((p) => !/^\d부/.test(p.title)).flatMap((p) => p.chapters).map(row).join('')}</ol></li>
    </ol>`;
}

function kit(T, UI, files) {
  let folder = null;
  const open = Math.max(0, files.findIndex((f) => f.name === 'CLAUDE.md'));
  const rows = files.map((f, i) => {
    const cut = f.name.lastIndexOf('/');
    const dir = cut > 0 ? f.name.slice(0, cut) : '';
    const head = dir && dir !== folder ? `<p class="k-dir">${FOLDER}${esc(dir)}</p>` : '';
    folder = dir;
    return `${head}<div class="kf"><button type="button" id="kt${i}" aria-controls="kp${i}" aria-expanded="${i === open}"${dir ? ' class="in"' : ''} data-i="${i}">${esc(f.name.slice(cut + 1))}</button>
        <div class="kp" role="region" tabindex="0" id="kp${i}" aria-labelledby="kt${i}"${i !== open ? ' hidden' : ''}><p class="kp-role">${esc(f.role)}</p><div class="md">${f.name === '.gitignore' ? `<pre>${esc(f.head)}</pre>` : md(f.head)}</div>${f.cut ? `<p class="kp-cut">${esc(UI.kitCut)}</p>` : ''}</div></div>`;
  }).join('');
  return `
    <div class="head kit-head" id="kit"><h2>${esc(T.kit_title)}</h2><p class="lead">${esc(T.kit_lead)}</p></div>
    <div class="kit" data-kit>${rows}</div>`;
}
/** 작업 폴더 파일의 첫 부분을 읽기 좋게: 제목, 목록, 표, 문단만 가른다. 글자는 바꾸지 않는다. */
function md(text) {
  const out = [];
  let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  const open = (tag) => { if (list !== tag) { close(); out.push(`<${tag}>`); list = tag; } };
  for (const line of text.split('\n')) {
    let m;
    if (!line.trim()) { if (list !== 'ol' && list !== 'ul') close(); continue; }
    if ((m = line.match(/^(#{1,4}) (.+)$/))) { close(); out.push(`<p class="m-h${m[1].length === 1 ? ' m-1' : ''}">${esc(m[2])}</p>`); }
    else if (/^\|[\s:|-]+\|$/.test(line)) continue;
    else if ((m = line.match(/^\| (.+) \|$/))) { open('dl'); const [a, ...b] = m[1].split(' | '); out.push(`<div><dt>${esc(a)}</dt><dd>${esc(b.join(', '))}</dd></div>`); }
    else if ((m = line.match(/^\s*- (?:\[ \] )?(.+)$/))) { open('ul'); out.push(`<li>${esc(m[1])}</li>`); }
    else if ((m = line.match(/^\d+\. (.+)$/))) { open('ol'); out.push(`<li>${esc(m[1])}</li>`); }
    else { close(); out.push(`<p>${esc(line)}</p>`); }
  }
  close();
  return out.join('');
}
const FOLDER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5h6.2l2 2.2H21v10.8H3z"/></svg>';

/* ---------- 맞는지와 질문 ---------- */
/** 금액과 날짜, 기간은 줄 끝에서 갈라지지 않게 붙여 둔다 */
const keep = (s) => esc(s).replace(/(년|월|약|책) (?=\d)/g, '$1\u00a0').replace(/(\d만) (?=원)/g, '$1\u00a0');
/** 책도 매주 바뀌는지 묻는 줄은 업데이트 글 질문 바로 다음에 둔다 */
const withMore = (T, list) => (T.faq_update ? [...list.slice(0, 4), T.faq_update, ...list.slice(4)] : list);
const fit = (T, over) => `
<section class="fit" id="fit" aria-labelledby="fit-h">
  <div class="wrap">
    <div class="head"><h2 id="fit-h">${esc(T.fit_title)}</h2></div>
    <div class="fit-2">
      <div><h3>${esc(T.fit_yes_label)}</h3><ul>${T.fit_yes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div><h3>${esc(T.fit_no_label)}</h3><ul>${T.fit_no.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
    </div>
    <dl class="faq" id="faq">${withMore(T, T.faq.map((x, i) => over[i] || x)).map((x) => `<div><dt>${esc(x.q)}</dt><dd>${x.s ? `<b>${keep(x.s)}</b> ` : ''}${keep(x.a)}</dd></div>`).join('')}</dl>
  </div>
</section>`;

/* ---------- 구성과 값 ---------- */
function buy(T, UI, route, plans) {
  const col = (p, i) => {
    const direct = route.first === 'direct' && p.productId;
    const attrs = direct ? `href="#checkout" data-open-checkout data-plan="${esc(p.productId)}"`
      : `href="${esc(route.kmong)}" target="_blank" rel="noopener noreferrer" data-store="kmong"`;
    const label = direct ? UI.buyDirect : UI.buyKmong.replace('{구성}', p.kmong);
    if (!direct && !route.kmong) return '';
    return `
      <article class="plan">
        <h3><b>${esc(UI.planWeeks.replace('{주}', p.weeks))}</b> <span>${esc(p.help ? UI.planWhatHelp.replace('{회}', p.help) : UI.planWhat)}</span></h3>
        <div class="for"><p>${esc(T.plans[i].for)}</p><i class="weeks" style="--n:${p.weeks}" aria-hidden="true"></i></div>
        <p class="price"><b${direct ? ` data-price-plain="${esc(p.productId)}"` : ''}>${won(p.price)}</b>${esc(UI.won)}</p>
        <a class="btn" ${attrs}>${esc(label)}</a>
      </article>`;
  };
  return `
<section class="buy dark" id="buy" aria-labelledby="buy-h">
  <div id="cmp-h" class="wrap">
    <div class="head"><h2 id="buy-h">${esc(T.buy_title)}</h2><p class="lead">${esc(T.buy_lead)}</p></div>
    <div class="plans">${plans.map(col).join('')}
    </div>
    <ul class="fine">${route.kmong ? `<li>${esc(T.buy_fee)}</li>` : ''}<li>${esc(T.buy_period)}</li><li>${esc(T.buy_once)}</li>${T.buy_note ? `<li>${esc(T.buy_note)}</li>` : ''}</ul>
  </div>
</section>`;
}

/** 1년 구성의 이름. 값 칸과 검색 자료가 같은 이름을 쓴다. */
export const yearName = (UI, p) => (p.share ? UI.yearPlanShare : p.help ? UI.yearPlanHelp.replace('{회}', p.help) : UI.yearPlan);

/** 1년 구성 하나를 크게, 도움이 붙은 구성을 곁에 쌓는다. 모두 한 번만 결제한다. */
function buyYear(T, UI, route, plans, answersFrom) {
  const a = `href="${esc(route.kmong)}" target="_blank" rel="noopener noreferrer" data-store="kmong"`;
  const [main, ...more] = plans;
  const lead = [T.buy_lead_one, T.buy_lead, T.buy_lead_three][more.length];
  const price = (p) => `<p class="price">${p.price ? `<b>${won(p.price)}</b>${esc(UI.won)}` : esc(UI.priceOpen)}</p>`;
  const terms = [T.buy_fee, T.buy_period, T.buy_once, T.buy_note].map((s, i) => (s ? `<div><dt>${esc(UI.yearTerms[i])}</dt><dd>${esc(s)}</dd></div>` : ''));
  // 질문과 화면 공유까지 파는 동안에는 언제부터 도와드리는지 단추에서 가까운 수수료 바로 다음에 적는다. 그때가 지나면 book-ko.mjs가 이 칸을 걷는다
  if (answersFrom && !T.buy_note && plans.some((p) => p.share)) terms.splice(1, 0, `<div data-until="${esc(answersFrom)}"><dt>${esc(T.buy_start_name)}</dt><dd>${keep(T.buy_start)}</dd></div>`);
  // 단추 셋이 모두 같은 크몽 화면을 열고, 거기서는 구성 이름이 영어이며 가운데 값이 먼저 골라져 있다. 어느 이름을 눌러야 하는지 단추와 바로 아래 칸에 적는다
  const label = (p, i) => (p.kmong ? UI.buyKmong.replace('{구성}', p.kmong) : T[`plan${i + 1}_btn`]);
  if (T.buy_pick) terms.splice(1, 0, `<div><dt>${esc(T.buy_pick_name)}</dt><dd>${esc(T.buy_pick)}</dd></div>`);
  return `
<section class="buy dark" id="buy" aria-labelledby="buy-h">
  <div id="cmp-h" class="wrap">
    <div class="head"><h2 id="buy-h">${esc(T.buy_title)}</h2><p class="lead">${esc(lead)}</p></div>
    <div class="duo${more.length > 1 ? ' trio' : ''}">
      <article class="plan big">
        <h3>${esc(UI.yearPlan)}</h3>
        ${price(main)}${T.plan1_week ? `
        <p class="per">${esc(T.plan1_week)}</p>` : ''}
        <div class="lines" aria-hidden="true">${'<i></i>'.repeat(main.weeks)}</div>
        <p class="for">${esc(T.plan1_for)}</p>
        <a class="btn" ${a}>${esc(label(main, 0))}</a>
      </article>${more.map((p, i) => `
      <article class="plan">
        <h3>${esc(yearName(UI, p))}</h3>
        ${price(p)}
        <p class="for">${esc(T[`plan${i + 2}_for`])}</p>${T[`plan${i + 2}_note`] ? `
        <p class="how">${esc(T[`plan${i + 2}_note`])}</p>` : ''}
        <a class="btn line" ${a}>${esc(label(p, i + 1))}</a>
      </article>`).join('')}
    </div>
    <dl class="terms">${terms.join('')}</dl>
  </div>
</section>`;
}

/* ---------- 솔리오 먼저 써 보기 ---------- */
/** 값을 다 본 뒤에 두는 마지막 칸. 손님 문의 한 줄이 답장이 되는 모습을 보이고 웹 체험으로 보낸다. */
function trySolio(T, asset) {
  const href = '/shift/solio/?from=book#solio-quote';
  const [askName, ask1, ask2] = T.try_ask, [outName, hello, item, option, sum, won43, next] = T.try_out;
  return `
<section class="try" id="try-solio" aria-labelledby="try-h">
  <div class="try-w">
    <h2 id="try-h"><span>${esc(T.try_title[0])}</span> <b>${esc(T.try_title[1])}</b></h2>
    <p class="lead">${T.try_lead.map((x) => `<span>${esc(x).replace('내 가게', '내\u00a0가게')}</span>`).join(' ')}</p>
    <a class="btn" href="${href}">${esc(T.try_btn)}</a>
  </div>
  <div class="try-k">
    <span class="try-in"><small>${esc(askName)}</small><span>${esc(ask1)}<br>${esc(ask2)}</span><img src="${asset('try-cake.webp')}" alt="" width="480" height="479" loading="lazy" decoding="async"></span>
    <span class="try-out"><small>${esc(outName)}</small><span>${esc(hello)} <b>${esc(item)}</b>,<br><b>${esc(option)}</b> ${esc(sum)}</span><b class="try-won">${esc(won43)}</b><span>${esc(next)}</span></span>
    <a class="try-go" href="${href}" tabindex="-1" aria-hidden="true"></a>
  </div>
</section>`;
}

/* ---------- 한 쪽 전체 ---------- */
/** 사이트 공용 방문 기록. 공개하는 판에만 싣고 고르기 전의 후보 판은 세지 않는다. 태그의 꼴은 tools/공개.js가 검사하니 속성을 더하지 않는다. */
const VISIT = '<script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script>';
/** 휴대폰 글자 크기 설정이 키운 배율을 재어 --tz에 적는 공용 파일. 너비에 맞춘 큰 글자가 잘리지 않는다 */
const TEXTSCALE = '<script defer src="/assets/v13/textscale.js?v=24a023ffd161"></script>';
export function renderPage({ T, UI, SALE, PLANS, kind, FAQ_DIRECT, peekData, tocData, notes, kitFiles, channels, asset, sheet, jsonld, title, description, YEAR = null, preview = false }) {
  const route = saleRoute(channels);
  const cta = (route.first === 'direct' ? T.cta_direct : T.cta_kmong) || UI.barBuy[route.first];
  const H = T.hero;
  const peekNav = ['#peek', UI.navPeek], weeklyNav = ['#weekly', UI.navWeekly];
  const nav = [...(YEAR ? [weeklyNav, peekNav] : [peekNav, weeklyNav]), ['#toc', UI.navToc], ['#fit', UI.navFaq]];
  const pic = YEAR ? YEAR.pic : { wide: 'hero-wide.webp', tall: 'hero-tall.webp', alt: UI.heroAlt };
  const spec = YEAR ? T.spec : UI.spec.map(([k, v]) => [k, v ?? T.spec_update]);
  const book = peek(T, UI, peekData, asset), news = YEAR ? weeklyYear(T, UI, notes, YEAR) : weekly(T, UI, notes);
  return keepWords(`<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#d9d8d5">
<meta name="referrer" content="no-referrer">
${preview ? '<meta name="synk-visit-scope" content="excluded">\n<meta name="robots" content="noindex,nofollow">' : `${TEXTSCALE}\n${VISIT}`}
<link rel="canonical" href="https://synk.im/ai/book/">
<link rel="alternate" hreflang="ko" href="https://synk.im/ai/book/">
<link rel="alternate" hreflang="en" href="https://synk.im/ai/book/en/">
<link rel="alternate" hreflang="mn" href="https://synk.im/ai/book/mn/">
<link rel="alternate" hreflang="x-default" href="https://synk.im/ai/book/">
<meta property="og:type" content="product">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="https://synk.im/ai/book/">
<meta property="og:locale" content="ko_KR">
<meta property="og:image" content="https://synk.im/assets/v13/og/ai-book.jpg?v=5f6767bd97">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${asset('assets/brand/favicon.svg')}" type="image/svg+xml">
${jsonld}
<link rel="preload" href="${asset('fonts/SUIT-Variable.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="preload" as="image" href="${asset(pic.wide)}" media="(min-width:901px)">
<link rel="preload" as="image" href="${asset(pic.tall)}" media="(max-width:900px)">
<link rel="stylesheet" href="${asset('page.css')}">
<script type="module" src="${asset('book.mjs')}"></script>
<script type="module" src="${asset('book-ko.mjs')}"></script>
</head>
<body data-locale="ko" data-route="${route.first}" data-release="${esc(SALE.release)}"${YEAR ? ' data-pack="year"' : ''}>
<a class="skip" href="#main">${esc(UI.skip)}</a>
<header class="top" data-top>
  <a class="logo" href="/" aria-label="SYNK"><img src="${asset('synk-master-dark.svg')}" alt="SYNK" width="92" height="23"></a>
  <nav aria-label="${esc(UI.navLabel)}">${nav.map(([h, t]) => `<a href="${h}">${esc(t)}</a>`).join('')}</nav>
  <div class="top-r"><span class="lang b-lang"><a href="./" aria-current="page" lang="ko">KR</a><a href="en/" lang="en" hreflang="en">EN</a><a href="mn/" lang="mn" hreflang="mn">MN</a></span><a class="top-buy" href="#buy">${esc(UI.navBuy)}</a></div>
</header>

<main id="main">
<section class="hero" data-hero aria-labelledby="hero-h">
  <picture><source media="(max-width:900px)" srcset="${asset(pic.tall)}" width="1170" height="2880"><img class="hero-bg" src="${asset(pic.wide)}" alt="${esc(pic.alt)}" width="5120" height="1560" fetchpriority="high"></picture>
  <div class="hero-in">
    <p class="hero-name">${esc(UI.bookTitle)}</p>
    <h1 id="hero-h"><span>${esc(H.line1)}</span> <b>${esc(H.line2)}</b></h1>
    <p class="hero-sub">${esc(T.hero_sub)}</p>
    <div class="act"><a class="btn" ${buyAttrs(route)} data-hero-buy>${esc(cta)}</a><a class="more" href="${YEAR ? '#weekly' : '#peek'}">${esc(T.cta_peek)}${ARROW_R}</a></div>
    <p class="hero-note">${esc(route.first === 'direct' ? T.hero_note_direct : T.hero_note)}</p>
  </div>
</section>
<dl class="spec">${spec.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
${YEAR ? news + book : `${book}
${news}`}
<section class="inside dark" id="toc" aria-labelledby="toc-h">
  <div class="wrap">${toc(T, UI, tocData, peekData)}
${kit(T, UI, kitFiles)}
  </div>
</section>
${fit(T, route.first === 'direct' ? FAQ_DIRECT : {})}
${kind === 'year' ? buyYear(T, UI, route, PLANS, SALE.answersFrom) : buy(T, UI, route, PLANS)}
${trySolio(T, asset)}
</main>

<footer class="foot dark">
  <div class="wrap">
    <p class="foot-last">${esc(T.final_line)}</p>
    <div class="foot-row"><span>${esc(UI.imprint)}</span><a href="mailto:${esc(UI.email)}">${esc(UI.email)}</a><a href="${esc(UI.privacyHref)}">${esc(UI.privacy)}</a><a href="https://synk.im/ai/manual/">${esc(UI.reader)}</a></div>
  </div>
</footer>

<div class="bar" data-bar hidden><p><b>${esc(T.bar[0] || UI.yearPlan)}</b><span>${esc(T.bar[1])}</span></p><a class="btn" ${buyAttrs(route)}>${esc(UI.barBuy[route.first])}</a></div>
${sheet}
</body>
</html>
`);
}
