import {
  apiFetch,
  escapeHtml,
  formatDuration,
  formatDate,
  showToast
} from './api.js';
import { createStarPicker, formatRatingNumber } from './stars.js';
import { openBookModal } from './bookModal.js';
import {
  EXTERNAL_LINK_DEFS,
  createQuickOpenButton,
  closeQuickOpenMenu
} from './externalLinks.js';
import {
  initPlayer,
  playBook,
  getPlayerState,
  subscribePlayer,
  stopPlayer
} from './player.js';
import { renderYearReviewView } from './yearReview.js';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const ICONS = {
  library: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M9 7h6"/><path d="M9 11h6"/></svg>`,
  activity: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  stats: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="7" rx="0.5"/><rect x="12" y="6" width="3" height="11" rx="0.5"/><rect x="17" y="13" width="3" height="4" rx="0.5"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  external: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
  search: `<svg class="appbar-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`
};

const state = {
  user: null,
  appTitle: 'ABS Companion',
  absPublicUrl: '',
  configured: true,
  configSource: 'none',
  mockAbs: false,
  view: 'library', // library | activity | stats | settings
  libraries: [],
  activeLibraryId: null,
  items: [],
  loadingLibrary: false,
  libraryMode: 'books', // books | authors | series
  selectedGroup: null, // { type: 'author' | 'series', name: string }
  groupSort: 'name_asc', // name_asc | count_desc | finished_desc | rating_desc | added_desc
  mobileFiltersOpen: false,
  filters: {
    search: '',
    status: 'all', // all | finished | in_progress | unfinished | rated_me | unrated | household_rated
    minRating: 0,
    sort: 'title_asc',
    sortBeforeAuto: null
  },
  activityScope: 'all',
  activitySource: 'all', // all | companion | audiobookshelf
  activityEvents: [],
  absHistory: null,
  statsScope: 'me',
  statsYear: 'all',
  statsData: null,
  yearReviewYear: new Date().getFullYear(),
  yearReviewSubView: 'poster', // poster | habits | books
  yearReviewData: null,
  settingsData: null
};

const appRoot = document.getElementById('app');

function getExternalLinksPref() {
  return (
    state.user?.externalLinks || {
      abs: true,
      audible: true,
      goodreads: true
    }
  );
}

function openBookDetails(itemId, onUpdated) {
  closeQuickOpenMenu();
  openBookModal({
    itemId,
    absPublicUrl: state.absPublicUrl,
    externalLinks: getExternalLinksPref(),
    onUpdated
  });
}

function parseSequenceNum(seq) {
  if (!seq) return Number.POSITIVE_INFINITY;
  const match = String(seq).match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : Number.POSITIVE_INFINITY;
}

async function boot() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  initPlayer({
    onOpenBook: (itemId) => {
      openBookDetails(itemId, () => {
        if (state.activeLibraryId) loadLibraryItems(state.activeLibraryId, { silent: true });
      });
    },
    onProgressSynced: ({ itemId, currentTime, duration }) => {
      const target = state.items.find((i) => i.id === itemId);
      if (target && duration > 0) {
        const pct = Math.max(0, Math.min(1, currentTime / duration));
        target.progress = {
          ...(target.progress || {}),
          currentTime,
          duration,
          progress: pct,
          isFinished: pct >= 0.995,
          isInProgress: pct < 0.995 && (pct >= 0.01 || currentTime >= 60),
          lastUpdate: Date.now()
        };
      }
    }
  });

  subscribePlayer(() => {
    const ps = getPlayerState();
    document.querySelectorAll('.quick-play-btn[data-item-id]').forEach((btn) => {
      const isThis = ps.active && ps.itemId === btn.dataset.itemId;
      btn.classList.toggle('btn-primary', isThis);
      btn.textContent = isThis && ps.playing ? '❚❚' : '▶';
      btn.title = isThis && ps.playing ? 'Pause playback' : 'Play audiobook';
    });
  });

  try {
    const health = await apiFetch('/api/health');
    state.appTitle = health.appTitle || 'ABS Companion';
    state.absPublicUrl = health.absPublicUrl || '';
    state.configured = health.configured !== false;
    state.configSource = health.configSource || 'none';
    state.mockAbs = Boolean(health.mockAbs);
    document.title = `${state.appTitle} — Ratings & Listen Tracker`;
  } catch {
    // Continue to auth check
  }

  if (!state.configured) {
    renderSetup();
    return;
  }

  try {
    const me = await apiFetch('/api/auth/me');
    onAuthenticated(me);
  } catch {
    renderLogin();
  }
}

function renderSetup() {
  let absUrlVal = '';
  let absPublicUrlVal = '';
  let errorMessage = '';
  let successMessage = '';

  function draw() {
    appRoot.innerHTML = `
      <div class="login-page">
        <img src="/favicon.svg?v=2" alt="${escapeHtml(state.appTitle)}" class="login-hero-icon" />
        <div class="login-card">
          <h1 class="login-title">Connect to Audiobookshelf</h1>
          <p class="login-subtitle">
            Enter your Audiobookshelf server address to finish initial setup. You'll sign in with your Audiobookshelf account next.
          </p>

          ${errorMessage ? `<div class="error-banner">${escapeHtml(errorMessage)}</div>` : ''}
          ${
            successMessage
              ? `<div class="demo-hint" style="margin-top:0; margin-bottom:14px; border-color:var(--green); color:var(--green-bright);">${escapeHtml(successMessage)}</div>`
              : ''
          }

          <form id="setup-form">
            <div class="form-group">
              <label for="setup-abs-url">Audiobookshelf Server URL</label>
              <input
                id="setup-abs-url"
                class="input"
                type="text"
                placeholder="http://192.168.1.50:13378"
                value="${escapeHtml(absUrlVal)}"
                required
                autofocus
              />
              <div class="muted" style="margin-top:6px; font-size:0.78rem;">
                Include port and any subpath (e.g. <code>http://192.168.1.50:13378/audiobookshelf</code> or <code>http://audiobookshelf:80</code>).
              </div>
            </div>

            <div class="form-group">
              <label for="setup-public-url">Public / Browser URL <span class="muted">(optional)</span></label>
              <input
                id="setup-public-url"
                class="input"
                type="text"
                placeholder="Leave blank to use the same URL"
                value="${escapeHtml(absPublicUrlVal)}"
              />
              <div class="muted" style="margin-top:6px; font-size:0.78rem;">
                Only needed if your browser opens Audiobookshelf at a different domain or reverse proxy than this container.
              </div>
            </div>

            <div style="display:flex; gap:8px; margin-top:10px;">
              <button type="button" id="setup-test-btn" class="btn" style="flex:1;">
                Test Connection
              </button>
              <button type="submit" id="setup-save-btn" class="btn btn-primary" style="flex:1.4;">
                Save &amp; Continue
              </button>
            </div>
          </form>
        </div>
      </div>
    `;

    const urlInput = appRoot.querySelector('#setup-abs-url');
    const pubInput = appRoot.querySelector('#setup-public-url');
    const testBtn = appRoot.querySelector('#setup-test-btn');
    const saveBtn = appRoot.querySelector('#setup-save-btn');

    testBtn.addEventListener('click', async () => {
      absUrlVal = urlInput.value.trim();
      absPublicUrlVal = pubInput.value.trim();
      errorMessage = '';
      successMessage = '';
      testBtn.disabled = true;
      testBtn.textContent = 'Testing…';
      try {
        const resp = await apiFetch('/api/setup/test', {
          method: 'POST',
          body: { absUrl: absUrlVal, absPublicUrl: absPublicUrlVal }
        });
        absUrlVal = resp.absUrl;
        successMessage = `Connected to Audiobookshelf at ${resp.absUrl}`;
        draw();
      } catch (err) {
        errorMessage = err.message;
        draw();
      }
    });

    appRoot.querySelector('#setup-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      absUrlVal = urlInput.value.trim();
      absPublicUrlVal = pubInput.value.trim();
      errorMessage = '';
      successMessage = '';
      saveBtn.disabled = true;
      testBtn.disabled = true;
      saveBtn.textContent = 'Connecting…';
      try {
        const resp = await apiFetch('/api/setup', {
          method: 'POST',
          body: { absUrl: absUrlVal, absPublicUrl: absPublicUrlVal }
        });
        state.configured = true;
        state.configSource = 'db';
        state.absPublicUrl = resp.absPublicUrl;
        showToast('Connected to Audiobookshelf!', 'success');
        renderLogin();
      } catch (err) {
        errorMessage = err.message;
        draw();
      }
    });
  }

  draw();
}

async function onAuthenticated(payload) {
  state.user = payload.user;
  if (payload.absPublicUrl) state.absPublicUrl = payload.absPublicUrl;
  if (payload.appTitle) state.appTitle = payload.appTitle;
  state.mockAbs = Boolean(payload.mockAbs);

  try {
    const libsResp = await apiFetch('/api/libraries');
    state.libraries = libsResp.libraries || [];
    const savedLib = localStorage.getItem('abs_companion_library');
    const bookLibs = state.libraries.filter((l) => l.mediaType === 'book');
    const preferred =
      state.libraries.find((l) => l.id === savedLib) ||
      state.libraries.find((l) => l.id === payload.defaultLibraryId) ||
      bookLibs[0] ||
      state.libraries[0];
    state.activeLibraryId = preferred?.id || null;
  } catch (err) {
    showToast(`Could not load libraries: ${err.message}`, 'error');
  }

  renderShell();
  if (state.activeLibraryId) {
    await loadLibraryItems(state.activeLibraryId);
  } else {
    renderActiveView();
  }
}

