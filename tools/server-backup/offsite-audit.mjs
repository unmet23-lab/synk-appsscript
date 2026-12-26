// Looks from outside at when the last evening copy reached the storage: a server that is down cannot say so itself (README 「구글 밖 사본」).
// Its key sees names only. This log is public, so it tells which half is late and nothing about the bucket.
import { pathToFileURL } from 'node:url';

const LIMIT = 26; // hours. The copy leaves at 19:40 and this looks in the morning.

export async function audit({ id, key, bucket }, { ask = fetch, now = Date.now(), say = console.log } = {}) {
  const call = async (url, options) => { const answer = await ask(url, { ...options, signal: AbortSignal.timeout(60000) }); if (!answer.ok) throw Error(`B2_${answer.status}`); return answer.json(); };
  const { authorizationToken: Authorization, apiInfo } = await call('https://api.backblazeb2.com/b2api/v4/b2_authorize_account', { headers: { Authorization: `Basic ${Buffer.from(`${id}:${key}`).toString('base64')}` } });
  let late = 0;
  for (const name of ['server', 'supabase']) {
    let last = 0, startFileName;
    do {
      const { files, nextFileName } = await call(`${apiInfo.storageApi.apiUrl}/b2api/v4/b2_list_file_names`, { method: 'POST', headers: { Authorization },
        body: JSON.stringify({ bucketId: bucket, prefix: `${name}/snapshots/`, maxFileCount: 1000, startFileName }) });
      last = Math.max(last, ...files.map(file => file.uploadTimestamp)); startFileName = nextFileName;
    } while (startFileName);
    const hours = Math.floor((now - last) / 3600000), good = hours < LIMIT;
    say(`${name}: ${last ? `마지막 사본 ${hours}시간 전` : '사본 없음'}${good ? '' : ' (어젯밤 것이 올라가지 않았다)'}`);
    if (!good) late++;
  }
  return late;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = await audit(JSON.parse(process.env.OFFSITE_WATCHER)) ? 1 : 0; }
  catch (error) { console.error(/^B2_\d+$/.test(error.message) ? `저장소를 보지 못했다(${error.message})` : '저장소를 보지 못했다'); process.exitCode = 1; }
}
