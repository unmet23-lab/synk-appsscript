using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shell;
using Synk.SignalInstaller;

// 설치 창을 상태별로 1·1.5·2배 PNG로 찍고, 글꼴 대체·닫기 막기·설치/열기 이벤트를 확인한다(10-12 도구를 signal.2 창에 맞춤).
// 진행·실패 글은 설치 엔진이 실제로 띄우는 글을 그대로 쓴다(10-22 해요체 글에 맞춤 — 엔진 글을 바꾸면 여기도 바꾼다).
// 셋째 인자로 제품(platform·world·messenger, 기본 platform)을 고른다. 파일은 ui-<제품>-<상태>-<배율>.png.
// 사용법은 ../README.md 「Check the window」.
internal static class SignalUiCheck
{
    const double W = 760, H = 512;
    const string ExistingPendingMessage = "지난번 설치를 되돌렸는지 아직 확인하지 못했어요. 다시 설치하지 말고 SYNK에 알려 주세요.\n되돌리기 안내: ";
    const string NewPendingFailureMessage = "이번 설치의 복구 표시를 저장하지 못했어요. 다시 설치하지 말고 아래 폴더를 그대로 둔 채 SYNK에 알려 주세요.\n되돌릴 원본: ";
    const string ExampleBackup = @"C:\Users\example\AppData\Local\SYNK\Installer\Cache\example";
    const string ExamplePending = @"C:\Users\example\AppData\Local\SYNK\Installer\Pending\example.txt";

