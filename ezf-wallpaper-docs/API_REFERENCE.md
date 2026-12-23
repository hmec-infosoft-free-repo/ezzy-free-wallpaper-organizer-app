# API Reference

**Base URL:** `http://localhost:7905`  
All JSON responses include `Content-Type: application/json; charset=utf-8`, `Access-Control-Allow-Origin: *`, and `Cache-Control: no-store`.

---

## 1. Catalog & Wallpaper Endpoints

### `GET /api/wallpapers`
Returns the full wallpaper catalog, discovered categories, summary statistics, and current settings.

- **Response (`200 OK`):**
  ```json
  {
    "wallpapers": [ /* Wallpaper[] */ ],
    "categories": ["Abstract", "Minimal", "Nature", "Uncategorized"],
    "stats": {
      "totalWallpapers": 3,
      "favoriteCount": 1,
      "inCurrentCount": 1,
      "currentFolderFileCount": 1,
      "totalBytes": 27094
    },
    "settings": { /* Settings */ }
  }
  ```

### `POST /api/scan`
Recursively rescans `libraryFolder`, extracts dimensions for new/changed files, reconciles `current-wallpaper/` and `favorites/` sync flags, and persists `local-data/wallpapers.json`.

- **Response (`200 OK`):** Same shape as `GET /api/wallpapers`.

### `GET /api/export/json`
Downloads the current catalog as an attachment (`wallpapers.json`).

- **Response (`200 OK`):**
  - Header: `Content-Disposition: attachment; filename="wallpapers.json"`
  - Body: `{ "exportedAt": "...", "total": 3, "wallpapers": [...] }`

### `POST /api/upload`
Uploads a Base64-encoded image into the library, extracts dimensions, and optionally copies it to `favorites/` or `current-wallpaper/`.

- **Request Body (`application/json`, max 60 MB):**
  ```json
  {
    "filename": "sunset.png",
    "dataUrl": "data:image/png;base64,...",
    "category": "Nature",
    "title": "Sunset Horizon",
    "tags": ["sunset", "4k"],
    "favorite": false,
    "inCurrent": false
  }
  ```
- **Responses:**
  - `201 Created`: `{ "wallpaper": { ... }, "categories": [...], "stats": { ... } }`
  - `400 Bad Request`: Missing `filename`/`dataUrl`, unsupported extension, or invalid `dataUrl`.

### `PATCH /api/wallpapers/:id`
Updates metadata (`title`, `tags`), moves the file to a new `category` folder on disk, or toggles `favorite` / `inCurrent` sync state.

- **Request Body (`application/json`, all fields optional):**
  ```json
  {
    "title": "New Title",
    "category": "Minimal",
    "tags": ["dark", "minimal"],
    "favorite": true,
    "inCurrent": true
  }
  ```
- **Responses:**
  - `200 OK`: `{ "wallpaper": { ... }, "categories": [...], "stats": { ... } }`
  - `404 Not Found`: `{ "error": "Wallpaper not found" }`

### `DELETE /api/wallpapers/:id`
Permanently deletes the wallpaper file from `libraryFolder`, removes any synced copies from `current-wallpaper/` and `favorites/`, and updates `wallpapers.json`.

- **Responses:**
  - `200 OK`: `{ "deletedId": "<uuid>", "categories": [...], "stats": { ... } }`
  - `404 Not Found`: `{ "error": "Wallpaper not found" }`

### `POST /api/wallpapers/bulk`
Performs batch operations on `current-wallpaper/` and `favorites/`.

- **Request Body (`application/json`):**
  ```json
  {
    "action": "syncFavoritesToCurrent | clearCurrent | addToCurrent | removeFromCurrent | shufflePick",
    "ids": ["<uuid>", "..."],
    "count": 5,
    "replaceCurrent": true
  }
  ```
  - `syncFavoritesToCurrent`: Copies all `favorite: true` wallpapers to `current-wallpaper/` (and `favorites/` if enabled).
  - `clearCurrent`: Deletes all image files in `current-wallpaper/` and sets `inCurrent: false` on all entries.
  - `addToCurrent` / `removeFromCurrent`: Adds or removes the specified `ids` in `current-wallpaper/`.
  - `shufflePick`: Randomly picks `count` (clamped `1..100`, default `5`) from `ids` (or all wallpapers if `ids` is empty); clears `current-wallpaper/` first when `replaceCurrent: true`.
- **Responses:**
  - `200 OK`: `{ "wallpapers": [...], "categories": [...], "stats": { ... } }`
  - `400 Bad Request`: `{ "error": "Unknown bulk action" }`

---

## 2. Category & Settings Endpoints

### `POST /api/categories`
Creates a new category subfolder inside `libraryFolder`.

- **Request Body:** `{ "name": "Cyberpunk" }`
- **Responses:**
  - `201 Created`: `{ "category": "Cyberpunk", "categories": [...] }`
  - `400 Bad Request`: `{ "error": "Invalid category name" }`

### `GET /api/settings`
Returns the contents of `local-data/settings.json` merged with defaults.

- **Response (`200 OK`):** Settings JSON object.

### `PUT /api/settings`
Updates folder paths and auto-sync preferences, ensures directories exist, saves `settings.json`, and triggers a full `scanAndSyncCatalog()`.

- **Request Body:**
  ```json
  {
    "libraryFolder": "D:\\path\\to\\wallpapers",
    "currentWallpaperFolder": "D:\\path\\to\\current-wallpaper",
    "favoritesFolder": "D:\\path\\to\\favorites",
    "autoSyncFavoritesToCurrent": true,
    "autoSyncFavoritesFolder": true
  }
  ```
- **Response (`200 OK`):** `{ "settings": {...}, "wallpapers": [...], "categories": [...], "stats": {...} }`

---

## 3. System & Media Endpoints

### `POST /api/system/open-folder`
Opens a configured folder in Windows Explorer (`explorer.exe`).

- **Request Body:** `{ "target": "current" | "library" | "favorites" }` (defaults to `"current"`).
- **Response (`200 OK`):** `{ "opened": "<resolved-folder-path>" }`

### `POST /api/system/set-wallpaper/:id`
Immediately sets the specified wallpaper as the Windows desktop background using `SystemParametersInfo`.

- **Responses:**
  - `200 OK`: `{ "ok": true, "wallpaper": { ... } }`
  - `404 Not Found`: Wallpaper or file missing.
  - `500 Internal Server Error`: Non-Windows platform or PowerShell execution error.

### `GET /media/wallpaper/:id`
Streams the image file for wallpaper `:id` from `libraryFolder` with the appropriate MIME type.

### `GET /media/current/:filename`
Streams an image file directly from `currentWallpaperFolder`.
