// Only fresh anonymous ledgers can carry a server-issued ID namespace across an account reset.
const bytes = new TextEncoder();
const hex = data => Array.from(new Uint8Array(data), b => b.toString(16).padStart(2, '0')).join('');
const invalid = () => { throw Object.assign(new Error('INVALID_GUEST_TICKET'), {status: 400, code: 'INVALID_GUEST_TICKET'}); };

export function createGuestTickets(secret, databaseNow) {
  let key;
  let clockRead, nextRead = 0;
  function timestamp() {
    if (!clockRead) {
      const delay = Math.max(0, nextRead - performance.now());
      clockRead = (async () => {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        nextRead = performance.now() + 500;
        // Bound a stalled database read so a single connection cannot hold every future visit.
        const signal = AbortSignal.timeout(2000);
        let onTimeout;
        const timeout = new Promise((_, reject) => {
          onTimeout = () => reject(Object.assign(new Error('GUEST_CLOCK_UNAVAILABLE'), {status: 503, code: 'GUEST_CLOCK_UNAVAILABLE'}));
          signal.addEventListener('abort', onTimeout, {once: true});
        });
        try { return await Promise.race([databaseNow(signal), timeout]); }
        finally { signal.removeEventListener('abort', onTimeout); }
      })().finally(() => { clockRead = undefined; });
    }
    return clockRead;
  }
  function signingKey() {
    if (typeof secret !== 'string' || bytes.encode(secret).length < 32) {
      throw Object.assign(new Error('GUEST_TICKETS_UNAVAILABLE'), {status: 503, code: 'GUEST_TICKETS_UNAVAILABLE'});
    }
    return key ??= crypto.subtle.importKey('raw', bytes.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign','verify']);
  }
  return {
    async issue() {
      const signing = await signingKey();
      // Share only an in-flight database clock read. Every guest still receives an independent signed ID.
      const id = hex(crypto.getRandomValues(new Uint8Array(16)));
      const message = `v1.${await timestamp()}.${id}`;
      const signature = await crypto.subtle.sign('HMAC', signing, bytes.encode(message));
      return {guest_id: id, guest_ticket: message + '.' + hex(signature)};
    },
    async verify(ticket, events) {
      const parsed = typeof ticket === 'string' && /^v1\.(\d{16})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(ticket);
      if (!parsed || !events.every(event => typeof event?.id === 'string' && event.id.startsWith(parsed[2] + '.'))) invalid();
      const signature = Uint8Array.from(parsed[3].match(/../g), pair => parseInt(pair, 16));
      const ok = await crypto.subtle.verify('HMAC', await signingKey(), signature, bytes.encode(ticket.slice(0, -65)));
      if (!ok) invalid();
      return Number(parsed[1]);
    },
  };
}
