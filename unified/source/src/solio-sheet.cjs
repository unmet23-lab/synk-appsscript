'use strict';
const fs = require('node:fs');
const path = require('node:path');
let moduleCache, retryAt = 0;

// One instance per sheet. Neither the allocator nor the typed views outlive
// a workbook read. Unknown XML forms are always parsed by the original code.
function sheetIndex(xml) {
  const mode = process.env.SYNK_DESKTOP_NATIVE || 'auto';
  if (mode === 'off' || (mode !== 'require' && xml.length < 65536)) return null;
  if (mode === 'auto' && Date.now() < retryAt) return null;
  try {
    moduleCache ??= new WebAssembly.Module(fs.readFileSync(path.join(__dirname,'native','solio-sheet.wasm')));
    const api = new WebAssembly.Instance(moduleCache).exports;
    const address = api.prepare(xml.length);
    Buffer.from(api.memory.buffer,address,xml.length * 2).write(xml, 'utf16le');
    const count = api.index();
    if (!count) return null;
    const offsets = new Uint32Array(api.memory.buffer,api.offsets(),count*3);
    return function* indexedTags() {
      for (let i = 0; i < offsets.length; i+=3) {
        const start=offsets[i], mid=offsets[i+1], end=offsets[i+2];
        const close=xml.charCodeAt(start+1)===47, self=xml.charCodeAt(end-2)===47;
        yield {start,end,close,self,name:xml.slice(start+(close?2:1),mid),attrs:xml.slice(mid,end-(self?2:1))};
      }
    };
  } catch (e) {
    if (mode === 'require') throw e;
    if (!moduleCache) retryAt = Date.now() + 30000;
    return null;
  }
}
module.exports = {sheetIndex};

