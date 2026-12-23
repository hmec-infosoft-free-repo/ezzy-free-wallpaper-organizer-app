---
name: adding-wallpaper-skill
description: Detailed workflow and rules for adding, categorizing, tagging, and organizing wallpapers in Ezzy Free Wallpaper Organizer (`wallpapers/` + `lib/json/`).
---

# Adding & Organizing Wallpapers Skill

Use this skill whenever adding new wallpaper images, creating category/subcategory folders, or organizing existing wallpapers into the structured `wallpapers/` library and `lib/json/` catalog.

---

## 1. Key Paths & Architecture

| Purpose | Path | Notes |
| :--- | :--- | :--- |
| **Public Site Config** | `public/common/config.json` | Publicly safe site metadata (`appName`, `version`, `port`, `localUrl`). Committed to Git. |
| **Common Footer** | `public/common/footer.js` | Shared single-line footer displaying the app name and site version. |
| **Library Root** | `wallpapers/` | Source of truth (git-ignored). Subfolders act as categories & subcategories. |
| **Shuffle Folder** | `wallpapers/current-wallpaper/` | Flat synced subset used by Windows Desktop Slideshow. Excluded from library scans. |
| **Favorites Mirror** | `wallpapers/favorite-wallpaper/` | Flat mirror of favorited wallpapers. Excluded from library scans. |
| **Wallpaper Catalog** | `wallpapers/local-data/wallpapers.json` | Full metadata index (UUID, title, tags, resolution, aspect ratio, sync flags). Git-ignored. |
| **Folder Tree & Rules** | `wallpapers/local-data/folders.json` | Hierarchical folder tree (`fileCount`, `files`, `subfolders`) + `organizingRules`. Git-ignored. |
| **App Settings** | `wallpapers/local-data/settings.json` | Confidential local folder paths and `autoSyncFavoritesToCurrent` / `autoSyncFavoritesFolder` flags. Git-ignored. |

> **Important:**
> - Never place original wallpapers directly inside `wallpapers/current-wallpaper/`, `wallpapers/favorite-wallpaper/`, or `wallpapers/local-data/`.
> - Do not create root-level `favorites/`, `current-wallpaper/`, or `local-data/` folders—all image and confidential local-path data stays inside `wallpapers/`.

---

## 2. Supported Image Formats & Naming Rules

- **Supported extensions:** `.jpg`, `.jpeg`, `.png`, `.webp`, `.bmp`, `.gif`
- **Filename convention:**
  - Use lowercase, hyphen-separated descriptive names (e.g., `gotham-night-batman.png`, `lamborghini-aventador-svj.jpg`, `alpine-snow-peak.webp`).
  - Avoid special characters (`< > : " / \ | ? *`). `server.js` sanitizes invalid characters to `_` via `sanitizeSegment()`.
- **Synced copy naming (`current-wallpaper` & `favorite-wallpaper`):**
  - Automatically prefixed with the category path (`/` replaced by `_`), e.g.:
    - `Comics/DC/batman.png` → `Comics_DC_batman.png`
    - `Cars/Lamborghini/aventador.jpg` → `Cars_Lamborghini_aventador.jpg`
    - `Uncategorized` → `filename.ext`

---

## 3. Category & Subcategory Hierarchy

Place images into the most specific matching subfolder inside `wallpapers/`:

```text
wallpapers/
├── Abstract/
├── Minimal/
├── Comics/
│   ├── DC/          (Batman, Superman, Joker, Flash, Wonder Woman, Gotham)
│   ├── Marvel/      (Spider-Man, Iron Man, Avengers, Thor, Hulk, Venom, Deadpool)
│   └── Anime/       (Naruto, Goku, One Piece, anime/manga art)
├── Cars/
│   ├── Lamborghini/ (Aventador, Huracan, Revuelto, Urus)
│   ├── Ferrari/     (SF90, LaFerrari, 488, F40, Enzo)
│   ├── Mercedes/    (AMG, Benz, G-Wagon, Maybach)
│   ├── Porsche/     (911, GT3, Taycan, Carrera)
│   └── BMW/         (M3, M4, M5, M8)
└── Nature/
    ├── Mountains/   (Alps, peaks, summits, snow mountains)
    ├── Seas/        (Oceans, beaches, waves, reefs, coasts)
    ├── Forests/     (Woods, pine, jungle, trees)
    └── Sunsets/     (Sunrise, dusk, horizon, golden hour)
```

- Check `organizingRules` in `lib/json/folders.json` for keyword-to-category mappings before choosing a folder.
- If a new category or subcategory is needed (e.g., `Cars/Audi` or `Space/Nebula`), create it inside `wallpapers/` (or via `POST /api/categories` with `{ "name": "Cars/Audi" }`).

---

## 4. Three Ways to Add Wallpapers

### Method A: Web UI (Drag & Drop or `+ Add Wallpapers`)
1. Start the server (`node server.js` or press **F5**) and open `http://localhost:7905`.
2. **Drag & Drop** image files anywhere onto the browser window, OR click **+ Add Wallpapers**.
3. Select the target **Folder (Category)** (e.g., `Comics/DC`, `Cars/Lamborghini`, `Nature/Mountains`).
4. Add comma-separated **Tags** (e.g., `4k, dark, batman`) and optionally check **Mark Favorite** or **Copy to Current Shuffle**.
5. The server saves the file to `wallpapers/<Category>/`, parses width/height/aspect ratio via `lib/imageDimensions.js`, and updates `lib/json/wallpapers.json` + `lib/json/folders.json`.