function renderLogin(errorMessage = '') {
  let mode = 'password';

  function draw() {
    appRoot.innerHTML = `
      <div class="login-page">
        <img src="/favicon.svg?v=2" alt="${escapeHtml(state.appTitle)}" class="login-hero-icon" />
        <div class="login-card">
          <h1 class="login-title">${escapeHtml(state.appTitle)}</h1>
          <p class="login-subtitle">
            Sign in with your Audiobookshelf account to track listens, half-star ratings, and shared reviews.
          </p>

          <div class="login-tabs">
            <button type="button" class="login-tab ${mode === 'password' ? 'active' : ''}" data-mode="password">Username &amp; Password</button>
            <button type="button" class="login-tab ${mode === 'token' ? 'active' : ''}" data-mode="token">ABS API Token</button>
          </div>

          ${errorMessage ? `<div class="error-banner">${escapeHtml(errorMessage)}</div>` : ''}

          <form id="login-form">
            ${
              mode === 'password'
                ? `
              <div class="form-group">
                <label for="login-username">Username</label>
                <input id="login-username" class="input" type="text" autocomplete="username" required autofocus />
              </div>
              <div class="form-group">
                <label for="login-password">Password</label>
                <input id="login-password" class="input" type="password" autocomplete="current-password" required />
              </div>
            `
                : `
              <div class="form-group">
                <label for="login-token">Audiobookshelf API Token</label>
                <input id="login-token" class="input" type="password" placeholder="Paste your ABS user API token" required autofocus />
                <div class="muted" style="margin-top:6px; font-size:0.78rem;">
                  Handy if your Audiobookshelf server uses OIDC/SSO login.
                </div>
              </div>
            `
            }
            <button type="submit" id="login-submit" class="btn btn-primary" style="width:100%; margin-top:6px;">
              Submit
            </button>
          </form>

          ${
            state.absPublicUrl && !state.mockAbs
              ? `<div class="muted" style="margin-top:14px; text-align:center; font-size:0.8rem;">
                  Audiobookshelf: <a href="${escapeHtml(state.absPublicUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(state.absPublicUrl)}</a>
                </div>`
              : ''
          }

          ${
            state.mockAbs
              ? `<div class="demo-hint">
                  <strong>Demo Mode:</strong> Try <code>alice</code> / <code>password</code> or <code>bob</code> / <code>password</code>.
                </div>`
              : ''
          }
        </div>
      </div>
    `;

    appRoot.querySelectorAll('.login-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        mode = tab.dataset.mode;
        errorMessage = '';
        draw();
      });
    });

    appRoot.querySelector('#login-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const btn = appRoot.querySelector('#login-submit');
      btn.disabled = true;
      btn.textContent = 'Signing in…';
      try {
        const body =
          mode === 'password'
            ? {
                username: appRoot.querySelector('#login-username').value.trim(),
                password: appRoot.querySelector('#login-password').value
              }
            : { token: appRoot.querySelector('#login-token').value.trim() };
        const data = await apiFetch('/api/auth/login', { method: 'POST', body });
        showToast(`Welcome back, ${data.user.username}!`, 'success');
        await onAuthenticated(data);
      } catch (err) {
        errorMessage = err.message;
        draw();
      }
    });
  }

  draw();
}

function renderShell() {
  const libOptions = state.libraries
    .map(
      (l) =>
        `<option value="${escapeHtml(l.id)}" ${l.id === state.activeLibraryId ? 'selected' : ''}>${escapeHtml(l.name)}</option>`
    )
    .join('');

  appRoot.innerHTML = `
    <header class="abs-appbar">
      <div class="appbar-left">
        <div class="appbar-brand" id="brand-home-btn" title="Go to Library">
          <img src="/favicon.svg?v=2" alt="${escapeHtml(state.appTitle)}" class="appbar-logo" />
          <span class="appbar-brand-text">${escapeHtml(state.appTitle)}</span>
        </div>
        ${
          state.libraries.length > 0
            ? `<select id="library-switcher" class="select library-select" aria-label="Select library">${libOptions}</select>`
            : ''
        }
      </div>

      <div class="appbar-search">
        ${ICONS.search}
        <input id="global-search" class="input" type="search" placeholder="Search title, author, narrator, series, or tag…" value="${escapeHtml(state.filters.search)}" />
      </div>

      <div class="appbar-right">
        <button type="button" id="top-sync-btn" class="btn btn-sm" title="Sync progress from Audiobookshelf">↻<span class="hide-mobile"> Sync</span></button>
        <span class="user-pill hide-mobile" title="Signed in as ${escapeHtml(state.user.username)}">
          <span class="user-dot"></span>
          ${escapeHtml(state.user.username)}
        </span>
        <button type="button" id="logout-btn" class="btn btn-sm btn-ghost" title="Sign out">Sign out</button>
      </div>
    </header>

    <div class="abs-shell">
      <aside class="abs-rail" aria-label="Navigation">
        <button type="button" class="rail-btn ${state.view === 'library' ? 'active' : ''}" data-view="library">
          ${ICONS.library}
          <span>Library</span>
        </button>
        <button type="button" class="rail-btn ${state.view === 'activity' ? 'active' : ''}" data-view="activity">
          ${ICONS.activity}
          <span>Activity</span>
        </button>
        <button type="button" class="rail-btn ${state.view === 'stats' ? 'active' : ''}" data-view="stats">
          ${ICONS.stats}
          <span>Stats</span>
        </button>
        <button type="button" class="rail-btn ${state.view === 'settings' ? 'active' : ''}" data-view="settings">
          ${ICONS.settings}
          <span>Settings</span>
        </button>
        <div class="rail-spacer"></div>
        ${
          state.absPublicUrl
            ? `<a class="rail-btn" href="${escapeHtml(state.absPublicUrl)}" target="_blank" rel="noopener noreferrer" title="Open original Audiobookshelf">
                ${ICONS.external}
                <span>Open ABS</span>
              </a>`
            : ''
        }
      </aside>

      <div class="abs-content">
        <div id="yr-banner-root"></div>
        <main id="view-root"></main>
      </div>
    </div>
  `;

  renderYearReviewBanner();

  appRoot.querySelector('#brand-home-btn').addEventListener('click', () => {
    state.selectedGroup = null;
    switchView('library');
  });

  appRoot.querySelectorAll('.rail-btn[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  appRoot.querySelector('#library-switcher')?.addEventListener('change', async (ev) => {
    state.activeLibraryId = ev.target.value;
    state.selectedGroup = null;
    localStorage.setItem('abs_companion_library', state.activeLibraryId);
    state.view = 'library';
    updateNavActive();
    await loadLibraryItems(state.activeLibraryId);
  });

  appRoot.querySelector('#global-search').addEventListener('input', (ev) => {
    state.filters.search = ev.target.value;
    if (state.view !== 'library') {
      state.view = 'library';
      updateNavActive();
      renderActiveView();
    } else {
      paintLibraryContent();
    }
  });

  appRoot.querySelector('#top-sync-btn').addEventListener('click', () => {
    loadLibraryItems(state.activeLibraryId);
  });

  appRoot.querySelector('#logout-btn').addEventListener('click', async () => {
    closeQuickOpenMenu();
    await stopPlayer();
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    state.user = null;
    state.items = [];
    renderLogin();
  });
}

function updateNavActive() {
  appRoot.querySelectorAll('.rail-btn[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.view);
  });
}

async function switchView(nextView) {
  closeQuickOpenMenu();
  state.view = nextView;
  updateNavActive();
  if (nextView === 'activity') {
    await loadActivity();
  } else if (nextView === 'stats') {
    await loadStats();
  } else if (nextView === 'settings') {
    await loadSettings();
  } else {
    renderActiveView();
  }
}

async function loadLibraryItems(libraryId, { silent = false } = {}) {
  if (!libraryId) return;
  state.loadingLibrary = !silent;
  if (!silent && state.view === 'library') renderActiveView();
  try {
    const data = await apiFetch(`/api/libraries/${encodeURIComponent(libraryId)}/items`);
    state.items = data.items || [];
    if (data.newlyImportedListens > 0) {
      showToast(
        `Synced ${data.newlyImportedListens} newly finished audiobook${data.newlyImportedListens === 1 ? '' : 's'} from Audiobookshelf`,
        'success'
      );
    }
  } catch (err) {
    showToast(`Failed to load library: ${err.message}`, 'error');
  } finally {
    state.loadingLibrary = false;
    if (state.view === 'library') renderActiveView();
  }
}

async function loadActivity() {
  const root = document.getElementById('view-root');
  if (root) root.innerHTML = `<div class="boot-loader" style="min-height:280px;"><div class="spinner"></div></div>`;
  try {
    const [data, absHist] = await Promise.all([
      apiFetch(`/api/activity?scope=${encodeURIComponent(state.activityScope)}&limit=80`),
      apiFetch('/api/abs/history?itemsPerPage=60').catch(() => null)
    ]);
    state.activityEvents = data.events || [];
    state.absHistory = absHist;
  } catch (err) {
    showToast(err.message, 'error');
  }
  if (state.view === 'activity') renderActiveView();
}

async function loadStats() {
  const root = document.getElementById('view-root');
  if (root) root.innerHTML = `<div class="boot-loader" style="min-height:280px;"><div class="spinner"></div></div>`;
  try {
    const [statsData, absHist] = await Promise.all([
      apiFetch(
        `/api/stats?scope=${encodeURIComponent(state.statsScope)}&year=${encodeURIComponent(state.statsYear)}`
      ),
      apiFetch('/api/abs/history?itemsPerPage=20').catch(() => null)
    ]);
    state.statsData = statsData;
    state.absHistory = absHist;
  } catch (err) {
    showToast(err.message, 'error');
  }
  if (state.view === 'stats') renderActiveView();
}

async function loadYearReview(year = state.yearReviewYear) {
  state.yearReviewYear = Number(year) || new Date().getFullYear();
  state.view = 'year_review';
  updateNavActive();
  renderYearReviewBanner();
  const root = document.getElementById('view-root');
  if (root) root.innerHTML = `<div class="boot-loader" style="min-height:280px;"><div class="spinner"></div><p>Building ${state.yearReviewYear} Year in Review…</p></div>`;
  try {
    state.yearReviewData = await apiFetch(`/api/year-in-review?year=${encodeURIComponent(state.yearReviewYear)}`);
  } catch (err) {
    showToast(err.message, 'error');
  }
  if (state.view === 'year_review') renderActiveView();
}

