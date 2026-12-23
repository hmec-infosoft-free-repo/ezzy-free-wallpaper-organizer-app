# 🖼️ Ezzy Free Wallpaper Organizer

A fast, **zero-dependency, local-first JSON wallpaper organizer** built with Node.js and Vanilla JS. Organize your wallpapers into category folders, search and filter by tags/resolution/aspect ratio, and automatically copy your **Favorites** or **Selected** wallpapers into a dedicated **Current Wallpaper** folder for **Windows Desktop Slideshow Shuffle**.

---

## ✨ Key Features

- **Local-First JSON Catalog (`local-data/wallpapers.json`)**: Automatically scans your wallpaper folders, detects image dimensions (`PNG`, `JPG`, `WebP`, `GIF`, `BMP`), file size, and aspect ratio (`Landscape`, `Ultrawide`, `Portrait`, `Square`), and persists titles, tags, favorites, and shuffle status.
- **Folder-Based Organization (`wallpapers/<Category>/`)**: Subfolders act as categories (`Nature`, `Minimal`, `Abstract`, etc.). Changing a wallpaper's category in the UI physically moves the file into that folder.
- **Windows Current Wallpaper Shuffle Folder (`current-wallpaper/`)**:
  - Toggle any wallpaper into `current-wallpaper/` with one click (`🔀`), or bulk-copy filtered wallpapers.
  - **Auto-Sync Favorites**: Favoriting (`❤️`) a wallpaper can automatically copy it to `current-wallpaper/` (and optionally `favorites/`).
  - **Shuffle Pick 5**: Pick 5 random wallpapers from your current filter into `current-wallpaper/`.
  - **Set as Desktop Now**: Apply any wallpaper immediately to your Windows desktop.
- **Search & Filter**: Instant search by title, filename, folder, or tag; filter by View (`All`, `Favorites`, `Current Shuffle`), Folder, Aspect Ratio, and Tags; sort by Newest, Name, Resolution, or Size.
- **Drag & Drop Upload + Lightbox**: Drop images anywhere in the browser to add them, and preview/edit with keyboard navigation (`←`, `→`, `Esc`).

---

## 🚀 Quick Start

1. **Start the server** (requires Node.js 16+, **no `npm install` needed**):
   ```bash
   cd ezzy-free-wallpaper-organizer
   node server.js
   ```
   Or double-click `start-wallpaper-organizer.bat` on Windows.

2. **Open in browser**:
   ```
   http://localhost:7905
   ```

3. **Connect Windows Slideshow**:
   - Click **📋 Copy Path** in the top green banner.
   - Open **Windows Settings → Personalization → Background → Slideshow**.
   - Click **Browse** and paste the `current-wallpaper` folder path.
   - Turn **Shuffle** **On**.
