const STORAGE_KEY_URL = 'n8n_chatbot_webhook_url';
const DEFAULT_WEBHOOK_URL = 'https://n8n.teckovia.cloud/webhook/chatbot';
const IMAGE_API_BASE = 'https://alarm-pour-impacts-numerous.trycloudflare.com/v1';
const IMAGE_API_KEY = 'ck_fQ3V3yEgSnMd6iHh3yI4bGce1KUUuBq44C5nA2TjMbw';
let selectedImageModel = localStorage.getItem('n8n_image_model') || 'gpt-image-1.5';
let selectedChatModel = localStorage.getItem('n8n_chat_model') || 'gpt-6-luna';

const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const userInput = document.getElementById('userInput');
const sendBtn = document.getElementById('sendBtn');
const modeToggleBtn = document.getElementById('modeToggleBtn');
const statusBadge = document.getElementById('statusBadge');
const newChatBtn = document.getElementById('newChatBtn');

const attachmentBar = document.getElementById('attachmentBar');
const imageUploadInput = document.getElementById('imageUploadInput');
const docUploadInput = document.getElementById('docUploadInput');

let pendingImage = null;
let pendingDoc = null;
let isImageMode = false;

const settingsModal = document.getElementById('settingsModal');
const settingsBtn = document.getElementById('settingsBtn');
const closeModalBtn = document.getElementById('closeModalBtn');
const cancelSettingsBtn = document.getElementById('cancelSettingsBtn');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const webhookUrlInput = document.getElementById('webhookUrlInput');

let sessionId = generateSessionId();

function generateSessionId() {
  return 'sess_' + Math.random().toString(36).slice(2, 11);
}

function getWebhookUrl() {
  return localStorage.getItem(STORAGE_KEY_URL) || DEFAULT_WEBHOOK_URL;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatMessage(text) {
  let formatted = escapeHtml(text);
  // Code blocks ```...```
  formatted = formatted.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');
  // Inline code `...`
  formatted = formatted.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold **...**
  formatted = formatted.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Newlines
  formatted = formatted.replace(/\n/g, '<br>');
  return formatted;
}

let currentVaultUser = null;

function simpleHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function getVaults() {
  try {
    return JSON.parse(localStorage.getItem('freegpt_vaults') || '{}');
  } catch {
    return {};
  }
}

function saveVaults(vaults) {
  localStorage.setItem('freegpt_vaults', JSON.stringify(vaults));
}

function saveCurrentHistory() {
  if (!currentVaultUser) return;
  const vaults = getVaults();
  if (!vaults[currentVaultUser]) return;
  const items = [...chatMessages.querySelectorAll('.message')].map((el) => ({
    role: el.classList.contains('user-message') ? 'user' : (el.classList.contains('error') ? 'bot error' : 'bot'),
    html: el.querySelector('.message-content')?.innerHTML || '',
  }));
  vaults[currentVaultUser].history = items;
  vaults[currentVaultUser].sessionId = sessionId;
  saveVaults(vaults);
}

function loadVaultHistory(username) {
  const vaults = getVaults();
  const vault = vaults[username];
  chatMessages.innerHTML = '';
  if (vault?.history?.length) {
    vault.history.forEach((item) => {
      const wrapper = document.createElement('div');
      wrapper.className = `message ${item.role}-message`;
      const content = document.createElement('div');
      content.className = 'message-content';
      content.innerHTML = item.html;
      wrapper.appendChild(content);
      chatMessages.appendChild(wrapper);
    });
    sessionId = vault.sessionId || generateSessionId();
    chatMessages.scrollTop = chatMessages.scrollHeight;
  } else {
    sessionId = generateSessionId();
    appendMessage(`Welcome, <strong>${escapeHtml(username)}</strong>! Your private FreeGpt vault is unlocked.`, 'bot');
  }
}

const vaultModal = document.getElementById('vaultModal');
const vaultForm = document.getElementById('vaultForm');
const vaultUserInput = document.getElementById('vaultUserInput');
const vaultPassInput = document.getElementById('vaultPassInput');
const vaultError = document.getElementById('vaultError');
const lockBtn = document.getElementById('lockBtn');

vaultForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const user = vaultUserInput.value.trim().toLowerCase();
  const pass = vaultPassInput.value;
  if (!user || !pass) return;

  const vaults = getVaults();
  const passHash = simpleHash(pass);

  if (vaults[user]) {
    if (vaults[user].passHash !== passHash) {
      vaultError.textContent = 'Incorrect password for this account.';
      vaultError.hidden = false;
      return;
    }
  } else {
    vaults[user] = { passHash, history: [], sessionId: generateSessionId() };
    saveVaults(vaults);
  }

  vaultError.hidden = true;
  currentVaultUser = user;
  vaultPassInput.value = '';
  vaultModal.hidden = true;
  loadVaultHistory(user);
});

