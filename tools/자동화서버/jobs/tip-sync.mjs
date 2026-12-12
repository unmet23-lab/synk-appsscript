import { 분, 결과로, 노드, 무겁게, 시한, 팁환경 } from './shared.mjs';

async function tipSync(c) {
  const sync = c.sync();
  const env = 팁환경(c);
  return 무겁게(c, 6 * 분, async () => 결과로(await 노드(c, c.p.repo, 'tools/팁장부동기.js', ['--실행'], { env, timeoutMs: 시한(c, 15, 1) }), { repo: sync.head || null, syncWarning: sync.warning || null }));
}

export { tipSync };
