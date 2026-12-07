// Post.at Enhanced Tracker — Popup Script

const DEFAULTS = {
  language: 'de',
  mapStyle: 'street',
  aiEnabled: false,
  aiProvider: 'gemini',
  aiKey: '',
  showMap: true,
  showEstimate: true,
};

// ── Load settings ────────────────────────────────────────────────────────────

chrome.storage.sync.get(DEFAULTS, (settings) => {
  // Language
  document.querySelector(`input[name="language"][value="${settings.language}"]`).checked = true;

  // Map style
  document.querySelector(`input[name="mapStyle"][value="${settings.mapStyle}"]`).checked = true;

  // AI
  document.getElementById('ai-enabled').checked = settings.aiEnabled;
  document.getElementById('ai-provider').value  = settings.aiProvider;
  document.getElementById('ai-key').value        = settings.aiKey;
  if (settings.aiEnabled) document.getElementById('ai-options').classList.remove('hidden');

  // Display toggles
  document.getElementById('show-map').checked      = settings.showMap;
  document.getElementById('show-estimate').checked = settings.showEstimate;

  updateAiHint(settings.aiProvider);
});

// ── Auto-save on any change ──────────────────────────────────────────────────

function save() {
  const settings = {
    language:    document.querySelector('input[name="language"]:checked')?.value  || 'de',
    mapStyle:    document.querySelector('input[name="mapStyle"]:checked')?.value  || 'street',
    aiEnabled:   document.getElementById('ai-enabled').checked,
    aiProvider:  document.getElementById('ai-provider').value,
    aiKey:       document.getElementById('ai-key').value.trim(),
    showMap:     document.getElementById('show-map').checked,
    showEstimate:document.getElementById('show-estimate').checked,
  };
  chrome.storage.sync.set(settings, () => showStatus('✓ Gespeichert'));
}

function showStatus(msg) {
  const bar = document.getElementById('status-bar');
  bar.textContent = msg;
  bar.style.opacity = '1';
  clearTimeout(bar._timer);
  bar._timer = setTimeout(() => { bar.style.opacity = '0'; }, 1500);
}

// Attach save to all inputs
document.querySelectorAll('input, select').forEach(el => {
  el.addEventListener('change', save);
});
// Debounced save for text input
let keyTimer;
document.getElementById('ai-key').addEventListener('input', () => {
  clearTimeout(keyTimer);
  keyTimer = setTimeout(save, 800);
});

// ── AI toggle ────────────────────────────────────────────────────────────────

document.getElementById('ai-enabled').addEventListener('change', function () {
  const opts = document.getElementById('ai-options');
  this.checked ? opts.classList.remove('hidden') : opts.classList.add('hidden');
});

// ── Show/hide API key ────────────────────────────────────────────────────────

document.getElementById('toggle-key').addEventListener('click', () => {
  const input = document.getElementById('ai-key');
  input.type = input.type === 'password' ? 'text' : 'password';
});

// ── AI provider hint ─────────────────────────────────────────────────────────

function updateAiHint(provider) {
  const hint = document.getElementById('ai-hint');
  const hints = {
    gemini:      '🆓 Gratis, keine Kreditkarte — Key holen: <a href="https://aistudio.google.com" target="_blank">aistudio.google.com</a>',
    groq:        '🆓 Gratis (14 400 Anfragen/Tag) — Key holen: <a href="https://console.groq.com" target="_blank">console.groq.com</a>',
    openrouter:  '🆓 Gratis-Modelle verfügbar — Key holen: <a href="https://openrouter.ai/keys" target="_blank">openrouter.ai/keys</a>',
    claude:      '💳 Kostenpflichtig — Key holen: <a href="https://console.anthropic.com" target="_blank">console.anthropic.com</a>',
    openai:      '💳 Kostenpflichtig — Key holen: <a href="https://platform.openai.com/api-keys" target="_blank">platform.openai.com</a>',
  };
  hint.innerHTML = hints[provider] || hints.gemini;
}

document.getElementById('ai-provider').addEventListener('change', function () {
  updateAiHint(this.value);
});

// ── Language label update ────────────────────────────────────────────────────

document.querySelectorAll('input[name="language"]').forEach(radio => {
  radio.addEventListener('change', () => {
    const lang = document.querySelector('input[name="language"]:checked').value;
    document.querySelector('.popup-subtitle').textContent =
      lang === 'en' ? 'Tracker Settings' : 'Tracker Einstellungen';
  });
});