lockBtn.addEventListener('click', () => {
  saveCurrentHistory();
  currentVaultUser = null;
  chatMessages.innerHTML = '';
  vaultError.hidden = true;
  vaultModal.hidden = false;
  vaultUserInput.focus();
});

function appendMessage(text, role) {
  const wrapper = document.createElement('div');
  wrapper.className = `message ${role}-message`;

  const content = document.createElement('div');
  content.className = 'message-content';
  content.innerHTML = formatMessage(text);

  const meta = document.createElement('div');
  meta.className = 'message-meta';
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const timeSpan = document.createElement('span');
  timeSpan.textContent = time;
  meta.appendChild(timeSpan);

  if (role === 'bot' && text !== 'Thinking...' && text !== 'Generating image...') {
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'copy-btn';
    copyBtn.textContent = 'Copy';
    copyBtn.onclick = () => {
      navigator.clipboard.writeText(text);
      copyBtn.textContent = 'Copied!';
      setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1500);
    };
    meta.appendChild(copyBtn);
  }

  content.appendChild(meta);
  wrapper.appendChild(content);
  chatMessages.appendChild(wrapper);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  saveCurrentHistory();
  return wrapper;
}

function setLoading(isLoading) {
  sendBtn.disabled = isLoading;
  userInput.disabled = isLoading;
  statusBadge.textContent = isLoading ? 'Thinking...' : 'Ready';
  statusBadge.classList.toggle('thinking', isLoading);
}

function renderAttachments() {
  attachmentBar.innerHTML = '';
  if (!pendingImage && !pendingDoc) {
    attachmentBar.hidden = true;
    return;
  }
  attachmentBar.hidden = false;

  if (pendingImage) {
    const chip = document.createElement('div');
    chip.className = 'attachment-chip';
    chip.innerHTML = `<span>🖼️ ${escapeHtml(pendingImage.name)}</span>`;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.textContent = '✕';
    rm.onclick = () => { pendingImage = null; imageUploadInput.value = ''; renderAttachments(); };
    chip.appendChild(rm);
    attachmentBar.appendChild(chip);
  }

  if (pendingDoc) {
    const chip = document.createElement('div');
    chip.className = 'attachment-chip';
    chip.innerHTML = `<span>📄 ${escapeHtml(pendingDoc.name)}</span>`;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.textContent = '✕';
    rm.onclick = () => { pendingDoc = null; docUploadInput.value = ''; renderAttachments(); };
    chip.appendChild(rm);
    attachmentBar.appendChild(chip);
  }
}

imageUploadInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    pendingImage = { name: file.name, type: file.type, dataUrl: reader.result };
    renderAttachments();
  };
  reader.readAsDataURL(file);
});

async function extractPptxText(file) {
  const zip = await JSZip.loadAsync(file);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
      const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
      return na - nb;
    });

  const slidesText = [];
  for (let i = 0; i < slideFiles.length; i++) {
    const xml = await zip.files[slideFiles[i]].async('string');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const texts = [...doc.getElementsByTagName('a:t')].map((el) => el.textContent).filter(Boolean);
    if (texts.length) {
      slidesText.push(`--- Slide ${i + 1} ---\n${texts.join(' ')}`);
    }
  }
  return slidesText.join('\n\n').slice(0, 15000);
}

async function handleDocFile(file) {
  if (/\.pptx$/i.test(file.name) && typeof JSZip !== 'undefined') {
    try {
      const text = await extractPptxText(file);
      pendingDoc = { name: file.name, type: file.type, text: text || '(No readable text found in slides)' };
      renderAttachments();
      return;
    } catch (err) {
      console.error('PPTX parse error:', err);
    }
  }

  const isText = /\.(txt|md|csv|json|log)$/i.test(file.name) || file.type.startsWith('text/');
  const reader = new FileReader();
  reader.onload = () => {
    if (isText) {
      pendingDoc = { name: file.name, type: file.type, text: String(reader.result || '').slice(0, 12000) };
    } else {
      pendingDoc = { name: file.name, type: file.type || 'application/octet-stream', dataUrl: reader.result, size: file.size };
    }
    renderAttachments();
  };
  if (isText) {
    reader.readAsText(file);
  } else {
    reader.readAsDataURL(file);
  }
}

docUploadInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) handleDocFile(file);
});

// Direct image paste (Ctrl+V) in chat
document.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (!file) continue;
      const reader = new FileReader();
      reader.onload = () => {
        pendingImage = { name: file.name || 'pasted-image.png', type: file.type, dataUrl: reader.result };
        renderAttachments();
      };
      reader.readAsDataURL(file);
      e.preventDefault();
      break;
    }
  }
});

async function sendMessage(message) {
  const imgCopy = pendingImage;
  const docCopy = pendingDoc;
  pendingImage = null;
  pendingDoc = null;
  imageUploadInput.value = '';
  docUploadInput.value = '';
  renderAttachments();

  const userBubble = appendMessage(message || (imgCopy ? 'Sent an image' : 'Sent a document'), 'user');
  if (imgCopy) {
    const imgEl = document.createElement('img');
    imgEl.src = imgCopy.dataUrl;
    imgEl.alt = imgCopy.name;
    imgEl.className = 'chat-attachment-img';
    userBubble.querySelector('.message-content').appendChild(imgEl);
  }
  if (docCopy) {
    const docEl = document.createElement('div');
    docEl.className = 'chat-attachment-doc';
    docEl.textContent = `📄 ${docCopy.name}`;
    userBubble.querySelector('.message-content').appendChild(docEl);
  }

  let fullMessage = message || (imgCopy ? 'Please describe or analyze the attached image.' : 'Please review the attached document.');
  if (docCopy?.text) {
    fullMessage += `\n\n[Attached Document: ${docCopy.name}]\n${docCopy.text}`;
  } else if (docCopy) {
    fullMessage += `\n\n[Attached File: ${docCopy.name} (${Math.round((docCopy.size || 0) / 1024)} KB)]`;
  }

  setLoading(true);
  const typingEl = appendMessage('Thinking...', 'bot');

  try {
    let reply;
    if (imgCopy) {
      const response = await fetch(`${IMAGE_API_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${IMAGE_API_KEY}`,
        },
        body: JSON.stringify({
          model: selectedChatModel,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: fullMessage },
                { type: 'image_url', image_url: { url: imgCopy.dataUrl } },
              ],
            },
          ],
        }),
      });
      const data = await response.json().catch(() => ({}));
      typingEl.remove();
      if (!response.ok) {
        appendMessage(data.error?.message || `HTTP ${response.status}: Vision request failed.`, 'bot error');
        return;
      }
      reply = data.choices?.[0]?.message?.content || 'No response received.';
    } else {
      const response = await fetch(getWebhookUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: fullMessage,
          sessionId,
          model: selectedChatModel,
          document: docCopy ? { name: docCopy.name, type: docCopy.type, text: docCopy.text || null, dataUrl: docCopy.dataUrl || null } : null,
        }),
      });

      const data = await response.json().catch(() => ({}));
      typingEl.remove();

      if (!response.ok) {
        const errMsg = data.error || `HTTP ${response.status}: Failed to get response from n8n.`;
        appendMessage(errMsg, 'bot error');
        return;
      }

      reply = data.reply || data.output || JSON.stringify(data);
    }

    appendMessage(reply, 'bot');
  } catch (err) {
    typingEl.remove();
    appendMessage(
      `Connection error: ${err.message}. Please verify that n8n is running and your Webhook URL is correct.`,
      'bot error'
    );
  } finally {
    setLoading(false);
    userInput.focus();
  }
}

