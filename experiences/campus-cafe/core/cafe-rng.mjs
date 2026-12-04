// 씨앗 난수(mulberry32). 엔진 상태에 정수 하나로 저장되어, 같은 씨앗과 같은 행동이면 같은 결과가 나온다.
// 전역 Math.random은 쓰지 않는다.

/** 글이나 숫자를 32비트 씨앗으로 바꾼다. */
export function seedFrom(x) {
  if (typeof x === 'number' && Number.isFinite(x)) return (Math.floor(Math.abs(x)) >>> 0) || 1;
  const s = String(x ?? 'campus-cafe');
  let h = 2166136261 >>> 0; // FNV-1a
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

/** 한 걸음: [0, 1) 사이 값과 다음 상태를 돌려준다. */
export function nextRand(state) {
  const t = (state + 0x6d2b79f5) >>> 0;
  let r = Math.imul(t ^ (t >>> 15), t | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  return [((r ^ (r >>> 14)) >>> 0) / 4294967296, t];
}

/** 배열을 섞은 새 배열과 다음 상태를 돌려준다(받은 배열은 그대로). */
export function shuffled(arr, state) {
  const out = arr.slice();
  let s = state;
  for (let i = out.length - 1; i > 0; i--) {
    let v;
    [v, s] = nextRand(s);
    const j = Math.floor(v * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return [out, s];
}
