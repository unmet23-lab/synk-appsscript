'use strict';
/* 문지기(tools/문지기.js)와 그 워크플로(.github/workflows/gate.yml)의 시험. 임시 저장소와 가짜 GitHub 응답으로 돌고 네트워크를 쓰지 않는다. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const 문지기 = require('../tools/문지기.js');

const 뿌리 = path.resolve(__dirname, '..');
const 읽기 = (p) => fs.readFileSync(path.join(뿌리, p), 'utf8').replace(/\r\n/g, '\n');
// 진짜 열쇠와 꼴이 같은 값은 나눠 적고 돌 때 잇는다. 통째로 적으면 이 파일이 비밀키 검사에 걸린다
const 가짜열쇠 = ['AKIA', 'Q7ZK3NPW9XVL2TJR'].join('');

function git(cwd, ...인자) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', ...인자], { cwd, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, `git ${인자.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}
/** 원격(bare)과 작업본. 정책 파일은 저장 용량 검사와 공개 검사가 읽는다. */
function 저장소(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-test-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const 원격 = path.join(폴더, 'origin.git'), root = path.join(폴더, 'work');
  git(폴더, 'init', '-q', '--bare', '-b', 'master', 원격);
  git(폴더, 'init', '-q', '-b', 'master', root);
  for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.com'], ['core.autocrlf', 'false'], ['maintenance.auto', 'false'], ['gc.auto', '0'], ['commit.gpgsign', 'false']]) git(root, 'config', k, v);
  git(root, 'remote', 'add', 'origin', 원격);
  const 커밋 = (말, 파일들) => {
    for (const [p, 글] of Object.entries(파일들)) {
      const f = path.join(root, p);
      if (글 === null) { fs.rmSync(f); continue; }
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, 글);
    }
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 말);
    return git(root, 'rev-parse', 'HEAD');
  };
  const 바탕 = 커밋('처음', { ...Object.fromEntries(['tools/git-storage-policy.json', 'tools/공개검사_허용.json'].map((p) => [p, 읽기(p)])), 'a.js': 'const a = 1;\nconst b = 2;\nconst c = 3;\n' });
  git(root, 'push', '-q', 'origin', 'master');
  const 원격자리 = () => git(원격, 'for-each-ref', '--format=%(refname) %(objectname)', 'refs/ready').split('\n').filter(Boolean);
  return { root, 원격, 커밋, 바탕, 원격자리 };
}

test('비밀키 찾기: 진짜 꼴은 잡고, 견본 값과 화면에 실어도 되는 열쇠는 넘긴다', () => {
  const 표 = (몫) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ iss: 'supabase', ...몫 })).toString('base64url')}.${'k3Jq9ZxWv7Pn2LmT8sRb4Yc6'}`;
  assert.deepEqual(문지기.열쇠찾기(`key = "${가짜열쇠}"`).map((x) => x.이름), ['AWS 열쇠']);
  assert.deepEqual(문지기.열쇠찾기(표({ role: 'service_role' })).map((x) => x.이름), ['서버용 JWT']);
  assert.deepEqual(문지기.열쇠찾기(표({ role: 'anon' })), []);
  assert.deepEqual(문지기.열쇠찾기(['AKIA', 'IOSFODNN7EXAMPLE'].join('')), []);
  assert.deepEqual(문지기.열쇠찾기(['AIza', 'x'.repeat(35)].join('')), []);
  // 무작위로 만든 열쇠에도 abcdef나 12345 같은 짧은 글은 나온다. 그것만으로 견본이라 하지 않는다
  assert.deepEqual(문지기.열쇠찾기(['gh', 'p_', 'Zq12345RmabcdefKtWv7Pn2LmT8sRb4Yc6XoUj'].join('')).map((x) => x.이름), ['GitHub 표']);
  assert.deepEqual(문지기.열쇠찾기(['AI', 'zaagjEXAwVaGlUQLtMgGGMFCzVf-9jyjEYHJH'].join('')).map((x) => x.이름), ['Google API 열쇠']); // 붙임표 앞이 모두 글자여도 거기까지가 이름표는 아니다
  assert.deepEqual(문지기.열쇠찾기(['sk', '-ant-', 'test-Zq83RmKtWv7Pn2LmT8sRb4Yc6XoUj'].join('')), []);
  // 다른 글자가 앞뒤에 바로 붙은 열쇠: 텔레그램 주소의 bot, 글자로 적은 줄바꿈과 따옴표와 색, PowerShell 5의 >>가 줄바꿈 없이 끝난 파일에 이어 적은 UTF-16 글
  const 봇 = ['7483920156', ':AA', 'Hk3Jq9ZxWv7Pn2LmT8sRb4Yc6XoUjHf5G'].join(''), 이은 = (글) => String(Buffer.concat([Buffer.from(`KEY=${가짜열쇠}`), Buffer.from(글, 'utf16le')]));
  for (const [글, 이름] of [
    [`https://api.telegram.org/bot${봇}/sendMessage`, '텔레그램 봇 표'], [JSON.stringify(JSON.stringify(`값\t${봇}\n`)), '텔레그램 봇 표'],
    [JSON.stringify(`이 값이에요\n${가짜열쇠}\n`), 'AWS 열쇠'], [`token=\\u0027${가짜열쇠}\\u0027`, 'AWS 열쇠'], [`?key%3D${가짜열쇠}`, 'AWS 열쇠'],
    [`\x1b[32m${가짜열쇠}\x1b[0m`, 'AWS 열쇠'], [JSON.stringify(`\x1b[1;31m${가짜열쇠}`), 'AWS 열쇠'], [이은('PORT=3000'), 'AWS 열쇠'], [이은('메모'), 'AWS 열쇠'],
    [`https://api.telegram.org/bot${encodeURIComponent(봇)}/getMe`, '텔레그램 봇 표'], [`KEY=\x1b[01;31m\x1b[K${가짜열쇠}\x1b[m\x1b[K`, 'AWS 열쇠'], // 주소에서는 쌍점이 %3A가 되고, grep은 색 뒤에 줄 지움 표시를 붙인다
    [['C:\\', 'npm_', 'Zq83RmKtWv7Pn2LmT8sRb4Yc6XoUjZqHf5Gd'].join(''), 'npm 표'], // 여기의 \n은 줄바꿈이 아니다
  ]) assert.deepEqual(문지기.열쇠찾기(글).map((x) => x.이름), [이름], 글);
  for (const 글 of [`${가짜열쇠}Z`, `x${가짜열쇠}`, `n${가짜열쇠}Z\n`, `${봇}Z`]) assert.deepEqual(문지기.열쇠찾기(글), [], 글); // 더 긴 다른 값의 한 토막이다
});

test('안전: 여러 줄에 걸친 비공개 열쇠는 머리 줄이 다른 글에 이어 붙어 있어도 막고, 머리 글만 적은 코드는 넘긴다', async (t) => {
  const { root, 커밋, 바탕 } = 저장소(t);
  const 머리말 = ['-----BEGIN ', 'PRIVATE KEY-----'].join(''), 몸 = 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7Vz3Kq9Xw2LpR';
  const 둘 = 커밋('템플릿 글 안의 열쇠', { 'key.js': `const pem = \`${머리말}\n${몸}\n\`;\n`, 'check.js': `const head = '${머리말}';\nconst ok = text.startsWith(head);\n` });
  const r = await 문지기.안전검사({ root, 바탕, 머리: 둘 });
  assert.equal(r.막음.length, 1, r.막음.join('\n'));
  assert.match(r.막음[0], /^비공개 열쇠 파일: key\.js:2 /);
  // OpenSSH 비공개 열쇠의 첫 줄에는 빈 바이트가 이어져 늘 AAAAAAAA가 있다. 견본이라는 뜻이 아니다
  const 셋 = 커밋('ssh', { 'id': `${['-----BEGIN ', 'OPENSSH PRIVATE KEY-----'].join('')}\n${['b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAE', 'bm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW'].join('')}\n` });
  assert.match((await 문지기.안전검사({ root, 바탕: 둘, 머리: 셋 })).막음.join('\n'), /^비공개 열쇠 파일: id:2 [^\n]*$/);
});

test('안전: 비공개 열쇠는 첫 줄이 아니라 몸 전체로 가른다. 머리 줄은 두고 몸만 진짜로 바꾼 것도, 첫 줄이 같은 다른 열쇠도 막는다', async (t) => {
  const { root, 커밋 } = 저장소(t);
  const 줄 = (말) => ['-----', 말, ' OPENSSH PRIVATE KEY-----'].join('');
  // 암호를 걸지 않은 ssh 열쇠는 첫 줄이 모두 같다
  const ssh = (몸, 앞 = '') => [줄('BEGIN'), ['b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAE', 'bm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW'].join(''), 몸, 줄('END'), ''].map((x) => x && 앞 + x).join('\n');
  const 하나 = 'QyNTUxOQAAACDk3RmKtWv7Pn2LmT8sRb4Yc6XoUjZqHf5Gd9Nw3VaAAAAJgKe7Lp2Mx', 둘 = 'QyNTUxOQAAACBw8YvQn4Hs6JtFz2Kd7Xp3Rm5Gc9Lb1TfWe8UaMqAAAAJhNo4Zi6Vr';
  const 바탕 = 커밋('처음', { 'id': ssh(하나), 'sample': ssh('EXAMPLE'.repeat(9)) });
  const 본 = async (앞, 머리) => { const r = await 문지기.안전검사({ root, 바탕: 앞, 머리 }); return [r.막음, r.알림.filter((x) => x.includes('비공개 열쇠'))].map((글들) => 글들.map((x) => /비공개 열쇠 파일: (\S+)/.exec(x)?.[1]).sort()); };
  const 바꿈 = 커밋('몸만 바꾼다', { 'id': ssh(둘), 'sample': ssh(하나) });
  assert.deepEqual(await 본(바탕, 바꿈), [['id:2', 'sample:2'], []]);
  const 옮김 = 커밋('들여 쓰고 딴 곳에도 둔다', { 'id': ssh(둘, '  '), 'new/id': ssh(둘) });
  assert.deepEqual(await 본(바꿈, 옮김), [['new/id:2'], ['id:2']], '그 파일에 전부터 있던 열쇠는 알리기만 하고, 새로 둔 곳은 막는다');
  const 코드 = (몸, 앞) => { const [머리줄, 첫, 둘째, 끝] = ssh(몸).split('\n'); return `${앞}const k = '${머리줄}\\n${첫}\\n' +\n${앞}  '${둘째}\\n${끝}\\n';\n`; };
  const 주석 = 커밋('주석에 적는다', { 'a.sh': ssh(하나, '# '), 'b.js': ssh(하나, '// '), 'c.js': 코드(하나, '') });
  assert.deepEqual(await 본(옮김, 주석), [['a.sh:2', 'b.js:2', 'c.js:1'], []]);
  const 줄바꿈 = 커밋('들여쓰기만', { 'b.js': ssh(하나, '  // '), 'c.js': 코드(하나, '  ') });
  assert.deepEqual(await 본(주석, 줄바꿈), [[], ['b.js:2', 'c.js:1']]);
});

