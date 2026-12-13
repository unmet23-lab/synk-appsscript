(() => {
  const isEn = document.documentElement.lang === 'en';
  const motionQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  const isReducedMotion = () => !!(motionQuery && motionQuery.matches);
  const isSaveData = () => !!(navigator.connection && navigator.connection.saveData);

  const SCHEDULE = [
    ['03:30', '홈페이지 화면 점검', '화면 점검', 'Site screen check', 'Site check'],
    ['05:00', '인기 콘텐츠 조사', '콘텐츠 조사', 'Top content research', 'Top content'],
    ['06:15', '공모전 자격 확인', '공모전 자격', 'Contest eligibility', 'Eligibility'],
    ['07:10', 'AI 도구 동향 조사', 'AI 동향', 'AI tool research', 'AI trends'],
    ['09:00', 'SNS 성과 수집', 'SNS 성과', 'Social stats', 'Social stats'],
    ['09:30', '공모전 지도 갱신', '공모전 지도', 'Contest map update', 'Contest map'],
    ['10:30', '서울 여행 자료 확인', '여행 자료', 'Seoul travel check', 'Travel data'],
    ['10:34', '채널 구독자 확인', '구독자 확인', 'Channel subscribers', 'Subscribers'],
    ['10:40', '유학 일정 만료 확인', '유학 일정', 'Study deadline check', 'Study dates'],
    ['12:10', '공모전 자격 확인', '공모전 자격', 'Contest eligibility', 'Eligibility'],
    ['15:20', '유학 공고 변경 확인', '유학 공고', 'Study notice check', 'Study notice'],
    ['15:30', '공모전 지도 갱신', '공모전 지도', 'Contest map update', 'Contest map'],
    ['17:10', '공모전 자격 확인', '공모전 자격', 'Contest eligibility', 'Eligibility'],
    ['17:40', '인기 영상 조사', '영상 조사', 'Top video research', 'Top videos'],
    ['19:12', '클립 카드 추가', '클립 추가', 'Clip card addition', 'Clip cards'],
    ['21:00', 'SNS 성과 수집', 'SNS 성과', 'Social stats', 'Social stats'],
    ['22:10', '공모전 자격 확인', '공모전 자격', 'Contest eligibility', 'Eligibility']
  ].map((row) => ({
    min: Number(row[0].slice(0, 2)) * 60 + Number(row[0].slice(3)),
    time: row[0],
    full: isEn ? row[3] : row[1],
    short: isEn ? row[4] : row[2]
  }));

  let formatSeoul;
  try {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Seoul',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    formatSeoul = (d) => {
      const parts = fmt.format(d).split(':');
      return [parts[0] === '24' ? '00' : parts[0], parts[1], parts[2]];
    };
  } catch (_) {
    const pad = (n) => String(n).padStart(2, '0');
    formatSeoul = (d) => {
      const kst = new Date(d.getTime() + 9 * 3600000);
      return [pad(kst.getUTCHours()), pad(kst.getUTCMinutes()), pad(kst.getUTCSeconds())];
    };
  }

  const screen = document.querySelector('.hall-screen');
  if (screen) {
    const clockEl = screen.querySelector('.hall-clock');
    const hmEl = screen.querySelector('.hall-hm');
    const secEl = screen.querySelector('.hall-sec');
    const jobsEl = screen.querySelector('.hall-jobs');
    let shownHm = '';
    let shownSec = '';
    let timerId = 0;

    const renderJobs = (nowMin) => {
      let idx = SCHEDULE.findIndex((item) => item.min > nowMin);
      if (idx < 0) idx = 0;
      const nextTwo = [SCHEDULE[idx], SCHEDULE[(idx + 1) % SCHEDULE.length]];
      jobsEl.replaceChildren(
        ...nextTwo.map((item) => {
          const row = document.createElement('span');
          row.className = 'hall-job';
          const t = document.createElement('time');
          t.dateTime = item.time;
          t.textContent = item.time;
          const full = document.createElement('span');
          full.className = 'hall-job-full';
          full.textContent = item.full;
          const short = document.createElement('span');
          short.className = 'hall-job-short';
          short.textContent = item.short;
          row.append(t, full, short);
          return row;
        })
      );
      const agendaEl = document.getElementById('hall-agenda');
      if (agendaEl) {
        const first = nextTwo[0].time + ' ' + nextTwo[0].full;
        const second = nextTwo[1].time + ' ' + nextTwo[1].full;
        agendaEl.textContent = isEn
          ? 'Seoul ' + shownHm + '. Next automation tasks: ' + first + ', ' + second + '.'
          : '서울 ' + shownHm + '. 다음 자동화 일정은 ' + first + ', ' + second + '입니다.';
      }
    };

    const tick = () => {
      const [h, m, s] = formatSeoul(new Date());
      const hm = h + ':' + m;
      if (isReducedMotion()) {
        if (shownSec !== '') {
          secEl.textContent = '';
          shownSec = '';
        }
      } else {
        const secText = ':' + s;
        if (secText !== shownSec) {
          secEl.textContent = secText;
          shownSec = secText;
        }
      }
      if (hm !== shownHm) {
        shownHm = hm;
        hmEl.textContent = hm;
        if (clockEl) clockEl.dateTime = hm;
        renderJobs(Number(h) * 60 + Number(m));
      }
      screen.classList.add('is-live');
    };

    const scheduleLoop = () => {
      clearTimeout(timerId);
      if (document.hidden) return;
      tick();
      const now = Date.now();
      const delay = isReducedMotion()
        ? 60000 - (now % 60000) + 20
        : 1000 - (now % 1000) + 10;
      timerId = window.setTimeout(scheduleLoop, delay);
    };

    scheduleLoop();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearTimeout(timerId);
      else scheduleLoop();
    });
    if (motionQuery) {
      const onMotion = () => scheduleLoop();
      if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotion);
      else if (motionQuery.addListener) motionQuery.addListener(onMotion);
    }
  }

  const video = document.querySelector('.service--studio video.service-img');
  const toggleBtn = document.querySelector('.studio-toggle');
  if (video && toggleBtn) {
    const LABELS = isEn
      ? {
          play: 'Play OPALIN “See-Through” music video',
          pause: 'Pause OPALIN “See-Through” music video'
        }
      : {
          play: '오팔린 〈시스루〉 뮤직비디오 재생',
          pause: '오팔린 〈시스루〉 뮤직비디오 일시정지'
        };

    const enforceMute = () => {
      video.defaultMuted = true;
      if (!video.muted) video.muted = true;
      if (video.volume !== 0) video.volume = 0;
    };
    enforceMute();
    video.addEventListener('volumechange', enforceMute);

    let manualPaused = false;
    let autoPaused = isReducedMotion() || isSaveData();
    let inView = !('IntersectionObserver' in window);

    const syncBtn = () => {
      const playing = !video.paused && !video.ended;
      toggleBtn.dataset.playing = playing ? 'true' : 'false';
      toggleBtn.setAttribute('aria-label', playing ? LABELS.pause : LABELS.play);
    };

    const updatePlayback = () => {
      enforceMute();
      if (!manualPaused && !autoPaused && inView && !document.hidden) {
        const p = video.play();
        if (p && typeof p.then === 'function') {
          p.then(syncBtn).catch(syncBtn);
        } else {
          syncBtn();
        }
      } else {
        if (!video.paused) video.pause();
        syncBtn();
      }
    };

    video.addEventListener('play', syncBtn);
    video.addEventListener('playing', syncBtn);
    video.addEventListener('pause', syncBtn);
    video.addEventListener('ended', syncBtn);

    toggleBtn.hidden = false;
    syncBtn();

    toggleBtn.addEventListener('click', () => {
      enforceMute();
      if (video.paused || video.ended) {
        manualPaused = false;
        autoPaused = false;
        const p = video.play();
        if (p && typeof p.then === 'function') {
          p.then(syncBtn).catch(() => {
            manualPaused = true;
            syncBtn();
          });
        } else {
          syncBtn();
        }
      } else {
        manualPaused = true;
        video.pause();
        syncBtn();
      }
    });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(
        (entries) => {
          inView = entries[entries.length - 1].isIntersecting;
          updatePlayback();
        },
        { threshold: 0.15 }
      ).observe(video);
    } else {
      updatePlayback();
    }

    document.addEventListener('visibilitychange', updatePlayback);

    if (motionQuery) {
      const onMotionChange = () => {
        if (isReducedMotion()) autoPaused = true;
        else if (!isSaveData()) autoPaused = false;
        updatePlayback();
      };
      if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotionChange);
      else if (motionQuery.addListener) motionQuery.addListener(onMotionChange);
    }
  }
})();
