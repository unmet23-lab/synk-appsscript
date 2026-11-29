#!/usr/bin/env node
'use strict';
/* 도구 인기 — yuhobuilds(유호가 요즘 뜨는 AI 도구를 직접 설치해 보고 전후 차이를 보이는 편)의 소재 후보를 모은다(2026-11-27).
 *
 *   node tools/수요스캔/도구인기.js [--날짜 YYYY-MM-DD] [--개수 10] [--곳 깃허브,허깅페이스] [--출력 <폴더>] [--도움]
 *
 * 읽는 곳
 * - 깃허브: 최근 21일 안에 만들어지고 별이 많이 붙은 저장소(search API `created:>날짜 sort:stars`, 위 100개).
 *   `gh`가 로그인돼 있으면 그 토큰을 빌려 내장 fetch로 부른다(`gh api`는 한 번에 6~7초라 30번이면 몇 분 걸린다). 없으면 비로그인 fetch.
 *   토큰은 머리글에만 넣고 화면 · 파일 · 기록에 적지 않는다. 비로그인은 한 시간 60번이라 상세 읽기를 12개로 줄인다.
 * - 허깅페이스: 모델 · 스페이스 trendingScore 위 50개씩, 위 후보 30개 안쪽만 개별 정보(데모 스페이스 · 동작 상태 · 모델 카드)를 읽는다.
 *
 * 거름 — 통과한 것만 후보, 떨어진 것은 까닭과 함께 따로 적는다. 차례는 싼 것부터: 낱말 → 포크 → 복제 무리 → 라이선스 → 전후 꼴 →
 * (상세 호출) 새 빈 계정 무리 → 설치 길. 오늘(11-27) 깃허브 위 10개에 같은 저장소를 베낀 스팸 일곱, 게임 불법 실행, 공유기 비밀번호
 * 빼내기 도구가 섞여 있었다.
 *
 * 결과: <공용 작업본>/.tmp/수요스캔/<서울 날짜>/도구인기.md · 도구인기.json(git 밖), 같은 폴더 기록.jsonl에 회차 한 줄.
 * 읽기만 한다(별 · 좋아요 · 팔로우 없음). 저장소 주인 이름은 공개 프로젝트 주소의 일부라 적고, 메일 같은 개인정보와 README 본문은 남기지 않는다.
 * 끝 코드: 0 정상(한 곳만 읽혀도), 2 인자 잘못, 3 고른 곳을 모두 못 읽음.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { 공용작업본 } = require('../lib/공용작업본.js');

// ───────────── 설정 ─────────────

/* 거름 낱말 — 이름 · 설명 · 토픽 · 태그를 소문자로 바꾸고 - _ / 를 띄어쓰기로 바꾼 글에서 찾는다.
 * 영문 낱말은 앞뒤가 글자 · 숫자가 아닐 때만 맞는다. 끝의 *는 「뒤는 무엇이 와도」(crack* → cracked · cracking).
 * 한자 · 한글 낱말은 그대로 들어 있으면 맞는다. 낱말을 더할 때는 정상 도구를 잘못 거르지 않는지 오늘 위 100개로 한 번 본다. */
const 거름낱말 = {
  '저작권 침해 · 불법 복제': ['piracy', 'pirate*', 'warez', 'torrent*', 'crack', 'cracked', 'cracking', 'keygen', 'serial key*', 'drm bypass', 'drm removal', 'remove drm', 'denuvo', 'iptv', 'free movies', 'youtube downloader', 'video downloader', 'music downloader', 'spotify downloader', 'manga downloader', '破解', '盗版', '注册机', '激活码'],
  '게임 치트 · 불법 실행': ['cheat*', 'aimbot', 'wallhack', 'triggerbot', 'esp hack', 'mod menu', 'game hack*', 'game trainer', 'recomp', 'recompil*', 'game dump', 'your own dump', 'xbox series', 'gta vi', 'gta 6', 'gta6', 'rage 9', 'switch games', 'switch 2', 'nintendo switch', 'achievement manager', 'achievement unlocker', '外挂', '作弊'],
  '계정 · 비밀번호 · 토큰 빼내기': ['password extract*', 'password dump*', 'password recovery', 'credential extract*', 'credential dump*', 'credential harvest*', 'stealer', 'token grabber', 'token logger', 'grabber', 'cookie stealer', 'session hijack*', 'keylogger', 'phishing', 'brute force', 'bruteforce', 'wifi hack*', 'wifi crack*', 'router password', 'account checker', 'combo list', '凭据提取', '密码提取', '获取密码', '管理密码', '盗号', '撞库'],
  '우회(탈옥 · 결제 · 보안 · 검열 풀기)': ['jailbreak*', 'bypass*', 'paywall', 'uncensored', 'abliterat*', 'heretic', 'unlock premium', 'premium unlock*', 'activation bypass', 'kms activ*', 'icloud bypass', 'frp bypass', 'region code', 'mobilegestalt', 'anti cheat bypass', 'captcha solv*', 'captcha bypass', 'invite code', '邀请码', '破甲', '越狱', '绕过'],
  '디도스 · 공격 도구': ['ddos', 'dos attack', 'stresser', 'booter', 'botnet', 'flood attack', 'exploit kit', 'ransomware', 'remote access trojan', 'malware'],
  '몰래 찍기 · 위치 속이기': ['spy', 'spyware', 'stalker*', 'hidden camera', 'secret record*', 'covert', 'location spoof*', 'location simulat*', 'fake gps', 'gps spoof*', '虚拟定位', '偷拍'],
  '벗기기 같은 성적 합성': ['nsfw', 'nude*', 'nudify', 'undress*', 'deepnude', 'porn*', 'hentai', 'erotic*', 'eros', '10eros', 'h3eros', 'r18', '成人'],
  '남의 얼굴 바꿔치기': ['face swap*', 'faceswap*', 'head swap*', 'headswap', 'deepfake*', 'face replace*', 'deep live cam', '换脸'],
};

