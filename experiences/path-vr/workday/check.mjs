/** 고용주 확인 쪽(docs/계정기록_설계.md 4절). The code after # opens one record its owner chose to show. It travels in a
 * request header, so it stays out of page and server logs. A closed, expired, removed or mistyped address all read the same. */
import { keptDay } from './engine/record-words.mjs';
import { recordCells } from './engine/record-lines.mjs';
import { paperHtml } from './engine/record-paper.mjs';
import { SHARE_CODE, validateKeptRecord } from './engine/record-shape.mjs';
import { WORKDAY_API } from './engine/keep.mjs';

const $ = (id) => document.getElementById(id);
const show = (id) => { for (const name of ['checking', 'open', 'gone', 'later']) $(name).hidden = name !== id; };
const koreanDay = (iso) => { const [year, month, day] = keptDay(iso).split('-').map(Number); return `${year}년 ${month}월 ${day}일`; };
let turn = 0;

async function check() {
  const mine = ++turn;
  let code = ''; try { code = decodeURIComponent(location.hash.slice(1)).trim().toUpperCase(); } catch { /* not a code */ }
  if (!SHARE_CODE.test(code)) return show('gone');
  show('checking');
  try {
    const response = await fetch(`${WORKDAY_API}?action=workday_check`, { headers: { 'x-synk-workday-code': code }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout?.(15000) });
    const body = await response.json().catch(() => null);
    if (mine !== turn) return;
    if (response.status === 404) return show('gone');
    if (!response.ok || body?.ok !== true) throw new Error(String(response.status));
    const record = validateKeptRecord(body.record), cells = recordCells(record, { keptAt: body.keptAt });
    if (mine !== turn) return;
    for (const [id, iso] of [['kept-day', body.keptAt], ['until-day', body.until]]) { $(id).textContent = koreanDay(iso); $(id).dateTime = keptDay(iso); }
    $('paper').innerHTML = paperHtml(cells, { marked: true });
    show('open');
  } catch { if (mine === turn) show('later'); }
}

$('again').addEventListener('click', check);
addEventListener('hashchange', check);
void check();
