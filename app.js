/* GreenWave Captions — studio logic
   Everything runs in the browser: no server, no upload. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const FONTS = {
  'Anton': 'Anton, Impact, "Arial Narrow", sans-serif',
  'Bebas Neue': '"Bebas Neue", Anton, Impact, sans-serif',
  'Archivo Black': '"Archivo Black", Anton, sans-serif',
  'Poppins': 'Poppins, system-ui, sans-serif',
  'Bricolage Grotesque': '"Bricolage Grotesque", system-ui, sans-serif',
  'Playfair Display': '"Playfair Display", Georgia, serif',
  'Instrument Sans': '"Instrument Sans", system-ui, sans-serif'
};
const WEIGHTS = {
  'Anton': 400, 'Bebas Neue': 400, 'Archivo Black': 400, 'Poppins': 800,
  'Bricolage Grotesque': 800, 'Playfair Display': 700, 'Instrument Sans': 700
};

const PRESETS = {
  // AutoCap-style looks: word by word, active word carries the emphasis
  insta: {
    font: 'Playfair Display', upper: false, color: '#8d9aa9', hi: '#141414',
    box: 'block', boxFill: '#ffffff', size: 50, ls: 0, wpl: 4, rowWords: 4, reveal: false,
    pos: 0.72, shadow: false
  },
  india: {
    font: 'Poppins', upper: false, italic: true, wordColors: ['#ff8a1f', '#ffffff', '#22c55e'],
    color: '#ffffff', hi: '#ffffff', size: 62, wpl: 4, rowWords: 1, reveal: true, activeScale: 1.4,
    pos: 0.86, anchor: 'bottom', shadow: true
  },
  formal: {
    font: 'Bricolage Grotesque', upper: true, color: '#ffffff', hi: '#141414',
    size: 34, ls: 6, wpl: 6, rowWords: 6, reveal: false, activeBox: '#f5a623', maxWidth: 0.95,
    pos: 0.84, shadow: false
  },
  choice: {
    font: 'Poppins', upper: false, italic: true, color: '#ffffff', hi: '#ffd400',
    size: 58, wpl: 4, rowWords: 1, reveal: true, activeScale: 1.35, prevColor: '#8fd0ff',
    pos: 0.86, anchor: 'bottom', shadow: true
  },
  redink: {
    font: 'Poppins', upper: false, italic: true, color: '#ffffff', hi: '#ff2d2d',
    size: 42, wpl: 5, rowWords: 5, reveal: false, maxWidth: 0.95, pos: 0.84, shadow: true
  },
  white: {
    font: 'Bricolage Grotesque', upper: false, color: '#ffffff', hi: '#ffffff',
    size: 64, wpl: 4, rowWords: 1, reveal: true, dimAlpha: 0.62, pos: 0.86, anchor: 'bottom', shadow: true
  },
  purple: {
    font: 'Poppins', upper: false, color: '#a06bff', hi: '#ffffff',
    size: 58, wpl: 4, rowWords: 2, reveal: true, pos: 0.84, anchor: 'bottom', shadow: true
  },
  glow: {
    font: 'Poppins', upper: false, color: '#ffd400', hi: '#ffd400', glow: '#ffd400',
    size: 56, wpl: 4, rowWords: 2, reveal: true, pos: 0.84, anchor: 'bottom', shadow: false
  }
};

const state = {
  url: '', vw: 0, vh: 0, duration: 0,
  lines: [],
  style: { ...PRESETS.insta },
  asr: null, asrLoading: false,
  audioCtx: null, mediaSource: null, exporting: false,
  activeLine: -1
};

/* ---------------------------------------------------------------- utils */
function fmt(t) {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
function setStatus(msg) {
  const el = $('#hint');
  if (el) el.textContent = msg;
}

function showError(msg) {
  const el = document.getElementById('errNote');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function clearError() {
  const el = document.getElementById('errNote');
  if (el) { el.hidden = true; el.textContent = ''; }
}

function setDownloadProgress(pct) {
  const bar = document.getElementById('dlBar');
  const fill = document.getElementById('dlFill');
  const label = document.getElementById('dlPct');
  if (!bar) return;
  if (pct == null) { bar.hidden = true; return; }
  bar.hidden = false;
  if (fill) fill.style.width = pct + '%';
  if (label) label.textContent = pct + '%';
}

function updateExportState() {
  const has = Array.isArray(state.lines) && state.lines.length > 0;
  ['exportVideo', 'exportSrt', 'copyText'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.disabled = !has;
  });
  const st = document.getElementById('exportStatus');
  if (st && !has && /^Nothing exported/.test(st.textContent || '')) {
    st.textContent = 'Generate captions first, then the download buttons switch on.';
  }
}

/* ------------------------------------------------------------ renderer */
/** Draw one caption line onto a 2d context sized W x H. t = current time. */
function drawCaption(ctx, W, H, line, style, t) {
  if (!line || !line.words || !line.words.length) return;

  const base = (style.size / 1000) * H;
  const fam = FONTS[style.font] || FONTS.Poppins;
  const wt = WEIGHTS[style.font] || 700;
  const italic = style.italic ? 'italic ' : '';
  const fontAt = px => `${italic}${wt} ${px}px ${fam}`;

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // which words are on screen right now
  let words = line.words.map((w, i) => ({
    ...w, idx: i, text: style.upper ? w.w.toUpperCase() : w.w
  }));
  const activeIdx = words.findIndex(w => t >= w.start && t < w.end);
  let spoken = activeIdx >= 0 ? activeIdx : -1;
  if (spoken < 0) {
    for (let i = 0; i < words.length; i++) if (words[i].start <= t) spoken = i;
  }
  if (spoken < 0) { ctx.restore(); return; }
  const visible = style.reveal ? words.slice(0, spoken + 1) : words;
  if (!visible.length) { ctx.restore(); return; }
  const active = words[spoken];

  // per-word size + colour
  visible.forEach((w, i) => {
    const isActive = w === active;
    w.px = base * (isActive && style.activeScale ? style.activeScale : 1);
    if (style.wordColors) w.fill = style.wordColors[w.idx % style.wordColors.length];
    else if (isActive) w.fill = style.hi || style.color;
    else w.fill = style.prevColor || style.color;
    w.alpha = (!isActive && style.dimAlpha) ? style.dimAlpha : 1;
    ctx.font = fontAt(w.px);
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${((style.ls || 0) * w.px / 100).toFixed(2)}px`;
    w.width = ctx.measureText(w.text).width;
  });

  // greedy wrap using each word's own width
  const maxW = W * (style.maxWidth || 0.9);
  const spaceAt = px => { ctx.font = fontAt(px); const m = ctx.measureText(' ').width; return m; };
  const rows = [];
  let cur = [], curW = 0;
  const perRow = style.rowWords || 0;
  for (const w of visible) {
    if (perRow && cur.length >= perRow) { rows.push(cur); cur = []; curW = 0; }
    const sp = cur.length ? spaceAt(Math.max(cur[cur.length - 1].px, w.px)) : 0;
    if (cur.length && curW + sp + w.width > maxW) { rows.push(cur); cur = []; curW = 0; }
    const sp2 = cur.length ? spaceAt(Math.max(cur[cur.length - 1].px, w.px)) : 0;
    curW += sp2 + w.width;
    cur.push(w);
  }
  if (cur.length) rows.push(cur);

  const rowH = r => Math.max(...r.map(w => w.px)) * 1.18;
  const blockH = rows.reduce((a, r) => a + rowH(r), 0);
  const top = style.anchor === 'bottom' ? H * style.pos - blockH : H * style.pos - blockH / 2;
  const rowWidth = r => r.reduce((a, w, i) => a + w.width + (i ? spaceAt(Math.max(r[i - 1].px, w.px)) : 0), 0);
  const maxRowW = Math.max(...rows.map(rowWidth));

  // a plate behind the whole caption
  if (style.box === 'block') {
    const padX = base * 0.55, padY = base * 0.42;
    ctx.shadowColor = 'rgba(0,0,0,.35)';
    ctx.shadowBlur = base * 0.4;
    ctx.shadowOffsetY = base * 0.06;
    roundRect(ctx, (W - maxRowW) / 2 - padX, top - padY, maxRowW + padX * 2, blockH + padY * 2, base * 0.32);
    ctx.fillStyle = style.boxFill || '#ffffff';
    ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  }

  let rowTop = top;
  for (const row of rows) {
    const h = rowH(row);
    const baseline = rowTop + h - Math.max(...row.map(w => w.px)) * 0.24;
    let x = (W - rowWidth(row)) / 2;
    for (let i = 0; i < row.length; i++) {
      const w = row[i];
      if (i) x += spaceAt(Math.max(row[i - 1].px, w.px));
      ctx.font = fontAt(w.px);
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${((style.ls || 0) * w.px / 100).toFixed(2)}px`;

      // boxed active word (Formal Yellow)
      if (style.activeBox && w === active) {
        const pad = w.px * 0.16;
        roundRect(ctx, x - pad, baseline - w.px * 0.82, w.width + pad * 2, w.px * 1.06, w.px * 0.1);
        ctx.fillStyle = style.activeBox;
        ctx.fill();
      }

      if (style.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,.6)';
        ctx.shadowBlur = w.px * 0.2;
        ctx.shadowOffsetY = w.px * 0.04;
      } else { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
      if (style.glow && w === active) { ctx.shadowColor = style.glow; ctx.shadowBlur = w.px * 0.6; }

      if (!style.box && !style.activeBox) {
        ctx.lineWidth = Math.max(2, w.px * 0.13);
        ctx.strokeStyle = 'rgba(0,0,0,.6)';
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeText(w.text, x, baseline);
      }

      ctx.globalAlpha = w.alpha;
      ctx.fillStyle = w.fill || style.color;
      ctx.fillText(w.text, x, baseline);
      ctx.globalAlpha = 1;
      x += w.width;
    }
    rowTop += h;
  }

  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/* --------------------------------------------------------------- hero */
const HERO_LINES = (() => {
  const script = [
    ['And so my fellow', 0.35, 2.15],
    ['Americans, ask not', 2.15, 4.0],
    ['what your country', 4.0, 5.6],
    ['can do for you', 5.6, 7.05],
    ['ask what you can do', 7.05, 8.6],
    ['for your country.', 8.6, 10.2]
  ];
  return script.map(([text, start, end]) => {
    const ws = text.split(' ');
    const span = (end - start) / ws.length;
    return {
      start, end,
      words: ws.map((w, i) => ({ w, start: start + span * i, end: start + span * (i + 1) }))
    };
  });
})();

function startHero() {
  const video = $('#heroVideo');
  const canvas = $('#heroCanvas');
  if (!video || !canvas) return;
  const ctx = canvas.getContext('2d');
  // hero mockup captions: warm cream card, serif, gold active word
  const style = { font: 'Playfair Display', color: '#3f4d3a', hi: '#b8842f', box: 'block',
    boxFill: '#f7f2e7', size: 44, rowWords: 2, reveal: false, pos: 0.72, shadow: true, maxWidth: 0.82 };

  function size() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
  }
  size();
  addEventListener('resize', size);

  const t0 = performance.now();
  function frame(now) {
    const live = video.readyState >= 2 && video.videoWidth > 0 && !video.paused && video.currentTime > 0;
    const t = (live ? video.currentTime : (now - t0) / 1000) % 10.4;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const line = HERO_LINES.find(l => t >= l.start && t < l.end);
    if (line) drawCaption(ctx, canvas.width, canvas.height, line, style, t);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  video.play().catch(() => {});
}

/* -------------------------------------------------------------- studio */
const els = {};
function cacheEls() {
  ['fileInput', 'drop', 'startCard', 'editor', 'video', 'overlay', 'stage', 'playBtn',
   'tcNow', 'scrub', 'tcEnd', 'timeline', 'transcribeBtn', 'lang', 'newBtn', 'hint',
   'capCount', 'capList', 'addLine', 'presets', 'fontSel', 'sizeRange', 'sizeVal',
   'posSeg', 'colorText', 'colorHi', 'upperChk', 'shadowChk', 'wplRange', 'wplVal',
   'exportVideo', 'exportSrt', 'copyText', 'exportStatus', 'sampleBtn'
  ].forEach(id => { els[id] = document.getElementById(id); });
}

function overlayCtx() {
  const c = els.overlay, v = els.video;
  const W = state.vw || v.videoWidth || 720;
  const H = state.vh || v.videoHeight || 1280;
  const cap = 1280;
  const scale = Math.min(1, cap / Math.max(W, H));
  c.width = Math.round(W * scale);
  c.height = Math.round(H * scale);
  return c.getContext('2d');
}

function currentLine(t) {
  return state.lines.find(l => t >= l.start && t < l.end) || null;
}

function paintOverlay() {
  const ctx = overlayCtx();
  ctx.clearRect(0, 0, els.overlay.width, els.overlay.height);
  const t = els.video.currentTime;
  const line = currentLine(t);
  const idx = line ? state.lines.indexOf(line) : -1;
  if (idx !== state.activeLine) {
    state.activeLine = idx;
    highlightRow(idx);
  }
  if (line) drawCaption(ctx, els.overlay.width, els.overlay.height, line, state.style, t);
  els.tcNow.textContent = fmt(t);
  const head = $('.tl-playhead', els.timeline);
  if (head && state.duration) head.style.left = (t / state.duration * 100) + '%';
  if (!els.scrub.matches(':active') && state.duration) {
    els.scrub.value = Math.round(t / state.duration * 1000);
  }
}

let rafOn = false;
function loop() {
  if (!rafOn) return;
  paintOverlay();
  if (!els.video.paused && !els.video.ended) requestAnimationFrame(loop);
  else rafOn = false;
}
function startLoop() { if (!rafOn) { rafOn = true; requestAnimationFrame(loop); } }

/* ------------------------------------------------------- load a video */
async function loadVideoSrc(src, name, isBlobUrl) {
  const v = els.video;
  state.url = src;
  v.src = src;
  v.load();
  await new Promise((res, rej) => {
    const ok = () => { v.removeEventListener('loadeddata', ok); res(); };
    v.addEventListener('loadeddata', ok);
    v.addEventListener('error', () => rej(new Error('This file could not be played in the browser.')), { once: true });
  });
  state.duration = v.duration || 0;
  state.vw = v.videoWidth || 720;
  state.vh = v.videoHeight || 1280;
  clearError();
  els.startCard.hidden = true;
  els.editor.hidden = false;
  els.stage.classList.toggle('vertical', state.vh > state.vw * 1.05);
  els.tcEnd.textContent = fmt(state.duration);
  els.scrub.value = 0;
  els.editor.dataset.name = name || 'clip';
  state.lines = [];
  state.activeLine = -1;
  renderCaptionList();
  renderTimeline();
  paintOverlay();
  els.stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function loadFile(file) {
  if (!file) return;
  if (!/^video\//.test(file.type)) {
    setStatus('That file is not a video. Try an MP4, MOV or WebM clip.');
    return;
  }
  const url = URL.createObjectURL(file);
  setStatus('Loading the clip...');
  try {
    await loadVideoSrc(url, file.name, true);
    setStatus('Clip loaded. Press Generate captions.');
    els.transcribeBtn.disabled = false;
  } catch (e) {
    setStatus(e.message);
    showError(e.message + ' Try a different clip (MP4 or MOV works best).');
  }
}

/* ------------------------------------------------------- transcription */
async function getASR(onProgress) {
  if (state.asr) return state.asr;
  if (state.asrLoading) {
    while (state.asrLoading) await new Promise(r => setTimeout(r, 250));
    return state.asr;
  }
  state.asrLoading = true;
  try {
    setStatus('Loading the speech model (about 40 MB, first time only)...');
    const mod = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3');
    const { pipeline, env } = mod;
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
      env.backends.onnx.wasm.numThreads = 1;
    }
    const model = 'onnx-community/whisper-tiny';
    const progress = p => {
      if (p && p.status === 'progress' && p.total) {
        const pct = Math.max(0, Math.min(100, Math.round(p.progress || 0)));
        setStatus(`Downloading the speech model... ${pct}% (about 40 MB, once)`);
        setDownloadProgress(pct);
        if (els.transcribeBtn) els.transcribeBtn.textContent = `Downloading model ${pct}%`;
      }
      if (onProgress) onProgress(p);
    };
    const opts = { dtype: 'q8', device: 'wasm', progress_callback: progress };
    try {
      state.asr = await pipeline('automatic-speech-recognition', model, opts);
    } catch (e) {
      state.asr = await pipeline('automatic-speech-recognition', model, { progress_callback: progress });
    }
  } finally {
    state.asrLoading = false;
    setDownloadProgress(null);
    if (els.transcribeBtn && els.transcribeBtn.disabled) els.transcribeBtn.textContent = 'Generate captions';
  }
  return state.asr;
}

async function decodeToMono16k(fileOrUrl) {
  const buf = typeof fileOrUrl === 'string'
    ? await (await fetch(fileOrUrl)).arrayBuffer()
    : await fileOrUrl.arrayBuffer();
  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC();
  const audio = await ac.decodeAudioData(buf.slice(0));
  const sr = 16000;
  const off = new OfflineAudioContext(1, Math.ceil(audio.duration * sr), sr);
  const src = off.createBufferSource();
  src.buffer = audio;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  try { await ac.close(); } catch (e) {}
  return rendered.getChannelData(0);
}

function pushChunks(chunks, offset, out, lastEnd) {
  for (const c of chunks) {
    let [a, b] = c.timestamp || [];
    if (a == null) a = 0;
    if (b == null) b = a + 0.4;
    const text = (c.text || '').trim();
    if (!text) continue;
    const toks = text.split(/\s+/).filter(Boolean);
    const span = Math.max(0.16, b - a);
    toks.forEach((tk, i) => {
      const gs = offset + a + span * i / toks.length;
      const ge = offset + a + span * (i + 1) / toks.length;
      if (ge <= lastEnd + 0.01) return;
      out.push({ w: tk, start: Math.max(gs, lastEnd), end: ge });
      lastEnd = ge;
    });
  }
  return lastEnd;
}

async function transcribePcm(pcm, lang) {
  const asr = await getASR();
  const sr = 16000;
  const CH = 28 * sr, HOP = 26 * sr;
  const words = [];
  let lastEnd = 0;
  const langOpt = lang && lang !== 'auto' ? { language: lang } : {};
  for (let s = 0; s < pcm.length; s += HOP) {
    const slice = pcm.subarray(s, Math.min(s + CH, pcm.length));
    if (slice.length < sr * 0.35) break;
    let out = null;
    try {
      out = await asr(slice, { return_timestamps: 'word', chunk_length_s: 30, ...langOpt });
    } catch (e) {
      out = await asr(slice, { return_timestamps: true, ...langOpt });
    }
    lastEnd = pushChunks(out.chunks || [], s / sr, words, lastEnd);
    const done = Math.min(1, (s + slice.length) / pcm.length);
    setStatus(`Listening... ${Math.round(done * 100)}%`);
    if (s + CH >= pcm.length) break;
  }
  return words;
}

function buildLines(words, wpl) {
  if (!words.length) return [];
  const groups = [];
  let cur = [];
  const flush = () => { if (cur.length) { groups.push(cur); cur = []; } };
  for (const w of words) {
    cur.push(w);
    if (cur.length >= wpl || /[.!?]$/.test(w.w)) flush();
  }
  flush();
  return groups.map((ws, i) => {
    const start = ws[0].start;
    const nextStart = groups[i + 1] ? groups[i + 1][0].start : Infinity;
    let end = ws[ws.length - 1].end;
    end = Math.min(Math.max(end, start + 0.45), nextStart - 0.02);
    return { start, end: Math.max(end, start + 0.35), words: ws, text: ws.map(w => w.w).join(' ') };
  });
}

function reflowLines() {
  const words = state.lines.flatMap(l => l.words);
  if (!words.length) return;
  state.lines = buildLines(words, state.style.wpl);
  renderCaptionList();
  renderTimeline();
  paintOverlay();
}

async function runTranscribe() {
  if (!state.url || els.transcribeBtn.disabled) return;
  els.transcribeBtn.disabled = true;
  els.transcribeBtn.textContent = 'Working...';
  try {
    setStatus('Reading the audio track...');
    const pcm = await decodeToMono16k(state.url);
    const words = await transcribePcm(pcm, els.lang.value);
    if (!words.length) {
      setStatus('No speech found in that clip. Try a louder clip, or add lines by hand.');
      return;
    }
    state.lines = buildLines(words, state.style.wpl);
    renderCaptionList();
    renderTimeline();
    paintOverlay();
    setStatus(`Done. ${state.lines.length} caption lines. Edit any word, then export.`);
    $$('.tab')[0].click();
  } catch (e) {
    console.error(e);
    setStatus('Transcription failed: ' + (e.message || e) + '. You can still add lines by hand.');
  } finally {
    els.transcribeBtn.disabled = false;
    els.transcribeBtn.textContent = 'Generate captions';
  }
}

/* -------------------------------------------------------------- caption list */
function renderCaptionList() {
  updateExportState();
  const list = els.capList;
  list.innerHTML = '';
  els.capCount.textContent = state.lines.length
    ? `${state.lines.length} line${state.lines.length > 1 ? 's' : ''}`
    : 'No captions yet';
  if (!state.lines.length) {
    list.innerHTML = '<p class="empty-note">Captions will show up here, one line at a time. Tap a line to jump to it and fix the words.</p>';
    return;
  }
  state.lines.forEach((line, i) => {
    const row = document.createElement('div');
    row.className = 'cap-row';
    row.dataset.i = i;
    row.innerHTML = `<span class="cap-time">${fmt(line.start)}</span>
      <input class="cap-input" value="${line.text.replace(/"/g, '&quot;')}">
      <button class="cap-del" title="Delete line">×</button>`;
    row.addEventListener('click', e => {
      if (e.target.closest('.cap-del')) return;
      els.video.currentTime = line.start + 0.01;
      paintOverlay();
    });
    const input = $('.cap-input', row);
    input.addEventListener('input', () => {
      line.text = input.value;
      const ws = input.value.split(/\s+/).filter(Boolean);
      const span = Math.max(0.4, line.end - line.start);
      line.words = ws.map((w, k) => ({
        w,
        start: line.start + span * k / ws.length,
        end: line.start + span * (k + 1) / ws.length
      }));
      renderTimeline();
      paintOverlay();
    });
    $('.cap-del', row).addEventListener('click', () => {
      state.lines.splice(i, 1);
      renderCaptionList();
      renderTimeline();
      paintOverlay();
    });
    list.appendChild(row);
  });
  highlightRow(state.activeLine);
}

function highlightRow(i) {
  $$('.cap-row', els.capList).forEach(r => r.classList.toggle('active', Number(r.dataset.i) === i));
}

function renderTimeline() {
  const tl = els.timeline;
  tl.innerHTML = '';
  if (!state.duration) return;
  state.lines.forEach((l, i) => {
    const d = document.createElement('div');
    d.className = 'tl-block';
    d.dataset.i = i;
    d.style.left = (l.start / state.duration * 100) + '%';
    d.style.width = Math.max(0.6, (l.end - l.start) / state.duration * 100) + '%';
    d.textContent = l.text;
    tl.appendChild(d);
  });
  const head = document.createElement('div');
  head.className = 'tl-playhead';
  head.style.left = '0%';
  tl.appendChild(head);
  tl.onclick = e => {
    const r = tl.getBoundingClientRect();
    const p = (e.clientX - r.left) / r.width;
    els.video.currentTime = Math.max(0, Math.min(state.duration, p * state.duration));
    paintOverlay();
  };
}

/* -------------------------------------------------------------- style ui */
function applyStyleToUi() {
  const s = state.style;
  els.fontSel.value = s.font;
  els.sizeRange.value = Math.round(s.size);
  els.sizeVal.textContent = (s.size / 10).toFixed(1);
  els.colorText.value = s.color;
  els.colorHi.value = s.hi;
  els.upperChk.checked = s.upper;
  els.shadowChk.checked = s.shadow;
  els.wplRange.value = s.wpl;
  els.wplVal.textContent = s.wpl;
  $$('#posSeg button').forEach(b => b.classList.toggle('active', Math.abs(Number(b.dataset.pos) - s.pos) < 0.01));
}

function setPreset(name) {
  const p = PRESETS[name];
  if (!p) return;
  state.style = { ...p };
  $$('.preset').forEach(b => b.classList.toggle('active', b.dataset.preset === name));
  applyStyleToUi();
  if (state.lines.length) reflowLines();
  paintOverlay();
}

/* --------------------------------------------------------------- export */
function pickMime() {
  const list = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];
  for (const m of list) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
  }
  return '';
}

