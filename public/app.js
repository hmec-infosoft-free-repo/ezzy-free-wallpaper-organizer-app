const state = {
    wallpapers: [],
    categories: [],
    stats: {},
    settings: {},
    view: 'all',        // 'all' | 'favorites' | 'current'
    category: 'all',
    aspect: 'all',
    tag: 'all',
    search: '',
    sort: 'newest',
    compact: false,
    activeDetailId: null
};

const $ = (id) => document.getElementById(id);

function showToast(msg, type = 'success') {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
}

function formatBytes(bytes) {
    if (!bytes) return '0 KB';
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function api(url, options = {}) {
    const res = await fetch(url, {
        headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
        ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
}

function openModal(id) {
    $(id).classList.remove('hidden');
}

function closeModal(id) {
    $(id).classList.add('hidden');
    if (id === 'detailModal') state.activeDetailId = null;
}

function getFilteredWallpapers() {
    const q = state.search.trim().toLowerCase();
    let list = state.wallpapers.filter(w => {
        if (state.view === 'favorites' && !w.favorite) return false;
        if (state.view === 'current' && !w.inCurrent) return false;
        if (state.category !== 'all' && w.category !== state.category) return false;
        if (state.aspect !== 'all' && w.aspectRatio !== state.aspect) return false;
        if (state.tag !== 'all' && !(w.tags || []).includes(state.tag)) return false;

        if (q) {
            const haystack = [
                w.title,
                w.filename,
                w.category,
                w.resolution,
                ...(w.tags || [])
            ].join(' ').toLowerCase();
            if (!haystack.includes(q)) return false;
        }
        return true;
    });

    list = [...list];
    if (state.sort === 'name') {
        list.sort((a, b) => (a.title || a.filename).localeCompare(b.title || b.filename));
    } else if (state.sort === 'size') {
        list.sort((a, b) => (b.fileSize || 0) - (a.fileSize || 0));
    } else if (state.sort === 'resolution') {
        list.sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)));
    } else {
        list.sort((a, b) => new Date(b.addedAt) - new Date(a.addedAt));
    }
    return list;
}

function renderAll() {
    renderHeaderAndStats();
    renderSidebar();
    renderGrid();
}

function renderHeaderAndStats() {
    $('currentFolderPath').textContent = state.settings.currentWallpaperFolder || '';
    if (window.renderCommonFooter) {
        window.renderCommonFooter(state.settings.version);
    }
    $('countAll').textContent = state.wallpapers.length;
    $('countFav').textContent = state.wallpapers.filter(w => w.favorite).length;
    $('countCurrent').textContent = state.wallpapers.filter(w => w.inCurrent).length;

    document.querySelectorAll('#viewList .nav-item').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.view === state.view);
    });

    const hasFilters = state.view !== 'all' || state.category !== 'all' || state.aspect !== 'all' || state.tag !== 'all' || state.search.trim() !== '';
    $('btnResetFilters').classList.toggle('hidden', !hasFilters);
}

