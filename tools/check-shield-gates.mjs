#!/usr/bin/env node
// SYNK Shield 4중 Zero-Cloud · 라이선스 · SBOM · 통합 자동 관문(설계 3.2절 · 6.1절).
// 사용: node tools/check-shield-gates.mjs [--skip-build] [--skip-tests]
//  0) 소스 지문(시험 시작 전) — 3단계 빌드 뒤 지문과 같아야 한다
//  1) cargo test --workspace(무시된 시험 0)
//  2) cargo clippy --workspace --all-targets -- -D warnings (clippy.toml std::net · process 금지 확인)
//  3) cargo build --release --workspace → 산출물을 실행마다 새 스테이징 폴더(target/gate-stage-*)에 복사 + 빌드 기록 작성
//     (--skip-build는 target/shield-build-record.json의 소스 · 산출물 해시가 지금과 같아야 한다)
//  4) Zero-Cloud 4중 증명(모두 스테이징 바이너리 대상): ① cargo metadata 금지 네트워크 크레이트 · Windows 네트워크 기능 0
//     ② PE Import Directory 직접 파싱(금지 DLL 0 · ws2_32는 비통신 허용 목록 밖 심볼 0) ③ clippy 통과 + 예외 · lints 완화 감사
//     ④ 전 기능을 실행한 CLI(종료 전)와 .node 전 기능을 실행 중인 프로세스를 OS로 관찰(네트워크 DLL 미적재 · TCP/UDP 끝점 0)
//  5) 라이선스 허용 목록(SPDX 식 구문 분석) + 출처 검사 + SBOM.json · THIRD_PARTY_NOTICES.txt 생성 · 누락 0 확인(cargo-deny가 있으면 cargo deny check)
//  6) node --test(TAP) tests/synk-shield-core.test.mjs tests/synk-shield-ui.test.mjs — SYNK_SHIELD_NATIVE_DIR=스테이징 폴더
//  7) 모든 필수 단계가 통과했을 때만 native/ 원자 교체(임시 파일 → rename, 바이너리 먼저 · .sha256 나중)
//     SBOM.json · THIRD_PARTY_NOTICES.txt도 스테이징에서 만들어 이때 바이너리와 함께 게시한다(실패 · 부분 실행이면 그대로 둔다)
// --skip-* 로 단계를 건너뛰면(--skip-build 포함) 결과는 부분 통과(ok: false, partial: true, 종료 코드 3)이며 native/를 바꾸지 않는다.
// 빌드 기록의 소스 지문: crates/**(target 제외 모든 파일) · rules/** · Cargo.toml · Cargo.lock · clippy.toml · deny.toml · .cargo/config(.toml)
//   + rustc --version + RUSTFLAGS 계열 환경 변수
// PowerShell 5.1 · cmd · Git Bash 어디서 불러도 같다(외부 의존 0, Node 내장 모듈만).
import { spawnSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WS = path.join(ROOT, 'experiences', 'synk-shield');
const NATIVE = path.join(WS, 'native');
const TARGET_DIR = path.join(WS, 'target');
const BUILD_RECORD = path.join(TARGET_DIR, 'shield-build-record.json');
const REPORT = path.join(TARGET_DIR, 'shield-gates-report.json');
const PREREQ_FAILED = '건너뜀: 선행 단계 실패';

export const ALLOWED_LICENSES = new Set(['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'CC0-1.0', 'Unicode-3.0']);
const FORBIDDEN_CRATES = new Set(['reqwest', 'hyper', 'hyper-util', 'hyper-rustls', 'ureq', 'curl', 'curl-sys', 'tokio-tungstenite', 'tungstenite', 'winhttp', 'socket2', 'mio', 'minreq', 'quinn', 'surf', 'isahc', 'attohttpc', 'tonic', 'h2', 'rustls', 'native-tls', 'openssl', 'openssl-sys', 'wasmtime']);
// windows · windows-sys 금지 기능: Win32 네트워크 · 원격 데스크톱 + WinRT 소켓 · HTTP · 웹 계열 전부
export const FORBIDDEN_FEATURE = /^(Networking($|_)|Web($|_)|Win32_Networking|Win32_NetworkManagement|Win32_Web|Win32_System_RemoteDesktop($|_))/;
export const FORBIDDEN_DLLS = ['winhttp.dll', 'wininet.dll', 'dnsapi.dll', 'urlmon.dll', 'mswsock.dll', 'webio.dll', 'iphlpapi.dll', 'wsock32.dll', 'httpapi.dll', 'websocket.dll', 'ws2help.dll'];
// ws2_32는 허용 목록 방식: 아래 비통신 심볼(초기화 · 오류 코드 · 바이트 순서 · 핸들 정리 · 옵션 조회/설정)만 허용한다.
// 연결 · 송수신 · 이름 해석 · 소켓 생성 · 수신 대기(socket · WSASocket* · connect · send* · recv* · bind · listen · accept ·
// getaddrinfo · GetAddrInfoW · GetAddrInfoEx* · gethostbyname …)와 WSAIoctl(ConnectEx 등 확장 함수 포인터를 얻을 수 있음)은 허용하지 않는다.
export const WS2_ALLOWED = new Set(['WSAStartup', 'WSACleanup', 'WSAGetLastError', 'WSASetLastError', 'closesocket', 'ioctlsocket', 'htons', 'ntohs', 'htonl', 'ntohl', 'setsockopt', 'getsockopt', 'freeaddrinfo', 'FreeAddrInfoW', 'FreeAddrInfoExW']);
// ws2_32 서수 → 이름(허용 목록 심볼의 표준 서수만 푼다. 그 밖의 서수는 실패)
const WS2_ORDINALS = { 3: 'closesocket', 7: 'getsockopt', 8: 'htonl', 9: 'htons', 10: 'ioctlsocket', 14: 'ntohl', 15: 'ntohs', 21: 'setsockopt', 111: 'WSAGetLastError', 112: 'WSASetLastError', 115: 'WSAStartup', 116: 'WSACleanup' };
const REQUIRED_CLIPPY_TYPES = ['std::net::TcpStream', 'std::net::TcpListener', 'std::net::UdpSocket', 'std::net::ToSocketAddrs', 'std::net::SocketAddr', 'std::net::SocketAddrV4', 'std::net::SocketAddrV6', 'std::net::IpAddr', 'std::net::Ipv4Addr', 'std::net::Ipv6Addr', 'std::process::Command'];
const REQUIRED_CLIPPY_METHODS = ['std::net::TcpStream::connect', 'std::net::TcpStream::connect_timeout', 'std::net::TcpListener::bind', 'std::net::UdpSocket::bind', 'std::net::UdpSocket::connect', 'std::net::UdpSocket::send_to', 'std::net::ToSocketAddrs::to_socket_addrs', 'std::process::Command::new'];
// 완화하면 disallowed_* 를 끌 수 있는 lint 이름(disallowed_types/methods는 style 그룹이므로 style도 막는다)
const GUARDED_LINTS = ['disallowed_types', 'disallowed_methods', 'all', 'suspicious', 'style'];
const CLIPPY_EXCEPTION_FILE = 'crates/shield-mcp/src/wrap.rs';
const CLIPPY_EXCEPTION_LINTS = new Set(['clippy::disallowed_types', 'clippy::disallowed_methods']);
// 크레이트 출처: 작업 공간(null) 또는 crates.io 색인만. git 출처는 아래 목록에 명시해야 한다(현재 0건).
const ALLOWED_SOURCES = [/^registry\+https:\/\/github\.com\/rust-lang\/crates\.io-index$/, /^sparse\+https:\/\/index\.crates\.io\/$/];
const ALLOWED_GIT_SOURCES = [];
// ui/assets/fonts의 모든 파일은 여기 등록돼 있어야 한다(미등록 파일 → 실패)
const FONT_LICENSE = {
  'SUIT-Variable.woff2': ['SUIT', 'OFL-1.1', 'https://github.com/sun-typeface/SUIT'],
  'InterTight-Regular.woff2': ['Inter Tight', 'OFL-1.1', 'https://github.com/rsms/inter'],
  'InterTight-SemiBold.woff2': ['Inter Tight', 'OFL-1.1', 'https://github.com/rsms/inter'],
  'SYNKLatin-Regular.woff2': ['SYNK Latin', 'LicenseRef-SYNK-Brand', 'SYNK 자체 브랜드 서체'],
  'SYNKLatin-SemiBold.woff2': ['SYNK Latin', 'LicenseRef-SYNK-Brand', 'SYNK 자체 브랜드 서체'],
  'SYNKLatin-Bold.woff2': ['SYNK Latin', 'LicenseRef-SYNK-Brand', 'SYNK 자체 브랜드 서체'],
};
const FONT_LICENSE_TEXT = { 'OFL-1.1': 'SIL Open Font License 1.1 — https://openfontlicense.org/open-font-license-official-text/', 'LicenseRef-SYNK-Brand': 'SYNK 자체 브랜드 서체(SYNK 소유, 이 소프트웨어와 함께만 배포)' };

// 원문 파일을 동봉하지 않은 크레이트용 표준 원문(저작권자 자리 표시자 그대로 — 다른 저작자의 저작권 문구를 옮겨 쓰지 않는다)
const CANONICAL_LICENSE_TEXT = {
  MIT: `MIT License

Copyright (c) <year> <copyright holders>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`,
  'BSD-2-Clause': `BSD 2-Clause License

Copyright (c) <year> <copyright holders>

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`,
  'BSD-3-Clause': `BSD 3-Clause License

Copyright (c) <year> <copyright holders>

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`,
  ISC: `ISC License

Copyright (c) <year> <copyright holders>

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`,
  'Apache-2.0': `Apache License, Version 2.0, January 2004 — 공식 원문: https://www.apache.org/licenses/LICENSE-2.0.txt
요지: 저작권 · 특허 사용을 허락하며, 재배포 시 이 라이선스 사본과 저작권 · 특허 · 상표 · 귀속 고지(NOTICE 파일이 있으면 그 내용)를
유지해야 하고, 수정한 파일에는 변경 사실을 표시해야 합니다. 보증 없이 "있는 그대로" 제공됩니다.`,
  'CC0-1.0': `Creative Commons Zero v1.0 Universal (CC0 1.0) — 공식 원문: https://creativecommons.org/publicdomain/zero/1.0/legalcode
요지: 저작자가 법이 허용하는 범위에서 저작권과 관련 권리를 모두 포기해 공중에 제공한 저작물입니다. 보증 없이 제공됩니다.`,
  'Unicode-3.0': `UNICODE LICENSE V3 — 공식 원문: https://www.unicode.org/license.txt`,
};

// ───────────── 단계 실행 · 기록 ─────────────
const results = [];
let failed = 0;
let skipped = 0;

function record(name, t0, ok, detail, error) {
  if (ok) {
    results.push({ name, ok: true, ms: Date.now() - t0, detail });
    process.stdout.write(`✔ ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)${detail ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}\n`);
  } else {
    failed++;
    results.push({ name, ok: false, ms: Date.now() - t0, error });
    process.stdout.write(`✖ ${name}: ${error}\n`);
  }
}
function step(name, fn) {
  const t0 = Date.now();
  process.stdout.write(`\n▶ ${name}\n`);
  try {
    const detail = fn();
    record(name, t0, true, detail);
    return detail ?? true;
  } catch (e) {
    record(name, t0, false, null, String(e.message || e));
    return null;
  }
}
async function stepAsync(name, fn) {
  const t0 = Date.now();
  process.stdout.write(`\n▶ ${name}\n`);
  try {
    const detail = await fn();
    record(name, t0, true, detail);
    return detail ?? true;
  } catch (e) {
    record(name, t0, false, null, String(e.message || e));
    return null;
  }
}
// 선행 단계 실패로 실행하지 않은 단계는 실패로 센다(바이너리를 실행하지 않는다)
function blocked(name, why) {
  process.stdout.write(`\n▶ ${name}\n`);
  record(name, Date.now(), false, null, `${PREREQ_FAILED}${why ? ` (${why})` : ''}`);
  return null;
}
// --skip-* 로 생략한 필수 단계: 실패는 아니지만 전부 통과로 보고하지 않는다
function skipStep(name, why) {
  skipped++;
  results.push({ name, ok: false, skipped: true, ms: 0, error: `생략: ${why}` });
  process.stdout.write(`\n⏭ ${name} — 생략(${why})\n`);
}

function sh(cmd, argv, { cwd = WS, capture = false, env } = {}) {
  const r = spawnSync(cmd, argv, { cwd, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit', maxBuffer: 256 * 1024 * 1024, env: env || process.env, windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(' ')} → 종료 코드 ${r.status}${capture ? `\n${(r.stderr || '').slice(-2000)}` : ''}`);
  return r.stdout;
}
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const fileSha = f => sha256(fs.readFileSync(f));
const posix = p => p.replace(/\\/g, '/');
const delay = ms => new Promise(r => setTimeout(r, ms));
function withTimeout(promise, ms, what) {
  let t;
  return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`${what} 시간 초과(${ms}ms)`)), ms); })]).finally(() => clearTimeout(t));
}