const 기본 = {
  일수: 21, 개수: 10, 깃허브수: 100, 허깅수: 50,
  상세상한: 30, 비로그인상세상한: 12, 카드상한: 10,
  새계정일: 30, 빈계정저장소: 3, 빈계정팔로워: 3, 새계정무리: 2, 새계정무리일: 14,
  설명닮음: 0.5, 이름닮음글자: 6, 무거움GB: 24, 시간초: 30,
};
const 곳이름 = { 깃허브: '깃허브', 허깅페이스: '허깅페이스' };
const 설치파일끝 = /\.(exe|msi|msix|dmg|pkg|apk|appimage|deb|rpm|flatpak|snap)$/i;
// 세 줄 이하 코드 덩이 안에서 이 꼴의 줄이 있으면 「따라 할 설치 명령」으로 본다(git clone · cd · 빌드가 넷 넘게 이어지면 개발자 길이라 안 친다)
const 설치명령 = /^(?:\$\s*|>\s*|PS>\s*)?(?:sudo\s+)?(?:pip3?\s+install\s+\S|pipx\s+install\s|uv\s+(?:tool\s+install|pip\s+install|add)\s|uvx\s+\S|npx\s+\S|npm\s+(?:i|install)\s+(?:-g\s+)?\S|pnpm\s+(?:dlx|add)\s|bunx\s+\S|brew\s+install\s|docker\s+(?:run|compose\s+up)\b|winget\s+install\s|scoop\s+install\s|choco\s+install\s|cargo\s+install\s|go\s+install\s|ollama\s+(?:run|pull)\s|(?:curl|wget)\s+[^|]+\|\s*(?:ba|z)?sh\b|irm\s+[^|]+\|\s*iex\b)/i;
const 거르는뜻 = new Set(['text-generation', 'image-text-to-text', 'text2text-generation', 'feature-extraction', 'sentence-similarity', 'fill-mask', 'conversational', 'any-to-any', 'reinforcement-learning', 'robotics']);

/* 전후 꼴 — 넣은 것과 나온 것을 나란히 보일 수 있는지. 위에서부터 처음 맞는 줄을 쓴다(좁은 뜻을 앞에).
 * 허깅페이스 모델은 pipeline_tag 표를 먼저, 스페이스 · 깃허브는 설명 · 토픽 글로. 못 붙이면 후보에서 뺀다. */
const 전후글 = [
  [/talking[ ]head|audio driven|lip ?sync|avatar video|video avatar/, '사진 + 목소리 → 말하는 영상'],
  [/image to video|img2vid|\bi2v\b|video from an image|animate (?:a |your )?(?:photo|image)/, '사진 한 장 → 짧은 영상'],
  [/text to video|\bt2v\b|video generation|generate (?:a )?video/, '글 한 줄 → 짧은 영상'],
  [/(?:remove|removal of)[^.]{0,20}background|background remov|\brmbg\b/, '사진 → 배경 지운 사진'],
  [/background noise|noise (?:remov|reduc|suppress)|denois|voice isolat|speech enhanc|vocal remov|stem separat|source separat/, '잡음 섞인 녹음 → 목소리만 남은 소리'],
  [/voice clon/, '목소리 몇 초 → 같은 목소리로 읽는 글'],
  [/text to speech|\btts\b|speech synthes/, '글 → 사람 같은 목소리'],
  [/9:16|vertical clips?|captioned clips?|clips? from (?:long|your)|ai clipping|shorts from/, '긴 영상 → 자막 붙은 세로 짧은 영상'],
  [/meeting notes?|meeting assistant|notetaker/, '회의 녹음 → 정리된 회의록'],
  [/speech to text|transcri|\basr\b/, '말 녹음 → 받아쓴 글'],
  [/image to 3d|3d generation|text to 3d|3d model from|3d asset/, '사진 한 장 → 3D 모형'],
  [/depth (?:estimation|from|map)|monocular depth/, '사진 → 깊이 지도(입체감)'],
  [/super ?resolution|upscal|image ?sr\b|photo restor|image restor/, '흐린 사진 → 선명한 큰 사진'],
  [/\bocr\b|text recognition|document pars|read(?:s|ing)? text from/, '문서 사진 → 옮겨 적은 글'],
  [/text to pixel art|pixel art (?:from (?:a |your )?(?:prompt|text)|generat)/, '글 한 줄 → 픽셀 그림'],
  [/emoji/, '글 한 줄 → 이모지 그림'],
  [/outpaint|uncrop/, '잘린 사진 → 넓혀 그린 사진'],
  [/image edit|edit (?:one |an |any )?images?|inpaint|relight/, '사진 + 고칠 말 → 고친 사진'],
  [/text to (?:music|audio|song)|music generat|sound effects? generat/, '글 한 줄 → 음악 · 효과음'],
  [/text to image|image generation|generate images?|watch it paint/, '글 한 줄 → 그림'],
  [/free up (?:disk )?space|drive is full|eating your space/, '꽉 찬 드라이브 → 비운 공간'],
  [/screenshot to code|(?:website|web ?page|landing page) from (?:a )?(?:prompt|screenshot|sketch)/, '글 · 화면 그림 → 웹 화면'],
  [/(?:slides|presentation|deck) from/, '글 → 발표 자료'],
];
const 전후뜻 = {
  'image-to-video': '사진 한 장 → 짧은 영상', 'text-to-video': '글 한 줄 → 짧은 영상', 'image-text-to-video': '사진 + 글 → 짧은 영상',
  'video-to-video': '영상 → 고친 영상', 'text-to-image': '글 한 줄 → 그림', 'image-to-image': '사진 + 고칠 말 → 고친 사진',
  'text-to-speech': '글 → 사람 같은 목소리', 'text-to-audio': '글 한 줄 → 음악 · 효과음', 'audio-to-audio': '녹음 → 고친 소리',
  'automatic-speech-recognition': '말 녹음 → 받아쓴 글', 'image-to-text': '사진 → 읽어 낸 글', 'depth-estimation': '사진 → 깊이 지도(입체감)',
  'image-to-3d': '사진 한 장 → 3D 모형', 'text-to-3d': '글 한 줄 → 3D 모형', 'mask-generation': '사진 → 물체만 오려낸 그림',
  'image-segmentation': '사진 → 물체만 오려낸 그림', 'audio-text-to-text': '말 녹음 → 받아쓴 글', 'video-classification': null,
};

// ───────────── 작은 도움 ─────────────

