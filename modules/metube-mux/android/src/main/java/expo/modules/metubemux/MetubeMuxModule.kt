package expo.modules.metubemux

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer

/**
 * Container-level helpers for YouTube DASH downloads. Nothing is decoded or
 * re-encoded: samples are copied from the source containers into a new MP4.
 */
class MetubeMuxModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MetubeMux")

    /** Joins downloaded chunk files, in order, into one file. */
    AsyncFunction("concat") { parts: List<String>, output: String ->
      val out = File(toPath(output))
      out.parentFile?.mkdirs()
      FileOutputStream(out, false).use { dst ->
        val buffer = ByteArray(1 shl 20)
        for (part in parts) {
          File(toPath(part)).inputStream().use { src ->
            while (true) {
              val n = src.read(buffer)
              if (n < 0) break
              dst.write(buffer, 0, n)
            }
          }
        }
      }
      out.length().toDouble()
    }

    /** Merges a video-only MP4 and an audio-only MP4 (M4A) into one MP4 without re-encoding. */
    AsyncFunction("mux") { video: String, audio: String, output: String ->
      mux(toPath(video), toPath(audio), toPath(output))
      File(toPath(output)).length().toDouble()
    }
  }

  private fun toPath(uri: String): String =
    if (uri.startsWith("file://")) Uri.parse(uri).path ?: uri else uri

  private fun findTrack(extractor: MediaExtractor, prefix: String): Int {
    for (i in 0 until extractor.trackCount) {
      val mime = extractor.getTrackFormat(i).getString(MediaFormat.KEY_MIME) ?: continue
      if (mime.startsWith(prefix)) return i
    }
    throw IllegalArgumentException("No $prefix track in source")
  }

  private fun mux(videoPath: String, audioPath: String, outputPath: String) {
    val videoExtractor = MediaExtractor()
    val audioExtractor = MediaExtractor()
    var muxer: MediaMuxer? = null
    try {
      videoExtractor.setDataSource(videoPath)
      audioExtractor.setDataSource(audioPath)
      val videoIndex = findTrack(videoExtractor, "video/")
      val audioIndex = findTrack(audioExtractor, "audio/")
      videoExtractor.selectTrack(videoIndex)
      audioExtractor.selectTrack(audioIndex)
      val videoFormat = videoExtractor.getTrackFormat(videoIndex)
      val audioFormat = audioExtractor.getTrackFormat(audioIndex)

      File(outputPath).delete()
      val out = MediaMuxer(outputPath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
      muxer = out
      val videoTrack = out.addTrack(videoFormat)
      val audioTrack = out.addTrack(audioFormat)
      out.start()
      copySamples(videoExtractor, out, videoTrack, bufferSizeFor(videoFormat))
      copySamples(audioExtractor, out, audioTrack, bufferSizeFor(audioFormat))
      out.stop()
    } finally {
      try {
        muxer?.release()
      } catch (e: Exception) {
        // Releasing after a failed start can throw; the source extractors are released below regardless.
      }
      videoExtractor.release()
      audioExtractor.release()
    }
  }

  private fun bufferSizeFor(format: MediaFormat): Int {
    val declared = if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE) else 0
    // 1080p keyframes can be several MB; leave generous headroom.
    return maxOf(declared, 8 shl 20)
  }

  private fun copySamples(extractor: MediaExtractor, muxer: MediaMuxer, track: Int, bufferSize: Int) {
    val buffer = ByteBuffer.allocateDirect(bufferSize)
    val info = MediaCodec.BufferInfo()
    while (true) {
      buffer.clear()
      val size = extractor.readSampleData(buffer, 0)
      if (size < 0) break
      info.offset = 0
      info.size = size
      info.presentationTimeUs = extractor.sampleTime
      info.flags = if ((extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC) != 0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0
      muxer.writeSampleData(track, buffer, info)
      if (!extractor.advance()) break
    }
  }
}
