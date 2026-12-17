'use strict';

const { Worker } = require('node:worker_threads');
const path = require('node:path');

const error = code => Object.assign(new Error(code), { code });

/** The disposable worker keeps synchronous PDF decoding off the Electron main thread. */
async function pdfDocument(buffer, { maxChars = 200000 } = {}) {
  if (!(buffer instanceof Uint8Array)) throw error('PDF_INVALID');
  if (buffer.byteLength > 10 * 1024 * 1024) throw error('TOO_BIG');
  if (!Buffer.from(buffer.subarray(0, 1024)).includes('%PDF-')) throw error('PDF_INVALID');
  const data = Uint8Array.from(buffer);
  const worker = new Worker(path.join(__dirname, 'office-bizplan-pdf-worker.cjs'), {
    workerData: { data, maxChars },
    transferList: [data.buffer],
    resourceLimits: { maxOldGenerationSizeMb: 192, maxYoungGenerationSizeMb: 24, stackSizeMb: 4 },
    stdout: true, stderr: true,
  });
  // PDF.js may log document-supplied font names. No document data belongs in desktop logs.
  worker.stdout.resume();
  worker.stderr.resume();
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(error('PDF_LIMIT')), 30000);
      worker.once('message', reply => {
        clearTimeout(timer);
        if (reply.code) reject(error(reply.code));
        else resolve(reply.document);
      });
      worker.once('error', e => {
        clearTimeout(timer);
        reject(error(e.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'PDF_LIMIT' : 'PDF_INVALID'));
      });
      worker.once('exit', () => { clearTimeout(timer); reject(error('PDF_INVALID')); });
    });
  } finally {
    await worker.terminate();
  }
}

module.exports = { pdfDocument };