async function loadSettings() {
  const root = document.getElementById('view-root');
  if (root) root.innerHTML = `<div class="boot-loader" style="min-height:280px;"><div class="spinner"></div></div>`;
  try {
    state.settingsData = await apiFetch('/api/settings');
    if (state.user && state.settingsData?.externalLinks) {
      state.user.externalLinks = state.settingsData.externalLinks;
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
  if (state.view === 'settings') renderActiveView();
}

function getSeasonalYearReviewTarget(now = new Date()) {
  const month = now.getMonth(); // 0 = Jan, 11 = Dec
  const day = now.getDate();
  if (month === 11 && day >= 16) return now.getFullYear();
  if (month === 0) return now.getFullYear() - 1;
  return null;
}

function getYearReviewBannerDismissKey(year) {
  return `abs_companion_yr_banner_dismissed_${year}`;
}

function renderYearReviewBanner() {
  const host = document.getElementById('yr-banner-root');
  if (!host) return;
  const targetYear = getSeasonalYearReviewTarget();
  if (!targetYear || state.view === 'year_review') {
    host.innerHTML = '';
    return;
  }
  try {
    if (localStorage.getItem(getYearReviewBannerDismissKey(targetYear)) === '1') {
      host.innerHTML = '';
      return;
    }
  } catch {}

  host.innerHTML = `
    <div class="yr-seasonal-banner" role="region" aria-label="${targetYear} Year in Review announcement">
      <div class="yr-seasonal-banner-text">
        <span class="yr-seasonal-sparkle" aria-hidden="true">✨</span>
        <div>
          <strong>Your ${targetYear} Year in Review is ready!</strong>
          <span class="muted">Explore your listening habits, top authors &amp; narrators, 5-star hall of fame, and more.</span>
        </div>
      </div>
      <div class="yr-seasonal-banner-actions">
        <button type="button" id="yr-banner-open-btn" class="btn btn-sm btn-primary">View ${targetYear} Review</button>
        <button type="button" id="yr-banner-dismiss-btn" class="btn btn-sm btn-ghost" aria-label="Dismiss Year in Review banner">Dismiss</button>
      </div>
    </div>
  `;

  host.querySelector('#yr-banner-open-btn')?.addEventListener('click', () => {
    loadYearReview(targetYear);
  });

  host.querySelector('#yr-banner-dismiss-btn')?.addEventListener('click', () => {
    try {
      localStorage.setItem(getYearReviewBannerDismissKey(targetYear), '1');
    } catch {}
    host.innerHTML = '';
  });
}

function renderActiveView() {
  renderYearReviewBanner();
  const root = document.getElementById('view-root');
  if (!root) return;
  if (state.view === 'library') renderLibraryView(root);
  else if (state.view === 'activity') renderActivityView(root);
  else if (state.view === 'stats') renderStatsView(root);
  else if (state.view === 'year_review') {
    renderYearReviewView(root, {
      data: state.yearReviewData,
      subView: state.yearReviewSubView,
      onChangeSubView: (v) => {
        state.yearReviewSubView = v;
        renderActiveView();
      },
      onChangeYear: (yr) => loadYearReview(yr),
      onBackToStats: () => switchView('stats'),
      onOpenBook: (itemId) => openBookDetails(itemId, () => loadYearReview(state.yearReviewYear))
    });
  } else if (state.view === 'settings') renderSettingsView(root);
}

function getFilteredItems(items = state.items) {
  const { search, status, minRating } = state.filters;
  const q = search.trim().toLowerCase();

  return items.filter((item) => {
    if (q) {
      const hay = `${item.title} ${item.author} ${item.narrator} ${item.series} ${(item.tags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    const isFin = Boolean(item.progress?.isFinished);
    const isInProg = Boolean(item.progress?.isInProgress);
    const myStars = item.myRating?.rating ?? null;
    const avgStars = item.household?.avgRating ?? null;

    if (status === 'finished' && !isFin) return false;
    if (status === 'in_progress' && !isInProg) return false;
    if (status === 'unfinished' && isFin) return false;
    if (status === 'rated_me' && myStars === null) return false;
    if (status === 'unrated' && myStars !== null) return false;
    if (status === 'household_rated' && (item.household?.ratingCount || 0) === 0) return false;

    if (minRating > 0) {
      const score = myStars !== null ? myStars : avgStars;
      if (score === null || score < minRating) return false;
    }

    return true;
  });
}

function sortBookItems(list, { seriesName = null } = {}) {
  const copy = [...list];
  const { sort } = state.filters;

  if (seriesName && sort === 'series_seq') {
    const getSeq = (item) => {
      const match = (item.seriesList || []).find((s) => s.name === seriesName);
      return parseSequenceNum(match?.sequence);
    };
    copy.sort((a, b) => getSeq(a) - getSeq(b) || a.title.localeCompare(b.title));
    return copy;
  }

  copy.sort((a, b) => {
    if (sort === 'title_asc') return a.title.localeCompare(b.title);
    if (sort === 'author_asc') return a.author.localeCompare(b.author) || a.title.localeCompare(b.title);
    if (sort === 'added_desc') {
      return (b.addedAt || 0) - (a.addedAt || 0) || a.title.localeCompare(b.title);
    }
    if (sort === 'last_played_desc') {
      const al = Math.max(Number(a.progress?.lastUpdate || 0), Number(a.progress?.startedAt || 0));
      const bl = Math.max(Number(b.progress?.lastUpdate || 0), Number(b.progress?.startedAt || 0));
      return bl - al || a.title.localeCompare(b.title);
    }
    if (sort === 'my_rating_desc') {
      return (b.myRating?.rating ?? -1) - (a.myRating?.rating ?? -1) || a.title.localeCompare(b.title);
    }
    if (sort === 'avg_rating_desc') {
      return (b.household?.avgRating ?? -1) - (a.household?.avgRating ?? -1) || (b.household?.ratingCount || 0) - (a.household?.ratingCount || 0);
    }
    if (sort === 'finished_desc') {
      const af = a.myListens?.lastFinishedAt || a.progress?.finishedAt || 0;
      const bf = b.myListens?.lastFinishedAt || b.progress?.finishedAt || 0;
      return bf - af || a.title.localeCompare(b.title);
    }
    if (sort === 'progress_desc') {
      return (b.progress?.progress || 0) - (a.progress?.progress || 0) || a.title.localeCompare(b.title);
    }
    if (sort === 'duration_desc') {
      return (b.duration || 0) - (a.duration || 0);
    }
    return 0;
  });

  return copy;
}

function buildGroups(mode, filteredItems) {
  const map = new Map();

  for (const item of filteredItems) {
    if (mode === 'authors') {
      const authors =
        Array.isArray(item.authorsList) && item.authorsList.length > 0
          ? item.authorsList
          : [item.author || 'Unknown Author'];
      for (const name of authors) {
        if (!map.has(name)) map.set(name, { name, items: [] });
        map.get(name).items.push(item);
      }
    } else if (mode === 'series') {
      const seriesList = Array.isArray(item.seriesList) ? item.seriesList : [];
      for (const s of seriesList) {
        if (!s?.name) continue;
        if (!map.has(s.name)) map.set(s.name, { name: s.name, items: [] });
        map.get(s.name).items.push({ item, sequence: s.sequence || '' });
      }
    }
  }

  const groups = [];
  for (const entry of map.values()) {
    let bookItems;
    if (mode === 'series') {
      entry.items.sort(
        (a, b) =>
          parseSequenceNum(a.sequence) - parseSequenceNum(b.sequence) ||
          a.item.title.localeCompare(b.item.title)
      );
      bookItems = entry.items.map((x) => x.item);
    } else {
      bookItems = [...entry.items].sort((a, b) => a.title.localeCompare(b.title));
    }

    const total = bookItems.length;
    const finishedCount = bookItems.filter((b) => b.progress?.isFinished).length;
    const totalDuration = bookItems.reduce((sum, b) => sum + (b.duration || 0), 0);
    const latestAddedAt = bookItems.reduce((max, b) => Math.max(max, b.addedAt || 0), 0);

    const myRatings = bookItems
      .map((b) => b.myRating?.rating)
      .filter((r) => r !== null && r !== undefined);
    const myAvg =
      myRatings.length > 0
        ? Math.round((myRatings.reduce((a, b) => a + b, 0) / myRatings.length) * 100) / 100
        : null;

    const householdScores = bookItems
      .map((b) => b.household?.avgRating)
      .filter((r) => r !== null && r !== undefined);
    const householdAvg =
      householdScores.length > 0
        ? Math.round((householdScores.reduce((a, b) => a + b, 0) / householdScores.length) * 100) / 100
        : null;

    const authorsSummary = Array.from(
      new Set(bookItems.map((b) => b.author).filter(Boolean))
    )
      .slice(0, 2)
      .join(', ');

    groups.push({
      name: entry.name,
      items: bookItems,
      total,
      finishedCount,
      totalDuration,
      latestAddedAt,
      myAvg,
      householdAvg,
      displayRating: myAvg !== null ? myAvg : householdAvg,
      authorsSummary
    });
  }

  groups.sort((a, b) => {
    if (state.groupSort === 'count_desc') return b.total - a.total || a.name.localeCompare(b.name);
    if (state.groupSort === 'finished_desc') return b.finishedCount - a.finishedCount || b.total - a.total || a.name.localeCompare(b.name);
    if (state.groupSort === 'rating_desc') return (b.displayRating ?? -1) - (a.displayRating ?? -1) || a.name.localeCompare(b.name);
    if (state.groupSort === 'added_desc') return b.latestAddedAt - a.latestAddedAt || a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name);
  });

  return groups;
}

function renderLibraryView(root) {
  const filterOptions = [
    ['all', 'All'],
    ['in_progress', 'In Progress'],
    ['finished', 'Finished'],
    ['unfinished', 'Unfinished'],
    ['rated_me', 'Rated by Me'],
    ['unrated', 'Unrated'],
    ['household_rated', 'Community Rated']
  ];

  const isTopLevelGroup =
    (state.libraryMode === 'authors' || state.libraryMode === 'series') &&
    !state.selectedGroup;

  const isSeriesDrilldown = state.selectedGroup?.type === 'series';

  const activeFilterCount =
    (state.filters.status !== 'all' ? 1 : 0) +
    (state.filters.minRating > 0 ? 1 : 0) +
    (!isTopLevelGroup && state.filters.sort !== 'title_asc' && state.filters.sort !== 'series_seq' ? 1 : 0) +
    (isTopLevelGroup && state.groupSort !== 'name_asc' ? 1 : 0);

  root.innerHTML = `
    <div class="sub-toolbar">
      <div class="sub-toolbar-head">
        <div class="view-mode-tabs" role="tablist" aria-label="Library view mode">
          <button type="button" class="view-mode-btn ${state.libraryMode === 'books' ? 'active' : ''}" data-mode="books">Books</button>
          <button type="button" class="view-mode-btn ${state.libraryMode === 'authors' ? 'active' : ''}" data-mode="authors">Authors</button>
          <button type="button" class="view-mode-btn ${state.libraryMode === 'series' ? 'active' : ''}" data-mode="series">Series</button>
        </div>

        <button
          type="button"
          id="mobile-filter-toggle"
          class="btn btn-sm mobile-filter-toggle ${state.mobileFiltersOpen || activeFilterCount > 0 ? 'active' : ''}"
          aria-expanded="${state.mobileFiltersOpen ? 'true' : 'false'}"
        >
          Filters${activeFilterCount > 0 ? ` (${activeFilterCount})` : ''} ${state.mobileFiltersOpen ? '▴' : '▾'}
        </button>
      </div>

      <div class="sub-toolbar-collapsible ${state.mobileFiltersOpen ? 'open' : ''}">
        <div class="filter-pills">
          ${filterOptions
            .map(
              ([val, label]) =>
                `<button type="button" class="pill ${state.filters.status === val ? 'active' : ''}" data-status="${val}">${label}</button>`
            )
            .join('')}
        </div>

        <div class="sub-toolbar-group sub-toolbar-selects">
          <select id="lib-min-rating" class="select toolbar-select" aria-label="Minimum rating">
            <option value="0" ${state.filters.minRating === 0 ? 'selected' : ''}>Any Rating</option>
            <option value="5" ${state.filters.minRating === 5 ? 'selected' : ''}>★ 5.0 only</option>
            <option value="4.5" ${state.filters.minRating === 4.5 ? 'selected' : ''}>★ 4.5+</option>
            <option value="4" ${state.filters.minRating === 4 ? 'selected' : ''}>★ 4.0+</option>
            <option value="3" ${state.filters.minRating === 3 ? 'selected' : ''}>★ 3.0+</option>
          </select>

          ${
            isTopLevelGroup
              ? `
            <select id="lib-group-sort" class="select toolbar-select" aria-label="Sort ${state.libraryMode}">
              <option value="name_asc" ${state.groupSort === 'name_asc' ? 'selected' : ''}>Sort: Name (A–Z)</option>
              <option value="count_desc" ${state.groupSort === 'count_desc' ? 'selected' : ''}>Sort: Most Books</option>
              <option value="finished_desc" ${state.groupSort === 'finished_desc' ? 'selected' : ''}>Sort: Most Finished</option>
              <option value="rating_desc" ${state.groupSort === 'rating_desc' ? 'selected' : ''}>Sort: Highest Rated</option>
              <option value="added_desc" ${state.groupSort === 'added_desc' ? 'selected' : ''}>Sort: Recently Added</option>
            </select>
          `
              : `
            <select id="lib-sort" class="select toolbar-select" aria-label="Sort books">
              ${isSeriesDrilldown ? `<option value="series_seq" ${state.filters.sort === 'series_seq' ? 'selected' : ''}>Sort: Series Order</option>` : ''}
              <option value="title_asc" ${state.filters.sort === 'title_asc' ? 'selected' : ''}>Sort: Title (A–Z)</option>
              <option value="author_asc" ${state.filters.sort === 'author_asc' ? 'selected' : ''}>Sort: Author (A–Z)</option>
              <option value="added_desc" ${state.filters.sort === 'added_desc' ? 'selected' : ''}>Sort: Recently Added</option>
              <option value="last_played_desc" ${state.filters.sort === 'last_played_desc' ? 'selected' : ''}>Sort: Recently Played</option>
              <option value="my_rating_desc" ${state.filters.sort === 'my_rating_desc' ? 'selected' : ''}>Sort: My Rating</option>
              <option value="avg_rating_desc" ${state.filters.sort === 'avg_rating_desc' ? 'selected' : ''}>Sort: Community Avg</option>
              <option value="finished_desc" ${state.filters.sort === 'finished_desc' ? 'selected' : ''}>Sort: Recently Finished</option>
              <option value="progress_desc" ${state.filters.sort === 'progress_desc' ? 'selected' : ''}>Sort: Progress</option>
              <option value="duration_desc" ${state.filters.sort === 'duration_desc' ? 'selected' : ''}>Sort: Duration</option>
            </select>
          `
          }
        </div>
      </div>
    </div>

    <div class="page-pad">
      <div id="lib-drilldown-container"></div>
      <div id="lib-summary" class="summary-bar"></div>
      <div id="lib-grid-container"></div>
    </div>
  `;

  root.querySelector('#mobile-filter-toggle')?.addEventListener('click', () => {
    state.mobileFiltersOpen = !state.mobileFiltersOpen;
    renderLibraryView(root);
  });

  root.querySelectorAll('.view-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.mode;
      state.libraryMode = nextMode;
      state.selectedGroup = null;
      if (state.filters.sort === 'series_seq') {
        state.filters.sort = state.filters.sortBeforeAuto || 'title_asc';
        state.filters.sortBeforeAuto = null;
      }
      renderLibraryView(root);
    });
  });

  root.querySelector('#lib-min-rating').addEventListener('change', (ev) => {
    state.filters.minRating = Number(ev.target.value);
    paintLibraryContent();
  });

  root.querySelector('#lib-group-sort')?.addEventListener('change', (ev) => {
    state.groupSort = ev.target.value;
    paintLibraryContent();
  });

  root.querySelector('#lib-sort')?.addEventListener('change', (ev) => {
    state.filters.sort = ev.target.value;
    state.filters.sortBeforeAuto = null;
    paintLibraryContent();
  });

  root.querySelectorAll('.pill[data-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextStatus = btn.dataset.status;
      const sortEl = root.querySelector('#lib-sort');
      if (nextStatus === 'in_progress') {
        if (state.filters.status !== 'in_progress' && state.filters.sort !== 'last_played_desc') {
          state.filters.sortBeforeAuto = state.filters.sort;
          state.filters.sort = 'last_played_desc';
          if (sortEl) sortEl.value = state.filters.sort;
        }
      } else if (state.filters.status === 'in_progress' && state.filters.sortBeforeAuto) {
        state.filters.sort = state.filters.sortBeforeAuto;
        state.filters.sortBeforeAuto = null;
        if (sortEl) sortEl.value = state.filters.sort;
      }
      state.filters.status = nextStatus;
      root.querySelectorAll('.pill[data-status]').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      paintLibraryContent();
    });
  });

  paintLibraryContent();
}

function paintLibraryContent() {
  const drillEl = document.getElementById('lib-drilldown-container');
  const summaryEl = document.getElementById('lib-summary');
  const container = document.getElementById('lib-grid-container');
  if (!container) return;

  closeQuickOpenMenu();

  if (state.loadingLibrary) {
    if (drillEl) drillEl.innerHTML = '';
    container.innerHTML = `<div class="boot-loader" style="min-height:260px;"><div class="spinner"></div><p>Syncing with Audiobookshelf…</p></div>`;
    return;
  }

  const finishedCount = state.items.filter((i) => i.progress?.isFinished).length;
  const inProgressCount = state.items.filter((i) => i.progress?.isInProgress).length;
  const ratedCount = state.items.filter((i) => i.myRating?.rating !== null && i.myRating?.rating !== undefined).length;

  // Grouped top-level views: Authors or Series
  if ((state.libraryMode === 'authors' || state.libraryMode === 'series') && !state.selectedGroup) {
    if (drillEl) drillEl.innerHTML = '';
    const filtered = getFilteredItems();
    const groups = buildGroups(state.libraryMode, filtered);

    if (summaryEl) {
      const label = state.libraryMode === 'authors' ? 'authors' : 'series';
      summaryEl.innerHTML = `
        <div>Showing <strong>${groups.length}</strong> ${label} (across <strong>${filtered.length}</strong> matching books)</div>
        <div>In Progress: <strong>${inProgressCount}</strong> &bull; Finished: <strong>${finishedCount}</strong> &bull; Rated by you: <strong>${ratedCount}</strong></div>
      `;
    }

    if (groups.length === 0) {
      container.innerHTML = `<div class="empty-state">No ${state.libraryMode} match the current search and filters.</div>`;
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'group-grid';

    for (const g of groups) {
      const card = document.createElement('article');
      card.className = 'group-card';

      const covers = g.items.slice(0, 4);
      const countCls = `count-${Math.min(4, Math.max(1, covers.length))}`;
      const pctFinished = g.total > 0 ? Math.round((g.finishedCount / g.total) * 100) : 0;
      const allFinished = g.total > 0 && g.finishedCount === g.total;

      card.innerHTML = `
        <div class="collage-wrap">
          <div class="collage-grid ${countCls}">
            ${covers
              .map(
                (b) => `
              <div class="collage-cell">
                <img src="/api/abs/cover/${encodeURIComponent(b.id)}" alt="${escapeHtml(b.title)}" loading="lazy" onerror="this.style.visibility='hidden';" />
              </div>`
              )
              .join('')}
          </div>
          <span class="group-count-badge">${g.total} book${g.total === 1 ? '' : 's'}</span>
          ${
            allFinished
              ? `<span class="status-badge badge-finished">✓ Complete</span>`
              : g.finishedCount > 0
                ? `<span class="status-badge badge-progress">${g.finishedCount}/${g.total} finished</span>`
                : ''
          }
          ${
            g.finishedCount > 0
              ? `<div class="progress-strip"><div class="progress-fill ${allFinished ? 'finished' : ''}" style="width:${pctFinished}%;"></div></div>`
              : ''
          }
        </div>
        <div class="group-body">
          <div class="group-title" title="${escapeHtml(g.name)}">${escapeHtml(g.name)}</div>
          <div class="group-sub">
            ${
              state.libraryMode === 'series' && g.authorsSummary
                ? escapeHtml(g.authorsSummary)
                : `${g.finishedCount} of ${g.total} finished &bull; ${formatDuration(g.totalDuration)}`
            }
          </div>
          <div class="group-stats-row">
            <span>${formatDuration(g.totalDuration)}</span>
            <span>
              ${
                g.myAvg !== null
                  ? `My avg <strong style="color:var(--gold);">★ ${formatRatingNumber(g.myAvg)}</strong>`
                  : g.householdAvg !== null
                    ? `Avg <strong style="color:var(--gold);">★ ${formatRatingNumber(g.householdAvg)}</strong>`
                    : 'Unrated'
              }
            </span>
          </div>
        </div>
      `;

      card.addEventListener('click', () => {
        state.selectedGroup = {
          type: state.libraryMode === 'authors' ? 'author' : 'series',
          name: g.name
        };
        if (state.selectedGroup.type === 'series') {
          if (state.filters.sort !== 'series_seq') {
            state.filters.sortBeforeAuto = state.filters.sort;
            state.filters.sort = 'series_seq';
          }
        }
        renderLibraryView(document.getElementById('view-root'));
      });

      grid.appendChild(card);
    }

    container.innerHTML = '';
    container.appendChild(grid);
    return;
  }

  // Book grid view (either full Books mode, or drilled into a specific Author / Series)
  let baseList = state.items;
  if (state.selectedGroup?.type === 'author') {
    const targetAuthor = state.selectedGroup.name;
    baseList = state.items.filter((item) => {
      const authors =
        Array.isArray(item.authorsList) && item.authorsList.length > 0
          ? item.authorsList
          : [item.author || 'Unknown Author'];
      return authors.includes(targetAuthor);
    });
  } else if (state.selectedGroup?.type === 'series') {
    const targetSeries = state.selectedGroup.name;
    baseList = state.items.filter((item) =>
      (item.seriesList || []).some((s) => s.name === targetSeries)
    );
  }

  const filtered = getFilteredItems(baseList);
  const visible = sortBookItems(filtered, {
    seriesName: state.selectedGroup?.type === 'series' ? state.selectedGroup.name : null
  });

  if (drillEl) {
    if (state.selectedGroup) {
      const backLabel = state.selectedGroup.type === 'author' ? '← All Authors' : '← All Series';
      const groupFinished = baseList.filter((b) => b.progress?.isFinished).length;
      const groupDuration = baseList.reduce((sum, b) => sum + (b.duration || 0), 0);
      drillEl.innerHTML = `
        <div class="drilldown-bar">
          <div class="drilldown-left">
            <button type="button" id="drilldown-back-btn" class="btn btn-sm">${backLabel}</button>
            <div>
              <div class="drilldown-title">${escapeHtml(state.selectedGroup.name)}</div>
              <div class="muted">${groupFinished} of ${baseList.length} finished &bull; ${formatDuration(groupDuration)} total</div>
            </div>
          </div>
        </div>
      `;
      drillEl.querySelector('#drilldown-back-btn').addEventListener('click', () => {
        state.selectedGroup = null;
        if (state.filters.sort === 'series_seq') {
          state.filters.sort = state.filters.sortBeforeAuto || 'title_asc';
          state.filters.sortBeforeAuto = null;
        }
        renderLibraryView(document.getElementById('view-root'));
      });
    } else {
      drillEl.innerHTML = '';
    }
  }

  if (summaryEl) {
    summaryEl.innerHTML = `
      <div>Showing <strong>${visible.length}</strong> of <strong>${baseList.length}</strong> books</div>
      <div>In Progress: <strong>${inProgressCount}</strong> &bull; Finished: <strong>${finishedCount}</strong> &bull; Rated by you: <strong>${ratedCount}</strong></div>
    `;
  }

  if (visible.length === 0) {
    container.innerHTML = `<div class="empty-state">No audiobooks match the current search and filters.</div>`;
    return;
  }

  const grid = document.createElement('div');
  grid.className = 'book-grid';
  const externalLinksPref = getExternalLinksPref();

  for (const item of visible) {
    const card = document.createElement('article');
    card.className = 'book-card';

    const isFinished = Boolean(item.progress?.isFinished);
    const isInProgress = Boolean(item.progress?.isInProgress);
    const pct = Math.min(100, Math.round((item.progress?.progress || 0) * 100));
    const listenCount = item.myListens?.listenCount || 0;

    const progressLabel = pct >= 1 ? `${pct}%` : formatDuration(item.progress?.currentTime);
    const statusBadge = isFinished
      ? `<span class="status-badge badge-finished">✓ Finished</span>`
      : isInProgress
        ? `<span class="status-badge badge-progress">${progressLabel}</span>`
        : '';

    const relistenBadge = listenCount > 1 ? `<span class="relisten-badge">${listenCount}× listens</span>` : '';
    const barWidth = isFinished ? 100 : Math.max(3, pct);

    let seqBadge = '';
    if (state.selectedGroup?.type === 'series') {
      const match = (item.seriesList || []).find((s) => s.name === state.selectedGroup.name);
      if (match?.sequence) {
        seqBadge = `<span class="seq-badge">#${escapeHtml(match.sequence)}</span>`;
      }
    }

    card.innerHTML = `
      <div class="cover-wrap">
        <img src="/api/abs/cover/${encodeURIComponent(item.id)}" alt="${escapeHtml(item.title)}" loading="lazy" onerror="this.style.display='none'; this.insertAdjacentHTML('afterend', '<div class=cover-placeholder><strong>${escapeHtml(item.title.slice(0, 36))}</strong></div>');" />
        ${statusBadge}
        ${relistenBadge}
        ${seqBadge}
        ${
          isFinished || isInProgress
            ? `<div class="progress-strip"><div class="progress-fill ${isFinished ? 'finished' : ''}" style="width:${barWidth}%;"></div></div>`
            : ''
        }
      </div>
      <div class="book-body">
        <div class="book-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</div>
        <div class="book-author" title="${escapeHtml(item.author)}">${escapeHtml(item.author)}</div>
        <div class="book-meta-row">
          <span>${formatDuration(item.duration)}</span>
          <span class="household-avg-chip" title="Community average rating">
            ${
              item.household?.ratingCount > 0
                ? `Avg <strong>★ ${formatRatingNumber(item.household.avgRating)}</strong> (${item.household.ratingCount})`
                : 'No community avg'
            }
          </span>
        </div>

        <div class="card-rating-block">
          <div class="rating-row">
            <span class="rating-label">My rating</span>
            <div class="card-star-slot"></div>
          </div>
          <div class="card-actions">
            <button
              type="button"
              class="btn btn-sm card-icon-btn quick-play-btn ${getPlayerState().active && getPlayerState().itemId === item.id ? 'btn-primary' : ''}"
              data-item-id="${escapeHtml(item.id)}"
              title="${getPlayerState().active && getPlayerState().itemId === item.id && getPlayerState().playing ? 'Pause playback' : 'Play audiobook'}"
              aria-label="${getPlayerState().active && getPlayerState().itemId === item.id && getPlayerState().playing ? 'Pause playback' : 'Play audiobook'}"
            >${getPlayerState().active && getPlayerState().itemId === item.id && getPlayerState().playing ? '❚❚' : '▶'}</button>
            <button
              type="button"
              class="btn btn-sm card-icon-btn ${isFinished ? 'btn-green' : ''} quick-finish-btn"
              title="${isFinished ? 'Finished in ABS (click to mark unfinished)' : 'Mark finished in ABS'}"
              aria-label="${isFinished ? 'Finished in ABS' : 'Mark finished in ABS'}"
            >✓</button>
            <button
              type="button"
              class="btn btn-sm card-icon-btn open-details-btn"
              title="Notes &amp; book details"
              aria-label="Notes and book details"
            >✎</button>
          </div>
        </div>
      </div>
    `;

    // Attach configurable Quick Open button (↗) next to Notes
    const quickOpenBtn = createQuickOpenButton(item, {
      absPublicUrl: state.absPublicUrl,
      externalLinks: externalLinksPref,
      label: '↗',
      className: 'btn btn-sm card-icon-btn'
    });
    if (quickOpenBtn) {
      card.querySelector('.card-actions').appendChild(quickOpenBtn);
    }

    const openDetails = () =>
      openBookDetails(item.id, () => loadLibraryItems(state.activeLibraryId, { silent: true }));

    card.querySelector('.cover-wrap').addEventListener('click', openDetails);
    card.querySelector('.book-title').addEventListener('click', openDetails);
    card.querySelector('.open-details-btn').addEventListener('click', openDetails);
    card.querySelector('.quick-play-btn').addEventListener('click', (ev) => {
      ev.stopPropagation();
      playBook(item.id);
    });

    // Quick inline half-star rating directly on the card
    const starPicker = createStarPicker({
      value: item.myRating?.rating ?? null,
      size: 19,
      interactive: true,
      showValue: true,
      allowClear: true,
      onChange: async (nextVal) => {
        try {
          const resp = await apiFetch(`/api/items/${encodeURIComponent(item.id)}/rating`, {
            method: 'PUT',
            body: { rating: nextVal }
          });
          item.myRating = resp.myRating;
          item.household = { ...item.household, ...resp.household };
          showToast(
            nextVal !== null
              ? `Rated "${item.title}" ${formatRatingNumber(nextVal)} ★`
              : `Cleared rating for "${item.title}"`,
            'success'
          );
          paintLibraryContent();
        } catch (err) {
          showToast(err.message, 'error');
          starPicker.setValue(item.myRating?.rating ?? null);
        }
      }
    });
    card.querySelector('.card-star-slot').appendChild(starPicker);

    // Quick finished toggle
    card.querySelector('.quick-finish-btn').addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const nextFinished = !isFinished;
        const resp = await apiFetch(`/api/items/${encodeURIComponent(item.id)}/progress`, {
          method: 'POST',
          body: { isFinished: nextFinished, logListen: nextFinished }
        });
        item.progress = resp.progress;
        item.myListens = {
          listenCount: resp.myListens.length,
          lastFinishedAt: resp.myListens[0]?.finished_at || null
        };
        showToast(
          nextFinished ? `Marked "${item.title}" finished in ABS` : `Marked "${item.title}" unfinished in ABS`,
          'success'
        );
        paintLibraryContent();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });

    grid.appendChild(card);
  }

  container.innerHTML = '';
  container.appendChild(grid);
}

