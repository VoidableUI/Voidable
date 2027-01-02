// Load this file once per page load: in <head> with defer, or from a module. At the end of <body> Turbo would run
// it again on every visit, and every listener below would be added once more.

// Password visibility toggle for void-action-input
document.addEventListener('void-action', (e) => {
  const el = e.target;
  if (el.tagName === 'VOID-ACTION-INPUT' && (el.type === 'password' || el.type === 'text')) {
    const visible = el.type === 'text';
    el.type = visible ? 'password' : 'text';
    el.icon = visible ? 'eye' : 'eye-off';
  }
});

// Pagination navigation — translate void-pagination click into URL navigation
document.addEventListener('void-change', (e) => {
  if (e.target.tagName !== 'VOID-PAGINATION') return;
  const url = new URL(window.location.href);
  url.searchParams.set('page', e.detail.value);
  if (window.Turbo) {
    window.Turbo.visit(url.toString());
  } else {
    window.location.href = url.toString();
  }
});

// Dialog open/close triggers via data attributes — replaces inline onclick
// handlers in templates. Usage:
//   <button data-open-dialog="my-dialog">Open</button>
//   <button data-close-dialog="my-dialog">Close</button>
document.addEventListener('click', (e) => {
  const opener = e.target.closest('[data-open-dialog]');
  if (opener) {
    const target = document.getElementById(opener.getAttribute('data-open-dialog'));
    if (target) target.open = true;
    return;
  }
  const closer = e.target.closest('[data-close-dialog]');
  if (closer) {
    const target = document.getElementById(closer.getAttribute('data-close-dialog'));
    if (target) target.open = false;
  }
});

// The menu drawer of the sidebar layout (layouts/_menu_drawer). Its button opens it with data-open-dialog, above.
(function() {
  function closeMenu() {
    const menu = document.getElementById('app-menu');
    if (menu && menu.open) menu.open = false;
  }

  // Following a link closes it. A click that opens a new tab or window leaves it open.
  document.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (e.target.closest('#app-menu a[href]')) closeMenu();
  });

  // A page that was left with the menu open (Back, Forward) comes back from Turbo's cache with it closed. Not on
  // turbo:before-cache: that runs for a page refresh too, which would close the menu while someone uses it.
  document.addEventListener('turbo:before-render', (e) => {
    const { newBody } = e.detail;
    newBody.querySelector('#app-menu')?.removeAttribute('open');
    newBody.querySelector('.app-menu-btn')?.setAttribute('aria-expanded', 'false');
  });

  // The same for the browser's own cache, when the next page is not a Turbo visit.
  window.addEventListener('pagehide', closeMenu);

  // The window became wide: the stylesheet hides the menu button, and the sidebar shows the links.
  window.addEventListener('resize', () => {
    const button = document.querySelector('.app-menu-btn');
    if (button && !button.getClientRects().length) closeMenu();
  });

  // The button says whether the menu is open. void-open and void-close do not bubble, so listen in the capture
  // phase; void-close can be cancelled, so read the state after it. A Turbo morph writes the server's "false".
  function syncButton() {
    const menu = document.getElementById('app-menu');
    const button = document.querySelector('.app-menu-btn');
    if (menu && button) button.setAttribute('aria-expanded', String(!!menu.open));
  }
  for (const type of ['void-open', 'void-close']) {
    document.addEventListener(type, (e) => {
      if (e.target.id === 'app-menu') queueMicrotask(syncButton);
    }, true);
  }
  document.addEventListener('turbo:render', syncButton);
})();

