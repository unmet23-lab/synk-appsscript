import XCTest

/// 진짜 손가락으로 서울 하루를 눌러 본다. 쪽이 제 모습과 단추 자리를 파일로 적으면(serve.mjs) 이 시험이 그것을 읽어 누른다.
final class Fingers: XCTestCase {
  private let env = ProcessInfo.processInfo.environment
  private var share: String { env["SHARE"] ?? "/Users/Shared/seoul" }
  private lazy var tag: String = env["TAG"] ?? (try? String(contentsOfFile: "\(share)/now.txt", encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "seoul"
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
    let keys = ["scene", "q", "step", "m", "stops", "near", "sel", "sheet", "gpu", "plain", "grade", "form", "win", "paints", "does"]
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
  /// 화면 왼쪽 끝에서 밀어 뒤로 간다
  private func swipeBack() { coord(CGPoint(x: 1, y: 300)).press(forDuration: 0.05, thenDragTo: coord(CGPoint(x: 300, y: 300))); say("왼쪽 끝에서 밂") }

  private func box(_ key: String) -> [CGFloat] { ((page()[key] as? [NSNumber]) ?? []).map { CGFloat($0.doubleValue) } }
  /// 모형 위의 자리. 가로 몫과 화면 높이의 몫으로 고른다
  private func model(_ x: CGFloat, _ y: CGFloat) -> CGPoint { let b = box("box"); guard b.count == 4 else { return CGPoint(x: 100, y: 160) }; return CGPoint(x: b[0] + b[2] * x, y: b[1] + min(b[3], 700) * y) }
  private func calmDown() { until(40) { text("on") == "0" && text("play") == "0" } }
  private func whole(_ what: String) { fresh(); say("\(text("bad") == "-" ? "통과" : "실패") \(what): 밖으로 나가거나 덮이거나 잘린 것이 없다 — \(text("bad"))") }

  func testSeoul() throws {
    safari.activate(); _ = safari.wait(for: .runningForeground, timeout: 60); rest(3); shot("00-start")
    var fit = false, hit = -1.0
    for i in 0..<5 where !fit {
      safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 180, dy: 320)).tap(); say("자리 맞춤 누름 \(i + 1)")
      fit = until(8) { hit = number("hitY"); return hit >= 0 }
      if !fit { shot("00-fit-\(i)") }
    }
    if fit { top = CGFloat(320 - hit) }
    say("자리 \(fit ? "맞춤" : "못 맞춤") 위로 \(top)")
    guard until(150, { text("ready") == "1" }) else { say("실패 앱이 열리지 않음 \(brief()) \(text("err"))"); shot("00-fail"); return }
    calmDown(); rest(2); shot("01-home"); say("통과 앱이 열린다 — \(brief()) \(text("gl")) 그리는 크기 \(text("canvas"))"); whole("첫 화면")

    // 모형과 자를 손가락으로 민다
    fresh(); var m = number("m"), p = number("paints"), w = number("wall")
    drag(model(0.8, 0.35), model(0.3, 0.35)); fresh(); say(String(format: "미는 동안 1초에 그린 장 %.0f", (number("paints") - p) / max(0.1, (number("wall") - w) / 1000)))
    calmDown(); judge("모형을 밀면 시각이 흐른다") { number("m") != m }; shot("02-scrub")
    let bar = box("bar"); m = number("m")
    if bar.count == 4 { let y = bar[1] + bar[3] / 2, at = { (t: Double) in CGPoint(x: bar[0] + bar[2] * CGFloat(0.02 + 0.96 * (t - 360) / 1080), y: y) }; drag(at(m), at(m > 900 ? 600 : 1020), hold: 0.15); calmDown(); judge("노란 점을 끌면 시각이 바뀐다") { number("m") != m }; shot("03-ruler") }
    fresh(); p = number("paints"); rest(3); judge("가만히 두면 그리지 않는다") { number("paints") - p <= 1 }

    // 묻고 짜기: 모두 손가락으로 누른다
    for i in 0..<16 {
      fresh(); if text("scene") == "day" { break }
      let was = text("scene") + text("q") + text("step")
      if text("scene") == "ask" {
        let what = text("q") == "area" ? "town" : "pane"
        until(12) { spot(what) != nil }; rest(1.2); if text("q") != "mood" { tap(what); rest(0.8) }; shot("05-ask-\(i)-\(text("q"))")
      }
      tap("do0"); until(15) { text("scene") + text("q") + text("step") != was }; rest(0.8)
    }
    until(30) { text("scene") == "day" }; judge("손가락으로 골라 하루가 짜인다") { text("scene") == "day" && number("stops") >= 2 }
    rest(4); calmDown(); rest(2); shot("06-day"); whole("짠 하루"); judge("동네 그림이 온다") { number("near") >= 1 || number("plain") == 1 }
    fresh(); m = number("m"); drag(model(0.85, 0.18), model(0.3, 0.18)); calmDown(); fresh(); if number("m") == m { drag(model(0.2, 0.18), model(0.8, 0.18)); calmDown() }; judge("하루에서도 밀면 시각이 흐른다") { number("m") != m }; rest(1); shot("07-day-scrub")
    tap("pane"); rest(2); judge("사진을 누르면 그곳이 열린다") { number("sel") >= 0 }; shot("08-stop")

    // 종이를 열고 왼쪽 끝에서 밀어 닫는다
    tap("mini"); rest(2); judge("「내 취향」 종이가 펴진다") { text("sheet") != "-" }; shot("09-sheet")
    swipeBack(); rest(3); judge("종이를 연 채 뒤로 밀면 종이만 닫힌다", wait: 10) { age() < 3 && text("sheet") == "-" && text("scene") == "day" }; shot("10-back")
    guard age() < 5 else { say("앱을 나가 버렸다"); return }

    // 다른 앱에 갔다 오기
    XCUIDevice.shared.press(.home); rest(8); safari.activate(); rest(4); judge("다른 앱에 갔다 와도 모형과 하루가 그대로다") { text("scene") == "day" && (text("gpu") == "1" || text("plain") == "1") }
    fresh(); m = number("m"); drag(model(0.4, 0.18), model(0.8, 0.18)); calmDown(); judge("돌아와서도 밀면 시각이 흐른다") { number("m") != m }; shot("11-return")

    // 눕히기
    XCUIDevice.shared.orientation = .landscapeLeft; rest(5); judge("눕히면 눕힌 꼴로 바뀐다") { text("form") == "flat" }; whole("눕힌 화면"); shot("12-flat")
    XCUIDevice.shared.orientation = .portrait; rest(5); judge("세우면 돌아온다") { text("form") == "tall" }; shot("13-up")
    // 두 손가락으로 벌리고 오므린다. 커진 채로 갇히면 뒤의 일이 모두 막히니 맨 끝에 본다
    fresh(); m = number("m"); let web = safari.webViews.firstMatch; web.pinch(withScale: 1.8, velocity: 1); rest(2.5); fresh(); say("벌린 뒤 배율 \(text("scale")) 창 \(text("win"))"); judge("두 손가락으로 벌려도 시각은 그대로다") { abs(number("m") - m) < 1 }; shot("14-pinch")
    let words = web.staticTexts.allElementsBoundByIndex.filter { $0.frame.width > 120 && $0.frame.minY > 80 && $0.frame.maxY < safari.frame.height - 120 }
    say("오므릴 글 \(words.count)개 \(words.prefix(3).map { "\($0.label.prefix(10)) \($0.frame)" })")
    var spots: [(String, XCUIElement)] = [("쪽 전체", web)]; if let w = words.first { spots.append(("글 위", w)) }; let pic = web.images.firstMatch; if pic.exists { spots.append(("그림 위", pic)) }
    for (name, e) in spots { fresh(); if number("scale") <= 1.02 { break }; for v in [-0.6, -2.0] { e.pinch(withScale: 0.35, velocity: CGFloat(v)); rest(2); fresh(); say("오므림 \(name) 빠르기 \(v) 뒤 배율 \(text("scale"))"); if number("scale") <= 1.02 { break } } }
    judge("오므리면 제 크기로 돌아온다") { number("scale") <= 1.02 }; shot("15-unpinch")
    if number("scale") > 1.02 { let c = safari.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)); c.doubleTap(); rest(2); fresh(); say("두 번 두드린 뒤 배율 \(text("scale"))"); drag(CGPoint(x: 40, y: 300), CGPoint(x: 180, y: 300)); rest(1.5); shot("16-moved") }
    fresh(); say("\(text("err").contains("Error") || (page()["err"] as? [Any])?.isEmpty == false ? "실패" : "통과") 오류가 없다 — \(text("err"))"); say("끝")
  }
}
