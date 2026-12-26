'use strict';

/* 복사해 두신 손님 글을 한 번 읽는다(2026-12-24). 카톡처럼 앱과 이어지지 않는 대화에서 손님 글을 복사하고 솔리오를 앞으로 꺼내셨을 때 쓴다.
   켜 두셨는지는 업무 창구가 회원 파일에서 보고(solio-ops-host.cjs), 언제 볼지는 화면이 부탁한다(renderer/solio-copy-turn.mjs). 여기서는 솔리오가 앞으로 나온 때마다 한 번만 읽는다. 지켜보지 않는다.
   받은 문의로 보이지 않는 글은 이 함수를 나가지 않는다. 읽은 글은 파일에도 기록에도 남기지 않는다 */
const fs = require('node:fs'), path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { guestAsk } = require('./solio-copy-read.cjs');

/* 비밀번호 관리 앱이 살피지 말라고 붙여 두는 표시 */
const PRIVATE = ['ExcludeClipboardContentFromMonitorProcessing', 'Clipboard Viewer Ignore'].map(name => `electron application/osclipboard;format="${name}"`);
/* 글의 지문을 뜨는 법은 화면과 한 벌로 쓴다 */
const loadWords = () => import(pathToFileURL(path.join(__dirname, '../renderer/solio-copy-ask.mjs')).href);

/* 이 PC에서 마지막으로 로그인한 회원과, 그 회원으로 바뀐 뒤 처음 보인 글. 복사해 둔 글은 앱을 껐다 켜도 남으므로 이 PC에 적어 둔다. 회원 번호와 글은 지문으로만 적는다.
   left가 null이면 바뀐 뒤로 아직 아무 글도 보지 않은 것이고, 비어 있으면 앞 회원의 글이 남아 있지 않은 것이다. 읽지 못하면 누구인지 모르는 것으로 본다 */
function lastMember(userData) {
  const file = userData && path.join(userData, 'solio', 'copy-member.json');
  let now;
  return {
    get now() {
      if (now === undefined) {
        try { const d = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : null; now = d && { who: String(d.who), left: typeof d.left === 'string' ? d.left : null }; }
        catch (e) { now = e.code === 'ENOENT' ? null : { who: '', left: null }; }
      }
      return now;
    },
    set now(next) {
      now = next;
      if (file) try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(next)); } catch { /* 적지 못하면 앱을 켜 둔 동안만 안다 */ }
    },
  };
}

function createCopyCatch({ clipboard, focused = () => true, words = loadWords, userData = () => '' }) {
  let last = null, turn = false, done = '', mine = [], loaded = null;
  const load = () => (loaded ??= words()), known = () => (last ??= lastMember(userData()));
  /* 로그인한 회원을 알린다. 다른 회원으로 바뀌었으면 그 뒤 처음 보이는 글은 앞 회원이 복사한 것일 수 있다. 그 자리에서 한 번 보게 해 어느 글인지 알아 둔다.
     로그아웃했다가 같은 회원으로 돌아온 것은 바뀐 것이 아니다 */
  function member(id) {
    if (!id) return;
    const who = createHash('sha256').update('synk-copy:' + id).digest('hex').slice(0, 24), at = known();
    if (at.now?.who === who) return;
    if (at.now) turn = true;
    at.now = { who, left: at.now ? null : '' };
  }
  return {
    member,
    /* 솔리오가 앞으로 나왔거나 방금 켜셨다. 그때마다 한 번 읽을 수 있다 */
    front() { turn = true; },
    /* id는 지금 로그인한 회원, seen은 화면이 이미 본 글의 지문이다. 문의일 수 있는 글이면 { text: 손님의 말, print: 복사한 글의 지문 }이고, 아니면 null이다.
       문의로 보여도 회원이 바뀐 뒤 처음 보는 글이면 넣지 않고 { other: true }만 준다. 직접 복사하신 글이면 붙여 넣으시라고 화면이 알려 드린다.
       둘이 나눈 대화는 손님의 말만 남으므로, 같은 글인지는 늘 복사한 글 그대로의 지문으로 본다 */
    async look(id, seen = []) {
      member(id);
      if (!turn || !focused()) return null;
      turn = false;
      const at = known(), { who } = at.now, still = () => focused() && at.now.who === who;
      try {
        const W = await load();
        let hidden = false;
        for (const format of PRIVATE) hidden ||= await clipboard.has(format);
        // 기다리는 사이 솔리오를 뒤로 보내셨거나 회원이 바뀌었으면 읽지 않는다
        if (!still()) return null;
        // 표시가 있으면 열지 않는다. 앞 회원이 복사한 글은 그 뒤로 사라졌으니, 다음에 복사하신 글은 이 회원의 것이다
        if (hidden) { if (at.now.left !== '') at.now = { who, left: '' }; return null; }
        const raw = String(await clipboard.readText() || ''), print = W.copyPrint(raw);
        if (at.now.who !== who) return null;
        const first = at.now.left === null, same = first || at.now.left === print;
        // 다른 글을 복사하셨으면 앞 회원의 글은 사라졌다. 그 뒤로는 같은 글을 다시 복사하셔도 받는다
        if (first || at.now.left && !same) at.now = { who, left: first ? print : '' };
        const text = [done, ...mine, ...seen].includes(print) ? '' : guestAsk(raw);
        if (!text || same) return text && first ? { other: true } : null;
        return { text, print };
      } catch { loaded = null; return null; }
    },
    /* 이 글은 끝까지 읽어 보았다. 문의였든 아니든 앱을 켜 둔 동안 다시 읽지 않는다 */
    done(print) { done = print; },
    /* 앱이 손님께 보내시라고 복사해 드린 글이다. 받은 문의로 되돌아오지 않게 지문만 여덟까지 쥔다 */
    async own(text) { try { const { copyPrint } = await load(); mine = [copyPrint(text), ...mine].slice(0, 8); } catch { loaded = null; } },
  };
}

module.exports = { createCopyCatch, PRIVATE };
