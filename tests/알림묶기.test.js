'use strict';

// 올리기 전 검사의 「확인할 것」을 사람이 볼 줄 몇 개로 묶는다(tools/lib/알림묶기.js, 2026-12-25)
const test = require('node:test');
const assert = require('node:assert/strict');
const { 알림줄, 어디 } = require('../tools/lib/알림묶기.js');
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
    { where: 'lab-tiktok, lab-facebook, lab-youtube', message: '매일 판에서 빠졌다 (같은 알림 2개 더)' },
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
  assert.equal(어디('2.0초 컷이 6.92~9.92초 굳었다', '초'), '6.92~9.92초');
  assert.equal(어디('한 군데도 못 찾았다', '초'), '');
  assert.equal(어디('「그대로 붙여 쓸 요청문은 캡션에 있어요」가 짧다', '글'), '「그대로 붙여 쓸 요청문은 캡션…」');
});
