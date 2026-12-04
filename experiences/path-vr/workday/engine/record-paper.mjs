/** 체험 기록 한 장을 종이로 그린다. One function draws the inside of every `.paper`: the workday page, the sample on
 * the first page, the PATH app and the employer's check page. It takes recordCells(); a page that shows only part of
 * the sheet passes the cells it wants (an empty notice or no serial simply is not drawn).
 * marked: the learner's own words stand apart under 「본인이 적음」 (account and employer pages). Without it the rows
 * read as one line each, exactly as the PDF does. */
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);
const own = ({ label, value }) => `<span class="own"><b>${esc(label)}</b><span>${esc(value)}</span></span>`;

export function paperHtml(cells, { marked = false, flag = '' } = {}) {
  const facts = marked
    ? `<dl class="paper-facts">${cells.facts.map((fact) => `<div${fact.own ? ' class="wide"' : ''}><dt>${esc(fact.label)}</dt><dd>${fact.own ? own({ label: '본인이 적음', value: fact.value }) : esc(fact.value)}</dd></div>`).join('')}</dl>`
    : `<p class="paper-meta">${cells.facts.map((fact) => esc(`${fact.label} ${fact.value}`)).join('   ·   ')}</p>`;
  const row = ({ text, own: words }) => `<li>${!words ? esc(text) : marked ? esc(text) + own(words) : esc(`${text}${words.join}${words.value}`)}</li>`;
  return [
    `<p class="paper-brand">SYNK PATH · 일터 체험${flag ? ` <span class="paper-flag">${esc(flag)}</span>` : ''}</p>`,
    `<h3>${esc(cells.heading)}</h3>`,
    `<p class="paper-edition">${esc(cells.edition)}</p>`,
    facts,
    ...cells.sections.map((section) => `<section><h4>${esc(section.title)}</h4><ul>${section.rows.map(row).join('')}</ul></section>`),
    cells.notice?.length ? `<div class="paper-notice">${cells.notice.map((line) => `<p>${esc(line)}</p>`).join('')}</div>` : '',
    cells.serial ? `<p class="paper-serial">${esc(cells.serial.label)} <code>${esc(cells.serial.value)}</code></p>` : '',
  ].join('');
}
