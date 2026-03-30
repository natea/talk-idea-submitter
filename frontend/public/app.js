// ── Constants ─────────────────────────────────────────────────────────────
const API = '/api/ideas';
const LS_KEY = 'voted_ideas'; // JSON array of idea ID numbers

// ── localStorage helpers ──────────────────────────────────────────────────

/** @returns {Set<number>} */
function getVotedIds() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

/** @param {number} id */
function markVoted(id) {
  const ids = getVotedIds();
  ids.add(id);
  localStorage.setItem(LS_KEY, JSON.stringify([...ids]));
}

// ── XSS helpers ───────────────────────────────────────────────────────────

/** @param {string} str @returns {string} */
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/** @param {string} iso @returns {string} */
function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

// ── Rendering ─────────────────────────────────────────────────────────────

/**
 * @param {{ id: number, description: string, requesterName: string,
 *            nominatedSpeaker: string|null, votes: number, createdAt: string }} idea
 * @param {number} index
 * @returns {HTMLElement}
 */
function renderCard(idea, index) {
  const voted = getVotedIds().has(idea.id);

  const card = document.createElement('article');
  card.className = 'idea-card';
  card.dataset.ideaId = String(idea.id);
  card.style.animationDelay = `${index * 45}ms`;

  const speakerHtml = idea.nominatedSpeaker
    ? `<span>🎤 ${escapeHtml(idea.nominatedSpeaker)}</span>`
    : '';

  card.innerHTML = `
    <div class="vote-col">
      <button
        class="vote-btn${voted ? ' voted' : ''}"
        data-idea-id="${idea.id}"
        aria-label="Upvote this idea"
        ${voted ? 'disabled' : ''}
      >▲</button>
      <span class="vote-count">${idea.votes}</span>
    </div>
    <div class="idea-body">
      <p class="idea-description">${escapeHtml(idea.description)}</p>
      <div class="idea-meta">
        <span>👤 ${escapeHtml(idea.requesterName)}</span>
        ${speakerHtml}
        <span>📅 ${escapeHtml(formatDate(idea.createdAt))}</span>
      </div>
    </div>
  `;

  const voteBtn = card.querySelector('.vote-btn');
  if (voteBtn && !voted) {
    voteBtn.addEventListener('click', handleVote);
  }

  return card;
}

/**
 * @param {Array<{ id: number, description: string, requesterName: string,
 *                 nominatedSpeaker: string|null, votes: number, createdAt: string }>} ideas
 */
function renderIdeas(ideas) {
  const list = document.getElementById('ideas-list');
  if (!list) return;

  list.innerHTML = '';

  // Update count badge
  const badge = document.getElementById('ideas-count');
  if (badge) {
    badge.textContent = ideas.length > 0 ? String(ideas.length) : '';
  }

  if (ideas.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = `
      <span class="empty-icon">💡</span>
      <p>No ideas yet.</p>
      <p class="empty-hint">Be the first to suggest a talk topic!</p>
    `;
    list.appendChild(empty);
    return;
  }

  for (let i = 0; i < ideas.length; i++) {
    list.appendChild(renderCard(ideas[i], i));
  }
}

async function loadIdeas() {
  const list = document.getElementById('ideas-list');
  if (list) {
    list.innerHTML = `
      <div class="loading-state">
        <div class="spinner"></div>
        <span>Loading ideas…</span>
      </div>
    `;
  }

  try {
    const res = await fetch(API);
    const ideas = await res.json();
    renderIdeas(ideas);
  } catch {
    if (list) {
      list.innerHTML = `
        <div class="error-state">
          <p>Couldn't load ideas. Check your connection and try again.</p>
          <button class="btn-retry" id="retry-btn">Try again</button>
        </div>
      `;
      document.getElementById('retry-btn')?.addEventListener('click', loadIdeas);
    }
  }
}

// ── Character counter ─────────────────────────────────────────────────────

function updateCharCount() {
  const textarea = /** @type {HTMLTextAreaElement|null} */ (document.getElementById('description'));
  const counter = document.getElementById('desc-count');
  if (!textarea || !counter) return;
  const len = textarea.value.length;
  counter.textContent = `${len}/500`;
  counter.classList.toggle('over-limit', len > 500);
}

// ── Form submission ───────────────────────────────────────────────────────

function setFieldError(fieldId, message) {
  const el = document.getElementById(fieldId + '-error');
  if (el) el.textContent = message;
}

function clearFieldErrors() {
  setFieldError('description', '');
  setFieldError('requesterName', '');
  document.getElementById('description')?.classList.remove('input-error');
  document.getElementById('requesterName')?.classList.remove('input-error');
}

