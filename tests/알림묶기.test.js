'use strict';

// 올리기 전 검사의 「확인할 것」을 사람이 볼 줄 몇 개로 묶는다(tools/lib/알림묶기.js, 2026-12-25)
const test = require('node:test');
const assert = require('node:assert/strict');
const { 알림줄, 어디 } = require('../tools/lib/알림묶기.js');
const { gapFinding } = require('../tools/올리기전검사.js');
const 알림 = (code, message, where = 'lab-instagram') => ({ level: '확인할 것', code, where, message });

test('고칠 것과 기록은 건드리지 않고, 확인할 것이 없으면 빈 목록이다', () => {
  assert.deepEqual(알림줄([]), []);
  assert.deepEqual(알림줄([{ level: '고칠 것', code: 'still', where: 'a', message: '정지' }, { level: '기록', code: 'sound-rhythm', where: 'a', message: '박자' }]), []);
});

test('보고 들을 자리는 편마다 한 줄 — 무엇이 어디인지만, 같은 자리는 한 번만', () => {
  const 줄 = 알림줄([
    알림('text-right', '오른쪽 단추 자리 3군데 — 3.4초 「열매」'), 알림('text-right', '오른쪽 단추 자리 3군데 — 3.4초 「열매」', 'lab-tiktok'),
    알림('final-cut-구간굳음', '사람이 굳었다 — 6.92~9.92초 (움직임 0.1)'), 알림('final-cut-굳음', '사람이 굳었다 — 0.0~1.04초'),
    알림('screen-text-머묾', '「완성 0.8초」가 0.6초만 떠 있다'), 알림('music-layer-low', '음악이 전체보다 13dB 작다'),
    알림('final-cut-전환깜빡임', '장면이 바뀌며 깜빡인다 — 12.5초'),
  ]);
  assert.deepEqual(줄, [{ where: '보고 들을 자리', message: '글자가 오른쪽 단추 자리에 걸침(3.4초), 사람이 굳음(6.92~9.92초, 0.0~1.04초), 떴다 금방 사라지는 글(「완성 0.8초」), 음악이 너무 작음, 전환깜빡임(12.5초)' }]);
});

test('할 일은 규칙마다 한 줄이고 계정을 모은다. 못 잰 것도 대신 무엇을 볼지 적힌 끝까지 낸다', () => {
  const 못잼 = `화면 글 시간을 못 쟀다 — ${'다시 그린 그림과 영상이 다르다. '.repeat(6)}이 영상은 글마다 머무는 시간을 눈으로 본다`;
  const 줄 = 알림줄([
    알림('daily-plate', '매일 판에서 빠졌다', 'lab-tiktok'), 알림('daily-plate', '매일 판에서 빠졌다', 'lab-facebook'), 알림('daily-plate', '유튜브 판이 없다', 'lab-youtube'),
    알림('screen-text-unmeasured', 못잼, '화면 글 out/a.mp4'), 알림('screen-text-unmeasured', 못잼, '화면 글 out/b.mp4'), 알림('stage-unknown', '지난 편과 무대를 못 견줬다'),
  ]);
  assert.deepEqual(줄, [
    { where: 'lab-tiktok, lab-facebook, lab-youtube', message: 'lab-tiktok, lab-facebook: 매일 판에서 빠졌다, lab-youtube: 유튜브 판이 없다' },
    { where: '화면 글 out/a.mp4, 화면 글 out/b.mp4', message: 못잼 },
    { where: 'lab-instagram', message: '지난 편과 무대를 못 견줬다' },
  ]);
});

test('까닭을 적어 답한 알림과, 재기만 하고 알리지 않는 규칙은 내지 않는다 — 까닭을 적으라는 안내는 낸다', () => {
  assert.deepEqual(알림줄([알림('final-cut-되풀이', '같은 그림이 이어진다 — 3.0초 · 「최종본판단」: 일부러 되풀이했다'), 알림('screen-text-새낱말', '새 낱말 「열매」'), 알림('end-card', '끝 화면 2.9초')]), []);
  const 안내 = 알림줄([알림('image-check', '그림을 눈으로 본다(까닭은 준비.json 「그림판단」에 적는다)')]);
  assert.equal(안내.length, 1);
});

test('어디인지는 구간, 시각, 화면 글 차례로 뽑고 긴 글은 줄인다', () => {
  assert.deepEqual(어디('2.0초 컷이 6.92~9.92초 굳었다', '초'), ['6.92~9.92초']);
  assert.deepEqual(어디('한 군데도 못 찾았다', '초'), []);
  assert.deepEqual(어디('「그대로 붙여 쓸 요청문은 캡션에 있어요」가 짧다', '글'), ['「그대로 붙여 쓸 요청문은 캡션…」']);
});

