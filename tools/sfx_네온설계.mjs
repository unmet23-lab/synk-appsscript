#!/usr/bin/env node
// Gemini Neon SFX 설계 다리 — 영상의 시각 사건으로 0.1초 단위 SFX 큐 시트를 받고, 검증하고, ffmpeg로 얹는다.
// 외부 npm 패키지 없이 Node 내장 모듈만 쓴다.
//
//   node tools/sfx_네온설계.mjs 프롬프트 --영상 최종.mp4 [--컷표 관문_컷표.json] [--밖 sfx_지시문.txt]
//   node tools/sfx_네온설계.mjs 검증 --큐 sfx_큐.json [--영상 최종.mp4]
//   node tools/sfx_네온설계.mjs 믹스스크립트 --큐 sfx_큐.json --매칭 매칭결과.json --영상 최종.mp4 --밖 최종_sfx.mp4 [--실행]
//
// 흐름: 프롬프트 → (Gemini Neon이 큐 시트 JSON 작성) → 검증 → sfx_오픈버스.mjs 일괄 → 믹스스크립트 → earshot timeline으로 전후 비교

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const 층들 = ['사건', '바탕', '연출'];
export const 이득범위 = { 최소: -40, 최대: 6 };
const 필수키 = ['id', 'atSec', 'durSec', 'layer', 'sceneEvent', 'query', 'earshotDesc', 'gainDb', 'fadeInSec', 'fadeOutSec'];

// ─────────────────────────────── 영상 정보

export function ffprobe정보읽기(json) {
  const 기본 = { durationSec: null, width: null, height: null, fps: null, hasAudio: false, 읽음: false };
  if (!json) return 기본;
  const streams = Array.isArray(json.streams) ? json.streams : [];
  const v = streams.find((s) => s.codec_type === 'video');
  const a = streams.find((s) => s.codec_type === 'audio');
  const 분수 = (s) => {
    const [n, d] = String(s || '').split('/').map(Number);
    return d ? n / d : Number.isFinite(n) ? n : null;
  };
  const dur = Number(json.format?.duration ?? v?.duration);
  const fps = 분수(v?.avg_frame_rate) || 분수(v?.r_frame_rate);
  return {
    durationSec: Number.isFinite(dur) ? Math.round(dur * 1000) / 1000 : null,
    width: v?.width ?? null,
    height: v?.height ?? null,
    fps: fps ? Math.round(fps * 1000) / 1000 : null,
    hasAudio: !!a,
    읽음: true,
  };
}

export function 영상정보(파일) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', 파일], { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (r.error || r.status !== 0) return ffprobe정보읽기(null);
  try { return ffprobe정보읽기(JSON.parse(r.stdout)); } catch { return ffprobe정보읽기(null); }
}

// ─────────────────────────────── 컷표 요약

/** SYNK 컷표(틀 2의 seq · 사건 · 소리사건)나 단순 배열에서 「시각 — 이름 — 설명」 줄을 뽑는다. */
export function 컷표요약(컷표, 최대줄 = 60) {
  if (!컷표) return [];
  const 줄 = [];
  const 시각읽기 = (x) => {
    const n = Number(x);
    return Number.isFinite(n) ? n : null;
  };
  if (Array.isArray(컷표.seq)) {
    for (const s of 컷표.seq) {
      if (Array.isArray(s)) 줄.push({ 시각: 시각읽기(s[1]), 이름: String(s[0] ?? ''), 설명: [s[2], s[3]].filter(Boolean).join(' · ') });
      else if (s && typeof s === 'object') 줄.push({ 시각: 시각읽기(s.시작 ?? s.start ?? s.atSec), 이름: String(s.이름 ?? s.name ?? s.id ?? ''), 설명: String(s.설명 ?? s.desc ?? '') });
    }
  }
  const 배열들 = [컷표.사건, 컷표.소리사건, 컷표.컷, 컷표.cuts, Array.isArray(컷표) ? 컷표 : null].filter(Array.isArray);
  for (const arr of 배열들) {
    for (const s of arr) {
      if (!s || typeof s !== 'object') continue;
      const t = 시각읽기(s.시각 ?? s.시작 ?? s.atSec ?? s.start ?? s.t);
      줄.push({ 시각: t, 이름: String(s.이름 ?? s.id ?? s.name ?? s.컷 ?? ''), 설명: String(s.설명 ?? s.사건 ?? s.desc ?? s.소리 ?? s.내용 ?? '').slice(0, 160) });
    }
  }
  return 줄.filter((x) => x.이름 || x.설명).sort((a, b) => (a.시각 ?? 1e9) - (b.시각 ?? 1e9)).slice(0, 최대줄);
}

