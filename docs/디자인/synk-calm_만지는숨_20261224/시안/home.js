{
  const ROWS = [
    ['손짓', '지그시 누르며 들이쉬고, 손을 떼며 내쉽니다', '아래 줄에서 위 줄로 쓸며 들이쉬고, 내려오며 내쉽니다', '등을 쓸어 올리며 들이쉬고, 쓸어 내리며 내쉽니다'],
    ['눈을 감으면', '바람이 차오르다 맑은 소리가 나면 내쉽니다', '음이 올라가면 들숨, 내려오면 날숨입니다', '고르릉 소리가 숨의 길이를 알려 줍니다'],
    ['잘 맞는 때', '일하다 잠깐, 한 손만 쓸 수 있을 때', '생각이 여러 갈래로 흩어질 때', '잠들기 전, 마음이 허전할 때'],
    ['아쉬운 점', '손에 닿는 느낌은 셋 가운데 가장 옅습니다', '진짜 가야금을 녹음해 쓰면 더 깊어집니다', '오래 쓸면 팔을 계속 움직여야 합니다'],
  ];
  const WHO = ['커튼', '열두 줄', '노야'];
  const FOUR = [['#look-dawn', 'dawn', '과열 식히기', '새벽 창가의 커튼'], ['#listen', 'hyeon', '초점 모으기', '가야금 열두 줄'], ['#look-dusk', 'dusk', '깊은 이완', '저녁 햇살의 커튼'], ['#touch-night', 'noya', '밤의 전환', '자는 노야']];
  const REFS = [
    ['https://www.dezeen.com/2015/05/29/daniel-rozin-pompom-mirror-interactive-silhouettes-fur-tufts-descent-with-modificationbitforms-gallery-new-york/', '다니엘 로진 「폼폼 미러」', '손짓을 따라 털이 눕고 서며 밝기가 갈립니다. 노야의 등이 손 아래에서 대답하는 방식입니다.'],
    ['https://experiments.withgoogle.com/conductor', '알렉산더 첸 「컨덕터」', '뉴욕 지하철 노선을 줄 삼아 뜯는 작품입니다. 손에 걸리면 휘고 놓으면 우는 줄이 여기서 나왔습니다.'],
    ['https://www.dezeen.com/2012/08/29/dutch-pavilion-at-venice-architecture-biennale-2012/', '페트라 블레즈 「리셋」, 베네치아 비엔날레', '큰 커튼이 움직이는 것만으로 빈 방의 빛이 달라집니다. 커튼 화면의 출발점입니다.'],
    ['https://studiodrift.com/work/shylight/', '스튜디오 드리프트 「샤이라이트」', '살아 있는 것처럼 부풀었다 오므라드는 비단 등입니다. 셋의 숨 쉬는 박자를 여기서 배웠습니다.'],
  ];
  const $ = (id) => document.getElementById(id); const el = (tag, text, kids = []) => { const n = document.createElement(tag); if (text) n.textContent = text; n.append(...kids); return n; };
  $('rows').append(...ROWS.map(([name, ...cells]) => { const row = el('div', '', [el('h3', name), el('dl', '', cells.map((c, i) => el('div', '', [el('dt', WHO[i]), el('dd', c)])))]); row.className = 'row'; return row; }));
  $('four').append(...FOUR.map(([href, pic, name, what]) => { const a = el('a'), img = el('img'); a.href = href; img.src = `img/four-${pic}.webp`; img.alt = ''; img.loading = 'lazy'; a.append(img, el('div', '', [el('b', name), el('span', what)])); return a; }));
  $('refs').append(...REFS.map(([href, name, what]) => { const a = el('a', '', [el('b', name), el('span', what)]); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }));

  // 겹쳐 놓은 영상 셋. 화면이 세로인지 가로인지에 따라 맞는 판을 고르고, 그림 셋이 다 온 뒤에 빛을 들인다.
  // 창 모양이 바뀌면 옛 판을 걷고 새 판이 올 때까지 비워 둔다. 세로 그림이 가로 자리에 잘린 채 보이지 않게
  const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches, tall = matchMedia('(max-aspect-ratio:4/5)'), stage = document.querySelector('.stage'), clips = [...document.querySelectorAll('.room video')];
  const loops = (on) => clips.forEach((v) => { if (on && !STILL) v.play().catch(() => {}); else v.pause(); });
  const dress = () => {
    const file = (v) => `loops/${v.dataset.clip}${tall.matches ? '' : '-w'}`; if (clips.every((v) => v.dataset.now === file(v))) return; stage.classList.remove('lit');
    const come = clips.map((v) => { const f = v.dataset.now = file(v); v.removeAttribute('src'); v.removeAttribute('poster'); v.style.backgroundImage = ''; v.load(); return new Promise((done) => { const i = new Image(); i.onload = i.onerror = () => done(); i.src = `${f}.webp`; }).then(() => { if (v.dataset.now !== f) return; v.poster = `${f}.webp`; v.style.backgroundImage = `url(${f}.webp)`; v.src = `${f}.mp4`; if (!box && !STILL) v.play().catch(() => {}); }); });
    const mine = clips[0].dataset.now; Promise.race([Promise.all(come), new Promise((r) => setTimeout(r, 2500))]).then(() => { if (clips[0].dataset.now === mine) { stage.classList.add('lit'); stock(2600); } });
  };

  // 들어가고 나오기: 주소 끝의 이름 하나로 오간다. 고른 자리의 그림이 자라 화면을 채우고, 그 자리에서 진짜 화면으로 넘어간다
  const ROOM = { touch: ['noya', 'focus'], 'touch-night': ['noya', 'sleep'], listen: ['hyeon', 'focus'], look: ['curtain', 'focus'], 'look-dawn': ['curtain', 'reset'], 'look-dusk': ['curtain', 'recover'] }, CLIP = { noya: 'cat', hyeon: 'wood', curtain: 'cloth' }; const ease = 'cubic-bezier(.6,0,.1,1)'; let box = null, from = null, top = 0, told = false;
  // 창 비율에 가장 가까운 큰 그림을 고른다. 진짜 화면으로 넘어갈 때 두 그림이 어긋나 겹쳐 보이지 않게
  const wide = () => { const r = innerWidth / innerHeight; return tall.matches ? '' : r < 1.46 ? '-pc43' : r < 1.79 ? '-pc' : '-pc20'; };
  const box4 = (r) => `inset(${Math.max(0, r.top)}px ${Math.max(0, innerWidth - r.right)}px ${Math.max(0, innerHeight - r.bottom)}px ${Math.max(0, r.left)}px)`;
  function open(name) {
    if (box) return; const [room, scene] = ROOM[name], way = $(room); from = document.activeElement; top = scrollY; const seen = top < innerHeight * .5; if (!seen) scrollTo(0, 0);
    box = el('div'); box.className = 'open'; box.style.background = room === 'curtain' ? '#dfe4ec' : '#000'; const f = el('iframe'); f.title = way.querySelector('strong').textContent + ' 쉬는 숨'; f.allow = 'autoplay'; f.src = `${room}/index.html#s=${scene}`; let pic = null; const t = STILL || !seen ? 1 : 900;
    if (seen) { pic = el('img'); pic.alt = ''; pic.src = `loops/${room}${wide()}.webp`; box.append(pic); } box.append(f); document.body.append(box); document.body.classList.add('in');
    // 줄과 고양이는 첫 화면에 놓인 바로 그 자리에서 자라고, 커튼은 자락이 내려오듯 아래로 펼쳐진다
    if (seen) { const a = document.querySelector('.room .' + CLIP[room]).getBoundingClientRect(), s = room === 'curtain' ? 1.05 : Math.max(.2, a.width / innerWidth); const start = room === 'curtain' ? `translate(0px,-2%) scale(${s})` : tall.matches ? `translate(${a.left}px,${a.top + (a.height - innerHeight * s) / 2}px) scale(${s})` : `translate(${a.left}px,${a.bottom - innerHeight * s}px) scale(${s})`;
      box.animate([{ clipPath: box4(room === 'curtain' ? way.getBoundingClientRect() : { top: Math.max(0, a.top), left: Math.max(0, a.left), right: Math.min(innerWidth, a.right), bottom: Math.min(innerHeight, a.bottom) }) }, { clipPath: 'inset(0px)' }], { duration: t, easing: ease, fill: 'both' }); pic.animate([{ transform: start }, { transform: 'none' }], { duration: t, easing: ease, fill: 'both' }); }
    box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: STILL ? 1 : 420, easing: 'ease-in-out', fill: 'both' });
    setTimeout(() => { if (box) loops(false); }, t); const began = performance.now(); told = false;   // 그림이 다 덮으면 뒤의 영상을 쉬게 해서 방이 빨리 열린다
    const wait = () => { if (!box) return; let ready = told; try { ready ||= f.contentWindow.ready > 4 || f.contentWindow.failed; } catch { ready ||= performance.now() - began > 15000; } if (ready && performance.now() - began > t + 60) { box.classList.add('live'); f.focus(); setTimeout(() => pic?.remove(), 900); } else setTimeout(wait, 60); }; wait();
  }
  function close() { if (!box) return; const b = box; box = null; hush(b); document.body.classList.remove('in'); loops(true); scrollTo(0, top); from?.focus?.({ preventScroll: true }); b.style.pointerEvents = 'none'; b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: STILL ? 1 : 420, easing: 'ease', fill: 'forwards' }).onfinish = () => b.remove(); }
  // 방을 고르며 누른 이 손길로 소리 길을 열어 방에 건네준다. 나설 때는 소리도 그림과 함께 물러난다
  const kind = (v) => { try { if (navigator.audioSession) navigator.audioSession.type = v; } catch { /* 지원하지 않는 기기 */ } };
  // 소리 장치를 처음 만들 때는 화면이 잠깐 멈칫한다(붐비는 PC에서 0.7초까지 쟀다). 그래서 빛이 다 든 뒤 한가할 때 미리 만들어 두고, 고르는 순간에는 켜기만 한다
  let spare = null; const make = () => { try { return new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch { return null; /* 소리를 못 내는 기기. 방에서 다시 해 본다 */ } };
  const stock = (ms) => setTimeout(() => (window.requestIdleCallback || setTimeout)(() => { if (!box && !window.calmAudio) spare ||= make(); }), ms);
  const lend = () => { window.calmAudio?.close().catch(() => {}); kind('playback'); const ac = window.calmAudio = spare || make(); spare = null; ac?.resume().catch(() => {}); };
  const hush = (b) => { const ac = window.calmAudio; window.calmAudio = null; try { b.querySelector('iframe').contentWindow.calm?.sound?.mute(true); } catch { /* 이미 닫힌 방 */ } setTimeout(() => { ac?.close().catch(() => {}); if (!box) kind('auto'); stock(300); }, 440); };
  addEventListener('click', (e) => { const a = e.target.closest?.('a[href^="#"]'); if (a && ROOM[a.hash.slice(1)]) lend(); });
  let came = false; const route = () => { const name = location.hash.slice(1); if (ROOM[name]) open(name); else close(); };
  const home = () => { if (!came) { location.hash = '#top'; return; } history.back(); setTimeout(() => { if (box) location.hash = '#top'; }, 600); };
  addEventListener('hashchange', () => { came = Boolean(ROOM[location.hash.slice(1)]); route(); }); addEventListener('message', (e) => { if (e.source !== box?.querySelector('iframe')?.contentWindow) return; if (e.data === 'calm-ready') told = true; if (e.data === 'calm-home') home(); }); addEventListener('keydown', (e) => { if (e.key === 'Escape' && box) home(); });
  // 보이지 않을 때는 되풀이 영상을 쉬게 한다
  const sight = new IntersectionObserver((list) => { if (!box) loops(list[0].isIntersecting); }); sight.observe(stage); tall.addEventListener('change', dress); dress(); route();
}
