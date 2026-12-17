'use strict';
/*
 * 디자인실 옵션 맞춤 이미지(설계 2.2 (4), 2026-12-08). includeImages가 켜졌을 때만 돈다.
 * - 시안당 최대 3슬롯, 슬롯당 35초 · 전체 90초.
 * - byokApp.runDesignTask({kind:'image', provider:'openai'|'gemini'})만 부른다(원장 안 예약 · 정산).
 * - sharp로 가로 960px 이하, WebP 우선(안 되면 JPEG · PNG), 바이너리 480KiB 이하. 허용 MIME은 webp · jpeg · png 셋뿐이다.
 * - 실패한 슬롯은 맞춤 인라인 SVG로 채우고, 까닭을 no_key · budget · timeout · error · partial로 정직하게 남긴다.
 */
const {randomUUID} = require('node:crypto');

const MAX_SLOTS = 3;
const SLOT_MS = 35_000;
const TOTAL_MS = 90_000;
const MAX_BINARY = 480 * 1024;
const MAX_WIDTH = 960;
const MIMES = Object.freeze(['image/webp', 'image/jpeg', 'image/png']);
const BUDGET = new Set(['daily_budget', 'monthly_budget', 'consent_or_budget_missing', 'reservation_refused', 'payment_required', 'insufficient_quota']);
const NO_KEY = new Set(['key_unavailable', 'unsupported_provider', 'NO_KEY', 'invalid_key']);
const AUTH_STOP = new Set(['AUTH_CHANGED', 'account_changed', 'authentication_required']);
const REASON_TEXT = Object.freeze({
  no_key: '이미지 생성 키가 연결되지 않아 맞춤 SVG로 채웠습니다.',
  budget: '설정한 API 예산 한도에 닿아 맞춤 SVG로 채웠습니다.',
  timeout: '일부 이미지 생성 시간이 초과되어 맞춤 SVG로 채웠습니다.',
  error: '일부 이미지 생성에 실패해 맞춤 SVG로 채웠습니다.',
  partial: '일부 슬롯만 이미지로 생성하고 나머지는 맞춤 SVG로 채웠습니다.',
  disabled: '이미지 생성 허용이 꺼져 나머지 슬롯은 맞춤 SVG로 채웠습니다.',
});
const HEX = /^#[0-9a-f]{6}$/i;
const fail = code => Object.assign(new Error(code), {code});

/* 바이트의 실제 꼴(머리 표시)로 MIME을 정한다. 공급자가 말한 MIME은 믿지 않는다 */
function sniffMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
let sharpModule;
function loadSharp() {
  if (sharpModule === undefined) { try { sharpModule = require('sharp'); } catch { sharpModule = null; } }
  return sharpModule;
}
let electronNativeImage;
function loadNativeImage() {
  if (electronNativeImage === undefined) {
    try { electronNativeImage = process.versions?.electron ? require('electron').nativeImage : null; } catch { electronNativeImage = null; }
  }
  return electronNativeImage;
}
/*
 * 머리 바이트에서 실제 가로 · 세로를 읽는다(PNG IHDR, JPEG SOF, WebP VP8 · VP8L · VP8X). 읽지 못하면 null.
 */
function imageDimensions(buf) {
  const mime = sniffMime(buf);
  try {
    if (mime === 'image/png') {
      if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') return null;
      return {mime, width: buf.readUInt32BE(16), height: buf.readUInt32BE(20)};
    }
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 3 < buf.length) {
        if (buf[i] !== 0xff) return null;
        while (buf[i] === 0xff && i + 1 < buf.length && buf[i + 1] === 0xff) i++;
        const marker = buf[i + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
        if (marker === 0xd9 || marker === 0xda) return null;
        if (i + 3 >= buf.length) return null;
        const len = buf.readUInt16BE(i + 2);
        if (len < 2) return null;
        if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
          if (i + 9 > buf.length) return null;
          return {mime, height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7)};
        }
        i += 2 + len;
      }
      return null;
    }
    if (mime === 'image/webp') {
      const chunk = buf.toString('ascii', 12, 16);
      if (chunk === 'VP8 ') {
        if (buf.length < 30 || buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
        return {mime, width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff};
      }
      if (chunk === 'VP8L') {
        if (buf.length < 25 || buf[20] !== 0x2f) return null;
        const bits = buf.readUInt32LE(21);
        return {mime, width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1};
      }
      if (chunk === 'VP8X') {
        if (buf.length < 30) return null;
        return {mime, width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3)};
      }
    }
  } catch { return null; }
  return null;
}
/*
 * GF13: sharp 없는 설치판에서 WebP의 RIFF 컨테이너 길이와 VP8 · VP8L · VP8X 청크 완결성을 확인한다.
 * 잘린(truncated) 응답이나 페이로드 없는 헤더 전용 VP8X는 거절한다.
 */
