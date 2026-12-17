'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const tools = path.resolve(__dirname, '../tools');
const py = ['-I', '-X', 'utf8'];
const 환경 = { ...process.env };
delete 환경.FAL_KEY;
const 옵션 = { encoding: 'utf8', env: 환경, timeout: 60000 };
const 사용 = spawnSync('python', [...py, '-c', 'import sys'], 옵션).status === 0;
const 시험 = (이름, fn) => test(이름, { skip: !사용 && 'Python 없음' }, fn);

function 편짓기(t, n = 1) {
  const 편 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-happywan-'));
  t.after(() => fs.rmSync(편, { recursive: true, force: true }));
  const pack = path.join(편, '꾸러미');
  const rows = Array.from({ length: n }, (_, i) => {
    const id = 'C' + (i + 1);
    const dir = path.join(pack, id);
    fs.mkdirSync(dir, { recursive: true });
    const 파일 = ['0_ref.jpeg', '2_끝.png', '1_시작.webp'];
    for (const name of 파일) fs.writeFileSync(path.join(dir, name), id + name);
    fs.writeFileSync(path.join(dir, '지시문.txt'), '@이미지 1 is the exact first frame of this video.\nONE SINGLE CONTINUOUS SHOT.\nACTION: Wind blows across a field of grass.\nSOUND: No sound.');
    return { 순서: i + 1, id, 폴더: id, 길이: 3.1, 파일, 소리: false, 비율: '9:16' };
  });
  const 저장 = () => fs.writeFileSync(path.join(pack, '_순서.json'), JSON.stringify(rows));
  저장();
  const cli = (...args) => spawnSync('python', [...py, path.join(tools, '해피완내기.py'), pack, '--json', '--키파일', path.join(편, '없음'), ...args], 옵션);
  return { 편, pack, rows, 저장, cli };
}

function 검증(코드, 편 = '') {
  const r = spawnSync('python', [...py, '-c', [
    'import sys, os, json, hashlib, socket, urllib.request',
    'from pathlib import Path',
    'from unittest.mock import patch, Mock',
    'sys.path.insert(0,sys.argv[1])',
    'import 해피완내기 as h',
    'from unittest import TestCase',
    '거절 = TestCase().assertRaises',
    'root = Path(sys.argv[2])',
    'pack, out = root/"꾸러미", root/"받음"',
    코드,
  ].join('\n'), tools, 편], 옵션);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.doesNotMatch(r.stderr + r.stdout, /TEST-FAL-SECRET/);
}

시험('입력의 초, 그림 번호, 길이, 오디오 선택과 순서가 있는 요청 지문', () => {
  검증(String.raw`
assert h.build_happywan_prompt("@이미지 1, Image 2", 2) == "Image 1, Image 2"
assert h.build_happywan_prompt("@오디오 1", 1, True, 1) == "Audio 1"
for prompt, count in [("",1), ("x"*4001,1), ("@이미지 3",2), ("Image 0",1), ("Image 2",1), ("x",0), ("x",51), ("@오디오",1)]:
    거절(h.ToolError, h.build_happywan_prompt, prompt, count)
assert len(h.build_happywan_prompt("x"*4000,50)) == 4000
for bad in [True, 0, 1, 45.01, "5", float("nan"), float("inf")]:
    거절(h.ToolError, h.check_duration, bad)
assert [h.check_duration(d) for d in (2, 3.0000001, 3.1, 45)] == [2,3,4,45]
assert [h.resolve_audio_flag("자동", b) for b in ({},{"소리":False},{"소리":0},{"소리":"끔"})] == [True,False,True,True]
assert h.resolve_audio_flag("켬", {"소리":False}) and not h.resolve_audio_flag("끔", {})
fields = dict(prompt="한글",duration=5,resolution="720p",aspect_ratio="9:16",audio=True,reference_shas=["a","b"])
fp = h.happywan_request_print(**fields)
assert fp == hashlib.sha256(json.dumps(fields, ensure_ascii=False, sort_keys=True, separators=(",",":")).encode()).hexdigest()
for k, v in dict(prompt="새 글",duration=6,resolution="480p",aspect_ratio="3:4",audio=False,reference_shas=["b","a"]).items():
    assert fp != h.happywan_request_print(**{**fields,k:v})
`);
});

