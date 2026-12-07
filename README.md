# ABS Companion — Ratings & Listen Tracker for Audiobookshelf

A lightweight, multi-user companion web app that runs in Docker alongside your existing [Audiobookshelf](https://www.audiobookshelf.org/) server without modifying Audiobookshelf or replacing its player.

## Features

- **Zero-Config Docker Setup:** Start the container with no required environment variables — on first open, enter your Audiobookshelf server URL right in the browser, test the connection, and sign in.
- **Zero Changes to Audiobookshelf:** Connects directly to your existing ABS REST API (including subpath installs like `/audiobookshelf`).
- **Built-in Audio Streaming & Driving Mode:** Stream audiobooks directly from Audiobookshelf (no files copied) with chapters, playback speed, sleep timer, progress sync, and a full-screen **Driving Mode** on mobile.
- **Native Android App (with Offline Downloads):** Companion Android APK with smartwatch, Bluetooth car, and lock-screen controls (`Media3`), 1-tap offline book downloads, Driving Mode, and **Reconnect & Sync** for VPN users.
- **Multi-User via ABS Login:** Everyone signs in with their existing Audiobookshelf username & password (or an ABS API token for OIDC/SSO). Each user gets personal ratings, notes, and listen history, plus shared community averages and reviews.
- **Half-Star Ratings (`0.5 – 5.0 ★`):** Rate books inline from the library grid or inside the book detail view.
- **Two-Way Finished Sync:** Reads your Audiobookshelf progress and finished status, and lets you mark books finished, unfinished, or reset progress back in Audiobookshelf.
- **Flexible Library Browsing:** Browse by **Books**, **Authors**, or **Series** (ordered `#1, #2, #3…`), filter by status or rating, and sort by **Recently Played** (default for *In Progress*), **Recently Added**, title, author, or rating.
- **Configurable Quick Open (`↗`):** Jump straight to any book in **Audiobookshelf**, **Audible**, or **Goodreads** (toggleable per user in Settings).
- **Written Reviews, Private Notes & Sharing:** Share reviews with other users, keep personal notes private, and export/import settings or labeled ratings & notes as JSON to share across servers.
- **Listen History & Stats:** Auto-logs finished books from ABS, supports manual re-listens/custom dates, and tracks personal & community stats (books finished, listening hours, rating distribution, monthly finishes, top-rated, and most re-listened).
- **Optional ABS Tag Sync:** Optionally write star ratings back to Audiobookshelf tags (`5-stars`, `alice:4.5-stars`, or `avg-4.5-stars`) while preserving all non-rating tags.

---

## Quick Start (Docker — Pre-built Image)

Pre-built multi-architecture images (`linux/amd64` and `linux/arm64`) are published to GitHub Container Registry:

```text
ghcr.io/sytar/abs-companion:latest
```

### Option A: Minimal `docker-compose.yml` (Recommended)

No environment variables required — just start the container and connect to Audiobookshelf in the browser:

```yaml
services:
  abs-companion:
    image: ghcr.io/sytar/abs-companion:latest
    container_name: abs-companion
    restart: unless-stopped
    ports:
      - "13379:13379"
    volumes:
      - abs_companion_data:/data

volumes:
  abs_companion_data:
```

Start it:

```bash
docker compose up -d
```

Then open `http://<your-server-ip>:13379`:
1. Enter your Audiobookshelf URL (e.g., `http://192.168.1.50:13378` or `http://192.168.1.50:13378/audiobookshelf`) and click **Save & Continue**.
2. Sign in with your Audiobookshelf account!

### Option B: Quick `docker run`

```bash
docker run -d \
  --name abs-companion \
  --restart unless-stopped \
  -p 13379:13379 \
  -v abs_companion_data:/data \
  ghcr.io/sytar/abs-companion:latest
```

### Option C: Add to your existing Audiobookshelf `docker-compose.yml`

If you already run Audiobookshelf in Docker Compose, drop `abs-companion` into the same file (you can enter `http://audiobookshelf:80` in the setup screen, or optionally pre-set `ABS_URL`):

```yaml
services:
  audiobookshelf:
    image: ghcr.io/advplyr/audiobookshelf:latest
    container_name: audiobookshelf
    ports:
      - "13378:80"
    # ...your existing volumes/config...

  abs-companion:
    image: ghcr.io/sytar/abs-companion:latest
    container_name: abs-companion
    restart: unless-stopped
    ports:
      - "13379:13379"
    volumes:
      - abs_companion_data:/data
    depends_on:
      - audiobookshelf

volumes:
  abs_companion_data:
```

### Option D: Build from source

```bash
git clone https://github.com/sytar/abs-companion.git
cd abs-companion
# In docker-compose.yml, uncomment `build: .` and comment out `image:`
docker compose up -d --build
```

---

## Android App

A native Android companion app (Kotlin + Jetpack Compose + AndroidX Media3) is included in [`android/`](android/) and built automatically on every release.

- **Direct APK Download:** Download **`abs-companion-android.apk`** from the [**Latest Release**](https://github.com/sytar/abs-companion/releases/latest) (no Play Store or GitHub sign-in required).
- **Features:**
  - Native background audio playback (`Media3`) with **smartwatch**, **Bluetooth car**, and **lock-screen** controls (`-15s` / `+30s`, play/pause, cover art, chapter info).
  - Full-screen **Driving Mode** with oversized buttons and keep-screen-on.
  - **1-tap Offline Downloads** — downloaded books play automatically from device storage with zero network/VPN required, and progress/ratings/notes sync back automatically once reconnected.
  - **Reconnect & Sync** button in the top bar and menu for quick recovery when switching between Wi-Fi, cellular, and VPN.
  - Smart per-tab sorting (**All** & **Offline** A–Z, **In Progress** by last listened, **Finished** by date finished, **Rated** by stars) — tap an active tab again to flip ascending/descending.

### Installing on Android
1. Download `abs-companion-android.apk` from [**Releases → Latest**](https://github.com/sytar/abs-companion/releases/latest) on your phone.
2. Tap the downloaded `.apk` to install *(allow "Install unknown apps" once when prompted)*.
3. Enter your ABS Companion Docker URL (e.g., `http://192.168.1.50:13379` over LAN or VPN) and sign in with your Audiobookshelf account.

---

## Self-Hosting Notes

- **Changing the ABS URL later:** Any Audiobookshelf **admin** account can update the server URL from **Settings → Connection & Household** (unless locked via the `ABS_URL` environment variable).
- **Audiobookshelf subpath installs:** If your Audiobookshelf runs under a subpath (e.g., `http://192.168.1.50:13378/audiobookshelf`), include the subpath when entering the URL.
- **HTTPS / Reverse Proxy:** Set `COOKIE_SECURE=true` only when accessing ABS Companion exclusively over HTTPS.
- **Host bind mounts:** The container runs as non-root user `node` (UID/GID `1000:1000`). If you prefer a bind mount (`./data:/data`) over a named volume, ensure the host directory is writable by UID `1000` (`mkdir -p data && chown -R 1000:1000 data`).

---

## Try Locally in Demo Mode (No ABS Server Required)

Requires Node.js 22.13+ (or Node.js 24):

```bash
npm install
npm run demo
```

Open `http://localhost:13379` and sign in with either demo account:
- `alice` / `password` (admin — can test ABS tag syncing)
- `bob` / `password` (standard user — test multi-user household ratings & reviews)

---

## Optional Environment Variables

None of these are required for a standard Docker install:

| Variable | Default | Description |
| --- | --- | --- |
| `ABS_URL` | *(unset — configured in Web UI)* | Optional override for the server-to-server Audiobookshelf URL |
| `ABS_PUBLIC_URL` | Same as `ABS_URL` | Optional browser URL used for **Open in Audiobookshelf** links |
| `PORT` | `13379` | HTTP port inside the container |
| `DATA_DIR` | `./data` (`/data` in Docker) | Directory where `companion.db` (SQLite) is stored |
| `COOKIE_SECURE` | `false` | Set `true` if accessed exclusively over HTTPS |
| `SESSION_TTL_DAYS` | `30` | How long sessions remain signed in |
| `APP_TITLE` | `ABS Companion` | Title displayed in the header |
| `MOCK_ABS` | `false` | Set `true` to run against built-in sample audiobooks |

---

## License

[GPL-3.0](LICENSE)
