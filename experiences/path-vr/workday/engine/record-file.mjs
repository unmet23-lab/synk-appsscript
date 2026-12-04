/** 체험 기록 한 장을 PDF 파일로 만든다. The workday page and the PATH app make the same file, on this device only. */
import { recordLines } from './record-lines.mjs';
import { planRecordSheet, paintRecordSheet, sheetText, SHEET, SHEET_FONT } from './record-sheet.mjs';
import { imagePdf } from './pdf.mjs';

/** One A4 sheet, or two when the learner wrote a lot. keptAt: the copy kept in the account, with its own notice. */
export async function recordFile(record, { keptAt = null } = {}) {
  const lines = recordLines(record, { keptAt }), text = sheetText(lines);
  // The canvas only uses a font that has finished loading; wait for every weight the sheet draws.
  await Promise.all([500, 600, 800].map((weight) => document.fonts?.load(`${weight} 30px ${SHEET_FONT}`, text))).catch(() => {});
  const canvas = document.createElement('canvas'); canvas.width = SHEET.width; canvas.height = SHEET.height;
  const context = canvas.getContext('2d'), plan = planRecordSheet(context, lines), pages = [];
  for (let index = 0; index < plan.pages.length; index++) {
    paintRecordSheet(context, plan, lines, index);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) throw new Error('canvas');
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: SHEET.width, height: SHEET.height });
  }
  const pdf = imagePdf({ pages, title: lines.heading, date: new Date() });
  return new File([pdf], `체험기록_${record.job.title.replace(/\s+/g, '')}_${record.issuedAt.replaceAll('-', '')}.pdf`, { type: 'application/pdf' });
}

/** Hands the file to the browser's own download. */
export function saveFile(file) {
  const url = URL.createObjectURL(file), link = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
