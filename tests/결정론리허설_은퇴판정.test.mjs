import test from 'node:test';
import assert from 'node:assert/strict';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import { fallbackStatus, sources } from '../tools/은퇴판정.mjs';

test('프로세스의 호출 횟수만으로 하루 또는 14일의 관측 완료를 선언하지 않는다', () => {
  const now = Date.UTC(2026, 11, 15);
  const sample = { source: sources[0], date: '2026-12-14', ...bridge.getNativeUsageStats() };
  assert.deepEqual(fallbackStatus([sample], now), sources.map(source =>
    ({ source, days: 0, uses: null, complete: false })));
  const days = Array.from({ length: 14 }, (_, i) => ({
    ...sample, date: new Date(now - (i + 1) * 86400000).toISOString().slice(0, 10),
    coveredSeconds: 86400, native: 1, fallback: i === 13 ? 1 : 0,
  }));
  assert.deepEqual(fallbackStatus(days, now)[0], { source: sources[0], days: 14, uses: 1, complete: true });
});
