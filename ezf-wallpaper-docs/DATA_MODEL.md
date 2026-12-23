# Data Model & Storage Specification

All application state is stored as human-readable JSON files in `local-data/`.

---

## 1. Wallpaper Catalog (`local-data/wallpapers.json`)

Top-level structure:

```json
{
  "updatedAt": "2026-12-23T06:06:09.272Z",
  "total": 3,
  "wallpapers": [ /* Wallpaper[] */ ]
}
```

### Wallpaper Object Schema

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` (UUID v4) | Unique identifier generated via `crypto.randomUUID()`. |
| `filename` | `string` | Base filename on disk (e.g. `slate-dusk.png`). |
| `title` | `string` | Display title; defaults to filename without extension, with `-`/`_` replaced by spaces. |
| `relativePath` | `string` | Forward-slash path relative to `libraryFolder` (e.g. `Minimal/slate-dusk.png`). |
| `category` | `string` | Top-level folder name inside `libraryFolder`, or `Uncategorized` if at root. |
| `tags` | `string[]` | Deduplicated list of user-assigned tags. |
| `favorite` | `boolean` | Whether the wallpaper is marked as a favorite. |
| `inCurrent` | `boolean` | Whether a copy exists in `currentWallpaperFolder`. |
| `width` | `number \| null` | Image width in pixels (parsed from file header). |
| `height` | `number \| null` | Image height in pixels (parsed from file header). |
| `resolution` | `string` | Formatted as `"<width>x<height>"` or `"Unknown"`. |
| `aspectRatio` | `string` | One of `Ultrawide`, `Landscape`, `Portrait`, `Square`, `Unknown`. |
| `fileSize` | `number` | File size in bytes (`stat.size`). |
| `ext` | `string` | Lowercase file extension (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`). |
| `addedAt` | `string` (ISO 8601) | Timestamp when first added or file `birthtime`. |
| `updatedAt` | `string` (ISO 8601) | Timestamp of last metadata or sync update. |
| `inFavoritesFolder` | `boolean` *(optional)* | Set during scan if `favorite` is `true` and the file is present in `favoritesFolder`. |

---

## 2. Settings (`local-data/settings.json`)

```json
{
  "appName": "Ezzy Free Wallpaper Organizer",
  "version": "0.0.3",
  "port": 7905,
  "libraryFolder": "D:\\hmec-infosoft\\my web dev8\\ezzy-free-wallpaper-organizer\\wallpapers",
  "currentWallpaperFolder": "D:\\hmec-infosoft\\my web dev8\\ezzy-free-wallpaper-organizer\\current-wallpaper",
  "favoritesFolder": "D:\\hmec-infosoft\\my web dev8\\ezzy-free-wallpaper-organizer\\favorites",
  "autoSyncFavoritesToCurrent": true,
  "autoSyncFavoritesFolder": true
}
```

| Field | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `appName` | `string` | `"Ezzy Free Wallpaper Organizer"` | Application display name. |
| `version` | `string` | `"0.0.3"` | Application version. |
| `port` | `number` | `7905` | HTTP server port (`process.env.PORT \|\| 7905`). |
| `libraryFolder` | `string` | `<root>/wallpapers` | Root directory for categorized wallpaper files. |
| `currentWallpaperFolder` | `string` | `<root>/current-wallpaper` | Target directory for Windows Slideshow shuffle. |
| `favoritesFolder` | `string` | `<root>/favorites` | Mirror directory for favorited wallpapers. |
| `autoSyncFavoritesToCurrent` | `boolean` | `true` | Automatically copy/remove from `currentWallpaperFolder` when `favorite` changes. |
| `autoSyncFavoritesFolder` | `boolean` | `true` | Automatically copy/remove from `favoritesFolder` when `favorite` changes. |

---

## 3. Aspect Ratio Classification Rules

Defined in `lib/imageDimensions.js` (`classifyAspectRatio(width, height)`):

| Aspect Ratio (`width / height`) | Classification |
| :--- | :--- |
| Missing `width` or `height` | `Unknown` |
| `ratio >= 2.1` | `Ultrawide` |
| `1.25 <= ratio < 2.1` | `Landscape` |
| `0.85 < ratio < 1.25` | `Square` |
| `ratio <= 0.85` | `Portrait` |

---

## 4. Folder Organization Tree (`local-data/folders.json`)

Maintained automatically by `saveFoldersJson()` during startup, `/api/scan`, and `/api/categories` (preserving custom `organizingRules`):

- `folders`: Recursive tree of category folders (`name`, `path`, `fileCount`, `files`, `subfolders`), supporting nested categories such as `Comics/DC`, `Comics/Marvel`, `Cars/Lamborghini`, `Cars/Ferrari`, `Cars/Mercedes`, `Nature/Mountains`, `Nature/Seas`.
- `organizingRules`: Keyword-to-folder mapping rules (`keywords` → `targetCategory`) for organizing incoming image files.

---

## 5. Synced Filename Convention

When copying a wallpaper from `libraryFolder` to `currentWallpaperFolder` or `favoritesFolder`, `getSyncedFilename(wp)` generates:

- If `category === "Uncategorized"`: `<filename>` (e.g. `wall.png`)
- Otherwise: `<sanitizedCategory>_<filename>` with `/` replaced by `_` (e.g. `Minimal_slate-dusk.png` or `Comics_DC_batman.png`)

This guarantees different categories and subcategories can contain files with the same base name without overwriting each other in the flat shuffle folder.
