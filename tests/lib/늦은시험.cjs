'use strict';
// 프로세스를 수십 개 띄우는 시험이 시한에 걸렸을 때, 코드가 멈춘 것인지 PC가 바쁜 것인지 가른다(12-24).
// 여러 세션이 함께 일해 디스크가 막힌 PC에서는 2초짜리 bash 대본도 2분을 넘긴다. 시한만 늘리면 시험 파일 하나가 관문의 30분을 다 쓴다.
// 그래서 시한은 두고, 걸린 그 자리에서 부하를 재어 바빴으면 판정을 GitHub에 넘긴다. GitHub(CI)와 한가한 PC에서는 예전처럼 실패다.
const { loadWatch, machineLoad } = require('../_부하판정.cjs');

const 모름 = () => ({ cpu: null, fsync: null });
const 재기 = () => loadWatch({ sample: 모름, ending: () => machineLoad({ spawn: true }) });

/** 시험 파일마다 하나 만든다. 돌려준 시작(t)은 시험의 판을 짓는 맨 앞에서 부르고, 그 시험만의 늦음(까닭)을 준다.
 *  시작(t): 같은 파일에서 이미 판정을 넘겼으면 여기서 건너뛴다. 시험마다 시한까지 기다리지 않게 하려는 것이다.
 *  늦음(까닭): 시한에 걸린 자리에서만 부른다. 바빴으면 건너뜀을 걸고 던진다. 한가했거나 GitHub면 그냥 돌아오니, 부른 쪽이 하던 대로 실패시킨다.
 *  시한과 상관없이 틀린 자리에서는 부르지 않는다. 그런 실패는 아무리 바빠도 실패로 남아야 한다.
 *  늦음은 제 시험만 건너뛴다. 끊긴 시험이 뒤에서 마저 돌다 불러도 다음 시험의 실패를 덮지 않는다.
 *  건너뜀을 걸고 던지므로 TAP에는 「not ok … # SKIP」으로 찍히고, node와 tools/관련시험.js는 건너뜀으로 센다. */
function 늦은시험({ ci = Boolean(process.env.CI), 부하재기 = 재기 } = {}) {
  let 넘김 = '';
  return (t) => {
    if (넘김) { t.skip(넘김); throw new Error(넘김); }
    const 부하 = 부하재기();
    return (까닭) => {
      if (ci || !부하.skipIfLoaded(t, 까닭)) return;
      넘김 = `앞 시험이 시한에 걸렸다(${까닭}) not judged in a loaded run: loaded, 잰 값은 앞 시험에 있다`;
      throw new Error(`${까닭} · 바쁜 PC라 판정하지 않는다`);
    };
  };
}

module.exports = { 늦은시험 };
