import assert from 'node:assert/strict';

export const producerIds = ['push-producer', 'weekly-summary'];

export function createProducerCases({ app, fixture }) {
  // Use a normal staff member without the actor's intentionally concentrated
  // inbox. No synthetic notification provider replaces the company integration.
  const recipient = fixture.roster[6].id;
  return id => {
    if (id === 'push-producer') {
      const rows = app.notificationsForCompanyUser(recipient);
      assert.ok(rows.some(row => row.message?.id), 'The producer must return actual message notifications');
      return rows;
    }
    assert.equal(id, 'weekly-summary');
    const summary = app.weeklySummaryForCompanyUser(fixture.actor, {
      startAt: '2026-11-22T15:00:00.000Z', endAt: '2026-11-29T15:00:00.000Z',
      nextStartDate: '2026-11-30', nextEndDate: '2026-12-06', today: '2026-12-02',
    });
    assert.ok(summary.completed.length && summary.attention.length && summary.upcoming.length,
      'All three weekly sections require real fixture tasks');
    return summary;
  };
}
