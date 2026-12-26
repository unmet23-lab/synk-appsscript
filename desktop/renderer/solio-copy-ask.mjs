/* 복사해 두신 손님 글(2026-12-24). DOM이 없다.
   카톡이나 인스타그램처럼 앱과 이어지지 않는 대화는, 손님 글을 복사하고 솔리오를 앞으로 꺼내는 데까지만 사장님이 하신다.
   켜 두셨을 때만, 솔리오가 앞으로 나온 그때 본체에 한 번 부탁한다(언제 볼지는 solio-copy-turn.mjs, 읽고 가리는 일은 src/solio-copy-catch.cjs와 solio-copy-read.cjs).
   여기서는 켜 두셨는지와, 이미 본 글인지 알아볼 지문만 이 PC에 남긴다. 글은 어디에도 적지 않는다 */
export const COPY_KEY = 'synk.solio.copy.';   // 켜 두셨는지와 본 글의 지문: { v: 1, on, chose, seen: ['지문', …] }
const SEEN_MAX = 8, PRINT = /^[0-9a-z]{1,16}$/;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const flat = t => str(t).normalize('NFKC').replace(/\s+/g, ' ').trim();

/* 글의 지문. 같은 글인지만 알 수 있고 글로 되돌릴 수 없다(cyrb53) */
export function copyPrint(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const c of flat(text)) { const n = c.codePointAt(0); a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/* 켜 두셨는지와 본 글의 지문. 계정마다 따로다 */
export function createCopyMemo({ store = null, account = () => null } = {}) {
  let who = null, memo = null;
  function read() {
    const acct = account() || null;
    if (acct === who && memo) return memo;
    who = acct; memo = { v: 1, on: false, seen: [] };
    if (acct) { try { const m = JSON.parse(store?.get?.(COPY_KEY + acct) || 'null'); if (isObj(m) && m.v === 1) memo = { v: 1, on: m.on === true, chose: m.on === true || m.chose === true, seen: (Array.isArray(m.seen) ? m.seen : []).filter(x => PRINT.test(str(x))).slice(0, SEEN_MAX) }; } catch { /* 깨졌으면 꺼진 것으로 본다 */ } }
    return memo;
  }
  function write(next) { read(); memo = { ...memo, ...next }; if (who) { try { store?.set?.(COPY_KEY + who, JSON.stringify(memo)); } catch { /* 저장하지 못하면 앱을 켜 둔 동안만 기억한다 */ } } }
  return {
    get on() { return read().on; },
    /* 켜거나 끈 적이 있는지. 한 번도 고르지 않으셨을 때만 권한다 */
    get chose() { return read().chose === true; },
    set(on) { write({ on: on === true, chose: true }); },
    /* 본체에는 켜 두신 기록이 없다(이 PC의 자료를 지우셨다). 한 번도 고르지 않으신 처음으로 돌아간다 */
    drop() { write({ on: false, chose: false }); },
    /* 이미 카드에 넣은 글들의 지문 */
    get seen() { return [...read().seen]; },
    mark(print) { if (PRINT.test(str(print)) && read().seen[0] !== print) write({ seen: [print, ...memo.seen.filter(x => x !== print)].slice(0, SEEN_MAX) }); },
  };
}

/* 이 창에서 복사한 글은 받은 문의가 아니고, 이 창에 손으로 붙여 넣은 글은 이미 쓰신 글이다. 단추로 복사한 것과 손으로 골라 복사한 것과 붙여 넣은 것을 모두 알아 둔다. 돌려주는 함수로 그만둔다 */
export function noteOwnCopies(win, tell) {
  const doc = win?.document, clip = win?.navigator?.clipboard, write = clip?.writeText, note = text => { if (flat(text)) tell(text); };
  const onCopy = () => {
    const a = doc.activeElement, from = a && typeof a.value === 'string' && typeof a.selectionStart === 'number' ? a.value.slice(a.selectionStart, a.selectionEnd) : '';
    note(from || String(win.getSelection?.() || ''));
  };
  const onPaste = e => note(str(e.clipboardData?.getData?.('text/plain')));
  doc?.addEventListener?.('copy', onCopy, true);
  doc?.addEventListener?.('paste', onPaste, true);
  const mine = typeof write === 'function' ? text => { note(String(text)); return write.call(clip, text); } : null;
  if (mine) { try { Object.defineProperty(clip, 'writeText', { configurable: true, writable: true, value: mine }); } catch { /* 바꿀 수 없으면 손으로 고른 것만 안다 */ } }
  return () => {
    doc?.removeEventListener?.('copy', onCopy, true);
    doc?.removeEventListener?.('paste', onPaste, true);
    if (mine && clip.writeText === mine) { try { delete clip.writeText; if (clip.writeText !== write) clip.writeText = write; } catch { /* 창이 닫히면 함께 없어진다 */ } }
  };
}
