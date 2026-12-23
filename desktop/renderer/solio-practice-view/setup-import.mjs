import {
  hasBrokenSurrogates, hasMultiBadChars, cleanServerLine, hasSingleBadChars, parseSingleWonPrice,
  checkUnitInput, ensurePracticeStyle, el, NEON_COPY, PROFILE_KEYS, PROFILE_LABELS, humanizeProfileToken,
  detachNode,
} from './common.mjs';
import {
  getApiRunner, makeTextArea, isUrlOnlyText, callDesk, isFatalDeskCode, mapDeskError,
} from './controls.mjs';

function utf8ByteLength(str) {
  if (typeof TextEncoder === 'function') {
    return new TextEncoder().encode(str).byteLength;
  }
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

async function readUtf8TextFile(file) {
  if (!file || typeof file !== 'object') {
    return { ok: false, text: '', msg: '선택된 파일을 확인할 수 없습니다. 파일을 다시 골라 주세요.' };
  }
  const name = typeof file.name === 'string' ? file.name.trim() : '';
  if (!/\.(txt|csv|md)$/i.test(name)) {
    return { ok: false, text: '', msg: '텍스트 파일은 txt, csv, md 형식만 불러올 수 있습니다.' };
  }
  if (typeof file.size === 'number') {
    if (file.size <= 0) {
      return { ok: false, text: '', msg: '선택한 파일이 비어 있습니다. 내용이 담긴 파일을 골라 주세요.' };
    }
    if (file.size > 32000) {
      return { ok: false, text: '', msg: '파일 크기는 32000바이트 이하만 읽을 수 있습니다. 필요한 소개 부분만 복사해 붙여넣어 주세요.' };
    }
  }

  let bytes = null;
  if (typeof file.arrayBuffer === 'function') {
    try {
      const buf = await file.arrayBuffer();
      bytes = new Uint8Array(buf);
    } catch {
      return { ok: false, text: '', msg: '파일을 읽는 중 오류가 발생했습니다. 파일 상태를 확인하거나 내용을 직접 붙여넣어 주세요.' };
    }
  } else if (typeof globalThis.FileReader === 'function') {
    try {
      const buf = await new Promise((resolve, reject) => {
        const reader = new globalThis.FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('READ_ERR'));
        reader.readAsArrayBuffer(file);
      });
      bytes = new Uint8Array(buf);
    } catch {
      bytes = null;
    }
  }

  let decoded = '';
  if (bytes) {
    if (bytes.byteLength <= 0) {
      return { ok: false, text: '', msg: '선택한 파일이 비어 있습니다. 내용이 담긴 파일을 골라 주세요.' };
    }
    if (bytes.byteLength > 32000) {
      return { ok: false, text: '', msg: '파일 크기는 32000바이트 이하만 읽을 수 있습니다. 필요한 소개 부분만 복사해 붙여넣어 주세요.' };
    }
    for (let i = 0; i < bytes.byteLength; i += 1) {
      if (bytes[i] === 0) {
        return { ok: false, text: '', msg: 'UTF 8 텍스트 파일이 아니거나 이진 데이터가 포함되어 읽을 수 없습니다.' };
      }
    }
    if (typeof TextDecoder === 'function') {
      try {
        decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        return { ok: false, text: '', msg: 'UTF 8 인코딩 파일만 읽을 수 있습니다. 파일을 UTF 8로 저장하거나 본문을 직접 복사해 붙여넣어 주세요.' };
      }
    } else {
      return { ok: false, text: '', msg: '이 환경에서 파일 인코딩 확인 도구를 열 수 없습니다. 본문을 직접 복사해 붙여넣어 주세요.' };
    }
  } else if (typeof file.text === 'function') {
    try {
      decoded = await file.text();
    } catch {
      return { ok: false, text: '', msg: '파일을 읽는 중 오류가 발생했습니다. 내용을 직접 복사해 붙여넣어 주세요.' };
    }
    if (typeof decoded !== 'string' || decoded.includes('\ufffd') || decoded.includes('\u0000') || hasBrokenSurrogates(decoded)) {
      return { ok: false, text: '', msg: 'UTF 8 인코딩 파일만 읽을 수 있습니다. 본문을 직접 복사해 붙여넣어 주세요.' };
    }
    if (utf8ByteLength(decoded) > 32000) {
      return { ok: false, text: '', msg: '파일 크기는 32000바이트 이하만 읽을 수 있습니다. 필요한 소개 부분만 복사해 붙여넣어 주세요.' };
    }
  } else {
    return { ok: false, text: '', msg: '선택한 파일을 읽을 수 없습니다. 본문을 직접 복사해 붙여넣어 주세요.' };
  }

  const normalized = decoded.replace(/^\ufeff/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (hasMultiBadChars(normalized)) {
    return { ok: false, text: '', msg: '파일 안에 허용되지 않는 제어 문자가 있어 읽기를 중단했습니다.' };
  }
  if (!normalized.trim()) {
    return { ok: false, text: '', msg: '파일 안에 분석할 글자가 없습니다. 내용을 확인한 뒤 다시 시도해 주세요.' };
  }
  if (normalized.length > 8000) {
    return { ok: false, text: '', msg: '분석할 텍스트는 8000자 이하만 불러올 수 있습니다. 핵심 소개와 단가표만 남겨 주세요.' };
  }
  return { ok: true, text: normalized, msg: '' };
}

const SETUP_UNIT_MEMO = new WeakMap();
const SETUP_UNIT_TTL_MS = 15 * 60 * 1000;
const SETUP_MEMO_SALT = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const SHA256_H = [];
const SHA256_K = [];
(() => {
  let n = 2;
  while (SHA256_K.length < 64) {
    let prime = true;
    for (let d = 2; d * d <= n; d += 1) {
      if (n % d === 0) {
        prime = false;
        break;
      }
    }
    if (prime) {
      if (SHA256_H.length < 8) SHA256_H.push(((Math.sqrt(n) % 1) * 4294967296) >>> 0);
      SHA256_K.push(((Math.cbrt(n) % 1) * 4294967296) >>> 0);
    }
    n += 1;
  }
})();

function digestOneWay(tag, parts) {
  const src = `${SETUP_MEMO_SALT}|${tag}|${parts.map((p) => `${p.length}:${p}`).join('|')}`;
  const bytes = [];
  for (let i = 0; i < src.length; i += 1) {
    let c = src.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < src.length) {
      const lo = src.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        c = ((c - 0xd800) << 10) + (lo - 0xdc00) + 0x10000;
        i += 1;
      }
    }
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 4294967296) >>> 0;
  const lo = bitLen >>> 0;
  bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
  bytes.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
  let [a, b, c, d, e, f, g, h] = SHA256_H;
  const w = new Uint32Array(64);
  const rotr = (v, s) => (v >>> s) | (v << (32 - s));
  for (let off = 0; off < bytes.length; off += 64) {
    for (let j = 0; j < 16; j += 1) {
      const k = off + j * 4;
      w[j] = ((bytes[k] << 24) | (bytes[k + 1] << 16) | (bytes[k + 2] << 8) | bytes[k + 3]) >>> 0;
    }
    for (let j = 16; j < 64; j += 1) {
      const s0 = rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
      const s1 = rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }
    let [t0, t1, t2, t3, t4, t5, t6, t7] = [a, b, c, d, e, f, g, h];
    for (let j = 0; j < 64; j += 1) {
      const s1 = rotr(t4, 6) ^ rotr(t4, 11) ^ rotr(t4, 25);
      const ch = (t4 & t5) ^ (~t4 & t6);
      const tmp1 = (t7 + s1 + ch + SHA256_K[j] + w[j]) >>> 0;
      const s0 = rotr(t0, 2) ^ rotr(t0, 13) ^ rotr(t0, 22);
      const maj = (t0 & t1) ^ (t0 & t2) ^ (t1 & t2);
      const tmp2 = (s0 + maj) >>> 0;
      t7 = t6;
      t6 = t5;
      t5 = t4;
      t4 = (t3 + tmp1) >>> 0;
      t3 = t2;
      t2 = t1;
      t1 = t0;
      t0 = (tmp1 + tmp2) >>> 0;
    }
    a = (a + t0) >>> 0;
    b = (b + t1) >>> 0;
    c = (c + t2) >>> 0;
    d = (d + t3) >>> 0;
    e = (e + t4) >>> 0;
    f = (f + t5) >>> 0;
    g = (g + t6) >>> 0;
    h = (h + t7) >>> 0;
  }
  return [a, b, c, d, e, f, g, h].map((v) => v.toString(16).padStart(8, '0')).join('');
}

