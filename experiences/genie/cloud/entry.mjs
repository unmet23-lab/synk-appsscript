import * as core from '../../../packages/genie/src/index.mjs';
import {createGenieHandler} from './http.mjs';
import {createGenerationService} from './generation.mjs';
import {centralBindings} from 'synk-talk-genie';

/** Called by the central Edge Function. Test doubles may replace only the two outgoing transports and the log sink. */
export function createGenieBackend({sql, env, authFetch, modelFetch, log}) {
  const origins = (env.GENIE_ALLOWED_ORIGINS ?? 'https://synk.im').split(',').map(s => s.trim()).filter(Boolean);
  for (const value of origins) {
    const url = new URL(value);
    const loopback = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.origin !== value || (url.protocol !== 'https:' && !loopback)) throw new Error('INVALID_GENIE_ORIGIN');
  }
  return createGenieHandler({
    ...centralBindings({sql, env, core, authFetch}), origins,
    generate: createGenerationService({env, fetchImpl: modelFetch, log}),
  });
}
