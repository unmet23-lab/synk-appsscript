// 일터 체험 현장 데이터를 모두 검사한다.
//   node tools/path일터현장/validate.mjs [폴더]
// 기본 폴더는 experiences/path-vr/workday/reality다. 파일 이름이 jobId와 같고, 그 직종이 jobs/에 있어야 한다.
// 하나라도 틀리면 종료 코드 1이다.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateReality } from './schema.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const REALITY_DIR = path.join(ROOT, 'experiences', 'path-vr', 'workday', 'reality');
const JOBS_DIR = path.join(ROOT, 'experiences', 'path-vr', 'workday', 'jobs');

export async function validateRealityFolder(folder = REALITY_DIR) {
  const files = (await readdir(folder)).filter((name) => name.endsWith('.json')).sort();
  const results = [];
  for (const name of files) {
    const errors = [];
    let data = null;
    try { data = JSON.parse(await readFile(path.join(folder, name), 'utf8')); }
    catch (error) { errors.push(`JSON으로 읽지 못했어요: ${error.message}`); }
    if (data) {
      errors.push(...validateReality(data).errors);
      const id = name.replace(/\.json$/, '');
      if (data.jobId !== id) errors.push(`jobId(${data.jobId})가 파일 이름(${id})과 달라요.`);
      try { if (!(await stat(path.join(JOBS_DIR, id, 'job.json'))).isFile()) throw new Error(); }
      catch { errors.push(`jobs/${id}/job.json이 없어요. 있는 직종의 현장 데이터만 둡니다.`); }
    }
    results.push({ file: name, ok: errors.length === 0, errors });
  }
  return { ok: results.length > 0 && results.every((row) => row.ok), results };
}

async function main() {
  const folder = process.argv[2] ? path.resolve(process.argv[2]) : REALITY_DIR;
  const { ok, results } = await validateRealityFolder(folder);
  if (!results.length) console.error(`${folder}에 검사할 JSON이 없어요.`);
  for (const row of results) {
    console.log(`${row.ok ? '통과' : '틀림'}  ${row.file}`);
    for (const error of row.errors) console.log(`   - ${error}`);
  }
  console.log(ok ? `현장 데이터 ${results.length}개 모두 통과했어요.` : '고칠 곳이 있어요.');
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
