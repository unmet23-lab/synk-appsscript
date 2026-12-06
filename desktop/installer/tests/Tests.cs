using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.Serialization.Json;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Win32;
using Synk.SignalInstaller;

// Tests use the production engine and production NSIS guard with a different
// GUID, process name, application ID, install directory and shortcut name.
internal static class SignalInstallerTests
{
    private sealed class ObservedFlushStream : FileStream
    {
        public bool FlushedToDisk;
        public long PositionAtFlush;
        public ObservedFlushStream(string file) : base(file, FileMode.CreateNew, FileAccess.Write, FileShare.None) { }
        public override void Flush(bool flushToDisk)
        {
            FlushedToDisk = flushToDisk;
            PositionAtFlush = Position;
            base.Flush(flushToDisk);
        }
    }
    private static readonly List<object> Checks = new List<object>();
    private static readonly List<object> ReadySamples = new List<object>();
    private sealed class ReadyTraceEvent
    {
        public string raw, stage, state;
        public long parentObservedMs;
        public long? ms, elapsedMs;
    }
    private static readonly System.Text.RegularExpressions.Regex TracePattern = new System.Text.RegularExpressions.Regex(
        @"^SYNK_UPDATE_READY_STAGE ms=(\d+) stage=(\S+) event=(\S+)(?:\s|$)");
    private static readonly List<InstallStage> ProgressStages = new List<InstallStage>();
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private static string Root;
    private static string FixtureJson;
    private static string Backend;
    private static InstallSpec Spec;
    private static int ProductionRegistryFields;
    private static Dictionary<string, object> Fixture;
    // 바쁜 PC(다른 일로 CPU 100%)에서도 픽스처 프로세스가 뜨고 끝나기를 기다리는 한도. 제품의 판정 잣대가 아니라 시험 준비의 기다림이다
    private const int Patience = 60000;
    // 제품이 삼킨 실패(쪽지 · 단계 시각 · 「바꾸는 중」 표시). 실패한 검사의 글과 진행 파일에 그 예외와 파일을 쥔 프로세스를 남긴다
    private static readonly List<string> SwallowedErrors = new List<string>();