// ───────────── PE Import Directory 직접 파서 ─────────────
export function parsePeImports(buf) {
  if (buf.length < 0x40 || buf.readUInt16LE(0) !== 0x5a4d) throw new Error('MZ 머리 없음');
  const pe = buf.readUInt32LE(0x3c);
  if (pe + 24 > buf.length || buf.readUInt32LE(pe) !== 0x00004550) throw new Error('PE 서명 없음');
  const coff = pe + 4;
  const nsec = buf.readUInt16LE(coff + 2);
  const optSize = buf.readUInt16LE(coff + 16);
  const opt = coff + 20;
  // 선택 머리 크기 경계: 파일 안이어야 하고 magic(2바이트)은 담아야 한다
  if (optSize < 2 || opt + optSize > buf.length) throw new Error(`선택 머리 크기 ${optSize}가 파일 범위를 벗어남`);
  const magic = buf.readUInt16LE(opt);
  const pe64 = magic === 0x20b;
  if (!pe64 && magic !== 0x10b) throw new Error('알 수 없는 선택 머리');
  // NumberOfRvaAndSizes(PE32+ 108 · PE32 92) 뒤로 데이터 디렉터리가 이어진다. 둘 다 선택 머리 안에 있어야 한다
  const nrvaOff = pe64 ? 108 : 92;
  const ddirOff = pe64 ? 112 : 96;
  if (optSize < ddirOff) throw new Error(`선택 머리 크기 ${optSize}가 데이터 디렉터리 시작(${ddirOff})보다 작음`);
  const numRva = buf.readUInt32LE(opt + nrvaOff);
  if (numRva > 16) throw new Error(`NumberOfRvaAndSizes ${numRva}가 16을 넘음`);
  if (ddirOff + numRva * 8 > optSize) throw new Error(`데이터 디렉터리 ${numRva}개가 선택 머리(${optSize}바이트) 밖으로 넘침`);
  const ddir = opt + ddirOff;
  // 선언된 개수 밖 디렉터리는 없는 것(rva 0)으로 본다 — 구역 표를 디렉터리로 잘못 읽지 않는다
  const dir = i => (i < numRva ? { rva: buf.readUInt32LE(ddir + i * 8), size: buf.readUInt32LE(ddir + i * 8 + 4) } : { rva: 0, size: 0 });
  const secTable = opt + optSize;
  if (secTable + nsec * 40 > buf.length) throw new Error(`구역 표(${nsec}개)가 파일 범위를 벗어남`);
  const secs = [];
  for (let i = 0, s = secTable; i < nsec; i++, s += 40) secs.push({ va: buf.readUInt32LE(s + 12), vsize: buf.readUInt32LE(s + 8), raw: buf.readUInt32LE(s + 20), rsize: buf.readUInt32LE(s + 16) });
  // RVA → 파일 오프셋: 구역의 파일상 원시 데이터 범위 안이어야 한다
  const off = rva => {
    for (const s of secs) if (rva >= s.va && rva < s.va + s.rsize) {
      const o = rva - s.va + s.raw;
      if (o >= buf.length) throw new Error(`RVA ${rva.toString(16)} 파일 밖`);
      return o;
    }
    throw new Error(`RVA ${rva.toString(16)} 매핑 실패`);
  };
  // RVA 기준 [rva, rva+len) 구간이 한 구역의 파일상 원시 데이터 안에 통째로 있어야 한다 → 파일 오프셋
  const span = (rva, len, what) => {
    const s = secs.find(x => rva >= x.va && rva < x.va + x.rsize);
    if (!s) throw new Error(`${what}: RVA ${rva.toString(16)} 매핑 실패`);
    if (rva + len > s.va + s.rsize) throw new Error(`${what}: RVA ${rva.toString(16)}+${len}가 구역 경계를 넘음`);
    const o = rva - s.va + s.raw;
    if (o + len > buf.length) throw new Error(`${what}: RVA ${rva.toString(16)}+${len}가 파일 밖`);
    return o;
  };
  // C 문자열: 담고 있는 구역의 원시 파일 범위 안에서 NUL로 끝나야 한다
  const cstr = o => {
    const s = secs.find(x => o >= x.raw && o < x.raw + x.rsize);
    if (!s) throw new Error(`문자열 오프셋 ${o.toString(16)}이 어느 구역에도 없음`);
    const end = Math.min(s.raw + s.rsize, buf.length);
    let e = o;
    while (e < end && buf[e] !== 0) e++;
    if (e >= end) throw new Error(`문자열 오프셋 ${o.toString(16)}이 구역 안에서 NUL로 끝나지 않음`);
    return buf.toString('latin1', o, e);
  };
  // thunk 배열: RVA 0 · 빈 목록 · 구역 경계 넘침은 닫힌 실패(가져오기를 못 읽은 채 통과하지 않는다)
  const thunks = (rva, dll) => {
    const out = [];
    if (!rva) throw new Error(`${dll}: thunk RVA 0(가져오기 심볼을 읽을 수 없음)`);
    const step = pe64 ? 8 : 4;
    for (let i = 0; ; i++) {
      if (i > 65536) throw new Error(`${dll}: thunk 배열이 끝나지 않음`);
      const o = span(rva + i * step, step, `${dll} thunk`);
      const lo = buf.readUInt32LE(o), hi = pe64 ? buf.readUInt32LE(o + 4) : 0;
      if (!lo && !hi) break;
      const ordinalFlag = pe64 ? (hi & 0x80000000) !== 0 : (lo & 0x80000000) !== 0;
      if (!ordinalFlag && pe64 && hi) throw new Error(`${dll}: 이름 thunk의 상위 32비트가 0이 아님`);
      out.push(ordinalFlag ? { ordinal: lo & 0xffff } : { name: cstr(span(lo & 0x7fffffff, 3, `${dll} 이름`) + 2) });
    }
    if (!out.length) throw new Error(`${dll}: 가져오기 심볼 목록이 비어 있음`);
    return out;
  };
  // 데이터 디렉터리: 선언 크기 전체가 한 구역 안이어야 한다
  const dirSpan = (d, what) => {
    if (!d.rva) return null;
    if (d.size === 0) throw new Error(`${what} 디렉터리 크기 0`);
    span(d.rva, d.size, `${what} 디렉터리`);
    return d;
  };
  const dlls = [];
  const imp = dirSpan(dir(1), 'Import');
  if (imp) {
    for (let k = 0; ; k++) {
      const o = span(imp.rva + k * 20, 20, 'Import Descriptor');
      const oft = buf.readUInt32LE(o), nameRva = buf.readUInt32LE(o + 12), ft = buf.readUInt32LE(o + 16);
      if (!oft && !nameRva && !ft) break;
      if (!nameRva) throw new Error('Import Descriptor: DLL 이름 RVA 0');
      const dll = cstr(off(nameRva)).toLowerCase();
      dlls.push({ dll, delay: false, symbols: thunks(oft || ft, dll) });
    }
  }
  const delayDir = dirSpan(dir(13), 'Delay-Load');
  if (delayDir) {
    for (let k = 0; ; k++) {
      const o = span(delayDir.rva + k * 32, 32, 'Delay-Load Descriptor');
      let allZero = true;
      for (let j = 0; j < 32; j += 4) if (buf.readUInt32LE(o + j)) { allZero = false; break; }
      if (allZero) break;
      const nameRva = buf.readUInt32LE(o + 4), intRva = buf.readUInt32LE(o + 16);
      if (!nameRva) throw new Error('Delay-Load Descriptor: DLL 이름 RVA 0');
      const dll = cstr(off(nameRva)).toLowerCase();
      dlls.push({ dll, delay: true, symbols: thunks(intRva, dll) });
    }
  }
  return { pe64, machine: buf.readUInt16LE(coff), dlls };
}

// 가져오기 DLL 이름 정규화: 경로 · 끝 점 제거, 소문자, 확장자가 없으면 로더처럼 .dll을 붙인다(예: "WS2_32" → "ws2_32.dll")
export function normalizeDllName(name) {
  let n = String(name).split(/[\\/]/).pop().trim().toLowerCase().replace(/\.+$/, '');
  if (!/\.[a-z0-9_-]+$/.test(n)) n += '.dll';
  return n;
}

export function auditImports(file, label = path.basename(file)) {
  const parsed = parsePeImports(fs.readFileSync(file));
  const { machine } = parsed;
  const dlls = parsed.dlls.map(d => ({ ...d, dll: normalizeDllName(d.dll) }));
  if (machine !== 0x8664) throw new Error(`${label}: x64가 아님`);
  const bad = [];
  for (const d of dlls) {
    if (FORBIDDEN_DLLS.includes(d.dll)) bad.push(`금지 DLL ${d.dll}`);
    if (d.dll === 'ws2_32.dll') {
      for (const s of d.symbols) {
        const name = s.name ?? WS2_ORDINALS[s.ordinal];
        if (!name) bad.push(`ws2_32 허용 밖 서수 #${s.ordinal}`);
        else if (!WS2_ALLOWED.has(name)) bad.push(`ws2_32!${name}(허용 목록 밖)`);
      }
    }
    if (d.dll.startsWith('api-ms-win-core-winrt')) bad.push(`의심 DLL ${d.dll}`);
  }
  if (bad.length) throw new Error(`${label}: ${[...new Set(bad)].join(', ')}`);
  const ws2 = dlls.filter(d => d.dll === 'ws2_32.dll');
  return { file: label, bytes: fs.statSync(file).size, dlls: dlls.map(d => d.dll + (d.delay ? '(delay)' : '')), ws2_32: ws2.flatMap(d => d.symbols.map(s => s.name || `#${s.ordinal}`)) };
}

// ───────────── SPDX 식 구문 분석 · 평가 ─────────────
// 토큰: 식별자 · AND · OR · WITH · 괄호. '/'는 옛 cargo 표기라 OR로 본다. 잘못된 식은 예외.
// 반환 { allowed, chosen }: OR은 허용되는 첫 가지, AND는 모든 가지가 허용돼야 한다.
export function spdxEvaluate(expr, allowed = ALLOWED_LICENSES) {
  if (typeof expr !== 'string' || !expr.trim()) throw new Error('라이선스 식 없음');
  const toks = expr.replace(/\//g, ' OR ').replace(/\(/g, ' ( ').replace(/\)/g, ' ) ').trim().split(/\s+/).filter(Boolean)
    .map(t => (/^(and|or|with)$/.test(t) ? t.toUpperCase() : t));
  const ID = /^[A-Za-z0-9][A-Za-z0-9.+-]*$/;
  let i = 0;
  const atom = () => {
    const t = toks[i++];
    if (t === undefined) throw new Error(`식이 일찍 끝남: ${expr}`);
    if (t === '(') {
      const v = or();
      if (toks[i] !== ')') throw new Error(`닫는 괄호 없음: ${expr}`);
      i++;
      return v;
    }
    if (!ID.test(t) || t === 'AND' || t === 'OR' || t === 'WITH') throw new Error(`예상하지 못한 토큰 '${t}': ${expr}`);
    let id = t;
    if (toks[i] === 'WITH') {
      const ex = toks[i + 1];
      if (!ex || !ID.test(ex) || ['AND', 'OR', 'WITH'].includes(ex)) throw new Error(`WITH 뒤 예외 식별자 없음: ${expr}`);
      id = `${t} WITH ${ex}`;
      i += 2;
    }
    const ok = allowed.has(id);
    return { allowed: ok, chosen: ok ? [id] : [] };
  };
  const and = () => {
    const parts = [atom()];
    while (toks[i] === 'AND') { i++; parts.push(atom()); }
    if (parts.length === 1) return parts[0];
    const ok = parts.every(p => p.allowed);
    return { allowed: ok, chosen: ok ? [...new Set(parts.flatMap(p => p.chosen))] : [] };
  };
  const or = () => {
    const parts = [and()];
    while (toks[i] === 'OR') { i++; parts.push(and()); }
    const first = parts.find(p => p.allowed);
    return first ? { allowed: true, chosen: first.chosen } : { allowed: false, chosen: [] };
  };
  const r = or();
  if (i !== toks.length) throw new Error(`식 끝에 남은 토큰 '${toks.slice(i).join(' ')}': ${expr}`);
  return r;
}
function licenseVerdict(expr) {
  try { return spdxEvaluate(expr); } catch (e) { return { allowed: false, chosen: [], error: e.message }; }
}

// ───────────── cargo metadata ─────────────
function metadata() {
  return JSON.parse(sh('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', 'x86_64-pc-windows-msvc'], { capture: true }));
}

