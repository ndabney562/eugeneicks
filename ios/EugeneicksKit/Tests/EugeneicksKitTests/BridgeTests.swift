import XCTest
@testable import EugeneicksKit

final class BridgeMessageTests: XCTestCase {
    private func decode(_ json: String) throws -> BridgeMessage {
        try BridgeMessage.decode(Data(json.utf8))
    }

    func testSimpleMessages() throws {
        XCTAssertEqual(try decode(#"{"type":"ready"}"#), .ready)
        XCTAssertEqual(try decode(#"{"type":"playing"}"#), .playing)
        XCTAssertEqual(try decode(#"{"type":"exit"}"#), .exit)
        XCTAssertEqual(try decode(#"{"type":"openSettings"}"#), .openSettings)
        XCTAssertEqual(try decode(#"{"type":"openGameCenter"}"#), .openGameCenter)
        XCTAssertEqual(try decode(#"{"type":"haptic","kind":"purge"}"#), .haptic(.purge))
        XCTAssertEqual(
            try decode(#"{"type":"fpsGameOver","round":7,"score":4200,"kills":88,"cmeEarned":22,"difficulty":"urgent"}"#),
            .fpsGameOver(round: 7, score: 4200, kills: 88, cmeEarned: 22, difficulty: "urgent")
        )
    }

    func testUnknownTypesAndKindsAreIgnoredNotFatal() throws {
        XCTAssertEqual(try decode(#"{"type":"confetti"}"#), .unknown("confetti"))
        XCTAssertEqual(try decode(#"{"type":"haptic","kind":"earthquake"}"#), .unknown("haptic"))
    }

    func testMalformedJSONThrows() {
        XCTAssertThrowsError(try decode(#"{"kind":"purge"}"#))
        XCTAssertThrowsError(try decode("not json"))
    }

    func testSnapshotAsTheGameSendsIt() throws {
        let json = """
        {"type":"snapshot","version":"v0.31.0 (abc1234)",
         "settings":{"autoAim":false,"sound":true,"music":false,"autoRefill":true,"reducedMotion":false,"character":"kaya","difficulty":"trauma"},
         "pals":[{"id":"eugene","name":"Eugene","short":"EUGENE","blurb":"Honk","price":0,"unlocked":true}],
         "difficulties":[{"id":"urgent","name":"Urgent","blurb":"As intended","bestScore":1200,"bestRound":11,"bestStreak":40}],
         "totals":{"runs":3,"totalKills":250},
         "progress":{"credits":4,"nps":12,"bank":300},
         "achievements":[{"id":"firstKill","name":"Hand Hygiene Compliant","how":"Disinfect a germ","unlocked":true}],
         "atlas":[{"id":"basic","name":"Basic Germ","note":"Round.","kills":30,"need":25,"unlocked":true}],
         "today":{"date":"2026-10-21","mods":[{"id":"fullMoon","name":"Full Moon","icon":"🌕","blurb":"Weird."}],"bestScore":0,"bestRound":0,"finished":0,"firstFinishCme":2},
         "savedShift":null}
        """
        guard case .snapshot(let snap) = try decode(json) else { return XCTFail("expected a snapshot") }
        XCTAssertEqual(snap.version, "v0.31.0 (abc1234)")
        XCTAssertEqual(snap.settings.character, "kaya")
        XCTAssertFalse(snap.settings.autoAim)
        XCTAssertFalse(snap.settings.twinStick, "builds before twin-stick don't send it")
        XCTAssertEqual(snap.difficulty(id: "urgent")?.bestRound, 11)
        XCTAssertEqual(snap.totals.totalKills, 250)
        XCTAssertEqual(snap.today.mods.first?.icon, "🌕")
        XCTAssertNil(snap.savedShift)
    }

    func testOlderGameBuildsWithPicturesStillDecode() throws {
        guard case .snapshot(let snap) = try decode(#"{"type":"snapshot","version":"v0.33.0","art":{"eugene-held":"data:image/png;base64,AA=="}}"#) else { return XCTFail("expected a snapshot") }
        XCTAssertEqual(snap.version, "v0.33.0")
    }

    func testSnapshotWithMissingFieldsFallsBackToEmpty() throws {
        guard case .snapshot(let snap) = try decode(#"{"type":"snapshot"}"#) else { return XCTFail("expected a snapshot") }
        XCTAssertEqual(snap, GameSnapshot())
    }

    func testDecodesWebKitMessageBodies() throws {
        let body: [String: Any] = ["type": "haptic", "kind": "hit"]
        XCTAssertEqual(try BridgeMessage.decode(body: body), .haptic(.hit))
        XCTAssertThrowsError(try BridgeMessage.decode(body: "ready"))
        XCTAssertThrowsError(try BridgeMessage.decode(body: [1, 2]))
    }
}

final class BridgeCommandTests: XCTestCase {
    func testJavaScriptForEachCommand() {
        XCTAssertEqual(BridgeCommand.refresh.javaScript, "window.eugeneicksNative && window.eugeneicksNative.refresh();")
        XCTAssertEqual(BridgeCommand.setSettings(SettingsPatch(character: "ken")).javaScript, #"window.eugeneicksNative && window.eugeneicksNative.setSettings({"character":"ken"});"#)
    }

    func testSettingsSendOnlyWhatChanged() {
        let js = BridgeCommand.setSettings(SettingsPatch(sound: false, difficulty: "walkIn")).javaScript
        XCTAssertEqual(js, #"window.eugeneicksNative && window.eugeneicksNative.setSettings({"difficulty":"walkIn","sound":false});"#)
    }

    func testArgumentsCannotBreakOutOfTheCall() {
        let js = BridgeCommand.setSettings(SettingsPatch(character: #"x"); alert(1); ("#)).javaScript
        XCTAssertEqual(js, #"window.eugeneicksNative && window.eugeneicksNative.setSettings({"character":"x\"); alert(1); ("});"#)
    }

    func testPatchAppliesOnlySetFields() {
        let patched = SettingsPatch(music: false, character: "ken").applied(to: GameSettings())
        XCTAssertFalse(patched.music)
        XCTAssertEqual(patched.character, "ken")
        XCTAssertTrue(patched.sound)
        XCTAssertEqual(patched.difficulty, "urgent")
    }
}

final class HapticTests: XCTestCase {
    func testThrottleDropsRepeatsOfTheSameKind() {
        var throttle = HapticThrottle()
        XCTAssertTrue(throttle.allow(.hit, at: 10))
        XCTAssertFalse(throttle.allow(.hit, at: 10.05))
        XCTAssertTrue(throttle.allow(.purge, at: 10.05), "other kinds aren't held back")
        XCTAssertTrue(throttle.allow(.hit, at: 10.2))
    }

    func testStyles() {
        XCTAssertEqual(HapticKind.death.style, .notification(.error))
        XCTAssertEqual(HapticKind.purge.style, .impact(.heavy))
        XCTAssertEqual(HapticKind.achievement.style, .notification(.success))
    }
}
