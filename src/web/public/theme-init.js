(function () {
  var mode = 'system';
  try {
    var saved = localStorage.getItem('research-desk:theme');
    if (saved === 'light' || saved === 'dark') mode = saved;
  } catch (e) {}
  var dark = false;
  try {
    dark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  } catch (e) {}
  document.documentElement.dataset.theme = mode === 'system' ? (dark ? 'dark' : 'light') : mode;
})();