function normalizeFiveProfile(src, strictLen = false) {
  if (!src || typeof src !== 'object') return null;
  const out = {};
  for (const key of ['product', 'brand', 'industry', 'target']) {
    if (typeof src[key] !== 'string') return null;
    if (strictLen && src[key].trim().length > 64) return null;
    const clean = cleanServerLine(src[key], 64);
    if (!clean || hasSingleBadChars(clean)) return null;
    out[key] = clean;
  }
  const num = parseSingleWonPrice(src.price);
  if (!Number.isSafeInteger(num) || num < 1 || num > 1000000000) return null;
  out.price = String(num);
  return out;
}

export function clearSetupUnitMemo(doc) {
  if (doc && (typeof doc === 'object' || typeof doc === 'function')) {
    SETUP_UNIT_MEMO.delete(doc);
  }
}

export function pruneSetupUnitMemo(doc, st) {
  if (!doc || (typeof doc !== 'object' && typeof doc !== 'function')) return;
  const entry = SETUP_UNIT_MEMO.get(doc);
  if (!entry) return;
  const now = Date.now();
  const ord = st && typeof st.orderRef === 'string' ? st.orderRef.trim() : '';
  if (
    !st ||
    !st.active ||
    typeof st.stamp !== 'string' ||
    !st.stamp ||
    now > entry.expiresAt ||
    now < entry.createdAt ||
    digestOneWay('stamp', [st.stamp]) !== entry.stampDigest ||
    (entry.hasOrder && (!ord || digestOneWay('order', [ord]) !== entry.orderDigest))
  ) {
    SETUP_UNIT_MEMO.delete(doc);
  }
}

