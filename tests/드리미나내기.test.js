const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { homedir, tmpdir } = require('node:os');
const path = require('node:path');

const 도구 = path.resolve(__dirname, '../docs/마케팅/PULSE_포트폴리오_제작준비_20261012/시댄스무제한/');

function 시험(code) {
  const home = mkdtempSync(path.join(tmpdir(), 'dreamina-test-'));
  try {
    const options = {
      encoding: 'utf8',
      env: { ...process.env, HOME: home, USERPROFILE: home },
      input: `
import json, sys
from pathlib import Path
from unittest.mock import Mock

def offline(event, args):
    if event in ("subprocess.Popen", "os.system", "socket.connect", "socket.getaddrinfo"):
        raise AssertionError(event)

sys.addaudithook(offline)
sys.path.insert(0, sys.argv[1])
import 드리미나내기 as d
d.cli = Mock(side_effect=AssertionError("실제 CLI 호출 금지"))
d.balance = Mock(return_value=99999)

def 거부(fn, *args):
    try:
        fn(*args)
    except SystemExit as exc:
        return str(exc)
    raise AssertionError(f"{fn.__name__}에서 거부하지 않음: {args}")

${code}
`,
    };
    const args = ['-I', '-B', '-X', 'utf8', '-', 도구];
    let result = spawnSync(process.env.SYNK_PYTHON || 'python', args, options);
    if (result.error?.code === 'ENOENT' && !process.env.SYNK_PYTHON) {
      const fallback = process.platform === 'win32'
        ? path.join(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe')
        : 'python3';
      result = spawnSync(fallback, args, options);
    }
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    return result.stdout;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

test('모델 별칭과 정식 ID를 구분하고 미등록 모델의 표기를 보존한다', () => {
  시험(`
assert (d.MODEL, d.RES) == ("seedance_2.5", "720p")
for model, aliases in {
    "seedance_2.6": ["seedance2.6"],
    "seedance_2.6_flash": ["seedance2.6_flash", "seedance2.6flash"],
    "seedance_2.5": ["seedance2.5"],
    "seedance_2.5_flash": ["seedance2.5_flash", "seedance2.5flash"],
    "seedance_2.5_draft": ["seedance2.5_draft", "seedance2.5draft"],
    "dreamina_happywan": ["happywan"],
    "dreamina_happywan_prime": ["happywan_prime", "happywanprime"],
}.items():
    for name in [model, *aliases]:
        assert d.normalize_model(name) == model, name
        assert d.normalize_model(f"  {name.upper()} ") == model, name
assert d.normalize_model(" Future_ID ") == "Future_ID"
assert d.normalize_resolution("Future_ID", " 8K ") == "8K"
d.validate_board_for_model("Future_ID", {"길이": 60}, [], [], [], [], [])
`);
});

test('해상도 대소문자를 모델별 CLI 표기로 맞춘다', () => {
  시험(`
for model in ("dreamina_happywan", "dreamina_happywan_prime"):
    for res in ("480p", "720p", "1080p"):
        assert d.normalize_resolution(model, f" {res} ") == res.upper()
assert d.normalize_resolution("seedance_2.6", " 4K ") == "4k"
assert d.normalize_resolution("seedance_2.6_flash", "720P") == "720p"
assert d.normalize_resolution("seedance_2.5_draft", "480P") == "480p"
`);
});

test('2.6의 480p에는 초안 대안을 안내하고 모델별 미지원 해상도를 거부한다', () => {
  시험(`
for model in ("seedance_2.6", "seedance_2.6_flash"):
    msg = 거부(d.normalize_resolution, model, "480p")
    assert "--모델 seedance_2.6_flash --해상도 720p" in msg and "초당 10크레딧" in msg
for model, res in [("seedance_2.6_flash", "4k"), ("seedance_2.5_draft", "720p"),
                   ("seedance_2.5_flash", "1080p"), ("dreamina_happywan_prime", "4K")]:
    msg = 거부(d.normalize_resolution, model, res)
    assert model in msg and res in msg
`);
});

test('길이 양 끝과 시작, 끝, 그림, 소리, 영상의 합계를 검사한다', () => {
  시험(`
def 검사(model, seconds, count):
    d.validate_board_for_model(model, {"id": "C1", "길이": seconds},
                               ["start"], ["end"], ["ref"] * (count - 4), ["audio"], ["video"])

for model, seconds, limit in [
    ("seedance_2.6", 30, 50), ("seedance_2.6_flash", 30, 20),
    ("seedance_2.5", 30, 50), ("seedance_2.5_flash", 30, 50), ("seedance_2.5_draft", 30, 50),
    ("dreamina_happywan", 45, 70), ("dreamina_happywan_prime", 45, 70),
]:
    검사(model, 4, limit)
    검사(model, seconds, limit)
    for n in (3, seconds + 1):
        assert f"{n}초" in 거부(검사, model, n, limit)
    msg = 거부(검사, model, seconds, limit + 1)
    assert f"{limit + 1}개" in msg and f"{limit}개" in msg
`);
});

test('숫자 범위에 0과 1이 들어가도 길이에 불리언을 허용하지 않는다', () => {
  시험(`
model = "seedance_2.5"
d.MODEL_SPECS[model] = d.MODEL_SPECS[model]._replace(min_sec=0)
for value in (True, False):
    assert f"{value}초" in 거부(d.validate_board_for_model, model, {"길이": value}, [], [], [], [], [])
`);
});

test('지원하는 모든 모델과 해상도에 실측 단가가 있고 계정별 단가가 우선한다', () => {
  시험(`
supported = {(res, model) for model, spec in d.MODEL_SPECS.items() for res in spec.resolutions}
assert d.PER_SEC_MODEL_DEFAULT.keys() == supported, d.PER_SEC_MODEL_DEFAULT.keys() ^ supported
for model, prices in {
    "seedance_2.6": {"720p": 37, "1080p": 91, "4k": 145},
    "seedance_2.6_flash": {"720p": 10, "1080p": 25},
    "seedance_2.5": {"480p": 17, "720p": 29, "1080p": 53, "4k": 145},
    "seedance_2.5_flash": {"480p": 8, "720p": 24},
    "seedance_2.5_draft": {"480p": 13},
    "dreamina_happywan": {"480P": 7, "720P": 15, "1080P": 29},
    "dreamina_happywan_prime": {"480P": 9, "720P": 20, "1080P": 40},
}.items():
    for res, price in prices.items():
        assert d.PER_SEC_MODEL_DEFAULT[res, model] == price, (res, model)
        assert d.PER_SEC_MODEL["unmet23", res, model] == price
        for profile in ("unmet23", "other"):
            assert d.credit_rate(profile, res, model) == price, (profile, res, model)
assert d.credit_rate("ultra", "720p", "seedance_2.5") == 19
assert d.credit_rate(None, "720p", "seedance_2.5") == 37
assert d.credit_rate("unmet23", "720p", "seedance_2.5") == 29
assert d.credit_rate("ultra", "480p", "seedance_2.5_flash") == 8
assert d.credit_rate(None, "720p", "seedance_2.5_flash") == 24
assert d.credit_rate("unmet23", "480p", "unknown") == 17
assert d.credit_rate("ultra", "720p", "unknown") == 19
d.PER_SEC_MODEL["other", "4k", "seedance_2.6"] = 151
assert d.credit_rate("other", "4k", "seedance_2.6") == 151
`);
});

test('m2v 견적은 올림하고 판별 상한을 우선한다', () => {
  시험(`
b = {"길이": 5}
assert d.PROFILE is None and d.PER_SEC == 37
assert d.판상한(b, "m2v") == 213
d.PER_SEC = 10
assert d.판상한(b) == d.판상한(b, "first_last_frame") == 50
assert d.판상한(b, "m2v") == 58
assert d.판상한({**b, "파일": ["동작.MP4"]}) == 58
for cap in (0, 42, 100):
    assert d.판상한({**b, "상한": cap}, "m2v") == cap
`);
});

const 꾸러미 = `
pack = Path.home() / "꾸러미"
out = Path.home() / "받음"
def 판(pid, seconds=5, refs=0):
    folder = pack / pid
    folder.mkdir(parents=True)
    files = ["1_시작.png"] + [f"ref{i}.png" for i in range(refs)]
    for name in files:
        (folder / name).write_bytes(b"fixture")
    (folder / "지시문.txt").write_text("@이미지 1 is the exact first frame of this video.\\nACTION: Waves roll toward the beach.", encoding="utf-8")
    return {"id": pid, "폴더": pid, "파일": files, "길이": seconds, "비율": "16:9"}

def 실행(boards, *args):
    (pack / "_순서.json").write_text(json.dumps(boards), encoding="utf-8")
    sys.argv = ["드리미나내기.py", str(pack), "--받을곳", str(out), "--캔버스", "offline", *args]
    d.main()
`;

test('미리 보기는 정규화한 모델과 해상도, 판별 견적과 합계를 출력한다', () => {
  const log = 시험(꾸러미 + `
boards = [판("C1"), 판("C2", refs=1)]
실행(boards, "--모델", "seedance2.6", "--해상도", "4K")
실행(boards, "--모델", "seedance2.6flash", "--계정", "unmet23")
d.cli.assert_not_called()
assert d.balance.call_count == 2
`);
  assert.match(log, /잔액 99999 · 칸 기본 · 모델 seedance_2\.6 · 4k · 받을곳/);
  assert.match(log, /낼 것 2판 · 10초 · 1559크레딧/);
  assert.match(log, /칸 unmet23 · 모델 seedance_2\.6_flash · 720p/);
  assert.match(log, /50크레딧 · first_last_frame/);
  assert.match(log, /58크레딧 · m2v/);
  assert.match(log, /낼 것 2판 · 10초 · 108크레딧/);
  assert.equal(log.match(/미리 보기만 했다/g)?.length, 2);
});

test('미리 보기에서 동작 참고 영상이 있고 상한이 빠진 판만 경고한다', () => {
  const log = 시험(꾸러미 + `
missing, capped, tagged, image = 판("C1"), 판("C2"), 판("C3"), 판("C4", refs=1)
for b in (missing, capped):
    b["파일"].append("동작.mp4")
    (pack / b["폴더"] / "동작.mp4").write_bytes(b"fixture")
capped["상한"] = 140
tagged["video"] = ["동작.mp4"]
실행([missing, capped, tagged, image])
d.cli.assert_not_called()
`);
  const warnings = log.split(/\r?\n/).filter(line => line.includes('동작 참고 영상이 들어 있어'));
  assert.deepEqual(warnings, ['C1', 'C3'].map(id =>
    `  ! ${id}: 동작 참고 영상이 들어 있어 15% 여유만으로 서버 견적에 모자랄 수 있다 — _순서.json에 "상한"을 명시한다`));
  assert.match(log, /C2\s+5초 16:9 · 140크레딧 · m2v/);
  assert.match(log, /미리 보기만 했다/);
});

test('미리 보기와 --실행 모두 잘못된 입력은 잔액 조회와 CLI 호출 전에 멈춘다', () => {
  시험(꾸러미 + `
good, long, many = 판("C1"), 판("C2", 31), 판("C3", refs=20)
for flags in ([], ["--실행"]):
    args = [*flags, "--모델", "seedance2.6_flash"]
    assert "--모델" in 거부(실행, [good], "--모델", *flags)
    assert "--해상도" in 거부(실행, [good], "--해상도", *flags)
    assert "480p" in 거부(실행, [good], *args, "--해상도", "480P")
    assert "31초" in 거부(실행, [good, long], *args)
    assert "21개" in 거부(실행, [good, many], *args)
d.balance.assert_not_called()
d.cli.assert_not_called()
`);
});

test('기본 모델에서도 m2v 여유분을 합계에 넣어 총 상한을 넘으면 제출을 막는다', () => {
  const log = 시험(꾸러미 + `
boards = [판("C1", refs=1)]
for flags, expected in [([], 213), (["--계정", "unmet23"], 167)]:
    msg = 거부(실행, boards, *flags, "--실행", "--첫컷건너뜀", "오프라인 시험", "--상한", str(expected - 1))
    assert f"견적 {expected}크레딧" in msg and f"상한 {expected - 1}" in msg
d.cli.assert_not_called()
`);
  assert.match(log, /모델 seedance_2\.5 · 720p/);
  assert.match(log, /낼 것 1판 · 5초 · 213크레딧/);
  assert.match(log, /낼 것 1판 · 5초 · 167크레딧/);
});

test('가짜 제출의 --credit-ceiling과 장부가 미리 보기 견적과 일치한다', () => {
  const log = 시험(꾸러미 + `
boards = [판("C1", refs=1)]
args = ["--모델", "happywan_prime", "--해상도", "480p"]
실행(boards, *args)
d.cli.assert_not_called()

def fake_cli(*args, **kwargs):
    if args[:2] == ("resource", "upload"):
        return {"data": {"resourceId": "image"}}
    if args[:3] == ("node", "create", "video"):
        return {"ok": True, "data": {"submission": {"submitId": "test", "state": "succeeded",
                "resources": [{"resourceId": "result", "state": "succeeded"}]}}}
    if args[:2] == ("resource", "download"):
        Path(args[args.index("-o") + 1]).write_bytes(b"fixture")
        return {"ok": True}
    raise AssertionError(args)

d.cli.side_effect = fake_cli
d.mark_score = Mock(return_value=0.0)
실행(boards, *args, "--실행", "--첫컷건너뜀", "오프라인 시험")
create, = [c.args for c in d.cli.call_args_list if c.args[:2] == ("node", "create")]
row = json.loads((out / "_드리미나.json").read_text(encoding="utf-8"))["test"]
for flag, key, value in [("--model", "모델", "dreamina_happywan_prime"), ("--resolution", "해상도", "480P"),
                         ("--mode", "모드", "m2v"), ("--credit-ceiling", "상한", 52)]:
    assert row[key] == value and create[create.index(flag) + 1] == str(value)
assert row["첫컷건너뜀"] == "오프라인 시험"
d.mark_score.assert_called_once()
`);
  assert.equal(log.match(/낼 것 1판 · 5초 · 52크레딧/g)?.length, 2);
});
