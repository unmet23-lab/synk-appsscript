import XCTest

/// 진짜 손가락으로 SYNK Calm을 눌러 본다. 쪽이 제 모습과 단추 자리를 파일로 적으면(serve.mjs) 이 시험이 그것을 읽어 누른다.
final class Fingers: XCTestCase {
  private let env = ProcessInfo.processInfo.environment
  private var share: String { env["SHARE"] ?? "/Users/Shared/calm" }
  private lazy var tag: String = env["TAG"] ?? (try? String(contentsOfFile: "\(share)/now.txt", encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "calm"
  private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  private var top: CGFloat = 20

  override func setUp() { continueAfterFailure = true }

  // MARK: 적기와 읽기
  private func say(_ text: String) {
    let line = "\(Int(Date().timeIntervalSince1970 * 1000)) \(text)\n", path = "\(share)/hand-\(tag).log"
    if !FileManager.default.fileExists(atPath: path) { _ = FileManager.default.createFile(atPath: path, contents: nil) }
    if let h = FileHandle(forWritingAtPath: path) { h.seekToEndOfFile(); h.write(Data(line.utf8)); h.closeFile() }
    print("손 " + line, terminator: "")
  }
  private func page() -> [String: Any] {
    guard let d = FileManager.default.contents(atPath: "\(share)/\(tag).json"), let o = try? JSONSerialization.jsonObject(with: d), let j = o as? [String: Any] else { return [:] }
    return j
  }
  private func text(_ key: String) -> String { let v = page()[key]; return v == nil || v is NSNull ? "-" : "\(v!)" }
  private func number(_ key: String) -> Double { (page()[key] as? NSNumber)?.doubleValue ?? -1 }
  /// 쪽이 마지막으로 적은 뒤 지난 시간(초). 크면 쪽이 멈췄거나 떠났다
  private func age() -> Double { Date().timeIntervalSince1970 - number("wall") / 1000 }
  private func brief() -> String {
    let keys = ["view", "status", "sec", "audio", "clock", "level", "quiet", "ring", "kind", "sheet", "menu", "hold", "deep", "frames"]
    return keys.map { "\($0)=\(text($0))" }.joined(separator: " ") + String(format: " (%.1f초 전)", age())
  }
  /// 맥이 바쁘면 쪽이 적은 모습이 몇 초 늦게 온다. 지금보다 뒤에 적힌 것이 올 때까지 기다린다. 끝내 안 오면 쪽을 떠난 것이다
  @discardableResult private func fresh(_ s: Double = 25) -> Bool { let want = Date().timeIntervalSince1970 * 1000; return until(s) { number("wall") > want } }
  private func judge(_ what: String, wait: Double = 25, _ ok: () -> Bool) { fresh(wait); say("\(ok() ? "통과" : "실패") \(what) — \(brief())") }
  private func rest(_ s: Double) { Thread.sleep(forTimeInterval: s) }
  @discardableResult private func until(_ s: Double, _ what: () -> Bool) -> Bool {
    let end = Date().addingTimeInterval(s)
    while Date() < end { if what() { return true }; Thread.sleep(forTimeInterval: 0.3) }
    return what()
  }
  private func shot(_ name: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(share)/\(tag)-\(name).png")) }

  // MARK: 손가락
  private func spot(_ name: String) -> CGPoint? {
    guard let all = page()["at"] as? [String: Any], let p = all[name] as? [NSNumber], p.count >= 2 else { return nil }
    return CGPoint(x: p[0].doubleValue, y: p[1].doubleValue)
  }
  private func coord(_ p: CGPoint) -> XCUICoordinate { safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: p.x, dy: p.y + top)) }
  @discardableResult private func tap(_ name: String) -> Bool {
    fresh(); until(8) { spot(name) != nil }
    guard let p = spot(name) else { say("누를 자리가 없음 \(name)"); return false }
    coord(p).tap(); say("누름 \(name)"); return true
  }
  private func drag(_ a: CGPoint, _ b: CGPoint, hold: Double = 0.05) { coord(a).press(forDuration: hold, thenDragTo: coord(b)); say("끎") }
  /// 화면 왼쪽 끝에서 밀어 뒤로 간다. 쪽이 그대로라고 방금 적었을 때만 더 끝에서, 그다음 더 천천히 다시 민다
  private func swipeBack(_ moved: () -> Bool) {
    for (i, way) in [(1.0, false), (0.0, false), (0.0, true)].enumerated() {
      let a = coord(CGPoint(x: way.0, y: 300)), b = coord(CGPoint(x: 300, y: 300))
      if way.1 { a.press(forDuration: 0.1, thenDragTo: b, withVelocity: .slow, thenHoldForDuration: 0.05) } else { a.press(forDuration: 0.05, thenDragTo: b) }
      say("왼쪽 끝에서 밂\(i == 0 ? "" : " (\(i + 1)번째\(way.1 ? ", 천천히" : ", 더 끝에서"))")"); rest(3)
      if !fresh(8) || moved() { return }
    }
  }
  /// 잠금 화면이 읽어 주는 것: 재생 칸의 제목, 지난 시간, 막대, 단추. 그림은 덜 그려진 채 찍힐 수 있어 글자로 함께 남긴다
  private func card(_ when: String) -> String {
    let tree = XCUIApplication(bundleIdentifier: "com.apple.springboard").debugDescription
    try? tree.write(toFile: "\(share)/\(tag)-board-\(when).txt", atomically: true, encoding: .utf8)
    let bits = tree.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { ($0.hasPrefix("Slider") || $0.hasPrefix("StaticText") || $0.hasPrefix("Button")) && ($0.contains("label:") || $0.contains("value:")) }
    let words = bits.map { line -> String in let cut = ["label: ", "value: "].compactMap { line.range(of: $0)?.lowerBound }.min() ?? line.startIndex; return line.prefix(3) + " " + line[cut...] }
    shot("13-\(when)"); return "재생 칸(\(when)) \(text("status")) 숨 \(text("sec"))초(\(String(format: "%.1f", age()))초 전) — \(words.prefix(16).joined(separator: " | "))"
  }
  /// 견줄 쪽이 적은 수
  private func plain(_ key: String) -> Double {
    guard let d = FileManager.default.contents(atPath: "\(share)/swipe.json"), let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { return -1 }
    return (j[key] as? NSNumber)?.doubleValue ?? -1
  }

  func testCalm() throws {
    safari.activate(); _ = safari.wait(for: .runningForeground, timeout: 60); rest(3); shot("00-start")
    // 화면의 점과 쪽의 점을 맞춘다
    var fit = false, hit = -1.0
    for i in 0..<5 where !fit {
      safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 180, dy: 320)).tap(); say("자리 맞춤 누름 \(i + 1)")
      fit = until(8) { hit = number("hitY"); return hit >= 0 }
      if !fit { shot("00-fit-\(i)") }
    }
    if fit { top = CGFloat(320 - hit) }
    say("자리 \(fit ? "맞춤" : "못 맞춤") 위로 \(top)")
    guard until(90, { text("ready") == "1" }) else { say("실패 앱이 열리지 않음"); shot("00-fail"); return }
    rest(3); shot("01-home"); say("첫 화면 \(brief())")

