import {
  apiFetch,
  escapeHtml,
  formatDuration,
  formatDate,
  toDateInputValue,
  fromDateInputValue,
  showToast
} from './api.js';
import { createStarPicker, formatRatingNumber } from './stars.js';
import { createQuickOpenButton } from './externalLinks.js';
import { playBook, getPlayerState, stopPlayer } from './player.js';

const ALLOWED_DESC_TAGS = new Set([
  'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'SPAN'
]);

function sanitizeDescriptionHtml(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';

  // Plain text without HTML tags: preserve paragraph breaks cleanly
  if (!/<[a-z][\s\S]*>/i.test(str)) {
    return str
      .split(/\r?\n\s*\r?\n/)
      .map((para) => `<p>${escapeHtml(para).replace(/\r?\n/g, '<br>')}</p>`)
      .join('');
  }

  const doc = new DOMParser().parseFromString(str, 'text/html');
  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return escapeHtml(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }
    const tag = node.tagName.toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT') {
      return '';
    }
    const inner = Array.from(node.childNodes).map(walk).join('');
    if (tag === 'BR') return '<br>';
    if (ALLOWED_DESC_TAGS.has(tag)) {
      const lower = tag.toLowerCase();
      return `<${lower}>${inner}</${lower}>`;
    }
    if (tag === 'DIV') {
      return inner ? `<p>${inner}</p>` : '';
    }
    return inner;
  }

  return Array.from(doc.body.childNodes).map(walk).join('');
}