/** @type {ReturnType<typeof setTimeout>|null} */
let feedbackTimer = null;

function setFormFeedback(message, type) {
  const el = document.getElementById('form-feedback');
  if (!el) return;
  if (feedbackTimer) clearTimeout(feedbackTimer);
  el.textContent = message;
  el.className = 'form-feedback ' + type;
  if (type === 'success') {
    feedbackTimer = setTimeout(() => {
      el.textContent = '';
      el.className = 'form-feedback';
    }, 4000);
  }
}

function clearFormFeedback() {
  const el = document.getElementById('form-feedback');
  if (!el) return;
  if (feedbackTimer) { clearTimeout(feedbackTimer); feedbackTimer = null; }
  el.textContent = '';
  el.className = 'form-feedback';
}

/** @param {SubmitEvent} e */
async function handleSubmit(e) {
  e.preventDefault();
  clearFieldErrors();
  clearFormFeedback();

  const descEl = /** @type {HTMLTextAreaElement|null} */ (document.getElementById('description'));
  const nameEl = /** @type {HTMLInputElement|null} */ (document.getElementById('requesterName'));
  const speakerEl = /** @type {HTMLInputElement|null} */ (document.getElementById('nominatedSpeaker'));

  const description = descEl ? descEl.value.trim() : '';
  const requesterName = nameEl ? nameEl.value.trim() : '';
  const nominatedSpeaker = speakerEl ? speakerEl.value.trim() || null : null;

  // Client-side validation
  let hasError = false;

  if (!description) {
    descEl?.classList.add('input-error');
    setFieldError('description', 'Description is required.');
    hasError = true;
  } else if (description.length > 500) {
    descEl?.classList.add('input-error');
    setFieldError('description', 'Description must be 500 characters or fewer.');
    hasError = true;
  }

  if (!requesterName) {
    nameEl?.classList.add('input-error');
    setFieldError('requesterName', 'Your name is required.');
    hasError = true;
  }

  if (hasError) return;

  const submitBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById('submit-btn'));
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting…';
  }

  try {
    const body = { description, requesterName };
    if (nominatedSpeaker) {
      /** @type {any} */ (body).nominatedSpeaker = nominatedSpeaker;
    }

    const res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (res.status === 201) {
      if (descEl) descEl.value = '';
      if (nameEl) nameEl.value = '';
      if (speakerEl) speakerEl.value = '';
      updateCharCount();
      setFormFeedback('Idea submitted! Thanks for contributing. 🎉', 'success');
      await loadIdeas();
    } else {
      let msg = 'Submission failed. Please try again.';
      try {
        const data = await res.json();
        if (data.error) msg = data.error;
      } catch { /* ignore */ }
      setFormFeedback(msg, 'error');
    }
  } catch {
    setFormFeedback('Network error. Please check your connection and try again.', 'error');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit Idea';
    }
  }
}

// ── Voting ────────────────────────────────────────────────────────────────

/** @param {MouseEvent} e */
async function handleVote(e) {
  const btn = /** @type {HTMLButtonElement} */ (e.currentTarget);
  const ideaId = Number(btn.dataset.ideaId);

  if (!ideaId) return;

  // Optimistic: disable immediately
  btn.disabled = true;
  btn.classList.add('voted');

  const card = btn.closest('.idea-card');
  const countEl = card ? card.querySelector('.vote-count') : null;

  try {
    const res = await fetch(`${API}/${ideaId}/vote`, { method: 'POST' });

    if (res.status === 200) {
      const updated = await res.json();
      if (countEl) {
        countEl.textContent = String(updated.votes);
        countEl.classList.remove('bumped'); // reset to retrigger
        void /** @type {HTMLElement} */ (countEl).offsetWidth; // force reflow
        countEl.classList.add('bumped');
        countEl.addEventListener(
          'animationend',
          () => countEl.classList.remove('bumped'),
          { once: true }
        );
      }
      markVoted(ideaId);
    } else {
      // Rollback
      btn.disabled = false;
      btn.classList.remove('voted');
    }
  } catch {
    // Rollback on network error
    btn.disabled = false;
    btn.classList.remove('voted');
  }
}

// ── Init ──────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('idea-form');
  if (form) form.addEventListener('submit', handleSubmit);

  const desc = /** @type {HTMLTextAreaElement|null} */ (document.getElementById('description'));
  if (desc) {
    desc.addEventListener('input', () => {
      desc.classList.remove('input-error');
      updateCharCount();
    });
  }

  const nameInput = document.getElementById('requesterName');
  if (nameInput) {
    nameInput.addEventListener('input', () => nameInput.classList.remove('input-error'));
  }

  loadIdeas();
});
