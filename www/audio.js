/* Wamda Studio — Audio Engine, Royalty-Free Procedural Beats, Beat Detection & Voiceover Recorder */
(function (global) {
  'use strict';

  const MUSIC_STYLES = [
    { id: 'none',      nameAr: 'بدون موسيقى', nameEn: 'No Music',     bpm: 110 },
    { id: 'cinematic', nameAr: 'سينمائي',      nameEn: 'Cinematic',    bpm: 92 },
    { id: 'trap',      nameAr: 'تراب نبض',     nameEn: 'Trap Pulse',   bpm: 128 },
    { id: 'lofi',      nameAr: 'لو-فاي هادئ',  nameEn: 'Lo-Fi Chill',  bpm: 84 },
    { id: 'upbeat',    nameAr: 'إيقاعي حماسي', nameEn: 'Upbeat Pop',   bpm: 120 },
    { id: 'piano',     nameAr: 'بيانو دافئ',   nameEn: 'Ambient Piano', bpm: 78 },
  ];

  let audioCtx = null;
  let currentBuffer = null;
  let currentSource = null;
  let voiceBuffer = null;
  let voiceSource = null;
  let gainNode = null;
  let voiceGainNode = null;
  let beatTimes = [];
  let mediaRecorder = null;
  let recordedChunks = [];

  function ensureContext() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  // Synthesize a rich stereo music track via OfflineAudioContext (zero copyright, zero limits)
  async function generateProceduralTrack(styleId, durationSec, bpmOverride) {
    if (!styleId || styleId === 'none') {
      currentBuffer = null;
      beatTimes = [];
      return { buffer: null, beats: [] };
    }
    const style = MUSIC_STYLES.find(m => m.id === styleId) || MUSIC_STYLES[1];
    const bpm = Math.max(60, Math.min(180, bpmOverride || style.bpm));
    const sampleRate = 44100;
    const dur = Math.max(4, Math.min(180, durationSec || 12));
    const totalSamples = Math.floor(sampleRate * dur);
    const OffAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const off = new OffAC(2, totalSamples, sampleRate);

    const master = off.createGain();
    master.gain.value = 0.72;
    master.connect(off.destination);

    // Master gentle fade-in / fade-out
    master.gain.setValueAtTime(0.01, 0);
    master.gain.linearRampToValueAtTime(0.72, 0.35);
    master.gain.setValueAtTime(0.72, Math.max(0.4, dur - 1.1));
    master.gain.linearRampToValueAtTime(0.01, dur);

    const beatDur = 60 / bpm;
    const beats = [];

    // Chord progressions (MIDI notes)
    const chords = styleId === 'cinematic'
      ? [[45, 52, 57, 60], [41, 48, 53, 57], [48, 55, 60, 64], [43, 50, 55, 59]] // Am - F - C - G
      : styleId === 'trap'
      ? [[45, 52, 57], [45, 52, 57], [41, 48, 53], [43, 50, 55]]
      : styleId === 'lofi'
      ? [[50, 57, 60, 64], [43, 50, 55, 59], [48, 55, 59, 64], [45, 52, 55, 60]]
      : styleId === 'piano'
      ? [[48, 55, 60, 64], [45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59]]
      : [[48, 55, 60], [43, 50, 55], [45, 52, 57], [41, 48, 53]];

    const midiFreq = m => 440 * Math.pow(2, (m - 69) / 12);

    // Helper: punchy kick drum
    function scheduleKick(t, gainAmt) {
      const osc = off.createOscillator();
      const g = off.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(styleId === 'trap' ? 140 : 120, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.16);
      g.gain.setValueAtTime(gainAmt, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g); g.connect(master);
      osc.start(t); osc.stop(t + 0.3);
    }

    // Helper: crisp hi-hat burst
    function scheduleHat(t, gainAmt, open) {
      const len = Math.floor(sampleRate * (open ? 0.14 : 0.045));
      const nb = off.createBuffer(1, len, sampleRate);
      const data = nb.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
      const src = off.createBufferSource();
      src.buffer = nb;
      const hp = off.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6500;
      const g = off.createGain();
      g.gain.setValueAtTime(gainAmt, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (open ? 0.14 : 0.045));
      src.connect(hp); hp.connect(g); g.connect(master);
      src.start(t);
    }

    // Helper: soft pad / piano note
    function scheduleNote(t, midi, durNote, type, gainAmt, cutoff) {
      const osc = off.createOscillator();
      const lp = off.createBiquadFilter();
      const g = off.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(midiFreq(midi), t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(cutoff || 1400, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gainAmt, t + (type === 'sawtooth' ? 0.18 : 0.02));
      g.gain.exponentialRampToValueAtTime(0.0001, t + durNote);
      osc.connect(lp); lp.connect(g); g.connect(master);
      osc.start(t); osc.stop(t + durNote + 0.05);
    }

    let beatIdx = 0;
    for (let t = 0; t < dur - 0.1; t += beatDur) {
      beats.push(Number(t.toFixed(3)));
      const bar = Math.floor(beatIdx / 4);
      const step = beatIdx % 4;
      const chord = chords[bar % chords.length];

      // Pad/chords on beat 0 of every bar
      if (step === 0) {
        chord.forEach(n => {
          if (styleId === 'cinematic') scheduleNote(t, n, beatDur * 3.9, 'sawtooth', 0.075, 900);
          else if (styleId === 'lofi') scheduleNote(t, n + 12, beatDur * 3.6, 'triangle', 0.07, 1100);
          else if (styleId === 'piano') scheduleNote(t, n + 12, beatDur * 3.5, 'sine', 0.11, 2200);
          else scheduleNote(t, n, beatDur * 3.6, 'triangle', 0.06, 1300);
        });
      }

      // Arpeggio / melody
      if (styleId === 'piano' || styleId === 'cinematic' || styleId === 'upbeat') {
        const arpNote = chord[step % chord.length] + (styleId === 'upbeat' ? 24 : 12);
        scheduleNote(t + beatDur * 0.5, arpNote, beatDur * 0.9, styleId === 'piano' ? 'sine' : 'triangle', styleId === 'piano' ? 0.08 : 0.06, 2000);
      }

      // Bass / 808
      if (styleId === 'trap' && (step === 0 || step === 2)) {
        scheduleNote(t, chord[0] - 12, beatDur * 1.4, 'sine', 0.28, 320);
      } else if (styleId === 'upbeat') {
        scheduleNote(t, chord[0] - 12, beatDur * 0.7, 'triangle', 0.16, 480);
      }

      // Drums
      if (styleId === 'trap') {
        if (step === 0 || step === 2) scheduleKick(t, 0.55);
        scheduleHat(t, 0.09, false);
        scheduleHat(t + beatDur * 0.5, 0.07, false);
        if (step === 3 && beatIdx % 8 === 7) {
          scheduleHat(t + beatDur * 0.25, 0.08, false);
          scheduleHat(t + beatDur * 0.75, 0.08, false);
        }
      } else if (styleId === 'upbeat') {
        scheduleKick(t, 0.42);
        scheduleHat(t + beatDur * 0.5, 0.075, step === 2);
      } else if (styleId === 'lofi') {
        if (step === 0 || step === 2) scheduleKick(t, 0.3);
        scheduleHat(t + beatDur * 0.5, 0.045, false);
      } else if (styleId === 'cinematic') {
        if (step === 0) scheduleKick(t, 0.46);
      }

      beatIdx++;
    }

    currentBuffer = await off.startRendering();
    beatTimes = beats;
    return { buffer: currentBuffer, beats };
  }

  async function loadAudioFile(file) {
    const ctx = ensureContext();
    const arr = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr);
    currentBuffer = decoded;
    beatTimes = detectBeatsFromBuffer(decoded);
    return { buffer: decoded, beats: beatTimes, name: file.name };
  }

  // Real energy-onset beat detector over PCM channel 0
  function detectBeatsFromBuffer(buffer) {
    if (!buffer) return [];
    const sr = buffer.sampleRate;
    const data = buffer.getChannelData(0);
    const hop = Math.floor(sr * 0.05); // 50ms windows
    const energies = [];
    for (let i = 0; i < data.length; i += hop) {
      let sum = 0;
      const end = Math.min(data.length, i + hop);
      for (let j = i; j < end; j++) sum += data[j] * data[j];
      energies.push(Math.sqrt(sum / Math.max(1, end - i)));
    }
    const beats = [];
    let lastBeat = -1;
    const win = 16;
    for (let i = win; i < energies.length; i++) {
      let avg = 0;
      for (let k = i - win; k < i; k++) avg += energies[k];
      avg /= win;
      const t = (i * hop) / sr;
      if (energies[i] > Math.max(0.08, avg * 1.42) && t - lastBeat >= 0.32) {
        beats.push(Number(t.toFixed(3)));
        lastBeat = t;
      }
    }
    return beats;
  }

  function startPlayback(offsetSec, musicVol, voiceVol) {
    stopPlayback();
    const ctx = ensureContext();
    const now = ctx.currentTime;

    if (currentBuffer) {
      currentSource = ctx.createBufferSource();
      currentSource.buffer = currentBuffer;
      currentSource.loop = true;
      gainNode = ctx.createGain();
      gainNode.gain.value = musicVol != null ? musicVol : 0.7;
      currentSource.connect(gainNode);
      gainNode.connect(ctx.destination);
      const off = offsetSec % Math.max(0.1, currentBuffer.duration);
      currentSource.start(now, off);
    }

    if (voiceBuffer && offsetSec < voiceBuffer.duration) {
      voiceSource = ctx.createBufferSource();
      voiceSource.buffer = voiceBuffer;
      voiceGainNode = ctx.createGain();
      voiceGainNode.gain.value = voiceVol != null ? voiceVol : 1.0;
      voiceSource.connect(voiceGainNode);
      voiceGainNode.connect(ctx.destination);
      voiceSource.start(now, Math.max(0, offsetSec));
    }
  }

  function stopPlayback() {
    if (currentSource) {
      try { currentSource.stop(); } catch (_) {}
      currentSource = null;
    }
    if (voiceSource) {
      try { voiceSource.stop(); } catch (_) {}
      voiceSource = null;
    }
  }

  function setMusicVolume(v) {
    if (gainNode) gainNode.gain.value = v;
  }

  function setVoiceVolume(v) {
    if (voiceGainNode) voiceGainNode.gain.value = v;
  }

  function getBeatPulse(timeSec) {
    if (!beatTimes.length) return 0;
    for (let i = 0; i < beatTimes.length; i++) {
      const dt = timeSec - beatTimes[i];
      if (dt >= 0 && dt < 0.22) {
        return Math.pow(1 - dt / 0.22, 2);
      }
      if (beatTimes[i] > timeSec) break;
    }
    return 0;
  }

  // Live microphone recording -> stores directly into voiceBuffer
  async function startMicRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('الميكروفون غير متاح في هذا المتصفح');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(stream);
    return new Promise((resolve) => {
      mediaRecorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) recordedChunks.push(e.data); };
      mediaRecorder.start();
      resolve(() => new Promise(async (resStop, rejStop) => {
        if (!mediaRecorder) return resStop(null);
        mediaRecorder.onstop = async () => {
          stream.getTracks().forEach(tr => tr.stop());
          try {
            const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
            const ctx = ensureContext();
            const arr = await blob.arrayBuffer();
            voiceBuffer = await ctx.decodeAudioData(arr);
            resStop({ buffer: voiceBuffer, duration: voiceBuffer.duration });
          } catch (err) {
            rejStop(err);
          }
        };
        mediaRecorder.stop();
      }));
    });
  }

  function clearVoiceover() { voiceBuffer = null; }

  // Mix music + voiceover into a single AudioBuffer for WebM/MP4 export
  async function renderMixedAudioBuffer(durationSec, musicVol, voiceVol) {
    if (!currentBuffer && !voiceBuffer) return null;
    const sampleRate = 44100;
    const totalSamples = Math.max(1, Math.floor(sampleRate * durationSec));
    const OffAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const off = new OffAC(2, totalSamples, sampleRate);

    if (currentBuffer) {
      const s = off.createBufferSource();
      s.buffer = currentBuffer;
      s.loop = true;
      const g = off.createGain();
      g.gain.value = musicVol != null ? musicVol : 0.7;
      s.connect(g); g.connect(off.destination);
      s.start(0);
    }
    if (voiceBuffer) {
      const s = off.createBufferSource();
      s.buffer = voiceBuffer;
      const g = off.createGain();
      g.gain.value = voiceVol != null ? voiceVol : 1.0;
      s.connect(g); g.connect(off.destination);
      s.start(0);
    }
    return await off.startRendering();
  }

  // Convert AudioBuffer -> interleaved 16-bit PCM WAV Base64 (for native Android AAC muxing)
  function audioBufferToPcmWavBase64(buffer) {
    const numCh = Math.min(2, buffer.numberOfChannels);
    const sr = buffer.sampleRate;
    const len = buffer.length;
    const dataBytes = len * numCh * 2;
    const wav = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(wav);

    const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataBytes, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true);
    view.setUint32(24, sr, true);
    view.setUint32(28, sr * numCh * 2, true);
    view.setUint16(32, numCh * 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataBytes, true);

    const ch0 = buffer.getChannelData(0);
    const ch1 = numCh > 1 ? buffer.getChannelData(1) : ch0;
    let offset = 44;
    for (let i = 0; i < len; i++) {
      let s0 = Math.max(-1, Math.min(1, ch0[i]));
      view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
      offset += 2;
      if (numCh > 1) {
        let s1 = Math.max(-1, Math.min(1, ch1[i]));
        view.setInt16(offset, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
        offset += 2;
      }
    }

    const bytes = new Uint8Array(wav);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function createLiveAudioDestinationForExport(durationSec, musicVol, voiceVol) {
    const ctx = ensureContext();
    const dest = ctx.createMediaStreamDestination();
    const sources = [];
    if (currentBuffer) {
      const s = ctx.createBufferSource();
      s.buffer = currentBuffer;
      s.loop = true;
      const g = ctx.createGain();
      g.gain.value = musicVol != null ? musicVol : 0.7;
      s.connect(g); g.connect(dest);
      s.start(ctx.currentTime, 0, durationSec + 0.2);
      sources.push(s);
    }
    if (voiceBuffer) {
      const s = ctx.createBufferSource();
      s.buffer = voiceBuffer;
      const g = ctx.createGain();
      g.gain.value = voiceVol != null ? voiceVol : 1.0;
      s.connect(g); g.connect(dest);
      s.start(ctx.currentTime, 0);
      sources.push(s);
    }
    return {
      stream: dest.stream,
      stop: () => sources.forEach(s => { try { s.stop(); } catch (_) {} }),
    };
  }

  global.WamdaAudio = {
    MUSIC_STYLES,
    generateProceduralTrack,
    loadAudioFile,
    startPlayback,
    stopPlayback,
    setMusicVolume,
    setVoiceVolume,
    getBeatPulse,
    getBeats: () => beatTimes.slice(),
    hasMusic: () => !!currentBuffer,
    hasVoice: () => !!voiceBuffer,
    startMicRecording,
    clearVoiceover,
    renderMixedAudioBuffer,
    audioBufferToPcmWavBase64,
    createLiveAudioDestinationForExport,
  };
})(window);