async function generateImage(prompt) {
  appendMessage(`🎨 Image prompt: ${prompt}`, 'user');
  setLoading(true);

  const typingEl = appendMessage('Generating image...', 'bot');

  try {
    const response = await fetch(`${IMAGE_API_BASE}/images/generations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${IMAGE_API_KEY}`,
      },
      body: JSON.stringify({
        model: selectedImageModel,
        prompt,
        n: 1,
        size: '1024x1024',
      }),
    });

    const data = await response.json().catch(() => ({}));
    typingEl.remove();

    if (!response.ok) {
      const errMsg = data.error?.message || `HTTP ${response.status}: Image generation failed.`;
      appendMessage(errMsg, 'bot error');
      return;
    }

    const item = data.data?.[0];
    const imgSrc = item?.url || (item?.b64_json ? `data:image/png;base64,${item.b64_json}` : null);

    if (!imgSrc) {
      appendMessage('No image URL or data was returned in the response.', 'bot error');
      return;
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'message bot-message';
    const content = document.createElement('div');
    content.className = 'message-content';
    content.innerHTML = `
      <div>Here is your generated image:</div>
      <img src="${imgSrc}" alt="Generated AI Image" class="generated-image" />
      <a href="${imgSrc}" download="ai-image.png" target="_blank" class="image-download">⬇ Download Image</a>
    `;
    wrapper.appendChild(content);
    chatMessages.appendChild(wrapper);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  } catch (err) {
    typingEl.remove();
    appendMessage(`Image error: ${err.message}`, 'bot error');
  } finally {
    setLoading(false);
    userInput.focus();
  }
}

modeToggleBtn.addEventListener('click', () => {
  isImageMode = !isImageMode;
  modeToggleBtn.textContent = isImageMode ? '🎨 Image' : '💬 Chat';
  modeToggleBtn.classList.toggle('image-mode', isImageMode);
  userInput.placeholder = isImageMode
    ? 'Describe the image you wish to generate (e.g. A foggy Victorian street at dusk)...'
    : 'Write your message... (Enter to send, Shift+Enter for new line)';
  userInput.focus();
});

function isImageRequest(text) {
  return /^\/image\b/i.test(text) ||
    /\b(generate|create|make|draw|paint|render|design)\s+(an?\s+)?(image|picture|photo|illustration|art|logo|portrait|wallpaper)\b/i.test(text) ||
    /\b(image|pic|picture|tasveer)\s+(bana|bnao|banado|bana\s+do|generate|create)\b/i.test(text);
}

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = userInput.value.trim();
  if (!text && !pendingImage && !pendingDoc) return;
  userInput.value = '';
  userInput.style.height = 'auto';
  if (isImageMode || (!pendingImage && !pendingDoc && isImageRequest(text))) {
    generateImage(text.replace(/^\/image\s*/i, ''));
  } else {
    sendMessage(text);
  }
});

userInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    chatForm.dispatchEvent(new Event('submit'));
  }
});

userInput.addEventListener('input', () => {
  userInput.style.height = 'auto';
  userInput.style.height = Math.min(userInput.scrollHeight, 140) + 'px';
});

newChatBtn.addEventListener('click', () => {
  sessionId = generateSessionId();
  chatMessages.innerHTML = '';
  appendMessage('A fresh conversation has begun. How may I assist you?', 'bot');
});

function openSettings() {
  webhookUrlInput.value = getWebhookUrl();
  settingsModal.hidden = false;
}

function closeSettings() {
  settingsModal.hidden = true;
}

settingsBtn.addEventListener('click', openSettings);
closeModalBtn.addEventListener('click', closeSettings);
cancelSettingsBtn.addEventListener('click', closeSettings);

saveSettingsBtn.addEventListener('click', () => {
  const url = webhookUrlInput.value.trim();
  if (url) {
    localStorage.setItem(STORAGE_KEY_URL, url);
  }
  closeSettings();
});

// Models modal & live testing
const modelsModal = document.getElementById('modelsModal');
const modelsBtn = document.getElementById('modelsBtn');
const closeModelsBtn = document.getElementById('closeModelsBtn');
const modelsList = document.getElementById('modelsList');

