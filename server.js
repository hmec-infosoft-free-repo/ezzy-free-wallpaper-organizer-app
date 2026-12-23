const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { getImageDimensions, classifyAspectRatio } = require('./lib/imageDimensions');

const PORT = Number(process.env.PORT) || 7905;
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'local-data');
const WALLPAPERS_JSON = path.join(DATA_DIR, 'wallpapers.json');
const SETTINGS_JSON = path.join(DATA_DIR, 'settings.json');

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif']);

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.ico': 'image/x-icon'
};

const DEFAULT_SETTINGS = {
    appName: 'Ezzy Free Wallpaper Organizer',
    version: '1.0.0',
    port: PORT,
    libraryFolder: path.join(ROOT_DIR, 'wallpapers'),
    currentWallpaperFolder: path.join(ROOT_DIR, 'current-wallpaper'),
    favoritesFolder: path.join(ROOT_DIR, 'favorites'),
    autoSyncFavoritesToCurrent: true,
    autoSyncFavoritesFolder: true
};

function ensureDir(dirPath) {
    if (dirPath && !fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
    }
}

function loadSettings() {
    ensureDir(DATA_DIR);
    if (!fs.existsSync(SETTINGS_JSON)) {
        fs.writeFileSync(SETTINGS_JSON, JSON.stringify(DEFAULT_SETTINGS, null, 2));
    }
    let saved = {};
    try {
        saved = JSON.parse(fs.readFileSync(SETTINGS_JSON, 'utf8'));
    } catch (_) {
        saved = {};
    }
    const merged = { ...DEFAULT_SETTINGS, ...saved };
    ensureDir(merged.libraryFolder);
    ensureDir(merged.currentWallpaperFolder);
    ensureDir(merged.favoritesFolder);
    // Ensure default category folders exist if library is empty
    const entries = fs.readdirSync(merged.libraryFolder);
    if (entries.length === 0) {
        ['Nature', 'Minimal', 'Abstract', 'Uncategorized'].forEach(cat => {
            ensureDir(path.join(merged.libraryFolder, cat));
        });
    }
    return merged;
}

function saveSettings(settings) {
    ensureDir(DATA_DIR);
    fs.writeFileSync(SETTINGS_JSON, JSON.stringify(settings, null, 2));
}

function loadWallpapersJson() {
    ensureDir(DATA_DIR);
    if (!fs.existsSync(WALLPAPERS_JSON)) {
        fs.writeFileSync(WALLPAPERS_JSON, JSON.stringify({ updatedAt: new Date().toISOString(), wallpapers: [] }, null, 2));
        return [];
    }
    try {
        const parsed = JSON.parse(fs.readFileSync(WALLPAPERS_JSON, 'utf8'));
        return Array.isArray(parsed) ? parsed : (parsed.wallpapers || []);
    } catch (_) {
        return [];
    }
}

function saveWallpapersJson(wallpapers) {
    ensureDir(DATA_DIR);
    const payload = {
        updatedAt: new Date().toISOString(),
        total: wallpapers.length,
        wallpapers
    };
    fs.writeFileSync(WALLPAPERS_JSON, JSON.stringify(payload, null, 2));
}

function sanitizeSegment(name) {
    return String(name || 'Uncategorized')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .trim() || 'Uncategorized';
}

function getSyncedFilename(wp) {
    const cat = sanitizeSegment(wp.category || 'Uncategorized');
    const base = path.basename(wp.filename);
    return cat === 'Uncategorized' ? base : `${cat}_${base}`;
}

function isImageFile(fileName) {
    return IMAGE_EXTENSIONS.has(path.extname(fileName).toLowerCase());
}

function walkLibrary(dir, libraryRoot, results = []) {
    if (!fs.existsSync(dir)) return results;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walkLibrary(fullPath, libraryRoot, results);
        } else if (entry.isFile() && isImageFile(entry.name)) {
            const rel = path.relative(libraryRoot, fullPath).replace(/\\/g, '/');
            const parts = rel.split('/');
            const category = parts.length > 1 ? parts[0] : 'Uncategorized';
            results.push({ fullPath, relativePath: rel, filename: entry.name, category });
        }
    }
    return results;
}

