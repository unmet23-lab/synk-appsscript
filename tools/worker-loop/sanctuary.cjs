'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const EXIT = Object.freeze({ PASS: 0, ARG: 2, CONFLICT: 5, SCOPE: 13 });

// 옛 워커검수루프가 쓰던 폴더 이름이다. 네이티브 WAL도 같은 이름을 심고 있어 바꾸지 않는다.
const LOOP_DIR = path.join('.tmp', '워커검수루프');

// ───────────────────────── 성역 ─────────────────────────

/** GPT워커.js:63-75 보호금지규칙 전체 + 코텍스·오리진 코어와 헌법·관문 (설계서 6-1절).
 * 지운 파일의 이름도 남아 있다. cortex-wal/build.rs가 아래 두 표를 실행 파일에 심으므로 다시 봉인할 때 함께 고친다. */
const SANCTUARY_PATTERNS = Object.freeze([
  // GPT워커.js 보호금지규칙
  { 이름: 'CI 워크플로(.github/)', 식: /^\.github\//i },
  { 이름: 'Claude 전체 설정·훅·스킬·워크플로(.claude/)', 식: /^\.claude\//i },
  { 이름: 'MCP·Git 설정', 식: /^(?:\.mcp\.json|\.git(?:ignore|attributes))$/i },
  { 이름: '저장소 규칙 문서', 식: /^(?:.+\/)?(?:AGENTS|CLAUDE|GEMINI)\.md$|^DESIGN\.md$/i },
  { 이름: '운영·계정·관문·결정 정본 문서', 식: /^docs\/(?:AI_운영원칙\.md|AI_계정과_크레딧\.md|_ops\/(?:관문_자동화\.md|결정\.md|돈장부\.json))$/i },
  { 이름: '검수·공개·올리기·워커 핵심 도구', 식: /^tools\/(?:공개\.js|검수묶음\.mjs|deploy-security-check\.js|배포판점검\.js|바로올리기\.js|내커밋올리기\.js|운영사본\.js|GPT워커\.js|codex계정\.js)$/i },
  { 이름: '검수·올리기·인증·키 핵심 라이브러리', 식: /^tools\/lib\/(?:검수증명\.mjs|git-publish-core\.cjs|git-commit-core\.cjs|오픈AI키\.mjs|GPT검수모델\.js|클로드키\.js|클로드구독계정\.js|제미나이구독호출\.js)$/i },
  { 이름: '수집 서버 보호·설치 핵심', 식: /^tools\/수집서버\/(?:서버준비\.sh|설치\.mjs|lib\/(?:줄|부르기gpt)\.mjs)$/i },
  { 이름: '공용 구독 조회 모듈', 식: /^desktop\/src\/ai-subscriptions\.cjs$/i },
  { 이름: '워커·정책 관문 시험', 식: /^tests\/(?:GPT워커\.test\.js|검수판11_이원화\.test\.mjs)$/i },
  { 이름: '회사 배포 임시 스크립트', 식: /^\.tmp\/company-release-light\//i },
  // 코텍스·오리진 코어와 오케스트레이터
  { 이름: '공용 인텔리전스 커널', 식: /^packages\/synk-core(?:\/|$)/i },
  { 이름: '법인 자율 커널', 식: /^packages\/origin-kernel(?:\/|$)/i },
  { 이름: '오리진 도구', 식: /^tools\/(?:lib\/)?오리진[^/]*\.(?:js|cjs|mjs)$/iu },
  { 이름: '코텍스 운영 도구', 식: /^tools\/(?:오리진자율엔진\.mjs|고유엔진증류팩\.mjs|현장주입\.js|워커검수루프\.js|판단예산발급\.mjs|살생부검증\.mjs|기술흡수관문\.mjs|이해도검문\.mjs|check-solio-isolation\.mjs|검수묶음\.mjs|원장드레인\.mjs|원장스크럽검증\.mjs|고유엔진주간증류\.mjs|결정론리허설\.mjs|은퇴판정\.mjs|정리경로점검\.mjs|모티프선검증포집\.mjs)$/iu },
  { 이름: '코텍스 운영 라이브러리', 식: /^tools\/lib\/(?:판단모델\.js|워커기억주입\.js|cjs-readonly-resolver\.cjs|esm-readonly-resolver\.mjs|원장스풀러\.js|고유학습포집\.js|판단모델연결\.js|판단모델묶음\.mjs|tier4-read\.mjs)$/iu },
  { 이름: '코텍스 분해 관문 내부 모듈', 식: /^tools\/(?:worker-loop|purge-gate|assimilation-gate)(?:\/|$)/i },
  { 이름: '코텍스 공용 유틸과 브리지', 식: /^tools\/lib\/cortex-(?:common|native-bridge)\.[cm]js$/i },
  { 이름: '코텍스 네이티브 도구', 식: /^tools\/cortex-native(?:\/|$)/i },
  // 헌법·관문
  { 이름: '모티프 3중 안전 게이트', 식: /^packages\/motif\/src\/gate\.mjs$/i },
  { 이름: '본질 헌법', 식: /^docs\/오리진\/본질\.md$/iu },
  { 이름: 'DB 마이그레이션', 식: /^(?:SYNK-talk\/)?supabase\/migrations(?:\/|$)/i },
]);

/**
 * SANCTUARY_PATTERNS 각 규칙이 지키는 실제 경로 대표(규칙마다 최소 하나). 상위 폴더 지정 차단은 이 목록 전부로 본다(C9).
 * 시험(tests/워커기억_검수루프.test.mjs)이 모든 대표가 어떤 규칙에 걸리는지, 모든 규칙에 대표가 있는지 확인한다.
 */
const SANCTUARY_EXEMPLARS = Object.freeze([
  '.github/workflows/x.yml', '.claude/settings.json', '.mcp.json', '.gitignore', '.gitattributes',
  'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'DESIGN.md',
  'docs/AI_운영원칙.md', 'docs/AI_계정과_크레딧.md', 'docs/_ops/관문_자동화.md', 'docs/_ops/결정.md', 'docs/_ops/돈장부.json',
  'tools/공개.js', 'tools/검수묶음.mjs', 'tools/deploy-security-check.js', 'tools/배포판점검.js', 'tools/바로올리기.js',
  'tools/내커밋올리기.js', 'tools/운영사본.js', 'tools/GPT워커.js', 'tools/codex계정.js',
  'tools/lib/검수증명.mjs', 'tools/lib/git-publish-core.cjs', 'tools/lib/git-commit-core.cjs', 'tools/lib/오픈AI키.mjs',
  'tools/lib/GPT검수모델.js', 'tools/lib/클로드키.js', 'tools/lib/클로드구독계정.js', 'tools/lib/제미나이구독호출.js',
  'tools/수집서버/서버준비.sh', 'tools/수집서버/설치.mjs', 'tools/수집서버/lib/줄.mjs', 'tools/수집서버/lib/부르기gpt.mjs',
  'desktop/src/ai-subscriptions.cjs',
  'tests/GPT워커.test.js', 'tests/검수판11_이원화.test.mjs',
  '.tmp/company-release-light/올리기.cjs',
  'packages/synk-core/src/index.mjs', 'packages/origin-kernel/src/index.mjs',
  'tools/오리진판.js', 'tools/lib/오리진선점.cjs',
  'tools/오리진자율엔진.mjs', 'tools/고유엔진증류팩.mjs', 'tools/현장주입.js', 'tools/워커검수루프.js', 'tools/판단예산발급.mjs',
  'tools/살생부검증.mjs', 'tools/기술흡수관문.mjs', 'tools/이해도검문.mjs', 'tools/check-solio-isolation.mjs',
  'tools/원장드레인.mjs', 'tools/원장스크럽검증.mjs', 'tools/고유엔진주간증류.mjs', 'tools/결정론리허설.mjs',
  'tools/은퇴판정.mjs', 'tools/정리경로점검.mjs', 'tools/모티프선검증포집.mjs',
  'tools/lib/고유학습포집.js', 'tools/lib/판단모델연결.js', 'tools/lib/판단모델묶음.mjs', 'tools/lib/tier4-read.mjs',
  'tools/lib/판단모델.js', 'tools/lib/워커기억주입.js', 'tools/lib/cjs-readonly-resolver.cjs', 'tools/lib/esm-readonly-resolver.mjs', 'tools/lib/원장스풀러.js',
  'tools/worker-loop/runner.cjs', 'tools/purge-gate/index.mjs', 'tools/assimilation-gate/index.mjs',
  'tools/lib/cortex-common.cjs', 'tools/lib/cortex-common.mjs', 'tools/lib/cortex-native-bridge.cjs',
  'tools/lib/cortex-native-bridge.mjs', 'tools/cortex-native/pins.json',
  'packages/motif/src/gate.mjs',
  'docs/오리진/본질.md',
  'supabase/migrations/20261210000000_x_c19.sql', 'SYNK-talk/supabase/migrations/20261210000000_x_c19.sql',
]);

// 디스크에 접근할 때는 정규화 전의 엔트리 이름을 쓴다. NFC는 경계 비교에만 쓴다.
function diskRel(rel) {
  return String(rel || '').replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/\/+/g, '/');
}
function normalizeRel(rel) { return diskRel(rel).normalize('NFC'); }

function isSafeRel(rel) {
  const r = normalizeRel(rel);
  return !!r && !/[\0\r\n]/.test(r) && !r.startsWith('/') && !/^[A-Za-z]:/.test(r) && !r.split('/').some((s) => s === '..' || s === '.');
}

function sanctuaryMatch(rel) {
  const r = normalizeRel(rel).replace(/\/+$/, '');
  const probe = [r, `${r}/`];
  for (const p of SANCTUARY_PATTERNS) if (probe.some((x) => p.식.test(x))) return p.이름;
  // 폴더를 통째로 지정해 성역을 품는 경우도 막는다 (예: tools/lib, packages, docs/_ops, desktop/src, tests).
  // 대소문자를 무시한다(Windows에서 --대상 Tools 로 우회하지 못하게 — C9).
  const low = r.toLowerCase();
  if (r === '' || SANCTUARY_EXEMPLARS.some((s) => s.toLowerCase().startsWith(`${low}/`))) return '성역을 품은 상위 폴더';
  return null;
}

function isSanctuaryPath(relPath) {
  return sanctuaryMatch(relPath) !== null;
}

// ───────────────────────── 공용 ─────────────────────────

class LoopExit extends Error {
  constructor(code, reason, detail = {}) {
    super(`${reason}`);
    this.exitCode = code;
    this.reason = reason;
    this.detail = detail;
  }
}

function sha256File(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
function hashOrNull(p) { try { return sha256File(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
function fileIdOf(p) {
  try { const st = fs.statSync(p, { bigint: true }); return `${st.dev}:${st.ino}`; } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

function newRunId() {
  return `${new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;
}

const RUN_ID_RE = /^[A-Za-z0-9._-]{1,80}$/;
function samePath(a, b) {
  const x = path.resolve(a); const y = path.resolve(b);
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/** GE2: 저장소 루트부터 대상까지의 모든 중간 폴더가 심볼릭 링크·정션이 아닌지 본다. */
function assertNoLinkedAncestors(root, rel) {
  let cur = root;
  for (const seg of diskRel(rel).split('/').slice(0, -1)) {
    cur = path.join(cur, seg);
    let st;
    try { st = fs.lstatSync(cur); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return; throw e; }
    if (st.isSymbolicLink()) throw new LoopExit(EXIT.SCOPE, 'linked_ancestor', { rel, at: path.relative(root, cur).replace(/\\/g, '/') });
  }
}

// ───────────────────────── Win32 핸들 브리지 ─────────────────────────

const BRIDGE_CS = String.raw`
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32.SafeHandles;

public static class SynkWalBridge {
  const uint GENERIC_READ = 0x80000000, READ_CONTROL = 0x00020000, DELETE_ACCESS = 0x00010000, WRITE_DAC = 0x00040000;
  const uint FILE_SHARE_READ = 1, FILE_SHARE_DELETE = 4, OPEN_EXISTING = 3;
  const int SE_FILE_OBJECT = 1; const uint DACL_INFO = 4; const uint PROTECTED_DACL = 0x80000000; const uint UNPROTECTED_DACL = 0x20000000;
  const ushort SE_DACL_PROTECTED = 0x1000;
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetSecurityDescriptorControl(IntPtr sd, out ushort control, out uint rev);
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool GetSecurityDescriptorDacl(IntPtr sd, out bool present, out IntPtr dacl, out bool defaulted);
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool ConvertStringSecurityDescriptorToSecurityDescriptorW(string s, uint rev, out IntPtr sd, out uint len);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern uint SetNamedSecurityInfoW(string name, int type, uint info, IntPtr o, IntPtr g, IntPtr dacl, IntPtr sacl);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode)] static extern uint GetNamedSecurityInfoW(string name, int type, uint info, IntPtr o, IntPtr g, out IntPtr dacl, IntPtr sacl, out IntPtr sd);
  static bool IsProtected(IntPtr sd) { ushort c; uint r; return GetSecurityDescriptorControl(sd, out c, out r) && (c & SE_DACL_PROTECTED) != 0; }
  static string AceList(string sddl) { if (sddl == null) return ""; int i = sddl.IndexOf('('); return i < 0 ? "" : sddl.Substring(i); }
  static string ExplicitOnly(string sddl) {
    var sb = new StringBuilder("D:");
    foreach (System.Text.RegularExpressions.Match m in System.Text.RegularExpressions.Regex.Matches(AceList(sddl), @"\([^()]*\)")) {
      string[] parts = m.Value.Substring(1, m.Value.Length - 2).Split(';');
      if (parts.Length > 1 && parts[1].Contains("ID")) continue;
      sb.Append(m.Value);
    }
    return sb.ToString();
  }
  [StructLayout(LayoutKind.Sequential)] public struct BHFI { public uint attr; public uint c1, c2, a1, a2, w1, w2; public uint vol; public uint sizeHi, sizeLo, links, idxHi, idxLo; }
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern SafeFileHandle CreateFileW(string n, uint a, uint s, IntPtr sa, uint c, uint f, IntPtr t);
  [DllImport("advapi32.dll")] static extern uint GetSecurityInfo(SafeFileHandle h, int type, uint info, IntPtr o, IntPtr g, out IntPtr dacl, IntPtr sacl, out IntPtr sd);
  [DllImport("advapi32.dll")] static extern uint SetSecurityInfo(SafeFileHandle h, int type, uint info, IntPtr o, IntPtr g, IntPtr dacl, IntPtr sacl);
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool ConvertSecurityDescriptorToStringSecurityDescriptorW(IntPtr sd, uint rev, uint info, out IntPtr s, out uint len);
  [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr p);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetFileInformationByHandle(SafeFileHandle h, int cls, IntPtr buf, uint size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetFileInformationByHandle(SafeFileHandle h, out BHFI info);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool ReadFile(SafeFileHandle h, byte[] buf, int n, out int read, IntPtr ov);

  static string Esc(string s) { if (s == null) return "null"; var b = new StringBuilder("\""); foreach (char ch in s) { if (ch == '"' || ch == '\\') b.Append('\\').Append(ch); else if (ch < 0x20) b.AppendFormat("\\u{0:x4}", (int)ch); else b.Append(ch); } return b.Append('"').ToString(); }
  static string Fail(string status, int err) { return "{\"status\":" + Esc(status) + ",\"win32\":" + err + "}"; }
  static string Sddl(IntPtr sd) { IntPtr s; uint len; if (!ConvertSecurityDescriptorToStringSecurityDescriptorW(sd, 1, DACL_INFO, out s, out len)) return null; string r = Marshal.PtrToStringUni(s); LocalFree(s); return r; }
  static string AceBody(string sddl) {
    if (sddl == null) return "";
    int i = sddl.IndexOf('('); string aces = i < 0 ? "" : sddl.Substring(i);
    return System.Text.RegularExpressions.Regex.Replace(aces, @"\(([A-Z]+);([A-Z]*)", delegate (System.Text.RegularExpressions.Match m) { return "(" + m.Groups[1].Value + ";" + m.Groups[2].Value.Replace("ID", ""); });
  }
  static string FileIdOf(SafeFileHandle h) { BHFI info; if (!GetFileInformationByHandle(h, out info)) return null; return info.vol.ToString() + ":" + (((ulong)info.idxHi << 32) | info.idxLo).ToString(); }

  static SafeFileHandle OpenRetry(string path, uint access, uint share, out int err) {
    err = 0;
    for (int i = 0; i < 6; i++) {
      // GF6: 링크·재분석 지점을 따라가지 않고 그 자체를 열어, 재분석 지점이면 손대지 않고 충돌로 멈춘다
      var h = CreateFileW(path, access, share, IntPtr.Zero, OPEN_EXISTING, 0x00200000, IntPtr.Zero);
      if (!h.IsInvalid) {
        BHFI bi;
        if (GetFileInformationByHandle(h, out bi) && (bi.attr & 0x400) == 0) return h;
        h.Dispose(); err = 4390; return null;
      }
      err = Marshal.GetLastWin32Error();
      if (err != 32 && err != 33) return null;
      if (i < 5) System.Threading.Thread.Sleep(50);
    }
    return null;
  }
  static string HashHandle(SafeFileHandle h) {
    using (var sha = SHA256.Create()) {
      var buf = new byte[1 << 16]; int n;
      while (ReadFile(h, buf, buf.Length, out n, IntPtr.Zero) && n > 0) sha.TransformBlock(buf, 0, n, null, 0);
      sha.TransformFinalBlock(buf, 0, 0);
      var sb = new StringBuilder(); foreach (var x in sha.Hash) sb.Append(x.ToString("x2")); return sb.ToString();
    }
  }

  public static string Isolate(string path, string dest, string expectHash, string daclTo) {
    int err;
    var h = OpenRetry(path, GENERIC_READ | READ_CONTROL | DELETE_ACCESS, FILE_SHARE_READ | FILE_SHARE_DELETE, out err);
    if (h == null) { if (err == 2 || err == 3) return Fail("enoent", err); if (err == 32 || err == 33) return Fail("sharing", err); return Fail(err == 4390 ? "reparse_point" : "open_failed", err); }
    using (h) {
      string fileId = FileIdOf(h);
      if (fileId == null) return Fail("info_failed", Marshal.GetLastWin32Error());
      string hash = HashHandle(h);
      if (!string.IsNullOrEmpty(expectHash) && !string.Equals(hash, expectHash, StringComparison.OrdinalIgnoreCase))
        return "{\"status\":\"hash_mismatch\",\"hash\":" + Esc(hash) + ",\"fileId\":" + Esc(fileId) + "}";
      IntPtr dacl, sd;
      uint rc = GetSecurityInfo(h, SE_FILE_OBJECT, DACL_INFO, IntPtr.Zero, IntPtr.Zero, out dacl, IntPtr.Zero, out sd);
      if (rc != 0) return Fail("dacl_read_failed", (int)rc);
      try {
        string srcSddl = Sddl(sd);
        bool srcProtected = IsProtected(sd);
        if (!string.IsNullOrEmpty(daclTo)) {
          // 반입본(WAL 폴더)에는 원본의 실효 ACE를 보호 상태로 먼저 옮겨 둔다(링크 순간 WAL 폴더 권한이 새지 않게).
          // 원본이 상속(보호 비트 없음)이었으면 목적지에 링크한 뒤 Inherit가 상속 상태로 되돌린다(GC27).
          int e2; var t = OpenRetry(daclTo, READ_CONTROL | WRITE_DAC, FILE_SHARE_READ | FILE_SHARE_DELETE, out e2);
          if (t == null) return Fail("dacl_target_open_failed", e2);
          using (t) {
            uint rc2 = SetSecurityInfo(t, SE_FILE_OBJECT, DACL_INFO | PROTECTED_DACL, IntPtr.Zero, IntPtr.Zero, dacl, IntPtr.Zero);
            if (rc2 != 0) return Fail("dacl_write_failed", (int)rc2);
            IntPtr d2, sd2; uint rc3 = GetSecurityInfo(t, SE_FILE_OBJECT, DACL_INFO, IntPtr.Zero, IntPtr.Zero, out d2, IntPtr.Zero, out sd2);
            if (rc3 != 0) return Fail("dacl_verify_failed", (int)rc3);
            string dst = Sddl(sd2); bool dstProtected = IsProtected(sd2); LocalFree(sd2);
            if (AceBody(dst) != AceBody(srcSddl) || !dstProtected) return "{\"status\":\"dacl_mismatch\",\"src\":" + Esc(srcSddl) + ",\"dst\":" + Esc(dst) + "}";
          }
        }
        string full = Path.GetFullPath(dest);
        byte[] name = Encoding.Unicode.GetBytes(full);
        int lenOff = IntPtr.Size == 8 ? 16 : 8;
        int off = lenOff + 4;
        int size = off + name.Length + 2;
        IntPtr buf = Marshal.AllocHGlobal(size);
        try {
          for (int i = 0; i < size; i++) Marshal.WriteByte(buf, i, 0);
          Marshal.WriteInt32(buf, lenOff, name.Length);
          Marshal.Copy(name, 0, IntPtr.Add(buf, off), name.Length);
          if (!SetFileInformationByHandle(h, 3, buf, (uint)size)) return Fail("rename_failed", Marshal.GetLastWin32Error());
        } finally { Marshal.FreeHGlobal(buf); }
        return "{\"status\":\"ok\",\"hash\":" + Esc(hash) + ",\"fileId\":" + Esc(fileId) + ",\"srcSddl\":" + Esc(srcSddl) + ",\"srcProtected\":" + (srcProtected ? "true" : "false") + "}";
      } finally { LocalFree(sd); }
    }
  }

  // 목적지 경로 기준으로 상속 DACL을 다시 계산한다(보호 비트 해제 + 명시 ACE만 유지).
  // srcSddl이 비면(신규 파일) 명시 ACE 없이 목적지 부모의 상속 ACE만 받는다(GC28).
  // 확인: 결과가 보호 상태가 아니고, srcSddl이 있으면 ACE 목록(상속 표시 ID 포함)이 원본과 같아야 한다.
  // GA57: expectFileId가 있으면 데이터 읽기 핸들(공유: 읽기만)로 파일을 붙잡아 파일 ID를 먼저 대조한다.
  // 다르면(사용자 원자 교체 파일) DACL을 건드리지 않는다. 붙잡은 동안에는 삭제·바꿔치기가 막힌다.
  public static string Inherit(string path, string srcSddl, string expectFileId) {
    SafeFileHandle pin = null;
    if (!string.IsNullOrEmpty(expectFileId)) {
      int e0; pin = OpenRetry(path, GENERIC_READ | READ_CONTROL, FILE_SHARE_READ, out e0);
      if (pin == null) { if (e0 == 2 || e0 == 3) return Fail("enoent", e0); if (e0 == 32 || e0 == 33) return Fail("sharing", e0); return Fail("open_failed", e0); }
      string id = FileIdOf(pin);
      if (id != expectFileId) { pin.Dispose(); return "{\"status\":\"file_id_mismatch\",\"fileId\":" + Esc(id) + ",\"expected\":" + Esc(expectFileId) + "}"; }
    }
    try { return InheritCore(path, srcSddl); } finally { if (pin != null) pin.Dispose(); }
  }
  static string InheritCore(string path, string srcSddl) {
    string explicitSddl = string.IsNullOrEmpty(srcSddl) ? "D:" : ExplicitOnly(srcSddl);
    IntPtr sd; uint len;
    if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(explicitSddl, 1, out sd, out len)) return Fail("sddl_parse_failed", Marshal.GetLastWin32Error());
    try {
      bool present, defaulted; IntPtr dacl;
      if (!GetSecurityDescriptorDacl(sd, out present, out dacl, out defaulted) || !present || dacl == IntPtr.Zero) return Fail("sddl_no_dacl", Marshal.GetLastWin32Error());
      uint rc = SetNamedSecurityInfoW(path, SE_FILE_OBJECT, DACL_INFO | UNPROTECTED_DACL, IntPtr.Zero, IntPtr.Zero, dacl, IntPtr.Zero);
      if (rc == 2 || rc == 3) return Fail("enoent", (int)rc);
      if (rc != 0) return Fail("inherit_write_failed", (int)rc);
    } finally { LocalFree(sd); }
    IntPtr d2, sd2;
    uint rc2 = GetNamedSecurityInfoW(path, SE_FILE_OBJECT, DACL_INFO, IntPtr.Zero, IntPtr.Zero, out d2, IntPtr.Zero, out sd2);
    if (rc2 != 0) return Fail("inherit_verify_failed", (int)rc2);
    string dst = Sddl(sd2); bool prot = IsProtected(sd2); LocalFree(sd2);
    if (prot || (!string.IsNullOrEmpty(srcSddl) && AceList(dst) != AceList(srcSddl)))
      return "{\"status\":\"dacl_mismatch\",\"src\":" + Esc(srcSddl) + ",\"dst\":" + Esc(dst) + "}";
    return "{\"status\":\"ok\",\"sddl\":" + Esc(dst) + "}";
  }
}
`;

const BRIDGE_PS1 = String.raw`
$ErrorActionPreference = 'Stop'
function Sha([byte[]]$b) { ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)) -replace '-', '').ToLower() }
if (-not ('SynkWalBridge' -as [type])) {
  if (-not $dllHash) { throw 'dll hash missing' }
  $b = [IO.File]::ReadAllBytes($dll); if ((Sha $b) -ne $dllHash) { throw 'bridge.dll hash mismatch' }
  [void][Reflection.Assembly]::Load($b)
}
`;
const BRIDGE_OPS = String.raw`
$parsed = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($inFile, [Text.Encoding]::UTF8))
$ops = @($parsed)
$res = @(foreach ($o in $ops) {
  if ($o.op -eq 'isolate') { [SynkWalBridge]::Isolate([string]$o.path, [string]$o.dest, [string]$o.expectHash, [string]$o.daclTo) }
  elseif ($o.op -eq 'inherit') { [SynkWalBridge]::Inherit([string]$o.path, [string]$o.sddl, [string]$o.expectFileId) }
  else { '{"status":"bad_op"}' }
})
[IO.File]::WriteAllText($outFile, '[' + ($res -join ',') + ']', (New-Object Text.UTF8Encoding $false))
`;
const BRIDGE_PS_HEAD = String.raw`$ErrorActionPreference='Stop'
function Sha([byte[]]$b) { ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)) -replace '-', '').ToLower() }
$src = [Convert]::FromBase64String($env:SYNK_BRIDGE_CS_B64); Remove-Item Env:SYNK_BRIDGE_CS_B64
if ((Sha $src) -ne $env:SYNK_BRIDGE_CS_SHA) { throw 'bridge source hash mismatch' }
$code = [Text.Encoding]::UTF8.GetString($src)
function Manifest([byte[]]$raw) {
  $a = [Reflection.Assembly]::Load($raw); $bf = [Reflection.BindingFlags]'Public,NonPublic,Static,Instance,DeclaredOnly'
  $types = @(); $pinv = @(); $pub = @(); $il = New-Object IO.MemoryStream
  foreach ($t in @($a.GetTypes() | Sort-Object FullName)) {
    if (-not ($t.FullName -in @('Microsoft.CodeAnalysis.EmbeddedAttribute', 'System.Runtime.CompilerServices.RefSafetyRulesAttribute') -or $t.IsDefined([Runtime.CompilerServices.CompilerGeneratedAttribute], $false))) { $types += $t.FullName }
    foreach ($m in @(@($t.GetMethods($bf)) + @($t.GetConstructors($bf)) | Sort-Object { $_.ToString() })) {
      if ($m.Attributes -band [Reflection.MethodAttributes]::PinvokeImpl) { $d = @($m.GetCustomAttributes([Runtime.InteropServices.DllImportAttribute], $false))[0]; $e = if ($d.EntryPoint) { $d.EntryPoint } else { $m.Name }; $pinv += ($d.Value + '!' + $e); continue }
      if ($t.FullName -eq 'SynkWalBridge' -and $m.IsPublic -and $m.IsStatic -and $m -is [Reflection.MethodInfo]) { $pub += $m.Name }
      $n = [Text.Encoding]::UTF8.GetBytes($t.FullName + '::' + $m.ToString() + '|'); $il.Write($n, 0, $n.Length)
      $body = $m.GetMethodBody(); if ($body) { $x = $body.GetILAsByteArray(); $il.Write($x, 0, $x.Length) }
    }
  }
  @{ types = $types; pinvoke = $pinv; public = $pub; il = (Sha $il.ToArray()) }
}
function Emit([byte[]]$raw) { $man = Manifest $raw; [Console]::Out.Write((Sha $raw) + ':' + [Convert]::ToBase64String($raw) + ':' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($man | ConvertTo-Json -Compress)))) }
`;
const BRIDGE_PS_ROSLYN = String.raw`$refs = New-Object 'Collections.Generic.List[Microsoft.CodeAnalysis.MetadataReference]'
foreach ($f in Get-ChildItem (Join-Path $PSHOME 'ref') -Filter *.dll) { $refs.Add([Microsoft.CodeAnalysis.MetadataReference]::CreateFromFile($f.FullName)) }
$opt = New-Object Microsoft.CodeAnalysis.CSharp.CSharpCompilationOptions([Microsoft.CodeAnalysis.OutputKind]::DynamicallyLinkedLibrary)
$opt = $opt.WithDeterministic($true)
$comp = [Microsoft.CodeAnalysis.CSharp.CSharpCompilation]::Create('SynkWalBridge', [Microsoft.CodeAnalysis.SyntaxTree[]]@([Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText($code)), $refs, $opt)
$ms = New-Object IO.MemoryStream; $res = $comp.Emit($ms)
if (-not $res.Success) { throw (($res.Diagnostics | Where-Object { $_.Severity -eq 'Error' } | ForEach-Object { $_.ToString() }) -join ' | ') }
Emit $ms.ToArray()
`;

module.exports = {
  diskRel, EXIT, LOOP_DIR, SANCTUARY_PATTERNS, SANCTUARY_EXEMPLARS, normalizeRel, isSafeRel,
  sanctuaryMatch, isSanctuaryPath, LoopExit, sha256File, hashOrNull, fileIdOf, newRunId, RUN_ID_RE, samePath,
  assertNoLinkedAncestors, BRIDGE_CS, BRIDGE_PS1, BRIDGE_OPS, BRIDGE_PS_HEAD, BRIDGE_PS_ROSLYN,
};
