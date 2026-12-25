/* 보내기. 링크로 보내면 받은 사람이 가입 없이 열어 고칠 수 있고, 사진과 달력으로도 남긴다 */
import { S, make, sound } from '../stage.mjs';
import * as W from '../core/words.mjs';
import { pack } from '../core/link.mjs';
import { calendar } from '../core/ics.mjs';
import { keep } from '../mind.mjs';
import { poster } from '../view/poster.mjs';
import { speak } from '../view/say.mjs';
import { scene } from '../scene/index.mjs';
import { sheet } from './sheet.mjs';

const save = (blob, name) => {
  const a = make('a'), url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 허락이 없는 창에서는 옛 방법으로 */ }
  const box = make('textarea');
  box.value = text;
  box.className = 'out';
  (document.querySelector('dialog[open]') || document.body).append(box);
  box.select();
  const ok = document.execCommand('copy');
  box.remove();
  return ok;
}

/* 손가락으로 쓰는 기기면 기기의 보내기 창을 연다 */
const touch = () => matchMedia('(hover: none)').matches;
function send() {
  /* 다녀온 하루면 가지 않은 곳은 뺀다 */
  const { t } = S, stops = S.stops.filter(s => !S.missed?.has(s.id)), title = W.title(t, stops), name = title.join(' '), day = t.date.replaceAll('-', '');
  const url = location.origin + location.pathname + pack({ t, stops, title: name });
  const it = sheet({ name: 'send', head: '이 하루를', light: '보냅니다' }), list = make('ul'), pic = make('figure'), img = make('img'), said = make('p', 'said');
  let shot = null, src = '';
  const tell = text => { said.textContent = text; speak(text); sound.tok(.8); };
  const line = (head, text, run) => {
    const li = make('li'), b = make('button');
    b.append(make('b', '', head), make('small', '', text));
    b.onclick = async () => {
      if (b.ariaDisabled === 'true') return;
      sound.wake();
      b.ariaDisabled = 'true';
      /* 보내기 창을 그냥 닫으신 것은 잘못된 일이 아니다 */
      try { await run(); } catch (e) { if (e?.name !== 'AbortError') tell('지금은 되지 않습니다. 잠시 뒤에 다시 눌러 주세요.'); }
      b.ariaDisabled = null;
    };
    li.append(b);
    return li;
  };
  const files = b => {
    const f = new File([b], `서울하루_${day}.jpg`, { type: 'image/jpeg' });
    return touch() && navigator.canShare?.({ files: [f] }) ? [f] : null;
  };
  list.append(
    line('링크로 보내기', '받은 사람이 바로 열어 고치고 다시 보낼 수 있습니다', async () => {
      if (navigator.share && touch()) return navigator.share({ title: `서울 하루: ${name}`, url });
      if (await copy(url)) return void tell('링크를 복사했습니다. 붙여 넣어 보내세요.');
      /* 복사가 막힌 창에서는 링크를 꺼내 놓는다. 길게 눌러 복사할 수 있다 */
      const out = make('input', 'url');
      Object.assign(out, { readOnly: true, value: url, ariaLabel: '하루 링크' });
      list.firstElementChild.append(out);
      out.select();
      tell('이 창에서는 자동 복사가 막혀 있습니다. 아래 링크를 길게 눌러 복사해 주세요.');
      return undefined;
    }),
    line('사진으로 남기기', '하루가 한 장에 담깁니다', async () => {
      shot ||= await making;
      const share = files(shot);
      if (share) return navigator.share({ files: share });
      save(shot, `서울하루_${day}.jpg`);
      return void tell('사진을 내려받았습니다.');
    }),
    line('달력에 넣기', '곳마다 시각과 이름이 달력에 들어갑니다', async () => {
      /* 달력의 일정은 저장한 하루의 번호를 따른다. 날짜를 옮겨 다시 넣어도 옛 일정이 남지 않는다 */
      S.saved ||= keep.save({ from: S.from, t, stops, title: W.titleText(t, stops), state: 'made', done: [] })?.id;
      save(new Blob([calendar({ id: S.saved, t, stops, title: name, url })], { type: 'text/calendar;charset=utf-8' }), `서울하루_${day}.ics`);
      tell('달력 파일을 만들었습니다. 열면 달력에 들어갑니다.');
    }),
  );
  it.body.append(list);
  img.alt = `${W.dayFull(t.date)} ${name}`;
  pic.append(img);
  it.n.append(pic);
  it.foot.append(said);
  it.onclose = () => { if (src) URL.revokeObjectURL(src); };
  const making = poster(t, stops, title).then(b => {
    shot = b;
    if (!it.n.isConnected) return b;
    src = URL.createObjectURL(b);
    img.src = src;
    pic.classList.add('on');
    return b;
  });
  making.catch(() => pic.remove());
}
Object.assign(scene, { send });
