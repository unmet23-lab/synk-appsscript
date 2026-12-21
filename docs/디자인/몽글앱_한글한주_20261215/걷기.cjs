'use strict';
// 미리 서울 한글 한 주: 하루를 처음부터 끝까지 사람처럼 눌러 걸으며 걸음마다 화면을 찍는다.
// 글이 판을 넘치거나 잘리거나 겹친 자리를 「흠」으로 알리고, 콘솔 오류와 실패한 요청을 끝에 모아 보인다.
// 화면이 알린 문항(「miri:ask」)이 모두 문항 은행(lib/bank.mjs)에 있는지, 걸음마다 낸 수가 그 걸음의 상한(maxAsks)을 넘지 않는지도 본다.
//
//   PORT=5419 node experiences/mongle-app/server.mjs          (다른 창에서 앱을 띄운다)
//   node docs/디자인/몽글앱_한글한주_20261215/걷기.cjs <나갈 앞이름> [--날 1] [--말 mn] [--너비 390] [--높이 844] [--포트 5419]
//        [--부터 <걸음>] [--까지 <걸음>]  그 걸음에서 시작하거나 그 앞에서 멈춘다
//        [--첫화면만]                      걸음마다 첫 화면만 찍는다
//        [--틀리게]                        아침 문제와 글자 바꾸기에서 한 번씩 틀린 뒤 맞힌다
//        [--이름없이]                      이름을 적지 않은 사람으로 걷는다
//        [--움직임줄임]                    기기가 움직임 줄이기를 켠 것으로 걷는다
//        [--자판]                          화면 대신 컴퓨터 자판으로 친다(글쇠, 보기 숫자, 엔터)
//
// 찍은 그림은 저장소 밖에 둔다. 그림에는 만든 도구의 표식이 들어 있다.
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '../../..');
// 워크트리에는 node_modules가 없어 공용 작업본의 것을 쓴다
const SHARED = path.dirname(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' }).trim());
const { chromium } = require(require.resolve('playwright', { paths: [ROOT, SHARED] }));
const { 화면시험, 닫기 } = require(path.join(ROOT, 'tools/lib/화면시험.cjs'));

const argv = process.argv.slice(2), has = (k) => argv.includes(`--${k}`), val = (k, d) => (has(k) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const out = argv[0];
if (!out || out.startsWith('--')) { console.error('쓰는 법: node 걷기.cjs <나갈 앞이름> [--날 1] [--말 mn|en] …(파일 첫머리)'); process.exit(2); }
const DAY = Number(val('날', 1)), L = val('말', 'mn'), W = Number(val('너비', 390)), H = Number(val('높이', 844)), URL_ = `http://localhost:${val('포트', 5419)}`;
const FROM = Number(val('부터', 0)), UNTIL = Number(val('까지', 999)), QUIET = has('첫화면만'), WRONG = has('틀리게'), CALM = has('움직임줄임'), TYPED = has('자판');
// 두벌식 자리
const KEY_AT = Object.fromEntries([['QWERTYUIOP', 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ'], ['ASDFGHJKL', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ'], ['ZXCVBNM', 'ㅋㅌㅊㅍㅠㅜㅡ']].flatMap(([a, b]) => [...a].map((c, i) => [[...b][i], `Key${c}`])));
Object.entries({ ㅃ: 'ㅂ', ㅉ: 'ㅈ', ㄸ: 'ㄷ', ㄲ: 'ㄱ', ㅆ: 'ㅅ', ㅒ: 'ㅐ', ㅖ: 'ㅔ' }).forEach(([up, j]) => { KEY_AT[up] = `Shift+${KEY_AT[j]}`; });
const NAME = L === 'mn' ? 'Номин' : 'Sardor';
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function walk(page, shot) {
  // 문항의 걸음은 그때의 진도다. 앱은 걸음을 마칠 때마다 저장할 진도를 알린다(miri:save) — 저장 자체는 탭 사이 자물쇠를 기다려 늦게 닿으니 알림의 진도를 먼저 읽고, 알림이 아직 없으면 저장소를 읽는다. 집을 지날 때마다 판(seg)을 새로 센다
  await page.addInitScript((day) => {
    window.__asks = []; window.__seg = 0; window.__saved = null;
    document.addEventListener('miri:save', (e) => { window.__saved = e.detail; });
    const stepNow = () => { try { return (window.__saved ?? JSON.parse(localStorage.getItem('synk.miri-week.v1')))?.days?.[day]?.step ?? 0; } catch { return 0; } };
    document.addEventListener('miri:ask', (e) => { window.__asks.push({ key: e.detail.itemKey, step: stepNow(), seg: window.__seg }); });
  }, DAY);
  await page.goto(`${URL_}/`);
  await page.evaluate(([l, day, from, nameless]) => {
    const days = {};
    for (let i = 1; i < day; i += 1) days[i] = { step: 0, doneAt: Date.now() - 1000 * (day - i) };
    if (from) days[day] = { step: from, doneAt: null };
    const name = day > 1 && !nameless ? (l === 'mn' ? { ko: '볼로르마', own: 'Болормаа' } : { ko: '사르도르', own: 'Sardor' }) : null;
    localStorage.setItem('synk.miri-week.v1', JSON.stringify({ v: 1, prefs: { language: l, reduceMotion: 'system', ...(day > 1 ? { tutor: 'both' } : {}) }, days, dates: day > 1 ? ['2026-12-14'] : [], alley: [], name, first: day > 1 ? 192 : null, said: [], shown: day > 1 || from ? ['remind', 'hand:listen'] : [] }));
  }, [L, DAY, FROM, has('이름없이')]);
  await page.reload();
  await page.waitForSelector('#sheet [data-go], #sheet [data-alley]');
  await wait(1100);

  // 글이 넘치거나 잘린 자리
  const spill = () => page.evaluate(() => {
    const bad = [], q = (x) => [...document.querySelectorAll(x)];
    for (const n of q('#sheet .in')) {
      const kids = [...n.children].filter((c) => c.offsetHeight), e = kids.at(-1);
      if (e && e.offsetTop + e.offsetHeight > n.clientHeight + 1) bad.push(`판 넘침 ${e.offsetTop + e.offsetHeight - n.clientHeight}`);
      for (let i = 1; i < kids.length; i += 1) {
        const a = kids[i - 1], b = kids[i], gap = b.offsetTop - a.offsetTop - a.offsetHeight;
        if (gap < -1) bad.push(`겹침 ${a.className}/${b.className} ${-gap}`);
        if (b.matches('.go,.week') && gap < 6 && !a.matches('.push')) bad.push(`붙음 ${a.className}/${b.className} ${gap}`);
      }
    }
    for (const n of q('#sheet .go,#sheet .txt,#sheet .four button,#sheet .say,#sheet .body,#over .say,#over .body,.cols span')) {
      if (n.offsetWidth && n.scrollWidth > n.clientWidth + 1) bad.push(`잘림 ${n.className || n.tagName} 「${n.textContent.slice(0, 24)}」 ${n.scrollWidth - n.clientWidth}`);
    }
    // 벽의 글씨와 말풍선, 보낸 친구의 이름이 화면 위아래로 나간 자리(넓은 화면. 길 전체의 간판이 걸리는 홈과 마지막 연출은 본디 일부만 보인다)
    const app = document.querySelector('#app');
    if (app?.classList.contains('desk') && q('.cam .board').length === 1) for (const n of q('.cam .board .lw,.cam .bubble,.cam .from')) { const r = n.getBoundingClientRect(), v = app.getBoundingClientRect(); if (r.width && !n.closest('.cam[style*="hidden"]') && (r.top < v.top - 2 || r.bottom > v.bottom + 2)) bad.push(`화면 밖 ${n.getAttribute('aria-label') ?? n.className} ${Math.round(Math.max(v.top - r.top, r.bottom - v.bottom))}`); }
    return bad;
  });
  let n = 0;
  const pic = async (name) => { n += 1; await shot(`${String(n).padStart(2, '0')}-${name}`); let bad = await spill(); if (bad.length) { await wait(650); const again = await spill(); bad = bad.filter((x) => again.some((y) => y.split(/ -?\d/)[0] === x.split(/ -?\d/)[0])); } if (bad.length) console.log('흠', name, bad.join(' / ')); };
  // 화면이 막 넘어간 때에 누른 것은 다음 바퀴에서 다시 본다
  const click = (q) => page.locator(q).first().click({ force: true, timeout: 2500 }).catch(() => {});
  const lib = (fn, x) => page.evaluate(async ([f, a]) => (await import('/lib/compose.mjs'))[f](a), [fn, x]);
  // 단추를 누른다. --자판이면 같은 일을 숫자와 엔터로 한다
  const go = () => (TYPED ? page.keyboard.press('Enter') : click('#sheet [data-go]'));
  const choose = async (box, w) => {
    if (!TYPED) { await click(`${box}[data-w="${w}"]`); return; }
    const at = await page.locator(box).evaluateAll((all, x) => all.findIndex((b) => b.dataset.w === x), w);
    await page.keyboard.press(String(at + 1));
  };
  const key = async (j) => {
    if (TYPED) { await page.keyboard.press(KEY_AT[j]); return; }
    const up = await lib('unshift', j);
    if (up && !(await page.locator(`#sheet .key[data-k="${j}"]`).count())) { await click('#sheet .key[data-k="⇧"]'); await wait(220); }
    await click(`#sheet .key[data-k="${j}"]`);
  };

  await pic('home');
  const t0 = Date.now();
  await go();
  let last = '', stuck = 0, typed = -1;
  for (let guard = 0; guard < 900; guard += 1) {
    await wait(360);
    const s = await page.evaluate(async ([day, l]) => {
      const q = (x) => document.querySelector(x), all = (x) => [...document.querySelectorAll(x)];
      const st = window.__saved ?? JSON.parse(localStorage.getItem('synk.miri-week.v1')), m = await import('/week-days.mjs');
      const step = st.days?.[day]?.step ?? 0, txt = (q('#sheet .say')?.textContent || q('#over .say')?.textContent || '');
      const find = all('.board.find').map((b) => [b.getAttribute('aria-label'), m.WORDS[b.getAttribute('aria-label')]?.[l][1]]).find(([, x]) => x && txt.toLowerCase().includes(x.toLowerCase()));
      return {
        step, done: Boolean(st.days?.[day]?.doneAt), now: m.stepsOf(day, l)[step] ?? null, board: q('.board[aria-label]')?.getAttribute('aria-label') ?? '',
        find: find?.[0] ?? null, finds: all('.board.find').length, txt: txt.slice(0, 60), keys: all('#sheet .key:not([disabled])').map((b) => b.dataset.k),
        four: all('#sheet .four button').map((b) => b.dataset.w), fourOff: all('#sheet .four button').some((b) => b.disabled), rows: all('.rowb').length,
        cells: all('.cell').length, colsLeft: all('.cols b').filter((b) => !b.textContent).length, duo: all('.duo [data-w]').map((b) => b.dataset.w),
        stops: all('.stops button').map((b) => b.getAttribute('aria-label')), field: Boolean(q('.field')),
        go: q('#sheet [data-go]') ? { d: q('#sheet [data-go]').disabled, t: q('#sheet [data-go]').textContent } : null,
        plan: Boolean(q('.plan')), keep: Boolean(q('[data-keep]')), wall: Boolean(q('.wall')), hint: q('#sheet .hint')?.textContent ?? null,
        joined: Boolean(q('.joined')), pair: Boolean(q('.pair')), week: Boolean(q('#sheet .week')),
      };
    }, [DAY, L]);
    if (s.week) await page.evaluate(() => { window.__seg += 1; }); // 집 앞의 판(돌아온 날 복습)과 그날 걸음을 나눠 센다
    if (s.week && s.done) { await wait(1700); await pic('home-after'); console.log('집까지', ((Date.now() - t0) / 1000).toFixed(0), '초'); return; }
    // Day 1, 7, 21을 닫으면 집 앞에 계정 권유 한 장이 뜬다(계정 잇기 D4, 12-19에 INVITE_ON을 켰다). 손님 길은 「나중에」로 지나간다
    if (s.done && (await page.evaluate(() => Boolean(document.querySelector('[data-later]') && document.querySelector('[data-login]'))))) { await wait(900); await pic('invite'); await click('[data-later]'); await wait(1200); continue; }
    // 한 주를 다 걸은 날(Day 7)의 돌아보기 판: 다음을 누르면 집으로 간다(1급두거리 걷기와 같다)
    if (s.done && !s.week && (await page.locator('#over .page [data-go]').count())) { await wait(900); await pic('look-back'); await click('#over .page [data-go]'); await wait(1200); continue; }
    if (s.step >= UNTIL) return;
    const kind = s.now?.[0], d = s.now?.[1] ?? {};
    const sig = JSON.stringify([s.step, s.txt, s.hint, s.go?.t, s.keys.join(''), s.four.join(''), s.field, s.keep, s.plan]);
    stuck = sig === last ? stuck + 1 : 0;
    if (stuck > 50) { await pic('stuck'); throw new Error(`멈춤 ${kind} ${sig}`); }
    if (sig !== last && !(QUIET && JSON.parse(last || '[null]')[0] === s.step)) {
      await wait(560);
      await pic(`s${s.step}-${kind}-${s.pair ? 'letter' : s.joined ? 'blend' : s.keys.length ? 'keys' : s.four.length ? 'four' : s.field ? 'field' : s.keep ? 'card' : s.plan ? 'plan' : s.wall ? 'end' : 'say'}`);
    }
    last = sig;

    if (kind === 'ladder' && s.keys.length) {
      const chain = [d.from, ...d.to];
      if (WRONG) {
        const a = await lib('split', chain[0]), b = await lib('split', chain[1]), slot = b.findIndex((j, x) => j !== a[x]);
        const bad = d.pieces[0].find((j) => j !== a[slot] && j !== b[slot]);
        await key(bad); await wait(900); await pic(`ladder-wrong-${bad}`); await wait(1700);
      }
      for (let i = 1; i < chain.length; i += 1) {
        const a = await lib('split', chain[i - 1]), b = await lib('split', chain[i]);
        await wait(500); await key(b.find((j, x) => j !== a[x])); await wait(800); await pic(`ladder-${i}`); await wait(700);
      }
      await wait(900);
    } else if (kind === 'swap' && s.keys.length) {
      await wait(300); if (TYPED) await key(s.keys.find((k) => KEY_AT[k])); else await click('#sheet .key:not([disabled])'); await wait(900);
    } else if (kind === 'reply' && s.duo.length) {
      await choose('.duo button', d.words[0]); await wait(1300);
    } else if (s.keys.length && typed === s.step) {
      await wait(300); if (stuck === 12) typed = -1; // 컴퓨터가 바빠 놓친 글쇠가 있으면 처음부터 한 번 더 누른다
    } else if (s.keys.length) {
      typed = s.step;
      let i = 0;
      for (const k of await lib('strokesOf', d.word ?? d.words[0])) { if (TYPED && !KEY_AT[k]) continue; await (TYPED ? key(k) : click(`#sheet .key[data-k="${k}"]`)); await wait(300); i += 1; if (i === 2) await pic(`s${s.step}-typing`); }
      await wait(700); await pic(`s${s.step}-typed`); await wait(700);
    } else if (s.four.length) {
      if (s.fourOff) { await wait(300); continue; }
      const right = kind === 'morning' ? s.board : d.word;
      if (WRONG && kind === 'morning' && guard < 8) { await click(`#sheet .four button:not([data-w="${right}"])`); await wait(500); await pic('morning-wrong'); await wait(1300); continue; }
      await choose('#sheet .four button', right); await wait(kind === 'morning' ? 420 : 1300);
      if (kind === 'morning') { if (!QUIET) await pic('morning-right'); await wait(900); }
    } else if (kind === 'rows' && s.rows && !s.go) {
      for (const [ask, want] of d.asks) for (const w of want) { await click(`.rowb[aria-label="${w}"]`); await wait(420); await pic(`rows-${ask}-${w}`); await wait(w === want.at(-1) ? 1000 : 300); }
      await wait(900); await pic('rows-done'); await wait(1200);
    } else if (s.cells && s.colsLeft) {
      for (let i = 0; i < s.cells; i += 1) { await page.locator('.cell').nth(i).click({ force: true }); await wait(520); if (i < 2) await pic(`turn-${i}`); }
      await wait(400); await pic('turn-all'); await click('#sheet [data-go]'); await wait(500);
    } else if (kind === 'puff' && s.duo.length) {
      for (let i = 0; i < 2; i += 1) { await page.locator('.duo [data-w]').nth(i).click({ force: true }); await wait(230); await pic(`puff-${i}`); await wait(1500); }
      await click('#sheet [data-go]'); await wait(500);
    } else if (s.finds && s.find && !s.go) {
      await click(`.board.find[aria-label="${s.find}"]`); await wait(760);
    } else if (s.stops.length && !s.go) {
      await click(`.stops button[aria-label="${d.right}"]`); await wait(1500);
    } else if (s.field) {
      await page.locator('.field').fill(NAME); await wait(500); await pic('name-typed'); await click('.nameline .go'); await wait(2600); await pic('name-lit');
    } else if (kind === 'link' && s.joined && s.go && !s.go.d) {
      await click('#sheet [data-go]'); await wait(900); await pic('link-moved'); await wait(1200);
    } else if (s.go && !s.go.d) {
      await go(); await wait(220);
    } else await wait(250);
  }
}

// 쪽 안에서 돈다. 집을 지나기 전의 판은 돌아온 날 복습이고(아는 것 여섯과 다시 만나기 둘까지, week.mjs comeback), 마지막 판이 그날 걸음이다
async function askCheck([day, l]) {
  const b = await import('/lib/bank.mjs'), bank = new Set(b.allItems().map((it) => it.itemKey)), asks = window.__asks ?? [];
  const walkSeg = Math.max(0, ...asks.map((a) => a.seg)), per = new Map(), back = new Map(), add = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const a of asks) add(a.seg === walkSeg ? per : back, a.seg === walkSeg ? a.step : a.seg);
  const most = (k) => { try { return b.maxAsks(day, k, { lang: l }); } catch { return 0; } }; // 걸음 밖에서 낸 문항은 상한 0으로 센다
  return {
    n: asks.length, missing: [...new Set(asks.filter((a) => !bank.has(a.key)).map((a) => a.key))],
    over: [...[...per].filter(([k, n]) => n > most(k)).map(([k, n]) => `${k}걸음 ${n}>${most(k)}`), ...[...back.values()].filter((n) => n > 8).map((n) => `돌아온 날 ${n}>8`)],
    per: [...per].sort((x, y) => x[0] - y[0]).map(([k, n]) => `${k}:${n}/${most(k)}`).join(' '), back: [...back.values()].join(' '),
  };
}

화면시험({ 분: 9 }, async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--font-render-hinting=none', '--force-color-profile=srgb', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: W < 768, isMobile: W < 768, reducedMotion: CALM ? 'reduce' : 'no-preference' });
    const page = await ctx.newPage(), errs = [];
    page.setDefaultTimeout(15000);
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => errs.push(`pageerror: ${String(e.stack ?? e.message).split('\n').slice(0, 6).map((x) => x.trim()).join(' ← ')}`));
    page.on('requestfailed', (r) => errs.push(`requestfailed: ${r.url()}`));
    page.on('response', (r) => { if (r.status() >= 400) errs.push(`http ${r.status()}: ${r.url()}`); });
    await walk(page, async (name) => { const f = `${out}-${name}.png`; await page.screenshot({ path: f }); console.log('찍음', f); });
    console.log('가로', JSON.stringify(await page.evaluate(() => ({ 보임: visualViewport.width, 쪽: document.documentElement.scrollWidth }))));
    const asked = await page.evaluate(askCheck, [DAY, L]);
    console.log(`낸 문항 ${asked.n}개 · 걸음별 낸 수/상한 ${asked.per || '없음'}${asked.back ? ` · 돌아온 날 ${asked.back}` : ''}`);
    console.log(asked.missing.length ? `은행에 없는 문항 ${asked.missing.length}개: ${asked.missing.join(', ')}` : '은행에 없는 문항 0개');
    console.log(asked.over.length ? `상한을 넘은 걸음 ${asked.over.join(', ')}` : '상한을 넘은 걸음 없음');
    console.log(errs.length ? `콘솔과 요청 문제 ${errs.length}건\n${errs.join('\n')}` : '콘솔과 요청 문제 0건');
    if (errs.length || asked.missing.length || asked.over.length) process.exitCode = 1;
  } finally { await 닫기(browser); }
});