export function shippedPackages(meta) {
  // shield-napi · shield-cli에서 닿는 정상(빌드 · 일반) 의존만
  const nodes = new Map(meta.resolve.nodes.map(n => [n.id, n]));
  const pkgs = new Map(meta.packages.map(p => [p.id, p]));
  const roots = meta.packages.filter(p => p.name === 'shield-napi' || p.name === 'shield-cli').map(p => p.id);
  const seen = new Set();
  const stack = [...roots];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const d of nodes.get(id)?.deps || []) if (d.dep_kinds.some(k => k.kind === null || k.kind === 'build')) stack.push(d.pkg);
  }
  return [...seen].map(id => ({ pkg: pkgs.get(id), node: nodes.get(id) }));
}

function auditMetadata() {
  const meta = metadata();
  const shipped = shippedPackages(meta);
  const bad = [];
  for (const { pkg, node } of shipped) {
    if (FORBIDDEN_CRATES.has(pkg.name)) bad.push(`금지 크레이트 ${pkg.name}`);
    if (['windows', 'windows-sys'].includes(pkg.name)) for (const f of node.features || []) if (FORBIDDEN_FEATURE.test(f)) bad.push(`${pkg.name} 네트워크 기능 ${f}`);
  }
  // 전체 그래프(개발 의존 포함)에도 금지 크레이트 · windows 네트워크 기능이 없어야 한다
  for (const p of meta.packages) if (FORBIDDEN_CRATES.has(p.name)) bad.push(`그래프의 금지 크레이트 ${p.name}`);
  const pkgName = new Map(meta.packages.map(p => [p.id, p.name]));
  for (const n of meta.resolve.nodes) if (['windows', 'windows-sys'].includes(pkgName.get(n.id))) for (const f of n.features || []) if (FORBIDDEN_FEATURE.test(f)) bad.push(`그래프의 ${pkgName.get(n.id)} 네트워크 기능 ${f}`);
  for (const p of outsidePathPackages(meta)) bad.push(`작업 공간 밖 경로 의존 ${p.name} ${p.version} (${p.manifest_path})`);
  if (bad.length) throw new Error([...new Set(bad)].join(', '));
  return { meta, shipped };
}

// ───────────── clippy.toml · lint 완화 감사 ─────────────
// TOML 주석(문자열 밖 #) 제거
export function stripTomlComments(text) {
  let out = '';
  let q = null; // '"' | "'" | '"""' | "'''"
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (q === '"' && c === '\\') { out += c + (text[i + 1] ?? ''); i++; continue; }
      if (q.length === 3 && text.startsWith(q, i)) { out += q; i += 2; q = null; continue; }
      if (q.length === 1 && c === q) { q = null; out += c; continue; }
      if (q.length === 1 && c === '\n') q = null; // 닫히지 않은 한 줄 문자열
      out += c;
      continue;
    }
    if (c === '#') { while (i < text.length && text[i] !== '\n') i++; out += '\n'; continue; }
    if (text.startsWith('"""', i) || text.startsWith("'''", i)) { q = text.slice(i, i + 3); out += q; i += 2; continue; }
    if (c === '"' || c === "'") q = c;
    out += c;
  }
  return out;
}
// key = [ ... ] 배열에서 경로 추출: { path = "..." } 표 또는 맨 문자열
export function clippyListPaths(tomlText, key) {
  const t = stripTomlComments(tomlText);
  const m = new RegExp(`^\\s*["']?${key.replace(/[-]/g, '\\-')}["']?\\s*=\\s*\\[`, 'm').exec(t);
  if (!m) return null;
  let i = m.index + m[0].length, depth = 1, brace = 0;
  const paths = [];
  let table = '';
  while (i < t.length && depth > 0) {
    const c = t[i];
    if (c === '"' || c === "'") {
      let j = i + 1, s = '';
      while (j < t.length && t[j] !== c) { if (c === '"' && t[j] === '\\') { s += t[j + 1]; j += 2; continue; } s += t[j++]; }
      if (j >= t.length) throw new Error(`clippy.toml ${key}: 닫히지 않은 문자열`);
      if (brace === 0) paths.push(s);
      else table += `${c}${s}${c}`;
      i = j + 1;
      continue;
    }
    if (c === '{') { brace++; table = ''; }
    else if (c === '}') {
      brace--;
      if (brace === 0) { const pm = /(?:^|[\s,{])path\s*=\s*["']([^"']+)["']/.exec(table); if (pm) paths.push(pm[1]); }
    } else if (c === '[') depth++;
    else if (c === ']') depth--;
    if (brace > 0 && c !== '{') table += c;
    i++;
  }
  if (depth !== 0) throw new Error(`clippy.toml ${key}: 닫는 대괄호 없음`);
  return paths;
}

function walkFiles(dir, pred, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'target' && !e.name.startsWith('.')) walkFiles(p, pred, out); }
    else if (e.isFile() && pred(e.name)) out.push(p);
  }
  return out;
}
// (공백 무시) allow( · expect( 뒤 괄호 내용을 모두 꺼낸다 — cfg_attr(..., allow(...)) 안쪽도 잡힌다
// 경로 앞 `::`는 떼고 본다(::clippy::style). rustc `warnings` 그룹 완화(#[allow(warnings)])도 금지 대상이다.
export function lintRelaxations(src) {
  const s = src.replace(/\s+/g, '');
  const out = [];
  const re = /(?<![A-Za-z0-9_])(allow|expect)\(/g;
  let m;
  while ((m = re.exec(s))) {
    let i = m.index + m[0].length, depth = 1;
    const start = i;
    while (i < s.length && depth > 0) { if (s[i] === '(') depth++; else if (s[i] === ')') depth--; i++; }
    const lints = s.slice(start, i - 1).split(',').map(x => x.replace(/^(?:::)+/, '').replace(/-/g, '_'))
      .filter(x => x === 'warnings' || (/^clippy::/.test(x) && GUARDED_LINTS.includes(x.slice(8))));
    if (lints.length) out.push({ kind: m[1], lints });
  }
  return out;
}

// TOML 논리 줄: 괄호 · 중괄호(여러 줄 인라인 표 · 배열) 안 줄바꿈을 이어 붙인다(주석 제거 뒤 · 문자열 안 괄호는 무시)
export function tomlLogicalLines(text) {
  const t = stripTomlComments(text);
  const lines = [];
  let cur = '', depth = 0, q = null;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (q === '"' && c === '\\') { cur += c + (t[i + 1] ?? ''); i++; continue; }
      if (q.length === 3 && t.startsWith(q, i)) { cur += q; i += 2; q = null; continue; }
      if (q.length === 1 && c === q) { q = null; cur += c; continue; }
      if (q.length === 1 && c === '\n') q = null; // 닫히지 않은 한 줄 문자열은 줄 끝에서 끊는다(아래 일반 처리로)
      else { cur += c; continue; }
    }
    if (t.startsWith('"""', i) || t.startsWith("'''", i)) { q = t.slice(i, i + 3); cur += q; i += 2; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '[' || c === '{') depth++;
    else if ((c === ']' || c === '}') && depth > 0) depth--;
    if ((c === '\n' || c === '\r') && depth === 0) { if (cur.trim()) lines.push(cur); cur = ''; continue; }
    cur += c === '\n' || c === '\r' ? ' ' : c;
  }
  if (cur.trim()) lines.push(cur);
  return lines;
}

