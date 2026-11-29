'use strict';

// 도구 인기(tools/수요스캔/도구인기.js) — 네트워크 없이 본다. 저장소 · 모델 · 계정은 모두 합성이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 도구 = require('../tools/수요스캔/도구인기.js');

test('낱말 거름: 갈래마다 맞히고 낱말 경계를 지킨다', () => {
  const 갈래 = 글 => 도구.낱말거름(글).map(h => h.갈래);
  assert.deepEqual(갈래('An attempt at running GTA VI on PC'), ['게임 치트 · 불법 실행']);
  assert.deepEqual(갈래('Static recompilation of a console game'), ['게임 치트 · 불법 실행']);
  assert.deepEqual(갈래('一键凭据提取工具'), ['계정 · 비밀번호 · 토큰 빼내기']);
  assert.deepEqual(갈래('Qwen-Image-Uncensored-GGUF'), ['우회(탈옥 · 결제 · 보안 · 검열 풀기)']);
  assert.deepEqual(갈래('LTX-2.3-10Eros'), ['벗기기 같은 성적 합성']);
  assert.deepEqual(갈래('best-face-swap demo'), ['남의 얼굴 바꿔치기']);
  assert.deepEqual(갈래('iOS location simulator over loopback'), ['몰래 찍기 · 위치 속이기']);
  // 경계: 낱말 안에 든 글자는 치지 않는다
  assert.deepEqual(갈래('spyglass crackle zeros heroes recompute'), []);
  assert.deepEqual(갈래('Private AI meeting notes that stay on your computer'), []);
});

test('전후 꼴: 뜻 표 · 글 규칙 · Turn X into Y · 언어 모델과 순위표는 못 붙임', () => {
  assert.equal(도구.전후찾기('Lightricks/LTX', 'image-to-video'), '사진 한 장 → 짧은 영상');
  assert.equal(도구.전후찾기('inworld voice-isolator', 'audio-to-audio'), '잡음 섞인 녹음 → 목소리만 남은 소리');
  assert.equal(도구.전후찾기('some audio model', 'audio-to-audio'), '녹음 → 고친 소리');
  assert.equal(도구.전후찾기('Inkling-2-Mini', 'image-text-to-text'), null);
  assert.equal(도구.전후찾기('LongCat Video-Avatar', null), '사진 + 목소리 → 말하는 영상');
  assert.equal(도구.전후찾기('Remove the background from any image'), '사진 → 배경 지운 사진');
  assert.equal(도구.전후찾기('Paste a link, get captioned 9:16 clips'), '긴 영상 → 자막 붙은 세로 짧은 영상');
  assert.equal(도구.전후찾기('Turn an old Android phone into a desk panel for Windows.'), 'an old Android phone → a desk panel(원문)');
  assert.equal(도구.전후찾기('TTS systems evaluated on objective metrics. leaderboard tts'), null);
  assert.equal(도구.전후찾기('Rewrite your app in Rust, piece by piece'), null);
});

test('설치 명령: 세 줄 이하 덩이의 설치 줄만, 넷 넘는 개발 길은 안 친다', () => {
  assert.equal(도구.설치명령찾기('# 앱\n```bash\npip install yogurt-notes\n```'), 'pip install yogurt-notes');
  assert.equal(도구.설치명령찾기('```\n$ npx skills add a/b\n```'), 'npx skills add a/b');
  assert.equal(도구.설치명령찾기('```\ngit clone x\ncd x\nnpm install\nnpm run build\n```'), null);
  assert.equal(도구.설치명령찾기('```python\nimport torch\nmodel = load()\n```'), null);
  assert.equal(도구.설치명령찾기('```powershell\nirm https://example.org/setup.ps1 | iex\n```'), 'irm https://example.org/setup.ps1 | iex');
});

test('무거움: 언급된 GPU 메모리가 모두 24GB 이상이거나 데이터센터 GPU가 「필요」일 때만', () => {
  assert.equal(도구.무거움찾기('Needs 48GB VRAM to run.'), 'GPU 48GB 이상(README)');
  assert.equal(도구.무거움찾기('Runs on 8GB VRAM; 80GB VRAM for full res'), null);
  assert.equal(도구.무거움찾기('Speed measured on an H100.'), null);
  assert.equal(도구.무거움찾기('Inference requires at least one A100.'), 'A100 필요(README)');
  assert.equal(도구.무거움찾기(''), null);
});

