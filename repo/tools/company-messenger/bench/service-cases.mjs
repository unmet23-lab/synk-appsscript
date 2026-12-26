import assert from 'node:assert/strict';

// Both background services run with a frozen clock and injected local providers.
// Their private fixture tables live in the same disposable worker DB as the chat history.
export async function createServiceCases({ db, serverUrl, fixture }) {
  const { createVoiceService } = await import(new URL('./voice-service.mjs', serverUrl));
  const { createWebPushService, generateVapidKeys } = await import(new URL('./web-push-service.mjs', serverUrl));
  const at = '2026-12-02T03:00:00.000Z', time = Date.parse(at);
  const offline = () => { throw new Error('Unexpected transport call during local benchmark'); };
  const voice = createVoiceService({
    db, enabled: true, now: () => time, automaticSweep: false, publish() {},
    assert: (ok, status, message) => assert.ok(ok, message),
    provider: { serverUrl: 'wss://fixture.invalid', createRoom: offline, issueToken: offline,
      removeParticipant: offline, listParticipants: offline, verifyWebhook: offline, updatePermissions: offline },
  });
  const user = fixture.messengerActor, room = fixture.room, otherRoom = fixture.hiddenRoom;
  const sources = Array.from({ length: 1000 }, (_, index) => ({
    id: 'source-' + index, kind: 'mention', createdAt: at, readAt: null,
  }));
  // Stable rows stand for notifications already present when a device opts in.
  // A duplicate delivery would increment sends even if the service handled its error.
  let sends = 0;
  const pushKeys = generateVapidKeys();
  const push = createWebPushService({ db, enabled: true, ...pushKeys, subject: 'mailto:test@example.invalid',
    currentSession: async () => true, notificationsForUser: async () => sources, now: () => at,
    send: async () => { sends++; return { statusCode: 201 }; } });
  db.exec('BEGIN');
  try {
    const audit = db.prepare("INSERT INTO voice_audit VALUES(?,?,?,NULL,'joined',NULL,?)");
    const call = db.prepare('INSERT INTO voice_calls(id,channel_id,room_name,created_at,ended_at,last_sync_at,last_sync_ok) VALUES(?,?,?,?,?,?,1)');
    const admission = db.prepare("INSERT INTO voice_admissions(id,call_id,user_id,session_key,request_id,joined_at,lease_until,state,media_state,observed_at,ended_at) VALUES(?,?,?,'synthetic',?,?,?,?,?,?,?)");
    const others = db.prepare('SELECT id FROM users ORDER BY id LIMIT 6').all();
    for (let i = 0; i < 5000; i++) {
      const stamp = time - 20000000 + Math.floor(i / 2) * 1000;
      audit.run('audit-' + i, i % 17 === 0 ? room : otherRoom, user, stamp);
      call.run('call-' + i, otherRoom, 'historical-' + i, stamp, stamp + 1000, stamp);
      admission.run('old-' + i, 'call-' + i, user, 'request-' + i, stamp, stamp + 1000, 'ended', 'ended', stamp, stamp + 1000);
    }
    call.run('current-call', room, 'current-room', time - 1000, null, time);
    for (const [i, person] of others.entries()) {
      admission.run('live-' + i, 'current-call', person.id, 'current-' + i, time - 1000, time + 75000, 'active', 'connected', time, null);
    }
    db.prepare("INSERT INTO web_push_subscriptions(id,user_id,session_hash,endpoint_hash,endpoint,label,created_at,enabled,public_key) VALUES('device',?,'session','hash','https://push.example.invalid','합성 기기',?,1,?)").run(user, at, pushKeys.publicKey);
    const baseline = db.prepare("INSERT INTO web_push_queue(subscription_id,notification_id,source_created_at,expires_at,state,next_attempt_at) VALUES('device',?,?,?,'baseline',?)");
    for (const source of sources) baseline.run(source.id, at, '2026-12-02T04:00:00.000Z', at);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return async id => {
    if (id === 'voice-audit') {
      const history = voice.audit(room);
      assert.equal(history.length, 50);
      return history;
    }
    if (id === 'voice-state') {
      const state = voice.channelState(room);
      assert.equal(state.call.participants.length, 6);
      return state;
    }
    assert.equal(id, 'push-discovery');
    await push.tick();
    assert.equal(sends, 0);
    const rows = db.prepare('SELECT state,COUNT(*) AS n FROM web_push_queue GROUP BY state').all();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].n, sources.length);
    assert.equal(rows[0].state, 'baseline');
    return { rows, sends };
  };
}
