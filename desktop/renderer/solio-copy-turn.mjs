/* 복사해 두신 손님 글을 언제 보고 언제 카드로 여는지(2026-12-24). DOM이 없다.
   켜 두셨을 때만, 솔리오가 뒤에 있다가 앞으로 나온 그때 본체에 한 번 부탁한다(src/solio-copy-catch.cjs). 앱을 막 켰으면 가게 자료를 처음 읽은 때 한 번이다. 지켜보지 않는다.
   켜 두셨는지는 본체도 회원 파일에 적어 두고, 켜 두신 회원이 아니면 읽지 않는다(src/solio-ops-host.cjs).
   그때 다른 일을 하고 계셔서 볼 수 없었으면 잠깐(LATE_MS) 미뤄 두었다가 본다. 그 전에 솔리오를 뒤로 보내시면 그만둔다.
   본체는 받은 문의로 보이는 글만, 읽은 답과 써 둔 답장을 붙여 돌려준다. 카드가 다른 문의를 마치는 중이면 메모리에만 쥐고 있다가 이어서 연다. 글은 어디에도 적지 않는다.
   본 글의 지문은 카드로 연 때 적는다. 쥐고만 있다가 앱이 꺼졌으면 다음에 켤 때 다시 본다.
   화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { copyPrint } from './solio-copy-ask.mjs';

export const COPY_SAY = Object.freeze({
  wait: '켜고 있습니다.',
  on: '켰습니다. 이제 손님 글을 복사하고 솔리오를 앞으로 꺼내시면 답장을 바로 써 둡니다.',
  off: '껐습니다. 받은 글은 붙여 넣으시면 됩니다.',
  clear: '비웠습니다. 알아서 넣기는 설정에서 끌 수 있습니다.',
  other: '계정을 바꾸신 뒤 처음 보는 글이라 넣지 않았습니다. 사장님이 복사하신 문의면 붙여 넣어 주세요.',
});
/* 켜고 끄는 자리가 설정과 받은 문의 카드 둘이다. 한쪽에 적어 둔 말이 다른 쪽에서 바꾸신 뒤까지 남지 않게, 그릴 때 지금 상태의 말로 고친다 */
export const copySaid = (note, on) => (![COPY_SAY.wait, COPY_SAY.on, COPY_SAY.off].includes(note) ? note : on ? COPY_SAY.on : note === COPY_SAY.wait ? note : COPY_SAY.off);
export const LATE_MS = 60e3;
const OWN_MAX = 8, WAIT_MAX = 5;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

/* memo는 켜 두셨는지와 본 글의 지문(solio-copy-ask.mjs의 createCopyMemo)이다. send(부탁)는 본체의 답을 주고, can()은 지금 카드를 열어도 되는 자리인지,
   busy()는 마치지 않은 문의가 카드에 있는지다. open(글)은 그 글로 카드를 열고, held()는 쥐고 있는 글이 늘었으니 마치던 카드를 보이라는 말이다.
   other()는 앞 계정에서 복사한 글일 수 있어 넣지 않았다고 알리는 말이다 */