function formatClockCompact(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

function renderActivityView(root) {
  const companionItems = (state.activityEvents || []).map((e) => ({
    ...e,
    origin: 'companion',
    event_at: Number(e.event_at || 0)
  }));

  const absSessions =
    state.absHistory?.enabled && Array.isArray(state.absHistory.sessions)
      ? state.absHistory.sessions.map((s) => ({
          origin: 'audiobookshelf',
          kind: 'abs_session',
          item_id: s.itemId,
          title: s.title,
          author: s.author,
          username: state.user?.username || 'You',
          event_at: Number(s.updatedAt || s.startedAt || 0),
          timeListening: s.timeListening,
          startTime: s.startTime,
          currentTime: s.currentTime,
          duration: s.duration,
          deviceLabel: s.deviceLabel || s.clientName || 'Audiobookshelf'
        }))
      : [];

  const merged = [
    ...(state.activitySource === 'audiobookshelf' ? [] : companionItems),
    ...(state.activitySource === 'companion' ? [] : absSessions)
  ].sort((a, b) => (b.event_at || 0) - (a.event_at || 0));

  root.innerHTML = `
    <div class="page-pad">
      <div class="section-header-bar">
        <div>
          <h2 style="margin:0; font-size:1.25rem;">Listen Log &amp; Reviews</h2>
          <div class="muted">Compare Companion ratings/finishes alongside live Audiobookshelf playback sessions</div>
        </div>
        <div class="sub-toolbar-group" style="flex-wrap:wrap; gap:8px;">
          <div class="filter-pills">
            <button type="button" class="pill ${state.activitySource === 'all' ? 'active' : ''}" data-source="all">All Sources</button>
            <button type="button" class="pill ${state.activitySource === 'companion' ? 'active' : ''}" data-source="companion">Companion (${companionItems.length})</button>
            <button type="button" class="pill ${state.activitySource === 'audiobookshelf' ? 'active' : ''}" data-source="audiobookshelf">Audiobookshelf (${absSessions.length})</button>
          </div>
          <div class="filter-pills">
            <button type="button" class="pill ${state.activityScope === 'all' ? 'active' : ''}" data-scope="all">Everyone</button>
            <button type="button" class="pill ${state.activityScope === 'me' ? 'active' : ''}" data-scope="me">Just Me</button>
          </div>
        </div>
      </div>

      ${
        state.absHistory && state.absHistory.enabled === false
          ? `<div class="muted" style="margin-bottom:10px; font-size:0.84rem;">Audiobookshelf listening history is turned off in <strong>Settings → Audiobookshelf API Connection</strong>.</div>`
          : ''
      }

      ${
        merged.length === 0
          ? `<div class="empty-state">No activity found for the selected source/filter yet.</div>`
          : `<div class="activity-list">
              ${merged
                .map(
                  (e) => `
                <div class="activity-card" data-item-id="${escapeHtml(e.item_id)}">
                  <img class="activity-thumb" src="/api/abs/cover/${encodeURIComponent(e.item_id)}" alt="" onerror="this.style.visibility='hidden';" />
                  <div class="activity-content">
                    <div class="activity-header">
                      <div>
                        <strong>${escapeHtml(e.username)}</strong>
                        ${
                          e.kind === 'rating'
                            ? `rated <strong>${escapeHtml(e.title || e.item_id)}</strong>`
                            : e.kind === 'abs_session'
                              ? `listened to <strong>${escapeHtml(e.title || e.item_id)}</strong>`
                              : `finished <strong>${escapeHtml(e.title || e.item_id)}</strong>`
                        }
                        ${e.author ? `<span class="muted">by ${escapeHtml(e.author)}</span>` : ''}
                      </div>
                      <span class="muted">${formatDate(e.event_at)}</span>
                    </div>
                    <div style="margin-top:5px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                      ${
                        e.origin === 'audiobookshelf'
                          ? `<span class="source-badge source-badge-abs">Audiobookshelf</span>`
                          : `<span class="source-badge source-badge-companion">Companion</span>`
                      }
                      ${
                        e.kind === 'rating' && e.rating !== null
                          ? `<span style="color:var(--gold); font-weight:700;">★ ${formatRatingNumber(e.rating)} / 5.0</span>`
                          : e.kind === 'listen'
                            ? `<span style="color:var(--green-bright); font-weight:600;">✓ Completed (${formatDuration(e.duration)})</span>`
                            : e.kind === 'abs_session'
                              ? `<span style="color:var(--text); font-weight:600;">🎧 ${formatDuration(e.timeListening)} listened</span>
                                 <span class="muted">${formatClockCompact(e.startTime)} → ${formatClockCompact(e.currentTime)}</span>
                                 <span class="tag-chip">${escapeHtml(e.deviceLabel)}</span>`
                              : ''
                      }
                      ${e.is_private ? `<span class="tag-chip">Private note</span>` : ''}
                    </div>
                    ${e.text ? `<div class="activity-quote">${escapeHtml(e.text)}</div>` : ''}
                  </div>
                </div>`
                )
                .join('')}
            </div>`
      }
    </div>
  `;

  root.querySelectorAll('.pill[data-source]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activitySource = btn.dataset.source;
      renderActivityView(root);
    });
  });

  root.querySelector('#open-year-review-btn')?.addEventListener('click', () => {
    const yr = state.statsYear !== 'all' ? Number(state.statsYear) : new Date().getFullYear();
    loadYearReview(yr);
  });

  root.querySelectorAll('.pill[data-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activityScope = btn.dataset.scope;
      loadActivity();
    });
  });

  root.querySelectorAll('.activity-card').forEach((card) => {
    card.addEventListener('click', () => {
      openBookDetails(card.dataset.itemId, () => loadActivity());
    });
  });
}

