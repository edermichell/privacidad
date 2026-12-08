/* Remate Live — cliente web móvil (sin dependencias). */
(() => {
  'use strict';

  // ───────────────────────── Utilidades ─────────────────────────
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const view = $('#view');
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  const money = (c) => {
    const v = (Number(c) || 0) / 100;
    return '$' + v.toLocaleString('es-MX', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  };
  const toCents = (v) => {
    const n = Number(String(v).replace(/[$,\s]/g, ''));
    return Number.isFinite(n) ? Math.round(n * 100) : NaN;
  };
  const centsToInput = (c) => (c == null ? '' : String(c / 100));
  const fmtDate = (ts) => new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ts);
  const ago = (ts) => {
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'ahora';
    if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
    if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
    return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' }).format(ts);
  };
  const countdown = (ms) => {
    if (ms <= 0) return '00:00';
    const s = Math.ceil(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = String(s % 60).padStart(2, '0');
    if (d) return `${d}d ${h}h ${m}m`;
    if (h) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
    return `${String(m).padStart(2, '0')}:${ss}`;
  };
  const go = (hash) => { location.hash = hash; };

  const I = {
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M5 5h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4 3V6a1 1 0 0 1 1-1z"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 5 8 12l7 7"/></svg>',
    expand: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    shrink: '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    box: '<svg viewBox="0 0 24 24"><path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></svg>',
    home: '<svg viewBox="0 0 24 24"><path d="M4 10.5 12 4l8 6.5V20h-5v-6h-6v6H4z"/></svg>',
    chev: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
    trophy: '<svg viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6"/></svg>',
    gift: '<svg viewBox="0 0 24 24"><rect x="4" y="9" width="16" height="11" rx="1"/><path d="M3 9h18M12 9v11M12 9c-2-4-6-4-6-1.5S10 9 12 9zm0 0c2-4 6-4 6-1.5S14 9 12 9z"/></svg>',
    bag: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 13v6h14v-6"/></svg>',
    cam: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="13" height="10" rx="2"/><path d="m16 11 5-3v8l-5-3"/></svg>',
    gavel: '<svg viewBox="0 0 24 24"><path d="m14 4 6 6M11 7l6 6M12.5 5.5l-6 6 6 6M9.5 14.5 4 20"/></svg>',
    sound: '<svg viewBox="0 0 24 24"><path d="M4 10h4l5-4v12l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>',
    mute: '<svg viewBox="0 0 24 24"><path d="M4 10h4l5-4v12l-5-4H4z"/><path d="m17 10 4 4M21 10l-4 4"/></svg>',
    list: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
    wallet: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12h2M3 9h18"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    photo: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 8"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
    bolt: '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
    users: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c1.8.7 3 2.6 3.5 5.4"/></svg>',
    help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01"/></svg>',
    print: '<svg viewBox="0 0 24 24"><path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7"/></svg>',
    truck: '<svg viewBox="0 0 24 24"><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
    shield: '<svg viewBox="0 0 24 24"><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    device: '<svg viewBox="0 0 24 24"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></svg>',
    download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
    doc: '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    flag: '<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
    live: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2"/><path d="M8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/></svg>',
  };

  const CAT_STYLE = {
    'Pokémon': ['#ffcb05', '#e3350d', '⚡'], 'Deportes': ['#1fa2ff', '#12d8fa', '⚽'], 'Yu-Gi-Oh!': ['#8e2de2', '#4a00e0', '🃏'],
    'One Piece': ['#f12711', '#f5af19', '🏴‍☠️'], 'Magic': ['#614385', '#516395', '🪄'], 'Lorcana': ['#5b86e5', '#36d1dc', '✨'],
    'Funko': ['#ff512f', '#dd2476', '🧸'], 'Sneakers': ['#232526', '#5f6e7a', '👟'], 'Cómics': ['#f7971e', '#ffd200', '💥'],
    'Videojuegos': ['#00b09b', '#96c93d', '🎮'], 'Monedas': ['#b8860b', '#f0d17a', '🪙'], 'Otros': ['#434343', '#7a7a8c', '📦'],
  };
  const catStyle = (c) => CAT_STYLE[c] || CAT_STYLE.Otros;
  const STATUS = {
    pending_payment: ['Por pagar', 'warn'], paid: ['Pagado · por enviar', 'acc'], shipped: ['En camino', 'acc'],
    delivered: ['Entregado', 'ok'], cancelled: ['Cancelado', 'bad'],
  };
  // ── Efectos de sonido generados en el navegador (sin archivos). Apagados por defecto. ──
  const sfx = (() => {
    let ctx = null;
    const on = () => { try { return localStorage.getItem('rl-sfx') === '1'; } catch { return false; } };
    const tone = (freq, dur = 0.12, { type = 'sine', vol = 0.12, at = 0, slide = 0 } = {}) => {
      if (!on()) return;
      try {
        ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
        const t0 = ctx.currentTime + at;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq, t0);
        if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g).connect(ctx.destination);
        o.start(t0);
        o.stop(t0 + dur + 0.02);
      } catch { /* sin audio */ }
    };
    return {
      enabled: on,
      toggle() { try { localStorage.setItem('rl-sfx', on() ? '0' : '1'); } catch { /* privado */ } if (on()) tone(880, 0.08); return on(); },
      bid: () => tone(660, 0.09, { type: 'triangle', slide: 1.5 }),
      mine: () => { tone(523, 0.08, { type: 'triangle' }); tone(784, 0.12, { type: 'triangle', at: 0.08 }); },
      outbid: () => { tone(440, 0.12, { type: 'square', vol: 0.06 }); tone(330, 0.18, { type: 'square', vol: 0.06, at: 0.12 }); },
      tick: () => tone(1000, 0.05, { type: 'sine', vol: 0.08 }),
      win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, { type: 'triangle', at: i * 0.1 })),
    };
  })();
  /** Anima un monto de `from` a `to` (efecto de contador que rueda). */
  function rollMoney(el, from, to, ms = 450) {
    if (!el || from == null || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { if (el) el.textContent = money(to); return; }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - (1 - k) ** 3;
      el.textContent = money(Math.round((from + (to - from) * e) / 100) * 100);
      if (k < 1) requestAnimationFrame(step); else el.textContent = money(to);
    };
    requestAnimationFrame(step);
  }

  /** Comparte un enlace con vista previa (foto, título y precio) en WhatsApp, Facebook, etc. */
  async function shareLink(path, title, text) {
    const url = `${location.origin}${path}`;
    try {
      if (navigator.share) await navigator.share({ title, text, url });
      else { await navigator.clipboard.writeText(url); toast('🔗 Enlace copiado: al pegarlo se verá con foto'); }
    } catch { /* cancelado */ }
  }
  const SOURCE = { auction: 'Subasta', buy_now: 'Compra', giveaway: 'Sorteo', offer: 'Oferta' };
  const badgesRow = (list, small = false) => (list && list.length ? `<div class="badges ${small ? 'sm' : ''}">${list.map((b) => `<span class="ubadge b-${esc(b.key)}" title="${esc(b.desc)}">${b.icon}${small ? '' : ` ${esc(b.label)}`}</span>`).join('')}</div>` : '');

  const state = { me: null, config: { commissionRate: 0.05, categories: Object.keys(CAT_STYLE), conditions: ['Nuevo'] } };

  // ───────────────────────── API ─────────────────────────
  // Prefetch: al tocar un enlace a un artículo pedimos sus datos antes del clic; si la página
  // los pide en los siguientes 4 s, reutiliza esa misma petición.
  const pre = new Map();
  function prefetch(path) {
    const hit = pre.get(path);
    if (hit && Date.now() - hit.t < 4000) return;
    const p = api('GET', path);
    p.catch(() => {});
    pre.set(path, { p, t: Date.now() });
  }
  document.addEventListener('pointerdown', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#/p/"]');
    const m = a && /^#\/p\/(\d+)$/.exec(a.getAttribute('href'));
    if (m) prefetch(`/api/listings/${m[1]}`);
  }, { passive: true, capture: true });

  async function api(method, path, body) {
    if (method === 'GET' && pre.has(path)) {
      const hit = pre.get(path); pre.delete(path);
      if (Date.now() - hit.t < 4000) return hit.p;
    }
    const opts = { method, credentials: 'same-origin', headers: {} };
    if (method !== 'GET') {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body || {});
    }
    const res = await fetch(path, opts);
    let data = null;
    try { data = await res.json(); } catch { /* sin cuerpo */ }
    if (!res.ok) {
      const e = new Error((data && data.error) || `Error ${res.status}`);
      e.status = res.status;
      if (data && data.code) e.code = data.code;
      e.data = data;
      if (res.status === 401 && state.me) { state.me = null; updateBadges(); }
      if (e.code === 'password_change_required' && state.me && !state.me.mustChangePassword) { state.me.mustChangePassword = true; setTimeout(router, 0); }
      throw e;
    }
    return data;
  }

  // Credenciales de video (TURN) reutilizables entre shows mientras no venzan ni cambie la cuenta.
  const iceCache = { cfg: null, exp: 0, uid: null };
  /** "1 venta" / "3 ventas" */
  const pl = (n, one, many) => `${n} ${Number(n) === 1 ? one : many}`;

  function toast(msg, kind = '', ms = 3200) {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = msg;
    $('#toasts').append(el);
    setTimeout(() => el.remove(), ms);
    return el;
  }
  const fail = (e) => {
    if (e && e.silent) return;
    const t = toast(e.message || String(e), 'err', e.status === 402 ? 6000 : 3200);
    if (e.status === 402) { t.style.cursor = 'pointer'; t.onclick = () => go('#/pedidos'); }
  };

  /** Hoja inferior (modal). Devuelve { el, close }. */
  function sheet(html, { onClose } = {}) {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
    const close = () => { bg.remove(); onClose && onClose(); };
    bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
    $('#sheet-root').append(bg);
    const first = $('input, select, textarea', bg);
    if (first && matchMedia('(pointer: fine)').matches) first.focus();
    return { el: $('.sheet', bg), close };
  }
  const closeSheets = () => { $('#sheet-root').innerHTML = ''; };

  function confirmSheet(title, body, okLabel = 'Confirmar', kind = 'primary') {
    return new Promise((resolve) => {
      let done = false;
      const s = sheet(`<h3>${esc(title)}</h3><p class="muted">${esc(body)}</p>
        <div class="btns"><button class="btn ghost" data-x>Cancelar</button><button class="btn ${kind}" data-ok>${esc(okLabel)}</button></div>`,
      { onClose: () => { if (!done) resolve(false); } });
      $('[data-x]', s.el).onclick = () => s.close();
      $('[data-ok]', s.el).onclick = () => { done = true; s.close(); resolve(true); };
    });
  }

  const avatar = (u, size = '') => {
    if (!u) return '';
    const inner = u.avatar ? `<img src="${esc(size === 'lg' ? u.avatar : small(u.avatar))}" alt="" decoding="async">` : esc((u.displayName || u.username || '?')[0]);
    return `<span class="av ${size}" style="background:${esc(u.avatarColor || '#7c5cff')}">${inner}</span>`;
  };
  const poster = (title, category) => {
    const [a, b, e] = catStyle(category);
    return `<div class="poster" style="background:linear-gradient(160deg,${a},${b})"><div style="font-size:38px;margin-bottom:8px">${e}</div>${esc(title)}</div>`;
  };
  /** Miniatura (≈480 px) de una imagen subida; el servidor entrega la original si es una imagen antigua. */
  const small = (url) => (typeof url === 'string' && /^\/uploads\/[a-f0-9]{24}\.(png|jpg|webp|gif)$/.test(url) ? url.replace(/\.(\w+)$/, '.t.$1') : url);
  const thumb = (img, cat) => {
    if (img) return `<img src="${esc(small(img))}" alt="" loading="lazy" decoding="async">`;
    if (!cat) return I.photo;
    const [a, b, e] = catStyle(cat);
    return `<span class="ph-art" style="--a:${a};--b:${b}"><span>${e}</span></span>`;
  };

  /** Selector de imagen: redimensiona en el navegador y sube al servidor. */
  function pickImage(max = 1280) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = async () => {
        const file = input.files[0];
        if (!file) return resolve(null);
        try {
          const dataUrl = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(file); });
          const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = dataUrl; });
          const draw = (limit, q) => {
            const k = Math.min(1, limit / Math.max(img.width, img.height));
            const c = document.createElement('canvas');
            c.width = Math.round(img.width * k);
            c.height = Math.round(img.height * k);
            const g = c.getContext('2d');
            g.imageSmoothingQuality = 'high';
            g.drawImage(img, 0, 0, c.width, c.height);
            return c.toDataURL('image/jpeg', q);
          };
          const t = toast('Subiendo imagen…');
          // Además de la imagen se sube una miniatura: tarjetas y listas cargan mucho más rápido con datos móviles.
          const { url } = await api('POST', '/api/uploads', { dataUrl: draw(max, 0.86), thumb: max > 520 ? draw(480, 0.8) : undefined });
          t.remove();
          resolve(url);
        } catch (e) { fail(e); resolve(null); }
      };
      input.click();
    });
  }

  // ───────────────────────── Tiempo real (WebSocket) ─────────────────────────
  const rt = { ws: null, cid: null, show: null, listeners: new Set(), retry: 0 };
  function rtConnect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    rt.ws = ws;
    ws.onopen = () => {
      rt.retry = 0;
      if (rt.show) ws.send(JSON.stringify({ type: 'join', showId: rt.show }));
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === 'hello') {
        rt.cid = msg.cid;
        rt.listeners.forEach((fn) => fn({ type: '_open' }));
        return;
      }
      onGlobal(msg);
      rt.listeners.forEach((fn) => fn(msg));
    };
    ws.onclose = () => {
      if (rt.ws !== ws) return;
      setTimeout(rtConnect, Math.min(8000, 800 * 2 ** rt.retry++));
    };
  }
  function rtReconnect() {
    const old = rt.ws;
    rt.ws = null;
    if (old) old.close();
    rtConnect();
  }
  const rtSend = (msg) => { if (rt.ws && rt.ws.readyState === 1) rt.ws.send(JSON.stringify(msg)); };
  const rtOn = (fn) => { rt.listeners.add(fn); return () => rt.listeners.delete(fn); };
  const rtJoin = (id) => { rt.show = id; rtSend({ type: 'join', showId: id }); };
  const rtLeave = () => { rt.show = null; rtSend({ type: 'leave' }); };

  function onGlobal(msg) {
    if (!state.me) return;
    if (msg.type === 'suspended') {
      state.me = null; updateBadges(); rtReconnect();
      toast('Tu cuenta fue suspendida. Contacta a soporte.', 'err', 8000);
      go('#/');
      return;
    }
    if (msg.type === 'notification') {
      state.me.counts.notifications++;
      const onShow = (rt.show && msg.notification.link === `#/show/${rt.show}`) || msg.notification.link === location.hash;
      if (!onShow) {
        const t = toast(msg.notification.body, 'ok', 4500);
        if (msg.notification.link) { t.style.cursor = 'pointer'; t.onclick = () => go(msg.notification.link); }
      }
      if (/pedido|Ganaste|pagó|Vendiste|compró/i.test(msg.notification.body)) refreshMe();
      updateBadges();
    } else if (msg.type === 'dm') {
      if (location.hash !== `#/mensajes/${msg.from.id}`) {
        state.me.counts.messages++;
        updateBadges();
        toast(`💬 @${msg.from.username}: ${msg.message.body}`);
      }
    } else if (msg.type === 'outbid' && rt.show !== msg.showId) {
      const t = toast(`⚠️ Te superaron en "${msg.title}" (${money(msg.amount)})`, 'err', 5000);
      t.style.cursor = 'pointer';
      t.onclick = () => go(`#/show/${msg.showId}`);
    }
  }

  async function refreshMe() {
    try { state.me = await api('GET', '/api/me'); } catch { state.me = null; }
    updateBadges();
    return state.me;
  }

  function updateBadges() {
    const c = (state.me && state.me.counts) || {};
    const shopTab = $('#tabbar a[data-tab=shop]');
    if (shopTab) {
      const seller = !!(state.me && state.me.isSeller);
      shopTab.setAttribute('href', seller ? '#/tienda' : '#/vender');
      $('span', shopTab).textContent = seller ? 'Mi tienda' : 'Vender';
    }
    $$('[data-count]').forEach((el) => {
      const n = c[el.dataset.count] || 0;
      el.textContent = n ? (n > 99 ? '99+' : n) : '';
    });
    const banner = $('#pay-banner');
    const hideOn = ['#/pedidos'];
    if (c.toPay && !hideOn.includes(location.hash)) {
      banner.hidden = false;
      banner.innerHTML = `<span class="n">${c.toPay}</span><div class="grow"><b>Tienes ${c.toPay} pedido${c.toPay > 1 ? 's' : ''} por pagar</b><small>Envío combinado por transmisión</small></div>${I.chev}`;
      banner.onclick = () => go('#/pedidos');
    } else banner.hidden = true;
  }

  function requireLogin() {
    if (state.me) return true;
    go(`#/entrar?next=${encodeURIComponent(location.hash || '#/')}`);
    return false;
  }

  // ───────────────────────── Verificación en dos pasos ─────────────────────────
  /** Hoja que pide el código de 6 dígitos (o un código de respaldo). Devuelve el texto o null si se cancela. */
  function promptCode(hint = '') {
    return new Promise((resolve) => {
      let done = false;
      const s = sheet(`<h3>Verificación en dos pasos</h3>
        <p class="muted small">Escribe el código de 6 dígitos de tu app autenticadora, o uno de tus códigos de respaldo.</p>
        ${hint ? `<p class="err">${esc(hint)}</p>` : ''}
        <form class="stack" id="tfa"><input class="in code-in" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="123456" required>
        <button class="btn primary block">Confirmar</button></form>`, { onClose: () => { if (!done) resolve(null); } });
      const input = $('#tfa input', s.el);
      setTimeout(() => input.focus(), 50);
      $('#tfa', s.el).onsubmit = (e) => { e.preventDefault(); done = true; s.close(); resolve(input.value.trim()); };
    });
  }

  /** Ejecuta una acción sensible; si el servidor pide el 2FA, solicita el código y reintenta. */
  async function withSecondFactor(fn) {
    let code;
    for (let i = 0; i < 4; i++) {
      try {
        return await fn(code);
      } catch (e) {
        if (e.code !== '2fa_required' && e.code !== '2fa_invalid') throw e;
        code = await promptCode(e.code === '2fa_invalid' ? 'Código incorrecto, intenta de nuevo.' : '');
        if (!code) throw Object.assign(new Error('Cancelado'), { silent: true });
      }
    }
    throw new Error('Demasiados intentos');
  }

  function downloadJson(data, filename) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ───────────────────────── Componentes ─────────────────────────
  function showCard(s) {
    const live = s.status === 'live';
    const badge = live
      ? `<span class="badge">EN VIVO · ${s.viewers}</span>`
      : `<span class="badge sched">${esc(fmtDate(s.scheduledAt))}</span>`;
    const g = s.giveaway
      ? `<div class="giveaway-strip">${I.trophy}<span>Sorteo: ${esc(s.giveaway.title)}${s.giveaway.more > 0 ? ` +${s.giveaway.more} más` : ''}</span></div>` : '';
    return `<a class="show-card" href="#/show/${s.id}">
      <div class="seller-line">${avatar(s.seller)}<span>${esc(s.seller.username)}</span></div>
      <div class="cover ${live ? 'live' : ''}">${s.cover ? `<img src="${esc(small(s.cover))}" alt="" loading="lazy" decoding="async">` : poster(s.title, s.category)}${badge}${g}</div>
      <div class="show-title">${esc(s.title)}</div>
      <div class="meta">${I.box}<span>${esc(s.shippingNote || 'Envío nacional')} · ${money(s.shippingCost)}</span></div>
      ${s.pickupLocation ? `<div class="meta">${I.home}<span>Pickup en ${esc(s.pickupLocation)}</span></div>` : ''}
      <div class="meta">${I.chev}<span>${esc(s.category)}</span></div>
    </a>`;
  }

  /** Banner rotativo con las transmisiones en vivo más vistas. */
  function heroBanner(shows) {
    return `<div class="hero" aria-roledescription="carrusel">${shows.map((sh, i) => `<a class="hero-slide ${i ? '' : 'on'}" href="#/show/${sh.id}">
        <div class="hero-bg">${sh.cover ? `<img src="${esc(sh.cover)}" alt="">` : poster(sh.title, sh.category)}</div>
        <div class="hero-shade"></div>
        <div class="hero-info"><span class="hero-badge"><i></i>EN VIVO · ${sh.viewers} viendo</span>
          <div class="hero-title">${esc(sh.title)}</div>
          <div class="row">${avatar(sh.seller, 'sm')}<b>@${esc(sh.seller.username)}</b>${sh.giveaway ? `<span class="pill gold-pill">🎁 Sorteo</span>` : ''}</div>
          <span class="btn light sm hero-cta">Entrar al show</span></div></a>`).join('')}
      ${shows.length > 1 ? `<div class="hero-dots">${shows.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}</div>`;
  }
  let heroTimer = null;
  function startHero(root) {
    clearInterval(heroTimer);
    const slides = $$('.hero-slide', root);
    if (slides.length < 2) return;
    const dots = $$('.hero-dots i', root);
    let i = 0;
    heroTimer = setInterval(() => {
      if (!document.body.contains(slides[0])) { clearInterval(heroTimer); return; }
      i = (i + 1) % slides.length;
      slides.forEach((sl, k) => sl.classList.toggle('on', k === i));
      dots.forEach((d, k) => d.classList.toggle('on', k === i));
    }, 5000);
  }

  const productCard = (l) => `<a class="pcard" href="#/p/${l.id}">
      <div class="img">${thumb(l.image, l.category)}${l.images && l.images.length > 1 ? `<span class="pc-count">${I.photo}${l.images.length}</span>` : ''}</div>
      <div class="b"><div class="t">${esc(l.title)}</div><div class="p">${money(l.price)}</div>
      <div class="small muted">${esc(l.condition)}${l.quantity > 1 ? ` · ${l.quantity} disp.` : ''}</div></div></a>`;

  /** Tiempo restante legible: "2 d 4 h", "3 h 12 min" o "04:59". */
  const fmtLeft = (ms) => {
    if (ms <= 0) return 'Terminó';
    const t = Math.floor(ms / 1000);
    const d = Math.floor(t / 86400); const h = Math.floor((t % 86400) / 3600); const m = Math.floor((t % 3600) / 60);
    if (d) return `${d} d ${h} h`;
    if (h) return `${h} h ${m} min`;
    return `${String(m).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };
  const timedCard = (a) => `<a class="pcard tcard" href="#/p/${a.listingId}">
      <div class="img">${thumb(a.image, a.category)}<span class="t-left ${a.endsAt - a.serverNow < 3600000 ? 'soon' : ''}" data-ends="${a.endsAt}" data-off="${a.serverNow - Date.now()}">⏳ ${fmtLeft(a.endsAt - a.serverNow)}</span></div>
      <div class="b"><div class="t">${esc(a.title)}</div><div class="p">${money(a.currentBid ?? a.startBid)}</div>
      <div class="small muted">${a.bidCount ? `🔨 ${a.bidCount} puja${a.bidCount === 1 ? '' : 's'}` : a.buyNow ? `⚡ Cómpralo ya ${money(a.buyNow)}` : 'Sin pujas todavía'}</div></div></a>`;
  /** Actualiza cada segundo todos los [data-ends] de la página; devuelve la función de limpieza. */
  function tickEnds(root = view) {
    const t = setInterval(() => {
      $$('[data-ends]', root).forEach((el) => {
        const left = Number(el.dataset.ends) - (Date.now() + Number(el.dataset.off || 0));
        el.textContent = `⏳ ${fmtLeft(left)}`;
        el.classList.toggle('soon', left < 3600000);
      });
    }, 1000);
    return () => clearInterval(t);
  }
  // Vistos recientemente: solo en este dispositivo (ids en localStorage, máx. 20).
  const recent = {
    KEY: 'rl-recent',
    get() { try { const v = JSON.parse(localStorage.getItem(this.KEY) || '[]'); return Array.isArray(v) ? v.filter((n) => Number.isInteger(n) && n > 0).slice(0, 20) : []; } catch { return []; } },
    add(id) { try { const n = Number(id); localStorage.setItem(this.KEY, JSON.stringify([n, ...this.get().filter((x) => x !== n)].slice(0, 20))); } catch { /* privado */ } },
    clear() { try { localStorage.removeItem(this.KEY); } catch { /* privado */ } },
  };
  // Búsquedas recientes (solo en este dispositivo).
  const searches = {
    KEY: 'rl-searches',
    get() { try { const v = JSON.parse(localStorage.getItem(this.KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 8) : []; } catch { return []; } },
    add(q) { q = String(q || '').trim().slice(0, 60); if (!q) return; try { localStorage.setItem(this.KEY, JSON.stringify([q, ...this.get().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8))); } catch { /* privado */ } },
    remove(q) { try { localStorage.setItem(this.KEY, JSON.stringify(this.get().filter((x) => x !== q))); } catch { /* privado */ } },
  };
  /** Convierte un formulario .search en buscador con sugerencias mientras escribes. */
  function bindSearch(form) {
    if (!form) return;
    const input = form.q;
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false');
    const box = document.createElement('div');
    box.className = 'suggest'; box.hidden = true; box.setAttribute('role', 'listbox');
    form.classList.add('has-suggest');
    form.append(box);
    let timer = 0; let seq = 0; let active = -1;
    const submit = (q) => { q = String(q || '').trim(); if (!q) return; searches.add(q); box.hidden = true; input.blur(); go(`#/buscar?q=${encodeURIComponent(q)}`); };
    const hl = (txt, q) => {
      const words = q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/\s+/).filter(Boolean);
      const plain = txt.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      const marks = new Array(txt.length).fill(false);
      // La normalización NFD puede cambiar la longitud: solo se resalta si coincide 1 a 1.
      if (plain.length === txt.length) words.forEach((w) => { let i = plain.indexOf(w); while (i >= 0) { for (let k = i; k < i + w.length; k++) marks[k] = true; i = plain.indexOf(w, i + 1); } });
      let out = ''; let open = false;
      for (let i = 0; i < txt.length; i++) { if (marks[i] !== open) { out += marks[i] ? '<mark>' : '</mark>'; open = marks[i]; } out += esc(txt[i]); }
      return out + (open ? '</mark>' : '');
    };
    const paint = (html) => { box.innerHTML = html; box.hidden = !html; input.setAttribute('aria-expanded', String(!!html)); active = -1; };
    const showRecent = () => {
      const list = searches.get();
      paint(list.length ? `<div class="sg-h">Recientes</div>${list.map((q) => `<div class="sg-row" role="option"><button type="button" class="sg-i" data-q="${esc(q)}">🕑<span class="grow">${esc(q)}</span></button><button type="button" class="sg-x" data-rm="${esc(q)}" aria-label="Quitar">✕</button></div>`).join('')}` : '');
    };
    const load = async () => {
      const q = input.value.trim();
      if (q.length < 2) { showRecent(); return; }
      const my = ++seq;
      let r;
      try { r = await api('GET', `/api/search/suggest?q=${encodeURIComponent(q)}`); } catch { return; }
      if (my !== seq || document.activeElement !== input) return;
      const rows = [
        ...r.categories.map((c) => `<a class="sg-i" role="option" href="#/c/${encodeURIComponent(c)}">${esc(catStyle(c)[2])}<span class="grow">${hl(c, q)}</span><span class="small muted">Categoría</span></a>`),
        ...r.users.map((u) => `<a class="sg-i" role="option" href="#/u/${esc(u.username)}">${avatar(u)}<span class="grow">${hl(u.displayName, q)} <span class="small muted">@${esc(u.username)}</span></span><span class="small muted">Tienda</span></a>`),
        ...r.titles.map((t) => `<button type="button" class="sg-i" role="option" data-q="${esc(t)}">${I.search}<span class="grow ellipsis">${hl(t, q)}</span></button>`),
      ];
      paint(`${rows.join('')}<button type="button" class="sg-i sg-all" data-q="${esc(q)}">Ver todo para “${esc(q)}” ${I.chev}</button>`);
    };
    input.addEventListener('focus', () => { if (!input.value.trim()) showRecent(); else load(); });
    // Al seguir escribiendo se olvida la opción marcada con flechas (Enter busca lo escrito).
    input.addEventListener('input', () => { active = -1; $$('.sg-i.on', box).forEach((x) => x.classList.toggle('on', false)); clearTimeout(timer); timer = setTimeout(load, 180); });
    input.addEventListener('keydown', (e) => {
      const items = $$('.sg-i', box);
      if (box.hidden || !items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items.forEach((x, i) => x.classList.toggle('on', i === active));
        items[active].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); items[active].click(); } else if (e.key === 'Escape') paint('');
    });
    box.addEventListener('pointerdown', (e) => e.preventDefault()); // que el input no pierda el foco antes del clic
    box.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm]');
      if (rm) { searches.remove(rm.dataset.rm); showRecent(); return; }
      const b = e.target.closest('[data-q]');
      if (b) { input.value = b.dataset.q; submit(b.dataset.q); return; }
      const a = e.target.closest('a.sg-i');
      if (a) { if (input.value.trim()) searches.add(input.value); box.hidden = true; }
    });
    input.addEventListener('blur', () => setTimeout(() => { box.hidden = true; input.setAttribute('aria-expanded', 'false'); }, 120));
    form.onsubmit = (e) => { e.preventDefault(); submit(input.value); };
  }

  const timedRail = (list, title = '⏳ Terminan pronto') => (list && list.length
    ? `<div class="section"><h2>${title}</h2><p class="small muted" style="margin:-6px 0 0">Subastas por tiempo: puja cuando quieras, aunque no haya transmisión.</p></div><div class="hscroll trail">${list.map(timedCard).join('')}</div>` : '');

  /** Esqueleto de lista (pedidos, ventas, avisos, mensajes): miniatura + dos líneas. */
  const skeletonRows = (n) => `<div class="stack" aria-busy="true" aria-label="Cargando">${Array.from({ length: n }, (_, i) => `<div class="skel-row" style="--i:${i}"><span class="skel skel-th"></span><span class="grow"><span class="skel skel-line" style="width:${70 - (i % 3) * 12}%"></span><span class="skel skel-line" style="width:${42 + (i % 2) * 14}%"></span></span></div>`).join('')}</div>`;
  /** Esqueleto de la ficha de un artículo: foto grande, título, precio y botón. */
  const skeletonProduct = () => `<div aria-busy="true" aria-label="Cargando"><div class="skel skel-hero"></div><div class="section"><span class="skel skel-line" style="width:80%;height:20px"></span><span class="skel skel-line" style="width:35%;height:26px;margin-top:12px"></span><span class="skel skel-line" style="width:60%"></span><span class="skel skel-btn"></span></div></div>`;
  /** Qué esqueleto mostrar mientras carga una ruta (mejor que un spinner: la página no "salta"). */
  function routeSkeleton(path) {
    const head = `<div class="pagehead"><span class="skel skel-line" style="width:45%;height:22px;margin:8px 6px"></span></div>`;
    if (/^\/p\//.test(path)) return skeletonProduct();
    if (/^\/(pedidos|pujas|notificaciones|mensajes|ofertas|tienda\/ventas|tienda\/listados|favoritos)$/.test(path)) return `${head}<div class="section">${skeletonRows(6)}</div>`;
    if (/^\/(explorar|buscar|c\/.+)$/.test(path)) return `${head}<div class="section">${skeletonGrid(4)}</div>`;
    return '<div class="spinner"></div>';
  }
  const skeletonGrid = (n) => `<div class="grid" aria-busy="true" aria-label="Cargando">${Array.from({ length: n }, () => `<div class="show-card skel-card">
      <div class="seller-line"><span class="av skel"></span><span class="skel skel-line" style="width:60%"></span></div>
      <div class="cover skel"></div><div class="skel skel-line" style="width:90%;margin-top:10px"></div><div class="skel skel-line" style="width:55%"></div></div>`).join('')}</div>`;
  const EMPTY_ART = new Map([[I.search, 'empty-search'], [I.live, 'empty-live'], [I.cal, 'empty-live']]);
  const empty = (text, icon = I.box) => `<div class="empty"><img class="empty-art" src="/img/${EMPTY_ART.get(icon) || 'empty-box'}.svg" alt="" width="160" height="120"><div>${esc(text)}</div></div>`;
  // Tema: oscuro (predeterminado), claro o automático (según el sistema). theme.js lo aplica antes de pintar.
  const theme = (() => {
    const KEY = 'rl-theme';
    const mq = matchMedia('(prefers-color-scheme: light)');
    const get = () => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'auto' ? v : 'dark'; } catch { return 'dark'; } };
    const resolved = () => (get() === 'auto' ? (mq.matches ? 'light' : 'dark') : get());
    const apply = () => {
      const v = get();
      if (v === 'dark') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', v);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', resolved() === 'light' ? '#f6f6f9' : '#09090e');
    };
    const set = (v) => { try { if (v === 'dark') localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch { /* privado */ } apply(); };
    if (mq.addEventListener) mq.addEventListener('change', apply);
    apply();
    return { get, set, resolved };
  })();
  const pageHead = (title, right = '') => `<div class="pagehead"><button class="icon-btn" data-back aria-label="Atrás">${I.back}</button><h1>${esc(title)}</h1>${right}</div>`;
  function bindBack(root = view) {
    $$('[data-back]', root).forEach((b) => { b.onclick = () => (history.length > 1 ? history.back() : go('#/')); });
  }

  // Peticiones que se adelantan al arrancar (se usan una sola vez, en los primeros segundos).
  const early = new Map();
  const apiEarly = (url) => {
    const p = early.get(url);
    early.delete(url);
    return p ? p.catch(() => api('GET', url)) : api('GET', url);
  };
  setTimeout(() => early.clear(), 8000);

  // ───────────────────────── Páginas ─────────────────────────
  let homeTab = 'live';
  async function pageHome() {
    const cats = state.config.categories;
    const tabs = [['live', 'En vivo'], ['following', 'Siguiendo'], ['scheduled', 'Próximamente'], ...cats.map((c) => [`cat:${c}`, c])];
    view.innerHTML = `<div class="topbar">
        <div class="top-row">
          <form class="search" id="sf">${I.search}<input name="q" placeholder="Buscar en Remate" enterkeyhint="search" autocomplete="off"></form>
          <a class="icon-btn" href="#/notificaciones" aria-label="Notificaciones">${I.bell}<i class="dot" data-count="notifications"></i></a>
          <a class="icon-btn" href="#/mensajes" aria-label="Mensajes">${I.chat}<i class="dot" data-count="messages"></i></a>
        </div>
        <div class="tabs" id="tabs">${tabs.map(([k, l]) => `<button data-k="${esc(k)}" class="${k === homeTab ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
      </div>
      <div id="install-slot"></div>
      <div id="feed">${skeletonGrid(6)}</div>`;
    updateBadges();
    appMode.homeCard($('#install-slot'));
    bindSearch($('#sf'));
    const onTab = $('#tabs .on');
    if (onTab) onTab.scrollIntoView({ inline: 'center', block: 'nearest' });
    $$('#tabs button').forEach((b) => { b.onclick = () => { homeTab = b.dataset.k; $$('#tabs button').forEach((x) => x.classList.toggle('on', x === b)); load(); }; });

    let alive = true;
    async function load() {
      const feed = $('#feed');
      try {
        let html = '';
        if (homeTab === 'following') {
          if (!state.me) { feed.innerHTML = `<div class="section">${empty('Inicia sesión para ver a las tiendas que sigues')}<a class="btn primary block" href="#/entrar">Entrar</a></div>`; return; }
          const shows = await api('GET', '/api/shows?status=active&following=1');
          html = shows.length ? `<div class="grid">${shows.map(showCard).join('')}</div>` : `<div class="section">${empty('Las tiendas que sigues no tienen transmisiones activas')}</div>`;
        } else if (homeTab === 'scheduled') {
          const shows = await api('GET', '/api/shows?status=scheduled');
          html = shows.length ? `<div class="grid">${shows.map(showCard).join('')}</div>` : `<div class="section">${empty('No hay transmisiones programadas', I.cal)}</div>`;
        } else {
          const cat = homeTab.startsWith('cat:') ? homeTab.slice(4) : '';
          const qs = cat ? `&category=${encodeURIComponent(cat)}` : '';
          const [live, soon] = await Promise.all([apiEarly(`/api/shows?status=live${qs}`), api('GET', `/api/shows?status=scheduled${qs}`)]);
          html = (homeTab === 'live' && live.length ? heroBanner(live.slice(0, 3)) : '') + (live.length ? `<div class="grid">${live.map(showCard).join('')}</div>`
            : `<div class="section">${empty('No hay nadie en vivo ahora mismo', I.live)}<a class="btn primary block" href="#/tienda/evento">🔴 Transmite tú</a></div>`);
          if (soon.length) html += `<div class="section"><h2>Próximamente <a href="#" data-k="scheduled">Ver todo</a></h2></div><div class="hscroll">${soon.slice(0, 10).map(showCard).join('')}</div>`;
          if (cat) {
            const items = await api('GET', `/api/listings?category=${encodeURIComponent(cat)}`);
            if (items.length) html += `<div class="section"><h2>Comprar ahora</h2></div><div class="pgrid">${items.slice(0, 20).map(productCard).join('')}</div>`;
          }
        }
        if (!alive) return;
        feed.innerHTML = html;
        startHero(feed);
        $$('[data-k="scheduled"]', feed).forEach((a) => { a.onclick = (e) => { e.preventDefault(); $('#tabs [data-k="scheduled"]').click(); }; });
      } catch (e) { if (alive) feed.innerHTML = `<div class="section">${empty(e.message)}</div>`; }
    }
    load();
    const t = setInterval(() => { if (homeTab === 'live' || homeTab.startsWith('cat:')) load(); }, 15000);
    return () => { alive = false; clearInterval(t); };
  }

  async function pageExplore() {
    const cats = state.config.categories;
    const [live, ending] = await Promise.all([api('GET', '/api/shows?status=live'), api('GET', '/api/auctions/ending?limit=12').catch(() => [])]);
    const counts = {};
    live.forEach((s) => { counts[s.category] = (counts[s.category] || 0) + 1; });
    view.innerHTML = `<div class="topbar"><div class="top-row"><form class="search" id="sf">${I.search}<input name="q" placeholder="Buscar tiendas, shows, artículos" enterkeyhint="search"></form></div><div style="height:12px"></div></div>
      ${timedRail(ending)}
      <div id="recent-rail"></div>
      <div class="section"><h2>Categorías</h2></div>
      <div class="cat-grid">${cats.map((c) => {
        const [a, b, e] = catStyle(c);
        return `<a class="cat" href="#/c/${encodeURIComponent(c)}" style="background:linear-gradient(135deg,${a},${b})"><span class="e">${e}</span><span>${esc(c)}<br><small>${counts[c] ? `${counts[c]} en vivo` : 'Ver artículos'}</small></span></a>`;
      }).join('')}</div>
      ${state.me && state.me.isSeller ? '' : `<div class="section"><a class="sell-banner" href="#/vender"><span class="sb-e">🎙️</span><span class="grow"><b>¿Vendes coleccionables?</b><span class="small block">Haz tus lives aquí: cobro automático y ${(state.config.commissionRate * 100).toLocaleString('es-MX', { maximumFractionDigits: 1 })}% de comisión</span></span>${I.chev}</a></div>`}`;
    bindSearch($('#sf'));
    const ids = recent.get();
    if (ids.length) {
      api('GET', `/api/listings?ids=${ids.join(',')}`).then((list) => {
        const box = $('#recent-rail');
        if (!box || !list.length) return;
        box.innerHTML = `<div class="section"><h2>Vistos recientemente <button class="link-btn small" id="rc-clear">Borrar</button></h2></div><div class="hscroll trail">${list.map(productCard).join('')}</div>`;
        $('#rc-clear').onclick = () => { recent.clear(); box.innerHTML = ''; };
      }).catch(() => {});
    }
    return tickEnds();
  }

  async function pageCategory({ params }) {
    const cat = params[0];
    const [shows, items, ending] = await Promise.all([
      api('GET', `/api/shows?status=active&category=${encodeURIComponent(cat)}`),
      api('GET', `/api/listings?category=${encodeURIComponent(cat)}`),
      api('GET', `/api/auctions/ending?category=${encodeURIComponent(cat)}`).catch(() => []),
    ]);
    view.innerHTML = `${pageHead(cat)}
      <div class="section"><h2>Transmisiones</h2></div>
      ${shows.length ? `<div class="grid">${shows.map(showCard).join('')}</div>` : `<div class="section">${empty('Sin transmisiones en esta categoría', I.live)}</div>`}
      ${timedRail(ending, '⏳ En subasta')}
      <div class="section"><h2>Comprar ahora</h2></div>
      ${items.length ? `<div class="pgrid">${items.map(productCard).join('')}</div>` : `<div class="section">${empty('Sin artículos todavía')}</div>`}`;
    bindBack();
    return tickEnds();
  }

  async function pageSearch({ query }) {
    const q = query.get('q') || '';
    view.innerHTML = `<div class="pagehead"><button class="icon-btn" data-back aria-label="Atrás">${I.back}</button><form class="search" id="sf" role="search">${I.search}<input name="q" value="${esc(q)}" placeholder="Buscar" enterkeyhint="search"></form></div><div id="res"><div class="spinner"></div></div>`;
    bindBack();
    bindSearch($('#sf'));
    if (q) searches.add(q);

    const r = await api('GET', `/api/search?q=${encodeURIComponent(q)}`);
    $('#res').innerHTML = `${q.length >= 2 ? `<div class="section" style="padding-bottom:0"><button class="btn ghost block save-search" id="svs">🔔 Guardar búsqueda "${esc(q)}" y avisarme de nuevos artículos</button></div>` : ''}
      ${r.users.length ? `<div class="section"><h2>Tiendas</h2><div class="list">${r.users.map((u) => `<a class="item" href="#/u/${esc(u.username)}">${avatar(u, 'md')}<div class="grow"><div class="t">${esc(u.displayName)}</div><div class="small muted">@${esc(u.username)}</div></div>${I.chev}</a>`).join('')}</div></div>` : ''}
      ${r.shows.length ? `<div class="section"><h2>Transmisiones</h2></div><div class="grid">${r.shows.map(showCard).join('')}</div>` : ''}
      ${r.listings.length ? `<div class="section" style="padding-bottom:4px"><h2>Artículos <span class="muted small" id="lcount">${r.listings.length}</span></h2>
        <div class="filters"><div class="chips" id="sort">${[['rel', 'Relevantes'], ['low', 'Menor precio'], ['high', 'Mayor precio'], ['new', 'Más nuevos']].map(([k, l], i) => `<button class="chip ${i ? '' : 'on'}" data-s="${k}">${l}</button>`).join('')}</div>
        ${new Set(r.listings.map((l) => l.condition)).size > 1 ? `<div class="chips" id="cond"><button class="chip on" data-c="">Todo</button>${[...new Set(r.listings.map((l) => l.condition))].map((c) => `<button class="chip" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
        <label class="price-max"><span>Hasta</span><input type="range" id="pmax" min="0" max="${Math.max(...r.listings.map((l) => l.price))}" step="100" value="${Math.max(...r.listings.map((l) => l.price))}"><b id="pmaxv">${money(Math.max(...r.listings.map((l) => l.price)))}</b></label></div></div>
        <div class="pgrid" id="lgrid">${r.listings.map(productCard).join('')}</div>` : ''}
      ${!r.users.length && !r.shows.length && !r.listings.length ? `<div class="section">${empty(`Sin resultados para "${q}"`, I.search)}</div>` : ''}`;
    if (r.listings.length) {
      const f = { sort: 'rel', cond: '', max: Infinity };
      const apply = () => {
        let list = r.listings.filter((l) => (!f.cond || l.condition === f.cond) && l.price <= f.max);
        if (f.sort === 'low') list = [...list].sort((a, b) => a.price - b.price);
        else if (f.sort === 'high') list = [...list].sort((a, b) => b.price - a.price);
        else if (f.sort === 'new') list = [...list].sort((a, b) => b.createdAt - a.createdAt);
        $('#lgrid').innerHTML = list.length ? list.map(productCard).join('') : `<div style="grid-column:1/-1">${empty('Nada con esos filtros', I.search)}</div>`;
        $('#lcount').textContent = list.length === r.listings.length ? r.listings.length : `${list.length} de ${r.listings.length}`;
      };
      $('#sort').onclick = (e) => { const b = e.target.closest('[data-s]'); if (!b) return; f.sort = b.dataset.s; $$('#sort .chip').forEach((x) => x.classList.toggle('on', x === b)); apply(); };
      const cond = $('#cond');
      if (cond) cond.onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; f.cond = b.dataset.c; $$('#cond .chip').forEach((x) => x.classList.toggle('on', x === b)); apply(); };
      $('#pmax').oninput = (e) => { const v = Number(e.target.value); f.max = v; $('#pmaxv').textContent = money(v); apply(); };
    }
    const sv = $('#svs');
    if (sv) sv.onclick = async () => {
      if (!requireLogin()) return;
      try { await api('POST', '/api/saved-searches', { q }); sv.disabled = true; sv.textContent = `✅ Te avisaremos cuando publiquen "${q}"`; } catch (e) { fail(e); }
    };
  }

  // ─────────── Transmisión en vivo ───────────
  async function pageShow({ params, query }) {
    const showId = Number(params[0]);
    let data = await api('GET', `/api/shows/${showId}`);
    document.body.classList.add('immersive');
    const isOwner = data.isOwner;
    let show = data.show;
    let auction = data.auction;
    let myAuto = data.myAutoBid || null;
    let shownPrice = auction ? auction.currentBid ?? auction.startBid : null;
    let lastTick = 0;
    let giveaways = data.giveaways;
    let listings = data.listings;
    let flashSale = data.flash;
    let flashOffset = flashSale ? flashSale.serverNow - Date.now() : 0;

    function floatReaction(emoji) {
      const stage = $('.stage');
      if (!stage || stage.querySelectorAll('.float-r').length > 40) return;
      const el = document.createElement('span');
      el.className = 'float-r';
      el.textContent = emoji;
      el.style.setProperty('--dx', `${(Math.random() - 0.5) * 70}px`);
      el.style.setProperty('--s', String(0.9 + Math.random() * 0.7));
      el.style.animationDuration = `${2.2 + Math.random()}s`;
      stage.append(el);
      setTimeout(() => el.remove(), 3500);
    }

    function soldOverlay(a) {
      const stage = $('.stage');
      if (!stage) return;
      const el = document.createElement('div');
      el.className = 'sold-overlay';
      const mine = !!(state.me && a.leader.id === state.me.id);
      el.innerHTML = mine
        ? `<div class="win-rays" aria-hidden="true"></div><div class="sold-card win"><div class="win-trophy">🏆</div><div class="sold-word">¡ES TUYO!</div><div class="sold-price">${esc(money(a.currentBid))}</div><div class="sold-who">Lo verás en tu bolsa 🛍️</div></div>`
        : `<div class="sold-card"><div class="sold-word">¡VENDIDO!</div><div class="sold-price">${esc(money(a.currentBid))}</div><div class="sold-who">@${esc(a.leader.username)}</div></div>`;
      if (mine) el.classList.add('mine');
      stage.append(el);
      confetti(stage);
      if (mine) setTimeout(() => confetti(stage), 450);
      setTimeout(() => el.remove(), mine ? 3600 : 2800);
    }

    function renderFlash(changed) {
      const el = $('#flash');
      if (!el) return;
      const f = flashSale;
      if (!f || f.status !== 'active') {
        if (f && changed) { el.innerHTML = `<div class="flash-bar ended">⚡ Oferta relámpago terminada · ${f.sold} vendida${f.sold === 1 ? '' : 's'}</div>`; setTimeout(() => { if (!flashSale || flashSale.status !== 'active') el.innerHTML = ''; }, 4000); } else if (!f) el.innerHTML = '';
        return;
      }
      const off = Math.round((1 - f.price / f.originalPrice) * 100);
      el.innerHTML = `<div class="flash-bar ${changed ? 'pop' : ''}">
        <div class="flash-tag">${I.bolt}OFERTA RELÁMPAGO</div>
        <div class="row"><div class="thumb">${thumb(f.image)}</div>
          <div class="grow"><div class="ellipsis" style="font-weight:700">${esc(f.title)}</div>
            <div class="row" style="gap:8px"><b class="flash-price">${money(f.price)}</b>${f.originalPrice > f.price ? `<s class="muted small">${money(f.originalPrice)}</s><span class="pill gold-pill">-${off}%</span>` : ''}</div>
            <div class="small muted">Quedan ${f.left} de ${f.quantity} · <b id="fcd"></b></div></div>
          ${isOwner ? '<button class="btn ghost sm" id="fend">Terminar</button>' : `<button class="btn gold" id="fbuy">Comprar</button>`}</div>
        <div class="flash-meter"><i style="width:${Math.round((f.sold / f.quantity) * 100)}%"></i></div></div>`;
      updateFlashTimer();
      const fb2 = $('#fbuy');
      if (fb2) fb2.onclick = async () => {
        if (!requireLogin()) return;
        fb2.disabled = true;
        try {
          await api('POST', `/api/flash/${f.id}/buy`);
          if (navigator.vibrate) navigator.vibrate(30);
          await refreshMe();
          const t = toast('⚡ ¡Lo tienes! Toca aquí para pagar', 'ok', 5000);
          t.style.cursor = 'pointer';
          t.onclick = () => go('#/pedidos');
        } catch (e) { fail(e); fb2.disabled = false; }
      };
      const fe = $('#fend');
      if (fe) fe.onclick = async () => { try { await api('POST', `/api/flash/${f.id}/end`); } catch (e) { fail(e); } };
    }
    function updateFlashTimer() {
      const t = $('#fcd');
      if (!t || !flashSale) return;
      const left = flashSale.endsAt - (Date.now() + flashOffset);
      t.textContent = left > 0 ? `termina en ${countdown(left).replace(/^00:/, '0:')}` : 'terminando…';
      t.classList.toggle('hot', left < 10000);
    }

    let offset = auction ? auction.serverNow - Date.now() : 0;
    const timers = [];
    const offs = [];

    view.innerHTML = `<div class="stage ${isOwner ? 'is-host' : ''}">
      ${show.cover ? `<img class="stage-cover" src="${esc(show.cover)}" alt="">` : `<div class="stage-cover">${poster(show.title, show.category)}</div>`}
      <video id="vid" playsinline autoplay muted hidden></video>
      <div class="stage-shade"></div>
      <div class="vnote" id="vnote" hidden></div>
      <button class="unmute-cta" id="unmute" hidden>${I.mute}<span>Toca para escuchar</span></button>
      <div class="stage-top">
        <button class="icon-btn" data-back aria-label="Salir" style="background:rgba(0,0,0,.4);border-radius:50%">${I.back}</button>
        <div class="host">
          <a href="#/u/${esc(show.seller.username)}">${avatar(show.seller)}</a>
          <a href="#/u/${esc(show.seller.username)}" style="min-width:0"><div class="n">${esc(show.seller.username)}</div>
            <div class="r">${data.sellerStats.rating ? `★ ${data.sellerStats.rating} · ` : ''}${data.sellerStats.sales} ${data.sellerStats.sales === 1 ? 'venta' : 'ventas'} ${(data.sellerBadges || []).map((b) => `<span title="${esc(b.label)}">${b.icon}</span>`).join('')}</div></a>
          ${isOwner ? '' : `<button class="follow-btn ${data.isFollowing ? 'on' : ''}" id="follow">${data.isFollowing ? 'Siguiendo' : 'Seguir'}</button>`}
        </div>
        <div class="grow"></div>
        <div class="viewers" id="viewers"></div>
        ${appMode.fsSupported || !appMode.standalone() ? `<button class="icon-btn fs-btn" id="fsb" data-nofs aria-label="Pantalla completa">${I.expand}</button>` : ''}
      </div>
      <div class="stage-title">${esc(show.title)}</div>
      ${show.status === 'live' ? '<div class="hype" id="hype" title="Emoción del show"><span class="hype-ic">🔥</span><div class="hype-bar"><i></i></div><span class="hype-l"></span></div>' : ''}
      ${isOwner ? '<div class="camctl" id="camctl"></div>' : ''}
      <div id="sched"></div>
      <div class="stage-bottom">
        <div class="chat-row"><div class="chat" id="chat" role="log" aria-live="polite" aria-label="Chat del show"></div><button class="chat-new" id="chat-new" hidden>↓ <span>0</span></button>
        <div class="stage-side">
        <button class="side-btn" id="b-shop"><span class="c">${I.bag}</span>Tienda</button>
        <button class="side-btn" id="b-sold"><span class="c">${I.list}</span>Vendidos</button>
        <button class="side-btn" id="b-top"><span class="c top-c">🏆</span>Top</button>
        ${show.status === 'live' ? `<div class="react-wrap"><div class="react-picker" id="rpick" hidden>${(data.reactions || []).map((r) => `<button data-r="${r}">${r}</button>`).join('')}</div>
          <button class="side-btn" id="b-react"><span class="c react-c">❤️</span>Reaccionar</button></div>` : ''}
        ${isOwner ? '' : `<button class="side-btn" id="b-bag" hidden><span class="c">🛍️<i class="side-count" id="b-bag-n"></i></span>Tu bolsa</button>`}
        ${isOwner ? '' : `<button class="side-btn" id="b-next" hidden><span class="c">📋<i class="side-count" id="b-next-n"></i></span>Próximos</button>`}
        <button class="side-btn" id="b-share"><span class="c">${I.share}</span>Compartir</button>
        ${isOwner ? '' : '<button class="side-btn" id="b-pip" hidden><span class="c">⧉</span>Flotante</button>'}
        ${isOwner ? '' : `<button class="side-btn" id="b-report"><span class="c">${I.flag}</span>Reportar</button>`}
        <button class="side-btn" id="b-sound" hidden><span class="c">${I.mute}</span>Sonido</button>
      </div></div>
        <div id="notes"></div>
        <div id="gws" class="stack" style="gap:8px"></div>
        <div id="flash"></div>
        <div id="auc"></div>
        ${isOwner ? '<button class="hud" id="hud" hidden aria-label="Panel del show"></button><div class="vstats" id="vstats" hidden></div><div class="host-tools" id="tools"></div>' : ''}
        <form class="chatbar" id="chatf">${isOwner ? '<button type="button" class="qr-btn" id="qr" aria-label="Mensajes rápidos" aria-expanded="false">⚡</button><div class="quick-pop" id="qpop" hidden></div>' : ''}<input name="body" maxlength="300" placeholder="Di algo…" autocomplete="off" enterkeyhint="send"><button class="btn primary" aria-label="Enviar">Enviar</button></form>
      </div>
    </div>`;
    bindBack();
    const fsOff = appMode.stageButton($('#fsb'));
    offs.push(() => {
      if (fsOff) fsOff();
      // La pantalla completa que se pidió solo para el show termina al salir de él (salvo que esté activada en Cuenta).
      if (appMode.fsEl() && !appMode.prefFs() && !appMode.standalone()) appMode.exitFs();
    });
    const vid = $('#vid');

    // Chat
    const chatEl = $('#chat');
    // Si el espectador subió a leer, no lo bajamos a la fuerza: aparece "↓ N nuevos".
    const chatNew = $('#chat-new');
    let unread = 0;
    const nearBottom = () => chatEl.scrollHeight - chatEl.scrollTop - chatEl.clientHeight < 48;
    const toBottom = () => { chatEl.scrollTop = chatEl.scrollHeight; unread = 0; chatNew.hidden = true; };
    chatNew.onclick = toBottom;
    chatEl.addEventListener('scroll', () => { if (unread && nearBottom()) { unread = 0; chatNew.hidden = true; } }, { passive: true });
    const mods = new Set(data.mods || []);
    let canMod = !!data.canModerate;
    const addChat = (m, stick = nearBottom()) => {
      const div = document.createElement('div');
      if (m.id) div.dataset.mid = m.id;
      const host = m.user && m.user.id === show.seller.id;
      const mod = m.user && !host && mods.has(m.user.id);
      const mention = m.user && state.me && m.user.id !== state.me.id && String(m.body || '').toLowerCase().includes(`@${state.me.username.toLowerCase()}`);
      div.className = `m ${m.kind === 'system' ? 'sys' : ''}${host ? ' host' : ''}${mention ? ' mention' : ''}`;
      div.innerHTML = m.user ? `${avatar(m.user, 'sm')}<div><b data-u="${m.user.id}" data-n="${esc(m.user.username)}" style="cursor:pointer">${esc(m.user.username)}</b>${host ? '<span class="host-tag">Vendedor</span>' : mod ? '<span class="host-tag mod-tag">🛡️ Mod</span>' : ''}${esc(m.body)}</div>` : `<div>${esc(m.body)}</div>`;
      chatEl.append(div);
      while (chatEl.children.length > 120) chatEl.firstChild.remove();
      if (stick || (state.me && m.user && m.user.id === state.me.id)) toBottom();
      else { unread++; chatNew.hidden = false; chatNew.querySelector('span').textContent = unread > 99 ? '99+ nuevos' : pl(unread, 'nuevo', 'nuevos'); }
      if (mention && navigator.vibrate) navigator.vibrate(15);
    };
    data.chat.forEach((m) => addChat(m, true));
    chatEl.addEventListener('click', (ev) => {
      const line = ev.target.closest('.m');
      const b = ev.target.closest('[data-u]') || (canMod && line && line.querySelector('[data-u]'));
      if (!b || !state.me || Number(b.dataset.u) === state.me.id) return;
      const uid = Number(b.dataset.u);
      if (canMod && uid !== show.seller.id) modSheet(uid, b.dataset.n, line && Number(line.dataset.mid));
      else userSheet(uid, b.dataset.n, isOwner);
    });
    // Moderación: el vendedor, sus moderadores y el equipo borran mensajes y silencian.
    function modSheet(uid, username, mid) {
      const isMod = mods.has(uid);
      const s = sheet(`<h3>@${esc(username)}${isMod ? ' <span class="pill">🛡️ Mod</span>' : ''}</h3><div class="list">
        <a class="item" href="#/u/${esc(username)}">${I.home}<span class="grow">Ver perfil</span>${I.chev}</a>
        ${mid ? '<button class="item btn-item" data-m="del">🗑<span class="grow"><b>Borrar este mensaje</b></span></button>' : ''}
        ${isMod && !isOwner ? '' : `<button class="item btn-item" data-m="t5">🔇<span class="grow"><b>Silenciar 5 min</b><span class="small muted block">No podrá escribir en el chat; sí puede pujar y comprar</span></span></button>
        <button class="item btn-item" data-m="t15">🧹<span class="grow"><b>Silenciar 15 min y borrar sus mensajes</b><span class="small muted block">Para spam o insultos</span></span></button>`}
        ${isOwner ? `<button class="item btn-item" data-m="mod">🛡️<span class="grow"><b>${isMod ? 'Quitar como moderador' : 'Hacer moderador'}</b><span class="small muted block">${isMod ? 'Ya no podrá borrar ni silenciar' : 'Te ayuda a cuidar el chat de tus shows'}</span></span></button>
        <button class="item btn-item danger" data-m="ban">⛔<span class="grow"><b>Bloquear de mis transmisiones</b></span></button>` : ''}
        <button class="item btn-item" data-m="rep">${I.flag}<span class="grow">Reportar usuario</span></button></div>`);
      s.el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-m]');
        if (!b) return;
        const a = b.dataset.m;
        try {
          if (a === 'del') { await api('DELETE', `/api/shows/${showId}/chat/${mid}`); toast('🗑 Mensaje borrado', 'ok'); }
          else if (a === 't5' || a === 't15') {
            const r = await api('POST', `/api/shows/${showId}/timeout`, { userId: uid, minutes: a === 't5' ? 5 : 15, purge: a === 't15' });
            toast(`🔇 @${username} silenciado ${a === 't5' ? 5 : 15} min${r.deleted ? ` · ${pl(r.deleted, 'mensaje borrado', 'mensajes borrados')}` : ''}`, 'ok');
          } else if (a === 'mod') {
            const r = await api('POST', '/api/seller/mods', { userId: uid, on: !isMod });
            toast(isMod ? `@${username} ya no es moderador` : `🛡️ @${username} ahora es moderador (${r.mods.length}/5)`, 'ok');
          } else if (a === 'ban') {
            if (!(await confirmSheet(`¿Bloquear a @${username}?`, 'No podrá comentar, pujar ni comprar en tus shows.', 'Bloquear', 'live'))) return;
            await api('POST', '/api/seller/bans', { userId: uid, on: true }); toast(`@${username} ya no podrá comentar, pujar ni comprar en tus shows`, 'ok');
          } else if (a === 'rep') { s.close(); reportSheet('user', uid, `a @${username}`); return; }
          s.close();
        } catch (err) { fail(err); }
      });
    }
    function removeChat(ids) {
      for (const id of ids || []) { const el = chatEl.querySelector(`[data-mid="${Number(id)}"]`); if (el) { el.classList.add('m-gone'); setTimeout(() => el.remove(), 260); } }
    }
    function setMods(list) {
      const before = canMod;
      mods.clear(); (list || []).forEach((id) => mods.add(id));
      canMod = isOwner || !!(state.me && (state.me.staff || mods.has(state.me.id)));
      $$('.m', chatEl).forEach((el) => {
        const u = el.querySelector('[data-u]');
        if (!u || Number(u.dataset.u) === show.seller.id) return;
        const tag = el.querySelector('.mod-tag');
        if (mods.has(Number(u.dataset.u)) && !tag) u.insertAdjacentHTML('afterend', '<span class="host-tag mod-tag">🛡️ Mod</span>');
        else if (!mods.has(Number(u.dataset.u)) && tag) tag.remove();
      });
      if (!isOwner && before !== canMod && state.me && !state.me.staff) toast(canMod ? '🛡️ Ahora moderas este chat: toca un mensaje para borrarlo o silenciar' : 'Ya no moderas este chat', 'ok', 4500);
    }

    // "Tu bolsa": lo que este comprador ganó o compró en el show.
    let bag = null;
    async function loadBag() {
      const bb = $('#b-bag');
      if (!bb || !state.me) return;
      try { bag = await api('GET', `/api/shows/${showId}/bag`); } catch { return; }
      bb.hidden = !bag.count;
      const n = $('#b-bag-n'); const prev = n.textContent;
      n.textContent = bag.count ? String(bag.count) : '';
      if (prev && prev !== n.textContent) { bb.classList.remove('pop'); void bb.offsetWidth; bb.classList.add('pop'); }
    }
    function bagSheet() {
      if (!bag) return;
      const pct = bag.freeShipMin ? Math.min(100, Math.round((bag.subtotal / bag.freeShipMin) * 100)) : 0;
      const ST = { pending_payment: ['Por pagar', 'warn'], paid: ['Pagado', 'ok'], shipped: ['Enviado', 'ok'], delivered: ['Entregado', 'ok'] };
      const s = sheet(`<h3>🛍️ Tu bolsa en este show</h3>
        <div class="list">${bag.items.map((o) => `<div class="item"><div class="thumb">${thumb(o.image)}</div><div class="grow" style="min-width:0"><div class="t ellipsis">${esc(o.title)}${o.quantity > 1 ? ` ×${o.quantity}` : ''}</div>
          <div class="small"><span class="bag-st ${(ST[o.status] || ['', ''])[1]}">${(ST[o.status] || [o.status])[0]}</span> · ${SOURCE[o.source] || ''}</div></div><b>${o.source === 'giveaway' ? 'Gratis' : money(o.price * o.quantity)}</b></div>`).join('')}</div>
        <div class="bag-sum">
          <div class="row"><span class="grow muted">Artículos</span><span>${money(bag.subtotal)}</span></div>
          <div class="row"><span class="grow muted">Envío${bag.shippingCovered ? ' (ya pagado en este show)' : ''}</span><span>${bag.shipping ? money(bag.shipping) : '<b class="ok-t">Gratis</b>'}</span></div>
          ${bag.toFreeShip > 0 ? `<div class="bag-free"><div class="small">Te faltan <b>${money(bag.toFreeShip)}</b> para el <b>envío gratis</b> 🚚</div><div class="bag-bar"><i style="width:${pct}%"></i></div></div>` : ''}
          ${bag.freeShipMin && !bag.toFreeShip && !bag.shippingCovered ? '<div class="small ok-t">🎉 Tienes envío gratis en este show</div>' : ''}
          <p class="small muted" style="margin:8px 0 0">Todo lo que ganes en este show viaja junto: pagas un solo envío.</p>
        </div>
        ${bag.pending ? `<button class="btn primary block" id="bag-pay">Pagar ${pl(bag.pending, 'pedido', 'pedidos')} · ${money(bag.pendingTotal)}</button>` : '<p class="small muted center">✅ Todo pagado. ¡Gracias!</p>'}`);
      const pay = $('#bag-pay', s.el);
      if (pay) pay.onclick = () => { s.close(); go('#/pedidos'); };
    }
    const bbt = $('#b-bag');
    if (bbt) bbt.onclick = async () => { await loadBag(); bagSheet(); };
    loadBag();
    const rb = $('#b-report');
    if (rb) rb.onclick = () => reportSheet('show', showId, 'esta transmisión');
    $('#chatf').onsubmit = async (e) => {
      e.preventDefault();
      if (!requireLogin()) return;
      const input = e.target.body;
      const body = input.value.trim();
      if (!body) return;
      if (slowUntil > Date.now()) return;
      input.value = '';
      try {
        const r = await api('POST', `/api/shows/${showId}/chat`, { body });
        if (r && r.masked) toast('🔒 Ocultamos datos de contacto: paga siempre dentro de Remate Live para tener compra protegida.', 'err', 5000);
        if (show.slowMode && !isOwner) slowWait(show.slowMode);
      } catch (err) {
        input.value = body;
        if (err.code === 'slow_mode' && err.data && err.data.wait) return slowWait(err.data.wait);
        fail(err);
      }
    };
    // Modo lento: el campo muestra la regla y una cuenta regresiva tras escribir.
    let slowUntil = 0; let slowTimer = null;
    function chatbarHint() {
      const input = $('#chatf input');
      if (!input) return;
      const left = Math.ceil((slowUntil - Date.now()) / 1000);
      $('#chatf').classList.toggle('waiting', left > 0);
      input.placeholder = left > 0 ? `🐢 Puedes escribir en ${left} s` : show.slowMode && !isOwner ? `🐢 Modo lento · 1 mensaje cada ${show.slowMode} s` : 'Di algo…';
    }
    function slowWait(sec) {
      slowUntil = Date.now() + sec * 1000;
      clearInterval(slowTimer);
      chatbarHint();
      slowTimer = setInterval(() => { chatbarHint(); if (Date.now() >= slowUntil) clearInterval(slowTimer); }, 500);
    }
    chatbarHint();

    // Seguir
    const fb = $('#follow');
    if (fb) fb.onclick = async () => {
      if (!requireLogin()) return;
      const on = !fb.classList.contains('on');
      try {
        await api(on ? 'POST' : 'DELETE', `/api/users/${show.seller.id}/follow`);
        fb.classList.toggle('on', on);
        fb.textContent = on ? 'Siguiendo' : 'Seguir';
      } catch (e) { fail(e); }
    };

    $('#b-share').onclick = () => shareLink(`/s/${showId}`, show.title, show.status === 'live' ? '¡Estoy en vivo en Remate Live! Entra y puja 🔥' : 'Mira este show en Remate Live');
    $('#b-shop').onclick = () => openShop();
    $('#b-top').onclick = async () => {
      const top = await api('GET', `/api/shows/${showId}/top`);
      const medal = ['🥇', '🥈', '🥉'];
      sheet(`<h3>🏆 Top del show</h3><p class="small muted" style="margin-top:0">Quienes más han comprado en esta transmisión.</p>
        ${top.length ? `<div class="list top-list">${top.map((r, i) => `<a class="item ${i < 3 ? 'podium' : ''}" href="#/u/${esc(r.user.username)}"><span class="medal">${medal[i] || i + 1}</span>${avatar(r.user, 'sm')}<span class="grow"><b>@${esc(r.user.username)}</b><span class="small muted block">${r.items} artículo${r.items === 1 ? '' : 's'}</span></span><b>${money(r.spent)}</b></a>`).join('')}</div>` : empty('Aún nadie compra. ¡Sé el primero! 🔥')}`);
    };

    // Medidor de emoción: pujas, compras, reacciones y chat de los últimos ~30 s
    let heat = 0;
    const bump = (n) => { heat = Math.min(100, heat + n); };
    const paintHype = () => {
      const h = $('#hype');
      if (!h) return;
      heat = Math.max(0, heat * 0.93 - 0.3);
      $('.hype-bar i', h).style.width = `${Math.round(heat)}%`;
      const lvl = heat > 70 ? 3 : heat > 40 ? 2 : heat > 12 ? 1 : 0;
      h.dataset.lvl = lvl;
      $('.hype-l', h).textContent = ['', 'Se calienta', '¡Está prendido!', '¡EN LLAMAS!'][lvl];
    };
    timers.push(setInterval(paintHype, 1000));
    // Próximos artículos del show (lo que el vendedor tiene en cola) con "Me interesa".
    let upcoming = [];
    async function loadUpcoming() {
      if (isOwner || show.status === 'ended') return;
      try { upcoming = (await api('GET', `/api/shows/${showId}/upcoming`)).items; } catch { return; }
      const b = $('#b-next');
      if (!b) return;
      b.hidden = !upcoming.length;
      $('#b-next-n').textContent = upcoming.length ? String(upcoming.length) : '';
    }
    let upTimer = null;
    const upcomingSoon = () => { clearTimeout(upTimer); upTimer = setTimeout(loadUpcoming, 1500); };
    function upcomingSheet() {
      const s = sheet(`<h3>📋 Próximos en este show</h3><p class="small muted" style="margin-top:0">Marca <b>Me interesa</b> y te avisamos cuando salga a subasta, aunque no estés viendo.</p><div class="list" id="up-list"></div>`);
      const paint = () => {
        $('#up-list', s.el).innerHTML = upcoming.map((l, i) => `<div class="item up-item"><span class="q-pos">${i + 1}</span><div class="thumb">${thumb(l.image, l.category)}</div>
          <div class="grow" style="min-width:0"><div class="t ellipsis">${esc(l.title)}</div><div class="small muted">Desde ${money(l.startBid)} · ${esc(l.condition || '')}${l.interested ? ` · ❤️ ${l.interested}` : ''}</div></div>
          <button class="btn sm ${l.mine ? 'ghost on-int' : 'primary'}" data-int="${l.id}">${l.mine ? '✓ Te avisamos' : 'Me interesa'}</button></div>`).join('') || empty('El vendedor aún no anuncia qué sigue');
      };
      $('#up-list', s.el).onclick = async (e) => {
        const b = e.target.closest('[data-int]');
        if (!b || !requireLogin()) return;
        const l = upcoming.find((x) => x.id === Number(b.dataset.int));
        if (!l) return;
        b.disabled = true;
        try {
          const r = await api('POST', `/api/listings/${l.id}/favorite`, { on: !l.mine });
          l.mine = r.favorited; l.interested = r.favorites;
          if (l.mine) toast('🔔 Te avisamos cuando salga a subasta', 'ok');
        } catch (err) { fail(err); }
        paint();
      };
      paint();
    }
    const bn = $('#b-next');
    if (bn) bn.onclick = async () => { await loadUpcoming(); upcomingSheet(); };
    loadUpcoming();

    $('#b-sold').onclick = async () => {
      const d = await api('GET', `/api/shows/${showId}`);
      sheet(`<h3>Vendidos en este show</h3>${d.sold.length ? `<div class="list">${d.sold.map((o) => `<div class="item"><div class="grow"><div class="t">${esc(o.title)}</div><div class="small muted">@${esc(o.username)} · ${SOURCE[o.source]}</div></div><b>${o.source === 'giveaway' ? 'Gratis' : money(o.price)}</b></div>`).join('')}</div>` : empty('Aún no hay ventas')}`);
    };

    function setViewers(n) {
      $('#viewers').innerHTML = show.status === 'live' ? `<i class="live-dot"></i><span class="vl">EN VIVO · </span><span class="ve" aria-hidden="true">👁 </span>${n}` : show.status === 'scheduled' ? 'PRÓXIMAMENTE' : 'FINALIZADO';
    }
    setViewers(show.viewers);

    // Panel de show programado / terminado
    function renderSched() {
      const el = $('#sched');
      if (show.status === 'live') { el.innerHTML = ''; return; }
      if (show.status === 'ended') {
        el.innerHTML = `<div class="sched-panel"><h2>Esta transmisión terminó</h2><p class="muted">Sigue a @${esc(show.seller.username)} para no perderte la próxima.</p><a class="btn light" href="#/u/${esc(show.seller.username)}">Ver tienda</a></div>`;
        return;
      }
      el.innerHTML = `<div class="sched-panel"><div class="muted">Empieza</div><div class="count" id="cd"></div><div class="muted" style="margin-bottom:16px">${esc(fmtDate(show.scheduledAt))}</div>
        ${isOwner ? '<button class="btn live" id="go-live">🔴 Iniciar transmisión</button>'
          : `<div class="row" style="gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn ${data.reminded ? 'ghost' : 'light'}" id="remind">${data.reminded ? '✓ Te avisaremos' : '🔔 Recordarme'}</button>
            <a class="btn ghost" id="ics" href="/api/shows/${showId}/calendar.ics" download>📅 A mi calendario</a></div>`}
        ${show.description ? `<p class="muted small" style="margin-top:16px">${esc(show.description)}</p>` : ''}</div>`;
      const tick = () => { const cd = $('#cd'); if (cd) cd.textContent = show.scheduledAt > Date.now() ? countdown(show.scheduledAt - Date.now()) : 'En breve'; };
      tick();
      const r = $('#remind');
      if (r) r.onclick = async () => {
        if (!requireLogin()) return;
        try { const x = await api('POST', `/api/shows/${showId}/remind`, { on: !data.reminded }); data.reminded = x.reminded; renderSched(); } catch (e) { fail(e); }
      };
      const g = $('#go-live');
      if (g) g.onclick = async () => { try { show = await api('POST', `/api/shows/${showId}/start`); afterStatus(); } catch (e) { fail(e); } };
    }
    timers.push(setInterval(() => { const cd = $('#cd'); if (cd && show.status === 'scheduled') cd.textContent = show.scheduledAt > Date.now() ? countdown(show.scheduledAt - Date.now()) : 'En breve'; }, 1000));

    function afterStatus() {
      $('.stage').classList.toggle('idle', show.status !== 'live');
      if (isOwner && show.status !== 'scheduled') hudSoon();
      setViewers(show.viewers || 0);
      renderSched();
      renderTools();
      $('#chatf').hidden = show.status !== 'live';
      if (show.status === 'ended') stopCamera();
    }

    // Subasta
    let aucKey = '';
    function renderAuction(flash) {
      const el = $('#auc');
      if (!el) return;
      if (!auction || (auction.status !== 'running' && Date.now() + offset - auction.endsAt > 12000)) { el.innerHTML = ''; aucKey = ''; return; }
      const running = auction.status === 'running';
      const me = state.me;
      const leading = me && auction.leader && auction.leader.id === me.id;
      // Si solo cambió el precio (lo normal en un live movido), se actualizan los textos sin
      // reconstruir el panel: así el botón "Pujar" no se reemplaza bajo el dedo del comprador.
      const autoState = myAuto ? `${myAuto.max}:${!!(leading || myAuto.max >= auction.minNext)}` : '';
      const key = [auction.id, auction.status, !!leading, isOwner, autoState, auction.suddenDeath, auction.buyNow || '', auction.hasReserve ? auction.reserveMet : ''].join('|');
      const box = $('.auction', el);
      if (key === aucKey && box) {
        const lead = $('.lead', box);
        if (lead) lead.textContent = `${auction.leader ? (leading ? (running ? 'Vas ganando' : '¡Ganaste!') : `@${auction.leader.username}`) : 'Puja inicial'} · ${auction.bidCount} puja${auction.bidCount === 1 ? '' : 's'}`;
        const bb = $('#bid', box);
        if (bb) bb.textContent = `Pujar ${money(auction.minNext)}`;
        if (flash) { box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash'); }
        const target = auction.currentBid ?? auction.startBid;
        const pr = $('#aprice', box);
        if (pr && shownPrice !== target) { if (flash) { pr.classList.remove('bump'); void pr.offsetWidth; pr.classList.add('bump'); } rollMoney(pr, shownPrice, target); shownPrice = target; }
        updateTimer();
        return;
      }
      aucKey = key;
      let action = '';
      if (running && !isOwner) {
        action = leading
          ? '<div class="bidrow"><button class="btn block" disabled>✓ Vas ganando</button></div>'
          : `<div class="bidrow"><button class="btn ghost" id="bid-custom" style="flex:0 0 auto">Otro monto</button><button class="btn primary block" id="bid">Pujar ${money(auction.minNext)}</button></div>`;
        const autoAlive = myAuto && (leading || myAuto.max >= auction.minNext);
        action += myAuto
          ? `<div class="auto-row ${autoAlive ? 'on' : 'off'}"><span class="grow">⚡ ${autoAlive ? `Automática hasta <b>${money(myAuto.max)}</b>` : `Tu máximo de ${money(myAuto.max)} fue superado`}</span><button class="btn ghost sm" id="auto-edit">${autoAlive ? 'Cambiar' : 'Subir'}</button>${autoAlive ? '<button class="btn ghost sm" id="auto-off">Quitar</button>' : ''}</div>`
          : '<button class="auto-btn" id="auto-edit">⚡ Puja automática <span>pujamos por ti hasta tu máximo</span></button>';
      } else if (running && isOwner) {
        action = `<div class="bidrow"><button class="btn ghost block" id="end-auc">Cerrar ahora</button></div>`;
      }
      const result = !running
        ? `<div class="result">${auction.status === 'sold' ? `🏆 Vendido a @${esc(auction.leader.username)} por ${money(auction.currentBid)}` : 'Sin pujas — no vendido'}</div>` : '';
      el.innerHTML = `<div class="auction ${flash ? 'flash' : ''}">
        <div class="hd"><div class="thumb">${thumb(auction.image)}</div>
          <div class="grow"><div class="ellipsis" style="font-weight:700">${esc(auction.title)}</div>
            <div class="row"><span class="price ${flash ? 'bump' : ''}" id="aprice">${money(shownPrice ?? auction.currentBid ?? auction.startBid)}</span>
            <span class="lead ${leading ? 'me' : ''}">${auction.leader ? (leading ? (running ? 'Vas ganando' : '¡Ganaste!') : `@${esc(auction.leader.username)}`) : 'Puja inicial'} · ${auction.bidCount} puja${auction.bidCount === 1 ? '' : 's'}</span></div>
          </div>
          <button class="sfx-btn" id="sfx" aria-label="Sonidos">${sfx.enabled() ? '🔊' : '🔇'}</button>
          ${running ? `<div class="ring" id="aring"><svg viewBox="0 0 48 48" aria-hidden="true"><circle class="bg" cx="24" cy="24" r="21"/><circle class="fg" id="aarc" cx="24" cy="24" r="21"/></svg><span id="atimer"></span></div>` : ''}
        </div>
        ${auction.suddenDeath && running ? '<div class="small" style="color:var(--gold);margin-top:6px">⚡ Muerte súbita: el tiempo no se extiende</div>' : ''}
        ${action}${result}</div>`;
      updateTimer();
      const target = auction.currentBid ?? auction.startBid;
      if (shownPrice !== target) { rollMoney($('#aprice'), shownPrice, target); shownPrice = target; }
      $('#sfx').onclick = () => { $('#sfx').textContent = sfx.toggle() ? '🔊' : '🔇'; };
      const ae = $('#auto-edit');
      if (ae) ae.onclick = () => autoSheet();
      const ao = $('#auto-off');
      if (ao) ao.onclick = async () => { try { await api('DELETE', `/api/auctions/${auction.id}/auto`); myAuto = null; renderAuction(); toast('Puja automática quitada'); } catch (e) { fail(e); } };
      const b = $('#bid');
      if (b) b.onclick = () => placeBid(auction.minNext);
      const bc = $('#bid-custom');
      if (bc) bc.onclick = () => {
        const s = sheet(`<h3>Puja personalizada</h3><p class="muted small">Mínimo ${money(auction.minNext)}</p>
          <form class="stack" id="cb"><div class="money-in"><input class="in" name="a" inputmode="decimal" value="${esc(centsToInput(auction.minNext))}"></div><button class="btn primary block">Pujar</button></form>`);
        $('#cb', s.el).onsubmit = (e) => { e.preventDefault(); s.close(); placeBid(toCents(e.target.a.value)); };
      };
      const ea = $('#end-auc');
      if (ea) ea.onclick = async () => { try { await api('POST', `/api/auctions/${auction.id}/finish`); } catch (e) { fail(e); } };
    }
    function updateTimer() {
      const t = $('#atimer');
      if (!t || !auction) { const f = $('#fcount'); if (f) f.remove(); return; }
      const left = auction.endsAt - (Date.now() + offset);
      t.textContent = left > 0 ? countdown(left).replace(/^00:/, '0:') : '0:00';
      const total = Math.max(auction.duration * 1000, left, 1);
      const arc = $('#aarc');
      if (arc) arc.style.strokeDashoffset = String(132 * (1 - Math.max(0, left) / total));
      const ring = $('#aring');
      if (ring) ring.classList.toggle('hot', left < 5500);
      // Últimos 3 segundos: número gigante y tic
      const stage = $('.stage');
      let fc = $('#fcount');
      if (auction.status === 'running' && left > 0 && left <= 3000 && stage) {
        const n = Math.ceil(left / 1000);
        if (!fc) { fc = document.createElement('div'); fc.id = 'fcount'; fc.className = 'final-count'; stage.append(fc); }
        if (fc.textContent !== String(n)) { fc.textContent = String(n); fc.classList.remove('pulse'); void fc.offsetWidth; fc.classList.add('pulse'); if (n !== lastTick) { lastTick = n; sfx.tick(); } }
      } else if (fc) { fc.remove(); lastTick = 0; }
    }
    timers.push(setInterval(() => {
      updateTimer();
      if (auction && auction.status !== 'running' && $('#auc').innerHTML && Date.now() + offset - auction.endsAt > 12000) renderAuction();
    }, 200));
    function autoSheet() {
      if (!requireLogin()) return;
      const base = auction.minNext;
      const sug = [1.5, 2, 3].map((k) => Math.ceil((base * k) / 5000) * 5000);
      const s = sheet(`<h3>⚡ Puja automática</h3>
        <p class="small muted" style="margin-top:0">Dinos lo máximo que pagarías por <b>${esc(auction.title)}</b>. Pujamos por ti con el mínimo necesario cada vez que alguien te supere, <b>sin pasar de tu máximo</b>. Nadie ve tu máximo.</p>
        <div class="chips" style="padding:0;margin-bottom:10px">${sug.map((v) => `<button type="button" class="chip" data-v="${v}">${money(v)}</button>`).join('')}</div>
        <form class="stack" id="af2"><div class="money-in"><input class="in" name="a" inputmode="decimal" value="${esc(centsToInput(myAuto ? myAuto.max : sug[0]))}" required></div>
          <p class="small muted">Puja actual ${money(auction.currentBid ?? auction.startBid)} · mínimo ${money(base)}. Si dos personas usan puja automática, gana el máximo más alto pagando solo un incremento sobre el otro.</p>
          <button class="btn primary block">Activar hasta este monto</button></form>`);
      $$('[data-v]', s.el).forEach((c) => { c.onclick = () => { $('#af2', s.el).a.value = centsToInput(Number(c.dataset.v)); }; });
      $('#af2', s.el).onsubmit = async (e) => {
        e.preventDefault();
        const max = toCents(e.target.a.value);
        try {
          const r = await api('PUT', `/api/auctions/${auction.id}/auto`, { max });
          s.close();
          myAuto = r.autoBid;
          if (r.auction.id === auction.id) { auction = r.auction; offset = r.auction.serverNow - Date.now(); }
          renderAuction(true);
          sfx.mine();
          toast(r.auction.leader && state.me && r.auction.leader.id === state.me.id ? `⚡ Vas ganando · pujaremos hasta ${money(max)}` : `⚡ Activa: alguien tiene un máximo mayor. Sube el tuyo si lo quieres.`, 'ok', 4000);
        } catch (err) {
          if (err.code === 'card_required' || err.code === 'address_required') { s.close(); return cardSheet({ reason: err.message, onDone: () => autoSheet() }); }
          fail(err);
        }
      };
    }

    let bidding = false;
    async function placeBid(amount) {
      if (!requireLogin()) return;
      if (!Number.isFinite(amount)) return toast('Monto inválido', 'err');
      if (bidding) return; // evita dobles toques mientras la puja viaja
      bidding = true;
      const btn = $('#bid'); if (btn) btn.classList.add('sending');
      try {
        const a = await api('POST', `/api/auctions/${auction.id}/bid`, { amount });
        if (navigator.vibrate) navigator.vibrate(30);
        if (a.id === auction.id) { auction = a; offset = a.serverNow - Date.now(); renderAuction(true); }
        sfx.mine();
        const nb = $('#bid') || $('.bidrow .btn'); if (nb) { nb.classList.remove('pop'); void nb.offsetWidth; nb.classList.add('pop'); }
      } catch (e) {
        if (e.code === 'card_required' || e.code === 'address_required') {
          return cardSheet({ reason: e.message, onDone: () => placeBid(amount) });
        }
        // El servidor manda la subasta vigente: la pantalla se pone al día sin esperar al tiempo real.
        const fresh = e.data && e.data.auction;
        if (fresh && auction && fresh.id === auction.id) { auction = fresh; offset = fresh.serverNow - Date.now(); renderAuction(true); }
        if (e.code === 'bid_too_low' && fresh) {
          if (navigator.vibrate) navigator.vibrate([20, 30, 20]);
          const nb = $('#bid'); if (nb) { nb.classList.remove('nudge'); void nb.offsetWidth; nb.classList.add('nudge'); }
          return toast(`⚡ Te ganaron por un instante · ahora ${money(fresh.minNext)}`, 'err', 2200);
        }
        if (e.code === 'already_leading') return toast('🔨 Ya vas ganando', 'ok', 1800);
        fail(e);
      } finally {
        bidding = false;
        const b2 = $('#bid'); if (b2) b2.classList.remove('sending');
      }
    }

    // Sorteos
    function renderGiveaways() {
      const el = $('#gws');
      if (!el) return; // ya se salió del show
      el.innerHTML = giveaways.map((g) => {
        let btn;
        if (g.status === 'drawn') btn = `<b style="color:var(--gold)">🎉 @${esc(g.winner.username)}</b>`;
        else if (isOwner) btn = `<button class="btn gold sm" data-draw="${g.id}">Sortear (${g.entries})</button>`;
        else if (g.entered) btn = `<span class="pill ok">Participando · ${g.entries}</span>`;
        else btn = `<button class="btn gold sm" data-enter="${g.id}">Participar · ${g.entries}</button>`;
        return `<div class="giveaway-bar">${I.trophy}<div class="grow ellipsis"><span class="small muted">Sorteo</span><div class="ellipsis" style="font-weight:700">${esc(g.title)}</div></div>${btn}</div>`;
      }).join('');
      $$('[data-enter]', el).forEach((b) => { b.onclick = async () => {
        if (!requireLogin()) return;
        try {
          const g = await api('POST', `/api/giveaways/${b.dataset.enter}/enter`);
          upsertGiveaway(g);
          if (fb) { fb.classList.add('on'); fb.textContent = 'Siguiendo'; }
          toast('¡Estás participando! 🍀');
        } catch (e) { fail(e); }
      }; });
      $$('[data-draw]', el).forEach((b) => { b.onclick = async () => {
        b.disabled = true;
        try { upsertGiveaway(await api('POST', `/api/giveaways/${b.dataset.draw}/draw`)); } catch (e) { fail(e); b.disabled = false; }
      }; });
    }
    function upsertGiveaway(g) {
      const i = giveaways.findIndex((x) => x.id === g.id);
      if (i >= 0) {
        const prevEntered = giveaways[i].entered;
        giveaways[i] = { ...giveaways[i], ...g, entered: g.entered === undefined ? prevEntered : g.entered };
      } else giveaways.push(g);
      const justDrawn = g.status === 'drawn' && g.wheel && i >= 0 && giveaways[i].status === 'drawn' && !giveaways[i].spun;
      if (justDrawn) { giveaways[i].spun = true; spinWheel(g); }
      if (g.status !== 'open') setTimeout(() => { giveaways = giveaways.filter((x) => x.id !== g.id); renderGiveaways(); }, justDrawn ? 14000 : 8000);
      renderGiveaways();
    }

    /** Ruleta del sorteo: los nombres giran cada vez más lento y se detienen en el ganador. */
    function spinWheel(g) {
      const names = [...new Set([...(g.wheel || []), g.winner.username])];
      const stage = $('.stage');
      if (!stage || !names.length) return;
      const ov = document.createElement('div');
      ov.className = 'wheel-ov';
      ov.innerHTML = `<div class="wheel-card"><div class="wheel-t">🎁 Sorteo · ${esc(g.title)}</div><div class="wheel-win"><div class="wheel-name">@${esc(names[0])}</div></div><div class="wheel-sub">${g.entries} participante${g.entries === 1 ? '' : 's'}</div></div>`;
      stage.append(ov);
      const nameEl = $('.wheel-name', ov);
      let delay = 45;
      let k = 0;
      const steps = 28 + Math.floor(Math.random() * 8);
      const tick = () => {
        k++;
        if (k >= steps) {
          nameEl.textContent = `@${g.winner.username}`;
          ov.classList.add('done');
          $('.wheel-sub', ov).textContent = state.me && state.me.id === g.winner.id ? '🎉 ¡GANASTE! Revisa tus pedidos' : '🎉 ¡Felicidades!';
          confetti(stage);
          if (navigator.vibrate && state.me && state.me.id === g.winner.id) navigator.vibrate([60, 40, 60, 40, 120]);
          setTimeout(() => { ov.classList.add('out'); setTimeout(() => ov.remove(), 500); }, 4200);
          return;
        }
        nameEl.textContent = `@${names[k % names.length]}`;
        nameEl.classList.remove('flick'); void nameEl.offsetWidth; nameEl.classList.add('flick');
        delay = Math.min(420, delay * 1.11);
        setTimeout(tick, delay);
      };
      setTimeout(tick, delay);
    }

    // Tienda dentro del show
    async function openShop() {
      const d = await api('GET', `/api/shows/${showId}`);
      listings = d.listings;
      const items = listings.filter((l) => l.allowBuyNow && l.status === 'available');
      const s = sheet(`<h3>Tienda de @${esc(show.seller.username)}</h3>
        ${items.length ? `<div class="list">${items.map((l) => `<div class="item"><div class="thumb">${thumb(l.image)}</div><div class="grow"><div class="t ellipsis">${esc(l.title)}</div><div class="small muted">${esc(l.condition)} · ${l.quantity} disp.</div><b>${money(l.price)}</b></div>
          ${isOwner ? '' : `<button class="btn primary sm" data-buy="${l.id}">Comprar</button>`}</div>`).join('')}</div>` : empty('Sin artículos de compra directa')}`);
      $$('[data-buy]', s.el).forEach((b) => { b.onclick = () => { s.close(); buyFlow(items.find((l) => l.id === Number(b.dataset.buy)), showId); }; });
    }

    // Herramientas del vendedor
    function renderTools() {
      renderCamCtl();
      const el = $('#tools');
      if (!el) return;
      el.classList.toggle('sched', show.status === 'scheduled');
      if (show.status === 'scheduled') {
        el.innerHTML = `<button class="btn light" id="t-promo">📣 Promocionar</button><button class="btn ghost" id="t-queue">📋 Cola${queue.length ? ` (${queue.length})` : ''}</button><a class="btn ghost" href="#/tienda/evento/${showId}">${I.edit || ''}Editar</a><button class="btn ghost danger-t" id="t-del">${I.trash}Borrar</button>`;
        $('#t-promo').onclick = () => promoKit(show, show.seller);
        $('#t-queue').onclick = queueSheet;
        $('#t-del').onclick = async () => { if (await cancelShow(show)) go('#/tienda'); };
        return;
      }
      if (show.status === 'ended') { el.innerHTML = '<a class="btn ghost" href="#/tienda/ventas">Ver ventas</a><button class="btn ghost" id="t-panel">📊 Resumen</button>'; $('#t-panel').onclick = panelSheet; return; }
      const next = nextItem();
      const busy = auction && auction.status === 'running';
      el.innerHTML = `
        <button class="btn ${localStream ? 'live' : 'light'}" id="t-cam">${I.cam}${localStream ? 'Detener' : 'Cámara'}</button>
        ${next ? `<button class="btn primary next-btn" id="t-next" ${busy ? 'disabled' : ''} title="Siguiente: ${esc(next.title)}"><span class="nx">▶</span>Siguiente</button>` : `<button class="btn primary" id="t-auc">${I.gavel}Subastar</button>`}
        <button class="btn flash-btn" id="t-flash">${I.bolt}Oferta</button>
        <button class="btn gold" id="t-gw">${I.gift}Sorteo</button>
        <button class="btn ghost more-btn" id="t-more" aria-label="Más herramientas"><span class="nx">⋯</span>Más${show.slowMode ? `<i class="more-badge">🐢${show.slowMode}s</i>` : ''}</button>`;
      $('#t-cam').onclick = () => (localStream ? stopCamera() : startCamera());
      const tn = $('#t-next'); if (tn) tn.onclick = startNext;
      const ta = $('#t-auc'); if (ta) ta.onclick = auctionSheet;
      $('#t-gw').onclick = giveawaySheet;
      $('#t-flash').onclick = flashSheet;
      $('#t-more').onclick = moreSheet;
    }

    // Controles sobre el video (vendedor): micrófono, voltear cámara y linterna.
    let facing = 'environment';
    let canFlip = false;
    let flipping = false;
    let torchOn = false;
    const vTrack = () => (localStream ? localStream.getVideoTracks()[0] : null);
    const torchOk = () => { const t = vTrack(); try { return !!(t && t.getCapabilities && t.getCapabilities().torch); } catch { return false; } };
    async function detectFlip() {
      try { canFlip = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length > 1; } catch { canFlip = false; }
      renderCamCtl();
    }
    function renderCamCtl() {
      const el = $('#camctl');
      if (!el) return;
      const at = localStream && localStream.getAudioTracks()[0];
      el.hidden = !localStream || show.status !== 'live';
      if (el.hidden) { el.innerHTML = ''; return; }
      el.innerHTML = `${at ? `<button class="cam-ctl mic-btn ${at.enabled ? '' : 'off'}" id="t-mic" aria-label="${at.enabled ? 'Silenciar micrófono' : 'Encender micrófono'}">${at.enabled ? '🎤' : '🔇'}<span class="mic-meter"><i id="mic-lvl"></i></span></button>` : ''}
        ${canFlip ? `<button class="cam-ctl" id="t-flip" aria-label="Voltear cámara" ${flipping ? 'disabled' : ''}>🔄</button>` : ''}
        ${torchOk() ? `<button class="cam-ctl ${torchOn ? 'on' : ''}" id="t-torch" aria-label="${torchOn ? 'Apagar linterna' : 'Encender linterna'}">🔦</button>` : ''}`;
      const mb = $('#t-mic');
      if (mb) mb.onclick = () => {
        const t = localStream.getAudioTracks()[0];
        t.enabled = !t.enabled;
        toast(t.enabled ? '🎤 Micrófono encendido' : '🔇 Micrófono silenciado: no te escuchan', t.enabled ? 'ok' : 'err');
        renderCamCtl();
      };
      const fb = $('#t-flip'); if (fb) fb.onclick = flipCamera;
      const tb = $('#t-torch'); if (tb) tb.onclick = toggleTorch;
    }
    const camConstraints = (f, exact) => ({ facingMode: exact ? { exact: f } : f, width: { ideal: 720 }, height: { ideal: 1280 } });
    async function flipCamera() {
      if (!localStream || flipping) return;
      flipping = true; renderCamCtl();
      const want = facing === 'environment' ? 'user' : 'environment';
      const old = vTrack();
      const open = async (f) => {
        try { return await navigator.mediaDevices.getUserMedia({ video: camConstraints(f, true) }); } catch { return navigator.mediaDevices.getUserMedia({ video: camConstraints(f, false) }); }
      };
      // Muchos Android no abren dos cámaras a la vez: se suelta la actual antes de abrir la otra.
      if (old) old.stop();
      let fresh = null; let got = want;
      try { fresh = await open(want); } catch {
        try { fresh = await open(facing); got = facing; toast('No se pudo cambiar de cámara', 'err'); } catch (e) { toast(`Se perdió la cámara: ${e.message}`, 'err'); }
      }
      if (fresh && localStream) {
        const nt = fresh.getVideoTracks()[0];
        if (old) localStream.removeTrack(old);
        localStream.addTrack(nt);
        // Los espectadores siguen conectados: solo se cambia la pista de video que reciben.
        await Promise.all([...peers.values()].map((pc) => {
          const snd = pc.getSenders().find((x) => x.track === old || (x.track && x.track.kind === 'video'));
          return snd ? snd.replaceTrack(nt).catch(() => {}) : null;
        }));
        facing = got; torchOn = false;
        vid.classList.toggle('mirror', facing === 'user');
      } else if (fresh) fresh.getTracks().forEach((t) => t.stop());
      flipping = false;
      renderCamCtl();
    }
    async function toggleTorch() {
      const t = vTrack();
      if (!t) return;
      try { await t.applyConstraints({ advanced: [{ torch: !torchOn }] }); torchOn = !torchOn; } catch { toast('Tu cámara no permite encender la linterna', 'err'); }
      renderCamCtl();
    }

    // Cola de subastas: el vendedor la arma antes (o durante) el show y arranca cada artículo con "Siguiente".
    let queue = [];
    const nextItem = () => queue.find((l) => l.status === 'available' && l.quantity > 0) || null;
    const aucPrefs = () => {
      let d = 30; let sd = false;
      try { d = Number(localStorage.getItem('rl-auc-dur')) || 30; sd = localStorage.getItem('rl-auc-sd') === '1'; } catch { /* privado */ }
      return { d: [15, 30, 60, 90].includes(d) ? d : 30, sd };
    };
    const saveAucPrefs = (d, sd) => { try { localStorage.setItem('rl-auc-dur', String(d)); localStorage.setItem('rl-auc-sd', sd ? '1' : '0'); } catch { /* privado */ } };
    async function loadQueue() {
      if (!isOwner || show.status === 'ended') return;
      try { queue = (await api('GET', `/api/shows/${showId}/queue`)).queue; } catch { queue = []; }
      renderTools();
    }
    let starting = false;
    async function startNext() {
      if (starting) return;
      if (auction && auction.status === 'running') return toast('Espera a que termine la subasta en curso', 'err');
      const l = nextItem();
      if (!l) return queueSheet();
      starting = true;
      const btn = $('#t-next'); if (btn) btn.disabled = true;
      const { d, sd } = aucPrefs();
      try {
        const a = await api('POST', `/api/shows/${showId}/auctions`, { listingId: l.id, duration: d, suddenDeath: sd });
        auction = a; offset = a.serverNow - Date.now(); shownPrice = a.currentBid ?? a.startBid;
        renderAuction(true);
        l.status = 'in_auction';
      } catch (e) { fail(e); loadQueue(); } finally { starting = false; renderTools(); }
    }
    async function queueSheet() {
      let inv = [];
      try {
        const [d] = await Promise.all([api('GET', `/api/shows/${showId}`), loadQueue()]);
        inv = d.listings.filter((l) => l.status === 'available' && l.quantity > 0);
      } catch (e) { return fail(e); }
      const { d, sd } = aucPrefs();
      const s = sheet(`<h3>📋 Cola de subastas</h3>
        <p class="small muted" style="margin-top:0">Ordena lo que vas a subastar. En vivo, <b>Siguiente</b> arranca el próximo con un toque (${d} s${sd ? ' · muerte súbita' : ''}, desde su puja inicial). Si nadie puja, pasa al final. Tus compradores ven la cola en <b>Próximos</b> y ❤️ indica cuántos marcaron "Me interesa" (les avisamos al salir).</p>
        <div class="seg" id="q-dur">${[15, 30, 60, 90].map((x) => `<button type="button" data-d="${x}" class="${x === d ? 'on' : ''}">${x}s</button>`).join('')}</div>
        <label class="switch" style="margin-top:8px"><span><b>Muerte súbita</b><br><span class="small muted">Las pujas al final no extienden el tiempo</span></span><input type="checkbox" id="q-sd" ${sd ? 'checked' : ''}></label>
        <div class="q-h"><b id="q-n"></b></div><div class="list q-list" id="q-list"></div>
        <div class="q-h"><b>Agregar de tu inventario</b><button class="btn ghost sm" id="q-all">Agregar todo</button></div>
        <div class="list q-list" id="q-inv" style="max-height:32dvh;overflow:auto"></div>`);
      const paint = () => {
        const inQ = new Set(queue.map((l) => l.id));
        $('#q-n', s.el).textContent = queue.length ? `En la cola (${queue.length})` : 'La cola está vacía';
        $('#q-list', s.el).innerHTML = queue.map((l, i) => `<div class="item q-item ${l.status === 'in_auction' ? 'now' : ''}"><span class="q-pos">${i + 1}</span><div class="thumb">${thumb(l.image, l.category)}</div>
          <div class="grow" style="min-width:0"><div class="t ellipsis">${esc(l.title)}</div><div class="small muted">${l.status === 'in_auction' ? '🔨 Subastando ahora' : `Desde ${money(l.startBid ?? l.price)}`}${l.quantity > 1 ? ` · ${l.quantity} pzas` : ''}${l.interested ? ` · <span class="int-n">❤️ ${l.interested}</span>` : ''}</div></div>
          <button class="icon-btn sm" data-up="${i}" aria-label="Subir" ${i ? '' : 'disabled'}>↑</button><button class="icon-btn sm" data-down="${i}" aria-label="Bajar" ${i < queue.length - 1 ? '' : 'disabled'}>↓</button><button class="icon-btn sm danger" data-rm="${l.id}" aria-label="Quitar">${I.close}</button></div>`).join('')
          || `<div class="small muted" style="padding:8px 2px">Agrega artículos abajo para tenerlos listos.</div>`;
        const rest = inv.filter((l) => !inQ.has(l.id));
        $('#q-all', s.el).hidden = !rest.length;
        $('#q-inv', s.el).innerHTML = rest.map((l) => `<div class="item"><div class="thumb">${thumb(l.image, l.category)}</div><div class="grow" style="min-width:0"><div class="t ellipsis">${esc(l.title)}</div><div class="small muted">Desde ${money(l.startBid ?? l.price)}${l.quantity > 1 ? ` · ${l.quantity} pzas` : ''}</div></div><button class="btn ghost sm" data-add="${l.id}">+ Agregar</button></div>`).join('')
          || `<div class="small muted" style="padding:8px 2px">${inv.length ? 'Todo tu inventario está en la cola ✅' : 'No tienes artículos disponibles. <a href="#/tienda/publicar">Publica uno</a>.'}</div>`;
      };
      const save = async (ids) => {
        try { queue = (await api('PUT', `/api/shows/${showId}/queue`, { listingIds: ids })).queue; paint(); renderTools(); } catch (e) { fail(e); }
      };
      s.el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const ids = queue.map((l) => l.id);
        if (b.dataset.up) { const i = Number(b.dataset.up); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; save(ids); }
        else if (b.dataset.down) { const i = Number(b.dataset.down); [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; save(ids); }
        else if (b.dataset.rm) save(ids.filter((x) => x !== Number(b.dataset.rm)));
        else if (b.dataset.add) save([...ids, Number(b.dataset.add)]);
        else if (b.id === 'q-all') save([...ids, ...inv.filter((l) => !ids.includes(l.id)).map((l) => l.id)]);
        else if (b.dataset.d) { $$('#q-dur button', s.el).forEach((x) => x.classList.toggle('on', x === b)); saveAucPrefs(Number(b.dataset.d), $('#q-sd', s.el).checked); }
      });
      $('#q-sd', s.el).onchange = (e) => saveAucPrefs(aucPrefs().d, e.target.checked);
      paint();
    }

    // Panel del show (solo el vendedor): lo vendido y la audiencia, en vivo.
    let hud = null;
    let hudTimer = null;
    async function refreshHud() {
      const el = $('#hud');
      if (!el || !isOwner || show.status === 'scheduled') return;
      try { hud = await api('GET', `/api/shows/${showId}/host-stats`); } catch { return; }
      const prev = el.dataset.rev ? Number(el.dataset.rev) : 0;
      el.hidden = false;
      el.innerHTML = `<span class="h-rev">💰 <b id="hud-rev">${money(prev)}</b></span><span>🛒 ${hud.orders}</span><span>🔨 ${hud.bids}</span><span>👀 ${hud.peakViewers}</span>${hud.newFollowers ? `<span>➕ ${hud.newFollowers}</span>` : ''}<span class="h-more">›</span>`;
      if (hud.revenue !== prev) { rollMoney($('#hud-rev'), prev, hud.revenue); if (prev) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); } }
      el.dataset.rev = String(hud.revenue);
    }
    const hudSoon = () => { clearTimeout(hudTimer); hudTimer = setTimeout(refreshHud, 900); };
    async function panelSheet() {
      await refreshHud();
      const h = hud;
      if (!h) return;
      const mins = h.startedAt ? Math.max(1, Math.round((Date.now() - h.startedAt) / 60000)) : 0;
      const s = sheet(`<h3>📊 Panel del show</h3>
        <div class="panel-grid">
          <div class="pg big"><span>Vendido</span><b id="pg-rev">$0</b><small>${money(h.net)} para ti después de comisión</small></div>
          <div class="pg"><span>Pedidos</span><b>${h.orders}</b><small>${pl(h.buyers, 'comprador', 'compradores')}</small></div>
          <div class="pg"><span>Pujas</span><b>${h.bids}</b><small>${pl(h.bidders, 'persona', 'personas')}</small></div>
          <div class="pg"><span>Subastas</span><b>${h.sold}/${h.auctions}</b><small>${h.unsold ? `${h.unsold} sin pujas` : 'vendidas'}</small></div>
          <div class="pg"><span>Viendo</span><b>${h.viewers}</b><small>pico ${h.peakViewers}</small></div>
          <div class="pg"><span>Seguidores nuevos</span><b>${h.newFollowers}</b><small>${mins ? `en ${mins} min` : 'en este show'}</small></div>
          <div class="pg"><span>En la cola</span><b>${h.queue}</b><small>por subastar</small></div>
        </div>
        ${h.unsold && show.status === 'live' ? '<p class="small muted">Tip: lo que quedó sin pujas pasa al final de la cola. Prueba bajar la puja inicial o mostrarlo más tiempo en cámara.</p>' : ''}`);
      rollMoney($('#pg-rev', s.el), 0, h.revenue);
    }

    // Más herramientas
    function moreSheet() {
      const slow = show.slowMode ? `${show.slowMode} s` : 'Apagado';
      const s = sheet(`<h3>Herramientas del show</h3><div class="list">
        <button class="item btn-item" data-a="queue">📋<span class="grow"><b>Cola de subastas</b><span class="small muted block">${queue.length ? `${pl(queue.length, 'artículo listo', 'artículos listos')} · botón Siguiente` : 'Ten tus artículos en orden y subasta con un toque'}</span></span>${I.chev}</button>
        ${nextItem() ? `<button class="item btn-item" data-a="auc">${I.gavel}<span class="grow"><b>Subastar otro artículo</b><span class="small muted block">Fuera de la cola o una subasta rápida</span></span>${I.chev}</button>` : ''}
        <button class="item btn-item" data-a="panel">📊<span class="grow"><b>Panel del show</b><span class="small muted block">Vendido, pujas, audiencia y seguidores nuevos</span></span>${I.chev}</button>
        <button class="item btn-item" data-a="quick">⚡<span class="grow"><b>Mensajes rápidos</b><span class="small muted block">Frases para el chat con un toque (botón ⚡)</span></span>${I.chev}</button>
        <button class="item btn-item" data-a="mods">🛡️<span class="grow"><b>Moderadores</b><span class="small muted block">${mods.size ? pl(mods.size, 'moderador', 'moderadores') : 'Personas de confianza que cuidan tu chat'}</span></span>${I.chev}</button>
        <button class="item btn-item" data-a="slow">🐢<span class="grow"><b>Modo lento del chat</b><span class="small muted block">${slow}</span></span>${I.chev}</button>
        <button class="item btn-item" data-a="promo">📣<span class="grow"><b>Promocionar</b><span class="small muted block">Comparte el live en WhatsApp y Facebook</span></span>${I.chev}</button>
        <button class="item btn-item danger" data-a="end">⏹<span class="grow"><b>Terminar transmisión</b></span></button></div>`);
      s.el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-a]');
        if (!b) return;
        s.close();
        ({ queue: queueSheet, auc: auctionSheet, panel: panelSheet, quick: quickEdit, mods: modsSheet, slow: slowSheet, promo: () => promoKit(show, show.seller), end: endShowAsk })[b.dataset.a]();
      });
    }
    async function modsSheet() {
      const s = sheet(`<h3>🛡️ Moderadores</h3><p class="small muted" style="margin-top:0">Pueden borrar mensajes y silenciar a quien moleste en el chat de tus shows. No pueden bloquear, subastar ni ver tus ventas. Máximo 5.</p>
        <form class="row" id="mod-f" style="gap:8px"><input class="in grow" name="u" placeholder="@usuario" autocomplete="off" autocapitalize="off" maxlength="41"><button class="btn primary">Agregar</button></form>
        <div class="list" id="mod-l" style="margin-top:12px"></div><p class="small muted">También puedes tocar a alguien en el chat → <b>Hacer moderador</b>.</p>`);
      const paint = (list) => {
        $('#mod-l', s.el).innerHTML = list.map((u) => `<div class="item">${avatar(u, 'sm')}<span class="grow"><b>@${esc(u.username)}</b></span><button class="btn ghost sm" data-rm="${u.id}">Quitar</button></div>`).join('') || empty('Aún no tienes moderadores');
      };
      try { paint((await api('GET', '/api/seller/mods')).mods); } catch (e) { fail(e); }
      $('#mod-f', s.el).onsubmit = async (e) => {
        e.preventDefault();
        const u = e.target.u.value.trim();
        if (!u) return;
        try { paint((await api('POST', '/api/seller/mods', { username: u })).mods); e.target.u.value = ''; toast('🛡️ Moderador agregado', 'ok'); } catch (err) { fail(err); }
      };
      $('#mod-l', s.el).onclick = async (e) => {
        const b = e.target.closest('[data-rm]');
        if (!b) return;
        try { paint((await api('POST', '/api/seller/mods', { userId: Number(b.dataset.rm), on: false })).mods); } catch (err) { fail(err); }
      };
    }
    function slowSheet() {
      const opts = [[0, 'Apagado', 'Todos escriben libremente'], [5, '5 s', 'Chat rápido pero sin spam'], [10, '10 s', 'Ideal con más de 50 personas'], [30, '30 s', 'Para lives muy llenos'], [60, '1 min', 'Solo mensajes importantes']];
      const sh = sheet(`<h3>🐢 Modo lento del chat</h3><p class="small muted" style="margin-top:0">Limita cada cuánto puede escribir cada espectador. Tú y el personal escriben sin límite.</p>
        <div class="slow-opts">${opts.map(([v, l, d]) => `<button class="slow-opt ${v === (show.slowMode || 0) ? 'on' : ''}" data-v="${v}"><b>${l}</b><span>${d}</span></button>`).join('')}</div>`);
      $$('[data-v]', sh.el).forEach((b) => { b.onclick = async () => {
        try { const r = await api('PUT', `/api/shows/${showId}/slow-mode`, { seconds: Number(b.dataset.v) }); show.slowMode = r.slowMode; sh.close(); renderTools(); toast(r.slowMode ? `🐢 Modo lento: ${r.slowMode} s` : '💬 Chat libre', 'ok'); } catch (e) { fail(e); }
      }; });
    }
    async function endShowAsk() {
      if (!(await confirmSheet('¿Terminar transmisión?', 'Se cerrará la subasta en curso y los sorteos abiertos se cancelarán.', 'Terminar', 'live'))) return;
      try { show = await api('POST', `/api/shows/${showId}/end`); afterStatus(); panelSheet(); } catch (e) { fail(e); }
    }

    // Mensajes rápidos del vendedor (se guardan en este dispositivo).
    const QUICK_DEFAULT = ['¡Bienvenidos! 👋 Síganme para no perderse el próximo live', '💳 Pago seguro con tarjeta: solo se cobra si ganas', '⏰ ¡Último llamado!', '🙏 ¡Gracias por su compra!', '📦 Envíos a todo México'];
    const quickList = () => {
      try { const v = JSON.parse(localStorage.getItem('rl-quick') || 'null'); if (Array.isArray(v)) return v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.slice(0, 300)).slice(0, 8); } catch { /* sin guardar */ }
      return QUICK_DEFAULT;
    };
    function quickEdit() {
      const s = sheet(`<h3>⚡ Mensajes rápidos</h3><p class="small muted" style="margin-top:0">Uno por línea (máximo 8). Aparecen al tocar ⚡ junto al chat.</p>
        <form class="stack" id="qef"><textarea class="in" name="t" rows="7" maxlength="2400">${esc(quickList().join('\n'))}</textarea>
        <div class="btns"><button type="button" class="btn ghost" id="qe-reset">Restaurar</button><button class="btn primary">Guardar</button></div></form>`);
      $('#qe-reset', s.el).onclick = () => { $('#qef', s.el).t.value = QUICK_DEFAULT.join('\n'); };
      $('#qef', s.el).onsubmit = (e) => {
        e.preventDefault();
        const list = e.target.t.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 8);
        try { localStorage.setItem('rl-quick', JSON.stringify(list)); } catch { /* privado */ }
        s.close(); toast('⚡ Mensajes guardados', 'ok');
      };
    }
    function toggleQuick(open) {
      const pop = $('#qpop'); const b = $('#qr');
      if (!pop) return;
      const show_ = open ?? pop.hidden;
      if (show_) {
        pop.innerHTML = quickList().map((t, i) => `<button type="button" data-q="${i}">${esc(t)}</button>`).join('') + '<button type="button" class="qe" data-q="edit">✏️ Editar mensajes</button>';
      }
      pop.hidden = !show_;
      b.setAttribute('aria-expanded', String(show_));
    }
    const qr = $('#qr');
    if (qr) {
      qr.onclick = () => toggleQuick();
      $('#qpop').onclick = async (e) => {
        const b = e.target.closest('[data-q]');
        if (!b) return;
        toggleQuick(false);
        if (b.dataset.q === 'edit') return quickEdit();
        const text = quickList()[Number(b.dataset.q)];
        if (!text) return;
        try { await api('POST', `/api/shows/${showId}/chat`, { body: text }); } catch (err) { fail(err); }
      };
      const away = (e) => { if (!e.target.closest('#qpop, #qr')) toggleQuick(false); };
      document.addEventListener('pointerdown', away, true);
      offs.push(() => document.removeEventListener('pointerdown', away, true));
    }
    async function auctionSheet() {
      if (auction && auction.status === 'running') return toast('Ya hay una subasta en curso', 'err');
      const d = await api('GET', `/api/shows/${showId}`);
      listings = d.listings.filter((l) => l.status === 'available');
      let mode = listings.length ? 'inv' : 'quick';
      let dur = 30;
      const s = sheet(`<h3>Nueva subasta</h3>
        <div class="seg" id="mode"><button data-m="inv">Inventario (${listings.length})</button><button data-m="quick">Subasta rápida</button></div>
        <form class="stack" id="af" style="margin-top:14px">
          <div id="inv" class="list" style="max-height:34dvh;overflow:auto">${listings.map((l, i) => `<label class="item" style="cursor:pointer"><input type="radio" class="check" name="lid" value="${l.id}" ${i === 0 ? 'checked' : ''}><div class="thumb">${thumb(l.image)}</div><div class="grow"><div class="t ellipsis">${esc(l.title)}</div><div class="small muted">Inicia en ${money(l.startBid)} · ${l.quantity} disp.</div></div></label>`).join('') || empty('Sin inventario disponible')}</div>
          <div id="quick" class="stack"><label class="f">¿Qué subastas?<input class="in" name="title" maxlength="90" placeholder="Ej. Sobre Prismatic Evolutions"></label></div>
          <div class="two"><label class="f">Puja inicial<div class="money-in"><input class="in" name="start" inputmode="decimal" placeholder="1"></div></label>
          <label class="f">Duración<div class="seg" id="dur">${[15, 30, 60, 90].map((x) => `<button type="button" data-d="${x}">${x}s</button>`).join('')}</div></label></div>
          <label class="switch"><span><b>Muerte súbita</b><br><span class="small muted">Las pujas al final no extienden el tiempo</span></span><input type="checkbox" name="sd"></label>
          <button class="btn primary block">${I.gavel}Iniciar subasta</button>
        </form>`);
      const setMode = (m) => {
        mode = m;
        $$('#mode button', s.el).forEach((b) => b.classList.toggle('on', b.dataset.m === m));
        $('#inv', s.el).hidden = m !== 'inv';
        $('#quick', s.el).hidden = m !== 'quick';
        syncStart();
      };
      const syncStart = () => {
        const r = $('input[name=lid]:checked', s.el);
        const l = r && listings.find((x) => x.id === Number(r.value));
        if (mode === 'inv' && l) s.el.querySelector('[name=start]').value = centsToInput(l.startBid);
      };
      const setDur = (d) => { dur = d; $$('#dur button', s.el).forEach((b) => b.classList.toggle('on', Number(b.dataset.d) === d)); };
      $$('#mode button', s.el).forEach((b) => { b.onclick = () => setMode(b.dataset.m); });
      $$('#dur button', s.el).forEach((b) => { b.onclick = () => setDur(Number(b.dataset.d)); });
      $$('input[name=lid]', s.el).forEach((r) => { r.onchange = syncStart; });
      setMode(mode);
      setDur(aucPrefs().d);
      s.el.querySelector('[name=sd]').checked = aucPrefs().sd;
      $('#af', s.el).onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target;
        const startBid = toCents(f.start.value || '1');
        try {
          let listingId;
          if (mode === 'quick') {
            const l = await api('POST', '/api/listings', { title: f.title.value, category: show.category, price: startBid, startBid, allowBuyNow: false, quantity: 1 });
            listingId = l.id;
          } else {
            const r = $('input[name=lid]:checked', s.el);
            if (!r) return toast('Elige un artículo', 'err');
            listingId = Number(r.value);
          }
          const a = await api('POST', `/api/shows/${showId}/auctions`, { listingId, startBid, duration: dur, suddenDeath: f.sd.checked });
          saveAucPrefs(dur, f.sd.checked);
          auction = a; offset = a.serverNow - Date.now(); renderAuction(true);
          s.close();
        } catch (err) { fail(err); }
      };
    }

    async function flashSheet() {
      if (flashSale && flashSale.status === 'active') return toast('Ya hay una oferta relámpago activa', 'err');
      const d = await api('GET', `/api/shows/${showId}`);
      const avail = d.listings.filter((l) => l.status === 'available');
      if (!avail.length) return toast('Publica artículos en tu inventario para lanzar ofertas', 'err');
      let dur = 60;
      const s = sheet(`<h3>${I.bolt} Oferta relámpago</h3>
        <p class="small muted">Un precio especial por tiempo y unidades limitadas. Aparece destacado para todos en la transmisión.</p>
        <form class="stack" id="ff">
          <label class="f">Artículo<select class="in" name="lid">${avail.map((l) => `<option value="${l.id}" data-p="${l.price}" data-q="${l.quantity}">${esc(l.title)} · ${money(l.price)} · ${l.quantity} disp.</option>`).join('')}</select></label>
          <div class="two"><label class="f">Precio de oferta<div class="money-in"><input class="in" name="price" inputmode="decimal" required></div></label>
          <label class="f">Unidades<input class="in" type="number" name="qty" min="1" value="1"></label></div>
          <label class="f">Duración<div class="seg" id="fdur">${[30, 60, 120, 300].map((x) => `<button type="button" data-d="${x}">${x < 60 ? `${x}s` : `${x / 60} min`}</button>`).join('')}</div></label>
          <div class="small muted" id="fhint"></div>
          <button class="btn flash-btn block">${I.bolt}Lanzar oferta</button></form>`);
      const f = $('#ff', s.el);
      const sync = () => {
        const o = f.lid.selectedOptions[0];
        const p = Number(o.dataset.p);
        if (!f.price.dataset.touched) f.price.value = centsToInput(Math.round(p * 0.8 / 100) * 100);
        f.qty.max = o.dataset.q;
        const off = Math.round((1 - toCents(f.price.value) / p) * 100);
        $('#fhint', s.el).textContent = Number.isFinite(off) && off > 0 ? `${off}% de descuento sobre ${money(p)}` : '';
      };
      f.lid.onchange = () => { delete f.price.dataset.touched; sync(); };
      f.price.oninput = () => { f.price.dataset.touched = '1'; sync(); };
      const setDur = (x) => { dur = x; $$('#fdur button', s.el).forEach((b) => b.classList.toggle('on', Number(b.dataset.d) === x)); };
      $$('#fdur button', s.el).forEach((b) => { b.onclick = () => setDur(Number(b.dataset.d)); });
      setDur(60);
      sync();
      f.onsubmit = async (e) => {
        e.preventDefault();
        try {
          flashSale = await api('POST', `/api/shows/${showId}/flash`, { listingId: Number(f.lid.value), price: toCents(f.price.value), quantity: Number(f.qty.value), duration: dur });
          flashOffset = flashSale.serverNow - Date.now();
          renderFlash(true);
          s.close();
        } catch (err) { fail(err); }
      };
    }

    async function giveawaySheet() {
      const d = await api('GET', `/api/shows/${showId}`);
      const avail = d.listings.filter((l) => l.status === 'available');
      const s = sheet(`<h3>Nuevo sorteo</h3><form class="stack" id="gf">
        <label class="f">Premio<input class="in" name="title" maxlength="80" placeholder="Ej. Sobre misterioso"></label>
        <label class="f">Descontar del inventario (opcional)<select class="in" name="lid"><option value="">— Ninguno —</option>${avail.map((l) => `<option value="${l.id}">${esc(l.title)}</option>`).join('')}</select></label>
        <p class="small muted">Para participar, los espectadores siguen tu tienda. El ganador recibe un pedido de $0 (solo paga envío, combinado con sus compras del show).</p>
        <button class="btn gold block">${I.gift}Lanzar sorteo</button></form>`);
      $('#gf', s.el).onsubmit = async (e) => {
        e.preventDefault();
        const lid = e.target.lid.value;
        const title = e.target.title.value.trim() || (lid ? avail.find((l) => String(l.id) === lid).title : '');
        try { upsertGiveaway(await api('POST', `/api/shows/${showId}/giveaways`, { title, listingId: lid ? Number(lid) : undefined })); s.close(); } catch (err) { fail(err); }
      };
    }

    // ── Video en vivo (WebRTC, malla anfitrión → espectadores) ──
    const peers = new Map();
    // Servidores ICE: STUN + nuestro TURN con credenciales temporales (se piden al servidor y se
    // reutilizan hasta poco antes de vencer). Si falla, se sigue con STUN: el video directo funciona igual.
    async function iceConfig() {
      const c = iceCache;
      const uid = state.me ? `${state.me.id}${isOwner ? 'h' : ''}` : null;
      if (!c.cfg || Date.now() > c.exp || c.uid !== uid) {
        c.uid = uid;
        try {
          const r = await api('GET', isOwner ? '/api/rtc/ice?role=host' : '/api/rtc/ice');
          c.cfg = { iceServers: r.iceServers }; c.exp = Date.now() + Math.max(60, (r.ttl || 3600) - 600) * 1000;
        } catch { c.cfg = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] }; c.exp = Date.now() + 60_000; }
      }
      let relayOnly = false;
      try { relayOnly = localStorage.getItem('rl-relay') === '1'; } catch { /* privado */ }
      return relayOnly ? { ...c.cfg, iceTransportPolicy: 'relay' } : c.cfg; // rl-relay=1: prueba forzando el relevo
    }
    /** "relay" si el video va por nuestro TURN, "direct" si va directo entre celulares. */
    async function routeOf(pc) {
      try {
        const st = await pc.getStats();
        let pair = null;
        st.forEach((r) => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = st.get(r.selectedCandidatePairId); });
        if (!pair) st.forEach((r) => { if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
        if (!pair) return null;
        const l = st.get(pair.localCandidateId); const rm = st.get(pair.remoteCandidateId);
        return (l && l.candidateType === 'relay') || (rm && rm.candidateType === 'relay') ? 'relay' : 'direct';
      } catch { return null; }
    }
    const videoNote = (text) => { const n = $('#vnote'); if (!n) return; n.textContent = text; n.hidden = !text; };
    let vRetries = 0;
    let localStream = null;
    let hostCid = null;
    const showVideo = (on) => {
      vid.hidden = !on; $('#b-sound').hidden = !on || isOwner; if (!on) $('#unmute').hidden = true;
      const pip = $('#b-pip');
      if (pip) pip.hidden = !on || !document.pictureInPictureEnabled || vid.disablePictureInPicture;
      if (!on && document.pictureInPictureElement === vid) document.exitPictureInPicture().catch(() => {});
    };
    let meterStop = null;
    function setMuted(m) {
      vid.muted = m;
      $('#b-sound .c').innerHTML = m ? I.mute : I.sound;
      $('#unmute').hidden = !m || isOwner || vid.hidden;
    }
    /** Reproduce el video del vendedor con sonido si el navegador lo permite; si no, en silencio con el aviso "Toca para escuchar". */
    function playWithSound() {
      vid.muted = false;
      vid.play().then(() => setMuted(false)).catch(() => { setMuted(true); vid.play().catch(() => {}); });
    }
    /** Medidor del micrófono para el vendedor: así sabe que su audio sí se está enviando. */
    function startMicMeter(stream) {
      if (meterStop) meterStop();
      const track = stream.getAudioTracks()[0];
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!track || !AC) return;
      const ac = new AC();
      const src = ac.createMediaStreamSource(new MediaStream([track]));
      const an = ac.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      let raf = 0;
      const loop = () => {
        an.getByteTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i] - 128));
        const bar = $('#mic-lvl');
        if (bar) bar.style.transform = `scaleX(${track.enabled ? Math.min(1, peak / 50) : 0})`;
        raf = requestAnimationFrame(loop);
      };
      loop();
      meterStop = () => { cancelAnimationFrame(raf); ac.close().catch(() => {}); meterStop = null; };
    }
    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return toast('Tu navegador no permite usar la cámara (requiere HTTPS)', 'err');
      const video = { facingMode: 'environment', width: { ideal: 720 }, height: { ideal: 1280 } };
      try {
        localStream = await navigator.mediaDevices.getUserMedia({ video, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        try {
          localStream = await navigator.mediaDevices.getUserMedia({ video });
          toast('🎤 No pudimos usar tu micrófono: transmites SIN audio. Revisa el permiso del micrófono en el navegador.', 'err', 8000);
        } catch (e2) { return toast(`No se pudo abrir la cámara: ${e2.message}`, 'err'); }
      }
      if (!localStream.getAudioTracks().length) toast('🎤 Tu transmisión no tiene micrófono: los espectadores no te escucharán.', 'err', 8000);
      vid.srcObject = localStream;
      vid.muted = true; // tu propia vista siempre en silencio (si no, se oye eco)
      showVideo(true);
      startMicMeter(localStream);
      rtSend({ type: 'rtc', broadcast: true, signal: { kind: 'host-ready' } });
      renderTools();
    }
    // Para el vendedor: cuántos ven su video y cuántos van por relevo (TURN).
    let statsBusy = false;
    async function hostVideoStats() {
      const el = $('#vstats');
      if (!el || statsBusy) return;
      if (!localStream) { el.hidden = true; return; }
      statsBusy = true;
      const live = [...peers.values()].filter((pc) => pc.connectionState === 'connected');
      const routes = await Promise.all(live.map(routeOf));
      statsBusy = false;
      const relay = routes.filter((r) => r === 'relay').length;
      const connecting = [...peers.values()].filter((pc) => ['new', 'connecting'].includes(pc.connectionState)).length;
      el.hidden = false;
      el.innerHTML = `🎥 <b>${pl(live.length, 'persona ve', 'personas ven')}</b> tu video${relay ? ` · ${relay} por relevo` : ''}${connecting ? ` · ${connecting} conectando` : ''}${live.length ? qualityLabel() : ''}`;
    }
    timers.push(setInterval(() => { hostVideoStats(); adaptVideo(); }, 4000));

    // Calidad adaptativa: el celular del vendedor manda una copia del video a cada espectador, así que
    // se reparte un presupuesto de subida entre todos. Si el navegador avisa que la red o el procesador
    // no dan, se baja; si va holgado un rato, se sube. Con muchos espectadores baja la resolución.
    const vq = { budget: 2500, calm: 0, per: 0, scale: 1 };
    let adapting = false;
    async function adaptVideo() {
      if (!localStream || adapting) return;
      const pcs = [...peers.values()].filter((pc) => pc.connectionState === 'connected');
      if (!pcs.length) return;
      adapting = true;
      try {
        // Señal de la red: la estimación de subida que el navegador calcula para cada espectador
        // (availableOutgoingBitrate). No se usa qualityLimitationReason porque también se activa con
        // nuestro propio tope y bajaría la calidad sin motivo.
        let short = false; let roomy = true; let cpu = false;
        const now = Date.now();
        const per0 = vq.per || vq.budget / pcs.length;
        await Promise.all(pcs.map(async (pc) => {
          // Los primeros segundos de cada conexión el navegador apenas está midiendo la red: se ignoran.
          if (now - (pc.connectedAt || now) < 12000) return;
          try {
            const st = await pc.getStats();
            let pair = null;
            st.forEach((r) => {
              if (r.type === 'transport' && r.selectedCandidatePairId) pair = st.get(r.selectedCandidatePairId);
              if (r.type === 'outbound-rtp' && r.kind === 'video' && r.qualityLimitationReason === 'cpu') cpu = true;
            });
            const avail = pair && pair.availableOutgoingBitrate;
            if (!avail) return;
            if (avail < per0 * 1000 * 0.8) short = true;
            if (avail < per0 * 1000 * 1.5) roomy = false;
          } catch { /* sin estadísticas */ }
        }));
        const bw = short;
        // Se baja si la red se queda corta dos revisiones seguidas (8 s); se sube tras 12 s con holgura.
        vq.strikes = short ? (vq.strikes || 0) + 1 : 0;
        if (vq.strikes >= 2) { vq.budget = Math.max(900, vq.budget * 0.75); vq.calm = 0; vq.strikes = 0; } else if (!short && roomy && ++vq.calm >= 3) { vq.budget = Math.min(8000, vq.budget * 1.2); vq.calm = 0; }
        const per = Math.round(Math.max(150, Math.min(1500, vq.budget / pcs.length)));
        const scale = per < 280 || pcs.length > 12 ? 2 : per < 600 || cpu || pcs.length > 6 ? 1.5 : 1;
        vq.per = per; vq.scale = scale;
        await Promise.all(pcs.map(async (pc) => {
          const snd = pc.getSenders().find((x) => x.track && x.track.kind === 'video');
          if (!snd || !snd.getParameters) return;
          const prm = snd.getParameters();
          if (!prm.encodings || !prm.encodings.length) return;
          const e = prm.encodings[0];
          const fps = per < 300 ? 15 : 24;
          if (e.maxBitrate === per * 1000 && (e.scaleResolutionDownBy || 1) === scale && e.maxFramerate === fps) return;
          e.maxBitrate = per * 1000; e.scaleResolutionDownBy = scale; e.maxFramerate = fps;
          try { await snd.setParameters(prm); } catch { /* el navegador no lo permite */ }
        }));
        window.__rlVq = { budget: Math.round(vq.budget), per, scale, viewers: pcs.length, bw, cpu };
      } finally { adapting = false; }
    }
    const qualityLabel = () => (!vq.per ? '' : vq.per >= 900 && vq.scale === 1 ? ' · calidad HD' : vq.per >= 400 ? ' · calidad media' : ' · calidad baja (internet lento o muchos espectadores)');
    function stopCamera() {
      if (!localStream) return;
      localStream.getTracks().forEach((t) => t.stop());
      localStream = null;
      if (meterStop) meterStop();
      peers.forEach((pc) => pc.close());
      peers.clear();
      vid.srcObject = null;
      vid.classList.remove('mirror');
      facing = 'environment'; torchOn = false;
      showVideo(false);
      rtSend({ type: 'rtc', broadcast: true, signal: { kind: 'host-stop' } });
      renderTools();
    }
    async function hostOffer(cid) {
      if (peers.has(cid)) peers.get(cid).close();
      const pc = new RTCPeerConnection(await iceConfig());
      if (!localStream) { pc.close(); return; }
      peers.set(cid, pc);
      pc.onconnectionstatechange = () => {
        if (['failed', 'closed'].includes(pc.connectionState) && peers.get(cid) === pc) { peers.delete(cid); pc.close(); }
        if (pc.connectionState === 'connected') { pc.connectedAt = Date.now(); vq.calm = 0; adaptVideo(); }
        hostVideoStats();
      };
      localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));
      pc.onicecandidate = (e) => { if (e.candidate) rtSend({ type: 'rtc', to: cid, signal: { kind: 'ice', candidate: e.candidate } }); };
      await pc.setLocalDescription(await pc.createOffer());
      rtSend({ type: 'rtc', to: cid, signal: { kind: 'offer', sdp: pc.localDescription } });
    }
    async function viewerAnswer(from, sdp) {
      if (peers.has('host')) peers.get('host').close();
      const pc = new RTCPeerConnection(await iceConfig());
      peers.set('host', pc);
      hostCid = from;
      pc.ontrack = (e) => {
        if (vid.srcObject === e.streams[0]) return; // llega una vez por pista (video y audio)
        vid.srcObject = e.streams[0];
        showVideo(true);
        playWithSound();
      };
      pc.onicecandidate = (e) => { if (e.candidate) rtSend({ type: 'rtc', to: from, signal: { kind: 'ice', candidate: e.candidate } }); };
      // Si falla (o se queda "conectando" porque el relevo no responde), se pide otra oferta
      // con espera creciente; tras 6 intentos se avisa al espectador.
      const retry = () => {
        if (peers.get('host') !== pc) return;
        clearTimeout(pc.watch); clearTimeout(pc.dcTimer);
        pc.close(); peers.delete('host');
        if (vRetries < 6 && show.status === 'live') {
          vRetries++;
          videoNote('📡 Reconectando el video…');
          setTimeout(() => { if (!peers.has('host')) rtSend({ type: 'rtc', signal: { kind: 'want' } }); }, Math.min(8000, 1500 * vRetries));
        } else { showVideo(false); videoNote('📡 No pudimos conectar el video. Revisa tu internet y vuelve a entrar.'); }
      };
      pc.watch = setTimeout(() => { if (pc.connectionState !== 'connected') retry(); }, 10000);
      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (peers.get('host') !== pc) return;
        clearTimeout(pc.dcTimer);
        // Un corte breve (cambio de Wi-Fi a datos) se recupera solo; si dura más de 8 s, se reconecta.
        if (st === 'disconnected') { pc.dcTimer = setTimeout(() => { if (pc.connectionState === 'disconnected') retry(); }, 8000); return; }
        if (st === 'connected') {
          clearTimeout(pc.watch);
          vRetries = 0; videoNote('');
          routeOf(pc).then((r) => { window.__rlVideoRoute = r; if (r === 'relay') console.info('Video por relevo (TURN)'); });
        } else if (st === 'failed') retry();
        else if (st === 'closed') showVideo(false);
      };
      await pc.setRemoteDescription(sdp);
      await pc.setLocalDescription(await pc.createAnswer());
      rtSend({ type: 'rtc', to: from, signal: { kind: 'answer', sdp: pc.localDescription } });
    }
    async function onRtc(msg) {
      const s = msg.signal || {};
      try {
        if (isOwner) {
          if (s.kind === 'want' && localStream) await hostOffer(msg.from);
          else if (s.kind === 'answer' && peers.has(msg.from)) await peers.get(msg.from).setRemoteDescription(s.sdp);
          else if (s.kind === 'ice' && peers.has(msg.from)) await peers.get(msg.from).addIceCandidate(s.candidate);
        } else if (msg.fromHost) {
          if (s.kind === 'host-ready') { videoNote(''); rtSend({ type: 'rtc', signal: { kind: 'want' } }); }
          else if (s.kind === 'host-away') videoNote('⏳ El vendedor volverá en un momento…');
          else if (s.kind === 'host-back') videoNote('');
          else if (s.kind === 'offer') await viewerAnswer(msg.from, s.sdp);
          else if (s.kind === 'ice' && peers.has('host')) await peers.get('host').addIceCandidate(s.candidate);
          else if (s.kind === 'host-stop') { if (peers.has('host')) peers.get('host').close(); peers.delete('host'); vid.srcObject = null; showVideo(false); }
        }
      } catch (e) { console.warn('WebRTC', e); }
    }
    $('#b-sound').onclick = () => { setMuted(!vid.muted); vid.play().catch(() => {}); };
    const pipBtn = $('#b-pip');
    if (pipBtn) pipBtn.onclick = async () => {
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else { await vid.requestPictureInPicture(); toast('⧉ Sigue viendo el show mientras usas otras apps', 'ok'); }
      } catch { toast('Tu navegador no permite la ventana flotante', 'err'); }
    };
    $('#unmute').onclick = () => { setMuted(false); vid.play().catch(() => {}); };

    // Eventos en tiempo real
    offs.push(rtOn((msg) => {
      switch (msg.type) {
        case '_open':
          if (!isOwner && show.status === 'live') rtSend({ type: 'rtc', signal: { kind: 'want' } });
          if (isOwner && localStream) rtSend({ type: 'rtc', broadcast: true, signal: { kind: 'host-ready' } });
          break;
        case 'viewers': if (msg.showId === showId) { show.viewers = msg.count; setViewers(msg.count); if (isOwner && hud && msg.count > hud.peakViewers) hudSoon(); } break;
        case 'chat': addChat(msg.message); bump(msg.message && msg.message.kind === 'system' ? 6 : 2); break;
        case 'chats': { const stick = nearBottom(); (msg.messages || []).forEach((m) => addChat(m, stick)); bump(Math.min(12, 2 * (msg.messages || []).length)); break; }
        case 'auction': {
          const changedLeader = !auction || auction.id !== msg.auction.id || (auction.leader && auction.leader.id) !== (msg.auction.leader && msg.auction.leader.id);
          const wasRunning = auction && auction.id === msg.auction.id && auction.status === 'running';
          if (msg.auction && auction && msg.auction.bidCount > (auction.bidCount || 0)) { bump(9); if (!(state.me && msg.auction.leader && msg.auction.leader.id === state.me.id)) sfx.bid(); }
          if (msg.auction && auction && msg.auction.id !== auction.id) { myAuto = null; shownPrice = msg.auction.currentBid ?? msg.auction.startBid; }
          auction = msg.auction;
          offset = auction.serverNow - Date.now();
          renderAuction(changedLeader);
          if (wasRunning && auction.status === 'sold') soldOverlay(auction);
          if (isOwner && wasRunning && auction.status !== 'running') { hudSoon(); setTimeout(loadQueue, 300); }
          if (!isOwner && (!wasRunning || auction.status !== 'running')) upcomingSoon();
          if (isOwner && auction.status === 'running') renderTools();
          if (auction.status === 'sold' && state.me && auction.leader.id === state.me.id) {
            sfx.win();
            refreshMe();
            // Si ya se mostró "¡ES TUYO!", el aviso llega al terminar la celebración.
            const t = document.createElement('div');
            t.className = 'toast-bid';
            t.textContent = '🏆 ¡Ganaste! Revisa tu bolsa o tus pedidos';
            setTimeout(() => { const stg = $('.stage'); if (!stg) return; if (!wasRunning) confetti(stg); stg.append(t); setTimeout(() => t.remove(), 2600); }, wasRunning ? 3500 : 0);
          }
          break;
        }
        case 'outbid':
          if (msg.showId === showId) {
            const t = document.createElement('div');
            t.className = 'toast-bid';
            t.textContent = `Te superaron · ${money(msg.amount)}`;
            sfx.outbid();
            $('.stage').append(t);
            setTimeout(() => t.remove(), 2600);
            if (navigator.vibrate) navigator.vibrate([40, 40, 40]);
          }
          break;
        case 'giveaway': upsertGiveaway(msg.giveaway); break;
        case 'chat-del': removeChat(msg.ids); break;
        case 'mods': if (msg.showId === showId) setMods(msg.mods); break;
        case 'bag': if (msg.showId === showId) setTimeout(loadBag, 200); break;
        case 'chat-timeout':
          if (msg.showId === showId) toast(`🔇 Un moderador te silenció en el chat por ${Math.max(1, Math.round((msg.until - Date.now()) / 60000))} min. Puedes seguir pujando y comprando.`, 'err', 6000);
          break;
        case 'reaction': floatReaction(msg.emoji); bump(1.5); break;
        case 'reactions': {
          // Llegan agrupadas: se reparten en el tiempo para que suban como una ráfaga natural.
          const list = Object.entries(msg.counts || {}).flatMap(([e, n]) => Array(Math.min(n, 6)).fill(e));
          list.slice(0, 14).forEach((e, i) => setTimeout(() => floatReaction(e), i * 70 + Math.random() * 60));
          bump(Math.min(6, list.length * 1.5));
          break;
        }
        case 'flash': flashSale = msg.flash; flashOffset = msg.flash.serverNow - Date.now(); renderFlash(true); if (isOwner) hudSoon(); break;
        case 'show': show = { ...show, ...msg.show }; afterStatus(); renderNotes(); chatbarHint(); syncWake(); break;
        case 'notes':
          if (msg.showId === showId) {
            const fresh = msg.notes && msg.notes !== show.notes;
            show.notes = msg.notes;
            if (fresh) notesOpen = true;
            renderNotes();
            if (fresh && !isOwner) { const n = $('.show-notes'); if (n) { n.classList.remove('flash-in'); void n.offsetWidth; n.classList.add('flash-in'); } }
          }
          break;
        case 'rtc': onRtc(msg); break;
        case 'rtc-peer-left':
          if (isOwner && peers.has(msg.cid)) { peers.get(msg.cid).close(); peers.delete(msg.cid); }
          if (!isOwner && msg.cid === hostCid) { showVideo(false); if (show.status === 'live') videoNote('📡 El vendedor se desconectó. En cuanto vuelva, el video regresa solo.'); }
          break;
        default:
      }
    }));
    rtJoin(showId);
    if (!isOwner && show.status === 'live') rtSend({ type: 'rtc', signal: { kind: 'want' } });

    // Notas del show: fijadas arriba del chat; el vendedor las edita y todos las ven al momento.
    let notesOpen = true;
    function renderNotes() {
      const el = $('#notes');
      if (!el) return;
      const txt = show.notes || '';
      if (!txt && !isOwner) { el.innerHTML = ''; return; }
      el.innerHTML = `<div class="show-notes ${notesOpen ? 'open' : ''}">
        <button class="sn-head" id="sn-t"><span>📌 Notas del show</span>${isOwner ? '<span class="sn-edit" id="sn-e">✏️ Editar</span>' : `<span class="sn-chev">${notesOpen ? '▾' : '▸'}</span>`}</button>
        ${notesOpen ? `<div class="sn-body">${txt ? esc(txt) : '<span class="muted">Agrega reglas, días de envío o lo que viene en el show. Todos lo verán al instante.</span>'}</div>` : ''}</div>`;
      $('#sn-t').onclick = (e) => {
        if (isOwner && e.target.closest('#sn-e')) return notesSheet();
        notesOpen = !notesOpen;
        renderNotes();
      };
    }
    function notesSheet() {
      const ns = sheet(`<h3>📌 Notas del show</h3><form class="stack" id="nf">
        <textarea class="in" name="n" maxlength="1000" rows="6" placeholder="Ej.: 📦 Envíos martes y viernes · 🎯 Pujas desde $50 · 🔥 Al final, sorteo de un sobre">${esc(show.notes || '')}</textarea>
        <div class="row small muted"><span class="grow">Se muestran fijadas a todos los espectadores.</span><span id="nc"></span></div>
        <button class="btn primary block">Publicar notas</button></form>`);
      const ta = $('textarea', ns.el);
      const count = () => { $('#nc', ns.el).textContent = `${ta.value.length}/1000`; };
      ta.oninput = count;
      count();
      $('#nf', ns.el).onsubmit = async (e) => {
        e.preventDefault();
        try {
          const r = await api('PUT', `/api/shows/${showId}/notes`, { notes: ta.value });
          show.notes = r.notes;
          notesOpen = true;
          renderNotes();
          ns.close();
          toast('📌 Notas publicadas', 'ok');
        } catch (err) { fail(err); }
      };
    }
    renderNotes();
    renderAuction();
    renderGiveaways();
    renderFlash();
    timers.push(setInterval(updateFlashTimer, 250));
    if (isOwner) {
      $('#hud').onclick = panelSheet;
      loadQueue();
      refreshHud();
      if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) detectFlip();
      timers.push(setInterval(() => { if (show.status === 'live') refreshHud(); }, 20000));
      if (query && query.get('cola')) { history.replaceState(null, '', `#/show/${showId}`); setTimeout(queueSheet, 300); }
    }
    afterStatus();

    // Reacciones flotantes
    const rb2 = $('#b-react');
    if (rb2) {
      rb2.onclick = () => { if (!requireLogin()) return; $('#rpick').hidden = !$('#rpick').hidden; };
      $$('#rpick [data-r]').forEach((b) => { b.onclick = async () => {
        floatReaction(b.dataset.r);
        try { await api('POST', `/api/shows/${showId}/react`, { emoji: b.dataset.r }); } catch (e) { if (e.status !== 429) fail(e); }
      }; });
    }

    // Mantener la pantalla encendida durante el show (si no, el celular se apaga y el vendedor deja de transmitir).
    let wake = null;
    async function syncWake() {
      const want = show.status === 'live' && document.visibilityState === 'visible';
      try {
        if (want && !wake && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
        else if (!want && wake) { const w = wake; wake = null; await w.release(); }
      } catch { wake = null; }
    }
    // El vendedor cambia de app: los espectadores ven un aviso; al volver, si el sistema cerró la cámara, se reabre sola.
    let awayAt = 0;
    async function onVisibility() {
      syncWake();
      if (!isOwner || show.status !== 'live') return;
      if (document.visibilityState === 'hidden') {
        if (localStream) { awayAt = Date.now(); rtSend({ type: 'rtc', broadcast: true, signal: { kind: 'host-away' } }); }
        return;
      }
      if (!awayAt) return;
      awayAt = 0;
      const dead = localStream && localStream.getTracks().some((t) => t.readyState === 'ended');
      if (dead) { stopCamera(); toast('📷 Reabriendo tu cámara…'); await startCamera(); } else if (localStream) rtSend({ type: 'rtc', broadcast: true, signal: { kind: 'host-back' } });
    }
    document.addEventListener('visibilitychange', onVisibility);
    offs.push(() => { document.removeEventListener('visibilitychange', onVisibility); if (wake) wake.release().catch(() => {}); wake = null; clearTimeout(upTimer); });
    syncWake();

    return () => {
      timers.forEach(clearInterval);
      offs.forEach((f) => f());
      if (localStream) stopCamera();
      if (meterStop) meterStop();
      peers.forEach((pc) => pc.close());
      rtLeave();
      document.body.classList.remove('immersive');
    };
  }

  function reportSheet(targetType, targetId, label) {
    if (!requireLogin()) return;
    const reasons = ['Artículos falsos o engañosos', 'No envió mi pedido', 'Acoso o lenguaje ofensivo', 'Contenido inapropiado', 'Otro'];
    const s = sheet(`<h3>Reportar ${esc(label)}</h3><form class="stack" id="rpf">
      <select class="in" name="r">${reasons.map((r) => `<option>${esc(r)}</option>`).join('')}</select>
      <textarea class="in" name="d" maxlength="400" placeholder="Cuéntanos qué pasó (opcional)"></textarea>
      <button class="btn live block">Enviar reporte</button></form>`);
    $('#rpf', s.el).onsubmit = async (e) => {
      e.preventDefault();
      const reason = [e.target.r.value, e.target.d.value.trim()].filter(Boolean).join(': ');
      try { await api('POST', '/api/reports', { targetType, targetId, reason }); s.close(); toast('Gracias. Nuestro equipo revisará el reporte.', 'ok'); } catch (err) { fail(err); }
    };
  }

  function userSheet(userId, username, canBan) {
    const s = sheet(`<h3>@${esc(username)}</h3><div class="list">
      <a class="item" href="#/u/${esc(username)}">${I.home}<span class="grow">Ver perfil</span>${I.chev}</a>
      ${canBan ? `<button class="item" id="ban" style="border:0;cursor:pointer;color:#ff8090;text-align:left">⛔<span class="grow">Bloquear de mis transmisiones</span></button>` : ''}
      <button class="item" id="rep" style="border:0;cursor:pointer;text-align:left">${I.flag}<span class="grow">Reportar usuario</span></button></div>`);
    $('#rep', s.el).onclick = () => { s.close(); reportSheet('user', userId, `a @${username}`); };
    const b = $('#ban', s.el);
    if (b) b.onclick = async () => {
      try { await api('POST', '/api/seller/bans', { userId, on: true }); s.close(); toast(`@${username} ya no podrá comentar, pujar ni comprar en tus shows`, 'ok'); } catch (err) { fail(err); }
    };
  }

  /** Estallido de corazoncitos al guardar en favoritos. */
  function heartBurst(el) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const b = document.createElement('span');
    b.className = 'heart-burst';
    b.innerHTML = Array.from({ length: 8 }, (_, i) => `<i style="--a:${i * 45}deg;--d:${(i % 2) * 60}ms">${i % 3 ? '♥' : '✦'}</i>`).join('');
    el.append(b);
    setTimeout(() => b.remove(), 900);
  }
  function confetti(root) {
    if (!root || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#8b6cff', '#ffc53d', '#ff3b4e', '#2fd18b', '#3b82f6', '#ffffff'];
    const box = document.createElement('div');
    box.className = 'confetti';
    for (let i = 0; i < 70; i++) {
      const p = document.createElement('i');
      p.style.left = `${Math.random() * 100}%`;
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = `${Math.random() * 0.5}s`;
      p.style.animationDuration = `${1.8 + Math.random() * 1.4}s`;
      p.style.setProperty('--x', `${(Math.random() - 0.5) * 160}px`);
      p.style.setProperty('--r', `${Math.random() * 720}deg`);
      box.append(p);
    }
    root.append(box);
    setTimeout(() => box.remove(), 3800);
  }

  /** Flujo de compra directa (con cantidad). */
  function buyFlow(l, showId) {
    if (!requireLogin()) return;
    const s = sheet(`<h3>Comprar ahora</h3>
      <div class="item"><div class="thumb">${thumb(l.image)}</div><div class="grow"><div class="t">${esc(l.title)}</div><div class="small muted">${esc(l.condition)}</div><b>${money(l.price)}</b></div></div>
      <form class="stack" id="bf" style="margin-top:14px">
        ${l.quantity > 1 ? `<label class="f">Cantidad<input class="in" type="number" name="q" min="1" max="${l.quantity}" value="1"></label>` : '<input type="hidden" name="q" value="1">'}
        <p class="small muted">Se agrega a tus pedidos por pagar. Puedes juntar varias compras del mismo show y pagar un solo envío.</p>
        <button class="btn primary block">Confirmar compra</button></form>`);
    $('#bf', s.el).onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('POST', `/api/listings/${l.id}/buy`, { quantity: Number(e.target.q.value), showId });
        s.close();
        await refreshMe();
        const t = toast('🛒 ¡Listo! Toca aquí para pagar', 'ok', 5000);
        t.style.cursor = 'pointer';
        t.onclick = () => go('#/pedidos');
      } catch (err) { fail(err); }
    };
  }

  async function pageListing({ params }) {
    const d = await api('GET', `/api/listings/${params[0]}`);
    const l = d.listing;
    if (l.status === 'available') recent.add(l.id);
    const mine = state.me && state.me.id === d.seller.id;
    view.innerHTML = `${pageHead('Artículo')}
      <div class="section">${gallery(l.images, l.category)}
      <div class="row" style="margin-top:16px;align-items:flex-start"><h2 class="grow" style="margin:0 0 4px;display:block">${esc(l.title)}</h2>
        <button class="fav-btn" id="lshare" aria-label="Compartir">${I.share}</button>
        ${mine ? '' : `<button class="fav-btn ${d.favorited ? 'on' : ''}" id="fav" aria-pressed="${d.favorited}" aria-label="Guardar en favoritos">${I.heart}<span>${d.favorites || ''}</span></button>`}</div>
      ${d.auction ? '<div class="tauc" id="tauc"></div>' : `<div class="big-price">${money(l.price)}</div>`}
      <div class="row small muted" style="margin:6px 0 14px"><span class="pill">${esc(l.condition)}</span><span>${esc(l.category)}</span><span>· ${l.quantity} disponible${l.quantity === 1 ? '' : 's'}</span></div>
      ${d.liveShow ? `<a class="item" href="#/show/${d.liveShow.id}" style="border:1px solid var(--live)"><span class="pill live">EN VIVO</span><div class="grow ellipsis">${esc(d.liveShow.title)}</div>${I.chev}</a>` : ''}
      ${l.description ? `<p style="white-space:pre-wrap">${esc(l.description)}</p>` : ''}
      <a class="item" href="#/u/${esc(d.seller.username)}" style="margin:14px 0">${avatar(d.seller, 'md')}<div class="grow"><div class="t">${esc(d.seller.displayName)}</div><div class="small muted">@${esc(d.seller.username)} · ${d.sellerStats.rating ? `★ ${d.sellerStats.rating} · ` : ''}${pl(d.sellerStats.sales, 'venta', 'ventas')}</div></div>${I.chev}</a>
      ${badgesRow(d.sellerBadges)}
      <div class="meta">${I.box}<span>Envío nacional ${money(d.shippingCost)}${d.freeShippingMin ? ` · <b class="free-ship">🚚 gratis desde ${money(d.freeShippingMin)}</b>` : ''}</span></div>
      ${d.pickupLocation ? `<div class="meta">${I.home}<span>Entrega en persona: ${esc(d.pickupLocation)}</span></div>` : ''}
      <div style="height:16px"></div>
      ${d.auction ? '' : mine ? `<a class="btn ghost block" href="#/tienda/publicar/${l.id}">Editar publicación</a>${l.status === 'available' ? '<button class="btn gold block" id="tstart" style="margin-top:8px">⏳ Subastar por tiempo</button>' : ''}`
        : l.status === 'available' && l.allowBuyNow ? '<button class="btn primary block" id="buy">Comprar ahora</button>' : '<button class="btn block" disabled>No disponible</button>'}
      ${mine && d.pendingOffers ? `<a class="btn ghost block" href="#/ofertas" style="margin-top:8px">💬 Tienes ${d.pendingOffers} oferta${d.pendingOffers === 1 ? '' : 's'} por responder</a>` : ''}
      ${!mine && l.status === 'available' && l.allowBuyNow ? (d.myOffer ? `<div class="offer-state ${d.myOffer.status}">
          ${d.myOffer.status === 'countered' ? `<div class="grow"><b>↩️ Te contraofrecen ${money(d.myOffer.counterAmount)}</b><div class="small muted">Tu oferta: ${money(d.myOffer.amount)} · vence ${esc(fmtDate(d.myOffer.expiresAt))}</div></div><button class="btn primary sm" data-oa="accept">Aceptar</button>`
            : `<div class="grow"><b>💬 Ofreciste ${money(d.myOffer.amount)}</b><div class="small muted">Esperando al vendedor · vence ${esc(fmtDate(d.myOffer.expiresAt))}</div></div>`}
          <button class="btn ghost sm" data-oa="withdraw">Retirar</button></div>`
        : '<button class="btn ghost block" id="offer" style="margin-top:8px">💬 Hacer una oferta</button>') : ''}
      ${mine ? '' : `<div class="trust">
        <div><span class="ic">🔒</span><b>Pago seguro</b>Con Stripe; nunca vemos tu tarjeta</div>
        <div><span class="ic">🛡️</span><b>Compra protegida</b>El vendedor cobra cuando recibes</div>
        <div><span class="ic">💬</span><b>Soporte real</b>Reporta un problema y pausamos el pago</div>
      </div>`}
      </div>`;
    bindBack();
    const b = $('#buy');
    if (b) b.onclick = () => buyFlow(l, d.liveShow && d.liveShow.id);
    $('#lshare').onclick = () => shareLink(`/a/${l.id}`, l.title, `${l.title} por ${money(l.price)} en Remate Live`);
    const ob = $('#offer');
    if (ob) ob.onclick = () => offerSheet(l, () => router());
    $$('[data-oa]').forEach((x) => { x.onclick = async () => {
      try {
        const r = await api('POST', `/api/offers/${d.myOffer.id}/action`, { action: x.dataset.oa });
        if (x.dataset.oa === 'accept') { toast('🤝 ¡Trato hecho!', 'ok'); go(`#/pedido/${r.orderId}`); } else { toast('Oferta retirada'); router(); }
      } catch (e) { fail(e); }
    }; });
    bindGallery(view);
    const fv = $('#fav');
    if (fv) fv.onclick = async () => {
      if (!requireLogin()) return;
      const on = !fv.classList.contains('on');
      try {
        const r = await api('POST', `/api/listings/${l.id}/favorite`, { on });
        fv.classList.toggle('on', on);
        fv.setAttribute('aria-pressed', String(on));
        fv.querySelector('span').textContent = r.favorites || '';
        if (on) { fv.classList.add('pop'); setTimeout(() => fv.classList.remove('pop'), 500); heartBurst(fv); toast('Guardado en favoritos 💜'); }
      } catch (e) { fail(e); }
    };
    const ts = $('#tstart');
    if (ts) ts.onclick = () => timedAuctionSheet(l);
    if (d.auction) return timedAuctionBlock(d, l);
  }

  /** Vendedor: pone una publicación en subasta de 1 hora a 7 días. */
  function timedAuctionSheet(l) {
    const opts = [[1, '1 hora'], [6, '6 horas'], [24, '1 día'], [72, '3 días'], [168, '7 días']];
    const s = sheet(`<h3>⏳ Subastar por tiempo</h3>
      <p class="small muted" style="margin-top:0">Pon <b>${esc(l.title)}</b> en subasta aunque no estés transmitiendo. Termina sola y se cobra al ganador como en un show. Si alguien puja en los últimos 2 minutos, se alarga 2 minutos más.</p>
      <form class="stack" id="tf"><label class="f">Puja inicial<div class="money-in"><input class="in" name="start" inputmode="decimal" value="${esc(centsToInput(l.startBid || Math.max(100, Math.round(l.price / 2))))}" required></div></label>
        <div class="small muted">Duración</div><div class="chips" style="padding:0;flex-wrap:wrap;overflow:visible" id="tdur">${opts.map(([h, t]) => `<button type="button" class="chip ${h === 24 ? 'on' : ''}" data-h="${h}">${t}</button>`).join('')}</div>
        <details class="t-extra"><summary>Opciones avanzadas: reserva y Cómpralo ya</summary>
          <div class="two" style="margin-top:10px"><label class="f">Precio de reserva<div class="money-in"><input class="in" name="reserve" inputmode="decimal" placeholder="Opcional"></div></label>
          <label class="f">Cómpralo ya<div class="money-in"><input class="in" name="buynow" inputmode="decimal" placeholder="Opcional"></div></label></div>
          <p class="small muted" style="margin:6px 0 0"><b>Reserva:</b> lo mínimo en que aceptas venderlo; nadie ve el monto, solo si ya se alcanzó. <b>Cómpralo ya:</b> alguien puede llevárselo al instante a ese precio mientras no haya pujas.</p>
        </details>
        <button class="btn gold block">Iniciar subasta</button></form>`);
    let hours = 24;
    $$('[data-h]', s.el).forEach((c) => { c.onclick = () => { hours = Number(c.dataset.h); $$('[data-h]', s.el).forEach((x) => x.classList.toggle('on', x === c)); }; });
    $('#tf', s.el).onsubmit = async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button.gold');
      btn.disabled = true;
      try {
        const opt = (v) => (String(v || '').trim() ? toCents(v) : undefined);
        await api('POST', `/api/listings/${l.id}/timed-auction`, { startBid: toCents(e.target.start.value), hours, reserve: opt(e.target.reserve.value), buyNow: opt(e.target.buynow.value) });
        s.close(); sfx.mine && sfx.mine(); toast('⏳ ¡Subasta iniciada! Avisamos a quien lo tenía en favoritos.', 'ok', 4000);
        router();
      } catch (err) { btn.disabled = false; fail(err); }
    };
  }

  /** Bloque en vivo de una subasta por tiempo dentro de la página del artículo. */
  function timedAuctionBlock(d, l) {
    let auc = d.auction;
    let myAuto = d.myAutoBid || null;
    let off = auc.serverNow - Date.now();
    let shown = auc.currentBid ?? auc.startBid;
    const mine = state.me && state.me.id === d.seller.id;
    const el = $('#tauc');
    const left = () => auc.endsAt - (Date.now() + off);
    function render(bump) {
      if (!el.isConnected) return;
      const running = auc.status === 'running';
      const price = auc.currentBid ?? auc.startBid;
      const leading = state.me && auc.leader && auc.leader.id === state.me.id;
      el.className = `tauc ${running ? '' : 'done'} ${leading ? 'leading' : ''}`;
      const reservePill = auc.hasReserve ? (auc.reserveMet ? '<span class="pill ok">✅ Reserva alcanzada</span>' : '<span class="pill warn">🔒 Reserva no alcanzada</span>') : '';
      el.innerHTML = `<div class="tauc-top"><span class="row" style="gap:6px;flex-wrap:wrap"><span class="pill gold">⏳ Subasta</span>${reservePill}</span><span class="small muted" style="text-align:right">${running ? `Termina ${esc(fmtDate(auc.endsAt))}` : 'Terminada'}</span></div>
        <div class="tauc-mid"><div><div class="small muted">${auc.currentBid == null ? 'Puja inicial' : 'Puja actual'}</div><div class="big-price" id="tprice">${money(shown)}</div></div>
          <div class="tauc-left ${running && left() < 3600000 ? 'soon' : ''}" id="tleft">${running ? fmtLeft(left()) : '🔨'}</div></div>
        <div class="small" style="margin:2px 0 10px">${!running ? (auc.status === 'sold' ? `🏆 Vendido a @${esc(auc.leader.username)} por ${money(price)}` : 'Terminó sin pujas')
          : leading ? '<b class="ok-t">🎉 Vas ganando</b>' : auc.leader ? `@${esc(auc.leader.username)} va ganando` : 'Nadie ha pujado: ¡sé el primero!'} · ${auc.bidCount} puja${auc.bidCount === 1 ? '' : 's'}</div>
        ${running && !mine && auc.buyNow ? `<button class="btn gold block" id="tbuynow" style="margin-bottom:8px">⚡ Cómpralo ya por ${money(auc.buyNow)}</button>` : ''}
        ${running && !mine ? `<div class="btns"><button class="btn primary" id="tbid">Pujar ${money(auc.minNext)}</button><button class="btn ghost" id="tother" style="flex:0 0 auto">Otra cantidad</button></div>
          <button class="btn ghost block" id="tauto" style="margin-top:8px">${myAuto ? `⚡ Puja automática hasta ${money(myAuto.max)} · cambiar` : '⚡ Puja automática (pujamos por ti)'}</button>` : ''}
        ${running && mine ? '<p class="small muted" style="margin:0">Es tu subasta: te avisamos con cada puja y al terminar.</p>' : ''}`;
      if (bump && price !== shown) { rollMoney($('#tprice', el), shown, price); el.classList.remove('bumped'); void el.offsetWidth; el.classList.add('bumped'); }
      shown = price;
      const b = $('#tbid', el);
      if (b) b.onclick = () => bid(auc.minNext);
      const o = $('#tother', el);
      if (o) o.onclick = () => {
        const s = sheet(`<h3>Tu puja</h3><form class="stack" id="tof"><div class="money-in"><input class="in" name="a" inputmode="decimal" value="${esc(centsToInput(auc.minNext))}" required></div>
          <p class="small muted">Mínimo ${money(auc.minNext)}. Una puja es un compromiso de compra.</p><button class="btn primary block">Pujar</button></form>`);
        $('#tof', s.el).onsubmit = (e) => { e.preventDefault(); s.close(); bid(toCents(e.target.a.value)); };
      };
      const a = $('#tauto', el);
      if (a) a.onclick = () => autoSheet();
      const bn = $('#tbuynow', el);
      if (bn) bn.onclick = () => buyNowNow();
    }
    async function buyNowNow() {
      if (!requireLogin()) return;
      const s = sheet(`<h3>⚡ Cómpralo ya</h3><p>Te llevas <b>${esc(auc.title)}</b> por <b>${money(auc.buyNow)}</b> + envío y la subasta termina al instante.</p>
        <button class="btn gold block" id="bnok">Comprar por ${money(auc.buyNow)}</button>`);
      $('#bnok', s.el).onclick = async () => {
        try {
          const r = await api('POST', `/api/auctions/${auc.id}/buy-now`);
          s.close(); auc = r; render(true); sfx.win && sfx.win();
          toast('🎉 ¡Es tuyo! Revisa tu pedido.', 'ok', 5000);
          setTimeout(() => go('#/pedidos'), 1200);
        } catch (err) {
          s.close();
          if (err.code === 'card_required' || err.code === 'address_required') return cardSheet({ reason: err.message, onDone: () => buyNowNow() });
          fail(err);
        }
      };
    }
    async function bid(amount) {
      if (!requireLogin()) return;
      if (!Number.isFinite(amount)) return toast('Monto inválido', 'err');
      try {
        const r = await api('POST', `/api/auctions/${auc.id}/bid`, { amount });
        if (navigator.vibrate) navigator.vibrate(30);
        auc = r; off = r.serverNow - Date.now(); render(true); sfx.mine();
        toast(r.leader && r.leader.id === state.me.id ? '🔨 ¡Vas ganando!' : '⚡ Otra puja automática respondió más alto', r.leader && r.leader.id === state.me.id ? 'ok' : 'err');
      } catch (e) {
        if (e.code === 'card_required' || e.code === 'address_required') return cardSheet({ reason: e.message, onDone: () => bid(amount) });
        const fresh = e.data && e.data.auction;
        if (fresh && fresh.id === auc.id) { auc = fresh; off = fresh.serverNow - Date.now(); render(true); }
        if (e.code === 'bid_too_low' && fresh) { if (navigator.vibrate) navigator.vibrate([20, 30, 20]); return toast(`⚡ Alguien pujó primero · ahora ${money(fresh.minNext)}`, 'err', 2400); }
        if (e.code === 'already_leading') return toast('🔨 Ya vas ganando', 'ok', 1800);
        fail(e);
      }
    }
    function autoSheet() {
      if (!requireLogin()) return;
      const base = auc.minNext;
      const s = sheet(`<h3>⚡ Puja automática</h3>
        <p class="small muted" style="margin-top:0">Dinos lo máximo que pagarías. Pujamos por ti con el mínimo necesario cada vez que alguien te supere, <b>sin pasar de tu máximo</b>, aunque no estés conectado. Nadie ve tu máximo.</p>
        <form class="stack" id="taf"><div class="money-in"><input class="in" name="a" inputmode="decimal" value="${esc(centsToInput(myAuto ? myAuto.max : Math.ceil((base * 1.5) / 5000) * 5000))}" required></div>
        <button class="btn primary block">Activar hasta este monto</button>${myAuto ? '<button type="button" class="btn ghost block" id="tacancel">Desactivar</button>' : ''}</form>`);
      $('#taf', s.el).onsubmit = async (e) => {
        e.preventDefault();
        try {
          const r = await api('PUT', `/api/auctions/${auc.id}/auto`, { max: toCents(e.target.a.value) });
          s.close(); myAuto = r.autoBid; auc = r.auction; off = r.auction.serverNow - Date.now(); render(true); sfx.mine();
          toast(r.auction.leader && r.auction.leader.id === state.me.id ? '⚡ Vas ganando con tu puja automática' : '⚡ Activa: alguien tiene un máximo mayor', 'ok', 4000);
        } catch (err) {
          if (err.code === 'card_required' || err.code === 'address_required') { s.close(); return cardSheet({ reason: err.message, onDone: () => autoSheet() }); }
          fail(err);
        }
      };
      const c = $('#tacancel', s.el);
      if (c) c.onclick = async () => { try { await api('DELETE', `/api/auctions/${auc.id}/auto`); myAuto = null; s.close(); render(); toast('Puja automática desactivada'); } catch (err) { fail(err); } };
    }
    render();
    // Tiempo real: la sala interna de la subasta (no es una transmisión).
    rtJoin(auc.showId);
    const offRt = rtOn((msg) => {
      if (msg.type === '_open') rtJoin(auc.showId);
      else if (msg.type === 'auction' && msg.auction && msg.auction.id === auc.id) {
        const before = auc.leader && auc.leader.id;
        auc = msg.auction; off = auc.serverNow - Date.now();
        if (auc.status === 'running' && before && state.me && before === state.me.id && (!auc.leader || auc.leader.id !== state.me.id)) { sfx.outbid && sfx.outbid(); toast('😮 Te superaron', 'err'); }
        if (auc.status === 'sold' && auc.leader && state.me && auc.leader.id === state.me.id) { sfx.win && sfx.win(); toast('🏆 ¡Ganaste la subasta!', 'ok', 5000); }
        render(true);
      }
    });
    let refetching = false;
    const t = setInterval(async () => {
      const lt = $('#tleft', el);
      if (!lt || auc.status !== 'running') return;
      const ms = left();
      lt.textContent = fmtLeft(ms);
      lt.classList.toggle('soon', ms < 3600000);
      lt.classList.toggle('final', ms < 60000);
      if (ms < -3000 && !refetching) {
        // Por si se perdió el aviso de cierre: se consulta el estado real.
        refetching = true;
        try { const r = await api('GET', `/api/listings/${l.id}`); if (!r.auction || r.auction.id !== auc.id) { router(); return; } auc = r.auction; render(); } catch { /* se reintenta */ }
        refetching = false;
      }
    }, 1000);
    return () => { clearInterval(t); offRt(); rtLeave(); };
  }

  /** Carrusel de fotos con puntos y vista ampliada. */
  function gallery(images, cat) {
    if (!images || !images.length) return `<div class="gallery empty">${cat ? thumb(null, cat) : I.photo}</div>`;
    return `<div class="gallery"><div class="g-track">${images.map((src, i) => `<button class="g-slide" data-i="${i}" aria-label="Ver foto ${i + 1}"><img src="${esc(src)}" alt="" ${i ? 'loading="lazy"' : ''}></button>`).join('')}</div>
      ${images.length > 1 ? `<div class="g-dots">${images.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div><span class="g-count">1/${images.length}</span>` : ''}</div>`;
  }
  function bindGallery(root) {
    const g = $('.gallery', root);
    if (!g || g.classList.contains('empty')) return;
    const track = $('.g-track', g);
    const slides = $$('.g-slide', g);
    const dots = $$('.g-dots i', g);
    track.addEventListener('scroll', () => {
      const i = Math.round(track.scrollLeft / track.clientWidth);
      dots.forEach((d, k) => d.classList.toggle('on', k === i));
      const c = $('.g-count', g);
      if (c) c.textContent = `${i + 1}/${slides.length}`;
    }, { passive: true });
    slides.forEach((sl) => { sl.onclick = () => lightbox(slides.map((x) => $('img', x).src), Number(sl.dataset.i)); });
  }
  function lightbox(srcs, start) {
    let i = start;
    const el = document.createElement('div');
    el.className = 'lightbox';
    el.innerHTML = `<img alt=""><button class="lb-x" aria-label="Cerrar">${I.close}</button>${srcs.length > 1 ? `<button class="lb-prev" aria-label="Anterior">${I.back}</button><button class="lb-next" aria-label="Siguiente">${I.chev}</button>` : ''}`;
    const img = $('img', el);
    const show = () => { img.src = srcs[i]; img.classList.remove('zoom'); };
    show();
    img.onclick = (e) => { e.stopPropagation(); img.classList.toggle('zoom'); };
    el.onclick = (e) => { if (e.target === el) el.remove(); };
    $('.lb-x', el).onclick = () => el.remove();
    const p = $('.lb-prev', el);
    if (p) { p.onclick = (e) => { e.stopPropagation(); i = (i - 1 + srcs.length) % srcs.length; show(); }; $('.lb-next', el).onclick = (e) => { e.stopPropagation(); i = (i + 1) % srcs.length; show(); }; }
    document.body.append(el);
  }

  async function pageProfile({ params }) {
    const d = await api('GET', `/api/users/${encodeURIComponent(params[0])}`);
    const u = d.user;
    const mine = state.me && state.me.id === u.id;
    view.innerHTML = `${pageHead(`@${u.username}`)}
      <div class="profile-banner" style="${d.banner ? `background-image:url('${esc(d.banner)}')` : ''}"></div>
      <div class="store-head with-banner">${avatar(u, 'lg')}<h2>${esc(u.displayName)}</h2><div class="muted">@${esc(u.username)}</div>
        ${u.bio ? `<p>${esc(u.bio)}</p>` : ''}
        ${badgesRow(d.badges)}${d.freeShippingMin ? `<div class="small free-ship" style="margin-top:6px">🚚 Envío gratis en compras desde ${money(d.freeShippingMin)}</div>` : ''}
        <div class="profile-stats"><div><b>${d.stats.followers}</b><span class="small muted">Seguidores</span></div><div><b>${d.stats.sales}</b><span class="small muted">Ventas</span></div><div><b>${d.stats.rating ? `★ ${d.stats.rating}` : '—'}</b><span class="small muted">${pl(d.stats.reviews, 'reseña', 'reseñas')}</span></div></div>
        ${d.pickupLocation ? `<div class="meta" style="justify-content:center">${I.home}<span>Entrega en ${esc(d.pickupLocation)}</span></div>` : ''}
        <div class="btns" style="margin-top:12px">${mine ? '<a class="btn ghost" href="#/cuenta">Editar perfil</a><a class="btn primary" href="#/tienda">Mi tienda</a>'
          : `<button class="btn ${d.isFollowing ? 'ghost' : 'primary'}" id="fol">${d.isFollowing ? 'Siguiendo' : 'Seguir'}</button><a class="btn ghost" href="#/mensajes/${u.id}">Mensaje</a><button class="btn ghost" id="rep" style="flex:0 0 46px" aria-label="Reportar">${I.flag}</button>`}</div>
      </div>
      <div class="section"><h2>Transmisiones</h2></div>
      ${d.shows.length ? `<div class="grid">${d.shows.map(showCard).join('')}</div>` : `<div class="section">${empty('Sin transmisiones próximas', I.cal)}</div>`}
      ${timedRail(d.timedAuctions, '⏳ Subastas abiertas')}
      <div class="section"><h2>Tienda</h2></div>
      ${d.listings.length ? `<div class="pgrid">${d.listings.map(productCard).join('')}</div>` : `<div class="section">${empty('Sin artículos a la venta')}</div>`}
      ${d.reviews.length ? `<div class="section"><h2>Reseñas</h2><div class="list">${d.reviews.map((r) => `<div class="item"><div class="grow"><div class="stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div>${r.comment ? `<div>${esc(r.comment)}</div>` : ''}<div class="small muted">@${esc(r.username)} · ${ago(r.createdAt)}</div></div></div>`).join('')}</div></div>` : ''}`;
    bindBack();
    const rp = $('#rep');
    if (rp) rp.onclick = () => reportSheet('user', u.id, `a @${u.username}`);
    const f = $('#fol');
    if (f) f.onclick = async () => {
      if (!requireLogin()) return;
      const on = f.textContent !== 'Siguiendo';
      try { await api(on ? 'POST' : 'DELETE', `/api/users/${u.id}/follow`); f.textContent = on ? 'Siguiendo' : 'Seguir'; f.className = `btn ${on ? 'ghost' : 'primary'}`; } catch (e) { fail(e); }
    };
    return tickEnds();
  }

  // ─────────── Pedidos (comprador) ───────────
  let ordersTab = 'pay';
  /** Mis pujas: subastas abiertas (ganando / te superaron), ganadas y perdidas de los últimos 30 días. */
  async function pageMyBids() {
    if (!requireLogin()) return undefined;
    view.innerHTML = `${pageHead('Mis pujas')}<div class="section">${skeletonGrid(2)}</div>`;
    bindBack();
    let r;
    try { r = await api('GET', '/api/me/bids'); } catch (e) { fail(e); return undefined; }
    const off = (a) => a.serverNow - Date.now();
    const row = (a) => {
      const price = a.currentBid ?? a.startBid;
      const badge = { winning: '<span class="pill ok">Vas ganando</span>', outbid: '<span class="pill warn">Te superaron</span>', won: '<span class="pill ok">Ganaste</span>', lost: '<span class="pill">No ganaste</span>' }[a.state];
      const sub = a.state === 'winning' || a.state === 'outbid'
        ? `Tu puja: ${money(a.myBid)}${a.myAuto ? ` · automática hasta ${money(a.myAuto)}` : ''} · <b class="bid-left" data-ends="${a.endsAt}" data-off="${off(a)}">⏳ ${fmtLeft(a.endsAt - a.serverNow)}</b>`
        : a.state === 'won' ? `Pagaste ${money(price)}${a.orderStatus === 'pending_payment' ? ' · <b class="warn-t">falta pagar</b>' : ''}` : `Tu puja: ${money(a.myBid)} · se vendió en ${money(price)}`;
      const href = a.state === 'won' && a.orderId ? `#/pedido/${a.orderId}` : a.link;
      const cta = a.state === 'outbid' ? `<span class="btn primary sm">Pujar</span>` : a.state === 'won' && a.orderStatus === 'pending_payment' ? '<span class="btn primary sm">Pagar</span>' : I.chev;
      return `<a class="item bid-item ${a.state}" href="${esc(href)}"><div class="thumb">${thumb(small(a.image), a.category)}</div>
        <div class="grow" style="min-width:0"><div class="t ellipsis">${esc(a.title)}</div><div class="row" style="gap:6px;margin:2px 0">${badge}<b>${money(price)}</b><span class="small muted">${a.timed ? '⏳ Por tiempo' : '🔴 En vivo'}</span></div>
        <div class="small muted">${sub}</div></div>${cta}</a>`;
    };
    const sec = (title, list, msg) => `<h2>${title}${list.length ? ` <span class="muted small">${list.length}</span>` : ''}</h2>${list.length ? `<div class="list">${list.map(row).join('')}</div>` : `<p class="small muted">${msg}</p>`}`;
    const outbid = r.active.filter((a) => a.state === 'outbid').length;
    view.innerHTML = `${pageHead('Mis pujas')}<div class="section">
      ${outbid ? `<div class="notice warn" style="margin-bottom:12px">⚠️ Te superaron en ${pl(outbid, 'subasta', 'subastas')}. Toca <b>Pujar</b> para recuperarla.</div>` : ''}
      ${sec('Abiertas', r.active, 'No tienes pujas en subastas abiertas. Entra a un live o a "Terminan pronto" en Explorar.')}
      ${sec('Ganadas', r.won, 'Aún no ganas subastas en los últimos 30 días.')}
      ${sec('No ganadas', r.lost, 'Nada por aquí.')}
      <p class="small muted">Solo tú ves tus pujas y tu máximo automático.</p></div>`;
    bindBack();
    const stop = tickEnds();
    // Se actualiza sola mientras está abierta.
    const off2 = rtOn((m) => { if (m.type === 'outbid' || (m.type === 'notification' && /subasta|Ganaste|superaron/i.test(m.notification.body))) { stop(); off2(); pageMyBids(); } });
    return () => { stop(); off2(); };
  }

  async function pageOrders({ query } = {}) {
    if (!requireLogin()) return;
    const paid = query && query.get('pago');
    const cancelled = query && query.get('pago_cancelado');
    if (paid || cancelled) {
      history.replaceState(null, '', '#/pedidos');
      try {
        if (paid) {
          const p = await api('POST', `/api/payments/${encodeURIComponent(paid)}/sync`);
          if (p.status === 'paid') { toast('✅ ¡Pago confirmado! El vendedor ya está preparando tu pedido.', 'ok', 6000); ordersTab = 'active'; }
          else if (p.status === 'processing') toast('🧾 Pago pendiente: se confirmará cuando pagues en OXXO.', '', 7000);
          else if (p.status === 'review') toast('Tu pago está en revisión. Te avisaremos.', '', 7000);
          else toast('El pago no se completó. Puedes intentarlo de nuevo.', 'err');
        } else {
          await api('POST', `/api/payments/${encodeURIComponent(cancelled)}/cancel`);
          toast('Pago cancelado. Tus pedidos siguen guardados.');
        }
        await refreshMe();
      } catch (e) { fail(e); }
    }
    const page = await api('GET', `/api/orders?group=${ordersTab}`);
    const counts = page.counts || {};
    const labels = { pay: 'Por pagar', active: 'En proceso', done: 'Entregados', cancelled: 'Cancelados' };
    view.innerHTML = `<div class="pagehead"><h1 style="padding-left:6px">Mis pedidos</h1><a class="btn ghost sm" href="#/pujas">🔨 Mis pujas</a></div>
      <div class="chips">${Object.keys(labels).map((k) => `<button class="chip ${k === ordersTab ? 'on' : ''}" data-t="${k}">${labels[k]}${counts[k] ? ` · ${counts[k]}` : ''}</button>`).join('')}</div>
      <div class="section" id="ol"></div>`;
    $$('.chips .chip').forEach((b) => { b.onclick = () => { ordersTab = b.dataset.t; pageOrders(); }; });
    if (state.me.strikes) {
      $('#ol').insertAdjacentHTML('beforebegin', `<div class="section" style="padding-bottom:0"><div class="item" style="border:1px solid #6b2a33"><span class="pill bad">${state.me.strikes} falta${state.me.strikes > 1 ? 's' : ''}</span><div class="grow small">Pedidos cancelados por falta de pago. Con ${3} faltas tu cuenta ya no puede pujar ni comprar.</div></div></div>`);
    }
    const list = page.items;
    const el = $('#ol');
    if (!list.length) { el.innerHTML = empty(ordersTab === 'pay' ? 'No tienes pagos pendientes' : 'Nada por aquí'); return; }
    if (ordersTab !== 'pay') {
      el.innerHTML = `<div class="stack" id="ostack">${list.map((o) => orderRow(o)).join('')}</div>`;
      bindOrderActions(el, pageOrders);
      loadMore(el, page.more, list, (before) => api('GET', `/api/orders?group=${ordersTab}&before=${before}`), (rows) => rows.map((o) => orderRow(o)).join(''), pageOrders);
      return;
    }
    if (ordersTab === 'pay') {
      // Agrupar por vendedor + transmisión para el envío combinado
      const byGroup = new Map();
      list.forEach((o) => { const k = `${o.seller.id}:${o.showId || 'o' + o.id}`; if (!byGroup.has(k)) byGroup.set(k, []); byGroup.get(k).push(o); });
      el.innerHTML = `<div class="stack">${[...byGroup.values()].map((g) => `<div class="group">
          <div class="group-h">${avatar(g[0].seller, 'sm')}<span class="grow ellipsis">@${esc(g[0].seller.username)}${g[0].showTitle ? ` · ${esc(g[0].showTitle)}` : ''}</span></div>
          ${g.map((o) => orderRow(o, true)).join('')}</div>`).join('')}</div>
        <div style="height:12px"></div><button class="btn primary block" id="paysel">Pagar seleccionados</button>`;
      const sync = () => {
        const sel = list.filter((o) => { const c = $(`[data-sel="${o.id}"]`); return c && c.checked && !c.disabled; });
        const sub = sel.reduce((t, o) => t + o.subtotal, 0);
        $('#paysel').textContent = sel.length ? `Pagar ${sel.length} · ${money(sub)} + envío` : 'Selecciona pedidos';
        $('#paysel').disabled = !sel.length;
      };
      $$('[data-sel]').forEach((c) => { c.onchange = sync; });
      sync();
      $('#paysel').onclick = () => checkout(list.filter((o) => { const c = $(`[data-sel="${o.id}"]`); return c && c.checked && !c.disabled; }));
    }
    bindOrderActions(el, pageOrders);
  }

  /**
   * Paginación por cursor: agrega un botón "Cargar más" (y lo pulsa solo al acercarse al final)
   * que trae la siguiente página con `before=<último id>` y la añade sin repintar lo demás.
   */
  function loadMore(root, more, list, fetchPage, render, reload) {
    if (!more) return;
    const stack = $('.stack', root);
    const btn = document.createElement('button');
    btn.className = 'btn ghost block load-more';
    btn.textContent = 'Cargar más';
    root.appendChild(btn);
    let busy = false;
    const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) btn.click(); }, { rootMargin: '400px' }) : null;
    btn.onclick = async () => {
      if (busy) return;
      busy = true; btn.disabled = true; btn.innerHTML = '<span class="spin-sm"></span> Cargando…';
      try {
        const r = await fetchPage(list[list.length - 1].id);
        list.push(...r.items);
        const tmp = document.createElement('div');
        tmp.innerHTML = render(r.items);
        [...tmp.children].forEach((c, i) => { c.style.setProperty('--i', Math.min(i, 8)); c.classList.add('fade-in'); stack.appendChild(c); });
        bindOrderActions(root, reload);
        if (!r.more) { if (io) io.disconnect(); btn.remove(); return; }
        btn.textContent = 'Cargar más';
      } catch (e) { fail(e); btn.textContent = 'Reintentar'; }
      busy = false; btn.disabled = false;
    };
    if (io) io.observe(btn);
  }

  function orderRow(o, selectable = false) {
    const [label, kind] = STATUS[o.status];
    const me = state.me;
    const asBuyer = me && o.buyer.id === me.id;
    const other = asBuyer ? o.seller : o.buyer;
    const actions = [];
    if (asBuyer) {
      if (o.status === 'pending_payment') actions.push(`<button class="btn ghost sm" data-act="cancel" data-id="${o.id}">Cancelar</button>`);
      if (o.status === 'shipped' || (o.status === 'paid' && o.fulfillment === 'pickup')) actions.push(`<button class="btn primary sm" data-act="deliver" data-id="${o.id}">Ya lo recibí</button>`);
      if (o.status === 'delivered' && !o.review) actions.push(`<button class="btn gold sm" data-act="review" data-id="${o.id}">Calificar</button>`);
      if (o.lateShipment) actions.push(`<button class="btn live sm" data-act="cancel-late" data-id="${o.id}">Cancelar y reembolsar</button>`);
    }
    if (o.trackingUrl && o.status === 'shipped') actions.push(`<a class="btn ghost sm" href="${esc(o.trackingUrl)}" target="_blank" rel="noopener noreferrer">${I.truck}Rastrear</a>`);
    actions.push(`<a class="btn ghost sm" href="#/pedido/${o.id}">Detalles</a>`);
    actions.push(`<a class="btn ghost sm" href="#/mensajes/${other.id}">Mensaje</a>`);
    const shipLine = o.status === 'pending_payment'
      ? (o.shippingCovered ? 'Envío ya cubierto en este show' : `Envío ${money(o.shippingRate)} (combinado por show)`)
      : o.fulfillment === 'pickup' ? `Entrega en persona: ${o.pickupLocation}` : `Envío ${money(o.shippingCost)}`;
    return `<div class="order"><div class="top">
        ${selectable ? `<input type="checkbox" class="check" data-sel="${o.id}" ${o.paymentPending === 'processing' ? 'disabled' : 'checked'} style="margin-top:20px">` : ''}
        <div class="thumb" style="width:60px;height:60px;border-radius:10px;overflow:hidden;background:var(--card-2);flex-shrink:0;display:grid;place-items:center">${thumb(o.image)}</div>
        <div class="grow"><a class="t" href="#/pedido/${o.id}" style="font-weight:600;display:block">${esc(o.title)}${o.quantity > 1 ? ` ×${o.quantity}` : ''}</a>
          <div class="small muted">#${o.id} · ${SOURCE[o.source]} · ${asBuyer ? '@' + esc(o.seller.username) : 'Comprador @' + esc(o.buyer.username)} · ${ago(o.createdAt)}</div>
          <div class="small muted">${esc(shipLine)}</div>
          ${o.tracking ? `<div class="small">📦 ${esc(o.carrier)} · <b>${esc(o.tracking)}</b></div>` : ''}
          ${o.paymentPending === 'processing' ? '<div class="small" style="color:var(--warn)">🧾 Pago en OXXO pendiente de confirmación</div>' : ''}
          ${o.paymentPending === 'open' ? '<div class="small" style="color:var(--warn)">Pago iniciado sin terminar · puedes reintentarlo</div>' : ''}
          ${o.refunded ? '<div class="small" style="color:var(--ok)">↩︎ Reembolsado</div>' : ''}
          ${o.hold ? '<div class="small" style="color:var(--warn)">🛟 En revisión de soporte</div>' : ''}
          ${o.chargeStatus === 'failed' || o.chargeStatus === 'action_required' ? `<div class="small" style="color:var(--live)">❌ Cobro rechazado: ${esc(o.chargeError || '')}${asBuyer ? ' · actualiza tu tarjeta' : ' · reintenta u ofrécelo a otro postor'}</div>` : ''}
          ${o.lateShipment ? `<div class="small" style="color:var(--live)">⏰ ${asBuyer ? 'El vendedor no envió a tiempo: puedes cancelar con reembolso' : '¡Envío atrasado! El comprador ya puede cancelar'}</div>`
            : o.shipBy && !asBuyer ? `<div class="small muted">Envía antes del ${esc(fmtDate(o.shipBy))}</div>` : ''}
          ${o.review ? `<div class="stars small">${'★'.repeat(o.review.rating)}</div>` : ''}
        </div>
        <div style="text-align:right"><b>${o.source === 'giveaway' ? 'Gratis' : money(o.subtotal)}</b><br><span class="pill ${kind}">${label}</span></div>
      </div><div class="actions">${actions.join('')}</div></div>`;
  }

  /** Hoja de empaque imprimible (dirección + contenido del paquete). */
  function printSlip(pack) {
    const a = pack[0].address || {};
    const root = document.createElement('div');
    root.id = 'print-root';
    root.innerHTML = `<div class="slip">
      <div class="slip-h"><b>Remate Live</b><span>Hoja de empaque · ${esc(new Date().toLocaleDateString('es-MX'))}</span></div>
      <div class="slip-to"><small>ENVIAR A</small><div class="slip-name">${esc(a.name)}</div>
        <div>${esc(a.street)}${a.neighborhood ? `, ${esc(a.neighborhood)}` : ''}</div><div>${esc(a.city)}, ${esc(a.state)} · C.P. ${esc(a.zip)}</div><div>Tel. ${esc(a.phone)}</div></div>
      <div class="slip-from"><small>REMITENTE</small><div>@${esc(state.me.username)} · ${esc(state.me.displayName)}</div></div>
      <table class="slip-items"><thead><tr><th>Pedido</th><th>Artículo</th><th>Cant.</th></tr></thead><tbody>
        ${pack.map((o) => `<tr><td>#${o.id}</td><td>${esc(o.title)}</td><td>${o.quantity}</td></tr>`).join('')}</tbody></table>
      <p class="slip-note">Comprador: @${esc(pack[0].buyer.username)}${pack[0].showTitle ? ` · Show: ${esc(pack[0].showTitle)}` : ''}. Gracias por tu compra 💜</p></div>`;
    document.body.append(root);
    const done = () => { root.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 60000);
  }

  /** Imprime (o guarda como PDF) un documento en blanco y negro. */
  function printDoc(html) {
    const root = document.createElement('div');
    root.id = 'print-root';
    root.innerHTML = html;
    document.body.append(root);
    const done = () => { root.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 60000);
  }

  /** Comprobante de compra (no es CFDI): detalle del pedido y referencia de pago. */
  function printReceipt(o) {
    const a = o.address || {};
    printDoc(`<div class="slip doc">
      <div class="slip-h"><b>Remate Live · Comprobante de compra</b><span>Pedido #${o.id}</span></div>
      <table class="doc-kv">
        <tr><td>Fecha de pago</td><td>${esc(o.paidAt ? new Date(o.paidAt).toLocaleString('es-MX') : '—')}</td></tr>
        <tr><td>Comprador</td><td>@${esc(o.buyer.username)}</td></tr>
        <tr><td>Vendedor</td><td>@${esc(o.seller.username)}</td></tr>
        <tr><td>Entrega</td><td>${o.fulfillment === 'pickup' ? `En persona: ${esc(o.pickupLocation)}` : `${esc(a.name || '')} · ${esc(a.street || '')}, ${esc(a.city || '')}, ${esc(a.state || '')} C.P. ${esc(a.zip || '')}`}</td></tr>
        <tr><td>Referencia de pago</td><td>${esc(o.paymentRef || '—')}</td></tr>
      </table>
      <table class="slip-items"><thead><tr><th>Artículo</th><th>Cant.</th><th>Precio</th><th>Importe</th></tr></thead><tbody>
        <tr><td>${esc(o.title)}</td><td>${o.quantity}</td><td>${money(o.price)}</td><td>${money(o.subtotal)}</td></tr>
        <tr><td>Envío</td><td></td><td></td><td>${money(o.shippingCost || 0)}</td></tr>
        <tr><td colspan="3"><b>Total pagado</b></td><td><b>${money(o.total)}</b></td></tr></tbody></table>
      ${o.invoice && o.invoice.folio ? `<p class="slip-note">Factura (CFDI) folio fiscal: <b>${esc(o.invoice.folio)}</b></p>` : ''}
      <p class="slip-note">Este comprobante no es una factura fiscal. Si necesitas CFDI, solicítala desde tu pedido en Remate Live.${o.refunded ? ' <b>Pedido reembolsado.</b>' : ''}</p></div>`);
  }

  /** Datos fiscales (RFC) para pedir facturas. */
  function taxSheet(onDone) {
    const t = state.me.taxInfo || {};
    const regimes = state.config.taxRegimes || {};
    const uses = state.config.cfdiUses || {};
    const s = sheet(`<h3>🧾 Datos fiscales</h3><p class="small muted" style="margin-top:0">Tal como aparecen en tu Constancia de Situación Fiscal del SAT. Solo los ve el vendedor del pedido que facturas.</p>
      <form class="stack" id="txf">
        <div class="two"><label class="f">RFC<input class="in" name="rfc" maxlength="13" value="${esc(t.rfc)}" required style="text-transform:uppercase" autocomplete="off"></label>
        <label class="f">C.P. fiscal<input class="in" name="zip" maxlength="5" inputmode="numeric" value="${esc(t.zip)}" required></label></div>
        <label class="f">Nombre o razón social<input class="in" name="name" maxlength="254" value="${esc(t.name)}" required style="text-transform:uppercase"></label>
        <label class="f">Régimen fiscal<select class="in" name="regime" required><option value="">Elige…</option>${Object.entries(regimes).map(([k, v]) => `<option value="${k}" ${String(t.regime) === k ? 'selected' : ''}>${k} · ${esc(v)}</option>`).join('')}</select></label>
        <label class="f">Uso del CFDI<select class="in" name="use">${Object.entries(uses).map(([k, v]) => `<option value="${k}" ${(t.use || 'G03') === k ? 'selected' : ''}>${k} · ${esc(v)}</option>`).join('')}</select></label>
        <label class="f">Correo para recibir la factura<input class="in" name="email" type="email" maxlength="120" value="${esc(t.email)}"></label>
        <button class="btn primary block">Guardar datos fiscales</button>
        ${state.me.taxInfo ? '<button type="button" class="btn ghost block" id="txdel">Borrar mis datos fiscales</button>' : ''}</form>`);
    const save = async (taxInfo) => {
      try { await api('PATCH', '/api/me', { taxInfo }); await refreshMe(); s.close(); toast(taxInfo ? '🧾 Datos fiscales guardados' : 'Datos fiscales borrados', 'ok'); if (onDone) onDone(); } catch (e) { fail(e); }
    };
    $('#txf', s.el).onsubmit = (e) => { e.preventDefault(); const f = e.target; save({ rfc: f.rfc.value, zip: f.zip.value, name: f.name.value, regime: f.regime.value, use: f.use.value, email: f.email.value }); };
    const d = $('#txdel', s.el);
    if (d) d.onclick = () => save(null);
  }

  /** Estado de cuenta mensual del vendedor (imprimible / PDF). */
  async function statementSheet() {
    const now = new Date();
    let month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const s = sheet(`<h3>📄 Estado de cuenta</h3><label class="f">Mes<input class="in" type="month" id="stm" value="${month}" max="${month}"></label><div id="stb"><div class="spinner"></div></div>`);
    let data = null;
    const load = async () => {
      data = await api('GET', `/api/seller/statement?month=${month}`);
      const t = data.totals;
      $('#stb', s.el).innerHTML = `<div class="stat" style="margin-top:12px">
          <div class="row"><span class="grow muted">Ventas (${pl(t.orders, 'pedido', 'pedidos')})</span><b>${money(t.sales)}</b></div>
          <div class="row"><span class="grow muted">Envíos cobrados</span><b>${money(t.shipping)}</b></div>
          <div class="row"><span class="grow muted">Comisión Remate Live</span><b>−${money(t.commission)}</b></div>
          <div class="row" style="margin-top:8px;font-size:18px"><span class="grow">Neto para ti</span><b>${money(t.net)}</b></div>
          ${t.refunded ? `<div class="row small"><span class="grow muted">Reembolsado (no incluido)</span><span>${money(t.refunded)}</span></div>` : ''}</div>
        ${t.invoicesPending ? `<div class="notice warn" style="margin-top:10px">🧾 Tienes ${t.invoicesPending} factura${t.invoicesPending === 1 ? '' : 's'} por emitir este mes.</div>` : ''}
        <button class="btn primary block" id="stp" style="margin-top:12px" ${data.orders.length ? '' : 'disabled'}>🖨️ Imprimir o guardar PDF</button>
        ${data.orders.length ? `<a class="btn ghost block" id="stcsv" style="margin-top:8px" href="/api/seller/statement.csv?month=${esc(data.month)}" download>📊 Descargar para Excel (CSV)</a>` : ''}`;
      const pb = $('#stp', s.el);
      if (pb) pb.onclick = () => printDoc(`<div class="slip doc">
        <div class="slip-h"><b>Remate Live · Estado de cuenta</b><span style="text-transform:capitalize">${esc(data.label)}</span></div>
        <p>Vendedor: <b>@${esc(data.seller.username)}</b> · ${esc(data.seller.displayName)}${data.seller.taxInfo ? ` · RFC ${esc(data.seller.taxInfo.rfc)}` : ''}</p>
        <table class="slip-items"><thead><tr><th>Pedido</th><th>Fecha</th><th>Comprador</th><th>Artículo</th><th>Venta</th><th>Envío</th><th>Comisión</th><th>Neto</th></tr></thead><tbody>
          ${data.orders.map((o) => `<tr${o.refunded ? ' style="text-decoration:line-through"' : ''}><td>#${o.id}</td><td>${esc(new Date(o.paidAt).toLocaleDateString('es-MX'))}</td><td>@${esc(o.buyer)}</td><td>${esc(o.title)}${o.quantity > 1 ? ` ×${o.quantity}` : ''}</td><td>${money(o.subtotal)}</td><td>${money(o.shipping)}</td><td>${money(o.commission)}</td><td>${money(o.net)}</td></tr>`).join('')}
          <tr><td colspan="4"><b>Totales</b></td><td><b>${money(t.sales)}</b></td><td><b>${money(t.shipping)}</b></td><td><b>${money(t.commission)}</b></td><td><b>${money(t.net)}</b></td></tr></tbody></table>
        <p class="slip-note">Pedidos tachados: reembolsados (no suman). La comisión se calcula sobre el precio, no sobre el envío.</p></div>`);
    };
    $('#stm', s.el).onchange = (e) => { month = e.target.value; load().catch(fail); };
    load().catch(fail);
  }

  /** Selector de hasta `max` fotos con miniaturas (evidencias de soporte). */
  function photoPicker(root, max = 3) {
    const list = [];
    const paint = () => {
      root.innerHTML = `${list.map((u, i) => `<span class="ev-thumb"><img src="${esc(u)}" alt=""><button type="button" data-rm="${i}" aria-label="Quitar">×</button></span>`).join('')}${list.length < max ? `<button type="button" class="ev-add">${I.photo}<span>Foto</span></button>` : ''}`;
      $$('[data-rm]', root).forEach((b) => { b.onclick = () => { list.splice(Number(b.dataset.rm), 1); paint(); }; });
      const add = $('.ev-add', root);
      if (add) add.onclick = async () => { const u = await pickImage(); if (u) { list.push(u); paint(); } };
    };
    paint();
    return list;
  }
  const evidenceImgs = (imgs) => (imgs && imgs.length ? `<div class="ev-row">${imgs.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Evidencia"></a>`).join('')}</div>` : '');

  async function pageOrder({ params }) {
    if (!requireLogin()) return;
    const o = await api('GET', `/api/orders/${params[0]}`);
    const asBuyer = o.viewerRole === 'buyer';
    const asSeller = o.viewerRole === 'seller';
    const [label, kind] = STATUS[o.status];
    const steps = o.status === 'cancelled'
      ? [['Pedido creado', o.createdAt], ['Cancelado', o.cancelledAt || o.createdAt, true]]
      : [['Pedido creado', o.createdAt], ['Pagado', o.paidAt], [o.fulfillment === 'pickup' ? 'Listo para entregar' : 'Enviado', o.fulfillment === 'pickup' ? o.paidAt : o.shippedAt], ['Entregado', o.deliveredAt]];
    const a = o.address;
    const deposit = asSeller && o.status !== 'cancelled' && o.status !== 'pending_payment'
      ? (o.transferred ? '<span class="pill ok">Depositado</span>' : o.hold ? '<span class="pill warn">Retenido por soporte</span>' : o.status === 'delivered' ? '<span class="pill acc">Por depositar</span>' : '<span class="pill">Se libera al entregar</span>') : '';
    view.innerHTML = `${pageHead(`Pedido #${o.id}`)}
      <div class="section">
        <div class="order-hero"><div class="thumb">${thumb(o.image)}</div>
          <div class="grow"><div class="t">${esc(o.title)}${o.quantity > 1 ? ` ×${o.quantity}` : ''}</div>
          <div class="small muted">${SOURCE[o.source]} · ${asBuyer ? `Vendedor @${esc(o.seller.username)}` : `Comprador @${esc(o.buyer.username)}`}${o.showTitle ? ` · ${esc(o.showTitle)}` : ''}</div>
          <span class="pill ${kind}">${label}</span> ${deposit}</div></div>
        ${o.hold ? `<div class="notice warn">🛟 Este pedido está en revisión de soporte${o.supportTicket ? ` · <a href="#/soporte/${o.supportTicket.id}">Ver solicitud #${o.supportTicket.id}</a>` : ''}. ${asSeller ? 'El depósito queda en pausa hasta que se resuelva.' : ''}</div>` : ''}
        ${o.chargeStatus === 'failed' || o.chargeStatus === 'action_required' ? `<div class="notice bad charge-fail">
          <b>❌ No se pudo cobrar ${asBuyer ? 'tu tarjeta' : `a @${esc(o.buyer.username)}`}</b><div class="small">${esc(o.chargeError || 'Cobro rechazado')} · intento ${o.chargeAttempts}</div>
          <div class="small" style="margin-top:6px">${asBuyer ? 'Actualiza tu tarjeta (se reintenta solo) o paga con otro método antes de que el vendedor lo ofrezca a otro postor.' : 'Puedes reintentar el cobro o dárselo al siguiente postor con su puja más alta.'}</div>
          <div class="btns" style="margin-top:10px">
            ${asBuyer ? `<button class="btn primary sm" id="upd-card">💳 Actualizar tarjeta</button>` : ''}
            ${o.canRetryCharge ? `<button class="btn ghost sm" id="retry">🔁 Reintentar cobro</button>` : ''}
            ${asSeller && o.canSecondChance ? `<button class="btn live sm" id="second">🥈 Ofrecer a otro postor</button>` : ''}
          </div></div>` : o.chargeStatus === 'charging' ? '<div class="notice">⏳ Cobrando a la tarjeta guardada…</div>' : ''}
        ${asSeller && o.status === 'pending_payment' && o.canSecondChance && !o.chargeStatus ? `<div class="notice warn">⏰ @${esc(o.buyer.username)} no ha pagado a tiempo. <button class="btn live sm" id="second" style="margin-top:8px">🥈 Ofrecer a otro postor</button></div>` : ''}
        ${o.lateShipment ? `<div class="notice bad">⏰ ${asBuyer ? 'El vendedor no envió en 5 días. Puedes cancelar y recibir tu reembolso completo.' : 'El envío está atrasado: el comprador ya puede cancelar con reembolso.'}</div>` : ''}
        <ol class="timeline">${steps.map(([t, at, bad]) => `<li class="${at ? 'done' : ''} ${bad ? 'bad' : ''}"><b>${esc(t)}</b><span class="small muted">${at ? esc(fmtDate(at)) : 'Pendiente'}</span></li>`).join('')}</ol>
        ${o.pickupCode ? `<div class="pickup-code"><small>Tu código de entrega</small><b>${esc(o.pickupCode)}</b><span>Díselo al vendedor <u>solo cuando tengas el artículo en tus manos</u>. Con él confirma la entrega.</span></div>` : ''}
        ${o.tracking ? `<div class="item"><span class="grow">${I.truck} ${esc(o.carrier)} · <b>${esc(o.tracking)}</b></span>${o.trackingUrl ? `<a class="btn ghost sm" href="${esc(o.trackingUrl)}" target="_blank" rel="noopener noreferrer">Rastrear</a>` : ''}</div>` : ''}
        ${o.shipProof ? `<a class="proof" href="${esc(o.shipProof)}" target="_blank" rel="noopener"><img src="${esc(o.shipProof)}" alt="Comprobante de envío"><span>📸 Comprobante de envío</span></a>` : ''}
        ${o.shipBy && o.status === 'paid' && !o.lateShipment ? `<p class="small muted">${asSeller ? 'Envíalo' : 'El vendedor debe enviarlo'} antes del <b>${esc(fmtDate(o.shipBy))}</b></p>` : ''}
        <div class="stat" style="margin-top:12px">
          <div class="row"><span class="grow muted">Artículos</span><b>${o.source === 'giveaway' ? 'Gratis' : money(o.subtotal)}</b></div>
          <div class="row"><span class="grow muted">${o.fulfillment === 'pickup' ? 'Entrega en persona' : 'Envío'}</span><b>${o.status === 'pending_payment' ? 'Por calcular' : o.shippingCost ? money(o.shippingCost) : 'Gratis'}</b></div>
          ${asSeller && o.status !== 'pending_payment' ? `<div class="row"><span class="grow muted">Comisión</span><b>−${money(o.commission)}</b></div><div class="row" style="margin-top:6px"><span class="grow">Neto para ti</span><b>${money(o.sellerNet)}</b></div>`
            : `<div class="row" style="margin-top:6px"><span class="grow">Total</span><b>${money(o.total)}</b></div>`}
        </div>
        ${a ? `<div class="addr"><b style="color:var(--text)">${esc(a.name)}</b><br>${esc(a.street)}${a.neighborhood ? `, ${esc(a.neighborhood)}` : ''}<br>${esc(a.city)}, ${esc(a.state)} · C.P. ${esc(a.zip)}<br>Tel. ${esc(a.phone)}</div>`
          : o.fulfillment === 'pickup' ? `<div class="addr">Entrega en persona: ${esc(o.pickupLocation)}</div>` : ''}
        <div class="stack" style="margin-top:14px" id="oa">${orderRow(o).match(/<div class="actions">([\s\S]*)<\/div><\/div>$/)[1]}</div>
        <div class="btns wrap-btns" style="margin-top:10px">
          ${asSeller && o.status === 'paid' && o.fulfillment === 'ship' ? `<button class="btn ghost" id="slip">${I.print}Hoja de empaque</button><button class="btn primary" id="ship">${I.box}Marcar enviado</button>` : ''}
          ${asSeller && o.status === 'paid' && o.fulfillment === 'pickup' ? `<button class="btn primary" data-act="deliver-code" data-id="${o.id}" data-code="${o.pickupVerified ? 1 : 0}">Marcar entregado en persona</button>` : ''}
          ${['paid', 'shipped', 'delivered'].includes(o.status) && o.paidAt ? `<button class="btn ghost" id="rcpt">${I.print}Comprobante</button>` : ''}
          ${!o.supportTicket || o.supportTicket.status === 'closed' ? `<button class="btn ghost" id="problem">${I.help}${asBuyer ? 'Tengo un problema' : 'Contactar a soporte'}</button>` : `<a class="btn ghost" href="#/soporte/${o.supportTicket.id}">${I.help}Ver solicitud #${o.supportTicket.id}</a>`}
        </div>
        ${o.invoice || o.canRequestInvoice ? `<div class="invoice-box">
          <div class="row"><b class="grow">🧾 Factura</b>${o.invoice ? `<span class="pill ${o.invoice.status === 'issued' ? 'ok' : 'warn'}">${o.invoice.status === 'issued' ? 'Emitida' : 'Solicitada'}</span>` : ''}</div>
          ${o.invoice && o.invoice.status === 'issued' ? `<div class="small">Folio fiscal: <b class="mono">${esc(o.invoice.folio)}</b></div>` : ''}
          ${o.invoice && (asSeller || o.viewerRole === 'admin') && o.invoice.data ? `<div class="small tax-data">RFC <b>${esc(o.invoice.data.rfc)}</b> · ${esc(o.invoice.data.name)}<br>Régimen ${esc(o.invoice.data.regime)} · C.P. ${esc(o.invoice.data.zip)} · Uso ${esc(o.invoice.data.use)}${o.invoice.data.email ? `<br>Enviar a: <b>${esc(o.invoice.data.email)}</b>` : ''}</div>` : ''}
          ${asSeller && o.invoice && o.invoice.status === 'requested' ? `<form class="row" id="invf" style="margin-top:8px;gap:8px"><input class="in grow" name="folio" placeholder="Folio fiscal (UUID) del CFDI" maxlength="36" required style="min-width:0"><button class="btn primary sm">Marcar emitida</button></form><p class="small muted">Emite el CFDI en tu sistema de facturación o en el portal del SAT y envíalo al correo del comprador; luego registra aquí el folio.</p>` : ''}
          ${asBuyer && o.invoice && o.invoice.status === 'requested' ? '<p class="small muted">El vendedor emitirá tu CFDI y te llegará a tu correo. Te avisaremos aquí.</p>' : ''}
          ${asBuyer && !o.invoice && o.canRequestInvoice ? `<p class="small muted">Puedes pedirla hasta 30 días después del pago.</p><button class="btn ghost sm" id="inv">Solicitar factura${state.me.taxInfo ? ` · RFC ${esc(state.me.taxInfo.rfc)}` : ''}</button>` : ''}
        </div>` : ''}
        ${asBuyer && ['paid', 'shipped', 'delivered'].includes(o.status) && !o.transferred ? '<p class="small muted">🛡️ Protección al comprador: si reportas un problema, el pago al vendedor se pausa hasta que soporte lo revise.</p>' : ''}
      </div>`;
    bindBack();
    const reload = () => pageOrder({ params });
    bindOrderActions(view, reload);
    const sl = $('#slip');
    if (sl) sl.onclick = () => printSlip([o]);
    const sh = $('#ship');
    if (sh) sh.onclick = () => shipSheet([o], reload);
    const pr = $('#problem');
    if (pr) pr.onclick = () => ticketSheet({ orderId: o.id, category: asBuyer ? 'pedido' : 'vendedor', subject: `Pedido #${o.id}: ` });
    const rc = $('#rcpt');
    if (rc) rc.onclick = () => printReceipt(o);
    const iv = $('#inv');
    if (iv) iv.onclick = async () => {
      const send = async () => { try { await api('POST', `/api/orders/${o.id}/invoice`); toast('🧾 Solicitud enviada al vendedor', 'ok'); reload(); } catch (e) { fail(e); } };
      if (!state.me.taxInfo) return taxSheet(send);
      send();
    };
    const ivf = $('#invf');
    if (ivf) ivf.onsubmit = async (e) => {
      e.preventDefault();
      try { await api('POST', `/api/orders/${o.id}/invoice/issued`, { folio: e.target.folio.value }); toast('🧾 Factura registrada; avisamos al comprador', 'ok'); reload(); } catch (err) { fail(err); }
    };
    const uc = $('#upd-card');
    if (uc) uc.onclick = () => cardSheet({ reason: 'Al guardar la tarjeta nueva reintentamos el cobro automáticamente.', onDone: () => setTimeout(reload, 1500) });
    const rt = $('#retry');
    if (rt) rt.onclick = async () => {
      rt.disabled = true;
      rt.textContent = 'Cobrando…';
      try {
        const r = await api('POST', `/api/orders/${o.id}/retry-charge`);
        toast(r.ok ? '✅ ¡Cobro aprobado!' : `❌ ${r.message}`, r.ok ? 'ok' : 'err', 5000);
        if (r.ok) confetti(view);
        reload();
      } catch (e) { fail(e); rt.disabled = false; rt.textContent = '🔁 Reintentar cobro'; }
    };
    const sc = $('#second');
    if (sc) sc.onclick = () => secondChanceSheet(o, reload);
  }

  const TICKET_CATS = { pedido: 'Problema con un pedido', pago: 'Pagos y reembolsos', cuenta: 'Mi cuenta', vendedor: 'Vender en Remate Live', otro: 'Otro' };
  const TICKET_STATUS = { open: ['Abierta', 'warn'], answered: ['Respondida', 'acc'], closed: ['Cerrada', ''] };

  async function reportSheet(ticketId) {
    const r = await api('GET', `/api/staff/tickets/${ticketId}/report`);
    const u = r.user;
    const ai = r.aiReport;
    const html = `<div class="report">
      <div class="report-h"><div><b>Informe del caso #${r.ticket.id}</b><div class="small muted">${esc(r.ticket.subject)} · ${esc(r.ticket.categoryLabel)}${r.ticket.money ? ' · 💰 dinero' : ''}</div></div><span class="small muted">${esc(new Date(r.generatedAt).toLocaleString('es-MX'))}</span></div>
      ${r.flags.length ? `<div class="report-flags">${r.flags.map((f) => `<span class="pill bad">⚠️ ${esc(f)}</span>`).join('')}</div>` : '<div class="small" style="color:var(--ok)">✅ Sin señales de riesgo</div>'}
      ${ai ? `<h4>🤖 Resumen de la IA</h4><p>${esc(ai.summary)}</p>${ai.customerAsks ? `<p class="small"><b>Pide:</b> ${esc(ai.customerAsks)}</p>` : ''}${ai.facts && ai.facts.length ? `<ul class="small">${ai.facts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${ai.risks && ai.risks.length ? `<p class="small"><b>Riesgos:</b> ${ai.risks.map(esc).join(' · ')}</p>` : ''}${ai.recommendation ? `<p class="small"><b>Sugerencia:</b> ${esc(ai.recommendation)}</p>` : ''}<p class="small muted">La IA solo sugiere: las acciones las decide una persona.</p>` : ''}
      <h4>👤 Usuario</h4>
      <table class="kv"><tr><td>Cuenta</td><td>@${esc(u.username)} · ${esc(u.displayName)} · desde ${esc(new Date(u.createdAt).toLocaleDateString('es-MX'))}</td></tr>
        <tr><td>Historial</td><td>${pl(u.purchases, 'compra', 'compras')} · ${pl(u.sales, 'venta', 'ventas')} · ${pl(u.strikes, 'falta', 'faltas')} · ${pl(u.previousTickets, 'solicitud', 'solicitudes')} previas</td></tr>
        <tr><td>Seguridad</td><td>${u.twoFactor ? '2FA activa' : 'sin 2FA'} · ${u.card ? `tarjeta ${esc(u.card.brand)} •••• ${esc(u.card.last4)}` : 'sin tarjeta'} · Stripe ${u.stripe.transfersActive ? 'activo' : u.stripe.connected ? 'pendiente' : 'no conectado'}${u.bank ? ` · ${esc(u.bank)}` : ''}${u.suspended ? ' · SUSPENDIDA' : ''}</td></tr></table>
      <h4>📦 Pedidos y pagos</h4>
      ${r.orders.length ? `<table class="kv orders-t"><tr><th>Pedido</th><th>Estado</th><th>Total</th><th>Pago</th></tr>${r.orders.map((o) => `<tr><td><a href="#/pedido/${o.id}">#${o.id}</a> ${esc(o.title)} <span class="muted">(${o.role})</span></td><td>${esc(STATUS[o.status][0])}${o.hold ? ' · retenido' : ''}${o.refundId ? ' · reembolsado' : ''}${o.transferred ? ' · depositado' : ''}</td><td>${money(o.total)}</td><td class="mono small">${o.payment ? `#${o.payment.id} ${esc(o.payment.status)}${o.payment.intent ? `<br>${esc(o.payment.intent)}` : ''}${o.payment.risk ? `<br>riesgo ${esc(o.payment.risk)}` : ''}${o.payment.disputed ? '<br>EN DISPUTA' : ''}` : '—'}</td></tr>`).join('')}</table>` : '<p class="small muted">Sin pedidos.</p>'}
      <h4>🕒 Actividad reciente</h4>
      <div class="small">${r.activity.map((a) => `<div>${esc(new Date(a.createdAt).toLocaleString('es-MX'))} · <b>${esc(a.action)}</b> ${esc(a.detail || '')}${a.ip ? ` · ${esc(a.ip)}` : ''}</div>`).join('') || 'Sin actividad'}</div>
    </div>`;
    const s = sheet(`${html}<div class="btns" style="margin-top:12px;flex-wrap:wrap">${state.config.aiSupport ? '<button class="btn ghost" id="regen">🤖 Actualizar resumen IA</button>' : ''}<button class="btn primary" id="prt">🖨️ Imprimir / PDF</button></div>`);
    $('#prt', s.el).onclick = () => printDoc(`<div class="slip doc">${html}</div>`);
    const rg = $('#regen', s.el);
    if (rg) rg.onclick = async () => { rg.disabled = true; rg.textContent = 'Analizando…'; try { await api('POST', `/api/staff/tickets/${ticketId}/report`); s.close(); reportSheet(ticketId); } catch (e) { fail(e); rg.disabled = false; } };
  }

  let staffQueueTab = 'mine';
  async function pageStaff({ query } = {}) {
    if (!requireLogin()) return;
    if (state.me.staffNeeds2fa) {
      view.innerHTML = `${pageHead('Centro de soporte')}
        <div class="section center"><div class="done-burst">🛡️</div><h2>Activa la verificación en dos pasos</h2>
          <p class="muted">Como parte del equipo verás datos de clientes y pedidos. Para protegerlos, el centro de soporte se abre cuando tu cuenta tiene verificación en dos pasos (Google Authenticator, Microsoft Authenticator o Authy).</p>
          <a class="btn primary block" href="#/cuenta?activar2fa=1">Activarla ahora (2 min)</a></div>`;
      bindBack();
      return;
    }
    if (query && query.get('q')) staffQueueTab = query.get('q');
    const r = await api('GET', `/api/staff/queue?queue=${staffQueueTab}`);
    const Q = [['mine', '📌 Mis casos'], ['unassigned', '🙋 Sin asignar'], ['money', '💰 Dinero'], ['ai', '🤖 Con la IA'], ['all', 'Abiertos'], ['closed', 'Cerrados']];
    const role = { support: 'Soporte', finance: 'Finanzas', admin: 'Administración' }[r.me.role];
    view.innerHTML = `${pageHead('Centro de soporte')}
      <div class="section" style="padding-bottom:0"><div class="staff-hero"><div class="grow"><b>Hola, @${esc(state.me.username)}</b><div class="small muted">${role}${r.me.canMoney ? ' · puedes resolver temas de dinero' : ' · los temas de dinero los resuelve finanzas'}</div></div>
        <div class="staff-kpi"><b>${r.counts.unassigned}</b><span>sin asignar</span></div><div class="staff-kpi ${r.counts.money ? 'hot' : ''}"><b>${r.counts.money}</b><span>de dinero</span></div></div></div>
      <div class="chips">${Q.map(([k, l]) => `<button class="chip ${k === staffQueueTab ? 'on' : ''}" data-q="${k}">${l} · ${r.counts[k]}</button>`).join('')}</div>
      <div class="section">${r.tickets.length ? `<div class="list">${r.tickets.map((t) => `<a class="item ${t.priority === 'alta' ? 'urgent' : ''}" href="#/soporte/${t.id}"><span class="sec-ic">${t.money ? '💰' : t.channel === 'ai' ? '🤖' : '🙋'}</span><div class="grow" style="min-width:0"><div class="t ellipsis">${t.priority === 'alta' ? '<span class="pill bad">Urgente</span> ' : ''}${esc(t.subject)}</div>
          <div class="small muted">#${t.id} · @${esc(t.user.username)} · ${esc(t.categoryLabel)}${t.assignee ? ` · 📌 @${esc(t.assignee.username)}` : ''} · ${t.status === 'open' ? `esperando ${ago(t.updatedAt).replace(/^hace /, '')}` : ago(t.updatedAt)}</div></div>
          <span class="pill ${TICKET_STATUS[t.status][1]}">${TICKET_STATUS[t.status][0]}</span></a>`).join('')}</div>` : empty(staffQueueTab === 'mine' ? 'No tienes casos asignados. Toma uno de "Sin asignar".' : 'Nada por aquí 🎉', I.help)}</div>`;
    bindBack();
    $$('[data-q]').forEach((b) => { b.onclick = () => { staffQueueTab = b.dataset.q; pageStaff(); }; });
  }

  function ticketSheet({ orderId, category = 'otro', subject = '' } = {}) {
    if (!requireLogin()) return;
    const s = sheet(`<h3>Contactar a soporte</h3><form class="stack" id="tkf">
      <label class="f">Tema<select class="in" name="category">${Object.entries(TICKET_CATS).map(([k, l]) => `<option value="${k}" ${k === category ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="f">Asunto<input class="in" name="subject" maxlength="120" value="${esc(subject)}" required></label>
      <label class="f">Cuéntanos qué pasó<textarea class="in" name="body" maxlength="4000" required placeholder="Incluye todos los detalles que puedas: qué esperabas, qué pasó y desde cuándo."></textarea></label>
      <div class="f"><span>Fotos como evidencia <span class="muted">(hasta 3: paquete, artículo, guía…)</span></span><div class="ev-pick" id="evp"></div></div>
      ${orderId ? `<p class="small muted">Se vinculará al pedido #${orderId}.${category === 'pedido' ? ' Mientras soporte lo revisa, el pago al vendedor queda en pausa.' : ''}</p>` : ''}
      <button class="btn primary block">Enviar solicitud</button></form>`);
    const photos = photoPicker($('#evp', s.el));
    $('#tkf', s.el).onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        const t = await api('POST', '/api/support/tickets', { category: f.category.value, subject: f.subject.value, body: f.body.value, orderId, images: photos });
        s.close();
        toast('Recibimos tu solicitud. Te responderemos aquí mismo.', 'ok', 5000);
        go(`#/soporte/${t.id}`);
      } catch (err) { fail(err); }
    };
  }

  const FAQ = [
    ['¿Cómo funcionan las subastas?', 'Cada puja es un compromiso de compra. Si eres el mejor postor al terminar el tiempo, el artículo se agrega a tus pedidos por pagar. Una puja en los últimos segundos extiende el reloj (salvo en "muerte súbita").'],
    ['¿Cuánto cuesta el envío?', 'Lo fija cada vendedor por transmisión y se cobra una sola vez por show, aunque ganes varios artículos. También puedes elegir entrega en persona si el vendedor la ofrece.'],
    ['¿Es seguro pagar?', 'Pagas con el formulario de Stripe (tarjeta u OXXO); Remate Live nunca ve tu tarjeta. El dinero llega al vendedor solo cuando confirmas que recibiste tu pedido (o 7 días después del envío).'],
    ['El vendedor no ha enviado mi pedido', 'El vendedor tiene 5 días para enviarlo. Después de ese plazo puedes cancelarlo desde el pedido y te reembolsamos el pago completo.'],
    ['Mi pedido llegó dañado o no es lo que compré', 'Abre el pedido y toca "Tengo un problema". El pago al vendedor se pausa mientras soporte revisa tu caso y puede reembolsarte.'],
    ['¿Cuándo recibo mi dinero como vendedor?', 'Cuando el comprador confirma la entrega (o 7 días después del envío) depositamos tu neto en tu cuenta de Stripe, y Stripe lo envía a tu banco. En tus primeras 3 ventas el depósito espera 72 h extra como protección.'],
    ['¿Por qué no puedo pujar?', 'Si tienes pedidos sin pagar de hace más de 48 horas, págalos para seguir comprando. Con 3 pedidos cancelados por falta de pago la cuenta pierde la posibilidad de comprar.'],
    ['¿Cómo protejo mi cuenta?', 'Activa la verificación en dos pasos en Cuenta → Seguridad y revisa tus sesiones activas. Nunca compartas tus códigos.'],
  ];

  async function pageHelp() {
    const tickets = state.me ? await api('GET', '/api/support/tickets') : [];
    view.innerHTML = `${pageHead('Ayuda y soporte')}
      <div class="section">
        <div class="help-hero">${I.help}<div><b>¿En qué te ayudamos?</b><div class="small muted">${state.config.aiSupport ? '🤖 Nuestro asistente te responde al momento. Los temas de dinero (reembolsos, cobros, depósitos) los atiende siempre una persona del equipo.' : 'Respuestas rápidas abajo, o escríbenos y te contestamos aquí mismo.'}</div></div></div>
        <button class="btn primary block" id="newt">${I.chat}Contactar a soporte</button>
        ${tickets.length ? `<h2>Mis solicitudes</h2><div class="list">${tickets.map((t) => `<a class="item" href="#/soporte/${t.id}"><div class="grow"><div class="t ellipsis">${esc(t.subject)}</div><div class="small muted">#${t.id} · ${esc(t.categoryLabel)} · ${ago(t.updatedAt)}</div></div><span class="pill ${TICKET_STATUS[t.status][1]}">${TICKET_STATUS[t.status][0]}</span></a>`).join('')}</div>` : ''}
        <h2>Preguntas frecuentes</h2>
        <div class="faq">${FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
        <p class="small muted center" style="margin-top:18px"><a href="#/legal/terminos">Términos</a> · <a href="#/legal/privacidad">Aviso de privacidad</a></p>
      </div>`;
    bindBack();
    $('#newt').onclick = () => ticketSheet();
  }

  async function pageTicket({ params }) {
    if (!requireLogin()) return;
    const t = await api('GET', `/api/support/tickets/${params[0]}`);
    const [sl, sk] = TICKET_STATUS[t.status];
    view.innerHTML = `${pageHead(`Solicitud #${t.id}`)}
      <div class="section">
        <div class="row"><b class="grow">${esc(t.subject)}</b><span class="pill ${sk}">${sl}</span></div>
        <div class="small muted">${esc(t.categoryLabel)} · ${t.canStaff ? `@${esc(t.user.username)} · ` : ''}abierta ${ago(t.createdAt)}${t.order ? ` · <a href="#/pedido/${t.order.id}">Pedido #${t.order.id}</a>` : ''}</div>
        ${t.canStaff ? `<div class="staff-bar">
            <span class="pill ${t.channel === 'ai' ? 'acc' : ''}">${t.channel === 'ai' ? '🤖 Atiende la IA' : '🙋 Atiende el equipo'}</span>${t.money ? '<span class="pill bad">💰 Dinero</span>' : ''}
            <span class="small muted grow">${t.assignee ? `Asignado a @${esc(t.assignee.username)}` : 'Sin asignar'}${t.escalationReason ? ` · ${esc(t.escalationReason)}` : ''}</span>
            ${!t.assignee || t.assignee.id !== state.me.id ? '<button class="btn primary sm" id="take">Tomar caso</button>' : '<button class="btn ghost sm" id="drop">Liberar</button>'}
            <button class="btn ghost sm" id="rep">📋 Informe</button></div>
          ${t.aiReport ? `<div class="ai-report"><div class="row"><b class="grow">🤖 Resumen para el equipo</b></div><p>${esc(t.aiReport.summary)}</p>${t.aiReport.recommendation ? `<p class="small"><b>Sugerencia:</b> ${esc(t.aiReport.recommendation)}</p>` : ''}</div>` : ''}` : ''}
        ${t.canStaff && t.canMoney && t.order && t.order.hold ? `<div class="notice warn" style="margin-top:12px">Pedido #${t.order.id} retenido. <div class="btns" style="margin-top:8px"><button class="btn ghost sm" data-resolve="release">Liberar al vendedor</button><button class="btn live sm" data-resolve="refund">Reembolsar al comprador</button></div></div>` : ''}
        ${t.canStaff && !t.canMoney && t.money ? '<div class="notice">💰 Caso de dinero: los reembolsos y liberaciones los hace finanzas o administración. Deja una nota interna con lo que encontraste.</div>' : ''}
        <div class="thread">${t.messages.map((m) => `<div class="msg ${m.isStaff ? 'staff' : ''} ${m.isAi ? 'ai' : ''} ${m.internal ? 'internal' : ''} ${m.mine ? 'mine' : ''}">${m.internal ? '<div class="small internal-tag">🔒 Nota interna (solo equipo)</div>' : ''}<div class="small"><b>${esc(m.author)}</b> · ${ago(m.createdAt)}</div><div class="body">${esc(m.body)}</div>${evidenceImgs(m.images)}</div>`).join('')}</div>
        ${t.status === 'closed' ? `<div class="notice">Solicitud cerrada${t.resolution ? `: ${esc(t.resolution)}` : ''}.</div>`
          : `<form class="stack" id="rf">${t.canStaff && t.user.id !== state.me.id ? `<div class="canned">${CANNED.map(([l], i) => `<button type="button" class="chip" data-canned="${i}">${esc(l)}</button>`).join('')}</div>` : ''}<textarea class="in" name="body" maxlength="4000" placeholder="${t.canStaff && t.user.id !== state.me.id ? 'Responder como soporte…' : 'Escribe tu respuesta…'}" required></textarea>
            <div class="ev-pick" id="evr"></div>
            ${t.canStaff && t.user.id !== state.me.id ? '<label class="small row" style="gap:8px"><input type="checkbox" name="internal"> 🔒 Nota interna (el usuario no la ve)</label>' : ''}
            ${t.canAskHuman ? '<button type="button" class="btn ghost block" id="human">🙋 Prefiero hablar con una persona</button>' : ''}
            <div class="btns"><button type="button" class="btn ghost" id="closet">${t.canStaff && t.user.id !== state.me.id ? 'Cerrar como resuelta' : 'Ya se resolvió'}</button><button class="btn primary">Enviar</button></div></form>`}
      </div>`;
    bindBack();
    const reload = () => pageTicket({ params });
    const f = $('#rf');
    $$('[data-canned]').forEach((b) => { b.onclick = () => {
      const ta = f.body;
      ta.value = CANNED[Number(b.dataset.canned)][1].replace('{u}', t.user.username);
      ta.focus();
    }; });
    const replyPhotos = $('#evr') ? photoPicker($('#evr')) : [];
    if (f) f.onsubmit = async (e) => {
      e.preventDefault();
      try {
        if (e.target.internal && e.target.internal.checked) await api('POST', `/api/staff/tickets/${t.id}/note`, { body: e.target.body.value });
        else await api('POST', `/api/support/tickets/${t.id}/reply`, { body: e.target.body.value, images: replyPhotos });
        reload();
        if (t.channel === 'ai' && !t.canStaff) setTimeout(reload, 6000); // el asistente suele contestar en segundos
      } catch (err) { fail(err); }
    };
    const hb = $('#human');
    if (hb) hb.onclick = async () => { try { await api('POST', `/api/support/tickets/${t.id}/human`); toast('🙋 Una persona del equipo tomará tu caso', 'ok'); reload(); } catch (e) { fail(e); } };
    const tk = $('#take');
    if (tk) tk.onclick = async () => { try { await api('POST', `/api/staff/tickets/${t.id}/assign`, { to: 'me' }); toast('📌 Caso asignado a ti', 'ok'); reload(); } catch (e) { fail(e); } };
    const dr = $('#drop');
    if (dr) dr.onclick = async () => { try { await api('POST', `/api/staff/tickets/${t.id}/assign`, { to: null }); reload(); } catch (e) { fail(e); } };
    const rp = $('#rep');
    if (rp) rp.onclick = () => reportSheet(t.id);
    if (t.channel === 'ai' && !t.canStaff && t.status === 'open') setTimeout(() => { if (location.hash === `#/soporte/${t.id}`) reload(); }, 6000);
    const c = $('#closet');
    if (c) c.onclick = async () => { try { await api('POST', `/api/support/tickets/${t.id}/close`, {}); toast('Solicitud cerrada', 'ok'); reload(); } catch (err) { fail(err); } };
    $$('[data-resolve]').forEach((b) => { b.onclick = async () => {
      const refund = b.dataset.resolve === 'refund';
      if (!(await confirmSheet(refund ? '¿Reembolsar al comprador?' : '¿Liberar el pago al vendedor?', refund ? 'Se cancela el pedido y se devuelve el total al comprador.' : 'Se quita la retención y, si ya se entregó, se deposita al vendedor.', refund ? 'Reembolsar' : 'Liberar', refund ? 'live' : 'primary'))) return;
      try { await withSecondFactor((code) => api('POST', `/api/admin/orders/${t.order.id}/resolve`, { action: b.dataset.resolve, code })); toast('Listo ✅', 'ok'); reload(); } catch (err) { fail(err); }
    }; });
  }

  function bindOrderActions(root, reload) {
    $$('[data-act]', root).forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.id;
        try {
          if (b.dataset.act === 'cancel') {
            if (!(await confirmSheet('¿Cancelar pedido?', 'El artículo regresa al inventario del vendedor.', 'Cancelar pedido', 'live'))) return;
            await api('POST', `/api/orders/${id}/cancel`);
          } else if (b.dataset.act === 'deliver') {
            if (!(await confirmSheet('¿Confirmas que lo recibiste?', 'Esto libera el pago al vendedor.', 'Sí, lo recibí'))) return;
            await api('POST', `/api/orders/${id}/deliver`);
            toast('¡Gracias! Califica tu compra ⭐', 'ok');
          } else if (b.dataset.act === 'deliver-code') {
            if (b.dataset.code !== '1') {
              if (!(await confirmSheet('¿Ya lo entregaste?', 'Confirma solo si el comprador ya tiene el artículo.', 'Sí, entregado'))) return;
              await api('POST', `/api/orders/${id}/deliver`);
            } else {
              const code = await new Promise((resolve) => {
                const cs = sheet(`<h3>Código de entrega</h3><p class="small muted" style="margin-top:0">Pídele al comprador el código de 4 dígitos que aparece en su pedido. Así queda comprobado que lo recibió.</p>
                  <form class="stack" id="pcf"><input class="in code-in" name="c" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="one-time-code" required placeholder="••••"><button class="btn primary block">Confirmar entrega</button></form>`, { onClose: () => resolve(null) });
                $('#pcf', cs.el).onsubmit = (e) => { e.preventDefault(); resolve(e.target.c.value); cs.close(); };
                setTimeout(() => $('.code-in', cs.el).focus(), 50);
              });
              if (!code) return;
              await api('POST', `/api/orders/${id}/deliver`, { code });
            }
            toast('✅ Entrega confirmada. El pago se libera.', 'ok');
          } else if (b.dataset.act === 'cancel-late') {
            if (!(await confirmSheet('¿Cancelar y pedir reembolso?', 'El vendedor no envió en el plazo de 5 días. Se cancela el pedido y te devolvemos el pago completo.', 'Cancelar y reembolsar', 'live'))) return;
            await api('POST', `/api/orders/${id}/cancel`);
            toast('Pedido cancelado. El reembolso llega a tu método de pago en unos días.', 'ok', 5000);
          } else if (b.dataset.act === 'review') {
            return reviewSheet(id, reload);
          }
          await refreshMe();
          reload();
        } catch (e) { fail(e); }
      };
    });
  }

  function reviewSheet(id, reload) {
    let rating = 5;
    const s = sheet(`<h3>Califica tu compra</h3><form class="stack" id="rf"><div class="star-pick">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}">★</button>`).join('')}</div>
      <textarea class="in" name="c" maxlength="400" placeholder="¿Cómo fue tu experiencia? (opcional)"></textarea><button class="btn primary block">Enviar reseña</button></form>`);
    const paint = () => $$('.star-pick button', s.el).forEach((b) => b.classList.toggle('on', Number(b.dataset.n) <= rating));
    $$('.star-pick button', s.el).forEach((b) => { b.onclick = () => { rating = Number(b.dataset.n); paint(); }; });
    paint();
    $('#rf', s.el).onsubmit = async (e) => {
      e.preventDefault();
      try { await api('POST', `/api/orders/${id}/review`, { rating, comment: e.target.c.value }); s.close(); toast('¡Gracias por tu reseña!', 'ok'); reload(); } catch (err) { fail(err); }
    };
  }

  function addressFields(a = {}) {
    a = a || {};
    return `<label class="f">Nombre de quien recibe<input class="in" name="name" value="${esc(a.name)}" autocomplete="name"></label>
      <label class="f">Calle y número<input class="in" name="street" value="${esc(a.street)}" autocomplete="street-address"></label>
      <div class="two"><label class="f">Colonia<input class="in" name="neighborhood" value="${esc(a.neighborhood)}"></label><label class="f">C.P.<input class="in" name="zip" value="${esc(a.zip)}" inputmode="numeric" autocomplete="postal-code"></label></div>
      <div class="two"><label class="f">Ciudad<input class="in" name="city" value="${esc(a.city)}" autocomplete="address-level2"></label><label class="f">Estado<input class="in" name="state" value="${esc(a.state)}" autocomplete="address-level1"></label></div>
      <label class="f">Teléfono<input class="in" name="phone" value="${esc(a.phone)}" inputmode="tel" autocomplete="tel"></label>`;
  }
  const readAddress = (f) => ({ name: f.name.value, street: f.street.value, neighborhood: f.neighborhood.value, zip: f.zip.value, city: f.city.value, state: f.state.value, phone: f.phone.value });

  function checkout(sel) {
    const pickupOk = sel.every((o) => o.pickupLocation);
    const stripe = state.config.payments === 'stripe';
    let mode = 'ship';
    const subtotal = sel.reduce((t, o) => t + o.subtotal, 0);
    const shipEstimate = () => {
      if (mode === 'pickup') return 0;
      const seen = new Set();
      let t = 0;
      const sums = new Map();
      sel.forEach((o) => { const k = `${o.seller.id}:${o.showId || 'o' + o.id}`; sums.set(k, (sums.get(k) || 0) + o.subtotal); });
      sel.forEach((o) => {
        const k = `${o.seller.id}:${o.showId || 'o' + o.id}`;
        const free = o.freeShipMin && sums.get(k) >= o.freeShipMin;
        if (!seen.has(k) && !o.shippingCovered && !free) t += o.shippingRate;
        seen.add(k);
      });
      return t;
    };
    const s = sheet(`<h3>Pagar ${sel.length} pedido${sel.length > 1 ? 's' : ''}</h3>
      <div class="seg" id="fm"><button data-m="ship">Envío a domicilio</button>${pickupOk ? '<button data-m="pickup">Entrega en persona</button>' : ''}</div>
      <form class="stack" id="pf" style="margin-top:14px">
        <div id="addr" class="stack">${addressFields(state.me.address)}</div>
        <div id="pick" class="small muted" hidden>Recoge en: ${esc([...new Set(sel.map((o) => o.pickupLocation))].join(' / '))}</div>
        <div class="stat"><div class="row"><span class="grow muted">Artículos</span><b>${money(subtotal)}</b></div>
          <div class="row"><span class="grow muted">Envío (combinado)</span><b id="shp"></b></div>
          <div class="row" style="margin-top:8px;font-size:18px"><span class="grow">Total</span><b id="tot"></b></div></div>
        <p class="small muted">${state.config.payments === 'disabled'
          ? '⏳ Los pagos aún no están activados en Remate Live. Tus pedidos quedan guardados; te avisaremos cuando puedas pagar.'
          : stripe
          ? '🔒 Pagas aquí mismo con el formulario seguro de Stripe, con tarjeta o en efectivo en OXXO. Remate Live nunca ve ni guarda los datos de tu tarjeta.'
          : '🧪 Modo demostración: no se realiza ningún cargo real.'}</p>
        ${stripe && state.me.card && !state.me.card.expired ? `<button type="button" class="btn primary block" id="payc">⚡ Pagar con ${cardChip(state.me.card)}</button><div class="or"><span>o</span></div>` : ''}
        <button class="btn ${stripe && state.me.card ? 'ghost' : 'primary'} block" id="payb">Pagar</button>
      </form>`);
    const paint = () => {
      $$('#fm button', s.el).forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
      $('#addr', s.el).hidden = mode !== 'ship';
      $('#pick', s.el).hidden = mode !== 'pickup';
      const sh = shipEstimate();
      $('#shp', s.el).textContent = sh ? money(sh) : 'Gratis';
      $('#tot', s.el).textContent = money(subtotal + sh);
      $('#payb', s.el).textContent = `${stripe ? 'Continuar al pago' : 'Pagar'} · ${money(subtotal + sh)}`;
    };
    $$('#fm button', s.el).forEach((b) => { b.onclick = () => { mode = b.dataset.m; paint(); }; });
    paint();
    if (state.config.payments === 'disabled') { $('#payb', s.el).disabled = true; $('#payb', s.el).textContent = 'Pagos en preparación'; }
    const pc = $('#payc', s.el);
    if (pc) pc.onclick = async () => {
      const f = $('#pf', s.el);
      pc.disabled = true;
      pc.textContent = 'Cobrando…';
      try {
        const r = await api('POST', '/api/orders/checkout', { orderIds: sel.map((o) => o.id), fulfillment: mode, address: mode === 'ship' ? readAddress(f) : undefined, useSavedCard: true });
        s.close();
        toast(`✅ Pago aprobado · ${money(r.payment.amount)}`, 'ok', 5000);
        await refreshMe();
        ordersTab = 'active';
        pageOrders({ query: new URLSearchParams() });
      } catch (err) { fail(err); pc.disabled = false; pc.innerHTML = `⚡ Pagar con ${cardChip(state.me.card)}`; }
    };
    $('#pf', s.el).onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('#payb', s.el);
      btn.disabled = true;
      btn.textContent = 'Conectando con el pago…';
      try {
        const r = await api('POST', '/api/orders/checkout', { orderIds: sel.map((o) => o.id), fulfillment: mode, address: mode === 'ship' ? readAddress(e.target) : undefined });
        if (r.client_secret) {
          s.close();
          paymentFormSheet(r);
          return;
        }
        s.close();
        toast(`✅ Pago aprobado · ${money(r.payment.amount)}`, 'ok', 5000);
        await refreshMe();
        ordersTab = 'active';
        pageOrders({ query: new URLSearchParams() });
      } catch (err) { fail(err); btn.disabled = false; paint(); }
    };
  }

  // ─────────── Formulario de pago integrado de Stripe (ui_mode: "form") ───────────
  const STRIPE_APPEARANCE = {
    theme: 'stripe',
    labels: 'auto',
    inputs: 'spaced',
    variables: {
      borderRadius: '4px',
      colorBackground: '#ffffff',
      colorDanger: '#df1b41',
      colorPrimary: '#0570de',
      colorSuccess: '#00c853',
      colorText: '#30313d',
      fontFamily: 'default',
      fontSizeBase: '16px',
      spacingUnit: '4px',
    },
  };
  let stripeJs = null;
  /** Stripe.js se carga desde js.stripe.com en el <head> (requisito PCI); aquí solo se espera a que esté listo. */
  async function getStripe() {
    if (stripeJs) return stripeJs;
    const pk = state.config.stripePublishableKey;
    if (!pk) throw new Error('El pago con tarjeta no está configurado (falta la clave publicable de Stripe).');
    for (let i = 0; i < 50 && typeof window.Stripe !== 'function'; i++) await new Promise((ok) => setTimeout(ok, 100));
    if (typeof window.Stripe !== 'function') throw new Error('No se pudo cargar el formulario de pago. Revisa tu conexión.');
    stripeJs = window.Stripe(pk, { locale: 'es-419' });
    return stripeJs;
  }

  async function paymentFormSheet({ paymentId, client_secret: clientSecret, amount }) {
    let confirming = false;
    const s = sheet(`<h3>Pago seguro · ${money(amount)}</h3>
      <div id="checkout-form" class="stripe-form"><div class="spinner" style="margin:40px auto"></div></div>
      <p class="small muted">🔒 Formulario de Stripe: tus datos de pago van directo a Stripe. Con OXXO recibirás una ficha para pagar en tienda.</p>`, {
      // Si el comprador cierra sin pagar, se cancela la sesión y sus pedidos quedan libres para reintentar.
      onClose: () => { if (!confirming) api('POST', `/api/payments/${paymentId}/cancel`).then(refreshMe).catch(() => {}); },
    });
    try {
      const stripe = await getStripe();
      const checkout = stripe.initCheckoutFormSdk({ clientSecret, appearance: STRIPE_APPEARANCE });
      $('#checkout-form', s.el).innerHTML = '';
      const form = checkout.createForm({ layout: 'expanded' });
      form.mount('#checkout-form');
      const loadActionsResult = await checkout.loadActions();
      if (loadActionsResult.type !== 'success') throw new Error((loadActionsResult.error && loadActionsResult.error.message) || 'No se pudo preparar el pago');
      form.on('confirm', async (event) => {
        confirming = true;
        try {
          // Al confirmar, Stripe regresa a #/pedidos?pago=… donde la app verifica el pago con el servidor.
          const result = await loadActionsResult.actions.confirm({ formConfirmEvent: event });
          if (result && result.type === 'error') { confirming = false; toast(result.error.message, 'err', 5000); }
        } catch (error) {
          confirming = false;
          console.error('Payment confirmation error:', error);
          fail(error);
        }
      });
    } catch (e) {
      fail(e);
      s.close();
    }
  }

  // ─────────── Estadísticas del vendedor ───────────
  let statsDays = 30;
  async function pageStats() {
    if (!requireLogin()) return;
    const a = await api('GET', `/api/seller/analytics?days=${statsDays}`);
    const t = a.totals;
    const delta = (x, y) => { if (!y) return x ? '<span class="delta up">nuevo</span>' : ''; const p = Math.round(((x - y) / y) * 100); return `<span class="delta ${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)}%</span>`; };
    view.innerHTML = `${pageHead('Estadísticas')}
      <div class="seg" style="margin:4px 16px 0">${[7, 30, 90].map((d) => `<button data-d="${d}" class="${d === a.days ? 'on' : ''}">${d} días</button>`).join('')}</div>
      <div class="section">
        <div class="statgrid">
          <div class="stat hero"><div class="muted">Ventas</div><div class="v"><span class="count" data-money="${t.revenue}">${money(t.revenue)}</span> ${delta(t.revenue, a.prev.revenue)}</div><div class="small muted">Neto para ti (con envíos, menos comisión): ${money(t.net)} · periodo anterior ${money(a.prev.revenue)}</div></div>
          <div class="stat"><div class="small muted">Pedidos</div><div class="v count" data-n="${t.orders}">${t.orders}</div><div class="small">${delta(t.orders, a.prev.orders)} <span class="muted">${t.items} artículos</span></div></div>
          <div class="stat"><div class="small muted">Ticket promedio</div><div class="v count" data-money="${t.avgTicket}">${money(t.avgTicket)}</div></div>
          <div class="stat"><div class="small muted">Compradores</div><div class="v count" data-n="${t.buyers}">${t.buyers}</div><div class="small muted">${t.repeatBuyers} repitieron 🔁</div></div>
          <div class="stat"><div class="small muted">Seguidores</div><div class="v count" data-n="${t.followers}">${t.followers}</div><div class="small muted">+${t.newFollowers} en el periodo</div></div>
          <div class="stat"><div class="small muted">Vistas a tus artículos</div><div class="v count" data-n="${t.views}">${t.views}</div><div class="small muted">${t.views ? `${Math.round((t.items / t.views) * 1000) / 10}% se vende` : 'comparte tus enlaces'}</div></div>
        </div>
        <div style="height:12px"></div>${salesChart(a.byDay, `Ventas por día · ${a.days} días`)}
        ${a.bySource.length ? `<h2>¿Cómo vendes?</h2><div class="stat donut-card">${donut(a.bySource)}</div>` : ''}
        <h2>🔥 Tus artículos estrella</h2>
        ${a.topListings.length ? `<div class="list">${a.topListings.map((x, i) => `<a class="item" href="#/p/${x.id}"><span class="rank-n">${i + 1}</span><div class="thumb">${thumb(x.image)}</div><div class="grow" style="min-width:0"><div class="t ellipsis">${esc(x.title)}</div><div class="small muted">👁 ${x.views} vistas · ${x.orders} vendido${x.orders === 1 ? '' : 's'}</div></div><b>${money(x.amount)}</b></a>`).join('')}</div>` : empty('Aún no hay ventas ni vistas en este periodo. Comparte tus artículos 🔗', I.bag)}
        <h2>🎥 Tus transmisiones</h2>
        ${a.shows.length ? `<div class="list">${a.shows.map((x) => `<a class="item" href="#/show/${x.id}"><div class="grow" style="min-width:0"><div class="t ellipsis">${esc(x.title)}</div><div class="small muted">${esc(fmtDate(x.startedAt))}${x.minutes != null ? ` · ${x.minutes} min` : ' · en vivo'} · 👀 pico ${x.peakViewers} · ${x.buyers} comprador${x.buyers === 1 ? '' : 'es'}</div></div><div style="text-align:right"><b>${money(x.revenue)}</b><div class="small muted">${x.sold} vendidos</div></div></a>`).join('')}</div>` : empty('Cuando transmitas, aquí verás espectadores y ventas de cada show', I.live)}
      </div>`;
    bindBack();
    $$('.seg [data-d]').forEach((b) => { b.onclick = () => { statsDays = Number(b.dataset.d); pageStats(); }; });
    bindCharts(view, [a.byDay]);
  }

  // ─────────── Inventario: importar desde CSV ───────────
  function importSheet(after) {
    const cats = state.config.categories || [];
    const conds = state.config.conditions || [];
    const s = sheet(`<h3>📥 Importar artículos</h3>
      <p class="small muted" style="margin-top:0">Sube un CSV (Excel → Guardar como → CSV, o Google Sheets → Descargar → CSV). Columnas: <b>titulo</b> y <b>precio</b> obligatorias; opcionales <b>categoria</b>, <b>condicion</b>, <b>cantidad</b>, <b>descripcion</b>, <b>puja_inicial</b>, <b>compra_directa</b> (si/no). Máx. 300 por archivo. Las fotos las agregas después.</p>
      <button class="btn ghost block" id="tpl">⬇️ Descargar plantilla</button>
      <form class="stack" id="imf" style="margin-top:10px">
        <label class="proof-pick" for="imfile">📄<span id="imname">Elegir archivo CSV</span></label><input type="file" id="imfile" accept=".csv,text/csv" hidden>
        <textarea class="in mono" name="csv" rows="5" placeholder="…o pega aquí el contenido del CSV"></textarea>
        <div id="imres"></div>
        <button class="btn primary block" id="imgo">Revisar archivo</button></form>`);
    $('#tpl', s.el).onclick = () => {
      const rows = ['titulo,categoria,condicion,precio,cantidad,descripcion,puja_inicial,compra_directa',
        `Charizard ex SIR,${cats[0] || 'Pokémon'},${conds[0] || 'Nuevo'},1250,1,Carta en perfecto estado,500,si`,
        `Sobre Prismatic,${cats[0] || 'Pokémon'},Sellado,180,10,,,si`];
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv' }));
      a.download = 'plantilla-remate-live.csv';
      a.click();
    };
    $('#imfile', s.el).onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 500000) return toast('El archivo pasa de 500 KB', 'err');
      $('#imf', s.el).csv.value = await f.text();
      $('#imname', s.el).textContent = f.name;
    };
    let checked = false;
    $('#imf', s.el).onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('#imgo', s.el);
      btn.disabled = true;
      try {
        const r = await api('POST', '/api/listings/import', { csv: e.target.csv.value, dryRun: !checked });
        const errs = r.errors.length ? `<div class="notice warn"><b>${r.errors.length} fila${r.errors.length === 1 ? '' : 's'} con error</b> (no se importan):<ul class="small">${r.errors.slice(0, 8).map((x) => `<li>Fila ${x.row}${x.title ? ` "${esc(x.title)}"` : ''}: ${esc(x.error)}</li>`).join('')}${r.errors.length > 8 ? `<li>…y ${r.errors.length - 8} más</li>` : ''}</ul></div>` : '';
        if (r.dryRun) {
          $('#imres', s.el).innerHTML = `${r.valid ? `<div class="notice ok">✅ <b>${r.valid}</b> artículo${r.valid === 1 ? '' : 's'} listo${r.valid === 1 ? '' : 's'} para importar:<ul class="small">${r.preview.map((x) => `<li>${esc(x.title)} · ${esc(x.category)} · ${money(x.price)} × ${x.quantity}</li>`).join('')}</ul></div>` : ''}${errs}`;
          checked = r.valid > 0;
          btn.textContent = checked ? `Importar ${r.valid} artículo${r.valid === 1 ? '' : 's'}` : 'Revisar de nuevo';
        } else {
          s.close();
          toast(`📦 ${r.created} artículos importados${r.errors.length ? ` · ${r.errors.length} con error` : ''}`, 'ok', 5000);
          if (after) after();
        }
      } catch (err) { fail(err); }
      btn.disabled = false;
    };
    $('#imf', s.el).csv.oninput = () => { checked = false; $('#imgo', s.el).textContent = 'Revisar archivo'; };
  }

  // ─────────── Ofertas ───────────
  function offerSheet(l, after) {
    if (!requireLogin()) return;
    const min = Math.ceil(l.price * 0.4);
    const sug = [0.9, 0.85, 0.8].map((p) => Math.round((l.price * p) / 100) * 100);
    const s = sheet(`<h3>💬 Hacer una oferta</h3>
      <div class="row" style="margin-bottom:10px"><div class="thumb">${thumb(l.image)}</div><div class="grow"><div class="t ellipsis">${esc(l.title)}</div><div class="small muted">Precio: <b>${money(l.price)}</b></div></div></div>
      <div class="chips" style="padding:0;margin-bottom:10px">${sug.map((v) => `<button type="button" class="chip" data-v="${v}">${money(v)}</button>`).join('')}</div>
      <form class="stack" id="ofr"><div class="money-in"><input class="in" name="a" inputmode="decimal" placeholder="Tu oferta" required></div>
        <input class="in" name="m" maxlength="200" placeholder="Mensaje para el vendedor (opcional)">
        <p class="small muted">Mínimo ${money(min)}. El vendedor tiene 48 h para aceptar, rechazar o contraofertar. Si acepta, el artículo es tuyo${state.me.card ? ' y se cobra a tu tarjeta guardada' : ' y lo pagas desde tus pedidos'}.</p>
        <button class="btn primary block">Enviar oferta</button></form>`);
    $$('[data-v]', s.el).forEach((c) => { c.onclick = () => { $('#ofr', s.el).a.value = centsToInput(Number(c.dataset.v)); }; });
    $('#ofr', s.el).onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('POST', `/api/listings/${l.id}/offers`, { amount: toCents(e.target.a.value), message: e.target.m.value });
        s.close(); toast('💬 Oferta enviada. Te avisamos cuando responda.', 'ok', 4000); if (after) after();
      } catch (err) { fail(err); }
    };
  }

  const OFFER_STATUS = { pending: ['Pendiente', 'warn'], countered: ['Contraoferta', 'acc'], accepted: ['Aceptada', 'ok'], rejected: ['Rechazada', 'bad'], withdrawn: ['Retirada', ''], expired: ['Vencida', ''] };
  let offersTab = 'recibidas';
  async function pageOffers({ query } = {}) {
    if (!requireLogin()) return;
    if (query && query.get('tab')) offersTab = query.get('tab');
    const role = offersTab === 'enviadas' ? 'sent' : 'received';
    const list = await api('GET', `/api/offers?role=${role}`);
    view.innerHTML = `${pageHead('Ofertas')}
      <div class="seg" style="margin:4px 16px 0"><button data-t="recibidas" class="${offersTab === 'recibidas' ? 'on' : ''}">Recibidas</button><button data-t="enviadas" class="${offersTab === 'enviadas' ? 'on' : ''}">Enviadas</button></div>
      <div class="section">${list.length ? `<div class="stack">${list.map((o) => {
        const [lbl, k] = OFFER_STATUS[o.status] || [o.status, ''];
        const other = role === 'sent' ? o.seller : o.buyer;
        const active = o.status === 'pending' || o.status === 'countered';
        let acts = '';
        if (role === 'received' && o.status === 'pending') acts = `<button class="btn primary sm" data-r="accept" data-id="${o.id}">Aceptar ${money(o.amount)}</button><button class="btn ghost sm" data-r="counter" data-id="${o.id}">Contraofertar</button><button class="btn ghost sm" data-r="reject" data-id="${o.id}">Rechazar</button>`;
        if (role === 'sent' && o.status === 'countered') acts = `<button class="btn primary sm" data-b="accept" data-id="${o.id}">Aceptar ${money(o.counterAmount)}</button>`;
        if (role === 'sent' && active) acts += `<button class="btn ghost sm" data-b="withdraw" data-id="${o.id}">Retirar</button>`;
        if (o.orderId) acts += `<a class="btn ghost sm" href="#/pedido/${o.orderId}">Ver pedido</a>`;
        return `<div class="order offer-card ${active ? 'active' : ''}"><div class="top"><a class="thumb" href="#/p/${o.listing ? o.listing.id : ''}" style="width:60px;height:60px;border-radius:10px;overflow:hidden;background:var(--card-2);flex-shrink:0;display:grid;place-items:center">${thumb(o.listing && o.listing.image)}</a>
          <div class="grow" style="min-width:0"><div class="t ellipsis"><b>${esc(o.listing ? o.listing.title : 'Artículo eliminado')}</b></div>
          <div class="small muted">${role === 'sent' ? 'Vendedor' : 'De'} @${esc(other.username)} · ${ago(o.updatedAt)}</div>
          <div class="offer-amounts"><span>Precio ${money(o.listing ? o.listing.price : 0)}</span><span class="arrow">→</span><b>${money(o.amount)}</b>${o.counterAmount ? `<span class="arrow">↩</span><b class="acc">${money(o.counterAmount)}</b>` : ''}</div>
          ${o.message ? `<div class="small offer-msg">“${esc(o.message)}”</div>` : ''}
          ${active ? `<div class="small muted">Vence ${esc(fmtDate(o.expiresAt))}</div>` : ''}</div><span class="pill ${k}">${lbl}</span></div>
          ${acts ? `<div class="actions">${acts}</div>` : ''}</div>`;
      }).join('')}</div>` : empty(role === 'sent' ? 'No has hecho ofertas. Busca un artículo y toca "Hacer una oferta".' : 'Aún no recibes ofertas.', I.tag || I.bag)}</div>`;
    bindBack();
    $$('.seg [data-t]').forEach((b) => { b.onclick = () => { offersTab = b.dataset.t; pageOffers(); }; });
    const reload = () => pageOffers();
    $$('[data-r]').forEach((b) => { b.onclick = async () => {
      const o = list.find((x) => String(x.id) === b.dataset.id);
      try {
        if (b.dataset.r === 'counter') {
          const v = await new Promise((resolve) => {
            const cs = sheet(`<h3>Contraoferta</h3><p class="small muted" style="margin-top:0">Te ofrecen ${money(o.amount)}; tu precio es ${money(o.listing.price)}. Propón un punto medio:</p>
              <form class="stack" id="cof"><div class="money-in"><input class="in" name="a" inputmode="decimal" value="${esc(centsToInput(Math.round((o.amount + o.listing.price) / 200) * 100))}" required></div><button class="btn primary block">Enviar contraoferta</button></form>`, { onClose: () => resolve(null) });
            $('#cof', cs.el).onsubmit = (e) => { e.preventDefault(); resolve(toCents(e.target.a.value)); cs.close(); };
          });
          if (!v) return;
          await api('POST', `/api/offers/${o.id}/respond`, { action: 'counter', amount: v });
          toast('↩️ Contraoferta enviada', 'ok');
        } else {
          if (b.dataset.r === 'accept' && !(await confirmSheet(`¿Vender por ${money(o.amount)}?`, `Se crea el pedido para @${o.buyer.username}${o.listing ? ` y se aparta "${o.listing.title}"` : ''}.`, 'Aceptar oferta'))) return;
          await api('POST', `/api/offers/${o.id}/respond`, { action: b.dataset.r });
          toast(b.dataset.r === 'accept' ? '🤝 ¡Vendido! Se creó el pedido.' : 'Oferta rechazada', 'ok');
        }
        refreshMe(); reload();
      } catch (e) { fail(e); }
    }; });
    $$('[data-b]').forEach((b) => { b.onclick = async () => {
      try { const r = await api('POST', `/api/offers/${b.dataset.id}/action`, { action: b.dataset.b }); if (b.dataset.b === 'accept') { toast('🤝 ¡Trato hecho!', 'ok'); go(`#/pedido/${r.orderId}`); } else reload(); } catch (e) { fail(e); }
    }; });
  }

  // ─────────── Búsquedas guardadas ───────────
  async function savedSearchesSheet() {
    const list = await api('GET', '/api/saved-searches');
    const s = sheet(`<h3>🔔 Búsquedas guardadas</h3><p class="small muted" style="margin-top:0">Te avisamos cuando alguien publique algo que coincida.</p>
      ${list.length ? `<div class="list">${list.map((x) => `<div class="item"><span class="grow"><a href="#/buscar?q=${encodeURIComponent(x.q)}"><b>${esc(x.q)}</b></a><span class="small muted block">${x.category ? esc(x.category) : 'Todas las categorías'}${x.maxPrice ? ` · hasta ${money(x.maxPrice)}` : ''}</span></span><button class="btn ghost sm" data-del="${x.id}" aria-label="Borrar">${I.trash}</button></div>`).join('')}</div>` : empty('Busca algo y toca "Guardar búsqueda" para recibir avisos.', I.bell)}`);
    $$('[data-del]', s.el).forEach((b) => { b.onclick = async () => { try { await api('DELETE', `/api/saved-searches/${b.dataset.del}`); s.close(); savedSearchesSheet(); } catch (e) { fail(e); } }; });
  }

  // ─────────── Tarjeta para pujar ───────────
  async function cardSheet({ reason = '', onDone } = {}) {
    if (!requireLogin()) return;
    const needAddr = !state.me.address;
    const has = state.me.card;
    const s = sheet(`<h3>💳 ${has ? 'Cambiar tarjeta' : 'Tarjeta para pujar'}</h3>
      ${reason ? `<div class="notice" style="margin-bottom:10px">${esc(reason)}</div>` : ''}
      <div class="card-why">
        <div><span>🔒</span><span>La guarda <b>Stripe</b>. Remate Live nunca ve ni guarda el número.</span></div>
        <div><span>🏆</span><span><b>Solo se cobra si ganas</b> una subasta, con el envío incluido.</span></div>
        <div><span>🚫</span><span>Así no hay pujas falsas: todos los postores son reales.</span></div>
      </div>
      <form class="stack" id="cf">
        ${needAddr ? `<h4 style="margin:6px 0 0">Dirección de envío</h4>${addressFields({})}` : ''}
        <div id="card-el" class="stripe-form"><div class="spinner" style="margin:30px auto"></div></div>
        <button class="btn primary block" id="cfb" disabled>${needAddr ? 'Guardar dirección y tarjeta' : 'Guardar tarjeta'}</button>
      </form>`);
    const btn = $('#cfb', s.el);
    let stripe = null;
    let elements = null;
    let simulated = false;
    try {
      const r = await api('POST', '/api/me/card/setup');
      if (r.saved) {
        simulated = true;
        $('#card-el', s.el).innerHTML = `<div class="saved-card">${cardChip(r.card)}<span class="small muted">🧪 Modo demostración: se guardó una tarjeta de prueba.</span></div>`;
      } else {
        stripe = await getStripe();
        elements = stripe.elements({ clientSecret: r.clientSecret, appearance: STRIPE_APPEARANCE });
        $('#card-el', s.el).innerHTML = '';
        elements.create('payment', { layout: 'tabs' }).mount($('#card-el', s.el));
      }
      btn.disabled = false;
    } catch (e) { fail(e); s.close(); return; }
    $('#cf', s.el).onsubmit = async (e) => {
      e.preventDefault();
      btn.disabled = true;
      btn.textContent = 'Verificando con tu banco…';
      try {
        if (needAddr) await api('PATCH', '/api/me', { address: readAddress(e.target) });
        if (!simulated) {
          const res = await stripe.confirmSetup({ elements, redirect: 'if_required', confirmParams: { return_url: `${location.origin}/#/cuenta?tarjeta=1` } });
          if (res.error) throw new Error(res.error.message);
          await api('POST', '/api/me/card/confirm', { setupId: res.setupIntent.id });
        }
        await refreshMe();
        s.close();
        toast(`💳 Tarjeta lista${state.me.card ? ` · •••• ${state.me.card.last4}` : ''}. ¡Ya puedes pujar!`, 'ok', 4000);
        if (onDone) onDone();
      } catch (err) { fail(err); btn.disabled = false; btn.textContent = 'Intentar de nuevo'; }
    };
  }
  const CARD_BRANDS = { visa: 'VISA', mastercard: 'Mastercard', amex: 'AMEX', carnet: 'Carnet' };
  const cardChip = (c) => `<span class="card-chip ${esc(c.brand)}"><b>${esc(CARD_BRANDS[c.brand] || String(c.brand || '').toUpperCase())}</b> •••• ${esc(c.last4)}</span>`;

  /** Segunda oportunidad: el vendedor elige a otro postor y se le cobra su puja máxima. */
  async function secondChanceSheet(o, reload) {
    const opts = await api('GET', `/api/orders/${o.id}/second-chance`);
    const s = sheet(`<h3>Ofrecer a otro postor</h3>
      <p class="small muted" style="margin-top:0">El cobro a @${esc(o.buyer.username)} no se completó. Elige a quién dárselo: se le cobra automáticamente <b>su puja más alta</b> con su tarjeta guardada. El pedido actual se cancela y cuenta como falta para @${esc(o.buyer.username)}.</p>
      ${opts.length ? `<div class="list">${opts.map((c, i) => `<button class="item btn-item ${c.eligible ? '' : 'disabled'}" data-u="${c.user.id}" ${c.eligible ? '' : 'disabled'}>
          <span class="rank">${i + 1}</span>${avatar(c.user, 'sm')}<span class="grow"><b>@${esc(c.user.username)}</b><span class="small muted block">${c.eligible ? (c.hasCard ? '💳 Tarjeta verificada' : 'Pagará a mano') : 'No disponible (sin tarjeta, suspendido o bloqueado)'}</span></span><b>${money(c.amount)}</b></button>`).join('')}</div>`
        : empty('Nadie más pujó en esta subasta', I.users)}`);
    $$('[data-u]', s.el).forEach((b) => { b.onclick = async () => {
      const c = opts.find((x) => String(x.user.id) === b.dataset.u);
      if (!(await confirmSheet(`¿Dárselo a @${c.user.username}?`, `Se le cobrará ${money(c.amount)} más envío con su tarjeta.`, 'Sí, ofrecer', 'primary'))) return;
      try {
        const r = await api('POST', `/api/orders/${o.id}/second-chance`, { userId: c.user.id });
        s.close();
        toast(r.charge.ok ? `✅ Cobrado a @${c.user.username}. ¡Vendido!` : `Pedido creado para @${c.user.username}: ${r.charge.message}`, r.charge.ok ? 'ok' : 'err', 5000);
        go(`#/pedido/${r.order.id}`);
      } catch (e) { fail(e); }
    }; });
  }

  // ─────────── Mi tienda (vendedor) ───────────
  /** Meta de ventas del mes: anillo de progreso, mini gráfica de 7 días y lo que falta por día. */
  function goalCard(g) {
    const R = 46; const C = 2 * Math.PI * R;
    const pct = g.pct == null ? 0 : Math.min(100, g.pct);
    const max7 = Math.max(1, ...g.last7.map((x) => x.amount));
    const spark = g.last7.map((x, i) => `<i style="--h:${Math.max(6, Math.round((x.amount / max7) * 100))}%;--i:${i}" class="${x.amount ? '' : 'z'}" title="${esc(new Date(x.day).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' }))}: ${esc(money(x.amount))}"></i>`).join('');
    const month = g.month.charAt(0).toUpperCase() + g.month.slice(1);
    if (!g.goal) {
      return `<button class="goal-card empty-goal" id="goal-edit"><span class="goal-e">🎯</span><span class="grow"><b>Ponte una meta para ${esc(g.month)}</b><span class="small muted block">Llevas <b class="count" data-money="${g.revenue}">${money(g.revenue)}</b> este mes. Con una meta verás cuánto te falta por día.</span></span>${I.chev}</button>`;
    }
    const done = g.revenue >= g.goal;
    return `<div class="goal-card ${done ? 'done' : ''}">
      <div class="goal-ring"><svg viewBox="0 0 110 110" aria-hidden="true"><defs><linearGradient id="gg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${done ? '#ffd36b' : '#8b6cff'}"/><stop offset="1" stop-color="${done ? '#2fd18b' : '#ff3b8a'}"/></linearGradient></defs>
        <circle class="gr-bg" cx="55" cy="55" r="${R}"/><circle class="gr-fg" cx="55" cy="55" r="${R}" stroke="url(#gg)" style="--c:${C.toFixed(1)};--o:${(C * (1 - pct / 100)).toFixed(1)}"/></svg>
        <div class="gr-c ${g.pct >= 100 ? 'long' : ''}"><b class="count" data-n="${g.pct}">${g.pct}</b><span>%</span></div></div>
      <div class="grow" style="min-width:0">
        <div class="row"><b class="grow">${done ? '🏆 ¡Meta cumplida!' : `🎯 Meta de ${esc(month)}`}</b><button class="link-btn small" id="goal-edit">Editar</button></div>
        <div class="goal-v"><span class="count" data-money="${g.revenue}">${money(g.revenue)}</span> <span class="muted small">de ${money(g.goal)}</span></div>
        <div class="small muted">${done ? `Superaste tu meta por ${money(g.revenue - g.goal)} · ${pl(g.orders, 'pedido', 'pedidos')}` : `Faltan ${money(g.goal - g.revenue)} · ${pl(g.daysLeft, 'día', 'días')} · ≈ <b>${money(g.perDay)}/día</b>`}</div>
        <div class="spark" aria-label="Ventas de los últimos 7 días">${spark}</div></div></div>`;
  }
  function paintGoal(g) {
    const box = $('#goal');
    if (!box) return;
    box.innerHTML = goalCard(g);
    $('#goal-edit', box).onclick = () => goalSheet(g);
    try {
      if (g.goal && g.revenue >= g.goal && localStorage.getItem('rl-goal-done') !== g.monthKey) {
        localStorage.setItem('rl-goal-done', g.monthKey);
        setTimeout(() => { confetti(view); toast('🏆 ¡Cumpliste tu meta del mes!', 'ok', 4000); }, 900);
      }
    } catch { /* privado */ }
  }
  function goalSheet(g) {
    const sug = [5000, 10000, 20000, 50000].map((x) => x * 100);
    const sh = sheet(`<h3>🎯 Meta de ventas de ${esc(g.month)}</h3>
      <p class="small muted" style="margin-top:0">Cuenta lo pagado en el mes (sin envío). Solo tú la ves.</p>
      <div class="chips" style="padding:0;margin-bottom:10px">${sug.map((v) => `<button type="button" class="chip" data-v="${v}">${money(v)}</button>`).join('')}</div>
      <form class="stack" id="gf"><div class="money-in"><input class="in" name="g" inputmode="decimal" placeholder="Ej. 15000" value="${g.goal ? esc(centsToInput(g.goal)) : ''}"></div>
        <button class="btn primary block">Guardar meta</button>${g.goal ? '<button type="button" class="btn ghost block" id="gclear">Quitar meta</button>' : ''}</form>`);
    $$('[data-v]', sh.el).forEach((c) => { c.onclick = () => { $('#gf', sh.el).g.value = centsToInput(Number(c.dataset.v)); }; });
    const save = async (goal) => {
      try { const r = await api('PATCH', '/api/seller/goal', { goal }); sh.close(); paintGoal(r); toast(goal ? '🎯 Meta guardada' : 'Meta quitada', 'ok'); } catch (err) { fail(err); }
    };
    $('#gf', sh.el).onsubmit = (e) => { e.preventDefault(); save(toCents(e.target.g.value || '0')); };
    const cl = $('#gclear', sh.el);
    if (cl) cl.onclick = () => save(0);
  }

  async function pageShop() {
    if (!requireLogin()) return;
    const d = await api('GET', '/api/seller/dashboard');
    const rate = (d.commissionRate * 100).toLocaleString('es-MX', { maximumFractionDigits: 1 });
    view.innerHTML = `<div class="pagehead"><h1 style="padding-left:6px">Mi tienda</h1>
        <button class="icon-btn" id="share" aria-label="Compartir">${I.share}</button><a class="icon-btn" href="#/cuenta" aria-label="Ajustes">${I.gear}</a></div>
      <div class="store-head">${avatar(d.user, 'lg')}<h2>${esc(d.user.username)}</h2><a class="muted" href="#/u/${esc(d.user.username)}">Ver perfil ›</a></div>
      <div id="goal"></div>
      <a class="stats-cta" href="#/tienda/estadisticas"><span class="sc-ic">📊</span><span class="grow"><b>Estadísticas</b><span class="small block">Ventas, artículos estrella, espectadores y seguidores</span></span>${I.chev}</a>
      <div class="kpis">
        <a class="kpi" href="#/tienda/ventas">${I.box}<div class="l">Mis ventas ›</div><div class="v">${d.toShip}</div><div class="s">Por preparar</div></a>
        <a class="kpi" href="#/tienda/listados">${I.list}<div class="l">Listados ›</div><div class="v">${d.listings}</div><div class="s">Disponibles</div></a>
        <a class="kpi" href="#/tienda/ganancias">${I.wallet}<div class="l">Ganancias ›</div><div class="v">${money(d.earnings.available)}</div><div class="s">Saldo disponible</div></a>
      </div>
      <div class="section" style="padding-top:0"><h2>Próximamente <a href="#/tienda/evento">+ Programar</a></h2>
        ${d.upcoming.length ? `<div class="list">${d.upcoming.map((s) => `<div class="item"><div class="thumb">${s.cover ? `<img src="${esc(s.cover)}" alt="">` : catStyle(s.category)[2]}</div>
          <a class="grow" href="#/show/${s.id}" style="min-width:0;color:inherit;text-decoration:none"><div class="t ellipsis">${esc(s.title)}</div><div class="small muted">${s.status === 'live' ? '<span class="pill live">EN VIVO</span>' : esc(fmtDate(s.scheduledAt))}</div></a>
          ${s.status === 'live' ? `<a class="btn live sm" href="#/show/${s.id}">Entrar</a>` : `<a class="icon-btn sm" href="#/show/${s.id}?cola=1" aria-label="Preparar la cola de subastas" title="Cola de subastas">📋</a><button class="icon-btn sm" data-promo="${s.id}" aria-label="Promocionar" title="Promocionar">📣</button><a class="btn ghost sm" href="#/tienda/evento/${s.id}">Editar</a><button class="icon-btn sm danger" data-del="${s.id}" aria-label="Borrar evento" title="Borrar evento">${I.trash}</button>`}</div>`).join('')}</div>`
          : `<div class="empty">${I.cal}<div>No tienes eventos próximos</div></div>`}
      </div>
      ${!d.canSell || (!d.stripe.transfersActive && d.provider === 'stripe') ? `<div class="section" style="padding-top:0"><a class="item" href="#/tienda/ganancias" style="border:1px solid #6b5a2a">${I.wallet}<div class="grow"><b>${d.stripe.connected ? 'Termina tu verificación en Stripe' : 'Configura tus depósitos'}</b><div class="small muted">${d.canSell ? 'Para recibir el dinero de tus ventas.' : 'Necesitas Stripe para transmitir y vender.'}</div></div>${I.chev}</a></div>` : ''}
      ${d.referral && d.referral.zeroFee ? `<div class="section" style="padding-top:0"><div class="invite-card">
        <div class="row"><div class="grow"><b>Invita a tus compradores</b><div class="small muted">0% de comisión en lo que les vendas a quienes se registren con tu enlace.</div></div><span class="zero">0%</span></div>
        <div class="row small muted" style="margin:8px 0">${I.users}<span>${d.referral.buyers} comprador${d.referral.buyers === 1 ? '' : 'es'} invitado${d.referral.buyers === 1 ? '' : 's'} · ${money(d.referral.saved)} vendidos sin comisión</span></div>
        <button class="btn primary block" id="invite">${I.share}Compartir mi enlace</button></div></div>` : ''}
      ${d.founder ? `<div class="section" style="padding-top:0"><div class="founder-card"><span class="fc-star">🌟</span><div class="grow"><b>Vendedor fundador</b><div class="small muted">${d.founder.feeUntil ? `Tu comisión especial de ${rate}% sigue hasta el ${esc(fmtDay(d.founder.feeUntil))}.` : 'Gracias por ser de los primeros vendedores de Remate Live.'}</div></div></div></div>` : ''}
      <div class="commission"><div><b style="font-size:17px;color:var(--text)">Comisión de venta</b><div class="small muted">Sin mensualidades · no se cobra sobre el envío${d.founder && d.founder.feeUntil ? ` · después ${(d.baseCommissionRate * 100).toLocaleString('es-MX', { maximumFractionDigits: 1 })}%` : ''}</div></div><b>${rate}%</b></div>
      <div class="section" style="padding-top:0"><div class="btns"><a class="btn primary" href="#/tienda/evento">${I.cal}Programar evento</a><a class="btn ghost" href="#/tienda/publicar">${I.plus}Nueva publicación</a></div>
        <div style="height:10px"></div><button class="btn live block" id="golive">🔴 Transmitir ahora</button></div>
      ${state.me && state.me.counts && state.me.counts.offers ? `<div class="section" style="padding-bottom:0"><a class="item offers-cta" href="#/ofertas"><span class="pill warn">${state.me.counts.offers}</span><div class="grow"><b>Ofertas por responder</b><div class="small muted">Vencen en 48 h</div></div>${I.chev}</a></div>` : ''}
      ${d.awaitingPayment ? `<div class="section"><a class="item" href="#/tienda/ventas"><span class="pill warn">${d.awaitingPayment}</span><div class="grow">Pedidos esperando pago del comprador</div>${I.chev}</a></div>` : ''}
      <div class="section" style="padding-bottom:0"><a class="item grow-cta" href="#/vender">📣<div class="grow"><b>Haz crecer tu tienda</b><div class="small muted">Kit de promoción, invita a tus compradores y a otros vendedores</div></div>${I.chev}</a></div>
      <div class="section"><h2>Historial de transmisiones</h2>
        ${d.pastShows.length ? `<div class="list">${d.pastShows.map((s) => `<div class="item past-show"><a class="grow" href="#/show/${s.id}" style="min-width:0"><div class="t ellipsis">${esc(s.title)}</div><div class="small muted">${esc(fmtDate(s.endedAt || s.scheduledAt))} · ${s.sold} vendidos · <b>${money(s.revenue)}</b></div></a><a class="btn ghost sm" href="#/tienda/evento?repetir=${s.id}" title="Programar otro igual">🔁 Repetir</a></div>`).join('')}</div>` : empty('Aún no has transmitido', I.live)}
      </div>`;
    const inv = $('#invite');
    if (inv) inv.onclick = async () => {
      await shareLink(`/t/${encodeURIComponent(d.user.username)}?invita=1`, `${d.user.displayName} en Remate Live`, 'Sígueme en Remate Live: subastas en vivo de coleccionables');
    };
    $('#share').onclick = async () => {
      await shareLink(`/t/${encodeURIComponent(d.user.username)}`, d.user.displayName, 'Mi tienda en Remate Live');
    };
    paintGoal(d.goal);
    $('#golive').onclick = () => quickLive();
    $$('[data-del]').forEach((b) => { b.onclick = async () => {
      const sh = d.upcoming.find((x) => String(x.id) === b.dataset.del);
      if (await cancelShow(sh)) pageShop();
    }; });
    $$('[data-promo]').forEach((b) => { b.onclick = () => promoKit(d.upcoming.find((x) => String(x.id) === b.dataset.promo), d.user); });
  }

  const fmtDay = (ts) => new Date(ts).toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'long', year: 'numeric' });

  /** Borra (o cancela) un show programado, con confirmación. Devuelve true si se borró. */
  async function cancelShow(sh) {
    if (!sh) return false;
    const ok = await confirmSheet(`¿Borrar "${sh.title}"?`, 'Se quitará de tu agenda y avisaremos a quienes pidieron recordatorio. Los artículos que agregaste siguen en tus listados.', 'Sí, borrar', 'live');
    if (!ok) return false;
    try {
      const r = await api('DELETE', `/api/shows/${sh.id}`);
      toast(r.deleted ? '🗑 Evento borrado' : 'Evento cancelado (queda en tu historial porque tuvo movimientos)', 'ok');
      return true;
    } catch (e) { fail(e); return false; }
  }

  /** Kit de promoción de un show: textos listos para WhatsApp/Facebook/Instagram e imagen para historias. */
  function promoKit(sh, seller) {
    if (!sh) return;
    const link = `${location.origin}/s/${sh.id}`;
    const when = sh.status === 'live' ? '¡AHORA EN VIVO!' : fmtDate(sh.scheduledAt);
    const texts = {
      wa: `🔴 ${sh.status === 'live' ? '¡Estoy EN VIVO!' : `Show en vivo: ${when}`}\n"${sh.title}"\nSubastas desde $1 y sorteos 🎁 Entra, puja y paga seguro con tarjeta:\n${link}`,
      fb: `📣 ${sh.title}\n🗓 ${when}\n\nTe espero en mi transmisión en vivo en Remate Live: subastas, sorteos y compra directa. Pagas con tarjeta de forma segura y te llega a tu casa 📦\n\n👉 ${link}`,
      ig: `🔴 ${sh.title}\n🗓 ${when}\nLink en mi bio o en historias 👆\n#subastas #coleccionables #envivo #remateLive`,
    };
    const s = sheet(`<h3>📣 Promociona tu show</h3>
      <p class="small muted" style="margin-top:0">Comparte en tus grupos y redes. El enlace se ve con la portada de tu show.</p>
      <div class="promo-img"><canvas id="pk-c" width="1080" height="1350"></canvas></div>
      <div class="btns"><button class="btn primary" id="pk-dl">${I.download}Descargar imagen</button><button class="btn ghost" id="pk-sh">${I.share}Compartir</button></div>
      ${[['wa', 'WhatsApp'], ['fb', 'Facebook'], ['ig', 'Instagram']].map(([k, l]) => `<div class="promo-txt"><div class="row"><b class="grow">${l}</b><button class="btn ghost sm" data-cp="${k}">Copiar</button></div><pre>${esc(texts[k])}</pre></div>`).join('')}
      <div class="btns"><a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(texts.wa)}">WhatsApp</a><a class="btn fb" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}">Facebook</a></div>`);
    const cv = $('#pk-c', s.el);
    drawPromo(cv, sh, seller, when).catch(() => {});
    $$('[data-cp]', s.el).forEach((b) => { b.onclick = async () => { try { await navigator.clipboard.writeText(texts[b.dataset.cp]); toast('📋 Texto copiado', 'ok'); } catch { toast('No se pudo copiar', 'err'); } }; });
    const blob = () => new Promise((res) => cv.toBlob(res, 'image/png'));
    $('#pk-dl', s.el).onclick = async () => {
      const b = await blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `remate-live-show-${sh.id}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };
    $('#pk-sh', s.el).onclick = async () => {
      try {
        const b = await blob();
        const file = new File([b], `show-${sh.id}.png`, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], text: texts.wa });
        else await shareLink(`/s/${sh.id}`, sh.title, texts.wa);
      } catch { /* cancelado */ }
    };
  }

  /** Dibuja la imagen de promoción (1080x1350, formato vertical para Instagram/Facebook/WhatsApp). */
  async function drawPromo(cv, sh, seller, when) {
    const g = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#1b1036'); bg.addColorStop(0.55, '#0d0b1a'); bg.addColorStop(1, '#2a0e22');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const [c1, c2, emoji] = catStyle(sh.category);
    const load = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
    // Portada
    const box = { x: 90, y: 200, w: 900, h: 700 };
    g.save();
    roundRect(g, box.x, box.y, box.w, box.h, 48); g.clip();
    const cg = g.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
    cg.addColorStop(0, c1); cg.addColorStop(1, c2);
    g.fillStyle = cg; g.fillRect(box.x, box.y, box.w, box.h);
    let drew = false;
    if (sh.cover) {
      try {
        const im = await load(sh.cover);
        const k = Math.max(box.w / im.width, box.h / im.height);
        g.drawImage(im, box.x + (box.w - im.width * k) / 2, box.y + (box.h - im.height * k) / 2, im.width * k, im.height * k);
        drew = true;
      } catch { /* sin portada */ }
    }
    if (!drew) { g.font = '260px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emoji, W / 2, box.y + box.h / 2); }
    g.restore();
    // Encabezado
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#ff2d55'; roundRect(g, 90, 92, sh.status === 'live' ? 250 : 300, 70, 35); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 36px system-ui, sans-serif';
    g.fillText(sh.status === 'live' ? '● EN VIVO' : '● SHOW EN VIVO', 120, 140);
    g.textAlign = 'right'; g.font = 'bold 40px system-ui, sans-serif'; g.fillStyle = '#b9a6ff';
    g.fillText('Remate Live', W - 90, 142);
    // Título
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 64px system-ui, sans-serif';
    const lines = wrapText(g, sh.title, 900).slice(0, 2);
    lines.forEach((ln, i) => g.fillText(ln, 90, 1000 + i * 76));
    let y = 1000 + lines.length * 76 + 10;
    g.font = '44px system-ui, sans-serif'; g.fillStyle = '#ffd166';
    g.fillText(when, 90, y); y += 64;
    g.fillStyle = '#c9c6dd'; g.font = '40px system-ui, sans-serif';
    g.fillText(`@${seller.username} · Subastas desde $1 · Sorteos`, 90, y);
    // Pie con el enlace
    g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, H - 110, W, 110);
    g.fillStyle = '#fff'; g.font = 'bold 38px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText(`${location.host}/s/${sh.id}`, W / 2, H - 42);
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function wrapText(g, text, max) {
    const words = String(text).split(/\s+/);
    const out = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (g.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t;
    }
    if (cur) out.push(cur);
    if (out.length > 2) out[1] = `${out[1].replace(/.{0,2}$/, '')}…`;
    return out;
  }

  // ─────────── Alta de vendedor (asistente en 3 pasos) ───────────
  async function pageSellerSignup({ query }) {
    if (!requireLogin()) return;
    const me = state.me;
    if (me.isSeller) { go('#/tienda'); return; }
    const code = (query.get('code') || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
    const rate = (state.config.commissionRate * 100).toLocaleString('es-MX', { maximumFractionDigits: 1 });
    const EXP = state.config.sellerExperience || { nuevo: 'Empiezo a vender', otro: 'Otro' };
    const EXP_ICON = { nuevo: '🌱', facebook: '📘', instagram: '📸', marketplace: '🛒', tienda: '🏬', otro: '✨' };
    const data = { storeName: me.displayName || me.username, city: '', categories: [], experience: '', acceptTerms: false };
    let step = 0;
    const STEPS = ['Tu tienda', 'Qué vendes', 'Compromisos'];
    function paint() {
      view.innerHTML = `${pageHead('Conviértete en vendedor')}
        <div class="section"><div class="wiz-steps">${STEPS.map((t, i) => `<div class="ws ${i < step ? 'done' : i === step ? 'on' : ''}"><i>${i < step ? '✓' : i + 1}</i><span>${t}</span></div>`).join('')}</div>
        <div class="wiz-bar"><i style="width:${((step + 1) / STEPS.length) * 100}%"></i></div></div>
        <form class="section stack wiz" id="wz">${[stepStore, stepWhat, stepTerms][step]()}
          <div class="btns">${step ? '<button type="button" class="btn ghost" id="wprev">Atrás</button>' : ''}<button class="btn primary" id="wnext">${step === STEPS.length - 1 ? '🏪 Activar mi tienda' : 'Continuar'}</button></div>
        </form>`;
      bindBack();
      const f = $('#wz');
      $$('[data-cat]', f).forEach((b) => { b.onclick = () => {
        const c = b.dataset.cat; const i = data.categories.indexOf(c);
        if (i >= 0) data.categories.splice(i, 1); else if (data.categories.length < 5) data.categories.push(c); else toast('Elige hasta 5 categorías');
        b.classList.toggle('on', data.categories.includes(c));
      }; });
      $$('[data-exp]', f).forEach((b) => { b.onclick = () => { data.experience = b.dataset.exp; $$('[data-exp]', f).forEach((x) => x.classList.toggle('on', x === b)); }; });
      const prev = $('#wprev');
      if (prev) prev.onclick = () => { save(f); step--; paint(); };
      f.onsubmit = async (e) => {
        e.preventDefault();
        save(f);
        const err = validate();
        if (err) return toast(err, 'err');
        if (step < STEPS.length - 1) { step++; paint(); window.scrollTo(0, 0); return; }
        const btn = $('#wnext'); btn.disabled = true; btn.textContent = 'Activando…';
        try {
          state.me = await api('POST', '/api/me/seller', data);
          updateBadges();
          if (code) { try { await api('POST', '/api/seller-invites/redeem', { code }); await refreshMe(); } catch (x) { toast(x.message, 'err', 5000); } }
          done();
        } catch (x) { fail(x); btn.disabled = false; btn.textContent = '🏪 Activar mi tienda'; }
      };
    }
    function save(f) {
      if (f.storeName) data.storeName = f.storeName.value.trim();
      if (f.city) data.city = f.city.value.trim();
      if (f.acceptTerms) data.acceptTerms = f.acceptTerms.checked;
    }
    function validate() {
      if (step === 0 && data.storeName.length < 3) return 'El nombre de tu tienda debe tener al menos 3 letras';
      if (step === 1 && !data.categories.length) return 'Elige al menos una categoría';
      if (step === 1 && !data.experience) return 'Cuéntanos tu experiencia vendiendo';
      if (step === 2 && !data.acceptTerms) return 'Acepta los compromisos para vendedores';
      return '';
    }
    function stepStore() {
      return `<div class="wiz-head"><span class="wh-e">🏪</span><h2>Tu tienda</h2><p class="muted">Así te verán los compradores. Puedes cambiarlo después.</p></div>
        <div class="row" style="gap:12px">${avatar(me, 'lg')}<div class="grow"><b>@${esc(me.username)}</b><div class="small muted">Tu enlace: ${esc(location.host)}/t/${esc(me.username)}</div></div></div>
        <label class="f">Nombre de tu tienda<input class="in" name="storeName" maxlength="40" value="${esc(data.storeName)}" placeholder="Ej. Cartas del Norte" required></label>
        <label class="f">Ciudad desde donde envías <span class="muted">(opcional)</span><input class="in" name="city" maxlength="60" value="${esc(data.city)}" placeholder="Ej. Monterrey, N.L."></label>`;
    }
    function stepWhat() {
      return `<div class="wiz-head"><span class="wh-e">🎯</span><h2>¿Qué vendes?</h2><p class="muted">Elige hasta 5 categorías. Te mostraremos a compradores que buscan eso.</p></div>
        <div class="chips wrap">${state.config.categories.map((c) => `<button type="button" class="chip ${data.categories.includes(c) ? 'on' : ''}" data-cat="${esc(c)}">${catStyle(c)[2]} ${esc(c)}</button>`).join('')}</div>
        <h3 style="margin:8px 0 0">¿Ya vendes en otro lado?</h3>
        <div class="exp-grid">${Object.entries(EXP).map(([k, l]) => `<button type="button" class="exp ${data.experience === k ? 'on' : ''}" data-exp="${k}"><span>${EXP_ICON[k] || '✨'}</span>${esc(l)}</button>`).join('')}</div>`;
    }
    function stepTerms() {
      return `<div class="wiz-head"><span class="wh-e">🤝</span><h2>Compromisos del vendedor</h2><p class="muted">Lo que hace que los compradores confíen y regresen.</p></div>
        <ul class="commit">
          <li><b>📦 Envío a tiempo:</b> envías en máximo 3 días hábiles y subes la guía.</li>
          <li><b>📸 Descripciones honestas:</b> fotos reales y condición correcta de cada pieza.</li>
          <li><b>🔒 Ventas dentro de Remate Live:</b> no pides pagos por fuera; así ambos quedan protegidos.</li>
          <li><b>💬 Trato respetuoso</b> en el chat y los mensajes.</li>
          <li><b>💸 Comisión de ${rate}%</b> sobre lo vendido (sin contar el envío). Sin mensualidades.</li>
          <li><b>🏦 Depósitos con Stripe:</b> para transmitir y recibir pagos verificas tu identidad y tu CLABE con Stripe.</li>
        </ul>
        <label class="terms-check"><input type="checkbox" class="check" name="acceptTerms" ${data.acceptTerms ? 'checked' : ''}><span>Acepto los compromisos y los <a href="#/legal/terminos" target="_blank">Términos y condiciones</a> para vendedores.</span></label>`;
    }
    function done() {
      const m = state.me;
      view.innerHTML = `${pageHead('¡Tienda activa!')}
        <div class="section center"><div class="done-burst">🎉</div><h1 style="margin:6px 0">¡Bienvenido, ${esc(m.displayName)}!</h1>
          <p class="muted">Tu tienda ya está activa${m.founder ? ' con beneficio de 🌟 vendedor fundador' : ''}. Completa estos pasos para tu primera venta:</p></div>
        <div class="section"><div class="list checklist">
          <a class="item" href="#/tienda/ganancias"><span class="ck">1</span><div class="grow"><b>Configura tus depósitos</b><div class="small muted">Stripe verifica tu identidad y tu CLABE (5 min)</div></div>${I.chev}</a>
          <a class="item" href="#/tienda/publicar"><span class="ck">2</span><div class="grow"><b>Publica tu primer artículo</b><div class="small muted">O importa tu catálogo con CSV</div></div>${I.chev}</a>
          <a class="item" href="#/tienda/evento"><span class="ck">3</span><div class="grow"><b>Programa tu primer show</b><div class="small muted">Y compártelo con el kit de promoción</div></div>${I.chev}</a>
        </div><div style="height:12px"></div><a class="btn primary block" href="#/tienda">Ir a Mi tienda</a></div>`;
      bindBack();
    }
    paint();
  }

  /** Contraseña temporal (personal creado por administración): hay que cambiarla antes de usar la app. */
  async function pageForcePassword() {
    view.innerHTML = `<div class="hero-auth"><div class="auth-orbs" aria-hidden="true"><i></i><i></i><i></i></div><span class="wh-e" style="font-size:52px">🔐</span><h1>Crea tu contraseña</h1>
        <p class="muted">Hola <b>@${esc(state.me.username)}</b>. Entraste con una contraseña temporal; elige una nueva y personal para continuar.</p></div>
      <div class="section"><div class="auth-card"><form class="stack" id="fpw">
        <label class="f">Contraseña temporal<input class="in" type="password" name="current" autocomplete="current-password" required></label>
        <label class="f">Nueva contraseña<input class="in" type="password" name="next" autocomplete="new-password" minlength="10" required></label>
        <label class="f">Repite la nueva contraseña<input class="in" type="password" name="again" autocomplete="new-password" minlength="10" required></label>
        <ul class="pw-rules small muted"><li data-r="len">Al menos 10 caracteres</li><li data-r="mix">Letras y números</li><li data-r="eq">Coinciden</li></ul>
        <button class="btn primary block">Guardar y continuar</button>
        <button type="button" class="btn ghost block" id="fpo">Cerrar sesión</button>
      </form></div></div>`;
    const f = $('#fpw');
    const check = () => {
      const v = f.next.value;
      const ok = { len: v.length >= 10, mix: /[a-zA-Z]/.test(v) && /\d/.test(v), eq: v && v === f.again.value };
      $$('.pw-rules li', f).forEach((li) => li.classList.toggle('ok', ok[li.dataset.r]));
      return ok.len && ok.mix && ok.eq;
    };
    f.next.oninput = check; f.again.oninput = check;
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!check()) return toast('Revisa los requisitos de la contraseña', 'err');
      try {
        await withSecondFactor((code) => api('POST', '/api/me/password', { current: f.current.value, next: f.next.value, code }));
        await refreshMe();
        toast('Contraseña lista 🔐', 'ok');
        const to = state.me && (state.me.staff || state.me.staffNeeds2fa) ? '#/equipo' : '#/';
        if (location.hash === to) router(); else go(to);
      } catch (err) { fail(err); }
    };
    $('#fpo').onclick = async () => { await signOut(); go('#/entrar'); };
  }

  // ─────────── Vende en Remate Live (atraer vendedores) ───────────
  async function pageSell({ query }) {
    const code = (query.get('code') || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
    const inv = code ? await api('GET', `/api/seller-invites/${code}`).catch(() => ({ valid: false })) : null;
    const base = state.config.commissionRate * 100;
    const pct = (n) => `${Number(n).toLocaleString('es-MX', { maximumFractionDigits: 1 })}%`;
    const me = state.me;
    const isFounder = !!(me && me.founder);
    view.innerHTML = `${pageHead('Vende en Remate Live')}
      <div class="sell-hero"><div class="auth-orbs" aria-hidden="true"><i></i><i></i><i></i></div>
        <span class="pill live">🔴 Subastas en vivo</span>
        <h1>Vende en vivo y <span class="grad-t">cobra seguro</span></h1>
        <p class="muted">Lo que haces en los lives de Facebook, pero sin apartados que nunca pagan: el que gana, paga al instante con su tarjeta.</p>
        ${inv && inv.valid ? `<div class="founder-offer"><b>🌟 Invitación de vendedor fundador</b><div><span class="big">${pct(inv.feePct)}</span> de comisión durante <b>${inv.days} días</b></div><div class="small muted">Después, la comisión normal de ${pct(inv.baseFeePct)}. Sin mensualidades.</div></div>`
          : inv ? '<div class="founder-offer bad">Esta invitación ya no es válida, pero puedes vender igual con la comisión normal.</div>' : ''}
        <div id="sell-cta"></div>
      </div>
      <div class="section"><h2>¿Por qué aquí?</h2><div class="perks">
        ${[['💳', 'Cobro automático', 'El ganador ya tiene su tarjeta guardada: se le cobra al cerrar la subasta. Adiós "ya no lo quiero".'],
          ['🏦', 'Depósitos a tu banco', 'Stripe te deposita a tu CLABE. Nosotros nunca tocamos tus datos bancarios.'],
          ['⚡', 'Puja automática', 'Los compradores dejan su máximo y la app puja por ellos: tus piezas suben solas.'],
          ['⏱', 'Subastas por tiempo', 'Deja piezas subastándose 1 a 7 días, con precio de reserva y "Cómpralo ya".'],
          ['🛡', 'Compra protegida', 'Los compradores confían más; tú subes guía y el pago se libera.'],
          ['📦', 'Importa tu catálogo', 'Sube cientos de piezas con un archivo CSV en un minuto.']]
          .map(([e, t, d2]) => `<div class="perk"><span class="pe">${e}</span><b>${t}</b><span class="small muted">${d2}</span></div>`).join('')}
      </div></div>
      <div class="section"><h2>Facebook Live vs Remate Live</h2>
        <div class="vs">
          <div class="vs-row head"><span></span><span>Facebook Live</span><span>Remate Live</span></div>
          ${[['Pujas', 'Comentarios revueltos', 'Botón y puja automática'], ['Cobro', 'Persigues por inbox', 'Automático a tarjeta'], ['Apartados que no pagan', 'Frecuentes', 'No existen'], ['Envíos', 'Lista a mano', 'Una sola guía por comprador'], ['Estadísticas', '—', 'Ventas, espectadores, seguidores']]
            .map(([a, b, c]) => `<div class="vs-row"><span>${a}</span><span class="muted">${b}</span><span class="ok">✓ ${c}</span></div>`).join('')}
        </div></div>
      <div class="section"><h2>Calcula tus ganancias</h2><div class="calc">
        <label class="f">Ventas de un show<div class="money-in"><input class="in" id="cv" inputmode="decimal" value="5000"></div></label>
        <label class="f">Shows al mes<input class="in" id="cn" inputmode="numeric" value="4"></label>
        <div class="calc-out" id="co"></div></div></div>
      <div class="section"><h2>Empieza en 3 pasos</h2><ol class="steps">
        <li><b>Crea tu cuenta</b> y conecta Stripe para recibir depósitos.</li>
        <li><b>Sube tus piezas</b> (una por una o con CSV) y programa tu show.</li>
        <li><b>Comparte tu kit de promoción</b> en tus grupos y ¡sal en vivo!</li></ol>
        <div id="sell-cta2"></div></div>
      ${me && me.role === 'admin' ? '<div class="section"><a class="btn ghost block" href="#/admin?tab=vendedores">🌟 Crear invitaciones de fundador</a></div>' : ''}
      <div class="section"><button class="btn ghost block" id="sell-share">${I.share}Compartir esta página con un vendedor</button></div>`;
    bindBack();
    const calc = () => {
      const v = toCents($('#cv').value) || 0;
      const n = Math.max(0, Math.min(60, parseInt($('#cn').value, 10) || 0));
      const rate = (inv && inv.valid ? inv.feePct : base) / 100;
      const gross = v * n;
      const fee = Math.round(gross * rate);
      $('#co').innerHTML = `<div class="row"><span class="grow muted">Vendes al mes</span><b>${money(gross)}</b></div>
        <div class="row"><span class="grow muted">Comisión (${pct(rate * 100)})</span><b>−${money(fee)}</b></div>
        <div class="row big"><span class="grow">Te quedas</span><b class="ok">${money(gross - fee)}</b></div>
        <div class="small muted">El envío que cobres es 100% tuyo. Stripe cobra su tarifa de procesamiento por pago.</div>`;
    };
    $('#cv').oninput = calc; $('#cn').oninput = calc; calc();
    const paintCta = () => {
      let html;
      const signup = `#/vender/alta${inv && inv.valid ? `?code=${code}` : ''}`;
      if (!state.me) html = `<a class="btn primary block lg" href="#/entrar?next=${encodeURIComponent(signup)}">Crear mi cuenta y empezar a vender</a>`;
      else if (!state.me.isSeller) html = `<a class="btn primary block lg" href="${signup}">🏪 Conviértete en vendedor</a><div class="small muted center" style="margin-top:8px">Toma 1 minuto · sin costo · sin mensualidades</div>`;
      else if (inv && inv.valid && !isFounder) html = '<button class="btn primary block lg" id="redeem">🌟 Activar mi beneficio de fundador</button>';
      else html = '<a class="btn primary block lg" href="#/tienda">Ir a mi tienda</a>';
      $('#sell-cta').innerHTML = html;
      $('#sell-cta2').innerHTML = html.replace('id="redeem"', 'data-redeem');
      $$('#redeem, [data-redeem]').forEach((b) => { b.onclick = async () => {
        try {
          await api('POST', '/api/seller-invites/redeem', { code }); // el aviso de bienvenida llega como notificación
          await refreshMe();
          go('#/tienda');
        } catch (e) { fail(e); }
      }; });
    };
    paintCta();
    $('#sell-share').onclick = () => shareLink(`/vender${inv && inv.valid ? `/${code}` : ''}`, 'Vende en Remate Live', 'Subastas en vivo con cobro automático a tarjeta. Te recomiendo vender aquí:');
  }


  function quickLive() {
    const cats = state.config.categories;
    const s = sheet(`<h3>Transmitir ahora</h3><form class="stack" id="ql">
      <label class="f">Título<input class="in" name="title" maxlength="80" placeholder="Ej. Abriendo sobres + subastas desde $1"></label>
      <label class="f">Categoría<select class="in" name="category">${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
      <button class="btn live block">🔴 Empezar</button></form>`);
    $('#ql', s.el).onsubmit = async (e) => {
      e.preventDefault();
      try { const show = await api('POST', '/api/shows', { title: e.target.title.value, category: e.target.category.value, goLive: true }); s.close(); go(`#/show/${show.id}`); } catch (err) { fail(err); }
    };
  }

  let salesTab = 'paid';
  async function pageSales() {
    if (!requireLogin()) return;
    const labels = { paid: 'Por preparar', pending_payment: 'Esperando pago', shipped: 'Enviados', delivered: 'Entregados', cancelled: 'Cancelados' };
    view.innerHTML = `${pageHead('Mis ventas')}<div class="chips" id="stabs">${Object.entries(labels).map(([k, l]) => `<button class="chip ${k === salesTab ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div class="section" id="sl">${skeletonRows(4)}</div>`;
    bindBack();
    $$('.chips .chip').forEach((b) => { b.onclick = () => { salesTab = b.dataset.t; pageSales(); }; });
    const page = await api('GET', `/api/seller/orders?status=${salesTab}&paged=1`);
    const orders = page.items;
    $$('#stabs .chip').forEach((b) => { const n = page.counts[b.dataset.t]; if (n) b.insertAdjacentHTML('beforeend', ` · ${n}`); });
    const el = $('#sl');
    if (!orders.length) { el.innerHTML = empty(salesTab === 'paid' ? '¡Todo enviado! No hay pedidos por preparar' : 'Nada por aquí'); return; }
    if (salesTab === 'paid') {
      // Paquetes: mismo comprador + misma transmisión + mismo método
      const packs = new Map();
      orders.forEach((o) => { const k = `${o.buyer.id}:${o.showId || 'o' + o.id}:${o.fulfillment}`; if (!packs.has(k)) packs.set(k, []); packs.get(k).push(o); });
      el.innerHTML = `<p class="small muted" style="margin-top:0">Agrupados por paquete: mismo comprador y misma transmisión.</p><div class="stack">${[...packs.values()].map((g, i) => {
        const a = g[0].address;
        return `<div class="group"><div class="group-h">${avatar(g[0].buyer, 'sm')}<span class="grow">@${esc(g[0].buyer.username)} · ${g.length} artículo${g.length > 1 ? 's' : ''}</span><span class="pill ${g[0].fulfillment === 'pickup' ? 'warn' : 'acc'}">${g[0].fulfillment === 'pickup' ? 'En persona' : 'Envío'}</span></div>
          ${g.map((o) => `<div class="row small"><a class="grow ellipsis" href="#/pedido/${o.id}">#${o.id} ${esc(o.title)}${o.quantity > 1 ? ` ×${o.quantity}` : ''}${o.hold ? ' <span class="pill warn">🛟 En revisión</span>' : ''}</a><b>${o.source === 'giveaway' ? 'Sorteo' : money(o.subtotal)}</b><button class="btn ghost sm" data-cancel="${o.id}">Reembolsar</button></div>`).join('')}
          ${a ? `<div class="addr"><b style="color:var(--text)">${esc(a.name)}</b><br>${esc(a.street)}${a.neighborhood ? `, ${esc(a.neighborhood)}` : ''}<br>${esc(a.city)}, ${esc(a.state)} · C.P. ${esc(a.zip)}<br>Tel. ${esc(a.phone)}</div>` : ''}
          ${g.some((o) => o.lateShipment) ? '<div class="small" style="color:var(--live)">⏰ Envío atrasado: el comprador ya puede cancelar con reembolso</div>' : g[0].shipBy ? `<div class="small muted">Envía antes del ${esc(fmtDate(g[0].shipBy))}</div>` : ''}
          <div class="btns">${g[0].fulfillment === 'ship' ? `<button class="btn ghost" data-slip="${i}">${I.print}Hoja de empaque</button>` : ''}
          ${g[0].fulfillment === 'pickup' ? `<button class="btn primary" data-pickup="${i}">Marcar entregado en persona</button>` : `<button class="btn primary" data-ship="${i}">${I.box}Marcar enviado</button>`}</div>
        </div>`;
      }).join('')}</div>`;
      const packList = [...packs.values()];
      $$('[data-ship]', el).forEach((b) => { b.onclick = () => shipSheet(packList[Number(b.dataset.ship)]); });
      $$('[data-slip]', el).forEach((b) => { b.onclick = () => printSlip(packList[Number(b.dataset.slip)]); });
      $$('[data-pickup]', el).forEach((b) => { b.onclick = async () => {
        try { for (const o of packList[Number(b.dataset.pickup)]) await api('POST', `/api/orders/${o.id}/deliver`); toast('Entregado ✅', 'ok'); refreshMe(); pageSales(); } catch (e) { fail(e); }
      }; });
      $$('[data-cancel]', el).forEach((b) => { b.onclick = async () => {
        if (!(await confirmSheet('¿Reembolsar pedido?', 'Se cancela el pedido, se reembolsa al comprador y el artículo regresa a tu inventario.', 'Reembolsar', 'live'))) return;
        try { await api('POST', `/api/orders/${b.dataset.cancel}/cancel`); refreshMe(); pageSales(); } catch (e) { fail(e); }
      }; });
    } else {
      const row = (o) => `<div class="sale-row">${orderRow(o)}${o.status === 'pending_payment' ? '' : `<div class="small muted" style="margin:-4px 4px 4px">Neto para ti: <b>${money(o.sellerNet)}</b> (comisión ${money(o.commission)})</div>`}</div>`;
      el.innerHTML = `<div class="stack">${orders.map(row).join('')}</div>`;
      bindOrderActions(el, pageSales);
      loadMore(el, page.more, orders, (before) => api('GET', `/api/seller/orders?status=${salesTab}&paged=1&before=${before}`), (rows) => rows.map(row).join(''), pageSales);
    }
  }

  function shipSheet(pack, after) {
    const s = sheet(`<h3>Datos de envío</h3><form class="stack" id="sf">
      <label class="f">Paquetería<select class="in" name="carrier">${['Estafeta', 'DHL', 'FedEx', 'Correos de México', 'Paquetexpress', 'J&T', '99 Minutos', 'Otra'].map((c) => `<option>${c}</option>`).join('')}</select></label>
      <label class="f">Número de guía<input class="in" name="tracking" maxlength="60" required></label>
      <div class="f"><span>Foto de la guía o del paquete <span class="muted">(recomendado: te protege si hay un reclamo)</span></span><button type="button" class="proof-pick" id="pp">${I.photo}<span>Agregar foto</span></button></div>
      <p class="small muted">Se aplicará a ${pack.length} pedido${pack.length > 1 ? 's' : ''} del paquete y se notificará al comprador.</p>
      <button class="btn primary block">Confirmar envío</button></form>`);
    let proof = null;
    $('#pp', s.el).onclick = async () => {
      const u = await pickImage(1600);
      if (u) { proof = u; $('#pp', s.el).innerHTML = `<img src="${esc(u)}" alt=""><span>✅ Foto lista · cambiar</span>`; }
    };
    $('#sf', s.el).onsubmit = async (e) => {
      e.preventDefault();
      try {
        for (const o of pack) await api('POST', `/api/orders/${o.id}/ship`, { carrier: e.target.carrier.value, tracking: e.target.tracking.value, proof: proof || undefined });
        s.close(); toast('📦 Enviado', 'ok'); refreshMe(); (after || pageSales)();
      } catch (err) { fail(err); }
    };
  }

  let listingsTab = 'available';
  async function pageMyListings() {
    if (!requireLogin()) return;
    const labels = { available: 'Disponibles', in_auction: 'En subasta', sold: 'Agotados', archived: 'Archivados' };
    const items = await api('GET', `/api/listings?mine=1&status=${listingsTab}`);
    const canSelect = listingsTab !== 'in_auction' && items.length > 0;
    view.innerHTML = `${pageHead('Listados', `${canSelect ? '<button class="btn ghost sm icon-sel" id="selmode" aria-pressed="false" aria-label="Seleccionar varias" title="Seleccionar varias">☑︎</button>' : ''}<button class="btn ghost sm icon-sel" id="imp" aria-label="Importar desde CSV" title="Importar desde CSV">📥</button><a class="btn primary sm" href="#/tienda/publicar">${I.plus}Nueva</a>`)}
      <div class="chips">${Object.entries(labels).map(([k, l]) => `<button class="chip ${k === listingsTab ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
      <div class="section">${items.length ? `<div class="list" id="mylist">${items.map((l) => `<div class="item" data-id="${l.id}">
        <input type="checkbox" class="check bulk-ck" data-ck="${l.id}" aria-label="Seleccionar ${esc(l.title)}">
        <a class="thumb" href="#/p/${l.id}" aria-label="${esc(l.title)}">${thumb(l.image)}</a>
        <div class="grow"><div class="t ellipsis">${esc(l.title)}</div><div class="small muted">${l.allowBuyNow ? money(l.price) : 'Solo subasta'} · inicia ${money(l.startBid)} · ${l.quantity} disp.</div></div>
        ${l.status !== 'in_auction' ? `<a class="btn ghost sm" href="#/tienda/publicar/${l.id}">Editar</a>` : '<span class="pill live">EN SUBASTA</span>'}
        <button class="btn ghost sm" data-dup="${l.id}" aria-label="Duplicar" title="Duplicar">⧉</button>
        ${l.status === 'available' ? `<button class="btn ghost sm" data-arch="${l.id}" aria-label="Archivar">${I.close}</button>` : ''}
        ${l.status === 'archived' ? `<button class="btn ghost sm" data-rest="${l.id}" aria-label="Restaurar" title="Restaurar">↩︎</button>` : ''}</div>`).join('')}</div>`
        : empty('Sin publicaciones en esta lista', I.list)}</div>
      <div class="bulk-bar" id="bulk" hidden role="toolbar" aria-label="Acciones en lote">
        <label class="bulk-all"><input type="checkbox" class="check" id="ckall"> <span id="bulkn">0</span></label>
        <div class="grow"></div>
        ${listingsTab === 'archived' ? '<button class="btn primary sm" data-bulk="restore">↩︎ Restaurar</button>' : '<button class="btn ghost sm" data-bulk="archive">Archivar</button>'}
        <button class="btn primary sm" data-bulk="price">% Precio</button></div>`;
    bindBack();
    $$('.chips .chip').forEach((b) => { b.onclick = () => { listingsTab = b.dataset.t; pageMyListings(); }; });
    $$('[data-arch]').forEach((b) => { b.onclick = async () => {
      if (!(await confirmSheet('¿Archivar publicación?', 'Dejará de mostrarse en tu tienda. Puedes restaurarla desde Archivados.', 'Archivar'))) return;
      try { await api('DELETE', `/api/listings/${b.dataset.arch}`); pageMyListings(); } catch (e) { fail(e); }
    }; });
    $$('[data-rest]').forEach((b) => { b.onclick = async () => {
      try { await api('POST', '/api/listings/bulk', { ids: [Number(b.dataset.rest)], action: 'restore' }); toast('↩︎ Publicación restaurada', 'ok'); pageMyListings(); } catch (e) { fail(e); }
    }; });
    $$('[data-dup]').forEach((b) => { b.onclick = async () => {
      try { const n = await api('POST', `/api/listings/${b.dataset.dup}/duplicate`); toast('⧉ Publicación duplicada: ajusta lo que cambie', 'ok'); go(`#/tienda/publicar/${n.id}`); } catch (e) { fail(e); }
    }; });
    $('#imp').onclick = () => importSheet(() => { listingsTab = 'available'; pageMyListings(); });
    if (canSelect) bindBulk(items);
  }

  /** Modo selección de "Listados": casillas, barra inferior y acciones en lote. */
  function bindBulk(items) {
    const list = $('#mylist'); const bar = $('#bulk'); const btn = $('#selmode');
    const picked = () => $$('.bulk-ck:checked', list).map((c) => Number(c.dataset.ck));
    const sync = () => {
      const n = picked().length;
      $('#bulkn').textContent = n ? pl(n, 'seleccionada', 'seleccionadas') : 'Todas';
      $('#ckall').checked = n === items.length;
      $('#ckall').indeterminate = n > 0 && n < items.length;
      $$('[data-bulk]', bar).forEach((b) => { b.disabled = !n; });
      $$('.item', list).forEach((it) => it.classList.toggle('picked', $('.bulk-ck', it).checked));
    };
    const setMode = (on) => {
      list.classList.toggle('selecting', on); bar.hidden = !on; document.body.classList.toggle('has-bulk', on);
      btn.textContent = on ? 'Listo' : '☑︎'; btn.setAttribute('aria-pressed', String(on));
      if (!on) $$('.bulk-ck', list).forEach((c) => { c.checked = false; });
      sync();
    };
    btn.onclick = () => setMode(bar.hidden);
    list.addEventListener('change', (e) => { if (e.target.matches('.bulk-ck')) sync(); });
    // En modo selección, tocar la fila marca la casilla (sin abrir el artículo).
    list.addEventListener('click', (e) => {
      if (!list.classList.contains('selecting') || e.target.matches('.bulk-ck')) return;
      const it = e.target.closest('.item'); if (!it) return;
      e.preventDefault(); e.stopPropagation();
      const c = $('.bulk-ck', it); c.checked = !c.checked; sync();
    }, true);
    $('#ckall').onchange = (e) => { $$('.bulk-ck', list).forEach((c) => { c.checked = e.target.checked; }); sync(); };
    const run = async (body, msg) => {
      try {
        const r = await api('POST', '/api/listings/bulk', { ids: picked(), ...body });
        toast(`${msg(r.done)}${r.skipped ? ` · ${r.skipped} sin cambios` : ''}`, 'ok');
        document.body.classList.remove('has-bulk'); pageMyListings();
      } catch (e) { fail(e); }
    };
    $$('[data-bulk]', bar).forEach((b) => { b.onclick = async () => {
      const ids = picked(); if (!ids.length) return;
      if (b.dataset.bulk === 'archive') {
        if (await confirmSheet(`¿Archivar ${pl(ids.length, 'publicación', 'publicaciones')}?`, 'Dejan de mostrarse en tu tienda. Puedes restaurarlas desde Archivados.', 'Archivar')) run({ action: 'archive' }, (n) => `📦 ${pl(n, 'archivada', 'archivadas')}`);
      } else if (b.dataset.bulk === 'restore') run({ action: 'restore' }, (n) => `↩︎ ${pl(n, 'restaurada', 'restauradas')}`);
      else priceSheet(ids, items.filter((l) => ids.includes(l.id)), run);
    }; });
    setMode(false);
  }

  /** Hoja para cambiar el precio de varias publicaciones en %, con vista previa. */
  function priceSheet(ids, sel, run) {
    let pct = -10;
    const sh = sheet(`<h3>Cambiar precio · ${pl(ids.length, 'publicación', 'publicaciones')}</h3>
      <p class="small muted" style="margin-top:0">Se redondea al peso. Si baja, avisamos a quien lo tiene en favoritos.</p>
      <div class="chips" style="padding:0;margin-bottom:10px" id="pp">${[-30, -20, -10, -5, 5, 10, 20].map((v) => `<button type="button" class="chip ${v === pct ? 'on' : ''}" data-p="${v}">${v > 0 ? '+' : ''}${v}%</button>`).join('')}</div>
      <label class="f">Otro porcentaje<input class="in" id="pin" type="number" min="-90" max="200" step="1" value="${pct}"></label>
      <div class="price-prev" id="pprev"></div>
      <button class="btn primary block" id="pgo">Aplicar</button>`);
    const round = (c) => Math.max(100, Math.round((c * (100 + pct)) / 100 / 100) * 100);
    const paint = () => {
      $$('#pp .chip', sh.el).forEach((c) => c.classList.toggle('on', Number(c.dataset.p) === pct));
      const ok = Number.isInteger(pct) && pct !== 0 && pct >= -90 && pct <= 200;
      $('#pgo', sh.el).disabled = !ok;
      $('#pgo', sh.el).textContent = ok ? `Aplicar ${pct > 0 ? '+' : ''}${pct}%` : 'Elige un porcentaje';
      $('#pprev', sh.el).innerHTML = sel.slice(0, 4).map((l) => `<div class="row small"><span class="grow ellipsis">${esc(l.title)}</span><s class="muted">${money(l.price)}</s> → <b class="${pct < 0 ? 'down' : 'up'}">${ok ? money(round(l.price)) : '—'}</b></div>`).join('')
        + (sel.length > 4 ? `<div class="small muted">y ${pl(sel.length - 4, 'más', 'más')}…</div>` : '');
    };
    $$('#pp .chip', sh.el).forEach((c) => { c.onclick = () => { pct = Number(c.dataset.p); $('#pin', sh.el).value = pct; paint(); }; });
    $('#pin', sh.el).oninput = (e) => { pct = Number(e.target.value); paint(); };
    $('#pgo', sh.el).onclick = () => { sh.close(); run({ action: 'price', pct }, (n) => `💲 Precio actualizado en ${pl(n, 'publicación', 'publicaciones')}`); };
    paint();
  }

  async function pageListingForm({ params }) {
    if (!requireLogin()) return;
    const id = params[0];
    const l = id ? (await api('GET', `/api/listings/${id}`)).listing : null;
    let images = l ? [...(l.images || [])] : [];
    const { categories, conditions } = state.config;
    view.innerHTML = `${pageHead(l ? 'Editar publicación' : 'Nueva publicación')}
      <form class="section stack" id="lf">
        <div><div class="small muted" style="margin-bottom:6px">Fotos (hasta 6). La primera es la portada; toca una foto para hacerla portada.</div><div class="photo-grid" id="pics"></div></div>
        <label class="f">Título<input class="in" name="title" maxlength="90" value="${esc(l && l.title)}" placeholder="Ej. Charizard ex 199/165 PSA 10"></label>
        <label class="f">Descripción<textarea class="in" name="description" maxlength="2000" placeholder="Estado, edición, detalles…">${esc(l && l.description)}</textarea></label>
        <div class="two"><label class="f">Categoría<select class="in" name="category">${categories.map((c) => `<option ${l && l.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label class="f">Condición<select class="in" name="condition">${conditions.map((c) => `<option ${l && l.condition === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
        <div class="two"><label class="f">Precio comprar ahora<div class="money-in"><input class="in" name="price" inputmode="decimal" value="${esc(l ? centsToInput(l.price) : '')}" placeholder="0"></div></label>
        <label class="f">Puja inicial (en vivo)<div class="money-in"><input class="in" name="startBid" inputmode="decimal" value="${esc(l ? centsToInput(l.startBid) : '')}" placeholder="1"></div></label></div>
        <label class="f">Cantidad<input class="in" type="number" name="quantity" min="${l ? 0 : 1}" max="10000" value="${l ? l.quantity : 1}"></label>
        <label class="switch"><span><b>Permitir comprar ahora</b><br><span class="small muted">Si lo desactivas, solo se vende por subasta en vivo</span></span><input type="checkbox" name="allowBuyNow" ${!l || l.allowBuyNow ? 'checked' : ''}></label>
        <div class="small muted" id="fee"></div>
        <button class="btn primary block">${l ? 'Guardar cambios' : 'Publicar'}</button>
      </form>`;
    bindBack();
    const f = $('#lf');
    const fee = () => {
      const p = toCents(f.price.value);
      const r = state.me && state.me.commissionRate != null ? state.me.commissionRate : state.config.commissionRate; // tarifa especial de fundador si la tiene
      $('#fee').textContent = Number.isFinite(p) && p > 0 ? `Recibes ${money(p - Math.round(p * r))} por pieza (comisión ${money(Math.round(p * r))}) + el envío que cobres.` : '';
    };
    f.price.oninput = fee;
    fee();
    const paintPics = () => {
      $('#pics').innerHTML = images.map((src, i) => `<div class="pg-item ${i ? '' : 'cover'}" data-i="${i}"><img src="${esc(src)}" alt="">${i ? '' : '<span class="pg-badge">Portada</span>'}<button type="button" class="pg-x" data-x="${i}" aria-label="Quitar foto">${I.close}</button></div>`).join('')
        + (images.length < 6 ? `<button type="button" class="pg-add" id="pgadd">${I.plus}<span>Agregar</span></button>` : '');
      $$('#pics [data-x]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); images.splice(Number(b.dataset.x), 1); paintPics(); }; });
      $$('#pics .pg-item').forEach((it) => { it.onclick = () => { const k = Number(it.dataset.i); if (k) { images.unshift(...images.splice(k, 1)); paintPics(); } }; });
      const add = $('#pgadd');
      if (add) add.onclick = async () => { const url = await pickImage(); if (url) { images.push(url); paintPics(); } };
    };
    paintPics();
    f.onsubmit = async (e) => {
      e.preventDefault();
      const price = toCents(f.price.value);
      const startBid = f.startBid.value ? toCents(f.startBid.value) : Math.max(100, Math.round(price * 0.1) || 100);
      const body = { title: f.title.value, description: f.description.value, category: f.category.value, condition: f.condition.value,
        price: Number.isFinite(price) && price > 0 ? price : startBid, startBid, quantity: Number(f.quantity.value), allowBuyNow: f.allowBuyNow.checked, images };
      try {
        await api(l ? 'PATCH' : 'POST', l ? `/api/listings/${l.id}` : '/api/listings', body);
        toast(l ? 'Cambios guardados' : '¡Publicado!', 'ok');
        go('#/tienda/listados');
      } catch (err) { fail(err); }
    };
  }

  async function pageShowForm({ params, query }) {
    if (!requireLogin()) return;
    const id = params[0];
    const s = id ? (await api('GET', `/api/shows/${id}`)).show : null;
    const me = state.me;
    // "🔁 Repetir": se copia un show propio anterior y se propone el mismo día y hora de la próxima semana.
    const fromId = !s && query && Number(query.get('repetir'));
    let tpl = null;
    if (fromId) { try { tpl = (await api('GET', `/api/shows/${fromId}`)).show; } catch { tpl = null; } if (tpl && tpl.seller.id !== me.id) tpl = null; }
    const t = s || tpl;
    let cover = t ? t.cover : null;
    let whenMs = s ? s.scheduledAt : Date.now() + 60 * 60 * 1000;
    if (tpl) { whenMs = tpl.scheduledAt; while (whenMs < Date.now() + 30 * 60000) whenMs += 7 * 24 * 3600 * 1000; }
    const when = new Date(whenMs);
    when.setSeconds(0, 0);
    const local = new Date(when.getTime() - when.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    view.innerHTML = `${pageHead(s ? 'Editar evento' : tpl ? 'Repetir show' : 'Programa un evento')}
      <form class="section stack" id="sf">
        ${tpl ? `<div class="notice">🔁 Copiamos <b>${esc(tpl.title)}</b>: revisa la fecha y ajusta lo que cambie.</div>` : ''}
        <div class="two" style="grid-template-columns:120px 1fr;align-items:start">
          <div class="photo-pick tall" id="pic">${cover ? `<img src="${esc(cover)}" alt="">` : `<div class="center small">${I.photo}<div>Portada</div></div>`}</div>
          <div class="stack"><label class="f">Título<input class="in" name="title" maxlength="80" value="${esc(t && t.title)}" placeholder="Ej. Sorteo + subastas desde $1"></label>
          <label class="f">Categoría<select class="in" name="category">${state.config.categories.map((c) => `<option ${t && t.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
        </div>
        <label class="f">Fecha y hora<input class="in" type="datetime-local" name="when" value="${local}"></label>
        <label class="f">Descripción<textarea class="in" name="description" maxlength="600" placeholder="¿Qué vas a vender? ¿Habrá sorteos?">${esc(t && t.description)}</textarea></label>
        <div class="two"><label class="f">Costo de envío<div class="money-in"><input class="in" name="ship" inputmode="decimal" value="${esc(centsToInput(t ? t.shippingCost : me.shippingCost))}"></div></label>
        <label class="f">Nota de envío<input class="in" name="note" maxlength="60" value="${esc(t ? t.shippingNote : 'Envío nacional')}"></label></div>
        <label class="f">Entrega en persona (opcional)<input class="in" name="pickup" maxlength="120" value="${esc(t ? t.pickupLocation : me.pickupLocation)}" placeholder="Ej. Ciudad de México, Metro Insurgentes"></label>
        <label class="f">📌 Notas del show (fijadas para todos)<textarea class="in" name="notes" maxlength="1000" placeholder="Reglas, días de envío, sorteos… Puedes cambiarlas en vivo.">${esc(t && t.notes)}</textarea></label>
        <p class="small muted">El envío se cobra una sola vez por comprador en cada transmisión, sin importar cuántos artículos gane.</p>
        <button class="btn primary block" name="sched">${s ? 'Guardar cambios' : 'Programar'}</button>
        ${s ? '' : '<button type="button" class="btn live block" id="now">🔴 Transmitir ahora</button>'}
        ${s && s.status === 'scheduled' ? `<button type="button" class="btn ghost block danger-t" id="delshow">${I.trash}Borrar este evento</button>` : ''}
      </form>`;
    bindBack();
    const f = $('#sf');
    $('#pic').onclick = async () => { const url = await pickImage(1080); if (url) { cover = url; $('#pic').innerHTML = `<img src="${esc(url)}" alt="">`; } };
    const body = (goLive) => ({ title: f.title.value, category: f.category.value, description: f.description.value, cover,
      scheduledAt: goLive ? Date.now() : new Date(f.when.value).getTime(), shippingCost: toCents(f.ship.value || '0'), shippingNote: f.note.value, pickupLocation: f.pickup.value, notes: f.notes.value, goLive });
    f.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const r = s ? await api('PATCH', `/api/shows/${s.id}`, body(false)) : await api('POST', '/api/shows', body(false));
        toast(s ? 'Evento actualizado' : '📅 Evento programado. Avisamos a tus seguidores.', 'ok');
        go(s ? `#/show/${r.id}` : '#/tienda');
      } catch (err) { fail(err); }
    };
    const now = $('#now');
    if (now) now.onclick = async () => {
      try { const r = await api('POST', '/api/shows', body(true)); go(`#/show/${r.id}`); } catch (err) { fail(err); }
    };
    const del = $('#delshow');
    if (del) del.onclick = async () => { if (await cancelShow(s)) go('#/tienda'); };
  }

  async function pageEarnings({ query } = {}) {
    if (!requireLogin()) return;
    const back = query && query.get('stripe');
    if (back) {
      history.replaceState(null, '', '#/tienda/ganancias');
      if (back === 'refresh') { // el enlace de alta caducó: se genera uno nuevo
        const r = await api('POST', '/api/seller/stripe/onboard');
        return goStripe(r.url);
      }
      try { await api('GET', '/api/seller/stripe/status'); } catch (e) { fail(e); }
      await refreshMe();
    }
    const [e, cs] = await Promise.all([api('GET', '/api/seller/earnings'), api('GET', '/api/seller/stripe/status').catch(() => null)]);
    setTimeout(() => {
      const anchor = $('#view .section');
      if (anchor && !$('#stmt')) {
        anchor.insertAdjacentHTML('afterbegin', '<button class="btn ghost block" id="stmt" style="margin-bottom:12px">📄 Estado de cuenta mensual (para tu contabilidad)</button>');
        $('#stmt').onclick = statementSheet;
      }
    }, 0);
    const st = e.stripe;
    const SCHED = { daily: 'cada día', weekly: 'cada semana', monthly: 'cada mes', manual: 'cuando lo solicites' };
    const bankLine = cs && cs.bank ? `<div class="bank-line">${I.wallet}<div class="grow"><div class="small muted">Stripe deposita a</div><b>${esc(cs.bank.name)} •••• ${esc(cs.bank.last4)}</b>${cs.payoutSchedule ? `<div class="small muted">${esc(SCHED[cs.payoutSchedule.interval] || cs.payoutSchedule.interval)}${cs.payoutSchedule.delayDays ? ` · ${cs.payoutSchedule.delayDays} días hábiles de tránsito` : ''}</div>` : ''}</div></div>` : '';
    const stripeCard = !st.connected
      ? `<div class="stat" style="border:1px solid #3a2f6b"><b>Recibe tus ganancias con Stripe</b>
          <p class="small muted">Te registras en la página segura de Stripe (en español). Remate Live nunca ve ni guarda tu CLABE ni tus documentos.</p>
          <ol class="steps small">
            <li><b>Tus datos:</b> nombre, fecha de nacimiento, dirección y RFC si te lo pide.</li>
            <li><b>Verificación de identidad:</b> Stripe puede pedirte una identificación oficial.</li>
            <li><b>Tu cuenta para depósitos:</b> la <b>CLABE interbancaria de 18 dígitos</b> de tu banco, a tu nombre.</li>
          </ol>
          <button class="btn primary block" id="connect">Conectar con Stripe</button></div>`
      : !st.transfersActive
        ? `<div class="stat" style="border:1px solid #6b5a2a"><b>⏳ Verificación pendiente</b>
            <p class="small muted">${st.detailsSubmitted ? 'Stripe está revisando tus datos. Suele tardar unos minutos.' : 'Te faltan datos por completar en Stripe.'}</p>
            <div class="btns"><button class="btn primary" id="connect">${st.detailsSubmitted ? 'Revisar datos' : 'Completar alta'}</button><button class="btn ghost" id="refresh">Actualizar</button></div></div>`
        : `<div class="stat" style="border:1px solid #1f5c43"><div class="row"><b class="grow">✅ Stripe conectado</b><span class="pill ok">${st.payoutsEnabled ? 'Depósitos activos' : 'Depósitos en revisión'}</span></div>
            <p class="small muted">Cada pedido entregado se transfiere automáticamente a tu cuenta de Stripe, y Stripe lo deposita a tu banco según tu calendario de pagos.</p>
            ${bankLine}
            ${cs && cs.newSeller ? '<p class="small" style="color:var(--warn)">🛡️ Protección para vendedores nuevos: en tus primeras 3 ventas el depósito se hace 72 h después de la entrega.</p>' : ''}
            ${e.provider === 'stripe' ? `<div class="btns"><button class="btn ghost" id="bank">${I.wallet}Cambiar mi CLABE</button><button class="btn ghost" id="dash">Panel de Stripe</button></div>
              <p class="small muted">Para cambiar tu cuenta de depósito: en el panel de Stripe ve a <b>Configuración → Cuenta bancaria</b>. Te avisaremos por seguridad cada vez que cambie.</p>` : ''}</div>`;
    view.innerHTML = `${pageHead('Ganancias')}
      <div class="section"><div class="statgrid">
        <div class="stat hero"><div class="muted">Saldo por transferir</div><div class="v">${money(e.available)}</div><div class="small muted">Pedidos entregados aún no depositados</div></div>
        <div class="stat"><div class="small muted">Por liberar</div><div class="v">${money(e.pending)}</div><div class="small muted">Pagados, en tránsito</div></div>
        <div class="stat"><div class="small muted">Depositado</div><div class="v">${money(e.withdrawn)}</div><div class="small muted">Enviado a Stripe</div></div>
        <div class="stat"><div class="small muted">Ventas brutas</div><div class="v">${money(e.gross)}</div></div>
        <div class="stat"><div class="small muted">Comisión (${(e.commissionRate * 100).toLocaleString('es-MX', { maximumFractionDigits: 1 })}%)</div><div class="v">${money(e.commission)}</div></div>
      </div>
      <div style="height:12px"></div>${stripeCard}
      ${e.available > 0 && st.transfersActive ? '<div style="height:10px"></div><button class="btn primary block" id="payout">Transferir saldo a Stripe</button>' : ''}
      <p class="small muted">El dinero se libera cuando el comprador confirma que recibió su pedido, o automáticamente 7 días después de marcarlo como enviado. Si hay una disputa, ese pedido se retiene hasta que se resuelva.</p>
      <h2>Historial de depósitos</h2>
      ${e.withdrawals.length ? `<div class="list">${e.withdrawals.map((w) => `<div class="item"><div class="grow"><b>${money(w.amount)}</b><div class="small muted">${w.ordersCount} pedido${w.ordersCount === 1 ? '' : 's'} · ${ago(w.createdAt)}</div></div><span class="pill ok">Transferido</span></div>`).join('')}</div>` : empty('Tus depósitos aparecerán aquí', I.wallet)}
      </div>`;
    bindBack();
    const c = $('#connect');
    if (c) c.onclick = async () => {
      c.disabled = true;
      try { goStripe((await api('POST', '/api/seller/stripe/onboard')).url); } catch (err) { fail(err); c.disabled = false; }
    };
    const r = $('#refresh');
    if (r) r.onclick = async () => { try { await api('GET', '/api/seller/stripe/status'); pageEarnings(); } catch (err) { fail(err); } };
    const d = $('#dash');
    const bk = $('#bank');
    if (bk) bk.onclick = () => d.click();
    if (d) d.onclick = async () => { try { goStripe((await withSecondFactor((code) => api('POST', '/api/seller/stripe/dashboard', { code }))).url); } catch (err) { fail(err); } };
    const po = $('#payout');
    if (po) po.onclick = async () => {
      po.disabled = true;
      try {
        const res = await withSecondFactor((code) => api('POST', '/api/seller/payout', { code }));
        toast(res.count ? `💸 Transferimos ${money(res.transferred)} a tu cuenta de Stripe` : 'No se pudo transferir', res.count ? 'ok' : 'err', 5000);
        if (res.errors.length) toast(res.errors[0], 'err');
        pageEarnings();
      } catch (err) { fail(err); po.disabled = false; }
    };
  }

  /** Solo navega a dominios oficiales de Stripe (o a la propia app en modo simulado). */
  function goStripe(url) {
    if (!url) return;
    const u = new URL(url, location.href);
    if (u.origin === location.origin) { location.hash = u.hash; router(); return; }
    if (!/^https:\/\/([a-z0-9-]+\.)*stripe\.com$/.test(u.origin)) throw new Error('URL de Stripe inesperada');
    location.href = u.href;
  }

  // ─────────── Notificaciones y mensajes ───────────
  const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol === 'https:';
  const b64ToBytes = (b64) => { const p = '='.repeat((4 - (b64.length % 4)) % 4); const raw = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
  async function pushEnable() {
    if (!state.config.pushKey) throw new Error('Las notificaciones push no están disponibles en este servidor.');
    if (!pushSupported()) throw new Error(/iPhone|iPad/.test(navigator.userAgent) ? 'En iPhone primero instala la app: botón Compartir → "Agregar a pantalla de inicio", ábrela desde ahí y vuelve a intentarlo.' : 'Tu navegador no admite notificaciones push.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('No diste permiso. Actívalo en los ajustes del navegador (candado junto a la dirección → Notificaciones).');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(state.config.pushKey) });
    await api('POST', '/api/push/subscribe', { subscription: sub.toJSON() });
    await refreshMe();
  }
  async function pushDisable() {
    if (pushSupported()) {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) { await api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }); await sub.unsubscribe(); }
    }
    await refreshMe();
  }
  /**
   * Cerrar sesión en este dispositivo: quita su suscripción push (para que el siguiente que use el
   * celular no reciba avisos de esta cuenta) y borra lo personal guardado aquí (búsquedas, vistos).
   * El tema y otras preferencias del aparato se conservan.
   */
  async function signOut() {
    let endpoint;
    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      if (sub) { endpoint = sub.endpoint; await sub.unsubscribe().catch(() => {}); }
    } catch { /* sin push */ }
    try { await api('POST', '/api/auth/logout', { endpoint }); } catch { /* ya salió */ }
    try { ['rl-recent', 'rl-searches', 'rl-goal-done', 'rl-quick'].forEach((k) => localStorage.removeItem(k)); sessionStorage.clear(); } catch { /* privado */ }
    state.me = null;
    updateBadges();
  }
  /** Al abrir la app con sesión: si este aparato ya tiene push activo, lo liga a la sesión actual (una vez por sesión). */
  async function pushSync() {
    try {
      if (!state.me || !state.config.pushKey || !pushSupported() || Notification.permission !== 'granted') return;
      if (sessionStorage.getItem('rl-push-sync') === String(state.me.id)) return;
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && await reg.pushManager.getSubscription();
      if (!sub) return;
      await api('POST', '/api/push/subscribe', { subscription: sub.toJSON() });
      sessionStorage.setItem('rl-push-sync', String(state.me.id));
    } catch { /* se reintenta en la próxima apertura */ }
  }
  const pushOnHere = async () => { if (!pushSupported() || Notification.permission !== 'granted') return false; const reg = await navigator.serviceWorker.ready; return !!(await reg.pushManager.getSubscription()); };
  function pushSheet(after) {
    const s = sheet(`<h3>🔔 Notificaciones en este celular</h3>
      <div class="card-why"><div><span>🔥</span><span>Te superaron en una puja, ganaste una subasta o te contraofertaron.</span></div>
        <div><span>📦</span><span>Pagos, envíos, entregas y respuestas de soporte.</span></div>
        <div><span>🔴</span><span>Cuando una tienda que sigues empieza a transmitir.</span></div></div>
      <div id="pst" class="stack"><div class="spinner"></div></div>`);
    const paint = async () => {
      const on = await pushOnHere();
      $('#pst', s.el).innerHTML = on
        ? '<div class="notice ok">✅ Activadas en este celular.</div><button class="btn ghost block" id="ptest">Enviar notificación de prueba</button><button class="btn ghost block" id="poff">Desactivar en este celular</button>'
        : `<button class="btn primary block" id="pon">Activar notificaciones</button>${/iPhone|iPad/.test(navigator.userAgent) && !window.navigator.standalone ? '<p class="small muted">En iPhone: primero toca Compartir → "Agregar a pantalla de inicio" y abre Remate Live desde ese ícono.</p>' : ''}`;
      const on1 = $('#pon', s.el); if (on1) on1.onclick = async () => { on1.disabled = true; try { await pushEnable(); toast('🔔 Notificaciones activadas', 'ok'); paint(); if (after) after(); } catch (e) { fail(e); on1.disabled = false; } };
      const t1 = $('#ptest', s.el); if (t1) t1.onclick = async () => { try { await api('POST', '/api/push/test'); toast('Enviada: debería llegarte en segundos'); } catch (e) { fail(e); } };
      const o1 = $('#poff', s.el); if (o1) o1.onclick = async () => { try { await pushDisable(); toast('Notificaciones desactivadas'); paint(); if (after) after(); } catch (e) { fail(e); } };
    };
    paint();
  }

  async function pageNotifications() {
    if (!requireLogin()) return;
    const list = await api('GET', '/api/notifications');
    const offerPush = state.config.pushKey && pushSupported() && Notification.permission === 'default';
    const kindOf = (n) => {
      const l = n.link || '';
      if (/^#\/(pedido|pedidos|tienda\/ventas|tienda\/ganancias|ofertas)/.test(l) || /pag|envi|pedido|venta|oferta|reembols/i.test(n.body)) return 'orders';
      if (/^#\/(show|p\/|pujas|c\/)/.test(l) || /puj|subasta|live|transmi|sorteo|program/i.test(n.body)) return 'live';
      if (/^#\/(cuenta|admin)/.test(l) || /sesi|contraseña|llave|verificaci|bloque|seguridad/i.test(n.body)) return 'security';
      return 'other';
    };
    const ICON = { orders: '📦', live: '🔴', security: '🔐', other: '🔔' };
    const day0 = new Date(); day0.setHours(0, 0, 0, 0);
    const groupOf = (t) => (t >= day0.getTime() ? 'Hoy' : t >= day0.getTime() - 86400000 ? 'Ayer' : t >= day0.getTime() - 6 * 86400000 ? 'Esta semana' : 'Antes');
    const kinds = [['all', 'Todas'], ['orders', '📦 Pedidos'], ['live', '🔴 Lives y pujas'], ['security', '🔐 Cuenta']];
    let kind = 'all';
    const paintList = () => {
      const rows = list.filter((n) => kind === 'all' || kindOf(n) === kind);
      let last = '';
      $('#nlist').innerHTML = rows.length ? rows.map((n, i) => {
        const g = groupOf(n.createdAt);
        const head = g !== last ? `<div class="n-group">${g}</div>` : '';
        last = g;
        return `${head}<a class="notif ${n.isRead ? '' : 'unread'}" style="--i:${Math.min(i, 12)}" href="${esc(n.link || '#/')}"><span class="n-ic ${kindOf(n)}">${ICON[kindOf(n)]}</span><div class="grow"><div>${esc(n.body)}</div><div class="small muted">${ago(n.createdAt)}</div></div>${n.isRead ? '' : '<i class="d"></i>'}</a>`;
      }).join('') : `<div class="section">${empty(kind === 'all' ? 'Sin notificaciones' : 'Nada de este tipo por ahora', I.bell)}</div>`;
    };
    view.innerHTML = `${pageHead('Notificaciones')}${offerPush ? '<div class="section" style="padding-bottom:0"><button class="push-cta" id="pcta">🔔<span class="grow"><b>Activa las notificaciones</b><span class="small block">Entérate al instante de pujas, pagos y envíos, aunque tengas la app cerrada.</span></span>' + I.chev + '</button></div>' : ''}
      ${list.length ? `<div class="chips" id="nk">${kinds.map(([k, l]) => { const c = k === 'all' ? list.length : list.filter((n) => kindOf(n) === k).length; return c || k === 'all' ? `<button class="chip ${k === kind ? 'on' : ''}" data-k="${k}">${l}${k === 'all' ? '' : ` · ${c}`}</button>` : ''; }).join('')}</div>` : ''}
      <div id="nlist"></div>`;
    paintList();
    const nk = $('#nk');
    if (nk) nk.onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; kind = b.dataset.k; $$('#nk .chip').forEach((x) => x.classList.toggle('on', x === b)); paintList(); };
    bindBack();
    const pc = $('#pcta');
    if (pc) pc.onclick = () => pushSheet(() => pageNotifications());
    if (list.some((n) => !n.isRead)) { await api('POST', '/api/notifications/read'); state.me.counts.notifications = 0; updateBadges(); }
  }

  async function pageInbox() {
    if (!requireLogin()) return;
    const list = await api('GET', '/api/messages');
    view.innerHTML = `${pageHead('Mensajes')}${list.length ? list.map((c) => `<a class="conv" href="#/mensajes/${c.user.id}">${avatar(c.user, 'md')}<div class="grow"><div class="row"><b class="grow ellipsis">${esc(c.user.username)}</b><span class="small muted">${ago(c.last.createdAt)}</span></div><div class="small ${c.unread ? '' : 'muted'} ellipsis">${c.last.mine ? 'Tú: ' : ''}${esc(c.last.body)}</div></div>${c.unread ? `<span class="pill live">${c.unread}</span>` : ''}</a>`).join('') : `<div class="section">${empty('Aún no tienes conversaciones', I.chat)}</div>`}`;
    bindBack();
  }

  async function pageThread({ params }) {
    if (!requireLogin()) return;
    const otherId = Number(params[0]);
    const t = await api('GET', `/api/messages/${otherId}`);
    await refreshMe();
    document.body.classList.add('immersive');
    view.innerHTML = `${pageHead(`@${t.user.username}`, `<a class="icon-btn" href="#/u/${esc(t.user.username)}">${avatar(t.user)}</a>`)}<div class="bubbles" id="bb"></div>
      <form class="composer" id="cf"><input class="in" name="body" maxlength="1000" placeholder="Escribe un mensaje…" autocomplete="off"><button class="btn primary">Enviar</button></form>`;
    bindBack();
    const bb = $('#bb');
    const add = (m) => { const d = document.createElement('div'); d.className = `bubble ${m.mine ? 'mine' : ''}`; d.textContent = m.body; bb.append(d); window.scrollTo(0, document.body.scrollHeight); };
    t.messages.forEach(add);
    if (!t.messages.length) bb.innerHTML = `<p class="center muted small">Escribe a @${esc(t.user.username)} sobre un pedido, envío o artículo.</p>`;
    $('#cf').onsubmit = async (e) => {
      e.preventDefault();
      const body = e.target.body.value.trim();
      if (!body) return;
      e.target.body.value = '';
      try { const r = await api('POST', `/api/messages/${otherId}`, { body }); add(r); if (r.masked) toast('🔒 Ocultamos datos de contacto: paga siempre dentro de Remate Live para tener compra protegida.', 'err', 5000); } catch (err) { fail(err); e.target.body.value = body; }
    };
    const off = rtOn((m) => { if (m.type === 'dm' && m.from.id === otherId) { add(m.message); api('GET', `/api/messages/${otherId}`).catch(() => {}); } });
    return () => { off(); document.body.classList.remove('immersive'); };
  }

  // ─────────── Cuenta ───────────
  // ── Llaves de acceso (WebAuthn): huella, Face ID o PIN del dispositivo ──
  const passkeys = {
    supported: () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext),
    b2u(buf) { let bin = ''; new Uint8Array(buf).forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    u2b(str) { const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(bin, (c) => c.charCodeAt(0)); },
    friendly(e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'AbortError')) return 'Se canceló o se agotó el tiempo. Intenta de nuevo.';
      if (e && e.name === 'InvalidStateError') return 'Este dispositivo ya tiene una llave de acceso para tu cuenta.';
      if (e && e.name === 'SecurityError') return 'Las llaves de acceso solo funcionan desde la dirección oficial (https) de Remate Live.';
      return (e && e.message) || 'No se pudo usar la llave de acceso';
    },
    async login() {
      const o = await api('POST', '/api/auth/passkey/options', {});
      const cred = await navigator.credentials.get({ publicKey: { challenge: passkeys.u2b(o.challenge), rpId: o.rpId, userVerification: o.userVerification, timeout: o.timeout } });
      const r = cred.response;
      return api('POST', '/api/auth/passkey', { id: passkeys.b2u(cred.rawId), clientDataJSON: passkeys.b2u(r.clientDataJSON), authenticatorData: passkeys.b2u(r.authenticatorData),
        signature: passkeys.b2u(r.signature), userHandle: r.userHandle && r.userHandle.byteLength ? passkeys.b2u(r.userHandle) : undefined });
    },
    async add(password) {
      const o = await api('POST', '/api/me/passkeys/options', { password });
      const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: passkeys.u2b(o.challenge), user: { ...o.user, id: passkeys.u2b(o.user.id) },
        excludeCredentials: o.excludeCredentials.map((x) => ({ ...x, id: passkeys.u2b(x.id) })) } });
      const r = cred.response;
      const pub = r.getPublicKey && r.getPublicKey();
      if (!pub) throw new Error('Este navegador es muy antiguo para llaves de acceso. Actualízalo o usa Chrome o Safari.');
      return api('POST', '/api/me/passkeys', { id: passkeys.b2u(cred.rawId), clientDataJSON: passkeys.b2u(r.clientDataJSON), authenticatorData: passkeys.b2u(r.getAuthenticatorData()),
        publicKey: passkeys.b2u(pub), alg: r.getPublicKeyAlgorithm(), name: `${deviceName(navigator.userAgent)}` });
    },
  };

  /** Tras entrar con contraseña: ofrece (una vez por dispositivo) usar la huella la próxima vez. */
  async function offerPasskey(password) {
    if (!passkeys.supported()) return;
    try { if (localStorage.getItem('rl-pk-offer')) return; localStorage.setItem('rl-pk-offer', '1'); } catch { return; }
    try { if (!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) return; } catch { return; }
    let list = [];
    try { list = (await api('GET', '/api/me/passkeys')).passkeys; } catch { return; }
    if (list.length) return;
    const sh = sheet(`<div class="center" style="font-size:44px">🔑</div><h3 class="center" style="margin-top:4px">Entra con tu huella la próxima vez</h3>
      <p class="small muted center" style="margin-top:0">Sin escribir contraseña: usa la huella, el rostro o el PIN de este dispositivo. Es más rápido y nadie puede adivinarla.</p>
      <button class="btn primary block" id="pk-yes">Activar llave de acceso</button><div style="height:8px"></div><button class="btn ghost block" id="pk-no">Ahora no</button>`);
    $('#pk-no', sh.el).onclick = () => sh.close();
    $('#pk-yes', sh.el).onclick = async () => {
      try { await passkeys.add(password); sh.close(); toast('🔑 Listo: la próxima vez entra con tu huella', 'ok'); } catch (e) { toast(passkeys.friendly(e), 'err'); }
    };
  }

  /** Cuenta → Seguridad → Llaves de acceso. */
  async function passkeysSheet() {
    let list;
    try { list = (await api('GET', '/api/me/passkeys')).passkeys; } catch (e) { fail(e); return; }
    const ok = passkeys.supported();
    const sh = sheet(`<h3>Llaves de acceso</h3>
      <p class="small muted" style="margin-top:0">Entra con la huella, el rostro o el PIN de tu celular o computadora, sin contraseña. La llave nunca sale de tu dispositivo y no sirve en sitios falsos.</p>
      <div class="list" id="pk-l"></div>
      <div style="height:12px"></div>
      ${ok ? `<form id="pk-f" class="stack"><label class="f">Confirma tu contraseña para agregar una llave<input class="in" type="password" name="pw" autocomplete="current-password" required></label>
        <button class="btn primary block">🔑 Agregar llave en este dispositivo</button></form>` : '<p class="small" style="color:var(--warn)">Este navegador no permite llaves de acceso aquí. Ábrela desde la dirección https oficial en Chrome, Safari o Edge.</p>'}`);
    const paint = () => {
      $('#pk-l', sh.el).innerHTML = list.length ? list.map((k) => `<div class="item"><span class="ses-ic">🔑</span><div class="grow" style="min-width:0"><div class="t ellipsis">${esc(k.name)}</div><div class="small muted">Creada ${ago(k.createdAt)}${k.lastUsed ? ` · usada ${ago(k.lastUsed)}` : ' · sin usar'}</div></div><button class="btn ghost sm" data-pkdel="${k.id}">Borrar</button></div>`).join('')
        : '<p class="small muted">Aún no tienes llaves de acceso.</p>';
    };
    paint();
    $('#pk-l', sh.el).onclick = async (e) => {
      const b = e.target.closest('[data-pkdel]');
      if (!b || !confirm('¿Borrar esta llave de acceso? Ese dispositivo tendrá que entrar con contraseña.')) return;
      try { list = (await api('DELETE', `/api/me/passkeys/${Number(b.dataset.pkdel)}`, {})).passkeys; paint(); toast('Llave borrada', 'ok'); } catch (err) { fail(err); }
    };
    const f = $('#pk-f', sh.el);
    if (f) f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = f.querySelector('button');
      btn.disabled = true;
      try { list = (await passkeys.add(f.pw.value)).passkeys; f.reset(); paint(); toast('🔑 Llave de acceso agregada', 'ok'); } catch (err) { toast(passkeys.friendly(err), 'err'); } finally { btn.disabled = false; }
    };
  }

  async function pageAuth({ query }) {
    if (state.me) { go(query.get('next') || '#/'); return; }
    const ref = (query.get('ref') || '').replace(/[^a-zA-Z0-9_.]/g, '').slice(0, 24);
    let mode = ref ? 'register' : 'login';
    view.innerHTML = `<div class="hero-auth"><div class="auth-orbs" aria-hidden="true"><i></i><i></i><i></i></div><img class="auth-art" src="/img/auth-hero.svg" alt="" width="360" height="220"><h1><span class="grad-t">Remate Live</span></h1><p class="muted">Subastas en vivo, sorteos y la comisión más baja para vendedores.</p>
      ${ref ? `<div class="invite">${I.users}<span>Te invitó <b>@${esc(ref)}</b>. Crea tu cuenta y sigue su tienda.</span></div>` : ''}</div>
      <div class="section"><div class="auth-card"><div class="seg" id="am"><button data-m="login">Entrar</button><button data-m="register">Crear cuenta</button></div>
      <form class="stack" id="af" style="margin-top:16px">
        <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
        <label class="f">Usuario<input class="in" name="username" autocomplete="username" autocapitalize="none" maxlength="24" required></label>
        <label class="f" id="dn">Nombre visible<input class="in" name="displayName" maxlength="40"></label>
        <label class="f">Contraseña<input class="in" type="password" name="password" autocomplete="current-password" minlength="8" required></label>
        <div id="capw"></div>
        <div class="err" id="ae"></div>
        <button class="btn primary block" id="ab"></button>
        <button type="button" class="btn ghost block" id="pkb" hidden>🔑 Entrar con huella o Face ID</button>
        <p class="small muted center" id="legal" hidden>Al crear tu cuenta aceptas los <a href="#/legal/terminos">Términos</a> y el <a href="#/legal/privacidad">Aviso de privacidad</a>. Debes ser mayor de 18 años.</p></form></div>
        <div class="auth-trust"><span>🔒 Pago seguro con Stripe</span><span>🛡️ Compra protegida</span><span>🤖 Anti-bots</span></div></div>`;
    const cap = captchaBox();
    let needCap = false; // en "Entrar" el captcha aparece después de un intento fallido
    const paint = () => {
      $$('#am button').forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
      $('#dn').hidden = mode !== 'register';
      $('#ab').textContent = mode === 'login' ? 'Entrar' : 'Crear cuenta';
      $('#legal').hidden = mode !== 'register';
      $('#pkb').hidden = mode !== 'login' || !passkeys.supported();
      $('#af').password.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
      const show = mode === 'register' || needCap;
      if (show && !cap.el.isConnected) $('#capw').append(cap.el);
      if (!show && cap.el.isConnected) cap.el.remove();
    };
    $$('#am button').forEach((b) => { b.onclick = () => { mode = b.dataset.m; paint(); }; });
    paint();
    $('#pkb').onclick = async () => {
      $('#ae').textContent = '';
      try {
        await passkeys.login();
        await refreshMe();
        rtReconnect();
        toast(`¡Hola, ${state.me.displayName}!`, 'ok');
        go(query.get('next') || '#/');
      } catch (err) { $('#ae').textContent = passkeys.friendly(err); }
    };
    $('#af').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      $('#ae').textContent = '';
      const btn = $('#ab');
      btn.disabled = true;
      try {
        const captcha = cap.el.isConnected ? await cap.get() : undefined;
        const r = await api('POST', `/api/auth/${mode}`, { username: f.username.value, password: f.password.value, displayName: f.displayName.value, website: f.website.value || undefined, captcha, ref: mode === 'register' && ref ? ref : undefined });
        if (r && r.twoFactor) {
          // Segundo paso: el servidor aún no abrió sesión; pide el código.
          let hint = '';
          for (;;) {
            const code = await promptCode(hint);
            if (!code) return;
            try { await api('POST', '/api/auth/2fa', { ticket: r.ticket, code }); break; } catch (err2) {
              if (err2.status === 401 && /incorrecto/.test(err2.message)) { hint = err2.message; continue; }
              throw err2;
            }
          }
        }
        await refreshMe();
        rtReconnect();
        toast(`¡Hola, ${state.me.displayName}!`, 'ok');
        const pw = f.password.value;
        go(query.get('next') || '#/');
        if (mode === 'login' && !state.me.mustChangePassword) setTimeout(() => offerPasskey(pw), 1200);
      } catch (err) {
        $('#ae').textContent = err.message;
        const box = $('.auth-card');
        if (box) { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); }
        // Cada solución del captcha sirve una sola vez; tras un fallo se pide de nuevo.
        cap.reset();
        if (err.code === 'captcha_required' && !needCap) { needCap = true; paint(); }
      } finally { btn.disabled = false; }
    };
  }

  /** "Chrome en Android", "Safari en iPhone"… a partir del user-agent (solo para mostrar). */
  function deviceName(ua) {
    ua = String(ua || '');
    if (!ua) return 'Dispositivo';
    const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    const br = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /FBAN|FBAV|Instagram/.test(ua) ? 'Facebook/Instagram' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
    return br && os ? `${br} en ${os}` : br || os || ua.slice(0, 40);
  }
  const deviceIcon = (ua) => (/iPhone|Android|Mobile/.test(String(ua || '')) ? '📱' : '💻');

  async function pageAccount({ query } = {}) {
    if (!requireLogin()) return;
    const me = await refreshMe();
    let av = me.avatar;
    view.innerHTML = `<div class="pagehead"><h1 style="padding-left:6px">Cuenta</h1><a class="btn ghost sm" href="#/u/${esc(me.username)}">Ver perfil</a></div>
      ${me.staffNeeds2fa ? '<div class="section" style="padding-bottom:0"><a class="item offers-cta" href="#/cuenta?activar2fa=1">🛡️<div class="grow"><b>Activa la verificación en dos pasos</b><div class="small muted">La necesitas para usar el centro de soporte</div></div>' + I.chev + '</a></div>' : ''}
      <form class="section stack" id="pf">
        <button type="button" class="banner-pick" id="bnb" aria-label="Cambiar portada de la tienda" style="${me.banner ? `background-image:url('${esc(me.banner)}')` : ''}">${me.banner ? '' : `${I.photo}<span>Agregar portada de tu tienda</span>`}</button>
        <div class="row"><button type="button" id="avb" style="background:none;border:0;padding:0;cursor:pointer">${avatar({ ...me, avatar: av }, 'lg')}</button>
          <div class="grow"><b>@${esc(me.username)}</b><div class="small muted">Toca tu foto para cambiarla</div></div></div>
        <label class="f">Nombre visible<input class="in" name="displayName" maxlength="40" value="${esc(me.displayName)}"></label>
        <label class="f">Bio<textarea class="in" name="bio" maxlength="300" placeholder="Cuéntale a tus compradores qué vendes">${esc(me.bio)}</textarea></label>
        <h2 style="margin:8px 0 0">Dirección de envío</h2>
        ${addressFields(me.address)}
        ${me.isSeller ? '' : '<a class="become-seller" href="#/vender"><span class="bs-e">🏪</span><span class="grow"><b>Conviértete en vendedor</b><span class="small block">Haz lives, subastas y vende tus coleccionables</span></span>' + I.chev + '</a>'}
        <div class="stack" ${me.isSeller ? '' : 'hidden'}>
        <h2 style="margin:8px 0 0">Como vendedor</h2>
        <div class="two"><label class="f">Envío por defecto<div class="money-in"><input class="in" name="ship" inputmode="decimal" value="${esc(centsToInput(me.shippingCost))}"></div></label>
        <label class="f">Entrega en persona<input class="in" name="pickup" maxlength="120" value="${esc(me.pickupLocation)}" placeholder="Opcional"></label></div>
        <label class="f">🚚 Envío gratis en compras desde <span class="muted">(opcional, mín. $100)</span><div class="money-in"><input class="in" name="freeship" inputmode="decimal" value="${esc(me.freeShippingMin ? centsToInput(me.freeShippingMin) : '')}" placeholder="Ej. 1000"></div></label>
        </div>
        <button class="btn primary block">Guardar</button>
      </form>
      <div class="section"><div class="list">
        <a class="item" href="#/notificaciones">${I.bell}<span class="grow">Notificaciones</span>${I.chev}</a>
        <a class="item" href="#/mensajes">${I.chat}<span class="grow">Mensajes</span>${I.chev}</a>
        <a class="item" href="#/pujas">${I.gavel}<span class="grow">Mis pujas</span>${I.chev}</a>
        <a class="item" href="#/favoritos">${I.heart}<span class="grow">Favoritos</span>${I.chev}</a>
        <a class="item" href="#/ofertas">💬<span class="grow">Ofertas</span>${me.counts.offers ? `<span class="pill warn">${me.counts.offers}</span>` : ''}${I.chev}</a>
        <button class="item btn-item" id="svl">🔔<span class="grow">Búsquedas guardadas</span>${I.chev}</button>
        <a class="item" href="#/vender">📣<span class="grow"><b>Vende en Remate Live</b><span class="small muted block">Beneficios, calculadora y kit de promoción</span></span>${I.chev}</a>
        <a class="item" href="#/ayuda">${I.help}<span class="grow">Ayuda y soporte</span>${I.chev}</a>
        ${me.role === 'admin' ? `<a class="item" href="#/admin">🛡️<span class="grow">Administración</span>${I.chev}</a>` : ''}
      </div>
      ${me.staff ? `<h2>Equipo</h2><div class="list"><a class="item staff-cta" href="#/equipo">🎧<span class="grow"><b>Centro de soporte</b><span class="small muted block">${{ support: 'Soporte', finance: 'Finanzas', admin: 'Administración' }[me.staff.role]} · ${me.staff.myOpen} caso${me.staff.myOpen === 1 ? '' : 's'} asignado${me.staff.myOpen === 1 ? '' : 's'}</span></span>${I.chev}</a></div>` : ''}
      <h2>Aplicación</h2>
      <div class="list" id="appsec"></div>
      <div class="list" style="margin-top:8px"><div class="item theme-item">🎨<span class="grow"><b>Tema</b><span class="small muted block">Cómo se ve la app en este dispositivo</span></span>
        <div class="seg" id="theme-seg" role="radiogroup" aria-label="Tema">${[['dark', 'Oscuro'], ['light', 'Claro'], ['auto', 'Auto']].map(([v, l]) => `<button type="button" role="radio" data-th="${v}" aria-checked="${theme.get() === v}">${l}</button>`).join('')}</div></div></div>
      <h2>Notificaciones</h2>
      <div class="list"><button class="item btn-item" id="pushb">${I.bell}<span class="grow"><b>Notificaciones en este celular</b><span class="small muted block">${me.pushDevices ? `Activas en ${me.pushDevices} dispositivo${me.pushDevices === 1 ? '' : 's'}` : 'Pujas, pagos, envíos y soporte al instante'}</span></span>${me.pushDevices ? '<span class="pill ok">Activas</span>' : '<span class="pill warn">Activar</span>'}</button></div>
      <h2>Pagos</h2>
      <div class="list">
        <button class="item btn-item" id="card">${I.wallet}<span class="grow"><b>Tarjeta para pujar</b><span class="small muted block">${me.card ? `${me.card.expired ? '⚠️ Vencida · ' : ''}Vence ${esc(me.card.exp.slice(5))}/${esc(me.card.exp.slice(2, 4))} · solo se cobra si ganas` : 'Necesaria para pujar en subastas'}</span></span>${me.card ? cardChip(me.card) : '<span class="pill warn">Agregar</span>'}</button>
        ${me.card ? '<button class="item btn-item danger" id="card-rm">' + I.trash + '<span class="grow">Quitar tarjeta</span></button>' : ''}
        <button class="item btn-item" id="tax">${I.doc}<span class="grow"><b>Datos fiscales</b><span class="small muted block">${me.taxInfo ? `RFC ${esc(me.taxInfo.rfc)} · ${esc(me.taxInfo.name)}` : 'Para pedir factura de tus compras'}</span></span>${me.taxInfo ? '<span class="pill ok">Listos</span>' : I.chev}</button>
      </div>
      <h2>Seguridad</h2>
      <div class="list">
        <button class="item btn-item" id="tfa">${I.shield}<span class="grow"><b>Verificación en dos pasos</b><span class="small muted block">${me.twoFactor ? `Activa · ${me.recoveryCodesLeft} códigos de respaldo` : 'Protege tu cuenta y tus retiros'}</span></span><span class="pill ${me.twoFactor ? 'ok' : 'warn'}">${me.twoFactor ? 'Activa' : 'Recomendada'}</span></button>
        <button class="item btn-item" id="pw">${I.lock}<span class="grow">Cambiar contraseña</span>${I.chev}</button>
        <button class="item btn-item" id="ses">${I.device}<span class="grow">Sesiones activas</span>${I.chev}</button>
        <button class="item btn-item" id="pks">🔑<span class="grow"><b>Llaves de acceso</b><span class="small muted block">Entra con huella, Face ID o PIN, sin contraseña</span></span>${I.chev}</button>
        <button class="item btn-item" id="secact">🕑<span class="grow"><b>Actividad de seguridad</b><span class="small muted block">Entradas, intentos fallidos y cambios en tu cuenta</span></span>${I.chev}</button>
      </div>
      <h2>Privacidad</h2>
      <div class="list">
        <button class="item btn-item" id="exp">${I.download}<span class="grow">Descargar mis datos</span>${I.chev}</button>
        <a class="item" href="#/legal/privacidad">${I.doc}<span class="grow">Aviso de privacidad</span>${I.chev}</a>
        <a class="item" href="#/legal/terminos">${I.doc}<span class="grow">Términos y condiciones</span>${I.chev}</a>
        <button class="item btn-item danger" id="del">${I.trash}<span class="grow">Eliminar mi cuenta</span></button>
      </div>
      <div style="height:14px"></div>
      <button class="btn ghost block" id="lo">Cerrar sesión</button>
      </div>`;
    appMode.accountSection($('#appsec'));
    $('#theme-seg').onclick = (e) => {
      const b = e.target.closest('[data-th]');
      if (!b) return;
      theme.set(b.dataset.th);
      $$('[data-th]', $('#theme-seg')).forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    };
    let banner = me.banner;
    $('#bnb').onclick = async () => {
      const url = await pickImage(1600);
      if (!url) return;
      banner = url;
      const b = $('#bnb');
      b.style.backgroundImage = `url('${url}')`;
      b.innerHTML = '';
    };
    $('#avb').onclick = async () => { const url = await pickImage(512); if (url) { av = url; $('#avb').innerHTML = avatar({ ...me, avatar: av }, 'lg'); } };
    $('#pf').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const addr = readAddress(f);
      const hasAddr = Object.values(addr).some((v) => v.trim());
      try {
        state.me = await api('PATCH', '/api/me', { displayName: f.displayName.value, bio: f.bio.value, avatar: av, banner, shippingCost: toCents(f.ship.value || '0'), pickupLocation: f.pickup.value, address: hasAddr ? addr : null, freeShippingMin: f.freeship.value.trim() ? toCents(f.freeship.value) : null });
        toast('Guardado ✅', 'ok');
      } catch (err) { fail(err); }
    };
    $('#pw').onclick = () => {
      const s = sheet(`<h3>Cambiar contraseña</h3><form class="stack" id="cpf">
        <label class="f">Contraseña actual<input class="in" type="password" name="current" autocomplete="current-password" required></label>
        <label class="f">Nueva contraseña<input class="in" type="password" name="next" autocomplete="new-password" minlength="8" required></label>
        <p class="small muted">Al cambiarla se cerrarán tus sesiones en otros dispositivos.</p>
        <button class="btn primary block">Guardar</button></form>`);
      $('#cpf', s.el).onsubmit = async (e) => {
        e.preventDefault();
        const body = { current: e.target.current.value, next: e.target.next.value };
        try { await withSecondFactor((code) => api('POST', '/api/me/password', { ...body, code })); s.close(); toast('Contraseña actualizada 🔐', 'ok'); } catch (err) { fail(err); }
      };
    };
    $('#ses').onclick = () => sessionsSheet(false);
    async function sessionsSheet(alarm) {
      const list = await api('GET', '/api/me/sessions');
      const s = sheet(`<h3>Sesiones activas</h3>${alarm ? '<p class="small" style="color:var(--warn)">Si no reconoces un acceso, cierra las demás sesiones y cambia tu contraseña de inmediato.</p>' : ''}<div class="list" id="ses-l">${list.map((x) => `<div class="item"><span class="ses-ic">${deviceIcon(x.device)}</span><div class="grow" style="min-width:0"><div class="t ellipsis">${esc(deviceName(x.device))}</div><div class="small muted">${esc(x.ip || '')} · ${ago(x.lastSeen || x.createdAt)}</div></div>${x.current ? '<span class="pill ok">Esta</span>' : `<button class="btn ghost sm" data-rv="${x.id}">Cerrar</button>`}</div>`).join('')}</div>
        <p class="small muted" style="margin:10px 2px 0">🔒 Una sesión que no se usa en 14 días se cierra sola, y ninguna dura más de 30.</p>
        <div style="height:12px"></div><button class="btn ghost block" id="lo-all">Cerrar las demás sesiones</button>`);
      $('#ses-l', s.el).onclick = async (e) => {
        const b = e.target.closest('[data-rv]');
        if (!b) return;
        b.disabled = true;
        try { await api('DELETE', `/api/me/sessions/${Number(b.dataset.rv)}`); b.closest('.item').remove(); toast('Sesión cerrada en ese dispositivo', 'ok'); } catch (err) { b.disabled = false; fail(err); }
      };
      $('#lo-all', s.el).onclick = async () => {
        try {
          const r = await api('POST', '/api/me/logout-others');
          try { sessionStorage.removeItem('rl-push-sync'); } catch { /* privado */ }
          pushSync(); // este aparato conserva sus avisos (ligados a la sesión actual)
          s.close();
          toast(`Se cerraron ${r.closed} sesiones`, 'ok');
          if (alarm) $('#pw').click();
        } catch (err) { fail(err); }
      };
    }
    if (query && query.get('seguridad')) { history.replaceState(null, '', '#/cuenta'); sessionsSheet(true); }
    $('#pks').onclick = passkeysSheet;
    $('#secact').onclick = async () => {
      let r;
      try { r = await api('GET', '/api/me/security'); } catch (err) { fail(err); return; }
      const L = {
        login: ['✅', 'Inicio de sesión'], login_failed: ['⚠️', 'Contraseña incorrecta'], login_locked: ['⛔', 'Entrada bloqueada por intentos fallidos'],
        '2fa_failed': ['⚠️', 'Código de verificación incorrecto'], '2fa_enabled': ['🛡️', 'Verificación en dos pasos activada'], '2fa_disabled': ['⚠️', 'Verificación en dos pasos desactivada'],
        password_changed: ['🔐', 'Contraseña cambiada'], logout_others: ['📴', 'Se cerraron las demás sesiones'], session_revoked: ['📴', 'Sesión cerrada en un dispositivo'],
        recovery_code_used: ['🔑', 'Se usó un código de respaldo'], passkey_added: ['🔑', 'Llave de acceso agregada'], passkey_removed: ['🗑️', 'Llave de acceso borrada'], passkey_failed: ['⚠️', 'Llave de acceso rechazada'], payout_bank_changed: ['🏦', 'Cuenta de depósito cambiada'], account_unlocked: ['🔓', 'Cuenta desbloqueada'],
      };
      const bad = r.events.filter((e) => /failed|locked/.test(e.action)).length;
      const sh = sheet(`<h3>Actividad de seguridad</h3>
        ${bad ? `<p class="small" style="color:var(--warn);margin-top:0">${pl(bad, 'intento fallido', 'intentos fallidos')} recientes. Si no fuiste tú, cambia tu contraseña y activa la verificación en dos pasos.</p>` : '<p class="small muted" style="margin-top:0">Últimos movimientos de seguridad de tu cuenta.</p>'}
        <div class="list">${r.events.map((e) => { const [ic, t] = L[e.action] || ['•', e.action]; return `<div class="item sec-ev ${/failed|locked|disabled/.test(e.action) ? 'bad' : ''}"><span class="ses-ic">${ic}</span><div class="grow" style="min-width:0"><div class="t">${esc(t)}</div><div class="small muted ellipsis">${e.device ? `${esc(deviceName(e.device))} · ` : ''}${e.detail ? `${esc(e.detail)} · ` : ''}${e.ip ? `${esc(e.ip)} · ` : ''}${ago(e.createdAt)}</div></div></div>`; }).join('') || empty('Sin actividad todavía', I.shield)}</div>
        <div style="height:12px"></div><button class="btn ghost block" id="sa-ses">Ver sesiones activas</button>`);
      $('#sa-ses', sh.el).onclick = () => { sh.close(); sessionsSheet(bad > 0); };
    };

    $('#tfa').onclick = () => (me.twoFactor ? twoFactorManage() : twoFactorSetup());
    if (query && query.get('activar2fa') && !me.twoFactor) { history.replaceState(null, '', '#/cuenta'); twoFactorSetup(); }
    async function twoFactorSetup() {
      let setup;
      try { setup = await api('POST', '/api/me/2fa/setup'); } catch (err) { return fail(err); }
      const grouped = setup.secret.match(/.{1,4}/g).join(' ');
      const s = sheet(`<h3>Activar verificación en dos pasos</h3>
        <ol class="steps">
          <li>Instala una app autenticadora: <b>Google Authenticator</b>, <b>Microsoft Authenticator</b> o <b>Authy</b>.</li>
          <li>Agrega tu cuenta a la app:
            <div style="margin:8px 0"><a class="btn ghost sm" href="${esc(setup.otpauthUrl)}">Agregar a mi app</a> <span class="small muted">(si estás en ese mismo teléfono)</span></div>
            o elige "Ingresar clave de configuración" y escribe:
            <div class="secret-box"><code id="sec">${esc(grouped)}</code><button type="button" class="btn ghost sm" id="cp">Copiar</button></div>
            <span class="small muted">Cuenta: Remate Live · @${esc(me.username)} · basada en tiempo</span></li>
          <li>Escribe el código de 6 dígitos que muestra la app:</li>
        </ol>
        <form class="stack" id="tfe"><input class="in code-in" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456" required>
        <button class="btn primary block">Activar</button></form>`);
      $('#cp', s.el).onclick = async () => { try { await navigator.clipboard.writeText(setup.secret); toast('Clave copiada'); } catch { /* sin portapapeles */ } };
      $('#tfe', s.el).onsubmit = async (e) => {
        e.preventDefault();
        try {
          const r = await api('POST', '/api/me/2fa/enable', { code: e.target.code.value.trim() });
          s.close();
          showRecoveryCodes(r.recoveryCodes);
        } catch (err) { fail(err); }
      };
    }
    function showRecoveryCodes(codes) {
      const s = sheet(`<h3>🛡️ Verificación activada</h3>
        <p class="small">Guarda estos <b>códigos de respaldo</b> en un lugar seguro. Cada uno sirve una sola vez si pierdes tu teléfono. <b>No volverás a verlos.</b></p>
        <div class="codes">${codes.map((c) => `<code>${esc(c)}</code>`).join('')}</div>
        <div class="btns"><button class="btn ghost" id="cpc">Copiar</button><button class="btn ghost" id="dlc">Descargar</button></div>
        <div style="height:10px"></div><button class="btn primary block" id="okc">Ya los guardé</button>`, { onClose: () => pageAccount({}) });
      $('#cpc', s.el).onclick = async () => { try { await navigator.clipboard.writeText(codes.join('\n')); toast('Códigos copiados'); } catch { /* sin portapapeles */ } };
      $('#dlc', s.el).onclick = () => {
        const url = URL.createObjectURL(new Blob([`Remate Live · códigos de respaldo de @${me.username}\n\n${codes.join('\n')}\n`], { type: 'text/plain' }));
        const a = document.createElement('a'); a.href = url; a.download = 'remate-live-codigos-respaldo.txt'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      $('#okc', s.el).onclick = () => s.close();
    }
    function twoFactorManage() {
      const s = sheet(`<h3>Verificación en dos pasos</h3>
        <p class="muted small">Está <b style="color:var(--ok)">activa</b>. Te pediremos un código al iniciar sesión, al transferir tu saldo y en otras acciones sensibles. Te quedan <b>${me.recoveryCodesLeft}</b> códigos de respaldo.</p>
        <form class="stack" id="tfd"><label class="f">Para desactivarla, escribe tu contraseña<input class="in" type="password" name="password" autocomplete="current-password" required></label>
        <button class="btn ghost block danger-text">Desactivar verificación</button></form>`);
      $('#tfd', s.el).onsubmit = async (e) => {
        e.preventDefault();
        const password = e.target.password.value;
        try { await withSecondFactor((code) => api('POST', '/api/me/2fa/disable', { password, code })); s.close(); toast('Verificación desactivada'); pageAccount({}); } catch (err) { fail(err); }
      };
    }

    $('#exp').onclick = async () => {
      try {
        const data = await withSecondFactor(() => api('GET', '/api/me/export'));
        downloadJson(data, `remate-live-mis-datos-${me.username}.json`);
        toast('Descargamos tus datos ✅', 'ok');
      } catch (err) { fail(err); }
    };
    $('#del').onclick = () => {
      const s = sheet(`<h3>Eliminar mi cuenta</h3>
        <p class="small">Se borrarán tu perfil, dirección, mensajes, seguidores y publicaciones. Los pedidos ya realizados se conservan de forma anónima por obligaciones fiscales. <b>Esta acción no se puede deshacer.</b></p>
        <p class="small muted">Antes de continuar, puedes descargar tus datos.</p>
        <form class="stack" id="delf">
          <label class="f">Contraseña<input class="in" type="password" name="password" autocomplete="current-password" required></label>
          <label class="f">Escribe ELIMINAR para confirmar<input class="in" name="confirm" autocomplete="off" required></label>
          <button class="btn live block">Eliminar mi cuenta para siempre</button></form>`);
      $('#delf', s.el).onsubmit = async (e) => {
        e.preventDefault();
        if (e.target.confirm.value.trim().toUpperCase() !== 'ELIMINAR') return toast('Escribe ELIMINAR para confirmar', 'err');
        const password = e.target.password.value;
        try {
          await withSecondFactor((code) => api('POST', '/api/me/delete', { password, code }));
          s.close();
          state.me = null;
          updateBadges();
          rtReconnect();
          toast('Tu cuenta fue eliminada. Gracias por usar Remate Live.', 'ok', 6000);
          go('#/');
        } catch (err) { fail(err); }
      };
    };
    $('#card').onclick = () => cardSheet({ onDone: () => pageAccount({ query }) });
    $('#tax').onclick = () => taxSheet(() => pageAccount({ query }));
    $('#svl').onclick = savedSearchesSheet;
    $('#pushb').onclick = () => pushSheet(() => pageAccount({ query }));
    const crm = $('#card-rm');
    if (crm) crm.onclick = async () => {
      if (!(await confirmSheet('¿Quitar tu tarjeta?', 'No podrás pujar hasta agregar otra. Se elimina de Stripe.', 'Quitar', 'live'))) return;
      try { await api('DELETE', '/api/me/card'); toast('Tarjeta eliminada', 'ok'); pageAccount({ query }); } catch (e) { fail(e); }
    };
    $('#lo').onclick = async () => {
      await signOut();
      rtReconnect();
      go('#/');
    };
  }

  async function pageFavorites() {
    if (!requireLogin()) return;
    const items = await api('GET', '/api/favorites');
    view.innerHTML = `${pageHead('Favoritos')}${items.length ? `<div class="pgrid" style="margin-top:8px">${items.map(productCard).join('')}</div>` : `<div class="section">${empty('Toca el corazón en un artículo para guardarlo aquí', I.heart)}</div>`}`;
    bindBack();
  }

  // ─────────── Legal ───────────
  const LEGAL_UPDATED = 'noviembre de 2026';
  const LEGAL_CONTACT = 'impulsocapitalciudadano@gmail.com';
  const LEGAL = {
    terminos: ['Términos y condiciones', `
      <p>Remate Live (la "Plataforma") es operada por <b>Impulso Capital Ciudadano</b>, en México. Al crear una cuenta o usar la Plataforma aceptas estos términos. Contacto: <a href="mailto:${LEGAL_CONTACT}">${LEGAL_CONTACT}</a>.</p>
      <h2>1. Cuentas</h2>
      <p>Debes ser mayor de 18 años y dar información veraz. Eres responsable de lo que ocurra con tu cuenta; te recomendamos activar la verificación en dos pasos. Podemos suspender cuentas que incumplan estos términos.</p>
      <h2>2. Qué hace la Plataforma</h2>
      <p>Remate Live conecta a vendedores independientes con compradores mediante transmisiones en vivo, subastas y venta directa. <b>Cada vendedor es responsable</b> de sus artículos: su descripción, autenticidad, estado, empaque y envío. La Plataforma procesa los pagos, retiene el dinero mientras el pedido llega y modera el uso del servicio.</p>
      <h2>3. Subastas</h2>
      <p>Cada puja es un compromiso de compra. Si eres el mejor postor al cerrar, debes pagar el pedido. Una puja en los últimos segundos puede extender el tiempo, salvo en subastas de "muerte súbita". Los pedidos sin pagar después de 48 horas bloquean nuevas pujas y compras; a las 72 horas se cancelan y cuentan como una falta. Con 3 faltas la cuenta pierde la posibilidad de pujar y comprar.</p>
      <h2>4. Pagos y comisión</h2>
      <p>Los pagos se procesan con <b>Stripe</b> (tarjeta y OXXO); la Plataforma no ve ni guarda los datos de tu tarjeta. El vendedor paga una comisión sobre el precio de cada artículo, que se muestra en "Mi tienda"; no se cobra comisión sobre el envío. El envío se cobra una sola vez por vendedor y transmisión.</p>
      <h2>5. Entrega y liberación del dinero</h2>
      <p>El dinero se entrega al vendedor cuando el comprador confirma que recibió su pedido, o 7 días después de que se marque como enviado. Si hay una disputa con el banco del comprador, el pago se retiene hasta que se resuelva.</p>
      <h2>6. Cancelaciones y reembolsos</h2>
      <p>El comprador puede cancelar un pedido antes de pagarlo. El vendedor puede cancelar un pedido pagado antes de enviarlo, con reembolso al comprador. Si tienes un problema con un pedido, escribe primero al vendedor y, si no se resuelve, repórtalo desde la Plataforma. Conservas los derechos que te otorga la Ley Federal de Protección al Consumidor.</p>
      <h2>7. Sorteos</h2>
      <p>La participación en los sorteos de los vendedores es gratuita y no requiere compra; participar implica seguir a la tienda. El ganador solo paga el envío. Cada vendedor es responsable de que sus sorteos cumplan la normativa aplicable.</p>
      <h2>8. Conducta y artículos prohibidos</h2>
      <p>Están prohibidos: artículos falsificados o robados, productos ilegales, armas, sustancias controladas, contenido sexual u ofensivo, acoso, fraude y manipulación de pujas. Los vendedores pueden bloquear usuarios de sus transmisiones y cualquiera puede reportar abusos.</p>
      <h2>9. Responsabilidad</h2>
      <p>La Plataforma se ofrece "tal cual" y puede tener interrupciones. En la medida que lo permita la ley, no respondemos por daños indirectos ni por los actos de vendedores y compradores. Podemos actualizar estos términos; te avisaremos de los cambios importantes.</p>
      <h2>10. Ley aplicable</h2>
      <p>Estos términos se rigen por las leyes de los Estados Unidos Mexicanos.</p>`],
    privacidad: ['Aviso de privacidad', `
      <p><b>Impulso Capital Ciudadano</b> es responsable del tratamiento de tus datos personales en Remate Live, conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares. Contacto: <a href="mailto:${LEGAL_CONTACT}">${LEGAL_CONTACT}</a>.</p>
      <h2>Datos que tratamos</h2>
      <ul>
        <li><b>Cuenta:</b> usuario, nombre visible, foto y biografía. Tu contraseña se guarda cifrada.</li>
        <li><b>Envío:</b> nombre de quien recibe, dirección y teléfono.</li>
        <li><b>Actividad:</b> pedidos, pujas, mensajes, comentarios en el chat, reseñas y reportes.</li>
        <li><b>Seguridad:</b> dirección IP, tipo de dispositivo e historial de inicios de sesión.</li>
        <li><b>Pagos:</b> los datos de tarjeta, la verificación de identidad de los vendedores y sus cuentas bancarias los recaba y protege <b>Stripe</b>; nosotros solo recibimos la confirmación y las referencias de cada operación.</li>
      </ul>
      <h2>Para qué los usamos</h2>
      <p>Para operar tu cuenta, procesar pedidos, pagos, envíos y reembolsos, prevenir fraudes, proteger tu cuenta y darte soporte. No usamos tus datos para publicidad ni los vendemos.</p>
      <h2>Con quién los compartimos</h2>
      <ul>
        <li><b>El vendedor de tu pedido:</b> nombre, dirección y teléfono, solo para enviarlo.</li>
        <li><b>Stripe:</b> para procesar pagos, depósitos y prevenir fraudes.</li>
        <li><b>Autoridades:</b> cuando la ley lo exija.</li>
      </ul>
      <p>El video de las transmisiones viaja entre los participantes y no se graba.</p>
      <h2>Cuánto tiempo los guardamos</h2>
      <p>Mientras tu cuenta esté activa. Si la eliminas, borramos tu perfil, dirección y mensajes; los registros de pedidos se conservan de forma anónima el tiempo que exige la ley fiscal.</p>
      <h2>Tus derechos (ARCO)</h2>
      <p>Puedes <b>acceder</b> a tus datos con "Descargar mis datos", <b>rectificarlos</b> editando tu perfil, <b>cancelarlos</b> con "Eliminar mi cuenta" y <b>oponerte</b> a algún uso escribiéndonos. Respondemos en un máximo de 20 días hábiles.</p>
      <h2>Seguridad y cookies</h2>
      <p>Usamos conexión cifrada (HTTPS), contraseñas cifradas, verificación en dos pasos opcional y respaldos diarios. Solo usamos una cookie esencial para mantener tu sesión; no usamos cookies de rastreo publicitario. Stripe puede usar cookies propias en el formulario de pago para prevenir fraudes.</p>
      <h2>Cambios</h2>
      <p>Si cambiamos este aviso, lo publicaremos aquí y te avisaremos dentro de la Plataforma.</p>`],
  };
  async function pageLegal({ params }) {
    const [title, body] = LEGAL[params[0]] || LEGAL.terminos;
    view.innerHTML = `${pageHead(title)}<article class="section legal"><p class="small muted">Última actualización: ${LEGAL_UPDATED}</p>${body}</article>`;
    bindBack();
  }

  // ─────────── Administración ───────────
  const ADMIN_TABS = [['resumen', 'Resumen'], ['pedidos', 'Pedidos'], ['finanzas', 'Finanzas'], ['seguridad', 'Seguridad'], ['equipo', 'Personal'], ['vendedores', 'Vendedores'], ['soporte', 'Soporte'], ['retenidos', 'Retenidos'], ['usuarios', 'Usuarios'], ['reportes', 'Reportes'], ['bitacora', 'Bitácora'], ['sistema', 'Sistema']];
  const SECURITY_ACTIONS = {
    payout_bank_changed: ['🏦', 'Cambió su cuenta de depósito'], password_changed: ['🔑', 'Cambió su contraseña'],
    '2fa_disabled': ['⚠️', 'Desactivó la verificación en dos pasos'], recovery_code_used: ['🆘', 'Usó un código de respaldo'],
    payment_risk: ['🚨', 'Pago con riesgo de fraude'], payment_review: ['🧾', 'Pago con monto que no cuadra'],
    stripe_account_linked: ['🔗', 'Vinculó una cuenta de Stripe'], account_unlocked: ['🔓', 'Desbloqueó una cuenta'], suspend: ['⛔', 'Suspendió una cuenta'],
  };
  // Respuestas rápidas de soporte: {u} se reemplaza por el usuario.
  const CANNED = [
    ['👋 Saludo', 'Hola @{u}, gracias por escribirnos. Ya estamos revisando tu caso y te respondemos en breve.'],
    ['📦 Pedido retenido', 'Hola @{u}, pausamos el depósito al vendedor mientras revisamos tu pedido; tu dinero está protegido. ¿Nos compartes fotos del paquete y del artículo?'],
    ['🚚 Rastreo', 'Hola @{u}, el vendedor ya registró la guía de envío. Puedes seguirla desde el detalle de tu pedido con el botón "Rastrear".'],
    ['💸 Reembolso', 'Hola @{u}, ya procesamos tu reembolso. Según tu banco, se refleja en 5 a 10 días hábiles en el mismo método de pago.'],
    ['🔐 Cuenta', 'Hola @{u}, por seguridad te recomendamos cambiar tu contraseña y activar la verificación en dos pasos en Mi cuenta → Seguridad.'],
    ['✅ Cierre', 'Hola @{u}, damos por resuelto tu caso. Si necesitas algo más, abre una nueva solicitud. ¡Gracias por comprar en Remate Live!'],
  ];

  /** Gráfica de ventas por día: barras (≤ 31 días) o área suave (más días); al tocar muestra el detalle del día. */
  let chartSeq = 0;
  function salesChart(days, label = 'Ventas · últimos 14 días') {
    const W = 340; const H = 150; const top = 14; const bottom = 22;
    const n = days.length;
    const max = Math.max(1, ...days.map((d) => d.amount));
    const total = days.reduce((t, d) => t + d.amount, 0);
    const avg = total / n;
    const x = (i) => (n === 1 ? W / 2 : (i / (n - 1)) * (W - 16) + 8);
    const y = (v) => top + (1 - v / max) * (H - top - bottom);
    const id = `sc${++chartSeq}`;
    const fmtDay = (t) => new Date(t).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
    const peak = days.reduce((b, d, i) => (d.amount > days[b].amount ? i : b), 0);
    let body;
    if (n <= 31) {
      const slot = (W - 8) / n; const bw = Math.max(4, Math.min(22, slot - 4));
      body = days.map((d, i) => {
        const h = Math.max(d.amount ? 3 : 2, (d.amount / max) * (H - top - bottom));
        return `<rect class="cb ${d.amount ? '' : 'zero'} ${i === peak && d.amount ? 'peak' : ''}" data-i="${i}" x="${(4 + i * slot + (slot - bw) / 2).toFixed(1)}" y="${(H - bottom - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(6, bw / 2).toFixed(1)}" style="--i:${i}" fill="${d.amount ? `url(#${id}b)` : ''}"/>`;
      }).join('');
    } else {
      // Curva suave (Catmull-Rom → Bézier) con área degradada debajo.
      const pts = days.map((d, i) => [x(i), y(d.amount)]);
      let path = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[i + 2] || p2;
        const c1 = [p1[0] + (p2[0] - p0[0]) / 6, Math.min(H - bottom, p1[1] + (p2[1] - p0[1]) / 6)];
        const c2 = [p2[0] - (p3[0] - p1[0]) / 6, Math.min(H - bottom, p2[1] - (p3[1] - p1[1]) / 6)];
        path += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
      }
      const area = `${path} L${x(n - 1).toFixed(1)},${H - bottom} L${x(0).toFixed(1)},${H - bottom} Z`;
      body = `<path class="ca" d="${area}" fill="url(#${id}a)"/><path class="cl" d="${path}" pathLength="1" stroke="url(#${id}l)"/>
        ${days[peak].amount ? `<circle class="cpk" cx="${x(peak).toFixed(1)}" cy="${y(days[peak].amount).toFixed(1)}" r="4.5"/>` : ''}`;
    }
    const avgY = y(avg);
    return `<div class="stat chart" data-chart="${id}"><div class="row"><span class="grow muted">${esc(label)}</span><b class="count" data-money="${total}">${money(total)}</b></div>
      <div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}: ${esc(money(total))}" preserveAspectRatio="none">
        <defs><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b59cff"/><stop offset="1" stop-color="#6b4dff"/></linearGradient>
          <linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8b6cff" stop-opacity=".45"/><stop offset="1" stop-color="#8b6cff" stop-opacity="0"/></linearGradient>
          <linearGradient id="${id}l" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8b6cff"/><stop offset=".6" stop-color="#ff3b8a"/><stop offset="1" stop-color="#ffb020"/></linearGradient></defs>
        ${[0.25, 0.5, 0.75].map((f) => `<line class="cg" x1="0" x2="${W}" y1="${(top + f * (H - top - bottom)).toFixed(1)}" y2="${(top + f * (H - top - bottom)).toFixed(1)}"/>`).join('')}
        ${total ? `<line class="cavg" x1="0" x2="${W}" y1="${avgY.toFixed(1)}" y2="${avgY.toFixed(1)}"/>` : ''}
        ${body}
        <line class="ccur" x1="0" x2="0" y1="${top}" y2="${H - bottom}" hidden/>
      </svg><div class="chart-tip" hidden></div></div>
      <div class="row small muted"><span class="grow">${esc(fmtDay(days[0].day))}</span>${total ? `<span class="chart-legend"><i></i>promedio ${money(Math.round(avg))}/día</span>` : ''}<span>Hoy</span></div></div>`;
  }
  /** Interacción de las gráficas: tocar o pasar el dedo muestra ventas y pedidos de ese día. */
  function bindCharts(root, series) {
    $$('[data-chart]', root).forEach((box, k) => {
      const days = series[k];
      if (!days) return;
      const svg = $('svg', box); const tip = $('.chart-tip', box); const cur = $('.ccur', box);
      const show = (ev) => {
        const r = svg.getBoundingClientRect();
        const px = Math.max(0, Math.min(r.width, ev.clientX - r.left));
        const idx = days.length <= 31 ? Math.min(days.length - 1, Math.floor((px / r.width) * days.length)) : Math.round((px / r.width) * (days.length - 1));
        const d = days[idx];
        tip.innerHTML = `<b>${esc(money(d.amount))}</b><span>${esc(new Date(d.day).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }))} · ${pl(d.orders, 'pedido', 'pedidos')}</span>`;
        tip.hidden = false;
        const cx = days.length <= 31 ? ((idx + 0.5) / days.length) * r.width : (idx / (days.length - 1)) * r.width;
        tip.style.left = `${Math.max(54, Math.min(r.width - 54, cx))}px`;
        const vx = (cx / r.width) * 340;
        cur.setAttribute('x1', vx); cur.setAttribute('x2', vx); cur.hidden = false;
        $$('.cb', svg).forEach((b) => b.classList.toggle('hot', Number(b.dataset.i) === idx));
      };
      const hide = () => { tip.hidden = true; cur.hidden = true; $$('.cb.hot', svg).forEach((b) => b.classList.remove('hot')); };
      svg.addEventListener('pointerdown', show);
      svg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) show(e); });
      svg.addEventListener('pointerleave', hide);
      box.addEventListener('pointerup', () => setTimeout(hide, 2200));
    });
  }
  /** Dona animada (por ejemplo, "¿Cómo vendes?"). */
  function donut(rows, { val = (r) => r.amount, lab = (r) => r.label } = {}) {
    const total = rows.reduce((t, r) => t + val(r), 0) || 1;
    const colors = ['#8b6cff', '#ff3b8a', '#ffb020', '#2fd18b', '#3bb6ff', '#ff7a18'];
    let acc = 0;
    const segs = rows.map((r, i) => {
      const f = val(r) / total;
      const seg = `<circle class="dn-s" r="15.9155" cx="21" cy="21" stroke="${colors[i % colors.length]}" stroke-dasharray="${(f * 100).toFixed(2)} ${(100 - f * 100).toFixed(2)}" stroke-dashoffset="${(25 - acc * 100).toFixed(2)}" style="--i:${i}"/>`;
      acc += f;
      return seg;
    }).join('');
    const top = rows.reduce((b, r) => (val(r) > val(b) ? r : b), rows[0]);
    return `<div class="donut"><svg viewBox="0 0 42 42" aria-hidden="true"><circle class="dn-bg" r="15.9155" cx="21" cy="21"/>${segs}</svg>
      <div class="dn-c"><b>${Math.round((val(top) / total) * 100)}%</b><span>${esc(lab(top))}</span></div></div>
      <div class="dn-legend">${rows.map((r, i) => `<div><i style="background:${colors[i % colors.length]}"></i><span class="grow">${esc(lab(r))}</span><b>${money(val(r))}</b><span class="small muted">${Math.round((val(r) / total) * 100)}%</span></div>`).join('')}</div>`;
  }

  async function pageAdmin({ query } = {}) {
    if (!requireLogin()) return;
    const tab = (query && query.get('tab')) || 'resumen';
    const o = await api('GET', '/api/admin/overview');
    const badge = { soporte: o.openTickets, retenidos: o.heldOrders, reportes: o.openReports, seguridad: (o.lockedAccounts || 0) + (o.riskyPayments || 0), pedidos: o.failedCharges || 0 };
    view.innerHTML = `${pageHead('Administración')}
      <div class="chips">${ADMIN_TABS.map(([k, l]) => `<a class="chip ${k === tab ? 'on' : ''}" href="#/admin?tab=${k}">${l}${badge[k] ? ` · ${badge[k]}` : ''}</a>`).join('')}</div>
      <div class="section" id="adm"><div class="spinner"></div></div>`;
    bindBack();
    const el = $('#adm');
    const reload = () => pageAdmin({ query: new URLSearchParams(`tab=${tab}`) });
    const st = o.ordersByStatus;

    if (tab === 'resumen') {
      const todo = [
        [o.urgentTickets, '🛟', 'solicitudes urgentes de soporte', '#/admin?tab=soporte'],
        [o.failedCharges, '💳', 'cobros rechazados', '#/admin?tab=pedidos&filter=cobro_rechazado'],
        [o.lateShipments, '⏰', 'envíos atrasados', '#/admin?tab=pedidos&filter=atrasados'],
        [o.heldOrders, '🔒', 'pedidos retenidos', '#/admin?tab=retenidos'],
        [o.pendingDeposits, '🏦', 'depósitos detenidos (+4 días entregados)', '#/admin?tab=pedidos&filter=por_depositar'],
        [o.riskyPayments, '🚨', 'pagos con riesgo de fraude', '#/admin?tab=seguridad'],
        [o.lockedAccounts, '🔐', 'cuentas bloqueadas', '#/admin?tab=seguridad'],
        [o.openReports, '🚩', 'reportes abiertos', '#/admin?tab=reportes'],
      ].filter(([n]) => n);
      el.innerHTML = `<div class="todo">${todo.length ? todo.map(([n, ic, label, href]) => `<a class="todo-item" href="${href}"><span class="ic">${ic}</span><b>${n}</b><span class="grow">${label}</span>${I.chev}</a>`).join('') : '<div class="todo-ok">✅ Todo en orden: nada pendiente por atender.</div>'}</div>
        <button class="btn ghost block" id="bcast" style="margin:10px 0 14px">📣 Enviar un aviso a los usuarios</button>
        <div class="statgrid">
          <div class="stat hero"><div class="muted">Ventas totales (GMV)</div><div class="v">${money(o.gmv)}</div><div class="small muted">Comisión: ${money(o.commission)} · Pagos: ${esc(o.provider)}</div></div>
          <div class="stat"><div class="small muted">Usuarios</div><div class="v">${o.users}</div><div class="small muted">+${o.newUsers7d} esta semana · ${o.suspended} suspendidos</div></div>
          <div class="stat"><div class="small muted">En vivo ahora</div><div class="v">${o.liveShows}</div></div>
          <div class="stat"><div class="small muted">Por pagar / por enviar</div><div class="v">${st.pending_payment || 0} / ${st.paid || 0}</div><div class="small ${o.lateShipments ? '' : 'muted'}" style="${o.lateShipments ? 'color:var(--live)' : ''}">${o.lateShipments} con envío atrasado</div></div>
          <div class="stat"><div class="small muted">Soporte abierto</div><div class="v">${o.openTickets}</div><div class="small muted">${pl(o.heldOrders, 'pedido', 'pedidos')} retenidos</div></div>
        </div>
        <div style="height:12px"></div>${salesChart(o.salesByDay)}
        ${o.paymentsInReview.length || o.disputed.length ? `<h2>⚠️ Pagos que requieren atención</h2><div class="list">${[...o.paymentsInReview.map((p) => ({ ...p, k: 'En revisión' })), ...o.disputed.map((p) => ({ ...p, k: 'Disputa' }))].map((p) => `<div class="item"><div class="grow"><b>Pago #${p.id} · ${money(p.amount)}</b><div class="small muted">${esc(p.paymentIntent || 'sin referencia')}</div></div><span class="pill bad">${p.k}</span></div>`).join('')}</div><p class="small muted">Resuélvelos en el panel de Stripe (reembolso o respuesta a la disputa).</p>` : '<p class="small muted">✅ Sin pagos en revisión ni disputas.</p>'}`;
      const bc = $('#bcast', el);
      if (bc) bc.onclick = broadcastSheet;
      bindCharts(el, [o.salesByDay]);
      api('GET', '/api/admin/version').then((v) => {
        el.insertAdjacentHTML('beforeend', `<p class="small muted" style="margin-top:14px">🛠️ Versión instalada: <b class="mono">${esc(v.version || 'desconocida')}</b> · en línea desde ${esc(fmtDate(v.startedAt))}</p>`);
      }).catch(() => {});
    } else if (tab === 'pedidos') {
      const FILTERS = [['todos', 'Todos'], ['por_pagar', 'Por pagar'], ['cobro_rechazado', 'Cobro rechazado'], ['por_enviar', 'Por enviar'], ['atrasados', 'Atrasados'], ['retenidos', 'Retenidos'], ['por_depositar', 'Por depositar'], ['reembolsados', 'Reembolsados'], ['cancelados', 'Cancelados']];
      let filter = (query && query.get('filter')) || 'todos';
      el.innerHTML = `<form class="search" id="osf" style="margin-bottom:10px">${I.search}<input name="q" placeholder="Buscar por # de pedido, usuario o artículo" autocomplete="off"></form><div class="chips small-chips" id="ofl"></div><div id="ol"><div class="spinner"></div></div>`;
      const load = async (q = '') => {
        const r = await api('GET', `/api/admin/orders?filter=${filter}&q=${encodeURIComponent(q)}`);
        $('#ofl').innerHTML = FILTERS.map(([k, l]) => `<button class="chip ${k === filter ? 'on' : ''} ${['cobro_rechazado', 'atrasados', 'retenidos'].includes(k) && r.counts[k] ? 'hot' : ''}" data-f="${k}">${l} · ${r.counts[k]}</button>`).join('');
        $$('#ofl [data-f]').forEach((b) => { b.onclick = () => { filter = b.dataset.f; load($('#osf').q.value.trim()); }; });
        $('#ol').innerHTML = r.orders.length ? `<div class="list">${r.orders.map((x) => {
          const [lbl, kind] = STATUS[x.status];
          const flags = [x.chargeStatus === 'failed' || x.chargeStatus === 'action_required' ? `<span class="pill bad">💳 ${esc(x.chargeError || 'Cobro rechazado')}</span>` : '', x.lateShipment ? '<span class="pill bad">⏰ Atrasado</span>' : '', x.hold ? '<span class="pill warn">🔒 Retenido</span>' : '', x.refunded ? '<span class="pill">↩︎ Reembolsado</span>' : '', x.transferred ? '<span class="pill ok">Depositado</span>' : ''].join('');
          return `<a class="item" href="#/pedido/${x.id}" style="align-items:flex-start"><div class="thumb" style="width:46px;height:46px;border-radius:10px;overflow:hidden;background:var(--card-2);flex-shrink:0;display:grid;place-items:center">${thumb(x.image)}</div>
            <div class="grow" style="min-width:0"><div class="t ellipsis"><b>#${x.id}</b> ${esc(x.title)}</div>
            <div class="small muted">@${esc(x.buyer.username)} → @${esc(x.seller.username)} · ${ago(x.createdAt)}</div>
            <div class="row" style="gap:4px;flex-wrap:wrap;margin-top:4px"><span class="pill ${kind}">${lbl}</span>${flags}</div></div><b>${money(x.total)}</b></a>`;
        }).join('')}</div>` : empty('Sin pedidos con ese filtro', I.box);
      };
      $('#osf').onsubmit = (e) => { e.preventDefault(); load(e.target.q.value.trim()); };
      load();
    } else if (tab === 'finanzas') {
      const f = await api('GET', '/api/admin/finance');
      const delta = (a, b) => { if (!b) return a ? '<span class="delta up">nuevo</span>' : ''; const p = Math.round(((a - b) / b) * 100); return `<span class="delta ${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)}%</span>`; };
      const m = f.month;
      const pv = f.prev;
      const ym = new Date();
      const first = new Date(ym.getFullYear(), ym.getMonth(), 1);
      const prevFirst = new Date(ym.getFullYear(), ym.getMonth() - 1, 1);
      el.innerHTML = `<p class="small muted" style="margin-top:0">${esc(f.monthLabel.charAt(0).toUpperCase() + f.monthLabel.slice(1))} · comparado con el mes anterior</p>
        <div class="statgrid">
          <div class="stat hero"><div class="muted">Tu comisión este mes</div><div class="v">${money(m.commission)} ${delta(m.commission, pv.commission)}</div><div class="small muted">Mes anterior: ${money(pv.commission)}</div></div>
          <div class="stat"><div class="small muted">Ventas (GMV)</div><div class="v">${money(m.gmv)}</div><div class="small">${delta(m.gmv, pv.gmv)} <span class="muted">vs ${money(pv.gmv)}</span></div></div>
          <div class="stat"><div class="small muted">Pedidos pagados</div><div class="v">${m.orders}</div><div class="small">${delta(m.orders, pv.orders)} <span class="muted">ticket prom. ${money(m.avgTicket)}</span></div></div>
          <div class="stat ${m.refunds ? 'alert' : ''}"><div class="small muted">Reembolsos</div><div class="v">${m.refunds}</div><div class="small muted">${money(m.refunded)} devueltos</div></div>
          <div class="stat"><div class="small muted">Envíos cobrados</div><div class="v">${money(m.shipping)}</div><div class="small muted">van al vendedor</div></div>
        </div>
        <h2>💸 Dinero de los vendedores</h2>
        <div class="list">
          <div class="item"><span class="sec-ic">🚚</span><div class="grow"><b>En camino</b><div class="small muted">${pl(f.inTransit.count, 'pedido', 'pedidos')} pagados o enviados · se libera al entregar</div></div><b>${money(f.inTransit.amount)}</b></div>
          <a class="item" href="#/admin?tab=pedidos&filter=por_depositar"><span class="sec-ic">🏦</span><div class="grow"><b>Por depositar</b><div class="small muted">${f.pendingDeposits.count} entregados esperando transferencia</div></div><b>${money(f.pendingDeposits.amount)}</b></a>
          <a class="item" href="#/admin?tab=retenidos"><span class="sec-ic">🔒</span><div class="grow"><b>Retenido por soporte</b><div class="small muted">${pl(f.held.count, 'pedido', 'pedidos')}</div></div><b>${money(f.held.amount)}</b></a>
          <div class="item"><span class="sec-ic">✅</span><div class="grow"><b>Depositado en total</b></div><b>${money(f.deposited)}</b></div>
        </div>
        <h2>🏆 Mejores vendedores del mes</h2>
        ${f.topSellers.length ? `<div class="list">${f.topSellers.map((t, i) => `<a class="item" href="#/u/${esc(t.username)}"><span class="rank-n">${i + 1}</span><div class="grow"><b>@${esc(t.username)}</b><div class="small muted">${pl(t.orders, 'pedido', 'pedidos')} · comisión ${money(t.commission)}</div></div><b>${money(t.gmv)}</b></a>`).join('')}</div>` : '<p class="small muted">Aún no hay ventas este mes.</p>'}
        <h2>📄 Exportar para contabilidad</h2>
        <div class="btns"><button class="btn ghost" data-exp="month">CSV de este mes</button><button class="btn ghost" data-exp="prev">CSV del mes anterior</button><button class="btn ghost" data-exp="all">Todo</button></div>
        <p class="small muted">Se abre en Excel o Google Sheets: pedido, fecha, comprador, vendedor, precio, envío, comisión, neto y referencia de pago de Stripe.</p>`;
      $$('[data-exp]', el).forEach((b) => { b.onclick = async () => {
        const range = { month: [first.getTime(), Date.now() + 1], prev: [prevFirst.getTime(), first.getTime()], all: [0, Date.now() + 1] }[b.dataset.exp];
        try {
          const res = await fetch(`/api/admin/export.csv?from=${range[0]}&to=${range[1]}`, { credentials: 'same-origin' });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'No se pudo exportar');
          const url = URL.createObjectURL(await res.blob());
          const a = document.createElement('a');
          a.href = url;
          a.download = `remate-live-ventas-${b.dataset.exp}-${new Date().toISOString().slice(0, 10)}.csv`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
          toast('📄 Archivo descargado', 'ok');
        } catch (e) { fail(e); }
      }; });
    } else if (tab === 'seguridad') {
      const sec = await api('GET', '/api/admin/security');
      const tf = sec.twoFactor;
      el.innerHTML = `<div class="statgrid">
          <div class="stat ${sec.failedLogins24h > 20 ? 'alert' : ''}"><div class="small muted">Intentos fallidos (24 h)</div><div class="v">${sec.failedLogins24h}</div><div class="small muted">contraseña y 2FA</div></div>
          <div class="stat ${sec.lockedAccounts.length ? 'alert' : ''}"><div class="small muted">Cuentas bloqueadas</div><div class="v">${sec.lockedAccounts.length}</div><div class="small muted">solo para equipos desconocidos</div></div>
          <div class="stat ${sec.riskyPayments.length ? 'alert' : ''}"><div class="small muted">Pagos riesgosos</div><div class="v">${sec.riskyPayments.length}</div><div class="small muted">según Stripe Radar</div></div>
          <div class="stat"><div class="small muted">Vendedores con 2FA</div><div class="v">${tf.sellersPct}%</div><div class="meter"><i style="width:${Math.min(100, tf.sellersPct)}%"></i></div></div>
        </div>
        ${tf.adminsWithout.length ? `<div class="notice warn" style="margin-top:12px">🛡️ Administradores sin verificación en dos pasos: ${tf.adminsWithout.map((u) => `<b>@${esc(u)}</b>`).join(', ')}. Actívala en Mi cuenta → Seguridad: una cuenta de admin robada puede reembolsar y suspender.</div>` : '<p class="small muted" style="margin-top:12px">✅ Todos los administradores usan verificación en dos pasos.</p>'}
        <h2>🔒 Cuentas bloqueadas</h2>
        ${sec.lockedAccounts.length ? `<div class="list">${sec.lockedAccounts.map((u) => `<div class="item"><div class="grow"><a href="#/u/${esc(u.username)}"><b>@${esc(u.username)}</b></a><div class="small muted">${u.failedLogins} intentos fallidos · hasta ${esc(new Date(u.lockedUntil).toLocaleString('es-MX', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }))}</div></div><button class="btn ghost sm" data-unlock="${u.id}">Desbloquear</button></div>`).join('')}</div>` : '<p class="small muted">Ninguna.</p>'}
        <h2>🌐 IPs con más intentos fallidos (24 h)</h2>
        ${sec.suspiciousIps.length ? `<div class="list">${sec.suspiciousIps.map((r) => `<div class="item"><div class="grow"><b class="mono">${esc(r.ip)}</b><div class="small muted">${r.attempts} intentos contra ${r.accounts} cuenta${r.accounts === 1 ? '' : 's'} · último ${ago(r.last)}</div></div>${r.accounts >= 3 || r.attempts >= 20 ? '<span class="pill bad">sospechosa</span>' : ''}</div>`).join('')}</div>` : '<p class="small muted">Sin intentos fallidos en las últimas 24 horas.</p>'}
        <h2>🕵️ Posibles pujas del propio vendedor</h2>
        ${sec.shillSuspects && sec.shillSuspects.length ? `<div class="list">${sec.shillSuspects.map((x) => `<div class="item"><div class="grow"><b>Subasta #${x.auctionId}</b> de <a href="#/u/${esc(x.seller)}">@${esc(x.seller)}</a>${x.title ? ` · ${esc(x.title)}` : ''}<div class="small muted">Pujaron desde la IP del vendedor: ${x.bidders.map((b) => `@${esc(b)}`).join(', ') || '—'} · ${ago(x.createdAt)}</div></div><span class="pill warn">revisar</span></div>`).join('')}</div><p class="small muted">Puede ser una red compartida (misma casa o datos móviles). Si es un patrón, suspende la cuenta del postor y del vendedor.</p>` : '<p class="small muted">✅ Sin pujas sospechosas.</p>'}
        <h2>🚨 Pagos con riesgo de fraude</h2>
        ${sec.riskyPayments.length ? `<div class="list">${sec.riskyPayments.map((p) => `<div class="item"><div class="grow"><b>Pago #${p.id} · ${money(p.amount)}</b><div class="small muted">@${esc(p.buyer || '?')} · ${ago(p.createdAt)}${p.score != null ? ` · puntaje ${p.score}/100` : ''}</div></div><span class="pill bad">${p.level === 'highest' ? 'Muy alto' : 'Elevado'}</span></div>`).join('')}</div><p class="small muted">Sus pedidos quedan retenidos: revísalos en la pestaña <a href="#/admin?tab=retenidos">Retenidos</a> y, si es fraude, reembolsa.</p>` : '<p class="small muted">✅ Ningún pago marcado como riesgoso.</p>'}
        <h2>📜 Cambios sensibles recientes</h2>
        ${sec.sensitive.length ? `<div class="list">${sec.sensitive.map((a) => { const [ic, label] = SECURITY_ACTIONS[a.action] || ['•', a.action]; return `<div class="item small"><span class="sec-ic">${ic}</span><div class="grow"><b>${esc(label)}</b> ${a.username ? `@${esc(a.username)}` : ''}<div class="muted ellipsis">${esc(a.detail || '')}${a.ip ? ` · ${esc(a.ip)}` : ''}</div></div><span class="muted">${ago(a.createdAt)}</span></div>`; }).join('')}</div>` : '<p class="small muted">Sin cambios sensibles.</p>'}`;
      $$('[data-unlock]', el).forEach((b) => { b.onclick = async () => { try { await api('POST', `/api/admin/users/${b.dataset.unlock}/unlock`); toast('Cuenta desbloqueada 🔓', 'ok'); reload(); } catch (e) { fail(e); } }; });
    } else if (tab === 'vendedores') {
      const list = await api('GET', '/api/admin/seller-invites');
      const base = state.config.commissionRate * 100;
      el.innerHTML = `<p class="small muted" style="margin-top:0">Invita a vendedores con una <b>comisión especial</b> por tiempo limitado. Quien la usa queda como <b>🌟 Vendedor fundador</b> en su perfil.</p>
        <form class="stack card-form" id="invf">
          <div class="two"><label class="f">Comisión especial (%)<input class="in" name="feePct" inputmode="decimal" value="0"></label>
          <label class="f">Durante (días)<input class="in" name="days" inputmode="numeric" value="90"></label></div>
          <div class="two"><label class="f">Usos (vendedores)<input class="in" name="maxUses" inputmode="numeric" value="1"></label>
          <label class="f">La invitación vence en (días)<input class="in" name="validDays" inputmode="numeric" value="30"></label></div>
          <label class="f">Nota (solo para ti)<input class="in" name="note" maxlength="80" placeholder="Ej. Juan, tienda de Pokémon en Puebla"></label>
          <button class="btn primary block">🌟 Crear invitación</button>
          <p class="small muted">La comisión normal es ${base.toLocaleString('es-MX', { maximumFractionDigits: 1 })}%. Se pide tu verificación en dos pasos.</p>
        </form>
        <h2>Invitaciones</h2>
        ${list.length ? `<div class="list">${list.map((v) => `<div class="item"><div class="grow"><div class="row"><b class="mono">${esc(v.code)}</b><span class="pill ${v.active ? 'ok' : 'bad'}">${v.active ? 'Activa' : v.revoked ? 'Revocada' : v.uses >= v.maxUses ? 'Agotada' : 'Vencida'}</span></div>
          <div class="small muted">${v.feePct}% por ${v.days} días · ${v.uses}/${v.maxUses} usos${v.expiresAt ? ` · vence ${esc(fmtDay(v.expiresAt))}` : ''}${v.note ? ` · ${esc(v.note)}` : ''}</div></div>
          ${v.active ? `<button class="btn ghost sm" data-icopy="${esc(v.code)}">Copiar link</button><button class="btn ghost sm" data-irev="${esc(v.code)}">Revocar</button>` : ''}</div>`).join('')}</div>` : empty('Aún no creas invitaciones', I.users)}`;
      const inviteUrl = (c) => `${location.origin}/vender/${c}`;
      const copy = async (c) => {
        const text = `Te invito a vender en Remate Live como vendedor fundador 🌟 Subastas en vivo con cobro automático a tarjeta:\n${inviteUrl(c)}`;
        try { await navigator.clipboard.writeText(text); toast('📋 Invitación copiada: pégala en WhatsApp', 'ok'); } catch { toast(inviteUrl(c)); }
      };
      $('#invf', el).onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target;
        const body = { feePct: Number(String(f.feePct.value).replace(',', '.')), days: Number(f.days.value), maxUses: Number(f.maxUses.value), validDays: Number(f.validDays.value), note: f.note.value };
        try {
          const v = await withSecondFactor((code) => api('POST', '/api/admin/seller-invites', { ...body, code }));
          await copy(v.code);
          reload();
        } catch (err) { fail(err); }
      };
      $$('[data-icopy]', el).forEach((b) => { b.onclick = () => copy(b.dataset.icopy); });
      $$('[data-irev]', el).forEach((b) => { b.onclick = async () => {
        if (!(await confirmSheet('¿Revocar invitación?', 'El enlace dejará de funcionar. Quien ya la usó conserva su beneficio.', 'Revocar', 'live'))) return;
        try { await api('DELETE', `/api/admin/seller-invites/${b.dataset.irev}`); reload(); } catch (err) { fail(err); }
      }; });
    } else if (tab === 'equipo') {
      const d = await api('GET', '/api/admin/team');
      const st = d.stats;
      const ROLE = { support: ['Soporte', 'acc'], finance: ['Finanzas', 'warn'], admin: ['Admin', 'ok'] };
      el.innerHTML = `<div class="statgrid">
          <div class="stat ${d.aiEnabled ? '' : 'alert'}"><div class="small muted">Asistente IA</div><div class="v">${d.aiEnabled ? '🤖 Activo' : 'Apagado'}</div><div class="small muted">${d.aiEnabled ? esc(d.aiModel) : 'Pon ANTHROPIC_API_KEY en .env'}</div></div>
          <div class="stat"><div class="small muted">Resueltos por la IA (30 días)</div><div class="v">${st.aiPct}%</div><div class="small muted">${st.resolvedByAi} de ${pl(st.tickets30d, 'solicitud', 'solicitudes')}</div></div>
          <div class="stat"><div class="small muted">Primera respuesta promedio</div><div class="v">${st.avgFirstResponseMin == null ? '—' : st.avgFirstResponseMin < 60 ? `${st.avgFirstResponseMin} min` : `${Math.round(st.avgFirstResponseMin / 60)} h`}</div></div>
          <div class="stat ${st.unassigned ? 'alert' : ''}"><div class="small muted">Abiertas / sin asignar / dinero</div><div class="v">${st.open} / ${st.unassigned} / ${st.money}</div></div>
        </div>
        <a class="btn primary block" href="#/equipo" style="margin:12px 0">🎧 Abrir el centro de soporte</a>
        <div class="row" style="margin:18px 0 8px"><h2 class="grow" style="margin:0">👥 Personal</h2><button class="btn primary sm" id="newstaff">${I.plus}Nueva cuenta</button></div>
        <div class="list">${d.team.map((u) => `<div class="item staff-row">${avatar(u, 'md')}<div class="grow" style="min-width:0">
            <div class="row" style="flex-wrap:wrap;gap:6px"><b>${esc(u.displayName)}</b><span class="pill ${ROLE[u.role][1]}">${ROLE[u.role][0]}</span>
              ${u.suspended ? '<span class="pill bad">Suspendido</span>' : ''}${u.mustChangePassword ? '<span class="pill warn">Clave temporal</span>' : ''}${u.twoFactor ? '<span class="pill ok">2FA</span>' : `<span class="pill bad">${state.config.staffTwoFactor && u.role !== 'admin' ? 'sin 2FA · sin acceso' : 'sin 2FA'}</span>`}</div>
            <div class="small muted">@${esc(u.username)} · ${u.lastLoginAt ? `último acceso ${esc(ago(u.lastLoginAt))}` : 'nunca ha entrado'}${u.createdBy ? ` · creado por @${esc(u.createdBy)}` : ''}</div>
            <div class="small muted">${u.open} abiertos · ${u.resolved30d} resueltos en 30 días${u.avgFirstResponseMin != null ? ` · responde en ~${u.avgFirstResponseMin} min` : ''}</div></div>
          ${u.role !== 'admin' && u.id !== state.me.id ? `<button class="btn ghost sm" data-manage="${u.id}">Gestionar</button>` : ''}</div>`).join('')}</div>
        <h2>➕ Dar acceso a un usuario existente</h2>
        <form class="search" id="tms">${I.search}<input name="q" placeholder="Busca al usuario por su nombre" autocomplete="off"></form><div id="tmr" style="margin-top:8px"></div>
        <h2>🔑 Permisos por rol</h2>
        <div class="perm-table">
          <div class="pt-row head"><span>Permiso</span><span>Soporte</span><span>Finanzas</span><span>Admin</span></div>
          ${[['Atender solicitudes y chat de soporte', 1, 1, 1], ['Ver pedidos y notas internas', 1, 1, 1], ['Reembolsos y liberar pagos retenidos', 0, 1, 1], ['Suspender usuarios y moderar reportes', 0, 0, 1], ['Crear personal, invitaciones y comisiones', 0, 0, 1]]
            .map(([t, a, b, c]) => `<div class="pt-row"><span>${t}</span>${[a, b, c].map((x) => `<span class="${x ? 'ok' : 'no'}">${x ? '✓' : '—'}</span>`).join('')}</div>`).join('')}
        </div>
        <p class="small muted">Las cuentas nuevas entran con una <b>contraseña temporal</b> y deben cambiarla al primer inicio. ${state.config.staffTwoFactor ? 'Soporte y finanzas <b>no ven datos de clientes hasta activar la verificación en dos pasos</b>.' : 'Pídeles activar la verificación en dos pasos.'} <b>Administrador</b> solo se asigna desde el servidor con <span class="mono">npm run admin</span>. Todo queda en la bitácora.</p>`;
      const setRole = async (id, role) => { try { await withSecondFactor((code) => api('POST', `/api/admin/users/${id}/role`, { role, code })); toast('Rol actualizado', 'ok'); reload(); } catch (e) { fail(e); } };
      /** Muestra usuario y contraseña una sola vez, con botón para copiar. */
      const credentials = (title, username, password) => {
        const text = `Remate Live · acceso del equipo\nEntra en: ${location.origin}/#/entrar\nUsuario: ${username}\nContraseña temporal: ${password}\n(Te pedirá cambiarla al entrar)`;
        const c = sheet(`<h3>${title}</h3><p class="small muted" style="margin-top:0">Compártelos por un medio privado. <b>La contraseña no se volverá a mostrar.</b></p>
          <div class="cred"><div><span class="small muted">Usuario</span><b class="mono">${esc(username)}</b></div><div><span class="small muted">Contraseña temporal</span><b class="mono">${esc(password)}</b></div></div>
          <button class="btn primary block" id="ccp">📋 Copiar acceso</button><div style="height:8px"></div><button class="btn ghost block" id="cok">Listo</button>`);
        $('#ccp', c.el).onclick = async () => { try { await navigator.clipboard.writeText(text); toast('📋 Copiado', 'ok'); } catch { toast('No se pudo copiar', 'err'); } };
        $('#cok', c.el).onclick = () => { c.close(); reload(); };
      };
      const pwFields = (name) => `<div class="seg pw-mode" data-for="${name}"><button type="button" class="on" data-pm="auto">Generar temporal</button><button type="button" data-pm="manual">Escribirla</button></div>
        <label class="f" hidden>Contraseña<input class="in" type="text" name="${name}" autocomplete="new-password" minlength="8" placeholder="Mínimo 8 caracteres"></label>`;
      const bindPw = (root) => $$('.pw-mode', root).forEach((sg) => {
        $$('[data-pm]', sg).forEach((b) => { b.onclick = () => {
          $$('[data-pm]', sg).forEach((x) => x.classList.toggle('on', x === b));
          const lab = sg.nextElementSibling; lab.hidden = b.dataset.pm === 'auto';
          const inp = $('input', lab); inp.required = !lab.hidden; if (lab.hidden) inp.value = ''; else inp.focus();
        }; });
      });
      $('#newstaff', el).onclick = () => {
        const s = sheet(`<h3>Nueva cuenta de personal</h3><form class="stack" id="nsf">
          <label class="f">Nombre completo<input class="in" name="displayName" maxlength="40" required placeholder="Ej. Ana López"></label>
          <label class="f">Usuario para entrar<input class="in" name="username" maxlength="24" autocapitalize="none" required placeholder="Ej. ana.soporte" pattern="[A-Za-z0-9_.]{3,24}"></label>
          <div class="role-pick">
            <label><input type="radio" name="role" value="support" checked><span><b>🎧 Soporte</b><small>Atiende solicitudes, chat y notas internas</small></span></label>
            <label><input type="radio" name="role" value="finance"><span><b>💰 Finanzas</b><small>Además reembolsa y libera pagos retenidos</small></span></label>
          </div>
          ${pwFields('password')}
          <button class="btn primary block">Crear cuenta</button></form>`);
        bindPw(s.el);
        const f = $('#nsf', s.el);
        f.displayName.oninput = () => { if (!f.username.dataset.touched) f.username.value = f.displayName.value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '').slice(0, 24); };
        f.username.oninput = () => { f.username.dataset.touched = '1'; };
        f.onsubmit = async (e) => {
          e.preventDefault();
          const body = { displayName: f.displayName.value, username: f.username.value.trim(), role: f.role.value, password: f.password.value || undefined };
          try {
            const r = await withSecondFactor((code) => api('POST', '/api/admin/staff', { ...body, code }));
            s.close();
            credentials('✅ Cuenta creada', r.user.username, r.password);
          } catch (err) { fail(err); }
        };
      };
      $$('[data-manage]', el).forEach((b) => { b.onclick = () => {
        const u = d.team.find((x) => String(x.id) === b.dataset.manage);
        const s = sheet(`<h3>${esc(u.displayName)} <span class="muted small">@${esc(u.username)}</span></h3>
          <form class="stack" id="ednm"><label class="f">Nombre<div class="row"><input class="in grow" name="displayName" maxlength="40" value="${esc(u.displayName)}"><button class="btn ghost sm">Guardar</button></div></label></form>
          <label class="f">Rol<select class="in" id="mrole"><option value="support" ${u.role === 'support' ? 'selected' : ''}>🎧 Soporte</option><option value="finance" ${u.role === 'finance' ? 'selected' : ''}>💰 Finanzas</option></select></label>
          <h3 style="margin:14px 0 6px">🔑 Restablecer contraseña</h3>
          <form class="stack" id="rpw">${pwFields('password')}<p class="small muted" style="margin:0">Se cerrarán sus sesiones y deberá cambiarla al entrar.</p><button class="btn light block">Restablecer contraseña</button></form>
          <div style="height:14px"></div>
          <button class="btn ghost block ${u.suspended ? '' : 'danger-t'}" id="msus">${u.suspended ? '✅ Reactivar cuenta' : '⛔ Suspender cuenta'}</button>
          <div style="height:8px"></div>
          <button class="btn ghost block danger-t" id="mrem">Quitar del equipo (queda como usuario normal)</button>`);
        bindPw(s.el);
        $('#ednm', s.el).onsubmit = async (e) => { e.preventDefault(); try { await api('PATCH', `/api/admin/staff/${u.id}`, { displayName: e.target.displayName.value }); toast('Nombre actualizado', 'ok'); s.close(); reload(); } catch (err) { fail(err); } };
        $('#mrole', s.el).onchange = (e) => { s.close(); setRole(u.id, e.target.value); };
        $('#rpw', s.el).onsubmit = async (e) => {
          e.preventDefault();
          if (!(await confirmSheet(`¿Restablecer la contraseña de @${u.username}?`, 'Se cerrarán todas sus sesiones.', 'Restablecer', 'primary'))) return;
          try {
            const r = await withSecondFactor((code) => api('POST', `/api/admin/staff/${u.id}/password`, { password: e.target.password.value || undefined, code }));
            s.close();
            credentials('🔑 Contraseña restablecida', u.username, r.password);
          } catch (err) { fail(err); }
        };
        $('#msus', s.el).onclick = async () => {
          const on = !u.suspended;
          if (on && !(await confirmSheet(`¿Suspender a @${u.username}?`, 'No podrá entrar hasta que la reactives. Sus casos abiertos quedan asignados.', 'Suspender', 'live'))) return;
          try { await withSecondFactor((code) => api('POST', `/api/admin/users/${u.id}/suspend`, { on, code })); toast(on ? 'Cuenta suspendida' : 'Cuenta reactivada', 'ok'); s.close(); reload(); } catch (err) { fail(err); }
        };
        $('#mrem', s.el).onclick = async () => {
          if (!(await confirmSheet(`¿Quitar a @${u.username} del equipo?`, 'Pierde el acceso al centro de soporte; sus casos abiertos vuelven a la fila.', 'Quitar', 'live'))) return;
          s.close(); setRole(u.id, 'user');
        };
      }; });
      $('#tms', el).onsubmit = async (e) => {
        e.preventDefault();
        const users = (await api('GET', `/api/admin/users?q=${encodeURIComponent(e.target.q.value.trim())}`)).filter((u) => u.role === 'user').slice(0, 8);
        $('#tmr', el).innerHTML = users.length ? `<div class="list">${users.map((u) => `<div class="item">${avatar(u, 'sm')}<b class="grow">@${esc(u.username)}</b><button class="btn ghost sm" data-add="${u.id}" data-r="support">+ Soporte</button><button class="btn ghost sm" data-add="${u.id}" data-r="finance">+ Finanzas</button></div>`).join('')}</div>` : '<p class="small muted">Sin resultados.</p>';
        $$('[data-add]', el).forEach((b) => { b.onclick = () => setRole(b.dataset.add, b.dataset.r); });
      };
    } else if (tab === 'soporte') {
      const list = await api('GET', '/api/admin/tickets');
      const waiting = list.filter((t) => t.status === 'open');
      el.innerHTML = list.length ? `${waiting.length ? `<p class="small muted" style="margin-top:0">${waiting.length} esperando respuesta · ${waiting.filter((t) => t.priority === 'alta').length} urgentes. Las urgentes (pagos, pedidos retenidos o +24 h) van primero.</p>` : ''}
        <div class="list">${list.map((t) => `<a class="item ${t.priority === 'alta' ? 'urgent' : ''}" href="#/soporte/${t.id}"><div class="grow"><div class="t ellipsis">${t.priority === 'alta' ? '<span class="pill bad">Urgente</span> ' : ''}${esc(t.subject)}</div><div class="small muted">#${t.id} · @${esc(t.user.username)} · ${esc(t.categoryLabel)}${t.order ? ` · pedido #${t.order.id}${t.order.hold ? ' (retenido)' : ''}` : ''} · ${t.status === 'open' ? `esperando ${ago(t.updatedAt).replace(/^hace /, '')}` : ago(t.updatedAt)}</div></div><span class="pill ${TICKET_STATUS[t.status][1]}">${TICKET_STATUS[t.status][0]}</span></a>`).join('')}</div>` : empty('Sin solicitudes de soporte', I.help);
    } else if (tab === 'retenidos') {
      const list = await api('GET', '/api/admin/held');
      el.innerHTML = list.length ? `<div class="stack">${list.map((x) => `<div class="order"><div class="top"><div class="grow"><a class="t" href="#/pedido/${x.id}"><b>#${x.id} ${esc(x.title)}</b></a>
          <div class="small muted">@${esc(x.buyer.username)} → @${esc(x.seller.username)} · ${money(x.total)} · ${esc(STATUS[x.status][0])}</div>
          ${x.supportTicket ? `<a class="small" href="#/soporte/${x.supportTicket.id}">Solicitud #${x.supportTicket.id}</a>` : ''}</div></div>
          <div class="actions"><button class="btn ghost sm" data-r="release" data-id="${x.id}">Liberar al vendedor</button><button class="btn live sm" data-r="refund" data-id="${x.id}">Reembolsar</button></div></div>`).join('')}</div>` : empty('No hay pedidos retenidos', I.shield);
      $$('[data-r]', el).forEach((b) => { b.onclick = async () => {
        const refund = b.dataset.r === 'refund';
        if (!(await confirmSheet(refund ? '¿Reembolsar al comprador?' : '¿Liberar al vendedor?', refund ? 'Se cancela el pedido y se devuelve el total.' : 'Se quita la retención; si ya se entregó, se deposita al vendedor.', refund ? 'Reembolsar' : 'Liberar', refund ? 'live' : 'primary'))) return;
        try { await withSecondFactor((code) => api('POST', `/api/admin/orders/${b.dataset.id}/resolve`, { action: b.dataset.r, code })); toast('Listo ✅', 'ok'); reload(); } catch (e) { fail(e); }
      }; });
    } else if (tab === 'usuarios') {
      el.innerHTML = `<form class="search" id="us" style="margin-bottom:12px">${I.search}<input name="q" placeholder="Buscar usuario" autocomplete="off"></form><div id="ul"></div>`;
      const load = async (q = '') => {
        const users = await api('GET', `/api/admin/users?q=${encodeURIComponent(q)}`);
        $('#ul').innerHTML = users.length ? `<div class="list">${users.map((u) => `<div class="item" style="align-items:flex-start">${avatar(u, 'md')}<div class="grow">
            <div class="row"><button class="linkish" data-ud="${u.id}"><b>@${esc(u.username)}</b></button>${u.role === 'admin' ? '<span class="pill acc">admin</span>' : ''}${u.suspended ? '<span class="pill bad">suspendido</span>' : ''}${u.twoFactor ? '<span class="pill ok">2FA</span>' : ''}</div>
            <div class="small muted">${pl(u.sales, 'venta', 'ventas')} · ${pl(u.purchases, 'compra', 'compras')} · ${pl(u.strikes, 'falta', 'faltas')} · ${u.stripe.transfersActive ? 'Stripe activo' : u.stripe.connected ? 'Stripe pendiente' : 'sin Stripe'}${u.bank ? ` · ${esc(u.bank)}` : ''} · desde ${esc(new Date(u.createdAt).toLocaleDateString('es-MX'))}</div>
            <div class="actions" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
              ${u.strikes ? `<button class="btn ghost sm" data-strikes="${u.id}">Quitar faltas</button>` : ''}
              ${u.role !== 'admin' ? `<button class="btn ${u.suspended ? 'ghost' : 'live'} sm" data-sus="${u.id}" data-on="${u.suspended ? 0 : 1}">${u.suspended ? 'Reactivar' : 'Suspender'}</button>` : ''}
            </div></div></div>`).join('')}</div>` : empty('Sin resultados', I.search);
        $$('[data-strikes]').forEach((b) => { b.onclick = async () => { try { await api('POST', `/api/admin/users/${b.dataset.strikes}/strikes/reset`); load(q); } catch (e) { fail(e); } }; });
        $$('[data-ud]').forEach((b) => { b.onclick = () => userDetailSheet(b.dataset.ud, () => load(q)); });
        bindSuspend(() => load(q));
      };
      $('#us').onsubmit = (e) => { e.preventDefault(); load(e.target.q.value.trim()); };
      load();
    } else if (tab === 'sistema') {
      // Salud del servidor en vivo: se refresca cada 5 s mientras la pestaña está abierta.
      const mb = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`);
      const dur = (ms) => { const h = Math.floor(ms / 3600000); const d = Math.floor(h / 24); return d ? `${d} d ${h % 24} h` : h ? `${h} h ${Math.floor((ms % 3600000) / 60000)} min` : ms < 60000 ? 'menos de 1 min' : `${Math.floor(ms / 60000)} min`; };
      const HEALTH = { ok: ['ok', '🟢 Todo bien', 'El servidor responde rápido.'], warn: ['warn', '🟡 Algo cargado', 'Responde, pero con algo de retraso. Revisa si hay muchos lives a la vez.'], bad: ['bad', '🔴 Saturado', 'El servidor tarda en responder. Cierra programas pesados en la PC o reinícialo.'] };
      const paint = async () => {
        if (!document.body.contains(el)) return false;
        let d;
        try { d = await api('GET', '/api/admin/system'); } catch (e) { el.innerHTML = empty(e.message, I.shield); return false; }
        const [cls, title, hint] = HEALTH[d.health] || HEALTH.ok;
        const backupAge = d.db.lastBackup ? Date.now() - d.db.lastBackup : null;
        el.innerHTML = `<div class="sys-health ${cls}"><b>${title}</b><span class="small">${hint}</span></div>
          <div class="sys-grid">
            <div class="stat"><div class="small muted">Conectados ahora</div><div class="v">${d.realtime.users}</div><div class="small muted">${pl(d.realtime.connections, 'conexión', 'conexiones')}</div></div>
            <div class="stat"><div class="small muted">Lives con público</div><div class="v">${d.realtime.rooms.length}</div><div class="small muted">${d.realtime.rooms.reduce((t, r) => t + r.viewers, 0)} espectadores</div></div>
            <div class="stat"><div class="small muted">Retardo (p99)</div><div class="v">${d.loop.p99.toFixed(0)} ms</div><div class="small muted">mediana ${d.loop.p50.toFixed(0)} ms</div></div>
            <div class="stat"><div class="small muted">Memoria</div><div class="v">${mb(d.memory.rss)}</div><div class="small muted">heap ${mb(d.memory.heapUsed)}</div></div>
            <div class="stat"><div class="small muted">Encendido hace</div><div class="v">${dur(d.uptime)}</div><div class="small muted">${pl(d.requests, 'petición', 'peticiones')}</div></div>
            <div class="stat ${d.errors5xx ? 'warn' : ''}"><div class="small muted">Errores internos</div><div class="v">${d.errors5xx}</div><div class="small muted">desde que encendió</div></div>
          </div>
          ${d.realtime.rooms.length ? `<h3 class="sys-h">En vivo ahora</h3><div class="list">${d.realtime.rooms.slice(0, 10).map((r) => `<a class="item" href="#/show/${r.showId}"><span class="live-dot"></span><span class="grow">Show #${r.showId}</span><b>${pl(r.viewers, 'espectador', 'espectadores')}</b></a>`).join('')}</div>` : ''}
          <h3 class="sys-h">Relevo de video (TURN)</h3>
          ${d.turn ? `<div class="list"><div class="item"><span class="grow">Estado</span><b>${d.turn.builtIn ? '🟢 Activo' : d.turn.external ? '🔗 Servidor externo' : '🔴 No arrancó'}</b></div>
            <div class="item"><span class="grow">Dirección pública</span><b class="small" style="word-break:break-all">${esc(d.turn.urls.join(', '))}</b></div>
            ${d.turn.builtIn ? `<div class="item"><span class="grow">Usándolo ahora</span><b>${pl(d.turn.users, 'persona', 'personas')}</b></div>
            <div class="item"><span class="grow">Video reenviado</span><b>${mb(d.turn.relayedBytes)}</b></div>
            ${d.turn.authFailures ? `<div class="item"><span class="grow">Credenciales rechazadas</span><b>${d.turn.authFailures}</b></div>` : ''}` : ''}</div>`
    : '<p class="small muted">Sin configurar: quien tenga una red muy restrictiva puede no ver el video. En la PC ejecuta <b>scripts\\setup-turn.ps1</b>.</p>'}
          <h3 class="sys-h">Base de datos</h3>
          <div class="list"><div class="item"><span class="grow">Tamaño</span><b>${mb(d.db.size)}</b></div>
            <div class="item"><span class="grow">Último respaldo</span><b class="${backupAge == null || backupAge > 26 * 3600000 ? 'bad-t' : ''}">${d.db.backupsEnabled ? (backupAge == null ? 'Ninguno aún' : `hace ${dur(backupAge)}`) : 'Desactivados'}</b></div>
            <div class="item"><span class="grow">Respaldos guardados</span><b>${d.db.backups} (se conservan 14 días)</b></div></div>
          <h3 class="sys-h">Errores recientes</h3>
          ${d.recentErrors.length ? `<div class="list">${d.recentErrors.map((x) => `<div class="item" style="align-items:flex-start"><div class="grow" style="min-width:0"><div class="small"><b>${esc(x.where)}</b> · ${esc(ago(x.at))}</div><div class="small muted" style="word-break:break-word">${esc(x.message)}</div></div></div>`).join('')}</div>` : '<p class="small muted">Sin errores internos. 🎉</p>'}
          <p class="small muted" style="margin-top:14px">Versión ${esc(d.version || 'local')} · Node ${esc(d.node)} · se actualiza cada 5 s</p>`;
        return true;
      };
      if (await paint()) {
        const t = setInterval(async () => { if (!(await paint())) clearInterval(t); }, 5000);
        window.addEventListener('hashchange', () => clearInterval(t), { once: true });
      }
    } else if (tab === 'reportes') {
      const reports = await api('GET', '/api/admin/reports');
      el.innerHTML = reports.length ? `<div class="list">${reports.map((r) => `<div class="item" style="align-items:flex-start"><div class="grow">
          <div class="row"><span class="pill ${r.status === 'open' ? 'warn' : ''}">${r.status === 'open' ? 'Abierto' : 'Resuelto'}</span><span class="small muted">${esc(r.type)} · por @${esc(r.reporter)} · ${ago(r.createdAt)}</span></div>
          ${r.target ? `<a href="${esc(r.target.link)}"><b>${esc(r.target.label)}</b></a>` : '<i class="muted">Eliminado</i>'}
          <div class="small">${esc(r.reason)}</div>
          <div class="actions" style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
            ${r.status === 'open' ? `<button class="btn ghost sm" data-res="${r.id}">Marcar resuelto</button>` : ''}
            ${r.target ? `<button class="btn ${r.target.suspended ? 'ghost' : 'live'} sm" data-sus="${r.target.userId}" data-on="${r.target.suspended ? 0 : 1}">${r.target.suspended ? 'Reactivar cuenta' : 'Suspender cuenta'}</button>` : ''}
          </div></div></div>`).join('')}</div>` : empty('Sin reportes', I.flag);
      $$('[data-res]').forEach((b) => { b.onclick = async () => { try { await api('POST', `/api/admin/reports/${b.dataset.res}/resolve`); reload(); } catch (e) { fail(e); } }; });
      bindSuspend(reload);
    } else {
      const auditLog = await api('GET', '/api/admin/audit?limit=150');
      el.innerHTML = `<div class="list">${auditLog.map((a) => `<div class="item small"><div class="grow"><b>${esc(a.action)}</b> ${a.username ? `@${esc(a.username)}` : ''}<div class="muted ellipsis">${esc(a.detail)}${a.ip ? ` · ${esc(a.ip)}` : ''}</div></div><span class="muted">${ago(a.createdAt)}</span></div>`).join('')}</div>`;
    }
  }

  function broadcastSheet() {
    const s = sheet(`<h3>📣 Aviso a los usuarios</h3><form class="stack" id="bf">
      <div class="seg" id="aud"><button type="button" data-a="all" class="on">Todos</button><button type="button" data-a="sellers">Vendedores</button><button type="button" data-a="buyers">Compradores</button></div>
      <label class="f">Mensaje<textarea class="in" name="body" maxlength="220" required placeholder="Ej.: 🔥 Este sábado a las 8 pm: maratón de subastas Pokémon con sorteos"></textarea></label>
      <label class="f">Al tocarlo, abrir (opcional)<input class="in" name="link" maxlength="120" placeholder="#/explorar"></label>
      <p class="small muted">Llega como notificación a cada usuario. Máximo 5 avisos por día para no saturar.</p>
      <button class="btn primary block">Enviar aviso</button></form>`);
    let audience = 'all';
    $$('#aud button', s.el).forEach((b) => { b.onclick = () => { audience = b.dataset.a; $$('#aud button', s.el).forEach((x) => x.classList.toggle('on', x === b)); }; });
    $('#bf', s.el).onsubmit = async (e) => {
      e.preventDefault();
      try {
        const r = await withSecondFactor((code) => api('POST', '/api/admin/broadcast', { body: e.target.body.value, link: e.target.link.value.trim(), audience, code }));
        s.close();
        toast(`📣 Aviso enviado a ${r.sent} usuario${r.sent === 1 ? '' : 's'}`, 'ok');
      } catch (err) { fail(err); }
    };
  }

  async function userDetailSheet(id, after) {
    const u = await api('GET', `/api/admin/users/${id}`);
    const st = u.stats;
    const s = sheet(`<div class="ud-head">${avatar(u, 'lg')}<div class="grow"><h3 style="margin:0">@${esc(u.username)}</h3>
        <div class="small muted">${esc(u.displayName)} · desde ${esc(new Date(u.createdAt).toLocaleDateString('es-MX'))}</div>
        <div class="row" style="gap:4px;flex-wrap:wrap;margin-top:6px">${u.role === 'admin' ? '<span class="pill acc">admin</span>' : ''}${u.suspended ? '<span class="pill bad">suspendido</span>' : ''}${u.locked ? '<span class="pill bad">bloqueado</span>' : ''}${u.twoFactor ? '<span class="pill ok">2FA</span>' : '<span class="pill">sin 2FA</span>'}${u.card ? cardChip(u.card) : '<span class="pill">sin tarjeta</span>'}${u.strikes ? `<span class="pill warn">${u.strikes} falta${u.strikes === 1 ? '' : 's'}</span>` : ''}</div></div></div>
      <div class="statgrid ud-stats">
        <div class="stat"><div class="small muted">Compras</div><div class="v">${st.purchases}</div><div class="small muted">${money(st.spent)}</div></div>
        <div class="stat"><div class="small muted">Ventas</div><div class="v">${st.sales}</div><div class="small muted">${money(st.sold)}</div></div>
        <div class="stat ${st.unpaid ? 'alert' : ''}"><div class="small muted">Sin pagar</div><div class="v">${st.unpaid}</div></div>
        <div class="stat ${st.reportsAgainst ? 'alert' : ''}"><div class="small muted">Reportes en contra</div><div class="v">${st.reportsAgainst}</div></div>
      </div>
      <div class="small muted" style="margin:10px 0">${pl(st.followers, 'seguidor', 'seguidores')} · ${st.sessions} sesiones activas · ${st.refunds} reembolsos · Stripe: ${u.stripe.transfersActive ? 'activo' : u.stripe.connected ? 'pendiente' : 'no conectado'}${u.bank ? ` · ${esc(u.bank)}` : ''}</div>
      <div class="btns" style="flex-wrap:wrap">
        <a class="btn ghost sm" href="#/u/${esc(u.username)}">Ver perfil</a><a class="btn ghost sm" href="#/mensajes/${u.id}">Mensaje</a>
        ${st.sessions ? '<button class="btn ghost sm" id="ud-lo">🔐 Cerrar sus sesiones</button>' : ''}
        ${u.locked ? '<button class="btn ghost sm" id="ud-un">🔓 Desbloquear</button>' : ''}
        ${u.strikes ? '<button class="btn ghost sm" id="ud-st">Quitar faltas</button>' : ''}
        ${u.role !== 'admin' ? `<button class="btn ${u.suspended ? 'ghost' : 'live'} sm" data-sus="${u.id}" data-on="${u.suspended ? 0 : 1}">${u.suspended ? 'Reactivar' : 'Suspender'}</button>` : ''}
      </div>
      ${u.ips.length ? `<h4>Últimas IPs</h4><div class="list">${u.ips.map((x) => `<div class="item small"><b class="mono grow">${esc(x.ip)}</b><span class="muted">${x.count}× · ${ago(x.last)}</span></div>`).join('')}</div>` : ''}
      <h4>Pedidos recientes</h4>
      ${u.orders.length ? `<div class="list">${u.orders.map((x) => `<a class="item small" href="#/pedido/${x.id}"><div class="grow ellipsis"><b>#${x.id}</b> ${esc(x.title)} <span class="muted">· ${x.buyer.id === u.id ? 'compra' : 'venta'}</span></div><span class="pill ${STATUS[x.status][1]}">${STATUS[x.status][0]}</span></a>`).join('')}</div>` : '<p class="small muted">Sin pedidos.</p>'}
      <h4>Actividad</h4>
      <div class="list">${u.activity.map((a) => `<div class="item small"><div class="grow"><b>${esc(a.action)}</b><div class="muted ellipsis">${esc(a.detail || '')}${a.ip ? ` · ${esc(a.ip)}` : ''}</div></div><span class="muted">${ago(a.createdAt)}</span></div>`).join('') || '<p class="small muted">Sin actividad.</p>'}</div>`);
    const again = () => { s.close(); userDetailSheet(id, after); if (after) after(); };
    const act = async (fn, msg) => { try { await fn(); toast(msg, 'ok'); again(); } catch (e) { fail(e); } };
    const lo = $('#ud-lo', s.el);
    if (lo) lo.onclick = () => act(() => api('POST', `/api/admin/users/${u.id}/logout`), 'Sesiones cerradas 🔐');
    const un = $('#ud-un', s.el);
    if (un) un.onclick = () => act(() => api('POST', `/api/admin/users/${u.id}/unlock`), 'Cuenta desbloqueada 🔓');
    const sk = $('#ud-st', s.el);
    if (sk) sk.onclick = () => act(() => api('POST', `/api/admin/users/${u.id}/strikes/reset`), 'Faltas eliminadas');
    bindSuspend(again);
  }

  function bindSuspend(after) {
    $$('[data-sus]').forEach((b) => { b.onclick = async () => {
      const on = b.dataset.on === '1';
      if (on && !(await confirmSheet('¿Suspender cuenta?', 'Se cerrarán sus sesiones y sus transmisiones en vivo.', 'Suspender', 'live'))) return;
      try { await withSecondFactor((code) => api('POST', `/api/admin/users/${b.dataset.sus}/suspend`, { on, code })); toast(on ? 'Cuenta suspendida' : 'Cuenta reactivada', 'ok'); after(); } catch (e) { fail(e); }
    }; });
  }

  // ───────────────────────── Router ─────────────────────────
  const ROUTES = [
    [/^\/$/, pageHome, 'home'],
    [/^\/explorar$/, pageExplore, 'explore'],
    [/^\/c\/(.+)$/, pageCategory, 'explore'],
    [/^\/buscar$/, pageSearch, 'explore'],
    [/^\/show\/(\d+)$/, pageShow, ''],
    [/^\/p\/(\d+)$/, pageListing, ''],
    [/^\/u\/([^/]+)$/, pageProfile, ''],
    [/^\/pedidos$/, pageOrders, 'orders'],
    [/^\/pujas$/, pageMyBids, 'orders'],
    [/^\/pedido\/(\d+)$/, pageOrder, 'orders'],
    [/^\/ayuda$/, pageHelp, 'account'],
    [/^\/favoritos$/, pageFavorites, 'account'],
    [/^\/ofertas$/, pageOffers, 'shop'],
    [/^\/equipo$/, pageStaff, 'account'],
    [/^\/soporte\/(\d+)$/, pageTicket, 'account'],
    [/^\/tienda$/, pageShop, 'shop'],
    [/^\/tienda\/ventas$/, pageSales, 'shop'],
    [/^\/tienda\/listados$/, pageMyListings, 'shop'],
    [/^\/tienda\/publicar(?:\/(\d+))?$/, pageListingForm, 'shop'],
    [/^\/tienda\/evento(?:\/(\d+))?$/, pageShowForm, 'shop'],
    [/^\/tienda\/ganancias$/, pageEarnings, 'shop'],
    [/^\/tienda\/estadisticas$/, pageStats, 'shop'],
    [/^\/notificaciones$/, pageNotifications, ''],
    [/^\/mensajes$/, pageInbox, ''],
    [/^\/mensajes\/(\d+)$/, pageThread, ''],
    [/^\/entrar$/, pageAuth, 'account'],
    [/^\/vender$/, pageSell, 'shop'],
    [/^\/vender\/alta$/, pageSellerSignup, 'shop'],
    [/^\/cuenta$/, pageAccount, 'account'],
    [/^\/admin$/, pageAdmin, 'account'],
    [/^\/legal\/(terminos|privacidad)$/, pageLegal, 'account'],
  ];
  let cleanup = null;
  let navId = 0;
  // Al tocar una tarjeta, su foto "vuela" a la página del artículo (View Transitions API).
  let morphNext = false;
  document.addEventListener('click', (e) => {
    const card = e.target.closest('a.pcard[href^="#/p/"]');
    if (!card || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const img = card.querySelector('.img');
    if (!img) return;
    $$('[style*="view-transition-name"]').forEach((x) => { x.style.viewTransitionName = ''; });
    img.style.viewTransitionName = 'hero-img';
    morphNext = true;
  }, true);
  async function router() {
    if (morphNext && document.startViewTransition) {
      morphNext = false;
      let run;
      // La página nueva se arma dentro de la transición; si tarda más de 1.5 s, se anima igual.
      const vt = document.startViewTransition(() => { run = routerInner(true); return Promise.race([run, new Promise((r) => setTimeout(r, 1500))]); });
      vt.finished.catch(() => {}).finally(() => { const g = $('.gallery', view); if (g) g.style.viewTransitionName = ''; });
      vt.ready.catch(() => {});
      await vt.updateCallbackDone.catch(() => {});
      if (run) await run;
      return;
    }
    return routerInner(false);
  }
  /**
   * Cada pantalla con su título (pestaña del navegador, historial y lectores de pantalla) y un
   * encabezado principal: si la página no trae <h1> visible, se agrega uno oculto a la vista.
   */
  const VIEW_NAMES = { '/': 'En vivo', '/explorar': 'Explorar', '/buscar': 'Resultados de búsqueda' };
  function nameView(path) {
    let h = $('h1', view);
    if (!h) {
      const name = VIEW_NAMES[path] || (/^\/c\//.test(path) ? `Categoría ${decodeURIComponent(path.slice(3))}` : '');
      if (name) { view.insertAdjacentHTML('afterbegin', `<h1 class="sr-only">${esc(name)}</h1>`); h = $('h1', view); }
    }
    const t = h ? h.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
    document.title = t && t !== 'Remate Live' ? `${t} · Remate Live` : 'Remate Live';
  }
  async function routerInner(morph) {
    const id = ++navId;
    if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
    closeSheets();
    document.body.classList.remove('immersive');
    const raw = (location.hash || '#/').slice(1);
    const [path, qs] = raw.split('?');
    const match = ROUTES.find(([re]) => re.test(path));
    let [re, page, tab] = match || ROUTES[0];
    const m = re.exec(match ? path : '/');
    if (state.me && state.me.mustChangePassword) { page = pageForcePassword; tab = 'account'; }
    else if (state.me && !state.me.isSeller && /^\/tienda/.test(path)) { history.replaceState(null, '', '#/vender'); page = pageSell; tab = 'shop'; }
    $$('#tabbar a').forEach((a) => { const on = a.dataset.tab === tab; if (on && !a.classList.contains('active')) { a.classList.remove('bounce'); void a.offsetWidth; a.classList.add('bounce'); } a.classList.toggle('active', on); });
    if (!morph) view.innerHTML = routeSkeleton(path);
    window.scrollTo(0, 0);
    updateBadges();
    try {
      const params = m.slice(1).map((x) => (x === undefined ? undefined : decodeURIComponent(x)));
      const c = await page({ params, query: new URLSearchParams(qs || '') });
      if (id !== navId) { if (typeof c === 'function') c(); return; }
      if (morph) { const g = $('.gallery', view); if (g) g.style.viewTransitionName = 'hero-img'; } else { view.classList.remove('page-in'); void view.offsetWidth; view.classList.add('page-in'); }
      const st = $('.stage', view); if (st) st.classList.add('stage-in');
      cleanup = typeof c === 'function' ? c : null;
      nameView(path);
    } catch (e) {
      if (id !== navId) return;
      console.error(e);
      view.innerHTML = `${pageHead('Ups')}<div class="section">${empty(e.message || 'Algo salió mal')}<a class="btn primary block" href="#/">Ir al inicio</a></div>`;
      bindBack();
    }
  }

  // ───────────── Modo app: instalar y pantalla completa ─────────────
  // Instalada (Agregar a pantalla de inicio) se abre como app, sin barras del navegador. Sin instalar,
  // la pantalla completa del navegador oculta la barra de direcciones (Android y computadora; en iPhone
  // solo se puede instalando).
  const appMode = (() => {
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    const inApp = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|musical_ly|TikTok|Snapchat|Line\//i.test(ua);
    const mobile = ios || android || (window.matchMedia && matchMedia('(pointer: coarse)').matches);
    const mq = (m) => !!(window.matchMedia && matchMedia(`(display-mode: ${m})`).matches);
    // (display-mode: fullscreen) no cuenta: también se cumple con la pantalla completa del navegador.
    const standalone = () => mq('standalone') || mq('minimal-ui') || navigator.standalone === true;
    const de = document.documentElement;
    const fsSupported = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(de.requestFullscreen || de.webkitRequestFullscreen);
    const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
    const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* modo privado */ } return null; };
    const prefFs = () => store('rl-fs') === '1';
    let deferred = null; // evento beforeinstallprompt (Chrome/Edge/Samsung)
    const watchers = new Set();
    const emit = () => { syncClasses(); watchers.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); };
    function syncClasses() { de.classList.toggle('standalone', standalone()); de.classList.toggle('fs', !!fsEl()); }

    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; emit(); });
    window.addEventListener('appinstalled', () => { deferred = null; store('rl-install-later', String(Date.now() + 365 * 864e5)); toast('📲 ¡Listo! Abre Remate Live desde el ícono de tu pantalla de inicio', 'ok', 6000); emit(); });
    ['fullscreenchange', 'webkitfullscreenchange'].forEach((ev) => document.addEventListener(ev, emit));
    try { matchMedia('(display-mode: standalone)').addEventListener('change', emit); } catch { /* navegador viejo */ }
    syncClasses();

    async function enterFs() {
      if (fsEl()) return true;
      if (!fsSupported) return false;
      try {
        if (de.requestFullscreen) await de.requestFullscreen({ navigationUI: 'hide' });
        else de.webkitRequestFullscreen();
        return true;
      } catch { return false; }
    }
    async function exitFs() {
      try { if (document.exitFullscreen) await document.exitFullscreen(); else if (document.webkitExitFullscreen) document.webkitExitFullscreen(); } catch { /* ya salió */ }
    }
    async function toggleFs() {
      if (fsEl()) { await exitFs(); return false; }
      const ok = await enterFs();
      if (!ok) installSheet();
      return ok;
    }
    function setPref(on) {
      store('rl-fs', on ? '1' : null);
      if (on) enterFs(); else exitFs();
      emit();
    }
    // Con la preferencia activa se vuelve a pantalla completa en el siguiente toque (el navegador solo
    // permite entrar tras un toque, y el botón "atrás" de Android la quita).
    document.addEventListener('click', (e) => {
      if (!prefFs() || fsEl() || !fsSupported) return;
      if (e.target && e.target.closest && e.target.closest('[data-nofs], input[type=file]')) return;
      enterFs();
    }, true);

    function installSheet() {
      const route = (location.hash || '#/').slice(1);
      let body;
      if (inApp) {
        const path = `/?ir=${encodeURIComponent(route)}`;
        const chrome = `intent://${location.host}${path}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(location.origin + path)};end`;
        body = `<p class="muted">Estás dentro de ${/Instagram/i.test(ua) ? 'Instagram' : 'Facebook'}: ahí no se puede instalar ni usar pantalla completa. Ábrela en tu navegador:</p>
          ${android ? `<a class="btn primary block" href="${esc(chrome)}">Abrir en Chrome</a>` : `<ol class="steps"><li>Toca <b>•••</b> (arriba a la derecha).</li><li>Elige <b>Abrir en el navegador</b> (o «Abrir en Safari»).</li><li>Ya en Safari: <b>Compartir</b> → <b>Agregar a pantalla de inicio</b>.</li></ol>`}
          <button class="btn ghost block" id="cp-link" style="margin-top:8px">Copiar enlace</button>`;
      } else if (ios) {
        body = `<p class="muted">En iPhone se instala desde el navegador y queda como cualquier app: pantalla completa, sin barras y con avisos.</p>
          <ol class="steps"><li>Toca <b>Compartir</b> <span class="kbd">⬆︎</span> (abajo en Safari, o junto a la dirección en Chrome).</li><li>Desliza y elige <b>Agregar a pantalla de inicio</b>.</li><li>Toca <b>Agregar</b> y abre <b>Remate</b> desde su ícono.</li></ol>`;
      } else if (android) {
        body = `<p class="muted">Queda como cualquier app: pantalla completa, sin barras del navegador y con avisos.</p>
          <ol class="steps"><li>Abre el menú <b>⋮</b> del navegador.</li><li>Elige <b>Instalar app</b> o <b>Agregar a pantalla de inicio</b>.</li><li>Abre <b>Remate</b> desde su ícono.</li></ol>`;
      } else {
        body = `<p class="muted">En Chrome o Edge toca el ícono de instalar (una pantalla con flecha) en la barra de direcciones, o el menú <b>⋮</b> → <b>Instalar Remate Live</b>.</p>`;
      }
      const s = sheet(`<div class="install-head"><img src="/img/app/icon-192.png" alt="" width="56" height="56"><div><h3 style="margin:0">Instalar Remate Live</h3><span class="small muted">Gratis · ocupa menos de 1 MB</span></div></div>${body}`);
      const cp = $('#cp-link', s.el);
      if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(location.href); toast('Enlace copiado: pégalo en tu navegador', 'ok'); } catch { toast(location.href, '', 6000); } };
    }
    async function install() {
      if (!deferred) return installSheet();
      const d = deferred; deferred = null;
      try { await d.prompt(); const c = await d.userChoice; if (c && c.outcome !== 'accepted') store('rl-install-later', String(Date.now() + 7 * 864e5)); } catch { installSheet(); }
      emit();
    }
    const canInstall = () => !standalone() && (!!deferred || ios || android || inApp);

    /** Tarjeta "Usa Remate Live como app" en el inicio (se puede ocultar 7 días). */
    let homeSlot = null;
    function homeCard(slot) {
      homeSlot = slot;
      if (!slot || !slot.isConnected) return;
      const later = Number(store('rl-install-later') || 0);
      if (!mobile || !canInstall() || Date.now() < later) { slot.innerHTML = ''; return; }
      slot.innerHTML = `<div class="install-card"><img src="/img/app/icon-192.png" alt="" width="44" height="44"><div class="grow"><b>Instala la app</b><span class="small muted block">Pantalla completa, sin barras del navegador y con avisos</span></div>
        <button class="btn primary sm" id="ic-go">${inApp ? 'Abrir' : 'Instalar'}</button><button class="icon-btn sm" id="ic-x" aria-label="Ahora no">${I.close}</button></div>`;
      $('#ic-go', slot).onclick = install;
      $('#ic-x', slot).onclick = () => { store('rl-install-later', String(Date.now() + 7 * 864e5)); slot.innerHTML = ''; };
    }
    watchers.add(() => { if (homeSlot && homeSlot.isConnected) homeCard(homeSlot); });

    /** Sección "Aplicación" en Cuenta. */
    let accSlot = null;
    function accountSection(el) {
      accSlot = el;
      if (!el || !el.isConnected) return;
      const inst = standalone();
      el.innerHTML = `${inst ? `<div class="item">📲<span class="grow"><b>App instalada</b><span class="small muted block">Estás usando Remate Live como app</span></span><span class="pill ok">Lista</span></div>`
        : `<button class="item btn-item" id="app-inst" data-nofs>📲<span class="grow"><b>Instalar Remate Live</b><span class="small muted block">Se abre como app: sin barras del navegador${ios ? '' : ' y en pantalla completa'}</span></span><span class="pill warn">Instalar</span></button>`}
        ${fsSupported ? `<label class="item sw-item" data-nofs>${I.expand}<span class="grow"><b>Pantalla completa</b><span class="small muted block">Oculta la barra de direcciones y la del sistema. Se vuelve a activar al tocar la pantalla.</span></span><input type="checkbox" id="app-fs" ${prefFs() ? 'checked' : ''} aria-label="Pantalla completa"></label>` : ''}`;
      const b = $('#app-inst', el); if (b) b.onclick = install;
      const c = $('#app-fs', el); if (c) c.onchange = () => setPref(c.checked);
    }
    watchers.add(() => { if (accSlot && accSlot.isConnected) accountSection(accSlot); });

    /** Botón de pantalla completa en el show en vivo. */
    function stageButton(btn) {
      if (!btn) return;
      const paint = () => { const on = !!fsEl(); btn.innerHTML = on ? I.shrink : I.expand; btn.setAttribute('aria-label', on ? 'Salir de pantalla completa' : 'Pantalla completa'); };
      paint();
      btn.onclick = async () => {
        const on = await toggleFs();
        // Quien sale a propósito desde el show también apaga la preferencia (si no, volvería al tocar).
        if (!on && prefFs()) { store('rl-fs', null); emit(); }
      };
      watchers.add(paint);
      if (mobile && !standalone() && !fsEl() && !store('rl-fs-tip')) {
        store('rl-fs-tip', '1');
        setTimeout(() => { if (btn.isConnected && !fsEl()) { btn.classList.add('pulse'); toast(fsSupported ? 'Tip: toca ⛶ arriba para ver el show en pantalla completa' : 'Tip: instala la app para verlo en pantalla completa', '', 4500); } }, 2500);
      }
      return () => watchers.delete(paint);
    }

    // Enlace "Abrir en Chrome" desde Facebook/Instagram: la ruta viaja en ?ir= (el # lo usa el intent).
    try {
      const ir = new URLSearchParams(location.search).get('ir');
      if (ir && /^\/[\w\-/?=&%.]*$/.test(ir) && !ir.startsWith('//')) history.replaceState(null, '', `/#${ir}`);
      else if (ir !== null) history.replaceState(null, '', `/${location.hash}`);
    } catch { /* sin history */ }

    return { ios, android, inApp, mobile, standalone, fsSupported, fsEl, enterFs, exitFs, toggleFs, setPref, prefFs, install, installSheet, canInstall, homeCard, accountSection, stageButton };
  })();
  window.__rlApp = appMode;

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || location.protocol !== 'https:') return;
    navigator.serviceWorker.register('/sw.js').catch(() => { /* opcional */ });
  }

  // ───────────────────────── Captcha anti-bots ─────────────────────────
  const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  // SHA-256 en JS puro, solo si el navegador no ofrece Web Crypto (páginas sin HTTPS).
  function sha256Hex(msg) {
    const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    const bytes = new TextEncoder().encode(msg);
    const l = bytes.length;
    const words = new Array(((l + 9 + 63) >> 6) << 4).fill(0);
    for (let i = 0; i < l; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
    words[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
    words[words.length - 1] = l * 8;
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    const W = new Array(64);
    for (let j = 0; j < words.length; j += 16) {
      for (let i = 0; i < 64; i++) {
        W[i] = i < 16 ? words[j + i] : (((r(W[i - 2], 17) ^ r(W[i - 2], 19) ^ (W[i - 2] >>> 10)) + W[i - 7] + (r(W[i - 15], 7) ^ r(W[i - 15], 18) ^ (W[i - 15] >>> 3)) + W[i - 16]) | 0);
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
    }
    return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
  }
  async function solveCaptcha(c, onProgress) {
    const enc = new TextEncoder();
    const subtle = window.crypto && window.crypto.subtle;
    const B = 400;
    for (let start = 0; start <= c.max; start += B) {
      const end = Math.min(start + B, c.max + 1);
      if (subtle) {
        const nums = [];
        for (let n = start; n < end; n++) nums.push(n);
        const hs = await Promise.all(nums.map((n) => subtle.digest('SHA-256', enc.encode(c.salt + n))));
        for (let i = 0; i < hs.length; i++) if (toHex(hs[i]) === c.challenge) return nums[i];
      } else {
        for (let n = start; n < end; n++) if (sha256Hex(c.salt + n) === c.challenge) return n;
        await new Promise((r) => setTimeout(r));
      }
      if (onProgress) onProgress(end / c.max);
    }
    return -1;
  }
  /** Casilla "No soy un robot". get() resuelve (si hace falta) y devuelve la solución para enviar. */
  function captchaBox() {
    const el = document.createElement('div');
    el.className = 'captcha';
    el.innerHTML = `<button type="button" class="cap-box" aria-label="No soy un robot"><svg class="cap-ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15"/></svg>
      <svg class="cap-tick" viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg></button>
      <div class="grow"><div class="cap-t">No soy un robot</div><div class="cap-s">Verificación privada · sin rastreo</div></div><span class="cap-logo" aria-hidden="true">🛡️</span>`;
    let sol = null;
    let busy = null;
    const st = (t) => { $('.cap-s', el).textContent = t; };
    async function run() {
      el.classList.remove('done', 'err');
      el.classList.add('working');
      st('Verificando…');
      const t0 = Date.now();
      try {
        const c = await api('GET', '/api/captcha');
        if (c.off) { sol = 'off'; } else {
          const ring = $('.cap-ring circle', el);
          const number = await solveCaptcha(c, (p) => { ring.style.strokeDashoffset = String(94 - 94 * Math.min(1, p * 1.6)); });
          if (number < 0) throw new Error('No se pudo verificar');
          sol = { algorithm: c.algorithm, challenge: c.challenge, salt: c.salt, max: c.max, signature: c.signature, number };
        }
        await new Promise((r) => setTimeout(r, Math.max(0, 700 - (Date.now() - t0)))); // que se alcance a ver
        el.classList.remove('working');
        el.classList.add('done');
        st('¡Listo! Verificado');
        if (navigator.vibrate) navigator.vibrate(15);
      } catch (e) {
        el.classList.remove('working');
        el.classList.add('err');
        st('No se pudo verificar. Toca para reintentar.');
        throw e;
      }
    }
    $('.cap-box', el).onclick = () => { if (!sol && !busy) busy = run().catch(() => {}).finally(() => { busy = null; }); };
    return {
      el,
      async get() {
        if (!sol) { busy = busy || run().finally(() => { busy = null; }); await busy; }
        return sol === 'off' ? undefined : sol;
      },
      reset() { sol = null; el.classList.remove('done', 'working', 'err'); st('Verificación privada · sin rastreo'); const c = $('.cap-ring circle', el); if (c) c.style.strokeDashoffset = ''; },
    };
  }

  /** Guía de bienvenida (solo la primera vez, sin cuenta): 3 pasos para entender la app. */
  function welcomeTour() {
    try { if (localStorage.getItem('rl-welcome')) return; } catch { return; }
    if (state.me || !['', '#/', '#/explorar'].includes(location.hash)) return;
    const steps = [
      ['🔴', 'Subastas en vivo', 'Entra a una transmisión, mira el artículo en cámara y chatea con el vendedor en tiempo real.'],
      ['🔨', 'Puja en segundos', 'Toca “Pujar” o deja una puja automática con tu máximo: pujamos por ti sin pasarnos. También hay subastas por tiempo de hasta 7 días.'],
      ['🛡️', 'Compra protegida', 'Pagas con Stripe y el vendedor cobra hasta que recibes tu pedido. Si algo sale mal, soporte pausa el pago.'],
    ];
    let i = 0;
    const done = () => { try { localStorage.setItem('rl-welcome', '1'); } catch { /* privado */ } };
    const s = sheet('<div class="tour" id="tour"></div>', { onClose: done });
    const paint = () => {
      const [e, t, d] = steps[i];
      $('#tour', s.el).innerHTML = `<div class="tour-e">${e}</div><h3>${t}</h3><p class="muted">${d}</p>
        <div class="tour-dots">${steps.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
        <div class="btns"><button class="btn ghost" data-skip>${i ? 'Atrás' : 'Saltar'}</button><button class="btn primary" data-next>${i === steps.length - 1 ? '¡Empezar!' : 'Siguiente'}</button></div>`;
      $('[data-skip]', s.el).onclick = () => { if (i) { i--; paint(); } else s.close(); };
      $('[data-next]', s.el).onclick = () => { if (i < steps.length - 1) { i++; paint(); } else s.close(); };
    };
    paint();
  }

  function installEffects() {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    document.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.btn, .chip, .cat');
      if (!b || b.disabled) return;
      const r = b.getBoundingClientRect();
      const d = Math.max(r.width, r.height) * 2;
      const w = document.createElement('span');
      w.className = 'ripple';
      w.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
      b.append(w);
      setTimeout(() => w.remove(), 600);
    }, { passive: true });
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -30px 0px' });
    const watch = (root) => {
      let k = 0;
      root.querySelectorAll('.pcard:not(.rv), .show-card:not(.rv)').forEach((el) => {
        el.classList.add('rv');
        el.style.setProperty('--d', `${Math.min(6, k++ % 8) * 45}ms`);
        io.observe(el);
      });
    };
    // Números que cuentan desde 0 al aparecer (estadísticas, tablero).
    const countIo = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        countIo.unobserve(en.target);
        const el = en.target; const isMoney = el.dataset.money != null;
        const to = Number(isMoney ? el.dataset.money : el.dataset.n);
        if (!Number.isFinite(to) || to <= 0) return;
        const first = el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild : null;
        const set = (v) => { const txt = isMoney ? money(Math.round(v)) : Math.round(v).toLocaleString('es-MX'); if (first) first.nodeValue = txt; else el.textContent = txt; };
        const t0 = performance.now(); const dur = 900;
        const step = (t) => { const k = Math.min(1, (t - t0) / dur); set(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); };
        set(0); requestAnimationFrame(step);
      });
    }, { threshold: 0.3 });
    const watchCounts = (root) => root.querySelectorAll('.count:not(.cw)').forEach((el) => { el.classList.add('cw'); countIo.observe(el); });
    new MutationObserver(() => { watch(view); watchCounts(view); }).observe(view, { childList: true, subtree: true });
    installPullToRefresh();
  }

  /** Deslizar hacia abajo para actualizar (útil en la app instalada, donde no hay botón de recargar). */
  function installPullToRefresh() {
    const PAGES = /^#\/?(|explorar|pedidos|pujas|notificaciones|favoritos|tienda|tienda\/ventas|c\/.+)$/;
    let y0 = null; let dy = 0; let busy = false;
    const ind = document.createElement('div');
    ind.className = 'ptr'; ind.innerHTML = '<span class="ptr-i">↻</span>'; ind.setAttribute('aria-hidden', 'true');
    document.body.append(ind);
    const reset = () => { ind.style.transform = ''; ind.classList.remove('ready', 'pulling'); y0 = null; dy = 0; };
    document.addEventListener('touchstart', (e) => {
      if (busy || window.scrollY > 0 || e.touches.length !== 1 || !PAGES.test(location.hash.split('?')[0] || '#/') || document.querySelector('.sheet-bg') || e.target.closest('.hscroll, .chips, .gallery, input, textarea, select')) return;
      y0 = e.touches[0].clientY;
    }, { passive: true });
    document.addEventListener('touchmove', (e) => {
      if (y0 == null) return;
      dy = e.touches[0].clientY - y0;
      if (dy <= 0 || window.scrollY > 0) { reset(); return; }
      const pull = Math.min(110, dy * 0.5);
      ind.classList.add('pulling');
      ind.classList.toggle('ready', pull >= 70);
      ind.style.transform = `translate(-50%, ${pull}px) rotate(${pull * 3.2}deg)`;
    }, { passive: true });
    document.addEventListener('touchend', async () => {
      if (y0 == null) return;
      const go2 = Math.min(110, dy * 0.5) >= 70;
      if (!go2) { reset(); return; }
      busy = true;
      ind.classList.add('spin'); ind.style.transform = 'translate(-50%, 70px)';
      if (navigator.vibrate) navigator.vibrate(10);
      try { await router(); } finally { busy = false; ind.classList.remove('spin'); reset(); }
    });
  }

  async function boot() {
    installEffects();
    registerServiceWorker();
    // Todo en paralelo: configuración, sesión y (en el inicio) las transmisiones en vivo.
    if (['', '#', '#/'].includes(location.hash)) { const p = api('GET', '/api/shows?status=live'); p.catch(() => {}); early.set('/api/shows?status=live', p); }
    const cfg = api('GET', '/api/config').then((c) => { state.config = c; }).catch(() => { /* usa valores por defecto */ });
    await Promise.all([cfg, refreshMe()]);
    rtConnect();
    window.addEventListener('hashchange', router);
    await router();
    setTimeout(welcomeTour, 600);
    setTimeout(pushSync, 3000);
    setInterval(() => { if (state.me) refreshMe(); }, 60000);
  }
  boot();
})();