시험('큐의 출처, 키 없는 CDN, 리다이렉트와 DNS 재조회 차단', () => {
  검증(String.raw`
good = "https://queue.fal.run/result"
cdn = "https://cdn.example/file"
assert h.queue_url(good) == good
for bad in [cdn, "https://queue.fal.run.bad/x","http://queue.fal.run/x","https://queue.fal.run@evil.org/x","https://queue.fal.run:8443/x"]:
    거절(h.ToolError,h.queue_url,bad)
for bad in ["http://cdn.example","file:///tmp/file","https://localhost","https://169.254.169.254/a","https://127.0.0.1","https://[::1]","https://[::ffff:127.0.0.1]","https://10.1.0.2","https://172.16.0.1","https://192.168.0.1","https://127.1","https://2130706433"]:
    거절(h.ToolError,h.validate_download_url,bad)
redirect = h.SafeRedirect()
for url, headers, target in [(good,{"Authorization":"Key hidden"},cdn),(cdn,{},"http://cdn.example"),(cdn,{},"https://10.0.0.1")]:
    req = urllib.request.Request(url, headers=headers)
    거절(h.ToolError, redirect.redirect_request, req, None,302,"",{},target)
assert redirect.redirect_request(urllib.request.Request(cdn),None,302,"",{},cdn+"2").full_url == cdn+"2"
record = lambda ip: (socket.AF_INET,socket.SOCK_STREAM,6,"",(ip,443))
public, private = record("8.8.8.8"), record("192.168.1.1")
with patch.object(socket,"getaddrinfo",side_effect=[[public],[private],[public,private]]) as dns, patch.object(socket,"socket") as sock:
    h.connect_public(("example.org",443),10)
    assert dns.call_count == 1
    sock.return_value.connect.assert_called_once_with(("8.8.8.8",443))
    for _ in range(2): 거절(h.ToolError,h.connect_public,("example.org",443),10)
    assert sock.call_count == 1
with patch.object(urllib.request.OpenerDirector,"open") as op:
    거절(h.ToolError,h.send,"GET",cdn,key="hidden")
    op.assert_not_called()
    h.send("GET",cdn)
    assert not op.call_args.args[0].has_header("Authorization")
`);
});

시험('실제 미리 보기와 실행은 키를 읽기 전에 지시문, 입력 범위와 외부 음성을 검사한다', t => {
  const { 편, pack, cli, rows, 저장 } = 편짓기(t);
  const r = cli();
  assert.equal(r.status, 0, r.stderr);
  const 미리 = JSON.parse(r.stdout);
  assert.ok(미리.dryRun);
  assert.equal(미리.판[0].duration, 4);
  assert.equal(미리.판[0].audio, false);
  assert.equal(cli('--해상도', '4k').status, 2);
  for (const opt of ['--받을곳', '--걸림무시', '--컷표', '--첫컷건너뜀', '--키파일']) {
    for (const 값 of ['', '   ']) {
      const 오류 = cli(opt + '=' + 값);
      assert.equal(오류.status, 2, 오류.stderr);
      assert.ok(오류.stderr.includes(opt + ' 값을 입력하세요.'));
    }
  }
  rows[0].비율 = '7:3';
  저장();
  assert.match(cli('--실행').stderr, /비율/);
  rows[0].비율 = '4:5';
  저장();
  const 소리 = path.join(pack, 'C1', 'actor.wav');
  fs.writeFileSync(소리, 'audio');
  assert.match(cli('--실행', '--소리', '끔').stderr, /오디오참조허용/);
  assert.equal(cli('--오디오참조허용').status, 0);
  fs.unlinkSync(소리);
  fs.writeFileSync(path.join(pack, 'C1', '지시문.txt'), 'A woman stands still, frozen, motionless.');
  for (const args of [[], ['--실행']]) {
    const fail = cli(...args);
    assert.equal(fail.status, 1);
    assert.match(fail.stderr, /지시문 걸림/);
    assert.doesNotMatch(fail.stderr, /FAL_KEY/);
  }
  assert.equal(JSON.parse(cli('--걸림무시', 'C1: 시험').stdout).판[0].걸림무시, '시험');
  assert.ok(!fs.existsSync(path.join(편, '받음')));
});