function renderStatsView(root) {
  const s = state.statsData;
  if (!s) {
    root.innerHTML = `<div class="page-pad"><div class="empty-state">Unable to load statistics.</div></div>`;
    return;
  }

  const maxRatingBin = Math.max(1, ...s.ratingDistribution.map((b) => b.count));
  const maxMonthCount = Math.max(1, ...s.monthlyFinishes.map((m) => m.count));

  root.innerHTML = `
    <div class="page-pad">
      <div class="section-header-bar">
        <div>
          <h2 style="margin:0; font-size:1.25rem;">Listening &amp; Rating Stats</h2>
          <div class="muted">Track your finished books, hours listened, re-listens, and top-rated favorites</div>
        </div>
        <div class="sub-toolbar-group" style="flex-wrap:wrap; gap:8px;">
          <button type="button" id="open-year-review-btn" class="btn btn-sm btn-primary">✨ Year in Review</button>
          <div class="filter-pills">
            <button type="button" class="pill ${state.statsScope === 'me' ? 'active' : ''}" data-scope="me">My Stats</button>
            <button type="button" class="pill ${state.statsScope === 'household' ? 'active' : ''}" data-scope="household">Everyone</button>
          </div>
          <select id="stats-year-select" class="select toolbar-select" style="min-width:120px;">
            <option value="all" ${state.statsYear === 'all' ? 'selected' : ''}>All Time</option>
            ${s.availableYears
              .map(
                (y) => `<option value="${y}" ${String(state.statsYear) === String(y) ? 'selected' : ''}>${y}</option>`
              )
              .join('')}
          </select>
        </div>
      </div>

      <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
        <span class="source-badge source-badge-companion">Companion</span>
        <span class="muted" style="font-size:0.84rem;">Finished-book &amp; rating totals tracked in ABS Companion</span>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Books Finished</div>
          <div class="kpi-value">${s.totals.uniqueBooksFinished}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Listens</div>
          <div class="kpi-value">${s.totals.totalListens}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Listening Hours</div>
          <div class="kpi-value">${s.totals.totalHours}h</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Average Rating</div>
          <div class="kpi-value gold">${s.totals.avgRating !== null ? `★ ${formatRatingNumber(s.totals.avgRating)}` : '—'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Books Rated</div>
          <div class="kpi-value">${s.totals.ratedCount}</div>
        </div>
      </div>

      ${
        state.absHistory?.enabled && state.absHistory?.stats
          ? (() => {
              const ah = state.absHistory.stats;
              const absHours = Math.round((Number(ah.totalTime || 0) / 3600) * 10) / 10;
              const todayMin = Math.round(Number(ah.today || 0) / 60);
              const activeDays = Object.keys(ah.days || {}).length;
              const dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
              const maxDay = Math.max(1, ...dayOrder.map((d) => Number(ah.dayOfWeek?.[d] || 0)));
              return `
        <div class="panel-card" style="margin-bottom:16px;">
          <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
            <div style="display:flex; align-items:center; gap:8px;">
              <h3 style="margin:0;">Audiobookshelf Listening Stats</h3>
              <span class="source-badge source-badge-abs">Audiobookshelf API</span>
            </div>
            <span class="muted" style="font-size:0.82rem;">Pulled live from your ABS account (all apps &amp; devices)</span>
          </div>
          <div class="kpi-grid" style="margin-bottom:14px;">
            <div class="kpi-card">
              <div class="kpi-label">ABS Total Hours</div>
              <div class="kpi-value">${absHours}h</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Listened Today</div>
              <div class="kpi-value">${todayMin}m</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Active Days</div>
              <div class="kpi-value">${activeDays}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">ABS Sessions</div>
              <div class="kpi-value">${state.absHistory.totalSessions || 0}</div>
            </div>
          </div>
          <div class="bar-chart">
            ${dayOrder
              .map((day) => {
                const sec = Number(ah.dayOfWeek?.[day] || 0);
                const hrs = Math.round((sec / 3600) * 10) / 10;
                const pct = Math.round((sec / maxDay) * 100);
                return `
              <div class="bar-row">
                <span class="bar-label">${day.slice(0, 3)}</span>
                <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:var(--green);"></div></div>
                <span class="bar-val">${hrs}h</span>
              </div>`;
              })
              .join('')}
          </div>
        </div>`;
            })()
          : ''
      }

      <div class="stats-two-col">
        <div class="panel-card">
          <h3>Rating Distribution</h3>
          <div class="bar-chart">
            ${[...s.ratingDistribution]
              .reverse()
              .map(
                (b) => `
              <div class="bar-row">
                <span>★ ${formatRatingNumber(b.score)}</span>
                <div class="bar-track"><div class="bar-fill" style="width:${(b.count / maxRatingBin) * 100}%;"></div></div>
                <span style="text-align:right; color:var(--text-muted);">${b.count}</span>
              </div>`
              )
              .join('')}
          </div>
        </div>

        <div class="panel-card">
          <h3>Finished per Month (${s.chartYear})</h3>
          <div class="bar-chart">
            ${s.monthlyFinishes
              .map(
                (m) => `
              <div class="bar-row">
                <span>${MONTH_NAMES[m.month - 1]}</span>
                <div class="bar-track"><div class="bar-fill green" style="width:${(m.count / maxMonthCount) * 100}%;"></div></div>
                <span style="text-align:right; color:var(--text-muted);" title="${m.hours} hours">${m.count}</span>
              </div>`
              )
              .join('')}
          </div>
        </div>
      </div>

      <div class="stats-two-col">
        <div class="panel-card">
          <h3>Top Rated Audiobooks</h3>
          ${
            s.topRated.length === 0
              ? `<p class="muted">Rate some audiobooks to see your favorites here.</p>`
              : s.topRated
                  .map(
                    (b) => `
                <div class="list-row stat-book-row" data-item-id="${escapeHtml(b.itemId)}">
                  <div>
                    <div style="font-weight:600;">${escapeHtml(b.title)}</div>
                    <div class="muted" style="font-size:0.8rem;">${escapeHtml(b.author)}</div>
                  </div>
                  <div style="color:var(--gold); font-weight:700; white-space:nowrap;">
                    ★ ${formatRatingNumber(b.rating)}${b.count > 1 ? ` (${b.count})` : ''}
                  </div>
                </div>`
                  )
                  .join('')
          }
        </div>

        <div class="panel-card">
          <h3>${state.statsScope === 'household' ? 'Community Members' : 'Most Re-Listened Books'}</h3>
          ${
            state.statsScope === 'household'
              ? s.members.length === 0
                ? `<p class="muted">No community activity recorded for this period yet.</p>`
                : s.members
                    .map(
                      (m) => `
                  <div class="list-row" style="cursor:default;">
                    <div>
                      <div style="font-weight:600;">${escapeHtml(m.username)}</div>
                      <div class="muted" style="font-size:0.8rem;">${m.listens} listen${m.listens === 1 ? '' : 's'} &bull; ${m.hours}h</div>
                    </div>
                    <div style="color:var(--gold); font-weight:600;">
                      ${m.avgRating !== null ? `★ ${formatRatingNumber(m.avgRating)} (${m.ratingsCount})` : `${m.ratingsCount} rated`}
                    </div>
                  </div>`
                    )
                    .join('')
              : s.mostListened.length === 0
                ? `<p class="muted">Books you listen to 2+ times will appear here.</p>`
                : s.mostListened
                    .map(
                      (b) => `
                  <div class="list-row stat-book-row" data-item-id="${escapeHtml(b.itemId)}">
                    <div>
                      <div style="font-weight:600;">${escapeHtml(b.title)}</div>
                      <div class="muted" style="font-size:0.8rem;">${escapeHtml(b.author)}</div>
                    </div>
                    <div style="color:var(--green-bright); font-weight:700;">${b.count}× listens</div>
                  </div>`
                    )
                    .join('')
          }
        </div>
      </div>
    </div>
  `;

  root.querySelector('#open-year-review-btn')?.addEventListener('click', () => {
    const yr = state.statsYear !== 'all' ? Number(state.statsYear) : new Date().getFullYear();
    loadYearReview(yr);
  });

  root.querySelectorAll('.pill[data-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statsScope = btn.dataset.scope;
      loadStats();
    });
  });

  root.querySelector('#stats-year-select').addEventListener('change', (ev) => {
    state.statsYear = ev.target.value;
    loadStats();
  });

  root.querySelectorAll('.stat-book-row').forEach((row) => {
    row.addEventListener('click', () => {
      openBookDetails(row.dataset.itemId, () => loadStats());
    });
  });
}

