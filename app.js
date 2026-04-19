/* ════════════════════════════════════════════════
   WheatScan — app.js  (connected to best.pt)
   ════════════════════════════════════════════════ */

let mode      = 'upload';
let imageFile = null;
let imageURL  = null;
let cameraOn  = false;
let scanning  = false;
let stream    = null;

const uploadZone = document.getElementById('upload-zone');
const cameraZone = document.getElementById('camera-zone');
const fileInput  = document.getElementById('file-input');
const preview    = document.getElementById('preview');
const video      = document.getElementById('video');
const canvas     = document.getElementById('canvas');
const actionsDiv = document.getElementById('actions');
const errorBox   = document.getElementById('error-box');
const errorMsg   = document.getElementById('error-msg');
const emptyState = document.getElementById('empty-state');
const loadingEl  = document.getElementById('loading');
const resultArea = document.getElementById('result-area');
const disclaimer = document.getElementById('disclaimer');
const scanUpload = document.getElementById('scan-upload');
const scanCamera = document.getElementById('scan-camera');
const camHolder  = document.getElementById('cam-placeholder');

// ── MODE SWITCH ──────────────────────────────────
function switchMode(m) {
  mode = m;
  reset();
  document.getElementById('btn-upload').classList.toggle('active', m === 'upload');
  document.getElementById('btn-camera').classList.toggle('active', m === 'camera');
  uploadZone.classList.toggle('hidden', m === 'camera');
  cameraZone.classList.toggle('hidden', m === 'upload');
  if (m === 'camera') startCamera();
  renderButtons();
}

// ── FILE HANDLING ────────────────────────────────
uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.classList.add('dragover'); });
uploadZone.addEventListener('dragleave', () => { uploadZone.classList.remove('dragover'); });
uploadZone.addEventListener('drop', e => {
  e.preventDefault();
  uploadZone.classList.remove('dragover');
  handleFile(e.dataTransfer.files[0]);
});
uploadZone.addEventListener('click', () => { if (!imageFile) fileInput.click(); });
fileInput.addEventListener('change', () => { handleFile(fileInput.files[0]); });

function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showError('Please upload a valid image file (PNG, JPG, WEBP).');
    return;
  }
  hideError();
  imageFile = file;
  imageURL  = URL.createObjectURL(file);
  preview.src = imageURL;
  preview.classList.remove('hidden');
  uploadZone.classList.add('has-image');
  uploadZone.querySelector('.upload-icon').classList.add('hidden');
  uploadZone.querySelector('p').classList.add('hidden');
  uploadZone.querySelector('span').classList.add('hidden');
  clearResult();
  renderButtons();
}

// ── CAMERA ───────────────────────────────────────
async function startCamera() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    video.srcObject = stream;
    video.classList.add('active');
    camHolder.classList.add('hidden');
    cameraOn = true;
    renderButtons();
  } catch {
    showError('Camera access denied. Please allow camera permissions in your browser.');
  }
}

function stopCamera() {
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  video.classList.remove('active');
  cameraOn = false;
}

function capturePhoto() {
  canvas.width  = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  canvas.toBlob(blob => {
    stopCamera();
    imageFile = blob;
    imageURL  = URL.createObjectURL(blob);
    const captured = document.createElement('img');
    captured.src = imageURL;
    captured.style.cssText = 'width:100%; max-height:300px; object-fit:contain; display:block;';
    cameraZone.innerHTML = '';
    cameraZone.appendChild(captured);
    clearResult();
    renderButtons();
  }, 'image/jpeg', 0.92);
}

// ── ANALYZE (calls Flask /predict or /predict_camera) ──
async function analyze() {
  if (!imageFile || scanning) return;

  scanning = true;
  hideError();
  showLoading(true);
  scanUpload.classList.toggle('active', mode === 'upload');
  scanCamera.classList.toggle('active', mode === 'camera');
  renderButtons();

  try {
    let data;

    if (mode === 'upload') {
      // Send as FormData to /predict
      const formData = new FormData();
      formData.append('image', imageFile, 'image.jpg');
      const resp = await fetch('/predict', { method: 'POST', body: formData });
      data = await resp.json();
    } else {
      // Send as base64 to /predict_camera
      const b64 = await new Promise((res, rej) => {
        const reader = new FileReader();
        reader.onload  = () => res(reader.result);
        reader.onerror = rej;
        reader.readAsDataURL(imageFile);
      });
      const resp = await fetch('/predict_camera', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: b64 })
      });
      data = await resp.json();
    }

    if (data.error) throw new Error(data.error);
    showResult(data);

  } catch (e) {
    showError('Analysis failed: ' + (e.message || 'Server error, please try again.'));
  } finally {
    scanning = false;
    scanUpload.classList.remove('active');
    scanCamera.classList.remove('active');
    showLoading(false);
    renderButtons();
  }
}

