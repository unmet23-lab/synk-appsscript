'use strict';
/*
 * 가게 숏폼 내보내기 전용 Windows 커널 강제 배타 잠금(1단계 지원 환경은 process.platform === 'win32'뿐이다).
 * - 비Windows에서는 어떤 파일도 만들지 않고 모든 호출이 즉시 { ok: false, code: 'EXPORT_LOCK_UNSUPPORTED' }다
 *   (POSIX의 권고 잠금 LOCK_EX는 잠금에 협조하지 않는 다른 프로세스의 교체 · 변조를 막지 못한다).
 * - 해시 검증을 거친 네이티브 모듈이 핸들을 보관한다. 한 세대 안에서는 같은 모듈로만 읽고 쓰고 닫는다.
 * - 모듈을 쓸 수 없을 때는 고정 시스템 경로의 PowerShell(-NoProfile -NonInteractive -EncodedCommand, 최소 허용 env)에서
 *   C# P/Invoke 워커 한 세션을 띄우고, 실제 커널 핸들을 워커 안에 열어 둔 채 번호로만 다룬다.
 *   명령 줄에는 200자 안쪽의 부트스트랩만 싣고, C# 원문은 표준 입력 첫 줄(base64)로 넘겨 Add-Type 한다(명령 줄 32,767자 한도 무관).
 *   바깥 핸들은 「워커 세대:번호」다. 워커가 죽거나 바뀌면 옛 세대 핸들은 새 워커로 보내지 않고 EBADF(close는 조용히 무시)다.
 *   openParent  : CreateFileW(dir, FILE_LIST_DIRECTORY | SYNCHRONIZE, FILE_SHARE_READ | FILE_SHARE_WRITE(삭제 공유 없음), OPEN_EXISTING,
 *                 FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT) → GetFinalPathNameByHandleW + 조상 재파스 포인트 검사
 *   createRelative : NtCreateFile(RootDirectory = hParent, ObjectName = 단일 파일명, GENERIC_READ | GENERIC_WRITE | SYNCHRONIZE,
 *                 FILE_SHARE_READ, FILE_CREATE, FILE_NON_DIRECTORY_FILE | FILE_OPEN_REPARSE_POINT | FILE_SYNCHRONOUS_IO_NONALERT)
 *   fstat · writeFromFileAndSync · writeBytesAndSync · readSha256AndSize · close · dispose
 * - PowerShell에 넘기는 경로와 파일명은 base64로 인코딩한다(명령 줄 · 스크립트에 사용자 글자를 끼워 넣지 않는다).
 */
const path = require('node:path');
const os = require('node:os');
const {spawn} = require('node:child_process');
const {nativeSession} = require('./pc-audit-native.cjs');

