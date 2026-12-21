'use strict';
// 미리 서울 Day 8부터: 하루를 처음부터 끝까지 사람처럼 눌러 걸으며 화면을 찍는다.
// 글이 판을 넘치거나 잘리거나 겹친 자리를 「흠」으로 알리고, 콘솔 오류와 실패한 요청, 저장소 밖으로 나간 요청, 끄지 않은 마이크를 끝에 모아 보인다.
//
//   node docs/디자인/몽글앱_1급두거리_20261215/걷기.cjs <나갈 앞이름> [--날 8] [--말 mn|en] [--너비 390] [--높이 844] [--포트 5419]
//        [--부터 <걸음>] [--까지 <걸음>]  그 걸음에서 시작하거나 그 앞에서 멈춘다
//        [--첫화면만]                      걸음마다 첫 화면만 찍는다
//        [--틀리게]                        고를 때마다 한 번은 다른 것을 고르고, 말도 한 번은 차례를 어긋나게 짓는다
//        [--목소리]                        내 목소리 녹음까지 걷는다(가짜 마이크를 쓴다)
//        [--움직임줄임]                    기기가 움직임 줄이기를 켠 것으로 걷는다
//        [--건너뜀]                        한글 주를 걷지 않고 「이미 읽을 줄 알아요」로 들어온 사람으로 걷는다(이름 카드가 없다)
//        [--이름 자르갈/Жаргал]             기기의 이름 카드(한글/제 글자)를 이것으로 둔다
//        [--더하기]                        그날을 닫은 뒤의 더 하기(Day 22부터, 자료의 more)까지 하나씩 걷는다
//        [--끊김]                          그날 자료를 미리 받게 한 뒤 연결을 끊고 걷는다(sw.js, week-days.mjs assetsOf). 빠진 소리와 그림은 문제로 센다
//
// 이 사본은 셋째 거리(Day 15~21)를 걸으려고 넓혔다(2026-12-16): 이름표와 번호판(tags), 확인 문항(quiz), 손님 이름 조각(@), 여러 줄 문자 답, 꼬리 뒷말(after).
// 넷째 거리(Day 22~28)를 걸으려고 한 번 더 넓혔다(2026-12-19): 있는지와 어디 있는지 답하기(have), 붙는 조각 을, 를, 과, 와, 하고, 줄마다 다른 뒷말, 더 하기.
// 다섯째 거리(Day 29~35)를 걸으려고 또 넓혔다(2026-12-19): 주문 기계(kiosk), 친구에게 건네기(share), 먹기(talk의 eat), 만나서 줄어드는 꼬리(ending의 다섯째 칸).
// 여덟째 거리(Day 50~56)와 유실물센터(Day 49)를 걸으려고 또 넓혔다(2026-12-20): 접힌 목록(memo), 수레(cart), 권하기(offer), 김 닦기(wipe), 누르기(press), 길 묻기(way), 친구의 부탁(errand).
// 문장 소리(s/)가 없는 것도 문제로 센다.
// 무엇을 묻는지는 화면이 보내는 「miri:ask」 알림으로 안다. 낸 문항이 모두 문항 은행(lib/bank.mjs)에 있는지, 걸음마다 낸 수가 그 걸음의 상한(maxAsks)을 넘지 않는지도 본다.
// 찍은 그림은 저장소 밖에 둔다(만든 도구의 표식이 들어 있다).
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ROOT = process.env.SYNK_ROOT || path.resolve(__dirname, '..', '..', '..'); // playwright와 화면시험 도구를 찾는 저장소 사본(이 파일이 든 사본, 읽기만 한다)
const SHARED = path.dirname(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' }).trim());
const { chromium } = require(require.resolve('playwright', { paths: [ROOT, SHARED] }));
const { 화면시험, 닫기 } = require(path.join(ROOT, 'tools/lib/화면시험.cjs'));

const argv = process.argv.slice(2), has = (k) => argv.includes(`--${k}`), val = (k, d) => (has(k) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const out = argv[0];
if (!out || out.startsWith('--')) { console.error('쓰는 법: node 걷기.cjs <나갈 앞이름> [--날 8] [--말 mn|en] …(파일 첫머리)'); process.exit(2); }
const DAY = Number(val('날', 8)), L = val('말', 'mn'), W = Number(val('너비', 390)), H = Number(val('높이', 844)), URL_ = `http://localhost:${val('포트', 5419)}`;
const FROM = Number(val('부터', 0)), UNTIL = Number(val('까지', 999)), QUIET = has('첫화면만'), WRONG = has('틀리게'), CALM = has('움직임줄임'), SPEAK = has('목소리'), SKIPPED = has('건너뜀'), MORE = has('더하기');
const NAME = SKIPPED ? null : val('이름', null) ? (([ko, own]) => ({ ko, own: own ?? ko }))(val('이름').split('/')) : L === 'mn' ? { ko: '볼로르마', own: 'Болормаа' } : { ko: '사르도르', own: 'Sardor' };
const MYNAME = NAME?.ko ?? '사라'; // 이름 카드가 없으면 앱이 연습 이름 「사라」를 쓴다
const tailOf = (w) => { const c = w.codePointAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 === 0 ? '예요' : '이에요'; };
const named = (x) => String(x).replace('@이에요', MYNAME + tailOf(MYNAME)).replace('@', MYNAME);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const letters = (s) => [...s].filter((c) => c >= '가' && c <= '힣').join('');
// 앞말에 빈칸 없이 붙는 조각(앱 street-days.mjs의 GLUE와 같다): 「삼천 원이에요」, 「한강 카페예요」
const GLUE = new Set(['이에요', '예요', '은', '는', '이', '가', '도', '을', '를', '과', '와', '하고', '만', '이 아니에요', '가 아니에요', '에', '에서', '부터', '까지', '예요?', '의', '이랑', '랑']);
// 화면이 알린 말과 자료의 말이 같은가. 엔진 이름 칸(120자)을 넘는 긴 말은 빈칸 없이, 더 길면 앞부분과 표(~)로 알린다
const same = (a, b) => Boolean(a && b) && (letters(a) === letters(b) || (b.includes('~') && letters(a).startsWith(letters(b.split('~')[0]))));
// 소리 파일: 문장 소리(s/)와 낱말 소리는 다 구웠으니 없으면 문제로 센다. 낱말 소리는 무슨 낱말인지 풀어 보인다
const voiceOf = (u) => { let p = ''; try { p = decodeURIComponent(new URL(u).pathname); } catch { return null; } return p.startsWith('/assets/voice/s/') ? 'line' : /^\/assets\/voice\/[0-9a-z]+\.mp3$/.test(p) ? 'word' : null; };
const wordOf = (u) => { const id = new URL(u).pathname.split('/').at(-1).replace('.mp3', ''); let out = ''; for (let i = 0; i < id.length;) { const n = id[i] === '1' ? 4 : 3; out += String.fromCodePoint(parseInt(id.slice(i, i + n), 36)); i += n; } return out; };

// 끝 요약과 종료 코드에 넣을 것: 흠이 난 화면, 끝까지(집이나 --까지) 걸었는지, 켜진 채 남은 마이크
const 흠들 = [];
let 다걸음 = false, 남은마이크 = 0;

// 그날 앞까지 마친 사람의 기기로 만든다. 앱이 열린 뒤에 심으면 앱이 제 기록을 저장하며 덮어쓸 수 있어, 첫 쪽의 코드가 돌기 전에 한 번만 심는다
const seed = (page) => page.addInitScript(([l, day, from, skipped, name]) => {
  if (location.protocol === 'about:' || sessionStorage.getItem('walk.seed')) return;
  sessionStorage.setItem('walk.seed', '1');
  const days = {};
  for (let i = skipped ? 8 : 1; i < day; i += 1) days[i] = { step: 0, doneAt: Date.now() - 1000 * (day - i) };
  if (from) days[day] = { step: from, doneAt: null };
  const d = new Date(Date.now() - 4 * 3600000), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  localStorage.setItem('synk.miri-week.v1', JSON.stringify({ v: 1, prefs: { language: l, reduceMotion: 'system', tutor: 'yuzu' }, days, dates: [today], alley: [], name: skipped ? null : name, first: skipped ? null : 192, said: [], shown: ['hand:tiles', 'hand:shelf', 'hand:meet', 'hand:serve', 'hand:price', 'hand:count', 'hand:bones', 'hand:menu', 'hand:spot', 'hand:place', 'hand:open', 'hand:map', 'hand:clock', 'hand:dial', 'hand:span'], from: skipped ? 7 : 0 }));
}, [L, DAY, FROM, SKIPPED, NAME]);
// 그날 자료를 워커가 다 받고 화면 코드를 지금 판으로 옮길 때까지 기다린 뒤 연결을 끊는다
async function cutOff(page) {
  await page.addInitScript(() => { window.__sw = []; navigator.serviceWorker?.addEventListener('message', (e) => window.__sw.push(e.data)); });
  await page.goto(`${URL_}/?sw`);
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30000 });
  await page.reload();
  const need = await page.evaluate(async ([day, l]) => (await import('/week-days.mjs')).assetsUpTo(day, l).length, [DAY, L]); // 앞 쪽이 부탁한 것의 답이 먼저 올 수 있다
  await page.waitForFunction((n) => window.__sw.some((m) => m?.type === 'promoted') && window.__sw.some((m) => m?.type === 'warmed' && m.asked >= n), need, { timeout: 240000 });
  console.log(`미리 받기 ${need}개를 다 받았다. 연결을 끊고 걷는다`);
  await page.context().setOffline(true);
  // 쪽뿐 아니라 워커가 새로 받는 길도 끊겼는지 본다
  const cut = await page.context().serviceWorkers()[0]?.evaluate(() => fetch('week.css?cut').then(() => false, () => true));
  if (cut !== true) throw new Error('워커의 연결이 끊기지 않았다');
}

