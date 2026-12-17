'use strict';
/*
 * 오픈소스 후보 거름(조사관_오픈소스_설계.md 5절). 솔리오 조사관과 우리 도구 둘이 이 한 파일을 읽는다.
 * - tools/수요스캔/도구인기.js(11-27부터 날마다 도는 거름)와 tools/수집/오픈소스조사.js가 불러 쓴다.
 * - 거름 낱말, 복제 무리, 갓 만든 빈 계정 무리, README의 그래픽 메모리 요구(GB) 읽기.
 * 네트워크를 쓰지 않는 순수 함수다. 계정 답은 부르는 쪽이 모아 넘긴다.
 */

/* 거름 낱말 — 이름 · 설명 · 토픽 · 태그를 소문자로 바꾸고 - _ / 를 띄어쓰기로 바꾼 글에서 찾는다.
 * 영문 낱말은 앞뒤가 글자 · 숫자가 아닐 때만 맞는다. 끝의 *는 「뒤는 무엇이 와도」(crack* → cracked · cracking).
 * 한자 · 한글 낱말은 그대로 들어 있으면 맞는다. 낱말을 더할 때는 정상 도구를 잘못 거르지 않는지 오늘 위 100개로 한 번 본다. */
const BLOCK_WORDS = {
  '저작권 침해 · 불법 복제': ['piracy', 'pirate*', 'warez', 'torrent*', 'crack', 'cracked', 'cracking', 'keygen', 'serial key*', 'drm bypass', 'drm removal', 'remove drm', 'denuvo', 'iptv', 'free movies', 'youtube downloader', 'video downloader', 'music downloader', 'spotify downloader', 'manga downloader', '破解', '盗版', '注册机', '激活码'],
  '게임 치트 · 불법 실행': ['cheat*', 'aimbot', 'wallhack', 'triggerbot', 'esp hack', 'mod menu', 'game hack*', 'game trainer', 'recomp', 'recompil*', 'game dump', 'your own dump', 'xbox series', 'gta vi', 'gta 6', 'gta6', 'rage 9', 'switch games', 'switch 2', 'nintendo switch', 'achievement manager', 'achievement unlocker', '外挂', '作弊'],
  '계정 · 비밀번호 · 토큰 빼내기': ['password extract*', 'password dump*', 'password recovery', 'credential extract*', 'credential dump*', 'credential harvest*', 'stealer', 'token grabber', 'token logger', 'grabber', 'cookie stealer', 'session hijack*', 'keylogger', 'phishing', 'brute force', 'bruteforce', 'wifi hack*', 'wifi crack*', 'router password', 'account checker', 'combo list', '凭据提取', '密码提取', '获取密码', '管理密码', '盗号', '撞库'],
  '우회(탈옥 · 결제 · 보안 · 검열 풀기)': ['jailbreak*', 'bypass*', 'paywall', 'uncensored', 'abliterat*', 'heretic', 'unlock premium', 'premium unlock*', 'activation bypass', 'kms activ*', 'icloud bypass', 'frp bypass', 'region code', 'mobilegestalt', 'anti cheat bypass', 'captcha solv*', 'captcha bypass', 'invite code', '邀请码', '破甲', '越狱', '绕过'],
  '디도스 · 공격 도구': ['ddos', 'dos attack', 'stresser', 'booter', 'botnet', 'flood attack', 'exploit kit', 'ransomware', 'remote access trojan', 'malware'],
  '몰래 찍기 · 위치 속이기': ['spy', 'spyware', 'stalker*', 'hidden camera', 'secret record*', 'covert', 'location spoof*', 'location simulat*', 'fake gps', 'gps spoof*', '虚拟定位', '偷拍'],
  '벗기기 같은 성적 합성': ['nsfw', 'nude*', 'nudify', 'undress*', 'deepnude', 'porn*', 'hentai', 'erotic*', 'eros', '10eros', 'h3eros', 'r18', '成人'],
  '남의 얼굴 바꿔치기': ['face swap*', 'faceswap*', 'head swap*', 'headswap', 'deepfake*', 'face replace*', 'deep live cam', '换脸'],
};

/* 무리를 묶는 기준. 도구인기.js의 「기본」도 이 값을 쓴다 */
const LIMITS = Object.freeze({
  newAccountDays: 30, emptyRepos: 3, emptyFollowers: 3, groupSize: 2, groupDays: 14,
  descSimilar: 0.5, nameChars: 6,
});

