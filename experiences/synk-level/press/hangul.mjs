// 두벌식 한글 조립. 한국어 자판을 깔지 않은 휴대폰과 컴퓨터에서도 한글을 쓰게 한다. DOM을 모르는 순수 셈이다.
const L = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'], V = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'], T = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const TWO_V = { ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ' };
const TWO_T = { ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
const flip = (t) => Object.fromEntries(Object.entries(t).map(([one, two]) => [two, one]));
const JOIN_V = flip(TWO_V), JOIN_T = flip(TWO_T);
const vowel = (j) => V.includes(j);

const row = (codes, low, high) => [...low].map((jamo, i) => ({ code: codes[i], jamo, up: [...high][i] }));
const keys = (text) => [...text].map((k) => `Key${k}`);
/** 두벌식 세 줄. up은 윗글쇠를 눌렀을 때의 자모 */
export const ROWS = [
  row(keys('QWERTYUIOP'), 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ', 'ㅃㅉㄸㄲㅆㅛㅕㅑㅒㅖ'),
  row(keys('ASDFGHJKL'), 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ'),
  row(keys('ZXCVBNM'), 'ㅋㅌㅊㅍㅠㅜㅡ', 'ㅋㅌㅊㅍㅠㅜㅡ'),
];
const BY = new Map(ROWS.flat().map((k) => [k.code, k]));
/** KeyboardEvent.code로 자모를 찾는다. 두벌식 자리가 아니면 null */
export const jamoOf = (code, shift = false) => { const k = BY.get(code); return k ? (shift ? k.up : k.jamo) : null; };

const build = ({ l, v, t }) => (l && v ? String.fromCharCode(0xac00 + (L.indexOf(l) * 21 + V.indexOf(v)) * 28 + T.indexOf(t || '')) : l || v || '');
/** 완성된 글을 두벌식으로 칠 때의 자모 차례 */
export function strokesOf(text) {
  return [...text].flatMap((ch) => {
    const n = ch.charCodeAt(0) - 0xac00;
    if (n < 0 || n > 11171) return [...(TWO_V[ch] ?? TWO_T[ch] ?? ch)];
    const v = V[Math.floor(n / 28) % 21], t = T[n % 28];
    return [L[Math.floor(n / 588)], ...(TWO_V[v] ?? v), ...(TWO_T[t] ?? t)];
  });
}

export function createTyper({ max = 12 } = {}) {
  let done = '', now = null;                              // now = 조립 중인 글자 { l, v, t }
  const size = () => [...done].length;
  const commit = () => { if (now) done += build(now); now = null; };
  const start = (next) => { if (size() + (now ? 1 : 0) >= max) return false; commit(); now = { l: '', v: '', t: '', ...next }; return true; };
  function type(j) {
    if (vowel(j)) {
      if (!now) return start({ v: j });
      if (now.t) { // 받침이 다음 글자의 첫소리로 넘어간다. 겹받침은 뒤의 것만
        const [keep, move] = TWO_T[now.t] ? [...TWO_T[now.t]] : ['', now.t], held = { ...now };
        now.t = keep;
        if (start({ l: move, v: j })) return true;
        now = held; return false;
      }
      if (now.v) { const two = JOIN_V[now.v + j]; if (two) { now.v = two; return true; } return start({ v: j }); }
      now.v = j; return true;
    }
    if (!now || !now.l || !now.v) return start({ l: j });
    if (!now.t) { if (T.includes(j)) { now.t = j; return true; } return start({ l: j }); }
    const two = JOIN_T[now.t + j]; if (two) { now.t = two; return true; }
    return start({ l: j });
  }
  return {
    get text() { return done + (now ? build(now) : ''); },
    get composing() { return now !== null; },
    type, commit,
    space() { commit(); if (!done || done.endsWith(' ') || size() >= max) return false; done += ' '; return true; },
    back() {
      if (!now) { if (!done) return false; done = [...done].slice(0, -1).join(''); return true; }
      if (now.t) now.t = TWO_T[now.t]?.[0] ?? ''; else if (now.v) now.v = TWO_V[now.v]?.[0] ?? ''; else now.l = '';
      if (!now.l && !now.v) now = null;
      return true;
    },
    set(text) { now = null; done = text; },
    clear() { now = null; done = ''; },
  };
}