test('안전: 커밋 메시지에 적힌 비밀키도 막고, 공개 검사의 허용 목록이 없으면 봤다고 하지 않는다', async (t) => {
  const { root, 커밋, 바탕 } = 저장소(t);
  const 머리 = 커밋(`고침\n\n이 값으로 시험했다: ${가짜열쇠}`, { 'm.js': 'let m;\n' });
  const r = await 문지기.안전검사({ root, 바탕, 머리 });
  assert.equal(r.막음.length, 1, r.막음.join('\n'));
  assert.match(r.막음[0], /^AWS 열쇠: 커밋 메시지 AKIAQ7…/);
  assert.ok(!r.막음[0].includes(가짜열쇠));
  const 없앤 = 커밋('목록을 지운다', { 'tools/공개검사_허용.json': null });
  assert.match((await 문지기.안전검사({ root, 바탕: 없앤, 머리: 커밋('고침', { 'n.js': 'let n;\n' }) })).막음.join('\n'), /개인정보를 확인하지 못했다/);
});

test('안전: 뒤 커밋에서 지운 비밀키도, 시험 폴더에 새로 넣은 값도 막는다. 전부터 들어 있던 값은 알리기만 한다', async (t) => {
  const { root, 커밋, 바탕 } = 저장소(t);
  커밋('넣음', { 'config.js': `module.exports = '${가짜열쇠}';\n`, 'notes.md': '+++ b/other.js\n' });
  const 머리 = 커밋('지움', { 'config.js': "module.exports = process.env.KEY;\n" });
  const r = await 문지기.안전검사({ root, 바탕, 머리 });
  assert.equal(r.막음.length, 1, r.막음.join('\n'));
  assert.match(r.막음[0], /AWS 열쇠: config\.js:1 /);
  assert.ok(!r.막음[0].includes(가짜열쇠), '값을 기록에 그대로 찍지 않는다');

  const 시험만 = 커밋('시험', { 'tests/[k].test.js': `const k = '${가짜열쇠}';\n` });
  const v = await 문지기.안전검사({ root, 바탕: 머리, 머리: 시험만 });
  assert.equal(v.막음.length, 1, v.막음.join('\n'));
  assert.match(v.막음[0], /^AWS 열쇠: tests\/\[k\]\.test\.js:1 .*견본이면 값에 EXAMPLE을 넣는다$/);
  // 이미 공개된 값이 든 줄을 다시 고친 것은 막아도 되돌릴 수 없다
  const 다시 = await 문지기.안전검사({ root, 바탕: 시험만, 머리: 커밋('같은 줄을 고친다', { 'tests/[k].test.js': `const key = '${가짜열쇠}';\n` }) });
  assert.deepEqual([다시.막음, 다시.알림.filter((x) => x.startsWith('전부터 들어 있던 AWS 열쇠: tests/[k].test.js')).length], [[], 1]);
});

test('안전: 합치다 남은 충돌 표시를 막는다', async (t) => {
  const { root, 커밋, 바탕 } = 저장소(t);
  const 머리 = 커밋('반쯤 합침', { 'a.js': `const a = 1;\n${'<'.repeat(7)} HEAD\nconst b = 3;\n=======\nconst b = 4;\n${'>'.repeat(7)} other\n` });
  assert.ok((await 문지기.안전검사({ root, 바탕, 머리 })).막음.some((x) => /충돌 표시: a\.js:2/.test(x)));
});

/** 커밋 여럿을 git 한 번으로 짓는다. 적기(가지, [부모 번호], { 경로: 글 또는 Buffer, 지우면 null })가 번호를 주고, 짓기()가 저장소에 넣는다. 합침 커밋의 끝 모습은 첫 부모에 적은 것을 얹은 것이다. */
function 이력(원격) {
  const 조각 = [];
  let 수 = 0;
  const 적기 = (가지, 부모들, 파일들) => {
    조각.push(`commit refs/heads/${가지}\nmark :${++수}\ncommitter t <t@example.com> ${1700000000 + 수} +0000\ndata 1\nx\n${부모들.map((p, i) => `${i ? 'merge' : 'from'} :${p}\n`).join('')}`);
    for (const [p, 글] of Object.entries(파일들)) 조각.push(...(글 === null ? [`D ${p}\n`] : [`M 100644 inline ${p}\ndata ${Buffer.byteLength(글)}\n`, 글, '\n']));
    return 수;
  };
  const 짓기 = () => {
    const r = spawnSync('git', ['fast-import', '--quiet'], { cwd: 원격, input: Buffer.concat(조각.map((x) => Buffer.from(x))), encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
  };
  return { 적기, 짓기, 정책: Object.fromEntries(['tools/git-storage-policy.json', 'tools/공개검사_허용.json'].map((p) => [p, 읽기(p)])) };
}

test('안전: 합침 커밋이 만든 비밀키는 뒤 커밋이 지웠어도 막는다. 부모에 이미 있던 것은 그쪽 커밋에서 보고, UTF-16 파일은 옆 글자가 한글이어도 읽고, 박아 넣은 글꼴은 열쇠로 보지 않는다', async (t) => {
  const { 원격 } = 저장소(t), { 적기, 짓기, 정책 } = 이력(원격);
  const [지운, 내것, 남의것, 풀며, 새로, 바꾸며, 여럿, 메모, 이어, 거꾸로, 거꾸로줄] = ['Q7ZK3NPW9XVL2TJR', 'W2FJ8KQD5RMV7BXT', 'M4RB8HYD6CFS1GQE', 'T5WJ2PVX9KZN7LDA', 'H3GC6UQS8EYF4MBR', 'B9TX4JWK7ZDN2QHV', 'R6LM3YGP8CVA5KUE', 'N8DS5EHF2XJT9WCZ', 'C7PZ4WNX8DRK2HJV', 'G5QF9TBY3SLM6XWU', 'J4VD7RXK2MWB9SNE'].map((x) => ['AKIA', x].join(''));
  const u16 = (글) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(글, 'utf16le')]);
  const 머리줄 = ['-----BEGIN ', 'PRIVATE KEY-----\n'].join(''), 몸 = 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSj\nq3Tn8zXw5LhV2mRd7KpJ9sGf4BcY6uEaHxQvZtNo\n';
  const 앞 = 적기('base', [], { ...정책, '0.js': '0\n', 'a.js': 'a', 'gone.js': 지운, 'u16.txt': u16('a=1\n') });
  const 남 = 적기('base', [앞], { 'a.js': 'b', 'gone.js': '', 'theirs.js': 남의것, 'pem.txt': 몸 });
  // 글꼴의 앞머리 그대로다. +나 / 뒤에 EAA로 시작하는 긴 글이 이어진다
  const 글꼴 = (표) => `<style>@font-face{src:url(data:font/woff2;base64,d09GMk9UVE8AAE+${['EA', 'AsAAAAAciwAAE82AAIKPQAAAAAAAAAAAAAAAAAAAAAAAAAADYG2TxuLOByFGgZgAI00ATYCJAOJDgQGBYMiByAbZHEHmJs6YvXrTlC2VT2de'].join('')}+uIatIGIyo5qyb)}</style>\n<p>${표}</p>\n`;
  const 메타 = ['EA', 'AGm0Rz7Kq2BO5xWv9TnLd3YcJf8HsPu6Ei1XaVb4ZgNo0CtMkSr7QwDyGjUhFl2IeOp5Bx9Az3Kv8Tn6Wd1RsYc4Mf0HuJq7Eg2L'].join('');
  const 십육 = { 'memo.txt': u16(`젊은 메모\r\n「${메모}」이다\r\n`), 'append.txt': Buffer.concat([Buffer.from('#a=1\n#b=23\n'), Buffer.from(`새로\r\n젊은 ${이어}이다`, 'utf16le')]), 'be.txt': u16(`메모\r\n토큰은 ${거꾸로}이다`).swap16(), 'be-line.txt': u16(`메모\r\n토큰 ${거꾸로줄}\r\n`).swap16() };
  const 나 = 적기('mine', [앞], { 'a.js': 'c', 'font.html': 글꼴(''), 'font.json': ['\\u002B', '\\/', '%2B'].map((x) => 글꼴('').replaceAll('+', x)).join(''), 'font-key.html': 글꼴(메타), 'mine.js': 내것, 'pem.txt': 머리줄, 'u16.txt': 'a=1\n', ...십육 });
  // 새로 적은 것 가운데 합침이 처음 만든 것은 a.js, u16.txt, 새 것.js의 열쇠와, 부모마다 반씩 있던 pem.txt다. gone.js는 master가 지운 것을 되살린 것이고, theirs.js의 열쇠는 master에 있던 줄 그대로다
  const 합침 = 적기('mine', [나, 남], { '0.js': null, 'mine.js': null, 'a.js': `d\n${풀며}`, 'theirs.js': `${남의것}\nd\n`, 'pem.txt': 머리줄 + 몸, 'u16.txt': `a=1\n${바꾸며}\n`, '새 것.js': `++ b/other.js\n${새로}` });
  const 여럿합침 = 적기('mine', [합침, ...Array.from({ length: 63 }, () => 적기('side', [앞], {}))], { 'many.txt': 여럿, 'mine.js': 내것 }); // 부모 예순넷. mine.js의 열쇠는 지웠다 다시 넣은 것이라 처음 넣은 커밋을 알려야 한다
  적기('mine', [여럿합침], { 'a.js': 'd', ...Object.fromEntries(['font-key.html', 'many.txt', 'mine.js', 'pem.txt', 'u16.txt', '새 것.js', ...Object.keys(십육)].map((p) => [p, null])) });
  짓기();
  const 자리 = new Map([['mine', '끝'], ['mine~1', '여럿합침'], ['mine~2', '합침'], ['mine~3', '나']].map(([x, 이름]) => [git(원격, 'rev-parse', x).slice(0, 10), 이름]));
  const r = await 문지기.안전검사({ root: 원격, 바탕: git(원격, 'rev-parse', 'base'), 머리: git(원격, 'rev-parse', 'mine') });
  assert.deepEqual(r.막음.map((x) => { const m = /: (.+?:\d+) .*\(커밋 (\w+)\)/.exec(x); return m ? `${m[1]} ${자리.get(m[2])}` : x; }).sort(),
    ['a.js:2 합침', 'append.txt:4 나', 'be-line.txt:2 나', 'be.txt:2 나', 'font-key.html:2 나', 'gone.js:1 끝', 'many.txt:1 여럿합침', 'memo.txt:2 나', 'mine.js:1 나', 'pem.txt:2 합침', 'u16.txt:2 합침', '새 것.js:2 합침']);
  assert.deepEqual(r.알림, []);
});