시험('광고 세 판에 굽기 전 관문과 지시문 검수 결과가 없으면 제출 전에 멈춘다', t => {
  const { 편, rows, cli } = 편짓기(t, 3);
  fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify({
    틀: 2, 편: { 분야: '광고', 이름: '테스트', 경계확인: '필수', 만든날: '2026-12-17' }, 컨셉: '감동',
    장면: { 들판: { 장소: 'Field', 빛: 'Daylight.' } }, 인물: {}, 소품: {},
    detail: rows.map(({ id }, i) => ({ cut: id, t: i * 3, dur: 3, 장면: '들판', 인물: [], 구도: '풍경' })),
  }));
  for (const args of [[], ['--실행', '--첫컷건너뜀', '12-17 시험']]) {
    const r = cli(...args);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /굽기 전 검수가 보지 않은 컷/, r.stderr);
    assert.match(r.stderr, /지시문 검수/);
    assert.doesNotMatch(r.stderr, /FAL_KEY/);
  }
  assert.ok(!fs.existsSync(path.join(편, '받음')));
});

const 모의 = String.raw`
import io, 크레딧내기, 첫컷검사
secret = "TEST-FAL-SECRET"
os.environ["FAL_KEY"] = secret
keyfile = root / "키파일"
keyfile.write_text("NOT-THIS-ONE")
base = [str(pack),"--키파일",str(keyfile),"--실행","--json"]
skip = ["--첫컷건너뜀","12-17 모의 시험"]
jobs, receipts = out / h.JOBS, out / h.RECEIPTS
read = lambda p: json.loads(p.read_text(encoding="utf-8"))
current = lambda: list(read(jobs).values())[-1]
events = []
movie = b"0000ftypMOCK"
post_count = 0
upload_change = False
drop = False
http_error = None
bad_video = False
def transport(self, req, **kwargs):
    global post_count
    url, method = req.full_url, req.get_method()
    auth = req.get_header("Authorization")
    assert auth == ("Key "+secret if url.startswith("https://queue.fal.run/") or url == h.FAL_UPLOAD_URL else None)
    def reply(value):
        return io.BytesIO(json.dumps(value).encode())
    if url == h.FAL_UPLOAD_URL:
        events.append("ticket")
        assert method == "POST"
        name = json.loads(req.data)["file_name"]
        return reply(dict(upload_url="https://cdn.example/upload/"+name, file_url="https://cdn.example/ref/"+name))
    if method == "PUT":
        events.append(req.data.decode())
        if upload_change: (pack/"C1"/"1_시작.webp").write_bytes(b"changed")
        return io.BytesIO()
    if method == "POST":
        assert url == h.HAPPYWAN_URL and current()["state"] == "submitting"
        fields = json.loads(req.data)
        assert fields["prompt"].startswith("Image 1") and fields["audio"] is False
        assert len(fields["reference_image_urls"]) == 3 and fields["duration"] == 4
        post_count += 1
        events.append("pay")
        if http_error: raise urllib.error.HTTPError(url, http_error, secret, {}, None)
        if drop: raise OSError(secret)
        return reply(dict(request_id="request_"+str(post_count)))
    if url.endswith("/status"):
        assert any(r["state"] in ("submitted","done") and r["request_id"] == url.split("/")[-2] for r in read(jobs).values())
        events.append("poll")
        return reply(dict(status="COMPLETED"))
    if url.startswith("https://queue.fal.run/"):
        events.append("result")
        return reply(dict(video=dict(url="https://localhost/x" if bad_video else "https://cdn.example/download")))
    assert url == "https://cdn.example/download"
    events.append("download")
    return io.BytesIO(movie)
h.urllib.request.OpenerDirector.open = transport
h.addresses = lambda *a: []
첫컷검사.기준읽기 = lambda *a: {"기준판":"abc","최근지적":[]}
h.받은뒤 = lambda *a: events.append("after")
h.첫판확인 = 크레딧내기.첫판확인 = lambda *a: events.append("first")
def execute(*extra):
    return h.execute(h.arguments(base+list(extra)))
`;

