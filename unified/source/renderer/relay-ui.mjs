// 일을 이어 주는 화면 셋(솔리오 통합 합류 설계 3-4절): 「이어 하기」 시트, 받는 고리, 「이어 받을 일」 표시.
// 0단계에는 꺼진 채로 넣는다. 켜는 값은 RELAY_UI_ON 하나이고, 꺼진 동안에는 화면도 만들지 않고 메인 채널도 부르지 않는다.
// 본문은 알림에 싣지 않는다. 받는 방이 사람의 누름 뒤에 자기 다리의 take로 꺼낸다
export const RELAY_UI_ON = false;

export const RELAY_TEXT = Object.freeze({
  sheet: '이어 하기', lead: '이 결과를 어디에서 이어 쓸지 고릅니다.', close: '닫기', none: '지금 이어서 쓸 수 있는 곳이 없습니다.',
  sent: '보냈습니다.', waiting: '받는 창이 비면 열 수 있게 두었습니다.',
  badge: n => `이어 받을 일 ${n}건`, replace: '지금 창을 닫고 이 일을 엽니다.', open: '닫고 열기', keep: '그대로 두기',
});
/* 막힌 까닭(3-6절). 화면에 뜨지 않아야 할 코드는 일반 문구로 둔다 */
const REASON = Object.freeze({
  RELAY_COMPARTMENT: '회사 칸의 자료라 개인 칸으로는 보낼 수 없습니다.',
  RELAY_SENSITIVE: '주민번호 같은 번호가 들어 있어 보내지 않았습니다. 그 부분을 지우고 다시 보내 주세요.',
  RELAY_SCOPE: '고객사 작업 자료라 내 기록을 남기는 곳으로는 보낼 수 없습니다.',
  RELAY_EXPIRED: '보낸 지 10분이 지나 내용을 지웠습니다. 다시 보내 주세요.',
  RELAY_RAISED: '민감한 내용이나 다른 사람의 글이 섞여 있어 이 방으로는 보낼 수 없습니다.',
  ACCOUNT_SWITCHING: '계정을 바꾸고 있습니다. 잠시 뒤 다시 눌러 주세요.',
  DATA_DELETING: '이 자료를 지우는 중입니다. 끝난 뒤 다시 열어 주세요.',
});
export const relaySay = code => REASON[code] || '보내지 못했습니다. 잠시 뒤 다시 눌러 주세요.';

/* bridge(): 메인 창의 relay 다리 {pending, offer, onArrived}. 3단계 전에는 없다.
   busy(to): 받을 자리가 차 있는가. openRoom(to, relayId): 그 방을 연다. shutRoom(to): 그 자리를 비운다. host(): 표시를 다는 자리 */
export function createRelayUi({ on = RELAY_UI_ON, doc = globalThis.document, bridge = () => null, host = () => null, busy = () => false, openRoom = () => false, shutRoom = () => {} } = {}) {
  const idle = Object.freeze({ on: false, start() { return false; }, openSheet() { return false; }, clear() {}, dispose() {}, waiting: () => 0 });
  if (on !== true) return idle;
  let queue = [], off = null, badge = null, sheet = null, asking = false, gen = 0;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const button = (text, cls, run) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', run); return b; };
  function shutSheet() { const s = sheet; sheet = null; if (!s) return; try { s.close?.(); } catch { /* 이미 닫혔다 */ } s.remove(); }
  function paint() {
    if (!queue.length) { asking = false; badge?.remove(); badge = null; return; }
    if (!badge) { badge = el('div', 'relay-badge'); badge.setAttribute('role', 'status'); }
    const next = queue[0];
    badge.replaceChildren(...(asking
      ? [el('p', 'relay-say', RELAY_TEXT.replace), button(RELAY_TEXT.open, 'relay-go', () => { shutRoom(next.to); take(next); }), button(RELAY_TEXT.keep, 'relay-quiet', () => { asking = false; paint(); })]
      : [button(RELAY_TEXT.badge(queue.length), 'relay-go', () => { if (busy(next.to)) { asking = true; paint(); } else take(next); })]));
    const at = host();
    if (at && badge.parentNode !== at) at.append(badge);
  }
  function take(item) { asking = false; if (openRoom(item.to, item.relayId) === true) queue = queue.filter(q => q !== item); paint(); }
  function arrive(item) {
    if (!item || typeof item.relayId !== 'string' || typeof item.to !== 'string' || queue.some(q => q.relayId === item.relayId)) return;
    if (!busy(item.to) && openRoom(item.to, item.relayId) === true) return;
    queue.push({ relayId: item.relayId, to: item.to, kind: item.kind, title: item.title });
    paint();
  }
  return {
    on: true,
    start() {
      const b = bridge();
      if (off || typeof b?.onArrived !== 'function') return false;
      const my = ++gen;
      off = b.onArrived(arrive);
      void Promise.resolve(b.pending?.()).then(list => { if (my === gen) for (const i of Array.isArray(list) ? list : []) arrive(i); }, () => {});
      return true;
    },
    /* targets: 지금 보낼 수 있는 곳 [{to, label, desc}]. input: offer에 실을 {workId, kind, title, summary, body} */
    openSheet({ targets = [], input = {} } = {}) {
      if (sheet) return false;
      const my = gen, node = sheet = el('dialog', 'relay-sheet'), say = el('p', 'relay-say', targets.length ? RELAY_TEXT.lead : RELAY_TEXT.none);
      say.setAttribute('role', 'status');
      node.setAttribute('aria-label', RELAY_TEXT.sheet);
      const rows = targets.map(t => {
        const b = button('', 'relay-row', async () => {
          for (const r of rows) r.disabled = true;
          let res = null;
          try { res = await bridge()?.offer?.({ ...input, to: t.to }); } catch { res = null; }
          if (my !== gen || sheet !== node) return;
          if (res?.ok === true) { say.textContent = res.state === 'waiting' ? RELAY_TEXT.waiting : RELAY_TEXT.sent; return; }
          say.textContent = relaySay(res?.code);
          for (const r of rows) r.disabled = false;
        });
        b.append(el('span', 'relay-name', t.label), el('span', 'relay-desc', t.desc || ''));
        return b;
      });
      node.append(el('h2', 'relay-title', RELAY_TEXT.sheet), say, ...rows, button(RELAY_TEXT.close, 'relay-quiet', shutSheet));
      node.addEventListener('cancel', e => { e.preventDefault(); shutSheet(); });
      doc.body.append(node);
      try { node.showModal(); } catch { node.setAttribute('open', ''); }
      return true;
    },
    waiting: () => queue.length,
    /* 계정 열쇠가 바뀌면 앞 계정의 시트와 표시를 거둔다 */
    clear() { gen += 1; queue = []; shutSheet(); paint(); },
    dispose() { gen += 1; queue = []; shutSheet(); paint(); if (off) { try { off(); } catch { /* 이미 풀렸다 */ } off = null; } },
  };
}