    // 처음 온 손님: 아무것도 만지지 않고 구슬부터 누른다
    tap("play"); until(20) { text("view") == "session" }; rest(1.5)
    judge("열자마자 구슬을 누르면 숨과 소리가 시작된다") { text("status") == "running" && text("audio") == "running" }; shot("02-first")
    let f0 = number("frames"), w0 = number("wall"); rest(6)
    judge("가만히 두면 단추가 물러난다") { text("quiet") == "1" }; shot("03-first-quiet")
    say(String(format: "1초에 그린 장 %.0f", (number("frames") - f0) / max(0.1, (number("wall") - w0) / 1000)))

    // 뒤로 밀기: 열린 것을 하나씩 닫고, 첫 화면에서만 앱을 나간다
    tap("jelly"); rest(0.6); tap("sound"); rest(1.5); judge("사운드 공간이 열린다") { text("sheet") == "sound" }; shot("04-sheet")
    swipeBack { text("sheet") == "-" }; judge("시트를 연 채 뒤로 밀면 시트만 닫힌다", wait: 8) { age() < 2 && text("sheet") == "-" && text("view") == "session" }; shot("05-back-sheet")
    if fresh(20) {
      swipeBack { text("view") == "home" }; judge("숨 쉬다 뒤로 밀면 첫 화면이다", wait: 8) { age() < 2 && text("view") == "home" }; shot("06-back-home")
      swipeBack { false }; judge("첫 화면에서 뒤로 밀면 앱을 나간다", wait: 8) { age() > 2 || text("ready") != "1" }; shot("07-left")
    } else { say("앱을 나가 버렸다") }
    // 밀기가 안 먹어 아직 숨 쉬는 중이면 단추로 끝낸다. 두 탭이 함께 소리를 내면 아래 결과가 뒤섞인다
    if fresh(12) && text("view") == "session" { say("단추로 돌아감"); if text("sheet") != "-" { tap("close"); rest(1.5) }; tap("jelly"); rest(0.6); tap("back"); rest(3) }