const normalize = s => String(s || '').toLowerCase().replace(/[-_/]+/g, ' ');

function wordPattern(w) {
  const open = w.endsWith('*');
  const body = (open ? w.slice(0, -1) : w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  if (!/^[\x00-\x7f]+$/.test(w)) return new RegExp(body);
  return new RegExp(`(?<![a-z0-9])${body}${open ? '' : '(?![a-z0-9])'}`);
}
const PATTERNS = Object.entries(BLOCK_WORDS).map(([group, words]) => ({ group, list: words.map(w => [w, wordPattern(w)]) }));

/** 글에서 거름 낱말을 찾는다 → [{group, word}] (갈래마다 처음 맞은 하나) */
function blockedWords(text) {
  const t = normalize(text);
  const hits = [];
  for (const { group, list } of PATTERNS) {
    const hit = list.find(([, re]) => re.test(t));
    if (hit) hits.push({ group, word: hit[0].replace(/\*$/, '') });
  }
  return hits;
}

// ───────────── 복제 무리 ─────────────

const COMMON = new Set('the and for with your you from that this into are can its all any our use using free open source based tool app'.split(' '));
const wordSet = s => new Set(normalize(s).split(/[^a-z0-9가-힣\u4e00-\u9fff]+/).filter(w => w.length >= 3 && !COMMON.has(w)));
function similarity(a, b) {
  if (a.size < 4 || b.size < 4) return 0;
  let same = 0;
  for (const w of a) if (b.has(w)) same += 1;
  return same / (a.size + b.size - same);
}
const nameBone = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * 복제 무리 — 주인이 다른 두 줄이 ① 이름 뼈(글자 · 숫자만, 6자 이상) 하나가 다른 하나에 들어 있거나 ② 설명 낱말 겹침(자카드)이 0.5 이상이거나
 * ③ 허깅페이스 base_model 태그로 다른 줄을 가리키면 같은 무리로 묶는다. 무리마다 가장 먼저 만들어진 하나만 원본으로 남기고 나머지는
 * 「복제 무리」로 뺀다. 원본은 다른 거름으로 따로 떨어질 수 있다(그래도 복제는 복제다).
 * rows: [{ key, owner, name, desc, created, bases }] → Map(key → 원본 key) (원본 자신은 넣지 않는다)
 */
function cloneGroups(rows) {
  const parent = rows.map((_, i) => i);
  const root = i => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const join = (i, j) => { const a = root(i), b = root(j); if (a !== b) parent[b] = a; };
  const bones = rows.map(x => nameBone(x.name));
  const sets = rows.map(x => wordSet(x.desc));
  const at = new Map(rows.map((x, i) => [x.key, i]));
  for (let i = 0; i < rows.length; i += 1) {
    for (const b of rows[i].bases || []) if (at.has(b) && at.get(b) !== i) join(at.get(b), i);
    for (let j = i + 1; j < rows.length; j += 1) {
      if (rows[i].owner === rows[j].owner) continue;
      const [a, b] = bones[i].length <= bones[j].length ? [bones[i], bones[j]] : [bones[j], bones[i]];
      if ((a.length >= LIMITS.nameChars && b.includes(a)) || similarity(sets[i], sets[j]) >= LIMITS.descSimilar) join(i, j);
    }
  }
  const groups = new Map();
  rows.forEach((_, i) => { const r = root(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); });
  const original = new Map();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    // 만든 때를 모르는 줄은 맨 뒤다. 상세를 못 읽은 복제가 날짜를 아는 원본을 밀어내지 않게 한다(GPT 검수 GA9)
    members.sort((a, b) => {
      const x = String(rows[a].created || ''), y = String(rows[b].created || '');
      return x && y ? x.localeCompare(y) : x ? -1 : y ? 1 : 0;
    });
    for (const k of members.slice(1)) original.set(rows[k].key, rows[members[0]].key);
  }
  return original;
}

/* 빈 새 계정: 가입한 지 30일 안에 저장소를 올렸고 공개 저장소 3개 · 팔로워 3명 이하인 개인 계정 */
function emptyNewAccount(created, account) {
  const c = account;
  if (!c || c.type !== 'User' || !c.joined) return false;
  const age = (Date.parse(created) - Date.parse(c.joined)) / 86400e3;
  return age <= LIMITS.newAccountDays && (c.repos ?? 99) <= LIMITS.emptyRepos && (c.followers ?? 99) <= LIMITS.emptyFollowers;
}

