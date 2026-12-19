import { AbsApiError } from './absClient.js';

function svgCover(title, author, color1, color2) {
  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${color1}"/>
        <stop offset="100%" stop-color="${color2}"/>
      </linearGradient>
    </defs>
    <rect width="400" height="400" fill="url(#g)"/>
    <rect x="24" y="24" width="352" height="352" rx="14" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
    <text x="42" y="160" fill="#ffffff" font-family="system-ui,sans-serif" font-size="28" font-weight="700">${esc(title.slice(0, 22))}</text>
    <text x="42" y="200" fill="#f5b82e" font-family="system-ui,sans-serif" font-size="18" font-weight="600">${esc(author.slice(0, 28))}</text>
    <text x="42" y="346" fill="rgba(255,255,255,0.55)" font-family="system-ui,sans-serif" font-size="13">DEMO AUDIOBOOKSHELF COVER</text>
  </svg>`;
  return { buffer: Buffer.from(svg, 'utf8'), contentType: 'image/svg+xml' };
}

export function createMockAbsClient() {
  const users = new Map([
    [
      'alice',
      {
        id: 'u_alice',
        username: 'alice',
        password: 'password',
        type: 'root',
        token: 'mock_token_alice',
        permissions: { download: true, update: true, delete: true, admin: true }
      }
    ],
    [
      'bob',
      {
        id: 'u_bob',
        username: 'bob',
        password: 'password',
        type: 'user',
        token: 'mock_token_bob',
        permissions: { download: true, update: false, delete: false, admin: false }
      }
    ]
  ]);

  const tokenToUser = new Map([
    ['mock_token_alice', users.get('alice')],
    ['mock_token_bob', users.get('bob')]
  ]);

  const libraries = [
    { id: 'lib_books', name: 'Audiobooks', mediaType: 'book', icon: 'audiobookshelf' },
    { id: 'lib_scifi', name: 'Sci-Fi & Fantasy', mediaType: 'book', icon: 'books-1' }
  ];

  const items = new Map([
    [
      'li_hailmary',
      {
        id: 'li_hailmary',
        libraryId: 'lib_books',
        mediaType: 'book',
        title: 'Project Hail Mary',
        subtitle: '',
        author: 'Andy Weir',
        authorsList: ['Andy Weir'],
        narrator: 'Ray Porter',
        series: '',
        seriesList: [],
        asin: 'B08G9PRS1K',
        isbn: '9780593135204',
        genres: ['Science Fiction', 'Adventure'],
        publishedYear: '2021',
        description: 'Ryland Grace is the sole survivor on a desperate, last-chance mission to save humanity.',
        duration: 58200,
        tags: ['sci-fi', 'space'],
        hasCover: true,
        addedAt: Date.now() - 86400000 * 60,
        colors: ['#1b2a4a', '#0f4c5c']
      }
    ],
    [
      'li_dune',
      {
        id: 'li_dune',
        libraryId: 'lib_books',
        mediaType: 'book',
        title: 'Dune',
        subtitle: 'Dune Chronicles, Book 1',
        author: 'Frank Herbert',
        authorsList: ['Frank Herbert'],
        narrator: 'Scott Brick, Orlagh Cassidy',
        series: 'Dune #1',
        seriesList: [{ name: 'Dune', sequence: '1' }],
        asin: 'B000R34YKC',
        isbn: '9780441172719',
        genres: ['Science Fiction', 'Classic'],
        publishedYear: '1965',
        description: 'Set on the desert planet Arrakis, Dune is the story of Paul Atreides and the battle for spice.',
        duration: 75720,
        tags: ['classic', 'desert'],
        hasCover: true,
        addedAt: Date.now() - 86400000 * 90,
        colors: ['#6b3e1b', '#2b1b12']
      }
    ],
    [
      'li_wayofkings',
      {
        id: 'li_wayofkings',
        libraryId: 'lib_scifi',
        mediaType: 'book',
        title: 'The Way of Kings',
        subtitle: 'The Stormlight Archive, Book 1',
        author: 'Brandon Sanderson',
        authorsList: ['Brandon Sanderson'],
        narrator: 'Michael Kramer, Kate Reading',
        series: 'The Stormlight Archive #1',
        seriesList: [{ name: 'The Stormlight Archive', sequence: '1' }],
        asin: 'B003ZWFO7E',
        isbn: '9780765326355',
        genres: ['Fantasy', 'Epic'],
        publishedYear: '2010',
        description: 'Roshar is a world of stone and storms, where knights of old once wielded Shardblades.',
        duration: 163800,
        tags: ['epic-fantasy'],
        hasCover: true,
        addedAt: Date.now() - 86400000 * 45,
        colors: ['#1d3557', '#457b9d']
      }
    ],
    [
      'li_atomic',
      {
        id: 'li_atomic',
        libraryId: 'lib_books',
        mediaType: 'book',
        title: 'Atomic Habits',
        subtitle: 'An Easy & Proven Way to Build Good Habits & Break Bad Ones',
        author: 'James Clear',
        authorsList: ['James Clear'],
        narrator: 'James Clear',
        series: '',
        seriesList: [],
        asin: 'B07RFSSYBH',
        isbn: '9780735211292',
        genres: ['Non-Fiction', 'Self-Help'],
        publishedYear: '2018',
        description: 'Tiny changes, remarkable results — a framework for improving every day.',
        duration: 19800,
        tags: ['habits'],
        hasCover: true,
        addedAt: Date.now() - 86400000 * 20,
        colors: ['#3d2c5e', '#1f1633']
      }
    ],
    [
      'li_piranesi',
      {
        id: 'li_piranesi',
        libraryId: 'lib_books',
        mediaType: 'book',
        title: 'Piranesi',
        subtitle: '',
        author: 'Susanna Clarke',
        authorsList: ['Susanna Clarke'],
        narrator: 'Chiwetel Ejiofor',
        series: '',
        seriesList: [],
        asin: 'B0859L6J6D',
        isbn: '9781635575637',
        genres: ['Fantasy', 'Mystery'],
        publishedYear: '2020',
        description: 'Piranesi lives in the House. Perhaps he always has. Inside its infinite halls, an ocean is imprisoned.',
        duration: 24900,
        tags: ['atmospheric'],
        hasCover: true,
        addedAt: Date.now() - 86400000 * 10,
        colors: ['#264653', '#2a9d8f']
      }
    ]
  ]);

  const progressByUser = new Map([
    [
      'u_alice',
      new Map([
        [
          'li_hailmary',
          {
            libraryItemId: 'li_hailmary',
            episodeId: null,
            duration: 58200,
            currentTime: 58200,
            progress: 1,
            isFinished: true,
            finishedAt: Date.now() - 86400000 * 14,
            lastUpdate: Date.now() - 86400000 * 14
          }
        ],
        [
          'li_dune',
          {
            libraryItemId: 'li_dune',
            episodeId: null,
            duration: 75720,
            currentTime: 34074,
            progress: 0.45,
            isFinished: false,
            hideFromContinueListening: false,
            finishedAt: null,
            lastUpdate: Date.now() - 86400000 * 2
          }
        ],
        [
          'li_piranesi',
          {
            libraryItemId: 'li_piranesi',
            episodeId: null,
            duration: 24900,
            currentTime: 4,
            progress: 0.00016,
            isFinished: false,
            hideFromContinueListening: false,
            finishedAt: null,
            lastUpdate: Date.now() - 86400000 * 5
          }
        ]
      ])
    ],
    [
      'u_bob',
      new Map([
        [
          'li_hailmary',
          {
            libraryItemId: 'li_hailmary',
            episodeId: null,
            duration: 58200,
            currentTime: 58200,
            progress: 1,
            isFinished: true,
            finishedAt: Date.now() - 86400000 * 7,
            lastUpdate: Date.now() - 86400000 * 7
          }
        ]
      ])
    ]
  ]);

  function getUserByToken(token) {
    const user = tokenToUser.get(token);
    if (!user) throw new AbsApiError('Invalid or expired token', 401);
    return user;
  }

  function formatAuthResponse(user) {
    const mpMap = progressByUser.get(user.id) || new Map();
    return {
      user: {
        id: user.id,
        username: user.username,
        type: user.type,
        token: user.token,
        permissions: user.permissions,
        mediaProgress: Array.from(mpMap.values())
      },
      userDefaultLibraryId: 'lib_books'
    };
  }

  return {
    async login(username, password) {
      const user = users.get(String(username || '').toLowerCase());
      if (!user || user.password !== password) {
        throw new AbsApiError('Invalid username or password (demo users: alice/password, bob/password)', 401);
      }
      return formatAuthResponse(user);
    },

    async authorize(token) {
      const user = getUserByToken(token);
      return formatAuthResponse(user);
    },

    async getLibraries(token) {
      getUserByToken(token);
      return libraries;
    },

    async getLibraryItems(token, libraryId) {
      getUserByToken(token);
      return Array.from(items.values())
        .filter((i) => i.libraryId === libraryId)
        .map(({ colors, ...rest }) => ({ ...rest, tags: [...rest.tags] }));
    },

    async getItem(token, itemId) {
      getUserByToken(token);
      const item = items.get(itemId);
      if (!item) throw new AbsApiError('Item not found', 404);
      const { colors, ...rest } = item;
      return { ...rest, tags: [...rest.tags] };
    },

    async updateProgress(token, itemId, payload) {
      const user = getUserByToken(token);
      const item = items.get(itemId);
      if (!item) throw new AbsApiError('Item not found', 404);
      if (!progressByUser.has(user.id)) progressByUser.set(user.id, new Map());
      const mpMap = progressByUser.get(user.id);
      const isFinished = Boolean(payload.isFinished);
      const duration = Number(payload.duration || item.duration || 0);
      mpMap.set(itemId, {
        libraryItemId: itemId,
        episodeId: null,
        duration,
        currentTime: isFinished ? duration : Number(payload.currentTime || 0),
        progress: isFinished ? 1 : Number(payload.progress || 0),
        isFinished,
        finishedAt: isFinished ? Number(payload.finishedAt || Date.now()) : null,
        lastUpdate: Date.now()
      });
      return true;
    },

    async updateItemTags(token, itemId, tags) {
      const user = getUserByToken(token);
      if (!user.permissions?.update && !user.permissions?.admin) {
        throw new AbsApiError('User does not have permission to update items', 403);
      }
      const item = items.get(itemId);
      if (!item) throw new AbsApiError('Item not found', 404);
      item.tags = Array.isArray(tags) ? [...tags] : [];
      return { id: item.id, media: { tags: item.tags } };
    },

    async fetchCover(token, itemId) {
      getUserByToken(token);
      const item = items.get(itemId);
      if (!item) return null;
      return svgCover(item.title, item.author, item.colors[0], item.colors[1]);
    },

    async startPlaybackSession(token, itemId) {
      const user = getUserByToken(token);
      const item = items.get(itemId);
      if (!item) throw new AbsApiError('Item not found', 404);
      const mp = progressByUser.get(user.id)?.get(itemId);
      const sessionId = `mock_sess_${itemId}_${Date.now()}`;
      const half = Math.floor(item.duration / 2);
      return {
        sessionId,
        libraryItemId: item.id,
        displayTitle: item.title,
        displayAuthor: item.author,
        duration: item.duration,
        currentTime: mp && !mp.isFinished ? Number(mp.currentTime || 0) : 0,
        playMethod: 0,
        chapters: [
          { id: 0, start: 0, end: half, title: 'Chapter 1' },
          { id: 1, start: half, end: item.duration, title: 'Chapter 2' }
        ],
        audioTracks: [
          {
            index: 1,
            startOffset: 0,
            duration: item.duration,
            title: `${item.title} - Part 1`,
            contentUrl: `/s/item/${item.id}/mock.wav`,
            mimeType: 'audio/wav'
          }
        ]
      };
    },

    async syncPlaybackSession(token, sessionId, { currentTime = 0, duration = 0 } = {}) {
      const user = getUserByToken(token);
      const m = String(sessionId || '').match(/^mock_sess_(li_[^_]+)_/);
      if (m) {
        const itemId = m[1];
        const item = items.get(itemId);
        if (item) {
          if (!progressByUser.has(user.id)) progressByUser.set(user.id, new Map());
          const dur = Number(duration || item.duration || 1);
          const cur = Math.max(0, Math.min(dur, Number(currentTime || 0)));
          const isFinished = cur >= dur - 1;
          progressByUser.get(user.id).set(itemId, {
            libraryItemId: itemId,
            episodeId: null,
            duration: dur,
            currentTime: cur,
            progress: dur > 0 ? cur / dur : 0,
            isFinished,
            finishedAt: isFinished ? Date.now() : null,
            lastUpdate: Date.now()
          });
        }
      }
      return true;
    },

    async closePlaybackSession(token, sessionId, payload = {}) {
      return this.syncPlaybackSession(token, sessionId, payload);
    },

    async streamAudioTrack(token, _contentUrl, rangeHeader = null) {
      getUserByToken(token);
      // Generate a tiny 1-second silent PCM WAV buffer (8000 Hz, 8-bit mono)
      const sampleRate = 8000;
      const dataSize = sampleRate;
      const buf = Buffer.alloc(44 + dataSize);
      buf.write('RIFF', 0);
      buf.writeUInt32LE(36 + dataSize, 4);
      buf.write('WAVE', 8);
      buf.write('fmt ', 12);
      buf.writeUInt32LE(16, 16);
      buf.writeUInt16LE(1, 20);
      buf.writeUInt16LE(1, 22);
      buf.writeUInt32LE(sampleRate, 24);
      buf.writeUInt32LE(sampleRate, 28);
      buf.writeUInt16LE(1, 32);
      buf.writeUInt16LE(8, 34);
      buf.write('data', 36);
      buf.writeUInt32LE(dataSize, 40);
      buf.fill(128, 44);

      if (rangeHeader) {
        const m = String(rangeHeader).match(/bytes=(\d+)-(\d*)/);
        if (m) {
          const start = Math.min(buf.length - 1, Number(m[1]));
          const end = m[2] ? Math.min(buf.length - 1, Number(m[2])) : buf.length - 1;
          const slice = buf.subarray(start, end + 1);
          return new Response(slice, {
            status: 206,
            headers: {
              'Content-Type': 'audio/wav',
              'Content-Length': String(slice.length),
              'Content-Range': `bytes ${start}-${end}/${buf.length}`,
              'Accept-Ranges': 'bytes'
            }
          });
        }
      }
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Length': String(buf.length),
          'Accept-Ranges': 'bytes'
        }
      });
    },

    async getListeningStats(token) {
      getUserByToken(token);
      const todayKey = new Date().toISOString().slice(0, 10);
      return {
        totalTime: 54000,
        today: 2400,
        days: { [todayKey]: 2400 },
        dayOfWeek: {
          Monday: 7200,
          Tuesday: 5400,
          Wednesday: 9000,
          Thursday: 6300,
          Friday: 10800,
          Saturday: 8100,
          Sunday: 7200
        },
        topItems: [
          { itemId: 'li_hailmary', title: 'Project Hail Mary', author: 'Andy Weir', timeListening: 32000 },
          { itemId: 'li_dune', title: 'Dune', author: 'Frank Herbert', timeListening: 22000 }
        ],
        recentSessions: []
      };
    },

    async getListeningSessions(token, { page = 0, itemsPerPage = 50 } = {}) {
      getUserByToken(token);
      const now = Date.now();
      const sessions = [
        {
          sessionId: 'abs_sess_1',
          itemId: 'li_hailmary',
          title: 'Project Hail Mary',
          author: 'Andy Weir',
          duration: 58200,
          timeListening: 2400,
          startTime: 12000,
          currentTime: 14400,
          startedAt: now - 3600 * 1000,
          updatedAt: now - 1200 * 1000,
          clientName: 'Abs Android',
          deviceLabel: 'Abs Android · Android',
          source: 'audiobookshelf'
        },
        {
          sessionId: 'abs_sess_2',
          itemId: 'li_dune',
          title: 'Dune',
          author: 'Frank Herbert',
          duration: 75600,
          timeListening: 1800,
          startTime: 3600,
          currentTime: 5400,
          startedAt: now - 24 * 3600 * 1000,
          updatedAt: now - 23.5 * 3600 * 1000,
          clientName: 'ABS Companion Web',
          deviceLabel: 'ABS Companion Web',
          source: 'audiobookshelf'
        }
      ];
      return {
        total: sessions.length,
        numPages: 1,
        page,
        itemsPerPage,
        sessions
      };
    }
  };
}
