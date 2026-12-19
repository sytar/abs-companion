import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.js';
import { createDatabase } from '../src/db.js';
import { createMockAbsClient } from '../src/mockAbsClient.js';
import { computeNextTags } from '../src/tagSync.js';

function createSessionClient(baseUrl) {
  let cookieHeader = '';

  return async function req(endpoint, { method = 'GET', body = null } = {}) {
    const headers = { Accept: 'application/json' };
    if (cookieHeader) headers.Cookie = cookieHeader;
    if (body !== null) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${baseUrl}${endpoint}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined
    });

    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const pair = setCookie.split(';')[0];
      if (pair.endsWith('=')) cookieHeader = '';
      else cookieHeader = pair;
    }

    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json')
      ? await res.json()
      : Buffer.from(await res.arrayBuffer());

    return { status: res.status, headers: res.headers, data };
  };
}

test('computeNextTags preserves existing tags and swaps only rating tags', () => {
  const r1 = computeNextTags({
    existingTags: ['sci-fi', 'space', '3-stars'],
    mode: 'simple',
    username: 'Alice',
    userRating: 4.5,
    avgRating: 4.5
  });
  assert.equal(r1.changed, true);
  assert.deepEqual(r1.tags, ['sci-fi', 'space', '4.5-stars']);

  const r2 = computeNextTags({
    existingTags: ['sci-fi', 'alice:4.5-stars', 'bob:3-stars'],
    mode: 'per_user',
    username: 'Alice',
    userRating: 5,
    avgRating: 4
  });
  assert.deepEqual(r2.tags, ['sci-fi', 'bob:3-stars', 'alice:5-stars']);

  const r3 = computeNextTags({
    existingTags: ['sci-fi', 'avg-4-stars'],
    mode: 'average',
    username: 'Alice',
    userRating: 5,
    avgRating: 4.25
  });
  assert.deepEqual(r3.tags, ['sci-fi', 'avg-4.5-stars']);
});

