(() => {
  // 03 브랜드 맞춤 제작(12-16 시안): 무대 액자 바꾸기, 큰 낱말 줄, 보기 창
  const root = document.getElementById('bespoke');
  if (!root || !root.classList.contains('bz')) return;
  const $ = (s) => root.querySelector(s);
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  // 무대 액자: 세 가지 제작물(전속 모델 사진, 움직이는 마스코트, 말하는 대표님)이 차례로 바뀐다.
  // 사진은 3.6초(홈 시안 액자와 같은 빠르기), 영상은 한 바퀴(5초) 동안 선다. 무대가 화면에 들어온 뒤에만 영상을 받는다.
  const frames = [...root.querySelectorAll('#bz-frame > img, #bz-frame > video')], cap = $('#bz-capt'), capn = $('#bz-capn'), line = $('#bz-sub');
  let fi = 0, timer = 0, lineTimer = 0, seen = false;
  const isVid = (el) => el.tagName === 'VIDEO';
  // 말하는 액자 아래에 지금 하는 말의 이름이 1.65초씩 바뀐다(영상 한 바퀴 5초). 보기 창의 소리 단추와 같은 이름이다
  const LINES = [['ko', '한국어'], ['en', 'English'], ['ja', '日本語']];
  function showLine(k) {
    clearTimeout(lineTimer);
    const on = 'say' in frames[fi].dataset;
    line.classList.toggle('on', on);
    if (!on) return;
    [line.lang, line.textContent] = LINES[k];
    if (k < LINES.length - 1) lineTimer = setTimeout(() => showLine(k + 1), 1650);
  }
  function showFrame(k) {
    fi = k;
    frames.forEach((el, j) => {
      el.classList.toggle('on', j === k);
      if (!isVid(el)) return;
      if (j === k) { el.currentTime = 0; el.play().catch(() => {}); } else el.pause();
    });
    capn.textContent = frames[k].dataset.name || '';
    cap.textContent = frames[k].dataset.cap || '';
    showLine(0);
  }
  function tick() {
    clearTimeout(timer);
    if (!seen || still.matches) return;
    timer = setTimeout(() => {
      if (still.matches) return;
      if (document.hidden) { tick(); return; }
      showFrame((fi + 1) % frames.length);
      tick();
    }, isVid(frames[fi]) ? 5000 : 3600);
  }
  new IntersectionObserver((es) => {
    const vis = es.some((e) => e.isIntersecting);
    if (vis && !seen) frames.forEach((el) => { if (isVid(el) && el.dataset.src) { el.src = el.dataset.src; el.preload = 'auto'; } });
    const back = vis && !seen;
    seen = vis;
    if (back && isVid(frames[fi]) && !still.matches && !view.open) showFrame(fi);
    if (vis) { if (!view.open) tick(); } else { clearTimeout(timer); frames.forEach((el) => isVid(el) && el.pause()); }
  }, { threshold: 0.25 }).observe($('.bz-stage'));
  document.addEventListener('visibilitychange', () => { const el = frames[fi]; if (isVid(el)) document.hidden ? el.pause() : seen && !still.matches && el.play().catch(() => {}); });

  const V = [
    { n: '01', big: '전속 모델', h: '다른 광고에서는 볼 수 없는 얼굴',
      p: '각도와 옷이 바뀌어도 늘 같은 한 사람입니다. 손에 든 제품도 본래 모양과 질감이 그대로 살아납니다.',
      get: ['상세페이지 사진과 6컷 캠페인 사진', '15초와 30초 분량 광고 영상', '세로, 정사각, 가로 세 가지 판', '다음 광고에도 같은 얼굴로 이어 쓰기'],
      go: '전속 모델 문의하기',
      media: [
        { i: 'img/bespoke/brand-2.webp', alt: '전속 모델이 갈색 병을 얼굴 옆에 든 사진' },
        { v: 'media/model-twin.mp4', poster: 'img/bespoke/brand-1.webp', alt: '같은 모델이 말하는 5초 영상' },
        { i: 'img/bespoke/brand-3.webp', alt: '같은 모델의 다음 시즌 화보' },
      ] },
    { n: '02', big: '마스코트', h: '가게와 브랜드 전용 입체 캐릭터',
      p: '정면과 옆, 뒷모습까지 갖춘 입체 캐릭터를 만듭니다. 포장과 굿즈부터 움직이는 영상, 메신저 스티커까지 함께 드립니다.',
      get: ['정면, 옆, 뒷모습과 표정 9가지', '굿즈와 포장에 바로 쓸 그림', '5초 분량 움직이는 영상', '메신저 스티커 12가지'],
      go: '마스코트 문의하기',
      media: [
        { v: 'media/ip-motion.mp4', poster: 'media/ip-hero.webp', alt: '여우 마스코트가 움직이는 5초 영상' },
        { i: 'media/ip-turnaround.webp', alt: '마스코트의 정면, 옆, 뒷모습' },
        { i: 'media/ip-expressions.webp', alt: '마스코트 표정 9가지' },
        { i: 'media/ip-merch.webp', alt: '마스코트를 얹은 포장과 굿즈' },
      ] },
    { n: '03', big: '대표님 영상', h: '대본만으로 만드는 대표님 영상',
      p: '대표님이나 원장님이 처음 한 번 3분만 찍어 두시면, 다음부터는 대본만 보내셔도 세 나라 말 영상이 완성됩니다.',
      get: ['한국어, 영어, 일본어로 말하는 영상', '다음 편부터 대본만으로 받는 새 영상', '본인이 직접 승인한 것만 사용', '계약이 끝나면 남긴 영상과 목소리 삭제'],
      go: '대표님 영상 문의하기', voice: true,
      media: [
        { v: 'media/founder-twin.mp4', poster: 'img/bespoke/founder-2.webp', alt: '대표님이 말하는 5초 영상' },
        { i: 'img/bespoke/founder-3.webp', alt: '같은 대표님이 태블릿을 들고 선 사진' },
        { i: 'img/bespoke/founder-1.webp', alt: '같은 대표님의 정면 사진' },
      ] },
  ];

  const SAY = {
    kr: { src: 'media/voice-founder-kr.mp3', t: '스튜디오에 매번 가지 않으셔도 됩니다. 대본 한 줄만 넣으면 한국어부터 해외 바이어용 영어, 일본어 영상까지 제 목소리 그대로 완성됩니다.' },
    en: { src: 'media/voice-founder-en.mp3', t: 'You do not need to book a studio every week. From a single script, your digital twin delivers natural briefings in Korean, English, and Japanese in one consistent voice.' },
    jp: { src: 'media/voice-founder-jp.mp3', t: '毎回スタジオで撮影する必要はありません。台本を一つ入れるだけで、韓国語から英語、日本語まで同じ声と雰囲気で届けられます。' },
  };

  // 큰 낱말 줄: 올리거나 고르면 그 줄만 검게, 누르면 보기 창
  const rows = [...root.querySelectorAll('.bz-row')];
  const lightRow = (r) => { rows.forEach((x) => x.classList.toggle('on', x === r)); playRow(); };
  // 대표님 줄의 칸에서는 말하는 영상이 움직인다(무대와 같은 파일이라 새로 받지 않는다). 마우스로 고르는 화면에서는 고른 줄일 때만, 휴대폰에서는 줄이 화면에 들어온 동안만 움직인다
  const rowVid = root.querySelector('.bz-row .ph video'), hover = matchMedia('(hover:hover)');
  let rowSeen = false;
  function playRow() {
    if (!rowVid || still.matches) return;
    if (rowSeen && !view.open && (!hover.matches || rowVid.closest('.bz-row').classList.contains('on'))) {
      if (!rowVid.getAttribute('src')) rowVid.src = rowVid.dataset.src;
      rowVid.play().catch(() => {});
    } else rowVid.pause();
  }
  if (rowVid) new IntersectionObserver((es) => { rowSeen = es.some((e) => e.isIntersecting); playRow(); }, { threshold: 0.4 }).observe(rowVid.closest('.bz-row'));
  rows.forEach((r) => {
    r.addEventListener('mouseenter', () => lightRow(r));
    r.addEventListener('focus', () => lightRow(r));
    r.addEventListener('click', () => open(+r.dataset.bz));
  });

  const view = $('#bz-view'), main = $('#bz-main'), thumbs = $('#bz-thumbs'), audio = $('#bz-audio');
  const voice = $('#bz-voice'), sub = $('#bz-voice-sub');
  let cur = 0;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // 영상 아래 가는 진행 선: 지금 움직이는 영상이라는 것을 사진과 구별해 보여 준다
  let raf = 0;
  function placeProg(v, bar) {
    const mr = main.getBoundingClientRect(), vr = v.getBoundingClientRect();
    const iw = v.videoWidth || vr.width, ih = v.videoHeight || vr.height;
    const s = Math.min(vr.width / iw, vr.height / ih), w = iw * s, h = ih * s;
    bar.style.left = `${vr.left - mr.left + (vr.width - w) / 2}px`;
    bar.style.top = `${vr.top - mr.top + (vr.height + h) / 2 + 10}px`;
    bar.style.width = `${w}px`;
  }
  function show(m) {
    cancelAnimationFrame(raf);
    main.innerHTML = m.v
      ? `<video src="${esc(m.v)}" poster="${esc(m.poster)}" muted loop playsinline ${still.matches ? 'controls' : 'autoplay'} aria-label="${esc(m.alt)}"></video><span class="bz-prog" aria-hidden="true"><i></i></span>`
      : `<img src="${esc(m.i)}" alt="${esc(m.alt)}">`;
    const v = main.querySelector('video'), bar = main.querySelector('.bz-prog');
    if (!v || still.matches) { if (bar) bar.remove(); return; }
    const fillBar = bar.firstElementChild;
    const step = () => {
      if (v.duration) fillBar.style.transform = `scaleX(${v.currentTime / v.duration})`;
      raf = requestAnimationFrame(step);
    };
    v.addEventListener('loadedmetadata', () => placeProg(v, bar));
    placeProg(v, bar);
    raf = requestAnimationFrame(step);
  }
  addEventListener('resize', () => { const v = main.querySelector('video'), bar = main.querySelector('.bz-prog'); if (v && bar) placeProg(v, bar); });
  function stopVoice() {
    audio.pause();
    voice.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    sub.textContent = '';
  }
  function fill(k) {
    cur = (k + V.length) % V.length;
    const d = V[cur];
    stopVoice();
    $('#bz-v-n').textContent = d.n;
    $('#bz-v-big').textContent = d.big;
    $('#bz-v-t').textContent = d.h;
    $('#bz-v-p').textContent = d.p;
    $('#bz-v-get').innerHTML = d.get.map((g) => `<li>${esc(g)}</li>`).join('');
    $('#bz-v-go-t').textContent = d.go;
    voice.hidden = !d.voice;
    thumbs.innerHTML = d.media.map((m, i) => `<button type="button" data-m="${i}" aria-pressed="${i === 0}" aria-label="${esc(m.alt)}"><img src="${esc(m.poster || m.i)}" alt="">${m.v ? '<span class="play" aria-hidden="true"></span>' : ''}</button>`).join('');
    show(d.media[0]);
    const prev = V[(cur + V.length - 1) % V.length], next = V[(cur + 1) % V.length];
    $('#bz-prev').textContent = `← ${prev.n} ${prev.big}`;
    $('#bz-next').textContent = `${next.n} ${next.big} →`;
  }
  function open(k) {
    fill(k);
    // 창이 열린 동안 뒤의 무대와 줄 영상은 쉰다
    clearTimeout(timer);
    frames.forEach((el) => isVid(el) && el.pause());
    rowVid?.pause();
    document.documentElement.classList.add('bz-lock');
    if (!view.open) view.showModal();
  }
  // 첫 화면 액자와 오른쪽 설명을 누르면 지금 보이는 제작물의 보기 창이 열린다
  $('#bz-cap').addEventListener('click', () => open(fi));
  $('#bz-frame').addEventListener('click', () => open(fi));
  thumbs.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-m]'); if (!b) return;
    thumbs.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    show(V[cur].media[+b.dataset.m]);
  });
  voice.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-lang]'); if (!b) return;
    const on = b.getAttribute('aria-pressed') === 'true';
    stopVoice();
    if (on) return;
    const s = SAY[b.dataset.lang];
    b.setAttribute('aria-pressed', 'true');
    sub.textContent = s.t;
    audio.src = s.src;
    audio.play().catch(() => {});
  });
  audio.addEventListener('ended', () => voice.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false')));
  $('#bz-prev').addEventListener('click', () => fill(cur - 1));
  $('#bz-next').addEventListener('click', () => fill(cur + 1));
  $('#bz-x').addEventListener('click', () => view.close());
  // 문의 단추는 창을 닫고, 캐스팅북의 문의 처리(data-inq)가 그대로 이어받는다. 고른 제작은 문의 글 첫 줄에 들어간다
  const PICK = ['전속 모델', '마스코트', '대표님 영상'];
  $('#bz-v-go').addEventListener('click', () => { window.__bzPick = PICK[cur]; view.close(); });
  $('.bz-cta').addEventListener('click', () => { window.__bzPick = ''; });
  view.addEventListener('click', (e) => { if (e.target === view) view.close(); });
  view.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); fill(cur - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); fill(cur + 1); }
  });
  view.addEventListener('close', () => {
    stopVoice();
    cancelAnimationFrame(raf);
    main.innerHTML = '';
    document.documentElement.classList.remove('bz-lock');
    if (seen && !still.matches) { showFrame(fi); tick(); }
    playRow();
  });
})();
