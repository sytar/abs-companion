import { escapeHtml, formatDuration, showToast } from './api.js';
import { formatRatingNumber } from './stars.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function buildHeatmapHtml(year, heatmapMap) {
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year, 11, 31));
  const vals = Object.values(heatmapMap || {}).map(Number).filter((v) => v > 0);
  const maxSec = Math.max(1800, ...vals);

  // Align grid to Sunday start
  const cells = [];
  const startDow = start.getUTCDay();
  for (let i = 0; i < startDow; i += 1) {
    cells.push(`<span class="hm-cell hm-empty"></span>`);
  }

  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10);
    const sec = Number(heatmapMap?.[key] || 0);
    const mins = Math.round(sec / 60);
    let level = 0;
    if (sec > 0) {
      const ratio = sec / maxSec;
      level = ratio > 0.72 ? 4 : ratio > 0.42 ? 3 : ratio > 0.16 ? 2 : 1;
    }
    const label = mins > 0 ? `${key}: ${mins} min listened` : `${key}: no listening`;
    cells.push(`<span class="hm-cell hm-l${level}" title="${escapeHtml(label)}"></span>`);
  }

  return `
    <div class="hm-wrap">
      <div class="hm-grid">${cells.join('')}</div>
      <div class="hm-legend">
        <span class="muted">Less</span>
        <span class="hm-cell hm-l0"></span>
        <span class="hm-cell hm-l1"></span>
        <span class="hm-cell hm-l2"></span>
        <span class="hm-cell hm-l3"></span>
        <span class="hm-cell hm-l4"></span>
        <span class="muted">More</span>
      </div>
    </div>
  `;
}

