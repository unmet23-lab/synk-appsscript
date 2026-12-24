'use strict';
// 솔리오 장부의 파일 읽기 일꾼(2026-12-22). 큰 엑셀을 푸는 몇 초 동안 창이 멈추지 않게 따로 도는 자리에서 읽는다.
// 여기서는 받은 바이트를 표로 풀어 줄로 바꾸기만 한다. 장부에 적고 파일을 쓰는 일은 본체가 한다. 자료를 지우는 동안 쓰기를 막는 표시(write-guard.cjs)가 이 자리에는 미치지 않는다.
const {Worker, isMainThread, parentPort, workerData} = require('node:worker_threads');

/* PAGE: 한 번에 넘기고 적는 줄 수. SMALL: 이보다 작은 파일은 일꾼을 부르지 않고 바로 읽는다. WAIT: 이만큼 지나도 못 읽으면 그만둔다 */
const PAGE = 1000, SMALL = 48 * 1024, WAIT = 60000, IDLE = 5000;
/* 파일의 줄이 온 곳: 통장은 계좌, 나머지는 표의 모양이다.
   계좌번호가 없는 통장 표는 모양만으로 누구의 것인지 모른다. 같은 은행의 개인 통장을 저절로 넣지 않게 표시를 남기지 않는다(bank:) */
const marksOf = rows => [...new Set(rows.map(r => r.kind + ':' + (r.kind === 'bank' ? (/^\d+$/.test(r.acct || '') ? r.acct : '') : r.src)))];
/* 줄은 글로 묶어(pages) 준다. 본체가 그대로 장부에 적고, 조금씩 풀어 쓴다 */
function unfold(bytes, how) {
  const {readSheets} = require('./solio-tax-sheet.cjs'), {readTable, monthsOf} = require('./solio-tax-read.cjs');
  const {rows = [], ...got} = readTable(readSheets(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)), how), pages = [];
  for (let i = 0; i < rows.length; i += PAGE) pages.push(JSON.stringify(rows.slice(i, i + PAGE)));
  return {...got, pages, marks: marksOf(rows), months: monthsOf(rows)};
}

function createReader({small = SMALL, wait = WAIT} = {}) {
  let worker = null, job = null, closed = false, idle = null, line = Promise.resolve();
  /* 일꾼을 끝내고, 읽던 것이 있으면 그 까닭(code)으로 돌려보낸다 */
  function stop(code = 'UNREAD') {
    clearTimeout(idle); idle = null;
    const w = worker; worker = null;
    job?.(code);
    if (w) { w.removeAllListeners(); w.on('error', () => {}); void w.terminate(); }
  }
  function hire() {
    clearTimeout(idle); idle = null;
    if (worker) return worker;
    const w = worker = new Worker(__filename, {workerData: {solioTaxReader: true}, resourceLimits: {maxOldGenerationSizeMb: 1024}, stdout: false, stderr: false});
    w.on('message', ({got, code}) => job?.(code, got));
    w.on('error', e => { if (worker === w) stop(e?.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'LIMIT' : 'UNREAD'); });
    w.on('exit', () => { if (worker === w) stop('UNREAD'); });
    return w;
  }
  const fail = code => Object.assign(new Error(code), {code});
  const ask = (bytes, how) => new Promise((resolve, reject) => {
    if (closed) throw fail('DATA_DELETING');
    const w = hire(), timer = setTimeout(() => stop('UNREAD'), wait);
    job = (code, got) => {
      clearTimeout(timer); job = null;
      if (worker === w) { w.unref(); idle = setTimeout(() => stop(), IDLE); idle.unref?.(); }
      if (code) reject(fail(code)); else resolve(got);
    };
    w.ref();
    // 바이트는 베껴 보낸다. 넘겨주면 본체에서 원본을 보관할 때 쓸 것이 없다
    const copy = new Uint8Array(bytes); try { w.postMessage({bytes: copy, how}, [copy.buffer]); } catch { job('UNREAD'); }
  });
  /* 한 번에 하나씩 읽는다. 앞의 것을 기다린 시간은 이번 파일의 시간으로 세지 않는다 */
  const queue = (bytes, how) => { const now = line.then(() => ask(bytes, how)); line = now.catch(() => {}); return now; };
  return {
    /* 바이트를 줄로. → 알아본 것 그대로에 rows(줄), pages(적을 글), marks(온 곳). 못 읽으면 code를 붙여 던진다 */
    async read(bytes, how) {
      if (closed) throw fail('DATA_DELETING');
      const near = () => { try { return unfold(bytes, how); } catch (e) { throw typeof e?.code === 'string' ? e : fail('UNREAD'); } }, got = bytes.length <= small ? near() : await queue(bytes, how), rows = [];
      for (const page of got.pages) { for (const r of JSON.parse(page)) rows.push(r); if (got.pages.length > 1) await new Promise(r => setImmediate(r)); }
      if (closed) throw fail('DATA_DELETING');
      return {...got, rows};
    },
    close() { closed = true; stop('DATA_DELETING'); },
  };
}
if (!isMainThread && workerData?.solioTaxReader) parentPort.on('message', ({bytes, how}) => {
  let out;
  try { out = {got: unfold(bytes, how)}; } catch (e) { out = {code: typeof e?.code === 'string' ? e.code : 'UNREAD'}; }
  parentPort.postMessage(out);
});
module.exports = {createReader, PAGE};
