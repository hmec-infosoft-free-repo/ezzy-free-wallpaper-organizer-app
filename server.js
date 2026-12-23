const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { getImageDimensions, classifyAspectRatio } = require('./lib/imageDimensions');

const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const PUBLIC_CONFIG_JSON = path.join(PUBLIC_DIR, 'common', 'config.json');
const DATA_DIR = path.join(ROOT_DIR, 'wallpapers', 'local-data');
const WALLPAPERS_JSON = path.join(DATA_DIR, 'wallpapers.json');
const SETTINGS_JSON = path.join(DATA_DIR, 'settings.json');
const FOLDERS_JSON = path.join(DATA_DIR, 'folders.json');

function loadPublicConfig() {
    try {
        if (fs.existsSync(PUBLIC_CONFIG_JSON)) {
            return JSON.parse(fs.readFileSync(PUBLIC_CONFIG_JSON, 'utf8'));
        }
    } catch (_) {}
    return {};
}

const PUBLIC_CONFIG = loadPublicConfig();
const PORT = Number(process.env.PORT) || Number(PUBLIC_CONFIG.port) || 7905;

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
    appName: PUBLIC_CONFIG.appName || 'Ezzy Free Wallpaper Organizer',
    version: PUBLIC_CONFIG.version || '0.0.3',
    port: PORT,
    libraryFolder: path.join(ROOT_DIR, 'wallpapers'),
    currentWallpaperFolder: path.join(ROOT_DIR, 'wallpapers', 'current-wallpaper'),
    favoritesFolder: path.join(ROOT_DIR, 'wallpapers', 'favorite-wallpaper'),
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
    const merged = { ...DEFAULT_SETTINGS, ...saved, version: DEFAULT_SETTINGS.version };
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

function sanitizeCategoryPath(catPath) {
    const raw = String(catPath || '').trim();
    if (!raw || raw === 'Uncategorized') return 'Uncategorized';
    const parts = raw
        .split(/[\\/]+/)
        .map(p => p.trim())
        .filter(p => p && p !== '.' && p !== '..')
        .map(sanitizeSegment);
    return parts.length > 0 ? parts.join('/') : 'Uncategorized';
}

function getSyncedFilename(wp) {
    const cat = sanitizeCategoryPath(wp.category || 'Uncategorized').replace(/\//g, '_');
    const base = path.basename(wp.filename);
    return cat === 'Uncategorized' ? base : `${cat}_${base}`;
}

function isImageFile(fileName) {
    return IMAGE_EXTENSIONS.has(path.extname(fileName).toLowerCase());
}

function getExcludedLibraryDirs(settings) {
    const excluded = new Set();
    excluded.add(path.resolve(DATA_DIR).toLowerCase());
    if (settings && settings.currentWallpaperFolder) {
        excluded.add(path.resolve(settings.currentWallpaperFolder).toLowerCase());
    }
    if (settings && settings.favoritesFolder) {
        excluded.add(path.resolve(settings.favoritesFolder).toLowerCase());
    }
    return excluded;
}

function walkLibrary(dir, libraryRoot, results = [], excludedDirs = new Set()) {
    if (!fs.existsSync(dir)) return results;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (excludedDirs.has(path.resolve(fullPath).toLowerCase())) continue;
            walkLibrary(fullPath, libraryRoot, results, excludedDirs);
        } else if (entry.isFile() && isImageFile(entry.name)) {
            const rel = path.relative(libraryRoot, fullPath).replace(/\\/g, '/');
            const parts = rel.split('/');
            const category = parts.length > 1 ? parts.slice(0, -1).join('/') : 'Uncategorized';
            results.push({ fullPath, relativePath: rel, filename: entry.name, category });
        }
    }
    return results;
}

function buildDefaultTags(category, filename) {
    const tags = new Set();
    if (category && category !== 'Uncategorized') {
        category.split('/').forEach(seg => {
            const clean = seg.trim().toLowerCase();
            if (clean) tags.add(clean);
        });
    }
    const base = path.basename(filename, path.extname(filename));
    base.split(/[-_\s]+/).forEach(word => {
        const clean = word.trim().toLowerCase();
        if (clean.length >= 2) tags.add(clean);
    });
    return Array.from(tags);
}