    // 새 탭. 아직 한 번도 만지지 않은 쪽이라야 첫 손길을 볼 수 있다
    XCUIDevice.shared.system.open(URL(string: "http://127.0.0.1:8123/\(tag)/?fresh=1")!); rest(4)
    guard until(60, { text("ready") == "1" && text("query") == "?fresh=1" }) else { say("실패 새 탭이 열리지 않음"); shot("08-fail"); return }
    rest(3); shot("08-fresh")
    if let j = spot("jelly") { drag(CGPoint(x: j.x + 70, y: j.y), CGPoint(x: j.x - 90, y: j.y)) }
    rest(2.5); fresh(); say("밀기만 한 뒤 \(brief())") // 사파리는 밀었다 떼는 것을 누름으로 치지 않아 여기서는 소리가 안 열릴 수 있다
    tap("jelly"); rest(2); judge("젤리를 톡 누르면 소리가 난다") { text("audio") == "running" }
    tap("tile2"); rest(2.5); judge("셋째 장면을 누르면 바뀌고 소리가 난다") { text("scene") == "2" && text("audio") == "running" }; shot("09-tile")

    // 첫 화면의 미리 듣기는 다른 앱에 가 있는 동안 쉰다
    XCUIDevice.shared.press(.home); rest(7); safari.activate(); rest(4); tap("jelly"); rest(1.5); judge("첫 화면으로 돌아와 젤리를 누르면 소리가 난다") { text("audio") == "running" }

    // 숨 쉬다 다른 앱에 갔다 오기. 소리 시계가 숨만큼 갔으면 그동안에도 소리가 났다
    tap("tile1"); rest(2); tap("play"); until(15) { text("view") == "session" }; rest(1.5); judge("숨이 시작된다") { text("status") == "running" }; shot("10-session")
    fresh(); let c1 = number("clock"), s1 = number("sec"); XCUIDevice.shared.press(.home); rest(12); shot("11-away"); safari.activate(); rest(4)
    judge("돌아오면 소리가 이어진다") { text("audio") == "running" }; say(String(format: "다른 앱에 갔다 온 사이: 숨 %.1f초, 소리 %.1f초", number("sec") - s1, number("clock") - c1)); shot("12-back")
    tap("jelly"); rest(1.5); judge("돌아와 젤리를 누른 뒤에도 소리가 난다") { text("audio") == "running" }

    // 화면 잠그기
    let lock = NSSelectorFromString("pressLockButton")
    if XCUIDevice.shared.responds(to: lock) {
      fresh(); let c2 = number("clock"), s2 = number("sec"); XCUIDevice.shared.perform(lock); rest(12); XCUIDevice.shared.perform(lock); rest(3); shot("13-lockscreen"); fresh(4); say("잠금 화면에서 \(brief())")
      // 잠금 화면의 재생 칸. 여기서 멈추면 숨도 멈추고, 다시 누르면 이어진다
      let board = XCUIApplication(bundleIdentifier: "com.apple.springboard"), pause = board.buttons["Pause"].firstMatch, play = board.buttons["Play"].firstMatch
      if text("kind") == "playback" {
        if pause.waitForExistence(timeout: 20) {
          say(card("lock-playing")); pause.tap(); rest(2.5); judge("잠금 화면에서 멈추면 숨도 멈춘다", wait: 15) { text("status") == "paused" }; say(card("lock-paused"))
          if play.waitForExistence(timeout: 20) { play.tap(); rest(3); judge("잠금 화면에서 이어 하면 숨과 소리가 이어진다", wait: 15) { text("status") == "running" && text("audio") == "running" }; say(card("lock-again"))
            // 멈춘 채 앱으로 돌아온 손님의 숨이 저 혼자 이어지면 안 된다
            if pause.waitForExistence(timeout: 20) { pause.tap(); rest(3); XCUIDevice.shared.press(.home); rest(2); safari.activate(); rest(6); judge("잠금 화면에서 멈춘 숨은 앱으로 돌아와도 멈춰 있다", wait: 15) { text("status") == "paused" }; shot("13-back-paused") }
          } else { say("잠금 화면에 이어 하기 단추가 없음") }
        } else { say("잠금 화면에 멈춤 단추가 없음: \(board.buttons.allElementsBoundByIndex.prefix(14).map { $0.label }.joined(separator: ", "))") }
      }
      XCUIDevice.shared.press(.home); rest(3); safari.activate(); rest(4)
      if text("status") == "paused" { tap("jelly"); rest(0.6); tap("primary"); rest(2) }
      judge("화면을 잠갔다 열면 소리가 이어진다") { text("audio") == "running" }; say(String(format: "화면을 잠갔다 연 사이: 숨 %.1f초, 소리 %.1f초", number("sec") - s2, number("clock") - c2)); shot("13-unlock")
    } else { say("화면 잠그기를 못 씀") }

