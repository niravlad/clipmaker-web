'use strict';
const $ = id => document.getElementById(id);
const canvas = $('stage'), ctx = canvas.getContext('2d'), video = $('video');
const small = document.createElement('canvas');
small.width = 54; small.height = 96;

const FONTS = ['Impact', 'Arial Black', 'Segoe UI', 'Arial', 'Verdana', 'Trebuchet MS', 'Georgia', 'Times New Roman', 'Courier New', 'Comic Sans MS'];
const layers = [];
let selected = null, cues = [], logo = null, exporting = false, audio = null, boxes = [];

const num = id => parseFloat($(id).value) || 0;
const clipStart = () => Math.max(0, num('start'));
const clipEnd = () => Math.min(video.duration || 0, num('end') || video.duration || 0);

/* ---------- drawing ---------- */
function drawVideo(W, H, mode) {
  const vw = video.videoWidth, vh = video.videoHeight;
  const s = mode === 'cover' ? Math.max(W / vw, H / vh) : Math.min(W / vw, H / vh);
  ctx.drawImage(video, (W - vw * s) / 2, (H - vh * s) / 2, vw * s, vh * s);
}

function drawBackground(W, H) {
  const layout = $('layout').value;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  if (layout === 'gradient') {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, $('grad1').value);
    g.addColorStop(1, $('grad2').value);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  if (!video.videoWidth) return;
  ctx.filter = `brightness(${num('bright')}%) contrast(${num('contrast')}%) saturate(${num('sat')}%)`;
  if (layout === 'blur') {
    // Drawing through a tiny canvas gives a cheap blur that works in every browser.
    const c = small.getContext('2d');
    const s = Math.max(small.width / video.videoWidth, small.height / video.videoHeight);
    const w = video.videoWidth * s, h = video.videoHeight * s;
    c.drawImage(video, (small.width - w) / 2, (small.height - h) / 2, w, h);
    ctx.drawImage(small, 0, 0, W, H);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(0, 0, W, H);
  }
  drawVideo(W, H, layout === 'crop' ? 'cover' : 'contain');
  ctx.filter = 'none';
}

function wrap(text, maxWidth) {
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > maxWidth) { out.push(line); line = word; }
      else line = next;
    }
    out.push(line);
  }
  return out;
}

// Returns the drawn bounds so the text can be picked up and dragged.
function drawText(t, W, H) {
  const k = W / 1080, size = t.size * k;
  ctx.save();
  ctx.font = `${t.italic ? 'italic ' : ''}${t.bold ? 'bold ' : ''}${size}px "${t.font}", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const lines = wrap(t.text, W * 0.92), lh = size * 1.2;
  const x = W * t.x / 100, y = H * t.y / 100;
  const width = Math.max(...lines.map(l => ctx.measureText(l).width)), height = lines.length * lh;
  if (t.box) {
    ctx.fillStyle = t.boxColor;
    ctx.fillRect(x - width / 2 - size * 0.3, y - height / 2 - size * 0.1, width + size * 0.6, height + size * 0.2);
  }
  lines.forEach((line, i) => {
    const ly = y - height / 2 + lh * (i + 0.5);
    if (t.shadow) { ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 12 * k; ctx.shadowOffsetY = 6 * k; }
    if (t.outline > 0) {
      ctx.lineWidth = t.outline * 2 * k;
      ctx.strokeStyle = t.outlineColor;
      ctx.strokeText(line, x, ly);
      ctx.shadowColor = 'transparent';
    }
    ctx.fillStyle = t.color;
    ctx.fillText(line, x, ly);
    ctx.shadowColor = 'transparent';
  });
  ctx.restore();
  return { t, x1: x - width / 2, x2: x + width / 2, y1: y - height / 2, y2: y + height / 2 };
}

function drawLogo(W, H) {
  if (!logo) return;
  const k = W / 1080, d = num('logoSize') * k, m = 40 * k, pos = $('logoPos').value;
  const x = pos[1] === 'l' ? m : W - m - d, y = pos[0] === 't' ? m : H - m - d;
  const side = Math.min(logo.width, logo.height);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(logo, (logo.width - side) / 2, (logo.height - side) / 2, side, side, x, y, d, d);
  ctx.restore();
}

function fadeLevel() {
  const f = num('fade');
  if (!f || !video.duration) return 1;
  const t = video.currentTime;
  return Math.max(0, Math.min(1, (t - clipStart()) / f, (clipEnd() - t) / f));
}

function render() {
  const W = canvas.width, H = canvas.height;
  const rel = video.currentTime - clipStart();
  drawBackground(W, H);
  boxes = [];
  for (const t of layers) {
    if (!t.text.trim() || rel < t.from || (t.to > 0 && rel > t.to)) continue;
    boxes.push(drawText(t, W, H));
  }
  const cue = cues.find(c => video.currentTime >= c.a && video.currentTime < c.b);
  if (cue) {
    drawText({ text: cue.text, font: 'Arial Black', size: num('capSize'), color: '#ffffff', outline: 7,
      outlineColor: '#000000', bold: true, shadow: true, x: 50, y: num('capY') }, W, H);
  }
  drawLogo(W, H);
  const level = fadeLevel();
  if (exporting && level < 1) {
    ctx.fillStyle = `rgba(0,0,0,${1 - level})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (audio) audio.gain.gain.value = exporting ? level : 1;
}

