// =====================================================
//  ИИ-АГЕНТ «СКАЗОЧНИК»
//  Генерирует истории от 300 слов по теме или случайно
// =====================================================

const $ = id => document.getElementById(id);

const topicEl     = $('topic');
const generateBtn = $('generateBtn');
const randomBtn   = $('randomBtn');
const copyBtn     = $('copyBtn');
const statusEl    = $('status');
const storyTitleEl= $('storyTitle');
const storyEl     = $('story');
const wordCountEl = $('wordCount');
const storyCard   = document.querySelector('.story-card');

let currentStory = '';
let currentTitle = '';

// ---------- Утилиты ----------
const countWords = text =>
  (text.trim().match(/\p{L}+/gu) || []).length;

function setStatus(text) {
  statusEl.textContent = text;
}

function setBusy(busy) {
  generateBtn.disabled = busy;
  randomBtn.disabled   = busy;
  copyBtn.disabled     = busy || !currentStory;
  storyCard.classList.toggle('loading', busy);
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#39;'
  }[c]));
}

function renderStory(title, body) {
  storyTitleEl.textContent = title;
  const paragraphs = body
    .split(/\n{1,}/)
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => `<p>${escapeHtml(p)}</p>`)
    .join('');
  storyEl.innerHTML = paragraphs || `<p class="placeholder">Пусто…</p>`;
  const wc = countWords(body);
  wordCountEl.textContent = `${wc} слов`;
  currentStory = body;
  currentTitle = title;
  copyBtn.disabled = !body;
}

// ---------- Системный промпт агента ----------
function buildSystemPrompt() {
  return `Ты — талантливый писатель-сказочник и рассказчик.
Твоя задача — сочинять увлекательные, живые истории на русском языке.

ЖЁСТКИЕ ТРЕБОВАНИЯ:
1. Объём истории — НЕ МЕНЬШЕ 300 слов (считай слова, а не символы). Лучше 350–450 слов.
2. Обязательно: начало, развитие, кульминация и логичная концовка.
3. Используй яркие образы, диалоги и чувства персонажей.
4. Разбей текст на 4–6 абзацев, разделяя их пустой строкой.
5. НЕ добавляй никаких пояснений, списков, заголовков «История:» и т.п.
6. Не используй markdown, звёздочки, эмодзи.
7. Первая строка ответа — короткое название истории (без слова «Название:»).
8. Затем пустая строка и сам текст истории.

Если тема не указана — придумай её сам: оригинальную и неожиданную.
Если тема указана — строго следуй ей.`;
}

// ---------- Запрос к API ----------
async function callModel(messages) {
  const res = await fetch(CONFIG.API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + CONFIG.API_KEY
    },
    body: JSON.stringify({
      model: CONFIG.MODEL,
      messages,
      temperature: CONFIG.TEMPERATURE,
      max_tokens: CONFIG.MAX_TOKENS
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`API ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  return data.choices?.[0]?.message?.content?.trim() || '';
}

// ---------- Разбор ответа: заголовок + тело ----------
function parseStory(raw) {
  const text = raw.replace(/^["«\s]+|["»\s]+$/g, '').trim();
  const lines = text.split('\n');
  let title = lines[0].replace(/^#+\s*/, '').replace(/^["«]|["»]$/g, '').trim();

  if (title.length > 90 || title.length < 3) {
    title = 'История';
  }

  const body = lines.slice(1).join('\n').trim();
  return { title, body };
}

// ---------- Главная генерация ----------
async function generateStory(seedTopic) {
  if (!CONFIG.API_KEY || CONFIG.API_KEY.includes('ВСТАВЬ')) {
    alert('⚠️ Вставь API-ключ Groq в файл config.js (получить: https://console.groq.com/keys)');
    return;
  }

  const topic = (seedTopic ?? topicEl.value).trim();
  const isRandom = !topic;

  setBusy(true);
  currentStory = '';
  copyBtn.disabled = true;
  setStatus(isRandom ? 'Придумываю случайную тему…' : 'Придумываю историю…');
  storyTitleEl.textContent = '…';
  storyEl.innerHTML = `<p class="placeholder">Агент сочиняет историю. Это займёт 10–30 секунд…</p>`;
  wordCountEl.textContent = '…';

  const systemPrompt = buildSystemPrompt();

  const userPrompt = topic
    ? `Тема истории: «${topic}».
Придумай историю строго на эту тему. Помни: минимум 300 слов.`
    : `Придумай случайную оригинальную тему для истории и напиши её. Минимум 300 слов.`;

  try {
    let full = await callModel([
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt }
    ]);

    let { title, body } = parseStory(full);

    // ---------- Авто-дозапись, если вышло меньше 300 слов ----------
    let attempt = 0;
    while (countWords(body) < CONFIG.MIN_WORDS && attempt < 3) {
      attempt++;
      setStatus(`Дописываю историю… (попытка ${attempt})`);

      const prevTail = body.slice(-400);
      const extendPrompt =
        `Продолжи эту историю органично, не повторяясь, добавь ещё 150–250 слов. ` +
        `Не пиши заголовок заново, не здоровайся, не объясняй. Только текст продолжения. ` +
        `\n\nПоследний фрагмент:\n"""${prevTail}"""`;

      const more = await callModel([
        { role: 'system', content: systemPrompt },
        { role: 'user',   content: userPrompt },
        { role: 'assistant', content: full },
        { role: 'user',   content: extendPrompt }
      ]);

      body = (body + '\n\n' + more.trim()).trim();
      full = `${title}\n\n${body}`;
    }

    renderStory(title, body);
    const wc = countWords(body);
    setStatus(wc >= CONFIG.MIN_WORDS
      ? '✅ История готова!'
      : `⚠️ Получилось ${wc} слов (меньше 300) — попробуй ещё раз.`);

  } catch (e) {
    console.error(e);
    storyTitleEl.textContent = 'Ошибка';
    storyEl.innerHTML = `<p class="placeholder">❌ ${escapeHtml(e.message)}</p>`;
    wordCountEl.textContent = '0 слов';
    setStatus('Ошибка. Проверь API-ключ и соединение.');
  } finally {
    setBusy(false);
  }
}

// ---------- Случайная тема ----------
function randomTopic() {
  const list = CONFIG.RANDOM_TOPICS;
  const t = list[Math.floor(Math.random() * list.length)];
  topicEl.value = t;
  setStatus(`🎲 Случайная тема: «${t}»`);
}

// ---------- Копирование ----------
async function copyStory() {
  if (!currentStory) return;
  const text = `${currentTitle}\n\n${currentStory}`;
  try {
    await navigator.clipboard.writeText(text);
    copyBtn.textContent = '✅ Скопировано';
    setTimeout(() => copyBtn.textContent = '📋 Копировать', 1800);
  } catch {
    alert('Не удалось скопировать — выдели текст вручную.');
  }
}

// ---------- Обработчики ----------
generateBtn.addEventListener('click', () => generateStory());
randomBtn.addEventListener('click', randomTopic);
copyBtn.addEventListener('click', copyStory);

topicEl.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) generateStory();
});