// ─────────────────────────────── 지시문

export function 지시문만들기({ 영상이름, 정보, 컷줄 = [], 편이름 = '' }) {
  const L = 정보?.durationSec;
  const 메타 = [
    `파일: ${영상이름}`,
    `길이: ${L != null ? `${L}초` : '알 수 없음(영상에서 직접 확인)'}`,
    `해상도: ${정보?.width && 정보?.height ? `${정보.width}x${정보.height}` : '알 수 없음'}`,
    `fps: ${정보?.fps ?? '알 수 없음'}`,
    `원래 오디오 트랙: ${정보?.읽음 ? (정보.hasAudio ? '있음(내레이션·대사·BGM이 있을 수 있음)' : '없음') : '알 수 없음'}`,
  ];
  const 컷 = 컷줄.length
    ? 컷줄.map((c) => `- ${c.시각 != null ? `${c.시각.toFixed(2)}초` : '시각 미상'}  ${c.이름}${c.설명 ? ` — ${c.설명}` : ''}`).join('\n')
    : '(컷표 없음 — 화면에서 직접 컷 경계와 사건을 찾으세요)';
  const 예시 = {
    video: 영상이름,
    durationSec: L ?? 0,
    events: [
      { id: 'e01', atSec: 1.2, durSec: 0.6, layer: '사건', sceneEvent: '컵이 탁자에 놓인다', descKo: '도자기 컵이 나무 탁자에 짧게 닿는 소리', descEn: 'ceramic cup placed on wooden table', query: 'cup table', earshotDesc: 'short dry ceramic clink on a wooden table, close', gainDb: -12, fadeInSec: 0, fadeOutSec: 0.1 },
      { id: 'b01', atSec: 0, durSec: Math.min(8, L || 8), layer: '바탕', sceneEvent: '조용한 사무실 공기', descKo: '멀리 냉난방기와 낮은 실내 웅성임', descEn: 'quiet office room tone', query: 'office room tone', earshotDesc: 'soft quiet indoor room tone with distant air conditioning hum', gainDb: -30, fadeInSec: 0.5, fadeOutSec: 0.8 },
    ],
  };
  return `너는 SYNK 영상의 효과음(SFX) 디자이너다. 첨부한 영상을 처음부터 끝까지 프레임 단위로 보고, 화면에서 일어나는 시각 사건에 맞는 SFX 큐 시트를 만든다.
${편이름 ? `\n편: ${편이름}\n` : ''}
## 영상 정보
${메타.join('\n')}

## 컷 시각표
${컷}

## SYNK 효과음 규칙
1. 시각은 0.1초 단위로 적는다(소수 첫째 자리). 사건 효과음의 어택은 해당 프레임에서 ±0.05초 안에 들어오게 atSec을 잡는다.
2. 층(layer)은 셋 중 하나만 쓴다.
   - 사건: 화면에서 보이는 짧은 동작(닫힘, 두드림, 놓기, 발걸음, 클릭). 0.1~2초.
   - 바탕: 장소의 공기와 앰비언스(실내 공기, 거리, 빗소리). 길게 깔고 페이드를 넉넉히 준다.
   - 연출: 전환, 강조, 등장(우쉬, 라이저, 히트, 반짝임). 과하지 않게 컷 경계에만.
3. BGM은 넣지 않는다. 음악은 따로 섞으니 큐 시트는 효과음만 다룬다.
4. 말머리에 강한 효과음을 겹치지 않는다. 내레이션·대사가 시작되는 순간과 그 뒤 0.3초에는 사건·연출의 큰 소리를 두지 말고, 꼭 필요하면 gainDb를 -18dB 아래로 낮춘다.
5. 같은 시각에 사건 층 소리가 셋 넘게 겹치지 않게 한다. 바탕은 한 번에 하나만 깐다.
6. query는 Openverse 효과음 검색에 바로 넣을 2~4단어 영문 키워드다(예: "door slam", "keyboard typing", "whoosh transition"). 고유명사·브랜드·형용사 나열은 피한다.
7. earshotDesc는 EarShot 청음 선별용 영문 한 문장이다. 재질, 거리, 길이, 밝기 같은 질감을 묘사한다(예: "short muffled wooden door slam in a small room, close").
8. gainDb는 -40~+6 사이다. 보통 사건 -18~-8, 바탕 -34~-24, 연출 -20~-10을 기준으로 잡는다.
9. fadeInSec · fadeOutSec은 0 이상이고 둘을 더해 durSec을 넘지 않게 한다.
10. atSec은 0 이상, 영상 길이${L != null ? `(${L}초)` : ''} 미만이고 atSec+durSec이 영상 길이를 넘지 않게 한다.
11. 소리가 날 이유가 없는 장면에는 억지로 넣지 않는다. 사건마다 sceneEvent에 화면 근거를 한국어로 적는다.

## 답 형식
설명 없이 아래 꼴의 JSON 하나만 낸다. events는 atSec 순서로 정렬하고, id는 겹치지 않게 짓는다(사건 e01…, 바탕 b01…, 연출 f01…).
필수 키: ${필수키.join(', ')} (descKo · descEn은 사람이 읽는 한/영 묘사로 함께 적는다)

\`\`\`json
${JSON.stringify(예시, null, 2)}
\`\`\`
`;
}