export function createCopyTurn({ memo, now = Date.now, account = () => null, send = async () => null, can = () => true, busy = () => false, open = () => {}, held = () => {}, other = () => {} } = {}) {
  let who = null, own = [], wait = [], front = false, late = 0, picks = 0, looking = false, again = false, born = false, disposed = false;
  /* 계정이 바뀌면 쥐고 있던 글을 버린다. 우리가 복사한 글의 지문은 계정과 상관없이 남긴다 */
  function sync() { const acct = account() || null; if (acct !== who) { who = acct; wait = []; late = 0; born = false; } return who; }
  const live = () => !disposed && !!sync() && memo.on;
  /* 앞의 글을 읽는 동안 또 앞으로 나오셨으면 그사이 다른 글을 복사해 오셨을 수 있다. 앞의 답이 온 뒤 이어서 한 번 더 본다 */
  async function look() {
    if (looking) { again = front; return false; }
    const got = await see();
    if (again) { again = false; void look(); }
    return got;
  }
  async function see() {
    // 쥐고 있는 글이 많으면 더 읽지 않는다. 읽고 버리면 그 문의를 놓친다
    if (!live() || wait.length >= WAIT_MAX) return false;
    if (!can()) { late = now(); return false; }
    const acct = who;
    late = 0; born = true; looking = true;
    let r = null;
    try { r = await send({ action: 'copied', seen: [...new Set([...own, ...wait.map(x => x.print), ...memo.seen])] }); } catch { r = null; }
    looking = false;
    if (r?.ok === true && r.off === true && live() && who === acct) { memo.drop(); wait = []; return false; }
    if (r?.ok === true && r.other === true && live() && who === acct) { other(); return false; }
    const got = r?.ok === true && isObj(r.copied) && typeof r.copied.text === 'string' && isObj(r.copied.note) ? r.copied : null;
    // 기다리는 사이 계정을 바꾸셨거나 끄셨으면 그 글은 쓰지 않는다
    if (!got || !live() || who !== acct) return false;
    wait = [...wait, got];
    if (!free() && can() && busy()) held();
    return true;
  }
  /* 쥐고 있던 글이 있고 지금 열어도 되면 하나를 연다 */
  function free() {
    if (!live() || !wait.length || busy() || !can()) return false;
    const [got, ...rest] = wait;
    wait = rest;
    memo.mark(got.print);
    open(got);
    return true;
  }
  /* 켜고 끄기. 끄기는 누르신 그 자리에서 듣고, 켜기는 본체가 적은 뒤에 바뀐다. 켜면 그 자리에서 한 번 본다.
     본체가 바쁘면 답이 몇 초 뒤에 온다. 부르는 쪽은 그 답을 기다리기 전에 화면부터 바꿔, 안 눌린 줄 알고 한 번 더 누르시지 않게 한다.
     바뀌었으면 true, 못 바꾸었으면 false다. 기다리는 사이 계정이 바뀌었거나 다시 누르셨으면 뒤의 것을 따르므로 null이다 */
  async function set(on) {
    const acct = sync(), mine = ++picks;
    if (disposed || !acct) return false;
    if (!on) { memo.set(false); wait = []; late = 0; }
    let r = null;
    try { r = await send({ action: 'copied', on: on === true }); } catch { r = null; }
    if (disposed || sync() !== acct || mine !== picks) return null;
    if (!on) return true;
    if (r?.ok !== true) return false;
    memo.set(true);
    void look();
    return true;
  }
  const unseen = () => !born || (late > 0 && now() - late < LATE_MS);
  return {
    look, free, set,
    get on() { return !!sync() && memo.on; },
    /* 한 번도 고르지 않으셨을 때만 권한다 */
    get chose() { return !!sync() && memo.chose; },
    get waiting() { sync(); return wait.length; },
    /* 창의 상태가 바뀌었다(본체의 synk:window-state-changed). 창을 키우거나 줄여도 오므로, 뒤에 있다가 앞으로 나온 것만 가른다 */
    window(state) { const was = front; front = state?.focused === true; if (!front) { late = 0; again = false; } else if (!was) void look(); },
    /* 미뤄 둔 일이 있고 지금 해도 되는지. 화면을 그릴 때마다 묻는다 */
    get due() { return live() && !looking && (unseen() || (wait.length > 0 && !busy())) && can(); },
    catchUp() { if (!this.due) return; if (!free()) void look(); },
    /* 이 창에서 복사한 글과 손으로 붙여 넣은 글은 받은 문의로 다시 열지 않는다. 앱을 껐다 켜도 그 글은 클립보드에 남으므로, 켜 두셨으면 본 글의 지문에도 적는다 */
    own(text) { const p = copyPrint(text); own = [p, ...own.filter(x => x !== p)].slice(0, OWN_MAX); if (live()) memo.mark(p); },
    dispose() { disposed = true; wait = []; },
  };
}