### Method B: Direct File Drop + Rescan (Best for Bulk Imports)
1. Copy or move image files directly into the appropriate `wallpapers/<Category>/<Subcategory>/` folder on disk.
2. Trigger a rescan so `lib/json/wallpapers.json` and `lib/json/folders.json` stay in sync:
   - Click **🔄 Rescan** in the UI top bar, **OR**
   - Call the API:
     ```powershell
     Invoke-RestMethod -Method Post -Uri "http://localhost:7905/api/scan"
     ```

### Method C: Programmatic Upload via REST API (`POST /api/upload`)
- Send a JSON body (up to `60 MB`) containing `filename`, Base64 `dataUrl`, `category`, `title`, `tags`, `favorite`, and `inCurrent`:
  ```json
  {
    "filename": "lamborghini-revuelto.jpg",
    "category": "Cars/Lamborghini",
    "title": "Lamborghini Revuelto Night",
    "tags": ["lamborghini", "supercar", "dark", "4k"],
    "favorite": true,
    "inCurrent": true,
    "dataUrl": "data:image/jpeg;base64,..."
  }
  ```

---

## 5. Organizing & Categorizing Existing Wallpapers

### Moving a Wallpaper to Another Category
- **In UI:** Click a wallpaper card → change **Folder (Category)** in the Detail Lightbox → click **💾 Save Changes**.
- **Via API (`PATCH /api/wallpapers/:id`):**
  ```json
  {
    "category": "Nature/Mountains",
    "title": "Alpine Dawn",
    "tags": ["mountains", "dawn", "landscape"]
  }
  ```
- **What happens automatically:**
  - `server.js` physically moves the file on disk (`fs.renameSync`) into `wallpapers/<newCategory>/`.
  - Any stale prefixed copies in `wallpapers/current-wallpaper/` and `wallpapers/favorite-wallpaper/` are removed and re-copied with the new category prefix.

### Tagging Rules & Search/Filter Behavior
- **Required `tags` field:** Every wallpaper in `lib/json/wallpapers.json` must keep a `tags` array (`string[]`) so it can be searched in the top search bar and filtered via the sidebar **Tags** chips.
- **Auto-seeded tags on scan:** When `scanAndSyncCatalog()` discovers a new image on disk, `buildDefaultTags(category, filename)` automatically seeds lowercase tags from its category/subcategory path and filename words (e.g. `Cars/Lamborghini/aventador-svj.jpg` → `["cars", "lamborghini", "aventador", "svj"]`). Existing user-edited `tags` are always preserved.
- **Best practices:** Keep 2–5 concise, lowercase tags per wallpaper covering:
  1. **Subject:** `batman`, `lamborghini`, `mountain`, `ocean`
  2. **Mood / Palette:** `dark`, `neon`, `minimal`, `warm`, `pastel`
  3. **Display Fit:** `4k`, `ultrawide`, `dual-monitor`, `vertical`

### Aspect Ratio Classification (Auto-Detected)
`lib/imageDimensions.js` automatically classifies each image:
- `Ultrawide`: `width / height >= 2.1`
- `Landscape`: `1.25 <= width / height < 2.1`
- `Square`: `0.85 < width / height < 1.25`
- `Portrait`: `width / height <= 0.85`

---

## 6. Windows Shuffle & Favorites Workflow

- **Favorite (`❤️`):** Toggling favorite updates `favorite: true` in `lib/json/wallpapers.json` and, when `autoSyncFavoritesFolder` / `autoSyncFavoritesToCurrent` are `true` in `lib/json/settings.json`, mirrors the prefixed file into `wallpapers/favorite-wallpaper/` and `wallpapers/current-wallpaper/`.
- **Bulk Shuffle Actions (`POST /api/wallpapers/bulk`):**
  - `syncFavoritesToCurrent` — Syncs all favorites into `wallpapers/current-wallpaper/`.
  - `shufflePick` — Picks `count` (default `5`) random wallpapers from the filtered view into `wallpapers/current-wallpaper/`.
  - `addToCurrent` / `removeFromCurrent` — Adds or removes specific wallpaper IDs.
  - `clearCurrent` — Empties `wallpapers/current-wallpaper/` without deleting library originals.

---

## 7. Verification Checklist After Organizing

1. **Rescan completed:** Run `POST /api/scan` (or click **🔄 Rescan**) so `lib/json/wallpapers.json` and `lib/json/folders.json` reflect all files on disk.
2. **No duplicates:** Confirm `current-wallpaper/` and `favorite-wallpaper/` are not listed as categories in `lib/json/folders.json`.
3. **Valid dimensions & tags:** Check that newly added images resolved `width`, `height`, and `aspectRatio` (not `Unknown`) and have a populated `tags` array in `lib/json/wallpapers.json`.
4. **Git clean:** Verify `.gitignore` continues to exclude `wallpapers/` so large image binaries are never committed.