    [STAThread]
    private static int Main(string[] args)
    {
        try {
            string fonts = Path.GetFullPath(args[0]);
            string output = Path.GetFullPath(args[1]);
            Directory.CreateDirectory(output);
            Application app = new Application();
            SignalProduct product = SignalProduct.ById(args.Length > 2 ? args[2] : "platform");
            // Platform은 검정 구 새 창이다(검정 구 1-가 ③). WORLD와 Workspace는 아래 지금 창 그대로 검사한다
            if (product.Id == "platform") return PlatformCheck(fonts, output, product);
            string version = "0.4.11";
            string folder = product.Id == "world" ? "SYNKWorldPreview" : product.Id == "messenger" ? "SYNKMessengerPreview" : "SYNKPlatformPreview";
            SignalWindow window = new SignalWindow(fonts, version, product);
            CheckAutomaticSignalStart(fonts, version, product, folder);
            window.SetInstallLocation(@"C:\Users\Example\AppData\Local\Programs\" + folder, (product.Id == "platform" ? 3L : 1L) * 1024 * 1024 * 1024);
            FrameworkElement surface = (FrameworkElement)window.Content;
            HashSet<string> renderedFonts = new HashSet<string>();
            const BindingFlags windowFields = BindingFlags.NonPublic | BindingFlags.Instance;
            var errorCard = (FrameworkElement)typeof(SignalWindow).GetField("failureBlock", windowFields).GetValue(window);
            var cardMessage = (TextBlock)typeof(SignalWindow).GetField("failureText", windowFields).GetValue(window);
            Action<string> render = delegate(string state) {
                surface.Measure(new Size(W, H));
                surface.Arrange(new Rect(0, 0, W, H));
                surface.UpdateLayout();
                foreach (double scale in new double[] { 1, 1.5, 2 }) {
                    SetPreviewDpi(window, surface, scale);
                    surface.Measure(new Size(W, H)); surface.Arrange(new Rect(0, 0, W, H)); surface.UpdateLayout();
                    RenderTargetBitmap bitmap = new RenderTargetBitmap((int)(W * scale), (int)(H * scale), 96 * scale, 96 * scale, PixelFormats.Pbgra32);
                    bitmap.Render(surface);
                    if (errorCard.Visibility == Visibility.Visible) CheckRecoveryWords(cardMessage, state + " at " + scale);
                    PngBitmapEncoder encoder = new PngBitmapEncoder();
                    encoder.Frames.Add(BitmapFrame.Create(bitmap));
                    string path = Path.Combine(output, "ui-" + product.Id + "-" + state + "-" + (int)(scale * 100) + ".png");
                    using (FileStream file = File.Create(path)) encoder.Save(file);
                }
                CollectFonts(surface, renderedFonts);
                Console.WriteLine("PASS: " + state);
            };
            FieldInfo started = typeof(SignalWindow).GetField("stepStarted", BindingFlags.NonPublic | BindingFlags.Instance);
            MethodInfo meter = typeof(SignalWindow).GetMethod("UpdateMeter", BindingFlags.NonPublic | BindingFlags.Instance);
            window.SetReady(); render("ready");
            window.SetInstalled(true); render("reinstall");
            window.SetInstalled(false);
            window.ShowProgress(new InstallProgress(InstallStage.Preparing, "설치를 준비해요", "설치할 수 있는지 확인해요.", null)); render("prepare");
            CheckButtons(surface, false);
            window.ShowProgress(new InstallProgress(InstallStage.Preparing, "설치를 준비해요", "설치 파일을 준비하고 있어요.", 64)); render("prepare-64");
            window.ShowProgress(new InstallProgress(InstallStage.Installing, product.ShortName + "를 설치해요", "잠시만 기다려 주세요. 설치하는 동안에는 창을 닫을 수 없어요.", null));
            started.SetValue(window, DateTime.UtcNow.AddSeconds(-42)); meter.Invoke(window, null); render("install-42s");
            window.ShowProgress(new InstallProgress(InstallStage.Verifying, "설치를 확인해요", product.ShortName + "를 열기 전에 설치된 파일을 확인해요.", 80)); render("verify-80");
            CheckButtons(surface, false);
            window.ShowComplete(); render("complete");
            CheckButtons(surface, true);
            window.ShowFailure(product.ShortName + "가 켜져 있어요.\n작업을 저장하고 " + product.ShortName + "를 닫은 뒤 다시 설치해 주세요."); render("failure");
            CheckButtons(surface, true);
            window.ShowFailure("설치된 파일을 확인하지 못했어요: resources/app.asar. 다시 설치해 주세요. 설치 파일이 손상됐을 수 있으니 synk.im에서 다시 받은 뒤 열어 주세요. (코드 2)"); render("failure-long");
            window.ShowFailure("설치 제한 시간(10분)을 넘겼어요. 설치를 멈췄어요.\n이전 앱 파일·설치 등록·바로가기를 되돌렸어요. 계정과 앱 기록은 그대로예요. 다시 해 보거나 닫아도 돼요."); render("timeout-restored");
            if(FindButton(surface,"다시 시도")==null||FindButton(surface,"닫기")==null)throw new Exception("Timeout retry/close missing");
            window.ShowFailure("설치가 끝나지 않았어요. 앱 파일이 일부 바뀌었을 수 있어 다시 설치하지 못하게 막았어요. 계정과 앱 기록은 그대로예요.\n되돌릴 원본: C:\\Users\\example\\AppData\\Local\\SYNK\\Installer\\Cache\\example\nSYNK에 이 내용을 알려 주세요.",false); render("timeout-recovery-required");
            if(FindButton(surface,"다시 시도")!=null)throw new Exception("Unsafe recovery exposed retry");
            window.ShowProgress(new InstallProgress(InstallStage.Restoring,"이전 버전으로 되돌려요","앱 파일과 설치 정보를 되돌려요.",null));render("restoring");
            window.ShowAutomaticFailure("설치된 앱과 업데이트 버전이 맞지 않아요.",true);render("automatic-failure");
            if(FindButton(surface,"다시 시도")!=null)throw new Exception("Automatic failure exposed retry");
            window.ShowAutomaticFailure("설치가 끝나지 않았어요. 앱 파일이 일부 바뀌었을 수 있어 다시 설치하지 못하게 막았어요. 계정과 앱 기록은 그대로예요.\n되돌릴 원본: C:\\Users\\example\\AppData\\Local\\SYNK\\Installer\\Cache\\example\nSYNK에 이 내용을 알려 주세요.",false);render("automatic-recovery-required");
            if(FindButton(surface,"다시 시도")!=null)throw new Exception("Automatic recovery exposed retry");
            window.ShowAutomaticFailure(ExistingPendingMessage + ExamplePending, false); render("auto-blocked");
            window.ShowAutomaticFailure(NewPendingFailureMessage + ExampleBackup, false); render("auto-pending-write");
            if ((string)cardMessage.ToolTip != NewPendingFailureMessage + ExampleBackup ||
                AutomationProperties.GetName(cardMessage) != NewPendingFailureMessage + ExampleBackup)
                throw new Exception("The recovery card changed the original path or accessible message");
            string restored = "업데이트를 마치지 못해 이전 버전으로 두었어요. 앱을 다시 열어 주세요.\n이번 업데이트의 복구 표시를 저장하지 못해 앱 파일을 바꾸지 않았어요.";
            window.ShowAutomaticFailure(restored, true); render("auto-pending-write-restored");
            var explanation = (TextBlock)typeof(SignalWindow).GetField("description", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(window);
            if (!explanation.Text.Contains("지금 쓰던 앱은 그대로") || (string)cardMessage.ToolTip != restored || FindButton(surface, "다시 시도") != null)
                throw new Exception("A verified unchanged app was shown with unresolved recovery guidance");
            string networkPath = @"\\example\복구 기록\부서 폴더\설치 전 백업";
            string spacedPath = @"C:\Users\예시 사용자\AppData\Local\SYNK\설치 전 백업";
            string pathsMessage = "앱 파일을 바꾸지 않았어요. 앱을 다시 열어 주세요.\r\n되돌릴 원본: " + networkPath + "\r\n되돌리기 안내: " + spacedPath;
            window.ShowFailure(pathsMessage, false); render("recovery-path-spaces");
            if (!cardMessage.Text.Contains(networkPath) || !cardMessage.Text.Contains(spacedPath) || (string)cardMessage.ToolTip != pathsMessage)
                throw new Exception("A displayed Windows path or its accessible original changed during wrapping");
            window.SetInstalled(true);
            window.SetReady();
            int installed = 0, launched = 0;
            window.InstallRequested += delegate { installed++; };
            window.LaunchRequested += delegate { launched++; };
            FindButton(surface, "다시 설치하기").RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            if (installed != 1) throw new Exception("InstallRequested event not emitted");
            CheckButtons(surface, false);
            window.ShowComplete();
            FindButton(surface, product.LaunchLabel).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            if (launched != 1) throw new Exception("LaunchRequested event not emitted");
            window.SetReady();
            Console.WriteLine("PASS: install/launch event dispatch and installation close-button guard");
            // 점은 엔진 단계로만 고른다 — 제목 글이 달라도 같은 점, 되돌리기는 지금 점을 두고 엔진 글을 그대로.
            FieldInfo stepField = typeof(SignalWindow).GetField("step", BindingFlags.NonPublic | BindingFlags.Instance);
            FieldInfo titleField = typeof(SignalWindow).GetField("statusTitle", BindingFlags.NonPublic | BindingFlags.Instance);
            FieldInfo detailField = typeof(SignalWindow).GetField("detail", BindingFlags.NonPublic | BindingFlags.Instance);
            Func<string> shownTitle = delegate { return (string)titleField.FieldType.GetProperty("Text").GetValue(titleField.GetValue(window), null); };
            window.ShowProgress(new InstallProgress(InstallStage.Verifying, "다른 글로 바꾼 확인 제목", "다른 설명", 10));
            if ((int)stepField.GetValue(window) != 3 || shownTitle() != "설치된 파일을 확인하고 있어요") throw new Exception("Verifying stage did not select step 3 independent of title");
            window.ShowProgress(new InstallProgress(InstallStage.Restoring, "이전 버전으로 되돌려요", "앱 파일과 설치 정보를 되돌려요.", null));
            if ((int)stepField.GetValue(window) != 3 || shownTitle() != "이전 버전으로 되돌려요" || ((TextBlock)detailField.GetValue(window)).Text != "앱 파일과 설치 정보를 되돌려요.") throw new Exception("Restoring stage must keep the current step and show engine copy");
            window.ShowProgress(new InstallProgress(InstallStage.Installing, "설치를 준비해요", "제목이 준비여도 단계는 설치", null));
            if ((int)stepField.GetValue(window) != 2 || shownTitle() != "앱 파일을 넣고 있어요") throw new Exception("Installing stage must not be inferred from title text");
            Console.WriteLine("PASS: progress steps follow engine stage, not display copy");
            foreach (string font in renderedFonts) Console.WriteLine("RENDERED FONT: " + font);
            app.Shutdown();
            return 0;
        } catch (Exception error) {
            Console.Error.WriteLine(error.ToString());
            return 1;
        }
    }

    static void CheckAutomaticSignalStart(string fonts, string version, SignalProduct product, string folder)
    {
        SignalWindow auto = new SignalWindow(fonts, version, product, true);
        var surface = (FrameworkElement)auto.Content;
        BindingFlags flags = BindingFlags.NonPublic | BindingFlags.Instance;
        Func<string, object> field = name => typeof(SignalWindow).GetField(name, flags).GetValue(auto);
        string location = @"C:\QA\" + folder;
        auto.SetInstallLocation(location, 1024L * 1024 * 1024);
        CheckButtons(surface, false);
        if (auto.IsVisible || ((FrameworkElement)field("progressBlock")).Visibility != Visibility.Visible ||
            ((FrameworkElement)field("infoBlock")).Visibility != Visibility.Collapsed ||
            ((TrackedText[])field("readoutValues"))[1].Text.Length != 0)
            throw new Exception("Automatic start showed the window or initialized the manual disk-space readout.");
        UIElement status = (UIElement)field("statusTitle");
        var peer = System.Windows.Automation.Peers.UIElementAutomationPeer.CreatePeerForElement(status);
        if (peer == null || peer.GetName() != "자동 업데이트를 준비해요" || ((TextBlock)field("detail")).Text != "설치된 앱을 확인해요.")
            throw new Exception("Automatic preparation lost its status or screen-reader name.");
        auto.ShowComplete();
        var path = (TextBlock)field("locationText");
        if (path.Text != location || (string)path.ToolTip != location)
            throw new Exception("Completion lost the location provided while the update was running.");
        auto.Close();
        Console.WriteLine("PASS: automatic window starts in its accessible progress state and preserves its installation location");
    }

    // ── Platform 새 창(OrbWindow): 5절 설치기 표의 장면을 100%, 150%, 200%에서 그린다 ──
    // RenderTargetBitmap은 GPU 효과를 찍지 못하므로 구는 같은 셈의 CPU 판으로 그린다(OrbStage.ForceCpu). 창은 화면에 띄우지 않는다.
    const double PW = 1440, PH = 940;
    private static int PlatformCheck(string fonts, string output, SignalProduct product)
    {
        OrbStage.ForceCpu = true;
        int installs = 0, launches = 0;
        Func<OrbWindow> make = delegate {
            OrbWindow made = new OrbWindow(fonts, "0.4.96", product);
            made.Width = PW; made.Height = PH;
            made.InstallRequested += delegate { installs++; };
            made.LaunchRequested += delegate { launches++; };
            return made;
        };
        HashSet<string> renderedFonts = new HashSet<string>();
        Action<OrbWindow, string> render = delegate(OrbWindow window, string state) {
            FrameworkElement surface = (FrameworkElement)window.Content;
            window.Settle();
            // 창의 글은 모두 「~습니다」다. 기록 칸에도 엔진의 해요체 문장이 붙지 않는다(0.4.96 검수 F4)
            if (Haeyo(window.SayText + "\n" + window.ThenText + "\n" + Detail(window))) throw new Exception(state + " mixes the engine's haeyo sentences into the window: " + Detail(window).Replace("\n", " | "));
            foreach (double scale in new double[] { 1, 1.5, 2 }) {
                SetPreviewDpi(window, surface, scale);
                surface.Measure(new Size(PW, PH)); surface.Arrange(new Rect(0, 0, PW, PH)); surface.UpdateLayout();
                window.Relayout(); window.Settle();
                window.Orb.CpuScale = scale; window.Orb.RenderCpuNow();
                surface.UpdateLayout();
                RenderTargetBitmap bitmap = new RenderTargetBitmap((int)(PW * scale), (int)(PH * scale), 96 * scale, 96 * scale, PixelFormats.Pbgra32);
                bitmap.Render(surface);
                if (state == "auto-pending-conflict-long") {
                    var box = (ScrollViewer)typeof(OrbWindow).GetField("detailBox", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(window);
                    var text = (TextBlock)box.Content;
                    double bottom = VisualTreeHelper.GetDrawing(text).Bounds.Bottom;
                    if (text.ActualHeight < 5 * text.LineHeight - 1 || box.ScrollableHeight > 1 || bottom > box.ViewportHeight + 1)
                        throw new Exception("Five-line GUID paths must fit at " + scale + " DPI scale: " + text.ActualHeight + "/" + box.ViewportHeight);
                }
                PngBitmapEncoder encoder = new PngBitmapEncoder();
                encoder.Frames.Add(BitmapFrame.Create(bitmap));
                using (FileStream file = File.Create(Path.Combine(output, "ui-platform-" + state + "-" + (int)(scale * 100) + ".png"))) encoder.Save(file);
            }
            CollectPlatformFonts(surface, renderedFonts);
            Console.WriteLine("PASS: " + state + " · " + window.SayText + " / " + window.ThenText + " · " + window.Orb.Describe());
        };
        MethodInfo click = typeof(ButtonBase).GetMethod("OnClick", BindingFlags.NonPublic | BindingFlags.Instance);
        Action<OrbWindow, string> press = delegate(OrbWindow window, string name) {
            Button button = FindButton((DependencyObject)window.Content, name);
            if (button == null || button.Visibility != Visibility.Visible) throw new Exception("Button missing: " + name + " in " + window.SceneName);
            click.Invoke(button, null);
        };
        Action<OrbWindow, string, bool> closable = delegate(OrbWindow window, string state, bool expected) {
            Button close = FindButton((DependencyObject)window.Content, "창 닫기");
            if (close == null || close.IsEnabled != expected) throw new Exception("Unexpected window close state in " + state);
        };

        // ── 0.4.96 검수가 0.4.97로 넘긴 지적(A1, A2, B3, B4, B5, F4). 고치기 전 판에서 어느 것이 떨어지는지 하나씩 보이도록 모두 돌린 뒤 모아서 알린다.
        // 고치기 전 판에도 컴파일되게 공개 API와 반사(reflection)만 쓴다 ──
        List<string> failures = new List<string>();
        Action<string, Action> expect = delegate(string name, Action body) {
            try { body(); Console.WriteLine("PASS: " + name); }
            catch (Exception error) { Exception cause = error is TargetInvocationException && error.InnerException != null ? error.InnerException : error; failures.Add(name); Console.WriteLine("FAIL: " + name + " · " + cause.Message); }
        };
        BindingFlags hidden = BindingFlags.NonPublic | BindingFlags.Instance;
        // F4: 기록 칸은 창의 문장(「~습니다」)과 알릴 곳, 엔진 글의 값만 보인다. 엔진의 해요체 문장은 옮기지 않는다
        string cachePath = ExampleBackup, pendingPath = ExamplePending;
        string unresolved = "설치가 끝나지 않았어요. 앱 파일이 일부 바뀌었을 수 있어 다시 설치하지 못하게 막았어요. 계정과 앱 기록은 그대로예요.\n되돌릴 원본: " + cachePath + "\nSYNK에 이 내용을 알려 주세요.\n설치 제한 시간(10분)을 넘겼어요. 설치가 끝났는지 확인하지 못했어요.";
        string pendingText = ExistingPendingMessage + pendingPath;
        Action<OrbWindow, string, string[]> record = delegate(OrbWindow window, string state, string[] lines) {
            string text = Detail(window);
            if (Haeyo(window.SayText + "\n" + window.ThenText + "\n" + text)) throw new Exception(state + " shows an engine sentence: " + window.SayText + " / " + window.ThenText + " / " + text.Replace("\n", " | "));
            string expected = String.Join(Environment.NewLine, lines);
            if (text != expected) throw new Exception(state + " record: «" + text.Replace(Environment.NewLine, " | ") + "» expected «" + expected.Replace(Environment.NewLine, " | ") + "»");
        };
        expect("a curtain waits for the first software bitmap to finish a render pass", delegate {
            OrbStage stage = make().Orb;
            int notices = 0;
            MethodInfo afterContent = typeof(OrbStage).GetMethod("AfterContentRendered", hidden);
            MethodInfo renderTick = typeof(OrbStage).GetMethod("CheckPresentedFrame", hidden);
            Action subscribe = delegate { afterContent.Invoke(stage, new object[] { new Action(delegate { notices++; }) }); };
            Action<int> tick = delegate(int time) { renderTick.Invoke(stage, new object[] { TimeSpan.FromMilliseconds(time) }); };
            subscribe();
            tick(1); tick(2);
            if (notices != 0) throw new Exception("Empty software surface released the curtain");
            stage.RenderCpuNow();
            tick(3); tick(3);
            if (notices != 0) throw new Exception("A render callback before the bitmap was composed released the curtain");
            tick(4);
            if (notices != 1) throw new Exception("The first composed bitmap did not release the curtain");
            subscribe();
            if (notices != 2) throw new Exception("A previously presented frame was lost");

            stage = make().Orb;
            typeof(OrbStage).GetField("gpu", hidden).SetValue(stage, true);
            subscribe();
            if (notices != 3) throw new Exception("GPU content was made to wait for a software frame");
        });
        expect("F4 manual recovery-required record", delegate {
            OrbWindow f = make(); f.ShowInstallFailure(new InstallFailure(unresolved, false, false));
            record(f, "recovery-required", new[] { "앱 파일이 어떤 상태인지 확인하지 못했습니다. 알릴 곳: " + OrbWindow.Contact, "되돌릴 원본: " + cachePath });
        });
        expect("F4 manual install meets an earlier unfinished install", delegate {
            OrbWindow f = make(); f.ShowInstallFailure(FailureKind.Tag(new InstallFailure(pendingText + "\nInternal engine exception", false, true), "pending"));
            if (f.SayText != "지난번 설치를 되돌렸는지 확인하지 못했습니다.") throw new Exception("say: " + f.SayText);
            record(f, "pending", new[] { "알릴 곳: " + OrbWindow.Contact, "되돌리기 안내: " + pendingPath });
        });
        expect("F4 automatic recovery-required record", delegate {
            OrbWindow f = make(); f.BeginAutomatic(); f.ShowAutomaticResult(new AutomaticUpdateResult { Message = unresolved });
            record(f, "auto-recovery-required", new[] { "앱 파일이 어떤 상태인지 확인하지 못했습니다. 알릴 곳: " + OrbWindow.Contact, "되돌릴 원본: " + cachePath });
        });
        expect("F4 blocked automatic update record", delegate {
            OrbWindow f = make(); f.BeginAutomatic(); f.ShowBlocked(FailureKind.Tag(new InstallFailure(pendingText, false, true), "pending"));
            record(f, "auto-blocked", new[] { "알릴 곳: " + OrbWindow.Contact, "되돌리기 안내: " + pendingPath });
        });
        expect("manual and automatic Pending creation failures keep only the backup path", delegate {
            string message = NewPendingFailureMessage + cachePath + "\nInternal engine exception";
            OrbWindow f = make();
            Action<string> verify = delegate(string title) {
                if (f.SayText != title || !f.ThenText.Contains("폴더를 그대로"))
                    throw new Exception("Missing marker creation guidance: " + f.SayText + " / " + f.ThenText);
                Button retry = FindButton((DependencyObject)f.Content, "다시 시도");
                if (retry != null && retry.Visibility == Visibility.Visible) throw new Exception("Unsafe failure exposed retry");
                record(f, "pending-write", new[] { "알릴 곳: " + OrbWindow.Contact, "되돌릴 원본: " + cachePath });
            };
            f.ShowInstallFailure(FailureKind.Tag(new InstallFailure(message, false, true), "pending-write"));
            verify("이번 설치의 복구 표시를 저장하지 못했습니다.");
            f.BeginAutomatic();
            var result = new AutomaticUpdateResult { Message = message };
            typeof(AutomaticUpdateResult).GetField("FailureKind").SetValue(result, "pending-write");
            f.ShowAutomaticResult(result);
            verify("이번 설치의 복구 표시를 저장하지 못했습니다.");
            result.Restored = result.Relaunched = true;
            f.ShowAutomaticResult(result);
            if (!f.SayText.Contains("복구 표시") || f.ThenText != "쓰던 앱을 다시 열었습니다.") throw new Exception("Verified unchanged app was shown as blocked");
            record(f, "unchanged after pending-write", new string[0]);
            result.Restored = result.Relaunched = false;
            f.ShowInstallFailure(FailureKind.Tag(new InstallFailure(message, false, true), "pending-sync"));
            verify("복구 표시를 저장했는지 확인하지 못했습니다.");
            typeof(AutomaticUpdateResult).GetField("FailureKind").SetValue(result, "pending-sync");
            f.ShowAutomaticResult(result);
            verify("복구 표시를 저장했는지 확인하지 못했습니다.");
            render(f, "auto-pending-sync");
            // A blocked automatic window ends this attempt. Each capture starts with a new window as in Program.
            f = make(); f.BeginAutomatic();
            result.Message = message + "\n되돌리기 안내: " + pendingPath;
            typeof(AutomaticUpdateResult).GetField("FailureKind").SetValue(result, "pending");
            f.ShowAutomaticResult(result);
            if (!f.SayText.Contains("이미 있는 복구 표시")) throw new Exception("Missing conflicting marker guidance");
            if (!f.ThenText.Contains("아래 폴더를 그대로 둔 채")) throw new Exception("Missing backup preservation guidance on a marker conflict");
            record(f, "conflicting pending", new[] { "알릴 곳: " + OrbWindow.Contact, "되돌릴 원본: " + cachePath, "되돌리기 안내: " + pendingPath });
            render(f, "auto-pending-conflict");
            var say = (TextBlock)typeof(OrbWindow).GetField("say", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(f);
            if (say.Text.Contains("\n")) throw new Exception("The conflict title wraps into the orb's eyes");
            var box = (ScrollViewer)typeof(OrbWindow).GetField("detailBox", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(f);
            if (box.ViewportHeight < 3 * ((TextBlock)box.Content).LineHeight - 1) throw new Exception("Short conflict record lost its third visible line");

            string installer = @"C:\Users\Example-Long-Profile-For-This-Machine\AppData\Local\SYNK\Installer\";
            string longBackup = installer + @"Cache\867de8664fd94594a68511592b21f48e";
            string longPending = installer + @"Pending\bdf15962-ea0d-40c2-8da7-6422f8027e10.txt";
            f = make(); f.BeginAutomatic();
            result.Message = "되돌릴 원본: " + longBackup + "\n되돌리기 안내: " + longPending;
            f.ShowAutomaticResult(result);
            record(f, "long conflict", new[] { "알릴 곳: " + OrbWindow.Contact, "되돌릴 원본: " + longBackup, "되돌리기 안내: " + longPending });
            render(f, "auto-pending-conflict-long");
            box = (ScrollViewer)typeof(OrbWindow).GetField("detailBox", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(f);
            string redirected = installer + @"Redirected LocalApplicationData\Example Enterprise Workspace\Example Installation Group\Example Recovery Folder\";
            string deepBackup = redirected + @"Cache\867de8664fd94594a68511592b21f48e";
            string deepPending = redirected + @"Pending\bdf15962-ea0d-40c2-8da7-6422f8027e10.txt";
            f = make(); f.BeginAutomatic();
            result.Message = "되돌릴 원본: " + deepBackup + "\n되돌리기 안내: " + deepPending;
            f.ShowAutomaticResult(result);
            record(f, "deep conflict", new[] { "알릴 곳: " + OrbWindow.Contact, "되돌릴 원본: " + deepBackup, "되돌리기 안내: " + deepPending });
            render(f, "auto-pending-conflict-deep");
            box = (ScrollViewer)typeof(OrbWindow).GetField("detailBox", BindingFlags.NonPublic | BindingFlags.Instance).GetValue(f);
            if (box.ScrollableHeight <= 0) throw new Exception("Paths over five lines did not exercise scrolling");
            box.ScrollToEnd(); box.UpdateLayout();
            var detail = (TextBlock)box.Content;
            double lastGlyph = VisualTreeHelper.GetDrawing(detail).Bounds.Bottom - box.VerticalOffset;
            if (box.VerticalOffset < box.ScrollableHeight - 1 || lastGlyph <= 0 || lastGlyph > box.ViewportHeight + 1)
                throw new Exception("Cannot scroll to the final character of the recovery path");
            render(f, "auto-pending-conflict-deep-end");
        });
        expect("F4 launch failure keeps no engine sentence", delegate {
            OrbWindow f = make(); f.ShowLaunchFailure(new IOException("SYNK 실행 파일을 확인하지 못했어요. 다시 설치해 주세요."));
            record(f, "launch-failure", new string[0]);
        });
        expect("F4 space failure says the size in the window's own sentence", delegate {
            OrbWindow f = make(); f.ShowInstallFailure(FailureKind.Tag(new IOException("설치할 공간이 모자라요. 드라이브에서 약 3 GB를 비워 주세요."), "space"));
            if (f.ThenText != "약 3 GB를 비운 뒤 다시 시도해 주세요.") throw new Exception("then: " + f.ThenText);
            record(f, "space", new string[0]);
        });
        expect("F4 restored failure keeps the engine code only", delegate {
            OrbWindow f = make(); f.ShowInstallFailure(FailureKind.Tag(new InstallFailure("설치를 마치지 못했어요. 다시 해 주세요. (코드 2)\n이전 앱 파일·설치 등록·바로가기를 되돌렸어요. 계정과 앱 기록은 그대로예요. 다시 해 보거나 닫아도 돼요.", true, true), "restored"));
            record(f, "restored", new[] { "설치 엔진 코드: 2" });
        });
        expect("F4 unknown failure keeps the Windows message and the unchecked file", delegate {
            OrbWindow f = make(); f.ShowInstallFailure(new IOException("'C:\\example\\app.asar' 경로에 대한 액세스가 거부되었습니다."));
            record(f, "windows-message", new[] { "'C:\\example\\app.asar' 경로에 대한 액세스가 거부되었습니다." });
            f.ShowInstallFailure(new IOException("설치된 파일을 확인하지 못했어요: resources/app.asar. 다시 설치해 주세요."));
            record(f, "unchecked-file", new[] { "확인하지 못한 파일: resources/app.asar" });
        });
        // A1: 눈을 감던 중에 지금과 같은 표정을 청해도 눈을 마저 뜬다
        expect("A1 eyes open again when the same mood is asked while they close", delegate {
            OrbStage o = make().Orb;
            FieldInfo open = typeof(OrbStage).GetField("eyeOpen", hidden);
            o.EyesCalm(); o.SetMood("smile", 0); o.SetMood("calm", 0); o.Settle();
            if ((double)open.GetValue(o) < 0.999) throw new Exception("eyes stayed closed after a mood change: " + open.GetValue(o));
            o.EyesCalm(); typeof(OrbStage).GetMethod("Blink", hidden).Invoke(o, null); o.SetMood("calm", 0); o.Settle();
            if ((double)open.GetValue(o) < 0.999) throw new Exception("eyes stayed closed after a blink: " + open.GetValue(o));
            o.EyesOff(); o.EyesWake(); o.SetMood("sleep", 0); o.Settle();
            if ((double)open.GetValue(o) < 0.999) throw new Exception("eyes stayed closed while waking: " + open.GetValue(o));
        });
        // A2: CPU 판이 앞 장을 그리는 동안 건너뛴 움직이는 장은, 앞 장이 끝나자마자 끝 모습으로 그린다(1초 막음에 걸리지 않는다)
        expect("A2 a CPU frame skipped while drawing is drawn right after", delegate {
            MethodInfo due = typeof(OrbStage).GetMethod("CpuDue", BindingFlags.NonPublic | BindingFlags.Static);
            if (due == null) throw new Exception("the CPU frame decision is not separable (old OnRendering)");
            object[] first = { false, false, false, 0.0 }, during = { true, false, false, 16.0 }, after = { false, true, false, 100.0 }, idle = { false, true, false, 100.0 };
            if (!(bool)due.Invoke(null, first)) throw new Exception("a moving frame was not drawn");
            during[2] = first[2]; if ((bool)due.Invoke(null, during)) throw new Exception("drew while the previous frame was drawing");
            after[2] = during[2]; if (!(bool)due.Invoke(null, after)) throw new Exception("the end of a short transition waited for the 1 s throttle");
            if ((bool)due.Invoke(null, idle)) throw new Exception("a resting unchanged frame was drawn before 1 s");
        });
        expect("READY preparation CPU frame matches the normal frame byte for byte", delegate {
            const int width = 48, height = 32, stride = width * 4;
            OrbUniforms frame = make().Orb.Uniforms(1000, false);
            frame.ResX = width; frame.ResY = height;
            frame.Cx = width / 2; frame.Cy = height / 2; frame.R = 12;
            byte[] normal = new byte[stride * height], preparing = new byte[stride * height];
            OrbCpu.Render(frame, normal, stride);
            MethodInfo limited = typeof(OrbCpu).GetMethod("Render", BindingFlags.NonPublic | BindingFlags.Static,
                null, new[] { typeof(OrbUniforms), typeof(byte[]), typeof(int), typeof(int) }, null);
            if (limited == null) throw new Exception("The READY preparation renderer has no worker limit");
            limited.Invoke(null, new object[] { frame, preparing, stride, 1 });
            for (int i = 0; i < normal.Length; i++)
                if (normal[i] != preparing[i]) throw new Exception("CPU frame mismatch at byte " + i);
            if (normal[3] != 255 || normal[0] == normal[(height / 2) * stride + 4 * (width / 2)])
                throw new Exception("CPU test frame does not contain both the orb and its background");
        });
        // B3: 화면에 놓인 적 없는 창(조용한 업데이트)의 도착 쪽지도 화면 화소로 적는다. 이 PC의 배율이 1이면 고치기 전 판도 지나간다
        expect("B3 arrival note of a never-shown window is in screen pixels", delegate {
            OrbWindow q = make(); q.Left = 100; q.Top = 60;
            DpiScale dpi = VisualTreeHelper.GetDpi(q);
            ArrivalNote n = q.Arrival("updated", "hidden", "0.4.97");
            int x = (int)Math.Round(100 * dpi.DpiScaleX), y = (int)Math.Round(60 * dpi.DpiScaleY), w2 = (int)Math.Round((100 + PW) * dpi.DpiScaleX) - x, h2 = (int)Math.Round((60 + PH) * dpi.DpiScaleY) - y;
            Console.WriteLine("  system scale " + dpi.DpiScaleX + " · note " + n.X + "," + n.Y + " " + n.Width + "x" + n.Height);
            if (n.X != x || n.Y != y || n.Width != w2 || n.Height != h2) throw new Exception("note " + n.X + "," + n.Y + " " + n.Width + "x" + n.Height + " expected " + x + "," + y + " " + w2 + "x" + h2);
        });
        // B4: 최대화한 동안에는 가장자리 끌기가 꺼지고, 되돌리면 다시 켜진다
        expect("B4 edge resizing is off while maximized", delegate {
            OrbWindow m = make();
            press(m, "최대화");
            Thickness t = WindowChrome.GetWindowChrome(m).ResizeBorderThickness;
            if (t.Left != 0 || t.Top != 0 || t.Right != 0 || t.Bottom != 0) throw new Exception("resize border while maximized: " + t);
            press(m, "이전 크기로");
            t = WindowChrome.GetWindowChrome(m).ResizeBorderThickness;
            if (t.Left != 6 || t.Top != 6) throw new Exception("resize border after restoring: " + t);
        });
        // B5: 맨 위 창 단추의 키보드 초점 테가 창 안에 들어온다
        expect("B5 focus ring of the window buttons stays inside the window", delegate {
            OrbWindow fb = make();
            FrameworkElement surface = (FrameworkElement)fb.Content;
            surface.Measure(new Size(PW, PH)); surface.Arrange(new Rect(0, 0, PW, PH)); surface.UpdateLayout();
            foreach (string name in new[] { "최소화", "최대화", "창 닫기" }) {
                Button button = FindButton(surface, name);
                ControlTemplate template = null;
                foreach (SetterBase item in button.FocusVisualStyle.Setters) { Setter setter = item as Setter; if (setter != null && setter.Property == Control.TemplateProperty) template = (ControlTemplate)setter.Value; }
                Control probe = new Control { Template = template }; probe.ApplyTemplate();
                FrameworkElement ring = (FrameworkElement)VisualTreeHelper.GetChild(probe, 0);
                Point at = button.TranslatePoint(new Point(0, 0), surface);
                double top = at.Y + ring.Margin.Top, left = at.X + ring.Margin.Left, right = at.X + button.ActualWidth - ring.Margin.Right;
                if (top < 0 || left < 0 || right > PW) throw new Exception(name + " ring reaches " + top + " (top), " + right + " (right)");
            }
        });
        foreach (string failed in failures) Console.WriteLine("FAILED CHECK: " + failed);

        // 처음 설치: 매끈한 구와 「설치」 하나. 누르면 깎이고 닫기가 꺼진다
        OrbWindow w = make(); w.SetInstalled(false); w.SetReady(); render(w, "ready"); closable(w, "ready", true);
        if (w.SayText != "SYNK를 이 PC에 설치합니다." || w.ThenText != "끝나면 바로 열립니다.") throw new Exception("Ready copy changed");
        press(w, "설치"); if (installs != 1) throw new Exception("InstallRequested not emitted");
        closable(w, "installing", false);
        w.ShowProgress(new InstallProgress(InstallStage.BackingUp, "", "", 0));
        w.ShowProgress(new InstallProgress(InstallStage.Preparing, "", "", 100));
        w.ShowProgress(new InstallProgress(InstallStage.Installing, "", "", null)); render(w, "install");
        // 깎인 만큼은 어떤 단계 순서에서도 뒤로 가지 않는다(3절)
        double last = w.ShownCut;
        foreach (InstallProgress step in new[] { new InstallProgress(InstallStage.Preparing, "", "", 10), new InstallProgress(InstallStage.BackingUp, "", "", 0), new InstallProgress(InstallStage.Verifying, "", "", 50), new InstallProgress(InstallStage.Installing, "", "", null), new InstallProgress(InstallStage.Verifying, "", "", 100) }) {
            w.ShowProgress(step); w.Settle();
            if (w.ShownCut + 1e-9 < last) throw new Exception("Cut went backwards at " + step.Stage);
            last = w.ShownCut;
        }
        if (last < 0.98) throw new Exception("Verified install should be nearly carved: " + last);
        w.FinishCut(); w.Settle(); if (w.ShownCut < 0.999) throw new Exception("FinishCut must reach 100%");
        Console.WriteLine("PASS: carving never goes backwards and finishes at 100%");
        w.ShowInstallFailure(FailureKind.Tag(new InvalidOperationException("SYNK가 켜져 있어요."), FailureKind.AppRunning)); render(w, "failure-running"); closable(w, "failure", true);
        press(w, "다시 시도"); if (installs != 2) throw new Exception("Retry did not request installation");
        w.ShowInstallFailure(FailureKind.Tag(new InstallFailure("설치 제한 시간(10분)을 넘겼어요. 설치를 멈췄어요.", true, true), FailureKind.Timeout)); render(w, "failure-timeout");
        w.ShowInstallFailure(new InstallFailure("설치가 끝나지 않았어요. 앱 파일이 일부 바뀌었을 수 있어 다시 설치하지 못하게 막았어요.\n되돌릴 원본: C:\\Users\\example\\AppData\\Local\\SYNK\\Installer\\Cache\\example", false, true)); render(w, "recovery-required");
        if (FindButton((DependencyObject)w.Content, "다시 시도").Visibility == Visibility.Visible) throw new Exception("Unsafe recovery exposed retry");
        w.ShowLaunchFailure(new IOException("SYNK 실행 파일을 확인하지 못했어요.")); render(w, "launch-failure");
        press(w, "열기"); if (launches != 1) throw new Exception("LaunchRequested not emitted");

        // 다시 설치
        OrbWindow r = make(); r.SetInstalled(true); r.SetReady(); render(r, "reinstall");
        if (r.SayText != "SYNK를 같은 자리에 다시 설치합니다.") throw new Exception("Reinstall copy changed");
        press(r, "다시 설치");
        r.ShowProgress(new InstallProgress(InstallStage.Restoring, "", "", null)); render(r, "restoring"); closable(r, "restoring", false);

        // 자동 업데이트: 절반 깎인 구에서 이어 깎는다. 실패마다 5절의 줄
        OrbWindow a = make(); a.BeginAutomatic(); render(a, "auto-50"); closable(a, "automatic", false);
        a.ShowProgress(new InstallProgress(InstallStage.WaitingForApp, "", "", null));
        a.ShowProgress(new InstallProgress(InstallStage.BackingUp, "", "", 100));
        a.ShowProgress(new InstallProgress(InstallStage.Installing, "", "", null)); render(a, "auto-replacing");
        if (a.ShownCut < 0.9) throw new Exception("Automatic replacing should be past 90%: " + a.ShownCut);
        a.ShowAutomaticError(FailureKind.Tag(new InvalidOperationException("SYNK가 아직 켜져 있어요."), FailureKind.AppStillRunning)); render(a, "auto-still-running");
        a.ShowAutomaticResult(new AutomaticUpdateResult { Restored = true, Relaunched = false, Message = "업데이트를 마치지 못해 이전 버전으로 두었어요." }); render(a, "auto-restored-not-opened");
        a.ShowAutomaticResult(new AutomaticUpdateResult { Message = "설치가 끝나지 않았어요. 되돌릴 원본: C:\\Users\\example\\AppData\\Local\\SYNK\\Installer\\Cache\\example" }); render(a, "auto-recovery-required");
        a.ShowLaunchFailure(null); render(a, "auto-launch-failure");
        // 되돌린 뒤 쓰던 앱을 켜지 못함(5절): 「쓰던 판 열기」 하나. 누르거나 호스트가 잠시 뒤 대신 누르면 여는 요청을 보낸다
        a.ShowRestoredLaunchFailure(); render(a, "auto-restored-open");
        if (a.SayText != "새 판으로 바꾸지 못했습니다." || a.ThenText != "쓰던 판은 그대로입니다.") throw new Exception("Restored launch failure copy changed");
        int before = launches; a.OpenAgain(); if (launches != before + 1) throw new Exception("OpenAgain did not request a launch");
        a.OpenAgain(); if (launches != before + 1) throw new Exception("OpenAgain must not press twice while opening");
        a.ShowRestoredLaunchFailure(); press(a, "쓰던 판 열기"); if (launches != before + 2) throw new Exception("Open previous button did not request a launch");
        OrbWindow b = make(); b.BeginAutomatic(); b.ShowBlocked(FailureKind.Tag(new InstallFailure(pendingText, false, true), "pending")); render(b, "auto-blocked");
        if (!b.Topmost) throw new Exception("Blocked window must stay on top");
        var pendingWriteResult = new AutomaticUpdateResult { Message = NewPendingFailureMessage + cachePath };
        typeof(AutomaticUpdateResult).GetField("FailureKind").SetValue(pendingWriteResult, "pending-write");
        b.ShowAutomaticResult(pendingWriteResult); render(b, "auto-pending-write");

        // 가림막(2절)과 넘김 쪽지에서 이어받는 자동 업데이트: 앱 창의 마지막 장과 같은 절반 깎인 구와 글이 떠오르지 않고 바로 놓인다
        OrbWindow c = make(); c.BeginCurtain(0.5); render(c, "curtain");
        if (!c.IsCurtain || c.ShowInTaskbar || c.ShowActivated || c.SayText != "새 판으로 바꾸고 있습니다." || Math.Abs(c.ShownCut - 0.5) > 1e-9) throw new Exception("Curtain must be the half-carved scene that never activates or shows in the taskbar");
        closable(c, "curtain", false);
        OrbWindow h = make(); h.BeginAutomatic(true, 0.5); render(h, "auto-from-note");
        if (h.SayText != "새 판으로 바꾸고 있습니다." || Math.Abs(h.ShownCut - 0.5) > 1e-9) throw new Exception("Automatic window from a handoff note must start where the curtain is");
        foreach (string font in renderedFonts) Console.WriteLine("RENDERED FONT: " + font);
        if (failures.Count > 0) throw new Exception(failures.Count + " review checks failed");
        return 0;
    }

    // Unshown Windows and their content are separate WPF visual roots until a native HWND is connected.
    private static void SetPreviewDpi(Window window, FrameworkElement surface, double scale)
    {
        var dpi = new DpiScale(scale, scale);
        VisualTreeHelper.SetRootDpi(window, dpi);
        VisualTreeHelper.SetRootDpi(surface, dpi);
    }

    private static void CheckRecoveryWords(TextBlock block, string state)
    {
        string raw = (string)block.ToolTip;
        if (AutomationProperties.GetName(block) != raw ||
            System.Text.RegularExpressions.Regex.Replace(block.Text, @"\s+", " ") != System.Text.RegularExpressions.Regex.Replace(raw, @"\s+", " "))
            throw new Exception(state + " changed the recovery message while wrapping it");
        var letters = new List<char>();
        var baselines = new List<double>();
        ReadGlyphRows(VisualTreeHelper.GetDrawing(block), letters, baselines);
        int index = 0;
        foreach (System.Text.RegularExpressions.Match line in System.Text.RegularExpressions.Regex.Matches(raw, @"[^\r\n]+")) {
            bool isPath = line.Value.Contains(@":\") || line.Value.Contains(@"\\");
            foreach (System.Text.RegularExpressions.Match word in System.Text.RegularExpressions.Regex.Matches(line.Value, @"\S+")) {
                int start = index;
                foreach (char letter in word.Value) {
                    if (index >= letters.Count || letters[index] != letter)
                        throw new Exception(state + " drew different recovery text at " + word.Value);
                    index++;
                }
                if (!isPath && System.Text.RegularExpressions.Regex.IsMatch(word.Value, "[가-힣]") &&
                    Math.Abs(baselines[start] - baselines[index - 1]) > block.LineHeight / 2)
                    throw new Exception(state + " splits a Korean word: " + word.Value);
            }
        }
        if (index != letters.Count) throw new Exception(state + " drew extra recovery characters");
    }

    private static void ReadGlyphRows(Drawing drawing, List<char> letters, List<double> baselines)
    {
        var text = drawing as GlyphRunDrawing;
        if (text != null) {
            foreach (char letter in text.GlyphRun.Characters) {
                if (Char.IsWhiteSpace(letter)) continue;
                letters.Add(letter);
                baselines.Add(text.GlyphRun.BaselineOrigin.Y);
            }
        }
        var group = drawing as DrawingGroup;
        if (group != null) foreach (Drawing child in group.Children) ReadGlyphRows(child, letters, baselines);
    }

    /// <summary>기록 칸의 글(숨었으면 빈 글). 고치기 전 판에도 돌도록 반사로 읽는다</summary>
    private static string Detail(OrbWindow window)
    {
        BindingFlags hidden = BindingFlags.NonPublic | BindingFlags.Instance;
        ScrollViewer box = (ScrollViewer)typeof(OrbWindow).GetField("detailBox", hidden).GetValue(window);
        TextBlock text = (TextBlock)typeof(OrbWindow).GetField("detail", hidden).GetValue(window);
        return box.Visibility == Visibility.Visible ? text.Text : "";
    }
    /// <summary>해요체로 끝나는 문장이 있는가. 「~해 주세요」는 창 문장도 쓰므로 뺀다</summary>
    private static bool Haeyo(string text)
    {
        return System.Text.RegularExpressions.Regex.IsMatch(text ?? "", @"(?<!세)요(?=[.!?]?(\s|$))");
    }

    private static void CollectPlatformFonts(DependencyObject element, HashSet<string> fonts)
    {
        Visual visual = element as Visual;
        if (visual != null) CollectPlatformDrawingFonts(VisualTreeHelper.GetDrawing(visual), fonts);
        for (int i = 0; i < VisualTreeHelper.GetChildrenCount(element); i++)
            CollectPlatformFonts(VisualTreeHelper.GetChild(element, i), fonts);
    }

    private static void CollectPlatformDrawingFonts(Drawing drawing, HashSet<string> fonts)
    {
        GlyphRunDrawing run = drawing as GlyphRunDrawing;
        if (run != null) {
            GlyphTypeface glyph = run.GlyphRun.GlyphTypeface;
            string file = Path.GetFileName(glyph.FontUri.LocalPath).ToLowerInvariant();
            // 새 창은 시작 창과 같은 세 굵기만 쓴다(300 SYNK Text, 400 SUIT Regular, 500 SUIT Medium)
            if (file != "synktext-light.ttf" && file != "suit-regular.otf" && file != "suit-medium.otf")
                throw new Exception("Unexpected font fallback in Platform window: " + glyph.FontUri);
            fonts.Add(file + " / " + glyph.Weight.ToOpenTypeWeight());
        }
        DrawingGroup group = drawing as DrawingGroup;
        if (group != null) foreach (Drawing child in group.Children) CollectPlatformDrawingFonts(child, fonts);
    }

    private static Button FindButton(DependencyObject root, string name)
    {
        Button button = root as Button;
        if (button != null && AutomationProperties.GetName(button) == name) return button;
        for (int i = 0; i < VisualTreeHelper.GetChildrenCount(root); i++) {
            Button result = FindButton(VisualTreeHelper.GetChild(root, i), name);
            if (result != null) return result;
        }
        return null;
    }

    private static void CheckButtons(DependencyObject surface, bool enabled)
    {
        Button close = FindButton(surface, "설치 창 닫기");
        if (close == null || close.IsEnabled != enabled) throw new Exception("Unexpected close-button state");
    }

    private static void CollectFonts(DependencyObject element, HashSet<string> fonts)
    {
        Visual visual = element as Visual;
        if (visual != null) CollectDrawingFonts(VisualTreeHelper.GetDrawing(visual), fonts);
        for (int i = 0; i < VisualTreeHelper.GetChildrenCount(element); i++)
            CollectFonts(VisualTreeHelper.GetChild(element, i), fonts);
    }

    private static void CollectDrawingFonts(Drawing drawing, HashSet<string> fonts)
    {
        GlyphRunDrawing run = drawing as GlyphRunDrawing;
        if (run != null) {
            GlyphTypeface glyph = run.GlyphRun.GlyphTypeface;
            string file = Path.GetFileName(glyph.FontUri.LocalPath).ToLowerInvariant();
            if (file != "suit-medium.otf" && file != "suit-extrabold.otf" && file != "suit-heavy.otf" &&
                file != "intertight-medium.ttf" && file != "intertight-bold.ttf" && file != "dmmono-medium.ttf")
                throw new Exception("Unexpected font fallback: " + glyph.FontUri);
            fonts.Add(file + " / " + glyph.Weight.ToOpenTypeWeight());
        }
        DrawingGroup group = drawing as DrawingGroup;
        if (group != null) foreach (Drawing child in group.Children) CollectDrawingFonts(child, fonts);
    }
}
