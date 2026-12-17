'use strict';

const {parentPort, workerData} = require('node:worker_threads');
const {openBillingAssistant} = require('./billing-assistant-api.cjs');

const ownerActive = new Int32Array(workerData.ownerActive);
let reader;
let coldWriter;

function checkOwner() {
  if (Atomics.load(ownerActive, 0) === 0) throw Object.assign(new Error('AUTH_CHANGED'), {billingCode:'AUTH_CHANGED'});
}

parentPort.on('message', ({id, asOf, conditional, revision, event, deadline}) => {
  try {
    checkOwner();
    if (event) {
      // Only a main-process-confirmed projection crosses this boundary.
      const beforeCommit = () => {
        checkOwner();
        if (process.hrtime.bigint() >= deadline) throw new Error('Import deadline elapsed');
      };
      beforeCommit();
      // A room that already displayed the ledger can extend its validated row
      // cache after COMMIT. An import before the first read must also open
      // without waiting behind another process's write lock.
      if (!reader && !coldWriter) coldWriter = openBillingAssistant(workerData.file, {busyTimeoutMs:0});
      const state = (reader ?? coldWriter).recordConfirmedImport(event, beforeCommit);
      parentPort.postMessage({id, state});
      return;
    }
    reader ??= openBillingAssistant(workerData.file, {nonBlockingWrites:true});
    const state = conditional ? reader.tryReadSnapshot({asOf}, revision) : reader.readSnapshot({asOf});
    parentPort.postMessage({id, state});
  } catch (error) {
    let failed = error.billingCode || (event ? 'IMPORT_FAILED' : 'BILLING_UNAVAILABLE');
    if (event && error.code === 'ERR_SQLITE_ERROR' && (error.errcode & 255) === 5) failed = 'BILLING_WRITE_BUSY';
    else if (event && error.message === 'Conflicting metadata for the same billing mail') failed = 'IMPORT_CONFLICT';
    parentPort.postMessage({id, failed});
  }
});
parentPort.on('close', () => { reader?.close(); coldWriter?.close(); });
