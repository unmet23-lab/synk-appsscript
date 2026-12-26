// PATH 「일자리 사다리 · 내 기록 한 장」 화면. 상태를 받아 HTML 글을 내는 순수 함수만 둔다.
// 결은 유학 화면(.sx)을 잇고 새 규칙은 .sx-l- 아래에만 둔다. 인라인 스타일을 쓰지 않는다.
import { STAGES, DEGREES, DEGREE_PLACES, CAREER_TRACKS, RECORD_FIELDS, LADDER_CHECKED, isLadderEmpty, diagnoseCareerLadder, buildCareerOnePager } from './career-ladder.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (p) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${p}</svg>`;
const GO = svg('<path d="M4 10h11.5M11 5.5 15.5 10 11 14.5"/>');
const BACK = svg('<path d="M12.5 4.5 7 10l5.5 5.5"/>');
const CHECK = svg('<path d="m4.5 10.5 3.6 3.6 7.4-8"/>');
const FREE = { name: 'text', nationality: 'text', certificates: 'text', region: 'text', practiceNote: 'area' };
const lang = (view) => ({ en: view.lang === 'en', L: (ko, en) => (view.lang === 'en' ? en : ko), P: (o) => (view.lang === 'en' ? o.en : o.ko) });

export function renderLadderEntry(view) {
  const { L } = lang(view);
  return `<section class="sx sx-l-entry" aria-label="${L('일자리까지 남은 칸', 'Path to working in Korea')}"><button type="button" class="sx-l-entry-btn" id="cl-entry" data-action="ladderOpen"><span><b>${L('일자리까지 남은 칸 · 내 기록 한 장', 'Path to working in Korea · My one-page record')}</b><small>${L('로그인 없이 남은 칸을 보고 회사에 보일 한 장을 만들어요.', 'See what is left and make a page for employers. No sign-in needed.')}</small></span><span class="sx-go" aria-hidden="true">${GO}</span></button></section>`;
}

