'use strict';
// 솔리오 「피드백 · 문의」의 실제 Chromium 흐름. orb-face-browser-qa.cjs가 합성 다리로 부른다(ORB_QA_ONLY=feedback).
// 장면 renderer/solio-feedback.mjs, 그리기 renderer/solio-feedback-view.mjs, 본체 src/solio-feedback.cjs(여기서는 바깥으로 나가지 않는 합성 다리다).
// 12-06 최종(92b9cb56ef): 기본 테마는 다크(솔리오 순흑)다. 라이트는 설정의 화면 테마나 Ctrl+K 팔레트로 고른다.
// 12-13 메뉴 정리 1단계: 첫 화면은 오늘이고 머리 오른쪽에는 「더 보기」 하나만 선다. 알림함은 더 보기 시트의 「알림」 줄에서 열고, 방은 Ctrl K로 간다. 펼침의 줄 이름은 「피드백과 문의」다.
// 자료는 모두 지어낸 것이다(공개 저장소). 창은 body에 붙으므로 넘침과 잘린 글을 여기서 따로 잰다. 콘솔 오류와 막힌 요청은 부르는 쪽의 끝 집계가 본다.
module.exports = async function checkSolioFeedback({ open, boot, signedIn, until, wait, key, capture, check, calls, goRoom }) {
  const ACCOUNT = '20000000-0000-4000-8000-000000000002', KEY = 'synk.solio.feedback.' + ACCOUNT;
  const SAMPLE = '원클릭 방에서 「지금 백업」을 누르면 글 두 줄이 겹쳐 보입니다.\n창을 좁혔을 때만 그렇습니다.';
  const read = w => w.js(`(()=>{const d=document.querySelector('dialog.sf'),$=s=>d?.querySelector(s),t=s=>($(s)?.textContent||'').replace(/\\s+/g,' ').trim(),a=document.activeElement;
    if(!d||!d.open)return {open:false,focus:a?.dataset?.orbArg||a?.dataset?.orbAct||a?.tagName||null,phase:document.querySelector('#portal-entry .orb-stage')?.dataset.lobby||''};
    const r=d.getBoundingClientRect(),W=innerWidth,H=innerHeight,card=$('.sf-card'),c=card.getBoundingClientRect(),bad=[];
    for(const el of card.querySelectorAll('*')){const st=getComputedStyle(el);if(st.visibility==='hidden'||st.display==='none'||!el.textContent.trim()||el.children.length)continue;const b=el.getBoundingClientRect();if(b.width&&(b.left<c.left-1||b.right>c.right+1))bad.push(el.className||el.tagName);if(el.tagName!=='TEXTAREA'&&st.overflow!=='visible'&&el.scrollWidth>el.clientWidth+1)bad.push('cut:'+el.className);}
    const j=$('.sf-jelly')?.getBoundingClientRect(),on=$('[role=radio][aria-checked=true]')?.getBoundingClientRect(),main=$('[data-sf-main]')?.getBoundingClientRect();
    return {open:true,say:t('.sf-say'),kinds:[...d.querySelectorAll('[role=radio]')].map(b=>(b.getAttribute('aria-checked')==='true'?'*':'')+b.textContent),hint:t('[data-sf-hint]'),value:$('textarea')?.value??null,readOnly:$('textarea')?.readOnly??null,count:t('[data-sf-count]'),
      rows:[...d.querySelectorAll('.sf-rows>div')].map(x=>x.querySelector('dt').textContent+'='+x.querySelector('dd').textContent),not:t('.sf-not'),notice:t('[data-sf-notice]'),alert:!!$('.sf-notice.alert'),fine:t('.sf-fine'),
      buttons:[...d.querySelectorAll('.sf-btns button')].map(b=>(b.matches('.sf-main')?'*':'')+b.textContent+(b.getAttribute('aria-disabled')==='true'?'(멈춤)':'')),
      fill:(()=>{const p=document.createElement('i');p.style.color='var(--sf-btn-bg)';d.append(p);const c=getComputedStyle(p).color;p.remove();return c;})(),filled:(()=>{const p=document.createElement('i');p.style.color='var(--sf-btn-bg)';d.append(p);const c=getComputedStyle(p).color;p.remove();return [...d.querySelectorAll('button')].filter(b=>getComputedStyle(b).backgroundColor===c).length;})(),jelly:j&&on?Math.abs(j.left-on.left)<2&&Math.abs(j.width-on.width)<2:null,
      focus:a?.matches?.('[data-sf-text]')?'text':a?.matches?.('[data-sf-head]')?'head':a?.dataset?.sf||a?.dataset?.sfKind||a?.tagName||null,inside:r.left>=0&&r.top>=0&&r.right<=W+.5&&r.bottom<=H+.5,overflow:card.scrollWidth-card.clientWidth,bad,
      mainSeen:main?main.top>=r.top&&main.bottom<=r.bottom+.5:null,textSeen:(()=>{const t=$('textarea')?.getBoundingClientRect(),k=$('.sf-acts')?.getBoundingClientRect();return t&&k?t.bottom<=k.top+.5:null;})(),sendsSeen:(()=>{const b=$('.sf-sends')?.getBoundingClientRect();return b?b.top>=r.top&&b.bottom<=r.bottom+.5:null;})(),box:{w:Math.round(r.width),h:Math.round(r.height)}};})()`);
  const settle = async (w, ok, tries = 80, ms = 60) => { let s = await read(w); for (let i = 0; i < tries && !ok(s); i++) { await wait(ms); s = await read(w); } return s; };
  const sizeTo = async (w, W, H) => { w.win.setContentSize(W, H); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + H; i++) await wait(50); await wait(300); };
  const fits = s => s.open && s.inside && s.overflow <= 0 && s.bad.length === 0;
  const type = (w, text) => w.js(`(()=>{const t=document.querySelector('dialog.sf textarea');t.value=${JSON.stringify(text)};t.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
  const press = (w, sel) => w.js(`(()=>{const el=document.querySelector('dialog.sf '+${JSON.stringify(sel)});if(!el)return false;el.focus();el.click();return true;})()`);
  const answers = (w, value) => w.js('window.__orbFixture.setFeedback(' + JSON.stringify(value) + ');true');
  const sends = w => w.js('window.__orbFixture.feedbackSends()');
  const kept = async w => JSON.parse(await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`) || 'null');
  const toPage = w => w.js("(()=>{const c=document.querySelector('dialog.sf .sf-card');if(c)c.scrollTop=0;return true;})()");

  const w = await open();
  try {
    await boot(w, {}, { fold: true, restore: signedIn('none') });
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    await w.js(`localStorage.removeItem(${JSON.stringify(KEY)});true`);
    // 끝 모습으로 찍는다(부르는 쪽의 capture는 첫 화면의 움직임만 멈춘다)
    await w.js("(()=>{const st=document.createElement('style');st.textContent='dialog.sf,dialog.sf *{animation:none!important;transition:none!important}';document.head.append(st);return true;})()");
    await wait(600);
    // 입구는 「SOLIO ⌄」 목록의 「피드백과 문의」 줄이다
    const ROW = '#portal-entry [data-foot="feedback"]';
    const fanOpen = () => w.js("document.querySelector('#portal-entry .orb-stage').dataset.fan==='1'");
    const stageOf = () => w.js("(()=>{const st=document.querySelector('#portal-entry .orb-stage'),a=document.activeElement;return {fan:st.dataset.fan==='1',inbox:st.dataset.inbox==='1',dialogs:document.querySelectorAll('dialog[open]').length,orb:a?.classList?.contains('here-orb')||a?.dataset?.orbAct==='open-switch',focus:a?.className||a?.tagName};})()");
    const openFan = async () => {
      if (!(await fanOpen())) await w.js("document.querySelector('#portal-entry .here-name').click();true");
      for (let i = 0; i < 40; i++) { if ((await fanOpen()) && await w.js("!!document.querySelector('" + ROW.replace(/'/g, "\'") + "')")) return true; await wait(60); }
      return false;
    };
    const openIt = async () => { await openFan(); await w.js("(()=>{const b=document.querySelector('" + ROW.replace(/'/g, "\'") + "');b.focus();b.click();return true;})()"); };
    const listed = await openFan();
    const feet = await w.js("[...document.querySelectorAll('#portal-entry [data-foot]')].map(b=>b.dataset.foot+'='+b.textContent.trim())");
    check('feedback 0 the row stands in the SOLIO list between 설정 and 로그아웃', listed && feet.join('|').endsWith('settings=설정|feedback=피드백과 문의|logout=로그아웃'), feet);
    await capture(w, 'feedback-list-1440');
    await sizeTo(w, 390, 844);
    await capture(w, 'feedback-list-390');
    await sizeTo(w, 1440, 900);

    // 1. 창이 서면 글 칸에 초점이 있고, 나가는 것 네 가지가 값 그대로 보인다. 꽉 찬 단추는 하나다
    await openIt();
    let s = await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT));
    check('feedback 1 the card opens with the text focused, the four things that go out, and one filled button',
      fits(s) && s.say.startsWith('솔리오에 하고 싶은 말을 적어 주세요.') && s.kinds.join('|') === '*의견|고장|문의' && s.jelly && s.focus === 'text' && s.rows.join('|') === '글=위에 적은 그대로|종류=의견|앱 버전=0.4.95|계정 번호=' + ACCOUNT
      && s.not === '화면 사진, 기록, 파일, 이 PC의 정보는 보내지 않습니다.' && s.buttons.join('|') === '*보내기|닫기' && s.filled === 1 && s.fill === 'rgb(243, 241, 236)' && s.mainSeen && s.notice === '' && s.fine.includes('hello@synk.im') && !/[—]|한 번에 처리|섭니다/.test(JSON.stringify(s)), s);
    const under = await stageOf();
    check('feedback 1b the list is closed under the window', !under.fan && !under.inbox && under.dialogs === 1, under);
    await capture(w, 'feedback-open-1440');

    // 2. 빈 글: 보내지 않고 알린다
    await press(w, '[data-sf="send"]');
    s = await settle(w, x => x.notice);
    check('feedback 2 an empty text is not sent and says what to do', s.notice === '글을 먼저 적어 주세요.' && s.alert && s.focus === 'text' && (await sends(w)).length === 0, s);

    // 3. 종류: 자판 방향키로도 옮긴다. 나가는 것의 값이 따라 바뀐다
    await w.js("document.querySelector('dialog.sf [role=radio][aria-checked=true]').focus();true");
    await key(w, 'Right');
    await type(w, SAMPLE);
    s = await settle(w, x => x.kinds[1] === '*고장');
    check('feedback 3 the kind moves with the arrow keys and the list of what goes out follows', s.kinds.join('|') === '의견|*고장|문의' && s.rows[1] === '종류=고장' && s.rows[0] === `글=위에 적은 그대로 ${SAMPLE.length}자` && s.hint === '무엇을 눌렀고 어떻게 됐는지 적어 주세요.' && s.notice === '', s);
    s = await settle(w, x => x.jelly, 120);
    check('feedback 3b the jelly pill sits under the chosen kind', s.jelly, s);
    await capture(w, 'feedback-typed-1440');
    for (const [W, H] of [[1180, 820], [960, 680], [640, 453], [390, 844]]) {
      await sizeTo(w, W, H); await toPage(w);
      s = await read(w);
      check('feedback 3c the window fits ' + W, fits(s) && s.filled === 1 && (H < 620 || (s.mainSeen && s.sendsSeen && s.textSeen)), s);
      await capture(w, 'feedback-typed-' + W);
    }
    await w.js("(()=>{const c=document.querySelector('dialog.sf .sf-card');c.scrollTop=c.scrollHeight;return true;})()");
    await capture(w, 'feedback-typed-390-down');
    await sizeTo(w, 1440, 900); await toPage(w);

    // 4. 서버 끊김: 글이 남고 다시 보내기. 창을 닫고 다시 열어도 그 글이 선다
    await answers(w, { answers: [{ ok: false, code: 'NETWORK' }] });
    await press(w, '[data-sf="send"]');
    s = await settle(w, x => x.alert);
    check('feedback 4 a lost connection keeps the text and offers 다시 보내기', fits(s) && s.value === SAMPLE && s.buttons.join('|') === '*다시 보내기|닫기' && s.notice.includes('적은 글은 그대로 있습니다') && s.filled === 1 && s.mainSeen, s);
    const first = (await sends(w))[0];
    check('feedback 4b only the text, kind, request number and the shown account reach the host', Object.keys(first).sort().join() === 'account,kind,requestId,text' && first.account === ACCOUNT && first.kind === 'bug' && first.text === SAMPLE, first);
    await capture(w, 'feedback-failed-1440');
    await sizeTo(w, 390, 844); await toPage(w);
    s = await read(w);
    check('feedback 4c the failure fits 390 and the text box is not covered', fits(s) && s.mainSeen && s.textSeen, s);
    await capture(w, 'feedback-failed-390');
    await sizeTo(w, 1440, 900);
    await w.js("document.querySelector('dialog.sf textarea').focus();true");
    await key(w, 'Escape');
    s = await settle(w, x => !x.open);
    const left = await kept(w);
    check('feedback 5 Esc closes only this window and the unsent text stays on this PC', !s.open && left?.text === SAMPLE && left.kind === 'bug' && left.requestId === first.requestId && s.phase === '' && (await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio-oneclick]');return !!r&&!r.closest('[hidden]')&&r.getClientRects().length>0;})()")), { s, left });
    await openIt();
    s = await settle(w, x => x.open && x.value === SAMPLE);
    check('feedback 5b opening again brings the text back', s.value === SAMPLE && s.kinds[1] === '*고장' && s.notice === '지난번에 보내지 않은 글을 불러왔습니다.' && !s.alert, s);

    // 6. 보내는 동안 한 번만, 받으면 받은 번호. 같은 번호로 다시 보냈다
    await answers(w, { hold: true });
    await press(w, '[data-sf="send"]');
    s = await settle(w, x => x.readOnly === true);
    await press(w, '[data-sf="send"]');
    check('feedback 6 while it goes the button waits, the text is kept and nothing is sent twice', s.buttons.join('|') === '*보내고 있습니다(멈춤)|닫기' && s.readOnly && (await sends(w)).length === 2, s);
    // 보내는 동안 방향키를 눌러도 고른 칸과 초점이 갈라지지 않는다(카본 A1)
    await w.js("document.querySelector('dialog.sf [role=radio][aria-checked=true]').focus();true");
    await key(w, 'Right');
    s = await read(w);
    check('feedback 6e the kind and the focus stay put while it goes', s.focus === 'bug' && s.kinds[1] === '*고장', s);
    await answers(w, {});
    s = await settle(w, x => x.say.startsWith('잘 받았습니다'));
    const second = (await sends(w))[1];
    check('feedback 6b the receipt shows its number and time, promises no reply, and the kept text is gone',
      fits(s) && s.rows[0] === '받은 번호=7C1E90AB' && s.rows[1].startsWith('받은 때=') && s.rows[2] === '종류=고장' && s.buttons.join('|') === '*닫기|하나 더 보내기' && s.filled === 1 && s.focus === 'head' && s.fine.includes('답장을 드리지 못합니다') && second.requestId === first.requestId && (await kept(w)) === null, { s, second });
    await capture(w, 'feedback-sent-1440');
    await sizeTo(w, 390, 844);
    s = await read(w);
    check('feedback 6c the receipt fits 390', fits(s), s);
    await capture(w, 'feedback-sent-390');
    await sizeTo(w, 1440, 900);
    await press(w, '[data-sf="again"]');
    s = await settle(w, x => x.value === '');
    check('feedback 6d 하나 더 보내기 starts empty with the same account', s.value === '' && s.rows[3] === '계정 번호=' + ACCOUNT && s.kinds[0] === '*의견' && s.focus === 'text', s);

    // 7. 긴 글: 2,000자에서 멈추고 창 안에서 스크롤한다. 닫으면 첫 화면으로 초점이 돌아온다
    await type(w, '가나다라 '.repeat(500));
    s = await settle(w, x => x.value?.length === 2000);
    check('feedback 7 the text stops at 2,000 letters', s.value.length === 2000 && s.count === '2,000 / 2,000자' && fits(s), { count: s.count });
    await type(w, '');
    await press(w, '[data-sf="close"]');
    s = await settle(w, x => !x.open);
    let at = await stageOf();
    check('feedback 7b closing hands the focus back to the orb beside the name', !s.open && at.orb, at);

    // 7c. 알림함이 서 있을 때: 목록에서 열면 알림함이 먼저 닫히고, Esc는 이 창만 닫는다. 겹쳐 서지 않는다. 알림함은 「더 보기」 시트의 「알림」 줄에서 연다
    const openInbox = async () => {
      if (!(await w.js("!!document.querySelector('#orb-more:not([hidden])')"))) await w.js("document.querySelector('#portal-entry [data-more-btn]').click();true");
      for (let i = 0; i < 40 && !(await w.js("!!document.querySelector('#orb-more:not([hidden]) .ms-item[data-orb-arg=\"inbox\"]')")); i++) await wait(60);
      await w.js("(()=>{const b=document.querySelector('#orb-more .ms-item[data-orb-arg=\"inbox\"]');if(!b)return false;b.click();return true;})()");
      for (let i = 0; i < 40 && !(await stageOf()).inbox; i++) await wait(60);
    };
    const inboxThere = await w.js("(()=>{const b=document.querySelector('#portal-entry [data-more-btn]');return !!b&&!b.hidden&&b.offsetWidth>0;})()");
    check('feedback 7c 더 보기 단추가 서 있다(알림함은 그 시트에서 연다)', inboxThere, { inboxThere });
    await openInbox();
    at = await stageOf();
    check('feedback 7d 알림함 is up', at.inbox, at);
    await openIt();
    s = await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT));
    at = await stageOf();
    check('feedback 7e opening from the list closes 알림함 and the list first', s.open && s.focus === 'text' && !at.inbox && !at.fan && at.dialogs === 1, { s, at });
    const hit = await w.js("(()=>{const b=document.querySelector('#portal-entry [data-more-btn]').getBoundingClientRect(),e=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return !!e&&!!e.closest('dialog.sf');})()");
    check('feedback 7f the 더 보기 button cannot be pressed under the window', hit, { hit });
    await key(w, 'Tab'); await key(w, 'Tab'); await key(w, 'Tab'); await key(w, 'Tab'); await key(w, 'Tab'); await key(w, 'Tab');
    check('feedback 7g Tab stays inside the window', await w.js("!!document.activeElement.closest('dialog.sf')||document.activeElement===document.body"), await stageOf());
    await w.js("document.querySelector('dialog.sf textarea').focus();true");
    await key(w, 'Escape');
    s = await settle(w, x => !x.open);
    at = await stageOf();
    check('feedback 7h Esc closes only this window, 알림함 does not come back', !s.open && !at.inbox && !at.fan && at.dialogs === 0, at);
    await openInbox();
    at = await stageOf();
    check('feedback 7i 알림함 opens again after that', at.inbox, at);
    await key(w, 'Escape');
    for (let i = 0; i < 40 && (await stageOf()).inbox; i++) await wait(60);
    check('feedback 7j Esc closes 알림함 as before', !(await stageOf()).inbox, await stageOf());

    // 7k. 창 단추: 이 창이 덮는 최소화 · 최대화 · 닫기가 같은 자리에 있고, 누르면 본체로 간다
    await openIt();
    await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT));
    const winOf = () => w.js("(()=>{const o=[...document.querySelectorAll('#portal-entry .portal-window-actions button')].map(b=>b.getBoundingClientRect()),c=[...document.querySelectorAll('dialog.sf .sf-win button')].map(b=>b.getBoundingClientRect()),d=document.querySelector('dialog.sf .sf-card').getBoundingClientRect();return {n:c.length,same:o.length===c.length&&c.every((r,i)=>Math.abs(r.left-o[i].left)<3&&Math.abs(r.top-o[i].top)<6&&Math.abs(r.width-o[i].width)<3),clear:c.every(r=>r.bottom<=d.top+.5),o:o.map(r=>[r.left,r.top,r.width]),c:c.map(r=>[r.left,r.top,r.width]),top:d.top};})()");
    for (const [W, H] of [[1440, 900], [960, 680], [853, 480], [640, 453], [390, 844]]) {
      await sizeTo(w, W, H);
      const win = await winOf();
      check('feedback 7k the window buttons stand where they were and clear of the card ' + W, win.n === 3 && win.same && win.clear, win);
    }
    await sizeTo(w, 1440, 900);
    await w.js("document.querySelector('dialog.sf .sf-win [data-window=minimize]').click();true");
    await wait(200);
    check('feedback 7l 최소화 reaches the desktop bridge and the window stays', (await calls(w)).includes('window:minimize') && (await read(w)).open, (await calls(w)).slice(-3));
    await press(w, '[data-sf="close"]');
    await settle(w, x => !x.open);

    // 7m. 막은 화면 테마와 그 아래 바탕을 따른다(12-06 원색 노랑 막을 걷음). 기본(다크)의 첫 화면 콕핏은 로비 덮개 없이 솔리오 순흑이라 막도 검정이고 「보내기」는 밝은 꽉 찬 단추다.
    //     라이트(스튜디오 화이트)로 바꾸면 콕핏에 라이트 로비가 깔리고 막도 그 바탕을 옅게 덮으며 「보내기」는 어두운 단추가 된다. 검정 방에서 열면 바탕도 검정이다(7n, 결정 2026-11-26)
    const back = () => w.js("(()=>{const d=document.querySelector('dialog.sf');return d&&d.open?getComputedStyle(d,'::backdrop').backgroundColor:'';})()");
    const setTheme = v => w.js(`(()=>{const v=${JSON.stringify('__V__')};if(v)document.documentElement.dataset.theme=v;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:v}}));return true;})()`.replace('__V__', v));
    const lobbyOf = () => w.js("(()=>{const st=document.querySelector('#portal-entry .orb-stage');return (st.dataset.lobby||'')+'/'+(st.dataset.lobbyTheme||'');})()");
    await openIt();
    s = await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT));
    const darkBack = await back(), darkLobby = await lobbyOf();
    check('feedback 7m on the dark cockpit (the default) the ground is the Solio black and 보내기 is the one light filled button', darkLobby === '/dark' && darkBack === 'rgb(0, 0, 0)' && s.fill === 'rgb(243, 241, 236)' && s.filled === 1, { back: darkBack, lobby: darkLobby, fill: s.fill, filled: s.filled });
    const wasTheme = await w.js("document.documentElement.dataset.theme||''");
    // 막의 결(검정 방 위인지)은 창을 열 때 정한다. 닫고 라이트로 바꾼 뒤 다시 연다(설정의 화면 테마나 Ctrl+K로 바꾸는 사람도 창을 닫은 뒤에 바꾼다)
    await press(w, '[data-sf="close"]');
    await settle(w, x => !x.open);
    await setTheme('day');
    await wait(160);
    await openIt();
    s = await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT));
    const lightBack = await back(), lightLobby = await lobbyOf();
    check('feedback 7m2 with the light theme the cockpit gets the light lobby, the ground follows it and 보내기 turns dark', lightLobby === 'oneclick/light' && lightBack === 'rgba(244, 245, 247, 0.88)' && s.fill === 'rgb(17, 17, 19)' && s.filled === 1 && fits(s), { back: lightBack, lobby: lightLobby, fill: s.fill, filled: s.filled });
    await capture(w, 'feedback-light-1440');
    await setTheme(wasTheme);
    await wait(160);
    await press(w, '[data-sf="close"]');
    await settle(w, x => !x.open);
    // 검정 방은 Ctrl K로 여는 구독과 정산이다(사무실 하위 탭 줄은 12-13에 빠졌다)
    const g7n = await goRoom(w, 'subs', 'feedback 7n');
    await wait(900);
    await openIt();
    s = await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT));
    check('feedback 7n in a black room the ground is black', g7n.ok && (await back()) === 'rgb(0, 0, 0)' && fits(s) && s.filled === 1, { back: await back(), g7n });
    await capture(w, 'feedback-dark-1440');
    await sizeTo(w, 390, 844);
    s = await read(w);
    check('feedback 7o and it fits 390', fits(s) && s.mainSeen && s.textSeen, s);
    await capture(w, 'feedback-dark-390');
    await sizeTo(w, 1440, 900);
    await press(w, '[data-sf="close"]');
    await settle(w, x => !x.open);
    {
      // 8. 로그아웃하면 창이 닫히고 적던 글은 그 계정의 자리에 남는다
      await openIt();
      await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT));
      await type(w, '로그아웃 전에 적던 글');
      await w.js("window.__orbFixture.setAuth({configured:true,status:'signed-out',signedIn:false,sessionGeneration:99,accountGeneration:'90000000-0000-4000-8000-000000000009'});true");
      s = await settle(w, x => !x.open);
      check('feedback 8 signing out closes the window and keeps the text for that account', !s.open && (await kept(w))?.text === '로그아웃 전에 적던 글', { s, kept: await kept(w) });
    }
  } finally { w.win.destroy(); }
};