// ─────────────────────────────── 검증

const 수 = (x) => typeof x === 'number' && Number.isFinite(x);

export function 큐검증(큐, { 영상길이 } = {}) {
  const 오류 = [];
  const 경고 = [];
  const events = Array.isArray(큐) ? 큐 : 큐?.events;
  if (!Array.isArray(events)) return { 통과: false, 오류: ['events 배열이 없습니다.'], 경고, 통계: { 총: 0 } };
  const L = 수(영상길이) && 영상길이 > 0 ? 영상길이 : 수(큐?.durationSec) && 큐.durationSec > 0 ? 큐.durationSec : null;
  if (L == null) 경고.push('영상 길이를 몰라 시각 초과 검사를 건너뜁니다(--영상을 주거나 durationSec을 적으세요).');
  const 본id = new Set();
  const 층별 = Object.fromEntries(층들.map((x) => [x, 0]));
  events.forEach((e, i) => {
    const 이름 = `#${i + 1}${e?.id ? `(${e.id})` : ''}`;
    if (!e || typeof e !== 'object') { 오류.push(`${이름}: 항목이 객체가 아닙니다.`); return; }
    for (const k of 필수키) if (!(k in e) || e[k] === null || e[k] === undefined) 오류.push(`${이름}: 필수 키 ${k}가 없습니다.`);
    if (e.id != null) {
      if (본id.has(String(e.id))) 오류.push(`${이름}: id가 겹칩니다.`);
      본id.add(String(e.id));
    }
    for (const k of ['atSec', 'durSec', 'gainDb', 'fadeInSec', 'fadeOutSec']) if (k in e && e[k] != null && !수(e[k])) 오류.push(`${이름}: ${k}는 숫자여야 합니다(${JSON.stringify(e[k])}).`);
    if ('layer' in e && e.layer != null) {
      if (!층들.includes(e.layer)) 오류.push(`${이름}: layer는 ${층들.join('/')} 중 하나여야 합니다(${JSON.stringify(e.layer)}).`);
      else 층별[e.layer]++;
    }
    for (const k of ['query', 'earshotDesc', 'sceneEvent']) if (k in e && e[k] != null && !String(e[k]).trim()) 오류.push(`${이름}: ${k}가 비었습니다.`);
    if (수(e.query?.length) && /[가-힣]/.test(e.query)) 경고.push(`${이름}: query에 한글이 있습니다. Openverse는 영문 키워드가 잘 찾습니다.`);
    if (수(e.atSec)) {
      if (e.atSec < 0) 오류.push(`${이름}: atSec이 음수입니다(${e.atSec}).`);
      if (L != null && e.atSec >= L) 오류.push(`${이름}: atSec ${e.atSec}초가 영상 길이 ${L}초를 넘습니다.`);
      if (Math.abs(e.atSec * 10 - Math.round(e.atSec * 10)) > 1e-6) 경고.push(`${이름}: atSec ${e.atSec}이 0.1초 단위가 아닙니다.`);
    }
    if (수(e.durSec)) {
      if (e.durSec <= 0) 오류.push(`${이름}: durSec은 0보다 커야 합니다(${e.durSec}).`);
      if (L != null && 수(e.atSec) && e.atSec < L && e.atSec + e.durSec > L + 1e-6) 경고.push(`${이름}: 끝(${(e.atSec + e.durSec).toFixed(2)}초)이 영상 길이를 넘어 믹스에서 잘립니다.`);
    }
    if (수(e.gainDb) && (e.gainDb < 이득범위.최소 || e.gainDb > 이득범위.최대)) 오류.push(`${이름}: gainDb ${e.gainDb}dB가 ${이득범위.최소}~+${이득범위.최대}dB 밖입니다.`);
    for (const k of ['fadeInSec', 'fadeOutSec']) if (수(e[k]) && e[k] < 0) 오류.push(`${이름}: ${k}가 음수입니다.`);
    if (수(e.fadeInSec) && 수(e.fadeOutSec) && 수(e.durSec) && e.durSec > 0 && e.fadeInSec + e.fadeOutSec > e.durSec + 1e-6) 경고.push(`${이름}: 페이드 합(${e.fadeInSec + e.fadeOutSec}초)이 durSec(${e.durSec}초)보다 깁니다.`);
  });
  // 사건 층이 같은 순간 셋 넘게 겹치는지
  const 사건 = events.filter((e) => e?.layer === '사건' && 수(e.atSec) && 수(e.durSec));
  for (const a of 사건) {
    const 겹 = 사건.filter((b) => b.atSec <= a.atSec + 1e-9 && b.atSec + b.durSec > a.atSec + 1e-9).length;
    if (겹 > 3) { 경고.push(`${a.atSec}초에 사건 층이 ${겹}개 겹칩니다.`); break; }
  }
  return { 통과: 오류.length === 0, 오류, 경고, 통계: { 총: events.length, 층별, 영상길이: L } };
}