const newTab = (T) => `<span class="sr-only"> (${T.L('새 탭에서 열림', 'opens in new tab')})</span>`;
function seg(T, key, label, list, value, hint = '', sub = '') {
  return `<fieldset class="sx-l-pick"><legend>${esc(label)}</legend>${sub ? `<p class="sx-l-sub">${esc(sub)}</p>` : ''}<div class="sx-l-seg">${list.map((o) => `<button type="button" id="cl-${key}-${o.id}" data-action="ladderSet" data-key="${key}" data-value="${esc(o.id)}" aria-pressed="${String(value) === String(o.id)}"${o.short ? ` aria-label="${esc(T.P(o))}"` : ''}>${esc(T.P(o.short || o))}</button>`).join('')}</div>${hint ? `<p class="sx-l-hint">${esc(hint)}</p>` : ''}</fieldset>`;
}
const stagePick = (T, value) => `<div class="sx-l-pick"><label class="sx-l-lab" for="cl-stage">${T.L('현재 상태', 'Current status')}</label><select class="sx-l-select" id="cl-stage" data-action="ladderStage"><option value="">${T.L('선택하세요', 'Select')}</option>${STAGES.map((o) => `<option value="${o.id}"${o.id === value ? ' selected' : ''}>${esc(T.P(o))}</option>`).join('')}</select></div>`;
const LIST = {
  topik: [0, 1, 2, 3, 4, 5, 6].map((n) => (n ? { id: n, ko: `${n}급`, en: `Level ${n}`, short: { ko: `${n}급`, en: String(n) } } : { id: 0, ko: '없음', en: 'None' })),
  kiip: [0, 1, 2, 3, 4, 5].map((n) => (n ? { id: n, ko: `${n}단계`, en: `Level ${n}`, short: { ko: `${n}단계`, en: String(n) } } : { id: 0, ko: '없음', en: 'None' }))
};
function result(T, dx) {
  const s = dx.selected, t = s.track, empty = isLadderEmpty(dx.input);
  const num = (x) => (T.en ? x.toLocaleString('en-US') : `${(x / 10000).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}만`);
  const metric = [
    t.shortage ? `<div><dt>${esc(T.P(t.shortage))}</dt><dd><b>${num(t.shortage.value)}</b>${T.L('명 이상', ' or more')}</dd><dd class="sx-src">${esc(T.P(t.shortage.source))}</dd></div>` : '',
    t.wage ? `<div><dt>${T.L('2026년 참고 임금 요건', '2026 reference wage')}</dt><dd>${T.L('연 ', '')}<b>${T.en ? `KRW ${(t.wage.manwon / 100).toFixed(2)}M` : `${t.wage.manwon.toLocaleString('ko-KR')}만`}</b>${T.L(' 원 이상', ' or more a year')}</dd><dd class="sx-src">${esc(T.P(t.wage.source))}</dd></div>` : ''
  ].join('');
  const li = (r) => `<li class="is-${r.status}">${r.status === 'met' || r.filled ? CHECK : ''}<span>${esc(T.P(r))}</span>${empty ? '' : r.status === 'bonus' && r.filled ? `<em>${T.L('채움', 'Filled')}</em>` : r.status === 'check' ? `<em>${T.L('확인할 칸', 'To check')}</em>` : r.status === 'need' ? `<em>${T.L('채울 칸', 'To fill')}</em>` : ''}</li>`;
  const n = s.next, next = n.page ? `<button type="button" class="sx-cta" id="cl-next" data-action="nav" data-page="${esc(n.page)}">${esc(T.P(n))} ${GO}</button>` : `<a class="sx-cta" id="cl-next" href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(T.P(n))}${newTab(T)} ${GO}</a>`;
  return `<section class="sx-l-result" aria-labelledby="cl-result-h"><h2 class="sx-l-tabs-h" id="cl-tabs-h">${T.L('다섯 가지 비자 길', 'Five visa paths')}</h2><div class="sx-l-tabs" role="group" aria-labelledby="cl-tabs-h">${dx.tracks.map((x) => `<button type="button" id="cl-trackId-${x.id}" data-action="ladderSet" data-key="trackId" data-value="${x.id}" aria-pressed="${x.id === s.id}"><b>${esc(T.P(x.track))}</b><span class="sx-l-visa"><span>${x.track.visa}</span> ${esc(T.P(x.track.visaName))}</span>${empty ? '' : `<small>${T.L(`${x.metCount} / ${x.totalCount}칸`, `${x.metCount} of ${x.totalCount}`)}</small>`}</button>`).join('')}</div>
<div class="sx-l-body"><h2 class="sx-l-h" id="cl-result-h">${esc(T.P(t))} <small>${t.visa} ${esc(T.P(t.visaName))}</small></h2>
${empty ? `<p class="sx-l-start">${T.L('위에서 현재 상태와 한국어 급수를 고르면 다섯 길의 남은 칸을 바로 계산해요.', 'Choose your status and Korean level above to see the remaining steps on all five paths.')}</p>` : `<p class="sx-big"><b>${s.gaps.length}</b><span>${T.L(`칸 남았어요. ${s.totalCount}칸 가운데 ${s.metCount}칸을 채웠어요.`, `left. ${s.metCount} of ${s.totalCount} filled.`)}</span></p>`}
<div class="sx-l-cols${s.met.length ? '' : ' is-one'}">${s.met.length ? `<div><h3>${T.L('채운 칸', 'Filled')}</h3><ul class="sx-l-list">${s.met.map(li).join('')}</ul></div>` : ''}
<div><h3>${empty ? T.L('이 길에서 확인할 조건', 'Conditions on this path') : s.met.length ? T.L('남은 칸', 'Left to do') : T.L('남은 칸 · 확인할 칸', 'Left to do or check')}</h3>${s.gaps.length ? `<ul class="sx-l-list">${s.gaps.map(li).join('')}</ul>` : `<p class="sx-note">${T.L('고른 값으로는 남은 칸이 없어요. 공식 조건을 확인하세요.', 'Nothing left from your choices. Check official conditions.')}</p>`}</div></div>
${empty ? '' : `<div class="sx-l-next"><h3>${T.L('다음 한 걸음', 'Next step')}</h3>${next}</div>`}
${s.bonus.length ? `<h3>${T.L('권장 사항 (칸 수에 넣지 않아요)', 'Suggested (not counted in your steps)')}</h3><ul class="sx-l-list">${s.bonus.map(li).join('')}</ul>` : ''}
<section class="sx-l-ref" aria-labelledby="cl-ref-h"><h3 id="cl-ref-h">${T.L('참고할 숫자와 조건', 'Figures and conditions for reference')}</h3>${metric ? `<dl class="sx-l-metric">${metric}</dl>` : ''}${t.facts.map((f) => `<p class="sx-note">${esc(T.P(f))}</p>`).join('')}
<p class="sx-note">${T.L('내 TOPIK으로 배정되는 KIIP', 'KIIP from your TOPIK')}: <b>${esc(T.P(dx.kiip))}</b>. ${T.L('TOPIK으로 배정받는 단계는 수업 배치 참고용이며 KIIP 이수 점수와 별개예요.', 'A placement from TOPIK is for class placement only and is separate from KIIP completion points.')}</p></section>
<p class="sx-l-links">${t.links.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(T.P(x))}${newTab(T)}</a>`).join('')}</p>
<p class="sx-fine">${esc(T.P(dx.notice))} ${T.L('확인일', 'Checked')} ${LADDER_CHECKED}</p></div></section>`;
}

/** 증서 한 장. 글을 치는 동안 이 부분만 다시 그린다. view.record에는 고른 조건까지 합쳐 온다. */
export function renderPaper(view) {
  const { L } = lang(view), p = buildCareerOnePager(view.record, view.keys, view.lang);
  return `<header><span class="sx-l-brand">PATH</span><span class="sx-l-code">${esc(p.code)}</span></header><h3>${esc(p.title)}</h3>
