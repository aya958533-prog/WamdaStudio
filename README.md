# ومضة ستوديو | Wamda Studio

تطبيق أندرويد لصناعة ومونتاج الفيديوهات بلا حدود وبدون علامة مائية — مع أدوات ذكاء اصطناعي مدمجة أوفلاين + تصدير **MP4 (H.264 + AAC)** حقيقي + ربط مباشر بأقوى نماذج الذكاء الاصطناعي (BYOK).

## تحميل التطبيق (Android APK)
نزّل أحدث نسخة جاهزة للتثبيت مباشرة من صفحة [Releases](https://github.com/aya958533-prog/WamdaStudio/releases/latest):
- **[تحميل WamdaStudio.apk (v1.0.0)](https://raw.githubusercontent.com/aya958533-prog/WamdaStudio/main/releases/WamdaStudio.apk)** (`~258 KB` — Android 7.0+)

## المميزات الأساسية
1. **مونتاج وتصدير محلي بلا حدود**:
   - تايم لاين متعدد المسارات (صور / فيديوهات / مشاهد + كابشن + صوت وإيقاع).
   - 7 انتقالات سينمائية، حركات كاميرا (`Keyframes`)، منحنيات سرعة، Undo/Redo، ومشاريع غير محدودة.
   - تصدير حقيقي عبر محرك أندرويد الأصلي `MediaCodec` + `MediaMuxer` إلى `Movies/WamdaStudio` بدون علامة مائية.
2. **أدوات AI ذكية أوفلاين**:
   - محول السكريبت إلى فيديو (`Script-to-Video`) مع قوالب فيروسية عربية.
   - 8 مشاهد بصرية متحركة مولدة برمجياً.
   - 6 ستايلات كابشن عربي RTL متحرك (`Hormozi Pop`, `Neon`, `Glass`, `Box`, `Typewriter`, `Cinema`).
   - موسيقى مولدة بدون حقوق نشر + تحليل إيقاع (`Auto Beat Sync`).
   - تسجيل تعليق صوتي + نطق عربي (`TextToSpeech`).
   - تصحيح ألوان و7 فلاتر LUT سينمائية.
3. **مركز الذكاء الاصطناعي الخارجي (BYOK)**:
   - دعم **Google Gemini**, **Fal.ai** (`Kling`, `Wan`, `Flux`), **Replicate**, **Hugging Face**, و**Custom / ComfyUI URL**.
   - المفاتيح تُحفظ محلياً على جهازك فقط.

## إعادة البناء من المصدر
```bash
./build_apk.sh
```
(ملاحظة: يولّد السكربت مفتاح توقيع محلي جديد تلقائياً إذا لم يكن موجوداً، ويمكّنك من بناء `dist/WamdaStudio.apk` مباشرة عبر Android SDK build-tools.)
