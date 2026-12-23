# Product Requirements Document (PRD)

**Product Name:** Ezzy Free Wallpaper Organizer  
**Version:** 0.0.3  
**Author:** Harshal Mevada - HMEC Infosoft  

---

## 1. Problem Statement

Desktop users who collect wallpapers often end up with hundreds of unsorted image files scattered across folders. Windows built-in **Personalization → Background → Slideshow** only shuffles images from a single folder and provides no tagging, aspect-ratio filtering, favorite management, or metadata search. Existing organizer apps often require heavy runtimes, databases, or cloud accounts.

**Ezzy Free Wallpaper Organizer** solves this with a lightweight, local-first web UI backed by plain folders and JSON files, giving users fast visual organization while keeping a dedicated **Current Shuffle** folder synchronized for Windows Slideshow.

---

## 2. Target Users

- **Windows Desktop Users** who want an easy way to curate, favorite, and rotate desktop wallpapers using Windows Slideshow.
- **Multi-Monitor / Ultrawide Users** who need to filter wallpapers by resolution and aspect ratio (`Landscape`, `Ultrawide`, `Portrait`, `Square`).
- **Privacy-Conscious / Offline Users** who prefer a 100% local-first tool with zero cloud dependencies and human-readable JSON storage.

---

## 3. Goals & Non-Goals

### Goals
- **Zero-dependency execution:** Run directly with `node server.js` without `npm install` or external databases.
- **Folder-as-Category truth:** Subfolders inside `wallpapers/` represent categories; changing a wallpaper's category in the UI moves the actual file on disk.
- **Seamless Windows Slideshow Sync:** Maintain a `current-wallpaper/` folder that Windows Slideshow can point to directly.
- **Rich Local Metadata:** Persist titles, tags, favorites, dimensions, aspect ratio, and file size in `local-data/wallpapers.json`.
- **Fast Visual Browsing:** Provide instant search, multi-facet filtering, sorting, grid density toggle, and a keyboard-navigable lightbox.

### Non-Goals
- Cloud sync, user accounts, or multi-user authentication.
- Image editing (cropping, resizing, color grading).
- Background daemon scheduling for wallpaper rotation (delegated to Windows Slideshow, with an optional immediate "Set as Desktop Now" action).

---

## 4. Functional Requirements

### 4.1 Library Scanning & Folder Categories
- **FR-1:** On startup and on manual **Rescan**, recursively scan `libraryFolder` (default: `wallpapers/`) for supported image formats (`.jpg`, `.jpeg`, `.png`, `.webp`, `.bmp`, `.gif`), ignoring hidden entries starting with `.`.
- **FR-2:** Automatically initialize default category folders (`Nature`, `Minimal`, `Abstract`, `Uncategorized`) if the library folder is empty.
- **FR-3:** Allow users to create new category folders from the sidebar.
- **FR-4:** Moving a wallpaper to a different category in the detail editor must physically move the file on disk and update any synced copies in `current-wallpaper/` and `favorites/`.

### 4.2 Metadata & JSON Catalog
- **FR-5:** Extract image dimensions (`width`, `height`) and classify `aspectRatio` (`Ultrawide`, `Landscape`, `Portrait`, `Square`, `Unknown`) in pure JS without native binaries.
- **FR-6:** Reuse cached dimensions from `wallpapers.json` during rescans when `fileSize` has not changed.
- **FR-7:** Allow editing `title`, `tags`, `category`, `favorite`, and `inCurrent` per wallpaper.
- **FR-8:** Support exporting the full catalog as a downloadable `wallpapers.json` file.

### 4.3 Windows Shuffle & Favorites Sync
- **FR-9:** Display the active `currentWallpaperFolder` path in a top banner with one-click **Copy Path** and **Open Folder** (Windows Explorer) actions.
- **FR-10:** Support toggling individual wallpapers into/out of `current-wallpaper/` (`inCurrent`).
- **FR-11:** Support toggling `favorite` status, with configurable auto-sync to `current-wallpaper/` (`autoSyncFavoritesToCurrent`) and `favorites/` (`autoSyncFavoritesFolder`).
- **FR-12:** Provide bulk shuffle actions:
  - **Sync Favorites → Shuffle:** Copy all favorited wallpapers to `current-wallpaper/`.
  - **Shuffle Pick 5:** Randomly select 5 wallpapers from the current filtered view (replacing `current-wallpaper/`).
  - **Copy Filtered → Shuffle:** Copy all currently filtered wallpapers into `current-wallpaper/`.
  - **Clear Shuffle:** Remove all image files from `current-wallpaper/` while keeping library originals intact.

### 4.4 Search, Filter & Sort
- **FR-13:** Instant client-side search across `title`, `filename`, `category`, `resolution`, and `tags`.
- **FR-14:** Filter by **View** (`All Wallpapers`, `Favorites`, `Current Shuffle`), **Folder**, **Aspect Ratio**, and **Tags** (with live counts).
- **FR-15:** Sort by `Newest First`, `Name (A-Z)`, `Highest Resolution`, or `Largest File`, and toggle grid density (`Comfortable` vs `Compact`).

### 4.5 Upload, Detail Lightbox & Desktop Apply
- **FR-16:** Support adding wallpapers via the **+ Add Wallpapers** modal or global **Drag & Drop** anywhere in the browser window.
- **FR-17:** Provide a Detail Lightbox modal with image preview, metadata editing, previous/next navigation (`←` / `→` / `Esc`), permanent deletion from disk, and **Set as Desktop Now** (Windows `SystemParametersInfo`).

### 4.6 Settings
- **FR-18:** Allow configuring `libraryFolder`, `currentWallpaperFolder`, `favoritesFolder`, `autoSyncFavoritesToCurrent`, and `autoSyncFavoritesFolder` in the UI, persisted to `local-data/settings.json`.

---

## 5. Non-Functional Requirements

- **Portability:** Pure Node.js standard library (`http`, `fs`, `path`, `crypto`, `child_process`) + Vanilla HTML/CSS/JS.
- **Security:** Prevent directory traversal on all file serving, category moves, and deletions using path containment checks (`safeResolveInside`) and filename sanitization (`sanitizeSegment`).
- **Performance:** Lazy-load grid thumbnails (`loading="lazy"`), cache image dimensions by `fileSize`, and cap JSON upload bodies at `60 MB`.
