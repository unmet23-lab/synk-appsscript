using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace Synk.SignalInstaller
{
    public sealed partial class InstallerEngine
    {
        // Before backup, use a single bounded per-product startup receipt. Once
        // backup begins, the private transaction cache keeps its own crash evidence.
        sealed class InstallBreadcrumb
        {
            string file;
            string previous;

            internal InstallBreadcrumb(string guid)
            {
                try
                {
                    string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SYNK", "Installer", "Diagnostics", "Stages");
                    EnsurePrivateDirectory(root);
                    file = Path.Combine(root, Guid.Parse(guid).ToString("N") + ".txt");
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
                catch (System.Security.SecurityException) { }
            }

            internal void BeginBackup(string directory)
            {
                Mark("backup-started");
                file = Path.Combine(directory, "stage.txt");
                previous = null;
                Mark("BackingUp");
            }

            internal string Mark(string stage)
            {
                if (file != null && previous != stage)
                {
                    try { WriteStateText(file, stage); previous = stage; }
                    catch (IOException) { }
                    catch (UnauthorizedAccessException) { }
                    catch (System.Security.SecurityException) { }
                }
                return stage;
            }

            internal Action<InstallProgress> Track(Action<InstallProgress> report)
            {
                return delegate(InstallProgress progress) { Mark(progress.Stage.ToString()); report(progress); };
            }
        }

        string activeTransaction;
        string PendingPath
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",spec.Guid+".txt"); }
        }
        void CheckPendingTransaction()
        {
            RejectReparsePoints(Path.GetDirectoryName(PendingPath));
            if(File.Exists(PendingPath)&&activeTransaction==null&&!SettleInterruptedTransaction())
                throw UnfinishedTransaction();
        }
        FileAttributes? PendingAttributes()
        {
            try
            {
                RejectReparsePoints(Path.GetDirectoryName(PendingPath));
                try { return File.GetAttributes(PendingPath); }
                catch (FileNotFoundException) { return null; }
                catch (DirectoryNotFoundException) { return null; }
            }
            catch (IOException) { throw UnfinishedTransaction(); }
            catch (UnauthorizedAccessException) { throw UnfinishedTransaction(); }
            catch (System.Security.SecurityException) { throw UnfinishedTransaction(); }
        }
        // Speculative reads never settle. Only a definite absence permits early approval.
        bool PendingDefinitelyAbsent()
        {
            try { return !PendingAttributes().HasValue; }
            catch (InstallFailure) { return false; }
        }
        void CheckPendingForAutomaticHandoff(bool allowSettlement)
        {
            FileAttributes? attributes = PendingAttributes();
            if (!attributes.HasValue) return;
            FileAttributes type = attributes.Value & (FileAttributes.Directory | FileAttributes.ReparsePoint);
            if (type == FileAttributes.Directory)
                throw FailureKind.Tag(new InstallFailure("이번 설치의 복구 표시를 저장할 수 없어요. 설치를 멈추고 SYNK에 알려 주세요.", false, true), FailureKind.PendingWrite);
            if (!allowSettlement || type != 0 || activeTransaction != null || !SettleInterruptedTransaction() || !PendingDefinitelyAbsent())
                throw UnfinishedTransaction();
        }
        InstallFailure UnfinishedTransaction(UpdateBackup backup=null, bool stopped=true)
        {
            string message=backup==null?"지난번 설치를 되돌렸는지 아직 확인하지 못했어요. 다시 설치하지 말고 SYNK에 알려 주세요.":
                "이미 있는 복구 표시가 이번 설치의 것인지 확인할 수 없어요. 다시 설치하지 말고 아래 폴더를 그대로 둔 채 SYNK에 알려 주세요.\n되돌릴 원본: "+backup.Directory;
            return FailureKind.Tag(new InstallFailure(message+"\n되돌리기 안내: "+PendingPath+"\n"+RecoveryHelp,false,stopped),FailureKind.Pending);
        }
        const string RecoveryRequiredState = "recovery-required";
        internal const string RecoveryHelp = "복구 방법: 앱과 설치기를 닫은 뒤 설치 파일을 --recover 옵션으로 실행해 주세요.";

        // Explicit recovery only retires a marker. Never replay registry or file writes
        // from a journal read from disk. A mixed installation keeps its rollback copies.
        internal bool RecoverInterruptedTransaction()
        {
            try
            {
                return activeTransaction == null && ApplicationProcessCount() == 0 &&
                    (!PendingAttributes().HasValue || SettleInterruptedTransaction(true));
            }
            catch (Exception) { return false; }
        }

        bool MatchesRecoveryProduct(UpdateBackup backup)
        {
            if (!SamePath(backup.OriginalDirectory, ResolveDirectory()) || backup.Registry == null) return false;
            string[] keys = { RegistryKey, UninstallKey, @"Software\Classes\AppUserModelId\" + spec.AppId };
            if (backup.Registry.Count != keys.Length || !new HashSet<string>(keys, StringComparer.OrdinalIgnoreCase)
                .SetEquals(backup.Registry.Select(key => key.Name))) return false;
            string[] shortcuts = KnownShortcutPaths();
            if (backup.Shortcuts.Count != shortcuts.Length || !new HashSet<string>(shortcuts, StringComparer.OrdinalIgnoreCase)
                .SetEquals(backup.Shortcuts.Select(link => link.Path))) return false;
            foreach (string shortcut in shortcuts) ShortcutExists(shortcut);
            return true;
        }
        bool PendingAlreadyExists(IOException error)
        {
            // The create-only rename reports ERROR_FILE_EXISTS or ERROR_ALREADY_EXISTS when another
            // installer publishes first. A directory at the destination is not a marker.
            return (error.HResult==unchecked((int)0x80070050)||error.HResult==unchecked((int)0x800700B7))&&File.Exists(PendingPath);
        }
        void CheckPendingBeforeRelaunch()
        {
            RejectReparsePoints(Path.GetDirectoryName(PendingPath));
            FileAttributes attributes;
            try { attributes=File.GetAttributes(PendingPath); }
            catch(FileNotFoundException) { return; }
            catch(DirectoryNotFoundException) { return; }
            // An ordinary directory at this name prevented creating a marker. A file or
            // link could belong to another installer. Other lookup failures propagate.
            if((attributes&(FileAttributes.Directory|FileAttributes.ReparsePoint))!=FileAttributes.Directory)
                throw UnfinishedTransaction();
        }
        static InstallFailure PendingWriteFailed(UpdateBackup backup, bool stopped, Exception cause)
        {
            return FailureKind.Tag(new InstallFailure("이번 설치의 복구 표시를 저장하지 못했어요. 다시 설치하지 말고 아래 폴더를 그대로 둔 채 SYNK에 알려 주세요.\n되돌릴 원본: "+backup.Directory,false,stopped,cause),FailureKind.PendingWrite);
        }
        static readonly string[] ClosedStates = { "installed", "updated", "restored" };
        /// <summary>
        /// 거래를 연 설치기가 끝맺지 못하고 꺼졌을 때(전원이 나감, 강제 종료) 남은 표시를 가린다(2026-12-03 PC 0.5.26: 파일과 등록을 다 바꾼 뒤 끝맺기 전에 꺼져
        /// 그 뒤의 업데이트가 모두 막혔다). 그 설치기가 띄운 NSIS는 작업 개체(kill-on-close)와 함께 이미 끝났으므로, 지금 깔린 것이 거래의 목표 판과 그대로 같으면
        /// 설치를 마친 것으로, 거래 앞 모습과 그대로 같으면 되돌린 것으로 거래를 닫고 참을 돌려준다. 거래를 이미 닫고 표시만 지우기 전에 꺼졌으면 표시만 치운다.
        /// 그 설치기가 아직 돌 수 있거나, 거래가 되돌리다 멈춘 것이거나, 어느 쪽과도 같지 않거나, 무엇이든 확인하지 못하면 거짓이다(지금처럼 막는다)
        /// </summary>
        bool SettleInterruptedTransaction(bool explicitRecovery = false)
        {
            FileStream guard=null;string guardPath=PendingPath+".settling";
            try
            {
                // 같은 계정의 다른 Windows 세션 설치기(Local\ 뮤텍스는 세션마다 따로다)와 겹치지 않게, 가리는 동안 옆 잠금 파일을 혼자 쥔다. 쥐지 못하면 막는다.
                // 남의 표시를 지우는 길은 이 가리기뿐이므로, 잠금을 쥔 동안 표시는 사라지지도 바뀌지도 않는다(새 거래는 표시가 있으면 열리지 않는다).
                // 잠금 파일이 다른 곳을 가리키는 연결이면 열지 않는다. 열기만 하고 쓰지 않으며, 닫을 때도 잠금 파일의 이름만 지운다(DeleteOnClose는 연결 너머를 지운다)
                if(File.Exists(guardPath)&&(File.GetAttributes(guardPath)&FileAttributes.ReparsePoint)!=0)return false;
                guard=new FileStream(guardPath,FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);
                // 잠금을 기다리는 사이 다른 세션이 이미 가려 치웠으면 막을 것이 없다
                FileAttributes? marker = PendingAttributes();
                if (!marker.HasValue) return true;
                if ((marker.Value & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0) return false;
                string directory=File.ReadAllText(PendingPath).Trim();
                string cache=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Cache");
                if(String.IsNullOrWhiteSpace(directory)||!Path.IsPathRooted(directory)||!SamePath(Path.GetDirectoryName(Path.GetFullPath(directory)),cache))return false;
                RejectReparsePoints(directory);
                string journal = Path.Combine(directory,"transaction.json");
                if ((File.GetAttributes(journal) & FileAttributes.ReparsePoint) != 0) return false;
                var backup=ReadJson<UpdateBackup>(journal);
                if(backup==null||!SamePath(backup.Directory,directory)||backup.Files==null||backup.Shortcuts==null||OwnerMayBeRunning(backup))return false;
                if (explicitRecovery && !MatchesRecoveryProduct(backup)) return false;
                bool closed = ClosedStates.Contains(backup.State);
                if(!closed || explicitRecovery)
                {
                    if (!closed && backup.State != "installing" && !(explicitRecovery && backup.State == RecoveryRequiredState)) return false;
                    if(String.IsNullOrWhiteSpace(backup.OriginalDirectory)||backup.Registry==null||String.IsNullOrWhiteSpace(backup.TargetVersion)||backup.TargetFiles==null||backup.TargetFiles.Count==0)return false;
                    RejectReparsePoints(backup.OriginalDirectory);
                    // A previously committed outcome must match that specific snapshot.
                    // An open transaction, in contrast, may have ended on either side.
                    bool expectRestored = closed && backup.State == "restored";
                    string outcome = "installed";
                    if (expectRestored || !InstalledAsTarget(backup, explicitRecovery))
                    {
                        if (closed && !expectRestored) return false;
                        if (!OriginalDirectoryMatches(backup) || DifferenceFromBefore(backup) != null) return false;
                        outcome = "restored";
                    }
                    if (!closed)
                    {
                        backup.State=outcome;backup.SettledAt=DateTime.UtcNow.ToString("o",CultureInfo.InvariantCulture);
                        WriteJournal(backup);
                    }
                }
                if(File.ReadAllText(PendingPath).Trim()!=directory)return false;
                File.Delete(PendingPath);
                if (!explicitRecovery) CleanupSettledPayload(backup);
                return true;
            }
            catch(Exception) { return false; }
            finally { if(guard!=null) { guard.Dispose();try { File.Delete(guardPath); } catch(Exception) { } } }
        }
        static bool OriginalDirectoryMatches(UpdateBackup backup)
        {
            try
            {
                var attributes = File.GetAttributes(backup.OriginalDirectory);
                return backup.DirectoryExisted && (attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) == FileAttributes.Directory;
            }
            catch (FileNotFoundException) { return !backup.DirectoryExisted; }
            catch (DirectoryNotFoundException) { return !backup.DirectoryExisted; }
        }
        /// <summary>가린 거래의 되돌릴 사본을 치운다. 기록은 디스크에서 읽은 것이므로 기록에 적힌 사본 경로를 믿지 않는다. 바로가기 사본은 거래 폴더 바로 아래
        /// shortcut-N.lnk만, 앱 사본은 거래 폴더의 application 아래에서 연결을 거치지 않는 파일만 지운다. 무엇이든 확인하지 못하면 남겨 둔다</summary>
        static void CleanupSettledPayload(UpdateBackup backup)
        {
            try
            {
                string application=Path.Combine(backup.Directory,"application");
                foreach(var file in backup.Files)
                {
                    string target=Inside(application,file.RelativePath);
                    if(!File.Exists(target))continue;
                    RejectReparsePoints(Path.GetDirectoryName(target));
                    if((File.GetAttributes(target)&FileAttributes.ReparsePoint)==0)File.Delete(target);
                }
                for(int index=0;index<backup.Shortcuts.Count;index++)
                {
                    string copy=Path.Combine(backup.Directory,"shortcut-"+index.ToString(CultureInfo.InvariantCulture)+".lnk");
                    if(File.Exists(copy)&&(File.GetAttributes(copy)&FileAttributes.ReparsePoint)==0)File.Delete(copy);
                }
            }
            catch(Exception) { }
        }
        /// <summary>
        /// 시작 메뉴 바로가기와 남아 있는 바탕 화면 바로가기는 새 앱을 가리켜야 한다.
        /// 앞 판과 목표 판 모두에 없는 파일이 하나라도 있으면 설치가 끝났다고 보지 않는다.
        /// </summary>
        bool InstalledAsTarget(UpdateBackup backup, bool explicitRecovery)
        {
            try
            {
                if(!SamePath(CheckInstalled(backup.TargetVersion,backup.TargetFiles,delegate(InstallProgress progress) { }),backup.OriginalDirectory))return false;
                string executable=Path.Combine(backup.OriginalDirectory,spec.ExecutableName);
                foreach(string shortcut in KnownShortcutPaths())
                {
                    // Only a definitely absent Desktop link is optional. A directory,
                    // inaccessible entry or a link to another executable is not a match.
                    if (ShortcutExists(shortcut)) VerifyShortcut(shortcut, executable);
                    else
                    {
                        if (!SamePath(shortcut, DesktopShortcutPath())) return false;
                        if (backup.RequireDesktopShortcut ?? LegacyDesktopRequired(backup, shortcut, explicitRecovery)) return false;
                    }
                }
                var known=new HashSet<string>(backup.TargetFiles.Select(item=>item.Path).Concat(backup.Files.Select(item=>item.RelativePath)),StringComparer.OrdinalIgnoreCase);
                known.Add("Uninstall "+Path.GetFileNameWithoutExtension(spec.ExecutableName)+".exe");
                return Inventory(backup.OriginalDirectory,false).All(item=>known.Contains(item.RelativePath));
            }
            catch(Exception) { return false; }
        }
        bool LegacyDesktopRequired(UpdateBackup backup, string shortcut, bool explicitRecovery)
        {
            // Pre-policy NSIS installers preserved missing links on reinstalls
            // when the old executable and KeepShortcuts registration existed.
            var registration = backup.Registry.FirstOrDefault(key => String.Equals(key.Name, RegistryKey, StringComparison.OrdinalIgnoreCase));
            bool kept = backup.DirectoryExisted && backup.Files.Any(file => String.Equals(file.RelativePath, spec.ExecutableName, StringComparison.OrdinalIgnoreCase))
                && registration != null && registration.Exists && registration.Values.Any(value =>
                    String.Equals(value.Name, "KeepShortcuts", StringComparison.OrdinalIgnoreCase) && value.Text == "true");
            if (!kept) return true;
            return !explicitRecovery && backup.Shortcuts.Any(link => link.Exists && SamePath(link.Path, shortcut));
        }
        void CreatePending(string backupDirectory)
        {
            string directory = Path.GetDirectoryName(PendingPath);
            RejectReparsePoints(directory);
            CreateInstallerDirectory(directory);
            WriteStateText(PendingPath, backupDirectory, createNew: true);
        }

        internal static InstallFailure ConfirmRecoveryBarrier(UpdateBackup backup, string pendingDirectory, bool stopped)
        {
            try
            {
                FlushDirectory(backup.Directory, FileAddFile); // transaction.json
                FlushDirectory(Path.GetDirectoryName(backup.Directory), FileAddSubdirectory); // new transaction folder
                FlushDirectory(pendingDirectory, FileAddFile); // product's Pending marker
                // Another product may have just created one of these names without yet
                // flushing its parent. Confirm the private hierarchy before any app mutation.
                string installerDirectory = Path.GetDirectoryName(pendingDirectory);
                FlushDirectory(installerDirectory, FileAddSubdirectory, FileAddFile); // Cache and Pending
                FlushDirectory(Path.GetDirectoryName(installerDirectory), FileAddSubdirectory, FileAddFile); // SYNK's Installer
                return null;
            }
            catch(Exception error)
            {
                if (!(error is IOException || error is UnauthorizedAccessException)) throw;
                return FailureKind.Tag(new InstallFailure("이번 설치의 복구 표시를 디스크에 저장했는지 확인하지 못했어요. 다시 설치하지 말고 아래 폴더를 그대로 둔 채 SYNK에 알려 주세요.\n되돌릴 원본: "+backup.Directory,false,stopped,error),FailureKind.PendingSync);
            }
        }

        /// <summary>거래 기록을 옆 파일에 다 쓴 뒤 바꿔 끼운다. 쓰다 꺼져도 앞 기록이나 새 기록 가운데 하나가 온전히 남는다</summary>
        static void WriteJournal(UpdateBackup backup)
        {
            WriteJson(Path.Combine(backup.Directory,"transaction.json"), backup);
        }
        /// <summary>거래를 연 설치기가 아직 돌 수 있으면 참이다. 같은 번호의 프로세스가 같은 시각에 시작했거나, 기록에 번호나 시각이 없거나, 시작 시각을 읽지 못하면 돈다고 본다</summary>
        static bool OwnerMayBeRunning(UpdateBackup backup)
        {
            if(backup.OwnerProcessId<=0||backup.OwnerStartTicks<=0)return true;
            Process owner;
            try { owner=Process.GetProcessById(backup.OwnerProcessId); }
            catch(ArgumentException) { return false; }
            catch(Exception) { return true; }
            using(owner)
            {
                try { return owner.HasExited?false:owner.StartTime.ToUniversalTime().Ticks==backup.OwnerStartTicks; }
                catch(Exception) { return true; }
            }
        }
        internal void BeginTransaction(UpdateBackup backup, bool requireDesktopShortcut = true)
        {
            CheckPendingTransaction();
            // 이 설치기가 거래 도중 꺼지면 다음 설치기가 결과를 가릴 수 있게, 바꾸려는 판과 이 프로세스를 함께 적는다
            backup.TargetVersion=spec.Version;
            backup.RequireDesktopShortcut=requireDesktopShortcut;
            backup.TargetFiles=spec.Files.Select(item=>new InstallFile { Path=item.Path,SHA256=item.SHA256,Bytes=item.Bytes }).ToList();
            using(Process self=Process.GetCurrentProcess()) { backup.OwnerProcessId=self.Id;backup.OwnerStartTicks=self.StartTime.ToUniversalTime().Ticks; }
            backup.State="installing";WriteJournal(backup);
            try
            {
                CreatePending(backup.Directory);
            }
            catch(IOException error)
            {
                // A different session may have published its marker since the initial check.
                if(PendingAlreadyExists(error))throw UnfinishedTransaction();
                throw PendingWriteFailed(backup,true,error);
            }
            catch(UnauthorizedAccessException error) { throw PendingWriteFailed(backup,true,error); }
            // The marker now exists. On a failed metadata flush keep it and its journal,
            // and refuse to mutate or relaunch just as for another unresolved transaction.
            InstallFailure syncFailure=ConfirmRecoveryBarrier(backup,Path.GetDirectoryName(PendingPath),true);
            if(syncFailure!=null)throw syncFailure;
            activeTransaction=backup.Directory;
        }
        void EndTransaction(UpdateBackup backup,string state)
        {
            backup.State=state;WriteJournal(backup);
            if(activeTransaction==backup.Directory&&File.ReadAllText(PendingPath)==backup.Directory)File.Delete(PendingPath);
            activeTransaction=null;
        }
        InstallFailure RecoveryRequired(UpdateBackup backup,Exception error)
        {
            activeTransaction=null;
            bool stopped=!(error is InstallFailure)||((InstallFailure)error).BackendStopped;
            if(backup!=null) { backup.State=RecoveryRequiredState;try { WriteJournal(backup); }catch(IOException){}catch(UnauthorizedAccessException){} }
            if(backup!=null)
            {
                bool hasMarker=File.Exists(PendingPath);
                if(hasMarker)
                {
                    try { if(File.ReadAllText(PendingPath)!=backup.Directory)return UnfinishedTransaction(backup,stopped); }
                    catch(FileNotFoundException) { hasMarker=false; }
                    catch(DirectoryNotFoundException) { hasMarker=false; }
                    catch(IOException) { return UnfinishedTransaction(backup,stopped); }
                    catch(UnauthorizedAccessException) { return UnfinishedTransaction(backup,stopped); }
                }
                if(!hasMarker)
                {
                    try { CreatePending(backup.Directory); }
                    catch(IOException writeError)
                    {
                        if(PendingAlreadyExists(writeError))return UnfinishedTransaction(backup,stopped);
                        return PendingWriteFailed(backup,stopped,writeError);
                    }
                    catch(UnauthorizedAccessException writeError) { return PendingWriteFailed(backup,stopped,writeError); }
                }
                InstallFailure syncFailure=ConfirmRecoveryBarrier(backup,Path.GetDirectoryName(PendingPath),stopped);
                if(syncFailure!=null)return syncFailure;
            }
            return new InstallFailure("설치가 끝나지 않았어요. 앱 파일이 일부 바뀌었을 수 있어 다시 설치하지 못하게 막았어요. 계정과 앱 기록은 그대로예요.\n되돌릴 원본: "+(backup==null?"생성 전":backup.Directory)+"\n"+RecoveryHelp+"\nSYNK에 이 내용을 알려 주세요.\n"+error.Message,false,stopped);
        }
        public string Install(Action<InstallProgress> progress) { return InstallWithDeadline(progress,BackendProcess.DeadlineMilliseconds); }
        internal string InstallWithDeadline(Action<InstallProgress> progress,int deadline)
        {
            var breadcrumb = new InstallBreadcrumb(spec.Guid);
            breadcrumb.Mark("preflight");
            progress = breadcrumb.Track(progress);
            string directory=Preflight();UpdateBackup backup=null;bool started=false;
            try
            {
                backup=BackupPrevious(new AutomaticUpdateSession { Directory=directory },progress,breadcrumb);
                // 장치 2(1-가 구현 설계 2절): 백업하는 동안 앱이 켜졌으면 표시를 쓰기 전에 다시 시도할 수 있는 실패로 끝내고 백업 사본을 치운다
                if(!ApplicationsClosed(ProcessExitGraceMilliseconds)){TryCleanupBackupPayload(backup);throw FailureKind.Tag(new InvalidOperationException(Short+"가 켜져 있어요.\n작업을 저장하고 "+Short+"를 닫은 뒤 다시 설치해 주세요."),FailureKind.AppRunning);}
                breadcrumb.Mark("begin-transaction");
                BeginTransaction(backup);started=true;
                RunPayloadBackend(progress, deadline, false);
                string result = VerifyInstalled(progress);
                breadcrumb.Mark("commit");
                EndTransaction(backup,"installed");breadcrumb.Mark("installed");TryCleanupBackupPayload(backup);return result;
            }
            catch(Exception error)
            {
                if(!started)throw;
                var failure=error as InstallFailure;
                if(failure!=null&&!failure.BackendStopped)throw RecoveryRequired(backup,error);
                try
                {
                    breadcrumb.Mark("Restoring");
                    RestorePrevious(backup,progress);
                    EndTransaction(backup,"restored");breadcrumb.Mark("restored");TryCleanupBackupPayload(backup);
                }
                catch(Exception recoveryError) { throw RecoveryRequired(backup,recoveryError); }
                // 되돌린 뒤의 실패: 원래 종류(시간 초과, 앱이 켜짐 따위)가 있으면 지키고, 없으면 「되돌림」으로 붙인다(Platform 새 창이 문장을 고른다)
                string kind=FailureKind.Of(error)??(failure!=null&&failure.Message.StartsWith("설치 제한 시간",StringComparison.Ordinal)?FailureKind.Timeout:FailureKind.Restored);
                throw FailureKind.Tag(new InstallFailure(error.Message+"\n"+(backup.DirectoryExisted?"이전 앱 파일·설치 등록·바로가기를 되돌렸어요.":"덜 설치된 파일·설치 등록·바로가기를 지웠어요.")+" 계정과 앱 기록은 그대로예요. 다시 해 보거나 닫아도 돼요.",true,true),kind);
            }
        }

        internal static readonly TimeSpan StaleCacheAge = TimeSpan.FromHours(24);

        /// <summary>수동 설치를 열 때 설치를 기다리게 하지 않고 뒤에서 묵은 캐시를 치운다. 무슨 일이 나도 설치는 그대로 간다</summary>
        internal static void CleanupStaleCacheInBackground()
        {
            try
            {
                var worker = new Thread(delegate() { try { CleanupStaleCache(); } catch (Exception) { } });
                worker.IsBackground = true;
                worker.Priority = ThreadPriority.BelowNormal;
                worker.Name = "SYNK stale installer cache cleanup";
                worker.Start();
            }
            catch (Exception) { }
        }

        internal static int CleanupStaleCache()
        {
            try
            {
                string installer = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SYNK", "Installer");
                return CleanupStaleCache(Path.Combine(installer, "Cache"), Path.Combine(installer, "Pending"), StaleCacheAge);
            }
            catch (Exception) { return 0; }
        }

        /// <summary>
        /// Installer\Cache 아래에서 주인이 없고 오래된 폴더만 지운다(설치 시험과 지난 설치가 거래 기록 폴더와 풀어 둔 setup.exe를 쌓아 두었다).
        /// 닫힌 거래(installed · updated · restored)이면서 연 설치기가 끝났고 폴더와 기록이 maxAge보다 오래된 것, 또는 기록 없이 비었거나
        /// .exe 하나만 든 오래된 추출 폴더만 지운다. Pending 표시가 가리키는 폴더, 열린 거래, 읽지 못한 기록, 연결(ReparsePoint)은 건드리지 않는다.
        /// Pending을 읽지 못하거나 그 안에 연결이 있으면 아무것도 지우지 않는다. 지운 폴더 수를 돌려준다.
        /// 검사와 삭제가 같은 대상에 닿도록 Cache와 지울 폴더를 삭제 공유 없이 핸들로 붙잡고(바꿔치기 · 이름 바꾸기 · 정션 교체가 막힌다),
        /// 핸들로 속성과 실제 경로를 확인한 뒤 그 핸들에서 지운다
        /// </summary>
        internal static int CleanupStaleCache(string cacheRoot, string pendingRoot, TimeSpan maxAge)
        {
            int removed = 0;
            try
            {
                if (maxAge < TimeSpan.Zero || !Directory.Exists(cacheRoot)) return 0;
                RejectReparsePoints(cacheRoot);
                HashSet<string> protectedDirs = PendingTransactionDirectories(pendingRoot);
                if (protectedDirs == null) return 0;
                DateTime cutoff = DateTime.UtcNow - maxAge;
                CacheHandleInfo rootInfo;
                using (SafeFileHandle root = PinCacheDirectory(cacheRoot, LongCachePath(cacheRoot), false, out rootInfo))
                {
                    string rootFinal = CacheFinalPath(root);
                    foreach (string folder in Directory.GetDirectories(rootFinal))
                    {
                        try { if (RemoveStaleCacheFolder(cacheRoot, rootFinal, Path.GetFileName(folder), protectedDirs, cutoff)) removed++; }
                        catch (Exception) { }
                    }
                }
            }
            catch (Exception) { }
            return removed;
        }

        /// <summary>시험 전용: 묵은 폴더나 그 하위 폴더를 붙잡은 직후에 불린다(붙잡은 뒤 폴더가 정션으로 바뀌는 경쟁을 재현한다). 운영에서는 늘 null</summary>
        internal static Action<string> CachePinnedHookForTest;

        static string CacheKey(string path) { return Path.GetFullPath(path).TrimEnd('\\'); }

        /// <summary>Pending\*.txt가 가리키는 거래 폴더. 폴더가 없으면 빈 모음, 무엇이든 확인하지 못하면 null(지우지 않는다)</summary>
        static HashSet<string> PendingTransactionDirectories(string pendingRoot)
        {
            var directories = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            try
            {
                FileAttributes attributes;
                try { attributes = File.GetAttributes(pendingRoot); }
                catch (FileNotFoundException) { return directories; }
                catch (DirectoryNotFoundException) { return directories; }
                if ((attributes & FileAttributes.ReparsePoint) != 0 || (attributes & FileAttributes.Directory) == 0) return null;
                RejectReparsePoints(pendingRoot);
                foreach (string entry in Directory.GetFileSystemEntries(pendingRoot))
                {
                    FileAttributes entryAttributes = File.GetAttributes(entry);
                    if ((entryAttributes & FileAttributes.ReparsePoint) != 0) return null;
                    if (!entry.EndsWith(".txt", StringComparison.OrdinalIgnoreCase)) continue;
                    if ((entryAttributes & FileAttributes.Directory) != 0) return null;
                    string target = File.ReadAllText(entry).Trim();
                    if (String.IsNullOrWhiteSpace(target) || !Path.IsPathRooted(target)) return null;
                    directories.Add(CacheKey(target));
                    // 짧은 이름(8.3)으로 적힌 표시도 실제 경로와 맞춰 본다
                    directories.Add(LongCachePath(target));
                }
                return directories;
            }
            catch (Exception) { return null; }
        }

        static bool RemoveStaleCacheFolder(string cacheRoot, string rootFinal, string name, HashSet<string> protectedDirs, DateTime cutoff)
        {
            string folder = rootFinal + "\\" + name;
            if (protectedDirs.Contains(CacheKey(Path.Combine(cacheRoot, name))) || protectedDirs.Contains(CacheKey(folder))) return false;
            CacheHandleInfo info;
            SafeFileHandle pinned;
            // 연결이거나 다른 곳으로 옮겨졌거나 누가 쓰고 있으면 열지 못한다. 그러면 건드리지 않는다
            try { pinned = PinCacheDirectory(folder, folder, true, out info); }
            catch (IOException) { return false; }
            using (pinned)
            {
                if (CachePinnedHookForTest != null) CachePinnedHookForTest(folder);
                if (info.LastWriteUtc > cutoff) return false;
                FileSystemInfo[] journals = new DirectoryInfo(folder).GetFileSystemInfos("transaction.json");
                // 대소문자를 가리는 폴더에 기록이 둘 이상 보이면 무엇이 진짜인지 모르므로 건드리지 않는다
                if (journals.Length > 1) return false;
                if (journals.Length == 1)
                {
                    // NTFS가 돌려준 실제 이름으로 경로를 만든다(최종 경로를 대소문자까지 그대로 대조한다)
                    string journalName = journals[0].Name;
                    string journal = folder + "\\" + journalName;
                    UpdateBackup backup;
                    try
                    {
                        CacheHandleInfo journalInfo;
                        // 읽는 동안 기록을 바꾸거나 지우거나 바꿔치지 못하게 읽기 공유만 연다. 연결이나 폴더면 여기서 거절된다
                        using (OpenCacheFile(journal, CacheReadAttributes, CacheShareRead, journal, out journalInfo))
                        {
                            if (journalInfo.LastWriteUtc > cutoff) return false;
                            backup = ReadJson<UpdateBackup>(journal);
                        }
                    }
                    catch (Exception) { return false; }
                    if (backup == null || !ClosedStates.Contains(backup.State) || String.IsNullOrWhiteSpace(backup.Directory) ||
                        !(SamePath(backup.Directory, folder) || SamePath(backup.Directory, Path.Combine(cacheRoot, name)) ||
                          String.Equals(LongCachePath(backup.Directory), folder, StringComparison.OrdinalIgnoreCase)) ||
                        OwnerMayBeRunning(backup)) return false;
                    if (!NoLinksBelow(new DirectoryInfo(folder))) return false;
                    // 기록은 마지막에 지운다. 도중에 꺼지면 기록이 남아 다음에 다시 가린다
                    DeletePinnedContents(folder, journalName);
                    DeleteCacheFile(journal);
                    MarkForDeletion(pinned, info.Attributes);
                    return true;
                }
                // 기록이 없는 폴더: 비었거나 setup.exe 같은 .exe 하나만 든 추출 폴더만 본다
                FileSystemInfo[] entries = new DirectoryInfo(folder).GetFileSystemInfos();
                if (entries.Length > 1) return false;
                if (entries.Length == 1)
                {
                    FileSystemInfo executable = entries[0];
                    if ((executable.Attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0 ||
                        !String.Equals(Path.GetExtension(executable.Name), ".exe", StringComparison.OrdinalIgnoreCase)) return false;
                    // 돌고 있거나 누가 연 .exe는 배타적으로 열리지 않는다(OpenCacheFileForDelete). 그러면 속성도 건드리지 않고 폴더째 남긴다
                    try
                    {
                        CacheHandleInfo executableInfo;
                        using (SafeFileHandle handle = OpenCacheFileForDelete(folder + "\\" + executable.Name, out executableInfo))
                        {
                            if (executableInfo.LastWriteUtc > cutoff) return false;
                            MarkForDeletion(handle, executableInfo.Attributes);
                        }
                    }
                    catch (IOException) { return false; }
                    catch (UnauthorizedAccessException) { return false; }
                }
                MarkForDeletion(pinned, info.Attributes);
                return true;
            }
        }

        /// <summary>아래 어디에도 연결(정션 · 심볼릭 링크)이 없으면 참이다. 연결 안으로는 들어가지 않는다</summary>
        static bool NoLinksBelow(DirectoryInfo directory)
        {
            foreach (FileSystemInfo entry in directory.GetFileSystemInfos())
            {
                if ((entry.Attributes & FileAttributes.ReparsePoint) != 0) return false;
                var child = entry as DirectoryInfo;
                if (child != null && !NoLinksBelow(child)) return false;
            }
            return true;
        }

        /// <summary>
        /// 붙잡은 폴더 안을 비운다(skipName은 남긴다). 하위 폴더도 삭제 공유 없이 붙잡고 실제 경로를 확인한 뒤 그 핸들에서 지운다.
        /// 연결 · 하드 링크 · 옮겨진 폴더를 만나면 IOException으로 멈춘다
        /// </summary>
        static void DeletePinnedContents(string directoryFinal, string skipName)
        {
            foreach (FileSystemInfo entry in new DirectoryInfo(directoryFinal).GetFileSystemInfos())
            {
                if (skipName != null && String.Equals(entry.Name, skipName, StringComparison.Ordinal)) continue;
                if ((entry.Attributes & FileAttributes.ReparsePoint) != 0) throw new IOException("Refusing to follow a link in the installer cache.");
                string child = directoryFinal + "\\" + entry.Name;
                if ((entry.Attributes & FileAttributes.Directory) != 0)
                {
                    CacheHandleInfo info;
                    using (SafeFileHandle handle = PinCacheDirectory(child, child, true, out info))
                    {
                        if (CachePinnedHookForTest != null) CachePinnedHookForTest(child);
                        DeletePinnedContents(child, null);
                        MarkForDeletion(handle, info.Attributes);
                    }
                }
                else DeleteCacheFile(child);
            }
        }

        /// <summary>폴더를 삭제 공유 없이 붙잡는다(닫기 전까지 지우기 · 이름 바꾸기 · 정션 교체가 막힌다). 연결이면 IOException</summary>
        internal static SafeFileHandle PinCacheFolder(string cacheRoot, string folderName)
        {
            CacheHandleInfo info;
            string child = PinnedChildPath(cacheRoot, folderName);
            return PinCacheDirectory(child, child, true, out info);
        }

        /// <summary>
        /// 부모 폴더를 붙잡아 커널이 정한 최종 경로를 얻고 그 뒤에 이름을 붙인다. 부모(호출자가 넘긴 문자열)만 대소문자 차이를 허용하고,
        /// 붙인 이름은 아래에서 대소문자까지 그대로(Ordinal) 대조된다
        /// </summary>
        static string PinnedChildPath(string parent, string name)
        {
            CacheHandleInfo parentInfo;
            using (SafeFileHandle handle = PinCacheDirectory(parent, LongCachePath(parent), false, out parentInfo))
                return CacheFinalPath(handle) + "\\" + name;
        }

        /// <summary>시험 전용: 파일을 연결을 따라가지 않고 열어 커널이 정한 최종 경로를 돌려준다</summary>
        internal static string CacheFinalPathForTest(string path)
        {
            using (SafeFileHandle handle = CacheOpenFile(path, CacheReadAttributes, CacheShareRead | CacheShareWrite | CacheShareDelete, IntPtr.Zero, CacheOpenExisting, CacheOpenReparsePoint, IntPtr.Zero))
            {
                if (handle.IsInvalid) throw new IOException("Could not open a test path (Win32 " + Marshal.GetLastWin32Error() + ").");
                return CacheFinalPath(handle);
            }
        }

        /// <summary>시험 전용: 캐시 파일을 열어 실제 최종 경로가 expectedFinal과 대소문자까지 같은지 본다. 다르면 IOException</summary>
        internal static void CheckCacheFileForTest(string path, string expectedFinal)
        {
            CacheHandleInfo info;
            using (OpenCacheFile(path, CacheReadAttributes, CacheShareRead | CacheShareWrite | CacheShareDelete, expectedFinal, out info)) { }
        }

        /// <summary>붙잡은 핸들로 폴더와 그 안을 지운다. 연결 · 하드 링크를 만나면 따라가지 않고 IOException으로 멈춘다</summary>
        internal static void DeletePinnedCacheFolder(string cacheRoot, string folderName)
        {
            CacheHandleInfo info;
            string child = PinnedChildPath(cacheRoot, folderName);
            using (SafeFileHandle handle = PinCacheDirectory(child, child, true, out info))
            {
                DeletePinnedContents(CacheFinalPath(handle), null);
                MarkForDeletion(handle, info.Attributes);
            }
        }

        static void DeleteCacheFile(string path)
        {
            CacheHandleInfo info;
            using (SafeFileHandle handle = OpenCacheFileForDelete(path, out info))
                MarkForDeletion(handle, info.Attributes);
        }

        /// <summary>
        /// 지울 파일을 배타적으로(공유 0) 연다. 다른 프로그램이 연 파일은 ERROR_SHARING_VIOLATION으로 열리지 않는다.
        /// 읽기 전용이 아니면 쓰기 권한도 청해, 실행 이미지로 매핑된 .exe(핸들을 닫고 돌고 있는 setup.exe)도 여기서 거절된다.
        /// 읽기 전용 파일은 쓰기를 청할 수 없어 MarkForDeletion이 지우기에 실패하면 속성을 원래대로 되돌린다
        /// </summary>
        static SafeFileHandle OpenCacheFileForDelete(string path, out CacheHandleInfo info)
        {
            CacheHandleInfo probe;
            using (OpenCacheFile(path, CacheReadAttributes, CacheShareRead | CacheShareWrite | CacheShareDelete, path, out probe)) { }
            uint access = CacheReadAttributes | CacheWriteAttributes | CacheDeleteAccess;
            SafeFileHandle handle;
            if ((probe.Attributes & CacheAttributeReadOnly) == 0)
            {
                int code;
                handle = TryOpenCacheFile(path, access | CacheWriteData, 0, path, out info, out code);
                // 내용 쓰기만 ACL로 막힌 파일(ERROR_ACCESS_DENIED)은 쓰기를 빼고 한 번 더 연다. 실행 중이거나 누가 연 파일(ERROR_SHARING_VIOLATION)은
                // 다시 열지 않고 그대로 거절한다. 쓰기 없이 열린 실행 이미지는 보통 삭제(MarkForDeletion)를 커널이 거절한다
                if (handle == null)
                {
                    if (code != CacheErrorAccessDenied) throw new IOException("Could not open an installer cache file (Win32 " + code + ").");
                    handle = OpenCacheFile(path, access, 0, path, out info);
                }
            }
            else handle = OpenCacheFile(path, access, 0, path, out info);
            if (info.IndexHigh != probe.IndexHigh || info.IndexLow != probe.IndexLow || info.VolumeSerial != probe.VolumeSerial ||
                (info.Attributes & CacheAttributeReadOnly) != (probe.Attributes & CacheAttributeReadOnly))
            {
                handle.Dispose();
                throw new IOException("An installer cache file changed while it was being opened.");
            }
            return handle;
        }

        /// <summary>
        /// 폴더를 연결을 따라가지 않고 삭제 공유 없이 연다. 그 핸들이 열려 있는 동안 폴더를 지우거나 이름을 바꿀 수 없다.
        /// 지울 폴더(forDelete)는 읽기 공유만 주어 다른 프로그램이 쓰기 · 삭제 권한으로 열지 못한다. Cache 루트는 다른 설치기가 새 폴더를 만들 수 있게 쓰기 공유를 둔다.
        /// 공유 모드는 FILE_WRITE_ATTRIBUTES만 청한 핸들을 막지 못해 빈 폴더가 정션으로 바뀔 수는 있다. 그래서 이 안의 모든 자식은
        /// 열자마자 GetFinalPathNameByHandleW가 붙잡은 부모 경로 + 이름과 같은지 보고, 다르면 아무것도 바꾸지 않고 멈춘다.
        /// 폴더가 아니거나 연결이거나 실제 경로가 expectedFinal과 다르면 IOException
        /// </summary>
        static SafeFileHandle PinCacheDirectory(string path, string expectedFinal, bool forDelete, out CacheHandleInfo info)
        {
            uint access = CacheListDirectory | CacheReadAttributes | (forDelete ? CacheWriteAttributes | CacheDeleteAccess : 0);
            uint share = forDelete ? CacheShareRead : CacheShareRead | CacheShareWrite;
            SafeFileHandle handle = CacheOpenFile(path, access, share, IntPtr.Zero, CacheOpenExisting,
                CacheBackupSemantics | CacheOpenReparsePoint, IntPtr.Zero);
            if (handle.IsInvalid) { int code = Marshal.GetLastWin32Error(); handle.Dispose(); throw new IOException("Could not pin an installer cache folder (Win32 " + code + ")."); }
            try
            {
                if (!CacheGetInfo(handle, out info)) throw new IOException("Could not read an installer cache folder (Win32 " + Marshal.GetLastWin32Error() + ").");
                if ((info.Attributes & CacheAttributeDirectory) == 0 || (info.Attributes & CacheAttributeReparsePoint) != 0)
                    throw new IOException("Refusing to follow a link in the installer cache.");
                // Cache 루트(forDelete가 아님)만 호출자 문자열의 대소문자 차이를 허용한다. 그 아래는 붙잡은 부모의 최종 경로 + NTFS가 준
                // 실제 이름이므로 대소문자까지 같아야 한다(대소문자를 가리는 폴더에서 정션 너머의 다른 대소문자 경로를 막는다)
                if (!String.Equals(CacheFinalPath(handle), expectedFinal.TrimEnd('\\'), forDelete ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase))
                    throw new IOException("An installer cache folder resolved outside its expected place.");
                return handle;
            }
            catch { handle.Dispose(); throw; }
        }

        /// <summary>
        /// 파일을 연결을 따라가지 않고 연다. 폴더 · 연결 · 다른 이름이 붙은 하드 링크이거나, 중간 폴더가 정션으로 바뀌어
        /// 실제 경로(GetFinalPathNameByHandleW)가 expectedFinal과 다르면 IOException. 확인은 핸들로 무엇을 바꾸기 전에 끝난다
        /// </summary>
        static SafeFileHandle OpenCacheFile(string path, uint access, uint share, string expectedFinal, out CacheHandleInfo info)
        {
            int code;
            SafeFileHandle handle = TryOpenCacheFile(path, access, share, expectedFinal, out info, out code);
            if (handle == null) throw new IOException("Could not open an installer cache file (Win32 " + code + ").");
            return handle;
        }

        /// <summary>OpenCacheFile과 같되 열기 자체가 실패하면 null과 Win32 오류 번호를 돌려준다. 열린 뒤의 확인 실패는 IOException</summary>
        static SafeFileHandle TryOpenCacheFile(string path, uint access, uint share, string expectedFinal, out CacheHandleInfo info, out int code)
        {
            info = default(CacheHandleInfo);
            SafeFileHandle handle = CacheOpenFile(path, access, share, IntPtr.Zero, CacheOpenExisting, CacheOpenReparsePoint, IntPtr.Zero);
            if (handle.IsInvalid) { code = Marshal.GetLastWin32Error(); handle.Dispose(); return null; }
            code = 0;
            try
            {
                if (!CacheGetInfo(handle, out info)) throw new IOException("Could not read an installer cache file (Win32 " + Marshal.GetLastWin32Error() + ").");
                if ((info.Attributes & (CacheAttributeDirectory | CacheAttributeReparsePoint)) != 0) throw new IOException("Refusing to delete a link in the installer cache.");
                if (info.Links > 1) throw new IOException("Refusing to touch a hard-linked file in the installer cache.");
                // 파일은 늘 붙잡은 부모의 최종 경로 + NTFS가 준 실제 이름으로 대조하므로 대소문자까지 같아야 한다
                if (!String.Equals(CacheFinalPath(handle), expectedFinal.TrimEnd('\\'), StringComparison.Ordinal))
                    throw new IOException("An installer cache file resolved outside its expected place.");
                return handle;
            }
            catch { handle.Dispose(); throw; }
        }

        /// <summary>
        /// 열린 핸들 자체에 보통 삭제(FileDispositionInfo)를 건다(핸들을 닫으면 사라진다). POSIX 삭제는 쓰지 않는다:
        /// 보통 삭제는 실행 이미지로 매핑된 파일을 커널이 거절해 돌고 있는 setup.exe가 남는다.
        /// 삭제를 막는 읽기 전용 속성만 잠깐 풀고, 그래도 지우지 못하면 원래 속성으로 되돌린 뒤 IOException
        /// </summary>
        static void MarkForDeletion(SafeFileHandle handle, uint attributes)
        {
            byte delete = 1;
            if ((attributes & CacheAttributeReadOnly) == 0)
            {
                if (!CacheSetDisposition(handle, CacheFileDispositionInfo, ref delete, 1))
                    throw new IOException("Could not delete an installer cache entry (Win32 " + Marshal.GetLastWin32Error() + ").");
                return;
            }
            // SetFileInformationByHandle(FileBasicInfo)로 바꿀 수 있는 비트만 다룬다(압축 · 연결 같은 비트가 섞이면 설정이 거절된다)
            uint settable = attributes & CacheSettableAttributes;
            uint cleared = settable & ~CacheAttributeReadOnly;
            var basic = new CacheBasicInfo { FileAttributes = cleared == 0 ? CacheAttributeNormal : cleared };
            if (!CacheSetBasicInfo(handle, CacheFileBasicInfo, ref basic, Marshal.SizeOf(typeof(CacheBasicInfo))))
                throw new IOException("Could not clear installer cache attributes (Win32 " + Marshal.GetLastWin32Error() + ").");
            if (CacheSetDisposition(handle, CacheFileDispositionInfo, ref delete, 1)) return;
            int code = Marshal.GetLastWin32Error();
            var original = new CacheBasicInfo { FileAttributes = settable };
            CacheSetBasicInfo(handle, CacheFileBasicInfo, ref original, Marshal.SizeOf(typeof(CacheBasicInfo)));
            throw new IOException("Could not delete an installer cache entry (Win32 " + code + ").");
        }

        static string CacheFinalPath(SafeFileHandle handle)
        {
            var buffer = new System.Text.StringBuilder(1024);
            uint length = CacheGetFinalPathName(handle, buffer, (uint)buffer.Capacity, 0);
            if (length >= buffer.Capacity)
            {
                buffer = new System.Text.StringBuilder((int)length + 1);
                length = CacheGetFinalPathName(handle, buffer, (uint)buffer.Capacity, 0);
            }
            if (length == 0 || length >= buffer.Capacity) throw new IOException("Could not resolve an installer cache path (Win32 " + Marshal.GetLastWin32Error() + ").");
            return StripLongPathPrefix(buffer.ToString(0, (int)length)).TrimEnd('\\');
        }

        static string StripLongPathPrefix(string path)
        {
            if (path.StartsWith(@"\\?\UNC\", StringComparison.OrdinalIgnoreCase)) return @"\\" + path.Substring(8);
            if (path.StartsWith(@"\\?\", StringComparison.Ordinal)) return path.Substring(4);
            return path;
        }

        /// <summary>전체 경로를 긴 이름으로 바꾼다. 없는 경로이면 전체 경로 그대로</summary>
        static string LongCachePath(string path)
        {
            string full = CacheKey(path);
            var buffer = new System.Text.StringBuilder(1024);
            uint length = CacheGetLongPathName(full, buffer, (uint)buffer.Capacity);
            return length > 0 && length < buffer.Capacity ? StripLongPathPrefix(buffer.ToString(0, (int)length)).TrimEnd('\\') : full;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct CacheHandleInfo
        {
            public uint Attributes, CreationLow, CreationHigh, AccessLow, AccessHigh, WriteLow, WriteHigh, VolumeSerial, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
            public DateTime LastWriteUtc { get { return DateTime.FromFileTimeUtc(((long)WriteHigh << 32) | WriteLow); } }
        }
        [StructLayout(LayoutKind.Sequential)]
        struct CacheBasicInfo { public long CreationTime, LastAccessTime, LastWriteTime, ChangeTime; public uint FileAttributes; }

        const uint CacheListDirectory = 0x1, CacheWriteData = 0x2, CacheReadAttributes = 0x80, CacheWriteAttributes = 0x100, CacheDeleteAccess = 0x10000;
        const int CacheErrorAccessDenied = 5;
        const uint CacheShareRead = 1, CacheShareWrite = 2, CacheShareDelete = 4, CacheOpenExisting = 3;
        const uint CacheBackupSemantics = 0x02000000, CacheOpenReparsePoint = 0x00200000;
        const uint CacheAttributeReadOnly = 0x1, CacheAttributeHidden = 0x2, CacheAttributeSystem = 0x4, CacheAttributeDirectory = 0x10,
            CacheAttributeNormal = 0x80, CacheAttributeReparsePoint = 0x400;
        // 읽기 전용 · 숨김 · 시스템 · 보관 · 임시 · 오프라인 · 색인 제외
        const uint CacheSettableAttributes = 0x1 | 0x2 | 0x4 | 0x20 | 0x100 | 0x1000 | 0x2000;
        const int CacheFileBasicInfo = 0, CacheFileDispositionInfo = 4;

        [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern SafeFileHandle CacheOpenFile(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
        [DllImport("kernel32.dll", EntryPoint = "GetFileInformationByHandle", SetLastError = true)]
        static extern bool CacheGetInfo(SafeFileHandle handle, out CacheHandleInfo info);
        [DllImport("kernel32.dll", EntryPoint = "SetFileInformationByHandle", SetLastError = true)]
        static extern bool CacheSetBasicInfo(SafeFileHandle handle, int kind, ref CacheBasicInfo info, int size);
        [DllImport("kernel32.dll", EntryPoint = "SetFileInformationByHandle", SetLastError = true)]
        static extern bool CacheSetDisposition(SafeFileHandle handle, int kind, ref byte delete, int size);
        [DllImport("kernel32.dll", EntryPoint = "GetFinalPathNameByHandleW", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern uint CacheGetFinalPathName(SafeFileHandle handle, System.Text.StringBuilder path, uint size, uint flags);
        [DllImport("kernel32.dll", EntryPoint = "GetLongPathNameW", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern uint CacheGetLongPathName(string shortPath, System.Text.StringBuilder longPath, uint size);
    }
}