// ─────────────────────────────── 믹스

const 초 = (x) => {
  const v = Math.max(0, Math.round(Number(x) * 1000) / 1000);
  return String(v);
};

/** 매칭결과.json에서 id → 파일 절대경로 맵을 만든다. */
export function 매칭맵(매칭, 매칭파일 = '') {
  const 바탕 = 매칭?.폴더 || (매칭파일 ? path.dirname(path.resolve(매칭파일)) : process.cwd());
  const 줄들 = Array.isArray(매칭) ? 매칭 : 매칭?.matches ?? [];
  const 맵 = new Map();
  for (const m of 줄들) {
    if (!m?.id || !(m.파일절대경로 || m.file)) continue;
    const p = m.파일절대경로 && fs.existsSync(m.파일절대경로) ? m.파일절대경로 : path.resolve(바탕, m.file);
    맵.set(String(m.id), p);
  }
  return 맵;
}

/**
 * ffmpeg 9.0.2 안전 믹스 계획.
 * - 늦춤은 adelay 대신 anullsrc + concat (adelay가 앞을 무음으로 채우지 않는 함정)
 * - 모든 갈래는 apad=whole_dur=L,atrim=0:L 로 길이를 못 박는다(끝없는 apad 멈춤 함정)
 * - amix=normalize=0:dropout_transition=0 로 음량이 갈래 수에 따라 줄지 않게 한다
 */
