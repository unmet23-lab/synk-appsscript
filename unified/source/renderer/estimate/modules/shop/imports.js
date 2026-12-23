function createIntakeDesk() {
  const M = {
    lead: '엑셀 xlsx 첫 시트와 CSV는 파일 고르기로, 가격표는 붙여넣기로 100줄까지 메뉴, 크기, 옵션만 불러와요.',
    how: '한 줄에 메뉴, 크기, 기본가, 옵션, 추가금 순서로 적어요. 예: 딸기,1호,42000,토퍼,1000 크기가 없으면 기본으로 넣어요.',
    size: '엑셀 xlsx는 4MB, CSV는 256KB, 사진은 8MB까지 한 번에 한 개만 넣어요. 사진 글자 읽기는 Windows 한국어 글자 인식에서만 돼요.',
    skip: '수식, 중복, 기존 단가, 애매한 줄은 건너뛰어요.',
    check: '원본을 대조해 주세요. 파일과 원문은 저장하지 않고, 문구비와 재료는 비워 둬요.',
    need: '문구비와 재료는 필요하면 등록한 뒤 가격과 재료 설정에서 직접 넣어 주세요.',
    backup: '파일, 원문, 입력 칸은 남기지 않고 등록한 가격표는 장부 백업에 함께 들어가요.',
    agree: '원본과 한 줄씩 대조했어요.',
    file: 'xlsx, CSV, PNG, JPEG 파일 한 개만 정해진 용량 안에서 넣을 수 있어요.',
    hasText: '입력칸에 글이 있어 사진을 받지 않았어요. 글을 비운 뒤 다시 넣어 주세요.',
    reading: '사진에서 글자를 읽는 중이에요.',
    ocrDone: '사진 글자를 입력칸에 넣었어요. 잘못 읽은 곳을 고친 뒤 불러오기를 눌러 주세요.',
    ocrNo: '이 PC에서는 사진 글자 읽기를 쓸 수 없어요. 가격표를 직접 붙여넣어 주세요.',
    ocrBad: '사진에서 글자를 읽지 못했어요. 가격표를 직접 붙여넣어 주세요.',
    ready: '파일을 골랐어요. 불러오기를 눌러 미리 확인해 주세요.',
    long: '글이 너무 길어요. 100줄 안으로 나눠서 넣어 주세요.',
    late: '입력이 바뀌어 늦게 온 결과는 넣지 않았어요. 다시 불러와 주세요.',
    none: '등록할 수 있는 줄이 없어요. 수식, 중복, 기존 단가, 애매한 줄은 건너뛰어요.',
    stale: '장부가 바뀌어 미리보기를 닫았어요. 다시 불러와 대조해 주세요.',
    editFile: '원본 파일을 고친 뒤 다시 골라 주세요.',
    done: '선택 메뉴를 등록했어요.'
  };
  // 가격표 미리보기는 공통 안내가 먼저 있어도 형식 오류만 전용 안내로 덮고, 나머지 정해진 안내는 그대로 둔다.
  OP_ERR.pricePreview = { ...(OP_ERR.pricePreview || {}), VALUE: '불러올 수 있는 형식이 아니에요. 엑셀 xlsx 첫 시트, CSV, 붙여넣은 글을 확인해 주세요.' };
  if (!OP_ERR.priceBatch) OP_ERR.priceBatch = { VALUE: LEDGER_ERR.VALUE, OPTION: LEDGER_ERR.OPTION, FULL: '메뉴 100개, 옵션 12개 한도에 도달했습니다. 필요 없는 항목을 삭제한 뒤 다시 저장하세요.', RATE: '이미 있는 메뉴는 덮지 않아요. 최신 내용 새로고침 뒤 다시 확인해 주세요.' };
  if (!READS.includes('pricePreview')) READS.push('pricePreview');
  const MAX_TEXT = 12000, CAP = { xlsx: 4 * 1048576, csv: 256 * 1024, img: 8 * 1048576 };
  let gen = 0, job = null, src = null, fromOcr = false, pv = null, drawn = null, boxes = [];

  const [sec, pane] = section('intake', '가격표 한꺼번에 등록');
  pane.classList.add('sgintake');
  const fileIn = field('input', 'file');
  fileIn.accept = '.xlsx,.csv,.png,.jpg,.jpeg,image/png,image/jpeg';
  const txt = field('textarea');
  txt.rows = 6; txt.wrap = 'off'; txt.spellcheck = false; txt.placeholder = '딸기,1호,42000,토퍼,1000';
  const fileInfo = note('', 'sbo-note sgintake-file');
  const msg = note('', 'sbo-note sgintake-msg');
  msg.tabIndex = -1; msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
  const loadBtn = mkBtn('불러오기', 'sbo-primary');
  const pvBox = mk('div', 'sgintake-pv'), pvHead = mk('p', 'sbo-h', '불러온 메뉴 대조'), count = note('', 'sbo-note sgintake-count');
  pvHead.tabIndex = -1;
  const list = mk('ul', 'sgintake-list');
  const allBtn = mkBtn('모두 선택'), noneBtn = mkBtn('모두 해제');
  const [agreeLab, agreeBox] = check(M.agree);
  const saveBtn = mkBtn('선택 등록', 'sbo-primary'), editBtn = mkBtn('수정'), cancelBtn = mkBtn('취소');
  pvBox.append(pvHead, count, note(M.check), acts(allBtn, noneBtn), list, agreeLab, acts(saveBtn, editBtn, cancelBtn));
  pvBox.hidden = true; fileInfo.hidden = true;
  const pickLab = lab('엑셀 xlsx, CSV, 사진 파일 고르기', fileIn);
  pickLab.classList.add('sgintake-pick');
  const help = mk('details', 'sgintake-help');
  help.append(mk('summary', '', '도움말'), note(M.how), note(M.size), note(M.skip), note(M.need), note(M.backup));
  pane.append(note(M.lead), pickLab, fileInfo, lab('가격표 붙여넣기', txt), acts(loadBtn), msg, help, pvBox);
  root.insertBefore(sec, secBook);

  const tell = (t) => { msg.textContent = t || ''; };
  const won = (n) => `${n.toLocaleString('ko-KR')}원`;
  const okInt = (x, a, b) => Number.isSafeInteger(x) && x >= a && x <= b;
  const okName = (s) => typeof s === 'string' && !!s.trim() && s.length <= 60;
  const idle = () => !!view && !busy && !job && !disposed;
  function magic(kind, b) {
    if (kind === 'xlsx') return b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
    if (kind === 'img') return (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) || (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff);
    return b.length > 0;
  }
  // 장부가 돌려준 미리보기는 정해진 모양만 받고, 하나라도 어긋나면 통째로 버린다.
  function takePv(p) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.rows) || p.rows.length > 100 || !okInt(p.skipped, 0, 1e6)) return null;
    const rows = [];
    for (const r of p.rows) {
      if (!r || !okInt(r.line, 1, 1e6) || !okName(r.flavor) || typeof r.size !== 'string' || r.size.length > 60 || !okInt(r.base, 0, 100000000) || !Array.isArray(r.extras) || r.extras.length > 12) return null;
      const extras = [];
      for (const e of r.extras) {
        if (!e || !okName(e.name) || !okInt(e.price, 0, 10000000)) return null;
        extras.push({ name: e.name, price: e.price });
      }
      rows.push({ line: r.line, flavor: r.flavor, size: r.size, base: r.base, extras });
    }
    return { rows, skipped: p.skipped };
  }
  function dropPv() { pv = null; drawn = null; boxes = []; list.replaceChildren(); agreeBox.checked = false; pvBox.hidden = true; }
  function drawPv() {
    list.replaceChildren(); boxes = []; drawn = pv;
    pvBox.hidden = !pv;
    if (!pv) return;
    const cur = pv;
    cur.rows.forEach((r, i) => {
      const extra = r.extras.map((e) => `옵션 ${e.name} 추가금 ${won(e.price)}`).join(', ');
      const full = `${r.line}번째 줄, ${r.flavor}, ${r.size || '기본'}, 기본가 ${won(r.base)}${extra ? `, ${extra}` : ''}`;
      const [l, box] = check(full);
      // 화면에는 금액을 오른쪽 열로 맞춰 나누고, 읽어 주는 이름은 한 문장 그대로 둔다.
      box.setAttribute('aria-label', full);
      l.querySelector('span').replaceChildren(
        mk('span', 'sgintake-line', `${r.line}번째 줄`),
        mk('span', 'sgintake-name', `${r.flavor}, ${r.size || '기본'}`),
        mk('span', 'sgintake-cost', `기본가 ${won(r.base)}`),
        ...r.extras.flatMap((e) => [mk('span', 'sgintake-opt', `옵션 ${e.name}`), mk('span', 'sgintake-add', `추가금 ${won(e.price)}`)])
      );
      box.checked = cur.on[i];
      on(box, 'change', () => { cur.on[i] = box.checked; agreeBox.checked = false; syncPv(); });
      boxes.push(box);
      const li = mk('li', 'sgintake-row');
      li.append(l); list.append(li);
    });
  }
  function syncPv() {
    if (!pv) return;
    const ok = idle(), n = pv.on.filter(Boolean).length;
    count.textContent = `${pv.rows.length}줄 중 ${n}줄 선택, 건너뛴 줄 ${pv.skipped}줄`;
    boxes.forEach((b) => { b.disabled = !ok; });
    [allBtn, noneBtn, editBtn, cancelBtn, agreeBox].forEach((b) => { b.disabled = !ok; });
    saveBtn.disabled = !ok || !agreeBox.checked || !n;
  }
  function render() {
    if (view && view.pricePreview != null) view.pricePreview = null;
    if (pv && (!view || pv.rev !== view.revision)) { dropPv(); tell(M.stale); }
    const ok = idle();
    fileIn.disabled = !ok;
    txt.readOnly = !!job;
    loadBtn.disabled = !ok || !(src || txt.value.trim());
    fileInfo.hidden = !src;
    fileInfo.textContent = src ? `고른 파일: ${src.name}` : '';
    if (drawn !== pv) drawPv();
    syncPv();
  }
  function wipe() {
    gen += 1; job = null; src = null; fromOcr = false;
    txt.value = ''; txt.readOnly = false; fileIn.value = '';
    dropPv(); tell('');
    fileInfo.hidden = true; fileInfo.textContent = '';
  }

  async function pickFile() {
    const f = fileIn.files && fileIn.files[0];
    // 같은 파일을 다시 골라도 바뀜이 잡히도록 바로 비운다.
    fileIn.value = '';
    if (!f || disposed) return;
    if (!view || busy || job) { say(T.busy); return; }
    const name = String(f.name || ''), ep = epoch;
    const kind = /\.xlsx$/i.test(name) ? 'xlsx' : /\.csv$/i.test(name) ? 'csv'
      : /\.(png|jpe?g)$/i.test(name) || /^image\/(png|jpeg)$/.test(f.type) ? 'img' : '';
    gen += 1; src = null; dropPv(); tell('');
    if (!kind || f.size <= 0 || f.size > CAP[kind]) { tell(M.file); render(); return; }
    if (kind === 'img' && txt.value.trim()) { tell(M.hasText); render(); return; }
    const g = gen, mine = {};
    job = mine;
    if (kind === 'img') tell(M.reading);
    render();
    const alive = () => !disposed && g === gen && ep === epoch && job === mine;
    const lost = () => { if (job === mine) { job = null; tell(M.late); render(); } };
    let bytes = null;
    try { bytes = new Uint8Array(await f.arrayBuffer()); } catch (e) { bytes = null; }
    if (!alive()) { lost(); return; }
    if (!bytes || !magic(kind, bytes)) { job = null; tell(M.file); render(); return; }
    if (kind !== 'img') { job = null; src = { kind, bytes, name }; tell(M.ready); render(); return; }
    let res = null;
    try { res = await call('chatOcr', { bytes }); } catch (e) { res = null; }
    if (!alive()) { lost(); return; }
    job = null;
    const got = res && res.ok === true && res.data && typeof res.data.text === 'string' ? res.data.text.trim() : '';
    if (!got) { tell(res && res.ok === false && res.code === 'OCR_UNSUPPORTED' ? M.ocrNo : M.ocrBad); render(); return; }
    if (got.length > MAX_TEXT) { tell(M.long); render(); return; }
    txt.value = got; fromOcr = true;
    tell(M.ocrDone); render(); txt.focus();
  }
  async function load() {
    if (!view || disposed) return;
    if (busy || job) { say(T.busy); return; }
    gen += 1; dropPv(); tell('');
    let source = null;
    if (src) source = { kind: src.kind, bytes: src.bytes };
    else {
      const t = txt.value.trim();
      if (!t) { render(); return; }
      if (t.length > MAX_TEXT) { tell(M.long); render(); return; }
      source = { kind: fromOcr ? 'ocr' : 'text', text: t };
    }
    const g = gen;
    let got = false;
    await run({ op: 'pricePreview', revision: view.revision, source }, () => {
      const raw = view.pricePreview;
      view.pricePreview = null;
      // 기다리는 동안 접거나 계정이 바뀌어 비워졌으면 결과를 조용히 버린다.
      if (g !== gen) return;
      const p = takePv(raw);
      if (!p || !p.rows.length) { tell(M.none); return; }
      pv = { ...p, rev: view.revision, on: p.rows.map(() => true) };
      got = true;
      tell(`${p.rows.length}줄을 불러왔어요. 원본을 대조해 주세요.`);
    });
    if (got && pv && !disposed) pvHead.focus();
  }
  async function save() {
    if (!pv || !view || disposed) return;
    if (busy || job) { say(T.busy); return; }
    if (pv.rev !== view.revision) { dropPv(); tell(M.stale); render(); return; }
    if (!agreeBox.checked) return;
    const cur = pv, g = gen;
    const rows = cur.rows.filter((r, i) => cur.on[i]).map((r) => ({ line: r.line, flavor: r.flavor, size: r.size, base: r.base, extras: r.extras.map((e) => ({ name: e.name, price: e.price })) }));
    if (!rows.length) return;
    // 결과와 상관없이 다시 등록하려면 새로 불러와 대조하도록 미리보기와 확인을 먼저 걷는다.
    dropPv(); tell('');
    let ok = false;
    await run({ op: 'priceBatch', revision: cur.rev, rows, checked: true }, () => { ok = g === gen; if (ok) tell(M.done); });
    if (ok && !disposed) msg.focus();
  }
  function setAll(v) {
    if (!pv) return;
    pv.on.fill(v); agreeBox.checked = false;
    boxes.forEach((b) => { b.checked = v; });
    syncPv();
  }

  on(fileIn, 'change', pickFile);
  // 전체를 골라 바꾸는 입력은 사진에서 읽은 글이 아니므로 사진 표시를 푼다.
  on(txt, 'beforeinput', () => {
    if (!job && fromOcr && txt.selectionStart === 0 && txt.selectionEnd === txt.value.length) fromOcr = false;
  });
  on(txt, 'input', () => {
    if (job) return;
    gen += 1; src = null; dropPv(); tell('');
    if (!txt.value.trim()) fromOcr = false;
    render();
  });
  on(loadBtn, 'click', load);
  on(saveBtn, 'click', save);
  on(agreeBox, 'change', syncPv);
  on(allBtn, 'click', () => setAll(true));
  on(noneBtn, 'click', () => setAll(false));
  on(editBtn, 'click', () => {
    const wasFile = !!src;
    dropPv(); tell(wasFile ? M.editFile : ''); render();
    const t = wasFile ? fileIn : txt;
    if (!t.disabled) t.focus();
  });
  on(cancelBtn, 'click', () => {
    dropPv(); tell(''); render();
    if (!loadBtn.disabled) loadBtn.focus();
  });
  // 접으면 저장하지 않은 원문과 미리보기, 손으로 바꾼 칸 기록을 남기지 않고 진행 중이던 읽기 결과도 버린다. 토글 이벤트는 늦게 오거나 하나로 합쳐질 수 있어 올 때마다 비운다.
  on(sec, 'toggle', () => {
    wipe();
    typed.forEach((_, n) => { if (pane.contains(n)) typed.delete(n); });
  });
  return { render, wipe, open: () => sec.open };
}

