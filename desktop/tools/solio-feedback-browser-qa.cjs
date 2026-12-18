'use strict';
// 솔리오 「피드백 · 문의」의 실제 Chromium 흐름. orb-face-browser-qa.cjs가 합성 다리로 부른다(ORB_QA_ONLY=feedback).
// 장면 renderer/solio-feedback.mjs, 그리기 renderer/solio-feedback-view.mjs, 본체 src/solio-feedback.cjs(여기서는 바깥으로 나가지 않는 합성 다리다).
// 12-06 최종(92b9cb56ef): 기본 테마는 다크(솔리오 순흑)다. 라이트는 설정의 화면 테마나 Ctrl+K 팔레트로 고른다.
// 12-13 메뉴 정리 1단계: 첫 화면은 오늘이고 머리 오른쪽에는 「더 보기」 하나만 선다. 알림함은 더 보기 시트의 「알림」 줄에서 열고, 방은 Ctrl K로 간다. 펼침의 줄 이름은 「피드백과 문의」다.
// 자료는 모두 지어낸 것이다(공개 저장소). 창은 body에 붙으므로 넘침과 잘린 글을 여기서 따로 잰다. 콘솔 오류와 막힌 요청은 부르는 쪽의 끝 집계가 본다.
module.exports = async function checkSolioFeedback({ open, boot, signedIn, until, wait, key, capture, check, calls, goRoom, pressReachable }) {
  const ACCOUNT = '20000000-0000-4000-8000-000000000002', KEY = 'synk.solio.feedback.' + ACCOUNT;
  const SAMPLE = '원클릭 방에서 「지금 백업」을 누르면 글 두 줄이 겹쳐 보입니다.\n창을 좁혔을 때만 그렇습니다.';
  const read = w => w.js(`(()=>{const d=document.querySelector('dialog.sf'),$=s=>d?.querySelector(s),t=s=>($(s)?.textContent||'').replace(/\\s+/g,' ').trim(),a=document.activeElement;
    if(!d||!d.open)return {open:false,focus:a?.dataset?.orbArg||a?.dataset?.orbAct||a?.tagName||null,phase:document.querySelector('#portal-entry .orb-stage')?.dataset.lobby||''};
    const r=d.getBoundingClientRect(),W=innerWidth,H=innerHeight,card=$('.sf-card'),c=card.getBoundingClientRect(),bad=[];
    for(const el of card.querySelectorAll('*')){const st=getComputedStyle(el);if(st.visibility==='hidden'||st.display==='none'||!el.textContent.trim()||el.children.length)continue;const b=el.getBoundingClientRect();if(b.width&&(b.left<c.left-1||b.right>c.right+1))bad.push(el.className||el.tagName);if(el.tagName!=='TEXTAREA'&&st.overflow!=='visible'&&el.scrollWidth>el.clientWidth+1)bad.push('cut:'+el.className);}
    const j=$('.sf-jelly')?.getBoundingClientRect(),on=$('[role=radio][aria-checked=true]')?.getBoundingClientRect(),main=$('[data-sf-main]')?.getBoundingClientRect();
    return {open:true,say:t('.sf-say'),kinds:[...d.querySelectorAll('[role=radio]')].map(b=>(b.getAttribute('aria-checked')==='true'?'*':'')+b.textContent),hint:t('[data-sf-hint]'),value:$('textarea')?.value??null,readOnly:$('textarea')?.readOnly??null,count:t('[data-sf-count]'),
      rows:[...d.querySelectorAll('.sf-rows>div')].map(x=>x.querySelector('dt').textContent+'='+x.querySelector('dd').textContent),not:t('[data-sf-not]'),care:t('[data-sf-shot-care]'),notice:t('[data-sf-notice]'),alert:!!$('.sf-notice.alert'),fine:t('.sf-fine'),
      buttons:[...d.querySelectorAll('.sf-btns button')].map(b=>(b.matches('.sf-main')?'*':'')+b.textContent+(b.getAttribute('aria-disabled')==='true'?'(멈춤)':'')),
      shots:[...d.querySelectorAll('.sf-shot')].map(f=>f.dataset.sfShot+(f.hasAttribute('data-off')?'(끔)':'')+':'+(f.querySelector('img')?.naturalWidth||0)),shotAdd:t('.sf-shot-add'),shotHint:t('.sf-shot-hint'),shotNote:t('[data-sf-shot-note]'),
      take:$('[data-sf-screen]')?.checked??null,big:!!$('.sf-big')&&!$('.sf-big').hidden,capturing:d.classList.contains('capturing'),
      shotsSeen:(()=>{const p=[...d.querySelectorAll('.sf-shot-pic,.sf-shot-add')].map(x=>x.getBoundingClientRect());return p.every(b=>b.width>=120&&b.height>=74);})(),
      fill:(()=>{const p=document.createElement('i');p.style.color='var(--sf-btn-bg)';d.append(p);const c=getComputedStyle(p).color;p.remove();return c;})(),filled:(()=>{const p=document.createElement('i');p.style.color='var(--sf-btn-bg)';d.append(p);const c=getComputedStyle(p).color;p.remove();return [...d.querySelectorAll('button')].filter(b=>getComputedStyle(b).backgroundColor===c).length;})(),jelly:j&&on?Math.abs(j.left-on.left)<2&&Math.abs(j.width-on.width)<2:null,
      focus:a?.matches?.('[data-sf-text]')?'text':a?.matches?.('[data-sf-head]')?'head':a?.dataset?.sf||a?.dataset?.sfKind||a?.tagName||null,inside:r.left>=0&&r.top>=0&&r.right<=W+.5&&r.bottom<=H+.5,overflow:card.scrollWidth-card.clientWidth,bad,
      mainSeen:main?main.top>=r.top&&main.bottom<=r.bottom+.5:null,textSeen:(()=>{const t=$('textarea')?.getBoundingClientRect(),k=$('.sf-acts')?.getBoundingClientRect();return t&&k?t.bottom<=k.top+.5:null;})(),sendsSeen:(()=>{const b=$('.sf-sends')?.getBoundingClientRect();return b?b.top>=r.top&&b.bottom<=r.bottom+.5:null;})(),
      takeSeen:(()=>{const t=$('.sf-shot-take')?.getBoundingClientRect(),k=$('.sf-acts');if(!t||!k)return null;return t.top>=c.top-.5&&(getComputedStyle(k).position!=='sticky'||t.bottom<=k.getBoundingClientRect().top+.5);})(),box:{w:Math.round(r.width),h:Math.round(r.height)}};})()`);
  const settle = async (w, ok, tries = 80, ms = 60) => { let s = await read(w); for (let i = 0; i < tries && !ok(s); i++) { await wait(ms); s = await read(w); } return s; };
  const sizeTo = async (w, W, H) => { w.win.setContentSize(W, H); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + H; i++) await wait(50); await wait(300); };
  const fits = s => s.open && s.inside && s.overflow <= 0 && s.bad.length === 0;
  const type = (w, text) => w.js(`(()=>{const t=document.querySelector('dialog.sf textarea');t.value=${JSON.stringify(text)};t.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
  const press = (w, sel) => w.js(`(()=>{const el=document.querySelector('dialog.sf '+${JSON.stringify(sel)});if(!el)return false;el.focus();el.click();return true;})()`);
  const answers = (w, value) => w.js('window.__orbFixture.setFeedback(' + JSON.stringify(value) + ');true');
  const sends = w => w.js('window.__orbFixture.feedbackSends()');
  const kept = async w => JSON.parse(await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`) || 'null');
  const toPage = w => w.js("(()=>{const c=document.querySelector('dialog.sf .sf-card');if(c)c.scrollTop=0;return true;})()");
  // 화면 사진(12-18): 실제 본체(src/solio-feedback.cjs)를 Electron nativeImage로 돌려 이 시험 창을 찍고 그림을 다시 그린다. 합성 다리는 그 답을 화면에 돌려준다
  const { nativeImage } = require('electron');
  const host = require('../src/solio-feedback.cjs');
  const real = host.createSolioFeedback({ images: { fromBuffer: b => nativeImage.createFromBuffer(b) } });
  const page = async w => { w.win.webContents.invalidate(); await w.win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }); await wait(150); w.win.webContents.invalidate(); return w.win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }); };
  const jpegOk = x => { if (!x?.ok) return false; const b = Buffer.from(x.shot.data, 'base64'); return b.length === x.shot.bytes && b.length <= host.SHOT_BYTES && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && Math.max(x.shot.width, x.shot.height) <= 1920; };
  const meta = x => (x?.ok ? { w: x.shot.width, h: x.shot.height, bytes: x.shot.bytes } : x);
  const kb = n => `${Math.max(1, Math.round(n / 1024)).toLocaleString('ko-KR')}KB`;
  // 창 안에서 그림 파일을 지어 붙여 넣기 · 끌어다 놓기 · 고르기를 사람처럼 일으킨다(그림 바이트는 합성 다리가 받아 크기만 적는다)
  // 끌기: 만든 DataTransfer에는 크롬이 놓기 효과(dropEffect)를 적지 않으므로 dragover에는 효과를 받아 적는 묶음을 건넨다. 효과가 none이면 실제 끌기처럼 놓기가 일어나지 않는다
  const files = (n, type = 'image/png') => `const c=document.createElement('canvas');c.width=320;c.height=200;const g=c.getContext('2d');g.fillStyle='#c9ced6';g.fillRect(0,0,320,200);g.fillStyle='#111';g.fillRect(24,24,180,22);
    const blob=await new Promise(r=>c.toBlob(r,'image/png'));const dt=new DataTransfer();for(let i=0;i<${n};i++)dt.items.add(new File([blob],'shot'+i+'.png',{type:${JSON.stringify(type)}}));`;
  const paste = (w, n, text = '') => w.js(`(async()=>{${files(n)}if(${JSON.stringify(text)})dt.setData('text/plain',${JSON.stringify(text)});const t=document.querySelector('dialog.sf textarea');t.focus();
    const e=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});t.dispatchEvent(e);return e.defaultPrevented;})()`);
  const drop = (w, n, type) => w.js(`(async()=>{${files(n, type)}const d=document.querySelector('dialog.sf .sf-card'),box=document.querySelector('dialog.sf');
    const over=new DragEvent('dragover',{dataTransfer:dt,bubbles:true,cancelable:true});let effect='none';Object.defineProperty(over,'dataTransfer',{value:{types:dt.types,files:dt.files,get dropEffect(){return effect;},set dropEffect(v){effect=v;}}});d.dispatchEvent(over);const lit=box.classList.contains('dropping'),line=getComputedStyle(box).outlineStyle;
    if(effect==='none')return {over:over.defaultPrevented,lit,line,dropped:false,after:box.classList.contains('dropping'),effect};
    const e=new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true});d.dispatchEvent(e);return {over:over.defaultPrevented,lit,line,dropped:e.defaultPrevented,after:box.classList.contains('dropping'),effect};})()`);
  const pick = (w, n, type) => w.js(`(async()=>{${files(n, type)}const i=document.querySelector('dialog.sf [data-sf-file]');i.files=dt.files;i.dispatchEvent(new Event('change',{bubbles:true}));return i.value==='';})()`);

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

    // 0b. 실제 본체: 이 창 화면을 찍어 긴 변 1,920px 아래 JPG로 만들고, 붙인 PNG도 같은 꼴로 다시 그리며, 4,800px 그림은 1,920px로 줄이고, 그림이 아니면 붙이지 않는다
    await w.js("(()=>{const st=document.querySelector('#portal-entry .orb-stage');if(st.dataset.fan==='1')document.querySelector('#portal-entry .here-name').click();return true;})()");
    await wait(400);
    const t0 = performance.now();
    const shot0 = await real.capture(() => page(w));
    const captureMs = Math.round(performance.now() - t0);
    const t0w = performance.now();
    await real.capture(() => page(w));
    const captureWarmMs = Math.round(performance.now() - t0w);
    const png = (await page(w)).toPNG();
    const pasted = await real.shot({ bytes: new Uint8Array(png) });
    const huge = await real.shot({ bytes: new Uint8Array(nativeImage.createFromBuffer(png).resize({ width: 4800 }).toPNG()) });
    const junk = await real.shot({ bytes: new Uint8Array([1, 2, 3, 4]) });
    const sendable = host.feedbackInput({ requestId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', kind: 'bug', text: '시험', account: ACCOUNT, shots: [shot0.shot?.data, pasted.shot?.data, huge.shot?.data] });
    check('feedback 0b the real host draws this window as a JPG of at most 1,920px, redraws a pasted PNG the same way, shrinks a 4,800px picture and refuses what is not a picture',
      jpegOk(shot0) && jpegOk(pasted) && jpegOk(huge) && huge.shot.width === 1920 && junk.code === 'SHOT_TYPE' && sendable?.shots.length === 3, { shot0: meta(shot0), pasted: meta(pasted), huge: meta(huge), junk });

    // 1. 창은 지금 화면을 찍는 동안 숨어 있다(창도 막도 보이지 않는다). 찍고 나면 글 칸에 초점이 있고, 나가는 것 다섯 가지가 값 그대로 보인다. 꽉 찬 단추는 하나다
    await answers(w, { capture: shot0, captureHold: true });
    await openIt();
    for (let i = 0; i < 60 && !(await calls(w)).includes('feedback-capture'); i++) await wait(25);
    // 찍는 동안 보이지 않는 카드의 「닫기」 자리를 눌러도 카드가 받지 않고, 커서는 기다림 꼴이다(Fable F3)
    const hidden = await w.js("(()=>{const d=document.querySelector('dialog.sf'),b=d?.querySelector('.sf-alt')?.getBoundingClientRect(),hit=b?document.elementFromPoint(b.left+b.width/2,b.top+b.height/2):null;return {open:!!d?.open,capturing:!!d?.classList.contains('capturing'),opacity:d?getComputedStyle(d).opacity:'',back:d?getComputedStyle(d,'::backdrop').backgroundColor:'',cursor:d?getComputedStyle(d).cursor:'',inert:hit===d};})()");
    await w.js('window.__orbFixture.releaseFeedbackCapture(' + JSON.stringify(shot0) + ');true');
    check('feedback 1a while this screen is taken the window and its ground stay unseen, the card takes no click and the cursor waits', hidden.open && hidden.capturing && hidden.opacity === '0' && hidden.back === 'rgba(0, 0, 0, 0)' && hidden.cursor === 'progress' && hidden.inert, hidden);
    let s = await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT) && !x.capturing && x.shots.length === 1);
    check('feedback 1 the card opens with the text focused, the five things that go out, and one filled button',
      fits(s) && s.say.startsWith('솔리오에 하고 싶은 말을 적어 주세요.') && s.kinds.join('|') === '*의견|고장|문의' && s.jelly && s.focus === 'text' && s.rows.join('|') === '글=위에 적은 그대로|종류=의견|앱 버전=0.4.95|계정 번호=' + ACCOUNT + '|화면 사진=없음'
      && s.shots.join('|') === 'screen(끔):' + shot0.shot.width && s.take === false && s.shotAdd === '사진 붙이기' && s.shotsSeen && s.shotHint === '다른 사진은 붙여 넣거나 이 창에 끌어다 놓아도 됩니다.'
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
    check('feedback 3d with 고장 the screen picture goes along and the list of what goes out says so',
      s.take === true && s.shots[0] === 'screen:' + shot0.shot.width && s.rows[4] === '화면 사진=1장, ' + kb(shot0.shot.bytes) && s.not === '사진은 위에서 고른 것만 갑니다. 기록, 다른 파일, 이 PC의 정보는 보내지 않습니다.'
      && s.care === '사진에 다른 사람의 연락처나 비밀번호가 보이면 빼고 보내 주세요.' && s.shotHint === '다른 사진은 붙여 넣거나 이 창에 끌어다 놓아도 됩니다.', s);
    await capture(w, 'feedback-typed-1440');
    for (const [W, H] of [[1180, 820], [960, 680], [640, 453], [390, 844]]) {
      await sizeTo(w, W, H); await toPage(w);
      s = await read(w);
      // 「고장」 첫 화면: 지금 화면을 끄는 체크가 바닥 묶음에 가리지 않는다(Fable F2)
    check('feedback 3c the window fits ' + W, fits(s) && s.filled === 1 && (H < 620 || (s.mainSeen && s.sendsSeen && s.textSeen && s.takeSeen === true)), s);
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
    check('feedback 4b only the text, kind, request number, the shown account and the chosen picture reach the host',
      Object.keys(first).sort().join() === 'account,kind,requestId,shots,text' && first.account === ACCOUNT && first.kind === 'bug' && first.text === SAMPLE && first.shots.length === 1 && first.shots[0] === shot0.shot.data, { ...first, shots: first.shots?.map(x => x.length) });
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
    s = await settle(w, x => x.open && x.value === SAMPLE && !x.capturing && x.shots.length === 1);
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
    // 사진과 함께 보내려던 글은 사진이 이 PC에 남지 않으므로, 다시 열어 보내면 새로 찍은 화면과 새 번호로 간다
    check('feedback 6b the receipt shows its number, time and picture count, promises no reply, and the kept text is gone',
      fits(s) && s.rows[0] === '받은 번호=7C1E90AB' && s.rows[1].startsWith('받은 때=') && s.rows[2] === '종류=고장' && s.rows[3] === '화면 사진=1장' && s.buttons.join('|') === '*닫기|하나 더 보내기' && s.filled === 1 && s.focus === 'head' && s.fine.includes('답장을 드리지 못합니다')
      && second.requestId !== first.requestId && second.shots?.[0] === shot0.shot.data && (await kept(w)) === null, { s, second: { ...second, shots: second.shots?.map(x => x.length) } });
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

    // 7c. 알림함이 서 있을 때: 목록에서 열면 알림함이 먼저 닫히고, Esc는 이 창만 닫는다. 겹쳐 서지 않는다. 알림함은 더 보기의 「알림」 줄에서 연다
    const MORE_TAB = '#portal-entry [data-places-nav] .place[data-orb-arg="more"]';
    const openInbox = async () => {
      await pressReachable(w, MORE_TAB);
      await pressReachable(w, '#portal-entry [data-room=solio-more] .mo-row[data-orb-arg="inbox"]');
      for (let i = 0; i < 40 && !(await stageOf()).inbox; i++) await wait(60);
    };
    const inboxThere = await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(MORE_TAB)});return !!b&&!b.closest('[hidden]')&&b.offsetWidth>0;})()`);
    check('feedback 7c 더 보기 탭이 서 있다(알림함은 거기서 연다)', inboxThere, { inboxThere });
    await openInbox();
    at = await stageOf();
    check('feedback 7d 알림함 is up', at.inbox, at);
    // 누른 순간부터 창이 보일 때까지를 페이지 안에서 잰다. 이 몫은 메뉴와 알림함이 닫히며 멎기를 기다리는 시간이고(찍기는 시험 본체가 곧바로 답한다),
    // 실제 본체가 한 장 찍는 시간은 0b에서 따로 쟀다(Fable F3). 이 점검의 창은 숨어 있어 장면을 그리지 않으므로 움직임이 끝나지 않고,
    // 장면 대신 0.1초씩 세 번과 기다림 한도 0.9초를 다 쓴다. 그래도 그 한도 안에서 보이는지 본다
    await openFan();
    await w.js(`(()=>{window.__sfShown=null;const t0=performance.now(),d0=()=>document.querySelector('dialog.sf');
      const mo=new MutationObserver(()=>{const d=d0();if(d?.open&&!d.classList.contains('capturing')&&window.__sfShown===null){window.__sfShown=Math.round(performance.now()-t0);mo.disconnect();}});
      mo.observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','open'],childList:true});
      const b=document.querySelector(${JSON.stringify(ROW)});b.focus();b.click();
      return true;})()`);
    let shownMs = null;
    for (let i = 0; i < 150 && shownMs === null; i++) { await wait(20); shownMs = await w.js('window.__sfShown'); }
    s = await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT) && !x.capturing);
    check('feedback 7e2 the window shows by the 0.9s wait cap even in this hidden window that draws no frames (' + shownMs + 'ms; a real capture took ' + captureMs + 'ms first, ' + captureWarmMs + 'ms after)', shownMs !== null && shownMs < 1400, { shownMs, captureMs, captureWarmMs });
    at = await stageOf();
    check('feedback 7e opening from the list closes 알림함 and the list first', s.open && s.focus === 'text' && !at.inbox && !at.fan && at.dialogs === 1, { s, at });
    const hit = await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(MORE_TAB)}).getBoundingClientRect(),e=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return !!e&&!!e.closest('dialog.sf');})()`);
    check('feedback 7f the 더 보기 tab cannot be pressed under the window', hit, { hit });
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
    await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT) && !x.capturing);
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
    s = await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT) && !x.capturing);
    const darkBack = await back(), darkLobby = await lobbyOf();
    check('feedback 7m on the dark cockpit (the default) the ground is the Solio black and 보내기 is the one light filled button', darkLobby === '/dark' && darkBack === 'rgb(0, 0, 0)' && s.fill === 'rgb(243, 241, 236)' && s.filled === 1, { back: darkBack, lobby: darkLobby, fill: s.fill, filled: s.filled });
    const wasTheme = await w.js("document.documentElement.dataset.theme||''");
    // 막의 결(검정 방 위인지)은 창을 열 때 정한다. 닫고 라이트로 바꾼 뒤 다시 연다(설정의 화면 테마나 Ctrl+K로 바꾸는 사람도 창을 닫은 뒤에 바꾼다)
    await press(w, '[data-sf="close"]');
    await settle(w, x => !x.open);
    await setTheme('day');
    await wait(160);
    await openIt();
    s = await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT) && !x.capturing);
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
    s = await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT) && !x.capturing);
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
      // 9. 화면 사진: 글이 함께 있는 붙여 넣기는 글로 두고, 그림만 붙여 넣거나 끌어다 놓거나 고르면 붙는다. 지금 화면까지 세 장이고, 빼면 다시 붙는다.
      //    누르면 크게 보고 Esc는 그것만 닫는다. 고른 사진만 글과 함께 간다
      await answers(w, { shot: pasted });
      await openIt();
      s = await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT) && !x.capturing && x.shots.length === 1);
      await type(w, '사진 세 장으로 보냅니다');
      const shotCalls = async () => (await calls(w)).filter(c => c === 'feedback-shot').length;
      const before = await shotCalls();
      const asText = await paste(w, 1, '표 칸의 글');
      await wait(200);
      check('feedback 9 a paste that also carries text stays text', asText === false && (await shotCalls()) === before && (await read(w)).shots.length === 1, { asText });
      const asPicture = await paste(w, 1);
      s = await settle(w, x => x.shots.length === 2);
      const got = await w.js('window.__orbFixture.feedbackShotsIn()');
      check('feedback 9b a picture alone is pasted as a picture and only its bytes reach the host',
        asPicture === true && s.shots[1] === 'x1:' + pasted.shot.width && got.at(-1)?.view === true && got.at(-1)?.size > 0 && s.rows[4] === '화면 사진=1장, ' + kb(pasted.shot.bytes), { s, got });
      const dropped = await drop(w, 1);
      s = await settle(w, x => x.shots.length === 3);
      check('feedback 9c dragging a file in lines the window, dropping attaches it, and at three pictures the add tile steps aside',
        dropped.over && dropped.lit && dropped.line === 'solid' && dropped.dropped && !dropped.after && s.shotAdd === '' && s.shotHint.startsWith('사진은 지금 화면까지 3장을'), { dropped, s });
      const full = await drop(w, 1);
      s = await settle(w, x => !!x.shotNote);
      check('feedback 9d a fourth picture is refused with the reason', !full.lit && full.dropped && s.shotNote === '사진은 지금 화면까지 3장을 보낼 수 있습니다.' && s.shots.length === 3, { full, s });
      await capture(w, 'feedback-shots-full-1440');
      await press(w, '[data-sf="shot-drop"][data-sf-id="x1"]');
      s = await settle(w, x => x.shots.length === 2);
      const focusAfter = await w.js("document.activeElement?.dataset?.sfKey||document.activeElement?.tagName||''");
      check('feedback 9e 빼기 takes the picture out, the add tile comes back and the focus stays in the picture row',
        s.shots.join('|') === `screen(끔):${shot0.shot.width}|x2:${pasted.shot.width}` && s.shotAdd === '사진 붙이기' && s.shotNote === '' && /^(view:|drop:|add$|screen$)/.test(focusAfter), { s, focusAfter });
      const cleared = await pick(w, 1, 'image/gif');
      s = await settle(w, x => !!x.shotNote);
      check('feedback 9f a GIF from the picker is refused with the reason and the picker is cleared', cleared === true && s.shotNote === 'PNG나 JPG 사진만 붙일 수 있습니다.' && s.shots.length === 2, s);
      const opened = await w.js("(()=>{const i=document.querySelector('dialog.sf [data-sf-file]');let n=0;i.click=()=>{n+=1;};document.querySelector('dialog.sf .sf-shot-add').click();delete i.click;return n;})()");
      check('feedback 9g 사진 붙이기 opens the file picker', opened === 1, { opened });
      // 크게 보기는 자판(Enter)으로 연다. 사람의 누름이라 Esc가 크게 보기만 닫는다
      await w.js("document.querySelector('dialog.sf [data-sf=\"shot-view\"][data-sf-id=\"screen\"]').focus();true");
      await key(w, 'Return');
      s = await settle(w, x => x.big);
      const bigOf = await w.js("(()=>{const b=document.querySelector('dialog.sf .sf-big'),i=b.querySelector('img'),r=i.getBoundingClientRect(),d=document.querySelector('dialog.sf').getBoundingClientRect();return {inert:document.querySelector('dialog.sf .sf-card').inert===true,name:b.querySelector('[data-sf-big-name]').textContent,size:b.querySelector('[data-sf-big-size]').textContent,nat:i.naturalWidth,inside:r.width>200&&r.left>=d.left-.5&&r.right<=d.right+.5&&r.top>=d.top-.5&&r.bottom<=d.bottom+.5,focus:document.activeElement?.dataset?.sf||''};})()");
      check('feedback 9h pressing a picture shows it large inside the window with its name and size',
        s.big && bigOf.name === '지금 화면(보내지 않음)' && bigOf.size === kb(shot0.shot.bytes) && bigOf.nat === shot0.shot.width && bigOf.inside && bigOf.focus === 'big-close' && bigOf.inert, bigOf);
      const behind = await paste(w, 1);
      check('feedback 9h2 while the large picture is up, a pasted picture does not go in behind it', behind === false, { behind });
      await capture(w, 'feedback-big-1440');
      await key(w, 'Escape');
      s = await settle(w, x => !x.big);
      const backTo = await w.js("document.activeElement?.dataset?.sfKey||''"), freed = await w.js("document.querySelector('dialog.sf .sf-card').inert===false");
      check('feedback 9i Esc closes only the large picture and hands the focus back to it', s.open && !s.big && backTo === 'view:screen' && freed === true, { s, backTo, freed });
      await w.js("document.querySelector('dialog.sf [data-sf-screen]').click();true");
      s = await settle(w, x => x.take === true);
      check('feedback 9j checking 지금 화면 adds it to what goes out', s.rows[4] === `화면 사진=2장, ${kb(shot0.shot.bytes + pasted.shot.bytes)}` && s.shots[0] === 'screen:' + shot0.shot.width, s);
      await capture(w, 'feedback-shots-1440');
      for (const [W, H] of [[960, 680], [390, 844]]) {
        await sizeTo(w, W, H); await toPage(w);
        s = await read(w);
        check('feedback 9k the picture row fits ' + W, fits(s) && s.shotsSeen && (H < 620 || (s.mainSeen && s.sendsSeen)), s);
        await capture(w, 'feedback-shots-' + W);
        await w.js("(()=>{const c=document.querySelector('dialog.sf .sf-card');c.scrollTop=c.scrollHeight;return true;})()");
        await capture(w, 'feedback-shots-' + W + '-down');
      }
      await sizeTo(w, 1440, 900); await toPage(w);
      await press(w, '[data-sf="send"]');
      s = await settle(w, x => x.say.startsWith('잘 받았습니다'));
      const third = (await sends(w)).at(-1);
      check('feedback 9l the two chosen pictures go with the text and the receipt counts them',
        third.shots?.length === 2 && third.shots[0] === shot0.shot.data && third.shots[1] === pasted.shot.data && s.rows.includes('화면 사진=2장'), { s, third: { ...third, shots: third.shots?.map(x => x.length) } });
      await press(w, '[data-sf="close"]');
      await settle(w, x => !x.open);
      // 9m. 찍기가 늦으면 사진 없이 열고, 늦게 온 사진은 버린다. 붙잡은 동안 찍은 이 창 그림에는 피드백 창이 없다(캡처 파일로 눈으로 본다)
      const caps = async () => (await calls(w)).filter(c => c === 'feedback-capture').length, c0 = await caps();
      await answers(w, { captureHold: true });
      await openIt();
      for (let i = 0; i < 60 && (await caps()) === c0; i++) await wait(25);
      await capture(w, 'feedback-capturing-1440');
      await wait(1300);
      await w.js('window.__orbFixture.releaseFeedbackCapture(' + JSON.stringify(shot0) + ');true');
      await settle(w, x => x.open && !x.capturing);
      await wait(200);
      s = await read(w);
      check('feedback 9m a late screen picture is dropped and the window opens without it', s.open && !s.capturing && s.shots.length === 0 && s.shotAdd === '사진 붙이기' && s.rows[4] === '화면 사진=없음', s);
      await press(w, '[data-sf="close"]');
      await settle(w, x => !x.open);
      await answers(w, { capture: shot0 });
    }
    {
      // 8. 로그아웃하면 창이 닫히고 적던 글은 그 계정의 자리에 남는다
      await openIt();
      await settle(w, x => x.open && x.rows[3]?.includes(ACCOUNT) && !x.capturing);
      await type(w, '로그아웃 전에 적던 글');
      await w.js("window.__orbFixture.setAuth({configured:true,status:'signed-out',signedIn:false,sessionGeneration:99,accountGeneration:'90000000-0000-4000-8000-000000000009'});true");
      s = await settle(w, x => !x.open);
      check('feedback 8 signing out closes the window and keeps the text for that account', !s.open && (await kept(w))?.text === '로그아웃 전에 적던 글', { s, kept: await kept(w) });
    }
  } finally { w.win.destroy(); }
};