export function 믹스계획({ 큐, 파일맵, 영상, 밖, 영상길이, 원음있음 = true, 파일길이 = {}, sfx파일 }) {
  const L = Number(영상길이);
  if (!(L > 0)) throw new Error('영상 길이를 알아야 믹스를 짤 수 있습니다.');
  const events = (Array.isArray(큐) ? 큐 : 큐?.events ?? []).filter((e) => e && 수(e.atSec) && e.atSec >= 0 && e.atSec < L);
  const 쓴것 = [];
  const 빠진것 = [];
  for (const e of events) {
    const f = 파일맵 instanceof Map ? 파일맵.get(String(e.id)) : 파일맵?.[e.id];
    if (f) 쓴것.push({ e, f }); else 빠진것.push(String(e.id));
  }
  if (!쓴것.length) throw new Error('매칭된 효과음 파일이 하나도 없습니다.');

  const 그래프 = [];
  const 라벨 = [];
  쓴것.forEach(({ e, f }, i) => {
    const 입력 = i + 1;
    const 남은 = L - e.atSec;
    let d = Math.min(수(e.durSec) && e.durSec > 0 ? e.durSec : 남은, 남은);
    const 실길이 = 파일길이[f] ?? 파일길이[e.id];
    if (수(실길이) && 실길이 > 0) d = Math.min(d, 실길이);
    const fi = Math.min(Math.max(0, Number(e.fadeInSec) || 0), d / 2);
    const fo = Math.min(Math.max(0, Number(e.fadeOutSec) || 0), d / 2);
    const g = Math.max(이득범위.최소, Math.min(이득범위.최대, Number(e.gainDb) || 0));
    const 체인 = [
      'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo',
      `atrim=0:${초(d)}`,
      'asetpts=PTS-STARTPTS',
    ];
    if (fi > 0) 체인.push(`afade=t=in:st=0:d=${초(fi)}`);
    if (fo > 0) 체인.push(`afade=t=out:st=${초(d - fo)}:d=${초(fo)}`);
    체인.push(`volume=${g}dB`);
    그래프.push(`[${입력}:a]${체인.join(',')}[s${i}]`);
    const 길이고정 = `apad=whole_dur=${초(L)},atrim=0:${초(L)},asetpts=PTS-STARTPTS[d${i}]`;
    if (e.atSec >= 0.001) {
      그래프.push(`anullsrc=r=48000:cl=stereo,atrim=0:${초(e.atSec)},aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[z${i}]`);
      그래프.push(`[z${i}][s${i}]concat=n=2:v=0:a=1,${길이고정}`);
    } else {
      그래프.push(`[s${i}]${길이고정}`);
    }
    라벨.push(`[d${i}]`);
  });
  그래프.push(`${라벨.join('')}amix=inputs=${라벨.length}:normalize=0:dropout_transition=0,apad=whole_dur=${초(L)},atrim=0:${초(L)},asplit=2[sfxw][sfxm]`);
  if (원음있음) {
    그래프.push(`[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${초(L)},atrim=0:${초(L)}[va]`);
    그래프.push(`[va][sfxm]amix=inputs=2:normalize=0:dropout_transition=0,atrim=0:${초(L)},alimiter=limit=0.97[mix]`);
  } else {
    그래프.push(`[sfxm]alimiter=limit=0.97[mix]`);
  }
  const filterGraph = 그래프.join(';\n');
  const sfxOnly = sfx파일 || path.join(path.dirname(밖 || '.'), 'sfx_only.wav');
  const 입력args = ['-i', 영상, ...쓴것.flatMap(({ f }) => ['-i', f])];
  const 출력args = [
    '-map', '[sfxw]', '-c:a', 'pcm_s16le', '-ar', '48000', '-t', 초(L), sfxOnly,
    '-map', '0:v:0', '-map', '[mix]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', 초(L), '-movflags', '+faststart', 밖,
  ];
  return {
    영상길이: L,
    쓴것: 쓴것.map(({ e, f }) => ({ id: e.id, atSec: e.atSec, layer: e.layer, 파일: f })),
    빠진것,
    filterGraph,
    sfxOnly,
    // 그래프를 인자로 바로 넣는 꼴(보여주기용)과 파일로 넣는 꼴(실행용, Windows 명령줄 길이 한도 회피)
    args: ['-nostdin', '-hide_banner', '-y', ...입력args, '-filter_complex', filterGraph.replace(/\n/g, ''), ...출력args],
    args파일용: (그래프파일) => ['-nostdin', '-hide_banner', '-y', ...입력args, '-/filter_complex', 그래프파일, ...출력args],
  };
}

function 셸인용(a) {
  const s = String(a);
  return /^[\w\-.:/\\=+,[\]@가-힣]+$/.test(s) ? s : `"${s.replace(/(["\\$`])/g, '\\$1')}"`;
}

// ─────────────────────────────── CLI