async function walk(page, shot) {
  await page.addInitScript((day) => {
    window.__ask = null; window.__mics = [];
    window.__keys = []; window.__asks = []; window.__seg = 0; window.__saved = null; window.__more = null; // __more: 지금 하는 더 하기의 자리
    // 문항의 걸음은 그때의 진도다. 앱은 걸음을 마칠 때마다 저장할 진도를 알린다(miri:save) — 저장 자체는 탭 사이 자물쇠를 기다려 늦게 닿으니 알림의 진도를 먼저 읽고, 알림이 아직 없으면 저장소를 읽는다. 집을 지날 때마다 판(seg)을 새로 센다
    document.addEventListener('miri:save', (e) => { window.__saved = e.detail; });
    const stepNow = () => { try { return (window.__saved ?? JSON.parse(localStorage.getItem('synk.miri-week.v1')))?.days?.[day]?.step ?? 0; } catch { return 0; } };
    document.addEventListener('miri:ask', (e) => { window.__ask = { key: e.detail.itemKey, n: (window.__ask?.n ?? 0) + 1 }; window.__keys.push(e.detail.itemKey); window.__asks.push({ key: e.detail.itemKey, step: stepNow(), seg: window.__seg, more: window.__more }); });
    const md = navigator.mediaDevices, get = md?.getUserMedia?.bind(md);
    if (get) md.getUserMedia = async (o) => { const s = await get(o); window.__mics.push(...s.getTracks()); return s; };
  }, DAY);
  await page.goto(`${URL_}/`);
  await page.waitForSelector('#sheet [data-go]');
  await wait(1100);

  const spill = () => page.evaluate(() => {
    const bad = [], q = (x) => [...document.querySelectorAll(x)], app = document.querySelector('#app')?.getBoundingClientRect();
    for (const n of q('#sheet .in')) {
      const kids = [...n.children].filter((c) => c.offsetHeight), e = kids.at(-1);
      if (e && e.offsetTop + e.offsetHeight > n.clientHeight + 1) bad.push(`판 넘침 ${e.offsetTop + e.offsetHeight - n.clientHeight}`);
      for (let i = 1; i < kids.length; i += 1) {
        const a = kids[i - 1], b = kids[i], gap = b.offsetTop - a.offsetTop - a.offsetHeight;
        if (gap < -1) bad.push(`겹침 ${a.className}/${b.className} ${-gap}`);
        if (b.matches('.go,.dual') && gap < 6 && !a.matches('.push')) bad.push(`붙음 ${a.className}/${b.className} ${gap}`);
      }
    }
    for (const n of q('#sheet .go,#sheet .txt,#sheet .four button,#sheet .say,#sheet .body,#sheet small,#sheet .gloss p,#over .say,#over .body,.cols span')) if (n.offsetWidth && n.scrollWidth > n.clientWidth + 1) bad.push(`잘림 ${n.className || n.tagName} 「${n.textContent.slice(0, 24)}」 ${n.scrollWidth - n.clientWidth}`);
    for (const n of q('#sheet .four button')) { const x = n.querySelector('span[lang]'); if (x && (x.offsetHeight > n.clientHeight - 4 || x.offsetWidth > n.clientWidth - 4)) bad.push(`칸 넘침 「${x.textContent.slice(0, 30)}」 ${x.offsetHeight}/${n.clientHeight}`); }
    // 벽의 말이 판 밖으로 나가거나, 물건이 화면 밖으로 나간 자리
    const board = document.querySelector('.board')?.getBoundingClientRect(), box = document.querySelector('.board .lines')?.getBoundingClientRect();
    if (board && box && (box.width > board.width + 1 || box.height > board.height + 1)) bad.push(`벽 넘침 ${Math.round(box.width - board.width)} ${Math.round(box.height - board.height)}`);
    if (app) for (const n of q('.cam>img.ob,.cam>img.mate')) { const r = n.getBoundingClientRect(); if (r.width && (r.left < app.left - 3 || r.right > app.right + 3)) bad.push(`물건 밖 ${n.dataset.ob ?? '몽글'} ${Math.round(Math.max(app.left - r.left, r.right - app.right))}`); }
    // 누르는 이름표와 자리, 벽의 글씨가 화면 위아래로 나간 자리(넓은 화면. 길 전체의 간판이 걸리는 홈과 마지막 연출은 본디 일부만 보인다)
    if (app && document.querySelector('#app').classList.contains('desk')) for (const n of q(`.cam .pcard,.cam .zone:not([disabled])${q('.cam .board').length === 1 ? ',.cam .board .lw' : ''}`)) { const r = n.getBoundingClientRect(); if (r.width && !n.closest('.cam[style*="hidden"]') && (r.top < app.top - 2 || r.bottom > app.bottom + 2)) bad.push(`화면 밖 ${n.getAttribute('aria-label') ?? n.className} ${Math.round(Math.max(app.top - r.top, r.bottom - app.bottom))}`); }
    // 휴대폰에서 오늘 펼 줄과 누를 자리의 가운데가 아래 판에 덮인 자리
    const foot = document.querySelector('#sheet')?.getBoundingClientRect().top;
    if (app && foot && !document.querySelector('#app').classList.contains('desk')) for (const n of q('.fold.shut,.fold.open,.cam>.zone:not([disabled])')) { const r = n.getBoundingClientRect(), low = n.matches('.fold') ? r.bottom : (r.top + r.bottom) / 2; if (r.width && low > foot + 1) bad.push(`판에 덮임 ${n.dataset.zone ?? n.dataset.ob ?? '목록의 줄'} ${Math.round(low - foot)}`); }
    // 휴대폰에서 고를 이름표나 간판이 화면 밖으로 잘린 자리
    if (app && !document.querySelector('#app').classList.contains('desk') && q('.cam>.zone:not([disabled])').length) for (const n of q('.cam>.pcard')) { const r = n.getBoundingClientRect(); if (r.width && (r.left < -1 || r.right > visualViewport.width + 1 || r.top < -1)) bad.push(`이름표 잘림 ${n.querySelector('[aria-label]')?.getAttribute('aria-label') ?? ''} ${Math.round(r.left)},${Math.round(r.top)}`); }
    return bad;
  });
  let count = 0;
  const pic = async (name) => { count += 1; await shot(`${String(count).padStart(2, '0')}-${name}`); let bad = await spill(); if (bad.length) { await wait(650); const again = await spill(); bad = bad.filter((x) => again.some((y) => y.split(/ -?\d/)[0] === x.split(/ -?\d/)[0])); } /* 넘어가는 순간에 잰 것은 다시 재면 없다 */ if (bad.length) { 흠들.push(name); console.log('흠', name, bad.join(' / ')); } };
  const click = (q) => page.locator(q).first().click({ force: true, timeout: 2500 }).catch(() => {});
  const nth = (q, i) => page.locator(q).nth(i).click({ force: true, timeout: 2500 }).catch(() => {});
  const go = () => click('#sheet [data-go]');
  const strokes = (w) => page.evaluate(async (a) => (await import('/lib/compose.mjs')).strokesOf(a), w);
  // 말을 조각으로 짓는다
  const compose = async (text, wrong = false) => {
    const labels = await page.locator('#sheet .tiles .tl').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
    const cut = []; let rest = text;
    const glued = (r) => labels.some((g) => GLUE.has(g) && r.startsWith(g));
    while (rest) { const hit = [...labels].sort((a, b) => b.length - a.length).find((x) => rest === x || rest.startsWith(`${x} `) || (rest.startsWith(x) && glued(rest.slice(x.length)))); if (!hit) throw new Error(`조각으로 지을 수 없다: ${text} / ${labels.join(', ')}`); cut.push(hit); rest = rest.slice(hit.length).trimStart(); }
    const used = new Set(), seq = wrong ? [...cut].reverse() : cut;
    for (const w of seq) { const i = labels.findIndex((x, j) => x === w && !used.has(j)); used.add(i); await nth('#sheet .tiles .tl', i); await wait(240); }
    if (!QUIET) await pic('조각');
    await go();
  };
  const unmake = async () => { for (let i = 0; i < 12 && await page.locator('#sheet .line .tl').count(); i += 1) { await click('#sheet .line .tl'); await wait(90); } };

  await pic('집');
  const t0 = Date.now();
  await go();
  let last = '', stuck = 0, wrongAt = new Set(), oops = new Set(), marks = {}, phase = '', moreEnd = !MORE;
  for (let guard = 0; guard < 2600; guard += 1) {
    await wait(300);
    await page.waitForFunction(() => !document.querySelector('#sheet.late'), null, { timeout: 2000 }).catch(() => {}); // 사진이 늦으면 글도 숨어 기다린다
    const s = await page.evaluate(async ([day, l]) => {
      const q = (x) => document.querySelector(x), all = (x) => [...document.querySelectorAll(x)], label = (b) => b.getAttribute('aria-label') ?? b.textContent.trim();
      const st = window.__saved ?? JSON.parse(localStorage.getItem('synk.miri-week.v1')), m = await import('/week-days.mjs'), sd = await import('/street-days.mjs'), rc = await import('/lib/record.mjs');
      const step = st.days?.[day]?.step ?? 0, k = window.__ask, was = k ? rc.parseKey(k.key) : null, text = was?.text ?? '', meaning = !text ? '' : was.sense ? m.meaningOf(text, l) : sd.meanOf(text, l) ?? m.meaningOf(text, l); // 첫 주의 뜻과 거리의 뜻이 갈리는 말(배, 개)은 문항의 뜻 표시를 따른다
      return {
        step, done: Boolean(st.days?.[day]?.doneAt), now: (window.__more == null ? m.stepsOf(day, l)[step] : m.moreOf(day)[window.__more]) ?? null, at: window.__more,
        menu: all('#sheet .picks.more [data-i]').map((b) => b.classList.contains('lit')), more: Boolean(q('#sheet [data-more]')), ask: k ? { n: k.n, kind: was.kind, text, meaning } : null,
        txt: (q('#sheet .say')?.textContent || '').slice(0, 70), over: (q('#over .say')?.textContent || '').slice(0, 40), wall: label(q('.board') ?? document.createElement('i')),
        home: Boolean(q('#sheet .week')), page: Boolean(q('.page')), field: Boolean(q('.field')),
        keys: all('#sheet .key:not([disabled])').map((b) => b.dataset.k), four: all('#sheet .four button').map((b) => ({ t: label(b), ob: [...b.querySelectorAll('img')].map((i) => i.src.split('/').at(-1).replace('.webp', '')).join(), off: b.disabled })),
        picks: all('#sheet .picks button').map((b) => ({ t: label(b), off: b.disabled })), tiles: all('#sheet .tiles .tl').map(label), line: all('#sheet .line .tl').map(label), say: q('#sheet .say-go') ? !q('#sheet .say-go').disabled : null,
        goods: all('#sheet .goods button').length, foods: all('#sheet .goods button img').map((i) => i.src.split('/').at(-1).replace('ob-', '').replace('.webp', '')), eat: all('.ob.got.live').length,
        kio: q('.kio') ? { cls: q('.kio').className, off: all('.kio button').every((b) => b.disabled), btns: all('.kio button').map(label), pop: Boolean(q('.kio .pop')), act: q('.kio .act') ? { t: label(q('.kio .act')), off: q('.kio .act').disabled } : null } : null, duo: all('#sheet .duo [data-w]').map((b) => ({ t: b.dataset.w, off: b.disabled })), words: all('#sheet .words button').length,
        folded: Boolean(q('.fold.shut')), msgs: all('.thread .msg').length, live: all('.ob.onshelf.live').length, picked: q('.ob.onshelf.picked')?.dataset.ob ?? null, want: all('#sheet .want .pics img').map((i) => i.src.split('/').at(-1).replace('ob-', '').replace('.webp', '')),
        chunks: all('.chunk').length, cards: all('.pcard:not([disabled]):not(.sign_)').map((b) => b.getAttribute('aria-label')), zones: all('.cam>.zone:not([disabled])').map((b) => b.dataset.zone), gift: q('#sheet [data-gift]') ? !q('#sheet [data-gift]').disabled : null, rows: all('button.rowb').map(label), pads: all('#sheet .pad button:not([disabled])').map(label),
        go: q('#sheet [data-go]') ? { off: q('#sheet [data-go]').disabled, t: q('#sheet [data-go]').textContent.trim() } : null, skip: Boolean(q('#sheet [data-skip]')), next: q('#sheet [data-next]') ? getComputedStyle(q('#sheet [data-next]')).visibility === 'visible' : false, play: Boolean(q('#sheet [data-play]')), rec: Boolean(q('#sheet .go.on')), ear: Boolean(q('#sheet [data-ear]')),
      };
    }, [DAY, L]);
    if (s.home) await page.evaluate(() => { window.__seg += 1; }); // 집 앞의 판(돌아온 날 복습)과 그날 걸음을 나눠 센다
    if (MORE && !moreEnd && s.home && !s.done && s.now == null && s.step > 0 && (stuck += 1) < 24) { await wait(400); continue; }
    if (s.home && s.done && !moreEnd) { await wait(1500); await pic('집-더하기단추'); if (!s.more) throw new Error('더 하기 단추가 없다'); await click('#sheet [data-more]'); await wait(1300); continue; }
    if (s.menu.length) { // 더 하기: 마치지 않은 줄을 차례로 한다
      const i = s.menu.indexOf(false); await wait(500); await pic(`더하기-${i < 0 ? '다함' : i}`);
      if (i < 0) { moreEnd = true; await page.evaluate(() => { window.__more = null; }); await click('#sheet [data-home]'); } else { await page.evaluate((x) => { window.__more = x; }, i); await nth('#sheet .picks.more [data-i]', i); }
      await wait(900); continue;
    }
    if (s.home && s.done) { await wait(1500); await pic('집-마친뒤'); console.log('집까지', ((Date.now() - t0) / 1000).toFixed(0), '초'); 다걸음 = true; break; }
    if (s.step >= UNTIL) { 다걸음 = true; break; }
    const kind = s.now?.[0], d = s.now?.[1] ?? {}, ask = s.ask ?? { text: '', kind: '', n: 0 };
    if (phase !== `${s.step}/${s.at}`) { phase = `${s.step}/${s.at}`; marks = {}; }
    const sig = JSON.stringify([`${s.step}/${s.at}`, ask.n, s.txt, s.go?.t, s.four.map((x) => x.t + x.ob).join(), s.picks.map((x) => x.t).join(), s.tiles.join(), s.want.join(), s.goods, s.eat, s.kio && [s.kio.cls, s.kio.btns.join(), s.kio.pop, s.kio.act?.t], s.duo.length, s.words, s.live, s.chunks, s.cards.length, s.rows.length, s.keys.length, s.field, s.page, s.zones.join(), s.gift, s.folded]);
    stuck = sig === last ? stuck + 1 : 0;
    if (stuck > 90) { await pic('멈춤'); throw new Error(`멈춤 ${kind} ${JSON.stringify(s).slice(0, 900)}`); }
    if (sig !== last && !(QUIET && JSON.parse(last || '[null]')[0] === `${s.step}/${s.at}`)) { await wait(620); await pic(s.at == null ? `${s.step}-${kind}` : `더${s.at}-${kind}`); }
    last = sig;
    const first = (key) => { if (marks[key]) return false; marks[key] = true; return true; };
    // 바르게 걷는 판에서 보기 하나만 꺼졌으면 도구가 틀린 답을 눌렀거나 앱이 맞는 답을 틀렸다고 본 것이다
    if (kind === 'chat' && s.four.length && s.msgs < d.msgs.length && !oops.has(`문자${ask.n}`)) { oops.add(`문자${ask.n}`); 흠들.push(`위의 문자가 사라진 채 묻는다 ${s.msgs}/${d.msgs.length}(${ask.text})`); console.log('흠 문자가 사라짐', s.msgs, d.msgs.length); }
    if (!WRONG) for (const list of [s.picks, s.four]) if (list.some((x) => x.off) && list.some((x) => !x.off) && !oops.has(ask.n)) { oops.add(ask.n); 흠들.push(`틀림으로 본 답(${ask.text})`); console.log('흠 바르게 걷는데 틀림으로 봄', JSON.stringify(ask), JSON.stringify(list)); }
    const slip = WRONG && !wrongAt.has(ask.n);
    const L2 = (p) => (p == null ? '' : typeof p === 'string' ? p : p[L === 'mn' ? 0 : 1]);

    if (s.field) { await page.locator('.field').fill(L === 'mn' ? 'Болормаа' : 'Sardor'); await wait(400); await click('.nameline .go'); await wait(2400); continue; }
    // 거리 하나를 다 걸은 날(7의 배수)의 한 주 돌아보기 판: 다음을 누르면 집으로 간다
    if (s.page && s.done && (await page.locator('#over .page [data-go]').count())) { await wait(900); await click('#over .page [data-go]'); await wait(1200); continue; }
    // Day 1, 7, 21을 닫으면 집 앞에 계정 권유 한 장이 뜬다(계정 잇기 D4, 12-19에 INVITE_ON을 켰다). 손님 길은 「나중에」로 지나간다
    if (s.done && (await page.evaluate(() => Boolean(document.querySelector('[data-later]') && document.querySelector('[data-login]'))))) { await wait(900); await pic('invite'); await click('[data-later]'); await wait(1200); continue; }
    // 글자판
    if (s.keys.length && kind === 'write') {
      if (!first('친다')) { if (stuck && stuck % 14 === 0) marks = {}; continue; }
      for (const k of await strokes(d.word)) { if (!(await page.locator(`#sheet .key[data-k="${k}"]`).count())) { await click('#sheet .key[data-k="⇧"]'); await wait(160); } await click(`#sheet .key[data-k="${k}"]`); await wait(240); }
      await wait(600); continue;
    }
    // 주문 기계: 두 칸(어디서) → 네 칸(무엇을 몇 개) → 권하는 창(아니요) → 주문, 결제
    if (kind === 'kiosk' && s.kio) {
      const k = s.kio, at = k.btns;
      if (k.off) continue;
      if (k.pop) { if (!first(`창${ask.n}`)) { if (stuck > 12) marks = {}; continue; } if (slip) { wrongAt.add(ask.n); await click('.kio .pop [data-w="네"]'); await wait(500); await pic('창-틀림'); } await click('.kio .pop [data-w="아니요"]'); await wait(1100); continue; }
      if (k.cls.includes('two')) { if (!first('어디서')) { if (stuck > 12) marks = {}; continue; } const i = at.indexOf(d.here); if (slip) { wrongAt.add(ask.n); await nth('.kio button', (i + 1) % 2); await wait(400); await pic('어디서-틀림'); } await nth('.kio button', i); await wait(400); await pic('어디서'); await wait(700); continue; }
      if (k.cls.includes('four_')) {
        if (!first('고르기')) { if (stuck > 14) marks = {}; continue; }
        if (slip) { wrongAt.add(ask.n); const i = at.findIndex((x) => !d.order.some(([w]) => w === x)); await nth('.kio button', i); await wait(500); await pic('고르기-틀림'); }
        for (const [w, n] of d.order) for (let j = 0; j < n; j += 1) { await nth('.kio button', at.indexOf(w)); await wait(360); }
        await pic('고르기'); await wait(900); continue;
      }
      if (k.act && !k.act.off) { if (!first(`누름${k.act.t}`)) { if (stuck > 14) marks = {}; continue; } await click('.kio .act'); await wait(620); await pic(`누름${k.act.t}`); await wait(900); continue; }
      continue;
    }
    // 먹기: 그릇이 빌 때까지 누른다
    if (s.eat) { if (!first(`먹기${ask.n}`)) { if (stuck > 12) marks = {}; continue; } for (let i = 0; i < 9 && (await page.evaluate(() => Boolean(document.querySelector('.ob.got.live')))); i += 1) { await click('.ob.got.live'); await wait(330); if (i === 1) await pic('먹는중'); } await wait(300); await pic('먹음'); await wait(700); continue; }
    // 친구의 글을 읽고 건네기: 화면이 알린 글의 친구가 바라는 음식을 누른다
    if (kind === 'share' && s.goods) {
      const round = d.rounds.find(([, said]) => same(said, ask.text)), i = round ? s.foods.indexOf(round[2]) : -1;
      if (i < 0 || !first(`건넴${ask.n}`)) { if (stuck > 12) marks = {}; continue; }
      if (slip) { wrongAt.add(ask.n); await nth('#sheet .goods button', (i + 1) % s.foods.length); await wait(450); await nth('#sheet .goods button', (i + 2) % s.foods.length); await wait(450); await pic('건넴-틀림'); }
      await nth('#sheet .goods button', i); await wait(700); await pic('건넴'); await wait(900); continue;
    }
    // 문을 두드린 뒤 건네는 말
    if (s.gift !== null) { if (!s.gift || !first(`건넴${ask.n}`)) { if (stuck > 14) marks = {}; continue; } await click('#sheet [data-gift]'); await wait(700); await pic('문엶'); await wait(500); continue; }
    // 노선도: 들은 역을 누른 뒤(아래 tags와 같다), 듣기 단추가 없으면 어느 쪽으로 갈지 고르는 차례다. 열차가 끝 역에 설 때까지 본다
    if (kind === 'map' && s.cards.length && !s.go && !s.ear) {
      if (!first(`길${s.cards.join()}`)) { if (stuck > 20) marks = {}; continue; }
      await pic('길고르기'); await nth('.pcard:not([disabled])', WRONG ? s.cards.length - 1 : 0); await wait(900); await pic('달림'); await wait(1600); await pic('닿음'); continue;
    }
    // 처음과 끝 긋기: 바르게 걸을 때는 끌고, 틀리게 걸을 때는 한 번 어긋나게 그은 뒤 두 줄을 차례로 누른다
    if (kind === 'span' && s.rows.length && !s.go) {
      const r = d.rounds.find((x) => same(x.say, ask.text));
      if (!r || !first(`긋기${ask.n}`)) { if (stuck > 14) marks = {}; continue; }
      const mid = async (i) => { const b = await page.locator('button.rowb').nth(i).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
      const drag = async (a, z) => { const [x0, y0] = await mid(a), [x1, y1] = await mid(z); await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 6 }); await page.mouse.move(x1, y1, { steps: 6 }); await wait(160); await pic('긋는중'); if (W >= 1200) await page.mouse.move(Math.min(W - 20, x1 + 700), y1, { steps: 4 }); await page.mouse.up(); }; // 넓은 창에서는 판 밖으로 나가 손을 뗀다
      if (slip) { wrongAt.add(ask.n); for (const z of [r.to - 1, r.to - 2]) { await drag(r.from, z); await wait(260); await pic('긋기-틀림'); await wait(900); } await nth('button.rowb', r.from); await wait(400); await pic('첫줄'); await nth('button.rowb', r.to); } else await drag(r.from, r.to);
      await wait(700); await pic('그음'); continue;
    }
    // 열차 안: 정거장마다 그대로 갈지 내릴지, 마지막에는 열리는 문 쪽
    if (kind === 'ride' && s.zones.length) {
      if (!first('문')) { if (stuck > 14) marks = {}; continue; }
      if (slip) { wrongAt.add(ask.n); await click(`.cam>.zone[data-zone="${s.zones.find((x) => x !== d.door.right)}"]`); await wait(500); await pic('문-틀림'); await wait(1300); }
      await click(`.cam>.zone[data-zone="${d.door.right}"]`); await wait(600); await pic('문'); await wait(900); continue;
    }
    if (kind === 'ride' && s.duo.length) {
      const at = d.stops.find((x) => same(x.say ?? x.show, ask.text)), right = at?.off ? d.off : d.stay;
      if (!at || s.duo.some((x) => x.off) || !first(`정거장${ask.n}`)) { if (stuck > 14) marks = {}; continue; }
      if (slip) { wrongAt.add(ask.n); await click(`#sheet .duo [data-w]:not([data-w="${right}"])`); await wait(700); await pic('정거장-틀림'); await wait(700); }
      await click(`#sheet .duo [data-w="${right}"]`); await wait(600); await pic('정거장'); await wait(700); continue;
    }
    // 시장의 손짓: 접힌 줄 펴기, 수레 밀기, 권하는 것에 답하기, 김 닦기, 때맞춰 누르기. 바르게 걸을 때는 끌고, 틀리게 걸을 때는 두 번 다른 자리를 누른 뒤 맞는 자리를 누른다
    const zq = (name) => `.cam>.zone[data-zone="${name}"]`, SIDE = ['왼쪽', '오른쪽'];
    const mid = async (x) => { const b = await page.locator(x).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2, b.width, b.height]; };
    const pull = async (a, z, name) => { await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + z[0]) / 2, (a[1] + z[1]) / 2, { steps: 6 }); await page.mouse.move(z[0], z[1], { steps: 6 }); await wait(140); await pic(name); await page.mouse.up(); };
    const twice = async (names, name, ms) => { wrongAt.add(ask.n); for (let i = 0; i < 2; i += 1) { await click(zq(names[i % names.length])); await wait(800); await pic(`${name}-틀림${i + 1}`); await wait(ms); } };
    if (kind === 'memo' && s.folded) { if (!first('펴기')) { if (stuck > 14) marks = {}; continue; } await click('.fold.shut'); await wait(800); await pic('폄'); continue; }
    if (kind === 'cart' && s.zones.length) {
      const r = d.rounds.find((x) => x.say.some((y) => same(y, ask.text))), k = r ? Number(r.cost[0] > r.cost[1]) : -1;
      if (k < 0 || !first(`수레${ask.n}`)) { if (stuck > 14) marks = {}; continue; }
      if (slip) { await twice([SIDE[1 - k]], '수레', 1500); await click(zq(SIDE[k])); } else { const a = await mid('.ob.mine'), z = await mid(zq(SIDE[k])); await pull(a, [z[0], a[1]], '미는중'); }
      await wait(900); await pic('수레'); continue;
    }
    if (kind === 'offer' && s.duo.length) {
      const r = d.rounds.find((x) => same(x.say, ask.text)), right = d.answers[r?.take ? 0 : 1];
      if (!r || s.duo.some((x) => x.off) || !first(`권함${ask.n}`)) { if (stuck > 14) marks = {}; continue; }
      if (slip) { wrongAt.add(ask.n); await click(`#sheet .duo [data-w]:not([data-w="${right}"])`); await wait(1700); await pic('권함-틀림'); }
      await click(`#sheet .duo [data-w="${right}"]`); await wait(500); await pic('권함'); await wait(700); continue;
    }
    if (kind === 'wipe' && s.zones.length) {
      const r = d.rounds.find((x) => same(x.say, ask.text));
      if (!r || !first(`닦기${ask.n}`)) { if (stuck > 14) marks = {}; continue; }
      if (r === d.rounds[0]) { // 첫 판에 손끝으로 문지르면 둘째 판에는 이름이 이미 보인다
        for (const j of d.cards.keys()) { const [x, y, w, h] = await mid(`.pcard.sign_ >> nth=${j}`); await page.mouse.move(x - w * .5, y); await page.mouse.down(); for (const [dx, dy] of [[.5, -.25], [-.5, .2], [.5, .3]]) await page.mouse.move(x + w * dx, y + h * dy, { steps: 8 }); if (j === 1) await pic('닦는중'); await page.mouse.up(); await wait(220); }
        await pic('닦음');
      }
      if (slip) await twice(d.cards.filter((c) => c !== r.right), '이름', 300);
      await click(zq(r.right)); await wait(800); await pic('이름'); continue;
    }
    if (kind === 'press' && s.zones.length) {
      const r = d.rounds.find((x) => same(x.say, ask.text)) ?? d.learn.find((x) => same(x.say, s.wall));
      if (!r || !first(`누름${ask.n}/${d.rounds.includes(r) ? '' : s.wall}`)) { if (stuck > 14) marks = {}; continue; }
      const hold = async (slow) => { const [x, y] = await mid(zq('호떡')); await page.mouse.move(x, y); await page.mouse.down(); await wait(slow ? 380 : 60); if (slow) { await pic('누르는중'); await wait(340); } await page.mouse.up(); };
      if (slip && d.rounds.includes(r)) { wrongAt.add(ask.n); await hold(!r.slow); await wait(700); await pic('누름-틀림'); await wait(900); }
      await hold(Boolean(r.slow)); await wait(700); await pic('누름'); continue;
    }
    // 길 묻기의 갈림길과 친구의 부탁: 들은 쪽이나 갈 가게를 누른다
    if ((kind === 'way' || kind === 'errand') && s.zones.length) {
      const hit = (kind === 'way' ? d.legs.map((x) => [x.say, x.right]) : d.stops.map((x) => [x.line, x.at])).find(([x]) => same(x, ask.text));
      if (!hit || !first(`갈곳${ask.n}`)) { if (stuck > 14) marks = {}; continue; }
      if (slip) await twice(s.zones.filter((x) => x !== hit[1]), '갈곳', 500);
      await click(zq(hit[1])); await wait(800); await pic('갈곳'); continue;
    }
    // 사진 속 자리: 새말 만나기(모두 누르면 다음이 켜진다), 듣거나 읽은 곳 누르기, 살림 놓기, 창문 열기
    if (s.zones.length) {
      const zone = (name) => `.cam>.zone[data-zone="${name}"]`;
      if (kind === 'spot' && s.go) {
        if (!s.go.off) { await go(); await wait(400); continue; }
        if (!first('만나기')) { if (stuck > 12) marks = {}; continue; }
        for (const [i, w] of d.words.entries()) { await click(zone(w)); await wait(760); if (i === 1) await pic('새말'); }
        continue;
      }
      if (kind === 'spot') {
        const f = d.finds.find((x) => same(x.say, ask.text));
        if (!f || !first(`찾기${ask.n}`)) { if (stuck > 14) marks = {}; continue; }
        // 어두운 사진은 손가락이면 처음 누를 때 불빛만 옮겨 온다
        if (d.dark && W < 768) { const b = page.locator(zone(f.right)).first(); await b.tap({ force: true, timeout: 2500 }).catch(() => {}); await wait(500); await pic('불빛'); await b.tap({ force: true, timeout: 2500 }).catch(() => {}); await wait(900); continue; }
        if (slip) { wrongAt.add(ask.n); const wrong = s.zones.filter((x) => x !== f.right); for (let i = 0; i < 2; i += 1) { await click(zone(wrong[i % wrong.length])); await wait(900); await pic(`찾기-틀림${i + 1}`); } await wait(700); }
        await click(zone(f.right)); await wait(600); await pic('찾음'); await wait(500); continue;
      }
      // 놓는 자리에는 맞고 틀림이 없다. --틀리게로 걸을 때는 뒤의 자리부터 놓아 다른 짝을 본다
      if (!first(`자리${s.zones.length}/${s.txt}`)) { if (stuck > 14) marks = {}; continue; }
      await click(zone(WRONG ? s.zones.at(-1) : s.zones[0])); await wait(700); await pic(kind === 'place' ? '놓음' : '엶'); await wait(700); continue;
    }
    // 네 칸
    if (s.four.length) {
      if (s.four.some((x) => x.off) && s.four.filter((x) => !x.off).length < 2) continue;
      let i = -1;
      if (ask.kind === 'said' || ask.kind === 'word') {
        i = s.four.findIndex((x) => x.t.toLowerCase() === ask.meaning.toLowerCase() && x.t);
        if (i < 0) { const say = await page.evaluate(async (ts) => { const sd = await import('/street-days.mjs'); return ts.map((x) => (/^[\d,]+$/.test(x) ? sd.sayPrice(Number(x.replace(/,/g, ''))) : '')); }, s.four.map((x) => x.t)); i = say.indexOf(ask.text); }
      }
      if (i < 0) {
        const src = kind === 'chat' ? (d.asks ?? []).find((x) => x.id === ask.text) : kind === 'quiz' ? (d.items ?? []).find((x) => x.id === ask.text) : kind === 'talk' ? (d.turns ?? []).find((x) => x.hear && same(x.hear, ask.text)) : d, right = src?.opts?.[src.right];
        if (right !== undefined) i = Array.isArray(right?.[0]) ? s.four.findIndex((x) => x.ob === right.flatMap(([ob, n = 1]) => Array(n).fill(`ob-${ob}`)).join()) : s.four.findIndex((x) => x.t === (right?.ko ?? L2(right)) || (typeof right === 'string' && x.ob.includes(right)));
      }
      if (i < 0) { if (stuck > 8) throw new Error(`답을 찾지 못했다 ${kind} ${JSON.stringify(ask)} ${JSON.stringify(s.four)}`); continue; }
      if (slip) { wrongAt.add(ask.n); await nth('#sheet .four button', (i + 1) % 4); await wait(500); await pic('틀림'); await wait(600); continue; }
      await nth('#sheet .four button', i); await wait(700); continue;
    }
    // 있는지, 어디 있는지 답하기: 맞는 답은 그림이 정한다(내 앞이면 첫 답, 진열장이면 끝에서 둘째, 없으면 마지막). 앞 손님이 가져간 물건도 없는 것이다. 답이 셋이면 줄, 둘이면 나란히 선다
    if (kind === 'have' && (s.picks.length || s.duo.length)) {
      const q = s.duo.length ? '#sheet .duo [data-w]' : '#sheet .picks button', list = s.duo.length ? s.duo : s.picks, round = d.rounds.find(([, said]) => same(said, ask.text));
      if (!round || list.some((x) => x.off) || !first(`답${ask.n}`)) { if (stuck > 12) marks = {}; continue; }
      const ob = round[2], right = round[3] ? round[3] : d.rounds.slice(0, d.rounds.indexOf(round)).some((r) => r[2] === ob) ? d.answers.at(-1) : (d.near ?? []).includes(ob) ? d.answers[0] : d.shelf.includes(ob) ? d.answers.at(-2) : d.answers.at(-1), at = list.findIndex((x) => x.t === right);
      if (slip) { wrongAt.add(ask.n); await nth(q, (at + 1) % list.length); await wait(1500); await pic('답-틀림'); }
      await nth(q, at); await wait(500); await pic('답'); await wait(900); continue;
    }
    // 확인 문항: 화면이 알린 문항(id)의 바른 보기를 고른다
    if (s.picks.length && kind === 'quiz') {
      const it = (d.items ?? []).find((x) => x.id === ask.text), open = s.picks.map((x, i) => ({ ...x, i })).filter((x) => !x.off);
      if (!it || !open.length || !first(`문항${ask.n}`)) { if (stuck > 12) marks = {}; continue; }
      const right = open.find((x) => x.t === it.opts[it.right]);
      if (!right) throw new Error(`문항 ${it.id}의 답 보기가 없다 ${JSON.stringify(s.picks)}`);
      if (slip) { wrongAt.add(ask.n); await nth('#sheet .picks button', open.find((x) => x !== right).i); await wait(900); await pic('문항-틀림'); continue; }
      await nth('#sheet .picks button', right.i); await wait(900); continue;
    }
    // 할 말 고르기. 긴 문항의 열쇠는 120자에서 잘려 끝에 답이 없으니, 이야기의 고르기는 자료의 맞는 답으로 누른다
    if (s.picks.length) {
      const open = s.picks.map((x, i) => ({ ...x, i })).filter((x) => !x.off);
      const own = kind === 'talk' ? (d.turns ?? []).find((x) => x.right && x.pick?.length === s.picks.length && x.pick.every((y) => s.picks.some((z) => same(z.t, y)))) : null;
      const best = open.find((x) => own && same(x.t, own.right)) ?? open.filter((x) => !ask.text || letters(ask.text).endsWith(letters(x.t))).sort((a, b) => b.t.length - a.t.length)[0] ?? open[0];
      if (!best) continue;
      if (slip && open.length > 1) { wrongAt.add(ask.n); await nth('#sheet .picks button', open.find((x) => x !== best).i); await wait(1900); await pic('틀림'); continue; }
      await nth('#sheet .picks button', best.i); await wait(900); continue;
    }
    // 말 짓기
    if (s.tiles.length && s.say !== null) {
      if (s.line.length) { if (stuck > 10) { await unmake(); } else { if (s.say) await go(); } continue; }
      // 자료에서 같은 조각을 쓰는 차례를 찾아 그 말을 짓는다. 같은 조각 묶음이 여럿이면 화면이 알린 말과 같은 차례다.
      // 마음대로 시키는 차례면 자료가 정한 말(walk)이나 본보기(build), 없으면 첫 물건을 시킨다
      // 손님 이름 조각(@)은 화면에서 이름으로 보인다. 문자 답이 여럿이면(Day 20) 지금 화면의 조각 묶음과 같은 답이다
      const bag = (xs) => [...(xs ?? [])].map(named).sort().join(), cand = [...(d.turns ?? []), ...(d.ask?.tiles ? [d.ask] : []), ...(d.stops ?? []).flatMap((x) => x.turns), ...[d.reply ?? []].flat()].filter((x) => x && bag(x.tiles) === bag(s.tiles));
      const turn = cand.find((x) => [x.order, x.build, x.hidden].some((y) => typeof y === 'string' && same(y, ask.text))) ?? cand[0];
      const text = turn?.free ? (turn.walk ?? turn.build ?? `${s.tiles.find((x) => x !== '주세요' && !/^(아이스|따뜻한|한|두|세|네|잔|개|그리고|아니요)$/.test(x))} 주세요`) : turn?.order ?? (turn?.build ? named(turn.build) : null) ?? (kind === 'asks' ? '이거 얼마예요?' : ask.text);
      if (slip && ask.kind === 'line' && text.includes(' ')) { wrongAt.add(ask.n); await compose(text, true); await wait(2300); await pic('틀림'); await unmake(); continue; }
      await compose(text); await wait(1500); continue;
    }
    if (s.goods) {
      const round = (d.rounds ?? []).find(([, said]) => same(said, ask.text));
      if (!round || !first(`내어줌${ask.n}`)) { if (stuck > 12) marks = {}; continue; }
      if (slip) { wrongAt.add(ask.n); const k = d.shelf.findIndex((ob) => !round[2].some(([x]) => x === ob)); await nth('#sheet .goods button', k); await wait(260); await go(); await wait(2600); await pic('틀림'); }
      for (const [ob, n = 1] of round[2]) for (let i = 0; i < n; i += 1) { await nth('#sheet .goods button', d.shelf.indexOf(ob)); await wait(260); }
      if (!QUIET) await pic('내어줌');
      await go(); await wait(900); continue;
    }
    if (s.duo.length) {
      const open = s.duo.filter((x) => !x.off);
      let right = null;
      const base = d.after && ask.text.endsWith(d.after) ? ask.text.slice(0, -d.after.length) : ask.text; // 꼬리 뒤에 늘 붙는 말(after)을 떼고 본다
      const own = kind === 'ending' ? d.items.find(([w, e, , tail, merged]) => (tail || merged) && same((merged ?? w + e) + (tail ?? d.after ?? ''), ask.text)) : null; // 줄마다 다른 뒷말(「칫솔과 치약」), 만나서 줄어든 꼴(「와요」)
      if (own) right = own[1]; else if (kind === 'ending') right = [...s.duo].sort((a, b) => b.t.length - a.t.length).find((x) => base.endsWith(x.t))?.t; else if (s.picked && s.want.length) right = s.picked === s.want[0] ? '네' : '아니요';
      else right = (d.turns ?? d.items ?? []).map((x) => x.right).find((x) => s.duo.some((y) => y.t === x)) ?? s.duo[0].t;
      if (!right || open.length < 2) continue;
      if (slip) { wrongAt.add(ask.n); await click(`#sheet .duo [data-w]:not([data-w="${right}"])`); await wait(500); await pic('틀림'); }
      await click(`#sheet .duo [data-w="${right}"]`); await wait(700); continue;
    }
    if (s.words && s.go?.off) { for (let i = 0; i < s.words; i += 1) { await nth('#sheet .words button', i); await wait(620); if (i === 1) await pic('새말'); } continue; }
    if (s.live) { await nth('.ob.onshelf.live', Math.min(1, s.live - 1)); await wait(700); continue; }
    if (s.pads.length) {
      // 숫자판: 듣기 단추가 없으면 글쇠마다 한 번씩 눌러 듣는 차례, 있으면 들은 숫자를 누르는 차례다
      if ((kind === 'digits' || kind === 'clock') && !s.go && !s.ear) { if (first('숫자읽기')) { for (let i = 0; i < s.pads.length; i += 1) { await nth('#sheet .pad button:not([disabled])', i); await wait(320); if (kind === 'clock' && i === 3) await pic('시각읽기'); } } else if (stuck > 20) marks = {}; continue; }
      if (kind === 'digits' && ask.kind === 'said' && !s.go) { const names = await page.evaluate(async (xs) => { const sd = await import('/street-days.mjs'); return xs.map((x) => sd.sino(Number(x))); }, s.pads), at = names.findIndex((x) => same(x, ask.text)); if (at >= 0) await nth('#sheet .pad button:not([disabled])', at); else await nth('#sheet .pad button:not([disabled])', stuck % s.pads.length); await wait(420); continue; }
      if (s.go?.off) { for (let i = 0; i < s.pads.length; i += 1) { await nth('#sheet .pad button:not([disabled])', i); await wait(300); } continue; }
    }
    if (kind === 'frame' && s.chunks && s.go?.off) {
      // 바꿀 자리가 둘이면 두 줄이다. 모든 조각을 한 번씩 눌러 두 자리를 다 바꿔 본다
      if (s.tiles.length) { for (let i = 0; i < s.tiles.length; i += 1) { await nth('#sheet .tiles .tl', i); await wait(700); if (i === 1) await pic('바꿈'); } } else for (let i = 0; i < s.chunks; i += 1) { await nth('.chunk', i); await wait(480); }
      continue;
    }
    // 이름표, 꼬리표, 번호판: 읽는 차례에는 다음 단추가 있고 모두 누르면 켜진다. 듣는 차례에는 들은 말(rounds의 say)의 칸(right)을 누른다
    if ((kind === 'tags' || kind === 'map') && s.cards.length && !s.go) {
      const r = (d.rounds ?? []).find((x) => same(x.say, ask.text));
      if (!r || !first(`표${ask.n}`)) { if (stuck > 12) marks = {}; continue; }
      if (slip) { wrongAt.add(ask.n); await nth('.pcard:not([disabled])', (r.right + 1) % s.cards.length); await wait(700); await pic('표-틀림'); }
      await nth('.pcard:not([disabled])', r.right); await wait(1300); continue;
    }
    if (s.cards.length) {
      if (s.go) { if (s.go.off) { for (let i = 0; i < s.cards.length; i += 1) { await nth('.pcard', i); await wait(520); } await pic('값읽음'); } else await go(); continue; }
      const say = await page.evaluate(async (xs) => { const sd = await import('/street-days.mjs'); return xs.map((x) => sd.sayPrice(Number(x.replace(/,/g, '')))); }, s.cards), i = say.indexOf(ask.text);
      if (i < 0) { await nth('.pcard:not([disabled])', 0); await wait(500); continue; }
      if (slip) { wrongAt.add(ask.n); await nth('.pcard:not([disabled])', (i + 1) % s.cards.length); await wait(500); continue; }
      await nth('.pcard:not([disabled])', i); await wait(1000); continue;
    }
    if (s.rows.length && (!s.go || s.go.off)) {
      if (s.go?.off) { for (let i = 0; i < s.rows.length; i += 1) { await nth('button.rowb', i); await wait(420); } await pic('줄읽음'); continue; }
      const i = kind === 'reading' ? d.right : s.rows.findIndex((x) => x === ask.text || x.startsWith(`${ask.text} `));
      if (i < 0) continue;
      if (slip) { wrongAt.add(ask.n); await nth('button.rowb', (i + 1) % s.rows.length); await wait(500); await pic('틀림'); continue; }
      await nth('button.rowb', i); await wait(1000); continue;
    }
    if (kind === 'voice' && s.skip) { if (!SPEAK) { await click('#sheet [data-skip]'); await wait(400); continue; } await go(); await wait(800); continue; }
    if (kind === 'voice' && s.go && !s.play) { // 소리 없이 걷다가 안내를 지나쳐 녹음에 들어가도 한 번 녹음하고 지나간다
      if (s.next) { await click('#sheet [data-next]'); await wait(500); continue; }
      if (!s.rec) { await go(); await wait(1200); await pic('녹음'); await go(); await wait(500); } continue;
    }
    if (kind === 'voice' && s.play) { await wait(2600); await pic('이어듣기'); await go(); await wait(500); continue; }
    if (kind === 'call' && s.go) { await go(); await wait(900); continue; }
    if (s.go && !s.go.off) { await go(); await wait(220); }
  }
  // 손님의 이름이 이름 카드(state.name) 밖의 기기 저장에 남았는지, 기록 열쇠에 이름이나 지은 소개 말이 들어갔는지 본다
  const kept = await page.evaluate(([ko, own]) => {
    const hits = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i), v = localStorage.getItem(k) ?? '';
      let rest = v;
      if (k === 'synk.miri-week.v1') { try { const o = JSON.parse(v); delete o.name; rest = JSON.stringify(o); } catch { /* 깨진 저장은 그대로 본다 */ } }
      for (const x of [ko, own].filter(Boolean)) if (rest.includes(x)) hits.push(`${k}에 ${x}`);
    }
    return hits;
  }, [NAME?.ko, NAME?.own]);
  console.log('이름 카드 밖에 남은 이름', kept.length ? kept.join(', ') : '없음');
  if (kept.length) 흠들.push(`이름 카드 밖에 남은 이름(${kept.join(', ')})`);
  const keys = await page.evaluate(async (ko) => { const rc = await import('/lib/record.mjs'); return window.__keys.map((k) => rc.parseKey(k)?.text ?? k).filter((x) => (ko && x.includes(ko)) || /○○/.test(x)); }, NAME?.ko ?? '');
  console.log('기록 열쇠 가운데 이름 자리', keys.length ? [...new Set(keys)].join(' | ') : '없음');
  const realNames = NAME?.ko ? [...new Set(keys.filter((x) => x.includes(NAME.ko)))] : [];
  if (realNames.length) 흠들.push(`기록 열쇠에 든 이름(${realNames.join(' | ')})`); // ○○ 자리는 맞는 꼴이고, 실제 이름이 든 열쇠만 흠이다
  const live = await page.evaluate(() => window.__mics.filter((x) => x.readyState === 'live').length);
  console.log('켜진 채 남은 마이크', live);
  남은마이크 = live;
  // 낸 문항이 모두 문항 은행(lib/bank.mjs)에 있는지, 걸음마다 낸 수가 그 걸음의 상한(maxAsks)을 넘지 않는지 본다
  if (has('끊김')) await page.context().setOffline(false); // 은행은 앱이 쓰지 않는 파일이라 미리 받지 않는다
  const asked = await page.evaluate(askCheck, [DAY, L]);
  console.log(`낸 문항 ${asked.n}개 · 걸음별 낸 수/상한 ${asked.per || '없음'}${asked.back ? ` · 돌아온 날 ${asked.back}` : ''}`);
  console.log(asked.missing.length ? `은행에 없는 문항 ${asked.missing.length}개: ${asked.missing.join(', ')}` : '은행에 없는 문항 0개');
  console.log(asked.over.length ? `상한을 넘은 걸음 ${asked.over.join(', ')}` : '상한을 넘은 걸음 없음');
  if (asked.missing.length) 흠들.push(`은행에 없는 문항 ${asked.missing.length}개`);
  if (asked.over.length) 흠들.push(`상한을 넘은 걸음(${asked.over.join(', ')})`);
}
// 쪽 안에서 돈다. 집을 지나기 전의 판은 돌아온 날 복습이고(아는 것 여섯과 다시 만나기 둘까지, week.mjs comeback), 마지막 판이 그날 걸음이다
async function askCheck([day, l]) {
  const b = await import('/lib/bank.mjs'), bank = new Set(b.allItems().map((it) => it.itemKey)), every = window.__asks ?? [], asks = every.filter((a) => a.more == null), extra = every.filter((a) => a.more != null);
  const walkSeg = Math.max(0, ...asks.map((a) => a.seg)), per = new Map(), back = new Map(), add = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const a of asks) add(a.seg === walkSeg ? per : back, a.seg === walkSeg ? a.step : a.seg);
  const more = new Map(); for (const a of extra) add(more, a.more);
  const mostMore = (i) => { try { return b.maxMore(day, i, { lang: l }); } catch { return 0; } };
  const most = (k) => { try { return b.maxAsks(day, k, { lang: l }); } catch { return 0; } }; // 걸음 밖에서 낸 문항은 상한 0으로 센다
  return {
    n: every.length, missing: [...new Set(every.filter((a) => !bank.has(a.key)).map((a) => a.key))],
    over: [...[...more].filter(([i, n]) => n > mostMore(i)).map(([i, n]) => `더 하기 ${i} ${n}>${mostMore(i)}`), ...[...per].filter(([k, n]) => n > most(k)).map(([k, n]) => `${k}걸음 ${n}>${most(k)}`), ...[...back.values()].filter((n) => n > 8).map((n) => `돌아온 날 ${n}>8`)],
    per: [...[...per].sort((x, y) => x[0] - y[0]).map(([k, n]) => `${k}:${n}/${most(k)}`), ...[...more].map(([i, n]) => `더${i}:${n}/${mostMore(i)}`)].join(' '), back: [...back.values()].join(' '),
  };
}

