(function () {
    const DEFAULT_VERSION = '0.0.3';

    function renderCommonFooter(version) {
        const footer = document.getElementById('appFooter');
        if (!footer) return;
        const v = String(version || DEFAULT_VERSION).trim() || DEFAULT_VERSION;
        const span = document.createElement('span');
        span.className = 'footer-line';
        span.textContent = `Ezzy Free Wallpaper Organizer • v${v} • Local-First JSON Wallpaper Manager`;
        footer.replaceChildren(span);
    }

    window.renderCommonFooter = renderCommonFooter;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => renderCommonFooter(DEFAULT_VERSION));
    } else {
        renderCommonFooter(DEFAULT_VERSION);
    }
})();