    [STAThread]
    private static int Main(string[] args)
    {
        bool missingFontOnly = args.Length == 2 && args[1] == "--missing-font-check";
        bool interrupt = args.Length == 2 && args[1] == "--interrupt-install";
        Process held = null;
        string holdDirectory = null;
        string productionBefore = null;
        // 시험 전부터 있던 설치기 캐시 폴더. 끝날 때 이 fixture가 새로 남긴 폴더만 골라 지운다(최상위 실행에서만)
        HashSet<string> cacheBefore = missingFontOnly || interrupt ? null : InstallerCacheFolders();
        try
        {
            Assert(args.Length == 1 || missingFontOnly || interrupt, "Fixture manifest argument required.");
            FixtureJson = Path.GetFullPath(args[0]);
            var metadata = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(FixtureJson));
            Fixture = metadata;
            Root = Path.GetFullPath((string)metadata["directory"]);
            Backend = Path.GetFullPath((string)metadata["backend"]);
            Spec = ReadSpec();
            Handoff.Swallowed = delegate(string where, Exception error)
            {
                string line = where + ": " + error.GetType().Name + " 0x" + error.HResult.ToString("X8") + " " + OneLine(error.Message) + " | holders: " + Holders(HandoffFiles());
                lock (SwallowedErrors) SwallowedErrors.Add(line);
                Note("swallowed " + line);
            };
            Assert(metadata.ContainsKey("fixture") && (bool)metadata["fixture"], "Fixture flag required.");
            Assert(Spec.AppId.StartsWith("im.synk.signal.fixture.", StringComparison.Ordinal), "Production AppId prohibited.");
            Assert(Spec.ExecutableName.StartsWith("SYNKSignalFixture", StringComparison.Ordinal), "Production executable prohibited.");
            Assert(Spec.ShortcutName.StartsWith("SYNKSignalFixture", StringComparison.Ordinal), "Production shortcuts prohibited.");
            Assert(System.Guid.Parse(Spec.Guid) != System.Guid.Empty, "Unique fixture GUID required.");
            Assert(Path.GetFileName(Root).StartsWith("signal-installer-test-", StringComparison.Ordinal), "Unexpected fixture root.");
            Assert(Path.GetFileName(Path.GetDirectoryName(Root)) == ".tmp", "Fixture must be inside a .tmp directory.");
            Assert(IsInside(Spec.InstallDirectory, Root), "Fixture install path escaped its root.");
            Assert(IsInside(Backend, Root), "Fixture backend escaped its root.");
            if (missingFontOnly) { RunCountedMissingFontCheck(); return 0; }
            if (interrupt)
            {
                Engine(Spec).Install(delegate(InstallProgress change) {
                    if (change.Stage == InstallStage.Installing) Environment.Exit(73);
                });
                throw new Exception("The interruption point was not reached.");
            }
            Assert(!Directory.Exists(Spec.InstallDirectory), "Preserve previous test installation.");
            using (var hive = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64))
            {
                Assert(hive.OpenSubKey(InstallKey()) == null && hive.OpenSubKey(UninstallKey()) == null, "Fixture registration already exists.");
            }
            productionBefore = SnapshotProductionRegistration();
            // The production engine intentionally supplies no /D switch. Seed
            // only this new test GUID's path to keep the real NSIS install in
            // the disposable workspace instead of the user's Programs folder.
            using (var hive = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64))
            using (var key = hive.CreateSubKey(InstallKey()))
                key.SetValue("InstallLocation", Spec.InstallDirectory, RegistryValueKind.String);
            var external = Path.Combine(Root, "account-data-sentinel");
            Directory.CreateDirectory(external);
            var sentinel = Path.Combine(external, "notes.json");
            File.WriteAllText(sentinel, "{\"syntheticTestData\":true,\"preserve\":\"" + System.Guid.NewGuid() + "\"}");
            var sentinelHash = Hash(sentinel);

            var engine = Engine(Spec);
            // 넘김 쪽지, 도착 쪽지, 가림막 캐시(검정 구 1-가 구현 설계 2절과 6절). 시험 폴더 안의 설치기 자리로 바꿔 끼운다
            Check("handoff note is read only when token, app process and version all match", delegate
            {
                Handoff.InstallerRoot = Path.Combine(Root, "handoff-installer");
                string token = new string('a', 64), appId = "im.synk.signal.fixture.handoff";
                Directory.CreateDirectory(Handoff.Folder);
                Func<string, string> note = delegate(string extra) { return "{\"schemaVersion\":1,\"token\":\"" + token + "\",\"appPid\":4242,\"version\":\"0.4.97\",\"window\":131072,\"x\":10,\"y\":20,\"width\":1440,\"height\":940,\"maximized\":false,\"visibility\":\"behind\",\"quiet\":false,\"cut\":0.5,\"curtainEvent\":\"Local\\\\SYNK.Curtain.0123456789abcdef0123456789abcdef\",\"writtenAt\":\"2026-11-17T00:00:00.000Z\"" + extra + "}"; };
                File.WriteAllText(Handoff.HandoffFile(appId), note(""));
                HandoffNote read = Handoff.ReadHandoff(appId, token, 4242, "0.4.97");
                Assert(read != null && read.Behind && read.HasBounds && read.Width == 1440 && read.Window == 131072 && read.CurtainEvent.EndsWith("abcdef", StringComparison.Ordinal), "A matching handoff note was not read.");
                Assert(Handoff.ReadHandoff(appId, token, 4242, "0.4.97") != null, "Reading a handoff note must not consume it.");
                Assert(Handoff.ReadHandoff(appId, new string('b', 64), 4242, "0.4.97") == null, "A note for another token was read.");
                Assert(Handoff.ReadHandoff(appId, token, 4243, "0.4.97") == null, "A note for another app process was read.");
                Assert(Handoff.ReadHandoff(appId, token, 4242, "0.4.98") == null, "A note for another version was read.");
                Assert(Handoff.ReadHandoff(appId, token, 0, "0.4.97") != null, "The curtain (no wait pid) could not read its note.");
                File.WriteAllText(Handoff.HandoffFile(appId), note("").Replace("behind", "sideways"));
                Assert(Handoff.ReadHandoff(appId, token, 4242, "0.4.97") == null, "An unknown visibility was accepted.");
                File.WriteAllText(Handoff.HandoffFile(appId), note("").Replace("SYNK.Curtain.", "Other."));
                Assert(Handoff.ReadHandoff(appId, token, 4242, "0.4.97") == null, "A foreign event name was accepted.");
                File.WriteAllText(Handoff.HandoffFile(appId), "{not json");
                Assert(Handoff.ReadHandoff(appId, token, 4242, "0.4.97") == null, "A broken note was accepted.");
                File.WriteAllText(Handoff.HandoffFile(appId), note(",\"pad\":\"" + new string('x', 5000) + "\""));
                Assert(Handoff.ReadHandoff(appId, token, 4242, "0.4.97") == null, "An oversized note was accepted.");
                string curtainToken;
                Assert(Handoff.IsCurtain(new[] { "--auto-update", "--curtain", "--wait-pid=1", "--handoff-token=" + token }, out curtainToken) && curtainToken == token, "The curtain mode did not win over other arguments.");
                Assert(Handoff.IsCurtain(new[] { "--curtain", "--handoff-token=XYZ" }, out curtainToken) && curtainToken == null, "A malformed curtain token was accepted.");
                Assert(!Handoff.IsCurtain(new[] { "--auto-update", "--wait-pid=1", "--handoff-token=" + token }, out curtainToken), "Automatic update was taken as the curtain.");
            });
            Check("arrival note is written atomically and an unwritable arrival note is swallowed", delegate
            {
                string appId = "im.synk.signal.fixture.handoff";
                Assert(Handoff.WriteArrival(appId, new ArrivalNote { Kind = "updated", Version = "0.4.97", X = 1, Y = 2, Width = 1440, Height = 940, Visibility = "front", Cut = 1, Lit = 0.58 }), "Arrival note was not written.");
                string text = File.ReadAllText(Handoff.ArrivalFile(appId));
                Assert(text.Contains("\"kind\":\"updated\"") && text.Contains("\"installerPid\":" + Process.GetCurrentProcess().Id) && text.Contains("\"writtenAt\""), "Arrival note content: " + text);
                Assert(Directory.GetFiles(Handoff.Folder, "*.partial").Length == 0, "Arrival note left a temporary file.");
                // 앱(Node)은 파일을 FILE_SHARE_DELETE로 연다. 앱이 앞 쪽지를 읽는 중에도 새 쪽지로 바꿔 끼워야 한다
                using (var reading = new FileStream(Handoff.ArrivalFile(appId), FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                {
                    Assert(Handoff.WriteArrival(appId, new ArrivalNote { Kind = "updated", Version = "0.4.98", Visibility = "front" }), "Arrival note was not replaced while the app was reading it: " + LastSwallowed());
                    using (var old = new StreamReader(reading)) Assert(old.ReadToEnd().Contains("\"0.4.97\""), "The open reader lost the previous note.");
                }
                Assert(File.ReadAllText(Handoff.ArrivalFile(appId)).Contains("\"0.4.98\""), "The replaced arrival note does not hold the new version.");
                File.Delete(Handoff.ArrivalFile(appId));
                Directory.CreateDirectory(Handoff.ArrivalFile(appId));
                try { Assert(!Handoff.WriteArrival(appId, new ArrivalNote { Kind = "updated", Version = "0.4.97", Visibility = "front" }), "An unwritable arrival note reported success."); }
                finally { Directory.Delete(Handoff.ArrivalFile(appId)); }
                Assert(Directory.GetFiles(Handoff.Folder, "*.partial").Length == 0, "A failed arrival note left a temporary file.");
            });
            Check("stale installer cache cleanup removes only old closed owner-less transactions and lone extracted backends", CheckStaleCacheCleanup);
            Check("stale installer cache cleanup deletes through pinned handles and never reaches a junction, link or hard-linked target", CheckStaleCacheHandleDeletion);
            Check("stale installer cache cleanup keeps a running or open setup.exe untouched and stops when a pinned folder turns into a junction", CheckStaleCacheRunningAndRace);
            Check("stale installer cache cleanup compares child folder and file final paths case-exactly and tolerates only the cache root's spelling", CheckStaleCacheCaseExact);
            Check("stale installer cache cleanup removes closed transaction files whose content writes are denied by ACL", CheckStaleCacheWriteDenied);
            Check("failed state writes preserve committed bytes and Pending publication never replaces another owner", delegate
            {
                string folder = Path.Combine(Root, "state-publication-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(folder);
                string target = Path.Combine(folder, "state");
                string probe = Path.Combine(folder, "flush-probe");
                using (var observed = new ObservedFlushStream(probe))
                {
                    InstallerEngine.WriteAndFlush(observed, delegate(FileStream stream) { stream.WriteByte(42); });
                    Assert(observed.FlushedToDisk && observed.PositionAtFlush == 1, "The state writer must request a disk flush after writing the content.");
                }
                File.Delete(probe);
                InstallerEngine.WriteStateText(target, "first", createNew: true);
                IOException collision = null;
                try { InstallerEngine.WriteStateText(target, "second", createNew: true); }
                catch (IOException error) { collision = error; }
                Assert(collision != null && (collision.HResult == unchecked((int)0x80070050) || collision.HResult == unchecked((int)0x800700B7)),
                    "The create-only rename did not preserve the Windows file-exists error.");
                Assert(File.ReadAllText(target) == "first", "A Pending collision replaced an existing owner.");
                ExpectFailure(delegate {
                    InstallerEngine.WriteStateFile(target, delegate(FileStream stream) {
                        stream.WriteByte(42);
                        Assert(File.ReadAllText(target) == "first", "Partial bytes were visible before the rename.");
                        throw new IOException("fixture writer stopped");
                    });
                });
                Assert(File.ReadAllText(target) == "first" && Directory.GetFiles(folder).Length == 1, "A failed write published partial bytes or kept its temporary file.");
                ExpectFailure(delegate {
                    InstallerEngine.WriteStateFile(target, delegate(FileStream stream) {
                        stream.WriteByte(42);
                        stream.Flush(false); // The data write succeeds before the disk flush loses its handle.
                        stream.SafeFileHandle.Close();
                    });
                });
                Assert(File.ReadAllText(target) == "first" && Directory.GetFiles(folder).Length == 1, "A failed disk flush published new bytes or kept its temporary file.");
                string occupied = Path.Combine(folder, "nonce.tmp");
                File.WriteAllText(occupied, "another writer");
                ExpectFailure(delegate { InstallerEngine.WriteJson(target, "second", occupied); });
                Assert(File.ReadAllText(occupied) == "another writer" && File.ReadAllText(target) == "first", "The recovery writer touched another writer's temporary file.");
                File.Delete(occupied);
                File.Delete(target);
                // The destination fits legacy MAX_PATH. Its staging name must also fit.
                string longName = Path.Combine(folder, new string('s', 252 - folder.Length - 1));
                InstallerEngine.WriteStateText(longName, "complete");
                Assert(File.ReadAllText(longName) == "complete", "A valid long state path could not be published.");
                File.Delete(longName);
                Directory.Delete(folder);
            });
            Check("a held private parent blocks two Pending folder creation attempts until it can be flushed", delegate
            {
                string parent = Path.Combine(Root, "held-installer-" + Guid.NewGuid().ToString("N"));
                string child = Path.Combine(parent, "Pending"), marker = Path.Combine(child, "fixture.txt");
                Directory.CreateDirectory(parent);
                Action publish = delegate {
                    InstallerEngine.CreateInstallerDirectory(child);
                    InstallerEngine.WriteStateText(marker, "fixture recovery", createNew: true);
                };
                try {
                    using (var directoryHandle = OpenDirectoryForTest(parent, 0x80000000, 5, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero)) {
                        Assert(!directoryHandle.IsInvalid, "Could not hold the fixture's private parent.");
                        for (int attempt=0; attempt<2; attempt++) {
                            var error = Caught(publish) as IOException;
                            Assert(error!=null && error.HResult==unchecked((int)0x80070020) && !Directory.Exists(child),
                                "A failed or retried parent flush exposed an unconfirmed Pending directory.");
                        }
                    }
                    publish();
                    Assert(File.ReadAllText(marker)=="fixture recovery", "The Pending folder could not be created after release.");
                }
                finally {
                    if (File.Exists(marker)) File.Delete(marker);
                    if (Directory.Exists(child)) Directory.Delete(child);
                    Directory.Delete(parent);
                }
            });
            Check("a second product confirms the shared directory names before its transaction can start", delegate
            {
                string synk = Path.Combine(Root, "shared-installer-" + Guid.NewGuid().ToString("N"));
                string installer = Path.Combine(synk, "Installer"), cache = Path.Combine(installer, "Cache");
                string pending = Path.Combine(installer, "Pending"), directory = Path.Combine(cache, "second-product");
                string journal = Path.Combine(directory, "transaction.json"), marker = Path.Combine(pending, "second.txt");
                string firstMarker = Path.Combine(pending, "first.txt");
                var backup = new UpdateBackup { Directory=directory, State="installing" };
                // The first product has published the directory names but has not synced its parent yet.
                Directory.CreateDirectory(directory);
                Directory.CreateDirectory(pending);
                try {
                    InstallerEngine.WriteStateText(firstMarker,"first product",createNew: true);
                    InstallerEngine.CreateInstallerDirectory(pending);
                    InstallerEngine.WriteJson(journal,backup);
                    InstallerEngine.WriteStateText(marker,directory,createNew: true);
                    foreach (string heldDirectory in new[] { installer, synk }) {
                        using (var handle = OpenDirectoryForTest(heldDirectory, 0x80000000, 5, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero)) {
                            Assert(!handle.IsInvalid, "Could not hold the isolated shared installer ancestor.");
                            var failure = InstallerEngine.ConfirmRecoveryBarrier(backup,pending,true);
                            Assert(failure!=null && FailureKind.Of(failure)==FailureKind.PendingSync && !failure.CanRetry &&
                                failure.InnerException.HResult==unchecked((int)0x80070020) && failure.InnerException.Message.Contains("("+heldDirectory+")"),
                                "The second product accepted an unconfirmed name from the first product.");
                            Assert(File.ReadAllText(firstMarker)=="first product" && File.ReadAllText(marker)==directory &&
                                InstallerEngine.ReadJson<UpdateBackup>(journal).State=="installing", "The failed confirmation changed either product's recovery records.");
                        }
                    }
                    // A private parent can allow adding files but deny adding subdirectories.
                    var acl = Directory.GetAccessControl(installer);
                    var deny = new System.Security.AccessControl.FileSystemAccessRule(WindowsIdentity.GetCurrent().User,
                        System.Security.AccessControl.FileSystemRights.CreateDirectories,System.Security.AccessControl.AccessControlType.Deny);
                    acl.AddAccessRule(deny);
                    try {
                        Directory.SetAccessControl(installer,acl);
                        Assert(InstallerEngine.ConfirmRecoveryBarrier(backup,pending,true)==null, "The shared names could not be confirmed using file-add rights.");
                    }
                    finally {
                        acl.RemoveAccessRuleSpecific(deny);
                        Directory.SetAccessControl(installer,acl);
                    }
                }
                finally {
                    foreach (string file in new[] { marker, firstMarker, journal }) File.Delete(file);
                    foreach (string folder in new[] { directory, cache, pending, installer, synk }) Directory.Delete(folder);
                }
            });
            Check("creating a state folder requires no new ACL on its existing ancestors", delegate
            {
                string parent = Path.Combine(Root, "private-parent-" + Guid.NewGuid().ToString("N"));
                string existing = Path.Combine(parent, "Installer"), child = Path.Combine(existing, "Pending");
                string direct = Path.Combine(parent, "new-private-folder");
                Directory.CreateDirectory(existing);
                var restricted = Directory.GetAccessControl(parent);
                var denyCreation = new System.Security.AccessControl.FileSystemAccessRule(WindowsIdentity.GetCurrent().User,
                    System.Security.AccessControl.FileSystemRights.CreateDirectories, System.Security.AccessControl.AccessControlType.Deny);
                restricted.AddAccessRule(denyCreation);
                Action restoreAcl = delegate {
                    var current = Directory.GetAccessControl(parent);
                    current.RemoveAccessRuleSpecific(denyCreation);
                    Directory.SetAccessControl(parent, current);
                };
                try {
                    Directory.SetAccessControl(parent, restricted);
                    InstallerEngine.CreateInstallerDirectory(child);
                    Assert(Directory.Exists(child), "Creating the new child required write access to an existing ancestor.");
                    for (int attempt=0; attempt<2; attempt++)
                        Assert(Caught(delegate { InstallerEngine.CreateInstallerDirectory(direct); }) is UnauthorizedAccessException && !Directory.Exists(direct),
                            "A denied parent exposed a newly created directory to a retry.");
                    restoreAcl();
                    InstallerEngine.CreateInstallerDirectory(direct);
                    Assert(Directory.Exists(direct), "Restoring the parent ACL did not allow directory creation.");
                }
                finally {
                    restoreAcl();
                    if (Directory.Exists(direct)) Directory.Delete(direct);
                    if (Directory.Exists(child)) Directory.Delete(child);
                    Directory.Delete(existing);
                    Directory.Delete(parent);
                }
            });
            Check("an open show request reader sees its original contents after atomic replacement", delegate
            {
                string appId = "im.synk.signal.fixture.write";
                Assert(ShowRequest.Write(appId, 101), "Initial show request failed.");
                using (var stream = new FileStream(ShowRequest.File(appId), FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (var reader = new StreamReader(stream))
                {
                    Assert(ShowRequest.Write(appId, 202), "Show request replacement failed.");
                    Assert(reader.ReadToEnd().Contains("\"pid\":101"), "The prior show request changed while held open.");
                }
                Assert(File.ReadAllText(ShowRequest.File(appId)).Contains("\"pid\":202"), "The new show request is missing.");
                ShowRequest.Clear(appId);
            });
            Check("orphan curtain caches are removed while live owners and transaction folders stay", delegate
            {
                string cache = Path.Combine(Handoff.InstallerRoot, "Cache");
                Directory.CreateDirectory(cache);
                int dead = 999999;
                while (true) { try { using (Process.GetProcessById(dead)) { } dead--; } catch (ArgumentException) { break; } }
                string orphan = Path.Combine(cache, "curtain-" + dead + "-" + new string('c', 32));
                string live = Path.Combine(cache, "curtain-" + Process.GetCurrentProcess().Id + "-" + new string('d', 32));
                string transaction = Path.Combine(cache, System.Guid.NewGuid().ToString("N"));
                string lookalike = Path.Combine(cache, "curtain-" + dead + "-short");
                foreach (string directory in new[] { orphan, live, transaction, lookalike }) { Directory.CreateDirectory(directory); File.WriteAllText(Path.Combine(directory, "x"), "x"); }
                Assert(Handoff.CleanupOrphanCurtainCaches() == 1, "Expected exactly one orphan curtain cache to be removed.");
                Assert(!Directory.Exists(orphan) && Directory.Exists(live) && Directory.Exists(transaction) && Directory.Exists(lookalike), "Curtain cache cleanup touched the wrong folders.");
                // 성공한 설치의 단계 시각: 최근 20회만 남기고, 쓰지 못해도 삼킨다(1-가 구현 설계 3절)
                string timingApp = "im.synk.signal.fixture.timing";
                for (int i = 0; i < 21; i++) Assert(Handoff.WriteStageTiming(timingApp, new StageTiming { Kind = "update", Version = "0.0." + i, TotalMs = i, Stages = { new StageMark { Stage = "BackingUp", Ms = i } } }), "Stage timing was not written: " + LastSwallowed());
                string timings = File.ReadAllText(Handoff.TimingFile(timingApp));
                Assert(!timings.Contains("\"0.0.0\"") && timings.Contains("\"0.0.20\"") && timings.Contains("\"stage\":\"BackingUp\""), "Stage timing kept the wrong runs: " + timings);
                File.Delete(Handoff.TimingFile(timingApp)); Directory.CreateDirectory(Handoff.TimingFile(timingApp));
                Assert(!Handoff.WriteStageTiming(timingApp, new StageTiming { Kind = "update" }), "An unwritable stage timing reported success.");
                Directory.Delete(Handoff.TimingFile(timingApp));
                // 「바꾸는 중」 표시(장치 1): 자기 번호를 적고, 박동으로 시각을 고치고, 놓을 때 지운다. 남의 표시는 지우지 않는다
                string markerApp = "im.synk.signal.fixture.marker";
                var holding = Stopwatch.StartNew(); DateTime heldAt = DateTime.UtcNow;
                UpdatingMarker heldMarker = UpdatingMarker.Hold(markerApp, "platform");
                Assert(heldMarker != null && File.Exists(Handoff.MarkerFile(markerApp)) && UpdatingMarker.ReadPid(markerApp) == Process.GetCurrentProcess().Id, "Updating marker was not written with this process: " + LastSwallowed());
                File.SetLastWriteTimeUtc(Handoff.MarkerFile(markerApp), heldAt.AddSeconds(-30));
                // 앱은 10초(StaleMilliseconds) 넘은 표시를 낡은 것으로 본다. 표시를 쓴 때부터 그 안에 박동이 시각을 고치는지 본다.
                // 박동 주기(2초)에 0.6초만 얹어 한 번 보면, CPU가 바쁜 PC에서 타이머가 늦게 돌 때 떨어졌다(2026-12-04)
                // 판정은 처음 본 박동의 파일 시각 그 자체로 한다(늦게 들여다봐서 통과하거나, 다시 읽어 다음 박동으로 떨어지지 않게)
                DateTime beat = DateTime.MinValue;
                while (true)
                {
                    DateTime written = File.GetLastWriteTimeUtc(Handoff.MarkerFile(markerApp));
                    if (written >= heldAt) { beat = written; break; }
                    if (holding.ElapsedMilliseconds >= UpdatingMarker.StaleMilliseconds) break;
                    Thread.Sleep(50);
                }
                long beatSeen = holding.ElapsedMilliseconds;
                double beatAt = (beat - heldAt).TotalMilliseconds;
                Assert(beat != DateTime.MinValue && beatAt <= UpdatingMarker.StaleMilliseconds, "Heartbeat did not refresh the marker time within " + UpdatingMarker.StaleMilliseconds + "ms (beat at " + (beat == DateTime.MinValue ? "never" : ((long)beatAt).ToString()) + "ms, seen at " + beatSeen + "ms): " + LastSwallowed());
                if (beatSeen > UpdatingMarker.BeatMilliseconds + 600) Note("late heartbeat " + beatSeen + "ms after the hold");
                heldMarker.Release();
                Assert(!File.Exists(Handoff.MarkerFile(markerApp)), "Released marker was not removed.");
                Thread.Sleep(UpdatingMarker.BeatMilliseconds + 300);
                Assert(!File.Exists(Handoff.MarkerFile(markerApp)), "A heartbeat recreated a released marker.");
                UpdatingMarker other = UpdatingMarker.Hold(markerApp, "platform");
                File.WriteAllText(Handoff.MarkerFile(markerApp), "{\"pid\":1,\"product\":\"platform\"}");
                other.Release();
                Assert(File.Exists(Handoff.MarkerFile(markerApp)), "A marker of another installer was removed.");
                File.Delete(Handoff.MarkerFile(markerApp));
                // 지우지 못하면 시각을 10초보다 앞으로 고친다(앱은 낡은 표시로 본다)
                UpdatingMarker locked = UpdatingMarker.Hold(markerApp, "platform");
                using (new FileStream(Handoff.MarkerFile(markerApp), FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                {
                    var releasing = Stopwatch.StartNew(); locked.Release();
                    Assert(releasing.ElapsedMilliseconds >= 900, "Release did not retry deleting a held marker.");
                    Assert(DateTime.UtcNow - File.GetLastWriteTimeUtc(Handoff.MarkerFile(markerApp)) > TimeSpan.FromSeconds(10), "An undeletable marker was not made stale.");
                }
                File.Delete(Handoff.MarkerFile(markerApp));
                // 창 보이기 요청: 자기 번호이거나, 번호 칸이 빈 채 자기가 시작한 뒤에 생긴 요청만 받는다
                DateTime since = DateTime.UtcNow; int me = Process.GetCurrentProcess().Id;
                Assert(ShowRequest.Write(markerApp, 0) && ShowRequest.Take(markerApp, me, since) && !File.Exists(ShowRequest.File(markerApp)), "An empty-number request after the start was not taken.");
                Assert(ShowRequest.Write(markerApp, me + 1) && !ShowRequest.Take(markerApp, me, since) && File.Exists(ShowRequest.File(markerApp)), "A request for another installer was taken.");
                Assert(ShowRequest.Write(markerApp, me) && ShowRequest.Take(markerApp, me, since), "A request for this installer was not taken.");
                Assert(ShowRequest.Write(markerApp, 0), "Request was not written."); File.SetLastWriteTimeUtc(ShowRequest.File(markerApp), since.AddMinutes(-5));
                Assert(!ShowRequest.Take(markerApp, me, since), "A leftover empty-number request from before the start was taken.");
                ShowRequest.Clear(markerApp); Assert(!File.Exists(ShowRequest.File(markerApp)), "Clear left the request.");
                string mine = Handoff.CreateCurtainCache();
                Assert(Path.GetFileName(mine).StartsWith("curtain-" + Process.GetCurrentProcess().Id + "-", StringComparison.Ordinal), "Curtain cache name does not carry its owner: " + mine);
                Directory.Delete(Handoff.InstallerRoot, true);
                Handoff.InstallerRoot = null;
            });
            // 조용한 업데이트가 끝날 무렵 사람이 켠 앱의 요청이 사라지지 않는다(0.4.96 검수 GA1)
            Check("a show request before the launch reveals the installer, one after the launch opens the app again at the end", delegate
            {
                var pending = new Queue<bool>(); int reveals = 0;
                Func<bool> take = delegate { return pending.Count > 0 && pending.Dequeue(); };
                var before = new ShowRequestGate(take, delegate { reveals++; });
                pending.Enqueue(true); before.Tick();
                Assert(reveals == 1, "A request before the launch did not reveal the installer.");
                before.BeforeLaunch(); before.Launched(); Assert(!before.OpenAgainAtEnd(), "A request already answered before the launch opened the app again.");
                // 마지막 Tick과 BeforeLaunch 사이에 생긴 요청: 도착 쪽지를 쓰기 전에 받아 창을 보인다
                reveals = 0; var edge = new ShowRequestGate(take, delegate { reveals++; });
                pending.Enqueue(true); edge.BeforeLaunch(); edge.Launched();
                Assert(reveals == 1 && !edge.OpenAgainAtEnd(), "A request waiting at the launch was not answered before the arrival note.");
                // 켜기 시작한 뒤의 요청: 설치기 창만 보이면 새 앱이 숨은 채 남는다. 끝에서 앱을 한 번 더 켠다
                reveals = 0; var after = new ShowRequestGate(take, delegate { reveals++; });
                after.BeforeLaunch(); pending.Enqueue(true); after.Tick();
                Assert(reveals == 0, "A request after the launch revealed only the installer window.");
                after.Launched();
                Assert(after.OpenAgainAtEnd(), "A request after the launch was lost.");
                // 끝나기 직전에 막 생긴 요청도 받는다
                var late = new ShowRequestGate(take, delegate { reveals++; });
                late.BeforeLaunch(); late.Launched(); pending.Enqueue(true);
                Assert(late.OpenAgainAtEnd() && pending.Count == 0, "A request at the very end was not taken.");
                var none = new ShowRequestGate(take, delegate { reveals++; });
                none.Tick(); none.BeforeLaunch(); none.Launched(); Assert(!none.OpenAgainAtEnd() && reveals == 0, "No request still opened something.");
            });
            // 앱을 켜지 못해 실패 장면에 머문 설치기: 요청이 창을 다시 앞으로 가져오고, 사람이 그 창을 닫아도 끝에서 앱을 켜지 않는다(0.4.96 검수 B2)
            Check("after a failed launch a show request brings the failure window forward and the end never opens the app", delegate
            {
                var pending = new Queue<bool>(); int reveals = 0;
                Func<bool> take = delegate { return pending.Count > 0 && pending.Dequeue(); };
                // 켜기를 넘기지 않은 끝에서는 요청이 있어도 앱을 켜지 않는다(고치기 전 판은 여기서 앱을 켰다)
                var unlaunched = new ShowRequestGate(take, delegate { reveals++; });
                unlaunched.BeforeLaunch(); pending.Enqueue(true); unlaunched.Tick();
                Assert(!unlaunched.OpenAgainAtEnd(), "An installer whose launch never went through opened the app at the end.");
                pending.Enqueue(true);
                Assert(!unlaunched.OpenAgainAtEnd(), "A request at the end opened the app although no launch went through.");
                pending.Clear();
                // 켜지 못한 뒤의 요청은 실패 장면의 창을 앞으로 가져온다
                reveals = 0; var failed = new ShowRequestGate(take, delegate { reveals++; });
                failed.BeforeLaunch(); pending.Enqueue(true); failed.Tick();
                Assert(reveals == 0, "A request during the launch revealed the installer before the launch failed.");
                failed.LaunchFailed(); pending.Enqueue(true); failed.Tick();
                Assert(reveals == 1, "A request after the failed launch did not bring the failure window forward.");
                Assert(!failed.OpenAgainAtEnd(), "Closing the failure window opened the app.");
                // 실패 뒤 「쓰던 판 열기」로 다시 켜 넘긴 뒤의 요청은 끝에서 앱을 부른다
                failed.BeforeLaunch(); failed.Launched(); pending.Enqueue(true); failed.Tick();
                Assert(reveals == 1 && failed.OpenAgainAtEnd(), "A request after the second, handed-over launch was lost.");
            });
            // Platform 새 창의 기록 칸은 엔진의 해요체 문장을 옮기지 않고 값만 옮긴다(0.4.96 검수 F4). 엔진 글의 꼴은 아래 실제 엔진 실패에서도 본다
            Check("the Platform window record keeps engine values and never the engine's sentences", delegate
            {
                AssertRecord("설치를 마치지 못했어요. 다시 해 주세요. (코드 2)", new[] { "설치 엔진 코드: 2" });
                AssertRecord("설치된 파일을 확인하지 못했어요: resources/app.asar. 다시 설치해 주세요.", new[] { "확인하지 못한 파일: resources/app.asar" });
                AssertRecord("설치가 끝났는지 확인하지 못해 되돌리기와 재시도를 멈췄어요.\n액세스가 거부되었습니다.", new[] { "액세스가 거부되었습니다." });
                AssertRecord("Access is denied", new[] { "Access is denied" });
                AssertRecord("설치가 끝나지 않았어요. 되돌릴 원본: C:\\x\\Cache\\a\nSYNK에 이 내용을 알려 주세요.\n되돌릴 원본: C:\\x\\Cache\\a", new[] { "되돌릴 원본: C:\\x\\Cache\\a" });
                AssertRecord("SYNK가 아직 켜져 있어요.\n작업을 저장하고 앱을 끈 뒤 다시 해 주세요.", new string[0]);
                var bad = ReadSpec(); bad.MinFreeBytes = long.MaxValue;
                Exception space = Caught(delegate { Engine(bad).Preflight(); });
                Assert(FailureKind.Of(space) == FailureKind.Space && FailureValues.Gigabytes(space.Message) != null, "The space failure lost its size: " + space.Message);
                AssertRecord(space.Message, new string[0]);
            });
            Check("known-folder shortcut guard accepts Cloud variants but rejects symlinks, junctions and unknown reparse tags", delegate
            {
                for(uint variant=0;variant<16;variant++)
                {
                    uint tag=0x9000001au|(variant<<12);
                    Assert(InstallerEngine.IsCloudPlaceholderTag(tag),"Cloud placeholder variant was rejected.");
                    InstallerEngine.ValidateShortcutEntryAttributes(FileAttributes.ReparsePoint|FileAttributes.Directory,tag);
                    InstallerEngine.ValidateShortcutEntryAttributes(FileAttributes.ReparsePoint|FileAttributes.Archive,tag);
                }
                foreach(uint tag in new uint[]{0xa000000cu,0xa0000003u,0x9000001bu,0x8000001au,0u})
                {
                    Assert(!InstallerEngine.IsCloudPlaceholderTag(tag),"Unsafe reparse tag was accepted as Cloud.");
                    ExpectFailure(delegate { InstallerEngine.ValidateShortcutEntryAttributes(FileAttributes.ReparsePoint,tag); });
                }
                InstallerEngine.ValidateShortcutEntryAttributes(FileAttributes.Normal,0);
            });
            Check("only exact current-user known-folder shortcut paths get the Cloud exception", delegate
            {
                engine.ValidateShortcutPath(StartMenuShortcut());engine.ValidateShortcutPath(DesktopShortcut());
                ExpectFailure(delegate { engine.ValidateShortcutPath(Path.Combine(Root,Spec.ShortcutName+".lnk")); });
                ExpectFailure(delegate { engine.ValidateShortcutPath(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"other-shortcut.lnk")); });
                foreach(string known in new [] { Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),Environment.GetFolderPath(Environment.SpecialFolder.Programs) })
                    if((File.GetAttributes(known)&FileAttributes.ReparsePoint)!=0)ExpectFailure(delegate { InstallerEngine.RejectReparsePoints(known); });
            });
            Check("read-only preflight", delegate
            {
                Assert(Same(engine.Preflight(), Spec.InstallDirectory), "Preflight chose another folder.");
                Assert(!Directory.Exists(Spec.InstallDirectory), "Preflight created the install directory.");
                Assert(SnapshotProductionRegistration() == productionBefore, "Preflight changed production registration.");
            });
            Check("chunked CNG hashing matches independent SHA-256 at boundaries and detects a changed last byte", delegate
            {
                const int chunk = 1024 * 1024;
                string file = Path.Combine(Root, "hash-boundary-" + Guid.NewGuid().ToString("N"));
                byte[] data = new byte[2 * chunk + 37];
                new Random(1749).NextBytes(data);
                try {
                    foreach (int size in new[] { 0, 1, chunk - 1, chunk, chunk + 1, data.Length }) {
                        using (var output = File.Create(file)) output.Write(data, 0, size);
                        Assert(InstallerEngine.HashFile(file) == Hash(file), "CNG digest differs at " + size + " bytes.");
                    }
                    string before = InstallerEngine.HashFile(file);
                    using (var output = File.OpenWrite(file)) {
                        output.Position = data.Length - 1;
                        output.WriteByte((byte)(data[data.Length - 1] ^ 0x80));
                    }
                    string changed = InstallerEngine.HashFile(file);
                    Assert(changed != before && changed == Hash(file), "The last byte of the last partial block was not included.");
                }
                finally { File.Delete(file); }
            });
            Check("incorrect backend digest is rejected before install", delegate
            {
                var bad = ReadSpec(); bad.BackendSHA256 = new string('0', 64);
                ExpectFailure(delegate { InstallOnWorker(Engine(bad)); });
                Assert(!Directory.Exists(Spec.InstallDirectory), "Rejected backend wrote application files.");
            });
            Check("manifest traversal is rejected", delegate
            {
                var bad = ReadSpec(); bad.Files[0].Path = "../outside-fixture.exe";
                ExpectFailure(delegate { Engine(bad).Preflight(); });
            });
            Check("impossible disk requirement is rejected", delegate
            {
                var bad = ReadSpec(); bad.MinFreeBytes = long.MaxValue;
                ExpectFailure(delegate { Engine(bad).Preflight(); });
            });
            if(Fixture.ContainsKey("timeoutBackend"))Check("fresh partial install timeout removes only its new files registration and shortcuts",delegate
            {
                string backend=(string)Fixture["timeoutBackend"];var limited=ReadSpec();limited.BackendSHA256=Hash(backend);limited.BackendBytes=new FileInfo(backend).Length;
                limited.Files.Add(new InstallFile { Path="update-only.txt",Bytes=0,SHA256=new string('0',64) });
                var timed=new InstallerEngine(limited,delegate { return File.OpenRead(backend); });InstallFailure failure=null;
                try { Task.Run(delegate { return timed.InstallWithDeadline(Progress,1500); }).GetAwaiter().GetResult(); }catch(InstallFailure error){failure=error;}
                Assert(failure!=null&&failure.CanRetry&&failure.BackendStopped&&failure.Message.Contains("덜 설치된"),"Fresh timeout state was not safely explained.");
                Assert(!Directory.Exists(Spec.InstallDirectory),"Fresh partial installation remains.");
                Assert(!File.Exists(StartMenuShortcut())&&!File.Exists(DesktopShortcut()),"Fresh partial shortcuts remain.");
                using(var hive=RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,RegistryView.Registry64))Assert(hive.OpenSubKey(UninstallKey())==null,"Fresh partial uninstall registration remains.");
                Assert(Hash(sentinel)==sentinelHash,"Fresh timeout changed external account data.");
                Assert(Same(timed.Preflight(),Spec.InstallDirectory),"Fresh timeout did not release retry.");
            });
            Check("real NSIS install through production engine", delegate
            {
                ProgressStages.Clear();
                Assert(Same(InstallOnWorker(engine), Spec.InstallDirectory), "Installation returned another directory.");
                int preparing=ProgressStages.IndexOf(InstallStage.Preparing),installing=ProgressStages.IndexOf(InstallStage.Installing),verifying=ProgressStages.IndexOf(InstallStage.Verifying);
                Assert(preparing>=0&&installing>preparing&&verifying>installing,"Typed install phases are missing or out of order.");
                Assert(Same(engine.VerifyInstalled(), Spec.InstallDirectory), "Installed verification returned another directory.");
                VerifyRegistrationAndShortcuts();
            });
            Check("launch uses the verified installed executable", delegate
            {
                engine.Launch();
                WaitFor(delegate { return File.Exists(Path.Combine(Spec.InstallDirectory, "fixture-launched")); }, "Installed fixture was not launched.");
            });
            Check("installed archive tampering is detected", delegate
            {
                var archive = Path.Combine(Spec.InstallDirectory, "resources", "app.asar");
                var bytes = File.ReadAllBytes(archive);
                try
                {
                    File.WriteAllText(archive, "corrupted"); ExpectFailure(delegate { engine.VerifyInstalled(); });
                    // 새 창의 기록 칸에는 그 파일 이름만 옮긴다(0.4.96 검수 F4)
                    AssertRecord(Caught(delegate { engine.VerifyInstalled(); }).Message, new[] { "확인하지 못한 파일: resources/app.asar" });
                }
                finally { File.WriteAllBytes(archive, bytes); }
            });
            holdDirectory = Path.Combine(Root, "held-process");
            held = Process.Start(new ProcessStartInfo(Path.Combine(Spec.InstallDirectory, Spec.ExecutableName), "--hold \"" + holdDirectory + "\"")
            { UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden });
            WaitFor(delegate { return File.Exists(Path.Combine(holdDirectory, "ready")); }, "Fixture process did not become ready.");
            Check("engine blocks a running application without stopping it", delegate
            {
                ExpectFailure(delegate { InstallOnWorker(engine); });
                Assert(!held.HasExited, "Engine stopped the fixture process.");
            });
            Check("only this Windows session's copies count as running", delegate
            {
                int own = InstallerEngine.CurrentSessionId();
                var mine = engine.ApplicationProcessesInSession(own);
                try { Assert(mine.Any(process => process.Id == held.Id), "The running fixture in this session was not counted."); }
                finally { foreach (Process process in mine) process.Dispose(); }
                // A session no process here can be in stands for another Windows account's session.
                var other = engine.ApplicationProcessesInSession(own + 4096);
                try { Assert(other.Count == 0, "A copy outside the inspected session was counted."); }
                finally { foreach (Process process in other) process.Dispose(); }
                Assert(engine.ApplicationProcessCount() >= 1 && !held.HasExited, "Session count missed or stopped the fixture.");
            });
            Check("automatic update rejects the same installed version while preserving its live process", delegate
            {
                ExpectFailure(delegate { engine.PrepareAutomaticUpdate(held.Id,new string('a',64),new string('b',64)); });
                Assert(!held.HasExited,"Rejected automatic update stopped the installed fixture.");
            });
            Check("NSIS race guard returns 20 and preserves the running process", delegate
            {
                Assert(Run(Backend, "/S /currentuser") == 20, "NSIS did not return the blocked-process code.");
                Assert(!held.HasExited, "NSIS stopped the fixture process.");
                engine.VerifyInstalled();
            });
            File.WriteAllText(Path.Combine(holdDirectory, "stop"), "stop only our fixture");
            Assert(held.WaitForExit(Patience), "Fixture did not exit voluntarily.");
            held.Dispose(); held = null;
            Check("automatic NSIS preserves a desktop shortcut deleted inside the native backend", delegate
            {
                Assert(File.Exists(DesktopShortcut()), "The existing fixture link is missing.");
                string oldValue = Environment.GetEnvironmentVariable("SYNK_FIXTURE_REMOVE_DESKTOP");
                try
                {
                    Environment.SetEnvironmentVariable("SYNK_FIXTURE_REMOVE_DESKTOP", (string)Fixture["token"]);
                    Task.Run(delegate { Engine(Spec).RunPayloadBackend(Progress, BackendProcess.DeadlineMilliseconds, true); }).GetAwaiter().GetResult();
                }
                finally { Environment.SetEnvironmentVariable("SYNK_FIXTURE_REMOVE_DESKTOP", oldValue); }
                Assert(!File.Exists(DesktopShortcut()), "NSIS recreated a shortcut deleted during the automatic handoff.");
            });
            Check("manual reinstall recreates a removed desktop shortcut and preserves external data", delegate
            {
                File.Delete(DesktopShortcut());
                InstallOnWorker(engine);
                engine.VerifyInstalled();
                VerifyRegistrationAndShortcuts();
                Assert(Hash(sentinel) == sentinelHash, "External synthetic account data changed.");
            });
            if (Fixture.ContainsKey("autoSuccess")) Check("an abrupt exit leaves a path-free stage and explicit recovery only clears a verified transaction", delegate
            {
                // 갑자기 끝난 자식은 풀어 둔 설치 엔진 폴더를, 명시 복구는 거래 백업 폴더를 남긴다. 이 시험이 만든 것만 골라 지운다
                HashSet<string> beforeCache = InstallerCacheFolders();
                string cache = null;
                try
                {
                Assert(Run(Assembly.GetExecutingAssembly().Location, "\"" + FixtureJson + "\" --interrupt-install") == 73,
                    "The child did not exit inside the transaction.");
                string marker = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "SYNK", "Installer", "Pending", Spec.Guid + ".txt");
                cache = File.ReadAllText(marker);
                Assert(File.ReadAllText(Path.Combine(cache, "stage.txt")) == "Installing", "The durable stage contained unexpected data.");
                string journal = Path.Combine(cache, "transaction.json");
                var backup = InstallerEngine.ReadJson<UpdateBackup>(journal);
                backup.State = "recovery-required";
                InstallerEngine.WriteJson(journal, backup);
                string archive = Path.Combine(Spec.InstallDirectory, "resources", "app.asar");
                byte[] saved = File.ReadAllBytes(archive);
                try
                {
                    File.WriteAllText(archive, "mixed installation");
                    Assert(RunRecovery() == 1 && File.ReadAllText(marker) == cache && File.ReadAllText(archive) == "mixed installation",
                        "Explicit recovery changed a mixed installation.");
                    backup.State = "restored";
                    InstallerEngine.WriteJson(journal, backup);
                    Assert(RunRecovery() == 1 && File.Exists(marker), "A closed label alone cleared a mixed installation.");
                }
                finally { File.WriteAllBytes(archive, saved); }
                backup.State = "installed";
                string targetVersion = backup.TargetVersion;
                backup.TargetVersion = "0.0.99";
                InstallerEngine.WriteJson(journal, backup);
                Assert(RunRecovery() == 1 && File.Exists(marker), "An installed label cannot certify only the previous version.");
                backup.TargetVersion = targetVersion;
                backup.State = "recovery-required";
                int owner = backup.OwnerProcessId;
                long ownerStart = backup.OwnerStartTicks;
                using (var live = Process.GetCurrentProcess()) { backup.OwnerProcessId = live.Id; backup.OwnerStartTicks = live.StartTime.ToUniversalTime().Ticks; }
                InstallerEngine.WriteJson(journal, backup);
                Assert(RunRecovery() == 1 && File.Exists(marker), "Recovery cleared a live owner's marker.");
                backup.OwnerProcessId = owner;
                backup.OwnerStartTicks = ownerStart;
                string productKey = backup.Registry[0].Name;
                backup.Registry[0].Name = productKey + "-other";
                InstallerEngine.WriteJson(journal, backup);
                Assert(RunRecovery() == 1 && File.Exists(marker), "Recovery cleared another product's transaction.");
                backup.Registry[0].Name = productKey;
                backup.RequireDesktopShortcut = null;
                InstallerEngine.WriteJson(journal, backup);
                ExpectFailure(delegate { Engine(Spec).Preflight(); });
                string desktop = DesktopShortcut();
                byte[] link = File.ReadAllBytes(desktop);
                File.Delete(desktop);
                try
                {
                    Assert(RunRecovery() == 0 && !File.Exists(marker) && !File.Exists(desktop) && RunRecovery() == 0,
                        "Explicit recovery did not retire a verified legacy transaction with a user-removed shortcut.");
                }
                finally { File.WriteAllBytes(desktop, link); }
                Assert(File.Exists(Path.Combine(cache, "application", Spec.ExecutableName)) && Hash(sentinel) == sentinelHash,
                    "Explicit recovery touched its backup or external data.");
                engine.VerifyInstalled();
                }
                finally { RemoveInterruptLeftovers(beforeCache, cache); }
            });
            Check("automatic update rejects wrong parent and invalid handoff without mutations", delegate
            {
                ExpectFailure(delegate { Engine(Spec).PrepareAutomaticUpdate(Process.GetCurrentProcess().Id,new string('a',64),new string('b',64)); });
                ExpectFailure(delegate { Engine(Spec).PrepareAutomaticUpdate(2147483647,"invalid",new string('b',64)); });
                Assert(SnapshotProductionRegistration()==productionBefore,"Automatic rejection touched production registration.");
                engine.VerifyInstalled();
            });
            if(Fixture.ContainsKey("timeoutBackend"))
            {
                Check("deadline stops descendants after parent exit then restores files registry shortcuts and preserves external data",delegate
                {
                    string backend=(string)Fixture["timeoutBackend"];
                    var limited=ReadSpec();limited.BackendSHA256=Hash(backend);limited.BackendBytes=new FileInfo(backend).Length;
                    limited.Files.Add(new InstallFile { Path="update-only.txt",Bytes=0,SHA256=new string('0',64) });
                    var timed=new InstallerEngine(limited,delegate { return File.OpenRead(backend); });
                    // 부모가 끝난 뒤에도 도는 자식을 제한 시간이 멈추는지 보려면, 이번 회차의 자식이 제한 시간 안에 떠서 맥박 파일에 적어야 한다.
                    // CPU가 바쁜 PC에서는 부모와 자식이 1.5초 안에 다 뜨지 못해 떨어졌다(2026-12-04). 자식이 뜨지 못한 회차는 되돌리기만 확인하고
                    // 더 긴 제한 시간으로 다시 한다. 멈춤 여유(제한 시간 + 18.5초)는 회차마다 그대로 본다.
                    // 회차마다 맥박 파일을 따로 줘서(SYNK_TIMEOUT_PULSE) 앞 회차에 남은 자식이 다음 회차의 기동으로 잡히지 않게 한다
                    InstallFailure failure=null;bool descendantRan=false;var pulses=new List<string>();
                    foreach(int deadline in new[] { 1500,6000,20000 })
                    {
                        ProgressStages.Clear();
                        string pulse=Path.Combine(Root,"timeout-pulse-"+deadline+".txt");pulses.Add(pulse);
                        if(File.Exists(pulse))File.Delete(pulse);
                        failure=null;var elapsed=Stopwatch.StartNew();
                        Environment.SetEnvironmentVariable("SYNK_TIMEOUT_PULSE",pulse);
                        try { Task.Run(delegate { return timed.InstallWithDeadline(Progress,deadline); }).GetAwaiter().GetResult(); }
                        catch(InstallFailure error) { failure=error; }
                        finally { Environment.SetEnvironmentVariable("SYNK_TIMEOUT_PULSE",null); }
                        Assert(failure!=null&&failure.CanRetry&&failure.BackendStopped,"Timed-out partial install was not safely retryable.");
                        AssertRollbackStages(false);
                        Assert(failure.Message.Contains("되돌렸어요"),"Failure did not disclose rollback status.");
                        Assert(elapsed.ElapsedMilliseconds<deadline+18500,"Timeout did not return within the bounded stop grace.");
                        descendantRan=File.Exists(pulse)&&new FileInfo(pulse).Length>0;
                        if(descendantRan)break;
                        Note("timeout backend descendant did not start within a "+deadline+"ms deadline; trying a longer one");
                    }
                    Assert(descendantRan,"Fixture descendant did not run.");
                    // 모든 회차의 자식이 멈췄는지: 자식은 0.04초마다 적으므로 1초 동안 어느 맥박 파일도 자라지 않아야 한다
                    Func<long[]> pulseLengths=delegate { return pulses.Select(file=>File.Exists(file)?new FileInfo(file).Length:-1).ToArray(); };
                    long[] prior=pulseLengths();Thread.Sleep(1000);
                    Assert(prior.SequenceEqual(pulseLengths()),"Descendant continued writing after rollback.");
                    Assert(!File.Exists(Path.Combine(Spec.InstallDirectory,"update-only.txt")),"Partial new payload remains.");
                    engine.VerifyInstalled();VerifyRegistrationAndShortcuts();
                    Assert(Hash(sentinel)==sentinelHash,"Timeout rollback changed external account data.");
                    Assert(Same(timed.Preflight(),Spec.InstallDirectory),"Safe rollback did not release the retry barrier.");
                });
                Check("unconfirmed backend stop never rolls back or relaunches and blocks reopening the installer",delegate
                {
                    using(var parent=Process.GetCurrentProcess())
                    {
                        // A terminated disposable process satisfies the same parent-exit precondition.
                        using(var exited=Process.Start(new ProcessStartInfo(Path.Combine(Spec.InstallDirectory,Spec.ExecutableName)){UseShellExecute=false,CreateNoWindow=true}))
                        {
                            try
                            {
                                Assert(exited.WaitForExit(Patience),"Fixture parent did not exit.");
                                var session=new AutomaticUpdateSession { Parent=exited,Directory=Spec.InstallDirectory,Version=Spec.Version,ExecutableSHA256=Hash(Path.Combine(Spec.InstallDirectory,Spec.ExecutableName)),AsarSHA256=Hash(Path.Combine(Spec.InstallDirectory,"resources","app.asar")),Nonce=new string('a',64),InstallerSHA256=new string('b',64) };
                                bool relaunched=false;var blocked=Engine(ReadSpec());
                                var result=Task.Run(delegate { return blocked.InstallAutomaticUpdateCore(session,Progress,delegate(Action<InstallProgress> progress) { throw new InstallFailure("Synthetic stop confirmation failure",false,false); },delegate(string executable,string arguments){relaunched=true;}); }).GetAwaiter().GetResult();
                                Assert(!result.Restored&&!result.Updated&&!relaunched,"Unconfirmed stop attempted recovery or launch.");
                                Assert(result.Message.Contains("일부 바뀌었을 수")&&result.Message.Contains("되돌릴 원본"),"Uncertain state not disclosed.");
                                // The record keeps only values (0.4.96 F4); the engine message keeps the recovery command.
                                List<string> kept=FailureValues.Of(result.Message);string label="되돌릴 원본: ";
                                Assert(kept.Count==2&&kept[0].StartsWith(label,StringComparison.Ordinal)&&Directory.Exists(kept[0].Substring(label.Length))&&kept[1]=="Synthetic stop confirmation failure","The record lost the backup folder or kept an engine sentence: "+String.Join(" | ",kept));
                                AssertRecord(result.Message,kept.ToArray());
                                Assert(result.Message.Contains(InstallerEngine.RecoveryHelp),"The uncertain-state message lost the recovery command.");
                                InstallFailure failure=null;try { Engine(ReadSpec()).Preflight(); }catch(InstallFailure error){failure=error;}
                                Assert(failure!=null&&!failure.CanRetry,"New installer did not respect unresolved transaction barrier.");
                                Assert(FailureKind.Of(failure)==FailureKind.Pending,"The unfinished-install barrier carries no kind.");
                                AssertRecord(failure.Message,new[] { "되돌리기 안내: "+Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt") });
                                Assert(failure.Message.Contains(InstallerEngine.RecoveryHelp),"The unfinished-install barrier lost the recovery command.");
                                failure=null;try { Engine(ReadSpec()).PrepareAutomaticUpdate(exited.Id,new string('a',64),new string('b',64)); }catch(InstallFailure error){failure=error;}
                                Assert(failure!=null&&!failure.CanRetry&&FailureKind.Of(failure)==FailureKind.Pending,"Automatic update did not identify the unresolved transaction before READY.");
                                string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                                Assert(File.Exists(pending),"Recovery marker missing.");
                                // Injected failure launched no backend, so this fixture alone can clear its barrier.
                                File.Delete(pending);engine.VerifyInstalled();Assert(Hash(sentinel)==sentinelHash,"Uncertain branch changed account data.");
                            }
                            // 실패로 끝나도 이 fixture가 만든 표시는 치운다(백업은 끝 정리에서 표시와 함께 다룬다)
                            finally { ClearFixturePendingMarker(); }
                        }
                    }
                });
                Check("automatic update timeout uses the same bounded backend and restores previous application before recovery launch",delegate
                {
                    ProgressStages.Clear();
                    string backend=(string)Fixture["timeoutBackend"];var limited=ReadSpec();limited.Version="0.0.2";limited.BackendSHA256=Hash(backend);limited.BackendBytes=new FileInfo(backend).Length;
                    limited.Files.Add(new InstallFile { Path="update-only.txt",Bytes=0,SHA256=new string('0',64) });
                    var timed=new InstallerEngine(limited,delegate { return File.OpenRead(backend); });
                    using(var exited=Process.Start(new ProcessStartInfo(Path.Combine(Spec.InstallDirectory,Spec.ExecutableName)){UseShellExecute=false,CreateNoWindow=true}))
                    {
                        Assert(exited.WaitForExit(Patience),"Automatic timeout fixture parent did not exit.");
                        string nonce=System.Guid.NewGuid().ToString("N")+System.Guid.NewGuid().ToString("N");
                        var session=new AutomaticUpdateSession { Parent=exited,Directory=Spec.InstallDirectory,Version=Spec.Version,ExecutableSHA256=Hash(Path.Combine(Spec.InstallDirectory,Spec.ExecutableName)),AsarSHA256=Hash(Path.Combine(Spec.InstallDirectory,"resources","app.asar")),Nonce=nonce,InstallerSHA256=new string('b',64) };
                        int launches=0;
                        var result=Task.Run(delegate { return timed.InstallAutomaticUpdateCore(session,Progress,progress => timed.RunPayloadBackend(progress,1500,true),delegate(string executable,string arguments){engine.VerifyInstalled();VerifyRegistrationAndShortcuts();Assert(arguments=="--synk-update-recovery="+nonce,"Timeout recovery token differs");launches++;}); }).GetAwaiter().GetResult();
                        Assert(result.Restored&&result.Relaunched&&!result.Updated&&launches==1,"Automatic timeout did not recover exactly once: "+result.Message);
                        AssertRollbackStages(true);
                        Assert(!File.Exists(Path.Combine(Spec.InstallDirectory,"update-only.txt")),"Automatic timeout left partial payload.");
                        Assert(Hash(sentinel)==sentinelHash,"Automatic timeout changed external account data.");
                        Assert(result.RecoveryFile.EndsWith(Spec.AppId+".json",StringComparison.Ordinal),"Fixture recovery file differs");File.Delete(result.RecoveryFile);
                    }
                });
                Func<Process> exitedParent=delegate
                {
                    var started=Stopwatch.StartNew();
                    var exited=Process.Start(new ProcessStartInfo(Path.Combine(Spec.InstallDirectory,Spec.ExecutableName)){UseShellExecute=false,CreateNoWindow=true});
                    Assert(exited.WaitForExit(Patience),"Failure-record fixture parent did not exit.");
                    if(started.ElapsedMilliseconds>5000)Note("slow fixture parent "+started.ElapsedMilliseconds+"ms");
                    return exited;
                };
                Func<string,Process> holdingProcess=delegate(string name)
                {
                    string folder=Path.Combine(Root,name);
                    var holder=Process.Start(new ProcessStartInfo(Path.Combine(Spec.InstallDirectory,Spec.ExecutableName),"--hold \""+folder+"\""){UseShellExecute=false,CreateNoWindow=true});
                    for(var clock=Stopwatch.StartNew();!File.Exists(Path.Combine(folder,"ready"));Thread.Sleep(20))Assert(clock.ElapsedMilliseconds<Patience,"Held fixture did not start.");
                    return holder;
                };
                Func<Process,AutomaticUpdateSession> sessionFor=delegate(Process exited)
                {
                    return new AutomaticUpdateSession { Parent=exited,Directory=Spec.InstallDirectory,Version=Spec.Version,ExecutableSHA256=Hash(Path.Combine(Spec.InstallDirectory,Spec.ExecutableName)),AsarSHA256=Hash(Path.Combine(Spec.InstallDirectory,"resources","app.asar")),Nonce=System.Guid.NewGuid().ToString("N")+System.Guid.NewGuid().ToString("N"),InstallerSHA256=new string('b',64) };
                };
                string failureRecord=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Diagnostics",Spec.AppId+".last-update-failure.json");
                Check("early preparation leaves existing or concurrently published Pending untouched", delegate
                {
                    var next = ReadSpec(); next.Version = "0.0.2";
                    var early = Engine(next);
                    string pending = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SYNK", "Installer", "Pending", next.Guid + ".txt");
                    Directory.CreateDirectory(Path.GetDirectoryName(pending));
                    string guard = pending + ".settling", folder = "early-check-pending";
                    using (var caller = holdingProcess(folder))
                    try
                    {
                        File.WriteAllText(pending, "previous transaction");
                        // Opening and disposing the settlement guard would remove it.
                        File.WriteAllText(guard, "previous guard");
                        bool hashed = false;
                        int installerHashWaits = 0;
                        Func<string> getInstallerHash = delegate { installerHashWaits++; return new string('b',64); };
                        var deferred = early.TryPrepareBeforeWindow(caller.Id, new string('a',64), getInstallerHash, delegate { hashed = true; });
                        Assert(deferred == null && installerHashWaits == 0 && !hashed && File.ReadAllText(pending) == "previous transaction" && File.ReadAllText(guard) == "previous guard",
                            "Speculative preparation settled or entered a previous transaction.");
                        File.Delete(pending);
                        Directory.CreateDirectory(pending);
                        Assert(early.TryPrepareBeforeWindow(caller.Id, new string('a',64), getInstallerHash, null) == null && installerHashWaits == 0, "An unexpected directory at Pending was accepted or waited for the installer hash.");
                        var obstruction = Caught(delegate { early.PrepareAutomaticUpdate(caller.Id, new string('a',64), new string('b',64), delegate { hashed = true; }); });
                        Assert(FailureKind.Of(obstruction) == FailureKind.PendingWrite && !hashed && Directory.Exists(pending),
                            "Window fallback acknowledged a directory where the new Pending marker must go.");
                        Directory.Delete(pending);
                        deferred = early.TryPrepareBeforeWindow(caller.Id, new string('a',64), getInstallerHash, delegate { File.WriteAllText(pending, "concurrent transaction"); });
                        Assert(deferred == null && installerHashWaits == 1 && File.ReadAllText(pending) == "concurrent transaction" && File.ReadAllText(guard) == "previous guard" && !caller.HasExited,
                            "Pending published during validation was touched or passed early approval.");
                        File.Delete(pending);
                        var race = Caught(delegate { early.PrepareAutomaticUpdate(caller.Id, new string('a',64), new string('b',64), delegate { File.WriteAllText(pending, "after window"); }); });
                        Assert(FailureKind.Of(race) == FailureKind.Pending && File.ReadAllText(pending) == "after window", "Window fallback approved a transaction published during its hashes.");
                        using (var unreadable = File.Open(pending, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
                        {
                            Assert(early.TryPrepareBeforeWindow(caller.Id, new string('a',64), getInstallerHash, null) == null && installerHashWaits == 1, "Early approval passed a locked marker or waited for the installer hash.");
                            var blocked = Caught(delegate { early.PrepareAutomaticUpdate(caller.Id, new string('a',64), new string('b',64)); });
                            Assert(FailureKind.Of(blocked) == FailureKind.Pending, "Window fallback accepted an unreadable marker.");
                        }
                        Assert(File.ReadAllText(pending) == "after window", "An unreadable marker changed during settlement.");
                    }
                    finally
                    {
                        File.WriteAllText(Path.Combine(Root, folder, "stop"), "stop"); caller.WaitForExit(Patience);
                        if (Directory.Exists(pending)) Directory.Delete(pending);
                        if (File.Exists(pending)) File.Delete(pending);
                        if (File.Exists(guard)) File.Delete(guard);
                    }
                });
                Check("early file locks defer to full window validation and an exited caller cannot receive READY", delegate
                {
                    var next = ReadSpec(); next.Version = "0.0.2";
                    var early = Engine(next);
                    string nonce = new string('a',64), hash = new string('b',64), folder = "early-lock-and-parent";
                    string archive = Path.Combine(Spec.InstallDirectory, "resources", "app.asar");
                    using (var caller = holdingProcess(folder))
                    try
                    {
                        foreach (bool byteRange in new[] { false, true })
                        {
                            using (var heldArchive = File.Open(archive, FileMode.Open, FileAccess.Read, byteRange ? FileShare.Read : FileShare.None))
                            {
                                if (byteRange) heldArchive.Lock(0, 1);
                                var deferred = early.TryPrepareBeforeWindow(caller.Id, nonce, delegate { return hash; }, null);
                                Assert(deferred == null, "Early validation cached or approved a transient archive lock.");
                                var stillHeld = Caught(delegate { early.PrepareAutomaticUpdate(caller.Id, nonce, hash); });
                                int expectedCode = byteRange ? 33 : 32;
                                Assert(stillHeld.HResult == unchecked((int)0x80070000) + expectedCode && InstallerEngine.IsTemporaryFileLock(stillHeld),
                                    "Window validation bypassed a lock or misclassified its error.");
                            }
                            using (var retry = early.PrepareAutomaticUpdate(caller.Id, nonce, hash))
                            {
                                retry.ConfirmParentForReady();
                                Assert(retry.AsarSHA256 == Hash(archive), "Window validation did not hash the released archive.");
                            }
                        }
                        var invalid = Caught(delegate { early.TryPrepareBeforeWindow(caller.Id, nonce, delegate { return "invalid"; }, null); });
                        Assert(invalid is ArgumentException && !InstallerEngine.IsTemporaryFileLock(invalid), "A permanent validation error was deferred.");
                        using (var beforeWindow = early.TryPrepareBeforeWindow(caller.Id, nonce, delegate { return hash; }, null))
                        using (var afterWindow = early.PrepareAutomaticUpdate(caller.Id, nonce, hash))
                        {
                            beforeWindow.ConfirmParentForReady(); afterWindow.ConfirmParentForReady();
                            File.WriteAllText(Path.Combine(Root, folder, "stop"), "stop before acknowledgement");
                            Assert(caller.WaitForExit(Patience), "The fixture caller did not exit before acknowledgement.");
                            ExpectFailure(beforeWindow.ConfirmParentForReady);
                            ExpectFailure(afterWindow.ConfirmParentForReady);
                        }
                    }
                    finally { File.WriteAllText(Path.Combine(Root, folder, "stop"), "stop"); caller.WaitForExit(Patience); }
                });
                Check("installed hashes finish before the wrapper join and changes during that join prevent READY", delegate
                {
                    var next = ReadSpec(); next.Version = "0.0.2";
                    var early = Engine(next);
                    string folder = "overlapping-hashes", nonce = new string('a', 64), wrapperHash = new string('b', 64);
                    string archive = Path.Combine(Spec.InstallDirectory, "resources", "app.asar"), exe = Path.Combine(Spec.InstallDirectory, Spec.ExecutableName);
                    string pending = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SYNK", "Installer", "Pending", next.Guid + ".txt");
                    using (var caller = holdingProcess(folder))
                    try
                    {
                        var order = new List<string>();
                        // A running image can still be renamed; only the installer's live
                        // read handle should make this operation fail during the hash join.
                        foreach (string file in new[] { exe, archive })
                        {
                            string renamed = file + ".rename-control";
                            File.Move(file, renamed);
                            File.Move(renamed, file);
                        }
                        Action before = delegate { order.Add("hashing"); }, after = delegate { order.Add("hashed"); };
                        Func<string> join = delegate {
                            Assert(order.SequenceEqual(new[] { "hashing", "hashed" }), "Waiting for the wrapper serialized the installed hashes.");
                            order.Add("joined");
                            foreach (string file in new[] { exe, archive })
                            {
                                string renamed = file + ".during-join";
                                try {
                                    Assert(InstallerEngine.IsTemporaryFileLock(Caught(delegate { File.Move(file, renamed); })), "The installed name was not protected: " + file);
                                } finally {
                                    if (File.Exists(renamed)) File.Move(renamed, file);
                                }
                                Assert(InstallerEngine.IsTemporaryFileLock(Caught(delegate { File.Delete(file); })), "The installed file could be removed: " + file);
                            }
                            // Writing an executing image is already denied by Windows. The archive
                            // specifically tests that the installer declines another writer's access.
                            Assert(InstallerEngine.IsTemporaryFileLock(Caught(delegate {
                                using (File.Open(archive, FileMode.Open, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete)) { }
                            })), "The installed archive permitted writing while waiting for the wrapper.");
                            return wrapperHash;
                        };
                        using (var accepted = early.TryPrepareBeforeWindow(caller.Id, nonce, join, before, after))
                            Assert(accepted != null && accepted.InstallerSHA256 == wrapperHash && accepted.ExecutableSHA256 == Hash(exe) && accepted.AsarSHA256 == Hash(archive),
                                "Overlapping input reads did not produce all three complete SHA-256 values.");
                        order.Clear();
                        using (var serial = early.PrepareAutomaticUpdate(caller.Id, nonce, wrapperHash, before, after))
                            Assert(order.SequenceEqual(new[] { "hashing", "hashed" }) && serial.InstallerSHA256 == wrapperHash, "Window validation did not time both installed hashes together.");
                        ExpectFailure(delegate { early.TryPrepareBeforeWindow(caller.Id, nonce, delegate { return wrapperHash + "\n"; }, null); });
                        using (var registrationHive = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64))
                        foreach (bool changeVersion in new[] { false, true })
                        using (var key = registrationHive.OpenSubKey(changeVersion ? UninstallKey() : InstallKey(), true))
                        {
                            string field = changeVersion ? "DisplayVersion" : "InstallLocation";
                            string original = (string)key.GetValue(field);
                            try {
                                var error = Caught(delegate {
                                    early.TryPrepareBeforeWindow(caller.Id, nonce, delegate {
                                        key.SetValue(field, changeVersion ? "0.0.9" : Path.Combine(Root, "other-registration")); return wrapperHash;
                                    }, null);
                                });
                                Assert(error is InvalidOperationException, "Registration changed while waiting for the wrapper but early validation accepted it.");
                            } finally { key.SetValue(field, original); }
                        }
                        var raced = early.TryPrepareBeforeWindow(caller.Id, nonce, delegate { File.WriteAllText(pending, "joined while busy"); return wrapperHash; }, null);
                        Assert(raced == null && File.ReadAllText(pending) == "joined while busy", "The wrapper join raced through an unsettled Pending marker.");
                        File.Delete(pending);
                        var gone = Caught(delegate { early.TryPrepareBeforeWindow(caller.Id, nonce, delegate {
                            File.WriteAllText(Path.Combine(Root, folder, "stop"), "stop before wrapper completion");
                            Assert(caller.WaitForExit(Patience), "The caller did not exit during the wrapper join."); return wrapperHash;
                        }, null); });
                        Assert(gone is InvalidOperationException && caller.HasExited, "The caller exited during the wrapper join but was still accepted.");
                    }
                    finally
                    {
                        File.WriteAllText(Path.Combine(Root, folder, "stop"), "stop"); caller.WaitForExit(Patience);
                        if (File.Exists(pending)) File.Delete(pending);
                    }
                });
                Check("a startup failure reopens only the unchanged previous app once after its caller has quit", delegate
                {
                    var next = ReadSpec(); next.Version = "0.0.2";
                    var early = Engine(next);
                    string privateRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SYNK", "Installer");
                    string pending = Path.Combine(privateRoot, "Pending", next.Guid + ".txt");
                    string recovery = Path.Combine(privateRoot, "Recovery", next.AppId + ".json");
                    string launched = Path.Combine(Spec.InstallDirectory, "fixture-launched"), archive = Path.Combine(Spec.InstallDirectory, "resources", "app.asar");
                    string folder = "early-startup-failure", otherFolder = "other-during-startup-failure";
                    Func<Process, AutomaticUpdateSession> approve = delegate(Process caller) {
                        string nonce = Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N");
                        var result = early.TryPrepareBeforeWindow(caller.Id, nonce, delegate { return new string('b',64); }, null);
                        Assert(result != null && result.ExecutableSHA256 == Hash(Path.Combine(Spec.InstallDirectory, Spec.ExecutableName)) && result.AsarSHA256 == Hash(archive),
                            "Early preparation did not authenticate both complete installed files.");
                        return result;
                    };
                    using (var caller = holdingProcess(folder))
                    try
                    {
                        if (File.Exists(launched)) File.Delete(launched);
                        using (var running = approve(caller))
                        using (var changed = approve(caller))
                        using (var competitor = approve(caller))
                        using (var other = approve(caller))
                        using (var aborted = approve(caller))
                        using (var replaced = approve(caller))
                        using (var success = approve(caller))
                        {
                            early.ProcessExitGraceMilliseconds = 50;
                            ExpectFailure(delegate { early.ReopenAfterStartupFailure(running, 10); });
                            Assert(!caller.HasExited && !File.Exists(launched) && !File.Exists(recovery), "A still-running caller was reopened.");
                            File.WriteAllText(Path.Combine(Root, folder, "stop"), "stop");
                            Assert(caller.WaitForExit(Patience), "Early caller did not quit.");
                            ExpectFailure(delegate { early.ReopenAfterStartupFailure(running, 10); });
                            var original = File.ReadAllBytes(archive);
                            try {
                                File.AppendAllText(archive, "changed since approval");
                                ExpectFailure(delegate { early.ReopenAfterStartupFailure(changed); });
                            } finally { File.WriteAllBytes(archive, original); }
                            early.BeforeLaunch = delegate { File.WriteAllText(pending, "new transaction"); };
                            ExpectFailure(delegate { early.ReopenAfterStartupFailure(competitor); });
                            Assert(File.ReadAllText(pending) == "new transaction" && !File.Exists(recovery), "Reopen overwrote another transaction's state.");
                            File.Delete(pending); early.BeforeLaunch = null;
                            foreach (var session in new[] { aborted, replaced })
                            {
                                bool foreign = session == replaced;
                                int pid = Process.GetCurrentProcess().Id;
                                string arrival = Handoff.ArrivalFile(next.AppId);
                                var quiet = new HandoffNote { Quiet = true, Visibility = "hidden", Cut = 0.5 };
                                DateTime since = DateTime.UtcNow;
                                ArrivalNote published = null;
                                bool earlierRequest = false;
                                early.BeforeLaunch = delegate { earlierRequest = ShowRequest.Take(next.AppId, pid, since); };
                                bool checkedArrival = false;
                                ExpectFailure(delegate {
                                    early.ReopenAfterStartupFailure(session, 60000, delegate {
                                        Assert(ShowRequest.Write(next.AppId, pid), "Late request was not published.");
                                        published = Handoff.WriteStartupArrival(next.AppId, quiet, session.Version, pid, since, earlierRequest);
                                        var received = InstallerEngine.ReadJson<ArrivalNote>(arrival);
                                        checkedArrival = received.Visibility == "front" && received.Width == 0 && received.Height == 0;
                                        if (foreign) {
                                            InstallerEngine.WriteJson(recovery, new RecoveryMarker { AppId = next.AppId, Nonce = "other-session" });
                                            Handoff.WriteArrival(next.AppId, new ArrivalNote { Kind = "restored", Version = session.Version, InstallerPid = pid + 1 });
                                        }
                                        File.WriteAllText(pending, "competing session during arrival publication");
                                    }, delegate { Handoff.CancelStartupArrival(next.AppId, published); });
                                });
                                Assert(!earlierRequest && checkedArrival && !File.Exists(launched), "Late request without bounds was lost or a cancelled launch started.");
                                Assert(File.ReadAllText(pending) == "competing session during arrival publication", "Startup cleanup changed a competing Pending.");
                                File.Delete(pending);
                                if (foreign) {
                                    Assert(InstallerEngine.ReadJson<RecoveryMarker>(recovery).Nonce == "other-session" && InstallerEngine.ReadJson<ArrivalNote>(arrival).InstallerPid == pid + 1, "Startup cleanup removed another session's record.");
                                    File.Delete(recovery); File.Delete(arrival);
                                } else Assert(!File.Exists(recovery) && !File.Exists(arrival), "Cancelled startup left its own recovery or arrival record.");
                            }
                            early.BeforeLaunch = null;
                            using (var another = holdingProcess(otherFolder))
                            try { ExpectFailure(delegate { early.ReopenAfterStartupFailure(other); }); }
                            finally { File.WriteAllText(Path.Combine(Root, otherFolder, "stop"), "stop"); another.WaitForExit(Patience); }
                            Assert(!File.Exists(launched) && !File.Exists(recovery), "Reopen wrote state or launched while the previous app was unsafe.");
                            string briefFolder = "short-lived-during-reopen";
                            bool archiveHeld = false;
                            early.BeforeLaunch = delegate {
                                try { using (File.OpenWrite(archive)) { } }
                                catch (IOException) { archiveHeld = true; }
                            };
                            using (var brief = holdingProcess(briefFolder))
                            {
                                var leave = Task.Run(delegate {
                                    Thread.Sleep(350);
                                    File.WriteAllText(Path.Combine(Root, briefFolder, "stop"), "request forwarded");
                                });
                                early.ProcessExitGraceMilliseconds = 5000;
                                try { early.ReopenAfterStartupFailure(success); }
                                finally { File.WriteAllText(Path.Combine(Root, briefFolder, "stop"), "stop"); leave.GetAwaiter().GetResult(); brief.WaitForExit(Patience); }
                            }
                            Assert(archiveHeld && File.ReadAllText(launched) == "--synk-update-recovery=" + success.Nonce && File.ReadAllText(recovery).Contains(success.Nonce),
                                "The previous app was not reopened with its verified recovery marker.");
                            File.Delete(launched);
                            ExpectFailure(delegate { early.ReopenAfterStartupFailure(success); });
                            Assert(!File.Exists(launched), "The same approval launched the app twice.");
                        }
                    }
                    finally
                    {
                        File.WriteAllText(Path.Combine(Root, folder, "stop"), "stop"); caller.WaitForExit(Patience);
                        if (File.Exists(pending)) File.Delete(pending);
                        if (File.Exists(recovery)) File.Delete(recovery);
                    }
                    engine.VerifyInstalled();
                });
                Check("a failed directory flush after Pending publication keeps the owned marker and journal and blocks installation", delegate
                {
                    var subject = Engine(ReadSpec());
                    string cache = Path.Combine(Root,"held-cache-" + Guid.NewGuid().ToString("N"));
                    string directory = Path.Combine(cache,"transaction"), journal = Path.Combine(directory,"transaction.json");
                    Directory.CreateDirectory(directory);
                    string pending = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                    try {
                        // This fixture's private directory denies write sharing. NTFS can still
                        // create and rename children, but it cannot open the parent to flush it.
                        using (var directoryHandle = OpenDirectoryForTest(cache, 0x80000000, 5, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero)) {
                            Assert(!directoryHandle.IsInvalid, "Unable to hold the fixture's private directory.");
                            var failure = Caught(delegate { subject.BeginTransaction(new UpdateBackup { Directory=directory }); }) as InstallFailure;
                            Assert(failure!=null && FailureKind.Of(failure)==FailureKind.PendingSync && !failure.CanRetry && failure.BackendStopped,
                                "The installer accepted an unconfirmed transaction or treated its own marker as an old one.");
                            Assert(FailureValues.Of(failure.Message).Contains("되돌릴 원본: "+directory),
                                "The Pending sync failure did not identify the actual backup directory.");
                            Assert(failure.InnerException is IOException && File.ReadAllText(pending)==directory &&
                                InstallerEngine.ReadJson<UpdateBackup>(journal).State=="installing", "A failed directory flush lost the published marker or journal.");
                        }
                        Assert(FailureKind.Of(Caught(delegate { Engine(ReadSpec()).Preflight(); }))==FailureKind.Pending &&
                            File.ReadAllText(pending)==directory, "Another installer passed the unconfirmed recovery barrier.");
                        engine.VerifyInstalled();
                    }
                    finally {
                        if(File.Exists(pending)&&File.ReadAllText(pending)==directory)File.Delete(pending);
                        if(File.Exists(journal))File.Delete(journal);
                        Directory.Delete(directory);
                        Directory.Delete(cache);
                    }
                });
                Check("manual installation stops before changing files when a new Pending marker cannot be created",delegate
                {
                    string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                    // Only obstruct this fixture's marker. A directory at the destination prevents atomic publication.
                    Directory.CreateDirectory(pending);
                    try
                    {
                        var failure=Caught(delegate { Task.Run(delegate { return Engine(ReadSpec()).Install(Progress); }).GetAwaiter().GetResult(); }) as InstallFailure;
                        Assert(failure!=null&&FailureKind.Of(failure)==FailureKind.PendingWrite&&!failure.CanRetry&&failure.BackendStopped,"Marker creation failure was not distinguished from a previous install.");
                        Assert(failure.InnerException!=null&&!failure.Message.Contains(failure.InnerException.Message),"Marker creation leaked a low-level exception into its guidance.");
                        string path=FailureValues.Of(failure.Message).Single();
                        Assert(path.StartsWith("되돌릴 원본: ",StringComparison.Ordinal)&&Directory.Exists(path.Substring("되돌릴 원본: ".Length)),"Missing recovery folder for manual marker failure.");
                        engine.VerifyInstalled();VerifyRegistrationAndShortcuts();
                    }
                    finally { Directory.Delete(pending); }
                });
                Check("a missing Pending write reopens only an unchanged verified app and blocks an interrupted recovery",delegate
                {
                    string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                    foreach(bool duringRecovery in new[] { false,true })
                    using(Process exited=exitedParent())
                    {
                        bool installCalled=false;int launches=0;var session=sessionFor(exited);
                        if(!duringRecovery)Directory.CreateDirectory(pending);
                        try
                        {
                            var updating=Engine(ReadSpec());
                            var result=Task.Run(delegate { return updating.InstallAutomaticUpdateCore(session,Progress,delegate(Action<InstallProgress> progress) {
                                installCalled=true;
                                if(!duringRecovery)throw new Exception("Backend was invoked without a marker");
                                File.Delete(pending);Directory.CreateDirectory(pending);
                                throw new InstallFailure("Synthetic unconfirmed backend stop",false,false);
                            },delegate(string executable,string arguments) {
                                Assert(arguments=="--synk-update-recovery="+session.Nonce&&Same(executable,Path.Combine(session.Directory,Spec.ExecutableName)),"Wrong recovery launch.");
                                launches++;
                            }); }).GetAwaiter().GetResult();
                            Assert(installCalled==duringRecovery&&!result.Updated&&result.FailureKind==FailureKind.PendingWrite,"Lost Pending failure kind or ran the backend before opening a transaction.");
                            if(duringRecovery)
                            {
                                Assert(launches==0&&!result.Restored&&!result.Relaunched,"Interrupted recovery reopened an unverified app.");
                                string value=FailureValues.Of(result.Message).Single(),label="되돌릴 원본: ";
                                Assert(value.StartsWith(label,StringComparison.Ordinal)&&!result.Message.Contains("Synthetic"),"Marker creation exposed engine text or omitted the backup location.");
                                string backup=value.Substring(label.Length);
                                Assert(File.Exists(Path.Combine(backup,"application",Spec.ExecutableName)),"A blocked install discarded the recovery copy.");
                                Assert(InstallerEngine.ReadJson<UpdateBackup>(Path.Combine(backup,"transaction.json")).State=="recovery-required","Interrupted recovery left a settleable journal.");
                            }
                            else
                            {
                                Assert(launches==1&&result.Restored&&result.Relaunched&&result.RestoredStatus=="unchanged"&&result.Message.Contains("복구 표시"),"Verified unchanged app did not reopen once after the marker write failed.");
                                var marker=InstallerEngine.ReadJson<RecoveryMarker>(result.RecoveryFile);
                                Assert(marker.Status=="unchanged"&&marker.Nonce==session.Nonce&&marker.AppId==Spec.AppId&&marker.ExecutableSHA256==session.ExecutableSHA256&&marker.AsarSHA256==session.AsarSHA256&&marker.InstallerSHA256==session.InstallerSHA256,"Unchanged recovery did not bind the session and the verified files.");
                                var record=InstallerEngine.ReadJson<UpdateFailureRecord>(failureRecord);
                                Assert(record.Outcome=="unchanged"&&record.Stage=="begin-transaction"&&record.Message.Contains("복구 표시"),"Unchanged recovery lost the marker failure diagnosis.");
                                File.Delete(result.RecoveryFile);
                            }
                            engine.VerifyInstalled();VerifyRegistrationAndShortcuts();
                        }
                        finally { if(Directory.Exists(pending))Directory.Delete(pending); }
                    }
                });
                Check("unchanged recovery after a Pending write failure refuses changed original bytes and a competing transaction",delegate
                {
                    string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                    string archive=Path.Combine(Spec.InstallDirectory,"resources","app.asar"),other=Path.Combine(Root,"competing-transaction");
                    byte[] original=File.ReadAllBytes(archive);
                    foreach(bool changeArchive in new[] { true,false })
                    using(Process exited=exitedParent())
                    {
                        var session=sessionFor(exited);var updating=Engine(ReadSpec());bool injected=false,launched=false;
                        Directory.CreateDirectory(pending);
                        if(!changeArchive)updating.BeforeLaunch=delegate {
                            Directory.Delete(pending);File.WriteAllText(pending,other);injected=true;
                        };
                        try
                        {
                            var result=Task.Run(delegate { return updating.InstallAutomaticUpdateCore(session,delegate(InstallProgress progress) {
                                Progress(progress);
                                if(changeArchive&&progress.Stage==InstallStage.BackingUp&&progress.Percentage==100)
                                { File.AppendAllText(archive,"altered after backup");injected=true; }
                            },delegate(Action<InstallProgress> progress) { throw new Exception("Backend started without a marker"); },
                                delegate(string executable,string arguments){launched=true;}); }).GetAwaiter().GetResult();
                            Assert(injected&&!launched&&!result.Relaunched&&!result.Restored,"Unchanged recovery opened an unverified or contested installation.");
                            if(changeArchive)Assert(result.FailureKind==FailureKind.PendingWrite&&InstallerEngine.ReadJson<UpdateFailureRecord>(failureRecord).Message.Contains("이전 앱 상태"),"Missing verification of original installation before reopening.");
                            else
                            {
                                Assert(result.FailureKind==FailureKind.Pending&&File.ReadAllText(pending)==other,"Recovery overwrote a competing transaction.");
                                string recovery=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Recovery",Spec.AppId+".json");
                                Assert(!File.Exists(recovery),"A blocked relaunch published a recovery nonce after another transaction took over.");
                            }
                        }
                        finally
                        {
                            if(Directory.Exists(pending))Directory.Delete(pending);
                            if(File.Exists(pending))File.Delete(pending);
                            if(changeArchive)File.WriteAllBytes(archive,original);
                            string recovery=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Recovery",Spec.AppId+".json");
                            if(File.Exists(recovery))File.Delete(recovery);
                        }
                    }
                });
                Check("the diagnostic retains install, rollback and Pending write errors within its size limit",delegate
                {
                    string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                    const string installError="Synthetic initial install failure",restoreError="Synthetic rollback failure";
                    using(Process exited=exitedParent())
                    try
                    {
                        bool launched=false;
                        var result=Task.Run(delegate { return Engine(ReadSpec()).InstallAutomaticUpdateCore(sessionFor(exited),delegate(InstallProgress progress) {
                            if(progress.Stage==InstallStage.Restoring)throw new InvalidOperationException(restoreError);
                            Progress(progress);
                        },delegate(Action<InstallProgress> progress) {
                            File.Delete(pending);Directory.CreateDirectory(pending);
                            throw new IOException(installError+new string('x',6500));
                        },delegate(string executable,string arguments){launched=true;}); }).GetAwaiter().GetResult();
                        Assert(!launched&&result.FailureKind==FailureKind.PendingWrite&&!result.Message.Contains("Synthetic"),"Internal diagnostics reached the user or allowed relaunch.");
                        var record=InstallerEngine.ReadJson<UpdateFailureRecord>(failureRecord);
                        string[] causes=record.Detail.Split(new[] {"\n--\n"},StringSplitOptions.None);
                        Assert(record.Message==restoreError&&record.Detail.Length<=6000&&causes.Length==3&&causes[0].Contains(installError)&&causes[1].Contains(restoreError),"The bounded record lost an install or rollback error.");
                        Assert(causes[2].StartsWith("System.IO.IOException: ",StringComparison.Ordinal)||causes[2].StartsWith("System.UnauthorizedAccessException: ",StringComparison.Ordinal),"The marker write exception is missing from the diagnostic.");
                    }
                    finally { if(Directory.Exists(pending))Directory.Delete(pending); }
                });
                Check("recovery preserves an unrelated Pending marker and identifies both recovery locations",delegate
                {
                    string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                    string other=Path.Combine(Root,"another-transaction"),backup=null;
                    using(Process exited=exitedParent())
                    try
                    {
                        bool launched=false;
                        var result=Task.Run(delegate { return Engine(ReadSpec()).InstallAutomaticUpdateCore(sessionFor(exited),Progress,delegate(Action<InstallProgress> progress) {
                            backup=File.ReadAllText(pending);
                            File.WriteAllText(pending,other);
                            throw new InstallFailure("Synthetic unconfirmed backend stop",false,false);
                        },delegate(string executable,string arguments){launched=true;}); }).GetAwaiter().GetResult();
                        Assert(!launched&&!result.Updated&&!result.Restored&&result.FailureKind==FailureKind.Pending,"A foreign marker was mistaken for a new marker failure.");
                        Assert(File.ReadAllText(pending)==other&&File.Exists(Path.Combine(backup,"application",Spec.ExecutableName)),"Recovery changed the foreign barrier or discarded its own backup.");
                        AssertRecord(result.Message,new[] { "되돌릴 원본: "+backup,"되돌리기 안내: "+pending });
                        Assert(result.Message.Contains(InstallerEngine.RecoveryHelp),"The conflicting-marker failure lost the recovery command.");
                    }
                    finally { if(File.Exists(pending))File.Delete(pending); }
                });
                Check("automatic update waits for a lingering app process instead of failing preflight",delegate
                {
                    using(Process holder=holdingProcess("linger-short"))
                    using(Process exited=exitedParent())
                    {
                        Task release=Task.Run(delegate { Thread.Sleep(1200);File.WriteAllText(Path.Combine(Root,"linger-short","stop"),"stop"); });
                        int launches=0;var waiting=Engine(ReadSpec());
                        var result=Task.Run(delegate { return waiting.InstallAutomaticUpdateCore(sessionFor(exited),Progress,delegate(Action<InstallProgress> progress) { Assert(holder.HasExited,"Install started while an app process was running.");throw new IOException("Synthetic payload failure"); },delegate(string executable,string arguments){launches++;}); }).GetAwaiter().GetResult();
                        release.GetAwaiter().GetResult();
                        Assert(result.Restored&&result.Relaunched&&!result.Updated&&launches==1,"Lingering process was not awaited: "+result.Message);
                        string record=File.ReadAllText(failureRecord);
                        Assert(record.Contains("\"stage\":\"install\"")&&record.Contains("\"outcome\":\"rolling-back\"")&&record.Contains("Synthetic payload failure"),"Failure record lost the install stage: "+record);
                        File.Delete(failureRecord);File.Delete(result.RecoveryFile);
                        engine.VerifyInstalled();VerifyRegistrationAndShortcuts();
                    }
                });
                Check("a process that outlives the wait is reported with its id and leaves the app unchanged",delegate
                {
                    using(Process holder=holdingProcess("linger-long"))
                    using(Process exited=exitedParent())
                    {
                        int launches=0;var bounded=Engine(ReadSpec());bounded.ProcessExitGraceMilliseconds=300;
                        var elapsed=Stopwatch.StartNew();
                        var result=Task.Run(delegate { return bounded.InstallAutomaticUpdateCore(sessionFor(exited),Progress,delegate(Action<InstallProgress> progress) { throw new InvalidOperationException("Install must not start."); },delegate(string executable,string arguments){launches++;}); }).GetAwaiter().GetResult();
                        Assert(elapsed.ElapsedMilliseconds<15000,"Process wait was not bounded.");
                        Assert(result.Restored&&result.Relaunched&&!result.Updated&&launches==1,"Blocked preflight did not reopen the app once: "+result.Message);
                        string record=File.ReadAllText(failureRecord);
                        Assert(record.Contains("\"stage\":\"preflight\"")&&record.Contains("\"outcome\":\"unchanged\"")&&record.Contains("\"runningProcesses\":[\""+holder.Id+" "),"Failure record did not name the running process: "+record);
                        Assert(!holder.HasExited,"The installer stopped a running app process.");
                        File.WriteAllText(Path.Combine(Root,"linger-long","stop"),"stop");Assert(holder.WaitForExit(Patience),"Held fixture did not stop.");
                        File.Delete(failureRecord);File.Delete(result.RecoveryFile);
                    }
                });
                Check("automatic installation verifies each manifest entry once before committing", delegate
                {
                    using (Process exited = exitedParent())
                    {
                        var percentages = new List<int?>();
                        ulong? readBeforeBackend = null;
                        var update = Task.Run(delegate {
                            return Engine(ReadSpec()).InstallAutomaticUpdate(sessionFor(exited), delegate(InstallProgress report) {
                                Progress(report);
                                if (report.Stage == InstallStage.Installing) readBeforeBackend = ProcessBytesRead();
                                if (report.Stage == InstallStage.Verifying) percentages.Add(report.Percentage);
                            });
                        }).GetAwaiter().GetResult();
                        Assert(update.Updated && update.Relaunched, "Fixture update failed: " + update.Message);
                        int count = Spec.Files.Count;
                        Assert(percentages.SequenceEqual(Enumerable.Range(1, count).Select(i => (int?)(i * 100 / count))),
                            "Expected one full verification of " + count + " files, saw " + percentages.Count + " file checks.");
                        // NSIS runs in a child. The worker reads the 24 MiB fixture here plus small registry, shortcut and launch data.
                        // A second full pass, even with a silent progress callback, reads at least two payloads.
                        ulong payloadBytes = (ulong)Spec.Files.Sum(file => file.Bytes);
                        Assert(readBeforeBackend.HasValue, "Missing native installation boundary.");
                        ulong bytesRead = ProcessBytesRead() - readBeforeBackend.Value;
                        Assert(bytesRead >= payloadBytes && bytesRead < 2 * payloadBytes,
                            "Expected one payload read (" + payloadBytes + " bytes), observed " + bytesRead + " process read bytes.");
                    }
                });
                Check("same-size corruption after the backend exits rolls back before commit", delegate
                {
                    using (Process exited = exitedParent())
                    {
                        var session = sessionFor(exited);
                        var updater = Engine(ReadSpec());
                        string archive = Path.Combine(Spec.InstallDirectory, "resources", "app.asar");
                        int launches = 0;
                        var update = Task.Run(delegate {
                            return updater.InstallAutomaticUpdateCore(session, Progress, delegate(Action<InstallProgress> progress) {
                                updater.RunPayloadBackend(progress, BackendProcess.DeadlineMilliseconds, true);
                                using (var file = File.Open(archive, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
                                {
                                    int first = file.ReadByte();
                                    Assert(first >= 0, "Fixture archive was empty.");
                                    file.Position = 0;
                                    file.WriteByte((byte)(first ^ 1));
                                }
                            }, delegate(string executable, string arguments) {
                                Assert(Same(executable, Path.Combine(session.Directory, Spec.ExecutableName)) &&
                                    Hash(executable) == session.ExecutableSHA256, "Recovery selected the wrong fixture executable.");
                                Assert(Run(executable, arguments) == 0, "Restored fixture did not launch.");
                                launches++;
                            });
                        }).GetAwaiter().GetResult();
                        string received = File.ReadAllText(Path.Combine(session.Directory, "fixture-launched"));
                        Assert(update.Restored && update.Relaunched && !update.Updated && launches == 1 &&
                            received == "--synk-update-recovery=" + session.Nonce, "Damaged update was not rolled back: " + update.Message);
                        var failure = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(failureRecord));
                        Assert((string)failure["stage"] == "verify-installed" && ((string)failure["message"]).Contains("resources/app.asar"),
                            "The failure record did not identify the corrupted manifest entry.");
                        Assert(Hash(archive) == session.AsarSHA256, "Verification failure did not restore the original archive.");
                        File.Delete(failureRecord);
                        File.Delete(update.RecoveryFile);
                    }
                });
                Check("a verified update whose relaunch fails stays updated and leaves no rollback barrier",delegate
                {
                    using(Process exited=exitedParent())
                    {
                        var committed=Engine(ReadSpec());
                        var result=Task.Run(delegate { return committed.InstallAutomaticUpdateCore(sessionFor(exited),Progress,progress => committed.RunPayloadBackend(progress,BackendProcess.DeadlineMilliseconds,true),delegate(string executable,string arguments){throw new IOException("Synthetic relaunch failure");}); }).GetAwaiter().GetResult();
                        Assert(result.Updated&&!result.Relaunched&&!result.Restored,"Relaunch failure undid a verified update: "+result.Message);
                        string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                        Assert(!File.Exists(pending),"A committed update left the recovery barrier.");
                        string record=File.ReadAllText(failureRecord);
                        Assert(record.Contains("\"stage\":\"relaunch\"")&&record.Contains("\"outcome\":\"updated\"")&&record.Contains("Synthetic relaunch failure"),"Relaunch failure was not recorded: "+record);
                        File.Delete(failureRecord);
                        engine.VerifyInstalled();VerifyRegistrationAndShortcuts();
                    }
                });
                Check("a verified rollback whose relaunch fails stays restored and leaves no rollback barrier",delegate
                {
                    using(Process exited=exitedParent())
                    {
                        var restoring=Engine(ReadSpec());
                        var result=Task.Run(delegate { return restoring.InstallAutomaticUpdateCore(sessionFor(exited),Progress,delegate(Action<InstallProgress> progress) { throw new IOException("Synthetic payload failure"); },delegate(string executable,string arguments){throw new IOException("Synthetic recovery launch failure");}); }).GetAwaiter().GetResult();
                        Assert(result.Restored&&!result.Relaunched&&!result.Updated,"Recovery launch failure was not reported as a settled restore: "+result.Message);
                        string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                        Assert(!File.Exists(pending),"A verified restore left the recovery barrier.");
                        string record=File.ReadAllText(failureRecord);
                        Assert(record.Contains("\"stage\":\"relaunch\"")&&record.Contains("\"outcome\":\"rolled-back\"")&&record.Contains("Synthetic recovery launch failure"),"Recovery launch failure was not recorded: "+record);
                        File.Delete(failureRecord);if(result.RecoveryFile!=null&&File.Exists(result.RecoveryFile))File.Delete(result.RecoveryFile);
                        engine.VerifyInstalled();VerifyRegistrationAndShortcuts();
                    }
                });
                // 거래를 연 설치기가 끝맺지 못하고 꺼진 경우(2026-12-03 PC 0.5.26). 거래를 열고 그 자리에서 멈춘 엔진으로 흉내 낸다
                Check("an installer that stopped mid-transaction is settled from what is installed, and only once its owner is gone",delegate
                {
                    string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                    Func<InstallerEngine,UpdateBackup> openAndStop=delegate(InstallerEngine dying)
                    {
                        var opened=Task.Run(delegate { var made=dying.BackupPrevious(new AutomaticUpdateSession { Directory=Spec.InstallDirectory },Progress);dying.BeginTransaction(made);return made; }).GetAwaiter().GetResult();
                        Assert(File.Exists(pending),"An open transaction wrote no barrier.");
                        return opened;
                    };
                    Action<UpdateBackup,Action<UpdateBackup>> rewrite=delegate(UpdateBackup opened,Action<UpdateBackup> change)
                    {
                        string journal=Path.Combine(opened.Directory,"transaction.json");
                        var stored=InstallerEngine.ReadJson<UpdateBackup>(journal);change(stored);InstallerEngine.WriteJson(journal,stored);
                    };
                    Action blocked=delegate
                    {
                        InstallFailure failure=null;try { Engine(ReadSpec()).Preflight(); }catch(InstallFailure error){failure=error;}
                        Assert(failure!=null&&FailureKind.Of(failure)==FailureKind.Pending&&File.Exists(pending),"The unfinished-install barrier did not hold.");
                    };
                    // 막았을 때는 거래 기록과 되돌릴 사본을 하나도 바꾸지 않는다
                    Action<UpdateBackup,string> untouched=delegate(UpdateBackup opened,string state)
                    {
                        var stored=InstallerEngine.ReadJson<UpdateBackup>(Path.Combine(opened.Directory,"transaction.json"));
                        Assert(stored.State==state&&stored.SettledAt==null,"A blocked settle rewrote the transaction: "+stored.State);
                        Assert(opened.Files.All(file=>File.Exists(Path.Combine(opened.Directory,"application",file.RelativePath.Replace('/','\\')))),"A blocked settle removed the backup payload.");
                    };
                    // 목표 판(0.0.2)은 깔리지 않았다. 거래를 연 설치기(이 시험 프로세스)가 살아 있으면 무엇이 깔렸든 막는다
                    var target=ReadSpec();target.Version="0.0.2";target.Files.Add(new InstallFile { Path="update-only.txt",Bytes=0,SHA256=new string('0',64) });
                    var before=openAndStop(Engine(target));
                    Assert(before.TargetVersion=="0.0.2"&&before.TargetFiles.Count==target.Files.Count&&before.OwnerProcessId==Process.GetCurrentProcess().Id,"The transaction did not record its target and owner.");
                    blocked();untouched(before,"installing");
                    // 시작 시각이 빠진 기록은 주인이 살아 있는지 가릴 수 없으므로 돈다고 본다
                    rewrite(before,delegate(UpdateBackup stored){stored.OwnerStartTicks=0;});blocked();
                    // 설치기는 꺼졌고 같은 번호를 다른 프로세스가 쓴다(시작 시각이 다르다). 거래 앞에도 목표 판에도 없는 파일이 있으면 그대로 막는다
                    rewrite(before,delegate(UpdateBackup stored){stored.OwnerStartTicks=1;});
                    string stray=Path.Combine(Spec.InstallDirectory,"stray-after-interruption.txt");File.WriteAllText(stray,"neither before nor target");
                    try { blocked(); } finally { File.Delete(stray); }
                    untouched(before,"installing");
                    // 섞인 상태: 등록의 판 번호만 목표 판으로 바뀌고 파일은 앞 판이면 어느 쪽으로도 닫지 않는다
                    string versionBefore;
                    using(var hive=RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,RegistryView.Registry64))using(var key=hive.OpenSubKey(UninstallKey(),true)) { versionBefore=(string)key.GetValue("DisplayVersion");key.SetValue("DisplayVersion","0.0.2"); }
                    try { blocked(); }
                    finally { using(var hive=RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,RegistryView.Registry64))using(var key=hive.OpenSubKey(UninstallKey(),true))key.SetValue("DisplayVersion",versionBefore); }
                    untouched(before,"installing");
                    // 표시가 캐시 밖을 가리키거나 기록의 폴더가 표시와 다르면 막는다
                    File.WriteAllText(pending,Root);
                    try { blocked(); } finally { File.WriteAllText(pending,before.Directory); }
                    rewrite(before,delegate(UpdateBackup stored){stored.Directory=Root;});blocked();rewrite(before,delegate(UpdateBackup stored){stored.Directory=before.Directory;});
                    // 잘린 기록은 예외를 새지 않고 막는다
                    string journalFile=Path.Combine(before.Directory,"transaction.json");byte[] journalBytes=File.ReadAllBytes(journalFile);
                    File.WriteAllBytes(journalFile,journalBytes.Take(journalBytes.Length/2).ToArray());
                    try { blocked();Assert(File.ReadAllBytes(journalFile).SequenceEqual(journalBytes.Take(journalBytes.Length/2)),"A blocked settle rewrote the unreadable transaction."); }
                    finally { File.WriteAllBytes(journalFile,journalBytes); }
                    // 목표 판 정보가 없는 옛 기록은 주인이 꺼졌어도 막는다
                    rewrite(before,delegate(UpdateBackup stored){stored.TargetVersion=null;});blocked();rewrite(before,delegate(UpdateBackup stored){stored.TargetVersion="0.0.2";});
                    untouched(before,"installing");
                    // 되돌리다 멈춘 거래는 그 결과를 짐작하지 않는다
                    rewrite(before,delegate(UpdateBackup stored){stored.State="recovery-required";});blocked();untouched(before,"recovery-required");
                    rewrite(before,delegate(UpdateBackup stored){stored.State="installing";});
                    // 다른 Windows 세션의 설치기가 같은 거래를 가리는 중이면(잠금 파일을 쥐고 있으면) 기다리지 않고 막는다
                    using(new FileStream(pending+".settling",FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None,1,FileOptions.DeleteOnClose))blocked();
                    // 잠금 자리에 다른 파일을 가리키는 연결이 놓여 있으면 그 파일을 건드리지 않고 막는다(연결을 만들 권한이 없는 PC에서는 이 단계만 건너뛴다)
                    string linkedTarget=Path.Combine(Root,"settling-link-target.txt");File.WriteAllText(linkedTarget,"must survive");
                    bool linked=CreateSymbolicLinkW(pending+".settling",linkedTarget,2);int linkError=linked?0:Marshal.GetLastWin32Error();
                    Assert(linked||linkError==1314,"The lock link could not be made: "+linkError);
                    if(linked)
                    {
                        try { Assert((File.GetAttributes(pending+".settling")&FileAttributes.ReparsePoint)!=0,"The planted lock is not a link.");blocked(); }
                        finally { File.Delete(pending+".settling"); }
                        Assert(File.Exists(linkedTarget)&&File.ReadAllText(linkedTarget)=="must survive","Settling touched the file behind a linked lock.");
                    }
                    File.Delete(linkedTarget);untouched(before,"installing");
                    // 기록에 적힌 바로가기 사본 자리가 거래 폴더 밖이어도 그 파일은 지우지 않는다(사본은 거래 폴더의 shortcut-N.lnk만 지운다)
                    string outsideCopy=Path.Combine(Root,"outside-shortcut-copy.lnk");File.WriteAllText(outsideCopy,"must survive");
                    rewrite(before,delegate(UpdateBackup stored){foreach(var item in stored.Shortcuts)item.BackupPath=outsideCopy;});
                    // 거래 앞 모습 그대로면 되돌린 것으로 닫고 다음 설치가 지나간다. 되돌릴 사본은 치우고 거래 기록은 남긴다
                    Assert(Same(Engine(ReadSpec()).Preflight(),Spec.InstallDirectory),"A settled transaction still blocked the installer.");
                    Assert(File.Exists(outsideCopy)&&File.ReadAllText(outsideCopy)=="must survive","Settling deleted a file named by the journal outside the transaction.");File.Delete(outsideCopy);
                    Assert(Enumerable.Range(0,before.Shortcuts.Count).All(index=>!File.Exists(Path.Combine(before.Directory,"shortcut-"+index+".lnk"))),"Settling kept the shortcut copies.");
                    Assert(!File.Exists(pending)&&!File.Exists(pending+".settling"),"Settling left the barrier or its lock.");
                    var settled=InstallerEngine.ReadJson<UpdateBackup>(Path.Combine(before.Directory,"transaction.json"));
                    Assert(settled.State=="restored"&&settled.SettledAt!=null,"The untouched install was not settled as restored: "+settled.State);
                    Assert(before.Files.All(file=>!File.Exists(Path.Combine(before.Directory,"application",file.RelativePath.Replace('/','\\')))),"Settling kept the backup payload.");
                    // 목표 판이 다 깔린 뒤 꺼진 거래는 설치를 마친 것으로 닫는다. 지금 깔린 판을 목표로 열고, 거래 앞 기록만 다르게 해 둘을 가른다
                    var after=openAndStop(Engine(ReadSpec()));
                    int goneId;long goneStart;
                    using(Process gone=exitedParent()) { goneId=gone.Id;goneStart=gone.StartTime.ToUniversalTime().Ticks; }
                    rewrite(after,delegate(UpdateBackup stored){stored.OwnerProcessId=goneId;stored.OwnerStartTicks=goneStart;stored.Files[0].SHA256=new string('0',64);});
                    // 목표 판과 같아도 앞에도 목표에도 없는 파일이 남았거나, 거래 앞에 있던 시작 메뉴 바로가기가 사라졌으면 마친 것으로 보지 않는다
                    File.WriteAllText(stray,"neither before nor target");
                    try { blocked(); } finally { File.Delete(stray); }
                    // 목표 판의 파일 하나라도 내용이 다르면 마친 것으로 보지 않는다
                    string changed=Path.Combine(Spec.InstallDirectory,ReadSpec().Files.First(item=>item.Bytes>0&&!item.Path.EndsWith(".exe",StringComparison.OrdinalIgnoreCase)).Path.Replace('/','\\'));
                    byte[] changedBytes=File.ReadAllBytes(changed);byte[] corrupted=(byte[])changedBytes.Clone();corrupted[corrupted.Length/2]^=0xFF;File.WriteAllBytes(changed,corrupted);
                    try { blocked(); } finally { File.WriteAllBytes(changed,changedBytes); }
                    untouched(after,"installing");
                    // 거래 앞에 없었다고 적혀 있어도 설치가 만드는 시작 메뉴 바로가기가 없으면 마친 것으로 보지 않는다(설치가 바로가기를 만들기 전에 꺼졌을 수 있다)
                    string startMenu=StartMenuShortcut();byte[] startMenuBytes=File.ReadAllBytes(startMenu);File.Delete(startMenu);
                    Action<bool> startMenuBefore=delegate(bool existed) { rewrite(after,delegate(UpdateBackup stored){foreach(var item in stored.Shortcuts)if(Same(item.Path,startMenu))item.Exists=existed;}); };
                    try { blocked();startMenuBefore(false);blocked(); }
                    finally { startMenuBefore(true);File.WriteAllBytes(startMenu,startMenuBytes); }
                    string desktop = DesktopShortcut();
                    byte[] desktopBytes = File.ReadAllBytes(desktop);
                    File.Delete(desktop);
                    try
                    {
                        blocked(); // Interrupted manual reinstall still owes the user a shortcut.
                        rewrite(after, delegate(UpdateBackup stored) { stored.RequireDesktopShortcut = null; });
                        blocked(); // Old journals preserve a link which existed before the transaction.
                        rewrite(after, delegate(UpdateBackup stored) { stored.RequireDesktopShortcut = false; });
                    }
                    catch { File.WriteAllBytes(desktop, desktopBytes); throw; }
                    // 자동 업데이트는 READY 앞에서 가린다. 다음 설치기는 다른 판(0.0.3)이므로 목표 판은 다음 설치기가 아니라 거래 기록으로 본다.
                    // 이 자리의 부모와 판 번호로는 그 뒤 검사에서 거절되지만, 막는 표시로 거절되지는 않는다
                    var next=ReadSpec();next.Version="0.0.3";next.Files.Add(new InstallFile { Path="next-only.txt",Bytes=0,SHA256=new string('0',64) });
                    InstallFailure barrier=null;
                    try { Engine(next).PrepareAutomaticUpdate(goneId,new string('a',64),new string('b',64)); }
                    catch(InstallFailure error) { barrier=error; }
                    catch(Exception) { }
                    finally { File.WriteAllBytes(desktop, desktopBytes); }
                    Assert(barrier==null&&!File.Exists(pending),"Automatic update did not settle the finished transaction before READY.");
                    settled=InstallerEngine.ReadJson<UpdateBackup>(Path.Combine(after.Directory,"transaction.json"));
                    Assert(settled.State=="installed"&&settled.SettledAt!=null,"The finished install was not settled as installed: "+settled.State);
                    engine.VerifyInstalled();VerifyRegistrationAndShortcuts();
                    // 거래를 닫는 기록까지 쓰고 표시만 지우기 전에 꺼졌으면 표시만 치운다. 주인 정보가 없는 옛 기록은 그대로 막는다
                    var closed=openAndStop(Engine(ReadSpec()));
                    rewrite(closed,delegate(UpdateBackup stored){stored.State="updated";stored.OwnerProcessId=0;stored.OwnerStartTicks=0;});blocked();
                    rewrite(closed,delegate(UpdateBackup stored){stored.OwnerProcessId=goneId;stored.OwnerStartTicks=goneStart;stored.Files[0].SHA256=new string('0',64);});
                    // 거래 폴더의 application이 다른 폴더로 가는 연결이면 그 너머의 파일은 지우지 않는다
                    string copies=Path.Combine(closed.Directory,"application"),realCopies=Path.Combine(closed.Directory,"application-real");Directory.Move(copies,realCopies);
                    using(var mklink=Process.Start(new ProcessStartInfo("cmd.exe","/c mklink /J \""+copies+"\" \""+realCopies+"\""){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true}))
                    { mklink.StandardOutput.ReadToEnd();mklink.StandardError.ReadToEnd();mklink.WaitForExit(10000); }
                    Assert((new DirectoryInfo(copies).Attributes&FileAttributes.ReparsePoint)!=0,"The backup copy junction was not made.");
                    Assert(Same(Engine(ReadSpec()).Preflight(),Spec.InstallDirectory)&&!File.Exists(pending),"A closed transaction's leftover barrier still blocked the installer.");
                    Assert(closed.Files.All(file=>File.Exists(Path.Combine(realCopies,file.RelativePath.Replace('/','\\')))),"Settling deleted files behind a linked backup folder.");
                    Directory.Delete(copies);Directory.Delete(realCopies,true);
                    settled=InstallerEngine.ReadJson<UpdateBackup>(Path.Combine(closed.Directory,"transaction.json"));
                    Assert(settled.State=="updated"&&settled.SettledAt==null,"Clearing a closed transaction's barrier rewrote its record: "+settled.State);
                    engine.VerifyInstalled();VerifyRegistrationAndShortcuts();
                    Assert(Hash(sentinel)==sentinelHash,"Settling changed external synthetic account data.");
                });
                Check("a throwing arrival note hook never changes the update outcome and hears the restored version",delegate
                {
                    using(Process exited=exitedParent())
                    {
                        int launches=0;var arriving=Engine(ReadSpec());var heard=new List<string>();
                        arriving.BeforeLaunch=delegate(string kind,string version){heard.Add(kind+" "+version);throw new IOException("Synthetic arrival note failure");};
                        var session=sessionFor(exited);
                        var result=Task.Run(delegate { return arriving.InstallAutomaticUpdateCore(session,Progress,delegate(Action<InstallProgress> progress) { throw new IOException("Synthetic payload failure"); },delegate(string executable,string arguments){launches++;}); }).GetAwaiter().GetResult();
                        Assert(result.Restored&&result.Relaunched&&launches==1,"Arrival note failure changed recovery: "+result.Message);
                        Assert(heard.Count==1&&heard[0]=="restored "+session.Version,"Arrival hook heard: "+String.Join(",",heard));
                        if(result.RecoveryFile!=null&&File.Exists(result.RecoveryFile))File.Delete(result.RecoveryFile);
                        if(File.Exists(failureRecord))File.Delete(failureRecord);
                    }
                });
                // 장치 2(1-가 구현 설계 2절): 백업하는 동안 사람이 앱을 켰으면 파일을 바꾸기 전에 끝낸다. 여유 시간 안에 꺼지면 그대로 간다
                Func<string,int,Action<InstallProgress>> startDuringBackup=delegate(string name,int stopAfter)
                {
                    bool started=false;
                    return delegate(InstallProgress p)
                    {
                        Progress(p);
                        if(p.Stage!=InstallStage.BackingUp||started)return;started=true;
                        holdingProcess(name).Dispose();
                        if(stopAfter>=0){string stop=Path.Combine(Root,name,"stop");new Thread(delegate(){Thread.Sleep(stopAfter);File.WriteAllText(stop,"stop");}){IsBackground=true}.Start();}
                    };
                };
                Action<string> releaseHeld=delegate(string name){string folder=Path.Combine(Root,name);if(Directory.Exists(folder))File.WriteAllText(Path.Combine(folder,"stop"),"stop");Thread.Sleep(300);};
                Check("an app opened during backup ends the automatic update unchanged, without a rollback barrier or relaunch",delegate
                {
                    using(Process exited=exitedParent())
                    {
                        int launches=0,installs=0;var checking=Engine(ReadSpec());checking.ProcessExitGraceMilliseconds=400;
                        try
                        {
                            var result=Task.Run(delegate { return checking.InstallAutomaticUpdateCore(sessionFor(exited),startDuringBackup("second-check-stay",-1),delegate(Action<InstallProgress> progress){installs++;},delegate(string executable,string arguments){launches++;}); }).GetAwaiter().GetResult();
                            Assert(result.UserAppRunning&&!result.Updated&&!result.Restored&&!result.Relaunched&&launches==0&&installs==0,"Second check did not stop before changing files: "+result.Message);
                            string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                            Assert(!File.Exists(pending),"Second check left a rollback barrier.");
                            string record=File.ReadAllText(failureRecord);
                            Assert(record.Contains("\"stage\":\"second-check\"")&&record.Contains("\"outcome\":\"unchanged\""),"Second check was not recorded as unchanged: "+record);
                        }
                        finally { releaseHeld("second-check-stay"); if(File.Exists(failureRecord))File.Delete(failureRecord); }
                        engine.VerifyInstalled();VerifyRegistrationAndShortcuts();
                    }
                });
                Check("an app that quits within the grace time lets the update go on",delegate
                {
                    using(Process exited=exitedParent())
                    {
                        int launches=0;var checking=Engine(ReadSpec());checking.ProcessExitGraceMilliseconds=4000;
                        try
                        {
                            var result=Task.Run(delegate { return checking.InstallAutomaticUpdateCore(sessionFor(exited),startDuringBackup("second-check-leave",300),delegate(Action<InstallProgress> progress) { throw new IOException("Synthetic payload failure"); },delegate(string executable,string arguments){launches++;}); }).GetAwaiter().GetResult();
                            Assert(!result.UserAppRunning&&result.Restored&&result.Relaunched&&launches==1&&result.RestoredStatus=="rolled-back","An app that quit in time still stopped the update: "+result.Message);
                            if(result.RecoveryFile!=null&&File.Exists(result.RecoveryFile))File.Delete(result.RecoveryFile);
                        }
                        finally { releaseHeld("second-check-leave"); if(File.Exists(failureRecord))File.Delete(failureRecord); }
                        engine.VerifyInstalled();VerifyRegistrationAndShortcuts();
                    }
                });
                // 장치 3: 파일을 바꾸는 중에 켜진 앱이 스스로 끝나는 사이를 기다린 뒤 되돌린다(전에는 바로 거절해 막힌 상태가 됐다)
                Check("restore waits for an app that quits within the grace time instead of blocking recovery",delegate
                {
                    using(Process exited=exitedParent())
                    {
                        int launches=0;var restoring=Engine(ReadSpec());restoring.ProcessExitGraceMilliseconds=4000;
                        try
                        {
                            var result=Task.Run(delegate { return restoring.InstallAutomaticUpdateCore(sessionFor(exited),Progress,delegate(Action<InstallProgress> progress)
                            {
                                holdingProcess("restore-wait").Dispose();
                                string stop=Path.Combine(Root,"restore-wait","stop");new Thread(delegate(){Thread.Sleep(500);File.WriteAllText(stop,"stop");}){IsBackground=true}.Start();
                                throw new IOException("Synthetic payload failure while the app was opened");
                            },delegate(string executable,string arguments){launches++;}); }).GetAwaiter().GetResult();
                            Assert(result.Restored&&result.Relaunched&&launches==1,"Restore did not wait for the app: "+result.Message);
                            if(result.RecoveryFile!=null&&File.Exists(result.RecoveryFile))File.Delete(result.RecoveryFile);
                        }
                        finally { releaseHeld("restore-wait"); if(File.Exists(failureRecord))File.Delete(failureRecord); }
                        string pending=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Pending",Spec.Guid+".txt");
                        Assert(!File.Exists(pending),"A waited restore left the recovery barrier.");
                        engine.VerifyInstalled();VerifyRegistrationAndShortcuts();
                    }
                });
                // 「쓰던 판 열기」: 되돌린 뒤 켜지 못한 쓰던 판을 옛 판 해시를 다시 맞추고 되돌림 표시를 새로 써서 켠다
                Check("open the previous version again rewrites the recovery marker and starts the verified old executable",delegate
                {
                    using(Process exited=exitedParent())
                    {
                        var reopening=Engine(ReadSpec());var session=sessionFor(exited);var heard=new List<string>();
                        reopening.BeforeLaunch=delegate(string kind,string version){heard.Add(kind);};
                        var result=Task.Run(delegate { return reopening.InstallAutomaticUpdateCore(session,Progress,delegate(Action<InstallProgress> progress) { throw new IOException("Synthetic payload failure"); },delegate(string executable,string arguments){throw new IOException("Synthetic recovery launch failure");}); }).GetAwaiter().GetResult();
                        Assert(result.Restored&&!result.Relaunched&&result.RestoredStatus=="rolled-back","Restored launch failure was not reported: "+result.Message);
                        File.Delete(result.RecoveryFile);
                        string launched=Path.Combine(Spec.InstallDirectory,"fixture-launched");if(File.Exists(launched))File.Delete(launched);
                        reopening.RelaunchPrevious(session,result.RestoredStatus);
                        for(var clock=Stopwatch.StartNew();!File.Exists(launched)&&clock.ElapsedMilliseconds<Patience;Thread.Sleep(40)){}
                        Assert(File.Exists(launched)&&File.ReadAllText(launched)=="--synk-update-recovery="+session.Nonce,"Previous version was not opened with its recovery nonce.");
                        Assert(File.Exists(result.RecoveryFile)&&File.ReadAllText(result.RecoveryFile).Contains(session.Nonce),"Recovery marker was not written again.");
                        Assert(heard.Count==2&&heard[1]=="restored","Arrival note hook was not called before reopening: "+String.Join(",",heard));
                        ExpectFailure(delegate { reopening.RelaunchPrevious(session,"updated"); });
                        File.Delete(result.RecoveryFile);File.Delete(launched);if(File.Exists(failureRecord))File.Delete(failureRecord);
                        engine.VerifyInstalled();
                    }
                });
                Check("manual reopen preserves prior recovery information when another installer takes over during handoff",delegate
                {
                    string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer");
                    string pending=Path.Combine(root,"Pending",Spec.Guid+".txt"), recovery=Path.Combine(root,"Recovery",Spec.AppId+".json");
                    string competing=Path.Combine(Root,"manual-reopen-competitor"),launched=Path.Combine(Spec.InstallDirectory,"fixture-launched");
                    using(Process exited=exitedParent())
                    {
                        var session=sessionFor(exited);var reopening=Engine(ReadSpec());
                        if(File.Exists(launched))File.Delete(launched);
                        reopening.BeforeLaunch=delegate { File.WriteAllText(pending,competing); };
                        foreach(bool previousNote in new[] {false,true})
                        try
                        {
                            if(previousNote)InstallerEngine.WriteJson(recovery,new RecoveryMarker {AppId=Spec.AppId,Nonce=new string('c',64),Status="unchanged"});
                            byte[] before=previousNote?File.ReadAllBytes(recovery):null;
                            var error=Caught(delegate { reopening.RelaunchPrevious(session,"rolled-back"); });
                            Assert(FailureKind.Of(error)==FailureKind.Pending&&!File.Exists(launched),"A manual reopen proceeded past a competing transaction.");
                            Assert(File.ReadAllText(pending)==competing,"A manual reopen changed the competing Pending marker.");
                            Assert(previousNote?File.ReadAllBytes(recovery).SequenceEqual(before):!File.Exists(recovery),"A manual reopen replaced prior recovery information with its nonce.");
                        }
                        finally
                        {
                            if(File.Exists(recovery))File.Delete(recovery);
                            if(File.Exists(pending))File.Delete(pending);
                        }
                    }
                });
                Check("an unwritable failure record never changes the update outcome",delegate
                {
                    Directory.CreateDirectory(failureRecord);
                    try
                    {
                        using(Process exited=exitedParent())
                        {
                            int launches=0;var blocked=Engine(ReadSpec());
                            var result=Task.Run(delegate { return blocked.InstallAutomaticUpdateCore(sessionFor(exited),Progress,delegate(Action<InstallProgress> progress) { throw new IOException("Synthetic payload failure"); },delegate(string executable,string arguments){launches++;}); }).GetAwaiter().GetResult();
                            Assert(result.Restored&&result.Relaunched&&launches==1,"Failed record changed recovery: "+result.Message);
                            File.Delete(result.RecoveryFile);
                            Assert(Directory.GetFiles(Path.GetDirectoryName(failureRecord),"*.tmp").Length==0,"Failed record left a temporary file.");
                        }
                    }
                    finally { Directory.Delete(failureRecord); }
                });
            }
            if (Fixture.ContainsKey("autoFailure"))
            {
                // 앱이 뒤에서 띄운 자동 업데이트가 설치기 뮤텍스를 얻지 못하면, 도는 설치기의 창을 부르거나 대화 상자를 띄우지 않고 실패로 끝난다(0.4.96 검수 B2).
                // 고치기 전 판은 창 보이기 요청을 쓰고 0으로 끝났다
                Check("an automatic installer that cannot take the installer lock ends without a show request or a dialog", delegate
                {
                    string wrapper=(string)Fixture["autoFailure"];Assert(IsInside(wrapper,Root),"Automatic wrapper escaped fixture root.");
                    string request=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Handoff",Spec.AppId+".show-request");
                    if(File.Exists(request))File.Delete(request);
                    bool created;
                    using(var mutex=new Mutex(true,@"Local\SYNK.Signal.Installer.platform."+WindowsIdentity.GetCurrent().User.Value,out created))
                    {
                        Assert(created,"Another Platform installer is open now; run the test again after it closes.");
                        try
                        {
                            string nonce=System.Guid.NewGuid().ToString("N")+System.Guid.NewGuid().ToString("N");
                            using(var child=Process.Start(new ProcessStartInfo(wrapper,"--auto-update --wait-pid="+Process.GetCurrentProcess().Id+" --handoff-token="+nonce){UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,RedirectStandardOutput=true,RedirectStandardError=true}))
                            {
                                // 설치기는 뮤텍스를 10초 기다린 뒤 끝난다(평소 14초 안팎). 바쁜 PC에서는 큰 설치기 파일이 뜨는 데만 그만큼 걸려, 30초 한도에서 떨어졌다(2026-12-04).
                                // 대화 상자는 창으로 보이므로 창이 생기면 바로 떨어뜨리고, 창 없이 도는 동안은 넉넉히 기다린다
                                var waiting=Stopwatch.StartNew();bool ended=false,window=false;
                                while(!(ended=child.WaitForExit(200))&&waiting.ElapsedMilliseconds<2*Patience){try{child.Refresh();if(child.MainWindowHandle!=IntPtr.Zero){window=true;break;}}catch(InvalidOperationException){}}
                                if(!ended){try{child.Kill();child.WaitForExit(5000);}catch(Exception){}}
                                if(waiting.ElapsedMilliseconds>30000)Note("slow lock-less automatic installer "+waiting.ElapsedMilliseconds+"ms");
                                Assert(ended&&!window,"The automatic installer stayed open"+(window?" with a window (a dialog)":"")+" instead of ending ("+waiting.ElapsedMilliseconds+"ms).");
                                Assert(child.ExitCode!=0,"The automatic installer reported success without the installer lock.");
                                Assert(!File.Exists(request),"The automatic installer asked the running installer to show its window.");
                            }
                        }
                        finally { mutex.ReleaseMutex(); if(File.Exists(request))File.Delete(request); }
                    }
                });
                if (Fixture.ContainsKey("readyAfter"))
                    Check("384 MiB installer reaches READY within 30 seconds under shared CPU load", CheckReadyUnderLoad);
                Check("real automatic installer READY then normal parent exit rolls failed NSIS verification back and relaunches once", delegate
                {
                    using(var hive=RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,RegistryView.Registry64))
                    using(var key=hive.CreateSubKey(AppModelKey()))
                    { key.SetValue("DisplayName","fixture previous registration");key.SetValue("FixtureInteger",42,RegistryValueKind.DWord); }
                    RunAutomaticFixture((string)Fixture["autoFailure"],false);
                    // 조용한 업데이트: 넘김 쪽지가 「조용히」이면 창을 보이지 않고 되돌린 쓰던 앱을 켜며, 그 앱이 숨은 채 켜지도록 도착 쪽지에 숨음을 적는다
                    RunAutomaticFixture((string)Fixture["autoFailure"],false,true,"curtain","current",null,true);
                    // 앱 쪽 넘김이 반쯤 깨진 두 모습: 읽을 수 없는 쪽지, 가림막이 뜨지 못한 쪽지. 설치기는 쪽지 없는 옛 길처럼 창을 보이며 끝까지 간다
                    RunAutomaticFixture((string)Fixture["autoFailure"],false,false,"broken");
                    RunAutomaticFixture((string)Fixture["autoFailure"],false,false,"stale-curtain");
                    RunAutomaticFixture((string)Fixture["autoFailure"],false,false,"curtain");
                    engine.VerifyInstalled(); VerifyRegistrationAndShortcuts();
                    using(var hive=RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,RegistryView.Registry64))
                    using(var key=hive.OpenSubKey(AppModelKey()))
                        Assert(key!=null&&(string)key.GetValue("DisplayName")=="fixture previous registration"&&(int)key.GetValue("FixtureInteger")==42,"AppUserModelId registration was not restored.");
                    Assert(!File.Exists(Path.Combine(Spec.InstallDirectory,"update-only.txt")),"Failed update left new payload files.");
                    Assert(Hash(sentinel)==sentinelHash,"Automatic rollback changed external synthetic account data.");
                });
                Check("minimizing before the first CPU frame signals once and only after READY", delegate
                {
                    Type type = Assembly.LoadFile((string)Fixture["autoSuccess"]).GetType("Synk.SignalInstaller.Program+AutomaticArguments", true);
                    var flags = BindingFlags.Instance | BindingFlags.NonPublic;
                    object automatic = Activator.CreateInstance(type, true);
                    var noteProperty = type.GetProperty("Note", flags);
                    object note = Activator.CreateInstance(noteProperty.PropertyType);
                    string name = @"Local\SYNK.Curtain." + Guid.NewGuid().ToString("N");
                    note.GetType().GetField("CurtainEvent").SetValue(note, name);
                    noteProperty.SetValue(automatic, note, null);
                    var release = type.GetMethod("ReleasePresentedCurtain", flags);
                    using (var curtain = new EventWaitHandle(false, EventResetMode.AutoReset, name))
                    {
                        release.Invoke(automatic, new object[] { false, true });
                        Assert(!curtain.WaitOne(0), "Minimize released the curtain before READY.");
                        type.GetProperty("ReadyWritten", flags).SetValue(automatic, true, null);
                        release.Invoke(automatic, new object[] { false, false });
                        Assert(!curtain.WaitOne(0), "Visible window released the curtain before its first frame.");
                        release.Invoke(automatic, new object[] { false, true });
                        Assert(curtain.WaitOne(0), "Minimized window kept waiting for its first frame.");
                        type.GetMethod("SignalCurtain", flags).Invoke(automatic, new object[] { "shutdown" });
                        Assert(!curtain.WaitOne(0), "Shutdown signaled an already released curtain.");
                    }
                });
                Check("a failed first progress notification preserves the accepted session for recovery", delegate
                {
                    // Exercise the actual wrapper method, including the ownership transfer between the
                    // dispatcher and installer worker. The missing-font fixture tests the real relaunch.
                    var wrapper = System.Reflection.Assembly.LoadFile((string)Fixture["autoSuccess"]);
                    Type argsType = wrapper.GetType("Synk.SignalInstaller.Program+AutomaticArguments", true);
                    var flags = System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic;
                    var automaticArgs = Activator.CreateInstance(argsType, true);
                    var slot = argsType.GetField("accepted", flags);
                    var session = Activator.CreateInstance(slot.FieldType, true);
                    slot.SetValue(automaticArgs, session);
                    argsType.GetProperty("ReadyWritten", flags).SetValue(automaticArgs, true, null);
                    var prepare = argsType.GetMethod("Prepare", flags);
                    Action stopped = delegate { throw new OperationCanceledException("first progress dispatcher stopped"); };
                    var error = Caught(delegate { prepare.Invoke(automaticArgs, new object[] { null, stopped }); });
                    Assert(error.InnerException is OperationCanceledException && Object.ReferenceEquals(slot.GetValue(automaticArgs), session),
                        "A failed progress notification lost the only session able to restore the previous app.");
                    bool presented = false;
                    object claimed = prepare.Invoke(automaticArgs, new object[] { null, (Action)delegate { presented = true; } });
                    Assert(presented && Object.ReferenceEquals(claimed, session) && slot.GetValue(automaticArgs) == null,
                        "The installer worker must claim the session only after the first notification succeeds.");
                });
                Check("missing font after READY restores the unchanged app once and honors a request to show its hidden window", CheckMissingFontAfterReady);
                Check("real automatic installer READY then normal parent exit installs verified upgrade and relaunches without bypass", delegate
                {
                    File.Delete(DesktopShortcut());
                    RunAutomaticFixture((string)Fixture["autoSuccess"],true);
                    Assert(!File.Exists(DesktopShortcut()), "An automatic upgrade recreated the user's removed desktop shortcut.");
                    using(var stream=File.OpenRead((string)Fixture["upgradeSpec"]))
                    {
                        var upgrade=(InstallSpec)new DataContractJsonSerializer(typeof(InstallSpec)).ReadObject(stream);
                        new InstallerEngine(upgrade,delegate { return File.OpenRead(Backend); }).VerifyInstalled();
                    }
                    Assert(File.Exists(Path.Combine(Spec.InstallDirectory,"update-only.txt")),"Verified upgrade is missing its new payload.");
                    Assert(Hash(sentinel)==sentinelHash,"Automatic upgrade changed external synthetic account data.");
                });
            }
            Check("fixture uninstall preserves external data and removes its registration", delegate
            {
                var uninstaller = Path.Combine(Spec.InstallDirectory, "Uninstall " + Path.GetFileNameWithoutExtension(Spec.ExecutableName) + ".exe");
                Assert(File.Exists(uninstaller) && IsInside(uninstaller, Root), "Fixture uninstaller missing.");
                Assert(Run(uninstaller, "/S /currentuser /KEEP_APP_DATA _?=" + Spec.InstallDirectory) == 0, "Fixture uninstall failed.");
                WaitFor(delegate { using (var hive = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64)) return hive.OpenSubKey(UninstallKey()) == null; }, "Fixture uninstall registration remains.");
                Assert(Hash(sentinel) == sentinelHash, "Uninstall changed external synthetic data.");
                Assert(!File.Exists(StartMenuShortcut()) && !File.Exists(DesktopShortcut()), "Fixture shortcuts remain after uninstall.");
                // 지우는 프로그램은 설치 폴더 지우기의 실패를 따로 알리지 않는다. 실행 파일이 실제로 사라졌는지 본다(GPT 검수 solio-office-be5 GA3)
                WaitFor(delegate { return !File.Exists(Path.Combine(Spec.InstallDirectory, Spec.ExecutableName)); }, "The app executable remains after the uninstall.");
            });
            Check("real SYNK Platform registration remains unchanged", delegate
            {
                Assert(SnapshotProductionRegistration() == productionBefore, "Production registration changed.");
            });
            WriteReport(true, null);
            Console.WriteLine(Json.Serialize(new { ok = true, checks = Checks, fixtureRoot = Root, realPlatformMutated = false, productionRegistryFields = ProductionRegistryFields, installWorkerApartment = "MTA" }));
            return 0;
        }
        catch (Exception error)
        {
            if (!missingFontOnly) WriteReport(false, error.ToString());
            Console.Error.WriteLine(error);
            return 1;
        }
        finally
        {
            if (held != null)
            {
                if (holdDirectory != null) File.WriteAllText(Path.Combine(holdDirectory, "stop"), "stop only our fixture");
                held.WaitForExit(5000);
                held.Dispose();
            }
            // Clean only this randomly named fixture, including an early-failure
            // InstallLocation seed. Preserve build files and the test receipt.
            if (!missingFontOnly && Root != null && Spec != null && Spec.AppId.StartsWith("im.synk.signal.fixture.", StringComparison.Ordinal) && IsInside(Spec.InstallDirectory, Root))
            {
                var fixtureUninstaller = Path.Combine(Spec.InstallDirectory, "Uninstall " + Path.GetFileNameWithoutExtension(Spec.ExecutableName) + ".exe");
                if (File.Exists(fixtureUninstaller))
                {
                    try { Run(fixtureUninstaller, "/S /currentuser /KEEP_APP_DATA _?=" + Spec.InstallDirectory); }
                    catch (Exception cleanupError) { Console.Error.WriteLine("Fixture cleanup: " + cleanupError.Message); }
                }
                using (var hive = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64))
                using (var uninstall = hive.OpenSubKey(UninstallKey()))
                    if (uninstall == null) hive.DeleteSubKeyTree(InstallKey(), false);
                using(var hive=RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,RegistryView.Registry64))hive.DeleteSubKeyTree(AppModelKey(),false);
                // Every failing automatic-update check now writes a record named by
                // this fixture's AppId; remove only that file from the shared folder.
                string fixtureFailureRecord=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Diagnostics",Spec.AppId+".last-update-failure.json");
                try { if(File.Exists(fixtureFailureRecord))File.Delete(fixtureFailureRecord); }
                catch (Exception cleanupError) { Console.Error.WriteLine("Fixture cleanup: " + cleanupError.Message); }
                if (cacheBefore != null)
                {
                    try { RemoveFixtureCacheFolders(cacheBefore); }
                    catch (Exception cleanupError) { Console.Error.WriteLine("Fixture cache cleanup: " + cleanupError.Message); }
                }
            }
        }
    }

    private static InstallSpec ReadSpec()
    {
        using (var stream = File.OpenRead(FixtureJson))
            return (InstallSpec)new DataContractJsonSerializer(typeof(InstallSpec)).ReadObject(stream);
    }
    // noteKind: null(쪽지 없음, 0.4.95 앱이 넘기는 길), "broken"(읽을 수 없는 쪽지), "stale-curtain"(가림막을 가리키지만 가림막이 뜨지 못한 쪽지).
    // 앱 쪽 넘김이 반쯤 깨져도 설치기는 창을 보이며 끝까지 간다(맡긴 세션 11-17 조건 1의 설치기 쪽)
    private static void CheckReadyUnderLoad()
    {
        // Give both builds the first and last positions for EACH rendering setting.
        string[] perRenderer = { "readyBefore", "readyAfter", "readyAfter", "readyBefore",
            "readyAfter", "readyBefore", "readyBefore", "readyAfter" };
        var variants = Fixture.ContainsKey("readyBefore") ? perRenderer.Concat(perRenderer).ToArray() : new[] { "readyAfter" };
        int run = 0;
        var missed = new List<string>();
        foreach (string variant in variants)
        using (var process = Process.GetCurrentProcess())
        using (var stop = new ManualResetEvent(false))
        {
            bool software = variants.Length == 1 || run >= perRenderer.Length;
            run++;
            IntPtr original = process.ProcessorAffinity;
            long available = original.ToInt64();
            long first = available & -available;
            long rest = available ^ first;
            process.ProcessorAffinity = new IntPtr(first | (rest & -rest));
            var competitor = new Thread(delegate() { while (!stop.WaitOne(0)) Thread.SpinWait(65536); }) { IsBackground = true };
            try
            {
                competitor.Start();
                RunAutomaticFixture((string)Fixture[variant], false, false, null, variant, delegate(Process installer)
                {
                    // The measured interval ends at READY. Let the real rollback run at normal speed.
                    stop.Set();
                    installer.ProcessorAffinity = original;
                    process.ProcessorAffinity = original;
                }, software, run, missed);
            }
            finally
            {
                stop.Set();
                if (competitor.IsAlive) competitor.Join();
                process.ProcessorAffinity = original;
            }
        }
        Assert(missed.Count == 0, "Candidate missed the 30 s READY deadline: " + String.Join(", ", missed));
    }

    private static void RunAutomaticFixture(string wrapper,bool success,bool quiet=false,string noteKind=null,string variant="current",Action<Process> onReady=null,bool software=false,int loadRun=0,List<string> misses=null)
    {
        Assert(IsInside(wrapper,Root),"Automatic wrapper escaped fixture root.");
        string nonce=System.Guid.NewGuid().ToString("N")+System.Guid.NewGuid().ToString("N"),hold=Path.Combine(Root,"auto-parent-"+nonce),launched=Path.Combine(Spec.InstallDirectory,"fixture-launched");
        if(File.Exists(launched))File.Delete(launched);
        using(var curtain=noteKind=="curtain" ? new EventWaitHandle(false,EventResetMode.ManualReset,@"Local\SYNK.Curtain."+nonce.Substring(0,32)) : null)
        using(var parent=Process.Start(new ProcessStartInfo(Path.Combine(Spec.InstallDirectory,Spec.ExecutableName),"--hold \""+hold+"\""){UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden}))
        {
            WaitFor(delegate{return File.Exists(Path.Combine(hold,"ready"));},"Automatic parent did not become ready.");
            string handoffFolder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Handoff");
            string note=Path.Combine(handoffFolder,Spec.AppId+".handoff.json"),arrival=Path.Combine(handoffFolder,Spec.AppId+".arrival.json"),updating=Path.Combine(handoffFolder,Spec.AppId+".updating.json");
            if(File.Exists(arrival))File.Delete(arrival);
            if(quiet){Directory.CreateDirectory(handoffFolder);string curtainName=curtain==null?"null":Json.Serialize(@"Local\SYNK.Curtain."+nonce.Substring(0,32));File.WriteAllText(note,"{\"schemaVersion\":1,\"token\":\""+nonce+"\",\"appPid\":"+parent.Id+",\"version\":\"0.0.2\",\"window\":0,\"x\":100,\"y\":100,\"width\":1440,\"height\":940,\"maximized\":false,\"visibility\":\"hidden\",\"quiet\":true,\"cut\":0.5,\"curtainEvent\":"+curtainName+",\"writtenAt\":\"2026-11-17T00:00:00.000Z\"}");}
            else if(noteKind=="broken"){Directory.CreateDirectory(handoffFolder);File.WriteAllText(note,"{\"schemaVersion\":1,\"token\":\""+nonce+"\",\"appPid\":"+parent.Id+",\"vers");}
            else if(noteKind=="stale-curtain" || curtain!=null){Directory.CreateDirectory(handoffFolder);File.WriteAllText(note,"{\"schemaVersion\":1,\"token\":\""+nonce+"\",\"appPid\":"+parent.Id+",\"version\":\"0.0.2\",\"window\":0,\"watchWindow\":0,\"x\":100,\"y\":100,\"width\":1440,\"height\":940,\"maximized\":false,\"visibility\":\"front\",\"quiet\":false,\"cut\":0.5,\"curtainEvent\":\"Local\\\\SYNK.Curtain."+nonce.Substring(0,32)+"\",\"writtenAt\":\"2026-11-17T00:00:00.000Z\"}");}
            else Assert(noteKind==null,"Unknown handoff note kind: "+noteKind);
            var start=new ProcessStartInfo(wrapper,"--auto-update --wait-pid="+parent.Id+" --handoff-token="+nonce){UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,RedirectStandardOutput=true,RedirectStandardError=true};
            start.EnvironmentVariables["SYNK_INSTALLER_TRACE_READY"] = "1";
            if (software) start.EnvironmentVariables["SYNK_ORB_CPU"] = "1";
            else if (loadRun > 0) start.EnvironmentVariables.Remove("SYNK_ORB_CPU");
            string renderer = start.EnvironmentVariables["SYNK_ORB_CPU"] == "1" ? "software" : "system";
            string requestedMode = quiet ? "quiet" : noteKind ?? "visible";
            var sample = new Dictionary<string, object> {
                { "variant", variant }, { "renderer", renderer }, { "mode", requestedMode }, { "requestedMode", requestedMode },
                { "loadRun", loadRun }, { "expectedResult", success ? "update" : "rollback" }, { "bytes", new FileInfo(wrapper).Length },
                { "deadlineMet", false }, { "outcome", "starting" }
            };
            ReadySamples.Add(sample);
            var startup = Stopwatch.StartNew(); // Parent clock starts before Process.Start, including Windows launch overhead.
            Process launchedChild;
            try { launchedChild = Process.Start(start); }
            catch (Exception e) { sample["outcome"] = "start-failed"; sample["error"] = e.Message; sample["observedMs"] = startup.ElapsedMilliseconds; throw; }
            sample["processStartReturnedMs"] = startup.ElapsedMilliseconds;
            using(var child=launchedChild)
            {
                var trace = new List<ReadyTraceEvent>();
                child.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs line)
                {
                    if (line.Data == null) return;
                    var item = new ReadyTraceEvent { raw = line.Data, parentObservedMs = startup.ElapsedMilliseconds };
                    var match = TracePattern.Match(line.Data);
                    long ms;
                    if (match.Success && Int64.TryParse(match.Groups[1].Value, out ms)) {
                        item.ms = ms;
                        item.stage = match.Groups[2].Value; item.state = match.Groups[3].Value;
                    }
                    lock (trace) trace.Add(item);
                };
                child.BeginErrorReadLine();
                bool sawWindow=false;var watching=true;
                long firstWindowTicks = -1;
                var watcher = new Thread(delegate()
                {
                    while (Volatile.Read(ref watching))
                    {
                        try
                        {
                            child.Refresh();
                            if (!child.HasExited && child.MainWindowHandle != IntPtr.Zero)
                            {
                                Interlocked.CompareExchange(ref firstWindowTicks, startup.ElapsedTicks, -1);
                                Volatile.Write(ref sawWindow, true);
                            }
                        }
                        catch (Exception) { }
                        Thread.Sleep(40);
                    }
                }) { IsBackground = true };
                watcher.Start();
                try
                {
                    var ready = child.StandardOutput.ReadLineAsync().ContinueWith(line =>
                        new { Text = line.GetAwaiter().GetResult(), Ticks = startup.ElapsedTicks },
                        CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
                    long remaining;
                    while (!ready.IsCompleted && (remaining = 30000L - startup.ElapsedMilliseconds) > 0)
                        ready.Wait((int)remaining);
                    bool received = ready.IsCompleted;
                    long readyTicks = received ? ready.Result.Ticks : startup.ElapsedTicks;
                    long readyMs = readyTicks * 1000 / Stopwatch.Frequency;
                    sample["observedMs"] = readyMs;
                    if (received) sample["wallMs"] = readyMs;
                    if (!received || readyTicks > 30L * Stopwatch.Frequency)
                    {
                        // The parent is still held. Stop only this test wrapper before releasing it
                        // so a tardy acknowledgement cannot start an update during fixture cleanup.
                        if (!child.HasExited) child.Kill();
                        Assert(child.WaitForExit(Patience), "Timed-out fixture installer did not exit.");
                        child.WaitForExit(); // All trace lines emitted before termination are available.
                        string observed;
                        lock (trace) observed = String.Join(" | ", trace.Select(e => e.raw));
                        sample["mode"] = "timeout"; sample["outcome"] = "timeout";
                        Note("READY " + variant + " timeout at " + readyMs + "ms " + observed);
                        if (variant == "readyBefore") return;
                        if (misses != null) { misses.Add(renderer + " run " + loadRun + " (" + readyMs + " ms)"); return; }
                        throw new Exception("Production installer did not acknowledge the live verified parent within 30 s of launch (" +
                            readyMs + " ms). Observed startup stages: " + observed);
                    }
                    Assert(ready.Result.Text == "SYNK_UPDATE_READY "+nonce, "Production installer did not acknowledge the exact live fixture parent.");
                    sample["deadlineMet"] = true;
                    long windowTicks = Interlocked.Read(ref firstWindowTicks);
                    sample["parentWindowSeenAtReady"] = windowTicks >= 0 && windowTicks <= readyTicks;
                    Note("acknowledged READY " + variant + " " + readyMs + "ms");
                    Assert(!parent.HasExited,"Installer terminated the parent before normal exit.");
                    if (onReady != null) onReady(child);
                    sample["parentReleaseMs"] = startup.ElapsedMilliseconds;
                    File.WriteAllText(Path.Combine(hold,"stop"),"fixture parent exits normally after READY");
                    Assert(parent.WaitForExit(Patience),"Parent did not exit normally.");
                    string arguments=null;
                    // READY까지 30초는 앱이 정한 한도라 위에서 그대로 본다. 그 뒤 실제 NSIS 설치와 되돌리기, 다시 켜기까지는 설치기 제한 시간(10분) 안이면 된다.
                    // CPU가 바쁜 PC에서 이 길이 70초를 넘겨 30초 기다림에서 떨어졌다(2026-12-04)
                    WaitFor(delegate{try { if(!File.Exists(launched))return false;arguments=File.ReadAllText(launched);return true; }catch(IOException){return false;}},"Automatic installer did not finish its fixture launch receipt.",onReady == null ? 3*Patience : BackendProcess.DeadlineMilliseconds);
                    if(success) { Assert(arguments=="","Successful update used a startup bypass.");Assert(child.WaitForExit(Patience),"Successful installer did not close itself.");Assert(child.ExitCode==0,"Successful installer failed.");
                        Assert(!File.Exists(updating),"The updating marker was left after the update.");
                        // 새 판을 켜기 전에 다 깎는다(0.4.96 검수 B1). 고치기 전에는 엔진이 끝나기 전에 쪽지를 써서 0.99 아래로 적혔다
                        double cut=ArrivalCut(arrival);Assert(cut>=0.999,"The arrival note was written before the carving finished: "+cut);
                        if(quiet){watching=false;Assert(!sawWindow,"Quiet update showed an installer window.");string text=File.ReadAllText(arrival);Assert(text.Contains("\"visibility\":\"hidden\"")&&text.Contains("\"kind\":\"updated\"")&&text.Contains("\"x\":100"),"Quiet arrival note: "+text);}
                        else Assert(sawWindow,"Visible update never showed its window."); }
                    else
                    {
                        Assert(arguments=="--synk-update-recovery="+nonce,"Restored app did not receive its exact one-use nonce.");
                        string marker=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SYNK","Installer","Recovery",Spec.AppId+".json");
                        var data=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(marker));
                        Assert((string)data["nonce"]==nonce&&(string)data["status"]=="rolled-back"&&(string)data["fromVersion"]=="0.0.1"&&(string)data["toVersion"]=="0.0.2","Recovery marker binding mismatch.");
                        Assert((string)data["installerSHA256"]==Hash(wrapper),"Recovery marker used another installer.");
                        Assert((string)data["executableSHA256"]==Hash(Path.Combine(Spec.InstallDirectory,Spec.ExecutableName))&&(string)data["asarSHA256"]==Hash(Path.Combine(Spec.InstallDirectory,"resources","app.asar")),"Recovery marker does not bind restored bytes.");
                        File.Delete(marker);
                        Assert(child.WaitForExit(Patience),"Restored installer did not close itself and release the retry mutex.");
                        Assert(child.ExitCode==0,"Restored installer failed to close normally.");
                        Assert(!File.Exists(updating),"The updating marker was left after the restore.");
                        if(quiet){watching=false;Assert(!sawWindow,"Quiet restore showed an installer window.");string text=File.ReadAllText(arrival);Assert(text.Contains("\"visibility\":\"hidden\"")&&text.Contains("\"kind\":\"restored\"")&&text.Contains("\"version\":\"0.0.1\""),"Quiet restore arrival note: "+text);}
                        else Assert(sawWindow,"Visible restore never showed its window.");
                    }
                    child.WaitForExit(); // drain async stderr callbacks after confirmed process exit
                    var diagnostics = trace.Select(e => e.raw).ToArray();
                    string stages = diagnostics.SingleOrDefault(line => line.StartsWith("SYNK_UPDATE_READY_TIMING ", StringComparison.Ordinal));
                    if (variant != "readyBefore")
                    {
                        foreach (string phase in new[] { "mutex", "fonts", "window", "installerHash", "validation", "installedHash" })
                        {
                            var events = trace.Where(e => e.stage == phase).Select(e => e.state);
                            Assert(events.SequenceEqual(new[] { "start", "end" }), "Incomplete READY trace for " + phase);
                        }
                        AssertReadyGateOrder(trace, quiet, curtain != null);
                        if (curtain != null) Assert(curtain.WaitOne(0), "Verified update did not signal the waiting curtain.");
                        Dictionary<string, object> stored = null;
                        if (success)
                        {
                            string history = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                "SYNK", "Installer", "Timings", Spec.AppId + ".json");
                            var latest = Json.Deserialize<Dictionary<string, object>[]>(File.ReadAllText(history)).Last();
                            Assert((string)latest["kind"] == "update", "Latest timing is not the successful automatic update.");
                            stored = (Dictionary<string, object>)latest["readyTiming"];
                        }
                        foreach (string stage in new[] { "totalMs", "mutexMs", "fontsMs", "windowMs", "installerHashMs", "installedHashMs" })
                        {
                            var match = System.Text.RegularExpressions.Regex.Match(stages ?? "", @"\b" + stage + @"=(\d+)\b");
                            Assert(match.Success, "Missing READY timing: " + stage);
                            if (success) Assert(Convert.ToInt64(stored[stage]) == Int64.Parse(match.Groups[1].Value),
                                "Stored READY timing differs from stderr: " + stage);
                        }
                    }
                    sample["outcome"] = "completed";
                    Note("READY " + variant + " " + requestedMode + " " + readyMs + "ms " + stages);
                }
                catch (Exception error)
                {
                    if ((string)sample["outcome"] != "timeout") sample["outcome"] = "failed";
                    sample["error"] = error.Message;
                    throw;
                }
                finally
                {
                    watching=false;
                    if(File.Exists(note))File.Delete(note);if(File.Exists(arrival))File.Delete(arrival);
                    if(!parent.HasExited){File.WriteAllText(Path.Combine(hold,"stop"),"normal fixture cleanup");parent.WaitForExit(5000);}
                    if(!child.HasExited){child.CloseMainWindow();child.WaitForExit(5000);}
                    if (child.HasExited) child.WaitForExit();
                    ReadyTraceEvent[] snapshot; lock (trace) snapshot = trace.ToArray();
                    var starts = new Dictionary<string, long>();
                    foreach (ReadyTraceEvent ev in snapshot) {
                        if (!ev.ms.HasValue) continue;
                        if (ev.state == "start") starts[ev.stage] = ev.ms.Value;
                        long at;
                        if (ev.state == "end" && starts.TryGetValue(ev.stage, out at)) {
                            ev.elapsedMs = ev.ms.Value - at;
                            starts.Remove(ev.stage);
                        }
                    }
                    sample["traceEvents"] = snapshot;
                    sample["sawWindow"] = sawWindow;
                    sample["stages"] = (string)sample["mode"] == "timeout" ? String.Join(" | ", snapshot.Select(e => e.raw)) :
                        snapshot.Select(e => e.raw).FirstOrDefault(line => line.StartsWith("SYNK_UPDATE_READY_TIMING ", StringComparison.Ordinal));
                    WriteReport(false, "Suite still running after automatic-update fixture.");
                }
            }
        }
    }
    // Compare the order of events emitted by the child. Parent stderr delivery and stdout
    // acknowledgement use independent pipes and cannot establish the order of product operations.
    private static void AssertReadyGateOrder(List<ReadyTraceEvent> trace, bool quiet, bool realCurtain)
    {
        Func<string, string, int> position = (stage, state) => trace.FindIndex(e => e.stage == stage && e.state == state);
        int installed = position("installedHash", "end"), ready = position("ready", "emit");
        int ui = position("uiConstruct", "start"), built = position("uiConstruct", "end");
        int show = position("show", "start"), shown = position("show", "end");
        int wrapper = position("installerHash", "end"), checking = position("validation", "start");
        int hashing = position("installedHash", "start"), fonts = position("fonts", "start");
        Assert(wrapper >= 0 && ready > wrapper && checking >= 0 && hashing > checking && installed > hashing && ready > installed,
            "Both full hash reads and caller validation must complete before READY.");
        Assert(fonts > ready && ui > fonts, "Font extraction must start after READY and before constructing the window.");
        Assert(ui > ready && built > ui, "Window construction ran before verified READY or did not complete.");
        if (quiet) Assert(show < 0 && shown < 0, "Quiet update entered Show.");
        else Assert(show > built && shown > show, "Visible update did not show its constructed window after READY.");
        int released = position("curtain", "released");
        if (realCurtain && quiet) {
            Assert(position("firstFrame", "presented") < 0 && position("curtain", "shutdown") > ready && released < 0,
                "A hidden installer must release the curtain at shutdown without claiming a presented frame.");
        } else if (realCurtain) {
            int presented = position("firstFrame", "presented");
            Assert(presented > ready && released > presented, "Curtain was released without READY and a presented frame.");
        } else Assert(!trace.Any(e => e.stage == "curtain"), "Reported release of a curtain event which the fixture did not create.");
    }

    private static InstallerEngine Engine(InstallSpec spec) { return new InstallerEngine(spec, delegate { return File.OpenRead(Backend); }); }
    private static string InstallOnWorker(InstallerEngine engine)
    {
        return Task.Run(delegate { return engine.Install(Progress); }).GetAwaiter().GetResult();
    }
    private static void Progress(InstallProgress progress)
    {
        bool entering = ProgressStages.Count == 0 || ProgressStages[ProgressStages.Count - 1] != progress.Stage;
        ProgressStages.Add(progress.Stage);
        // 되돌리기에 들어설 때 설치본 실행 파일을 쥔 다른 프로세스가 있으면 남긴다(되돌리기가 「다른 프로세스가 쓰는 중」으로 떨어진 까닭을 가르려고)
        if (entering && progress.Stage == InstallStage.Restoring && Spec != null)
        {
            string holders = Holders(Path.Combine(Spec.InstallDirectory, Spec.ExecutableName));
            if (holders != "(none now)" && holders != "(no files)") Note("restoring while held: " + holders);
        }
        Assert(Thread.CurrentThread.GetApartmentState() == ApartmentState.MTA, "Installation must use the same MTA worker context as Program.cs.");
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct IoCounters
    {
        public ulong ReadOperations, WriteOperations, OtherOperations, ReadBytes, WriteBytes, OtherBytes;
    }
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetProcessIoCounters(IntPtr process, out IoCounters counters);
    private static ulong ProcessBytesRead()
    {
        IoCounters counters;
        using (var process = Process.GetCurrentProcess())
            if (!GetProcessIoCounters(process.Handle, out counters))
                throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
        return counters.ReadBytes;
    }
    private static string InstallKey() { return "Software\\" + Spec.Guid; }
    private static string UninstallKey() { return "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\" + Spec.Guid; }
    private static string AppModelKey() { return "Software\\Classes\\AppUserModelId\\" + Spec.AppId; }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.I1)]
    private static extern bool CreateSymbolicLinkW(string link, string target, int flags);
    [DllImport("kernel32.dll", EntryPoint="CreateFileW", CharSet=CharSet.Unicode, SetLastError=true)]
    private static extern Microsoft.Win32.SafeHandles.SafeFileHandle OpenDirectoryForTest(string path, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
    private static string StartMenuShortcut() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Spec.ShortcutName + ".lnk"); }
    private static string DesktopShortcut() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Spec.ShortcutName + ".lnk"); }
    private static string InstallerCacheRoot()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SYNK", "Installer", "Cache");
    }
    private static HashSet<string> InstallerCacheFolders()
    {
        string root = InstallerCacheRoot();
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (Directory.Exists(root)) foreach (string folder in Directory.GetDirectories(root)) names.Add(Path.GetFileName(folder));
        return names;
    }
    private static string PendingMarkerRoot()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SYNK", "Installer", "Pending");
    }
    // 살아 있는 Pending 표시(*.txt)가 가리키는 캐시 폴더. 그 폴더의 거래 기록과 백업은 복구에 쓰이므로 정리하지 않는다.
    // 표시를 하나라도 읽지 못하면 null을 돌려준다(그러면 아무 캐시 폴더도 지우지 않는다)
    private static HashSet<string> PendingMarkerTargets()
    {
        var targets = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        string root = PendingMarkerRoot();
        try
        {
            if (!Directory.Exists(root)) return targets;
            foreach (string marker in Directory.GetFiles(root))
            {
                if (!marker.EndsWith(".txt", StringComparison.OrdinalIgnoreCase)) continue;
                string target = File.ReadAllText(marker).Trim();
                if (String.IsNullOrWhiteSpace(target) || !Path.IsPathRooted(target)) return null;
                targets.Add(Path.GetFullPath(target).TrimEnd('\\'));
            }
            return targets;
        }
        catch (Exception error) { Note("could not read Pending markers: " + error.Message); return null; }
    }
    private static bool ProtectedByPending(HashSet<string> pendingTargets, string folder)
    {
        return pendingTargets == null || pendingTargets.Contains(Path.GetFullPath(folder).TrimEnd('\\'));
    }
    // 이 fixture의 Pending 표시만 치운다: 표시가 가리키는 거래 기록의 원래 폴더가 fixture 설치 폴더일 때다.
    // 검사가 표시를 지우기 전에 실패해도 표시만 남고 백업이 지워지는 모순 상태가 생기지 않게, 표시와 백업을 함께 정리 대상으로 돌린다
    private static void ClearFixturePendingMarker()
    {
        string pending = Path.Combine(PendingMarkerRoot(), Spec.Guid + ".txt");
        try
        {
            if (!File.Exists(pending)) return;
            string journal = Path.Combine(File.ReadAllText(pending).Trim(), "transaction.json");
            var stored = File.Exists(journal) ? InstallerEngine.ReadJson<UpdateBackup>(journal) : null;
            if (stored != null && stored.OriginalDirectory != null && Same(stored.OriginalDirectory, Spec.InstallDirectory)) File.Delete(pending);
            else Note("left a Pending marker that does not point to this fixture's transaction: " + pending);
        }
        catch (Exception error) { Note("left the fixture Pending marker unverified: " + error.Message); }
    }
    // 이 fixture의 것으로 확인된 폴더만 지운다. 시험 전부터 있던 폴더와 다른 설치의 폴더는 건드리지 않는다
    private static void RemoveInterruptLeftovers(HashSet<string> beforeCache, string transaction)
    {
        string root = InstallerCacheRoot();
        if (!Directory.Exists(root)) return;
        HashSet<string> pendingTargets = PendingMarkerTargets();
        foreach (string folder in Directory.GetDirectories(root))
        {
            string name = Path.GetFileName(folder);
            if (beforeCache.Contains(name) || !Same(Path.GetDirectoryName(folder), root)) continue;
            if ((new DirectoryInfo(folder).Attributes & FileAttributes.ReparsePoint) != 0) continue;
            if (ProtectedByPending(pendingTargets, folder)) { Note("left cache folder " + name + " protected by a Pending marker"); continue; }
            bool ours = false;
            try
            {
                string journal = Path.Combine(folder, "transaction.json");
                if (transaction != null && Same(folder, transaction) && File.Exists(journal))
                {
                    var stored = InstallerEngine.ReadJson<UpdateBackup>(journal);
                    ours = stored != null && stored.OriginalDirectory != null && Same(stored.OriginalDirectory, Spec.InstallDirectory);
                }
                string[] entries = Directory.GetFileSystemEntries(folder);
                string backend = Path.Combine(folder, "setup.exe");
                if (!ours && entries.Length == 1 && File.Exists(backend))
                    ours = new FileInfo(backend).Length == Spec.BackendBytes && String.Equals(Hash(backend), Spec.BackendSHA256, StringComparison.OrdinalIgnoreCase);
            }
            catch (Exception error) { Note("left cache folder " + name + " unverified: " + error.Message); continue; }
            if (!ours) { Note("left unrecognised cache folder " + name); continue; }
            foreach (string file in Directory.GetFiles(folder, "*", SearchOption.AllDirectories)) File.SetAttributes(file, FileAttributes.Normal);
            Directory.Delete(folder, true);
        }
    }
    // 이 fixture가 쓴 백엔드(기본 · 시간 초과 · 업그레이드)의 SHA-256과 크기
    private static Dictionary<string, long> FixtureBackends()
    {
        var backends = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
        backends[Spec.BackendSHA256] = Spec.BackendBytes;
        if (Fixture.ContainsKey("timeoutBackend"))
        {
            string timeout = (string)Fixture["timeoutBackend"];
            if (File.Exists(timeout)) backends[Hash(timeout)] = new FileInfo(timeout).Length;
        }
        if (Fixture.ContainsKey("upgradeSpec") && File.Exists((string)Fixture["upgradeSpec"]))
        {
            using (var stream = File.OpenRead((string)Fixture["upgradeSpec"]))
            {
                var upgrade = (InstallSpec)new DataContractJsonSerializer(typeof(InstallSpec)).ReadObject(stream);
                if (!String.IsNullOrEmpty(upgrade.BackendSHA256)) backends[upgrade.BackendSHA256] = upgrade.BackendBytes;
            }
        }
        return backends;
    }
    private static bool HasLinkBelow(DirectoryInfo directory)
    {
        foreach (FileSystemInfo entry in directory.GetFileSystemInfos())
        {
            if ((entry.Attributes & FileAttributes.ReparsePoint) != 0) return true;
            var child = entry as DirectoryInfo;
            if (child != null && HasLinkBelow(child)) return true;
        }
        return false;
    }
    // 시험이 끝날 때: 시험 중 새로 생긴 캐시 폴더 가운데 이 fixture의 것으로 확인된 것만 지운다.
    // 거래 기록의 원래 폴더가 fixture 설치 폴더이거나, 파일 하나만 든 폴더의 크기와 해시가 fixture 백엔드와 같을 때만이다.
    // 시험 전부터 있던 폴더, 연결(정션 · 심볼릭 링크), 확인하지 못한 폴더는 그대로 둔다
    private static void RemoveFixtureCacheFolders(HashSet<string> beforeCache)
    {
        string root = InstallerCacheRoot();
        if (!Directory.Exists(root) || (new DirectoryInfo(root).Attributes & FileAttributes.ReparsePoint) != 0) return;
        Dictionary<string, long> backends = FixtureBackends();
        // Pending 표시가 살아 있는 거래는 복구 기록이다. 표시만 남고 백업이 사라지지 않게 그 폴더는 남긴다
        HashSet<string> pendingTargets = PendingMarkerTargets();
        int removed = 0, left = 0;
        foreach (string folder in Directory.GetDirectories(root))
        {
            string name = Path.GetFileName(folder);
            if (beforeCache.Contains(name) || !Same(Path.GetDirectoryName(folder), root)) continue;
            if (ProtectedByPending(pendingTargets, folder)) { left++; Note("left cache folder " + name + " protected by a Pending marker"); continue; }
            var directory = new DirectoryInfo(folder);
            bool ours = false;
            try
            {
                if ((directory.Attributes & FileAttributes.ReparsePoint) != 0 || HasLinkBelow(directory)) { left++; Note("left linked cache folder " + name); continue; }
                string journal = Path.Combine(folder, "transaction.json");
                if (File.Exists(journal))
                {
                    if ((File.GetAttributes(journal) & FileAttributes.ReparsePoint) == 0)
                    {
                        var stored = InstallerEngine.ReadJson<UpdateBackup>(journal);
                        ours = stored != null && stored.OriginalDirectory != null && Same(stored.OriginalDirectory, Spec.InstallDirectory);
                    }
                }
                else
                {
                    string[] entries = Directory.GetFileSystemEntries(folder);
                    if (entries.Length == 1 && File.Exists(entries[0]))
                    {
                        long bytes = new FileInfo(entries[0]).Length, expected;
                        ours = backends.TryGetValue(Hash(entries[0]), out expected) && expected == bytes;
                    }
                }
            }
            catch (Exception error) { left++; Note("left cache folder " + name + " unverified: " + error.Message); continue; }
            if (!ours) { left++; Note("left unrecognised cache folder " + name); continue; }
            try
            {
                foreach (string file in Directory.GetFiles(folder, "*", SearchOption.AllDirectories)) File.SetAttributes(file, FileAttributes.Normal);
                Directory.Delete(folder, true);
                removed++;
            }
            catch (Exception error) { left++; Note("could not remove fixture cache folder " + name + ": " + error.Message); }
        }
        Note("fixture cache cleanup removed " + removed + ", left " + left);
    }
    private static void Age(string path, DateTime utc)
    {
        // 안쪽부터 시각을 되돌린다. 바깥 폴더의 시각은 안쪽을 다 만든 뒤에 맞춘다
        if (Directory.Exists(path))
        {
            foreach (string entry in Directory.GetFileSystemEntries(path))
                if ((File.GetAttributes(entry) & FileAttributes.ReparsePoint) == 0) Age(entry, utc);
            Directory.SetLastWriteTimeUtc(path, utc);
        }
        else File.SetLastWriteTimeUtc(path, utc);
    }
    private static void Junction(string link, string target)
    {
        using (var mklink = Process.Start(new ProcessStartInfo("cmd.exe", "/c mklink /J \"" + link + "\" \"" + target + "\"") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true }))
        { mklink.StandardOutput.ReadToEnd(); mklink.StandardError.ReadToEnd(); mklink.WaitForExit(10000); }
        Assert((new DirectoryInfo(link).Attributes & FileAttributes.ReparsePoint) != 0, "Test junction was not made: " + link);
    }
    // 운영 설치기의 묵은 캐시 정리를 Root 아래 격리한 Cache · Pending에서만 시험한다. 실제 %LOCALAPPDATA% 캐시는 건드리지 않는다
    private static void CheckStaleCacheCleanup()
    {
        HashSet<string> realBefore = InstallerCacheFolders();
        string sandbox = Path.Combine(Root, "stale-cache-" + Guid.NewGuid().ToString("N"));
        string cacheRoot = Path.Combine(sandbox, "Cache"), pendingRoot = Path.Combine(sandbox, "Pending");
        Directory.CreateDirectory(cacheRoot);
        Directory.CreateDirectory(pendingRoot);
        DateTime old = DateTime.UtcNow.AddDays(-3);
        TimeSpan day = TimeSpan.FromHours(24);
        int liveId; long liveTicks;
        using (var self = Process.GetCurrentProcess()) { liveId = self.Id; liveTicks = self.StartTime.ToUniversalTime().Ticks; }
        Func<string, string, int, long, string> transaction = delegate(string name, string state, int owner, long ownerTicks)
        {
            string folder = Path.Combine(cacheRoot, name);
            Directory.CreateDirectory(Path.Combine(folder, "application", "resources"));
            File.WriteAllText(Path.Combine(folder, "application", "resources", "left.bin"), "backup copy");
            File.WriteAllText(Path.Combine(folder, "stage.txt"), "installed");
            InstallerEngine.WriteJson(Path.Combine(folder, "transaction.json"), new UpdateBackup {
                Directory = folder, OriginalDirectory = Path.Combine(sandbox, "app"), State = state, Files = new List<BackupFile>(),
                Registry = new List<RegistrySnapshot>(), Shortcuts = new List<ShortcutSnapshot>(), OwnerProcessId = owner, OwnerStartTicks = ownerTicks });
            return folder;
        };
        // 끝난 설치기: 없는 프로세스 번호
        const int gone = Int32.MaxValue - 7;
        string installed = transaction("closed-installed", "installed", gone, 1);
        string updated = transaction("closed-updated", "updated", gone, 1);
        string restored = transaction("closed-restored", "restored", gone, 1);
        string pendingProtected = transaction("closed-pending", "installed", gone, 1);
        string installing = transaction("open-installing", "installing", gone, 1);
        string recovery = transaction("open-recovery", "recovery-required", gone, 1);
        string liveOwner = transaction("closed-live-owner", "installed", liveId, liveTicks);
        string unknownOwner = transaction("closed-no-owner", "updated", 0, 0);
        string broken = Path.Combine(cacheRoot, "broken-journal");
        Directory.CreateDirectory(broken); File.WriteAllText(Path.Combine(broken, "transaction.json"), "{not json");
        string mismatched = transaction("closed-other-directory", "installed", gone, 1);
        var foreign = InstallerEngine.ReadJson<UpdateBackup>(Path.Combine(mismatched, "transaction.json"));
        foreign.Directory = Path.Combine(cacheRoot, "elsewhere");
        InstallerEngine.WriteJson(Path.Combine(mismatched, "transaction.json"), foreign);
        string linkedInside = transaction("closed-link-inside", "installed", gone, 1);
        string outside = Path.Combine(sandbox, "outside-target");
        Directory.CreateDirectory(outside); File.WriteAllText(Path.Combine(outside, "keep.txt"), "must survive");
        Junction(Path.Combine(linkedInside, "application", "linked"), outside);
        string extracted = Path.Combine(cacheRoot, "old-setup"); Directory.CreateDirectory(extracted);
        File.WriteAllText(Path.Combine(extracted, "setup.exe"), "old extracted backend");
        string empty = Path.Combine(cacheRoot, "old-empty"); Directory.CreateDirectory(empty);
        string mixed = Path.Combine(cacheRoot, "old-setup-and-other"); Directory.CreateDirectory(mixed);
        File.WriteAllText(Path.Combine(mixed, "setup.exe"), "backend"); File.WriteAllText(Path.Combine(mixed, "notes.txt"), "unknown");
        string notExe = Path.Combine(cacheRoot, "old-unknown-file"); Directory.CreateDirectory(notExe);
        File.WriteAllText(Path.Combine(notExe, "data.bin"), "unknown");
        string locked = Path.Combine(cacheRoot, "old-locked-setup"); Directory.CreateDirectory(locked);
        File.WriteAllText(Path.Combine(locked, "setup.exe"), "still running");
        string junctionFolder = Path.Combine(cacheRoot, "old-junction");
        string junctionTarget = Path.Combine(sandbox, "junction-target"); Directory.CreateDirectory(junctionTarget);
        File.WriteAllText(Path.Combine(junctionTarget, "setup.exe"), "behind a link");
        Junction(junctionFolder, junctionTarget);
        foreach (string folder in Directory.GetDirectories(cacheRoot))
            if ((new DirectoryInfo(folder).Attributes & FileAttributes.ReparsePoint) == 0) Age(folder, old);
        Age(junctionTarget, old);
        // maxAge 안쪽의 최근 거래와 추출 폴더
        string recent = transaction("recent-installed", "installed", gone, 1);
        string recentSetup = Path.Combine(cacheRoot, "recent-setup"); Directory.CreateDirectory(recentSetup);
        File.WriteAllText(Path.Combine(recentSetup, "setup.exe"), "fresh");
        File.WriteAllText(Path.Combine(pendingRoot, Guid.NewGuid().ToString() + ".txt"), pendingProtected);
        File.WriteAllText(Path.Combine(pendingRoot, Guid.NewGuid().ToString() + ".txt.settling"), "");
        var sandboxNames = new HashSet<string>(Directory.GetDirectories(cacheRoot).Select(folder => Path.GetFileName(folder)), StringComparer.OrdinalIgnoreCase);

        // Pending 안에 연결이 있으면 아무것도 지우지 않는다(fail-closed)
        string pendingLink = Path.Combine(pendingRoot, "linked.txt");
        Junction(pendingLink, junctionTarget);
        Assert(InstallerEngine.CleanupStaleCache(cacheRoot, pendingRoot, day) == 0 && Directory.Exists(installed) && Directory.Exists(extracted),
            "Cleanup ran although Pending held a link.");
        Directory.Delete(pendingLink);
        // Pending 폴더 자체가 연결이어도 지우지 않는다
        string linkedPending = Path.Combine(sandbox, "PendingLink");
        Junction(linkedPending, pendingRoot);
        Assert(InstallerEngine.CleanupStaleCache(cacheRoot, linkedPending, day) == 0 && Directory.Exists(installed), "Cleanup trusted a linked Pending folder.");
        Directory.Delete(linkedPending);
        // Cache 폴더가 연결이어도 지우지 않는다
        string linkedCache = Path.Combine(sandbox, "CacheLink");
        Junction(linkedCache, cacheRoot);
        Assert(InstallerEngine.CleanupStaleCache(linkedCache, pendingRoot, day) == 0 && Directory.Exists(installed), "Cleanup followed a linked cache root.");
        Directory.Delete(linkedCache);

        int removed;
        using (new FileStream(Path.Combine(locked, "setup.exe"), FileMode.Open, FileAccess.Read, FileShare.Read))
            removed = InstallerEngine.CleanupStaleCache(cacheRoot, pendingRoot, day);
        var gonePaths = new[] { installed, updated, restored, extracted, empty };
        var kept = new[] { pendingProtected, installing, recovery, liveOwner, unknownOwner, broken, mismatched, linkedInside, mixed, notExe, locked, recent, recentSetup };
        Assert(removed == gonePaths.Length, "Stale cache cleanup removed " + removed + " folders instead of " + gonePaths.Length + ".");
        foreach (string folder in gonePaths) Assert(!Directory.Exists(folder), "A stale owner-less cache folder remains: " + folder);
        foreach (string folder in kept) Assert(Directory.Exists(folder) && Directory.GetFileSystemEntries(folder).Length > 0, "Stale cache cleanup touched a protected folder: " + folder);
        Assert(File.Exists(Path.Combine(pendingProtected, "transaction.json")) && File.Exists(Path.Combine(installing, "application", "resources", "left.bin")), "A protected transaction lost its files.");
        Assert(File.Exists(Path.Combine(outside, "keep.txt")) && File.Exists(Path.Combine(linkedInside, "transaction.json")), "Cleanup reached through a link inside a transaction.");
        Assert((new DirectoryInfo(junctionFolder).Attributes & FileAttributes.ReparsePoint) != 0 && File.Exists(Path.Combine(junctionTarget, "setup.exe")), "Cleanup removed a linked cache folder or its target.");
        Assert(File.Exists(Path.Combine(locked, "setup.exe")), "A locked extracted backend was deleted.");
        // 잠금이 풀린 뒤에는 오래된 단일 setup.exe 폴더로 지운다. 시각을 다시 되돌린다(지우기 실패가 폴더 시각을 바꾸지 않았더라도)
        Age(locked, old);
        Assert(InstallerEngine.CleanupStaleCache(cacheRoot, pendingRoot, day) == 1 && !Directory.Exists(locked), "An unlocked stale backend was kept.");
        // 격리한 정리는 실제 설치기 캐시를 건드리지 않았다. 그사이 다른 설치기가 새 폴더를 만드는 것은 괜찮다:
        // 시험 전 폴더가 하나도 사라지지 않았고, 격리 시험의 폴더 이름이 공유 캐시에 생기거나 사라지지 않았는지만 본다
        HashSet<string> realAfter = InstallerCacheFolders();
        Assert(realBefore.IsSubsetOf(realAfter), "The isolated cleanup check removed a real installer cache folder: " + String.Join(", ", realBefore.Except(realAfter)));
        foreach (string name in sandboxNames)
            Assert(realBefore.Contains(name) == realAfter.Contains(name), "The isolated cleanup check changed the real installer cache folder " + name + ".");
        Directory.Delete(Path.Combine(linkedInside, "application", "linked"));
        Directory.Delete(junctionFolder);
        Directory.Delete(sandbox, true);
    }
    [DllImport("kernel32.dll", EntryPoint="CreateHardLinkW", CharSet=CharSet.Unicode, SetLastError=true)]
    private static extern bool CreateHardLinkForTest(string newName, string existing, IntPtr security);
    // GA1: 묵은 캐시 정리가 검사한 대상과 지우는 대상이 같도록 핸들로 붙잡고 지우는지 본다.
    // 붙잡은 폴더는 이름을 바꿔 정션으로 바꿔치지 못하고, 지우는 도중 만난 정션 · 하드 링크는 따라가지 않으며 바깥 파일은 속성까지 그대로다
    private static void CheckStaleCacheHandleDeletion()
    {
        HashSet<string> realBefore = InstallerCacheFolders();
        string sandbox = Path.Combine(Root, "stale-cache-handles-" + Guid.NewGuid().ToString("N"));
        string cacheRoot = Path.Combine(sandbox, "Cache"), pendingRoot = Path.Combine(sandbox, "Pending"), outside = Path.Combine(sandbox, "outside");
        Directory.CreateDirectory(cacheRoot); Directory.CreateDirectory(pendingRoot); Directory.CreateDirectory(outside);
        DateTime old = DateTime.UtcNow.AddDays(-3);
        TimeSpan day = TimeSpan.FromHours(24);
        string outsideFile = Path.Combine(outside, "keep.txt");
        File.WriteAllText(outsideFile, "must survive");
        File.SetLastWriteTimeUtc(outsideFile, old);
        File.SetAttributes(outsideFile, FileAttributes.ReadOnly);
        var links = new List<string>();
        try
        {
            // 붙잡은 폴더는 다른 곳으로 옮겨지지 않는다(옮긴 자리에 정션을 세우는 바꿔치기가 막힌다)
            string pinnedFolder = Path.Combine(cacheRoot, "pinned");
            Directory.CreateDirectory(pinnedFolder);
            File.WriteAllText(Path.Combine(pinnedFolder, "data.bin"), "kept");
            using (InstallerEngine.PinCacheFolder(cacheRoot, Path.GetFileName(pinnedFolder)))
            {
                Exception moved = Caught(delegate { Directory.Move(pinnedFolder, Path.Combine(cacheRoot, "moved")); });
                Assert(moved is IOException || moved is UnauthorizedAccessException, "A pinned cache folder could be renamed away: " + (moved == null ? "no error" : moved.GetType().Name));
                Assert(Directory.Exists(pinnedFolder) && !Directory.Exists(Path.Combine(cacheRoot, "moved")), "A pinned cache folder moved.");
            }
            // 정션은 붙잡지 않는다(연결 자체를 열어 보고 거절한다)
            string junctionHost = Path.Combine(cacheRoot, "junction-host");
            Directory.CreateDirectory(Path.Combine(junctionHost, "deep"));
            File.WriteAllText(Path.Combine(junctionHost, "deep", "own.bin"), "own");
            string link = Path.Combine(junctionHost, "deep", "zz-link");
            Junction(link, outside); links.Add(link);
            Assert(Caught(delegate { InstallerEngine.PinCacheFolder(Path.GetDirectoryName(link), Path.GetFileName(link)).Dispose(); }) is IOException, "A junction was pinned as a cache folder.");
            // 이름 검사를 건너뛰고 핸들 삭제만 돌려도 정션을 만나면 멈추고 바깥을 건드리지 않는다
            Assert(Caught(delegate { InstallerEngine.DeletePinnedCacheFolder(cacheRoot, Path.GetFileName(junctionHost)); }) is IOException, "Handle deletion walked into a junction.");
            Assert((new DirectoryInfo(link).Attributes & FileAttributes.ReparsePoint) != 0, "Handle deletion removed a junction.");
            // 하드 링크로 바깥 파일을 가리키는 오래된 setup.exe: 지우지도, 바깥 파일의 속성을 바꾸지도 않는다
            string hardHost = Path.Combine(cacheRoot, "old-hardlink-setup");
            Directory.CreateDirectory(hardHost);
            string hard = Path.Combine(hardHost, "setup.exe");
            Assert(CreateHardLinkForTest(hard, outsideFile, IntPtr.Zero), "Test hard link was not made (Win32 " + Marshal.GetLastWin32Error() + ").");
            // 심볼릭 링크(개발자 모드가 없으면 만들 수 없다)로 바깥을 가리키는 오래된 setup.exe도 지우지 않는다
            string symbolicHost = Path.Combine(cacheRoot, "old-symlink-setup");
            Directory.CreateDirectory(symbolicHost);
            string symbolic = Path.Combine(symbolicHost, "setup.exe");
            bool symbolicMade = CreateSymbolicLinkForTest(symbolic, outsideFile, 2);
            if (!symbolicMade)
            {
                Note("file symbolic link not available (Win32 " + Marshal.GetLastWin32Error() + "); junction and hard link cases still ran");
                // 링크를 못 만들면 빈 폴더만 남는다. 그 폴더는 정리 대상(빈 묵은 폴더)이 되어 지운 수를 바꾸므로 시험에서 뺀다
                Directory.Delete(symbolicHost);
            }
            // 핸들로 지워야 하는 것: 읽기 전용 · 숨김 setup.exe만 든 오래된 폴더, 안쪽에 읽기 전용 파일이 있는 닫힌 거래
            string hiddenSetup = Path.Combine(cacheRoot, "old-hidden-setup");
            Directory.CreateDirectory(hiddenSetup);
            File.WriteAllText(Path.Combine(hiddenSetup, "setup.exe"), "old backend");
            string closed = Path.Combine(cacheRoot, "old-closed-transaction");
            Directory.CreateDirectory(Path.Combine(closed, "application", "resources", "nested"));
            File.WriteAllText(Path.Combine(closed, "application", "resources", "nested", "locked.bin"), "read only");
            File.WriteAllText(Path.Combine(closed, "stage.txt"), "installed");
            InstallerEngine.WriteJson(Path.Combine(closed, "transaction.json"), new UpdateBackup {
                Directory = closed, OriginalDirectory = Path.Combine(sandbox, "app"), State = "installed", Files = new List<BackupFile>(),
                Registry = new List<RegistrySnapshot>(), Shortcuts = new List<ShortcutSnapshot>(), OwnerProcessId = Int32.MaxValue - 7, OwnerStartTicks = 1 });
            var sandboxNames = new HashSet<string>(Directory.GetDirectories(cacheRoot).Select(folder => Path.GetFileName(folder)), StringComparer.OrdinalIgnoreCase);
            foreach (string folder in new[] { pinnedFolder, junctionHost, hiddenSetup, closed }) Age(folder, old);
            File.SetAttributes(Path.Combine(hiddenSetup, "setup.exe"), FileAttributes.ReadOnly | FileAttributes.Hidden);
            File.SetAttributes(Path.Combine(closed, "application", "resources", "nested", "locked.bin"), FileAttributes.ReadOnly);
            Directory.SetLastWriteTimeUtc(hardHost, old);
            if (symbolicMade) Directory.SetLastWriteTimeUtc(symbolicHost, old);

            // 하드 링크를 만들면 바깥 파일에 보관(Archive) 표시가 붙는다. 정리 직전 속성과 같아야 한다
            FileAttributes outsideAttributes = File.GetAttributes(outsideFile);
            int removed = InstallerEngine.CleanupStaleCache(cacheRoot, pendingRoot, day);
            Assert(removed == 2 && !Directory.Exists(hiddenSetup) && !Directory.Exists(closed),
                "Handle cleanup removed " + removed + " folders; hidden setup gone " + !Directory.Exists(hiddenSetup) + ", closed transaction gone " + !Directory.Exists(closed) + ".");
            Assert(File.Exists(outsideFile) && File.ReadAllText(outsideFile) == "must survive" && File.GetAttributes(outsideFile) == outsideAttributes && (outsideAttributes & FileAttributes.ReadOnly) != 0,
                "Cleanup changed or removed a file outside the cache: " + File.GetAttributes(outsideFile));
            Assert(File.Exists(hard), "Cleanup deleted a hard-linked setup.exe.");
            if (symbolicMade) Assert((File.GetAttributes(symbolic) & FileAttributes.ReparsePoint) != 0, "Cleanup deleted a symbolic-link setup.exe.");
            Assert(Directory.Exists(pinnedFolder) && File.Exists(Path.Combine(pinnedFolder, "data.bin")), "Cleanup removed a folder with an unknown file.");
            Assert((new DirectoryInfo(link).Attributes & FileAttributes.ReparsePoint) != 0, "Cleanup removed a junction inside the cache.");
            HashSet<string> realAfter = InstallerCacheFolders();
            Assert(realBefore.IsSubsetOf(realAfter), "The isolated handle cleanup removed a real installer cache folder.");
            foreach (string name in sandboxNames)
                Assert(realBefore.Contains(name) == realAfter.Contains(name), "The isolated handle cleanup changed the real installer cache folder " + name + ".");
        }
        finally
        {
            foreach (string link in links) if (Directory.Exists(link)) Directory.Delete(link);
            if (File.Exists(outsideFile)) File.SetAttributes(outsideFile, FileAttributes.Normal);
            if (Directory.Exists(sandbox))
            {
                foreach (string file in Directory.GetFiles(sandbox, "*", SearchOption.AllDirectories))
                    if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) == 0) File.SetAttributes(file, FileAttributes.Normal);
                Directory.Delete(sandbox, true);
            }
        }
    }
    [DllImport("kernel32.dll", EntryPoint="CreateFileW", CharSet=CharSet.Unicode, SetLastError=true)]
    private static extern Microsoft.Win32.SafeHandles.SafeFileHandle OpenForTest(string name, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", EntryPoint="DeviceIoControl", SetLastError=true)]
    private static extern bool ControlForTest(Microsoft.Win32.SafeHandles.SafeFileHandle handle, uint code, byte[] input, int inputSize, IntPtr output, int outputSize, out int returned, IntPtr overlapped);
    // 이미 있는 빈 폴더를 FILE_WRITE_ATTRIBUTES만 청한 핸들로 열어 정션(마운트 지점)으로 바꾼다. 붙잡힌 폴더에도 된다(공유 모드는 이 권한을 막지 않는다)
    private static bool TurnIntoJunctionForTest(string folder, string target, out int error)
    {
        using (var handle = OpenForTest(folder, 0x100, 7, IntPtr.Zero, 3, 0x02000000 | 0x00200000, IntPtr.Zero))
        {
            if (handle.IsInvalid) { error = Marshal.GetLastWin32Error(); return false; }
            byte[] substitute = Encoding.Unicode.GetBytes(@"\??\" + Path.GetFullPath(target));
            int pathBuffer = substitute.Length + 2 + 2;
            var buffer = new byte[16 + pathBuffer];
            BitConverter.GetBytes(0xA0000003u).CopyTo(buffer, 0);
            BitConverter.GetBytes((ushort)(8 + pathBuffer)).CopyTo(buffer, 4);
            BitConverter.GetBytes((ushort)substitute.Length).CopyTo(buffer, 10);
            BitConverter.GetBytes((ushort)(substitute.Length + 2)).CopyTo(buffer, 12);
            substitute.CopyTo(buffer, 16);
            int returned;
            bool made = ControlForTest(handle, 0x000900A4, buffer, buffer.Length, IntPtr.Zero, 0, out returned, IntPtr.Zero);
            error = made ? 0 : Marshal.GetLastWin32Error();
            return made;
        }
    }
    // r2 GA1 · GA3: 돌고 있거나 누가 연 setup.exe는 속성까지 그대로 두고, 지울 폴더로 붙잡은 폴더는 다른 핸들이 쓰기 · 삭제로 열지 못하며,
    // 붙잡은 직후 폴더가 정션으로 바뀌어도(FILE_WRITE_ATTRIBUTES 핸들로는 공유 모드와 상관없이 바꿀 수 있다) 자식의 실제 경로 대조에서 멈춰 바깥은 그대로다
    private static void CheckStaleCacheRunningAndRace()
    {
        HashSet<string> realBefore = InstallerCacheFolders();
        string sandbox = Path.Combine(Root, "stale-cache-running-" + Guid.NewGuid().ToString("N"));
        string cacheRoot = Path.Combine(sandbox, "Cache"), pendingRoot = Path.Combine(sandbox, "Pending");
        Directory.CreateDirectory(cacheRoot); Directory.CreateDirectory(pendingRoot);
        DateTime old = DateTime.UtcNow.AddDays(-3);
        TimeSpan day = TimeSpan.FromHours(24);
        var processes = new List<Process>();
        var links = new List<string>();
        FileStream openSetup = null;
        try
        {
            // 1) 실행 중인 setup.exe 둘(보통 · 읽기 전용+숨김)과 FileShare.Read로 열린 setup.exe 하나
            string ping = Path.Combine(Environment.SystemDirectory, "PING.EXE");
            Func<string, FileAttributes, string> runningSetup = (name, attributes) =>
            {
                string folder = Path.Combine(cacheRoot, name); Directory.CreateDirectory(folder);
                string exe = Path.Combine(folder, "setup.exe");
                File.Copy(ping, exe);
                File.SetLastWriteTimeUtc(exe, old);
                if (attributes != FileAttributes.Normal) File.SetAttributes(exe, attributes);
                processes.Add(Process.Start(new ProcessStartInfo(exe, "-n 600 127.0.0.1") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true }));
                return folder;
            };
            string running = runningSetup("old-running-setup", FileAttributes.Normal);
            string runningReadOnly = runningSetup("old-running-readonly-setup", FileAttributes.ReadOnly | FileAttributes.Hidden);
            string opened = Path.Combine(cacheRoot, "old-open-setup"); Directory.CreateDirectory(opened);
            File.WriteAllText(Path.Combine(opened, "setup.exe"), "open backend");
            File.SetLastWriteTimeUtc(Path.Combine(opened, "setup.exe"), old);
            openSetup = new FileStream(Path.Combine(opened, "setup.exe"), FileMode.Open, FileAccess.Read, FileShare.Read);
            Thread.Sleep(300);
            foreach (Process process in processes) Assert(!process.HasExited, "The running setup.exe stand-in exited early.");
            var guarded = new[] { running, runningReadOnly, opened };
            foreach (string folder in guarded) Directory.SetLastWriteTimeUtc(folder, old);
            var attributesBefore = guarded.ToDictionary(folder => folder, folder => File.GetAttributes(Path.Combine(folder, "setup.exe")));
            var sizeBefore = guarded.ToDictionary(folder => folder, folder => new FileInfo(Path.Combine(folder, "setup.exe")).Length);
            int removed = InstallerEngine.CleanupStaleCache(cacheRoot, pendingRoot, day);
            Assert(removed == 0, "Cleanup removed " + removed + " folders while their setup.exe was running or open.");
            foreach (string folder in guarded)
            {
                string exe = Path.Combine(folder, "setup.exe");
                Assert(Directory.Exists(folder) && File.Exists(exe), "Cleanup removed a running or open setup.exe: " + folder);
                Assert(File.GetAttributes(exe) == attributesBefore[folder], "Cleanup changed the attributes of a running or open setup.exe: " + folder + " " + attributesBefore[folder] + " -> " + File.GetAttributes(exe));
                Assert(new FileInfo(exe).Length == sizeBefore[folder], "Cleanup changed a running or open setup.exe: " + folder);
            }
            foreach (Process process in processes) Assert(!process.HasExited, "A running setup.exe stand-in stopped during cleanup.");
            // 끝나고 닫힌 뒤에는 묵은 단독 추출 폴더로 지운다(읽기 전용 · 숨김도)
            foreach (Process process in processes) { try { process.Kill(); } catch (Exception) { } process.WaitForExit(10000); }
            openSetup.Dispose(); openSetup = null;
            foreach (string folder in guarded) Directory.SetLastWriteTimeUtc(folder, old);
            removed = InstallerEngine.CleanupStaleCache(cacheRoot, pendingRoot, day);
            Assert(removed == 3 && guarded.All(folder => !Directory.Exists(folder)), "Cleanup removed " + removed + " of 3 stale setup folders after their setup.exe stopped.");

            // 2) 지울 폴더로 붙잡으면 다른 핸들이 쓰기(GENERIC_WRITE · FILE_WRITE_DATA)나 삭제로 열지 못한다
            string pinnedFolder = Path.Combine(cacheRoot, "pinned-share");
            Directory.CreateDirectory(pinnedFolder);
            using (InstallerEngine.PinCacheFolder(cacheRoot, Path.GetFileName(pinnedFolder)))
            {
                foreach (uint access in new uint[] { 0x40000000, 0x2, 0x10000 })
                    using (var other = OpenForTest(pinnedFolder, access, 7, IntPtr.Zero, 3, 0x02000000 | 0x00200000, IntPtr.Zero))
                    {
                        int error = other.IsInvalid ? Marshal.GetLastWin32Error() : 0;
                        Assert(other.IsInvalid && error == 32, "A pinned cache folder opened for access 0x" + access.ToString("x") + " (Win32 " + error + ").");
                    }
                // 붙잡은 채로 안에 만들고 지우는 일은 된다
                File.WriteAllText(Path.Combine(pinnedFolder, "inside.txt"), "x");
                File.Delete(Path.Combine(pinnedFolder, "inside.txt"));
            }
            Directory.Delete(pinnedFolder);

            // 3) 붙잡은 직후 폴더가 바깥을 가리키는 정션으로 바뀌는 경쟁: 바깥 파일은 지워지지도, 속성이 바뀌지도 않는다
            string outside = Path.Combine(sandbox, "outside"), outsideDeep = Path.Combine(sandbox, "outside-deep");
            Directory.CreateDirectory(outside); Directory.CreateDirectory(outsideDeep);
            string victim = Path.Combine(outside, "victim.exe"), deepVictim = Path.Combine(outsideDeep, "data.bin");
            File.WriteAllText(victim, "must survive"); File.WriteAllText(deepVictim, "must survive");
            File.SetLastWriteTimeUtc(victim, old); File.SetLastWriteTimeUtc(deepVictim, old);
            File.SetAttributes(victim, FileAttributes.ReadOnly); File.SetAttributes(deepVictim, FileAttributes.ReadOnly);
            string raceEmpty = Path.Combine(cacheRoot, "old-race-empty"); Directory.CreateDirectory(raceEmpty);
            string raceClosed = Path.Combine(cacheRoot, "old-race-closed");
            Directory.CreateDirectory(Path.Combine(raceClosed, "application", "zz-turns-into-link"));
            File.WriteAllText(Path.Combine(raceClosed, "stage.txt"), "installed");
            InstallerEngine.WriteJson(Path.Combine(raceClosed, "transaction.json"), new UpdateBackup {
                Directory = raceClosed, OriginalDirectory = Path.Combine(sandbox, "app"), State = "installed", Files = new List<BackupFile>(),
                Registry = new List<RegistrySnapshot>(), Shortcuts = new List<ShortcutSnapshot>(), OwnerProcessId = Int32.MaxValue - 7, OwnerStartTicks = 1 });
            Age(raceEmpty, old); Age(raceClosed, old);
            FileAttributes victimAttributes = File.GetAttributes(victim), deepAttributes = File.GetAttributes(deepVictim);
            var turned = new List<string>();
            var hookErrors = new List<string>();
            InstallerEngine.CachePinnedHookForTest = delegate(string folder)
            {
                string name = Path.GetFileName(folder);
                string target = String.Equals(name, "old-race-empty", StringComparison.OrdinalIgnoreCase) ? outside
                    : String.Equals(name, "zz-turns-into-link", StringComparison.OrdinalIgnoreCase) ? outsideDeep : null;
                if (target == null) return;
                int error;
                if (TurnIntoJunctionForTest(folder, target, out error)) { links.Add(folder); turned.Add(folder); }
                else hookErrors.Add(name + " Win32 " + error);
            };
            try { removed = InstallerEngine.CleanupStaleCache(cacheRoot, pendingRoot, day); }
            finally { InstallerEngine.CachePinnedHookForTest = null; }
            Assert(turned.Count == 2, "The race hook turned " + turned.Count + " pinned folders into junctions instead of 2: " + String.Join(", ", hookErrors));
            Assert(removed == 0, "Cleanup counted " + removed + " folders as removed although a pinned folder turned into a junction.");
            Assert(File.Exists(victim) && File.ReadAllText(victim) == "must survive" && File.GetAttributes(victim) == victimAttributes,
                "Cleanup deleted or changed a file behind a junction made after pinning: " + (File.Exists(victim) ? File.GetAttributes(victim).ToString() : "missing"));
            Assert(File.Exists(deepVictim) && File.ReadAllText(deepVictim) == "must survive" && File.GetAttributes(deepVictim) == deepAttributes,
                "Cleanup deleted or changed a file behind a nested junction made after pinning: " + (File.Exists(deepVictim) ? File.GetAttributes(deepVictim).ToString() : "missing"));
            Assert(File.Exists(Path.Combine(raceClosed, "transaction.json")), "A stopped cleanup removed the transaction journal.");

            HashSet<string> realAfter = InstallerCacheFolders();
            Assert(realBefore.IsSubsetOf(realAfter), "The isolated running-setup cleanup removed a real installer cache folder.");
        }
        finally
        {
            InstallerEngine.CachePinnedHookForTest = null;
            if (openSetup != null) openSetup.Dispose();
            foreach (Process process in processes) { try { if (!process.HasExited) process.Kill(); process.WaitForExit(10000); } catch (Exception) { } }
            foreach (string link in links)
                if (Directory.Exists(link) && (new DirectoryInfo(link).Attributes & FileAttributes.ReparsePoint) != 0) Directory.Delete(link);
            if (Directory.Exists(sandbox))
            {
                foreach (string file in Directory.GetFiles(sandbox, "*", SearchOption.AllDirectories))
                    if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) == 0) File.SetAttributes(file, FileAttributes.Normal);
                Directory.Delete(sandbox, true);
            }
        }
    }
    // r3 GA2: Cache 루트 아래의 폴더와 파일은 붙잡은 부모의 최종 경로 + 실제 이름과 대소문자까지 같아야 한다.
    // 대소문자를 가리는 폴더(Cache와 cache)에서 정션 너머의 다른 대소문자 경로가 통과하지 못하게, 대소문자만 다른 기대 경로도 거절한다
    private static void CheckStaleCacheCaseExact()
    {
        HashSet<string> realBefore = InstallerCacheFolders();
        string sandbox = Path.Combine(Root, "stale-cache-case-" + Guid.NewGuid().ToString("N"));
        string cacheRoot = Path.Combine(sandbox, "Cache"), pendingRoot = Path.Combine(sandbox, "Pending");
        Directory.CreateDirectory(cacheRoot); Directory.CreateDirectory(pendingRoot);
        try
        {
            string folder = Path.Combine(cacheRoot, "Case-Folder");
            Directory.CreateDirectory(folder);
            string file = Path.Combine(folder, "Data.bin");
            File.WriteAllText(file, "kept");
            // 루트 문자열의 대소문자 차이는 허용한다(호출자가 넘긴 C:\Users\... 표기)
            using (InstallerEngine.PinCacheFolder(cacheRoot.ToUpperInvariant(), "Case-Folder")) { }
            using (InstallerEngine.PinCacheFolder(cacheRoot.ToLowerInvariant(), "Case-Folder")) { }
            // 루트 아래 이름은 대소문자만 달라도 거절한다
            foreach (string spelling in new[] { "case-folder", "CASE-FOLDER", "Case-folder" })
            {
                Assert(Caught(delegate { InstallerEngine.PinCacheFolder(cacheRoot, spelling).Dispose(); }) is IOException,
                    "A cache folder was pinned under a differently cased name: " + spelling);
                Assert(Caught(delegate { InstallerEngine.DeletePinnedCacheFolder(cacheRoot, spelling); }) is IOException,
                    "A cache folder was deleted under a differently cased name: " + spelling);
                Assert(Directory.Exists(folder) && File.Exists(file), "A differently cased delete touched the cache folder.");
            }
            // 파일: 부모 최종 경로 + 실제 이름이면 통과, 이름이나 부모 폴더의 대소문자만 달라도 거절한다
            string folderFinal = Path.GetDirectoryName(InstallerEngine.CacheFinalPathForTest(file));
            Assert(Path.GetFileName(folderFinal) == "Case-Folder", "The kernel final path did not keep the folder's real name: " + folderFinal);
            InstallerEngine.CheckCacheFileForTest(file, Path.Combine(folderFinal, "Data.bin"));
            foreach (string expected in new[] { Path.Combine(folderFinal, "data.bin"), Path.Combine(folderFinal, "DATA.BIN"), Path.Combine(Path.Combine(cacheRoot, "case-folder"), "Data.bin") })
                Assert(Caught(delegate { InstallerEngine.CheckCacheFileForTest(file, expected); }) is IOException,
                    "A cache file passed a final path check that differs only in case: " + expected);
            // 정리 전체 경로도 루트 표기의 대소문자와 상관없이 실제 이름으로 대조해 묵은 폴더를 지운다
            string stale = Path.Combine(cacheRoot, "Old-Empty-Folder");
            Directory.CreateDirectory(stale);
            Age(folder, DateTime.UtcNow);
            Directory.SetLastWriteTimeUtc(stale, DateTime.UtcNow.AddDays(-3));
            int removed = InstallerEngine.CleanupStaleCache(cacheRoot.ToUpperInvariant(), pendingRoot, TimeSpan.FromHours(24));
            Assert(removed == 1 && !Directory.Exists(stale) && File.Exists(file), "Case-insensitive root cleanup removed " + removed + " folders instead of the one stale folder.");
            HashSet<string> realAfter = InstallerCacheFolders();
            Assert(realBefore.IsSubsetOf(realAfter), "The isolated case check removed a real installer cache folder.");
        }
        finally { if (Directory.Exists(sandbox)) Directory.Delete(sandbox, true); }
    }
    // r3 GA1: 읽기 전용 표시 없이 내용 쓰기(FILE_WRITE_DATA)만 ACL로 막힌 닫힌 거래의 백업 파일과 기록도 정리된다
    private static void CheckStaleCacheWriteDenied()
    {
        HashSet<string> realBefore = InstallerCacheFolders();
        string sandbox = Path.Combine(Root, "stale-cache-write-denied-" + Guid.NewGuid().ToString("N"));
        string cacheRoot = Path.Combine(sandbox, "Cache"), pendingRoot = Path.Combine(sandbox, "Pending");
        Directory.CreateDirectory(cacheRoot); Directory.CreateDirectory(pendingRoot);
        var user = WindowsIdentity.GetCurrent().User;
        var deny = new System.Security.AccessControl.FileSystemAccessRule(user,
            System.Security.AccessControl.FileSystemRights.WriteData, System.Security.AccessControl.AccessControlType.Deny);
        var denied = new List<string>();
        try
        {
            string closed = Path.Combine(cacheRoot, "old-write-denied-transaction");
            Directory.CreateDirectory(Path.Combine(closed, "application"));
            string backup = Path.Combine(closed, "application", "backup.bin");
            File.WriteAllText(backup, "backup");
            File.WriteAllText(Path.Combine(closed, "stage.txt"), "installed");
            string journal = Path.Combine(closed, "transaction.json");
            InstallerEngine.WriteJson(journal, new UpdateBackup {
                Directory = closed, OriginalDirectory = Path.Combine(sandbox, "app"), State = "installed", Files = new List<BackupFile>(),
                Registry = new List<RegistrySnapshot>(), Shortcuts = new List<ShortcutSnapshot>(), OwnerProcessId = Int32.MaxValue - 7, OwnerStartTicks = 1 });
            Age(closed, DateTime.UtcNow.AddDays(-3));
            foreach (string file in new[] { backup, journal })
            {
                var acl = File.GetAccessControl(file);
                acl.AddAccessRule(deny);
                File.SetAccessControl(file, acl);
                denied.Add(file);
                Assert((File.GetAttributes(file) & FileAttributes.ReadOnly) == 0, "The write-denied test file is marked read-only.");
                Exception write = Caught(delegate { using (new FileStream(file, FileMode.Open, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete)) { } });
                Assert(write is UnauthorizedAccessException, "The ACL did not deny content writes: " + (write == null ? "opened" : write.GetType().Name));
            }
            Directory.SetLastWriteTimeUtc(Path.Combine(closed, "application"), DateTime.UtcNow.AddDays(-3));
            Directory.SetLastWriteTimeUtc(closed, DateTime.UtcNow.AddDays(-3));
            int removed = InstallerEngine.CleanupStaleCache(cacheRoot, pendingRoot, TimeSpan.FromHours(24));
            Assert(removed == 1 && !Directory.Exists(closed), "Cleanup removed " + removed + " folders; a closed transaction with write-denied files " +
                (Directory.Exists(closed) ? "remains: " + String.Join(", ", Directory.GetFileSystemEntries(closed, "*", SearchOption.AllDirectories)) : "is gone") + ".");
            Assert(Directory.GetFileSystemEntries(cacheRoot).Length == 0, "Write-denied cleanup left entries in the sandbox cache.");
            HashSet<string> realAfter = InstallerCacheFolders();
            Assert(realBefore.IsSubsetOf(realAfter), "The isolated write-denied cleanup removed a real installer cache folder.");
        }
        finally
        {
            foreach (string file in denied)
                if (File.Exists(file)) { var acl = File.GetAccessControl(file); acl.RemoveAccessRule(deny); File.SetAccessControl(file, acl); }
            if (Directory.Exists(sandbox)) Directory.Delete(sandbox, true);
        }
    }
    [DllImport("kernel32.dll", EntryPoint="CreateSymbolicLinkW", CharSet=CharSet.Unicode, SetLastError=true)]
    [return: MarshalAs(UnmanagedType.I1)]
    private static extern bool CreateSymbolicLinkForTest(string link, string target, int flags);
    private static bool Same(string first, string second) { return string.Equals(Path.GetFullPath(first).TrimEnd('\\'), Path.GetFullPath(second).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase); }
    private static bool IsInside(string file, string parent) { return Path.GetFullPath(file).StartsWith(Path.GetFullPath(parent).TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase); }
    // The fixture app overwrites its receipt. The job also counts a short-lived duplicate launch or backend.
    [StructLayout(LayoutKind.Sequential)]
    private struct JobAccounting
    {
        public long UserTime, KernelTime, PeriodUserTime, PeriodKernelTime;
        public uint Faults, TotalProcesses, ActiveProcesses, TerminatedProcesses;
    }
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    private static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern bool AssignProcessToJobObject(Microsoft.Win32.SafeHandles.SafeFileHandle job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern bool QueryInformationJobObject(Microsoft.Win32.SafeHandles.SafeFileHandle job, int kind, out JobAccounting data, int bytes, IntPtr used);

    private static void CheckMissingFontAfterReady()
    {
        var start = new ProcessStartInfo(Assembly.GetExecutingAssembly().Location, "\"" + FixtureJson + "\" --missing-font-check") {
            UseShellExecute=false, CreateNoWindow=true, RedirectStandardError=true
        };
        using (var helper = Process.Start(start))
        {
            var diagnostics = new StringBuilder();
            helper.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs error) {
                if (error.Data != null) lock (diagnostics) {
                    diagnostics.AppendLine(error.Data);
                    Monitor.PulseAll(diagnostics);
                }
            };
            helper.BeginErrorReadLine();
            // The parameterless overload also waits for pipe EOF, which a descendant may retain.
            while (!helper.WaitForExit(Patience)) { }
            if (helper.ExitCode == 0) return;
            lock (diagnostics) {
                if (diagnostics.Length == 0) Monitor.Wait(diagnostics, 500);
                throw new InvalidOperationException("Missing-font integration check failed (exit " + helper.ExitCode + "). " + diagnostics);
            }
        }
    }

    private static void RunCountedMissingFontCheck()
    {
        string wrapper = (string)Fixture["autoMissingFont"], app = Path.Combine(Spec.InstallDirectory, Spec.ExecutableName);
        Assert(IsInside(wrapper, Root), "Missing-font wrapper escaped fixture root.");
        string nonce = Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N");
        string hold = Path.Combine(Root, "missing-font-" + nonce), stop = Path.Combine(hold, "stop");
        string launched = Path.Combine(Spec.InstallDirectory, "fixture-launched");
        string installerRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SYNK", "Installer");
        string recovery = Path.Combine(installerRoot, "Recovery", Spec.AppId + ".json");
        string handoff = Handoff.HandoffFile(Spec.AppId), arrival = Handoff.ArrivalFile(Spec.AppId);
        string pending = Path.Combine(installerRoot, "Pending", Spec.Guid + ".txt"), cache = Path.Combine(installerRoot, "Cache");
        var oldCaches = new HashSet<string>(Directory.GetDirectories(cache), StringComparer.OrdinalIgnoreCase);
        string executableHash = Hash(app), archiveHash = Hash(Path.Combine(Spec.InstallDirectory, "resources", "app.asar"));
        Assert(!File.Exists(recovery) && !File.Exists(pending), "Fixture has an outstanding recovery.");
        File.Delete(launched);
        using (var job = CreateJobObject(IntPtr.Zero, null))
        using (var parent = Process.Start(new ProcessStartInfo(app, "--hold \"" + hold + "\"") { UseShellExecute=false, CreateNoWindow=true }))
        {
            try
            {
                Assert(!job.IsInvalid, "Cannot count fixture processes in a job.");
                WaitFor(delegate { return File.Exists(Path.Combine(hold, "ready")); }, "Automatic parent did not become ready.");
                // The parent is outside this job. Every subsequent child inherits membership from
                // this one-test helper at creation, including children that exit before READY.
                using (var self = Process.GetCurrentProcess())
                    Assert(AssignProcessToJobObject(job, self.Handle), "Cannot count the installer from process creation.");
                Directory.CreateDirectory(Handoff.Folder);
                File.Delete(arrival);
                var note = new HandoffNote { SchemaVersion=1, Token=nonce, AppPid=parent.Id, Version="0.0.2",
                    Quiet=true, Visibility="hidden", X=-721, Y=143, Width=1234, Height=856, Maximized=true, Cut=0.5 };
                InstallerEngine.WriteJson(handoff, note);
                var start = new ProcessStartInfo(wrapper, "--auto-update --wait-pid=" + parent.Id + " --handoff-token=" + nonce)
                    { UseShellExecute=false, CreateNoWindow=true, RedirectStandardOutput=true };
                var clock = Stopwatch.StartNew();
                using (var child = Process.Start(start))
                {
                    try
                    {
                        var first = child.StandardOutput.ReadLineAsync().ContinueWith(line =>
                            new { Text = line.GetAwaiter().GetResult(), Ticks = clock.ElapsedTicks },
                            CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
                        int remaining = (int)Math.Max(0, 30000L - clock.ElapsedMilliseconds);
                        Assert(first.Wait(remaining) && first.Result.Ticks <= 30L * Stopwatch.Frequency && first.Result.Text == "SYNK_UPDATE_READY " + nonce,
                            "Missing-font installer did not acknowledge the live parent within 30 seconds.");
                        Task<string> rest = child.StandardOutput.ReadToEndAsync();
                        Assert(ShowRequest.Write(Spec.AppId, child.Id), "The fixture could not ask the active installer to show its hidden window.");
                        File.WriteAllText(stop, "normal parent exit after READY");
                        Assert(parent.WaitForExit(Patience) && parent.ExitCode == 0, "Parent did not exit normally after READY.");
                        Assert(child.WaitForExit(Patience), "Missing-font installer waited for user action.");
                        Assert(rest.Wait(Patience) && String.IsNullOrWhiteSpace(rest.Result), "Installer wrote another protocol line after READY.");
                        JobAccounting accounting = new JobAccounting();
                        WaitFor(delegate {
                            Assert(QueryInformationJobObject(job, 1, out accounting, Marshal.SizeOf(typeof(JobAccounting)), IntPtr.Zero), "Cannot read the fixture job process count.");
                            return accounting.ActiveProcesses == 1;
                        }, "Recovered app did not finish writing its launch receipt.");
                        Assert(accounting.TotalProcesses == 3, "Expected the test helper, installer and exactly one recovered app, with no backend process.");
                        Assert(File.ReadAllText(launched) == "--synk-update-recovery=" + nonce, "Wrong recovery launch or nonce.");
                        var restored = InstallerEngine.ReadJson<ArrivalNote>(arrival);
                        Assert(restored.Kind == "restored" && restored.Version == Spec.Version && restored.Visibility == "front" &&
                            restored.X == note.X && restored.Y == note.Y && restored.Width == note.Width && restored.Height == note.Height &&
                            restored.Maximized == note.Maximized && restored.Cut == note.Cut, "Hidden recovery ignored the show request or lost the original window position.");
                        var marker = InstallerEngine.ReadJson<RecoveryMarker>(recovery);
                        Assert(marker.Nonce == nonce && marker.Status == "unchanged" && marker.AppId == Spec.AppId && marker.FromVersion == Spec.Version && marker.ToVersion == "0.0.2" &&
                            marker.InstallerSHA256 == Hash(wrapper) && marker.ExecutableSHA256 == executableHash && marker.AsarSHA256 == archiveHash, "Recovery marker did not bind the original app and this installer.");
                        Engine(Spec).VerifyInstalled(); VerifyRegistrationAndShortcuts();
                        Assert(!File.Exists(Path.Combine(Spec.InstallDirectory, "update-only.txt")) && !File.Exists(pending) && !File.Exists(Handoff.MarkerFile(Spec.AppId)), "Update payload or transaction marker remained after failed UI startup.");
                        foreach (string created in Directory.GetDirectories(cache).Except(oldCaches, StringComparer.OrdinalIgnoreCase))
                        {
                            string journal = Path.Combine(created, "transaction.json");
                            if (File.Exists(journal)) Assert(!Same(InstallerEngine.ReadJson<UpdateBackup>(journal).OriginalDirectory, Spec.InstallDirectory), "UI failure began backing up the fixture.");
                        }
                    }
                    finally { if (!child.HasExited) { child.Kill(); child.WaitForExit(Patience); } }
                }
            }
            finally
            {
                if (!parent.HasExited) { Directory.CreateDirectory(hold); File.WriteAllText(stop, "fixture cleanup"); parent.WaitForExit(Patience); }
                File.Delete(recovery);
                File.Delete(handoff); File.Delete(arrival); ShowRequest.Clear(Spec.AppId);
            }
        }
    }

    private static string Hash(string file)
    {
        // Keep the test's independent digest. Buffer sequential reads so verifying the
        // release-sized wrapper after rollback does not issue 98,304 separate file reads.
        using (var hash = SHA256.Create())
        using (var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read,
            1024 * 1024, FileOptions.SequentialScan))
            return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
    }
    private static void AssertRollbackStages(bool automatic)
    {
        var expected = automatic
            ? new [] { InstallStage.WaitingForApp, InstallStage.BackingUp, InstallStage.Preparing, InstallStage.Installing, InstallStage.Stopping, InstallStage.Restoring }
            : new [] { InstallStage.BackingUp, InstallStage.Preparing, InstallStage.Installing, InstallStage.Stopping, InstallStage.Restoring };
        int previous = -1;
        foreach (var stage in expected)
        {
            int index = ProgressStages.IndexOf(stage);
            Assert(index > previous, "Rollback progress phase missing or out of order: " + stage);
            previous = index;
        }
    }
    private static void Assert(bool value, string message) { if (!value) throw new InvalidOperationException(message); }
    private static Exception Caught(Action action)
    {
        try { action(); } catch (Exception error) { return error; }
        throw new InvalidOperationException("Operation unexpectedly succeeded.");
    }
    // 해요체로 끝나는 문장(「~해 주세요」는 창 문장도 쓰므로 뺀다)
    private static bool Haeyo(string text) { return System.Text.RegularExpressions.Regex.IsMatch(text ?? "", @"(?<!세)요(?=[.!?]?(\s|$))"); }
    // Platform 새 창의 기록 칸에 옮길 값이 꼭 이것뿐이고, 엔진의 해요체 문장이 하나도 없다(0.4.96 검수 F4)
    private static void AssertRecord(string engineMessage, string[] expected)
    {
        List<string> values = FailureValues.Of(engineMessage);
        Assert(values.SequenceEqual(expected), "Record values «" + String.Join(" | ", values) + "» expected «" + String.Join(" | ", expected) + "» from: " + engineMessage);
        Assert(!values.Any(Haeyo), "Record copied an engine sentence: " + String.Join(" | ", values));
    }
    private static double ArrivalCut(string file)
    {
        var data = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(file));
        return Convert.ToDouble(data["cut"], System.Globalization.CultureInfo.InvariantCulture);
    }
    private static void ExpectFailure(Action action)
    {
        bool failed = false;
        try { action(); } catch (InvalidOperationException) { failed = true; } catch (IOException) { failed = true; } catch (ArgumentException) { failed = true; }
        Assert(failed, "Operation unexpectedly succeeded.");
    }
    private static void Check(string name, Action action)
    {
        // 검사마다 걸린 시간을 진행 파일에 적는다. 실행기가 시간 제한으로 이 시험을 끊어도 어디까지 왔는지 남는다
        var watch = Stopwatch.StartNew();
        int swallowedBefore; lock (SwallowedErrors) swallowedBefore = SwallowedErrors.Count;
        try { action(); Checks.Add(new { name = name, ok = true, ms = watch.ElapsedMilliseconds }); }
        catch (Exception error)
        {
            // 실패한 검사의 글에 그사이 제품이 삼킨 실패와, 설치본 실행 파일을 지금 쥔 프로세스를 붙인다(바쁜 PC의 실패를 다시 돌리지 않고 가르려고)
            string detail = "";
            lock (SwallowedErrors) if (SwallowedErrors.Count > swallowedBefore) detail += " | swallowed: " + String.Join(" || ", SwallowedErrors.Skip(swallowedBefore));
            if (Spec != null) detail += " | app holders: " + Holders(Path.Combine(Spec.InstallDirectory, Spec.ExecutableName), Path.Combine(Spec.InstallDirectory, "resources", "app.asar"));
            Checks.Add(new { name = name, ok = false, ms = watch.ElapsedMilliseconds, error = error.Message + detail });
            Progress(name, watch, "FAIL " + OneLine(error.Message) + detail);
            throw;
        }
        Progress(name, watch, "ok");
    }
    private static void Progress(string name, Stopwatch watch, string result)
    {
        try { File.AppendAllText(Path.Combine(Root, "test-progress.txt"), result + "\t" + watch.ElapsedMilliseconds + "ms\t" + name + Environment.NewLine); } catch (Exception) { }
    }
    private static void Note(string text)
    {
        try { File.AppendAllText(Path.Combine(Root, "test-progress.txt"), "note\t" + DateTime.UtcNow.ToString("HH:mm:ss.fff") + "\t" + text + Environment.NewLine); } catch (Exception) { }
    }
    private static string OneLine(string text) { return (text ?? "").Replace("\r", " ").Replace("\n", " "); }
    private static string LastSwallowed() { lock (SwallowedErrors) return SwallowedErrors.Count == 0 ? "(nothing swallowed)" : SwallowedErrors[SwallowedErrors.Count - 1]; }
    // 넘김 폴더와 단계 시각 폴더의 파일(쓰다 만 .partial 포함)
    private static string[] HandoffFiles()
    {
        var files = new List<string>();
        foreach (string folder in new[] { Handoff.Folder, Path.GetDirectoryName(Handoff.TimingFile("im.synk.signal.fixture.any")) })
            try { if (Directory.Exists(folder)) files.AddRange(Directory.GetFiles(folder)); } catch (Exception) { }
        return files.ToArray();
    }
    [StructLayout(LayoutKind.Sequential)] private struct RmUniqueProcess { public int ProcessId; public System.Runtime.InteropServices.ComTypes.FILETIME StartTime; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct RmProcessInfo { public RmUniqueProcess Process; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string AppName; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string ServiceShortName; public int ApplicationType; public uint AppStatus; public uint SessionId; [MarshalAs(UnmanagedType.Bool)] public bool Restartable; }
    [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] private static extern int RmStartSession(out uint session, int flags, StringBuilder key);
    [DllImport("rstrtmgr.dll")] private static extern int RmEndSession(uint session);
    [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] private static extern int RmRegisterResources(uint session, uint files, string[] names, uint applications, IntPtr unique, uint services, string[] serviceNames);
    [DllImport("rstrtmgr.dll")] private static extern int RmGetList(uint session, out uint needed, ref uint count, [In, Out] RmProcessInfo[] info, ref uint reasons);
    // 파일을 지금 연 프로세스(이 시험 프로세스는 뺀다). Restart Manager로 묻고, 묻지 못하면 그 까닭을 돌려준다
    private static string Holders(params string[] files)
    {
        try
        {
            string[] existing = files.Where(File.Exists).ToArray();
            if (existing.Length == 0) return "(no files)";
            uint session; if (RmStartSession(out session, 0, new StringBuilder(64)) != 0) return "(restart manager unavailable)";
            try
            {
                if (RmRegisterResources(session, (uint)existing.Length, existing, 0, IntPtr.Zero, 0, null) != 0) return "(restart manager refused the files)";
                uint needed, count = 0, reasons = 0; RmProcessInfo[] info = new RmProcessInfo[0];
                int code = RmGetList(session, out needed, ref count, null, ref reasons);
                if (code == 234) { info = new RmProcessInfo[needed]; count = needed; code = RmGetList(session, out needed, ref count, info, ref reasons); }
                if (code != 0) return "(restart manager list " + code + ")";
                int self = Process.GetCurrentProcess().Id;
                var names = info.Take((int)count).Where(item => item.Process.ProcessId != self).Select(item => item.AppName + "#" + item.Process.ProcessId).ToArray();
                return names.Length == 0 ? "(none now)" : String.Join(", ", names);
            }
            finally { RmEndSession(session); }
        }
        catch (Exception error) { return "(holders unknown: " + error.GetType().Name + ")"; }
    }
    private static void WaitFor(Func<bool> ready, string error, int timeout = Patience)
    {
        var watch = Stopwatch.StartNew();
        while (!ready()) { Assert(watch.ElapsedMilliseconds < timeout, error); Thread.Sleep(40); }
    }
    private static int RunRecovery()
    {
        var start = new ProcessStartInfo((string)Fixture["autoSuccess"], "--recover") {
            UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true
        };
        using (var process = Process.Start(start))
        {
            Assert(process.WaitForExit(Patience), "Recovery command did not finish.");
            Assert(process.StandardOutput.ReadToEnd().Trim().Length > 0, "Recovery gave no result.");
            return process.ExitCode;
        }
    }
    private static int Run(string executable, string arguments)
    {
        using (var process = Process.Start(new ProcessStartInfo(executable, arguments) { UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden }))
        {
            Assert(process.WaitForExit(90000), "Fixture backend timed out; it was not forcibly stopped.");
            return process.ExitCode;
        }
    }
    private static string ShortcutTarget(string file)
    {
        Assert(File.Exists(file), "Expected fixture shortcut missing: " + file);
        object shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        object shortcut = null;
        try
        {
            shortcut = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { file });
            return (string)shortcut.GetType().InvokeMember("TargetPath", BindingFlags.GetProperty, null, shortcut, null);
        }
        finally { if (shortcut != null) Marshal.FinalReleaseComObject(shortcut); Marshal.FinalReleaseComObject(shell); }
    }
    private static void VerifyRegistrationAndShortcuts()
    {
        using (var hive = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Registry64))
        using (var install = hive.OpenSubKey(InstallKey()))
        using (var uninstall = hive.OpenSubKey(UninstallKey()))
        {
            Assert(install != null && uninstall != null, "Fixture registration missing.");
            Assert(Same((string)install.GetValue("InstallLocation"), Spec.InstallDirectory), "Registered install location differs.");
            Assert((string)uninstall.GetValue("DisplayVersion") == Spec.Version, "Registered version differs.");
            Assert(((string)uninstall.GetValue("UninstallString")).Contains(Spec.InstallDirectory), "Uninstaller points outside the fixture.");
        }
        var executable = Path.Combine(Spec.InstallDirectory, Spec.ExecutableName);
        Assert(Same(ShortcutTarget(StartMenuShortcut()), executable), "Start menu shortcut target differs.");
        Assert(Same(ShortcutTarget(DesktopShortcut()), executable), "Desktop shortcut target differs.");
    }
    private static string SnapshotProductionRegistration()
    {
        var result = new SortedDictionary<string, string>();
        foreach (var scope in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
        foreach (var view in new[] { RegistryView.Registry32, RegistryView.Registry64 })
        using (var hive = RegistryKey.OpenBaseKey(scope, view))
        using (var parent = hive.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall"))
        {
            if (parent == null) continue;
            foreach (var name in parent.GetSubKeyNames())
            using (var key = parent.OpenSubKey(name))
            {
                var displayName = key == null ? null : key.GetValue("DisplayName") as string;
                if (displayName == null || !(displayName == "SYNK Platform Preview" || displayName.StartsWith("SYNK Platform Preview ", StringComparison.Ordinal))) continue;
                foreach (var property in new[] { "DisplayName", "DisplayVersion", "InstallLocation", "UninstallString", "QuietUninstallString" })
                    result[scope + ":" + view + ":" + name + ":" + property] = Convert.ToString(key.GetValue(property));
            }
        }
        ProductionRegistryFields = result.Count;
        return Json.Serialize(result);
    }
    private static void WriteReport(bool ok, string error)
    {
        if (Root == null || !Directory.Exists(Root)) return;
        File.WriteAllText(Path.Combine(Root, "test-results.json"), Json.Serialize(new { ok = ok, checkedAt = DateTime.UtcNow.ToString("o"), checks = Checks, readySamples = ReadySamples, error = error, realPlatformInstallationAttempted = false, productionRegistryFields = ProductionRegistryFields, installWorkerApartment = "MTA" }));
    }
}
