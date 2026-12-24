'use strict';
// 솔리오 「오늘」 한 목록과 머리의 자리 셋(오늘, 사무실, 내 가게)의 실제 Chromium 흐름(2026-12-15 한 목록 판 1, 12-17 사무실 설계 3-2절로 차례와 이름을 바꿈).
// orb-face-browser-qa.cjs가 ORB_QA_ONLY=today(비우면 모두)일 때 main 판에서 부른다. 설계: docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 8절 「브라우저」.
// 1440×940과 960×680(창의 가장 작은 크기), 오늘 자리가 좁은 390×844에서 다크(기본)와 라이트를 찍는다.
// 누름은 모두 사람처럼 한다: 손 밑에 있는지 본 뒤 초점을 두고 Enter, J와 K, Ctrl Enter, 오른쪽 클릭, Esc.
// 캡처마다 capture가 가로 넘침과 창 밖 글을 재고, 흐름이 끝나면 이 흐름의 콘솔 오류와 바깥 요청이 0인지 본다.
// ORB_QA_TODAY_PART=usual,full,done,first,web,places,rooms,collect,auto,fail,restart 처럼 주면 그 흐름만 돈다.

// 오늘과 자리 셋을 읽는 도우미. 일감, 처음 안내, 알림 흐름(solio-todo, solio-firstrun, solio-inbox의 browser-qa)도 이것으로 읽는다
const ROOT = '#portal-entry [data-room=solio-oneclick] [data-tl]';
const C = id => `${ROOT} [data-c="${id}"]`;
// 숨은 창은 1초에 한 번만 그려서 여닫는 움직임이 늦게 끝난다. 찍거나 누르기 전에 끝이 있는 움직임이 모두 끝나기를 3초까지 기다린다
const settle = w => w.js(`Promise.race([Promise.all(document.getAnimations().filter(a=>a.playState==='running'&&Number.isFinite(a.effect?.getComputedTiming?.().endTime)).map(a=>a.finished.catch(()=>null))),new Promise(r=>setTimeout(r,3000))]).then(()=>true)`);
// 줄의 who는 그 줄을 올린 봇의 친구 이름(.t-who)이고, line은 그 이름을 뺀 둘째 줄의 글이다(사무실 설계 5절).
const look = w => w.js(`(()=>{
  const vis=b=>!!b&&!b.hidden&&!b.closest('[hidden],[inert]')&&b.getClientRects().length>0&&getComputedStyle(b).visibility!=='hidden';
  const q=s=>document.querySelector(s),txt=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim();
  const st=q('#portal-entry .orb-stage'),tl=q(${JSON.stringify(ROOT)}),on=vis(tl),pane=tl?.querySelector('.tl-detail'),wrap=pane?.querySelector('.d-wrap'),sn=q('#portal-entry [data-office-subnav]'),mo=q('#portal-entry [data-room="solio-more"]'),sh=q('#portal-entry [data-room="solio-shop"]');
  const row=li=>{const b=li.querySelector('[data-c]'),d=li.querySelector('.t-d'),wh=d?.querySelector('.t-who');return {id:(b?.dataset.c||'').slice(4),title:txt(li.querySelector('.t-t')),who:txt(wh),line:d?[...d.childNodes].filter(n=>n!==wh).map(n=>n.textContent).join('').replace(/\\s+/g,' ').trim():'',meta:txt(li.querySelector('.t-meta')),sel:b?.getAttribute('aria-current')==='true'};};
  const btn=b=>({id:b.dataset.c,text:txt(b),go:b.classList.contains('go'),off:b.disabled});
  const list=on?[...tl.querySelectorAll('.t-item:not(.leave)')].filter(vis).map(row):[];
  const a=document.activeElement;
  return {
    today:on,phase:tl?.dataset.phase||'',count:Number(tl?.dataset.count||0),date:txt(tl?.querySelector('.t-date')),head:[txt(tl?.querySelector('.l1')),txt(tl?.querySelector('.l2'))],sub:vis(tl?.querySelector('.t-sub'))?txt(tl.querySelector('.t-sub')):'',note:vis(tl?.querySelector('.t-note'))?txt(tl.querySelector('.t-note')):'',
    rows:list,bands:on?[...tl.querySelectorAll('.t-band')].map(b=>b.dataset.band):[],sel:list.find(r=>r.sel)?.id||(tl?.querySelector('.t-more.ok.sel')?'fine':''),
    week:vis(tl?.querySelector('[data-c="week"]'))?{text:txt(tl.querySelector('[data-c="week"]')),open:tl.querySelector('[data-c="week"]').getAttribute('aria-expanded')==='true'}:null,
    fine:vis(tl?.querySelector('[data-c="fine"]'))?txt(tl.querySelector('[data-c="fine"]')):'',
    detail:vis(wrap)?{kind:wrap.dataset.kind,k:txt(wrap.querySelector('.d-k')),h:txt(wrap.querySelector('.d-h')),lead:txt(wrap.querySelector('.d-lead')),who:txt(wrap.querySelector('.d-sec.plain .d-s b')),draft:txt(wrap.querySelector('.d-txt')).slice(0,80),table:[...wrap.querySelectorAll('.d-tab dt')].map(txt),values:[...wrap.querySelectorAll('.d-tab dd')].map(txt),facts:[...wrap.querySelectorAll('.d-facts li')].map(txt),boxes:[...wrap.querySelectorAll('.d-lb')].filter(vis).map(txt),
      btns:[...wrap.querySelectorAll('.d-btns [data-c]')].filter(vis).map(btn),asks:[...wrap.querySelectorAll('.d-qi')].filter(vis).map(b=>b.dataset.c),groups:[...wrap.querySelectorAll('.d-sec .d-s b')].map(txt),opens:[...wrap.querySelectorAll('.f-open')].filter(vis).map(b=>b.dataset.c),
      note:txt(wrap.querySelector('.d-note')),fail:!!wrap.querySelector('.d-note.fail'),consent:vis(wrap.querySelector('.d-consent'))?txt(wrap.querySelector('.d-consent')):'',pre:[...wrap.querySelectorAll('.d-pre .out b')].map(txt),steps:[...wrap.querySelectorAll('.d-run li')].length}:null,
    foot:vis(tl?.querySelector('.tl-foot'))?{text:txt(tl.querySelector('.f-l')),btns:[...tl.querySelectorAll('.tl-foot [data-c]')].filter(vis).map(btn),bar:!!tl.querySelector('.f-run .bar')}:null,
    toast:vis(tl?.querySelector('.tl-toast'))?txt(tl.querySelector('.tl-toast')):'',menu:vis(tl?.querySelector('.tl-menu'))?[...tl.querySelectorAll('.tl-mi')].map(txt):null,open:tl?.hasAttribute('data-open')||false,narrow:tl?.hasAttribute('data-narrow')||false,
    yellow:[...document.querySelectorAll('#portal-entry .orb-stage button')].filter(vis).filter(b=>getComputedStyle(b).backgroundColor==='rgb(254, 208, 39)').map(b=>b.dataset.c||txt(b)),
    places:[...document.querySelectorAll('#portal-entry .places .place')].filter(vis).map(b=>b.dataset.orbArg+(b.getAttribute('aria-current')==='page'?'*':'')+(vis(b.querySelector('b'))?':'+txt(b.querySelector('b')):'')),
    names:[...document.querySelectorAll('#portal-entry .places .place')].map(b=>b.getAttribute('aria-label')||txt(b)),oldMore:!!q('#portal-entry [data-more-btn]'),seg:[...document.querySelectorAll('#portal-entry [data-orb-seg] [role=tab]')].filter(vis).length,
    more:vis(mo)?[...mo.querySelectorAll('[data-orb-act="more"]')].filter(vis).map(b=>b.dataset.orbArg):null,
    subnav:vis(sn)?{back:txt(sn.querySelector('.subnav-back')),here:txt(sn.querySelector('.subnav-here')),tabs:[...sn.querySelectorAll('.subnav-tab')].filter(vis).map(txt),on:txt(sn.querySelector('.subnav-tab[aria-current="page"]'))}:null,
    shop:vis(sh)?{head:[txt(sh.querySelector('.sh-say .l1')),txt(sh.querySelector('.sh-say .l2'))],nav:[...sh.querySelectorAll('.sh-nav [data-sh-nav]')].map(b=>b.dataset.shNav),secs:[...sh.querySelectorAll('[data-sec]')].map(s=>s.dataset.sec),more:[...sh.querySelectorAll('.mo-row')].map(b=>b.dataset.sh)}:null,
    fan:vis(q('#portal-entry .fan')),fanRooms:[...document.querySelectorAll('#portal-entry .fan-room')].filter(vis).map(b=>b.dataset.orbArg+':'+txt(b.querySelector('.fan-rn'))+(b.getAttribute('aria-current')==='page'?'*':'')),
    palette:vis(q('#portal-entry [data-command-palette]')),prog:st?.dataset.prog||null,heading:txt(q('#portal-entry [data-orb-heading]')),
    focus:a&&a!==document.body?{tag:a.tagName,c:a.dataset?.c||'',field:a.dataset?.field||'',act:a.dataset?.orbAct||'',arg:a.dataset?.orbArg||'',sh:a.dataset?.sh||'',id:a.id||''}:null,
  };
})()`);