function renderSidebar() {
    // Categories
    const catCounts = {};
    state.wallpapers.forEach(w => {
        catCounts[w.category] = (catCounts[w.category] || 0) + 1;
    });

    const catList = $('categoryList');
    catList.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.className = `nav-item ${state.category === 'all' ? 'active' : ''}`;
    allBtn.innerHTML = `<span>📁 All Folders</span><span class="count">${state.wallpapers.length}</span>`;
    allBtn.onclick = () => { state.category = 'all'; renderAll(); };
    catList.appendChild(allBtn);

    state.categories.forEach(cat => {
        const btn = document.createElement('button');
        btn.className = `nav-item ${state.category === cat ? 'active' : ''}`;
        btn.innerHTML = `<span>📂 ${escapeHtml(cat)}</span><span class="count">${catCounts[cat] || 0}</span>`;
        btn.onclick = () => { state.category = cat; renderAll(); };
        catList.appendChild(btn);
    });

    // Populate category dropdowns in modals
    const optionsHtml = state.categories.map(c => `<option value="${escapeAttr(c)}">${escapeHtml(c)}</option>`).join('');
    $('uploadCategory').innerHTML = optionsHtml;
    $('detailCategory').innerHTML = optionsHtml;

    // Aspect filter chips
    document.querySelectorAll('#aspectFilterGroup .chip').forEach(chip => {
        chip.classList.toggle('active', chip.dataset.aspect === state.aspect);
    });

    // Tags
    const tagCounts = new Map();
    state.wallpapers.forEach(w => {
        (w.tags || []).forEach(t => tagCounts.set(t, (tagCounts.get(t) || 0) + 1));
    });

    const tagGroup = $('tagFilterGroup');
    if (tagCounts.size === 0) {
        tagGroup.innerHTML = '<span class="muted-text">No tags yet</span>';
    } else {
        tagGroup.innerHTML = '';
        const allTag = document.createElement('button');
        allTag.className = `chip ${state.tag === 'all' ? 'active' : ''}`;
        allTag.textContent = 'All';
        allTag.onclick = () => { state.tag = 'all'; renderAll(); };
        tagGroup.appendChild(allTag);

        Array.from(tagCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .forEach(([tag, count]) => {
                const btn = document.createElement('button');
                btn.className = `chip ${state.tag === tag ? 'active' : ''}`;
                btn.textContent = `#${tag} (${count})`;
                btn.onclick = () => { state.tag = state.tag === tag ? 'all' : tag; renderAll(); };
                tagGroup.appendChild(btn);
            });
    }
}

function renderGrid() {
    const filtered = getFilteredWallpapers();
    $('resultsSummary').textContent = `${filtered.length} wallpaper${filtered.length === 1 ? '' : 's'}`;

    const grid = $('wallpaperGrid');
    grid.classList.toggle('compact', state.compact);
    grid.innerHTML = '';

    $('emptyState').classList.toggle('hidden', filtered.length > 0);

    filtered.forEach(wp => {
        const card = document.createElement('article');
        card.className = 'wp-card';

        const tagsHtml = (wp.tags || []).slice(0, 4).map(t => `<span class="tag-mini">#${escapeHtml(t)}</span>`).join('');
        card.innerHTML = `
            <div class="wp-thumb-wrap" data-open="${wp.id}">
                <img src="/media/wallpaper/${encodeURIComponent(wp.id)}" alt="${escapeAttr(wp.title)}" loading="lazy" />
                <div class="wp-top-badges">
                    <span class="pill">${escapeHtml(wp.category)}</span>
                    ${wp.inCurrent ? '<span class="pill pill-shuffle">IN SHUFFLE</span>' : ''}
                </div>
                <div class="wp-quick-actions">
                    <button class="icon-btn ${wp.favorite ? 'active-fav' : ''}" data-fav="${wp.id}" title="Toggle Favorite">
                        ${wp.favorite ? '❤️' : '🤍'}
                    </button>
                    <button class="icon-btn ${wp.inCurrent ? 'active-shuffle' : ''}" data-shuffle="${wp.id}" title="Copy to / Remove from Current Shuffle Folder">
                        🔀
                    </button>
                </div>
            </div>
            <div class="wp-body">
                <div class="wp-title-row">
                    <div class="wp-title" data-open="${wp.id}" title="${escapeAttr(wp.title)}">${escapeHtml(wp.title)}</div>
                </div>
                <div class="wp-meta">
                    <span>${escapeHtml(wp.resolution || 'Unknown')} &bull; ${escapeHtml(wp.aspectRatio || '')}</span>
                    <span>${formatBytes(wp.fileSize)}</span>
                </div>
                ${tagsHtml ? `<div class="wp-tags">${tagsHtml}</div>` : ''}
            </div>
        `;
        grid.appendChild(card);
    });
}

function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, s => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[s]));
}

function escapeAttr(str) {
    return escapeHtml(str);
}

