/* Wamda Studio — Smart Offline Script-to-Video AI + Prompt Enhancer + Real BYOK Cloud/Local AI Hub */
(function (global) {
  'use strict';

  const SCRIPT_TEMPLATES = [
    {
      id: 'reels_hook',
      nameAr: 'هوك ريلز فيروسي',
      music: 'trap',
      style: 'hormozi',
      lut: 'tealorg',
      script: 'تخيل تصنع فيديوهات احترافية في ثواني\nبدون أي حدود أو علامة مائية\nومع أدوات ذكاء اصطناعي متكاملة\nجرب ومضة ستوديو الآن',
    },
    {
      id: 'motivational',
      nameAr: 'تحفيزي سينمائي',
      music: 'cinematic',
      style: 'cinema',
      lut: 'sunset',
      script: 'كل إنجاز كبير بيبدأ بخطوة صغيرة\nمحدش هيستناك لما تكون جاهز\nابدأ النهاردة وطور شغلك كل يوم\nالفرصة في إيدك دلوقتي',
    },
    {
      id: 'product_ad',
      nameAr: 'إعلان منتج فاخر',
      music: 'upbeat',
      style: 'box',
      lut: 'hdr',
      script: 'اكتشف الجيل الجديد من الأداء\nتصميم أنيق وسرعة مذهلة\nجودة تفوق كل التوقعات\nاطلب نسختك الآن بعرض خاص',
    },
    {
      id: 'tech_review',
      nameAr: 'شرح ومراجعة تقنية',
      music: 'lofi',
      style: 'glass',
      lut: 'cyber',
      script: '3 مميزات سرية هتغير طريقتك\nأولاً سرعة المونتاج والتصدير الفوري\nثانياً كابشن عربي متحرك بضغطة واحدة\nثالثاً ربط مباشر بأقوى نماذج AI',
    },
    {
      id: 'story',
      nameAr: 'قصة قصيرة جذابة',
      music: 'piano',
      style: 'typewriter',
      lut: 'vintage',
      script: 'في ليلة هادئة وسط زحمة المدينة\nبدأت فكرة غيرت كل المقاييس\nمن شاشة صغيرة لعالم بلا حدود\nودي كانت البداية بس',
    },
  ];

  // Offline Intelligent Script-to-Video Scene Planner
  function planScenesFromScript(scriptText, sceneStylePreference) {
    const rawLines = (scriptText || '')
      .split(/[\n\r.،!؟]+/)
      .map(s => s.trim())
      .filter(s => s.length > 0);
    const lines = rawLines.length ? rawLines : [
      'أهلاً بك في ومضة ستوديو',
      'مونتاج احترافي بلا حدود',
      'أدوات ذكاء اصطناعي متكاملة',
    ];

    const sceneCycle = ['aurora', 'horizon', 'liquid', 'starfield', 'bokeh', 'waves', 'retrowave', 'dust'];
    const motionCycle = ['zoomIn', 'panRight', 'punch', 'zoomOut', 'float', 'panLeft'];
    const transCycle = ['zoom', 'slide', 'filmburn', 'fade', 'flash', 'wipe'];

    const clips = [];
    const captions = [];
    let cursor = 0;

    lines.forEach((line, idx) => {
      // Dynamic duration based on Arabic/English word count (min 2.2s, max 5.0s)
      const wordCount = line.split(/\s+/).length;
      const dur = Number(Math.max(2.2, Math.min(5.0, 1.4 + wordCount * 0.45)).toFixed(1));
      const sceneId = sceneStylePreference && sceneStylePreference !== 'auto'
        ? sceneStylePreference
        : sceneCycle[idx % sceneCycle.length];

      clips.push({
        id: 'clip_' + Date.now() + '_' + idx + '_' + Math.floor(Math.random() * 999),
        type: 'scene',
        sceneId,
        label: `مشهد ${idx + 1}`,
        duration: dur,
        motion: motionCycle[idx % motionCycle.length],
        speedCurve: idx === 0 ? 'ramp' : 'ease',
        transition: idx === 0 ? 'cut' : transCycle[idx % transCycle.length],
        transDuration: 0.45,
        seedOffset: idx * 3.7,
      });

      captions.push({
        id: 'cap_' + Date.now() + '_' + idx,
        start: Number(cursor.toFixed(2)),
        end: Number((cursor + dur).toFixed(2)),
        text: line,
      });

      cursor += dur;
    });

    return { clips, captions, totalDuration: cursor };
  }

  // Smart Prompt Enhancer (converts simple Arabic/English ideas into cinematic AI video prompts)
  function enhanceVideoPrompt(input, mood) {
    const clean = (input || '').trim();
    if (!clean) return '';
    const moodMap = {
      cinematic: 'shot on ARRI Alexa 65, 35mm anamorphic lens, dramatic volumetric lighting, subtle film grain, shallow depth of field, teal and warm amber color grading, 8k ultra-detailed',
      commercial: 'sleek luxury commercial cinematography, studio rim lighting, slow-motion 120fps, crisp reflections, macro detail, smooth dolly push-in, photorealistic',
      cyber: 'futuristic neon rain reflections, volumetric fog, dynamic handheld gimbal tracking shot, cyan and coral highlights, hyper-detailed cinematic VFX',
      nature: 'golden hour aerial drone sweep, atmospheric mist, ultra crisp natural colors, silky smooth motion, National Geographic cinematography',
      anime: 'high-budget theatrical anime cinematography, glowing atmospheric particles, dramatic camera angle, expressive lighting, Makoto Shinkai inspired sky',
    };
    const suffix = moodMap[mood] || moodMap.cinematic;
    return `${clean}, ${suffix}, fluid natural camera movement, seamless composition, no text, no watermark`;
  }

  // Local-only BYOK Settings (saved in localStorage & optionally Android SharedPreferences)
  const KEY_STORE = 'wamda_ai_config_v1';
  function loadAiConfig() {
    let raw = null;
    try {
      if (window.WamdaNative && window.WamdaNative.getSecret) {
        raw = window.WamdaNative.getSecret(KEY_STORE);
      }
      if (!raw) raw = localStorage.getItem(KEY_STORE);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return {
      provider: 'gemini',
      geminiKey: '',
      falKey: '',
      falModel: 'fal-ai/flux/schnell',
      replicateKey: '',
      replicateModel: 'black-forest-labs/flux-schnell',
      hfKey: '',
      hfModel: 'black-forest-labs/FLUX.1-schnell',
      customUrl: 'http://192.168.1.10:8188/api/generate',
      customKey: '',
    };
  }

  function saveAiConfig(cfg) {
    const s = JSON.stringify(cfg);
    try { localStorage.setItem(KEY_STORE, s); } catch (_) {}
    try {
      if (window.WamdaNative && window.WamdaNative.saveSecret) {
        window.WamdaNative.saveSecret(KEY_STORE, s);
      }
    } catch (_) {}
  }

  // Real API Calls (direct from user device -> user's chosen provider)
  async function generateWithGeminiScript(apiKey, topicPrompt, logFn) {
    if (!apiKey) throw new Error('أدخل مفتاح Gemini API أولاً');
    logFn('Sending request to Google Gemini API...');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      contents: [{
        parts: [{
          text: `اكتب سكريبت فيديو ريلز قصير وجذاب باللهجة العربية الواضحة عن الموضوع التالي، مكوّن من 4 إلى 6 جمل قصيرة، كل جملة في سطر مستقل بدون ترقيم أو رموز إضافية:\n${topicPrompt}`
        }]
      }]
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!text.trim()) throw new Error('لم يصل نص من النموذج');
    logFn('Script received from Gemini successfully!');
    return { kind: 'script', text: text.trim() };
  }

  async function generateWithFal(apiKey, model, prompt, logFn) {
    if (!apiKey) throw new Error('أدخل مفتاح Fal.ai API أولاً');
    const cleanModel = (model || 'fal-ai/flux/schnell').trim();
    logFn(`Calling fal.run/${cleanModel} ...`);
    const res = await fetch(`https://fal.run/${cleanModel}`, {
      method: 'POST',
      headers: {
        'Authorization': `Key ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || data.message || `HTTP ${res.status}`);
    const videoUrl = data.video?.url || data.output?.video?.url;
    const imageUrl = data.images?.[0]?.url || data.image?.url;
    if (videoUrl) { logFn('Video generated via Fal.ai!'); return { kind: 'video', url: videoUrl }; }
    if (imageUrl) { logFn('Image generated via Fal.ai!'); return { kind: 'image', url: imageUrl }; }
    throw new Error('لم يتم العثور على رابط صورة أو فيديو في الرد');
  }

  async function generateWithReplicate(apiKey, model, prompt, logFn) {
    if (!apiKey) throw new Error('أدخل مفتاح Replicate API أولاً');
    const m = (model || 'black-forest-labs/flux-schnell').trim();
    logFn(`Creating Replicate prediction for ${m}...`);
    const res = await fetch(`https://api.replicate.com/v1/models/${m}/predictions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Prefer': 'wait',
      },
      body: JSON.stringify({ input: { prompt } }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
    let pred = data;
    let tries = 0;
    while (pred.status && !['succeeded', 'failed', 'canceled'].includes(pred.status) && tries < 24) {
      logFn(`Status: ${pred.status} (poll ${tries + 1})...`);
      await new Promise(r => setTimeout(r, 2500));
      const pr = await fetch(pred.urls.get, { headers: { 'Authorization': `Bearer ${apiKey}` } });
      pred = await pr.json();
      tries++;
    }
    if (pred.status !== 'succeeded') throw new Error(pred.error || `Prediction status: ${pred.status}`);
    const out = Array.isArray(pred.output) ? pred.output[0] : pred.output;
    if (!out) throw new Error('No output URL returned');
    const isVid = /\.(mp4|webm|mov)(\?|$)/i.test(String(out));
    logFn('Replicate generation succeeded!');
    return { kind: isVid ? 'video' : 'image', url: String(out) };
  }

  async function generateWithHuggingFace(apiKey, model, prompt, logFn) {
    if (!apiKey) throw new Error('أدخل مفتاح Hugging Face Token أولاً');
    const m = (model || 'black-forest-labs/FLUX.1-schnell').trim();
    logFn(`Requesting Hugging Face inference: ${m}...`);
    const res = await fetch(`https://router.huggingface.co/hf-inference/models/${m}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ inputs: prompt }),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`HTTP ${res.status}: ${txt.slice(0, 140)}`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const isVid = (blob.type || '').startsWith('video');
    logFn(`Generated ${blob.type || 'media'} via Hugging Face!`);
    return { kind: isVid ? 'video' : 'image', url, blob };
  }

  async function generateWithCustomEndpoint(endpointUrl, apiKey, prompt, logFn) {
    if (!endpointUrl) throw new Error('أدخل رابط السيرفر الخاص بك (ComfyUI / API)');
    logFn(`Calling custom endpoint: ${endpointUrl}`);
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt, source: 'wamda-studio' }),
    });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (ct.startsWith('image/') || ct.startsWith('video/')) {
      const blob = await res.blob();
      return { kind: ct.startsWith('video/') ? 'video' : 'image', url: URL.createObjectURL(blob), blob };
    }
    const data = await res.json();
    const url = data.video_url || data.image_url || data.url || (data.output && data.output[0]);
    if (url) {
      const isVid = /\.(mp4|webm|mov)(\?|$)/i.test(url) || !!data.video_url;
      return { kind: isVid ? 'video' : 'image', url };
    }
    if (data.text || data.script) return { kind: 'script', text: data.text || data.script };
    throw new Error('الرد لم يحتوِ على رابط صورة أو فيديو أو نص');
  }

  // Arabic/English TTS preview (Android native TTS inside APK, Web Speech in browser)
  function speakText(text, lang) {
    if (!text || !text.trim()) return;
    if (window.WamdaNative && window.WamdaNative.speak) {
      window.WamdaNative.speak(text, lang || 'ar-EG');
      return;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang || (/[\u0600-\u06FF]/.test(text) ? 'ar-EG' : 'en-US');
      u.rate = 1.0;
      window.speechSynthesis.speak(u);
    }
  }

  function stopSpeaking() {
    if (window.WamdaNative && window.WamdaNative.stopSpeak) {
      window.WamdaNative.stopSpeak();
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  global.WamdaAI = {
    SCRIPT_TEMPLATES,
    planScenesFromScript,
    enhanceVideoPrompt,
    loadAiConfig,
    saveAiConfig,
    generateWithGeminiScript,
    generateWithFal,
    generateWithReplicate,
    generateWithHuggingFace,
    generateWithCustomEndpoint,
    speakText,
    stopSpeaking,
  };
})(window);