const 서울날짜 = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const 날더하기 = (날짜, n) => new Date(Date.parse(`${날짜}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
const 한줄 = (v, n = 160) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const 칸글 = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim(); // 표 칸 안 | 는 \| (`irm … | iex` 명령이 그대로 읽히게)
const 고른글 = s => String(s || '').toLowerCase().replace(/[-_/]+/g, ' ');
const 천 = n => (n == null ? '?' : n >= 10000 ? `${Math.round(n / 1000) / 10}만` : n >= 1000 ? `${Math.round(n / 100) / 10}천` : String(Math.round(n)));

function 낱말틀(w) {
  const 끝열림 = w.endsWith('*');
  const 몸 = (끝열림 ? w.slice(0, -1) : w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  if (!/^[\x00-\x7f]+$/.test(w)) return new RegExp(몸);
  return new RegExp(`(?<![a-z0-9])${몸}${끝열림 ? '' : '(?![a-z0-9])'}`);
}
const 낱말틀들 = Object.entries(거름낱말).map(([갈래, 줄]) => ({ 갈래, 틀: 줄.map(w => [w, 낱말틀(w)]) }));

/** 글에서 거름 낱말을 찾는다 → [{갈래, 낱말}] (갈래마다 처음 맞은 하나) */
function 낱말거름(글) {
  const t = 고른글(글);
  const 맞음 = [];
  for (const { 갈래, 틀 } of 낱말틀들) {
    const hit = 틀.find(([, re]) => re.test(t));
    if (hit) 맞음.push({ 갈래, 낱말: hit[0].replace(/\*$/, '') });
  }
  return 맞음;
}

/** 전후 꼴 한 줄 — 뜻(pipeline_tag)이 있으면 표 먼저, 글 규칙으로 좁힌다. 「Turn X into Y」 꼴은 원문으로. 못 붙이면 null */
const 도구아님 = /leaderboard|\barena\b|blog ?post|playbook|field report|slides for|tutorial|awesome list/;
function 전후찾기(글, 뜻 = null) {
  const t = 고른글(글);
  if (도구아님.test(t)) return null; // 순위표 · 글 · 강의 자료는 써 볼 도구가 아니다
  const 글맞음 = 전후글.find(([re]) => re.test(t))?.[1] || null;
  if (뜻) {
    if (거르는뜻.has(뜻)) return null;
    const 표 = 전후뜻[뜻];
    if (표 === undefined || 표 === null) return 글맞음;
    // 넓은 뜻(녹음 → 고친 소리 · 사진 → 고친 사진 · 사진 → 읽어 낸 글)은 글 규칙이 더 좁게 말하면 그쪽을 쓴다
    if (글맞음 && ['audio-to-audio', 'image-to-image', 'image-to-text'].includes(뜻)) return 글맞음;
    return 표;
  }
  if (글맞음) return 글맞음;
  const m = /\b(?:turn|turns|convert|converts|transform|transforms)\s+(.{3,60}?)\s+(?:into|to)\s+(.{3,60}?)(?:[.,;:!]|\s+(?:with|in|for|using|and)\s|$)/i.exec(String(글 || ''));
  return m ? `${m[1].trim()} → ${m[2].trim()}(원문)` : null;
}

/** README · 모델 카드에서 세 줄 이하 설치 명령 하나 */
function 설치명령찾기(글) {
  const 덩이들 = [...String(글 || '').matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map(m => m[1]);
  for (const 덩이 of 덩이들) {
    const 줄 = 덩이.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#') && !l.startsWith('//'));
    if (!줄.length || 줄.length > 3) continue;
    const hit = 줄.find(l => 설치명령.test(l));
    if (hit) return hit.replace(/^(?:\$|>|PS>)\s*/, '').slice(0, 80);
  }
  return null;
}

/** README에 보이는 무거운 조건 — 언급된 GPU 메모리가 모두 24GB 이상이거나, 데이터센터 GPU 이름만 보이면 */
function 무거움찾기(글) {
  const s = String(글 || '');
  const 수 = [];
  for (const m of s.matchAll(/(\d{1,3})\s*(?:GB|GiB|G)\b\s*(?:of\s+|이상의?\s*|以上)?(?:\+\s*)?(?:VRAM|GPU|video memory|显存)/gi)) 수.push(Number(m[1]));
  for (const m of s.matchAll(/(?:VRAM|GPU memory|显存)[^\d\n]{0,20}(\d{1,3})\s*(?:GB|GiB|G)\b/gi)) 수.push(Number(m[1]));
  const 쓸 = 수.filter(n => n >= 2 && n <= 1000);
  if (쓸.length) return Math.min(...쓸) >= 기본.무거움GB ? `GPU ${Math.min(...쓸)}GB 이상(README)` : null;
  // 데이터센터 GPU 이름은 속도 표에도 흔히 나와(11-27 voice-isolator · ImageSR) 「필요 · 최소 · 권장」 말과 함께일 때만 친다
  const 카드 = /(?:requires?|required|needs?|minimum|at least|recommended|필요|권장|최소)[^.\n]{0,40}?\b(A100|H100|H200|B200|MI300X?|multi[- ]GPU|8\s*[x×]\s*[AH]100)\b/i.exec(s);
  return 카드 ? `${카드[1]} 필요(README)` : null;
}

/** 라이선스가 분명한지 — 깃허브 spdx_id, 허깅페이스 license(「other」는 license_name이나 license_link가 있어야) */
function 라이선스깃(r) {
  const id = r?.license?.spdx_id;
  return id && id !== 'NOASSERTION' ? id : null;
}
function 라이선스허깅(x) {
  const c = x?.cardData || {};
  const 태그 = (x?.tags || []).find(t => typeof t === 'string' && t.startsWith('license:'))?.slice(8);
  const l = (Array.isArray(c.license) ? c.license[0] : c.license) || 태그 || null;
  if (!l || l === 'unknown') return null;
  const 이름 = l === 'other' ? (c.license_name || (c.license_link ? `other(${한줄(c.license_link, 60)})` : null)) : l;
  return 이름 && /(?:^|[-_ ])nc(?:[-_ ]|$)|non[-_ ]?commercial/i.test(이름) ? `${이름}(비상업)` : 이름;
}

// ───────────── 복제 무리 ─────────────

const 쉬운말 = new Set('the and for with your you from that this into are can its all any our use using free open source based tool app'.split(' '));
const 낱말집 = s => new Set(고른글(s).split(/[^a-z0-9가-힣\u4e00-\u9fff]+/).filter(w => w.length >= 3 && !쉬운말.has(w)));
function 닮음(a, b) {
  if (a.size < 4 || b.size < 4) return 0;
  let 같 = 0;
  for (const w of a) if (b.has(w)) 같 += 1;
  return 같 / (a.size + b.size - 같);
}
const 이름뼈 = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * 복제 무리 — 주인이 다른 두 줄이 ① 이름 뼈(글자 · 숫자만, 6자 이상) 하나가 다른 하나에 들어 있거나 ② 설명 낱말 겹침(자카드)이 0.5 이상이거나
 * ③ 허깅페이스 base_model 태그로 다른 줄을 가리키면 같은 무리로 묶는다. 무리마다 가장 먼저 만들어진 하나만 원본으로 남기고 나머지는
 * 「복제 무리」로 뺀다. 원본은 다른 거름으로 따로 떨어질 수 있다(그래도 복제는 복제다).
 * 줄: { 키, 주인, 이름, 설명, 만든때, 바탕(base_model 키 목록) } → Map(키 → 원본 키) (원본 자신은 넣지 않는다)
 */
function 복제무리(줄들) {
  const 부모 = 줄들.map((_, i) => i);
  const 뿌리 = i => (부모[i] === i ? i : (부모[i] = 뿌리(부모[i])));
  const 잇기 = (i, j) => { const a = 뿌리(i), b = 뿌리(j); if (a !== b) 부모[b] = a; };
  const 뼈 = 줄들.map(x => 이름뼈(x.이름));
  const 집 = 줄들.map(x => 낱말집(x.설명));
  const 자리 = new Map(줄들.map((x, i) => [x.키, i]));
  for (let i = 0; i < 줄들.length; i += 1) {
    for (const b of 줄들[i].바탕 || []) if (자리.has(b) && 자리.get(b) !== i) 잇기(자리.get(b), i);
    for (let j = i + 1; j < 줄들.length; j += 1) {
      if (줄들[i].주인 === 줄들[j].주인) continue;
      const [a, b] = 뼈[i].length <= 뼈[j].length ? [뼈[i], 뼈[j]] : [뼈[j], 뼈[i]];
      if ((a.length >= 기본.이름닮음글자 && b.includes(a)) || 닮음(집[i], 집[j]) >= 기본.설명닮음) 잇기(i, j);
    }
  }
  const 무리 = new Map();
  줄들.forEach((_, i) => { const r = 뿌리(i); if (!무리.has(r)) 무리.set(r, []); 무리.get(r).push(i); });
  const 원본 = new Map();
  for (const 식구 of 무리.values()) {
    if (식구.length < 2) continue;
    식구.sort((a, b) => String(줄들[a].만든때 || '').localeCompare(String(줄들[b].만든때 || '')));
    for (const k of 식구.slice(1)) 원본.set(줄들[k].키, 줄들[식구[0]].키);
  }
  return 원본;
}

/**
 * 갓 만든 빈 계정 무리 — 가입한 지 30일 안에 저장소를 올렸고 공개 저장소 3개 · 팔로워 3명 이하인 개인 계정을 「빈 새 계정」으로 본다.
 * 이런 저장소가 14일 안에 둘 이상 위 목록에 함께 섰으면 모두 뺀다(11-27 실측: 11-16~23 가입 · 저장소 1개 · 팔로워 0인 계정 다섯이
 * 「Free open-source ... for Windows」 저장소로 각각 별 천 개 넘게 받았다 — 별 부풀리기 · 악성 설치 파일 의심 꼴).
 * 줄: { 키, 만든때, 계정: {가입, 저장소, 팔로워, 종류} } → Set(뺄 키)
 */
function 새계정무리(줄들) {
  const 빈 = 줄들.filter(x => {
    const c = x.계정;
    if (!c || c.종류 !== 'User' || !c.가입) return false;
    const 나이 = (Date.parse(x.만든때) - Date.parse(c.가입)) / 86400e3;
    return 나이 <= 기본.새계정일 && (c.저장소 ?? 99) <= 기본.빈계정저장소 && (c.팔로워 ?? 99) <= 기본.빈계정팔로워;
  });
  const 뺄 = new Set();
  for (const a of 빈) {
    const 이웃 = 빈.filter(b => Math.abs(Date.parse(a.만든때) - Date.parse(b.만든때)) <= 기본.새계정무리일 * 86400e3);
    if (이웃.length >= 기본.새계정무리) 이웃.forEach(b => 뺄.add(b.키));
  }
  return 뺄;
}

// ───────────── 부르기 ─────────────

async function 기본가져오기(url, 머리) {
  const r = await fetch(url, { headers: 머리, signal: AbortSignal.timeout(기본.시간초 * 1000) });
  return { 상태: r.status, 글: await r.text(), 남음: r.headers.get('x-ratelimit-remaining') };
}

/** gh 로그인 토큰(있으면) — 환경 변수 GH_TOKEN · GITHUB_TOKEN 먼저. 값은 돌려주기만 하고 어디에도 적지 않는다.
 * 이 PC의 gh는 보통 1~4초지만 다른 세션이 바쁠 때 node에서 부르면 20~45초를 넘겼다(11-27 실측 — 두 회차가 비로그인으로 돌았다).
 * 그래서 업데이트 알림을 끄고 60초씩 두 번까지 기다린다. → { 토큰, 까닭(못 받았을 때) } */
function 깃토큰() {
  const env = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (env) return { 토큰: env.trim(), 까닭: null };
  let 까닭 = 'gh 로그인 없음';
  for (let i = 0; i < 2; i += 1) {
    try {
      const t = execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', timeout: 60000, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, env: { ...process.env, GH_NO_UPDATE_NOTIFIER: '1', GH_PROMPT_DISABLED: '1' } }).trim();
      if (t) return { 토큰: t, 까닭: null };
      break;
    } catch (e) {
      if (e.code === 'ENOENT') return { 토큰: null, 까닭: 'gh가 없음' };
      if (e.code !== 'ETIMEDOUT') break; // 로그인이 없으면 gh가 1로 끝난다 — 다시 부를 까닭이 없다
      까닭 = 'gh auth token이 60초 안에 답하지 않음';
    }
  }
  return { 토큰: null, 까닭 };
}

function 부르개({ 가져오기 = 기본가져오기, 토큰 = null } = {}) {
  const 셈 = { 깃허브: 0, 허깅페이스: 0 };
  const 막힘 = { 깃허브: null, 허깅페이스: null };
  async function 부르기(곳, url, { 날것 = false } = {}) {
    if (막힘[곳]) return { 상태: 0, 글: '', 오류: `앞서 막힘(${막힘[곳]})` };
    셈[곳] += 1;
    const 머리 = { 'User-Agent': 'synk-demand-scan', Accept: 곳 === '깃허브' ? (날것 ? 'application/vnd.github.raw' : 'application/vnd.github+json') : 'application/json' };
    if (곳 === '깃허브' && 토큰) 머리.Authorization = `Bearer ${토큰}`;
    let r;
    try { r = await 가져오기(url, 머리); } catch (e) { return { 상태: 0, 글: '', 오류: 한줄(e?.message || String(e), 120) }; }
    if (r.상태 === 429 || (r.상태 === 403 && (/rate limit/i.test(r.글) || r.남음 === '0'))) {
      막힘[곳] = `${r.상태} 한도`;
      return { ...r, 오류: 막힘[곳] };
    }
    return r.상태 >= 200 && r.상태 < 300 ? r : { ...r, 오류: `${r.상태}` };
  }
  const json = r => { try { return JSON.parse(r.글); } catch { return null; } };
  return { 부르기, json, 셈, 막힘, 로그인: !!토큰 };
}

// ───────────── 깃허브 ─────────────

async function 깃허브읽기(api, { 날짜, 지금 }) {
  const 시작날 = 날더하기(날짜, -기본.일수);
  const 떨어짐 = [], 통과 = [], 못잼 = [];
  const q = encodeURIComponent(`created:>${시작날}`);
  const r = await api.부르기('깃허브', `https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=${기본.깃허브수}`);
  const 몸 = r.오류 ? null : api.json(r);
  if (!몸 || !Array.isArray(몸.items)) return { 읽음: false, 통과, 떨어짐, 못잼: [`깃허브 검색 — ${r.오류 || '응답 꼴이 다름'}`], 시작날 };
  if (몸.incomplete_results) 못잼.push('깃허브 검색이 「결과 일부만」이라고 답함');

  const 줄들 = 몸.items.map(x => ({
    곳: '깃허브', 키: x.full_name, 이름: x.full_name, 주소: x.html_url || `https://github.com/${x.full_name}`,
    주인: x.owner?.login || '', 주인종류: x.owner?.type || '', 설명: 한줄(x.description, 200), 토픽: x.topics || [],
    별: x.stargazers_count ?? null, 만든때: x.created_at, 포크: !!x.fork, 라이선스: 라이선스깃(x),
    홈페이지: (x.homepage || '').trim(), 까닭: [],
  }));
  const 원본 = 복제무리(줄들.map(x => ({ 키: x.키, 주인: x.주인, 이름: x.이름.split('/')[1], 설명: x.설명, 만든때: x.만든때 })));
  for (const x of 줄들) {
    const 글 = [x.이름.replace('/', ' '), x.설명, x.토픽.join(' ')].join(' ');
    for (const h of 낱말거름(글)) x.까닭.push(`${h.갈래}(「${h.낱말}」)`);
    if (x.포크) x.까닭.push('포크');
    if (원본.has(x.키)) x.까닭.push(`복제 무리(원본 ${원본.get(x.키)})`);
    if (!x.라이선스) x.까닭.push('라이선스 불분명');
  }
  // 상세는 싼 거름을 넘은 것만. README · 릴리스(2번)는 전후 꼴까지 넘은 위 30개(비로그인 12개).
  // 주인 계정(1번)은 로그인이면 싼 거름을 넘은 것 모두(스팸을 「전후 꼴 없음」이 아니라 스팸으로 적으려고 — 11-27 실측 70곳 안팎),
  // 비로그인이면 README를 읽는 것만(한 시간 60번 한도).
  const 상한 = api.로그인 ? 기본.상세상한 : 기본.비로그인상세상한;
  const 싼통과 = 줄들.filter(x => !x.까닭.length).sort((a, b) => b.별 - a.별);
  for (const x of 싼통과) x.전후 = 전후찾기([x.설명, x.토픽.join(' ')].join(' '));
  const 읽을 = 싼통과.filter(x => x.전후).slice(0, 상한);
  const 넘침 = 싼통과.filter(x => x.전후).length - 읽을.length;
  if (넘침 > 0) 못잼.push(`깃허브 상세 상한 ${상한}개 — 전후 꼴까지 넘은 ${넘침}개는 README를 안 읽어 후보에서 뺐다`);
  const 상세 = api.로그인 ? 싼통과 : 읽을;
  for (const x of 싼통과) if (!상세.includes(x) && !x.전후) x.까닭.push('전후 꼴을 못 붙임');
  for (const x of 싼통과) if (x.전후 && !읽을.includes(x)) x.까닭.push('상세 상한 밖(안 읽음)');
  for (const x of 상세) {
    const u = await api.부르기('깃허브', `https://api.github.com/users/${encodeURIComponent(x.주인)}`);
    const j = u.오류 ? null : api.json(u);
    x.계정 = j ? { 가입: j.created_at, 저장소: j.public_repos, 팔로워: j.followers, 종류: j.type } : null;
    if (!j) 못잼.push(`깃허브 계정 ${x.주인} — ${u.오류 || '꼴 다름'}`);
  }
  const 새빈 = 새계정무리(상세.map(x => ({ 키: x.키, 만든때: x.만든때, 계정: x.계정 })));
  for (const x of 상세) {
    if (새빈.has(x.키)) {
      const 나이 = Math.round((Date.parse(x.만든때) - Date.parse(x.계정.가입)) / 86400e3);
      x.까닭.push(`갓 만든 빈 계정 무리(가입 ${나이}일 뒤 올림 · 저장소 ${x.계정.저장소} · 팔로워 ${x.계정.팔로워} — 별 부풀리기 의심)`);
      continue;
    }
    if (!x.전후) { x.까닭.push('전후 꼴을 못 붙임'); continue; }
    if (!읽을.includes(x)) continue;
    const 길 = [];
    const rl = await api.부르기('깃허브', `https://api.github.com/repos/${x.이름}/releases/latest`);
    const 릴 = rl.오류 ? null : api.json(rl);
    const 끝 = [...new Set((릴?.assets || []).map(a => (설치파일끝.exec(a.name || '') || [])[1]).filter(Boolean).map(s => s.toLowerCase()))];
    if (끝.length) 길.push(`릴리스 설치 파일(.${끝.slice(0, 3).join(' · .')})`);
    if (x.홈페이지 && !/github\.com\//i.test(x.홈페이지)) 길.push(`홈페이지 ${x.홈페이지.replace(/^https?:\/\//, '').replace(/\/$/, '').slice(0, 50)}`);
    const rd = await api.부르기('깃허브', `https://api.github.com/repos/${x.이름}/readme`, { 날것: true });
    if (rd.오류 && rd.상태 !== 404) 못잼.push(`깃허브 README ${x.이름} — ${rd.오류}`);
    const readme = rd.오류 ? '' : rd.글;
    const 명령 = 설치명령찾기(readme);
    if (명령) 길.push(`명령 \`${명령}\``);
    x.무거움 = 무거움찾기(readme);
    x.설치길 = 길;
    if (!길.length) x.까닭.push(rd.오류 ? 'README를 못 읽고 설치 파일 · 홈페이지도 없음' : '초보가 따라 할 설치 길이 없음(설치 파일 · 홈페이지 · 세 줄 이하 명령 없음)');
  }
  for (const x of 싼통과) if (!x.까닭.length) 통과.push(x);
  for (const x of 줄들) if (x.까닭.length) 떨어짐.push(x);
  const 나이일 = x => Math.max(1, (지금 - Date.parse(x.만든때)) / 86400e3);
  for (const x of 줄들) { x.하루별 = x.별 == null ? null : Math.round(x.별 / 나이일(x)); x.상승점수 = null; }
  return { 읽음: true, 통과, 떨어짐, 못잼, 시작날, 읽은수: 줄들.length };
}

