// SPDX-License-Identifier: AGPL-3.0-only
// A child of the local recording engine. The only stream output is .audio.
// stdout is reserved for 16 kHz, mono, signed little-endian 16-bit PCM.
import Foundation
import Darwin
import CoreMedia
import AudioToolbox
import ScreenCaptureKit

private func logMessage(_ text: String) {
    FileHandle.standardError.write(Data((text + "\n").utf8))
}

private func captureError(_ error: Error) -> Int32 {
    if (error as NSError).code == SCStreamError.Code.userDeclined.rawValue {
        logMessage("Allow Hex Helper in System Settings → Privacy & Security → Screen & System Audio Recording (Screen Recording on older macOS), then reopen the app.")
        return 77
    }
    logMessage("System audio unavailable: \(error.localizedDescription)")
    return 1
}

private func configuration() -> SCStreamConfiguration {
    let config = SCStreamConfiguration()
    config.capturesAudio = true
    config.excludesCurrentProcessAudio = true
    config.sampleRate = 16_000
    config.channelCount = 1
    // A display filter is required by ScreenCaptureKit on macOS 13.
    // Avoid unnecessary rendering work. We never register a video output.
    config.width = 16
    config.height = 16
    config.minimumFrameInterval = CMTime(value: 1, timescale: 1)
    config.showsCursor = false
    return config
}

private enum PCM {
    static func signed16(_ value: Float) -> Int16 {
        guard value.isFinite else { return 0 }
        let scaled = (value * 32768).rounded()
        return Int16(min(32767, max(-32768, scaled))).littleEndian
    }

    static func convert(_ sample: CMSampleBuffer) throws -> [Int16] {
        let count = CMSampleBufferGetNumSamples(sample)
        guard count > 0 else { return [] }
        guard let description = CMSampleBufferGetFormatDescription(sample),
              let format = CMAudioFormatDescriptionGetStreamBasicDescription(description)?.pointee,
              format.mFormatID == kAudioFormatLinearPCM, format.mSampleRate == 16_000,
              format.mChannelsPerFrame == 1, format.mFormatFlags & kAudioFormatFlagIsBigEndian == 0
        else { throw Failure.unexpectedFormat }
        let floats = format.mFormatFlags & kAudioFormatFlagIsFloat != 0
        let signed = format.mFormatFlags & kAudioFormatFlagIsSignedInteger != 0
        let stride = Int(format.mBytesPerFrame)
        guard (floats && format.mBitsPerChannel == 32 && stride == 4) ||
              (signed && !floats && format.mBitsPerChannel == 16 && stride == 2)
        else { throw Failure.unexpectedFormat }

        return try sample.withAudioBufferList(flags: .audioBufferListAssure16ByteAlignment) { buffers, _ in
            guard buffers.count == 1, buffers[0].mNumberChannels == 1,
                  Int(buffers[0].mDataByteSize) >= count * stride, let ptr = buffers[0].mData
            else { throw Failure.unexpectedFormat }
            if floats {
                let samples = UnsafeBufferPointer(start: ptr.assumingMemoryBound(to: Float.self), count: count)
                return samples.map(signed16)
            }
            return Array(UnsafeBufferPointer(start: ptr.assumingMemoryBound(to: Int16.self), count: count))
        }
    }

    enum Failure: Error { case unexpectedFormat }

    // Numeric conversion and byte-order checks only. No stream or device discovery.
    static func check() -> Bool {
        let config = configuration()
        let bytes = [signed16(-1), signed16(0), signed16(1), signed16(.nan)].withUnsafeBytes { Array($0) }
        return config.capturesAudio && config.sampleRate == 16_000 && config.channelCount == 1
            && bytes == [0, 128, 0, 0, 255, 127, 0, 0]
    }
}

private final class AudioOutput: NSObject, SCStreamOutput, SCStreamDelegate {
    private let completion: AsyncStream<Int32>.Continuation

    init(_ completion: AsyncStream<Int32>.Continuation) {
        self.completion = completion
        super.init()
    }

    func finish(_ code: Int32) {
        completion.yield(code)
        completion.finish()
    }

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        finish(captureError(error))
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer,
                of type: SCStreamOutputType) {
        guard type == .audio, CMSampleBufferIsValid(sample), CMSampleBufferDataIsReady(sample) else { return }
        do {
            let pcm = try PCM.convert(sample)
            pcm.withUnsafeBytes { bytes in
                guard let base = bytes.baseAddress else { return }
                var offset = 0
                while offset < bytes.count {
                    let n = Darwin.write(STDOUT_FILENO, base.advanced(by: offset), bytes.count - offset)
                    if n > 0 { offset += n; continue }
                    if n < 0 && errno == EINTR { continue }
                    finish(n < 0 && errno == EPIPE ? 0 : 1)
                    return
                }
            }
        } catch {
            logMessage("ScreenCaptureKit did not return valid 16 kHz mono PCM.")
            finish(1)
        }
    }
}

@main
private struct SystemAudio {
    static func main() async {
        let args = Array(CommandLine.arguments.dropFirst())
        if args == ["--self-test"] {
            guard PCM.check() else { logMessage("PCM format check failed."); exit(1) }
            logMessage("PASS · system audio · 16000 Hz mono S16LE · no devices opened")
            return
        }
        guard args == ["--capture"], isatty(STDOUT_FILENO) == 0 else {
            logMessage("Use --self-test or start system capture through Hex Helper.")
            exit(64)
        }
        // Keep writes interruptible. The reader closing the pipe is a normal stop.
        signal(SIGPIPE, SIG_IGN)
        do {
            let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
            guard let display = content.displays.first else {
                logMessage("System audio needs a display in the active macOS session.")
                exit(1)
            }
            let filter = SCContentFilter(display: display, excludingWindows: [])
            var continuation: AsyncStream<Int32>.Continuation!
            let completion = AsyncStream<Int32>(bufferingPolicy: .bufferingOldest(1)) { continuation = $0 }
            let output = AudioOutput(continuation)
            let stream = SCStream(filter: filter, configuration: configuration(), delegate: output)
            let queue = DispatchQueue(label: "com.tihulu.hex-helper.system-audio", qos: .userInitiated)
            try stream.addStreamOutput(output, type: .audio, sampleHandlerQueue: queue)
            try await stream.startCapture()
            // Check for a disconnected reader even if the system is silent.
            let watchdog = DispatchSource.makeTimerSource(queue: queue)
            watchdog.schedule(deadline: .now() + 1, repeating: 1)
            watchdog.setEventHandler {
                var fd = pollfd(fd: STDOUT_FILENO, events: 0, revents: 0)
                if getppid() == 1 || (poll(&fd, 1, 0) > 0 && fd.revents != 0) { output.finish(0) }
            }
            watchdog.resume()
            var status: Int32 = 0
            for await code in completion { status = code; break }
            watchdog.cancel()
            try? await stream.stopCapture()
            exit(status)
        } catch {
            exit(captureError(error))
        }
    }
}
