package com.wamda.studio;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.Image;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;

/**
 * Hardware-accelerated, frame-accurate H.264 + optional AAC MP4 encoder
 * with zero external dependencies and zero watermarks.
 */
public class Mp4Encoder {
    private static final String TAG = "WamdaMp4Encoder";
    private static final String VIDEO_MIME = "video/avc";
    private static final String AUDIO_MIME = "audio/mp4a-latm";
    private static final long TIMEOUT_US = 10000L;

    private final Context context;
    private String outputFileName;
    private int width;
    private int height;
    private int fps;
    private long frameIndex = 0;

    private File tempVideoFile;
    private File tempWavFile;
    private MediaCodec videoCodec;
    private MediaMuxer videoMuxer;
    private MediaCodec.BufferInfo videoBufInfo;
    private int videoTrackIndex = -1;
    private boolean muxerStarted = false;
    private int[] argbBuffer;
    private boolean active = false;

    public Mp4Encoder(Context context) {
        this.context = context.getApplicationContext();
    }

    public synchronized boolean begin(String fileName, int w, int h, int fpsVal, int bitrate) {
        cancel();
        try {
            this.outputFileName = (fileName != null && !fileName.isEmpty()) ? fileName : ("Wamda_" + System.currentTimeMillis() + ".mp4");
            // H.264 strictly requires even dimensions
            this.width = Math.max(16, (w / 2) * 2);
            this.height = Math.max(16, (h / 2) * 2);
            this.fps = Math.max(12, Math.min(60, fpsVal));
            this.frameIndex = 0;
            this.videoTrackIndex = -1;
            this.muxerStarted = false;
            this.argbBuffer = new int[this.width * this.height];

            File cacheDir = context.getCacheDir();
            tempVideoFile = new File(cacheDir, "wamda_tmp_v.mp4");
            if (tempVideoFile.exists()) tempVideoFile.delete();
            tempWavFile = null;

            MediaFormat format = MediaFormat.createVideoFormat(VIDEO_MIME, this.width, this.height);
            format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible);
            format.setInteger(MediaFormat.KEY_BIT_RATE, Math.max(1000000, bitrate));
            format.setInteger(MediaFormat.KEY_FRAME_RATE, this.fps);
            format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);

            videoCodec = MediaCodec.createEncoderByType(VIDEO_MIME);
            videoCodec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            videoCodec.start();