시험('모의 결제, 첫 판, 재개, 보정과 실패 시 원본 보존을 끝까지 확인한다', t => {
  const { 편 } = 편짓기(t);
  검증(모의 + String.raw`
with patch.object(h,"load_key",side_effect=AssertionError):
    assert h.execute(h.arguments([str(pack)]))["dryRun"] and not events
execute()
assert events == ["ticket","C11_시작.webp","ticket","C12_끝.png","ticket","C10_ref.jpeg","pay","poll","result","download","after","first"],events
assert (out/"C1.mp4").read_bytes() == movie and current()["state"] == "done"
row = next(iter(read(receipts).values()))
assert row["길"] == "해피완내기" and row["모델"] == "fal happy-wan prime" and row["소리"] is False
assert row["소스"] == h.판소스(str(pack),h.boards(str(pack))[0])
assert row["판"] == "C1" and row["파일"] == "C1.mp4" and row["화질"] == "720p"
execute(*skip)
assert post_count == 1 and events.count("download") == 1
# 접수 뒤 받기 전에 끊긴 경우. 기존 파일은 보존하고 접수 번호로 다시 받는다.
saved = read(jobs)
job = next(iter(saved.values()))
job["state"] = "submitted"
jobs.write_text(json.dumps(saved))
receipts.write_text("{}")
events.clear()
execute(*skip)
assert events == ["poll","result","download","after"] and post_count == 1
assert (out/"C1__2.mp4").is_file()
def smooth(cmd, **kw):
    assert cmd[1:3] == ["-X","utf8"] and cmd[3].endswith("해피완60fps.py") and cmd[4]=="smooth"
    assert Path(cmd[5]).read_bytes()==movie and cmd[7:]==["--모드","cinema24","--크기","1080x1920","--검증"]
    assert "FAL_KEY" not in kw["env"]
    Path(cmd[6]).write_bytes(b"corrected")
    return Mock(returncode=0)
with patch.object(h.subprocess,"run",side_effect=smooth):
    execute(*skip,"--보정","cinema24")
assert post_count == 1 and (out/"C1__3_raw.mp4").read_bytes()==movie and (out/"C1__3.mp4").read_bytes()==b"corrected"
assert {r["파일"] for r in read(receipts).values()} == {"C1__2.mp4","C1__3.mp4"}
assert execute(*skip)["파일"] == {"C1":"C1__2.mp4"}
with patch.object(h.subprocess,"run",return_value=Mock(returncode=1)):
    거절(h.ToolError,execute,"C1",*skip,"--다시제출","--보정","60fps")
assert post_count == 2 and (out/"C1__4_raw.mp4").read_bytes()==movie and not (out/"C1__4.mp4").exists()
assert all(secret not in p.read_text(encoding="utf-8") for p in (jobs,receipts))
`, 편);
});

시험('제출 중 연결이 끊기면 중복 잠금, 접수 URL과 영상 주소가 잘못되면 재결제나 파일 쓰기 차단', t => {
  const { 편 } = 편짓기(t);
  검증(모의 + String.raw`
drop = True
assert h.main(base+skip) == 1
assert current()["state"] == "submitting" and not receipts.exists()
drop = False
old = jobs.read_bytes()
events.clear()
with patch.object(h,"load_key",side_effect=AssertionError):
    거절(h.ToolError,execute,*skip)
assert not events and old == jobs.read_bytes()
bad_video = True
거절(h.ToolError,execute,"C1",*skip,"--다시제출")
assert post_count == 2 and current()["state"] == "submitted" and not receipts.exists()
assert not list(out.glob("*.mp4"))
events.clear()
saved = read(jobs)
job = list(saved.values())[-1]
job["response_url"]="https://not-fal.example/x"
jobs.write_text(json.dumps(saved))
with patch.object(h,"load_key",side_effect=AssertionError):
    거절(h.ToolError,execute,*skip)
assert not events
`, 편);
});

