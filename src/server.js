import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { config as defaultConfig } from './config.js';
import { createDatabase } from './db.js';
import { createAbsClient, AbsApiError, normalizeServerUrl } from './absClient.js';
import { createMockAbsClient } from './mockAbsClient.js';
import { syncItemRatingTag, VALID_TAG_SYNC_MODES } from './tagSync.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const COOKIE_NAME = 'abs_companion_sid';

function isValidHalfStar(val) {
  if (val === null || val === undefined || val === '') return true;
  const num = Number(val);
  if (!Number.isFinite(num)) return false;
  if (num < 0.5 || num > 5) return false;
  return Math.abs(num * 2 - Math.round(num * 2)) < 1e-9;
}

function normalizeMediaProgress(mp, fallbackDuration = 0) {
  if (!mp) {
    return {
      isFinished: false,
      isInProgress: false,
      hideFromContinueListening: false,
      progress: 0,
      currentTime: 0,
      duration: Number(fallbackDuration || 0),
      startedAt: null,
      finishedAt: null,
      lastUpdate: null
    };
  }
  const isFinished = Boolean(mp.isFinished);
  const hideFromContinueListening = Boolean(mp.hideFromContinueListening);
  const progress = Math.max(0, Math.min(1, Number(mp.progress || 0)));
  const currentTime = Math.max(0, Number(mp.currentTime || 0));
  const duration = Number(mp.duration || fallbackDuration || 0);
  // Treat a book as actively "In Progress" only if it is not finished, not dismissed
  // from Continue Listening, and has meaningful playback (>= 1% or >= 60s listened).
  const isInProgress =
    !isFinished &&
    !hideFromContinueListening &&
    (progress >= 0.01 || (currentTime >= 60 && progress > 0));

  return {
    isFinished,
    isInProgress,
    hideFromContinueListening,
    progress,
    currentTime,
    duration,
    startedAt: mp.startedAt || null,
    finishedAt: mp.finishedAt || null,
    lastUpdate: mp.lastUpdate || null
  };
}

function canUpdateAbsItems(session) {
  return Boolean(
    session?.permissions?.update ||
    session?.permissions?.admin ||
    session?.userType === 'root' ||
    session?.userType === 'admin'
  );
}

