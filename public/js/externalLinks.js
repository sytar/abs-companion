import { escapeHtml } from './api.js';

export const EXTERNAL_LINK_DEFS = [
  {
    key: 'abs',
    label: 'Audiobookshelf',
    desc: 'Open the book directly in your local Audiobookshelf player',
    icon: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>`
  },
  {
    key: 'audible',
    label: 'Audible',
    desc: 'Open directly by ASIN when available, or search by title & author',
    icon: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 14c3-5 17-5 20 0"/><path d="M5 17c2.5-3.5 11.5-3.5 14 0"/><path d="M8.5 19.5c1.5-1.8 5.5-1.8 7 0"/></svg>`
  },
  {
    key: 'goodreads',
    label: 'Goodreads',
    desc: 'Find the book on Goodreads by ISBN or title & author to log or rate',
    icon: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`
  }
];

let activePopover = null;
let activeAnchor = null;

export function closeQuickOpenMenu() {
  if (activePopover) {
    activePopover.remove();
    activePopover = null;
    activeAnchor = null;
  }
}

document.addEventListener('click', (ev) => {
  if (activePopover && !activePopover.contains(ev.target) && ev.target !== activeAnchor) {
    closeQuickOpenMenu();
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') closeQuickOpenMenu();
});

window.addEventListener('scroll', closeQuickOpenMenu, true);

export function buildExternalLinksForItem(item, { absPublicUrl = '', externalLinks = {} } = {}) {
  const prefs = {
    abs: externalLinks?.abs !== undefined ? Boolean(externalLinks.abs) : true,
    audible: externalLinks?.audible !== undefined ? Boolean(externalLinks.audible) : true,
    goodreads: externalLinks?.goodreads !== undefined ? Boolean(externalLinks.goodreads) : true
  };

  const title = String(item?.title || '').trim();
  const author = String(item?.author || '').trim();
  const query = `${title} ${author && author !== 'Unknown Author' ? author : ''}`.trim();
  const asin = String(item?.asin || '').trim();
  const isbn = String(item?.isbn || '').trim();

  const links = [];

  if (prefs.abs && absPublicUrl) {
    links.push({
      key: 'abs',
      label: 'Audiobookshelf',
      icon: EXTERNAL_LINK_DEFS[0].icon,
      url: `${absPublicUrl}/item/${encodeURIComponent(item.id)}`
    });
  }

  if (prefs.audible) {
    links.push({
      key: 'audible',
      label: 'Audible',
      icon: EXTERNAL_LINK_DEFS[1].icon,
      url: asin
        ? `https://www.audible.com/pd/${encodeURIComponent(asin)}`
        : `https://www.audible.com/search?keywords=${encodeURIComponent(query)}`
    });
  }

  if (prefs.goodreads) {
    links.push({
      key: 'goodreads',
      label: 'Goodreads',
      icon: EXTERNAL_LINK_DEFS[2].icon,
      url: isbn
        ? `https://www.goodreads.com/search?q=${encodeURIComponent(isbn)}`
        : `https://www.goodreads.com/search?q=${encodeURIComponent(query)}`
    });
  }

  return links;
}

/**
 * Wires up a Quick Open button:
 * - 0 links enabled -> returns null (button not rendered)
 * - 1 link enabled -> clicking launches that URL directly in a new tab
 * - 2+ links enabled -> clicking toggles a floating popover menu
 */
export function createQuickOpenButton(
  item,
  { absPublicUrl = '', externalLinks = {}, label = '↗', className = 'btn btn-sm' } = {}
) {
  const links = buildExternalLinksForItem(item, { absPublicUrl, externalLinks });
  if (links.length === 0) return null;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = label;
  btn.title = links.length === 1 ? `Open in ${links[0].label}` : 'Open in…';
  btn.setAttribute('aria-label', btn.title);

  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();

    if (links.length === 1) {
      closeQuickOpenMenu();
      window.open(links[0].url, '_blank', 'noopener,noreferrer');
      return;
    }

    if (activePopover && activeAnchor === btn) {
      closeQuickOpenMenu();
      return;
    }

    closeQuickOpenMenu();

    const menu = document.createElement('div');
    menu.className = 'quick-open-popover';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = `
      <div class="quick-open-header">Open in…</div>
      ${links
        .map(
          (l) => `
        <a class="quick-open-item" role="menuitem" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">
          <span class="quick-open-icon">${l.icon}</span>
          <span>${escapeHtml(l.label)}</span>
          <span class="quick-open-arrow">↗</span>
        </a>`
        )
        .join('')}
    `;

    menu.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target.closest('a')) {
        setTimeout(closeQuickOpenMenu, 50);
      }
    });

    document.body.appendChild(menu);

    const rect = btn.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow >= menuRect.height + 10
        ? rect.bottom + 6
        : Math.max(8, rect.top - menuRect.height - 6);
    const left = Math.min(
      window.innerWidth - menuRect.width - 10,
      Math.max(10, rect.right - menuRect.width)
    );

    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;

    activePopover = menu;
    activeAnchor = btn;
  });

  return btn;
}
