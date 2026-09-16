import AVFoundation
import ExpoModulesCore

/// Container-level helpers for YouTube DASH downloads. Nothing is decoded or
/// re-encoded: the video and audio tracks are placed in a composition and
/// exported with the passthrough preset.
public class MetubeMuxModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MetubeMux")

    /// Joins downloaded chunk files, in order, into one file.
    AsyncFunction("concat") { (parts: [String], output: String) -> Double in
      let outputURL = Self.url(output)
      try? FileManager.default.removeItem(at: outputURL)
      try FileManager.default.createDirectory(at: outputURL.deletingLastPathComponent(), withIntermediateDirectories: true)
      guard FileManager.default.createFile(atPath: outputURL.path, contents: nil) else {
        throw MuxError("Could not create \(outputURL.path)")
      }
      let handle = try FileHandle(forWritingTo: outputURL)
      defer { try? handle.close() }
      for part in parts {
        let input = try FileHandle(forReadingFrom: Self.url(part))
        defer { try? input.close() }
        while true {
          let chunk = input.readData(ofLength: 1 << 20)
          if chunk.isEmpty { break }
          handle.write(chunk)
        }
      }
      let size = (try? FileManager.default.attributesOfItem(atPath: outputURL.path)[.size] as? NSNumber)?.doubleValue ?? 0
      return size
    }

    /// Merges a video-only MP4 and an audio-only MP4 (M4A) into one MP4 without re-encoding.
    AsyncFunction("mux") { (video: String, audio: String, output: String, promise: Promise) in
      let outputURL = Self.url(output)
      try? FileManager.default.removeItem(at: outputURL)

      let videoAsset = AVURLAsset(url: Self.url(video))
      let audioAsset = AVURLAsset(url: Self.url(audio))
      let composition = AVMutableComposition()

      do {
        guard let videoTrack = videoAsset.tracks(withMediaType: .video).first else {
          throw MuxError("No video track in source")
        }
        guard let audioTrack = audioAsset.tracks(withMediaType: .audio).first else {
          throw MuxError("No audio track in source")
        }
        guard
          let videoComp = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
          let audioComp = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
        else {
          throw MuxError("Could not create composition tracks")
        }
        let videoRange = CMTimeRange(start: .zero, duration: videoAsset.duration)
        let audioDuration = CMTimeMinimum(audioAsset.duration, videoAsset.duration)
        try videoComp.insertTimeRange(videoRange, of: videoTrack, at: .zero)
        try audioComp.insertTimeRange(CMTimeRange(start: .zero, duration: audioDuration), of: audioTrack, at: .zero)
        videoComp.preferredTransform = videoTrack.preferredTransform
      } catch {
        promise.reject("E_MUX", error.localizedDescription)
        return
      }

      guard let export = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetPassthrough) else {
        promise.reject("E_MUX", "Passthrough export unavailable")
        return
      }
      export.outputURL = outputURL
      export.outputFileType = .mp4
      export.shouldOptimizeForNetworkUse = true
      export.exportAsynchronously {
        if export.status == .completed {
          let size = (try? FileManager.default.attributesOfItem(atPath: outputURL.path)[.size] as? NSNumber)?.doubleValue ?? 0
          promise.resolve(size)
        } else {
          promise.reject("E_MUX", export.error?.localizedDescription ?? "Export failed (\(export.status.rawValue))")
        }
      }
    }
  }

  private static func url(_ value: String) -> URL {
    if let parsed = URL(string: value), parsed.scheme != nil {
      return parsed
    }
    return URL(fileURLWithPath: value)
  }
}

struct MuxError: Error, LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}