export function openBookModal({ itemId, absPublicUrl = '', externalLinks = {}, onUpdated }) {
  const backdrop = document.getElementById('modal-root');
  if (!backdrop) return;

  backdrop.classList.remove('hidden');
  backdrop.innerHTML = `
    <div class="modal-panel">
      <button class="modal-close" type="button" aria-label="Close">&times;</button>
      <div class="boot-loader" style="min-height: 240px;">
        <div class="spinner"></div>
        <p>Loading book details…</p>
      </div>
    </div>
  `;

  function closeModal() {
    backdrop.classList.add('hidden');
    backdrop.innerHTML = '';
    document.removeEventListener('keydown', onKeyDown);
  }

  function onKeyDown(ev) {
    if (ev.key === 'Escape') closeModal();
  }

  document.addEventListener('keydown', onKeyDown);
  backdrop.onclick = (ev) => {
    if (ev.target === backdrop) closeModal();
  };
  backdrop.querySelector('.modal-close')?.addEventListener('click', closeModal);

  loadDetails();

  async function loadDetails() {
    try {
      const data = await apiFetch(`/api/items/${encodeURIComponent(itemId)}`);
      render(data);
    } catch (err) {
      backdrop.querySelector('.modal-panel').innerHTML = `
        <button class="modal-close" type="button" aria-label="Close">&times;</button>
        <div class="error-banner" style="margin-top:24px;">${escapeHtml(err.message)}</div>
      `;
      backdrop.querySelector('.modal-close')?.addEventListener('click', closeModal);
    }
  }

  function render(data) {
    const {
      item,
      progress,
      myRating,
      household,
      householdRatings,
      myListens,
      absSessions = [],
      householdListens,
      absItemUrl
    } = data;

    const pct = Math.round((progress?.progress || 0) * 100);
    const isFinished = Boolean(progress?.isFinished);
    const isInProgress = Boolean(progress?.isInProgress);
    const progressText = isFinished
      ? 'Finished'
      : isInProgress
        ? pct >= 1
          ? `${pct}% (${formatDuration(progress?.currentTime)} listened)`
          : `${formatDuration(progress?.currentTime)} listened`
        : 'Not started';

    const panel = document.createElement('div');
    panel.className = 'modal-panel';

    const tagsHtml = (item.tags || [])
      .map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`)
      .join('');

    const genresHtml = (item.genres || [])
      .map((g) => `<span class="tag-chip">${escapeHtml(g)}</span>`)
      .join('');

    panel.innerHTML = `
      <button class="modal-close" type="button" aria-label="Close">&times;</button>

      <div class="modal-hero">
        <div class="modal-cover">
          <img src="/api/abs/cover/${encodeURIComponent(item.id)}" alt="${escapeHtml(item.title)}" onerror="this.style.display='none'; this.parentElement.innerHTML='<div class=cover-placeholder>No Cover</div>';" />
        </div>
        <div>
          <h2 class="modal-title">${escapeHtml(item.title)}</h2>
          <div class="modal-sub">
            by <strong>${escapeHtml(item.author)}</strong>
            ${item.narrator ? ` &bull; Narrated by ${escapeHtml(item.narrator)}` : ''}
            ${item.series ? ` &bull; ${escapeHtml(item.series)}` : ''}
          </div>
          <div class="muted">
            Duration: <strong>${formatDuration(item.duration)}</strong>
            ${item.publishedYear ? ` &bull; Published ${escapeHtml(item.publishedYear)}` : ''}
            &bull; ABS Progress: <strong>${progressText}</strong>
          </div>
          ${(genresHtml || tagsHtml) ? `<div class="tag-list">${genresHtml}${tagsHtml}</div>` : ''}
          ${item.description ? `<div class="description-box">${sanitizeDescriptionHtml(item.description)}</div>` : ''}

          <div class="modal-actions" id="modal-hero-actions">
            <button type="button" id="modal-play-btn" class="btn btn-primary">
              ${getPlayerState().active && getPlayerState().itemId === item.id && getPlayerState().playing ? '❚❚ Pause' : '▶ Listen Now'}
            </button>
            <button type="button" id="modal-toggle-finished" class="btn ${isFinished ? 'btn-green' : ''}">
              ${isFinished ? '✓ Finished in ABS (Mark Unfinished)' : '✓ Mark Finished in ABS'}
            </button>
          </div>
        </div>
      </div>

      <div class="modal-section">
        <h3>
          <span>My Rating &amp; Notes</span>
          <span class="muted" id="modal-tag-sync-note"></span>
        </h3>
        <div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap; margin-bottom:12px;">
          <div id="modal-star-slot"></div>
          <button type="button" id="modal-clear-rating" class="btn btn-sm btn-ghost">Clear stars</button>
        </div>
        <div class="form-group" style="margin-bottom:10px;">
          <label for="modal-review-input">Review or personal notes</label>
          <textarea id="modal-review-input" class="textarea" placeholder="What did you think of the story or narration?">${escapeHtml(myRating?.review || '')}</textarea>
        </div>
        <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
          <label class="checkbox-label">
            <input type="checkbox" id="modal-review-private" ${myRating?.isPrivate ? 'checked' : ''} />
            Keep my written note private (only visible to me)
          </label>
          <button type="button" id="modal-save-rating" class="btn btn-primary btn-sm">Save Rating &amp; Notes</button>
        </div>
      </div>

      <div class="modal-section">
        <h3>
          <span>My Listen History (${myListens.length})</span>
          <span style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <span class="muted">${myListens.length > 1 ? `Includes ${myListens.length - 1} re-listen${myListens.length > 2 ? 's' : ''}` : 'Synced with ABS + manual re-listens'}</span>
            ${
              isFinished || isInProgress || Number(progress?.currentTime || 0) > 0
                ? `<button type="button" id="modal-reset-progress" class="btn btn-sm btn-danger" title="Clear playback progress and remove from In Progress">
                    ↺ Reset Progress
                  </button>`
                : ''
            }
          </span>
        </h3>
        <div id="modal-listens-list">
          ${
            myListens.length === 0
              ? `<p class="muted" style="margin:0 0 8px;">No completed listens logged yet.</p>`
              : myListens
                  .map(
                    (l, idx) => `
                <div class="listen-item" data-listen-id="${l.id}">
                  <div>
                    <div>
                      <strong>#${myListens.length - idx}</strong> &bull; Finished <strong>${formatDate(l.finished_at)}</strong>
                      <span class="source-badge source-badge-companion" style="margin-left:6px;">Companion</span>
                      <span class="tag-chip" style="margin-left:4px;">${escapeHtml(l.source === 'abs_sync' ? 'Synced from ABS' : l.source === 'relisten' ? 'Re-listen' : 'Manual')}</span>
                    </div>
                    ${l.notes ? `<div class="muted" style="margin-top:4px;">${escapeHtml(l.notes)}</div>` : ''}
                  </div>
                  <button type="button" class="btn btn-sm btn-danger delete-listen-btn" data-id="${l.id}">Delete</button>
                </div>`
                  )
                  .join('')
          }
        </div>
        <form id="modal-add-listen-form" class="inline-form">
          <input type="date" id="modal-listen-date" class="input" value="${toDateInputValue(Date.now())}" required />
          <input type="text" id="modal-listen-note" class="input" placeholder="Optional note (e.g., road trip re-listen)" />
          <label class="checkbox-label">
            <input type="checkbox" id="modal-listen-sync-abs" ${!isFinished ? 'checked' : ''} />
            Also mark finished in ABS
          </label>
          <button type="submit" class="btn btn-sm btn-primary">+ Log Listen</button>
        </form>

        ${
          absSessions.length > 0
            ? `
          <div style="margin-top:14px; padding-top:12px; border-top:1px solid var(--border);">
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
              <strong style="font-size:0.9rem;">Audiobookshelf Playback Sessions (${absSessions.length})</strong>
              <span class="source-badge source-badge-abs">Audiobookshelf</span>
            </div>
            ${absSessions
              .slice(0, 12)
              .map(
                (s) => `
              <div class="listen-item">
                <div>
                  <div>
                    <strong>${formatDate(s.updatedAt || s.startedAt)}</strong>
                    &bull; 🎧 <strong>${formatDuration(s.timeListening)}</strong> listened
                    <span class="tag-chip" style="margin-left:6px;">${escapeHtml(s.deviceLabel || s.clientName || 'Audiobookshelf')}</span>
                  </div>
                </div>
              </div>`
              )
              .join('')}
          </div>`
            : ''
        }
      </div>

      <div class="modal-section">
        <h3>
          <span>Community Ratings &amp; Notes</span>
          <span class="household-avg-chip">
            ${
              household.ratingCount > 0
                ? `Avg: <strong>★ ${formatRatingNumber(household.avgRating)}</strong> (${household.ratingCount} rating${household.ratingCount === 1 ? '' : 's'})`
                : 'No community ratings yet'
            }
          </span>
        </h3>
        <div id="modal-household-reviews">
          ${
            householdRatings.length === 0
              ? `<p class="muted" style="margin:0;">Be the first to rate or leave a note on this audiobook!</p>`
              : householdRatings
                  .map(
                    (r) => `
                <div class="review-item">
                  <div style="flex:1;">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                      <strong>${escapeHtml(r.username)}</strong>
                      ${r.isOwn ? '<span class="tag-chip">You</span>' : ''}
                      ${String(r.userId || '').startsWith('shared:') ? '<span class="tag-chip">Shared notes</span>' : ''}
                      ${r.rating !== null ? `<span style="color:var(--gold); font-weight:700;">★ ${formatRatingNumber(r.rating)}</span>` : '<span class="muted">No stars</span>'}
                      <span class="muted">${formatDate(r.updatedAt)}</span>
                      ${r.isPrivate && r.isOwn ? '<span class="tag-chip">Private note</span>' : ''}
                    </div>
                    ${r.review ? `<div style="margin-top:6px; font-size:0.92rem;">${escapeHtml(r.review)}</div>` : ''}
                  </div>
                </div>`
                  )
                  .join('')
          }
        </div>
        ${
          householdListens.filter((l) => !l.isOwn).length > 0
            ? `<div class="muted" style="margin-top:10px;">
                Others who finished this: ${householdListens
                  .filter((l) => !l.isOwn)
                  .map((l) => `${escapeHtml(l.username)} (${formatDate(l.finishedAt)})`)
                  .join(', ')}
              </div>`
            : ''
        }
      </div>
    `;

    backdrop.innerHTML = '';
    backdrop.appendChild(panel);

    panel.querySelector('.modal-close').addEventListener('click', closeModal);
    panel.querySelector('#modal-play-btn')?.addEventListener('click', async () => {
      await playBook(item.id);
      const ps = getPlayerState();
      const btn = panel.querySelector('#modal-play-btn');
      if (btn) {
        btn.textContent = ps.active && ps.itemId === item.id && ps.playing ? '❚❚ Pause' : '▶ Listen Now';
      }
    });

    panel.querySelector('#modal-reset-progress')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Resetting…';
      try {
        const ps = getPlayerState();
        if (ps.active && ps.itemId === item.id) {
          await stopPlayer();
        }
        await apiFetch(`/api/items/${encodeURIComponent(item.id)}/progress`, {
          method: 'POST',
          body: { isFinished: false, reset: true, logListen: false }
        });
        showToast('Progress cleared in Audiobookshelf', 'success');
        if (onUpdated) onUpdated();
        await loadDetails();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = '↺ Reset Progress';
      }
    });

    // Mount configurable Quick Open button in modal actions
    const resolvedPublicUrl = absPublicUrl || (absItemUrl ? absItemUrl.replace(/\/item\/[^/]+$/, '') : '');
    const modalQuickBtn = createQuickOpenButton(item, {
      absPublicUrl: resolvedPublicUrl,
      externalLinks,
      label: (() => {
        const enabled = [
          externalLinks?.abs !== false && resolvedPublicUrl ? 'Audiobookshelf' : null,
          externalLinks?.audible !== false ? 'Audible' : null,
          externalLinks?.goodreads !== false ? 'Goodreads' : null
        ].filter(Boolean);
        return enabled.length === 1 ? `Open in ${enabled[0]} ↗` : 'Open in… ↗';
      })(),
      className: 'btn'
    });
    if (modalQuickBtn) {
      panel.querySelector('#modal-hero-actions')?.appendChild(modalQuickBtn);
    }

    // Mount interactive half-star picker
    let draftRating = myRating?.rating ?? null;
    const starPicker = createStarPicker({
      value: draftRating,
      size: 28,
      interactive: true,
      showValue: true,
      allowClear: true,
      onChange: (val) => {
        draftRating = val;
      }
    });
    panel.querySelector('#modal-star-slot').appendChild(starPicker);

    panel.querySelector('#modal-clear-rating').addEventListener('click', () => {
      draftRating = null;
      starPicker.setValue(null);
    });

    // Save rating + review
    panel.querySelector('#modal-save-rating').addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const review = panel.querySelector('#modal-review-input').value;
        const isPrivate = panel.querySelector('#modal-review-private').checked;
        const resp = await apiFetch(`/api/items/${encodeURIComponent(item.id)}/rating`, {
          method: 'PUT',
          body: { rating: draftRating, review, isPrivate }
        });
        let msg = 'Rating & notes saved';
        if (resp.tagSync?.synced && resp.tagSync?.appliedTag) {
          msg += ` • Synced ABS tag "${resp.tagSync.appliedTag}"`;
        } else if (resp.tagSync?.error) {
          msg += ` (ABS tag sync failed: ${resp.tagSync.error})`;
        }
        showToast(msg, 'success');
        if (onUpdated) onUpdated();
        await loadDetails();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });

    // Toggle finished status (two-way ABS sync)
    panel.querySelector('#modal-toggle-finished').addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const nextFinished = !isFinished;
        await apiFetch(`/api/items/${encodeURIComponent(item.id)}/progress`, {
          method: 'POST',
          body: { isFinished: nextFinished, logListen: nextFinished }
        });
        showToast(
          nextFinished ? 'Marked finished in Audiobookshelf & logged listen' : 'Marked unfinished in Audiobookshelf',
          'success'
        );
        if (onUpdated) onUpdated();
        await loadDetails();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });

    // Log a manual listen / re-listen
    panel.querySelector('#modal-add-listen-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const dateStr = panel.querySelector('#modal-listen-date').value;
      const notes = panel.querySelector('#modal-listen-note').value;
      const syncToAbs = panel.querySelector('#modal-listen-sync-abs').checked;
      try {
        await apiFetch(`/api/items/${encodeURIComponent(item.id)}/listens`, {
          method: 'POST',
          body: {
            finishedAt: fromDateInputValue(dateStr),
            notes,
            syncToAbs
          }
        });
        showToast('Listen logged!', 'success');
        if (onUpdated) onUpdated();
        await loadDetails();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Delete listen entries
    panel.querySelectorAll('.delete-listen-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        btn.disabled = true;
        try {
          await apiFetch(`/api/listens/${encodeURIComponent(id)}`, { method: 'DELETE' });
          showToast('Listen entry removed', 'info');
          if (onUpdated) onUpdated();
          await loadDetails();
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    });
  }
}
