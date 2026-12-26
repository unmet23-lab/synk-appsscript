// Looks from outside at whether last evening's copy reached the storage whole: a server that is down cannot say so itself (README 「구글 밖 사본」).
// Its key sees names only. This log is public, so it tells which half is late and nothing about the bucket.
import { pathToFileURL } from 'node:url';

const LIMIT = 26, PARTS = 3; // hours since, and how many each half sends. The copy leaves at 19:40 and this looks in the morning.

export async function audit({ id, key, bucket }, { ask = fetch, now = Date.now(), say = console.log } = {}) {
  const call = async (url, options) => { const answer = await ask(url, { ...options, signal: AbortSignal.timeout(60000) }); if (!answer.ok) throw Error(`B2_${answer.status}`); return answer.json(); };
  const { authorizationToken: Authorization, apiInfo } = await call('https://api.backblazeb2.com/b2api/v4/b2_authorize_account', { headers: { Authorization: `Basic ${Buffer.from(`${id}:${key}`).toString('base64')}` } });
  let late = 0;
  for (const name of ['server', 'supabase']) {
    let last = 0, fresh = 0, startFileName;
    do {
      const { files, nextFileName } = await call(`${apiInfo.storageApi.apiUrl}/b2api/v4/b2_list_file_names`, { method: 'POST', headers: { Authorization },
        body: JSON.stringify({ bucketId: bucket, prefix: `${name}/snapshots/`, maxFileCount: 1000, startFileName }) });
      for (const { uploadTimestamp: at } of files) { last = Math.max(last, at); if (now - at < LIMIT * 3600000) fresh++; }
      startFileName = nextFileName;
    } while (startFileName);
    say(`${name}: ${last ? `마지막 사본 ${Math.floor((now - last) / 3600000)}시간 전` : '사본 없음'}${fresh < PARTS ? ` (어젯밤 것이 ${PARTS}개 가운데 ${fresh}개뿐이다)` : ''}`);
    if (fresh < PARTS) late++;
  }
  return late;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = await audit(JSON.parse(process.env.OFFSITE_WATCHER)) ? 1 : 0; }
  catch (error) { console.error(/^B2_\d+$/.test(error.message) ? `저장소를 보지 못했다(${error.message})` : '저장소를 보지 못했다'); process.exitCode = 1; }
}