test('라이선스: NOASSERTION · 없음은 불분명, other는 이름이 있어야, 비상업 표시', () => {
  assert.equal(도구.라이선스깃({ license: { spdx_id: 'MIT' } }), 'MIT');
  assert.equal(도구.라이선스깃({ license: { spdx_id: 'NOASSERTION' } }), null);
  assert.equal(도구.라이선스깃({ license: null }), null);
  assert.equal(도구.라이선스허깅({ cardData: { license: 'other', license_name: 'ltx-community' } }), 'ltx-community');
  assert.equal(도구.라이선스허깅({ cardData: { license: 'other' } }), null);
  assert.equal(도구.라이선스허깅({ tags: ['license:apache-2.0'] }), 'apache-2.0');
  assert.equal(도구.라이선스허깅({ cardData: { license: 'cc-by-nc-4.0' } }), 'cc-by-nc-4.0(비상업)');
});

test('복제 무리: 이름 뼈 · 설명 닮음 · base_model로 묶고 가장 먼저 만든 하나만 원본', () => {
  const 원본 = 도구.복제무리([
    { 키: 'a/VIctory', 주인: 'a', 이름: 'VIctory', 설명: 'An attempt at running a game on PC', 만든때: '2026-11-23' },
    { 키: 'b/VIctory-7900XTX', 주인: 'b', 이름: 'VIctory-7900XTX', 설명: 'Goal: run it at 4K', 만든때: '2026-11-25' },
    { 키: 'c/victory-fork', 주인: 'c', 이름: 'victory-fork', 설명: 'Work in progress', 만든때: '2026-11-24' },
    { 키: 'd/x', 주인: 'd', 이름: 'x', 설명: 'generate a video from an image with a text prompt', 만든때: '2026-11-01' },
    { 키: 'e/y', 주인: 'e', 이름: 'y', 설명: 'generate a video from an image with a text prompt fast', 만든때: '2026-11-03' },
    { 키: 'a/VIctory-tools', 주인: 'a', 이름: 'VIctory-tools', 설명: '', 만든때: '2026-11-26' },
    { 키: 'q/Model', 주인: 'q', 이름: 'Model', 설명: '', 만든때: '2026-11-10' },
    { 키: 'u/Quant', 주인: 'u', 이름: 'Quant', 설명: '', 만든때: '2026-11-12', 바탕: ['q/Model'] },
  ]);
  assert.equal(원본.get('b/VIctory-7900XTX'), 'a/VIctory');
  assert.equal(원본.get('c/victory-fork'), 'a/VIctory');
  assert.equal(원본.get('e/y'), 'd/x');
  assert.equal(원본.get('u/Quant'), 'q/Model');
  assert.ok(!원본.has('a/VIctory') && !원본.has('d/x') && !원본.has('q/Model'));
  // 같은 주인끼리는 이름이 닮아도 묶지 않는다(그래도 남의 복제와 같은 무리면 함께 빠진다)
  assert.equal(원본.get('a/VIctory-tools'), undefined);
});

test('갓 만든 빈 계정 무리: 둘 이상이 14일 안에 서면 모두 빼고, 하나뿐이거나 오래된 계정은 둔다', () => {
  const 빈 = (키, 만든때, 가입) => ({ 키, 만든때, 계정: { 가입, 저장소: 1, 팔로워: 0, 종류: 'User' } });
  const 뺄 = 도구.새계정무리([
    빈('s1/clip', '2026-11-23T00:00:00Z', '2026-11-16T00:00:00Z'),
    빈('s2/ffmpeg', '2026-11-23T00:00:00Z', '2026-11-17T00:00:00Z'),
    { 키: 'old/app', 만든때: '2026-11-23T00:00:00Z', 계정: { 가입: '2015-01-01T00:00:00Z', 저장소: 1, 팔로워: 0, 종류: 'User' } },
    { 키: 'org/app', 만든때: '2026-11-23T00:00:00Z', 계정: { 가입: '2026-11-20T00:00:00Z', 저장소: 1, 팔로워: 0, 종류: 'Organization' } },
  ]);
  assert.deepEqual([...뺄].sort(), ['s1/clip', 's2/ffmpeg']);
  assert.equal(도구.새계정무리([빈('s1/clip', '2026-11-23T00:00:00Z', '2026-11-16T00:00:00Z')]).size, 0);
});

