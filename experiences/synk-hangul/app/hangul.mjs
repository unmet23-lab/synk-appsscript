// 한글의 셈: 낱자 셋을 한 글자로 모으고, 틀을 반 바퀴 돌렸을 때 무슨 글자가 되는지 안다. 화면을 모르는 순수 셈이다.
const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'], JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'], JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
export const isVowel = (j) => JUNG.includes(j);
/** 넓적한 홀소리는 닿소리 밑에, 길쭉한 홀소리는 옆에 앉는다 */
export const isFlat = (v) => 'ㅗㅜㅡㅛㅠ'.includes(v);
export const join = (a, v, b = '') => (CHO.includes(a) && JUNG.includes(v) && JONG.includes(b ?? '') ? String.fromCharCode(0xAC00 + (CHO.indexOf(a) * 21 + JUNG.indexOf(v)) * 28 + JONG.indexOf(b ?? '')) : null);
export const split = (ch) => { const c = ch.charCodeAt(0) - 0xAC00; return c < 0 || c > 11171 ? null : [CHO[Math.floor(c / 588)], JUNG[Math.floor(c % 588 / 28)], JONG[c % 28]]; };
/** 반 바퀴 돌린 낱자. 없는 꼴이면 undefined */
export const SPIN = { ㄱ: 'ㄴ', ㄴ: 'ㄱ', ㅁ: 'ㅁ', ㅇ: 'ㅇ', ㄹ: 'ㄹ', ㅜ: 'ㅗ', ㅗ: 'ㅜ', ㅡ: 'ㅡ' };
/** 틀을 반 바퀴 돌리면: [위, 가운데, 아래] → 뒤집힌 셋, 안 되는 꼴이면 null */
export const spin = ([a, v, b]) => (a && v && b && SPIN[a] && SPIN[v] && SPIN[b] ? [SPIN[b], SPIN[v], SPIN[a]] : null);
export const spinWord = (ch) => { const s = spin(split(ch) ?? []); return s ? join(...s) : null; };
/** 받침이 있는 말인가 */
export const closed = (word) => { const s = split(word.at(-1)); return Boolean(s?.[2]); };
/** 두벌식 자판의 자리 */
export const KEYS = { KeyR: 'ㄱ', KeyS: 'ㄴ', KeyE: 'ㄷ', KeyF: 'ㄹ', KeyA: 'ㅁ', KeyQ: 'ㅂ', KeyT: 'ㅅ', KeyD: 'ㅇ', KeyN: 'ㅜ', KeyH: 'ㅗ', KeyK: 'ㅏ' };