function sanitizeParsedUnit(rawUnit) {
  if (typeof rawUnit !== 'string') return '';
  const clean = cleanServerLine(rawUnit, 16);
  if (!clean || hasSingleBadChars(clean)) return '';
  const chk = checkUnitInput(clean, true);
  return chk && chk.ok && chk.val ? chk.val : '';
}

function rememberSetupUnit(doc, st, prof, rawUnit) {
  clearSetupUnitMemo(doc);
  if (!doc || !st || !st.active || typeof st.stamp !== 'string' || !st.stamp) return '';
  const unit = sanitizeParsedUnit(rawUnit);
  if (!unit) return '';
  const five = normalizeFiveProfile(prof, false);
  if (!five) return '';
  const ord = typeof st.orderRef === 'string' ? st.orderRef.trim() : '';
  const now = Date.now();
  SETUP_UNIT_MEMO.set(doc, {
    stampDigest: digestOneWay('stamp', [st.stamp]),
    hasOrder: Boolean(ord),
    orderDigest: ord ? digestOneWay('order', [ord]) : '',
    profileDigest: digestOneWay('profile', [five.product, five.brand, five.industry, five.price, five.target]),
    unit,
    createdAt: now,
    expiresAt: now + SETUP_UNIT_TTL_MS,
  });
  return unit;
}

