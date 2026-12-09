'use strict';

// tools/오리지널5종제작.py의 순수 함수와 validate CLI 시험.
// 네트워크, 비밀키, GPU, FFmpeg, NumPy, Pillow 없이 돈다.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const TOOL = path.join(ROOT, 'tools', '오리지널5종제작.py');
const CANON = path.join(ROOT, 'docs', '캐릭터', '오리지널5종_화보_20261208', '캐릭터시트_정본.json');
const PYTHON = process.env.SYNK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

function cleanEnv(extra = {}) {
  const env = { ...process.env, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1', ...extra };
  if (!('FAL_KEY' in extra)) delete env.FAL_KEY;
  return env;
}

/** 도구를 모듈로 불러 파이썬 식을 돌린다. 입력은 표준 입력 JSON `d`로 받고 `out`에 담은 값을 돌려준다. */
function py(code, input = {}, env = {}) {
  const body = [
    'import importlib.util, json, sys',
    "spec_ = importlib.util.spec_from_file_location('orig5', sys.argv[1])",
    'm = importlib.util.module_from_spec(spec_)',
    'spec_.loader.exec_module(m)',
    "heavy = [n for n in ('numpy', 'PIL') if n in sys.modules]",
    "assert not heavy, f'불러오기만 했는데 무거운 모듈이 올라왔다: {heavy}'",
    'd = json.loads(sys.stdin.buffer.read())',
    code,
    "print(json.dumps(out, ensure_ascii=False))",
  ].join('\n');
  const res = spawnSync(PYTHON, ['-c', body, TOOL], {
    cwd: ROOT, encoding: 'utf8', input: JSON.stringify(input), env: cleanEnv(env),
  });
  assert.equal(res.error, undefined);
  assert.equal(res.status, 0, res.stderr);
  return JSON.parse(res.stdout);
}

const validate = (spec) => py('out = m.validate_spec(d)', spec);
const validateAll = (specs) => py('out = [m.validate_spec(s) for s in d]', specs);

function goodSpec(change = () => {}) {
  const spec = {
    episode: 'EP.04',
    slug: 'EP04_Solio_Secret_Folder',
    title_kr: '솔리오의 비밀 폴더가 들킨 날',
    title_en: 'When the Coldest One Keeps Every Memory',
    duration_sec: 30,
    bgm: { path: 'docs/홍보물/BGM/따뜻_118.wav', start_sec: 26.4 },
    lines: [
      { id: 'L01_mongle', char: 'mongle', start: 0.45, tts: '어? 솔리오, 이 반짝이는 폴더는 뭐야?', kr: '어? 솔리오, 넌 필요 없는 건 다 지운다며?\n이 반짝이는 폴더는 뭐야?', en: "Huh? Solio, you delete useless stuff!\nThen what's this glowing folder?" },
      { id: 'L02_solio', char: 'solio', start: 6.1, tts: '[calmly] 효율성 점수는 0점입니다.', kr: '효율성 점수는 0점입니다.', en: 'Efficiency score: zero.' },
      { id: 'L03_solio', char: 'solio', start: 9, tts: '하지만, 삭제 권한은 잠가 두었습니다.', kr: '…하지만, 삭제 권한은 잠가 두었습니다.', en: '...Still, I locked delete access.' },
      { id: 'L04_bito', char: 'bito', start: 12, tts: '삐빅! 첫 점프 기록까지?', kr: '삐빅! 내 첫 점프 기록까지\n몰래 저장해 둔 거야?!', en: 'Beep! You secretly saved\nmy very first jump too?!' },
      { id: 'L05_bito', char: 'bito', start: 15, tts: '스캔! 진짜네!', kr: '스캔! 진짜네!', en: 'Scan! It really is!' },
      { id: 'L06_noya', char: 'noya', start: 17, tts: '어머, 제일 다정한 건 솔리오였네.', kr: '어머, 차가운 척하더니\n제일 다정한 건 솔리오였네.', en: "Look at you, acting all cold,\nwhen you're the softest one here." },
      { id: 'L07_yuzu', char: 'yuzu', start: 21, tts: '하나도 안 잃어버렸네요.', kr: '아이고, 우리 기억\n하나도 안 잃어버렸네요.', en: 'Oh my, you never let go\nof a single memory of ours.' },
      { id: 'L08_yuzu', char: 'yuzu', start: 24, tts: '고마워요.', kr: '고마워요.', en: 'Thank you.' },
      { id: 'L09_solio', char: 'solio', start: 26, tts: '별말씀을요.', kr: '별말씀을요.', en: 'Not at all.' },
    ],
    sfx: [{ file: 'mongle_curious.mp3', start: 0.12, gain_db: -8, label: 'mongle_curious' }],
    cover: { frame_sec: 27.5, brand: 'SYNK Original 5', headline: 'The secret folder', subline: 'he locked forever' },
    platforms: { youtubeShorts: { title: 'The secret folder | SYNK Original 5', tags: ['#SYNK'] } },
  };
  change(spec);
  return spec;
}

function withSpecFile(content, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orig5_'));
  try {
    const file = path.join(dir, 'episode.json');
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content), 'utf8');
    return fn(file, dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const cli = (args, env) => spawnSync(PYTHON, [TOOL, ...args], { cwd: ROOT, encoding: 'utf8', env: cleanEnv(env) });

test('정상 스펙이 통과하고, 이어 말하는 솔리오와 비토만 둘째 줄부터 기동음을 뺀다', () => {
  const result = validate(goodSpec());
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.deepEqual(
    result.voicePlan.filter((v) => v.noPing).map((v) => v.id),
    ['L03_solio', 'L05_bito'],
    '이어 말하는 유주와, 사이에 다른 화자가 낀 솔리오(L09)는 그대로 둔다',
  );
});

test('정본 목소리 값이 바이블 JSON과 같고 요청 본문에 그대로 실린다', () => {
  const canon = JSON.parse(fs.readFileSync(CANON, 'utf8'));
  const { voices, requests } = py(
    "out = {'voices': m.VOICES, 'requests': [m.build_voice_request(d['lines'], i) for i in range(len(d['lines']))]}",
    goodSpec((s) => { s.lines[7].preset = 'happy'; }),
  );
  assert.deepEqual(Object.keys(voices).sort(), canon.characters.map((c) => c.id).sort());
  for (const { id, soundDesign: { voice } } of canon.characters) {
    const mine = voices[id];
    assert.equal(mine.provider, voice.provider, id);
    assert.equal(mine.model, voice.model, id);
    assert.equal(mine.voice_id, voice.voiceId, id);
    if (voice.provider === 'typecast') {
      assert.equal(mine.tempo, voice.params.tempo, id);
      assert.equal(mine.target_lufs, voice.params.requestLufs, id);
      assert.equal(mine.preset, voice.params.emotionPreset || voice.params.emotionType, id);
    } else {
      assert.equal(mine.speed, voice.params.speed, id);
      assert.equal(mine.stability, voice.params.stability, id);
      assert.equal(mine.similarity_boost, voice.params.similarityBoost, id);
      assert.equal(mine.style, voice.params.style, id);
    }
  }
  assert.ok(voices.noya.speed >= 1, '노야는 감속하지 않는다');

  const [mongle, solio, , bito, , noya, yuzu, yuzuHappy] = requests.map((r) => r.body);
  assert.deepEqual(mongle.output, { audio_format: 'wav', audio_tempo: 1, target_lufs: -26 });
  assert.deepEqual(mongle.prompt, { emotion_type: 'preset', emotion_preset: 'normal', emotion_intensity: 1 });
  assert.equal(solio.voice_settings.speed, 0.96);
  assert.equal(noya.voice_settings.speed, 1.06);
  assert.equal(yuzu.output.audio_tempo, 0.98);
  assert.equal(yuzuHappy.prompt.emotion_preset, 'happy', '스펙의 preset이 기본값을 이긴다');
  assert.equal(bito.prompt.emotion_type, 'smart');
  assert.equal(bito.prompt.previous_text, '하지만, 삭제 권한은 잠가 두었습니다.');
  assert.equal(bito.prompt.next_text, '스캔! 진짜네!');
});

test('대외 글의 AI 도구 이름, 가운뎃점, 줄표를 자리마다 막는다', () => {
  const cases = [
    ['HappyWan', (s, t) => { s.title_en = `Made with ${t}`; }, 'title_en'],
    ['happy-wan', (s, t) => { s.platforms.youtubeShorts.tags.push(`#${t}`); }, 'platforms.youtubeShorts.tags[1]'],
    ['ElevenLabs', (s, t) => { s.lines[0].en = `Voice by ${t}`; }, 'lines[0].en'],
    ['Eleven Labs', (s, t) => { s.lines[0].en = `Voice by ${t}`; }, 'lines[0].en'],
    ['Suno', (s, t) => { s.lines[1].kr = `${t}로 만든 노래`; }, 'lines[1].kr'],
    ['SunoPro', (s, t) => { s.title_kr = `${t} 노래`; }, 'title_kr'],
    ['TYPECAST', (s, t) => { s.cover.subline = t; }, 'cover.subline'],
    ...['Seedream', 'Seedance', 'RIFE', 'fal.ai', 'Kling', 'Sora', 'Runway'].map((name) => [
      name, (s, t) => { s.platforms.x = { post: `Built on ${t} today` }; }, 'platforms.x.post']),
    ['·', (s, t) => { s.title_kr = `솔리오 ${t} 몽글`; }, 'title_kr'],
    ['ㆍ', (s, t) => { s.lines[0].kr = `솔리오 ${t} 몽글`; }, 'lines[0].kr'],
    ['—', (s, t) => { s.cover.headline = `The folder ${t} locked`; }, 'cover.headline'],
  ];
  const results = validateAll(cases.map(([token, put]) => goodSpec((s) => put(s, token))));
  results.forEach((result, i) => {
    const [token, , where] = cases[i];
    assert.equal(result.ok, false, token);
    assert.ok(result.errors.some((e) => e.startsWith(`${where}: 대외 글에 쓸 수 없는 표현`)), `${token}: ${result.errors}`);
  });

  const harmless = validate(goodSpec((s) => {
    s.title_en = 'A sprinkling of strife and twinkling stars';
    s.sfx[0].label = 'Suno 원본 · 내부 이름표';
  }));
  assert.deepEqual(harmless.errors, [], '보통 낱말 속 글자와 내부 이름표는 막지 않는다');
});

test('BGM 빈 마디와 겹치는 구간은 막고 안전 구간은 통과시킨다', () => {
  const cases = [
    ['docs/홍보물/BGM/밝은_052.wav', 16, 30, true],
    ['docs\\홍보물\\BGM\\밝은_052.wav', 16, 30, true],
    ['docs/홍보물/BGM/밝은_052.wav'.normalize('NFD'), 16, 30, true],
    ['docs/홍보물/BGM/밝은_052.wav', 30.2, 18, false],
    ['docs/홍보물/BGM/밝은_052.wav', 0, 29, false],
    ['docs/홍보물/BGM/밝은_052.wav', 33, 18, true],
    ['docs/홍보물/BGM/따뜻_118.wav', 26.4, 30, false],
    ['docs/홍보물/BGM/따뜻_118.wav', 40, 30, true],
    ['docs/홍보물/BGM/따뜻_118.wav', 90, 10, true],
    ['docs/홍보물/BGM/시티팝_147.wav', 0, 30, true],
    ['docs/홍보물/BGM/시티팝_147.wav', 27, 45, false],
    ['docs/홍보물/BGM/퀴즈120_테크팝_f4f3682d.wav', 10.75, 26.5, false],
    ['docs/홍보물/BGM/퀴즈120_테크팝_f4f3682d.wav', 10.75, 27, true],
    ['docs/홍보물/BGM/퀴즈120_테크팝_f4f3682d.wav', 110, 30, true],
  ];
  const results = validateAll(cases.map(([file, start, duration]) => goodSpec((s) => {
    s.bgm = { path: file, start_sec: start };
    s.duration_sec = duration;
    s.lines = s.lines.slice(0, 1);
    s.cover.frame_sec = 1;
  })));
  results.forEach((result, i) => {
    const label = cases[i].join(' ');
    assert.equal(result.errors.some((e) => e.includes('빈 마디')), cases[i][3], label);
    assert.equal(result.ok, !cases[i][3], `${label}: ${result.errors}`);
  });
});

test('자막 줄 수와 글자 수, 화자, 시작 시각, 길이 오류를 각각 막는다', () => {
  const cases = [
    ['한글 세 줄', /lines\[0\]\.kr: 자막은 최대 2줄/, (s) => { s.lines[0].kr = '하나\n둘\n셋'; }],
    ['영문 세 줄(\\N)', /lines\[0\]\.en: 자막은 최대 2줄/, (s) => { s.lines[0].en = 'one\\Ntwo\\Nthree'; }],
    ['한글 27자', /lines\[0\]\.kr: 한 줄은 최대 26자/, (s) => { s.lines[0].kr = '가'.repeat(27); }],
    ['영문 47자', /lines\[0\]\.en: 한 줄은 최대 46자/, (s) => { s.lines[0].en = `ok\n${'a'.repeat(47)}`; }],
    ['화자 오타', /lines\[0\]\.char: 화자는/, (s) => { s.lines[0].char = 'mongel'; }],
    ['시각 역전', /lines\[2\]\.start: 시작 시각이 앞 대사보다 늦어야/, (s) => { s.lines[2].start = 3; }],
    ['영상 길이 초과', /lines\[8\]\.start: 영상 길이/, (s) => { s.lines[8].start = 30; }],
    ['같은 이름', /lines\[1\]\.id: 같은 이름/, (s) => { s.lines[1].id = 'L01_mongle'; }],
    ['경로가 든 이름', /lines\[0\]\.id/, (s) => { s.lines[0].id = '../밖'; }],
    ['짧은 영상', /duration_sec/, (s) => { s.duration_sec = 4.9; }],
    ['긴 영상', /duration_sec/, (s) => { s.duration_sec = 45.1; }],
    ['없는 감정', /lines\[0\]\.preset/, (s) => { s.lines[0].preset = 'excited'; }],
    ['커버 한글', /cover\.headline/, (s) => { s.cover.headline = '비밀 폴더'; }],
    ['객체가 아닌 대사', /lines\[0\]: 객체/, (s) => { s.lines[0] = '안녕'; }],
  ];
  const results = validateAll(cases.map(([, , change]) => goodSpec(change)));
  results.forEach((result, i) => {
    assert.equal(result.ok, false, cases[i][0]);
    assert.ok(result.errors.some((e) => cases[i][1].test(e)), `${cases[i][0]}: ${result.errors}`);
  });
  const edge = validate(goodSpec((s) => {
    s.lines[0].kr = `${'가'.repeat(26)}\n${'나'.repeat(26)}`;
    s.lines[0].en = `${'a'.repeat(46)}\n${'b'.repeat(46)}`;
  }));
  assert.deepEqual(edge.errors, [], '한도에 딱 맞는 글은 통과한다');
});

test('ASS 시간 꼴, 겹침 자르기, 한 줄과 두 줄의 화자 높이, 명령 글자 막기', () => {
  const data = py(`
ends = {'A': 3.5, 'B': 5.0, 'C': 12.0}
out = {
  'times': [m.ass_time(v) for v in (0, 5, 5999, 6000, 366105)],
  'spans': m.clamp_subtitles([(1.0, 3.5), (3.0, 5.0), (8.0, 12.0)], 10.0),
  'kr': m.build_ass(d, ends, 'kr'), 'en': m.build_ass(d, ends, 'en'),
}`, goodSpec((s) => {
    s.duration_sec = 10;
    s.lines = [
      { id: 'A', char: 'mongle', start: 1, tts: '하나', kr: '첫 줄\n둘째 줄', en: 'one\ntwo' },
      { id: 'B', char: 'solio', start: 3, tts: '둘', kr: '한 줄', en: 'single' },
      { id: 'C', char: 'bito', start: 8, tts: '셋', kr: '{\\pos(0,0)}끝', en: 'end' },
    ];
  }));
  assert.deepEqual(data.times, ['0:00:00.00', '0:00:00.05', '0:00:59.99', '0:01:00.00', '1:01:01.05']);
  assert.deepEqual(data.spans, [[100, 295], [300, 500], [800, 1000]]);

  const events = (text) => text.split('\n').filter((l) => l.startsWith('Dialogue:')).map((l) => l.slice(10).split(','));
  const speakers = (text) => events(text).filter((e) => ['mongle', 'solio', 'bito'].includes(e[3]));
  assert.deepEqual(speakers(data.kr).map((e) => [e[7], e[9]]), [['436', '몽글'], ['378', '솔리오'], ['378', '비토']]);
  assert.deepEqual(speakers(data.en).map((e) => [e[7], e[9]]), [['486', 'MONGLE'], ['426', 'SOLIO'], ['426', 'BITO']]);
  assert.match(data.kr, /^Style: Text,SUIT SemiBold,52,.*,2,40,40,300,1$/m);
  assert.match(data.en, /^Style: Text,Inter Tight SemiBold,52,.*,2,40,40,355,1$/m);
  assert.deepEqual(events(data.kr)[1].slice(1, 3), ['0:00:01.00', '0:00:02.95'], '다음 대사 0.05초 전에 끝난다');
  assert.ok(data.kr.includes(',,첫 줄\\N둘째 줄\n'));
  assert.ok(!/[^\\]\{\\pos/.test(data.kr), '글 속 중괄호는 자막 명령이 되지 않는다');
  const mark = events(data.en).at(-1);
  assert.deepEqual([mark[1], mark[2], mark[3]], ['0:00:07.80', '0:00:10.00', 'Watermark']);
  assert.ok(mark.slice(9).join(',').endsWith('SYNK'));
});

test('덕킹 곡선과 목소리 대 배경음악 차이를 재고 13 dB 미만을 막는다', () => {
  const data = py(`
import math
rate, dur = m.ENVELOPE_RATE, 12.0
spans = [(2.0, 4.0), (6.0, 8.0)]
env = m.duck_envelope(dur, spans)
db = lambda t: round(20 * math.log10(env[int(t * rate)]), 2)
voice = [0.2 if any(a <= i / rate < b for a, b in spans) else 0.0 for i in range(int(dur * rate))]
bgm = [0.2 * e for e in env]
def gate(v):
    try:
        m.check_margin(v)
        return True
    except m.ToolError:
        return False
out = {
  'len': len(env), 'db': [db(t) for t in (2.0, 3.0, 3.99, 5.0, 6.0)], 'first': env[0], 'last': env[-1],
  'midFade': env[int((dur - 0.7) * rate)] / env[int(10.0 * rate)],
  'step': max(abs(a - b) for a, b in zip(env, env[1:])),
  'margin': m.voice_over_bgm_db(voice, bgm, spans, rate),
  'loud': m.voice_over_bgm_db(voice, [x * 10 ** (9 / 20) for x in bgm], spans, rate),
  'gates': [gate(v) for v in (21.5, 13.0, 12.99, float('nan'))],
}`);
  assert.equal(data.len, 2400);
  assert.deepEqual(data.db, [-21.5, -21.5, -21.5, -14.5, -21.5], '대사 첫 음절부터 다 내려가 있다');
  assert.equal(data.first, 0);
  assert.ok(data.last < 0.001);
  assert.ok(Math.abs(data.midFade - 0.5) < 0.01);
  assert.ok(data.step < 0.01, '크기가 계단처럼 튀지 않는다');
  assert.ok(data.margin >= 18, `대사 구간 차이 ${data.margin}`);
  assert.ok(Math.abs(data.margin - 21.5) < 0.05);
  assert.ok(data.loud < 13);
  assert.deepEqual(data.gates, [true, true, false, false]);
});

test('영상 제출 본문은 정해진 칸만 담고 키가 새지 않는다', () => {
  const secret = 'fake-id-0000:fake-secret-value-1234567890';
  const data = py(`
import os, tempfile, pathlib
key = m.load_key('FAL_KEY', 'none.txt')
urls = [f'https://v3.fal.media/files/{i}.webp' for i in range(12)]
payload = m.build_happywan_payload('Image 1 waves.', urls, 29.4)
def fails(fn):
    try:
        fn()
        return False
    except m.ToolError:
        return True
with tempfile.TemporaryDirectory() as tmp:
    target = pathlib.Path(tmp) / 'a.json'
    m.write_json(target, {'note': 'boom ' + key})
    written = target.read_text(encoding='utf-8')
out = {
  'payload': payload, 'loaded': key == os.environ['FAL_KEY'], 'redacted': m.redact('HTTP 401 Key ' + key), 'written': written,
  'bad': [
    fails(lambda: m.build_happywan_payload('x', [], 10)),
    fails(lambda: m.build_happywan_payload('x', urls * 5, 10)),
    fails(lambda: m.build_happywan_payload(' ', urls, 10)),
    fails(lambda: m.build_happywan_payload('x', ['http://a/b.png'], 10)),
    fails(lambda: m.build_happywan_payload('x', urls, 45.5)),
    fails(lambda: m.queue_url('https://queue.fal.run.evil.example/x')),
  ],
  'keys': [m.parse_key_text('\\ufeff# 메모\\nFAL_KEY="abc:def"\\n'), m.parse_key_text('첫키\\n이름 둘째키\\n', 'last')],
}`, {}, { FAL_KEY: secret });
  assert.deepEqual(data.payload, {
    prompt: 'Image 1 waves.',
    reference_image_urls: Array.from({ length: 12 }, (_, i) => `https://v3.fal.media/files/${i}.webp`),
    duration: 30, resolution: '720p', aspect_ratio: '9:16', audio: false,
  });
  assert.equal(data.loaded, true);
  assert.deepEqual(data.bad, [true, true, true, true, true, true]);
  assert.deepEqual(data.keys, ['abc:def', '둘째키']);
  delete data.loaded;
  assert.ok(!JSON.stringify(data).includes(secret), '본문, 기록, 오류 글 어디에도 키가 없다');
});

test('validate CLI는 정상 0, 위반 1로 끝나고 --json이 그대로 읽힌다', () => {
  withSpecFile(goodSpec(), (file) => {
    const ok = cli(['validate', '--스펙', file, '--json']);
    assert.equal(ok.status, 0, ok.stderr);
    const parsed = JSON.parse(ok.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.voicePlan.length, 9);
    assert.equal(cli(['validate', '--스펙', file]).status, 0);
  });
  withSpecFile(goodSpec((s) => { s.title_en = 'Made with Suno'; }), (file) => {
    const bad = cli(['validate', '--스펙', file, '--json']);
    assert.equal(bad.status, 1);
    const parsed = JSON.parse(bad.stdout);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.errors.length, 1);
    assert.match(parsed.errors[0], /title_en.*Suno/);
    const plain = cli(['validate', '--스펙', file], { PYTHONUTF8: '0', PYTHONIOENCODING: 'cp949' });
    assert.equal(plain.status, 1);
    assert.match(plain.stderr, /오류: title_en/, 'UTF-8이 아닌 콘솔 설정에서도 글이 깨지지 않는다');
  });
  for (const broken of ['{ 깨진', '[]']) {
    withSpecFile(broken, (file) => {
      const res = cli(['validate', '--스펙', file, '--json']);
      assert.equal(res.status, 1);
      assert.equal(JSON.parse(res.stdout).ok, false);
    });
  }
  assert.equal(cli(['validate', '--스펙', path.join(os.tmpdir(), '없는_스펙.json'), '--json']).status, 1);
});

test('위반 스펙은 음성 굽기와 영상 제출도 시작 전에 막고, 만든 음성은 다시 굽지 않는다', () => {
  withSpecFile(goodSpec((s) => { s.lines[0].en = 'Voice by ElevenLabs'; }), (file, dir) => {
    for (const command of ['bake-voices', 'mix-audio', 'submit-happywan']) {
      const folder = path.join(dir, command);
      const res = cli([command, '--스펙', file, '--폴더', folder, '--json']);
      assert.equal(res.status, 1, command);
      assert.match(JSON.parse(res.stdout).errors[0], /ElevenLabs/);
      assert.equal(fs.existsSync(folder), false, `${command}은 폴더도 만들지 않는다`);
    }
  });
  withSpecFile(goodSpec(), (file, dir) => {
    const done = path.join(dir, '오디오', '대사');
    fs.mkdirSync(done, { recursive: true });
    for (const { id } of goodSpec().lines) fs.writeFileSync(path.join(done, `${id}.wav`), 'done');
    const res = cli(['bake-voices', '--스펙', file, '--폴더', dir, '--json'], { HOME: dir, USERPROFILE: dir });
    assert.equal(res.status, 0, res.stdout);
    const out = JSON.parse(res.stdout);
    // 빈 목록이면 every가 거짓으로 통과하므로 줄 수부터 맞춘다.
    assert.equal(out.lines.length, goodSpec().lines.length);
    assert.ok(out.lines.every((l) => l.status === 'skipped'));

    const inner = py(`
import argparse
paid = []
m.synthesize = lambda *a: paid.append(a) or b'RIFF' + bytes(2000)
m.run = lambda *a, **k: (_ for _ in ()).throw(AssertionError('후처리를 부르면 안 된다'))
res = m.cmd_bake_voices(argparse.Namespace(spec=d['file'], folder=d['dir'], overwrite=False))
out = {'lines': res['lines'], 'paid': len(paid)}`, { file, dir });
    assert.equal(inner.lines.length, goodSpec().lines.length);
    assert.ok(inner.lines.every((l) => l.status === 'skipped'));
    assert.equal(inner.paid, 0, '유료 음성 요청은 한 번도 나가지 않는다');
  });
});

// ── GPT 교차 검수 지적 재현 시험 ─────────────────────────────────────────────
// 네트워크, 외부 도구, 유료 API는 모두 가짜로 바꿔 끼운다. 「Crash」는 프로세스가 그 자리에서 끊긴 것을 흉내 낸다.

const HARNESS = String.raw`
import argparse, hashlib, json, os, pathlib, shutil, wave, struct, math
class Crash(BaseException):
    pass
calls = {'send_json': [], 'send': [], 'run': [], 'synth': 0, 'status': [], 'bodies': []}
def attempt(fn):
    try:
        return {'ok': True, 'value': fn()}
    except m.ToolError as exc:
        return {'ok': False, 'error': str(exc)}
folder = pathlib.Path(d['dir']) if 'dir' in d else None
def jobs_states():
    path = folder / '영상' / 'EP04_Solio_Secret_Folder_제출기록.json'
    return [j.get('state') for j in json.loads(path.read_text(encoding='utf-8'))] if path.is_file() else []
def fake_submit(post=None):
    def send_json(method, url, what, headers=None, body=None, timeout=120, authed=True):
        calls['send_json'].append([method, url, timeout])
        if url == m.FAL_UPLOAD_URL:
            n = len(calls['send_json'])
            return {'file_url': f'https://v3.fal.media/files/new{n}.png', 'upload_url': f'https://upload.example/{n}'}
        if url == m.HAPPYWAN_URL:
            calls['bodies'].append(json.loads(body))
            calls['beforePost'] = jobs_states()
            return post() if post else {'request_id': 'req_ABCDEFGH12345'}
        if url.endswith('/status'):
            calls['status'].append(jobs_states())
            return {'status': 'COMPLETED'}
        return {'video': {'url': 'https://v3.fal.media/files/out.mp4'}}
    def send(method, url, what, headers=None, body=None, timeout=120, authed=True):
        calls['send'].append([method, url])
        return b'' if method == 'PUT' else b'\0\0\0\x18ftypmp42' + bytes(64)
    def run(args, timeout, cwd=None, what=''):
        calls['run'].append([str(a) for a in args])
    m.send_json, m.send, m.run = send_json, send, run
def posts():
    return sum(1 for c in calls['send_json'] if c[1] == m.HAPPYWAN_URL)
def uploads():
    return sum(1 for c in calls['send_json'] if c[1] == m.FAL_UPLOAD_URL)
def submit_args(**kw):
    base = dict(spec=d['file'], folder=d['dir'], max_refs=12, key_file=None, wait_minutes=1, resubmit=False, smooth=True)
    base.update(kw)
    return argparse.Namespace(**base)
def fake_bake(crash=False):
    def synth(provider, request):
        calls['synth'] += 1
        if crash:
            calls['inflight'] = json.loads((folder / '오디오' / '대사' / '굽기기록.json').read_text(encoding='utf-8'))
            raise Crash()
        return b'RIFF' + request['body']['text'].encode('utf-8') + bytes(2000)
    class Proc:
        stdout = b'{"ok": true}'
        stderr = b''
    def run(args, timeout, cwd=None, what=''):
        args = [str(a) for a in args]
        shutil.copyfile(args[args.index('--입력') + 1], args[args.index('--출력') + 1])
        return Proc()
    m.synthesize, m.run = synth, run
def bake_args(**kw):
    base = dict(spec=d['file'], folder=d['dir'], overwrite=False)
    base.update(kw)
    return argparse.Namespace(**base)
def write_tone(path, seconds, silent=(), amp=0.3, rate=48000):
    frames = bytearray()
    for i in range(int(seconds * rate)):
        t = i / rate
        v = 0 if any(a <= t < b for a, b in silent) else int(amp * 32767 * math.sin(2 * math.pi * 220 * t))
        frames += struct.pack('<h', v)
    with wave.open(str(path), 'wb') as handle:
        handle.setnchannels(1); handle.setsampwidth(2); handle.setframerate(rate); handle.writeframes(bytes(frames))
`;

const pyH = (code, input = {}, env = {}) => py(`${HARNESS}\n${code}`, input, env);
const FAKE_KEY = 'fake-id-0000:fake-secret-value-1234567890';

function withEpisode(change, fn) {
  return withSpecFile(goodSpec(change), (file, dir) => fn(file, dir));
}

test('GA1 GA2: 60fps 보정은 --모드 60fps를 적고, 제출은 보내기 전 잠금과 접수 직후 기록으로 두 번 결제하지 않는다', () => {
  withEpisode((s) => { s.happywan = { prompt: 'Image 1 waves.' }; }, (file, dir) => {
    fs.mkdirSync(path.join(dir, '참조이미지'));
    fs.writeFileSync(path.join(dir, '참조이미지', 'a.png'), 'png-bytes');
    const out = pyH(`
def crash_post():
    raise Crash()
fake_submit(crash_post)
try:
    m.cmd_submit_happywan(submit_args())
    crashed = False
except Crash:
    crashed = True
first = {'crashed': crashed, 'beforePost': calls['beforePost'], 'posts': posts(), 'states': jobs_states()}
fake_submit()
again = attempt(lambda: m.cmd_submit_happywan(submit_args()))
again_posts = posts() - first['posts']
fake_submit()
done = m.cmd_submit_happywan(submit_args(resubmit=True))
smooth = [c for c in calls['run'] if 'smooth' in c]
out = {'first': first, 'again': again, 'againPosts': again_posts, 'resubmitPosts': posts() - first['posts'],
       'statusSeen': calls['status'], 'final': jobs_states(), 'smooth': smooth, 'done': done}`,
    { file, dir }, { FAL_KEY: FAKE_KEY });
    assert.equal(out.first.crashed, true);
    assert.deepEqual(out.first.beforePost, ['submitting'], 'POST 전에 잠금 기록이 먼저 남는다');
    assert.deepEqual(out.first.states, ['submitting']);
    assert.equal(out.again.ok, false);
    assert.match(out.again.error, /--다시제출/);
    assert.equal(out.againPosts, 0, '잠금이 남아 있으면 묻지 않고 다시 결제하지 않는다');
    assert.equal(out.resubmitPosts, 1);
    assert.deepEqual(out.statusSeen[0], ['submitting', 'submitted'], '상태를 묻기 전에 접수 번호가 저장돼 있다');
    assert.deepEqual(out.final, ['submitting', 'done']);
    assert.equal(out.smooth.length, 1);
    const args = out.smooth[0];
    const at = args.indexOf('--모드');
    assert.ok(at > 0, `보정 인자에 --모드가 없다: ${args}`);
    assert.equal(args[at + 1], '60fps');
    assert.deepEqual(args.slice(args.indexOf('--크기'), args.indexOf('--크기') + 2), ['--크기', '1080x1920']);
  });
});

test('GA2: 서버가 분명히 거절한 제출은 잠금을 풀고, 같은 내용으로 이미 받은 작업은 다시 내지 않는다', () => {
  withEpisode((s) => { s.happywan = { prompt: 'Image 1 waves.' }; }, (file, dir) => {
    fs.mkdirSync(path.join(dir, '참조이미지'));
    fs.writeFileSync(path.join(dir, '참조이미지', 'a.png'), 'png-bytes');
    const out = pyH(`
def reject():
    raise m.ApiError('영상 생성 제출 실패(HTTP 422): bad', 422)
fake_submit(reject)
rejected = attempt(lambda: m.cmd_submit_happywan(submit_args(smooth=False)))
after_reject = jobs_states()
fake_submit()
ok = m.cmd_submit_happywan(submit_args(smooth=False))
before = posts()
again = m.cmd_submit_happywan(submit_args(smooth=False))
out = {'rejected': rejected, 'afterReject': after_reject, 'final': jobs_states(), 'repost': posts() - before,
       'same': ok['requestId'] == again['requestId']}`,
    { file, dir }, { FAL_KEY: FAKE_KEY });
    assert.equal(out.rejected.ok, false);
    assert.deepEqual(out.afterReject, ['failed']);
    assert.deepEqual(out.final, ['failed', 'done']);
    assert.equal(out.repost, 0);
    assert.equal(out.same, true);
  });
});

test('GA5: 지시문이 25000자를 넘으면 참조 이미지를 밖에 올리기 전에 멈춘다', () => {
  withEpisode((s) => { s.happywan = { prompt: 'x'.repeat(25001) }; }, (file, dir) => {
    fs.mkdirSync(path.join(dir, '참조이미지'));
    fs.writeFileSync(path.join(dir, '참조이미지', 'a.png'), 'png-bytes');
    const out = pyH(`
fake_submit()
res = attempt(lambda: m.cmd_submit_happywan(submit_args()))
out = {'res': res, 'network': len(calls['send_json']) + len(calls['send']),
       'cache': (folder / '참조이미지' / 'expr_fal_urls.json').exists()}`, { file, dir }, { FAL_KEY: FAKE_KEY });
    assert.equal(out.res.ok, false);
    assert.match(out.res.error, /25000자/);
    assert.equal(out.network, 0, '거절될 스펙으로는 어떤 요청도 나가지 않는다');
    assert.equal(out.cache, false);
  });
});

test('GA6: 지문이 없는 옛 문자열 캐시는 다시 쓰지 않고 새로 올려 {url, sha256}로 바꾼다', () => {
  withEpisode((s) => { s.happywan = { prompt: 'Image 1 waves.' }; }, (file, dir) => {
    fs.mkdirSync(path.join(dir, '참조이미지'));
    fs.writeFileSync(path.join(dir, '참조이미지', 'a.png'), 'png-bytes-new');
    fs.writeFileSync(path.join(dir, '참조이미지', 'expr_fal_urls.json'), JSON.stringify({ 'a.png': 'https://v3.fal.media/files/old.png' }));
    const out = pyH(`
fake_submit()
m.cmd_submit_happywan(submit_args(smooth=False))
first_uploads = uploads()
cache = json.loads((folder / '참조이미지' / 'expr_fal_urls.json').read_text(encoding='utf-8'))
out = {'uploads': first_uploads, 'cache': cache, 'sent': calls['bodies'][0]['reference_image_urls'],
       'sha': hashlib.sha256(b'png-bytes-new').hexdigest()}`, { file, dir }, { FAL_KEY: FAKE_KEY });
    assert.equal(out.uploads, 1);
    assert.equal(out.cache['a.png'].sha256, out.sha);
    assert.match(out.cache['a.png'].url, /^https:\/\/v3\.fal\.media\/files\/new/);
    assert.deepEqual(out.sent, [out.cache['a.png'].url], '옛 주소는 제출 본문에 실리지 않는다');
  });
});

test('GA7: 정본 표정컷 자동 선택에서 --최대참조가 등장 화자 수보다 작으면 멈춘다', () => {
  const out = pyH(`
import tempfile
with tempfile.TemporaryDirectory() as tmp:
    sheets = pathlib.Path(tmp) / 'sheets'
    sheets.mkdir()
    for char in m.VOICES:
        for n in (1, 2):
            (sheets / f'{char}_0{n}_pose.webp').write_bytes(b'x')
    m.EXPRESSION_DIR = sheets
    episode = pathlib.Path(tmp) / 'ep'
    episode.mkdir()
    small = attempt(lambda: m.select_references(d, episode, episode, 4))
    exact = [p.name.split('_')[0] for p in m.select_references(d, episode, episode, 5)]
out = {'small': small, 'exact': exact}`, goodSpec());
  assert.equal(out.small.ok, false);
  assert.match(out.small.error, /5명.*--최대참조가 4장/);
  assert.deepEqual([...new Set(out.exact)].sort(), ['bito', 'mongle', 'noya', 'solio', 'yuzu']);
});

test('GA18: 짧은 --대기분에서도 잠과 상태 조회 시간이 남은 시간을 넘지 않는다', () => {
  const out = pyH(`
clock = [0.0]
sleeps, timeouts = [], []
m.time.monotonic = lambda: clock[0]
def fake_sleep(sec):
    sleeps.append(sec)
    clock[0] += sec
m.time.sleep = fake_sleep
def status(method, url, what, headers=None, body=None, timeout=120, authed=True):
    timeouts.append(timeout)
    return {'status': 'IN_PROGRESS'}
m.send_json = status
job = {'status_url': 'https://queue.fal.run/x/requests/abc/status', 'response_url': 'https://queue.fal.run/x/requests/abc'}
try:
    m.wait_for_result(job, 'k', 12, 10)
    err = None
except m.ApiError as exc:
    err = str(exc)
out = {'sleeps': sleeps, 'timeouts': timeouts, 'err': err, 'clock': clock[0]}`);
  assert.deepEqual(out.sleeps, [10, 2]);
  assert.deepEqual(out.timeouts, [12, 5, 5]);
  assert.ok(out.clock <= 12, `한도 12초를 넘겨 잤다: ${out.clock}`);
  assert.match(out.err, /기다리는 시간이 지났습니다/);
});

test('GA3: 유료 음성 요청이 나간 뒤 원음 저장 전에 끊기면 --덮어쓰기 없이 다시 결제하지 않는다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`
fake_bake(crash=True)
try:
    m.cmd_bake_voices(bake_args())
except Crash:
    pass
inflight = calls['inflight']['L01_mongle']
fake_bake()
before = calls['synth']
blocked = attempt(lambda: m.cmd_bake_voices(bake_args()))
blocked_paid = calls['synth'] - before
res = m.cmd_bake_voices(bake_args(overwrite=True))
out = {'inflight': inflight, 'blocked': blocked, 'blockedPaid': blocked_paid,
       'rebaked': [l['status'] for l in res['lines']], 'paid': calls['synth'] - before}`, { file, dir });
    assert.equal(out.inflight.state, 'in_flight');
    assert.match(out.inflight.line_fp, /^[0-9a-f]{64}$/);
    assert.equal(out.blocked.ok, false);
    assert.match(out.blocked.error, /L01_mongle.*--덮어쓰기/s);
    assert.equal(out.blockedPaid, 0);
    assert.equal(out.rebaked.length, 9);
    assert.ok(out.rebaked.every((s) => s === 'baked'));
    assert.equal(out.paid, 9);
  });
});

test('GA3: 원음은 저장됐는데 후처리 전에 끊긴 줄은 결제 없이 그 원음을 다시 쓴다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`
fake_bake()
real_run = m.run
def broken(*a, **k):
    raise Crash()
m.run = broken
try:
    m.cmd_bake_voices(bake_args())
except Crash:
    pass
state = json.loads((folder / '오디오' / '대사' / '굽기기록.json').read_text(encoding='utf-8'))['L01_mongle']['state']
m.run = real_run
before = calls['synth']
res = m.cmd_bake_voices(bake_args())
out = {'state': state, 'first': res['lines'][0]['status'], 'paid': calls['synth'] - before, 'n': len(res['lines'])}`, { file, dir });
    assert.equal(out.state, 'raw_saved');
    assert.equal(out.first, 'reused-raw');
    assert.equal(out.n, 9);
    assert.equal(out.paid, 8, '첫 줄은 이미 받은 원음을 쓰고 나머지 여덟 줄만 굽는다');
  });
});

test('GA10: 대사를 고치고 bake-voices를 건너뛴 채 mix-audio를 돌리면 옛 음성으로 섞지 않는다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`
fake_bake()
m.cmd_bake_voices(bake_args())
record = json.loads((folder / '오디오' / '대사' / '굽기기록.json').read_text(encoding='utf-8'))
wav = folder / '오디오' / '대사' / 'L02_solio.wav'
spec = json.loads(pathlib.Path(d['file']).read_text(encoding='utf-8'))
clean = m.check_voice_records(spec, folder)
spec['lines'][1]['tts'] = '효율성 점수는 1점입니다.'
spec['lines'][1]['kr'] = '효율성 점수는 1점입니다.'
pathlib.Path(d['file']).write_text(json.dumps(spec, ensure_ascii=False), encoding='utf-8')
skipped = m.cmd_bake_voices(bake_args())['lines'][1]
mixed = attempt(lambda: m.cmd_mix_audio(argparse.Namespace(spec=d['file'], folder=d['dir'], video=None, ignore_prints=False)))
ignored = m.check_voice_records(spec, folder, ignore=True)
nofile = pathlib.Path(d['dir']) / 'manual'
(nofile / '오디오' / '대사').mkdir(parents=True)
out = {'entry': record['L02_solio'], 'sha': hashlib.sha256(wav.read_bytes()).hexdigest(), 'clean': clean,
       'skipped': skipped, 'mixed': mixed, 'ignored': ignored, 'manual': m.check_voice_records(spec, nofile),
       'flag': m.build_parser().parse_args(['mix-audio', '--스펙', 'a', '--폴더', 'b', '--지문무시']).ignore_prints}`,
    { file, dir });
    assert.equal(out.entry.state, 'done');
    assert.equal(out.entry.sha256, out.sha);
    for (const key of ['tts', 'char', 'provider', 'params', 'startup_sound']) assert.ok(key in out.entry.spec, key);
    assert.deepEqual(out.clean, []);
    assert.equal(out.skipped.stale, true);
    assert.equal(out.mixed.ok, false);
    assert.match(out.mixed.error, /bake-voices --덮어쓰기/);
    assert.match(out.mixed.error, /L02_solio/);
    assert.ok(!/NumPy/.test(out.mixed.error), '무거운 믹싱 전에 멈춘다');
    assert.ok(out.ignored.some((n) => n.startsWith('지문 무시: L02_solio')));
    assert.equal(out.manual.length, 1, '굽기기록이 아예 없는 손 작업 폴더는 주의만 남긴다');
    assert.equal(out.flag, true);
  });
});

test('GA4: 줄바꿈이나 제어 문자가 든 키는 거부하고, 줄로 잘린 조각과 이스케이프 꼴도 가린다', () => {
  const out = pyH(`
results = []
for bad in ('abcdefghij\\nklmnopqrstuv', 'abcdefghij\\rklmnopqrstuv', 'abcdefghijk\\x07lmnopq', 'abcdefghijk\\x7flmnopq'):
    os.environ['FAL_KEY'] = bad
    res = attempt(lambda: m.load_key('FAL_KEY', 'none.txt'))
    results.append([res['ok'], 'abcdefghij' in res.get('error', '') or 'klmnopq' in res.get('error', '')])
secret = 'first-part-1234\\nsecond-part-5678'
m._SECRETS.add(secret)
out = {'results': results, 'masked': [
    m.redact('a first-part-1234 b'), m.redact('second-part-5678'), m.redact(repr(secret)),
    m.redact(json.dumps({'k': secret})), m.redact('short\\nab'),
]}`);
  assert.deepEqual(out.results, [[false, false], [false, false], [false, false], [false, false]]);
  for (const text of out.masked.slice(0, 4)) {
    assert.ok(!/first-part-1234|second-part-5678/.test(text), text);
  }
  assert.equal(out.masked[4], 'short\nab', '8자 미만의 보통 글은 건드리지 않는다');
});

test('GA8: Windows 장치 이름(CON, NUL, COM1, LPT9)은 대사 이름과 slug, en_slug에 쓰지 못한다', () => {
  const bad = [
    ['CON', (s) => { s.lines[0].id = 'CON'; }, /lines\[0\]\.id/],
    ['nul', (s) => { s.lines[0].id = 'nul'; }, /lines\[0\]\.id/],
    ['Com1', (s) => { s.lines[0].id = 'Com1'; }, /lines\[0\]\.id/],
    ['lpt9', (s) => { s.lines[0].id = 'lpt9'; }, /lines\[0\]\.id/],
    ['AUX', (s) => { s.lines[0].id = 'AUX'; }, /lines\[0\]\.id/],
    ['PRN slug', (s) => { s.slug = 'PRN'; }, /^slug/],
    ['COM3 en_slug', (s) => { s.en_slug = 'COM3'; }, /^en_slug/],
  ];
  const results = validateAll(bad.map(([, change]) => goodSpec(change)));
  results.forEach((result, i) => {
    assert.equal(result.ok, false, bad[i][0]);
    assert.ok(result.errors.some((e) => bad[i][2].test(e)), `${bad[i][0]}: ${result.errors}`);
  });
  const fine = validate(goodSpec((s) => { s.lines[0].id = 'CONSOLE'; s.lines[1].id = 'CON_1'; s.lines[2].id = 'COM10'; s.en_slug = 'Secret_Folder'; }));
  assert.deepEqual(fine.errors, []);
  const names = py("out = [m.is_windows_reserved(n) for n in ('con.wav', 'NUL.txt', 'com9', 'CON_1', 'console.wav')]");
  assert.deepEqual(names, [true, true, true, false, false]);
});

const COMPOSE = String.raw`
def setup_compose(master_bytes=b'master-v1', recorded=b'master-v1', with_sha=True, olds=False):
    spec = json.loads(pathlib.Path(d['file']).read_text(encoding='utf-8'))
    audio = folder / '오디오'
    audio.mkdir(parents=True, exist_ok=True)
    master = audio / 'ep_master_audio.wav'
    master.write_bytes(master_bytes)
    timeline = {'mixFingerprint': m.mix_fingerprint(spec),
                'timeline': [{'id': l['id'], 'start': l['start'], 'end': l['start'] + 1.0} for l in spec['lines']]}
    if with_sha:
        timeline['masterSha256'] = hashlib.sha256(recorded).hexdigest()
    (audio / '타임라인.json').write_text(json.dumps(timeline, ensure_ascii=False), encoding='utf-8')
    video = folder / '영상' / 'EP04_Solio_Secret_Folder_KR_최종.tmp.mp4'
    video.parent.mkdir(parents=True, exist_ok=True)
    video.write_bytes(b'input-video')
    finals = [folder / '영상' / 'EP04_Solio_Secret_Folder_KR_최종.mp4', folder / '영상' / 'EP04_Solio_Secret_Folder_EN_synkpulse.mp4',
              folder / '게시' / 'cover_en_9x16.png', folder / '게시' / 'cover_en_4x5.png',
              folder / '자막' / 'EP04_Solio_Secret_Folder_KR.ass', folder / '자막' / 'EP04_Solio_Secret_Folder_EN.ass']
    if olds:
        for f in finals:
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(b'old')
    return master, video, finals
def fake_compose(fail_on=None, audio_info=None):
    def probe(path):
        path = pathlib.Path(path)
        if not path.is_file():
            raise m.ToolError(f'파일이 없습니다: {path}')
        if path.suffix == '.wav':
            return audio_info or {'duration': 30.0, 'video': None, 'audio': {}, 'audio_duration': 30.0}
        return {'duration': 30.0, 'video': {'width': 1080, 'height': 1920, 'color_space': 'bt709'}, 'fps': 60.0,
                'video_duration': 30.0, 'audio': {}, 'audio_duration': 30.0}
    class Proc:
        stdout = b''
        stderr = b''
    def run(args, timeout, cwd=None, what=''):
        args = [str(a) for a in args]
        calls['run'].append([what, args[-1]])
        if fail_on and fail_on in what:
            raise m.ToolError(f'{what} 실패')
        pathlib.Path(args[-1]).write_bytes(b'new')
        return Proc()
    m.probe, m.run = probe, run
    m.draw_cover = lambda frame, cover, layout, out: pathlib.Path(out).write_bytes(b'new')
    m.font_path = lambda family: pathlib.Path(m.__file__)
    m.check_fonts_used = lambda *a: None
def compose_args(audio=None):
    return argparse.Namespace(spec=d['file'], folder=d['dir'], video=str(video), audio=audio)
def leftovers():
    return sorted(p.name for sub in ('영상', '게시', '자막') if (folder / sub).is_dir()
                  for p in (folder / sub).iterdir() if '.tmp.' in p.name and p.name.startswith('.'))
`;

test('GA9: 입력 영상 이름이 옛 고정 임시 이름(<stem>.tmp.mp4)과 같아도 지우거나 덮어쓰지 않는다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`${COMPOSE}
master, video, finals = setup_compose()
fake_compose()
res = m.cmd_compose(compose_args())
renders = [p for what, p in calls['run'] if '렌더링' in what]
a, b = m.unique_temp(finals[0], '.tmp.mp4'), m.unique_temp(finals[0], '.tmp.mp4')
pair = [a.name, b.name, a != b]
a.unlink(); b.unlink()
out = {'input': video.read_bytes().decode(), 'renders': [pathlib.Path(p).name for p in renders],
       'clash': any(pathlib.Path(p) == video for p in renders), 'finals': [f.read_bytes().decode() for f in finals],
       'left': leftovers(), 'pair': pair}`, { file, dir });
    assert.equal(out.input, 'input-video');
    assert.equal(out.clash, false);
    assert.equal(out.renders.length, 2);
    for (const name of out.renders) assert.match(name, /^\.EP04_Solio_Secret_Folder_(KR_최종|EN_synkpulse)\..+\.tmp\.mp4$/);
    assert.deepEqual(out.finals.slice(0, 4), ['new', 'new', 'new', 'new']);
    for (const ass of out.finals.slice(4)) assert.match(ass, /^\[Script Info\]/);
    assert.deepEqual(out.left, []);
    assert.equal(out.pair[2], true, '부를 때마다 다른 임시 이름이다');
    const sameInput = pyH(`${COMPOSE}
master, video, finals = setup_compose()
fake_compose()
video = finals[0]
video.write_bytes(b'input-video')
out = attempt(lambda: m.cmd_compose(compose_args()))`, { file, dir });
    assert.equal(sameInput.ok, false);
    assert.match(sameInput.error, /입력 파일과 출력 파일의 경로가 같습니다/);
  });
});

test('GA12: compose가 EN 렌더링에서 실패하면 전 완성본(커버, KR, 자막)은 그대로이고 임시 파일도 남지 않는다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`${COMPOSE}
master, video, finals = setup_compose(olds=True)
fake_compose(fail_on='EN_synkpulse')
res = attempt(lambda: m.cmd_compose(compose_args()))
out = {'res': res, 'finals': [f.read_bytes().decode() for f in finals], 'left': leftovers()}`, { file, dir });
    assert.equal(out.res.ok, false);
    assert.deepEqual(out.finals, ['old', 'old', 'old', 'old', 'old', 'old']);
    assert.deepEqual(out.left, []);
  });
});

test('GA11 GA13: 마스터가 타임라인과 다른 믹스면 compose가 멈추고, 기본 마스터를 --오디오로 적어도 같다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`${COMPOSE}
fake_compose()
master, video, finals = setup_compose(master_bytes=b'master-v2', recorded=b'master-v1')
changed = attempt(lambda: m.cmd_compose(compose_args()))
explicit = attempt(lambda: m.cmd_compose(compose_args(audio=str(master))))
dotted = attempt(lambda: m.cmd_compose(compose_args(audio=str(master.parent / '..' / '오디오' / master.name))))
master, video, finals = setup_compose(with_sha=False)
nosha = attempt(lambda: m.cmd_compose(compose_args()))
master, video, finals = setup_compose()
good = attempt(lambda: m.cmd_compose(compose_args(audio=str(master))))
own = folder / '내소리.wav'
own.write_bytes(b'mine')
master.write_bytes(b'master-v3')
mine = attempt(lambda: m.cmd_compose(compose_args(audio=str(own))))
out = {'changed': changed, 'explicit': explicit, 'dotted': dotted, 'nosha': nosha, 'good': good['ok'], 'mine': mine['ok']}`,
    { file, dir });
    for (const key of ['changed', 'explicit', 'dotted', 'nosha']) {
      assert.equal(out[key].ok, false, key);
      assert.match(out[key].error, /mix-audio를 다시 실행하세요/, key);
    }
    assert.equal(out.good, true);
    assert.equal(out.mine, true, '다른 소리 파일을 직접 고르면 마스터 지문을 보지 않는다');
  });
});

test('GA14: 컨테이너 길이가 맞아도 오디오 스트림이 짧거나 없으면 compose가 받지 않는다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`${COMPOSE}
class Proc:
    def __init__(self, data):
        self.stdout = json.dumps(data).encode()
target = folder / 'x.mp4'
target.write_bytes(b'x')
def fake_probe_run(streams):
    m.run = lambda *a, **k: Proc({'format': {'duration': '30.0'}, 'streams': streams})
    return m.probe(target)
short = fake_probe_run([{'codec_type': 'video', 'avg_frame_rate': '60/1'}, {'codec_type': 'audio', 'duration': '12.5'}])
untagged = fake_probe_run([{'codec_type': 'audio'}])
silent = fake_probe_run([{'codec_type': 'video', 'avg_frame_rate': '60/1'}])
checks = [attempt(lambda: m.check_audio_length(i, 30.0)) for i in (short, untagged, silent)]
master, video, finals = setup_compose()
fake_compose(audio_info={'duration': 30.0, 'video': None, 'audio': {}, 'audio_duration': 12.5})
composed = attempt(lambda: m.cmd_compose(compose_args()))
out = {'short': short['audio_duration'], 'untagged': untagged['audio_duration'], 'silent': silent['audio_duration'],
       'checks': checks, 'composed': composed}`, { file, dir });
    assert.equal(out.short, 12.5);
    assert.equal(out.untagged, 30, '스트림에 길이 표시가 없으면 컨테이너 길이를 쓴다');
    assert.equal(out.silent, null);
    assert.deepEqual(out.checks.map((c) => c.ok), [false, true, false]);
    assert.match(out.checks[0].error, /짧습니다/);
    assert.match(out.checks[2].error, /오디오 스트림이 없습니다/);
    assert.equal(out.composed.ok, false);
  });
});

test('GA15: 자막 줄바꿈(\\N) 바로 뒤에 붙은 AI 도구 이름도 막는다', () => {
  const cases = [
    [(s) => { s.title_en = 'Made with\\NSuno'; }, 'title_en'],
    [(s) => { s.lines[0].en = 'Made with\\NSuno'; }, 'lines[0].en'],
    [(s) => { s.lines[0].en = 'Voice by\\NElevenLabs'; }, 'lines[0].en'],
    [(s) => { s.cover.subline = 'With\\hKling'; }, 'cover.subline'],
  ];
  const results = validateAll(cases.map(([change]) => goodSpec(change)));
  results.forEach((result, i) => {
    assert.equal(result.ok, false, cases[i][1]);
    assert.ok(result.errors.some((e) => e.startsWith(`${cases[i][1]}: 대외 글에 쓸 수 없는 표현`)), `${cases[i][1]}: ${result.errors}`);
  });
  assert.deepEqual(validate(goodSpec((s) => { s.lines[0].en = 'Huh? Solio,\\NNever mind!'; })).errors, []);
});

test('GA16: 이름을 바꾼 배경음악도 쓰려는 구간에 0.85초 넘는 무음이 있으면 validate와 mix-audio가 막는다', () => {
  withEpisode(() => {}, (file, dir) => {
    const ffmpeg = spawnSync(process.env.SYNK_FFMPEG_EXE || 'ffmpeg', ['-version']).status === 0;
    const out = pyH(`
gap = folder / '이름바꾼곡.wav'
short_gap = folder / '짧은쉼곡.wav'
write_tone(gap, 40, [(5.0, 7.0)])
write_tone(short_gap, 40, [(5.0, 5.7)])
one_sec = folder / '한초쉼곡.wav'
write_tone(one_sec, 40, [(29.0, 30.0)])
spec = json.loads(pathlib.Path(d['file']).read_text(encoding='utf-8'))
def check(path, start):
    s = json.loads(json.dumps(spec))
    s['bgm'] = {'path': str(path), 'start_sec': start}
    return m.validate_spec(s, folder)
results = {'gap': check(gap, 0), 'after': check(gap, 7.5), 'short': check(short_gap, 0), 'oneSec': check(one_sec, 3.37)}
if d['ffmpeg']:
    mp3 = folder / '이름바꾼곡.mp3'
    import subprocess
    subprocess.run([m.FFMPEG, '-v', 'error', '-y', '-i', str(gap), '-b:a', '128k', str(mp3)], check=True)
    results['mp3'] = check(mp3, 0)
spec['bgm'] = {'path': str(gap), 'start_sec': 0}
pathlib.Path(d['file']).write_text(json.dumps(spec, ensure_ascii=False), encoding='utf-8')
voices = folder / '오디오' / '대사'
voices.mkdir(parents=True)
for line in spec['lines']:
    (voices / f"{line['id']}.wav").write_bytes(b'manual')
# validate 단계를 건너뛰고 mix-audio 자체의 무음 검사가 막는지 본다.
m.load_spec = lambda path: (json.loads(pathlib.Path(path).read_text(encoding='utf-8')), folder)
mixed = attempt(lambda: m.cmd_mix_audio(argparse.Namespace(spec=d['file'], folder=d['dir'], video=None, ignore_prints=False)))
out = {k: v['errors'] for k, v in results.items()}
out['mixed'] = mixed`, { file, dir, ffmpeg });
    assert.ok(out.gap.some((e) => /5(\.0)?~7(\.0)?초가 2(\.0)?초 동안 소리가 없습니다/.test(e)), out.gap.join('\n'));
    assert.deepEqual(out.after, []);
    assert.deepEqual(out.short, [], '0.85초보다 짧은 쉼은 막지 않는다');
    assert.ok(out.oneSec.some((e) => /소리가 없습니다/.test(e)), '소리가 아예 멎는 1초짜리 빈 마디도 막는다');
    if (ffmpeg) assert.ok(out.mp3.some((e) => /소리가 없습니다/.test(e)), out.mp3.join('\n'));
    assert.equal(out.mixed.ok, false);
    assert.match(out.mixed.error, /소리가 없습니다/);
    assert.ok(!/NumPy/.test(out.mixed.error), '무거운 믹싱 전에 멈춘다');
  });
});

test('GA17: 0.3초 간격(2.0 다음 2.3)은 부동소수점 오차로 막지 않는다', () => {
  const [ok, tight] = validateAll([
    goodSpec((s) => { s.lines[0].start = 2.0; s.lines[1].start = 2.3; }),
    goodSpec((s) => { s.lines[0].start = 2.0; s.lines[1].start = 2.29; }),
  ]);
  assert.deepEqual(ok.errors, []);
  assert.ok(tight.errors.some((e) => /lines\[1\]\.start: 앞 대사와 0\.3초/.test(e)), tight.errors.join('\n'));
});

// ── r2 재검수 지적 재현 시험 ─────────────────────────────────────────────────

const HAPPY = (s) => { s.happywan = { prompt: 'Image 1 waves.' }; };
function withReference(fn) {
  withEpisode(HAPPY, (file, dir) => {
    fs.mkdirSync(path.join(dir, '참조이미지'));
    fs.writeFileSync(path.join(dir, '참조이미지', 'a.png'), 'png-bytes');
    fn(file, dir);
  });
}

test('r2 GA1 GA6: 업로드 주소 캐시가 사라져 새 주소가 나와도 done, submitted, submitting 기록을 찾아 다시 결제하지 않는다', () => {
  withReference((file, dir) => {
    const out = pyH(`
jobs_path = folder / '영상' / 'EP04_Solio_Secret_Folder_제출기록.json'
cache = folder / '참조이미지' / 'expr_fal_urls.json'
fake_submit()
m.cmd_submit_happywan(submit_args(smooth=False))
base = json.loads(jobs_path.read_text(encoding='utf-8'))[0]
seen = {}
for state in ('done', 'submitted', 'submitting'):
    cache.unlink(missing_ok=True)
    job = dict(base, state=state)
    if state == 'submitting':
        job.pop('request_id')
    jobs_path.write_text(json.dumps([job]), encoding='utf-8')
    before = (posts(), uploads())
    res = attempt(lambda: m.cmd_submit_happywan(submit_args(smooth=False)))
    seen[state] = {'ok': res['ok'], 'error': res.get('error', ''), 'posts': posts() - before[0], 'uploads': uploads() - before[1]}
# 그림 내용이 바뀌면 다른 작업이다.
jobs_path.write_text(json.dumps([base]), encoding='utf-8')
(folder / '참조이미지' / 'a.png').write_bytes(b'other-bytes')
before = posts()
m.cmd_submit_happywan(submit_args(smooth=False))
p = m.happywan_request_print
out = {'seen': seen, 'changed': posts() - before, 'prints': [
    p('x', 30, ['a', 'b']) == p('x', 30, ['a', 'b']), p('x', 30, ['a', 'b']) == p('x', 30, ['b', 'a']), p('x', 30, ['a']) == p('x', 29, ['a'])]}`,
    { file, dir }, { FAL_KEY: FAKE_KEY });
    for (const state of ['done', 'submitted', 'submitting']) {
      assert.equal(out.seen[state].posts, 0, state);
      assert.equal(out.seen[state].uploads, 0, `${state}: 그림도 다시 올리지 않는다`);
      assert.equal(out.seen[state].ok, state !== 'submitting', out.seen[state].error);
    }
    assert.match(out.seen.submitting.error, /--다시제출/);
    assert.equal(out.changed, 1);
    assert.deepEqual(out.prints, [true, false, false], '참조 순서와 길이도 지문에 든다');
  });
});

test('r2 GA1: request_print가 없는 옛 제출기록도 본문 지문으로 찾아 이어받는다', () => {
  withReference((file, dir) => {
    const out = pyH(`
jobs_path = folder / '영상' / 'EP04_Solio_Secret_Folder_제출기록.json'
fake_submit()
m.cmd_submit_happywan(submit_args(smooth=False))
job = json.loads(jobs_path.read_text(encoding='utf-8'))[0]
for key in ('request_print', 'jobId'):
    job.pop(key)
jobs_path.write_text(json.dumps([job]), encoding='utf-8')
m.cmd_submit_happywan(submit_args(smooth=False))
jobs = json.loads(jobs_path.read_text(encoding='utf-8'))
out = {'posts': posts(), 'n': len(jobs), 'upgraded': 'request_print' in jobs[0]}`, { file, dir }, { FAL_KEY: FAKE_KEY });
    assert.deepEqual(out, { posts: 1, n: 1, upgraded: true });
  });
});

test('r2 GA2: 올리기, 제출, 기다리기 도중 다른 실행이 적은 접수 번호를 덮어쓰지 않는다', () => {
  withReference((file, dir) => {
    const out = pyH(`
jobs_path = folder / '영상' / 'EP04_Solio_Secret_Folder_제출기록.json'
def other(name):
    jobs = json.loads(jobs_path.read_text(encoding='utf-8')) if jobs_path.is_file() else []
    jobs.append({'jobId': name, 'request_print': name, 'state': 'submitted', 'request_id': 'req_' + name})
    jobs_path.parent.mkdir(parents=True, exist_ok=True)
    jobs_path.write_text(json.dumps(jobs), encoding='utf-8')
fake_submit()
inner = m.send_json
def send_json(method, url, *a, **k):
    other('upload' if url == m.FAL_UPLOAD_URL else 'post' if url == m.HAPPYWAN_URL else 'status' if url.endswith('/status') else 'result')
    return inner(method, url, *a, **k)
m.send_json = send_json
m.cmd_submit_happywan(submit_args(smooth=False))
jobs = json.loads(jobs_path.read_text(encoding='utf-8'))
out = [[j['request_id'], j['state']] for j in jobs]`, { file, dir }, { FAL_KEY: FAKE_KEY });
    assert.deepEqual(out, [
      ['req_upload', 'submitted'], ['req_ABCDEFGH12345', 'done'], ['req_post', 'submitted'],
      ['req_status', 'submitted'], ['req_result', 'submitted'],
    ]);
  });
});

test('r2 GA2: 올리는 동안 다른 실행이 같은 내용을 이미 냈으면 새로 결제하지 않고 이어받는다', () => {
  withReference((file, dir) => {
    const out = pyH(`
jobs_path = folder / '영상' / 'EP04_Solio_Secret_Folder_제출기록.json'
fake_submit()
real = m.upload_references
def upload(paths, where, key):
    urls = real(paths, where, key)
    base = m.HAPPYWAN_URL + '/requests/req_OTHER_12345'
    same = m.happywan_request_print('Image 1 waves.', 30, [m.file_sha256(p) for p in paths])
    m.write_json(jobs_path, [{'jobId': 'other', 'request_print': same, 'state': 'submitted', 'request_id': 'req_OTHER_12345',
                              'status_url': base + '/status', 'response_url': base}])
    return urls
m.upload_references = upload
res = m.cmd_submit_happywan(submit_args(smooth=False))
out = {'posts': posts(), 'id': res['requestId'], 'states': jobs_states()}`, { file, dir }, { FAL_KEY: FAKE_KEY });
    assert.deepEqual(out, { posts: 0, id: 'req_OTHER_12345', states: ['done'] });
  });
});

test('r2 GA3: --덮어쓰기가 새 원음을 받기 전에 끊겨도 전 원음이 남고, 다른 대사의 옛 원음을 새 대사로 쓰지 않는다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`
raw = folder / '오디오' / '원음' / 'L01_mongle.wav'
def crash_overwrite():
    fake_bake(crash=True)
    try:
        m.cmd_bake_voices(bake_args(overwrite=True))
    except Crash:
        pass
    fake_bake()
fake_bake()
m.cmd_bake_voices(bake_args())
old = raw.read_bytes()
crash_overwrite()
kept = raw.read_bytes() == old
before = calls['synth']
same = m.cmd_bake_voices(bake_args())['lines'][0]
same_paid = calls['synth'] - before
spec = json.loads(pathlib.Path(d['file']).read_text(encoding='utf-8'))
spec['lines'][0]['tts'] = '완전히 다른 대사야.'
pathlib.Path(d['file']).write_text(json.dumps(spec, ensure_ascii=False), encoding='utf-8')
crash_overwrite()
crash_overwrite()
kept_again = raw.read_bytes() == old
before = calls['synth']
other = attempt(lambda: m.cmd_bake_voices(bake_args()))
other_paid = calls['synth'] - before
m.cmd_bake_voices(bake_args(overwrite=True))
out = {'kept': kept, 'same': same['status'], 'samePaid': same_paid, 'keptAgain': kept_again, 'other': other, 'otherPaid': other_paid,
       'replaced': '완전히 다른 대사야.'.encode() in raw.read_bytes(), 'notes': m.check_voice_records(spec, folder)}`, { file, dir });
    assert.equal(out.kept, true);
    assert.equal(out.same, 'reused-raw', '같은 대사의 원음이면 결제 없이 마무리한다');
    assert.equal(out.samePaid, 0);
    assert.equal(out.keptAgain, true);
    assert.equal(out.other.ok, false, '옛 대사의 원음을 새 대사로 기록하면 안 된다');
    assert.match(out.other.error, /L01_mongle.*--덮어쓰기/s);
    assert.equal(out.otherPaid, 0);
    assert.equal(out.replaced, true);
    assert.deepEqual(out.notes, []);
  });
});

test('r2 GA4: 완성 파일이 있어도 raw_saved나 in_flight에 멈춘 줄은 결제 없이 원음으로 마무리한다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`
record_path = folder / '오디오' / '대사' / '굽기기록.json'
final = folder / '오디오' / '대사' / 'L01_mongle.wav'
fake_bake()
m.cmd_bake_voices(bake_args())
first = json.loads(record_path.read_text(encoding='utf-8'))['L01_mongle']
seen = {}
for state in ('raw_saved', 'in_flight'):
    record = json.loads(record_path.read_text(encoding='utf-8'))
    entry = {'state': state, 'line_fp': first['line_fp']}
    entry['raw' if state == 'raw_saved' else 'raw_print'] = first['raw']
    record['L01_mongle'] = entry
    record_path.write_text(json.dumps(record), encoding='utf-8')
    final.write_bytes(b'half-written')
    before = calls['synth']
    lines = m.cmd_bake_voices(bake_args())['lines']
    after = json.loads(record_path.read_text(encoding='utf-8'))['L01_mongle']
    seen[state] = [lines[0]['status'], {l['status'] for l in lines[1:]} == {'skipped'}, calls['synth'] - before, after['state'],
                   after['sha256'] == m.file_sha256(final) and final.read_bytes() != b'half-written']
out = seen`, { file, dir });
    assert.deepEqual(out.raw_saved, ['reused-raw', true, 0, 'done', true]);
    assert.deepEqual(out.in_flight, ['reused-raw', true, 0, 'done', true]);
  });
});

test('r2 GA7: 옛 오디오/굽기기록.json만 있는 편도 대사를 고치면 mix-audio가 막고, 그대로면 막지 않는다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`
fake_bake()
m.cmd_bake_voices(bake_args())
new, old = folder / '오디오' / '대사' / '굽기기록.json', folder / '오디오' / '굽기기록.json'
new.replace(old)
stateful = old.read_text(encoding='utf-8')
bare = json.dumps({k: {'raw': v['raw'], 'final': v['final']} for k, v in json.loads(stateful).items()})
original = pathlib.Path(d['file']).read_text(encoding='utf-8')
spec = json.loads(original)
edited = json.loads(original)
edited['lines'][1]['tts'] = edited['lines'][1]['kr'] = '효율성 점수는 1점입니다.'
seen = {}
for name, text in (('stateful', stateful), ('bare', bare)):
    old.write_text(text, encoding='utf-8')
    clean = m.check_voice_records(spec, folder)
    pathlib.Path(d['file']).write_text(json.dumps(edited, ensure_ascii=False), encoding='utf-8')
    seen[name] = [clean, attempt(lambda: m.cmd_mix_audio(argparse.Namespace(spec=d['file'], folder=d['dir'], video=None, ignore_prints=False)))]
out = {'seen': seen, 'newExists': new.exists()}`, { file, dir });
    assert.equal(out.newExists, false);
    for (const [clean, mixed] of Object.values(out.seen)) {
      assert.deepEqual(clean, []);
      assert.equal(mixed.ok, false);
      assert.match(mixed.error, /L02_solio: 대사나 목소리 설정이/);
      assert.doesNotMatch(mixed.error, /L01_mongle|NumPy/);
    }
  });
});

test('r2 GA8: compose --오디오에 기본 MP3를 적어도 내부 마스터로 보고 스펙 지문과 MP3 지문을 확인한다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`${COMPOSE}
fake_compose()
master, video, finals = setup_compose()
mp3 = master.with_suffix('.mp3')
mp3.write_bytes(b'mp3-v1')
timeline = folder / '오디오' / '타임라인.json'
run_mp3 = lambda: attempt(lambda: m.cmd_compose(compose_args(audio=str(mp3.parent / '..' / '오디오' / mp3.name))))
nosha = run_mp3()
data = json.loads(timeline.read_text(encoding='utf-8'))
data['masterMp3Sha256'] = hashlib.sha256(b'mp3-v1').hexdigest()
timeline.write_text(json.dumps(data), encoding='utf-8')
good = run_mp3()
mp3.write_bytes(b'mp3-v2')
changed = run_mp3()
mp3.write_bytes(b'mp3-v1')
spec = json.loads(pathlib.Path(d['file']).read_text(encoding='utf-8'))
spec['sfx'][0]['gain_db'] = -9
pathlib.Path(d['file']).write_text(json.dumps(spec, ensure_ascii=False), encoding='utf-8')
respec = run_mp3()
out = {'good': good['ok'], 'bad': [nosha, changed, respec]}`, { file, dir });
    assert.equal(out.good, true);
    for (const res of out.bad) {
      assert.equal(res.ok, false);
      assert.match(res.error, /mix-audio를 다시 실행하세요/);
    }
  });
});

const canMix = spawnSync(PYTHON, ['-c', 'import numpy']).status === 0
  && spawnSync(process.env.SYNK_FFMPEG_EXE || 'ffmpeg', ['-version']).status === 0;
test('r2 GA8: mix-audio가 실제로 만든 WAV와 MP3의 지문을 타임라인에 적는다', { skip: canMix ? false : 'NumPy나 FFmpeg가 없음' }, () => {
  withEpisode((s) => { s.bgm = { path: 'bgm.wav', start_sec: 0 }; s.sfx = []; }, (file, dir) => {
    const out = pyH(`
write_tone(folder / 'bgm.wav', 31)
voices = folder / '오디오' / '대사'
voices.mkdir(parents=True)
for line in json.loads(pathlib.Path(d['file']).read_text(encoding='utf-8'))['lines']:
    write_tone(voices / f"{line['id']}.wav", 0.8)
res = m.cmd_mix_audio(argparse.Namespace(spec=d['file'], folder=d['dir'], video=None, ignore_prints=False))
data = json.loads(pathlib.Path(res['timeline']).read_text(encoding='utf-8'))
out = [data['masterSha256'] == m.file_sha256(pathlib.Path(res['master'])), data['masterMp3Sha256'] == m.file_sha256(pathlib.Path(res['mp3']))]`,
    { file, dir });
    assert.deepEqual(out, [true, true]);
  });
});

test('r2 GA9: compose_state.json이 교체 직전 committing, 끝나면 done과 지문을 적어 중간에 끊긴 교체를 알아챈다', () => {
  withEpisode(() => {}, (file, dir) => {
    const out = pyH(`${COMPOSE}
state_path = folder / '영상' / 'compose_state.json'
read = lambda: json.loads(state_path.read_text(encoding='utf-8'))
master, video, finals = setup_compose(olds=True)
fake_compose(fail_on='EN_synkpulse')
attempt(lambda: m.cmd_compose(compose_args()))
early = state_path.exists()
fake_compose()
real, moved = m.os.replace, []
def replace(a, b):
    if pathlib.Path(b) in finals:
        if len(moved) == 2:
            raise Crash()
        moved.append(read()['state'])
    return real(a, b)
m.os.replace = replace
try:
    m.cmd_compose(compose_args())
except Crash:
    pass
m.os.replace = real
broken = {'state': read()['state'], 'moved': moved, 'problems': m.compose_state_problems(folder)}
notes = []
m.log = lambda text: notes.append(str(text))
m.cmd_compose(compose_args())
done = read()
good = {f.relative_to(folder).as_posix(): m.file_sha256(f) for f in finals}
clean = m.compose_state_problems(folder)
finals[0].write_bytes(b'tampered')
out = {'early': early, 'broken': broken, 'warned': any('끊겼습니다' in n for n in notes), 'state': done['state'],
       'match': done['files'] == good, 'clean': clean, 'tampered': m.compose_state_problems(folder), 'left': leftovers()}`, { file, dir });
    assert.equal(out.early, false, '확인을 다 통과하기 전에는 상태를 적지 않는다');
    assert.equal(out.broken.state, 'committing');
    assert.deepEqual(out.broken.moved, ['committing', 'committing']);
    assert.match(out.broken.problems[0], /끊겼습니다/);
    assert.equal(out.broken.problems.length, 5, '바뀌지 못한 네 파일을 짚는다');
    assert.equal(out.warned, true, '다음 compose가 끊긴 상태를 알린다');
    assert.equal(out.state, 'done');
    assert.equal(out.match, true);
    assert.deepEqual(out.clean, []);
    assert.equal(out.tampered.length, 1);
    assert.match(out.tampered[0], /KR_최종\.mp4/);
    assert.deepEqual(out.left, []);
  });
});

const BRIGHT = path.join(ROOT, 'docs', '홍보물', 'BGM', '밝은_052.wav');
test('r2 GA10: 창고 BGM을 다른 이름으로 복사해도 파일 지문으로 빈 마디를 찾는다', () => {
  withEpisode(() => {}, (file, dir) => {
    const copy = path.join(dir, '밝은_052_복사본.wav');
    const real = fs.existsSync(BRIGHT);
    if (real) fs.copyFileSync(BRIGHT, copy);
    const out = pyH(`
names = sorted(m.BGM_SHA256.values()) == sorted(m.BGM_GAPS)
fake = folder / '새이름.wav'
write_tone(fake, 40)
m.BGM_SHA256[m.file_sha256(fake)] = '밝은_052.wav'
spec = json.loads(pathlib.Path(d['file']).read_text(encoding='utf-8'))
def check(path, start):
    s = json.loads(json.dumps(spec))
    s['bgm'] = {'path': str(path), 'start_sec': start}
    return m.validate_spec(s, folder)
out = {'fake': check(fake, 5), 'real': check(d['copy'], 16) if d['real'] else None, 'names': names, 'min': m.SILENCE_MAX_SEC}`,
    { file, dir, copy, real });
    assert.equal(out.min, 0.85);
    assert.equal(out.names, true, '실측표의 곡마다 파일 지문이 있다');
    for (const res of [out.fake, out.real].filter(Boolean)) {
      assert.ok(res.errors.some((e) => /빈 마디\(29(\.0)?~30(\.0)?초\)/.test(e)), res.errors.join('\n'));
      assert.ok(!res.warnings.some((w) => /재어 둔 곡이 아닙니다/.test(w)));
    }
  });
});
