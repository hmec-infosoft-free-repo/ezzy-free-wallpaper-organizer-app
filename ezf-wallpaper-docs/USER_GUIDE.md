# User & Setup Guide

## 1. Prerequisites & Starting the App

- **Node.js 16+** (no `npm install` required; zero external dependencies).
- **Windows 10/11** recommended for Windows Slideshow integration, Explorer launch, and immediate desktop wallpaper switching.

### Start Options
1. **Batch Launcher (Windows):** Double-click `start-wallpaper-organizer.bat` to open `http://localhost:7905` and start `server.js`.
2. **Terminal:**
   ```bash
   node server.js
   ```
   To run on a custom port:
   ```powershell
   $env:PORT=8080; node server.js
   ```

---

## 2. Connecting Windows Desktop Slideshow

1. Click **📋 Copy Path** in the green **WINDOWS SHUFFLE FOLDER** banner at the top of the UI.
2. Open **Windows Settings → Personalization → Background**.
3. Set **Personalize your background** to **Slideshow**.
4. Under **Choose a picture album for your slideshow**, click **Browse** and paste the copied `current-wallpaper` path.
5. Enable **Shuffle** and select your preferred rotation interval.

From this point on, any wallpaper you mark as **🔀 In Current Shuffle** (or **❤️ Favorite** when auto-sync is enabled) will be included in your Windows desktop rotation.

---

## 3. Organizing Wallpapers

### Adding Wallpapers
- **Drag & Drop:** Drag one or more image files (`.jpg`, `.jpeg`, `.png`, `.webp`, `.bmp`, `.gif`) anywhere onto the browser window.
- **Upload Modal:** Click **+ Add Wallpapers**, choose files, pick a target folder, and optionally add comma-separated tags or mark as Favorite / In Shuffle.
- **Direct Folder Drop:** Place image files directly into `wallpapers/<Category>/` in File Explorer and click **🔄 Rescan** in the top bar.

### Managing Categories & Tags
- Create a new folder category using the **New folder name...** input in the left sidebar.
- Click any wallpaper card to open the **Detail Lightbox**, where you can:
  - Rename the **Title**.
  - Change the **Folder (Category)** — this physically moves the image file into the new folder on disk.
  - Edit comma-separated **Tags**.
  - Click **🖥️ Set as Desktop Now** to apply the wallpaper immediately.
  - Click **🗑️ Delete** to permanently remove the image from disk and all sync folders.

### Bulk Shuffle Actions
- **❤️ Sync Favorites → Shuffle:** Copies all favorited wallpapers into `current-wallpaper/`.
- **🎲 Shuffle Pick 5:** Replaces `current-wallpaper/` with 5 random wallpapers from your currently filtered view.
- **➕ Copy Filtered → Shuffle:** Copies every wallpaper matching your active search/filters into `current-wallpaper/`.
- **🧹 Clear Shuffle:** Empties `current-wallpaper/` without touching your library originals.

---

## 4. Keyboard Shortcuts (Detail Lightbox)

| Key | Action |
| :--- | :--- |
| `←` | Previous wallpaper in current filtered view (when not typing in an input) |
| `→` | Next wallpaper in current filtered view (when not typing in an input) |
| `Esc` | Close the Detail Lightbox |

---

## 5. Troubleshooting

- **Wallpapers added on disk don't appear:** Click **🔄 Rescan** in the top bar to sync `local-data/wallpapers.json`.
- **"Set as Desktop Now" fails:** This feature uses Windows `user32.dll` via PowerShell and only works on Windows.
- **Custom folder paths:** Click **⚙️ Settings** to point `libraryFolder`, `currentWallpaperFolder`, or `favoritesFolder` to any local or synced drive path, then click **Save Settings & Rescan**.
