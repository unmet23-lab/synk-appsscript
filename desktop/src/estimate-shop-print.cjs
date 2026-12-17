'use strict';

const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {fs} = require('./write-guard.cjs');
const {problem} = require('./estimate-chat-rules.cjs');

const scheme = 'solio-quote';
const documentURL = 'solio-quote://print/document';
const fontPath = path.join(__dirname, '..', 'assets', 'launcher', 'SUIT.woff2');

function isolate(session, document, logo, font) {
  session.setPermissionCheckHandler(() => false);
  session.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  session.webRequest.onBeforeRequest(({url, resourceType}, answer) => {
    const allowed = (resourceType === 'mainFrame' && url === documentURL) ||
      (resourceType === 'image' && logo !== '' && url === logo) ||
      (resourceType === 'font' && url === 'data:font/woff2;base64,' + font);
    answer({cancel: !allowed});
  });
  session.protocol.handle(scheme, request => {
    if (request.url !== documentURL || request.method !== 'GET') return new Response(null, {status: 404});
    return new Response(document, {headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'"
    }});
  });
}

async function renderDocument(data, signal, format) {
  let isolated, win, timeout, cancel;
  try {
    if (signal?.aborted) throw problem('AUTH_CHANGED');
    const {BrowserWindow, session} = require('electron');
    const font = fs.readFileSync(fontPath, 'base64');
    const layout = format === 'offer' ? require('./solio-offer-sheet.cjs') : format ? require('./estimate-shop-confirm-layout.cjs') : require('./estimate-shop-pdf-layout.cjs');
    const document = layout.html({...data, font});
    if (typeof document !== 'string' || !document) throw problem('PDF_SAVE');
    isolated = session.fromPartition(randomUUID(), {cache: false});
    isolate(isolated, document, data.logo || '', font);
    win = new BrowserWindow({
      ...(format ? {width:794, height:1122, useContentSize:true, frame:false, enableLargerThanScreen:true} : {}),
      show: false, focusable: false,
      webPreferences: {
        ...(format === 'png' ? {offscreen:true} : {}),
        session: isolated, javascript: false, nodeIntegration: false, sandbox: true, contextIsolation: true,
        webSecurity: true, backgroundThrottling: false, devTools: false, spellcheck: false,
        webviewTag: false, allowRunningInsecureContent: false
      }
    });
    const contents = win.webContents;
    // Windows can clamp the constructor's height to the display work area.
    // Establish the full page before navigation so the first paint fits.
    if (format === 'png') win.setContentSize(794,1122);
    contents.setWindowOpenHandler(() => ({action: 'deny'}));
    for (const event of ['will-navigate', 'will-frame-navigate', 'will-redirect', 'will-attach-webview']) {
      contents.on(event, e => e.preventDefault());
    }
    // 로딩과 인쇄에 같은 제한 시간을 적용한다. 취소된 로딩이 뒤늦게 끝나도 인쇄를 시작하지 않는다.
    const stopped = new Promise((_, reject) => {
      timeout = setTimeout(() => reject(problem('PDF_SAVE')), 30000);
      cancel = () => reject(problem('AUTH_CHANGED'));
      signal?.addEventListener('abort', cancel, {once: true});
    });
    if (signal?.aborted) throw problem('AUTH_CHANGED');
    await Promise.race([win.loadURL(documentURL), stopped]);
    if (signal?.aborted) throw problem('AUTH_CHANGED');
    // Use the same typesetting for both formats. A second page is never
    // silently cropped from the shop's copy of a long order.
    const bytes = await Promise.race([contents.printToPDF({
      landscape: false, printBackground: true, displayHeaderFooter: false, pageSize: 'A4',
      margins: {top: 0, right: 0, bottom: 0, left: 0}, preferCSSPageSize: true
    }), stopped]);
    if (signal?.aborted) throw problem('AUTH_CHANGED');
    if (format !== 'png') return bytes;
    if (bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length !== 1) throw problem('PDF_SAVE');
    const shot = await Promise.race([contents.capturePage({x:0,y:0,width:794,height:1122}, {stayHidden:true}), stopped]);
    const size = shot.getSize();
    if (shot.isEmpty() || size.width < 790 || size.height < 1118 ||
        Math.abs(size.width / size.height - 794 / 1122) > 0.003) throw problem('PDF_SAVE');
    return shot.toPNG();
  } catch {
    throw problem(signal?.aborted ? 'AUTH_CHANGED' : 'PDF_SAVE');
  } finally {
    clearTimeout(timeout);
    if (cancel) signal?.removeEventListener('abort', cancel);
    try { if (win && !win.isDestroyed()) win.destroy(); } catch {}
    try { isolated?.protocol.unhandle(scheme); } catch {}
    try { isolated?.webRequest.onBeforeRequest(null); } catch {}
  }
}

module.exports = {
  renderOffer: (data, signal) => renderDocument(data, signal, 'offer'),
  renderPdf: (data, signal) => renderDocument(data, signal, null),
  renderConfirmation: (sheet, format, signal) => renderDocument({sheet}, signal, format)
};
