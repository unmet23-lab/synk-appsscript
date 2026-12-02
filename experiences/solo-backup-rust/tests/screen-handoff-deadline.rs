// Unlike the receiver-pause cases, here Windows suspends the production sender.
// Electron writes its real exclusive receipt after the sender's monotonic deadline.
#[test]
#[ignore = "requires a real Windows desktop; set SWB_SCREEN_ELECTRON and run with --ignored"]
fn a_suspended_sender_rejects_an_electron_receipt_after_its_deadline() {
    const CHILD_ROOT: &str = "SWB_TEST_SCREEN_LATE_ROOT";
    const BUDGET: Duration = Duration::from_secs(2);
    let runtime = std::env::var_os("SWB_SCREEN_ELECTRON").expect("Electron runtime");
    if let Some(dir) = std::env::var_os(CHILD_ROOT) {
        let dir = std::path::PathBuf::from(dir);
        let published = dir.clone();
        let delivered = super::super::deliver(&dir.join("SynkWorkBackup"), "restore", BUDGET, Path::new(&runtime), move |uri| {
            fs::write(published.join("uri.tmp"), uri)
                .and_then(|_| fs::rename(published.join("uri.tmp"), published.join("uri")))
                .map_err(|error| error.to_string())
        });
        fs::write(dir.join("decision.tmp"), delivered.to_string()).unwrap();
        fs::rename(dir.join("decision.tmp"), dir.join("decision")).unwrap();
        return;
    }

    let unique = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
    let dir = std::env::temp_dir().join(format!("swb-late-sender-{}-{unique}", std::process::id()));
    let requests = dir.join("SynkWorkBackup");
    fs::create_dir_all(&requests).unwrap();
    let mut receiver = Receiver::start(&runtime, "--pause-before-owner", &dir);
    let mut fallback = Receiver::start(&runtime, "--emergency-fixture", &dir);
    receiver.wait_for(&dir.join("receiver-hwnd"), Duration::from_secs(40));
    fallback.wait_for(&dir.join("fallback-hwnd"), Duration::from_secs(40));
    let main = receiver.hwnd(&dir.join("receiver-hwnd"));
    let emergency = fallback.hwnd(&dir.join("fallback-hwnd"));
    let sender = Command::new(std::env::current_exe().unwrap())
        .args(["--ignored", "--exact", "screen_handoff::tests::process::a_suspended_sender_rejects_an_electron_receipt_after_its_deadline"])
        .env(CHILD_ROOT, &dir).spawn().unwrap();
    let mut sender = Receiver(sender);
    sender.wait_for(&dir.join("uri"), Duration::from_secs(5));
    // The Rust deadline already runs when its ShellExecute callback publishes the URI.
    let uri_observed = Instant::now();
    let uri = fs::read_to_string(dir.join("uri")).unwrap();
    let (_, id) = uri.split_once("&ack=").unwrap();
    let pending = requests.join(format!("screen2-restore-{id}.pending"));
    receiver.send_uri(&uri);
    receiver.wait_for(&dir.join("at-boundary"), Duration::from_secs(5));
    assert!(pending.join("ready").is_file() && !pending.join("accepted").exists());
    assert_eq!(WindowState::read(main).alpha, Some(0));
    // Pause only the child we just launched. The receiver stays inside its
    // writeFileSync('accepted', ..., {flag:'wx'}) barrier until we release it.
    sender.suspend();
    let release = uri_observed + BUDGET + Duration::from_millis(150);
    thread::sleep(release.saturating_duration_since(Instant::now()));
    fs::write(dir.join("continue"), b"").unwrap();
    receiver.wait_for(&pending.join("accepted"), Duration::from_secs(3));
    let accepted_after = uri_observed.elapsed();
    assert!(accepted_after > BUDGET && !pending.join("shown").exists());
    assert!(!WindowState::read(main).visible());
    sender.resume();
    let finish = Instant::now() + Duration::from_secs(5);
    while !dir.join("decision").is_file() {
        assert!(!WindowState::read(main).visible(), "a late receipt revealed Solio");
        assert!(Instant::now() < finish, "Rust did not select fallback");
        thread::sleep(Duration::from_millis(2));
    }
    assert!(sender.0.wait().unwrap().success());
    assert_eq!(fs::read_to_string(dir.join("decision")).unwrap(), "false");
    fs::write(dir.join("show-fallback"), b"").unwrap();
    fs::write(dir.join("inspect-receiver"), b"").unwrap();
    fallback.wait_for(&dir.join("fallback-shown"), Duration::from_secs(10));
    receiver.wait_for(&dir.join("result.json"), Duration::from_secs(10));
    let renderer: serde_json::Value = serde_json::from_slice(&fs::read(dir.join("result.json")).unwrap()).unwrap();
    let main_state = WindowState::read(main);
    let fallback_state = WindowState::read(emergency);
    assert!(!main_state.visible() && fallback_state.visible());
    assert_eq!(renderer["actions"], serde_json::json!([]));
    assert_eq!(renderer["body"], "Solio");
    evidence("late-receipt-while-sender-suspended", serde_json::json!({
        "senderPid":sender.0.id(), "receiverPid":receiver.0.id(), "fallbackPid":fallback.0.id(),
        "deadlineMs":BUDGET.as_millis(), "acceptedAtLeastMsAfterStart":accepted_after.as_millis(),
        "receiverWindow":main_state, "fallbackWindow":fallback_state, "renderer":renderer,
        "rustSelectedSolio":false
    }));
    assert!(fs::read_dir(requests).unwrap().next().is_none());
    fs::write(dir.join("finish-receiver"), b"").unwrap();
    fs::write(dir.join("finish-fallback"), b"").unwrap();
    assert!(receiver.0.wait().unwrap().success() && fallback.0.wait().unwrap().success());
    remove_finished_profiles(&dir, Duration::from_secs(15)).unwrap();
}
