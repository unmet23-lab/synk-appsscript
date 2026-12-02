'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { parentPort, workerData } = require('node:worker_threads');
const pageParagraphs = require('./office-bizplan-pdf-layout.cjs');
const paintedRules = require('./office-bizplan-pdf-rules.cjs');

const fail = code => Object.assign(new Error(code), { code });
const vendor = path.join(__dirname, 'vendor', 'pdfjs');
const MAX_ITEMS = 240000;
const MAX_PAGES = 1200;

// The text-only core retains image placement without requesting pixel data.
async function containsPageImage(page, pdfjs) {
  const { fnArray, argsArray } = await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE });
  const [x0,y0,x1,y1] = page.view;
  const threshold = Math.abs((x1-x0)*(y1-y0)) * 0.18;
  const determinant = m => Math.abs(m[0] * m[3] - m[1] * m[2]);
  const stack = [], ops = pdfjs.OPS;
  let scale = 1, area = 0;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i], args = argsArray[i];
    if (fn === ops.save) stack.push(scale);
    else if (fn === ops.restore || fn === ops.paintFormXObjectEnd) scale = stack.pop() ?? 1;
    else if (fn === ops.transform) scale *= determinant(args);
    else if (fn === ops.paintFormXObjectBegin) {
      stack.push(scale);
      if (args[0]) scale *= determinant(args[0]);
    } else if (fn === ops.paintImageXObject) area += scale;
    else if (fn === ops.paintImageXObjectRepeat) area += scale * Math.abs(args[1] * args[2]) * args[3].length / 2;
    if (area > threshold) return true;
  }
  return false;
}

async function extract({ data, maxChars }) {
  // The generic, current-JS build only loads native canvas if asked to render.
  // Loading the core directly also avoids starting a browser worker or fetching a URL.
  const pdfjs = require('./vendor/pdfjs/pdf.min.mjs');
  globalThis.pdfjsWorker = require('./vendor/pdfjs/pdf.worker.mjs');
  let missingMap = false;
  class LocalAssets {
    async fetch({ kind, filename }) {
      const map = kind === 'cMapUrl';
      const allowed = map ? /^[A-Za-z0-9-]+\.bcmap$/.test(filename)
        : kind === 'standardFontDataUrl' && /^[A-Za-z0-9-]+\.(ttf|pfb)$/.test(filename);
      if (!allowed) {
        throw Error('Unsupported PDF resource');
      }
      try {
        return Uint8Array.from(await fs.readFile(path.join(vendor, map ? 'cmaps' : 'standard_fonts', filename)));
      } catch (e) {
        if (map) missingMap = true;
        throw e;
      }
    }
  }
  const load = pdfjs.getDocument({
    data, BinaryDataFactory: LocalAssets, useWorkerFetch: false, cMapPacked: true,
    useSystemFonts: false, disableFontFace: true, isOffscreenCanvasSupported: false,
    useWasm: false, enableXfa: false, enableHWA: false, maxImageSize: 0, stopAtErrors: true, verbosity: 0,
  });
  try {
    const pdf = await load.promise;
    if ((await pdf.getMetadata()).info.EncryptFilterName) throw fail('PDF_ENCRYPTED');
    if (pdf.numPages > MAX_PAGES) throw fail('PDF_LIMIT');
    const paragraphs = [], sparsePages = [], uncertainPages = [];
    let rawChars = 0, outputChars = 0, itemCount = 0, readableLetters = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const items = [], marks = [];
      const reader = page.streamTextContent({ includeMarkedContent: true }).getReader();
      let pageDone = false;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) { pageDone = true; break; }
          for (const item of value.items) {
            if (++itemCount > MAX_ITEMS) throw fail('PDF_LIMIT');
            if (typeof item.str !== 'string') {
              if (item.type === 'endMarkedContent') marks.pop();
              else marks.push(item.id || marks.at(-1));
              continue;
            }
            if (!item.str.length) continue;
            rawChars += item.str.length;
            if (rawChars > maxChars) throw fail('PLAN_TOO_LONG');
            if (!item.transform.every(Number.isFinite) || !Number.isFinite(item.width) || !Number.isFinite(item.height)) throw fail('PDF_INVALID');
            item.markId = marks.at(-1);
            items.push(item);
          }
        }
      } finally {
        if (!pageDone) await reader.cancel(new Error('PDF reading stopped')).catch(() => {});
        reader.releaseLock();
      }
      if (missingMap) throw fail('PDF_ENCODING');
      const tree = items.some(i => i.markId) ? await page.getStructTree() : null;
      let pageLetters = 0, glyphCount = 0, broken = 0;
      const readRules = async (rows,project) => paintedRules(await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE }), pdfjs, {rows,project});
      const pageText = await pageParagraphs(items, tree, n, readRules);
      if (pageText.some(p => (p.pdfRow || p.pdfRows) && p.pdfOrderUncertain !== false)) uncertainPages.push(n);
      for (const p of pageText) {
        delete p.pdfOrderUncertain;
        p.text = p.text.normalize('NFC');
        outputChars += p.text.length;
        if (outputChars > maxChars) throw fail('PLAN_TOO_LONG');
        glyphCount += p.text.replace(/\s/g, '').length;
        broken += (p.text.match(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\uE000-\uF8FF\uFFFD]/g) || []).length;
        if (!/^(?:(?:page|쪽)\s*)?[-–—·\s]*\d+(?:\s*(?:\/|of)\s*\d+)?[-–—·\s]*(?:쪽)?$/iu.test(p.text)) {
          pageLetters += (p.text.match(/[\p{L}\p{N}]/gu) || []).length;
        }
        paragraphs.push(p);
      }
      if (broken && broken >= glyphCount * 0.035) throw fail('PDF_ENCODING');
      // Page numbers and running headers on a scan are not a usable plan.
      const [, bottom,, top] = page.view;
      const hasBody = items.some(i => i.str.trim() && i.transform[5] > bottom + (top-bottom)*0.1 && i.transform[5] < top - (top-bottom)*0.1);
      if ((pageLetters < 12 || !hasBody && pageLetters < 80) && await containsPageImage(page, pdfjs)) sparsePages.push(n);
      else readableLetters += pageLetters;
      page.cleanup();
    }
    if (!readableLetters || (sparsePages.length && readableLetters < 12)) throw fail('PDF_SCANNED');
    const warnings = sparsePages.length ? [{ code: 'PDF_PARTIAL_TEXT', pages: sparsePages }] : [];
    if (uncertainPages.length) warnings.push({ code: 'PDF_LAYOUT_UNCERTAIN', pages: uncertainPages });
    return { paragraphs, guides: [], warnings };
  } catch (e) {
    if (e.name === 'PasswordException' || /(?:unsupported|unknown) encryption/i.test(e.message)) throw fail('PDF_ENCRYPTED');
    if (missingMap) throw fail('PDF_ENCODING');
    throw e;
  } finally {
    await load.destroy();
  }
}

extract(workerData).then(document => parentPort.postMessage({ document }), e => {
  const code = ['PDF_INVALID', 'PDF_LIMIT', 'PDF_ENCODING', 'PDF_ENCRYPTED', 'PDF_SCANNED', 'PLAN_TOO_LONG'].includes(e.code) ? e.code : 'PDF_INVALID';
  parentPort.postMessage({ code });
});