async function testModel(modelId, statusEl, btnEl) {
  const isImg = modelId.includes('image');
  btnEl.disabled = true;
  btnEl.textContent = '...';
  statusEl.className = 'model-status';
  statusEl.textContent = 'Testing...';

  try {
    const endpoint = isImg ? '/images/generations' : '/chat/completions';
    const payload = isImg
      ? { model: modelId, prompt: 'a red dot', n: 1, size: '1024x1024' }
      : { model: modelId, messages: [{ role: 'user', content: 'hi' }], max_tokens: 5 };

    const res = await fetch(`${IMAGE_API_BASE}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${IMAGE_API_KEY}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      statusEl.className = 'model-status ok';
      statusEl.textContent = '✅ Working';
    } else {
      statusEl.className = 'model-status fail';
      statusEl.textContent = `❌ ${data.error?.code || res.status}: ${data.error?.message || 'Failed'}`;
    }
  } catch (err) {
    statusEl.className = 'model-status fail';
    statusEl.textContent = `❌ ${err.message}`;
  } finally {
    btnEl.disabled = false;
    btnEl.textContent = '▶ Run';
  }
}

async function loadModels() {
  modelsList.innerHTML = 'Loading models...';
  try {
    const res = await fetch(`${IMAGE_API_BASE}/models`, {
      headers: { 'Authorization': `Bearer ${IMAGE_API_KEY}` },
    });
    const data = await res.json();
    const models = data.data || [];
    if (!models.length) {
      modelsList.innerHTML = 'No models found.';
      return;
    }
    modelsList.innerHTML = '';
    models.forEach((m) => {
      const isImg = m.id.includes('image');
      const row = document.createElement('div');
      row.className = 'model-row';

      const info = document.createElement('div');
      info.className = 'model-info';
      const isActive = isImg ? m.id === selectedImageModel : m.id === selectedChatModel;
      const nameEl = document.createElement('div');
      nameEl.className = 'model-name';
      nameEl.textContent = `${isImg ? '🎨' : '💬'} ${m.id}${isActive ? ' (Active)' : ''}`;
      const statusEl = document.createElement('div');
      statusEl.className = 'model-status';
      statusEl.textContent = isImg ? 'Image model' : 'Chat model';
      info.append(nameEl, statusEl);

      const actions = document.createElement('div');
      actions.className = 'model-actions';

      const runBtn = document.createElement('button');
      runBtn.className = 'btn-secondary btn-xs';
      runBtn.textContent = '▶ Run';
      runBtn.onclick = () => testModel(m.id, statusEl, runBtn);
      actions.appendChild(runBtn);

      const useBtn = document.createElement('button');
      useBtn.className = 'btn-primary btn-xs';
      useBtn.textContent = isActive ? 'Active' : 'Use';
      useBtn.disabled = isActive;
      useBtn.onclick = () => {
        if (isImg) {
          selectedImageModel = m.id;
          localStorage.setItem('n8n_image_model', m.id);
        } else {
          selectedChatModel = m.id;
          localStorage.setItem('n8n_chat_model', m.id);
        }
        loadModels();
      };
      actions.appendChild(useBtn);

      row.append(info, actions);
      modelsList.appendChild(row);
    });
  } catch (err) {
    modelsList.innerHTML = `Error loading models: ${err.message}`;
  }
}

// Drag & Drop file upload on chat area
chatMessages.addEventListener('dragover', (e) => {
  e.preventDefault();
  chatMessages.classList.add('drag-over');
});

chatMessages.addEventListener('dragleave', () => {
  chatMessages.classList.remove('drag-over');
});

chatMessages.addEventListener('drop', (e) => {
  e.preventDefault();
  chatMessages.classList.remove('drag-over');
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  if (file.type.startsWith('image/')) {
    reader.onload = () => {
      pendingImage = { name: file.name, type: file.type, dataUrl: reader.result };
      renderAttachments();
    };
    reader.readAsDataURL(file);
  } else {
    handleDocFile(file);
  }
});

// Export chat transcript
const exportBtn = document.getElementById('exportBtn');
exportBtn.addEventListener('click', () => {
  const msgs = [...chatMessages.querySelectorAll('.message')].map((el) => {
    const who = el.classList.contains('user-message') ? 'You' : 'Automaton';
    const text = el.querySelector('.message-content')?.innerText || '';
    return `[${who}]\n${text.trim()}\n`;
  }).join('\n---\n\n');

  const blob = new Blob([msgs], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `victorian-chat-${sessionId}.txt`;
  a.click();
});

modelsBtn.addEventListener('click', () => {
  modelsModal.hidden = false;
  loadModels();
});
closeModelsBtn.addEventListener('click', () => {
  modelsModal.hidden = true;
});

// Profile avatar smooth zoom lightbox
const avatarBtn = document.querySelector('.bot-avatar');
const avatarLightbox = document.getElementById('avatarLightbox');

avatarBtn.addEventListener('click', () => {
  avatarLightbox.hidden = false;
  requestAnimationFrame(() => avatarLightbox.classList.add('open'));
});

avatarLightbox.addEventListener('click', () => {
  avatarLightbox.classList.remove('open');
  setTimeout(() => { avatarLightbox.hidden = true; }, 250);
});
