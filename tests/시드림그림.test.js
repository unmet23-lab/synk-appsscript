// 시드림 그림 도구 — 드리미나를 부르지 않는 --지시문만 판으로 참고 표기 바꾸기를 본다(11-19 유호님 「시드림을 고정하자」).
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 도구 = path.join(__dirname, '..', 'tools', '시드림그림.py');
const 파이썬 = process.platform === 'win32' ? 'python' : 'python3';

function 돌림(글, 참고수) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '시드림-'));
  const 파일 = path.join(폴더, '지시문.txt');
  fs.writeFileSync(파일, 글, 'utf8');
  const 참고 = Array.from({ length: 참고수 }, (_, k) => path.join(폴더, `r${k + 1}.jpg`));
  const r = spawnSync(파이썬, ['-I', '-X', 'utf8', 도구, '시험', 파일, '--밖', 폴더, '--지시문만', ...(참고.length ? ['--참고', ...참고] : [])], { encoding: 'utf8' });
  return r;
}

test('「Images 1 to 4」는 참고 넷의 표기로, 「Image 5」는 다섯째 표기로 바뀐다', () => {
  const r = 돌림('Images 1 to 4 are reference photos of Yuna. Recreate Image 5 exactly.', 5);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\[IMG1\], \[IMG2\], \[IMG3\] and \[IMG4\] are reference photos/);
  assert.match(r.stdout, /Recreate \[IMG5\] exactly/);
});

test('참고 그림보다 큰 번호를 부르면 굽지 않는다', () => {
  const r = 돌림('Images 1 to 4 are reference photos.', 2);
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /참고 그림 \[3, 4\]번을 부르는데 참고는 2장이다/);
});

test('참고 없는 지시문은 그대로 나온다', () => {
  const r = 돌림('A seaside promenade in late-afternoon sun.', 0);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'A seaside promenade in late-afternoon sun.');
});

test('편 전용 캔버스로 생성하고 같은 프로젝트에서 받는다', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '시드림-편전용-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 파일 = path.join(폴더, '지시문.txt');
  fs.writeFileSync(파일, 'An amber box on a desk.');
  const 명령 = `
import importlib.util, json, os, sys
도구, 폴더, 지시문 = sys.argv[1:]
정의 = importlib.util.spec_from_file_location("시드림그림", 도구)
모듈 = importlib.util.module_from_spec(정의)
정의.loader.exec_module(모듈)
부름 = []
def cli(계정, *args, **options):
    부름.append([계정, *args[:3], args[args.index("--project-id") + 1]])
    if args[:3] == ("node", "create", "image"):
        return {"data": {"node": {"nodeId": "n"}, "submission": {"resources": [{"resourceId": "r", "state": "succeeded"}]}}}
    if args[:3] == ("resource", "download", "r"):
        with open(args[args.index("-o") + 1], "wb") as output:
            output.write(b"fixture picture")
        return {"ok": True}
    raise AssertionError(args[:3])
모듈.cli = cli
sys.argv = [도구, "첫장", 지시문, "--밖", 폴더, "--장수", "1", "--캔버스", " this-job "]
assert 모듈.main() == 0
print(json.dumps(부름))
`;
  const 결과 = spawnSync(파이썬, ['-I', '-X', 'utf8', '-c', 명령, 도구, 폴더, 파일], {
    encoding: 'utf8', env: { ...process.env, HOME: 폴더, USERPROFILE: 폴더 }
  });
  assert.equal(결과.status, 0, 결과.stderr);
  assert.deepEqual(JSON.parse(결과.stdout.trim().split('\n').pop()), [
    ['unmet23', 'node', 'create', 'image', 'this-job'], ['unmet23', 'resource', 'download', 'r', 'this-job']
  ]);
  assert.equal(fs.readFileSync(path.join(폴더, '첫장_1.png'), 'utf8'), 'fixture picture');
});