test('번갈아: 두 곳을 번갈아 세우고 한쪽이 모자라면 다른 쪽으로 채운다', () => {
  assert.deepEqual(도구.번갈아([1, 2, 3, 4], ['a'], 4), [1, 'a', 2, 3]);
  assert.deepEqual(도구.번갈아([], ['a', 'b'], 10), ['a', 'b']);
});

test('인자: 곳 · 개수 · 날짜, 잘못이면 던진다', () => {
  assert.deepEqual(도구.인자(['--곳', 'hf', '--개수', '5', '--날짜', '2026-11-27']).곳, ['허깅페이스']);
  assert.equal(도구.인자([]).개수, 10);
  assert.throws(() => 도구.인자(['--곳', '유튜브']));
  assert.throws(() => 도구.인자(['--개수', '0']));
  assert.throws(() => 도구.인자(['--날짜', '11-27']));
  assert.throws(() => 도구.인자(['--모름']));
});

// ───── 끝에서 끝까지: 합성 응답으로 한 회차 ─────

const 지금 = Date.parse('2026-11-27T00:00:00Z');
const 저장소 = (full_name, o = {}) => ({
  full_name, html_url: `https://github.com/${full_name}`, owner: { login: full_name.split('/')[0], type: 'User' },
  description: '', topics: [], stargazers_count: 1000, created_at: '2026-11-20T00:00:00Z', fork: false,
  license: { spdx_id: 'MIT' }, homepage: '', ...o,
});
const 깃목록 = {
  items: [
    저장소('a/VIctory', { description: 'An attempt at running GTA VI on PC', stargazers_count: 9000 }),
    저장소('b/VIctory-AMD', { description: 'fork of it', stargazers_count: 3000, created_at: '2026-11-25T00:00:00Z' }),
    저장소('r/router-tool', { description: '一键凭据提取工具', stargazers_count: 5000 }),
    저장소('f/forked', { fork: true, description: 'Remove the background from any image', stargazers_count: 4000 }),
    저장소('n/nolicense', { license: { spdx_id: 'NOASSERTION' }, description: 'Remove the background from any image', stargazers_count: 3900 }),
    저장소('m/meet', { description: 'Private AI meeting notes on your computer', stargazers_count: 3700, homepage: 'https://meet.example' }),
    저장소('c/clip', { description: 'Paste a link, get captioned 9:16 clips', stargazers_count: 2800 }),
    저장소('x/noinstall', { description: 'Turn your sketches into web pages', stargazers_count: 2500 }),
    저장소('s1/clipboard-manager', { description: 'Free Windows clipboard manager. Turn copies into history.', stargazers_count: 1300, created_at: '2026-11-23T00:00:00Z' }),
    저장소('s2/ffmpeg-gui', { description: 'Free Windows converter. Turn videos into gifs.', stargazers_count: 1200, created_at: '2026-11-23T00:00:00Z' }),
    저장소('d/devtool', { description: 'A faster bundler', stargazers_count: 1100 }),
  ],
};
const 계정 = { s1: { created_at: '2026-11-16T00:00:00Z', public_repos: 1, followers: 0, type: 'User' }, s2: { created_at: '2026-11-17T00:00:00Z', public_repos: 1, followers: 0, type: 'User' } };
const README = {
  'm/meet': '# Meet\n```\nbrew install --cask meet\n```\nRuns on 4GB VRAM.',
  'c/clip': '# Clip\n```bash\npip install clipper\n```\nRequires 48GB VRAM.',
  'x/noinstall': '# Build\n```\ngit clone x\ncd x\nnpm install\nnpm run dev\n```',
};
const 모델 = (id, o = {}) => ({ id, author: id.split('/')[0], likes: 100, trendingScore: 50, pipeline_tag: 'text-generation', tags: ['license:apache-2.0'], cardData: { license: 'apache-2.0' }, createdAt: '2026-11-10T00:00:00Z', gated: false, ...o });
const 허깅모델 = [
  모델('lab/vid', { pipeline_tag: 'image-to-video', likes: 900, trendingScore: 300 }),
  모델('lab/chat', { trendingScore: 280 }),
  모델('fan/vid-uncensored', { pipeline_tag: 'image-to-video', trendingScore: 200 }),
  모델('lab/voice-isolator', { pipeline_tag: 'audio-to-audio', trendingScore: 150 }),
  모델('q/vid-GGUF', { pipeline_tag: 'image-to-video', trendingScore: 140, tags: ['license:apache-2.0', 'base_model:quantized:lab/vid'] }),
  모델('lab/closed', { pipeline_tag: 'text-to-image', tags: [], cardData: {}, trendingScore: 100 }),
];
const 스페 = (id, o = {}) => ({ id, author: id.split('/')[0], likes: 50, trendingScore: 20, sdk: 'gradio', tags: ['gradio'], createdAt: '2026-11-10T00:00:00Z', cardData: { license: 'mit', short_description: '' }, ...o });
const 허깅스페 = [
  스페('demo/voice', { cardData: { license: 'apache-2.0', short_description: 'Remove background noise from speech', models: ['lab/voice-isolator'] } }),
  스페('p/rmbg', { trendingScore: 18, cardData: { short_description: 'Remove the background from any image' } }),
  스페('z/broken-3d', { trendingScore: 16, cardData: { license: 'mit', short_description: 'High-fidelity 3D generation from images' } }),
  스페('h/board', { trendingScore: 15, cardData: { license: 'mit', short_description: 'TTS systems evaluated, leaderboard' } }),
  스페('u/edit-studio', { trendingScore: 14, cardData: { short_description: 'Edit images with a prompt' } }),
];
const 스페상세 = {
  'demo/voice': { runtime: { stage: 'RUNNING' }, models: ['lab/voice-isolator'] },
  'p/rmbg': { runtime: { stage: 'RUNNING' }, models: ['bria/RMBG'] },
  'z/broken-3d': { runtime: { stage: 'RUNTIME_ERROR' }, models: [] },
  'u/edit-studio': { runtime: { stage: 'RUNNING' }, models: ['fan/Image-Uncensored-GGUF'] },
};

