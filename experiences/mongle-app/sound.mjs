// 미리 서울 — 소리 (2026-12-10)
//
// 목소리와 효과음을 미리 풀어 두고 누른 그 자리에서 낸다. 첫 누름에서 소리 길을 연다(휴대폰 브라우저는 손이 닿기 전에는 소리를 막는다).
// play()는 소리가 끝까지 났으면 true, 나지 못했으면 false, 다음 소리에 자리를 내줬으면 null로 끝난다. 엔진에 「들렸는지」를 적을 때 쓴다.

import { fileOfLine } from './lib/voice-key.mjs';

const V = 'assets/voice/';
const FILES = {
  a: '12ys.mp3', g: 'yd4.mp3', n: 'z9s.mp3', ga: 'xz4.mp3', na: 'yvs.mp3', gabang: 'xz41161.mp3', garodeung: 'xz410f0zqp.mp3',
  noteubuk: 'z2015mg11fl.mp3', bang: '1161.mp3', bbang: '11md.mp3', b: '11jg.mp3', bb: '11zs.mp3', ang: '12zd.mp3', gong: 'y5x.mp3',
  baguni: '115gy98zbc.mp3', o: '1350.mp3', kk: 'ytg.mp3', at: '12yz.mp3', kkot: 'ymb.mp3', gang: 'xzp.mp3', banana: '115gyvsyvs.mp3',
  gana: 'xz4yvs.mp3', naga: 'yvsxz4.mp3', nabang: 'yvs1161.mp3', kkotbbang: 'ymb11md.mp3', bananabbang: '115gyvsyvs11md.mp3', gongbang: 'y5x1161.mp3',
  achieve: 'achieve.wav', earn: 'earn.wav', knock: 'knock.wav', chime: 'chime.wav', mii: 'mongle-mii.wav', miyu: 'mongle-miyu.wav',
};
const EFFECTS = new Set(['achieve', 'earn', 'knock', 'chime', 'mii', 'miyu']);
export const SOUND_KEYS = Object.freeze(Object.keys(FILES));
export const SOUND_FILES = Object.freeze({ ...FILES });

// 열쇠가 한글이면 그 낱말의 소리 파일을 바로 찾는다(파일 이름 = 글자마다 유니코드 번호의 36진수). 새 한글 주(week.mjs)는 낱말을 그대로 넘긴다
// 「목소리:말」이면 그 목소리가 읽은 말을 찾는다(Day 8부터의 점원과 친구, 나의 말)
export const fileOf = (key) => (typeof key !== 'string' || !key ? null : FILES[key] ?? (/^[가-힣]+$/.test(key) ? `${[...key].map((ch) => ch.codePointAt(0).toString(36)).join('')}.mp3` : fileOfLine(key)));

export function createSound(win = window) {
  let ctx = null;
  let voice = null;
  const raw = new Map();
  const ready = new Map();

  const fetchRaw = (key) => {
    if (!raw.has(key)) raw.set(key, fetch(V + fileOf(key)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).catch(() => { raw.delete(key); return null; }));
    return raw.get(key);
  };
  async function bufferOf(key) {
    if (ready.has(key)) return ready.get(key);
    const bytes = await fetchRaw(key);
    if (!bytes || !ctx) return null;
    const buf = await ctx.decodeAudioData(bytes.slice(0)).catch(() => null);
    if (buf) ready.set(key, buf);
    return buf;
  }
  function unlock() {
    try {
      const AC = win.AudioContext || win.webkitAudioContext;
      if (!ctx && AC) {
        // 아이폰의 무음 스위치가 켜져 있어도 배우는 소리는 난다
        if (win.navigator.audioSession) win.navigator.audioSession.type = 'playback';
        ctx = new AC();
      }
      if (ctx?.state === 'suspended' || ctx?.state === 'interrupted') ctx.resume()?.catch(() => {});
    } catch { ctx = null; }
  }
  async function play(key) {
    if (!fileOf(key)) return false;
    unlock();
    if (!ctx) return false;
    const effect = EFFECTS.has(key);
    const mine = {};
    if (!effect) { voice?.stop(); voice = mine; }
    let cut = false;
    let src = null;
    mine.stop = () => { cut = true; try { src?.stop(); } catch { /* 아직 나지 않은 소리 */ } };
    const buf = await bufferOf(key);
    if (cut) return null;
    if (!buf || ctx.state !== 'running') {
      // 막 연 소리 길은 잠깐 뒤에 선다
      await new Promise((r) => setTimeout(r, 120));
      if (cut) return null;
      if (!buf || ctx.state !== 'running') return false;
    }
    return new Promise((res) => {
      const way = ctx;
      src = way.createBufferSource();
      src.buffer = buf;
      const gain = way.createGain();
      gain.gain.value = effect ? .55 : 1;
      src.connect(gain).connect(way.destination);
      // 이어폰이 빠지거나 소리 장치가 멈추면 끝났다는 소식이 오지 않는다. 소리 길이보다 오래 걸리면 못 들은 것으로 하고 넘어가고, 멈춘 소리 길은 닫아 다음 소리에서 새로 연다
      const late = setTimeout(() => {
        try { src.stop(); } catch { /* 이미 멈춘 소리 */ }
        if (ctx === way) { ctx = null; way.close?.()?.catch(() => {}); }
        res(cut ? null : false);
      }, (buf.duration || 0) * 1000 + 1500);
      src.onended = () => { clearTimeout(late); res(cut ? null : true); };
      src.start();
    });
  }
  return {
    unlock,
    play,
    stop() { voice?.stop(); voice = null; },
    // 곧 쓸 소리를 미리 받아 둔다
    warm(keys) { for (const k of keys) if (fileOf(k)) fetchRaw(k); },
  };
}