// 아래 셋은 2026-12-25 깨 보기에서 실제로 사라지던 것이다. 글은 검사 도구가 내는 꼴 그대로다
test('같은 규칙이라도 글이 다르면 하나도 지우지 않는다. 할 일이 같으면 할 일만 한 번 쓴다', () => {
  const 링크 = (주소, 답) => 알림('link-blocked', `https://${주소} 응답 ${답} — 봇을 막는 곳일 수 있어 브라우저로 한 번 연다`, '링크');
  assert.deepEqual(알림줄([링크('a.example/x', 403), 링크('b.example/y', 429)]),
    [{ where: '링크', message: 'https://a.example/x 응답 403, https://b.example/y 응답 429 — 봇을 막는 곳일 수 있어 브라우저로 한 번 연다' }]);
  for (const [규칙, 알림들, 남을말] of [
    ['image-check', [['게시/그림검사.json', '01.png: 다시 굽기인데 판단 없음 — 손가락 여섯'], ['게시/그림검사.json', '03.png: 검사 뒤 그림이 바뀜 — 바뀐 그림을 다시 검사한다'], ['게시/그림검사.json', '07.png: 답 없음 — 검사가 안 됐다, 다시 검사한다']], ['01.png', '손가락 여섯', '03.png', '07.png']],
    ['rotation-version-booked', [['lab-th', '판본 TH: 건 뒤에 판본 영상을 다시 구웠다 — 공개 전이면 예약을 내리고 새 판으로 다시 건다'], ['lab-vn', '판본 VN: 뜻 검수가 무효가 됐다 — 공개 전이면 예약을 내리고 고친 글로 다시 건다']], ['lab-th: 판본 TH', '다시 구웠다', 'lab-vn: 판본 VN', '뜻 검수가 무효']],
    ['time-past', [['lab-instagram', '시각 2026-12-24T19:00+08:00이 이미 지났다 — 슬롯을 옮긴다'], ['lab-usa-tiktok', '시각 2026-12-25T21:00-05:00이 이미 지났다 — 슬롯을 옮긴다']], ['lab-instagram: 시각 2026-12-24T19:00+08:00', 'lab-usa-tiktok: 시각 2026-12-25T21:00-05:00']],
    ['final-cut-unmeasured', [['최종.mp4', '굳음을 못 쟀다(메모리 부족) — 눈으로 본다'], ['최종.mp4', '같은판을 못 쟀다(메모리 부족) — 눈으로 본다']], ['굳음', '같은판']],
  ]) {
    const 글 = 알림줄(알림들.map(([where, message]) => 알림(규칙, message, where))).map((x) => `${x.where} · ${x.message}`).join('\n');
    assert.deepEqual(남을말.filter((x) => !글.includes(x)), [], 규칙);
  }
  const 많음 = 알림줄(Array.from({ length: 15 }, (_, i) => 알림('image-check', `${i}.png: 답 없음`)))[0].message;
  assert.match(많음, /11\.png.*그 밖에 3개는 검사\.json/, '아주 많으면 어디서 보는지를 말한다');
});

