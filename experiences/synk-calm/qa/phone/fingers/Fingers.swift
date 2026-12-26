import XCTest

/// 진짜 손가락으로 SYNK Calm을 눌러 본다. 쪽이 제 모습과 단추 자리를 적어 보내면(serve.mjs) 이 시험이 그것을 읽어 누른다.
/// PLAN에 적힌 차례대로 한다: home, bars, curtain, strings, noya, window, away, lock, back, sheet, wide, direct:<방>
final class Fingers: XCTestCase {
  private let env = ProcessInfo.processInfo.environment
  private var share: String { env["SHARE"] ?? "/Users/Shared/calm" }
  private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  private let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  private var top: CGFloat = 20
  private var asks = 0 // 김이 얼마나 서렸는지 물은 횟수
  private var alive = true // 마지막으로 물었을 때 쪽이 대답했는지. 앱을 떠났으면 대답하지 않는다

  override func setUp() { continueAfterFailure = true }

  // MARK: 적기와 읽기
  private func say(_ text: String) {
    let line = "\(Int(Date().timeIntervalSince1970 * 1000)) \(text)\n", path = "\(share)/hand.log"
    if !FileManager.default.fileExists(atPath: path) { _ = FileManager.default.createFile(atPath: path, contents: nil) }
    if let h = FileHandle(forWritingAtPath: path) { h.seekToEndOfFile(); h.write(Data(line.utf8)); h.closeFile() }
    print("손 " + line, terminator: "")
  }
  private func page() -> [String: Any] {
    guard let d = FileManager.default.contents(atPath: "\(share)/state.json"), let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { return [:] }
    return j
  }
  private func text(_ key: String) -> String { let v = page()[key]; return v == nil || v is NSNull ? "-" : "\(v!)" }
  private func number(_ key: String) -> Double { (page()[key] as? NSNumber)?.doubleValue ?? -1 }
  /// 쪽이 마지막으로 적은 뒤 지난 시간(초). 크면 쪽이 멈췄거나 떠났다
  private func age() -> Double { Date().timeIntervalSince1970 - number("wall") / 1000 }
  private func brief() -> String {
    let home = ["view", "clips", "ready", "deep", "err"], own = ["view", "room", "words", "wrote", "clear", "breath", "touching", "rung", "audio", "db", "clock", "sheet", "err"]
    let room = ["view", "step", "room", "words", "status", "sec", "breath", "turn", "read", "audio", "db", "clock", "kind", "frames", "quality", "sheet", "err"]
    let keys = text("view") == "home" ? home : text("step") == "own" ? own : room
    return keys.map { "\($0)=\(text($0).replacingOccurrences(of: "\n", with: " "))" }.joined(separator: " | ") + String(format: " (%.1f초 전)", age())
  }
  private func rest(_ s: Double) { Thread.sleep(forTimeInterval: s) }
  @discardableResult private func until(_ s: Double, _ what: () -> Bool) -> Bool {
    let end = Date().addingTimeInterval(s)
    while Date() < end { if what() { return true }; Thread.sleep(forTimeInterval: 0.3) }
    return what()
  }
  /// 맥이 바쁘면 쪽이 적은 모습이 몇 초 늦게 온다. 지금보다 뒤에 적힌 것이 올 때까지 기다린다. 끝내 안 오면 쪽을 떠난 것이다
  @discardableResult private func fresh(_ s: Double = 25) -> Bool { let want = Date().timeIntervalSince1970 * 1000; return until(s) { number("wall") > want } }
  @discardableResult private func judge(_ what: String, wait: Double = 25, _ ok: () -> Bool) -> Bool { alive = fresh(wait); let yes = ok(); say("\(yes ? "통과" : "실패") \(what) — \(brief())"); return yes }
  private func shot(_ name: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(share)/\(name).png")) }
  /// 글과 단추가 겹치거나 화면 밖으로 나갔는지는 쪽이 스스로 잰다(qa/layout.cjs의 눈)
  private func fits(_ what: String) { fresh(); let bad = (page()["fit"] as? [String]) ?? ["못 잼"]; say("\(bad.isEmpty ? "통과" : "실패") \(what): 겹치거나 밖으로 나간 것이 없다 — \(bad.isEmpty ? "\(size)" : bad.joined(separator: " / "))") }

  /// 시험 도구는 누르기 앞뒤로 사파리가 움직임을 멈추고 쉬기를 기다린다. 이 앱은 화면이 늘 움직여서 한 번 누르는 데 10초에서 100초가 걸렸다(12-25에 잼). 기다리지 않게 한다
  private func hurry() {
    guard let process: AnyClass = NSClassFromString("XCUIApplicationProcess") else { say("기다림을 못 끔"); return }
    let one: @convention(block) (AnyObject, Bool) -> Void = { _, _ in }
    let two: @convention(block) (AnyObject, Bool, Bool) -> Void = { _, _, _ in }
    var off = 0
    if let m = class_getInstanceMethod(process, NSSelectorFromString("waitForQuiescenceIncludingAnimationsIdle:")) { method_setImplementation(m, imp_implementationWithBlock(unsafeBitCast(one, to: AnyObject.self))); off += 1 }
    if let m = class_getInstanceMethod(process, NSSelectorFromString("waitForQuiescenceIncludingAnimationsIdle:isPreEvent:")) { method_setImplementation(m, imp_implementationWithBlock(unsafeBitCast(two, to: AnyObject.self))); off += 1 }
    say("기다림 끔 \(off)")
  }

  // MARK: 손가락
  private func spot(_ name: String) -> CGPoint? {
    guard let all = page()["at"] as? [String: Any], let p = all[name] as? [NSNumber], p.count >= 2 else { return nil }
    return CGPoint(x: p[0].doubleValue, y: p[1].doubleValue)
  }
  private var size: CGSize { guard let p = page()["size"] as? [NSNumber], p.count >= 2 else { return CGSize(width: 375, height: 548) }; return CGSize(width: p[0].doubleValue, height: p[1].doubleValue) }
  private func coord(_ p: CGPoint) -> XCUICoordinate { safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: p.x, dy: p.y + top)) }
  /// 움직임이 멈춘 뒤의 자리
  private func settled(_ name: String) -> CGPoint? {
    var last: CGPoint? = nil
    for _ in 0..<12 {
      fresh(); let p = spot(name)
      if let p = p, let q = last, abs(p.x - q.x) < 1.5, abs(p.y - q.y) < 1.5 { return p }
      last = p
    }
    return last
  }
  @discardableResult private func tap(_ name: String) -> Bool {
    guard let p = settled(name) else { say("누를 자리가 없음 \(name)"); return false }
    coord(p).tap(); say("누름 \(name)"); return true
  }
  /// 누르고 done의 모습이 될 때까지 기다린다. 느린 맥에서는 톡이 사라질 때가 있어 세 번까지 누른다.
  /// 톡은 먹었는데 쪽의 글이 늦게 오는 때도 있어, 다시 누르기 전에 새 글을 한 번 더 기다린다. 그러지 않으면 바뀐 화면의 다른 단추를 누른다
  @discardableResult private func tap(_ name: String, _ s: Double = 14, _ done: () -> Bool) -> Bool {
    for n in 0..<3 {
      if n > 0 { fresh(45); if done() { return true } }
      if name == "pause" || name == "stop" { peek() }
      if tap(name), until(s, done) { return true }
    }
    return done()
  }
  /// 쪽에 시킨다. 쪽이 했다고 알려 오면 할 일이 지워진다(serve.mjs)
  private func tell(_ code: String) { try? code.write(toFile: "\(share)/todo.txt", atomically: true, encoding: .utf8); until(60) { !FileManager.default.fileExists(atPath: "\(share)/todo.txt") } }
  private var middle: CGPoint { CGPoint(x: size.width * 0.62, y: size.height * 0.5) }
  /// 이끄는 화면을 톡 건드려 단추를 부른다. 이 손은 한 번 누르는 데 1분이 넘을 때도 있어서, 나온 단추를 15분 붙들어 둔다
  private func peek() {
    for _ in 0..<4 {
      fresh(); if text("shown") != "1" { coord(middle).tap(); until(6) { text("shown") == "1" } }
      tell("(({ S }) => { if (S.t < S.awake) S.awake = S.t + 900; })(__synkCalmDebug.shell)"); fresh()
      if text("shown") == "1" { return }
    }
  }
  /// 숨 하나만큼 천천히 쓴다
  private func stroke(up: Bool, _ seconds: Double = 1.7) {
    let s = size, x = s.width * 0.62, a = CGPoint(x: x, y: s.height * (up ? 0.66 : 0.38)), b = CGPoint(x: x, y: s.height * (up ? 0.38 : 0.66))
    coord(a).press(forDuration: 0.05, thenDragTo: coord(b), withVelocity: XCUIGestureVelocity(rawValue: abs(b.y - a.y) / seconds), thenHoldForDuration: 0.05)
  }
  private func breathe(_ room: String, _ n: Int) {
    for _ in 0..<n { if room == "curtain" { coord(middle).press(forDuration: 1.7); rest(1.6) } else { stroke(up: true); stroke(up: false) } }
  }
  private func go(_ query: String) { tell("location.href='/calm/\(query)'"); say("옮겨 가기 \(query)"); rest(2) }
  /// 화면 왼쪽 끝에서 밀어 뒤로 간다. 안 먹었으면 더 끝에서, 그다음 더 천천히 다시 민다.
  /// iOS 26과 27의 가상 기기에서는 아무것도 없는 맨 쪽에서도 이 손짓이 안 먹어서(12-24에 확인) 사파리의 뒤로 단추를 누른다
  private func swipeBack(_ moved: () -> Bool) {
    if #available(iOS 26.0, *) {
      let b = safari.buttons.matching(NSPredicate(format: "identifier == 'BackButton' OR label == 'Back'")).firstMatch
      if b.waitForExistence(timeout: 20) { b.tap(); say("사파리의 뒤로 누름") } else { tell("history.back()"); say("뒤로 가기를 쪽에 시킴") }
      until(15) { moved() }; return
    }
    for (x, slow) in [(1.0, false), (0.0, false), (0.0, true)] {
      let a = coord(CGPoint(x: x, y: 300)), b = coord(CGPoint(x: size.width * 0.85, y: 300))
      if slow { a.press(forDuration: 0.1, thenDragTo: b, withVelocity: .slow, thenHoldForDuration: 0.05) } else { a.press(forDuration: 0.05, thenDragTo: b) }
      say("왼쪽 끝에서 밂"); rest(2); if until(8, moved) || !fresh(12) { return }
    }
  }

  // MARK: 방 하나
  @discardableResult private func opened(_ room: String) -> Bool {
    if until(200, { text("view") == "room" && text("room") == room && text("ready") == "1" && age() < 15 }) { return true }
    say("실패 \(room) 방이 열리지 않음 — \(brief())"); shot("\(room)-fail"); return false
  }
  private func enter(_ room: String) -> Bool {
    if text("view") != "home" { go(""); until(240) { text("view") == "home" && text("ready") == "1" && age() < 8 }; rest(3) } // 바쁜 맥에서는 쪽을 다시 여는 데 2분이 걸리기도 한다
    let t = Date(); tap(room, 45) { text("view") == "room" }; guard opened(room) else { return false }
    say(String(format: "%@ 방이 열리기까지 %.1f초", room, Date().timeIntervalSince(t))); return true
  }
  /// 소리 장치가 서 있는가. 아이폰은 드물게 멎은 장치를 running이라고 알려서 장치의 시계로 본다
  private func still() -> Bool { if text("audio") != "running" { return true }; let c = number("clock"), w = number("wall"); until(12) { number("wall") > w + 1500 }; return number("clock") == c }
  private func visit(_ room: String) {
    guard enter(room) else { return }
    judge("\(room) 손대기 전에 소리 길이 열려 있다") { until(20) { text("audio") == "running" } && text("flat") == "0" }
    rest(1.5); shot("\(room)-1-pick"); fits("\(room) 고르기")
    // 손길 사이를 비우면 방이 먼저 이끌기 시작하니 살피지 않고 잇달아 쉰다
    breathe(room, room == "curtain" ? 3 : 2); judge("\(room) 만지면 소리가 난다") { until(20) { text("audio") == "running" && number("db") > -70 } }
    until(60) { text("step") == "lead" }; shot("\(room)-2-read"); judge("\(room) 손에서 지금 숨을 읽고 이끈다") { text("step") == "lead" && number("read") > 2.3 }
    let turn = number("turn"), f = number("frames"), w = number("wall"); rest(10)
    judge("\(room) 이끄는 소리가 숨마다 이어진다") { until(20) { text("audio") == "running" && number("db") > -70 && number("turn") > turn } }
    say(String(format: "%@ 1초에 그린 장 %.1f, 결 %@", room, (number("frames") - f) / max(0.1, (number("wall") - w) / 1000), text("quality")))
    judge("\(room) 글자가 골라지지 않는다") { text("picked") == "-" }
    peek(); shot("\(room)-3-lead"); fits("\(room) 이끄는 화면")
    tap("pause") { text("status") == "paused" }; judge("\(room) 멈추면 숨과 소리가 함께 선다") { until(45) { text("status") == "paused" && still() } }
    tap("pause") { text("status") == "running" }; judge("\(room) 이어 가면 함께 이어진다") { until(12) { text("status") == "running" && text("audio") == "running" && !still() } }
    until(90) { number("sec") > 32 }; peek()
    tap("stop") { text("view") == "done" }; judge("\(room) 그만하면 끝 화면이다") { text("view") == "done" }; rest(2); shot("\(room)-4-end"); fits("\(room) 끝 화면")
    if let all = page()["at"] as? [String: Any], let p = all["answer"] as? [NSNumber], p.count == 4 { coord(CGPoint(x: p[0].doubleValue + p[2].doubleValue * 0.26, y: p[1].doubleValue)).tap(); judge("\(room) 물음에 톡 눌러 답한다") { until(100) { text("answer") == "차분해짐" } } }
    tap("homeBtn") { text("view") == "home" }; judge("\(room) 처음으로 가면 세 그림이 다시 움직인다") { until(60) { text("view") == "home" && text("ready") == "1" && !text("clips").contains("멈춤") } }; rest(1); shot("\(room)-5-home")
  }
  /// 만지지 않고 시작한다. 글쇠에만 보이는 단추라 그 단추가 하는 일을 쪽에 시킨다. 소리는 첫 화면에서 방을 누를 때 이미 열렸다
  private func lead(_ room: String) -> Bool {
    guard enter(room) else { return false }
    rest(1); tell("document.querySelector('#begin').click()"); return judge("\(room) 만지지 않고 시작한다") { until(20) { text("step") == "lead" && text("status") == "running" && text("audio") == "running" } }
  }

  // MARK: 유리창
  /// 다른 앱에 갔다 온다. 느린 맥은 홈 단추를 2분 뒤에야 듣기도 해서, 쪽이 가려진 것을 보고 돌아온다
  private func away(_ s: Double) { XCUIDevice.shared.press(.home); if !until(180, { text("hidden") == "1" }) { say("홈 단추가 안 먹음") }; rest(s); safari.activate() }
  /// 숨을 이끌지 않는 방이다. 적고, 걷히고, 다시 서리고, 다른 앱에 다녀오고, 도움 전화를 열고, 눕히고, 밀어서 나온다
  private func pane() {
    guard enter("window") else { return }
    judge("window 손대기 전에 소리 길이 열려 있다") { until(20) { text("audio") == "running" } && text("flat") == "0" }
    judge("window 들어서면 풍경이 한 번 운다") { until(40) { number("rung") >= 1 } }
    until(40) { text("words").contains("적어 보세요") }; rest(1); shot("window-1-frost"); fits("window 서린 창")
    let bells = number("rung") // 풍경은 창 위쪽이 걷히는 5초쯤에 운다. 느린 기계에서는 적은 자리를 보는 사이에 이미 울어 있다
    let y = 0.7; rub(y, 3); shot("window-2-write")
    let wrote = fog((0.5, y), (0.5, 0.92)); judge("window 손끝이 지난 자리만 맑아진다 \(wrote)") { text("wrote") == "1" && wrote.count == 2 && wrote[0] < 0.5 && wrote[1] > 0.6 }
    judge("window 적으면 처음 글과 안내가 물러난다") { until(20) { text("words") == "" } }
    until(200) { number("clear") >= 38 }; rest(2); shot("window-3-night")
    let night = fog((0.5, 0.4), (0.5, 0.9)); judge("window 저절로 다 걷히고 풍경이 운다 \(night)") { number("clear") >= 38 && number("rung") > bells && night.count == 2 && night[0] < 0.1 && night[1] < 0.1 }; fits("window 다 걷힌 밤")
    tell("__keep([0.62,0.5],[0.5,0.6])"); coord(middle).press(forDuration: 12); shot("window-4-breath"); fresh()
    let misty = (page()["most"] as? [NSNumber])?.map { $0.doubleValue } ?? []; tell("__keep()"); judge("window 꾹 누르면 다시 서린다 \(misty)") { misty.count == 2 && misty[0] > 0.5 && misty[1] > 0.5 }
    rest(2); rub(y, 2); away(5); rest(4)
    let after = fog((0.5, y), (0.2, y)); shot("window-5-return")
    let even = after.count == 2 && abs(after[0] - after[1]) < 0.1, night2 = number("clear") >= 38 // 다 걷힌 밤에 떠났으면 밤 그대로다. 적은 자국만 없으면 된다
    judge("window 다른 앱에 다녀오면 적은 것이 없다 \(after)") { until(30) { text("hidden") == "0" && age() < 10 } && even && (night2 || after[0] > 0.9) }
    rub(y, 2); judge("window 다녀와서도 적으면 소리가 난다") { until(20) { text("audio") == "running" } }
    tap("help") { text("sheet") == "near" }; judge("window 도움 전화가 열린다") { text("sheet") == "near" }; rest(2); shot("window-6-help"); tap("close") { text("sheet") == "-" }
    XCUIDevice.shared.orientation = .landscapeLeft; until(30) { size.width > size.height }; rest(6); rub(0.5, 2); shot("window-7-wide"); fits("window 눕힌 창")
    XCUIDevice.shared.orientation = .portrait; until(30) { size.width < size.height }; rest(5); shot("window-8-upright"); fits("window 다시 세운 창")
    if #unavailable(iOS 26.0) { edges(); if text("view") != "room" { guard enter("window") else { return }; rest(2) } }
    swipeBack { text("view") == "home" }; judge("window 뒤로 밀면 첫 화면이다") { text("view") == "home" && alive }; rest(2); shot("window-9-home")
  }
  /// 글은 왼쪽부터 적는다. 화면 끝에서 얼마나 떨어진 자리부터 사파리가 적는 손이 아니라 뒤로 가기로 받는지 잰다
  private func edges() {
    for x in [30.0, 20.0, 12.0] {
      if text("view") != "room" { guard enter("window") else { return }; rest(2) }
      let w = Double(size.width), h = Double(size.height)
      coord(CGPoint(x: x, y: h * 0.45)).press(forDuration: 0.05, thenDragTo: coord(CGPoint(x: w * 0.8, y: h * 0.45)), withVelocity: XCUIGestureVelocity(rawValue: 500), thenHoldForDuration: 0.05)
      rest(3); fresh(12); say("왼쪽 끝에서 \(Int(x))px 안쪽부터 그은 획: \(text("view") == "room" ? "적힌다" : "뒤로 간다")")
      if x == 30 { judge("window 왼쪽 끝 가까이에서 적기 시작해도 방에 머문다") { text("view") == "room" && alive } }
    }
  }
  /// 가로로 천천히 문지른다. y는 화면 높이의 몫(0에서 1)
  private func rub(_ y: Double, _ seconds: Double) {
    let w = Double(size.width), h = Double(size.height), a = CGPoint(x: w * 0.2, y: h * y), b = CGPoint(x: w * 0.8, y: h * y)
    coord(a).press(forDuration: 0.05, thenDragTo: coord(b), withVelocity: XCUIGestureVelocity(rawValue: CGFloat(w * 0.6 / seconds)), thenHoldForDuration: 0.05)
  }
  /// 창의 두 자리에 김이 얼마나 서렸는지. 0이면 맑고 1이면 가득하다
  private func fog(_ a: (Double, Double), _ b: (Double, Double)) -> [Double] {
    asks += 1; tell("window.__seen=[\(asks),...__fog([\(a.0),\(a.1)],[\(b.0),\(b.1)])]")
    var seen: [Double] = [] // 맨 앞은 몇 번째 물음의 답인지. 느린 기계에서는 앞 물음의 답이 아직 남아 있다
    until(40) { seen = (page()["seen"] as? [NSNumber])?.map { $0.doubleValue } ?? []; return seen.first == Double(asks) }
    return seen.first == Double(asks) ? Array(seen.dropFirst()) : []
  }

  // MARK: 앱 밖
  /// 화면이 보이지 않는 동안에도 숨과 소리가 이어졌는지
  private func kept(_ what: String, _ before: [Double], hidden: String = "0") {
    judge(what) { until(20) { text("hidden") == hidden && text("audio") == "running" } && text("status") == "running" && number("sec") - before[0] > 8 && number("clock") - before[1] > 8 && number("turn") > before[2] }
    say(String(format: "그 사이 숨 %.1f초, 소리 %.1f초, 적은 숨 %.0f번", number("sec") - before[0], number("clock") - before[1], number("turn") - before[2]))
  }
  private var now: [Double] { fresh(); return [number("sec"), number("clock"), number("turn")] }
  private func away() {
    guard lead("strings") else { return }
    let a = now; XCUIDevice.shared.press(.home); rest(14); safari.activate(); rest(3); kept("다른 앱에 가 있는 동안에도 숨과 소리가 이어진다", a); shot("away")
  }
  /// 잠금 화면이 읽어 주는 재생 칸의 글자와 단추
  private func card(_ when: String) {
    let tree = board.debugDescription; try? tree.write(toFile: "\(share)/board-\(when).txt", atomically: true, encoding: .utf8)
    let bits = tree.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { ($0.hasPrefix("Slider") || $0.hasPrefix("StaticText") || $0.hasPrefix("Button")) && ($0.contains("label:") || $0.contains("value:")) }
    shot("lock-\(when)"); say("재생 칸(\(when)) 숨 \(text("status")) \(text("sec"))초 — \(bits.prefix(14).map { line -> String in let cut = ["label: ", "value: "].compactMap { line.range(of: $0)?.lowerBound }.min() ?? line.startIndex; return String(line[cut...]) }.joined(separator: " | "))")
  }
  /// 화면을 잠그고 재생 칸을 누른다. 아이폰은 소리가 멎은 쪽을 몇 초 만에 재운다(가상 기기에서 7초). 곧바로 이어 하면 함께 이어지고,
  /// 한참 뒤에 눌러 못 깨어났으면 돌아왔을 때 멈춘 그 자리에 서 있어야 한다
  private func lock() {
    let key = NSSelectorFromString("pressLockButton")
    guard XCUIDevice.shared.responds(to: key) else { say("화면 잠그기를 못 씀"); return }
    if text("step") != "lead" { guard lead("noya") else { return } }
    let a = now; XCUIDevice.shared.perform(key)
    if !until(20, { text("hidden") == "1" }) { say("전원 단추가 안 먹어 다시 누름"); XCUIDevice.shared.perform(key) } // 느린 맥에서는 첫 누름이 사라질 때가 있다
    rest(35); kept("화면을 잠가 두어도 숨과 소리가 이어진다", a, hidden: "1")
    XCUIDevice.shared.perform(key); rest(3)
    let pause = board.buttons["Pause"].firstMatch, play = board.buttons["Play"].firstMatch
    if pause.waitForExistence(timeout: 20) {
      card("playing")
      // 멈춤과 재생은 한자리에 있다. 단추를 이름으로 다시 찾는 사이에 아이폰이 쪽을 재우니, 자리를 적어 두고 사람처럼 잇달아 누른다
      let f = pause.frame, stops = number("stops")
      let place = board.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.midX, dy: f.midY))
      place.tap(); rest(1.5); place.tap()
      judge("잠금 화면에서 멈췄다 곧바로 이어 하면 함께 이어진다", wait: 15) { until(20) { number("stops") > stops && text("status") == "running" && text("audio") == "running" } }; card("again")
      if pause.waitForExistence(timeout: 20) {
        pause.tap(); judge("잠금 화면에서 멈추면 숨도 멈춘다", wait: 15) { until(12) { text("status") == "paused" } }
        let b = now; rest(45); card("paused")
        if play.waitForExistence(timeout: 20) { play.tap() }
        let woke = until(20) { text("status") == "running" && text("audio") == "running" }
        say(woke ? "45초 멈춰 두었다 이어 해도 깨어난다" : "45초 멈춰 두면 아이폰이 쪽을 깨우지 않는다")
        XCUIDevice.shared.press(.home); rest(3); safari.activate(); rest(4)
        judge("돌아오면 숨은 소리가 난 만큼만 흘렀다") { until(30) { text("hidden") == "0" && age() < 10 } && number("sec") - b[0] < number("clock") - b[1] + 3 }
        if text("status") == "paused" { shot("unlock-paused"); tap("pause") { text("status") == "running" } }
        judge("멈춘 자리에서 이어 간다") { until(12) { text("status") == "running" && text("audio") == "running" } && number("sec") - b[0] < number("clock") - b[1] + 3 }
      }
    } else { say("잠금 화면에 멈춤 단추가 없음: \(board.buttons.allElementsBoundByIndex.prefix(12).map { $0.label }.joined(separator: ", "))"); shot("lock-none") }
    if text("hidden") != "0" { XCUIDevice.shared.press(.home); rest(3); safari.activate(); rest(4); kept("잠금을 풀어도 숨과 소리가 이어진다", a) }
    say(String(format: "숨 %.1f초, 소리 %.1f초", number("sec") - a[0], number("clock") - a[1])); shot("unlock")
  }

  // MARK: 뒤로 가기, 시트, 눕히기, 바로 들어온 방
  private func back() {
    guard enter("curtain") else { return }
    rest(1); tap("more") { text("menu") == "1" }; tap("openSound") { text("sheet") == "sound" }; judge("사운드 공간이 열린다") { text("sheet") == "sound" }; rest(1)
    swipeBack { text("sheet") == "-" }; judge("시트를 연 채 뒤로 밀면 시트만 닫힌다") { text("sheet") == "-" && text("view") == "room" && alive }
    tell("document.querySelector('#begin').click()"); until(20) { text("step") == "lead" }; rest(2)
    // 쪽에 시켜 시작한 숨은 손님이 누르지 않고 쌓인 칸이라, 사파리가 고르는 화면을 건너뛰어 첫 화면까지 되돌릴 수 있다. 어느 쪽이든 앱 안이어야 한다
    swipeBack { text("status") == "idle" }; judge("숨 쉬다 뒤로 밀면 앱 안에서 물러난다") { text("status") == "idle" && alive }; say("닿은 곳 \(text("view")) \(text("step"))")
    if text("view") == "room" { swipeBack { text("view") == "home" } }
    judge("그다음은 첫 화면이다") { text("view") == "home" && alive }; shot("back-home")
  }
  private func sheet() {
    guard enter("noya") else { return }
    rest(1); tap("recover") { text("scene") == "recover" }; judge("장면을 누르면 바뀐다") { text("scene") == "recover" }
    tap("more") { text("menu") == "1" }; tap("openSound") { text("sheet") == "sound" }; rest(2)
    if let all = page()["at"] as? [String: Any], let p = all["rain"] as? [NSNumber], p.count == 4 { coord(CGPoint(x: p[0].doubleValue + p[2].doubleValue * 0.1, y: p[1].doubleValue)).tap() }
    judge("비를 고르면 비가 깔리고 무음에서도 들리는 길이 열린다") { until(8) { text("beds") == "rain" && text("audio") == "running" && ["playback", "없음"].contains(text("kind")) } }; shot("sheet-sound")
    tap("close") { text("sheet") == "-" }; judge("닫힌다") { text("sheet") == "-" }; tap("back") { text("view") == "home" }
  }
  private func wide() {
    guard enter("strings") else { return }
    XCUIDevice.shared.orientation = .landscapeLeft; until(20) { size.width > size.height }; rest(6); shot("wide-pick"); fits("눕힌 고르기")
    tell("document.querySelector('#begin').click()"); until(20) { text("step") == "lead" }; rest(3); shot("wide-lead"); fits("눕힌 이끌기"); until(20) { number("breath") > 0 }
    tell("__synkCalmDebug.session.stop()"); until(20) { text("view") == "done" }; rest(3); shot("wide-end"); fits("눕힌 끝 화면")
    go(""); until(90) { text("view") == "home" && text("ready") == "1" }; rest(3); shot("wide-home"); fits("눕힌 첫 화면")
    XCUIDevice.shared.orientation = .portrait; until(20) { size.width < size.height }; rest(4); shot("upright-home"); fits("다시 세운 첫 화면")
  }
  /// 상태 줄과 주소창이 화면의 위아래 끝 빛을 따르는지. 색은 받은 그림에서 잰다(README)
  private func bars() {
    rest(3); shot("bars-home"); guard enter("curtain") else { return }
    rest(5); shot("bars-room"); tell("__synkCalmDebug.app.sheets.show('sound')"); rest(4); shot("bars-sheet")
    tell("__synkCalmDebug.app.sheets.close()"); rest(4); shot("bars-closed"); tell("__synkCalmDebug.app.goHome()"); until(90) { text("view") == "home" && text("ready") == "1" }; rest(4); shot("bars-back")
  }
  /// 주소로 바로 들어온 방은 톡 건드리도록 이끌고, 그 손길로 소리가 열리는지
  private func direct(_ room: String) {
    go("?room=\(room)"); rest(2); guard opened(room) else { return }
    breathe(room, 2); judge("\(room) 쓸거나 누르기만으로는 아이폰이 소리를 열지 않는다(알려진 일)") { text("audio") != "running" }
    judge("\(room) 톡 건드리라고 이끈다") { until(40) { text("words").contains("톡 건드") || text("asked") == "1" } }; shot("\(room)-direct-ask")
    coord(middle).tap(); judge("\(room) 톡 건드리면 소리가 열린다") { until(20) { text("audio") == "running" } }
  }

  func testCalm() throws {
    hurry(); safari.activate(); _ = safari.wait(for: .runningForeground, timeout: 60); rest(6); shot("00-start")
    var hit = -1.0
    for i in 0..<5 where hit < 0 {
      safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 180, dy: 320)).tap(); say("자리 맞춤 누름 \(i + 1)")
      until(8) { let y = number("hitY"); if y >= 0 { hit = y }; return hit >= 0 }
    }
    if hit >= 0 { top = CGFloat(320 - hit) }
    say("자리 \(hit >= 0 ? "맞춤" : "못 맞춤") 위로 \(top)")
    guard until(120, { text("view") == "home" && text("ready") == "1" }) else { say("실패 첫 화면이 열리지 않음 — \(brief())"); shot("00-fail"); return }
    rest(4)
    for word in (env["PLAN"] ?? "home curtain").split(separator: " ").map(String.init) {
      say("── \(word)")
      switch word {
      case "home": shot("home"); judge("첫 화면의 그림들이 움직인다") { until(60) { !text("clips").contains("멈춤") && text("clips") != "-" } }; fits("첫 화면")
      case "bars": bars()
      case "away": away()
      case "lock": lock()
      case "back": back()
      case "sheet": sheet()
      case "wide": wide()
      case "window": pane()
      default: if word.hasPrefix("direct:") { direct(String(word.dropFirst(7))) } else { visit(word) }
      }
    }
    judge("오류가 없다") { text("err") == "-" || ((page()["err"] as? [Any])?.isEmpty ?? false) }
    say("끝")
  }
}