test('안전: 파일 내용이 없는 사본(확인 대)에서도 겹침을 푼 합침 커밋을 보고, 볼 내용은 한 번에 받는다. 받지 못하면 통과시키지 않는다', async (t) => {
  const { 원격 } = 저장소(t), { 적기, 짓기, 정책 } = 이력(원격);
  fs.appendFileSync(path.join(원격, 'config'), '[uploadpack]\n\tallowFilter = true\n\tallowAnySHA1InWant = true\n');
  // 다시 합쳐 견주던 옛 방식은 그때 만든 임시 파일까지 원격에 달라고 하다가 멈췄다. git이 임시 파일을 없는 것으로 잘못 아는 일은 가끔 비껴가므로, 겹친 파일을 여럿 둔다
  const 겹침 = (글) => Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`d/${i}.txt`, `${i}\n${글} ${i}\n`]));
  적기('base', [], { ...정책, ...겹침('처음'), 'c.txt': '처음\n' });
  적기('base', [1], { ...겹침('남의 것'), 'c.txt': '남의 것\n' });
  적기('mine', [1], 겹침('내 것'));
  적기('mine', [3, 2], { ...겹침('둘 다'), 'c.txt': `남의 것\n${가짜열쇠}\n` }); // c.txt는 남만 고친 파일을 합치며 손으로 더 고친 것이다
  짓기();
  const 사본 = path.join(path.dirname(원격), 'partial'), 판 = { root: 사본, 바탕: git(원격, 'rev-parse', 'base'), 머리: git(원격, 'rev-parse', 'mine') };
  git(원격, 'clone', '-q', '--no-checkout', '--filter=blob:none', '-c', 'protocol.version=2', pathToFileURL(원격).href, 사본);
  git(사본, 'config', 'remote.origin.url', `${pathToFileURL(원격).href}-없음`);
  await assert.rejects(문지기.안전검사(판), /cat-file 실패|읽지 못해/);
  git(사본, 'config', 'remote.origin.url', pathToFileURL(원격).href);
  const 기록 = path.join(path.dirname(원격), 'packet.log'), 앞 = process.env.GIT_TRACE_PACKET;
  t.after(() => { if (앞 === undefined) delete process.env.GIT_TRACE_PACKET; else process.env.GIT_TRACE_PACKET = 앞; });
  process.env.GIT_TRACE_PACKET = 기록;
  const r = await 문지기.안전검사(판);
  assert.equal(r.막음.length, 1, r.막음.join('\n'));
  assert.match(r.막음[0], /^AWS 열쇠: c\.txt:2 /);
  const 다녀옴 = (fs.readFileSync(기록, 'utf8').match(/fetch> command=fetch/g) || []).length;
  assert.ok(다녀옴 > 0 && 다녀옴 <= 5, `원격에 ${다녀옴}번 다녀왔다(파일마다 받으면 100번이 넘는다)`);
});

test('문법: 깨진 파일은 전부터 깨져 있었어도 막는다. 자리표시가 든 틀로 적어 둔 것과 시험 재료만 보지 않는다', (t) => {
  const { root, 커밋 } = 저장소(t);
  const 바탕 = 커밋('옛 흠', { 'old.js': 'const = 1;\nlet b = 1;\n', 'page.html': '<script>let ok = 1;</script>\n' });
  const 머리 = 커밋('고침', {
    'old.js': '// 설명\nconst = 1;\nlet b = 2;\n', 'new.cjs': 'function (\n', 'data.json': '{ "a": 1, }\n', 'page.html': '<p>글</p>\n<script>let ok = ;</script>\n',
    'good.mjs': 'export const a = await Promise.resolve(1);\n', 'log.jsonl': '{"a":1}\n\n{"a":2}\n', 'tsconfig.json': '{ // 주석\n "a": 1 }\n', 'tests/fixtures/broken.js': 'const = ;\n',
    'tools/film-check/template.html': '<script>@@CORE@@</script>\n', 'tools/other/template.html': '<script>@@CORE@@</script>\n',
  });
  const r = 문지기.문법검사({ root, 머리, 바뀐: 문지기.바뀐파일(root, 바탕, 머리) });
  assert.deepEqual(r.막음.map((x) => x.replace(/^문법 오류: (\S+) — [\s\S]*/, '$1')).sort(), ['data.json', 'new.cjs', 'old.js', 'page.html', 'tools/other/template.html']);
  assert.ok(r.막음.some((x) => x.includes('page.html — 2번째 줄에서 시작하는 스크립트')));
  assert.match(r.알림.join('\n'), /「틀」에 경로를 적고/, '새로 만든 틀이 막히면 푸는 길을 알려 준다');
});

test('문법: 모듈 파일은 첫 import가 아니라 깨진 줄을 알린다', () => {
  assert.match(문지기.문법('mod.js', Buffer.from("import x from './x.js';\nconst a = 1;\nconst b = ;\n"))[0], /「const b = ;」$/);
});

test('문법: 한 줄로 묶인 파일도 깨진 자리의 글로 알린다', () => {
  const 한줄 = (끝) => Buffer.from(`${'a=1;'.repeat(80)}${끝}`), 제이 = (끝) => Buffer.from(`{"k":"${'x'.repeat(300)}",${끝}}`);
  assert.match(문지기.문법('a.js', 한줄('let z=;'))[0], /let z=;」$/);
  assert.match(문지기.문법('a.json', 제이('"z":1,'))[0], /"z":1,}」$/);
  assert.doesNotMatch(문지기.문법('a.json', Buffer.from('{"a": ]\n,"b": 1\n}\n'))[0], /「}」/, '맨 끝 줄은 깨진 줄이 아니다');
});

test('문법: html 안 스크립트는 브라우저가 읽는 대로 본다. 함수 밖 return은 node 스크립트에서만 괜찮다', () => {
  assert.match(문지기.html문법('<script>if (window.x) return;</script>')[0], /1번째 줄에서 시작하는 스크립트/);
  const 주석 = '<!-- 자료는 <script>(JSON) 한 곳이다 -->\n';
  assert.deepEqual([문지기.html문법(`${주석}<script>let a = 1;</script>`), 문지기.html문법(`${주석}<script>let a = ;</script>`).length], [[], 1]);
  assert.deepEqual(문지기.문법('a.cjs', Buffer.from('if (process.env.X) return;\n')), []);
  // 멀쩡한데 막히던 두 가지: 워크플로 대본과 타입 선언 파일
  assert.deepEqual(문지기.문법('.claude/workflows/a.js', Buffer.from("export const meta = { name: 'a' };\nconst r = await agent('일');\nreturn r;\n")), []);
  assert.deepEqual(문지기.문법('src/a.d.ts', Buffer.from('export const A: string;\n')), []);
  assert.equal(문지기.문법('a.js', Buffer.from("import x from './x.js';\nreturn x;\n")).length, 1);
  assert.equal(문지기.문법('src/page.js', Buffer.from('export const meta = {};\nif (!document.body) return;\n')).length, 1, '브라우저가 못 읽는 모듈은 대본과 모양이 같아도 막는다');
});

test('깨진 시험 가르기: 이번 변경이 새로 깨뜨린 것만 막는다', () => {
  const 실패 = (파일, 이름, 통째 = false) => ({ 파일, 이름, 통째, 글: '' });
  const 처음 = { 실패: [실패('a', '새로 깨짐'), 실패('b', '어쩌다 깨짐'), 실패('c', '전부터 깨짐'), 실패('d', '바탕에 없는 시험'), 실패('e', '바탕에서 파일째 죽음')] };
  const 판 = {
    머리: { 끝: true, 실패: [실패('a', '새로 깨짐'), 실패('c', '전부터 깨짐'), 실패('d', '바탕에 없는 시험'), 실패('e', '바탕에서 파일째 죽음')] },
    바탕: { 끝: true, 실패: [실패('c', '전부터 깨짐'), 실패('e', 'e', true)] },
  };
  const 부름 = [];
  const r = 문지기.새실패가리기(처음, (파일들, 어느) => { 부름.push([어느, ...파일들]); return 판[어느]; }, (p) => p !== 'd');
  // 바탕에서 파일째 죽던 시험이 이제 돌면서 깨지면, 전부터 깨져 있었는지 알 수 없으니 막는다
  assert.deepEqual(r.막음.map((x) => x.이름), ['새로 깨짐', '바탕에 없는 시험', '바탕에서 파일째 죽음']);
  assert.deepEqual(r.흔들림.map((x) => x.이름), ['어쩌다 깨짐']);
  assert.deepEqual(r.전부터.map((x) => x.이름), ['전부터 깨짐']);
  assert.deepEqual(부름, [['머리', 'a', 'b', 'c', 'd', 'e'], ['바탕', 'a', 'c', 'e']]);
});

test('깨진 시험 가르기: 다시 돌린 판이 끝까지 못 갔으면 안 보인 실패를 통과로 치지 않는다', () => {
  const x = { 파일: 'a', 이름: '깨짐', 통째: false, 글: '' };
  const r = 문지기.새실패가리기({ 실패: [x] }, (_, 어느) => (어느 === '머리' ? { 끝: false, 실패: [] } : { 끝: true, 실패: [] }), () => true);
  assert.deepEqual(r.막음, [x]);
});

test('깨진 시험 가르기: 이름이 같은 시험은 바탕에서 깨진 개수만큼만 봐준다', () => {
  const x = () => ({ 파일: 'a', 이름: '같은 이름', 통째: false, 글: '' });
  const r = 문지기.새실패가리기({ 실패: [x(), x()] }, (_, 어느) => ({ 끝: true, 실패: 어느 === '머리' ? [x(), x()] : [x()] }), () => true);
  assert.deepEqual([r.막음.length, r.전부터.length], [1, 1]);
});

test('깨진 시험 가르기: 이름이 같은 두 시험 가운데 하나를 고치고 다른 하나를 깨뜨리면 막는다. 줄이 밀린 것은 같은 시험으로 본다', (t) => {
  const { root, 커밋 } = 저장소(t);
  const 바탕 = 커밋('처음', { 'a.test.js': '1\n2\n3\n4\n5\n6\n7\n8\n' }), 머리 = 커밋('위에 둘을 더하고, 4를 고치고, 6과 7을 지운다', { 'a.test.js': '새\n새\n1\n2\n3\n넷\n5\n8\n' });
  assert.deepEqual([1, 3, 5, 6, 7, 8].map((줄) => 문지기.옛줄(root, 바탕, 머리, 'a.test.js', 줄)), [null, 1, 3, null, 5, 8]);
  assert.equal(문지기.옛줄(root, 바탕, 머리, 'a.js', 2), 2, '안 바뀐 파일');
  const x = (줄) => ({ 파일: 'a.test.js', 이름: '같은 이름', 통째: false, 줄, 글: '' });
  const 판 = (머리것, 바탕것) => { const r = 문지기.새실패가리기({ 실패: 머리것 }, (_, 어느) => ({ 끝: true, 실패: 어느 === '머리' ? 머리것 : 바탕것 }), () => true, (y) => 문지기.옛줄(root, 바탕, 머리, y.파일, y.줄)); return [r.막음.length, r.전부터.length]; };
  assert.deepEqual(판([x(3)], [x(1)]), [0, 1]);
  assert.deepEqual(판([x(7)], [x(1)]), [1, 0], '깨진 것은 다른 시험이다');
  assert.deepEqual(판([x(6)], [x(4)]), [1, 0], '이번에 고친 시험은 봐주지 않는다');
});