function isValidWebp(buf) {
  if (sniffMime(buf) !== 'image/webp' || buf.length < 20) return false;
  const riffSize = buf.readUInt32LE(4);
  if (riffSize < 12 || 8 + riffSize > buf.length) return false;
  const riffEnd = 8 + riffSize;
  const first = buf.toString('ascii', 12, 16);
  if (first !== 'VP8 ' && first !== 'VP8L' && first !== 'VP8X') return false;
  let offset = 12;
  let hasImageData = false;
  while (offset < riffEnd) {
    if (offset + 8 > riffEnd) return false;
    const fourcc = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const payloadEnd = offset + 8 + size;
    if (payloadEnd > riffEnd) return false;
    if (fourcc === 'VP8 ') {
      if (size < 10 || buf[offset + 11] !== 0x9d || buf[offset + 12] !== 0x01 || buf[offset + 13] !== 0x2a) return false;
      hasImageData = true;
    } else if (fourcc === 'VP8L') {
      if (size < 5 || buf[offset + 8] !== 0x2f) return false;
      hasImageData = true;
    } else if (fourcc === 'VP8X') {
      if (offset !== 12 || size !== 10) return false;
    } else if (fourcc === 'ANMF') {
      if (size < 16) return false;
      hasImageData = true;
    }
    const pad = (size & 1) && payloadEnd < riffEnd ? 1 : 0;
    offset = payloadEnd + pad;
  }
  return hasImageData;
}
/*
 * 가로 960px · 480KiB 이하로 줄인다.
 * GD19: sharp가 없는 설치판은 바이트 수만 보고 원본을 통과시키지 않는다.
 * - PNG · JPEG: nativeImage로 실제 디코딩(!isEmpty)과 가로를 확인하고, 넘으면 줄여 JPEG로 압축한다. 디코딩이 안 되면 IMAGE_COMPRESS.
 *   nativeImage도 없으면(순수 Node) 머리의 실제 가로가 0보다 크고 960 이하인 정상 이미지만 받는다.
 * - WebP: RIFF · 청크 길이가 완결되고 머리의 실제 가로가 0보다 크고 960 이하이며 480KiB 이하일 때만 원본을 받는다(GF13).
 */