시험('검수 직후와 업로드 도중 파일이 달라지면 제출 및 장부 기록 중단', t => {
  const { 편 } = 편짓기(t);
  검증(모의 + String.raw`
real = h.굽기전
txt = pack/"C1"/"지시문.txt"
old = txt.read_bytes()
def swap(*args):
    value = real(*args)
    txt.write_text("changed")
    return value
with patch.object(h,"굽기전",side_effect=swap), patch.object(h,"load_key",side_effect=AssertionError):
    거절(h.ToolError,execute,*skip)
assert not events
txt.write_bytes(old)
upload_change = True
거절(h.ToolError,execute,*skip)
assert post_count == 0 and not jobs.exists() and not receipts.exists() and not list(out.glob("*.mp4"))
`, 편);
});

시험('첫 컷만 먼저 내고, 동시 제출에서도 같은 지문은 한 번만 결제한다', t => {
  const { 편, pack } = 편짓기(t, 3);
  fs.cpSync(path.join(pack, 'C2'), path.join(pack, 'C3'), { recursive: true });
  검증(모의 + String.raw`
거절(SystemExit,execute,"C2")
assert not events
assert execute()["파일"] == {"C1":"C1.mp4"}
assert post_count == 1 and events[-1]=="first"
events.clear()
files = execute()["파일"]
assert events[0]=="first" and post_count==2 and len(read(jobs))==2 and len(read(receipts))==3
assert files["C2"]=="C2.mp4" and files["C3"]=="C3.mp4"
with h.첫판잠금(out):
    거절(SystemExit,execute,"C2",*skip,"--다시제출")
assert post_count==2
`, 편);
});

시험('전체 재제출은 키 조회 전에 거절하고 잠긴 C2만 지정해 복구한다', t => {
  const { 편, cli } = 편짓기(t, 2);
  const 거절 = cli('--실행', '--다시제출');
  assert.equal(거절.status, 2, 거절.stderr);
  assert.match(거절.stderr, /--다시제출은 잠긴 판 id를 직접 지정해야 합니다.*<판 id> --실행 --다시제출/);
  검증(모의 + String.raw`
with patch.object(h,"load_key",side_effect=AssertionError):
    거절(h.ToolError,execute,"--다시제출")
assert not events and not jobs.exists()
execute("C1",*skip)
first = current()
drop = True
거절(h.ToolError,execute,"C2",*skip)
assert current()["판"] == "C2" and current()["state"] == "submitting"
drop = False
events.clear()
with patch.object(h,"load_key",side_effect=AssertionError):
    with 거절(h.ToolError) as err: execute()
    assert "C2: submitting" in str(err.exception) and "<꾸러미> C2 --실행 --다시제출" in str(err.exception)
assert not events and post_count == 2
assert execute("C2","--다시제출")["파일"] == {"C2":"C2.mp4"}
assert post_count == 3 and current()["판"] == "C2"
assert list(read(jobs).values())[0] == first and not (out/"C1__2.mp4").exists()
execute("C1","C2",*skip)
execute(*skip,"--해상도","480p")
assert post_count == 3 and len(read(receipts)) == 2
`, 편);
});

