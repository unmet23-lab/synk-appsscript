'use strict';
const fs = require('node:fs');
const path = require('node:path');
let api;
let retryAt = 0;
function run(length, minimum, fn) {
  const mode = process.env.SYNK_CORTEX_NATIVE || 'auto';
  if (!length || mode === 'off' || (length < minimum && mode !== 'require')) return null;
  try {
    if (!api) {
      // Avoid repeated synchronous reads if the optional module is unavailable.
      if (mode === 'auto' && performance.now() < retryAt) return null;
      const mod = new WebAssembly.Module(fs.readFileSync(path.join(__dirname, 'audio.wasm')));
      api = new WebAssembly.Instance(mod).exports;
    }
    return fn(api);
  } catch (e) {
    if (mode === 'require') throw e;
    if (!api) retryAt = performance.now() + 30000;
    return null;
  }
}

function energy(samples, hop) {
  if (!(samples instanceof Int16Array) || !Number.isInteger(hop) || hop < 1 || hop > 8192) return null;
  return run(samples.length, 64000, wasm => {
    const out = new Float64Array(Math.ceil(samples.length / hop));
    // Keep the shared workspace bounded, chunk only at whole frame boundaries.
    const block = Math.floor(1048576 / hop) * hop;
    for (let start = 0; start < samples.length; start += block) {
      const chunk = samples.subarray(start, start + block);
      const split = Math.ceil(chunk.length / 4), count = Math.ceil(chunk.length / hop);
      const ptr = wasm.prepare(split + count);
      new Int16Array(wasm.memory.buffer, ptr, chunk.length).set(chunk);
      wasm.energy(chunk.length, hop);
      out.set(new Float64Array(wasm.memory.buffer, ptr + split*8, count), start / hop);
    }
    return out;
  });
}

function normalize(x, peak) {
  if (!(x instanceof Float64Array) || x.length > 1048576) return null;
  return run(x.length, 2048, wasm => {
    const ptr = wasm.prepare(x.length);
    const data = new Float64Array(wasm.memory.buffer, ptr, x.length);
    data.set(x);
    wasm.normalize(peak);
    // JS and Wasm may use a different sign bit for NaN. Leave the input
    // untouched and let the JS path preserve its original byte pattern.
    if (Number.isNaN(data[0])) return null;
    x.set(data);
    return true;
  });
}
module.exports = {energy, normalize};