${p.rows.length ? `<dl>${p.rows.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd></div>`).join('')}</dl>` : `<p class="sx-l-none">${L('보여 줄 항목을 고르고 내용을 채워 주세요.', 'Choose what to show and fill it in.')}</p>`}
<footer><p>${esc(p.note)}</p></footer>`;
}
function record(T, view) {
  const shown = buildCareerOnePager(view.record, view.keys, view.lang).rows.map((r) => r.key);
  // 켜 두었지만 위에서 아직 고르지 않아 종이에 나오지 않는 항목.
  const missing = (f) => !FREE[f.key] && view.keys.includes(f.key) && !shown.includes(f.key);
  const fields = RECORD_FIELDS.map((f) => {
    const tog = `<label class="sx-l-tog"><input type="checkbox" id="cl-key-${f.key}" data-action="ladderKey" data-key="${f.key}"${view.keys.includes(f.key) ? ' checked' : ''}><span>${esc(T.P(f))}${missing(f) ? ` <small>${f.key === 'targetTrack' ? T.L('(분야를 고르면 표시돼요)', '(Choose a field to show it)') : T.L('(위에서 고르면 표시돼요)', '(Choose it above to show it)')}</small>` : ''}</span></label>`;
    // 희망 분야는 여기서만 고른다. 위에서 비자 길을 눌러 견주는 것과 이어지지 않는다.
    if (f.key === 'targetTrack') return `<div class="sx-l-field">${tog}<select class="sx-l-target" id="cl-target" data-action="ladderTarget" aria-label="${esc(T.P(f))}"><option value="">${T.L('선택 안 함', 'Not selected')}</option>${CAREER_TRACKS.map((t) => `<option value="${t.id}"${view.record.targetTrack === t.id ? ' selected' : ''}>${esc(T.P(t))} (${t.visa})</option>`).join('')}</select></div>`;
    if (!FREE[f.key]) return `<div class="sx-l-field">${tog}</div>`;
    const attr = `id="cl-in-${f.key}" data-action="ladderText" data-key="${f.key}" maxlength="${f.max}" autocomplete="off" aria-label="${esc(T.P(f))}"`;
    return `<div class="sx-l-field">${tog}${FREE[f.key] === 'area' ? `<textarea ${attr} rows="3">${esc(view.record[f.key] || '')}</textarea>` : `<input type="text" ${attr} value="${esc(view.record[f.key] || '')}">`}</div>`;
  }).join('');
  const msg = { copied: T.L('복사했어요.', 'Copied.'), copyFail: T.L('복사하지 못했어요. 아래 글을 직접 골라 복사하세요.', 'Copy failed. Select the text below and copy it.'), printFail: T.L('이 브라우저에서는 인쇄를 열지 못했어요.', 'This browser could not open printing.') }[view.note] || '';
  return `<section class="sx-l-record" aria-labelledby="cl-record-h"><div class="sx-l-form"><h2 class="sx-l-h" id="cl-record-h">${T.L('내 기록 한 장', 'My record')}</h2>
<p class="sx-note">${T.L('고른 항목만 종이에 나와요. 적는 대로 바로 바뀌어요.', 'Only the items you choose appear. The page updates as you type.')}</p>${fields}
<p class="sx-fine">${T.L('연락처와 신분증 번호는 적지 마세요. 글에 섞이면 가려요. 적은 내용은 저장하거나 보내지 않아요. 화면을 새로 고치면 사라져요.', 'Do not enter contact details or ID numbers. We mask them if they appear. Nothing is saved or sent, and it disappears on reload.')}</p></div>
<div class="sx-l-sheet"><article class="sx-l-paper" id="cl-paper" aria-label="${T.L('내 기록 한 장 미리보기', 'My record preview')}">${renderPaper(view)}</article>
<div class="sx-row2"><button type="button" class="sx-btn2" id="cl-copy" data-action="ladderCopy">${T.L('텍스트 복사', 'Copy text')}</button><button type="button" class="sx-btn2" id="cl-print" data-action="ladderPrint">${T.L('인쇄 · PDF 저장', 'Print or save PDF')}</button></div>
${msg ? `<p class="sx-note" id="cl-msg" role="status">${msg}</p>` : ''}${view.note === 'copyFail' ? `<textarea class="sx-l-fallback" id="cl-plain" readonly rows="6" aria-label="${T.L('복사할 글', 'Text to copy')}">${esc(buildCareerOnePager(view.record, view.keys, view.lang).plainText)}</textarea>` : ''}</div></section>`;
}