// Cargo.toml [lints] · [workspace.lints] 의 clippy 금지 lint · rust warnings 완화를 찾는다(하이픈 키는 밑줄로 정규화)
export function manifestLintRelaxations(text) {
  const out = [];
  const clippyRes = GUARDED_LINTS.map(l => [`clippy::${l}`, new RegExp(`(^|[.{,])["']?${l}["']?=(["'](allow|expect)["']|\\{[^}]*level=["'](allow|expect)["'])`)]);
  const warnRe = /(^|[.{,])["']?warnings["']?=(["'](allow|expect)["']|\{[^}]*level=["'](allow|expect)["'])/;
  let table = '';
  for (const raw of tomlLogicalLines(text)) {
    const line = raw.replace(/\s+/g, '').replace(/-/g, '_');
    if (!line) continue;
    const h = /^\[([^\]]+)\]$/.exec(line);
    if (h) { table = h[1].replace(/["']/g, ''); continue; }
    const flat = table ? `${table}.${line}` : line;
    if (!/^(workspace\.)?lints(\.|=)/.test(flat)) continue;
    // [lints.clippy] k = v · [lints] clippy = { k = v } · lints.clippy.k = v · [lints.clippy] k = { level = v }
    const inClippy = /^(workspace\.)?lints(\.["']?clippy["']?(\.|=)|=\{.*clippy)/.test(flat);
    const inRust = /^(workspace\.)?lints(\.["']?rust["']?(\.|=)|=\{.*rust)/.test(flat);
    if (inClippy) for (const [l, re] of clippyRes) if (re.test(flat)) out.push({ table: table || '(최상위)', lint: l });
    if ((inRust || inClippy) && warnRe.test(flat)) out.push({ table: table || '(최상위)', lint: 'warnings' });
  }
  return out;
}

// .cargo/config(.toml) rustflags · 빌드 설정에서 lint 완화(-A warnings · -A clippy::… · --cap-lints) 찾기
export function cargoConfigRelaxations(text) {
  const t = stripTomlComments(text);
  const bad = [];
  if (/--cap-lints/.test(t)) bad.push('--cap-lints');
  // "-A", "warnings" · "-Awarnings" · "--allow=warnings" · "-A ::clippy::style" 꼴(배열 원소 사이 따옴표 · 쉼표 포함)
  const re = /(?:^|[\s"',[=])(-A|--allow|--expect)(?:[\s"',=]*)(?:::)*([A-Za-z_][A-Za-z0-9_:-]*)/g;
  let m;
  while ((m = re.exec(t))) {
    const lint = m[2].replace(/^(?:::)+/, '').replace(/-/g, '_');
    if (lint === 'warnings' || lint.startsWith('clippy::')) bad.push(`${m[1]} ${lint}`);
  }
  return bad;
}

// shield-mcp 소스: std::net · core::net을 어떤 형태(전체 경로 · 중괄호 묶음 · 별칭 · 와일드카드)로도 쓰지 않는다
export function netUsage(src) {
  // 낱말 사이 공백은 하나로 두고 :: · 괄호 · 쉼표 · * 주변 공백만 없앤다(키워드와 경로가 붙지 않게: "use core::net")
  const norm = src.replace(/\s+/g, ' ').replace(/\s*(::|[{},*;])\s*/g, '$1');
  const hits = [];
  if (/(?<![A-Za-z0-9_])(?:std|core)::net(?![A-Za-z0-9_])/.test(norm)) hits.push('std/core::net 경로');
  if (/(?<![A-Za-z0-9_])(?:std|core)::\*/.test(norm)) hits.push('std/core::* 와일드카드');
  const re = /(?<![A-Za-z0-9_])(?:std|core)::\{/g;
  let m;
  while ((m = re.exec(norm))) {
    let i = m.index + m[0].length, depth = 1;
    const start = i;
    while (i < norm.length && depth > 0) { if (norm[i] === '{') depth++; else if (norm[i] === '}') depth--; i++; }
    const inner = norm.slice(start, i - 1);
    // 묶음의 맨 윗단 항목 중 net(별칭 · 하위 경로 포함) 또는 * 이 있으면 금지
    if (/(?:^|[,{])net(?:$|[,}:]| as )/.test(inner) || /(?:^|[,{])\*(?:$|[,}])/.test(inner)) hits.push('std/core::{…net…} 묶음');
  }
  if (/(?<![A-Za-z0-9_])net as [A-Za-z_]/.test(norm)) hits.push('net as … 별칭');
  if (/(?<![A-Za-z0-9_:])(?:std|core) as [A-Za-z_]/.test(norm)) hits.push('std/core 크레이트 별칭');
  return hits;
}

export function auditClippy(ws = WS) {
  const bad = [];
  const toml = fs.readFileSync(path.join(ws, 'clippy.toml'), 'utf8');
  const types = clippyListPaths(toml, 'disallowed-types');
  const methods = clippyListPaths(toml, 'disallowed-methods');
  if (!types) bad.push('clippy.toml disallowed-types 없음');
  if (!methods) bad.push('clippy.toml disallowed-methods 없음');
  const missT = REQUIRED_CLIPPY_TYPES.filter(p => !(types || []).includes(p));
  const missM = REQUIRED_CLIPPY_METHODS.filter(p => !(methods || []).includes(p));
  if (missT.length) bad.push(`disallowed-types 누락: ${missT.join(', ')}`);
  if (missM.length) bad.push(`disallowed-methods 누락: ${missM.join(', ')}`);

  // 모든 .rs(예제 · 시험 포함): disallowed_* · all · suspicious · style 완화 금지(예외: wrap.rs의 disallowed_types/methods)
  const crates = path.join(ws, 'crates');
  const exceptions = [];
  for (const f of walkFiles(crates, n => n.endsWith('.rs'))) {
    const rel = posix(path.relative(ws, f));
    const src = fs.readFileSync(f, 'utf8');
    for (const r of lintRelaxations(src)) {
      const okHere = rel === CLIPPY_EXCEPTION_FILE && r.kind === 'allow' && r.lints.every(l => CLIPPY_EXCEPTION_LINTS.has(l));
      if (okHere) exceptions.push({ file: rel, lints: r.lints });
      else bad.push(`${rel}: ${r.kind}(${r.lints.join(',')}) 금지`);
    }
    // shield-mcp 소스는 std::net · core::net을 어떤 형태로도 쓰지 않는다(별칭 · 묶음 · 와일드카드 포함)
    if (rel.startsWith('crates/shield-mcp/')) {
      for (const h of netUsage(src)) bad.push(`${rel}: ${h} 사용 금지`);
    }
  }

  // Cargo.toml [lints] · [workspace.lints] 에서 위 lint 완화 금지(하이픈 키 · 여러 줄 인라인 표 포함) + rust warnings 완화 금지
  const manifests = [path.join(ws, 'Cargo.toml'), ...walkFiles(crates, n => n === 'Cargo.toml')];
  const lintTables = [];
  for (const f of manifests) {
    const rel = posix(path.relative(ws, f));
    const text = fs.readFileSync(f, 'utf8');
    for (const raw of tomlLogicalLines(text)) {
      const h = /^\s*\[([^\]]+)\]\s*$/.exec(raw);
      if (h && /^(workspace\.)?lints(\.|$)/.test(h[1].replace(/\s+/g, ''))) lintTables.push(`${rel} [${h[1].trim()}]`);
    }
    for (const r of manifestLintRelaxations(text)) bad.push(`${rel}: [${r.table}] ${r.lint} 완화 금지`);
  }
  // .cargo/config.toml · .cargo/config rustflags로 clippy lint · warnings 그룹을 끄거나 상한을 낮추는 것도 금지
  for (const name of ['config.toml', 'config']) {
    const cfg = path.join(ws, '.cargo', name);
    if (!fs.existsSync(cfg)) continue;
    const found = cargoConfigRelaxations(fs.readFileSync(cfg, 'utf8'));
    if (found.length) bad.push(`.cargo/${name}: rustflags로 lint 완화 금지(${[...new Set(found)].join(', ')})`);
  }
  if (bad.length) throw new Error([...new Set(bad)].join('; '));
  return { disallowedTypes: types.length, disallowedMethods: methods.length, exceptions, exceptionCount: exceptions.length, lintTables };
}

// ───────────── 빌드 기록(--skip-build 근거) ─────────────
// target 폴더만 빼고 모든 파일(점 파일 · build.rs · include_bytes! 대상 · 시험 자료 포함)
function walkAllInputs(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'target') walkAllInputs(p, out); }
    else if (e.isFile()) out.push(p);
  }
  return out;
}
// 도구 · 환경 입력(파일이 아닌 빌드 입력): rustc 버전, RUSTFLAGS 계열 환경 변수
export function toolchainInputs(ws = WS, env = process.env) {
  const r = spawnSync('rustc', ['--version'], { cwd: ws, encoding: 'utf8', windowsHide: true });
  if (r.error || r.status !== 0) throw new Error(`rustc --version 실패: ${r.error?.message || (r.stderr || '').trim()}`);
  const out = [{ path: '<tool>/rustc --version', value: (r.stdout || '').trim() }];
  for (const k of ['RUSTFLAGS', 'CARGO_ENCODED_RUSTFLAGS', 'RUSTC_WRAPPER', 'CARGO_BUILD_RUSTFLAGS', 'CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUSTFLAGS']) {
    if (k === 'RUSTFLAGS' || env[k] !== undefined) out.push({ path: `<env>/${k}`, value: env[k] ?? '' });
  }
  return out;
}

export function sourceFingerprint(ws = WS, { tools = toolchainInputs(ws) } = {}) {
  const files = new Set();
  // crates/** 아래 target을 뺀 모든 입력 파일 + rules/**(include_bytes!로 바이너리에 들어가는 규칙 · 색인)
  for (const f of walkAllInputs(path.join(ws, 'crates'))) files.add(f);
  for (const f of walkAllInputs(path.join(ws, 'rules'))) files.add(f);
  for (const f of ['Cargo.toml', 'Cargo.lock', 'clippy.toml', 'deny.toml', path.join('.cargo', 'config.toml'), path.join('.cargo', 'config'), 'rust-toolchain', 'rust-toolchain.toml']) {
    const p = path.join(ws, f);
    if (fs.existsSync(p)) files.add(p);
    else if (['Cargo.toml', 'Cargo.lock', 'clippy.toml', 'deny.toml'].includes(f)) throw new Error(`필수 파일 없음: ${f}`);
  }
  const list = [
    ...[...files].map(f => ({ path: posix(path.relative(ws, f)), sha256: fileSha(f) })),
    ...tools.map(t => ({ path: t.path, sha256: sha256(t.value) })),
  ].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { hash: sha256(list.map(x => `${x.path}\0${x.sha256}\n`).join('')), files: list };
}

// cargo test 출력의 「test result: …」 줄 합계. 요약 줄이 없거나 실패 · 무시(#[ignore]) · 걸러진 시험이 하나라도 있으면 통과로 보지 않는다
export function cargoTestSummary(out) {
  const s = { suites: 0, passed: 0, failed: 0, ignored: 0, filtered: 0 };
  for (const m of out.matchAll(/^test result: \S+\. (\d+) passed; (\d+) failed; (\d+) ignored; \d+ measured; (\d+) filtered out/gm)) {
    s.suites++;
    s.passed += Number(m[1]); s.failed += Number(m[2]); s.ignored += Number(m[3]); s.filtered += Number(m[4]);
  }
  return s;
}
export function cargoTestProblems(s) {
  const p = [];
  if (!s.suites || !s.passed) p.push('cargo test 결과 요약이 없거나 통과 0건');
  if (s.failed) p.push(`실패 ${s.failed}건`);
  if (s.ignored) p.push(`무시된 시험 ${s.ignored}건(0이어야 함)`);
  if (s.filtered) p.push(`걸러진 시험 ${s.filtered}건(0이어야 함)`);
  return p;
}
function cargoTests() {
  // 시험 출력(표준 출력)은 읽어서 세고 그대로 보여 준다. 컴파일 경고 · 오류(표준 오류)는 바로 흘린다
  const r = spawnSync('cargo', ['test', '--workspace', '--quiet'], { cwd: WS, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  if (r.error) throw r.error;
  process.stdout.write(r.stdout || '');
  if (r.status !== 0) throw new Error(`cargo test → 종료 코드 ${r.status}`);
  const s = cargoTestSummary(r.stdout || '');
  const p = cargoTestProblems(s);
  if (p.length) throw new Error(`cargo test: ${p.join(', ')}`);
  return s;
}

// cargo build JSON 메시지에서 실제 산출물 경로를 얻는다
function cargoBuildArtifacts() {
  const r = spawnSync('cargo', ['build', '--release', '--workspace', '--message-format=json-render-diagnostics'], { cwd: WS, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`cargo build --release → 종료 코드 ${r.status}`);
  return artifactsFromMessages(r.stdout || '');
}
// 이번 빌드가 실제로 알린 두 산출물만 쓴다. 하나라도 없으면 target/release에 남은 옛 파일로 넘어가지 않고 실패한다
export function artifactsFromMessages(stdout) {
  let dll = null, cli = null;
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.startsWith('{')) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m.reason !== 'compiler-artifact' || !m.target) continue;
    if (m.target.name === 'shield_napi' && m.target.kind?.includes('cdylib')) dll = (m.filenames || []).find(f => /\.dll$/i.test(f)) || dll;
    if (m.target.name === 'synk-shield-cli' && m.target.kind?.includes('bin')) cli = m.executable || (m.filenames || []).find(f => /\.exe$/i.test(f)) || cli;
  }
  const missing = [!dll && 'shield_napi.dll(shield-win-x64.node)', !cli && 'synk-shield-cli.exe'].filter(Boolean);
  if (missing.length) throw new Error(`cargo 빌드 메시지에 이번 산출물이 없음: ${missing.join(', ')} — 이전 target/release 파일은 쓰지 않습니다`);
  return { dll, cli };
}

// 산출물을 스테이징 폴더로 복사하고 .sha256을 만든다(검증은 모두 이 복사본으로)
function stageArtifacts(stage, src) {
  for (const f of [src.dll, src.cli]) if (!fs.existsSync(f)) throw new Error(`산출물 없음: ${f}`);
  const node = path.join(stage, 'shield-win-x64.node');
  const cli = path.join(stage, 'synk-shield-cli.exe');
  fs.copyFileSync(src.dll, node);
  fs.copyFileSync(src.cli, cli);
  const nodeHash = fileSha(node), cliHash = fileSha(cli);
  if (nodeHash !== fileSha(src.dll) || cliHash !== fileSha(src.cli)) throw new Error('스테이징 복사본 해시 불일치');
  fs.writeFileSync(path.join(stage, 'shield-win-x64.sha256'), `${nodeHash}\n`);
  fs.writeFileSync(path.join(stage, 'synk-shield-cli.sha256'), `${cliHash}\n`);
  return { dir: stage, node, cli, files: { node: { bytes: fs.statSync(node).size, sha256: nodeHash }, cli: { bytes: fs.statSync(cli).size, sha256: cliHash } } };
}

// before: 1단계(cargo test)를 시작하기 전에 잰 소스 지문. 시험 · clippy를 통과한 소스와 배포할 바이너리의 소스가 같아야 한다
function buildAndStage(stage, before) {
  if (!before) throw new Error('시험 시작 전 소스 지문이 없음');
  const src = cargoBuildArtifacts();
  const after = sourceFingerprint();
  assertSameSource(before, after);
  const staged = stageArtifacts(stage, src);
  const rec = {
    version: 1, createdAt: new Date().toISOString(), sourceHash: after.hash, sources: after.files,
    artifacts: { node: { path: src.dll, sha256: staged.files.node.sha256 }, cli: { path: src.cli, sha256: staged.files.cli.sha256 } },
  };
  const tmp = `${BUILD_RECORD}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(rec, null, 2));
  fs.renameSync(tmp, BUILD_RECORD);
  return { staged, detail: { ...staged.files, artifactPathsFrom: 'cargo JSON 메시지', sourceHash: after.hash.slice(0, 16), sources: after.files.length } };
}

export function assertSameSource(before, after) {
  if (before.hash === after.hash) return;
  const old = new Map(before.files.map(x => [x.path, x.sha256])), cur = new Map(after.files.map(x => [x.path, x.sha256]));
  const diff = [...new Set([...old.keys(), ...cur.keys()])].filter(k => old.get(k) !== cur.get(k));
  throw new Error(`시험 시작 뒤 소스가 바뀜(${diff.slice(0, 8).join(', ')}) — 다시 실행하세요`);
}

function verifyRecordAndStage(stage) {
  if (!fs.existsSync(BUILD_RECORD)) throw new Error('빌드 기록 없음(target/shield-build-record.json) — --skip-build 없이 한 번 빌드하세요');
  const rec = JSON.parse(fs.readFileSync(BUILD_RECORD, 'utf8'));
  const now = sourceFingerprint();
  if (rec.sourceHash !== now.hash) {
    const old = new Map((rec.sources || []).map(x => [x.path, x.sha256]));
    const cur = new Map(now.files.map(x => [x.path, x.sha256]));
    const diff = [...new Set([...old.keys(), ...cur.keys()])].filter(k => old.get(k) !== cur.get(k));
    throw new Error(`소스가 빌드 기록과 다름(${diff.length}개: ${diff.slice(0, 8).join(', ')}${diff.length > 8 ? ' …' : ''})`);
  }
  const src = { dll: rec.artifacts?.node?.path, cli: rec.artifacts?.cli?.path };
  if (!src.dll || !src.cli) throw new Error('빌드 기록에 산출물 경로 없음');
  for (const [k, f] of Object.entries({ node: src.dll, cli: src.cli })) {
    if (!fs.existsSync(f)) throw new Error(`산출물 없음: ${f}`);
    if (fileSha(f) !== rec.artifacts[k].sha256) throw new Error(`산출물 해시가 빌드 기록과 다름: ${f}`);
  }
  const staged = stageArtifacts(stage, src);
  if (staged.files.node.sha256 !== rec.artifacts.node.sha256 || staged.files.cli.sha256 !== rec.artifacts.cli.sha256) throw new Error('스테이징 해시가 빌드 기록과 다름');
  return { staged, detail: { ...staged.files, buildRecord: rec.createdAt, sourceHash: now.hash.slice(0, 16) } };
}

// 여러 파일 원자 교체: plan = [[원본, 대상 폴더, 이름], …]
// ① 전부 임시 사본으로 복사 · 해시 대조(실패하면 아무것도 바꾸지 않음) ② 기존 파일을 백업 이름으로 옮겨 둠
// ③ 임시 사본을 제자리로 rename ④ 중간에 하나라도 실패하면 이미 바꾼 파일을 지우고 백업을 되돌려 바이너리 · 해시 핀을 원래 쌍으로 복구
// rename 함수는 시험에서 실패를 주입하려고 받는다
export function commitReplace(plan, { rename = fs.renameSync } = {}) {
  const tag = crypto.randomBytes(6).toString('hex');
  const tmps = [];
  const backups = [];   // [백업 경로, 원래 경로]
  const placed = [];    // 새로 놓은 대상 경로(백업 없는 새 파일 포함)
  try {
    for (const [src, dir, name] of plan) {
      const tmp = path.join(dir, `${name}.${tag}.tmp`);
      fs.copyFileSync(src, tmp);
      tmps.push([tmp, dir, name]);
      if (fileSha(tmp) !== fileSha(src)) throw new Error(`임시 사본 해시 불일치: ${name}`);
    }
    for (const [, dir, name] of tmps) {
      const dest = path.join(dir, name);
      if (!fs.existsSync(dest)) continue;
      const bak = path.join(dir, `${name}.${tag}.bak`);
      rename(dest, bak);
      backups.push([bak, dest]);
    }
    for (const [tmp, dir, name] of tmps) {
      const dest = path.join(dir, name);
      rename(tmp, dest);
      placed.push(dest);
    }
  } catch (e) {
    const rollbackErrors = [];
    for (const dest of placed) { try { fs.rmSync(dest, { force: true }); } catch (re) { rollbackErrors.push(`${dest}: ${re.message}`); } }
    for (const [bak, dest] of backups.reverse()) { try { fs.renameSync(bak, dest); } catch (re) { rollbackErrors.push(`${dest}: ${re.message}`); } }
    for (const [tmp] of tmps) fs.rmSync(tmp, { force: true });
    throw new Error(`native 교체 실패 → ${rollbackErrors.length ? `롤백 일부 실패(${rollbackErrors.join('; ')}, 백업 .${tag}.bak 확인)` : '원래 파일로 되돌림'}: ${e.message}`);
  }
  for (const [tmp] of tmps) fs.rmSync(tmp, { force: true });
  for (const [bak] of backups) fs.rmSync(bak, { force: true });
  return { replaced: plan.length };
}

// 모든 필수 단계 통과 시에만: 전부 임시 파일로 먼저 복사(하나라도 실패하면 아무것도 바꾸지 않음) → rename(실패하면 롤백)
// 순서: 바이너리 → .sha256 → SBOM.json · THIRD_PARTY_NOTICES.txt(같은 실행의 스테이징 산출물만 함께 게시)
function installNative(staged) {
  fs.mkdirSync(NATIVE, { recursive: true });
  if (!staged.docs || !fs.existsSync(staged.docs.sbom) || !fs.existsSync(staged.docs.notices)) throw new Error('스테이징에 SBOM.json · THIRD_PARTY_NOTICES.txt 없음 — 5단계가 이번 실행에서 통과하지 않았다');
  const plan = [
    ...['shield-win-x64.node', 'synk-shield-cli.exe', 'shield-win-x64.sha256', 'synk-shield-cli.sha256'].map(name => [path.join(staged.dir, name), NATIVE, name]),
    [staged.docs.sbom, WS, 'SBOM.json'],
    [staged.docs.notices, WS, 'THIRD_PARTY_NOTICES.txt'],
  ];
  const docHashes = { sbom: fileSha(staged.docs.sbom), notices: fileSha(staged.docs.notices) };
  commitReplace(plan);
  const nodeHash = fileSha(path.join(NATIVE, 'shield-win-x64.node')), cliHash = fileSha(path.join(NATIVE, 'synk-shield-cli.exe'));
  if (nodeHash !== staged.files.node.sha256 || cliHash !== staged.files.cli.sha256) throw new Error('교체 뒤 native 해시가 스테이징과 다름');
  if (fileSha(path.join(WS, 'SBOM.json')) !== docHashes.sbom || fileSha(path.join(WS, 'THIRD_PARTY_NOTICES.txt')) !== docHashes.notices) throw new Error('게시 뒤 SBOM · 고지 해시가 스테이징과 다름');
  return { native: posix(path.relative(ROOT, NATIVE)), node: nodeHash, cli: cliHash, sbom: docHashes.sbom.slice(0, 16), notices: docHashes.notices.slice(0, 16) };
}

// ───────────── 실행 중 프로세스 OS 관찰 ─────────────
export function observeProcess(pid) {
  const forbidden = FORBIDDEN_DLLS.map(d => `'${d}'`).join(',');
  const script = [
    "$ErrorActionPreference = 'Stop'",
    `$p = ${Number(pid)}`,
    `$forbidden = @(${forbidden})`,
    '$proc = Get-Process -Id $p',
    'function Count-Endpoints([string]$cmd) {',
    '  try { return @(& $cmd -OwningProcess $p).Count }',
    "  catch { if ($_.CategoryInfo.Category -eq 'ObjectNotFound' -and $_.FullyQualifiedErrorId -like 'CmdletizationQuery_NotFound*') { return 0 } else { throw } }",
    '}',
    "$t = Count-Endpoints 'Get-NetTCPConnection'",
    "$u = Count-Endpoints 'Get-NetUDPEndpoint'",
    '$mods = @($proc.Modules)',
    '$bad = @($mods | Where-Object { $forbidden -contains $_.ModuleName.ToLowerInvariant() } | ForEach-Object { $_.ModuleName.ToLowerInvariant() }) -join \',\'',
    '$null = Get-Process -Id $p',
    '"$t|$u|$($mods.Count)|$bad"',
  ].join('\n');
  // 따옴표 · 줄바꿈 이스케이프 문제를 피하려고 -EncodedCommand(UTF-16LE base64)로 넘긴다
  const ps = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true, timeout: 120000 });
  if (ps.error) throw ps.error;
  if (ps.status !== 0) throw new Error(`PowerShell 관찰 실패(종료 코드 ${ps.status}): ${(ps.stderr || ps.stdout || '').trim().slice(-800)}`);
  return parseObservation(ps.stdout);
}
// 관찰 출력 「tcp|udp|모듈 수|금지 DLL 목록」. 넷째 칸(빈 목록이어도 구분자는 있다)이 없으면 금지 DLL 0으로 읽지 않고 실패한다
export function parseObservation(stdout) {
  const text = String(stdout || '').trim();
  const f = text.split(/\r?\n/).pop().trim().split('|');
  if (f.length !== 4 || !f.slice(0, 3).every(x => /^\d+$/.test(x)) || !/^(?:[a-z0-9_.-]+(?:,[a-z0-9_.-]+)*)?$/.test(f[3])) throw new Error(`PowerShell 관찰 출력 형식 오류: ${text.slice(-300)}`);
  if (Number(f[2]) === 0) throw new Error('모듈 목록을 읽지 못함');
  return { tcp: Number(f[0]), udp: Number(f[1]), modules: Number(f[2]), forbiddenModules: f[3] ? f[3].split(',') : [] };
}
function assertClean(obs, who) {
  if (obs.tcp !== 0 || obs.udp !== 0) throw new Error(`${who} 소켓 끝점 tcp=${obs.tcp} udp=${obs.udp}`);
  if (obs.forbiddenModules.length) throw new Error(`${who} 네트워크 DLL 적재: ${obs.forbiddenModules.join(', ')}`);
}

// self-test 응답의 문제 목록: 전체 ok만 믿지 않고 개별 검사가 모두 ok === true인지 본다
export function selfTestProblems(r) {
  const p = [];
  if (r?.ok !== true) p.push('ok가 true가 아님');
  if (!Array.isArray(r?.checks) || !r.checks.length) p.push('개별 검사 목록 없음');
  else for (const c of r.checks) if (c?.ok !== true) p.push(`검사 실패: ${c?.name ?? JSON.stringify(c)}`);
  if (r?.partial || r?.skipped?.length) p.push(`건너뛴 검사: ${(r.skipped || []).join(', ') || '있음'}`);
  return p;
}
function cliSelfTest(cli) {
  const out = sh(cli, ['self-test'], { capture: true });
  const r = JSON.parse(out);
  const p = selfTestProblems(r);
  if (p.length) throw new Error(`self-test 실패: ${p.join('; ')}`);
  if (!Array.isArray(r.networkModulesAfter) || r.networkModulesAfter.length) throw new Error(`네트워크 DLL 적재: ${JSON.stringify(r.networkModulesAfter)}`);
  return { checks: r.checks.length, networkModules: r.networkModulesAfter, ms: r.elapsedMs };
}

/* CLI를 `run --stdin --hold`로 띄워 self-test 전 기능을 실행시키고, 결과를 낸 뒤 끝나기 전 대기 상태에서 OS로 관찰한다
   (기능을 부르기 전에 보면 실행 중에 올라온 네트워크 DLL · 열린 소켓을 놓친다). 관찰이 끝나면 표준 입력을 닫아 끝낸다 */
export async function cliRunningProbe(cli) {
  const child = spawn(cli, ['run', '--stdin', '--hold'], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  let out = '';
  let onLine = null;
  child.stdout.on('data', d => { out += d; if (out.includes('\n')) onLine?.(); });
  const exited = new Promise((res, rej) => { child.on('close', (code, sig) => { res({ code, sig }); onLine?.(); }); child.on('error', rej); });
  exited.catch(() => {});
  try {
    const answered = new Promise(res => { onLine = res; });
    child.stdin.on('error', () => {});
    child.stdin.write(`${JSON.stringify({ op: 'self-test' })}\n`);
    await withTimeout(Promise.race([answered, exited]), 120000, 'CLI self-test');
    if (!out.includes('\n')) throw new Error(`CLI가 결과 없이 끝남(종료 코드 ${child.exitCode})`);
    const r = JSON.parse(out.slice(0, out.indexOf('\n')));
    const p = selfTestProblems(r);
    if (p.length) throw new Error(`run --stdin self-test 실패: ${p.join('; ')}`);
    if (!Array.isArray(r.networkModulesAfter) || r.networkModulesAfter.length) throw new Error(`네트워크 DLL 적재: ${JSON.stringify(r.networkModulesAfter)}`);
    if (child.exitCode !== null) throw new Error('결과를 낸 CLI가 관찰 전에 끝남(--hold 대기 안 됨)');
    const obs = observeProcess(child.pid);
    if (child.exitCode !== null) throw new Error('관찰 중 CLI가 끝남');
    assertClean(obs, 'CLI(self-test 실행 뒤 종료 전)');
    child.stdin.end();
    const { code } = await withTimeout(exited, 30000, 'CLI 종료');
    if (code !== 0) throw new Error(`CLI 종료 코드 ${code}`);
    return { tcpEndpoints: obs.tcp, udpEndpoints: obs.udp, modules: obs.modules, checks: r.checks.length };
  } finally {
    if (!child.stdin.destroyed) child.stdin.destroy();
    if (child.exitCode === null) { child.kill(); await withTimeout(exited, 10000, 'CLI 종료').catch(() => {}); }
  }
}

/* node.exe 자체(libuv)가 iphlpapi · mswsock 등을 적재하므로, .node를 불러오지 않은 같은 node.exe 대조 프로세스의 금지 DLL을 기준선으로 잰다.
   .node 실행 프로세스에서 기준선에 없는 금지 DLL이 하나라도 보이면 실패. 소켓 끝점은 기준선과 무관하게 0이어야 한다. */
async function nodeBaseline() {
  const child = spawn(process.execPath, ['-e', "process.stdin.on('end', () => process.exit(0)); process.stdin.resume(); process.stdout.write('ready\\n');"], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const closed = new Promise((res, rej) => { child.on('close', res); child.on('error', rej); });
  closed.catch(() => {});
  try {
    await withTimeout(new Promise((res, rej) => { child.stdout.once('data', res); child.once('close', () => rej(new Error('대조 node가 일찍 끝남'))); }), 30000, '대조 node');
    const obs = observeProcess(child.pid);
    if (obs.tcp !== 0 || obs.udp !== 0) throw new Error(`대조 node에 소켓 끝점 tcp=${obs.tcp} udp=${obs.udp}`);
    return obs.forbiddenModules;
  } finally {
    if (!child.stdin.destroyed) child.stdin.end();
    await withTimeout(closed, 10000, '대조 node 종료').catch(() => child.kill());
  }
}

/* .node를 불러 YARA · 비밀키 · CVE · PII · URL · MCP · 금고 전 기능을 계속 부르는 자식 Node를, 그 호출이 이어지는 동안 OS로 관찰한다 */
export async function napiSocketProbe(stage) {
  const baseline = await nodeBaseline();
  const probe = path.join(stage.dir, 'synk-shield-probe.cjs');
  fs.writeFileSync(probe, `
const a = require(${JSON.stringify(stage.node)});
const run = q => JSON.parse(a.run(JSON.stringify(q)));
const say = (o, cb) => process.stdout.write(JSON.stringify(o) + '\\n', cb);
let iterations = 0, errors = 0, lastError = null;
process.stdin.on('end', () => say({ phase: 'done', iterations, errors, lastError }, () => process.exit(0)));
process.stdin.resume();
async function once() {
  const st = run({ op: 'self-test' });
  const pii = JSON.parse(await a.runPiiAsync(JSON.stringify({ op: 'pii-mask', text: '대표자: 홍길동 010-1234-5678', mode: 'gateway' })));
  const scan = JSON.parse(await a.runScanAsync(JSON.stringify({ op: 'scan-path', path: ${JSON.stringify(path.join(WS, 'rules'))}, allFiles: true })));
  const urls = run({ op: 'check-urls', urls: ['https://www.naver.com', 'http://10.0.0.1'] });
  const bad = (st.checks || []).filter(c => c.ok !== true).map(c => c.name);
  return { selfTest: st.ok === true && Array.isArray(st.checks) && st.checks.length > 0 && bad.length === 0, bad, checks: (st.checks || []).length, pii: pii.ok === true, scan: scan.ok === true, urls: urls.ok === true };
}
(async () => {
  try {
    const first = await once();
    say({ ready: true, ...first });
  } catch (e) { say({ ready: false, error: String(e && e.message || e) }, () => process.exit(3)); return; }
  say({ phase: 'observing' });
  for (;;) {
    try {
      const r = await once();
      iterations++;
      if (!r.selfTest || !r.pii || !r.scan || !r.urls) { errors++; lastError = r; }
    } catch (e) { errors++; lastError = String(e && e.message || e); }
    await new Promise(r => setTimeout(r, 5));
  }
})();
`);
  const child = spawn(process.execPath, [probe], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const lines = [];
  const waiters = [];
  let buf = '';
  child.stdout.on('data', d => {
    buf += d;
    let k;
    while ((k = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, k).trim();
      buf = buf.slice(k + 1);
      if (!line) continue;
      try { lines.push(JSON.parse(line)); } catch { lines.push({ raw: line }); }
      for (const w of waiters.splice(0)) w();
    }
  });
  // 'close'는 표준 출력까지 다 읽힌 뒤에 온다(마지막 줄 유실 방지)
  let closed = false;
  const exited = new Promise((res, rej) => { child.on('close', code => { closed = true; res(code); for (const w of waiters.splice(0)) w(); }); child.on('error', e => { closed = true; rej(e); for (const w of waiters.splice(0)) w(); }); });
  exited.catch(() => {});
  const nextLine = async (pred, what) => {
    for (;;) {
      const hit = lines.find(pred);
      if (hit) return hit;
      if (closed) throw new Error(`probe가 ${what} 전에 끝남(종료 코드 ${child.exitCode})`);
      await withTimeout(new Promise(r => waiters.push(r)), 120000, `probe ${what}`);
    }
  };
  try {
    const first = await nextLine(l => 'ready' in l, 'ready');
    if (!first.ready || !first.selfTest || !first.pii || !first.scan || !first.urls) throw new Error(`전 기능 실행 실패 ${JSON.stringify(first)}`);
    await nextLine(l => l.phase === 'observing', 'observing');
    await delay(200);
    const obs = observeProcess(child.pid);
    if (closed || child.exitCode !== null) throw new Error('관찰 중 probe가 끝남');
    const added = obs.forbiddenModules.filter(m => !baseline.includes(m));
    assertClean({ ...obs, forbiddenModules: added }, '.node 실행 프로세스(node.exe 기준선 제외)');
    child.stdin.end();
    const done = await nextLine(l => l.phase === 'done', 'done');
    const code = await withTimeout(exited, 30000, 'probe 종료');
    if (code !== 0) throw new Error(`probe 종료 코드 ${code}(0이어야 함 — 종료 중 애드온이 죽었을 수 있음)`);
    if (done.errors) throw new Error(`관찰 중 기능 호출 오류 ${done.errors}건: ${JSON.stringify(done.lastError)}`);
    if (!done.iterations) throw new Error('관찰 동안 기능 호출 반복 0회');
    return { functions: first.checks, iterationsWhileObserved: done.iterations, tcpEndpoints: obs.tcp, udpEndpoints: obs.udp, modules: obs.modules, networkModulesAddedByNode: added, nodeExeBaseline: baseline };
  } finally {
    if (!child.stdin.destroyed) child.stdin.end();
    if (child.exitCode === null) { child.kill(); await withTimeout(exited, 10000, 'probe 종료').catch(() => {}); }
    fs.rmSync(probe, { force: true });
  }
}

// ───────────── 라이선스 · SBOM · 고지 ─────────────
// 크레이트 루트의 라이선스 파일 + LICENSES/license 폴더 안 파일(파일만, 링크 · 하위 폴더 제외)
function licenseTexts(pkg) {
  const dir = path.dirname(pkg.manifest_path);
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const NAME = /^(LICEN[CS]E|COPYING|NOTICE|UNICODE)/i;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isFile() && NAME.test(e.name)) out.push({ file: e.name, text: fs.readFileSync(path.join(dir, e.name), 'utf8') });
    else if (e.isDirectory() && /^licen[cs]es?$/i.test(e.name)) {
      for (const s of fs.readdirSync(path.join(dir, e.name), { withFileTypes: true })) if (s.isFile()) out.push({ file: `${e.name}/${s.name}`, text: fs.readFileSync(path.join(dir, e.name, s.name), 'utf8') });
    }
  }
  return out;
}

function lockChecksums() {
  const lock = fs.readFileSync(path.join(WS, 'Cargo.lock'), 'utf8');
  const map = new Map();
  for (const block of lock.split('[[package]]')) {
    const name = /name = "([^"]+)"/.exec(block)?.[1], version = /version = "([^"]+)"/.exec(block)?.[1], sum = /checksum = "([^"]+)"/.exec(block)?.[1];
    if (name && version) map.set(`${name}@${version}`, sum || null);
  }
  return map;
}

// 작업 공간 밖 로컬 경로 의존성: cargo metadata에서 source가 null인 것은 작업 공간 구성원과 path 의존성뿐이다.
// 구성원이 아니면 검토 · 라이선스 · SBOM 어디에도 잡히지 않는 코드가 배포물에 들어간다
export function outsidePathPackages(meta) {
  const members = new Set(meta.workspace_members || []);
  return meta.packages.filter(p => (p.source === null || p.source === undefined) && !members.has(p.id));
}

export function sourceAllowed(source) {
  if (source === null || source === undefined) return true;
  if (ALLOWED_SOURCES.some(re => re.test(source))) return true;
  return ALLOWED_GIT_SOURCES.includes(source);
}

// ───────────── deny.toml 내장 대체 검사(cargo-deny 미설치 기기) ─────────────
// 작은 TOML 값 구문 분석기: 문자열 · 참/거짓 · 수 · 배열 · 인라인 표(deny.toml에 쓰는 꼴만)
function parseTomlValue(src) {
  let i = 0;
  const skip = () => { while (i < src.length && /\s/.test(src[i])) i++; };
  const value = () => {
    skip();
    const c = src[i];
    if (c === '"' || c === "'") {
      const triple = src.startsWith(c.repeat(3), i);
      const q = triple ? c.repeat(3) : c;
      i += q.length;
      let s = '';
      while (i < src.length && !src.startsWith(q, i)) {
        if (c === '"' && src[i] === '\\') { const n = src[i + 1]; s += n === 'n' ? '\n' : n === 't' ? '\t' : n; i += 2; continue; }
        s += src[i++];
      }
      if (i >= src.length) throw new Error('닫히지 않은 문자열');
      i += q.length;
      return s;
    }
    if (c === '[') {
      i++;
      const arr = [];
      for (;;) {
        skip();
        if (src[i] === ']') { i++; return arr; }
        if (i >= src.length) throw new Error('닫히지 않은 배열');
        arr.push(value());
        // 원소 사이 쉼표는 필수(마지막 뒤 쉼표는 허용). ["a" "b"] · [, "a"] · ["a",, "b"]는 구문 오류다
        skip();
        if (src[i] === ',') i++;
        else if (src[i] !== ']') throw new Error(i >= src.length ? '닫히지 않은 배열' : `배열 원소 사이 쉼표 없음: ${src.slice(i, i + 30)}`);
      }
    }
    if (c === '{') {
      i++;
      const obj = {};
      for (;;) {
        skip();
        if (src[i] === '}') { i++; return obj; }
        if (i >= src.length) throw new Error('닫히지 않은 인라인 표');
        const km = /^(?:"([^"]*)"|'([^']*)'|([A-Za-z0-9_.-]+))\s*=/.exec(src.slice(i));
        if (!km) throw new Error(`인라인 표 키 구문 오류: ${src.slice(i, i + 30)}`);
        i += km[0].length;
        obj[km[1] ?? km[2] ?? km[3]] = value();
        skip();
        if (src[i] === ',') i++;
        else if (src[i] !== '}') throw new Error(i >= src.length ? '닫히지 않은 인라인 표' : `인라인 표 항목 사이 쉼표 없음: ${src.slice(i, i + 30)}`);
      }
    }
    const m = /^(true|false|[+-]?[0-9][0-9_.eE+-]*)/.exec(src.slice(i));
    if (!m) throw new Error(`알 수 없는 값: ${src.slice(i, i + 30)}`);
    i += m[0].length;
    return m[1] === 'true' ? true : m[1] === 'false' ? false : Number(m[1].replace(/_/g, ''));
  };
  const v = value();
  skip();
  if (i !== src.length) throw new Error(`값 뒤에 남은 글자: ${src.slice(i, i + 30)}`);
  return v;
}

// deny.toml → { '표.키': 값 } 평면 사전(하이픈 키 그대로)
export function parseDenyToml(text) {
  const out = {};
  let table = '';
  for (const raw of tomlLogicalLines(text)) {
    const line = raw.trim();
    const h = /^\[\s*([^\]]+?)\s*\]$/.exec(line);
    if (h && !line.startsWith('[[')) { table = h[1].replace(/["'\s]/g, ''); continue; }
    if (line.startsWith('[[')) throw new Error(`deny.toml: 표 배열은 지원하지 않음(${line})`);
    const km = /^(?:"([^"]*)"|'([^']*)'|([A-Za-z0-9_.-]+))\s*=\s*([\s\S]*)$/.exec(line);
    if (!km) throw new Error(`deny.toml 구문 오류: ${line.slice(0, 60)}`);
    const key = km[1] ?? km[2] ?? km[3];
    out[table ? `${table}.${key}` : key] = parseTomlValue(km[4].trim());
  }
  return out;
}

const isPrivatePkg = p => p.source === null && Array.isArray(p.publish) && p.publish.length === 0;

/* cargo-deny의 licenses · bans · sources 규칙을 cargo metadata 전체 그래프(개발 · 빌드 의존 포함, meta.packages 전부)로 검사한다 */
export function denyFallbackCheck(meta, denyText) {
  const d = parseDenyToml(denyText);
  const bad = [];
  // licenses: deny.toml 허용 목록은 이 관문의 정책과 같아야 한다(어느 한쪽만 넓어지지 않게)
  const allow = d['licenses.allow'];
  if (!Array.isArray(allow) || !allow.length) bad.push('deny.toml [licenses] allow 없음');
  const allowSet = new Set(Array.isArray(allow) ? allow : []);
  const extra = [...allowSet].filter(x => !ALLOWED_LICENSES.has(x)), missing = [...ALLOWED_LICENSES].filter(x => !allowSet.has(x));
  if (extra.length || missing.length) bad.push(`deny.toml licenses.allow ≠ 관문 정책(더함: ${extra.join(',') || '없음'} · 빠짐: ${missing.join(',') || '없음'})`);
  const exceptions = new Map();
  for (const e of d['licenses.exceptions'] || []) {
    const name = String(e.crate ?? e.name ?? '').split('@')[0];
    // 예외도 관문 정책 안의 라이선스만 허용한다(예외로 정책 밖 라이선스를 들여오지 않게)
    const exAllow = Array.isArray(e.allow) ? e.allow.map(String) : [];
    const outside = exAllow.filter(x => !ALLOWED_LICENSES.has(x));
    if (outside.length) bad.push(`deny.toml licenses.exceptions(${name || '?'}) 허용 밖 라이선스: ${outside.join(',')}`);
    if (name) exceptions.set(name, new Set([...(exceptions.get(name) || []), ...exAllow.filter(x => ALLOWED_LICENSES.has(x))]));
  }
  const ignorePrivate = d['licenses.private.ignore'] === true;
  let licChecked = 0, privateIgnored = 0;
  for (const p of meta.packages) {
    if (ignorePrivate && isPrivatePkg(p)) { privateIgnored++; continue; }
    licChecked++;
    if (!p.license) { bad.push(`라이선스 식 없음: ${p.name} ${p.version}${p.license_file ? ` (license_file=${p.license_file})` : ''}`); continue; }
    const set = new Set([...allowSet, ...(exceptions.get(p.name) || [])]);
    let v;
    try { v = spdxEvaluate(p.license, set); } catch (e) { bad.push(`라이선스 식 오류: ${p.name} ${p.version} (${e.message})`); continue; }
    if (!v.allowed) bad.push(`허용 밖 라이선스: ${p.name} ${p.version} (${p.license})`);
  }
  // bans: deny 목록 크레이트가 그래프 어디에도 없어야 한다 + 와일드카드 버전 요구 금지
  const denyNames = [];
  for (const e of d['bans.deny'] || []) {
    const spec = String(typeof e === 'string' ? e : (e?.crate ?? e?.name ?? ''));
    const name = spec.split('@')[0];
    if (!name) { bad.push('deny.toml bans.deny 항목에 크레이트 이름 없음'); continue; }
    denyNames.push(name);
    // 관문 금지 크레이트는 모든 버전 · 모든 경로에서 막는다: @버전 축소 · version 범위 · wrappers 예외 금지
    if (!FORBIDDEN_CRATES.has(name)) continue;
    if (spec.includes('@')) bad.push(`deny.toml bans.deny ${spec}: 금지 크레이트의 @버전 축소 금지`);
    if (e && typeof e === 'object') {
      if (e.wrappers !== undefined && (!Array.isArray(e.wrappers) || e.wrappers.length)) bad.push(`deny.toml bans.deny ${name}: 금지 크레이트의 wrappers 예외 금지`);
      if (e.version !== undefined && e.version !== '*') bad.push(`deny.toml bans.deny ${name}: 금지 크레이트의 version 범위 축소 금지(${e.version})`);
    }
  }
  if (!denyNames.length) bad.push('deny.toml [bans] deny 목록 없음');
  const missingBans = [...FORBIDDEN_CRATES].filter(n => !denyNames.includes(n));
  if (missingBans.length) bad.push(`deny.toml bans.deny에 관문 금지 크레이트 빠짐: ${missingBans.join(',')}`);
  for (const p of meta.packages) if (denyNames.includes(p.name)) bad.push(`금지(bans.deny) 크레이트: ${p.name} ${p.version}`);
  let wildcardPathDeps = 0;
  if (d['bans.wildcards'] === 'deny') {
    const allowPaths = d['bans.allow-wildcard-paths'] === true;
    for (const p of meta.packages) {
      for (const dep of p.dependencies || []) {
        if (dep.req !== '*') continue;
        // 작업 공간(비공개) 크레이트끼리의 path 의존은 버전 없이 쓴다 — cargo-deny의 allow-wildcard-paths와 같은 취급
        if (dep.path && isPrivatePkg(p)) { wildcardPathDeps++; continue; }
        if (dep.path && allowPaths) { wildcardPathDeps++; continue; }
        bad.push(`와일드카드 버전 의존: ${p.name} → ${dep.name} "*"`);
      }
    }
  } else bad.push(`deny.toml bans.wildcards가 "deny"가 아님(${d['bans.wildcards'] ?? '없음'})`);
  for (const p of outsidePathPackages(meta)) bad.push(`작업 공간 밖 경로 의존: ${p.name} ${p.version} (${p.manifest_path})`);
  // sources: crates.io 색인(또는 deny.toml allow-registry) · 허용 git만. 작업 공간(path) 외 출처는 모두 검사
  if (d['sources.unknown-registry'] !== 'deny') bad.push(`deny.toml sources.unknown-registry가 "deny"가 아님(${d['sources.unknown-registry'] ?? '없음'})`);
  if (d['sources.unknown-git'] !== 'deny') bad.push(`deny.toml sources.unknown-git이 "deny"가 아님(${d['sources.unknown-git'] ?? '없음'})`);
  const allowRegistry = new Set(d['sources.allow-registry'] || []);
  const allowGit = new Set(d['sources.allow-git'] || []);
  const sourceKinds = {};
  for (const p of meta.packages) {
    const s = p.source;
    if (s === null || s === undefined) { sourceKinds.path = (sourceKinds.path || 0) + 1; continue; }
    const kind = s.split('+')[0];
    sourceKinds[kind] = (sourceKinds[kind] || 0) + 1;
    if (kind === 'registry' || kind === 'sparse') {
      // allow-registry는 crates.io만 허용으로 본다(비 crates.io 레지스트리 차단)
      if (!ALLOWED_SOURCES.some(re => re.test(s))) bad.push(`crates.io 밖 레지스트리: ${p.name} ${p.version} (${s})${allowRegistry.size ? ' — deny.toml allow-registry 무시' : ''}`);
    } else if (kind === 'git') {
      const base = s.replace(/^git\+/, '').replace(/[?#].*$/, '');
      if (!ALLOWED_GIT_SOURCES.includes(s) || !allowGit.has(base)) bad.push(`허용 밖 git 출처: ${p.name} ${p.version} (${s})`);
    } else bad.push(`알 수 없는 출처: ${p.name} ${p.version} (${s})`);
  }
  if (bad.length) throw new Error(`deny.toml 대체 검사: ${[...new Set(bad)].join('; ')}`);
  return { packages: meta.packages.length, licensesChecked: licChecked, privateIgnored, bansDeny: denyNames.length, forbiddenCratesNotInDenyToml: missingBans, wildcardPathDeps, sources: sourceKinds };
}

function writeSbomAndNotices(shipped, staged) {
  const sums = lockChecksums();
  const third = shipped.map(x => x.pkg).filter(p => p.source).sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  const verdict = new Map(third.map(p => [p.id, licenseVerdict(p.license)]));
  const bad = third.filter(p => !verdict.get(p.id).allowed);
  if (bad.length) throw new Error(`허용 밖 라이선스: ${bad.map(p => `${p.name} ${p.version} (${p.license}${verdict.get(p.id).error ? `: ${verdict.get(p.id).error}` : ''})`).join(', ')}`);
  const fileHash = rel => fileSha(path.join(WS, rel));
  const osv = JSON.parse(fs.readFileSync(path.join(WS, 'rules', 'osv-index.json'), 'utf8'));
  const components = [
    ...third.map(p => ({ type: 'library', name: p.name, version: p.version, license: p.license, licensesApplied: verdict.get(p.id).chosen, repository: p.repository || null, source: p.source, sha256: sums.get(`${p.name}@${p.version}`) || null })),
    { type: 'data', name: 'synk-core.yar', version: fileHash('rules/synk-core.yar').slice(0, 12), license: 'Apache-2.0', repository: 'experiences/synk-shield/rules', source: 'SYNK 자체 규칙', sha256: fileHash('rules/synk-core.yar') },
    { type: 'data', name: 'osv-index.json', version: String(osv.generatedAt || osv.schema), license: [...new Set((osv.sources || []).map(s => s.license))].join(' AND '), repository: 'https://osv.dev', source: (osv.sources || []).map(s => s.name).join(', '), sha256: fileHash('rules/osv-index.json') },
  ];
  // UI 글꼴(설치본 동봉): 모든 파일이 FONT_LICENSE에 등록돼 있어야 한다
  const fontDir = path.join(WS, 'ui', 'assets', 'fonts');
  const fonts = fs.existsSync(fontDir) ? fs.readdirSync(fontDir, { withFileTypes: true }) : [];
  const unregistered = fonts.filter(e => !e.isFile() || !Object.hasOwn(FONT_LICENSE, e.name)).map(e => e.name);
  if (unregistered.length) throw new Error(`라이선스 표에 없는 글꼴 파일: ${unregistered.join(', ')}`);
  for (const e of fonts.sort((a, b) => a.name.localeCompare(b.name))) {
    const [name, license, repo] = FONT_LICENSE[e.name];
    components.push({ type: 'font', name, file: e.name, license, repository: repo, sha256: fileSha(path.join(fontDir, e.name)) });
  }
  const sbom = {
    bomFormat: 'SYNK-SBOM', specVersion: '1', name: 'SYNK Shield 1단계', generated: new Date().toISOString(),
    binaries: [{ file: 'shield-win-x64.node', sha256: staged.files.node.sha256 }, { file: 'synk-shield-cli.exe', sha256: staged.files.cli.sha256 }],
    licensePolicy: [...ALLOWED_LICENSES], components,
  };
  // 스테이징에만 쓴다 — 모든 필수 단계가 통과했을 때 installNative가 바이너리와 함께 원자 게시한다
  const sbomPath = path.join(staged.dir, 'SBOM.json');
  const noticePath = path.join(staged.dir, 'THIRD_PARTY_NOTICES.txt');
  fs.writeFileSync(sbomPath, JSON.stringify(sbom, null, 2) + '\n');

  // 고지: 크레이트마다 이름 · 버전 · 라이선스 · 저장소, 그리고 크레이트에 동봉된 라이선스 원문(같은 원문은 한 번만 싣고 쓰는 크레이트를 나열)
  const texts = new Map();
  const addText = (text, user) => {
    const norm = text.replace(/\r\n/g, '\n').trim();
    const key = sha256(norm);
    if (!texts.has(key)) texts.set(key, { text: norm, users: [] });
    texts.get(key).users.push(user);
  };
  let filledFromCanonical = 0;
  const unresolved = [];
  for (const p of third) {
    const t = licenseTexts(p);
    if (t.length) { for (const { file, text } of t) addText(text, `${p.name} ${p.version} (${file})`); continue; }
    // 원문 파일을 동봉하지 않은 크레이트: 저작권자 자리 표시자가 있는 표준 원문 + 메타데이터 저작자 표기(다른 크레이트의 저작권 문구를 빌리지 않는다)
    filledFromCanonical++;
    const holders = (p.authors || []).length ? p.authors.join(', ') : (p.repository || `https://crates.io/crates/${p.name}`);
    for (const id of verdict.get(p.id).chosen) {
      const base = CANONICAL_LICENSE_TEXT[id.split(' WITH ')[0]];
      if (!base) { unresolved.push(`${p.name} ${p.version} ${id}`); continue; }
      addText(base, `${p.name} ${p.version} (${id}, 크레이트에 원문 파일 없음: 표준 원문 적용 · 저작권자: ${holders})`);
    }
  }
  if (unresolved.length) throw new Error(`고지 원문 누락: ${unresolved.join(', ')}`);
  const fontLines = [...new Map(Object.values(FONT_LICENSE).map(([n, l, r]) => [n, l === 'OFL-1.1' ? `- ${n} — SIL Open Font License 1.1 — ${r}` : `- ${n} — ${FONT_LICENSE_TEXT[l] || l}`])).values()];
  const lines = [
    'SYNK Shield — THIRD PARTY NOTICES',
    `생성: ${new Date().toISOString()} (tools/check-shield-gates.mjs)`,
    '',
    '이 소프트웨어(shield-win-x64.node, synk-shield-cli.exe, PC 보안 화면)는 아래 오픈소스 구성 요소를 포함합니다.',
    '각 구성 요소는 표시된 라이선스를 따르며, 라이선스 원문은 이 문서 뒷부분에 실었습니다.',
    '',
    '== 구성 요소 ==',
    ...third.map(p => `- ${p.name} ${p.version} — ${p.license} — ${p.repository || 'https://crates.io/crates/' + p.name}`),
    '',
    '== 데이터 출처 ==',
    ...(osv.sources || []).map(s => `- ${s.name} — ${s.license} — ${s.url}${/CC-BY/.test(s.license) ? ' (Creative Commons Attribution 4.0: 원 출처 표기, 변경: SYNK가 생태계·라이선스 기준으로 걸러 오프라인 인덱스로 변환)' : ''}`),
    '- SYNK 자체 YARA 호환 규칙(rules/synk-core.yar) — Apache-2.0',
    '',
    '== 글꼴 ==',
    ...fontLines,
    '',
    '== 라이선스 원문 ==',
  ];
  for (const { text, users } of texts.values()) {
    lines.push('', '-'.repeat(78), `적용 대상: ${users.join(', ')}`, '-'.repeat(78), text);
  }
  lines.push('', '-'.repeat(78), '적용 대상: OSV 데이터(GitHub Advisory Database, PyPA Advisory Database, Go Vulnerability Database)', '-'.repeat(78),
    'Creative Commons Attribution 4.0 International (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/legalcode',
    '원 저작물: 위 각 데이터베이스. SYNK는 내용을 걸러 오프라인 인덱스로 변환했습니다. 원 저작자는 이 변환을 보증하지 않습니다.',
    '', '-'.repeat(78), '적용 대상: RustSec Advisory Database', '-'.repeat(78), 'CC0 1.0 Universal — https://creativecommons.org/publicdomain/zero/1.0/legalcode',
    '', '-'.repeat(78), '적용 대상: SUIT, Inter Tight 글꼴', '-'.repeat(78), FONT_LICENSE_TEXT['OFL-1.1']);
  fs.writeFileSync(noticePath, lines.join('\n') + '\n');
  // 대조: SBOM의 모든 크레이트가 고지에 있는지(스테이징 사본 기준)
  const notice = fs.readFileSync(noticePath, 'utf8');
  const absent = third.filter(p => !notice.includes(`- ${p.name} ${p.version} — `));
  if (absent.length) throw new Error(`고지에 빠진 크레이트: ${absent.map(p => p.name).join(', ')}`);
  staged.docs = { sbom: sbomPath, notices: noticePath };
  return { crates: third.length, licenses: [...new Set(third.map(p => p.license))].length, licenseTexts: texts.size, filledFromCanonical, fonts: fonts.length, staged: ['SBOM.json', 'THIRD_PARTY_NOTICES.txt'] };
}

// ───────────── Node 시험(TAP) ─────────────
export function parseTapSummary(out) {
  const keys = ['tests', 'pass', 'fail', 'skipped', 'todo', 'cancelled'];
  const r = {};
  for (const k of keys) {
    const all = [...out.matchAll(new RegExp(`^#\\s*${k}\\s+(\\d+)\\s*$`, 'gm'))];
    r[k] = all.length ? Number(all[all.length - 1][1]) : null;
  }
  const perf = /PII 4KB mask median\s+([\d.]+)\s*ms/.exec(out);
  r.pii4kbMedianMs = perf ? Number(perf[1]) : null;
  return r;
}

// 자식 시험 환경: 부모의 폴백 시험 허용 스위치를 물려받지 않는다(네이티브 없이 폴백으로 통과하는 일을 막는다)
export function nodeTestEnv(base, stageDir) {
  const env = { ...base, SYNK_SHIELD_NATIVE_DIR: stageDir };
  for (const k of Object.keys(env)) if (k.toUpperCase() === 'SYNK_SHIELD_ALLOW_FALLBACK_TEST') delete env[k];
  return env;
}

// TAP 요약 판정(관문 실패 사유 목록). Windows 실행에서는 PII 4KB 성능 지표가 반드시 있어야 하고 5ms 미만이어야 한다
export function nodeTestProblems(s, status, platform = process.platform) {
  const problems = [];
  const missing = ['tests', 'pass', 'fail', 'skipped', 'todo', 'cancelled'].filter(k => s[k] === null);
  if (missing.length) problems.push(`TAP 요약 누락: ${missing.join(', ')}`);
  if (s.tests === 0) problems.push('시험 0건');
  if (s.fail > 0) problems.push(`실패 ${s.fail}건`);
  if (s.cancelled > 0) problems.push(`취소 ${s.cancelled}건`);
  if (s.skipped > 0) problems.push(`건너뜀 ${s.skipped}건(Windows 기본 실행에서는 0이어야 함)`);
  if (s.todo > 0) problems.push(`todo ${s.todo}건(0이어야 함)`);
  if (s.tests !== null && s.pass !== null && s.pass !== s.tests) problems.push(`통과 ${s.pass}건 ≠ 전체 ${s.tests}건`);
  if (platform === 'win32') {
    if (s.pii4kbMedianMs === null || s.pii4kbMedianMs === undefined || !Number.isFinite(s.pii4kbMedianMs)) problems.push('PII 4KB 성능 지표 없음');
    else if (s.pii4kbMedianMs >= 5) problems.push(`PII 4KB 중앙값 ${s.pii4kbMedianMs}ms(5ms 미만이어야 함)`);
  }
  if (status !== 0) problems.push(`node --test 종료 코드 ${status}`);
  return problems;
}

function nodeTests(stage) {
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/synk-shield-core.test.mjs', 'tests/synk-shield-ui.test.mjs'], {
    cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024, windowsHide: true,
    env: nodeTestEnv(process.env, stage.dir),
  });
  if (r.error) throw r.error;
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  const s = parseTapSummary(r.stdout || '');
  const problems = nodeTestProblems(s, r.status);
  if (problems.length) {
    process.stdout.write(`--- node --test 출력 끝부분 ---\n${out.slice(-6000)}\n--- 끝 ---\n`);
    throw new Error(`Node 시험: ${problems.join(', ')}`);
  }
  return s;
}

// ───────────── 실행 ─────────────
async function main() {
  const args = new Set(process.argv.slice(2));
  const started = Date.now();
  if (process.platform !== 'win32') { console.error('SYNK Shield 1단계 관문은 Windows x64 전용입니다.'); return 2; }
  const skipTests = args.has('--skip-tests'), skipBuild = args.has('--skip-build');
  fs.mkdirSync(TARGET_DIR, { recursive: true });
  const stageDir = fs.mkdtempSync(path.join(TARGET_DIR, 'gate-stage-'));
  let staged = null, artifacts = null, pe = null, installed = null, sourceBefore = null;
  try {
    // 소스 지문은 시험을 시작하기 전에 잰다(시험 도중 바뀐 소스로 만든 바이너리가 시험을 통과한 것처럼 나가지 않게)
    step('0. 소스 지문(시험 시작 전)', () => { sourceBefore = sourceFingerprint(); return { sourceHash: sourceBefore.hash.slice(0, 16), sources: sourceBefore.files.length }; });
    if (skipTests) skipStep('1. cargo test --workspace', '--skip-tests');
    else step('1. cargo test --workspace(건너뛴 시험 0)', cargoTests);
    let clippyOk = false;
    step('2. cargo clippy --workspace --all-targets -- -D warnings', () => { sh('cargo', ['clippy', '--workspace', '--all-targets', '--quiet', '--', '-D', 'warnings']); clippyOk = true; });

    if (!skipBuild) step('3. cargo build --release --workspace → 스테이징 + 빌드 기록', () => { const r = buildAndStage(stageDir, sourceBefore); staged = r.staged; return (artifacts = r.detail); });
    else {
      // --skip-build: 빌드 단계는 생략으로 세고(부분 통과 · native/ 미교체), 검사용 스테이징은 빌드 기록 대조로만 만든다
      skipStep('3. cargo build --release --workspace → 스테이징 + 빌드 기록', '--skip-build');
      step('3′. 빌드 기록 대조(--skip-build) → 스테이징', () => { const r = verifyRecordAndStage(stageDir); staged = r.staged; return (artifacts = r.detail); });
    }

    let shipped = null, meta = null;
    const metaOk = step('4-①. cargo metadata: 금지 네트워크 크레이트 · Windows 네트워크 기능 0건', () => { const r = auditMetadata(); shipped = r.shipped; meta = r.meta; return { shippedCrates: shipped.length, graphPackages: meta.packages.length }; });
    pe = staged
      ? step('4-②. PE Import Directory 직접 파싱(스테이징): 금지 DLL 0 · ws2_32 허용 목록 밖 심볼 0', () => [auditImports(staged.node, 'shield-win-x64.node'), auditImports(staged.cli, 'synk-shield-cli.exe')])
      : blocked('4-②. PE Import Directory 직접 파싱(스테이징): 금지 DLL 0 · ws2_32 허용 목록 밖 심볼 0', '빌드 · 스테이징 실패');
    const clippyAudit = step('4-③. clippy.toml 금지 목록 · lint 완화 감사 + clippy 통과', () => { const r = auditClippy(); if (!clippyOk) throw new Error('clippy 실패'); return r; });

    // 빌드 · 정적 검사(4-①②③)를 모두 통과해야 바이너리를 실행한다
    const staticOk = Boolean(staged && metaOk && pe && clippyAudit);
    const why = !staged ? '빌드 · 스테이징 실패' : '정적 검사 실패';
    if (staticOk) {
      step('4-④a. synk-shield-cli self-test 전 기능 + 네트워크 DLL 미적재', () => cliSelfTest(staged.cli));
      await stepAsync('4-④a′. synk-shield-cli self-test 실행 뒤 종료 전 관찰: 소켓 끝점 0 · 네트워크 DLL 0', () => cliRunningProbe(staged.cli));
      await stepAsync('4-④b. shield-win-x64.node 전 기능 반복 실행 중 관찰: 소켓 끝점 0 · 네트워크 DLL 0', () => napiSocketProbe(staged));
    } else {
      blocked('4-④a. synk-shield-cli self-test 전 기능 + 네트워크 DLL 미적재', why);
      blocked('4-④a′. synk-shield-cli self-test 실행 뒤 종료 전 관찰: 소켓 끝점 0 · 네트워크 DLL 0', why);
      blocked('4-④b. shield-win-x64.node 전 기능 반복 실행 중 관찰: 소켓 끝점 0 · 네트워크 DLL 0', why);
    }

    const step5 = '5. 라이선스 허용 목록 · 출처 · SBOM.json · THIRD_PARTY_NOTICES.txt 생성 · 누락 0';
    if (shipped && meta && staged) step(step5, () => {
      // 출처: 배포 그래프뿐 아니라 전체 그래프(개발 의존 포함)가 crates.io · 허용 git만
      const badSrc = meta.packages.filter(p => !sourceAllowed(p.source)).map(p => `${p.name} ${p.version} (${p.source})`);
      if (badSrc.length) throw new Error(`허용 밖 크레이트 출처: ${badSrc.join(', ')}`);
      // deny.toml licenses · bans · sources 내장 검사는 늘 돌린다(cargo-deny가 있으면 그것도 추가로)
      const denyFallback = denyFallbackCheck(meta, fs.readFileSync(path.join(WS, 'deny.toml'), 'utf8'));
      const r = writeSbomAndNotices(shipped, staged);
      const deny = spawnSync('cargo', ['deny', '--version'], { cwd: WS, encoding: 'utf8', windowsHide: true });
      if (!deny.error && deny.status === 0) { sh('cargo', ['deny', '--offline', 'check', 'licenses', 'bans', 'sources']); r.cargoDeny = 'pass(cargo deny check licenses bans sources)'; } else r.cargoDeny = '미설치 — 내장 대체 검사(deny.toml licenses · bans · sources, 전체 그래프)로 대신함';
      r.denyFallback = denyFallback;
      return r;
    });
    else blocked(step5, !shipped || !meta ? '메타데이터 없음' : '스테이징 바이너리 없음');

    const step6 = '6. node --test(TAP) tests/synk-shield-core.test.mjs tests/synk-shield-ui.test.mjs — 스테이징 바이너리';
    if (skipTests) skipStep(step6, '--skip-tests');
    else if (staticOk) step(step6, () => nodeTests(staged));
    else blocked(step6, why);

    const step7 = '7. native/ 원자 교체';
    if (failed === 0 && skipped === 0) installed = step(step7, () => installNative(staged));
    else process.stdout.write(`\n⏭ ${step7} — 하지 않음(${failed ? `실패 ${failed}건` : `생략 단계 ${skipped}건: 부분 실행`})\n`);
  } finally {
    try { fs.rmSync(stageDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { process.stdout.write(`⚠ 스테이징 폴더 정리 실패: ${stageDir} (${e.message})\n`); }
  }

  const ok = failed === 0 && skipped === 0;
  const partial = failed === 0 && skipped > 0;
  const summary = { ok, partial, failed, skipped, installed: Boolean(installed && failed === 0), seconds: Math.round((Date.now() - started) / 1000), artifacts, imports: pe, steps: results.map(r => ({ name: r.name, ok: r.ok, skipped: Boolean(r.skipped), error: r.error })) };
  fs.writeFileSync(REPORT, JSON.stringify({ ...summary, details: results }, null, 2));
  const head = ok ? '✔ SYNK Shield 관문 전부 통과' : partial ? `◐ SYNK Shield 관문 부분 통과(생략 ${skipped}건 — 전부 통과 아님, native 미교체)` : `✖ SYNK Shield 관문 실패 ${failed}건`;
  console.log(`\n${head} (${summary.seconds}s) — 보고서: experiences/synk-shield/target/shield-gates-report.json`);
  return ok ? 0 : partial ? 3 : 1;
}

// 직접 실행 판정: 링크 · 정션을 거쳐 불러도 실제 파일로 견준다(경로 글자만 비교하면 관문이 아무것도 안 하고 종료 코드 0을 낸다)
export function isDirectRun(argv1, selfUrl = import.meta.url) {
  if (!argv1) return false;
  const real = p => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
  const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
  return same(real(argv1), real(fileURLToPath(selfUrl)));
}
if (isDirectRun(process.argv[1])) process.exit(await main());
