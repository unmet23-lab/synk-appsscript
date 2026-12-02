import * as core from '../../../packages/genie/src/index.mjs';
import {createGenieHandler} from './http.mjs';
import {createGenerationService} from './generation.mjs';
import {createGuestTickets} from './guest-ticket.mjs';
import {centralBindings} from 'synk-talk-genie';

/** Called by the central Edge Function. Test doubles may replace only the two outgoing transports and the log sink. */
export function createGenieBackend({sql, env, authFetch = fetch, modelFetch = fetch, log = entry => console.info(entry)}) {
  const origins = (env.GENIE_ALLOWED_ORIGINS ?? 'https://synk.im').split(',').map(s => s.trim()).filter(Boolean);
  for (const value of origins) {
    const url = new URL(value);
    const loopback = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.origin !== value || (url.protocol !== 'https:' && !loopback)) throw new Error('INVALID_GENIE_ORIGIN');
  }
  return createGenieHandler({
    ...centralBindings({sql, env, core, authFetch}), origins, log,
    tickets: createGuestTickets(env.GENIE_GUEST_TICKET_SECRET, async signal => {
      const query = sql`select floor(extract(epoch from clock_timestamp()) * 1000000)::bigint as micros`;
      const cancel = () => { void query.cancel?.()?.catch?.(() => {}); };
      signal.addEventListener('abort', cancel, {once: true});
      try { const [row] = await query; return Number(row.micros); }
      finally { signal.removeEventListener('abort', cancel); }
    }),
    generate: createGenerationService({env, fetchImpl: modelFetch, log}),
  });
}
