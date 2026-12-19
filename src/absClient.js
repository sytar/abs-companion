function parseSeriesList(meta) {
  if (Array.isArray(meta.series) && meta.series.length > 0) {
    return meta.series
      .map((s) => ({
        name: String(s?.name || '').trim(),
        sequence: s?.sequence !== undefined && s?.sequence !== null ? String(s.sequence).trim() : ''
      }))
      .filter((s) => s.name);
  }
  const raw = String(meta.seriesName || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(.*?)\s+#([^#]+)$/);
      if (m) return { name: m[1].trim(), sequence: m[2].trim() };
      return { name: part, sequence: '' };
    })
    .filter((s) => s.name);
}

function parseAuthorsList(meta, fallbackAuthor) {
  if (Array.isArray(meta.authors) && meta.authors.length > 0) {
    const list = meta.authors
      .map((a) => (typeof a === 'string' ? a : a?.name || '').trim())
      .filter(Boolean);
    if (list.length > 0) return list;
  }
  const raw = String(meta.authorName || fallbackAuthor || '').trim();
  if (!raw) return ['Unknown Author'];
  return raw
    .split(/,\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeItem(raw) {
  const media = raw.media || {};
  const meta = media.metadata || {};

  let author = meta.authorName || '';
  if (!author && Array.isArray(meta.authors) && meta.authors.length > 0) {
    author = meta.authors.map((a) => (typeof a === 'string' ? a : a.name)).filter(Boolean).join(', ');
  }

  let narrator = meta.narratorName || '';
  if (!narrator && Array.isArray(meta.narrators) && meta.narrators.length > 0) {
    narrator = meta.narrators.map((n) => (typeof n === 'string' ? n : n.name)).filter(Boolean).join(', ');
  }

  const seriesList = parseSeriesList(meta);
  let series = meta.seriesName || '';
  if (!series && seriesList.length > 0) {
    series = seriesList
      .map((s) => (s.sequence ? `${s.name} #${s.sequence}` : s.name))
      .join(', ');
  }

  const normalizedAuthor = author || 'Unknown Author';

  return {
    id: raw.id,
    libraryId: raw.libraryId || '',
    mediaType: raw.mediaType || 'book',
    title: meta.title || 'Untitled',
    subtitle: meta.subtitle || '',
    author: normalizedAuthor,
    authorsList: parseAuthorsList(meta, normalizedAuthor),
    narrator,
    series,
    seriesList,
    asin: meta.asin ? String(meta.asin).trim() : '',
    isbn: meta.isbn ? String(meta.isbn).trim() : '',
    genres: Array.isArray(meta.genres) ? meta.genres : [],
    publishedYear: meta.publishedYear || '',
    description: meta.description || '',
    duration: Number(media.duration || 0),
    tags: Array.isArray(media.tags) ? media.tags : [],
    hasCover: Boolean(media.coverPath),
    addedAt: raw.addedAt || 0
  };
}

export class AbsApiError extends Error {
  constructor(message, status = 502, details = null) {
    super(message);
    this.name = 'AbsApiError';
    this.status = status;
    this.details = details;
  }
}

export function normalizeServerUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) {
    throw new AbsApiError('Audiobookshelf server URL is required', 400);
  }
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new AbsApiError('Please enter a valid Audiobookshelf URL (e.g. http://192.168.1.50:13378)', 400);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AbsApiError('Audiobookshelf URL must use http:// or https://', 400);
  }
  if (!parsed.hostname) {
    throw new AbsApiError('Audiobookshelf URL must include a valid host or IP address', 400);
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

export function createAbsClient(baseUrl) {
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const rootWithoutSubpath = root.replace(/\/audiobookshelf$/i, '');

  async function rawFetch(url, options) {
    try {
      return await fetch(url, options);
    } catch (err) {
      throw new AbsApiError(
        `Unable to reach Audiobookshelf server at ${url}: ${err.message}`,
        502
      );
    }
  }

  async function request(endpoint, { method = 'GET', token = null, body = null } = {}) {
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== null) headers['Content-Type'] = 'application/json';

    const fetchOpts = {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined
    };

    let res = await rawFetch(`${root}${endpoint}`, fetchOpts);
    // Audiobookshelf uses /audiobookshelf as its web router base path, while some
    // server versions expose /login and /api/* at the origin root.
    if (res.status === 404 && rootWithoutSubpath !== root) {
      res = await rawFetch(`${rootWithoutSubpath}${endpoint}`, fetchOpts);
    }

    if (res.status === 204) return null;

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const payload = isJson ? await res.json().catch(() => null) : await res.text().catch(() => '');

    if (!res.ok) {
      const msg =
        (payload && typeof payload === 'object' && (payload.error || payload.message)) ||
        (typeof payload === 'string' && payload.trim()) ||
        `Audiobookshelf returned HTTP ${res.status}`;
      throw new AbsApiError(msg, res.status, payload);
    }

    return payload;
  }

  return {
    normalizeItem,

    async ping() {
      const opts = {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000)
      };
      let res = await rawFetch(`${root}/ping`, opts);
      if (res.status === 404 && rootWithoutSubpath !== root) {
        res = await rawFetch(`${rootWithoutSubpath}/ping`, opts);
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.success !== true) {
        throw new AbsApiError(
          `Connected to ${root}, but it did not respond like an Audiobookshelf server (HTTP ${res.status}). Check the IP, port, and any subpath (e.g. /audiobookshelf).`,
          502
        );
      }
      return { ok: true, absUrl: root };
    },

    async login(username, password) {
      const data = await request('/login', {
        method: 'POST',
        body: { username, password }
      });
      if (!data || !data.user || !data.user.token) {
        throw new AbsApiError('Unexpected login response from Audiobookshelf', 502);
      }
      return data;
    },

    async authorize(token) {
      const data = await request('/api/authorize', {
        method: 'POST',
        token
      });
      if (!data || !data.user) {
        throw new AbsApiError('Invalid or expired Audiobookshelf token', 401);
      }
      return data;
    },

    async getLibraries(token) {
      const data = await request('/api/libraries', { token });
      const libs = Array.isArray(data?.libraries) ? data.libraries : [];
      return libs.map((lib) => ({
        id: lib.id,
        name: lib.name,
        mediaType: lib.mediaType || 'book',
        icon: lib.icon || 'audiobookshelf'
      }));
    },

    async getLibraryItems(token, libraryId) {
      const first = await request(
        `/api/libraries/${encodeURIComponent(libraryId)}/items?limit=0&minified=1`,
        { token }
      );
      let items = Array.isArray(first?.results) ? first.results : [];
      const total = Number(first?.total || items.length);

      // Fallback pagination if server enforced a page cap despite limit=0
      if (items.length > 0 && items.length < total) {
        const pageSize = items.length;
        let page = 1;
        while (items.length < total) {
          const next = await request(
            `/api/libraries/${encodeURIComponent(libraryId)}/items?limit=${pageSize}&page=${page}&minified=1`,
            { token }
          );
          const batch = Array.isArray(next?.results) ? next.results : [];
          if (batch.length === 0) break;
          items = items.concat(batch);
          page += 1;
        }
      }

      return items.map(normalizeItem);
    },

    async getItem(token, itemId) {
      const raw = await request(
        `/api/items/${encodeURIComponent(itemId)}?expanded=1`,
        { token }
      );
      return normalizeItem(raw);
    },

    async updateProgress(token, itemId, payload) {
      await request(`/api/me/progress/${encodeURIComponent(itemId)}`, {
        method: 'PATCH',
        token,
        body: payload
      });
      return true;
    },

    async updateItemTags(token, itemId, tags) {
      return request(`/api/items/${encodeURIComponent(itemId)}/media`, {
        method: 'PATCH',
        token,
        body: { tags }
      });
    },

    async fetchCover(token, itemId) {
      const endpoint = `/api/items/${encodeURIComponent(itemId)}/cover`;
      const opts = { headers: { Authorization: `Bearer ${token}` } };
      let res = await rawFetch(`${root}${endpoint}`, opts);
      if (res.status === 404 && rootWithoutSubpath !== root) {
        res = await rawFetch(`${rootWithoutSubpath}${endpoint}`, opts);
      }
      if (!res.ok) {
        return null;
      }
      const buffer = Buffer.from(await res.arrayBuffer());
      const contentType = res.headers.get('content-type') || 'image/jpeg';
      return { buffer, contentType };
    },

    async startPlaybackSession(token, itemId, { deviceInfo = {}, supportedMimeTypes = null } = {}) {
      const mimes = Array.isArray(supportedMimeTypes) && supportedMimeTypes.length > 0
        ? supportedMimeTypes
        : [
            'audio/mpeg',
            'audio/mp4',
            'audio/x-m4a',
            'audio/x-m4b',
            'audio/aac',
            'audio/ogg',
            'audio/webm',
            'audio/flac',
            'audio/wav'
          ];

      const data = await request(`/api/items/${encodeURIComponent(itemId)}/play`, {
        method: 'POST',
        token,
        body: {
          deviceInfo: {
            clientName: 'ABS Companion',
            clientVersion: '1.0.0',
            deviceId: deviceInfo.deviceId || 'abs-companion-web',
            ...deviceInfo
          },
          forceDirectPlay: true,
          forceTranscode: false,
          supportedMimeTypes: mimes,
          mediaPlayer: 'html5'
        }
      });

      if (!data || !data.id) {
        throw new AbsApiError('Audiobookshelf did not return a valid playback session', 502);
      }

      const audioTracks = (Array.isArray(data.audioTracks) ? data.audioTracks : []).map((t, idx) => ({
        index: Number.isFinite(Number(t.index)) ? Number(t.index) : idx + 1,
        startOffset: Number(t.startOffset || 0),
        duration: Number(t.duration || 0),
        title: t.title || `Track ${idx + 1}`,
        contentUrl: String(t.contentUrl || ''),
        mimeType: t.mimeType || 'audio/mpeg'
      }));

      const chapters = (Array.isArray(data.chapters) ? data.chapters : []).map((c, idx) => ({
        id: c.id ?? idx,
        start: Number(c.start || 0),
        end: Number(c.end || 0),
        title: c.title || `Chapter ${idx + 1}`
      }));

      return {
        sessionId: data.id,
        libraryItemId: data.libraryItemId || itemId,
        displayTitle: data.displayTitle || data.mediaMetadata?.title || 'Untitled',
        displayAuthor: data.displayAuthor || data.mediaMetadata?.authorName || '',
        duration: Number(data.duration || 0),
        currentTime: Number(data.currentTime || 0),
        playMethod: data.playMethod,
        chapters,
        audioTracks
      };
    },

    async syncPlaybackSession(token, sessionId, { currentTime = 0, timeListened = 0, duration = 0 } = {}) {
      await request(`/api/session/${encodeURIComponent(sessionId)}/sync`, {
        method: 'POST',
        token,
        body: {
          currentTime: Number(currentTime || 0),
          timeListened: Math.max(0, Number(timeListened || 0)),
          duration: Number(duration || 0)
        }
      });
      return true;
    },

    async closePlaybackSession(token, sessionId, { currentTime = 0, timeListened = 0, duration = 0 } = {}) {
      await request(`/api/session/${encodeURIComponent(sessionId)}/close`, {
        method: 'POST',
        token,
        body: {
          currentTime: Number(currentTime || 0),
          timeListened: Math.max(0, Number(timeListened || 0)),
          duration: Number(duration || 0)
        }
      });
      return true;
    },

    async streamAudioTrack(token, contentUrl, rangeHeader = null) {
      const cleanPath = String(contentUrl || '').trim();
      if (!cleanPath.startsWith('/') || cleanPath.includes('..')) {
        throw new AbsApiError('Invalid audio track path', 400);
      }

      const headers = { Authorization: `Bearer ${token}` };
      if (rangeHeader) headers.Range = rangeHeader;
      const opts = { method: 'GET', headers };

      const alreadyHasSubpath =
        rootWithoutSubpath !== root && cleanPath.toLowerCase().startsWith('/audiobookshelf/');
      const primaryUrl = alreadyHasSubpath
        ? `${rootWithoutSubpath}${cleanPath}`
        : `${root}${cleanPath}`;

      let res = await rawFetch(primaryUrl, opts);
      if (res.status === 404 && !alreadyHasSubpath && rootWithoutSubpath !== root) {
        res = await rawFetch(`${rootWithoutSubpath}${cleanPath}`, opts);
      }
      return res;
    },

    async getListeningStats(token) {
      const data = await request('/api/me/listening-stats', { token });
      const itemsObj = data?.items && typeof data.items === 'object' ? data.items : {};
      const topItems = Object.values(itemsObj)
        .map((entry) => ({
          itemId: entry.id || '',
          title: entry.mediaMetadata?.title || 'Untitled',
          author: entry.mediaMetadata?.authorName || '',
          timeListening: Number(entry.timeListening || 0)
        }))
        .sort((a, b) => b.timeListening - a.timeListening);

      return {
        totalTime: Number(data?.totalTime || 0),
        today: Number(data?.today || 0),
        days: data?.days && typeof data.days === 'object' ? data.days : {},
        dayOfWeek: data?.dayOfWeek && typeof data.dayOfWeek === 'object' ? data.dayOfWeek : {},
        topItems,
        recentSessions: Array.isArray(data?.recentSessions) ? data.recentSessions : []
      };
    },

    async getListeningSessions(token, { page = 0, itemsPerPage = 50 } = {}) {
      const safePage = Math.max(0, Number(page) || 0);
      const safeLimit = Math.max(1, Math.min(100, Number(itemsPerPage) || 50));
      const data = await request(
        `/api/me/listening-sessions?itemsPerPage=${safeLimit}&page=${safePage}`,
        { token }
      );
      const rawSessions = Array.isArray(data?.sessions) ? data.sessions : [];
      const sessions = rawSessions.map((s) => {
        const dev = s.deviceInfo || {};
        const clientName =
          dev.clientName || dev.deviceName || s.mediaPlayer || 'Audiobookshelf';
        const deviceParts = [dev.clientName, dev.osName || dev.browserName]
          .filter(Boolean)
          .filter((v, i, arr) => arr.indexOf(v) === i);
        return {
          sessionId: s.id || '',
          itemId: s.libraryItemId || '',
          title: s.displayTitle || s.mediaMetadata?.title || 'Untitled',
          author: s.displayAuthor || s.mediaMetadata?.authorName || '',
          duration: Number(s.duration || 0),
          timeListening: Number(s.timeListening || 0),
          startTime: Number(s.startTime || 0),
          currentTime: Number(s.currentTime || 0),
          startedAt: Number(s.startedAt || s.updatedAt || 0),
          updatedAt: Number(s.updatedAt || s.startedAt || 0),
          clientName,
          deviceLabel: deviceParts.join(' · ') || clientName,
          source: 'audiobookshelf'
        };
      });

      return {
        total: Number(data?.total ?? sessions.length),
        numPages: Number(data?.numPages ?? 1),
        page: Number(data?.page ?? safePage),
        itemsPerPage: Number(data?.itemsPerPage ?? safeLimit),
        sessions
      };
    }
  };
}
