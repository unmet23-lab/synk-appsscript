import UIKit
import XCTest

/// 시키는 대로만 움직이는 손가락. phone.mjs가 cmd.json에 적은 한 가지를 하고 done.json에 적는다. 무엇을 누를지는 여기서 정하지 않는다.
final class Fingers: XCTestCase {
  private let share = ProcessInfo.processInfo.environment["SHARE"] ?? "/Users/Shared/level"
  private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  private let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  override func setUp() { continueAfterFailure = true }

  private func n(_ c: [String: Any], _ k: String, _ d: Double = 0) -> Double { (c[k] as? NSNumber)?.doubleValue ?? d }
  private func at(_ x: Double, _ y: Double) -> XCUICoordinate { safari.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)) }
  private func done(_ id: Int, _ note: String) {
    guard let body = try? JSONSerialization.data(withJSONObject: ["id": id, "note": note]) else { return }
    try? body.write(to: URL(fileURLWithPath: "\(share)/done.json"), options: .atomic)
  }

  /// 시험 도구는 누르기 앞뒤로 화면이 쉬기를 기다린다. 이 앱은 젤리가 늘 조금씩 움직여 한 번 누르는 데 10초에서 100초가 걸린다. 기다리지 않게 한다
  private func hurry() -> Int {
    guard let process: AnyClass = NSClassFromString("XCUIApplicationProcess") else { return -1 }
    let one: @convention(block) (AnyObject, Bool) -> Void = { _, _ in }
    let two: @convention(block) (AnyObject, Bool, Bool) -> Void = { _, _, _ in }
    var off = 0
    if let m = class_getInstanceMethod(process, NSSelectorFromString("waitForQuiescenceIncludingAnimationsIdle:")) { method_setImplementation(m, imp_implementationWithBlock(unsafeBitCast(one, to: AnyObject.self))); off += 1 }
    if let m = class_getInstanceMethod(process, NSSelectorFromString("waitForQuiescenceIncludingAnimationsIdle:isPreEvent:")) { method_setImplementation(m, imp_implementationWithBlock(unsafeBitCast(two, to: AnyObject.self))); off += 1 }
    return off
  }
  /// 이름이 맞는 단추. 사파리 안의 상자와 아이폰의 상자를 다 본다
  private func button(_ names: [String]) -> XCUIElement? {
    for app in [safari, board] {
      for name in names {
        for q in [app.alerts.buttons, app.sheets.buttons, app.buttons] { let b = q[name].firstMatch; if b.exists && b.isHittable { return b } }
      }
    }
    return nil
  }
  private func press(_ key: String) -> Bool {
    let s = NSSelectorFromString(key)
    guard XCUIDevice.shared.responds(to: s) else { return false }
    XCUIDevice.shared.perform(s); return true
  }
  private func labelled(_ id: String, _ names: String) -> XCUIElement { safari.buttons.matching(NSPredicate(format: "identifier == '\(id)' OR label IN {\(names)}")).firstMatch }

  func testHands() throws {
    let off = hurry(); safari.activate(); _ = safari.wait(for: .runningForeground, timeout: 90); done(0, "켜짐 \(off)")
    var last = 0; let end = Date().addingTimeInterval(3300)
    while Date() < end {
      guard let d = FileManager.default.contents(atPath: "\(share)/cmd.json"), let o = try? JSONSerialization.jsonObject(with: d), let c = o as? [String: Any], let id = (c["id"] as? NSNumber)?.intValue, id > last else { Thread.sleep(forTimeInterval: 0.03); continue }
      last = id; var note = "됨"
      switch c["do"] as? String ?? "" {
      case "tap": at(n(c, "x"), n(c, "y")).tap()
      case "double": at(n(c, "x"), n(c, "y")).doubleTap()
      case "taps": for p in (c["list"] as? [[NSNumber]]) ?? [] where p.count > 1 { at(p[0].doubleValue, p[1].doubleValue).tap() }
      case "press": at(n(c, "x"), n(c, "y")).press(forDuration: n(c, "s", 1))
      case "drag": at(n(c, "x"), n(c, "y")).press(forDuration: n(c, "hold", 0.05), thenDragTo: at(n(c, "x2"), n(c, "y2")), withVelocity: XCUIGestureVelocity(rawValue: CGFloat(n(c, "v", 900))), thenHoldForDuration: n(c, "stay", 0.02))
      case "pinch": safari.webViews.firstMatch.pinch(withScale: CGFloat(n(c, "k", 2)), velocity: n(c, "k", 2) > 1 ? 2 : -2)
      case "type":
        if safari.keyboards.firstMatch.waitForExistence(timeout: 8) { safari.typeText(c["text"] as? String ?? "") } else { note = "글자판이 없음" }
      case "keys":
        let k = safari.keyboards.firstMatch; note = k.exists ? "있음 \(Int(k.frame.minY))~\(Int(k.frame.maxY)) 화면 \(Int(safari.frame.height))" : "없음"
      case "edge": // 왼쪽 끝에서 밀어 뒤로 간다(iOS 18). 26부터의 가상 기기에서는 안 먹어서 bar를 쓴다
        let w = Double(safari.frame.width), y = n(c, "y", Double(safari.frame.height) * 0.45) // y를 주면 그 높이에서 민다
        at(1, y).press(forDuration: 0.05, thenDragTo: at(w * 0.86, y))
      case "bar":
        let b = labelled("BackButton", "'Back', '뒤로', '이전'")
        if !b.waitForExistence(timeout: 15) { note = "뒤로 단추 없음" } else if !b.isEnabled { note = "뒤로 단추가 꺼져 있음" } else { b.tap() }
      case "ahead":
        let b = labelled("ForwardButton", "'Forward', '앞으로', '다음'")
        if b.waitForExistence(timeout: 6), b.isEnabled { b.tap() } else {
          let w = Double(safari.frame.width), y = Double(safari.frame.height) * 0.45
          at(w - 1, y).press(forDuration: 0.05, thenDragTo: at(w * 0.14, y)); note = "앞으로 단추가 없어 오른쪽 끝에서 밂"
        }
      case "home": XCUIDevice.shared.press(.home)
      case "back": safari.activate(); _ = safari.wait(for: .runningForeground, timeout: 30)
      case "open": if let u = URL(string: c["url"] as? String ?? "") { XCUIDevice.shared.system.open(u) } else { note = "주소가 아님" }
      case "turn": XCUIDevice.shared.orientation = (c["to"] as? String) == "wide" ? .landscapeLeft : .portrait
      case "lock": if !press("pressLockButton") { note = "잠그기를 못 씀" }
      case "unlock":
        if !press("pressLockButton") { note = "잠그기를 못 씀" } else {
          Thread.sleep(forTimeInterval: 1.5); XCUIDevice.shared.press(.home); Thread.sleep(forTimeInterval: 1.5)
          if safari.state != .runningForeground {
            board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.98)).press(forDuration: 0.05, thenDragTo: board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2)))
            Thread.sleep(forTimeInterval: 1.5)
          }
          safari.activate(); _ = safari.wait(for: .runningForeground, timeout: 20)
        }
      case "alert":
        note = "없음"; let until = Date().addingTimeInterval(6)
        while Date() < until { if let b = button((c["names"] as? [String]) ?? []) { note = "됨"; b.tap(); break }; Thread.sleep(forTimeInterval: 0.4) }
      case "tree": try? safari.debugDescription.write(toFile: "\(share)/tree-\(id).txt", atomically: true, encoding: .utf8)
      case "end": done(id, "끝"); return
      default: note = "모르는 말"
      }
      done(id, note)
    }
  }
}