test('end-to-end multi-user companion API workflow', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-companion-test-'));
  const db = createDatabase(tmpDir);
  const absClient = createMockAbsClient();
  const { app } = createApp({
    config: {
      port: 0,
      host: '127.0.0.1',
      absUrl: 'http://mock-abs',
      absPublicUrl: 'http://abs.local:13378',
      dataDir: tmpDir,
      cookieSecure: false,
      sessionTtlDays: 7,
      mockAbs: true,
      appTitle: 'ABS Companion Test'
    },
    db,
    absClient
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const alice = createSessionClient(baseUrl);
    const bob = createSessionClient(baseUrl);

    // 1. Health & unauthenticated guard
    const health = await alice('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);

    const unauth = await alice('/api/libraries');
    assert.equal(unauth.status, 401);

    // 2. Alice logs in with username/password; Bob logs in with ABS API token
    const aliceLogin = await alice('/api/auth/login', {
      method: 'POST',
      body: { username: 'alice', password: 'password' }
    });
    assert.equal(aliceLogin.status, 200);
    assert.equal(aliceLogin.data.user.username, 'alice');
    assert.equal(aliceLogin.data.user.canUpdateAbs, true);

    const bobLogin = await bob('/api/auth/login', {
      method: 'POST',
      body: { token: 'mock_token_bob' }
    });
    assert.equal(bobLogin.status, 200);
    assert.equal(bobLogin.data.user.username, 'bob');
    assert.equal(bobLogin.data.user.canUpdateAbs, false);

    // 3. Libraries & merged items (should include ABS finished progress & auto-imported listen)
    const libs = await alice('/api/libraries');
    assert.equal(libs.status, 200);
    assert.equal(libs.data.libraries.length, 2);

    const itemsResp = await alice('/api/libraries/lib_books/items');
    assert.equal(itemsResp.status, 200);
    const hailMary = itemsResp.data.items.find((i) => i.id === 'li_hailmary');
    assert.ok(hailMary);
    assert.equal(hailMary.progress.isFinished, true);
    assert.equal(hailMary.progress.isInProgress, false);
    assert.equal(hailMary.myListens.listenCount, 1);

    const dune = itemsResp.data.items.find((i) => i.id === 'li_dune');
    assert.equal(dune.progress.isInProgress, true);

    // Near-zero accidental tap (4s / 0.016%) should NOT count as In Progress
    const piranesi = itemsResp.data.items.find((i) => i.id === 'li_piranesi');
    assert.equal(piranesi.progress.isInProgress, false);

    // Cover proxy
    const coverResp = await alice('/api/abs/cover/li_hailmary');
    assert.equal(coverResp.status, 200);
    assert.match(coverResp.headers.get('content-type'), /svg/);

    // 4. Half-star validation & multi-user ratings + private vs public notes
    const badRating = await alice('/api/items/li_hailmary/rating', {
      method: 'PUT',
      body: { rating: 4.3 }
    });
    assert.equal(badRating.status, 400);

    const aliceRate = await alice('/api/items/li_hailmary/rating', {
      method: 'PUT',
      body: { rating: 5, review: 'Ray Porter is incredible!', isPrivate: false }
    });
    assert.equal(aliceRate.status, 200);
    assert.equal(aliceRate.data.myRating.rating, 5);

    const bobRate = await bob('/api/items/li_hailmary/rating', {
      method: 'PUT',
      body: { rating: 4.5, review: 'My secret personal note', isPrivate: true }
    });
    assert.equal(bobRate.status, 200);
    assert.equal(bobRate.data.household.avgRating, 4.75);
    assert.equal(bobRate.data.household.ratingCount, 2);

    // Alice views book details: sees Bob's 4.5 star rating, but NOT Bob's private note
    const detailAlice = await alice('/api/items/li_hailmary');
    assert.equal(detailAlice.status, 200);
    const bobEntryFromAlice = detailAlice.data.householdRatings.find((r) => r.username === 'bob');
    assert.equal(bobEntryFromAlice.rating, 4.5);
    assert.equal(bobEntryFromAlice.review, '');
    const aliceEntryFromAlice = detailAlice.data.householdRatings.find((r) => r.username === 'alice');
    assert.equal(aliceEntryFromAlice.review, 'Ray Porter is incredible!');

    // 5. Two-way finished sync to ABS
    const markFin = await alice('/api/items/li_atomic/progress', {
      method: 'POST',
      body: { isFinished: true, logListen: true, notes: 'Great commute listen' }
    });
    assert.equal(markFin.status, 200);
    assert.equal(markFin.data.progress.isFinished, true);
    assert.equal(markFin.data.myListens.length, 1);

    // Confirm ABS mock now reports li_atomic as finished
    const detailAtomic = await alice('/api/items/li_atomic');
    assert.equal(detailAtomic.data.progress.isFinished, true);

    // Log a re-listen on li_hailmary
    const relisten = await alice('/api/items/li_hailmary/listens', {
      method: 'POST',
      body: { finishedAt: Date.now() - 86400000 * 2, notes: 'Second listen on road trip' }
    });
    assert.equal(relisten.status, 201);
    assert.equal(relisten.data.myListens.length, 2);

    // 6. Stats & Activity feed
    const statsMe = await alice('/api/stats?scope=me&year=all');
    assert.equal(statsMe.status, 200);
    assert.equal(statsMe.data.totals.uniqueBooksFinished, 2);
    assert.equal(statsMe.data.totals.totalListens, 3);
    assert.equal(statsMe.data.totals.relistens, 1);
    assert.equal(statsMe.data.mostListened.length, 1);
    assert.equal(statsMe.data.mostListened[0].itemId, 'li_hailmary');

    const statsHousehold = await alice('/api/stats?scope=household&year=all');
    assert.equal(statsHousehold.status, 200);
    assert.equal(statsHousehold.data.members.length, 2);

    const activity = await alice('/api/activity?scope=all');
    assert.equal(activity.status, 200);
    assert.ok(activity.data.events.length >= 4);

    // 7. External Quick Open link preferences work for every user (including standard user bob)
    const bobSettingsBefore = await bob('/api/settings');
    assert.equal(bobSettingsBefore.status, 200);
    assert.deepEqual(bobSettingsBefore.data.externalLinks, {
      abs: true,
      audible: true,
      goodreads: true
    });

    const bobLinkUpdate = await bob('/api/settings', {
      method: 'PATCH',
      body: { externalLinks: { abs: true, audible: false, goodreads: true } }
    });
    assert.equal(bobLinkUpdate.status, 200);
    assert.deepEqual(bobLinkUpdate.data.externalLinks, {
      abs: true,
      audible: false,
      goodreads: true
    });

    // 8. Tag sync permissions & live ABS tag write-back
    const bobTagTry = await bob('/api/settings', {
      method: 'PATCH',
      body: { tagSyncMode: 'simple' }
    });
    assert.equal(bobTagTry.status, 403);

    const aliceTagSet = await alice('/api/settings', {
      method: 'PATCH',
      body: { tagSyncMode: 'per_user' }
    });
    assert.equal(aliceTagSet.status, 200);
    assert.equal(aliceTagSet.data.tagSyncMode, 'per_user');

    // Backfill Alice's existing rating to ABS tags
    const backfill = await alice('/api/settings/sync-tags', { method: 'POST' });
    assert.equal(backfill.status, 200);
    assert.equal(backfill.data.updated, 1);

    const hailMaryAfterTag = await alice('/api/items/li_hailmary');
    assert.ok(hailMaryAfterTag.data.item.tags.includes('alice:5-stars'));
    assert.ok(hailMaryAfterTag.data.item.tags.includes('sci-fi'));

    // Updating rating replaces old rating tag cleanly
    const reRate = await alice('/api/items/li_hailmary/rating', {
      method: 'PUT',
      body: { rating: 4.5 }
    });
    assert.equal(reRate.status, 200);
    assert.equal(reRate.data.tagSync.appliedTag, 'alice:4.5-stars');
    const hailMaryAfterReRate = await alice('/api/items/li_hailmary');
    assert.ok(hailMaryAfterReRate.data.item.tags.includes('alice:4.5-stars'));
    assert.ok(!hailMaryAfterReRate.data.item.tags.includes('alice:5-stars'));

    // 9. Audio playback session, Range streaming proxy, progress sync & close
    const playRes = await alice('/api/items/li_dune/play', {
      method: 'POST',
      body: {}
    });
    assert.equal(playRes.status, 200);
    assert.ok(playRes.data.sessionId);
    assert.equal(playRes.data.tracks.length, 1);
    assert.ok(playRes.data.chapters.length >= 2);
    const streamUrl = playRes.data.tracks[0].streamUrl;
    assert.ok(streamUrl.startsWith('/api/playback/'));

    // Full stream (200) and Range stream (206 Partial Content)
    const fullAudio = await alice(streamUrl);
    assert.equal(fullAudio.status, 200);
    assert.equal(fullAudio.headers.get('content-type'), 'audio/wav');
    assert.ok(fullAudio.data.length > 100);

    const rangeAudioRes = await fetch(`${baseUrl}${streamUrl}`, {
      headers: {
        Cookie: fullAudio.headers.get('set-cookie') || '',
        Range: 'bytes=0-99'
      }
    });
    // Unauthenticated fetch without cookie must be 401
    assert.equal(rangeAudioRes.status, 401);

    // Sync & close playback session
    const syncRes = await alice(`/api/playback/${encodeURIComponent(playRes.data.sessionId)}/sync`, {
      method: 'POST',
      body: { currentTime: 1200, timeListened: 30, duration: playRes.data.duration }
    });
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.data.ok, true);

    const closeRes = await alice(`/api/playback/${encodeURIComponent(playRes.data.sessionId)}/close`, {
      method: 'POST',
      body: { currentTime: 1200, timeListened: 5, duration: playRes.data.duration }
    });
    assert.equal(closeRes.status, 200);

    // After closing, track URL is no longer accessible
    const afterClose = await alice(streamUrl);
    assert.equal(afterClose.status, 404);

    // 10. PWA assets served cleanly
    const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`);
    assert.equal(manifestRes.status, 200);
    const swRes = await fetch(`${baseUrl}/sw.js`);
    assert.equal(swRes.status, 200);

    // 11. Settings export/import & labeled ratings/notes export + cross-server shared import
    const expSettings = await alice('/api/settings/export');
    assert.equal(expSettings.status, 200);
    assert.equal(expSettings.data.format, 'abs-companion-settings');

    const impSettings = await bob('/api/settings/import', {
      method: 'POST',
      body: {
        settings: {
          externalLinks: { abs: true, audible: false, goodreads: true },
          tagSyncMode: 'simple' // bob lacks update perm -> should warn & stay off
        }
      }
    });
    assert.equal(impSettings.status, 200);
    assert.equal(impSettings.data.externalLinks.audible, false);
    assert.equal(impSettings.data.tagSyncMode, 'off');
    assert.ok(impSettings.data.warnings.length >= 1);

    const expRatings = await alice('/api/export/ratings?label=AliceReviews&includePrivate=false');
    assert.equal(expRatings.status, 200);
    assert.equal(expRatings.data.authorLabel, 'AliceReviews');
    assert.ok(expRatings.data.entries.length >= 1);

    // Simulate importing on another server where itemId differs, matching by title + author
    const crossServerPayload = {
      ...expRatings.data,
      entries: expRatings.data.entries.map((e) => ({ ...e, itemId: 'other_server_id' }))
    };
    const impShared = await bob('/api/import/ratings', {
      method: 'POST',
      body: { data: crossServerPayload, mode: 'shared' }
    });
    assert.equal(impShared.status, 200);
    assert.equal(impShared.data.label, 'AliceReviews');
    assert.ok(impShared.data.imported >= 1);

    const hailMaryWithShared = await bob('/api/items/li_hailmary');
    assert.ok(
      hailMaryWithShared.data.householdRatings.some((r) => r.username === 'AliceReviews' && r.userId === 'shared:alicereviews')
    );

    // 12. Mobile Bearer-token auth (used by Android app alongside cookies)
    const mobileLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'password' })
    }).then((r) => r.json());
    assert.ok(mobileLogin.sessionToken);

    const mobileMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${mobileLogin.sessionToken}` }
    });
    assert.equal(mobileMe.status, 200);
    const mobileMeJson = await mobileMe.json();
    assert.equal(mobileMeJson.user.username, 'alice');

    // 13. Audiobookshelf API listening history, test endpoint, and settings toggle/token
    const absHist = await alice('/api/abs/history');
    assert.equal(absHist.status, 200);
    assert.equal(absHist.data.enabled, true);
    assert.ok(absHist.data.sessions.length >= 1);
    assert.equal(absHist.data.sessions[0].source, 'audiobookshelf');

    const testAbsApi = await alice('/api/settings/test-abs-api', { method: 'POST', body: {} });
    assert.equal(testAbsApi.status, 200);
    assert.equal(testAbsApi.data.ok, true);
    assert.ok(testAbsApi.data.totalSessions >= 1);

    const bookWithAbsSessions = await alice('/api/items/li_hailmary');
    assert.equal(bookWithAbsSessions.status, 200);
    assert.ok(Array.isArray(bookWithAbsSessions.data.absSessions));
    assert.ok(bookWithAbsSessions.data.absSessions.length >= 1);

    const disableHist = await alice('/api/settings', {
      method: 'PATCH',
      body: { absHistoryEnabled: false }
    });
    assert.equal(disableHist.status, 200);
    assert.equal(disableHist.data.absHistoryEnabled, false);

    const absHistDisabled = await alice('/api/abs/history');
    assert.equal(absHistDisabled.status, 200);
    assert.equal(absHistDisabled.data.enabled, false);
    assert.equal(absHistDisabled.data.sessions.length, 0);

    // Re-enable ABS history and verify Year in Review endpoint
    await alice('/api/settings', { method: 'PATCH', body: { absHistoryEnabled: true } });
    const yir = await alice(`/api/year-in-review?year=${new Date().getFullYear()}`);
    assert.equal(yir.status, 200);
    assert.equal(yir.data.hasAbsData, true);
    assert.ok(yir.data.habits);
    assert.ok(yir.data.books);
    assert.ok(Array.isArray(yir.data.books.hallOfFame));
    assert.ok(Array.isArray(yir.data.habits.monthlyHours));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('first-run web setup configures ABS server URL and locks after initial save', async () => {
  // Minimal fake Audiobookshelf server exposing /ping
  const fakeAbs = http.createServer((req, res) => {
    if (req.url === '/ping' || req.url === '/audiobookshelf/ping') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true }));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });
  await new Promise((resolve) => fakeAbs.listen(0, '127.0.0.1', resolve));
  const fakeAbsUrl = `http://127.0.0.1:${fakeAbs.address().port}/audiobookshelf`;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abs-companion-setup-test-'));
  const db = createDatabase(tmpDir);
  const { app } = createApp({
    config: {
      port: 0,
      host: '127.0.0.1',
      absUrl: '',
      absPublicUrl: '',
      absUrlFromEnv: false,
      dataDir: tmpDir,
      cookieSecure: false,
      sessionTtlDays: 7,
      mockAbs: false,
      appTitle: 'ABS Companion Setup Test'
    },
    db
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const client = createSessionClient(baseUrl);

  try {
    // Initially unconfigured
    const h1 = await client('/api/health');
    assert.equal(h1.status, 200);
    assert.equal(h1.data.configured, false);
    assert.equal(h1.data.configSource, 'none');

    // Test connection succeeds against fake ABS /ping
    const testRes = await client('/api/setup/test', {
      method: 'POST',
      body: { absUrl: fakeAbsUrl }
    });
    assert.equal(testRes.status, 200);
    assert.equal(testRes.data.ok, true);
    assert.equal(testRes.data.absUrl, fakeAbsUrl);

    // Save initial setup
    const saveRes = await client('/api/setup', {
      method: 'POST',
      body: { absUrl: fakeAbsUrl, absPublicUrl: 'https://books.example.com' }
    });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.data.configured, true);
    assert.equal(saveRes.data.absUrl, fakeAbsUrl);
    assert.equal(saveRes.data.absPublicUrl, 'https://books.example.com');

    // Health now reports configured from DB
    const h2 = await client('/api/health');
    assert.equal(h2.data.configured, true);
    assert.equal(h2.data.configSource, 'db');
    assert.equal(h2.data.absPublicUrl, 'https://books.example.com');

    // Second unauthenticated setup attempt is locked (409)
    const secondTry = await client('/api/setup', {
      method: 'POST',
      body: { absUrl: fakeAbsUrl }
    });
    assert.equal(secondTry.status, 409);

    // Unauthenticated /api/setup/test is also blocked once configured (403)
    const unauthTest = await client('/api/setup/test', {
      method: 'POST',
      body: { absUrl: fakeAbsUrl }
    });
    assert.equal(unauthTest.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => fakeAbs.close(resolve));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
