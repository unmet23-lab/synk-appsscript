// 점검판에 말하기 서버(SYNK-talk lib/world-speaking-runtime.js)를 그대로 물린다. 흉내는 받아 적기와 원장뿐이다: 소리는 듣지 않고 시험이 정한 글을 돌려주며,
// 하루 횟수는 메모리에서 센다. 판정, 대사 판 번호(앞 판과 지금 판), 형식 검사와 오류 이름은 서버 코드가 낸다.
// talkRoot를 새 가지로 주면 올린 뒤의 서버, 공용 사본(지금 라이브 판)으로 주면 올리기 전의 서버가 된다.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

/**
 * hear(몸통, 대사) → 받아 적은 글. 없으면 그 대사의 모범 글을 그대로 말한 것으로 본다.
 * 돌려주는 것은 openAccount의 account.speaking에 넣는 함수다. 부른 것은 .calls에 남는다(소리 글자는 담지 않는다).
 */
export function openSpeaking({ talkRoot, accountId, hear = (body, line) => line.line, dramaLimit = 30, enabled = true }) {
  const require = createRequire(path.join(path.resolve(talkRoot), 'lib', 'world-speaking-runtime.js'));
  const runtime = require('./world-speaking-runtime.js'), prices = require('./ai-spend.js'), lines = require('./world-drama-lines.js');
  const rates = JSON.parse(fs.readFileSync(path.join(talkRoot, 'config/ai-prices-20261003.json'), 'utf8'));
  const spendConfig = prices.parseSpendConfig((name) => (name === 'SYNK_AI_PRICES' ? JSON.stringify(rates) : name === 'SYNK_AI_STUDENT_DAILY_MICRO_USD' ? '50000' : undefined));
  const settings = runtime.readSettings((name) => ({ SYNK_WORLD_SPEAKING_ENABLED: String(enabled), SYNK_WORLD_DRAMA_ENABLED: String(enabled), WORLD_DRAMA_DAILY_LIMIT: String(dramaLimit) })[name]);
  const used = new Map(), seen = new Map(), speaking = new Map(), calls = [];
  const service = runtime.createSpeakingService({
    verify: async () => ({ id: accountId, sessionId: 'lab' }), eligibility: async () => ({ accountId }),
    usage: {
      reserve: async ({ operation, requestId, fingerprint, limit }) => {
        if (seen.has(requestId)) return { status: seen.get(requestId) === fingerprint ? 'replay' : 'conflict' };
        const n = used.get(operation) || 0;
        if (n >= limit) return { status: 'denied' };
        used.set(operation, n + 1); seen.set(requestId, fingerprint);
        return { status: 'reserved', reservation_id: requestId, remaining: limit - n - 1 };
      },
      finish: async () => ({}), busySame: async () => false, used: async ({ operation }) => used.get(operation) || 0,
    },
    spend: {
      available: async () => ({ status: 'available', daily_remaining_micro_usd: 50000, monthly_remaining_micro_usd: 300000 }),
      reserve: async ({ operation }) => ({ status: 'reserved', reservationId: operation }), dispatch: async () => ({ status: 'dispatched' }),
      settle: async () => ({}), hold: async () => ({}), cancel: async () => ({ status: 'cancelled' }),
    },
    prices, spendConfig, settings,
    voice: { available: () => true, transcribe: async ({ audio }) => {
      const body = speaking.get(audio.data), line = lines.LINES.find((l) => l.id === body?.line_id) || { line: '' };
      const said = await hear(body, line);
      return { ok: true, text: String(said ?? ''), languages: said ? ['ko'] : [], billedSeconds: Math.max(1, Math.round(body?.seconds || 1)) };
    } },
    claude: { available: () => false },
  });
  const handle = async (req, target, body) => {
    if (!target.pathname.endsWith('/world-speaking/feedback')) return null;
    if (body?.audio?.data) speaking.set(body.audio.data, body);
    const answer = await service(new Request(target.href, { method: 'POST', headers: { 'content-type': 'application/json', 'x-synk-contract': '1', 'x-synk-product': 'world', authorization: 'Bearer lab' }, body: JSON.stringify(body) }));
    const data = await answer.json();
    if (body?.audio?.data) speaking.delete(body.audio.data);
    calls.push({ action: body?.action, line: body?.line_id ?? null, version: body?.lines_version ?? null, seconds: body?.seconds ?? null, http: answer.status, code: data.error?.code ?? data.code ?? null, status: data.status ?? null, verdict: data.take?.verdict ?? null, next: data.take?.next?.action ?? null });
    return { status: answer.status, body: data };
  };
  return Object.assign(handle, { calls, hash: lines.LINES_HASH, previous: lines.PREVIOUS?.version ?? null });
}