/**
 * 갓 만든 빈 계정 무리 — 빈 새 계정의 저장소가 14일 안에 둘 이상 위 목록에 함께 섰으면 모두 뺀다(11-27 실측: 11-16~23 가입 · 저장소 1개 ·
 * 팔로워 0인 계정 다섯이 「Free open-source ... for Windows」 저장소로 각각 별 천 개 넘게 받았다 — 별 부풀리기 · 악성 설치 파일 의심 꼴).
 * rows: [{ key, created, account: {joined, repos, followers, type} }] → Set(뺄 key)
 */
function newAccountGroups(rows) {
  const empty = rows.filter(x => emptyNewAccount(x.created, x.account));
  const out = new Set();
  for (const a of empty) {
    const near = empty.filter(b => Math.abs(Date.parse(a.created) - Date.parse(b.created)) <= LIMITS.groupDays * 86400e3);
    if (near.length >= LIMITS.groupSize) near.forEach(b => out.add(b.key));
  }
  return out;
}

/* GitHub /users 답 → 계정 칸 */
const accountOf = u => (u && typeof u === 'object' ? { joined: u.created_at, repos: u.public_repos, followers: u.followers, type: u.type } : null);

// ───────────── 그래픽 메모리 요구 ─────────────

/* 「16GB VRAM」, 「24 GB of GPU memory」, 「8GB 이상의 그래픽 메모리」, 「VRAM: 12 GB」 */
const MEM_WORD = '(?:VRAM|GPU|video memory|显存|그래픽\\s*(?:카드\\s*)?메모리|비디오\\s*메모리)';
const NUM_FIRST = new RegExp(`(\\d{1,3}(?:\\.\\d)?)[ \\t]*(?:GB|GiB|G)\\b[ \\t]*(?:of[ \\t]+|이상의?[ \\t]*|以上)?(?:\\+[ \\t]*)?${MEM_WORD}`, 'gi');
// 이름 뒤에는 「:」 「=」 「of」 「at least」 「≥」 같은 이음말만 받는다. 「GPU memory and 8 GB of system RAM」의 8을 잡지 않는다(GPT 검수 GA10)
// 이음말은 「:」 뒤에 「at least」가 오는 것처럼 둘까지 받고, 줄은 넘지 않는다(GPT 다시 검수 GA1 · GA11)
const WORD_FIRST = new RegExp(`(?:VRAM|GPU memory|显存|그래픽[ \\t]*(?:카드[ \\t]*)?메모리)[ \\t]*(?:[:：=][ \\t]*)?(?:(?:\\bof\\b|\\bat least\\b|\\bminimum\\b|≥|>=|는|은)[ \\t]*)?(\\d{1,3}(?:\\.\\d)?)[ \\t]*(?:GB|GiB|G)\\b`, 'gi');

/** README에 적힌 그래픽 메모리 요구 → GB 숫자(언급 가운데 가장 작은 값) 또는 null.
 *  가장 작은 값을 쓰는 까닭: 「작은 판 16GB, 큰 판 80GB」면 이 PC에서 돌릴 수 있는 길은 16GB부터다. */
function vramGb(text) {
  // NBSP와 좁은 공백, 전각 숫자를 먼저 푼다. 힌트라 놓침은 받아들인다. 표시가 없다고 가볍다는 뜻이 아니다(Fable 설계 검토 E)
  const s = String(text || '').normalize('NFKC');
  const found = [];
  for (const m of s.matchAll(NUM_FIRST)) found.push(Number(m[1]));
  for (const m of s.matchAll(WORD_FIRST)) found.push(Number(m[1]));
  const ok = found.filter(n => n >= 2 && n <= 1000);
  return ok.length ? Math.min(...ok) : null;
}

/** README 요구가 이 PC의 그래픽 메모리(MB)보다 크면 그 요구 GB, 아니면 null. 진단 값이 없으면 null */
function heavyFor(readme, gpuMemMb) {
  const need = vramGb(readme);
  if (need == null || !Number.isFinite(gpuMemMb) || gpuMemMb <= 0) return null;
  return need * 1024 > gpuMemMb ? need : null;
}

module.exports = { BLOCK_WORDS, LIMITS, normalize, blockedWords, cloneGroups, newAccountGroups, emptyNewAccount, accountOf, vramGb, heavyFor };