            videoBufInfo = new MediaCodec.BufferInfo();
            videoMuxer = new MediaMuxer(tempVideoFile.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            active = true;
            return true;
        } catch (Throwable t) {
            Log.e(TAG, "begin failed", t);
            cancel();
            return false;
        }
    }

    public synchronized boolean pushFrameDataUrl(String dataUrl) {
        if (!active || videoCodec == null) return false;
        try {
            int comma = dataUrl.indexOf(',');
            String b64 = comma >= 0 ? dataUrl.substring(comma + 1) : dataUrl;
            byte[] jpegBytes = Base64.decode(b64, Base64.DEFAULT);
            Bitmap bmp = BitmapFactory.decodeByteArray(jpegBytes, 0, jpegBytes.length);
            if (bmp == null) return false;
            if (bmp.getWidth() != width || bmp.getHeight() != height) {
                Bitmap scaled = Bitmap.createScaledBitmap(bmp, width, height, true);
                bmp.recycle();
                bmp = scaled;
            }
            bmp.getPixels(argbBuffer, 0, width, 0, 0, width, height);
            bmp.recycle();

            int inIdx = videoCodec.dequeueInputBuffer(TIMEOUT_US);
            int retries = 0;
            while (inIdx < 0 && retries < 20) {
                drainVideo(false);
                inIdx = videoCodec.dequeueInputBuffer(TIMEOUT_US);
                retries++;
            }
            if (inIdx < 0) {
                Log.w(TAG, "Input buffer unavailable");
                return false;
            }

            Image img = videoCodec.getInputImage(inIdx);
            if (img != null) {
                fillImageYUV420(img, argbBuffer, width, height);
                long ptsUs = (frameIndex * 1000000L) / fps;
                videoCodec.queueInputBuffer(inIdx, 0, width * height * 3 / 2, ptsUs, 0);
                frameIndex++;
            } else {
                // Fallback bytebuffer YUV420SemiPlanar
                ByteBuffer inBuf = videoCodec.getInputBuffer(inIdx);
                if (inBuf != null) {
                    inBuf.clear();
                    writeNV12(inBuf, argbBuffer, width, height);
                    long ptsUs = (frameIndex * 1000000L) / fps;
                    videoCodec.queueInputBuffer(inIdx, 0, width * height * 3 / 2, ptsUs, 0);
                    frameIndex++;
                }
            }

            drainVideo(false);
            return true;
        } catch (Throwable t) {
            Log.e(TAG, "pushFrame failed", t);
            return false;
        }
    }

    public synchronized boolean beginWavFile() {
        try {
            tempWavFile = new File(context.getCacheDir(), "wamda_tmp_a.wav");
            if (tempWavFile.exists()) tempWavFile.delete();
            return true;
        } catch (Throwable t) {
            Log.e(TAG, "beginWavFile failed", t);
            tempWavFile = null;
            return false;
        }
    }

    public synchronized boolean appendWavChunkBase64(String b64) {
        if (b64 == null || b64.isEmpty()) return true;
        try {
            if (tempWavFile == null) {
                tempWavFile = new File(context.getCacheDir(), "wamda_tmp_a.wav");
            }
            byte[] chunk = Base64.decode(b64, Base64.DEFAULT);
            try (FileOutputStream fos = new FileOutputStream(tempWavFile, true)) {
                fos.write(chunk);
            }
            return true;
        } catch (Throwable t) {
            Log.e(TAG, "appendWavChunk failed", t);
            return false;
        }
    }

    public synchronized boolean attachWavBase64(String b64) {
        if (!beginWavFile()) return false;
        return appendWavChunkBase64(b64);
    }

    public synchronized String finishAndSaveToGallery() {
        if (!active || videoCodec == null) return "ERR:Encoder not active";
        try {
            // Signal End of Stream to video encoder
            int inIdx = videoCodec.dequeueInputBuffer(TIMEOUT_US * 5);
            if (inIdx >= 0) {
                long ptsUs = (frameIndex * 1000000L) / fps;
                videoCodec.queueInputBuffer(inIdx, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
            }
            drainVideo(true);

            try { videoCodec.stop(); } catch (Throwable ignored) {}
            try { videoCodec.release(); } catch (Throwable ignored) {}
            videoCodec = null;

            if (muxerStarted && videoMuxer != null) {
                try { videoMuxer.stop(); } catch (Throwable ignored) {}
            }
            if (videoMuxer != null) {
                try { videoMuxer.release(); } catch (Throwable ignored) {}
                videoMuxer = null;
            }
            active = false;

            // Optional AAC mux pass if audio WAV was attached
            File finalLocalMp4 = tempVideoFile;
            File muxedFile = null;
            if (tempWavFile != null && tempWavFile.exists() && tempWavFile.length() > 44) {
                try {
                    muxedFile = new File(context.getCacheDir(), "wamda_muxed.mp4");
                    if (muxedFile.exists()) muxedFile.delete();
                    boolean muxOk = muxVideoWithWavAsAac(tempVideoFile, tempWavFile, muxedFile);
                    if (muxOk && muxedFile.exists() && muxedFile.length() > 1000) {
                        finalLocalMp4 = muxedFile;
                    }
                } catch (Throwable t) {
                    Log.w(TAG, "AAC mux fallback to video-only MP4", t);
                }
            }

            // Save to Android Gallery (MediaStore)
            String uriStr = saveFileToGallery(finalLocalMp4, outputFileName);

            // Clean up temp files
            safeDelete(tempVideoFile);
            safeDelete(tempWavFile);
            safeDelete(muxedFile);
            tempVideoFile = null;
            tempWavFile = null;
            return uriStr;
        } catch (Throwable t) {
            Log.e(TAG, "finish failed", t);
            cancel();
            return "ERR:" + t.getMessage();
        }
    }

    public synchronized void cancel() {
        active = false;
        if (videoCodec != null) {
            try { videoCodec.stop(); } catch (Throwable ignored) {}
            try { videoCodec.release(); } catch (Throwable ignored) {}
            videoCodec = null;
        }
        if (videoMuxer != null) {
            if (muxerStarted) {
                try { videoMuxer.stop(); } catch (Throwable ignored) {}
            }
            try { videoMuxer.release(); } catch (Throwable ignored) {}
            videoMuxer = null;
        }
        muxerStarted = false;
        safeDelete(tempVideoFile);
        safeDelete(tempWavFile);
        tempVideoFile = null;
        tempWavFile = null;
    }

    private void drainVideo(boolean eos) {
        if (videoCodec == null || videoMuxer == null) return;
        int idle = 0;
        while (true) {
            int outIdx = videoCodec.dequeueOutputBuffer(videoBufInfo, TIMEOUT_US);
            if (outIdx == MediaCodec.INFO_TRY_AGAIN_LATER) {
                if (!eos || ++idle > 25) break;
            } else if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                if (!muxerStarted) {
                    videoTrackIndex = videoMuxer.addTrack(videoCodec.getOutputFormat());
                    videoMuxer.start();
                    muxerStarted = true;
                }
            } else if (outIdx >= 0) {
                idle = 0;
                ByteBuffer outBuf = videoCodec.getOutputBuffer(outIdx);
                if (outBuf != null && (videoBufInfo.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0
                        && videoBufInfo.size > 0 && muxerStarted) {
                    outBuf.position(videoBufInfo.offset);
                    outBuf.limit(videoBufInfo.offset + videoBufInfo.size);
                    videoMuxer.writeSampleData(videoTrackIndex, outBuf, videoBufInfo);
                }
                boolean isEos = (videoBufInfo.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
                videoCodec.releaseOutputBuffer(outIdx, false);
                if (isEos) break;
            }
        }
    }

    private boolean muxVideoWithWavAsAac(File videoMp4, File wavFile, File outMp4) throws Exception {
        // Parse standard 44-byte PCM16 WAV header
        byte[] hdr = new byte[44];
        try (FileInputStream fis = new FileInputStream(wavFile)) {
            if (fis.read(hdr) != 44) return false;
        }
        int channels = readLE16(hdr, 22);
        int sampleRate = readLE32(hdr, 24);
        int bitsPerSample = readLE16(hdr, 34);
        if (bitsPerSample != 16 || channels < 1 || channels > 2 || sampleRate < 8000) return false;

        MediaExtractor vExt = new MediaExtractor();
        vExt.setDataSource(videoMp4.getAbsolutePath());
        int vTrackSrc = -1;
        MediaFormat vFormat = null;
        for (int i = 0; i < vExt.getTrackCount(); i++) {
            MediaFormat f = vExt.getTrackFormat(i);
            String m = f.getString(MediaFormat.KEY_MIME);
            if (m != null && m.startsWith("video/")) {
                vTrackSrc = i;
                vFormat = f;
                break;
            }
        }
        if (vTrackSrc < 0) { vExt.release(); return false; }

        MediaFormat aEncFmt = MediaFormat.createAudioFormat(AUDIO_MIME, sampleRate, channels);
        aEncFmt.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
        aEncFmt.setInteger(MediaFormat.KEY_BIT_RATE, 128000);
        aEncFmt.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384);

        MediaCodec aCodec = MediaCodec.createEncoderByType(AUDIO_MIME);
        aCodec.configure(aEncFmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        aCodec.start();

        MediaMuxer muxer = new MediaMuxer(outMp4.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        int outVTrack = muxer.addTrack(vFormat);
        int outATrack = -1;
        boolean started = false;

        // First drain audio encoder until output format is ready, buffering samples into muxer after start
        // To keep memory tiny & deterministic, we encode AAC to a temporary raw file? No, MediaMuxer can wait!
        // We simply pass WAV through AAC encoder first into temp audio mp4, then mux both MP4 tracks!
        muxer.release();
        File tmpAacMp4 = new File(context.getCacheDir(), "wamda_tmp_a.mp4");
        if (tmpAacMp4.exists()) tmpAacMp4.delete();
        MediaMuxer aMux = new MediaMuxer(tmpAacMp4.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        MediaCodec.BufferInfo aInfo = new MediaCodec.BufferInfo();
        boolean aMuxStarted = false;
        int aTrackTmp = -1;

        long bytesPerSample = channels * 2L;
        long totalPcmBytes = 0;
        boolean inputDone = false;
        byte[] pcmChunk = new byte[4096];

        try (FileInputStream fis = new FileInputStream(wavFile)) {
            long skipped = fis.skip(44);
            while (true) {
                if (!inputDone) {
                    int inIdx = aCodec.dequeueInputBuffer(TIMEOUT_US);
                    if (inIdx >= 0) {
                        int read = fis.read(pcmChunk);
                        long ptsUs = (totalPcmBytes / bytesPerSample) * 1000000L / sampleRate;
                        if (read <= 0) {
                            aCodec.queueInputBuffer(inIdx, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            inputDone = true;
                        } else {
                            ByteBuffer ib = aCodec.getInputBuffer(inIdx);
                            ib.clear();
                            ib.put(pcmChunk, 0, read);
                            aCodec.queueInputBuffer(inIdx, 0, read, ptsUs, 0);
                            totalPcmBytes += read;
                        }
                    }
                }
                int outIdx = aCodec.dequeueOutputBuffer(aInfo, TIMEOUT_US);
                if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    if (!aMuxStarted) {
                        aTrackTmp = aMux.addTrack(aCodec.getOutputFormat());
                        aMux.start();
                        aMuxStarted = true;
                    }
                } else if (outIdx >= 0) {
                    ByteBuffer ob = aCodec.getOutputBuffer(outIdx);
                    if (ob != null && (aInfo.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && aInfo.size > 0 && aMuxStarted) {
                        ob.position(aInfo.offset);
                        ob.limit(aInfo.offset + aInfo.size);
                        aMux.writeSampleData(aTrackTmp, ob, aInfo);
                    }
                    boolean eos = (aInfo.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
                    aCodec.releaseOutputBuffer(outIdx, false);
                    if (eos) break;
                } else if (inputDone && outIdx == MediaCodec.INFO_TRY_AGAIN_LATER) {
                    break;
                }
            }
        }
        try { aCodec.stop(); } catch (Throwable ignored) {}
        try { aCodec.release(); } catch (Throwable ignored) {}
        if (aMuxStarted) { try { aMux.stop(); } catch (Throwable ignored) {} }
        aMux.release();

        // Now mux video MP4 + AAC MP4 cleanly
        MediaExtractor aExt = new MediaExtractor();
        aExt.setDataSource(tmpAacMp4.getAbsolutePath());
        int aTrackSrc = -1;
        MediaFormat aFmtFinal = null;
        for (int i = 0; i < aExt.getTrackCount(); i++) {
            MediaFormat f = aExt.getTrackFormat(i);
            String m = f.getString(MediaFormat.KEY_MIME);
            if (m != null && m.startsWith("audio/")) { aTrackSrc = i; aFmtFinal = f; break; }
        }
        if (aTrackSrc < 0) { vExt.release(); aExt.release(); safeDelete(tmpAacMp4); return false; }

        MediaMuxer finalMux = new MediaMuxer(outMp4.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        int fv = finalMux.addTrack(vFormat);
        int fa = finalMux.addTrack(aFmtFinal);
        finalMux.start();

        ByteBuffer copyBuf = ByteBuffer.allocate(512 * 1024);
        MediaCodec.BufferInfo bi = new MediaCodec.BufferInfo();

        // Copy video samples
        vExt.selectTrack(vTrackSrc);
        while (true) {
            copyBuf.clear();
            int sz = vExt.readSampleData(copyBuf, 0);
            if (sz < 0) break;
            bi.offset = 0;
            bi.size = sz;
            bi.presentationTimeUs = vExt.getSampleTime();
            bi.flags = vExt.getSampleFlags();
            finalMux.writeSampleData(fv, copyBuf, bi);
            vExt.advance();
        }
        // Copy audio samples
        aExt.selectTrack(aTrackSrc);
        while (true) {
            copyBuf.clear();
            int sz = aExt.readSampleData(copyBuf, 0);
            if (sz < 0) break;
            bi.offset = 0;
            bi.size = sz;
            bi.presentationTimeUs = aExt.getSampleTime();
            bi.flags = aExt.getSampleFlags();
            finalMux.writeSampleData(fa, copyBuf, bi);
            aExt.advance();
        }

        finalMux.stop();
        finalMux.release();
        vExt.release();
        aExt.release();
        safeDelete(tmpAacMp4);
        return true;
    }

    private String saveFileToGallery(File mp4File, String displayName) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.Video.Media.DISPLAY_NAME, displayName);
            cv.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
            cv.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/WamdaStudio");
            cv.put(MediaStore.Video.Media.IS_PENDING, 1);

            ContentResolver cr = context.getContentResolver();
            Uri uri = cr.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) throw new Exception("Failed to create MediaStore entry");

            try (ParcelFileDescriptor pfd = cr.openFileDescriptor(uri, "w");
                 OutputStream os = new FileOutputStream(pfd.getFileDescriptor());
                 InputStream is = new FileInputStream(mp4File)) {
                byte[] buf = new byte[32768];
                int n;
                while ((n = is.read(buf)) > 0) os.write(buf, 0, n);
                os.flush();
            }

            cv.clear();
            cv.put(MediaStore.Video.Media.IS_PENDING, 0);
            cr.update(uri, cv, null, null);
            return uri.toString();
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "WamdaStudio");
            if (!dir.exists()) dir.mkdirs();
            File dst = new File(dir, displayName);
            try (InputStream is = new FileInputStream(mp4File); OutputStream os = new FileOutputStream(dst)) {
                byte[] buf = new byte[32768];
                int n;
                while ((n = is.read(buf)) > 0) os.write(buf, 0, n);
            }
            return Uri.fromFile(dst).toString();
        }
    }

    private static void fillImageYUV420(Image img, int[] argb, int w, int h) {
        Image.Plane[] planes = img.getPlanes();
        ByteBuffer yBuf = planes[0].getBuffer();
        ByteBuffer uBuf = planes[1].getBuffer();
        ByteBuffer vBuf = planes[2].getBuffer();

        int yRowStride = planes[0].getRowStride();
        int yPixStride = planes[0].getPixelStride();
        int uRowStride = planes[1].getRowStride();
        int uPixStride = planes[1].getPixelStride();
        int vRowStride = planes[2].getRowStride();
        int vPixStride = planes[2].getPixelStride();

        for (int j = 0; j < h; j++) {
            int rowOff = j * w;
            int yBase = j * yRowStride;
            int uvRow = j >> 1;
            for (int i = 0; i < w; i++) {
                int c = argb[rowOff + i];
                int r = (c >> 16) & 0xFF;
                int g = (c >> 8) & 0xFF;
                int b = c & 0xFF;
                int y = ((66 * r + 129 * g + 25 * b + 128) >> 8) + 16;
                yBuf.put(yBase + i * yPixStride, (byte) clamp(y));
                if ((j & 1) == 0 && (i & 1) == 0) {
                    int u = ((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128;
                    int v = ((112 * r - 94 * g - 18 * b + 128) >> 8) + 128;
                    int uvCol = i >> 1;
                    uBuf.put(uvRow * uRowStride + uvCol * uPixStride, (byte) clamp(u));
                    vBuf.put(uvRow * vRowStride + uvCol * vPixStride, (byte) clamp(v));
                }
            }
        }
    }

    private static void writeNV12(ByteBuffer out, int[] argb, int w, int h) {
        int uvPos = w * h;
        for (int j = 0; j < h; j++) {
            for (int i = 0; i < w; i++) {
                int c = argb[j * w + i];
                int r = (c >> 16) & 0xFF;
                int g = (c >> 8) & 0xFF;
                int b = c & 0xFF;
                int y = ((66 * r + 129 * g + 25 * b + 128) >> 8) + 16;
                out.put(j * w + i, (byte) clamp(y));
                if ((j & 1) == 0 && (i & 1) == 0) {
                    int u = ((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128;
                    int v = ((112 * r - 94 * g - 18 * b + 128) >> 8) + 128;
                    out.put(uvPos++, (byte) clamp(u));
                    out.put(uvPos++, (byte) clamp(v));
                }
            }
        }
    }

    private static int clamp(int v) { return v < 0 ? 0 : (v > 255 ? 255 : v); }
    private static int readLE16(byte[] b, int o) { return (b[o] & 0xFF) | ((b[o + 1] & 0xFF) << 8); }
    private static int readLE32(byte[] b, int o) { return (b[o] & 0xFF) | ((b[o + 1] & 0xFF) << 8) | ((b[o + 2] & 0xFF) << 16) | ((b[o + 3] & 0xFF) << 24); }
    private static void safeDelete(File f) { if (f != null && f.exists()) f.delete(); }
}
