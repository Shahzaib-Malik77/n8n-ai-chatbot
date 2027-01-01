const CHATBOT_WEBHOOK_URL = 'https://n8n.teckovia.cloud/webhook/chatbot';
const IMAGE_API_BASE = 'https://alarm-pour-impacts-numerous.trycloudflare.com/v1';
const IMAGE_API_KEY = 'ck_fQ3V3yEgSnMd6iHh3yI4bGce1KUUuBq44C5nA2TjMbw';
let selectedImageModel = localStorage.getItem('n8n_image_model') || 'gpt-image-1.5';
const INFERWAY_API_BASE = 'https://api.inferway.ai/v1';
const INFERWAY_API_KEY = 'inferway_live_463ddc9d316ae6b5_PUICDAJaN8qBeRfP_e9jfA3G0gH1YNnQfDChlXPz4cE';
const CHAT_MODELS = [
  { id: 'inferdex/deepseek-v4.1-flash-1214-eco', label: 'DeepSeek Eco', note: 'Fast & free (recommended)' },
  { id: 'inferdex/deepseek-v4.1-flash-1214-1m', label: 'DeepSeek 1M', note: 'Long context 1M' },
  { id: 'qwen/qwen4-35b-a3b-uncensored', label: 'Qwen4 35B Uncensored', note: 'Inferway free 1.5M tokens/day', provider: 'inferway' },
];
let selectedChatModel = localStorage.getItem('n8n_chat_model');
if (!CHAT_MODELS.some((m) => m.id === selectedChatModel)) {
  selectedChatModel = CHAT_MODELS[0].id;
  localStorage.setItem('n8n_chat_model', selectedChatModel);
}
const USAGE_URL = 'https://n8n.teckovia.cloud/webhook/usage';
async function refreshUsage() {
  const textEl = document.getElementById('usageText');
  const fillEl = document.getElementById('usageBarFill');
  if (!textEl) return;
  try {
    const res = await fetch(USAGE_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const d = await res.json();
    const total = Number(d.total) || 100000000;
    const used = Number(d.used);
    const remaining = Number.isFinite(Number(d.remaining)) ? Number(d.remaining) : total - used;
    if (!Number.isFinite(used)) throw new Error('bad usage data');
    textEl.innerHTML = `<span class="usage-used"><strong>${Math.round(used).toLocaleString('en-US')}</strong> tokens used</span><span class="usage-left"><strong>${Math.round(remaining).toLocaleString('en-US')}</strong> tokens left <span class="usage-total">of 100 million total</span></span>`;
    if (fillEl) fillEl.style.width = Math.min(100, Math.max(0, (used / total) * 100)) + '%';
  } catch {
    if (textEl.textContent.includes('loading')) textEl.textContent = 'Token usage unavailable';
  }
}
function updateActiveModelLabel() {
  const el = document.getElementById('activeModelLabel');
  const m = CHAT_MODELS.find((x) => x.id === selectedChatModel);
  if (el && m) el.textContent = m.label;
}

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


let sessionId = generateSessionId();

function generateSessionId() {
  return 'sess_' + Math.random().toString(36).slice(2, 11);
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

const HISTORY_KEY = 'freegpt_history';
const SESSION_KEY = 'freegpt_session_id';
sessionId = localStorage.getItem(SESSION_KEY) || sessionId;
localStorage.setItem(SESSION_KEY, sessionId);

function saveCurrentHistory() {
  try {
    const items = [...chatMessages.querySelectorAll('.message')].map((el) => ({
      role: el.classList.contains('user-message') ? 'user' : (el.classList.contains('error') ? 'bot error' : 'bot'),
      html: el.querySelector('.message-content')?.innerHTML || '',
    }));
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
    localStorage.setItem(SESSION_KEY, sessionId);
  } catch {}
}

function loadHistory() {
  let items = null;
  try { items = JSON.parse(localStorage.getItem(HISTORY_KEY) || 'null'); } catch {}
  if (!items) {
    // Migrate old Private Vault history (first account) so nothing is lost
    try {
      const vaults = JSON.parse(localStorage.getItem('freegpt_vaults') || '{}');
      const first = Object.values(vaults)[0];
      if (first?.history?.length) items = first.history;
    } catch {}
  }
  if (items?.length) {
    chatMessages.innerHTML = '';
    items.forEach((item) => {
      const wrapper = document.createElement('div');
      wrapper.className = `message ${item.role}-message`;
      const content = document.createElement('div');
      content.className = 'message-content';
      content.innerHTML = item.html;
      wrapper.appendChild(content);
      chatMessages.appendChild(wrapper);
    });
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }
}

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
    } else if (CHAT_MODELS.find((m) => m.id === selectedChatModel)?.provider === 'inferway') {
      const response = await fetch(`${INFERWAY_API_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${INFERWAY_API_KEY}`,
        },
        body: JSON.stringify({
          model: selectedChatModel,
          messages: (() => {
            const history = [...chatMessages.querySelectorAll('.message')]
              .filter((el) => !el.classList.contains('error'))
              .map((el) => ({
                role: el.classList.contains('user-message') ? 'user' : 'assistant',
                content: (el.querySelector('.message-content')?.innerText || '').replace(/\n?\d{1,2}:\d{2}\s*(AM|PM)?\s*(Copy|Copied!)?\s*$/i, '').trim(),
              }))
              .filter((m) => m.content && m.content !== 'Thinking...' && m.content !== 'Generating image...');
            // Last entry is the current user message already shown in chat; replace it with fullMessage (includes doc text)
            if (history.length && history[history.length - 1].role === 'user') history.pop();
            history.push({ role: 'user', content: fullMessage });
            return history.slice(-30);
          })(),
        }),
      });
      const data = await response.json().catch(() => ({}));
      typingEl.remove();
      if (!response.ok) {
        appendMessage(data.error?.message || `HTTP ${response.status}: Inferway request failed.`, 'bot error');
        return;
      }
      reply = data.choices?.[0]?.message?.content || 'No response received.';
    } else {
      const response = await fetch(CHATBOT_WEBHOOK_URL, {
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
      `Connection error: ${err.message}. Please try again in a moment.`,
      'bot error'
    );
  } finally {
    setLoading(false);
    userInput.focus();
    refreshUsage();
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
  localStorage.setItem(SESSION_KEY, sessionId);
  appendMessage('A fresh conversation has begun. How may I assist you?', 'bot');
});