// The page to go back to travels in the address, as ?return_to=<path>. Anybody can write that into a link, so
// only a path of this site is accepted: never another host, nor what the browser would read as one (//host, /\host).
function voidableReturnAddress() {
  const given = new URLSearchParams(window.location.search).get('return_to');
  if (!given || !given.startsWith('/')) return null;
  try {
    const url = new URL(given, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    if (url.searchParams.has('return_to')) url.searchParams.delete('return_to');
    return url.href;
  } catch {
    return null;
  }
}

// Clickable table rows — navigate to data-href on click. The address of the
// destination names the current page, so closing the resource modal can
// return to the exact page (with pagination/filters intact) instead of
// the parent index path.
document.addEventListener('click', (e) => {
  const row = e.target.closest('tr.row-clickable');
  if (!row) return;
  const href = row.dataset.href;
  if (!href) return;
  const from = new URL(window.location.href);
  if (from.searchParams.has('return_to')) from.searchParams.delete('return_to');
  const to = new URL(href, window.location.href);
  if (to.origin === from.origin) to.searchParams.set('return_to', from.pathname + from.search);
  if (window.Turbo) {
    window.Turbo.visit(to.href);
  } else {
    window.location.href = to.href;
  }
});

// Dialog close → if the address names the page the user came from, navigate
// back to it (Turbo restores the cached snapshot, preserving
// pagination/scroll). On direct URL nav (no return_to), fall back to
// the dialog's data-close-href. A data-close-href that carries a return_to
// itself is a step in between (from editing back to showing) and comes first.
// void-close does not bubble, so listen in the
// capture phase; it fires before the dialog closes and can be cancelled, so
// navigate only once the dialog has really closed.
document.addEventListener('void-close', (e) => {
  const dialog = e.target;
  if (dialog.tagName !== 'VOID-DIALOG') return;
  const href = dialog.getAttribute('data-close-href');
  if (!href) return;
  queueMicrotask(() => {
    if (e.defaultPrevented || dialog.open) return;
    const between = new URL(href, window.location.href).searchParams.has('return_to');
    const target = between ? href : voidableReturnAddress() || href;
    if (window.Turbo) {
      window.Turbo.visit(target);
    } else {
      window.location.href = target;
    }
  });
}, true);

// Theme toggle. The server writes the saved theme into <html data-theme>; without one the page follows the
// system. The switch in the settings menu carries the saved theme (data-saved-theme) and, when it can be saved for
// the signed-in person, the address to send it to (data-save-url). Without an address the choice lasts until the
// page is closed; an application that saves it in its own way listens for void-change.
(function() {
  const html = document.documentElement;
  const findToggle = () => document.getElementById('theme-toggle');
  let saved = findToggle()?.dataset.savedTheme || '';
  let saving = Promise.resolve();
  let goingBack = false;

  function syncToggle() {
    const toggle = findToggle();
    if (!toggle) return;
    // Turbo leaves <html> as it is between pages. When the server's theme has changed since the last page
    // (somebody signed in or out), take it over; otherwise what was chosen on this page stays. Back and Forward
    // show an old copy of a page, which may name a theme from before the last choice.
    const theme = toggle.dataset.savedTheme || '';
    if (theme !== saved && !goingBack) {
      saved = theme;
      if (theme) html.setAttribute('data-theme', theme);
      else html.removeAttribute('data-theme');
    }
    const scheme = getComputedStyle(html).getPropertyValue('--void-color-scheme').trim();
    toggle.toggleAttribute('checked', scheme === 'dark');
  }

  // Says so in the layout's toast container: the choice stays on this page, but will be gone on the next visit.
  function showNotSaved(text) {
    const container = document.querySelector('void-toast-container');
    if (!container || !text) return;
    const toast = document.createElement('void-toast');
    toast.setAttribute('color', 'caution');
    toast.setAttribute('duration', '20000');
    const description = document.createElement('void-toast-description');
    description.textContent = text;
    const close = document.createElement('void-toast-close');
    close.innerHTML = '<button type="button" aria-label="Dismiss"></button>';
    toast.append(description, close);
    container.append(toast);
  }

  async function save(url, theme, failed) {
    try {
      const response = await fetch(url, {
        method: 'PATCH',
        headers: {
          // Signed out in the meantime: an error, not a redirect to the page to sign in.
          Accept: 'application/json',
          'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]')?.content || '',
        },
        body: new URLSearchParams({ theme }),
        redirect: 'error',
        keepalive: true,
      });
      if (!response.ok) throw new Error(`${response.status}`);
    } catch {
      showNotSaved(failed);
    }
  }

  syncToggle();
  document.addEventListener('turbo:visit', (e) => { goingBack = e.detail.action === 'restore'; });
  document.addEventListener('turbo:load', syncToggle);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncToggle);

  document.addEventListener('void-change', (e) => {
    if (e.target.id !== 'theme-toggle') return;
    const theme = e.detail.checked ? 'dark' : 'light';
    const { saveUrl, saveFailed } = e.target.dataset;
    html.setAttribute('data-theme', theme);
    // One after the other, so that the last choice is the one that is saved.
    if (saveUrl) saving = saving.then(() => save(saveUrl, theme, saveFailed));
  });
})();