화면시험({ 분: 12 }, async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--font-render-hinting=none', '--force-color-profile=srgb', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: W < 768, isMobile: W < 768, reducedMotion: CALM ? 'reduce' : 'no-preference', permissions: ['microphone'] });
    const page = await ctx.newPage(), errs = [], away = new Set(), lack = { line: new Set(), word: new Set() };
    page.setDefaultTimeout(15000);
    // --긴오류: 엔진이 거절한 사건을 160자에서 자르지 않고 다 보인다(받은 엔진 파일의 오류 문구만 바꾸고, 동작은 그대로다)
    if (has('긴오류')) await page.route(/\/atlas\/[^/]+\/atlas\.mjs$/, async (route) => { const r = await route.fetch(); const body = (await r.text()).replace('JSON.stringify(t)?.slice(0,160)', 'JSON.stringify(t)'); await route.fulfill({ response: r, body }); });
    // 없는 소리 파일을 불러 생긴 「Failed to load resource」는 그 파일 자리로 가린다
    page.on('console', (m) => { if (m.type() !== 'error' && m.type() !== 'warning') return; const u = m.location()?.url ?? ''; if (/Failed to load resource/.test(m.text()) && voiceOf(u)) { lack[voiceOf(u)].add(u); return; } errs.push(`${m.type()}: ${m.text()}${/Failed to load resource/.test(m.text()) && u ? ` ← ${decodeURIComponent(u)}` : ''}`); });
    page.on('pageerror', (e) => errs.push(`pageerror: ${String(e.stack ?? e.message).split('\n').slice(0, 6).map((x) => x.trim()).join(' ← ')}`));
    page.on('requestfailed', (r) => { if (voiceOf(r.url())) { lack[voiceOf(r.url())].add(r.url()); return; } errs.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ''}`); });
    page.on('request', (r) => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && u.hostname !== 'localhost') away.add(u.hostname); });
    page.on('response', (r) => { if (r.status() < 400) return; if (r.status() === 404 && voiceOf(r.url())) { lack[voiceOf(r.url())].add(r.url()); return; } errs.push(`http ${r.status()}: ${decodeURIComponent(r.url())}`); });
    const shot = async (name) => { await page.screenshot({ path: `${out}-${name}.png` }); console.log('찍음', `${out}-${name}.png`); };
    let fell = null;
    try { await seed(page); if (has('끊김')) await cutOff(page); await walk(page, shot); } catch (e) { fell = e; }
    const 가로 = await page.evaluate(() => ({ 보임: visualViewport.width, 쪽: document.documentElement.scrollWidth }));
    console.log('가로', JSON.stringify(가로));
    console.log('밖으로 나간 요청', away.size ? [...away].join(', ') : '없음');
    console.log(lack.line.size ? `문장 소리(s/) 없음 ${lack.line.size}개: ${[...lack.line].map((u) => u.split('/').slice(-2).join('/')).join(', ')}` : '문장 소리(s/) 없음 0개');
    console.log(lack.word.size ? `낱말 소리 없음 ${lack.word.size}개: ${[...lack.word].map((u) => `${wordOf(u)}(${u.split('/').at(-1)})`).join(', ')}` : '낱말 소리 없음 0개');
    console.log(errs.length ? `콘솔과 요청 문제 ${errs.length}건\n${[...new Set(errs)].join('\n')}` : '콘솔과 요청 문제 0건');
    const 문제 = [흠들.length && `흠 ${흠들.length}곳(${흠들.join(', ')})`, 남은마이크 && `켜진 마이크 ${남은마이크}`, away.size && '밖으로 나간 요청', 가로.쪽 > 가로.보임 && '가로 넘침',
      lack.line.size && '문장 소리 없음', lack.word.size && '낱말 소리 없음', errs.length && '콘솔과 요청 문제', !fell && !다걸음 && '끝까지 못 걸음'].filter(Boolean);
    console.log(문제.length ? `문제: ${문제.join(' / ')}` : '문제 없음');
    if (fell) { console.log(String(fell.stack ?? fell)); process.exitCode = 1; } else if (문제.length) process.exitCode = 1;
  } finally { await 닫기(browser); }
});
