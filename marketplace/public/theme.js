/* Aplica el tema guardado (Oscuro / Claro / Auto) antes de pintar, para que no parpadee. */
(function () {
  var v = 'dark';
  try { v = localStorage.getItem('rl-theme') || 'dark'; } catch (e) { /* modo privado */ }
  if (v !== 'light' && v !== 'auto') return;
  document.documentElement.setAttribute('data-theme', v);
  var light = v === 'light' || (window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
  if (light) { var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', '#f6f6f9'); }
})();
