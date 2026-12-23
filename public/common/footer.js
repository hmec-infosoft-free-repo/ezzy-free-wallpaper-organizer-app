(function () {
    const DEFAULT_VERSION = '0.0.2';

    function renderCommonFooter(version) {
        const footer = document.getElementById('appFooter');
        if (!footer) return;
        const v = version || DEFAULT_VERSION;
        footer.innerHTML = `<span class="footer-line">Ezzy Free Wallpaper Organizer &bull; v${v} &bull; Local-First JSON Wallpaper Manager</span>`;
    }

    window.renderCommonFooter = renderCommonFooter;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => renderCommonFooter(DEFAULT_VERSION));
    } else {
        renderCommonFooter(DEFAULT_VERSION);
    }
})();
