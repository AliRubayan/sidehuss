import AVFoundation
import Foundation
import Observation
import Speech

/// Listens and turns Arabic speech into text **on the phone**. No audio ever leaves the device:
/// we require on-device recognition and refuse to fall back to Apple's servers.
@MainActor
@Observable
final class SpeechListener {
    enum State: Equatable {
        case idle
        case listening
        case denied          // mic or speech permission refused
        case unavailable     // this iPhone can't do Arabic on-device; the user can type instead
    }

    private(set) var state: State = .idle
    private(set) var text = ""
    /// 0...1, drives the talk button's pulse.
    private(set) var level: Float = 0

    /// What has been heard so far, every time it changes while listening.
    @ObservationIgnored var onText: ((String) -> Void)?
    /// Listening ended by itself (the recogniser stopped). Not called after `stop()`, which returns the text.
    @ObservationIgnored var onEnd: ((String) -> Void)?
    @ObservationIgnored private var stopping = false

    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "ar-SA"))
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?

    var canListenOnDevice: Bool { recognizer?.supportsOnDeviceRecognition == true }

    func start() async {
        guard state != .listening else { return }
        guard await Self.authorize() else { state = .denied; return }
        guard let recognizer, recognizer.supportsOnDeviceRecognition, recognizer.isAvailable else { state = .unavailable; return }

        text = ""
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
        } catch { state = .unavailable; return }

        let req = SFSpeechAudioBufferRecognitionRequest()
        req.requiresOnDeviceRecognition = true
        req.shouldReportPartialResults = true
        req.addsPunctuation = true
        req.taskHint = .dictation
        request = req

        let input = engine.inputNode
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0),
                         block: Self.tap(req) { [weak self] level in Task { @MainActor in self?.level = level } })
        engine.prepare()
        do { try engine.start() } catch { teardown(); state = .unavailable; return }
        state = .listening

        task = recognizer.recognitionTask(with: req, resultHandler: Self.onResult { [weak self] transcript, finished in
            Task { @MainActor in
                guard let self else { return }
                let listening = self.state == .listening
                if let transcript {
                    self.text = transcript
                    if listening { self.onText?(transcript) }
                }
                if finished {
                    self.teardown()
                    if listening && !self.stopping { self.onEnd?(self.text.trimmingCharacters(in: .whitespacesAndNewlines)) }
                }
            }
        })
    }

    /// Stops listening and returns what was heard. Waits a moment for the last words to land.
    func stop() async -> String {
        guard state == .listening else { return text.trimmingCharacters(in: .whitespacesAndNewlines) }
        stopping = true
        defer { stopping = false }
        request?.endAudio()
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        for _ in 0..<8 where task != nil {
            try? await Task.sleep(for: .milliseconds(100))
        }
        teardown()
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func teardown() {
        if engine.isRunning { engine.stop(); engine.inputNode.removeTap(onBus: 0) }
        task?.cancel()
        task = nil
        request = nil
        level = 0
        if state == .listening { state = .idle }
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private static func authorize() async -> Bool {
        let speech = await withCheckedContinuation { c in
            SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) }
        }
        guard speech == .authorized else { return false }
        return await AVAudioApplication.requestRecordPermission()
    }

    // The audio and speech callbacks run off the main thread, so they are built outside the main actor.
    nonisolated private static func tap(_ req: SFSpeechAudioBufferRecognitionRequest,
                                        level: @escaping @Sendable (Float) -> Void) -> AVAudioNodeTapBlock {
        { buffer, _ in
            req.append(buffer)
            level(rms(buffer))
        }
    }

    nonisolated private static func onResult(_ done: @escaping @Sendable (String?, Bool) -> Void) -> (SFSpeechRecognitionResult?, Error?) -> Void {
        { result, error in
            done(result?.bestTranscription.formattedString, error != nil || (result?.isFinal ?? false))
        }
    }

    nonisolated private static func rms(_ buffer: AVAudioPCMBuffer) -> Float {
        guard let ch = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return 0 }
        var sum: Float = 0
        for i in 0..<Int(buffer.frameLength) { sum += ch[i] * ch[i] }
        return min(1, sqrt(sum / Float(buffer.frameLength)) * 8)
    }
}