// Models modal & live testing
const modelsModal = document.getElementById('modelsModal');
const modelsBtn = document.getElementById('modelsBtn');
const closeModelsBtn = document.getElementById('closeModelsBtn');
const modelsList = document.getElementById('modelsList');

async function testModel(modelId, statusEl, btnEl) {
  btnEl.disabled = true;
  btnEl.textContent = '...';
  statusEl.className = 'model-status';
  statusEl.textContent = 'Testing...';
  try {
    const isInferway = CHAT_MODELS.find((m) => m.id === modelId)?.provider === 'inferway';
    const res = isInferway
      ? await fetch(`${INFERWAY_API_BASE}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${INFERWAY_API_KEY}` },
          body: JSON.stringify({ model: modelId, messages: [{ role: 'user', content: 'Reply with only: OK' }], max_tokens: 20 }),
        })
      : await fetch(CHATBOT_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: 'Reply with only: OK', sessionId: 'model-test', model: modelId }),
        });
    const data = await res.json().catch(() => ({}));
    if (res.ok && (data.reply || data.output || data.choices?.[0]?.message?.content)) {
      statusEl.className = 'model-status ok';
      statusEl.textContent = '✅ Working';
    } else {
      statusEl.className = 'model-status fail';
      statusEl.textContent = `❌ ${data.error || res.status}: test failed`;
    }
  } catch (err) {
    statusEl.className = 'model-status fail';
    statusEl.textContent = `❌ ${err.message}`;
  } finally {
    btnEl.disabled = false;
    btnEl.textContent = '▶ Run';
  }
}

function loadModels() {
  modelsList.innerHTML = '';
  const intro = document.createElement('p');
  intro.className = 'hint';
  intro.textContent = 'Free AI available until about 25 January 2027 (InferDex 100M free tokens). Pick any model:';
  modelsList.appendChild(intro);
  CHAT_MODELS.forEach((m) => {
    const isActive = m.id === selectedChatModel;
    const row = document.createElement('div');
    row.className = 'model-row';
    const info = document.createElement('div');
    info.className = 'model-info';
    const nameEl = document.createElement('div');
    nameEl.className = 'model-name';
    nameEl.textContent = `💬 ${m.label}${isActive ? ' (Active)' : ''}`;
    const statusEl = document.createElement('div');
    statusEl.className = 'model-status';
    statusEl.textContent = `${m.note} · ${m.id}`;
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
      selectedChatModel = m.id;
      localStorage.setItem('n8n_chat_model', m.id);
      updateActiveModelLabel();
      loadModels();
    };
    actions.appendChild(useBtn);
    row.append(info, actions);
    modelsList.appendChild(row);
  });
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

loadHistory();
updateActiveModelLabel();
refreshUsage();
setInterval(refreshUsage, 60000);
userInput.focus();