const FROM = { today: { ko: '오늘', en: 'Today' }, explore: { ko: '찾기', en: 'Explore' }, prepare: { ko: '준비', en: 'Prepare' } };
/** view: { lang, input, record, keys, note, waiting, from } */
export function renderLadder(view) {
  const T = lang(view), dx = diagnoseCareerLadder(view.input), v = dx.input, from = Object.hasOwn(FROM, view.from || '') ? view.from : 'today';
  if (view.waiting) return `<section class="sx sx-wide sx-ladder" aria-labelledby="cl-title"><h1 class="sx-title page-title" id="cl-title" tabindex="-1">${T.L('일자리까지 남은 칸', 'Your path to working in Korea')}</h1><p class="sx-note" role="status">${T.L('계정을 확인하는 중이에요.', 'Checking your account.')}</p></section>`;
  return `<section class="sx sx-wide sx-ladder" aria-labelledby="cl-title"><button type="button" class="sx-back" id="cl-back" data-action="nav" data-page="${from}">${BACK}${T.P(FROM[from])}</button>
<header class="sx-head"><h1 class="sx-title page-title" id="cl-title" tabindex="-1">${T.L('일자리까지 남은 칸', 'Your path to working in Korea')}</h1><p class="sx-lead">${T.L('현재 상태와 한국어 급수를 고르면 다섯 길의 남은 칸이 바로 바뀌어요.', 'Choose your status and Korean level to compare requirements and remaining steps across five visa paths.')}</p></header>
<div class="sx-l-picks">${stagePick(T, v.stage)}<div class="sx-l-deg">${seg(T, 'degree', T.L('최종 학력', 'Highest education'), DEGREES, v.degree)}${v.degree && v.degree !== 'high' ? seg(T, 'degreePlace', T.L('학위를 받은 곳', 'Where you earned it'), DEGREE_PLACES, v.degreePlace) : ''}</div>${seg(T, 'topik', T.L('유효한 한국어능력시험(TOPIK) 급수 (발표일 2년 이내)', 'TOPIK level (within 2 yrs)'), LIST.topik, v.topik, '', T.L('', 'Test of Proficiency in Korean'))}${view.why || ''}${seg(T, 'kiip', T.L('사회통합프로그램(KIIP) 이수 단계', 'KIIP completed level'), LIST.kiip, v.kiip, T.L('사전평가로 배정만 받았다면 배정보다 한 단계 낮춰 고르세요(예: 4단계 배정은 3단계 이수). TOPIK 성적으로 배정받은 단계는 E-7-4 점수에서 KIIP 이수로 세지 않아요.', 'If you were only placed by the pre-test, select one level lower (e.g., placed in 4 = completed 3). KIIP placement via TOPIK does not count as KIIP completion for E-7-4 points.'), T.L('', 'Korea Immigration & Integration Program'))}</div>
${result(T, dx)}${record(T, view)}</section>`;
}
export const trackName = (id, l) => { const t = CAREER_TRACKS.find((x) => x.id === id); return t ? (l === 'en' ? t.en : t.ko) : ''; };