async function compressImage(buffer, {sharp = loadSharp(), nativeImage = loadNativeImage(), maxBytes = MAX_BINARY, maxWidth = MAX_WIDTH} = {}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw fail('IMAGE_EMPTY');
  if (!sharp) {
    const mime = sniffMime(buffer);
    if (!mime) throw fail('IMAGE_COMPRESS');
    const dims = imageDimensions(buffer);
    const headerOk = !!dims && Number.isSafeInteger(dims.width) && dims.width > 0 && dims.width <= maxWidth && dims.height > 0;
    if (mime === 'image/webp') {
      if (!isValidWebp(buffer)) throw fail('IMAGE_COMPRESS');
      if (headerOk && buffer.length <= maxBytes) return {buffer, mime};
      // GG5: 960px · 480KiB 초과 정상 WebP는 아래 nativeImage 디코딩 · 축소 경로를 시도하고, 실패하면 IMAGE_COMPRESS
    }
    if (nativeImage && typeof nativeImage.createFromBuffer === 'function') {
      let img;
      try { img = nativeImage.createFromBuffer(buffer); } catch { throw fail('IMAGE_COMPRESS'); }
      if (!img || typeof img.isEmpty !== 'function' || img.isEmpty()) throw fail('IMAGE_COMPRESS');
      const sz = img.getSize?.() || {};
      if (!(Number.isFinite(sz.width) && sz.width > 0)) throw fail('IMAGE_COMPRESS');
      if (sz.width <= maxWidth && buffer.length <= maxBytes) return {buffer, mime};
      try {
        if (sz.width > maxWidth) img = img.resize({width: maxWidth, quality: 'good'});
        for (const q of [82, 70, 58, 45]) {
          const out = img.toJPEG(q);
          if (Buffer.isBuffer(out) && out.length > 0 && out.length <= maxBytes && sniffMime(out) === 'image/jpeg') return {buffer: out, mime: 'image/jpeg'};
        }
      } catch { /* below */ }
      throw fail('IMAGE_COMPRESS');
    }
    if (headerOk && buffer.length <= maxBytes) return {buffer, mime};
    throw fail('IMAGE_COMPRESS');
  }
  const base = () => sharp(buffer, {limitInputPixels: 40_000_000, failOn: 'error'}).rotate().resize({width: maxWidth, withoutEnlargement: true});
  for (const q of [82, 72, 62, 50, 40]) {
    try { const out = await base().webp({quality: q, effort: 4}).toBuffer(); if (out.length <= maxBytes) return {buffer: out, mime: 'image/webp'}; } catch { break; }
  }
  for (const q of [80, 65, 50, 40]) {
    try { const out = await base().jpeg({quality: q, mozjpeg: true}).toBuffer(); if (out.length <= maxBytes) return {buffer: out, mime: 'image/jpeg'}; } catch { break; }
  }
  try { const out = await base().png({palette: true, quality: 60, compressionLevel: 9}).toBuffer(); if (out.length <= maxBytes) return {buffer: out, mime: 'image/png'}; } catch { /* below */ }
  throw fail('IMAGE_COMPRESS');
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
/* 슬롯에 맞춘 인라인 SVG(브랜드 색 둘과 슬롯 이름에서 정한 무늬). 외부 주소 · 스크립트가 없다 */
function fallbackSvg(slot = {}, palette = {}) {
  const a = HEX.test(palette.primary) ? palette.primary : '#2F3A4A';
  const b = HEX.test(palette.accent) ? palette.accent : HEX.test(palette.secondary) ? palette.secondary : '#C98A4B';
  const bg = HEX.test(palette.surface) ? palette.surface : '#F4F1EC';
  const seed = [...String(slot.id || 'slot')].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7);
  const w = slot.aspect === 'portrait' ? 600 : slot.aspect === 'square' ? 800 : 960, h = slot.aspect === 'portrait' ? 800 : slot.aspect === 'square' ? 800 : 540;
  const gid = 'g' + (seed % 100000);
  const circles = Array.from({length: 4}, (_, i) => {
    const x = (seed >>> (i * 3)) % w, y = (seed >>> (i * 2 + 1)) % h, r = 60 + ((seed >>> i) % 140);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${i % 2 ? a : b}" fill-opacity="${(0.18 + i * 0.08).toFixed(2)}"></circle>`;
  }).join('');
  return `<svg class="solio-slot-svg" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(slot.alt || '')}" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg}"></stop><stop offset="1" stop-color="${a}" stop-opacity="0.35"></stop></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#${gid})"></rect>${circles}<rect x="${Math.round(w * 0.08)}" y="${Math.round(h * 0.7)}" width="${Math.round(w * 0.34)}" height="10" rx="5" fill="${b}"></rect></svg>`;
}
const classify = code => (NO_KEY.has(code) ? 'no_key' : BUDGET.has(code) ? 'budget' : code === 'TIMEOUT' ? 'timeout' : 'error');
function withTimeout(promise, ms, onTimeout = null) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => { try { onTimeout?.(); } catch { /* ignore */ } reject(fail('TIMEOUT')); }, Math.max(0, ms)); timer.unref?.(); })]).finally(() => clearTimeout(timer));
}
const LATE_GRACE_MS = 1500;

