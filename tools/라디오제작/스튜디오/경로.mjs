// SYNK 브리핑 영구 스튜디오 자산 경로 해석기.
// 찾는 순서(파일마다 따로): SYNK_RADIO_STUDIO_DIR → D:/SYNK_tools/synkbrief-studio → 저장소 tools/라디오제작/스튜디오/plates
// 큰 파일(돌리 영상, 장작불 소리)은 저장소 밖 영구 도구 폴더에만 있고, 가벼운 플레이트와 배치 JSON은 저장소에 있다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const STUDIO_HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_PLATES_DIR = path.join(STUDIO_HERE, 'plates');
export const DEFAULT_STUDIO_DIR = 'D:/SYNK_tools/synkbrief-studio';
export const REPO_ROOT = path.resolve(STUDIO_HERE, '..', '..', '..');

/** 이름 → 파일 이름. required=false인 것은 없어도 ok를 깨지 않는다(대체 경로가 있다). */
export const STUDIO_FILES = {
  plateLeft: { file: 'plate_left.jpg', required: true },
  plateRight: { file: 'plate_right.jpg', required: true },
  plateShared: { file: 'plate_shared.jpg', required: true },
  studioWideDark: { file: 'studio_wide_dark.jpg', required: true },
  ledLeft: { file: 'led_left.png', required: true },
  ledRight: { file: 'led_right.png', required: true },
  layout: { file: 'studio_layout.json', required: true },
  dollyRects: { file: 'dolly_oled_rects.json', required: true },
  dolly: { file: 'dolly_wide_to_lock.mp4', required: false },     // 없으면 인트로 끝을 studio_wide_dark.jpg로 맞춘다
  fireplace: { file: 'fireplace_pd.flac', required: true },
  fireplaceLoop: { file: 'fireplace_loop.flac', required: false }, // hearth_audio가 처음 쓸 때 만든다
  // 9:16 쇼츠용 세로 플레이트. 없으면 쇼츠는 평면(classic) 9:16으로 내려간다.
  plate9x16Left: { file: 'plate_9x16_left.jpg', required: false },
  plate9x16Right: { file: 'plate_9x16_right.jpg', required: false },
  plate9x16Shared: { file: 'plate_9x16_shared.jpg', required: false },
  led9x16Left: { file: 'led_9x16_left.png', required: false },
  led9x16Right: { file: 'led_9x16_right.png', required: false },
  layout9x16: { file: 'studio_layout_9x16.json', required: false },
};

/** 후보 폴더 목록(중복 제거, 순서 유지). */
export function studioSearchDirs({ dir = null, env = process.env } = {}) {
  const out = [];
  for (const d of [dir, env.SYNK_RADIO_STUDIO_DIR, DEFAULT_STUDIO_DIR, REPO_PLATES_DIR]) {
    if (!d) continue;
    const abs = path.resolve(d);
    if (!out.some((x) => x.toLowerCase() === abs.toLowerCase())) out.push(abs);
  }
  return out;
}

/**
 * 스튜디오 자산을 찾는다.
 * @returns {{ ok: boolean, dirs: string[], writableDir: string, files: Record<string,string|null>, found: Record<string,string>, missing: string[], missingOptional: string[], layout: object|null, layout9x16: object|null }}
 *   writableDir: 큰 파생 파일(fireplace_loop.flac 등)을 둘 저장소 밖 폴더(환경변수 → D: 순서, 저장소 plates는 쓰지 않는다)
 */
export function resolveStudioAssets({ dir = null, env = process.env, existsSync = fs.existsSync } = {}) {
  const dirs = studioSearchDirs({ dir, env });
  const files = {}; const found = {}; const missing = []; const missingOptional = [];
  for (const [key, { file, required }] of Object.entries(STUDIO_FILES)) {
    const hit = dirs.map((d) => path.join(d, file)).find((p) => existsSync(p)) || null;
    files[key] = hit;
    if (hit) found[key] = path.dirname(hit);
    else (required ? missing : missingOptional).push(file);
  }
  const writableDir = dirs.find((d) => path.resolve(d).toLowerCase() !== path.resolve(REPO_PLATES_DIR).toLowerCase()) || DEFAULT_STUDIO_DIR;
  let layout = null;
  if (files.layout) {
    try { layout = JSON.parse(fs.readFileSync(files.layout, 'utf8')); } catch (e) { missing.push(`studio_layout.json(읽기 실패: ${e.message})`); }
  }
  let layout9x16 = null;
  if (files.layout9x16) {
    try { layout9x16 = JSON.parse(fs.readFileSync(files.layout9x16, 'utf8')); } catch (e) { missingOptional.push(`studio_layout_9x16.json(읽기 실패: ${e.message})`); }
  }
  return { ok: missing.length === 0, dirs, writableDir, files, found, missing, missingOptional, layout, layout9x16 };
}

/** 사람이 읽는 한 줄 보고. */
export function describeStudioAssets(a) {
  const lines = [`스튜디오 자산: ${a.ok ? '모두 있음' : `빠진 파일 ${a.missing.length}개`}`];
  for (const [k, p] of Object.entries(a.files)) lines.push(`  ${p ? '있음' : (STUDIO_FILES[k].required ? '없음' : '없음(선택)')}  ${STUDIO_FILES[k].file}${p ? `  ← ${p}` : ''}`);
  if (a.missing.length) lines.push(`  찾은 폴더: ${a.dirs.join(' → ')}`);
  return lines.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = resolveStudioAssets();
  console.log(describeStudioAssets(a));
  process.exit(a.ok ? 0 : 2);
}
