// Applies the saved theme before first paint, so the page never flashes the wrong one.
// A separate file (not inline in index.html) so the Content-Security-Policy can forbid inline
// scripts. Keep in sync with src/components/theme/ThemeProvider.tsx (same key and logic).
(function () {
  try {
    var pref = localStorage.getItem('hr-theme') || 'system';
    var dark =
      pref === 'dark' ||
      (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  } catch (e) {}
})();
