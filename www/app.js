/* Wamda Studio — Main Application Controller */
(function () {
  'use strict';

  const S = window.WamdaScenes;
  const A = window.WamdaAudio;
  const AI = window.WamdaAI;

  const RATIOS = [
    { key: '9:16', w: 720, h: 1280 },
    { key: '16:9', w: 1280, h: 720 },
    { key: '1:1',  w: 1080, h: 1080 },
    { key: '4:5',  w: 864, h: 1080 },
  ];

  const STORE_PROJECTS = 'wamda_projects_v1';
  const isNativeAndroid = () => !!(window.WamdaNative && typeof window.WamdaNative.beginMp4Export === 'function');

  // --- Default Starter Reel (looks breathtaking on first launch!) ---
  function createDefaultProject(name) {
    return {
      id: 'proj_' + Date.now() + '_' + Math.floor(Math.random() * 999),
      name: name || 'ريلز ومضة الأول',
      updatedAt: Date.now(),
      ratio: '9:16',
      beatPulseEnabled: true,
      musicStyle: 'cinematic',
      musicVol: 0.7,
      voiceVol: 1.0,
      bpm: 92,
      clips: [
        { id: 'c1', type: 'scene', sceneId: 'aurora',  label: 'مشهد 1', duration: 3.0, motion: 'zoomIn',  speedCurve: 'ramp', transition: 'cut',      transDuration: 0.45, seedOffset: 0 },
        { id: 'c2', type: 'scene', sceneId: 'horizon', label: 'مشهد 2', duration: 3.0, motion: 'panRight', speedCurve: 'ease', transition: 'zoom',     transDuration: 0.45, seedOffset: 3.2 },
        { id: 'c3', type: 'scene', sceneId: 'liquid',  label: 'مشهد 3', duration: 3.0, motion: 'punch',   speedCurve: 'ease', transition: 'filmburn', transDuration: 0.45, seedOffset: 6.5 },
        { id: 'c4', type: 'scene', sceneId: 'bokeh',   label: 'مشهد 4', duration: 3.0, motion: 'zoomOut', speedCurve: 'ease', transition: 'fade',     transDuration: 0.45, seedOffset: 9.8 },
      ],
      captionConfig: {
        style: 'hormozi',
        size: 102,
        position: 'center',
        color: '#f5c451',
        stroke: true,
      },
      captions: [
        { id: 'cap1', start: 0, end: 3,  text: 'اصنع فيديوهات سينمائية بلا حدود' },
        { id: 'cap2', start: 3, end: 6,  text: 'بدون علامة مائية أو اشتراكات' },
        { id: 'cap3', start: 6, end: 9,  text: 'أدوات ذكاء اصطناعي كاملة في جيبك' },
        { id: 'cap4', start: 9, end: 12, text: 'أهلاً بك في ومضة ستوديو' },
      ],
      grade: {
        lut: 'tealorg',
        brightness: 102,
        contrast: 106,
        saturation: 112,
        warmth: 0,
        vignette: 32,
        leak: 18,
        grain: 10,
      },
    };
  }

  // Runtime state
  let project = createDefaultProject();
  let projectsList = [];
  let selectedClipIdx = 0;
  let playhead = 0;
  let isPlaying = false;
  let lastFrameTs = 0;
  let rafId = null;
  let lang = 'ar';
  let historyUndo = [];
  let historyRedo = [];
  let mediaCache = {}; // mediaId -> HTMLImageElement | HTMLVideoElement
  let exporting = false;
  let exportCancelFlag = false;
  let stopMicFn = null;
  let lastExportedUri = '';
  let audioLoadedForStyle = '';

  // DOM helpers
  const $ = (id) => document.getElementById(id);
  const canvas = $('studioCanvas');
  const ctx = canvas.getContext('2d');

  // --- Toast & Haptics ---
  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
    if (window.WamdaNative && window.WamdaNative.haptic) {
      try { window.WamdaNative.haptic(); } catch (_) {}
    }
  }

  // --- Persistence (Unlimited local projects) ---
  function loadSavedProjects() {
    try {
      const raw = localStorage.getItem(STORE_PROJECTS);
      if (raw) {
        projectsList = JSON.parse(raw);
        if (Array.isArray(projectsList) && projectsList.length > 0) {
          project = projectsList[0];
          return;
        }
      }
    } catch (_) {}
    projectsList = [project];
  }

  function persistProjects() {
    project.updatedAt = Date.now();
    const idx = projectsList.findIndex(p => p.id === project.id);
    if (idx >= 0) projectsList[idx] = JSON.parse(JSON.stringify(project));
    else projectsList.unshift(JSON.parse(JSON.stringify(project)));
    try {
      // Strip transient blob mediaIds that won't survive reload? Keep metadata safe.
      localStorage.setItem(STORE_PROJECTS, JSON.stringify(projectsList));
    } catch (_) {}
  }

  function pushHistory() {
    historyUndo.push(JSON.stringify(project));
    if (historyUndo.length > 35) historyUndo.shift();
    historyRedo = [];
    updateHistoryButtons();
  }

  function undo() {
    if (!historyUndo.length) return;
    historyRedo.push(JSON.stringify(project));
    project = JSON.parse(historyUndo.pop());
    selectedClipIdx = Math.min(selectedClipIdx, Math.max(0, project.clips.length - 1));
    syncAllUI();
    persistProjects();
    showToast(lang === 'ar' ? 'تم التراجع' : 'Undone');
  }

  function redo() {
    if (!historyRedo.length) return;
    historyUndo.push(JSON.stringify(project));
    project = JSON.parse(historyRedo.pop());
    selectedClipIdx = Math.min(selectedClipIdx, Math.max(0, project.clips.length - 1));
    syncAllUI();
    persistProjects();
    showToast(lang === 'ar' ? 'تمت الإعادة' : 'Redone');
  }

  function updateHistoryButtons() {
    $('btnUndo').disabled = historyUndo.length === 0;
    $('btnRedo').disabled = historyRedo.length === 0;
  }

  // --- Timeline Math ---
  function getTotalDuration() {
    return project.clips.reduce((acc, c) => acc + (Number(c.duration) || 2), 0);
  }

  function findClipAtTime(t) {
    let cursor = 0;
    for (let i = 0; i < project.clips.length; i++) {
      const dur = Number(project.clips[i].duration) || 2;
      if (t < cursor + dur || i === project.clips.length - 1) {
        return { index: i, clip: project.clips[i], start: cursor, localTime: Math.max(0, t - cursor), duration: dur };
      }
      cursor += dur;
    }
    return null;
  }

  function formatTime(sec) {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const r = s - m * 60;
    return `${String(m).padStart(2, '0')}:${r.toFixed(1).padStart(4, '0')}`;
  }

  function syncCanvasDimensions() {
    const r = RATIOS.find(x => x.key === project.ratio) || RATIOS[0];
    canvas.width = r.w;
    canvas.height = r.h;
    $('btnRatio').textContent = r.key;
    $('stageResBadge').textContent = `${r.key} • ${r.w}×${r.h}`;
  }

  // --- Core Frame Renderer ---
  function renderFrameAt(targetCtx, w, h, timeSec) {
    const info = findClipAtTime(timeSec);
    if (!info) {
      targetCtx.fillStyle = '#090b0f';
      targetCtx.fillRect(0, 0, w, h);
      return;
    }

    const pulse = project.beatPulseEnabled ? A.getBeatPulse(timeSec) : 0;

    // Sync any video element inside active clip
    if (info.clip.type === 'video' && info.clip.mediaId && mediaCache[info.clip.mediaId]) {
      const vid = mediaCache[info.clip.mediaId];
      const desired = info.localTime % Math.max(0.1, vid.duration || 10);
      if (Math.abs((vid.currentTime || 0) - desired) > 0.16 && vid.readyState >= 2) {
        try { vid.currentTime = desired; } catch (_) {}
      }
    }

    const transDur = Math.min(info.duration * 0.45, info.clip.transDuration || 0.45);
    const useTrans = info.index > 0 && info.clip.transition && info.clip.transition !== 'cut' && info.localTime < transDur;

    if (useTrans) {
      const prevClip = project.clips[info.index - 1];
      const prevDur = Number(prevClip.duration) || 2;
      const tNorm = info.localTime / Math.max(0.05, transDur);
      S.renderTransition(
        targetCtx, w, h, info.clip.transition, tNorm,
        (pc) => S.renderClipToBuffer(pc, w, h, prevClip, Math.max(0, prevDur - (transDur - info.localTime)), prevDur, project.grade, mediaCache, pulse),
        (cc) => S.renderClipToBuffer(cc, w, h, info.clip, info.localTime, info.duration, project.grade, mediaCache, pulse)
      );
    } else {
      S.renderClipToBuffer(targetCtx, w, h, info.clip, info.localTime, info.duration, project.grade, mediaCache, pulse);
    }

    // Active Kinetic Caption
    const activeCap = project.captions.find(c => timeSec >= c.start && timeSec < c.end);
    if (activeCap) {
      const cDur = Math.max(0.1, activeCap.end - activeCap.start);
      const cProg = (timeSec - activeCap.start) / cDur;
      S.drawKineticCaption(targetCtx, w, h, activeCap.text, project.captionConfig, cProg);
    }
  }

  function renderPreview() {
    renderFrameAt(ctx, canvas.width, canvas.height, playhead);
    const total = getTotalDuration();
    $('tcNow').textContent = formatTime(playhead);
    $('tcTotal').textContent = formatTime(total);
    $('playheadScrubber').max = String(Math.max(0.5, total));
    $('playheadScrubber').value = String(Math.min(playhead, total));
  }

  // --- Playback Loop ---
  function setPlayIcon(playing) {
    $('playIcon').innerHTML = playing
      ? '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>'
      : '<polygon points="6,4 20,12 6,20"/>';
  }

  async function ensureMusicReady() {
    if (project.musicStyle === 'none') return;
    if (audioLoadedForStyle !== project.musicStyle && !audioLoadedForStyle.startsWith('file:')) {
      await A.generateProceduralTrack(project.musicStyle, Math.max(12, getTotalDuration() + 2), project.bpm);
      audioLoadedForStyle = project.musicStyle;
      renderBeatDots();
    }
  }

  async function togglePlay() {
    if (isPlaying) {
      isPlaying = false;
      setPlayIcon(false);
      A.stopPlayback();
      cancelAnimationFrame(rafId);
      return;
    }
    await ensureMusicReady();
    isPlaying = true;
    setPlayIcon(true);
    if (playhead >= getTotalDuration() - 0.08) playhead = 0;
    A.startPlayback(playhead, project.musicVol, project.voiceVol);
    lastFrameTs = performance.now();
    loop(lastFrameTs);
  }

  function stopPlay() {
    isPlaying = false;
    setPlayIcon(false);
    A.stopPlayback();
    cancelAnimationFrame(rafId);
  }

  function loop(now) {
    if (!isPlaying) return;
    const dt = Math.min(0.1, (now - lastFrameTs) / 1000);
    lastFrameTs = now;
    playhead += dt;
    const total = getTotalDuration();
    if (playhead >= total) {
      playhead = 0;
      A.startPlayback(0, project.musicVol, project.voiceVol);
    }
    renderPreview();
    rafId = requestAnimationFrame(loop);
  }

  // --- UI Renderers ---
  function renderSceneThumbnailBg(sceneId) {
    const p = S.getScenePreset(sceneId);
    return `linear-gradient(135deg, ${p.palette[0]}, ${p.palette[1]}, ${p.palette[2]})`;
  }

  function renderTimeline() {
    const row = $('timelineClipsRow');
    row.innerHTML = '';
    const total = getTotalDuration();
    $('clipCountTag').textContent = `${project.clips.length} ${lang === 'ar' ? 'مشاهد' : 'clips'}`;
    $('rulerMid').textContent = (total / 2).toFixed(1) + 's';
    $('rulerEnd').textContent = total.toFixed(1) + 's';

    project.clips.forEach((clip, idx) => {
      const card = document.createElement('div');
      card.className = 'clip-card' + (idx === selectedClipIdx ? ' selected' : '');
      card.style.flexGrow = String(Math.max(1, Number(clip.duration) || 2));

      const bg = document.createElement('div');
      bg.className = 'clip-bg';
      if (clip.thumbUrl) {
        bg.style.backgroundImage = `url(${clip.thumbUrl})`;
      } else {
        bg.style.background = renderSceneThumbnailBg(clip.sceneId || 'aurora');
      }

      const shade = document.createElement('div');
      shade.className = 'clip-shade';

      const info = document.createElement('div');
      info.className = 'clip-info';
      const lbl = document.createElement('span');
      lbl.className = 'clip-label';
      lbl.textContent = clip.label || `مشهد ${idx + 1}`;
      const dur = document.createElement('span');
      dur.className = 'clip-dur';
      dur.textContent = `${Number(clip.duration).toFixed(1)}s`;

      info.append(lbl, dur);
      card.append(bg, shade, info);
      card.addEventListener('click', () => {
        selectedClipIdx = idx;
        // Jump playhead to start of selected clip
        let cursor = 0;
        for (let i = 0; i < idx; i++) cursor += Number(project.clips[i].duration) || 2;
        playhead = cursor + 0.25;
        renderTimeline();
        syncClipInspector();
        renderPreview();
      });
      row.appendChild(card);
    });

    const addBtn = document.createElement('button');
    addBtn.className = 'clip-add-btn';
    addBtn.title = 'إضافة مشهد جديد';
    addBtn.innerHTML = '<span style="font-size:20px;font-weight:700">+</span>';
    addBtn.addEventListener('click', addProceduralSceneClip);
    row.appendChild(addBtn);

    $('timelineCaptionBar').textContent = `${project.captions.length} ${lang === 'ar' ? 'جمل كابشن متحرك' : 'kinetic captions'}`;
    renderBeatDots();
  }

  function renderBeatDots() {
    const wrap = $('beatDots');
    wrap.innerHTML = '';
    const total = Math.max(1, getTotalDuration());
    const beats = A.getBeats();
    beats.forEach(bt => {
      if (bt <= total) {
        const d = document.createElement('div');
        d.className = 'beat-dot';
        d.style.left = `${(bt / total) * 100}%`;
        wrap.appendChild(d);
      }
    });
    const styleObj = A.MUSIC_STYLES.find(m => m.id === project.musicStyle);
    $('audioTrackLabel').textContent = A.hasVoice()
      ? `🎵 ${styleObj ? styleObj.nameAr : 'صوت'} + 🎙️ تعليق صوتي`
      : (styleObj ? styleObj.nameAr : 'ملف صوتي مخصص');
  }

  function syncClipInspector() {
    const clip = project.clips[selectedClipIdx];
    if (!clip) return;
    $('selectedClipBadge').textContent = `#${selectedClipIdx + 1}`;
    $('clipDurSlider').value = String(clip.duration);
    $('clipDurVal').textContent = `${Number(clip.duration).toFixed(1)}s`;
    $('clipMotionSelect').value = clip.motion || 'zoomIn';
    $('clipTransSelect').value = clip.transition || 'cut';

    document.querySelectorAll('#speedCurveChips .chip').forEach(ch => {
      ch.classList.toggle('active', ch.dataset.curve === (clip.speedCurve || 'ease'));
    });

    document.querySelectorAll('#scenePickerGrid .visual-tile').forEach(tile => {
      tile.classList.toggle('active', clip.type === 'scene' && tile.dataset.scene === clip.sceneId);
    });
  }

  function buildStaticGrids() {
    // Scene picker grid
    const sg = $('scenePickerGrid');
    sg.innerHTML = '';
    S.SCENE_PRESETS.forEach(p => {
      const btn = document.createElement('button');
      btn.className = 'visual-tile';
      btn.dataset.scene = p.id;
      btn.innerHTML = `<span class="tile-swatch" style="background:linear-gradient(135deg,${p.palette[0]},${p.palette[1]},${p.palette[2]})"></span><span>${p.nameAr}</span>`;
      btn.addEventListener('click', () => {
        const clip = project.clips[selectedClipIdx];
        if (!clip) return;
        pushHistory();
        clip.type = 'scene';
        clip.sceneId = p.id;
        clip.mediaId = null;
        clip.thumbUrl = null;
        syncClipInspector();
        renderTimeline();
        renderPreview();
        persistProjects();
      });
      sg.appendChild(btn);
    });

    // Script templates
    const tc = $('scriptTemplateChips');
    tc.innerHTML = '';
    AI.SCRIPT_TEMPLATES.forEach(tpl => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.textContent = tpl.nameAr;
      b.addEventListener('click', () => {
        $('scriptInput').value = tpl.script;
        project.captionConfig.style = tpl.style;
        project.grade.lut = tpl.lut;
        project.musicStyle = tpl.music;
        showToast(`تم تحميل قالب: ${tpl.nameAr}`);
      });
      tc.appendChild(b);
    });

    // Caption styles grid
    const cg = $('captionStyleGrid');
    cg.innerHTML = '';
    S.CAPTION_STYLES.forEach(st => {
      const b = document.createElement('button');
      b.className = 'visual-tile';
      b.dataset.capstyle = st.id;
      b.innerHTML = `<span style="font-size:15px;font-weight:800;color:${st.id === 'hormozi' ? '#f5c451' : st.id === 'neon' ? '#1fd1b8' : '#f5f6f8'}">Aa</span><span>${st.nameAr}</span>`;
      b.addEventListener('click', () => {
        pushHistory();
        project.captionConfig.style = st.id;
        syncCaptionsUI();
        renderPreview();
        persistProjects();
      });
      cg.appendChild(b);
    });

    // Music styles chips
    const mg = $('musicStyleChips');
    mg.innerHTML = '';
    A.MUSIC_STYLES.forEach(m => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.dataset.music = m.id;
      b.textContent = m.nameAr;
      b.addEventListener('click', async () => {
        project.musicStyle = m.id;
        project.bpm = m.bpm;
        $('bpmSlider').value = String(m.bpm);
        $('bpmVal').textContent = String(m.bpm);
        audioLoadedForStyle = '';
        syncAudioUI();
        if (m.id === 'none') {
          await A.generateProceduralTrack('none', 4, m.bpm);
          A.stopPlayback();
        } else {
          showToast('جاري توليد موسيقى بدون حقوق...');
          await A.generateProceduralTrack(m.id, Math.max(12, getTotalDuration() + 2), m.bpm);
          audioLoadedForStyle = m.id;
          if (isPlaying) A.startPlayback(playhead, project.musicVol, project.voiceVol);
          showToast(`تم توليد: ${m.nameAr} (${m.bpm} BPM)`);
        }
        renderBeatDots();
        persistProjects();
      });
      mg.appendChild(b);
    });

    // LUT filters grid
    const lg = $('lutGrid');
    lg.innerHTML = '';
    S.LUT_FILTERS.forEach(lut => {
      const b = document.createElement('button');
      b.className = 'visual-tile';
      b.dataset.lut = lut.id;
      b.innerHTML = `<span class="tile-swatch" style="background:${lut.swatch}"></span><span>${lut.nameAr}</span>`;
      b.addEventListener('click', () => {
        pushHistory();
        project.grade.lut = lut.id;
        syncGradeUI();
        renderPreview();
        persistProjects();
      });
      lg.appendChild(b);
    });
  }

  function syncCaptionsUI() {
    document.querySelectorAll('#captionStyleGrid .visual-tile').forEach(b => {
      b.classList.toggle('active', b.dataset.capstyle === project.captionConfig.style);
    });
    $('capSizeSlider').value = String(project.captionConfig.size || 100);
    $('capSizeVal').textContent = `${project.captionConfig.size || 100}%`;
    $('capPosSelect').value = project.captionConfig.position || 'center';
    document.querySelectorAll('#capColorSwatches .color-dot').forEach(d => {
      d.classList.toggle('active', d.dataset.color === project.captionConfig.color);
    });

    const list = $('captionList');
    list.innerHTML = '';
    project.captions.forEach((cap, idx) => {
      const item = document.createElement('div');
      item.className = 'caption-item';

      const time = document.createElement('span');
      time.className = 'cap-time';
      time.textContent = `${cap.start.toFixed(1)}-${cap.end.toFixed(1)}s`;

      const inp = document.createElement('input');
      inp.value = cap.text;
      inp.addEventListener('input', () => {
        cap.text = inp.value;
        playhead = Math.min(getTotalDuration() - 0.1, cap.start + 0.5);
        renderPreview();
        persistProjects();
      });

      const del = document.createElement('button');
      del.className = 'btn btn-sm btn-danger';
      del.style.height = '26px';
      del.style.padding = '0 7px';
      del.textContent = '×';
      del.addEventListener('click', () => {
        pushHistory();
        project.captions.splice(idx, 1);
        syncCaptionsUI();
        renderTimeline();
        renderPreview();
        persistProjects();
      });

      item.append(time, inp, del);
      list.appendChild(item);
    });
  }

  function syncAudioUI() {
    document.querySelectorAll('#musicStyleChips .chip').forEach(b => {
      b.classList.toggle('teal-active', b.dataset.music === project.musicStyle);
    });
    $('musicVolSlider').value = String(Math.round((project.musicVol ?? 0.7) * 100));
    $('musicVolVal').textContent = `${Math.round((project.musicVol ?? 0.7) * 100)}%`;
    $('voiceVolSlider').value = String(Math.round((project.voiceVol ?? 1.0) * 100));
    $('voiceVolVal').textContent = `${Math.round((project.voiceVol ?? 1.0) * 100)}%`;
    $('bpmSlider').value = String(project.bpm || 92);
    $('bpmVal').textContent = String(project.bpm || 92);
    $('btnBeatToggle').classList.toggle('active', !!project.beatPulseEnabled);
    $('btnClearVoice').style.display = A.hasVoice() ? 'inline-flex' : 'none';
  }

  function syncGradeUI() {
    const g = project.grade;
    document.querySelectorAll('#lutGrid .visual-tile').forEach(b => {
      b.classList.toggle('active', b.dataset.lut === g.lut);
    });
    $('gBright').value = g.brightness; $('gBrightVal').textContent = g.brightness + '%';
    $('gContrast').value = g.contrast; $('gContrastVal').textContent = g.contrast + '%';
    $('gSat').value = g.saturation; $('gSatVal').textContent = g.saturation + '%';
    $('gWarm').value = g.warmth; $('gWarmVal').textContent = g.warmth + '%';
    $('gVig').value = g.vignette; $('gVigVal').textContent = g.vignette + '%';
    $('gLeak').value = g.leak; $('gLeakVal').textContent = g.leak + '%';
    $('gGrain').value = g.grain; $('gGrainVal').textContent = g.grain + '%';
  }

  function syncAllUI() {
    syncCanvasDimensions();
    updateHistoryButtons();
    renderTimeline();
    syncClipInspector();
    syncCaptionsUI();
    syncAudioUI();
    syncGradeUI();
    renderPreview();
  }

  // --- Clip Actions ---
  function addProceduralSceneClip() {
    pushHistory();
    const presets = S.SCENE_PRESETS;
    const p = presets[project.clips.length % presets.length];
    project.clips.push({
      id: 'c_' + Date.now() + '_' + Math.floor(Math.random() * 999),
      type: 'scene',
      sceneId: p.id,
      label: `مشهد ${project.clips.length + 1}`,
      duration: 3.0,
      motion: 'zoomIn',
      speedCurve: 'ease',
      transition: 'zoom',
      transDuration: 0.45,
      seedOffset: project.clips.length * 2.5,
    });
    selectedClipIdx = project.clips.length - 1;
    renderTimeline();
    syncClipInspector();
    renderPreview();
    persistProjects();
    showToast('تم إضافة مشهد AI جديد');
  }

  function autoRedistributeCaptions() {
    if (!project.clips.length || !project.captions.length) return;
    let cursor = 0;
    const total = getTotalDuration();
    const each = total / project.captions.length;
    project.captions.forEach(c => {
      c.start = Number(cursor.toFixed(2));
      c.end = Number((cursor + each).toFixed(2));
      cursor += each;
    });
    syncCaptionsUI();
    renderPreview();
    persistProjects();
    showToast('تم إعادة توزيع الكابشن على مدة الفيديو');
  }

  // --- Media Upload (Real Gallery Photos & Videos) ---
  function handleMediaFiles(files) {
    if (!files || !files.length) return;
    Array.from(files).forEach(file => {
      const url = URL.createObjectURL(file);
      const mid = 'med_' + Date.now() + '_' + Math.floor(Math.random() * 9999);
      const isVid = file.type.startsWith('video/');

      if (isVid) {
        const video = document.createElement('video');
        video.src = url;
        video.muted = true;
        video.playsInline = true;
        video.crossOrigin = 'anonymous';
        video.onloadedmetadata = () => {
          mediaCache[mid] = video;
          pushHistory();
          project.clips.push({
            id: 'c_' + mid,
            type: 'video',
            mediaId: mid,
            label: file.name.slice(0, 14),
            duration: Number(Math.max(1.5, Math.min(20, video.duration || 4)).toFixed(1)),
            motion: 'static',
            speedCurve: 'linear',
            transition: 'fade',
            transDuration: 0.4,
          });
          selectedClipIdx = project.clips.length - 1;
          renderTimeline();
          syncClipInspector();
          renderPreview();
          persistProjects();
          showToast('تم إضافة الفيديو للتايم لاين!');
        };
        video.onerror = () => showToast('تعذر تحميل ملف الفيديو');
      } else {
        const img = new Image();
        img.onload = () => {
          mediaCache[mid] = img;
          // Create small thumbnail
          const tc = document.createElement('canvas');
          tc.width = 120; tc.height = 80;
          tc.getContext('2d').drawImage(img, 0, 0, 120, 80);
          pushHistory();
          project.clips.push({
            id: 'c_' + mid,
            type: 'image',
            mediaId: mid,
            thumbUrl: tc.toDataURL('image/jpeg', 0.7),
            label: file.name.slice(0, 14),
            duration: 3.2,
            motion: 'zoomIn',
            speedCurve: 'ease',
            transition: 'zoom',
            transDuration: 0.45,
          });
          selectedClipIdx = project.clips.length - 1;
          renderTimeline();
          syncClipInspector();
          renderPreview();
          persistProjects();
          showToast('تم إضافة الصورة للتايم لاين!');
        };
        img.src = url;
      }
    });
  }

  function insertRemoteMediaIntoTimeline(kind, url) {
    if (kind === 'video') {
      const video = document.createElement('video');
      video.crossOrigin = 'anonymous';
      video.src = url;
      video.muted = true;
      video.playsInline = true;
      video.onloadedmetadata = () => {
        const mid = 'ai_v_' + Date.now();
        mediaCache[mid] = video;
        pushHistory();
        project.clips.push({
          id: 'c_' + mid,
          type: 'video',
          mediaId: mid,
          label: 'AI Video',
          duration: Number(Math.max(2, Math.min(15, video.duration || 4)).toFixed(1)),
          motion: 'static',
          speedCurve: 'linear',
          transition: 'fade',
          transDuration: 0.45,
        });
        selectedClipIdx = project.clips.length - 1;
        renderTimeline(); syncClipInspector(); renderPreview(); persistProjects();
        showToast('تم إضافة فيديو AI إلى التايم لاين!');
      };
      video.onerror = () => showToast('تعذر تحميل الفيديو داخل المعاينة (CORS)، يمكنك فتحه أو تحميله.');
    } else {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const mid = 'ai_i_' + Date.now();
        mediaCache[mid] = img;
        const tc = document.createElement('canvas');
        tc.width = 120; tc.height = 80;
        tc.getContext('2d').drawImage(img, 0, 0, 120, 80);
        pushHistory();
        project.clips.push({
          id: 'c_' + mid,
          type: 'image',
          mediaId: mid,
          thumbUrl: tc.toDataURL('image/jpeg', 0.7),
          label: 'AI Image',
          duration: 3.5,
          motion: 'zoomIn',
          speedCurve: 'ease',
          transition: 'zoom',
          transDuration: 0.45,
        });
        selectedClipIdx = project.clips.length - 1;
        renderTimeline(); syncClipInspector(); renderPreview(); persistProjects();
        showToast('تم إضافة صورة AI إلى التايم لاين!');
      };
      img.onerror = () => showToast('تعذر استيراد الصورة إلى الكانفاس (CORS).');
      img.src = url;
    }
  }

  // --- BYOK AI Hub UI ---
  let aiConfig = AI.loadAiConfig();
  function syncAiProviderFields() {
    const p = $('aiProviderSelect').value;
    aiConfig.provider = p;
    $('aiKeyWrap').style.display = 'flex';
    $('aiModelWrap').style.display = (p === 'gemini' || p === 'custom') ? 'none' : 'flex';
    $('aiUrlWrap').style.display = p === 'custom' ? 'flex' : 'none';

    if (p === 'gemini') {
      $('aiApiKeyInput').value = aiConfig.geminiKey || '';
      $('aiApiKeyInput').placeholder = 'AIzaSy...';
    } else if (p === 'fal') {
      $('aiApiKeyInput').value = aiConfig.falKey || '';
      $('aiModelInput').value = aiConfig.falModel || 'fal-ai/flux/schnell';
    } else if (p === 'replicate') {
      $('aiApiKeyInput').value = aiConfig.replicateKey || '';
      $('aiModelInput').value = aiConfig.replicateModel || 'black-forest-labs/flux-schnell';
    } else if (p === 'huggingface') {
      $('aiApiKeyInput').value = aiConfig.hfKey || '';
      $('aiModelInput').value = aiConfig.hfModel || 'black-forest-labs/FLUX.1-schnell';
    } else if (p === 'custom') {
      $('aiApiKeyInput').value = aiConfig.customKey || '';
      $('aiCustomUrlInput').value = aiConfig.customUrl || '';
    }
  }

  function saveCurrentAiFields() {
    const p = $('aiProviderSelect').value;
    aiConfig.provider = p;
    if (p === 'gemini') aiConfig.geminiKey = $('aiApiKeyInput').value.trim();
    else if (p === 'fal') { aiConfig.falKey = $('aiApiKeyInput').value.trim(); aiConfig.falModel = $('aiModelInput').value.trim(); }
    else if (p === 'replicate') { aiConfig.replicateKey = $('aiApiKeyInput').value.trim(); aiConfig.replicateModel = $('aiModelInput').value.trim(); }
    else if (p === 'huggingface') { aiConfig.hfKey = $('aiApiKeyInput').value.trim(); aiConfig.hfModel = $('aiModelInput').value.trim(); }
    else if (p === 'custom') { aiConfig.customKey = $('aiApiKeyInput').value.trim(); aiConfig.customUrl = $('aiCustomUrlInput').value.trim(); }
    AI.saveAiConfig(aiConfig);
    showToast('تم حفظ إعدادات الذكاء الاصطناعي محلياً');
  }

  function appendAiLog(msg) {
    const box = $('aiLogBox');
    box.textContent += `\n[${new Date().toLocaleTimeString()}] ${msg}`;
    box.scrollTop = box.scrollHeight;
  }

  // --- Export Engine (Native Android H.264/AAC MP4 + Browser MediaRecorder Fallback) ---
  function getExportDims() {
    const res = Number($('expResSelect').value) || 1080;
    const r = project.ratio;
    // Keep even dimensions required by H.264 MediaCodec!
    if (r === '9:16') return { w: res === 1080 ? 1080 : 720, h: res === 1080 ? 1920 : 1280 };
    if (r === '16:9') return { w: res === 1080 ? 1920 : 1280, h: res === 1080 ? 1080 : 720 };
    if (r === '4:5')  return { w: res === 1080 ? 1080 : 720, h: res === 1080 ? 1350 : 900 };
    return { w: res === 1080 ? 1080 : 720, h: res === 1080 ? 1080 : 720 };
  }

  async function runExport() {
    if (exporting) return;
    stopPlay();
    exporting = true;
    exportCancelFlag = false;

    const dims = getExportDims();
    const fps = Number($('expFpsSelect').value) || 30;
    const totalDur = Math.max(1, getTotalDuration());
    const totalFrames = Math.ceil(totalDur * fps);

    $('exportProgressWrap').style.display = 'flex';
    $('exportDoneWrap').style.display = 'none';
    $('btnStartExport').style.display = 'none';
    $('btnCancelExport').style.display = 'block';
    $('expProgressFill').style.width = '0%';
    $('expPercentText').textContent = '0%';
    $('expStatusText').textContent = 'جاري تجهيز الصوت والإطارات...';

    await ensureMusicReady();

    try {
      if (isNativeAndroid()) {
        // ---- NATIVE ANDROID HARDWARE H.264 + AAC MP4 EXPORT ----
        const filename = `Wamda_${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}.mp4`;
        const bitrate = dims.w >= 1080 ? 6000000 : 3500000;
        const ok = window.WamdaNative.beginMp4Export(filename, dims.w, dims.h, fps, bitrate);
        if (!ok) throw new Error('تعذر تشغيل مشفر الفيديو H.264 على الجهاز');

        const expCanvas = document.createElement('canvas');
        expCanvas.width = dims.w;
        expCanvas.height = dims.h;
        const ectx = expCanvas.getContext('2d');

        for (let i = 0; i < totalFrames; i++) {
          if (exportCancelFlag) {
            window.WamdaNative.cancelMp4Export();
            throw new Error('تم إلغاء التصدير');
          }
          const t = i / fps;
          renderFrameAt(ectx, dims.w, dims.h, t);
          const dataUrl = expCanvas.toDataURL('image/jpeg', 0.90);
          const frameOk = window.WamdaNative.pushMp4Frame(dataUrl);
          if (!frameOk) throw new Error('فشل ترميز إطار فيديو');

          if (i % 3 === 0 || i === totalFrames - 1) {
            const pct = Math.round(((i + 1) / totalFrames) * 88);
            $('expProgressFill').style.width = pct + '%';
            $('expPercentText').textContent = pct + '%';
            $('expStatusText').textContent = `ترميز MP4 إطار ${i + 1} / ${totalFrames}`;
            await new Promise(r => setTimeout(r, 0));
          }
        }

        // Mix audio -> attach PCM WAV to mux AAC audio inside the MP4!
        if (A.hasMusic() || A.hasVoice()) {
          $('expStatusText').textContent = 'جاري دمج الصوت والموسيقى (AAC)...';
          $('expProgressFill').style.width = '92%';
          $('expPercentText').textContent = '92%';
          const mixed = await A.renderMixedAudioBuffer(totalDur, project.musicVol, project.voiceVol);
          if (mixed) {
            const wavB64 = A.audioBufferToPcmWavBase64(mixed);
            if (window.WamdaNative.beginAudioWav && window.WamdaNative.appendAudioWavChunk) {
              window.WamdaNative.beginAudioWav();
              const chunkSize = 512 * 1024;
              for (let off = 0; off < wavB64.length; off += chunkSize) {
                window.WamdaNative.appendAudioWavChunk(wavB64.slice(off, off + chunkSize));
              }
            } else if (window.WamdaNative.attachAudioWavBase64) {
              window.WamdaNative.attachAudioWavBase64(wavB64);
            }
          }
        }

        $('expStatusText').textContent = 'جاري الحفظ في المعرض (Movies/WamdaStudio)...';
        $('expProgressFill').style.width = '96%';
        const savedUri = window.WamdaNative.finishMp4Export();
        if (!savedUri || savedUri.startsWith('ERR:')) {
          throw new Error(savedUri || 'فشل حفظ ملف MP4');
        }
        lastExportedUri = savedUri;
        $('expProgressFill').style.width = '100%';
        $('expPercentText').textContent = '100%';
        $('expDoneMsg').textContent = '✅ تم حفظ الفيديو MP4 (بدون علامة مائية) في المعرض!';
        $('expPreviewVideo').style.display = 'none';
        $('btnDownloadExport').style.display = 'none';
        $('btnShareExport').style.display = 'inline-flex';
        $('exportDoneWrap').style.display = 'flex';
        showToast('تم حفظ الفيديو في المعرض بنجاح!');
      } else {
        // ---- BROWSER REAL-TIME MediaRecorder EXPORT (WebM / MP4) ----
        const expCanvas = document.createElement('canvas');
        expCanvas.width = dims.w;
        expCanvas.height = dims.h;
        const ectx = expCanvas.getContext('2d');

        const canvasStream = expCanvas.captureStream(fps);
        const audioDest = A.createLiveAudioDestinationForExport(totalDur, project.musicVol, project.voiceVol);
        const combinedTracks = [...canvasStream.getVideoTracks(), ...audioDest.stream.getAudioTracks()];
        const combinedStream = new MediaStream(combinedTracks);

        const preferredTypes = [
          'video/mp4;codecs=avc1,mp4a.40.2',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ];
        const mimeType = preferredTypes.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
        const recorder = new MediaRecorder(combinedStream, mimeType ? { mimeType, videoBitsPerSecond: 4500000 } : undefined);
        const chunks = [];
        recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

        const recDone = new Promise((res, rej) => {
          recorder.onstop = () => res(new Blob(chunks, { type: mimeType || 'video/webm' }));
          recorder.onerror = (err) => rej(err);
        });

        recorder.start(120);
        const t0 = performance.now();
        await new Promise((resolve) => {
          function tick() {
            if (exportCancelFlag) {
              try { recorder.stop(); } catch (_) {}
              audioDest.stop();
              resolve();
              return;
            }
            const elapsed = (performance.now() - t0) / 1000;
            if (elapsed >= totalDur) {
              renderFrameAt(ectx, dims.w, dims.h, totalDur - 0.02);
              try { recorder.stop(); } catch (_) {}
              audioDest.stop();
              resolve();
              return;
            }
            renderFrameAt(ectx, dims.w, dims.h, elapsed);
            const pct = Math.min(99, Math.round((elapsed / totalDur) * 100));
            $('expProgressFill').style.width = pct + '%';
            $('expPercentText').textContent = pct + '%';
            $('expStatusText').textContent = `تسجيل الفيديو ${elapsed.toFixed(1)}s / ${totalDur.toFixed(1)}s`;
            requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        });

        if (exportCancelFlag) throw new Error('تم إلغاء التصدير');
        const blob = await recDone;
        const blobUrl = URL.createObjectURL(blob);
        const ext = (mimeType.includes('mp4')) ? 'mp4' : 'webm';
        $('expProgressFill').style.width = '100%';
        $('expPercentText').textContent = '100%';
        $('expDoneMsg').textContent = `✅ جاهز للتحميل (${(blob.size / (1024 * 1024)).toFixed(2)} MB • بدون علامة مائية)`;
        $('expPreviewVideo').style.display = 'block';
        $('expPreviewVideo').src = blobUrl;
        const dl = $('btnDownloadExport');
        dl.style.display = 'inline-flex';
        dl.href = blobUrl;
        dl.download = `WamdaStudio_${Date.now()}.${ext}`;
        $('btnShareExport').style.display = 'none';
        $('exportDoneWrap').style.display = 'flex';
        showToast('تم تجهيز الفيديو للتحميل!');
      }
    } catch (err) {
      showToast(err.message || 'حدث خطأ أثناء التصدير');
    } finally {
      exporting = false;
      $('btnStartExport').style.display = 'block';
      $('btnCancelExport').style.display = 'none';
    }
  }

  // --- Projects Modal ---
  function renderProjectsModal() {
    const list = $('projectsList');
    list.innerHTML = '';
    projectsList.forEach(p => {
      const row = document.createElement('div');
      row.className = 'project-item' + (p.id === project.id ? ' current' : '');
      const meta = document.createElement('div');
      meta.innerHTML = `<div style="font-weight:700;font-size:13px">${p.name}</div><div class="muted-note">${p.clips.length} مشاهد • ${p.ratio}</div>`;
      const openBtn = document.createElement('button');
      openBtn.className = 'btn btn-sm btn-teal';
      openBtn.textContent = p.id === project.id ? 'مفتوح' : 'فتح';
      openBtn.addEventListener('click', () => {
        project = JSON.parse(JSON.stringify(p));
        selectedClipIdx = 0;
        playhead = 0;
        audioLoadedForStyle = '';
        stopPlay();
        syncAllUI();
        $('projectsModal').classList.remove('open');
        showToast(`تم فتح: ${project.name}`);
      });
      row.append(meta, openBtn);
      list.appendChild(row);
    });
  }

  // --- Bind Events ---
  function bindEvents() {
    // Tabs
    document.querySelectorAll('.dock-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.dock-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        $('pane-' + btn.dataset.tab).classList.add('active');
      });
    });

    // Transport & Topbar
    $('btnPlayPause').addEventListener('click', togglePlay);
    $('btnRestart').addEventListener('click', () => { playhead = 0; if (isPlaying) A.startPlayback(0, project.musicVol, project.voiceVol); renderPreview(); });
    $('playheadScrubber').addEventListener('input', (e) => {
      playhead = Number(e.target.value);
      if (isPlaying) A.startPlayback(playhead, project.musicVol, project.voiceVol);
      renderPreview();
    });
    $('btnUndo').addEventListener('click', undo);
    $('btnRedo').addEventListener('click', redo);

    $('btnRatio').addEventListener('click', () => {
      pushHistory();
      const idx = RATIOS.findIndex(r => r.key === project.ratio);
      project.ratio = RATIOS[(idx + 1) % RATIOS.length].key;
      syncCanvasDimensions();
      renderPreview();
      persistProjects();
    });

    $('btnBeatToggle').addEventListener('click', () => {
      project.beatPulseEnabled = !project.beatPulseEnabled;
      syncAudioUI();
      showToast(project.beatPulseEnabled ? 'تم تفعيل نبض الإيقاع' : 'تم إيقاف نبض الإيقاع');
    });

    $('btnLang').addEventListener('click', () => {
      lang = lang === 'ar' ? 'en' : 'ar';
      document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
      document.documentElement.lang = lang;
      $('brandTitle').textContent = lang === 'ar' ? 'ومضة ستوديو' : 'Wamda Studio';
      $('brandSub').textContent = lang === 'ar' ? 'بلا حدود • بدون علامة مائية' : 'Unlimited • No Watermark';
      $('exportLabel').textContent = lang === 'ar' ? 'تصدير' : 'Export';
      $('langBadge').textContent = lang === 'ar' ? 'EN' : 'AR';
      renderTimeline();
    });

    // Clip actions
    $('btnAddScene').addEventListener('click', addProceduralSceneClip);
    $('btnAddMedia').addEventListener('click', () => $('mediaFileInput').click());
    $('mediaFileInput').addEventListener('change', (e) => { handleMediaFiles(e.target.files); e.target.value = ''; });

    $('clipDurSlider').addEventListener('input', (e) => {
      const clip = project.clips[selectedClipIdx];
      if (!clip) return;
      clip.duration = Number(e.target.value);
      $('clipDurVal').textContent = `${clip.duration.toFixed(1)}s`;
      renderTimeline();
      renderPreview();
      persistProjects();
    });
    $('clipMotionSelect').addEventListener('change', (e) => {
      const clip = project.clips[selectedClipIdx];
      if (!clip) return;
      pushHistory(); clip.motion = e.target.value; renderPreview(); persistProjects();
    });
    $('clipTransSelect').addEventListener('change', (e) => {
      const clip = project.clips[selectedClipIdx];
      if (!clip) return;
      pushHistory(); clip.transition = e.target.value; persistProjects();
    });
    document.querySelectorAll('#speedCurveChips .chip').forEach(ch => {
      ch.addEventListener('click', () => {
        const clip = project.clips[selectedClipIdx];
        if (!clip) return;
        pushHistory(); clip.speedCurve = ch.dataset.curve; syncClipInspector(); persistProjects();
      });
    });

    $('btnMovePrev').addEventListener('click', () => {
      if (selectedClipIdx <= 0) return;
      pushHistory();
      const tmp = project.clips[selectedClipIdx - 1];
      project.clips[selectedClipIdx - 1] = project.clips[selectedClipIdx];
      project.clips[selectedClipIdx] = tmp;
      selectedClipIdx--;
      renderTimeline(); syncClipInspector(); renderPreview(); persistProjects();
    });
    $('btnMoveNext').addEventListener('click', () => {
      if (selectedClipIdx >= project.clips.length - 1) return;
      pushHistory();
      const tmp = project.clips[selectedClipIdx + 1];
      project.clips[selectedClipIdx + 1] = project.clips[selectedClipIdx];
      project.clips[selectedClipIdx] = tmp;
      selectedClipIdx++;
      renderTimeline(); syncClipInspector(); renderPreview(); persistProjects();
    });
    $('btnDupClip').addEventListener('click', () => {
      const clip = project.clips[selectedClipIdx];
      if (!clip) return;
      pushHistory();
      const copy = JSON.parse(JSON.stringify(clip));
      copy.id = 'c_' + Date.now();
      copy.label = (clip.label || 'مشهد') + '*';
      project.clips.splice(selectedClipIdx + 1, 0, copy);
      selectedClipIdx++;
      renderTimeline(); syncClipInspector(); persistProjects();
      showToast('تم نسخ المشهد');
    });
    $('btnSplitClip').addEventListener('click', () => {
      const clip = project.clips[selectedClipIdx];
      if (!clip || clip.duration < 1.6) { showToast('المشهد قصير جداً للتقسيم'); return; }
      pushHistory();
      const half = Number((clip.duration / 2).toFixed(1));
      clip.duration = half;
      const copy = JSON.parse(JSON.stringify(clip));
      copy.id = 'c_' + Date.now();
      copy.seedOffset = (clip.seedOffset || 0) + half;
      copy.label = (clip.label || 'مشهد') + ' B';
      project.clips.splice(selectedClipIdx + 1, 0, copy);
      renderTimeline(); syncClipInspector(); renderPreview(); persistProjects();
      showToast('تم تقسيم المشهد لنصفين');
    });
    $('btnDelClip').addEventListener('click', () => {
      if (project.clips.length <= 1) { showToast('لا يمكن حذف آخر مشهد'); return; }
      pushHistory();
      project.clips.splice(selectedClipIdx, 1);
      selectedClipIdx = Math.max(0, selectedClipIdx - 1);
      playhead = Math.min(playhead, getTotalDuration() - 0.1);
      renderTimeline(); syncClipInspector(); renderPreview(); persistProjects();
      showToast('تم حذف المشهد');
    });

    // Script-to-Video AI
    $('btnGenerateFromScript').addEventListener('click', async () => {
      const txt = $('scriptInput').value.trim();
      const stylePref = $('scriptSceneStyle').value;
      pushHistory();
      const plan = AI.planScenesFromScript(txt, stylePref);
      project.clips = plan.clips;
      project.captions = plan.captions;
      selectedClipIdx = 0;
      playhead = 0;
      audioLoadedForStyle = '';
      await ensureMusicReady();
      syncAllUI();
      persistProjects();
      document.querySelector('.dock-btn[data-tab="edit"]').click();
      showToast(`تم إنشاء ${plan.clips.length} مشاهد وكابشن متحرك تلقائياً!`);
    });

    $('btnEnhancePrompt').addEventListener('click', () => {
      const out = AI.enhanceVideoPrompt($('promptIdeaInput').value, $('promptMoodSelect').value);
      if (!out) { showToast('اكتب وصفاً أولاً'); return; }
      $('promptEnhancedOut').value = out;
      showToast('تم تحسين الأمر لـ Veo / Kling / Wan!');
    });
    $('btnCopyPrompt').addEventListener('click', () => {
      const val = $('promptEnhancedOut').value;
      if (!val) return;
      navigator.clipboard?.writeText(val).then(() => showToast('تم نسخ الأمر')).catch(() => showToast('حدد النص للنسخ'));
    });

    // Captions
    $('capSizeSlider').addEventListener('input', (e) => {
      project.captionConfig.size = Number(e.target.value);
      $('capSizeVal').textContent = project.captionConfig.size + '%';
      renderPreview(); persistProjects();
    });
    $('capPosSelect').addEventListener('change', (e) => {
      project.captionConfig.position = e.target.value;
      renderPreview(); persistProjects();
    });
    document.querySelectorAll('#capColorSwatches .color-dot').forEach(d => {
      d.addEventListener('click', () => {
        project.captionConfig.color = d.dataset.color;
        syncCaptionsUI(); renderPreview(); persistProjects();
      });
    });
    $('btnAddCaption').addEventListener('click', () => {
      pushHistory();
      const total = getTotalDuration();
      const lastEnd = project.captions.length ? project.captions[project.captions.length - 1].end : 0;
      project.captions.push({
        id: 'cap_' + Date.now(),
        start: Number(Math.min(lastEnd, Math.max(0, total - 1)).toFixed(1)),
        end: Number(Math.min(total, lastEnd + 2.5).toFixed(1)),
        text: 'نص كابشن جديد',
      });
      syncCaptionsUI(); renderTimeline(); renderPreview(); persistProjects();
    });
    $('btnAutoCapFromScenes').addEventListener('click', autoRedistributeCaptions);

    // Audio & Beat Sync
    $('btnUploadAudio').addEventListener('click', () => $('audioFileInput').click());
    $('audioFileInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        showToast('جاري تحليل الصوت واستخراج الإيقاع...');
        const res = await A.loadAudioFile(file);
        audioLoadedForStyle = 'file:' + res.name;
        renderBeatDots();
        $('beatStatusNote').textContent = `تم استخراج ${res.beats.length} نبضة إيقاع من (${res.name}).`;
        showToast(`تم رفع الصوت! (${res.beats.length} beat detected)`);
      } catch (err) {
        showToast('تعذر قراءة ملف الصوت');
      }
      e.target.value = '';
    });

    $('musicVolSlider').addEventListener('input', (e) => {
      project.musicVol = Number(e.target.value) / 100;
      $('musicVolVal').textContent = e.target.value + '%';
      A.setMusicVolume(project.musicVol);
      persistProjects();
    });
    $('voiceVolSlider').addEventListener('input', (e) => {
      project.voiceVol = Number(e.target.value) / 100;
      $('voiceVolVal').textContent = e.target.value + '%';
      A.setVoiceVolume(project.voiceVol);
      persistProjects();
    });
    $('bpmSlider').addEventListener('input', (e) => {
      project.bpm = Number(e.target.value);
      $('bpmVal').textContent = e.target.value;
    });
    $('bpmSlider').addEventListener('change', async () => {
      if (project.musicStyle !== 'none' && !audioLoadedForStyle.startsWith('file:')) {
        await A.generateProceduralTrack(project.musicStyle, Math.max(12, getTotalDuration() + 2), project.bpm);
        audioLoadedForStyle = project.musicStyle;
        renderBeatDots();
        showToast(`تم تحديث الإيقاع إلى ${project.bpm} BPM`);
      }
      persistProjects();
    });

    $('btnBeatSync').addEventListener('click', async () => {
      await ensureMusicReady();
      const beats = A.getBeats();
      if (beats.length < 2) { showToast('اختر موسيقى أو ارفع ملف صوتي أولاً'); return; }
      pushHistory();
      // Snap each clip's duration to multiples of beat intervals (~2-4 beats)
      const avgGap = (beats[beats.length - 1] - beats[0]) / Math.max(1, beats.length - 1);
      const snapDur = Math.max(1.2, Math.min(4.0, avgGap * 4));
      project.clips.forEach((c, i) => {
        c.duration = Number((i % 3 === 0 ? snapDur * 0.75 : snapDur).toFixed(2));
        c.transition = i === 0 ? 'cut' : (i % 2 === 0 ? 'zoom' : 'flash');
      });
      project.beatPulseEnabled = true;
      autoRedistributeCaptions();
      syncAllUI();
      persistProjects();
      showToast(`تمت مزامنة ${project.clips.length} مشاهد مع إيقاع الموسيقى!`);
    });

    // Voiceover Recording
    $('btnRecordVoice').addEventListener('click', async () => {
      const btn = $('btnRecordVoice');
      if (stopMicFn) {
        try {
          const res = await stopMicFn();
          stopMicFn = null;
          btn.innerHTML = 'تسجيل صوتي بالميكروفون';
          syncAudioUI(); renderBeatDots();
          showToast(`تم تسجيل التعليق (${res.duration.toFixed(1)}s)`);
        } catch (err) {
          stopMicFn = null;
          btn.innerHTML = 'تسجيل صوتي بالميكروفون';
          showToast('تعذر حفظ التسجيل الصوتي');
        }
        return;
      }
      try {
        stopMicFn = await A.startMicRecording();
        btn.innerHTML = '<span class="rec-dot"></span> إيقاف التسجيل وحفظه';
        showToast('جاري تسجيل الصوت...');
      } catch (err) {
        showToast(err.message || 'يرجى السماح بصلاحية الميكروفون');
      }
    });
    $('btnClearVoice').addEventListener('click', () => {
      A.clearVoiceover(); syncAudioUI(); renderBeatDots(); showToast('تم حذف التعليق الصوتي');
    });

    // TTS Preview
    $('btnSpeakPreview').addEventListener('click', () => {
      const text = project.captions.map(c => c.text).join('. ');
      AI.speakText(text, 'ar-EG');
      showToast('جاري قراءة السكريبت...');
    });
    $('btnStopSpeak').addEventListener('click', () => AI.stopSpeaking());

    // Color Grading
    const gradeBind = (id, key, lblId) => {
      $(id).addEventListener('input', (e) => {
        project.grade[key] = Number(e.target.value);
        $(lblId).textContent = e.target.value + '%';
        renderPreview(); persistProjects();
      });
    };
    gradeBind('gBright', 'brightness', 'gBrightVal');
    gradeBind('gContrast', 'contrast', 'gContrastVal');
    gradeBind('gSat', 'saturation', 'gSatVal');
    gradeBind('gWarm', 'warmth', 'gWarmVal');
    gradeBind('gVig', 'vignette', 'gVigVal');
    gradeBind('gLeak', 'leak', 'gLeakVal');
    gradeBind('gGrain', 'grain', 'gGrainVal');

    $('btnResetGrade').addEventListener('click', () => {
      pushHistory();
      project.grade = { lut: 'none', brightness: 100, contrast: 100, saturation: 100, warmth: 0, vignette: 0, leak: 0, grain: 0 };
      syncGradeUI(); renderPreview(); persistProjects();
    });

    // BYOK AI Hub
    $('aiProviderSelect').value = aiConfig.provider || 'gemini';
    syncAiProviderFields();
    $('aiProviderSelect').addEventListener('change', syncAiProviderFields);
    $('btnSaveAiCfg').addEventListener('click', saveCurrentAiFields);

    $('btnRunAiJob').addEventListener('click', async () => {
      saveCurrentAiFields();
      const prompt = $('aiPromptInput').value.trim();
      if (!prompt) { showToast('اكتب وصفاً أو موضوعاً أولاً'); return; }
      const p = $('aiProviderSelect').value;
      const resBox = $('aiResultBox');
      resBox.style.display = 'none';
      resBox.innerHTML = '';
      $('btnRunAiJob').disabled = true;

      try {
        let out;
        if (p === 'gemini') out = await AI.generateWithGeminiScript(aiConfig.geminiKey, prompt, appendAiLog);
        else if (p === 'fal') out = await AI.generateWithFal(aiConfig.falKey, aiConfig.falModel, prompt, appendAiLog);
        else if (p === 'replicate') out = await AI.generateWithReplicate(aiConfig.replicateKey, aiConfig.replicateModel, prompt, appendAiLog);
        else if (p === 'huggingface') out = await AI.generateWithHuggingFace(aiConfig.hfKey, aiConfig.hfModel, prompt, appendAiLog);
        else out = await AI.generateWithCustomEndpoint(aiConfig.customUrl, aiConfig.customKey, prompt, appendAiLog);

        resBox.style.display = 'flex';
        if (out.kind === 'script') {
          const pre = document.createElement('div');
          pre.style.whiteSpace = 'pre-wrap';
          pre.style.fontSize = '12.5px';
          pre.textContent = out.text;
          const useBtn = document.createElement('button');
          useBtn.className = 'btn btn-primary btn-sm';
          useBtn.textContent = 'حوّل السكريبت لفيديو فوراً';
          useBtn.addEventListener('click', () => {
            $('scriptInput').value = out.text;
            $('btnGenerateFromScript').click();
          });
          resBox.append(pre, useBtn);
        } else if (out.kind === 'video') {
          const v = document.createElement('video');
          v.src = out.url; v.controls = true; v.playsInline = true;
          const insBtn = document.createElement('button');
          insBtn.className = 'btn btn-teal btn-sm';
          insBtn.textContent = '+ إضافة الفيديو للتايم لاين';
          insBtn.addEventListener('click', () => insertRemoteMediaIntoTimeline('video', out.url));
          resBox.append(v, insBtn);
        } else {
          const img = document.createElement('img');
          img.src = out.url;
          const insBtn = document.createElement('button');
          insBtn.className = 'btn btn-teal btn-sm';
          insBtn.textContent = '+ إضافة الصورة للتايم لاين';
          insBtn.addEventListener('click', () => insertRemoteMediaIntoTimeline('image', out.url));
          resBox.append(img, insBtn);
        }
        showToast('اكتمل التوليد بنجاح!');
      } catch (err) {
        appendAiLog('ERROR: ' + (err.message || err));
        showToast(err.message || 'فشل الاتصال بمزود AI');
      } finally {
        $('btnRunAiJob').disabled = false;
      }
    });

    // Export Modal
    $('btnOpenExport').addEventListener('click', () => {
      $('exportEngineInfo').textContent = isNativeAndroid()
        ? 'محرك أندرويد الأصلي H.264 + AAC MP4 — يُحفظ مباشرة في المعرض (Movies/WamdaStudio) بدون علامة مائية أو أي حدود.'
        : 'محرك المتصفح المباشر (MediaRecorder) — يصدر الفيديو مع الصوت للتحميل المباشر بدون علامة مائية أو أي حدود.';
      $('exportModal').classList.add('open');
    });
    $('btnCloseExport').addEventListener('click', () => {
      if (exporting) exportCancelFlag = true;
      $('exportModal').classList.remove('open');
    });
    $('btnStartExport').addEventListener('click', runExport);
    $('btnCancelExport').addEventListener('click', () => { exportCancelFlag = true; });
    $('btnShareExport').addEventListener('click', () => {
      if (lastExportedUri && window.WamdaNative && window.WamdaNative.shareVideo) {
        window.WamdaNative.shareVideo(lastExportedUri);
      }
    });

    // Projects Modal
    $('btnProjects').addEventListener('click', () => {
      renderProjectsModal();
      $('projectsModal').classList.add('open');
    });
    $('btnCloseProjects').addEventListener('click', () => $('projectsModal').classList.remove('open'));
    $('btnNewProject').addEventListener('click', () => {
      const name = $('projectNameInput').value.trim() || `مشروع ${projectsList.length + 1}`;
      project = createDefaultProject(name);
      selectedClipIdx = 0; playhead = 0; audioLoadedForStyle = '';
      persistProjects();
      renderProjectsModal();
      syncAllUI();
      $('projectNameInput').value = '';
      $('projectsModal').classList.remove('open');
      showToast(`تم إنشاء: ${name}`);
    });
  }

  // --- Clone Reference Video / Link Controller ---
  let currentBlueprint = null;
  let pendingCustomMedia = [];

  function setRefProgress(show, pct, msg) {
    $('refProgressWrap').style.display = show ? 'flex' : 'none';
    if (show) {
      $('refProgressFill').style.width = `${pct}%`;
      $('refProgressPct').textContent = `${pct}%`;
      $('refProgressText').textContent = msg || 'جاري التحليل...';
    }
  }

  function renderBlueprintCard(bp) {
    currentBlueprint = bp;
    $('refBlueprintCard').style.display = 'flex';
    const paceMap = { fast: 'سريع فيروسي', dynamic: 'ديناميكي', calm: 'سينمائي هادئ' };
    $('bpPacingTag').textContent = paceMap[bp.pacing] || 'ديناميكي';
    $('bpRatioTag').textContent = `${bp.ratio} • ${bp.bpm} BPM`;
    $('bpTitle').textContent = bp.title || 'فيديو مرجعي';
    $('bpStatsText').textContent = `${bp.cuts} مشاهد • متوسط اللقطة ${bp.avgShotDur}ث • المدة ${bp.duration}ث • فلتر ${bp.grade.lut.toUpperCase()}`;

    const th = $('bpThumb');
    if (bp.thumbDataUrl) {
      th.src = bp.thumbDataUrl;
      th.style.display = 'block';
    } else {
      th.style.display = 'none';
    }

    const sw = $('bpSwatches');
    sw.innerHTML = '';
    (bp.palette || []).forEach(hex => {
      const dot = document.createElement('span');
      dot.style.width = '20px';
      dot.style.height = '20px';
      dot.style.borderRadius = '6px';
      dot.style.background = hex;
      dot.style.border = '1px solid rgba(255,255,255,0.22)';
      dot.title = hex;
      sw.appendChild(dot);
    });
    if (!$('bpScriptInput').value.trim() && bp.title && bp.title !== 'فيديو مرجعي') {
      $('bpScriptInput').placeholder = `مثال: فيديو جديد بنفس أسلوب "${bp.title.slice(0, 32)}"`;
    }
  }

  async function applyBlueprintToStudio(customMediaList) {
    if (!currentBlueprint) return;
    pushHistory();
    const built = window.WamdaClone.buildProjectFromBlueprint(
      currentBlueprint,
      $('bpScriptInput').value.trim(),
      customMediaList && customMediaList.length ? customMediaList : null
    );
    project.ratio = built.ratio;
    project.grade = built.grade;
    project.musicStyle = built.musicStyle;
    project.bpm = built.bpm;
    project.captionConfig = built.captionConfig;
    project.beatPulseEnabled = built.beatPulseEnabled;
    project.clips = built.clips;
    project.captions = built.captions;
    selectedClipIdx = 0;
    playhead = 0;
    audioLoadedForStyle = '';
    await ensureMusicReady();
    syncAllUI();
    persistProjects();
    document.querySelector('.dock-btn[data-tab="edit"]').click();
    showToast(`تم بناء فيديو جديد بنفس الستايل (${built.clips.length} مشاهد • ${built.bpm} BPM)!`);
  }

  function bindCloneEvents() {
    if (!window.WamdaClone) return;
    $('btnPickRefVideo').addEventListener('click', () => $('refVideoInput').click());
    $('refVideoInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        setRefProgress(true, 8, 'جاري فتح الفيديو المرجعي...');
        const bp = await window.WamdaClone.analyzeVideoFile(file, file.name, (pct, msg) => setRefProgress(true, pct, msg));
        setRefProgress(false);
        renderBlueprintCard(bp);
        showToast('تم استخراج بصمة الفيديو! اضغط (اعمل فيديو بنفس الستايل)');
      } catch (err) {
        setRefProgress(false);
        showToast(err.message || 'تعذر تحليل الفيديو');
      }
    });

    $('btnAnalyzeRefLink').addEventListener('click', async () => {
      const url = $('refLinkInput').value.trim();
      if (!url) { showToast('الصق لينك الفيديو أولاً'); return; }
      try {
        setRefProgress(true, 12, 'جاري تحليل الرابط...');
        const bp = await window.WamdaClone.analyzeVideoLink(url, (pct, msg) => setRefProgress(true, pct, msg));
        setRefProgress(false);
        renderBlueprintCard(bp);
        showToast('تم تحليل ستايل الرابط بنجاح!');
      } catch (err) {
        setRefProgress(false);
        showToast(err.message || 'تعذر تحليل الرابط');
      }
    });

    $('btnApplyBlueprint').addEventListener('click', () => applyBlueprintToStudio(null));

    $('btnApplyBlueprintMedia').addEventListener('click', () => {
      if (!currentBlueprint) return;
      $('refCustomMediaInput').click();
    });

    $('refCustomMediaInput').addEventListener('change', (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length) return;
      pendingCustomMedia = [];
      let loaded = 0;
      const doneOne = () => {
        loaded++;
        if (loaded >= files.length) {
          applyBlueprintToStudio(pendingCustomMedia);
        }
      };
      files.forEach((file, idx) => {
        const url = URL.createObjectURL(file);
        const mid = 'refm_' + Date.now() + '_' + idx;
        if (file.type.startsWith('video/')) {
          const v = document.createElement('video');
          v.src = url; v.muted = true; v.playsInline = true;
          v.onloadedmetadata = () => {
            mediaCache[mid] = v;
            pendingCustomMedia[idx] = { type: 'video', mediaId: mid, label: file.name.slice(0, 12) };
            doneOne();
          };
          v.onerror = doneOne;
        } else {
          const img = new Image();
          img.onload = () => {
            mediaCache[mid] = img;
            const tc = document.createElement('canvas');
            tc.width = 120; tc.height = 80;
            tc.getContext('2d').drawImage(img, 0, 0, 120, 80);
            pendingCustomMedia[idx] = { type: 'image', mediaId: mid, thumbUrl: tc.toDataURL('image/jpeg', 0.7), label: file.name.slice(0, 12) };
            doneOne();
          };
          img.onerror = doneOne;
          img.src = url;
        }
      });
    });

    $('btnGeminiReplicaScript').addEventListener('click', async () => {
      if (!currentBlueprint) return;
      try {
        showToast('جاري كتابة سكريبت مطابق بـ Gemini AI...');
        const script = await window.WamdaClone.generateReplicaScriptWithGemini(
          aiConfig.geminiKey,
          currentBlueprint,
          $('bpScriptInput').value.trim()
        );
        if (script) {
          $('bpScriptInput').value = script;
          showToast('تم توليد السكريبت المطابق! اضغط (اعمل فيديو بنفس الستايل)');
        }
      } catch (err) {
        showToast(err.message || 'تعذر الاتصال بـ Gemini API');
      }
    });
  }

  // Android Share-to-Wamda callbacks
  window.onWamdaSharedLink = function (sharedText) {
    const match = String(sharedText || '').match(/https?:\/\/\S+/i);
    const url = match ? match[0] : String(sharedText || '').trim();
    document.querySelector('.dock-btn[data-tab="clone"]')?.click();
    if (url && /^https?:\/\//i.test(url)) {
      $('refLinkInput').value = url;
      showToast('تم استلام الرابط — جاري التحليل...');
      $('btnAnalyzeRefLink').click();
    } else if (sharedText) {
      $('bpScriptInput').value = sharedText;
    }
  };

  window.onWamdaSharedVideo = async function (fileUrl) {
    document.querySelector('.dock-btn[data-tab="clone"]')?.click();
    if (!fileUrl || !window.WamdaClone) return;
    try {
      setRefProgress(true, 10, 'جاري تحليل الفيديو المشارك...');
      const bp = await window.WamdaClone.analyzeVideoFile(fileUrl, 'فيديو مشارك', (pct, msg) => setRefProgress(true, pct, msg));
      setRefProgress(false);
      renderBlueprintCard(bp);
      showToast('تم تحليل الفيديو المشارك بنجاح!');
    } catch (err) {
      setRefProgress(false);
      showToast(err.message || 'تعذر تحليل الفيديو المشارك');
    }
  };

  // --- Boot Studio ---
  loadSavedProjects();
  buildStaticGrids();
  bindEvents();
  bindCloneEvents();
  syncAllUI();

  // Populate default script box
  $('scriptInput').value = AI.SCRIPT_TEMPLATES[0].script;

  // Gently generate starter beat markers visually without requiring user gesture
  setTimeout(() => {
    A.generateProceduralTrack(project.musicStyle, getTotalDuration() + 2, project.bpm)
      .then(() => { audioLoadedForStyle = project.musicStyle; renderBeatDots(); })
      .catch(() => {});
  }, 450);

})();
