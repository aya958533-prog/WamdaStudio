package com.wamda.studio;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;
import android.webkit.JavascriptInterface;

import java.util.Locale;

/**
 * JavaScript <-> Native Android Bridge for MP4 export, TTS, Share Sheet, Haptics & local key storage.
 */
public class NativeBridge {
    private static final String PREFS = "wamda_native_prefs";
    private final Activity activity;
    private final Mp4Encoder encoder;
    private TextToSpeech tts;
    private boolean ttsReady = false;

    public NativeBridge(Activity activity) {
        this.activity = activity;
        this.encoder = new Mp4Encoder(activity);
        try {
            this.tts = new TextToSpeech(activity, status -> {
                ttsReady = (status == TextToSpeech.SUCCESS);
            });
        } catch (Throwable ignored) {}
    }

    @JavascriptInterface
    public boolean beginMp4Export(String filename, int w, int h, int fps, int bitrate) {
        return encoder.begin(filename, w, h, fps, bitrate);
    }

    @JavascriptInterface
    public boolean pushMp4Frame(String dataUrl) {
        return encoder.pushFrameDataUrl(dataUrl);
    }

    @JavascriptInterface
    public boolean attachAudioWavBase64(String b64) {
        return encoder.attachWavBase64(b64);
    }

    @JavascriptInterface
    public boolean beginAudioWav() {
        return encoder.beginWavFile();
    }

    @JavascriptInterface
    public boolean appendAudioWavChunk(String b64) {
        return encoder.appendWavChunkBase64(b64);
    }

    @JavascriptInterface
    public String finishMp4Export() {
        return encoder.finishAndSaveToGallery();
    }

    @JavascriptInterface
    public void cancelMp4Export() {
        encoder.cancel();
    }

    @JavascriptInterface
    public void shareVideo(String uriStr) {
        if (uriStr == null || uriStr.isEmpty()) return;
        activity.runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Intent.ACTION_SEND);
                intent.setType("video/mp4");
                intent.putExtra(Intent.EXTRA_STREAM, Uri.parse(uriStr));
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                activity.startActivity(Intent.createChooser(intent, "مشاركة الفيديو من ومضة ستوديو"));
            } catch (Throwable ignored) {}
        });
    }

    @JavascriptInterface
    public void speak(String text, String lang) {
        if (!ttsReady || tts == null || text == null || text.isEmpty()) return;
        try {
            Locale loc = (lang != null && lang.startsWith("en")) ? Locale.US : new Locale("ar", "EG");
            int res = tts.setLanguage(loc);
            if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                tts.setLanguage(new Locale("ar"));
            }
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "wamda_tts");
        } catch (Throwable ignored) {}
    }

    @JavascriptInterface
    public void stopSpeak() {
        if (tts != null) {
            try { tts.stop(); } catch (Throwable ignored) {}
        }
    }

    @JavascriptInterface
    public void saveSecret(String key, String value) {
        SharedPreferences sp = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        sp.edit().putString(key, value).apply();
    }

    @JavascriptInterface
    public String getSecret(String key) {
        SharedPreferences sp = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return sp.getString(key, "");
    }

    @JavascriptInterface
    public void haptic() {
        try {
            Vibrator v = (Vibrator) activity.getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                v.vibrate(VibrationEffect.createOneShot(14, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                v.vibrate(14);
            }
        } catch (Throwable ignored) {}
    }

    public void destroy() {
        encoder.cancel();
        if (tts != null) {
            try { tts.stop(); tts.shutdown(); } catch (Throwable ignored) {}
            tts = null;
        }
    }
}
