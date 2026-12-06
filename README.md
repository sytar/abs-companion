# ABS Companion — Ratings & Listen Tracker for Audiobookshelf

A lightweight, multi-user companion web app that runs in Docker alongside your existing [Audiobookshelf](https://www.audiobookshelf.org/) server without modifying Audiobookshelf or replacing its player.

## Features

- **Zero changes to Audiobookshelf:** Connects directly to your existing ABS REST API (including subpath installs like `/audiobookshelf`).
- **Multi-user via ABS Login:** Everyone signs in with their existing Audiobookshelf username & password (or an ABS API token for OIDC/SSO). Each user gets personal ratings, notes, and listen history, plus shared household averages and reviews.
- **Half-Star Ratings (`0.5 – 5.0 ★`):** Rate books inline from the library grid or inside the book detail modal.
- **Two-Way Finished Sync:** Reads your Audiobookshelf progress and finished status, and lets you mark books finished or unfinished back in Audiobookshelf.
- **Flexible Library Browsing:** Browse by **Books**, **Authors**, or **Series** (ordered `#1, #2, #3…`), filter by status or rating, and sort by **Recently Played** (default for *In Progress*), **Recently Added**, title, author, or rating.
- **Configurable Quick Open (`↗`):** Jump straight to any book in **Audiobookshelf**, **Audible**, or **Goodreads** (toggleable per user in Settings).
- **Written Reviews & Private Notes:** Share reviews with your household or check **Keep private** for personal notes.
- **Listen History & Stats:** Auto-logs finished books from ABS, supports manual re-listens/custom dates, and tracks personal & household stats (books finished, listening hours, rating distribution, monthly finishes, top-rated, and most re-listened).
- **Optional ABS Tag Sync:** Optionally write star ratings back to Audiobookshelf tags (`5-stars`, `alice:4.5-stars`, or `avg-4.5-stars`) while preserving all non-rating tags.

---

## Quick Start (Docker — Pre-built Image)

Pre-built multi-architecture images (`linux/amd64` and `linux/arm64`) are published to GitHub Container Registry:

```text
ghcr.io/sytar/abs-companion:latest
```

### Option A: Standalone `docker-compose.yml`

Create a `docker-compose.yml` on your Docker host:

```yaml
services:
  abs-companion:
    image: ghcr.io/sytar/abs-companion:latest
    container_name: abs-companion
    restart: unless-stopped
    ports:
      - "13379:13379"
    environment:
      # Internal URL used by this container to reach Audiobookshelf
      - ABS_URL=http://192.168.1.50:13378
      # Browser-accessible URL for "Open in Audiobookshelf" links
      - ABS_PUBLIC_URL=http://192.168.1.50:13378
      - DATA_DIR=/data
      - COOKIE_SECURE=false
    volumes:
      - abs_companion_data:/data

volumes:
  abs_companion_data:
```

Start it:

```bash
docker compose up -d
```

Then open `http://<your-server-ip>:13379` and sign in with your Audiobookshelf account.

### Option B: Add to your existing Audiobookshelf `docker-compose.yml`

If you already run Audiobookshelf in Docker Compose, add `abs-companion` to the same stack so they communicate over Docker's internal network:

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
    environment:
      - ABS_URL=http://audiobookshelf:80
      - ABS_PUBLIC_URL=http://192.168.1.50:13378
      - DATA_DIR=/data
    volumes:
      - abs_companion_data:/data
    depends_on:
      - audiobookshelf

volumes:
  abs_companion_data:
```

### Option C: Quick `docker run`

```bash
docker run -d \
  --name abs-companion \
  --restart unless-stopped \
  -p 13379:13379 \
  -e ABS_URL=http://192.168.1.50:13378 \
  -e ABS_PUBLIC_URL=http://192.168.1.50:13378 \
  -v abs_companion_data:/data \
  ghcr.io/sytar/abs-companion:latest
```

### Option D: Build from source

```bash
git clone https://github.com/sytar/abs-companion.git
cd abs-companion
cp .env.example .env
# Edit .env with your ABS_URL and ABS_PUBLIC_URL
docker compose up -d --build
```

*(In `docker-compose.yml`, uncomment `build: .` and comment out `image:` if building locally.)*

---

## Self-Hosting Notes

- **Audiobookshelf subpath installs:** If your Audiobookshelf runs under a subpath (e.g., `http://192.168.1.50:13378/audiobookshelf`), include the subpath in both `ABS_URL` and `ABS_PUBLIC_URL`.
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

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `ABS_URL` | `http://audiobookshelf:80` | Server-to-server URL for Audiobookshelf API calls |
| `ABS_PUBLIC_URL` | Same as `ABS_URL` | Browser URL used for **Open in Audiobookshelf** links |
| `PORT` | `13379` | HTTP port inside the container |
| `DATA_DIR` | `./data` (`/data` in Docker) | Directory where `companion.db` (SQLite) is stored |
| `COOKIE_SECURE` | `false` | Set `true` if accessed exclusively over HTTPS |
| `SESSION_TTL_DAYS` | `30` | How long sessions remain signed in |
| `APP_TITLE` | `ABS Companion` | Title displayed in the header |
| `MOCK_ABS` | `false` | Set `true` to run against built-in sample audiobooks |

---

## License

[MIT](LICENSE)