test('시험 돌리기: 실행기가 도중에 멈추면 앞에서 적힌 실패가 있어도 끝까지 본 것으로 치지 않는다', (t) => {
  const { root } = 저장소(t);
  fs.writeFileSync(path.join(root, 'a.test.js'), '');
  const 판 = (끝) => 문지기.시험돌리기(root, ['a.test.js'], { 한도초: 10, 실행: (_, 인자) => {
    fs.writeFileSync(인자.find((x) => x.startsWith('--test-reporter-destination=')).split('=')[1], 'TAP version 13\n# Subtest: 깨짐\nnot ok 1 - 깨짐\n  ---\n  location: \'a.test.js:1:1\'\n  ...\n1..1\n# tests 1\n# pass 0\n# fail 1\n');
    return { stderr: '', ...끝 };
  } });
  const 멈춘 = 판({ status: null, signal: 'SIGKILL' }), 다본 = 판({ status: 1, signal: null });
  assert.deepEqual([멈춘.끝, 멈춘.실패.length, /도중에 멈췄다\(SIGKILL\)/.test(멈춘.못끝냄)], [false, 1, true]);
  assert.deepEqual([다본.끝, 다본.실패.map((x) => [x.파일, x.줄]), 다본.못끝냄], [true, [['a.test.js', 1]], null]);
  // 시간이 다 돼 멈췄으면 어디서 멈췄는지 말한다. 이름이 없으면 시험 이백 개를 처음부터 의심하게 된다
  const 다섯 = ['e', 'd', 'c', 'b', 'a'].map((x) => `${x}.test.js`);
  for (const p of 다섯) fs.writeFileSync(path.join(root, p), '');
  const 넘긴 = (tap) => 문지기.시험돌리기(root, 다섯, { 한도초: 10, 실행: (_, 인자) => { fs.writeFileSync(인자.find((x) => x.startsWith('--test-reporter-destination=')).split('=')[1], tap); return { status: null, signal: 'SIGKILL', stderr: '', error: { code: 'ETIMEDOUT' } }; } });
  const 자리 = (p) => `ok 1 - 됨\n  ---\n  location: '${path.join(root, p).replaceAll('\\', '\\\\')}:3:1'\n  ...\n`;
  assert.deepEqual([넘긴(자리('a.test.js') + 자리('b.test.js')).멈춘, 넘긴('').멈춘], [['b.test.js', 'c.test.js', 'd.test.js'], ['a.test.js', 'b.test.js']]);
  // node는 없는 파일을 말없이 건너뛴다. 받을 파일 목록을 줄여 시험이 자리에 없으면 통과가 아니다
  const 빠진 = 문지기.시험돌리기(root, ['a.test.js', 'tests/gone.test.js'], { 한도초: 10, 실행: () => assert.fail('돌리지 않는다') });
  assert.deepEqual([빠진.끝, 빠진.못끝냄], [false, '돌릴 시험 파일이 자리에 없다: tests/gone.test.js']);
});

test('나눠 돌기: 세 대가 빠짐없이 한 번씩 나눠 보고, 문법은 첫 대만 말한다', async (t) => {
  const 시험 = Array.from({ length: 200 }, (_, i) => `tests/${i}.test.js`), 세대 = [1, 2, 3].map((차례) => ({ 차례, 수: 3 }));
  const 나눈 = 세대.map((몫) => 문지기.내몫(시험, 몫));
  assert.deepEqual(나눈.flat().sort(), [...시험].sort());
  assert.ok(나눈.every((x) => x.length > 40), 나눈.map((x) => x.length).join());
  assert.deepEqual(문지기.내몫(시험.slice(50), 세대[1]), 나눈[1].filter((p) => 시험.indexOf(p) >= 50), '대마다 본 목록이 조금 달라도 한 파일은 늘 같은 대의 몫이다');
  assert.deepEqual([문지기.몫읽기('2/3'), 문지기.몫읽기()], [{ 차례: 2, 수: 3 }, { 차례: 1, 수: 1 }]);
  assert.deepEqual(문지기.내몫(시험, 문지기.몫읽기()), 시험, '혼자면 다 본다');
  for (const 틀린 of ['3/2', '0/3', '2', 'a/b']) assert.throws(() => 문지기.몫읽기(틀린), /처럼 준다/);
  // 문법 오류는 첫 대만 말한다. 세 대가 같은 말을 세 번 하지 않는다
  const { root, 커밋, 바탕 } = 저장소(t), 머리 = 커밋('깨뜨림', { 'x.js': 'const = 1;\n' });
  const 검사 = (몫) => 문지기.코드검사({ root, 바탕, 머리, 바뀐: 문지기.바뀐파일(root, 바탕, 머리), 계획: { 시험: [], 간접: [], 짝: [], 몫 } });
  assert.deepEqual((await Promise.all(세대.map(검사))).map((r) => r.막음.length), [1, 0, 0]);
});

test('이어진 시험: 게임이나 문항 은행을 고치면 그것을 읽는 Atlas 시험도 돌고, 엔진을 고치면 엔진의 시험까지 돈다', (t) => {
  const { root, 커밋 } = 저장소(t);
  let 앞 = 커밋('Atlas', {
    'packages/atlas/package.json': '{}', 'packages/atlas/package-lock.json': '{}', 'packages/atlas/test/support/game.mjs': "import 'parse5';\n",
    'packages/atlas/test/build/flow.test.mjs': "import '../support/game.mjs';\n", 'packages/atlas/test/coach/a.test.mjs': '\n', 'packages/atlas/test/learners/slow.test.mjs': '\n',
    'packages/atlas/test/coach/world.test.mjs': "const WORLD = path.join(REPO, 'experiences', 'synk-world-app');\n",
  });
  const 빌드 = 'packages/atlas/test/build/flow.test.mjs', 코치 = 'packages/atlas/test/coach/a.test.mjs', 월드 = 'packages/atlas/test/coach/world.test.mjs';
  const 계획 = (파일들) => { const 머리 = 커밋('고침', 파일들), 판 = 문지기.시험계획({ root, 머리, 바뀐: 문지기.바뀐파일(root, 앞, 머리) }); 앞 = 머리; return 판; };
  const 게임 = 계획({ 'experiences/atlas-lab/cup.js': 'export const SPEC = {};\n' });
  assert.deepEqual([게임.전체, 게임.설치], [[빌드, 월드], ['.', 'packages/atlas']], '코치 시험은 게임을 읽는 것만 돈다');
  assert.deepEqual([문지기.도구쓰나(root, 게임.전체), 게임.전체.some(문지기.넓은시험인가)], [false, false], '파이썬과 그림까지 받아 두지 않는다');
  for (const p of ['strata/hangul.js', 'tools/lib/은행이부르는것.mjs']) assert.deepEqual(계획({ [p]: 'let a;\n' }).전체, [빌드, 월드], p);
  for (const p of ['packages/atlas/src/a.mjs', 'atlas/temper.js']) assert.deepEqual(계획({ [p]: 'let a;\n' }).전체, [빌드, 코치, 월드], p);
  assert.deepEqual(계획({ 'experiences/atlas-lab/README.md': '설명\n', 'packages/atlas/README.md': '설명\n', 'docs/a.md': '글\n' }).전체, []);
  const 함께 = (내것, 사이) => 문지기.함께볼시험(root, [내것], [사이], () => ({ 시험: [] }));
  assert.deepEqual([함께('experiences/atlas-lab/cup.js', 'packages/atlas/src/a.mjs'), 함께('experiences/atlas-lab/cup.js', 'docs/a.md')], [[빌드, 월드], []], '확인하는 사이 들어온 변경과 합친 판에서도 다시 돈다');
});

test('이어진 시험: 백업이나 결제처럼 되돌리기 어려운 파일을 고치면 다른 파일을 거쳐 이어진 시험까지 돈다', (t) => {
  const { root, 커밋 } = 저장소(t);
  const 머리 = 커밋('시험', {
    '.github/workflows/syntax-check.yml': 'jobs:\n  check:\n    steps:\n      - run: node --test tests/*.test.js\n',
    'tools/backup.js': '', 'tools/메모.js': '', 'tools/중간.js': "require('./backup.js');\nrequire('./메모.js');\n",
    'tests/곧장.test.js': "require('../tools/backup.js');\nrequire('../tools/메모.js');\n", 'tests/건너.test.js': "require('../tools/중간.js');\n",
  });
  const 돌것 = (경로) => 문지기.시험계획({ root, 머리, 바뀐: [{ 경로 }] }).전체.sort();
  assert.deepEqual([돌것('tools/메모.js'), 돌것('tools/backup.js')], [['tests/곧장.test.js'], ['tests/건너.test.js', 'tests/곧장.test.js']]);
});

const 흐름 = (줄들) => `jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v5\n        with:\n          sparse-checkout-cone-mode: false\n          sparse-checkout: |\n${줄들.map((x) => `            ${x}\n`).join('')}`;
test('펼치기: 구문 검사의 시험이면 그 목록만, 전체 시험이 도는 시험이면 그림까지 편다', (t) => {
  const { root, 커밋 } = 저장소(t);
  커밋('그림', {
    '.github/workflows/syntax-check.yml': 흐름(['/*', '!*.[pP][nN][gG]', '/docs/쓰는것/*.png']), '.github/workflows/wide-tests.yml': 흐름(['/*', '!/docs/**/*.[pP][nN][gG]']),
    'app/demo.png': 'a', 'docs/큰것/b.png': 'b', 'docs/쓰는것/c.png': 'c',
  });
  const 있는 = () => ['a.js', 'app/demo.png', 'docs/큰것/b.png', 'docs/쓰는것/c.png'].filter((p) => fs.existsSync(path.join(root, p)));
  문지기.펼치기(root);
  assert.deepEqual(있는(), ['a.js', 'docs/쓰는것/c.png']);
  문지기.펼치기(root, '넓게');
  assert.deepEqual(있는(), ['a.js', 'app/demo.png', 'docs/쓰는것/c.png'], '구문 검사만 따로 받는 것도 그대로 남는다');
  assert.throws(() => 문지기.펼치기(root, '널게'), /화면이나 넓게/);
  assert.deepEqual(['tests/a.test.js', 'tests/a.test.mjs', 'tests/lib/a.test.js', 'desktop/tests/a.test.cjs'].map(문지기.넓은시험인가), [false, true, true, true]);
});

