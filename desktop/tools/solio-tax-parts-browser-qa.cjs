'use strict';
// 장부에 붙은 네 갈래를 사람처럼 눌러 보는 실제 Chromium 흐름(2026-12-25): 직원 급여, 세금계산서와 현금영수증, 종이 영수증, 한 해 세금.
// solio-tax-browser-qa.cjs가 실제 본체와 창을 띄우고 부른다(ORB_QA_ONLY=tax-wage, tax-bill, tax-receipt, tax-year). 사람과 가게, 번호와 금액은 모두 지어낸 것이다(공개 저장소).
// 단추와 칸은 화면에 적힌 글로 찾는다. 글이 바뀌거나 단추가 사라지면 여기서 걸린다.
const fs = require('node:fs'), path = require('node:path');
const { C, ROOT, look, settle } = require('./solio-today-browser-check.cjs').kit;
const F = require('../tests/helpers/solio-tax-files.cjs'), { brief } = require('../src/solio-daily-brief.cjs');

const PANE = `${ROOT} .tl-detail`, q = JSON.stringify, PAYS = /^ops:tax-wage-pay-/;

module.exports = h => {
  const { x, tell, press, shots, idle, rowOf, tab, bookNow, onBook, wait, capture, check, poll, BOOK, SHOP, inbox, ops } = h;
  const when = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 10, 0, 0); };
  const seat = async k => (await h.tax().snapshot()).parts[k];
  const say = async (what, v) => { const r = await h.tax().act({ do: what, ...v }); if (r?.ok !== true) throw Error(`PARTS ${what} ${r?.message}`); return r; };
  const digits = t => Number(String(t || '').replace(/[^\d]/g, ''));

  /* 오늘의 자세히와 장부를 만지는 손 */
  function hands(w) {
    const lab = label => `[...document.querySelectorAll('${PANE} label.d-f')].find(n=>(n.querySelector('.lb')?.firstChild?.textContent||'').trim()===${q(label)})?.querySelector('[data-field]')`;
    return {
      /* 날을 옮기고 오늘 목록에 그 줄이 설 때까지 본다 */
      async on(date, re) { x.at = when(date); tell(); await tab(w, 'oneclick'); return poll(() => look(w), v => v.today && v.rows.some(r => re.test(r.id)), { timeout: 15000 }); },
      text: () => w.js(`(document.querySelector('${PANE}')?.textContent||'').replace(/\\s+/g,' ')`),
      /* 자세히에서 적힌 글로 단추를 누른다. nth는 같은 글의 몇 번째 */
      async tap(label, { nth = 0, pause = 900 } = {}) {
        await settle(w);
        const id = await w.js(`([...document.querySelectorAll('${PANE} [data-c]')].filter(n=>n.getClientRects().length&&!n.disabled&&(n.getAttribute('aria-label')||n.textContent).replace(/\\s+/g,' ').trim()===${q(label)})[${nth}]?.dataset.c)||''`);
        return id ? press(w, C(id), pause) : false;
      },
      /* 칸에 이름으로 적는다. 글을 넣고 칸을 떠난다 */
      async write(label, value, pause = 600) { const ok = await w.js(`(()=>{const e=${lab(label)};if(!e)return false;e.focus({preventScroll:true});e.value=${q(value)};for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));return true;})()`); await wait(pause); await settle(w); return ok; },
      value: label => w.js(`${lab(label)}?.value??null`),
      /* 표의 한 줄에 선 금액 */
      row: name => w.js(`(()=>{const d=[...document.querySelectorAll('${PANE} .d-tab dt')].find(n=>n.textContent.trim().endsWith(${q(name)}));return d?.nextElementSibling?.textContent||'';})()`),
      note: (re, timeout = 6000) => poll(() => look(w), v => re.test(v.toast), { timeout }),
      /* 떠 있는 알림을 좁은 창에서 찍고, 거기에 다른 글(texts)을 넣어도 두 줄 안에 다 보이는지 잰다 → 끝이 잘리는 글들. 알림이 없으면 null */
      async fits(name, texts = []) { w.win.setContentSize(390, 844); await wait(450); await settle(w); await capture(w, name); const cut = await w.js(`(()=>{const e=[...document.querySelectorAll('${ROOT} .tl-toast .tt')].find(n=>n.getClientRects().length);if(!e)return null;const was=e.textContent,out=[was,...${q(texts)}].filter(t=>{e.textContent=t;return e.scrollHeight>e.clientHeight+1;});e.textContent=was;return out;})()`); w.win.setContentSize(1440, 940); await wait(400); await settle(w); return cut; },
      told: (re, timeout = 6000) => poll(() => bookNow(w), v => re.test(v?.toast || ''), { timeout }),
      undo: async () => { const ok = await w.js(`(()=>{const b=[...document.querySelectorAll('${ROOT} .tl-toast button')].filter(n=>n.getClientRects().length)[0];if(!b)return false;b.click();return true;})()`); await wait(900); await settle(w); return ok; },
      async book() { await tab(w, 'setup'); await poll(() => w.js(`!!document.querySelector('${SHOP} [data-sh="room:ledger"]')`), v => v, { timeout: 8000 }); await wait(300); await w.js(`document.querySelector('${SHOP} [data-sh="room:ledger"]').click()`); await wait(900); await settle(w); return bookNow(w); },
      /* 장부의 「적기」에서 하나를 고른다 */
      async tool(name) { const l = await w.js(`[...document.querySelectorAll('${BOOK} button')].filter(n=>n.getClientRects().length).map(n=>n.textContent.trim())`); if (!l.includes(name)) await onBook(w, 'x').hit('적기'); const ok = await onBook(w, 'x').hit(name); return ok && (await bookNow(w)).form; },
      /* 장부의 거래에서 이름으로 하나를 고른다 → 옆에 선 단추들 */
      async deal(name) { await onBook(w, 'x').hit('거래', '.tb-v button'); await w.js(`(()=>{const q=document.querySelector('${BOOK} .tb-q input');q.value=${q(name)};q.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`); await wait(400); await w.js(`document.querySelector('${BOOK} .tr')?.click()`); await wait(450); return { n: (await bookNow(w)).n, told: await onBook(w, 'x').labels('.tb-d .told button, .tb-d .told'), side: (await bookNow(w)).side }; },
    };
  }

  /* 직원 급여: 장부에서 시급과 월급 직원을 적고, 월급날에 일한 시간을 넣어 명세서를 복사하고, 보냈다고 적고, 되돌리고, 급여 판에서 다시 본다 */
  async function wage(w) {
    const { sizes, down2, hit, fill, send, page, labels } = onBook(w, 'wage'), H = hands(w), PAY = /^ops:tax-wage-pay-/, find = (v, name) => v?.rows.find(r => PAY.test(r.id) && r.title.startsWith(name + '님'));
    await idle(w); await H.book(); check('tax wage the form for a worker opens from the ledger', await H.tool('직원 적기'), await bookNow(w));
    await fill({ name: '이가짜', hour: '11,000', days: '토일', mins: '6시간', start: '2026-11-07' }); check('tax wage the form tells about the weekly holiday pay while writing', /주휴수당은 없습니다/.test(await w.js(`document.querySelector('${BOOK} .tb-form .calc')?.textContent||''`)), await w.js(`document.querySelector('${BOOK} .tb-form .calc')?.textContent||''`)); await sizes('hour');
    await send(); const t1 = await H.told(/이가짜님을 적었습니다/); check('tax wage writing an hourly worker says when the first pay is due', !!t1 && /1월 10일/.test(t1.toast), t1?.toast || (await bookNow(w)).fail);
    await H.tool('직원 적기'); await fill({ kind: 'month' }); await fill({ name: '김만든', month: '2,450,000', meal: '200,000', start: '1998-03-02' }); await sizes('month', [[1440, 940], [390, 844]]); await send(); const t2 = await H.told(/김만든님을 적었습니다/); check('tax wage writing a monthly worker lands on the pay page', !!t2 && (await labels('.tb-v [aria-pressed="true"]')).join() === '급여', { t: t2?.toast, fail: (await bookNow(w)).fail, on: await labels('.tb-v button') });
    check('tax wage a worker who joined before 2000 is kept as picked', (await seat('wage')).staff.some(p => p.name === '김만든' && p.start === '1998-03-02'), (await seat('wage')).staff.map(p => [p.name, p.start]));
    // 들어온 날을 글쇠로 친다. 한 자씩 칠 때마다 아래의 칸이 바뀌어도 치던 칸은 그대로다
    await H.tool('직원 적기'); const START = `document.querySelector('${BOOK} .tb-form [data-k="start"]')`, ko = /^ko/.test(await w.js('navigator.language')); w.win.webContents.focus(); await w.js(`(()=>{const e=${START};e.dataset.same='1';e.focus();return true;})()`);
    for (const c of ko ? '19980315' : '03151998') { for (const type of ['keyDown', 'char', 'keyUp']) w.win.webContents.sendInputEvent({ type, keyCode: c }); await wait(120); }
    const typed = await w.js(`(()=>{const e=${START};return [e.value,e.dataset.same||'',document.activeElement===e,!!document.querySelector('${BOOK} .tb-form [data-k="from"]')];})()`); check('tax wage a date typed by keyboard stays as typed', typed.join() === '1998-03-15,1,true,true', { typed, ko });
    w.win.setContentSize(390, 844); await wait(450); await settle(w); const low = await w.js(`(()=>{const p=document.querySelector('${BOOK} .tb-d'),b=[...p.querySelectorAll('.bs button')].at(-1),t=document.querySelector('${BOOK} .tb-toast'),mine=t.hidden;if(mine){t.replaceChildren(Object.assign(document.createElement('span'),{textContent:'김만든님을 적었습니다. 1월 10일 월급날에 보낼 금액을 오늘 목록에 세웁니다.'}),Object.assign(document.createElement('button'),{textContent:'되돌리기'}));t.hidden=false;}p.scrollTop=1e6;const r=[Math.round(b.getBoundingClientRect().bottom),Math.round(t.getBoundingClientRect().top)];if(mine){t.hidden=true;t.replaceChildren();}p.scrollTop=0;return r;})()`); check('tax wage the last button can be pressed while a notice stands', low[0] <= low[1], low); w.win.setContentSize(1440, 940); await wait(400); await settle(w);
    const closed = await hit('취소'); check('tax wage the writing form closes by its own word', closed && !(await bookNow(w)).form, closed);
    const names = await page(); check('tax wage both workers stand on the page', /이가짜/.test(names) && /김만든/.test(names) && /시급 11,000원/.test(names) && /월급 2,450,000원/.test(names), names.slice(0, 300)); await sizes('page');
    // 월급날
    const v1 = await H.on('2027-01-10', PAY), hour = find(v1, '이가짜'), month = find(v1, '김만든'); check('tax wage on payday each worker has one row with the amount', !!hour && !!month && /보냅니다/.test(hour.line) && /보냅니다/.test(month.line), v1?.rows.map(r => [r.id, r.title, r.line]));
    if (!hour || !month) return;
    await press(w, C('row:' + hour.id)); await shots(w, 'wage-pay', { row: hour.id, scroll: 420, light: true }); const was = digits(await H.row('보낼 돈'));
    check('tax wage writing the hours counts the pay again', await H.write('일한 시간', '70시간', 1200) && digits(await H.row('보낼 돈')) > was && /주휴수당/.test(await H.text()), { was, now: await H.row('보낼 돈') }); const grown = digits(await H.row('보낼 돈'));
    check('tax wage what changed only this month opens its cells', await H.tap('이번 달에만 달라진 것 적기') && await H.value('더 드릴 돈') !== null, await H.text()); await H.write('더 드릴 돈', '30,000', 1200); const more = digits(await H.row('보낼 돈')); check('tax wage extra pay goes into the amount', more > grown && more - grown <= 30000, { grown, more }); await shots(w, 'wage-more', { row: hour.id, scroll: 700 });
    const copied = x.copied.length, talk = x.talk; await H.tap('복사하고 카카오톡 열기'); await poll(() => x.talk, n => n > talk, { timeout: 8000 }); const slip = x.copied.at(-1) || ''; check('tax wage the pay slip is copied and the messenger opens', x.copied.length === copied + 1 && x.talk === talk + 1 && /이가짜님/.test(slip) && /급여명세서/.test(slip) && slip.includes((await H.row('보낼 돈')).trim()), slip.slice(0, 400));
    const sent = await H.tap('보냈어요'), n1 = await H.note(/장부에 적었습니다/), v2 = await idle(w); check('tax wage saying it was sent takes the row off and says when the tax is due', sent && !!n1 && !v2.rows.some(r => r.id === hour.id), { n1: n1?.toast, rows: v2.rows.map(r => r.id) });
    const back = await H.undo(), v3 = await poll(() => look(w), v => v.rows.some(r => r.id === hour.id), { timeout: 6000 }); await press(w, C('row:' + hour.id)); check('tax wage undo brings the row back with the hours as written', back && !!v3 && /^70/.test(await H.value('일한 시간') || ''), { back, hours: await H.value('일한 시간') });
    await H.tap('보냈어요'); await H.note(/장부에 적었습니다/); await press(w, C('row:' + month.id)); await shots(w, 'wage-month', { row: month.id, scroll: 420 }); await H.tap('보냈어요'); await H.note(/장부에 적었습니다/); check('tax wage after both are sent no pay row is left', !(await idle(w)).rows.some(r => PAY.test(r.id)), (await idle(w)).rows.map(r => r.id));
    // 장부의 급여 판: 보낸 것, 명세서 파일, 다시 적기
    await H.book(); await hit('급여', '.tb-v button', 700); await sizes('sent'); await down2('sent', [600, 99999]); const opened = x.opened.length; check('tax wage the slip file is made from the page', await hit('명세서', '.tb-p button', 1200) && x.opened.length > opened && fs.existsSync(x.opened.at(-1)), x.opened.slice(opened)); await capture(w, 'tax-wage-file-1440');
    const d = await H.deal('이가짜'); check('tax wage the pay stands in the ledger as a cost and says where it came from', d.n >= 1 && d.told.some(t => /보내지 않은 것으로 고치기/.test(t)), d); await sizes('deal', [[1440, 940], [390, 844]]);
    // 다음 달 10일 앞: 4대보험료
    const v4 = await H.on('2027-02-05', /^ops:tax-wage-ins-/), ins = v4?.rows.find(r => /^ops:tax-wage-ins-/.test(r.id)); check('tax wage the social insurance of the month stands before the tenth', !!ins, v4?.rows.map(r => [r.id, r.title]));
    if (ins) { await press(w, C('row:' + ins.id)); await shots(w, 'wage-ins', { row: ins.id, scroll: 360 }); await H.tap('냈어요'); check('tax wage saying it was paid ends that row', !(await idle(w)).rows.some(r => r.id === ins.id), (await idle(w)).rows.map(r => r.id)); }
    await report(w, H);
  }

  /* 직원 신고: 새로 오신 분의 가입 신고와 보험료 지원 신청을 적고, 정해지면 더 떼신 금액을 다음 급여에 더하고, 3월의 보수총액과 퇴사까지 */
  async function report(w, H) {
    const { sizes, hit, fill, send } = onBook(w, 'report'), ID = k => `ops:tax-wage-${k}`, has = async k => rowOf(await idle(w), ID(k)), see = async (date, k, scroll = 420) => { const v = await H.on(date, new RegExp(`^${ID(k)}$`)), r = v && rowOf(v, ID(k)); /* 앞의 알림이 좁은 화면에서 줄을 가린다 */ await poll(() => look(w), z => !z.toast, { timeout: 15000 }); if (r) { await press(w, C('row:' + r.id)); await shots(w, 'report-' + k, { row: r.id, scroll, light: k === 'join' }); } return r; };
    const base = { kind: 'month', pay: 2300000, days: '월화수목금', mins: '8시간', payday: 10, lag: true, age: '' };
    x.at = when('2027-02-05'); await say('wage.staff', { ...base, name: '박새롬', start: '2027-02-03' }); await say('wage.staff', { ...base, name: '최새봄', pay: 2900000, start: '2027-02-04' });
    // 두 분이면 한 줄에 모이고, 한 분만 신고하셨다고 적을 수 있다
    const two = await see('2027-02-05', 'join'); check('tax report two new workers stand in one row with the first deadline', !!two && /직원 2명 4대보험 가입 신고하기/.test(two.title) && /2월 17일까지/.test(two.line), two || (await look(w)).rows.map(r => [r.id, r.title, r.line]));
    const n0 = x.urls.length; await H.tap('4대보험 누리집 열기'); await poll(() => x.urls.length, n => n > n0, { timeout: 5000 }); check('tax report the social insurance site opens by its own address', x.urls.at(-1) === 'https://www.4insure.or.kr/', x.urls.slice(n0));
    await H.tap('신고했어요', { nth: 1 }); const n1 = await H.note(/최새봄님의 가입을 신고했다고/), one = await has('join'); check('tax report one of two can be marked alone', !!n1 && /^박새롬님 4대보험 가입 신고하기/.test(one?.title || ''), { n1: n1?.toast, one });
    await press(w, C('row:' + ID('join'))); await shots(w, 'report-one', { row: ID('join'), scroll: 480 }); check('tax report the row tells what to write and how much the support saves', /자격취득일/.test(await H.text()) && /월 보수/.test(await H.text()) && digits(await H.row('사장님이 덜 내실 금액')) > 50000 && /박새롬님, 이가짜님/.test(await H.text()), await H.text());
    const both = await H.tap('신고와 지원 신청을 했어요'), n2 = await H.note(/가입 신고와 지원 신청을 적었습니다/); check('tax report marking the report and the request takes the row off', both && !!n2 && !(await has('join')) && !(await has('aid')), n2?.toast); await H.undo(); check('tax report undo brings the row back', !!(await poll(() => look(w), v => v.rows.some(r => r.id === ID('join')), { timeout: 6000 })), (await look(w)).rows.map(r => r.id));
    await press(w, C('row:' + ID('join'))); await H.tap('신고와 지원 신청을 했어요'); await H.note(/가입 신고와 지원 신청을 적었습니다/);
    // 3월: 지난해의 보수총액, 신청한 지원의 답. 급여를 먼저 보내시고 답이 오면 더 떼신 금액이 다음 급여에 붙는다
    const total = await see('2027-03-10', 'total'); check('tax report the yearly total stands before the fifteenth of March', !!total && /3월 15일까지/.test(total.line) && /보수총액/.test(await H.text()), total); await H.tap('신고했어요'); check('tax report marking the yearly total takes it off', !!(await H.note(/2026년 보수총액을 신고했다고/)) && !(await has('total')), (await look(w)).toast);
    for (const p of (await seat('wage')).pays.filter(p => p.month === '2027-02' && p.name === '박새롬')) await say('wage.sent', { id: p.id, date: '2027-03-10' }); tell();
    const ask = await see('2027-03-10', 'answer', 0); check('tax report the answer is asked for everyone who was in the request', !!ask && /직원 2명 보험료 지원, 정해졌나요/.test(ask.title), ask); await H.tap('지원받게 됐어요', { nth: 1 }); const n3 = await H.note(/^더 떼신 [\d,]+원은 박새롬님 3월 급여에 더했습니다/); check('tax report the support counts the pay again and says what goes back', !!n3, (await look(w)).toast);
    const v = await H.on('2027-04-09', PAYS), back = v?.rows.find(r => PAYS.test(r.id) && r.title.startsWith('박새롬님')); if (back) { await press(w, C('row:' + back.id)); await shots(w, 'report-back', { row: back.id, scroll: 420 }); } check('tax report the next pay carries the money back', !!back && digits(await H.row('돌려 드리는 보험료')) > 0, await H.text()); if (back) { const c0 = x.copied.length; await H.tap('복사하고 카카오톡 열기'); await poll(() => x.copied.length, n => n > c0, { timeout: 8000 }); check('tax report the slip tells the money back and the support', /돌려 드리는 보험료/.test(x.copied.at(-1) || '') && /나라에서 지원하는/.test(x.copied.at(-1) || ''), (x.copied.at(-1) || '').slice(0, 700)); }
    // 4월 고지서: 2월 몫의 지원금이 빠졌다고 말하고, 고지서에 없으면 어디서 고치는지 알려 준다
    const INS = /^ops:tax-wage-ins-2027-03$/, due = (await H.on('2027-04-09', INS))?.rows.find(r => INS.test(r.id)); if (due) { await press(w, C('row:' + due.id)); await shots(w, 'report-ins', { row: due.id, scroll: 420 }); } check('tax report the coming bill tells the support taken off and where to turn it off', !!due && /앞달 몫으로 지원받는 [\d,]+원을 뺀 금액입니다\. 고지서에 「두루누리지원금」이 없으면/.test(await H.text()), await H.text());
    // 직원 칸: 지원받는 분에게만 지원 칸이 선다. 끄고 켜면 이번에 낼 고지서도 함께 달라진다
    const edit = async () => { const at = (await seat('wage')).staff.findIndex(p => p.name === '박새롬'); await w.js(`([...document.querySelectorAll('${BOOK} .tb-p button')].filter(b=>b.textContent.trim()==='고치기')[${at}])?.click()`); await wait(700); await settle(w); }, less = async () => (await seat('wage')).insured.find(t => t.month === '2027-03')?.less || 0, l0 = await less();
    await H.book(); await hit('급여', '.tb-v button', 700); await sizes('staff', [[1440, 940], [390, 844]]); await edit(); const f = (await bookNow(w)).form, cell = await w.js(`document.querySelector('${BOOK} .tb-form [data-k="aided"]')?.value??null`); check('tax report the support stands in the worker form with its first month', !!f && cell === '2027-02', { f, cell }); await w.js(`document.querySelector('${BOOK} .tb-form [data-k="aided"]')?.scrollIntoView({block:'center'})`); await sizes('form', [[1440, 940], [390, 844]]);
    await fill({ aided: '' }); await send(); await H.told(/박새롬님/); const l1 = await less(); await edit(); await fill({ aided: '2027-02' }); await send(); await H.told(/박새롬님/); const l2 = await less(); check('tax report turning the support off and on changes the coming bill', l0 > 0 && l1 === 0 && l2 === l0, { l0, l1, l2 }); await edit();
    // 그만두신 날을 적으면 퇴사 신고가 선다
    await fill({ end: '2027-04-08' }); await send(); await H.told(/박새롬님/); const quit = await see('2027-04-09', 'quit'); check('tax report the leaving is reported with the last day and the pay so far', !!quit && /박새롬님 4대보험 퇴사 신고하기/.test(quit.title) && /4월 23일까지/.test(quit.line) && /4월 9일/.test(await H.text()) && digits(await H.row('2027년 보수총액')) > 4000000, { quit, text: await H.text() }); await H.tap('신고했어요'); check('tax report marking the leaving takes it off', !!(await H.note(/박새롬님의 퇴사를 신고했다고/)) && !(await has('quit')), (await look(w)).toast);
    // 지원이 정해지기 전에 급여를 다 받고 그만두신 분: 더해 드릴 다음 급여가 없으니 더 떼신 보험료를 따로 돌려 드리고, 그만큼 비용이 된다
    const { id: lee } = (await seat('wage')).staff.find(p => p.name === '이가짜'); await say('wage.staff', { id: lee, name: '이가짜', kind: 'hour', pay: 11000, days: '토일', mins: '6시간', payday: 10, lag: true, start: '2026-11-07', age: '', end: '2027-03-28' });
    for (let p; (p = (await seat('wage')).pays.find(p => p.name === '이가짜'));) await say('wage.sent', { id: p.id, date: '2027-04-09' }); tell();
    await see('2027-04-09', 'answer', 0); await H.tap('지원받게 됐어요'); const n4 = await H.note(/^더 떼신 [\d,]+원은 이가짜님께 따로 돌려 드리세요/); check('tax report the money of one who left is told to go back by hand', !!n4, (await look(w)).toast);
    // 이름이 아주 길고 금액이 커도 알림의 끝(따로 보내시라는 말)이 잘리지 않는다
    const { reportSay: R } = await import('../renderer/solio-wage-report.mjs'), sayOf = v => v?.say || v, LONG = ['한가온누리별하나', '알렉산드라 니콜라예브나', '한가온누리', '가'.repeat(20)].flatMap(name => [R.aided({ on: true }, { name, back: 1119960 }), R.aided({ on: true }, { name, back: 1119960, month: '2027-12' }), R.aided({ on: true }, { name }), R.aided({ on: false }, { name }), R.repaid({}, { n: 1, name, back: 1119960 }), ...[true, false].flatMap(on => [R.aid({ on }, { n: 1, name }), R.aid({ on }, { n: 12, name })]), ...['quit', 'brief'].map(kind => R.reported({ kind }, { n: 1, name })), ...[{}, { asked: 1 }, { asked: 1, auto: true }, { asked: 12, apart: true }, { n: 12, asked: 10, apart: true }].map(r => R.reported({ kind: 'join' }, { n: 1, name, ...r }))]).map(sayOf);
    const cut = await H.fits('tax-report-toast-390', LONG); check('tax report every notice stands whole in a narrow window', LONG.length > 40 && LONG.every(t => typeof t === 'string' && t) && cut?.length === 0, { n: LONG.length, cut });
    const owed = await see('2027-04-09', 'owed'), sum = digits(await H.row('이가짜님께 돌려 드릴 돈')); check('tax report the money to give back stands in its own row', !!owed && /^이가짜님께 더 뗀 보험료 돌려 드리기/.test(owed.title) && sum > 0 && digits(n4?.toast.match(/더 떼신 ([\d,]+)원/)?.[1]) === sum, { owed, sum, n4: n4?.toast });
    await H.tap('돌려 드렸어요'); check('tax report giving it back ends that row', !!(await H.note(/이가짜님께 보험료 [\d,]+원을 돌려 드렸다고 적었습니다/)) && !(await has('owed')), (await look(w)).toast); await H.book(); const gave = await H.deal('돌려 드린 보험료'); check('tax report the money given back stands in the ledger as a cost', gave.n === 1, gave); await sizes('gave', [[1440, 940], [390, 844]]);
  }

  /* 세금계산서: 장부에서 한 장 적고, 우리 가게를 채우고, 엑셀을 만들어 홈택스를 열고, 끊었다고 적는다. 현금영수증과 못 받은 돈까지 */
  async function bill(w) {
    const { sizes, down2, hit, fill, send, labels } = onBook(w, 'bill'), H = hands(w), LIST = 'ops:tax-bill-list';
    await idle(w); await H.book(); check('tax bill the form opens from the ledger', await H.tool('세금계산서 적기'), await bookNow(w)); await sizes('form');
    await fill({ who: 'new' }); await fill({ no: '994-81-30625', name: '만든 상사', boss: '홍가상', date: '2026-12-17', item: '제품 촬영', g: '1,100,000' }); check('tax bill the supply and the tax are split while writing', /공급가액 1,000,000원, 세액 100,000원/.test(await w.js(`document.querySelector('${BOOK} .tb-form .calc')?.textContent||''`)), await w.js(`document.querySelector('${BOOK} .tb-form .calc')?.textContent||''`)); await sizes('new', [[1440, 940], [390, 844]]);
    await send(); const t1 = await H.told(/목록에 올렸습니다/); check('tax bill it goes on the list for today', !!t1, (await bookNow(w)).fail || (await bookNow(w)).toast);
    const v1 = await H.on('2026-12-19', /^ops:tax-bill-list$/), row = v1 && rowOf(v1, LIST); check('tax bill the row stands on the today list', !!row && /세금계산서 1건 끊기/.test(row.title), v1?.rows.map(r => [r.id, r.title])); if (!row) return;
    await press(w, C('row:' + LIST)); await shots(w, 'bill-blank', { row: LIST, scroll: 360, light: true });
    // 우리 가게의 상호와 대표자가 비어 있으면 그것부터 채운다
    if (/우리 가게/.test(await H.text())) { await H.tap('빈칸 채우기'); check('tax bill the blank about our own shop opens its cells', (await bookNow(w))?.form === true, await bookNow(w)); await fill({ no: '123-45-67891', name: '만든 사진관', boss: '김가상' }); await sizes('me', [[1440, 940], [390, 844]]); await send(); check('tax bill our own shop is written once', !!(await H.told(/우리 가게를 적었습니다/)), (await bookNow(w)).fail); await H.on('2026-12-19', /^ops:tax-bill-list$/); await press(w, C('row:' + LIST)); }
    const urls = x.urls.length, opened = x.opened.length; check('tax bill making the sheet opens the folder and the filing site', await H.tap('엑셀 만들고 홈택스 열기', { pause: 1600 }) && x.opened.length > opened && x.urls.slice(urls).some(u => /hometax/.test(u)), { btns: (await look(w)).detail?.btns, opened: x.opened.slice(opened), urls: x.urls.slice(urls) }); await shots(w, 'bill-made', { row: LIST, scroll: 420 });
    const at = x.opened.at(-1), dir = at && fs.existsSync(at) ? (fs.statSync(at).isDirectory() ? at : path.dirname(at)) : '', xls = dir ? fs.readdirSync(dir).filter(n => /\.xlsx?$/.test(n)).map(n => path.join(dir, n)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] : '';
    const cells = xls ? require('../src/solio-tax-sheet.cjs').readSheets(fs.readFileSync(xls), { name: path.basename(xls) }) : null; check('tax bill the sheet holds the number and the amounts', !!cells && /9948130625|994-81-30625/.test(JSON.stringify(cells)) && /1000000|1,000,000/.test(JSON.stringify(cells)), { xls, cells: JSON.stringify(cells).slice(0, 400) });
    const cut = await H.tap('끊었어요', { nth: 1 }) || await H.tap('끊었어요'), n1 = await H.note(/끊은 것으로 적었습니다/), v2 = await idle(w); check('tax bill saying it was issued ends the row', cut && !!n1 && !/1건 끊기/.test(rowOf(v2, LIST)?.title || ''), { n1: n1?.toast, rows: v2.rows.map(r => [r.id, r.title]) });
    await H.book(); const d = await H.deal('만든 상사'); check('tax bill it stands in the ledger as a sale until the tax file comes', d.n === 1 && d.told.some(t => /아직 안 끊었어요/.test(t)), d); await sizes('deal', [[1440, 940], [390, 844]]);
    if ((await labels('.tb-v button')).includes('세금계산서')) { await hit('세금계산서', '.tb-v button', 700); await sizes('page'); await down2('page', [600, 99999]); }
    // 현금영수증을 찾지 못한 입금
    const v3 = await H.on('2026-12-19', /^ops:tax-/), cash = v3 && rowOf(v3, 'ops:tax-bill-cash'); if (cash) { await press(w, C('row:' + cash.id)); await shots(w, 'bill-cash', { row: cash.id, scroll: 360 }); const n = (await seat('bill')).cash, left = n.now.length + n.old.n; await H.tap('끊었어요'); const m = (await seat('bill')).cash; check('tax bill a cash receipt told as issued leaves the list', m.now.length + m.old.n === left - 1, { left, now: m.now.length + m.old.n }); }
    // 한 달이 지나도 통장에 보이지 않는 돈. 그날까지의 통장 파일을 넣는다
    let left = (await seat('year')).cash.start; const more = []; for (const [day, name, g] of [['2026-12-19', '예금이자', 1], ['2026-12-28', '만든카드', 320000], ['2027-01-06', '온누리빌딩', -990000], ['2027-01-14', '가상카드', 410000], ['2027-01-24', '예금이자', 1]]) { left += g; more.push([`${day} 10:00`, name, g < 0 ? -g : 0, g > 0 ? g : 0, left]); }
    fs.writeFileSync(path.join(inbox, '입출금거래내역_1월.csv'), '\uFEFF' + F.csv(F.bank(more))); x.at = when('2027-01-25'); await say('drop', { paths: [path.join(inbox, '입출금거래내역_1월.csv')] });
    const DUE = /^ops:tax-bill-due-/, v4 = await H.on('2027-01-25', DUE), due = v4?.rows.find(r => DUE.test(r.id) && /만든 상사/.test(r.title)); check('tax bill money that has not come after a month is asked about', !!due && /만든 상사에서 못 받은 1,100,000원/.test(due.title), v4?.rows.map(r => [r.id, r.title]) || (await seat('bill')).owed);
    // 가게 업무에도 받을 돈으로 적어 두셨다. 카드는 본체가 낸 그대로다. 같은 일이면 한 줄만 서고, 다른 때의 일이라 같은 돈인지 모르면 그 줄이 어느 건인지 말한다
    const noted = async (item, date, pay = 1100000) => { const row = { id: 'j1', version: 1, step: 'due', item, date, time: '14:00', amount: pay, paid: 0, source: '직접 접수', can: ['paid'] };
      await w.js(`window.__orbFixture.configure(${q({ ops: { ...ops, cards: brief({ ledger: { today: '2027-01-25', external: [], rows: [row] }, finance: {}, routine: { jobs: [] }, growth: { people: [] } }) } })})`); await tab(w, 'setup'); await wait(900); await tab(w, 'oneclick'); await poll(() => look(w), v => v.today && v.rows.some(r => /^ops:day-money-/.test(r.id)), { timeout: 15000 }); return idle(w); };
    const once = due && await noted('만든 상사 제품 촬영', '2026-12-17'); check('tax bill money also written in the shop work stands on one line', !!once && once.rows.some(r => /^ops:day-money-/.test(r.id)) && !once.rows.some(r => r.id === due.id), once?.rows.map(r => [r.id, r.title]));
    const maybe = due && rowOf(await noted('만든 상사 1월 촬영', '2027-01-20'), due.id); check('tax bill when it may be the same money the line names that work', /^적어 두신 「만든 상사 1월 촬영」 건일 수 있습니다\.$/.test(maybe?.line || ''), maybe);
    if (due) { await press(w, C('row:' + due.id)); check('tax bill the pane says what to press when it is the same money', /같은 돈이면 「그만 알리기」를 눌러 주세요/.test(await H.text()), (await H.text()).slice(0, 400)); await shots(w, 'bill-due', { row: due.id, scroll: 360 }); await H.tap('복사하고 카카오톡 열기'); check('tax bill the message is polite and names the amount', /1,100,000원/.test(x.copied.at(-1) || '') && /이미 보내셨으면/.test(x.copied.at(-1) || ''), x.copied.at(-1)); await H.tap('받았어요'); check('tax bill saying it came ends that row', !(await idle(w)).rows.some(r => r.id === due.id), (await idle(w)).rows.map(r => r.id)); }
  }

  /* 영수증을 그린 사진. 글자는 이 PC의 글자 인식이 실제로 읽는다 */
  async function draw(name, rows, { tilt = 0, dim = false } = {}) {
    const { BrowserWindow } = require('electron'), p = new BrowserWindow({ show: false, width: 760, height: 1040, useContentSize: true, webPreferences: { offscreen: true, sandbox: true } });
    try {
      const html = `<meta charset="utf-8"><body style="margin:0;background:${dim ? '#6b655c' : '#fff'};font:26px/2.1 'Malgun Gothic',sans-serif;color:#1a1a1a"><div style="background:#fbfaf6;width:600px;margin:44px auto;padding:30px 40px;transform:rotate(${tilt}deg)">${rows.map(([a, b]) => `<p style="margin:0;display:flex;justify-content:space-between"><span>${a}</span><span>${b || ''}</span></p>`).join('')}</div>`;
      await p.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)); await wait(500); fs.writeFileSync(path.join(inbox, name), (await p.webContents.capturePage()).toPNG());
    } finally { p.destroy(); }
  }
  const drop = (w, names) => w.js(`(()=>{const tl=document.querySelector('${ROOT} .tl')||document.querySelector('${ROOT}');const dt=new DataTransfer();for(const n of ${q(names)})dt.items.add(new File(['x'],n));tl.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));return true;})()`);

  /* 종이 영수증: 사진 셋을 놓고, 읽은 값을 보고, 고치고, 장부에 적는다. 같은 사진을 또 놓아도 한 번만 센다 */
  async function receipt(w) {
    const { sizes, down2, hit, labels, page } = onBook(w, 'receipt'), H = hands(w), ROW = 'ops:tax-receipt-check', at = async () => seat('receipt');
    await draw('영수증_문구.png', [['만든문구점'], ['사업자번호', '994-27-30619'], ['2026-12-11 14:22'], ['공급가액', '48,000'], ['부가세', '4,800'], ['합계', '52,800'], ['신용승인', '신한카드'], ['승인번호', '30581247']]);
    await draw('영수증_간이.png', [['간이영수증'], ['상호', '만든꽃집'], ['사업자번호', '994-81-30611'], ['2026-12-12'], ['꽃다발', '38,000'], ['합계', '38,000'], ['위 금액을 영수함']], { tilt: 1.2, dim: true });
    fs.writeFileSync(path.join(inbox, '망가진사진.png'), Buffer.from('사진이 아닙니다. 글만 든 파일입니다. 솔리오가 받지 않아야 합니다.'));
    await idle(w); await drop(w, ['영수증_문구.png', '영수증_간이.png', '망가진사진.png']); const v0 = await poll(() => look(w), v => rowOf(v, ROW) && v.sel === ROW, { timeout: 15000 }); check('tax receipt dropping photos opens the row at once', !!v0, (await look(w)).rows.map(r => [r.id, r.title])); await capture(w, 'tax-receipt-reading-1440');
    const got = await poll(at, r => r && r.wait >= 2 && !r.reading, { timeout: 90000, every: 500 }), able = (await at()).able; check('tax receipt both photos are read on this computer and the broken one is refused', !!got && got.last?.bad.length === 1, { wait: (await at()).wait, reading: (await at()).reading, last: (await at()).last, able }); if (!got) return;
    await settle(w); await wait(600); let v = await look(w); if (v.detail?.btns.some(b => b.text === '한 장씩 보기')) { await shots(w, 'receipt-sure', { row: ROW, scroll: 300 }); await H.tap('한 장씩 보기'); }
    await shots(w, 'receipt-card', { row: ROW, scroll: 420, light: true }); const now = (await at()).now; check('tax receipt the photo stands beside what was read', !!now && await w.js(`(()=>{const n=document.querySelector('${PANE} .w-photo img');return !!n&&n.complete&&n.naturalWidth>0&&n.getBoundingClientRect().height>160;})()`) && await H.value('합계') !== null, now);
    const seen = []; for (let i = 0; i < 2; i++) {
      const r = await at(); if (!r.now) break; const name = await H.value('산 곳'), g = await H.value('합계'), date = await H.value('산 날'); seen.push({ name, g, date, pay: await H.value('영수증 종류') });
      // 읽지 못한 칸은 사장님이 채운다
      if (!digits(g)) await H.write('합계', '38,000'); if (!name) await H.write('산 곳', '만든꽃집'); if (!/2026-12-1[12]/.test(date || '')) await H.write('산 날', '2026-12-12');
      if (/12-12/.test(date || '') || digits(g) === 38000) await H.write('산 곳', '만든꽃집'); await H.tap('네, 맞습니다') || await H.tap('이렇게 적기'); await wait(700); await capture(w, `tax-receipt-next-${i}-1440`);
    }
    check('tax receipt the amounts and the dates were read right', seen.some(s => digits(s.g) === 52800 && /2026-12-11/.test(s.date)) && seen.some(s => digits(s.g) === 38000), seen);
    const r1 = await poll(at, r => r && !r.wait, { timeout: 6000 }), y = r1?.years['2026']; check('tax receipt both stand in the ledger after saying yes', !!y && y.n === 2 && y.g === 90800, { y, wait: (await at()).wait });
    // 같은 사진을 또 놓는다
    await tab(w, 'oneclick'); await idle(w); await drop(w, ['영수증_문구.png']); const same = await poll(at, r => r?.last?.same.length === 1, { timeout: 30000 }); check('tax receipt the same photo is taken only once', !!same && (await at()).years['2026'].n === 2, (await at()).last); await wait(500); await capture(w, 'tax-receipt-same-1440'); await H.tap('확인했어요');
    await H.book(); await hit('종이 영수증', '.tb-v button', 700); check('tax receipt the page tells about the plain slip over 30,000 won', /3만 원이 넘는 간이영수증이 1장/.test(await page()), (await page()).slice(0, 400)); await sizes('page'); await down2('page', [500, 99999]);
    const d = await H.deal('만든꽃집'); check('tax receipt a deal from a photo can be opened again', d.n === 1 && d.told.some(t => /고치기|사진/.test(t)), d); await sizes('deal', [[1440, 940], [390, 844]]);
  }

  /* 한 해 세금: 장부의 판, 나갈 돈 적기, 낸 것 적고 지우기, 모자라는 날, 4월의 예정고지 */
  async function year(w) {
    const { sizes, down2, hit, fill, send, page, labels } = onBook(w, 'year'), H = hands(w), at = async () => seat('year');
    x.at = when('2026-12-03'); const id = (await say('payNew', { name: '정가상', work: '보정', pay: 500000 })).snap.pays.find(p => p.name === '정가상').id; await say('paySent', { id, pay: 500000, date: '2026-12-03' }); x.at = when('2026-12-19'); tell();
    await idle(w); await H.book(); await hit('한 해 세금', '.tb-v button', 700); const y0 = await at(); check('tax year the page says what is due next', (await labels('.tb-v [aria-pressed="true"]')).join() === '한 해 세금' && /다음에 낼 세금은|앞으로 한 해/.test(await page()) && y0.dues.length > 4, (await page()).slice(0, 300)); await sizes('page'); await down2('page', [600, 1300, 99999]);
    // 나갈 돈 적기
    check('tax year the form for money to go out opens', await H.tool('나갈 돈 적기'), await bookNow(w)); await fill({ name: '새 의자 잔금', g: '3,000,000', date: '2026-12-29' }); await sizes('add', [[1440, 940], [390, 844]]); await send(); const t1 = await H.told(/나갈 돈에 적었습니다/); check('tax year it is written and stands on the page', !!t1 && /새 의자 잔금/.test(await page()) && (await at()).adds.length === 1, { t: t1?.toast, fail: (await bookNow(w)).fail });
    // 냈다고 적고 지우기
    const n0 = (await at()).dues.filter(v => v.done).length, paid = await hit('냈어요', '.tb-p button', 900) || await hit('신고했어요', '.tb-p button', 900); if (paid) { const n1 = (await at()).dues.filter(v => v.done).length; check('tax year telling one as paid moves it to the paid ones', n1 === n0 + 1, { n0, n1, toast: (await bookNow(w)).toast }); check('tax year that can be taken back', await hit('지우기', '.tb-p button', 900) && (await at()).dues.filter(v => v.done).length === n0, (await bookNow(w)).toast); }
    // 뗀 세금을 반기마다 내기
    const was = (await at()).half, toggled = await hit('반기마다 내요', '.tb-p button', 900); check('tax year paying the withheld tax twice a year changes the dates', toggled && !was && (await at()).half === true && !!(await H.told(/반기마다 내는 날짜로/)), { toggled, half: (await at()).half, toast: (await bookNow(w)).toast }); await capture(w, 'tax-year-half-1440'); await hit('달마다 내요', '.tb-p button', 900);
    // 통장이 모자라는 날. 부가세를 내신 뒤라, 그 금액이 「오늘」의 부가세 줄과 다른 까닭까지 보인다
    await say('year.add', { name: '스튜디오 보증금', g: 90000000, date: '2027-01-28', every: false }); const SHORT = 'ops:tax-year-short', v1 = await H.on('2026-12-19', /^ops:tax-year-short$/), short = v1 && rowOf(v1, SHORT); check('tax year a day without enough money stands on the today list', !!short, { rows: v1?.rows.map(r => [r.id, r.title]), cash: (await at()).cash.ok ? (await at()).cash.short : (await at()).cash });
    if (short) { await press(w, C('row:' + SHORT)); check('tax year the value added tax in that row says why it is not the amount on the today list', (await H.text()).includes('이대로 12월 말까지 버시면 내실 금액입니다'), await H.text()); await shots(w, 'year-short', { row: SHORT, scroll: 360, light: true }); await H.tap('확인했어요'); const v2 = await idle(w); check('tax year telling it was seen folds the row and nothing else says the same', !rowOf(v2, SHORT) && !v2.rows.some(r => /모자라는 돈|챙겨 둘 돈/.test(r.title)), v2.rows.map(r => [r.id, r.title])); }
    await H.book(); await hit('한 해 세금', '.tb-v button', 700); await sizes('lack'); await down2('lack', [600, 1300]);
    // 4월의 예정고지
    const PRE = /^ops:tax-year-pre-/, v3 = await H.on('2027-04-15', PRE), pre = v3?.rows.find(r => PRE.test(r.id)); check('tax year in April the notice of the value added tax stands on the today list', !!pre, v3?.rows.map(r => [r.id, r.title]) || (await at()).dues.filter(v => v.type === 'pre'));
    if (pre) { await press(w, C('row:' + pre.id)); await shots(w, 'year-pre', { row: pre.id, scroll: 360 }); const field = await w.js(`document.querySelector('${PANE} label.d-f .lb')?.firstChild?.textContent.trim()||''`); if (field) await H.write(field, '700,000'); await H.tap('냈어요'); check('tax year saying it was paid ends that row', !(await idle(w)).rows.some(r => r.id === pre.id), (await idle(w)).rows.map(r => r.id)); }
    // 두 번에 나눠 내신 종합소득세. 신고하신 소득세가 1천만 원을 넘으면 나머지는 8월 2일까지다. 통장에서 낸 것이 보이지 않으면 나눠 내셨는지 여쭙고, 그렇다고 하시면 같은 줄이 나머지를 내는 줄로 바뀐다
    const REST = 'ops:tax-year-rest-2026', LEFT = '종합소득세 나머지 8,800,000원 내기'; x.at = when('2027-05-20'); await say('income.filed', { year: '2026', a: 18000000, b: 1800000 });
    const v4 = await H.on('2027-07-26', /^ops:tax-year-rest-/), asks = v4 && rowOf(v4, REST); check('tax year in late July it asks if the income tax was paid in two', asks?.title === '종합소득세를 나눠 내셨나요', v4?.rows.map(r => [r.id, r.title]) || (await at()).dues.filter(v => ['income', 'local'].includes(v.type)));
    if (asks) {
      await press(w, C('row:' + REST)); await shots(w, 'year-split', { row: REST, scroll: 360 }); await H.tap('나눠 냈어요'); const left = rowOf(await idle(w), REST); check('tax year saying it was paid in two leaves the rest to pay in the same row', left?.title === LEFT, left);
      await press(w, C('row:' + REST)); await shots(w, 'year-rest', { row: REST, scroll: 360, light: true }); await H.tap('다 냈어요'); check('tax year paying the rest ends that row', !rowOf(await idle(w), REST), (await at()).dues.filter(v => ['income', 'local'].includes(v.type) && v.key.endsWith('2026'))); check('tax year that too can be taken back', await H.undo() && rowOf(await idle(w), REST)?.title === LEFT, (await idle(w)).rows.map(r => [r.id, r.title]));
    }
    // 면세사업자의 1월. 장부는 자료에 적힌 사업자번호로 면세사업자를 아니, 넣은 파일을 모두 빼고 그런 가게의 것을 넣는다. 자료가 12월 19일까지라, 옮겨 적으실 숫자보다 빠진 것을 먼저 말한다. 카드 자료가 홈택스에 올라오기 전에는 그날까지 줄을 내려 두시는 단추가 먼저다
    x.at = when('2026-12-19'); const all = await h.tax().ledger({}), put = new Set(); for (const y of all.years) for (const r of (await h.tax().ledger({ year: y })).rows) for (const v of r.raws || []) if (v.fid) put.add(v.fid); for (const id of put) await say('dropFile', { id }); const SITE = /^ops:tax-year-shop-/, FREE = { free: true, me: '333-93-12345' };
    await say('drop', { paths: [['면세 계산서.xls', F.xls([F.invoices('io', [['2026-03-02', '20260302-10000000-00000001', '994-81-30625', '만든학교', 1200000, 0, '강의'], ['2026-08-03', '20260803-10000000-00000002', '994-81-30625', '만든학교', 800000, 0, '강의']], FREE)])], ['면세 현금영수증.xls', F.xls([F.cashes([['2026-05-05 11:00', 330000, 'c1'], ['2026-12-11 15:00', 220000, 'c2']])])], ['면세 카드매출.csv', '\uFEFF' + F.csv(F.cardMonths([['2026-10', 9, 1800000], ['2026-11', 11, 2200000]]))]].map(([n, data]) => { const f = path.join(inbox, n); fs.writeFileSync(f, data); fs.utimesSync(f, x.at, x.at); return f; }) });
    for (const [day, name, line, first] of [['2027-01-06', 'year-shop-wait', /카드 자료는 .+쯤 올라옵니다/, /다시 보기$/], ['2027-01-20', 'year-shop', /빠진 자료부터 넣어 주세요/, /^파일 넣기$/]]) {
      const v = await H.on(day, SITE), row = v?.rows.find(r => SITE.test(r.id)); if (row) await press(w, C('row:' + row.id)); const go = row && (await look(w)).detail?.btns.find(b => b.go)?.text, text = await H.text();
      check(`tax year on ${day} a tax free shop is told what is missing before the numbers to copy`, !!row && line.test(row.line) && first.test(go) && /빠져 있습니다/.test(text) && /지금 장부에 있는 2026년 매출입니다/.test(text), { row, go, text: text.slice(0, 500), rows: v?.rows.map(r => [r.id, r.title]) }); if (row) await shots(w, name, { row: row.id, scroll: 420 });
    }
  }

  return { wage, bill, receipt, year };
};