module.exports = async ({ open, boot, until, wait, capture, check, key, signedIn, subsReady, subsRich, reachable, poll, consoleErrors, blockedRequests }) => {
  const PART = String(process.env.ORB_QA_TODAY_PART || '').split(',').map(s => s.trim()).filter(Boolean);
  const part = id => !PART.length || PART.includes(id);
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length;
  const SIZES = [[1440, 940], [960, 680], [390, 844]];
  // 글이 온전한지 재는 폭. 860과 861은 한 칸과 두 칸이 갈리는 곳이다
  const WIDTHS = [[1440, 940], [1100, 760], [960, 680], [861, 700], [860, 700], [720, 800], [390, 844]];
  const G = 1024 ** 3, now = Date.now(), MIN = 60e3, H = 3600e3, D = 864e5;
  const iso = ms => new Date(now - ms).toISOString();
  const pad2 = n => String(n).padStart(2, '0');
  const ymd = days => { const d = new Date(now + days * D); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  const ROWS = ROOT + ' .t-item:not(.leave) [data-c^="row:"]';
  const PLACE = k => `#portal-entry .places [data-orb-arg="${k}"]`;
  const MORE = k => `#portal-entry [data-room="solio-more"] [data-orb-arg="${k}"]`;
  const BACK = '#portal-entry [data-office-subnav] .subnav-back';
  const ACCOUNT = signedIn('none').account.synk_user_id;

  /* ── 합성 자료(모두 지어낸 것) ── */
  const pc = low => {
    const t = iso(MIN);
    return { ok: true, available: true, reading: false, changed: [], profile: { readAt: t, slowAt: t, cpu: { cores: 8 }, mem: { totalGb: 15.7, freeGb: 6.1 }, gpu: { adapters: 1, memMb: 6144 },
      drives: { shown: [{ letter: 'C', size: 256 * G, free: (low ? 6 : 140) * G }, { letter: 'D', size: 1000 * G, free: 640 * G }], hidden: [] } } };
  };
  const subsOk = { ...subsReady, rows: subsReady.rows.filter(r => r.service !== 'higgsfield').map(r => (r.live?.weekly ? { ...r, live: { ...r.live, weekly: { ...r.live.weekly, usedPercent: 34 } } } : r)) };
  const backupSafe = { ok: true, available: true, view: 'status', now: iso(0), engine: { installed: true, version: '0.8.1', host: true }, feed: { state: 'available', version: '0.8.1' }, oneclick: null, space: null, app: null,
    status: { state: 'safe', lastBackupAt: iso(96 * MIN), nextRunAt: iso(-30 * MIN), folders: 3, bytes: 13314398618, proof: { at: iso(50 * H), result: 'passed' }, writtenAt: iso(MIN), attention: [] }, update: { available: null, phase: 'idle' }, install: { phase: 'idle' } };
  const noEngine = { ok: true, available: true, view: 'no-engine', now: iso(0), engine: { installed: false, version: null }, status: null, feed: { state: 'available', version: '0.7.0' }, install: { phase: 'idle', progress: 0, code: null, mode: null }, oneclick: null, space: null, app: null };
  const task = extra => ({ provider: 'codex', status: 'completed', reason: null, answer: '', canOpenTerminal: false, prompt: '일', departmentName: '견적부', createdAt: iso(40 * H), updatedAt: iso(H), ...extra });
  const QUOTE = task({ id: 'qa-quote', prompt: '견적 답장 쓰기', quoteOutcome: 'draft', quoteSource: { parentId: 'm', subject: '1월 워크숍 접시 30장 견적', from: '최민아 <mina@example.com>', date: iso(5 * H) },
    answer: '최민아님, 안녕하세요. 달빛 공방입니다.\n1월 워크숍에 쓰실 접시 30장은 1월 10일까지 준비할 수 있습니다. 한 장에 18,000원이고, 30장이면 배송비를 포함해 540,000원입니다.\n색은 흰색과 연한 흙색 가운데 골라 주세요.' });
  const FAILED = task({ id: 'qa-failed', status: 'failed', reason: 'PROVIDER', prompt: '주간 보고 쓰기', updatedAt: iso(25 * MIN) });
  // 회차와 공고 번호는 본체가 짓는 꼴 그대로다(공고 원문 열기는 이 꼴의 번호만 다리를 건넌다, 12-16)
  const CT_READ = '20261215T000000Z-00000000-0000-4000-8000-0000000000aa', CT_ID = 'c0ffee00c0ffee01';
  const contests = { unseen: true, sourcesReady: true, list: { effective: { work: '생활 도자기 정기 구독' } }, read: { id: CT_READ, picks: [
    { id: CT_ID, title: '2027 소상공인 온라인 판로 지원사업', url: 'https://www.k-startup.go.kr/qa1', fit: 88, deadline: ymd(3), organizer: '소상공인시장진흥공단', scale: '최대 500만 원', why: '온라인 판매를 시작한 1인 공방이 대상입니다' }] } };
  const officeOf = (tasks, { seat = true } = {}) => ({ available: true, departments: [{ id: 'qd-quote', name: '견적부', folder: 'C:\\qa\\견적' }], assignments: {}, sessions: [], settings: { view: 'tilted', manualCap: 6 },
    tasking: { tasks, used: seat ? ['contests/solio'] : [] }, features: seat ? { contests: { solio: contests } } : {} });
  // 가게 업무 카드의 글은 실제 엔진(src/solio-ops-*.cjs)이 내는 꼴 그대로다(시험: tests/solio-today-ops.test.mjs). 할 일이 아닌 결과 카드도 함께 내어 목록에 서지 않는지 본다
  const PARK = `확정 견적 2판 (${ymd(-10)})\n그릇 세트 6벌과 이름 각인 600,000원\n확정 합계 600,000원`;
  const LEAD = { id: 'sales-lead-qa-kim', kind: 'lead', title: '김서연님 문의에 답변이 필요합니다', detail: `건번호 A01\n마지막 문의에 답한 기록이 없습니다.\n${ymd(-1)} 수신 기록을 확인했습니다.`, blocked: false,
    draft: '김서연님, 안녕하세요. 달빛 공방입니다. ‘집들이 선물로 머그 네 개를 보내고 싶은데 포장이 되나요?’ 관련 답변입니다.\n문의해 주셔서 감사합니다. 자세한 내용을 확인해 안내드리겠습니다.', choices: [{ id: 'handled', label: '이 연락은 처리했어요' }], canExport: true, label: '연락문 저장' };
  const BALANCE = { id: 'sales-balance-qa-park', kind: 'balance', title: '박지훈님 잔금 안내', detail: `건번호 A03\n${PARK}\n환불과 취소를 뺀 입금액 150,000원 (1건 대조)\n잔금 450,000원`, blocked: false,
    draft: `박지훈님, 안녕하세요.\n${PARK}\n실입금액 150,000원\n남은 금액 450,000원을 확인해 주세요.`, choices: [], canExport: true, label: '견적과 정산 자료 저장' };
  const PAID = { id: 'sales-balance-qa-jung', kind: 'balance', title: '정유나님 정산 확인', detail: '건번호 A05\n확정 견적 1판\n접시 열 장 200,000원\n확정 합계 200,000원\n환불과 취소를 뺀 입금액 200,000원 (1건 대조)\n잔금 0원', blocked: true, draft: '', choices: [], canExport: false, label: '' };
  const WAIT = { id: 'sales-wait-qa-yoon', kind: 'wait', title: '윤하늘님에게 빈자리 안내', detail: `자리번호 S1\n${ymd(1)} 14:00~16:00\n대기 1번 윤하늘님\n직접 보낸 뒤 연락을 기록하세요.`, blocked: false,
    draft: `윤하늘님, 안녕하세요. 대기하신 ${ymd(1)} 14:00~16:00에 자리가 생겼습니다. 원하시면 답장해 주세요. 예약이 확정되면 다시 안내드리겠습니다.`, choices: [{ id: 'contacted', label: '직접 연락했어요' }, { id: 'pass', label: '이번 순서 넘기기' }], canExport: false, label: '' };
  const DELIVERY = { id: 'pack-delivery-qa-lee', kind: 'delivery', title: '이도윤 납품 파일 3개', blocked: false, draft: '', choices: [{ id: 'approve', label: '고객과 최종본 확인' }], canExport: false, label: '',
    detail: '납품 A04  이도윤\n안내문_최종.txt → 안내문.txt (2,048바이트, 0a1b2c3d4e)\n상세 사진.jpg → 상세 사진.jpg (3,411,724바이트, 1b2c3d4e5f)\n포장 사진.jpg → 포장 사진.jpg (2,911,310바이트, 2c3d4e5f60)\n개인 보관용 백업  납품/표지 원본.psd\n목록에 없는 파일은 제외합니다. 사진, PDF, 영상의 내용은 직접 확인해 주세요.\n고객과 파일을 확인하면 ZIP을 만들 수 있습니다.\n\n문안 미리보기\n제목  이도윤님께 최종 파일을 보내드립니다\n이도윤님, 안녕하세요.\n요청하신 파일 3개를 보내드립니다. 받아 보시고 빠진 것이 있으면 알려 주세요.' };
  const TAX = { id: 'pack-tax-qa', kind: 'tax', title: `${ymd(0).slice(0, 7)} 증빙 8건 대조`, blocked: false, draft: '', choices: [], canExport: true, label: '확인할 엑셀 만들기',
    detail: `${ymd(0).slice(0, 7)} 카드거래와 영수증 목록을 대조했습니다.\n미확인 3행, 중복 의심 1행\n카드거래 2행  파일 경로를 확인해 주세요.\n카드거래 5행  대응 기록 없음\n영수증 2행  파일 경로를 확인해 주세요.\n영수증 원문과 입력값은 직접 확인하세요. 세금 처리 여부는 세무사와 상의하세요.` };
  const SHOP = { id: 'shop-audit', kind: 'shop', title: '가게 안내에서 1개 항목을 고칠 수 있습니다', blocked: false, draft: '네이버 (교정본 1.txt)\n영업시간  10:00~19:00\n휴무일  월요일', choices: [], canExport: true, label: '교정 사본과 점검 결과 저장',
    detail: `${ymd(0)} 기준. 원본과 공개 화면은 변경하지 않습니다.\n네이버 (${ymd(-5)}, 2번째 기록)의 영업시간  10:00~18:00 → 10:00~19:00\n확인한 자료  기준 (${ymd(-5)}, 1번째 기록)\n수정 위치  네이버 스마트플레이스의 업체 정보와 예약 관리\n예약링크 주소를 확인할 자료가 없습니다.` };
  const FAQ = { id: 'shop-faq', kind: 'faq', title: '두 번 이상 나온 질문을 찾지 못했습니다', detail: `${ymd(-29)}부터 ${ymd(0)}까지 수신한 고객 메시지 3건을 살폈습니다.`, blocked: true, draft: '', choices: [], canExport: false, label: '' };
  const WORK = { id: 'work-0', kind: 'work', title: '거래처별 발주서', detail: '주문 표 2행에서 파일 1개를 준비했습니다.\n발주 요청서\n흙나라\n\n백자토  10 kg\n유약  2 통', blocked: false, draft: '', choices: [], canExport: true, label: '자료 저장' };
  const opsOf = (cards, folder = true) => ({ revision: '0'.repeat(23) + '1', asOf: ymd(0), month: ymd(0).slice(0, 7), source: folder ? '솔리오 사업 자료' : '', cards, notices: [], recipes: [], suggestion: null, message: '' });
  const CLEAN = { subs: subsOk, backup: backupSafe, inspect: 'clean', site: 'ok' };
  // 어젯밤 점검이 남긴 판정(앱을 다시 켜도 남는 세 줄). 본체는 이 줄의 결과를 메모리에만 두므로, 아침에 켠 앱은 이것으로 선다
  const said = (tone, word, good, bad = [], more = {}) => ({ tone, word, bits: [...bad.map(text => ({ text, bad: true })), ...good.map(text => ({ text, bad: false }))], ...more });
  const SEEN_OK = { pc: said('ok', '양호', ['보안 항목 양호', '시작 앱 정상', '비밀키 위생 양호, 저장소 2곳']), runtime: said('ok', '정상', ['Claude, Codex, Node.js, Git 정상']), site: said('ok', '정상', ['등록 주소 1곳', '평균 응답 180ms'], [], { value: '1/1' }) };
  const SEEN_BUSY = { pc: said('warn', '확인 필요', ['시작 앱 정상'], ['보안 항목 1건 확인 필요']), runtime: said('warn', '재로그인', ['나머지 4개 정상'], ['Codex 재로그인 필요']), site: said('warn', '인증서 만료', ['등록 주소 2곳'], ['인증서 문제 1곳'], { value: '1/2' }) };
  const DAYS = {
    // 보통 날: 문의 둘, 잔금 안내, 납품과 이번 주 넷(증빙, 가게 안내, 발주서, 마감 사흘 남은 공고). 점검은 괜찮다
    usual: { config: { ...CLEAN, office: officeOf([QUOTE]), ops: opsOf([BALANCE, PAID, LEAD, DELIVERY, TAX, SHOP, FAQ, WORK]) }, pc: pc(false) },
    // 일이 많은 날: 위의 것에 끝내지 못한 일, 다시 로그인, 백업과 PC 경고가 겹친다
    full: { config: { subs: subsRich, backup: noEngine, office: officeOf([QUOTE, FAILED]), ops: opsOf([BALANCE, PAID, LEAD, WAIT, DELIVERY, TAX, SHOP, FAQ, WORK]) }, pc: pc(true), seen: SEEN_BUSY },
    // 다 끝난 날
    done: { config: { ...CLEAN, office: officeOf([], { seat: false }), ops: opsOf([]) }, pc: pc(false) },
    // 첫날: 내 가게 정보가 비었고 업무 폴더가 없으며 처음 안내를 아직 마치지 않았다
    first: { config: { ...CLEAN, office: officeOf([], { seat: false }), ops: opsOf([], false), canonEmpty: true }, pc: pc(false) },
  };

  /* ── 돕는 것 ── */
  const resize = async (w, W, Hh) => {
    w.win.setContentSize(W, Hh);
    for (let i = 0; i < 40 && (await w.js('innerWidth+"x"+innerHeight')) !== W + 'x' + Hh; i++) await wait(50);
    // 숨은 창은 새로 그리기 전까지 폭이 바뀐 것을 화면에 알리지 않는다. 보이는 창처럼 한 번 그린 뒤에 잇는다
    w.win.webContents.invalidate();
    await w.win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }).catch(() => {});
    await wait(300);
  };
  const themeOf = w => w.js('document.documentElement.dataset.theme??null');
  const theme = (w, t) => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
  const scrollTo = (w, sel, gap) => w.js(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;let r=el.parentElement;
    while(r&&!(r.scrollHeight>r.clientHeight+1&&/(auto|scroll)/.test(getComputedStyle(r).overflowY)))r=r.parentElement;if(!r)return false;
    r.scrollTop+=el.getBoundingClientRect().top-r.getBoundingClientRect().top-${Number(gap) || 0};return true;})()`);
  // 세 크기에서 다크와 라이트를 찍고 1440×940과 처음 테마로 돌린다
  async function shots(w, name, { light = true, sizes = SIZES } = {}) {
    const was = await themeOf(w);
    for (const [W, Hh] of sizes) {
      await resize(w, W, Hh); await settle(w);
      await capture(w, `today-${name}-${W}`);
      if (light) { await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `today-${name}-${W}-light`); await theme(w, was); await wait(200); await settle(w); }
    }
    await resize(w, 1440, 940); await settle(w);
  }
  // 손 밑에 있는 단추만 사람처럼 누른다: 움직임이 멎은 뒤 초점을 두고 Enter(글자 사건까지)
  async function press(w, sel, pause = 380) {
    await settle(w);
    if (!(await reachable(w, sel))) return false;
    const on = await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});return document.activeElement===b;})()`);
    if (!on) return false;
    await key(w, 'Return');
    await wait(pause);
    return true;
  }
  const combo = async (w, keyCode, modifiers) => { w.win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); w.win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await wait(260); };
  // 오른쪽 클릭: 그 줄의 가운데에 실제 마우스 사건을 보낸다
  // 사무실을 3D로 볼 때는 발치의 줄이 「다른 메뉴」 안에 접혀 있다. 사람처럼 먼저 편다
  async function openTools(w) {
    const shut = await w.js("(()=>{const b=document.querySelector('#portal-entry [data-room=\"solio-more\"] .of-tools');return !!b&&!b.closest('[hidden]')&&b.getClientRects().length>0&&b.getAttribute('aria-expanded')!=='true';})()");
    if (shut) await press(w, '#portal-entry [data-room="solio-more"] .of-tools');
  }
  async function rightClick(w, sel, { far = false } = {}) {
    await settle(w);
    const at = await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return null;b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();return {x:Math.round(${far ? 'r.right-8' : 'r.left+r.width/2'}),y:Math.round(${far ? 'r.bottom-6' : 'r.top+r.height/2'})};})()`);
    if (!at) return null;
    for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) w.win.webContents.sendInputEvent({ type, x: at.x, y: at.y, button: 'right', clickCount: 1 });
    await wait(320);
    return at;
  }
  // 머리와 두 칸의 자리: 탭의 밑선이 머리 선에 앉고, 목록은 그 선 아래에서 시작하며, 상태줄이 창 아래에 붙고, 어디도 가로로 넘치지 않는다
  const geo = w => w.js(`(()=>{const q=s=>document.querySelector(s),box=e=>{if(!e||!e.getClientRects().length)return null;const r=e.getBoundingClientRect();return {l:Math.round(r.left*10)/10,t:Math.round(r.top*10)/10,r:Math.round(r.right*10)/10,b:Math.round(r.bottom*10)/10};};
    const touch=(a,b)=>!!a&&!!b&&a.l<b.r&&b.l<a.r&&a.t<b.b&&b.t<a.b;const tl=q(${JSON.stringify(ROOT)});
    const cur=q('#portal-entry .places .place[aria-current="page"]'),tabs=[...document.querySelectorAll('#portal-entry .places .place')].map(box),win=box(q('#portal-entry .portal-window-actions')),name=box(q('#portal-entry .here-name')),line=box(q('#portal-entry .place-line'));
    const list=tl?.querySelector('.tl-list'),pane=tl?.querySelector('.tl-detail'),say=box(tl?.querySelector('.t-say')),orb=box(q('#portal-entry .here-orb'));
    return {line,cur:box(cur),tabs,win,name,orb,say,tl:box(tl),list:box(list),pane:box(pane),foot:box(tl?.querySelector('.tl-foot')),W:innerWidth,H:innerHeight,vw:Math.round(visualViewport.width),doc:document.documentElement.scrollWidth,
      hitWin:tabs.some(t=>touch(t,win)),hitName:tabs.some(t=>touch(t,name)),listOver:list?list.scrollWidth-list.clientWidth:0,paneOver:pane?pane.scrollWidth-pane.clientWidth:0,listScroll:list?list.scrollHeight>list.clientHeight+1:false,paneScroll:pane?pane.scrollHeight>pane.clientHeight+1:false,
      tight:[...document.querySelectorAll('#portal-entry .places .place')].some(b=>{const r=document.createRange();r.selectNodeContents(b);return r.getBoundingClientRect().width>b.getBoundingClientRect().width+1;})};})()`);
  const headOk = g => !!g.line && !!g.cur && Math.abs(g.cur.b - g.line.t) <= 1.5 && !g.hitWin && !g.hitName && g.doc <= g.W;
  // 상태줄에서 잘린 글과 단추. 없으면 빈 목록이다
  const footCut = w => w.js(`(()=>{const f=document.querySelector(${JSON.stringify(ROOT + ' .tl-foot')});if(!f||f.hidden)return ['상태줄 없음'];
    const out=[...f.querySelectorAll('.f-l,.f-l>span,button')].filter(e=>e.getClientRects().length&&e.clientWidth>0&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)).map(e=>e.className+' '+e.textContent);
    if(f.scrollWidth>f.clientWidth+1||f.scrollHeight>f.clientHeight+1)out.push('상태줄');return out;})()`);
  const footCuts = async w => { const out = {}; for (const [W, Hh] of WIDTHS) { await resize(w, W, Hh); await settle(w); out[W] = await footCut(w); } await resize(w, 1440, 940); await settle(w); return out; };
  const whole = cuts => Object.values(cuts).every(v => Array.isArray(v) && !v.length);
  // 회차가 끝날 때까지 기다린다(줄마다 0.55초)
  const idle = w => poll(() => look(w), v => v.phase === 'idle', { timeout: 40000, every: 150, hold: 300 });
  const callsOf = async (w, re) => (await w.js('window.__orbFixture.calls()')).filter(c => re.test(c));

  // 매일 점검은 정한 시각이 지났고 오늘 몫이 아직이면 들어오자마자 저절로 돈다. 그래서 창마다 그 값을 넣어 둔다.
  // later: 사람이 누르는 흐름(세 시간 뒤의 정각, 어제 밤에 이미 돌았다). due: 저절로 도는 흐름(오늘 0시, 그제 처음 본 PC). fresh: 한 번도 돌지 않은 첫날
  const TODAY_KEY = 'synk.solio.today.' + ACCOUNT, SEEN_KEY = 'synk.solio.today.seen.' + ACCOUNT, FIRST_KEY = 'synk.solio.firstrun.' + ACCOUNT;
  // 다음 정한 시각이 한 시간 안이면 앱은 지난 몫을 돌리지 않고 기다린다. 그래서 밤 11시대에 도는 확인은 자정이 아니라 밤 10시 몫으로 본다
  const dueTime = () => new Date().getHours() === 23 ? ['22:00', '밤 10시'] : ['00:00', '새벽 12시'];
  function schedSeed(kind) {
    const t = Date.now(), since = t - 2 * D;
    if (kind === 'due') return { v: 2, on: true, time: dueTime()[0], since, picked: true };
    // 예전 판에서 9시로 쓰던 계정: 밤 11시로 옮길지 상태줄이 한 번 묻는다. 오늘 몫은 이미 돌았다
    if (kind === 'ask') return { v: 1, on: true, time: '09:00', since, last: { startedAt: t - 20e3, doneAt: t - 10e3, auto: false } };
    const later = new Date(t + 3 * H), hhmm = pad2(later.getHours()) + ':00';
    if (kind === 'fresh') return { v: 2, on: true, time: hhmm, since: t - MIN, picked: true };
    return { v: 2, on: true, time: hhmm, since, picked: true, last: { startedAt: t - 2 * H, doneAt: t - 2 * H + 20e3, auto: true } };
  }
  async function enter(config, { shortform = false, community = false, calm = false, sched = 'later', firstrun = false, seen = SEEN_OK } = {}) {
    const w = await open({ width: 1440, height: 940, shortform, community, calm, audit: true });
    // 창마다 새 저장소다. 한 번 불러와 그 자리의 저장소에 넣고, boot가 다시 불러온다
    await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    await w.js(`(()=>{localStorage.setItem(${JSON.stringify(TODAY_KEY)},${JSON.stringify(JSON.stringify(schedSeed(sched)))});return true;})()`);
    if (sched === 'later') await w.js(`(()=>{localStorage.setItem(${JSON.stringify(SEEN_KEY)},${JSON.stringify(JSON.stringify({ v: 1, rows: seen }))});return true;})()`);
    await boot(w, config, { fold: true });
    if (firstrun) await w.js(`(()=>{localStorage.removeItem(${JSON.stringify(FIRST_KEY)});return true;})()`);
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    const a = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    return { w, ok: a.ok, state: a.state };
  }
  async function day(name, opts = {}) {
    const d = DAYS[name], r = await enter(d.config, { ...(d.seen ? { seen: d.seen } : {}), ...opts });
    await r.w.js('window.__orbFixture.setPc(' + JSON.stringify(d.pc) + ')');
    const v = await poll(() => look(r.w), x => x.today && !/모으는 중/.test(x.head[1]) && !/지금까지/.test(x.head[1]), { timeout: 15000, every: 120, hold: 500 });
    return { ...r, v };
  }

  /* ── 1. 보통 날: 목록과 자세히, J와 K, 문의 두 건 끝내기와 되돌리기, 이번 주, 괜찮은 것, 오른쪽 클릭, 점검 ── */
  if (part('usual')) {
    const { w, ok, v: b0, state } = await day('usual');
    check('today the signed-in member lands on 오늘: three places in the head with 오늘 current, the list beside the detail, one yellow button', ok && b0.today && b0.prog === 'oneclick'
      && JSON.stringify(b0.places) === JSON.stringify(['oneclick*', 'more', 'setup']) && b0.seg === 0 && !b0.oldMore && b0.head[0] === '오늘 직접 하실 일은' && /가지입니다\.$/.test(b0.head[1]) && b0.rows.length >= 3 && !!b0.detail && b0.yellow.length === 1, { state, b0 });
    const g0 = await geo(w);
    check('today at 1440 the current tab sits on the head line, the list starts under it, the status bar stands at the bottom and nothing runs sideways',
      headOk(g0) && Math.abs(g0.tl.t - g0.line.b) <= 1.5 && Math.abs(g0.foot.b - g0.H) <= 1 && g0.listOver <= 0 && g0.paneOver <= 0 && g0.list.r <= g0.pane.l + 1, g0);
    await shots(w, 'usual');
    // 창을 줄여 가도 제목이 잘리지 않는다. 860px까지는 한 칸이고 그 위는 두 칸이며, 한 칸에서는 목록의 오른쪽 끝이 점검 단추와 같은 세로줄이다
    const fold = {};
    for (const [W, Hh] of WIDTHS) {
      await resize(w, W, Hh); await settle(w);
      fold[W] = await w.js(`(()=>{const tl=document.querySelector(${JSON.stringify(ROOT)}),vis=e=>!!e&&!!e.getClientRects().length,list=tl.querySelector('.tl-list'),go=tl.querySelector('.f-go');
        const end=list.getBoundingClientRect().left+list.clientLeft+list.clientWidth-parseFloat(getComputedStyle(list).paddingRight);
        return {cols:vis(tl.querySelector('.tl-detail'))?2:1,cut:[...tl.querySelectorAll('.t-t')].filter(e=>vis(e)&&e.scrollHeight>e.clientHeight+1).map(e=>e.textContent),side:list.scrollWidth-list.clientWidth,off:Math.round(Math.abs(go.getBoundingClientRect().right-end))};})()`);
    }
    await resize(w, 1440, 940); await settle(w);
    check('today from 1440 down to 390 no title is cut and the list never runs sideways: one column up to 860 with the list ending where the check button ends, two columns above it',
      WIDTHS.every(([W]) => fold[W].cols === (W > 860 ? 2 : 1) && !fold[W].cut.length && fold[W].side <= 0 && (W > 860 || fold[W].off <= 1)), fold);

    // J와 K, 위아래 화살표로 고른 줄을 옮기면 자세히가 함께 바뀐다
    await w.js('(()=>{document.activeElement?.blur?.();return true;})()');
    // 바쁜 PC에서는 누른 글자가 조금 늦게 닿는다. 다음 글자를 보내기 전에 고른 줄이 옮겨 갔는지 본다(글자가 사라졌다면 2초 뒤에 걸린다)
    const step = async (k, at) => { await key(w, k); return poll(() => look(w), v => v.sel === b0.rows[at]?.id, { timeout: 2000, every: 60, hold: 0 }); };
    const j1 = await step('J', 1), j2 = await step('Down', 2);
    await step('K', 1);
    const j3 = await step('Up', 0);
    check('today J, K and the arrows move the chosen row and the detail follows', b0.rows[0].sel && j1.sel === b0.rows[1].id && j2.sel === b0.rows[2].id && j3.sel === b0.rows[0].id && j1.detail?.h !== b0.detail.h && j3.detail?.h === b0.detail.h,
      { first: b0.sel, j1: j1.sel, j2: j2.sel, j3: j3.sel, heads: [b0.detail?.h, j1.detail?.h, j2.detail?.h] });

    // 문의 묶음: Ctrl Enter가 노란 단추를 누른다. 초안을 쓴 뒤 「보냈어요」로 끝내면 다음 문의가 펼쳐지고 되돌리기가 선다
    await combo(w, 'Return', ['control']);
    const m1 = await poll(() => look(w), v => !!v.detail?.note && v.detail.note !== b0.detail.note, { timeout: 4000 });
    await wait(900);
    const askBefore = m1.detail?.who, asksBefore = m1.detail?.asks?.length;
    const sentId = m1.detail?.btns.find(b => b.text === '보냈어요')?.id;
    const sp = !!sentId && await press(w, C(sentId));
    const m2 = await poll(() => look(w), v => !!v.toast && v.detail?.who !== askBefore, { timeout: 4000 });
    check('today Ctrl Enter presses the yellow button of the reply card, and 보냈어요 ends that 문의, opens the next one and offers 되돌리기',
      m1.detail?.kind === 'reply' && asksBefore === 1 && sp && m2.detail?.who !== askBefore && /되돌리기/.test(m2.toast), { before: b0.detail, m1: m1.detail, m2: m2.detail, toast: m2.toast });
    await capture(w, 'today-toast-1440');
    const up = await press(w, C('undo'));
    const m3 = await poll(() => look(w), v => !v.toast && (v.detail?.asks?.length || 0) === asksBefore, { timeout: 4000 });
    check('today 되돌리기 brings the 문의 back', up && m3.rows.some(r => r.id === 'queue:replies' && /2건/.test(r.title)), { rows: m3.rows, detail: m3.detail });

    // 초안과 확인할 줄이 함께 선 카드
    await press(w, C('row:ops:sales-balance-qa-park'));
    const bl = await look(w), blRow = bl.rows.find(r => r.id === 'ops:sales-balance-qa-park');
    check('today the 잔금 row says what to do and how much, and the detail shows the sums as a table with what was checked below the buttons', blRow?.title === '박지훈님께 잔금 안내하기' && blRow.meta === '450,000원' && !/건번호/.test(blRow.line)
      && JSON.stringify(bl.detail?.table) === JSON.stringify(['확정한 견적', '받은 돈', '받을 돈']) && JSON.stringify(bl.detail.values) === JSON.stringify(['600,000원', '150,000원', '450,000원']) && bl.detail.facts.includes('건번호 A03'), { blRow, detail: bl.detail });
    check('today results that ask for nothing never stand as rows, and every row is named as a thing to do', !bl.rows.some(r => /sales-balance-qa-jung|shop-faq/.test(r.id)) && bl.rows.every(r => /기$/.test(r.title)), bl.rows.map(r => r.title));
    await shots(w, 'card', { sizes: [[1440, 940], [960, 680], [390, 844]] });
    // 가게 업무의 고르기는 본체에 적히고 그 줄이 빠진다
    const DEL = 'ops:pack-delivery-qa-lee';
    await press(w, C('row:' + DEL));
    const d1 = await look(w);
    check('today the 납품 detail lists the files with their sizes and shows the message that will go with them', d1.detail?.table.length === 3 && d1.detail.values[1] === '3.3MB' && d1.detail.boxes.includes('문안 미리보기') && !/0a1b2c/.test(JSON.stringify(d1.detail)), d1.detail);
    await shots(w, 'delivery', { light: false, sizes: [[1440, 940]] });
    const chId = d1.detail?.btns.find(b => b.text === '고객과 최종본 확인')?.id;
    const dp = !!chId && await press(w, C(chId));
    const d2 = await poll(() => look(w), v => !v.rows.some(r => r.id === DEL), { timeout: 4000 });
    check('today a 가게 업무 choice is written once and the row leaves the list with the next one chosen', d1.sel === DEL && dp && !d2.rows.some(r => r.id === DEL) && !!d2.sel && (await callsOf(w, /^ops-run:.*choose/)).length === 1,
      { d1: d1.detail, d2: d2.rows.map(r => r.id), sel: d2.sel, calls: await callsOf(w, /^ops-run/) });

    // 이번 주 안에 할 일은 접혀 있고 누르면 펼친다
    const w0 = await look(w), wp = await press(w, C('week')), w1 = await look(w);
    check('today 「이번 주 안에 할 일」 is folded at first and unfolds in place', w0.week?.open === false && wp && w1.week?.open === true && w1.rows.length > w0.rows.length, { w0: w0.week, w1: w1.week, rows: w1.rows.map(r => r.id) });
    // 맨 아래의 단추가 연 줄은 칸 밖에 숨지 않는다. 다 보이거나, 누른 단추가 맨 위에 와 있다(2026-12-15 마감 검사가 짚었다)
    // 숨은 창은 그림을 한 장 뜰 때만 부드러운 스크롤이 나아간다
    const seen = await poll(async () => { w.win.webContents.invalidate(); await w.win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }).catch(() => {}); return w.js(`(()=>{const l=document.querySelector('.tl-list')?.getBoundingClientRect(),u=document.querySelector('.tl-list [data-band="week"]')?.getBoundingClientRect(),b=document.querySelector('.tl-list [data-c="week"]')?.getBoundingClientRect();return l&&u&&b?{end:Math.round(u.bottom-l.bottom),top:Math.round(b.top-l.top)}:null})()`); },
      v => !!v && (v.end <= 0 || v.top <= 20), { timeout: 6000 });
    check('today the rows that unfold at the bottom of the list scroll into view', !!seen && seen.top >= 0 && (seen.end <= 0 || seen.top <= 20), seen);
    const ctRow = w1.rows.find(r => r.id.startsWith('collect:'));
    if (ctRow) await press(w, C('row:' + ctRow.id));
    const w2 = await look(w);
    check('today a contest that closes in three days stands there with its deadline, and its yellow button opens 모은 자료', !!ctRow && ctRow.meta === '3일 남음' && w2.detail?.table.includes('마감') && w2.yellow.length === 1 && w2.detail.btns[0]?.text === '모은 자료에서 보기', { ctRow, detail: w2.detail });
    // 둘째 단추는 공고 원문이다. 번호 둘만 솔리오 자리로 보내고, 본체가 연 결과 한 줄이 그 줄에 선다(본체가 출처 목록의 도메인일 때만 기본 브라우저로 연다, 12-16)
    const srcId = w2.detail?.btns.find(b => b.text === '원문 열기')?.id;
    const srcPressed = !!srcId && await press(w, C(srcId));
    const w3 = await poll(() => look(w), v => /브라우저에서 열었습니다/.test(v.detail?.note || ''), { timeout: 4000 });
    const opens = await callsOf(w, /^office-feature-action:contests:open:/);
    check('today the second button of the contest row, 원문 열기, sends only the two numbers and the row says it opened', JSON.stringify(w2.detail?.btns.map(b => b.text)) === JSON.stringify(['모은 자료에서 보기', '원문 열기', '이번 공고는 넘기기']) && srcPressed &&
      JSON.stringify(opens) === JSON.stringify(['office-feature-action:contests:open:' + JSON.stringify({ readId: CT_READ, contestId: CT_ID })]) && w3.rows.some(r => r.id === ctRow?.id) && /브라우저에서 열었습니다/.test(w3.detail?.note || ''), { btns: w2.detail?.btns, opens, note: w3.detail?.note });
    await shots(w, 'week', { sizes: [[1440, 940], [960, 680]] });
    // 만들어 둔 파일은 그 자리에서 업무 폴더에 저장하고, 저장한 폴더 이름을 그 줄이 말한다
    const work = w1.rows.find(r => r.id === 'ops:work-0');
    if (work) await press(w, C('row:ops:work-0'));
    const k0 = await look(w), makeId = k0.detail?.btns.find(b => b.text === '자료 저장')?.id;
    await shots(w, 'work', { light: false, sizes: [[1440, 940]] });
    const kp = !!makeId && await press(w, C(makeId));
    const k1 = await poll(() => look(w), v => /저장했습니다/.test(v.detail?.note || ''), { timeout: 4000 });
    check('today 자료 저장 writes the prepared files once and the row says the folder', work?.title === '거래처별 발주서 저장하기' && k0.detail?.boxes.includes('저장할 내용') && kp && /폴더에 저장했습니다/.test(k1.detail?.note || '') && k1.rows.some(r => r.id === 'ops:work-0') && (await callsOf(w, /^ops-run:.*export/)).length === 1,
      { row: work, k0: k0.detail, note: k1.detail?.note, calls: await callsOf(w, /^ops-run/) });

    // 괜찮은 것: 세기만 하던 줄을 누르면 네 묶음과 줄마다 판정 하나가 서고, 「열기」로 그 방에 갔다가 「오늘」로 돌아온다
    const fp = await press(w, C('fine'));
    const f1 = await look(w);
    check('today 「괜찮은 것」 opens the list of checks with one verdict each and an 열기 for the rooms', fp && f1.detail?.kind === 'fine' && f1.sel === 'fine' && f1.detail.groups.length >= 3 && f1.detail.opens.length >= 3, f1.detail);
    await shots(w, 'fine');
    const opened = f1.detail?.opens[0];
    const op = !!opened && await press(w, C(opened));
    const f2 = await poll(() => look(w), v => !v.today && !!v.subnav, { timeout: 4000 });
    const bp = await press(w, BACK);
    const f3 = await poll(() => look(w), v => v.today, { timeout: 4000 });
    check('today 열기 goes to that room under the 「오늘」 back button and comes back to the same place on 오늘', op && f2.subnav?.back === '오늘' && f2.places[0] === 'oneclick*' && bp && f3.today && f3.sel === 'fine', { opened, subnav: f2.subnav, places: f2.places, back: { sel: f3.sel, focus: f3.focus } });

    // 오른쪽 클릭 메뉴: 누른 자리에 서고 첫 줄에 초점이 가며, Esc로 닫으면 그 줄로 돌아온다. Shift F10도 같은 메뉴다
    const rowId = f3.rows[0]?.id, at = await rightClick(w, C('row:' + rowId));
    const c1 = await look(w);
    const place = await w.js(`(()=>{const m=document.querySelector(${JSON.stringify(ROOT + ' .tl-menu')}).getBoundingClientRect();return {l:Math.round(m.left),t:Math.round(m.top),r:Math.round(m.right),b:Math.round(m.bottom),W:innerWidth,H:innerHeight};})()`);
    check('today a right click on a row opens its menu at the pointer with the focus inside', !!at && Array.isArray(c1.menu) && c1.menu[0] === '자세히 열기' && /^menu-/.test(c1.focus?.c || '') && Math.abs(place.l - at.x) <= 4 && Math.abs(place.t - at.y) <= 4, { at, menu: c1.menu, focus: c1.focus, place });
    await capture(w, 'today-menu-1440');
    await key(w, 'Escape'); await wait(260);
    const c2 = await look(w);
    await combo(w, 'F10', ['shift']);
    const c3 = await look(w);
    await key(w, 'Escape'); await wait(200);
    check('today Esc closes the menu and returns the focus to the row, and Shift F10 opens the same menu', c2.menu === null && c2.focus?.c === 'row:' + rowId && JSON.stringify(c3.menu) === JSON.stringify(c1.menu), { c2: c2.focus, c3: c3.menu });

    // 점검: 상태줄의 단추로 돌고, 도는 동안 막대와 걸음 수가 서며, 목록은 그대로 쓴다
    // 끝나는 순간의 한 번짜리 움직임(data-just-done)이 언제 서고 언제 걷혔는지 적어 둔다
    await w.js(`(()=>{document.getElementById('orb-qa-still')?.remove();const tl=document.querySelector('#portal-entry [data-tl]'),log=window.__qaDone=[];new MutationObserver(()=>{const on=tl.dataset.justDone==='1';if((log.at(-1)?.on??false)===on)return;
      log.push({on,at:Math.round(performance.now()),names:on?[...new Set(tl.getAnimations({subtree:true}).map(a=>a.animationName).filter(Boolean))].sort():[]});}).observe(tl,{attributes:true,attributeFilter:['data-just-done']});return true;})()`);
    const s0 = await look(w), rp = await press(w, C('sweep'), 60);
    const r1 = await poll(() => look(w), v => v.phase === 'running' && v.foot?.bar, { timeout: 6000, every: 60, hold: 0 });
    await capture(w, 'today-running-1440', { moving: true });
    const r2 = await idle(w);
    check('today the status bar button runs the checks with a bar and the step count, the list stays usable, and the list comes back when it ends',
      rp && r1.phase === 'running' && /^점검 중 \d+ \/ \d+$/.test(r1.foot?.text || '') && r1.rows.length === s0.rows.length && r2.phase === 'idle' && /점검/.test(r2.foot?.btns.find(b => b.id === 'sweep')?.text || ''), { before: s0.foot, during: { foot: r1.foot, head: r1.head }, after: { foot: r2.foot, head: r2.head } });
    const dn = await poll(() => w.js('window.__qaDone.slice()'), v => v.length >= 2, { timeout: 3000, hold: 0 });
    // 0.72초 뒤에 걷히지만, 그사이 새로 온 자료로 목록을 다시 지으면 더 일찍 걷힌다(줄이 두 번 떠오르지 않게)
    check('today the moment the checks end the head unfolds and the rows rise once, and nothing is left of it afterwards',
      dn.length === 2 && dn[0].on && !dn[1].on && dn[0].names.includes('tlSay') && dn[0].names.includes('tlRow') && dn[1].at - dn[0].at <= 1500, { dn });

    // 좁은 창 390×844: 탭은 머리 아래 한 줄로 내려가고, 고른 일은 자리 전체를 덮는 판으로 열리며 「목록」으로 돌아온다
    await resize(w, 390, 844); await settle(w);
    const n0 = await look(w), ng = await geo(w);
    check('today at 390 the tabs stand in their own line under the name, the list fills the width and the detail waits', headOk(ng) && n0.narrow && !n0.open && !n0.detail && ng.list.r - ng.list.l >= 380 && ng.listOver <= 0 && !ng.tight, { g: ng, n0: { narrow: n0.narrow, open: n0.open } });
    const np = await press(w, C('row:' + n0.rows[0]?.id));
    const n1 = await look(w);
    check('today at 390 pressing a row opens it over the whole place with 목록 and the arrows', np && n1.open && !!n1.detail && n1.focus?.c === 'back', { open: n1.open, detail: n1.detail, focus: n1.focus });
    await capture(w, 'today-open-390');
    await key(w, 'Escape'); await wait(260);
    const n2 = await look(w);
    check('today at 390 Esc closes it and the focus returns to the row', !n2.open && n2.focus?.c === 'row:' + n0.rows[0]?.id, { focus: n2.focus });
    await resize(w, 1440, 940);
    w.win.destroy();
  }

  /* ── 2. 일이 많은 날: 목록이 길어도 칸마다 따로 스크롤하고 상태줄은 제자리다 ── */
  if (part('full')) {
    const { w, ok, v } = await day('full');
    check('today a busy day lists everything once with no repeated row', ok && v.rows.length >= 6 && new Set(v.rows.map(r => r.id)).size === v.rows.length, { head: v.head, rows: v.rows });
    await shots(w, 'full');
    await resize(w, 960, 680); await settle(w);
    const g = await geo(w);
    await w.js(`(()=>{const l=document.querySelector(${JSON.stringify(ROOT + ' .tl-list')});l.scrollTop=l.scrollHeight;return true;})()`); await wait(300);
    const g2 = await geo(w);
    check('today at 960 a long list scrolls inside its own column while the head, the detail and the status bar stay put', headOk(g) && g.listScroll && g2.foot.t === g.foot.t && g2.pane.t === g.pane.t && g.listOver <= 0 && g.paneOver <= 0, { g, g2: { foot: g2.foot, pane: g2.pane } });
    await capture(w, 'today-full-960-bottom');
    // 맨 아래 줄의 아래 끝이나 좁은 창의 오른쪽 끝에서 열어도 메뉴가 방 안에 다 들어온다
    const menuBox = () => w.js(`(()=>{const r=e=>{const b=e.getBoundingClientRect();return {l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom)};};const m=document.querySelector(${JSON.stringify(ROOT + ' .tl-menu')});
      return m&&!m.hidden?{menu:r(m),room:r(document.querySelector(${JSON.stringify(ROOT)})),n:m.querySelectorAll('button').length,W:innerWidth,H:innerHeight}:null;})()`);
    const held = v => !!v && v.n >= 1 && v.menu.l >= v.room.l && v.menu.t >= v.room.t && v.menu.r <= Math.min(v.room.r, v.W) && v.menu.b <= Math.min(v.room.b, v.H);
    const lastRow = (await look(w)).rows.at(-1)?.id;
    const a1 = await rightClick(w, C('row:' + lastRow), { far: true }), m1 = await menuBox();
    await capture(w, 'today-menu-bottom-960');
    await key(w, 'Escape'); await wait(240);
    await resize(w, 390, 844); await settle(w);
    const a2 = await rightClick(w, C('row:' + lastRow), { far: true }), m2 = await menuBox();
    await capture(w, 'today-menu-edge-390');
    await key(w, 'Escape'); await wait(240);
    check('today the right click menu stays whole inside the place at the bottom row and at the right edge of a narrow window', held(m1) && held(m2), { row: lastRow, at: [a1, a2], m1, m2 });
    // 저장소가 막힌 PC: 끝낸 일은 빠지고, 그 사실을 말하는 글이 어느 폭에서도 잘리지 않는다
    await resize(w, 1440, 940); await press(w, C('row:queue:replies'));
    await w.js("(()=>{Storage.prototype.setItem=function(){throw new Error('full');};return true;})()");
    const b1 = await look(w), sent = b1.detail?.btns.find(b => b.text === '보냈어요')?.id, sp = sent ? await press(w, C(sent)) : false;
    const b2 = await poll(() => look(w), x => /남기지 못했습니다/.test(x.foot?.text || ''), { timeout: 3000, hold: 0 }), sc = await footCuts(w);
    check('today when the PC cannot store the end mark the row still leaves and the status bar says so, whole at every width', sp && /이 PC에 남기지 못했습니다/.test(b2.foot?.text || '') && whole(sc), { sent, foot: b2.foot, sc });
    w.win.destroy();
  }

  /* ── 3. 다 끝난 날 ── */
  if (part('done')) {
    const { w, ok, v } = await day('done');
    check('today a finished day says so, names the next check and shows the checks that are fine', ok && v.head.join(' ') === '오늘 할 일은 다 끝났습니다.' && /다시 점검하고/.test(v.sub) && v.rows.length === 0 && v.sel === 'fine' && v.detail?.kind === 'fine' && v.yellow.length === 1 && v.yellow[0] === 'sweep', v);
    await shots(w, 'done');
    // 이런 날 점검을 누르면 오른쪽 칸에 단계 목록이 선다. 금방 지나가므로 선 순간마다 이름의 자리를 적어 두고, 끝난 단계도 체크와 이름이 줄 맨 앞에 서는지 본다
    await w.js(`(()=>{const host=document.querySelector('${ROOT}');window.__steps=[];new MutationObserver(()=>{for(const li of host.querySelectorAll('.d-run li'))window.__steps.push([li.className,Math.round(li.querySelector('span').getBoundingClientRect().x-li.getBoundingClientRect().x)]);}).observe(host,{childList:true,subtree:true});return true;})()`);
    await press(w, C('sweep'));
    await idle(w);
    const steps = await w.js('window.__steps');
    check('today the steps of a check line up at the start of their rows, done or not', steps.some(x => x[0] === 'on') && steps.every(x => x[1] === 22), [...new Set(steps.map(x => x.join(' ')))]);
    // 좁은 창에서 괜찮은 것을 열면 앞뒤로 갈 일이 없으니 그 단추 둘은 쉰다
    await resize(w, 390, 844); await settle(w);
    await press(w, C('fine'));
    const s1 = await look(w), arrows = await w.js(`['prev','next'].map(id=>document.querySelector(${JSON.stringify(ROOT)}+' [data-c="'+id+'"]')?.disabled)`);
    check('today at 390 the list of fine checks on a finished day opens with both arrows resting', s1.open && s1.detail?.kind === 'fine' && JSON.stringify(arrows) === '[true,true]', { open: s1.open, kind: s1.detail?.kind, arrows });
    await capture(w, 'today-done-fine-390');
    w.win.destroy();
  }

  /* ── 4. 첫날: 내 가게 정보 네 칸을 그 자리에서 적고, 적는 대로 미리 보기가 바뀌며, 저장하면 다음 일이 열린다 ── */
  if (part('first')) {
    const { w, ok, v } = await day('first', { sched: 'fresh', firstrun: true });
    check('today the first day greets with a few things to set up and opens the four fields in place', ok && v.head[0] === '반갑습니다.' && /만 해 두세요\.$/.test(v.head[1]) && v.bands.includes('setup') && v.detail?.kind === 'form' && v.rows[0]?.id === 'setup:canon', v);
    await shots(w, 'first');
    const type = async (field, text) => { await w.js(`(()=>{const i=document.querySelector(${JSON.stringify(ROOT)}+' [data-field="${field}"]');i.focus();return document.activeElement===i;})()`); w.win.webContents.insertText(text); await wait(220); };
    await type('oneLiner', '망원동 1인 도자기 공방');
    await type('products', '머그, 접시');
    const t1 = await look(w);
    check('today what is typed shows at once in the reply preview and the focus stays in the field', t1.detail?.pre.includes('망원동 1인 도자기 공방') && t1.detail.pre.includes('머그, 접시') && t1.focus?.field === 'products', { pre: t1.detail?.pre, focus: t1.focus });
    await shots(w, 'first-typed', { light: false });
    await w.js(`(()=>{document.querySelector(${JSON.stringify(ROOT)}+' [data-field="products"]').focus();return true;})()`);
    await combo(w, 'Return', ['control']);
    const t2 = await poll(() => look(w), x => x.today && !x.rows.some(r => r.id === 'setup:canon'), { timeout: 5000 });
    check('today Ctrl Enter saves the four fields, the row leaves and the next thing opens', !t2.rows.some(r => r.id === 'setup:canon') && !!t2.sel && (await callsOf(w, /^canon-save$/)).length === 1, { rows: t2.rows.map(r => r.id), sel: t2.sel, toast: t2.toast, head: t2.head });
    // 업무 폴더 고르기는 그 자리에서 잇는다
    const fRow = t2.rows.find(r => r.id === 'setup:ops-folder');
    if (fRow) await press(w, C('row:' + fRow.id));
    const t3 = await look(w), cn = t3.detail?.btns.find(b => b.text === '폴더 고르기')?.id;
    const cp = !!cn && await press(w, C(cn));
    const t4 = await poll(() => look(w), x => !x.rows.some(r => r.id === 'setup:ops-folder'), { timeout: 5000 });
    check('today 폴더 고르기 connects the folder in place and the row leaves', !!fRow && cp && !t4.rows.some(r => r.id === 'setup:ops-folder') && (await callsOf(w, /^ops-run:.*connect/)).length === 1, { t3: t3.detail, rows: t4.rows.map(r => r.id) });
    // 처음 안내를 열었다가 Esc로 돌아온다
    const gRow = t4.rows.find(r => r.id === 'setup:firstrun');
    if (gRow) await press(w, C('row:' + gRow.id));
    const t5 = await look(w), sn = t5.detail?.btns.find(b => b.text === '처음 안내 시작하기')?.id;
    const gp = !!sn && await press(w, C(sn));
    const t6 = await poll(() => look(w), x => !x.today && !!x.subnav, { timeout: 4000 });
    await shots(w, 'firstrun', { sizes: [[1440, 940], [390, 844]] });
    await key(w, 'Escape'); await wait(400);
    const t7 = await poll(() => look(w), x => x.today, { timeout: 4000 });
    check('today 처음 안내 opens over 오늘 with its own back button and Esc returns to 오늘', !!gRow && gp && t6.subnav?.back === '오늘' && t6.subnav?.here === '처음 안내' && t7.today, { t6: t6.subnav, places: t6.places, focus: t7.focus });
    w.win.destroy();
  }

  /* ── 4-1. 웹에서 넣은 견적(2026-12-23): 본체가 넘긴 값이 첫 할 일의 빈 칸에 적혀 서고, 저장은 사람이 누른다 ── */
  if (part('web')) {
    const { w, ok } = await day('first', { sched: 'fresh', firstrun: true });
    const send = over => w.js('window.__orbFixture.desktopAction(' + JSON.stringify({ type: 'fill-store', quote: { industry: 'cake', product: '딸기 케이크 1호', price: 42000, quantity: 1, option: '레터링', extra: 3000, ...over } }) + ')');
    const four = () => w.js(`[...document.querySelectorAll(${JSON.stringify(ROOT + ' [data-field]')})].map(i=>i.value)`);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const PRICE = '딸기 케이크 1호 42,000원, 레터링 추가금 3,000원';
    // 빈 가격 칸에 커서만 두고 있어도 웹에서 온 값이 그 칸에 바로 보인다
    await press(w, C('row:setup:canon'));
    const held = await w.js(`(()=>{const i=document.querySelector(${JSON.stringify(ROOT + ' [data-field="pricing"]')});i?.focus();return !!i&&document.activeElement===i;})()`);
    await send({ product: '치즈 케이크 1호', price: 39000, option: '', extra: 0 });
    const f0 = await poll(four, x => !!x[2], { timeout: 4000 });
    check('today a quote also shows in the empty field that holds the cursor', held && f0[3] === '치즈 케이크 1호 39,000원', { held, f0 });
    // 다른 자리를 보고 있어도 오늘로 옮겨 적는다
    const away = await press(w, PLACE('setup'));
    await poll(() => look(w), v => !v.today && !!v.shop, { timeout: 4000 });
    await send();
    const v1 = await poll(() => look(w), x => x.today && !!x.detail?.pre.includes('케이크 공방'), { timeout: 5000 }), f1 = await four();
    check('today a quote typed on the web opens 오늘 with the empty store fields filled, and nothing is saved yet', ok && away && v1.sel === 'setup:canon' && v1.rows[0]?.line === '웹에서 적은 내용을 확인합니다.'
      && same(f1, ['케이크 공방', '', '딸기 케이크, 레터링', PRICE]) && !(await callsOf(w, /^canon-save$/)).length, { row: v1.rows[0], sel: v1.sel, lead: v1.detail?.lead, f1 });
    await shots(w, 'web');
    // 창의 가장 작은 크기에서도 「저장하기」는 밀지 않고 보인다
    await resize(w, 960, 680); await settle(w);
    const go = await w.js(`(()=>{const p=document.querySelector(${JSON.stringify(ROOT + ' .tl-detail')}),b=p?.querySelector('.d-btns .go'),f=document.querySelector(${JSON.stringify(ROOT + ' .tl-foot')});if(!b)return null;
      p.scrollTop=0;const r=b.getBoundingClientRect(),q=p.getBoundingClientRect();return {text:b.textContent,top:Math.round(r.top),bottom:Math.round(r.bottom),pane:Math.round(q.bottom),foot:f&&f.getClientRects().length?Math.round(f.getBoundingClientRect().top):innerHeight};})()`);
    check('today 저장하기 of the filled form is on the first view of the smallest window', !!go && go.bottom <= Math.min(go.pane, go.foot), go);
    await resize(w, 1440, 940); await settle(w);
    // 사람이 고친 칸은 웹에서 다시 넘어와도 그대로이고, 저장은 Ctrl Enter를 눌러야 간다
    await w.js(`(()=>{const i=document.querySelector(${JSON.stringify(ROOT + ' [data-field="targetCustomers"]')});i.focus();return document.activeElement===i;})()`);
    w.win.webContents.insertText('돌잔치 앞둔 부모'); await wait(220);
    await send({ product: '치즈 케이크 2호', price: 52000, option: '', extra: 0 });
    const f2 = await poll(four, x => /치즈/.test(x[2] || ''), { timeout: 4000 });
    check('today a second quote replaces only what came from the web and keeps what the person typed', same(f2, ['케이크 공방', '돌잔치 앞둔 부모', '치즈 케이크', '치즈 케이크 2호 52,000원']), f2);
    await w.js(`(()=>{document.querySelector(${JSON.stringify(ROOT + ' [data-field="targetCustomers"]')}).focus();return true;})()`);
    await combo(w, 'Return', ['control']);
    const v3 = await poll(() => look(w), x => x.today && !x.rows.some(r => r.id === 'setup:canon'), { timeout: 5000 });
    check('today the person saves the filled form once and the row leaves', !v3.rows.some(r => r.id === 'setup:canon') && (await callsOf(w, /^canon-save$/)).length === 1, { rows: v3.rows.map(r => r.id), toast: v3.toast });
    // 이미 적힌 가게 정보는 바꾸지 않고 한 줄로 알린다
    await send();
    const v4 = await poll(() => look(w), x => /그대로 두었습니다/.test(x.toast), { timeout: 4000 });
    check('today a quote for a store that is already written changes nothing and says so', /^가게 정보가 이미 채워져 있어 바꾸지 않고 그대로 두었습니다\.$/.test(v4.toast) && !v4.rows.some(r => r.id === 'setup:canon'), { toast: v4.toast, rows: v4.rows.map(r => r.id) });
    await shots(w, 'web-kept', { light: false, sizes: [[1440, 940]] });
    w.win.destroy();
  }

  /* ── 5. 자리 셋과 옛 길: 탭, Ctrl 1 2 3, 작은 탭, 사무실 발치의 줄, 펼침, 찾기 ── */
  if (part('places')) {
    const { w, ok, v: p0 } = await day('usual', { shortform: true, community: true, calm: true });
    const n = p0.count;
    const tp = await press(w, PLACE('setup'));
    const s1 = await poll(() => look(w), v => !v.today && !!v.shop, { timeout: 4000 });
    check('places 내 가게 opens its one page with no line under the head, and 오늘 keeps the count of things left', ok && tp && s1.places[2] === 'setup*' && s1.places[0] === 'oneclick:' + n && s1.names[0] === `오늘, 할 일 ${n}건` && !s1.subnav && s1.shop.head.join(' ') === '가게 일은 여기서 하고, 정보는 한 번만 적습니다.' && ['work', 'review'].every(k => s1.shop.secs.includes(k)) && s1.shop.more.includes('room:design-brand'), { places: s1.places, names: s1.names, subnav: s1.subnav, shop: s1.shop });
    check('places at 내 가게 the head line and the page do not touch', headOk(await geo(w)), await geo(w));
    // 판의 글은 머리의 구와 같은 왼쪽 선에서 시작하고(내 가게 판은 왼쪽 차례의 첫 줄, 방은 제목), 판과 거기서 연 방은 머리 선(방이면 「‹ 내 가게」 줄) 아래에서만 스크롤하며 막대는 얇은 줄이다.
    // 판의 막대는 오늘 목록과 같이 10px 자리에 4px 막대다
    await wait(700); await settle(w);
    const EDGE = room => `(()=>{const q=s=>document.querySelector('#portal-entry '+s),b=e=>e.getBoundingClientRect(),r=q('[data-room="${room}"]'),sn=q('[data-office-subnav]'),line=q('.place-line'),t=r.querySelector('.sh-nav > :first-child,.sdz-title'),on=sn&&!sn.hidden&&sn.getClientRects().length>0;
      return {title:t?Math.round(b(t).left):null,orb:Math.round(b(q('.here-orb')).left+b(q('.here-orb')).width/2-13.5),roomTop:Math.round(b(r).top),edge:Math.round(b(on?sn:line).bottom),bar:r.offsetWidth-r.clientWidth};})()`;
    const e1 = await w.js(EDGE('solio-shop'));
    check('places the 내 가게 page starts at the same left edge as the head and scrolls only under the head line with a thin bar', e1.title !== null && Math.abs(e1.title - e1.orb) <= 3 && e1.roomTop >= e1.edge - 1 && e1.bar <= 10, e1);
    await shots(w, 'setup');
    // 판에서 연 방은 「‹ 내 가게 | 그 방」 줄 아래에 서고, 「‹ 내 가게」는 판의 그 줄로 초점을 돌린다
    const br = await press(w, '#portal-entry [data-room="solio-shop"] [data-sh="room:design-brand"]');
    const s2 = await poll(() => look(w), v => v.prog === 'design-brand' && !!v.subnav, { timeout: 4000 });
    await wait(500); await settle(w);
    const e2 = await w.js(EDGE('solio-design'));
    check('places a room opened from the 내 가게 page stands under 「‹ 내 가게」 and starts at the head edge under that line', br && s2.subnav.back === '내 가게' && s2.subnav.here === '브랜드 키트' && s2.places[2] === 'setup*' && e2.title !== null && Math.abs(e2.title - e2.orb) <= 3 && e2.roomTop >= e2.edge - 1 && e2.bar <= 6, { subnav: s2.subnav, places: s2.places, e2 });
    await shots(w, 'setup-room');
    await press(w, BACK);
    const s3 = await poll(() => look(w), v => !!v.shop && v.focus?.sh === 'room:design-brand', { timeout: 4000 });
    check('places 「‹ 내 가게」 comes back to the page with the focus on the row that opened the room', !!s3.shop && s3.focus?.sh === 'room:design-brand' && !s3.subnav, { focus: s3.focus, subnav: s3.subnav });
    const bz = await press(w, '#portal-entry [data-room="solio-shop"] [data-sh="review"]');
    const s4 = await poll(() => look(w), v => v.prog === 'bizplan', { timeout: 4000 });
    check('places AI 심사 opens from the 내 가게 page under 「‹ 내 가게」', bz && s4.subnav?.back === '내 가게' && s4.subnav?.here === 'AI 심사' && s4.places[2] === 'setup*', { subnav: s4.subnav, places: s4.places });
    await shots(w, 'setup-bizplan');
    // 밝은 화면에서 AI 심사도 내 가게의 다른 방과 같은 밝은 바탕에 먹색 글이다. 테마를 되돌리면 검정으로 돌아온다
    const was = await themeOf(w), ground = () => w.js(`(()=>{const s=document.querySelector('#portal-entry .orb-stage'),h=document.querySelector('#portal-entry .room-bizplan .sbz-h');return {lobby:s.dataset.lobby||'',bg:getComputedStyle(s).backgroundColor,ink:h?getComputedStyle(h).color:''};})()`);
    await theme(w, 'day'); await wait(260);
    const g1 = await ground();
    await theme(w, was); await wait(260);
    const g2 = await ground();
    check('places in the light theme AI 심사 stands on the same light ground as the other rooms of 내 가게, and the dark theme brings it back', g1.lobby === 'oneclick' && g1.bg === 'rgb(244, 245, 247)' && g1.ink === 'rgb(17, 17, 19)' && g2.lobby === '' && g2.ink === 'rgb(243, 241, 236)', { g1, g2 });
    // Ctrl 2, Ctrl 1, Ctrl 3: 2는 사무실, 3은 AI 심사에서 눌러도 늘 내 가게 판이다
    await combo(w, '2', ['control']); const k2 = await poll(() => look(w), v => Array.isArray(v.more), { timeout: 3000 });
    await combo(w, '1', ['control']); const k1 = await poll(() => look(w), v => v.today, { timeout: 3000 });
    await combo(w, '3', ['control']); const k3 = await poll(() => look(w), v => !!v.shop, { timeout: 3000 });
    check('places Ctrl 1, 2, 3 go to the three places and 내 가게 always opens its page', k2.places[1] === 'more*' && k1.today && k1.places[0] === 'oneclick*' && !!k3.shop && k3.places[2] === 'setup*', { k2: k2.places, k1: k1.places, k3: [k3.prog, k3.places] });

    // 사무실 발치의 줄(옛 더 보기): 줄마다 이름과 설명. 열고 돌아오면 초점이 그 줄로 온다
    const mp = await press(w, PLACE('more'));
    await poll(() => look(w), v => Array.isArray(v.more), { timeout: 4000 }); await openTools(w);
    const m1 = await poll(() => look(w), v => v.more?.length > 0, { timeout: 4000 });
    check('places the rows under 사무실 are one plain list with every row under the hand', mp && JSON.stringify(m1.more) === JSON.stringify(['shortform', 'office', 'inbox', 'books', 'community', 'calm', 'settings', 'account', 'palette'].filter(k => m1.more.includes(k))) && ['shortform', 'office', 'inbox', 'community', 'calm', 'settings', 'palette'].every(k => m1.more.includes(k)) && !m1.more.includes('ops') && m1.yellow.length === 0, { more: m1.more, yellow: m1.yellow });
    await shots(w, 'more');
    const round = async (k, isOpen, how) => {
      await openTools(w); const p = await press(w, MORE(k));
      let o = false; for (let i = 0; i < 40 && !o; i++) { o = await isOpen(); if (!o) await wait(100); }
      const during = await look(w);
      if (how === 'back') await press(w, BACK); else { await key(w, 'Escape'); await wait(350); }
      const r = await poll(() => look(w), v => Array.isArray(v.more), { timeout: 4000 });
      check(`places 더 보기 › ${k} opens and comes back to its row`, p && o && Array.isArray(r.more) && (r.focus?.act === 'more' && r.focus?.arg === k || r.focus?.c === 'more'), { p, o, during: { prog: during.prog, places: during.places, subnav: during.subnav }, more: !!r.more, focus: r.focus });
    };
    const vis = sel => w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});return !!b&&!b.closest('[hidden],[inert]')&&b.getClientRects().length>0&&getComputedStyle(b).visibility!=='hidden';})()`);
    const dlg = re => w.js(`(()=>{const d=[...document.querySelectorAll('dialog')].find(x=>x.open&&${re}.test(x.getAttribute('aria-label')||x.textContent||''));return !!d;})()`);
    await round('shortform', () => dlg('/숏폼/'), 'esc');
    await round('office', () => vis('#portal-entry [data-room="solio-office"]'), 'back');
    await round('inbox', () => vis('#portal-entry [data-room="solio-inbox"]'), 'esc');
    await round('community', () => w.js("(()=>'community' in document.querySelector('#portal-entry .orb-stage').dataset)()"), 'esc');
    await round('settings', () => vis('#portal-entry [data-room="settings"]'), 'esc');
    await round('palette', async () => (await look(w)).palette, 'esc');
    await openTools(w); const cp = await press(w, MORE('calm'));
    check('places 더 보기 › SYNK Calm opens its own window', cp && (await callsOf(w, /^openCalm$/)).length === 1, { cp });

    // 펼침: 「SOLIO」 이름을 누르면 같은 자리 셋이 서고 지금 자리를 말한다. 펼침이 선 동안 머리 탭은 쉰다
    await press(w, '#portal-entry .here-name');
    const f1 = await poll(() => look(w), v => v.fan && v.fanRooms.length > 0, { timeout: 3000 });
    check('places the 「SOLIO」 fan lists the same three places with the current one marked, and the head tabs step back', f1.fan && JSON.stringify(f1.fanRooms.map(r => r.split(':')[0])) === JSON.stringify(['oneclick', 'more', 'setup']) && !!f1.fanRooms.find(r => r.startsWith('more:'))?.endsWith('*') && f1.places.length === 0, { rooms: f1.fanRooms, places: f1.places });
    await shots(w, 'fan', { light: false });
    await key(w, 'Escape'); await wait(300);

    // 찾기: 옛 이름으로 쳐도 새 자리가 맨 위에 나온다
    const find = async text => {
      await combo(w, 'K', ['control']); await wait(150);
      w.win.webContents.insertText(text); await wait(320);
      const r = await w.js("(()=>{const h=document.querySelector('#portal-entry [data-command-palette]'),opts=[...h.querySelectorAll('[role=option]')];return {open:!h.hidden,labels:opts.map(o=>(o.querySelector('.cmdk-l')||{}).textContent||''),sections:[...new Set(opts.map(o=>(o.querySelector('.cmdk-s')||{}).textContent||''))]};})()");
      await key(w, 'Escape'); await wait(260); await settle(w);
      return r;
    };
    const FIND = [['점검실', '오늘'], ['일감', '오늘'], ['사무실', '사무실'], ['더 보기', '사무실'], ['내 AI 세팅', '내 가게'], ['디자인실', '내 가게'], ['정본', '내 가게 정보'], ['사업계획서', 'AI 심사'], ['가게 숏폼', '가게 숏폼'], ['가게 업무', '가게 업무'], ['사업 점검', '가게 업무'], ['새 견적', '새 견적'], ['가격표', '가격표']];
    const found = []; for (const [text, want] of FIND) { const r = await find(text); found.push([text, want, r.labels[0] || '', r.open]); }
    check('places the palette finds the new places under the old names', found.every(([, want, got, o]) => o && got === want), { found });
    await combo(w, 'K', ['control']); await wait(250); await capture(w, 'today-palette-1440'); await key(w, 'Escape'); await wait(200);
    w.win.destroy();
  }

  /* ── 5-2. 안쪽 방의 시작 자리: 머리(또는 작은 탭 줄) 바로 아래에서 시작하고 그 아래에서만 스크롤한다. 알림과 커뮤니티가 서면 뒤 방의 것은 아무것도 보이지 않는다 ── */
  if (part('rooms')) {
    const sample = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'tests', 'fixtures', 'sns-health-summary-v1.json'), 'utf8'));
    sample['만든때'] = iso(H); sample['숫자'] = { 게시: iso(2 * H), 팔로워: ymd(-1) };
    const { w, ok } = await enter({ ...DAYS.usual.config, health: { ok: true, available: true, summary: sample } }, { shortform: true, community: true, calm: true });
    await w.js('window.__orbFixture.setPc(' + JSON.stringify(pc(false)) + ')');
    await poll(() => look(w), x => x.today && x.rows.length > 0, { timeout: 15000, every: 120, hold: 500 });
    const was = await themeOf(w);
    // 위끝은 작은 탭 줄(없으면 머리 선)의 아래끝, 첫 글은 그 아래 처음 보이는 글의 위끝이다. 스크롤하는 칸이 그 위로 올라가 있으면 글이 머리 글과 겹친다
    const START = `(()=>{const q=s=>document.querySelector('#portal-entry '+s),shown=e=>{if(!e||e.closest('[hidden],[inert]')||!e.getClientRects().length)return false;const s=getComputedStyle(e);if(s.visibility==='hidden')return false;for(let a=e;a&&a.id!=='portal-entry';a=a.parentElement)if(Number(getComputedStyle(a).opacity)===0)return false;return true;};
      const bar=q('[data-office-subnav]'),line=q('.place-line'),edge=Math.round((shown(bar)?bar:line).getBoundingClientRect().bottom),head=q('.here'),app=q('[data-layer="app"]');
      const mine=e=>!head.contains(e)&&!bar.contains(e)&&e!==line,text=e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
      const els=[...app.querySelectorAll('*')].filter(e=>mine(e)&&shown(e)),words=els.filter(text).map(e=>({t:Math.round(e.getBoundingClientRect().top),h:e.getBoundingClientRect().height,w:e.getBoundingClientRect().width,say:e.textContent.trim().slice(0,24)})).filter(r=>r.h>4&&r.w>4).sort((a,b)=>a.t-b.t);
      const scrollers=els.filter(e=>/(auto|scroll)/.test(getComputedStyle(e).overflowY)&&e.scrollHeight>e.clientHeight+1).map(e=>({who:e.dataset.room||e.className.toString().slice(0,30),top:Math.round(e.getBoundingClientRect().top)}));
      const rooms=[...app.querySelectorAll(':scope > .room')].filter(shown).map(e=>e.dataset.room);
      return {edge,bar:shown(bar),first:words[0]||null,gap:words[0]?words[0].t-edge:null,scrollers,rooms,W:innerWidth,H:innerHeight};})()`;
    const starts = [];
    const stand = async (name, { light = false } = {}) => {
      for (const [W, Hh, quiet] of [...SIZES, [760, 680, true]]) {
        await resize(w, W, Hh); await settle(w);
        const s = await w.js(START);
        starts.push([name, W, s.gap, s.first?.say || '', s.scrollers.filter(x => x.top < s.edge - 1).map(x => x.who)]);
        if (quiet) continue;
        await capture(w, `today-room-${name}-${W}`);
        if (light && W === 1440) { await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `today-room-${name}-${W}-light`); await theme(w, was); await wait(260); await settle(w); }
      }
      await resize(w, 1440, 940); await settle(w);
    };
    // 협업 흐름은 이 모형 화면에 자료가 없어 열리지 않는다. 그 방의 자리는 업무 흐름 판의 제 시험(workflow-board)이 본다
    const INNER = [['pc', '내 PC 진단'], ['backup', '업무 백업'], ['subs', '구독과 정산'], ['health', 'SNS 상태'], ['office', 'AI 직원']], went = [];
    const viaPalette = async label => {
      await combo(w, 'K', ['control']); await wait(150);
      w.win.webContents.insertText(label); await wait(320);
      const top = await w.js("(document.querySelector('#portal-entry [data-command-palette] [role=option] .cmdk-l')||{}).textContent||''");
      await key(w, top === label ? 'Return' : 'Escape'); await wait(700);
      return top === label;
    };
    for (const [key_, label] of INNER) { const g = await viaPalette(label); went.push([key_, g, (await look(w)).prog]); if (g) await stand(key_, { light: key_ === 'subs' }); }
    check('places every inner room opens from the palette', ok && went.every(([k, g, p]) => g && (p === k || k === 'pc')), { went });
    // 곁방과 알림, 커뮤니티는 사무실 발치의 줄에서 연다
    for (const k of ['settings', 'account', 'inbox', 'community']) {
      await press(w, PLACE('more'));
      await poll(() => look(w), v => Array.isArray(v.more), { timeout: 4000 }); await openTools(w);
      const list = (await look(w)).more || [];
      if (!list.includes(k)) continue;
      await press(w, MORE(k)); await wait(500);
      await stand(k, { light: true });
      await key(w, 'Escape'); await wait(400);
    }
    check('places every inner room starts right under the head, without an empty band and without touching it', starts.length >= 24 && starts.every(([, , gap]) => gap !== null && gap >= 6 && gap <= 64), { off: starts.filter(([, , gap]) => gap === null || gap < 6 || gap > 64), all: starts.map(([n, W, gap]) => `${n} ${W} ${gap}`) });
    check('places no inner room scrolls up behind the head', starts.every(s => s[4].length === 0), { off: starts.filter(s => s[4].length) });
    // 방을 연 채 알림이나 커뮤니티를 열면 뒤 방의 줄(작은 탭, AI 도구 연결 상태)도 함께 숨는다
    // 판 2: 머리 아래 한 줄만은 남아 「‹ 구독과 정산 | 알림」처럼 돌아갈 곳을 말한다
    const behind = [], bars = [];
    // 찾기에서 알림의 줄 이름은 사무실 발치와 같은 「알림 모두 보기」이고, 연 방의 이름은 「알림」이다(사무실 설계 3-2절)
    for (const [k, find, label] of [['inbox', '알림 모두 보기', '알림'], ['community', '커뮤니티', '커뮤니티']]) {
      await viaPalette('구독과 정산');
      const g = await viaPalette(find);
      bars.push([k, label, (await look(w)).subnav]);
      for (const [W, Hh] of SIZES) {
        await resize(w, W, Hh); await settle(w);
        behind.push([k, W, g, await w.js(`(()=>{const own=document.querySelector('#portal-entry [data-room="solio-${k}"]'),head=document.querySelector('#portal-entry .here'),bar=document.querySelector('#portal-entry [data-office-subnav]'),app=document.querySelector('#portal-entry [data-layer="app"]');
          return [...app.querySelectorAll('*')].filter(e=>!own.contains(e)&&!head.contains(e)&&!bar.contains(e)&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&e.getBoundingClientRect().width>4&&e.getBoundingClientRect().height>4).map(e=>e.textContent.trim().slice(0,30));})()`)]);
      }
      await resize(w, 1440, 940); await settle(w);
      await capture(w, `today-room-${k}-over-subs-1440`);
      await key(w, 'Escape'); await wait(400);
    }
    check('places nothing of the room behind shows while 알림 or 커뮤니티 stands over it, only the line under the head that says where to go back', behind.every(([, , g, left]) => g && left.length === 0) && bars.every(([, label, s]) => s?.back === '구독과 정산' && s?.here === label), { off: behind.filter(([, , g, left]) => !g || left.length), bars });
    w.win.destroy();
  }

  /* ── 6. 자료 모으기 켜기와 「모은 자료」 구역: 보내는 내용을 그 자리에 펼친 뒤의 확인으로만 켠다 ── */
  if (part('collect')) {
    const offEngines = ['contests', 'market-demand', 'competitors', 'oss'].map(feature => ({ feature, state: 'off', reason: 'OFF', lastDoneAt: null, nextAt: null, note: null }));
    const SENT = ['한 줄 소개', '업종', '핵심 고객', '상품', '차별점', '하는 일과 쓰는 도구', '경쟁사 이름과 주소'];
    const collectOff = { ok: true, on: false, consent: { needed: true, fields: SENT }, provider: { last: null, reason: null }, engines: offEngines };
    const { w, ok } = await enter({ ...DAYS.done.config, collect: collectOff });
    await w.js('window.__orbFixture.setPc(' + JSON.stringify(pc(false)) + ')');
    const c0 = await poll(() => look(w), v => v.rows.some(r => r.id === 'setup:collect'), { timeout: 12000 });
    const before = (await callsOf(w, /^collect-act:on$/)).length;
    const fixId = c0.detail?.btns.find(b => b.go)?.id;
    const p1 = !!fixId && await press(w, C(fixId));
    const c1 = await poll(() => look(w), v => !!v.detail?.consent, { timeout: 4000, every: 80, hold: 0 });
    const okId = c1.detail?.btns.find(b => b.text === '이대로 켜기')?.id;
    check('today 켜기 first opens what will be sent in place and does not turn anything on', ok && c0.sel === 'setup:collect' && p1 && SENT.every(s => c1.detail?.consent.includes(s)) && !!okId && c1.yellow.length === 1 && (await callsOf(w, /^collect-act:on$/)).length === before, { c0: c0.detail, c1: c1.detail });
    await shots(w, 'collect-consent');
    const p2 = !!okId && await press(w, C(okId));
    const c2 = await poll(() => look(w), v => !v.rows.some(r => r.id === 'setup:collect'), { timeout: 5000 });
    check('today 이대로 켜기 turns the collectors on once and the row leaves', p2 && (await callsOf(w, /^collect-act:on$/)).length === before + 1 && !c2.rows.some(r => r.id === 'setup:collect'), { rows: c2.rows, toast: c2.toast, calls: await callsOf(w, /^collect-act/) });

    // 모은 자료 구역은 내 가게 정보 방 아래에 선다. 앱 문서는 넘치지 않게 막혀 있어, 구역 자신과 그 스크롤 칸의 넘침, 칸의 내용 오른쪽 끝을 넘는 하위 요소 수를 함께 잰다
    const tp = await press(w, PLACE('setup'));
    // 판 2부터 내 가게는 판 하나로 열리고, 모은 자료 구역은 판의 「찾은 것」 묶음에서 내 가게 정보 방으로 들어간다
    await poll(() => look(w), v => !!v.shop, { timeout: 4000 });
    const tc = await press(w, '#portal-entry [data-room="solio-shop"] [data-sh="collect"]');
    const SEC = '#portal-entry [data-collect]';
    const SPILL = `const spill=s=>{if(!s)return {selfOver:0,boxOver:0,out:0};let b=s.parentElement;
      while(b&&b!==document.body){const cs=getComputedStyle(b);if(/(auto|scroll|hidden)/.test(cs.overflowX+' '+cs.overflowY))break;b=b.parentElement;}
      b=b&&b!==document.body?b:document.documentElement;const r=b.getBoundingClientRect(),edge=r.left+b.clientLeft+b.clientWidth;
      const out=[...s.querySelectorAll('*')].filter(e=>e.getClientRects().length>0&&e.getBoundingClientRect().right>edge+1).length;
      return {selfOver:s.scrollWidth-s.clientWidth,boxOver:b.scrollWidth-b.clientWidth,out};};`;
    const COL = () => w.js(`(()=>{${SPILL}const s=document.querySelector(${JSON.stringify(SEC)}),vis=n=>!!n&&!n.hidden&&!n.closest('[hidden]')&&n.getClientRects().length>0;
      return {shown:vis(s),on:s?.querySelector('.sdz-col-line')?.dataset.on||'',line:s?.querySelector('.sdz-col-line')?.textContent||'',rows:s?[...s.querySelectorAll('.sdz-col-row')].map(r=>r.dataset.feature):[],
        toggle:s?.querySelector('.sdz-col-top button')?.textContent||'',bad:/[·—]|Claude\\s*Code/.test(s?.textContent||''),scrollW:document.documentElement.scrollWidth,innerW:innerWidth,...spill(s)};})()`);
    const k1 = await poll(COL, v => v.shown && v.rows.length === 4, { timeout: 5000, every: 100, hold: 0 });
    check('collect the 모은 자료 section under 내 가게 정보 shows the four collectors as on with 끄기 and no banned characters',
      tp && tc && k1.shown && k1.on === 'true' && JSON.stringify([...k1.rows].sort()) === JSON.stringify(['competitors', 'contests', 'market-demand', 'oss']) && k1.toggle === '끄기' && !k1.bad, { tp, tc, k1 });
    // 구역의 끄기, 다시 켜기, 나라 넣기를 실제로 누른다. 모형 본체는 계정 열쇠가 로그인한 계정과 다르면 거절하므로, 화면이 열쇠 없이 보내면 여기서 걸린다
    const SECV = () => w.js(`(()=>{const s=document.querySelector(${JSON.stringify(SEC)});return {note:s?.querySelector('.sdz-note')?.textContent||'',toggle:s?.querySelector('.sdz-col-top button')?.textContent||'',
      on:s?.querySelector('.sdz-col-line')?.dataset.on||'',consent:!!s?.querySelector('.sdz-col-consent'),picker:!!s?.querySelector('[data-field="collect-country"]')};})()`);
    const actsNow = () => callsOf(w, /^collect-act:/);
    const NO_GOOD = /하지 못했습니다|계정이 바뀌어/;
    let n0 = (await actsNow()).length;
    const offP = await press(w, `${SEC} [data-act="collect-off"]`);
    const s1 = await poll(SECV, v => v.toggle === '켜기' && v.note.startsWith('껐습니다.'), { timeout: 5000, every: 80, hold: 0 });
    const a1 = (await actsNow()).slice(n0);
    check('collect 끄기 sends the signed-in account key, turns the four collectors off and says so in one line',
      offP && s1.toggle === '켜기' && s1.on === 'false' && JSON.stringify(a1) === JSON.stringify(['collect-act:off']) && !NO_GOOD.test(s1.note), { offP, s1, a1 });
    n0 = (await actsNow()).length;
    const onP = await press(w, `${SEC} [data-act="collect-on"]`);
    const s2 = await poll(SECV, v => v.consent, { timeout: 4000, every: 80, hold: 0 });
    const okP = s2.consent && await press(w, `${SEC} [data-act="collect-confirm"]`);
    const s3 = await poll(SECV, v => v.toggle === '끄기' && v.note.startsWith('켰습니다.'), { timeout: 5000, every: 80, hold: 0 });
    const a2 = (await actsNow()).slice(n0);
    check('collect 켜기 opens what will be sent and 이대로 켜기 turns it back on with the same account key',
      onP && s2.consent && okP && s3.toggle === '끄기' && s3.on === 'true' && !s3.consent && JSON.stringify(a2) === JSON.stringify(['collect-act:on']) && !NO_GOOD.test(s3.note), { onP, s2, okP, s3, a2 });
    // 시장 수요가 나라를 기다리는 판을 세우고 나라를 넣는다. 고르기만으로는 넣지 않는다
    await w.js(`(()=>{const c=window.__orbFixture.collect();window.__orbFixture.setCollect({...c,country:null,engines:c.engines.map(e=>e.feature==='market-demand'?{...e,state:'blocked',reason:'NO_COUNTRY'}:e)});})()`);
    const s4 = await poll(SECV, v => v.picker, { timeout: 5000, every: 80, hold: 0 });
    n0 = (await actsNow()).length;
    await w.js(`(()=>{const sel=document.querySelector(${JSON.stringify(SEC + ' [data-field="collect-country"]')});if(!sel)return false;sel.value='KR';sel.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
    await wait(200);
    const pickOnly = (await actsNow()).slice(n0);
    const saveP = await press(w, `${SEC} [data-act="collect-country-save"]`);
    const s5 = await poll(SECV, v => !v.picker && v.note.startsWith('나라를 넣었습니다.'), { timeout: 5000, every: 80, hold: 0 });
    const a3 = (await actsNow()).slice(n0);
    check('collect the picked country goes in only on 넣기, with the account key, and the market row stops waiting for a country',
      s4.picker && pickOnly.length === 0 && saveP && !s5.picker && JSON.stringify(a3) === JSON.stringify(['collect-act:country']) && !NO_GOOD.test(s5.note), { s4, pickOnly, saveP, s5, a3 });
    // 공고 원문 열기의 결과 글은 누른 공고 줄 아래에 서고, 답이 오면 초점이 누른 단추로 돌아온다(판 2 최종 검수 F2).
    // 아래 캡처 세 장에도 그 줄 아래 결과 글이 함께 찍힌다
    const SRC = `${SEC} [data-act="collect-source"]`;
    const SRCV = () => w.js(`(()=>{const s=document.querySelector(${JSON.stringify(SEC)}),b=s?.querySelector('[data-act="collect-source"]'),say=s?.querySelector('.sdz-col-say');
      return {say:say?.textContent||'',under:!!say&&!!b&&say.closest('li')===b.closest('li'),top:[...(s?.querySelectorAll('.sdz-note')||[])].filter(n=>!n.closest('li')).map(n=>n.textContent),
        focus:!!b&&document.activeElement===b,busy:!!b?.disabled,headGap:getComputedStyle(s?.querySelector('[data-collect-title]')||document.body).scrollMarginTop};})()`);
    // 이 흐름의 사무실 판에는 공고가 없어 솔리오 자리에 공고 하나를 넣는다. 본체처럼 바뀜을 알리면 구역이 다시 읽는다
    await w.js('window.__orbFixture.setOffice(' + JSON.stringify(officeOf([], { seat: true })) + ')');
    await poll(() => w.js(`!!document.querySelector(${JSON.stringify(SRC)})`), v => v === true, { timeout: 5000, every: 80, hold: 0 });
    await scrollTo(w, SRC, 160); await wait(200);
    const o0 = (await callsOf(w, /^office-feature-action:contests:open:/)).length;
    const srcP = await press(w, SRC);
    const s6 = await poll(SRCV, v => v.say !== '' && !v.busy, { timeout: 5000, every: 80, hold: 0 });
    const a4 = (await callsOf(w, /^office-feature-action:contests:open:/)).slice(o0);
    check('collect 원문 열기 on a notice sends only the two numbers, says the result under that notice row, not above the section, and gives focus back to the button (the 모은 자료 title keeps clear of the top fade when scrolled to)',
      srcP && s6.under && /브라우저에서 열었습니다/.test(s6.say) && s6.top.length === 0 && s6.focus && !NO_GOOD.test(s6.say) && s6.headGap === '24px'
        && JSON.stringify(a4) === JSON.stringify(['office-feature-action:contests:open:' + JSON.stringify({ readId: CT_READ, contestId: CT_ID })]), { srcP, s6, a4 });
    // 경쟁사, 시장 수요, 오픈소스 줄의 원문 열기도 링크가 아니라 단추다. 그 기능의 번호만 솔리오 자리로 보내고 결과 글을 그 줄 아래에 둔다.
    // 솔리오 자리에 세 기능의 판을 넣는다(본체가 짓는 번호 꼴). 아래 캡처 세 장에도 네 줄의 단추가 함께 찍힌다
    const CM_READ = '20261215T010000Z-00000000-0000-4000-8000-0000000000ab', OS_READ = '20261215T020000Z-00000000-0000-4000-8000-0000000000ac';
    const seatMore = officeOf([], { seat: true });
    seatMore.features = { ...seatMore.features,
      competitors: { solio: { reads: [CM_READ], state: { unseen: [CM_READ] }, list: { rivals: [{ id: 'r1', name: '달빛 공방', pages: [{ id: 'p1', label: '머그 세트', url: 'https://rival-shop.example.kr/mug' }] }] },
        read: { readAt: new Date(Date.now() - 3600e3).toISOString(), changes: [{ owner: 'r1', page: 'p1', field: 'price', was: 32000, now: 28000 }], pages: [{ owner: 'r1', page: 'p1', finalUrl: 'https://rival-shop.example.kr/mug', status: 'ok' }] } } },
      'market-demand': { solio: { latest: { snapshot: { revision: 2, plan: { countries: ['KR'] }, rows: [{ country: 'KR', seriesId: 'buyers',
        evidence: { status: 'accepted', kind: 'demand', value: 120, unit: 'households', year: 2025, sourceUrl: 'https://data.worldbank.org/indicator/SP.POP.TOTL?locations=KR' } }] }, diff: { status: 'first' } } } },
      oss: { solio: { unseen: true, list: { hidden: [] }, read: { id: OS_READ, fit: [{ id: 'gh:kaji/ffmpeg-skill', name: 'kaji/ffmpeg-skill', url: 'https://github.com/kaji/ffmpeg-skill', where: '상품 영상에 자막을 붙이는 일' }] } } } };
    await w.js('window.__orbFixture.setOffice(' + JSON.stringify(seatMore) + ')');
    const OTHER = f => `${SEC} .sdz-col-row[data-feature="${f}"] [data-act="collect-source"]`, OTHERS = ['competitors', 'market-demand', 'oss'];
    await poll(() => w.js(`${JSON.stringify(OTHERS.map(OTHER))}.every(q=>!!document.querySelector(q))`), v => v === true, { timeout: 5000, every: 80, hold: 0 });
    const others = [];
    for (const f of OTHERS) {
      await scrollTo(w, OTHER(f), 160); await wait(150);
      const re = new RegExp('^office-feature-action:' + f + ':open:'), c0 = (await callsOf(w, re)).length;
      const p = await press(w, OTHER(f));
      const v = await poll(() => w.js(`(()=>{const b=document.querySelector(${JSON.stringify(OTHER(f))}),li=b?.closest('li');return {say:li?.querySelector('.sdz-col-say')?.textContent||'',busy:!!b?.disabled,focus:!!b&&document.activeElement===b};})()`),
        x => x.say !== '' && !x.busy, { timeout: 5000, every: 80, hold: 0 });
      others.push({ f, p, v, sent: (await callsOf(w, re)).slice(c0) });
    }
    const outside = await w.js(`document.querySelectorAll(${JSON.stringify(SEC + ' a')}).length`);
    const want = { competitors: { ref: CM_READ, index: 0 }, 'market-demand': { revision: 2, country: 'KR', seriesId: 'buyers' }, oss: { id: OS_READ, repo: 'gh:kaji/ffmpeg-skill' } };
    check('collect 원문 열기 on a competitor change, a market row and an open-source card sends only that feature\'s numbers to the solio seat, says the result under that row, gives focus back, and the section has no outside link',
      outside === 0 && others.length === 3 && others.every(o => o.p && /브라우저에서 열었습니다/.test(o.v.say) && o.v.focus && !NO_GOOD.test(o.v.say)
        && JSON.stringify(o.sent) === JSON.stringify(['office-feature-action:' + o.f + ':open:' + JSON.stringify(want[o.f])])), { outside, others });
    const wide = [];
    for (const [W, Hh] of SIZES) {
      await resize(w, W, Hh); await settle(w);
      await scrollTo(w, SEC, 24); await wait(250);
      const k = await COL(); wide.push([W, k.scrollW, k.innerW, k.selfOver, k.boxOver, k.out]);
      await capture(w, `today-collect-section-${W}`);
    }
    check('collect the 모은 자료 section has no sideways overflow at 1440, 960 and 390 (page, section, its scroll box and no child past the box edge)',
      wide.every(([, s, i, self, box, out]) => s <= i && self <= 0 && box <= 0 && out === 0), { wide });
    w.win.destroy();
  }

  /* ── 7. 매일 점검: 정한 시각이 지났고 오늘 몫이 아직이면 누르지 않아도 첫 읽기가 답한 뒤 저절로 돌고 읽기만 한다 ── */
  if (part('auto')) {
    const [, when] = dueTime(), { w, ok, state } = await enter(DAYS.done.config, { sched: 'due' });
    const s1 = await poll(() => look(w), v => v.phase === 'running', { timeout: 20000, every: 100, hold: 0 });
    const d = await idle(w);
    const saved = await w.js(`(()=>{try{return JSON.parse(localStorage.getItem(${JSON.stringify(TODAY_KEY)}));}catch{return null;}})()`);
    const calls = await w.js('window.__orbFixture.calls()');
    check('today the daily check runs by itself after the set time without a press, reads only, and the status bar says when it ran',
      ok && s1.phase === 'running' && d.phase === 'idle' && /저절로 점검했습니다/.test(d.foot?.text || '') && saved?.last?.auto === true && !calls.includes('backup-oneclick') && !calls.includes('collect-act:nudge'),
      { state, during: s1.foot, foot: d.foot, head: d.head, sub: d.sub, last: saved?.last || null, backup: calls.filter(c => c.startsWith('backup')) });
    await shots(w, 'auto', { sizes: [[1440, 940]] });
    // 상태줄의 「시각 바꾸기」는 설정의 「오늘 점검」 줄을 펼친 채 연다
    const ROW = '#portal-entry [data-room=settings] button.row[data-key="today"]';
    const tp = await press(w, C('time'));
    const row = await poll(() => w.js(`(()=>{const b=document.querySelector(${JSON.stringify(ROW)});let own='';
      for(let n=b?.nextElementSibling;n&&!n.matches('button.row');n=n.nextElementSibling)own+=' '+n.textContent;
      const all=(b?.textContent||'')+own;
      return {text:b?.textContent||'',expanded:b?.getAttribute('aria-expanded')||'',room:own,bad:/[·—]|Claude\\s*Code/.test(all)};})()`), v => v.expanded === 'true', { timeout: 4000 });
    const v1 = await look(w);
    // 판 2: 오늘에서 연 설정은 오늘 자리에 서고, 머리 아래 줄이 「‹ 오늘 | 설정」이다(연 곳으로 돌아간다, 설계 4-4)
    check('today 「시각 바꾸기」 opens the 오늘 점검 row of 설정 with the time, the last check, 매일 저절로 점검 and 시각 바꾸기 inside, under 「‹ 오늘 | 설정」',
      tp && row.expanded === 'true' && row.text.includes('매일 ' + when) && /마지막 점검 오늘/.test(row.text) && /매일 저절로 점검/.test(row.room) && /시각 바꾸기/.test(row.room) && !row.bad
        && v1.places[0] === 'oneclick*' && v1.subnav?.back === '오늘' && v1.subnav?.here === '설정', { tp, row, places: v1.places, subnav: v1.subnav });
    for (const [W, Hh] of [[1440, 940], [390, 844]]) { await resize(w, W, Hh); await settle(w); await scrollTo(w, ROW, 120); await wait(250); await capture(w, `today-settings-row-${W}`); }
    w.win.destroy();
    // 예전 판의 9시 계정: 상태줄이 옮길지 한 번 묻고, 어느 폭에서도 글과 단추 둘이 잘리지 않는다. 옮기면 밤 11시로 적고 묻기가 사라진다
    const q = await enter(DAYS.done.config, { sched: 'ask' });
    await q.w.js('window.__orbFixture.setPc(' + JSON.stringify(pc(false)) + ')');
    const q1 = await poll(() => look(q.w), v => v.today && v.foot?.btns.some(b => b.id === 'ask-move'), { timeout: 15000 });
    await shots(q.w, 'ask', { light: false });
    const qc = await footCuts(q.w), qp = await press(q.w, C('ask-move'));
    const q2 = await poll(() => look(q.w), v => !v.foot?.btns.some(b => b.id === 'ask-move'), { timeout: 4000 });
    const qs = await q.w.js(`(()=>{try{const s=JSON.parse(localStorage.getItem(${JSON.stringify(TODAY_KEY)}));return {v:s.v,time:s.time,picked:s.picked,ask:s.ask};}catch{return null;}})()`);
    check('today a member who kept the old 9시 is asked once in the status bar, whole at every width, and 밤 11시로 옮기기 stores it',
      q.ok && /밤 11시로 옮길까요/.test(q1.foot?.text || '') && q1.foot.btns.some(b => b.id === 'ask-keep') && whole(qc) && qp && /밤 11시/.test(q2.foot?.text || '') && qs?.time === '23:00' && qs.picked === true && qs.ask === false, { foot: q1.foot, qc, qp, after: q2.foot, qs });
    q.w.win.destroy();
  }

  /* ── 8. 읽지 못한 곳이 있으면 다 끝났다고 말하지 않고 「다시 읽기」가 선다 ── */
  if (part('fail')) {
    const { w, ok } = await enter({ ...DAYS.done.config, opsFail: true });
    await w.js('window.__orbFixture.setPc(' + JSON.stringify(pc(false)) + ')');
    const f = await poll(() => look(w), v => v.today && /없습니다/.test(v.head[1]), { timeout: 20000 });
    check('today a source that could not be read is named and 다시 읽기 stands in the status bar', ok && f.head.join(' ') === '오늘 보이는 일은 없습니다.' && /한 곳을 읽지 못해/.test(f.sub) && f.foot?.btns.some(b => b.id === 'reread'), { head: f.head, sub: f.sub, foot: f.foot, rows: f.rows });
    await shots(w, 'fail', { sizes: [[1440, 940], [390, 844]], light: false });
    const fc = await footCuts(w);
    check('today the failed line and 다시 읽기 stay whole in the status bar at every width', whole(fc), fc);
    await w.js('window.__orbFixture.configure({opsFail:false})');
    const rp = await press(w, C('reread'));
    const f2 = await poll(() => look(w), v => /다 끝났습니다/.test(v.head[1]), { timeout: 8000 });
    check('today 다시 읽기 reads the failed place again and the day is done', rp && f2.head.join(' ') === '오늘 할 일은 다 끝났습니다.' && !f2.foot?.btns.some(b => b.id === 'reread'), { head: f2.head, sub: f2.sub, foot: f2.foot });
    w.win.destroy();
    // 구독을 읽지 못한 날은 그 구독을 다시 읽는 일이 한 줄로 선다(같은 말을 머리에서 되풀이하지 않는다)
    const s = await enter({ ...DAYS.done.config, subsFail: 99 });
    await s.w.js('window.__orbFixture.setPc(' + JSON.stringify(pc(false)) + ')');
    const s1 = await poll(() => look(s.w), v => v.today && v.rows.some(r => r.id === 'check:ai'), { timeout: 20000 });
    check('today subscriptions that could not be read become one row that reads them again', s.ok && s1.rows.length === 1 && s1.rows[0].title === 'AI 구독 사용량 다시 읽기' && s1.detail?.btns[0]?.go, { head: s1.head, sub: s1.sub, rows: s1.rows, detail: s1.detail });
    await shots(s.w, 'fail-subs', { sizes: [[1440, 940]], light: false });
    s.w.win.destroy();
  }

  /* ── 9. 앱을 다시 켠 아침: 본체는 점검 결과를 잊어도, 지난밤 점검이 찾은 경고는 목록에 남고 다 끝났다고 말하지 않는다 ── */
  if (part('restart')) {
    const config = { ...DAYS.done.config, inspect: 'warn' };
    const { w, ok } = await enter(config);
    const pcNow = 'window.__orbFixture.setPc(' + JSON.stringify(pc(false)) + ')';
    await w.js(pcNow);
    const v0 = await poll(() => look(w), x => x.today && !/모으는 중/.test(x.head[1]), { timeout: 15000, every: 120, hold: 500 });
    const p = await press(w, C('sweep'));
    const ran = await poll(() => look(w), v => v.phase === 'running', { timeout: 5000, every: 60, hold: 0 });
    const d = await idle(w);
    // 같은 저장소를 쓰는 새 화면을 연다. 모형 본체도 처음부터 다시 떠서 점검 결과가 비어 있다
    await boot(w, config, { fold: true });
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    const again = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    await w.js(pcNow);
    const a = await poll(() => look(w), x => x.today && x.rows.length > 0 && !/모으는 중|지금까지/.test(x.head[1]), { timeout: 15000, every: 120, hold: 800 });
    const key_ = v => v.rows.map(r => r.id + ' ' + r.title + ' ' + r.line);
    const asked = (await w.js('window.__orbFixture.calls()')).filter(c => /^(pc-audit-run|inspect-run|site-run|backup-oneclick)/.test(c));
    check('today after the app restarts the warnings the last check found still stand on the list and the day is not called done',
      ok && p && ran.phase === 'running' && v0.rows.length === 0 && d.rows.length > 0 && again.ok && JSON.stringify(key_(a)) === JSON.stringify(key_(d)) && a.fine === d.fine && !/확인하지 못한/.test(a.fine) && a.head.join(' ') === d.head.join(' ') && asked.length === 0,
      { before: v0.rows, ran: { head: d.head, rows: key_(d), fine: d.fine }, after: { head: a.head, rows: key_(a), fine: a.fine, foot: a.foot }, asked });
    await shots(w, 'restart', { sizes: [[1440, 940]], light: false });
    w.win.destroy();
  }

  check('today no console error and no outside request during the 오늘 flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0,
    { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0) });
};
module.exports.kit = { ROOT, C, settle, look };