test('펼치기: 받을 목록을 통째로 보내고, 파일을 받던 연결이 끊기거나 멈추면 새 연결로 한 번 더 받는다. 또 끊기면 까닭을 적고 멈춘다', (t) => {
  const { root, 원격, 커밋 } = 저장소(t), 폴더 = path.dirname(root), 자리 = (이름) => path.join(폴더, 이름).replace(/\\/g, '/');
  커밋('목록', { '.github/workflows/syntax-check.yml': 흐름(['/*']), 'app/나중.txt': '나중에 받는다' });
  git(root, 'push', '-q', 'origin', 'master');
  for (const k of ['uploadpack.allowFilter', 'uploadpack.allowAnySHA1InWant']) git(원격, 'config', k, 'true');
  const 새사본 = (이름) => {
    const 곳 = path.join(폴더, 이름);
    git(폴더, 'clone', '-q', '--filter=blob:none', '--no-checkout', pathToFileURL(원격).href, 곳);
    git(곳, 'sparse-checkout', 'set', '--no-cone', '/.github/');
    git(곳, 'checkout', '-q', 'master');
    git(곳, 'config', 'remote.origin.uploadpack', `sh '${자리('serve.sh')}'`);
    return 곳;
  };
  const 사본 = 새사본('copy'), 있나 = (곳 = 사본) => fs.existsSync(path.join(곳, 'app/나중.txt'));
  // GitHub 대신 서는 대본: 부를 때마다 받은 설정을 적고, 남은 횟수만큼은 파일을 주지 않고 끊는다. 「멈춤」이면 그 글이 바뀔 때까지 아무 답도 하지 않는다
  fs.writeFileSync(자리('serve.sh'), `echo "$GIT_CONFIG_KEY_0 $GIT_CONFIG_VALUE_0" >> '${자리('calls')}'\nwhile [ "$(cat '${자리('left')}' 2>/dev/null)" = 멈춤 ]; do s=1; sleep 0.1; done\nif [ -n "$s" ]; then exit 1; fi\nn=$(cat '${자리('left')}')\nif [ "$n" -gt 0 ]; then echo $((n - 1)) > '${자리('left')}'; echo 'error: RPC failed; curl 28 Operation too slow' >&2; exit 1; fi\nexec git upload-pack "$@"\n`);
  const 끊기 = (번) => { fs.writeFileSync(자리('left'), `${번}\n`); fs.writeFileSync(자리('calls'), ''); };
  const 부름 = () => fs.readFileSync(자리('calls'), 'utf8').split('\n').filter(Boolean);
  const 통째 = 'http.postBuffer 33554432', 알림 = t.mock.method(console, 'log', () => {}), 까닭 = /sparse-checkout set --no-cone 실패\(128\): .*curl 28 Operation too slow.*could not fetch/;
  끊기(0);
  fs.writeFileSync(path.join(사본, '.git/index.lock'), '');
  assert.throws(() => 문지기.펼치기(사본), /index\.lock/);
  fs.rmSync(path.join(사본, '.git/index.lock'));
  assert.deepEqual([알림.mock.callCount(), 부름()], [0, []], '받기와 상관없는 실패는 다시 하지 않고 그대로 알린다');
  끊기(2);
  assert.throws(() => 문지기.펼치기(사본), 까닭);
  assert.deepEqual([부름(), 있나()], [[통째, 통째], false]);
  끊기(1);
  assert.equal(문지기.펼치기(사본), 0);
  assert.deepEqual([부름(), 있나()], [[통째, 통째], true]);
  assert.equal(알림.mock.callCount(), 3, '두 번째까지 끊긴 것도 적는다');
  for (const x of 알림.mock.calls) assert.match(x.arguments[0], 까닭);
  if (process.platform === 'win32') return; // Windows의 git은 껍데기만 끊기고 속이 남는다. 이 걸음은 GitHub의 Linux 기계에서만 돈다
  const 멈출것 = 새사본('stall');
  끊기('멈춤');
  알림.mock.mockImplementation(() => 끊기(0)); // 첫 시도를 놓았다고 적을 때 길이 풀린다
  assert.equal(문지기.펼치기(멈출것, undefined, { 첫한도: 4000 }), 0);
  assert.equal(있나(멈출것), true);
  assert.match(알림.mock.calls[3].arguments[0], /ETIMEDOUT[^]*git .*fetch/, '멈춘 git이 무엇을 기다리던 중인지 기록에 남긴다');
  const 여기git = (p) => { try { return fs.readFileSync(`/proc/${p}/comm`, 'utf8') === 'git\n' && fs.readlinkSync(`/proc/${p}/cwd`) === fs.realpathSync(멈출것); } catch { return false; } };
  assert.deepEqual(fs.readdirSync('/proc').filter(여기git), [], '끊긴 git이 뒤에 남아 두 번째 받기와 자리를 다투지 않는다');
});

test('합친 판: 확인하는 사이 master가 움직였으면 둘을 합친 커밋을 짓고, 양쪽에 다 이어진 시험만 다시 고른다', (t) => {
  const { root, 커밋, 바탕 } = 저장소(t);
  git(root, 'checkout', '-q', '-b', 'mine');
  const 내 = 커밋('내 고침', { 'mine.js': 'let m;\n' });
  assert.equal(문지기.합친판(root, 바탕, 내), null, 'master가 그대로면 다시 볼 것이 없다');
  git(root, 'checkout', '-q', 'master');
  const 새바탕 = 커밋('남의 고침', { 'b.js': 'let b;\n', 'a.js': 'const a = 2;\n' });
  git(root, 'push', '-q', 'origin', 'master');
  const r = 문지기.합친판(root, 바탕, 내);
  assert.deepEqual([r.새바탕, r.사이], [새바탕, ['a.js', 'b.js']]);
  assert.deepEqual(git(root, 'log', '-1', '--format=%P %an', r.커밋), `${새바탕} ${내} synk-gate`);
  git(root, 'checkout', '-q', '-b', 'clash', 바탕);
  assert.equal(문지기.합친판(root, 바탕, 커밋('겹침', { 'a.js': 'const a = 3;\n' })), null, '겹치면 합치기가 알린다');
  const 표 = { 'mine.js': { 시험: ['t1', 't2', 't3'], 간접: ['t3'] }, 'a.js': { 시험: ['t2', 't3', 't4'], 간접: ['t2'] } };
  assert.deepEqual(문지기.함께볼시험(root, ['mine.js'], ['a.js'], ({ 바뀐 }) => 표[바뀐[0]]), ['t2']);
  assert.throws(() => 문지기.함께볼시험(root, [], [], () => ({ 시험: [], code: 'PARSE_ERROR' })), /고르지 못했다/);
});

test('합친 판: 보낼 때 이어진 시험이 없었어도, 그사이 master에 들어온 시험과 함께 고친 파일의 문법을 다시 본다', async (t) => {
  const { root, 커밋 } = 저장소(t);
  const 바탕 = 커밋('값', { 'tools/lib.js': 'module.exports = 1;\n' });
  환경(t, 'GITHUB_ACTIONS', 'true');
  환경(t, 'RUNNER_ENVIRONMENT', 'github-hosted');
  환경(t, 'GH_TOKEN', '');
  const 보기 = async (가지, 내것, 남것, 몫) => {
    git(root, 'checkout', '-q', '-B', 가지, 바탕);
    const 내 = 커밋('내 고침', 내것);
    git(root, 'checkout', '-q', '-B', 'master', 바탕);
    커밋('남의 고침', 남것);
    git(root, 'push', '-q', '-f', 'origin', 'master');
    git(root, 'checkout', '-q', 가지);
    const r = await 문지기.코드검사({ root, 바탕, 머리: 내, 바뀐: 문지기.바뀐파일(root, 바탕, 내), 계획: { 시험: [], 간접: [], 짝: [], 기록전용: false, 몫 } });
    assert.equal(git(root, 'rev-parse', 'HEAD'), 내, '다 본 뒤에는 확인할 커밋으로 돌아온다');
    return r;
  };
  // 서로 다른 자리에 같은 이름을 선언하면 git은 겹쳤다고 하지 않는다
  const 둘다 = await 보기('both', { 'a.js': 'const extra = 1;\nconst a = 1;\nconst b = 2;\nconst c = 3;\n' }, { 'a.js': 'const a = 1;\nconst b = 2;\nconst c = 3;\nconst extra = 2;\n' }, { 차례: 2, 수: 3 });
  assert.equal(둘다.막음.length, 1, 둘다.막음.join('\n'));
  assert.match(둘다.막음[0], /^확인하는 사이 master에 들어온 변경과 합치면 문법 오류: a\.js — .*extra/);
  // 나눠 돌 때도 대마다 모두 다시 본다. 제 몫만 보면, 먼저 끝난 대의 몫은 그 뒤에 들어온 변경과 함께 보는 대가 없다
  for (const 차례 of [1, 2, 3]) {
    const 새시험 = await 보기(`later${차례}`, { 'tools/lib.js': 'module.exports = 2;\n' }, { 'tests/lib.test.js': "require('node:test')('값', () => { require('node:assert').equal(require('../tools/lib.js'), 1); });\n" }, { 차례, 수: 3 });
    assert.equal(새시험.막음.length, 1, 새시험.막음.join('\n'));
    assert.match(새시험.막음[0], /합치면 시험이 깨진다: tests\/lib\.test\.js › 값/);
  }
});

test('보내기: 최신 master 위에 얹은 커밋을 확인 자리에 올리고 그 커밋으로 문지기를 부른다', async (t) => {
  const { root, 커밋, 원격자리 } = 저장소(t);
  앞환경(t);
  git(root, 'checkout', '-q', '-b', 'claude/some-work');
  const 내 = 커밋('b를 고친다', { 'a.js': 'const a = 1;\nconst b = 20;\nconst c = 3;\n' });
  git(root, 'checkout', '-q', 'master');
  const 새바탕 = 커밋('남의 변경', { 'other.js': 'let x;\n' });
  git(root, 'push', '-q', 'origin', 'master');
  const 부름 = [];
  assert.equal(await 조용히(() => 문지기.보내기({ root, 내, 이름: 'some-work', 제목: 'b를 고친다', 부르기: 가짜(부름) })), 0);
  const [자리] = 원격자리();
  const [ref, sha] = 자리.split(' ');
  assert.equal(ref, `refs/ready/some-work-${sha.slice(0, 10)}`);
  assert.deepEqual(git(root, 'log', '-1', '--format=%P', sha).split(' '), [새바탕, 내]);
  const 입력 = 부름.find((x) => x.some((v) => v.endsWith('/dispatches'))).filter((x) => x.includes('=') && !x.includes('?'));
  assert.match(입력[2], new RegExp(`^inputs\\[title\\]=${sha.slice(0, 10)}-[0-9a-f]{4} b를 고친다$`));
  assert.deepEqual(입력.toSpliced(2, 1), ['ref=master', 'inputs[name]=some-work', `inputs[head]=${sha}`, `inputs[base]=${새바탕}`, 'inputs[merge]=true']);
  // 같은 커밋을 다시 보내도 표가 달라, 먼저 보낸 확인의 결과를 제 것으로 읽지 않는다
  const 또 = [];
  assert.equal(await 조용히(() => 문지기.보내기({ root, 내, 이름: 'some-work', 제목: 'b를 고친다', 부르기: 가짜(또) })), 0);
  assert.notEqual(또.flat().find((x) => x.startsWith?.('inputs[title]=')), 입력[2]);
});

test('보내기: 커밋이 여럿이거나 가지에서 master를 받아 합쳤어도, 첫 부모가 앞의 master인 커밋 하나로 보낸다', async (t) => {
  const { root, 커밋, 바탕, 원격자리 } = 저장소(t);
  앞환경(t);
  const 보낸 = async (이름) => {
    assert.equal(await 조용히(() => 문지기.보내기({ root, 내: git(root, 'rev-parse', 'HEAD'), 이름, 제목: 이름, 부르기: 가짜([]) })), 0);
    const sha = 원격자리().find((x) => x.startsWith(`refs/ready/${이름}-`)).split(' ')[1];
    return git(root, 'log', '-1', '--format=%P', sha).split(' ');
  };
  git(root, 'checkout', '-q', '-b', 'one');
  const 하나 = 커밋('하나', { 'b.js': 'let one;\n' });
  assert.deepEqual(await 보낸('one'), [바탕], '바로 위의 커밋 하나는 그대로 쓴다');
  const 둘 = 커밋('둘', { 'b.js': 'let two;\n' });
  assert.deepEqual(await 보낸('two'), [바탕, 둘]);
  git(root, 'checkout', '-q', '--detach', 'master');
  git(root, 'merge', '-q', '--no-ff', '-m', "Merge branch 'one'", 'one');
  assert.deepEqual(await 보낸('noff'), [바탕, git(root, 'rev-parse', 'HEAD')], 'master 위에서 스스로 합친 커밋도 되돌릴 수 있는 꼴로 다시 묶는다');
  git(root, 'checkout', '-q', 'master');
  const 남 = 커밋('남의 변경', { 'other.js': 'let x;\n' });
  git(root, 'push', '-q', 'origin', 'master');
  git(root, 'checkout', '-q', 'one');
  git(root, 'merge', '-q', '--no-edit', 'master');
  assert.equal(git(root, 'rev-parse', 'HEAD^1'), 둘, '가지에서 합친 커밋은 첫 부모가 가지 쪽이다');
  assert.deepEqual(await 보낸('merged'), [남, git(root, 'rev-parse', 'HEAD')]);
  assert.notEqual(하나, 둘);
});

