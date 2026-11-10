import AVFoundation
import Foundation
import SwiftUI

private let shotMatchMs = 3000.0
private let defaultAspect = 9.0 / 16.0
private let countdownSeconds = 3
/// An open set ends by itself this long after the last rep, so the player never has to walk back to the phone.
private let idleEndMs = 20_000.0
/// A set with no reps at all is stopped after this long.
private let noRepStopMs = 60_000.0

/// Live session state. Camera frames arrive here on the main actor after pose processing.
@MainActor
final class SessionModel: ObservableObject {
    enum Status: Equatable {
        case loading
        case ready
        case unavailable(String)
        case failed(String)
    }

    let drill: Drill
    let side: Side
    let playerName: String?
    let shotTarget: Int?

    @Published private(set) var status: Status = .loading
    @Published private(set) var live: FrameMetrics?
    @Published private(set) var reps: [RepResult] = []
    @Published private(set) var recording = false
    @Published private(set) var notice = ""
    @Published private(set) var goal: Goal?
    @Published private(set) var calibrating = false
    @Published private(set) var posts: [Point] = []
    @Published private(set) var pose: [Int: Point] = [:]
    @Published private(set) var ballBox: CGRect?
    @Published private(set) var aspect = defaultAspect
    /// Seconds left before recording starts, so the player can walk from the phone to the ball.
    @Published private(set) var countdown: Int?
    /// Camera-setup check, updated while no set is running.
    @Published private(set) var framing: Framing?
    /// Spoken cues; the view keeps this in sync with the user's setting.
    var voiceCues = true
    private let speech = AVSpeechSynthesizer()
    private var audioConfigured = false

    let capture = CameraCapture()

    private let onFinish: (SessionRecord) -> Void
    private let detector: RepDetector
    private var tracker: ShotTracker?
    private var pendingShots: [Shot] = []
    private var startedAt = Date()
    private var started = false
    private var countdownTask: Task<Void, Never>?
    /// Solo sets: reps per set chosen by the player (0 = open). Ignored when shotTarget is set.
    @Published var repTarget = 0
    private var lastActivity = 0.0
    private var needsActivityStamp = false
    private var ring: [[Double]] = []
    private var replayCapture: (index: Int, frames: [[Double]], until: Double)?
    private var lastFrameAt = 0.0

    /// Reps that end the set: the battle's shot count, or the player's own target.
    var target: Int? {
        shotTarget ?? (repTarget > 0 ? repTarget : nil)
    }

    init(
        drill: Drill,
        side: Side,
        playerName: String?,
        shotTarget: Int?,
        onFinish: @escaping (SessionRecord) -> Void
    ) {
        self.drill = drill
        self.side = side
        self.playerName = playerName
        self.shotTarget = shotTarget
        self.onFinish = onFinish
        self.detector = RepDetector(drill: drill)
    }

    var ballModelInstalled: Bool {
        capture.ballDetector.isAvailable
    }

    var lastRep: RepResult? {
        reps.last
    }

    var lastShot: RepShot? {
        reps.last { $0.shot != nil }?.shot
    }

    func start() {
        guard !started else { return }
        started = true
        guard CameraCapture.isDeviceAvailable else {
            status = .unavailable("Camera needs a device")
            return
        }
        Task { [weak self] in
            let granted = await AVCaptureDevice.requestAccess(for: .video)
            guard let self else { return }
            guard granted else {
                self.status = .failed("Camera access is off. Allow it in Settings to train.")
                return
            }
            self.capture.start { [weak self] frame in
                self?.handle(frame)
            }
            self.status = .ready
        }
    }

    func stop() {
        countdownTask?.cancel()
        speech.stopSpeaking(at: .immediate)
        guard started else { return }
        capture.stop()
    }

    var hasUnsavedReps: Bool {
        recording && !reps.isEmpty
    }

    func toggleSet() {
        if countdown != nil {
            countdownTask?.cancel()
            countdown = nil
            return
        }
        if recording {
            endSet()
            return
        }
        notice = ""
        calibrating = false
        posts = []
        countdown = countdownSeconds
        say("\(countdownSeconds)")
        countdownTask = Task { [weak self] in
            for remaining in stride(from: countdownSeconds - 1, through: 0, by: -1) {
                try? await Task.sleep(for: .seconds(1))
                guard let self, !Task.isCancelled else { return }
                if remaining == 0 {
                    self.countdown = nil
                    self.say("Go.")
                    self.beginRecording()
                } else {
                    self.countdown = remaining
                    self.say("\(remaining)")
                }
            }
        }
    }

    private func beginRecording() {
        reps = []
        notice = ""
        pendingShots = []
        tracker = goal.map { ShotTracker(goal: $0) }
        detector.reset()
        ring = []
        replayCapture = nil
        needsActivityStamp = true
        startedAt = Date()
        recording = true
    }

    func toggleCalibration() {
        calibrating.toggle()
        posts = []
    }