function srtTime(t) {
  const ms = Math.round((t % 1) * 1000);
  const s = Math.floor(t) % 60;
  const m = Math.floor(t / 60) % 60;
  const h = Math.floor(t / 3600);
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
}

function buildSrt() {
  return state.lines.map((l, i) =>
    `${i + 1}\n${srtTime(l.start)} --> ${srtTime(l.end)}\n${l.text}\n`
  ).join('\n');
}

async function exportVideo() {
  if (state.exporting) return;
  if (!state.lines.length) { els.exportStatus.textContent = 'Add or generate captions first.'; return; }
  const v = els.video;
  const btn = els.exportVideo;
  state.exporting = true;
  btn.disabled = true;
  btn.textContent = 'Rendering...';

  const W = Math.min(1080, state.vw || 720);
  const H = Math.round(W * (state.vh || 1280) / (state.vw || 720));
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const stream = canvas.captureStream(30);

  const AC = window.AudioContext || window.webkitAudioContext;
  state.audioCtx = state.audioCtx || new AC();
  if (state.audioCtx.state === 'suspended') await state.audioCtx.resume();
  if (!state.mediaSource) {
    state.mediaSource = state.audioCtx.createMediaElementSource(v);
    state.mediaSource.connect(state.audioCtx.destination);
  }
  const dest = state.audioCtx.createMediaStreamDestination();
  state.mediaSource.connect(dest);
  dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));

  const mime = pickMime();
  let rec;
  try {
    rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined);
  } catch (e) {
    state.exporting = false; btn.disabled = false; btn.textContent = 'Download captioned video';
    els.exportStatus.textContent = 'This browser cannot record video. Try Chrome.';
    return;
  }
  const actualMime = rec.mimeType || mime || 'video/webm';
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });

  v.currentTime = 0;
  v.muted = false;
  await v.play().catch(() => {});
  rec.start(250);

  await new Promise(resolve => {
    const draw = () => {
      if (v.ended || v.currentTime >= state.duration - 0.02) { resolve(); return; }
      ctx.drawImage(v, 0, 0, W, H);
      const line = currentLine(v.currentTime);
      if (line) drawCaption(ctx, W, H, line, state.style, v.currentTime);
      const pct = Math.round(v.currentTime / state.duration * 100);
      els.exportStatus.textContent = `Rendering... ${pct}%`;
      requestAnimationFrame(draw);
    };
    draw();
  });

  rec.stop();
  await stopped;
  v.pause();
  const ext = actualMime.includes('mp4') ? 'mp4' : 'webm';
  const name = (els.editor.dataset.name || 'clip').replace(/\.[^.]+$/, '');
  download(new Blob(chunks, { type: actualMime }), `${name}-captions.${ext}`);
  els.exportStatus.textContent = `Saved ${name}-captions.${ext} to your downloads.`;
  btn.disabled = false;
  btn.textContent = 'Download captioned video';
  state.exporting = false;
}

