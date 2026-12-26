import { createHash } from 'node:crypto';

// Reuse the original message/task/receipt tables. Only publication leaves the
// transaction; task and ordinary chat notifications are durable together.
export function createDirectTaskService({ db, assert, textField, validateRequestId, now, requirePosting, channelShape, channelMembers, readChannelList, collaboration, messageShape, publish = () => {}, onPublishError = () => {} }) {
  const { unitOfWork } = collaboration;
  db.exec('CREATE TABLE IF NOT EXISTS direct_task_cancellations (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, request_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(user_id, request_id))');
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const fields = new Set(['requestId', 'channelId', 'title', 'body', 'assigneeId', 'reviewerId', 'dueDate']);
  function options(userId) {
    const date = new Date(Date.parse(now()) + 9 * 3600000).toISOString().slice(0, 10);
    if (readChannelList) {
      const { channels, membersFor, canPost } = readChannelList(userId, { creationOrder: true });
      return { date, channels: channels.filter(channel => canPost(channel.id, userId)).map(channel => ({
        ...channel, taskAssignees: membersFor(channel.id).filter(person => canPost(channel.id, person.id)),
      })) };
    }
    const channels = db.prepare('SELECT c.* FROM channels c JOIN memberships m ON m.channel_id=c.id WHERE m.user_id=? ORDER BY c.created_at,c.id').all(userId).flatMap(channel => {
      try { requirePosting(userId, channel.id); } catch { return []; }
      const taskAssignees = channelMembers(channel.id).filter(person => {
        try { requirePosting(person.id, channel.id); return true; } catch { return false; }
      });
      return [{ ...channelShape(channel, userId), taskAssignees }];
    });
    return { date, channels };
  }
  function create(userId, input) {
    assert(input && typeof input === 'object' && !Array.isArray(input) && Object.keys(input).every(key => fields.has(key)), 400, '업무 등록 정보가 맞지 않아요. 새로고침한 뒤 다시 등록해 주세요.');
    const channelId = textField(input.channelId, '업무를 남길 대화방', 200, 1);
    const channel = requirePosting(userId, channelId);
    const requestId = validateRequestId(input.requestId, '업무 등록');
    const title = textField(input.title, '업무 제목', 200, 1), body = textField(input.body, '요청 내용', 8000, 1);
    const payload = { kind: 'direct-task-v1', channelId, title, body, assigneeId: input.assigneeId, reviewerId: input.reviewerId ?? null, dueDate: input.dueDate ?? null };
    const fingerprint = createHash('sha256').update(JSON.stringify(payload)).digest('hex'), receiptId = 'direct-task:' + requestId;
    return unitOfWork.run(() => {
      // Namespace and actor-wide lookup also reject a reused UUID with a
      // different room, while ordinary message UUIDs remain independent.
      const prior = one('SELECT * FROM message_send_requests WHERE user_id=? AND request_id=?', userId, receiptId);
      const cancelled = one('SELECT 1 FROM direct_task_cancellations WHERE user_id=? AND request_id=?', userId, receiptId);
      assert(!cancelled && prior?.state !== 'cancelled', 410, '처음 등록한 업무가 지워졌거나 취소됐어요. 새 업무로 등록해 주세요.');
      if (prior) {
        assert(prior.payload_hash === fingerprint, 409, '다른 업무와 등록 정보가 겹쳐 등록하지 않았어요. 새로고침한 뒤 다시 등록해 주세요.');
        const message = prior.state === 'sent' && prior.message_id && one('SELECT * FROM messages WHERE id=?', prior.message_id);
        const task = message && collaboration.productivity.getTask(String(message.id), userId);
        assert(message && task, 410, '처음 등록한 업무가 지워졌거나 취소됐어요. 새 업무로 등록해 주세요.');
        return { message: messageShape(message, userId), task, created: false };
      }
      const extras = collaboration.prepareMessage({}, channel, userId);
      const messageId = Number(db.prepare('INSERT INTO messages(channel_id,user_id,body,created_at,reply_to_id) VALUES(?,?,?,?,NULL)').run(channelId, userId, body, now()).lastInsertRowid);
      collaboration.applyMessage(messageId, extras);
      const task = collaboration.productivity.upsertTask({ messageId: String(messageId), userId, body: { title, assigneeId: payload.assigneeId, reviewerId: payload.reviewerId, dueDate: payload.dueDate, stage: 'requested' }, method: 'POST' }).task;
      const message = one('SELECT * FROM messages WHERE id=?', messageId);
      collaboration.notifyMessage(message);
      db.prepare('INSERT INTO message_send_requests(user_id,channel_id,request_id,payload_hash,message_id,created_at) VALUES(?,?,?,?,?,?)').run(userId, channelId, receiptId, fingerprint, messageId, now());
      return { message: messageShape(message, userId), task, created: true };
    }, { onPublishError });
  }
  // Takes back a task this person registered when its source record is erased (a deleted website inquiry).
  // Only the receipt's own message goes, as when its author deletes it; one already gone is not an error.
  function remove(userId, input) {
    assert(input && typeof input === 'object' && !Array.isArray(input) && Object.keys(input).every(key => ['requestId', 'messageId'].includes(key)), 400, '지울 업무 정보가 맞지 않아요. 새로고침한 뒤 다시 해 주세요.');
    const requestId = validateRequestId(input.requestId, '업무 등록');
    const receiptId = 'direct-task:' + requestId;
    return unitOfWork.run(({ afterCommit }) => {
      const receipt = one('SELECT * FROM message_send_requests WHERE user_id=? AND request_id=?', userId, receiptId);
      const message = receipt?.state === 'sent' && receipt.message_id ? one('SELECT * FROM messages WHERE id=?', receipt.message_id) : null;
      if (!message) {
        // 대화방 소속 여부와 무관하게 전용 취소 표에 (user_id, request_id)를 원자 기록해 뒤늦은 create()를 410으로 차단한다.
        // 반환 모양은 기존 계약({ removed: false })을 그대로 유지한다.
        db.prepare('INSERT OR IGNORE INTO direct_task_cancellations(user_id,request_id,created_at) VALUES(?,?,?)').run(userId, receiptId, now());
        if (receipt && receipt.state !== 'cancelled') {
          db.prepare("UPDATE message_send_requests SET state='cancelled',message_id=NULL WHERE user_id=? AND request_id=?").run(userId, receiptId);
        }
        return { removed: false };
      }
      assert(message.user_id === userId && (input.messageId === undefined || String(input.messageId) === String(message.id)), 409, '지울 업무가 등록한 업무와 달라요. 새로고침한 뒤 다시 해 주세요.');
      assert(!one('SELECT 1 FROM files WHERE message_id=? LIMIT 1', message.id), 409, '파일이 붙은 업무라 저절로 지우지 않았어요. 메신저에서 그 업무를 직접 지워 주세요.');
      collaboration.productivity.assertMessageMutable(message.id);
      db.prepare('DELETE FROM messages WHERE id=?').run(message.id);
      db.prepare('INSERT OR IGNORE INTO direct_task_cancellations(user_id,request_id,created_at) VALUES(?,?,?)').run(userId, receiptId, now());
      db.prepare("UPDATE message_send_requests SET state='cancelled',message_id=NULL WHERE user_id=? AND request_id=?").run(userId, receiptId);
      afterCommit(() => publish('message', message.channel_id));
      return { removed: true, messageId: String(message.id) };
    }, { onPublishError });
  }
  return { options, create, remove };
}