function scanAndSyncCatalog(settings) {
    const existing = loadWallpapersJson();
    const byRelPath = new Map(existing.map(w => [w.relativePath, w]));
    const diskFiles = walkLibrary(settings.libraryFolder, settings.libraryFolder);

    const currentFilesSet = new Set(
        fs.existsSync(settings.currentWallpaperFolder)
            ? fs.readdirSync(settings.currentWallpaperFolder).map(f => f.toLowerCase())
            : []
    );
    const favFilesSet = new Set(
        fs.existsSync(settings.favoritesFolder)
            ? fs.readdirSync(settings.favoritesFolder).map(f => f.toLowerCase())
            : []
    );

    const updated = diskFiles.map(file => {
        const prev = byRelPath.get(file.relativePath);
        const stat = fs.statSync(file.fullPath);
        const dims = (prev && prev.width && prev.height && prev.fileSize === stat.size)
            ? { width: prev.width, height: prev.height }
            : getImageDimensions(file.fullPath);

        const width = dims ? dims.width : (prev ? prev.width : null);
        const height = dims ? dims.height : (prev ? prev.height : null);
        const ext = path.extname(file.filename).toLowerCase();
        const title = prev && prev.title
            ? prev.title
            : path.basename(file.filename, ext).replace(/[-_]+/g, ' ').trim();

        const wp = {
            id: prev ? prev.id : crypto.randomUUID(),
            filename: file.filename,
            title,
            relativePath: file.relativePath,
            category: file.category,
            tags: prev && Array.isArray(prev.tags) ? prev.tags : [],
            favorite: prev ? Boolean(prev.favorite) : false,
            inCurrent: false,
            width: width || null,
            height: height || null,
            resolution: width && height ? `${width}x${height}` : 'Unknown',
            aspectRatio: classifyAspectRatio(width, height),
            fileSize: stat.size,
            ext,
            addedAt: prev && prev.addedAt ? prev.addedAt : stat.birthtime.toISOString(),
            updatedAt: new Date().toISOString()
        };

        const syncedName = getSyncedFilename(wp).toLowerCase();
        wp.inCurrent = currentFilesSet.has(syncedName) || currentFilesSet.has(wp.filename.toLowerCase());
        if (prev && prev.favorite && favFilesSet.size > 0) {
            wp.inFavoritesFolder = favFilesSet.has(syncedName) || favFilesSet.has(wp.filename.toLowerCase());
        }
        return wp;
    });

    updated.sort((a, b) => new Date(b.addedAt) - new Date(a.addedAt));
    saveWallpapersJson(updated);
    return updated;
}

