using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.Serialization;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using Microsoft.Win32;

namespace Synk.SignalInstaller
{
    // Semantic phase is independent of translated display copy.
    public enum InstallStage { Preparing, Installing, Verifying, WaitingForApp, BackingUp, Restoring, Stopping, AutomaticPreparation }
    public sealed class InstallProgress
    {
        public readonly InstallStage Stage;
        public readonly string Title;
        public readonly string Detail;
        public readonly int? Percentage;
        public InstallProgress(InstallStage stage, string title, string detail, int? percentage)
        { Stage=stage; Title=title; Detail=detail; Percentage=percentage; }
    }

    [DataContract]
    public sealed class InstallFile
    {
        [DataMember(Name="path")] public string Path;
        [DataMember(Name="sha256")] public string SHA256;
        [DataMember(Name="bytes")] public long Bytes;
    }
    [DataContract]
    public sealed class InstallSpec
    {
        [DataMember(Name="appId")] public string AppId;
        [DataMember(Name="version")] public string Version;
        [DataMember(Name="guid")] public string Guid;
        [DataMember(Name="installDirectory")] public string InstallDirectory;
        [DataMember(Name="executableName")] public string ExecutableName;
        [DataMember(Name="shortcutName")] public string ShortcutName;
        [DataMember(Name="backendSHA256")] public string BackendSHA256;
        [DataMember(Name="backendBytes")] public long BackendBytes;
        [DataMember(Name="minFreeBytes")] public long MinFreeBytes;
        [DataMember(Name="files")] public List<InstallFile> Files;
        // 설치 창이 그릴 제품(platform·world·messenger)과 안내 문구에 쓰는 짧은 이름. 없으면 플랫폼·「SYNK」.
        [DataMember(Name="product")] public string Product;
        [DataMember(Name="shortName")] public string ShortName;
    }

