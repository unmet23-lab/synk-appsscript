// The second page of every offset-based list exercises ordering beyond its first slice.
export function cases(f) {
  const room = '/api/channels/' + encodeURIComponent(f.room);
  const hidden = '/api/channels/' + encodeURIComponent(f.hiddenRoom);
  const search = encodeURIComponent(f.search);
  const cases = [];
  function route(id, path, nonempty, options = {}) {
    cases.push({ id, path, nonempty, status: 200, ...options });
  }
  route('bootstrap', '/api/bootstrap', 'channels');
  route('channels', '/api/channels', 'channels');
  route('channel-members', room + '/members', 'members');
  route('directory', '/api/directory', 'members');
  route('messages', room + '/messages', 'messages');
  route('messages-before', room + '/messages?before=' + f.previousCursor, 'messages');
  route('message-detail', '/api/messages/' + f.messageId, 'message');
  route('pins', room + '/pins', 'messages');
  route('replies', '/api/messages/' + f.replyParentId + '/replies', 'messages');
  route('notifications', '/api/notifications?limit=30', 'items');
  route('notifications-next', '/api/notifications?limit=30&offset=30', 'items');
  route('tasks-mine', '/api/tasks?scope=mine&limit=20', 'tasks');
  route('tasks-all', '/api/tasks?scope=all&limit=20&offset=20', 'tasks');
  route('tasks-channel', '/api/tasks?scope=channel&channelId=' + encodeURIComponent(f.room) + '&limit=20', 'tasks');
  route('create-options', '/api/tasks/create-options', 'channels');
  route('workday', '/api/workday', 'openTotal');
  route('catch-up', '/api/catch-up?since=0&limit=20', 'events');
  route('decisions', '/api/decisions?limit=20', 'decisions');
  route('saved', '/api/saved?limit=20', 'messages');
  route('reminders', '/api/reminders?limit=20', 'reminders');
  route('search', '/api/search?limit=20&q=' + search, 'messages');
  route('files', '/api/files?limit=20', 'files');
  route('voice', room + '/voice', 'permissions');
  route('voice-preferences', '/api/voice/preferences', 'preferences');
  const check = { contractOnly: true };
  route('search-filtered', '/api/search?limit=3&offset=1&channelId=' + encodeURIComponent(f.room) + '&q=' + search, 'messages', check);
  route('decisions-next', '/api/decisions?limit=2&offset=2&current=0', 'decisions', check);
  route('unread-next', '/api/notifications?limit=10&offset=10&unread=1', 'items', check);
  route('saved-next', '/api/saved?limit=2&offset=2', 'messages', check);
  route('tasks-next', '/api/tasks?scope=mine&offset=3&limit=3', 'tasks', check);
  route('viewer-reads', '/api/directory', 'members', { ...check, as: 'viewer' });
  route('save-message', '/api/messages/' + f.messageId + '/save', 'saved', { ...check, method: 'POST' });
  route('mark-read', room + '/read', 'ok', { ...check, method: 'POST', body: { messageId: String(f.messageId) } });
  route('read-notification', '/api/notifications/' + f.notificationId + '/read', 'ok', { method: 'POST' });
  route('paused-digest', '/api/workday/notifications', 'error', { ...check, method: 'PATCH',
    body: { enabled: true }, status: 503, code: 'SYNK_WORK_NOTIFICATIONS_PAUSED' });
  route('signed-out', '/api/channels', 'error', { ...check, as: 'none', status: 401 });
  route('hidden-messages', hidden + '/messages', 'error', { ...check, status: 404 });
  route('hidden-task-list', '/api/tasks?scope=channel&channelId=' + encodeURIComponent(f.hiddenRoom), 'error', { ...check, status: 404 });
  route('hidden-message', '/api/messages/' + f.hiddenMessageId, 'error', { ...check, status: 404 });
  route('invalid-limit', room + '/messages?limit=0', 'error', { ...check, status: 400 });
  route('invalid-tasks', '/api/tasks?status=other', 'error', { ...check, status: 400 });
  route('invalid-decisions', '/api/decisions?current=invalid', 'error', { ...check, status: 400 });
  route('viewer-write', room + '/messages', 'error', { ...check, method: 'POST', as: 'viewer', status: 403 });
  route('invalid-csrf', room + '/messages', 'error', { ...check, method: 'POST', csrf: 'invalid', status: 403 });
  route('unknown-delivery', room + '/messages/requests/11111111-1111-4111-8111-111111111111', 'error', { ...check, status: 404 });
  for (const id of ['voice-audit', 'voice-state', 'push-discovery']) {
    route(id, '/bench/' + id, null, { service: true });
  }
  return cases;
}
