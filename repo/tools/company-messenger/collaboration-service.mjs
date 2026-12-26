import { createUnitOfWork } from './unit-of-work.mjs';
import { randomUUID } from 'node:crypto';
import { createProductivityService } from './productivity-service.mjs';
import { createQueries } from './messenger-schema.mjs';

// All personal indexes point to live messages. They never keep copied message bodies.
export function createCollaborationService({ db, assert, textField, now, transaction, members, withMemberSnapshot = read => read(), authorizedChannelIds, membershipVisible, roleCanPost, readMessagePage, requireChannel, requireMessage, requirePosting, messageShape: baseMessageShape, publish, origin, fileTypeSql, integrated, resolveLink, backgroundJobsEnabled = true, workNotificationsEnabled = backgroundJobsEnabled, externalNotifications = null }) {
  assert(typeof backgroundJobsEnabled === 'boolean', 400, '백그라운드 작업 설정은 boolean이어야 합니다.');
  assert(typeof workNotificationsEnabled === 'boolean', 400, '업무 알림 설정은 boolean이어야 합니다.');
  const unitOfWork = createUnitOfWork(transaction);
  const { one, all, run } = createQueries(db);
  function activeUser(userId) { return members().find(user => user.id === userId) || null; }
  function accessible(userId, channelId) {
    if (!activeUser(userId)) return false;
    try { requireChannel(userId, channelId); return true; } catch { return false; }
  }
  function channelMembers(channelId) {
    const joined = new Set(all('SELECT user_id FROM memberships WHERE channel_id=?', channelId).map(row => row.user_id));
    return withMemberSnapshot(() => {
      const access = readAccess && readAccess([{ channel_id: channelId }], joined);
      const canRead = access?.accessible ?? accessible;
      return members().filter(user => joined.has(user.id) && canRead(user.id, channelId));
    });
  }
  function visibleRooms(userId) {
    const ids = all('SELECT channel_id FROM memberships WHERE user_id=?', userId).map(row => row.channel_id);
    return JSON.stringify([...(authorizedChannelIds ? authorizedChannelIds(userId, ids) : ids.filter(id => accessible(userId, id)))]);
  }
  // Page membership, ordering and hydration must see the same committed rows.
  // Only synchronous local reads run here. Adapters and reminder delivery run outside.
  function readSnapshot(read) {
    db.exec('SAVEPOINT collaboration_read');
    try { return withMemberSnapshot(read); } finally { db.exec('RELEASE collaboration_read'); }
  }
  function listPage(sql, args, query, key, shapePage) {
    const { offset, limit } = pagination(query);
    const rows = all(sql + ' LIMIT ? OFFSET ?', ...args, limit + 1, offset);
    const hasMore = rows.length > limit;
    return { [key]: shapePage(rows.slice(0, limit)), hasMore, nextOffset: hasMore ? offset + limit : null };
  }
  function mode(userId, channelId) { return one('SELECT mode FROM channel_notifications WHERE user_id=? AND channel_id=?', userId, channelId)?.mode || 'mentions'; }
  function pagination(query) {
    const offset = Number(query.get('offset') ?? 0), limit = Number(query.get('limit') ?? 50);
    assert(Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit >= 1 && limit <= 100, 400, '목록을 불러오지 못했어요. 다시 불러와 주세요.');
    return { offset, limit };
  }
  function kstDate(value, label) {
    assert(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value, 400, `‘${label}’ 칸에 2026-10-20처럼 날짜를 넣어 주세요.`);
    return value;
  }
  function workspaceLink(value, requestOrigin) {
    if (value === null || value === undefined) return null;
    assert(value && typeof value === 'object' && !Array.isArray(value), 400, '공유할 화면 링크가 맞지 않아요. 회사 화면에서 다시 공유해 주세요.');
    const title = textField(value.title, '화면 제목', 160, 1);
    assert(typeof value.url === 'string' && value.url.length <= 2000, 400, '공유할 화면 주소가 맞지 않아요. 회사 화면에서 다시 공유해 주세요.');
    let url;
    try { url = new URL(value.url, requestOrigin); } catch { assert(false, 400, '공유할 화면 주소가 맞지 않아요. 회사 화면에서 다시 공유해 주세요.'); }
    assert(url.origin === requestOrigin && url.pathname === '/' && !url.username && !url.password, 400, '회사 화면의 링크만 공유할 수 있어요.');
    const old = new URLSearchParams(url.hash.slice(1));
    assert(!url.hash || old.has('view'), 400, '공유할 화면 주소가 맞지 않아요. 회사 화면에서 다시 공유해 주세요.');
    assert(!url.hash || !url.search, 400, '공유할 화면 주소가 맞지 않아요. 회사 화면에서 다시 공유해 주세요.');
    const params = url.hash ? old : url.searchParams;
    const allowed = url.hash ? ['view', 'section', 'teamId', 'draftId'] : ['tab', 'section', 'teamId', 'draftId'];
    assert([...params.keys()].every(key => allowed.includes(key) && params.getAll(key).length === 1), 400, '공유 링크에 넣을 수 없는 정보가 있어요. 회사 화면에서 다시 공유해 주세요.');
    const view = params.get(url.hash ? 'view' : 'tab');
    assert(['marketing', 'overview', 'analysis', 'history', 'content', 'channels', 'studio'].includes(view), 400, '이 화면은 공유할 수 없어요. 공유할 수 있는 회사 화면을 골라 주세요.');
    const section = params.get('section'), teamId = params.get('teamId'), draftId = params.get('draftId');
    assert(!section || ['mine', 'team', 'all', 'summary', 'channels', 'library', 'plan', 'examples'].includes(section), 400, '공유할 화면의 구역이 맞지 않아요. 회사 화면에서 다시 공유해 주세요.');
    assert(!teamId || (section === 'team' && /^[a-zA-Z0-9_-]{1,100}$/.test(teamId)), 400, '공유할 팀 정보가 맞지 않아요. 회사 화면에서 다시 공유해 주세요.');
    assert(!draftId || (view === 'content' && section === 'plan' && /^[a-zA-Z0-9_-]{1,100}$/.test(draftId)), 400, '공유할 기획 정보가 맞지 않아요. 회사 화면에서 다시 공유해 주세요.');
    // Relative canonical links preserve company access checks and survive host/port changes.
    const normalized = new URLSearchParams({ view, ...(section ? { section } : {}), ...(teamId ? { teamId } : {}), ...(draftId ? { draftId } : {}) });
    return { title, url: `/#${normalized}`, kind: draftId ? 'content-review' : ['overview', 'analysis', 'history'].includes(view) ? 'report' : 'screen' };
  }
  function prepareMessage(body, channel, userId, prior = null, requestOrigin = origin?.()) {
    let ids = body.mentionIds;
    if (ids === undefined) {
      ids = prior ? all('SELECT user_id FROM message_mentions WHERE message_id=?', prior.id).map(row => row.user_id) : [];
      if (ids.length) {
        const allowed = new Set(channelMembers(channel.id).map(user => user.id));
        ids = ids.filter(id => allowed.has(id));
      }
    }
    assert(Array.isArray(ids) && ids.length <= 30 && ids.every(id => typeof id === 'string') && new Set(ids).size === ids.length, 400, '멘션은 한 번에 30명까지 할 수 있어요.');
    if (body.mentionIds !== undefined && ids.length) {
      const allowed = new Set(channelMembers(channel.id).map(user => user.id));
      assert(ids.every(id => allowed.has(id)), 404, '멘션한 크루가 이 대화방에 없어요. 멘션을 다시 골라 주세요.');
    }
    let link = body.workspaceLink === undefined ? (prior?.workspace_link ? JSON.parse(prior.workspace_link) : null) : workspaceLink(body.workspaceLink, requestOrigin);
    if (link) link = resolveLink({ userId, channelId: channel.id, workspaceLink: link });
    const ackRequired = body.ackRequired === undefined ? (prior ? Boolean(prior.ack_required) : channel.system_key === 'announcements') : body.ackRequired;
    assert(typeof ackRequired === 'boolean' && (!ackRequired || channel.system_key === 'announcements'), 400, '확인 요청은 공지에서만 쓸 수 있어요.');
    return { mentionIds: ids, workspaceLink: link, ackRequired };
  }
  function applyMessage(messageId, data, { edit = false } = {}) {
    run('UPDATE messages SET workspace_link=?,ack_required=? WHERE id=?', data.workspaceLink ? JSON.stringify(data.workspaceLink) : null, data.ackRequired ? 1 : 0, messageId);
    run('DELETE FROM message_mentions WHERE message_id=?', messageId);
    for (const userId of data.mentionIds) run('INSERT INTO message_mentions VALUES(?,?)', messageId, userId);
    if (edit) run('DELETE FROM announcement_acks WHERE message_id=?', messageId);
  }
  function notify(userId, message, kind, key) {
    return accessible(userId, message.channel_id) && insertNotification(userId, message, kind, key);
  }
  function insertNotification(userId, message, kind, key) {
    return Boolean(run('INSERT OR IGNORE INTO notifications(id,user_id,message_id,kind,dedupe_key,created_at) VALUES(?,?,?,?,?,?)', randomUUID(), userId, message.id, kind, key, now()).changes);
  }
  function notifyMessage(message, { edit = false } = {}) {
    const channel = one('SELECT * FROM channels WHERE id=?', message.channel_id), mentioned = new Set(all('SELECT user_id FROM message_mentions WHERE message_id=?', message.id).map(row => row.user_id));
    const parent = message.reply_to_id ? one('SELECT user_id FROM messages WHERE id=?', message.reply_to_id) : null;
    const changed = [];
    const writeNotifications = () => {
      const modes = new Map(all('SELECT user_id,mode FROM channel_notifications WHERE channel_id=?', channel.id).map(row => [row.user_id, row.mode]));
      for (const member of channelMembers(channel.id)) {
        const preference = modes.get(member.id) || 'mentions';
        if (member.id === message.user_id || preference === 'mute') continue;
        const kind = mentioned.has(member.id) ? 'mention' : edit ? null : parent?.user_id === member.id ? 'reply' : channel.kind === 'dm' ? 'dm' : preference === 'all' ? 'message' : null;
        if (kind && insertNotification(member.id, message, kind, `message:${message.id}:${member.id}:${kind}`)) changed.push(member.id);
      }
    };
    unitOfWork.run(({ afterCommit }) => {
      writeNotifications();
      afterCommit(() => { for (const userId of changed) publish('notification', channel.id, userId); });
    });
  }
  function reminderShape(row) { return row ? { id: row.id, messageId: String(row.message_id), channelId: row.channel_id ?? one('SELECT channel_id FROM messages WHERE id=?', row.message_id)?.channel_id, remindAt: row.remind_at, createdAt: row.created_at, deliveredAt: row.delivered_at } : null; }
  const readAccess = membershipVisible && roleCanPost && createPageAccessReader({ all, members, membershipVisible, roleCanPost, integrated });
  const productivity = createProductivityService({ db, unitOfWork, assert, textField, now, transaction, activeUser, accessible, channelMembers, requireChannel, requireMessage, requirePosting, messageShape, publish, notify, mode, kstDate, pagination, listPage, visibleRooms, messagesById, readAccess, readSnapshot, backgroundJobsEnabled, workNotificationsEnabled });
  const { taskShape } = productivity;
  function messageShape(message, userId, options = {}) {
    return { ...baseMessageShape(message, userId), ...messageExtras(message, userId, options) };
  }
  function messageShapes(rows, userId, date = null) {
    if (readMessagePage) return readMessagePage(rows, userId, taskShape, date);
    return rows.map(row => messageShape(row, userId, { date }));
  }
  function messagesById(ids, userId, date = null) {
    if (!ids.length) return new Map();
    const rows = all('SELECT * FROM messages WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ids));
    return new Map(messageShapes(rows, userId, date).map(message => [message.id, message]));
  }
  function messageExtras(message, userId, options = {}) {
    const mentions = all('SELECT user_id FROM message_mentions WHERE message_id=?', message.id).map(row => activeUser(row.user_id)).filter(Boolean);
    const acknowledged = all('SELECT user_id FROM announcement_acks WHERE message_id=?', message.id).filter(row => accessible(row.user_id, message.channel_id));
    return formatMessageExtras(message, mentions, acknowledged.map(row => row.user_id), userId,
      Object.hasOwn(options, 'task') ? options.task : taskShape(one('SELECT * FROM message_tasks WHERE message_id=?', message.id), userId, false, options.date),
      Boolean(one('SELECT 1 FROM saved_messages WHERE message_id=? AND user_id=?', message.id, userId)),
      reminderShape(one('SELECT * FROM message_reminders WHERE message_id=? AND user_id=?', message.id, userId)));
  }
  function setExternalNotifications(adapter) {
    assert(adapter === null || (adapter && ['list', 'read', 'readAll'].every(key => typeof adapter[key] === 'function')), 400, '외부 업무 알림 연결을 확인해 주세요.');
    externalNotifications = adapter;
  }
  setExternalNotifications(externalNotifications);
  let personalNotifications = null;
  function setPersonalNotifications(adapter) { personalNotifications = adapter; }
  const newestNotification = (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
  function otherNotifications(userId) {
    const due = productivity.dueNotifications(userId).map(row => ({ ...row, _source: 'due' }));
    const external = (externalNotifications?.list(userId) || []).map(row => ({ ...row, _source: 'external' }));
    const personal = (personalNotifications?.list(userId) || []).map(row => ({ ...row, _source: 'personal' }));
    return [...due, ...external, ...personal];
  }
  function visibleNotifications(userId, { hydrate = true, id = null } = {}) {
    const select = `SELECT n.id,n.kind,n.message_id,n.created_at,n.read_at,m.channel_id
      FROM notifications n JOIN messages m ON m.id=n.message_id WHERE n.user_id=?`;
    let rows;
    if (id === null) {
      rows = all(select + ' AND m.channel_id IN (SELECT value FROM json_each(?)) ORDER BY n.created_at DESC,n.rowid', userId, visibleRooms(userId));
    } else {
      const row = one(select + ' AND n.id=?', userId, id);
      rows = row && accessible(userId, row.channel_id) ? [row] : [];
    }
    const shaped = hydrate && messagesById(rows.map(row => row.message_id), userId);
    const local = rows.map(row => ({ id: row.id, kind: row.kind, message: hydrate ? shaped.get(String(row.message_id)) : null,
      createdAt: row.created_at, readAt: row.read_at, _source: 'message' }));
    return [...local, ...otherNotifications(userId)].sort(newestNotification);
  }
  function notificationWindow(userId, roomIds, unreadOnly, start, size) {
    const from = `FROM notifications n JOIN messages m ON m.id=n.message_id
      WHERE n.user_id=? AND m.channel_id IN (SELECT value FROM json_each(?))
      ${unreadOnly ? "AND (n.read_at IS NULL OR n.read_at='')" : ''}`;
    const args = [userId, roomIds];
    const select = `SELECT n.id,n.kind,n.message_id AS messageId,n.created_at AS createdAt,n.read_at AS readAt ${from}`;
    const before = start > 0 ? 1 : 0;
    const rows = all(`${select} ORDER BY n.created_at DESC, n.rowid LIMIT ? OFFSET ?`, ...args, size + before + 1, start - before);
    const window = rows.slice(before, before + size);
    if (!window.length) return [];
    const first = window[0].createdAt, last = window.at(-1).createdAt;
    const cutsFirst = before && rows[0].createdAt === first;
    const cutsLast = rows.length > before + size && rows.at(-1).createdAt === last;
    if (!cutsFirst && !cutsLast) return window.sort(newestNotification);
    // One timestamp can straddle the SQL page. Sort only the affected ties
    // with the existing JS collation, including older, non-UUID identifiers.
    const ties = [...new Set([...(cutsFirst ? [first] : []), ...(cutsLast ? [last] : [])])];
    const tiedRows = all(`${select} AND n.created_at IN (SELECT value FROM json_each(?)) ORDER BY n.rowid`, ...args, JSON.stringify(ties));
    const skip = cutsFirst ? start - one(`SELECT COUNT(*) AS n ${from} AND n.created_at>?`, ...args, first).n : 0;
    return [...window.filter(row => !ties.includes(row.createdAt)), ...tiedRows].sort(newestNotification).slice(skip, skip + size);
  }
  function notificationPage(userId, query) {
    const { offset, limit } = pagination(query), unreadOnly = query.get('unread') === '1';
    // Personal invitations may refresh the company directory. Resolve them
    // before determining which rooms still contribute to the local page.
    const other = otherNotifications(userId);
    return readSnapshot(() => mergeNotificationPage(userId, other, unreadOnly, offset, limit));
  }
  function localUnreadCount(userId, roomIds) {
    return one(`SELECT COUNT(*) AS n FROM notifications n JOIN messages m ON m.id=n.message_id
      WHERE n.user_id=? AND (n.read_at IS NULL OR n.read_at='') AND m.channel_id IN (SELECT value FROM json_each(?))`, userId, roomIds).n;
  }
  function mergeNotificationPage(userId, other, unreadOnly, offset, limit) {
    const rooms = visibleRooms(userId);
    const unreadCount = localUnreadCount(userId, rooms) + other.filter(row => !row.readAt).length;
    const extra = unreadOnly ? other.filter(row => !row.readAt) : other;
    // Even when all adapter rows sort first, earlier local rows cannot reach this
    // page. One extra merged item answers hasMore without counting read history.
    const start = Math.max(0, offset - extra.length), skip = offset - start;
    const local = notificationWindow(userId, rooms, unreadOnly, start, skip + limit + 1);
    const candidates = [...local, ...extra].sort(newestNotification).slice(skip);
    const hasMore = candidates.length > limit;
    const page = candidates.slice(0, limit);
    const ids = page.filter(row => !row._source).map(row => row.messageId);
    const messages = ids.length ? all('SELECT * FROM messages WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ids)) : [];
    const shaped = new Map(messages.length ? messageShapes(messages, userId).map(message => [message.id, message]) : []);
    const items = page.map(({ _source, ...row }) => {
      if (_source) return row;
      const { messageId, ...notification } = row;
      return { ...notification, message: shaped.get(String(messageId)) };
    });
    return { items, hasMore, nextOffset: hasMore ? offset + limit : null, unreadCount };
  }
  function unreadCount(userId) {
    // Count notification rows, not messages: one message can have several kinds.
    // Keep the same live room authorization without constructing message details.
    const messages = readSnapshot(() => localUnreadCount(userId, visibleRooms(userId)));
    const other = [...productivity.dueNotifications(userId), ...(externalNotifications?.list(userId) || []), ...(personalNotifications?.list(userId) || [])];
    return messages + other.filter(row => !row.readAt).length;
  }
  function markSelectedRead(userId, selected) {
    const pending = [];
    const flush = () => {
      if (pending.length === 1) {
        const [[id, timestamp]] = pending;
        run('UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND user_id=?', timestamp, id, userId);
      } else if (pending.length) {
        // Each notification retains its own clock observation, including
        // already-read rows. A bounded object also supports arbitrary legacy IDs.
        run(`UPDATE notifications AS n SET read_at=COALESCE(n.read_at,item.value)
          FROM json_each(?) item WHERE n.id=item.key AND n.user_id=?`, JSON.stringify(Object.fromEntries(pending)), userId);
      }
      pending.length = 0;
    };
    transaction(() => {
      for (const row of selected) {
        if (row._source === 'message') {
          const timestamp = now();
          // A legacy SQL NULL never matched the original WHERE id=? update.
          if (row.id !== null) pending.push([row.id, timestamp]);
          if (pending.length === 250) flush();
        } else if (row._source === 'due') {
          flush();
          productivity.readDueNotification(userId, row.id);
        }
      }
      flush();
    });
  }
  function notificationsForPush(userId) {
    if (!activeUser(userId)) return [];
    // Adapters can refresh the directory. Inspect room preferences after all of
    // them have returned, in the same order as the per-notification checks.
    const rows = visibleNotifications(userId);
    const rooms = new Set(rows.map(row => row.message?.channelId).filter(Boolean));
    const blocked = new Set(rooms.size ? all(`SELECT room.value AS id FROM json_each(?) room
      LEFT JOIN channels c ON c.id=room.value
      LEFT JOIN channel_notifications n ON n.channel_id=room.value AND n.user_id=?
      WHERE (c.deleted_at IS NOT NULL AND c.deleted_at<>'') OR n.mode='mute'`,
      JSON.stringify([...rooms]), userId).map(row => row.id) : []);
    return rows.filter(row => row.pushEligible !== false && !blocked.has(row.message?.channelId))
      .map(({ _source, ...row }) => row);
  }
  function deliverReminders() {
    // Notifications/reminders GET must not drain restored pending reminders either.
    if (!workNotificationsEnabled) return;
    productivity.deliverDueDigests();
    const changed = [];
    transaction(() => {
      for (const row of all('SELECT r.*,m.channel_id FROM message_reminders r JOIN messages m ON m.id=r.message_id JOIN channels c ON c.id=m.channel_id WHERE c.deleted_at IS NULL AND r.delivered_at IS NULL AND r.remind_at<=? ORDER BY r.remind_at LIMIT 500', now())) {
        if (!accessible(row.user_id, row.channel_id)) { run('DELETE FROM message_reminders WHERE id=?', row.id); continue; }
        const message = one('SELECT * FROM messages WHERE id=?', row.message_id);
        if (notify(row.user_id, message, 'reminder', `reminder:${row.id}`)) changed.push([row.user_id, row.channel_id]);
        run('UPDATE message_reminders SET delivered_at=? WHERE id=? AND delivered_at IS NULL', now(), row.id);
      }
    });
    for (const [userId, channelId] of changed) publish('notification', channelId, userId);
  }
  function savedPage(userId, query) {
    return listPage(`SELECT m.* FROM saved_messages s JOIN messages m ON m.id=s.message_id
      WHERE s.user_id=? AND m.channel_id IN (SELECT value FROM json_each(?)) ORDER BY s.created_at DESC,s.message_id DESC`,
      [userId, visibleRooms(userId)], query, 'messages', rows => messageShapes(rows, userId));
  }
  function remindersPage(userId, query) {
    const status = query.get('status') || 'all'; assert(['all', 'pending', 'due'].includes(status), 400, '다시 볼 목록을 불러오지 못했어요. 새로고침해 주세요.');
    const filter = status === 'pending' ? "AND (r.delivered_at IS NULL OR r.delivered_at='')" : status === 'due' ? "AND r.delivered_at IS NOT NULL AND r.delivered_at<>''" : '';
    return listPage(`SELECT r.*,m.channel_id FROM message_reminders r JOIN messages m ON m.id=r.message_id
      WHERE r.user_id=? AND m.channel_id IN (SELECT value FROM json_each(?)) ${filter} ORDER BY r.remind_at,r.id`,
      [userId, visibleRooms(userId)], query, 'reminders', rows => {
        const messages = messagesById(rows.map(row => row.message_id), userId);
        return rows.map(row => ({ ...reminderShape(row), message: messages.get(String(row.message_id)) }));
      });
  }
  function tasksPage(userId, query) {
    const scope = query.get('scope') || 'mine', channelId = query.get('channelId'), status = query.get('status') || 'all';
    assert(['mine', 'channel', 'all'].includes(scope) && ['all', 'todo', 'doing', 'done'].includes(status), 400, '할 일 목록 조건을 다시 골라 주세요.');
    if (scope === 'channel') assert(channelId, 400, '할 일을 볼 대화방을 골라 주세요.'); if (channelId) requireChannel(userId, channelId);
    const filters = ['m.channel_id IN (SELECT value FROM json_each(?))'], args = [visibleRooms(userId)];
    if (scope === 'mine') { filters.push('t.assignee_id=?'); args.push(userId); }
    if (channelId) { filters.push('m.channel_id=?'); args.push(channelId); }
    if (status !== 'all') { filters.push('t.status=?'); args.push(status); }
    return listPage(`SELECT t.message_id FROM message_tasks t JOIN messages m ON m.id=t.message_id
      WHERE ${filters.join(' AND ')} ORDER BY (t.due_date IS NULL),t.due_date,t.created_at DESC,t.rowid`,
      args, query, 'tasks', rows => {
        const messages = messagesById(rows.map(row => row.message_id), userId);
        return rows.map(row => { const message = messages.get(String(row.message_id)); return { ...message.task, message }; });
      });
  }
  function searchPage(userId, query) {
    const q = textField(query.get('q') ?? '', '검색어', 200), channelId = query.get('channelId'), authorId = query.get('authorId'), from = query.get('from'), to = query.get('to'), fileType = query.get('fileType') || 'all';
    const { offset, limit } = pagination(query);
    if (channelId) requireChannel(userId, channelId);
    if (from) kstDate(from, '시작 날짜'); if (to) kstDate(to, '끝 날짜'); assert(!from || !to || from <= to, 400, '끝 날짜를 시작 날짜보다 뒤로 골라 주세요.');
    assert(!authorId || (typeof authorId === 'string' && authorId.length <= 100), 400, '작성자를 다시 골라 주세요.');
    assert(['all', 'any', 'image', 'video', 'audio', 'document', 'archive', 'other'].includes(fileType), 400, '파일 종류를 다시 골라 주세요.');
    const escaped = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const rows = all(`SELECT m.* FROM messages m JOIN memberships c ON c.channel_id=m.channel_id AND c.user_id=? JOIN channels r ON r.id=m.channel_id WHERE r.deleted_at IS NULL AND (r.scope<>'team' OR ?=1) AND m.body LIKE ? ESCAPE '\\' AND (? IS NULL OR m.channel_id=?) AND (? IS NULL OR m.user_id=?) AND (? IS NULL OR m.created_at>=?) AND (? IS NULL OR m.created_at<?) AND (?='all' OR EXISTS(SELECT 1 FROM files f WHERE f.message_id=m.id AND (?='any' OR (${fileTypeSql})=?))) ORDER BY m.id DESC LIMIT ? OFFSET ?`, userId, integrated ? 1 : 0, escaped, channelId, channelId, authorId, authorId, from, from ? new Date(`${from}T00:00:00+09:00`).toISOString() : null, to, to ? new Date(Date.parse(`${to}T00:00:00+09:00`) + 86400000).toISOString() : null, fileType, fileType, fileType, limit + 1, offset);
    return { messages: messageShapes(rows.slice(0, limit), userId), hasMore: rows.length > limit, nextOffset: rows.length > limit ? offset + limit : null };
  }
  const listReaders = new Map([['/api/saved', savedPage], ['/api/reminders', remindersPage], ['/api/tasks', tasksPage], ['/api/search', searchPage]]);
  function personalMutation(p, method) {
    return (method === 'PATCH' && p === '/api/workday/notifications') || (method === 'POST' && p === '/api/catch-up/read') || (method === 'POST' && /^\/api\/channels\/[^/]+\/(leave|restore)$/.test(p)) || (method === 'PATCH' && /^\/api\/channels\/[^/]+\/notifications$/.test(p)) || (method === 'POST' && /^\/api\/notifications\/(?:[^/]+\/read|read-all)$/.test(p)) || (['POST', 'DELETE'].includes(method) && /^\/api\/messages\/\d+\/save$/.test(p)) || (['PUT', 'DELETE'].includes(method) && /^\/api\/messages\/\d+\/reminder$/.test(p)) || (method === 'POST' && /^\/api\/messages\/\d+\/ack$/.test(p));
  }
  async function handle({ p, method, url, user, readBody, respond }) {
    if (await productivity.handle({ p, method, url, user, readBody, respond })) return true;
    let match = p.match(/^\/api\/channels\/([^/]+)\/notifications$/);
    if (match && ['GET', 'PATCH'].includes(method)) {
      const body = method === 'PATCH' ? await readBody() : null;
      requireChannel(user.id, match[1]);
      if (body) { assert(['all', 'mentions', 'mute'].includes(body.mode), 400, '알림 설정을 다시 골라 주세요.'); run('INSERT INTO channel_notifications VALUES(?,?,?) ON CONFLICT(channel_id,user_id) DO UPDATE SET mode=excluded.mode', match[1], user.id, body.mode); publish('notification', match[1], user.id); }
      respond(200, { mode: mode(user.id, match[1]) }); return true;
    }
    if (p === '/api/notifications' && method === 'GET') {
      deliverReminders();
      respond(200, withMemberSnapshot(() => notificationPage(user.id, url.searchParams))); return true;
    }
    if (method === 'POST' && (p === '/api/notifications/read-all' || (match = p.match(/^\/api\/notifications\/([^/]+)\/read$/)))) {
      await readBody();
      let notificationId = null;
      if (p !== '/api/notifications/read-all') {
        try { notificationId = decodeURIComponent(match[1]); } catch { assert(false, 400, '알림 주소가 맞지 않아요. 알림 목록을 새로 불러와 주세요.'); }
      }
      const rows = visibleNotifications(user.id, { hydrate: false, id: notificationId });
      if (p !== '/api/notifications/read-all') assert(rows.some(row => row.id === notificationId), 404, '알림을 찾지 못했어요. 알림 목록을 새로 불러와 주세요.');
      const selected = rows.filter(row => p === '/api/notifications/read-all' || row.id === notificationId);
      markSelectedRead(user.id, selected);
      // Personal source authorization can synchronize the company roster too.
      for (const row of selected) if (row._source === 'personal') personalNotifications.read(user.id, row.id);
      // Customer notifications live in the company database. Never put those
      // writes inside the messenger SQLite transaction.
      if (p === '/api/notifications/read-all') externalNotifications?.readAll(user.id);
      else if (selected[0]?._source === 'external') externalNotifications.read(user.id, selected[0].id);
      publish('notification', null, user.id); respond(200, { ok: true, unreadCount: unreadCount(user.id) }); return true;
    }
    match = p.match(/^\/api\/messages\/(\d+)\/(ack|acks|task|save|reminder)$/);
    if (match) {
      const [,, action] = match;
      const valid = (action === 'ack' && method === 'POST') || (action === 'acks' && method === 'GET') || (action === 'task' && ['POST', 'PATCH'].includes(method)) || (action === 'save' && ['POST', 'DELETE'].includes(method)) || (action === 'reminder' && ['PUT', 'DELETE'].includes(method));
      if (!valid) return false;
      const body = ['POST', 'PATCH', 'PUT'].includes(method) ? await readBody() : {};
      const message = requireMessage(match[1], user.id), channel = requireChannel(user.id, message.channel_id);
      if (action === 'ack' || action === 'acks') {
        assert(channel.system_key === 'announcements' && message.ack_required, 400, '확인 요청이 없는 공지예요.');
        if (action === 'ack') { run('INSERT OR IGNORE INTO announcement_acks VALUES(?,?,?)', message.id, user.id, now()); publish('message', channel.id); respond(200, { acknowledged: true, message: messageShape(requireMessage(match[1], user.id), user.id) }); }
        else {
          const people = channelMembers(channel.id), entries = new Map(all('SELECT user_id,acknowledged_at FROM announcement_acks WHERE message_id=?', message.id).map(row => [row.user_id, row.acknowledged_at]));
          respond(200, { total: people.length, acknowledged: people.filter(member => entries.has(member.id)).map(member => ({ user: member, acknowledgedAt: entries.get(member.id) })), pending: people.filter(member => !entries.has(member.id)) });
        }
      } else if (action === 'save') {
        if (method === 'POST') run('INSERT OR IGNORE INTO saved_messages VALUES(?,?,?)', message.id, user.id, now());
        else run('DELETE FROM saved_messages WHERE message_id=? AND user_id=?', message.id, user.id);
        publish('message', channel.id, user.id); respond(200, { saved: method === 'POST' });
      } else if (action === 'reminder') {
        if (method === 'PUT' && !workNotificationsEnabled) {
          const message = '회사 업무 알림이 꺼져 있어 예약할 수 없어요. 관리자에게 켜 달라고 해 주세요.';
          throw Object.assign(new Error(message), { status: 503, publicMessage: message, code: 'SYNK_WORK_NOTIFICATIONS_PAUSED' });
        }
        const existing = one('SELECT * FROM message_reminders WHERE message_id=? AND user_id=?', message.id, user.id);
        if (method === 'DELETE') {
          transaction(() => { if (existing) run('DELETE FROM notifications WHERE user_id=? AND dedupe_key=?', user.id, `reminder:${existing.id}`); run('DELETE FROM message_reminders WHERE message_id=? AND user_id=?', message.id, user.id); });
          publish('notification', channel.id, user.id); respond(200, { reminder: null });
        } else {
          assert(typeof body.remindAt === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(body.remindAt), 400, '다시 볼 시간을 읽지 못했어요. 시간을 새로 골라 주세요.');
          kstDate(body.remindAt.slice(0, 10), '다시 볼 날짜');
          const stamp = Date.parse(body.remindAt);
          assert(Number.isFinite(stamp) && stamp > Date.parse(now()) && stamp <= Date.parse(now()) + 5 * 366 * 86400000, 400, '다시 볼 시간은 지금 이후 5년 안으로 골라 주세요.');
          transaction(() => { if (existing) { run('DELETE FROM notifications WHERE user_id=? AND dedupe_key=?', user.id, `reminder:${existing.id}`); run('DELETE FROM message_reminders WHERE id=?', existing.id); } run('INSERT INTO message_reminders(id,message_id,user_id,remind_at,created_at) VALUES(?,?,?,?,?)', randomUUID(), message.id, user.id, new Date(stamp).toISOString(), now()); });
          publish('message', channel.id, user.id); respond(200, { reminder: reminderShape(one('SELECT * FROM message_reminders WHERE message_id=? AND user_id=?', message.id, user.id)) });
        }
      } else {
        const result = productivity.upsertTask({ messageId: message.id, userId: user.id, body, method });
        respond(result.created ? 201 : 200, { task: result.task });
      }
      return true;
    }
    if (method === 'GET') {
      if (p === '/api/reminders') deliverReminders();
      const reader = listReaders.get(p);
      if (reader) { respond(200, readSnapshot(() => reader(user.id, url.searchParams))); return true; }
    }
    return false;
  }
  return { unitOfWork, readSnapshot, prepareMessage, applyMessage, notifyMessage, messageShape, messageShapes, messageExtras, notificationMode: mode, unreadCount, deliverReminders, personalMutation, handle, productivity, setExternalNotifications, setPersonalNotifications, notificationsForPush, notifyExternal: userId => publish('notification', null, userId) };
}

function byMessage(rows) {
  const result = new Map();
  for (const row of rows) {
    const group = result.get(row.message_id);
    if (group) group.push(row);
    else result.set(row.message_id, [row]);
  }
  return result;
}

export function formatBaseMessage(m, { user, files, reactions, parent, parentUser, parentFiles, replyCount, pin, pinnedBy }) {
  const replyToId = m.reply_to_id ? String(m.reply_to_id) : null;
  return {
    id: String(m.id), channelId: m.channel_id, body: m.body, user, files,
    createdAt: m.created_at, editedAt: m.edited_at, reactions, replyToId,
    replyTo: replyToId ? { id: replyToId, body: parent?.body || '', user: parentUser, files: parentFiles, deleted: !parent } : null,
    replyCount, pinned: Boolean(pin), pinnedAt: pin?.created_at || null, pinnedBy,
  };
}

function formatMessageExtras(message, mentions, acknowledgers, userId, task, saved, reminder, result = {}) {
  result.mentions = mentions;
  result.workspaceLink = message.workspace_link ? JSON.parse(message.workspace_link) : null;
  result.task = task;
  result.saved = saved;
  result.reminder = reminder;
  result.ackRequired = Boolean(message.ack_required);
  result.acknowledged = acknowledgers.includes(userId);
  result.ackCount = acknowledgers.length;
  return result;
}

function createPageAccessReader({ all, members, membershipVisible, roleCanPost, integrated }) {
  return function readAccess(rows, participants, peopleOnPage = members()) {
    const channelIds = new Set();
    for (const row of rows) channelIds.add(row.channel_id);
    const people = new Map();
    for (const person of peopleOnPage) people.set(person.id, person);
    const activeUser = id => people.get(id) || null;
    const roomAccess = new Map();
    for (const row of all(`SELECT c.*, (SELECT json_group_array(m.user_id) FROM memberships m
        WHERE m.channel_id=c.id AND m.user_id IN (SELECT value FROM json_each(?))) AS participant_ids
      FROM json_each(?) page CROSS JOIN channels c ON c.id=page.value`,
      JSON.stringify([...participants]), JSON.stringify([...channelIds]))) {
      roomAccess.set(row.id, { row, joined: new Set(JSON.parse(row.participant_ids)) });
    }
    function accessible(id, channel) {
      const access = roomAccess.get(channel);
      return Boolean(people.has(id) && access?.joined.has(id) && membershipVisible(access.row, id));
    }
    const canPost = (id, channel) => accessible(id, channel) && roleCanPost(roomAccess.get(channel).row, integrated ? activeUser(id).companyRole : activeUser(id).role);

    return { activeUser, accessible, canPost, channelIds };
  };
}

// The caller has already selected a page. Recheck its rooms in bulk and keep
// related messages in the same room as the row that references them.
export function createMessagePageReader({ all, assert, members, pageMembers = members, publicUser, fileShape, membershipVisible, roleCanPost, integrated }) {
  const readAccess = createPageAccessReader({ all, members, membershipVisible, roleCanPost, integrated });
  return function readMessagePage(rows, userId, taskShape, date = null) {
    if (!rows.length) return [];
    const messages = new Map();
    for (const row of rows) messages.set(row.id, row);
    const ids = JSON.stringify([...messages.keys()]);
    const inPage = 'IN (SELECT value FROM json_each(?))';
    const tasks = new Map(all('SELECT t.* FROM json_each(?) page CROSS JOIN message_tasks t ON t.message_id=page.value', ids).map(row => [row.message_id, row]));
    const ackRows = all('SELECT a.message_id,a.user_id FROM json_each(?) page CROSS JOIN announcement_acks a ON a.message_id=page.value', ids);
    const acks = byMessage(ackRows);
    const participants = new Set([userId, ...ackRows.map(row => row.user_id)]);
    for (const task of tasks.values()) {
      participants.add(task.assignee_id);
      if (task.reviewer_id) participants.add(task.reviewer_id);
    }
    const references = [];
    for (const row of rows) {
      if (row.reply_to_id && !messages.has(row.reply_to_id)) references.push([row.reply_to_id, row.channel_id]);
    }
    for (const task of tasks.values()) {
      if (task.result_message_id && !messages.has(task.result_message_id)) references.push([task.result_message_id, messages.get(task.message_id).channel_id]);
    }
    if (references.length) {
      for (const row of all(`SELECT DISTINCT m.* FROM json_each(?) ref JOIN messages m
        ON m.id=json_extract(ref.value,'$[0]') AND m.channel_id=json_extract(ref.value,'$[1]')`, JSON.stringify(references))) messages.set(row.id, row);
    }
    const fileRows = byMessage(all(`SELECT f.* FROM json_each(?) page CROSS JOIN files f ON f.message_id=page.value
      JOIN messages m ON m.id=f.message_id AND m.channel_id=f.channel_id ORDER BY f.message_id,f.created_at,f.id`, JSON.stringify([...messages.keys()])));
    const filesFor = id => fileRows.get(id)?.map(fileShape) || [];
    // Pins, saves and reminders are each at most one row per message and reader.
    const stateById = new Map(all(`SELECT page.value AS id,p.user_id AS pinned_by,p.created_at AS pinned_at,
        s.message_id IS NOT NULL AS saved,r.id AS reminder_id,r.message_id AS reminder_message_id,
        r.remind_at,r.created_at AS reminder_created_at,r.delivered_at
      FROM json_each(?) page LEFT JOIN message_pins p ON p.message_id=page.value
      LEFT JOIN saved_messages s ON s.message_id=page.value AND s.user_id=?
      LEFT JOIN message_reminders r ON r.message_id=page.value AND r.user_id=?
      WHERE p.message_id IS NOT NULL OR s.message_id IS NOT NULL OR r.message_id IS NOT NULL`, ids, userId, userId)
      .map(state => [state.id, state]));
    // Count matching children directly, including for pages crossing room boundaries.
    const replyCounts = new Map(all(`SELECT child.reply_to_id,COUNT(*) AS n FROM json_each(?) page
      CROSS JOIN messages child ON child.reply_to_id=page.value JOIN messages parent
      ON parent.id=child.reply_to_id AND parent.channel_id=child.channel_id GROUP BY child.reply_to_id`,
      ids).map(row => [row.reply_to_id, row.n]));
    const mentionRows = all(`SELECT m.message_id,m.user_id FROM json_each(?) page CROSS JOIN message_mentions m ON m.message_id=page.value ORDER BY m.message_id,m.user_id`, ids);
    const mentions = byMessage(mentionRows);
    const peopleIds = new Set(participants);
    for (const message of messages.values()) peopleIds.add(message.user_id);
    for (const task of tasks.values()) peopleIds.add(task.creator_id);
    for (const mention of mentionRows) peopleIds.add(mention.user_id);
    for (const state of stateById.values()) if (state.pinned_by != null) peopleIds.add(state.pinned_by);
    const { activeUser, accessible, canPost, channelIds } = readAccess(rows, participants, pageMembers(peopleIds));
    for (const channelId of channelIds) assert(accessible(userId, channelId), 404, '대화방을 찾지 못했어요. 대화 목록을 새로 불러와 주세요.');
    const page = { messageById: id => messages.get(id), accessible, activeUser, canPost };
    // Departed senders and pinners keep their historical messenger identity.
    const former = new Set();
    for (const message of messages.values()) if (!activeUser(message.user_id)) former.add(message.user_id);
    for (const state of stateById.values()) if (state.pinned_by != null && !activeUser(state.pinned_by)) former.add(state.pinned_by);
    const historical = new Map();
    if (former.size) {
      for (const row of all(`SELECT * FROM users WHERE id ${inPage}`, JSON.stringify([...former]))) historical.set(row.id, publicUser(row));
    }
    const author = id => activeUser(id) || historical.get(id) || null;
    const reactions = byMessage(all(`SELECT r.message_id,r.emoji,COUNT(*) AS count,MAX(r.user_id=?) AS mine FROM json_each(?) page
      CROSS JOIN reactions r ON r.message_id=page.value GROUP BY r.message_id,r.emoji ORDER BY r.message_id,r.emoji`, userId, ids));
    return rows.map(m => {
      const reference = messages.get(m.reply_to_id);
      const parent = reference?.channel_id === m.channel_id ? reference : null;
      const state = stateById.get(m.id);
      const pin = state?.pinned_by == null ? null : { created_at: state.pinned_at };
      const base = formatBaseMessage(m, {
        user: author(m.user_id), files: filesFor(m.id),
        reactions: reactions.get(m.id)?.map(r => ({ emoji: r.emoji, count: r.count, mine: Boolean(r.mine) })) || [],
        parent, parentUser: parent ? author(parent.user_id) : null, parentFiles: parent ? filesFor(parent.id) : [],
        replyCount: replyCounts.get(m.id) || 0, pin, pinnedBy: pin ? author(state.pinned_by) : null,
      });
      return formatMessageExtras(m, mentions.get(m.id)?.map(row => activeUser(row.user_id)).filter(Boolean) || [],
        acks.get(m.id)?.map(row => row.user_id).filter(id => accessible(id, m.channel_id)) || [], userId,
        taskShape(tasks.get(m.id), userId, false, date, page), Boolean(state?.saved),
        state?.reminder_message_id != null ? { id: state.reminder_id, messageId: String(m.id), channelId: m.channel_id, remindAt: state.remind_at, createdAt: state.reminder_created_at, deliveredAt: state.delivered_at } : null, base);
    });
  };
}