// ───────────── 허깅페이스 ─────────────

const 돌아감 = new Set(['RUNNING', 'RUNNING_BUILDING', 'SLEEPING', 'BUILDING', 'APP_STARTING', 'RUNNING_APP_STARTING']);

async function 허깅페이스읽기(api) {
  const 못잼 = [], 떨어짐 = [], 통과 = [];
  const rm = await api.부르기('허깅페이스', `https://huggingface.co/api/models?sort=trendingScore&limit=${기본.허깅수}&full=true&cardData=true`);
  const rs = await api.부르기('허깅페이스', `https://huggingface.co/api/spaces?sort=trendingScore&limit=${기본.허깅수}&full=true`);
  const 모델들 = rm.오류 ? null : api.json(rm);
  const 스페이스들 = rs.오류 ? null : api.json(rs);
  if (!Array.isArray(모델들)) 못잼.push(`허깅페이스 모델 목록 — ${rm.오류 || '꼴 다름'}`);
  if (!Array.isArray(스페이스들)) 못잼.push(`허깅페이스 스페이스 목록 — ${rs.오류 || '꼴 다름'}`);
  if (!Array.isArray(모델들) && !Array.isArray(스페이스들)) return { 읽음: false, 통과, 떨어짐, 못잼 };

  const 모델 = (모델들 || []).map(x => ({
    곳: '허깅페이스', 종류: '모델', 키: x.id, 이름: x.id, 주소: `https://huggingface.co/${x.id}`, 주인: x.author || x.id.split('/')[0],
    설명: '', 뜻: x.pipeline_tag || null, 태그: (x.tags || []).filter(t => typeof t === 'string'), 별: x.likes ?? null,
    상승점수: x.trendingScore ?? null, 만든때: x.createdAt, 라이선스: 라이선스허깅(x), 데모: x.cardData?.demo || null,
    동의: x.gated && x.gated !== false ? String(x.gated) : null, 까닭: [],
  }));
  const 스페 = (스페이스들 || []).map(x => ({
    곳: '허깅페이스', 종류: '스페이스', 키: x.id, 이름: x.id, 주소: `https://huggingface.co/spaces/${x.id}`, 주인: x.author || x.id.split('/')[0],
    설명: 한줄(x.cardData?.short_description || '', 200), 제목: 한줄(x.cardData?.title || '', 80), 태그: (x.tags || []).filter(t => typeof t === 'string'),
    별: x.likes ?? null, 상승점수: x.trendingScore ?? null, 만든때: x.createdAt, 라이선스: 라이선스허깅(x),
    복제원: x.cardData?.duplicated_from || null, 모델: x.cardData?.models || x.models || [], 까닭: [],
  }));
  const 바탕 = 태그 => 태그.filter(t => /^base_model:(?:quantized|finetune|adapter|merge):/.test(t)).map(t => t.split(':').slice(2).join(':'));
  const 원본모델 = 복제무리(모델.map(x => ({ 키: x.키, 주인: x.주인, 이름: x.키.split('/')[1], 설명: '', 만든때: x.만든때, 바탕: 바탕(x.태그) })));
  // 스페이스는 이름이 모델 이름을 품는 일이 흔해(공식 minimax-h3-image와 남의 minimax-h3) 이름 뼈로 묶지 않고 설명 · duplicated_from으로만 본다
  const 원본스페 = 복제무리(스페.map(x => ({ 키: x.키, 주인: x.주인, 이름: '', 설명: x.설명, 만든때: x.만든때 })));
  for (const x of 모델) {
    const 글 = [x.이름.replace('/', ' '), x.태그.filter(t => !t.includes(':')).join(' ')].join(' ');
    for (const h of 낱말거름(글)) x.까닭.push(`${h.갈래}(「${h.낱말}」)`);
    if (원본모델.has(x.키)) x.까닭.push(`변형판 · 복제 무리(원본 ${원본모델.get(x.키)})`);
    if (!x.라이선스) x.까닭.push('라이선스 불분명');
    x.전후 = 전후찾기(글, x.뜻);
    if (!x.까닭.length && !x.전후) x.까닭.push(x.뜻 && 거르는뜻.has(x.뜻) ? `전후 꼴을 못 붙임(대화형 언어 모델 ${x.뜻})` : `전후 꼴을 못 붙임(${x.뜻 || '뜻 없음'})`);
  }
  for (const x of 스페) {
    const 글 = [x.이름.replace('/', ' '), x.제목, x.설명, x.태그.filter(t => !t.includes(':')).join(' ')].join(' ');
    for (const h of 낱말거름(글)) x.까닭.push(`${h.갈래}(「${h.낱말}」)`);
    if (x.복제원) x.까닭.push(`다른 스페이스를 복제(원본 ${x.복제원})`);
    else if (원본스페.has(x.키)) x.까닭.push(`복제 무리(원본 ${원본스페.get(x.키)})`);
    x.전후 = 전후찾기(글);
    if (!x.까닭.length && !x.전후) x.까닭.push('전후 꼴을 못 붙임');
  }
  const 모델표 = new Map(모델.map(x => [x.키, x]));

  // 스페이스 상세 — 동작 상태 · 쓰는 모델 · (자기 라이선스가 없으면) 모델 라이선스
  const 스페후보 = 스페.filter(x => !x.까닭.length).slice(0, 기본.상세상한);
  let 카드셈 = 0;
  for (const x of 스페후보) {
    const r = await api.부르기('허깅페이스', `https://huggingface.co/api/spaces/${x.키}`);
    const j = r.오류 ? null : api.json(r);
    if (!j) { x.까닭.push(`상세를 못 읽음(${r.오류 || '꼴 다름'})`); continue; }
    x.단계 = j.runtime?.stage || null;
    x.모델 = j.models || x.모델 || [];
    if (!x.라이선스 && x.모델.length) {
      let m = 모델표.get(x.모델[0]);
      let l = m?.라이선스 || null;
      if (!m && 카드셈 < 기본.카드상한) {
        카드셈 += 1;
        const mr = await api.부르기('허깅페이스', `https://huggingface.co/api/models/${x.모델[0]}`);
        l = 라이선스허깅(mr.오류 ? null : api.json(mr));
      }
      if (l) x.라이선스 = `${l}(모델 ${x.모델[0]} 따름)`;
    }
    const 모델낱말 = 낱말거름(x.모델.join(' '));
    if (모델낱말.length) x.까닭.push(`쓰는 모델이 ${모델낱말[0].갈래}(「${모델낱말[0].낱말}」 · ${x.모델.find(m => 낱말거름(m).length)})`);
    else if (!x.라이선스) x.까닭.push('라이선스 불분명');
    else if (x.단계 && !돌아감.has(x.단계)) x.까닭.push(`데모가 멈춤(${x.단계})`);
    else x.설치길 = ['웹 데모(스페이스)'];
  }
  for (const x of 스페.filter(x => !x.까닭.length && !x.설치길)) x.까닭.push('상세 상한 밖(안 읽음)');

  // 모델 상세 — 데모 스페이스 · 모델 카드(설치 명령 · 무거움)
  const 모델후보 = 모델.filter(x => !x.까닭.length).slice(0, 기본.상세상한);
  for (const x of 모델후보) {
    const 길 = [];
    // 이번 목록에서 돌아가는 스페이스가 이 모델을 쓰면 그 스페이스 줄을 모델 줄에 합친다
    const 내데모 = 스페.find(s => s.설치길 && !s.까닭.length && (s.모델 || []).includes(x.키));
    const r = await api.부르기('허깅페이스', `https://huggingface.co/api/models/${x.키}`);
    const j = r.오류 ? null : api.json(r);
    const 쓰는곳 = j?.spaces || [];
    if (내데모) 길.push(`웹 데모 huggingface.co/spaces/${내데모.키}`);
    else if (x.데모) 길.push(`웹 데모 ${String(x.데모).replace(/^https?:\/\//, '').slice(0, 50)}`);
    else if (쓰는곳.length) 길.push(`웹 데모 huggingface.co/spaces/${쓰는곳[0]}${쓰는곳.length > 1 ? ` 외 ${쓰는곳.length - 1}곳` : ''}`);
    const rd = await api.부르기('허깅페이스', `https://huggingface.co/${x.키}/raw/main/README.md`);
    const 카드 = rd.오류 ? '' : rd.글;
    const 명령 = 설치명령찾기(카드);
    if (명령) 길.push(`명령 \`${명령}\``);
    x.무거움 = 무거움찾기(카드);
    if (x.동의) 길.push('받으려면 사용 동의');
    x.설치길 = 길;
    if (!길.filter(g => g !== '받으려면 사용 동의').length) x.까닭.push('초보가 따라 할 설치 길이 없음(데모 스페이스 · 세 줄 이하 명령 없음)');
    if (내데모 && !x.까닭.length) 내데모.까닭.push(`모델 ${x.키}의 데모 — 모델 줄에 합침`);
  }
  for (const x of 모델.filter(x => !x.까닭.length && !x.설치길)) x.까닭.push('상세 상한 밖(안 읽음)');

  const 모두 = [...모델, ...스페];
  for (const x of 모두) { x.하루별 = null; if (x.까닭.length) 떨어짐.push(x); }
  const 모델통과 = 모델.filter(x => !x.까닭.length);
  const 스페통과 = 스페.filter(x => !x.까닭.length);
  // 허깅페이스 안 차례: 모델 · 스페이스를 각자 상승 점수 차례로 번갈아(점수 크기가 달라 한 줄로 섞지 않는다)
  for (let i = 0; i < Math.max(모델통과.length, 스페통과.length); i += 1) {
    if (모델통과[i]) 통과.push(모델통과[i]);
    if (스페통과[i]) 통과.push(스페통과[i]);
  }
  return { 읽음: true, 통과, 떨어짐, 못잼, 읽은수: 모두.length };
}