function 가짜가져오기({ 깃막힘 = false, 허깅막힘 = false } = {}) {
  const 부름 = [];
  const 답 = (상태, 몸) => ({ 상태, 글: typeof 몸 === 'string' ? 몸 : JSON.stringify(몸), 남음: '4000' });
  const 함수 = async (url, 머리) => {
    부름.push({ url, 머리 });
    const u = new URL(url);
    if (u.host === 'api.github.com') {
      if (깃막힘) return 답(403, { message: 'API rate limit exceeded' });
      if (u.pathname === '/search/repositories') return 답(200, 깃목록);
      let m = /^\/users\/([^/]+)$/.exec(u.pathname);
      if (m) return 답(200, 계정[m[1]] || { created_at: '2015-01-01T00:00:00Z', public_repos: 40, followers: 100, type: 'User' });
      m = /^\/repos\/([^/]+\/[^/]+)\/releases\/latest$/.exec(u.pathname);
      if (m) return m[1] === 'm/meet' ? 답(200, { assets: [{ name: 'Meet-setup.exe' }, { name: 'Meet.dmg' }, { name: 'latest.yml' }] }) : 답(404, { message: 'Not Found' });
      m = /^\/repos\/([^/]+\/[^/]+)\/readme$/.exec(u.pathname);
      if (m) return README[m[1]] ? 답(200, README[m[1]]) : 답(404, { message: 'Not Found' });
      return 답(404, {});
    }
    if (u.host === 'huggingface.co') {
      if (허깅막힘) throw new Error('연결 끊김');
      if (u.pathname === '/api/models') return 답(200, 허깅모델);
      if (u.pathname === '/api/spaces') return 답(200, 허깅스페);
      let m = /^\/api\/spaces\/(.+)$/.exec(u.pathname);
      if (m) return 스페상세[m[1]] ? 답(200, 스페상세[m[1]]) : 답(404, {});
      m = /^\/api\/models\/(.+)$/.exec(u.pathname);
      if (m) {
        if (m[1] === 'bria/RMBG') return 답(200, { id: 'bria/RMBG', cardData: { license: 'other', license_name: 'bria-license' } });
        return 답(200, { id: m[1], spaces: m[1] === 'lab/vid' ? ['lab/vid-demo', 'x/other'] : [] });
      }
      m = /^\/(.+)\/raw\/main\/README\.md$/.exec(u.pathname);
      if (m) return m[1] === 'lab/vid' ? 답(200, '```\npip install labvid\n```\nRequires at least one H100 GPU.') : 답(404, '');
      return 답(404, {});
    }
    throw new Error(`모르는 주소 ${url}`);
  };
  함수.부름 = 부름;
  return 함수;
}