function getCategories(settings, wallpapers) {
    const set = new Set(['Uncategorized']);
    if (fs.existsSync(settings.libraryFolder)) {
        fs.readdirSync(settings.libraryFolder, { withFileTypes: true }).forEach(d => {
            if (d.isDirectory() && !d.name.startsWith('.')) {
                set.add(d.name);
            }
        });
    }
    wallpapers.forEach(w => {
        if (w.category) set.add(w.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function copyToFolder(wp, targetFolder, settings) {
    ensureDir(targetFolder);
    const src = path.join(settings.libraryFolder, wp.relativePath);
    if (!fs.existsSync(src)) return false;
    const destName = getSyncedFilename(wp);
    const dest = path.join(targetFolder, destName);
    fs.copyFileSync(src, dest);
    return true;
}

function removeFromFolder(wp, targetFolder) {
    if (!fs.existsSync(targetFolder)) return;
    const candidates = [getSyncedFilename(wp), wp.filename];
    for (const name of candidates) {
        const p = path.join(targetFolder, name);
        if (fs.existsSync(p) && fs.statSync(p).isFile()) {
            fs.unlinkSync(p);
        }
    }
}

function buildStats(wallpapers, settings) {
    const currentFiles = fs.existsSync(settings.currentWallpaperFolder)
        ? fs.readdirSync(settings.currentWallpaperFolder).filter(isImageFile)
        : [];
    const favoriteCount = wallpapers.filter(w => w.favorite).length;
    const inCurrentCount = wallpapers.filter(w => w.inCurrent).length;
    const totalBytes = wallpapers.reduce((sum, w) => sum + (w.fileSize || 0), 0);
    return {
        totalWallpapers: wallpapers.length,
        favoriteCount,
        inCurrentCount,
        currentFolderFileCount: currentFiles.length,
        totalBytes
    };
}

function sendJson(res, status, data) {
    const body = JSON.stringify(data);
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store'
    });
    res.end(body);
}

function readJsonBody(req, maxBytes = 60 * 1024 * 1024) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        req.on('data', chunk => {
            total += chunk.length;
            if (total > maxBytes) {
                reject(new Error('Payload too large'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (chunks.length === 0) return resolve({});
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
            } catch (err) {
                reject(new Error('Invalid JSON body'));
            }
        });
        req.on('error', reject);
    });
}

function safeResolveInside(baseDir, relPath) {
    const resolvedBase = path.resolve(baseDir);
    const resolvedTarget = path.resolve(baseDir, relPath);
    if (!resolvedTarget.startsWith(resolvedBase + path.sep) && resolvedTarget !== resolvedBase) {
        return null;
    }
    return resolvedTarget;
}

function serveStaticFile(res, filePath) {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    fs.createReadStream(filePath).pipe(res);
}

function setWindowsWallpaper(imagePath, callback) {
    if (process.platform !== 'win32') {
        return callback(new Error('Set desktop wallpaper is only supported on Windows.'));
    }
    const escaped = imagePath.replace(/'/g, "''");
    const psScript = `
Add-Type -TypeDefinition @"
using System.Runtime.InteropServices;
public class Wallpaper {
    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    public static extern int SystemParametersInfo(int uAction, int uParam, string lpvParam, int fuWinIni);
}
"@
[Wallpaper]::SystemParametersInfo(0x0014, 0, '${escaped}', 0x01 -bor 0x02) | Out-Null
`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], (err) => {
        callback(err);
    });
}

// Initialize on startup
const initialSettings = loadSettings();
scanAndSyncCatalog(initialSettings);