test('한 알림이 짚은 자리는 모두 남고, 길이는 자리로 적지 않는다', () => {
  const 빈 = (...g) => { const gaps = g.map(([start, end]) => ({ start, end })), 길이 = g.map(([a, b]) => b - a); return { ...gapFinding({ pass: false, fix: false, gaps, total: 길이.reduce((a, b) => a + b, 0), longest: Math.max(...길이) }), where: '최종.mp4' }; };
  for (const [f, 줄] of [
    [빈([3.4, 5.6], [21.0, 21.3]), /^소리가 빈 자리\(3\.4~5\.6초, 21\.0~21\.3초\)$/],
    [빈([2.0, 4.5], [6.0, 6.3], [7.0, 7.3], [8.0, 8.3], [9.0, 9.3], [10.0, 10.3], [11.0, 11.3]), /\(2\.0~4\.5초, 6\.0~6\.3초, .*11\.0~11\.3초\)/],
    [알림('final-cut-되풀이', '같은 그림의 컷이 3번 나온다 — 19.58초 · 24.04초 · 27.46초(같은 장면 반복, 점검표 50)'), /\(19\.58초, 24\.04초, 27\.46초\)/],
    [알림('screen-text-자막튐', '아래 자막 높이가 2번 120px 넘게 튄다(9.0초 1307→1096px · 12.0초 1096→1360px)'), /\(9\.0초, 12\.0초\)/],
    [알림('text-whiteShort', '판 없이 그림 위에 얹은 짧은 밝은 글자 2군데 — 25.0초 「0:01」 바탕 얼룩 31 · 흰 글자 둘레 어두운 칸 25% · 27.0초 「3초 뒤」 바탕 얼룩 43 · 흰 글자 둘레 어두운 칸 22%'), /\(25\.0초, 27\.0초\)/],
    [알림('music-layer-dip', '음악이 얇아지는 자리 — 4.0~5.5초 · 12.0~13.5초'), /\(4\.0~5\.5초, 12\.0~13\.5초\)/],
    [알림('final-cut-컷앞말', '15.50초 컷에서 말이 컷보다 0.65초 먼저 시작한다'), /\(15\.50초\)/],
    [알림('final-cut-말보다짧은컷', '13.88초 컷은 1.62초인데 이 컷에서 시작한 말은 2.18초 이어진다'), /\(13\.88초\)/],
    [알림('final-cut-끝소리', '끝 2.5초가 몸통 소리 가운데(-32.3dB)보다 10dB 넘게 작은 방 소리뿐이다'), /^끝에 소리 한 방이 없음$/],
  ]) assert.match(알림줄([f])[0].message, 줄, f.message);
});

test('못 찾은 배우는 말은 「짧게 머문다」고 하지 않고, 못 찾았으니 눈으로 재라고 한다', () => {
  const 글 = 알림줄(['계산서', '키읔'].map((ko) => 알림('screen-text-배우는말', `배우는 말 「${ko}」을 화면 글에서 못 찾았다 — 1/10초 띠로 머무는 시간을 눈으로 잰다(2초 넘게)`))).map((x) => x.message).join('\n');
  assert.match(글, /「계산서」을 화면 글에서 못 찾았다, .*「키읔」을 화면 글에서 못 찾았다 — /);
  assert.doesNotMatch(글, /짧게 머무는/);
});

test('영상이 둘 이상인 편은 몇 초 앞에 어느 영상인지 붙이고, 하나뿐이거나 모두 같은 자리면 붙이지 않는다', () => {
  const 줄 = (알림들, 덧) => 알림줄(알림들.map(([code, where, message]) => 알림(code, message, where)), 덧)[0].message;
  const 넘김 = (초) => `${초}초 컷 경계에서 말이 끝나지 않고 다음 컷으로 넘어간다(점검표 10)`;
  assert.equal(줄([['final-cut-말넘김', '최종본 영상/최종.mp4', 넘김(28.42)], ['final-cut-말넘김', '최종본 영상/최종_게시글판.mp4', 넘김(28.58)]]), '말이 끝나기 전에 컷이 넘어감(최종 28.42초 / 최종_게시글판 28.58초)');
  assert.equal(줄([['final-cut-말넘김', '최종본 02-youtube-mn/video.mp4', 넘김(3.1)]], { 영상수: 4 }), '말이 끝나기 전에 컷이 넘어감(02-youtube-mn 3.1초)', '하나만 걸려도 영상이 여럿이면 어느 것인지 적는다');
  assert.equal(줄([['final-cut-말넘김', '최종본 a/video.mp4', 넘김(3.1)], ['final-cut-말넘김', '최종본 b/video.mp4', 넘김(3.1)]], { 영상수: 2 }), '말이 끝나기 전에 컷이 넘어감(3.1초)');
  assert.equal(줄([['final-cut-말넘김', '최종본 게시/01-ig-fb-mn/video.mp4', 넘김(3.1)], ['screen-text-머묾', '화면 글 01-ig-fb-mn/video.mp4', '「열매」이 3.0초에 떠 0.6초만 있다']], { 영상수: 1 }), '말이 끝나기 전에 컷이 넘어감(3.1초), 떴다 금방 사라지는 글(「열매」)', '같은 영상은 폴더를 어떻게 적어도 하나다');
  const 표지 = (계정, 글) => ['cover-safe-area', `표지(${계정})`, `표지 ${글} 1군데 — 「12」`];
  assert.equal(줄([표지('lab-instagram · lab-tiktok · lab-youtube', '위 머리 자리')]), '표지 글자가 안전선 밖(위 머리 자리)');
  assert.equal(줄([표지('lab-br-youtube', '위 머리 자리'), 표지('lab-us-youtube', '왼쪽 가장자리')]), '표지 글자가 안전선 밖(lab-br-youtube 위 머리 자리 / lab-us-youtube 왼쪽 가장자리)');
});