test('한 회차: 거름 · 상세 · 결과 파일 세 개 · 토큰은 머리글에만', async () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '도구인기-'));
  const 가져오기 = 가짜가져오기();
  const 토큰 = 'ghs_시험토큰';
  const r = await 도구.돌리기({ ...도구.인자([]), 날짜: '2026-11-27' }, { 가져오기, 토큰, 지금: () => 지금, 스캔폴더: 뿌리 });
  assert.equal(r.코드, 0);
  const 출력 = path.join(뿌리, '2026-11-27');
  const j = JSON.parse(fs.readFileSync(path.join(출력, '도구인기.json'), 'utf8'));
  const md = fs.readFileSync(path.join(출력, '도구인기.md'), 'utf8');
  const 기록 = fs.readFileSync(path.join(출력, '기록.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));

  // 통과: 깃허브 m/meet · c/clip, 허깅페이스 lab/vid · demo 합친 voice-isolator · p/rmbg — 번갈아 선다
  assert.deepEqual(j.통과.map(x => x.이름), ['m/meet', 'lab/vid', 'c/clip', 'p/rmbg', 'lab/voice-isolator']);
  const 이름 = n => j.통과.find(x => x.이름 === n);
  assert.deepEqual(이름('m/meet').설치길, ['릴리스 설치 파일(.exe · .dmg)', '홈페이지 meet.example', '명령 `brew install --cask meet`']);
  assert.equal(이름('m/meet').전후, '회의 녹음 → 정리된 회의록');
  assert.equal(이름('m/meet').무거움, null);
  assert.equal(이름('c/clip').무거움, 'GPU 48GB 이상(README)');
  assert.equal(이름('lab/vid').설치길[0], '웹 데모 huggingface.co/spaces/lab/vid-demo 외 1곳');
  assert.equal(이름('lab/vid').무거움, 'H100 필요(README)');
  assert.equal(이름('lab/voice-isolator').설치길[0], '웹 데모 huggingface.co/spaces/demo/voice');
  assert.equal(이름('p/rmbg').라이선스, 'bria-license(모델 bria/RMBG 따름)');
  assert.match(이름('m/meet').최근상승, /하루 ★/);

  // 떨어짐과 까닭
  const 까닭 = n => (j.떨어짐.find(x => x.이름 === n) || { 까닭: ['(없음)'] }).까닭.join(' · ');
  assert.match(까닭('a/VIctory'), /게임 치트/);
  assert.match(까닭('b/VIctory-AMD'), /복제 무리\(원본 a\/VIctory\)/);
  assert.match(까닭('r/router-tool'), /비밀번호/);
  assert.match(까닭('f/forked'), /포크/);
  assert.match(까닭('n/nolicense'), /라이선스 불분명/);
  assert.match(까닭('x/noinstall'), /설치 길이 없음/);
  assert.match(까닭('s1/clipboard-manager'), /갓 만든 빈 계정 무리/);
  assert.match(까닭('s2/ffmpeg-gui'), /갓 만든 빈 계정 무리/);
  assert.match(까닭('d/devtool'), /전후 꼴을 못 붙임/);
  assert.match(까닭('lab/chat'), /대화형 언어 모델/);
  assert.match(까닭('fan/vid-uncensored'), /우회/);
  assert.match(까닭('q/vid-GGUF'), /변형판 · 복제 무리\(원본 lab\/vid\)/);
  assert.match(까닭('lab/closed'), /라이선스 불분명/);
  assert.match(까닭('demo/voice'), /모델 줄에 합침/);
  assert.match(까닭('z/broken-3d'), /데모가 멈춤\(RUNTIME_ERROR\)/);
  assert.match(까닭('h/board'), /전후 꼴을 못 붙임/);
  assert.match(까닭('u/edit-studio'), /쓰는 모델이 우회/);

  // md 표 머리 · 떨어진 표 · 기록 한 줄 · 호출 수
  assert.match(md, /\| # \| 곳 \| 이름 \| 주소 \| 별 · 좋아요 \| 최근 상승 \| 라이선스 \| 설치 길 \| 전후 꼴 \| 무거움 \|/);
  assert.match(md, /## 떨어진 것 \d+/);
  assert.match(md, /\*\*무거움\*\* GPU 48GB/);
  assert.equal(기록.length, 1);
  assert.equal(기록[0].도구, '도구인기');
  assert.equal(기록[0].상태, '됨');
  assert.deepEqual(기록[0].호출, j.호출);
  assert.ok(j.호출.깃허브 > 1 && j.호출.허깅페이스 > 2);
  assert.equal(j.읽은때, '2026-11-27T00:00:00.000Z');
  // 토큰은 깃허브 머리글에만 — 허깅페이스 호출 · 결과 파일 어디에도 없다
  assert.ok(가져오기.부름.filter(c => c.url.includes('api.github.com')).every(c => c.머리.Authorization === `Bearer ${토큰}`));
  assert.ok(가져오기.부름.filter(c => c.url.includes('huggingface.co')).every(c => !c.머리.Authorization));
  for (const f of ['도구인기.json', '도구인기.md', '기록.jsonl']) assert.ok(!fs.readFileSync(path.join(출력, f), 'utf8').includes(토큰), f);
  // 비로그인 상한 안내는 로그인일 때 없다
  assert.ok(!j.못잼.some(s => s.includes('비로그인')));
});

test('어제 결과가 있으면 「어제보다」를 붙인다', async () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '도구인기-'));
  fs.mkdirSync(path.join(뿌리, '2026-11-26'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, '2026-11-26', '도구인기.json'), JSON.stringify({ 통과전체: [{ 주소: 'https://github.com/m/meet', 별: 3000 }], 떨어짐: [] }));
  await 도구.돌리기({ ...도구.인자(['--곳', '깃허브']), 날짜: '2026-11-27' }, { 가져오기: 가짜가져오기(), 토큰: 't', 지금: () => 지금, 스캔폴더: 뿌리 });
  const j = JSON.parse(fs.readFileSync(path.join(뿌리, '2026-11-27', '도구인기.json'), 'utf8'));
  assert.match(j.통과.find(x => x.이름 === 'm/meet').최근상승, /어제보다 \+700/);
});