function 인자읽기(argv) {
  const 위치 = [];
  const 옵션 = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (v !== undefined) 옵션[k] = v;
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) 옵션[k] = argv[++i];
      else 옵션[k] = true;
    } else if (a === '-h') 옵션.help = true;
    else 위치.push(a);
  }
  return { 위치, 옵션 };
}

const 도움말 = `Gemini Neon SFX 설계 다리 (큐 시트 지시문 · 검증 · ffmpeg 믹스)

쓰는 법
  node tools/sfx_네온설계.mjs 프롬프트 --영상 <파일.mp4> [--컷표 <컷표.json>] [--밖 <프롬프트.txt>]
  node tools/sfx_네온설계.mjs 검증 --큐 <큐시트.json> [--영상 <파일.mp4>] [--json]
  node tools/sfx_네온설계.mjs 믹스스크립트 --큐 <큐시트.json> --매칭 <매칭결과.json> --영상 <입력.mp4> --밖 <출력.mp4> [--실행]

흐름
  1. 프롬프트로 지시문을 만들고, 영상과 함께 Gemini Neon(Antigravity 직접 열람 또는 아르곤웹.js MP4 첨부)에 넘긴다.
  2. 돌려받은 JSON을 큐시트로 저장하고 검증한다(오류가 0이어야 다음으로).
  3. node tools/sfx_오픈버스.mjs 일괄 --큐 <큐시트.json> --밖 <폴더> --earshot
  4. 믹스스크립트로 ffmpeg 명령을 보고, --실행으로 sfx_only.wav와 합본을 만든다.
  5. earshot timeline <출력.mp4> --cues <큐시트 시각> 으로 믹스 전후를 견준다.

큐 시트 항목
  { id, atSec, durSec, layer(사건|바탕|연출), sceneEvent, query, earshotDesc, gainDb(-40~+6), fadeInSec, fadeOutSec }

종료 코드  0 정상 · 1 검증 오류 또는 실행 실패 · 2 인자 잘못
`;

function json읽기(p, 이름) {
  if (!p || p === true) throw Object.assign(new Error(`--${이름} <파일>이 필요합니다.`), { 코드: 2 });
  if (!fs.existsSync(p)) throw Object.assign(new Error(`${이름} 파일이 없습니다: ${p}`), { 코드: 2 });
  const 글 = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
  // Gemini가 ```json 울타리째 돌려준 경우도 받아 준다
  const m = 글.match(/```(?:json)?\s*([\s\S]*?)```/);
  try { return JSON.parse(m ? m[1] : 글); } catch (e) { throw Object.assign(new Error(`${이름} JSON을 읽지 못했습니다: ${e.message}`), { 코드: 1 }); }
}

