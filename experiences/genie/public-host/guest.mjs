import { defaultProofTask, generateAbPair, generateBeforeAfter, parseCorrection, proofTaskCount } from '../lib/demo-generator.mjs';

/** Public pages serve the same deterministic guest examples without a local API server. */
export function staticGuestReply(path, body) {
  switch (path) {
    case '/api/generate-ab':
      return { ok: true, mode: 'demo', origin: 'demo', ...generateAbPair(body) };
    case '/api/before-after':
      return { ok: true, mode: 'demo', pairOrigin: 'demo', ...generateBeforeAfter(body) };
    case '/api/proof-task':
      return { ok: true, ...defaultProofTask(body.domain, body.topic, body.index), total: proofTaskCount(body.domain) };
    case '/api/refine': {
      const { ok, error, rule, rules } = parseCorrection(body.text);
      if (!ok) throw Object.assign(new Error(error), { status: 400 });
      return { ok, mode: 'demo', parser: 'rule', rule, rules };
    }
    default:
      throw new Error('UNKNOWN_GUEST_OPERATION');
  }
}
