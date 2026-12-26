// 녹음을 받는다.
const RATE = 48000;
const CUT = 0.06; // 앞뒤로 잘라 내는 길이(초). mp3는 앞뒤에 빈 자리가 붙는다
const OVER = 1.2; // 끝과 처음을 겹치는 길이(초)

/** 녹음을 받아 푼다. sides는 왼쪽과 오른쪽을 따로 담을지, rate는 1초의 점 수. 느린 통신에서는 방의 그림이 먼저 오게 뒤로 물러선다 */
export async function decode(url, sides = 2, rate = RATE) {
  const res = await fetch(url, { priority: 'low' });
  if (!res.ok) throw new Error(`소리를 받지 못했습니다(${res.status})`);
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  return new Offline(sides, rate, rate).decodeAudioData(await res.arrayBuffer());
}

/** 한 토막을 끝과 처음이 이어지는 되풀이로 만든다. 크기는 고르게 맞춘다 */
export async function take(url, level = 0.16) {
  const b = await decode(url);
  const cut = Math.round(b.sampleRate * CUT);
  const over = Math.round(b.sampleRate * OVER);
  const n = b.length - cut * 2 - over;
  const out = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: b.sampleRate });
  let sum = 0;
  for (const c of [0, 1]) {
    const x = b.getChannelData(Math.min(c, b.numberOfChannels - 1));
    const o = out.getChannelData(c);
    for (let i = 0; i < n; i += 1) {
      const k = i / over * Math.PI / 2;
      o[i] = i < over ? x[cut + i] * Math.sin(k) + x[cut + n + i] * Math.cos(k) : x[cut + i];
      sum += o[i] * o[i];
    }
  }
  const g = level / Math.sqrt(sum / n / 2);
  for (const c of [0, 1]) { const o = out.getChannelData(c); for (let i = 0; i < n; i += 1) o[i] *= g; }
  return out;
}

/** 한 번 받은 녹음은 다시 받지 않는다. 받지 못했으면 다음에 다시 받는다. 받아 둔 녹음은 got에 있다. make는 받은 것을 쓸 꼴로 만드는 일 */
export function once(url, make = take) {
  let asked = null;
  const get = () => {
    asked ||= make(url).then((b) => { get.got = b; return b; }, (e) => { asked = null; throw e; });
    return asked;
  };
  get.got = null;
  return get;
}