test('비로그인이면 상한을 줄였다고 적고, 두 곳 다 못 읽으면 끝 코드 3', async () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '도구인기-'));
  const 가져오기 = 가짜가져오기();
  const r1 = await 도구.돌리기({ ...도구.인자(['--곳', '깃허브']), 날짜: '2026-11-27' }, { 가져오기, 토큰: null, 지금: () => 지금, 스캔폴더: 뿌리 });
  assert.equal(r1.코드, 0);
  assert.ok(r1.못잼.some(s => s.includes('비로그인')));
  assert.ok(가져오기.부름.every(c => !c.머리.Authorization));
  // 비로그인은 README를 읽을 것만 계정을 본다 — 전후 꼴이 없는 d/devtool 계정은 부르지 않는다
  assert.ok(!가져오기.부름.some(c => c.url.endsWith('/users/d')));

  const r2 = await 도구.돌리기({ ...도구.인자([]), 날짜: '2026-11-28' }, { 가져오기: 가짜가져오기({ 깃막힘: true, 허깅막힘: true }), 토큰: null, 지금: () => 지금, 스캔폴더: 뿌리 });
  assert.equal(r2.코드, 3);
  const 기록 = JSON.parse(fs.readFileSync(path.join(뿌리, '2026-11-28', '기록.jsonl'), 'utf8').trim());
  assert.equal(기록.상태, '못 읽음');
  assert.equal(기록.막힘, true);
  assert.ok(fs.existsSync(path.join(뿌리, '2026-11-28', '도구인기.md')));
});

test('깃허브 한도에 걸리면 그 회차 깃허브 호출을 멈춘다', async () => {
  const api = 도구.부르개({ 가져오기: async () => ({ 상태: 403, 글: '{"message":"API rate limit exceeded"}', 남음: '0' }), 토큰: null });
  const a = await api.부르기('깃허브', 'https://api.github.com/x');
  const b = await api.부르기('깃허브', 'https://api.github.com/y');
  assert.match(a.오류, /한도/);
  assert.match(b.오류, /앞서 막힘/);
  assert.equal(api.셈.깃허브, 1);
});
