// 묶음 합치기 — 문항의 정본은 data/parts/*.json(작성자 한 명의 묶음)이고, 시험지는 그 문항을 청사진 차례로 모은 것이다.
// 시험지 파일은 저장소에 두지 않는다. 빌드와 시험이 그때그때 묶음에서 지으므로 옛 시험지가 남지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLUEPRINT, EXAMS } from '../blueprint.mjs';
import { formHashOf } from './지문.mjs';
import { readJson } from './잠금.mjs';

export const PARTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'parts');

export function readParts(dir = PARTS_DIR) {
  return fs.readdirSync(dir).filter(name => name.endsWith('.json')).sort().map(name => ({ name, data: readJson(path.join(dir, name)) }));
}

/** 묶음의 문항을 그 시험의 시험지 차례(영역, 번호)로 모은다. */
export function examItems(exam, parts) {
  const byId = new Map();
  for (const { name, data } of parts) {
    for (const item of data.items || []) {
      if (item?.exam !== exam) continue;
      if (byId.has(item.id)) throw new Error(`${exam}: 문항 ${item.id}이 두 묶음에 있다(${byId.get(item.id).part} · ${name}). 옛 사본은 data/parts 밖으로 옮긴다`);
      byId.set(item.id, { item, part: name });
    }
  }
  const order = EXAMS[exam].sections.map(section => section.id);
  const rows = BLUEPRINT[exam].slice().sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section) || a.number - b.number);
  // 쓰기 문항은 문항 은행 꼴을 따라 section이 없다. 시험지에서는 모든 문항이 section을 갖게 청사진 값으로 채운다.
  const items = rows.filter(row => byId.has(row.id)).map(row => {
    const { item } = byId.get(row.id);
    return item.section ? item : { ...item, section: row.section };
  });
  return { items, missing: rows.filter(row => !byId.has(row.id)).map(row => row.id) };
}

/** 시험지 한 벌. 검수 기록은 만드는 쪽이 보는 것이라 시험지에 싣지 않는다. */
export function buildForm(exam, parts) {
  const spec = EXAMS[exam], { items, missing } = examItems(exam, parts);
  if (missing.length) throw new Error(`${exam}: 빠진 문항 ${missing.length}개(${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ' …' : ''})`);
  const form = {
    schema: 'topik-mock-1', exam, form: 'pbt', round: spec.round, title: spec.title,
    author: 'SYNK', note: '공식 TOPIK 기출이 아니라 새로 만든 연습 문항이다. 장면 · 인물 · 수치는 모두 지어낸 것이다.',
    sections: spec.sections.map(({ id, period, minutes, items: count, points }) => ({ id, period, minutes, items: count, points })),
    items: items.map(({ review, reviewStatus, ...item }) => item),
  };
  return { ...form, formHash: formHashOf(form) };
}
