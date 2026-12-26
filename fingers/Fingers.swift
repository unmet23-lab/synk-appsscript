import XCTest

/// 진짜 손가락으로 물 한 그릇을 눌러 본다. 쪽이 제 모습을 파일로 적으면(serve.mjs) 이 시험이 그것을 읽는다.
final class Fingers: XCTestCase {
  private var share: String { ProcessInfo.processInfo.environment["SHARE"] ?? "/Users/Shared/water" }
  private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari"), board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  override func setUp() { continueAfterFailure = true }

  private func say(_ text: String) {
    let path = "\(share)/hand.log"
    if !FileManager.default.fileExists(atPath: path) { _ = FileManager.default.createFile(atPath: path, contents: nil) }
    if let h = FileHandle(forWritingAtPath: path) { h.seekToEndOfFile(); h.write(Data((text + "\n").utf8)); h.closeFile() }
  }
  private func page() -> [String: Any] {
    guard let d = FileManager.default.contents(atPath: "\(share)/state.json"), let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { return [:] }
    return j
  }
  private func text(_ key: String) -> String { let v = page()[key]; return v == nil || v is NSNull ? "-" : "\(v!)" }
  private func number(_ key: String) -> Double { (page()[key] as? NSNumber)?.doubleValue ?? -1 }
  private func brief() -> String { (String(data: (try? JSONSerialization.data(withJSONObject: page(), options: [.sortedKeys])) ?? Data(), encoding: .utf8) ?? "-") }
  @discardableResult private func until(_ s: Double, _ what: () -> Bool) -> Bool {
    let end = Date().addingTimeInterval(s)
    while Date() < end { if what() { return true }; Thread.sleep(forTimeInterval: 0.3) }
    return what()
  }
  private func fresh() { let want = Date().timeIntervalSince1970 * 1000; until(25) { number("wall") > want } }
  private func judge(_ what: String, _ ok: () -> Bool) { fresh(); say("\(ok() ? "좋음" : "탈  ") \(what)") }
  private func shot(_ name: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(share)/\(name).png")) }
  private func rest(_ s: Double) { Thread.sleep(forTimeInterval: s) }
  private func allow() -> Bool {
    for app in [safari, board] { for name in ["허용", "Allow"] { let b = app.alerts.buttons[name].firstMatch; if b.waitForExistence(timeout: 3) { b.tap(); say("허락 창에서 \(name)"); return true } } }
    return false
  }
  private func spot(_ x: Double, _ y: Double) -> XCUICoordinate { safari.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }

  func testCalm() throws {
    safari.activate(); _ = safari.wait(for: .runningForeground, timeout: 60); rest(2)
    guard until(90, { text("ready") == "1" }) else { say("탈   열리지 않음 \(brief())"); shot("1-fail"); return }
    rest(5); fresh(); shot("1-first"); say(brief())
    judge("기울기를 물어봐야 하는 기기로 안다") { text("asks") == "1" }
    judge("안내가 톡 누르라고 말한다") { text("hint").contains("톡 누르면 물이 손을") }
    judge("러스트 셈으로 돈다") { text("core") == "1" }
    judge("서체가 들어온다") { text("font") == "1" }
    spot(0.5, 0.62).tap(); say("가운데를 톡 누름"); rest(3); shot("2-ask")
    var said = allow()
    if !said {                                              // 사파리가 제 안내 풍선을 띄워 두면 첫 톡에는 허락 창이 뜨지 못한다. 앱이 견디는지 보고 한 번 더 누른다
      until(14) { text("way") == "touch" }; shot("2-late"); say(brief())
      say("\(text("way") == "touch" && text("words").contains("손끝으로") ? "좋음" : "탈  ") 허락 창이 못 뜨면 손끝으로 하는 글로 바뀐다")
      spot(0.5, 0.62).tap(); say("한 번 더 톡 누름"); rest(3); shot("2-again"); said = allow()
    }
    say(said ? "좋음 허락을 묻는 창이 떴다" : "참고 두 번 눌러도 허락 창이 없었다"); rest(5); fresh(); shot("3-after"); say(brief())
    judge("톡 누르면 소리가 켜진다") { text("sound") == "on" && text("audio") == "running" && text("heard") == "1" }
    judge("가상 아이폰은 기울기가 없으니 손끝으로 하는 글로 바뀐다") { text("way") == "touch" && text("words").contains("손끝으로") }
    for k in 0..<4 { spot(0.5, 0.6).press(forDuration: 0.1, thenDragTo: spot(k % 2 == 0 ? 0.92 : 0.08, 0.6), withVelocity: .slow, thenHoldForDuration: 1.2); if k == 1 { shot("4-drag") } }
    until(60) { text("step") != "hold" && number("played") > 0 }            // 가상 아이폰은 민 손짓이 1분 넘게 늦게 닿기도 한다
    fresh(); say(brief()); judge("기울이면 글이 풀린다") { text("step") != "hold" }
    judge("물이 벽에 닿는 소리가 난다") { number("played") > 0 }
    let after = ["whole", "breath", "back", "rest"]
    until(120) { after.contains(text("step")) }; rest(2); shot("5-whole"); say(brief()); judge("손을 떼면 달이 온전해진다") { after.contains(text("step")) }
    until(60) { text("step") == "breath" }; fresh(); shot("5-breath"); say(brief()); judge("이어서 숨을 권한다") { ["breath", "back", "rest"].contains(text("step")) }
    for _ in 0..<3 where text("step") == "breath" { spot(0.5, 0.45).press(forDuration: 0.1, thenDragTo: spot(0.5, 0.72), withVelocity: .slow, thenHoldForDuration: 0.8); rest(1.6) }      // 손끝을 아래로 당기면 들숨, 떼면 날숨이다
    fresh(); say(brief()); var low = 1.0, taken = false, told = ""                      // 온전한 2분을 그대로 지켜본다
    until(290) { let v = number("light"); if v >= 0 { low = min(low, v) }; if low < 0.3 && !taken { taken = true; shot("5-dark"); say(brief()) }; let w = text("words"); if w.contains("길어졌어요") || w.contains("다녀갔어요") { told = w }; return text("step") == "rest" }; rest(3); fresh(); shot("5-rest"); say(brief())
    let least = number("low"); if least >= 0 { low = min(low, least) }              // 들여다보지 못한 사이에 지나간 것은 쪽이 기억한다
    if told.isEmpty { let said = text("said"); if said.contains("길어졌어요") || said.contains("다녀갔어요") { told = "지나간 글에서 보았다" } }
    say("\(low < 0.3 ? "좋음" : "탈  ") 세 숨 뒤에 화면이 어두워진다 \(low)")
    judge("숨마다 물결 소리가 난다") { number("tide") == 1 && number("tides") >= 2 }
    say("\(told.isEmpty ? "탈  " : "좋음") 숨이 어땠는지 말해 준다 \(told)")
    judge("끝에 빛이 돌아오고 오늘의 조약돌이 놓인다") { text("step") == "rest" && number("again") == 1 && number("light") > 0.95 && text("words").contains("조약돌이 놓였어요") }
    judge("돌이 이 기기에 적힌다 \(text("stones"))") { number("kept") == 1 }
    spot(0.5, 0.45).tap(); rest(3); fresh()                                  // 주소창의 높이는 누른 자리와 쪽이 받은 자리의 차이로 안다
    if let tap = page()["tap"] as? [NSNumber], let at = page()["spot"] as? [NSNumber], tap.count == 2, at.count == 2 {
      let f = safari.frame, top = f.height * 0.45 - CGFloat(tap[1].doubleValue)
      safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: CGFloat(at[0].doubleValue), dy: CGFloat(at[1].doubleValue) + top)).tap()
      let seen = until(5) { text("words").contains("월 ") }; shot("5-stone"); say("\(seen ? "좋음" : "탈  ") 돌을 톡 누르면 그날의 숨을 말한다 \(text("words"))"); say(brief()); rest(6)
    } else { say("탈   돌의 자리를 읽지 못했다") }
    for (name, want) in [("소리 끄기", "off"), ("소리 켜기", "on")] {       // 손끝을 뗀 때와 뒤따르는 click을 둘 다 들으면 도로 뒤집힌다
      let b = safari.webViews.descendants(matching: .any)[name].firstMatch, small = safari.frame.height < 700    // 켜고 끄는 단추는 buttons에 들지 않는다
      let found = b.waitForExistence(timeout: 20)
      guard found || small else { say("참고 \(name) 단추를 찾지 못했다"); break }
      if found { b.tap() } else { say("참고 \(name) 단추를 이름으로 찾지 못해 자리를 짚는다"); spot(0.807, 0.078).tap() }
      rest(3); judge("\(name) 단추를 누르면 한 번만 듣는다") { text("sound") == want }; say("받은 click \(text("clicks"))")
    }
    XCUIDevice.shared.orientation = .landscapeLeft; rest(6); shot("6-side"); fresh(); say(brief())
    XCUIDevice.shared.orientation = .portrait; rest(4)
    XCUIDevice.shared.press(.home); rest(6); safari.activate(); rest(4); judge("다른 앱에 갔다 와도 소리가 돌아온다") { text("audio") == "running" }; shot("7-back")
    say(brief()); say("\(until(12) { ((page()["floor"] as? [NSNumber])?.first?.intValue ?? 1) == 0 } ? "좋음" : "탈  ") 바닥에 칠이 빠진 자리가 없다")
    judge("콘솔에 탈이 없다 \(text("err"))") { (page()["err"] as? [Any])?.isEmpty ?? false }
    say("끝까지 보았다")
  }
}