시험('완료 판의 해상도가 바뀌면 전체 실행은 알리고 직접 지정은 다시제출 전까지 막는다', t => {
  const { 편 } = 편짓기(t);
  검증(모의 + String.raw`
from contextlib import redirect_stdout, redirect_stderr
execute()
first = current()
events.clear()
changed = ["--해상도", "480p", "--실행"]
notice = "건너뜀 C1: 이미 완료 기록/결과 파일 있음 (바뀐 요청으로 새로 내려면 <꾸러미> C1 --실행 --다시제출)"
error = "C1: 기존 완료 기록과 현재 요청이 다릅니다. 새로 결제해 다시 내려면: python -X utf8 tools/해피완내기.py <꾸러미> C1 --실행 --다시제출"
with patch.object(h, "load_key", side_effect=AssertionError):
    for exists in (True, False):
        if not exists: (out/"C1.mp4").unlink()
        with redirect_stdout(io.StringIO()) as stdout:
            assert h.main([str(pack), *changed]) == 0
        assert notice in stdout.getvalue().splitlines(), stdout.getvalue()
        with 거절(h.ToolError) as err: execute("C1", *changed)
        assert str(err.exception) == error
    with redirect_stderr(io.StringIO()) as stderr:
        assert h.main([str(pack), "C1", *changed]) == 1
    assert error in stderr.getvalue()
    with redirect_stdout(io.StringIO()) as stdout, redirect_stderr(io.StringIO()) as stderr:
        assert h.main([str(pack), *changed, "--json"]) == 0
    assert json.loads(stdout.getvalue())["파일"] == {} and notice in stderr.getvalue()
assert not events and post_count == 1 and current() == first
(out/"C1.mp4").write_bytes(b"existing")
assert execute("C1", *changed, "--다시제출")["파일"] == {"C1":"C1__2.mp4"}
assert (out/"C1.mp4").read_bytes() == b"existing" and (out/"C1__2.mp4").read_bytes() == movie
assert post_count == 2 and current()["state"] == "done" and current()["request_print"] != first["request_print"]
`, 편);
});

시험('접수 번호 없는 완료 기록과 장부 없이 남은 결과도 전체 실행에서 다시 결제하지 않는다', t => {
  const { 편 } = 편짓기(t, 2);
  검증(모의 + String.raw`
execute("C1",*skip)
saved = read(jobs)
first = next(iter(saved.values()))
first["state"] = "completed"
del first["request_id"]
jobs.write_text(json.dumps(saved))
(out/"C2__2.mp4").write_bytes(movie)
events.clear()
with patch.object(h,"load_key",side_effect=AssertionError):
    execute(*skip)
    execute("C1",*skip)
    (out/"C1.mp4").unlink()
    거절(h.ToolError,execute,"C1","C2",*skip,"--해상도","480p")
assert not events and read(jobs) == saved and post_count == 1
`, 편);
});

시험('명확한 422 거절은 다음 실행에서 재시도하고 408, 429, 500은 잠금을 유지한다', t => {
  const { 편 } = 편짓기(t);
  검증(모의 + String.raw`
http_error = 422
거절(h.ToolError,execute,*skip)
assert current()["state"] == "failed" and current()["error"] == "HTTP 422"
http_error = None
execute(*skip)
assert post_count == 2 and current()["state"] == "done"
for http_error in (408,429,500):
    거절(h.ToolError,execute,"C1",*skip,"--다시제출")
    assert current()["state"] == "submitting"
    events.clear()
    with patch.object(h,"load_key",side_effect=AssertionError):
        거절(h.ToolError,execute,*skip)
    assert not events
assert post_count == 5
`, 편);
});

시험('서로 다른 두 판을 동시에 접수해도 양쪽 장부에 두 판이 모두 남는다', t => {
  const { 편 } = 편짓기(t, 2);
  검증(모의 + String.raw`
import threading
both = threading.Barrier(2,timeout=10)
def together(self, req, **kwargs):
    if req.full_url == h.HAPPYWAN_URL:
        both.wait()
        rows = list(read(jobs).values())
        assert len(rows)==2 and all(r["state"]=="submitting" for r in rows)
        both.wait()
        return io.BytesIO(json.dumps({"request_id":str(threading.get_ident())}).encode())
    return transport(self,req,**kwargs)
h.urllib.request.OpenerDirector.open = together
assert set(execute(*skip,"--동시","2")["파일"]) == {"C1","C2"}
assert len({r["request_id"] for r in read(jobs).values() if r["state"]=="done"}) == 2
assert {r["파일"] for r in read(receipts).values()} == {"C1.mp4","C2.mp4"}
`, 편);
});
