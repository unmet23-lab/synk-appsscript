// 11-03 유호님 「둘 다 전부 빼기」로 고객 앱의 견본 목소리 A·B·C(13명 × 3, M03은 유호님 인터뷰 원음)를 지우지 않고
// 공개 폴더 밖 archive/casting-voice-20261103/로 옮겼다.
// 12-09 유호님 「옛 스톡모델은 싹다 지워 기록에서도 지워. 나만 남겨줘」로 옛 스톡모델 열두 명의 샘플 36개는 보관함에서도 지웠다 — 남은 것은 M03 셋이다. 옮기기 전과 같은 바이트인지, 저장소 공개 폴더에는 남지 않았는지 본다.
// 회사 서버 판은 부모 원천의 파일을 지우지 못한다(tools/company-release/compose.cjs · 판 deployment/scope.cjs) — 운영 원천에는 옛 자리에 남고
// 공개 목록에서만 빠진다(10-22 「모델은 사진만」의 영상 · 기획 모음과 같은 길). 그래서 이 확인은 회사 판이 도는 회사 폴더 시험이 아니라 여기 둔다.
// 공개되지 않는지는 회사 시험(pulse-casting-server · pulse-photos-films-server)이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const app = new URL('../docs/마케팅/온라인마케팅지도/engagement/company/', import.meta.url);
const VOICE_ARCHIVE = new URL('archive/casting-voice-20261103/', app);
const ARCHIVED_VOICE_SHA256 = {
  "M03-1.mp3": "417c1e652e70478c373a2c357ce1a7db1539b56e004ea5f582ddd558f40e24c8",
  "M03-2.mp3": "44de06897bc9b3225c7c1907631f32c8f074b620934a4e040751fb82c4cdaaec",
  "M03-3.mp3": "e2f3af34009c810bfaf9022ae002d8db3ab5cfa1e7c38cf9c0de2b8b5a3c1e94",
};

test('옛 목소리 샘플 가운데 남은 M03 셋은 공개 폴더 밖 보관함에 같은 바이트로 있고, 공개 폴더에는 없다', async () => {
  assert.equal(Object.keys(ARCHIVED_VOICE_SHA256).length, 3);
  assert.deepEqual(Object.keys(ARCHIVED_VOICE_SHA256).sort(), ['M03-1.mp3', 'M03-2.mp3', 'M03-3.mp3']);
  assert.deepEqual((await readdir(VOICE_ARCHIVE)).sort(), [...Object.keys(ARCHIVED_VOICE_SHA256), 'README.md'].sort(), '보관함에 샘플 전부와 안내 글');
  for (const [name, expected] of Object.entries(ARCHIVED_VOICE_SHA256)) {
    const bytes = await readFile(new URL(name, VOICE_ARCHIVE));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, name);
    assert.equal(existsSync(new URL('public/pulse-app/assets/casting/voice/' + name, app)), false, name + '는 공개 폴더에 없다');
  }
  assert.equal(existsSync(new URL('public/pulse-app/assets/casting/voice/', app)), false, '공개 목소리 폴더 없음');
});