function renderSettingsView(root) {
  const s = state.settingsData;
  if (!s) {
    root.innerHTML = `<div class="page-pad"><div class="empty-state">Unable to load settings.</div></div>`;
    return;
  }

  const ext = s.externalLinks || { abs: true, audible: true, goodreads: true };

  const modes = [
    {
      value: 'off',
      title: 'Off (Recommended default)',
      desc: 'Keep ratings purely inside ABS Companion without modifying any tags in Audiobookshelf.'
    },
    {
      value: 'simple',
      title: 'Simple tags (e.g. 5-stars, 4.5-stars)',
      desc: 'Writes your star rating directly as a tag on the book in Audiobookshelf so you can filter by stars in the native ABS app.'
    },
    {
      value: 'per_user',
      title: `Per-user tags (e.g. ${state.user.username.toLowerCase()}:5-stars)`,
      desc: 'Best for multi-user servers — each person gets their own prefixed star tag without overwriting others.'
    },
    {
      value: 'average',
      title: 'Community average tags (e.g. avg-4.5-stars)',
      desc: 'Writes the rounded community average rating as a single tag on each rated book.'
    }
  ];

  root.innerHTML = `
    <div class="page-pad">
      <div class="section-header-bar">
        <div>
          <h2 style="margin:0; font-size:1.25rem;">Settings</h2>
          <div class="muted">Configure quick-open links, backup/share exports, ABS tag syncing, and server connection</div>
        </div>
      </div>

      <div class="settings-grid">
        <div class="panel-card">
          <h3>Quick Open Menu (↗)</h3>
          <p class="muted" style="margin-top:0;">
            Choose which sites appear when you click the <strong>↗</strong> button next to Notes on a book.
            If only one site is enabled, clicking <strong>↗</strong> launches it directly without a menu.
          </p>

          <div id="external-links-list">
            ${EXTERNAL_LINK_DEFS.map(
              (def) => `
              <label class="radio-option ${ext[def.key] ? 'selected' : ''}">
                <input type="checkbox" class="ext-link-toggle" data-key="${def.key}" ${ext[def.key] ? 'checked' : ''} />
                <div>
                  <div style="font-weight:600; display:flex; align-items:center; gap:7px;">
                    <span class="quick-open-icon">${def.icon}</span>
                    <span>${escapeHtml(def.label)}</span>
                  </div>
                  <div class="muted" style="font-size:0.82rem; margin-top:2px;">${escapeHtml(def.desc)}</div>
                </div>
              </label>`
            ).join('')}
          </div>

          <div style="margin-top:14px;">
            <button type="button" id="save-ext-links-btn" class="btn btn-primary">Save Quick Open Links</button>
          </div>
        </div>

        <div class="panel-card">
          <h3>Sync Ratings Back to Audiobookshelf Tags</h3>
          <p class="muted" style="margin-top:0;">
            When enabled, saving a star rating here automatically updates the book's tags in Audiobookshelf while preserving all of your existing non-rating tags.
          </p>

          ${
            !s.canUpdateAbs
              ? `<div class="error-banner">Your Audiobookshelf account (<strong>${escapeHtml(state.user.username)}</strong>) does not have item update permissions in ABS, so tag syncing is disabled for this account.</div>`
              : ''
          }

          <div id="tag-mode-list">
            ${modes
              .map(
                (m) => `
              <label class="radio-option ${s.tagSyncMode === m.value ? 'selected' : ''}">
                <input type="radio" name="tagSyncMode" value="${m.value}" ${s.tagSyncMode === m.value ? 'checked' : ''} ${!s.canUpdateAbs && m.value !== 'off' ? 'disabled' : ''} />
                <div>
                  <div style="font-weight:600;">${escapeHtml(m.title)}</div>
                  <div class="muted" style="font-size:0.82rem;">${escapeHtml(m.desc)}</div>
                </div>
              </label>`
              )
              .join('')}
          </div>

          <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:14px;">
            <button type="button" id="save-tag-mode-btn" class="btn btn-primary">Save Tag Sync Setting</button>
            <button type="button" id="backfill-tags-btn" class="btn" ${!s.canUpdateAbs || s.tagSyncMode === 'off' ? 'disabled' : ''}>
              Sync All Existing Ratings Now
            </button>
          </div>
          <div id="backfill-result" class="muted" style="margin-top:10px;"></div>
        </div>

        <div class="panel-card">
          <h3>Audiobookshelf API Connection</h3>
          <p class="muted" style="margin-top:0;">
            Pull your listening sessions and listening stats directly from Audiobookshelf so you can view both
            <strong>Companion</strong> and <strong>Audiobookshelf</strong> history side-by-side (clearly labeled by source).
          </p>

          <label class="checkbox-label" style="margin-bottom:12px;">
            <input type="checkbox" id="abs-history-enabled-chk" ${s.absHistoryEnabled !== false ? 'checked' : ''} />
            Enable Audiobookshelf listening history &amp; stats pull
          </label>

          <div class="form-group">
            <label for="abs-api-token-input">
              Audiobookshelf API Token <span class="muted">(optional — leave blank to use your signed-in session token)</span>
            </label>
            <input
              id="abs-api-token-input"
              class="input"
              type="password"
              placeholder="${s.hasCustomAbsApiToken ? 'Custom API token saved (enter new token to replace)' : 'Paste ABS API Key from ABS Settings → Users (optional)'}"
            />
            <div class="muted" style="margin-top:5px; font-size:0.8rem;">
              Currently using: <strong>${s.hasCustomAbsApiToken ? 'Saved custom ABS API token' : 'Active ABS login session token'}</strong>
            </div>
          </div>

          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
            <button type="button" id="save-abs-api-btn" class="btn btn-primary btn-sm">Save API Settings</button>
            <button type="button" id="test-abs-api-btn" class="btn btn-sm">Test ABS API</button>
            ${
              s.hasCustomAbsApiToken
                ? `<button type="button" id="clear-abs-api-token-btn" class="btn btn-sm btn-danger">Clear Custom Token</button>`
                : ''
            }
          </div>
          <div id="abs-api-status" class="muted" style="margin-top:8px; font-size:0.84rem;"></div>
        </div>

        <div class="panel-card">
          <h3>Backup, Export &amp; Share</h3>

          <div class="form-group">
            <label>App Settings (Quick Open, Tag Sync, Playback Speed)</label>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;">
              <button type="button" id="export-settings-btn" class="btn btn-sm">⬇ Export Settings (.json)</button>
              <button type="button" id="import-settings-btn" class="btn btn-sm">⬆ Import Settings (.json)</button>
              <input type="file" id="import-settings-file" accept=".json,application/json" class="hidden" />
            </div>
            <div id="settings-transfer-status" class="muted" style="margin-top:6px; font-size:0.82rem;"></div>
          </div>

          <div class="form-group" style="margin-top:14px; padding-top:14px; border-top:1px solid var(--border);">
            <label>Export Ratings &amp; Notes</label>
            <p class="muted" style="margin:4px 0 8px; font-size:0.82rem;">
              Export your ratings and written notes as JSON for backup or to share with friends on another ABS Companion server.
            </p>
            <label class="checkbox-label" style="margin-bottom:8px;">
              <input type="checkbox" id="export-label-toggle" checked />
              Label exported notes as mine (so others see who wrote them)
            </label>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:8px;">
              <input
                type="text"
                id="export-author-label"
                class="input"
                style="max-width:240px;"
                value="${escapeHtml(state.user.username)}"
                placeholder="Your display name"
              />
              <label class="checkbox-label">
                <input type="checkbox" id="export-include-private" />
                Include private notes
              </label>
            </div>
            <button type="button" id="export-ratings-btn" class="btn btn-sm btn-primary">⬇ Export Ratings &amp; Notes (.json)</button>
          </div>

          <div class="form-group" style="margin-top:14px; padding-top:14px; border-top:1px solid var(--border);">
            <label>Import Ratings &amp; Notes</label>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-top:6px;">
              <select id="import-ratings-mode" class="select" style="max-width:300px;">
                <option value="shared">Import as shared notes (labeled by author)</option>
                <option value="self">Restore into my own ratings &amp; notes</option>
              </select>
              <input
                type="text"
                id="import-shared-label"
                class="input"
                style="max-width:200px;"
                placeholder="Label override (optional)"
              />
            </div>
            <div style="margin-top:8px;">
              <button type="button" id="import-ratings-btn" class="btn btn-sm">⬆ Import Ratings &amp; Notes (.json)</button>
              <input type="file" id="import-ratings-file" accept=".json,application/json" class="hidden" />
            </div>
            <div id="ratings-transfer-status" class="muted" style="margin-top:6px; font-size:0.82rem;"></div>
          </div>
        </div>

        <div class="panel-card">
          <h3>Connection &amp; Users</h3>
          <div class="form-group">
            <label>Audiobookshelf Web Interface</label>
            <div>
              <a href="${escapeHtml(s.absPublicUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.absPublicUrl)} ↗</a>
            </div>
          </div>

          ${
            s.canEditServer
              ? `
            <div class="form-group" style="margin-top:12px; padding-top:12px; border-top:1px solid var(--border);">
              <label for="settings-abs-url">Audiobookshelf Server URL</label>
              <input id="settings-abs-url" class="input" type="text" value="${escapeHtml(s.absUrl || '')}" placeholder="http://192.168.1.50:13378" />
            </div>
            <div class="form-group">
              <label for="settings-public-url">Public / Browser URL <span class="muted">(optional)</span></label>
              <input id="settings-public-url" class="input" type="text" value="${escapeHtml(s.absPublicUrl === s.absUrl ? '' : s.absPublicUrl || '')}" placeholder="Same as Server URL" />
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
              <button type="button" id="settings-test-server-btn" class="btn btn-sm">Test Connection</button>
              <button type="button" id="settings-save-server-btn" class="btn btn-sm btn-primary">Update Server URL</button>
            </div>
            <div id="settings-server-status" class="muted" style="margin-bottom:12px; font-size:0.82rem;"></div>
          `
              : s.configSource === 'env'
                ? `<div class="muted" style="font-size:0.82rem; margin-bottom:12px;">Server URL is managed via Docker environment variable (<code>ABS_URL</code>).</div>`
                : ''
          }

          <div class="form-group">
            <label>Accounts &amp; Shared Note Authors (${s.householdUsers.length})</label>
            <div class="tag-list">
              ${s.householdUsers
                .map(
                  (u) =>
                    `<span class="tag-chip">${escapeHtml(u.username)} (${escapeHtml(u.userType || 'user')})</span>`
                )
                .join('')}
            </div>
            <p class="muted" style="margin-top:8px;">
              Anyone with an account on your Audiobookshelf server can sign in here with their own ABS credentials to track their listens and ratings.
            </p>
          </div>
        </div>
      </div>
    </div>
  `;

  root.querySelectorAll('.ext-link-toggle').forEach((chk) => {
    chk.addEventListener('change', () => {
      chk.closest('.radio-option')?.classList.toggle('selected', chk.checked);
    });
  });

  root.querySelector('#save-ext-links-btn').addEventListener('click', async () => {
    const nextLinks = { abs: false, audible: false, goodreads: false };
    root.querySelectorAll('.ext-link-toggle').forEach((chk) => {
      nextLinks[chk.dataset.key] = chk.checked;
    });
    try {
      const resp = await apiFetch('/api/settings', {
        method: 'PATCH',
        body: { externalLinks: nextLinks }
      });
      state.settingsData.externalLinks = resp.externalLinks;
      if (state.user) state.user.externalLinks = resp.externalLinks;
      showToast('Quick Open link preferences saved', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  root.querySelectorAll('input[name="tagSyncMode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      root.querySelectorAll('#tag-mode-list .radio-option').forEach((el) => el.classList.remove('selected'));
      radio.closest('.radio-option')?.classList.add('selected');
    });
  });

  root.querySelector('#save-tag-mode-btn').addEventListener('click', async () => {
    const selected = root.querySelector('input[name="tagSyncMode"]:checked')?.value || 'off';
    try {
      const resp = await apiFetch('/api/settings', {
        method: 'PATCH',
        body: { tagSyncMode: selected }
      });
      state.settingsData.tagSyncMode = resp.tagSyncMode;
      showToast(`Tag sync set to "${resp.tagSyncMode}"`, 'success');
      renderSettingsView(root);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  root.querySelector('#backfill-tags-btn').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const out = root.querySelector('#backfill-result');
    btn.disabled = true;
    btn.textContent = 'Syncing tags…';
    try {
      const resp = await apiFetch('/api/settings/sync-tags', { method: 'POST' });
      out.textContent = `Done: updated ${resp.updated} book(s), ${resp.unchanged} unchanged, ${resp.failed} failed.`;
      showToast(`Synced tags for ${resp.updated} book(s)`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sync All Existing Ratings Now';
    }
  });

  if (s.canEditServer) {
    const absUrlInput = root.querySelector('#settings-abs-url');
    const pubUrlInput = root.querySelector('#settings-public-url');
    const statusEl = root.querySelector('#settings-server-status');
    const testServerBtn = root.querySelector('#settings-test-server-btn');
    const saveServerBtn = root.querySelector('#settings-save-server-btn');

    testServerBtn?.addEventListener('click', async () => {
      testServerBtn.disabled = true;
      testServerBtn.textContent = 'Testing…';
      statusEl.textContent = '';
      try {
        const resp = await apiFetch('/api/setup/test', {
          method: 'POST',
          body: {
            absUrl: absUrlInput.value.trim(),
            absPublicUrl: pubUrlInput.value.trim()
          }
        });
        statusEl.style.color = 'var(--green-bright)';
        statusEl.textContent = `✓ Connected to ${resp.absUrl}`;
      } catch (err) {
        statusEl.style.color = 'var(--danger, #e57373)';
        statusEl.textContent = err.message;
      } finally {
        testServerBtn.disabled = false;
        testServerBtn.textContent = 'Test Connection';
      }
    });

    saveServerBtn?.addEventListener('click', async () => {
      saveServerBtn.disabled = true;
      saveServerBtn.textContent = 'Saving…';
      statusEl.textContent = '';
      try {
        const resp = await apiFetch('/api/settings/server', {
          method: 'PATCH',
          body: {
            absUrl: absUrlInput.value.trim(),
            absPublicUrl: pubUrlInput.value.trim()
          }
        });
        state.absPublicUrl = resp.absPublicUrl;
        state.settingsData.absUrl = resp.absUrl;
        state.settingsData.absPublicUrl = resp.absPublicUrl;
        showToast('Audiobookshelf server URL updated', 'success');
        renderSettingsView(root);
      } catch (err) {
        statusEl.style.color = 'var(--danger, #e57373)';
        statusEl.textContent = err.message;
        saveServerBtn.disabled = false;
        saveServerBtn.textContent = 'Update Server URL';
      }
    });
  }

  // Backup, Export & Share handlers
  function downloadJsonFile(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const settingsStatus = root.querySelector('#settings-transfer-status');
  const ratingsStatus = root.querySelector('#ratings-transfer-status');
  const labelToggle = root.querySelector('#export-label-toggle');
  const authorLabelInput = root.querySelector('#export-author-label');
  const importModeSelect = root.querySelector('#import-ratings-mode');
  const importLabelInput = root.querySelector('#import-shared-label');

  labelToggle?.addEventListener('change', () => {
    if (authorLabelInput) authorLabelInput.disabled = !labelToggle.checked;
  });

  importModeSelect?.addEventListener('change', () => {
    if (importLabelInput) {
      importLabelInput.style.display = importModeSelect.value === 'shared' ? '' : 'none';
    }
  });

  root.querySelector('#export-settings-btn')?.addEventListener('click', async () => {
    try {
      const data = await apiFetch('/api/settings/export');
      const savedSpeed = Number(localStorage.getItem('abs_companion_speed') || 1);
      data.settings.playbackSpeed = Number.isFinite(savedSpeed) ? savedSpeed : 1;
      const slug = (state.user?.username || 'user').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      downloadJsonFile(data, `abs-companion-settings-${slug}.json`);
      showToast('Settings exported', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  const importSettingsFile = root.querySelector('#import-settings-file');
  root.querySelector('#import-settings-btn')?.addEventListener('click', () => {
    importSettingsFile?.click();
  });
  importSettingsFile?.addEventListener('change', async () => {
    const file = importSettingsFile.files?.[0];
    importSettingsFile.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const resp = await apiFetch('/api/settings/import', { method: 'POST', body: parsed });
      const spd = Number(parsed?.settings?.playbackSpeed);
      if (Number.isFinite(spd) && spd >= 0.5 && spd <= 3) {
        localStorage.setItem('abs_companion_speed', String(spd));
      }
      state.settingsData.tagSyncMode = resp.tagSyncMode;
      state.settingsData.externalLinks = resp.externalLinks;
      if (state.user) state.user.externalLinks = resp.externalLinks;
      if (settingsStatus) {
        settingsStatus.textContent = resp.warnings?.length
          ? `Imported with note: ${resp.warnings.join(' ')}`
          : 'Settings imported successfully.';
      }
      showToast('Settings imported!', 'success');
      renderSettingsView(root);
    } catch (err) {
      showToast(`Import failed: ${err.message}`, 'error');
    }
  });

  root.querySelector('#export-ratings-btn')?.addEventListener('click', async () => {
    try {
      const includePrivate = Boolean(root.querySelector('#export-include-private')?.checked);
      const useLabel = Boolean(labelToggle?.checked);
      const label = useLabel ? (authorLabelInput?.value.trim() || state.user?.username || '') : '';
      const params = new URLSearchParams({
        includePrivate: includePrivate ? 'true' : 'false',
        label
      });
      const data = await apiFetch(`/api/export/ratings?${params.toString()}`);
      const slug = (label || state.user?.username || 'notes').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      downloadJsonFile(data, `abs-companion-ratings-${slug}.json`);
      if (ratingsStatus) {
        ratingsStatus.textContent = `Exported ${data.entries.length} book rating/note(s)${data.authorLabel ? ` labeled as "${data.authorLabel}"` : ''}.`;
      }
      showToast(`Exported ${data.entries.length} ratings & notes`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  const importRatingsFile = root.querySelector('#import-ratings-file');
  root.querySelector('#import-ratings-btn')?.addEventListener('click', () => {
    importRatingsFile?.click();
  });
  importRatingsFile?.addEventListener('change', async () => {
    const file = importRatingsFile.files?.[0];
    importRatingsFile.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const mode = importModeSelect?.value || 'shared';
      const sharedLabel = importLabelInput?.value.trim() || parsed?.authorLabel || '';
      const resp = await apiFetch('/api/import/ratings', {
        method: 'POST',
        body: { data: parsed, mode, sharedLabel }
      });
      if (ratingsStatus) {
        ratingsStatus.textContent = `Imported ${resp.imported} book(s) as "${resp.label}" (${resp.skipped} skipped, ${resp.unmatched} not found in library).`;
      }
      showToast(`Imported ${resp.imported} rating/note(s) from "${resp.label}"`, 'success');
      await loadSettings();
    } catch (err) {
      showToast(`Import failed: ${err.message}`, 'error');
    }
  });

  // Audiobookshelf API Connection handlers
  const absApiStatus = root.querySelector('#abs-api-status');
  const absHistChk = root.querySelector('#abs-history-enabled-chk');
  const absTokenInput = root.querySelector('#abs-api-token-input');

  root.querySelector('#save-abs-api-btn')?.addEventListener('click', async () => {
    const body = { absHistoryEnabled: Boolean(absHistChk?.checked) };
    const enteredToken = absTokenInput?.value.trim() || '';
    if (enteredToken) body.absApiToken = enteredToken;
    try {
      const resp = await apiFetch('/api/settings', { method: 'PATCH', body });
      state.settingsData.absHistoryEnabled = resp.absHistoryEnabled;
      state.settingsData.hasCustomAbsApiToken = resp.hasCustomAbsApiToken;
      showToast('Audiobookshelf API settings saved', 'success');
      renderSettingsView(root);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  root.querySelector('#clear-abs-api-token-btn')?.addEventListener('click', async () => {
    try {
      const resp = await apiFetch('/api/settings', {
        method: 'PATCH',
        body: { absApiToken: '' }
      });
      state.settingsData.hasCustomAbsApiToken = resp.hasCustomAbsApiToken;
      showToast('Cleared custom ABS API token (using login session token)', 'info');
      renderSettingsView(root);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  root.querySelector('#test-abs-api-btn')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Testing…';
    if (absApiStatus) absApiStatus.textContent = '';
    try {
      const enteredToken = absTokenInput?.value.trim() || '';
      const resp = await apiFetch('/api/settings/test-abs-api', {
        method: 'POST',
        body: enteredToken ? { absApiToken: enteredToken } : {}
      });
      if (absApiStatus) {
        absApiStatus.style.color = 'var(--green-bright)';
        absApiStatus.textContent = `✓ Connected (${resp.usingCustomToken ? 'custom API token' : 'session token'}): ${resp.totalSessions} sessions, ${resp.totalHours}h total, ${resp.todayMinutes}m today across ${resp.activeDays} active day(s).`;
      }
      showToast('Audiobookshelf API connection verified!', 'success');
    } catch (err) {
      if (absApiStatus) {
        absApiStatus.style.color = 'var(--red)';
        absApiStatus.textContent = `✗ ${err.message}`;
      }
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Test ABS API';
    }
  });
}

boot();
