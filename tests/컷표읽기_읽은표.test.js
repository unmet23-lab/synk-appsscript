'use strict';
// 읽은 표(tools/lib/컷표읽기.py 열기 · 2026-11-29) — 네 도구(컷연속성검사 · 영상관문판 · 받은뒤검사 · 꾸러미만들기)가 사람 · 시작 그림 · 판 · 토막 · 창을 한 곳에서 받는다.
//   왜: 도구마다 따로 흉내 내 읽어 재는 그림(T28) · 검수자가 보는 그림 · 굽는 그림이 갈렸고, 11-20 GPT 검수가 T28 · T29에서 P1 일곱을 냈다
//   (영상감정앵글검사-20261120-다시2 GA2~GA5 · 영상타당성검사-20261120-다시1 GA5~GA8). 칸 하나씩 고치면 새 P1이 나와 설계 검토의 「둘째 변경」으로 고쳤다.
//   시험 번호는 설계 검토 기록(.tmp/검수/설계검토_컷연속성검사_칸읽기_20261120.md)의 「있어야 할 시험」 11~27이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 뿌리 = path.join(__dirname, '..');
const 도구 = path.join(뿌리, 'tools', '컷연속성검사.py');
const 틀경로 = path.join(뿌리, 'docs', '마케팅', '제작양식', '영상양식', '컷표_틀.json');
const 파이썬 = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import sys; print(sys.version_info[0])'], { encoding: 'utf8' }).status === 0;
const 그림라이브러리 = 파이썬 && spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import numpy, PIL, cv2'], { encoding: 'utf8' }).status === 0;
const 건너뜀 = { skip: !파이썬 && '파이썬 없음' };
const 이력끔 = { ...process.env, SYNK_검사이력: '끔' };
const 임시 = () => fs.mkdtempSync(path.join(os.tmpdir(), 'synk-read-'));

// m: 컷연속성검사 · k: 읽은 표 모듈. 얼굴 검출은 가짜다 — 그림 파일 이름 → (가로, 세로, 얼굴 상자들[원래 그림의 px]). 읽은 그림은 「읽힌」에 남는다
const 머리 = String.raw`
import sys, json, copy, os, importlib.util
from pathlib import Path
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("m", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
k = m.컷표읽기()
틀 = json.load(open(sys.argv[2], encoding="utf-8")); 편 = Path(sys.argv[3]) if len(sys.argv) > 3 else None
def 표(고침, 날짜="2026-11-29"):
    s = copy.deepcopy(틀); s["편"]["만든날"] = 날짜; c = {d["cut"]: d for d in s["detail"]}; 고침(c, s); return s
def 줄들(seq, 폴더=None, 그림폴더=None, 항목=None):
    r = m.결과(); m.표검사(m.장면실내채움(seq), r, 항목 or m.기본항목, 폴더=폴더, 그림폴더=그림폴더)
    return [(x["항목"], str(x["컷"]), x["등급"], x["글"]) for x in r.항목들]
class 그림판:
    def __init__(self, w, h, 이름, x=0, y=0):
        self.shape = (h, w, 3); self.이름 = 이름; self.x = x; self.y = y
    @property
    def data(self):
        return memoryview(repr((self.이름, self.shape, self.x, self.y, 얼굴표.get(self.이름))).encode())
    def __getitem__(self, 창):
        y, x = 창
        return 그림판(x.stop - x.start, y.stop - y.start, self.이름, self.x + x.start, self.y + y.start)
얼굴표 = {}; 읽힌 = []
def 가짜읽기(p): 읽힌.append(Path(p).name); w, h, _ = 얼굴표.get(Path(p).name, (720, 1280, [])); return 그림판(w, h, Path(p).name)
def 가짜상자들(rgb, 긴변=720, 소수=False):
    h, w = rgb.shape[:2]
    상자들 = []
    for x0, y0, x1, y1 in 얼굴표.get(rgb.이름, (0, 0, []))[2]:
        x0, y0 = max(0, x0 - rgb.x), max(0, y0 - rgb.y)
        x1, y1 = min(w, x1 - rgb.x), min(h, y1 - rgb.y)
        if x0 < x1 and y0 < y1: 상자들.append((x0, y0, x1, y1))
    return 상자들, rgb
m.그림읽기 = 가짜읽기; m.얼굴상자들 = 가짜상자들; m._얼굴검출기 = lambda: None
def 얼굴(seq, 폴더=None, 그림폴더=None):
    r = m.결과(); m.감정자리항목(seq, r, 그림폴더, 폴더)
    return [x for x in r.항목들 if x["항목"] == "얼굴"]
def 가운데얼굴(w, h, 폭, cx=None, cy=None):
    cx = w / 2 if cx is None else cx; cy = h / 2 if cy is None else cy
    return [cx - 폭 / 2, cy - 폭 / 2, cx + 폭 / 2, cy + 폭 / 2]
`;
function 파(본문, ...인자) { return 파환경(이력끔, 본문, ...인자); }
function 파환경(env, 본문, ...인자) {
  const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', 머리 + 본문, 도구, 틀경로, ...인자], { encoding: 'utf8', maxBuffer: 1 << 26, env });
  assert.equal(r.status, 0, r.stderr.slice(-3000));
  return JSON.parse(r.stdout);
}
// 시작 그림이 있는 편 폴더(파일 내용은 이름 — 고르기만 본다)
function 편폴더(이름들 = ['C1.png', 'C2.png', 'C2_승인.png', 'C3.png', 'C4.png']) {
  const dir = 임시(); const 편 = path.join(dir, '라면편'); fs.mkdirSync(path.join(편, '정지'), { recursive: true });   // 폴더 이름에 날짜가 없다 — 편 날짜는 「편.만든날」
  for (const n of 이름들) fs.writeFileSync(path.join(편, '정지', n), n);
  return 편;
}

test('11 · 12 · 13 사람 — 한 정의(인물 ∪ 그림인물 ∪ 끝그림인물)에서 T27 · 불변식 · T28이 같은 사람 수를 읽고, 앞선 편은 불변식만 주의, 「그림인물」: []은 사람 없는 그림이다', 건너뜀, () => {
  const 편 = 편폴더();
  const 값 = 파(String.raw`
얼굴표["C2.png"] = (720, 1280, [가운데얼굴(720, 1280, 300)])      # 세로 그림 얼굴 하나 41.7%
def 옆집(c, s): c["C2"]["그림인물"] = ["수아", "옆집"]
def 빈(c, s): c["C2"]["그림인물"] = []
out = {}
for 이름, 고침, 날짜 in (("새", 옆집, "2026-11-29"), ("앞선", 옆집, "2026-11-25"), ("빈", 빈, "2026-11-29")):
    s = 표(고침, 날짜); 줄 = 줄들(copy.deepcopy(s), 편, 편 / "정지")
    out[이름] = {
        "T27": [x[2] for x in 줄 if x[1] == "C2" and "「타당성」" in x[3]],
        "불변식": [x[2] for x in 줄 if "「인물」에 없다" in x[3]],
        "꼴": [x[3][:30] for x in 줄 if x[2] == "걸림" and "그림인물" in x[3] and "꼴로" in x[3]],
        "얼굴": [[x["등급"], x["글"]] for x in 얼굴(s, 편, 편 / "정지") if x["컷"] == "C2"],
        "사람": [k.사람(s["detail"][1], 어느) for 어느 in ("컷", "시작", "끝")],
    }
# 그림 지시문 — 「그림인물」: []인 컷은 사람 문장을 묻지 않는다
지시문 = Path(편) / "이미지지시문"; 지시문.mkdir(exist_ok=True); (지시문 / "C2.txt").write_text("FRAME: an empty kitchen counter at night.\n", encoding="utf-8")
def 그림사람(seq): r = m.결과(); m.그림지시문항목(seq, r, [str(지시문)], 폴더=편); return [x["글"] for x in r.항목들 if x["컷"] == "C2" and "인물 「" in x["글"]]
out["그림지시문"] = [그림사람(표(빈)), 그림사람(표(lambda c, s: None))]
print(json.dumps(out, ensure_ascii=False))
`, 편);
  // 11 — 한 표에서 T27 걸림, 불변식 걸림, T28의 사람 수 2(통과가 아니라 확인)가 같이 나온다
  assert.deepEqual(값.새.T27, ['걸림']); assert.deepEqual(값.새.불변식, ['걸림']);
  assert.deepEqual(값.새.사람[0], ['수아', '옆집']);
  assert.equal(값.새.얼굴.length, 1); assert.equal(값.새.얼굴[0][0], '확인'); assert.match(값.새.얼굴[0][1], /사람은 2명이다/);
  // 12 — 앞선 편은 불변식이 주의만, T27 · T28은 그래도 합집합으로 센다
  assert.deepEqual(값.앞선.불변식, ['주의']); assert.deepEqual(값.앞선.T27, ['걸림']); assert.equal(값.앞선.얼굴[0][0], '확인');
  // 13 — 「그림인물」: []은 꼴 걸림이 없고, 그림 지시문은 사람 문장을 묻지 않고, T28은 확인(얼굴이 잡혀도 통과가 아니다)
  assert.deepEqual(값.빈.꼴, []); assert.deepEqual(값.빈.사람, [['수아'], [], ['수아']]);
  assert.equal(값.빈.얼굴[0][0], '확인'); assert.match(값.빈.얼굴[0][1], /「그림인물」: \[\]/);
  assert.deepEqual(값.그림지시문[0], [], JSON.stringify(값.그림지시문));
  assert.ok(값.그림지시문[1].length >= 1, '「그림인물」이 없으면 「인물」의 사람 문장을 묻는다');
});