/* ----------------------------------------------------------------- wiring */
function wire() {
  // file input / drag and drop
  els.fileInput.addEventListener('change', e => loadFile(e.target.files[0]));
  ['dragenter', 'dragover'].forEach(ev => els.drop.addEventListener(ev, e => {
    e.preventDefault(); els.drop.classList.add('over');
  }));
  ['dragleave', 'drop'].forEach(ev => els.drop.addEventListener(ev, e => {
    e.preventDefault(); els.drop.classList.remove('over');
  }));
  els.drop.addEventListener('drop', e => {
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  els.sampleBtn.addEventListener('click', async () => {
    els.sampleBtn.disabled = true;
    try {
      try {
        await loadVideoSrc('VID-20261209-WA0043.mp4', 'sample', false);
      } catch (err) {
        setStatus('The sample clip could not be loaded.');
        showError('The sample clip did not load. Drop your own clip above and it will work the same way.');
        return;
      }
      els.transcribeBtn.disabled = false;
      setStatus('Sample clip loaded. Press Generate captions.');
    } catch (e) {
      setStatus('Could not load the sample clip: ' + e.message);
    } finally {
      els.sampleBtn.disabled = false;
    }
  });

  els.newBtn.addEventListener('click', () => {
    els.editor.hidden = true;
    els.startCard.hidden = false;
    state.lines = [];
    els.video.removeAttribute('src');
    els.video.load();
  });

  els.playBtn.addEventListener('click', () => {
    if (els.video.paused) { els.video.play(); } else { els.video.pause(); }
  });
  els.video.addEventListener('play', () => {
    els.playBtn.classList.add('playing');
    $('.ic-play', els.playBtn).hidden = true;
    $('.ic-pause', els.playBtn).hidden = false;
    startLoop();
  });
  els.video.addEventListener('pause', () => {
    els.playBtn.classList.remove('playing');
    $('.ic-play', els.playBtn).hidden = false;
    $('.ic-pause', els.playBtn).hidden = true;
    paintOverlay();
  });
  els.video.addEventListener('seeked', paintOverlay);
  els.video.addEventListener('timeupdate', () => { if (els.video.paused) paintOverlay(); });
  els.video.addEventListener('ended', () => { paintOverlay(); });

  els.scrub.addEventListener('input', () => {
    if (!state.duration) return;
    els.video.currentTime = els.scrub.value / 1000 * state.duration;
    paintOverlay();
  });

  els.transcribeBtn.addEventListener('click', runTranscribe);
  els.lang.addEventListener('change', () => {
    setStatus(els.lang.value === 'hi'
      ? 'Hindi is still beta: the small model gets words wrong. English is the reliable one for now.'
      : (state.lines.length ? 'Language set. Regenerate to apply.' : 'Language set.'));
  });

  // tabs
  $$('.tab').forEach(t => t.addEventListener('click', () => {
    $$('.tab').forEach(x => x.classList.toggle('active', x === t));
    $$('.panel').forEach(p => { p.hidden = p.dataset.panel !== t.dataset.tab; });
  }));

  // add a blank line at the playhead
  els.addLine.addEventListener('click', () => {
    const t = els.video.currentTime || 0;
    const line = { start: t, end: Math.min(t + 2, state.duration || t + 2), text: 'New line', words: [] };
    const span = line.end - line.start;
    line.words = [{ w: 'New', start: t, end: t + span / 2 }, { w: 'line', start: t + span / 2, end: line.end }];
    state.lines.push(line);
    state.lines.sort((a, b) => a.start - b.start);
    renderCaptionList();
    renderTimeline();
    paintOverlay();
  });

  // style controls
  $$('.preset').forEach(b => b.addEventListener('click', () => setPreset(b.dataset.preset)));
  els.fontSel.addEventListener('change', () => { state.style.font = els.fontSel.value; paintOverlay(); });
  els.sizeRange.addEventListener('input', () => {
    state.style.size = Number(els.sizeRange.value);
    els.sizeVal.textContent = (state.style.size / 10).toFixed(1);
    paintOverlay();
  });
  $$('#posSeg button').forEach(b => b.addEventListener('click', () => {
    state.style.pos = Number(b.dataset.pos);
    applyStyleToUi();
    paintOverlay();
  }));
  els.colorText.addEventListener('input', () => { state.style.color = els.colorText.value; paintOverlay(); });
  els.colorHi.addEventListener('input', () => { state.style.hi = els.colorHi.value; paintOverlay(); });
  els.upperChk.addEventListener('change', () => { state.style.upper = els.upperChk.checked; paintOverlay(); });
  els.shadowChk.addEventListener('change', () => { state.style.shadow = els.shadowChk.checked; paintOverlay(); });
  els.wplRange.addEventListener('input', () => {
    state.style.wpl = Number(els.wplRange.value);
    els.wplVal.textContent = state.style.wpl;
    if (state.lines.length) reflowLines();
  });

  // export
  els.exportVideo.addEventListener('click', exportVideo);
  els.video.addEventListener('error', () => {
    if (!els.editor.hidden) showError('This clip stopped playing. The file may have moved or failed to load - drop it again.');
  });
  updateExportState();
  els.exportSrt.addEventListener('click', () => {
    if (!state.lines.length) { els.exportStatus.textContent = 'Add or generate captions first.'; return; }
    const name = (els.editor.dataset.name || 'clip').replace(/\.[^.]+$/, '');
    download(new Blob([buildSrt()], { type: 'text/plain' }), `${name}.srt`);
    els.exportStatus.textContent = `Saved ${name}.srt`;
  });
  els.copyText.addEventListener('click', async () => {
    const text = state.lines.map(l => l.text).join('\n');
    try { await navigator.clipboard.writeText(text); els.exportStatus.textContent = 'Caption text copied.'; }
    catch (e) { els.exportStatus.textContent = 'Copy failed, select the text instead.'; }
  });
}

/* ------------------------------------------------------------------ boot */
function boot() {
  cacheEls();
  wire();
  applyStyleToUi();
  startHero();
  window.GW = {
    state, PRESETS, drawCaption, buildLines, loadVideoSrc, transcribePcm, decodeToMono16k,
    paintOverlay, setStatus, els,
    setLines(lines) {
      state.lines = lines;
      renderCaptionList();
      renderTimeline();
      paintOverlay();
    }
  };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
