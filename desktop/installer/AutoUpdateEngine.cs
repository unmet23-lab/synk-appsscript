using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace Synk.SignalInstaller
{
    [DataContract]
    internal sealed class InstalledIdentity
    {
        [DataMember(Name="clientId")] public string ClientId;
        [DataMember(Name="mode")] public string Mode;
        [DataMember(Name="appId")] public string AppId;
        [DataMember(Name="version")] public string Version;
        [DataMember(Name="platform")] public string Platform;
        [DataMember(Name="arch")] public string Arch;
    }

    public sealed class AutomaticUpdateSession : IDisposable
    {
        internal Process Parent;
        internal string Directory, Version, ExecutableSHA256, AsarSHA256, Nonce, InstallerSHA256;
        internal InstallerEngine StartupOwner;
        internal SafeProcessHandle PinnedParent;
        internal int Used;
        internal long InstalledHashMilliseconds;
        [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(SafeProcessHandle handle, uint milliseconds);
        [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(SafeProcessHandle handle, out uint code);
        internal void ConfirmParentForReady()
        {
            const uint waitTimeout = 258;
            if (PinnedParent == null || PinnedParent.IsClosed || PinnedParent.IsInvalid || WaitForSingleObject(PinnedParent, 0) != waitTimeout)
                throw new InvalidOperationException("업데이트를 요청한 앱을 확인하지 못했어요.");
        }
        internal bool ParentExitedNormally(int milliseconds)
        {
            uint code;
            return milliseconds >= 0 && milliseconds <= 60000 && WaitForSingleObject(PinnedParent, (uint)milliseconds) == 0 &&
                GetExitCodeProcess(PinnedParent, out code) && code == 0;
        }
        public void Dispose()
        {
            if (Parent != null) { Parent.Dispose(); Parent = null; }
            if (PinnedParent != null) { PinnedParent.Dispose(); PinnedParent = null; }
        }
    }

    public sealed class AutomaticUpdateResult
    {
        public bool Updated, Restored, Relaunched;
        /// <summary>백업 뒤 다시 보니 사람이 켠 앱이 켜져 있어 파일을 바꾸기 전에 끝냈다(1-가 구현 설계 2절 장치 2). 되돌림 표시를 쓰지 않았고 쓰던 앱도 다시 켜지 않았다</summary>
        public bool UserAppRunning;
        public string Message, RecoveryFile, FailureKind;
        /// <summary>되돌린 결과(rolled-back 또는 unchanged). 「쓰던 판 열기」가 되돌림 표시를 새로 쓸 때 쓴다</summary>
        public string RestoredStatus;
    }

    [DataContract]
    internal sealed class BackupFile
    {
        [DataMember] public string RelativePath, SHA256;
        [DataMember] public long Bytes, LastWriteTicks;
        [DataMember] public int Attributes;
    }
    [DataContract]
    internal sealed class RegistryValueSnapshot
    {
        [DataMember] public string Name, Text;
        [DataMember] public int Kind, Integer;
        [DataMember] public long Long;
        [DataMember] public byte[] Binary;
        [DataMember] public string[] Strings;
    }
    [DataContract]
    internal sealed class RegistrySnapshot
    {
        [DataMember] public string Name;
        [DataMember] public bool Exists;
        [DataMember] public List<RegistryValueSnapshot> Values = new List<RegistryValueSnapshot>();
        [DataMember] public List<RegistrySnapshot> Children = new List<RegistrySnapshot>();
    }
    [DataContract]
    internal sealed class ShortcutSnapshot
    {
        [DataMember] public string Path, BackupPath, SHA256;
        [DataMember] public bool Exists;
    }
    [DataContract]
    internal sealed class UpdateBackup
    {
        [DataMember] public string Directory, OriginalDirectory, State;
        [DataMember] public bool DirectoryExisted;
        [DataMember] public List<BackupFile> Files;
        [DataMember] public List<RegistrySnapshot> Registry;
        [DataMember] public List<ShortcutSnapshot> Shortcuts;
        // 거래를 연 설치기가 바꾸려던 판과 그 설치기 프로세스. 설치기가 거래 도중 꺼졌을 때 다음 설치기가 결과를 가리는 데 쓴다(InstallTransaction.cs)
        [DataMember] public string TargetVersion;
        [DataMember] public List<InstallFile> TargetFiles;
        [DataMember(EmitDefaultValue=false)] public bool? RequireDesktopShortcut;
        [DataMember] public int OwnerProcessId;
        [DataMember] public long OwnerStartTicks;
        [DataMember] public string SettledAt;
    }
    [DataContract]
    internal sealed class RecoveryMarker
    {
        [DataMember(Name="schemaVersion")] public int SchemaVersion = 1;
        [DataMember(Name="appId")] public string AppId;
        [DataMember(Name="nonce")] public string Nonce;
        [DataMember(Name="fromVersion")] public string FromVersion;
        [DataMember(Name="toVersion")] public string ToVersion;
        [DataMember(Name="executablePath")] public string ExecutablePath;
        [DataMember(Name="executableSHA256")] public string ExecutableSHA256;
        [DataMember(Name="asarSHA256")] public string AsarSHA256;
        [DataMember(Name="installerSHA256")] public string InstallerSHA256;
        [DataMember(Name="createdAt")] public string CreatedAt;
        [DataMember(Name="expiresAt")] public string ExpiresAt;
        [DataMember(Name="status")] public string Status;
    }
    [DataContract]
    internal sealed class UpdateFailureRecord
    {
        [DataMember(Name="schemaVersion")] public int SchemaVersion = 1;
        [DataMember(Name="at")] public string At;
        [DataMember(Name="appId")] public string AppId;
        [DataMember(Name="fromVersion")] public string FromVersion;
        [DataMember(Name="toVersion")] public string ToVersion;
        [DataMember(Name="stage")] public string Stage;
        [DataMember(Name="outcome")] public string Outcome;
        [DataMember(Name="errorType")] public string ErrorType;
        [DataMember(Name="message")] public string Message;
        [DataMember(Name="detail")] public string Detail;
        [DataMember(Name="runningProcesses")] public List<string> RunningProcesses;
    }

    public sealed partial class InstallerEngine
    {
        internal int ProcessExitGraceMilliseconds = 20000;
        /// <summary>
        /// 새 앱이나 되돌린 앱을 켜기 바로 앞에 부른다(도착 종류, 켜질 앱의 판 번호). 설치기가 도착 쪽지를 쓴다(1-가 구현 설계 6절).
        /// 쪽지는 업데이트 결과를 바꾸지 않는다: 여기서 난 예외는 모두 삼킨다
        /// </summary>
        public Action<string, string> BeforeLaunch;
        void Arrive(string kind, string version)
        {
            Action<string, string> hook = BeforeLaunch;
            if (hook == null) return;
            try { hook(kind, version); } catch (Exception) { }
        }
        [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
        struct ShortcutFindData
        {
            public uint Attributes;
            public System.Runtime.InteropServices.ComTypes.FILETIME Creation, Access, Write;
            public uint SizeHigh, SizeLow, ReparseTag, Reserved;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string Name;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst=14)] public string AlternateName;
        }
        [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
        static extern IntPtr FindFirstFileW(string path, out ShortcutFindData data);
        [DllImport("kernel32.dll")]
        static extern bool FindClose(IntPtr handle);

        // Cloud placeholders do not redirect a path like symlinks/junctions.
        // This exception is used only for this product's two known-folder links;
        // installation, backup, cache and recovery roots keep the strict guard.
        internal static bool IsCloudPlaceholderTag(uint tag) { return (tag & 0xffff0fffu) == 0x9000001au; }
        internal static void ValidateShortcutEntryAttributes(FileAttributes attributes, uint tag)
        {
            if ((attributes & FileAttributes.ReparsePoint) != 0 && !IsCloudPlaceholderTag(tag)) throw new IOException("바로가기가 가리키는 곳을 확인하지 못했어요.");
        }
        string ShortcutPath(Environment.SpecialFolder folder)
        {
            if (String.IsNullOrWhiteSpace(spec.ShortcutName) || Path.GetFileName(spec.ShortcutName) != spec.ShortcutName) throw new IOException("바로가기 이름이 맞지 않아요.");
            string root = Environment.GetFolderPath(folder, Environment.SpecialFolderOption.DoNotVerify);
            if (String.IsNullOrWhiteSpace(root) || !Path.IsPathRooted(root)) throw new IOException("바로가기 위치를 확인하지 못했어요.");
            return Path.Combine(root, spec.ShortcutName + ".lnk");
        }
        string DesktopShortcutPath() { return ShortcutPath(Environment.SpecialFolder.DesktopDirectory); }
        string[] KnownShortcutPaths() { return new[] { ShortcutPath(Environment.SpecialFolder.Programs), DesktopShortcutPath() }; }
        bool ShortcutExists(string shortcut)
        {
            ValidateShortcutPath(shortcut);
            try
            {
                if ((File.GetAttributes(shortcut) & FileAttributes.Directory) != 0)
                    throw new IOException("바로가기 위치에 폴더가 있어요.");
                return true;
            }
            catch (FileNotFoundException) { return false; }
            catch (DirectoryNotFoundException) { return false; }
        }
        internal void ValidateShortcutPath(string shortcut)
        {
            if (!KnownShortcutPaths().Any(known=>SamePath(known,shortcut))) throw new IOException("바로가기 위치가 맞지 않아요.");
            for (string current=Path.GetFullPath(shortcut); current!=null; )
            {
                FileAttributes attributes=0;
                try { attributes=File.GetAttributes(current); }
                catch (FileNotFoundException) { }
                catch (DirectoryNotFoundException) { }
                uint tag=0;
                if ((attributes & FileAttributes.ReparsePoint) != 0)
                {
                    ShortcutFindData data; IntPtr handle=FindFirstFileW(current,out data);
                    if (handle == new IntPtr(-1)) throw new IOException("바로가기 연결 정보를 확인하지 못했어요.");
                    try { tag=data.ReparseTag; }
                    finally { FindClose(handle); }
                }
                ValidateShortcutEntryAttributes(attributes,tag);
                DirectoryInfo parent=Directory.GetParent(current);current=parent==null?null:parent.FullName;
            }
        }
        static bool SamePath(string left, string right) { return String.Equals(Path.GetFullPath(left).TrimEnd('\\'), Path.GetFullPath(right).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase); }
        internal static T ReadJson<T>(string file) { using (var stream = File.OpenRead(file)) return (T)new DataContractJsonSerializer(typeof(T)).ReadObject(stream); }
        internal static void WriteJson<T>(string file, T value, string temporary = null)
        {
            WriteStateFile(file, delegate(FileStream stream) { new DataContractJsonSerializer(typeof(T)).WriteObject(stream, value); }, temporary: temporary);
        }
        static Version StrictVersion(string text)
        {
            Version version;
            if (text == null || !Regex.IsMatch(text, @"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$") || !Version.TryParse(text, out version)) throw new InvalidOperationException("앱 버전을 확인하지 못했어요.");
            return version;
        }
        static string Inside(string root, string relative)
        {
            if (String.IsNullOrWhiteSpace(relative) || Path.IsPathRooted(relative)) throw new IOException("업데이트 파일 경로가 맞지 않아요.");
            string full = Path.GetFullPath(Path.Combine(root, relative.Replace('/', '\\')));
            if (!full.StartsWith(Path.GetFullPath(root).TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) throw new IOException("업데이트 파일 경로가 맞지 않아요.");
            return full;
        }
        static List<BackupFile> Inventory(string root) { return Inventory(root, true); }
        /// <summary>hashes가 거짓이면 파일 이름과 크기만 적는다(어떤 파일이 있는지만 볼 때)</summary>
        static List<BackupFile> Inventory(string root, bool hashes)
        {
            var files = new List<BackupFile>();
            var pending = new Stack<string>(); pending.Push(root);
            while (pending.Count > 0)
            {
                string directory = pending.Pop(); RejectReparsePoints(directory);
                foreach (string child in System.IO.Directory.GetDirectories(directory)) { RejectReparsePoints(child); pending.Push(child); }
                foreach (string file in System.IO.Directory.GetFiles(directory))
                {
                    var info = new FileInfo(file);
                    if ((info.Attributes & FileAttributes.ReparsePoint) != 0) throw new IOException("바로가기로 연결된 파일은 업데이트할 수 없어요.");
                    files.Add(new BackupFile { RelativePath=file.Substring(root.TrimEnd('\\').Length + 1).Replace('\\','/'), Bytes=info.Length, SHA256=hashes?HashFile(file):null, LastWriteTicks=info.LastWriteTimeUtc.Ticks, Attributes=(int)info.Attributes });
                    if (files.Count > 100000) throw new IOException("설치 폴더의 파일 수가 맞지 않아요.");
                }
            }
            return files.OrderBy(item => item.RelativePath, StringComparer.Ordinal).ToList();
        }

        // This is deliberately stricter than an ordinary installation: a live,
        // registered copy at this product's configured per-user location is required.
        public AutomaticUpdateSession PrepareAutomaticUpdate(int parentPid, string nonce, string installerSHA256)
        {
            return PrepareAutomaticUpdate(parentPid, nonce, installerSHA256, null);
        }

        internal AutomaticUpdateSession PrepareAutomaticUpdate(int parentPid, string nonce, string installerSHA256, Action beforeInstalledHash, Action afterInstalledHash = null)
        {
            // An unresolved previous transaction must be rejected before READY,
            // while the caller still owns its normal quit/save decision.
            CheckPendingForAutomaticHandoff(true);
            var session = ValidateAutomaticUpdate(parentPid, nonce, installerSHA256, null, beforeInstalledHash, afterInstalledHash);
            try { CheckPendingForAutomaticHandoff(false); session.ConfirmParentForReady(); return session; }
            catch { session.Dispose(); throw; }
        }

        internal AutomaticUpdateSession TryPrepareBeforeWindow(int parentPid, string nonce, Func<string> getInstallerSHA256, Action beforeInstalledHash, Action afterInstalledHash = null)
        {
            if (!PendingDefinitelyAbsent()) return null;
            if (getInstallerSHA256 == null) throw new ArgumentNullException("getInstallerSHA256");
            AutomaticUpdateSession session;
            try { session = ValidateAutomaticUpdate(parentPid, nonce, null, getInstallerSHA256, beforeInstalledHash, afterInstalledHash); }
            catch (Exception error)
            {
                if (IsTemporaryFileLock(error) || !PendingDefinitelyAbsent()) return null;
                throw;
            }
            if (session == null) return null;
            if (!PendingDefinitelyAbsent()) { session.Dispose(); return null; }
            try { session.ConfirmParentForReady(); return session; }
            catch { session.Dispose(); throw; }
        }

        internal static bool IsTemporaryFileLock(Exception error)
        {
            var aggregate = error as AggregateException;
            if (aggregate != null && aggregate.InnerExceptions.Count == 1) error = aggregate.InnerException;
            while (error is SerializationException || error is System.Xml.XmlException) error = error.InnerException;
            var io = error as IOException;
            return io != null && Held(io);
        }

        static void CheckInstallerHash(string hash)
        {
            if (!Regex.IsMatch(hash ?? "", @"\A[a-f0-9]{64}\z")) throw new ArgumentException("자동 업데이트 실행 정보를 확인하지 못했어요.");
        }

        AutomaticUpdateSession ValidateAutomaticUpdate(int parentPid, string nonce, string installerSHA256, Func<string> getInstallerSHA256, Action beforeInstalledHash, Action afterInstalledHash)
        {
            bool beforeWindow = getInstallerSHA256 != null;
            if (parentPid <= 0 || parentPid == Process.GetCurrentProcess().Id || !Regex.IsMatch(nonce ?? "", "^[a-f0-9]{64}$")) throw new ArgumentException("자동 업데이트 실행 정보를 확인하지 못했어요.");
            if (!beforeWindow) CheckInstallerHash(installerSHA256);
            if (!Regex.IsMatch(spec.AppId ?? "", "^[A-Za-z0-9][A-Za-z0-9.-]{1,127}$") || Path.GetFileName(spec.ShortcutName) != spec.ShortcutName) throw new InvalidOperationException("자동 업데이트할 앱 정보가 맞지 않아요.");
            string currentVersion;
            string expected = RegisteredAutomaticDirectory(out currentVersion);
            string executable = Path.Combine(expected,spec.ExecutableName), archive = Path.Combine(expected,"resources","app.asar");
            Process parent = Process.GetProcessById(parentPid);
            SafeProcessHandle pinned = null;
            try
            {
                // Keep the same kernel process object through READY and any startup-failure recovery.
                const uint synchronizeAndQueryLimitedInformation = 0x00101000;
                pinned = OpenProcess(synchronizeAndQueryLimitedInformation, false, parentPid);
                if (pinned.IsInvalid)
                {
                    if (beforeWindow) { parent.Dispose(); return null; }
                    throw new InvalidOperationException("업데이트를 요청한 앱을 확인하지 못했어요.");
                }
                if (parent.HasExited || !SamePath(parent.MainModule.FileName,executable)) throw new InvalidOperationException("업데이트를 요청한 앱을 확인하지 못했어요.");
                // The wrapper hash runs on another thread. Protect the installed bytes while
                // its result is pending, then confirm that registration still identifies these files.
                using (var heldExecutable = beforeWindow ? OpenHashFile(executable) : null)
                using (var heldArchive = beforeWindow ? OpenHashFile(archive) : null)
                {
                    if (beforeInstalledHash != null) beforeInstalledHash();
                    Stopwatch hashClock = Stopwatch.StartNew();
                    var session = new AutomaticUpdateSession { Parent=parent, Directory=expected.TrimEnd('\\'), Version=currentVersion, Nonce=nonce,
                        ExecutableSHA256 = beforeWindow ? HashStream(heldExecutable) : HashFile(executable),
                        AsarSHA256 = beforeWindow ? HashStream(heldArchive) : HashFile(archive) };
                    session.InstalledHashMilliseconds = hashClock.ElapsedMilliseconds;
                    if (afterInstalledHash != null) afterInstalledHash();
                    if (beforeWindow)
                    {
                        installerSHA256 = getInstallerSHA256();
                        CheckInstallerHash(installerSHA256);
                        string finalVersion;
                        if (!SamePath(RegisteredAutomaticDirectory(out finalVersion), session.Directory) || finalVersion != currentVersion)
                            throw new InvalidOperationException("설치된 앱과 업데이트 버전이 맞지 않아요.");
                        session.StartupOwner = this;
                    }
                    session.InstallerSHA256 = installerSHA256;
                    if (parent.HasExited) throw new InvalidOperationException("업데이트를 요청한 앱을 확인하지 못했어요.");
                    session.PinnedParent = pinned; pinned = null;
                    return session;
                }
            }
            catch { parent.Dispose(); throw; }
            finally { if (pinned != null) pinned.Dispose(); }
        }

        [DllImport("kernel32.dll")] static extern SafeProcessHandle OpenProcess(uint access, bool inherit, int processId);

        string RegisteredAutomaticDirectory(out string currentVersion)
        {
            string registered = ReadRegistry(RegistryHive.CurrentUser, RegistryKey, "InstallLocation");
            string expected = Path.GetFullPath(Environment.ExpandEnvironmentVariables(spec.InstallDirectory));
            if (String.IsNullOrWhiteSpace(registered) || !SamePath(registered, expected) || !Directory.Exists(expected)) throw new InvalidOperationException("설치된 SYNK의 위치를 찾지 못했어요.");
            string resources = Path.Combine(expected, "resources");
            RejectReparsePoints(resources);
            string identityFile = Path.Combine(resources, "synk-install.json");
            if ((File.GetAttributes(identityFile) & FileAttributes.ReparsePoint) != 0 ||
                (File.GetAttributes(Path.Combine(expected, spec.ExecutableName)) & FileAttributes.ReparsePoint) != 0 ||
                (File.GetAttributes(Path.Combine(resources, "app.asar")) & FileAttributes.ReparsePoint) != 0) throw new IOException("설치 파일을 확인하지 못했어요.");
            var identity = ReadJson<InstalledIdentity>(identityFile);
            currentVersion = ReadRegistry(RegistryHive.CurrentUser, UninstallKey,"DisplayVersion");
            if (identity.AppId != spec.AppId || identity.ClientId != "platform" || identity.Mode != "development" || identity.Platform != "win32" || identity.Arch != "x64" || identity.Version != currentVersion || StrictVersion(spec.Version) <= StrictVersion(currentVersion)) throw new InvalidOperationException("설치된 앱과 업데이트 버전이 맞지 않아요.");
            if (!String.IsNullOrWhiteSpace(ReadRegistry(RegistryHive.LocalMachine, RegistryKey,"InstallLocation")) || !String.IsNullOrWhiteSpace(ReadRegistry(RegistryHive.LocalMachine,UninstallKey,"UninstallString"))) throw new InvalidOperationException("지금 Windows 계정에 설치한 앱만 자동 업데이트할 수 있어요.");
            return expected;
        }

        public AutomaticUpdateResult InstallAutomaticUpdate(AutomaticUpdateSession session, Action<InstallProgress> progress)
        {
            return InstallAutomaticUpdateCore(session, progress, report => RunPayloadBackend(report, BackendProcess.DeadlineMilliseconds, true), delegate(string executable,string arguments) {
                InstallFile incoming = spec.Files.Find(item => String.Equals(item.Path,spec.ExecutableName,StringComparison.OrdinalIgnoreCase));
                if(incoming==null)throw new IOException("업데이트 실행 파일 정보가 없어요.");
                StartVerifiedProcess(executable,arguments,arguments.Length==0 ? incoming.SHA256 : session.ExecutableSHA256);
            });
        }

        internal AutomaticUpdateResult InstallAutomaticUpdateCore(AutomaticUpdateSession session, Action<InstallProgress> progress, Action<Action<InstallProgress>> install, Action<string,string> launch)
        {
            ClaimAutomaticSession(session);
            var breadcrumb = new InstallBreadcrumb(spec.Guid);
            progress = breadcrumb.Track(progress);
            progress(WaitingForAppProgress());
            if (!session.Parent.WaitForExit(60000)) throw FailureKind.Tag(new InvalidOperationException("SYNK가 아직 켜져 있어요.\n작업을 저장하고 앱을 끈 뒤 다시 해 주세요."), FailureKind.AppStillRunning);
            UpdateBackup backup = null;
            bool mutationStarted = false;
            string stage = breadcrumb.Mark("waiting-for-processes");
            try
            {
                WaitForApplicationProcesses(ProcessExitGraceMilliseconds);
                stage = breadcrumb.Mark("verify-previous");
                VerifyPrevious(session);
                stage = breadcrumb.Mark("preflight");
                Preflight();
                stage = breadcrumb.Mark("backup");
                backup = BackupPrevious(session, progress, breadcrumb);
                // 장치 2(1-가 구현 설계 2절): 백업하는 동안 사람이 앱을 켰으면 파일을 바꾸기 전에 끝낸다. 장치 1로 켜진 앱은 여유 시간 안에 스스로 끝나므로 그만큼 기다린다
                stage = breadcrumb.Mark("second-check");
                if (!ApplicationsClosed(ProcessExitGraceMilliseconds))
                {
                    TryCleanupBackupPayload(backup);
                    var running = FailureKind.Tag(new InvalidOperationException("업데이트하는 동안 SYNK가 다시 켜져 바꾸지 않았어요.\n쓰던 판은 그대로예요. 다음 확인 때 다시 받아요."), FailureKind.AppRunning);
                    RecordUpdateFailure(session.Version, stage, "unchanged", running, null);
                    return new AutomaticUpdateResult { UserAppRunning = true, Message = running.Message };
                }
                stage = breadcrumb.Mark("begin-transaction");
                BeginTransaction(backup, false);
                mutationStarted = true;
                stage = breadcrumb.Mark("install");
                install(progress);
                stage = breadcrumb.Mark("verify-installed");
                VerifyInstalled(progress);
                // The verified new version is committed before it is opened. Once
                // it runs, its files are in use and can no longer be rolled back,
                // so a failure after this point must never start a restore.
                stage = breadcrumb.Mark("commit");
                EndTransaction(backup,"updated");
                mutationStarted = false;
                stage = breadcrumb.Mark("relaunch");
                Arrive("updated", spec.Version);
                try { launch(Path.Combine(session.Directory,spec.ExecutableName),""); }
                catch (Exception launchFailure)
                {
                    RecordUpdateFailure(session.Version,stage,"updated",launchFailure,null);
                    TryCleanupBackupPayload(backup);
                    return new AutomaticUpdateResult { Updated=true, Relaunched=false, Message="업데이트를 마쳤어요. 앱을 다시 열어 주세요." };
                }
                // Retain the compact transaction receipt. Verified old application
                // files are removed only from this invocation's private cache.
                breadcrumb.Mark("updated");
                TryCleanupBackupPayload(backup);
                return new AutomaticUpdateResult { Updated=true, Relaunched=true, Message="업데이트를 마치고 앱을 다시 열었어요." };
            }
            catch (Exception failure)
            {
                var unsafeFailure=failure as InstallFailure;
                bool pendingBeforeMutation=!mutationStarted&&stage=="begin-transaction"&&unsafeFailure!=null&&unsafeFailure.BackendStopped&&FailureKind.Of(failure)==FailureKind.PendingWrite;
                bool unresolved=unsafeFailure!=null&&(!unsafeFailure.BackendStopped||!unsafeFailure.CanRetry);
                if(unresolved&&!pendingBeforeMutation)
                {
                    // Before this transaction opened, a marker can belong to another installer.
                    // Preserve that marker and the reason the current installer stopped.
                    InstallFailure blocked=mutationStarted?RecoveryRequired(backup,failure):unsafeFailure;
                    RecordUpdateFailure(session.Version,stage,"recovery-required",blocked,blocked==failure?null:failure);
                    return new AutomaticUpdateResult { Message=blocked.Message, FailureKind=FailureKind.Of(blocked) };
                }
                RecordUpdateFailure(session.Version,stage,mutationStarted?"rolling-back":"unchanged",failure,null);
                try
                {
                    if (mutationStarted) { breadcrumb.Mark("Restoring"); RestorePrevious(backup, progress); }
                    VerifyPrevious(session);
                    if(pendingBeforeMutation)
                    {
                        CheckPendingBeforeRelaunch();
                        // The handoff releases the updating marker. Recheck ownership before
                        // publishing this session's recovery nonce if a new installer took over.
                        Arrive("restored", session.Version);
                        CheckPendingBeforeRelaunch();
                    }
                    string marker = WriteRecoveryMarker(session, mutationStarted ? "rolled-back" : "unchanged");
                    if (backup != null&&mutationStarted) EndTransaction(backup,"restored");
                    breadcrumb.Mark(mutationStarted ? "restored" : "unchanged");
                    // The verified previous version is settled here: failing only to open
                    // it must not turn into a recovery barrier that blocks later updates.
                    if(!pendingBeforeMutation)Arrive("restored", session.Version);
                    if(pendingBeforeMutation)CheckPendingBeforeRelaunch();
                    string reason=pendingBeforeMutation?"이번 업데이트의 복구 표시를 저장하지 못해 앱 파일을 바꾸지 않았어요.":failure.Message;
                    string kind=pendingBeforeMutation?FailureKind.PendingWrite:null;
                    try { launch(Path.Combine(session.Directory,spec.ExecutableName),"--synk-update-recovery="+session.Nonce); }
                    catch (Exception launchFailure)
                    {
                        RecordUpdateFailure(session.Version,"relaunch",mutationStarted?"rolled-back":"unchanged",launchFailure,failure);
                        if (backup != null) TryCleanupBackupPayload(backup);
                        return new AutomaticUpdateResult { Restored=true, Relaunched=false, RecoveryFile=marker, RestoredStatus=mutationStarted?"rolled-back":"unchanged", FailureKind=kind, Message="업데이트를 마치지 못해 이전 버전으로 두었어요. 앱을 다시 열어 주세요.\n"+reason };
                    }
                    if (backup != null) TryCleanupBackupPayload(backup);
                    return new AutomaticUpdateResult { Restored=true, Relaunched=true, RecoveryFile=marker, RestoredStatus=mutationStarted?"rolled-back":"unchanged", FailureKind=kind, Message="업데이트를 마치지 못해 이전 버전을 다시 열었어요. 앱에서 다시 해 볼 수 있어요.\n"+reason };
                }
                catch (Exception recoveryFailure)
                {
                    InstallFailure blocked=RecoveryRequired(backup,recoveryFailure);
                    RecordUpdateFailure(session.Version,stage,"recovery-required",recoveryFailure,failure,blocked.InnerException);
                    return new AutomaticUpdateResult { Message=blocked.Message, FailureKind=FailureKind.Of(blocked) };
                }
            }
        }

        internal static InstallProgress WaitingForAppProgress()
        {
            return new InstallProgress(InstallStage.WaitingForApp, "앱을 닫는 중", "저장할 작업이 있는지 보고 앱이 꺼지기를 기다려요.", null);
        }

        static void ClaimAutomaticSession(AutomaticUpdateSession session)
        {
            if (session == null || session.Parent == null || Interlocked.CompareExchange(ref session.Used, 1, 0) != 0)
                throw new InvalidOperationException("자동 업데이트는 한 번에 하나만 할 수 있어요.");
        }

        internal void ReopenAfterStartupFailure(AutomaticUpdateSession session)
        {
            ReopenAfterStartupFailure(session, 60000);
        }

        internal void ReopenAfterStartupFailure(AutomaticUpdateSession session, int parentExitMilliseconds, Action publishArrival = null, Action cancelArrival = null)
        {
            if (session == null || session.StartupOwner != this) throw new InvalidOperationException("쓰던 판을 다시 열 정보가 없어요.");
            ClaimAutomaticSession(session);
            if (!session.ParentExitedNormally(parentExitMilliseconds))
                throw new InvalidOperationException("업데이트를 요청한 앱이 정상적으로 종료되었는지 확인하지 못했어요.");
            Action mayReopen = delegate {
                if (!ApplicationsClosed(ProcessExitGraceMilliseconds)) throw FailureKind.Tag(new InvalidOperationException("SYNK가 아직 켜져 있어요."), FailureKind.AppStillRunning);
                if (!PendingDefinitelyAbsent()) throw UnfinishedTransaction();
                string version;
                if (!SamePath(RegisteredAutomaticDirectory(out version), session.Directory) || version != session.Version)
                    throw new IOException("이전 앱 상태를 확인하지 못했어요.");
            };
            mayReopen();
            // Keep the archive read-only from VerifyPrevious's full hash through process creation.
            // A short-lived copy may still be leaving when the window fails.
            using (File.Open(Path.Combine(session.Directory, "resources", "app.asar"), FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                VerifyPrevious(session);
                mayReopen();
                Arrive("restored", session.Version);
                mayReopen();
                string marker = WriteRecoveryMarker(session, "unchanged");
                bool started = false;
                try
                {
                    StartVerifiedProcess(Path.Combine(session.Directory, spec.ExecutableName), "--synk-update-recovery=" + session.Nonce, session.ExecutableSHA256, delegate {
                        mayReopen();
                        if (publishArrival != null) publishArrival();
                        mayReopen();
                    }, delegate { started = true; });
                }
                finally
                {
                    if (!started)
                    {
                        RemoveOwnedStartupRecord<RecoveryMarker>(marker, delegate(RecoveryMarker value) {
                            return value.AppId == spec.AppId && value.Nonce == session.Nonce && value.InstallerSHA256 == session.InstallerSHA256;
                        });
                        if (cancelArrival != null) cancelArrival();
                    }
                }
            }
        }

        // Check and mark the same file handle. Another installer cannot replace the path
        // between a successful ownership check and deletion, or have its new note removed.
        internal static void RemoveOwnedStartupRecord<T>(string file, Predicate<T> owned)
        {
            try
            {
                RejectReparsePoints(Path.GetDirectoryName(file));
                const uint genericRead = 0x80000000, shareRead = 1, openReparsePoint = 0x00200000;
                using (var handle = CreateFile(file, genericRead | AccessDelete, shareRead, IntPtr.Zero, OpenExisting, openReparsePoint, IntPtr.Zero))
                {
                    if (handle.IsInvalid) return;
                    using (var stream = new FileStream(handle, FileAccess.Read))
                    {
                        if (stream.Length > 8192 || !owned((T)new DataContractJsonSerializer(typeof(T)).ReadObject(stream))) return;
                        byte delete = 1;
                        MarkStartupRecordForDeletion(handle, 4, ref delete, 1); // FileDispositionInfo
                    }
                }
            }
            catch (Exception) { } // Busy, missing, or unreadable records stay with their owner.
        }
        [DllImport("kernel32.dll", EntryPoint="SetFileInformationByHandle")]
        static extern bool MarkStartupRecordForDeletion(Microsoft.Win32.SafeHandles.SafeFileHandle handle, int informationClass, ref byte delete, int bytes);

        void VerifyPrevious(AutomaticUpdateSession session)
        {
            if (!SamePath(ResolveDirectory(),session.Directory) || ReadRegistry(RegistryHive.CurrentUser,UninstallKey,"DisplayVersion") != session.Version || HashFile(Path.Combine(session.Directory,spec.ExecutableName)) != session.ExecutableSHA256 || HashFile(Path.Combine(session.Directory,"resources","app.asar")) != session.AsarSHA256) throw new IOException("이전 앱 상태를 확인하지 못했어요.");
            var identity = ReadJson<InstalledIdentity>(Path.Combine(session.Directory,"resources","synk-install.json"));
            if (identity.AppId != spec.AppId || identity.Version != session.Version) throw new IOException("이전 앱의 설치 정보를 확인하지 못했어요.");
        }

        internal UpdateBackup BackupPrevious(AutomaticUpdateSession session, Action<InstallProgress> progress)
        {
            return BackupPrevious(session, progress, null);
        }

        UpdateBackup BackupPrevious(AutomaticUpdateSession session, Action<InstallProgress> progress, InstallBreadcrumb breadcrumb)
        {
            progress(new InstallProgress(InstallStage.BackingUp, "되돌릴 파일을 준비해요", "지금 앱과 설치 정보를 그대로 보관해요.", 0));
            bool existed=Directory.Exists(session.Directory);
            var files = existed?Inventory(session.Directory):new List<BackupFile>();
            long bytes = files.Sum(item => item.Bytes), reserve = spec.MinFreeBytes > 0 ? spec.MinFreeBytes : 3L*1024*1024*1024;
            long required = checked(reserve + bytes + spec.BackendBytes + 16L*1024*1024);
            foreach (string drive in new HashSet<string>(new [] { Path.GetPathRoot(session.Directory),Path.GetPathRoot(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)),Path.GetPathRoot(Path.GetTempPath()) },StringComparer.OrdinalIgnoreCase))
                if (new DriveInfo(drive).AvailableFreeSpace < required) throw FailureKind.Tag(new IOException("업데이트하고 되돌릴 공간이 모자라요. 지금 앱을 다시 열게요."), FailureKind.Space);
            var backup = new UpdateBackup { Directory=CreatePrivateCache(), OriginalDirectory=session.Directory, DirectoryExisted=existed, State="preparing", Files=files, Registry=new List<RegistrySnapshot>(), Shortcuts=new List<ShortcutSnapshot>() };
            if (breadcrumb != null) breadcrumb.BeginBackup(backup.Directory);
            using (var hive = Microsoft.Win32.RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,RegistryView.Registry64))
                foreach (string key in new [] { RegistryKey,UninstallKey,"Software\\Classes\\AppUserModelId\\"+spec.AppId }) backup.Registry.Add(ReadRegistryTree(hive,key));
            WriteJournal(backup);
            int done=0;
            foreach (var file in files)
            {
                string target=Inside(Path.Combine(backup.Directory,"application"),file.RelativePath); Directory.CreateDirectory(Path.GetDirectoryName(target)); File.Copy(Inside(session.Directory,file.RelativePath),target,false);
                if (HashFile(target)!=file.SHA256) throw new IOException("되돌릴 파일을 확인하지 못했어요.");
                progress(new InstallProgress(InstallStage.BackingUp, "되돌릴 파일을 준비해요","지금 앱을 그대로 보관해요.",++done*100/files.Count));
            }
            foreach (string shortcut in KnownShortcutPaths())
            {
                var item = new ShortcutSnapshot { Path=shortcut, Exists=ShortcutExists(shortcut), BackupPath=Path.Combine(backup.Directory,"shortcut-"+backup.Shortcuts.Count+".lnk") };
                if (item.Exists) { VerifyShortcut(shortcut,Path.Combine(session.Directory,spec.ExecutableName)); item.SHA256=HashFile(shortcut); File.Copy(shortcut,item.BackupPath,false); if (HashFile(item.BackupPath)!=item.SHA256) throw new IOException("바로가기를 보관하지 못했어요."); }
                backup.Shortcuts.Add(item);
            }
            backup.State="prepared";WriteJournal(backup);return backup;
        }

        void RestorePrevious(UpdateBackup backup, Action<InstallProgress> progress)
        {
            if (backup == null || activeTransaction!=backup.Directory) throw new IOException("되돌릴 파일 위치가 맞지 않아요.");
            // 장치 3(1-가 구현 설계 2절): 파일을 바꾸는 중에 켜진 앱이 장치 1로 스스로 끝나는 사이를 기다린 뒤에만 거절한다
            if (!ApplicationsClosed(ProcessExitGraceMilliseconds)) throw new IOException("앱이 켜져 있어 되돌릴 파일을 남겨 뒀어요. 앱을 닫아 주세요.");
            RejectReparsePoints(backup.OriginalDirectory);RejectReparsePoints(backup.Directory);
            foreach (var file in backup.Files) if (HashFile(Inside(Path.Combine(backup.Directory,"application"),file.RelativePath))!=file.SHA256) throw new IOException("되돌릴 원본을 확인하지 못했어요.");
            progress(new InstallProgress(InstallStage.Restoring, "이전 버전으로 되돌려요","앱 파일과 설치 정보를 되돌려요.",null));
            var old = new HashSet<string>(backup.Files.Select(item=>item.RelativePath),StringComparer.OrdinalIgnoreCase);
            var permittedNew = new HashSet<string>(spec.Files.Select(item=>item.Path),StringComparer.OrdinalIgnoreCase); permittedNew.Add("Uninstall "+Path.GetFileNameWithoutExtension(spec.ExecutableName)+".exe");
            if (Directory.Exists(backup.OriginalDirectory)) foreach (var item in Inventory(backup.OriginalDirectory)) if (!old.Contains(item.RelativePath)) { if (!permittedNew.Contains(item.RelativePath)) throw new IOException("설치 폴더에 모르는 파일이 있어 되돌릴 원본을 남겨 뒀어요."); string added=Inside(backup.OriginalDirectory,item.RelativePath); RetryWhileHeld(delegate { File.Delete(added); }); }
            // 막 꺼진 앱의 실행 파일이나 막 쓴 파일을 백신 검사가 잠깐 쥐면 덮어쓰기가 실패한다. 파일 하나를 되돌리는 일을 통째로 짧게 다시 한다(RetryWhileHeld)
            foreach (var file in backup.Files) { string target=Inside(backup.OriginalDirectory,file.RelativePath),source=Inside(Path.Combine(backup.Directory,"application"),file.RelativePath);Directory.CreateDirectory(Path.GetDirectoryName(target));RetryWhileHeld(delegate { if(File.Exists(target))File.SetAttributes(target,FileAttributes.Normal);File.Copy(source,target,true);File.SetLastWriteTimeUtc(target,new DateTime(file.LastWriteTicks,DateTimeKind.Utc));File.SetAttributes(target,(FileAttributes)file.Attributes); }); }
            using (var hive=Microsoft.Win32.RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,RegistryView.Registry64)) foreach (var key in backup.Registry) { hive.DeleteSubKeyTree(key.Name,false); if(key.Exists)WriteRegistryTree(hive,key); }
            foreach(var shortcut in backup.Shortcuts) { ValidateShortcutPath(shortcut.Path);if(shortcut.Exists) { if(HashFile(shortcut.BackupPath)!=shortcut.SHA256)throw new IOException("바로가기를 되돌릴 원본을 확인하지 못했어요.");Directory.CreateDirectory(Path.GetDirectoryName(shortcut.Path));RetryWhileHeld(delegate { File.Copy(shortcut.BackupPath,shortcut.Path,true); }); } else if(File.Exists(shortcut.Path)) RetryWhileHeld(delegate { File.Delete(shortcut.Path); }); }
            if(!backup.DirectoryExisted&&Directory.Exists(backup.OriginalDirectory))RemoveEmptyDirectories(backup.OriginalDirectory);
            string difference=DifferenceFromBefore(backup);
            if(difference!=null)throw new IOException(difference);
        }

        /// <summary>앱 파일, 설치 등록, 바로가기가 거래 앞 모습과 그대로 같으면 null을, 다르면 무엇을 되돌렸는지 확인하지 못했는지 말하는 글을 돌려준다.
        /// 되돌린 뒤의 확인과 꺼진 설치기의 거래 가리기(InstallTransaction.cs)가 같은 잣대를 쓴다</summary>
        string DifferenceFromBefore(UpdateBackup backup)
        {
            var now=Directory.Exists(backup.OriginalDirectory)?Inventory(backup.OriginalDirectory):new List<BackupFile>();
            if(now.Count!=backup.Files.Count||now.Where((item,index)=>item.RelativePath!=backup.Files[index].RelativePath||item.SHA256!=backup.Files[index].SHA256).Any())return "이전 앱 파일을 되돌렸는지 확인하지 못했어요.";
            using(var hive=Microsoft.Win32.RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,RegistryView.Registry64))foreach(var key in backup.Registry)if(RegistryDigest(ReadRegistryTree(hive,key.Name))!=RegistryDigest(key))return "설치 등록을 되돌렸는지 확인하지 못했어요.";
            foreach(var shortcut in backup.Shortcuts)if(File.Exists(shortcut.Path)!=shortcut.Exists||shortcut.Exists&&HashFile(shortcut.Path)!=shortcut.SHA256)return "바로가기를 되돌렸는지 확인하지 못했어요.";
            return null;
        }

        static void RemoveEmptyDirectories(string root)
        {
            RejectReparsePoints(root);foreach(string child in Directory.GetDirectories(root))RemoveEmptyDirectories(child);
            if(Directory.GetFileSystemEntries(root).Length==0)Directory.Delete(root,false);
        }

        static RegistrySnapshot ReadRegistryTree(Microsoft.Win32.RegistryKey parent,string name)
        {
            var result=new RegistrySnapshot { Name=name };using(var key=parent.OpenSubKey(name)) { if(key==null)return result;result.Exists=true;
                foreach(string valueName in key.GetValueNames().OrderBy(value=>value,StringComparer.Ordinal)) { var value=new RegistryValueSnapshot { Name=valueName,Kind=(int)key.GetValueKind(valueName) };object raw=key.GetValue(valueName,null,RegistryValueOptions.DoNotExpandEnvironmentNames);switch((RegistryValueKind)value.Kind){case RegistryValueKind.String:case RegistryValueKind.ExpandString:value.Text=(string)raw;break;case RegistryValueKind.DWord:value.Integer=(int)raw;break;case RegistryValueKind.QWord:value.Long=(long)raw;break;case RegistryValueKind.MultiString:value.Strings=(string[])raw;break;case RegistryValueKind.Binary:case RegistryValueKind.None:value.Binary=(byte[])raw;break;default:throw new IOException("설치 등록을 보관하지 못했어요.");}result.Values.Add(value); }
                foreach(string child in key.GetSubKeyNames().OrderBy(value=>value,StringComparer.Ordinal))result.Children.Add(ReadRegistryTree(key,child));
            }return result;
        }
        static void WriteRegistryTree(Microsoft.Win32.RegistryKey parent,RegistrySnapshot snapshot)
        {
            using(var key=parent.CreateSubKey(snapshot.Name)){foreach(var value in snapshot.Values){object raw;switch((RegistryValueKind)value.Kind){case RegistryValueKind.String:case RegistryValueKind.ExpandString:raw=value.Text;break;case RegistryValueKind.DWord:raw=value.Integer;break;case RegistryValueKind.QWord:raw=value.Long;break;case RegistryValueKind.MultiString:raw=value.Strings;break;default:raw=value.Binary;break;}key.SetValue(value.Name,raw,(RegistryValueKind)value.Kind);}foreach(var child in snapshot.Children)WriteRegistryTree(key,child);}
        }
        static string RegistryDigest(RegistrySnapshot snapshot) { using(var stream=new MemoryStream()){new DataContractJsonSerializer(typeof(RegistrySnapshot)).WriteObject(stream,snapshot);return Convert.ToBase64String(stream.ToArray());} }
        static void TryCleanupBackupPayload(UpdateBackup backup)
        {
            // The journal stays in the private cache for diagnosis; only paths
            // captured by this transaction are removed, never an app/profile tree.
            try {
                foreach(var file in backup.Files){string target=Inside(Path.Combine(backup.Directory,"application"),file.RelativePath);if(File.Exists(target))File.Delete(target);}
                foreach(var shortcut in backup.Shortcuts)if(File.Exists(shortcut.BackupPath))File.Delete(shortcut.BackupPath);
            } catch(IOException) { } catch(UnauthorizedAccessException) { }
        }
        static void EnsurePrivateDirectory(string root)
        {
            RejectReparsePoints(root);Directory.CreateDirectory(root);
            var security=new DirectorySecurity();security.SetAccessRuleProtection(true,false);var sid=WindowsIdentity.GetCurrent().User;security.SetOwner(sid);security.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));new DirectoryInfo(root).SetAccessControl(security);
        }
        // Electron's renderer, GPU and crash-reporter children can outlive the main
        // process for a moment, and Preflight refuses any process of this name in this
        // Windows session. Wait passively within a limit; never kill, and leave the
        // decision to Preflight.
        void WaitForApplicationProcesses(int milliseconds)
        {
            for(var clock=Stopwatch.StartNew();clock.ElapsedMilliseconds<milliseconds;Thread.Sleep(100))
                if(ApplicationProcessCount()==0)return;
        }
        /// <summary>앱 프로세스가 없으면 바로 참이다. 있으면 여유 시간만큼 기다린 뒤 다시 본다</summary>
        internal bool ApplicationsClosed(int milliseconds)
        {
            if (ApplicationProcessCount()==0) return true;
            WaitForApplicationProcesses(milliseconds);
            return ApplicationProcessCount()==0;
        }
        /// <summary>
        /// 「쓰던 판 열기」와 「한 번 더 켜 본다」(5절 설치기 표): 되돌린 쓰던 판을 다시 켠다. 옛 판 해시를 다시 맞추고, 되돌림 표시를 새로 써서
        /// 쓰던 앱이 실패 장면을 보이게 한다. 실패하면 예외를 던진다(창이 「쓰던 판 열기」를 남긴다)
        /// </summary>
        public void RelaunchPrevious(AutomaticUpdateSession session, string status)
        {
            RelaunchPrevious(session, status, CheckPendingBeforeRelaunch);
        }

        void RelaunchPrevious(AutomaticUpdateSession session, string status, Action checkBeforeLaunch)
        {
            if (session == null || (status != "rolled-back" && status != "unchanged")) throw new InvalidOperationException("쓰던 판을 다시 열 정보가 없어요.");
            VerifyPrevious(session);
            checkBeforeLaunch();
            Arrive("restored", session.Version);
            checkBeforeLaunch();
            WriteRecoveryMarker(session, status);
            checkBeforeLaunch();
            StartVerifiedProcess(Path.Combine(session.Directory, spec.ExecutableName), "--synk-update-recovery=" + session.Nonce, session.ExecutableSHA256, checkBeforeLaunch);
        }
        // Diagnostics name only this session's copies, the ones that blocked the update.
        List<string> RunningApplicationProcesses()
        {
            var rows=new List<string>();
            foreach(Process process in ApplicationProcessesInSession(CurrentSessionId()))
            {
                using(process)
                {
                    string started="?",file="?";
                    try { started=process.StartTime.ToUniversalTime().ToString("o",CultureInfo.InvariantCulture); } catch(Exception) { }
                    try { file=process.MainModule.FileName; } catch(Exception) { }
                    rows.Add(process.Id.ToString(CultureInfo.InvariantCulture)+" "+started+" "+file);
                }
            }
            return rows;
        }
        // The app consumes the recovery marker and the installer window closes right
        // after a restore, so this file is the only place the reason survives. It is
        // kept after a later success. A diagnostic must never change the update
        // outcome, so every failure while writing it is deliberately swallowed.
        internal void RecordUpdateFailure(string fromVersion,string stage,string outcome,Exception failure,Exception first,Exception markerFailure=null)
        {
            try
            {
                string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Diagnostics");EnsurePrivateDirectory(root);
                string destination=Path.Combine(root,spec.AppId+".last-update-failure.json");
                const string separator="\n--\n";
                var causes=new[] { first,failure,markerFailure }.Where(error=>error!=null).Select(error=>error.ToString()).ToArray();
                int available=6000-separator.Length*(causes.Length-1);
                // Small records stay complete. In an oversized record every cause retains its own excerpt.
                if(causes.Sum(text=>(long)text.Length)>available)
                {
                    int perCause=available/causes.Length;
                    for(int i=0;i<causes.Length;i++)
                        if(causes[i].Length>perCause)causes[i]=causes[i].Substring(0,perCause);
                }
                string detail=String.Join(separator,causes);
                WriteJson(destination,new UpdateFailureRecord { At=DateTime.UtcNow.ToString("o",CultureInfo.InvariantCulture),AppId=spec.AppId,FromVersion=fromVersion,ToVersion=spec.Version,Stage=stage,Outcome=outcome,ErrorType=failure.GetType().FullName,Message=failure.Message,Detail=detail,RunningProcesses=RunningApplicationProcesses() });
            }
            catch(Exception) { }
        }
        string WriteRecoveryMarker(AutomaticUpdateSession session,string status)
        {
            string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Recovery");EnsurePrivateDirectory(root);
            string destination=Path.Combine(root,spec.AppId+".json"),temporary=Path.Combine(root,session.Nonce+".tmp");DateTime now=DateTime.UtcNow;
            if(File.Exists(temporary))throw new IOException("되돌리기 실행 정보를 이미 썼어요.");
            WriteJson(destination,new RecoveryMarker { AppId=spec.AppId,Nonce=session.Nonce,FromVersion=session.Version,ToVersion=spec.Version,ExecutablePath=Path.Combine(session.Directory,spec.ExecutableName),ExecutableSHA256=session.ExecutableSHA256,AsarSHA256=session.AsarSHA256,InstallerSHA256=session.InstallerSHA256,CreatedAt=now.ToString("o",CultureInfo.InvariantCulture),ExpiresAt=now.AddMinutes(10).ToString("o",CultureInfo.InvariantCulture),Status=status },temporary);
            return destination;
        }
        void StartVerifiedProcess(string executable,string arguments,string expectedHash, Action beforeStart = null, Action processStarted = null)
        {
            using(var held=new FileStream(executable,FileMode.Open,FileAccess.Read,FileShare.Read)) {
                if(HashFile(executable)!=expectedHash)throw new IOException("다시 열 앱의 실행 파일을 확인하지 못했어요.");
                if (beforeStart != null) beforeStart();
                Process child=Process.Start(new ProcessStartInfo(executable,arguments) { WorkingDirectory=Path.GetDirectoryName(executable),UseShellExecute=false });
                if(child==null)throw new IOException("앱을 다시 열지 못했어요.");
                using(child){
                    if (processStarted != null) processStarted();
                    if(child.WaitForExit(2000)&&child.ExitCode!=0)throw new IOException("새 버전 앱을 열지 못했어요.");
                }
            }
        }
    }
}