test('14 · 23 세 도구 맞대조 — 꾸러미가 굽는 1_시작 = 관문 판 도구가 여는 그림 = T28이 재는 그림(상대 · 절대 · ~ · 목록 · 빈 원소 · 없는 파일 · 빈 칸과 폴더 · 이름 바꾼 컷 · 가장 새 판 · 두 토막 · 판 나눔)', { skip: !그림라이브러리 && '그림 라이브러리 없음' }, () => {
  const dir = 임시(); const 편 = path.join(dir, '맞대조_20261129'); const 집 = path.join(dir, '집');
  for (const p of ['정지', '그림', '영상지시문', path.join('..', '집', 'synk그림')]) fs.mkdirSync(path.join(편, p), { recursive: true });
  // 그림마다 다른 한 색 PNG — 꾸러미에 구워진 파일이 어느 그림인지 내용으로 가른다
  const 그림들 = ['정지/A.png', '정지/A_승인.png', '그림/B원본.png', '../집/synk그림/C.png', '정지/D1.png', '정지/D2.png', '정지/E.png', '정지/F.png', '정지/G.png',
    '정지/H_I.png', '정지/J_v1.png', '정지/J_v2.png', '정지/K.png', '정지/L.png', '정지/M.png'];
  const 지음 = spawnSync('python', ['-I', '-X', 'utf8', '-c', String.raw`
import sys, os
from PIL import Image
편 = sys.argv[1]
for i, n in enumerate(sys.argv[2:]):
    Image.new("RGB", (90, 160), (10 + i * 15, 200 - i * 9, 40 + i * 7)).save(os.path.join(편, n))
os.utime(os.path.join(편, "정지/J_v1.png"), (1e9, 1e9)); os.utime(os.path.join(편, "정지/J_v2.png"), (1.5e9, 1.5e9))
`, 편, ...그림들], { encoding: 'utf8' });
  assert.equal(지음.status, 0, 지음.stderr);
  const 틀 = JSON.parse(fs.readFileSync(틀경로, 'utf8'));
  const 바탕 = 틀.detail[0];
  const 줄 = (cut, 더 = {}) => ({ ...JSON.parse(JSON.stringify(바탕)), cut, 감정자리: '수아 — 놀람', ...더 });
  const 경우 = [
    줄('A', { 시작그림: '정지/A_승인.png' }), 줄('B', { 시작그림: path.join(편, '그림', 'B원본.png') }), 줄('C', { 시작그림: '~/synk그림/C.png' }),
    줄('D', { 시작그림: ['정지/D1.png', '정지/D2.png'] }), 줄('E', { 시작그림: ['', ' 정지/E.png '] }), 줄('F', { 시작그림: '정지/없는.png' }),
    줄('G', { 시작그림: '' }), 줄('H I', { 시작그림: '' }), 줄('J', { 시작그림: '' }),
    줄('K', { 시작그림: '정지/K.png' }), 줄('K', { 시작그림: '정지/K.png' }), 줄('L', { 시작그림: '정지/L.png' }), 줄('L', { 시작그림: '' }),
    줄('M', { 시작그림: '정지/M.png', 판: 'A', 같은판: 'A 판의 둘째 샷 — 한 방을 둘로 자른 컷' }),
  ];
  경우.forEach((d, i) => { d.t = i * 2; d.dur = 2; d.in = 0.5; d.out = 2.5; });
  const 표 = { ...틀, 편: { ...틀.편, 만든날: '2026-11-29' }, detail: 경우, seq: 경우.filter((d, i, a) => a.findIndex((x) => x.cut === d.cut) === i).map((d, i) => [d.cut, d.t, '기승전결'[Math.min(3, i)], '시험']), 사건: [], 소리사건: [] };
  표.end = 경우.length * 2;
  fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify(표));
  for (const c of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H I', 'J', 'K', 'L']) fs.writeFileSync(path.join(편, '영상지시문', `${c}.txt`), '@이미지 1 is the exact first frame of this video.\nACTION: At about 0.5 s she looks up. At about 1.5 s she smiles.\nNo sound.\n');
  const env = { ...이력끔, USERPROFILE: 집, HOME: 집 };
  // 꾸러미 — 이 도구의 걸림이 하나라도 있으면 아무것도 쓰지 않으니, 칸에 그림을 적은 컷만 남긴 사본 편에서 지어 쓴다. 칸이 비거나 파일이 없는 판은 미리 보기로 걸림을 본다
  const 꾸러미돌림 = (곳, 더) => spawnSync('python', ['-I', '-X', 'utf8', path.join(뿌리, 'tools', '꾸러미만들기.py'), 곳, ...더, '--json'], { encoding: 'utf8', env, maxBuffer: 1 << 26 });
  const 안굽 = JSON.parse(꾸러미돌림(편, ['--컷', 'F,G,H I,J']).stdout).걸림;
  for (const c of ['F', 'G', 'H I', 'J']) assert.ok(안굽.some((g) => g.startsWith(`${c}: `) && /시작그림|파일이 없다/.test(g)), `꾸러미 ${c}: ${JSON.stringify(안굽)}`);
  const 굽편 = path.join(dir, '굽기_20261129'); fs.cpSync(편, 굽편, { recursive: true });
  const 남길 = new Set(['A', 'B', 'C', 'D', 'E', 'K', 'L', 'M']);
  fs.writeFileSync(path.join(굽편, '컷표.json'), JSON.stringify({ ...표, detail: 표.detail.filter((d) => 남길.has(d.cut)), seq: 표.seq.filter((x) => 남길.has(x[0])) }));
  for (const c of ['F', 'G', 'H I', 'J']) fs.rmSync(path.join(굽편, '영상지시문', `${c}.txt`));
  const 꾸 = 꾸러미돌림(굽편, ['--실행']);
  assert.ok(꾸.status !== null, 꾸.stderr);
  const 지문 = (p) => require('node:crypto').createHash('sha1').update(fs.readFileSync(p)).digest('hex');
  const 원 = Object.fromEntries(그림들.map((n) => [지문(path.join(편, n)), path.basename(n)]));
  const 구움 = {};
  const 꾸러미 = path.join(굽편, '꾸러미');
  if (fs.existsSync(path.join(꾸러미, '_순서.json'))) {
    for (const p of JSON.parse(fs.readFileSync(path.join(꾸러미, '_순서.json'), 'utf8'))) {
      const 폴더 = path.join(꾸러미, p.폴더); const f = fs.readdirSync(폴더).find((n) => n.startsWith('1_시작'));
      구움[p.id] = f ? 원[지문(path.join(폴더, f))] : null;
    }
  }
  // 관문 판 도구(굽기 전)
  const 출력 = path.join(dir, '판');
  const 관 = spawnSync('python', ['-X', 'utf8', path.join(뿌리, 'tools', '영상관문판.py'), path.join(편, '컷표.json'), '--관문', '굽기전', '--출력', 출력], { encoding: 'utf8', env, maxBuffer: 1 << 26, timeout: 600000 });
  assert.ok(fs.existsSync(path.join(출력, '판목록.json')), `관문 판 도구가 판목록을 못 냈다: ${관.stderr.slice(-1500)}`);
  const 판목록 = JSON.parse(fs.readFileSync(path.join(출력, '판목록.json'), 'utf8'));
  const 숫자 = JSON.parse(fs.readFileSync(path.join(출력, '숫자.json'), 'utf8')).컷;
  const 연 = Object.fromEntries(판목록.컷.map((x) => [x.cut, 숫자[x.cut] && 숫자[x.cut].원본파일 ? path.basename(숫자[x.cut].원본파일) : null]));
  // T28이 재는 그림(가짜 검출 — 읽은 그림 이름만 본다)
  const 잰 = 파환경(env, String.raw`
s = json.load(open(Path(편) / "컷표.json", encoding="utf-8"))
out = {}
for x in 얼굴(s, Path(편), Path(편) / "정지"):
    out.setdefault(x["컷"], Path(x["값"]["그림"]).name if x.get("값", {}).get("그림") else None)
print(json.dumps(out, ensure_ascii=False))
`, 편);
  const 바라는 = { A: 'A_승인.png', B: 'B원본.png', C: 'C.png', D: 'D1.png', E: 'E.png', F: null, G: 'G.png', 'H I': 'H_I.png', J: 'J_v2.png', K: 'K.png', L: 'L.png', M: 'M.png' };
  assert.deepEqual(연, 바라는, `관문 판 도구가 연 그림: ${JSON.stringify(연)} · 못함 ${JSON.stringify(판목록.못함)}`);
  for (const [c, 그림] of Object.entries(바라는)) assert.equal(잰[c] ?? null, 그림, `T28 ${c}: ${JSON.stringify(잰)}`);
  // 꾸러미는 칸에 적은 그림만 굽는다 — 칸이 비거나 파일이 없는 컷(F · G · H I · J)은 굽지 않고, 판 A는 판 주인 A의 그림이다(M의 둘째 샷 그림이 아니다)
  assert.deepEqual(구움, { A: 'A_승인.png', B: 'B원본.png', C: 'C.png', D: 'D1.png', E: 'E.png', K: 'K.png', L: 'L.png' }, `꾸러미: ${JSON.stringify(구움)} ${꾸.stdout.slice(-1500)} ${꾸.stderr.slice(-1500)}`);
  for (const [c, 그림] of Object.entries(구움)) assert.equal(연[c], 그림, `굽는 그림 = 관문이 연 그림: ${c}`);
  // 23 — 같은 컷 이름 두 줄(K · L)은 컷 목록에 한 번 나온다. 토막은 판마다 그림을 싣고(남은 넷 ⑤) 「못함」에 적지 않는다
  assert.deepEqual(판목록.컷.map((x) => x.cut), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H I', 'J', 'K', 'L', 'M']);
  assert.ok(!판목록.못함.some((g) => /같은 컷 이름의 줄/.test(g)), JSON.stringify(판목록.못함));
});

test('15 · 16 · 17 그림 · 판 — 같은 컷 두 토막의 다른 그림은 걸림(빈 칸은 물려받음), 판을 나눠 쓰는 감정 자리는 확인, ~와 절대 경로로 적은 같은 파일은 T17, 같은 그림의 같은판은 T29가 걸지 않는다', 건너뜀, () => {
  const 편 = 편폴더(['C1.png', 'C2.png', 'C2_다른.png', 'C3.png', 'C4.png', 'C1_사본.png']);
  fs.copyFileSync(path.join(편, '정지', 'C1.png'), path.join(편, '정지', 'C1_사본.png'));
  const 값 = 파(String.raw`
정지 = Path(편) / "정지"
def 둘로(c, s, 둘째):
    i = s["detail"].index(c["C2"]); d = copy.deepcopy(c["C2"]); d.pop("감정자리", None); d.update(둘째); s["detail"].insert(i + 1, d)
def 다름(c, s): 둘로(c, s, {"시작그림": "정지/C2_다른.png"})
def 빈(c, s): 둘로(c, s, {"시작그림": ""})
def 절대(c, s): 둘로(c, s, {"시작그림": str(정지 / "C2.png")})
불 = lambda s: [x[2] for x in 줄들(s, 편, 정지) if "토막이 「시작그림」을 달리 적었다" in x[3]]
t = k.열기(표(빈), 편, 정지)
# 16 — 판을 나눠 쓰는 컷(C3의 판이 C2)이 감정 자리면 통과가 아니라 확인. 제 콘티 그림을 따로 적어도(둘째 샷) 불변식 걸림이 없다
얼굴표["C3.png"] = (720, 1280, [가운데얼굴(720, 1280, 300)])
def 나눔(c, s): c["C3"].update(판="C2", 같은판="C2 판의 둘째 샷", 인물=["수아"]); c["C3"].pop("감정부위")
# 17 — T17: ~와 절대 경로 · T29: 같은 그림을 다른 이름으로(지문) · 빈 칸 + 폴더의 그림(다시2 GA2)
os.environ["USERPROFILE"] = str(Path(편).parent); os.environ["HOME"] = str(Path(편).parent)
같은 = {"크기": "클로즈", "높이": "눈높이", "방향": "정면"}
def 물결(c, s): c["C1"]["시작그림"] = "~/" + Path(편).name + "/정지/C1.png"; c["C2"]["시작그림"] = str(정지 / "C1.png")
def 사본(c, s): c["C2"]["시작그림"] = "정지/C1_사본.png"; c["C2"]["같은판"] = "한 방을 둘로 자른 컷"; c["C1"]["앵글"].update(같은); c["C2"]["앵글"].update(같은)
def 빈칸(c, s): c["C1"]["시작그림"] = ""; c["C2"]["시작그림"] = "정지/C1.png"; c["C2"]["같은판"] = "한 방을 둘로 자른 컷"; c["C1"]["앵글"].update(같은); c["C2"]["앵글"].update(같은)
def 빈칸_떨어짐(c, s): 빈칸(c, s); c["C2"].pop("같은판")
T17 = lambda s: [x[1] for x in 줄들(s, 편, 정지) if x[2] == "걸림" and "같은 시작 그림을 두 컷이 쓴다" in x[3]]
T29 = lambda s, 그림=정지: [x[1] for x in 줄들(s, 편, 그림) if x[2] == "걸림" and "앵글이 앞 컷" in x[3]]
print(json.dumps({
    "다름": 불(표(다름)), "빈": 불(표(빈)), "절대": 불(표(절대)), "빈그림": [t.콘티그림("C2").경로.name, t.구울그림("C2").경로.name],
    "나눔": [[x["등급"], x["글"]] for x in 얼굴(표(나눔), 편, 정지) if x["컷"] == "C3"], "나눔불": 불(표(나눔)),
    "T17": T17(표(물결)), "T29사본": T29(표(사본)), "T29빈칸": T29(표(빈칸)), "T29빈칸_그림없음": T29(표(빈칸), None), "T29떨어짐": T29(표(빈칸_떨어짐)),
}, ensure_ascii=False))
`, 편);
  assert.deepEqual(값.다름, ['걸림'], '15 — 같은 컷 두 토막이 다른 그림');
  assert.deepEqual(값.빈, [], '15 — 한쪽이 빈 칸이면 물려받는다'); assert.deepEqual(값.절대, [], '같은 파일을 상대 · 절대 경로로');
  assert.deepEqual(값.빈그림, ['C2.png', 'C2.png']);
  assert.equal(값.나눔.length, 1); assert.equal(값.나눔[0][0], '확인'); assert.match(값.나눔[0][1], /컷 C2의 판\(C2\)을 이어 쓴다/);
  assert.deepEqual(값.나눔불, [], '16 — 다른 컷의 판 + 제 콘티 그림(short-drama 꼴)은 불변식 걸림이 아니다');
  assert.deepEqual(값.T17, ['C2'], '17 — ~와 절대 경로로 적은 같은 파일');
  assert.deepEqual(값.T29사본, [], '타당성 다시1 GA7 — 같은 그림을 다른 이름으로 저장해도 한 판');
  assert.deepEqual(값.T29빈칸, [], '다시2 GA2 — 빈 칸의 컷은 관문이 여는 폴더 그림으로 견준다');
  assert.deepEqual(값.T29빈칸_그림없음, [], '그림 폴더 인자를 생략해도 관문과 같은 편/정지 폴더를 연다');
  assert.deepEqual(값.T29떨어짐, ['C2'], '같은판을 밝히지 않으면 예외가 없다');
});

test('18 · 19 관문결과검사 · 매체 항목 — 목록 · ~ · 빈 칸(폴더 대기)이어도 검수 뒤 바뀐 그림을 잡고, 빛 · 색감 · 점 · 지도는 콘티 그림(칸이 먼저)을 잰다', 건너뜀, () => {
  const 편 = 편폴더(['C1.png', 'C1_승인.png', 'C2.png', 'C3.png', 'C4.png']);
  const 결과 = path.join(편, '검수', '굽기전_20261129-0900'); fs.mkdirSync(결과, { recursive: true });
  fs.writeFileSync(path.join(결과, '결과.json'), JSON.stringify({ 컷별: ['C1', 'C2', 'C3', 'C4'].map((cut) => ({ cut, 판정: '그대로' })) }));
  const 옛 = new Date(Date.now() - 3600e3); fs.utimesSync(path.join(결과, '결과.json'), 옛, 옛);
  const 더옛 = new Date(Date.now() - 7200e3); for (const n of ['C1.png', 'C2.png', 'C3.png', 'C4.png']) fs.utimesSync(path.join(편, '정지', n), 더옛, 더옛);   // 승인본(C1_승인.png)만 검수 뒤에 바뀌었다 — 그것을 골라야 잡힌다
  const 값 = 파(String.raw`
os.environ["USERPROFILE"] = str(Path(편).parent); os.environ["HOME"] = str(Path(편).parent)
표경로 = Path(편) / "컷표.json"
def 관문(고침): s = 표(고침); s["편"]["분야"] = "광고"; return [g for 등급, g in m.관문결과검사(s, 표경로, ["C1", "C2", "C3", "C4"], 5)]
그대로 = 관문(lambda c, s: None)
목록 = 관문(lambda c, s: c["C1"].update(시작그림=["정지/C1_승인.png", "정지/없음.png"]))
기본 = 관문(lambda c, s: c["C1"].update(시작그림="정지/C1.png"))   # 검수보다 오래된 그림 — 잡히지 않아야 한다(경로를 바로 골랐는지)
옮김 = 관문(lambda c, s: c["C1"].update(시작그림="정지/옮긴.png"))   # 적힌 파일이 사라졌다(GB4)
물결 = 관문(lambda c, s: c["C1"].update(시작그림="~/" + Path(편).name + "/정지/C1_승인.png"))
빈 = 관문(lambda c, s: c["C1"].update(시작그림=""))
class 표식(Exception): pass
def 기록읽기(p): 읽힌.append(Path(p).name); raise 표식("읽음")
m.그림읽기 = 기록읽기
재 = {}
for 항목 in ("빛", "색감", "점", "지도"):
    s = 표(lambda c, s: (c["C1"].update(시작그림="정지/C1_승인.png", 실내=True, 상태="식탁")))
    읽힌.clear(); r = m.결과()
    if 항목 == "빛": m.빛항목(s, r, Path(편) / "정지", 폴더=Path(편))
    elif 항목 == "색감": m.색감항목(s, r, Path(편) / "정지", 폴더=Path(편))
    elif 항목 == "점": m.점항목(s, r, Path(편) / "검사", Path(편) / "정지", 폴더=Path(편))
    else: m.지도항목(s, r, {}, Path(편) / "검사", Path(편) / "정지", 폴더=Path(편))
    재[항목] = 읽힌[:1]
print(json.dumps({"그대로": 그대로, "목록": 목록, "물결": 물결, "빈": 빈, "기본": 기본, "옮김": 옮김, "재": 재}, ensure_ascii=False))
`, 편);
  // 승인본만 검수 뒤에 바뀌었다 — 칸이 가리키는 그림(목록의 첫 장 · ~)이 그것이면 잡고, 기본 C1.png를 가리키면 잡지 않는다. 빈 칸은 관문이 여는 폴더 그림이다
  for (const k of ['목록', '물결']) { assert.equal(값[k].length, 1, k); assert.match(값[k][0], /검수 뒤에 시작 그림이 바뀐 컷 C1/, k); }
  for (const k of ['그대로', '기본', '빈']) assert.deepEqual(값[k], [], k);
  assert.equal(값.옮김.length, 1); assert.match(값.옮김[0], /검수 뒤에 시작 그림이 바뀐 컷 C1/, '적힌 파일이 사라진 것도 검수가 본 그림이 아니다(GB4)');
  assert.deepEqual(값.재, { 빛: ['C1_승인.png'], 색감: ['C1_승인.png'], 점: ['C1_승인.png'], 지도: ['C1_승인.png'] });
});

test('20 정의는 한 곳 — 네 도구 원문에 시작 그림 · 창 고르기의 제 구현이 남아 있지 않고 읽은 표를 부른다', () => {
  const 이름들 = ['시작그림찾기', '창읽기', '_창있음', '시작그림경로', '_시작그림열쇠', '정지그림', '감정자리그림', '_감정잴토막'];
  for (const 파일 of ['컷연속성검사.py', '영상관문판.py', '받은뒤검사.py', '꾸러미만들기.py']) {
    const 글 = fs.readFileSync(path.join(뿌리, 'tools', 파일), 'utf8');
    for (const 이름 of 이름들) assert.doesNotMatch(글, new RegExp(`^def ${이름}\\(`, 'm'), `${파일}에 ${이름}의 본문이 남았다`);
    assert.match(글, /lib[\\/" ,]+["']?컷표읽기\.py|"lib" \/ "컷표읽기\.py"|lib" \/ "컷표읽기\.py/, `${파일}이 tools/lib/컷표읽기.py를 부르지 않는다`);
  }
});

test('21 · 22 토막 — 「C2#2」를 사건 표 · 소리 반응번째 · T28이 같은 토막으로 읽고 없는 번호는 걸림 한 줄, 한 컷을 두 토막으로 나눠도 앵글 비율 · 세 컷 이어짐을 한 컷으로 센다', 건너뜀, () => {
  const 편 = 편폴더(['C1.png', 'C2.png', 'C2_둘째.png', 'C3.png', 'C4.png']);
  const 값 = 파(String.raw`
def 둘로(c, s, 둘째):
    i = s["detail"].index(c["C2"]); d = copy.deepcopy(c["C2"]); d.pop("감정자리", None); d.update(둘째); s["detail"].insert(i + 1, d); c["C2"].pop("감정자리")
def 둘째(c, s): 둘로(c, s, {"t": 5.0, "in": 2.0, "out": 3.5}); s["사건"][0]["감정"] = "C2#2"; s["소리사건"][0].update(반응="C2", 반응번째=2, t=4.2)
def 셋째(c, s): 둘로(c, s, {"t": 5.0}); s["사건"][0]["감정"] = "C2#3"
s = 표(둘째); t = k.열기(s)
사건 = [[x[2], x[3]] for x in 줄들(copy.deepcopy(s)) if x[0] == "사건"]
소리 = [[x[2], x[3][:60]] for x in 줄들(copy.deepcopy(s)) if x[0] == "소리" and x[1] != "표"]
감정 = [t.몇째(d) for c, d, n, 여럿 in m.감정토막들(t) if c == "C2"]
셋 = [x[3] for x in 줄들(표(셋째)) if x[2] == "걸림" and "C2#3" in x[3]]
# 22 — C1만 허리 위 · 눈높이 · 정면, C1을 같은 앵글 두 토막으로: 사람 컷 셋 가운데 하나(1/3)라 주의가 아니다
뻔 = {"크기": "허리 위", "높이": "눈높이", "방향": "정면"}
def 비율(c, s):
    c["C1"]["앵글"].update(뻔); i = s["detail"].index(c["C1"]); d = copy.deepcopy(c["C1"]); s["detail"].insert(i + 1, d)
def 이어짐(c, s):   # C1(두 토막) · C2가 높이 · 방향을 함께 쓰지만 서로 다른 컷은 둘뿐이다
    비율(c, s); c["C2"]["앵글"].update(크기="클로즈", 높이="눈높이", 방향="정면"); c["C3"]["앵글"].update(크기="클로즈", 높이="하이", 방향="옆")
주의 = lambda s: [x[3][:24] for x in 줄들(s) if x[2] == "주의" and ("허리 위 · 눈높이 · 정면이다" in x[3] or "세 컷이 잇달아" in x[3])]
print(json.dumps({"사건": 사건, "소리": 소리, "감정": 감정, "셋": 셋, "비율": 주의(표(비율)), "이어짐": 주의(표(이어짐))}, ensure_ascii=False))
`, 편);
  assert.deepEqual(값.사건.map((x) => x[0]), ['통과']); assert.match(값.사건[0][1], /감정 C2#2/);
  assert.deepEqual(값.소리.map((x) => x[0]), ['통과'], JSON.stringify(값.소리)); assert.match(값.소리[0][1], /반응 C2 시작 5\.0s/, '반응번째 2는 둘째 토막(t 5.0)이다');
  assert.deepEqual(값.감정, [2], 'T28은 사건 표가 가리킨 둘째 토막을 본다');
  assert.equal(값.셋.length, 1, `없는 토막 번호는 걸림 한 줄: ${JSON.stringify(값.셋)}`);
  assert.deepEqual(값.비율, [], '다시2 GA1 · 타당성 다시1 GA8 — 한 컷의 두 토막은 한 컷');
  assert.deepEqual(값.이어짐, [], '타당성 다시1 GA8 — 두 토막 + 한 컷은 세 컷 이어짐이 아니다');
});

test('24 · 25 · 26 · 27 감정 자리 — 감정 토막마다 얼굴 줄 하나, 창은 자른 상자 폭으로 재고(받은 뒤 검사의 crop과 같은 크기), 얼굴 폭은 소수 좌표, 통과는 허용 목록', 건너뜀, () => {
  const 편 = 편폴더(['C1.png', 'C2.png', 'C2_작은.png', 'C3.png', 'C4.png', '가로.png', '세로.png']);
  const 값 = 파(String.raw`
정지 = Path(편) / "정지"
def 둘로(c, s, 첫, 둘째):
    i = s["detail"].index(c["C2"]); d = copy.deepcopy(c["C2"]); 첫(c["C2"]); 둘째(d); s["detail"].insert(i + 1, d)
# 24 — 감정 토막(C2 · C2#2 · C3 · 그림 없는 C4)마다 줄 하나: 창(읽는 · 못 읽는 · null · {} · {"배율": 1}) · 감정부위(얼굴 · 몸 · 낱말 밖)
수 = {}
for 이름, 창 in (("읽는", {"세로": 0.62}), ("못읽는", {"모름": 1}), ("null", None), ("빈", {}), ("배율1", {"배율": 1})):
    for 부위 in ("얼굴", "손", "입가를 가린 손"):
        def 고침(c, s):
            둘로(c, s, lambda d: d.update(창=창), lambda d: d.update(감정부위=부위))
            c["C4"].update(감정자리="수아 — 둘이 된 그릇", 인물=["수아"], 시작그림="정지/없는.png")
        s = 표(고침); t = k.열기(s, 편, 정지)
        수[f"{이름}/{부위}"] = [sorted([c, n] for c, d, n, 여럿 in m.감정토막들(t)), sorted([x["컷"], int(x["글"].split("번째 토막")[0]) if "번째 토막" in x["글"] else 1] for x in 얼굴(s, 편, 정지))]
# 25 — 9:16 편, 432×768 그림: {"배율": 1}은 창 없음과 같은 판정. 가로 그림(1280×720)의 {"가로": 0.5}는 자른 상자 폭(404px)으로 잰다
얼굴표["C2.png"] = (432, 768, [가운데얼굴(432, 768, 0.2 * 432)])
얼굴표["C2_큰.png"] = (432, 768, [가운데얼굴(432, 768, 0.4 * 432)])
얼굴표["가로.png"] = (1280, 720, [가운데얼굴(1280, 720, 160)])
얼굴표["가로밖.png"] = (1280, 720, [가운데얼굴(1280, 720, 160, cx=150)])
for n in ("C2_큰.png", "가로밖.png"): (정지 / n).write_text(n)
def 판정(그림, 창=..., 비율=None, 사람=None):
    def 고침(c, s):
        c["C2"]["시작그림"] = "정지/" + 그림; c["C3"].pop("감정자리"); c["C3"].pop("감정부위")
        if 창 is not ...: c["C2"]["창"] = 창
        if 비율: s["편"]["비율"] = 비율
        if 사람: c["C2"].update(사람)
    줄 = [x for x in 얼굴(표(고침), 편, 정지) if x["컷"] == "C2"]
    return [줄[0]["등급"], 줄[0].get("값", {}).get("상자"), 줄[0]["글"][-160:]] if len(줄) == 1 else ["줄 수", len(줄)]
창표 = {
    "없음20": 판정("C2.png"), "배율1_20": 판정("C2.png", {"배율": 1}), "없음40": 판정("C2_큰.png"), "배율1_40": 판정("C2_큰.png", {"배율": 1}),
    "가로_자름": 판정("가로.png", {"가로": 0.5}), "가로_전체": 판정("가로.png"), "가로_밖": 판정("가로밖.png", {"가로": 0.5}),
    "못읽는창": 판정("C2_큰.png", {"모름": 1}), "못읽는비율": 판정("가로.png", {"가로": 0.5}, 비율="모름"), "옮김": 판정("C2_큰.png", {"가로": [0.3, 0.7]}),
    "사람둘": 판정("C2_큰.png", 사람={"인물": ["수아", "엄마"]}), "GA4": 판정("C2_큰.png", 사람={"인물": ["수아", "엄마"], "그림인물": ["엄마"], "감정자리": "수아 — 놀람"}),
}
# 다시2 GA3 — C2 세 토막, 첫째 · 셋째는 20% 승인본, 둘째는 빈 칸, 사건 표가 C2#2를 가리킨다 → 콘티 그림(승인본)을 잰다(걸림)
얼굴표["C2_작은.png"] = (432, 768, [가운데얼굴(432, 768, 0.2 * 432)]); 얼굴표["C2.png"] = (432, 768, [가운데얼굴(432, 768, 0.4 * 432)])
def ga3(c, s):
    c["C2"]["시작그림"] = "정지/C2_작은.png"; c["C2"].pop("감정자리"); i = s["detail"].index(c["C2"])
    s["detail"][i + 1:i + 1] = [dict(copy.deepcopy(c["C2"]), 시작그림=""), copy.deepcopy(c["C2"])]; s["사건"][0]["감정"] = "C2#2"; c["C3"].pop("감정자리")
ga3줄 = [[x["등급"], Path(x["값"]["그림"]).name] for x in 얼굴(표(ga3), 편, 정지)]
# 타당성 다시1 GA5 — 「인물」이 빈 목록이고 「그림인물」에 수아 · 감정자리 → 재는 대상에서 빠지지 않는다
def ga5(c, s): c["C2"].update(인물=[], 그림인물=["수아"]); c["C3"].pop("감정자리")
ga5줄 = [x["등급"] for x in 얼굴(표(ga5), 편, 정지) if x["컷"] == "C2"]
# 26 — 자를 상자: 받은 뒤 검사의 crop 크기 = 읽은 표의 창상자 = T28의 상자(1280×720 · 편 비율 2000:550 · 세로 0.62)
spec2 = importlib.util.spec_from_file_location("받은뒤", str(Path(sys.argv[1]).parent / "받은뒤검사.py")); 받 = importlib.util.module_from_spec(spec2); spec2.loader.exec_module(받)
창 = k.창읽기({"세로": 0.62}); _, cw, ch = 받.창거르개(창, 1280, 720, 2000 / 550, 0, 1)
상자 = 판정("가로.png", {"세로": 0.62}, 비율="2000:550")[1]
print(json.dumps({"수": 수, "창": 창표, "crop": [cw, ch], "창상자": list(k.창상자(창, 1280, 720, 2000 / 550)[2:]), "T28상자": 상자[2:], "ga3": ga3줄, "ga5": ga5줄}, ensure_ascii=False))
`, 편);
  // 24 — 감정 토막 수 = 얼굴 줄 수
  for (const [k, [토막, 줄]] of Object.entries(값.수)) { assert.deepEqual(줄, 토막, `${k}: 토막 ${JSON.stringify(토막)} · 얼굴 줄 ${JSON.stringify(줄)}`); assert.equal(토막.length, 4, k); }
  // 25 — 창과 얼굴 폭
  const c = 값.창;
  assert.equal(c.없음20[0], '걸림'); assert.equal(c.배율1_20[0], '걸림', '다시2 GA5 — {"배율": 1}도 잰다');
  assert.equal(c.없음40[0], '통과'); assert.equal(c.배율1_40[0], '통과', '{"배율": 1}은 창 없음과 같은 판정');
  assert.equal(c.가로_자름[0], '통과', '자른 상자 폭 404px로 잰다(160/404 = 39.6%)'); assert.deepEqual(c.가로_자름[1].slice(2), [404, 720]);
  assert.equal(c.가로_전체[0], '걸림', '자르지 않으면 160/1280 = 12.5%');
  assert.equal(c.가로_밖[0], '확인', '얼굴이 자르는 창 밖이면 확인');
  for (const k of ['못읽는창', '못읽는비율', '옮김']) assert.notEqual(c[k][0], '통과', `${k}: 통과를 내지 않는다`);
  // 27 — 사람 둘이면 통과가 없다 · 다시2 GA4(인물 둘 · 그림인물 하나 · 얼굴 하나 40%)는 확인
  assert.equal(c.사람둘[0], '확인'); assert.equal(c.GA4[0], '확인');
  // 다시2 GA3 · 타당성 다시1 GA5
  assert.deepEqual(값.ga3, [['걸림', 'C2_작은.png']]);
  assert.equal(값.ga5.length, 1, '그림인물에만 있는 사람의 감정 자리도 잰다');
  // 26 — 같은 크기
  assert.deepEqual(값.crop, 값.창상자); assert.deepEqual(값.T28상자, 값.창상자);
});

test('25 소수 좌표 — 얼굴 상자를 정수로 자르지 않고 잰다(타당성 다시1 GA6: x=100.8 · 폭 179.5 → 24.93%는 걸림)', { skip: !그림라이브러리 && '그림 라이브러리 없음' }, () => {
  const 값 = 파(String.raw`
import numpy as np
spec =importlib.util.spec_from_file_location("m2", sys.argv[1]); m2 = importlib.util.module_from_spec(spec); spec.loader.exec_module(m2)
class 검출:
    def setInputSize(self, wh): pass
    def detect(self, img): return 1, np.array([[100.8, 200.0, 179.5, 179.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.99]], dtype=np.float32)
m2._얼굴검출기 = lambda: 검출()
rgb = np.zeros((405, 720, 3), dtype=np.uint8)
상자들, 줄인 = m2.얼굴상자들(rgb, 소수=True); 정수, _ = m2.얼굴상자들(rgb)
폭 = (상자들[0][2] - 상자들[0][0]) / 줄인.shape[1] * 100
print(json.dumps({"폭": 폭, "정수폭": (정수[0][2] - 정수[0][0]) / 720 * 100, "판정": m2.감정자리판정([폭], False, True, 1)[0]}))
`);
  assert.ok(값.폭 < 25 && 값.폭 > 24.9, `소수 폭 ${값.폭}`); assert.equal(값.정수폭, 25); assert.equal(값.판정, '걸림');
});

// ───────── GPT 검수 영상읽은표-20261129 — 한 컷이 판을 둘 쓰는 토막 · 다가가는 창 · 짝수 crop · 없는 파일 열쇠 · 옮긴 그림 · 사람 없는 토막을 가리킨 사건 ─────────
test('GPT 검수 영상읽은표-20261129 — 지적마다 고치기 전에 깨지는 판(GA1 · GA2 · GA3 · GA4 · GA5 · GB1 · GB2 · GB3 · GB5 · GB6 · GB7 · GB8)', 건너뜀, () => {
  const 편 = 편폴더(['C1.png', 'C2.png', 'A.png', 'B.png', 'C3.png', 'C4.png']);
  const 값 = 파(String.raw`
정지 = Path(편) / "정지"
def 둘판(c, s, 둘째={}):   # C2의 첫 토막은 판 C2 · A.png, 둘째 토막은 판 C2b · B.png
    i = s["detail"].index(c["C2"]); d = copy.deepcopy(c["C2"]); c["C2"]["시작그림"] = "정지/A.png"; d.update(판="C2b", 시작그림="정지/B.png", **둘째); s["detail"].insert(i + 1, d)
t = k.열기(표(둘판), 편, 정지)
# GA1 — 대안 판 C2b로 굽는 그림은 B.png, 판 C2는 A.png
ga1 = [t.구울그림("C2b", "C2").글, t.구울그림("C2", "C2").글, [t.토막그림(d).글 for d in t.토막("C2")]]
# GA2 — 관문이 연 그림을 적은 토막의 시작 그림 사람
def 사람판(c, s):
    i = s["detail"].index(c["C2"]); d = copy.deepcopy(c["C2"]); c["C2"].update(인물=["수아", "엄마"], 그림인물=["수아"]); d.update(인물=["수아", "엄마"], 시작그림=""); s["detail"].insert(i + 1, d)
t2 = k.열기(표(사람판), 편, 정지); ga2 = k.사람(t2.콘티줄("C2"), "시작")
# GA3 · GA4
ga3 = [k.창고정(k.창읽기({"배율": [1, 2]})), k.창고정(k.창읽기({"배율": 2})), k.창고정(k.창읽기({"가로": 0.4}))]
ga4 = k.창상자(k.창읽기({"가로": 0.50390625}), 1280, 720, 9 / 16)
# GA5 — 편을 아는데 두 컷이 같은 없는 파일을 적으면 같은 그림이라 하지 않는다(T29 예외 없음)
같은 = {"크기": "클로즈", "높이": "눈높이", "방향": "정면"}
def 없는(c, s): c["C1"]["시작그림"] = c["C2"]["시작그림"] = "정지/없는.png"; c["C2"]["같은판"] = "한 방"; c["C1"]["앵글"].update(같은); c["C2"]["앵글"].update(같은)
ga5 = [x[1] for x in 줄들(표(없는), 편, 정지) if x[2] == "걸림" and "앵글이 앞 컷" in x[3]]
# GB1 — 판이 다른 두 감정 토막은 각자의 그림을 잰다
얼굴표["A.png"] = (720, 1280, [가운데얼굴(720, 1280, 0.2 * 720)]); 얼굴표["B.png"] = (720, 1280, [가운데얼굴(720, 1280, 0.45 * 720)])
gb1 = [[Path(x["값"]["그림"]).name, x["등급"]] for x in 얼굴(표(둘판), 편, 정지) if x["컷"] == "C2"]
# GB2 — 다가가는 창을 그림 전체로 재 아래선에 못 미치면 걸림이 아니라 확인
def 줌(c, s): c["C2"].update(시작그림="정지/A.png", 창={"배율": [2, 2.2]}); c["C3"].pop("감정자리")
gb2 = [x["등급"] for x in 얼굴(표(줌), 편, 정지) if x["컷"] == "C2"]
# GB3 — C1의 둘째 토막이 판 P2, C2는 판 C1 — T17은 나눠 쓰는 판 C1을 잡는다
def 나눔(c, s):
    i = s["detail"].index(c["C1"]); d = copy.deepcopy(c["C1"]); d["판"] = "P2"; s["detail"].insert(i + 1, d); c["C2"]["판"] = "C1"
gb3 = [x[1] for x in 줄들(표(나눔), 편, 정지) if x[2] == "걸림" and "같은 받은 영상(판)" in x[3]]
# GB5 — C1 · C2#1이 A.png(판 C2를 C1이 나눠 씀이 아니라 같은 그림), C2#2 · C3이 B.png. 경계마다 그 토막의 그림으로 견준다
def 경계(c, s):
    c["C1"]["시작그림"] = "정지/A.png"; 둘판(c, s); c["C3"]["시작그림"] = "정지/B.png"
    for x in ("C1", "C2", "C3"): c[x]["앵글"].update(같은)
    c["C2"]["같은판"] = "C1과 한 그림"; c["C3"]["같은판"] = "C2 둘째 토막과 한 그림"
    s["detail"][s["detail"].index(c["C2"]) + 1]["앵글"].update(같은)
gb5 = [x[1] for x in 줄들(표(경계), 편, 정지) if x[2] == "걸림" and "앵글이 앞 컷" in x[3]]
# GB6 — 사건이 사람 없는 C2#1을 가리키고 C2#2에 감정자리, C2#3에도 사람 → #2 · #3을 다 본다
def 셋(c, s):
    i = s["detail"].index(c["C2"]); 둘 = copy.deepcopy(c["C2"]); 셋째 = copy.deepcopy(c["C2"]); 셋째.pop("감정자리")
    c["C2"].update(인물=[]); c["C2"].pop("감정자리"); s["detail"][i + 1:i + 1] = [둘, 셋째]
t6 = k.열기(표(셋), 편, 정지); gb6 = [n for cut, d, n, 여럿 in m.감정토막들(t6) if cut == "C2"]
# GB7 — 받은 영상 색감 기준은 토막의 판 그림
gb7 = [t.토막그림(d).글 for d in t.토막("C2")]
# GB8 — 토막마다 그 토막의 감정자리 글을 쓴다
def 설명(c, s): 둘판(c, s, {"감정자리": "수아 — 안도", "감정부위": "손"}); c["C2"].update(감정자리="수아 — 망설임", 감정부위="손")
gb8 = [x["글"][:30] for x in 얼굴(표(설명), 편, 정지) if x["컷"] == "C2"]
print(json.dumps({"ga1": ga1, "ga2": ga2, "ga3": ga3, "ga4": list(ga4), "ga5": ga5, "gb1": gb1, "gb2": gb2, "gb3": gb3, "gb5": gb5, "gb6": gb6, "gb7": gb7, "gb8": gb8}, ensure_ascii=False))
`, 편);
  assert.deepEqual(값.ga1, ['정지/B.png', '정지/A.png', ['정지/A.png', '정지/B.png']], 'GA1 — 판마다 그 판 토막의 그림');
  assert.deepEqual(값.ga2, ['수아'], 'GA2 — 관문이 연 그림을 적은 토막의 그림인물');
  assert.deepEqual(값.ga3, [false, true, true], 'GA3 — 다가가는 창은 고정이 아니다');
  assert.equal(값.ga4[0] % 2, 0, `GA4 — 자를 왼쪽 끝은 짝수 px(FFmpeg 4:2:0 crop과 같은 자리): ${값.ga4}`);
  assert.deepEqual(값.ga5, ['C2'], 'GA5 — 없는 파일을 같은 글로 적어도 같은 그림이 아니다');
  assert.deepEqual(값.gb1, [['A.png', '걸림'], ['B.png', '통과']], 'GB1 — 판이 다른 토막은 각자의 그림');
  assert.deepEqual(값.gb2, ['확인'], 'GB2 — 다가가는 창을 전체로 쟀으면 걸림이 아니다');
  assert.ok(값.gb3.includes('C2'), `GB3 — 둘째 토막의 판까지 본다: ${JSON.stringify(값.gb3)}`);
  assert.deepEqual(값.gb5, [], 'GB5 — 경계마다 그 토막의 그림으로 같은 그림인지 본다');
  assert.deepEqual(값.gb6, [2, 3], 'GB6 — 사람 없는 토막을 가리키면 사람 토막을 다 본다');
  assert.deepEqual(값.gb7, ['정지/A.png', '정지/B.png']);
  assert.ok(값.gb8[0].includes('망설임') && 값.gb8[1].includes('안도'), `GB8: ${JSON.stringify(값.gb8)}`);
});

test('GPT 다시 검수 영상읽은표-20261129-다시1 — 관문결과검사는 판마다, 사람 없는 토막에만 감정자리를 적어도 사람 토막을 재고, 폴더를 모르면 글 열쇠로 같은 그림이라 하지 않고, 받은 영상 색감은 토막의 판 그림과 견준다', 건너뜀, () => {
  const 편 = 편폴더(['C1.png', 'C2.png', 'A.png', 'B.png', 'C3.png', 'C4.png']);
  const 결과 = path.join(편, '검수', '굽기전_20261130-0100'); fs.mkdirSync(결과, { recursive: true });
  fs.writeFileSync(path.join(결과, '결과.json'), JSON.stringify({ 컷별: ['C1', 'C2', 'C3', 'C4'].map((cut) => ({ cut, 판정: '그대로' })) }));
  const 옛 = new Date(Date.now() - 3600e3); const 더옛 = new Date(Date.now() - 7200e3);
  fs.utimesSync(path.join(결과, '결과.json'), 옛, 옛);
  for (const n of ['C1.png', 'C2.png', 'A.png', 'C3.png', 'C4.png']) fs.utimesSync(path.join(편, '정지', n), 더옛, 더옛);   // B.png만 검수 뒤에 바뀌었다
  const 받음 = path.join(편, '받음'); fs.mkdirSync(받음); for (const n of ['C1', 'C2', 'C2b', 'C3', 'C4']) fs.writeFileSync(path.join(받음, `${n}.mp4`), '');
  const 값 = 파(String.raw`
정지 = Path(편) / "정지"; 받음 = sys.argv[4]
def 둘판(c, s):   # C2 첫 토막은 칸이 비고(폴더 C2.png), 둘째 토막만 판 C2b · B.png
    i = s["detail"].index(c["C2"]); d = copy.deepcopy(c["C2"]); c["C2"]["시작그림"] = ""; d.update(판="C2b", 시작그림="정지/B.png"); s["detail"].insert(i + 1, d)
s = 표(둘판); s["편"]["분야"] = "광고"
ga1 = [g for 등급, g in m.관문결과검사(s, Path(편) / "컷표.json", ["C1", "C2", "C3", "C4"], 5)]
def 사라짐(c, s): 둘판(c, s); s["detail"][s["detail"].index(c["C2"]) + 1]["시작그림"] = "정지/사라진.png"   # 둘째 판에만 적은 그림이 사라졌다(첫 판은 오래된 폴더 C2.png)
s2 = 표(사라짐); s2["편"]["분야"] = "광고"
ga5 = [g for 등급, g in m.관문결과검사(s2, Path(편) / "컷표.json", ["C1", "C2", "C3", "C4"], 5)]
def 사람없음(c, s):
    i = s["detail"].index(c["C2"]); d = copy.deepcopy(c["C2"]); d.pop("감정자리"); c["C2"]["인물"] = []; s["detail"].insert(i + 1, d); s["사건"][0]["감정"] = "C1"
t = k.열기(표(사람없음), 편, 정지); ga2 = [[c, n] for c, d, n, 여럿 in m.감정토막들(t) if c == "C2"]
같은 = {"크기": "클로즈", "높이": "눈높이", "방향": "정면"}
def 같은글(c, s): c["C1"]["시작그림"] = c["C2"]["시작그림"] = "정지/없는.png"; c["C2"]["같은판"] = "한 방"; c["C1"]["앵글"].update(같은); c["C2"]["앵글"].update(같은)
ga4 = [w for g, w, t2 in m.앵글검사(표(같은글)) if g == "걸림" and "앵글이 앞 컷" in t2]
class 그림판:
    def __init__(self, 이름): self.이름 = 이름
읽힌.clear(); m.그림읽기 = lambda p: (읽힌.append(Path(p).name), 그림판(Path(p).name))[1]; m.한장 = lambda clip, t: 그림판(Path(clip).name)
m.색감잰값 = lambda rgb: dict(검정=0.0, 밝음=50.0, 대비=50.0, 채도=10.0, 따뜻함=0.0, 나눔=0.0) if rgb.이름 != "B.png" else dict(검정=0.0, 밝음=90.0, 대비=50.0, 채도=10.0, 따뜻함=0.0, 나눔=0.0)
def 판둘(c, s): 둘판(c, s); c["C2"]["시작그림"] = "정지/A.png"
r = m.결과(); m.색감항목(표(판둘), r, None, None, 받음, "", 폴더=Path(편))
ga3 = [읽힌[:], [x["컷"] for x in r.항목들 if x["등급"] == "확인" and "시작 그림" in x["글"]]]
print(json.dumps({"ga1": ga1, "ga5": ga5, "ga2": ga2, "ga4": ga4, "ga3": ga3}, ensure_ascii=False))
`, 편, 받음);
  assert.equal(값.ga1.length, 1); assert.match(값.ga1[0], /검수 뒤에 시작 그림이 바뀐 컷 C2/, '다시1 GA1 · GA5 — 둘째 판의 그림까지 본다');
  assert.equal(값.ga5.length, 1); assert.match(값.ga5[0], /검수 뒤에 시작 그림이 바뀐 컷 C2/, '다시1 GA5 · 다시2 GA1 — 둘째 판에만 적은 그림이 사라져도 잡는다');
  assert.deepEqual(값.ga2, [['C2', 2]], '다시1 GA2 — 감정자리 토막에 사람이 없으면 그 컷의 사람 토막');
  assert.deepEqual(값.ga4, ['C2'], '다시1 GA4 — 폴더를 모르면 같은 글이어도 같은 그림이 아니다');
  assert.ok(값.ga3[0].includes('A.png') && 값.ga3[0].includes('B.png'), `다시1 GA3 — 받은 영상 색감 기준은 판마다: ${JSON.stringify(값.ga3)}`);
  assert.deepEqual(값.ga3[1], ['C2'], '둘째 판(B.png와 다른 색)만 벗어남 확인');
});

// ── 설계 검토가 미뤄도 된다고 한 넷(11-30) — 편 날짜 깊이 · 「감정자리」의 누구 · 꾸러미 1_시작 맞대조와 검수가 본 그림의 지문 · 관문 판의 토막별 판 ──
const 파일지문 = (p) => require('node:crypto').createHash('sha1').update(fs.readFileSync(p)).digest('hex');

test('남은 넷 ① 편 날짜 — 컷표 폴더 이름 · 「만든날」 · 윗폴더(층수 제한 없음) 차례로 읽고, 마케팅 · 저장소 뿌리에서 멈춘다', 건너뜀, () => {
  const dir = 임시();
  const 깊은 = path.join(dir, '광고_20261130', '편', '작업', '둘째', '셋째'); fs.mkdirSync(깊은, { recursive: true });
  const 마케팅 = path.join(dir, '바깥_20261001', '마케팅', '가', '나', '다'); fs.mkdirSync(마케팅, { recursive: true });
  const 저장소 = path.join(dir, '저장소_20261002'); fs.mkdirSync(path.join(저장소, '.git'), { recursive: true });
  const 저장소안 = path.join(저장소, '가', '나', '다', '라'); fs.mkdirSync(저장소안, { recursive: true });
  const 옛아래 = path.join(dir, '준비_20261012', 'video', '새편'); fs.mkdirSync(옛아래, { recursive: true });
  const 값 = 파(String.raw`
d = sys.argv[4:]
print(json.dumps([k.편날짜({}, d[0]), k.편날짜({}, d[1]), k.편날짜({}, d[2]), k.편날짜({"편": {"만든날": "2026-12-05"}}, d[3]), k.편날짜({}, d[3])]))
`, dir, 깊은, 마케팅, 저장소안, 옛아래);
  assert.deepEqual(값, ['20261130', null, null, '20261205', '20261012'],
    '네 층 아래 컷표도 윗폴더 날짜를 읽고, 마케팅 · .git 위로는 올라가지 않고, 옛 날짜 폴더 아래 새 편은 「만든날」이 먼저다(설계 검토 11-30 지침 9)');
});

test('감정 자리의 배역은 이름과 「부름」으로 찾고, 두 사람이 나오는 컷은 확인한다', 건너뜀, () => {
  const 편 = 편폴더();
  const 값 = 파(String.raw`
얼굴표["C3.png"] = (720, 1280, [가운데얼굴(720, 1280, 300)])      # 세로 그림 얼굴 하나 41.7%
새날 = "2026-12-01"
누구 = [k.감정누구(g) for g in ("수아 — 놀람", "출사동이 · 출사둥이 — 새의 약속을 듣고 궁금", "하린, 지호 — 화", "이랑 및 지우 — 웃음", "솔롱고와 지우 — 웃음", "두 사람 — 설렘", "모두 — 환호", "놀람", "", None)]
def 그사람(c, s): c["C3"]["그림인물"] = ["수아"]; c["C3"].pop("감정부위", None)   # C3: 인물 수아 · 옆집, 시작 그림엔 수아만, 감정자리는 수아(틀의 「감정부위」 손은 빼고 얼굴을 잰다)
def 딴사람(c, s): c["C3"]["그림인물"] = ["옆집"]; c["C3"].pop("감정부위", None)   # 시작 그림엔 옆집만 — 감정을 맡은 수아가 없다
def 없는이(c, s): c["C2"]["감정자리"] = "옆집 — 초인종에 놀람"     # C2의 인물은 수아뿐
out = {"누구": 누구}
for 이름, 고침, 날 in (("그사람", 그사람, 새날), ("딴사람", 딴사람, 새날), ("그사람앞선", 그사람, "2026-11-29")):
    out[이름] = [x["등급"] for x in 얼굴(표(고침, 날), 편, 편 / "정지") if x["컷"] == "C3"]
for 이름, 날짜 in (("새", 새날), ("앞선", "2026-11-25")):
    out[이름] = [[x[1], x[2]] for x in 줄들(표(없는이, 날짜), 편, 편 / "정지") if "「감정자리」가 적은 사람(옆집)" in x[3]]
out["틀"] = [[x[1], x[2]] for x in 줄들(표(lambda c, s: None, 새날), 편, 편 / "정지") if "「감정자리」" in x[3] and ("적은 사람" in x[3] or "「부름」" in x[3])]
# 지침 14 · 15 — 질문셋 꼴: 배역 솔롱고집, 「솔롱고 — …」. 「부름」이 있으면 설정 글이 어떻든 같은 사람, 없으면 아는 이름인데 이 컷에 없다
설정들 = ["솔롱고와 같은 사람 — 울란바토르 집에서 입은 옷", "같은 사람 — 「솔롱고」 줄의 설정을 따른다", "솔롱고늙음과 같은 사람이다", ""]
def 질문셋(설정, 부름):
    def 고침(c, s):
        s["인물"]["솔롱고"] = copy.deepcopy(s["인물"]["수아"]); s["인물"]["솔롱고집"] = {**copy.deepcopy(s["인물"]["수아"]), "설정": 설정, **({"부름": ["솔롱고"]} if 부름 else {})}
        c["C2"].update(인물=["솔롱고집"], 감정자리="솔롱고 — 걱정")
    return [[x[1], x[2]] for x in 줄들(표(고침, 새날), 편, 편 / "정지") if "「감정자리」" in x[3] and ("적은 사람" in x[3] or "「부름」" in x[3])]
out["부름있음"] = [질문셋(g, True) for g in 설정들]
out["부름없음"] = [질문셋(g, False) for g in 설정들]
# 지침 16 — 앞부분 맞춤 없음: 아빠늙음 · 아빠친구(부름 없음), 「아빠 — 쓸쓸함」
def 아빠(c, s):
    for n in ("아빠늙음", "아빠친구", "딸어른"): s["인물"][n] = copy.deepcopy(s["인물"]["수아"])
    c["C3"].update(인물=["아빠친구", "딸어른"], 그림인물=["아빠친구"], 감정자리="아빠 — 쓸쓸함"); c["C3"].pop("감정부위", None)
out["아빠표"] = [[x[1], x[2]] for x in 줄들(표(아빠, 새날), 편, 편 / "정지") if "「아빠」" in x[3] and "「부름」" in x[3]]
out["아빠얼굴"] = [x["등급"] for x in 얼굴(표(아빠, 새날), 편, 편 / "정지") if x["컷"] == "C3"]
out["아빠앞선"] = [x for x in 줄들(표(아빠, "2026-11-25"), 편, 편 / "정지") if "「아빠」" in x[3]]
# 지침 17 — 부름이 둘에 맞음: 아빠젊음 · 아빠늙음 둘 다 부름 아빠
def 둘부름(c, s):
    for n in ("아빠젊음", "아빠늙음"): s["인물"][n] = {**copy.deepcopy(s["인물"]["수아"]), "부름": ["아빠"]}
    c["C3"].update(인물=["아빠젊음", "아빠늙음"], 그림인물=["아빠늙음"], 감정자리="아빠 — 쓸쓸함"); c["C3"].pop("감정부위", None)
out["둘부름표"] = [x for x in 줄들(표(둘부름, 새날), 편, 편 / "정지") if "「감정자리」" in x[3] and ("적은 사람" in x[3] or "「부름」" in x[3])]
out["둘부름얼굴"] = [x["등급"] for x in 얼굴(표(둘부름, 새날), 편, 편 / "정지") if x["컷"] == "C3"]
# 지침 19 — 「부름」의 꼴
def 부름글(c, s): s["인물"]["수아"]["부름"] = "수아"
out["꼴"] = [[x[1], x[2]] for x in 줄들(표(부름글, 새날), 편, 편 / "정지") if "부름" in x[3] and "꼴" in x[3]]
# 지침 20 — 「수」와 「수아」
def 수(c, s): s["인물"]["수"] = copy.deepcopy(s["인물"]["수아"]); c["C3"].update(인물=["수", "수아"], 그림인물=["수아"], 감정자리="수 — 놀람"); c["C3"].pop("감정부위", None)
out["수"] = [x["등급"] for x in 얼굴(표(수, 새날), 편, 편 / "정지") if x["컷"] == "C3"]
def 수없음(c, s): s["인물"]["수"] = copy.deepcopy(s["인물"]["수아"]); c["C3"].update(인물=["수아"], 감정자리="수 — 놀람")
out["수표"] = [[x[1], x[2]] for x in 줄들(표(수없음, 새날), 편, 편 / "정지") if "「감정자리」가 적은 사람(수)" in x[3]]
print(json.dumps(out, ensure_ascii=False))
`, 편);
  assert.deepEqual(값.누구, [['수아'], ['출사동이', '출사둥이'], ['하린', '지호'], ['이랑', '지우'], null, null, null, null, null, null],
    '빈칸을 둔 「및」으로 가르고(「이랑」을 토씨로 자르지 않는다 · 영상남은넷b GA6), 토씨가 붙은 「솔롱고와 지우」 · 「두 사람」 · 「모두」는 누구인지 모른다');
  assert.deepEqual(값.그사람, ['확인'], '시작 그림에 주인공만 적었어도 두 사람이 나오는 감정 컷은 사람이 확인한다');
  assert.deepEqual(값.그사람앞선, ['확인'], '앞선 편도 두 사람이 나오는 감정 컷은 사람이 확인한다');
  assert.deepEqual(값.딴사람, ['확인'], '시작 그림의 사람이 감정을 맡은 사람이 아니면 통과로 두지 않는다');
  assert.deepEqual(값.새, [['C2', '걸림']], '감정누구부터 시작한 편은 그 컷에 없는 사람을 감정자리에 적으면 걸림');
  assert.deepEqual(값.앞선, [['C2', '주의']], '앞선 편은 주의');
  assert.deepEqual(값.틀, [], '틀 그대로(수아 — …)는 아무 줄도 없다');
  assert.deepEqual(값.부름있음, [[], [], [], []], '지침 14 · 15 — 「부름」이 있으면 설정 글이 어떻든 같은 사람이다');
  assert.deepEqual(값.부름없음, [[['C2', '걸림']], [['C2', '걸림']], [['C2', '걸림']], [['C2', '걸림']]], '지침 15 — 「부름」이 없으면 설정 글을 읽지 않고 아는 이름인데 이 컷에 없다');
  assert.deepEqual(값.아빠표, [['C3', '걸림']], '지침 16 — 「아빠」는 인물 표의 이름도 「부름」도 아니다(앞부분 맞춤 없음)');
  assert.deepEqual(값.아빠얼굴, ['확인'], '지침 16 — 모르는 이름으로 통과를 올리지 않는다');
  assert.deepEqual(값.아빠앞선, [], '지침 18 — 앞선 편은 모르는 이름에 줄을 내지 않는다');
  assert.deepEqual(값.둘부름표, [], '지침 17 — 부름이 둘에 맞으면 걸지 않는다');
  assert.deepEqual(값.둘부름얼굴, ['확인'], '지침 17 — 부름이 둘에 맞으면 누구인지 몰라 통과로 올리지 않는다');
  assert.equal(값.꼴.length, 1, `지침 19 — 「부름」은 글 목록이다: ${JSON.stringify(값.꼴)}`);
  assert.deepEqual(값.수, ['확인'], '앞 GA4 — 「수」의 감정 자리를 「수아」의 얼굴로 통과시키지 않는다');
  assert.deepEqual(값.수표, [['C3', '걸림']], '앞 GA4 — 「수」와 「수아」는 다른 사람이다');
});

test('남은 넷 ③ 꾸러미 1_시작 맞대조 — 꾸러미를 지은 뒤 그림을 다시 굽거나 표가 다른 그림을 가리키면 판을 걸고, 내기 도구의 굽기전도 같은 함수를 부른다', 건너뜀, () => {
  const 편 = 편폴더(['C1.png', 'C2.png', 'C2_새.png', 'C3.png', 'C4.png']);
  const 꾸러미 = path.join(편, '꾸러미');
  for (const [i, c] of ['C1', 'C2', 'C3'].entries()) {
    const 폴더 = path.join(꾸러미, `00${i + 1}_${c}`); fs.mkdirSync(폴더, { recursive: true });
    fs.writeFileSync(path.join(폴더, '지시문.txt'), '@이미지 1 is the exact first frame.\n');
    fs.copyFileSync(path.join(편, '정지', `${c}.png`), path.join(폴더, '1_시작.png'));
  }
  fs.writeFileSync(path.join(꾸러미, '_순서.json'), JSON.stringify(['C1', 'C2', 'C3'].map((c, i) => ({ id: c, 폴더: `00${i + 1}_${c}` }))));
  fs.writeFileSync(path.join(편, '정지', 'C3.png'), 'C3 다시 구움');   // 꾸러미를 지은 뒤 C3 그림을 다시 구웠다
  const 값 = 파(String.raw`
꾸 = Path(편) / "꾸러미"
판들 = [(c, 꾸 / f"00{i + 1}_{c}", [c]) for i, c in enumerate(("C1", "C2", "C3"))]
그대로 = m.꾸러미그림대조(표(lambda c, s: None), Path(편), 판들)
바꿈 = m.꾸러미그림대조(표(lambda c, s: c["C2"].update(시작그림="정지/C2_새.png")), Path(편), 판들)
(Path(편) / "영상지시문").mkdir(exist_ok=True); (Path(편) / "영상지시문" / "_판.json").write_text(json.dumps({"C3": {"시작그림": "꾸러미/003_C3/1_시작.png"}}), encoding="utf-8")
덮음 = m.꾸러미그림대조(표(lambda c, s: None), Path(편), 판들)
(Path(편) / "영상지시문" / "_판.json").unlink()
s = 표(lambda c, s: None); (Path(편) / "컷표.json").write_text(json.dumps(s, ensure_ascii=False), encoding="utf-8")
r = m.결과(); m.지시문항목(s, r, [str(꾸)], 폴더=Path(편), 검수=False)
명령 = [[x["컷"], x["등급"]] for x in r.항목들 if "꾸러미의 시작 그림" in x["글"]]
print(json.dumps({"그대로": [[i, g] for g, i, _ in 그대로], "바꿈": [[i, g] for g, i, _ in 바꿈], "덮음": [[i, g] for g, i, _ in 덮음], "명령": 명령}, ensure_ascii=False))
`, 편);
  assert.deepEqual(값.그대로, [['C3', '걸림']], '꾸러미를 지은 뒤 다시 구운 C3만 걸린다');
  assert.deepEqual(값.바꿈, [['C2', '걸림'], ['C3', '걸림']], '표가 다른 그림을 가리키면 그 판도 걸린다');
  assert.deepEqual(값.덮음, [], '_판.json이 시작 그림을 덮으면 그 그림과 견준다');
  assert.deepEqual(값.명령, [['C3', '걸림']], '--지시문 <꾸러미>도 같은 대조를 낸다');
  const 내기 = fs.readFileSync(path.join(뿌리, 'docs/마케팅/PULSE_포트폴리오_제작준비_20261012/시댄스무제한/크레딧내기.py'), 'utf8');
  assert.match(내기, /검사\.꾸러미그림대조\(/, '내기 도구의 굽기전도 같은 함수를 부른다');
});

test('남은 넷 ④ 검수가 본 그림의 지문 — 검수 폴더의 그림지문.json과 견줘, 더 오래된 다른 파일로 바꿔도 잡고 내용이 같으면 시각이 바뀌어도 지나간다', 건너뜀, () => {
  const 편 = 편폴더(['C1.png', 'C2.png', 'B.png', 'C3.png', 'C4.png']);
  const 결과 = path.join(편, '검수', '굽기전_20261130-0900'); fs.mkdirSync(결과, { recursive: true });
  지문파일(결과, 편, { C1: { C1: 'C1.png' }, C2: { C2: 'C2.png', C2b: 'B.png' }, C3: { C3: 'C3.png' }, C4: { C4: 'C4.png' } });
  fs.writeFileSync(path.join(결과, '결과.json'), JSON.stringify({ 컷별: ['C1', 'C2', 'C3', 'C4'].map((cut) => ({ cut, 판정: '그대로' })) }));
  const 옛 = new Date(Date.now() - 3600e3); const 더옛 = new Date(Date.now() - 7200e3);
  fs.utimesSync(path.join(결과, '결과.json'), 옛, 옛);
  fs.writeFileSync(path.join(편, '정지', 'C1.png'), 'C1 옛 판으로 되돌림'); fs.utimesSync(path.join(편, '정지', 'C1.png'), 더옛, 더옛);   // 지침 6 — 검수보다 오래된 다른 파일로 바꿨다
  for (const n of ['C2.png', 'C3.png', 'C4.png']) fs.utimesSync(path.join(편, '정지', n), 더옛, 더옛);
  fs.utimesSync(path.join(편, '정지', 'B.png'), new Date(), new Date());   // 지침 7 — 내용은 그대로 · 시각만 새것(복사 · 동기화)
  const 값 = 파(String.raw`
def 둘판(c, s):
    i = s["detail"].index(c["C2"]); d = copy.deepcopy(c["C2"]); d.update(판="C2b", 시작그림="정지/B.png"); s["detail"].insert(i + 1, d)
s = 표(둘판); s["편"]["분야"] = "광고"
print(json.dumps([g for 등급, g in m.관문결과검사(s, Path(편) / "컷표.json", ["C1", "C2", "C3", "C4"], 5)], ensure_ascii=False))
`, 편);
  assert.equal(값.length, 1, JSON.stringify(값));
  assert.match(값[0], /검수 뒤에 시작 그림이 바뀐 컷 C1\(/, '지문이 다른 C1만 잡고, 내용이 같은 B.png(C2의 둘째 판)는 시각이 새것이어도 지나간다');
});

// 검수 폴더의 그림지문.json — {컷: {판: 정지 그림 이름}} → sha1 앞 16자(관문 판 도구가 쓰는 꼴)
function 지문파일(폴더, 편, 표) {
  const 컷 = Object.fromEntries(Object.entries(표).map(([c, 판]) => [c, Object.fromEntries(Object.entries(판).map(([p, n]) => [p, 파일지문(path.join(편, '정지', n)).slice(0, 16)]))]));
  fs.writeFileSync(path.join(폴더, '그림지문.json'), JSON.stringify({ 도구: 'tools/영상관문판.py', 컷 }));
}
// 관문 판 도구를 굽기 전 · 마감으로 돌리는 편 — 컷 B는 판 둘(B · Bb), 컷 「B__2」 · 「B__판Bb」는 B의 둘째 토막 띠 · 둘째 판 그림과 이름이 부딪힐 수 있는 컷이다(GPT 검수 영상남은넷 GA3)
function 토막편() {
  const dir = 임시(); const 편 = path.join(dir, '토막_20261130'); fs.mkdirSync(path.join(편, '정지'), { recursive: true });
  const 지음 = spawnSync('python', ['-I', '-X', 'utf8', '-c', String.raw`
import sys, os
from PIL import Image
for i, n in enumerate(sys.argv[2:]): Image.new("RGB", (90, 160), (20 + i * 30, 180 - i * 25, 60 + i * 10)).save(os.path.join(sys.argv[1], "정지", n))
`, 편, 'A.png', 'B1.png', 'B2.png', 'C.png', 'D.png', 'E.png'], { encoding: 'utf8' });
  assert.equal(지음.status, 0, 지음.stderr);
  const 틀 = JSON.parse(fs.readFileSync(틀경로, 'utf8'));
  const 줄 = (cut, 더) => ({ ...JSON.parse(JSON.stringify(틀.detail[0])), cut, ...더 });
  const detail = [줄('A', { 시작그림: '정지/A.png', t: 0, dur: 2 }), 줄('B', { 시작그림: '정지/B1.png', t: 2, dur: 2 }), 줄('B', { 판: 'Bb', 시작그림: '정지/B2.png', t: 4, dur: 2 }),
    줄('C', { 시작그림: '정지/C.png', t: 6, dur: 2 }), 줄('B__2', { 시작그림: '정지/D.png', t: 8, dur: 2 }), 줄('B__판Bb', { 시작그림: '정지/E.png', t: 10, dur: 2 })];
  const 표 = { ...틀, 편: { ...틀.편, 만든날: '2026-11-30' }, detail, seq: [['A', 0, '기', '시험'], ['B', 2, '승', '시험'], ['C', 6, '전', '시험'], ['B__2', 8, '결', '시험'], ['B__판Bb', 10, '결', '시험']], 사건: [], 소리사건: [], end: 12 };
  fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify(표));
  const 돌림 = (관문, 더 = []) => {
    const 출력 = path.join(dir, `판_${관문}`);
    const r = spawnSync('python', ['-X', 'utf8', path.join(뿌리, 'tools', '영상관문판.py'), path.join(편, '컷표.json'), '--관문', 관문, '--출력', 출력, ...더], { encoding: 'utf8', env: 이력끔, maxBuffer: 1 << 26, timeout: 600000 });
    assert.ok(fs.existsSync(path.join(출력, '판목록.json')), `${관문}: ${r.stderr.slice(-1500)}`);
    return { 판목록: JSON.parse(fs.readFileSync(path.join(출력, '판목록.json'), 'utf8')), 숫자: JSON.parse(fs.readFileSync(path.join(출력, '숫자.json'), 'utf8')).컷 };
  };
  return { dir, 편, 돌림 };
}
const 파일겹침 = (판목록) => { const 다 = 판목록.컷.flatMap((x) => x.그림.map((p) => path.basename(p))); return 다.filter((n, i) => 다.indexOf(n) !== i); };

test('남은 넷 ⑤ 관문 판의 토막별 판(굽기 전) — 판마다 그 판의 콘티 그림과 지문을 싣고, 같은 컷 이름의 줄을 「못함」에 적지 않고, 다른 컷과 그림 파일 이름이 부딪히지 않는다', { skip: !그림라이브러리 && '그림 라이브러리 없음' }, () => {
  const { 편, 돌림 } = 토막편();
  const 굽 = 돌림('굽기전');
  const B = 굽.판목록.컷.find((x) => x.cut === 'B');
  assert.equal(B.그림.length, 2, `B는 판 둘의 그림을 싣는다: ${JSON.stringify(B.그림)}`);
  assert.deepEqual(Object.keys(굽.숫자.B.판들).sort(), ['B', 'Bb']);
  assert.equal(굽.숫자.B.판들.Bb.원본지문, 파일지문(path.join(편, '정지', 'B2.png')));
  assert.equal(굽.숫자.A.원본지문, 파일지문(path.join(편, '정지', 'A.png')));
  assert.ok(!굽.판목록.못함.some((g) => /같은 컷 이름의 줄/.test(g)), JSON.stringify(굽.판목록.못함));
  assert.deepEqual(파일겹침(굽.판목록), [], 'GA3 — B의 둘째 판 그림과 컷 「B__판Bb」의 그림이 같은 파일 이름을 쓰지 않는다');
  // 같은 바이트로 판과 지문을 만든 뒤 파일이 교체되거나 사라져도 하위 검사가 같은 결과를 내야 한다.
  const 교체 = spawnSync('python', ['-X', 'utf8', path.join(뿌리, 'tests', 'test_컷관문_퍼즈.py'),
    '컷관문시험.test_다른_판의_선택과_별도_표기의_누락_디코딩을_함께_고정'],
    { encoding: 'utf8', env: 이력끔, timeout: 90000 });
  assert.equal(교체.status, 0, 교체.stderr);
});

test('남은 넷 ⑥ 관문 판의 토막별 띠(마감) — 토막마다 띠를 짓고, 다른 컷과 띠 파일 이름이 부딪히지 않는다', { skip: (!그림라이브러리 && '그림 라이브러리 없음') || (spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status !== 0 && 'ffmpeg 없음') }, () => {
  const { dir, 돌림 } = 토막편();
  const 영상 = path.join(dir, '최종.mp4');
  const 굽영상 = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=180x320:r=12:d=12', '-pix_fmt', 'yuv420p', 영상], { encoding: 'utf8' });
  assert.equal(굽영상.status, 0, 굽영상.stderr);
  const 마 = 돌림('마감', ['--최종', 영상]);
  const 띠 = (c) => 마.판목록.컷.find((x) => x.cut === c).그림.map((p) => path.basename(p)).filter((n) => n.startsWith('띠_'));
  assert.equal(띠('B').length, 2, `B는 토막마다 띠: ${JSON.stringify(띠('B'))}`);
  assert.equal(띠('B')[0], '띠_B.jpg');
  assert.ok(!마.판목록.못함.some((g) => /같은 컷 이름의 줄/.test(g)), JSON.stringify(마.판목록.못함));
  assert.deepEqual(파일겹침(마.판목록), [], `GA3 — B의 둘째 토막 띠와 컷 「B__2」의 띠가 같은 파일 이름을 쓰지 않는다: ${JSON.stringify(마.판목록.컷.map((x) => x.그림))}`);
});

test('GPT 검수 영상남은넷-20261130 GA8 — 내기 도구의 굽기전이 꾸러미 그림이 어긋난 판을 걸고 그 판으로 멈춘다', 건너뜀, () => {
  const 편 = 편폴더(['C1.png', 'C2.png', 'C3.png', 'C4.png']);
  const 꾸러미 = path.join(편, '꾸러미');
  for (const [i, c] of ['C1', 'C3'].entries()) {
    const 폴더 = path.join(꾸러미, `00${i + 1}_${c}`); fs.mkdirSync(폴더, { recursive: true });
    fs.writeFileSync(path.join(폴더, '지시문.txt'), '@이미지 1 is the exact first frame.\n');
    fs.copyFileSync(path.join(편, '정지', `${c}.png`), path.join(폴더, '1_시작.png'));
  }
  fs.writeFileSync(path.join(꾸러미, '_순서.json'), JSON.stringify(['C1', 'C3'].map((c, i) => ({ id: c, 폴더: `00${i + 1}_${c}` }))));
  fs.writeFileSync(path.join(편, '정지', 'C3.png'), 'C3 다시 구움');
  const 틀 = JSON.parse(fs.readFileSync(틀경로, 'utf8')); 틀.편.만든날 = '2026-11-29';
  fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify(틀));
  const 내기폴더 = path.join(뿌리, 'docs/마케팅/PULSE_포트폴리오_제작준비_20261012/시댄스무제한');
  const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import sys, json\nsys.path.insert(0, sys.argv[1])\nimport 크레딧내기 as 내기\npack = sys.argv[2]\n'
    + 'bs = json.load(open(pack + "/_순서.json", encoding="utf-8"))\ntry:\n    print(json.dumps(내기.굽기전([(pack, b) for b in bs], "C1: 시험"), ensure_ascii=False))\nexcept SystemExit as e:\n    print("멈춤", e)\n',
  내기폴더, 꾸러미], { encoding: 'utf8', env: 이력끔, maxBuffer: 1 << 24 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /✗ C3: \(꾸러미 그림\) 꾸러미의 시작 그림\(1_시작\.png\)이 지금 구울 그림/, r.stdout.slice(-3000));
  assert.ok(!/C1: \(꾸러미 그림\)/.test(r.stdout), 'C1의 꾸러미 그림은 컷표 그림과 같다');
  assert.match(r.stdout, /멈춤[^\n]*C3/, '걸린 C3 판으로 멈춘다');
});

test('설계 검토 11-30 지침 1 · 3 · GA8 — 관문 판 도구가 검수 폴더에 그림지문.json을 쓰고(열지 못한 그림은 빼고), 검수 폴더에는 한 번만 짓고, 결과.json에 지문이 없어도 그 파일로 견준다', { skip: !그림라이브러리 && '그림 라이브러리 없음' }, () => {
  const { 편 } = 토막편();
  fs.writeFileSync(path.join(편, '정지', 'B2.png'), '그림이 아닌 바이트');   // B의 둘째 판(Bb) 그림이 깨졌다
  const 검수 = path.join(편, '검수', '굽기전_20261130-0900'); const 출력 = path.join(검수, '판');
  const 돌 = (곳 = 출력) => spawnSync('python', ['-X', 'utf8', path.join(뿌리, 'tools', '영상관문판.py'), path.join(편, '컷표.json'), '--관문', '굽기전', '--출력', 곳], { encoding: 'utf8', env: 이력끔, maxBuffer: 1 << 26, timeout: 600000 });
  const 첫 = 돌();
  assert.ok(fs.existsSync(path.join(검수, '그림지문.json')), 첫.stderr.slice(-1500));
  const 지문 = JSON.parse(fs.readFileSync(path.join(검수, '그림지문.json'), 'utf8')).컷;
  assert.deepEqual(지문.B, { B: 파일지문(path.join(편, '정지', 'B1.png')).slice(0, 16) }, 'GA8 — 열지 못한 Bb 그림의 지문은 적지 않는다');
  assert.equal(지문.A.A, 파일지문(path.join(편, '정지', 'A.png')).slice(0, 16));
  const 판목록 = JSON.parse(fs.readFileSync(path.join(출력, '판목록.json'), 'utf8'));
  assert.equal(판목록.컷.find((x) => x.cut === 'B').그림.length, 1, 'GA8 — 열지 못한 그림 대신 앞 판 그림을 다시 싣지 않는다');
  // 지침 1 · 2 — 결과.json(지문 칸 없음)과 그림지문.json만으로 같은 그림의 판은 지나가고, 결과.json에 틀린 「그림지문」을 적어도 읽지 않는다
  fs.writeFileSync(path.join(검수, '결과.json'), JSON.stringify({ 컷별: ['A', 'C'].map((cut) => ({ cut, 판정: '그대로' })), 그림지문: { A: ['A=0000000000000000'] } }));
  const 값 = 파(String.raw`
s = json.load(open(Path(편) / "컷표.json", encoding="utf-8")); s["편"]["분야"] = "광고"
print(json.dumps([g for 등급, g in m.관문결과검사(s, Path(편) / "컷표.json", ["A", "C"], 5)], ensure_ascii=False))
`, 편);
  assert.deepEqual(값, [], '지침 1 · 2 — 그림지문.json과 같은 그림이면 지나간다');
  // 지침 3 — 검수 폴더에 판목록 · 그림지문.json · 결과.json 가운데 하나라도 있으면 다시 짓지 않고 아무것도 쓰지 않는다
  const 전 = fs.readFileSync(path.join(검수, '그림지문.json'));
  fs.rmSync(출력, { recursive: true, force: true });
  const 둘째 = 돌();
  assert.equal(둘째.status, 1, '그림지문.json · 결과.json이 있는 검수 폴더에는 다시 짓지 않는다');
  assert.match(둘째.stderr, /이미 지은 검수 판이다/);
  assert.ok(!fs.existsSync(출력), '멈출 때 판을 쓰지 않는다');
  assert.ok(전.equals(fs.readFileSync(path.join(검수, '그림지문.json'))), '그림지문.json의 바이트가 그대로다');
  const 검수2 = path.join(편, '검수', '굽기전_20261130-1000'); fs.mkdirSync(검수2, { recursive: true }); fs.writeFileSync(path.join(검수2, '결과.json'), '{}');
  assert.equal(돌(path.join(검수2, '판')).status, 1, '결과.json만 있어도 멈춘다');
});

test('설계 검토 11-30 지침 4 · 5 · 8 · 9 · 10 · 11 · 12 — 「바뀜」을 처방이 다른 세 줄로 가르고, 옆 꾸러미 · _판.json은 보지 않고, 남의 판을 이어 쓰는 컷은 자기 콘티로, 다시 낸 꼬리를 떼어 판의 컷을 묻는다', 건너뜀, () => {
  const 편 = 편폴더(['C1.png', 'C2.png', 'B.png', 'C3.png', 'C4.png', '새.png', '옛.png']);
  const 결과 = path.join(편, '검수', '굽기전_20261201-0900'); fs.mkdirSync(결과, { recursive: true });
  지문파일(결과, 편, { C1: { C1: 'C1.png' }, C2: { C2: 'C2.png', C2b: 'B.png' }, C3: { C3: 'C3.png' }, C4: { C2: 'C4.png' } });   // C4는 C2의 판을 이어 쓴다(판 이름 C2로 C4 콘티를 적는다)
  fs.writeFileSync(path.join(결과, '결과.json'), JSON.stringify({ 컷별: ['C1', 'C2', 'C3', 'C4'].map((cut) => ({ cut, 판정: '그대로' })) }));
  const 옛 = new Date(Date.now() - 3600e3); const 더옛 = new Date(Date.now() - 7200e3);
  fs.utimesSync(path.join(결과, '결과.json'), 옛, 옛);
  for (const n of ['C1.png', 'C2.png', 'B.png', 'C3.png', 'C4.png', '새.png', '옛.png']) fs.utimesSync(path.join(편, '정지', n), 더옛, 더옛);
  const 값 = 파(String.raw`
표경로 = Path(편) / "컷표.json"; 정지 = Path(편) / "정지"; 결과 = Path(sys.argv[4])
def 판폴더(이름, 그림):
    d = Path(편) / "꾸러미" / 이름; d.mkdir(parents=True, exist_ok=True)
    for f in d.glob("1_시작.*"): f.unlink()
    if 그림: (d / "1_시작.png").write_bytes((정지 / 그림).read_bytes())
    return d
def 이어씀(c, s):
    c["C4"].update(판="C2", 같은판="C2 판의 뒤 3초")
    i = s["detail"].index(c["C2"]); d = copy.deepcopy(c["C2"]); d.update(판="C2b", 시작그림="정지/B.png"); s["detail"].insert(i + 1, d)
def 관문(구운판, 고침=이어씀):
    s = 표(고침); s["편"]["분야"] = "광고"; return [g for 등급, g in m.관문결과검사(s, 표경로, ["C1", "C2", "C3", "C4"], 5, 구운판=구운판)]
out = {}
맞음 = [("C1", 판폴더("001_C1", "C1.png"), ["C1"]), ("C2", 판폴더("002_C2", "C2.png"), ["C2", "C4"]), ("C2b", 판폴더("002_C2b", "B.png"), ["C2"]), ("C3", 판폴더("003_C3", "C3.png"), ["C3"])]
out["맞음"] = 관문(맞음)                                                                     # 셋째 GA1 — C4는 판 C2의 주인이 아니라 자기 콘티(C4.png)로 본다
out["옆꾸러미"] = 관문([("C3", 판폴더("꾸러미_C3/003_C3", "C3.png"), ["C3"])])               # 지침 8 — 같은 그림을 담은 옆 꾸러미
지시 = Path(편) / "영상지시문"; 지시.mkdir(exist_ok=True); (지시 / "_판.json").write_text(json.dumps({"C3": {"시작그림": "정지/새.png"}}), encoding="utf-8")
out["판json"] = 관문([("C3", 판폴더("003_C3", "C3.png"), ["C3"])])                          # 지침 8 — 기본 _판.json은 읽지 않는다
(지시 / "_판.json").unlink()
out["옛꾸러미"] = 관문([("C3", 판폴더("003_C3", "옛.png"), ["C3"])])                          # 지침 4 — 꾸러미가 검수 본 그림보다 옛것, 콘티는 그대로
(정지 / "C3.png").write_bytes((정지 / "새.png").read_bytes())
out["다시굽고꾸러미"] = 관문([("C3", 판폴더("003_C3", "새.png"), ["C3"])])                    # 지침 5 — 그림을 다시 굽고 꾸러미도 다시 지음
out["시작없음"] = 관문([("C1", 판폴더("001_C1", None), ["C1"])])                             # 지침 9 — 꾸러미 판에 1_시작이 없다
# 지침 11 — 다시 검수(C4만)의 그림지문.json이 앞 검수의 다른 컷을 지우지 않는다
뒤 = Path(편) / "검수" / "굽기전_20261202-0900"; 뒤.mkdir(parents=True)
(뒤 / "결과.json").write_text(json.dumps({"컷별": [{"cut": "C4", "판정": "그대로"}]}), encoding="utf-8")
(뒤 / "그림지문.json").write_text(json.dumps({"컷": {"C4": {"C2": k.파일지문(정지 / "C4.png")[:16]}}}), encoding="utf-8")
out["다시검수"] = 관문(맞음[:1] + [("C3", 판폴더("003_C3", "C3.png"), ["C3"])])
# 지침 12 — 깨진 그림지문.json
깨짐 = {}
for 이름, 글 in (("JSON아님", "{"), ("목록", json.dumps({"컷": {"C4": ["C2=" + "0" * 16]}})), ("15자", json.dumps({"컷": {"C4": {"C2": "0" * 15}}}))):
    (뒤 / "그림지문.json").write_text(글, encoding="utf-8"); 깨짐[이름] = 관문(None)
out["깨짐"] = 깨짐
print(json.dumps(out, ensure_ascii=False))
`, 편, 결과);
  assert.deepEqual(값.맞음, [], '셋째 GA1 · 지침 13 — 검수가 본 그림 그대로면 지나가고, 남의 판을 이어 쓰는 C4는 자기 콘티로 본다');
  assert.deepEqual(값.옆꾸러미, [], '지침 8 — 같은 그림을 담은 옆 꾸러미도 지나간다');
  assert.deepEqual(값.판json, [], '지침 8 — 기본 _판.json이 다른 그림을 가리켜도 1_시작으로 견준다');
  assert.equal(값.옛꾸러미.length, 1); assert.match(값.옛꾸러미[0], /꾸러미의 시작 그림이 검수가 본 그림보다 옛것인 컷 C3/);
  assert.doesNotMatch(값.옛꾸러미[0], /굽기전검수|바뀐 컷/, '지침 4 — 꾸러미만 다시 짓는다 — 다시 검수를 권하지 않는다');
  assert.equal(값.다시굽고꾸러미.length, 1); assert.match(값.다시굽고꾸러미[0], /검수 뒤에 시작 그림이 바뀐 컷 C3\(다시 검수한다\)/, '지침 5');
  assert.equal(값.시작없음.length, 1); assert.match(값.시작없음[0], /꾸러미에 시작 그림이 없는 컷 C1/); assert.doesNotMatch(값.시작없음[0], /바뀐 컷 C1/, '지침 9');
  assert.equal(값.다시검수.length, 1); assert.match(값.다시검수[0], /바뀐 컷 C3\(/, '지침 11 — 앞 검수의 C3 지문이 남아 C3의 바뀜을 잡는다');
  assert.doesNotMatch(값.다시검수[0], /지문을 못 읽은 컷|보지 않은 컷/, '지침 11 — 다시 검수가 다른 컷의 판정 · 지문을 지우지 않는다');
  for (const [이름, 글] of Object.entries(값.깨짐)) assert.match(글.join(' '), /지문을 못 읽은 컷 C4/, `지침 12 — ${이름}`);
});

test('설계 검토 11-30 지침 10 — 판의 「판」에 다시 낸 꼬리(A2__2)가 있어도 그 판을 이어 쓰는 컷의 판정을 묻는다', 건너뜀, () => {
  const 값 = 파(String.raw`
s = 표(lambda c, s: (c["C1"].update(판="C1__2"), c["C2"].update(판="C1__2", 같은판="C1 판의 뒤")))
print(json.dumps([m.판의컷(s, "C1"), m.판의컷(s, "C1__2")]))
`);
  assert.deepEqual(값, [['C1', 'C2'], ['C1', 'C2']], '꾸러미 판 id C1(꼬리 없음)으로도 「판」이 C1__2인 C2를 찾는다 — 꾸러미만들기와 같은 답');
});

test('GPT 검수 영상남은넷-20261130b-다시1 — 자기 판과 남의 판을 함께 쓰는 컷은 남의 판 토막의 콘티도 보고, 그림지문.json의 겹친 열쇠는 못 읽은 것으로 보고, 같은 검수 폴더에 판 도구가 동시에 두 번 들어가지 못한다', 건너뜀, () => {
  const 편 = 편폴더(['C1.png', 'C2.png', 'C3.png', 'C4.png', 'D.png', '새.png']);
  const 결과 = path.join(편, '검수', '굽기전_20261201-0900'); fs.mkdirSync(결과, { recursive: true });
  지문파일(결과, 편, { C1: { C1: 'C1.png' }, C2: { C2: 'C2.png' }, C3: { C3: 'C3.png' }, C4: { C4: 'C4.png', C2: 'D.png' } });   // C4는 자기 판 C4와 C2 판을 이어 쓰는 둘째 토막(D.png)
  fs.writeFileSync(path.join(결과, '결과.json'), JSON.stringify({ 컷별: ['C1', 'C2', 'C3', 'C4'].map((cut) => ({ cut, 판정: '그대로' })) }));
  const 값 = 파(String.raw`
표경로 = Path(편) / "컷표.json"; 정지 = Path(편) / "정지"; 결과 = Path(sys.argv[4])
def 판폴더(이름, 그림):
    d = Path(편) / "꾸러미" / 이름; d.mkdir(parents=True, exist_ok=True); (d / "1_시작.png").write_bytes((정지 / 그림).read_bytes()); return d
def 섞음(c, s):
    i = s["detail"].index(c["C4"]); d = copy.deepcopy(c["C4"]); d.update(판="C2", 같은판="C2 판의 뒤", 시작그림="정지/D.png"); s["detail"].insert(i + 1, d)
구운판 = [("C2", 판폴더("002_C2", "C2.png"), ["C2", "C4"]), ("C4", 판폴더("004_C4", "C4.png"), ["C4"])]
def 관문():
    s = 표(섞음); s["편"]["분야"] = "광고"; return [g for 등급, g in m.관문결과검사(s, 표경로, ["C1", "C2", "C3", "C4"], 5, 구운판=구운판)]
out = {"그대로": 관문()}
(정지 / "D.png").write_bytes((정지 / "새.png").read_bytes())   # C2 판을 이어 쓰는 C4 토막의 콘티만 바꿨다
out["남의판토막"] = 관문()
(정지 / "D.png").write_bytes(b"D.png")
(결과 / "그림지문.json").write_text('{"컷": {"C1": {"C1": "' + k.파일지문(정지 / "새.png")[:16] + '", "C1": "' + k.파일지문(정지 / "C1.png")[:16] + '"}}}', encoding="utf-8")
out["겹친열쇠"] = 관문()
print(json.dumps(out, ensure_ascii=False))
`, 편, 결과);
  assert.deepEqual(값.그대로, [], '검수가 본 그대로면 지나간다');
  assert.equal(값.남의판토막.length, 1); assert.match(값.남의판토막[0], /바뀐 컷 C4/, 'GA1 — 자기 판 1_시작이 맞아도 남의 판을 쓰는 토막의 콘티 변경을 잡는다');
  assert.match(값.겹친열쇠.join(' '), /지문을 못 읽은 컷 C1/, 'GA5 — 같은 판 열쇠가 두 번 적힌 그림지문.json은 그 파일 전체를 못 읽은 것으로 본다');
  // GA3 · GA6 · 다시2 GA2 — 표식 잡기를 실제로 두 번 부르면 처음만 잡는다(두 실행이 함께 지나가지 못한다)
  const 잡기 = spawnSync('python', ['-I', '-X', 'utf8', '-c', String.raw`
import sys, json, importlib.util
spec = importlib.util.spec_from_file_location("관문판", sys.argv[1]); g = importlib.util.module_from_spec(spec); spec.loader.exec_module(g)
print(json.dumps([g.표식잡기(sys.argv[2], "굽기전"), g.표식잡기(sys.argv[2], "굽기전")]))
`, path.join(뿌리, 'tools', '영상관문판.py'), path.join(편, '검수', '굽기전_20261201-1100')], { encoding: 'utf8' });
  assert.equal(잡기.status, 0, 잡기.stderr.slice(-1500));
  assert.deepEqual(JSON.parse(잡기.stdout), [true, false], 'GA3 — 같은 검수 폴더의 표식은 한 번만 잡힌다');
  const 관문판 = fs.readFileSync(path.join(뿌리, 'tools', '영상관문판.py'), 'utf8');
  assert.match(관문판.slice(관문판.indexOf('def 표식잡기'), 관문판.indexOf('def 시작그림')), /os\.open\([^)]*os\.O_CREAT \| os\.O_EXCL/, '다시3 GA1 — 있는지 보고 쓰는 두 단계가 아니라 배타 생성 한 번으로 잡는다(동시 두 실행)');
  // 다시2 GA1 — --최종 없이 부른 마감은 표식을 남기지 않는다
  const 마감폴더 = path.join(편, '검수', '마감_20261201-1200');
  const 잘못 = spawnSync('python', ['-X', 'utf8', path.join(뿌리, 'tools', '영상관문판.py'), path.join(편, '컷표.json'), '--관문', '마감', '--출력', path.join(마감폴더, '판')], { encoding: 'utf8', env: 이력끔 });
  assert.equal(잘못.status, 1); assert.ok(!fs.existsSync(path.join(마감폴더, '판지음.json')), '다시2 GA1 — 입력이 틀린 실행은 표식을 남기지 않는다');
  const 검수 = path.join(편, '검수', '굽기전_20261201-1000'); fs.mkdirSync(검수, { recursive: true }); fs.writeFileSync(path.join(검수, '판지음.json'), '{}');
  const r = spawnSync('python', ['-X', 'utf8', path.join(뿌리, 'tools', '영상관문판.py'), path.join(편, '컷표.json'), '--관문', '굽기전', '--출력', path.join(검수, '판')], { encoding: 'utf8', env: 이력끔 });
  assert.equal(r.status, 1, 'GA3 — 다른 실행이 표식을 만든 검수 폴더에는 짓지 않는다');
  assert.ok(!fs.existsSync(path.join(검수, '판')));
});

/* ── GPT 마감 검수(origin-261205-전체-video-gate-hear-and-compare-close) GE2 · GE3 — 판 도구 안올라가는지 · 메모자리 ── */
const 깃있음 = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;
// 판 도구를 numpy · Pillow 없이 불러 도우미만 돌린다(tests/마감귀.test.js의 판도구와 같은 셈)
function 판도구만(몸) {
  const 임 = 임시();
  try {
    for (const p of ['numpy/__init__.py', 'PIL/__init__.py', 'PIL/Image.py', 'PIL/ImageDraw.py', 'PIL/ImageFont.py']) {
      fs.mkdirSync(path.dirname(path.join(임, '빈모듈', p)), { recursive: true });
      fs.writeFileSync(path.join(임, '빈모듈', p), '');
    }
    const 앞 = ['import sys, json, os, pathlib, subprocess, importlib.util', 'sys.path.insert(0, sys.argv[2])',
      'spec = importlib.util.spec_from_file_location("판도구", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
      '임시 = pathlib.Path(sys.argv[3])'].join('\n');
    const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', `${앞}\n${몸}`, path.join(뿌리, 'tools', '영상관문판.py'), path.join(임, '빈모듈'), 임], { encoding: 'utf8', maxBuffer: 1 << 24, timeout: 120000 });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout.trim().split('\n').at(-1));
  } finally { fs.rmSync(임, { recursive: true, force: true }); }
}

test('GE2(마감 검수) — 판 도구 안올라가는지는 링크 자리도 묻는다: git이 추적하는 귀.json 심볼릭 링크가 저장소 밖을 가리켜도 막고(귀띄우기가 링크를 지우지 않는다), 무시되는 자리의 링크는 받는다', { skip: (!파이썬 || !깃있음) && 'git · 파이썬 없음' }, () => {
  const 나감 = 판도구만(`
저장소 = 임시 / "저장소"
assert subprocess.run(["git", "init", "-q", str(저장소)]).returncode == 0
(저장소 / ".gitignore").write_text(chr(10).join(["*.txt", "무시/", ""]), encoding="utf-8")
출력 = 저장소 / "판"
출력.mkdir(parents=True)
밖 = 임시 / "밖" / "귀.json"
밖.parent.mkdir(parents=True)
밖.write_text("{}", encoding="utf-8")
try:
    os.symlink(밖, 출력 / "귀.json")
except OSError:
    print(json.dumps({"건너뜀": True})); sys.exit(0)
subprocess.run(["git", "-C", str(저장소), "add", "판/귀.json"], check=True, capture_output=True)
못함 = []
일 = m.귀띄우기(저장소, 저장소 / "최종.mp4", 출력, 저장소 / "설정.json", 1, 못함)
무시 = 저장소 / "무시"
무시.mkdir()
os.symlink(밖, 무시 / "귀.json")
print(json.dumps({"건너뜀": False, "판정": m.안올라가는지([출력 / "귀.json", 출력 / "마감귀.오류.txt"]), "일": 일 is not None, "못함": 못함,
  "링크남음": os.path.islink(출력 / "귀.json"), "무시링크": m.안올라가는지([무시 / "귀.json"])}, ensure_ascii=False))
`);
  if (나감.건너뜀) return;
  assert.equal(나감.판정[0], false, JSON.stringify(나감.판정));
  assert.match(나감.판정[1], /무시 규칙에 걸리지 않아/);
  assert.equal(나감.일, false);
  assert.match(나감.못함.join('\n'), /마감귀를 띄우지 않음/);
  assert.equal(나감.링크남음, true, '추적되는 링크를 지우지 않는다');
  assert.deepEqual(나감.무시링크, [true, null], '무시되는 자리의 링크(대상이 저장소 밖)는 받는다');
});

test('GE3(마감 검수) — 판 도구 메모자리는 판 폴더에 실제로 지은 그림(그림_C01.jpg 따위)까지 묻는다: 판목록.json · 판_검사견본.png · 귀.json만 무시되는 폴더는 됨이 아니다', { skip: (!파이썬 || !깃있음) && 'git · 파이썬 없음' }, () => {
  const 나감 = 판도구만(`
저장소 = 임시 / "저장소"
assert subprocess.run(["git", "init", "-q", str(저장소)]).returncode == 0
(저장소 / ".gitignore").write_text(chr(10).join(["편/검수/*/메모/", "편/검수/*/판/판목록.json", "편/검수/*/판/판_검사견본.png", "편/검수/*/판/귀.json", ""]), encoding="utf-8")
자리 = 저장소 / "편" / "검수" / "마감_1"
(자리 / "판").mkdir(parents=True)
(자리 / "판" / "그림_C01.jpg").write_bytes(b"x")
열림 = m.메모자리(자리, 자리 / "판")
(저장소 / ".gitignore").write_text(chr(10).join(["편/검수/*/메모/", "편/검수/*/판/", ""]), encoding="utf-8")
닫힘 = m.메모자리(자리, 자리 / "판")
print(json.dumps({"열림": 열림, "닫힘": 닫힘}, ensure_ascii=False))
`);
  assert.equal(나감.열림.됨, false, JSON.stringify(나감.열림));
  assert.match(나감.열림.까닭, /그림_C01\.jpg|판_검사견본\.jpg/);
  assert.ok(나감.열림.확인한것.includes('판/그림_C01.jpg'));
  // 짓지 않는 견본 이름(판_검사견본.jpg)은 묻지 않는다 — 지은 그림만 개별로 무시한 폴더가 됨이 아니게 되는 일을 막는다(origin-261205-…-close-r2 GA4 · 옛 기대를 뒤집었다)
  assert.ok(!나감.열림.확인한것.includes('판/판_검사견본.jpg'));
  assert.equal(나감.닫힘.됨, true, JSON.stringify(나감.닫힘));
});
