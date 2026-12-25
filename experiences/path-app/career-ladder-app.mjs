// PATH 「일자리 사다리」의 조정자. 고른 값과 적은 글은 이 메모리에만 둔다(탭 저장 · 계정 · 서버에 남기지 않는다).
// 손님 값은 로그인한 계정이 이어받고, 다른 계정이나 확실한 로그아웃이면 비운다. 그 사이(계정 확인 실패)에는 가린다. 창 전역은 넘겨받은 것만 쓴다.
import { RECORD_KEYS, TRACK_IDS, RECORD_FIELDS, DEFAULT_RECORD_KEYS, normalizeLadder, isLadderEmpty, diagnoseCareerLadder, buildCareerOnePager } from './career-ladder.mjs';
import { renderLadder, renderLadderEntry, renderPaper, trackName } from './career-ladder-ui.mjs';

const KEYS = ['stage', 'topik', 'kiip', 'degree', 'degreePlace', 'trackId'];
const TEXT_KEYS = RECORD_FIELDS.filter((f) => f.max).map((f) => f.key);
const fresh = () => ({ input: normalizeLadder({}), text: {}, target: null, keys: [...DEFAULT_RECORD_KEYS], note: null, dirty: false });

/** @param d { known?(): 다른 앱에서 알려 주신 급수({ value, why }) 또는 null, touched?(): 급수를 손수 누르셨다. 그 뒤로는 비우셔도 다시 골라 두지 않는다, root, session, signedOut(), render, go, say, lang, today(), copy(text): Promise, print(), from?() } from(): 사다리를 연 탭('today' · 'explore' · 'prepare'). */
export function createLadderController(d) {
  let st = fresh(), owner = d.session.status().accountId || null;
  const now = () => d.session.status().accountId || null;
  const waiting = () => owner !== null && now() !== owner && st.dirty;
  // 「내 날짜」와 같은 주인 규칙. 비웠으면 true.
  function sync() {
    const id = now();
    if (id === owner) return false;
    if (owner === null) { owner = id; return false; }
    if (id === null && st.dirty && !d.signedOut()) return false;
    const had = st.dirty;
    owner = id; st = fresh();
    return had;
  }
  function pick(key, value, id) {
    if (sync() || waiting()) return;
    const raw = { ...st.input, [key]: value };
    if (key === 'degree' && (value === null || value === 'high')) raw.degreePlace = null;
    st.input = normalizeLadder(raw); st.note = null; st.dirty = true;
    if (key === 'topik') d.touched?.();
    redraw(id);
    const s = diagnoseCareerLadder(st.input).selected;
    if (isLadderEmpty(st.input)) { d.say(trackName(s.id, d.lang())); return; }
    d.say(L(`${trackName(s.id, 'ko')}: 남은 칸 ${s.gaps.length}개`, `${trackName(s.id, 'en')}: ${s.gaps.length} left`));
  }
  const L = (ko, en) => (d.lang() === 'en' ? en : ko);
  // 급수를 아직 안 고르셨으면 알려 주신 것을 화면에만 골라 둔다. 누르시면 그때 이 메모리에 든다.
  const view = () => {
    const known = st.input.topik === null ? d.known?.() ?? null : null, input = known ? { ...st.input, topik: known.value } : st.input;
    return { lang: d.lang(), from: d.from?.() ?? 'today', input, why: known?.why ?? '', keys: st.keys, note: st.note, record: { ...input, ...st.text, targetTrack: st.target, date: d.today() } };
  };
  const plain = () => { const v = view(); return buildCareerOnePager(v.record, v.keys, v.lang).plainText; };
  const onPage = () => !!d.root.querySelector('#cl-paper');
  const redraw = (id) => { if (!onPage()) return; d.render(false); d.root.querySelector('#' + id)?.focus(); };
  const actions = {
    ladderOpen() { st.note = null; d.go('ladder'); },
    ladderSet(el) {
      const key = el.dataset.key;
      if (!KEYS.includes(key)) return;
      // 같은 칸을 한 번 더 누르면 고르지 않은 상태로 돌린다(견주는 비자 길은 늘 하나가 켜져 있다).
      const same = key !== 'trackId' && String(st.input[key]) === el.dataset.value;
      pick(key, same ? null : el.dataset.value, el.id);
    },
    async ladderCopy() {
      const before = st;
      let note = 'copied';
      try { await d.copy(plain()); } catch { note = 'copyFail'; }
      // 기다리는 동안 계정이 바뀌었거나 다른 화면으로 갔으면 알리지 않는다.
      if (st !== before || !onPage()) return;
      st.note = note; redraw(note === 'copied' ? 'cl-copy' : 'cl-plain');
      d.say(note === 'copied' ? L('복사했어요.', 'Copied.') : L('복사하지 못했어요. 아래 글을 직접 골라 복사하세요.', 'Copy failed. Select the text below and copy it.'));
    },
    ladderPrint() { try { st.note = null; d.print(); } catch { st.note = 'printFail'; redraw('cl-print'); } }
  };
  return {
    actions,
    sync,
    page: () => renderLadder({ ...view(), waiting: waiting() }), cardHtml: () => renderLadderEntry({ lang: d.lang() }),
    /** 「로그인 전 임시 자료 초기화」: 값의 주인이 손님일 때만 비운다(계정 확인 중에 손님으로 보여도 계정 값은 남긴다). */
    clearGuest() { if (owner === null) { owner = now(); st = fresh(); } },
    input(el) {
      if (el?.dataset?.action !== 'ladderText') return false;
      if (TEXT_KEYS.includes(el.dataset.key)) {
        if (sync() || waiting()) return true;
        st.dirty = true;
        st.text = { ...st.text, [el.dataset.key]: String(el.value) };
        const paper = d.root.querySelector('#cl-paper'); if (paper) paper.innerHTML = renderPaper(view());
        const old = d.root.querySelector('#cl-plain'); if (old) old.value = plain();
      }
      return true;
    },
    change(el) {
      if (el?.dataset?.action === 'ladderText') return true;
      if (el?.dataset?.action === 'ladderStage') { pick('stage', el.value || null, 'cl-stage'); return true; }
      if (el?.dataset?.action === 'ladderTarget') {
        if (!sync() && !waiting()) { st.target = TRACK_IDS.includes(el.value) ? el.value : null; st.dirty = true; st.note = null; redraw('cl-target'); }
        return true;
      }
      if (el?.dataset?.action !== 'ladderKey') return false;
      const key = el.dataset.key;
      if (RECORD_KEYS.includes(key) && !sync() && !waiting()) { st.dirty = true; st.keys = el.checked ? [...new Set([...st.keys, key])] : st.keys.filter((k) => k !== key); st.note = null; redraw(el.id); }
      return true;
    }
  };
}