export function createApp({
  config = defaultConfig,
  db = createDatabase(config.dataDir),
  absClient: injectedAbsClient = null
} = {}) {
  const app = express();
  const mockClient = !injectedAbsClient && config.mockAbs ? createMockAbsClient() : null;
  const activePlaybackSessions = new Map(); // key: `${sid}:${absSessionId}` -> { userId, itemId, duration, tracks: Map<index, track>, updatedAt }
  let cachedClientUrl = '';
  let cachedClient = null;

  function getEffectiveServerConfig() {
    if (injectedAbsClient || mockClient) {
      const pub = config.absPublicUrl || config.absUrl || 'http://localhost:13378';
      return {
        configured: true,
        absUrl: config.absUrl || 'mock://abs',
        absPublicUrl: pub,
        source: config.mockAbs ? 'mock' : 'env'
      };
    }
    if (config.absUrl) {
      return {
        configured: true,
        absUrl: config.absUrl,
        absPublicUrl: config.absPublicUrl || config.absUrl,
        source: 'env'
      };
    }
    const saved = db.getServerConfig();
    if (saved.absUrl) {
      return {
        configured: true,
        absUrl: saved.absUrl,
        absPublicUrl: saved.absPublicUrl || saved.absUrl,
        source: 'db'
      };
    }
    return {
      configured: false,
      absUrl: '',
      absPublicUrl: '',
      source: 'none'
    };
  }

  function getAbsClient() {
    if (injectedAbsClient) return injectedAbsClient;
    if (mockClient) return mockClient;
    const effective = getEffectiveServerConfig();
    if (!effective.configured) {
      throw new AbsApiError(
        'Audiobookshelf server is not configured yet. Complete the initial setup first.',
        503
      );
    }
    if (!cachedClient || cachedClientUrl !== effective.absUrl) {
      cachedClientUrl = effective.absUrl;
      cachedClient = createAbsClient(effective.absUrl);
    }
    return cachedClient;
  }

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Basic security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  function setSessionCookie(res, sid, expiresAt) {
    res.cookie(COOKIE_NAME, sid, {
      httpOnly: true,
      sameSite: 'lax',
      secure: Boolean(config.cookieSecure),
      expires: new Date(expiresAt),
      path: '/'
    });
  }

  function extractSessionId(req) {
    const authHeader = req.headers?.authorization || '';
    if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) return token;
    }
    return req.cookies?.[COOKIE_NAME] || null;
  }

  function requireAuth(req, res, next) {
    const sid = extractSessionId(req);
    const session = db.getSession(sid);
    if (!session) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    req.session = session;
    return next();
  }

  function asyncRoute(fn) {
    return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  }

  // Health & public config
  app.get('/api/health', (_req, res) => {
    const effective = getEffectiveServerConfig();
    res.json({
      ok: true,
      configured: effective.configured,
      configSource: effective.source,
      appTitle: config.appTitle,
      absPublicUrl: effective.absPublicUrl,
      mockAbs: Boolean(config.mockAbs)
    });
  });

  // First-run setup: test connectivity to an Audiobookshelf server
  // Allowed when unconfigured OR for an authenticated ABS admin
  app.post(
    '/api/setup/test',
    asyncRoute(async (req, res) => {
      const effective = getEffectiveServerConfig();
      if (effective.configured) {
        const sid = req.cookies?.[COOKIE_NAME];
        const session = db.getSession(sid);
        if (!session || !canUpdateAbsItems(session)) {
          return res.status(403).json({
            error: 'Server is already configured. Sign in with an Audiobookshelf admin account to test a new URL.'
          });
        }
      }

      const absUrl = normalizeServerUrl(req.body?.absUrl);
      const absPublicUrl = req.body?.absPublicUrl && String(req.body.absPublicUrl).trim()
        ? normalizeServerUrl(req.body.absPublicUrl)
        : absUrl;

      const probe = createAbsClient(absUrl);
      await probe.ping();

      res.json({ ok: true, absUrl, absPublicUrl });
    })
  );

  // First-run setup: save initial Audiobookshelf server URL (one-time, locked once configured)
  app.post(
    '/api/setup',
    asyncRoute(async (req, res) => {
      const effective = getEffectiveServerConfig();
      if (effective.configured) {
        return res.status(409).json({
          error: 'Audiobookshelf server is already configured. An admin can change it from Settings.'
        });
      }

      const absUrl = normalizeServerUrl(req.body?.absUrl);
      const absPublicUrl = req.body?.absPublicUrl && String(req.body.absPublicUrl).trim()
        ? normalizeServerUrl(req.body.absPublicUrl)
        : absUrl;

      const probe = createAbsClient(absUrl);
      await probe.ping();

      const saved = db.setServerConfig({ absUrl, absPublicUrl });
      cachedClient = null;
      cachedClientUrl = '';

      res.json({
        ok: true,
        configured: true,
        absUrl: saved.absUrl,
        absPublicUrl: saved.absPublicUrl
      });
    })
  );

  // Auth: login with ABS username+password OR ABS API token
  app.post(
    '/api/auth/login',
    asyncRoute(async (req, res) => {
      const client = getAbsClient();
      const effective = getEffectiveServerConfig();
      const { username, password, token } = req.body || {};
      let authPayload;
      let absToken;

      if (token && String(token).trim()) {
        absToken = String(token).trim();
        authPayload = await client.authorize(absToken);
      } else {
        if (!username || !password) {
          return res.status(400).json({ error: 'Username and password (or an API token) are required' });
        }
        authPayload = await client.login(String(username).trim(), String(password));
        absToken = authPayload.user.token;
      }

      const absUser = authPayload.user;
      const userRow = db.upsertUser(absUser);
      const { sid, expiresAt } = db.createSession({
        user: absUser,
        absToken,
        ttlDays: config.sessionTtlDays
      });

      // Import already-finished books from ABS progress
      db.syncAbsFinishedListens(absUser.id, absUser.mediaProgress || []);

      setSessionCookie(res, sid, expiresAt);
      const session = db.getSession(sid);

      res.json({
        sessionToken: sid,
        user: {
          id: absUser.id,
          username: absUser.username,
          type: absUser.type || 'user',
          canUpdateAbs: canUpdateAbsItems(session),
          tagSyncMode: userRow.tag_sync_mode,
          externalLinks: db.getUserExternalLinks(absUser.id)
        },
        defaultLibraryId: authPayload.userDefaultLibraryId || null,
        absPublicUrl: effective.absPublicUrl,
        mockAbs: Boolean(config.mockAbs)
      });
    })
  );

  app.post('/api/auth/logout', (req, res) => {
    const sid = extractSessionId(req);
    db.deleteSession(sid);
    res.clearCookie(COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  });

  app.get(
    '/api/auth/me',
    requireAuth,
    asyncRoute(async (req, res) => {
      const client = getAbsClient();
      const effective = getEffectiveServerConfig();
      let authPayload;
      try {
        authPayload = await client.authorize(req.session.absToken);
      } catch (err) {
        if (err instanceof AbsApiError && err.status === 401) {
          db.deleteSession(req.session.sid);
          res.clearCookie(COOKIE_NAME, { path: '/' });
          return res.status(401).json({ error: 'Audiobookshelf session expired; please sign in again.' });
        }
        throw err;
      }

      const absUser = authPayload.user;
      const userRow = db.upsertUser(absUser);
      db.refreshSession(req.session.sid, absUser, config.sessionTtlDays);
      db.syncAbsFinishedListens(absUser.id, absUser.mediaProgress || []);

      const freshSession = db.getSession(req.session.sid);
      res.json({
        user: {
          id: absUser.id,
          username: absUser.username,
          type: absUser.type || 'user',
          canUpdateAbs: canUpdateAbsItems(freshSession),
          tagSyncMode: userRow.tag_sync_mode,
          externalLinks: db.getUserExternalLinks(absUser.id)
        },
        defaultLibraryId: authPayload.userDefaultLibraryId || null,
        absPublicUrl: effective.absPublicUrl,
        appTitle: config.appTitle,
        mockAbs: Boolean(config.mockAbs)
      });
    })
  );

  // Libraries
  app.get(
    '/api/libraries',
    requireAuth,
    asyncRoute(async (req, res) => {
      const libraries = await getAbsClient().getLibraries(req.session.absToken);
      res.json({ libraries });
    })
  );

  // Library items merged with ABS progress + Companion ratings & listens
  app.get(
    '/api/libraries/:libraryId/items',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { libraryId } = req.params;
      const client = getAbsClient();
      const [items, authPayload] = await Promise.all([
        client.getLibraryItems(req.session.absToken, libraryId),
        client.authorize(req.session.absToken)
      ]);

      const mediaProgress = authPayload?.user?.mediaProgress || [];
      const durationById = new Map(items.map((i) => [i.id, i.duration]));

      // Cache book metadata for stats/activity and sync newly finished ABS items
      db.upsertBookCacheBatch(items);
      const newlyImportedListens = db.syncAbsFinishedListens(
        req.session.userId,
        mediaProgress,
        durationById
      );

      const progressMap = new Map();
      for (const mp of mediaProgress) {
        if (mp && mp.libraryItemId && !mp.episodeId) {
          progressMap.set(
            mp.libraryItemId,
            normalizeMediaProgress(mp, durationById.get(mp.libraryItemId) || 0)
          );
        }
      }

      const myRatingsMap = new Map(
        db.getAllUserRatings(req.session.userId).map((r) => [r.item_id, r])
      );
      const householdMap = db.getAllRatingAggregatesMap();
      const listenCountsMap = db.getUserListenCountsMap(req.session.userId);

      const merged = items.map((item) => {
        const prog = progressMap.get(item.id) || normalizeMediaProgress(null, item.duration);
        const myRow = myRatingsMap.get(item.id);
        const agg = householdMap.get(item.id) || {
          avgRating: null,
          ratingCount: 0,
          publicReviewCount: 0
        };
        const listenInfo = listenCountsMap.get(item.id) || {
          listenCount: 0,
          lastFinishedAt: null
        };

        return {
          ...item,
          progress: prog,
          myRating: myRow
            ? {
                rating: myRow.rating,
                review: myRow.review,
                isPrivate: Boolean(myRow.is_private),
                updatedAt: myRow.updated_at
              }
            : null,
          household: agg,
          myListens: listenInfo
        };
      });

      res.json({
        libraryId,
        total: merged.length,
        newlyImportedListens,
        items: merged
      });
    })
  );

  // Single book details (with household reviews & listen history)
  app.get(
    '/api/items/:itemId',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { itemId } = req.params;
      const client = getAbsClient();
      const effective = getEffectiveServerConfig();
      const [item, authPayload] = await Promise.all([
        client.getItem(req.session.absToken, itemId),
        client.authorize(req.session.absToken)
      ]);

      db.upsertBookCacheBatch([item]);

      const mediaProgress = authPayload?.user?.mediaProgress || [];
      const durationById = new Map([[item.id, item.duration]]);
      db.syncAbsFinishedListens(req.session.userId, mediaProgress, durationById);

      const mp = mediaProgress.find((p) => p.libraryItemId === itemId && !p.episodeId);
      const progress = normalizeMediaProgress(mp, item.duration);

      const myRow = db.getUserRating(req.session.userId, itemId);
      const householdRatings = db.getItemRatings(itemId, req.session.userId);
      const household = db.getItemRatingAggregate(itemId);
      const myListens = db.getItemListensForUser(req.session.userId, itemId);
      const allListens = db.getItemListensAllUsers(itemId);

      // Pull per-book Audiobookshelf playback sessions when ABS API history is enabled
      let absSessions = [];
      const absApiPrefs = db.getUserAbsApiPrefs(req.session.userId);
      if (absApiPrefs.absHistoryEnabled && typeof client.getListeningSessions === 'function') {
        try {
          const histToken = absApiPrefs.absApiToken || req.session.absToken;
          const sessRes = await client.getListeningSessions(histToken, { page: 0, itemsPerPage: 100 });
          absSessions = (sessRes.sessions || []).filter((s) => s.itemId === itemId);
        } catch {
          // Non-fatal: keep book details working even if ABS history endpoint is unavailable
        }
      }

      res.json({
        item,
        progress,
        myRating: myRow
          ? {
              rating: myRow.rating,
              review: myRow.review,
              isPrivate: Boolean(myRow.is_private),
              updatedAt: myRow.updated_at
            }
          : null,
        household,
        householdRatings,
        myListens,
        absSessions,
        householdListens: allListens.map((l) => ({
          id: l.id,
          userId: l.user_id,
          username: l.username || l.user_id,
          finishedAt: l.finished_at,
          source: l.source,
          notes: l.user_id === req.session.userId ? l.notes : '',
          isOwn: l.user_id === req.session.userId
        })),
        absItemUrl: `${effective.absPublicUrl}/item/${encodeURIComponent(itemId)}`
      });
    })
  );

  // Proxy cover image from ABS so the browser never receives the raw ABS token
  app.get(
    '/api/abs/cover/:itemId',
    requireAuth,
    asyncRoute(async (req, res) => {
      const cover = await getAbsClient().fetchCover(req.session.absToken, req.params.itemId);
      if (!cover) {
        return res.status(404).end();
      }
      res.setHeader('Content-Type', cover.contentType);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(cover.buffer);
    })
  );

  // Start an Audiobookshelf playback session & return proxied track URLs (no files copied)
  app.post(
    '/api/items/:itemId/play',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { itemId } = req.params;
      const client = getAbsClient();
      const sessionData = await client.startPlaybackSession(req.session.absToken, itemId, {
        deviceInfo: {
          deviceId: `abs-companion-${req.session.userId}`,
          clientName: 'ABS Companion Web'
        },
        supportedMimeTypes: req.body?.supportedMimeTypes
      });

      const trackMap = new Map();
      const tracks = sessionData.audioTracks.map((t) => {
        trackMap.set(String(t.index), t);
        return {
          index: t.index,
          startOffset: t.startOffset,
          duration: t.duration,
          title: t.title,
          mimeType: t.mimeType,
          streamUrl: `/api/playback/${encodeURIComponent(sessionData.sessionId)}/track/${encodeURIComponent(t.index)}`
        };
      });

      // Prune stale playback sessions older than 24h
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      for (const [k, v] of activePlaybackSessions.entries()) {
        if (v.updatedAt < cutoff) activePlaybackSessions.delete(k);
      }

      const key = `${req.session.sid}:${sessionData.sessionId}`;
      activePlaybackSessions.set(key, {
        userId: req.session.userId,
        itemId: sessionData.libraryItemId,
        duration: sessionData.duration,
        tracks: trackMap,
        updatedAt: Date.now()
      });

      res.json({
        sessionId: sessionData.sessionId,
        libraryItemId: sessionData.libraryItemId,
        displayTitle: sessionData.displayTitle,
        displayAuthor: sessionData.displayAuthor,
        duration: sessionData.duration,
        currentTime: sessionData.currentTime,
        chapters: sessionData.chapters,
        tracks
      });
    })
  );

  // Stream audio bytes directly from Audiobookshelf with Range support (zero disk storage)
  app.get(
    '/api/playback/:sessionId/track/:trackIndex',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { sessionId, trackIndex } = req.params;
      const key = `${req.session.sid}:${sessionId}`;
      const record = activePlaybackSessions.get(key);
      if (!record) {
        return res.status(404).json({ error: 'Playback session not found or expired' });
      }
      const track = record.tracks.get(String(trackIndex));
      if (!track || !track.contentUrl) {
        return res.status(404).json({ error: 'Audio track not found in session' });
      }
      record.updatedAt = Date.now();

      const upstream = await getAbsClient().streamAudioTrack(
        req.session.absToken,
        track.contentUrl,
        req.headers.range || null
      );

      if (!upstream.ok && upstream.status !== 206) {
        return res.status(upstream.status).end();
      }

      res.status(upstream.status);
      const forwardHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag'];
      for (const h of forwardHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (!upstream.headers.get('accept-ranges')) {
        res.setHeader('Accept-Ranges', 'bytes');
      }
      res.setHeader('Cache-Control', 'private, no-store');

      if (!upstream.body) {
        return res.end();
      }

      const nodeStream = Readable.fromWeb(upstream.body);
      req.on('close', () => {
        try {
          nodeStream.destroy();
        } catch {
          // ignore
        }
      });
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    })
  );

  // Sync active playback progress back to Audiobookshelf (with direct updateProgress fallback if session expired)
  app.post(
    '/api/playback/:sessionId/sync',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { sessionId } = req.params;
      const { currentTime = 0, timeListened = 0, duration = 0, itemId = null } = req.body || {};
      const key = `${req.session.sid}:${sessionId}`;
      const record = activePlaybackSessions.get(key);
      if (record) record.updatedAt = Date.now();

      const cur = Math.max(0, Number(currentTime || 0));
      const dur = Math.max(0, Number(duration || record?.duration || 0));
      const targetItemId = record?.itemId || (itemId ? String(itemId) : null);

      try {
        await getAbsClient().syncPlaybackSession(req.session.absToken, sessionId, {
          currentTime: cur,
          timeListened: Math.max(0, Number(timeListened || 0)),
          duration: dur
        });
      } catch (err) {
        if (!targetItemId || cur <= 1) throw err;
        const pct = dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0;
        await getAbsClient().updateProgress(req.session.absToken, targetItemId, {
          isFinished: dur > 0 && cur >= dur - 2,
          progress: pct,
          currentTime: cur,
          duration: dur,
          hideFromContinueListening: false
        });
      }

      res.json({ ok: true });
    })
  );

  // Close active playback session in Audiobookshelf (with direct updateProgress fallback)
  app.post(
    '/api/playback/:sessionId/close',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { sessionId } = req.params;
      const { currentTime = 0, timeListened = 0, duration = 0, itemId = null } = req.body || {};
      const key = `${req.session.sid}:${sessionId}`;
      const record = activePlaybackSessions.get(key);
      activePlaybackSessions.delete(key);

      const cur = Math.max(0, Number(currentTime || 0));
      const dur = Math.max(0, Number(duration || record?.duration || 0));
      const targetItemId = record?.itemId || (itemId ? String(itemId) : null);

      try {
        await getAbsClient().closePlaybackSession(req.session.absToken, sessionId, {
          currentTime: cur,
          timeListened: Math.max(0, Number(timeListened || 0)),
          duration: dur
        });
      } catch {
        if (targetItemId && cur > 0) {
          const pct = dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0;
          await getAbsClient()
            .updateProgress(req.session.absToken, targetItemId, {
              isFinished: dur > 0 && cur >= dur - 2,
              progress: pct,
              currentTime: cur,
              duration: dur,
              hideFromContinueListening: false
            })
            .catch(() => {});
        }
      }

      res.json({ ok: true });
    })
  );

  // Save / update / clear rating & review
  app.put(
    '/api/items/:itemId/rating',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { itemId } = req.params;
      const { rating, review, isPrivate } = req.body || {};

      if (!isValidHalfStar(rating)) {
        return res.status(400).json({
          error: 'Rating must be between 0.5 and 5.0 in 0.5 increments (or null to clear)'
        });
      }

      const existing = db.getUserRating(req.session.userId, itemId);
      const nextRating =
        rating === undefined
          ? existing?.rating ?? null
          : rating === null || rating === ''
            ? null
            : Math.round(Number(rating) * 2) / 2;
      const nextReview = review === undefined ? existing?.review || '' : String(review);
      const nextPrivate =
        isPrivate === undefined ? Boolean(existing?.is_private) : Boolean(isPrivate);

      const saved = db.saveRating({
        userId: req.session.userId,
        itemId,
        rating: nextRating,
        review: nextReview,
        isPrivate: nextPrivate
      });

      // Optionally sync rating tag back to Audiobookshelf
      let tagSync = { synced: false, reason: 'disabled' };
      try {
        tagSync = await syncItemRatingTag({
          absClient: getAbsClient(),
          db,
          session: req.session,
          itemId
        });
      } catch (err) {
        tagSync = { synced: false, error: err.message };
      }

      res.json({
        myRating: saved
          ? {
              rating: saved.rating,
              review: saved.review,
              isPrivate: Boolean(saved.is_private),
              updatedAt: saved.updated_at
            }
          : null,
        household: db.getItemRatingAggregate(itemId),
        householdRatings: db.getItemRatings(itemId, req.session.userId),
        tagSync
      });
    })
  );

  // Two-way finished/unfinished progress sync with Audiobookshelf
  app.post(
    '/api/items/:itemId/progress',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { itemId } = req.params;
      const {
        isFinished,
        finishedAt,
        logListen = true,
        notes = '',
        reset = false,
        currentTime: bodyCurrentTime,
        duration: bodyDuration
      } = req.body || {};
      const resetFlag = Boolean(reset);
      const finishedFlag = resetFlag ? false : Boolean(isFinished);
      const hasExplicitPosition =
        !resetFlag &&
        !finishedFlag &&
        bodyCurrentTime !== undefined &&
        bodyCurrentTime !== null &&
        Number.isFinite(Number(bodyCurrentTime)) &&
        Number(bodyCurrentTime) > 1;
      const cached = db.getBookCache(itemId);
      let duration = Number(bodyDuration || cached?.duration || 0);

      if (!duration) {
        try {
          const item = await getAbsClient().getItem(req.session.absToken, itemId);
          db.upsertBookCacheBatch([item]);
          duration = item.duration || 0;
        } catch {
          // Proceed with 0 duration if ABS item lookup fails
        }
      }

      const explicitCur = hasExplicitPosition ? Math.max(0, Number(bodyCurrentTime)) : 0;
      const explicitPct = hasExplicitPosition && duration > 0
        ? Math.max(0, Math.min(1, explicitCur / duration))
        : 0;
      const finishedTs = finishedFlag ? Number(finishedAt) || Date.now() : null;
      const payload = finishedFlag
        ? {
            isFinished: true,
            progress: 1,
            currentTime: duration,
            duration,
            hideFromContinueListening: false,
            finishedAt: finishedTs
          }
        : hasExplicitPosition
          ? {
              isFinished: false,
              progress: explicitPct,
              currentTime: explicitCur,
              duration,
              hideFromContinueListening: false,
              finishedAt: null
            }
          : {
              isFinished: false,
              progress: 0,
              currentTime: 0,
              duration,
              hideFromContinueListening: resetFlag,
              finishedAt: null
            };

      await getAbsClient().updateProgress(req.session.absToken, itemId, payload);

      let addedListen = null;
      if (finishedFlag && logListen) {
        const existing = db.getItemListensForUser(req.session.userId, itemId);
        const recentSameDay = existing.some(
          (l) => Math.abs(l.finished_at - finishedTs) < 5 * 60 * 1000
        );
        if (!recentSameDay) {
          addedListen = db.addListen({
            userId: req.session.userId,
            itemId,
            finishedAt: finishedTs,
            source: existing.length > 0 ? 'relisten' : 'manual',
            notes,
            durationSec: duration
          });
        }
      }

      res.json({
        progress: {
          isFinished: finishedFlag,
          isInProgress: hasExplicitPosition && (explicitPct >= 0.01 || explicitCur >= 60),
          hideFromContinueListening: resetFlag,
          progress: finishedFlag ? 1 : explicitPct,
          currentTime: finishedFlag ? duration : explicitCur,
          duration,
          finishedAt: finishedTs,
          lastUpdate: Date.now()
        },
        addedListen,
        myListens: db.getItemListensForUser(req.session.userId, itemId)
      });
    })
  );

  // Listen history (manual finishes & re-listens)
  app.post(
    '/api/items/:itemId/listens',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { itemId } = req.params;
      const { finishedAt, notes = '', syncToAbs = false } = req.body || {};
      const ts = Number(finishedAt) || Date.now();

      const cached = db.getBookCache(itemId);
      const duration = cached?.duration || 0;
      const existing = db.getItemListensForUser(req.session.userId, itemId);

      const listen = db.addListen({
        userId: req.session.userId,
        itemId,
        finishedAt: ts,
        source: existing.length > 0 ? 'relisten' : 'manual',
        notes,
        durationSec: duration
      });

      if (syncToAbs) {
        await getAbsClient().updateProgress(req.session.absToken, itemId, {
          isFinished: true,
          progress: 1,
          currentTime: duration,
          duration,
          finishedAt: ts
        });
      }

      res.status(201).json({
        listen,
        myListens: db.getItemListensForUser(req.session.userId, itemId)
      });
    })
  );

  app.patch(
    '/api/listens/:listenId',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { finishedAt, notes } = req.body || {};
      const updated = db.updateListen({
        id: req.params.listenId,
        userId: req.session.userId,
        finishedAt,
        notes
      });
      if (!updated) {
        return res.status(404).json({ error: 'Listen entry not found' });
      }
      res.json({ listen: updated });
    })
  );

  app.delete(
    '/api/listens/:listenId',
    requireAuth,
    asyncRoute(async (req, res) => {
      const deleted = db.deleteListen(req.params.listenId, req.session.userId);
      if (!deleted) {
        return res.status(404).json({ error: 'Listen entry not found' });
      }
      res.json({ ok: true });
    })
  );

  // Activity feed (household or personal)
  app.get(
    '/api/activity',
    requireAuth,
    asyncRoute(async (req, res) => {
      const scope = req.query.scope === 'me' ? 'me' : 'all';
      const limit = Number(req.query.limit || 60);
      const events = db.getRecentActivity({
        viewerUserId: req.session.userId,
        scope,
        limit
      });
      res.json({ scope, events });
    })
  );

  // Stats dashboard
  app.get(
    '/api/stats',
    requireAuth,
    asyncRoute(async (req, res) => {
      const scope = req.query.scope === 'household' ? 'household' : 'me';
      const year = req.query.year && req.query.year !== 'all' ? String(req.query.year) : 'all';
      const stats = db.getStats({
        scope,
        userId: req.session.userId,
        year
      });
      res.json(stats);
    })
  );

  // Year in Review (combines Companion books/ratings/community + ABS API listening habits)
  app.get(
    '/api/year-in-review',
    requireAuth,
    asyncRoute(async (req, res) => {
      const currentYear = new Date().getFullYear();
      const targetYear = Math.max(2000, Math.min(2100, Number(req.query.year) || currentYear));
      const yearStr = String(targetYear);

      const userId = req.session.userId;
      const allUserListens = db.getAllUserListens(userId);
      const allUserRatings = db.getAllUserRatings(userId);
      const bookCacheMap = new Map(db.getAllBookCache().map((b) => [b.item_id, b]));
      const communityStats = db.getStats({ scope: 'household', userId, year: yearStr });

      // Collect available years from Companion listens/ratings + ABS days
      const yearsSet = new Set([currentYear, targetYear]);
      for (const l of allUserListens) {
        if (l.finished_at) yearsSet.add(new Date(l.finished_at).getFullYear());
      }
      for (const r of allUserRatings) {
        if (r.updated_at) yearsSet.add(new Date(r.updated_at).getFullYear());
      }

      // Pull Audiobookshelf API stats & sessions when enabled
      const absPrefs = db.getUserAbsApiPrefs(userId);
      let hasAbsData = false;
      let absStats = null;
      let absSessions = [];

      if (absPrefs.absHistoryEnabled) {
        try {
          const client = getAbsClient();
          const token = absPrefs.absApiToken || req.session.absToken;
          absStats = await client.getListeningStats(token);
          hasAbsData = true;
          for (const dateKey of Object.keys(absStats.days || {})) {
            const y = Number(dateKey.slice(0, 4));
            if (Number.isFinite(y) && y >= 2000) yearsSet.add(y);
          }

          // Paginate up to 5 pages (500 sessions) to cover a full year of playback sessions
          for (let page = 0; page < 5; page += 1) {
            const batch = await client.getListeningSessions(token, { page, itemsPerPage: 100 });
            const list = batch.sessions || [];
            if (list.length === 0) break;
            absSessions = absSessions.concat(list);
            const oldest = list[list.length - 1];
            const oldestYear = oldest?.startedAt ? new Date(oldest.startedAt).getFullYear() : targetYear;
            if (oldestYear < targetYear || page + 1 >= (batch.numPages || 1)) break;
          }
        } catch {
          hasAbsData = false;
        }
      }

      // --- 1. HABITS VIEW (from ABS API daily totals & sessions for targetYear) ---
      const heatmap = {};
      const monthlyHoursSec = new Array(12).fill(0);
      const dayOfWeekSec = {
        Monday: 0,
        Tuesday: 0,
        Wednesday: 0,
        Thursday: 0,
        Friday: 0,
        Saturday: 0,
        Sunday: 0
      };
      const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

      let totalAbsSec = 0;
      let biggestDay = null;

      if (absStats?.days) {
        for (const [dateKey, rawSec] of Object.entries(absStats.days)) {
          if (!dateKey.startsWith(`${yearStr}-`)) continue;
          const sec = Math.max(0, Number(rawSec || 0));
          if (sec <= 0) continue;
          heatmap[dateKey] = sec;
          totalAbsSec += sec;

          const monthIdx = Number(dateKey.slice(5, 7)) - 1;
          if (monthIdx >= 0 && monthIdx < 12) monthlyHoursSec[monthIdx] += sec;

          const d = new Date(`${dateKey}T12:00:00Z`);
          if (!Number.isNaN(d.getTime())) {
            const dayName = weekdayNames[d.getUTCDay()];
            dayOfWeekSec[dayName] += sec;
          }

          if (!biggestDay || sec > biggestDay.seconds) {
            biggestDay = {
              date: dateKey,
              seconds: sec,
              hours: Math.round((sec / 3600) * 10) / 10,
              minutes: Math.round(sec / 60)
            };
          }
        }
      }

      // Compute longest consecutive listening streak in targetYear
      const activeDateKeys = Object.keys(heatmap).sort();
      let longestStreak = 0;
      let curStreak = 0;
      let prevDayNum = null;
      for (const dk of activeDateKeys) {
        const dayNum = Math.floor(Date.parse(`${dk}T00:00:00Z`) / 86400000);
        if (prevDayNum !== null && dayNum === prevDayNum + 1) {
          curStreak += 1;
        } else {
          curStreak = 1;
        }
        if (curStreak > longestStreak) longestStreak = curStreak;
        prevDayNum = dayNum;
      }

      // Filter ABS sessions to targetYear for time-of-day & device breakdown
      const yearSessions = absSessions.filter((s) => {
        const ts = s.startedAt || s.updatedAt;
        return ts && new Date(ts).getFullYear() === targetYear;
      });

      const timeOfDay = { morning: 0, afternoon: 0, evening: 0, night: 0 };
      const deviceMap = new Map();
      for (const s of yearSessions) {
        const sec = Math.max(0, Number(s.timeListening || 0));
        const hr = new Date(s.startedAt || s.updatedAt).getHours();
        if (hr >= 5 && hr < 12) timeOfDay.morning += sec;
        else if (hr >= 12 && hr < 17) timeOfDay.afternoon += sec;
        else if (hr >= 17 && hr < 22) timeOfDay.evening += sec;
        else timeOfDay.night += sec;

        const dev = s.clientName || 'Audiobookshelf';
        const cur = deviceMap.get(dev) || { name: dev, seconds: 0, sessions: 0 };
        cur.seconds += sec;
        cur.sessions += 1;
        deviceMap.set(dev, cur);
      }

      const devices = Array.from(deviceMap.values())
        .map((d) => ({
          name: d.name,
          hours: Math.round((d.seconds / 3600) * 10) / 10,
          sessions: d.sessions
        }))
        .sort((a, b) => b.hours - a.hours || b.sessions - a.sessions);

      const todEntries = Object.entries(timeOfDay).sort((a, b) => b[1] - a[1]);
      const topTodKey = todEntries[0]?.[1] > 0 ? todEntries[0][0] : null;
      const personalityMap = {
        morning: { title: 'Early Bird Listener', desc: 'You log most of your listening hours in the morning.' },
        afternoon: { title: 'Midday Multitasker', desc: 'Afternoons are your prime audiobook hours.' },
        evening: { title: 'Evening Unwinder', desc: 'You love settling into a story in the evening.' },
        night: { title: 'Night Owl Listener', desc: 'Late-night chapters are where you do your best listening.' }
      };
      const listenerPersonality = topTodKey
        ? personalityMap[topTodKey]
        : { title: 'Steady Listener', desc: 'Your listening is balanced across the day.' };

      const favoriteDayEntry = Object.entries(dayOfWeekSec).sort((a, b) => b[1] - a[1])[0];
      const favoriteDay = favoriteDayEntry && favoriteDayEntry[1] > 0 ? favoriteDayEntry[0] : null;

      // --- 2. BOOKS & SERVER VIEW (from Companion listens, ratings & book_cache for targetYear) ---
      const yearListens = allUserListens.filter(
        (l) => l.finished_at && new Date(l.finished_at).getFullYear() === targetYear
      );
      const yearRatings = allUserRatings.filter(
        (r) => r.rating !== null && r.updated_at && new Date(r.updated_at).getFullYear() === targetYear
      );

      const monthlyFinishes = new Array(12).fill(0);
      const uniqueBookIds = new Set();
      const listenCountByBook = new Map();
      const authorMap = new Map();
      const narratorMap = new Map();
      const seriesMap = new Map();

      let totalBookDurationSec = 0;
      let longestBook = null;
      let shortestBook = null;

      for (const l of yearListens) {
        const m = new Date(l.finished_at).getMonth();
        if (m >= 0 && m < 12) monthlyFinishes[m] += 1;

        const book = bookCacheMap.get(l.item_id);
        const dur = Number(l.duration_sec || book?.duration || 0);
        totalBookDurationSec += dur;
        uniqueBookIds.add(l.item_id);
        listenCountByBook.set(l.item_id, (listenCountByBook.get(l.item_id) || 0) + 1);

        const title = book?.title || l.item_id;
        const author = book?.author || 'Unknown Author';
        const narrator = book?.narrator || '';
        const seriesRaw = book?.series || '';

        if (dur > 0) {
          if (!longestBook || dur > longestBook.duration) {
            longestBook = { itemId: l.item_id, title, author, duration: dur };
          }
          if (!shortestBook || dur < shortestBook.duration) {
            shortestBook = { itemId: l.item_id, title, author, duration: dur };
          }
        }

        // Aggregate authors
        for (const aName of author.split(/,\s*/).map((x) => x.trim()).filter(Boolean)) {
          const cur = authorMap.get(aName) || { name: aName, books: 0, seconds: 0 };
          cur.books += 1;
          cur.seconds += dur;
          authorMap.set(aName, cur);
        }

        // Aggregate narrators
        if (narrator) {
          for (const nName of narrator.split(/,\s*/).map((x) => x.trim()).filter(Boolean)) {
            const cur = narratorMap.get(nName) || { name: nName, books: 0, seconds: 0 };
            cur.books += 1;
            cur.seconds += dur;
            narratorMap.set(nName, cur);
          }
        }

        // Aggregate series (strip "#1" sequence suffix)
        if (seriesRaw) {
          for (const part of seriesRaw.split(/,\s*/).map((x) => x.trim()).filter(Boolean)) {
            const baseSeries = part.replace(/\s+#[^#]+$/, '').trim();
            if (!baseSeries) continue;
            const cur = seriesMap.get(baseSeries) || { name: baseSeries, books: 0, seconds: 0 };
            cur.books += 1;
            cur.seconds += dur;
            seriesMap.set(baseSeries, cur);
          }
        }
      }

      const mapToRanked = (map, limit = 6) =>
        Array.from(map.values())
          .map((x) => ({
            name: x.name,
            books: x.books,
            hours: Math.round((x.seconds / 3600) * 10) / 10
          }))
          .sort((a, b) => b.books - a.books || b.hours - a.hours)
          .slice(0, limit);

      const avgRating =
        yearRatings.length > 0
          ? Math.round((yearRatings.reduce((sum, r) => sum + Number(r.rating), 0) / yearRatings.length) * 100) / 100
          : null;

      const criticBadge =
        avgRating === null
          ? { title: 'Fresh Critic', desc: 'Rate books to unlock your critic profile.' }
          : avgRating >= 4.4
            ? { title: '5-Star Enthusiast', desc: 'You pick winners and love giving high marks.' }
            : avgRating >= 3.7
              ? { title: 'Balanced Reviewer', desc: 'Generous when earned, honest when it misses.' }
              : { title: 'Discerning Critic', desc: 'High standards — a 5-star from you really means something.' };

      const ratingBins = [];
      for (let star = 5.0; star >= 0.5; star -= 0.5) {
        const count = yearRatings.filter((r) => Math.abs(Number(r.rating) - star) < 0.01).length;
        ratingBins.push({ star, count });
      }

      const hallOfFame = [...yearRatings]
        .sort((a, b) => Number(b.rating) - Number(a.rating) || Number(b.updated_at || 0) - Number(a.updated_at || 0))
        .slice(0, 8)
        .map((r) => {
          const b = bookCacheMap.get(r.item_id);
          return {
            itemId: r.item_id,
            title: b?.title || r.item_id,
            author: b?.author || '',
            rating: Number(r.rating),
            review: r.is_private ? '' : (r.review || '').slice(0, 180)
          };
        });

      const mostRelistened = Array.from(listenCountByBook.entries())
        .filter(([, count]) => count > 1)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([itemId, count]) => {
          const b = bookCacheMap.get(itemId);
          return { itemId, title: b?.title || itemId, author: b?.author || '', count };
        });

      // Collect up to 10 distinct showcase book covers for the infographic hero mosaic
      const showcaseCovers = [];
      const seenShowcase = new Set();
      const pushShowcase = (itemId, extra = {}) => {
        if (!itemId || seenShowcase.has(itemId) || showcaseCovers.length >= 10) return;
        const b = bookCacheMap.get(itemId);
        seenShowcase.add(itemId);
        showcaseCovers.push({
          itemId,
          title: extra.title || b?.title || itemId,
          author: extra.author || b?.author || '',
          rating: extra.rating ?? null
        });
      };

      for (const hItem of hallOfFame) pushShowcase(hItem.itemId, hItem);
      const sortedYearListens = [...yearListens].sort((a, b) => Number(b.finished_at || 0) - Number(a.finished_at || 0));
      for (const l of sortedYearListens) pushShowcase(l.item_id);
      const sessionSecByBook = new Map();
      for (const s of yearSessions) {
        if (!s.libraryItemId) continue;
        sessionSecByBook.set(s.libraryItemId, (sessionSecByBook.get(s.libraryItemId) || 0) + Math.max(0, Number(s.timeListening || 0)));
      }
      for (const [itemId] of Array.from(sessionSecByBook.entries()).sort((a, b) => b[1] - a[1])) {
        pushShowcase(itemId);
      }
      for (const cItem of communityStats.topRated || []) {
        pushShowcase(cItem.itemId, { title: cItem.title, author: cItem.author, rating: cItem.rating });
      }

      // Secondary collage covers (up to 8 books finished/listened in targetYear)
      const recentFinishedCovers = [];
      const seenRecent = new Set();
      const pushRecent = (itemId, extra = {}) => {
        if (!itemId || seenRecent.has(itemId) || recentFinishedCovers.length >= 8) return;
        const b = bookCacheMap.get(itemId);
        seenRecent.add(itemId);
        recentFinishedCovers.push({
          itemId,
          title: extra.title || b?.title || itemId,
          author: extra.author || b?.author || ''
        });
      };
      for (const l of sortedYearListens) pushRecent(l.item_id);
      for (const [itemId] of Array.from(sessionSecByBook.entries()).sort((a, b) => b[1] - a[1])) {
        pushRecent(itemId);
      }
      for (const hItem of hallOfFame) pushRecent(hItem.itemId, hItem);

      const peakMonthIdx = monthlyFinishes.reduce(
        (best, val, idx) => (val > monthlyFinishes[best] ? idx : best),
        0
      );
      const peakHoursMonthIdx = monthlyHoursSec.reduce(
        (best, val, idx) => (val > monthlyHoursSec[best] ? idx : best),
        0
      );

      const effectiveHours = totalAbsSec > 0 ? totalAbsSec / 3600 : totalBookDurationSec / 3600;

      res.json({
        year: targetYear,
        username: req.session.username,
        availableYears: Array.from(yearsSet).sort((a, b) => b - a),
        hasAbsData,
        habits: {
          totalHours: Math.round(totalAbsSec / 360) / 10,
          totalDaysEquivalent: Math.round((effectiveHours / 24) * 10) / 10,
          activeDays: activeDateKeys.length,
          longestStreak,
          biggestDay,
          favoriteDay,
          listenerPersonality,
          sessionsCount: yearSessions.length,
          peakHoursMonth: monthlyHoursSec[peakHoursMonthIdx] > 0 ? peakHoursMonthIdx : null,
          monthlyHours: monthlyHoursSec.map((s) => Math.round((s / 3600) * 10) / 10),
          dayOfWeek: Object.fromEntries(
            Object.entries(dayOfWeekSec).map(([k, v]) => [k, Math.round((v / 3600) * 10) / 10])
          ),
          timeOfDay: {
            morning: Math.round((timeOfDay.morning / 3600) * 10) / 10,
            afternoon: Math.round((timeOfDay.afternoon / 3600) * 10) / 10,
            evening: Math.round((timeOfDay.evening / 3600) * 10) / 10,
            night: Math.round((timeOfDay.night / 3600) * 10) / 10
          },
          devices,
          heatmap
        },
        books: {
          totalListens: yearListens.length,
          uniqueBooks: uniqueBookIds.size,
          relistens: Math.max(0, yearListens.length - uniqueBookIds.size),
          totalBookHours: Math.round((totalBookDurationSec / 3600) * 10) / 10,
          avgBookHours:
            yearListens.length > 0
              ? Math.round((totalBookDurationSec / yearListens.length / 3600) * 10) / 10
              : 0,
          peakMonth: monthlyFinishes[peakMonthIdx] > 0 ? peakMonthIdx : null,
          monthlyFinishes,
          longestBook,
          shortestBook,
          avgRating,
          ratedCount: yearRatings.length,
          criticBadge,
          ratingDistribution: ratingBins,
          hallOfFame,
          showcaseCovers,
          recentFinishedCovers,
          topAuthors: mapToRanked(authorMap),
          topNarrators: mapToRanked(narratorMap),
          topSeries: mapToRanked(seriesMap),
          mostRelistened,
          community: {
            totalListens: communityStats.totals.totalListens,
            totalHours: communityStats.totals.totalHours,
            avgRating: communityStats.totals.avgRating,
            topRated: (communityStats.topRated || []).slice(0, 6),
            members: (communityStats.members || []).slice(0, 8)
          }
        }
      });
    })
  );

  // Audiobookshelf API listening history & stats (clearly tagged as source: 'audiobookshelf')
  app.get(
    '/api/abs/history',
    requireAuth,
    asyncRoute(async (req, res) => {
      const prefs = db.getUserAbsApiPrefs(req.session.userId);
      if (!prefs.absHistoryEnabled) {
        return res.json({
          enabled: false,
          usingCustomToken: prefs.hasCustomAbsApiToken,
          stats: null,
          sessions: [],
          totalSessions: 0,
          page: 0,
          numPages: 0
        });
      }

      const client = getAbsClient();
      const token = prefs.absApiToken || req.session.absToken;
      const page = Math.max(0, Number(req.query.page || 0) || 0);
      const itemsPerPage = Math.max(1, Math.min(100, Number(req.query.itemsPerPage || 50) || 50));

      const [stats, sessData] = await Promise.all([
        client.getListeningStats(token),
        client.getListeningSessions(token, { page, itemsPerPage })
      ]);

      res.json({
        enabled: true,
        usingCustomToken: prefs.hasCustomAbsApiToken,
        stats,
        sessions: sessData.sessions || [],
        totalSessions: sessData.total || 0,
        page: sessData.page || 0,
        numPages: sessData.numPages || 1
      });
    })
  );

  // Test Audiobookshelf API connection (using provided token, saved custom token, or login token)
  app.post(
    '/api/settings/test-abs-api',
    requireAuth,
    asyncRoute(async (req, res) => {
      const prefs = db.getUserAbsApiPrefs(req.session.userId);
      const overrideToken = typeof req.body?.absApiToken === 'string' ? req.body.absApiToken.trim() : '';
      const token = overrideToken || prefs.absApiToken || req.session.absToken;
      const usingCustomToken = Boolean(overrideToken || prefs.hasCustomAbsApiToken);

      const client = getAbsClient();
      const [stats, sessData] = await Promise.all([
        client.getListeningStats(token),
        client.getListeningSessions(token, { page: 0, itemsPerPage: 1 })
      ]);

      res.json({
        ok: true,
        usingCustomToken,
        totalHours: Math.round((Number(stats.totalTime || 0) / 3600) * 10) / 10,
        todayMinutes: Math.round(Number(stats.today || 0) / 60),
        totalSessions: Number(sessData.total || 0),
        activeDays: Object.keys(stats.days || {}).length
      });
    })
  );

  // Settings & Tag Sync
  app.get(
    '/api/settings',
    requireAuth,
    asyncRoute(async (req, res) => {
      const userRow = db.getUser(req.session.userId);
      const effective = getEffectiveServerConfig();
      const absApiPrefs = db.getUserAbsApiPrefs(req.session.userId);
      res.json({
        tagSyncMode: userRow?.tag_sync_mode || 'off',
        externalLinks: db.getUserExternalLinks(req.session.userId),
        absHistoryEnabled: absApiPrefs.absHistoryEnabled,
        hasCustomAbsApiToken: absApiPrefs.hasCustomAbsApiToken,
        canUpdateAbs: canUpdateAbsItems(req.session),
        absUrl: effective.absUrl,
        absPublicUrl: effective.absPublicUrl,
        configSource: effective.source,
        canEditServer: canUpdateAbsItems(req.session) && effective.source !== 'env' && !config.mockAbs,
        householdUsers: db.listUsers().map((u) => ({
          id: u.id,
          username: u.username,
          userType: u.user_type
        }))
      });
    })
  );

  // Admin-only update of the Audiobookshelf server connection URL
  app.patch(
    '/api/settings/server',
    requireAuth,
    asyncRoute(async (req, res) => {
      if (!canUpdateAbsItems(req.session)) {
        return res.status(403).json({
          error: 'Only Audiobookshelf admin accounts can change the server connection URL'
        });
      }
      const effective = getEffectiveServerConfig();
      if (effective.source === 'env' || config.mockAbs) {
        return res.status(400).json({
          error: 'Server URL is controlled by Docker environment variables (ABS_URL) and cannot be changed in the UI'
        });
      }

      const absUrl = normalizeServerUrl(req.body?.absUrl);
      const absPublicUrl = req.body?.absPublicUrl && String(req.body.absPublicUrl).trim()
        ? normalizeServerUrl(req.body.absPublicUrl)
        : absUrl;

      const probe = createAbsClient(absUrl);
      await probe.ping();

      const saved = db.setServerConfig({ absUrl, absPublicUrl });
      cachedClient = null;
      cachedClientUrl = '';

      res.json({
        ok: true,
        absUrl: saved.absUrl,
        absPublicUrl: saved.absPublicUrl
      });
    })
  );

  app.patch(
    '/api/settings',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { tagSyncMode, externalLinks, absHistoryEnabled, absApiToken } = req.body || {};
      const result = {};

      if (tagSyncMode !== undefined) {
        if (!VALID_TAG_SYNC_MODES.includes(tagSyncMode)) {
          return res.status(400).json({
            error: `tagSyncMode must be one of: ${VALID_TAG_SYNC_MODES.join(', ')}`
          });
        }
        if (tagSyncMode !== 'off' && !canUpdateAbsItems(req.session)) {
          return res.status(403).json({
            error: 'Your Audiobookshelf account does not have permission to update item tags'
          });
        }
        const updated = db.updateUserTagSync(req.session.userId, tagSyncMode);
        result.tagSyncMode = updated.tag_sync_mode;
      } else {
        const userRow = db.getUser(req.session.userId);
        result.tagSyncMode = userRow?.tag_sync_mode || 'off';
      }

      if (externalLinks !== undefined) {
        if (typeof externalLinks !== 'object' || externalLinks === null) {
          return res.status(400).json({ error: 'externalLinks must be an object' });
        }
        result.externalLinks = db.updateUserExternalLinks(req.session.userId, externalLinks);
      } else {
        result.externalLinks = db.getUserExternalLinks(req.session.userId);
      }

      if (absHistoryEnabled !== undefined) {
        db.updateUserAbsHistoryEnabled(req.session.userId, Boolean(absHistoryEnabled));
      }

      if (absApiToken !== undefined) {
        db.updateUserAbsApiToken(req.session.userId, String(absApiToken || '').trim());
      }

      const absApiPrefs = db.getUserAbsApiPrefs(req.session.userId);
      result.absHistoryEnabled = absApiPrefs.absHistoryEnabled;
      result.hasCustomAbsApiToken = absApiPrefs.hasCustomAbsApiToken;

      res.json(result);
    })
  );

  app.post(
    '/api/settings/sync-tags',
    requireAuth,
    asyncRoute(async (req, res) => {
      const userRow = db.getUser(req.session.userId);
      const mode = userRow?.tag_sync_mode || 'off';
      if (mode === 'off') {
        return res.status(400).json({ error: 'Enable a Tag Sync mode before syncing tags' });
      }
      if (!canUpdateAbsItems(req.session)) {
        return res.status(403).json({
          error: 'Your Audiobookshelf account does not have permission to update item tags'
        });
      }

      const itemIds = new Set();
      if (mode === 'average') {
        for (const itemId of db.getAllRatingAggregatesMap().keys()) {
          itemIds.add(itemId);
        }
      } else {
        for (const r of db.getAllUserRatings(req.session.userId)) {
          if (r.rating !== null) itemIds.add(r.item_id);
        }
      }

      let updated = 0;
      let unchanged = 0;
      const errors = [];

      for (const itemId of itemIds) {
        try {
          const result = await syncItemRatingTag({
            absClient: getAbsClient(),
            db,
            session: req.session,
            itemId
          });
          if (result.changed) updated += 1;
          else unchanged += 1;
        } catch (err) {
          errors.push({ itemId, error: err.message });
        }
      }

      res.json({
        mode,
        total: itemIds.size,
        updated,
        unchanged,
        failed: errors.length,
        errors
      });
    })
  );

  // Export current user's preferences as JSON
  app.get(
    '/api/settings/export',
    requireAuth,
    asyncRoute(async (req, res) => {
      const userRow = db.getUser(req.session.userId);
      res.json({
        format: 'abs-companion-settings',
        version: 1,
        exportedAt: new Date().toISOString(),
        username: req.session.username,
        settings: {
          tagSyncMode: userRow?.tag_sync_mode || 'off',
          externalLinks: db.getUserExternalLinks(req.session.userId)
        }
      });
    })
  );

  // Import preferences JSON for current user
  app.post(
    '/api/settings/import',
    requireAuth,
    asyncRoute(async (req, res) => {
      const payload = req.body?.settings && typeof req.body.settings === 'object'
        ? req.body.settings
        : req.body;
      if (!payload || typeof payload !== 'object') {
        return res.status(400).json({ error: 'Invalid settings JSON payload' });
      }

      const warnings = [];
      let externalLinks = db.getUserExternalLinks(req.session.userId);
      let tagSyncMode = db.getUser(req.session.userId)?.tag_sync_mode || 'off';

      if (payload.externalLinks && typeof payload.externalLinks === 'object') {
        externalLinks = db.updateUserExternalLinks(req.session.userId, payload.externalLinks);
      }

      if (payload.tagSyncMode !== undefined) {
        if (!VALID_TAG_SYNC_MODES.includes(payload.tagSyncMode)) {
          warnings.push(`Ignored invalid tagSyncMode "${payload.tagSyncMode}"`);
        } else if (payload.tagSyncMode !== 'off' && !canUpdateAbsItems(req.session)) {
          warnings.push('Kept tagSyncMode as "off" because this ABS account cannot update item tags');
        } else {
          const updated = db.updateUserTagSync(req.session.userId, payload.tagSyncMode);
          tagSyncMode = updated.tag_sync_mode;
        }
      }

      res.json({
        ok: true,
        tagSyncMode,
        externalLinks,
        warnings
      });
    })
  );

  // Export current user's ratings & written notes (optionally labeled for sharing)
  app.get(
    '/api/export/ratings',
    requireAuth,
    asyncRoute(async (req, res) => {
      const includePrivate = req.query.includePrivate === 'true';
      const labelParam = req.query.label;
      const authorLabel =
        labelParam === undefined
          ? req.session.username
          : String(labelParam || '').trim() || null;

      const ratings = db.getAllUserRatings(req.session.userId);
      const bookCacheMap = new Map(db.getAllBookCache().map((b) => [b.item_id, b]));

      const entries = [];
      for (const r of ratings) {
        const isPriv = Boolean(r.is_private);
        if (isPriv && !includePrivate && r.rating === null) continue;
        const book = bookCacheMap.get(r.item_id);
        const review = isPriv && !includePrivate ? '' : (r.review || '');
        if (r.rating === null && !review) continue;
        entries.push({
          itemId: r.item_id,
          title: book?.title || '',
          author: book?.author || '',
          series: book?.series || '',
          rating: r.rating,
          review,
          isPrivate: isPriv && includePrivate,
          updatedAt: r.updated_at
        });
      }

      res.json({
        format: 'abs-companion-ratings',
        version: 1,
        exportedAt: new Date().toISOString(),
        authorLabel,
        includePrivate,
        entries
      });
    })
  );

  // Import ratings & notes (either into current user's account or as shared notes labeled with an author name)
  app.post(
    '/api/import/ratings',
    requireAuth,
    asyncRoute(async (req, res) => {
      const rawData = req.body?.data && typeof req.body.data === 'object' ? req.body.data : req.body;
      const entries = Array.isArray(rawData?.entries) ? rawData.entries : null;
      if (!entries) {
        return res.status(400).json({ error: 'Invalid ratings export file (missing entries array)' });
      }

      const mode = req.body?.mode === 'shared' ? 'shared' : 'self';
      const overwrite = req.body?.overwrite !== false;

      let targetUserId = req.session.userId;
      let targetLabel = req.session.username;
      if (mode === 'shared') {
        const requestedLabel = String(req.body?.sharedLabel || rawData?.authorLabel || '').trim();
        if (!requestedLabel) {
          return res.status(400).json({
            error: 'Please provide an author label when importing as shared notes'
          });
        }
        const sharedUser = db.upsertSharedAuthor(requestedLabel);
        targetUserId = sharedUser.id;
        targetLabel = sharedUser.username;
      }

      // Build cross-server matching index from cached books + live ABS libraries
      const byId = new Set();
      const byTitleAuthor = new Map();
      const byTitleOnly = new Map();
      const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

      const indexBook = (id, title, author) => {
        if (!id) return;
        byId.add(id);
        const nt = norm(title);
        const na = norm(author);
        if (nt && na) byTitleAuthor.set(`${nt}::${na}`, id);
        if (nt) {
          if (!byTitleOnly.has(nt)) byTitleOnly.set(nt, id);
          else if (byTitleOnly.get(nt) !== id) byTitleOnly.set(nt, null); // ambiguous title
        }
      };

      for (const b of db.getAllBookCache()) {
        indexBook(b.item_id, b.title, b.author);
      }

      try {
        const client = getAbsClient();
        const libs = await client.getLibraries(req.session.absToken);
        for (const lib of libs) {
          const items = await client.getLibraryItems(req.session.absToken, lib.id);
          db.upsertBookCacheBatch(items);
          for (const item of items) {
            indexBook(item.id, item.title, item.author);
          }
        }
      } catch {
        // Fall back to book_cache index if live ABS library fetch fails
      }

      let imported = 0;
      let skipped = 0;
      let unmatched = 0;

      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') {
          skipped += 1;
          continue;
        }
        let resolvedItemId = null;
        if (entry.itemId && byId.has(String(entry.itemId))) {
          resolvedItemId = String(entry.itemId);
        } else {
          const nt = norm(entry.title);
          const na = norm(entry.author);
          if (nt && na && byTitleAuthor.has(`${nt}::${na}`)) {
            resolvedItemId = byTitleAuthor.get(`${nt}::${na}`);
          } else if (nt && byTitleOnly.get(nt)) {
            resolvedItemId = byTitleOnly.get(nt);
          }
        }

        if (!resolvedItemId) {
          unmatched += 1;
          continue;
        }

        const ratingVal =
          entry.rating === null || entry.rating === undefined || entry.rating === ''
            ? null
            : Number(entry.rating);
        if (ratingVal !== null && !isValidHalfStar(ratingVal)) {
          skipped += 1;
          continue;
        }

        const reviewVal = typeof entry.review === 'string' ? entry.review.trim() : '';
        if (ratingVal === null && !reviewVal) {
          skipped += 1;
          continue;
        }

        const existing = db.getUserRating(targetUserId, resolvedItemId);
        if (existing && !overwrite) {
          skipped += 1;
          continue;
        }

        db.saveRating({
          userId: targetUserId,
          itemId: resolvedItemId,
          rating: ratingVal,
          review: reviewVal,
          isPrivate: mode === 'shared' ? false : Boolean(entry.isPrivate)
        });
        imported += 1;
      }

      res.json({
        ok: true,
        mode,
        label: targetLabel,
        imported,
        skipped,
        unmatched
      });
    })
  );

  // Serve static frontend
  app.use(express.static(PUBLIC_DIR));

  // SPA fallback for non-API routes
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  // Central error handler
  app.use((err, _req, res, _next) => {
    if (err instanceof AbsApiError) {
      return res.status(err.status >= 400 && err.status < 600 ? err.status : 502).json({
        error: err.message
      });
    }
    console.error('[abs-companion] unhandled error:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  });

  return { app, db, getAbsClient };
}

// Start server when run directly
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { app } = createApp();
  app.listen(defaultConfig.port, defaultConfig.host, () => {
    const absLabel = defaultConfig.mockAbs
      ? 'MOCK_ABS'
      : defaultConfig.absUrl || 'configured via Web UI';
    console.log(
      `[abs-companion] listening on http://${defaultConfig.host}:${defaultConfig.port} (ABS_URL=${absLabel})`
    );
  });
}
