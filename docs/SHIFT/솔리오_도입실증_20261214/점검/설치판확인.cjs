'use strict';
// 이 날의 Windows 설치판에 한정한다. 제품을 실행하거나 설치 폴더에 쓰지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const {spawnSync} = require('node:child_process');
const assert = require('node:assert/strict');
const repo = path.resolve(__dirname,'../../../..');
const asar = require(require.resolve('@electron/asar',{paths:[path.join(repo,'desktop')]}));
const expected = '928708f871b8d251ec646432a4d28e5f7a0cd1adad976ca3cb53a71f3b5bcd1d';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const source = process.argv[2] ? path.resolve(process.argv[2]) :
  path.join(process.env.LOCALAPPDATA,'Programs','SYNKPlatformPreview','resources','app.asar');
const root = fs.mkdtempSync(path.join(os.tmpdir(),'solio-0556-'));
try {
  const file = path.join(root,'app.asar');
  fs.copyFileSync(source,file);
  assert.equal(hash(fs.readFileSync(file)),expected,'0.5.56 시험 대상과 다른 설치 파일입니다.');
  assert.equal(JSON.parse(asar.extractFile(file,'package.json')).version,'0.5.56');
  let count = 0;
  for (const raw of asar.listPackage(file)) {
    const name = raw.replaceAll('\\','/').replace(/^\//,'');
    if (!/^(src|renderer)\/[\w./-]+$/.test(name) || name.includes('..')) continue;
    if (!/\.(js|cjs|mjs|css|json)$/.test(name) && !name.startsWith('src/vendor/pdfjs/')) continue;
    const entry = asar.statFile(file,path.normalize(name));
    if (entry.files || entry.link) continue;
    const bytes = entry.unpacked ? fs.readFileSync(path.join(source+'.unpacked',name)) :
      asar.extractFile(file,path.normalize(name));
    assert.equal(entry.integrity?.algorithm,'SHA256',name);
    assert.equal(hash(bytes),entry.integrity.hash,name);
    const dest = path.join(root,'desktop',name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,bytes,{flag:'wx'});
    count++;
  }
  assert.equal(hash(fs.readFileSync(source)),expected,'복사 도중 설치판이 바뀌었습니다.');
  console.error('0.5.56 / SHA-256 %s / %d개 파일 검증',expected,count);
  const data = path.join(root,'docs','SHIFT','실증');
  const tests = ['도입.test.cjs','사업점검화면.cjs'];
  fs.mkdirSync(path.join(data,'점검'),{recursive:true});
  for (const name of ['꽃집','소기업']) {
    fs.cpSync(path.join(__dirname,'..',name),path.join(data,name),{recursive:true});
  }
  const files = tests.map(name => {
    const target = path.join(data,'점검',name);
    fs.copyFileSync(path.join(__dirname,name),target);
    return target;
  });
  // 시험 도구만 절대 경로로 넘긴다. 제품이 작업본의 라이브러리를 대신 읽지 않게 한다.
  const result = spawnSync(process.execPath,['--no-global-search-paths','--test','--test-concurrency=1','--test-reporter=tap',...files],{
    cwd:root,stdio:'inherit',
    env:{...process.env,NODE_PATH:'',SOLIO_DEMO_PLAYWRIGHT:require.resolve('playwright')}
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  fs.rmSync(root,{recursive:true,force:true,maxRetries:3,retryDelay:100});
}
