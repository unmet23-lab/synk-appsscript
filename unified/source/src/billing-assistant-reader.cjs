'use strict';

const {Worker} = require('node:worker_threads');

const disconnected = new Error('Billing reader disconnected');

function openBillingReader(file) {
  const ownerActive = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  Atomics.store(ownerActive, 0, 1);
  let active = null;
  let closed = false;
  let sequence = 0;
  let revision = 0;

  function disconnect(connection) {
    if (active === connection) active = null;
    for (const request of connection.pending.values()) request.reject(disconnected);
    connection.pending.clear();
  }

  function connect() {
    if (active) return active;
    const worker = new Worker(require.resolve('./billing-assistant-reader-worker.cjs'), {
      workerData:{file, ownerActive:ownerActive.buffer}
    });
    // A replacement worker starts its own revisions at one. Its first result must
    // always be delivered, even if the old connection issued that same revision.
    const connection = {worker, pending:new Map(), offset:revision};
    active = connection;
    worker.on('message', ({id, state, failed}) => {
      const request = connection.pending.get(id);
      if (!request || connection !== active) return;
      connection.pending.delete(id);
      if (failed) {
        request.reject(Object.assign(new Error(failed), {billingCode:failed}));
        return;
      }
      if (state?.revision !== undefined) {
        state.revision += connection.offset;
        revision = state.revision;
      }
      request.resolve(state);
    });
    worker.on('error', () => disconnect(connection));
    worker.on('exit', () => disconnect(connection));
    return connection;
  }

  function send(payload, knownRevision) {
    const connection = connect();
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      connection.pending.set(id, {resolve, reject});
      try {
        connection.worker.postMessage({id, ...payload, conditional:knownRevision !== undefined,
          revision:knownRevision > connection.offset && knownRevision <= revision ? knownRevision - connection.offset : undefined});
      } catch {
        disconnect(connection);
        void connection.worker.terminate();
      }
    });
  }

  return {
    async read(asOf, knownRevision) {
      if (closed) throw disconnected;
      try {
        return await send({asOf}, knownRevision);
      } catch (error) {
        if (error !== disconnected || closed) throw error;
        return send({asOf}, knownRevision);
      }
    },
    recordConfirmedImport(event, deadline) {
      if (closed) return Promise.reject(disconnected);
      // The worker might have committed before losing its reply. A later user
      // import uses the database's normal duplicate check.
      return send({event, deadline});
    },
    close() {
      Atomics.store(ownerActive, 0, 0);
      closed = true;
      const connection = active;
      if (connection) {
        disconnect(connection);
        return connection.worker.terminate();
      }
    }
  };
}

module.exports = {openBillingReader};
