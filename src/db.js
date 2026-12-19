import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export function createDatabase(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'companion.db');
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      user_type TEXT DEFAULT 'user',
      tag_sync_mode TEXT NOT NULL DEFAULT 'off',
      external_links_json TEXT NOT NULL DEFAULT '{"abs":true,"audible":true,"goodreads":true}',
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      user_type TEXT DEFAULT 'user',
      abs_token TEXT NOT NULL,
      permissions_json TEXT DEFAULT '{}',
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ratings (
      user_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      rating REAL,
      review TEXT NOT NULL DEFAULT '',
      is_private INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, item_id)
    );

    CREATE TABLE IF NOT EXISTS listens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      finished_at INTEGER NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      notes TEXT NOT NULL DEFAULT '',
      duration_sec REAL NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_listens_user_item ON listens (user_id, item_id);
    CREATE INDEX IF NOT EXISTS idx_listens_finished_at ON listens (finished_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ratings_item ON ratings (item_id);

    CREATE TABLE IF NOT EXISTS book_cache (
      item_id TEXT PRIMARY KEY,
      library_id TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      author TEXT NOT NULL DEFAULT '',
      narrator TEXT NOT NULL DEFAULT '',
      series TEXT NOT NULL DEFAULT '',
      duration REAL NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  // Safe schema migrations for existing databases
  const userCols = db.prepare(`PRAGMA table_info(users)`).all();
  if (!userCols.some((c) => c.name === 'external_links_json')) {
    db.exec(
      `ALTER TABLE users ADD COLUMN external_links_json TEXT NOT NULL DEFAULT '{"abs":true,"audible":true,"goodreads":true}'`
    );
  }
  if (!userCols.some((c) => c.name === 'abs_history_enabled')) {
    db.exec(`ALTER TABLE users ADD COLUMN abs_history_enabled INTEGER NOT NULL DEFAULT 1`);
  }
  if (!userCols.some((c) => c.name === 'abs_api_token')) {
    db.exec(`ALTER TABLE users ADD COLUMN abs_api_token TEXT NOT NULL DEFAULT ''`);
  }

  const stmts = {
    upsertUser: db.prepare(`
      INSERT INTO users (id, username, user_type, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        username = excluded.username,
        user_type = excluded.user_type,
        updated_at = excluded.updated_at
    `),
    getUser: db.prepare(`SELECT * FROM users WHERE id = ?`),
    listUsers: db.prepare(`SELECT id, username, user_type, tag_sync_mode, external_links_json, updated_at FROM users ORDER BY username COLLATE NOCASE`),
    updateUserTagSync: db.prepare(`UPDATE users SET tag_sync_mode = ?, updated_at = ? WHERE id = ?`),
    updateUserExternalLinks: db.prepare(`UPDATE users SET external_links_json = ?, updated_at = ? WHERE id = ?`),
    updateUserAbsHistoryEnabled: db.prepare(`UPDATE users SET abs_history_enabled = ?, updated_at = ? WHERE id = ?`),
    updateUserAbsApiToken: db.prepare(`UPDATE users SET abs_api_token = ?, updated_at = ? WHERE id = ?`),

    getAppSetting: db.prepare(`SELECT value FROM app_settings WHERE key = ?`),
    setAppSetting: db.prepare(`
      INSERT INTO app_settings (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = excluded.updated_at
    `),

    createSession: db.prepare(`
      INSERT INTO sessions (sid, user_id, username, user_type, abs_token, permissions_json, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `),
    getSession: db.prepare(`SELECT * FROM sessions WHERE sid = ?`),
    updateSession: db.prepare(`
      UPDATE sessions SET username = ?, user_type = ?, permissions_json = ?, expires_at = ? WHERE sid = ?
    `),
    deleteSession: db.prepare(`DELETE FROM sessions WHERE sid = ?`),
    pruneSessions: db.prepare(`DELETE FROM sessions WHERE expires_at < ?`),

    upsertRating: db.prepare(`
      INSERT INTO ratings (user_id, item_id, rating, review, is_private, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, item_id) DO UPDATE SET
        rating = excluded.rating,
        review = excluded.review,
        is_private = excluded.is_private,
        updated_at = excluded.updated_at
    `),
    deleteRating: db.prepare(`DELETE FROM ratings WHERE user_id = ? AND item_id = ?`),
    getUserRating: db.prepare(`SELECT * FROM ratings WHERE user_id = ? AND item_id = ?`),
    getAllUserRatings: db.prepare(`SELECT * FROM ratings WHERE user_id = ?`),
    getItemRatings: db.prepare(`
      SELECT r.user_id, u.username, r.item_id, r.rating, r.review, r.is_private, r.updated_at
      FROM ratings r
      LEFT JOIN users u ON u.id = r.user_id
      WHERE r.item_id = ?
      ORDER BY r.updated_at DESC
    `),
    getAllRatingAggregates: db.prepare(`
      SELECT
        item_id,
        AVG(rating) AS avg_rating,
        COUNT(rating) AS rating_count,
        SUM(CASE WHEN review != '' AND is_private = 0 THEN 1 ELSE 0 END) AS public_review_count
      FROM ratings
      GROUP BY item_id
    `),
    getItemRatingAggregate: db.prepare(`
      SELECT
        item_id,
        AVG(rating) AS avg_rating,
        COUNT(rating) AS rating_count
      FROM ratings
      WHERE item_id = ? AND rating IS NOT NULL
      GROUP BY item_id
    `),

    insertListen: db.prepare(`
      INSERT INTO listens (user_id, item_id, finished_at, source, notes, duration_sec, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `),
    getListenById: db.prepare(`SELECT * FROM listens WHERE id = ?`),
    updateListen: db.prepare(`
      UPDATE listens SET finished_at = ?, notes = ? WHERE id = ? AND user_id = ?
    `),
    deleteListen: db.prepare(`DELETE FROM listens WHERE id = ? AND user_id = ?`),
    getItemListensForUser: db.prepare(`
      SELECT * FROM listens WHERE user_id = ? AND item_id = ? ORDER BY finished_at DESC
    `),
    getAllListensForUser: db.prepare(`
      SELECT * FROM listens WHERE user_id = ? ORDER BY finished_at DESC
    `),
    getItemListensAllUsers: db.prepare(`
      SELECT l.*, u.username
      FROM listens l
      LEFT JOIN users u ON u.id = l.user_id
      WHERE l.item_id = ?
      ORDER BY l.finished_at DESC
    `),
    findAbsSyncListen: db.prepare(`
      SELECT * FROM listens
      WHERE user_id = ? AND item_id = ? AND source = 'abs_sync'
      ORDER BY finished_at DESC
      LIMIT 1
    `),
    getUserListenCounts: db.prepare(`
      SELECT item_id, COUNT(*) AS listen_count, MAX(finished_at) AS last_finished_at
      FROM listens
      WHERE user_id = ?
      GROUP BY item_id
    `),
    getAllUserListens: db.prepare(`
      SELECT * FROM listens WHERE user_id = ? ORDER BY finished_at DESC
    `),

    upsertBookCache: db.prepare(`
      INSERT INTO book_cache (item_id, library_id, title, author, narrator, series, duration, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(item_id) DO UPDATE SET
        library_id = excluded.library_id,
        title = excluded.title,
        author = excluded.author,
        narrator = excluded.narrator,
        series = excluded.series,
        duration = excluded.duration,
        updated_at = excluded.updated_at
    `),
    getBookCache: db.prepare(`SELECT * FROM book_cache WHERE item_id = ?`),
    getAllBookCache: db.prepare(`SELECT * FROM book_cache`),

    getRecentActivityAll: db.prepare(`
      SELECT * FROM (
        SELECT
          'rating' AS kind,
          r.user_id,
          COALESCE(u.username, r.user_id) AS username,
          r.item_id,
          r.rating,
          CASE WHEN r.is_private = 1 AND r.user_id != ? THEN '' ELSE r.review END AS text,
          r.is_private,
          r.updated_at AS event_at,
          b.title,
          b.author,
          b.duration
        FROM ratings r
        LEFT JOIN users u ON u.id = r.user_id
        LEFT JOIN book_cache b ON b.item_id = r.item_id
        WHERE r.rating IS NOT NULL OR (r.review != '' AND (r.is_private = 0 OR r.user_id = ?))

        UNION ALL

        SELECT
          'listen' AS kind,
          l.user_id,
          COALESCE(u.username, l.user_id) AS username,
          l.item_id,
          NULL AS rating,
          l.notes AS text,
          0 AS is_private,
          l.finished_at AS event_at,
          b.title,
          b.author,
          COALESCE(NULLIF(b.duration, 0), l.duration_sec) AS duration
        FROM listens l
        LEFT JOIN users u ON u.id = l.user_id
        LEFT JOIN book_cache b ON b.item_id = l.item_id
      )
      ORDER BY event_at DESC
      LIMIT ?
    `),
    getRecentActivityUser: db.prepare(`
      SELECT * FROM (
        SELECT
          'rating' AS kind,
          r.user_id,
          COALESCE(u.username, r.user_id) AS username,
          r.item_id,
          r.rating,
          r.review AS text,
          r.is_private,
          r.updated_at AS event_at,
          b.title,
          b.author,
          b.duration
        FROM ratings r
        LEFT JOIN users u ON u.id = r.user_id
        LEFT JOIN book_cache b ON b.item_id = r.item_id
        WHERE r.user_id = ? AND (r.rating IS NOT NULL OR r.review != '')

        UNION ALL

        SELECT
          'listen' AS kind,
          l.user_id,
          COALESCE(u.username, l.user_id) AS username,
          l.item_id,
          NULL AS rating,
          l.notes AS text,
          0 AS is_private,
          l.finished_at AS event_at,
          b.title,
          b.author,
          COALESCE(NULLIF(b.duration, 0), l.duration_sec) AS duration
        FROM listens l
        LEFT JOIN users u ON u.id = l.user_id
        LEFT JOIN book_cache b ON b.item_id = l.item_id
        WHERE l.user_id = ?
      )
      ORDER BY event_at DESC
      LIMIT ?
    `)
  };

  return {
    raw: db,
    close() {
      db.close();
    },

    upsertUser(user) {
      stmts.upsertUser.run(user.id, user.username, user.type || 'user', Date.now());
      return stmts.getUser.get(user.id);
    },
    getUser(userId) {
      return stmts.getUser.get(userId);
    },
    listUsers() {
      return stmts.listUsers.all();
    },
    updateUserTagSync(userId, mode) {
      stmts.updateUserTagSync.run(mode, Date.now(), userId);
      return stmts.getUser.get(userId);
    },
    getUserExternalLinks(userId) {
      const row = stmts.getUser.get(userId);
      const defaults = { abs: true, audible: true, goodreads: true };
      if (!row?.external_links_json) return defaults;
      try {
        const parsed = JSON.parse(row.external_links_json);
        return {
          abs: parsed.abs !== undefined ? Boolean(parsed.abs) : true,
          audible: parsed.audible !== undefined ? Boolean(parsed.audible) : true,
          goodreads: parsed.goodreads !== undefined ? Boolean(parsed.goodreads) : true
        };
      } catch {
        return defaults;
      }
    },
    updateUserExternalLinks(userId, links) {
      const normalized = {
        abs: Boolean(links?.abs),
        audible: Boolean(links?.audible),
        goodreads: Boolean(links?.goodreads)
      };
      stmts.updateUserExternalLinks.run(JSON.stringify(normalized), Date.now(), userId);
      return normalized;
    },

    createSession({ user, absToken, ttlDays = 30 }) {
      const now = Date.now();
      stmts.pruneSessions.run(now);
      const sid = crypto.randomBytes(32).toString('hex');
      const expiresAt = now + ttlDays * 24 * 60 * 60 * 1000;
      stmts.createSession.run(
        sid,
        user.id,
        user.username,
        user.type || 'user',
        absToken,
        JSON.stringify(user.permissions || {}),
        now,
        expiresAt
      );
      return { sid, expiresAt };
    },
    getSession(sid) {
      if (!sid) return null;
      const row = stmts.getSession.get(sid);
      if (!row) return null;
      if (row.expires_at < Date.now()) {
        stmts.deleteSession.run(sid);
        return null;
      }
      return {
        sid: row.sid,
        userId: row.user_id,
        username: row.username,
        userType: row.user_type,
        absToken: row.abs_token,
        permissions: JSON.parse(row.permissions_json || '{}'),
        expiresAt: row.expires_at
      };
    },
    refreshSession(sid, user, ttlDays = 30) {
      const expiresAt = Date.now() + ttlDays * 24 * 60 * 60 * 1000;
      stmts.updateSession.run(
        user.username,
        user.type || 'user',
        JSON.stringify(user.permissions || {}),
        expiresAt,
        sid
      );
    },
    deleteSession(sid) {
      if (sid) stmts.deleteSession.run(sid);
    },

    saveRating({ userId, itemId, rating, review = '', isPrivate = false }) {
      const trimmedReview = String(review || '').trim();
      const validRating = rating === null || rating === undefined ? null : Number(rating);
      if (validRating === null && trimmedReview === '') {
        stmts.deleteRating.run(userId, itemId);
        return null;
      }
      stmts.upsertRating.run(
        userId,
        itemId,
        validRating,
        trimmedReview,
        isPrivate ? 1 : 0,
        Date.now()
      );
      return stmts.getUserRating.get(userId, itemId);
    },
    getUserRating(userId, itemId) {
      return stmts.getUserRating.get(userId, itemId) || null;
    },
    getAllUserRatings(userId) {
      return stmts.getAllUserRatings.all(userId);
    },
    getItemRatings(itemId, viewerUserId) {
      return stmts.getItemRatings.all(itemId).map((r) => ({
        userId: r.user_id,
        username: r.username || r.user_id,
        itemId: r.item_id,
        rating: r.rating,
        review: r.is_private && r.user_id !== viewerUserId ? '' : r.review,
        isPrivate: Boolean(r.is_private),
        isOwn: r.user_id === viewerUserId,
        updatedAt: r.updated_at
      }));
    },
    getAllRatingAggregatesMap() {
      const map = new Map();
      for (const row of stmts.getAllRatingAggregates.all()) {
        map.set(row.item_id, {
          avgRating: row.avg_rating !== null ? Math.round(row.avg_rating * 100) / 100 : null,
          ratingCount: row.rating_count || 0,
          publicReviewCount: row.public_review_count || 0
        });
      }
      return map;
    },
    getItemRatingAggregate(itemId) {
      const row = stmts.getItemRatingAggregate.get(itemId);
      if (!row) return { avgRating: null, ratingCount: 0 };
      return {
        avgRating: row.avg_rating !== null ? Math.round(row.avg_rating * 100) / 100 : null,
        ratingCount: row.rating_count || 0
      };
    },

    addListen({ userId, itemId, finishedAt, source = 'manual', notes = '', durationSec = 0 }) {
      const ts = Number(finishedAt) || Date.now();
      const result = stmts.insertListen.run(
        userId,
        itemId,
        ts,
        source,
        String(notes || '').trim(),
        Number(durationSec) || 0,
        Date.now()
      );
      return stmts.getListenById.get(Number(result.lastInsertRowid));
    },
    updateListen({ id, userId, finishedAt, notes }) {
      const existing = stmts.getListenById.get(Number(id));
      if (!existing || existing.user_id !== userId) return null;
      const ts = finishedAt !== undefined ? Number(finishedAt) : existing.finished_at;
      const nextNotes = notes !== undefined ? String(notes).trim() : existing.notes;
      stmts.updateListen.run(ts, nextNotes, Number(id), userId);
      return stmts.getListenById.get(Number(id));
    },
    deleteListen(id, userId) {
      const res = stmts.deleteListen.run(Number(id), userId);
      return res.changes > 0;
    },
    getItemListensForUser(userId, itemId) {
      return stmts.getItemListensForUser.all(userId, itemId);
    },
    getItemListensAllUsers(itemId) {
      return stmts.getItemListensAllUsers.all(itemId);
    },
    getUserListenCountsMap(userId) {
      const map = new Map();
      for (const row of stmts.getUserListenCounts.all(userId)) {
        map.set(row.item_id, {
          listenCount: row.listen_count,
          lastFinishedAt: row.last_finished_at
        });
      }
      return map;
    },

    syncAbsFinishedListens(userId, mediaProgressList = [], bookDurationById = new Map()) {
      let imported = 0;
      for (const mp of mediaProgressList) {
        if (!mp || !mp.libraryItemId || mp.episodeId) continue;
        if (!mp.isFinished) continue;

        const finishedAt = Number(mp.finishedAt || mp.lastUpdate || Date.now());
        const existingForBook = stmts.getItemListensForUser.all(userId, mp.libraryItemId);
        // Avoid duplicating if there's already an abs_sync listen or any listen within 24 hours of ABS finishedAt
        const alreadyRecorded = existingForBook.some(
          (l) => l.source === 'abs_sync' || Math.abs(l.finished_at - finishedAt) < 24 * 60 * 60 * 1000
        );
        if (!alreadyRecorded) {
          const durationSec = Number(mp.duration || bookDurationById.get(mp.libraryItemId) || 0);
          stmts.insertListen.run(
            userId,
            mp.libraryItemId,
            finishedAt,
            'abs_sync',
            '',
            durationSec,
            Date.now()
          );
          imported++;
        }
      }
      return imported;
    },

    upsertBookCacheBatch(books = []) {
      const now = Date.now();
      for (const b of books) {
        stmts.upsertBookCache.run(
          b.id,
          b.libraryId || '',
          b.title || '',
          b.author || '',
          b.narrator || '',
          b.series || '',
          Number(b.duration || 0),
          now
        );
      }
    },
    getBookCache(itemId) {
      return stmts.getBookCache.get(itemId) || null;
    },
    getBookCacheMap() {
      const map = new Map();
      for (const b of stmts.getAllBookCache.all()) {
        map.set(b.item_id, b);
      }
      return map;
    },

    getRecentActivity({ viewerUserId, scope = 'all', limit = 60 }) {
      const capped = Math.min(Math.max(Number(limit) || 60, 1), 200);
      if (scope === 'me') {
        return stmts.getRecentActivityUser.all(viewerUserId, viewerUserId, capped);
      }
      return stmts.getRecentActivityAll.all(viewerUserId, viewerUserId, capped);
    },

    getStats({ scope = 'me', userId, year = 'all' }) {
      const isMe = scope === 'me';
      const targetYear = year === 'all' ? null : Number(year);

      const listensQuery = isMe
        ? db.prepare(`
            SELECT l.*, b.title, b.author, COALESCE(NULLIF(b.duration, 0), l.duration_sec) AS book_duration
            FROM listens l
            LEFT JOIN book_cache b ON b.item_id = l.item_id
            WHERE l.user_id = ?
            ORDER BY l.finished_at DESC
          `).all(userId)
        : db.prepare(`
            SELECT l.*, u.username, b.title, b.author, COALESCE(NULLIF(b.duration, 0), l.duration_sec) AS book_duration
            FROM listens l
            LEFT JOIN users u ON u.id = l.user_id
            LEFT JOIN book_cache b ON b.item_id = l.item_id
            ORDER BY l.finished_at DESC
          `).all();

      const ratingsQuery = isMe
        ? db.prepare(`
            SELECT r.*, b.title, b.author, b.duration
            FROM ratings r
            LEFT JOIN book_cache b ON b.item_id = r.item_id
            WHERE r.user_id = ? AND r.rating IS NOT NULL
          `).all(userId)
        : db.prepare(`
            SELECT r.*, u.username, b.title, b.author, b.duration
            FROM ratings r
            LEFT JOIN users u ON u.id = r.user_id
            LEFT JOIN book_cache b ON b.item_id = r.item_id
            WHERE r.rating IS NOT NULL
          `).all();

      const yearsSet = new Set();
      for (const l of listensQuery) {
        const y = new Date(l.finished_at).getFullYear();
        if (!Number.isNaN(y)) yearsSet.add(y);
      }
      for (const r of ratingsQuery) {
        const y = new Date(r.updated_at).getFullYear();
        if (!Number.isNaN(y)) yearsSet.add(y);
      }
      yearsSet.add(new Date().getFullYear());

      const filteredListens = targetYear
        ? listensQuery.filter((l) => new Date(l.finished_at).getFullYear() === targetYear)
        : listensQuery;

      const filteredRatings = targetYear
        ? ratingsQuery.filter((r) => new Date(r.updated_at).getFullYear() === targetYear)
        : ratingsQuery;

      const uniqueBooksFinished = new Set(filteredListens.map((l) => l.item_id));
      const totalDurationSec = filteredListens.reduce((sum, l) => sum + (Number(l.book_duration) || 0), 0);

      // Monthly listens (for selected year or current year)
      const chartYear = targetYear || new Date().getFullYear();
      const monthlyFinishes = Array.from({ length: 12 }, (_, idx) => ({
        month: idx + 1,
        count: 0,
        hours: 0
      }));
      for (const l of listensQuery) {
        const d = new Date(l.finished_at);
        if (d.getFullYear() === chartYear) {
          const m = d.getMonth();
          monthlyFinishes[m].count += 1;
          monthlyFinishes[m].hours += (Number(l.book_duration) || 0) / 3600;
        }
      }
      for (const m of monthlyFinishes) {
        m.hours = Math.round(m.hours * 10) / 10;
      }

      // Rating distribution (0.5 to 5.0)
      const ratingBins = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((score) => ({
        score,
        count: 0
      }));
      const binIndex = new Map(ratingBins.map((b, i) => [b.score, i]));
      let ratingSum = 0;
      for (const r of filteredRatings) {
        const rounded = Math.round(Number(r.rating) * 2) / 2;
        ratingSum += Number(r.rating);
        const idx = binIndex.get(rounded);
        if (idx !== undefined) ratingBins[idx].count += 1;
      }
      const avgRating = filteredRatings.length > 0
        ? Math.round((ratingSum / filteredRatings.length) * 100) / 100
        : null;

      // Top rated books (aggregated by item_id)
      const byBook = new Map();
      for (const r of filteredRatings) {
        const cur = byBook.get(r.item_id) || {
          itemId: r.item_id,
          title: r.title || r.item_id,
          author: r.author || '',
          sum: 0,
          count: 0,
          latestAt: 0
        };
        cur.sum += Number(r.rating);
        cur.count += 1;
        cur.latestAt = Math.max(cur.latestAt, r.updated_at || 0);
        byBook.set(r.item_id, cur);
      }
      const topRated = Array.from(byBook.values())
        .map((b) => ({
          itemId: b.itemId,
          title: b.title,
          author: b.author,
          rating: Math.round((b.sum / b.count) * 100) / 100,
          count: b.count,
          latestAt: b.latestAt
        }))
        .sort((a, b) => b.rating - a.rating || b.count - a.count || b.latestAt - a.latestAt)
        .slice(0, 10);

      // Most re-listened books
      const listensByBook = new Map();
      for (const l of filteredListens) {
        const cur = listensByBook.get(l.item_id) || {
          itemId: l.item_id,
          title: l.title || l.item_id,
          author: l.author || '',
          count: 0,
          lastFinishedAt: 0
        };
        cur.count += 1;
        cur.lastFinishedAt = Math.max(cur.lastFinishedAt, l.finished_at);
        listensByBook.set(l.item_id, cur);
      }
      const mostListened = Array.from(listensByBook.values())
        .filter((b) => b.count >= 2)
        .sort((a, b) => b.count - a.count || b.lastFinishedAt - a.lastFinishedAt)
        .slice(0, 10);

      // Leaderboard (when household scope)
      const userSummaryMap = new Map();
      if (!isMe) {
        for (const l of filteredListens) {
          const cur = userSummaryMap.get(l.user_id) || {
            userId: l.user_id,
            username: l.username || l.user_id,
            listens: 0,
            hours: 0,
            ratingsCount: 0,
            ratingSum: 0
          };
          cur.listens += 1;
          cur.hours += (Number(l.book_duration) || 0) / 3600;
          userSummaryMap.set(l.user_id, cur);
        }
        for (const r of filteredRatings) {
          const cur = userSummaryMap.get(r.user_id) || {
            userId: r.user_id,
            username: r.username || r.user_id,
            listens: 0,
            hours: 0,
            ratingsCount: 0,
            ratingSum: 0
          };
          cur.ratingsCount += 1;
          cur.ratingSum += Number(r.rating);
          userSummaryMap.set(r.user_id, cur);
        }
      }
      const members = Array.from(userSummaryMap.values())
        .map((m) => ({
          userId: m.userId,
          username: m.username,
          listens: m.listens,
          hours: Math.round(m.hours * 10) / 10,
          ratingsCount: m.ratingsCount,
          avgRating: m.ratingsCount > 0 ? Math.round((m.ratingSum / m.ratingsCount) * 100) / 100 : null
        }))
        .sort((a, b) => b.listens - a.listens || b.ratingsCount - a.ratingsCount);

      return {
        scope,
        year: targetYear || 'all',
        chartYear,
        availableYears: Array.from(yearsSet).sort((a, b) => b - a),
        totals: {
          totalListens: filteredListens.length,
          uniqueBooksFinished: uniqueBooksFinished.size,
          relistens: Math.max(0, filteredListens.length - uniqueBooksFinished.size),
          totalHours: Math.round((totalDurationSec / 3600) * 10) / 10,
          ratedCount: filteredRatings.length,
          avgRating
        },
        ratingDistribution: ratingBins,
        monthlyFinishes,
        topRated,
        mostListened,
        members
      };
    },

    getAppSetting(key) {
      const row = stmts.getAppSetting.get(String(key));
      return row ? row.value : null;
    },

    setAppSetting(key, value) {
      stmts.setAppSetting.run(String(key), String(value ?? ''), Date.now());
    },

    getServerConfig() {
      const absUrl = (this.getAppSetting('abs_url') || '').trim();
      const absPublicUrl = (this.getAppSetting('abs_public_url') || '').trim();
      return {
        absUrl,
        absPublicUrl: absPublicUrl || absUrl
      };
    },

    setServerConfig({ absUrl, absPublicUrl }) {
      const cleanUrl = String(absUrl || '').trim().replace(/\/+$/, '');
      const cleanPublic = String(absPublicUrl || cleanUrl).trim().replace(/\/+$/, '');
      this.setAppSetting('abs_url', cleanUrl);
      this.setAppSetting('abs_public_url', cleanPublic);
      return { absUrl: cleanUrl, absPublicUrl: cleanPublic };
    },

    getAllUserListens(userId) {
      return stmts.getAllUserListens.all(String(userId));
    },

    getAllBookCache() {
      return stmts.getAllBookCache.all();
    },

    upsertSharedAuthor(label) {
      const clean = String(label || '').trim().slice(0, 64) || 'Shared Notes';
      const slug = clean
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'shared';
      const id = `shared:${slug}`;
      stmts.upsertUser.run(id, clean, 'shared', Date.now());
      return stmts.getUser.get(id);
    },

    getUserAbsApiPrefs(userId) {
      const row = stmts.getUser.get(String(userId));
      const token = String(row?.abs_api_token || '').trim();
      return {
        absHistoryEnabled: row ? Boolean(row.abs_history_enabled) : true,
        absApiToken: token,
        hasCustomAbsApiToken: Boolean(token)
      };
    },

    updateUserAbsHistoryEnabled(userId, enabled) {
      stmts.updateUserAbsHistoryEnabled.run(enabled ? 1 : 0, Date.now(), String(userId));
      return this.getUserAbsApiPrefs(userId);
    },

    updateUserAbsApiToken(userId, token) {
      stmts.updateUserAbsApiToken.run(String(token || '').trim(), Date.now(), String(userId));
      return this.getUserAbsApiPrefs(userId);
    }
  };
}
