// EXPERIENCE 현장 통합 런처 실행: node experiences/exp-launcher/cli.mjs
// 옵션: --host 0.0.0.0 --port 4170 --http-only --no-children --ips 192.168.0.10,10.0.0.5
//       --operator-token <16자 이상> --ports team:4173,orbit:4174,booking:4175,rest:4178
// 포트가 이미 쓰이고 있으면 한 줄 안내 뒤 종료 코드 2로 끝난다.

import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLauncherServer, parsePorts, DEFAULT_HOST, DEFAULT_PORT } from './server.mjs';
import { isIpv4 } from './src/lan-tls.mjs';

export function parseLauncherArgs(argv) {
  const out = { host: DEFAULT_HOST, port: DEFAULT_PORT, httpOnly: false, children: true, ips: undefined, operatorToken: undefined, ports: parsePorts('') };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const need = () => {
      const v = argv[i + 1];
      if (typeof v !== 'string' || !v.trim() || v.startsWith('--')) throw new Error(`${flag} 값이 비어 있습니다.`);
      i++;
      return v;
    };
    if (flag === '--host') out.host = need();
    else if (flag === '--port') {
      const raw = need();
      const port = Number(raw);
      if (!/^\d+$/.test(raw) || port > 65535) throw new Error(`잘못된 포트입니다: ${raw}`);
      out.port = port;
    } else if (flag === '--http-only') out.httpOnly = true;
    else if (flag === '--no-children') out.children = false;
    else if (flag === '--ips') {
      const list = need().split(',').map((s) => s.trim()).filter(Boolean);
      const bad = list.filter((ip) => !isIpv4(ip));
      if (bad.length) throw new Error(`IPv4 주소가 아닙니다: ${bad.join(', ')}`);
      out.ips = list;
    } else if (flag === '--operator-token') out.operatorToken = need();
    else if (flag === '--ports') out.ports = parsePorts(need());
    else throw new Error(`모르는 옵션입니다: ${flag}`);
  }
  return out;
}

export function listenErrorMessage(error) {
  const where = `${error?.appName || '런처'} 포트 ${error?.port ?? ''}`.trim();
  if (error?.code === 'EADDRINUSE') return `현장 런처를 열지 못했습니다: ${where}을(를) 이미 다른 프로그램이 쓰고 있습니다. 켜 둔 체험 서버를 끄거나 --port, --ports로 다른 포트를 지정해 주세요.`;
  if (error?.code === 'EADDRNOTAVAIL') return `현장 런처를 열지 못했습니다: --host 주소를 이 PC에서 쓸 수 없습니다.`;
  if (error?.code === 'EACCES') return `현장 런처를 열지 못했습니다: ${where}을(를) 열 권한이 없습니다.`;
  return `현장 런처를 열지 못했습니다: ${error?.message ?? error}`;
}

function isMain() {
  if (!process.argv[1]) return false;
  const norm = (p) => { try { return realpathSync(path.resolve(p)); } catch { return path.resolve(p); } };
  const a = norm(process.argv[1]), b = norm(fileURLToPath(import.meta.url));
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

if (isMain()) {
  let launcher;
  try {
    const args = parseLauncherArgs(process.argv.slice(2));
    launcher = createLauncherServer(args);
  } catch (error) {
    console.error(`현장 런처를 열지 못했습니다: ${error.message}`);
    process.exit(2);
  }
  let info;
  try {
    info = await launcher.listen();
  } catch (error) {
    console.error(listenErrorMessage(error));
    process.exit(2);
  }
  console.log('SYNK EXPERIENCE 현장 런처가 켜졌습니다 (인터넷 없이 동작).');
  console.log(`진행자 대시보드: ${info.launcher.lanUrl}   이 PC에서: ${info.launcher.loopbackUrl}`);
  for (const a of info.apps) console.log(`  ${a.name}: ${a.running ? a.lanUrl : '실행 안 함'}`);
  if (info.tls.enabled) {
    console.log(`인증서 지문(SHA-256): ${info.tls.certFingerprintSha256}`);
    console.log(`기기 신뢰 설치용 인증서: ${info.launcher.lanUrl.replace(/\/$/, '')}${info.tls.downloadPath}`);
  } else {
    console.log('HTTP로 실행 중입니다. 헤드셋 몰입과 휴대폰 카메라를 쓰려면 보안 접속(HTTPS)으로 다시 켜 주세요(--http-only를 빼고 실행). 다른 기기에서 방을 여는 운영자 키도 HTTPS에서만 받습니다.');
  }
  const lanCheck = info.readiness.checks.find((c) => c.id === 'lan_ip');
  if (lanCheck && !lanCheck.ok) console.log(`주의: ${lanCheck.label}`);
  if (info.tls.enabled && info.tls.saveError) console.error(`주의: ${info.tls.saveError}`);
  console.log(`운영자 키(다른 기기에서 방을 열 때 입력, 화면에는 보이지 않음): ${launcher.operatorToken}`);
  const stop = () => launcher.close().then(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
