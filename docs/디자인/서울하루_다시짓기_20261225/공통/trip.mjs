/* 세 시안이 함께 쓰는 종이와 길 화면 */
import { PLACE } from './places.mjs';
import * as W from './words.mjs';
import { picture, pictureOf, src } from './pictures.mjs';
import { SeoulMap } from './map.mjs';
const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
export const X = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
export const fold = n => { n.hidden = true; n.map?.close(); n.map = null; n.page?.(); n.last?.focus?.({ preventScroll: true }); };
/* 화면을 덮는 종이 한 장. 제목, 내용, 아래 단추 자리 */
export function sheet(n, head, foot = [], page) { n.hidden = false; n.page = page; n.replaceChildren(); const top = make('div', 'top'), h = make('h2'); h.innerHTML = head; const shut = make('button', 'shut'); shut.type = 'button'; shut.innerHTML = X; shut.setAttribute('aria-label', '닫기'); shut.onclick = () => fold(n); top.append(h, shut); const body = make('ul', 'body'), f = make('div', 'foot'); f.append(...foot); n.append(top, body, f); n.last = document.activeElement; page?.(); shut.focus({ preventScroll: true }); return { n, h, body, f }; }
const place = id => `${encodeURIComponent(PLACE[id].name)},${PLACE[id].lat},${PLACE[id].lon}`;
const kakao = (a, b) => a ? `https://map.kakao.com/link/by/${b.go?.how === 'walk' ? 'walk' : 'traffic'}/${place(a.id)}/${place(b.id)}` : `https://map.kakao.com/link/to/${place(b.id)}`;
/* 길. 왼쪽에는 차례, 오른쪽에는 지도. 한 곳을 누르면 지도가 그리로 다가간다 */
export function trip({ host, t, stops, sound, calm, again: restart, dark = true }) {
  const wide = innerWidth >= 860, [a, b] = W.title(t, stops), save = make('div', 'do'), again = make('button', 'side', '처음부터'), pic = make('button', 'main', '사진으로 저장'); again.type = pic.type = 'button'; save.append(pic, again);
  const { body, n } = sheet(host, `${a}<span>${b}</span>`, [save], () => sound.page()), land = make('div', dark ? 'land' : 'land light'); n.append(land); n.classList.toggle('bright', !dark); let last = null, now = -1; again.onclick = () => { fold(n); restart(); }; pic.onclick = async () => { show(n, pic, await poster(t, stops), `${a} ${b}`); sound.tok(); };
  const map = new SeoulMap(land, { calm, dark, pin: (s, i) => { const p = PLACE[s.id], m = make('button', 'pin'), c = make('i'), d = make('span'); m.type = 'button'; c.style.backgroundImage = `url("${src(pictureOf(p))}")`; d.append(make('b', '', W.clock(s.arrive)), make('em', '', p.name)); m.append(c, d); m.setAttribute('aria-label', `${W.clock(s.arrive)} ${p.name}`); m.onclick = () => near(i); return m; } }); map.pad = wide ? [130, 150, 80, 110] : [74, 70, 34, 60]; map.set(stops); map.ready.then(() => map.travel()); n.map = map;
  const rows = [], near = i => { now = now === i ? -1 : i; sound.tok(.5); rows.forEach((r, k) => r.classList.toggle('now', k === now)); map.pins.forEach((p, k) => p.classList.toggle('now', k === now)); map.look(now < 0 ? map.pts : [map.pts[Math.max(0, now - 1)], map.pts[now]]); if (now >= 0) rows[now].scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); };
  for (const s of stops) {
    const li = make('li'), t = make('time', '', W.clock(s.arrive)), p = s.id && PLACE[s.id]; if (s.go && p) t.append(make('small', '', `${W.GO[s.go.how]} ${s.go.min}분`)); const name = make(p ? 'button' : 'b', 'name', p ? p.name : '쉬는 시간'); li.append(t, name); if (p) { name.type = 'button'; const i = rows.push(li) - 1; name.onclick = () => near(i); const go = make('a', '', '길 찾기'); go.href = kakao(last, s); go.target = '_blank'; go.rel = 'noopener'; const say = make('p'); say.innerHTML = W.bits(`${p.note}.`, s.go?.from && `${s.go.from}에서 타고 ${s.go.to}에서 내립니다.`, `${W.span(s.stay)} 머뭅니다.`); li.append(go, say); last = s; } body.append(li);
  }
  body.append(make('li', 'from', '지도 자료 OpenStreetMap 기여자'));
}
/* 만든 사진을 화면에도 펴 둔다. 내려받기가 막힌 창에서도 저장할 수 있다 */
function show(n, from, url, alt) { const box = make('div', 'photo'), im = make('img'), d = make('div', 'do'), shut = make('button', 'main', '닫기'); im.src = url; im.alt = alt; shut.type = 'button'; shut.onclick = () => { box.remove(); from.focus({ preventScroll: true }); }; d.append(shut, make('p', '', matchMedia('(hover: none)').matches ? '저장되지 않으면 사진을 길게 눌러 저장하세요.' : '저장되지 않으면 사진을 마우스 오른쪽 단추로 눌러 저장하세요.')); box.append(im, d); n.append(box); shut.focus({ preventScroll: true }); }
/* 내 하루의 칸 무늬를 한 장의 사진으로 */
export async function poster(t, stops) {
  const c = make('canvas'), w = 1080, h = 1920, top = 210, low = 330; c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, w, h); const total = stops.reduce((n, s) => n + s.stay, 0), H = h - top - low; let x = 0; await document.fonts.ready;
  for (const s of stops) { const v = s.stay / total * w, p = s.id && picture(pictureOf(PLACE[s.id])); if (p) { await p.done; const k = Math.max(H / p.h, v / p.w), sw = v / k, sh = H / k; g.drawImage(p.img, (p.w - sw) / 2, (p.h - sh) / 2, sw, sh, x, top, v, H); } else { g.fillStyle = '#fff'; g.fillRect(x, top, v, H); } const shade = g.createLinearGradient(0, top + H * .55, 0, top + H); shade.addColorStop(0, 'rgba(10,10,10,0)'); shade.addColorStop(1, 'rgba(10,10,10,.6)'); if (p) { g.fillStyle = shade; g.fillRect(x, top, v, H); } g.fillStyle = p ? '#fff' : '#0a0a0a'; g.font = '700 40px "SYNK Sans"'; g.textAlign = 'center'; const name = [...(s.id ? PLACE[s.id].name : '쉬는 시간')]; name.forEach((ch, i) => g.fillText(ch, x + Math.min(v / 2, 46), top + H - 40 - (name.length - 1 - i) * 44)); g.textAlign = 'left'; if (x) { g.fillStyle = '#fff'; g.fillRect(x - 1, top, 2, H); } x += v; }
  const [a, b] = W.title(t, stops); g.fillStyle = '#fff'; g.font = '700 84px "SYNK Sans"'; g.letterSpacing = '-4px'; g.fillText(a, 60, h - 200); g.font = '300 84px "SYNK Sans"'; g.fillText(b, 60, h - 100); g.font = '400 36px "Inter Tight"'; g.letterSpacing = '-1px'; g.fillText(`${t.date.replaceAll('-', '.')}  ${W.clock(stops[0].arrive)}`, 60, 140); const logo = new Image(); logo.src = '../img/synk-master-white.svg'; await logo.decode().catch(() => {}); if (logo.naturalWidth) g.drawImage(logo, w - 60 - 46 * logo.naturalWidth / logo.naturalHeight, 104, 46 * logo.naturalWidth / logo.naturalHeight, 46);
  const url = c.toDataURL('image/jpeg', .92), l = make('a'); l.href = url; l.download = `서울하루_${t.date}.jpg`; l.click(); return url;
}