    func tap(at location: CGPoint, in size: CGSize) {
        guard calibrating else { return }
        let point = AspectFill(viewSize: size, aspect: aspect).toAnalysis(location)
        posts.append(point)
        guard posts.count == 2 else { return }
        let newGoal = goalFromPosts(posts[0], posts[1])
        goal = newGoal
        tracker = ShotTracker(goal: newGoal)
        posts = []
        calibrating = false
    }

    private func handle(_ frame: FrameResult) {
        aspect = frame.aspect
        pose = frame.pose
        ballBox = frame.ballBox

        let metrics = measureFrame(frame.pose, kicking: side)
        live = metrics
        if !recording {
            let check = Framing.check(frame.pose)
            if check != framing { framing = check }
        }

        if recording {
            if needsActivityStamp {
                lastActivity = frame.time
                needsActivityStamp = false
            }
            // Replay: keep a short rolling window of skeleton frames, and extend it a little past each strike.
            if !frame.pose.isEmpty, frame.time - lastFrameAt >= Replay.frameMs {
                lastFrameAt = frame.time
                let flat = Replay.frame(from: frame.pose)
                ring.append(flat)
                if ring.count > Replay.preFrames { ring.removeFirst() }
                replayCapture?.frames.append(flat)
            }
            if let c = replayCapture, frame.time >= c.until { flushCapture() }

            if var rep = detector.push(metrics) {
                flushCapture()
                rep.t = frame.time
                reps.append(rep)
                replayCapture = (rep.index, ring, frame.time + Replay.postMs)
                lastActivity = frame.time
                attachShots()

                let left = target.map { $0 - reps.count }
                let cue = repCue(rep)
                if let left, left <= 0 {
                    endSet(spokenPrefix: cue + " ")
                    return
                }
                say(left == 1 ? cue + " Last one." : cue)
            }
        }

        if let tracker {
            let center = frame.ballBox.map { Point(x: Double($0.midX), y: Double($0.midY)) }
            if let shot = tracker.push(center, t: frame.time), recording {
                pendingShots.append(shot)
                attachShots()
            }
        }

        // Open solo sets end on their own once the player stops.
        if recording, shotTarget == nil {
            let idle = frame.time - lastActivity
            if !reps.isEmpty, idle > idleEndMs {
                endSet()
            } else if reps.isEmpty, idle > noRepStopMs {
                recording = false
                notice = "No reps detected, so the set was stopped. Check framing and try again."
                say("No reps detected. Set stopped.")
            }
        }
    }

    /// Attaches the replay being captured to its rep.
    private func flushCapture() {
        guard let c = replayCapture else { return }
        replayCapture = nil
        if let i = reps.firstIndex(where: { $0.index == c.index }) {
            reps[i].frames = c.frames
        }
    }

    private func endSet(spokenPrefix: String = "") {
        recording = false
        guard !reps.isEmpty else {
            notice = "No reps detected. Check framing and try again."
            return
        }
        flushCapture()
        reps = Replay.keepKey(reps)
        say(spokenPrefix + "Set complete.")
        onFinish(buildSession(drill: drill, side: side, startedAt: startedAt, reps: reps, playerName: playerName))
    }

    /// Play cues even with the silent switch on, and duck the player's music instead of stopping it.
    private func configureAudio() {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [.duckOthers, .mixWithOthers])
    }

    func setVoice(_ on: Bool) {
        voiceCues = on
        if !on { speech.stopSpeaking(at: .immediate) }
    }

    /// Never queues: a late cue is worse than none.
    private func say(_ text: String) {
        guard voiceCues else { return }
        if !audioConfigured {
            configureAudio()
            audioConfigured = true
        }
        speech.stopSpeaking(at: .immediate)
        let utterance = AVSpeechUtterance(string: text)
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate * 1.1
        speech.speak(utterance)
    }

    /// "Rep 3. 82." plus the first metric that missed its target on a weaker rep.
    private func repCue(_ rep: RepResult) -> String {
        let base = "Rep \(rep.index). \(rep.score)."
        if rep.score >= 75 { return base + " Nice." }
        guard let missed = drill.metrics.first(where: { rep.passed[$0.key] == false }) else { return base }
        let label = missed.label.replacingOccurrences(of: #"\s*\(.*\)"#, with: "", options: .regularExpression)
        return base + " Check \(label.lowercased())."
    }

    /// Attaches pending shots to the nearest strike rep within the match window.
    private func attachShots() {
        var current = reps
        var changed = false
        pendingShots = pendingShots.filter { shot in
            guard let index = current.firstIndex(where: {
                $0.shot == nil && abs(($0.t ?? 0) - shot.t) <= shotMatchMs
            }) else {
                return true
            }
            current[index].shot = RepShot(speedKmh: shot.speedKmh, onTarget: shot.onTarget)
            changed = true
            return false
        }
        if changed {
            reps = current
        }
    }
}