async function loadCatalog() {
    try {
        const data = await api('/api/wallpapers');
        state.wallpapers = data.wallpapers || [];
        state.categories = data.categories || [];
        state.stats = data.stats || {};
        state.settings = data.settings || {};
        renderAll();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function toggleFavorite(id) {
    const wp = state.wallpapers.find(w => w.id === id);
    if (!wp) return;
    try {
        const data = await api(`/api/wallpapers/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ favorite: !wp.favorite })
        });
        replaceWallpaper(data);
        showToast(data.wallpaper.favorite ? 'Added to Favorites' : 'Removed from Favorites');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function toggleShuffle(id) {
    const wp = state.wallpapers.find(w => w.id === id);
    if (!wp) return;
    try {
        const data = await api(`/api/wallpapers/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ inCurrent: !wp.inCurrent })
        });
        replaceWallpaper(data);
        showToast(data.wallpaper.inCurrent ? 'Copied to Current Shuffle folder' : 'Removed from Current Shuffle folder');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function replaceWallpaper(data) {
    const idx = state.wallpapers.findIndex(w => w.id === data.wallpaper.id);
    if (idx !== -1) state.wallpapers[idx] = data.wallpaper;
    if (data.categories) state.categories = data.categories;
    if (data.stats) state.stats = data.stats;
    renderAll();
}

function openDetail(id) {
    const wp = state.wallpapers.find(w => w.id === id);
    if (!wp) return;
    state.activeDetailId = id;
    $('detailImg').src = `/media/wallpaper/${encodeURIComponent(wp.id)}?t=${Date.now()}`;
    $('detailResolution').textContent = wp.resolution || 'Unknown';
    $('detailAspect').textContent = wp.aspectRatio || 'Unknown';
    $('detailSize').textContent = formatBytes(wp.fileSize);
    $('detailTitle').value = wp.title || '';
    $('detailCategory').value = wp.category || 'Uncategorized';
    $('detailTags').value = (wp.tags || []).join(', ');
    $('detailFavorite').checked = Boolean(wp.favorite);
    $('detailInCurrent').checked = Boolean(wp.inCurrent);
    $('detailRelPath').textContent = wp.relativePath;
    openModal('detailModal');
}

function navigateDetail(delta) {
    if (!state.activeDetailId) return;
    const filtered = getFilteredWallpapers();
    const idx = filtered.findIndex(w => w.id === state.activeDetailId);
    if (idx === -1 || filtered.length === 0) return;
    const nextIdx = (idx + delta + filtered.length) % filtered.length;
    openDetail(filtered[nextIdx].id);
}

function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

async function uploadFileList(files, options = {}) {
    const imageFiles = Array.from(files).filter(f => /\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name));
    if (imageFiles.length === 0) {
        showToast('No supported image files selected', 'error');
        return;
    }

    let uploaded = 0;
    for (const file of imageFiles) {
        const dataUrl = await fileToDataUrl(file);
        const data = await api('/api/upload', {
            method: 'POST',
            body: JSON.stringify({
                filename: file.name,
                category: options.category || (state.category !== 'all' ? state.category : 'Uncategorized'),
                tags: options.tags || [],
                favorite: Boolean(options.favorite),
                inCurrent: Boolean(options.inCurrent),
                dataUrl
            })
        });
        state.wallpapers.unshift(data.wallpaper);
        if (data.categories) state.categories = data.categories;
        if (data.stats) state.stats = data.stats;
        uploaded++;
    }
    renderAll();
    showToast(`Added ${uploaded} wallpaper${uploaded === 1 ? '' : 's'}`);
}

