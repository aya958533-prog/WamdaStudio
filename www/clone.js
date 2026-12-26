/* Wamda Studio — Reference Video & Link Style Cloner (On-Device Frame/Cut/Color Analyzer + oEmbed + AI Blueprint) */
(function (global) {
  'use strict';

  function rgbToHex(r, g, b) {
    const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }

  function luminance(r, g, b) {
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function saturationOf(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    return max === 0 ? 0 : (max - min) / max;
  }

  function colorDist(a, b) {
    return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  }

  function extractStatsFromImageData(data, width, height) {
    let sumR = 0, sumG = 0, sumB = 0, sumLum = 0, sumSat = 0, sumLumSq = 0;
    const total = Math.max(1, width * height);
    const buckets = {}; // coarse 32-level RGB quantization

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const lum = luminance(r, g, b);
      const sat = saturationOf(r, g, b);
      sumR += r; sumG += g; sumB += b;
      sumLum += lum;
      sumLumSq += lum * lum;
      sumSat += sat;

      const qr = r >> 5, qg = g >> 5, qb = b >> 5;
      const key = (qr << 6) | (qg << 3) | qb;
      if (!buckets[key]) buckets[key] = { count: 0, r: 0, g: 0, b: 0, sat: 0, lum: 0 };
      const bk = buckets[key];
      bk.count++;
      bk.r += r; bk.g += g; bk.b += b;
      bk.sat += sat; bk.lum += lum;
    }

    const avgR = sumR / total, avgG = sumG / total, avgB = sumB / total;
    const avgLum = sumLum / total;
    const stdLum = Math.sqrt(Math.max(0, sumLumSq / total - avgLum * avgLum));
    const avgSat = sumSat / total;

    // Pick top distinct colors
    const sorted = Object.values(buckets)
      .map(b => ({
        count: b.count,
        rgb: [b.r / b.count, b.g / b.count, b.b / b.count],
        sat: b.sat / b.count,
        lum: b.lum / b.count,
      }))
      .sort((a, b) => b.count - a.count);

    // Dark base + vibrant accents
    const darkest = sorted.slice().sort((a, b) => a.lum - b.lum)[0]?.rgb || [10, 12, 18];
    const picked = [];
    for (const c of sorted) {
      if (picked.every(p => colorDist(p.rgb, c.rgb) > 75)) {
        picked.push(c);
        if (picked.length >= 4) break;
      }
    }
    const accentSorted = sorted.filter(c => c.sat > 0.25 && c.lum > 45 && c.lum < 225);
    const accent1 = accentSorted[0]?.rgb || picked[1]?.rgb || [255, 107, 53];
    const accent2 = accentSorted.find(c => colorDist(c.rgb, accent1) > 85)?.rgb || picked[2]?.rgb || [31, 209, 184];
    const accent3 = picked[3]?.rgb || [245, 196, 81];

    const darkHex = rgbToHex(darkest[0] * 0.45, darkest[1] * 0.45, darkest[2] * 0.52);
    const palette = [
      darkHex,
      rgbToHex(accent1[0], accent1[1], accent1[2]),
      rgbToHex(accent2[0], accent2[1], accent2[2]),
      rgbToHex(accent3[0], accent3[1], accent3[2]),
    ];

    // Coarse 16-bin luminance histogram for shot-cut detection
    const hist = new Float32Array(16);
    for (let i = 0; i < data.length; i += 16) {
      const l = luminance(data[i], data[i + 1], data[i + 2]);
      hist[Math.min(15, Math.floor(l / 16))]++;
    }
    let hSum = 0;
    for (let i = 0; i < 16; i++) hSum += hist[i];
    if (hSum > 0) for (let i = 0; i < 16; i++) hist[i] /= hSum;

    return {
      avgR, avgG, avgB, avgLum, stdLum, avgSat,
      palette,
      accentHex: rgbToHex(accent1[0], accent1[1], accent1[2]),
      hist,
    };
  }

  function histogramDiff(h1, h2) {
    if (!h1 || !h2) return 0;
    let d = 0;
    for (let i = 0; i < h1.length; i++) d += Math.abs(h1[i] - h2[i]);
    return d;
  }

  function inferRatio(w, h) {
    if (!w || !h) return '9:16';
    const r = w / h;
    if (r < 0.68) return '9:16';
    if (r < 0.90) return '4:5';
    if (r <= 1.18) return '1:1';
    return '16:9';
  }

  function recommendStyleFromMetrics(avgLum, stdLum, avgSat, warmthDelta, avgShotDur) {
    // Choose LUT
    let lut = 'tealorg';
    if (avgSat < 0.12) lut = 'noir';
    else if (warmthDelta > 28 && avgLum > 95) lut = 'sunset';
    else if (avgSat > 0.42 && avgLum < 92) lut = 'cyber';
    else if (stdLum > 68 && avgSat > 0.28) lut = 'hdr';
    else if (avgSat < 0.25 && warmthDelta > 10) lut = 'vintage';

    // Brightness / contrast / saturation sliders
    const grade = {
      lut,
      brightness: Math.round(Math.max(85, Math.min(120, 100 + (avgLum - 110) * 0.16))),
      contrast: Math.round(Math.max(95, Math.min(132, 92 + stdLum * 0.55))),
      saturation: Math.round(Math.max(70, Math.min(148, 82 + avgSat * 145))),
      warmth: Math.round(Math.max(0, Math.min(48, warmthDelta * 0.85))),
      vignette: avgLum < 95 ? 42 : 24,
      leak: warmthDelta > 18 ? 26 : 12,
      grain: avgSat < 0.22 ? 22 : 10,
    };

    // Pacing -> music + caption style + transitions + motion
    let pacing = 'medium';
    let musicStyle = 'cinematic';
    let bpm = 96;
    let captionStyle = 'hormozi';
    let transPool = ['zoom', 'slide', 'fade'];
    let motionPool = ['zoomIn', 'panRight', 'punch', 'zoomOut'];

    if (avgShotDur <= 1.85) {
      pacing = 'fast';
      musicStyle = 'trap';
      bpm = 128;
      captionStyle = 'hormozi';
      transPool = ['flash', 'zoom', 'slide'];
      motionPool = ['punch', 'zoomIn', 'panLeft', 'panRight'];
    } else if (avgShotDur <= 3.1) {
      pacing = 'dynamic';
      musicStyle = 'upbeat';
      bpm = 118;
      captionStyle = 'box';
      transPool = ['zoom', 'filmburn', 'slide'];
      motionPool = ['zoomIn', 'float', 'panRight', 'zoomOut'];
    } else {
      pacing = 'calm';
      musicStyle = avgSat < 0.22 ? 'piano' : 'cinematic';
      bpm = 84;
      captionStyle = avgLum < 95 ? 'neon' : 'cinema';
      transPool = ['fade', 'filmburn', 'wipe'];
      motionPool = ['zoomIn', 'float', 'zoomOut'];
    }

    return { grade, pacing, musicStyle, bpm, captionStyle, transPool, motionPool };
  }

  function pickSceneForPalette(palette, idx, avgLum, avgSat, pacing) {
    if (pacing === 'fast' && idx % 2 === 0) return 'waves';
    if (avgLum < 70) return ['starfield', 'aurora', 'retrowave', 'dust'][idx % 4];
    if (avgSat > 0.36) return ['horizon', 'aurora', 'liquid', 'bokeh'][idx % 4];
    return ['bokeh', 'liquid', 'dust', 'horizon'][idx % 4];
  }

  function seekVideo(video, t) {
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; resolve(); } }, 1800);
      const onSeek = () => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          video.removeEventListener('seeked', onSeek);
          resolve();
        }
      };
      video.addEventListener('seeked', onSeek);
      try {
        video.currentTime = Math.max(0, t);
      } catch (_) {
        if (!done) { done = true; clearTimeout(timer); resolve(); }
      }
    });
  }

  // Real On-Device Video Analyzer (frame cuts, color palette, lighting mood, pacing)
  async function analyzeVideoFile(fileOrUrl, labelName, onProgress) {
    const isBlobUrl = typeof fileOrUrl === 'string';
    const url = isBlobUrl ? fileOrUrl : URL.createObjectURL(fileOrUrl);
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;

    await new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(new Error('انتهت مهلة تحميل الفيديو')), 15000);
      video.onloadedmetadata = () => { clearTimeout(to); resolve(); };
      video.onerror = () => { clearTimeout(to); reject(new Error('تعذر قراءة ملف الفيديو أو الرابط محمي بـ CORS')); };
    });

    const duration = Math.max(1.5, Math.min(60, video.duration || 10));
    const ratio = inferRatio(video.videoWidth, video.videoHeight);

    const sw = 128, sh = 128;
    const sc = document.createElement('canvas');
    sc.width = sw; sc.height = sh;
    const sctx = sc.getContext('2d', { willReadFrequently: true });

    const sampleCount = Math.max(8, Math.min(26, Math.round(duration * 2.0)));
    const step = duration / sampleCount;
    const samples = [];
    const cutTimes = [0];
    let prevHist = null;
    let thumbDataUrl = '';

    for (let i = 0; i < sampleCount; i++) {
      const t = Math.min(duration - 0.08, i * step + 0.05);
      await seekVideo(video, t);
      try {
        sctx.drawImage(video, 0, 0, sw, sh);
      } catch (e) {
        if (!isBlobUrl) URL.revokeObjectURL(url);
        throw new Error('المصدر يمنع قراءة الإطارات (CORS) — احفظ الفيديو وارفع الملف مباشرة من موبايلك');
      }
      if (i === Math.floor(sampleCount * 0.25)) {
        const tc = document.createElement('canvas');
        const tw = 240;
        const th = Math.round(tw * (video.videoHeight / Math.max(1, video.videoWidth)));
        tc.width = tw; tc.height = Math.max(120, Math.min(360, th));
        tc.getContext('2d').drawImage(video, 0, 0, tc.width, tc.height);
        thumbDataUrl = tc.toDataURL('image/jpeg', 0.8);
      }
      const imgData = sctx.getImageData(0, 0, sw, sh).data;
      const st = extractStatsFromImageData(imgData, sw, sh);
      st.time = t;
      samples.push(st);

      if (prevHist) {
        const diff = histogramDiff(prevHist, st.hist);
        const lastCut = cutTimes[cutTimes.length - 1];
        if (diff > 0.34 && (t - lastCut) >= 0.9) {
          cutTimes.push(Number(t.toFixed(2)));
        }
      }
      prevHist = st.hist;
      if (onProgress) onProgress(Math.round(((i + 1) / sampleCount) * 100), `تحليل الإطار ${i + 1} / ${sampleCount}`);
    }

    if (!isBlobUrl) URL.revokeObjectURL(url);

    // If few hard cuts detected, synthesize balanced rhythmic shots based on duration
    if (cutTimes.length < 3) {
      const targetShots = Math.max(3, Math.min(6, Math.round(duration / 2.6)));
      cutTimes.length = 0;
      for (let k = 0; k < targetShots; k++) cutTimes.push(Number((k * (duration / targetShots)).toFixed(2)));
    }
    const maxShots = 8;
    const finalCuts = cutTimes.slice(0, maxShots);
    const shotDurations = [];
    const shotPalettes = [];
    for (let i = 0; i < finalCuts.length; i++) {
      const start = finalCuts[i];
      const end = (i < finalCuts.length - 1) ? finalCuts[i + 1] : duration;
      shotDurations.push(Number(Math.max(1.0, Math.min(6.0, end - start)).toFixed(1)));
      const mid = (start + end) / 2;
      const nearest = samples.reduce((best, s) => Math.abs(s.time - mid) < Math.abs(best.time - mid) ? s : best, samples[0]);
      shotPalettes.push(nearest.palette);
    }

    const avgLum = samples.reduce((a, s) => a + s.avgLum, 0) / samples.length;
    const stdLum = samples.reduce((a, s) => a + s.stdLum, 0) / samples.length;
    const avgSat = samples.reduce((a, s) => a + s.avgSat, 0) / samples.length;
    const avgR = samples.reduce((a, s) => a + s.avgR, 0) / samples.length;
    const avgB = samples.reduce((a, s) => a + s.avgB, 0) / samples.length;
    const avgShotDur = shotDurations.reduce((a, d) => a + d, 0) / shotDurations.length;

    const style = recommendStyleFromMetrics(avgLum, stdLum, avgSat, avgR - avgB, avgShotDur);

    return {
      sourceType: isBlobUrl ? 'direct-url' : 'video-file',
      title: labelName || 'فيديو مرجعي',
      duration: Number(duration.toFixed(1)),
      ratio,
      cuts: finalCuts.length,
      avgShotDur: Number(avgShotDur.toFixed(2)),
      shotDurations,
      shotPalettes,
      palette: samples[Math.floor(samples.length / 2)].palette,
      accentHex: samples[Math.floor(samples.length / 2)].accentHex,
      thumbDataUrl,
      ...style,
    };
  }

  // Analyze a single thumbnail image (used for YouTube / TikTok / Instagram oEmbed!)
  async function analyzeImageUrl(imgUrl, metaTitle, fallbackRatio) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(new Error('تعذر تحميل صورة الفيديو')), 10000);
      img.onload = () => { clearTimeout(to); resolve(); };
      img.onerror = () => { clearTimeout(to); reject(new Error('الموقع يمنع استيراد الصورة')); };
      img.src = imgUrl;
    });

    const sw = 128, sh = 128;
    const c = document.createElement('canvas');
    c.width = sw; c.height = sh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, sw, sh);
    const data = ctx.getImageData(0, 0, sw, sh).data;
    const st = extractStatsFromImageData(data, sw, sh);

    const style = recommendStyleFromMetrics(st.avgLum, st.stdLum, st.avgSat, st.avgR - st.avgB, 2.5);
    const shotDurations = [2.4, 2.6, 2.8, 2.6];
    const shotPalettes = [st.palette, st.palette, st.palette, st.palette];

    return {
      sourceType: 'link-oembed',
      title: metaTitle || 'فيديو من رابط',
      duration: Number(shotDurations.reduce((a, b) => a + b, 0).toFixed(1)),
      ratio: fallbackRatio || inferRatio(img.naturalWidth, img.naturalHeight),
      cuts: shotDurations.length,
      avgShotDur: 2.6,
      shotDurations,
      shotPalettes,
      palette: st.palette,
      accentHex: st.accentHex,
      thumbDataUrl: imgUrl,
      ...style,
    };
  }

  function extractYouTubeId(url) {
    const m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,15})/);
    return m ? m[1] : null;
  }

  // Handle pasted links (Direct MP4/WebM, YouTube/Shorts, TikTok, Instagram, or generic)
  async function analyzeVideoLink(rawUrl, onProgress) {
    const url = (rawUrl || '').trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      throw new Error('الصق رابط صحيح يبدأ بـ https://');
    }

    // 1. Direct video file URL (.mp4 / .webm / .mov)
    if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(url)) {
      if (onProgress) onProgress(15, 'جاري تحميل وتحليل رابط الفيديو المباشر...');
      return await analyzeVideoFile(url, 'فيديو من رابط مباشر', onProgress);
    }

    // 2. YouTube / YouTube Shorts (oEmbed + real HD thumbnail analysis!)
    const ytId = extractYouTubeId(url);
    if (ytId) {
      if (onProgress) onProgress(25, 'جاري قراءة بيانات فيديو يوتيوب...');
      const isShort = /\/shorts\//i.test(url);
      let title = 'فيديو يوتيوب';
      let thumb = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
      try {
        const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
        if (res.ok) {
          const meta = await res.json();
          if (meta.title) title = meta.title;
          if (meta.thumbnail_url) thumb = meta.thumbnail_url;
        }
      } catch (_) {}
      if (onProgress) onProgress(65, 'تحليل ألوان وستايل الفيديو...');
      const bp = await analyzeImageUrl(thumb, title, isShort ? '9:16' : '16:9');
      bp.platform = isShort ? 'YouTube Shorts' : 'YouTube';
      bp.sourceUrl = url;
      return bp;
    }

    // 3. TikTok public oEmbed
    if (/tiktok\.com/i.test(url)) {
      if (onProgress) onProgress(30, 'جاري قراءة بيانات TikTok...');
      try {
        const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`);
        if (res.ok) {
          const meta = await res.json();
          const title = meta.title || 'فيديو TikTok';
          if (meta.thumbnail_url) {
            const bp = await analyzeImageUrl(meta.thumbnail_url, title, '9:16');
            bp.platform = 'TikTok';
            bp.sourceUrl = url;
            bp.pacing = 'fast';
            bp.musicStyle = 'trap';
            bp.bpm = 128;
            bp.captionStyle = 'hormozi';
            return bp;
          }
        }
      } catch (_) {}
      throw new Error('TikTok منع سحب الفيديو مباشرة من الرابط — احفظ الفيديو على الموبايل وارفعه من زر (اختر فيديو مرجعي) لتحليل نفس التقطيع والألوان 100%');
    }

    // 4. Instagram Reels / other protected platforms
    if (/instagram\.com|facebook\.com|fb\.watch/i.test(url)) {
      throw new Error('إنستجرام/فيسبوك لا يسمح بسحب الفيديو مباشرة من الرابط بسبب الحماية — احفظ الفيديو على موبايلك وارفعه من زر (اختر فيديو مرجعي) وسأقوم بتقليد نفس التقطيع والألوان والإيقاع فوراً');
    }

    // Fallback: try direct video load
    if (onProgress) onProgress(20, 'محاولة تحليل الرابط كملف فيديو...');
    return await analyzeVideoFile(url, 'فيديو مرجعي', onProgress);
  }

  // Turn a Reference Blueprint into real Wamda Studio clips + captions!
  function buildProjectFromBlueprint(bp, customScriptText, customMediaList) {
    const lines = (customScriptText || '')
      .split(/[\n\r.،!؟]+/)
      .map(s => s.trim())
      .filter(Boolean);

    const shotCount = customMediaList && customMediaList.length
      ? customMediaList.length
      : Math.max(bp.shotDurations.length, Math.min(8, lines.length || bp.shotDurations.length));

    const clips = [];
    const captions = [];
    let cursor = 0;

    for (let i = 0; i < shotCount; i++) {
      const dur = bp.shotDurations[i % bp.shotDurations.length] || 2.5;
      const pal = bp.shotPalettes[i % bp.shotPalettes.length] || bp.palette;
      const motion = bp.motionPool[i % bp.motionPool.length] || 'zoomIn';
      const trans = i === 0 ? 'cut' : (bp.transPool[i % bp.transPool.length] || 'zoom');

      if (customMediaList && customMediaList[i]) {
        const m = customMediaList[i];
        clips.push({
          id: 'clone_' + Date.now() + '_' + i,
          type: m.type,
          mediaId: m.mediaId,
          thumbUrl: m.thumbUrl || null,
          label: m.label || `مشهد ${i + 1}`,
          duration: dur,
          motion: m.type === 'video' ? 'static' : motion,
          speedCurve: bp.pacing === 'fast' ? 'ramp' : 'ease',
          transition: trans,
          transDuration: bp.pacing === 'fast' ? 0.25 : 0.45,
        });
      } else {
        const sceneId = pickSceneForPalette(pal, i, 90, 0.3, bp.pacing);
        clips.push({
          id: 'clone_' + Date.now() + '_' + i,
          type: 'scene',
          sceneId,
          palette: pal,
          label: `مطابق ${i + 1}`,
          duration: dur,
          motion,
          speedCurve: bp.pacing === 'fast' ? 'ramp' : 'ease',
          transition: trans,
          transDuration: bp.pacing === 'fast' ? 0.25 : 0.45,
          seedOffset: i * 3.1,
        });
      }

      const capText = lines.length
        ? lines[i % lines.length]
        : (i === 0 ? (bp.title ? bp.title.slice(0, 38) : 'فيديو بنفس الستايل') : `مشهد ${i + 1} على نفس الإيقاع`);

      captions.push({
        id: 'ccap_' + Date.now() + '_' + i,
        start: Number(cursor.toFixed(2)),
        end: Number((cursor + dur).toFixed(2)),
        text: capText,
      });

      cursor += dur;
    }

    return {
      ratio: bp.ratio,
      grade: bp.grade,
      musicStyle: bp.musicStyle,
      bpm: bp.bpm,
      captionConfig: {
        style: bp.captionStyle,
        size: bp.pacing === 'fast' ? 108 : 98,
        position: bp.ratio === '9:16' ? 'center' : 'bottom',
        color: bp.accentHex || '#f5c451',
        stroke: true,
      },
      beatPulseEnabled: bp.pacing !== 'calm',
      clips,
      captions,
    };
  }

  // Optional Gemini AI helper: generate a viral Arabic script inspired by the cloned reference
  async function generateReplicaScriptWithGemini(apiKey, bp, userTopic) {
    if (!apiKey) throw new Error('أدخل مفتاح Gemini API في تبويب (فلاتر و AI) أولاً');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const prompt = `لدينا فيديو مرجعي بهذا التحليل:
- العنوان/الفكرة: ${bp.title}
- الإيقاع: ${bp.pacing} (${bp.cuts} مشاهد، متوسط كل لقطة ${bp.avgShotDur} ثانية)
- المقاس: ${bp.ratio}
- موضوع المستخدم الجديد: ${userTopic || 'فيديو بنفس الأسلوب والحماس'}

اكتب سكريبت فيديو جديد بنفس إيقاع وتقطيع الفيديو المرجعي بالضبط (${bp.cuts} جمل قصيرة، كل جملة في سطر مستقل بدون ترقيم أو رموز).`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
    return (data.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
  }

  global.WamdaClone = {
    analyzeVideoFile,
    analyzeVideoLink,
    buildProjectFromBlueprint,
    generateReplicaScriptWithGemini,
  };
})(window);