// ── RESET ────────────────────────────────────────
function reset() {
  stopCamera();
  imageFile = null;
  imageURL  = null;
  preview.classList.add('hidden');
  preview.src = '';
  uploadZone.classList.remove('has-image', 'dragover');
  uploadZone.querySelectorAll('.hidden').forEach(el => el.classList.remove('hidden'));
  preview.classList.add('hidden');
  cameraZone.innerHTML = `
    <video id="video" autoplay playsinline muted></video>
    <canvas id="canvas" style="display:none"></canvas>
    <div class="camera-placeholder" id="cam-placeholder"><span>📷</span>Camera not started</div>
    <div class="scan-overlay" id="scan-camera">
      <div class="scan-line"></div>
      <div class="scan-corner tl"></div><div class="scan-corner tr"></div>
      <div class="scan-corner bl"></div><div class="scan-corner br"></div>
    </div>`;
  clearResult();
  hideError();
  renderButtons();
}

// ── BUTTONS ──────────────────────────────────────
function renderButtons() {
  actionsDiv.innerHTML = '';
  if (mode === 'upload') {
    if (!imageFile) {
      actionsDiv.innerHTML = `<button class="btn btn-primary" onclick="fileInput.click()">Choose File</button>`;
    } else {
      actionsDiv.innerHTML = `
        <button class="btn btn-primary" onclick="analyze()" ${scanning ? 'disabled' : ''}>
          ${scanning ? '⟳ Analyzing…' : '🔬 Analyze Disease'}
        </button>
        <button class="btn btn-sm" onclick="reset()">↺ Reset</button>`;
    }
  } else {
    if (!cameraOn && !imageFile) {
      actionsDiv.innerHTML = `<button class="btn btn-primary" onclick="startCamera()">Start Camera</button>`;
    } else if (cameraOn) {
      actionsDiv.innerHTML = `
        <button class="btn btn-gold" onclick="capturePhoto()">📸 Capture Photo</button>
        <button class="btn btn-sm" onclick="stopCamera(); renderButtons()">Stop</button>`;
    } else {
      actionsDiv.innerHTML = `
        <button class="btn btn-primary" onclick="analyze()" ${scanning ? 'disabled' : ''}>
          ${scanning ? '⟳ Analyzing…' : '🔬 Analyze Disease'}
        </button>
        <button class="btn btn-sm" onclick="reset()">↺ Reset</button>`;
    }
  }
}

function showLoading(show) {
  loadingEl.classList.toggle('hidden', !show);
  emptyState.classList.toggle('hidden', show);
}

function clearResult() {
  resultArea.innerHTML = '';
  emptyState.classList.remove('hidden');
  disclaimer.classList.add('hidden');
}

function showError(msg) { errorMsg.textContent = msg; errorBox.classList.remove('hidden'); }
function hideError()    { errorBox.classList.add('hidden'); }

// ── SHOW RESULT ──────────────────────────────────
function showResult(data) {
  emptyState.classList.add('hidden');

  const disease    = data.disease;
  const confidence = data.confidence;
  const rec        = data.recommendation;
  const isHealthy  = disease.toLowerCase() === 'healthy';

  const sevMap = {
    true:  { label: 'Healthy',      cls: 'badge-ok',   bar: '#4caf50', header: 'healthy' },
    false: { label: 'Disease Found', cls: 'badge-warn', bar: '#ff5722', header: 'sick'    },
  };
  const sev = sevMap[isHealthy];

  resultArea.innerHTML = `
    <div class="result-card">
      <div class="result-header ${sev.header}">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px;">
          <div>
            <p class="result-label">DIAGNOSIS</p>
            <h2 class="result-title">${disease}</h2>
          </div>
          <span class="result-badge ${sev.cls}">${sev.label}</span>
        </div>
        <div class="conf-row">
          <span>Confidence score</span>
          <span>${confidence}%</span>
        </div>
        <div class="bar">
          <div class="bar-fill" id="conf-bar" style="width:0%; background:${sev.bar}"></div>
        </div>
      </div>
      <div class="result-body">
        ${!isHealthy ? `
        <div class="treatment-box">
          <p class="section-title">RECOMMENDED ACTION</p>
          <ul class="treatment-list">
            <li><span class="step-num">01</span>${rec}</li>
          </ul>
        </div>` : `<p class="result-desc">✅ ${rec}</p>`}
      </div>
    </div>`;

  setTimeout(() => {
    const bar = document.getElementById('conf-bar');
    if (bar) bar.style.width = confidence + '%';
  }, 100);

  disclaimer.classList.remove('hidden');
}

renderButtons();