function loop() {
  render();
  if (video.duration) {
    $('seek').value = video.currentTime;
    $('time').textContent = video.currentTime.toFixed(1) + 's';
    if (!exporting && !video.paused && video.currentTime >= clipEnd()) video.pause();
  }
  $('btnPlay').textContent = video.paused ? '▶ Play' : '⏸ Pause';
  requestAnimationFrame(loop);
}

/* ---------- inputs ---------- */
$('videoFile').onchange = e => {
  const file = e.target.files[0];
  if (!file) return;
  URL.revokeObjectURL(video.src);
  video.src = URL.createObjectURL(file);
  $('status').textContent = '';
  $('download').hidden = true;
};
video.onloadedmetadata = () => {
  $('start').value = 0;
  $('end').value = Math.min(60, video.duration).toFixed(1);
  $('seek').max = video.duration;
  for (const id of ['btnPlay', 'seek', 'btnExport']) $(id).disabled = false;
  video.currentTime = 0.01;
};
video.onerror = () => { $('status').textContent = 'This browser cannot play that video. Try an MP4 (H.264).'; };

$('btnPlay').onclick = () => {
  if (!video.paused) return video.pause();
  if (video.currentTime < clipStart() || video.currentTime >= clipEnd() - 0.1) video.currentTime = clipStart();
  video.play();
};
$('seek').oninput = e => { video.currentTime = +e.target.value; };
$('start').onchange = () => { video.currentTime = clipStart(); };
$('res').onchange = e => {
  canvas.width = +e.target.value;
  canvas.height = canvas.width * 16 / 9;
};
$('logoFile').onchange = async e => {
  const f = e.target.files[0];
  logo = f ? await createImageBitmap(f) : null;
};
$('srtFile').onchange = async e => {
  const f = e.target.files[0];
  cues = f ? parseSubtitles(await f.text()) : [];
  $('status').textContent = f ? `Loaded ${cues.length} caption lines.` : '';
};

function parseSubtitles(src) {
  const secs = s => s.trim().split(' ')[0].replace(',', '.').split(':').reduce((a, p) => a * 60 + parseFloat(p), 0);
  return src.replace(/\r/g, '').split('\n\n').map(block => {
    const lines = block.split('\n');
    const i = lines.findIndex(l => l.includes('-->'));
    if (i < 0) return null;
    const [a, b] = lines[i].split('-->').map(secs);
    return { a, b, text: lines.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').trim() };
  }).filter(c => c && c.text);
}

/* ---------- text layers ---------- */
const fields = [...document.querySelectorAll('[data-k]')];
for (const f of FONTS) document.querySelector('[data-k=font]').add(new Option(f, f));

function refreshText() {
  $('chips').replaceChildren(...layers.map((t, i) => {
    const b = document.createElement('button');
    b.textContent = t.text.trim().slice(0, 18) || 'Text ' + (i + 1);
    b.className = t === selected ? 'on' : '';
    b.onclick = () => { selected = t; refreshText(); };
    return b;
  }));
  $('textEditor').hidden = !selected;
  if (!selected) return;
  for (const el of fields) {
    if (el === document.activeElement) continue;
    if (el.type === 'checkbox') el.checked = selected[el.dataset.k];
    else el.value = selected[el.dataset.k];
  }
}

$('btnAddText').onclick = () => {
  selected = { text: 'Your text', font: 'Impact', size: 90, color: '#ffffff', outline: 6, outlineColor: '#000000',
    box: false, boxColor: '#dc2626', bold: false, italic: false, shadow: true, from: 0, to: 0,
    x: 50, y: 12 + (layers.length % 8) * 10 };
  layers.push(selected);
  refreshText();
};
$('btnDelText').onclick = () => {
  layers.splice(layers.indexOf(selected), 1);
  selected = layers[layers.length - 1] || null;
  refreshText();
};
for (const el of fields) {
  el.oninput = () => {
    const numeric = el.type === 'range' || el.type === 'number';
    selected[el.dataset.k] = el.type === 'checkbox' ? el.checked : numeric ? parseFloat(el.value) || 0 : el.value;
    if (el.dataset.k === 'text') refreshText();
  };
}

/* ---------- drag text on the preview ---------- */
let drag = null;
function point(e) {
  // The canvas is letterboxed inside its element (object-fit: contain).
  const r = canvas.getBoundingClientRect();
  const s = Math.min(r.width / canvas.width, r.height / canvas.height);
  return {
    x: (e.clientX - r.left - (r.width - canvas.width * s) / 2) / s,
    y: (e.clientY - r.top - (r.height - canvas.height * s) / 2) / s,
  };
}
canvas.onpointerdown = e => {
  if (exporting) return;
  const p = point(e);
  const hit = [...boxes].reverse().find(b => p.x >= b.x1 && p.x <= b.x2 && p.y >= b.y1 && p.y <= b.y2);
  if (!hit) return;
  selected = hit.t;
  drag = { dx: hit.t.x - p.x / canvas.width * 100, dy: hit.t.y - p.y / canvas.height * 100 };
  canvas.setPointerCapture(e.pointerId);
  refreshText();
};
canvas.onpointermove = e => {
  if (!drag) return;
  const p = point(e), clamp = v => Math.max(0, Math.min(100, v));
  selected.x = clamp(p.x / canvas.width * 100 + drag.dx);
  selected.y = clamp(p.y / canvas.height * 100 + drag.dy);
};
canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };

/* ---------- export ---------- */
function setupAudio() {
  if (audio) return;
  const ac = new AudioContext();
  const gain = ac.createGain();
  const out = ac.createMediaStreamDestination();
  ac.createMediaElementSource(video).connect(gain);
  gain.connect(out);
  gain.connect(ac.destination);
  audio = { ac, gain, out };
}

const seekTo = t => new Promise(resolve => {
  video.addEventListener('seeked', resolve, { once: true });
  video.currentTime = t;
});

$('btnExport').onclick = async () => {
  if (clipEnd() - clipStart() < 0.5) { $('status').textContent = 'End must be after Start.'; return; }
  if (!window.MediaRecorder || !canvas.captureStream) { $('status').textContent = 'Export needs a recent Chrome, Edge or Firefox.'; return; }
  const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
    .find(t => MediaRecorder.isTypeSupported(t));
  const controls = [...document.querySelectorAll('.right input, .right select, .right textarea, .right button, #btnPlay, #seek, #btnExport')];
  controls.forEach(c => { c.disabled = true; });
  $('download').hidden = true;
  let cancelled = false;
  const onHidden = () => { if (document.hidden) cancelled = true; };
  try {
    video.pause();
    setupAudio();
    await audio.ac.resume();
    await seekTo(clipStart());
    exporting = true;
    render();
    const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...audio.out.stream.getAudioTracks()]);
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8000000 });
    const chunks = [];
    recorder.ondataavailable = e => chunks.push(e.data);
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    document.addEventListener('visibilitychange', onHidden);
    await video.play();
    recorder.start(1000);
    await new Promise(resolve => {
      const timer = setInterval(() => {
        const done = (video.currentTime - clipStart()) / (clipEnd() - clipStart());
        $('status').textContent = `Recording ${Math.min(100, Math.round(done * 100))}% – keep this tab open and visible.`;
        if (cancelled || video.ended || video.currentTime >= clipEnd()) { clearInterval(timer); resolve(); }
      }, 50);
    });
    recorder.stop();
    video.pause();
    await stopped;
    if (cancelled) {
      $('status').textContent = 'Stopped because the tab was hidden. Press Create Short again.';
    } else {
      const blob = new Blob(chunks, { type: type.split(';')[0] });
      const link = $('download');
      URL.revokeObjectURL(link.href);
      link.href = URL.createObjectURL(blob);
      link.download = 'short.' + (type.startsWith('video/mp4') ? 'mp4' : 'webm');
      link.hidden = false;
      $('status').textContent = `Done – ${(blob.size / 1048576).toFixed(1)} MB`;
    }
  } catch (err) {
    $('status').textContent = 'Export failed: ' + err.message;
  } finally {
    document.removeEventListener('visibilitychange', onHidden);
    exporting = false;
    controls.forEach(c => { c.disabled = false; });
  }
};

requestAnimationFrame(loop);