export function resolveSetupUnit(doc, st) {
  if (!doc || (typeof doc !== 'object' && typeof doc !== 'function')) return '';
  const entry = SETUP_UNIT_MEMO.get(doc);
  if (!entry) return '';
  const now = Date.now();
  if (!st || !st.active || typeof st.stamp !== 'string' || !st.stamp || now > entry.expiresAt || now < entry.createdAt) {
    SETUP_UNIT_MEMO.delete(doc);
    return '';
  }
  if (digestOneWay('stamp', [st.stamp]) !== entry.stampDigest) {
    SETUP_UNIT_MEMO.delete(doc);
    return '';
  }
  const ord = typeof st.orderRef === 'string' ? st.orderRef.trim() : '';
  if (entry.hasOrder && (!ord || digestOneWay('order', [ord]) !== entry.orderDigest)) {
    SETUP_UNIT_MEMO.delete(doc);
    return '';
  }
  const five = normalizeFiveProfile(st.firstJob, true);
  if (!five || digestOneWay('profile', [five.product, five.brand, five.industry, five.price, five.target]) !== entry.profileDigest) {
    SETUP_UNIT_MEMO.delete(doc);
    return '';
  }
  if (!entry.hasOrder && ord) {
    entry.hasOrder = true;
    entry.orderDigest = digestOneWay('order', [ord]);
  }
  return entry.unit;
}