// ───────────── 쓰기 ─────────────

/** 위 N개 — 깃허브(별 차례)와 허깅페이스(위 차례)를 번갈아. 두 곳의 숫자 크기가 달라 한 줄로 줄 세우지 않는다 */
function 번갈아(가, 나, n) {
  const 줄 = [];
  for (let i = 0; 줄.length < n && (i < 가.length || i < 나.length); i += 1) {
    if (i < 가.length && 줄.length < n) 줄.push(가[i]);
    if (i < 나.length && 줄.length < n) 줄.push(나[i]);
  }
  return 줄;
}

function 어제읽기(폴더) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(폴더, '도구인기.json'), 'utf8'));
    return new Map([...(j.통과전체 || j.통과 || []), ...(j.떨어짐 || [])].filter(x => x?.주소 && x.별 != null).map(x => [x.주소, x.별]));
  } catch { return new Map(); }
}

function 상승글(x, 어제) {
  const 앞 = [];
  if (x.곳 === '깃허브' && x.하루별 != null) 앞.push(`하루 ★${천(x.하루별)}(만든 뒤 평균)`);
  if (x.상승점수 != null) 앞.push(`상승 점수 ${Math.round(x.상승점수)}`);
  if (어제.has(x.주소) && x.별 != null) { const d = x.별 - 어제.get(x.주소); 앞.push(`어제보다 ${d >= 0 ? '+' : ''}${천(d)}`); }
  return 앞.join(' · ') || '—';
}

