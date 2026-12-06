import { apiFetch, escapeHtml, showToast } from './api.js';

const SPEEDS = [0.75, 1, 1.15, 1.25, 1.5, 1.75, 2];
const SYNC_INTERVAL_MS = 20000;

const audio = new Audio();
audio.preload = 'metadata';

const listeners = new Set();

const player = {
  active: false,
  loading: false,
  playing: false,
  sessionId: null,
  itemId: null,
  title: '',
  author: '',
  duration: 0,
  currentTime: 0,
  tracks: [],
  chapters: [],
  currentTrackIdx: 0,
  playbackRate: Number(localStorage.getItem('abs_companion_speed') || 1) || 1,
  sleepMode: null, // null | 'timer' | 'chapter'
  sleepEndsAt: null,
  sleepChapterEnd: null,
  openMenu: null, // null | 'chapters' | 'sleep'
  lastSyncAt: 0,
  accumulatedListened: 0,
  lastTickAt: null,
  syncTimer: null,
  sleepTickTimer: null,
  onOpenBook: null,
  onProgressSynced: null
};

function notify() {
  for (const fn of listeners) {
    try {
      fn(getPlayerState());
    } catch {
      // ignore subscriber errors
    }
  }
}

export function subscribePlayer(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getPlayerState() {
  return {
    active: player.active,
    loading: player.loading,
    playing: player.playing,
    itemId: player.itemId,
    title: player.title,
    currentTime: player.currentTime,
    duration: player.duration
  };
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(rem)}`;
  return `${mins}:${pad(rem)}`;
}

function getCurrentChapter() {
  if (!player.chapters.length) return null;
  const t = player.currentTime;
  for (let i = player.chapters.length - 1; i >= 0; i -= 1) {
    if (t >= player.chapters[i].start - 0.5) return player.chapters[i];
  }
  return player.chapters[0];
}

function findTrackForTime(globalTime) {
  if (!player.tracks.length) return { trackIdx: 0, localTime: 0 };
  const clamped = Math.max(0, Math.min(player.duration || globalTime, globalTime));
  for (let i = 0; i < player.tracks.length; i += 1) {
    const tr = player.tracks[i];
    const end = tr.startOffset + tr.duration;
    if (clamped < end || i === player.tracks.length - 1) {
      return { trackIdx: i, localTime: Math.max(0, clamped - tr.startOffset) };
    }
  }
  return { trackIdx: 0, localTime: 0 };
}

function computeGlobalTime() {
  const tr = player.tracks[player.currentTrackIdx];
  if (!tr) return player.currentTime;
  return Math.max(0, Math.min(player.duration || Infinity, tr.startOffset + (audio.currentTime || 0)));
}

function updateMediaSession() {
  if (!('mediaSession' in navigator) || !player.active) return;
  try {
    const chapter = getCurrentChapter();
    navigator.mediaSession.metadata = new MediaMetadata({
      title: chapter ? `${player.title} — ${chapter.title}` : player.title,
      artist: player.author || 'Audiobookshelf',
      album: 'ABS Companion',
      artwork: [
        { src: `/api/abs/cover/${encodeURIComponent(player.itemId)}`, sizes: '512x512', type: 'image/jpeg' }
      ]
    });
    navigator.mediaSession.playbackState = player.playing ? 'playing' : 'paused';
    if (typeof navigator.mediaSession.setPositionState === 'function' && player.duration > 0) {
      navigator.mediaSession.setPositionState({
        duration: player.duration,
        playbackRate: player.playbackRate,
        position: Math.min(player.duration, Math.max(0, player.currentTime))
      });
    }
  } catch {
    // Some browsers restrict MediaSession fields
  }
}

function bindMediaSessionHandlers() {
  if (!('mediaSession' in navigator)) return;
  const safeSet = (action, handler) => {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {
      // Unsupported action
    }
  };
  safeSet('play', () => resumePlayback());
  safeSet('pause', () => pausePlayback());
  safeSet('seekbackward', (d) => seekBy(-(d?.seekOffset || 15)));
  safeSet('seekforward', (d) => seekBy(d?.seekOffset || 30));
  safeSet('seekto', (d) => {
    if (typeof d?.seekTime === 'number') seekToGlobal(d.seekTime);
  });
}

async function syncProgress({ force = false, close = false } = {}) {
  if (!player.sessionId) return;
  const now = Date.now();
  if (player.playing && player.lastTickAt) {
    const deltaSec = Math.min(60, Math.max(0, (now - player.lastTickAt) / 1000));
    player.accumulatedListened += deltaSec;
    player.lastTickAt = now;
  }

  const timeListened = Math.round(player.accumulatedListened);
  if (!force && !close && timeListened < 3 && now - player.lastSyncAt < SYNC_INTERVAL_MS) {
    return;
  }

  player.accumulatedListened = 0;
  player.lastSyncAt = now;

  const endpoint = close
    ? `/api/playback/${encodeURIComponent(player.sessionId)}/close`
    : `/api/playback/${encodeURIComponent(player.sessionId)}/sync`;

  const body = {
    currentTime: player.currentTime,
    timeListened,
    duration: player.duration
  };

  try {
    await apiFetch(endpoint, { method: 'POST', body });
    if (player.onProgressSynced) {
      player.onProgressSynced({
        itemId: player.itemId,
        currentTime: player.currentTime,
        duration: player.duration
      });
    }
  } catch {
    // Non-fatal; will retry on next sync
  }
}

function clearTimers() {
  if (player.syncTimer) {
    clearInterval(player.syncTimer);
    player.syncTimer = null;
  }
  if (player.sleepTickTimer) {
    clearInterval(player.sleepTickTimer);
    player.sleepTickTimer = null;
  }
}

function clearSleepTimer() {
  player.sleepMode = null;
  player.sleepEndsAt = null;
  player.sleepChapterEnd = null;
  if (player.sleepTickTimer) {
    clearInterval(player.sleepTickTimer);
    player.sleepTickTimer = null;
  }
}

function setSleepTimer(mode, minutes = 0) {
  clearSleepTimer();
  if (mode === 'timer' && minutes > 0) {
    player.sleepMode = 'timer';
    player.sleepEndsAt = Date.now() + minutes * 60 * 1000;
    player.sleepTickTimer = setInterval(() => {
      if (player.sleepMode === 'timer' && player.sleepEndsAt && Date.now() >= player.sleepEndsAt) {
        clearSleepTimer();
        pausePlayback();
        showToast('Sleep timer ended — playback paused', 'info');
        renderPlayer();
      } else {
        updateLiveReadouts();
      }
    }, 1000);
    showToast(`Sleep timer set for ${minutes} min`, 'success');
  } else if (mode === 'chapter') {
    const ch = getCurrentChapter();
    if (ch && ch.end > player.currentTime + 1) {
      player.sleepMode = 'chapter';
      player.sleepChapterEnd = ch.end;
      showToast(`Sleep timer set for end of "${ch.title}"`, 'success');
    } else {
      showToast('No chapter boundary available for sleep timer', 'error');
    }
  }
  player.openMenu = null;
  renderPlayer();
}

function loadTrack(trackIdx, localTime = 0, autoplay = true) {
  const tr = player.tracks[trackIdx];
  if (!tr) return;
  player.currentTrackIdx = trackIdx;

  const targetSrc = new URL(tr.streamUrl, window.location.origin).href;
  const sameSrc = audio.src === targetSrc;

  const applySeekAndPlay = () => {
    try {
      audio.currentTime = Math.max(0, localTime);
    } catch {
      // ignore
    }
    audio.playbackRate = player.playbackRate;
    if (autoplay) {
      audio.play().catch((err) => {
        player.playing = false;
        showToast(`Tap Play to start audio (${err.message})`, 'info');
        renderPlayer();
      });
    }
  };

  if (sameSrc && audio.readyState >= 1) {
    applySeekAndPlay();
  } else {
    const onLoaded = () => {
      audio.removeEventListener('loadedmetadata', onLoaded);
      applySeekAndPlay();
    };
    audio.addEventListener('loadedmetadata', onLoaded);
    audio.src = tr.streamUrl;
    audio.load();
  }
}

export async function playBook(itemId) {
  if (!itemId) return;

  // Toggle play/pause if the same book is already loaded
  if (player.active && player.itemId === itemId && !player.loading) {
    if (player.playing) pausePlayback();
    else resumePlayback();
    return;
  }

  // Close previous session cleanly if switching books
  if (player.active && player.sessionId) {
    audio.pause();
    await syncProgress({ close: true });
    clearTimers();
    clearSleepTimer();
  }

  player.active = true;
  player.loading = true;
  player.playing = false;
  player.itemId = itemId;
  player.title = 'Loading audiobook…';
  player.author = '';
  player.openMenu = null;
  document.body.classList.add('has-audio-player');
  renderPlayer();
  notify();

  try {
    const data = await apiFetch(`/api/items/${encodeURIComponent(itemId)}/play`, {
      method: 'POST',
      body: {}
    });

    if (!data.tracks || data.tracks.length === 0) {
      throw new Error('Audiobookshelf returned no playable audio tracks for this book.');
    }

    player.sessionId = data.sessionId;
    player.itemId = data.libraryItemId || itemId;
    player.title = data.displayTitle || 'Untitled';
    player.author = data.displayAuthor || '';
    player.duration = Number(data.duration || 0);
    player.currentTime = Number(data.currentTime || 0);
    player.tracks = data.tracks;
    player.chapters = data.chapters || [];
    player.loading = false;
    player.accumulatedListened = 0;
    player.lastSyncAt = Date.now();

    const { trackIdx, localTime } = findTrackForTime(player.currentTime);
    loadTrack(trackIdx, localTime, true);

    player.syncTimer = setInterval(() => {
      if (player.playing) syncProgress();
    }, SYNC_INTERVAL_MS);

    renderPlayer();
    updateMediaSession();
    notify();
  } catch (err) {
    player.active = false;
    player.loading = false;
    player.sessionId = null;
    player.itemId = null;
    document.body.classList.remove('has-audio-player');
    renderPlayer();
    notify();
    showToast(`Could not start playback: ${err.message}`, 'error');
  }
}

export function pausePlayback() {
  audio.pause();
  player.playing = false;
  syncProgress({ force: true });
  renderPlayer();
  updateMediaSession();
  notify();
}

export function resumePlayback() {
  if (!player.active || player.loading) return;
  audio.playbackRate = player.playbackRate;
  audio.play().catch((err) => {
    showToast(`Playback failed: ${err.message}`, 'error');
  });
}

export function seekToGlobal(targetTime) {
  if (!player.active || !player.tracks.length) return;
  const clamped = Math.max(0, Math.min(player.duration || targetTime, targetTime));
  player.currentTime = clamped;
  const { trackIdx, localTime } = findTrackForTime(clamped);
  if (trackIdx === player.currentTrackIdx && audio.readyState >= 1) {
    audio.currentTime = localTime;
  } else {
    loadTrack(trackIdx, localTime, player.playing);
  }
  updateLiveReadouts();
  updateMediaSession();
  syncProgress({ force: true });
}

export function seekBy(deltaSec) {
  seekToGlobal(player.currentTime + deltaSec);
}

export async function stopPlayer() {
  if (!player.active) return;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  await syncProgress({ close: true });
  clearTimers();
  clearSleepTimer();
  player.active = false;
  player.loading = false;
  player.playing = false;
  player.sessionId = null;
  player.itemId = null;
  player.tracks = [];
  player.chapters = [];
  player.openMenu = null;
  document.body.classList.remove('has-audio-player');
  renderPlayer();
  notify();
}

function cycleSpeed() {
  const idx = SPEEDS.findIndex((s) => Math.abs(s - player.playbackRate) < 0.01);
  const next = SPEEDS[(idx + 1) % SPEEDS.length];
  player.playbackRate = next;
  audio.playbackRate = next;
  localStorage.setItem('abs_companion_speed', String(next));
  renderPlayer();
  updateMediaSession();
}

function updateLiveReadouts() {
  const root = document.getElementById('player-root');
  if (!root || !player.active) return;
  const range = root.querySelector('#player-scrubber');
  const curEl = root.querySelector('#player-time-cur');
  const remEl = root.querySelector('#player-time-rem');
  const chEl = root.querySelector('#player-chapter-label');
  const sleepBadge = root.querySelector('#player-sleep-badge');

  if (range && !range.dataset.dragging) {
    range.value = String(Math.floor(player.currentTime));
  }
  if (curEl) curEl.textContent = formatClock(player.currentTime);
  if (remEl) remEl.textContent = `-${formatClock(Math.max(0, player.duration - player.currentTime))}`;
  if (chEl) {
    const ch = getCurrentChapter();
    chEl.textContent = ch ? ch.title : player.author;
  }
  if (sleepBadge) {
    if (player.sleepMode === 'timer' && player.sleepEndsAt) {
      const rem = Math.max(0, Math.ceil((player.sleepEndsAt - Date.now()) / 60000));
      sleepBadge.textContent = `${rem}m`;
      sleepBadge.classList.remove('hidden');
    } else if (player.sleepMode === 'chapter') {
      sleepBadge.textContent = 'Ch';
      sleepBadge.classList.remove('hidden');
    } else {
      sleepBadge.classList.add('hidden');
    }
  }
}

function renderPlayer() {
  const root = document.getElementById('player-root');
  if (!root) return;
  if (!player.active) {
    root.innerHTML = '';
    return;
  }

  const chapter = getCurrentChapter();
  const speedLabel = `${player.playbackRate % 1 === 0 ? player.playbackRate.toFixed(0) : player.playbackRate}×`;
  const hasChapters = player.chapters.length > 0;

  let sleepBadgeText = '';
  if (player.sleepMode === 'timer' && player.sleepEndsAt) {
    sleepBadgeText = `${Math.max(1, Math.ceil((player.sleepEndsAt - Date.now()) / 60000))}m`;
  } else if (player.sleepMode === 'chapter') {
    sleepBadgeText = 'Ch';
  }

  root.innerHTML = `
    <div class="audio-player-bar" role="region" aria-label="Audiobook Player">
      ${
        player.openMenu === 'chapters' && hasChapters
          ? `
        <div class="player-popover" id="player-chapters-popover">
          <div class="player-popover-header">
            <strong>Chapters (${player.chapters.length})</strong>
            <button type="button" class="btn btn-sm btn-ghost player-close-popover">&times;</button>
          </div>
          <div class="player-popover-list">
            ${player.chapters
              .map(
                (ch) => `
              <button type="button" class="player-popover-item ${chapter && chapter.id === ch.id ? 'active' : ''}" data-seek="${ch.start}">
                <span class="truncate">${escapeHtml(ch.title)}</span>
                <span class="muted">${formatClock(ch.start)}</span>
              </button>`
              )
              .join('')}
          </div>
        </div>`
          : ''
      }

      ${
        player.openMenu === 'sleep'
          ? `
        <div class="player-popover player-popover-sm" id="player-sleep-popover">
          <div class="player-popover-header">
            <strong>Sleep Timer</strong>
            <button type="button" class="btn btn-sm btn-ghost player-close-popover">&times;</button>
          </div>
          <div class="player-popover-list">
            <button type="button" class="player-popover-item ${!player.sleepMode ? 'active' : ''}" data-sleep="off">Off</button>
            <button type="button" class="player-popover-item" data-sleep="15">15 minutes</button>
            <button type="button" class="player-popover-item" data-sleep="30">30 minutes</button>
            <button type="button" class="player-popover-item" data-sleep="45">45 minutes</button>
            <button type="button" class="player-popover-item" data-sleep="60">60 minutes</button>
            ${
              hasChapters
                ? `<button type="button" class="player-popover-item ${player.sleepMode === 'chapter' ? 'active' : ''}" data-sleep="chapter">End of current chapter</button>`
                : ''
            }
          </div>
        </div>`
          : ''
      }

      <div class="player-scrubber-row">
        <span id="player-time-cur" class="player-time">${formatClock(player.currentTime)}</span>
        <input
          id="player-scrubber"
          class="player-scrubber"
          type="range"
          min="0"
          max="${Math.max(1, Math.floor(player.duration))}"
          value="${Math.floor(player.currentTime)}"
          ${player.loading ? 'disabled' : ''}
        />
        <span id="player-time-rem" class="player-time">-${formatClock(Math.max(0, player.duration - player.currentTime))}</span>
      </div>

      <div class="player-main-row">
        <div class="player-book-info" id="player-book-open" title="Open book details & rating">
          ${
            player.itemId
              ? `<img class="player-cover" src="/api/abs/cover/${encodeURIComponent(player.itemId)}" alt="" onerror="this.style.display='none';" />`
              : ''
          }
          <div class="player-meta">
            <div class="player-title">${escapeHtml(player.title)}</div>
            <div id="player-chapter-label" class="player-sub">${escapeHtml(chapter ? chapter.title : player.author)}</div>
          </div>
        </div>

        <div class="player-controls">
          <button type="button" id="player-back-btn" class="player-icon-btn" title="Back 15s" ${player.loading ? 'disabled' : ''}>-15s</button>
          <button type="button" id="player-play-btn" class="player-play-btn" title="${player.playing ? 'Pause' : 'Play'}" ${player.loading ? 'disabled' : ''}>
            ${player.loading ? '…' : player.playing ? '❚❚' : '▶'}
          </button>
          <button type="button" id="player-fwd-btn" class="player-icon-btn" title="Forward 30s" ${player.loading ? 'disabled' : ''}>+30s</button>
        </div>

        <div class="player-extras">
          <button type="button" id="player-speed-btn" class="player-pill-btn" title="Playback speed">${speedLabel}</button>
          ${
            hasChapters
              ? `<button type="button" id="player-chapters-btn" class="player-pill-btn ${player.openMenu === 'chapters' ? 'active' : ''}" title="Chapters">Ch</button>`
              : ''
          }
          <button type="button" id="player-sleep-btn" class="player-pill-btn ${player.sleepMode ? 'active' : ''}" title="Sleep timer">
            🌙<span id="player-sleep-badge" class="${sleepBadgeText ? '' : 'hidden'}" style="margin-left:3px;">${sleepBadgeText}</span>
          </button>
          <button type="button" id="player-close-btn" class="player-icon-btn" title="Close player">&times;</button>
        </div>
      </div>
    </div>
  `;

  const scrubber = root.querySelector('#player-scrubber');
  scrubber?.addEventListener('input', () => {
    scrubber.dataset.dragging = '1';
    const previewTime = Number(scrubber.value);
    const curEl = root.querySelector('#player-time-cur');
    const remEl = root.querySelector('#player-time-rem');
    if (curEl) curEl.textContent = formatClock(previewTime);
    if (remEl) remEl.textContent = `-${formatClock(Math.max(0, player.duration - previewTime))}`;
  });
  scrubber?.addEventListener('change', () => {
    delete scrubber.dataset.dragging;
    seekToGlobal(Number(scrubber.value));
  });

  root.querySelector('#player-book-open')?.addEventListener('click', () => {
    if (player.itemId && player.onOpenBook) player.onOpenBook(player.itemId);
  });
  root.querySelector('#player-play-btn')?.addEventListener('click', () => {
    if (player.playing) pausePlayback();
    else resumePlayback();
  });
  root.querySelector('#player-back-btn')?.addEventListener('click', () => seekBy(-15));
  root.querySelector('#player-fwd-btn')?.addEventListener('click', () => seekBy(30));
  root.querySelector('#player-speed-btn')?.addEventListener('click', cycleSpeed);
  root.querySelector('#player-chapters-btn')?.addEventListener('click', () => {
    player.openMenu = player.openMenu === 'chapters' ? null : 'chapters';
    renderPlayer();
  });
  root.querySelector('#player-sleep-btn')?.addEventListener('click', () => {
    player.openMenu = player.openMenu === 'sleep' ? null : 'sleep';
    renderPlayer();
  });
  root.querySelector('#player-close-btn')?.addEventListener('click', () => stopPlayer());
  root.querySelectorAll('.player-close-popover').forEach((btn) => {
    btn.addEventListener('click', () => {
      player.openMenu = null;
      renderPlayer();
    });
  });

  root.querySelectorAll('[data-seek]').forEach((btn) => {
    btn.addEventListener('click', () => {
      player.openMenu = null;
      seekToGlobal(Number(btn.dataset.seek));
      renderPlayer();
    });
  });

  root.querySelectorAll('[data-sleep]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.sleep;
      if (val === 'off') {
        clearSleepTimer();
        player.openMenu = null;
        showToast('Sleep timer cleared', 'info');
        renderPlayer();
      } else if (val === 'chapter') {
        setSleepTimer('chapter');
      } else {
        setSleepTimer('timer', Number(val));
      }
    });
  });
}

// Audio element lifecycle
audio.addEventListener('play', () => {
  player.playing = true;
  player.lastTickAt = Date.now();
  renderPlayer();
  updateMediaSession();
  notify();
});

audio.addEventListener('pause', () => {
  if (player.lastTickAt) {
    player.accumulatedListened += Math.min(60, Math.max(0, (Date.now() - player.lastTickAt) / 1000));
    player.lastTickAt = null;
  }
  player.playing = false;
  renderPlayer();
  updateMediaSession();
  notify();
});

audio.addEventListener('timeupdate', () => {
  if (!player.active) return;
  player.currentTime = computeGlobalTime();
  if (player.playing && player.lastTickAt) {
    const now = Date.now();
    player.accumulatedListened += Math.min(10, Math.max(0, (now - player.lastTickAt) / 1000));
    player.lastTickAt = now;
  }
  if (player.sleepMode === 'chapter' && player.sleepChapterEnd && player.currentTime >= player.sleepChapterEnd) {
    clearSleepTimer();
    pausePlayback();
    showToast('End of chapter reached — playback paused', 'info');
  }
  updateLiveReadouts();
});

audio.addEventListener('ended', () => {
  if (!player.active) return;
  if (player.currentTrackIdx < player.tracks.length - 1) {
    loadTrack(player.currentTrackIdx + 1, 0, true);
  } else {
    player.currentTime = player.duration;
    player.playing = false;
    syncProgress({ force: true });
    showToast(`Finished listening to "${player.title}"`, 'success');
    renderPlayer();
    notify();
  }
});

audio.addEventListener('error', () => {
  if (!player.active) return;
  player.playing = false;
  showToast('Audio stream interrupted — tap Play to retry', 'error');
  renderPlayer();
  notify();
});

window.addEventListener('pagehide', () => {
  if (player.active && player.sessionId && navigator.sendBeacon) {
    const payload = JSON.stringify({
      currentTime: player.currentTime,
      timeListened: Math.round(player.accumulatedListened),
      duration: player.duration
    });
    navigator.sendBeacon(
      `/api/playback/${encodeURIComponent(player.sessionId)}/sync`,
      new Blob([payload], { type: 'application/json' })
    );
  }
});

export function initPlayer({ onOpenBook, onProgressSynced } = {}) {
  player.onOpenBook = onOpenBook || null;
  player.onProgressSynced = onProgressSynced || null;
  bindMediaSessionHandlers();
  renderPlayer();
}