    // 직접 호흡 맞추기: 길게 누르는 동안 글자가 골라지거나 돋보기가 뜨지 않는다
    tap("jelly"); rest(0.6); tap("more"); rest(1.5); tap("touchBreath"); rest(1); tap("more"); rest(1.5)
    if let j = spot("jelly") { say("길게 누르기 시작"); coord(j).press(forDuration: 4); say("뗌") }
    shot("14-hold"); rest(2); judge("길게 누르는 동안 들이쉬고 글자가 골라지지 않는다") { number("longest") > 2.5 && text("picked") == "-" }
    tap("jelly"); rest(0.6); tap("more"); rest(1.5); tap("touchBreath"); rest(1); tap("more"); rest(1.5)

    // 끝 화면
    tap("jelly"); rest(0.6); tap("primary"); rest(1.5); judge("잠시 멈추면 소리도 멎는다") { text("status") == "paused" && text("audio") != "running" }
    tap("stop"); rest(3.5); judge("끝 화면으로 간다") { text("view") == "done" }; shot("15-done"); say("끝난 뒤 소리 장치 \(text("audio")) 묶음 \(text("kind"))")
    // 비탈은 톡 눌러도, 오래 눌렀다 떼도, 끌어도 답이 다섯 눈금 가운데 하나에 앉는다
    let seated = { () -> Bool in let v = self.number("lift") * 4; return self.text("rated") == "1" && self.text("dragging") == "0" && abs(v - v.rounded()) < 0.001 }
    tap("jelly"); rest(1.5); judge("비탈을 톡 누르면 답이 눈금에 앉는다", seated)
    if let j = spot("jelly") { coord(j).press(forDuration: 1.6); say("비탈을 오래 누름") }; rest(1.5); judge("비탈을 오래 눌렀다 떼도 답이 눈금에 앉는다", seated); shot("16-done-long")
    let lift = text("lift"); if let b = spot("bead") { drag(b, CGPoint(x: b.x > 180 ? b.x - 80 : b.x + 80, y: b.y)) }
    rest(1.5); judge("구슬을 끌면 남기는 값이 바뀐다") { text("lift") != lift && seated() }; shot("17-done-drag")
    tap("doneHome"); rest(2.5); judge("처음으로 가면 쌓인 칸 없이 첫 화면이다") { text("view") == "home" && text("deep") == "0" }; shot("18-home"); say("끝")

    // 잠금 화면의 그림 자리가 비면 앱 탓인지 가상 기기 탓인지 가른다
    if XCUIDevice.shared.responds(to: lock) {
      XCUIDevice.shared.system.open(URL(string: "http://127.0.0.1:8123/art")!); rest(5)
      safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 180, dy: 320)).tap(); rest(6); shot("19-art")
      XCUIDevice.shared.perform(lock); rest(8); XCUIDevice.shared.perform(lock); rest(14); shot("20-art-lockscreen"); say(card("art")); XCUIDevice.shared.press(.home); rest(3)
    }

    plainSwipes()
  }

  /// 밀어서 뒤로 가기가 안 먹으면 앱 탓인지 가상 기기 탓인지 가른다. 앱과 상관없는 맨 쪽에서 같은 손짓을 한다
  private func plainSwipes() {
    for way in ["auto", "none", "push"] {
      XCUIDevice.shared.system.open(URL(string: "http://127.0.0.1:8123/swipe?n=1&way=\(way)")!); rest(5)
      coord(CGPoint(x: 180, y: 300)).tap(); rest(4); let from = plain("n")
      coord(CGPoint(x: 1, y: 300)).press(forDuration: 0.05, thenDragTo: coord(CGPoint(x: 300, y: 300))); rest(4)
      say("견줄 쪽(\(way)) \(from) → \(plain("n")): \(from < 2 ? "누르기부터 안 먹음" : plain("n") < from ? "밀기가 먹음" : "밀기가 안 먹음")"); shot("21-swipe-\(way)")
    }
  }
}