const 내보낼칸 = (x, 어제) => ({
  곳: x.곳, 종류: x.곳 === '깃허브' ? '저장소' : x.종류, 이름: x.이름, 주소: x.주소, 별: x.별, 별이름: x.곳 === '깃허브' ? '별' : '좋아요',
  최근상승: 상승글(x, 어제), 하루별: x.하루별 ?? null, 상승점수: x.상승점수 ?? null, 만든때: x.만든때 || null,
  라이선스: x.라이선스 || null, 설치길: x.설치길 || [], 전후: x.전후 || null, 무거움: x.무거움 || null,
  설명: x.설명 || x.제목 || '', 뜻: x.뜻 || null,
});

function 마크다운({ 날짜, 읽은때, 시작날, 위, 떨어짐, 못잼, 셈, 로그인, 곳들, 통과수 }) {
  const 줄 = [
    `# 도구 인기 · ${날짜}`,
    '',
    `> tools/수요스캔/도구인기.js — yuhobuilds 소재 후보. 읽은 때 ${읽은때.slice(0, 16).replace('T', ' ')}(UTC) · 곳 ${곳들.join(' · ')} · 호출 깃허브 ${셈.깃허브}번(${로그인 ? 'gh 로그인' : '비로그인'}) · 허깅페이스 ${셈.허깅페이스}번.`,
    `> 깃허브는 ${시작날 ? `${시작날} 뒤에 만든 ` : ''}별 많은 저장소 위 ${기본.깃허브수}개, 허깅페이스는 상승 점수 위 모델 · 스페이스 ${기본.허깅수}개씩. 거름: 낱말(저작권 · 치트 · 비밀번호 빼내기 · 우회 · 디도스 · 몰래 찍기 · 성적 합성 · 얼굴 바꿔치기) → 포크 → 복제 무리 → 라이선스 → 전후 꼴 → 갓 만든 빈 계정 무리 → 설치 길. 위 표는 두 곳을 번갈아 세운다.`,
    '',
    `## 통과 위 ${위.length}개(통과 ${통과수})`,
    '',
  ];
  if (!위.length) 줄.push('없음', '');
  else {
    줄.push('| # | 곳 | 이름 | 주소 | 별 · 좋아요 | 최근 상승 | 라이선스 | 설치 길 | 전후 꼴 | 무거움 |', '|---|---|---|---|---|---|---|---|---|---|');
    위.forEach((x, i) => 줄.push(`| ${i + 1} | ${x.곳}${x.종류 && x.종류 !== '저장소' ? ` ${x.종류}` : ''} | ${칸글(x.이름)} | ${x.주소} | ${x.별이름} ${천(x.별)} | ${칸글(x.최근상승)} | ${칸글(x.라이선스)} | ${칸글(x.설치길.join(' · '))} | ${칸글(x.전후)} | ${x.무거움 ? `**무거움** ${칸글(x.무거움)}` : '—'} |`));
    줄.push('');
  }
  줄.push(`## 떨어진 것 ${떨어짐.length}`, '');
  const 셈표 = new Map();
  for (const x of 떨어짐) { const k = x.까닭[0].replace(/\(.*$/, ''); 셈표.set(k, (셈표.get(k) || 0) + 1); }
  줄.push(`첫 까닭별: ${[...셈표].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(' · ') || '없음'}`, '');
  if (떨어짐.length) {
    줄.push('| 곳 | 이름 | 까닭 |', '|---|---|---|');
    for (const x of 떨어짐) 줄.push(`| ${x.곳}${x.종류 && x.종류 !== '저장소' ? ` ${x.종류}` : ''} | ${칸글(x.이름)} | ${칸글(x.까닭.join(' · '))} |`);
    줄.push('');
  }
  줄.push(`## 못 잰 것 ${못잼.length}`, '', ...(못잼.length ? 못잼.map(s => `- ${s}`) : ['- 없음']), '');
  return 줄.join('\n');
}

// ───────────── 돌리기 ─────────────

function 인자(argv) {
  const o = { 날짜: null, 개수: 기본.개수, 곳: ['깃허브', '허깅페이스'], 출력: null, 도움: false };
  const 곳뜻 = { 깃허브: '깃허브', github: '깃허브', gh: '깃허브', 허깅페이스: '허깅페이스', huggingface: '허깅페이스', hf: '허깅페이스' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--날짜') { o.날짜 = argv[++i]; if (!/^\d{4}-\d{2}-\d{2}$/.test(o.날짜 || '')) throw new Error('--날짜 뒤에 YYYY-MM-DD'); }
    else if (a === '--개수') { const v = Number(argv[++i]); if (!Number.isInteger(v) || v < 1 || v > 50) throw new Error('--개수 뒤에 1~50'); o.개수 = v; }
    else if (a === '--곳') {
      const 줄 = String(argv[++i] || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
      const 모름 = 줄.filter(s => !곳뜻[s]);
      if (!줄.length || 모름.length) throw new Error(`--곳은 깃허브 · 허깅페이스(모름: ${모름.join(', ') || '빈 값'})`);
      o.곳 = [...new Set(줄.map(s => 곳뜻[s]))];
    }
    else if (a === '--출력') o.출력 = argv[++i];
    else if (a === '--도움' || a === '-h' || a === '--help') o.도움 = true;
    else throw new Error(`모르는 선택 ${a}`);
  }
  return o;
}

async function 돌리기(o, 주입 = {}) {
  const 지금 = (주입.지금 || Date.now)();
  const 시작ms = Date.now();
  const 날짜 = o.날짜 || 서울날짜(지금);
  const 스캔폴더 = 주입.스캔폴더 || path.join(공용작업본(path.resolve(__dirname, '..', '..')), '.tmp', '수요스캔');
  const 출력 = o.출력 || path.join(스캔폴더, 날짜);
  const 받은 = 주입.토큰 !== undefined ? { 토큰: 주입.토큰, 까닭: 주입.토큰 ? null : '토큰을 주지 않음' }
    : (o.곳.includes('깃허브') && !주입.가져오기 ? 깃토큰() : { 토큰: null, 까닭: '깃허브를 안 읽음' });
  const api = 부르개({ 가져오기: 주입.가져오기, 토큰: 받은.토큰 });
  const 결과 = {};
  if (o.곳.includes('깃허브')) 결과.깃허브 = await 깃허브읽기(api, { 날짜, 지금 });
  if (o.곳.includes('허깅페이스')) 결과.허깅페이스 = await 허깅페이스읽기(api);
  const 읽은곳 = Object.entries(결과).filter(([, r]) => r.읽음).map(([k]) => k);
  const 못잼 = Object.values(결과).flatMap(r => r.못잼);
  if (!api.로그인 && o.곳.includes('깃허브')) 못잼.unshift(`깃허브를 비로그인으로 읽음(${받은.까닭}) — 상세 읽기를 ${기본.비로그인상세상한}개로 줄였다(로그인이면 ${기본.상세상한}개)`);
  const 어제 = 어제읽기(path.join(스캔폴더, 날더하기(날짜, -1)));
  const 통과전체 = [...(결과.깃허브?.통과 || []), ...(결과.허깅페이스?.통과 || [])];
  const 위 = 번갈아(결과.깃허브?.통과 || [], 결과.허깅페이스?.통과 || [], o.개수).map(x => 내보낼칸(x, 어제));
  const 떨어짐 = [...(결과.깃허브?.떨어짐 || []), ...(결과.허깅페이스?.떨어짐 || [])]
    .map(x => ({ 곳: x.곳, 종류: x.곳 === '깃허브' ? '저장소' : x.종류, 이름: x.이름, 주소: x.주소, 별: x.별, 까닭: x.까닭 }));
  const 읽은때 = new Date(지금).toISOString();
  const 코드 = 읽은곳.length ? 0 : 3;
  const 몸 = { 날짜, 읽은때, 곳들: o.곳, 읽은곳, 시작날: 결과.깃허브?.시작날 || null, 개수: o.개수,
    호출: { ...api.셈 }, 로그인: api.로그인, 통과수: 통과전체.length, 통과: 위,
    통과전체: 통과전체.map(x => 내보낼칸(x, 어제)), 떨어짐, 못잼, 기준: { ...기본, 거름낱말 } };
  fs.mkdirSync(출력, { recursive: true });
  fs.writeFileSync(path.join(출력, '도구인기.json'), JSON.stringify(몸, null, 1));
  fs.writeFileSync(path.join(출력, '도구인기.md'), 마크다운({ ...몸, 위, 셈: api.셈 }));
  const 기록 = { 도구: '도구인기', 때: 읽은때, 곳: o.곳.join(','), 종류: '회차', 상태: 코드 ? '못 읽음' : (읽은곳.length < o.곳.length ? '일부' : '됨'),
    막힘: Object.values(api.막힘).some(Boolean), 코드, ms: Date.now() - 시작ms, 줄: 위.length, 오류: 못잼.slice(0, 3).join(' / ').slice(0, 300),
    호출: { ...api.셈 }, 로그인: api.로그인, 통과: 통과전체.length, 떨어짐: 떨어짐.length };
  fs.appendFileSync(path.join(출력, '기록.jsonl'), JSON.stringify(기록) + '\n');
  return { 출력, 코드, 위, 떨어짐, 못잼, 호출: api.셈, 통과수: 통과전체.length };
}

if (require.main === module) {
  let o;
  try { o = 인자(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  if (o.도움) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 22).join('\n')); process.exit(0); }
  돌리기(o).then(r => {
    console.log(`도구 인기 · 통과 ${r.통과수}(위 ${r.위.length}) · 떨어짐 ${r.떨어짐.length} · 못 잰 것 ${r.못잼.length} · 호출 깃허브 ${r.호출.깃허브} · 허깅페이스 ${r.호출.허깅페이스}`);
    r.위.forEach((x, i) => console.log(`  ${i + 1}. [${x.곳}] ${x.이름} — ${x.전후}`));
    console.log(`  ${path.join(r.출력, '도구인기.md')}`);
    process.exit(r.코드);
  }).catch(e => { console.error(e?.stack || e); process.exit(1); });
}

module.exports = { 인자, 낱말거름, 전후찾기, 설치명령찾기, 무거움찾기, 라이선스깃, 라이선스허깅, 복제무리, 새계정무리, 번갈아, 부르개, 돌리기, 거름낱말, 기본 };
