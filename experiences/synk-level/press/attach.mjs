// 어간과 어미, 명사와 조사가 붙는 꼴. 두 젤리가 붙는 순간 글자가 어떻게 바뀌는지 여기서 셈한다. DOM을 모르는 순수 셈이다.
//   사다 + -으며 → 사으며 → 사며        가볍다 + -으며 → 가볍으며 → 가벼우며        열다 + -는 대로 → 열는 대로 → 여는 대로
const FIRST = 0xac00, N = 4, L = 8, B = 17;                           // 받침 ㄴ, ㄹ, ㅂ의 차례
const tailOf = (ch) => { const n = ch.charCodeAt(0) - FIRST; return n < 0 || n > 11171 ? -1 : n % 28; };
const withTail = (ch, t) => String.fromCharCode(ch.charCodeAt(0) - tailOf(ch) + t);
/** 모음 앞에서 ㅂ이 「우」로 녹는 말의 끝 글자들 */
const MELTS = /(?:가볍|무겁|어렵|쉽|춥|덥|맵|눕|굽|고맙|반갑|아름답|새롭|외롭|가깝|귀엽|무섭|즐겁|차갑|뜨겁|두껍)$/;

/** 붙인 말(word)과, 꼴이 바뀌기 앞의 말(loose). 그대로 이어지면 loose는 null이다. lost는 통째로 빠지는 글자와 loose에서 그 글자가 있던 차례다(사으며의 「으」, 열는 대로의 「ㄹ」). 녹아서 바뀌는 말(가벼우며, 모인다)에는 없다 */
export function attach(base, end) {
  const tail = end.replace(/^-/, ''), verb = base.endsWith('다') && end.startsWith('-'), stem = verb ? base.slice(0, -1) : base, gap = !verb && /^때문/.test(tail) ? ' ' : '', loose = stem + gap + tail, last = stem.at(-1), head = stem.slice(0, -1), t = tailOf(last);
  const made = () => {
    if (!verb) return loose;
    if (tail[0] === '으' || tail[0] === '은' || tail[0] === '을') {     // 받침이 있어야 「으」가 산다
      if (t === B && MELTS.test(stem)) return `${head}${withTail(last, 0)}${tail[0] === '으' ? '우' : withTail('우', tailOf(tail[0]))}${tail.slice(1)}`;
      if (tail[0] === '으') return t === 0 || t === L ? stem + tail.slice(1) : loose;
      return t === 0 || t === L ? head + withTail(last, tailOf(tail[0])) + tail.slice(1) : loose;
    }
    if (tail.startsWith('는다')) return t === 0 || t === L ? `${head}${withTail(last, N)}다${tail.slice(2)}` : loose;
    if (/^[는느니세십]/.test(tail) && t === L) return head + withTail(last, 0) + tail; // ㄹ은 ㄴ과 ㅅ 앞에서 떨어진다
    return loose;
  }, word = made(), end_ = stem.length, lost = word === loose || !verb ? null : /^[으은을]/.test(tail) && (t === 0 || (t === L && tail[0] === '으')) ? { ch: '으', at: end_ } : t === L && !/^[은을]|^는다/.test(tail) ? { ch: 'ㄹ', at: end_ - 1 } : null;
  return { word, loose: word === loose ? null : loose, lost };
}
