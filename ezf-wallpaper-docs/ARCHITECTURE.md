# System Architecture

## 1. Overview

**Ezzy Free Wallpaper Organizer** is a monolithic, local-first client-server application. A lightweight Node.js HTTP server serves both the static single-page frontend (`public/`) and a JSON REST + media API, while persisting all state directly to the local filesystem (`local-data/`, `wallpapers/`, `current-wallpaper/`, `favorites/`).

```mermaid
flowchart LR
    Browser["Browser SPA (public/index.html, app.js, style.css)"]
    Server["Node.js HTTP Server (server.js :7905)"]
    ImgParser["Image Header Parser (lib/imageDimensions.js)"]
    Catalog["local-data/wallpapers.json & settings.json"]
    Library["wallpapers/<Category>/ (Source of Truth)"]
    Shuffle["current-wallpaper/ (Windows Slideshow)"]
    Favs["favorites/ (Optional Mirror)"]
    WinOS["Windows OS (explorer.exe & user32.dll)"]

    Browser <-->|"REST API + Media Streams"| Server
    Server --> ImgParser
    Server <--> Catalog
    Server <--> Library
    Server --> Shuffle
    Server --> Favs
    Server -->|"Set Desktop / Open Folder"| WinOS
```

---

## 2. Directory Structure

```text
ezzy-free-wallpaper-organizer/
├── server.js                    # HTTP server, REST API, filesystem sync, Windows integration
├── package.json                 # Project metadata and start scripts (no external deps)
├── start-wallpaper-organizer.bat# Windows one-click launcher (opens browser + starts server)
├── README.md                    # Project overview
├── lib/
│   └── imageDimensions.js       # Pure-JS binary header parser (PNG, JPEG, GIF, BMP, WebP)
├── public/
│   ├── index.html               # SPA shell, sidebar, toolbar, and modals
│   ├── app.js                   # Client state, filtering, API calls, drag & drop, lightbox
│   └── style.css                # Dark-mode responsive UI styling
├── local-data/
│   ├── wallpapers.json          # Persisted wallpaper catalog & metadata
│   └── settings.json            # Folder paths & auto-sync preferences
├── wallpapers/                  # Organized library (subfolders = categories)
│   ├── Abstract/
│   ├── Minimal/
│   └── Nature/
├── current-wallpaper/           # Synced subset for Windows Desktop Slideshow
├── favorites/                   # Optional mirror of favorited wallpapers
└── ezf-wallpaper-docs/          # Project documentation
```

---

## 3. Backend Architecture (`server.js` & `lib/imageDimensions.js`)

### 3.1 Startup & Initialization
1. `loadSettings()` ensures `local-data/`, `libraryFolder`, `currentWallpaperFolder`, and `favoritesFolder` exist. If `libraryFolder` is empty, it creates `Nature`, `Minimal`, `Abstract`, and `Uncategorized`.
2. `scanAndSyncCatalog(initialSettings)` walks `libraryFolder`, reconciles disk files against `local-data/wallpapers.json`, checks `current-wallpaper/` and `favorites/` for sync status, extracts missing image dimensions, and writes the updated `wallpapers.json`.
3. `http.createServer` binds to `process.env.PORT || 7905`.

### 3.2 Pure-JS Image Inspection (`lib/imageDimensions.js`)
Reads up to the first `64 KB` (`65536` bytes) of each image file to parse width and height from binary headers:
- **PNG:** IHDR chunk at bytes `16..23`.
- **GIF:** Logical screen descriptor at bytes `6..9`.
- **BMP:** DIB header at bytes `18..25`.
- **WebP:** `VP8 ` (lossy), `VP8L` (lossless), and `VP8X` (extended) RIFF chunks.
- **JPEG:** Scans `0xFF` markers for Start of Frame (`SOF0`–`SOF3`, `SOF5`–`SOF7`, `SOF9`–`SOF11`, `SOF13`–`SOF15`).

### 3.3 Filesystem Sync Strategy
- **Library as Source of Truth:** Original files live in `wallpapers/<Category>/<filename>`.
- **Synced Copies:** Files copied to `current-wallpaper/` or `favorites/` are prefixed with their category (`<Category>_<filename>`, or `<filename>` if `Uncategorized`) via `getSyncedFilename()` to prevent filename collisions across categories.
- **Category Moves:** Updating `category` via `PATCH /api/wallpapers/:id` uses `fs.renameSync` to move the source file, removes stale prefixed copies from `current-wallpaper/` and `favorites/`, and re-copies under the new prefixed name if active.

### 3.4 Windows OS Integration
- **Open Folder (`POST /api/system/open-folder`):** Spawns `explorer.exe` with the target folder path when `process.platform === 'win32'`.
- **Set Desktop Wallpaper (`POST /api/system/set-wallpaper/:id`):** Executes an inline PowerShell script via `execFile('powershell.exe', ...)` that P/Invokes `user32.dll` `SystemParametersInfo(0x0014, 0, path, 0x01 | 0x02)` to immediately update the Windows desktop background and persist it to the user profile.

---

## 4. Frontend Architecture (`public/`)

The frontend is a zero-build Vanilla JS SPA (`public/app.js`) organized around a single reactive `state` object:
- **State:** `wallpapers`, `categories`, `stats`, `settings`, `view`, `category`, `aspect`, `tag`, `search`, `sort`, `compact`, `activeDetailId`.
- **Rendering Pipeline:** `renderAll()` invokes `renderHeaderAndStats()`, `renderSidebar()`, and `renderGrid()`. Filtering and sorting run client-side in `getFilteredWallpapers()` for instant feedback.
- **Upload Flow:** Drag-and-drop or file-input selections are converted to Base64 `dataUrl` strings via `FileReader` and posted sequentially to `POST /api/upload`.
- **Lightbox & Keyboard Navigation:** `detailModal` supports `Esc` to close and `←` / `→` to step through the currently filtered list.

---

## 5. Security & Safety Boundaries

- **Path Traversal Prevention:** `safeResolveInside(baseDir, relPath)` resolves absolute paths and verifies the target stays inside `baseDir` before serving media, serving static files, moving files, or deleting files.
- **Input Sanitization:** `sanitizeSegment(name)` strips `< > : " / \ | ? *` and control characters from category names and uploaded filenames.
- **Payload Limits:** `readJsonBody(req, maxBytes)` enforces a `60 MB` (`60 * 1024 * 1024` bytes) cap on incoming JSON bodies to protect memory during Base64 uploads.
- **HTML Escaping:** All user-supplied strings (`title`, `category`, `tags`) are escaped via `escapeHtml()` / `escapeAttr()` before DOM insertion.
