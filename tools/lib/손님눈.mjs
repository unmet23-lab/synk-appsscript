/* 손님눈: 열린 화면 안에서 손님에게 깨져 보이는 것을 찾는다(2026-12-24). 부르는 쪽은 tools/손님걷기.mjs다.
 *
 * 심기()와 대비재기()는 글로 페이지에 들어가 돌아서 바깥 이름을 쓰지 못한다.
 * 흠 한 줄의 꼴: { 종류, 글, 칸: { x, y, w, h } 또는 자리(선택자), 꼴 }. 날마다 견주는 열쇠는 꼴이고, 꼴이 없으면 글이다. 그래서 글에는 흔들리는 수치를 넣지 않는다.
 */

/** 문서마다 맨 먼저 들어가 window.__손님눈을 세운다. */
export function 심기() {
  if (window.__손님눈) return;
  const 누름 = 'a[href],button,summary,select,textarea,input:not([type=hidden]),[role=button],[role=tab],[role=link],[role=menuitem],[role=option],[role=switch],[role=checkbox],[role=radio],[onclick]';
  const 글아님 = 'script,style,noscript,template,svg,code,pre,textarea,[aria-hidden=true]';
  const 다듬기 = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const 줄임 = (s, n = 36) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const 네모 = (r) => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
  const 쉼 = (ms) => new Promise((끝) => setTimeout(끝, ms));

  // 손님 화면에서 바깥 앱(메일, 전화, 솔리오)을 부르거나 가로챌 수 없는 워커로 보내지 못하게 한다
  const 밖 = [];
  delete window.SharedWorker;
  window.print = () => { 밖.push('print'); };
  const 새창열기 = window.open;
  window.open = (...값) => { 밖.push('새 창'); return 새창열기.apply(window, 값); };
  window.navigation?.addEventListener('navigate', (e) => {
    if (!/^(https?|about|blob|data|javascript):/i.test(e.destination.url)) {
      밖.push(e.destination.url);
      if (e.cancelable) e.preventDefault();
    }
  });
  // 새 창으로 보내는 양식(GET)은 그 창의 첫 요청만 보면 링크와 같다. 보내기막기가 알아보게 갈 곳을 먼저 알린다
  const 새창알림 = (양식, 단추) => {
    const 값 = (이름) => 단추?.getAttribute(`form${이름}`) || 양식.getAttribute(이름) || '';
    if ((값('target') || document.querySelector('base[target]')) && !/^(post|dialog)$/i.test(값('method'))) window.__새창양식?.(new URL(값('action'), document.baseURI).href);
  };
  addEventListener('submit', (e) => { if (e.target instanceof HTMLFormElement) 새창알림(e.target, e.submitter); }, true);
  const 바로보내기 = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function submit() { 새창알림(this); 바로보내기.call(this); };

  function 선택자(el) {
    const 조각 = [];
    for (let 지금 = el; 지금 && 지금 !== document.documentElement; 지금 = 지금.parentElement) {
      if (지금.id && document.querySelectorAll(`#${CSS.escape(지금.id)}`).length === 1) { 조각.unshift(`#${CSS.escape(지금.id)}`); break; }
      const 같은 = [...(지금.parentElement?.children || [])].filter((c) => c.tagName === 지금.tagName);
      조각.unshift(지금.tagName.toLowerCase() + (같은.length > 1 ? `:nth-of-type(${같은.indexOf(지금) + 1})` : ''));
    }
    return 조각.join(' > ');
  }
  function 이름(el) {
    const 글 = 다듬기(el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || el.querySelector?.('img[alt]')?.alt || el.labels?.[0]?.innerText || el.placeholder || el.value);
    if (글) return 줄임(글);
    const 클래스 = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '';
    return el.tagName.toLowerCase() + (el.id ? `#${el.id}` : 클래스 ? `.${클래스}` : '');
  }
  /** 요소와 부모 둘의 태그와 클래스. 글이 날마다 바뀌는 목록이나 차례로 켜지는 칸에서도 같은 자리를 알아본다. */
  const 꼴 = (el) => [el.parentElement?.parentElement, el.parentElement, el].filter(Boolean).map((x) => [x.tagName.toLowerCase(), ...(typeof x.className === 'string' ? x.className.trim().split(/\s+/).filter(Boolean) : [])].join('.')).join(' > ').replaceAll('|', '/').slice(0, 200);
  const 조상들 = function* (el) { for (let p = el; p && p !== document.documentElement; p = p.parentElement) yield p; };
  /** 창 안으로 굴려 온다. 손님이 굴릴 수 없는 칸(overflow: hidden)까지 밀리면 제자리로 되돌린다. 그대로 두면 그 뒤로는 손님이 못 보는 화면을 재게 된다. */
  function 데려오기(el, inline = 'nearest') {
    const 뿌리 = document.documentElement, 잠김 = (p, 축) => [p, p === 뿌리 && document.body].some((x) => x && /hidden|clip/.test(getComputedStyle(x)[축]));
    const 앞 = [...조상들(el.parentElement), 뿌리].map((p) => [p, p.scrollLeft, p.scrollTop]);
    el.scrollIntoView({ block: 'center', inline, behavior: 'instant' });
    for (const [p, 왼, 위] of 앞) { if (잠김(p, 'overflowX')) p.scrollLeft = 왼; if (잠김(p, 'overflowY')) p.scrollTop = 위; }
  }
  const 짙기 = (el) => { let v = 1; for (const p of 조상들(el)) v *= Number(getComputedStyle(p).opacity); return v; };
  function 보이나(el) {
    if (!el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 2 && r.height >= 2 && 짙기(el) >= 0.1;
  }
  /** 굴러도 화면에 붙어 있는 것 */
  const 붙박이 = (el) => { for (const p of 조상들(el)) if (/fixed|sticky/.test(getComputedStyle(p).position)) return p; return null; };
  const 창안 = (r) => r.width > 1 && r.height > 1 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  const 막힌바탕 = (el) => {
    if (/^(IMG|VIDEO|CANVAS|IFRAME)$/.test(el.tagName)) return true;
    const cs = getComputedStyle(el);
    const m = /rgba?\([^)]*?([\d.]+)\)$/.exec(cs.backgroundColor);
    return cs.backgroundImage.includes('url(') || (/^rgba\(/.test(cs.backgroundColor) ? Number(m?.[1]) > 0.6 : cs.backgroundColor !== 'transparent');
  };
  /**
   * 열린 창이 제 그림자를 화면 끝까지 퍼뜨려 뒤를 어둡게 하나(box-shadow: 0 0 0 100vmax). 그림자는 짚어도 걸리지 않아 뒤에 깔린 글이 앞에 있는 글처럼 보인다.
   * 붙박이 창의 것만 친다. 흐르는 칸은 같은 그림자를 바탕색을 옆으로 넓히는 데 쓴다.
   */
  function 그늘창(el) {
    const cs = getComputedStyle(el);
    if (cs.boxShadow === 'none' || cs.clipPath !== 'none') return null;
    const 창 = [...조상들(el)].find((p) => getComputedStyle(p).position === 'fixed');
    if (!창 || !보이나(el)) return null;
    const 칸 = el.getBoundingClientRect();
    const 덮나 = cs.boxShadow.split(/,(?![^(]*\))/).some((한겹) => {
      const [색] = /[\w-]+\([^)]*\)/.exec(한겹) || [''], 짙음 = /^rgba|\//.test(색) ? Number(/([\d.]+)\)$/.exec(색)?.[1]) : 1;
      const [옆, 밑, 흐림, 퍼짐] = (한겹.replace(색, '').match(/-?[\d.]+(?=px)/g) || []).map(Number), 끝 = 퍼짐 - 흐림;
      return !한겹.includes('inset') && 짙음 >= 0.2 && 칸.left + 옆 - 끝 <= 0 && 칸.top + 밑 - 끝 <= 0 && 칸.right + 옆 + 끝 >= innerWidth && 칸.bottom + 밑 + 끝 >= innerHeight;
    });
    return 덮나 ? { 창, 칸 } : null;
  }
  /** 이 요소 위로 여러 화면을 넘기는 띠(캐러셀, 흐르는 글)인가. 옆 칸이 살짝 잘려 보이는 것이 제 모양이다. */
  const 넘기는띠 = (el, 끝) => {
    for (const p of 조상들(el)) {
      if (p.scrollWidth > p.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(p).overflowX)) return true;
      const 옆 = [...p.children].filter((c) => c.offsetWidth > 20);
      if (옆.length > 1 && 옆.at(-1).getBoundingClientRect().left > innerWidth) return true;
      if (p.getAnimations().some((a) => a.playState === 'running')) return true;
      if (p === 끝) return false;
    }
    return false;
  };

  /** 줄 하나를 조상들이 잘라내고 남긴 네모(안 보이면 null)와, 글을 흠나게 자른 것. 말줄임과 굴리는 칸은 제 모양이라 자른 것으로 치지 않는다. */
  function 잘라보기(el, r) {
    let [왼, 위, 오른, 아래] = [r.left, r.top, r.right, r.bottom], 자른 = null, 재나 = true, 띄움 = 'static';
    for (const p of 조상들(el)) {
      if (띄움 === 'fixed') break;
      const cs = getComputedStyle(p);
      const 못자름 = /^(inline|contents)$/.test(cs.display) || (띄움 === 'absolute' && cs.position === 'static' && cs.transform === 'none');
      if (!못자름 && cs.overflowX + cs.overflowY !== 'visiblevisible') {
        const 온칸 = p.getBoundingClientRect(), 끝 = 1e6; // clip은 한쪽만 자를 수 있다. 자르지 않는 쪽은 끝없이 넓은 칸으로 본다
        const [좌, 우] = cs.overflowX === 'visible' ? [-끝, 끝] : [온칸.left, 온칸.right], [상, 하] = cs.overflowY === 'visible' ? [-끝, 끝] : [온칸.top, 온칸.bottom];
        const 칸 = { left: 좌, right: 우, top: 상, bottom: 하 };
        const 옆 = Math.max(칸.left - r.left, r.right - 칸.right), 높이 = Math.max(칸.top - r.top, r.bottom - 칸.bottom) / r.height;
        if (/auto|scroll/.test(cs.overflowX + cs.overflowY) || cs.textOverflow === 'ellipsis' || cs.webkitLineClamp > 0) 재나 = false;
        else if (재나 && !자른 && ((옆 > 3 && 옆 < r.width * 0.95) || (높이 > 0.35 && 높이 < 0.9)) && !넘기는띠(el, p)) 자른 = p;
        [왼, 위, 오른, 아래] = [Math.max(왼, 칸.left), Math.max(위, 칸.top), Math.min(오른, 칸.right), Math.min(아래, 칸.bottom)];
        if (오른 - 왼 < 2 || 아래 - 위 < 2) return { 남은: null };
      }
      if (cs.position !== 'static') 띄움 = cs.position;
    }
    const 옆 = Math.max(-왼, 오른 - innerWidth);
    if (재나 && !자른 && 옆 > 3 && 옆 < (오른 - 왼) * 0.95 && !넘기는띠(el, null)) 자른 = document.body;
    return { 남은: new DOMRect(왼, 위, 오른 - 왼, 아래 - 위), 자른 };
  }

  /** 줄 하나에서 짚어 볼 다섯 점 */
  const 짚을점들 = (r) => [0.1, 0.3, 0.5, 0.7, 0.9].map((k) => [r.left + r.width * k, r.top + r.height / 2]).filter(([a, b]) => a > 0 && a < innerWidth && b > 0 && b < innerHeight);
  /** 불투명한 것 밑에 통째로 깔려 손님 눈에 안 보이는 줄인가(시작 화면이나 대화창 뒤의 글). 누름을 통과시키는 글은 짚어서 알 수 없다. */
  function 깔렸나(el, r) {
    const 점들 = 짚을점들(r);
    return getComputedStyle(el).pointerEvents !== 'none' && 점들.length > 0 && 점들.every(([x, y]) => {
      const 위 = document.elementsFromPoint(x, y), 내자리 = 위.findIndex((t) => t.contains(el) || el.contains(t));
      return 위.slice(0, 내자리 < 0 ? undefined : 내자리).some(막힌바탕);
    });
  }
  /** 지금 창에 보이는 글을 글 마디마다 낸다. 줄마다 온 네모(r), 남은 네모(남은), 자른 것(자른)이 있다. */
  function 글마디들() {
    const 들 = [];
    const 걷개 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const 범위 = document.createRange();
    for (let n = 걷개.nextNode(); n; n = 걷개.nextNode()) {
      const 글 = 다듬기(n.data), el = n.parentElement;
      if (!글 || el.closest(글아님)) continue;
      범위.selectNodeContents(n);
      if (!창안(범위.getBoundingClientRect()) || !보이나(el)) continue;
      const 네모들 = [];
      for (const r of 범위.getClientRects()) {
        if (r.width < 1) continue;
        const 앞 = 네모들.at(-1);
        if (앞 && Math.abs(앞.top - r.top) < r.height / 2) 네모들[네모들.length - 1] = new DOMRect(Math.min(앞.x, r.x), 앞.y, Math.max(앞.right, r.right) - Math.min(앞.x, r.x), 앞.height);
        else 네모들.push(r);
      }
      const 줄 = 네모들.map((r) => ({ r, ...잘라보기(el, r) })).filter((x) => x.남은 && !깔렸나(el, x.남은));
      if (줄.length) 들.push({ n, el, 글, 줄 });
    }
    return 들;
  }

  /** 요소마다 하나인 번호. 움직이는 사이에 class가 바뀌어도 같은 글인 줄 안다. */
  const 번호들 = new WeakMap(), 번호차례 = [];
  const 번호 = (el) => { if (!번호들.has(el)) 번호들.set(el, 번호차례.push(new WeakRef(el)) - 1); return 번호들.get(el); };
  const 남아있나 = (번) => Boolean(번호차례[번]?.deref()?.isConnected);
  /** 바탕과 섞어 그리는 글인가(mix-blend-mode). 눈에 보이는 색이 적힌 색과 다르고, 무엇과 섞이는지는 칸의 층에 따라 갈린다. */
  const 섞나 = (el) => [...조상들(el)].some((p) => getComputedStyle(p).mixBlendMode !== 'normal');
  /** 대비를 잴 줄 하나 */
  const 잴줄 = ({ el, 글 }, 줄) => { const cs = getComputedStyle(el); return { ...네모(줄.남은), 색: cs.webkitTextFillColor, 짙기: 짙기(el), 그림자: cs.textShadow !== 'none', 섞음: 섞나(el), 글: 줄임(글), 꼴: 꼴(el), 번호: 번호(el), 붙박이: Boolean(붙박이(el)) }; };
  /** 글자와 바탕의 색을 정하는 겉모양. 마우스를 올리기 전과 뒤를 견준다. */
  const 겉 = (자리) => { const el = document.querySelector(자리); return el ? [el, ...el.querySelectorAll('*')].slice(0, 30).map((x) => { const cs = getComputedStyle(x); return [cs.color, cs.backgroundColor, cs.backgroundImage, cs.opacity, cs.filter, x.getAnimations().length]; }).join() : ''; };
  /** 그 요소와 부모, 할아버지의 옆 칸들이 제 부모 안에서 차지한 자리. 올린 칸이 커지며 옆 칸을 줄이거나 밀어내는 화면을 알아본다. */
  const 옆칸들 = (자리) => {
    const 들 = [];
    for (let el = document.querySelector(자리), i = 0; el?.parentElement && i < 3; el = el.parentElement, i += 1) {
      const 틀 = el.parentElement.getBoundingClientRect();
      for (const x of [...el.parentElement.children].slice(0, 20)) if (x !== el) { const r = x.getBoundingClientRect(); 들.push([r.x - 틀.x, r.y - 틀.y, r.width, r.height].map(Math.round).join(' ')); }
    }
    return 들.join();
  };
  const 모습 = (자리) => ({ 겉: 겉(자리), 옆: 옆칸들(자리) });
  let 옮긴때 = 0;
  /** 마우스를 옮기기 직전에 부른다. */
  const 옮기기전 = () => { 옮긴때 = document.timeline.currentTime; };
  /**
   * 마우스를 옮긴 탓에 움직이기 시작한 것이 모두 멎을 때까지 기다려 그때의 모습을 낸다(많아야 2초). 그 전부터 움직이던 것과 끝없이 도는 것은 기다리지 않는다.
   * 원래 모습을 주면 그사이 달라진 것이 있었는지도 낸다.
   */
  async function 멎기(자리, 원래) {
    const 같나 = (a, b) => a?.겉 === b.겉 && a.옆 === b.옆;
    let 앞 = null, 움직임 = false;
    for (let 번 = 0; ; 번 += 1) {
      await 쉼(번 ? 100 : 60);
      const 지금 = 모습(자리), 도는중 = document.getAnimations().some((a) => a.playState === 'running' && (a.startTime ?? Infinity) >= 옮긴때 && a.effect.getComputedTiming().endTime !== Infinity);
      if (번 >= 20 || (!도는중 && (움직임 || 같나(앞, 지금) || 같나(원래, 지금)))) return { ...지금, 달라짐: 움직임 || !같나(원래, 지금) }; // 대본이 옮기는 것은 두 번 잰 모습이 같아야 멎은 것이다
      움직임 ||= 도는중;
      앞 = 지금;
    }
  }
  const 요소글줄 = (자리) => { const el = document.querySelector(자리); return 글마디들().filter((x) => el?.contains(x.el)).flatMap((x) => x.줄.map((v) => 잴줄(x, v))); };

  /** 글 낱말 하나가 붙임표 없이 두 줄로 갈렸나(영문과 키릴). 주소는 어디서든 갈리는 것이 맞다. */
  function 갈린낱말({ n, el, 줄 }) {
    if (줄.length < 2 || getComputedStyle(el).hyphens === 'auto') return null;
    const 범위 = document.createRange();
    for (const m of n.data.matchAll(/(?<![\w/.@?=&-])[A-Za-zЀ-ӿ]{4,20}(?![\w/@=&]|:\/\/|[.?-]\w)/g)) {
      범위.setStart(n, m.index); 범위.setEnd(n, m.index + m[0].length);
      const 들 = [...범위.getClientRects()].filter((r) => r.width > 1);
      if (들.length > 1 && Math.abs(들[0].top - 들.at(-1).top) > 들[0].height / 2) return m[0];
    }
    return null;
  }

  /** 지금 창에 보이는 흠. 언어가 en이나 mn이면 남은 한국어도 찾는다. 연뒤면 무엇을 눌러 연 화면이다. → { 흠들, 줄들(대비를 잴 글줄) } */
  function 둘러보기({ 언어, 한글내용, 연뒤 }) {
    const 흠들 = [], 줄들 = [];
    const 흠 = (종류, 글, r, el) => 흠들.push({ 종류, 글, 칸: 네모(r), 꼴: el && 꼴(el) });
    const 마디들 = 글마디들();
    // 붙박이 띠와, 누름을 통과시켜 짚어서는 모르는 알림
    const 띠인가 = (el) => { const cs = getComputedStyle(el); return /fixed|sticky/.test(cs.position) || (cs.position === 'absolute' && cs.pointerEvents === 'none' && 막힌바탕(el)); };
    const 띠들 = [...document.querySelectorAll('body *')].filter((el) => 띠인가(el) && 보이나(el)).map((el) => [el, el.getBoundingClientRect()]).filter(([, r]) => 창안(r) && r.height < innerHeight * 0.4);
    // 눌러서 펼친 판(검색 결과, 차림표)은 아래 글을 덮는 것이 제 모양이다
    const 펼친판 = (t) => 연뒤 && [...조상들(t)].some((p) => { const cs = getComputedStyle(p); return cs.position === 'absolute' && cs.zIndex !== 'auto'; });
    // 열린 창의 그림자에 덮여 일부러 어두워진 뒤엣글. 그 창 안의 글과, 창보다 위에 뜬 알림은 그대로 잰다
    const 그늘들 = [...document.querySelectorAll('body *')].map(그늘창).filter(Boolean), 높이 = (p) => Number(getComputedStyle(p).zIndex) || 0;
    const 그늘밑 = (el, r) => 그늘들.some(({ 창, 칸 }) => {
      const 제창 = 붙박이(el), x = r.left + r.width / 2, y = r.top + r.height / 2;
      return !창.contains(el) && !(제창 && 높이(제창) > 높이(창)) && (x < 칸.left || x > 칸.right || y < 칸.top || y > 칸.bottom);
    });
    const 띠밑 = (el, r) => 띠들.some(([띠, b]) => !띠.contains(el) && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top);
    for (const x of 마디들) {
      const { el, 글, 줄 } = x;
      const 보일글 = 줄임(글);
      const 글자수 = 글.replace(/\s/g, '').length;
      const cs = getComputedStyle(el);
      const 첫줄 = 줄[0].남은;
      if (글자수 >= 6 && 줄.length >= 3 && 글자수 / 줄.length <= 2 && 줄.length > 글.split(' ').length && cs.writingMode.startsWith('horizontal')) 흠('한 글자씩 섬', `「${보일글}」`, 첫줄, el);
      const 낱말 = 갈린낱말(x);
      if (낱말) 흠('낱말이 갈림', `「${낱말}」`, 첫줄, el);
      for (const { 남은: r, 자른, ...줄값 } of 줄) {
        if (!창안(r)) continue;
        if (자른) { 흠('글자 잘림', `「${보일글}」`, r, el); break; }
        const 점들 = 짚을점들(r);
        if (!점들.length) continue; // 창 끝에 걸쳐 가운데가 안 보이는 줄은 굴린 뒤에 본다
        const 짚힘 = cs.pointerEvents !== 'none'; // 누름을 통과시키는 글은 짚어도 뒤엣것이 나온다
        const 남것 = 짚힘 ? 점들.map(([a, b]) => document.elementFromPoint(a, b)).filter((t) => t && !el.contains(t) && !t.contains(el)) : [];
        const 덮은 = 남것.filter((t) => !붙박이(t) && !펼친판(t) && 막힌바탕(t));
        if (r.width > 24 && 덮은.length && 덮은.length < 점들.length) { 흠('글이 가림', `「${보일글}」 위에 ${이름(덮은[0])}`, r, el); break; }
        if (!남것.length && !띠밑(el, r) && !그늘밑(el, r)) 줄들.push(잴줄(x, { ...줄값, 남은: r })); // 머리줄 같은 띠 밑이나 열린 창의 그늘에 들어간 글은 대비를 재지 않는다
      }
      if (/\b(undefined|NaN|TODO|FIXME)\b|\[object Object\]|\{\{\s*[\w.]+\s*\}\}|\$\{[\w.]+\}|[Ll]orem ipsum/.test(글)) 흠('덜 된 글', `「${보일글}」`, 첫줄);
      if (/^(en|mn)$/.test(언어) && !한글내용 && /[가-힣]{2,}/.test(글) && !/^(한국어|한글)$/.test(글) && !el.closest('[lang|=ko],[translate=no]')) 흠('다른 언어 글', `「${보일글}」`, 첫줄);
    }
    const 획 = ({ 남은: r }) => new DOMRect(r.x, r.y + r.height * 0.18, r.width, r.height * 0.64); // 줄 상자는 글자 획보다 위아래로 넓다
    // 서로 비쳐 겹친 두 글. 붙박이 머리줄 밑으로 지나가는 글과, 위쪽 바탕이 막혀 아래 글이 안 비치는 자리는 흠이 아니다
    for (let i = 0; i < 마디들.length; i += 1) for (let j = i + 1; j < 마디들.length; j += 1) {
      const a = 마디들[i], b = 마디들[j];
      if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const 겹 = a.줄.map(획).flatMap((p) => b.줄.map(획).map((q) => ({ x: Math.max(p.left, q.left), y: Math.max(p.top, q.top), w: Math.min(p.right, q.right) - Math.max(p.left, q.left), h: Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top), 작은: Math.min(p.width * p.height, q.width * q.height) })))
        .find((r) => r.w > 6 && r.h > 6 && r.w * r.h > r.작은 * 0.3);
      if (!겹 || 붙박이(a.el) !== 붙박이(b.el)) continue;
      const 함께 = [...조상들(a.el)].find((p) => p.contains(b.el));
      const 막힘 = [a.el, b.el].some((el) => { for (const p of 조상들(el)) { if (p === 함께) return false; if (막힌바탕(p)) return true; } return false; });
      if (!막힘) 흠('글이 겹침', `「${줄임(a.글)}」와 「${줄임(b.글)}」`, new DOMRect(겹.x, 겹.y, 겹.w, 겹.h), a.el);
    }
    for (const el of document.querySelectorAll(누름)) {
      const r = el.getBoundingClientRect();
      const 넘은 = Math.max(-r.left, r.right - innerWidth);
      if (넘은 > r.width * 0.25 && 넘은 < r.width * 0.95 && 창안(r) && !못누름(el) && 보이나(el) && !넘기는띠(el, null)) 흠('단추가 잘림', `화면 옆으로 나간 「${이름(el)}」`, r, el);
    }
    for (const g of document.images) {
      if (g.complete && !g.naturalWidth && g.currentSrc && 창안(g.getBoundingClientRect()) && 보이나(g)) 흠('깨진 그림', new URL(g.currentSrc).pathname, g.getBoundingClientRect());
    }
    return { 흠들, 줄들 };
  }

  /* ── 누를 것 ── */

  const 첫칸 = (el) => [...el.getClientRects()].find((v) => v.width > 1 && v.height > 1);
  /** 손님이 누를 곳(첫 줄의 가운데). 창 밖이면 null. */
  function 누를점(el) {
    const r = 첫칸(el), x = r?.left + r?.width / 2, y = r?.top + r?.height / 2;
    return x > 0 && y > 0 && x < innerWidth - 1 && y < innerHeight - 1 ? { x, y } : null;
  }
  const 내것 = (el, t) => !t || t === el || el.contains(t) || t.contains(el) || t.closest('label')?.control === el || (el.href && t.closest('a')?.href === el.href);
  /** 가운데와 네 귀 안쪽을 짚어 셋 이상이 다른 것이거나, 옆의 누름 칸이 넘어와 둘 이상을 가져가면 그 요소를 낸다. 화면을 다 덮은 창(대화창, 안내)은 따로 본다. */
  function 덮은것(el) {
    const r = 첫칸(el);
    if (!r) return null;
    const 짚음 = [[0.5, 0.5], [0.25, 0.3], [0.75, 0.3], [0.25, 0.7], [0.75, 0.7]].map(([a, b]) => [r.left + r.width * a, r.top + r.height * b])
      .filter(([a, b]) => a >= 0 && b >= 0 && a < innerWidth && b < innerHeight).map(([a, b]) => document.elementFromPoint(a, b));
    const 남 = 짚음.filter((t) => !내것(el, t));
    if (짚음.length && 남.length > 짚음.length / 2) return 남[0];
    const 넘어온 = 남.map((t) => t.closest(누름)).filter((t) => { const v = t?.getBoundingClientRect(); return v && (v.top < r.top - 2 || v.bottom > r.bottom + 2 || v.left < r.left - 2 || v.right > r.right + 2); });
    return 넘어온.length > 1 ? 넘어온[0] : null;
  }
  /** 화면 한가운데를 넓게 덮은 붙박이 층(대화창, 시작 카드) */
  function 덮는층(el) {
    let 층 = null;
    for (const p of 조상들(el)) {
      const r = p.getBoundingClientRect();
      if (붙박이(p) && r.width * r.height > innerWidth * innerHeight * 0.4 && r.left < innerWidth / 2 && r.right > innerWidth / 2 && r.top < innerHeight / 2 && r.bottom > innerHeight / 2) 층 = p;
    }
    return 층;
  }
  const 못누름 = (el) => el.disabled || el.closest('[inert],[aria-hidden=true],[aria-disabled=true],fieldset[disabled]') || getComputedStyle(el).pointerEvents === 'none';
  /** 굴리는 동안 한 번이라도 눌릴 수 있던 것은 열림이다. 끝까지 막혀 있던 것만 가운데로 옮겨 다시 짚는다. */
  const 열림 = new WeakSet();
  function 눌릴것보기() {
    for (const el of document.querySelectorAll(누름)) if (!열림.has(el) && !못누름(el) && 보이나(el) && 누를점(el) && !덮은것(el)) 열림.add(el);
  }
  async function 가린것들() {
    const 흠들 = [];
    const 층들 = new Set();
    for (const el of document.querySelectorAll(누름)) {
      if (열림.has(el) || 못누름(el) || !보이나(el)) continue;
      데려오기(el, 'center');
      await 쉼(80);
      if (!누를점(el)) continue;
      const 위 = 덮은것(el), { width, height } = 첫칸(el);
      if (!위) { 열림.add(el); continue; }
      const 층 = 덮는층(위);
      if (층) { // 뒤엣것이 안 눌리는 것이 맞다. 손님이 볼 글도 누를 것도 없는 층이 덮었으면 그것이 흠이다
        if (층들.has(층)) continue;
        층들.add(층);
        if (![...층.querySelectorAll(누름)].some(보이나) && !다듬기(층.innerText)) 흠들.push({ 종류: '화면이 막힘', 글: `화면을 덮어 아무것도 눌리지 않게 하는 「${이름(층)}」`, 자리: 선택자(층) });
      } else if (width * height < innerWidth * innerHeight / 2) 흠들.push({ 종류: '단추가 가림', 글: `「${이름(el)}」 위에 「${이름(위)}」`, 자리: 선택자(el), 꼴: 꼴(el) });
    }
    return 흠들;
  }
  const 고른것 = (el) => ['aria-selected', 'aria-pressed', 'aria-checked'].some((a) => el.getAttribute(a) === 'true') || (el.getAttribute('aria-current') || 'false') !== 'false'
    || (el.type === 'radio' && el.checked) || /(^|[\s_-])(on|active|selected|current)($|\s)/.test(`${typeof el.className === 'string' ? el.className : ''}`);
  /** 눌러 볼 것. 같은 꼴이 여럿이면 처음 둘과 마지막만 누른다. */
  function 누를것들() {
    const 무리 = new Map();
    for (const el of document.querySelectorAll(누름)) {
      if (/^(SELECT|TEXTAREA)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(button|submit|checkbox|radio)$/.test(el.type))) continue;
      if (못누름(el) || !보이나(el) || 고른것(el)) continue;
      무리.set(꼴(el), [...(무리.get(꼴(el)) || []), el]);
    }
    return [...무리.values()].flatMap((들) => (들.length > 3 ? [들[0], 들[1], 들.at(-1)] : 들))
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      .map((el) => ({ 자리: 선택자(el), 글: 이름(el), 주소: el.tagName === 'A' ? el.href : null, 새창: el.target === '_blank', 받기: el.hasAttribute('download'), 꼴: 꼴(el) }));
  }

  /* ── 눌렀을 때 바뀌나 ── 가만히 있어도 계속 바뀌는 자리(움직이는 글, 시계)는 바뀐 것으로 치지 않는다 */

  const 바뀐때 = new Map();
  let 신호 = [];
  const 적기 = (이름) => { if (!신호.includes(이름)) 신호.push(이름); };
  const 지켜보기 = () => new MutationObserver((들) => {
    const 지금 = performance.now();
    for (const m of 들) { const 앞 = 바뀐때.get(m.target); 바뀐때.set(m.target, { 처음: 앞 && 지금 - 앞.끝 < 700 ? 앞.처음 : 지금, 끝: 지금 }); }
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  지켜보기();
  for (const 일 of ['scroll', 'change', 'input', 'invalid', 'play', 'pause', 'volumechange', 'seeking', 'toggle']) document.addEventListener(일, () => 적기(일), true);
  let 둘째누름 = null;
  document.addEventListener('click', (e) => { if (e.detail === 2) 둘째누름 = 선택자(e.target.closest(누름) || e.target); }, true);

  const 글줄들 = (el) => el.innerText.split('\n').map(다듬기).filter(Boolean);
  const 구르는칸들 = (el) => [...조상들(el.parentElement)].filter((p) => p.scrollTop > 40 && p !== document.body).map((p) => [선택자(p), 글줄들(p)]);
  let 앞 = null;
  /** 가운데로 옮겨 놓고 누를 점을 낸다. 못 누르면 null. */
  async function 누르기전(자리) {
    const el = document.querySelector(자리);
    if (!el || 못누름(el) || !보이나(el) || 고른것(el)) return null;
    if (!누를점(el) || 덮은것(el)) { 데려오기(el); await 쉼(250); }
    return 덮은것(el) ? null : 누를점(el);
  }
  const 누를수있나 = async (것들) => { for (const { 자리 } of 것들) if (await 누르기전(자리)) return true; return false; };
  /** 마우스를 올려 둔 채 누르기 직전에 부른다. */
  function 재기시작(자리) {
    const 지금 = performance.now();
    const 소란 = new Set([...바뀐때].filter(([, 때]) => 때.끝 - 때.처음 > 500 && 지금 - 때.끝 < 700).map(([n]) => n));
    const el = document.querySelector(자리);
    앞 = { 때: 지금, 소란, 주소: location.href, 길이: history.length, 초점: document.activeElement, 밖: 밖.length, 자리, 누른것: el?.outerHTML, 구름: el ? 구르는칸들(el) : [], 켜짐: el?.checked, 글: 글지문(), 줄: 글줄들(document.body) };
    신호 = []; 둘째누름 = null;
  }
  /** 누르기 직전에 부르면, 누른 뒤 0.35초 사이에만 겹쳐 비치는 글을 모은다. 창보기는 멈춘 화면을 보아 이것을 못 본다. */
  let 스친것 = [];
  const 겹친것 = () => 둘러보기({ 연뒤: true }).흠들.filter((x) => x.종류 === '글이 겹침');
  function 스침재기() {
    const 앞것 = 겹친것().map((x) => x.글);
    스친것 = [];
    addEventListener('pointerup', () => [50, 150, 350].forEach((ms) => setTimeout(() => 스친것.push(...겹친것().filter((x) => !앞것.includes(x.글))), ms)), { once: true, capture: true });
  }
  const 스친겹침 = () => { const 남은것 = 겹친것().map((x) => x.글); return 스친것.filter((x) => !남은것.includes(x.글)).slice(0, 1); };
  /** 누른 뒤 다른 문서로 옮겨 왔나 */
  const 새문서 = () => !앞;
  function 바뀐것() {
    const 들 = [...신호];
    // 없는 자리를 가리키는 표(#없음)로 주소만 바뀐 것은 손님에게 아무 일도 아니다
    const 표만 = location.href.split('#')[0] === 앞.주소.split('#')[0] && location.hash.length > 1 && !document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!표만 && (location.href !== 앞.주소 || history.length !== 앞.길이)) 들.push('주소');
    if (밖.length > 앞.밖) 들.push('바깥 앱');
    if (document.querySelector(앞.자리)?.outerHTML !== 앞.누른것) 들.push('누른 것');
    if (document.activeElement !== 앞.초점 && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) 들.push('초점');
    for (const [n, 때] of 바뀐때) {
      if (때.끝 <= 앞.때) continue;
      let 시끄러운 = false;
      for (let p = n; p && p !== document.body && p !== document.documentElement; p = p.parentNode) if (앞.소란.has(p)) { 시끄러운 = true; break; }
      if (!시끄러운) { 들.push('화면'); break; }
    }
    return 들;
  }
  /** 누른 뒤의 뒤탈: 목차가 그 자리로 안 가거나, 안에서 구르던 목록이 맨 위로 튄 것 */
  async function 뒤탈(자리) {
    const 흠들 = [];
    const el = document.querySelector(자리);
    const 표 = el?.getAttribute?.('href');
    const 갈곳 = 표?.startsWith('#') && 표.length > 1 ? document.getElementById(decodeURIComponent(표.slice(1))) : null;
    if (갈곳 && 보이나(갈곳)) {
      for (let i = 0, 앞자리 = -1; i < 15 && 앞자리 !== 갈곳.getBoundingClientRect().top; i += 1) { 앞자리 = 갈곳.getBoundingClientRect().top; await 쉼(200); }
      const r = 갈곳.getBoundingClientRect();
      const 끝 = scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
      if (r.bottom < -innerHeight || (r.top > innerHeight && !끝)) 흠들.push({ 종류: '목차가 안 감', 글: `눌러도 그 자리가 보이지 않는 「${이름(el)}」`, 칸: 네모(el.getBoundingClientRect()) });
    }
    for (const [칸, 앞줄] of 앞.구름) {
      const p = document.querySelector(칸);
      if (!p || p.scrollTop > 4 || p.scrollHeight < p.clientHeight + 40) continue;
      // 내용이 거의 바뀌었으면 다음 화면으로 넘어간 것이라 맨 위부터 보이는 것이 맞다
      if (글줄들(p).filter((x) => 앞줄.includes(x)).length > 앞줄.length * 0.6) 흠들.push({ 종류: '목록이 튐', 글: `누르면 굴려 둔 목록이 맨 위로 돌아가는 「${el ? 이름(el) : 자리}」`, 칸: 네모(p.getBoundingClientRect()) });
    }
    return 흠들;
  }
  const 글지문 = () => 다듬기(document.body?.innerText).slice(0, 4000);
  const 본글 = new Set();
  /** 지금 화면의 글줄 가운데 아직 안 본 줄의 몫. 부를 때마다 본 것으로 친다. */
  function 새글몫() {
    const 줄들 = 글줄들(document.body);
    const 새줄 = 줄들.filter((x) => !본글.has(x));
    for (const x of 새줄) 본글.add(x);
    return 줄들.length ? 새줄.length / 줄들.length : 1;
  }
  /** 누르기 전과 글이 몇 줄 다른가(없어진 줄과 새로 나온 줄) */
  const 달라진줄수 = () => { const 지금 = 글줄들(document.body), 없는 = (a, b) => a.filter((x) => !b.includes(x)).length; return 없는(앞.줄, 지금) + 없는(지금, 앞.줄); };
  /** 누른 점에 아직 그 단추가 있나. 그대로 있으면 두 번째 누름도 그 단추가 받는다. */
  const 아직그자리 = (자리, { x, y }) => Boolean(document.querySelector(자리)?.contains(document.elementFromPoint(x, y)));
  /** 한 화면보다 먼 자리로 미끄러져 내려가는 쪽 안 링크인가. 두 번째 누름이 그때그때 지나가던 것에 닿으므로 되돌아갔는지를 잴 수 없다. */
  const 먼자리로 = (자리) => { const a = document.querySelector(자리)?.closest('a[href^="#"]'), 곳 = a && document.getElementById(decodeURIComponent(a.hash.slice(1))); return Boolean(곳 && Math.abs(곳.getBoundingClientRect().top - a.getBoundingClientRect().top) > innerHeight); };
  /** 두 번째 누름도 그 단추가 받았나. 누를 때마다 다시 그리는 목록이 있어 자리로 견준다. */
  const 같은것이받음 = (자리) => `${둘째누름} > `.startsWith(`${자리} > `);

  /* ── 늦게 드러나는 것 ── */

  /** 굴려 보아도 끝내 나타나지 않은 글 덩어리와, 높이가 0으로 접힌 칸 */
  async function 안나타난것들() {
    const 덩이 = new Set();
    const 걷개 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = 걷개.nextNode(); n; n = 걷개.nextNode()) {
      const el = n.parentElement;
      if (다듬기(n.data).length < 10 || el.closest(`${글아님},[inert],[hidden],dialog,[role=dialog],[role=menu],nav`) || !el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true })) continue;
      if (getComputedStyle(el).pointerEvents === 'none' || [...조상들(el)].some((p) => /absolute|fixed/.test(getComputedStyle(p).position))) continue;
      if (짙기(el) < 0.05) 덩이.add([...조상들(el)].findLast((p) => Number(getComputedStyle(p).opacity) < 0.05) || el);
    }
    const 흠들 = [];
    for (const el of [...덩이].slice(0, 6)) {
      데려오기(el);
      await 쉼(1200);
      if (el.isConnected && 짙기(el) < 0.05 && 창안(el.getBoundingClientRect())) 흠들.push({ 종류: '안 나타남', 글: `자리에 가도 나타나지 않는 「${줄임(다듬기(el.textContent))}」`, 자리: 선택자(el) });
    }
    for (const el of document.querySelectorAll('main *, body > *, section, [role=tabpanel]')) {
      if (el.offsetHeight > 0 || el.offsetWidth < innerWidth / 2 || !el.checkVisibility({ visibilityProperty: true }) || el.closest('[aria-hidden=true],details,[inert]')) continue;
      if (/absolute|fixed/.test(getComputedStyle(el).position) || 다듬기(el.innerText).length < 40) continue; // 감춰 둔 알림만 든 칸은 접힌 것이 아니다
      if (el.parentElement.querySelector('[aria-expanded=false],summary') || 흠들.some((x) => x.종류 === '접힌 칸')) continue;
      const 보이는글 = [...el.querySelectorAll('*')].some((c) => { const r = c.getBoundingClientRect(); const 틀 = [...조상들(c)].find((p) => /hidden|clip/.test(getComputedStyle(p).overflowY)); return r.height > 8 && (!틀 || 틀.getBoundingClientRect().height > 8); });
      if (!보이는글) 흠들.push({ 종류: '접힌 칸', 글: `높이가 0인 칸에 든 「${줄임(다듬기(el.innerText))}」`, 자리: 선택자(el) });
    }
    return 흠들;
  }

  /** 영상을 소리 없이 잠깐 틀어 본다. 브라우저가 못 푸는 꼴이면 묻지 않는다. */
  async function 안나오는영상들() {
    const 흠들 = [];
    for (const v of [...document.querySelectorAll('video')].filter((x) => x.currentSrc || x.src || x.querySelector('source')).slice(0, 8)) {
      if (!보이나(v)) continue;
      데려오기(v);
      const 처음 = { 멈춤: v.paused, 때: v.currentTime };
      v.muted = true;
      let 까닭 = null;
      for (let i = 0; i < 2; i += 1) { // 화면 밖으로 나간 영상을 쪽이 스스로 멈추면 play가 끊긴다. 그때는 한 번 더 튼다
        까닭 = await Promise.race([v.play().then(() => null, (e) => e.name), 쉼(8000).then(() => '늦음')]);
        if (까닭 !== 'AbortError') break;
        await 쉼(400);
      }
      await 쉼(600);
      const 나옴 = v.videoWidth > 0 && (v.currentTime !== 처음.때 || v.ended);
      const 코덱없음 = /mp4|mov/i.test(v.currentSrc) && !v.canPlayType('video/mp4; codecs="avc1.640028"');
      if (!나옴 && !코덱없음 && (v.error || 까닭)) 흠들.push({ 종류: '영상이 안 나옴', 글: new URL(v.currentSrc || v.src || v.querySelector('source').src, location.href).pathname, 자리: 선택자(v) });
      if (처음.멈춤) v.pause();
    }
    return 흠들;
  }

  /** 옆으로 밀리나. 바탕이 옆 넘침을 숨기면 손님은 밀 수 없다. */
  function 넘침(폭) {
    const 문서 = document.documentElement;
    const 숨김 = [문서, document.body].some((el) => /hidden|clip/.test(getComputedStyle(el).overflowX));
    if (문서.scrollWidth <= 폭 + 1 || 숨김) return [];
    const 넓은 = [...document.body.querySelectorAll('*')].filter((el) => 보이나(el) && el.getBoundingClientRect().right + scrollX > 폭 + 1 && !넘기는띠(el.parentElement, null)).at(-1);
    return [넓은 ? { 종류: '옆으로 넘침', 글: 이름(넓은), 자리: 선택자(넓은) } : { 종류: '옆으로 넘침', 글: '문서', 칸: { x: 0, y: 0, w: 폭, h: 40 } }];
  }
  /** 여는 중이라는 알림. 「유학을 준비하는 중이신가요」처럼 말이 이어지는 안내 문장은 알림이 아니고, 「불러오는 중… 40%」처럼 말이 끊긴 뒤에 붙는 것은 알림이다. */
  const 여는말 = /(불러오|여|준비하|읽)는\s*중(입니다|이에요)?\s*($|[.…!,:(\d])|잠시만 기다려(\s*주(세요|십시오))?[\s.…!]*$|^loading(\s*($|[.…!,:(\d])|\s+(the|your|more)\b|(\s+\S+){1,3}$)|(ачаалж байна|түр хүлээнэ үү)\s*($|[.…!,:(\d])/i;
  const 여는중 = () => 글마디들().find((x) => 여는말.test(x.글))?.글 || null;
  const 비었나 = () => 다듬기(document.body?.innerText).length < 20 && ![...document.querySelectorAll('img,video,canvas,svg')].some((el) => el.getBoundingClientRect().width > innerWidth / 3);

  /** 실제로 구르는 바탕(문서이거나, 화면을 거의 채운 안쪽 칸) */
  function 구르는바탕() {
    if (document.documentElement.scrollHeight > innerHeight + 40) return document.scrollingElement;
    return [...document.querySelectorAll('body *')].filter((el) => el.scrollHeight > el.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(el).overflowY) && el.clientHeight * el.clientWidth > innerHeight * innerWidth * 0.5)
      .sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || document.scrollingElement;
  }
  const 자리 = () => { const p = 구르는바탕(); return { 위: p.scrollTop, 높이: p.scrollHeight, 창: p.clientHeight }; };
  const 굴리기 = (위) => { 구르는바탕().scrollTo({ top: 위, behavior: 'instant' }); };

  /** 찍을 자리를 창 가운데로 옮기고 그 네모를 낸다 */
  function 옮겨보기(자리) {
    const el = document.querySelector(자리);
    if (el) 데려오기(el);
    return el && 네모(el.getBoundingClientRect());
  }

  /** 이 쪽에서 갈 수 있는 곳 */
  const 링크들 = () => [...[...document.querySelectorAll('a[href]')].map((a) => ({ 주소: a.href, 글: 이름(a) })), ...[...document.querySelectorAll('iframe[src]')].map((f) => ({ 주소: f.src, 글: f.title || '끼운 화면' }))];

  window.__손님눈 = { 둘러보기, 남아있나, 모습, 옮기기전, 멎기, 요소글줄, 눌릴것보기, 가린것들, 누를것들, 누르기전, 누를수있나, 스침재기, 스친겹침, 재기시작, 새문서, 바뀐것, 뒤탈, 글지문, 달라진줄수, 새글몫, 아직그자리, 먼자리로, 같은것이받음, 안나타난것들, 안나오는영상들, 넘침, 여는중, 비었나, 자리, 굴리기, 옮겨보기, 링크들 };
}

/** 두 그림에서 눈에 띄게 달라진 점의 수. 브라우저는 같은 화면을 다시 그리면서 점 하나의 밝기를 한 눈금 다르게 낼 때가 있다. 도우미 쪽에서 돈다. */
export async function 달라진점수(그림들) {
  const [앞, 뒤] = await Promise.all(그림들.map(async (그림) => {
    const 비트 = await createImageBitmap(await (await fetch(`data:image/png;base64,${그림}`)).blob());
    const 판 = new OffscreenCanvas(비트.width, 비트.height).getContext('2d', { willReadFrequently: true });
    판.drawImage(비트, 0, 0);
    return 판.getImageData(0, 0, 비트.width, 비트.height).data;
  }));
  if (앞.length !== 뒤.length) return Infinity;
  let 수 = 0;
  for (let i = 0; i < 앞.length; i += 4) if (Math.max(Math.abs(앞[i] - 뒤[i]), Math.abs(앞[i + 1] - 뒤[i + 1]), Math.abs(앞[i + 2] - 뒤[i + 2])) > 12) 수 += 1;
  return 수;
}

/** 그려진 그림에서 글줄마다, 글자색과 바탕이 거의 같은 조각의 몫을 잰다. 도우미 쪽(빈 화면)에서 돈다. */
export async function 대비재기([그림, 줄들]) {
  const 비트 = await createImageBitmap(await (await fetch(`data:image/png;base64,${그림}`)).blob());
  const 판 = new OffscreenCanvas(비트.width, 비트.height).getContext('2d', { willReadFrequently: true });
  판.drawImage(비트, 0, 0);
  const 붓 = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const 색풀기 = (글) => { 붓.clearRect(0, 0, 1, 1); 붓.fillStyle = 글; 붓.fillRect(0, 0, 1, 1); const [r, g, b, a] = 붓.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const 펴기 = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  const 밝기 = (r, g, b) => 0.2126 * 펴기(r) + 0.7152 * 펴기(g) + 0.0722 * 펴기(b);
  return 줄들.map((줄) => {
    const x = Math.max(0, 줄.x), y = Math.max(0, 줄.y), w = Math.min(비트.width - x, 줄.w), h = Math.min(비트.height - y, 줄.h);
    const [r, g, b, a] = 색풀기(줄.색);
    const 짙기 = a * 줄.짙기;
    if (w < 8 || h < 8 || 짙기 < 0.5) return 0;
    const 조각 = Math.max(12, h), 속 = 줄.섞음 ? Math.round(h / 4) : 0, { data } = 판.getImageData(x, y, w, h); // 줄의 칸은 글자보다 커서 위아래 옆줄의 바탕이 낀다. 획이 보이는지는 가운데만 본다
    let 묻힘 = 0, 모두 = 0;
    for (let 왼 = 0; 왼 + 조각 / 2 < w; 왼 += 조각) {
      const 값 = [];
      for (let i = 왼; i < Math.min(w, 왼 + 조각); i += 2) for (let j = 속; j < h - 속; j += 2) {
        const k = (j * w + i) * 4, [p, q, s] = [data[k], data[k + 1], data[k + 2]];
        const 글밝기 = 밝기(r * 짙기 + p * (1 - 짙기), g * 짙기 + q * (1 - 짙기), b * 짙기 + s * (1 - 짙기)), 바탕밝기 = 밝기(p, q, s);
        값.push(줄.섞음 ? 바탕밝기 + 0.05 : (Math.max(글밝기, 바탕밝기) + 0.05) / (Math.min(글밝기, 바탕밝기) + 0.05));
      }
      값.sort((m, n) => m - n);
      모두 += 1;
      const 끝 = Math.floor(값.length * 0.03);
      // 글자 획이 덮은 화소를 빼고 바탕만 본다. 섞어 그리는 글은 거기에 획이 보이는지, 곧 가장 밝은 화소와 어두운 화소가 다른지 본다
      if ((줄.섞음 ? 값.at(-1 - 끝) / 값[끝] : 값[Math.floor(값.length * (줄.그림자 ? 0.95 : 0.8))]) < 1.5) 묻힘 += 1;
    }
    return 모두 ? 묻힘 / 모두 : 0;
  });
}

const 위험낱말 = /삭제|탈퇴|해지|로그아웃|\bdelete\b|\blog\s*out\b|\bsign\s*out\b/i;
/** 눌러 보지 않을 까닭 또는 null. 바깥 주소와 받기는 누르지 않고 살아 있는지만 본다. 사는 단추는 누른다. 양식과 쓰기 요청은 부르는 쪽이 모두 붙잡는다. */
export function 안누를까닭({ 글, 주소, 새창, 받기 }, 지금주소) {
  if (위험낱말.test(글)) return '위험한 낱말';
  if (!주소) return null;
  const 갈곳 = new URL(주소, 지금주소);
  if (!/^https?:$/.test(갈곳.protocol)) return 갈곳.protocol === 'javascript:' ? null : '바깥 앱';
  if (갈곳.origin !== new URL(지금주소).origin) return '바깥 주소';
  if (받기 || /\.(zip|pdf|exe|dmg|apk|mp4|mov|mp3|png|jpe?g)$/i.test(갈곳.pathname)) return '받기';
  return 새창 ? '새 창' : null;
}