// 웹 견적 이어하기: 복사한 한 줄을 이 화면에서만 다시 계산하고, 장부와 앱 어디에도 저장하거나 보내지 않는다.
function createWebDesk() {
  const W = {
    lead: '복사한 웹 견적의 상품, 단가, 옵션, 수량, 합계를 다시 계산해요.',
    warn: '장부 저장, 자동 전달 없이 복사해 직접 답장해요.',
    hint: '웹 견적에서 복사한 한 줄을 칸에 붙여넣고 견적 확인하기를 눌러 주세요.',
    bad: '형식 오류나 빈 항목은 직접 확인해 주세요.',
    loaded: '견적을 다시 계산했어요. 금액을 확인한 뒤 답장을 복사해 주세요.',
    other: '다른 견적이라 이전 확인을 풀었어요. 다시 확인해 주세요.',
    changed: '원문이 바뀌어 이전 결과와 복사를 비웠어요. 다시 견적 확인하기를 눌러 주세요.',
    again: '장부가 새로 바뀌어 확인을 풀었어요. 단가를 다시 대조해 주세요.',
    agree: '가상 견적이며 단가는 직접 넣은 값이고 장부 가격이 아님을 확인했어요.',
    extra: '배송비 같은 부가 비용은 합계에 넣지 않았어요. 따로 확인해 주세요.',
    noView: '장부를 불러오면 같은 상품과 크기의 단가를 참고로 보여 드려요.',
    noRef: '장부에 같은 상품과 크기가 없어 단가를 비교하지 않았어요. 장부에 쓰려면 가격과 재료 설정에서 직접 추가해 주세요.',
    copied: '답장용 견적을 복사했어요.',
    manual: '자동 복사가 막혔어요. 선택된 답장을 Ctrl+C로 복사해 주세요.'
  };
  const HEAD = 'SOLIO-QUOTE-1 ';
  const WKEYS = ['industry', 'product', 'price', 'quantity', 'option', 'extra'];
  const NAME = { cake: '케이크', flower: '꽃', nail: '네일', photo: '사진', cup: '각인컵' };
  const MAX = 9999999;
  // 제어 문자와 방향 바꿈 문자, 보이지 않는 서식 문자는 받지 않는다.
  const BAD = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/;
  const fmt = (n) => n.toLocaleString('ko-KR');
  const wInt = (v, a, b) => { const s = String(v == null ? '' : v).trim(); if (!/^\d{1,7}$/.test(s)) return null; const n = Number(s); return n >= a && n <= b ? n : null; };
  const wNum = (x, a, b) => Number.isSafeInteger(x) && x >= a && x <= b;
  const wTxt = (x) => typeof x === 'string' && !BAD.test(x) && x.trim().length <= 60;

  const [sec, pane] = section('sgweb', '웹 견적 이어하기');
  sec.classList.add('sgweb');
  const hint = note(W.hint);
  hint.id = `${gid}-sgweb-hint`;
  const src = field('textarea');
  src.classList.add('sgweb-src');
  // 한 줄 높이로 보이되 줄바꿈이 섞인 원문을 걸러 내는 검사가 그대로 돌도록 textarea를 유지한다.
  src.rows = 1; src.wrap = 'off'; src.maxLength = 1000; src.spellcheck = false; src.autocomplete = 'off';
  src.setAttribute('autocorrect', 'off'); src.setAttribute('autocapitalize', 'off');
  src.setAttribute('aria-describedby', hint.id);
  const parseBtn = mkBtn('견적 확인하기', 'sbo-primary'), clearBtn = mkBtn('비우기');
  // 한 줄 칸에서 Enter는 보이지 않는 줄바꿈 대신 견적 확인하기로 잇는다.
  on(src, 'keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault(); parseBtn.click();
  });
  const msg = note('', 'sbo-note sgweb-msg');
  msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite'); msg.hidden = true;
  const box = mk('div', 'sgweb-box');
  const info = note('', 'sbo-note sgweb-info'), sum = mk('p', 'sbo-h sgweb-sum'), ref = note('');
  const fPrice = num(0, MAX), fExtra = num(0, MAX), fQty = num(1, 999);
  const [agreeLab, agree] = check(W.agree);
  const out = field('textarea');
  out.classList.add('sgweb-out');
  out.rows = 7; out.readOnly = true; out.spellcheck = false;
  const copyBtn = mkBtn('답장 복사', 'sbo-primary');
  const grid = mk('div', 'sbo-grid');
  grid.append(lab('단가(원)', fPrice), lab('옵션 가격(원)', fExtra), lab('수량', fQty));
  const calcPart = mk('div', 'sgweb-part'), replyPart = mk('div', 'sgweb-part'), srcRow = mk('div', 'sbo-coderow sgweb-row');
  calcPart.append(info, grid, sum, note(W.extra), ref);
  replyPart.append(lab('답장 미리보기', out), agreeLab, acts(copyBtn), note(W.warn));
  srcRow.append(lab('웹 견적 한 줄', src), parseBtn, clearBtn);
  box.append(calcPart, replyPart);
  box.hidden = true;
  pane.classList.add('sgweb-pane');
  pane.append(note(W.lead), srcRow, hint, msg, box);
  root.insertBefore(sec, secBook);

  let cur = null, job = 0, seenRev = '', seenEp = epoch;

  function tell(text, err) {
    msg.textContent = text || '';
    msg.hidden = !text;
    msg.classList.toggle('is-err', !!err);
  }
  // 원문 그대로 다시 직렬화해 같아야 하므로 키 순서, 중복 키, 모르는 키, 소수, 지수 표기가 모두 걸러진다.
  function parseLine(raw) {
    if (typeof raw !== 'string' || /[\r\n\u2028\u2029]/.test(raw)) return null;
    const s = raw.trim();
    if (!s || s.length > 1000 || !s.startsWith(HEAD)) return null;
    const body = s.slice(HEAD.length);
    if (body[0] !== '{') return null;
    let d = null;
    try { d = JSON.parse(body); } catch (e) { return null; }
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    const ks = Object.keys(d);
    if (ks.length !== WKEYS.length || ks.some((k, i) => k !== WKEYS[i])) return null;
    if (JSON.stringify(d) !== body) return null;
    if (typeof d.industry !== 'string' || !Object.prototype.hasOwnProperty.call(NAME, d.industry)) return null;
    if (!wTxt(d.product) || !wTxt(d.option)) return null;
    if (!wNum(d.price, 0, MAX) || !wNum(d.extra, 0, MAX) || !wNum(d.quantity, 1, 999)) return null;
    const product = d.product.trim(), option = d.option.trim();
    if (!product || (d.extra > 0 && !option)) return null;
    return { industry: d.industry, product, price: d.price, quantity: d.quantity, option, extra: d.extra };
  }
  function mark(n, bad) { if (bad) n.setAttribute('aria-invalid', 'true'); else n.removeAttribute('aria-invalid'); }
  function now() {
    if (!cur) return null;
    const price = wInt(fPrice.value, 0, MAX), extra = wInt(fExtra.value, 0, MAX), quantity = wInt(fQty.value, 1, 999);
    const extraBad = extra === null || (extra > 0 && !cur.option);
    mark(fPrice, price === null); mark(fExtra, extraBad); mark(fQty, quantity === null);
    if (price === null || extraBad || quantity === null) return null;
    return { ...cur, price, extra, quantity, total: (price + extra) * quantity };
  }
  // 장부 메뉴와는 상품 이름이 정확히 '맛 크기'(케이크는 '맛 케이크 크기'도)로 하나만 맞을 때만 짝짓는다.
  function refOf(q) {
    if (!view) return null;
    const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
    const p = norm(q.product);
    const hits = view.catalog.filter((r) => {
      const f = norm(r.flavor), z = norm(r.size), names = [`${f} ${z}`];
      if (q.industry === 'cake') names.push(`${f} 케이크 ${z}`);
      return names.includes(p);
    });
    if (hits.length !== 1 || !wNum(hits[0].base, 0, Number.MAX_SAFE_INTEGER)) return null;
    const ex = q.option ? hits[0].extras.filter((x) => x && x.name === q.option && wNum(x.price, 0, Number.MAX_SAFE_INTEGER)) : [];
    return { base: hits[0].base, extra: ex.length === 1 ? ex[0].price : null };
  }
  function refText(q) {
    if (!view) return W.noView;
    const r = refOf(q);
    if (!r) return W.noRef;
    const cmp = (label, mine, book) => (mine === book ? `${label} 내 장부와 같아요(${fmt(book)}원).` : `${label} 내 장부 ${fmt(book)}원보다 ${fmt(Math.abs(mine - book))}원 ${mine > book ? '높아요' : '낮아요'}.`);
    const parts = [cmp('단가가', q.price, r.base)];
    if (r.extra !== null) parts.push(cmp('옵션 가격이', q.extra, r.extra));
    return parts.join(' ');
  }
  function replyOf(q) {
    const lines = ['안녕하세요, 문의 감사합니다.', `상품: ${q.product}`, `단가: ${fmt(q.price)}원`];
    if (q.option) lines.push(`옵션: ${q.option} ${fmt(q.extra)}원`);
    lines.push(`수량: ${q.quantity}`, `합계: ${fmt(q.total)}원, 부가 비용 별도`, '확인 후 편하실 때 답장 부탁드립니다.');
    return lines.join('\n');
  }
  function paint() {
    const q = now();
    box.hidden = !cur;
    if (!cur) { info.textContent = ''; sum.textContent = ''; ref.textContent = ''; out.value = ''; copyBtn.disabled = true; return; }
    info.textContent = `업종 ${NAME[cur.industry]}, 상품 ${cur.product}, 옵션 ${cur.option || '없음'}`;
    if (q) sum.replaceChildren('합계 ', mk('strong', 'sgweb-total', `${fmt(q.total)}원`));
    else sum.textContent = W.bad;
    ref.textContent = q ? refText(q) : '';
    out.value = q ? replyOf(q) : '';
    copyBtn.disabled = !!busy || disposed || !q || !agree.checked;
  }
  function drop() {
    cur = null; job += 1;
    fPrice.value = ''; fExtra.value = ''; fQty.value = '';
    [fPrice, fExtra, fQty].forEach((n) => mark(n, false));
    agree.checked = false; out.value = '';
    paint();
  }
  async function copyReply() {
    if (disposed || busy || !sec.open || !cur || !agree.checked) return;
    const q = now();
    if (!q) { tell(W.bad, true); paint(); return; }
    const text = replyOf(q), t = ++job, ep = epoch;
    let ok = false;
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('clipboard');
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (e) { ok = false; }
    // 기다리는 동안 원문, 금액, 확인, 계정이 바뀌었으면 결과를 버린다.
    if (disposed || !sec.open || t !== job || ep !== epoch || !cur || !agree.checked || out.value !== text) return;
    if (ok) { tell(W.copied); return; }
    out.focus(); out.select();
    tell(W.manual, true);
  }

  on(parseBtn, 'click', () => {
    if (disposed || busy) return;
    const prev = cur, q = parseLine(src.value);
    drop();
    if (!q) { tell(W.bad, true); render(); src.focus(); return; }
    cur = q;
    fPrice.value = String(q.price); fExtra.value = String(q.extra); fQty.value = String(q.quantity);
    src.scrollLeft = 0;
    tell(prev && JSON.stringify(prev) !== JSON.stringify(q) ? W.other : W.loaded, !!prev && JSON.stringify(prev) !== JSON.stringify(q));
    render();
  });
  on(clearBtn, 'click', () => {
    if (disposed || busy) return;
    src.value = ''; drop(); tell(''); render(); src.focus();
  });
  on(src, 'input', () => {
    if (cur || agree.checked) { drop(); tell(W.changed, true); render(); return; }
    job += 1;
    if (!msg.hidden) tell('');
  });
  [fPrice, fExtra, fQty].forEach((n) => on(n, 'input', () => { job += 1; agree.checked = false; tell(''); paint(); }));
  on(agree, 'change', () => { job += 1; tell(''); paint(); });
  on(copyBtn, 'click', copyReply);
  // 닫으면 붙여넣은 원문과 계산 결과를 남기지 않는다. 토글 이벤트는 늦게 오거나 하나로 합쳐질 수 있어 올 때마다 비운다.
  on(sec, 'toggle', () => { src.value = ''; drop(); tell(''); });

  function render() {
    if (disposed) return;
    const rev = view ? view.revision : '';
    if (rev !== seenRev || epoch !== seenEp) {
      seenRev = rev; seenEp = epoch;
      if (agree.checked) { agree.checked = false; job += 1; tell(W.again, true); }
    }
    const lock = !!busy;
    src.readOnly = lock;
    [parseBtn, clearBtn].forEach((n) => { n.disabled = lock; });
    [fPrice, fExtra, fQty, agree].forEach((n) => { n.disabled = lock || !cur; });
    paint();
  }
  function wipe() {
    src.value = ''; drop(); tell('');
    seenRev = ''; seenEp = epoch;
  }
  function open() { return sec.open; }
  return { render, wipe, open };
}
