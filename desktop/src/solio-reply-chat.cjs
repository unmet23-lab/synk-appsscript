'use strict';

/* 대화창에서 옮겨 온 손님 글의 답장(2026-12-24). 카톡이나 인스타그램처럼 앱과 이어지지 않는 대화도 메일과 같은 답장을 받는다.
   글을 메일함에서 읽은 것과 같은 꼴로 만들어 같은 글쓰기(solio-reply-ready.cjs의 compose)에 넘긴다. 답장 장부(estimate-outbox.cjs)에는 적지 않는다.
   보내는 것은 사장님이 그 대화창에 붙여 넣으시는 일이라, 언제 누구에게 나갔는지 앱은 모른다 */
const { inspectThread } = require('./estimate-domain.cjs');
const { cakeShop, cakeNote } = require('./solio-cake-inquiry.cjs');
const { shopNote } = require('./solio-order-shop.cjs');
const { tradeShop, extract, describe } = require('./solio-trade-order.cjs');
const { catalog } = require('./solio-studio-orders.cjs');
const { compose } = require('./solio-reply-ready.cjs');

/* 견적 비서가 업종마다 메일에서 더 읽어 두는 것(estimate-window.cjs)을 여기서도 읽는다 */
function threadOf(ctx, text, at) {
  const t = { ...inspectThread([{ id: 'chat', at, subject: '', text, outgoing: false }]), evidence: text };
  if (cakeShop(ctx.canon)) { const note = cakeNote(text); return note ? { ...t, orderFields: shopNote(note, text, ctx)?.fields } : t; }
  const kind = tradeShop(ctx.canon), note = kind ? extract(kind, text) : null;
  if (!note) return t;
  if (!note.fields) return { ...t, replyDraft: '' };
  const { draft, missing } = describe(kind, note.fields);
  return { ...t, orderFields: note.fields, replyDraft: draft, tradeMissing: missing.length };
}

/* text는 보낸 사람과 시각을 걷은 손님의 말이다. 글을 쓰지 못했으면 text가 비고 까닭이 why에 남는다. order는 견적일 때 가게 장부에 적을 값이다.
   held면 새로 받은 문의가 아니라 앞선 약속이나 돈, 불편, 권하는 이야기다 */
function chatReply({ ctx, store, W, text, now = Date.now() }) {
  let made;
  try { made = compose({ ctx, store, W, menu: catalog(ctx), t: threadOf(ctx, text, now), target: { said: text, texts: [text], whole: true, after: null, asks: true, files: 0, quote: null, chat: true }, now }); }
  catch { made = { kind: 'write', text: '', quote: null, open: [], why: ['답장을 미리 쓰지 못했습니다. 손님 글을 읽어 보고 답해 주세요.'] }; }
  const { kind, quote, open, why, need = '', item = '', order = null, held = false } = made;
  return { kind, text: made.text, quote, open, why, need, item, order, held };
}

/* 이 가게가 파는 것의 이름들. 복사해 두신 글이 우리 가게에 온 문의인지 가릴 때 쓴다 */
const menuOf = ctx => [...catalog(ctx).map(x => x.item), ...String(ctx.canon?.products || '').split(/[,;\n]/)].map(x => x.trim()).filter(Boolean).slice(0, 80);

module.exports = { chatReply, menuOf };
