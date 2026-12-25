// 게임을 화면 가득 앉힌다. 게임은 저마다의 폴더에 있고(experiences/synk-beat 같은), 고른 뒤에 비로소 받는다. 그동안 앱의 종이와 젤리와 소리는 쉰다.
// 약속은 experiences/synk-games/README.md: mount(el, { deck, skin, lang, calm, mute, best, onward, onEnd, onLeave }) → { pause, resume, leave }
import { h } from '../dom.mjs';
import { fileAt } from './files.mjs';

const HOME = '/games/', KEEP = 'synk.level.games', LAST = 'synk.level.games.last';
/** 게임의 이름과 폴더. extra는 그 게임에만 건네는 것 */
export const GAMES = {
  song: { at: 'synk-beat/game.mjs', extra: { song: 'meeting' } },
  road: { at: 'synk-rally/game.mjs', extra: {} },
  kitchen: { at: 'synk-kitchen/game.mjs', extra: {} },
};

export function createArcade(k) {
  const app = document.getElementById('app'), code = new Map(); let live = null;
  const read = () => { try { const v = JSON.parse(k.keep.get(KEEP)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  /** 한 번 놓친 것은 다음에 다시 받는다 */
  const once = (map, key, get) => { if (!map.has(key)) { const p = get(); map.set(key, p); p.catch(() => map.delete(key)); } return map.get(key); };
  const arcade = {
    get on() { return Boolean(live); },
    /** 지금 앉아 있는 놀이 */
    get api() { return live?.api ?? null; },
    /** 휴대폰의 뒤로 단추를 눌렀다. 게임의 닫기를 누른 것과 같다 */
    leave() { live?.quit(); },
    /** 시험할 때만 덧붙이는 것(스스로 달리는 차 같은). 보통 때는 비어 있다 */
    extra: {},
    /** 지난 판에서 이어 갈 것(점수, 지난 길, 열린 요리) */
    best: (name) => read()[name] ?? null,
    /** 놀러 왔을 때 크게 권할 것. 지난번에 한 것의 다음 놀이다 */
    turn() { const all = Object.keys(GAMES); return all[(all.indexOf(k.keep.get(LAST)) + 1) % all.length]; },
    /** 고르기 전에 미리 받아 둔다. 그림과 소리는 앉힐 때 받는다 */
    warm: (name) => once(code, name, () => import(new URL(fileAt(HOME + GAMES[name].at), location.href).href)),
    /** 한 판을 앉힌다. onward는 하루 공부 가운데 앉혔을 때 끝 화면의 큰 단추가 달 말, brim은 놀이가 다 왔을 때 기다리던 화면을 마무리하는 함수. 답: result는 끝까지 한 판의 결과(중간에 나왔으면 null), lift()는 밑에 새 종이가 깔린 뒤 남은 바탕을 걷는다 */
    async play(name, deck, { onward = null, brim = null } = {}) {
      const el = h('div', { id: 'arcade', 'data-game': name }), mine = live = { el, api: null, quit() { mine.api?.leave?.(); done(); } }; let done; const out = new Promise((r) => { done = r; });
      const back = k.back; k.back = null; k.sound.hush(); k.deck.clear(); document.body.append(el); let last = null, coming = null;
      try {
        const { mount } = await k.until(arcade.warm(name));
        coming = Promise.resolve(mount(el, { deck, skin: 'level', lang: k.ui.lang, calm: k.calm(), mute: !k.sound.on, best: arcade.best(name), onward, ...GAMES[name].extra, ...arcade.extra, onEnd: (r) => { last = r; k.keep.set(LAST, name); if (r?.keep) k.keep.set(KEEP, JSON.stringify({ ...read(), [name]: r.keep })); }, onLeave: () => done() })); mine.api = await k.until(coming);
        await k.until(new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); })); if (brim) await brim(); el.dataset.on = '1'; app.inert = true; setTimeout(() => { if (live === mine) k.stage.rest(true); }, 420);
        await k.until(out);
      } catch (e) { coming?.then((api) => api?.leave?.(), () => {}); el.remove(); throw e; } finally { app.inert = false; k.back = back; k.stage.rest(false); if (live === mine) live = null; }
      return { result: last, lift() { if (k.calm()) { el.remove(); return; } el.style.pointerEvents = 'none'; el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove()); } };
    },
  };
  return arcade;
}