function createDesignImages({getByokApp = () => null, deps = {}} = {}) {
  const now = deps.now || Date.now;
  const sharpLoader = deps.loadSharp || loadSharp;
  const nativeLoader = deps.loadNativeImage || loadNativeImage;
  const compress = deps.compress || (buf => compressImage(buf, {sharp: sharpLoader(), nativeImage: nativeLoader()}));
  /*
   * slots: [{id, prompt, alt, aspect}] (최대 3개)
   * 돌려주는 값: {images:{requested, generated, fallback, reason, message}, slots:[{id, alt, markup, kind:'image'|'svg', mime?, bytes?, chargedMicros?}]}
   */
  /*
   * GD3: 슬롯 마감(slotMs)과 전체 마감(totalMs)을 AbortController · timeoutMs로 runDesignTask에 직접 넘기고, 압축도 남은 전체 예산 안에서 돈다.
   * 보낸 뒤 실패 · 시간 초과로 끝난 요청이 남긴 chargedMicros도 합산한다(시간 초과 뒤 늦게 온 답은 짧게 기다려 비용만 센다).
   * GC14: allowImages 콜백이 있으면 슬롯마다 보내기 직전에 다시 묻고, 꺼졌으면 그 슬롯부터 SVG로 바꾼다.
   */
  async function generate({slots = [], includeImages = false, provider = null, availableProviders = null, palette = {}, isCurrent = () => true, slotMs = SLOT_MS, totalMs = TOTAL_MS,
    allowImages = null, lateGraceMs = LATE_GRACE_MS} = {}) {
    // GF14: null · 비객체 슬롯을 걸러내고, s.id가 실제 문자열일 때만 정규식 검사한다(undefined -> 'undefined' 매칭 방지)
    const list = (Array.isArray(slots) ? slots : [])
      .filter(s => s && typeof s === 'object' && !Array.isArray(s))
      .slice(0, MAX_SLOTS)
      .map((s, i) => ({
        id: typeof s.id === 'string' && /^[a-z0-9_-]{1,24}$/i.test(s.id) ? s.id : 'slot' + (i + 1),
        prompt: typeof s.prompt === 'string' ? s.prompt.slice(0, 900) : '',
        alt: typeof s.alt === 'string' ? s.alt.slice(0, 120) : '',
        aspect: ['portrait', 'square', 'landscape'].includes(s.aspect) ? s.aspect : 'landscape',
      }));
    const svgOf = s => ({id: s.id, alt: s.alt, aspect: s.aspect, kind: 'svg', markup: fallbackSvg(s, palette)});
    if (!includeImages || !list.length) return {images: {requested: !!includeImages, generated: 0, fallback: list.length, reason: 'none', message: ''}, slots: list.map(svgOf)};
    const app = getByokApp();
    const usable = Array.isArray(availableProviders) ? availableProviders : (typeof app?.designProviders === 'function' ? app.designProviders() : []);
    const chosen = [provider, 'openai', 'gemini'].find(p => ['openai', 'gemini'].includes(p) && usable.includes(p));
    if (!app?.runDesignTask || !chosen) {
      return {images: {requested: true, generated: 0, fallback: list.length, reason: 'no_key', message: REASON_TEXT.no_key}, slots: list.map(svgOf)};
    }
    const started = now();
    const reasons = [];
    const out = [];
    // r6 GH10: 슬롯별 요청 ID · 과금 · 정산 대기 · 한도 초과 · 추정 정산 표시를 성공 · 폴백 · 인증 중단에 모두 보존한다
    let chargedMicros = 0, settlementPending = false, meterOverrun = false, estimatedAtCeiling = false, lastRequestId = null;
    const pendingRequestIds = [];
    const slotBilling = [];
    const addPending = rid => { if (typeof rid === 'string' && rid && !pendingRequestIds.includes(rid)) pendingRequestIds.push(rid); };
    const billingMeta = () => {
      const requestId = pendingRequestIds.length ? pendingRequestIds[pendingRequestIds.length - 1] : lastRequestId;
      return {
        chargedMicros,
        ...(settlementPending ? {settlementPending: true} : {}),
        ...(meterOverrun ? {meterOverrun: true} : {}),
        ...(estimatedAtCeiling ? {estimatedAtCeiling: true} : {}),
        ...(requestId ? {requestId} : {}),
        ...(pendingRequestIds.length ? {pendingRequestIds: [...pendingRequestIds]} : {}),
        ...(slotBilling.length ? {slotBilling: slotBilling.map(x => ({...x}))} : {}),
      };
    };
    const INTERNAL_AUTH = Symbol('AUTH_CHANGED');
    // GF3 · r6 GH10: 세션이 바뀌어 중단돼도 이미 발생한 과금 · 정산 · 요청 ID 메타를 AUTH_CHANGED 오류에 보존한다
    const authChanged = () => Object.assign(fail('AUTH_CHANGED'), {
      [INTERNAL_AUTH]: true,
      ...billingMeta(),
    });
    const allowed = async () => {
      if (typeof allowImages !== 'function') return true;
      try { return (await allowImages()) === true; } catch { return false; }
    };
    for (const s of list) {
      if (!isCurrent()) throw authChanged();
      if (totalMs - (now() - started) <= 1000) { reasons.push('timeout'); out.push(svgOf(s)); continue; }
      if (!s.prompt.trim()) { reasons.push('error'); out.push(svgOf(s)); continue; }
      if (!await allowed()) { reasons.push('disabled'); out.push(svgOf(s)); continue; }
      if (!isCurrent()) throw authChanged();
      // GF5: allowImages() 대기 뒤 left와 slotStarted를 계산해 슬롯(35초) · 전체(90초) 마감을 모두 지킨다
      const slotStarted = now();
      const left = totalMs - (slotStarted - started);
      if (left <= 1000) { reasons.push('timeout'); out.push(svgOf(s)); continue; }
      const ctrl = new AbortController();
      const budget = Math.max(1, Math.min(slotMs, left));
      const reqId = 'img-' + randomUUID();
      let task = null;
      let taskSettled = false;
      let taskOutcome = null;
      let slotCounted = false;
      let sBill = null;
      const countSlot = (r, forcePending = false) => {
        if (slotCounted || (!r && !forcePending)) return;
        slotCounted = true;
        const rid = (typeof r?.requestId === 'string' && r.requestId) ? r.requestId : reqId;
        const c = Number.isSafeInteger(r?.chargedMicros) && r.chargedMicros > 0 ? r.chargedMicros : 0;
        const sp = forcePending || r?.settlementPending === true;
        const mo = r?.meterOverrun === true;
        const ec = r?.estimatedAtCeiling === true;
        if (c > 0) chargedMicros += c;
        if (sp) { settlementPending = true; addPending(rid); }
        if (mo) meterOverrun = true;
        if (ec) estimatedAtCeiling = true;
        if (rid) lastRequestId = rid;
        sBill = {
          requestId: rid,
          ...(c > 0 ? {chargedMicros: c} : {}),
          ...(sp ? {settlementPending: true} : {}),
          ...(mo ? {meterOverrun: true} : {}),
          ...(ec ? {estimatedAtCeiling: true} : {}),
        };
        slotBilling.push({slotId: s.id, ...sBill});
      };
      const withBill = entry => (sBill ? {...entry, ...sBill} : entry);
      try {
        const size = s.aspect === 'portrait' ? '1024x1536' : s.aspect === 'square' ? '1024x1024' : '1536x1024';
        // GG5: sharp 없는 설치판은 WebP 축소 실패를 피하도록 유료 호출 전에 축소 가능한 출력 형식(jpeg)을 요청한다
        const outputFormat = !deps.compress && !sharpLoader() ? 'jpeg' : undefined;
        const rawTask = Promise.resolve().then(() => app.runDesignTask({provider: chosen, kind: 'image', prompt: s.prompt, size, ...(outputFormat ? {outputFormat} : {}), requestId: reqId, isCurrent, signal: ctrl.signal, timeoutMs: budget}));
        task = rawTask.then(
          r => { taskOutcome = r; taskSettled = true; return r; },
          err => { taskOutcome = err; taskSettled = true; throw err; }
        );
        task.catch(() => {});
        const res = await withTimeout(task, budget, () => ctrl.abort());
        task = null;
        countSlot(res);
        if (!isCurrent()) throw authChanged();
        // GG3: 실패 응답의 AUTH_CHANGED · account_changed · authentication_required도 과금 보존 뒤 즉시 중단한다
        if (!res?.ok && (AUTH_STOP.has(res?.code) || AUTH_STOP.has(res?.reason))) throw authChanged();
        if (!res?.ok || !Buffer.isBuffer(res.binary)) { reasons.push(classify(res?.code || res?.reason)); out.push(withBill(svgOf(s))); continue; }
        const elapsedNow = now();
        const totalRemainingMs = totalMs - (elapsedNow - started);
        const slotRemainingMs = slotMs - (elapsedNow - slotStarted);
        const compressBudget = Math.min(slotRemainingMs, totalRemainingMs);
        if (compressBudget <= 0) { reasons.push('timeout'); out.push(withBill(svgOf(s))); continue; }
        const small = await withTimeout(Promise.resolve().then(() => compress(res.binary)), compressBudget);
        // GF4: 압축 완료 직후에도 세션을 다시 확인해 이전 세션의 이미지 바이트를 돌려주지 않는다
        if (!isCurrent()) throw authChanged();
        const mime = sniffMime(small?.buffer);
        if (!mime || !MIMES.includes(mime) || small.buffer.length > MAX_BINARY) { reasons.push('error'); out.push(withBill(svgOf(s))); continue; }
        const uri = `data:${mime};base64,${small.buffer.toString('base64')}`;
        out.push(withBill({id: s.id, alt: s.alt, aspect: s.aspect, kind: 'image', mime, bytes: small.buffer.length, markup: `<img class="solio-slot-img" src="${uri}" alt="${esc(s.alt)}" width="960">`}));
      } catch (e) {
        if (e?.[INTERNAL_AUTH]) throw e;
        if (AUTH_STOP.has(e?.code) || AUTH_STOP.has(e?.reason)) {
          countSlot(taskSettled ? (taskOutcome || e) : e);
          throw authChanged();
        }
        // GF2 · GH4: 슬롯 Promise가 이미 완료 · 거부된 경우(타이머 TIMEOUT 경합 포함) taskOutcome에서 과금을 한 번만 센다
        if (taskSettled) {
          countSlot(taskOutcome || e);
        } else if (task) {
          // 이미 보낸 요청은 멈춘 뒤 짧게 기다려 남은 비용을 센다. 끝내 답이 없으면 정산 대기로 정직하게 표시한다
          ctrl.abort();
          const late = await withTimeout(task.then(r => r, err => err), Math.max(0, lateGraceMs)).catch(() => null);
          if (late) countSlot(late);
          else if (taskSettled) countSlot(taskOutcome);
          else countSlot(null, true);
        } else {
          countSlot(e);
        }
        if (!isCurrent() || AUTH_STOP.has(taskOutcome?.code) || AUTH_STOP.has(taskOutcome?.reason)) throw authChanged();
        reasons.push(e?.code === 'TIMEOUT' ? 'timeout' : 'error');
        out.push(withBill(svgOf(s)));
      }
    }
    const generated = out.filter(x => x.kind === 'image').length, fallback = out.length - generated;
    const reason = fallback === 0 ? 'none' : generated > 0 ? 'partial' : (['disabled', 'no_key', 'budget', 'timeout'].find(r => reasons.includes(r)) || 'error');
    return {images: {requested: true, generated, fallback, reason, message: REASON_TEXT[reason] || '', provider: chosen, ...billingMeta()}, slots: out};
  }
  return {generate};
}

module.exports = {createDesignImages, compressImage, imageDimensions, isValidWebp, fallbackSvg, sniffMime, REASON_TEXT, MAX_SLOTS, MAX_BINARY, MIMES, SLOT_MS, TOTAL_MS};