const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type'
        });
        res.end();
        return;
    }

    const urlObj = new URL(req.url, `http://localhost:${PORT}`);
    const pathname = decodeURIComponent(urlObj.pathname);

    try {
        // Serve media from library by wallpaper ID
        if (req.method === 'GET' && pathname.startsWith('/media/wallpaper/')) {
            const id = pathname.slice('/media/wallpaper/'.length);
            const settings = loadSettings();
            const wallpapers = loadWallpapersJson();
            const wp = wallpapers.find(w => w.id === id);
            if (!wp) return sendJson(res, 404, { error: 'Wallpaper not found' });
            const filePath = safeResolveInside(settings.libraryFolder, wp.relativePath);
            if (!filePath) return sendJson(res, 403, { error: 'Forbidden path' });
            return serveStaticFile(res, filePath);
        }

        // Serve media from current-wallpaper folder
        if (req.method === 'GET' && pathname.startsWith('/media/current/')) {
            const filename = pathname.slice('/media/current/'.length);
            const settings = loadSettings();
            const filePath = safeResolveInside(settings.currentWallpaperFolder, filename);
            if (!filePath) return sendJson(res, 403, { error: 'Forbidden path' });
            return serveStaticFile(res, filePath);
        }

        // API: Get all wallpapers, categories, stats, settings
        if (req.method === 'GET' && pathname === '/api/wallpapers') {
            const settings = loadSettings();
            const wallpapers = loadWallpapersJson();
            const categories = getCategories(settings, wallpapers);
            const stats = buildStats(wallpapers, settings);
            return sendJson(res, 200, { wallpapers, categories, stats, settings });
        }

        // API: Rescan library folder & sync wallpapers.json
        if (req.method === 'POST' && pathname === '/api/scan') {
            const settings = loadSettings();
            const wallpapers = scanAndSyncCatalog(settings);
            const categories = getCategories(settings, wallpapers);
            const stats = buildStats(wallpapers, settings);
            return sendJson(res, 200, { wallpapers, categories, stats, settings });
        }

        // API: Export wallpapers.json
        if (req.method === 'GET' && pathname === '/api/export/json') {
            const wallpapers = loadWallpapersJson();
            res.writeHead(200, {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Disposition': 'attachment; filename="wallpapers.json"'
            });
            res.end(JSON.stringify({ exportedAt: new Date().toISOString(), total: wallpapers.length, wallpapers }, null, 2));
            return;
        }

        // API: Update a single wallpaper (title, tags, favorite, category, inCurrent)
        if (req.method === 'PATCH' && pathname.startsWith('/api/wallpapers/')) {
            const id = pathname.slice('/api/wallpapers/'.length);
            const body = await readJsonBody(req);
            const settings = loadSettings();
            const wallpapers = loadWallpapersJson();
            const idx = wallpapers.findIndex(w => w.id === id);
            if (idx === -1) return sendJson(res, 404, { error: 'Wallpaper not found' });

            const wp = { ...wallpapers[idx] };
            const oldSyncedName = getSyncedFilename(wp);

            if (typeof body.title === 'string') {
                wp.title = body.title.trim() || wp.filename;
            }
            if (Array.isArray(body.tags)) {
                wp.tags = Array.from(new Set(body.tags.map(t => String(t).trim()).filter(Boolean)));
            }

            // Handle category move on disk
            if (typeof body.category === 'string' && body.category.trim() && body.category.trim() !== wp.category) {
                const newCategory = sanitizeSegment(body.category);
                const oldPath = safeResolveInside(settings.libraryFolder, wp.relativePath);
                const targetDir = newCategory === 'Uncategorized'
                    ? settings.libraryFolder
                    : path.join(settings.libraryFolder, newCategory);
                ensureDir(targetDir);

                let targetFilename = wp.filename;
                let destPath = path.join(targetDir, targetFilename);
                if (fs.existsSync(destPath) && destPath !== oldPath) {
                    const ext = path.extname(wp.filename);
                    const base = path.basename(wp.filename, ext);
                    targetFilename = `${base}_${Date.now()}${ext}`;
                    destPath = path.join(targetDir, targetFilename);
                }

                if (oldPath && fs.existsSync(oldPath)) {
                    fs.renameSync(oldPath, destPath);
                }

                // Clean up old synced file names if present
                const wasInCurrent = wp.inCurrent;
                const wasFav = wp.favorite;
                if (wasInCurrent) {
                    const oldCur = path.join(settings.currentWallpaperFolder, oldSyncedName);
                    if (fs.existsSync(oldCur)) fs.unlinkSync(oldCur);
                }
                if (wasFav) {
                    const oldFav = path.join(settings.favoritesFolder, oldSyncedName);
                    if (fs.existsSync(oldFav)) fs.unlinkSync(oldFav);
                }

                wp.category = newCategory;
                wp.filename = targetFilename;
                wp.relativePath = path.relative(settings.libraryFolder, destPath).replace(/\\/g, '/');

                if (wasInCurrent) copyToFolder(wp, settings.currentWallpaperFolder, settings);
                if (wasFav && settings.autoSyncFavoritesFolder) copyToFolder(wp, settings.favoritesFolder, settings);
            }

            // Handle favorite toggle
            if (typeof body.favorite === 'boolean') {
                wp.favorite = body.favorite;
                if (settings.autoSyncFavoritesFolder) {
                    if (wp.favorite) {
                        copyToFolder(wp, settings.favoritesFolder, settings);
                    } else {
                        removeFromFolder(wp, settings.favoritesFolder);
                    }
                }
                if (settings.autoSyncFavoritesToCurrent && typeof body.inCurrent !== 'boolean') {
                    if (wp.favorite) {
                        copyToFolder(wp, settings.currentWallpaperFolder, settings);
                        wp.inCurrent = true;
                    } else {
                        removeFromFolder(wp, settings.currentWallpaperFolder);
                        wp.inCurrent = false;
                    }
                }
            }

            // Handle explicit inCurrent toggle
            if (typeof body.inCurrent === 'boolean') {
                wp.inCurrent = body.inCurrent;
                if (wp.inCurrent) {
                    copyToFolder(wp, settings.currentWallpaperFolder, settings);
                } else {
                    removeFromFolder(wp, settings.currentWallpaperFolder);
                }
            }

            wp.updatedAt = new Date().toISOString();
            wallpapers[idx] = wp;
            saveWallpapersJson(wallpapers);

            return sendJson(res, 200, {
                wallpaper: wp,
                categories: getCategories(settings, wallpapers),
                stats: buildStats(wallpapers, settings)
            });
        }

        // API: Bulk operations
        if (req.method === 'POST' && pathname === '/api/wallpapers/bulk') {
            const body = await readJsonBody(req);
            const settings = loadSettings();
            let wallpapers = loadWallpapersJson();
            const idSet = new Set(Array.isArray(body.ids) ? body.ids : []);
            const action = body.action;

            if (action === 'syncFavoritesToCurrent') {
                wallpapers = wallpapers.map(wp => {
                    if (wp.favorite) {
                        copyToFolder(wp, settings.currentWallpaperFolder, settings);
                        if (settings.autoSyncFavoritesFolder) {
                            copyToFolder(wp, settings.favoritesFolder, settings);
                        }
                        return { ...wp, inCurrent: true, updatedAt: new Date().toISOString() };
                    }
                    return wp;
                });
            } else if (action === 'clearCurrent') {
                if (fs.existsSync(settings.currentWallpaperFolder)) {
                    for (const f of fs.readdirSync(settings.currentWallpaperFolder)) {
                        if (isImageFile(f)) {
                            fs.unlinkSync(path.join(settings.currentWallpaperFolder, f));
                        }
                    }
                }
                wallpapers = wallpapers.map(wp => ({ ...wp, inCurrent: false }));
            } else if (action === 'addToCurrent') {
                wallpapers = wallpapers.map(wp => {
                    if (idSet.has(wp.id)) {
                        copyToFolder(wp, settings.currentWallpaperFolder, settings);
                        return { ...wp, inCurrent: true, updatedAt: new Date().toISOString() };
                    }
                    return wp;
                });
            } else if (action === 'removeFromCurrent') {
                wallpapers = wallpapers.map(wp => {
                    if (idSet.has(wp.id)) {
                        removeFromFolder(wp, settings.currentWallpaperFolder);
                        return { ...wp, inCurrent: false, updatedAt: new Date().toISOString() };
                    }
                    return wp;
                });
            } else if (action === 'shufflePick') {
                const count = Math.max(1, Math.min(100, Number(body.count) || 5));
                const pool = idSet.size > 0
                    ? wallpapers.filter(w => idSet.has(w.id))
                    : wallpapers;
                // Clear current first if requested
                if (body.replaceCurrent && fs.existsSync(settings.currentWallpaperFolder)) {
                    for (const f of fs.readdirSync(settings.currentWallpaperFolder)) {
                        if (isImageFile(f)) {
                            fs.unlinkSync(path.join(settings.currentWallpaperFolder, f));
                        }
                    }
                    wallpapers = wallpapers.map(wp => ({ ...wp, inCurrent: false }));
                }
                const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, count);
                const pickedIds = new Set(shuffled.map(w => w.id));
                wallpapers = wallpapers.map(wp => {
                    if (pickedIds.has(wp.id)) {
                        copyToFolder(wp, settings.currentWallpaperFolder, settings);
                        return { ...wp, inCurrent: true, updatedAt: new Date().toISOString() };
                    }
                    return wp;
                });
            } else {
                return sendJson(res, 400, { error: 'Unknown bulk action' });
            }

            saveWallpapersJson(wallpapers);
            return sendJson(res, 200, {
                wallpapers,
                categories: getCategories(settings, wallpapers),
                stats: buildStats(wallpapers, settings)
            });
        }

        // API: Upload wallpaper image (base64 dataUrl JSON)
        if (req.method === 'POST' && pathname === '/api/upload') {
            const body = await readJsonBody(req);
            const settings = loadSettings();
            if (!body.filename || !body.dataUrl) {
                return sendJson(res, 400, { error: 'filename and dataUrl are required' });
            }

            const ext = path.extname(body.filename).toLowerCase();
            if (!IMAGE_EXTENSIONS.has(ext)) {
                return sendJson(res, 400, { error: 'Unsupported image format. Use JPG, PNG, WebP, GIF, or BMP.' });
            }

            const match = String(body.dataUrl).match(/^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/);
            if (!match) {
                return sendJson(res, 400, { error: 'Invalid base64 image dataUrl' });
            }

            const category = sanitizeSegment(body.category || 'Uncategorized');
            const targetDir = category === 'Uncategorized'
                ? settings.libraryFolder
                : path.join(settings.libraryFolder, category);
            ensureDir(targetDir);

            let safeFilename = sanitizeSegment(path.basename(body.filename, ext)) + ext;
            let destPath = path.join(targetDir, safeFilename);
            if (fs.existsSync(destPath)) {
                safeFilename = `${sanitizeSegment(path.basename(body.filename, ext))}_${Date.now()}${ext}`;
                destPath = path.join(targetDir, safeFilename);
            }

            const buffer = Buffer.from(match[1], 'base64');
            fs.writeFileSync(destPath, buffer);

            const relPath = path.relative(settings.libraryFolder, destPath).replace(/\\/g, '/');
            const dims = getImageDimensions(destPath);
            const width = dims ? dims.width : null;
            const height = dims ? dims.height : null;

            const wp = {
                id: crypto.randomUUID(),
                filename: safeFilename,
                title: (body.title && String(body.title).trim()) || path.basename(safeFilename, ext).replace(/[-_]+/g, ' ').trim(),
                relativePath: relPath,
                category,
                tags: Array.isArray(body.tags) ? body.tags.map(t => String(t).trim()).filter(Boolean) : [],
                favorite: Boolean(body.favorite),
                inCurrent: Boolean(body.inCurrent) || (Boolean(body.favorite) && settings.autoSyncFavoritesToCurrent),
                width,
                height,
                resolution: width && height ? `${width}x${height}` : 'Unknown',
                aspectRatio: classifyAspectRatio(width, height),
                fileSize: buffer.length,
                ext,
                addedAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };

            if (wp.favorite && settings.autoSyncFavoritesFolder) {
                copyToFolder(wp, settings.favoritesFolder, settings);
            }
            if (wp.inCurrent) {
                copyToFolder(wp, settings.currentWallpaperFolder, settings);
            }

            const wallpapers = loadWallpapersJson();
            wallpapers.unshift(wp);
            saveWallpapersJson(wallpapers);

            return sendJson(res, 201, {
                wallpaper: wp,
                categories: getCategories(settings, wallpapers),
                stats: buildStats(wallpapers, settings)
            });
        }

        // API: Delete wallpaper
        if (req.method === 'DELETE' && pathname.startsWith('/api/wallpapers/')) {
            const id = pathname.slice('/api/wallpapers/'.length);
            const settings = loadSettings();
            const wallpapers = loadWallpapersJson();
            const idx = wallpapers.findIndex(w => w.id === id);
            if (idx === -1) return sendJson(res, 404, { error: 'Wallpaper not found' });

            const wp = wallpapers[idx];
            const filePath = safeResolveInside(settings.libraryFolder, wp.relativePath);
            if (filePath && fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
            removeFromFolder(wp, settings.currentWallpaperFolder);
            removeFromFolder(wp, settings.favoritesFolder);

            wallpapers.splice(idx, 1);
            saveWallpapersJson(wallpapers);

            return sendJson(res, 200, {
                deletedId: id,
                categories: getCategories(settings, wallpapers),
                stats: buildStats(wallpapers, settings)
            });
        }

        // API: Create category folder
        if (req.method === 'POST' && pathname === '/api/categories') {
            const body = await readJsonBody(req);
            const name = sanitizeSegment(body.name);
            if (!name || name === 'Uncategorized') {
                return sendJson(res, 400, { error: 'Invalid category name' });
            }
            const settings = loadSettings();
            ensureDir(path.join(settings.libraryFolder, name));
            const wallpapers = loadWallpapersJson();
            return sendJson(res, 201, {
                category: name,
                categories: getCategories(settings, wallpapers)
            });
        }

        // API: Settings
        if (req.method === 'GET' && pathname === '/api/settings') {
            return sendJson(res, 200, loadSettings());
        }

        if (req.method === 'PUT' && pathname === '/api/settings') {
            const body = await readJsonBody(req);
            const current = loadSettings();
            const updated = {
                ...current,
                libraryFolder: body.libraryFolder ? path.resolve(body.libraryFolder) : current.libraryFolder,
                currentWallpaperFolder: body.currentWallpaperFolder ? path.resolve(body.currentWallpaperFolder) : current.currentWallpaperFolder,
                favoritesFolder: body.favoritesFolder ? path.resolve(body.favoritesFolder) : current.favoritesFolder,
                autoSyncFavoritesToCurrent: typeof body.autoSyncFavoritesToCurrent === 'boolean'
                    ? body.autoSyncFavoritesToCurrent
                    : current.autoSyncFavoritesToCurrent,
                autoSyncFavoritesFolder: typeof body.autoSyncFavoritesFolder === 'boolean'
                    ? body.autoSyncFavoritesFolder
                    : current.autoSyncFavoritesFolder
            };
            ensureDir(updated.libraryFolder);
            ensureDir(updated.currentWallpaperFolder);
            ensureDir(updated.favoritesFolder);
            saveSettings(updated);
            const wallpapers = scanAndSyncCatalog(updated);
            return sendJson(res, 200, {
                settings: updated,
                wallpapers,
                categories: getCategories(updated, wallpapers),
                stats: buildStats(wallpapers, updated)
            });
        }

        // API: Open folder in Windows Explorer
        if (req.method === 'POST' && pathname === '/api/system/open-folder') {
            const body = await readJsonBody(req);
            const settings = loadSettings();
            let target = settings.currentWallpaperFolder;
            if (body.target === 'library') target = settings.libraryFolder;
            if (body.target === 'favorites') target = settings.favoritesFolder;
            ensureDir(target);

            if (process.platform === 'win32') {
                execFile('explorer.exe', [target], () => {});
            }
            return sendJson(res, 200, { opened: target });
        }

        // API: Set desktop wallpaper immediately (Windows)
        if (req.method === 'POST' && pathname.startsWith('/api/system/set-wallpaper/')) {
            const id = pathname.slice('/api/system/set-wallpaper/'.length);
            const settings = loadSettings();
            const wallpapers = loadWallpapersJson();
            const wp = wallpapers.find(w => w.id === id);
            if (!wp) return sendJson(res, 404, { error: 'Wallpaper not found' });
            const filePath = safeResolveInside(settings.libraryFolder, wp.relativePath);
            if (!filePath || !fs.existsSync(filePath)) {
                return sendJson(res, 404, { error: 'Image file missing on disk' });
            }

            return setWindowsWallpaper(filePath, (err) => {
                if (err) {
                    return sendJson(res, 500, { error: err.message });
                }
                return sendJson(res, 200, { ok: true, wallpaper: wp });
            });
        }

        // Static files from public/
        const staticRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const staticPath = safeResolveInside(PUBLIC_DIR, staticRel);
        if (!staticPath) {
            res.writeHead(403, { 'Content-Type': 'text/plain' });
            return res.end('Forbidden');
        }
        return serveStaticFile(res, staticPath);
    } catch (err) {
        console.error('Server error:', err);
        return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
    }
});

server.listen(PORT, () => {
    console.log(`\n==================================================`);
    console.log(`  Ezzy Free Wallpaper Organizer`);
    console.log(`  Running at: http://localhost:${PORT}`);
    console.log(`  Library:    ${initialSettings.libraryFolder}`);
    console.log(`  Shuffle:    ${initialSettings.currentWallpaperFolder}`);
    console.log(`  Favorites:  ${initialSettings.favoritesFolder}`);
    console.log(`  Catalog:    ${WALLPAPERS_JSON}`);
    console.log(`==================================================\n`);
});
