// 자막: 골목에서 막 벌어진 일을 말로 적는다. 낱말마다 바로 밑에 배우는 사람의 말로 뜻을 놓고, 누르면 다시 들려준다.
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function createCaptions(host, { lang = 'en', again = () => {} } = {}) {
  const box = host.appendChild(make('button', 'say')); box.type = 'button'; box.hidden = true; let gone = 0, now = null;
  const C = { lang, get text() { return now?.text ?? null; } }, g = () => (C.lang === 'mn' ? 1 : 2);
  const put = (kids, label, o) => { clearTimeout(gone); box.replaceChildren(...kids); box.setAttribute('aria-label', label); box.hidden = false; box.classList.remove('on'); void box.offsetWidth; box.classList.add('on'); if (o?.stay) gone = setTimeout(C.hide, o.stay * 1000); };
  /** parts: [한국어, 몽골어, 영어]의 목록. fresh에 든 낱말은 처음 만난 말이라 뜻이 더 또렷하다 */
  C.line = (parts, o = {}) => { now = { text: parts.map((p) => p[0]).join(' '), o }; put(parts.map((p, i) => { const w = make('span', `w${o.hot === i ? ' hot' : ''}`); w.append(make('b', '', p[0]), make('i', '', p[g()] ?? '')); w.lang = 'ko'; return w; }), now.text, o); };
  /** 친구가 하는 말: 한 문장을 통째로 옮긴다 */
  C.talk = (ko, mn, en, o = {}) => { now = { text: ko, o }; const w = make('span', 'w talk'); w.append(make('b', '', ko), make('i', '', C.lang === 'mn' ? mn : en)); put([w], ko, o); };
  /** 말은 조각에 적혀 있으니 뜻만 적는다 */
  C.mean = (ko, mn, en, o = {}) => { now = { text: ko, o }; const w = make('span', 'w mean'); w.append(make('i', '', C.lang === 'mn' ? mn : en)); put([w], ko, o); };
  C.hide = () => { clearTimeout(gone); box.classList.remove('on'); now = null; gone = setTimeout(() => { box.hidden = true; }, 260); };
  /** 골목과 틀 사이의 띠에 놓는다 */
  C.place = (x, y, wide) => { box.style.left = `${x}px`; box.style.top = `${y}px`; box.style.maxWidth = `${wide}px`; };
  box.addEventListener('click', () => { if (now) again(now.o?.key ?? now.text); });
  return C;
}