async function main(argv) {
  const { 위치, 옵션 } = 인자읽기(argv);
  const 명령 = 위치[0];
  if (!명령 || 옵션.help || 옵션.도움말 || 명령 === 'help' || 명령 === '도움말') { console.log(도움말); return 0; }

  if (명령 === '프롬프트') {
    if (!옵션.영상 || 옵션.영상 === true) { console.error('--영상 <파일.mp4>가 필요합니다.'); return 2; }
    const 정보 = fs.existsSync(옵션.영상) ? 영상정보(옵션.영상) : ffprobe정보읽기(null);
    if (!정보.읽음) console.warn(`영상 정보를 읽지 못해 기본값으로 씁니다: ${옵션.영상}`);
    let 컷줄 = [];
    let 편이름 = '';
    if (옵션.컷표 && 옵션.컷표 !== true) {
      const 컷표 = json읽기(옵션.컷표, '컷표');
      컷줄 = 컷표요약(컷표);
      편이름 = 컷표?.편?.이름 ?? '';
    }
    const 글 = 지시문만들기({ 영상이름: path.basename(옵션.영상), 정보, 컷줄, 편이름 });
    if (옵션.밖 && 옵션.밖 !== true) {
      fs.mkdirSync(path.dirname(path.resolve(옵션.밖)), { recursive: true });
      fs.writeFileSync(옵션.밖, 글, 'utf8');
      console.log(`지시문을 썼습니다 → ${path.resolve(옵션.밖)} (길이 ${정보.durationSec ?? '?'}초, 컷 ${컷줄.length}줄)`);
    } else console.log(글);
    return 0;
  }

  if (명령 === '검증') {
    const 큐 = json읽기(옵션.큐, '큐');
    const 영상길이 = 옵션.영상 && 옵션.영상 !== true ? 영상정보(옵션.영상).durationSec : null;
    const r = 큐검증(큐, { 영상길이 });
    if (옵션.json) { console.log(JSON.stringify(r, null, 2)); return r.통과 ? 0 : 1; }
    const s = r.통계;
    console.log(`큐 ${s.총}개 (사건 ${s.층별?.사건 ?? 0} · 바탕 ${s.층별?.바탕 ?? 0} · 연출 ${s.층별?.연출 ?? 0}), 영상 길이 ${s.영상길이 ?? '?'}초`);
    for (const x of r.오류) console.log(`  오류  ${x}`);
    for (const x of r.경고) console.log(`  경고  ${x}`);
    console.log(r.통과 ? '통과했습니다.' : `오류 ${r.오류.length}건을 고쳐야 합니다.`);
    return r.통과 ? 0 : 1;
  }

  if (명령 === '믹스스크립트') {
    for (const k of ['큐', '매칭', '영상', '밖']) if (!옵션[k] || 옵션[k] === true) { console.error(`--${k}가 필요합니다.`); return 2; }
    const 큐 = json읽기(옵션.큐, '큐');
    const 매칭 = json읽기(옵션.매칭, '매칭');
    const 정보 = 영상정보(옵션.영상);
    const L = 정보.durationSec ?? Number(큐?.durationSec);
    if (!(L > 0)) { console.error('영상 길이를 읽지 못했습니다. ffprobe를 확인하세요.'); return 1; }
    const 검 = 큐검증(큐, { 영상길이: L });
    if (!검.통과) { console.error(`큐 시트에 오류 ${검.오류.length}건이 있어 멈춥니다. 먼저 검증을 통과시키세요.`); 검.오류.slice(0, 10).forEach((x) => console.error(`  ${x}`)); return 1; }
    const 파일맵 = 매칭맵(매칭, 옵션.매칭);
    const 파일길이 = {};
    for (const [, f] of 파일맵) {
      if (!fs.existsSync(f)) continue;
      const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', f], { encoding: 'utf8', windowsHide: true });
      const v = Number(String(r.stdout || '').trim());
      if (Number.isFinite(v)) 파일길이[f] = v;
    }
    for (const [id, f] of 파일맵) if (!fs.existsSync(f)) { console.warn(`  파일이 없어 뺍니다: ${id} → ${f}`); 파일맵.delete(id); }
    const 밖 = path.resolve(옵션.밖);
    const 계획 = 믹스계획({ 큐, 파일맵, 영상: path.resolve(옵션.영상), 밖, 영상길이: L, 원음있음: 정보.hasAudio, 파일길이 });
    if (계획.빠진것.length) console.warn(`매칭 파일이 없어 빠진 큐: ${계획.빠진것.join(', ')}`);
    console.log(`효과음 ${계획.쓴것.length}개를 ${L}초 영상에 얹습니다${정보.hasAudio ? '(원래 소리와 섞음)' : '(원래 소리 없음)'}.\n`);
    console.log(['ffmpeg', ...계획.args].map(셸인용).join(' '));
    if (!옵션.실행) { console.log('\n실제로 만들려면 --실행을 붙이세요.'); return 0; }
    fs.mkdirSync(path.dirname(밖), { recursive: true });
    const 그래프파일 = path.join(path.dirname(밖), `${path.parse(밖).name}.sfx_filter.txt`);
    fs.writeFileSync(그래프파일, 계획.filterGraph, 'utf8');
    const r = spawnSync('ffmpeg', 계획.args파일용(그래프파일), { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
    if (r.error || r.status !== 0) { console.error(`ffmpeg 실패(종료 ${r.status ?? r.error?.message})`); return 1; }
    console.log(`\n만들었습니다\n  효과음만  ${계획.sfxOnly}\n  합본      ${밖}\n전후 비교: earshot timeline "${밖}" --json  /  earshot timeline "${path.resolve(옵션.영상)}" --json`);
    return 0;
  }

  console.error(`모르는 명령: ${명령}\n`);
  console.log(도움말);
  return 2;
}

const 직접실행 = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (직접실행) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(`오류: ${e.message}`); process.exitCode = e.코드 ?? 1; });
}
