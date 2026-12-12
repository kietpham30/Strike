// Fallback watchdog: runs before the app bundle. If the module never reports
// that boot finished (404, CSP block, parse error, hung module), show a real
// error with a retry action instead of an endless spinner.
(function () {
  'use strict';

  var TIMEOUT_MS = 12000;

  window.setTimeout(function () {
    if (window.__blacksiteBooted) return;

    var loading = document.getElementById('loading');
    if (!loading) return;

    if (window.getComputedStyle(loading).position === 'static') {
      loading.style.cssText =
        'position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;align-items:center;' +
        'justify-content:center;gap:24px;background:#07090b;color:#e8edf1;font-family:ui-monospace,monospace;';
    }

    loading.classList.add('boot--error');

    var text = loading.querySelector('p');
    if (text) {
      text.textContent =
        'The game script did not load or finish starting. Check the browser console or network tab, then retry.';
      text.style.color = '#ff5a5a';
      text.style.maxWidth = '460px';
      text.style.textAlign = 'center';
      text.style.lineHeight = '1.8';
    }

    if (loading.querySelector('.boot-retry')) return;

    var retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn primary small boot-retry';
    retry.textContent = 'Retry';
    retry.style.cssText =
      'margin-top:4px;padding:10px 20px;background:#7dffb2;color:#04160c;border:0;cursor:pointer;' +
      'font:600 10px/1.2 ui-monospace,monospace;letter-spacing:.14em;text-transform:uppercase;';
    retry.addEventListener('click', function () {
      window.location.reload();
    });
    loading.appendChild(retry);
  }, TIMEOUT_MS);
})();