const UNSUPPORTED = Object.freeze({ok: false, code: 'EXPORT_LOCK_UNSUPPORTED'});
const LEAF_BAD = /[\\/:*?"<>|\u0000-\u001f]/;

const CSHARP = String.raw`
using System;
using System.IO;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
namespace SynkShortformLock {
public static class W {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateFileW(string name, uint access, uint share, IntPtr sa, uint disp, uint flags, IntPtr tmpl);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern uint GetFinalPathNameByHandleW(IntPtr h, StringBuilder buf, uint len, uint flags);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern uint GetFileAttributesW(string name);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct FD {
    public uint attr; public uint c1; public uint c2; public uint a1; public uint a2; public uint w1; public uint w2;
    public uint sizeHigh; public uint sizeLow; public uint reserved0; public uint reserved1;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string name;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)] public string alt; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr FindFirstFileW(string name, out FD data);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool FindClose(IntPtr h);
  // 0: 링크 아님(OneDrive 클라우드 등 다른 재파스 포함), 1: 심볼릭 링크 · 정션(마운트 지점), -1: 알 수 없음(막는다)
  static int LinkKind(string p) {
    if (string.IsNullOrEmpty(p)) return -1;
    string q = Long(p.Length > 3 ? p.TrimEnd('\\', '/') : p);
    uint a = GetFileAttributesW(q);
    if (a == 0xFFFFFFFF) return -1;
    if ((a & 0x400) == 0) return 0;
    FD fd;
    IntPtr f = FindFirstFileW(q, out fd);
    if (f == new IntPtr(-1)) return -1;
    FindClose(f);
    if ((fd.attr & 0x400) == 0) return -1;
    uint tag = fd.reserved0;
    if (tag == 0xA000000C || tag == 0xA0000003) return 1;
    return 0;
  }
  // 260자를 넘는 경로도 Win32 API가 받도록 \\?\ 꼴로 바꾼다(이미 그 꼴이면 그대로)
  static string Long(string p) {
    if (p.StartsWith(@"\\?\")) return p;
    if (p.StartsWith(@"\\")) return @"\\?\UNC\" + p.Substring(2);
    return @"\\?\" + p;
  }
  // 드라이브(C:) 또는 공유(\\server\share) 뿌리. 모르는 꼴이면 null
  static string RootOf(string p) {
    if (p.StartsWith(@"\\")) {
      int a = p.IndexOf('\\', 2);
      if (a < 0) return null;
      int b = p.IndexOf('\\', a + 1);
      return b < 0 ? p : p.Substring(0, b);
    }
    if (p.Length >= 2 && p[1] == ':' && (p.Length == 2 || p[2] == '\\')) return p.Substring(0, 2);
    return null;
  }
  // 경로 자신과 모든 조상(드라이브 · 공유 뿌리 제외) 가운데 링크 · 정션이 있거나 알 수 없으면 true.
  // Path.GetDirectoryName(260자 한도)을 쓰지 않고 문자열의 마지막 '\'로 조상을 나눈다
  static bool AnyLink(string start) {
    if (string.IsNullOrEmpty(start)) return true;
    string cur = start.Replace('/', '\\');
    if (cur.Length > 3) cur = cur.TrimEnd('\\');
    string root = RootOf(cur);
    if (root == null) return true;
    while (cur.Length > root.Length) {
      if (LinkKind(cur) != 0) return true;
      int i = cur.LastIndexOf('\\');
      if (i < root.Length) break;
      cur = cur.Substring(0, i);
    }
    return false;
  }
  [StructLayout(LayoutKind.Sequential)] struct BHFI {
    public uint attr; public uint c1; public uint c2; public uint a1; public uint a2; public uint w1; public uint w2;
    public uint vol; public uint sizeHigh; public uint sizeLow; public uint links; public uint idxHigh; public uint idxLow; }
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetFileInformationByHandle(IntPtr h, out BHFI info);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool WriteFile(IntPtr h, byte[] b, uint n, out uint w, IntPtr o);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool ReadFile(IntPtr h, byte[] b, uint n, out uint r, IntPtr o);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool FlushFileBuffers(IntPtr h);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetFilePointerEx(IntPtr h, long dist, IntPtr newPos, uint method);
  [StructLayout(LayoutKind.Sequential)] struct US { public ushort Length; public ushort MaximumLength; public IntPtr Buffer; }
  [StructLayout(LayoutKind.Sequential)] struct OA { public int Length; public IntPtr RootDirectory; public IntPtr ObjectName; public uint Attributes; public IntPtr SecurityDescriptor; public IntPtr SecurityQualityOfService; }
  [StructLayout(LayoutKind.Sequential)] struct IOSB { public IntPtr Status; public IntPtr Information; }
  [DllImport("ntdll.dll")] static extern int NtCreateFile(out IntPtr h, uint access, ref OA oa, out IOSB io, IntPtr alloc, uint attr, uint share, uint disp, uint opts, IntPtr ea, uint eaLen);

  static readonly Dictionary<int, IntPtr> handles = new Dictionary<int, IntPtr>();
  static int next = 1;
  static string B(string s) { return Convert.ToBase64String(Encoding.UTF8.GetBytes(s)); }
  static string U(string b) { return Encoding.UTF8.GetString(Convert.FromBase64String(b)); }
  static string Err(string code) { return "{\"ok\":false,\"code\":\"" + code + "\"}"; }
  static string Win32Code(int e) {
    if (e == 2 || e == 3) return "ENOENT"; if (e == 5) return "EACCES"; if (e == 32 || e == 33) return "EBUSY";
    if (e == 80 || e == 183) return "EEXIST"; if (e == 19) return "EROFS"; if (e == 112 || e == 39) return "ENOSPC"; if (e == 267) return "ENOTDIR"; return "EIO";
  }
  static string NtCode(int s) {
    uint u = unchecked((uint)s);
    if (u == 0xC0000035) return "EEXIST"; if (u == 0xC0000022) return "EACCES"; if (u == 0xC00000A2) return "EROFS";
    if (u == 0xC000007F) return "ENOSPC"; if (u == 0xC0000034 || u == 0xC000003A) return "ENOENT"; if (u == 0xC0000043) return "EBUSY";
    if (u == 0xC00000BA) return "EISDIR"; return "EIO";
  }
  static IntPtr H(string id) { IntPtr h; if (!handles.TryGetValue(int.Parse(id), out h)) throw new ArgumentException("handle"); return h; }
  static int Keep(IntPtr h) { int id = next++; handles[id] = h; return id; }
  static string StatJson(IntPtr h, out uint attr) {
    BHFI i; attr = 0;
    if (!GetFileInformationByHandle(h, out i)) return null;
    attr = i.attr;
    ulong ino = (((ulong)i.idxHigh) << 32) | i.idxLow;
    ulong size = (((ulong)i.sizeHigh) << 32) | i.sizeLow;
    return "\"dev\":\"" + i.vol.ToString() + "\",\"ino\":\"" + ino.ToString() + "\",\"size\":\"" + size.ToString() + "\",\"links\":" + i.links.ToString();
  }
  // 워커 본 고리: 준비 신호 뒤 한 줄에 요청 하나(「번호\t요청」), 같은 번호로 답한다. 입력이 닫히면 모든 핸들을 닫고 끝난다
  public static void Run() {
    var input = Console.In; var output = Console.Out;
    output.WriteLine("{\"ready\":true}"); output.Flush();
    while (true) {
      string line = input.ReadLine();
      if (line == null) { Handle("closeAll"); break; }
      int cut = line.IndexOf('\t');
      if (cut < 0) continue;
      string reply = Handle(line.Substring(cut + 1));
      output.WriteLine(line.Substring(0, cut) + "\t" + reply); output.Flush();
    }
  }
  public static string Handle(string line) {
    string[] p = line.Split('\t');
    try {
      switch (p[0]) {
        case "ping": return "{\"ok\":true}";
        case "openParent": {
          // 입력은 node가 path.resolve로 정규화한 절대 경로(. · .. 없음)다. \\?\ 꼴로 열어 260자를 넘어도 된다
          string dir = U(p[1]).Replace('/', '\\');
          if (dir.StartsWith(@"\\?\")) dir = dir.StartsWith(@"\\?\UNC\") ? @"\\" + dir.Substring(8) : dir.Substring(4);
          IntPtr h = CreateFileW(Long(dir), 0x1 | 0x100000, 1 | 2, IntPtr.Zero, 3, 0x02000000 | 0x00200000, IntPtr.Zero);
          if (h == new IntPtr(-1)) return Err(Win32Code(Marshal.GetLastWin32Error()));
          // 핸들을 연 뒤의 모든 경로 처리는 실패해도 핸들을 닫고 EIO로 끝낸다(새는 핸들 없음)
          try {
            uint attr; string st = StatJson(h, out attr);
            if (st == null) { CloseHandle(h); return Err("EIO"); }
            if ((attr & 0x10) == 0) { CloseHandle(h); return Err("ENOTDIR"); }
            var sb = new StringBuilder(32768);
            uint n = GetFinalPathNameByHandleW(h, sb, 32768, 0);
            if (n == 0 || n >= 32768) { CloseHandle(h); return Err("EIO"); }
            string fin = sb.ToString();
            string plain = fin.StartsWith(@"\\?\UNC\") ? @"\\" + fin.Substring(8) : fin.StartsWith(@"\\?\") ? fin.Substring(4) : fin;
            bool reparse = false;
            // 열린 폴더 자신이 재파스 지점이면 태그로 링크 · 정션인지 가린다(클라우드 폴더는 통과)
            if ((attr & 0x400) != 0 && LinkKind(dir) != 0) reparse = true;
            // 입력한 경로와 커널이 확정한 경로 둘 다의 모든 조상을 본다(속성을 못 읽으면 막는다)
            if (!reparse && AnyLink(dir)) reparse = true;
            if (!reparse && AnyLink(plain)) reparse = true;
            int id = Keep(h);
            return "{\"ok\":true,\"handle\":" + id + ",\"finalPath\":\"" + B(plain) + "\",\"reparse\":" + (reparse ? "true" : "false") + "," + st + "}";
          } catch (Exception) { CloseHandle(h); return Err("EIO"); }
        }
        case "create": {
          IntPtr parent = H(p[1]);
          string leaf = U(p[2]);
          if (leaf.Length == 0 || leaf.Length > 255 || leaf == "." || leaf == ".." || leaf.IndexOfAny(new char[] { '\\', '/', ':', '\0' }) >= 0) return Err("EINVAL");
          IntPtr buf = Marshal.StringToHGlobalUni(leaf);
          IntPtr us = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(US)));
          try {
            US name = new US(); name.Length = (ushort)(leaf.Length * 2); name.MaximumLength = (ushort)(leaf.Length * 2 + 2); name.Buffer = buf;
            Marshal.StructureToPtr(name, us, false);
            OA oa = new OA(); oa.Length = Marshal.SizeOf(typeof(OA)); oa.RootDirectory = parent; oa.ObjectName = us; oa.Attributes = 0x40;
            IntPtr h; IOSB io;
            int s = NtCreateFile(out h, 0xC0100000, ref oa, out io, IntPtr.Zero, 0x80, 1, 2, 0x40 | 0x200000 | 0x20, IntPtr.Zero, 0);
            if (s != 0) return "{\"ok\":false,\"code\":\"" + NtCode(s) + "\",\"status\":\"0x" + unchecked((uint)s).ToString("X8") + "\"}";
            return "{\"ok\":true,\"handle\":" + Keep(h) + "}";
          } finally { Marshal.FreeHGlobal(us); Marshal.FreeHGlobal(buf); }
        }
        case "fstat": {
          uint attr; string st = StatJson(H(p[1]), out attr);
          return st == null ? Err(Win32Code(Marshal.GetLastWin32Error())) : "{\"ok\":true," + st + "}";
        }
        case "writeFile": {
          IntPtr h = H(p[1]);
          string src = U(p[2]);
          byte[] chunk = new byte[65536];
          using (var fs = new FileStream(src, FileMode.Open, FileAccess.Read, FileShare.Read)) {
            int r;
            while ((r = fs.Read(chunk, 0, chunk.Length)) > 0) {
              uint w; int off = 0;
              while (off < r) {
                byte[] part = chunk; if (off > 0) { part = new byte[r - off]; Array.Copy(chunk, off, part, 0, r - off); }
                if (!WriteFile(h, part, (uint)(r - off), out w, IntPtr.Zero)) return Err(Win32Code(Marshal.GetLastWin32Error()));
                if (w == 0) return Err("EIO");
                off += (int)w;
              }
            }
          }
          if (!FlushFileBuffers(h)) return Err(Win32Code(Marshal.GetLastWin32Error()));
          return "{\"ok\":true}";
        }
        case "writeBytes": {
          IntPtr h = H(p[1]);
          byte[] data = Convert.FromBase64String(p[2]);
          int off = 0;
          while (off < data.Length) {
            int n = Math.Min(65536, data.Length - off);
            byte[] part = new byte[n]; Array.Copy(data, off, part, 0, n);
            uint w;
            if (!WriteFile(h, part, (uint)n, out w, IntPtr.Zero)) return Err(Win32Code(Marshal.GetLastWin32Error()));
            if (w == 0) return Err("EIO");
            off += (int)w;
          }
          if (!FlushFileBuffers(h)) return Err(Win32Code(Marshal.GetLastWin32Error()));
          return "{\"ok\":true}";
        }
        case "readSha": {
          IntPtr h = H(p[1]);
          if (!SetFilePointerEx(h, 0, IntPtr.Zero, 0)) return Err(Win32Code(Marshal.GetLastWin32Error()));
          byte[] chunk = new byte[65536];
          long total = 0;
          using (var sha = SHA256.Create()) {
            while (true) {
              uint r;
              if (!ReadFile(h, chunk, (uint)chunk.Length, out r, IntPtr.Zero)) return Err(Win32Code(Marshal.GetLastWin32Error()));
              if (r == 0) break;
              sha.TransformBlock(chunk, 0, (int)r, null, 0);
              total += r;
            }
            sha.TransformFinalBlock(new byte[0], 0, 0);
            var hex = new StringBuilder(64);
            foreach (byte b in sha.Hash) hex.Append(b.ToString("x2"));
            return "{\"ok\":true,\"sha256\":\"" + hex.ToString() + "\",\"size\":\"" + total.ToString() + "\"}";
          }
        }
        case "close": {
          int id = int.Parse(p[1]); IntPtr h;
          if (handles.TryGetValue(id, out h)) { handles.Remove(id); CloseHandle(h); }
          return "{\"ok\":true}";
        }
        case "closeAll": {
          foreach (var kv in handles) CloseHandle(kv.Value);
          handles.Clear();
          return "{\"ok\":true}";
        }
      }
      return Err("EINVAL");
    } catch (Exception) { return Err("EIO"); }
  }
}
}`;

/* 명령 줄에는 짧은 부트스트랩만 싣는다. C# 원문은 워커가 시작하자마자 표준 입력 첫 줄(base64 UTF-8)에서 읽어 Add-Type 한다
   (CreateProcess 명령 줄 32,767자 한도와 C# 원문 길이가 무관하다) */
const PS_BOOTSTRAP = "$ErrorActionPreference='Stop';" +
  "$s=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadLine()));" +
  'Add-Type -TypeDefinition $s;[SynkShortformLock.W]::Run()';
const ENCODED_BOOTSTRAP = Buffer.from(PS_BOOTSTRAP, 'utf16le').toString('base64');
const WORKER_ARGS = Object.freeze(['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', ENCODED_BOOTSTRAP]);
const CSHARP_LINE = Buffer.from(CSHARP, 'utf8').toString('base64') + '\n';

const b64 = s => Buffer.from(String(s), 'utf8').toString('base64');
const unb64 = s => Buffer.from(String(s || ''), 'base64').toString('utf8');
/* 단일 파일명인지(경로 구분자 · .. · NUL · 드라이브 콜론 · 끝 점 · 공백 금지) */
function validLeaf(leaf) {
  return typeof leaf === 'string' && leaf.length > 0 && leaf.length <= 255 && leaf !== '.' && leaf !== '..' && !LEAF_BAD.test(leaf) && !/[.\s]$/u.test(leaf);
}
const unsupportedError = () => Object.assign(new Error('EXPORT_LOCK_UNSUPPORTED'), {code: 'EXPORT_LOCK_UNSUPPORTED'});
const EBADF = Object.freeze({ok: false, code: 'EBADF'});
const HANDLE = /^(\d+):(\d+)$/;

function createWinLock({platform = process.platform, systemRoot = null, hooks = {}, timeoutMs = 60000, opTimeoutMs = 30000, disposeTimeoutMs = 2000} = {}) {
  const supported = platform === 'win32';
  let child = null, ready = null, seq = 0;
  /* 워커 세대: 워커가 새로 뜰 때마다 1씩 오른다. 바깥 핸들은 「세대:워커 안 번호」라 죽은 워커의 핸들 번호가 새 워커의 다른 핸들에 닿지 않는다 */
  let workerGen = 0;
  const waiting = new Map(); // 요청 번호 -> { c: 그 요청을 받은 워커, fn }
  let createCount = 0;
  const openHandles = new Set();
  const failWaiting = (c, code) => { for (const [id, w] of [...waiting]) if (w.c === c) { waiting.delete(id); w.fn({ok: false, code}); } };
  /* 그 워커가 아직 지금 워커일 때만 자리를 비운다(새 워커를 지우지 않게) */
  const forget = c => {
    if (!c || child !== c) return;
    child = null; ready = null;
    openHandles.clear();
  };

  // Keep the public generation:local-id contract separate from process-wide
  // native tokens. No operation can borrow a token from another export.
  function releaseNative(c, id) {
    const token = c.tokens.get(id);
    if (!token) return EBADF;
    const reply = c.session.call({cmd: 'winlock_release', token});
    c.tokens.delete(id);
    return reply;
  }

  function stopNative(c) {
    forget(c);
    for (const id of c.tokens.keys()) releaseNative(c, id);
  }

  async function nativeOperation(c, op, args, limit) {
    if (c !== child) return EBADF;
    if (hooks.beforeSend?.({op}) === 'stall') {
      await new Promise(resolve => setTimeout(resolve, limit));
      stopNative(c);
      return {ok: false, code: 'ETIMEDOUT'};
    }
    if (op === 'ping') return {ok: true};
    const [id, data] = args;
    const token = c.tokens.get(id);
    if (op !== 'openParent' && !token) return EBADF;
    if (op === 'close') return releaseNative(c, id);
    const run = payload => c.session.callAsync(payload, {timeoutMs: limit});
    if (op === 'openParent' || op === 'create') {
      const request = op === 'create' ? {kind: 'create', token, leaf: data} : {kind: 'parent', path: id};
      const result = await run({cmd: 'winlock_acquire', ...request});
      if (!result.ok) return result;
      if (c !== child) {
        c.session.call({cmd: 'winlock_release', token: result.token});
        return EBADF;
      }
      const handle = String(++c.next);
      c.tokens.set(handle, result.token);
      return {...result, handle};
    }
    if (op === 'fstat') return run({cmd: 'winlock_stat', token});
    if (op === 'readSha') return run({cmd: 'winlock_read', token});
    if (op === 'writeFile') return run({cmd: 'winlock_write', token, path: data});
    if (op === 'writeBytes') {
      // Bound each input below the addon's JSON limit. Flush only after the last chunk.
      const chunk = 96 * 1024;
      for (let offset = 0; ; offset += chunk) {
        if (c !== child) return EBADF;
        const more = offset + chunk < data.length;
        const bytes = data.toString('base64', offset, offset + chunk);
        const result = await run({cmd: 'winlock_write', token, bytes, more});
        if (!more || !result.ok) return result;
      }
    }
    return {ok: false, code: 'EINVAL'};
  }

  function start() {
    if (ready) return ready;
    const session = nativeSession({platform});
    if (session) {
      workerGen += 1;
      child = {session, tokens: new Map(), next: 0, tail: Promise.resolve()};
      ready = Promise.resolve();
      return ready;
    }
    const root = systemRoot || process.env.SystemRoot || 'C:\\Windows';
    const exe = path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const env = {SystemRoot: root, windir: root, TEMP: os.tmpdir(), TMP: os.tmpdir()};
    let c;
    try {
      c = spawn(exe, WORKER_ARGS, {env, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']});
    } catch { return Promise.reject(unsupportedError()); }
    child = c;
    workerGen += 1;
    const p = new Promise((resolve, reject) => {
      let started = false, buf = '';
      const timer = setTimeout(() => { if (!started) { forget(c); try { c.kill(); } catch { /* 무시 */ } reject(unsupportedError()); } }, timeoutMs);
      // 죽은 워커에 쓰다 난 EPIPE가 처리되지 않은 예외가 되지 않게 한다
      c.stdin.on('error', () => {});
      c.stdout.setEncoding('utf8');
      c.stdout.on('data', chunk => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, '');
          buf = buf.slice(i + 1);
          if (!started) { if (line.includes('"ready":true')) { started = true; clearTimeout(timer); resolve(); } continue; }
          const tab = line.indexOf('\t');
          const id = Number(line.slice(0, tab));
          const w = waiting.get(id);
          if (!w || w.c !== c) continue;
          waiting.delete(id);
          let v;
          try { v = JSON.parse(line.slice(tab + 1)); } catch { v = {ok: false, code: 'EIO'}; }
          w.fn(v);
        }
      });
      c.stderr.on('data', () => {});
      // 띄우기 실패 · 파이프 오류: 바로 지금 워커 자리에서 빼 다음 요청이 새 워커를 띄우게 한다
      c.on('error', () => {
        clearTimeout(timer);
        forget(c);
        failWaiting(c, 'EIO');
        if (!started) reject(unsupportedError());
      });
      c.on('exit', () => {
        clearTimeout(timer);
        forget(c);
        failWaiting(c, 'EIO');
        if (!started) reject(unsupportedError());
      });
      // 첫 줄: C# 원문(base64). 워커는 이것을 읽어 Add-Type 한 뒤 준비 신호를 보낸다
      try { c.stdin.write(CSHARP_LINE); } catch { /* 'error' · 'exit'가 처리한다 */ }
    });
    ready = p;
    return p;
  }
  /* 요청 하나를 워커 c에 보낸다. 제한 시간 안에 답이 없으면 그 워커를 끝내고(핸들도 함께 닫힌다) ETIMEDOUT */
  function sendTo(c, opts, op, args) {
    const limit = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : opTimeoutMs;
    if (c.session) {
      // Preserve the old single-writer ordering, including close after write.
      const job = c.tail.then(() => nativeOperation(c, op, args, limit)).catch(error => {
        stopNative(c);
        if (c.session.required) throw error;
        return {ok: false, code: error.code === 'timeout' ? 'ETIMEDOUT' : 'EIO'};
      });
      c.tail = job.catch(() => {});
      return job;
    }
    // Only the line-based PowerShell protocol needs text escaping.
    if (op === 'openParent') args[0] = b64(args[0]);
    if (op === 'create' || op === 'writeFile') args[1] = b64(args[1]);
    if (op === 'writeBytes') args[1] = args[1].toString('base64');
    return new Promise(resolve => {
      const id = ++seq;
      const timer = setTimeout(() => {
        if (!waiting.has(id)) return;
        waiting.delete(id);
        resolve({ok: false, code: 'ETIMEDOUT'});
        if (opts.killOnTimeout !== false) {
          // 멈춘 워커는 바로 지금 워커 자리에서 빼 다음 요청이 새 워커(새 세대)로 가게 한다
          forget(c);
          failWaiting(c, 'EIO');
          try { c.kill(); } catch { /* 무시 */ }
        }
      }, limit);
      if (typeof timer.unref === 'function') timer.unref();
      waiting.set(id, {c, fn: v => { clearTimeout(timer); resolve(v); }});
      // 시험용: 'stall'이면 워커에 보내지 않아 멈춘 워커를 흉내 낸다
      if (typeof hooks.beforeSend === 'function' && hooks.beforeSend({op}) === 'stall') return;
      try { c.stdin.write(id + '\t' + [op, ...args].join('\t') + '\n'); } catch { clearTimeout(timer); waiting.delete(id); resolve({ok: false, code: 'EIO'}); }
    });
  }
  /* 돌려주는 값: { v: 답, c: 보낸 워커, gen: 그 워커의 세대 } */
  async function call(opts, op, ...args) {
    if (!supported) return {v: UNSUPPORTED, c: null, gen: 0};
    try { await start(); } catch (error) {
      if (process.env.SYNK_DESKTOP_NATIVE === 'require') throw error;
      return {v: UNSUPPORTED, c: null, gen: 0};
    }
    if (!child) return {v: {ok: false, code: 'EIO'}, c: null, gen: 0};
    const c = child, gen = workerGen;
    return {v: await sendTo(c, opts, op, args), c, gen};
  }
  const send = async (op, ...args) => (await call({}, op, ...args)).v;
  /* 핸들 요청: 지금 세대의 핸들만 지금 워커로 보낸다. 다른 세대(죽은 워커) · 모양 불량이면 새 워커를 띄우지 않고 EBADF */
  async function callHandle(op, handle, ...args) {
    const m = HANDLE.exec(String(handle));
    if (!supported) return {v: UNSUPPORTED, c: null, gen: 0};
    if (!m || !child || !ready || Number(m[1]) !== workerGen) return {v: EBADF, c: null, gen: 0};
    const c = child, gen = workerGen;
    return {v: await sendTo(c, {}, op, [m[2], ...args]), c, gen};
  }
  const sendHandle = async (op, handle, ...args) => (await callHandle(op, handle, ...args)).v;

  return {
    supported,
    platform,
    workerGeneration: () => workerGen,
    async probe() { if (!supported) return UNSUPPORTED; const r = await send('ping'); return r.ok ? {ok: true} : UNSUPPORTED; },
    /* 부모 폴더 핸들을 연다. finalPath는 커널이 확정한 실제 경로, reparse는 폴더 자신이나 조상이 링크 · 정션인지 */
    async openParent(dirPath) {
      if (!supported) return UNSUPPORTED;
      if (typeof dirPath !== 'string' || !path.isAbsolute(dirPath) || /\u0000/.test(dirPath)) return {ok: false, code: 'EINVAL'};
      const {v: r, c, gen} = await call({}, 'openParent', path.resolve(dirPath));
      if (!r.ok) return r;
      // 답을 받는 사이 워커가 바뀌었으면(죽음 · 시간 초과) 그 핸들은 이미 닫혔다
      if (child !== c) return {ok: false, code: 'EIO'};
      const handle = `${gen}:${r.handle}`;
      openHandles.add(handle);
      const out = {ok: true, handle, finalPath: c.session ? r.finalPath : unb64(r.finalPath), reparse: r.reparse === true, dev: r.dev, ino: r.ino};
      if (typeof hooks.afterOpenParent === 'function') await hooks.afterOpenParent(out);
      return out;
    },
    /* hParent 안에 단일 파일명 하나를 FILE_CREATE로 만든다(이미 있으면 EEXIST, 덮어쓰지 않는다) */
    async createRelative(parentHandle, leafName) {
      if (!supported) return UNSUPPORTED;
      if (!validLeaf(leafName)) return {ok: false, code: 'EINVAL'};
      const nth = ++createCount;
      if (typeof hooks.beforeCreate === 'function') {
        const injected = await hooks.beforeCreate({nth, leaf: leafName});
        if (typeof injected === 'string') return {ok: false, code: injected};
      }
      const {v: r, c, gen} = await callHandle('create', parentHandle, leafName);
      if (r.ok && child !== c) return {ok: false, code: 'EIO'};
      const handle = r.ok ? `${gen}:${r.handle}` : null;
      if (r.ok) openHandles.add(handle);
      if (r.ok && typeof hooks.afterCreate === 'function') await hooks.afterCreate({nth, leaf: leafName, handle});
      return r.ok ? {ok: true, handle} : {ok: false, code: r.code || 'EIO', ...(r.status ? {status: r.status} : {})};
    },
    async fstat(handle) {
      const r = await sendHandle('fstat', handle);
      return r.ok ? {ok: true, dev: r.dev, ino: r.ino, size: Number(r.size)} : r;
    },
    async writeFromFileAndSync(handle, stageFilePath) {
      if (typeof hooks.beforeWrite === 'function') { const c = await hooks.beforeWrite({handle, kind: 'file'}); if (typeof c === 'string') return {ok: false, code: c}; }
      return sendHandle('writeFile', handle, stageFilePath);
    },
    async writeBytesAndSync(handle, buffer) {
      if (typeof hooks.beforeWrite === 'function') { const c = await hooks.beforeWrite({handle, kind: 'bytes'}); if (typeof c === 'string') return {ok: false, code: c}; }
      return sendHandle('writeBytes', handle, Buffer.from(buffer));
    },
    async readSha256AndSize(handle) {
      const r = await sendHandle('readSha', handle);
      return r.ok ? {ok: true, sha256: r.sha256, size: Number(r.size)} : r;
    },
    /* 닫기: 이미 닫혔거나 다른 세대(죽은 워커)의 핸들이면 새 워커에 보내지 않고 조용히 끝낸다 */
    async close(handle) {
      if (!supported) return UNSUPPORTED;
      if (!openHandles.has(handle)) return {ok: true};
      openHandles.delete(handle);
      const r = await sendHandle('close', handle);
      return r.code === 'EBADF' ? {ok: true} : r;
    },
    openCount: () => openHandles.size,
    async dispose() {
      if (!child) return;
      const c = child;
      if (c.session) {
        // Detach this generation before waiting. A pending acquisition then
        // returns its own token, and queued operations cannot use old handles.
        forget(c);
        let timer;
        try {
          await Promise.race([c.tail, new Promise(resolve => { timer = setTimeout(resolve, disposeTimeoutMs); })]);
        } finally {
          clearTimeout(timer);
          stopNative(c);
        }
        return;
      }
      const gone = () => c.exitCode !== null || c.signalCode !== null;
      if (gone()) { forget(c); return; }
      try { await sendTo(c, {timeoutMs: disposeTimeoutMs, killOnTimeout: false}, 'closeAll', []); } catch { /* 무시 */ }
      openHandles.clear();
      if (!gone()) {
        await new Promise(resolve => {
          let timer = null, settled = false;
          const done = () => { if (settled) return; settled = true; if (timer) { clearTimeout(timer); timer = null; } resolve(); };
          c.once('exit', done);
          // 제때 끝나지 않으면 끝내고, 실제로 끝나기(exit)를 짧게 더 기다린다
          timer = setTimeout(() => {
            timer = null;
            try { c.kill(); } catch { /* 무시 */ }
            const extra = setTimeout(done, 500);
            if (typeof extra.unref === 'function') extra.unref();
          }, disposeTimeoutMs);
          if (typeof timer.unref === 'function') timer.unref();
          try { c.stdin.end(); } catch { try { c.kill(); } catch { /* 무시 */ } }
        });
      }
      forget(c);
    },
  };
}

module.exports = {createWinLock, validLeaf, UNSUPPORTED, PS_BOOTSTRAP, WORKER_ARGS};
