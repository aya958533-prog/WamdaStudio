/* Wamda Studio — Procedural AI Scenes, Transitions, Filters & Kinetic Captions Engine */
(function (global) {
  'use strict';

  const SCENE_PRESETS = [
    { id: 'aurora',    nameAr: 'شفق كوني',     nameEn: 'Aurora',    palette: ['#04101c', '#1fd1b8', '#ff6b35', '#f5c451'] },
    { id: 'horizon',   nameAr: 'أفق نيون',     nameEn: 'Horizon',   palette: ['#0b0d14', '#ff5a36', '#f5b841', '#1b263b'] },
    { id: 'liquid',    nameAr: 'ذهب سائل',     nameEn: 'Liquid Gold', palette: ['#120e08', '#f5c451', '#ff7b3b', '#3a2713'] },
    { id: 'starfield', nameAr: 'سفر النجوم',   nameEn: 'Starfield', palette: ['#05070e', '#9de8ff', '#ff8f57', '#ffffff'] },
    { id: 'bokeh',     nameAr: 'بوكيه سينمائي', nameEn: 'Bokeh',    palette: ['#0f1218', '#ff8a5b', '#ffd166', '#2ec4b6'] },
    { id: 'waves',     nameAr: 'موجات صوتية',  nameEn: 'Waves',     palette: ['#080d14', '#1fd1b8', '#ff6b35', '#7be3d5'] },
    { id: 'retrowave', nameAr: 'شبكة شمسية',   nameEn: 'Sun Grid',  palette: ['#100810', '#ff5e3a', '#f5c451', '#1d1424'] },
    { id: 'dust',      nameAr: 'غبار ذهبي',    nameEn: 'Cinema Dust', palette: ['#0b0c0e', '#f5c451', '#ff6b35', '#d9a441'] },
  ];

  const LUT_FILTERS = [
    { id: 'none',    nameAr: 'أصلي',          nameEn: 'Original',     css: 'none', swatch: 'linear-gradient(135deg,#2a303c,#768091)' },
    { id: 'tealorg', nameAr: 'تيل وبرتقالي',  nameEn: 'Teal & Orange', css: 'contrast(1.14) saturate(1.22) sepia(0.12)', swatch: 'linear-gradient(135deg,#0f6d74,#ff7840)' },
    { id: 'sunset',  nameAr: 'غروب دافئ',     nameEn: 'Warm Sunset',  css: 'brightness(1.04) contrast(1.08) saturate(1.3) sepia(0.22)', swatch: 'linear-gradient(135deg,#e35d34,#f6c667)' },
    { id: 'noir',    nameAr: 'نوار سينمائي',  nameEn: 'Noir B&W',     css: 'grayscale(1) contrast(1.32) brightness(0.95)', swatch: 'linear-gradient(135deg,#101214,#cfd4da)' },
    { id: 'cyber',   nameAr: 'سايبر حاد',     nameEn: 'Cyber Sharp',  css: 'contrast(1.22) saturate(1.38) hue-rotate(-14deg)', swatch: 'linear-gradient(135deg,#0c2b36,#1fd1b8)' },
    { id: 'vintage', nameAr: 'فيلم كلاسيك',   nameEn: 'Vintage Film', css: 'sepia(0.32) contrast(0.94) brightness(1.05) saturate(0.88)', swatch: 'linear-gradient(135deg,#5a4636,#d8b88a)' },
    { id: 'hdr',     nameAr: 'HDR واضح',      nameEn: 'Crisp HDR',    css: 'contrast(1.18) saturate(1.18) brightness(1.03)', swatch: 'linear-gradient(135deg,#233142,#f2f5f7)' },
  ];

  const CAPTION_STYLES = [
    { id: 'hormozi',    nameAr: 'هورموزي بوب',  nameEn: 'Hormozi Pop' },
    { id: 'neon',       nameAr: 'نيون نبض',     nameEn: 'Neon Pulse' },
    { id: 'glass',      nameAr: 'زجاجي أنيق',   nameEn: 'Minimal Glass' },
    { id: 'box',        nameAr: 'تحديد صندوقي', nameEn: 'Box Highlight' },
    { id: 'typewriter', nameAr: 'آلة كاتبة',    nameEn: 'Typewriter' },
    { id: 'cinema',     nameAr: 'ترجمة سينما',  nameEn: 'Cinema Sub' },
  ];

  // Deterministic pseudo-random helper for crisp repeatable video exports
  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function hexToRgba(hex, a) {
    const h = (hex || '#ff6b35').replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r},${g},${b},${a})`;
  }

  function getScenePreset(id) {
    return SCENE_PRESETS.find(s => s.id === id) || SCENE_PRESETS[0];
  }

  function drawProceduralScene(ctx, w, h, sceneId, t, palette, beatPulse) {
    const pal = palette && palette.length >= 3 ? palette : getScenePreset(sceneId).palette;
    const pulse = beatPulse || 0;

    // Base rich gradient
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, pal[0]);
    bg.addColorStop(1, '#050608');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (sceneId === 'aurora') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 4; i++) {
        const cx = w * (0.25 + 0.5 * hash(i + 2)) + Math.sin(t * (0.55 + i * 0.17) + i * 1.9) * w * 0.24;
        const cy = h * (0.28 + 0.45 * hash(i + 9)) + Math.cos(t * (0.42 + i * 0.14) + i * 1.1) * h * 0.16;
        const rad = Math.max(w, h) * (0.42 + 0.08 * Math.sin(t + i) + pulse * 0.08);
        const col = pal[(i % 3) + 1];
        const g = ctx.createRadialGradient(cx, cy, rad * 0.02, cx, cy, rad);
        g.addColorStop(0, hexToRgba(col, 0.52 + pulse * 0.18));
        g.addColorStop(0.5, hexToRgba(col, 0.16));
        g.addColorStop(1, hexToRgba(col, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      // Subtle flowing light ribbon
      ctx.beginPath();
      const baseY = h * 0.52;
      for (let x = 0; x <= w; x += Math.max(12, w / 36)) {
        const y = baseY + Math.sin(x * 0.008 + t * 1.2) * h * 0.09 + Math.cos(x * 0.015 - t * 0.8) * h * 0.04;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineWidth = Math.max(2, h * 0.004);
      ctx.strokeStyle = hexToRgba(pal[1], 0.45 + pulse * 0.3);
      ctx.stroke();
      ctx.restore();
    } else if (sceneId === 'horizon') {
      const sunY = h * (0.56 - Math.sin(t * 0.35) * 0.03);
      const sunR = Math.min(w, h) * (0.21 + pulse * 0.035);
      // Warm atmospheric glow
      const sky = ctx.createRadialGradient(w * 0.5, sunY, sunR * 0.1, w * 0.5, sunY, Math.max(w, h) * 0.72);
      sky.addColorStop(0, hexToRgba(pal[2], 0.58));
      sky.addColorStop(0.32, hexToRgba(pal[1], 0.32));
      sky.addColorStop(1, hexToRgba(pal[0], 0));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Sun disc with cinema slices
      ctx.save();
      ctx.beginPath();
      ctx.arc(w * 0.5, sunY, sunR, 0, Math.PI * 2);
      const sg = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
      sg.addColorStop(0, pal[2]);
      sg.addColorStop(1, pal[1]);
      ctx.fillStyle = sg;
      ctx.fill();
      ctx.restore();

      // Mountain silhouettes
      for (let layer = 0; layer < 2; layer++) {
        ctx.beginPath();
        const horizonY = h * (0.62 + layer * 0.08);
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += Math.max(16, w / 28)) {
          const n = Math.sin(x * 0.009 + layer * 2.7 + t * 0.12 * (layer + 1)) * 0.5
                  + Math.cos(x * 0.021 - layer * 1.4) * 0.3;
          ctx.lineTo(x, horizonY + n * h * (0.09 - layer * 0.02));
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = layer === 0 ? '#12151e' : '#08090d';
        ctx.fill();
      }
      // Subtle horizon reflection line
      ctx.fillStyle = hexToRgba(pal[2], 0.35 + pulse * 0.25);
      ctx.fillRect(w * 0.15, h * 0.72, w * 0.7, Math.max(1.5, h * 0.0025));
    } else if (sceneId === 'liquid') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        const ang = t * (0.35 + i * 0.08) + i * 1.05;
        const x = w * 0.5 + Math.cos(ang) * w * (0.22 + 0.1 * Math.sin(t * 0.5 + i));
        const y = h * 0.5 + Math.sin(ang * 1.2) * h * (0.24 + 0.08 * Math.cos(t * 0.4 + i));
        const r = Math.min(w, h) * (0.28 + 0.08 * hash(i + 5) + pulse * 0.06);
        const col = i % 2 === 0 ? pal[1] : pal[2];
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, hexToRgba(col, 0.38));
        g.addColorStop(0.55, hexToRgba(col, 0.12));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Sweeping metallic highlight curves
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        for (let x = -20; x <= w + 20; x += Math.max(14, w / 30)) {
          const y = h * (0.25 + k * 0.25) + Math.sin(x * 0.007 + t * 0.9 + k * 2) * h * 0.12;
          if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = hexToRgba(pal[1], 0.28 + pulse * 0.2);
        ctx.lineWidth = Math.max(2, h * 0.005);
        ctx.stroke();
      }
      ctx.restore();
    } else if (sceneId === 'starfield') {
      const cx = w * 0.5, cy = h * 0.5;
      const count = 95;
      const speed = 0.55 + pulse * 0.45;
      for (let i = 0; i < count; i++) {
        const angle = hash(i * 3.1) * Math.PI * 2;
        const baseR = hash(i * 7.3);
        const z = ((baseR + t * speed * (0.28 + hash(i) * 0.32)) % 1);
        const depth = z * z;
        const dist = depth * Math.max(w, h) * 0.78;
        const x = cx + Math.cos(angle) * dist;
        const y = cy + Math.sin(angle) * dist;
        const prevDist = Math.max(0, (depth - 0.06 - pulse * 0.04) * Math.max(w, h) * 0.78);
        const px = cx + Math.cos(angle) * prevDist;
        const py = cy + Math.sin(angle) * prevDist;

        const col = i % 5 === 0 ? pal[2] : (i % 3 === 0 ? pal[1] : '#ffffff');
        ctx.strokeStyle = hexToRgba(col, Math.min(1, z * 1.15));
        ctx.lineWidth = Math.max(1, depth * (Math.min(w, h) * 0.006));
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      // Subtle core flare
      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * (0.26 + pulse * 0.06));
      core.addColorStop(0, hexToRgba(pal[1], 0.22));
      core.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, w, h);
    } else if (sceneId === 'bokeh') {
      const count = 26;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < count; i++) {
        const bx = (hash(i * 1.7) * 1.2 - 0.1 + Math.sin(t * 0.22 + i) * 0.06) * w;
        const by = (((hash(i * 5.3) - t * (0.04 + hash(i) * 0.05)) % 1.2) + 1.2) % 1.2 * h - h * 0.1;
        const r = Math.min(w, h) * (0.04 + hash(i * 9.1) * 0.12 + pulse * 0.02);
        const col = pal[(i % 3) + 1];
        const alpha = 0.09 + hash(i * 2.9) * 0.19;
        const g = ctx.createRadialGradient(bx, by, r * 0.15, bx, by, r);
        g.addColorStop(0, hexToRgba(col, alpha * 0.9));
        g.addColorStop(0.75, hexToRgba(col, alpha * 0.4));
        g.addColorStop(1, hexToRgba(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (sceneId === 'waves') {
      // Dynamic equalizer & sine ribbons
      const bars = 36;
      const barW = (w * 0.82) / bars;
      const startX = w * 0.09;
      const midY = h * 0.52;
      for (let i = 0; i < bars; i++) {
        const amp = (0.2 + 0.8 * Math.abs(Math.sin(t * 3.2 + i * 0.38) * Math.cos(t * 1.7 - i * 0.19))) * (0.85 + pulse * 0.55);
        const bh = Math.max(6, amp * h * 0.3);
        const x = startX + i * barW;
        const g = ctx.createLinearGradient(0, midY - bh, 0, midY + bh);
        g.addColorStop(0, pal[1]);
        g.addColorStop(0.5, pal[2]);
        g.addColorStop(1, pal[1]);
        ctx.fillStyle = g;
        ctx.globalAlpha = 0.65;
        ctx.fillRect(x + barW * 0.2, midY - bh * 0.5, barW * 0.6, bh);
      }
      ctx.globalAlpha = 1;
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += Math.max(12, w / 40)) {
          const y = midY + Math.sin(x * 0.015 + t * (2.6 + k) + k * 2) * h * (0.1 + pulse * 0.04);
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = hexToRgba(k === 0 ? pal[1] : pal[2], 0.72);
        ctx.lineWidth = Math.max(2, h * 0.004);
        ctx.stroke();
      }
    } else if (sceneId === 'retrowave') {
      const horizonY = h * 0.52;
      // Glowing sun orb
      const sr = Math.min(w, h) * (0.22 + pulse * 0.025);
      const sg = ctx.createLinearGradient(0, horizonY - sr, 0, horizonY);
      sg.addColorStop(0, pal[2]);
      sg.addColorStop(1, pal[1]);
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(w * 0.5, horizonY - sr * 0.15, sr, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();

      // Floor gradient
      const fg = ctx.createLinearGradient(0, horizonY, 0, h);
      fg.addColorStop(0, hexToRgba(pal[1], 0.26));
      fg.addColorStop(1, '#050408');
      ctx.fillStyle = fg;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // Perspective grid lines
      ctx.strokeStyle = hexToRgba(pal[2], 0.45 + pulse * 0.25);
      ctx.lineWidth = Math.max(1, h * 0.0022);
      for (let i = -8; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + i * w * 0.025, horizonY);
        ctx.lineTo(w * 0.5 + i * w * 0.16, h);
        ctx.stroke();
      }
      const speed = (t * 0.85) % 1;
      for (let j = 0; j < 10; j++) {
        const p = (j + speed) / 10;
        const y = horizonY + Math.pow(p, 2.2) * (h - horizonY);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    } else {
      // 'dust' — luxurious floating gold embers
      const rad = ctx.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      rad.addColorStop(0, hexToRgba(pal[1], 0.22 + pulse * 0.1));
      rad.addColorStop(0.6, hexToRgba(pal[2], 0.06));
      rad.addColorStop(1, '#050608');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 60; i++) {
        const x = (hash(i * 4.3) + Math.sin(t * 0.45 + i * 1.1) * 0.04) * w;
        const y = (((hash(i * 8.9) - t * (0.045 + hash(i) * 0.065)) % 1.1) + 1.1) % 1.1 * h;
        const r = Math.max(1, Math.min(w, h) * (0.002 + hash(i * 2.1) * 0.0065));
        const a = (0.35 + 0.65 * Math.abs(Math.sin(t * 1.5 + i))) * (0.7 + pulse * 0.35);
        ctx.fillStyle = hexToRgba(i % 3 === 0 ? pal[2] : pal[1], Math.min(1, a));
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function applyMotionTransform(ctx, w, h, motion, progress, speedCurve, beatPulse) {
    // Speed curve eases progress
    let p = Math.max(0, Math.min(1, progress));
    if (speedCurve === 'ease') p = p * p * (3 - 2 * p);
    else if (speedCurve === 'ramp') p = Math.pow(p, 1.55);

    let scale = 1.0 + (beatPulse || 0) * 0.055;
    let tx = 0, ty = 0;
    if (motion === 'zoomIn')    { scale *= 1.0 + p * 0.16; }
    else if (motion === 'zoomOut') { scale *= 1.18 - p * 0.16; }
    else if (motion === 'panLeft') { scale *= 1.14; tx = (0.05 - p * 0.10) * w; }
    else if (motion === 'panRight'){ scale *= 1.14; tx = (-0.05 + p * 0.10) * w; }
    else if (motion === 'float')   { scale *= 1.10; tx = Math.sin(p * Math.PI * 2) * w * 0.02; ty = Math.cos(p * Math.PI * 2) * h * 0.025; }
    else if (motion === 'punch')   { scale *= 1.0 + (p < 0.15 ? (0.15 - p) * 1.4 : 0.05 * p); }

    ctx.translate(w * 0.5 + tx, h * 0.5 + ty);
    ctx.scale(scale, scale);
    ctx.translate(-w * 0.5, -h * 0.5);
  }

  function drawCoverImage(ctx, img, w, h) {
    const iw = img.videoWidth || img.naturalWidth || img.width;
    const ih = img.videoHeight || img.naturalHeight || img.height;
    if (!iw || !ih) return;

    // Smart blurred background fill so landscape/portrait media both look cinema-grade in 9:16
    const imgRatio = iw / ih;
    const canRatio = w / h;
    let cw, ch, cx, cy;
    if (Math.abs(imgRatio - canRatio) > 0.45) {
      // Draw blurred backdrop
      ctx.save();
      const bScale = Math.max(w / iw, h / ih) * 1.08;
      ctx.filter = 'blur(22px) brightness(0.45)';
      ctx.drawImage(img, (w - iw * bScale) / 2, (h - ih * bScale) / 2, iw * bScale, ih * bScale);
      ctx.restore();
      // Contain crisp foreground
      const cScale = Math.min(w / iw, h / ih);
      cw = iw * cScale; ch = ih * cScale;
      cx = (w - cw) / 2; cy = (h - ch) / 2;
      ctx.drawImage(img, cx, cy, cw, ch);
    } else {
      const cScale = Math.max(w / iw, h / ih);
      cw = iw * cScale; ch = ih * cScale;
      cx = (w - cw) / 2; cy = (h - ch) / 2;
      ctx.drawImage(img, cx, cy, cw, ch);
    }
  }

  function buildFilterString(grade) {
    const parts = [];
    const lut = LUT_FILTERS.find(f => f.id === grade.lut);
    if (lut && lut.css !== 'none') parts.push(lut.css);
    if (grade.brightness !== 100) parts.push(`brightness(${(grade.brightness / 100).toFixed(2)})`);
    if (grade.contrast !== 100)   parts.push(`contrast(${(grade.contrast / 100).toFixed(2)})`);
    if (grade.saturation !== 100) parts.push(`saturate(${(grade.saturation / 100).toFixed(2)})`);
    if (grade.warmth > 0)         parts.push(`sepia(${(grade.warmth / 160).toFixed(2)})`);
    return parts.length ? parts.join(' ') : 'none';
  }

  function drawPostEffects(ctx, w, h, grade, t) {
    // Light Leak
    if (grade.leak > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const lx = w * (0.15 + 0.12 * Math.sin(t * 0.7));
      const ly = h * (0.2 + 0.1 * Math.cos(t * 0.5));
      const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, Math.max(w, h) * 0.65);
      lg.addColorStop(0, `rgba(255, 130, 56, ${(grade.leak / 100) * 0.55})`);
      lg.addColorStop(0.5, `rgba(245, 196, 81, ${(grade.leak / 100) * 0.18})`);
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    // Vignette
    if (grade.vignette > 0) {
      const vg = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.28, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(0,0,0,${(grade.vignette / 100) * 0.78})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
    }
    // Film Grain (fast procedural speckles)
    if (grade.grain > 0) {
      ctx.save();
      const count = Math.floor((grade.grain / 100) * 140);
      const seed = Math.floor(t * 24);
      for (let i = 0; i < count; i++) {
        const gx = hash(seed + i * 13.7) * w;
        const gy = hash(seed * 3.1 + i * 7.9) * h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.1)';
        ctx.fillRect(gx, gy, 2, 2);
      }
      ctx.restore();
    }
  }

  function isArabicText(str) {
    return /[\u0600-\u06FF]/.test(str || '');
  }

  function wrapLines(ctx, text, maxWidth) {
    const words = (text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = current + ' ' + words[i];
      if (ctx.measureText(test).width <= maxWidth) current = test;
      else { lines.push(current); current = words[i]; }
    }
    lines.push(current);
    return lines;
  }

  function drawKineticCaption(ctx, w, h, text, capCfg, progress) {
    if (!text || !text.trim()) return;
    const style = capCfg.style || 'hormozi';
    const scaleFactor = (capCfg.size || 100) / 100;
    const baseFont = Math.round(Math.min(w, h) * (style === 'hormozi' ? 0.09 : 0.072) * scaleFactor);
    const rtl = isArabicText(text);

    ctx.save();
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${baseFont}px 'Tajawal', 'Cairo', 'Noto Sans Arabic', system-ui, sans-serif`;

    const maxWidth = w * 0.86;
    const displayText = style === 'typewriter'
      ? text.slice(0, Math.max(1, Math.ceil(text.length * Math.min(1, progress * 1.25))))
      : text;

    const lines = wrapLines(ctx, displayText, maxWidth);
    const lineHeight = baseFont * 1.32;
    const totalH = lines.length * lineHeight;
    let anchorY = h * 0.77;
    if (capCfg.position === 'top') anchorY = h * 0.22;
    else if (capCfg.position === 'center') anchorY = h * 0.5;
    const startY = anchorY - totalH / 2 + lineHeight / 2;

    const accentColor = capCfg.color || '#f5c451';
    const popScale = progress < 0.14 ? 0.84 + (progress / 0.14) * 0.22 : (progress < 0.22 ? 1.06 - ((progress - 0.14) / 0.08) * 0.06 : 1);

    // Flatten words to pick active word index
    const allWords = text.trim().split(/\s+/).filter(Boolean);
    const activeWordIdx = Math.min(allWords.length - 1, Math.floor(Math.max(0, progress) * allWords.length));

    if (style === 'glass' || style === 'cinema') {
      const padX = baseFont * 0.6;
      const padY = baseFont * 0.34;
      const boxW = Math.min(maxWidth + padX * 2, Math.max(...lines.map(l => ctx.measureText(l).width)) + padX * 2);
      const boxH = totalH + padY * 1.6;
      const bx = (w - boxW) / 2;
      const by = startY - lineHeight / 2 - padY * 0.8;
      ctx.fillStyle = style === 'cinema' ? 'rgba(0,0,0,0.68)' : 'rgba(14,17,24,0.58)';
      roundRect(ctx, bx, by, boxW, boxH, style === 'cinema' ? 8 : Math.min(18, baseFont * 0.45));
      ctx.fill();
      if (style === 'glass') {
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = Math.max(1.5, baseFont * 0.04);
        ctx.stroke();
      }
    }

    let wordCursor = 0;
    lines.forEach((line, li) => {
      const ly = startY + li * lineHeight;
      if (style === 'hormozi' || style === 'box') {
        ctx.save();
        ctx.translate(w / 2, ly);
        if (style === 'hormozi') ctx.scale(popScale, popScale);
        ctx.translate(-w / 2, -ly);

        // Word-by-word highlight layout
        const words = line.split(/\s+/).filter(Boolean);
        const spaceW = ctx.measureText(' ').width;
        const widths = words.map(wd => ctx.measureText(wd).width);
        const lineW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, words.length - 1);
        let curX = rtl ? (w / 2 + lineW / 2) : (w / 2 - lineW / 2);

        words.forEach((wd, wi) => {
          const isActive = wordCursor === activeWordIdx;
          const ww = widths[wi];
          const wx = rtl ? curX - ww / 2 : curX + ww / 2;

          if (style === 'box' && isActive) {
            ctx.fillStyle = accentColor;
            roundRect(ctx, wx - ww / 2 - baseFont * 0.16, ly - baseFont * 0.56, ww + baseFont * 0.32, baseFont * 1.12, 8);
            ctx.fill();
          }

          if (capCfg.stroke !== false) {
            ctx.lineJoin = 'round';
            ctx.lineWidth = Math.max(3, baseFont * 0.14);
            ctx.strokeStyle = 'rgba(0,0,0,0.88)';
            ctx.strokeText(wd, wx, ly);
          }

          ctx.fillStyle = style === 'box'
            ? (isActive ? '#0b0d10' : '#ffffff')
            : (isActive ? accentColor : '#ffffff');
          ctx.fillText(wd, wx, ly);

          curX = rtl ? curX - ww - spaceW : curX + ww + spaceW;
          wordCursor++;
        });
        ctx.restore();
      } else if (style === 'neon') {
        ctx.save();
        ctx.shadowColor = accentColor;
        ctx.shadowBlur = baseFont * 0.45;
        ctx.lineWidth = Math.max(2, baseFont * 0.08);
        ctx.strokeStyle = accentColor;
        ctx.strokeText(line, w / 2, ly);
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(line, w / 2, ly);
        ctx.restore();
      } else if (style === 'typewriter') {
        const suffix = (li === lines.length - 1 && Math.floor(progress * 8) % 2 === 0 && progress < 0.96) ? '|' : '';
        if (capCfg.stroke !== false) {
          ctx.lineWidth = Math.max(2.5, baseFont * 0.1);
          ctx.strokeStyle = 'rgba(0,0,0,0.82)';
          ctx.strokeText(line + suffix, w / 2, ly);
        }
        ctx.fillStyle = accentColor;
        ctx.fillText(line + suffix, w / 2, ly);
      } else {
        ctx.fillStyle = style === 'cinema' ? '#f9fafb' : '#ffffff';
        ctx.fillText(line, w / 2, ly);
      }
    });

    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function renderClipToBuffer(ctx, w, h, clip, localTime, duration, grade, mediaCache, beatPulse) {
    ctx.save();
    const progress = duration > 0 ? Math.max(0, Math.min(1, localTime / duration)) : 0;
    ctx.filter = buildFilterString(grade);
    ctx.save();
    applyMotionTransform(ctx, w, h, clip.motion || 'zoomIn', progress, clip.speedCurve || 'linear', beatPulse);

    const mediaEl = clip.mediaId ? mediaCache[clip.mediaId] : null;
    if (mediaEl && (clip.type === 'image' || clip.type === 'video')) {
      drawCoverImage(ctx, mediaEl, w, h);
    } else {
      const preset = getScenePreset(clip.sceneId || 'aurora');
      drawProceduralScene(ctx, w, h, clip.sceneId || 'aurora', localTime + (clip.seedOffset || 0), clip.palette || preset.palette, beatPulse);
    }
    ctx.restore();
    ctx.filter = 'none';
    drawPostEffects(ctx, w, h, grade, localTime);
    ctx.restore();
  }

  // Reusable offscreen buffer for transitions
  let transCanvas = null;
  let transCtx = null;
  function ensureTransCanvas(w, h) {
    if (!transCanvas || transCanvas.width !== w || transCanvas.height !== h) {
      transCanvas = document.createElement('canvas');
      transCanvas.width = w;
      transCanvas.height = h;
      transCtx = transCanvas.getContext('2d');
    }
    return { c: transCanvas, ctx: transCtx };
  }

  function renderTransition(ctx, w, h, type, tNorm, drawPrevFn, drawCurrFn) {
    const p = Math.max(0, Math.min(1, tNorm));
    if (type === 'cut' || p >= 1) {
      drawCurrFn(ctx);
      return;
    }
    const { c: prevC, ctx: prevCtx } = ensureTransCanvas(w, h);
    drawPrevFn(prevCtx);

    if (type === 'fade') {
      ctx.drawImage(prevC, 0, 0);
      ctx.save();
      ctx.globalAlpha = p;
      drawCurrFn(ctx);
      ctx.restore();
    } else if (type === 'slide') {
      const e = p * p * (3 - 2 * p);
      ctx.save();
      ctx.translate(-w * e, 0);
      ctx.drawImage(prevC, 0, 0);
      ctx.restore();
      ctx.save();
      ctx.translate(w * (1 - e), 0);
      drawCurrFn(ctx);
      ctx.restore();
    } else if (type === 'wipe') {
      ctx.drawImage(prevC, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w * p, h);
      ctx.clip();
      drawCurrFn(ctx);
      ctx.restore();
    } else if (type === 'zoom') {
      const s = 1 + (1 - p) * 0.45;
      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.translate(w / 2, h / 2);
      ctx.scale(1 + p * 0.35, 1 + p * 0.35);
      ctx.drawImage(prevC, -w / 2, -h / 2);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = p;
      ctx.translate(w / 2, h / 2);
      ctx.scale(s, s);
      ctx.translate(-w / 2, -h / 2);
      drawCurrFn(ctx);
      ctx.restore();
    } else if (type === 'flash' || type === 'filmburn') {
      if (p < 0.5) ctx.drawImage(prevC, 0, 0); else drawCurrFn(ctx);
      const flashAlpha = 1 - Math.abs(p - 0.5) * 2;
      ctx.save();
      ctx.fillStyle = type === 'filmburn'
        ? `rgba(255, 130, 40, ${flashAlpha * 0.92})`
        : `rgba(255, 255, 255, ${flashAlpha * 0.95})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else {
      drawCurrFn(ctx);
    }
  }

  global.WamdaScenes = {
    SCENE_PRESETS,
    LUT_FILTERS,
    CAPTION_STYLES,
    getScenePreset,
    drawProceduralScene,
    renderClipToBuffer,
    renderTransition,
    drawKineticCaption,
    hexToRgba,
  };
})(window);