test('보낸 실행 찾기: 같은 커밋을 다시 보냈을 때 옛 실행이나 다른 가지의 실행을 제 것으로 보지 않는다', async () => {
  const 실행 = (id, 제목) => ({ id, display_title: 제목 });
  const 목록 = [실행(9, '문지기 · other · 0123456789-aaaa 문지기 · mine · 0123456789-aaaa 글'), 실행(8, '문지기 · mine · 0123456789-bbbb 글'), 실행(5, '문지기 · mine · 0123456789-aaaa 글')];
  const 부르기 = () => ({ ok: true, out: JSON.stringify({ workflow_runs: 목록 }) });
  assert.equal((await 문지기.실행찾기('o/r', '문지기 · mine · 0123456789-aaaa ', 부르기)).id, 5);
});

test('보내기: GitHub 로그인이 없는 자리에서는 올리기 전에 바로올리기를 알려 주고 멈춘다', async (t) => {
  const { root, 커밋, 원격자리 } = 저장소(t);
  앞환경(t);
  git(root, 'checkout', '-q', '-b', 'no-login');
  const 내 = 커밋('고침', { 'n.js': 'let n;\n' });
  for (const 부르기 of [() => ({ ok: false, 상태: 0, out: '', 오류: 'gh auth login' }), () => ({ ok: true, 상태: 200, out: 'false\n', 오류: '' }), () => { throw new Error('ENOENT'); }]) {
    await assert.rejects(문지기.보내기({ root, 내, 이름: 'no-login', 제목: '고침', 부르기 }), (e) => e.코드 === 2 && /바로올리기/.test(e.message));
  }
  assert.deepEqual(원격자리(), []);
});

// 바쁜 PC에서 답이 1분을 넘기자 커밋만 올라가고 확인은 뜨지 않은 채 멈췄다(12-25)
const 늦은답 = 문지기.gh(['-e', 'setTimeout(() => {}, 60000)'], { 명령: process.execPath, timeout: 300 });

test('GitHub 답이 늦으면 예외 대신 늦음으로 돌려주고, 다른 까닭이면 전처럼 멈춘다', () => {
  assert.deepEqual([늦은답.ok, 늦은답.늦음, 늦은답.out], [false, true, '']);
  assert.throws(() => 문지기.gh([], { 명령: 'no-such-command-1225' }), /ENOENT/);
  // 앞의 글은 12-25에 확인을 부르다 받은 것 그대로다. 뒤의 셋은 GitHub나 gh가 답한 것이라 다시 불러도 같다.
  const 끝난답 = (글) => 문지기.gh(['-e', `console.error(${JSON.stringify(글)}); process.exit(1)`], { 명령: process.execPath });
  const 못닿음 = 'Post "https://api.github.com/repos/o/r/actions/workflows/gate.yml/dispatches": net/http: TLS handshake timeout';
  assert.deepEqual([끝난답(못닿음).ok, 끝난답(못닿음).늦음, 끝난답(못닿음).오류], [false, true, 못닿음]);
  for (const 글 of ['gh: Not Found (HTTP 404)', 'To get started with GitHub CLI, please run:  gh auth login', 'unknown flag: --allow-escape-sequences']) assert.equal(끝난답(글).늦음, undefined, 글);
});

test('보내기: 답이 늦으면 떠 있는지 찾아보고, 없을 때만 같은 표로 다시 부른다', async (t) => {
  const { root, 커밋 } = 저장소(t);
  앞환경(t);
  git(root, 'checkout', '-q', '-b', 'slow');
  const 내 = 커밋('고침', { 'n.js': 'let n;\n' });
  /** 닿음: 몇 번째 부름부터 GitHub에 확인이 뜨나. 답옴: 몇 번째 부름부터 답이 제때 오나. */
  const 보냄 = async (닿음, 답옴) => {
    const 답 = 가짜([]), 표들 = [];
    const 부르기 = (인자) => {
      if (인자.some((x) => x.endsWith('/dispatches'))) { 표들.push(인자.find((x) => x.startsWith('inputs[title]='))); return 표들.length < 답옴 ? 늦은답 : 답(인자); }
      if (!인자.some((x) => x.includes('/runs?'))) return 답(인자);
      return { ok: true, 상태: 200, out: JSON.stringify({ workflow_runs: 표들.length < 닿음 ? [] : [{ id: 1, display_title: `문지기 · slow · ${표들[0].slice('inputs[title]='.length)}`, html_url: 'https://example.com/run' }] }) };
    };
    const 끝 = await 조용히(() => 문지기.보내기({ root, 내, 이름: 'slow', 제목: '고침', 부르기, 쉼ms: 1 })).catch((e) => e.message);
    for (const x of 표들) assert.match(x, /^inputs\[title\]=[0-9a-f]{10}-[0-9a-f]{4} 고침$/);
    assert.equal(new Set(표들).size, 1, '표가 같아야 제 실행을 찾는다');
    return [끝, 표들.length];
  };
  assert.deepEqual(await 보냄(1, 9), [0, 1], '답만 늦고 확인은 떴으면 다시 부르지 않는다');
  assert.deepEqual(await 보냄(3, 3), [0, 3], '뜨지 않았으면 다시 부른다');
  const [글, 번] = await 보냄(9, 9);
  assert.match(글, /커밋은 올렸지만 문지기를 못 불렀다: GitHub 답을 제때 받지 못했다/);
  assert.equal(번, 3);
});

test('결과 기다리기: 도중의 답이 늦어도 끊기지 않고 끝까지 본다', async () => {
  const 보기 = async (차례, 옵션) => {
    const 부르기 = (인자) => {
      const 다음 = 차례.shift();
      assert.ok(다음, `더 물을 것이 없는데 물었다: ${인자.join(' ')}`);
      return 다음 === '늦음' ? 늦은답 : { ok: true, 상태: 200, out: JSON.stringify(다음) };
    };
    const 끝 = await 조용히(() => 문지기.결과까지('o/r', 1, { 부르기, 쉼ms: 1, ...옵션 }));
    assert.equal(차례.length, 0);
    return 끝;
  };
  const 도는중 = { status: 'in_progress' }, 통과 = { status: 'completed', conclusion: 'success' }, 작업 = { jobs: [{ id: 1, name: '코드', status: 'completed', conclusion: 'success' }] };
  assert.equal(await 보기([도는중, '늦음', '늦음', '늦음', 도는중, 통과, '늦음', 작업]), 'success');
  assert.equal(await 보기(['늦음', 통과, 작업], { 기다림: false }), 'success', '한 번만 볼 때도 늦으면 다시 묻는다');
});

test('보내기: 작업표에서 다른 AI가 같은 곳을 맡고 있으면 알리고, 막지는 않는다', async (t) => {
  const { root, 커밋, 원격자리 } = 저장소(t);
  앞환경(t);
  const 표 = require('../tools/작업표.js');
  표.고쳐쓰기(root, '맡음', (v) => ({ ...v, 줄들: [{ 때: 표.때글(new Date()), 누가: 'GPT', 무엇: '홈 고침', 곳: ['site'], 자리: 'codex/home' }, { 때: 표.때글(new Date()), 누가: 'Claude', 무엇: '내 일', 곳: ['site'], 자리: 'mine' }] }));
  git(root, 'checkout', '-q', '-b', 'mine');
  const 내 = 커밋('쪽을 고친다', { 'site/a.js': 'let s;\n' });
  const 글 = [];
  const 옛 = console.log;
  console.log = (...x) => 글.push(x.join(' '));
  try { assert.equal(await 문지기.보내기({ root, 내, 이름: 'mine', 제목: '쪽을 고친다', 부르기: 가짜([]) }), 0); } finally { console.log = 옛; }
  assert.equal(글.filter((l) => l.includes('작업표')).length, 1, 글.join('\n'));
  assert.match(글.find((l) => l.includes('작업표')), /GPT.*홈 고침.*codex\/home/);
  assert.equal(원격자리().length, 1);
});

test('보내기: 비밀키가 들었거나 master와 겹치면 아무것도 올리지 않는다', async (t) => {
  const { root, 커밋, 바탕, 원격자리 } = 저장소(t);
  앞환경(t);
  git(root, 'checkout', '-q', '-b', 'leak');
  const 샘 = 커밋('샘', { 'k.js': `const k = '${가짜열쇠}';\n` });
  assert.equal(await 조용히(() => 문지기.보내기({ root, 내: 샘, 이름: 'leak', 제목: '샘', 부르기: 가짜([]) })), 1);
  git(root, 'checkout', '-q', '-b', 'clash', 바탕);
  const 겹 = 커밋('겹침', { 'a.js': 'const a = 1;\nconst b = 7;\nconst c = 3;\n' });
  git(root, 'checkout', '-q', 'master');
  커밋('남이 먼저', { 'a.js': 'const a = 1;\nconst b = 9;\nconst c = 3;\n' });
  git(root, 'push', '-q', 'origin', 'master');
  assert.equal(await 조용히(() => 문지기.보내기({ root, 내: 겹, 이름: 'clash', 제목: '겹침', 부르기: 가짜([]) })), 3);
  assert.equal(await 조용히(() => 문지기.보내기({ root, 내: 바탕, 이름: 'done', 제목: '이미 있음', 부르기: 가짜([]) })), 0);
  assert.deepEqual(원격자리(), []);
});

test('합치기 한 번: 그대로 앞으로 옮기고, 움직였으면 GitHub가 합치고, 겹치면 남긴다. 강제로 밀지 않는다', () => {
  const 판 = (답) => { const 부름 = []; return { 부름, r: 문지기.합치기한번({ 저장소: 'o/r', 머리: 'h1', 이름: 'n', api: (방법, 길, 몸) => { 부름.push([방법, 길, 몸]); return 답[방법]; } }) }; };
  const 바로 = 판({ PATCH: { ok: true, out: '{}' } });
  assert.deepEqual(바로.r, { 합침: 'h1', 그대로: true });
  assert.equal(바로.부름[0][2].force, false);
  const 막힘 = { ok: false, 상태: 422, out: '', 오류: 'not a fast forward' };
  assert.deepEqual(판({ PATCH: 막힘, POST: { ok: true, 상태: 201, out: '{"sha":"m2"}' } }).r, { 합침: 'm2', 그대로: false });
  assert.deepEqual(판({ PATCH: 막힘, POST: { ok: true, 상태: 204, out: '' } }).r, { 합침: 'h1', 그대로: false });
  assert.match(판({ PATCH: 막힘, POST: { ok: false, 상태: 409, out: '', 오류: '' } }).r.못함, /겹친다/);
});