function scanAndSyncCatalog(settings) {
    const existing = loadWallpapersJson();
    const byRelPath = new Map(existing.map(w => [w.relativePath, w]));
    const excludedDirs = getExcludedLibraryDirs(settings);
    const diskFiles = walkLibrary(settings.libraryFolder, settings.libraryFolder, [], excludedDirs);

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
            tags: prev && Array.isArray(prev.tags) ? prev.tags : buildDefaultTags(file.category, file.filename),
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
    saveFoldersJson(settings);
    return updated;
}

function buildFolderTree(dir, libraryRoot, excludedDirs = new Set()) {
    if (!fs.existsSync(dir)) return [];
    const entries = fs.readdirSync(dir, { withFileTypes: true })
        .filter(e => e.isDirectory() && !e.name.startsWith('.'))
        .filter(e => !excludedDirs.has(path.resolve(path.join(dir, e.name)).toLowerCase()))
        .sort((a, b) => a.name.localeCompare(b.name));

    return entries.map(entry => {
        const fullPath = path.join(dir, entry.name);
        const relPath = path.relative(libraryRoot, fullPath).replace(/\\/g, '/');
        const files = fs.readdirSync(fullPath, { withFileTypes: true })
            .filter(f => f.isFile() && isImageFile(f.name))
            .map(f => f.name)
            .sort((a, b) => a.localeCompare(b));
        return {
            name: entry.name,
            path: relPath,
            fileCount: files.length,
            files,
            subfolders: buildFolderTree(fullPath, libraryRoot, excludedDirs)
        };
    });
}

function saveFoldersJson(settings) {
    ensureDir(DATA_DIR);
    let existing = {};
    if (fs.existsSync(FOLDERS_JSON)) {
        try {
            existing = JSON.parse(fs.readFileSync(FOLDERS_JSON, 'utf8'));
        } catch (_) {
            existing = {};
        }
    }
    const excludedDirs = getExcludedLibraryDirs(settings);
    const payload = {
        updatedAt: new Date().toISOString(),
        libraryRoot: path.basename(settings.libraryFolder),
        supportedExtensions: Array.from(IMAGE_EXTENSIONS),
        syncedFilenameRule: '<Category>_<filename> (slashes replaced with _)',
        organizingRules: Array.isArray(existing.organizingRules) ? existing.organizingRules : [],
        folders: buildFolderTree(settings.libraryFolder, settings.libraryFolder, excludedDirs)
    };
    fs.writeFileSync(FOLDERS_JSON, JSON.stringify(payload, null, 2));
}

function collectCategoryDirs(dir, libraryRoot, set, excludedDirs = new Set()) {
    if (!fs.existsSync(dir)) return;
    fs.readdirSync(dir, { withFileTypes: true }).forEach(d => {
        if (d.isDirectory() && !d.name.startsWith('.')) {
            const full = path.join(dir, d.name);
            if (excludedDirs.has(path.resolve(full).toLowerCase())) return;
            const rel = path.relative(libraryRoot, full).replace(/\\/g, '/');
            set.add(rel);
            collectCategoryDirs(full, libraryRoot, set, excludedDirs);
        }
    });
}

function getCategories(settings, wallpapers) {
    const set = new Set(['Uncategorized']);
    collectCategoryDirs(settings.libraryFolder, settings.libraryFolder, set, getExcludedLibraryDirs(settings));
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
                const newCategory = sanitizeCategoryPath(body.category);
                const oldPath = safeResolveInside(settings.libraryFolder, wp.relativePath);
                const targetDir = newCategory === 'Uncategorized'
                    ? settings.libraryFolder
                    : safeResolveInside(settings.libraryFolder, newCategory);
                if (!targetDir) return sendJson(res, 403, { error: 'Invalid category path' });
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

            const category = sanitizeCategoryPath(body.category || 'Uncategorized');
            const targetDir = category === 'Uncategorized'
                ? settings.libraryFolder
                : safeResolveInside(settings.libraryFolder, category);
            if (!targetDir) return sendJson(res, 400, { error: 'Invalid category path' });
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
            const name = sanitizeCategoryPath(body.name);
            if (!name || name === 'Uncategorized') {
                return sendJson(res, 400, { error: 'Invalid category name' });
            }
            const settings = loadSettings();
            const targetDir = safeResolveInside(settings.libraryFolder, name);
            if (!targetDir) return sendJson(res, 403, { error: 'Invalid category path' });
            ensureDir(targetDir);
            saveFoldersJson(settings);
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
