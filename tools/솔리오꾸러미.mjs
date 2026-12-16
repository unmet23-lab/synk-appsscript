import { randomBytes } from 'node:crypto';
import { readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openPack, sealPack } from '../docs/마케팅/온라인마케팅지도/engagement/company/solio-work-pack.mjs';

// 서버 이미지는 회사 폴더의 .mjs를 모두 싣고 .json은 하나씩 적은 것만 싣는다. 그래서 암호문을 모듈로 쓴다.
const defaultFile = fileURLToPath(new URL('../docs/마케팅/온라인마케팅지도/engagement/company/solio-work-pack-data.mjs', import.meta.url));
const head = '// 솔리오가 쓰는 글의 질문문을 잠근 암호문이다. tools/솔리오꾸러미.mjs가 만든다. 원문과 여는 열쇠는 저장소에 두지 않는다.\nexport default ';
const read = path => readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
const json = path => JSON.parse(read(path));

// 이름이 달라도 같은 파일(다른 경로 표기, 하드 링크)이면 같은 것으로 본다. 없는 파일은 어떤 파일과도 같지 않다.
function same(a, b) {
  try {
    const x = statSync(a, { bigint: true }), y = statSync(b, { bigint: true });
    if (x.ino && x.ino === y.ino && x.dev === y.dev) return true;
    const p = realpathSync(a), q = realpathSync(b);
    return process.platform === 'win32' ? p.toLowerCase() === q.toLowerCase() : p === q;
  } catch { return false; }
}

function source(folder, files) {
  const root = realpathSync(folder);
  function inside(file) {
    if (typeof file !== 'string' || isAbsolute(file)) throw new Error();
    const path = realpathSync(resolve(root, file)), part = relative(root, path);
    if (!part || part === '..' || part.startsWith('..' + sep) || isAbsolute(part)) throw new Error();
    return path;
  }
  const list = inside('일.json');
  files.push(list);
  const pack = json(list);
  for (const job of Object.values(pack.jobs)) {
    if (!Object.hasOwn(job, 'systemFile')) continue;
    if (Object.hasOwn(job, 'system')) throw new Error();
    const file = inside(job.systemFile);
    files.push(file);
    job.system = read(file);
    delete job.systemFile;
  }
  return pack;
}

async function main([command, ...args]) {
  if (command === '열쇠' && args.length === 1) {
    writeFileSync(args[0], randomBytes(32).toString('base64') + '\n', { flag: 'wx', mode: 0o600 });
    return;
  }
  if (command === '싸기' && [2, 3].includes(args.length)) {
    const [folder, keyFile, out = defaultFile] = args, files = [keyFile];
    const sealed = sealPack(source(folder, files), read(keyFile).trim());
    // 나갈 파일이 열쇠나 원문이면 그 파일을 암호문으로 덮게 되므로 쓰지 않는다.
    if (files.some(file => same(out, file))) throw Object.assign(new Error(), { code: 'SAME' });
    writeFileSync(out, head + JSON.stringify(sealed) + ';\n');
    return;
  }
  if (command === '보기' && [1, 2].includes(args.length)) {
    const [keyFile, file = defaultFile] = args;
    const { default: sealed } = await import(pathToFileURL(resolve(file)).href);
    const pack = openPack(sealed, read(keyFile).trim());
    if (!pack) throw new Error();
    console.log('꾸러미가 열렸습니다.');
    for (const [name, job] of Object.entries(pack.jobs)) {
      console.log(name, job.quota, job.models.join(', '), job.system.length + job.user.length + '자');
    }
    return;
  }
  console.error('열쇠 <파일> 또는 싸기 <원문 폴더> <열쇠 파일> [나갈 파일] 또는 보기 <열쇠 파일> [파일]');
  process.exitCode = 1;
}

// JSON을 읽다 난 오류에도 원문 일부가 들어갈 수 있다.
try { await main(process.argv.slice(2)); }
catch (error) {
  console.error(error.code === 'EEXIST' ? '이미 있는 파일입니다.' : error.code === 'SAME' ? '나갈 파일이 열쇠나 원문과 같은 파일입니다.'
    : '파일과 꾸러미 형식, 열쇠를 확인해 주세요.');
  process.exitCode = 1;
}