test('합친 뒤: 그 변경으로 떠야 할 검사를 부르고, 합쳐진 확인 자리만 치운다', (t) => {
  const { root, 커밋, 바탕 } = 저장소(t);
  앞환경(t);
  const 흐름 = (on) => `name: w\non:\n${on}\njobs: {}\n`;
  const 머리 = 커밋('코드', {
    'tools/x.js': 'let x;\n',
    '.github/workflows/all.yml': 흐름("  push:\n    paths-ignore:\n      - 'docs/**'\n  workflow_dispatch:"),
    '.github/workflows/docs.yml': 흐름("  push:\n    paths:\n      - 'docs/**'\n  workflow_dispatch:"),
    '.github/workflows/tools.yml': 흐름("  push:\n    paths:\n      - 'tools/**'\n  workflow_dispatch:"),
    '.github/workflows/push-only.yml': 흐름('  push:'),
    '.github/workflows/gate.yml': 흐름('  workflow_dispatch:'),
  });
  const 부름 = [];
  const 부르기 = (인자) => {
    const 방법 = 인자[2], 길 = 인자[3];
    부름.push(`${방법} ${길}`);
    if (길.includes('matching-refs')) return { ok: true, 상태: 200, out: JSON.stringify([{ ref: 'refs/ready/n-1', object: { sha: 머리 } }, { ref: 'refs/ready/n-2', object: { sha: 'old' } }, { ref: 'refs/ready/n-3', object: { sha: 'other' } }, { ref: 'refs/ready/n-4', object: { sha: 'newer' } },
      { ref: 'refs/ready/n-5', object: { sha: '묶음-old' } }, { ref: 'refs/ready/n-6', object: { sha: '묶음-other' } }]) };
    if (길.includes('/git/commits/')) { const [, 안] = 길.split('/git/commits/')[1].split('묶음-'); return { ok: true, 상태: 200, out: JSON.stringify({ parents: [{ sha: '그때 master' }, ...(안 ? [{ sha: 안 }] : [])] }) }; }
    // GitHub는 앞 커밋에서 뒤 커밋을 본 상태를 말한다. 앞뒤를 바꿔 물으면 합쳐진 것과 아직 안 합쳐진 것이 거꾸로 나온다
    if (길.includes('/compare/')) {
      const [앞, 뒤] = 길.split('/compare/')[1].split('...'), 차례 = ['old', 머리, 'newer'], 사이 = 차례.indexOf(뒤) - 차례.indexOf(앞);
      return { ok: true, 상태: 200, out: JSON.stringify({ status: [앞, 뒤].includes('other') ? 'diverged' : 사이 > 0 ? 'ahead' : 사이 < 0 ? 'behind' : 'identical' }) };
    }
    return { ok: true, 상태: 200, out: '{}' };
  };
  assert.equal(조용히(() => 문지기.합치기({ root, 바탕, 머리, 이름: 'n', 부르기 })), 0);
  assert.deepEqual(부름.filter((x) => x.includes('dispatches')).map((x) => x.split('/workflows/')[1].split('/')[0]), ['all.yml', 'tools.yml']);
  assert.deepEqual(부름.filter((x) => x.startsWith('DELETE')).map((x) => x.split('/git/')[1]), ['refs/ready/n-1', 'refs/ready/n-2', 'refs/ready/n-5'], '다시 보내 멈춘 옛 확인도, 그 안의 커밋이 합쳐졌으면 치운다');

  // 전체 시험을 부르지 못하면 다시 해 보고, 끝내 안 되면 통과로 끝내지 않는다
  const 판 = (안될번) => { let 번 = 0; return 조용히(() => 문지기.합치기({ root, 바탕, 머리, 이름: 'n', 쉼ms: 1, 부르기: (인자) => (인자[3].includes('all.yml') && ++번 <= 안될번 ? { ok: false, 상태: 502, out: '', 오류: 'HTTP 502' } : 부르기(인자)) })); };
  assert.deepEqual([판(2), 판(9)], [0, 1]);
});

test('합치기: 워크플로 파일은 GitHub가 못 합치면 통과로 끝내고 보낸 PC에 맡긴다. 그 파일이 master 쪽에만 있으면 git으로 마저 합친다', (t) => {
  const { root, 커밋, 바탕 } = 저장소(t);
  앞환경(t);
  const 부름 = [];
  const 막힘 = (오류) => (인자) => { 부름.push(인자[3]); return /\/(?:refs\/heads\/master|merges)$/.test(인자[3]) ? { ok: false, 상태: 403, out: '', 오류 } : { ok: true, 상태: 200, out: '[]' }; };
  const 부르기 = 막힘('gh: Resource not accessible by integration (HTTP 403)');
  const 코드 = 커밋('코드', { 'z.js': 'let z;\n' }), 겹침 = 커밋('겹침', { 'a.js': 'const a = 5;\n' });
  git(root, 'checkout', '-q', '-B', 'flow', 바탕);
  const 흐름 = 커밋('흐름', { '.github/workflows/x.yml': 'on:\n  push:\n  workflow_dispatch:\n', 'a.js': 'const a = 9;\n' });
  assert.equal(조용히(() => 문지기.합치기({ root, 바탕, 머리: 흐름, 이름: 'n', 부르기 })), 0);
  // 보낸 PC는 강제로 밀지 않고 얹고, 다 된 뒤 다시 부르면 이미 합쳐졌다고 한다
  assert.equal(조용히(() => 문지기.마저합치기(root, 흐름, '흐름')), 0);
  const 지금 = () => git(root, 'ls-remote', 'origin', 'refs/heads/master').split('\t')[0];
  assert.equal(지금(), 흐름);
  assert.equal(조용히(() => 문지기.마저합치기(root, 흐름, '흐름')), 0);
  // 그사이 master의 워크플로 파일이 바뀌면, 그 파일을 안 건드린 변경도 GitHub는 403으로 막는다(12-26에 셋이 한꺼번에 걸렸다). master를 첫 부모로 묶어 git으로 올린다
  git(root, 'checkout', '-q', '--detach', 바탕); // GitHub에서는 보낼 때의 master를 펴 둔 자리에서 돈다
  assert.equal(조용히(() => 문지기.합치기({ root, 바탕, 머리: 코드, 이름: 'n', 부르기: 막힘('gh: API rate limit exceeded for installation ID 1 (HTTP 403)') })), 1);
  assert.equal(지금(), 흐름, '호출 한도에 걸린 403이면 이어서 부를 시험도 못 부르니 master를 그대로 둔다');
  부름.length = 0;
  assert.equal(조용히(() => 문지기.합치기({ root, 바탕, 머리: 코드, 이름: 'n', 부르기 })), 0);
  assert.deepEqual(부름.filter((x) => x.includes('dispatches')).map((x) => x.split('/workflows/')[1]), ['x.yml/dispatches'], '이어서 부를 시험은 합친 판의 규칙으로 고른다');
  const 합친 = 지금();
  git(root, 'fetch', '-q', 'origin', 'master');
  assert.equal(git(root, 'log', '-1', '--format=%P', 합친), `${흐름} ${코드}`);
  assert.deepEqual(git(root, 'diff', '--name-only', 흐름, 합친).split('\n'), ['z.js']);
  // 겹치거나 git으로도 못 올리면 통과로 끝내지 않는다
  assert.equal(조용히(() => 문지기.합치기({ root, 바탕, 머리: 겹침, 이름: 'n', 부르기 })), 1);
  git(root, 'checkout', '-q', '-B', 'late', 바탕);
  const 늦음 = 커밋('늦음', { 'y.js': 'let y;\n' });
  git(root, 'remote', 'set-url', '--push', 'origin', path.join(root, '없는곳'));
  assert.equal(조용히(() => 문지기.합치기({ root, 바탕, 머리: 늦음, 이름: 'n', 부르기 })), 1);
  assert.equal(지금(), 합친);
});

test('손으로 부르지 못하는 것: 합치기와 펼치기는 GitHub의 문지기만 부르고, 시험은 지금 작업본의 커밋만 잰다', async (t) => {
  const 있던곳 = process.cwd();
  t.after(() => process.chdir(있던곳)); // 임시 폴더를 지우기 전에 거기서 나온다
  환경(t, 'GITHUB_ACTIONS');
  const { root, 커밋, 바탕 } = 저장소(t);
  for (const 인자 of [['합치기', '--이름', 'n', '--바탕', 바탕, '--머리', 바탕], ['펼치기']]) await assert.rejects(문지기.main(인자), (e) => e.코드 === 2 && /GitHub의 문지기만 부른다/.test(e.message));
  const 옛 = 커밋('하나', { 'x.js': 'let x;\n' });
  커밋('둘', { 'x.js': 'let y;\n' });
  process.chdir(root);
  await assert.rejects(문지기.main(['검사', '코드', '--바탕', 바탕, '--머리', 옛]), (e) => e.코드 === 2 && /지금 작업본의 파일로 돈다/.test(e.message));
  fs.writeFileSync(path.join(root, 'x.js'), 'let z;\n');
  await assert.rejects(문지기.main(['검사', '화면', '--바탕', 바탕]), (e) => e.코드 === 2 && /커밋하지 않은 고침이 있어/.test(e.message));
});

test('이름: 가지 이름을 통째로 쓰고, 글자를 바꾸거나 잘라도 서로 다른 가지가 같은 이름이 되지 않는다', () => {
  const 이름들 = ['claude/deploy-queue-1224', 'codex/deploy-queue-1224', 'claude/작업표', 'claude/홈 고침', 'claude/강의 고침', 'a b', 'a-b', `x/${'가'.repeat(90)}1`, `x/${'y'.repeat(90)}1`, `x/${'y'.repeat(90)}2`];
  const 다듬은 = 이름들.map(문지기.이름다듬기);
  assert.equal(다듬은[0], 'claude/deploy-queue-1224');
  assert.equal(new Set(다듬은).size, 이름들.length, 다듬은.join(' '));
  for (const x of 다듬은) { assert.match(x, /^[0-9A-Za-z_/-]{1,80}$/); assert.equal(문지기.이름다듬기(x), x, '합치기가 받은 이름을 다시 다듬어도 그대로다'); }
});

test('커밋 확인: GitHub에서는 40자리 커밋만 받고, 견줄 커밋이 master의 것이며 확인할 커밋이 그 위에 얹혀 있어야 한다', (t) => {
  const { root, 커밋, 바탕 } = 저장소(t);
  const 머리 = 커밋('고침', { 'n.js': 'let n;\n' }), 더 = 커밋('또 고침', { 'n.js': 'let m;\n' });
  문지기.커밋확인(root, 바탕, 더);
  for (const [바, 머, 글] of [
    ['master', 더, /40자리/], [바탕, 더.slice(0, 10), /40자리/], [undefined, 더, /40자리/],
    [머리, 더, /master에 없다/], // 견줄 커밋을 앞당겨 주면 그 사이의 변경을 아무도 안 보게 된다
    [바탕, 바탕, /얹혀 있지 않다/],
  ]) assert.throws(() => 문지기.커밋확인(root, 바, 머), (e) => e.코드 === 2 && 글.test(e.message), String(글));
});

test('걸린 까닭 읽기: 색 글자가 든 기록도 읽고, 그 깃발을 모르는 옛 gh에서도 읽는다', () => {
  const 기록 = '2026-12-24T10:11:24.5Z \u001b[36;1m  ✗ 시험이 깨졌다: a\u001b[0m\n';
  const 새gh = (인자) => (인자.includes('--allow-escape-sequences') ? { ok: true, out: 기록 } : { ok: false, out: '' });
  const 옛gh = (인자) => (인자.includes('--allow-escape-sequences') ? { ok: false, out: '' } : { ok: true, out: 기록 });
  for (const 부르기 of [새gh, 옛gh]) assert.equal(문지기.작업기록('o/r', 1, 부르기), '2026-12-24T10:11:24.5Z   ✗ 시험이 깨졌다: a\n');
});

test('쓰는 법: 명령마다 받는 것만 받고, 쓰지 않을 인자는 조용히 넘기지 않는다', () => {
  assert.deepEqual(문지기.인자읽기(['올리기', '--이름', 'a', '--기다림']), { 명령: '올리기', 말: [], 이름: 'a', 기다림: true });
  assert.deepEqual(문지기.인자읽기(['검사', '안전', '--바탕', 'x']), { 명령: '검사', 말: ['안전'], 바탕: 'x' });
  for (const [인자, 글] of [
    [[], /^쓰는 법/], [['올려'], /^모르는 명령: 올려/], [['toString'], /^모르는 명령/], [['올리기', 'a.js'], /쓰지 않는 말이다: a\.js/],
    [['보기', '--기다림'], /쓰지 않는 인자다: --기다림/], [['올리기', '-m', 'x'], /쓰지 않는 인자다: -m/], [['올리기', '--이름'], /뒤에 값을 준다/],
  ]) assert.throws(() => 문지기.인자읽기(인자), (e) => e.코드 === 2 && 글.test(e.message), 인자.join(' '));
});

