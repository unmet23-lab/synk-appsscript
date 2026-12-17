using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;

namespace Synk.SignalInstaller
{
    public sealed partial class InstallerEngine
    {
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
            return FailureKind.Tag(new InstallFailure(message+"\n되돌리기 안내: "+PendingPath,false,stopped),FailureKind.Pending);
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
        bool SettleInterruptedTransaction()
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
                if(!File.Exists(PendingPath))return true;
                string directory=File.ReadAllText(PendingPath).Trim();
                string cache=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Cache");
                if(String.IsNullOrWhiteSpace(directory)||!Path.IsPathRooted(directory)||!SamePath(Path.GetDirectoryName(Path.GetFullPath(directory)),cache))return false;
                RejectReparsePoints(directory);
                var backup=ReadJson<UpdateBackup>(Path.Combine(directory,"transaction.json"));
                if(backup==null||!SamePath(backup.Directory,directory)||backup.Files==null||backup.Shortcuts==null||OwnerMayBeRunning(backup))return false;
                string outcome=null;
                if(!ClosedStates.Contains(backup.State))
                {
                    if(backup.State!="installing"||String.IsNullOrWhiteSpace(backup.OriginalDirectory)||backup.Registry==null||String.IsNullOrWhiteSpace(backup.TargetVersion)||backup.TargetFiles==null||backup.TargetFiles.Count==0)return false;
                    RejectReparsePoints(backup.OriginalDirectory);
                    outcome=InstalledAsTarget(backup)?"installed":DifferenceFromBefore(backup)==null?"restored":null;
                    if(outcome==null)return false;
                    // 닫는 기록을 먼저 다 쓴다(바꿔 끼우기). 표시를 지우기 전에 꺼지면 다음 설치기가 닫힌 기록을 보고 표시만 치운다. 쓰지 못하면 아무것도 바꾸지 않고 막는다
                    backup.State=outcome;backup.SettledAt=DateTime.UtcNow.ToString("o",CultureInfo.InvariantCulture);
                    WriteJournal(backup);
                }
                if(File.ReadAllText(PendingPath).Trim()!=directory)return false;
                File.Delete(PendingPath);
                CleanupSettledPayload(backup);
                return true;
            }
            catch(Exception) { return false; }
            finally { if(guard!=null) { guard.Dispose();try { File.Delete(guardPath); } catch(Exception) { } } }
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
        /// 끝맺지 못한 설치를 마친 것으로 보려면 성공한 설치의 확인(CheckInstalled)보다 엄하게 본다. 설치가 만드는 시작 메뉴 바로가기와 거래 앞에 있던 바로가기가
        /// 모두 새 앱을 가리킨 채 있어야 하고(설치가 바로가기를 만들기 전에 꺼졌을 수 있다), 앞 판에도 목표 판에도 없는 파일이 설치 폴더에 없어야 한다
        /// (되돌리기가 모르는 파일을 만나면 멈추는 것과 같다)
        /// </summary>
        bool InstalledAsTarget(UpdateBackup backup)
        {
            try
            {
                if(!SamePath(CheckInstalled(backup.TargetVersion,backup.TargetFiles,delegate(InstallProgress progress) { }),backup.OriginalDirectory))return false;
                string executable=Path.Combine(backup.OriginalDirectory,spec.ExecutableName);
                string startMenu=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),spec.ShortcutName+".lnk");
                foreach(string shortcut in backup.Shortcuts.Where(item=>item.Exists).Select(item=>item.Path).Concat(new[] { startMenu }).Distinct(StringComparer.OrdinalIgnoreCase))
                {
                    ValidateShortcutPath(shortcut);
                    if(!File.Exists(shortcut))return false;
                    VerifyShortcut(shortcut,executable);
                }
                var known=new HashSet<string>(backup.TargetFiles.Select(item=>item.Path).Concat(backup.Files.Select(item=>item.RelativePath)),StringComparer.OrdinalIgnoreCase);
                known.Add("Uninstall "+Path.GetFileNameWithoutExtension(spec.ExecutableName)+".exe");
                return Inventory(backup.OriginalDirectory,false).All(item=>known.Contains(item.RelativePath));
            }
            catch(Exception) { return false; }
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
        internal void BeginTransaction(UpdateBackup backup)
        {
            CheckPendingTransaction();
            // 이 설치기가 거래 도중 꺼지면 다음 설치기가 결과를 가릴 수 있게, 바꾸려는 판과 이 프로세스를 함께 적는다
            backup.TargetVersion=spec.Version;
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
            if(backup!=null) { backup.State="recovery-required";try { WriteJournal(backup); }catch(IOException){}catch(UnauthorizedAccessException){} }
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
            return new InstallFailure("설치가 끝나지 않았어요. 앱 파일이 일부 바뀌었을 수 있어 다시 설치하지 못하게 막았어요. 계정과 앱 기록은 그대로예요.\n되돌릴 원본: "+(backup==null?"생성 전":backup.Directory)+"\nSYNK에 이 내용을 알려 주세요.\n"+error.Message,false,stopped);
        }
        public string Install(Action<InstallProgress> progress) { return InstallWithDeadline(progress,BackendProcess.DeadlineMilliseconds); }
        internal string InstallWithDeadline(Action<InstallProgress> progress,int deadline)
        {
            string directory=Preflight();UpdateBackup backup=null;bool started=false;
            try
            {
                backup=BackupPrevious(new AutomaticUpdateSession { Directory=directory },progress);
                // 장치 2(1-가 구현 설계 2절): 백업하는 동안 앱이 켜졌으면 표시를 쓰기 전에 다시 시도할 수 있는 실패로 끝내고 백업 사본을 치운다
                if(!ApplicationsClosed(ProcessExitGraceMilliseconds)){TryCleanupBackupPayload(backup);throw FailureKind.Tag(new InvalidOperationException(Short+"가 켜져 있어요.\n작업을 저장하고 "+Short+"를 닫은 뒤 다시 설치해 주세요."),FailureKind.AppRunning);}
                BeginTransaction(backup);started=true;
                string result=InstallPayload(progress,deadline);
                EndTransaction(backup,"installed");TryCleanupBackupPayload(backup);return result;
            }
            catch(Exception error)
            {
                if(!started)throw;
                var failure=error as InstallFailure;
                if(failure!=null&&!failure.BackendStopped)throw RecoveryRequired(backup,error);
                try
                {
                    RestorePrevious(backup,progress);
                    EndTransaction(backup,"restored");TryCleanupBackupPayload(backup);
                }
                catch(Exception recoveryError) { throw RecoveryRequired(backup,recoveryError); }
                // 되돌린 뒤의 실패: 원래 종류(시간 초과, 앱이 켜짐 따위)가 있으면 지키고, 없으면 「되돌림」으로 붙인다(Platform 새 창이 문장을 고른다)
                string kind=FailureKind.Of(error)??(failure!=null&&failure.Message.StartsWith("설치 제한 시간",StringComparison.Ordinal)?FailureKind.Timeout:FailureKind.Restored);
                throw FailureKind.Tag(new InstallFailure(error.Message+"\n"+(backup.DirectoryExisted?"이전 앱 파일·설치 등록·바로가기를 되돌렸어요.":"덜 설치된 파일·설치 등록·바로가기를 지웠어요.")+" 계정과 앱 기록은 그대로예요. 다시 해 보거나 닫아도 돼요.",true,true),kind);
            }
        }
    }
}