    public sealed partial class InstallerEngine
    {
        readonly InstallSpec spec;
        readonly Func<Stream> backendFactory;
        string verifiedDirectory;
        string RegistryKey { get { return @"Software\" + spec.Guid; } }
        string UninstallKey { get { return @"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + spec.Guid; } }
        string Short { get { return String.IsNullOrWhiteSpace(spec.ShortName) ? "SYNK" : spec.ShortName.Trim(); } }

        public InstallerEngine(InstallSpec spec, Func<Stream> backendFactory)
        {
            this.spec = spec;
            this.backendFactory = backendFactory;
            System.Guid parsed;
            if (spec == null || !System.Guid.TryParse(spec.Guid, out parsed) || spec.Files == null || spec.Files.Count == 0 ||
                String.IsNullOrEmpty(spec.ExecutableName) || System.IO.Path.GetFileName(spec.ExecutableName) != spec.ExecutableName)
                throw new InvalidOperationException("설치 정보가 맞지 않아요. 설치 파일을 다시 받아 주세요.");
        }

        string ReadRegistry(RegistryHive hive, string key, string value)
        {
            using (RegistryKey root = Microsoft.Win32.RegistryKey.OpenBaseKey(hive, RegistryView.Registry64))
            using (RegistryKey item = root.OpenSubKey(key))
                return item == null ? null : item.GetValue(value) as string;
        }

        string ResolveDirectory()
        {
            string registered = ReadRegistry(RegistryHive.CurrentUser, RegistryKey, "InstallLocation");
            if (String.IsNullOrWhiteSpace(registered)) registered = spec.InstallDirectory;
            if (String.IsNullOrWhiteSpace(registered)) throw new InvalidOperationException("설치 위치를 확인하지 못했어요.");
            return System.IO.Path.GetFullPath(Environment.ExpandEnvironmentVariables(registered)).TrimEnd('\\');
        }

        internal static void RejectReparsePoints(string path)
        {
            DirectoryInfo directory = new DirectoryInfo(path);
            while (directory != null)
            {
                if (directory.Exists && (directory.Attributes & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("바로가기로 연결된 폴더에는 설치할 수 없어요. 일반 폴더를 골라 주세요.");
                directory = directory.Parent;
            }
        }

        public static string CreatePrivateCache()
        {
            string parent = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SYNK", "Installer", "Cache");
            RejectReparsePoints(parent);
            Directory.CreateDirectory(parent);
            string directory = System.IO.Path.Combine(parent, System.Guid.NewGuid().ToString("N"));
            DirectorySecurity security = new DirectorySecurity();
            security.SetAccessRuleProtection(true, false);
            security.AddAccessRule(new FileSystemAccessRule(WindowsIdentity.GetCurrent().User, FileSystemRights.FullControl,
                InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
            Directory.CreateDirectory(directory, security);
            return directory;
        }

        // The app is installed per Windows account, so only copies running in this
        // installer's own Windows session can hold this account's files. Another
        // account's SYNK (or any process it names alike) must neither refuse this
        // account's install nor wedge its update. A process whose session cannot be
        // read is counted as ours: refusing is always safer than replacing files
        // under an open app.
        internal static int CurrentSessionId()
        {
            using (Process self = Process.GetCurrentProcess()) return self.SessionId;
        }
        internal List<Process> ApplicationProcessesInSession(int sessionId)
        {
            var mine = new List<Process>();
            foreach (Process process in Process.GetProcessesByName(System.IO.Path.GetFileNameWithoutExtension(spec.ExecutableName)))
            {
                bool ours;
                try { ours = process.SessionId == sessionId; } catch (Exception) { ours = true; }
                if (ours) mine.Add(process); else process.Dispose();
            }
            return mine;
        }
        internal int ApplicationProcessCount()
        {
            List<Process> running = ApplicationProcessesInSession(CurrentSessionId());
            foreach (Process process in running) process.Dispose();
            return running.Count;
        }

        public string Preflight()
        {
            CheckPendingTransaction();
            if (!Environment.Is64BitOperatingSystem) throw FailureKind.Tag(new InvalidOperationException("64비트 Windows에서만 설치할 수 있어요."), FailureKind.NotX64);
            if (ApplicationProcessCount() != 0) throw FailureKind.Tag(new InvalidOperationException(Short + "가 켜져 있어요.\n작업을 저장하고 " + Short + "를 닫은 뒤 다시 설치해 주세요."), FailureKind.AppRunning);
            if (!String.IsNullOrWhiteSpace(ReadRegistry(RegistryHive.LocalMachine, RegistryKey, "InstallLocation")) ||
                !String.IsNullOrWhiteSpace(ReadRegistry(RegistryHive.LocalMachine, UninstallKey, "UninstallString")))
                throw FailureKind.Tag(new InvalidOperationException("모든 Windows 계정용 " + Short + "가 이미 설치돼 있어요. 그 설치를 지운 뒤 지금 계정용으로 설치해 주세요."), FailureKind.AllUsers);
            Version existing, incoming;
            string current = ReadRegistry(RegistryHive.CurrentUser, UninstallKey, "DisplayVersion");
            if (Version.TryParse(current, out existing) && Version.TryParse(spec.Version, out incoming) && existing > incoming)
                throw FailureKind.Tag(new InvalidOperationException("이미 더 새 버전이 설치돼 있어요. synk.im에서 최신 설치 파일을 받아 주세요."), FailureKind.Newer);
            string directory = ResolveDirectory();
            RejectReparsePoints(directory);
            foreach (InstallFile item in spec.Files)
            {
                if (String.IsNullOrWhiteSpace(item.Path) || System.IO.Path.IsPathRooted(item.Path) ||
                    !System.IO.Path.GetFullPath(System.IO.Path.Combine(directory, item.Path.Replace('/', '\\'))).StartsWith(directory + "\\", StringComparison.OrdinalIgnoreCase))
                    throw new IOException("설치 파일 경로가 맞지 않아요.");
            }
            string root = System.IO.Path.GetPathRoot(directory);
            if (String.Equals(root.TrimEnd('\\'), directory, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("설치 위치가 맞지 않아요.");
            long required = spec.MinFreeBytes > 0 ? spec.MinFreeBytes : 3L * 1024 * 1024 * 1024;
            foreach (string drive in new HashSet<string>(new [] { root, System.IO.Path.GetPathRoot(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)), System.IO.Path.GetPathRoot(System.IO.Path.GetTempPath()) }, StringComparer.OrdinalIgnoreCase))
                if (new DriveInfo(drive).AvailableFreeSpace < required)
                    throw FailureKind.Tag(new IOException("설치할 공간이 모자라요. 드라이브에서 약 " + Math.Ceiling(required / (1024.0 * 1024 * 1024)).ToString("0", System.Globalization.CultureInfo.InvariantCulture) + " GB를 비워 주세요."), FailureKind.Space);
            return directory;
        }

        public static string HashFile(string file)
        {
            using (FileStream input = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read))
            using (SHA256 sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").ToLowerInvariant();
        }

        /// <summary>
        /// 다 쓴 옆 파일을 제자리에 바꿔 끼운다(대상이 없으면 그냥 옮긴다). 백신 검사나 폴더를 지켜보는 프로그램이 막 쓴 파일을 잠깐 쥐면
        /// 바꿔 끼우기가 실패한다(2026-12-04 설치기 시험, CPU가 바쁜 PC에서 `File.Replace`가 1175 · 32로 실패했다).
        /// 그런 잠깐의 실패만 짧게 다시 한다. 바꿔 끼우기는 이름 바꾸기 한 번이라 어느 순간에 꺼져도 대상 이름에는 앞 파일이나 새 파일 가운데 하나가
        /// 온전히 남는다(`File.Replace`는 백업 없이 1176 · 1177로 실패하면 대상 이름을 비운 채 끝나 쓰지 않는다). POSIX 방식 덮어쓰기라 앱(Node)이
        /// 대상을 FILE_SHARE_DELETE로 열어 읽는 중에도 바꾼다(`MoveFileEx`는 그때 접근 거부로 실패한다). 그 방식을 못 쓰는 드라이브에서만 `MoveFileEx`로 한다
        /// </summary>
        internal static void ReplaceWith(string temporary, string destination)
        {
            RetryWhileHeld(delegate
            {
                int code = RenameReplacing(temporary, destination);
                if (code == 1 || code == 50 || code == 87) code = MoveFileEx(temporary, destination, MoveFileReplaceExisting | MoveFileWriteThrough) ? 0 : Marshal.GetLastWin32Error();
                if (code == 0) return;
                string message = new System.ComponentModel.Win32Exception(code).Message + " (" + destination + ")";
                if (code == 5) throw new UnauthorizedAccessException(message);
                throw new IOException(message, unchecked((int)0x80070000) | code);
            });
        }
        /// <summary>옆 파일을 대상 이름으로 바꾼다(FileRenameInfoEx, 덮어쓰기 · POSIX 방식). 성공이면 0, 아니면 Win32 오류 번호</summary>
        static int RenameReplacing(string temporary, string destination)
        {
            using (Microsoft.Win32.SafeHandles.SafeFileHandle handle = CreateFile(temporary, AccessDelete | AccessSynchronize, ShareAll, IntPtr.Zero, OpenExisting, 0, IntPtr.Zero))
            {
                if (handle.IsInvalid) return Marshal.GetLastWin32Error();
                byte[] name = System.Text.Encoding.Unicode.GetBytes(Path.GetFullPath(destination));
                // FILE_RENAME_INFO: 깃발(4바이트, 64비트에서는 뒤에 4바이트 채움) · 뿌리 폴더 핸들 · 이름 길이(4바이트) · 이름
                int nameAt = 2 * IntPtr.Size + 4, size = nameAt + name.Length + 2;
                IntPtr buffer = Marshal.AllocHGlobal(size);
                try
                {
                    for (int i = 0; i < size; i++) Marshal.WriteByte(buffer, i, 0);
                    Marshal.WriteInt32(buffer, 0, RenameReplaceIfExists | RenamePosixSemantics);
                    Marshal.WriteInt32(buffer, 2 * IntPtr.Size, name.Length);
                    Marshal.Copy(name, 0, buffer + nameAt, name.Length);
                    return SetFileInformationByHandle(handle, FileRenameInfoEx, buffer, size) ? 0 : Marshal.GetLastWin32Error();
                }
                finally { Marshal.FreeHGlobal(buffer); }
            }
        }
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool MoveFileEx(string existing, string replacement, int flags);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool SetFileInformationByHandle(Microsoft.Win32.SafeHandles.SafeFileHandle file, int kind, IntPtr information, int size);
        const int MoveFileReplaceExisting = 1, MoveFileWriteThrough = 8, FileRenameInfoEx = 22, RenameReplaceIfExists = 1, RenamePosixSemantics = 2;
        const uint AccessDelete = 0x00010000, AccessSynchronize = 0x00100000, ShareAll = 7, OpenExisting = 3;

        /// <summary>
        /// 다른 프로그램이 파일을 잠깐 쥐어 난 실패(공유 위반 32, 잠금 위반 33, 접근 거부)만 0.05초부터 늘려 가며 모두 여섯 번까지(기다림 합 0.75초) 다시 한다.
        /// 그 밖의 실패와 마지막 실패는 그대로 던진다. 같은 일을 다시 해도 결과가 같은 동작에만 쓴다.
        /// 대상을 누가 FILE_SHARE_DELETE 없이 열고 있으면 이름 바꾸기는 공유 위반이나 접근 거부로 실패하므로 둘 다 다시 한다
        /// </summary>
        internal static void RetryWhileHeld(Action action)
        {
            for (int attempt = 1; ; attempt++)
            {
                try { action(); return; }
                catch (IOException error) { if (attempt >= HeldAttempts || !Held(error)) throw; }
                catch (UnauthorizedAccessException) { if (attempt >= HeldAttempts) throw; }
                System.Threading.Thread.Sleep(50 * attempt);
            }
        }
        const int HeldAttempts = 6;
        static bool Held(IOException error)
        {
            int result = error.HResult;
            if ((result & unchecked((int)0xFFFF0000)) != unchecked((int)0x80070000)) return false;
            int code = result & 0xFFFF;
            return code == 32 || code == 33;
        }

        string InstallPayload(Action<InstallProgress> progress) { return InstallPayload(progress,BackendProcess.DeadlineMilliseconds); }
        internal string InstallPayload(Action<InstallProgress> progress,int deadline)
        {
            Preflight();
            string cache = CreatePrivateCache();
            try
            {
                string backend = System.IO.Path.Combine(cache, "setup.exe");
                progress(new InstallProgress(InstallStage.Preparing, "설치를 준비해요", "설치 파일을 확인하고 있어요.", 0));
                using (Stream source = backendFactory())
                using (FileStream target = new FileStream(backend, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    if (source == null) throw FailureKind.Tag(new IOException("설치 파일이 없어요. synk.im에서 다시 받아 주세요."), FailureKind.Damaged);
                    byte[] buffer = new byte[1024*1024];
                    long written = 0;
                    int count, last = -1;
                    while ((count = source.Read(buffer, 0, buffer.Length)) != 0)
                    {
                        target.Write(buffer, 0, count);
                        written += count;
                        int percent = (int)(written * 100 / Math.Max(1, spec.BackendBytes));
                        if (percent != last) { last = percent; progress(new InstallProgress(InstallStage.Preparing, "설치를 준비해요", "설치 파일을 준비하고 있어요.", Math.Min(100, percent))); }
                    }
                }
                // Keep a no-write/no-delete handle until the verified child has exited.
                using (FileStream held = new FileStream(backend, FileMode.Open, FileAccess.Read, FileShare.Read))
                {
                    if (held.Length != spec.BackendBytes || !String.Equals(HashFile(backend), spec.BackendSHA256, StringComparison.OrdinalIgnoreCase))
                        throw FailureKind.Tag(new IOException("설치 파일이 온전하지 않아요. synk.im에서 다시 받아 주세요."), FailureKind.Damaged);
                    Preflight();
                    progress(new InstallProgress(InstallStage.Installing, Short + "를 설치해요", "잠시만 기다려 주세요. 설치하는 동안에는 창을 닫을 수 없어요.", null));
                    int exitCode=BackendProcess.Run(backend,cache,deadline,delegate { progress(new InstallProgress(InstallStage.Stopping, "설치를 멈춰요","설치 제한 시간을 넘겼어요. 설치를 멈춘 뒤 이전 상태를 확인해요.",null)); });
                    if (exitCode == 20) throw FailureKind.Tag(new InvalidOperationException(Short + "가 켜져 있거나, 켜져 있는지 확인하지 못했어요. " + Short + "를 닫고 다시 해 주세요."), FailureKind.AppRunning);
                    if (exitCode != 0) throw new IOException("설치를 마치지 못했어요. 다시 해 주세요. (코드 " + exitCode + ")");
                }
                return VerifyInstalled(progress);
            }
            finally
            {
                // Only this invocation's random, private extraction directory is removed.
                try { Directory.Delete(cache, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
            }
        }

        public string VerifyInstalled() { return VerifyInstalled(delegate(InstallProgress progress) { }); }
        string VerifyInstalled(Action<InstallProgress> progress)
        {
            string directory = CheckInstalled(spec.Version, spec.Files, progress);
            verifiedDirectory = directory;
            return directory;
        }
        /// <summary>설치 폴더가 그 판(판 번호와 파일 목록)으로 온전히 깔렸는지 본다. 이 설치기의 판뿐 아니라, 꺼진 설치기가 남긴 거래의 목표 판을 가릴 때도 쓴다</summary>
        string CheckInstalled(string version, IList<InstallFile> files, Action<InstallProgress> progress)
        {
            string directory = ResolveDirectory();
            RejectReparsePoints(directory);
            if (String.IsNullOrWhiteSpace(ReadRegistry(RegistryHive.CurrentUser, RegistryKey, "InstallLocation")) ||
                ReadRegistry(RegistryHive.CurrentUser, UninstallKey, "DisplayVersion") != version)
                throw new IOException("설치 등록을 확인하지 못했어요. 다시 설치해 주세요.");
            int done = 0;
            foreach (InstallFile item in files)
            {
                string file = System.IO.Path.GetFullPath(System.IO.Path.Combine(directory, item.Path.Replace('/', '\\')));
                if (!file.StartsWith(directory + "\\", StringComparison.OrdinalIgnoreCase)) throw new IOException("설치 파일 경로가 맞지 않아요.");
                FileInfo info = new FileInfo(file);
                if (!info.Exists || (info.Attributes & FileAttributes.ReparsePoint) != 0 || info.Length != item.Bytes ||
                    !String.Equals(HashFile(file), item.SHA256, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("설치된 파일을 확인하지 못했어요: " + item.Path + ". 다시 설치해 주세요.");
                progress(new InstallProgress(InstallStage.Verifying, "설치를 확인해요", Short + "를 열기 전에 설치된 파일을 확인해요.", ++done * 100 / files.Count));
            }
            string uninstall = ReadRegistry(RegistryHive.CurrentUser, UninstallKey, "UninstallString");
            string uninstallFile = null;
            if (!String.IsNullOrWhiteSpace(uninstall) && uninstall.StartsWith("\""))
            {
                int closing = uninstall.IndexOf('"', 1);
                if (closing > 1) uninstallFile = uninstall.Substring(1, closing - 1);
            }
            if (uninstallFile == null || !uninstallFile.StartsWith(directory + "\\", StringComparison.OrdinalIgnoreCase) || !File.Exists(uninstallFile))
                throw new IOException("제거 프로그램을 확인하지 못했어요. 다시 설치해 주세요.");
            string shortcut = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), spec.ShortcutName + ".lnk");
            if (File.Exists(shortcut)) VerifyShortcut(shortcut, System.IO.Path.Combine(directory, spec.ExecutableName));
            return directory;
        }

        static void VerifyShortcut(string shortcut, string expected)
        {
            object shell = null, link = null;
            try
            {
                shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                link = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { shortcut });
                string target = (string)link.GetType().InvokeMember("TargetPath", BindingFlags.GetProperty, null, link, null);
                if (!String.Equals(target, expected, StringComparison.OrdinalIgnoreCase)) throw new IOException("바로가기를 확인하지 못했어요. 다시 설치해 주세요.");
            }
            finally
            {
                if (link != null) Marshal.FinalReleaseComObject(link);
                if (shell != null) Marshal.FinalReleaseComObject(shell);
            }
        }

        /// <summary>설치된 앱 실행 파일의 경로(새 앱의 창을 기다릴 때 쓴다)</summary>
        public string InstalledExecutable() { return System.IO.Path.Combine(verifiedDirectory ?? ResolveDirectory(), spec.ExecutableName); }

        public void Launch()
        {
            if (verifiedDirectory == null) throw new InvalidOperationException("설치 완료 후 " + Short + "를 열 수 있어요.");
            string executable = System.IO.Path.Combine(verifiedDirectory, spec.ExecutableName);
            InstallFile expected = spec.Files.Find(delegate(InstallFile item) { return String.Equals(item.Path, spec.ExecutableName, StringComparison.OrdinalIgnoreCase); });
            if (expected == null || !String.Equals(HashFile(executable), expected.SHA256, StringComparison.OrdinalIgnoreCase))
                throw new IOException(Short + " 실행 파일을 확인하지 못했어요. 다시 설치해 주세요.");
            Process.Start(new ProcessStartInfo(executable) { WorkingDirectory = verifiedDirectory, UseShellExecute = true });
        }
    }
}