test('핵심 화면: 폴더와 시나리오가 실제로 있고, 화면에 닿는 변경에만 연다', async () => {
  const { 대상주소 } = await import('../tools/체험스모크.mjs');
  for (const x of 문지기.화면들) {
    assert.ok(fs.existsSync(path.join(뿌리, x.폴더, 'index.html')), `${x.이름}: ${x.폴더}/index.html`);
    // AI 강의는 홈과 같은 폴더의 안쪽 쪽이라, 폴더가 놓이는 곳은 그 앞이다
    if (x.대상) assert.ok(x.대상 === 'shift-lectures' ? 대상주소[x.대상].startsWith(`https://synk.im${x.곳}`) : 대상주소[x.대상] === `https://synk.im${x.곳}`, `${x.이름}: ${x.대상} ${x.곳}`);
  }
  // 홈 폴더의 shared.js를 지우면 다른 화면의 /shared.js도 없는 것이다. 살아 있는 synk.im에서 채워 주면 깨진 줄 모른다
  const [홈, , , 핏] = 문지기.화면들;
  assert.deepEqual(문지기.지운주소(핏, [`${홈.폴더}/shared.js`, `${핏.폴더}/old.css`, 'docs/x.md']), ['/shared.js', '/studio/fit/old.css', '/old.css']);
  assert.deepEqual(문지기.지운주소(홈, [`${홈.폴더}/shared.js`, `${핏.폴더}/old.css`]), ['/shared.js', '/studio/fit/old.css']);
  assert.equal(문지기.화면에닿나(['experiences/studio-fit/app.js']), true);
  assert.equal(문지기.화면에닿나(['experiences/path-app/study-data.mjs']), true, '유학 비용 점검이 읽는 자료');
  for (const x of 문지기.화면들.filter((v) => v.준비)) for (const p of [`${x.폴더}/${x.준비.대본}`, ...x.준비.읽는것]) assert.ok(fs.existsSync(path.join(뿌리, p)), p);
  assert.equal(문지기.화면에닿나(['experiences/studio-fit/README.md', 'tools/작업표.js', 'docs/x.html']), false);
});

test('핵심 화면 견주기: 전부터 있던 결함만 봐주고, 옛 결함 뒤에 숨은 새 결함과 끝까지 못 연 화면은 막는다', () => {
  const 결과 = (...결함) => 문지기.결함열쇠({ 결과들: [{ 뷰포트: 'mobile', 결함: 결함.map(([종류, 글]) => ({ 종류, 글 })) }] });
  const 옛 = 결과(['넘침', '문서가 12px 넘친다'], ['네트워크', '404 script http://127.0.0.1:50123/a.js']);
  const 화면 = (이름, 결함) => ({ 이름, 결함 });
  const r = 문지기.화면견주기(
    [화면('그대로', 결과(['네트워크', '404 script http://127.0.0.1:61000/a.js'])), 화면('새 결함', 결과(['넘침', '문서가 12px 넘친다'], ['런타임', 'x is not defined'])), 화면('못 엶', null), 화면('바탕에 없음', 옛)],
    [화면('그대로', 옛), 화면('새 결함', 옛), 화면('못 엶', 옛)]);
  assert.deepEqual([r.막음.map((x) => x.이름), r.전부터.map((x) => x.이름)], [['새 결함', '못 엶', '바탕에 없음'], ['그대로']]);
  // 이름의 숫자만 다른 파일과, 하나였다가 둘이 된 같은 결함은 새 결함이다
  const 빠짐 = (n) => ['네트워크', `404 script http://127.0.0.1:50123/vendor${n}.js`];
  const v = 문지기.화면견주기([화면('다른 파일', 결과(빠짐(2))), 화면('하나 더', 결과(빠짐(1), 빠짐(1)))], [화면('다른 파일', 결과(빠짐(1))), 화면('하나 더', 결과(빠짐(1)))]);
  assert.deepEqual([v.막음.length, v.전부터.length], [2, 0]);
});

test('문지기 워크플로: 도구에 있는 명령만 부르고, 확인하는 도구는 늘 master 것이며, 세 확인이 모두 통과해야 합친다', () => {
  const 글 = 읽기('.github/workflows/gate.yml');
  const 부른 = [...글.matchAll(/node (?:\.\.\/synk-gate\/)?tools\/문지기\.js (\S+)(?: (안전|코드|화면|넓게))?/g)].map((m) => [m[1], m[2]].filter(Boolean).join(' '));
  assert.deepEqual([...new Set(부른)].sort(), ['검사 안전', '검사 코드', '검사 화면', '계획', '파이썬목록', '펼치기', '펼치기 넓게', '펼치기 화면', '합치기', '화면필요'].sort());
  assert.doesNotMatch(글, /^ {2}(?:push|pull_request|schedule):/m);
  const 작업 = Object.fromEntries([...글.split(/^jobs:\n/m)[1].matchAll(/^ {2}(\w+):\n((?: {4}.*\n|\n)+)/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(작업), ['safety', 'code', 'screens', 'merge']);
  for (const [이름, 몸] of Object.entries(작업)) {
    const 받는것 = [...몸.matchAll(/^ {10}ref: \$\{\{ (\S+) \}\}$/gm)].map((m) => m[1]);
    const 두벌 = ['code', 'screens'].includes(이름); // 확인할 커밋의 파일이 있어야 도는 작업. 이때도 도구는 따로 받은 master 것을 쓴다
    assert.deepEqual(받는것, 두벌 ? ['github.sha', 'inputs.head'] : ['github.sha'], 이름);
    assert.equal(/node tools\/문지기\.js/.test(몸), !두벌, `${이름}: 확인할 커밋이 고친 도구로 그 커밋을 재지 않는다`);
    assert.equal(/contents: write/.test(몸), 이름 === 'merge', `${이름}: 쓰기 권한은 확인할 커밋의 코드를 돌리지 않는 합치기에만 있다`);
    // 같은 가지에서 다시 보내면 옛 확인만 멈춘다. 합치기를 도중에 끊으면 master만 움직이고 이어서 돌 전체 시험은 못 부른다
    assert.match(몸, new RegExp(`^ {4}concurrency:\\n {6}group: gate-${이름}-\\$\\{\\{ inputs\\.name \\}\\}${이름 === 'code' ? '-\\$\\{\\{ matrix\\.part \\}\\}' : ''}\\n {6}cancel-in-progress: ${이름 !== 'merge'}$`, 'm'), 이름);
  }
  assert.doesNotMatch(글, /^concurrency:/m);
  // 대의 수가 세 자리(목록, 이름, --몫)에서 같아야 빠지는 시험이 없다
  const 대들 = JSON.parse(/^ {8}part: (\[.+\])$/m.exec(작업.code)[1]);
  assert.deepEqual([대들, 작업.code.match(/matrix\.part \}\}\/\d/g)], [대들.map((_, i) => i + 1), Array(2).fill(`matrix.part }}/${대들.length}`)]);
  assert.ok(Number(/^ {4}timeout-minutes: (\d+)$/m.exec(작업.code)[1]) >= 문지기.시험한도초 / 60 + 15, '깔기와 다시 보는 시간이 남아야 까닭을 말하고 끝난다');
  assert.match(작업.merge, /^ {4}needs: \[safety, code, screens\]$/m);
  // 조건식을 글로 찾지 않고 계산해 본다. && 하나가 ||로 바뀌어도 글은 그대로 들어 있다
  const 합치나 = new Function('inputs', 'github', 'needs', `return ${/^ {4}if: \$\{\{ (.+) \}\}$/m.exec(작업.merge)[1].replaceAll('==', '===')};`);
  const 물음 = (바꿈 = {}, ref = 'refs/heads/master', merge = true) => Boolean(합치나({ merge }, { ref }, Object.fromEntries(['safety', 'code', 'screens'].map((x) => [x, { result: 바꿈[x] || 'success' }]))));
  assert.equal(물음(), true);
  assert.equal(물음({}, 'refs/heads/master', false), false, '확인만 하라고 했다');
  assert.equal(물음({}, 'refs/heads/claude/gate-fix'), false, '다른 가지의 도구로 확인한 것은 합치지 않는다');
  for (const x of ['safety', 'code', 'screens']) for (const 끝 of ['failure', 'cancelled', 'skipped']) assert.equal(물음({ [x]: 끝 }), false, `${x} ${끝}`);
  // 확인할 커밋이 스스로 고친 설치 대본을 돌리거나, 설치 걸음이 도구를 바꿔 놓은 채 판정하지 않는다
  assert.doesNotMatch(글, /bash tools\//);
  assert.match(작업.code, /git -C \.\.\/synk-gate diff --quiet \|\|[^\n]*exit 1; \}\n {10}node \.\.\/synk-gate\/tools\/문지기\.js 검사 코드/);
  // GitHub 시험이 쓰는 파이썬 꾸러미는 syntax-check.yml에서 읽는다. 그 꼴이 바뀌면 여기서 먼저 드러난다
  const 목록 = 문지기.파이썬목록(읽기('.github/workflows/syntax-check.yml'));
  assert.ok(목록.some((l) => l.startsWith('numpy==')) && 목록.length >= 3);
  assert.throws(() => 문지기.파이썬목록('name: x\n'), /못 찾았다/);
});

/** 환경 변수를 이 시험 동안만 바꾼다. 값을 안 주면 지운다. */
function 환경(t, 이름, 값) {
  const 옛 = process.env[이름];
  if (값 === undefined) delete process.env[이름]; else process.env[이름] = 값;
  t.after(() => { if (옛 === undefined) delete process.env[이름]; else process.env[이름] = 옛; });
}
const 앞환경 = (t) => 환경(t, 'GITHUB_REPOSITORY', 'test/repo');
/** 부른 인자를 적어 두고, 실행 목록을 물으면 방금 부른 실행이 보이는 것처럼 답한다. */
function 가짜(부름) {
  return (인자) => {
    if (인자.includes('.permissions.push')) return { ok: true, 상태: 200, out: 'true\n' };
    부름.push(인자);
    const 입력 = (이름) => 부름.flat().find((x) => x.startsWith?.(`inputs[${이름}]=`))?.slice(이름.length + 9);
    return { ok: true, 상태: 200, out: JSON.stringify({ workflow_runs: 입력('title') ? [{ id: 1, display_title: `문지기 · ${입력('name')} · ${입력('title')}`, html_url: 'https://example.com/run' }] : [] }) };
  };
}
function 조용히(일) {
  const 옛 = console.log, 옛요약 = process.env.GITHUB_STEP_SUMMARY;
  console.log = () => {}; delete process.env.GITHUB_STEP_SUMMARY;
  const 되돌림 = () => { console.log = 옛; if (옛요약 !== undefined) process.env.GITHUB_STEP_SUMMARY = 옛요약; };
  let r;
  try { r = 일(); } catch (e) { 되돌림(); throw e; }
  if (r && typeof r.then === 'function') return r.finally(되돌림);
  되돌림();
  return r;
}
