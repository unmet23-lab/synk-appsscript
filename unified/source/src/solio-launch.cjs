'use strict';
// PC 앱이 켜질 때의 세 가지(experiences/solo-backup-rust/SOLIO_ONE_CLIENT.md 2.3 · 2.5, 2026-11-26).
// 1. synk-solio: 주소. 엔진은 인자 없이 켜지거나 알림이 눌리면 `synk-solio:backup?topic=<낱말>`을 연다. 포장된 platform 판이 이 이름을 맡는다.
//    첫 실행과 second-instance에서 마지막 인자가 이 꼴과 글자 그대로 같을 때만 받는다(낱말은 엔진의 아홉 낱말).
// 2. 원격 디버깅 거절. 포장된 판이 --remote-debugging-port류로 켜지면 바로 끝난다. 그래야 PC 앱 실행 파일로
//    엔진 화면 자리를 몰고 가 호스트의 바꾸는 메서드에 닿지 못한다(퓨즈는 tools/package.cjs electronFuses).
// 3. 웹에서 넣은 견적 한 건(2026-12-23). synk.im 솔리오 쪽의 「PC 앱에서 이어 쓰기」가 `synk-solio:quote?q=<견적 코드>`를 연다. 코드는 견적 비서의
//    「웹 견적 이어하기」가 읽는 `SOLIO-QUOTE-1 {…}` 한 줄 그대로다. 받은 값은 첫 할 일의 빈 칸에 미리 적히기만 하고, 저장은 사람이 누른다.
// 시험: desktop/tests/solio-launch.test.cjs.
const SOLIO_SCHEME = 'synk-solio';
const SOLIO_TOPICS = Object.freeze(['status', 'folders', 'changes', 'devices', 'restore', 'space', 'signin', 'update', 'move']);
const SOLIO_URL = new RegExp(`^${SOLIO_SCHEME}:backup\\?topic=(${SOLIO_TOPICS.join('|')})$`);

/* 인자 목록의 마지막이 synk-solio:backup?topic=<낱말>이면 그 낱말, 아니면 null */
function solioTopic(argv) {
  if (!Array.isArray(argv) || !argv.length) return null;
  const last = argv[argv.length - 1];
  if (typeof last !== 'string' || last.length > 64) return null;
  const match = SOLIO_URL.exec(last);
  return match ? match[1] : null;
}

/* 인자 목록의 마지막이 synk-solio:quote?q=<견적 코드>면 그 견적, 아니면 null.
   칸의 이름과 차례, 글 길이, 값의 범위가 모두 맞을 때만 받는다. 업종만 고른 손님은 상품이 비고 값이 0으로 온다 */
const QUOTE_URL = new RegExp(`^${SOLIO_SCHEME}:quote\\?q=([A-Za-z0-9%._~!'()*-]+)$`);
const QUOTE_HEAD = 'SOLIO-QUOTE-1 ';
const QUOTE_KEYS = 'industry,product,price,quantity,option,extra';
const QUOTE_JOBS = Object.freeze(['cake', 'flower', 'nail', 'photo', 'cup']);
// 제어 문자와 방향 바꿈 문자, 보이지 않는 서식 문자는 받지 않는다(견적 비서와 같다)
const QUOTE_BAD = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/;
function solioQuote(argv) {
  const last = Array.isArray(argv) ? argv[argv.length - 1] : null;
  if (typeof last !== 'string' || last.length > 2048) return null;
  const match = QUOTE_URL.exec(last);
  if (!match) return null;
  try {
    const line = decodeURIComponent(match[1]), body = line.slice(QUOTE_HEAD.length);
    if (!line.startsWith(QUOTE_HEAD)) return null;
    const quote = JSON.parse(body);
    if (!quote || typeof quote !== 'object' || Object.keys(quote).join() !== QUOTE_KEYS || JSON.stringify(quote) !== body) return null;
    const { industry, product, price, quantity, option, extra } = quote;
    const text = v => typeof v === 'string' && v.length <= 60 && v === v.trim() && v.isWellFormed() && !QUOTE_BAD.test(v);
    const whole = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
    if (!QUOTE_JOBS.includes(industry) || !text(product) || !text(option)) return null;
    if (!whole(price, 0, 9999999) || !whole(quantity, 1, 999) || !whole(extra, 0, 9999999)) return null;
    if (product ? extra > 0 && !option : price || option || extra) return null;
    return { industry, product, price, quantity, option, extra };
  } catch { return null; }
}

/* Chromium이 받는 원격 디버깅 스위치. Windows의 Chromium은 -- · - · / 셋을 스위치 머리로 받는다 */
/* Node 검사기(--inspect류)는 넣지 않는다. 포장 판 확인 도구가 메인 검사기로 들어가므로 퓨즈와 함께 켜 둔다(SOLIO_ONE_CLIENT.md 2.3 · 8장) */
const DEBUG_SWITCHES = Object.freeze(['remote-debugging-port', 'remote-debugging-pipe', 'remote-debugging-address', 'remote-debugging-socket-name', 'remote-allow-origins']);
const DEBUG_ARG = new RegExp(`^(?:--?|/)(?:${DEBUG_SWITCHES.join('|')})(?:[=:].*)?$`, 'i');

/* 디버깅 스위치로 켜졌는가. hasSwitch는 app.commandLine.hasSwitch(Chromium이 읽은 명령 줄)다. -- 뒤의 인자는 스위치가 아니다 */
function debugSwitch(argv, hasSwitch = () => false) {
  try { if (DEBUG_SWITCHES.some(name => hasSwitch(name) === true)) return true; } catch { return true; }
  if (!Array.isArray(argv)) return false;
  for (const arg of argv.slice(1)) {
    if (arg === '--') break;
    if (typeof arg === 'string' && DEBUG_ARG.test(arg)) return true;
  }
  return false;
}

module.exports = { solioTopic, solioQuote, debugSwitch, SOLIO_SCHEME, SOLIO_TOPICS, DEBUG_SWITCHES };
