import XCTest

/// 맥의 노드 대본(brain.mjs)이 파일로 적어 주는 대로 사파리를 진짜 손가락으로 누른다. 무엇을 누를지는 여기서 정하지 않는다.
final class Fingers: XCTestCase {
  private let share = ProcessInfo.processInfo.environment["SHARE"] ?? "/Users/Shared/pulse"
  private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  private let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  override func setUp() { continueAfterFailure = true }

  private func rest(_ s: Double) { Thread.sleep(forTimeInterval: s) }
  private func put(_ name: String, _ body: [String: Any]) {
    guard let d = try? JSONSerialization.data(withJSONObject: body) else { return }
    try? d.write(to: URL(fileURLWithPath: "\(share)/\(name)"), options: .atomic)
  }
  private func order() -> [String: Any]? {
    guard let d = FileManager.default.contents(atPath: "\(share)/cmd.json"), let o = try? JSONSerialization.jsonObject(with: d) else { return nil }
    return o as? [String: Any]
  }
  private func num(_ c: [String: Any], _ k: String, _ d: Double = 0) -> Double { (c[k] as? NSNumber)?.doubleValue ?? d }
  private func at(_ x: Double, _ y: Double) -> XCUICoordinate { safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)) }
  /// 이름이 맞는 단추를 사파리와 시스템 화면에서 찾아 누른다. 못 찾으면 보이는 이름들을 돌려준다
  private func pick(_ labels: [String], _ wait: Double) -> [String: Any] {
    let end = Date().addingTimeInterval(wait)
    repeat {
      for app in [safari, board] {
        for label in labels {
          let want = NSPredicate(format: "label == %@ OR identifier == %@", label, label)
          for kind in [app.buttons, app.cells, app.staticTexts, app.otherElements] {
            let one = kind.matching(want).firstMatch
            if one.exists && one.isHittable { let f = one.frame; one.tap(); return ["picked": label, "x": f.midX, "y": f.midY] }
          }
        }
      }
      rest(0.5)
    } while Date() < end
    // 이름을 하나씩 세면 창이 닫히는 순간 요소가 사라져 시험이 통째로 끝난다. 무엇이 보였는지는 tree가 한 번에 적는다
    return ["picked": "", "names": [String]()]
  }

  func testPulse() throws {
    safari.activate(); _ = safari.wait(for: .runningForeground, timeout: 90); rest(2)
    let f = safari.frame; put("hello.json", ["w": f.width, "h": f.height])
    var last = 0, idle = Date()
    while Date().timeIntervalSince(idle) < 900 {
      guard let c = order(), let id = (c["id"] as? NSNumber)?.intValue, id > last else { rest(0.04); continue }
      last = id; idle = Date(); var out: [String: Any] = ["id": id]
      switch c["do"] as? String ?? "" {
      case "tap": at(num(c, "x"), num(c, "y")).tap()
      case "press": at(num(c, "x"), num(c, "y")).press(forDuration: num(c, "hold", 0.3))
      case "drag":
        at(num(c, "x1"), num(c, "y1")).press(forDuration: num(c, "hold", 0.06), thenDragTo: at(num(c, "x2"), num(c, "y2")), withVelocity: XCUIGestureVelocity(rawValue: CGFloat(num(c, "speed", 700))), thenHoldForDuration: num(c, "stay", 0.02))
      case "away": XCUIDevice.shared.press(.home); rest(num(c, "sec", 6)); safari.activate(); _ = safari.wait(for: .runningForeground, timeout: 30)
      case "type": // 칸에 초점이 없을 때 적으면 시험이 통째로 끝난다. 자판이 서 있을 때만 적는다
        if safari.keyboards.firstMatch.waitForExistence(timeout: 8) { safari.typeText(c["text"] as? String ?? "") } else { out["nokeys"] = true }
      case "pick": pick(c["labels"] as? [String] ?? [], num(c, "wait", 6)).forEach { out[$0.key] = $0.value }
      case "tree":
        try? safari.debugDescription.write(toFile: "\(share)/tree-\(id).txt", atomically: true, encoding: .utf8)
        try? board.debugDescription.write(toFile: "\(share)/tree-\(id)-board.txt", atomically: true, encoding: .utf8)
      case "turn":
        let way = c["way"] as? String ?? "up"
        XCUIDevice.shared.orientation = way == "left" ? .landscapeLeft : way == "right" ? .landscapeRight : .portrait
      case "stop": put("done-\(id).json", out); return
      default: out["unknown"] = true
      }
      out["took"] = Date().timeIntervalSince(idle); put("done-\(id).json", out)
    }
  }
}