// Event Wiring
document.addEventListener('DOMContentLoaded', () => {
    loadCatalog();

    $('searchInput').addEventListener('input', (e) => {
        state.search = e.target.value;
        renderAll();
    });

    $('sortSelect').addEventListener('change', (e) => {
        state.sort = e.target.value;
        renderGrid();
    });

    $('btnDensity').addEventListener('click', () => {
        state.compact = !state.compact;
        $('btnDensity').textContent = state.compact ? '⊞ Compact' : '⊞ Comfortable';
        renderGrid();
    });

    $('btnResetFilters').addEventListener('click', () => {
        state.view = 'all';
        state.category = 'all';
        state.aspect = 'all';
        state.tag = 'all';
        state.search = '';
        $('searchInput').value = '';
        renderAll();
    });

    document.querySelectorAll('#viewList .nav-item').forEach(btn => {
        btn.addEventListener('click', () => {
            state.view = btn.dataset.view;
            renderAll();
        });
    });

    document.querySelectorAll('#aspectFilterGroup .chip').forEach(chip => {
        chip.addEventListener('click', () => {
            state.aspect = chip.dataset.aspect;
            renderAll();
        });
    });

    // Grid click delegation
    $('wallpaperGrid').addEventListener('click', (e) => {
        const favBtn = e.target.closest('[data-fav]');
        if (favBtn) {
            e.stopPropagation();
            return toggleFavorite(favBtn.dataset.fav);
        }
        const shufBtn = e.target.closest('[data-shuffle]');
        if (shufBtn) {
            e.stopPropagation();
            return toggleShuffle(shufBtn.dataset.shuffle);
        }
        const openEl = e.target.closest('[data-open]');
        if (openEl) {
            return openDetail(openEl.dataset.open);
        }
    });

    // New Category
    $('newCategoryForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = $('newCategoryInput').value.trim();
        if (!name) return;
        try {
            const data = await api('/api/categories', {
                method: 'POST',
                body: JSON.stringify({ name })
            });
            state.categories = data.categories;
            $('newCategoryInput').value = '';
            renderSidebar();
            showToast(`Created folder "${data.category}"`);
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // Topbar buttons
    $('btnAdd').addEventListener('click', () => {
        $('uploadForm').reset();
        if (state.category !== 'all') $('uploadCategory').value = state.category;
        openModal('uploadModal');
    });

    $('btnRescan').addEventListener('click', async () => {
        try {
            const data = await api('/api/scan', { method: 'POST' });
            state.wallpapers = data.wallpapers;
            state.categories = data.categories;
            state.stats = data.stats;
            state.settings = data.settings;
            renderAll();
            showToast(`Library synced (${state.wallpapers.length} wallpapers)`);
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    $('btnExportJson').addEventListener('click', () => {
        window.location.href = '/api/export/json';
    });

    $('btnSettings').addEventListener('click', () => {
        $('setLibraryFolder').value = state.settings.libraryFolder || '';
        $('setCurrentFolder').value = state.settings.currentWallpaperFolder || '';
        $('setFavoritesFolder').value = state.settings.favoritesFolder || '';
        $('setAutoSyncCurrent').checked = Boolean(state.settings.autoSyncFavoritesToCurrent);
        $('setAutoSyncFavFolder').checked = Boolean(state.settings.autoSyncFavoritesFolder);
        openModal('settingsModal');
    });

    $('btnWinGuide').addEventListener('click', () => openModal('guideModal'));

    // Banner actions
    $('btnCopyPath').addEventListener('click', async () => {
        const p = state.settings.currentWallpaperFolder || '';
        try {
            await navigator.clipboard.writeText(p);
            showToast('Copied Current Wallpaper path!');
        } catch {
            showToast(p);
        }
    });

    $('btnOpenCurrent').addEventListener('click', async () => {
        try {
            await api('/api/system/open-folder', {
                method: 'POST',
                body: JSON.stringify({ target: 'current' })
            });
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    $('btnSyncFavorites').addEventListener('click', async () => {
        try {
            const data = await api('/api/wallpapers/bulk', {
                method: 'POST',
                body: JSON.stringify({ action: 'syncFavoritesToCurrent' })
            });
            state.wallpapers = data.wallpapers;
            renderAll();
            showToast('Synced all Favorites to Current Shuffle folder!');
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    $('btnShufflePick').addEventListener('click', async () => {
        const filteredIds = getFilteredWallpapers().map(w => w.id);
        try {
            const data = await api('/api/wallpapers/bulk', {
                method: 'POST',
                body: JSON.stringify({
                    action: 'shufflePick',
                    count: 5,
                    replaceCurrent: true,
                    ids: filteredIds
                })
            });
            state.wallpapers = data.wallpapers;
            renderAll();
            showToast('Picked 5 random wallpapers into Current Shuffle folder!');
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    $('btnClearCurrent').addEventListener('click', async () => {
        if (!confirm('Remove all wallpapers from the Current Shuffle folder? (Your library originals stay safe.)')) return;
        try {
            const data = await api('/api/wallpapers/bulk', {
                method: 'POST',
                body: JSON.stringify({ action: 'clearCurrent' })
            });
            state.wallpapers = data.wallpapers;
            renderAll();
            showToast('Cleared Current Shuffle folder');
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    $('btnCopyFilteredToCurrent').addEventListener('click', async () => {
        const ids = getFilteredWallpapers().map(w => w.id);
        if (ids.length === 0) return;
        try {
            const data = await api('/api/wallpapers/bulk', {
                method: 'POST',
                body: JSON.stringify({ action: 'addToCurrent', ids })
            });
            state.wallpapers = data.wallpapers;
            renderAll();
            showToast(`Copied ${ids.length} wallpapers to Current Shuffle folder`);
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // Detail Modal actions
    $('btnPrevWp').addEventListener('click', () => navigateDetail(-1));
    $('btnNextWp').addEventListener('click', () => navigateDetail(1));

    $('btnSaveDetail').addEventListener('click', async () => {
        if (!state.activeDetailId) return;
        const tags = $('detailTags').value.split(',').map(s => s.trim()).filter(Boolean);
        try {
            const data = await api(`/api/wallpapers/${encodeURIComponent(state.activeDetailId)}`, {
                method: 'PATCH',
                body: JSON.stringify({
                    title: $('detailTitle').value,
                    category: $('detailCategory').value,
                    tags,
                    favorite: $('detailFavorite').checked,
                    inCurrent: $('detailInCurrent').checked
                })
            });
            replaceWallpaper(data);
            openDetail(data.wallpaper.id);
            showToast('Saved changes');
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    $('btnSetDesktop').addEventListener('click', async () => {
        if (!state.activeDetailId) return;
        try {
            await api(`/api/system/set-wallpaper/${encodeURIComponent(state.activeDetailId)}`, {
                method: 'POST'
            });
            showToast('Desktop wallpaper updated!');
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    $('btnDeleteWp').addEventListener('click', async () => {
        if (!state.activeDetailId) return;
        if (!confirm('Delete this wallpaper from disk permanently?')) return;
        try {
            await api(`/api/wallpapers/${encodeURIComponent(state.activeDetailId)}`, {
                method: 'DELETE'
            });
            state.wallpapers = state.wallpapers.filter(w => w.id !== state.activeDetailId);
            closeModal('detailModal');
            renderAll();
            showToast('Wallpaper deleted');
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // Upload form
    $('uploadForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const files = $('uploadFiles').files;
        const tags = $('uploadTags').value.split(',').map(s => s.trim()).filter(Boolean);
        $('btnSubmitUpload').disabled = true;
        try {
            await uploadFileList(files, {
                category: $('uploadCategory').value,
                tags,
                favorite: $('uploadFavorite').checked,
                inCurrent: $('uploadInCurrent').checked
            });
            closeModal('uploadModal');
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            $('btnSubmitUpload').disabled = false;
        }
    });

    // Settings form
    $('settingsForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            const data = await api('/api/settings', {
                method: 'PUT',
                body: JSON.stringify({
                    libraryFolder: $('setLibraryFolder').value,
                    currentWallpaperFolder: $('setCurrentFolder').value,
                    favoritesFolder: $('setFavoritesFolder').value,
                    autoSyncFavoritesToCurrent: $('setAutoSyncCurrent').checked,
                    autoSyncFavoritesFolder: $('setAutoSyncFavFolder').checked
                })
            });
            state.settings = data.settings;
            state.wallpapers = data.wallpapers;
            state.categories = data.categories;
            renderAll();
            closeModal('settingsModal');
            showToast('Settings saved & library rescanned');
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // Modal close handlers
    document.querySelectorAll('[data-close]').forEach(el => {
        el.addEventListener('click', () => closeModal(el.dataset.close));
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        if ($('detailModal').classList.contains('hidden')) return;
        if (e.key === 'Escape') closeModal('detailModal');
        if (e.key === 'ArrowLeft' && document.activeElement.tagName !== 'INPUT') navigateDetail(-1);
        if (e.key === 'ArrowRight' && document.activeElement.tagName !== 'INPUT') navigateDetail(1);
    });

    // Global Drag & Drop upload
    let dragCounter = 0;
    window.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dragCounter++;
        $('dropOverlay').classList.remove('hidden');
    });
    window.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dragCounter--;
        if (dragCounter <= 0) {
            dragCounter = 0;
            $('dropOverlay').classList.add('hidden');
        }
    });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', async (e) => {
        e.preventDefault();
        dragCounter = 0;
        $('dropOverlay').classList.add('hidden');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            try {
                await uploadFileList(e.dataTransfer.files);
            } catch (err) {
                showToast(err.message, 'error');
            }
        }
    });
});