export function createSetupImport({ doc, api, get, getInputs } = {}) {
  if (!doc || !getApiRunner(api)) {
    return { mount() {}, detach() {}, sync() {}, reset() {}, dispose() {} };
  }

  let root = null, textArea = null, fileInput = null, loadBtn = null, runBtn = null, cancelBtn = null;
  let statusEl = null, conflictEl = null, host = null, curVer;
  let curStamp = '', epoch = 0, reqSeq = 0, busy = false;

  const readState = () => (typeof get === 'function' ? get() || {} : {});

  function setStatus(tone, text) {
    if (!statusEl) return;
    statusEl.hidden = !text;
    statusEl.textContent = text || '';
    if (tone) statusEl.setAttribute('data-tone', tone);
    else statusEl.removeAttribute?.('data-tone');
  }

  function setConflict(text) {
    if (!conflictEl) return;
    conflictEl.hidden = !text;
    conflictEl.textContent = text || '';
    if (text) conflictEl.setAttribute('data-tone', 'err');
    else conflictEl.removeAttribute?.('data-tone');
  }

  function syncControls(st = readState()) {
    pruneSetupUnitMemo(doc, st);
    const dis = Boolean(!st.active || !st.stamp || !st.needsSetup || st.locked || busy);
    if (textArea) textArea.disabled = dis;
    if (fileInput) fileInput.disabled = dis;
    if (loadBtn) loadBtn.disabled = dis;
    if (runBtn) runBtn.disabled = dis;
    if (cancelBtn) {
      cancelBtn.hidden = !busy;
      cancelBtn.disabled = !busy || !st.active;
    }
  }

  function cancelPending(msg = '분석 요청을 취소했습니다. 내용을 확인하거나 아래 칸에 직접 입력해 주세요.') {
    if (!busy) return;
    reqSeq += 1;
    busy = false;
    setStatus('', msg);
    syncControls();
  }

  function build() {
    ensurePracticeStyle(doc);
    const box = el(doc, 'details', 'sst-box sst-desk-fold');
    box.open = true;
    box.setAttribute?.('open', '');
    box.setAttribute('data-desk', 'import-panel');

    const sum = el(doc, 'summary');
    sum.appendChild(el(doc, 'span', '', '소개글과 가격표 텍스트로 빈칸 채우기'));
    sum.appendChild(el(doc, 'span', 'sst-pill', '빈칸만 자동 입력'));
    box.appendChild(sum);

    const body = el(doc, 'div', 'sst-fold-body');
    body.appendChild(el(doc, 'p', 'sdz-note', NEON_COPY.importSetup.guide));
    body.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        '홈페이지 주소는 직접 열어 수집하지 않으니 홈페이지 본문이나 가격표 글을 복사해 붙여넣어 주세요. 이미 수동으로 입력한 칸은 덮어쓰지 않고 빈칸만 채웁니다.',
      ),
    );
    const exNote = el(
      doc,
      'p',
      'sdz-note sst-fb',
      '상호: 솔리오 베이커리 / 업종: 제과점 / 상품: 기념일 케이크 / 가격: 42000원 / 고객: 가족 기념일 고객',
    );
    exNote.style.userSelect = 'text';
    exNote.setAttribute('data-desk', 'import-example');
    body.appendChild(exNote);

    const fText = makeTextArea(doc, {
      label: '사업 소개글 또는 가격표 본문',
      help: '1자부터 8000자까지, txt csv md 파일 32000바이트 이하',
      maxLen: 8000,
      rows: 3,
      deskId: 'import-text',
      placeholder: '상호:, 업종: 같은 이름표가 필요합니다. 상호, 업종, 대표 상품, 원 단위 단가, 주요 고객이 담긴 소개글을 붙여넣어 주세요',
    });
    textArea = fText.area;
    body.appendChild(fText.wrap);

    fileInput = el(doc, 'input');
    fileInput.type = 'file';
    fileInput.setAttribute?.('type', 'file');
    fileInput.accept = '.txt,.csv,.md,text/plain,text/csv,text/markdown';
    fileInput.setAttribute?.('accept', '.txt,.csv,.md,text/plain,text/csv,text/markdown');
    fileInput.setAttribute('data-desk', 'import-file');
    fileInput.hidden = true;
    body.appendChild(fileInput);

    const actRow = el(doc, 'div', 'sdz-actions');
    loadBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.importSetup.buttons.loadFile);
    loadBtn.type = 'button';
    loadBtn.setAttribute('type', 'button');
    loadBtn.setAttribute('data-desk', 'import-load');

    runBtn = el(doc, 'button', 'sdz-btn sdz-main', NEON_COPY.importSetup.buttons.analyze);
    runBtn.type = 'button';
    runBtn.setAttribute('type', 'button');
    runBtn.setAttribute('data-desk', 'import-run');

    cancelBtn = el(doc, 'button', 'sdz-btn', '취소');
    cancelBtn.type = 'button';
    cancelBtn.setAttribute('type', 'button');
    cancelBtn.setAttribute('data-desk', 'import-cancel');
    cancelBtn.hidden = true;

    actRow.appendChild(runBtn);
    actRow.appendChild(loadBtn);
    actRow.appendChild(cancelBtn);
    body.appendChild(actRow);

    statusEl = el(doc, 'p', 'sdz-note sst-fb', '');
    statusEl.hidden = true;
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');
    statusEl.setAttribute('data-desk', 'import-status');
    body.appendChild(statusEl);

    conflictEl = el(doc, 'p', 'sdz-note sst-fb', '');
    conflictEl.hidden = true;
    conflictEl.setAttribute('role', 'status');
    conflictEl.setAttribute('aria-live', 'polite');
    conflictEl.setAttribute('data-desk', 'import-conflict');
    body.appendChild(conflictEl);

    box.appendChild(body);

    textArea.addEventListener('input', () => {
      if (!busy) {
        setConflict('');
      }
    });

    cancelBtn.addEventListener('click', () => {
      cancelPending();
    });

    loadBtn.addEventListener('click', () => {
      const st = readState();
      if (busy || !st.active || !st.stamp || !st.needsSetup || st.locked) return;
      try {
        fileInput.value = '';
      } catch {}
      fileInput.click?.();
    });

    fileInput.addEventListener('change', async () => {
      const st = readState();
      if (busy || !st.active || !st.stamp || !st.needsSetup || st.locked) return;
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      const myEpoch = epoch;
      const mySeq = ++reqSeq;
      const myStamp = st.stamp;
      busy = true;
      setConflict('');
      setStatus('', '선택한 텍스트 파일을 확인하고 있습니다.');
      syncControls(st);

      const parsed = await readUtf8TextFile(file);
      try {
        fileInput.value = '';
      } catch {}
      if (myEpoch !== epoch || mySeq !== reqSeq) return;
      busy = false;
      const after = readState();
      if (!after.active || after.stamp !== myStamp || !after.needsSetup) {
        syncControls(after);
        return;
      }
      if (!parsed.ok) {
        setStatus('err', parsed.msg);
        syncControls(after);
        return;
      }
      textArea.value = parsed.text;
      setStatus('ok', '파일 내용을 불러왔습니다. 품목과 단가 분석하기를 눌러 빈칸을 채워 보세요.');
      syncControls(after);
    });

    runBtn.addEventListener('click', async () => {
      const st = readState();
      if (busy || !st.active || !st.stamp || !st.needsSetup || st.locked) return;
      clearSetupUnitMemo(doc);
      const reqOrder = typeof st.orderRef === 'string' ? st.orderRef.trim() : '';
      setConflict('');
      const raw = String(textArea.value ?? '').replace(/\r\n|\r|[\u2028\u2029]/g, '\n').replace(/\p{Cf}/gu, '');
      const trimmed = raw.trim();
      if (!trimmed) {
        setStatus('err', '소개글이나 가격표 본문을 1자 이상 붙여넣거나 텍스트 파일을 불러와 주세요.');
        return;
      }
      if (isUrlOnlyText(trimmed)) {
        setStatus('err', '홈페이지 주소는 직접 열어 수집하지 않습니다. 홈페이지 화면의 소개글이나 가격표 본문을 복사해 붙여넣어 주세요.');
        return;
      }
      if (hasMultiBadChars(raw)) {
        setStatus('err', '본문에 허용되지 않는 제어 문자가 포함되어 있습니다. 일반 텍스트만 남겨 다시 시도해 주세요.');
        return;
      }
      if (raw.length > 8000 || utf8ByteLength(raw) > 32000) {
        setStatus('err', '분석할 글은 8000자 이하, 32000바이트 이하로 줄여 주세요.');
        return;
      }

      const myEpoch = epoch;
      const mySeq = ++reqSeq;
      const reqStamp = st.stamp;
      const reqVer = st.version;
      busy = true;
      setStatus('', '소개글에서 품목과 단가를 분석하고 있습니다.');
      syncControls(st);

      const res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: { op: 'parse', text: raw },
      });

      if (myEpoch !== epoch || mySeq !== reqSeq) return;
      busy = false;
      const after = readState();
      if (!after.active || after.stamp !== reqStamp || after.version !== reqVer || !after.needsSetup || after.locked) {
        if (!after.active || after.stamp !== reqStamp || after.version !== reqVer || !after.needsSetup) sync();
        else syncControls(after);
        return;
      }
      if (!res.ok) {
        if (isFatalDeskCode(res.code)) {
          reset();
          return;
        }
        setStatus('err', mapDeskError(res.code, 'parse'));
        syncControls(after);
        return;
      }

      const desk = res.desk || {};
      const prof = desk.profile && typeof desk.profile === 'object' ? desk.profile : {};
      const inputs = typeof getInputs === 'function' ? getInputs() || {} : {};
      const filled = [];
      const preserved = [];

      PROFILE_KEYS.forEach((key) => {
        const inp = inputs[key];
        if (!inp) return;
        const existing = String(inp.value ?? '').trim();
        if (existing) {
          preserved.push(PROFILE_LABELS[key]);
          return;
        }
        if (key === 'price') {
          const p = prof.price;
          const num = typeof p === 'number' ? p : (typeof p === 'string' && /^[1-9]\d{0,9}$/.test(p.trim()) ? Number(p.trim()) : NaN);
          if (Number.isSafeInteger(num) && num >= 1 && num <= 1000000000) {
            inp.value = String(num);
            filled.push(PROFILE_LABELS[key]);
          }
        } else if (typeof prof[key] === 'string') {
          const clean = cleanServerLine(prof[key], 64);
          if (clean && !hasSingleBadChars(clean)) {
            inp.value = clean;
            filled.push(PROFILE_LABELS[key]);
          }
        }
      });

      const missingSet = new Set();
      if (Array.isArray(desk.missing)) {
        desk.missing.forEach((m) => {
          const label = humanizeProfileToken(m);
          if (label) missingSet.add(label);
        });
      }
      PROFILE_KEYS.forEach((key) => {
        const inp = inputs[key];
        if (inp && !String(inp.value ?? '').trim()) {
          missingSet.add(PROFILE_LABELS[key]);
        }
      });
      const stillMissing = [...missingSet].filter((lbl) => {
        const matchedKey = PROFILE_KEYS.find((k) => PROFILE_LABELS[k] === lbl);
        if (!matchedKey) return true;
        return !String(inputs[matchedKey]?.value ?? '').trim();
      });

      const afterOrder = typeof after.orderRef === 'string' ? after.orderRef.trim() : '';
      const profFive = normalizeFiveProfile(prof, false);
      const hasInputMismatch = Boolean(
        profFive &&
          ['product', 'brand', 'industry', 'target', 'price'].some((key) => {
            const inp = inputs[key];
            if (!inp) return false;
            const curVal = String(inp.value ?? '').trim();
            if (!curVal) return true;
            if (key === 'price') return curVal !== profFive.price;
            return cleanServerLine(curVal, 64) !== profFive[key];
          }),
      );
      const memoUnit =
        reqOrder === afterOrder && profFive && !hasInputMismatch && !stillMissing.length
          ? rememberSetupUnit(doc, after, prof, desk.unit)
          : (clearSetupUnitMemo(doc), '');

      const msgParts = [];
      if (filled.length) {
        msgParts.push(`빈칸에 ${filled.join(', ')} 항목을 채웠습니다.`);
        msgParts.push(NEON_COPY.importSetup.confirmNotice);
      } else if (preserved.length === PROFILE_KEYS.length) {
        msgParts.push('이미 5개 항목이 모두 입력되어 있어 기존 입력값을 그대로 유지했습니다.');
        if (memoUnit) msgParts.push(NEON_COPY.importSetup.confirmNotice);
      } else {
        msgParts.push('본문에서 자동으로 확정할 수 있는 새 항목이 없었습니다.');
      }
      if (preserved.length && filled.length) {
        msgParts.push(`이미 입력된 ${preserved.join(', ')} 항목은 덮어쓰지 않았습니다.`);
      }
      if (memoUnit) {
        msgParts.push(`소개글에서 확인한 단위(${memoUnit})는 따로 저장하지 않으며, 입력 내용을 확인한 뒤 그대로 저장하면 첫 업무 기본 단위로 제안됩니다.`);
      }
      if (stillMissing.length) {
        msgParts.push(`아직 비어 있는 ${stillMissing.join(', ')} 항목을 직접 입력한 뒤 초기 사업 정보 확정을 눌러 저장해 주세요.`);
      } else {
        msgParts.push('내용을 확인하신 뒤 아래 초기 사업 정보 확정 버튼으로 저장해 주세요.');
      }
      setStatus(stillMissing.length && !filled.length ? 'err' : 'ok', msgParts.join(' '));

      if (Array.isArray(desk.conflicts) && desk.conflicts.length > 0) {
        const conflictItems = desk.conflicts.map(humanizeProfileToken).filter(Boolean);
        if (conflictItems.length) {
          setConflict(`금액이나 설명 충돌 확인이 필요합니다. ${conflictItems.join(', ')} 항목이 실제 기준과 맞는지 직접 확인해 주세요.`);
        }
      }
      syncControls(after);
    });

    root = box;
  }

  function detach() {
    if (busy) {
      reqSeq += 1;
      busy = false;
    }
    host = null;
    reset();
  }

  function reset() {
    epoch += 1;
    reqSeq += 1;
    busy = false;
    curStamp = '';
    detachNode(root);
    root = null;
    textArea = null;
    fileInput = null;
    loadBtn = null;
    runBtn = null;
    cancelBtn = null;
    statusEl = null;
    conflictEl = null;
    curVer = undefined;
  }

  function mount(container) {
    if (!container) {
      host = null;
      reset();
      return;
    }
    host = container;
    const st = readState();
    if (!st.active || !st.stamp || !st.needsSetup) {
      reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version) {
      reset();
      curStamp = st.stamp;
      curVer = st.version;
      build();
    }
    if (!root || curStamp !== st.stamp) {
      reset();
      curStamp = st.stamp;
      build();
    }
    syncControls(st);
    detachNode(root);
    container.appendChild(root);
  }

  function sync() {
    const st = readState();
    if (!st.active || !st.stamp || !st.needsSetup) {
      if (root || curStamp) reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version) {
      if (host) mount(host);
      else if (root || curStamp) reset();
      return;
    }
    syncControls(st);
  }

  return { mount, detach, sync, reset, dispose: detach };
}