function downloadSummaryPng(data) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Warm ABS dark charcoal gradient background
  const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, '#26211c');
  bg.addColorStop(0.5, '#1d1d1d');
  bg.addColorStop(1, '#151515');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1350);

  // Subtle gold top accent bar
  const bar = ctx.createLinearGradient(0, 0, 1080, 0);
  bar.addColorStop(0, '#cd9d49');
  bar.addColorStop(0.5, '#f5b82e');
  bar.addColorStop(1, '#4b9e5f');
  ctx.fillStyle = bar;
  ctx.fillRect(0, 0, 1080, 14);

  // Header
  ctx.fillStyle = '#f5b82e';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('ABS COMPANION · YEAR IN REVIEW', 72, 108);

  ctx.fillStyle = '#f3f3f3';
  ctx.font = 'bold 96px sans-serif';
  ctx.fillText(String(data.year), 72, 210);

  ctx.fillStyle = '#a8a8a8';
  ctx.font = '32px sans-serif';
  ctx.fillText(`@${data.username || 'listener'}`, 72, 260);

  const hoursShown = data.habits.totalHours > 0 ? data.habits.totalHours : data.books.totalBookHours;

  // 4 Hero Stat Boxes
  const boxes = [
    { label: 'BOOKS FINISHED', val: String(data.books.uniqueBooks), sub: `${data.books.totalListens} total listens` },
    { label: 'HOURS LISTENED', val: `${hoursShown}h`, sub: `${data.habits.totalDaysEquivalent} full days` },
    { label: 'LONGEST STREAK', val: `${data.habits.longestStreak}d`, sub: `${data.habits.activeDays} active days` },
    {
      label: 'AVG RATING',
      val: data.books.avgRating !== null ? `★ ${formatRatingNumber(data.books.avgRating)}` : '—',
      sub: data.books.criticBadge?.title || ''
    }
  ];

  boxes.forEach((b, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 72 + col * 484;
    const y = 320 + row * 215;

    ctx.fillStyle = '#2b2b2b';
    ctx.beginPath();
    ctx.roundRect(x, y, 452, 185, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 184, 46, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#a8a8a8';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(b.label, x + 30, y + 48);

    ctx.fillStyle = idx === 3 ? '#f5b82e' : '#f3f3f3';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText(b.val, x + 30, y + 122);

    ctx.fillStyle = '#cd9d49';
    ctx.font = '24px sans-serif';
    ctx.fillText(b.sub, x + 30, y + 160);
  });

  // Highlights section
  let cy = 795;
  ctx.fillStyle = '#f5b82e';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('HIGHLIGHTS', 72, cy);
  cy += 48;

  const lines = [
    `Listener Style: ${data.habits.listenerPersonality?.title || 'Steady Listener'}`,
    data.habits.favoriteDay ? `Favorite Listening Day: ${data.habits.favoriteDay}` : null,
    data.books.topAuthors?.[0] ? `Top Author: ${data.books.topAuthors[0].name} (${data.books.topAuthors[0].books} books)` : null,
    data.books.topNarrators?.[0] ? `Top Narrator: ${data.books.topNarrators[0].name} (${data.books.topNarrators[0].books} books)` : null,
    data.books.topSeries?.[0] ? `Top Series: ${data.books.topSeries[0].name} (${data.books.topSeries[0].books} books)` : null,
    data.books.longestBook ? `Longest Book: ${data.books.longestBook.title} (${formatDuration(data.books.longestBook.duration)})` : null
  ].filter(Boolean);

  ctx.fillStyle = '#f3f3f3';
  ctx.font = '30px sans-serif';
  for (const line of lines.slice(0, 6)) {
    const clipped = line.length > 56 ? `${line.slice(0, 55)}…` : line;
    ctx.fillText(`•  ${clipped}`, 72, cy);
    cy += 56;
  }

  // Footer
  ctx.fillStyle = '#777777';
  ctx.font = '24px sans-serif';
  ctx.fillText('Generated with ABS Companion for Audiobookshelf', 72, 1290);

  const link = document.createElement('a');
  link.download = `abs-companion-${data.year}-review.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  showToast(`Saved ${data.year} Year in Review PNG!`, 'success');
}

function openStoryOverlay(data, onOpenBook) {
  const hoursShown = data.habits.totalHours > 0 ? data.habits.totalHours : data.books.totalBookHours;
  const topBook = data.books.hallOfFame?.[0];
  const topAuthor = data.books.topAuthors?.[0];
  const topNarrator = data.books.topNarrators?.[0];

  const slides = [
    {
      kicker: `${data.year} Year in Review`,
      title: `What a year, ${data.username}!`,
      big: `${data.books.uniqueBooks} Books`,
      body: `You completed ${data.books.totalListens} total listens (${hoursShown} hours — about ${data.habits.totalDaysEquivalent} full days of audio).`
    },
    {
      kicker: 'Your Listening Rhythm',
      title: data.habits.listenerPersonality?.title || 'Steady Listener',
      big: `${data.habits.longestStreak} Day Streak`,
      body: data.habits.biggestDay
        ? `${data.habits.listenerPersonality?.desc || ''} Your biggest listening day was ${data.habits.biggestDay.date} (${data.habits.biggestDay.hours}h)!`
        : data.habits.listenerPersonality?.desc || 'Keep listening to build your streak!'
    },
    {
      kicker: 'The Marathon',
      title: data.books.longestBook ? data.books.longestBook.title : 'No books logged yet',
      big: data.books.longestBook ? formatDuration(data.books.longestBook.duration) : '—',
      body: data.books.longestBook
        ? `by ${data.books.longestBook.author} — your longest audiobook conquered in ${data.year}.`
        : 'Mark books finished to see your longest & shortest listens.',
      itemId: data.books.longestBook?.itemId
    },
    {
      kicker: 'Your Top Voices',
      title: topAuthor ? topAuthor.name : 'Explore more authors',
      big: topAuthor ? `${topAuthor.books} Book${topAuthor.books === 1 ? '' : 's'}` : '—',
      body: topNarrator
        ? `Top Narrator: ${topNarrator.name} (${topNarrator.books} books · ${topNarrator.hours}h).`
        : 'Your most-listened authors and narrators of the year.'
    },
    {
      kicker: 'Your Critic Profile',
      title: data.books.criticBadge?.title || 'Reviewer',
      big: data.books.avgRating !== null ? `★ ${formatRatingNumber(data.books.avgRating)}` : '—',
      body: `${data.books.criticBadge?.desc || ''} Across ${data.books.ratedCount} rated book(s).`
    },
    {
      kicker: '5-Star Hall of Fame',
      title: topBook ? topBook.title : 'Rate your favorites',
      big: topBook ? `★ ${formatRatingNumber(topBook.rating)}` : '★★★★★',
      body: topBook
        ? (topBook.review ? `"${topBook.review}"` : `by ${topBook.author} — one of your top picks of ${data.year}!`)
        : 'Give your favorite books a 5-star rating to feature them here.',
      itemId: topBook?.itemId
    }
  ];

  let idx = 0;
  const overlay = document.createElement('div');
  overlay.className = 'story-overlay';
  document.body.appendChild(overlay);

  function close() {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  }

  function onKey(ev) {
    if (ev.key === 'Escape') close();
    else if (ev.key === 'ArrowRight' || ev.key === ' ') {
      idx = Math.min(slides.length - 1, idx + 1);
      draw();
    } else if (ev.key === 'ArrowLeft') {
      idx = Math.max(0, idx - 1);
      draw();
    }
  }

  document.addEventListener('keydown', onKey);

  function draw() {
    const s = slides[idx];
    overlay.innerHTML = `
      <div class="story-card">
        <div class="story-progress-bars">
          ${slides.map((_, i) => `<div class="story-bar ${i <= idx ? 'filled' : ''}"></div>`).join('')}
        </div>
        <div class="story-top">
          <span class="source-badge source-badge-companion">${escapeHtml(s.kicker)}</span>
          <button type="button" class="btn btn-sm btn-ghost story-close-btn">&times; Close</button>
        </div>
        <div class="story-body">
          ${
            s.itemId
              ? `<img class="story-cover" src="/api/abs/cover/${encodeURIComponent(s.itemId)}" alt="" onerror="this.style.display='none';" />`
              : ''
          }
          <div class="story-big">${escapeHtml(s.big)}</div>
          <h2 class="story-title">${escapeHtml(s.title)}</h2>
          <p class="story-desc">${escapeHtml(s.body)}</p>
        </div>
        <div class="story-nav">
          <button type="button" class="btn story-prev-btn" ${idx === 0 ? 'disabled' : ''}>← Back</button>
          <span class="muted">${idx + 1} / ${slides.length}</span>
          ${
            idx < slides.length - 1
              ? `<button type="button" class="btn btn-primary story-next-btn">Next →</button>`
              : `<button type="button" class="btn btn-primary story-save-btn">📷 Save PNG</button>`
          }
        </div>
      </div>
    `;

    overlay.querySelector('.story-close-btn')?.addEventListener('click', close);
    overlay.querySelector('.story-prev-btn')?.addEventListener('click', () => {
      if (idx > 0) {
        idx -= 1;
        draw();
      }
    });
    overlay.querySelector('.story-next-btn')?.addEventListener('click', () => {
      if (idx < slides.length - 1) {
        idx += 1;
        draw();
      }
    });
    overlay.querySelector('.story-save-btn')?.addEventListener('click', () => downloadSummaryPng(data));
    if (s.itemId) {
      overlay.querySelector('.story-cover')?.addEventListener('click', () => {
        close();
        if (onOpenBook) onOpenBook(s.itemId);
      });
    }
  }

  draw();
}

export function renderYearReviewView(root, { data, subView = 'habits', onChangeSubView, onChangeYear, onBackToStats, onOpenBook }) {
  if (!data) {
    root.innerHTML = `<div class="page-pad"><div class="empty-state">Unable to load Year in Review.</div></div>`;
    return;
  }

  const h = data.habits;
  const b = data.books;

  const habitsHtml = () => {
    const maxMonthHr = Math.max(1, ...(h.monthlyHours || [0]));
    const maxDow = Math.max(1, ...DAYS_ORDER.map((d) => Number(h.dayOfWeek?.[d] || 0)));
    const todItems = [
      ['Morning (5am–12pm)', h.timeOfDay?.morning || 0],
      ['Afternoon (12pm–5pm)', h.timeOfDay?.afternoon || 0],
      ['Evening (5pm–10pm)', h.timeOfDay?.evening || 0],
      ['Late Night (10pm–5am)', h.timeOfDay?.night || 0]
    ];
    const maxTod = Math.max(1, ...todItems.map((t) => t[1]));
    const maxDev = Math.max(1, ...(h.devices || []).map((d) => d.hours || 0));

    return `
      ${
        !data.hasAbsData
          ? `<div class="error-banner" style="margin-bottom:14px;">Audiobookshelf listening history is disabled or unreachable — enable it in <strong>Settings → Audiobookshelf API Connection</strong> to populate daily heatmaps, streaks, and device stats.</div>`
          : ''
      }

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">ABS Hours Listened</div>
          <div class="kpi-value gold">${h.totalHours}h</div>
          <div class="muted" style="font-size:0.78rem; margin-top:4px;">≈ ${h.totalDaysEquivalent} full days</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Longest Streak</div>
          <div class="kpi-value">${h.longestStreak}d</div>
          <div class="muted" style="font-size:0.78rem; margin-top:4px;">${h.activeDays} active days</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Biggest Binge Day</div>
          <div class="kpi-value">${h.biggestDay ? `${h.biggestDay.hours}h` : '—'}</div>
          <div class="muted" style="font-size:0.78rem; margin-top:4px;">${h.biggestDay ? h.biggestDay.date : 'No sessions yet'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Favorite Day</div>
          <div class="kpi-value" style="font-size:1.35rem;">${h.favoriteDay || '—'}</div>
          <div class="muted" style="font-size:0.78rem; margin-top:4px;">${h.sessionsCount} sessions</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Listener Style</div>
          <div class="kpi-value" style="font-size:1.05rem; color:var(--green-bright);">${escapeHtml(h.listenerPersonality?.title || 'Steady')}</div>
          <div class="muted" style="font-size:0.76rem; margin-top:4px;">${escapeHtml(h.listenerPersonality?.desc || '')}</div>
        </div>
      </div>

      <div class="panel-card" style="margin-bottom:16px;">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <h3 style="margin:0;">${data.year} Daily Listening Heatmap</h3>
          <span class="source-badge source-badge-abs">Audiobookshelf API</span>
        </div>
        ${buildHeatmapHtml(data.year, h.heatmap)}
      </div>

      <div class="stats-two-col">
        <div class="panel-card">
          <h3>Monthly Listening Hours (${data.year})</h3>
          <div class="bar-chart">
            ${MONTHS.map((m, idx) => {
              const hrs = h.monthlyHours?.[idx] || 0;
              const pct = Math.round((hrs / maxMonthHr) * 100);
              return `
                <div class="bar-row">
                  <span class="bar-label">${m}</span>
                  <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:var(--green);"></div></div>
                  <span class="bar-val">${hrs}h</span>
                </div>`;
            }).join('')}
          </div>
        </div>

        <div class="panel-card">
          <h3>Day of Week &amp; Time of Day</h3>
          <div class="bar-chart" style="margin-bottom:16px;">
            ${DAYS_ORDER.map((day) => {
              const hrs = h.dayOfWeek?.[day] || 0;
              const pct = Math.round((hrs / maxDow) * 100);
              return `
                <div class="bar-row">
                  <span class="bar-label">${day.slice(0, 3)}</span>
                  <div class="bar-track"><div class="bar-fill" style="width:${pct}%;"></div></div>
                  <span class="bar-val">${hrs}h</span>
                </div>`;
            }).join('')}
          </div>
          <h4 style="margin:12px 0 8px; font-size:0.9rem; color:var(--text-muted);">Time of Day</h4>
          <div class="bar-chart">
            ${todItems
              .map(([lbl, hrs]) => {
                const pct = Math.round((hrs / maxTod) * 100);
                return `
                  <div class="bar-row bar-row-wide">
                    <span class="bar-label" title="${escapeHtml(lbl)}">${lbl}</span>
                    <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:var(--accent);"></div></div>
                    <span class="bar-val">${hrs}h</span>
                  </div>`;
              })
              .join('')}
          </div>
        </div>
      </div>

      <div class="panel-card" style="margin-top:16px;">
        <h3>Apps &amp; Devices Used (${data.year})</h3>
        ${
          (h.devices || []).length === 0
            ? `<p class="muted" style="margin:0;">No session device records found for ${data.year}.</p>`
            : `<div class="bar-chart">
                ${h.devices
                  .map((d) => {
                    const pct = Math.round(((d.hours || 0) / maxDev) * 100);
                    return `
                      <div class="bar-row bar-row-device">
                        <span class="bar-label" title="${escapeHtml(d.name)}">${escapeHtml(d.name)}</span>
                        <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:var(--green);"></div></div>
                        <span class="bar-val">${d.hours}h (${d.sessions})</span>
                      </div>`;
                  })
                  .join('')}
              </div>`
        }
      </div>
    `;
  };

  const booksHtml = () => {
    const maxMonthFin = Math.max(1, ...(b.monthlyFinishes || [0]));
    const maxRatingBin = Math.max(1, ...(b.ratingDistribution || []).map((x) => x.count));

    const renderRankedList = (items, emptyMsg) =>
      items.length === 0
        ? `<p class="muted" style="margin:0;">${emptyMsg}</p>`
        : items
            .map(
              (x, i) => `
            <div class="stat-book-row" style="cursor:default;">
              <strong style="color:var(--gold); width:24px;">#${i + 1}</strong>
              <div style="flex:1; min-width:0;">
                <div class="truncate" style="font-weight:600;">${escapeHtml(x.name)}</div>
                <div class="muted" style="font-size:0.8rem;">${x.books} book${x.books === 1 ? '' : 's'} &bull; ${x.hours}h</div>
              </div>
            </div>`
            )
            .join('');

    return `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Books Finished</div>
          <div class="kpi-value">${b.uniqueBooks}</div>
          <div class="muted" style="font-size:0.78rem; margin-top:4px;">${b.totalListens} listens (${b.relistens} re-listens)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Book Hours Completed</div>
          <div class="kpi-value">${b.totalBookHours}h</div>
          <div class="muted" style="font-size:0.78rem; margin-top:4px;">Avg ${b.avgBookHours}h / book</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Your Avg Rating</div>
          <div class="kpi-value gold">${b.avgRating !== null ? `★ ${formatRatingNumber(b.avgRating)}` : '—'}</div>
          <div class="muted" style="font-size:0.78rem; margin-top:4px;">${b.ratedCount} rated in ${data.year}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Critic Profile</div>
          <div class="kpi-value" style="font-size:1.05rem; color:var(--gold);">${escapeHtml(b.criticBadge?.title || '')}</div>
          <div class="muted" style="font-size:0.76rem; margin-top:4px;">${escapeHtml(b.criticBadge?.desc || '')}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Server Total (${data.year})</div>
          <div class="kpi-value">${b.community?.totalListens || 0}</div>
          <div class="muted" style="font-size:0.78rem; margin-top:4px;">${b.community?.totalHours || 0}h across all users</div>
        </div>
      </div>

      ${
        b.longestBook || b.shortestBook
          ? `
        <div class="stats-two-col" style="margin-bottom:16px;">
          ${
            b.longestBook
              ? `
            <div class="panel-card yr-book-spotlight" data-item-id="${escapeHtml(b.longestBook.itemId)}">
              <span class="source-badge source-badge-companion">🏆 The Marathon (Longest Book)</span>
              <div style="display:flex; gap:12px; align-items:center; margin-top:10px;">
                <img class="activity-thumb" src="/api/abs/cover/${encodeURIComponent(b.longestBook.itemId)}" alt="" onerror="this.style.visibility='hidden';" />
                <div style="min-width:0;">
                  <div style="font-weight:700; font-size:1rem;">${escapeHtml(b.longestBook.title)}</div>
                  <div class="muted">${escapeHtml(b.longestBook.author)}</div>
                  <div style="color:var(--gold); font-weight:700; margin-top:4px;">${formatDuration(b.longestBook.duration)}</div>
                </div>
              </div>
            </div>`
              : ''
          }
          ${
            b.shortestBook
              ? `
            <div class="panel-card yr-book-spotlight" data-item-id="${escapeHtml(b.shortestBook.itemId)}">
              <span class="source-badge source-badge-abs">⚡ The Sprint (Shortest Book)</span>
              <div style="display:flex; gap:12px; align-items:center; margin-top:10px;">
                <img class="activity-thumb" src="/api/abs/cover/${encodeURIComponent(b.shortestBook.itemId)}" alt="" onerror="this.style.visibility='hidden';" />
                <div style="min-width:0;">
                  <div style="font-weight:700; font-size:1rem;">${escapeHtml(b.shortestBook.title)}</div>
                  <div class="muted">${escapeHtml(b.shortestBook.author)}</div>
                  <div style="color:var(--green-bright); font-weight:700; margin-top:4px;">${formatDuration(b.shortestBook.duration)}</div>
                </div>
              </div>
            </div>`
              : ''
          }
        </div>`
          : ''
      }

      ${
        (b.hallOfFame || []).length > 0
          ? `
        <div class="panel-card" style="margin-bottom:16px;">
          <h3>Top-Rated Hall of Fame (${data.year})</h3>
          <div class="hof-grid">
            ${b.hallOfFame
              .map(
                (item) => `
              <div class="hof-card" data-item-id="${escapeHtml(item.itemId)}">
                <img class="hof-cover" src="/api/abs/cover/${encodeURIComponent(item.itemId)}" alt="${escapeHtml(item.title)}" onerror="this.style.display='none';" />
                <div style="min-width:0; flex:1;">
                  <div style="font-weight:700; font-size:0.9rem;" class="truncate">${escapeHtml(item.title)}</div>
                  <div class="muted truncate" style="font-size:0.78rem;">${escapeHtml(item.author)}</div>
                  <div style="color:var(--gold); font-weight:700; margin-top:3px;">★ ${formatRatingNumber(item.rating)}</div>
                  ${item.review ? `<div class="muted" style="font-size:0.78rem; margin-top:4px; font-style:italic;">"${escapeHtml(item.review)}"</div>` : ''}
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>`
          : ''
      }

      <div class="stats-two-col" style="margin-bottom:16px;">
        <div class="panel-card">
          <h3>Top Authors (${data.year})</h3>
          ${renderRankedList(b.topAuthors || [], `No finished books logged in ${data.year} yet.`)}
        </div>
        <div class="panel-card">
          <h3>Top Narrators (${data.year})</h3>
          ${renderRankedList(b.topNarrators || [], `No narrator data logged in ${data.year} yet.`)}
        </div>
      </div>

      <div class="stats-two-col" style="margin-bottom:16px;">
        <div class="panel-card">
          <h3>Top Series Binged (${data.year})</h3>
          ${renderRankedList(b.topSeries || [], `No series books finished in ${data.year} yet.`)}
        </div>
        <div class="panel-card">
          <h3>Community &amp; Server Highlights (${data.year})</h3>
          ${
            (b.community?.topRated || []).length === 0
              ? `<p class="muted" style="margin:0;">No community ratings recorded in ${data.year} yet.</p>`
              : b.community.topRated
                  .map(
                    (item) => `
                  <div class="stat-book-row" data-item-id="${escapeHtml(item.itemId)}">
                    <img class="activity-thumb" style="width:36px; height:36px;" src="/api/abs/cover/${encodeURIComponent(item.itemId)}" alt="" onerror="this.style.visibility='hidden';" />
                    <div style="flex:1; min-width:0;">
                      <div class="truncate" style="font-weight:600;">${escapeHtml(item.title)}</div>
                      <div class="muted truncate" style="font-size:0.78rem;">${escapeHtml(item.author)}</div>
                    </div>
                    <strong style="color:var(--gold);">★ ${formatRatingNumber(item.rating)}</strong>
                  </div>`
                  )
                  .join('')
          }
        </div>
      </div>

      <div class="stats-two-col">
        <div class="panel-card">
          <h3>Books Finished by Month (${data.year})</h3>
          <div class="bar-chart">
            ${MONTHS.map((m, idx) => {
              const cnt = b.monthlyFinishes?.[idx] || 0;
              const pct = Math.round((cnt / maxMonthFin) * 100);
              return `
                <div class="bar-row">
                  <span class="bar-label">${m}</span>
                  <div class="bar-track"><div class="bar-fill" style="width:${pct}%;"></div></div>
                  <span class="bar-val">${cnt}</span>
                </div>`;
            }).join('')}
          </div>
        </div>
        <div class="panel-card">
          <h3>Your Rating Curve (${data.year})</h3>
          <div class="bar-chart">
            ${(b.ratingDistribution || [])
              .map((bin) => {
                const pct = Math.round((bin.count / maxRatingBin) * 100);
                return `
                  <div class="bar-row">
                    <span class="bar-label">★ ${formatRatingNumber(bin.star)}</span>
                    <div class="bar-track"><div class="bar-fill" style="width:${pct}%;"></div></div>
                    <span class="bar-val">${bin.count}</span>
                  </div>`;
              })
              .join('')}
          </div>
        </div>
      </div>
    `;
  };

  root.innerHTML = `
    <div class="page-pad">
      <div class="section-header-bar">
        <div>
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <button type="button" id="yr-back-btn" class="btn btn-sm">← Stats</button>
            <h2 style="margin:0; font-size:1.3rem;">✨ ${data.year} Year in Review</h2>
          </div>
          <div class="muted" style="margin-top:4px;">Switch between your personal listening habits and your books, ratings &amp; server highlights</div>
        </div>

        <div class="sub-toolbar-group" style="flex-wrap:wrap; gap:8px;">
          <div class="filter-pills">
            <button type="button" class="pill ${subView === 'habits' ? 'active' : ''}" data-yr-view="habits">🎧 Listening Habits</button>
            <button type="button" class="pill ${subView === 'books' ? 'active' : ''}" data-yr-view="books">📚 Books &amp; Server</button>
          </div>
          <select id="yr-year-select" class="select toolbar-select" style="min-width:104px;">
            ${(data.availableYears || [data.year])
              .map((y) => `<option value="${y}" ${Number(y) === Number(data.year) ? 'selected' : ''}>${y}</option>`)
              .join('')}
          </select>
          <button type="button" id="yr-story-btn" class="btn btn-sm btn-primary">▶ Play Story</button>
          <button type="button" id="yr-png-btn" class="btn btn-sm">📷 Save PNG</button>
        </div>
      </div>

      ${subView === 'habits' ? habitsHtml() : booksHtml()}
    </div>
  `;

  root.querySelector('#yr-back-btn')?.addEventListener('click', () => onBackToStats?.());
  root.querySelectorAll('.pill[data-yr-view]').forEach((btn) => {
    btn.addEventListener('click', () => onChangeSubView?.(btn.dataset.yrView));
  });
  root.querySelector('#yr-year-select')?.addEventListener('change', (ev) => {
    onChangeYear?.(Number(ev.target.value));
  });
  root.querySelector('#yr-story-btn')?.addEventListener('click', () => openStoryOverlay(data, onOpenBook));
  root.querySelector('#yr-png-btn')?.addEventListener('click', () => downloadSummaryPng(data));

  root.querySelectorAll('[data-item-id]').forEach((el) => {
    el.addEventListener('click', () => {
      if (el.dataset.itemId && onOpenBook) onOpenBook(el.dataset.itemId);
    });
  });
}
