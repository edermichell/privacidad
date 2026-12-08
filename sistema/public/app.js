'use strict';
/* IMPULSO CAPITAL CIUDADANO S.A.S. — Sistema de gestión (interfaz) */
(() => {
  // ───────────────────────── Utilidades ─────────────────────────
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const NUM = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });
  const money = (v) => MXN.format(Number(v) || 0);
  const USD = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const usd = (v) => USD.format(Number(v) || 0);
  const numf = (v) => (v === null || v === undefined || v === '' ? '' : NUM.format(Number(v)));
  const pct = (v) => (Number.isFinite(v) ? NUM.format(Math.round(v * 1000) / 10) + ' %' : '—');
  const hoy = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const mesActual = () => hoy().slice(0, 7);
  const HONOR = 'Honorarios (servicios profesionales)', ASIM = 'Asimilados a salarios';
  const ESTADOS_MX = ['Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas', 'Chihuahua', 'Ciudad de México', 'Coahuila', 'Colima', 'Durango', 'Estado de México', 'Guanajuato', 'Guerrero', 'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos', 'Nayarit', 'Nuevo León', 'Oaxaca', 'Puebla', 'Querétaro', 'Quintana Roo', 'San Luis Potosí', 'Sinaloa', 'Sonora', 'Tabasco', 'Tamaulipas', 'Tlaxcala', 'Veracruz', 'Yucatán', 'Zacatecas'];
  const MOTIVOS_BAJA = ['Renuncia voluntaria', 'Despido justificado (art. 47 LFT)', 'Despido injustificado', 'Mutuo acuerdo', 'Terminación de contrato por tiempo determinado u obra'];
  const lugarEmpresa = () => [S.config.ciudad, S.config.estado].filter(Boolean).join(', ');
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const MES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const fdate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
  const flarga = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }) : '________');
  const fperiodo = (p) => { const [y, m, q] = String(p).split('-'); return `${q ? (q === 'Q1' ? '1.ª quincena de ' : '2.ª quincena de ') + MESES[Number(m) - 1].toLowerCase() : MESES[Number(m) - 1]} ${y}`; };
  const diasHasta = (d) => Math.round((new Date(d + 'T00:00:00') - new Date(hoy() + 'T00:00:00')) / 864e5);
  const fts = (ms) => new Date(ms).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
  const sum = (arr, k) => arr.reduce((a, r) => a + (Number(typeof k === 'function' ? k(r) : r[k]) || 0), 0);

  const S = { schema: null, config: {}, cache: {}, opc: {}, yo: null, idle: null };
  const MOD = { horas: 'empleados', vacaciones: 'empleados', prestaciones: 'nomina', cuentas_pagar: 'contabilidad', presupuestos: 'contabilidad', activos: 'contabilidad', reembolsos: 'contabilidad', movimientos: 'contabilidad', facturas: 'facturas', terceros: 'terceros', empleados: 'empleados', contratos: 'contratos', documentos: 'documentos', juegos: 'juegos', campanas: 'marketing', publicaciones: 'marketing', tareas: 'tareas' };
  const NIV = { no: 0, ver: 1, editar: 2 };
  const puede = (mod, nivel = 'ver') => !!S.yo && (S.yo.admin || (NIV[S.yo.permisos[mod]] || 0) >= NIV[nivel]);

  async function api(method, url, body) {
    const opts = { method, headers: { 'X-ICC': '1' }, credentials: 'same-origin' };
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    let r;
    try { r = await fetch(url, opts); } catch { throw new Error('No hay conexión con el servidor.'); }
    let data = null;
    try { data = await r.json(); } catch { /* sin cuerpo */ }
    if (r.status === 401 && !['/api/login', '/api/instalar'].includes(url)) {
      pantallaAcceso('Su sesión terminó. Inicie sesión de nuevo.');
      throw new Error('Sesión expirada');
    }
    if (!r.ok) throw new Error((data && data.error) || `Error ${r.status}`);
    return data;
  }
  const cargar = async (...names) => {
    await Promise.all(names.map(async (n) => { S.cache[n] = await api('GET', '/api/r/' + n); }));
  };
  // Listas para selectores (id + nombre). "para" pide los datos extra que ese módulo necesita.
  const cargarOpc = async (para, ...names) => {
    await Promise.all(names.map(async (n) => { S.opc[n] = await api('GET', `/api/opciones/${n}?para=${para}`); }));
  };

  function toast(msg, err) {
    const t = document.createElement('div');
    t.className = 'toast' + (err ? ' err' : '');
    t.textContent = msg;
    $('#toast-root').appendChild(t);
    setTimeout(() => t.remove(), err ? 6000 : 3000);
  }
  const fallo = (e) => { if (e.message !== 'Sesión expirada') toast(e.message, true); };

  function modal(titulo, cuerpo, { pie = '', tam = '' } = {}) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-bg"><div class="modal ${tam}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
      <header><h2>${esc(titulo)}</h2><button class="link" data-cerrar aria-label="Cerrar">✕</button></header>
      <div class="body">${cuerpo}</div>${pie ? `<footer>${pie}</footer>` : ''}</div></div>`;
    const bg = $('.modal-bg', root);
    const cerrar = () => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', onKey);
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) cerrar(); });
    $$('[data-cerrar]', root).forEach((b) => b.addEventListener('click', cerrar));
    const primero = $('input, select, textarea', root);
    // Enfoca el primer campo solo si la persona todavía no hizo clic en otro
    if (primero) setTimeout(() => { if (!root.contains(document.activeElement)) primero.focus(); }, 30);
    return { el: $('.modal', root), cerrar };
  }
  function confirmar(texto, { ok = 'Eliminar', peligro = true } = {}) {
    return new Promise((resolve) => {
      const m = modal('Confirmar', `<p>${esc(texto)}</p>`, { tam: 'sm', pie: `<button data-cerrar>Cancelar</button><button class="${peligro ? 'danger' : 'primary'}" id="cf-ok">${esc(ok)}</button>` });
      $('#cf-ok', m.el).addEventListener('click', () => { m.cerrar(); resolve(true); });
      $$('[data-cerrar]', m.el).forEach((b) => b.addEventListener('click', () => resolve(false)));
    });
  }

  function imprimir(html) {
    $('#print-area').innerHTML = `<div class="doc">${html}</div>`;
    setTimeout(() => window.print(), 50);
  }
  function vistaPrevia(titulo, html) {
    const m = modal(titulo, `<div class="preview"><div class="doc">${html}</div></div>
      <p class="small muted">Puede editar el texto antes de imprimir haciendo clic sobre él. Para guardarlo como PDF, elija "Guardar como PDF" en la ventana de impresión.</p>`,
      { pie: '<button data-cerrar>Cerrar</button><button class="primary" id="vp-print">🖨️ Imprimir / PDF</button>' });
    const doc = $('.preview .doc', m.el);
    doc.contentEditable = 'true';
    $('#vp-print', m.el).addEventListener('click', () => imprimir(doc.innerHTML));
  }

  function descargarArchivo(nombre, contenido, tipo) {
    const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
    const a = document.createElement('a');
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function csv(nombre, cabeceras, filas) {
    const q = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const txt = '﻿' + [cabeceras, ...filas].map((f) => f.map(q).join(';')).join('\r\n');
    descargarArchivo(nombre, txt, 'text/csv;charset=utf-8');
  }

  // ───────────────────────── Esquema y formato ─────────────────────────
  const def = (n) => S.schema[n];
  const titulo = (n, row) => (row ? def(n).title.map((k) => row[k]).filter(Boolean).join(' ') : '');
  const refLabel = (n, id) => { if (!id) return ''; const r = (S.opc[n] || S.cache[n] || []).find((x) => x.id === id); return r ? titulo(n, r) : `#${id}`; };
  const COLOR_ESTADO = {
    ok: ['Activo', 'Vigente', 'Pagada', 'Publicado', 'Publicada', 'Hecha', 'Activa', 'Ingreso', 'Mantenimiento'],
    warn: ['Pendiente', 'Borrador', 'En firma', 'Vacaciones', 'Pausada', 'En curso', 'Programada', 'Beta / pruebas', 'Media', 'Incapacidad'],
    info: ['Planeada', 'Idea', 'En producción', 'En desarrollo', 'Preproducción', 'Idea / concepto', 'Baja'],
    bad: ['Retirado', 'Vencido', 'Anulada', 'Gasto', 'Alta', 'Descontinuado'],
  };
  function badge(v) {
    if (!v) return '';
    const c = Object.keys(COLOR_ESTADO).find((k) => COLOR_ESTADO[k].includes(v)) || '';
    return `<span class="badge ${c}">${esc(v)}</span>`;
  }
  const CAMPOS_VENCE = ['fecha_fin', 'fecha_vencimiento', 'fecha_limite', 'vencimiento'];
  const CERRADO = ['Terminado', 'Hecha', 'Pagada', 'Anulada', 'Vencido'];
  function venceBadge(fecha, row) {
    if (!fecha || CERRADO.includes(row.estado)) return '';
    const d = diasHasta(fecha);
    if (d < 0) return ` <span class="badge bad">venció hace ${-d} d</span>`;
    if (d <= 30) return ` <span class="badge warn">${d === 0 ? 'hoy' : `en ${d} d`}</span>`;
    return '';
  }
  function celda(n, f, row) {
    const v = row[f.k];
    switch (f.type) {
      case 'money': return money(v);
      case 'int': case 'number': return esc(numf(v));
      case 'date': return esc(fdate(v)) + (CAMPOS_VENCE.includes(f.k) ? venceBadge(v, row) : '');
      case 'bool': return v ? 'Sí' : 'No';
      case 'ref': return esc(refLabel(f.ref, v));
      case 'url': return v ? `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>` : '';
      case 'select': return ['estado', 'tipo', 'prioridad'].includes(f.k) ? badge(v) : esc(v);
      default: return esc(v);
    }
  }
  const esNum = (f) => ['money', 'int', 'number'].includes(f.type);
  const textoPlano = (f, row) => {
    const v = row[f.k];
    if (f.type === 'ref') return refLabel(f.ref, v);
    if (f.type === 'bool') return v ? 'Sí' : 'No';
    return v ?? '';
  };

  // ───────────────────────── Formularios genéricos ─────────────────────────
  function opcionesSelect(f, val, tipoMov) {
    let opts = f.options;
    if (f.groups && tipoMov && f.groups[tipoMov]) opts = f.groups[tipoMov];
    const vacia = `<option value="">— Seleccione —</option>`;
    return vacia + opts.map((o) => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('');
  }
  function campo(n, f, val, row) {
    const req = f.required ? ' <span class="req">*</span>' : '';
    const wide = f.type === 'textarea' ? ' wide' : '';
    const nm = `name="${f.k}" ${f.required ? 'required' : ''}`;
    let input;
    switch (f.type) {
      case 'bool': return `<label class="check"><input type="checkbox" name="${f.k}" ${val ? 'checked' : ''}> ${esc(f.label)}</label>`;
      case 'select': input = `<select ${nm}>${opcionesSelect(f, val, n === 'movimientos' ? row.tipo : null)}</select>`; break;
      case 'ref': {
        const lista = S.opc[f.ref] || [];
        input = `<select ${nm}><option value="">— Ninguno —</option>${lista.map((r) => `<option value="${r.id}" ${r.id === val ? 'selected' : ''}>${esc(titulo(f.ref, r))}</option>`).join('')}</select>`;
        break;
      }
      case 'textarea': input = `<textarea ${nm}>${esc(val)}</textarea>`; break;
      case 'money': input = `<input type="number" step="any" min="0" inputmode="decimal" ${nm} value="${esc(val)}">`; break;
      case 'int': input = `<input type="number" step="1" min="0" ${nm} value="${esc(val)}">`; break;
      case 'number': input = `<input type="number" step="any" ${nm} value="${esc(val)}">`; break;
      case 'date': input = `<input type="date" ${nm} value="${esc(val)}">`; break;
      case 'email': input = `<input type="email" ${nm} value="${esc(val)}" autocomplete="off">`; break;
      case 'tel': input = `<input type="tel" ${nm} value="${esc(val)}">`; break;
      case 'url': input = `<input type="url" ${nm} value="${esc(val)}" placeholder="https://">`; break;
      default: input = `<input type="text" ${nm} value="${esc(val)}" maxlength="300">`;
    }
    return `<label class="${wide}"><span>${esc(f.label)}${req}</span>${input}</label>`;
  }
  function leerFormulario(form, fields) {
    const out = {};
    for (const f of fields) {
      const el = form.elements[f.k];
      if (!el) continue;
      out[f.k] = f.type === 'bool' ? el.checked : el.value === '' ? null : el.value;
    }
    return out;
  }
  async function abrirFormulario(n, row, alGuardar, presets = {}) {
    const d = def(n);
    const refs = [...new Set(d.fields.filter((f) => f.type === 'ref').map((f) => f.ref))];
    try { await cargarOpc(n, ...refs); } catch (e) { return fallo(e); }
    const datos = row ? { ...row } : {};
    if (!row) for (const f of d.fields) if (f.def !== undefined) datos[f.k] = f.def === '@hoy' ? hoy() : f.def;
    Object.assign(datos, presets);
    const fields = d.fields.filter((f) => !f.sys);
    const m = modal(row ? `Editar ${d.singular}` : `Nuevo ${d.singular}`,
      `<form class="form-grid" id="frm" novalidate>${fields.map((f) => campo(n, f, datos[f.k], datos)).join('')}</form>`,
      { pie: '<button data-cerrar>Cancelar</button><button class="primary" id="frm-ok">Guardar</button>' });
    const form = $('#frm', m.el);
    if (n === 'movimientos') {
      form.elements.tipo.addEventListener('change', (e) => {
        const f = d.fields.find((x) => x.k === 'categoria');
        form.elements.categoria.innerHTML = opcionesSelect(f, form.elements.categoria.value, e.target.value);
      });
    }
    const guardar = async () => {
      const faltan = fields.filter((f) => f.required && f.type !== 'bool' && !form.elements[f.k].value);
      if (faltan.length) { toast(`Complete: ${faltan.map((f) => f.label).join(', ')}`, true); form.elements[faltan[0].k].focus(); return; }
      const body = leerFormulario(form, fields);
      const btn = $('#frm-ok', m.el); btn.disabled = true;
      try {
        const res = row ? await api('PUT', `/api/r/${n}/${row.id}`, body) : await api('POST', `/api/r/${n}`, body);
        m.cerrar(); toast('Guardado correctamente');
        alGuardar && alGuardar(res);
      } catch (e) { fallo(e); btn.disabled = false; }
    };
    $('#frm-ok', m.el).addEventListener('click', guardar);
    form.addEventListener('submit', (e) => { e.preventDefault(); guardar(); });
  }
  async function eliminar(n, row, alBorrar) {
    if (!(await confirmar(`¿Eliminar ${def(n).singular} "${titulo(n, row) || '#' + row.id}"? Esta acción no se puede deshacer.`))) return;
    try { await api('DELETE', `/api/r/${n}/${row.id}`); toast('Eliminado'); alBorrar && alBorrar(); } catch (e) { fallo(e); }
  }

  // ───────────────────────── Listado genérico ─────────────────────────
  // opts: { extraCols:[{label, html(row), num, csv(row)}], acciones:[{label, fn(row)}], filtrar(rows, el), resumen(rows), toolbarExtra, alNuevo, sinNuevo }
  async function vistaRecurso(el, n, opts = {}) {
    const d = def(n);
    const refs = [...new Set(d.fields.filter((f) => f.type === 'ref').map((f) => f.ref))];
    await Promise.all([cargar(n), cargarOpc(n, ...refs)]);
    const editable = puede(MOD[n], 'editar');
    const acciones = (opts.acciones || []).filter((a) => editable || !a.edita);
    const st = { q: '', f: {} };
    if (S.buscarEn && S.buscarEn.n === n) { st.q = S.buscarEn.q; S.buscarEn = null; }
    const filtrables = d.fields.filter((f) => f.filter);
    const cols = d.fields.filter((f) => f.list);
    const recargar = () => vistaRecurso(el, n, opts);

    el.innerHTML = `
      <div class="toolbar">
        <input type="search" id="q" placeholder="Buscar en ${esc(d.label.toLowerCase())}…" aria-label="Buscar">
        ${filtrables.map((f) => `<select data-filtro="${f.k}" aria-label="${esc(f.label)}"><option value="">${esc(f.label)}: todos</option>${f.options.map((o) => `<option>${esc(o)}</option>`).join('')}</select>`).join('')}
        ${opts.toolbarExtra || ''}
        ${editable ? '' : '<span class="badge info">👁️ Solo lectura</span>'}
        <span class="grow"></span>
        <button id="exp">⬇️ Exportar</button>
        ${d.noCreate || opts.sinNuevo || !editable ? '' : `<button class="primary" id="nuevo">＋ Nuevo ${esc(d.singular)}</button>`}
      </div>
      <div id="resumen"></div>
      <div class="tabla-wrap" id="tabla"></div>`;

    const filas = () => {
      let rows = S.cache[n];
      for (const [k, v] of Object.entries(st.f)) if (v) rows = rows.filter((r) => String(r[k] ?? '') === v);
      if (opts.filtrar) rows = opts.filtrar(rows, el);
      if (st.q) {
        const q = st.q.toLowerCase();
        rows = rows.filter((r) => d.fields.some((f) => String(textoPlano(f, r)).toLowerCase().includes(q)));
      }
      return rows;
    };
    const pintar = () => {
      const rows = filas();
      $('#resumen', el).innerHTML = opts.resumen ? opts.resumen(rows) : '';
      if (!rows.length) {
        $('#tabla', el).innerHTML = `<div class="vacio">${S.cache[n].length ? 'No hay resultados con estos filtros.' : `Aún no hay ${esc(d.label.toLowerCase())}. ${d.noCreate || opts.sinNuevo ? '' : 'Use el botón «Nuevo» para agregar el primero.'}`}</div>`;
        return;
      }
      const ex = opts.extraCols || [];
      $('#tabla', el).innerHTML = `<table><thead><tr>
        ${cols.map((f) => `<th class="${esNum(f) ? 'num' : ''}">${esc(f.label)}</th>`).join('')}
        ${ex.map((c) => `<th class="${c.num ? 'num' : ''}">${esc(c.label)}</th>`).join('')}<th></th></tr></thead>
        <tbody>${rows.map((r) => `<tr data-id="${r.id}">
          ${cols.map((f) => `<td class="${esNum(f) ? 'num' : ''}">${celda(n, f, r)}</td>`).join('')}
          ${ex.map((c) => `<td class="${c.num ? 'num' : ''}">${c.html(r)}</td>`).join('')}
          <td class="acciones">${acciones.map((a, i) => (a.si && !a.si(r) ? '' : `<button class="sm" data-acc="${i}">${esc(a.label)}</button> `)).join('')}
            ${opts.sinEditar || !editable ? '' : '<button class="sm" data-acc="editar" title="Editar">✏️</button>'}
            ${editable ? '<button class="sm danger" data-acc="borrar" title="Eliminar">🗑️</button>' : ''}</td></tr>`).join('')}</tbody></table>`;
    };
    pintar();

    $('#q', el).value = st.q;
    if (st.q) pintar();
    $('#q', el).addEventListener('input', (e) => { st.q = e.target.value.trim(); pintar(); });
    $$('[data-filtro]', el).forEach((s) => s.addEventListener('change', () => { st.f[s.dataset.filtro] = s.value; pintar(); }));
    $$('[data-refiltrar]', el).forEach((s) => s.addEventListener('change', pintar));
    const nuevo = $('#nuevo', el);
    if (nuevo) nuevo.addEventListener('click', () => (opts.alNuevo ? opts.alNuevo(recargar) : abrirFormulario(n, null, recargar)));
    $('#exp', el).addEventListener('click', () => {
      const fs = d.fields.filter((f) => !f.sys || f.list);
      const ex = (opts.extraCols || []).filter((c) => c.csv);
      csv(`${n}-${hoy()}.csv`, [...fs.map((f) => f.label), ...ex.map((c) => c.label)],
        filas().map((r) => [...fs.map((f) => textoPlano(f, r)), ...ex.map((c) => c.csv(r))]));
    });
    $('#tabla', el).addEventListener('click', (e) => {
      const b = e.target.closest('[data-acc]');
      if (!b) return;
      const row = S.cache[n].find((r) => r.id === Number(b.closest('tr').dataset.id));
      const a = b.dataset.acc;
      if (a === 'editar') (opts.alEditar ? opts.alEditar(row, recargar) : abrirFormulario(n, row, recargar));
      else if (a === 'borrar') eliminar(n, row, recargar);
      else acciones[Number(a)].fn(row, recargar);
    });
    if (opts.alMontar) opts.alMontar(el, recargar, editable, filas);
    return { pintar, recargar };
  }

  // ───────────────────────── Acceso / seguridad ─────────────────────────
  async function iniciar() {
    let est;
    try { est = await api('GET', '/api/estado'); } catch (e) {
      $('#app').innerHTML = `<div class="cargando">${esc(e.message)} Verifique que el servidor esté encendido (npm start).</div>`; return;
    }
    if (!est.configurado) return pantallaInstalacion();
    if (!est.autenticado) return pantallaAcceso();
    await entrar();
  }
  const cabeceraAuth = (sub) => `<div class="logo"><img src="logo.svg" alt=""><div><b>IMPULSO CAPITAL CIUDADANO</b><span>${esc(sub)}</span></div></div>`;

  function pantallaInstalacion() {
    $('#app').innerHTML = `<div class="auth"><div class="auth-card">
      ${cabeceraAuth('Configuración inicial del sistema')}
      <p class="small muted">Cree el acceso de su empresa. Con estos datos se ingresará al sistema.</p>
      <form id="f-inst" autocomplete="off">
        <label>Razón social<input name="razon_social" value="IMPULSO CAPITAL CIUDADANO S.A.S." required></label>
        <label>Número de empresa (RFC)<input name="numero" required placeholder="Ej.: ICC250101AB1" autocapitalize="characters"></label>
        <label>Contraseña<input name="clave" type="password" required autocomplete="new-password" minlength="10"></label>
        <label>Repita la contraseña<input name="clave2" type="password" required autocomplete="new-password"></label>
        <label>Código de instalación<input name="codigo" required inputmode="numeric" placeholder="6 dígitos que aparecen en la consola del servidor"></label>
        <button class="primary full" type="submit">Crear acceso y entrar</button>
      </form>
      <div class="note">🔒 Mínimo 10 caracteres combinando letras y números. La contraseña se guarda cifrada (scrypt); nadie puede verla, ni siquiera desde la base de datos.</div>
    </div></div>`;
    $('#f-inst').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      if (f.clave.value !== f.clave2.value) return toast('Las contraseñas no coinciden', true);
      try {
        await api('POST', '/api/instalar', { razon_social: f.razon_social.value, numero: f.numero.value, clave: f.clave.value, codigo: f.codigo.value });
        toast('¡Sistema configurado!');
        await entrar();
      } catch (err) { fallo(err); }
    });
  }

  function pantallaAcceso(aviso) {
    clearTimeout(S.idle);
    $('#modal-root').innerHTML = '';
    $('#app').innerHTML = `<div class="auth"><div class="auth-card">
      ${cabeceraAuth('Sistema de gestión empresarial')}
      ${aviso ? `<div class="alerta info">${esc(aviso)}</div>` : ''}
      <form id="f-login">
        <label>Número de empresa<input name="numero" required autocomplete="organization" placeholder="RFC de la empresa" autocapitalize="characters"></label>
        <label>Usuario<input name="usuario" autocomplete="username" placeholder="Vacío = administrador principal" autocapitalize="none" spellcheck="false"></label>
        <label>Contraseña<input name="clave" type="password" required autocomplete="current-password"></label>
        <label class="check"><input type="checkbox" id="ver"> Mostrar contraseña</label>
        <label id="paso2" hidden>Código de verificación<input name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="11" placeholder="6 dígitos de su app (o un código de respaldo)"></label>
        <button class="primary full" type="submit">Ingresar</button>
      </form>
      <div class="note">🔒 Tras 5 intentos fallidos el acceso se bloquea 15 minutos. Todos los accesos quedan registrados en la bitácora de seguridad.</div>
    </div></div>`;
    const f = $('#f-login');
    $('#ver').addEventListener('change', (e) => { f.clave.type = e.target.checked ? 'text' : 'password'; });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('button', f); btn.disabled = true;
      try {
        const r = await api('POST', '/api/login', { numero: f.numero.value, usuario: f.usuario.value, clave: f.clave.value, codigo: f.codigo.value || undefined });
        if (r.requiere_2fa) {
          $('#paso2').hidden = false; btn.disabled = false; btn.textContent = 'Verificar';
          for (const x of [f.numero, f.usuario, f.clave]) x.readOnly = true;
          f.codigo.focus();
          return;
        }
        await entrar();
      } catch (err) { fallo(err); btn.disabled = false; if ($('#paso2').hidden) f.clave.select(); else { f.codigo.value = ''; f.codigo.focus(); } }
    });
    setTimeout(() => f.numero.focus(), 30);
  }

  function pantallaCambioObligatorio() {
    $('#app').innerHTML = `<div class="auth"><div class="auth-card">
      ${cabeceraAuth('Bienvenido(a), ' + S.yo.nombre)}
      <div class="alerta info">Por seguridad, cambie la contraseña temporal que le dio el administrador. Solo usted conocerá la nueva.</div>
      <form id="f-cc" autocomplete="off">
        <label>Contraseña temporal<input name="actual" type="password" required autocomplete="current-password"></label>
        <label>Nueva contraseña<input name="nueva" type="password" required autocomplete="new-password" minlength="10"></label>
        <label>Repita la nueva contraseña<input name="nueva2" type="password" required autocomplete="new-password"></label>
        <button class="primary full" type="submit">Guardar y entrar</button>
        <button type="button" class="link" id="cc-salir">Cancelar y salir</button>
      </form>
      <div class="note">🔒 Mínimo 10 caracteres combinando letras y números.</div></div></div>`;
    const f = $('#f-cc');
    $('#cc-salir').addEventListener('click', () => salir());
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (f.nueva.value !== f.nueva2.value) return toast('Las contraseñas no coinciden', true);
      try { await api('POST', '/api/cambiar-clave', { actual: f.actual.value, nueva: f.nueva.value }); toast('Contraseña actualizada'); await entrar(); } catch (err) { fallo(err); }
    });
  }

  // Asistente para activar la verificación en dos pasos (se usa en un modal o a pantalla completa)
  async function asistente2fa(el, alTerminar) {
    let d;
    try { d = await api('POST', '/api/2fa/iniciar', {}); } catch (e) { el.innerHTML = `<div class="alerta bad">${esc(e.message)}</div>`; return; }
    let qr = '';
    try { const q = window.qrcode(0, 'M'); q.addData(d.uri); q.make(); qr = q.createSvgTag({ cellSize: 5, margin: 3, scalable: true }); } catch { /* sin QR: se usa la clave manual */ }
    el.innerHTML = `<ol class="small" style="padding-left:18px">
        <li>Instale en su celular <b>Google Authenticator</b> o <b>Microsoft Authenticator</b> (gratis).</li>
        <li>En la app pulse <b>＋</b> → <b>Escanear código QR</b> y apunte a este código:</li></ol>
      <div style="max-width:220px;margin:8px auto;background:#fff;padding:6px;border-radius:8px">${qr}</div>
      <p class="small" style="text-align:center">¿No puede escanear? Elija «Ingresar clave de configuración» y escriba:<br><code style="user-select:all;font-size:14px">${esc(d.secreto.replace(/(.{4})/g, '$1 ').trim())}</code></p>
      <form id="f2a" class="grid"><label>3. Escriba el código de 6 dígitos que muestra la app<input name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required style="font-size:22px;letter-spacing:6px;text-align:center"></label>
        <button class="primary full" type="submit">Activar</button></form>`;
    $('#f2a', el).addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await api('POST', '/api/2fa/activar', { codigo: e.target.codigo.value });
        mostrarRespaldo(el, r.codigos, alTerminar);
      } catch (err) { fallo(err); e.target.codigo.select(); }
    });
  }
  function mostrarRespaldo(el, codigos, alTerminar) {
    el.innerHTML = `<div class="alerta info">✅ Verificación en dos pasos activada.</div>
      <p><b>Guarde estos códigos de respaldo</b> en un lugar seguro (impresos o en un gestor de contraseñas). Cada uno sirve <b>una sola vez</b> para entrar si pierde el celular.</p>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;font-family:monospace;font-size:16px;text-align:center">${codigos.map((c) => `<code>${esc(c)}</code>`).join('')}</div>
      <div class="toolbar" style="margin-top:14px"><button id="r-cop">📋 Copiar</button><button id="r-imp">🖨️ Imprimir</button><span class="grow"></span><button class="primary" id="r-ok">Ya los guardé</button></div>`;
    $('#r-cop', el).addEventListener('click', async () => { try { await navigator.clipboard.writeText(`Códigos de respaldo — ${S.config.razon_social || ''}\n${codigos.join('\n')}`); toast('Copiados'); } catch { toast('No se pudo copiar', true); } });
    $('#r-imp', el).addEventListener('click', () => imprimir(`<h1>Códigos de respaldo</h1><p>${esc(S.config.razon_social || '')} · usuario ${esc(S.yo.usuario)} · ${esc(flarga(hoy()))}</p><p>Cada código sirve una sola vez.</p><ul style="font-size:18px;font-family:monospace">${codigos.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`));
    $('#r-ok', el).addEventListener('click', () => alTerminar && alTerminar());
  }
  function pantalla2faObligatoria() {
    $('#app').innerHTML = `<div class="auth"><div class="auth-card">${cabeceraAuth('Verificación en dos pasos')}
      <div class="alerta info">La empresa exige que los administradores entren con contraseña <b>y</b> un código del celular. Configúrelo una sola vez (2 minutos).</div>
      <div id="as2fa"><div class="cargando">…</div></div><button type="button" class="link" id="s2-salir">Cancelar y salir</button></div></div>`;
    $('#s2-salir').addEventListener('click', () => salir());
    asistente2fa($('#as2fa'), () => entrar());
  }

  async function salir(motivo) {
    try { await api('POST', '/api/logout', {}); } catch { /* nada */ }
    S.cache = {}; S.opc = {}; S.yo = null;
    pantallaAcceso(motivo);
  }
  function vigilarInactividad() {
    const reiniciar = () => {
      clearTimeout(S.idle);
      const min = Number(S.config.sesion_minutos) || 30;
      S.idle = setTimeout(() => salir('Se cerró la sesión por inactividad.'), min * 60 * 1000);
    };
    ['mousemove', 'keydown', 'click', 'touchstart'].forEach((ev) => document.addEventListener(ev, reiniciar, { passive: true }));
    reiniciar();
  }

  // ───────────────────────── Layout y rutas ─────────────────────────
  const MENU = [
    ['General', [['portal', '🙋', 'Mi portal'], ['panel', '📊', 'Panel principal'], ['tareas', '✅', 'Tareas y obligaciones']]],
    ['Finanzas', [['contabilidad', '📒', 'Contabilidad'], ['facturas', '🧾', 'Facturación y cobros'], ['terceros', '🤝', 'Clientes y proveedores']]],
    ['Talento humano', [['empleados', '👥', 'Empleados'], ['nomina', '💵', 'Nómina'], ['contratos', '📝', 'Contratos']]],
    ['Negocio', [['juegos', '🎮', 'Juegos y proyectos'], ['marketing', '📣', 'Marketing'], ['documentos', '📁', 'Documentos']]],
    ['Sistema', [['usuarios', '👤', 'Usuarios y permisos'], ['configuracion', '⚙️', 'Configuración'], ['seguridad', '🔒', 'Mi cuenta y seguridad']]],
  ];
  // Permiso que necesita cada ruta del menú (seguridad: todos; usuarios: solo administradores)
  const permitida = (ruta) => (ruta === 'seguridad' ? true : ruta === 'portal' ? !!(S.yo && S.yo.empleado_id) : ruta === 'usuarios' ? !!(S.yo && S.yo.admin) : puede(ruta));
  const VISTAS = {};
  let entrado = false;

  async function entrar() {
    try {
      S.yo = await api('GET', '/api/yo');
      if (S.yo.debe_cambiar) return pantallaCambioObligatorio();
      if (S.yo.debe_2fa) return pantalla2faObligatoria();
      [S.schema, S.config] = await Promise.all([api('GET', '/api/esquema'), api('GET', '/api/config')]);
    } catch (e) { return fallo(e); }
    $('#app').innerHTML = `<div class="layout">
      <nav class="side" id="side" aria-label="Menú principal">
        <div class="brand"><img src="logo.svg" alt=""><b>${esc(S.config.razon_social || 'IMPULSO CAPITAL CIUDADANO')}</b></div>
        ${MENU.map(([g, items]) => [g, items.filter(([k]) => permitida(k))]).filter(([, items]) => items.length).map(([g, items]) => `<div class="grupo">${esc(g)}</div>${items.map(([k, ic, l]) => `<a href="#/${k}" data-ruta="${k}"><span class="ic">${ic}</span>${esc(l)}</a>`).join('')}`).join('')}
        <div class="small" style="opacity:.5;padding:18px 10px 4px">Versión ${esc(S.yo.version || '')}</div>
      </nav>
      <div class="main">
        <div class="topbar"><button class="menu-btn" id="menu-btn" aria-label="Abrir menú">☰</button>
          <div class="titulo" id="titulo"></div>
          <span class="small muted quien" title="${esc(flarga(hoy()))}">👤 <b>${esc(S.yo.nombre)}</b> · ${esc(S.yo.rol)}</span>
          <button id="btn-buscar" title="Buscar en todo (Ctrl+K)">🔍 <span class="quien">Buscar</span></button>
          <button id="btn-salir">Cerrar sesión</button></div>
        <div class="content" id="contenido"></div>
      </div></div>`;
    $('#btn-salir').addEventListener('click', () => salir('Sesión cerrada correctamente.'));
    $('#btn-buscar').addEventListener('click', buscarTodo);
    if (!S.atajo) {
      S.atajo = true;
      document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && $('#btn-buscar')) { e.preventDefault(); buscarTodo(); } });
    }
    $('#menu-btn').addEventListener('click', () => $('#side').classList.toggle('abierta'));
    if (!entrado) { window.addEventListener('hashchange', router); entrado = true; }
    vigilarInactividad();
    router();
  }

  let refresco = null;
  // Búsqueda global
  function buscarTodo() {
    const m = modal('Buscar en todo el sistema', `<input type="search" id="bq" placeholder="Nombre, CURP, RFC, número de cobro, contrato…" autocomplete="off"><div id="br" style="margin-top:12px"><p class="small muted">Escriba al menos 2 letras. Solo aparecen los módulos a los que tiene acceso.</p></div>`);
    const inp = $('#bq', m.el), out = $('#br', m.el);
    let t, ultimo = '';
    inp.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const q = inp.value.trim();
        if (q.length < 2 || q === ultimo) return;
        ultimo = q;
        try {
          const r = await api('GET', `/api/buscar?q=${encodeURIComponent(q)}`);
          if (inp.value.trim() !== r.q) return;
          if (!r.resultados.length) { out.innerHTML = '<p class="muted">Sin resultados.</p>'; return; }
          const grupos = {};
          for (const x of r.resultados) (grupos[x.modulo] ||= []).push(x);
          out.innerHTML = Object.entries(grupos).map(([g, xs]) => `<h3 style="margin:10px 0 4px">${esc(xs[0].icono)} ${esc(g)}</h3><ul class="lista">${xs.map((x) => `<li><a href="${esc(x.ruta)}" data-rec="${esc(x.recurso)}" data-q="${esc(q)}"><b>${esc(x.titulo)}</b></a><span class="small muted">${esc(x.detalle)}</span></li>`).join('')}</ul>`).join('');
        } catch (e) { out.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
      }, 250);
    });
    out.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-rec]'); if (!a) return;
      S.buscarEn = { n: a.dataset.rec, q: a.dataset.q };
      m.cerrar();
      if (location.hash === a.getAttribute('href')) { e.preventDefault(); router(); }
    });
  }

  async function router() {
    const cont = $('#contenido');
    if (!cont) return;
    clearInterval(refresco);
    let [ruta, ...resto] = location.hash.replace(/^#\/?/, '').split('/');
    // Sin ruta: la primera pantalla que la persona puede ver (el panel o su portal)
    if (!ruta) ruta = S.yo.empleado_id && !S.yo.admin ? 'portal' : permitida('panel') ? 'panel' : MENU.flatMap((g) => g[1]).map((i) => i[0]).find(permitida) || 'seguridad';
    const vista = VISTAS[ruta] ? ruta : 'panel';
    if (!permitida(vista)) {
      $$('#side a').forEach((a) => a.classList.remove('on'));
      $('#titulo').textContent = '🔒 Sin acceso';
      cont.innerHTML = '<div class="card"><h2>🔒 No tiene acceso a este módulo</h2><p class="muted">Si lo necesita para su trabajo, pídale al administrador que le asigne el permiso en «Usuarios y permisos».</p></div>';
      return;
    }
    $$('#side a').forEach((a) => a.classList.toggle('on', a.dataset.ruta === vista));
    $('#side').classList.remove('abierta');
    const item = MENU.flatMap((g) => g[1]).find((i) => i[0] === vista);
    $('#titulo').textContent = item ? `${item[1]}  ${item[2]}` : '';
    cont.innerHTML = '<div class="cargando">Cargando…</div>';
    // El panel se actualiza solo cada minuto (si no hay una ventana abierta)
    if (vista === 'panel') refresco = setInterval(() => { if (!$('#modal-root').innerHTML && document.visibilityState === 'visible') VISTAS.panel(cont).catch(() => {}); }, 60000);
    try { await VISTAS[vista](cont, resto); } catch (e) { fallo(e); if (e.message !== 'Sesión expirada') cont.innerHTML = `<div class="alerta bad">${esc(e.message)}</div>`; }
  }
  function tabs(el, base, lista, actual) {
    return `<div class="tabs">${lista.map(([k, l]) => `<a href="#/${base}/${k}" class="${k === actual ? 'on' : ''}">${esc(l)}</a>`).join('')}</div>`;
  }
  const kpi = (l, v, s = '', cls = '') => `<div class="kpi ${cls}"><div class="l">${esc(l)}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;

  // ───────────────────────── Panel principal ─────────────────────────
  function graficoBarras(meses, series, o = {}) {
    const etq = o.etiqueta || ((m) => MES_CORTO[Number(m.slice(5)) - 1]);
    const nomPer = o.periodo || fperiodo;
    const fmt = o.formato || money;
    // meses: ['2026-01', …]; series: [{nombre, clase, valores[]}]
    const W = 760, H = 250, pl = 64, pb = 28, pt = 12;
    const max = Math.max(1, ...series.flatMap((s) => s.valores));
    const paso = Math.pow(10, Math.floor(Math.log10(max)));
    const tope = Math.ceil(max / paso) * paso;
    const gw = (W - pl - 8) / meses.length;
    const bw = Math.min(22, (gw - 10) / series.length - 2);
    const y = (v) => pt + (H - pt - pb) * (1 - v / tope);
    const compacto = o.eje || ((v) => (v >= 1e9 ? NUM.format(v / 1e9) + ' mil M' : v >= 1e6 ? NUM.format(Math.round(v / 1e5) / 10) + ' M' : v >= 1e3 ? NUM.format(Math.round(v / 100) / 10) + ' k' : NUM.format(v)));
    let svg = '';
    for (let i = 0; i <= 4; i++) {
      const v = (tope / 4) * i;
      svg += `<line class="grid" x1="${pl}" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${pl - 8}" y="${y(v) + 4}" text-anchor="end">${compacto(v)}</text>`;
    }
    meses.forEach((m, i) => {
      const x0 = pl + gw * i + (gw - (bw + 2) * series.length) / 2;
      series.forEach((s, j) => {
        const v = s.valores[i] || 0, h = Math.max(0, H - pb - y(v)), x = x0 + j * (bw + 2), yy = y(v), r = Math.min(4, h);
        const path = h > 0 ? `M${x},${H - pb} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + bw - r} Q${x + bw},${yy} ${x + bw},${yy + r} V${H - pb} Z` : '';
        svg += `<g class="hit"><rect x="${x - 1}" y="${pt}" width="${bw + 2}" height="${H - pt - pb}" fill="transparent"/>${path ? `<path class="${s.clase}" d="${path}"/>` : ''}<title>${esc(s.nombre)} · ${esc(nomPer(m))}: ${esc(fmt(v))}</title></g>`;
      });
      if (!o.cadaN || i % o.cadaN === 0 || i === meses.length - 1) svg += `<text class="ax" x="${pl + gw * i + gw / 2}" y="${H - 8}" text-anchor="middle">${esc(etq(m))}</text>`;
    });
    svg += `<line class="base" x1="${pl}" x2="${W - 8}" y1="${H - pb}" y2="${H - pb}"/>`;
    return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.titulo || 'Ingresos y gastos por mes')}">${svg}</svg>
      ${series.length > 1 ? `<div class="leg">${series.map((s) => `<span><i class="${s.clase}"></i>${esc(s.nombre)}</span>`).join('')}</div>` : ''}</div>`;
  }
  function ultimosMeses(n) {
    const out = []; const d = new Date(); d.setDate(1);
    for (let i = n - 1; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`); }
    return out;
  }

  // ───────────────────────── Unity Ads ─────────────────────────
  const diasAtras = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  function resumenUnity(filas) {
    const t = (rows) => ({ usd: sum(rows, 'ingresos'), vistas: sum(rows, 'vistas') });
    const h = hoy(), ay = diasAtras(1), d7 = diasAtras(6), mes = mesActual();
    return { hoy: t(filas.filter((f) => f.fecha === h)), ayer: t(filas.filter((f) => f.fecha === ay)), sem: t(filas.filter((f) => f.fecha >= d7)), mes: t(filas.filter((f) => f.fecha.startsWith(mes))) };
  }
  const ecpm = (x) => (x.vistas ? usd((x.usd / x.vistas) * 1000) : '—');
  const haceCuanto = (iso) => { if (!iso) return 'nunca'; const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'hace un momento' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : fts(Date.parse(iso)); };

  function resumenPlay(d, n) {
    const desde = diasAtras(n - 1);
    const est = d.estadisticas.filter((r) => r.fecha >= desde);
    const ult = d.estadisticas.length ? d.estadisticas[d.estadisticas.length - 1].fecha : '';
    // dispositivos activos y calificación: último dato de cada paquete
    const ultimos = {};
    for (const r of d.estadisticas) { if (r.activos) (ultimos[r.paquete] ||= {}).activos = r.activos; if (r.calificacion_total) (ultimos[r.paquete] ||= {}).cal = r.calificacion_total; }
    const cals = Object.values(ultimos).map((x) => x.cal).filter(Boolean);
    const ventas = d.ventas.filter((v) => v.fecha >= desde);
    const porMoneda = {};
    for (const v of ventas) porMoneda[v.moneda] = (porMoneda[v.moneda] || 0) + v.monto;
    const hace7 = Date.now() - 7 * 864e5;
    return {
      inst: sum(est, 'instalaciones'), desinst: sum(est, 'desinstalaciones'), ultimaFecha: ult,
      activos: sum(Object.values(ultimos), 'activos'), calificacion: cals.length ? Math.round((cals.reduce((a, b) => a + b, 0) / cals.length) * 100) / 100 : 0,
      pedidos: sum(ventas, 'pedidos'), porMoneda,
      resenas7: d.resenas.filter((r) => Date.parse(r.fecha) >= hace7).length, sinResp: d.resenas.filter((r) => !r.respondida && Date.parse(r.fecha) >= hace7).length,
    };
  }
  function resumenJugadores(a) {
    const g = a.ga, sv = a.servidor;
    const d = g.diario, ult = d[d.length - 1];
    const ult7 = d.slice(-7);
    const ret = g.retencion;
    const peso = (k) => { const t = sum(ret, 'd0'); return t ? sum(ret, k) / t : NaN; };
    const m = sv.muestras, ultM = m[m.length - 1];
    const clave = ultM ? (Object.keys(ultM.datos).find((k) => /jugador|player|online|conectad|usuarios/i.test(k)) || Object.keys(ultM.datos)[0]) : null;
    const m24 = m.filter((x) => x.ts >= Date.now() - 24 * 3600e3);
    return { ult, prom7: ult7.length ? Math.round(sum(ult7, 'activos') / ult7.length) : 0, nuevos7: sum(ult7, 'nuevos'), dur: ult7.length ? sum(ult7, 'duracion') / ult7.length : 0,
      d1: peso('d1'), d7: peso('d7'), enLinea: ultM && ultM.en_linea && clave ? ultM.datos[clave] : null, clave, ultM,
      disponibilidad: m24.length ? m24.filter((x) => x.en_linea).length / m24.length : NaN };
  }
  // Convierte a pesos mexicanos: MXN tal cual, USD con el tipo de cambio configurado; otras monedas no se suman
  const aCOP = (v, moneda, trm) => (moneda === 'MXN' ? v : moneda === 'USD' && trm ? v * trm : null);
  // Busca la cuenta del catálogo por su código (4102, 6113…)
  const cta = (codigo) => def('movimientos').fields.find((f) => f.k === 'categoria').options.find((o) => o.startsWith(codigo + ' ')) || codigo;
  const porMoneda = (rows, k) => { const o = {}; for (const r of rows) o[r.moneda] = (o[r.moneda] || 0) + (Number(r[k]) || 0); return o; };
  const fmtMonedas = (o) => Object.entries(o).filter(([, v]) => Math.abs(v) > 0.004).map(([m, v]) => `${esc(m)} ${NUM.format(Math.round(v * 100) / 100)}`).join(' · ') || '—';
  function resumenTienda(t, n) {
    const desde = diasAtras(n - 1);
    const v = t.ventas.filter((x) => x.fecha.slice(0, 10) >= desde);
    const pag = v.filter((x) => x.estado === 'pagada'), reemb = v.filter((x) => x.estado !== 'pagada');
    const cop = (rows) => rows.reduce((a, x) => a + (aCOP(x.precio * x.cantidad, x.moneda, t.trm) || 0), 0);
    const compradores = new Set(pag.map((x) => x.jugador).filter(Boolean)).size;
    const total = cop(pag);
    return { v, pag, reemb, total, compradores, compras: pag.length, arppu: compradores ? total / compradores : 0, ticket: pag.length ? total / pag.length : 0,
      tasaReemb: v.length ? reemb.length / v.length : 0, otras: pag.filter((x) => aCOP(1, x.moneda, t.trm) === null), cop };
  }
  const duracion = (s) => (s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);
  const estrellas = (n) => '★'.repeat(Math.round(n)) + '☆'.repeat(Math.max(0, 5 - Math.round(n)));

  VISTAS.panel = async (el) => {
    const vis = ['movimientos', 'empleados', 'facturas', 'contratos', 'campanas', 'juegos', 'documentos', 'tareas'].filter((n) => puede(MOD[n]));
    await Promise.all([cargar(...vis), puede('facturas') ? cargarOpc('facturas', 'terceros') : null]);
    const nominas = puede('nomina') ? await api('GET', '/api/nomina') : [];
    const uni = puede('juegos') ? await api('GET', '/api/unity/estadisticas?dias=40').catch(() => null) : null;
    const ur = uni && uni.filas.length ? resumenUnity(uni.filas) : null;
    const gp = puede('juegos') ? await api('GET', '/api/play/estadisticas?dias=60').catch(() => null) : null;
    const pr = gp && (gp.estadisticas.length || gp.resenas.length) ? resumenPlay(gp, 7) : null;
    const an = puede('juegos') ? await api('GET', '/api/analitica').catch(() => null) : null;
    const rj = an && (an.ga.diario.length || an.servidor.muestras.length) ? resumenJugadores(an) : null;
    const ti = puede('juegos') ? await api('GET', '/api/ventas/tienda?dias=8').catch(() => null) : null;
    const st = puede('contabilidad') ? await api('GET', '/api/ventas/stripe?dias=8').catch(() => null) : null;
    const rt1 = ti && ti.ventas.length ? resumenTienda(ti, 1) : null, rt7 = ti && ti.ventas.length ? resumenTienda(ti, 7) : null;
    const fl = puede('contabilidad') ? await api('GET', '/api/flujo?semanas=13').catch(() => null) : null;
    const C = {};
    for (const n of ['movimientos', 'empleados', 'facturas', 'contratos', 'campanas', 'juegos', 'documentos', 'tareas']) C[n] = vis.includes(n) ? S.cache[n] : [];
    const mes = mesActual(), anio = mes.slice(0, 4);
    const movMes = C.movimientos.filter((m) => m.fecha && m.fecha.startsWith(mes));
    const movAnio = C.movimientos.filter((m) => m.fecha && m.fecha.startsWith(anio));
    const ing = (rows) => sum(rows.filter((r) => r.tipo === 'Ingreso'), 'valor');
    const gas = (rows) => sum(rows.filter((r) => r.tipo === 'Gasto'), 'valor');
    const activos = C.empleados.filter((e) => e.estado !== 'Retirado');
    const pendientes = C.facturas.filter((f) => f.estado === 'Pendiente');
    const vencidas = pendientes.filter((f) => f.vencimiento && diasHasta(f.vencimiento) < 0);
    const campActivas = C.campanas.filter((c) => c.estado === 'Activa');
    const ultNom = nominas[0];
    const meses = ultimosMeses(12);
    const serie = (tipo) => meses.map((m) => sum(C.movimientos.filter((r) => r.tipo === tipo && r.fecha && r.fecha.startsWith(m)), 'valor'));

    const alertas = [];
    for (const c of C.contratos) if (c.fecha_fin && !CERRADO.includes(c.estado) && diasHasta(c.fecha_fin) <= 30) alertas.push([c.fecha_fin, `📝 Contrato «${c.titulo}» ${diasHasta(c.fecha_fin) < 0 ? 'vencido' : 'vence'} el ${fdate(c.fecha_fin)}`, '#/contratos']);
    for (const d of C.documentos) if (d.fecha_vencimiento && diasHasta(d.fecha_vencimiento) <= 30) alertas.push([d.fecha_vencimiento, `📁 Documento «${d.nombre}» vence el ${fdate(d.fecha_vencimiento)}`, '#/documentos']);
    for (const f of vencidas) alertas.push([f.vencimiento, `🧾 Cobro ${f.numero} vencido (${money(f.total)}) — ${refLabel('terceros', f.tercero_id)}`, '#/facturas']);
    for (const t of C.tareas) if (t.estado !== 'Hecha' && (!S.yo.empleado_id || !t.responsable_id || t.responsable_id === S.yo.empleado_id) && t.fecha_limite && diasHasta(t.fecha_limite) <= 7) alertas.push([t.fecha_limite, `✅ ${t.titulo} — ${diasHasta(t.fecha_limite) < 0 ? 'atrasada' : 'límite'} ${fdate(t.fecha_limite)}`, '#/tareas']);
    alertas.sort((a, b) => a[0].localeCompare(b[0]));
    const cumple = activos.filter((e) => e.fecha_nacimiento && e.fecha_nacimiento.slice(5, 7) === mes.slice(5));

    el.innerHTML = `
      <h1>Hola, ${esc(S.yo.nombre.split(' ')[0])} 👋</h1><p class="muted">Resumen de ${esc(S.config.razon_social)} · ${esc(fperiodo(mes))}</p>
      ${fl && fl.fechaSaldo && fl.primeraNegativa ? `<div class="alerta bad">💧 La caja proyectada quedaría en negativo la semana del <b>${esc(fdate(fl.primeraNegativa))}</b>. <a href="#/contabilidad/flujo">Ver flujo de caja</a></div>` : ''}
      ${fl && fl.fechaSaldo ? `<div class="kpis">${kpi('Caja hoy', money(fl.saldoHoy), 'Bancos + movimientos')}${kpi('Caja en 4 semanas', money(fl.semanas[3].final), '<a href="#/contabilidad/flujo">proyección</a>', fl.semanas[3].final >= 0 ? 'ok' : 'bad')}</div>` : ''}
      ${ur ? `<div class="kpis">
        ${kpi('Unity Ads hoy', usd(ur.hoy.usd), `≈ ${money(ur.hoy.usd * uni.trm)} · ${NUM.format(ur.hoy.vistas)} vistas`, 'ok')}
        ${kpi('Unity Ads ayer', usd(ur.ayer.usd), `eCPM ${ecpm(ur.ayer)}`)}
        ${kpi('Últimos 7 días', usd(ur.sem.usd), `≈ ${money(ur.sem.usd * uni.trm)}`)}
        ${kpi('Este mes', usd(ur.mes.usd), `≈ ${money(ur.mes.usd * uni.trm)} · <a href="#/juegos/unity">ver detalle</a>`)}
      </div><p class="small muted">🔄 Unity Ads: datos de ${esc(haceCuanto(uni.ultima_sync))}. Se actualiza solo cada hora; esta pantalla se refresca cada minuto.</p>` : ''}
      ${rt7 || (st && st.saldo) ? `<div class="kpis">
        ${rt7 ? kpi('Tienda del juego hoy', money(rt1.total), `${rt1.compras} compra(s) · ${rt1.compradores} jugador(es)`, 'ok') : ''}
        ${rt7 ? kpi('Tienda · 7 días', money(rt7.total), `ARPPU ${money(rt7.arppu)} · <a href="#/juegos/tienda">ver detalle</a>`) : ''}
        ${st && st.saldo ? kpi('Stripe disponible', fmtMonedas(Object.fromEntries(st.saldo.disponible.map((x) => [x.moneda, x.valor]))), `Pendiente: ${fmtMonedas(Object.fromEntries(st.saldo.pendiente.map((x) => [x.moneda, x.valor])))}${st.saldo.modo === 'prueba' ? ' · <b>modo prueba</b>' : ''}`) : ''}
      </div>` : ''}
      ${rj ? `<div class="kpis">
        ${rj.ultM ? kpi('Servidor ahora', rj.ultM.en_linea ? (rj.enLinea !== null && rj.enLinea !== undefined ? `${NUM.format(rj.enLinea)} en línea` : '🟢 En línea') : '🔴 Caído', rj.clave ? esc(rj.clave.replace(/_/g, ' ')) : '', rj.ultM.en_linea ? 'ok' : 'bad') : ''}
        ${rj.ult ? kpi('Jugadores activos', NUM.format(rj.ult.activos), `${esc(fdate(rj.ult.fecha))} · promedio 7 días ${NUM.format(rj.prom7)}`) : ''}
        ${Number.isFinite(rj.d1) ? kpi('Retención día 1', pct(rj.d1), 'Vuelven al día siguiente', rj.d1 >= 0.3 ? 'ok' : '') : ''}
        ${Number.isFinite(rj.d7) ? kpi('Retención día 7', pct(rj.d7), 'Siguen jugando a la semana', rj.d7 >= 0.1 ? 'ok' : '') : ''}
      </div>` : ''}
      ${pr ? `<div class="kpis">
        ${kpi('Instalaciones (7 días)', NUM.format(pr.inst), pr.ultimaFecha ? `Hasta el ${esc(fdate(pr.ultimaFecha))} · neto ${NUM.format(pr.inst - pr.desinst)}` : 'Sin datos aún', 'ok')}
        ${kpi('Dispositivos activos', pr.activos ? NUM.format(pr.activos) : '—', 'Google Play')}
        ${kpi('Calificación', pr.calificacion ? `${NUM.format(pr.calificacion)} ★` : '—', `${pr.resenas7} reseña(s) esta semana${pr.sinResp ? ` · ${pr.sinResp} sin responder` : ''}`)}
        ${kpi('Ventas en la app (7 días)', String(pr.pedidos), Object.entries(pr.porMoneda).map(([m, v]) => `${esc(m)} ${NUM.format(Math.round(v * 100) / 100)}`).join(' · ') || 'Sin ventas', '')}
      </div><p class="small muted">📱 Google Play: datos de ${esc(haceCuanto(gp.ultima_sync))}. Google publica los informes con 1 a 3 días de retraso. <a href="#/juegos/play">Ver detalle</a></p>` : ''}
      <div class="kpis">
        ${puede('contabilidad') ? kpi('Ingresos del mes', money(ing(movMes)), `Año: ${money(ing(movAnio))}`) + kpi('Gastos del mes', money(gas(movMes)), `Año: ${money(gas(movAnio))}`) + kpi('Resultado del mes', money(ing(movMes) - gas(movMes)), `Año: ${money(ing(movAnio) - gas(movAnio))}`, ing(movMes) - gas(movMes) >= 0 ? 'ok' : 'bad') : ''}
        ${puede('facturas') ? kpi('Cuentas por cobrar', money(sum(pendientes, 'total')), `${pendientes.length} pendiente(s) · ${vencidas.length} vencida(s)`) : ''}
        ${puede('empleados') ? kpi('Empleados activos', String(activos.length), `Salarios base: ${money(sum(activos, 'salario'))}`) : ''}
        ${puede('nomina') ? kpi('Última nómina', ultNom ? money(ultNom.totales.costoTotal) : '—', ultNom ? `${esc(fperiodo(ultNom.periodo))} · ${esc(ultNom.estado)}` : 'Sin liquidar') : ''}
        ${puede('marketing') ? kpi('Marketing activo', money(sum(campActivas, 'gastado')), `${campActivas.length} campaña(s) activa(s)`) : ''}
        ${puede('juegos') ? kpi('Juegos', String(C.juegos.length), `${C.juegos.filter((j) => j.estado === 'Publicado').length} publicado(s)`) : ''}
        ${puede('tareas') ? kpi(S.yo.empleado_id ? 'Mis tareas pendientes' : 'Tareas pendientes', String(C.tareas.filter((t) => t.estado !== 'Hecha' && (!S.yo.empleado_id || t.responsable_id === S.yo.empleado_id)).length)) : ''}
      </div>
      <div class="cols-2">
        ${puede('contabilidad') ? `<div class="card"><h2>Ingresos y gastos · últimos 12 meses</h2>
          ${graficoBarras(meses, [{ nombre: 'Ingresos', clase: 's1', valores: serie('Ingreso') }, { nombre: 'Gastos', clase: 's2', valores: serie('Gasto') }])}
          <p class="small muted">Pase el cursor sobre una barra para ver el valor. El detalle por cuenta está en Contabilidad → Estado de resultados.</p></div>` : ''}
        <div class="card"><h2>⚠️ Alertas y vencimientos</h2>
          ${alertas.length ? `<ul class="lista">${alertas.slice(0, 12).map((a) => `<li><a href="${a[2]}">${esc(a[1])}</a></li>`).join('')}</ul>` : '<p class="muted">Todo al día. No hay vencimientos en los próximos 30 días.</p>'}
          ${cumple.length ? `<h3 style="margin-top:16px">🎂 Cumpleaños del mes</h3><ul class="lista">${cumple.map((e) => `<li><span>${esc(e.nombres)} ${esc(e.apellidos)}</span><span class="muted">${esc(new Date(e.fecha_nacimiento + 'T00:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'long' }))}</span></li>`).join('')}</ul>` : ''}
        </div>
      </div>
      <div class="cols-2">
        ${puede('juegos') ? '' : '<!--'}<div class="card"><h2>🎮 Juegos</h2>${C.juegos.length ? `<ul class="lista">${C.juegos.map((j) => `<li><span><b>${esc(j.nombre)}</b> <span class="muted small">${esc(j.plataforma || '')} ${j.version ? 'v' + esc(j.version) : ''}</span></span><span>${badge(j.estado)}</span></li>`).join('')}</ul>` : '<p class="muted">Sin juegos registrados.</p>'}</div>${puede('juegos') ? '' : '-->'}
        ${puede('contabilidad') ? '' : '<!--'}<div class="card"><h2>📒 Últimos movimientos</h2>${C.movimientos.length ? `<ul class="lista">${C.movimientos.slice(0, 8).map((m) => `<li><span>${badge(m.tipo)} ${esc(m.descripcion)} <span class="muted small">${esc(fdate(m.fecha))}</span></span><span class="num">${money(m.valor)}</span></li>`).join('')}</ul>` : '<p class="muted">Registre ingresos y gastos en Contabilidad.</p>'}</div>${puede('contabilidad') ? '' : '-->'}
      </div>`;
  };

  // ───────────────────────── Contabilidad ─────────────────────────
  VISTAS.contabilidad = async (el, [sub = 'movimientos']) => {
    el.innerHTML = tabs(el, 'contabilidad', [['movimientos', 'Libro'], ['pagar', '📥 Cuentas por pagar'], ['reembolsos', '🧾 Reembolsos'], ['activos', '🖥️ Activos fijos'], ['flujo', '💧 Flujo de caja'], ['banco', '🏦 Banco'], ['stripe', '💳 Stripe'], ['presupuesto', '🎯 Presupuesto'], ['resultados', 'Estado de resultados'], ['impuestos', '🧮 Impuestos del mes']], sub) + '<div id="cv"></div>';
    const cv = $('#cv', el);
    if (sub === 'resultados') return estadoResultados(cv);
    if (sub === 'impuestos') return impuestos(cv);
    if (sub === 'pagar') return cuentasPagar(cv);
    if (sub === 'reembolsos') return vistaReembolsos(cv);
    if (sub === 'activos') return vistaActivos(cv);
    if (sub === 'banco') return importarBanco(cv);
    if (sub === 'stripe') return vistaStripe(cv);
    if (sub === 'flujo') return vistaFlujo(cv);
    if (sub === 'presupuesto') return presupuesto(cv);
    const ini = mesActual();
    await vistaRecurso(cv, 'movimientos', {
      toolbarExtra: `<label class="check small">Periodo <input type="month" id="per" value="${ini}" data-refiltrar></label><label class="check small"><input type="checkbox" id="todo" data-refiltrar> Todo</label><label class="check small"><input type="checkbox" id="sinconc" data-refiltrar> Sin conciliar</label><button id="diario" title="Libro diario a doble partida para el programa contable">📤 Exportar para el contador</button>`,
      filtrar: (rows, c) => {
        const per = $('#per', c), todo = $('#todo', c);
        const x = todo.checked || !per.value ? rows : rows.filter((r) => r.fecha && r.fecha.startsWith(per.value));
        return $('#sinconc', c).checked ? x.filter((r) => !r.conciliado) : x;
      },
      alMontar: (c, re, ed, filas) => $('#diario', c).addEventListener('click', () => exportarDiario(filas(), $('#todo', c).checked ? 'todo' : $('#per', c).value)),
      acciones: [
        { label: '📎', si: (r) => r.documento_id && puede('documentos'), fn: (r) => { window.location.href = `/api/documentos/${r.documento_id}/descargar`; } },
        { label: '📤 Soporte', edita: true, si: (r) => !r.documento_id && puede('documentos', 'editar'), fn: (r, re) => subirSoporte('movimientos', r, re) },
      ],
      resumen: (rows) => {
        const i = sum(rows.filter((r) => r.tipo === 'Ingreso'), 'valor'), g = sum(rows.filter((r) => r.tipo === 'Gasto'), 'valor');
        const ivaG = sum(rows.filter((r) => r.tipo === 'Ingreso'), 'iva'), ivaD = sum(rows.filter((r) => r.tipo === 'Gasto'), 'iva');
        return `<div class="kpis">${kpi('Ingresos', money(i))}${kpi('Gastos', money(g))}${kpi('Resultado', money(i - g), '', i - g >= 0 ? 'ok' : 'bad')}${kpi('IVA generado − descontable', money(ivaG - ivaD), `${money(ivaG)} − ${money(ivaD)}`)}</div>`;
      },
      extraCols: [
        { label: 'Origen', html: (r) => (r.origen && r.origen !== 'manual' ? `<span class="badge info">${esc(r.origen)}</span>` : '') },
        { label: '🏦', html: (r) => (r.conciliado ? '<span title="Conciliado con el banco">✓</span>' : ''), csv: (r) => (r.conciliado ? 'Sí' : 'No') },
      ],
    });
  };

  // Sube un archivo a Documentos y lo enlaza como soporte del registro
  function subirSoporte(recurso, row, re) {
    const m = modal('Adjuntar soporte', `<form class="grid" id="fs"><label><span>Archivo (factura, recibo, comprobante) <span class="req">*</span></span><input type="file" name="archivo" accept="image/*,application/pdf" required></label>
      <p class="small muted">Se guarda en Documentos (categoría Contable) y queda enlazado a este registro. En el celular puede tomar una foto del recibo.</p></form>`,
      { tam: 'sm', pie: '<button data-cerrar>Cancelar</button><button class="primary" id="fs-ok">Subir</button>' });
    $('#fs-ok', m.el).addEventListener('click', async () => {
      const file = $('#fs', m.el).archivo.files[0];
      if (!file) return toast('Seleccione un archivo', true);
      if (file.size > 15 * 1024 * 1024) return toast('El archivo supera 15 MB', true);
      try {
        const datos = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(file); });
        const d = await api('POST', '/api/documentos/subir', { nombre: `Soporte: ${row.descripcion || row.concepto || ''}`.slice(0, 280), categoria: 'Contable', archivo: { nombre: file.name, tipo: file.type, datos } });
        await api('PUT', `/api/r/${recurso}/${row.id}`, { documento_id: d.id });
        m.cerrar(); toast('Soporte adjuntado'); re();
      } catch (e) { fallo(e); }
    });
  }

  // Libro diario a doble partida (para importar en el programa del contador)
  async function exportarDiario(rows, etiqueta) {
    const ter = (id) => (S.opc.terceros || []).find((t) => t.id === id) || {};
    // [cuenta propia, nombre, código agrupador SAT (nivel mayor)]
    const caja = (r) => (r.medio_pago === 'Efectivo' ? ['1101', 'Caja', '101'] : ['1102', 'Bancos', '102']);
    const cta = (cat) => { const m = String(cat || '').match(/^(\d+)\s+(.*)$/); const c = m ? m[1] : ''; return [c, m ? m[2] : cat || '', c === '4201' ? '702' : c.startsWith('4') ? '401' : c === '7010' ? '701' : '601']; };
    const out = [];
    for (const r of [...rows].sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''))) {
      const t = ter(r.tercero_id), v = Number(r.valor) || 0, iva = Number(r.iva) || 0, ret = Number(r.retencion) || 0, neto = v + iva - ret;
      const comp = r.comprobante || `MOV-${r.id}`;
      const L = (c, d, cr) => out.push([r.fecha, comp, c[0], c[1], c[2], t.identificacion || '', t.nombre || '', r.descripcion, d ? Math.round(d * 100) / 100 : '', cr ? Math.round(cr * 100) / 100 : '']);
      if (r.tipo === 'Ingreso') {
        L(caja(r), neto, 0); if (ret) L(['1130', 'Impuestos retenidos por clientes (a favor)', '113'], ret, 0);
        L(cta(r.categoria), 0, v); if (iva) L(['2080', 'IVA trasladado cobrado', '208'], 0, iva);
      } else {
        L(cta(r.categoria), v, 0); if (iva) L(['1180', 'IVA acreditable pagado', '118'], iva, 0);
        if (ret) L(['2160', 'Impuestos retenidos por pagar (ISR / IVA)', '216'], 0, ret); L(caja(r), 0, neto);
      }
    }
    csv(`libro-diario-${etiqueta || 'todo'}.csv`, ['Fecha', 'Póliza', 'Cuenta', 'Nombre de la cuenta', 'Código agrupador SAT', 'RFC tercero', 'Tercero', 'Concepto', 'Cargo', 'Abono'], out);
    toast(`Exportadas ${out.length} líneas (débitos = créditos). Revíselas con su contador.`);
  }

  async function vistaFlujo(el) {
    const ed = puede('contabilidad', 'editar');
    el.innerHTML = `<div class="toolbar">
      ${ed ? '<form id="fs" class="toolbar" style="margin:0"><label class="check">Saldo hoy en bancos <input name="saldo" type="number" step="1" style="width:170px" required></label><button class="primary" type="submit">Actualizar</button></form>' : ''}
      <span class="grow"></span><label class="check small"><input type="checkbox" id="est" checked> Incluir estimados (promedios)</label>
      <label class="check small">Horizonte <select id="sem"><option value="5">5 semanas</option><option value="13" selected>13 semanas</option><option value="26">26 semanas</option></select></label></div><div id="fv"></div>`;
    const pintar = async () => {
      let d;
      try { d = await api('GET', `/api/flujo?semanas=${$('#sem', el).value}&estimados=${$('#est', el).checked ? 1 : 0}`); } catch (e) { return fallo(e); }
      if ($('#fs', el) && !$('#fs', el).saldo.value) $('#fs', el).saldo.placeholder = String(d.saldoInformado || '');
      const w = d.semanas;
      $('#fv', el).innerHTML = `${!d.fechaSaldo ? `<div class="alerta warn">Escriba arriba cuánto dinero hay hoy en las cuentas bancarias de la empresa. A partir de ahí el sistema suma y resta lo que ya registró y lo que viene.</div>` : ''}
        ${d.primeraNegativa ? `<div class="alerta bad">⚠️ Con lo previsto, la caja quedaría <b>en negativo la semana del ${esc(fdate(d.primeraNegativa))}</b> (mínimo ${money(d.minimo)}). Cobre lo pendiente, aplace pagos o prepare un respaldo.</div>` : d.fechaSaldo ? '<div class="alerta info">✅ Con lo previsto, la caja se mantiene positiva en todo el periodo.</div>' : ''}
        ${d.vencidos.length ? `<div class="alerta warn small">${d.vencidos.length} pago(s) o cobro(s) ya vencidos se cuentan en la primera semana.</div>` : ''}
        <div class="kpis">${kpi('Saldo hoy', money(d.saldoHoy), d.fechaSaldo ? `Informado el ${esc(fdate(d.fechaSaldo))} + movimientos del Libro` : 'Sin informar')}${kpi('En 4 semanas', money(w[Math.min(3, w.length - 1)].final), '', w[Math.min(3, w.length - 1)].final >= 0 ? 'ok' : 'bad')}${kpi(`Al final (${w.length} sem.)`, money(w[w.length - 1].final), '', w[w.length - 1].final >= 0 ? 'ok' : 'bad')}${kpi('Punto más bajo', money(d.minimo), '', d.minimo >= 0 ? '' : 'bad')}</div>
        <div class="card"><h2>Entradas y salidas por semana</h2>${graficoBarras(w.map((x) => x.desde), [{ nombre: 'Entradas', clase: 's1', valores: w.map((x) => x.entradas) }, { nombre: 'Salidas', clase: 's2', valores: w.map((x) => x.salidas) }], { titulo: 'Entradas y salidas de caja por semana', etiqueta: (x) => `${Number(x.slice(8))}/${Number(x.slice(5, 7))}`, periodo: (x) => `Semana del ${fdate(x)}`, cadaN: w.length > 13 ? 2 : 0 })}</div>
        <div class="tabla-wrap"><table><thead><tr><th>Semana</th><th class="num">Saldo inicial</th><th class="num">Entradas</th><th class="num">Salidas</th><th class="num">Saldo final</th><th></th></tr></thead><tbody>
        ${w.map((x, i) => `<tr><td>${esc(fdate(x.desde))} – ${esc(fdate(x.hasta))}</td><td class="num">${money(x.inicial)}</td><td class="num" style="color:var(--ok)">${money(x.entradas)}</td><td class="num" style="color:var(--bad)">${money(x.salidas)}</td><td class="num"><b style="color:var(--${x.final >= 0 ? 'text' : 'bad'})">${money(x.final)}</b></td><td>${x.items.length ? `<button class="sm" data-sem="${i}">Detalle (${x.items.length})</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <p class="small muted">Seguro: cobros y cuentas por pagar registrados, aguinaldo, prima vacacional y PTU pendientes, nómina (según la última liquidada), cuotas IMSS e INFONAVIT, ISR retenido e ISN (día 17 del mes siguiente). Estimado: promedio de los últimos 3 meses de ingresos de plataformas y de gastos habituales. Es una guía para decidir, no una garantía.</p>`;
      $$('[data-sem]', el).forEach((b) => b.addEventListener('click', () => {
        const x = w[Number(b.dataset.sem)];
        modal(`Semana del ${fdate(x.desde)}`, `<div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Concepto</th><th class="num">Valor</th></tr></thead><tbody>${x.items.map((i) => `<tr><td>${esc(fdate(i.fecha))}${i.vencido ? ' <span class="badge bad">vencido</span>' : ''}</td><td>${esc(i.concepto)} ${i.clase === 'estimado' ? '<span class="badge">estimado</span>' : ''}</td><td class="num" style="color:var(--${i.tipo === 'entrada' ? 'ok' : 'bad'})">${i.tipo === 'entrada' ? '+' : '−'} ${money(i.valor)}</td></tr>`).join('')}</tbody></table></div>`);
      }));
    };
    await pintar();
    $('#est', el).addEventListener('change', pintar);
    $('#sem', el).addEventListener('change', pintar);
    $('#fs', el)?.addEventListener('submit', async (e) => { e.preventDefault(); try { await api('PUT', '/api/flujo/saldo', { saldo: e.target.saldo.value }); e.target.saldo.value = ''; toast('Saldo actualizado'); pintar(); } catch (err) { fallo(err); } });
  }

  async function vistaStripe(el) {
    const d = await api('GET', '/api/ventas/stripe?dias=400');
    if (!d.configurado && !d.movimientos.length) {
      el.innerHTML = `<div class="card"><h2>💳 Stripe</h2><p>Aún no está conectado. ${S.yo.admin ? 'Configúrelo en <a href="#/configuracion/integraciones">Configuración → Integraciones</a> con una clave restringida de solo lectura.' : 'Pídale al administrador que lo configure.'}</p></div>`;
      return;
    }
    const TIPOS = { charge: 'Venta', payment: 'Venta', refund: 'Reembolso', payment_refund: 'Reembolso', payout: 'Transferencia a su banco', stripe_fee: 'Comisión Stripe', fee: 'Comisión Stripe', adjustment: 'Ajuste', dispute: 'Disputa (contracargo)', dispute_reversal: 'Disputa ganada', transfer: 'Transferencia' };
    el.innerHTML = `<div class="toolbar"><label class="check">Periodo <select id="dias"><option value="7">7 días</option><option value="30" selected>30 días</option><option value="90">90 días</option><option value="365">12 meses</option></select></label><span class="grow"></span>
      <span class="small muted">Datos de ${esc(haceCuanto(d.ultima_sync))}${d.saldo && d.saldo.modo === 'prueba' ? ' · <b>MODO PRUEBA</b> (clave rk_test_)' : ''}</span>${S.yo.admin ? '<button id="sync">🔄 Sincronizar ahora</button>' : ''}</div>
      ${d.error ? `<div class="alerta bad">${esc(d.error)}</div>` : ''}${d.avisos.length ? `<div class="alerta warn small">${d.avisos.map(esc).join('<br>')}</div>` : ''}<div id="sv"></div>`;
    let mostrar = 50;
    const nombreTipo = (x) => TIPOS[x.categoria] || TIPOS[x.tipo] || x.tipo;
    const pintar = () => {
      const n = Number($('#dias', el).value), desde = diasAtras(n - 1);
      const rows = d.movimientos.filter((x) => x.fecha >= desde);
      const filtro = $('#ftipo', el) ? $('#ftipo', el).value : '';
      const tabla = filtro ? rows.filter((x) => nombreTipo(x) === filtro) : rows;
      const ventas = rows.filter((x) => ['charge', 'payment'].includes(x.categoria)), reemb = rows.filter((x) => ['refund', 'payment_refund'].includes(x.categoria)), payouts = rows.filter((x) => x.categoria === 'payout' || x.tipo === 'payout');
      const fechas = Array.from({ length: n }, (_, i) => diasAtras(n - 1 - i));
      const serie = fechas.map((f) => ventas.filter((x) => x.fecha === f).reduce((a, x) => a + (aCOP(x.bruto, x.moneda, d.trm) || 0), 0));
      $('#sv', el).innerHTML = `<div class="kpis">
          ${d.saldo ? kpi('Saldo disponible', fmtMonedas(Object.fromEntries(d.saldo.disponible.map((x) => [x.moneda, x.valor]))), `Pendiente: ${fmtMonedas(Object.fromEntries(d.saldo.pendiente.map((x) => [x.moneda, x.valor])))}`, 'ok') : ''}
          ${kpi('Ventas', fmtMonedas(porMoneda(ventas, 'bruto')), `${ventas.length} pago(s)`)}
          ${kpi('Reembolsos', fmtMonedas(porMoneda(reemb, 'bruto')), `${reemb.length} reembolso(s)`, reemb.length ? 'bad' : '')}
          ${kpi('Comisiones de Stripe', fmtMonedas(porMoneda(rows, 'comision')), ventas.length ? `${pct(sum(ventas, 'comision') / (sum(ventas, 'bruto') || 1))} de las ventas` : '')}
          ${kpi('Enviado a su banco', fmtMonedas(Object.fromEntries(Object.entries(porMoneda(payouts, 'bruto')).map(([m, v]) => [m, -v]))), `${payouts.length} transferencia(s)`)}
        </div>
        ${ventas.length ? `<div class="card"><h2>Ventas por día (en pesos)</h2>${graficoBarras(fechas, [{ nombre: 'Ventas', clase: 's1', valores: serie }], { titulo: 'Ventas diarias en Stripe', etiqueta: (x) => String(Number(x.slice(8))), periodo: fdate, cadaN: n > 31 ? Math.ceil(n / 15) : n > 14 ? 2 : 0 })}<p class="small muted">USD convertidos con la TRM ${esc(NUM.format(d.trm))}. Las transferencias a su banco no son ingresos (es su propio dinero moviéndose): al importar el extracto del banco, no las cree como ingreso.</p></div>` : ''}
        <div class="toolbar"><h2 style="margin:0">Movimientos</h2><span class="grow"></span><select id="ftipo" aria-label="Tipo"><option value="">Todos los tipos</option>${[...new Set(rows.map(nombreTipo))].sort().map((t2) => `<option ${t2 === filtro ? 'selected' : ''}>${esc(t2)}</option>`).join('')}</select><button id="sexp">⬇️ Exportar</button></div>
        <div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Descripción</th><th class="num">Bruto</th><th class="num">Comisión</th><th class="num">Neto</th><th>Disponible</th></tr></thead><tbody>
        ${tabla.slice(0, mostrar).map((x) => `<tr><td>${esc(fdate(x.fecha))}</td><td>${esc(nombreTipo(x))}</td><td class="small">${esc(x.descripcion)}</td><td class="num">${esc(x.moneda)} ${NUM.format(x.bruto)}</td><td class="num">${x.comision ? NUM.format(x.comision) : ''}</td><td class="num"><b>${NUM.format(x.neto)}</b></td><td class="small">${x.estado === 'pending' ? `<span class="badge warn">${esc(fdate(x.disponible))}</span>` : '<span class="badge ok">Sí</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Sin movimientos en este periodo.</td></tr>'}</tbody></table></div>
        ${tabla.length > mostrar ? `<div class="toolbar" style="margin-top:10px"><button id="smas">Mostrar 50 más</button><span class="small muted">Mostrando ${mostrar} de ${tabla.length}</span></div>` : ''}`;
      $('#ftipo', el).addEventListener('change', () => { mostrar = 50; pintar(); });
      $('#smas', el)?.addEventListener('click', () => { mostrar += 50; pintar(); });
      $('#sexp', el).addEventListener('click', () => csv(`stripe-${hoy()}.csv`, ['Fecha', 'Tipo', 'Descripción', 'Moneda', 'Bruto', 'Comisión', 'Neto', 'Estado', 'Disponible el', 'ID'],
        tabla.map((x) => [x.fecha, nombreTipo(x), x.descripcion, x.moneda, x.bruto, x.comision, x.neto, x.estado, x.disponible, x.id])));
    };
    pintar();
    $('#dias', el).addEventListener('change', () => { mostrar = 50; pintar(); });
    $('#sync', el)?.addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Sincronizando…';
      try { const r = await api('POST', '/api/ventas/sincronizar', {}); if (r.stripe && !r.stripe.ok) toast(r.stripe.error, true); else toast(`Stripe: ${r.stripe ? r.stripe.movimientos : 0} movimientos`); } catch (err) { fallo(err); }
      router();
    });
  }

  function cuentasPagar(el) {
    return vistaRecurso(el, 'cuentas_pagar', {
      resumen: (rows) => {
        const p = rows.filter((x) => x.estado === 'Pendiente'), v = p.filter((x) => x.vencimiento && diasHasta(x.vencimiento) < 0), s7 = p.filter((x) => x.vencimiento && diasHasta(x.vencimiento) >= 0 && diasHasta(x.vencimiento) <= 7);
        return `<div class="kpis">${kpi('Por pagar', money(sum(p, 'total')), `${p.length} factura(s)`)}${kpi('Vencidas', money(sum(v, 'total')), `${v.length} factura(s)`, v.length ? 'bad' : '')}${kpi('Vencen en 7 días', money(sum(s7, 'total')), `${s7.length} factura(s)`)}</div>
          <div class="alerta info small">Al marcar una factura como <b>Pagada</b>, el gasto (con su IVA y retención) se registra en el Libro.</div>`;
      },
      acciones: [
        { label: '✔ Pagada', edita: true, si: (x) => x.estado === 'Pendiente', fn: async (x, re) => { try { await api('PUT', `/api/r/cuentas_pagar/${x.id}`, { estado: 'Pagada' }); toast('Pago registrado en el Libro'); re(); } catch (e) { fallo(e); } } },
        { label: '📎', si: (x) => x.documento_id && puede('documentos'), fn: (x) => { window.location.href = `/api/documentos/${x.documento_id}/descargar`; } },
        { label: '📤 Factura', edita: true, si: (x) => !x.documento_id && puede('documentos', 'editar'), fn: (x, re) => subirSoporte('cuentas_pagar', x, re) },
      ],
    });
  }

  // ─── Reembolsos de gastos a trabajadores ───
  function vistaReembolsos(el) {
    const estado = (x, est, msg) => async (r, re) => { try { await api('PUT', `/api/r/reembolsos/${r.id}`, { estado: est }); toast(msg); re(); } catch (e) { fallo(e); } };
    return vistaRecurso(el, 'reembolsos', {
      resumen: (rows) => {
        const sol = rows.filter((x) => x.estado === 'Solicitado'), apr = rows.filter((x) => x.estado === 'Aprobado'), sinCfdi = rows.filter((x) => x.estado !== 'Rechazado' && !x.folio_fiscal);
        return `<div class="kpis">${kpi('Por revisar', money(sum(sol, 'monto')), `${sol.length} solicitud(es)`, sol.length ? 'warn' : '')}${kpi('Aprobados por pagar', money(sum(apr, 'monto')), `${apr.length} reembolso(s)`)}${kpi('Sin CFDI', String(sinCfdi.length), 'no deducibles', sinCfdi.length ? 'warn' : '')}</div>
          <div class="alerta info small">Los trabajadores piden reembolsos desde <b>Mi portal</b>. Para que el gasto sea deducible, el CFDI debe estar a nombre de la empresa (RFC ${esc(S.config.nit || '—')}) y, si pasa de $2,000, no debe pagarse en efectivo. Al marcarlo como <b>Pagado</b> se registra el gasto en el Libro.</div>`;
      },
      extraCols: [{ label: 'CFDI', html: (x) => (x.folio_fiscal ? '<span class="badge ok">Sí</span>' : '<span class="badge warn">Falta</span>'), csv: (x) => x.folio_fiscal || '' }],
      acciones: [
        { label: '✔ Aprobar', edita: true, si: (x) => x.estado === 'Solicitado', fn: estado(0, 'Aprobado', 'Reembolso aprobado') },
        { label: '✖ Rechazar', edita: true, si: (x) => x.estado === 'Solicitado', fn: async (r, re) => {
          const m = modal('Rechazar reembolso', `<form class="grid" id="fr"><label><span>Motivo (lo verá el trabajador)</span><textarea name="nota" maxlength="500" required placeholder="Ej.: falta la factura a nombre de la empresa"></textarea></label></form>`, { tam: 'sm', pie: '<button data-cerrar>Cancelar</button><button class="danger" id="fr-ok">Rechazar</button>' });
          $('#fr-ok', m.el).addEventListener('click', async () => { try { await api('PUT', `/api/r/reembolsos/${r.id}`, { estado: 'Rechazado', nota: $('#fr', m.el).nota.value }); m.cerrar(); toast('Reembolso rechazado'); re(); } catch (e) { fallo(e); } });
        } },
        { label: '💸 Pagado', edita: true, si: (x) => x.estado === 'Aprobado', fn: estado(0, 'Pagado', 'Pago registrado en el Libro') },
        { label: '📎', si: (x) => x.documento_id && puede('documentos'), fn: (x) => { window.location.href = `/api/documentos/${x.documento_id}/descargar`; } },
      ],
    });
  }

  // ─── Activos fijos ───
  function cartaResponsiva(a, e) {
    const c = S.config, lugar = lugarEmpresa() || '________';
    const nombre = e ? `${e.nombres} ${e.apellidos}` : '________________';
    return `<h2 style="text-align:center">CARTA RESPONSIVA DE EQUIPO DE TRABAJO</h2>
      <p style="text-align:right">${esc(lugar)}, a ${esc(flarga(a.fecha_asignacion || hoy()))}</p>
      <p>Yo, <b>${esc(nombre)}</b>${e && e.documento ? `, con CURP ${esc(e.documento)}` : ''}, ${e && e.cargo ? `en mi puesto de ${esc(e.cargo)}, ` : ''}hago constar que recibí de <b>${esc(c.razon_social)}</b> (RFC ${esc(c.nit || '________')}) el siguiente bien, propiedad de la empresa, en buen estado y funcionando:</p>
      <table><tbody><tr><td><b>Bien</b></td><td>${esc(a.nombre)}</td></tr><tr><td><b>Marca y modelo</b></td><td>${esc(a.marca_modelo || '—')}</td></tr><tr><td><b>Número de serie</b></td><td>${esc(a.numero_serie || '—')}</td></tr>
        <tr><td><b>Valor de referencia</b></td><td>${money(a.costo)} más IVA</td></tr>${a.notas ? `<tr><td><b>Accesorios / observaciones</b></td><td>${esc(a.notas)}</td></tr>` : ''}</tbody></table>
      <p>Me comprometo a:</p>
      <ol><li>Usarlo exclusivamente para las actividades de mi trabajo y con el debido cuidado (art. 134, fr. VI, de la Ley Federal del Trabajo).</li>
        <li>No prestarlo, venderlo ni instalar en él programas sin licencia, y respetar la confidencialidad de la información que contenga.</li>
        <li>Avisar de inmediato a la empresa en caso de falla, daño, robo o extravío; en caso de robo, presentar la denuncia ante el Ministerio Público.</li>
        <li>Devolverlo en el estado en que lo recibí, salvo el desgaste normal por su uso, cuando la empresa lo solicite o al terminar la relación de trabajo.</li></ol>
      <p>Si el bien se pierde o daña por mi culpa, acepto que su costo pueda descontarse de mi salario en los términos y con los límites del artículo 110, fracción I, de la Ley Federal del Trabajo.</p>
      <div style="display:flex;justify-content:space-around;margin-top:70px;text-align:center"><div>______________________________<br>${esc(nombre)}<br>Recibe</div><div>______________________________<br>${esc(c.representante || 'Por la empresa')}<br>Entrega</div></div>`;
  }

  async function vistaActivos(el) {
    const anio = Number(hoy().slice(0, 4));
    let dep;
    try { dep = await api('GET', `/api/activos/depreciacion?anio=${anio}`); } catch (e) { return fallo(e); }
    const porId = Object.fromEntries(dep.activos.map((a) => [a.id, a]));
    return vistaRecurso(el, 'activos', {
      resumen: (rows) => {
        const t = dep.totales, vivos = rows.filter((x) => x.estado !== 'Dado de baja');
        return `<div class="kpis">${kpi('Activos en uso', String(vivos.length), `${vivos.filter((x) => x.empleado_id).length} asignados a trabajadores`)}${kpi('Inversión (MOI)', money(t.moi), t.noDeducible ? `${money(t.noDeducible)} arriba del tope de autos` : '')}
          ${kpi(`Depreciación deducible ${anio}`, money(t.deduccionAnio), 'al cierre del año', 'ok')}${kpi('Por deducir después', money(t.pendienteAlCierre))}</div>
          <details class="card"><summary><b>Depreciación fiscal ${anio}</b> (arts. 31 a 36 LISR)</summary><div class="tabla-wrap"><table><thead><tr><th>Bien</th><th class="num">Tasa</th><th class="num">MOI</th><th class="num">Mensual</th><th class="num">Deducción ${anio}</th><th class="num">Acumulada</th><th class="num">Pendiente</th></tr></thead><tbody>
            ${dep.activos.map((a) => `<tr><td>${esc(a.nombre)}${a.estado === 'Dado de baja' ? ' <span class="badge">baja</span>' : ''}</td><td class="num">${a.tasa} %</td><td class="num">${money(a.moi)}</td><td class="num">${money(a.mensual)}</td><td class="num"><b>${money(a.deduccionAnio)}</b></td><td class="num">${money(a.acumuladaAlCierre)}</td><td class="num">${money(a.pendienteAlCierre)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Sin activos.</td></tr>'}</tbody></table></div>
            <p class="small muted">Se deprecia desde el mes siguiente a la compra, por meses completos. Automóviles: el monto deducible es de hasta $175,000. Al dar de baja un bien, lo pendiente se deduce en ese mes. Dé la deducción anual a su contador para la declaración anual.</p></details>`;
      },
      extraCols: [{ label: 'Valor fiscal hoy', num: true, html: (x) => (porId[x.id] ? money(porId[x.id].valorFiscalHoy) : '—'), csv: (x) => (porId[x.id] ? porId[x.id].valorFiscalHoy : '') }],
      acciones: [
        { label: '📄 Responsiva', si: (x) => x.empleado_id, fn: async (x) => { await cargarOpc('empleados'); const e = (S.opc.empleados || []).find((y) => y.id === x.empleado_id); vistaPrevia(`Carta responsiva: ${x.nombre}`, cartaResponsiva(x, e)); } },
        { label: '📎', si: (x) => x.documento_id && puede('documentos'), fn: (x) => { window.location.href = `/api/documentos/${x.documento_id}/descargar`; } },
        { label: '📤 Factura', edita: true, si: (x) => !x.documento_id && puede('documentos', 'editar'), fn: (x, re) => subirSoporte('activos', x, re) },
      ],
    });
  }

  // ─── Extracto bancario ───
  function numeroBanco(t) {
    let s2 = String(t || '').replace(/[^\d,.\-()]/g, '');
    const neg = /^\(.*\)$/.test(s2) || s2.includes('-');
    s2 = s2.replace(/[()\-]/g, '');
    const uc = s2.lastIndexOf(','), up = s2.lastIndexOf('.');
    if (uc > -1 && up > -1) s2 = uc > up ? s2.replace(/\./g, '').replace(',', '.') : s2.replace(/,/g, '');
    else if (uc > -1) s2 = /,\d{3}$/.test(s2) && !/,\d{3},\d{1,2}$/.test(s2) ? s2.replace(/,/g, '') : s2.replace(',', '.');
    else if (up > -1 && /\.\d{3}$/.test(s2) && (s2.match(/\./g) || []).length >= 1 && !/\.\d{1,2}$/.test(s2)) s2 = s2.replace(/\./g, '');
    const n = Number(s2);
    return Number.isFinite(n) ? (neg ? -n : n) : NaN;
  }
  function fechaBanco(t) {
    const x = String(t || '').trim();
    let m = x.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = x.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    return '';
  }
  function leerCSV(txt) {
    const linea1 = txt.split(/\r?\n/)[0] || '';
    const sep = [';', ',', '\t', '|'].map((c) => [c, linea1.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const filas = []; let fila = [], campo = '', q = false;
    for (let i = 0; i < txt.length; i++) {
      const c = txt[i];
      if (q) { if (c === '"' && txt[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') q = false; else campo += c; }
      else if (c === '"') q = true;
      else if (c === sep) { fila.push(campo.trim()); campo = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && txt[i + 1] === '\n') i++; fila.push(campo.trim()); campo = ''; if (fila.some((x) => x)) filas.push(fila); fila = []; }
      else campo += c;
    }
    fila.push(campo.trim()); if (fila.some((x) => x)) filas.push(fila);
    return filas;
  }
  const PALABRAS = [[/google|play/i, '4102', '6112'], [/unity/i, '4103', '6113'], [/stripe/i, '4102', '7010'],
    [/n[oó]mina|sueldo|salario/i, null, '6101'], [/imss|infonavit|sua\b|sipare|afore|sar\b/i, null, '6102'], [/impuesto sobre n[oó]mina|\bisn\b|finanzas|tesorer[ií]a/i, null, '6103'],
    [/\bsat\b|isr|iva|impuesto|predial|tenencia|derechos/i, null, '6105'], [/renta|arrendamiento/i, null, '6106'],
    [/telmex|totalplay|izzi|megacable|telcel|at&t|internet|\bcfe\b|luz|agua|hosting|aws|digitalocean|hetzner|google cloud|azure/i, null, '6108'],
    [/meta|facebook|tiktok|ads|publicidad/i, null, '6113'], [/comisi[oó]n|anualidad|manejo de cuenta|intereses|iva comisi/i, '4201', '7010'],
    [/adobe|microsoft|apple|steam|software|licencia|asset|github|figma/i, null, '6111'], [/notar|abogad|legal/i, null, '6109'], [/honorarios|contador|asesor/i, null, '6104']];
  const adivinar = (desc, tipo) => { for (const [re, ci, cg] of PALABRAS) if (re.test(desc)) { const c = tipo === 'Ingreso' ? ci : cg; if (c) return cta(c); } return tipo === 'Ingreso' ? cta('4299') : cta('6199'); };

  async function importarBanco(el) {
    await cargar('movimientos');
    const ed = puede('contabilidad', 'editar');
    el.innerHTML = `<div class="card"><h2>🏦 Importar extracto bancario</h2>
      <p>Descargue el extracto de su banca en línea en formato <b>CSV o Excel guardado como CSV</b> (BBVA, Banorte, Santander, Banamex, HSBC, Nu, Mercado Pago… todos lo permiten). El sistema compara cada línea con el Libro: lo que coincide se marca como <b>conciliado</b> y lo que falta se puede crear con un clic.</p>
      <div class="toolbar"><input type="file" id="ext" accept=".csv,.txt,text/csv"><label class="check small"><input type="checkbox" id="cab" checked> La primera fila son títulos</label></div><div id="map"></div><div id="prev"></div></div>`;
    let filas = [];
    const f = $('#ext', el);
    f.addEventListener('change', async () => {
      const file = f.files[0]; if (!file) return;
      const buf = await file.arrayBuffer();
      let txt = new TextDecoder('utf-8').decode(buf);
      if (txt.includes('\ufffd')) txt = new TextDecoder('windows-1252').decode(buf);
      filas = leerCSV(txt.replace(/^\ufeff/, ''));
      if (filas.length < 2) return toast('El archivo no tiene filas', true);
      mapear();
    });
    $('#cab', el).addEventListener('change', () => filas.length && mapear());
    function mapear() {
      const cab = $('#cab', el).checked ? filas[0] : filas[0].map((_, i) => `Columna ${i + 1}`);
      const guess = (re) => cab.findIndex((h) => re.test(h));
      const sel = (id, l, idx, opc = false) => `<label><span>${l}</span><select id="${id}">${opc ? '<option value="-1">— No aplica —</option>' : ''}${cab.map((h, i) => `<option value="${i}" ${i === idx ? 'selected' : ''}>${esc(h || `Columna ${i + 1}`)}</option>`).join('')}</select></label>`;
      const iDeb = guess(/d[eé]bito|cargo|retiro|salida/i), iCre = guess(/cr[eé]dito|abono|dep[oó]sito|entrada/i);
      $('#map', el).innerHTML = `<form class="form-grid" style="margin:12px 0">${sel('c-f', 'Columna de fecha', Math.max(0, guess(/fecha|date/i)))}${sel('c-d', 'Columna de descripción', Math.max(0, guess(/desc|concepto|detalle|referencia|movimiento/i)))}
        ${sel('c-v', 'Valor (con signo: + entra, − sale)', iDeb >= 0 && iCre >= 0 ? -1 : guess(/valor|monto|importe|amount/i), true)}${sel('c-deb', 'O bien: columna de débitos (salidas)', iDeb, true)}${sel('c-cre', 'Columna de créditos (entradas)', iCre, true)}
        <div class="wide"><button type="button" class="primary" id="ver">Revisar movimientos</button></div></form>`;
      $('#ver', el).addEventListener('click', revisar);
    }
    function revisar() {
      const g = (id) => Number($('#' + id, el).value);
      const [cf, cd, cv, cdb, ccr] = ['c-f', 'c-d', 'c-v', 'c-deb', 'c-cre'].map(g);
      const datos = ($('#cab', el).checked ? filas.slice(1) : filas).map((r, i) => {
        let v = cv >= 0 ? numeroBanco(r[cv]) : (numeroBanco(r[ccr]) || 0) - Math.abs(numeroBanco(r[cdb]) || 0);
        return { i, fecha: fechaBanco(r[cf]), descripcion: (r[cd] || '').slice(0, 300), valor: v };
      }).filter((x) => x.fecha && Number.isFinite(x.valor) && x.valor !== 0);
      if (!datos.length) return toast('No se reconocieron filas. Revise las columnas elegidas.', true);
      const usados = new Set();
      for (const d of datos) {
        const tipo = d.valor > 0 ? 'Ingreso' : 'Gasto', monto = Math.abs(d.valor);
        const c = S.cache.movimientos.find((m) => !usados.has(m.id) && m.tipo === tipo && Math.abs(diasHasta(m.fecha) - diasHasta(d.fecha)) <= 5
          && [Number(m.valor) + (Number(m.iva) || 0) - (Number(m.retencion) || 0), Number(m.valor)].some((x) => Math.abs(x - monto) < 1));
        d.tipo = tipo; d.monto = monto;
        if (c) { usados.add(c.id); d.match = c; } else d.categoria = adivinar(d.descripcion, tipo);
      }
      const nuevos = datos.filter((d) => !d.match), coinc = datos.filter((d) => d.match);
      const opciones = (d) => def('movimientos').fields.find((x) => x.k === 'categoria').groups[d.tipo].map((o) => `<option ${o === d.categoria ? 'selected' : ''}>${esc(o)}</option>`).join('');
      $('#prev', el).innerHTML = `<div class="kpis">${kpi('Líneas del extracto', String(datos.length))}${kpi('Ya están en el Libro', String(coinc.length), `${coinc.filter((d) => d.match.conciliado).length} ya conciliadas`, 'ok')}${kpi('Faltan en el Libro', String(nuevos.length), '', nuevos.length ? 'bad' : '')}</div>
        <div class="tabla-wrap"><table><thead><tr><th>${ed ? '<input type="checkbox" id="todos" checked aria-label="Todos">' : ''}</th><th>Fecha</th><th>Descripción del banco</th><th class="num">Valor</th><th>En el Libro</th></tr></thead><tbody>
        ${datos.map((d) => `<tr data-i="${d.i}"><td>${d.match || !ed ? '' : `<input type="checkbox" class="crear" ${esTransferenciaStripe(d.descripcion, d.tipo) ? '' : 'checked'}>`}</td><td>${esc(fdate(d.fecha))}</td><td>${esc(d.descripcion)}</td><td class="num" style="color:var(--${d.valor > 0 ? 'ok' : 'bad'})">${money(d.valor)}</td>
          <td>${d.match ? `<span class="badge ok">✓ Coincide</span> <span class="small muted">${esc(d.match.descripcion)}</span>` : ed ? `<select class="cat" style="min-width:220px">${opciones(d)}</select>${esTransferenciaStripe(d.descripcion, d.tipo) ? '<br><span class="small badge warn">Transferencia de Stripe: ya está registrada desde Stripe, no la cree</span>' : ''}` : '<span class="badge warn">Falta</span>'}</td></tr>`).join('')}</tbody></table></div>
        ${ed ? '<div class="toolbar" style="margin-top:12px"><button class="primary" id="aplicar">✔ Conciliar y crear los marcados</button><span class="small muted">Se marcan como conciliados los que coinciden y se crean en el Libro los que tengan la casilla.</span></div>' : ''}`;
      $('#todos', el)?.addEventListener('change', (e) => $$('.crear', el).forEach((c) => { c.checked = e.target.checked; }));
      $('#aplicar', el)?.addEventListener('click', async () => {
        const crear = [];
        for (const tr of $$('#prev tbody tr', el)) {
          const d = datos.find((x) => x.i === Number(tr.dataset.i));
          if (!d.match && $('.crear', tr)?.checked) crear.push({ fecha: d.fecha, tipo: d.tipo, categoria: $('.cat', tr).value, descripcion: d.descripcion, valor: d.monto });
        }
        try { const r = await api('POST', '/api/contable/banco', { crear, conciliar: coinc.map((d) => d.match.id) }); toast(`${r.creados} creado(s), ${r.conciliados} conciliado(s)`); importarBanco(el); } catch (e) { fallo(e); }
      });
    }
  }

  // ─── Presupuesto vs. real ───
  async function presupuesto(el) {
    await cargar('movimientos', 'presupuestos');
    const anios = [...new Set([new Date().getFullYear(), ...S.cache.presupuestos.map((x) => x.anio)])].sort().reverse();
    el.innerHTML = `<div class="card"><div class="toolbar"><h2 style="margin:0">Presupuesto vs. real</h2><span class="grow"></span><label class="check">Año <select id="pa">${anios.map((a) => `<option>${a}</option>`).join('')}</select></label></div><div id="pr"></div></div><div id="plist"></div>`;
    const pintar = () => {
      const a = Number($('#pa', el).value), mesHoy = new Date().getFullYear() === a ? new Date().getMonth() + 1 : 12;
      const lineas = S.cache.presupuestos.filter((x) => x.anio === a);
      if (!lineas.length) { $('#pr', el).innerHTML = `<p class="muted">No hay presupuesto para ${a}. ${puede('contabilidad', 'editar') ? 'Agregue líneas abajo con «Nuevo» (por ejemplo: 5195 Publicidad y marketing, $2.000.000 al mes).' : ''}</p>`; return; }
      const real = (cat, m) => sum(S.cache.movimientos.filter((x) => x.categoria === cat && (x.fecha || '').startsWith(`${a}-${String(m).padStart(2, '0')}`)), 'valor');
      const celda = (pres, r, ing) => { const u = pres ? r / pres : 0; const mal = ing ? u < 0.9 : u > 1; return `<td class="num" title="${esc(money(r))} de ${esc(money(pres))}">${pres || r ? `<span style="color:var(--${mal ? 'bad' : 'ok'})">${pct(u)}</span>` : ''}</td>`; };
      $('#pr', el).innerHTML = `<p class="small muted">Porcentaje ejecutado cada mes. En gastos, rojo = se pasó del presupuesto; en ingresos, rojo = no llegó al 90 %. Pase el cursor para ver los valores.</p>
        <div class="tabla-wrap"><table><thead><tr><th>Cuenta</th><th class="num">Mensual</th>${MES_CORTO.slice(0, mesHoy).map((m) => `<th class="num">${m}</th>`).join('')}<th class="num">Acumulado</th></tr></thead><tbody>
        ${lineas.map((l) => { const ing = l.categoria.startsWith('4'); const tot = Array.from({ length: mesHoy }, (_, i) => real(l.categoria, i + 1)).reduce((x, y) => x + y, 0); const pres = l.valor_mensual * mesHoy;
          return `<tr><td>${esc(l.categoria)}</td><td class="num">${money(l.valor_mensual)}</td>${Array.from({ length: mesHoy }, (_, i) => celda(l.valor_mensual, real(l.categoria, i + 1), ing)).join('')}<td class="num"><b>${money(tot)}</b> / ${money(pres)}</td></tr>`; }).join('')}</tbody></table></div>`;
    };
    pintar();
    $('#pa', el).addEventListener('change', pintar);
    await vistaRecurso($('#plist', el), 'presupuestos', { alNuevo: (re) => abrirFormulario('presupuestos', null, () => presupuesto(el), { anio: Number($('#pa', el).value) }), alEditar: (r) => abrirFormulario('presupuestos', r, () => presupuesto(el)) });
  }

  async function estadoResultados(el) {
    await cargar('movimientos');
    const anios = [...new Set([mesActual().slice(0, 4), ...S.cache.movimientos.map((m) => (m.fecha || '').slice(0, 4)).filter(Boolean)])].sort().reverse();
    el.innerHTML = `<div class="toolbar"><label class="check">Año <select id="anio">${anios.map((a) => `<option>${a}</option>`).join('')}</select></label><span class="grow"></span><button id="imp">🖨️ Imprimir</button><button id="exp">⬇️ Exportar</button></div><div id="er"></div>`;
    const calc = () => {
      const a = $('#anio', el).value;
      const rows = S.cache.movimientos.filter((m) => (m.fecha || '').startsWith(a));
      const mat = (tipo) => {
        const cats = {};
        for (const r of rows.filter((x) => x.tipo === tipo)) {
          const c = (cats[r.categoria] ||= Array(12).fill(0));
          c[Number(r.fecha.slice(5, 7)) - 1] += Number(r.valor) || 0;
        }
        return Object.entries(cats).sort((x, y) => x[0].localeCompare(y[0]));
      };
      return { a, ing: mat('Ingreso'), gas: mat('Gasto') };
    };
    const tot = (m) => Array.from({ length: 12 }, (_, i) => m.reduce((s, [, v]) => s + v[i], 0));
    const pintar = () => {
      const { a, ing, gas } = calc();
      const ti = tot(ing), tg = tot(gas), ut = ti.map((v, i) => v - tg[i]);
      const fila = (nom, v, cls = '') => `<tr class="${cls}"><td>${esc(nom)}</td>${v.map((x) => `<td class="num">${x ? money(x) : '—'}</td>`).join('')}<td class="num"><b>${money(v.reduce((s, x) => s + x, 0))}</b></td></tr>`;
      const html = `<h2>Estado de resultados ${esc(a)}</h2><p class="muted small">${esc(S.config.razon_social)} · RFC ${esc(S.config.nit)} · Base: movimientos registrados (criterio de caja)</p>
        <div class="tabla-wrap"><table><thead><tr><th>Cuenta</th>${MES_CORTO.map((m) => `<th class="num">${m}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
        <tr><td colspan="14"><b>INGRESOS</b></td></tr>${ing.map(([c, v]) => fila(c, v)).join('') || '<tr><td colspan="14" class="muted">Sin ingresos</td></tr>'}
        ${fila('Total ingresos', ti)}
        <tr><td colspan="14"><b>GASTOS</b></td></tr>${gas.map(([c, v]) => fila(c, v)).join('') || '<tr><td colspan="14" class="muted">Sin gastos</td></tr>'}
        ${fila('Total gastos', tg)}</tbody><tfoot>${fila('UTILIDAD / PÉRDIDA', ut)}</tfoot></table></div>`;
      $('#er', el).innerHTML = html;
      return html;
    };
    pintar();
    $('#anio', el).addEventListener('change', pintar);
    $('#imp', el).addEventListener('click', () => imprimir(pintar()));
    $('#exp', el).addEventListener('click', () => {
      const { a, ing, gas } = calc();
      csv(`estado-resultados-${a}.csv`, ['Tipo', 'Cuenta', ...MES_CORTO, 'Total'], [
        ...ing.map(([c, v]) => ['Ingreso', c, ...v, v.reduce((s, x) => s + x, 0)]),
        ...gas.map(([c, v]) => ['Gasto', c, ...v, v.reduce((s, x) => s + x, 0)]),
      ]);
    });
  }

  // Impuestos del mes: lo que se paga a más tardar el día 17 del mes siguiente
  async function impuestos(el) {
    const [y0, m0] = mesActual().split('-').map(Number);
    const ant = m0 === 1 ? `${y0 - 1}-12` : `${y0}-${String(m0 - 1).padStart(2, '0')}`;
    el.innerHTML = `<div class="toolbar"><label class="check">Mes que se declara <input type="month" id="mesimp" value="${ant}"></label><span class="grow"></span><button id="impimp">🖨️ Imprimir resumen</button></div><div id="imes"></div>
      <h3 style="margin-top:24px">IVA y retenciones del año</h3><div id="ianual"></div>`;
    const MOT = { sin_cfdi: 'Sin folio fiscal (CFDI)', efectivo: 'Pagado en efectivo por más de $2,000' };
    let r = null;
    const pintar = async () => {
      const box = $('#imes', el);
      try { r = await api('GET', `/api/impuestos?mes=${encodeURIComponent($('#mesimp', el).value)}`); } catch (e) { box.innerHTML = ''; return fallo(e); }
      const i = r.isr, v = r.iva, d = r.deducibilidad, cls = r.diasRestantes < 0 ? 'bad' : r.diasRestantes <= 5 ? 'warn' : '';
      box.innerHTML = `<div class="kpis">${kpi('Total a pagar', money(r.total), esc(fperiodo(r.mes)))}${kpi('Fecha límite', esc(fdate(r.fechaLimite)), r.diasRestantes < 0 ? `venció hace ${-r.diasRestantes} días` : r.diasRestantes === 0 ? 'vence hoy' : `faltan ${r.diasRestantes} días`, cls)}
        ${kpi('ISR provisional', money(i.pago), i.sinCoeficiente ? 'sin coeficiente de utilidad' : `coeficiente ${i.coeficiente}`)}${kpi(v.saldo >= 0 ? 'IVA a cargo' : 'IVA a favor', money(Math.abs(v.saldo)), '', v.saldo < 0 ? 'ok' : '')}
        ${d.revisar.length ? kpi('Gastos por revisar', String(d.revisar.length), `${money(d.noDeducible)} no deducibles`, 'warn') : ''}</div>
        <div class="card"><h3>Pagos del día 17</h3><div class="tabla-wrap"><table><thead><tr><th>Concepto</th><th>Se paga a</th><th class="num">Monto</th></tr></thead><tbody>
          ${r.pagos.map((x) => `<tr class="${x.info ? 'muted' : ''}"><td>${esc(x.concepto)}${x.favor ? ` <span class="badge ok">${money(x.favor)} a favor</span>` : ''}</td><td>${esc(x.a)}</td><td class="num">${x.info ? '—' : money(x.monto)}</td></tr>`).join('')}
          <tr><td colspan="2"><b>Total</b></td><td class="num"><b>${money(r.total)}</b></td></tr></tbody></table></div>
          ${r.nomina.periodos.length ? `<p class="small muted">Nómina incluida: ${r.nomina.periodos.map((p) => `${esc(fperiodo(p.periodo))} (${esc(p.estado)})`).join(', ')}.</p>` : '<p class="small muted">No hay nómina calculada para este mes.</p>'}</div>
        <div class="card"><h3>Pago provisional de ISR (art. 14 LISR)</h3>
          ${i.sinCoeficiente ? `<div class="alerta warn">No hay coeficiente de utilidad. En el primer ejercicio de la empresa no se hacen pagos provisionales de ISR; a partir del segundo, capture el coeficiente de su última declaración anual en <a href="#/configuracion/empresa">Configuración → Datos de la empresa</a>.</div>` : ''}
          <div class="tabla-wrap"><table><tbody><tr><td>Ingresos del mes</td><td class="num">${money(i.ingresosMes)}</td></tr><tr><td>Ingresos nominales acumulados del año</td><td class="num">${money(i.ingresosAcumulados)}</td></tr>
          <tr><td>× Coeficiente de utilidad</td><td class="num">${i.coeficiente}</td></tr><tr><td>= Utilidad fiscal estimada</td><td class="num">${money(i.utilidadEstimada)}</td></tr>
          <tr><td>− PTU pagada (de mayo a diciembre, en partes iguales)</td><td class="num">${money(i.ptu)}</td></tr><tr><td>− Pérdidas fiscales pendientes</td><td class="num">${money(i.perdidas)}</td></tr>
          <tr><td>= Base</td><td class="num">${money(i.base)}</td></tr><tr><td>× ${i.tasa} % = ISR del periodo</td><td class="num">${money(i.isrCausado)}</td></tr>
          <tr><td>− Pagos provisionales anteriores del año</td><td class="num">${money(i.pagosPrevios)}</td></tr><tr><td><b>Pago provisional</b></td><td class="num"><b>${money(i.pago)}</b></td></tr></tbody></table></div>
          <p class="small muted">Ingresos: notas de cobro emitidas en el mes (se acumulan al facturar) más ingresos cobrados sin nota (tiendas, Ads, Stripe, intereses). Los pagos anteriores se suponen hechos por el monto calculado.</p></div>
        <div class="card"><h3>IVA del mes (flujo de efectivo)</h3><div class="tabla-wrap"><table><tbody><tr><td>IVA trasladado (cobrado)</td><td class="num">${money(v.trasladado)}</td></tr>
          <tr><td>− IVA acreditable (pagado, con CFDI)</td><td class="num">${money(v.acreditable)}</td></tr>${v.noAcreditable ? `<tr><td class="muted">IVA no acreditable (gastos sin CFDI o en efectivo)</td><td class="num muted">${money(v.noAcreditable)}</td></tr>` : ''}
          <tr><td><b>${v.saldo >= 0 ? 'IVA a cargo' : 'Saldo a favor'}</b></td><td class="num"><b>${money(Math.abs(v.saldo))}</b></td></tr>${v.retenidoPorClientes ? `<tr><td>Retenciones que le hicieron sus clientes (acreditables)</td><td class="num">${money(v.retenidoPorClientes)}</td></tr>` : ''}</tbody></table></div>
          <p class="small muted">Las ventas a clientes en el extranjero (exportación de servicios) pueden ir a tasa 0 %. Revise con su contador el tratamiento de Google Play, Unity y Steam.</p></div>
        <div class="card"><h3>Revisión de deducibilidad</h3>${d.revisar.length ? `<div class="alerta warn">Estos gastos no se pueden deducir ni acreditar su IVA tal como están: necesitan su CFDI (pídalo al proveedor y capture el folio fiscal) y, si pasan de ${money(d.limiteEfectivo)}, pagarse con transferencia, cheque nominativo o tarjeta (art. 27 fr. III LISR).</div>
          <div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Gasto</th><th>Proveedor</th><th class="num">Total</th><th>Motivo</th><th></th></tr></thead><tbody>
          ${d.revisar.map((x) => `<tr><td>${esc(fdate(x.fecha))}</td><td>${esc(x.descripcion)}<div class="small muted">${esc(x.categoria)}</div></td><td>${esc(x.tercero || '—')}</td><td class="num">${money(x.total)}</td><td>${x.motivos.map((m) => `<span class="badge ${m === 'efectivo' ? 'bad' : 'warn'}">${esc(MOT[m])}</span>`).join(' ')}</td>
            <td>${puede('contabilidad', 'editar') ? `<button class="sm" data-mov="${x.id}">✏️ Corregir</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">✅ Todos los gastos del mes tienen CFDI y ninguno se pagó en efectivo por más de $2,000.</p>'}</div>
        <div class="alerta info">Guía de cálculo con lo capturado en el sistema. Su contador debe revisar las cifras y presentar las declaraciones en el portal del SAT (ISR e IVA), en el SUA / IDSE (IMSS e INFONAVIT) y ante la secretaría de finanzas de su estado (ISN).</div>`;
      $$('[data-mov]', box).forEach((b) => b.addEventListener('click', async () => {
        try { const row = await api('GET', `/api/r/movimientos/${b.dataset.mov}`); abrirFormulario('movimientos', row, pintar); } catch (e) { fallo(e); }
      }));
    };
    $('#mesimp', el).addEventListener('change', pintar);
    $('#impimp', el).addEventListener('click', () => {
      if (!r) return;
      imprimir(`<h2>Impuestos de ${esc(fperiodo(r.mes))}</h2><p>${esc(S.config.razon_social)} · RFC ${esc(S.config.nit)}<br>Fecha límite de pago: <b>${esc(flarga(r.fechaLimite))}</b></p>
        <table><thead><tr><th>Concepto</th><th>Se paga a</th><th style="text-align:right">Monto</th></tr></thead><tbody>${r.pagos.filter((x) => !x.info).map((x) => `<tr><td>${esc(x.concepto)}</td><td>${esc(x.a)}</td><td style="text-align:right">${money(x.monto)}</td></tr>`).join('')}
        <tr><td colspan="2"><b>Total</b></td><td style="text-align:right"><b>${money(r.total)}</b></td></tr></tbody></table>
        <p style="font-size:11px">Cálculo preliminar generado por el sistema de administración; sujeto a revisión del contador.</p>`);
    });
    await pintar();
    await impuestosAnual($('#ianual', el));
  }

  async function impuestosAnual(el) {
    await cargar('movimientos');
    const a = mesActual().slice(0, 4);
    const anios = [...new Set([a, ...S.cache.movimientos.map((m) => (m.fecha || '').slice(0, 4)).filter(Boolean)])].sort().reverse();
    el.innerHTML = `<div class="toolbar"><label class="check">Año <select id="anio">${anios.map((x) => `<option>${x}</option>`).join('')}</select></label>
      <label class="check">Periodo <select id="per"><option value="1">Mensual (declaración del día 17)</option><option value="3">Trimestral (resumen)</option></select></label></div>
      <div id="iv"></div>
      <div class="alerta info">Referencia para los pagos provisionales ante el SAT. El IVA (16 %) se declara cada mes a más tardar el día 17 del mes siguiente, sobre flujo de efectivo (lo efectivamente cobrado menos lo pagado). La exportación de servicios y algunos ingresos de tiendas extranjeras (Google Play, Unity, Steam) pueden estar a tasa 0 %; confirme el tratamiento con su contador. Las retenciones de ISR e IVA hechas a personas físicas (honorarios, arrendamiento, fletes) se enteran en la misma fecha.</div>`;
    const pintar = () => {
      const an = $('#anio', el).value, p = Number($('#per', el).value);
      const rows = S.cache.movimientos.filter((m) => (m.fecha || '').startsWith(an));
      const per = Array.from({ length: 12 / p }, (_, i) => {
        const ms = Array.from({ length: p }, (_, j) => i * p + j + 1);
        const r = rows.filter((m) => ms.includes(Number(m.fecha.slice(5, 7))));
        const g = sum(r.filter((m) => m.tipo === 'Ingreso'), 'iva'), d = sum(r.filter((m) => m.tipo === 'Gasto'), 'iva');
        return { nom: p === 1 ? MESES[ms[0] - 1] : `${MES_CORTO[ms[0] - 1]} – ${MES_CORTO[ms[ms.length - 1] - 1]}`, base: sum(r.filter((m) => m.tipo === 'Ingreso'), 'valor'), g, d,
          retIng: sum(r.filter((m) => m.tipo === 'Ingreso'), 'retencion'), retGas: sum(r.filter((m) => m.tipo === 'Gasto'), 'retencion') };
      });
      $('#iv', el).innerHTML = `<div class="tabla-wrap"><table><thead><tr><th>Periodo</th><th class="num">Ingresos (base)</th><th class="num">IVA trasladado</th><th class="num">IVA acreditable</th><th class="num">IVA a cargo (− a favor)</th><th class="num">Retenciones que le hicieron</th><th class="num">Retenciones a terceros (a enterar)</th></tr></thead>
        <tbody>${per.map((x) => `<tr><td>${x.nom}</td><td class="num">${money(x.base)}</td><td class="num">${money(x.g)}</td><td class="num">${money(x.d)}</td><td class="num"><b>${money(x.g - x.d)}</b></td><td class="num">${money(x.retIng)}</td><td class="num">${money(x.retGas)}</td></tr>`).join('')}</tbody></table></div><br>`;
    };
    pintar();
    $('#anio', el).addEventListener('change', pintar);
    $('#per', el).addEventListener('change', pintar);
  }

  // ───────────────────────── Facturación ─────────────────────────
  function docCobro(f) {
    const c = S.config, t = (S.opc.terceros || []).find((x) => x.id === f.tercero_id) || {};
    const iva = Math.round((Number(f.subtotal) || 0) * (Number(f.iva_pct) || 0)) / 100;
    const rfcRec = t.identificacion || (String(t.tipo_doc || '').startsWith('Extranjero') ? 'XEXX010101000' : 'XAXX010101000');
    return `<div class="enc"><div><b style="font-size:16px">${esc(c.razon_social)}</b><br>RFC ${esc(c.nit)}<br>Régimen fiscal: ${esc(c.regimen)}<br>${esc(c.direccion)} ${esc(lugarEmpresa())}${c.codigo_postal ? ` · C.P. ${esc(c.codigo_postal)}` : ''}<br>${esc(c.telefono)} ${esc(c.email)}</div>
      <div style="text-align:right"><b style="font-size:16px">NOTA DE COBRO</b><br><span style="font-size:11px">Prefactura · no es un CFDI</span><br>Folio <b>${esc(f.numero)}</b><br>Fecha: ${esc(flarga(f.fecha))}<br>${f.vencimiento ? `Vence: ${esc(flarga(f.vencimiento))}` : ''}${f.folio_fiscal ? `<br><span style="font-size:10px">Folio fiscal (UUID): ${esc(f.folio_fiscal)}</span>` : ''}</div></div>
      <p><b>Receptor:</b> ${esc(t.nombre)}<br><b>RFC:</b> ${esc(rfcRec)}${t.regimen_fiscal ? ` · <b>Régimen fiscal:</b> ${esc(t.regimen_fiscal)}` : ''}${t.codigo_postal ? ` · <b>C.P.:</b> ${esc(t.codigo_postal)}` : ''}<br>${t.direccion ? `<b>Domicilio:</b> ${esc(t.direccion)} ${esc(t.ciudad)}<br>` : ''}${t.email ? `<b>Correo:</b> ${esc(t.email)}` : ''}</p>
      <p style="font-size:12px">${f.uso_cfdi ? `<b>Uso del CFDI:</b> ${esc(f.uso_cfdi)} · ` : ''}${f.metodo_pago ? `<b>Método de pago:</b> ${esc(f.metodo_pago)} · ` : ''}${f.forma_pago ? `<b>Forma de pago:</b> ${esc(f.forma_pago)} · ` : ''}<b>Moneda:</b> MXN</p>
      <table><thead><tr><th>Concepto</th><th style="width:160px;text-align:right">Importe</th></tr></thead>
      <tbody><tr><td style="white-space:pre-wrap">${esc(f.concepto)}</td><td style="text-align:right">${money(f.subtotal)}</td></tr></tbody>
      <tfoot><tr><td style="text-align:right">Subtotal</td><td style="text-align:right">${money(f.subtotal)}</td></tr>
      <tr><td style="text-align:right">IVA trasladado ${esc(f.iva_pct || 0)} %</td><td style="text-align:right">${money(iva)}</td></tr>
      ${f.retencion ? `<tr><td style="text-align:right">Retenciones (ISR / IVA)</td><td style="text-align:right">− ${money(f.retencion)}</td></tr>` : ''}
      <tr><td style="text-align:right"><b>TOTAL</b></td><td style="text-align:right"><b>${money(f.total)}</b></td></tr></tfoot></table>
      ${f.notas ? `<p><b>Observaciones:</b> ${esc(f.notas)}</p>` : ''}
      <div class="firmas"><div>${esc(c.representante || 'Representante legal')}<br>${esc(c.razon_social)}</div><div>Recibido por el cliente</div></div>
      <p style="font-size:11px;color:#555;margin-top:30px">Documento interno de cobro sin validez fiscal. El comprobante fiscal (CFDI 4.0) debe timbrarse con un Proveedor Autorizado de Certificación (PAC) o en el portal del SAT; después anote su folio fiscal (UUID) en este cobro.</p>`;
  }
  VISTAS.facturas = async (el) => {
    await vistaRecurso(el, 'facturas', {
      resumen: (rows) => {
        const pend = rows.filter((f) => f.estado === 'Pendiente');
        const venc = pend.filter((f) => f.vencimiento && diasHasta(f.vencimiento) < 0);
        const anio = mesActual().slice(0, 4);
        return `<div class="kpis">${kpi('Por cobrar', money(sum(pend, 'total')), `${pend.length} cobro(s)`)}${kpi('Vencido', money(sum(venc, 'total')), `${venc.length} cobro(s)`, venc.length ? 'bad' : '')}${kpi(`Cobrado en ${anio}`, money(sum(rows.filter((f) => f.estado === 'Pagada' && (f.fecha_pago || '').startsWith(anio)), 'total')), '', 'ok')}</div>
          <div class="alerta info small">Al marcar un cobro como <b>Pagada</b>, el ingreso se registra automáticamente en Contabilidad.</div>`;
      },
      acciones: [
        { label: '🖨️', fn: (f) => vistaPrevia(`Nota de cobro ${f.numero}`, docCobro(f)) },
        { label: '✔ Pagada', edita: true, si: (f) => f.estado === 'Pendiente', fn: async (f, re) => { try { await api('PUT', `/api/r/facturas/${f.id}`, { estado: 'Pagada', fecha_pago: hoy() }); toast('Cobro pagado y registrado en contabilidad'); re(); } catch (e) { fallo(e); } } },
      ],
    });
  };

  VISTAS.terceros = (el) => vistaRecurso(el, 'terceros');

  VISTAS.tareas = async (el, [sub = 'lista']) => {
    el.innerHTML = tabs(el, 'tareas', [['lista', 'Lista'], ['calendario', '📅 Calendario']], sub) + '<div id="tv2"></div>';
    const tv = $('#tv2', el);
    if (sub === 'calendario') return calendario(tv);
    return listaTareas(tv);
  };
  function generarObligaciones(re) {
    const y = new Date().getFullYear();
    const OPC = [['sat', 'SAT: pagos provisionales de ISR, IVA y retenciones (día 17), DIOT y declaración anual (31 de marzo)'], ['imss', 'IMSS, INFONAVIT e impuesto sobre nómina: cuotas mensuales, bimestrales (RCV e INFONAVIT) y prima de riesgo'], ['prestaciones', 'Prestaciones: PTU (30 de mayo) y aguinaldo (20 de diciembre)'], ['contabilidad', 'Contabilidad electrónica: balanza de comprobación mensual']];
    const m = modal('Calendario de obligaciones', '<div class="cargando">…</div>', { pie: '<button data-cerrar>Cancelar</button><button class="primary" id="ob-ok">Crear tareas</button>' });
    const cuerpo = $('.body', m.el);
    const pintar = async (anio) => {
      let o;
      try { o = await api('GET', `/api/obligaciones?anio=${anio}`); } catch (e) { return fallo(e); }
      cuerpo.innerHTML = `<label style="max-width:160px"><span>Año</span><select id="ob-anio">${[y, y + 1].map((a) => `<option ${a === anio ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        <p class="small">Las fechas que caen en sábado, domingo o día inhábil se recorren al siguiente día hábil (art. 12 del Código Fiscal). ${o.estado ? `El impuesto sobre nómina de <b>${esc(o.estado)}</b> se programa el día 17; verifique el plazo de su estado.` : '⚠️ Indique el estado en Configuración → Datos de la empresa: el impuesto sobre nómina es estatal.'}</p>
        ${OPC.map(([k, l]) => `<label class="check"><input type="checkbox" name="${k}" checked> ${l}</label>`).join('')}
        <div class="tabla-wrap" style="margin-top:12px;max-height:240px;overflow:auto"><table><thead><tr><th>Fecha</th><th>Tarea</th></tr></thead><tbody>${o.propuestas.map((x) => `<tr><td>${esc(fdate(x.fecha_limite))}</td><td>${esc(x.titulo)}</td></tr>`).join('')}</tbody></table></div>
        <div class="alerta info small" style="margin-top:12px">Si su empresa tiene otras obligaciones (declaraciones informativas, dictamen, avisos al SAT o al IMSS), créelas como tareas y elija «Se repite» para no tener que capturarlas cada vez.</div>`;
      $('#ob-anio', cuerpo).addEventListener('change', (e) => pintar(Number(e.target.value)));
    };
    pintar(y);
    $('#ob-ok', m.el).addEventListener('click', async () => {
      const incluir = Object.fromEntries(OPC.map(([k]) => [k, !!cuerpo.querySelector(`[name=${k}]`)?.checked]));
      try { const r = await api('POST', '/api/obligaciones/generar', { anio: Number($('#ob-anio', cuerpo).value), incluir }); m.cerrar(); toast(`${r.creadas} tarea(s) creadas${r.creadas ? '' : ' (ya existían)'}`); re(); } catch (e) { fallo(e); }
    });
  }
  async function calendario(el) {
    const fuentes = ['tareas', ...(puede('contratos') ? ['contratos'] : []), ...(puede('contabilidad') ? ['cuentas_pagar'] : []), ...(puede('facturas') ? ['facturas'] : []), ...(puede('nomina') ? ['prestaciones'] : [])];
    await cargar(...fuentes);
    let [y, m] = mesActual().split('-').map(Number);
    const eventos = () => {
      const ev = [];
      for (const t of S.cache.tareas) if (t.fecha_limite) ev.push({ f: t.fecha_limite, t: t.titulo, c: t.estado === 'Hecha' ? 'ok' : diasHasta(t.fecha_limite) < 0 ? 'bad' : t.prioridad === 'Alta' ? 'warn' : 'info', h: '#/tareas' });
      for (const x of S.cache.contratos || []) if (x.fecha_fin && !CERRADO.includes(x.estado)) ev.push({ f: x.fecha_fin, t: `📝 Vence: ${x.titulo}`, c: 'warn', h: '#/contratos' });
      for (const x of S.cache.cuentas_pagar || []) if (x.vencimiento && x.estado === 'Pendiente') ev.push({ f: x.vencimiento, t: `📥 Pagar ${money(x.total)}: ${x.concepto}`, c: 'bad', h: '#/contabilidad/pagar' });
      for (const x of S.cache.facturas || []) if (x.vencimiento && x.estado === 'Pendiente') ev.push({ f: x.vencimiento, t: `🧾 Cobro ${x.numero}`, c: 'info', h: '#/facturas' });
      for (const x of S.cache.prestaciones || []) if (x.estado === 'Pendiente') ev.push({ f: x.fecha, t: `💼 ${x.tipo}`, c: 'warn', h: '#/nomina/prestaciones' });
      return ev;
    };
    const pintar = () => {
      const pre = `${y}-${String(m).padStart(2, '0')}`;
      const primero = new Date(Date.UTC(y, m - 1, 1)), dias = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const offset = (primero.getUTCDay() + 6) % 7;
      const ev = eventos().filter((e) => e.f.startsWith(pre));
      const celdas = [];
      for (let i = 0; i < offset; i++) celdas.push('<div class="cal-d vacio"></div>');
      for (let d = 1; d <= dias; d++) {
        const f = `${pre}-${String(d).padStart(2, '0')}`, del = ev.filter((e) => e.f === f), w = new Date(f + 'T00:00:00Z').getUTCDay();
        celdas.push(`<div class="cal-d${f === hoy() ? ' hoy' : ''}${w === 0 || w === 6 ? ' finde' : ''}"><div class="cal-n">${d}</div>${del.slice(0, 4).map((e) => `<a href="${e.h}" class="cal-e ${e.c}" title="${esc(e.t)}">${esc(e.t)}</a>`).join('')}${del.length > 4 ? `<span class="small muted">+${del.length - 4} más</span>` : ''}</div>`);
      }
      el.innerHTML = `<div class="toolbar"><button id="ant">‹</button><h2 style="margin:0;min-width:180px;text-align:center">${esc(MESES[m - 1])} ${y}</h2><button id="sig">›</button><button id="hoyb">Hoy</button><span class="grow"></span>${puede('tareas', 'editar') ? '<button id="gen-ob">📅 Generar obligaciones del año</button>' : ''}</div>
        <div class="cal">${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((x) => `<div class="cal-h">${x}</div>`).join('')}${celdas.join('')}</div>
        <p class="small muted">Rojo: vencido o por pagar · Amarillo: próximos vencimientos y prioridad alta · Verde: hecho. Toque un evento para ir a su módulo.</p>`;
      $('#ant', el).addEventListener('click', () => { m--; if (m < 1) { m = 12; y--; } pintar(); });
      $('#sig', el).addEventListener('click', () => { m++; if (m > 12) { m = 1; y++; } pintar(); });
      $('#hoyb', el).addEventListener('click', () => { [y, m] = mesActual().split('-').map(Number); pintar(); });
      $('#gen-ob', el)?.addEventListener('click', () => generarObligaciones(() => calendario(el)));
    };
    pintar();
  }
  const listaTareas = (el) => vistaRecurso(el, 'tareas', {
    toolbarExtra: (S.yo.empleado_id ? '<label class="check small"><input type="checkbox" id="mias" data-refiltrar checked> Solo mis tareas</label>' : '') + (puede('tareas', 'editar') ? '<button id="gen-ob">📅 Obligaciones del año</button>' : ''),
    alMontar: (c, re) => $('#gen-ob', c)?.addEventListener('click', () => generarObligaciones(re)),
    filtrar: (rows, c) => { const m = $('#mias', c); return m && m.checked ? rows.filter((t) => t.responsable_id === S.yo.empleado_id) : rows; },
    resumen: (rows) => {
      const p = rows.filter((t) => t.estado !== 'Hecha');
      return `<div class="kpis">${kpi('Pendientes', String(p.length))}${kpi('Atrasadas', String(p.filter((t) => t.fecha_limite && diasHasta(t.fecha_limite) < 0).length), '', 'bad')}${kpi('Esta semana', String(p.filter((t) => t.fecha_limite && diasHasta(t.fecha_limite) >= 0 && diasHasta(t.fecha_limite) <= 7).length))}</div>`;
    },
    acciones: [{ label: '✔ Hecha', edita: true, si: (t) => t.estado !== 'Hecha', fn: async (t, re) => { try { await api('PUT', `/api/r/tareas/${t.id}`, { estado: 'Hecha' }); toast(t.repetir && t.repetir !== 'No se repite' ? `Hecha. Se creó la siguiente (${t.repetir.toLowerCase()}).` : 'Tarea completada'); re(); } catch (e) { fallo(e); } } }],
  });

  // ───────────────────────── Empleados ─────────────────────────
  function certificadoLaboral(e) {
    const c = S.config, retirado = e.estado === 'Retirado', honor = e.tipo_contrato === HONOR, lugar = lugarEmpresa() || '________';
    const contrato = honor ? '' : e.tipo_contrato === ASIM ? ', bajo el régimen de asimilados a salarios' : e.tipo_contrato ? `, con contrato por ${esc(String(e.tipo_contrato).toLowerCase().replace(/^por /, ''))}` : '';
    return `<div class="enc"><div><b style="font-size:16px">${esc(c.razon_social)}</b><br>RFC ${esc(c.nit)}${c.registro_patronal ? `<br>Registro patronal IMSS ${esc(c.registro_patronal)}` : ''}</div><div style="text-align:right">${esc(lugar)}<br>${esc(flarga(hoy()))}</div></div>
      <h1>CONSTANCIA ${honor ? 'DE PRESTACIÓN DE SERVICIOS' : 'LABORAL'}</h1><br>
      <p><b>A QUIEN CORRESPONDA:</b></p>
      <p>${esc(c.razon_social)}, con RFC ${esc(c.nit)}, <b>HACE CONSTAR</b> que <b>${esc(e.nombres)} ${esc(e.apellidos)}</b>${e.documento ? `, con CURP ${esc(e.documento)}` : ''}${e.nss && !honor ? ` y número de seguridad social ${esc(e.nss)}` : ''}, ${honor ? `${retirado ? 'prestó' : 'presta'} servicios profesionales independientes a esta empresa` : `${retirado ? 'laboró' : 'labora'} en esta empresa`} desde el ${esc(flarga(e.fecha_ingreso))}${retirado && e.fecha_retiro ? ` hasta el ${esc(flarga(e.fecha_retiro))}` : ''}, ${honor ? 'en actividades de' : 'en el puesto de'} <b>${esc(e.cargo)}</b>${e.area ? ` en el área de ${esc(e.area)}` : ''}${contrato}, ${honor ? 'con honorarios' : 'con un salario'} mensual${retirado ? '' : ' actual'} de <b>${money(e.salario)}</b>${honor ? ' más IVA' : ' brutos'}.</p>
      <p>Se extiende la presente a petición del interesado(a), para los fines que a su derecho convengan, en ${esc(lugar)}, el ${esc(flarga(hoy()))}.</p>
      <p style="margin-top:28px">A T E N T A M E N T E</p><br><br><div style="width:300px;border-top:1px solid #111;padding-top:6px">${esc(c.representante || 'Representante legal')}<br>Representante legal<br>${esc(c.razon_social)}<br>${esc(c.telefono)} · ${esc(c.email)}</div>`;
  }
  VISTAS.empleados = async (el, [sub = 'lista']) => {
    el.innerHTML = tabs(el, 'empleados', [['lista', 'Empleados'], ['vacaciones', '🏖️ Vacaciones'], ['horas', '⏱️ Horas']], sub) + '<div id="ev"></div>';
    const ev = $('#ev', el);
    if (sub === 'horas') return vistaRecurso(ev, 'horas', {
      toolbarExtra: `<label class="check small">Mes <input type="month" id="hm" value="${mesActual()}" data-refiltrar></label>`,
      filtrar: (rows, c) => { const m = $('#hm', c).value; return m ? rows.filter((r) => r.fecha.startsWith(m)) : rows; },
      resumen: (rows) => {
        const porEmp = {}, porJuego = {};
        for (const r of rows) { porEmp[r.empleado_id] = (porEmp[r.empleado_id] || 0) + r.horas; const j = r.juego_id ? refLabel('juegos', r.juego_id) : 'Trabajo general'; porJuego[j] = (porJuego[j] || 0) + r.horas; }
        const tot = sum(rows, 'horas');
        return `<div class="kpis">${kpi('Horas del mes', numf(tot), `${Object.keys(porEmp).length} persona(s)`)}${Object.entries(porJuego).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([j, h]) => kpi(j, `${numf(h)} h`, pct(h / (tot || 1)))).join('')}</div>`;
      },
    });
    if (sub === 'vacaciones') return vistaVacaciones(ev);
    return vistaEmpleados(ev);
  };
  async function vistaVacaciones(el) {
    const s = await api('GET', '/api/laboral/saldos');
    const pend = s.saldos.reduce((a, x) => a + x.solicitudes, 0);
    el.innerHTML = `<div class="card"><h2>Saldo de vacaciones</h2>
      <p class="small muted">Art. 76 LFT (reforma de 2023): 12 días el primer año, 2 más por año hasta 20 al quinto, y después 2 más cada 5 años. Se descuentan los registros aprobados o disfrutados. No cuentan domingos ni días de descanso obligatorio (art. 74)${s.sabadoHabil ? '' : ' ni sábados'} (cámbielo en Configuración → Parámetros de nómina). Al aprobar vacaciones se calcula la prima vacacional en Nómina → Prestaciones.</p>
      ${s.saldos.length ? `<div class="tabla-wrap"><table><thead><tr><th>Empleado</th><th>Ingreso</th><th class="num">Días ganados</th><th class="num">Tomados</th><th class="num">Pendientes</th><th>Solicitudes</th></tr></thead><tbody>
      ${s.saldos.map((x) => `<tr><td><b>${esc(x.nombre)}</b></td><td>${esc(fdate(x.ingreso))}</td><td class="num">${numf(x.ganados)}</td><td class="num">${numf(x.usados)}</td><td class="num"><b>${numf(x.pendientes)}</b>${x.pendientes > (x.diasAnioEnCurso || 12) ? ' <span class="badge warn" title="Deben disfrutarse dentro de los 6 meses siguientes a cada aniversario (art. 81 LFT)">acumuladas</span>' : ''}</td><td>${x.solicitudes ? `<span class="badge warn">${x.solicitudes} por aprobar</span>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No hay empleados de nómina activos.</p>'}</div>
      ${pend ? `<div class="alerta warn">Hay ${pend} solicitud(es) de vacaciones esperando aprobación.</div>` : ''}
      <div id="vreg"></div>`;
    await vistaRecurso($('#vreg', el), 'vacaciones', {
      acciones: [
        { label: '✔ Aprobar', edita: true, si: (v) => v.estado === 'Solicitada', fn: async (v, re) => { try { await api('PUT', `/api/r/vacaciones/${v.id}`, { estado: 'Aprobada' }); toast('Vacaciones aprobadas'); VISTAS.empleados($('#contenido'), ['vacaciones']); } catch (e) { fallo(e); } } },
        { label: '✕ Rechazar', edita: true, si: (v) => v.estado === 'Solicitada', fn: async (v) => { try { await api('PUT', `/api/r/vacaciones/${v.id}`, { estado: 'Rechazada' }); toast('Solicitud rechazada'); VISTAS.empleados($('#contenido'), ['vacaciones']); } catch (e) { fallo(e); } } },
      ],
    });
  }
  const vistaEmpleados = (el) => vistaRecurso(el, 'empleados', {
    resumen: (rows) => {
      const a = rows.filter((e) => e.estado !== 'Retirado');
      const nomina = a.filter((e) => e.tipo_contrato !== HONOR);
      return `<div class="kpis">${kpi('Activos', String(a.length))}${kpi('En nómina', String(nomina.length), `Salarios: ${money(sum(nomina, 'salario'))}`)}${kpi('Por honorarios', String(a.length - nomina.length), `Honorarios: ${money(sum(a.filter((e) => e.tipo_contrato === HONOR), 'salario'))}`)}</div>`;
    },
    extraCols: [{ label: 'Antigüedad', html: (e) => { if (!e.fecha_ingreso) return ''; const d = -diasHasta(e.fecha_ingreso); return d < 0 ? 'Próximo ingreso' : d < 365 ? `${Math.floor(d / 30)} mes(es)` : `${NUM.format(Math.floor(d / 36.5) / 10)} años`; } }],
    acciones: [
      { label: '📄 Constancia', fn: (e) => vistaPrevia('Constancia laboral', certificadoLaboral(e)) },
      { label: '👤 Usuario', si: () => S.yo.admin, fn: (e) => { location.hash = '#/usuarios'; setTimeout(() => formUsuario(null, () => router(), e), 400); } },
      { label: '📝 Contrato', si: () => puede('contratos', 'editar'), fn: (e) => { location.hash = '#/contratos'; setTimeout(() => abrirFormulario('contratos', null, () => router(), { tipo: e.tipo_contrato === HONOR ? 'Servicios profesionales (honorarios)' : 'Laboral', empleado_id: e.id, titulo: `Contrato ${e.nombres} ${e.apellidos}`, contraparte: `${e.nombres} ${e.apellidos}`, fecha_inicio: e.fecha_ingreso, valor: e.salario, periodicidad: 'Mensual', estado: 'Borrador' }), 400); } },
    ],
  });

  // ───────────────────────── Nómina ─────────────────────────
  VISTAS.nomina = async (el, [pid]) => {
    if (pid && /^\d+$/.test(pid)) return detalleNomina(el, Number(pid));
    const sub = pid || 'mensual';
    el.innerHTML = tabs(el, 'nomina', [['mensual', 'Nómina'], ['prestaciones', '💼 Aguinaldo, PTU y prestaciones'], ['liquidacion', '📄 Finiquito / liquidación']], sub) + '<div id="nv"></div>';
    const nv = $('#nv', el);
    if (sub === 'prestaciones') return vistaPrestaciones(nv);
    if (sub === 'liquidacion') return vistaLiquidacion(nv);
    return nominaMensual(nv);
  };
  const ETQ_PREST = { desde: 'Desde', hasta: 'Hasta', diasTrabajados: 'Días trabajados en el año', diasAguinaldo: 'Días de aguinaldo', dias: 'Días', sd: 'Salario diario', porcentaje: 'Prima (%)', salarios: 'Salarios del año', calculado: 'Calculado (antes del tope)', utilidad: 'Renta gravable de la empresa', total: 'PTU total a repartir', exento: 'Parte exenta de ISR' };
  const MON_PREST = ['sd', 'salarios', 'calculado', 'utilidad', 'total', 'exento'];
  async function vistaPrestaciones(el) {
    const y = new Date().getFullYear(), ed = puede('nomina', 'editar'), c = S.config;
    el.innerHTML = `${ed ? `<div class="cols-2"><div class="card"><h2>🎄 Aguinaldo</h2>
      <p class="small muted">${esc(c.aguinaldo_dias || 15)} días de salario como mínimo (art. 87 LFT), proporcional al tiempo trabajado en el año. Se paga a más tardar el <b>20 de diciembre</b>. Exento de ISR hasta 30 UMA (${money(30 * (Number(c.uma) || 0))}).</p>
      <div class="toolbar"><label class="check">Año <input type="number" id="pa" value="${y}" min="2000" max="2100" style="width:100px"></label><button class="primary" id="g-ag">Calcular aguinaldo</button></div>
      <p class="small muted">Si vuelve a calcular, se actualizan los registros pendientes. La prima vacacional se calcula sola al aprobar cada periodo de vacaciones.</p></div>
      <div class="card"><h2>📈 PTU (reparto de utilidades)</h2>
      <p class="small muted">10 % de la renta gravable de la declaración anual (art. 117 LFT): la mitad según días trabajados y la mitad según salarios. Tope por trabajador: 3 meses de salario o el promedio de los últimos 3 años (art. 127). Solo para quien trabajó al menos 60 días. Se paga a más tardar el <b>30 de mayo</b> del año siguiente.</p>
      <form class="toolbar" id="fptu"><label class="check">Ejercicio <input type="number" name="anio" value="${y - 1}" min="2000" max="2100" style="width:100px"></label><label class="check">Renta gravable <input type="number" name="utilidad" min="0" step="any" required style="width:170px" placeholder="De la declaración anual"></label><button type="submit">Calcular</button></form><div id="ptu-res"></div></div></div>` : ''}
      <div id="plist"></div>`;
    const gen = async (body) => { try { const r = await api('POST', '/api/laboral/generar', body); toast(`${r.creadas} registro(s) calculados`); vistaPrestaciones(el); } catch (e) { fallo(e); } };
    $('#g-ag', el)?.addEventListener('click', () => gen({ tipo: 'aguinaldo', anio: $('#pa', el).value }));
    const fp = $('#fptu', el);
    fp?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = { anio: fp.anio.value, utilidad: fp.utilidad.value };
      try {
        const r = await api('GET', '/api/laboral/ptu?' + new URLSearchParams(body));
        $('#ptu-res', el).innerHTML = `<p>PTU a repartir: <b>${money(r.total)}</b> · a pagar con topes: <b>${money(r.repartido)}</b></p>
          ${r.trabajadores.length ? `<div class="tabla-wrap"><table><thead><tr><th>Trabajador</th><th class="num">Días</th><th class="num">Salarios del año</th><th class="num">Calculado</th><th class="num">A pagar</th></tr></thead><tbody>${r.trabajadores.map((x) => `<tr><td>${esc(x.nombre)}</td><td class="num">${x.dias}</td><td class="num">${money(x.salarios)}</td><td class="num">${money(x.calculado)}</td><td class="num"><b>${money(x.valor)}</b>${x.topado ? ' <span class="badge warn" title="Limitado a 3 meses de salario (art. 127 fr. VIII LFT)">tope</span>' : ''}</td></tr>`).join('')}</tbody></table></div>
          <div class="toolbar" style="margin-top:8px"><button class="primary" id="ptu-ok">💾 Registrar PTU como pendiente de pago</button></div>` : '<p class="muted">Ningún trabajador cumple los 60 días en el ejercicio.</p>'}
          <p class="small muted">No participan los directores, administradores y gerentes generales (art. 127 fr. I) ni los prestadores por honorarios. La PTU está exenta de ISR hasta 15 UMA.</p>`;
        $('#ptu-ok', el)?.addEventListener('click', async () => { try { const s2 = await api('POST', '/api/laboral/ptu', body); toast(`${s2.creadas} registro(s) de PTU por ${money(s2.repartido)}`); vistaPrestaciones(el); } catch (err) { fallo(err); } });
      } catch (err) { fallo(err); }
    });
    await vistaRecurso($('#plist', el), 'prestaciones', {
      sinNuevo: true,
      resumen: (rows) => { const p = rows.filter((x) => x.estado === 'Pendiente'); return `<div class="kpis">${kpi('Pendiente por pagar', money(sum(p, 'valor')), `${p.length} registro(s)`)}${kpi('Próximo vencimiento', p.length ? esc(fdate(p.map((x) => x.fecha).sort()[0])) : '—')}</div><div class="alerta info small">Al marcar un registro como <b>Pagada</b> se registra el gasto en Contabilidad.</div>`; },
      acciones: [
        { label: '✔ Pagada', edita: true, si: (x) => x.estado === 'Pendiente', fn: async (x, re) => { try { await api('PUT', `/api/r/prestaciones/${x.id}`, { estado: 'Pagada' }); toast('Pago registrado en Contabilidad'); re(); } catch (e) { fallo(e); } } },
        { label: '🔍', fn: (x) => {
          let d = {}; try { d = JSON.parse(x.detalle || '{}'); } catch { /* sin detalle */ }
          const filas = d.conceptos ? d.conceptos.map((k) => `<tr><td>${esc(k.concepto)}</td><td class="num">${money(k.valor)}</td></tr>`).join('')
            : Object.entries(ETQ_PREST).filter(([k]) => d[k] !== undefined && d[k] !== null && d[k] !== '').map(([k, l]) => `<tr><td>${l}</td><td class="num">${MON_PREST.includes(k) ? money(d[k]) : /^(desde|hasta)$/.test(k) ? esc(fdate(d[k])) : esc(d[k])}</td></tr>`).join('');
          modal(`${x.tipo} ${x.periodo}`, `<p><b>${esc(refLabel('empleados', x.empleado_id))}</b></p><div class="tabla-wrap"><table><tbody>${filas}<tr><td><b>Valor</b></td><td class="num"><b>${money(x.valor)}</b></td></tr></tbody></table></div>`, { tam: 'sm' });
        } },
      ],
    });
  }
  async function vistaLiquidacion(el) {
    await cargarOpc('nomina', 'empleados');
    const emps = S.opc.empleados || [];
    el.innerHTML = `<div class="card"><h2>Finiquito y liquidación</h2>
      <p class="small muted"><b>Finiquito</b>: lo que se debe al terminar cualquier relación de trabajo (aguinaldo y vacaciones proporcionales, prima vacacional y, si procede, prima de antigüedad). <b>Liquidación</b>: además, la indemnización por despido injustificado (arts. 48 y 50 LFT).</p>
      <form class="form-grid" id="fl">
        <label><span>Trabajador <span class="req">*</span></span><select name="empleado_id">${emps.map((e) => `<option value="${e.id}">${esc(titulo('empleados', e))}</option>`).join('')}</select></label>
        <label><span>Fecha de baja <span class="req">*</span></span><input type="date" name="fecha" value="${hoy()}"></label>
        <label><span>Motivo</span><select name="motivo">${MOTIVOS_BAJA.map((m) => `<option>${m}</option>`).join('')}</select></label>
        <div class="wide toolbar"><button class="primary" type="submit">Calcular</button></div></form></div><div id="lres"></div>`;
    const f = $('#fl', el);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const datos = { empleado_id: f.empleado_id.value, fecha: f.fecha.value, motivo: f.motivo.value };
      try {
        const l = await api('GET', '/api/laboral/liquidacion?' + new URLSearchParams(datos));
        const doc = docLiquidacion(l);
        $('#lres', el).innerHTML = `<div class="card"><div class="preview"><div class="doc">${doc}</div></div>
          <div class="toolbar" style="margin-top:12px"><button id="l-imp">🖨️ Imprimir / PDF</button>${puede('nomina', 'editar') ? `<label class="check small"><input type="checkbox" id="l-ret" checked> Marcar al trabajador como dado de baja</label><button class="primary" id="l-save">💾 Registrar ${esc(l.tipo.toLowerCase())}</button>` : ''}</div>
          <p class="small muted">Herramienta de apoyo: revise los valores con su contador o abogado antes de pagar. Recuerde presentar el aviso de baja ante el IMSS (IDSE) dentro de los 5 días hábiles siguientes.</p></div>`;
        $('#l-imp', el).addEventListener('click', () => imprimir(doc));
        $('#l-save', el)?.addEventListener('click', async () => {
          if (!(await confirmar(`¿Registrar el ${l.tipo.toLowerCase()} de ${l.empleado.nombre} por ${money(l.total)}? Quedará como pendiente de pago en «Aguinaldo, PTU y prestaciones».`, { ok: 'Registrar', peligro: false }))) return;
          try { await api('POST', '/api/laboral/liquidacion', { ...datos, retirar: $('#l-ret', el).checked }); toast(`${l.tipo} registrado`); location.hash = '#/nomina/prestaciones'; } catch (err) { fallo(err); }
        });
      } catch (err) { fallo(err); }
    });
  }
  function docLiquidacion(l) {
    const c = S.config, e = l.empleado;
    const ttl = l.tipo === 'Liquidación' ? 'LIQUIDACIÓN POR TERMINACIÓN DE LA RELACIÓN DE TRABAJO' : 'FINIQUITO DE LA RELACIÓN DE TRABAJO';
    const ids = [e.curp && `CURP ${e.curp}`, e.rfc && `RFC ${e.rfc}`, e.nss && `NSS ${e.nss}`].filter(Boolean).join(' · ');
    return `<div class="enc"><div><b style="font-size:16px">${esc(c.razon_social)}</b><br>RFC ${esc(c.nit)}${c.registro_patronal ? `<br>Registro patronal ${esc(c.registro_patronal)}` : ''}</div><div style="text-align:right"><b>${ttl}</b><br>${esc(lugarEmpresa())}<br>${esc(flarga(l.fechaRetiro))}</div></div>
      <table><tbody><tr><th>Trabajador</th><td>${esc(e.nombre)}</td></tr>${ids ? `<tr><th>Identificación</th><td>${esc(ids)}</td></tr>` : ''}<tr><th>Puesto</th><td>${esc(e.cargo || '')}</td></tr>
      <tr><th>Contrato</th><td>${esc(e.tipo_contrato || '')}</td></tr><tr><th>Fecha de ingreso</th><td>${esc(flarga(e.ingreso))}</td></tr><tr><th>Fecha de baja</th><td>${esc(flarga(l.fechaRetiro))}</td></tr>
      <tr><th>Antigüedad</th><td>${NUM.format(l.antiguedad)} años</td></tr><tr><th>Motivo</th><td>${esc(l.motivo)}</td></tr>
      <tr><th>Salario mensual · diario · diario integrado</th><td>${money(l.salario)} · ${money(l.sd)} · ${money(l.sdi)}</td></tr></tbody></table><br>
      <table><thead><tr><th>Concepto</th><th style="text-align:right">Importe</th></tr></thead><tbody>${l.conceptos.map((x) => `<tr><td>${esc(x.concepto)}</td><td style="text-align:right">${money(x.valor)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td><b>TOTAL (antes de ISR)</b></td><td style="text-align:right"><b>${money(l.total)}</b></td></tr></tfoot></table>
      ${l.notaIndem ? `<p style="font-size:12px">${esc(l.notaIndem)}</p>` : ''}<p style="font-size:12px">${esc(l.nota)}</p>
      <p>EL TRABAJADOR manifiesta que recibe a su entera satisfacción las cantidades aquí señaladas, que no se le adeuda cantidad alguna por salarios, horas extra, vacaciones, aguinaldo, PTU ni otra prestación, y que no se reserva acción ni derecho alguno en contra de ${esc(c.razon_social)}. Para su plena validez, este convenio puede ratificarse ante el Centro de Conciliación o el Tribunal Laboral competente (art. 33 LFT).</p>
      <div class="firmas"><div>${esc(c.representante || 'Representante legal')}<br>${esc(c.razon_social)}</div><div>${esc(e.nombre)}<br>${esc(e.curp ? 'CURP ' + e.curp : '')}</div></div>`;
  }
  const perc = (c) => c.percepciones ?? c.devengado ?? 0;
  const extrasDe = (c) => (c.extrasDobles || 0) + (c.extrasTriples || 0) + (c.primaDominical || 0) + (c.comisiones || 0) + (c.bonos || 0);
  const otrasDe = (c) => (c.creditoInfonavit || 0) + (c.otrasDed || 0);
  async function nominaMensual(el) {
    const lista = await api('GET', '/api/nomina');
    const c = S.config, sm = c.zona_frontera === '1' ? c.salario_minimo_frontera : c.salario_minimo, quin = c.periodicidad_nomina === 'Quincenal';
    el.innerHTML = `
      <div class="card"><h2>Calcular nómina ${quin ? 'quincenal' : 'mensual'}</h2>
        <div class="toolbar"><label class="check">Mes <input type="month" id="per" value="${mesActual()}"></label>${quin ? `<label class="check">Quincena <select id="quin"><option value="Q1" ${Number(hoy().slice(8)) <= 15 ? 'selected' : ''}>1.ª (del 1 al 15)</option><option value="Q2" ${Number(hoy().slice(8)) > 15 ? 'selected' : ''}>2.ª (del 16 al fin de mes)</option></select></label>` : ''}
        ${puede('nomina', 'editar') ? '<button class="primary" id="gen">⚙️ Generar / recalcular</button>' : '<span class="badge info">👁️ Solo lectura</span>'}</div>
        <p class="small muted">Incluye a los trabajadores activos con contrato laboral y a los asimilados a salarios (no a los de honorarios). Calcula el ISR con la tarifa del art. 96 de la LISR y el subsidio para el empleo, las cuotas obrero-patronales del IMSS por ramo, INFONAVIT (5 %), el impuesto sobre nómina (${esc(c.isn_tasa)} %) y las provisiones de aguinaldo y prima vacacional con los parámetros de <a href="#/configuracion/nomina">Configuración → Parámetros de nómina</a> (salario mínimo ${money(sm)} diarios, UMA ${money(c.uma)}).</p></div>
      <div class="card"><h2>Historial</h2>
        ${lista.length ? `<div class="tabla-wrap"><table><thead><tr><th>Periodo</th><th>Estado</th><th class="num">Trabajadores</th><th class="num">Neto a pagar</th><th class="num">IMSS + INFONAVIT</th><th class="num">ISR retenido</th><th class="num">Costo total empresa</th><th></th></tr></thead>
        <tbody>${lista.map((p) => `<tr><td><b>${esc(fperiodo(p.periodo))}</b></td><td>${badge(p.estado)}</td><td class="num">${p.totales.empleados || 0}</td><td class="num">${money(p.totales.neto)}</td><td class="num">${money(p.totales.pila)}</td><td class="num">${money(p.totales.isrRetenido)}</td><td class="num">${money(p.totales.costoTotal)}</td><td class="acciones"><a class="btn" href="#/nomina/${p.id}">Ver detalle</a></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Todavía no ha calculado ninguna nómina.</p>'}
      </div>`;
    $('#gen', el)?.addEventListener('click', async () => {
      try { const p = await api('POST', '/api/nomina', { periodo: $('#per', el).value + (quin ? '-' + $('#quin', el).value : '') }); toast('Nómina calculada'); location.hash = `#/nomina/${p.id}`; } catch (e) { fallo(e); }
    });
  }

  async function detalleNomina(el, pid) {
    const p = await api('GET', `/api/nomina/${pid}`);
    const t = p.totales, ed = puede('nomina', 'editar'), pagada = p.estado === 'Pagada' || !ed;
    const nom = (d) => `${d.empleado.nombres || ''} ${d.empleado.apellidos || ''}`;
    const tot = (fn) => sum(p.detalle, (d) => fn(d.calculo));
    el.innerHTML = `
      <div class="toolbar"><a class="btn" href="#/nomina">← Volver</a><h1 style="margin:0">Nómina ${esc(fperiodo(p.periodo))}</h1>${badge(p.estado)}<span class="grow"></span>
        ${!ed ? '<span class="badge info">👁️ Solo lectura</span>' : pagada ? '<button id="reabrir">↩️ Reabrir</button>' : '<button id="recalc">🔄 Recalcular</button><button class="primary" id="pagar">✔ Marcar como pagada</button>'}
        <button id="imp">🖨️ Resumen</button><button id="exp">⬇️ Exportar</button>${pagada ? '' : '<button class="danger" id="del">🗑️</button>'}</div>
      ${!ed ? '' : pagada ? `<div class="alerta info">Pagada el ${esc(fts(Date.parse(p.pagado)))}. Se registraron en Contabilidad el neto, el ISR retenido, las cuotas del IMSS e INFONAVIT y el impuesto sobre nómina. Reábrala para hacer cambios.</div>` : '<div class="alerta warn">Borrador: registre horas extra, domingos trabajados, comisiones, faltas o incapacidades (días) y descuentos con el botón «Incidencias» de cada trabajador. Timbre los recibos (CFDI de nómina) con su PAC.</div>'}
      <div class="kpis">
        ${kpi('Percepciones', money(perc(t)), `${t.empleados} trabajador(es)`)}
        ${kpi('Deducciones', money(t.deducciones), 'ISR, IMSS obrero y descuentos')}
        ${kpi('Neto a pagar', money(t.neto), 'Transferir a los trabajadores', 'ok')}
        ${kpi('ISR retenido', money(t.isrRetenido), 'Enterar al SAT el día 17')}
        ${kpi('IMSS + INFONAVIT', money(t.pila), 'Cuotas obrero-patronales (SUA)')}
        ${kpi('Impuesto sobre nómina', money(t.isn), `Estatal ${esc(S.config.isn_tasa)} %`)}
        ${kpi('Provisiones', money(t.provisiones), 'Aguinaldo y prima vacacional')}
        ${kpi('Costo total empresa', money(t.costoTotal))}
      </div>
      <div class="tabla-wrap">${p.detalle.length ? `<table><thead><tr><th>Trabajador</th><th class="num">Días</th><th class="num">Sueldo</th><th class="num">Extras, domingos, comisiones y bonos</th><th class="num">Percepciones</th><th class="num">ISR retenido</th><th class="num">IMSS obrero</th><th class="num">Otras deducc.</th><th class="num">Neto</th><th class="num">Cuotas patronales</th><th class="num">ISN</th><th class="num">Provisiones</th><th class="num">Costo total</th><th></th></tr></thead>
        <tbody>${p.detalle.map((d) => { const c = d.calculo; return `<tr data-id="${d.id}"><td><b>${esc(nom(d))}</b><br><span class="small muted">${esc(d.empleado.cargo)}${c.asimilado ? ' · asimilado' : ''}</span>${d.novedades.nota ? `<br><span class="small muted">📌 ${esc(d.novedades.nota)}</span>` : ''}</td>
          <td class="num">${c.dias}</td><td class="num">${money(c.sueldo)}</td><td class="num">${money(extrasDe(c))}</td><td class="num">${money(perc(c))}</td>
          <td class="num">${money(c.isrRetenido)}</td><td class="num">${money(c.imssObrero)}</td><td class="num">${money(otrasDe(c))}</td><td class="num"><b>${money(c.neto)}</b></td><td class="num">${money(c.cuotasPatron)}</td><td class="num">${money(c.isn)}</td><td class="num">${money(c.provisiones)}</td><td class="num">${money(c.costoTotal)}</td>
          <td class="acciones">${pagada ? '' : '<button class="sm" data-a="nov">Incidencias</button> '}<button class="sm" data-a="desp">🧾 Recibo</button>${pagada ? '' : ' <button class="sm danger" data-a="quitar" title="Quitar de esta nómina">✕</button>'}</td></tr>`; }).join('')}</tbody>
        <tfoot><tr><td>Totales</td><td></td><td class="num">${money(tot((c) => c.sueldo))}</td><td class="num">${money(tot(extrasDe))}</td><td class="num">${money(perc(t))}</td><td class="num">${money(t.isrRetenido)}</td><td class="num">${money(t.imssObrero)}</td><td class="num">${money(tot(otrasDe))}</td><td class="num">${money(t.neto)}</td><td class="num">${money(t.cuotasPatron)}</td><td class="num">${money(t.isn)}</td><td class="num">${money(t.provisiones)}</td><td class="num">${money(t.costoTotal)}</td><td></td></tr></tfoot></table>`
        : '<div class="vacio">No hay trabajadores en esta nómina. Registre empleados activos y pulse «Recalcular».</div>'}</div>
      <p class="small muted">Herramienta de apoyo. Verifique los valores con su contador antes de pagar. Las cuotas del IMSS se calculan sobre el salario base de cotización (SBC) con el factor de integración de prestaciones mínimas; si paga prestaciones superiores, ajústelo con su contador. Los prestadores por honorarios no se incluyen en nómina.</p>`;

    const re = () => detalleNomina(el, pid);
    const accion = async (fn, msg) => { try { await fn(); if (msg) toast(msg); re(); } catch (e) { fallo(e); } };
    $('#recalc', el)?.addEventListener('click', () => accion(() => api('POST', '/api/nomina', { periodo: p.periodo }), 'Recalculada'));
    $('#pagar', el)?.addEventListener('click', async () => { if (await confirmar(`¿Marcar la nómina de ${fperiodo(p.periodo)} como pagada? Se registrarán como gastos en Contabilidad ${money(t.neto)} (neto), ${money(t.isrRetenido)} (ISR retenido), ${money(t.pila)} (IMSS e INFONAVIT) y ${money(t.isn)} (impuesto sobre nómina).`, { ok: 'Marcar pagada', peligro: false })) accion(() => api('POST', `/api/nomina/${pid}/pagar`, {}), 'Nómina pagada'); });
    $('#reabrir', el)?.addEventListener('click', async () => { if (await confirmar('¿Reabrir la nómina? Se eliminarán los gastos que se registraron automáticamente en Contabilidad.', { ok: 'Reabrir' })) accion(() => api('POST', `/api/nomina/${pid}/reabrir`, {}), 'Nómina reabierta'); });
    $('#del', el)?.addEventListener('click', async () => { if (await confirmar('¿Eliminar este borrador de nómina?')) { try { await api('DELETE', `/api/nomina/${pid}`); location.hash = '#/nomina'; } catch (e) { fallo(e); } } });
    $('#imp', el).addEventListener('click', () => imprimir(resumenNomina(p)));
    $('#exp', el).addEventListener('click', () => csv(`nomina-${p.periodo}.csv`,
      ['Trabajador', 'CURP', 'RFC', 'NSS', 'Puesto', 'Días', 'Salario diario', 'SBC', 'Sueldo', 'Horas extra dobles', 'Horas extra triples', 'Prima dominical', 'Comisiones', 'Bonos', 'Percepciones', 'Base gravable ISR', 'ISR según tarifa', 'Subsidio para el empleo', 'ISR retenido', 'IMSS obrero', 'Crédito INFONAVIT', 'Otras deducciones', 'Neto', 'IMSS patronal', 'INFONAVIT 5 %', 'ISN', 'Provisión aguinaldo', 'Provisión prima vacacional', 'Costo total', 'Banco', 'CLABE'],
      p.detalle.map((d) => { const c = d.calculo, pr = c.provisionesDet || {}, inf = (c.patron && c.patron.infonavit) || 0; return [nom(d), d.empleado.documento, d.empleado.rfc, d.empleado.nss, d.empleado.cargo, c.dias, c.sd, c.sbc, c.sueldo, c.extrasDobles, c.extrasTriples, c.primaDominical, c.comisiones, c.bonos, perc(c), c.gravable, c.isr, c.subsidio, c.isrRetenido, c.imssObrero, c.creditoInfonavit, c.otrasDed, c.neto, Math.round(((c.cuotasPatron || 0) - inf) * 100) / 100, inf, c.isn, pr.aguinaldo, pr.primaVacacional, c.costoTotal, d.empleado.banco, d.empleado.numero_cuenta]; })));
    $('.tabla-wrap', el).addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const d = p.detalle.find((x) => x.id === Number(b.closest('tr').dataset.id));
      if (b.dataset.a === 'desp') vistaPrevia(`Recibo de nómina · ${nom(d)}`, desprendible(p, d));
      else if (b.dataset.a === 'quitar') confirmar(`¿Quitar a ${nom(d)} de esta nómina?`, { ok: 'Quitar' }).then((ok) => ok && accion(() => api('DELETE', `/api/nomina/${pid}/detalle/${d.id}`)));
      else novedades(p, d, re);
    });
  }

  function novedades(p, d, re) {
    const n = d.novedades;
    const inp = (k, l, extra = '') => `<label>${l}<input type="number" min="0" step="any" name="${k}" value="${esc(n[k] ?? '')}" ${extra}></label>`;
    const m = modal(`Incidencias · ${d.empleado.nombres} ${d.empleado.apellidos}`, `<form class="form-grid" id="fn">
      ${inp('dias', 'Días pagados (vacío = automático; reste faltas e incapacidades)', 'max="31" placeholder="' + d.calculo.dias + '"')}
      ${inp('he_dobles', 'Horas extra dobles (hasta 9 a la semana, ×2)')}
      ${inp('he_triples', 'Horas extra triples (más de 9 a la semana, ×3)')}
      ${inp('domingos', 'Domingos trabajados (prima dominical 25 %, art. 71)')}
      ${inp('comisiones', 'Comisiones')}
      ${inp('bonos', 'Bonos y premios (gravados)')}
      ${inp('credito_infonavit', 'Descuento por crédito INFONAVIT (según aviso de retención)')}
      ${inp('otras_deducciones', 'Otras deducciones (préstamos, FONACOT, pensión alimenticia)')}
      <label class="wide">Nota<input name="nota" value="${esc(n.nota || '')}" maxlength="300" placeholder="Ej.: 3 días de incapacidad por enfermedad general"></label></form>
      <p class="small muted">Los días de incapacidad los paga el IMSS a partir del 4.º día (enfermedad general); no se incluyen en la nómina. Si el trabajador labora en un día de descanso obligatorio (art. 75), regístrelo como bono: corresponde salario doble adicional.</p>`,
      { pie: '<button data-cerrar>Cancelar</button><button class="primary" id="fn-ok">Guardar y recalcular</button>' });
    $('#fn-ok', m.el).addEventListener('click', async () => {
      const f = $('#fn', m.el), body = {};
      for (const el of f.elements) if (el.name) body[el.name] = el.type === 'checkbox' ? el.checked : el.value;
      try { await api('PUT', `/api/nomina/${p.id}/detalle/${d.id}`, body); m.cerrar(); toast('Incidencias guardadas'); re(); } catch (e) { fallo(e); }
    });
  }

  function desprendible(p, d) {
    const c = d.calculo, e = d.empleado, cf = S.config;
    const fila = (l, v) => (v ? `<tr><td>${esc(l)}</td><td style="text-align:right">${money(v)}</td></tr>` : '');
    const ids = [e.documento && `CURP ${e.documento}`, e.rfc && `RFC ${e.rfc}`, e.nss && `NSS ${e.nss}`].filter(Boolean).join(' · ');
    return `<div class="enc"><div><b style="font-size:16px">${esc(cf.razon_social)}</b><br>RFC ${esc(cf.nit)}${cf.registro_patronal ? `<br>Registro patronal ${esc(cf.registro_patronal)}` : ''}</div><div style="text-align:right"><b>RECIBO DE NÓMINA</b><br>Periodo: ${esc(fperiodo(p.periodo))}<br>Días pagados: ${esc(c.dias)}</div></div>
      <p><b>Trabajador:</b> ${esc(e.nombres)} ${esc(e.apellidos)}${ids ? ` · ${esc(ids)}` : ''}<br><b>Puesto:</b> ${esc(e.cargo)} · <b>Salario diario:</b> ${money(c.sd)}${c.sbc ? ` · <b>SBC:</b> ${money(c.sbc)}` : ''}${c.asimilado ? ' · Asimilado a salarios' : ''}<br>
      <b>Pago a:</b> ${esc(e.banco || '—')} ${esc(e.numero_cuenta || '')}</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
        <table><thead><tr><th>Percepciones</th><th style="text-align:right">Importe</th></tr></thead><tbody>
          ${fila('Sueldo', c.sueldo)}${fila('Horas extra dobles', c.extrasDobles)}${fila('Horas extra triples', c.extrasTriples)}${fila('Prima dominical', c.primaDominical)}${fila('Comisiones', c.comisiones)}${fila('Bonos y premios', c.bonos)}
          </tbody><tfoot><tr><td><b>Total percepciones</b></td><td style="text-align:right"><b>${money(perc(c))}</b></td></tr></tfoot></table>
        <table><thead><tr><th>Deducciones</th><th style="text-align:right">Importe</th></tr></thead><tbody>
          ${fila(c.subsidio ? `ISR (${money(c.isr)} − subsidio para el empleo ${money(c.subsidio)})` : 'ISR', c.isrRetenido)}${fila('Cuotas IMSS (trabajador)', c.imssObrero)}${fila('Crédito INFONAVIT', c.creditoInfonavit)}${fila('Otras deducciones', c.otrasDed)}
          </tbody><tfoot><tr><td><b>Total deducciones</b></td><td style="text-align:right"><b>${money(c.deducciones)}</b></td></tr></tfoot></table></div>
      <p style="font-size:16px;text-align:right;margin-top:14px"><b>NETO A PAGAR: ${money(c.neto)}</b></p>
      ${d.novedades && d.novedades.nota ? `<p><b>Nota:</b> ${esc(d.novedades.nota)}</p>` : ''}
      <div class="firmas"><div>${esc(cf.razon_social)}</div><div>Recibí de conformidad: ${esc(e.nombres)} ${esc(e.apellidos)}</div></div>
      <p style="font-size:11px;color:#555;margin-top:20px">Representación impresa sin validez fiscal. El comprobante fiscal es el CFDI de nómina timbrado por el PAC de la empresa.</p>`;
  }
  function resumenNomina(p) {
    const t = p.totales;
    return `<div class="enc"><div><b style="font-size:16px">${esc(S.config.razon_social)}</b><br>RFC ${esc(S.config.nit)}</div><div style="text-align:right"><b>RESUMEN DE NÓMINA</b><br>${esc(fperiodo(p.periodo))} · ${esc(p.estado)}</div></div>
      <table><thead><tr><th>Trabajador</th><th>RFC</th><th style="text-align:right">Percepciones</th><th style="text-align:right">Deducciones</th><th style="text-align:right">Neto</th><th>Cuenta</th></tr></thead>
      <tbody>${p.detalle.map((d) => `<tr><td>${esc(d.empleado.nombres)} ${esc(d.empleado.apellidos)}</td><td>${esc(d.empleado.rfc || '')}</td><td style="text-align:right">${money(perc(d.calculo))}</td><td style="text-align:right">${money(d.calculo.deducciones)}</td><td style="text-align:right">${money(d.calculo.neto)}</td><td>${esc(d.empleado.banco || '')} ${esc(d.empleado.numero_cuenta || '')}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="2">Totales</td><td style="text-align:right">${money(perc(t))}</td><td style="text-align:right">${money(t.deducciones)}</td><td style="text-align:right">${money(t.neto)}</td><td></td></tr></tfoot></table>
      <br><table><tbody><tr><td>ISR retenido (enterar al SAT)</td><td style="text-align:right">${money(t.isrRetenido)}</td></tr><tr><td>Cuotas IMSS e INFONAVIT (trabajador + patrón)</td><td style="text-align:right">${money(t.pila)}</td></tr><tr><td>Impuesto sobre nómina (estatal)</td><td style="text-align:right">${money(t.isn)}</td></tr><tr><td>Provisiones de aguinaldo y prima vacacional</td><td style="text-align:right">${money(t.provisiones)}</td></tr><tr><td><b>Costo total para la empresa</b></td><td style="text-align:right"><b>${money(t.costoTotal)}</b></td></tr></tbody></table>`;
  }

  // ───────────────────────── Portal del empleado ─────────────────────────
  VISTAS.portal = async (el) => {
    const [d] = await Promise.all([api('GET', '/api/portal'), cargarOpc('horas', 'juegos')]);
    const e = d.empleado, v = d.vacaciones;
    const lunes = (() => { const x = new Date(hoy() + 'T00:00:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); })();
    const semana = d.horas.filter((h) => h.fecha >= lunes);
    const ACT = def('horas').fields.find((f) => f.k === 'actividad').options;
    const pendTareas = d.tareas.filter((t) => t.estado !== 'Hecha');
    el.innerHTML = `<div id="portal"><h1>Hola, ${esc(e.nombres.split(' ')[0])} 👋</h1><p class="muted">${esc(e.cargo || '')}${e.area ? ' · ' + esc(e.area) : ''} · ${esc(S.config.razon_social)}</p>
      <div class="kpis">
        ${v.saldo ? kpi('Vacaciones disponibles', `${numf(v.saldo.pendientes)} días`, `Ganados ${numf(v.saldo.ganados)} · tomados ${numf(v.saldo.usados)}`, 'ok') : ''}
        ${kpi('Mis tareas pendientes', String(pendTareas.length), pendTareas.filter((t) => t.fecha_limite && diasHasta(t.fecha_limite) < 0).length ? `${pendTareas.filter((t) => t.fecha_limite && diasHasta(t.fecha_limite) < 0).length} atrasada(s)` : 'Al día')}
        ${d.nominas.length ? kpi('Último pago', money(d.nominas[0].detalle.calculo.neto), esc(fperiodo(d.nominas[0].periodo))) : ''}
        ${kpi('En la empresa desde', esc(fdate(e.fecha_ingreso)))}
      </div>
      <div class="cols-2">
        <div class="card"><h2>🏖️ Mis vacaciones</h2>
          ${v.saldo ? `<form class="form-grid" id="fv">
            <label><span>Desde</span><input type="date" name="desde" min="${hoy()}" required></label><label><span>Hasta (incluido)</span><input type="date" name="hasta" min="${hoy()}" required></label>
            <p class="wide small" id="vdias"></p><label class="wide"><span>Nota (opcional)</span><input name="nota" maxlength="300" placeholder="Ej.: viaje familiar"></label>
            <div class="wide"><button class="primary" type="submit">Solicitar vacaciones</button></div></form>` : '<p class="muted">Su tipo de contrato no tiene vacaciones.</p>'}
          ${v.registros.length ? `<ul class="lista" style="margin-top:12px">${v.registros.map((x) => `<li><span>${esc(fdate(x.desde))} → ${esc(fdate(x.hasta))} · <b>${numf(x.dias_habiles)}</b> días ${x.tipo !== 'Disfrute' ? `<span class="small muted">(${esc(x.tipo)})</span>` : ''}</span><span>${badge(x.estado)} ${x.estado === 'Solicitada' ? `<button class="sm link" data-cancelar="${x.id}">Cancelar</button>` : ''}</span></li>`).join('')}</ul>` : ''}</div>
        <div class="card"><h2>✅ Mis tareas</h2>${d.tareas.length ? `<ul class="lista">${d.tareas.map((t) => `<li><span>${t.estado === 'Hecha' ? '<s>' : ''}<b>${esc(t.titulo)}</b>${t.estado === 'Hecha' ? '</s>' : ''}<br><span class="small muted">${esc([t.categoria, t.fecha_limite ? `límite ${fdate(t.fecha_limite)}` : ''].filter(Boolean).join(' · '))}</span>${t.fecha_limite && t.estado !== 'Hecha' ? venceBadge(t.fecha_limite, t) : ''}</span><span>${t.estado === 'Hecha' ? badge('Hecha') : `<button class="sm" data-hecha="${t.id}">✔ Hecha</button>`}</span></li>`).join('')}</ul>` : '<p class="muted">No tiene tareas asignadas.</p>'}</div>
      </div>
      <div class="card"><h2>⏱️ Mis horas</h2>
        <p class="small muted">Registre en qué juego trabajó cada día. Con esto la empresa sabe cuánto cuesta realmente cada juego.</p>
        <form class="form-grid" id="fh" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
          <label><span>Fecha</span><input type="date" name="fecha" value="${hoy()}" max="${hoy()}" required></label>
          <label><span>Juego / proyecto</span><select name="juego_id"><option value="">Trabajo general</option>${(S.opc.juegos || []).map((j) => `<option value="${j.id}">${esc(j.nombre)}</option>`).join('')}</select></label>
          <label><span>Horas</span><input type="number" name="horas" min="0.25" max="16" step="0.25" value="8" required></label>
          <label><span>Actividad</span><select name="actividad">${ACT.map((a) => `<option>${esc(a)}</option>`).join('')}</select></label>
          <label style="grid-column:span 2"><span>Qué hizo (opcional)</span><input name="nota" maxlength="300" placeholder="Ej.: arreglé el chat de voz"></label>
          <div style="align-self:end"><button class="primary" type="submit">＋ Registrar</button></div></form>
        <p style="margin:12px 0 4px"><b>Esta semana: ${numf(sum(semana, 'horas'))} h</b></p>
        ${d.horas.length ? `<ul class="lista">${d.horas.slice(0, 15).map((h) => `<li><span>${esc(fdate(h.fecha))} · <b>${numf(h.horas)} h</b> · ${esc(h.juego || 'Trabajo general')} <span class="small muted">${esc(h.actividad || '')}${h.nota ? ' — ' + esc(h.nota) : ''}</span></span>${h.fecha >= diasAtras(6) ? `<button class="sm link" data-borrar-hora="${h.id}">Borrar</button>` : ''}</li>`).join('')}</ul>` : ''}</div>
      <div class="cols-2">
        <div class="card"><h2>🧾 Mis recibos de nómina</h2>${d.nominas.length ? `<ul class="lista">${d.nominas.map((n, i) => `<li><span><b>${esc(fperiodo(n.periodo))}</b> · neto ${money(n.detalle.calculo.neto)}</span><button class="sm" data-desp="${i}">Ver / imprimir</button></li>`).join('')}</ul>` : '<p class="muted">Aún no hay nóminas pagadas.</p>'}
          ${d.prestaciones.length ? `<h3 style="margin-top:16px">Aguinaldo, PTU y otras prestaciones</h3><ul class="lista">${d.prestaciones.map((x) => `<li><span>${esc(x.tipo)} ${esc(x.periodo)}</span><span>${money(x.valor)} ${badge(x.estado)}</span></li>`).join('')}</ul>` : ''}</div>
        <div class="card"><h2>🧾 Mis reembolsos</h2>
          <p class="small muted">¿Pagó algo de la empresa con su dinero? Pida que se lo reembolsen. Solicite la factura (CFDI) a nombre de ${esc(S.config.razon_social)}, RFC ${esc(S.config.nit || '—')}.</p>
          <div class="toolbar"><button class="primary" id="reemb">＋ Pedir reembolso</button></div>
          ${d.reembolsos.length ? `<ul class="lista">${d.reembolsos.map((x) => `<li><span>${esc(fdate(x.fecha))} · <b>${esc(x.concepto)}</b>${x.nota && x.estado === 'Rechazado' ? `<br><span class="small muted">${esc(x.nota)}</span>` : ''}</span><span>${money(x.monto)} ${badge(x.estado)}</span></li>`).join('')}</ul>` : '<p class="muted">No ha pedido reembolsos.</p>'}
          ${d.activos.length ? `<h3 style="margin-top:16px">💻 Equipo a mi cargo</h3><ul class="lista">${d.activos.map((a) => `<li><span><b>${esc(a.nombre)}</b> <span class="small muted">${esc([a.marca_modelo, a.numero_serie && `serie ${a.numero_serie}`].filter(Boolean).join(' · '))}</span></span><span class="small muted">${a.fecha_asignacion ? `desde ${esc(fdate(a.fecha_asignacion))}` : ''}</span></li>`).join('')}</ul>` : ''}</div>
      </div>
      <div class="cols-2">
        <div class="card"><h2>📄 Mis datos</h2>
          <div class="toolbar"><button id="cert">📄 Constancia laboral</button><button id="editar">✏️ Actualizar contacto</button><button id="cuenta">🏦 Cambiar cuenta bancaria</button></div>
          <ul class="lista">${[['CURP', e.documento], ['RFC', e.rfc], ['NSS (IMSS)', e.nss], ['Contrato', e.tipo_contrato], ['Correo', e.email], ['Teléfono', e.telefono], ['Dirección', [e.direccion, e.ciudad].filter(Boolean).join(', ')], ['Contacto de emergencia', e.contacto_emergencia], ['AFORE', e.afore], ['Cuenta de nómina', [e.banco, e.tipo_cuenta, e.numero_cuenta].filter(Boolean).join(' · ')]].map(([k, x]) => `<li><span class="muted">${esc(k)}</span><span>${esc(x || '—')}</span></li>`).join('')}</ul></div>
      </div></div>`;
    const re = () => VISTAS.portal(el);
    const fv = $('#fv', el);
    if (fv) {
      const calc = async () => {
        const out = $('#vdias', el);
        if (!fv.desde.value || !fv.hasta.value) { out.textContent = ''; return; }
        if (fv.hasta.value < fv.desde.value) { out.innerHTML = '<span class="badge bad">La fecha final es anterior a la inicial</span>'; return; }
        try {
          const r = await api('GET', `/api/laboral/dias-habiles?desde=${fv.desde.value}&hasta=${fv.hasta.value}`);
          out.innerHTML = `Son <b>${r.dias} días hábiles</b>${r.festivos.length ? ` (no cuentan los festivos: ${r.festivos.map((f) => esc(fdate(f))).join(', ')})` : ''}.${r.dias > v.saldo.pendientes ? ' <span class="badge warn">Supera su saldo; la empresa puede aprobarlas como anticipadas.</span>' : ''}`;
        } catch (err) { out.textContent = err.message; }
      };
      fv.desde.addEventListener('change', () => { if (!fv.hasta.value || fv.hasta.value < fv.desde.value) fv.hasta.value = fv.desde.value; calc(); });
      fv.hasta.addEventListener('change', calc);
      fv.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try { const r = await api('POST', '/api/portal/vacaciones', { desde: fv.desde.value, hasta: fv.hasta.value, nota: fv.nota.value }); toast(`Solicitud enviada: ${r.dias_habiles} días hábiles. Le avisaremos cuando la aprueben.`); re(); } catch (err) { fallo(err); }
      });
    }
    $('#portal', el).addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-cancelar],[data-hecha],[data-desp],[data-borrar-hora]');
      if (!b) return;
      try {
        if (b.dataset.borrarHora) { await api('DELETE', `/api/portal/horas/${b.dataset.borrarHora}`); re(); return; }
        if (b.dataset.cancelar) { if (await confirmar('¿Cancelar esta solicitud de vacaciones?', { ok: 'Cancelar solicitud' })) { await api('DELETE', `/api/portal/vacaciones/${b.dataset.cancelar}`); re(); } }
        else if (b.dataset.hecha) { await api('PUT', `/api/portal/tareas/${b.dataset.hecha}`, { estado: 'Hecha' }); toast('¡Tarea completada!'); re(); }
        else { const n = d.nominas[Number(b.dataset.desp)]; vistaPrevia(`Recibo de nómina ${fperiodo(n.periodo)}`, desprendible({ periodo: n.periodo }, n.detalle)); }
      } catch (err) { fallo(err); }
    });
    $('#fh', el).addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      try { await api('POST', '/api/portal/horas', { fecha: f.fecha.value, juego_id: f.juego_id.value || null, horas: f.horas.value, actividad: f.actividad.value, nota: f.nota.value }); toast('Horas registradas'); re(); } catch (err) { fallo(err); }
    });
    $('#cert', el).addEventListener('click', () => vistaPrevia('Constancia laboral', certificadoLaboral(e)));
    $('#editar', el).addEventListener('click', () => {
      const m = modal('Actualizar mis datos de contacto', `<form class="form-grid" id="fd">${[['telefono', 'Teléfono', 'tel'], ['email', 'Correo', 'email'], ['direccion', 'Dirección', 'text'], ['ciudad', 'Ciudad', 'text'], ['contacto_emergencia', 'Contacto de emergencia (nombre y teléfono)', 'text']].map(([k, l, t]) => `<label class="${k === 'contacto_emergencia' ? 'wide' : ''}"><span>${l}</span><input type="${t}" name="${k}" value="${esc(e[k] || '')}" maxlength="300"></label>`).join('')}</form>`,
        { pie: '<button data-cerrar>Cancelar</button><button class="primary" id="fd-ok">Guardar</button>' });
      $('#fd-ok', m.el).addEventListener('click', async () => {
        const f = $('#fd', m.el), body = {};
        for (const x of f.elements) if (x.name) body[x.name] = x.value;
        try { await api('PUT', '/api/portal/datos', body); m.cerrar(); toast('Datos actualizados'); re(); } catch (err) { fallo(err); }
      });
    });
    $('#reemb', el).addEventListener('click', () => {
      const CATS = def('reembolsos').fields.find((f) => f.k === 'categoria').options;
      const m = modal('Pedir reembolso', `<form class="form-grid" id="fre">
        <label><span>Fecha del gasto <span class="req">*</span></span><input type="date" name="fecha" value="${hoy()}" max="${hoy()}" required></label>
        <label><span>Tipo de gasto</span><select name="categoria">${CATS.map((c) => `<option ${c.startsWith('6199') ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label class="wide"><span>Concepto <span class="req">*</span></span><input name="concepto" maxlength="300" required placeholder="Ej.: licencia de un plugin para Unity"></label>
        <label><span>Proveedor</span><input name="proveedor" maxlength="200"></label><label><span>Cómo pagó</span><select name="medio_pago"><option>Tarjeta</option><option>Transferencia</option><option>Efectivo</option></select></label>
        <label><span>Total pagado (con IVA) <span class="req">*</span></span><input type="number" name="monto" min="0.01" step="0.01" required></label><label><span>IVA incluido</span><input type="number" name="iva" min="0" step="0.01"></label>
        <label class="wide"><span>Folio fiscal (UUID) del CFDI</span><input name="folio_fiscal" maxlength="40" spellcheck="false" placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX"></label>
        <label class="wide"><span>Foto o PDF del comprobante</span><input type="file" name="archivo" accept="image/*,application/pdf"></label></form>`,
        { pie: '<button data-cerrar>Cancelar</button><button class="primary" id="fre-ok">Enviar solicitud</button>' });
      const f = $('#fre', m.el);
      f.monto.addEventListener('change', () => { if (!f.iva.value && f.monto.value) f.iva.value = (Number(f.monto.value) / 1.16 * 0.16).toFixed(2); });
      $('#fre-ok', m.el).addEventListener('click', async () => {
        if (!f.reportValidity()) return;
        const body = {};
        for (const x of f.elements) if (x.name && x.type !== 'file') body[x.name] = x.value;
        const file = f.archivo.files[0];
        try {
          if (file) {
            if (file.size > 15 * 1024 * 1024) return toast('El archivo supera 15 MB', true);
            body.archivo = { nombre: file.name, tipo: file.type, datos: await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(file); }) };
          }
          await api('POST', '/api/portal/reembolsos', body); m.cerrar(); toast('Solicitud enviada a Contabilidad'); re();
        } catch (err) { fallo(err); }
      });
    });
    $('#cuenta', el).addEventListener('click', () => {
      const m = modal('Cambiar cuenta bancaria', `<p class="small">Por seguridad, el cambio no es inmediato: Recursos Humanos lo verificará con usted antes de aplicarlo, para evitar que alguien desvíe su salario.</p>
        <form class="form-grid" id="fc"><label class="wide"><span>CLABE interbancaria (18 dígitos) o tarjeta de débito (16) <span class="req">*</span></span><input name="numero_cuenta" inputmode="numeric" maxlength="22" required></label>
        <label><span>Banco</span><input name="banco" placeholder="Se deduce de la CLABE"></label><label><span>Tipo de cuenta</span><select name="tipo_cuenta">${def('empleados').fields.find((x) => x.k === 'tipo_cuenta').options.map((o) => `<option>${esc(o)}</option>`).join('')}</select></label></form>`,
        { tam: 'sm', pie: '<button data-cerrar>Cancelar</button><button class="primary" id="fc-ok">Enviar solicitud</button>' });
      $('#fc-ok', m.el).addEventListener('click', async () => {
        const f = $('#fc', m.el);
        try { await api('POST', '/api/portal/cambio-cuenta', { banco: f.banco.value, tipo_cuenta: f.tipo_cuenta.value, numero_cuenta: f.numero_cuenta.value }); m.cerrar(); toast('Solicitud enviada a Recursos Humanos'); } catch (err) { fallo(err); }
      });
    });
  };

  // ───────────────────────── Contratos ─────────────────────────
  function plantillaContrato(k) {
    const c = S.config, lugar = lugarEmpresa() || '________';
    const e = (S.opc.empleados || []).find((x) => x.id === k.empleado_id);
    const t = (S.opc.terceros || []).find((x) => x.id === k.tercero_id);
    const parte = e ? { nombre: `${e.nombres} ${e.apellidos}`, doc: [e.documento && `CURP ${e.documento}`, e.rfc && `RFC ${e.rfc}`].filter(Boolean).join(' y ') || 'CURP ________', nss: e.nss, dir: [e.direccion, e.ciudad, e.codigo_postal && `C.P. ${e.codigo_postal}`].filter(Boolean).join(', ') }
      : t ? { nombre: t.nombre, doc: `RFC ${t.identificacion || '________'}`, dir: [t.direccion, t.ciudad, t.codigo_postal && `C.P. ${t.codigo_postal}`].filter(Boolean).join(', ') }
      : { nombre: k.contraparte || '________________', doc: 'RFC ________', dir: '' };
    const empresa = `<b>${esc(c.razon_social)}</b>, sociedad mexicana con RFC ${esc(c.nit || '________')}, representada por ${esc(c.representante || '________________')}${c.representante_doc ? `, quien se identifica con ${esc(c.representante_doc)}` : ''}${c.direccion ? `, con domicilio en ${esc(c.direccion)}, ${esc(lugar)}` : ''}`;
    const contraparte = `<b>${esc(parte.nombre)}</b>, con ${esc(parte.doc)}${parte.nss ? `, número de seguridad social ${esc(parte.nss)}` : ''}${parte.dir ? `, con domicilio en ${esc(parte.dir)}` : ''}`;
    const enc = `<div class="enc"><div><b>${esc(c.razon_social)}</b><br>RFC ${esc(c.nit)}</div><div style="text-align:right">${esc(lugar)}<br>${esc(flarga(k.fecha_inicio))}</div></div>`;
    const firmas = (a, b) => `<div class="firmas"><div>${a}<br>${esc(c.representante || 'Representante legal')}<br>${esc(c.razon_social)}</div><div>${b}<br>${esc(parte.nombre)}<br>${esc(parte.doc)}</div></div>`;
    const pi = `Las obras, programas de cómputo y su código fuente, diseños, arte, música, personajes, niveles, documentación y demás creaciones que se produzcan en ejecución de este contrato, incluidos los videojuegos de la empresa, se consideran realizadas por encargo y por cuenta de ${esc(c.razon_social)}, a quien corresponden en exclusiva todos los derechos patrimoniales, conforme a los artículos 83, 84 y 103 de la Ley Federal del Derecho de Autor y 163 de la Ley Federal del Trabajo, sin perjuicio de los derechos morales del autor.`;
    const conf = 'La información técnica, comercial, financiera, de usuarios, códigos, estrategias de lanzamiento y cualquier otra información de la empresa a la que se tenga acceso es confidencial y constituye secreto industrial en términos de la Ley Federal de Protección a la Propiedad Industrial; no podrá divulgarse ni usarse para fines distintos a este contrato, obligación que se mantendrá vigente durante el contrato y por cinco (5) años después de su terminación.';
    const jur = (t2) => `Para la interpretación y cumplimiento de este contrato las partes se someten a ${t2} de ${esc(lugar)}, renunciando a cualquier otro fuero que pudiera corresponderles.`;

    if (k.tipo === 'Laboral') {
      const tc = e && e.tipo_contrato && e.tipo_contrato !== HONOR && e.tipo_contrato !== ASIM ? e.tipo_contrato : 'Tiempo indeterminado';
      const inicio = esc(flarga(k.fecha_inicio));
      const duracion = {
        'Tiempo determinado': `Este contrato es por tiempo determinado, del ${inicio} al ${esc(flarga(k.fecha_fin))}, en términos del artículo 37 de la LFT, en virtud de ________ (indique la causa que justifica la temporalidad). Si subsiste la materia del trabajo al vencer el término, la relación se prorrogará mientras subsista dicha circunstancia (art. 39 LFT).`,
        'Obra determinada': `Este contrato es por obra determinada (art. 36 LFT), consistente en ${esc(k.objeto || '________')}, e inicia el ${inicio}; terminará al concluir la obra.`,
        'Periodo de prueba': `Este contrato es por tiempo indeterminado e inicia el ${inicio}, con un periodo de prueba de treinta (30) días (art. 39-A LFT). Si al término del periodo, a juicio de EL PATRÓN y tomando en cuenta la opinión de la Comisión Mixta de Productividad, Capacitación y Adiestramiento, EL TRABAJADOR no acredita las competencias requeridas, se dará por terminada la relación sin responsabilidad para EL PATRÓN.`,
        'Capacitación inicial': `Este contrato es de capacitación inicial (art. 39-B LFT) por un plazo de tres (3) meses a partir del ${inicio}, durante el cual EL TRABAJADOR adquirirá los conocimientos y habilidades necesarios para el puesto.`,
        'Por temporada': `Este contrato es por temporada (art. 39-F LFT), para labores discontinuas que se requieren en ________, e inicia el ${inicio}.`,
      }[tc] || `Este contrato es por tiempo indeterminado e inicia el ${inicio}.`;
      return `${enc}<h1>CONTRATO INDIVIDUAL DE TRABAJO POR ${esc(tc.toUpperCase().replace(/^POR /, ''))}</h1><br>
        <p>Contrato que celebran, por una parte, ${empresa}, a quien en lo sucesivo se le denominará <b>EL PATRÓN</b>, y por la otra ${contraparte}, a quien en lo sucesivo se le denominará <b>EL TRABAJADOR</b>, con fundamento en el artículo 25 de la Ley Federal del Trabajo (LFT) y al tenor de las siguientes cláusulas:</p>
        <p><b>PRIMERA. Puesto.</b> EL TRABAJADOR prestará sus servicios personales subordinados en el puesto de <b>${esc(e ? e.cargo : '________')}</b>, realizando las actividades propias del puesto y las conexas que le sean asignadas. ${k.objeto && tc !== 'Obra determinada' ? esc(k.objeto) : ''}</p>
        <p><b>SEGUNDA. Duración.</b> ${duracion}</p>
        <p><b>TERCERA. Lugar y jornada.</b> Los servicios se prestarán en ${esc(c.direccion || '________')}, ${esc(lugar)}, o en modalidad de teletrabajo conforme al capítulo XII Bis de la LFT cuando así se acuerde por escrito. La jornada será de ${esc(c.horas_dia || 8)} horas diarias sin exceder los máximos legales (art. 61 LFT), con al menos un día de descanso semanal con goce de salario íntegro, preferentemente el domingo (art. 69 LFT).</p>
        <p><b>CUARTA. Salario.</b> EL PATRÓN pagará a EL TRABAJADOR un salario mensual de <b>${money(k.valor || (e && e.salario))}</b>, pagadero ${esc((k.periodicidad || 'mensual').toLowerCase())}mente mediante transferencia electrónica, del cual se retendrán el ISR y las cuotas obreras del IMSS conforme a la ley. EL PATRÓN entregará el comprobante fiscal digital (CFDI) de cada pago.</p>
        <p><b>QUINTA. Prestaciones.</b> EL TRABAJADOR disfrutará de vacaciones conforme al artículo 76 de la LFT (12 días el primer año, con los incrementos de ley), con una prima vacacional del ${esc(c.prima_vacacional || 25)} %; de un aguinaldo anual de ${esc(c.aguinaldo_dias || 15)} días de salario pagadero antes del 20 de diciembre (art. 87); de los días de descanso obligatorio del artículo 74; y de la participación en las utilidades de la empresa en términos de ley.</p>
        <p><b>SEXTA. Seguridad social.</b> EL PATRÓN inscribirá a EL TRABAJADOR en el Instituto Mexicano del Seguro Social y en el INFONAVIT, y cubrirá las cuotas correspondientes.</p>
        <p><b>SÉPTIMA. Capacitación.</b> EL TRABAJADOR será capacitado y adiestrado conforme a los planes y programas de la empresa (art. 153-A LFT).</p>
        <p><b>OCTAVA. Propiedad intelectual.</b> ${pi}</p>
        <p><b>NOVENA. Confidencialidad.</b> ${conf} Su incumplimiento podrá ser causa de rescisión en términos del artículo 47 fracción IX de la LFT.</p>
        <p><b>DÉCIMA. Beneficiarios.</b> Para efectos del artículo 501 de la LFT, EL TRABAJADOR designa como beneficiario(s) a: ________________.</p>
        <p><b>DÉCIMA PRIMERA. Legislación.</b> En lo no previsto se estará a lo dispuesto por la LFT. ${jur('los Tribunales Laborales competentes')}</p>
        <p>Leído que fue el presente contrato y enteradas las partes de su contenido y alcance, lo firman por duplicado en ${esc(lugar)}, el ${inicio}.</p>${firmas('EL PATRÓN', 'EL TRABAJADOR')}`;
    }
    if (k.tipo === 'Servicios profesionales (honorarios)') {
      return `${enc}<h1>CONTRATO DE PRESTACIÓN DE SERVICIOS PROFESIONALES</h1><br>
        <p>Contrato que celebran, por una parte, ${empresa}, a quien en lo sucesivo se le denominará <b>EL CLIENTE</b>, y por la otra ${contraparte}, a quien en lo sucesivo se le denominará <b>EL PRESTADOR</b>, con fundamento en los artículos 2606 a 2615 del Código Civil Federal y sus correlativos del Código Civil de ${esc(c.estado || 'la entidad')}, al tenor de las siguientes cláusulas:</p>
        <p><b>PRIMERA. Objeto.</b> EL PRESTADOR se obliga a prestar, con plena autonomía técnica, con sus propios medios y sin subordinación, los siguientes servicios profesionales: ${esc(k.objeto || '________________')}.</p>
        <p><b>SEGUNDA. Honorarios.</b> EL CLIENTE pagará honorarios por <b>${money(k.valor)}</b> más el IVA correspondiente, de forma ${esc((k.periodicidad || 'mensual').toLowerCase())}, contra la entrega del CFDI respectivo. Cuando EL PRESTADOR sea persona física, EL CLIENTE efectuará las retenciones de ISR e IVA que establezcan las leyes fiscales.</p>
        <p><b>TERCERA. Vigencia.</b> Del ${esc(flarga(k.fecha_inicio))}${k.fecha_fin ? ` al ${esc(flarga(k.fecha_fin))}` : ' hasta la conclusión de los servicios'}.</p>
        <p><b>CUARTA. Independencia.</b> Entre las partes no existe relación de trabajo. EL PRESTADOR no está sujeto a horario ni a la dirección de EL CLIENTE, determina la forma de realizar los servicios y es responsable de sus propias obligaciones fiscales y de seguridad social. Este contrato no tiene por objeto la subcontratación de personal, prohibida por el artículo 12 de la LFT.</p>
        <p><b>QUINTA. Cesión de derechos.</b> ${pi} En lo que no quede comprendido en lo anterior, EL PRESTADOR transmite a EL CLIENTE los derechos patrimoniales sobre los entregables, en exclusiva y sin limitación territorial, por el plazo máximo que permita el artículo 33 de la Ley Federal del Derecho de Autor, contraprestación que queda incluida en los honorarios.</p>
        <p><b>SEXTA. Confidencialidad.</b> ${conf}</p>
        <p><b>SÉPTIMA. Terminación.</b> Cualquiera de las partes podrá dar por terminado este contrato con aviso escrito de quince (15) días naturales, pagándose los servicios efectivamente prestados.</p>
        <p><b>OCTAVA. Jurisdicción.</b> ${jur('las leyes y los tribunales competentes')}</p>
        <p>Leído que fue, lo firman por duplicado en ${esc(lugar)}, el ${esc(flarga(k.fecha_inicio))}.</p>${firmas('EL CLIENTE', 'EL PRESTADOR')}`;
    }
    if (k.tipo === 'Confidencialidad (NDA)') {
      return `${enc}<h1>CONVENIO DE CONFIDENCIALIDAD</h1><br>
        <p>Convenio que celebran ${empresa} y ${contraparte}, al tenor de las siguientes cláusulas:</p>
        <p><b>PRIMERA. Propósito.</b> ${esc(k.objeto || 'Las partes compartirán información para evaluar y/o ejecutar una relación comercial relacionada con el desarrollo, publicación o promoción de videojuegos.')}</p>
        <p><b>SEGUNDA. Información confidencial.</b> Es toda información técnica, comercial, financiera, de diseño, códigos fuente, versiones no publicadas, métricas, datos de usuarios y planes de negocio revelada por cualquier medio, la cual tiene el carácter de secreto industrial en términos de la Ley Federal de Protección a la Propiedad Industrial.</p>
        <p><b>TERCERA. Obligaciones.</b> La parte receptora usará la información solo para el propósito indicado, no la divulgará a terceros sin autorización escrita y la protegerá con al menos el mismo cuidado que su propia información.</p>
        <p><b>CUARTA. Exclusiones.</b> No es confidencial la información que sea de dominio público sin culpa de la receptora, que ya conociera legítimamente, o cuya revelación ordene una autoridad competente.</p>
        <p><b>QUINTA. Datos personales.</b> Si se comparten datos personales de usuarios o empleados, la receptora los tratará conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares y solo para el propósito de este convenio.</p>
        <p><b>SEXTA. Duración.</b> Este convenio rige desde el ${esc(flarga(k.fecha_inicio))} y las obligaciones de confidencialidad se mantendrán durante cinco (5) años después de terminada la relación entre las partes.</p>
        <p><b>SÉPTIMA. Devolución y penalidad.</b> Al terminar la relación o a solicitud de la parte reveladora, la receptora devolverá o destruirá la información recibida. El incumplimiento obliga al pago de los daños y perjuicios que se causen, sin perjuicio de las acciones penales que procedan.</p>
        <p><b>OCTAVA. Jurisdicción.</b> ${jur('las leyes federales y los tribunales competentes')}</p>
        <p>Lo firman en ${esc(lugar)}, el ${esc(flarga(k.fecha_inicio))}.</p>${firmas(esc(c.razon_social), 'LA OTRA PARTE')}`;
    }
    return `${enc}<h1>${esc(String(k.titulo).toUpperCase())}</h1><br>
      <p>Contrato que celebran ${empresa} y ${contraparte}, de ${esc(k.tipo.toLowerCase())}, al tenor de las siguientes cláusulas:</p>
      <p><b>PRIMERA. Objeto.</b> ${esc(k.objeto || '________________')}</p>
      <p><b>SEGUNDA. Contraprestación.</b> ${k.valor ? `${money(k.valor)} más IVA, con periodicidad ${esc((k.periodicidad || 'única').toLowerCase())}, contra la entrega del CFDI correspondiente.` : 'Según lo acordado entre las partes.'}</p>
      <p><b>TERCERA. Vigencia.</b> Desde el ${esc(flarga(k.fecha_inicio))}${k.fecha_fin ? ` hasta el ${esc(flarga(k.fecha_fin))}` : ''}${k.renovacion_auto ? ', prorrogable automáticamente por periodos iguales salvo aviso en contrario con treinta (30) días de anticipación' : ''}.</p>
      <p><b>CUARTA. Confidencialidad.</b> ${conf}</p>
      <p><b>QUINTA. Propiedad intelectual.</b> Cada parte conserva la titularidad de sus marcas, juegos y demás derechos de propiedad intelectual; cualquier licencia o transmisión de derechos deberá constar expresamente por escrito (art. 30 de la Ley Federal del Derecho de Autor).</p>
      <p><b>SEXTA. Jurisdicción.</b> ${jur('las leyes y los tribunales competentes')}</p>
      <p>Lo firman en ${esc(lugar)}, el ${esc(flarga(k.fecha_inicio))}.</p>${firmas(esc(c.razon_social), 'LA OTRA PARTE')}`;
  }
  VISTAS.contratos = (el) => vistaRecurso(el, 'contratos', {
    resumen: (rows) => {
      const vig = rows.filter((c) => c.estado === 'Vigente');
      const pronto = rows.filter((c) => c.fecha_fin && !CERRADO.includes(c.estado) && diasHasta(c.fecha_fin) <= 30);
      return `<div class="kpis">${kpi('Vigentes', String(vig.length))}${kpi('Vencen en 30 días o vencidos', String(pronto.length), '', pronto.length ? 'bad' : '')}${kpi('Valor contratos vigentes', money(sum(vig, 'valor')))}</div>`;
    },
    acciones: [
      { label: '📄 Borrador', fn: async (k) => { vistaPrevia(k.titulo, plantillaContrato(k) + '<p style="font-size:11px;color:#777;margin-top:30px">[Borrador generado automáticamente. Revíselo con un abogado antes de firmar y elimine esta nota.]</p>'); } },
      { label: '📎', si: (k) => k.documento_id && puede('documentos'), fn: (k) => { window.location.href = `/api/documentos/${k.documento_id}/descargar`; } },
    ],
  });

  // ───────────────────────── Documentos ─────────────────────────
  const tamano = (b) => (b > 1048576 ? NUM.format(Math.round(b / 104857.6) / 10) + ' MB' : NUM.format(Math.ceil(b / 1024)) + ' KB');
  function subirDocumento(re) {
    const d = def('documentos');
    const cat = d.fields.find((f) => f.k === 'categoria');
    const m = modal('Subir documento', `<form class="form-grid" id="fd">
      <label class="wide"><span>Archivo (máx. 15 MB) <span class="req">*</span></span><input type="file" name="archivo" required></label>
      <label>Nombre<input name="nombre" maxlength="300" placeholder="Si lo deja vacío se usa el nombre del archivo"></label>
      <label>Categoría<select name="categoria">${cat.options.map((o) => `<option>${esc(o)}</option>`).join('')}</select></label>
      <label>Vence / renovar el<input type="date" name="fecha_vencimiento"></label>
      <label class="wide">Descripción<textarea name="descripcion"></textarea></label></form>
      <p class="small muted">Ejemplos: certificado de Cámara de Comercio, RUT, estatutos, actas, declaraciones, contratos firmados, registros de marca y derechos de autor, piezas de marketing.</p>`,
      { pie: '<button data-cerrar>Cancelar</button><button class="primary" id="fd-ok">Subir</button>' });
    $('#fd-ok', m.el).addEventListener('click', async () => {
      const f = $('#fd', m.el), file = f.archivo.files[0];
      if (!file) return toast('Seleccione un archivo', true);
      if (file.size > 15 * 1024 * 1024) return toast('El archivo supera 15 MB', true);
      const btn = $('#fd-ok', m.el); btn.disabled = true; btn.textContent = 'Subiendo…';
      try {
        const datos = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(file); });
        await api('POST', '/api/documentos/subir', { nombre: f.nombre.value || file.name, categoria: f.categoria.value, fecha_vencimiento: f.fecha_vencimiento.value || null, descripcion: f.descripcion.value || null, archivo: { nombre: file.name, tipo: file.type, datos } });
        m.cerrar(); toast('Documento guardado'); re();
      } catch (e) { fallo(e); btn.disabled = false; btn.textContent = 'Subir'; }
    });
  }
  VISTAS.documentos = (el) => vistaRecurso(el, 'documentos', {
    toolbarExtra: puede('documentos', 'editar') ? '<button class="primary" id="subir">⬆️ Subir documento</button>' : '',
    extraCols: [{ label: 'Tamaño', num: true, html: (d) => (d.archivo_tamano ? tamano(d.archivo_tamano) : '') }],
    resumen: (rows) => `<div class="kpis">${kpi('Documentos', String(rows.length))}${kpi('Espacio usado', tamano(sum(rows, 'archivo_tamano')))}${kpi('Por vencer (30 días)', String(rows.filter((d) => d.fecha_vencimiento && diasHasta(d.fecha_vencimiento) <= 30).length))}</div>`,
    acciones: [{ label: '⬇️ Descargar', fn: (d) => { window.location.href = `/api/documentos/${d.id}/descargar`; } }],
    alMontar: (c, recargar) => $('#subir', c)?.addEventListener('click', () => subirDocumento(recargar)),
  });

  // ───────────────────────── Juegos ─────────────────────────
  VISTAS.juegos = async (el, [sub = 'lista']) => {
    el.innerHTML = tabs(el, 'juegos', [['lista', 'Portafolio'], ...(puede('contabilidad') ? [['rentabilidad', '💰 Rentabilidad']] : []), ['tienda', '🛒 Tienda'], ['jugadores', '📊 Jugadores'], ['play', '📱 Google Play'], ['tiendas', '🏪 Otras tiendas'], ['unity', '📈 Ingresos Unity Ads']], sub) + '<div id="jv"></div>';
    const jv = $('#jv', el);
    if (sub === 'jugadores') return vistaJugadores(jv);
    if (sub === 'tienda') return vistaTienda(jv);
    if (sub === 'rentabilidad') return vistaRentabilidad(jv);
    if (sub === 'tiendas') return vistaOtrasTiendas(jv);
    if (sub === 'unity') return vistaUnity(jv);
    if (sub === 'play') return vistaPlay(jv);
    return vistaJuegos(jv);
  };
  async function vistaOtrasTiendas(el) {
    const [d] = await Promise.all([api('GET', '/api/tiendas?dias=400'), cargar('juegos')]);
    const ed = puede('juegos', 'editar');
    const nombreJ = (id) => (id ? refLabel('juegos', id) : 'Sin juego');
    el.innerHTML = `${ed ? `<div class="card"><h2>📥 Importar informe de una tienda</h2>
      <p class="small">En <b>Microsoft Partner Center</b> → Análisis / Insights → <b>Descargas</b> (o el informe de adquisiciones) exporte el CSV; en <b>Steamworks</b> → Informes de ventas y activaciones → Exportar CSV. Luego súbalo aquí: el sistema reconoce las columnas y usted confirma.</p>
      <div class="form-grid"><label><span>Tienda</span><select id="t-tienda">${d.tiendas.map((t) => `<option>${esc(t)}</option>`).join('')}</select></label>
        <label><span>Juego</span><select id="t-juego"><option value="">— Sin juego —</option>${S.cache.juegos.map((j) => `<option value="${j.id}">${esc(j.nombre)}</option>`).join('')}</select></label>
        <label class="wide"><span>Archivo CSV</span><input type="file" id="t-arch" accept=".csv,.tsv,.txt"></label></div><div id="t-map"></div></div>` : ''}
      <div id="t-graf"></div>`;
    // ── Gráfico y resumen ──
    const tiendasCon = [...new Set(d.filas.map((x) => x.tienda))];
    const ultimos = (() => { const n = 60; return Array.from({ length: n }, (_, i) => diasAtras(n - 1 - i)); })();
    const clases = ['s1', 's2', 's3', 's4'];
    const series = [];
    if (d.play.length) series.push({ nombre: 'Google Play', clase: 's1', valores: ultimos.map((f) => sum(d.play.filter((x) => x.fecha === f), 'adquisiciones')) });
    for (const t of tiendasCon.slice(0, 4 - series.length)) series.push({ nombre: t, clase: clases[series.length], valores: ultimos.map((f) => sum(d.filas.filter((x) => x.tienda === t && x.fecha === f), 'adquisiciones')) });
    const tot = (t, k) => sum(d.filas.filter((x) => x.tienda === t), k);
    $('#t-graf', el).innerHTML = tiendasCon.length ? `<div class="kpis">${tiendasCon.map((t) => kpi(t, NUM.format(tot(t, 'adquisiciones')), `adquisiciones · ${NUM.format(tot(t, 'activos'))} usuarios activos (suma diaria)`)).join('')}${d.play.length ? kpi('Google Play', NUM.format(sum(d.play, 'adquisiciones')), 'instalaciones', '') : ''}</div>
      <div class="card"><h2>Adquisiciones por día y tienda (60 días)</h2>${graficoBarras(ultimos, series, { titulo: 'Adquisiciones diarias por tienda', etiqueta: (x) => String(Number(x.slice(8))), periodo: fdate, formato: (v) => NUM.format(v), cadaN: 4 })}
        <p class="small muted">Barras por tienda, una junto a otra. Pase el cursor para ver el valor de cada día.</p></div>
      <div class="cols-2"><div class="card"><h2>Importaciones</h2><ul class="lista">${d.importaciones.map((x) => `<li><span><b>${esc(x.tienda)}</b> · ${esc(nombreJ(x.juego_id))}</span><span class="small muted">${esc(fdate(x.desde))} → ${esc(fdate(x.hasta))}</span></li>`).join('')}</ul></div>
        <div class="card"><h2>Países principales</h2>${d.paises.length ? `<ul class="lista">${d.paises.slice(0, 10).map((x) => `<li><span>${esc(x.pais)} <span class="small muted">${esc(x.tienda)}</span></span><span>${NUM.format(x.adquisiciones)}</span></li>`).join('')}</ul>` : '<p class="muted small">El informe no traía países.</p>'}</div></div>` : '<p class="muted">Aún no ha importado informes de otras tiendas.</p>';
    if (!ed) return;
    // ── Importación ──
    let filas = [];
    $('#t-arch', el).addEventListener('change', async (e) => {
      const file = e.target.files[0]; if (!file) return;
      const buf = await file.arrayBuffer();
      const b = new Uint8Array(buf);
      let txt = b[0] === 0xff && b[1] === 0xfe ? new TextDecoder('utf-16le').decode(buf) : new TextDecoder('utf-8').decode(buf);
      if (txt.includes('\ufffd')) txt = new TextDecoder('windows-1252').decode(buf);
      filas = leerCSV(txt.replace(/^\ufeff/, ''));
      if (filas.length < 2) return toast('El archivo no tiene filas', true);
      const cab = filas[0];
      const g = (re) => cab.findIndex((h) => re.test(h));
      const sel = (id, l, idx, opc = true) => `<label><span>${l}</span><select id="${id}">${opc ? '<option value="-1">— No aplica —</option>' : ''}${cab.map((h, i) => `<option value="${i}" ${i === idx ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></label>`;
      $('#t-map', el).innerHTML = `<div class="form-grid" style="margin-top:12px">${sel('m-f', 'Fecha', Math.max(0, g(/fecha|date|d[ií]a|day/i)), false)}${sel('m-a', 'Adquisiciones / descargas', g(/adquis|acquisition|install|descarg|units|unidades|activations|activaciones/i))}
        ${sel('m-u', 'Usuarios activos', g(/activ.*usu|active|dau|daily.*users|usuarios/i))}${sel('m-i', 'Ingresos', g(/ingres|revenue|net|sales.*amount|monto|amount|ventas brutas|gross/i))}
        ${sel('m-m', 'Moneda', g(/moneda|currency/i))}${sel('m-p', 'País / mercado', g(/pa[ií]s|country|market|mercado|region/i))}
        <div class="wide toolbar"><button class="primary" id="m-ok">Revisar e importar</button><span class="small muted">${filas.length - 1} fila(s) en el archivo</span></div></div>`;
      $('#m-ok', el).addEventListener('click', async () => {
        const ix = Object.fromEntries(['f', 'a', 'u', 'i', 'm', 'p'].map((k) => [k, Number($('#m-' + k, el).value)]));
        const v = (r, k) => (ix[k] >= 0 ? r[ix[k]] : '');
        const datos = filas.slice(1).map((r) => ({ fecha: fechaBanco(v(r, 'f')), adquisiciones: ix.a >= 0 ? numeroBanco(v(r, 'a')) : 0, activos: ix.u >= 0 ? numeroBanco(v(r, 'u')) : 0, ingresos: ix.i >= 0 ? numeroBanco(v(r, 'i')) : 0, moneda: v(r, 'm'), pais: v(r, 'p') }))
          .filter((x) => x.fecha);
        if (!datos.length) return toast('Ninguna fila tiene una fecha reconocible. Revise la columna de fecha.', true);
        const fechas = datos.map((x) => x.fecha).sort();
        if (!(await confirmar(`Se importarán ${datos.length} fila(s) de ${$('#t-tienda', el).value} entre el ${fdate(fechas[0])} y el ${fdate(fechas[fechas.length - 1])}: ${NUM.format(sum(datos, 'adquisiciones'))} adquisiciones. Si ya había datos de esos días, se reemplazan.`, { ok: 'Importar', peligro: false }))) return;
        try { const r = await api('POST', '/api/tiendas/importar', { tienda: $('#t-tienda', el).value, juego_id: $('#t-juego', el).value || null, filas: datos.map((x) => ({ ...x, adquisiciones: Number.isFinite(x.adquisiciones) ? x.adquisiciones : 0, activos: Number.isFinite(x.activos) ? x.activos : 0, ingresos: Number.isFinite(x.ingresos) ? x.ingresos : 0 })) }); toast(`${r.importadas} registro(s) importados`); vistaOtrasTiendas(el); } catch (err) { fallo(err); }
      });
    });
  }

  async function vistaRentabilidad(el) {
    await cargar('juegos');
    const y = new Date().getFullYear(), m = mesActual();
    const PER = [['mes', 'Este mes', m, m], ['ant', 'Mes anterior', (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); })(), null], ['3m', 'Últimos 3 meses', null, m], ['anio', `Año ${y}`, `${y}-01`, m], ['12m', 'Últimos 12 meses', null, m]];
    PER[1][3] = PER[1][2];
    PER[2][2] = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 2); return d.toISOString().slice(0, 7); })();
    PER[4][2] = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 11); return d.toISOString().slice(0, 7); })();
    el.innerHTML = `<div class="toolbar"><label class="check">Periodo <select id="per">${PER.map(([k, l]) => `<option value="${k}" ${k === '3m' ? 'selected' : ''}>${l}</option>`).join('')}</select></label><span class="grow"></span><button id="rexp">⬇️ Exportar</button></div><div id="rv"></div>`;
    let datos;
    const pintar = async () => {
      const p = PER.find((x) => x[0] === $('#per', el).value);
      try { datos = await api('GET', `/api/rentabilidad?desde=${p[2]}&hasta=${p[3]}`); } catch (e) { return fallo(e); }
      const r = datos, filas = r.filas;
      const tot = (k) => sum(filas, k);
      const juegosConDatos = filas.filter((f) => f.totalIngresos || f.totalCostos);
      $('#rv', el).innerHTML = `${r.avisos.length ? `<div class="alerta warn small">${r.avisos.map((a) => '• ' + esc(a)).join('<br>')}</div>` : ''}
        <div class="kpis">${kpi('Ingresos de los juegos', money(tot('totalIngresos')))}${kpi('Costos', money(tot('totalCostos')))}${kpi('Resultado', money(tot('utilidad')), '', tot('utilidad') >= 0 ? 'ok' : 'bad')}${kpi('Horas registradas', numf(tot('horas')))}</div>
        ${juegosConDatos.length ? `<div class="card"><h2>Ingresos y costos por juego</h2>${graficoBarras(juegosConDatos.map((f) => String(f.id)), [{ nombre: 'Ingresos', clase: 's1', valores: juegosConDatos.map((f) => f.totalIngresos) }, { nombre: 'Costos', clase: 's2', valores: juegosConDatos.map((f) => f.totalCostos) }], { titulo: 'Ingresos y costos por juego', etiqueta: (id) => { const n = (filas.find((f) => String(f.id) === id) || {}).nombre || ''; return n.length > 14 ? n.slice(0, 13) + '…' : n; }, periodo: (id) => (filas.find((f) => String(f.id) === id) || {}).nombre })}</div>` : ''}
        <div class="tabla-wrap"><table><thead><tr><th>Juego</th><th class="num">Anuncios (Unity)</th><th class="num">Google Play</th><th class="num">Tienda</th><th class="num">Otros ingresos</th><th class="num">Personal</th><th class="num">Marketing</th><th class="num">Otros costos</th><th class="num">Resultado</th><th class="num">Margen</th><th class="num">Horas</th></tr></thead><tbody>
        ${filas.map((f) => `<tr><td><b>${esc(f.nombre)}</b></td><td class="num">${money(f.ingresos.unity)}</td><td class="num">${money(f.ingresos.play)}</td><td class="num">${money(f.ingresos.tienda)}</td><td class="num">${money(f.ingresos.manual)}</td>
          <td class="num">${money(f.costos.personal)}</td><td class="num">${money(f.costos.marketing)}</td><td class="num">${money(f.costos.directos)}</td><td class="num"><b style="color:var(--${f.utilidad >= 0 ? 'ok' : 'bad'})">${money(f.utilidad)}</b></td><td class="num">${f.margen === null ? '—' : pct(f.margen)}</td><td class="num">${numf(f.horas)}${f.costoHora ? `<br><span class="small muted">${money(f.costoHora)}/h</span>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <div class="card" style="margin-top:18px"><h3>¿De dónde salen los números?</h3><ul class="small">
          <li><b>Anuncios</b>: estadísticas de Unity por Game ID (USD × tipo de cambio ${esc(NUM.format(r.trm))}). <b>Google Play</b>: compras dentro de la app por paquete, antes de la comisión de Google. <b>Tienda</b>: ventas pagadas de la tienda del servidor.</li>
          <li><b>Otros ingresos y costos</b>: movimientos del Libro con el juego asignado (excepto los automáticos de Unity, Google Play, Stripe, nómina y publicidad, para no contarlos dos veces).</li>
          <li><b>Personal</b>: costo total de cada nómina liquidada (y honorarios de contratistas), repartido según las horas que cada persona registró en cada juego. <b>Marketing</b>: lo gastado en las campañas que empezaron en el periodo.</li></ul>
          ${puede('contabilidad', 'editar') ? `<label style="max-width:360px"><span>La tienda del servidor pertenece a</span><select id="tj"><option value="">— Sin asignar —</option>${S.cache.juegos.map((j) => `<option value="${j.id}" ${j.id === r.tienda_juego_id ? 'selected' : ''}>${esc(j.nombre)}</option>`).join('')}</select></label>` : ''}</div>`;
      $('#tj', el)?.addEventListener('change', async (e) => { try { await api('PUT', '/api/rentabilidad/config', { tienda_juego_id: e.target.value || null }); toast('Guardado'); pintar(); } catch (err) { fallo(err); } });
    };
    await pintar();
    $('#per', el).addEventListener('change', pintar);
    $('#rexp', el).addEventListener('click', () => csv(`rentabilidad-${datos.desde}-${datos.hasta}.csv`, ['Juego', 'Unity', 'Google Play', 'Tienda', 'Otros ingresos', 'Personal', 'Marketing', 'Otros costos', 'Resultado', 'Margen', 'Horas'],
      datos.filas.map((f) => [f.nombre, Math.round(f.ingresos.unity), Math.round(f.ingresos.play), Math.round(f.ingresos.tienda), Math.round(f.ingresos.manual), Math.round(f.costos.personal), Math.round(f.costos.marketing), Math.round(f.costos.directos), f.utilidad, f.margen === null ? '' : Math.round(f.margen * 1000) / 10, f.horas])));
  }

  async function vistaTienda(el) {
    const t = await api('GET', '/api/ventas/tienda?dias=400');
    if (!t.configurado && !t.ventas.length) {
      el.innerHTML = `<div class="card"><h2>🛒 Tienda del juego</h2><p>Conecte la tienda de su servidor (skins, pases, paquetes de ${esc(t.moneda_virtual)}) para ver ingresos, productos más vendidos, ARPPU y el saldo de moneda virtual. ${S.yo.admin ? 'Se configura en <a href="#/configuracion/integraciones">Configuración → Integraciones</a>.' : 'Pídale al administrador que la configure.'}</p></div>`;
      return;
    }
    const MV = t.moneda_virtual;
    el.innerHTML = `<div class="toolbar"><label class="check">Periodo <select id="dias"><option value="1">Hoy</option><option value="7">7 días</option><option value="30" selected>30 días</option><option value="90">90 días</option><option value="365">12 meses</option></select></label><span class="grow"></span>
      <span class="small muted">Datos de ${esc(haceCuanto(t.ultima_sync))} · se actualiza cada 15 min</span>${S.yo.admin ? '<button id="sync">🔄 Sincronizar ahora</button>' : ''}</div>
      ${t.error ? `<div class="alerta ${/ignorados/.test(t.error) ? 'warn' : 'bad'}">${esc(t.error)}</div>` : ''}<div id="tv"></div>`;
    const pintar = () => {
      const n = Number($('#dias', el).value), r = resumenTienda(t, n);
      const fechas = Array.from({ length: Math.max(n, 7) }, (_, i) => diasAtras(Math.max(n, 7) - 1 - i));
      const serie = fechas.map((f) => r.cop(r.pag.filter((x) => x.fecha.slice(0, 10) === f)));
      const agrupar = (rows, k, val) => { const o = {}; for (const x of rows) { const g = (o[x[k] || '—'] ||= { n: 0, v: 0 }); g.n += x.cantidad || 1; g.v += val(x); } return Object.entries(o).sort((a, b) => b[1].v - a[1].v); };
      const prods = agrupar(r.pag, 'producto', (x) => aCOP(x.precio * x.cantidad, x.moneda, t.trm) || 0).slice(0, 12);
      const cats = agrupar(r.pag, 'categoria', (x) => aCOP(x.precio * x.cantidad, x.moneda, t.trm) || 0);
      const plats = agrupar(r.pag, 'plataforma', (x) => aCOP(x.precio * x.cantidad, x.moneda, t.trm) || 0);
      const desde = diasAtras(n - 1);
      const cons = t.consumos.filter((x) => x.fecha.slice(0, 10) >= desde);
      const vendidaPer = r.pag.reduce((a, x) => a + x.moneda_virtual * x.cantidad, 0), gastadaPer = sum(cons, 'costo');
      const topCons = (() => { const o = {}; for (const x of cons) { const g = (o[x.producto] ||= { n: 0, v: 0, c: x.categoria }); g.n++; g.v += x.costo; } return Object.entries(o).sort((a, b) => b[1].v - a[1].v).slice(0, 12); })();
      const saldoMV = t.saldo_virtual.vendida - t.saldo_virtual.gastada;
      const tabla = (titulo, filas, extra = '') => `<div class="card"><h2>${titulo}</h2>${filas.length ? `<div class="tabla-wrap"><table><thead><tr><th>Nombre</th><th class="num">Unidades</th><th class="num">Ingresos</th><th class="num">%</th></tr></thead><tbody>${filas.map(([k, g]) => `<tr><td>${esc(k)}</td><td class="num">${NUM.format(g.n)}</td><td class="num">${money(g.v)}</td><td class="num">${pct(g.v / (r.total || 1))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Sin ventas en este periodo.</p>'}${extra}</div>`;
      $('#tv', el).innerHTML = `<div class="kpis">
          ${kpi('Ingresos', money(r.total), `${r.compras} compra(s)${r.otras.length ? ` · +${r.otras.length} en otras monedas` : ''}`, 'ok')}
          ${kpi('Jugadores que pagaron', NUM.format(r.compradores), 'Compradores únicos')}
          ${kpi('ARPPU', money(r.arppu), 'Ingreso por jugador que paga')}
          ${kpi('Ticket promedio', money(r.ticket), 'Por compra')}
          ${kpi('Reembolsos', pct(r.tasaReemb), `${r.reemb.length} de ${r.v.length}`, r.tasaReemb > 0.05 ? 'bad' : '')}
        </div>
        <div class="card"><h2>Ingresos por día (en pesos)</h2>${graficoBarras(fechas, [{ nombre: 'Ingresos de la tienda', clase: 's1', valores: serie }], { titulo: 'Ingresos diarios de la tienda del juego', etiqueta: (x) => String(Number(x.slice(8))), periodo: fdate, cadaN: fechas.length > 31 ? Math.ceil(fechas.length / 15) : fechas.length > 14 ? 2 : 0 })}
          <p class="small muted">USD convertidos a un tipo de cambio de ${esc(NUM.format(t.trm))}. Esta pestaña es para analizar productos y jugadores; el dinero que entra a Contabilidad se toma de Stripe (y de Google Play), para no contarlo dos veces.</p></div>
        <div class="cols-2">${tabla('🏆 Productos más vendidos', prods)}${tabla('Por categoría', cats, plats.length > 1 ? `<h3 style="margin-top:14px">Por plataforma</h3><ul class="lista">${plats.map(([k, g]) => `<li><span>${esc(k)}</span><span>${money(g.v)} · ${pct(g.v / (r.total || 1))}</span></li>`).join('')}</ul>` : '')}</div>
        ${t.saldo_virtual.vendida || t.consumos.length ? `<div class="card"><h2>💎 Economía de ${esc(MV)}</h2>
          <div class="kpis">${kpi(`${MV} vendidos`, NUM.format(vendidaPer), 'En el periodo')}${kpi(`${MV} gastados`, NUM.format(gastadaPer), 'En skins y objetos')}${kpi(`${MV} sin gastar (total)`, NUM.format(saldoMV), 'Contenido que la empresa aún debe entregar', saldoMV > 0 ? '' : 'ok')}</div>
          <p class="small muted">Los ${esc(MV)} que los jugadores compraron y aún no gastan son, contablemente, un <b>ingreso diferido</b> (una obligación con el jugador). Coméntelo con su contador para el cierre del año.</p>
          ${topCons.length ? `<div class="tabla-wrap"><table><thead><tr><th>Objeto comprado con ${esc(MV)}</th><th>Categoría</th><th class="num">Veces</th><th class="num">${esc(MV)} gastados</th></tr></thead><tbody>${topCons.map(([k, g]) => `<tr><td>${esc(k)}</td><td>${esc(g.c)}</td><td class="num">${NUM.format(g.n)}</td><td class="num">${NUM.format(g.v)}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>` : ''}`;
    };
    pintar();
    $('#dias', el).addEventListener('change', pintar);
    $('#sync', el)?.addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Sincronizando…';
      try { const x = await api('POST', '/api/ventas/sincronizar', {}); if (x.tienda && !x.tienda.ok) toast(x.tienda.error, true); else toast(`Tienda: ${x.tienda ? x.tienda.ventas : 0} ventas`); } catch (err) { fallo(err); }
      router();
    });
  }

  async function vistaJugadores(el) {
    const a = await api('GET', '/api/analitica');
    if (!a.ga.configurado && !a.servidor.configurado && !a.ga.diario.length) {
      el.innerHTML = `<div class="card"><h2>📊 Jugadores</h2><p>Conecte Google Analytics / Firebase (usuarios activos y retención) y su servidor multijugador (jugadores en línea). ${S.yo.admin ? 'Se configura en <a href="#/configuracion/integraciones">Configuración → Integraciones</a>.' : 'Pídale al administrador que lo configure.'}</p></div>`;
      return;
    }
    const r = resumenJugadores(a);
    const d = a.ga.diario.slice(-30);
    // Servidor: máximo por hora de las últimas 48 h
    const horas = Array.from({ length: 48 }, (_, i) => { const t = new Date(Date.now() - (47 - i) * 3600e3); t.setMinutes(0, 0, 0); return t.getTime(); });
    const porHora = horas.map((h) => { const xs = a.servidor.muestras.filter((m) => m.ts >= h && m.ts < h + 3600e3 && m.en_linea && r.clave in m.datos); return xs.length ? Math.max(...xs.map((m) => m.datos[r.clave])) : 0; });
    el.innerHTML = `<div class="toolbar"><span class="grow"></span><span class="small muted">Analytics: ${esc(haceCuanto(a.ga.ultima_sync))} · Servidor: revisado cada 5 min</span>${S.yo.admin ? '<button id="sync">🔄 Actualizar ahora</button>' : ''}</div>
      ${a.ga.error ? `<div class="alerta bad">Google Analytics: ${esc(a.ga.error)}</div>` : ''}${a.servidor.error ? `<div class="alerta bad">Servidor: ${esc(a.servidor.error)}</div>` : ''}
      <div class="kpis">
        ${r.ultM ? kpi('Servidor ahora', r.ultM.en_linea ? (r.enLinea !== null && r.enLinea !== undefined ? NUM.format(r.enLinea) : '🟢') : '🔴 Caído', r.ultM.en_linea ? `${esc((r.clave || '').replace(/_/g, ' '))} · disponible ${pct(r.disponibilidad)} (24 h)` : esc(fts(r.ultM.ts)), r.ultM.en_linea ? 'ok' : 'bad') : ''}
        ${r.ult ? kpi('Activos (último día)', NUM.format(r.ult.activos), esc(fdate(r.ult.fecha))) : ''}
        ${d.length ? kpi('Promedio diario (7 días)', NUM.format(r.prom7), `${NUM.format(r.nuevos7)} jugadores nuevos`) : ''}
        ${Number.isFinite(r.d1) ? kpi('Retención día 1', pct(r.d1), 'Referencia juegos móviles: 25–40 %', r.d1 >= 0.25 ? 'ok' : 'bad') : ''}
        ${Number.isFinite(r.d7) ? kpi('Retención día 7', pct(r.d7), 'Referencia: 8–15 %', r.d7 >= 0.08 ? 'ok' : 'bad') : ''}
        ${r.dur ? kpi('Duración de sesión', duracion(r.dur), 'Promedio 7 días') : ''}
      </div>
      ${d.length ? `<div class="card"><h2>Jugadores activos por día</h2>${graficoBarras(d.map((x) => x.fecha), [{ nombre: 'Jugadores activos', clase: 's1', valores: d.map((x) => x.activos) }], { titulo: 'Jugadores activos por día', etiqueta: (x) => String(Number(x.slice(8))), periodo: fdate, formato: (v) => NUM.format(v), cadaN: d.length > 14 ? 2 : 0 })}</div>` : ''}
      ${a.servidor.muestras.length && r.clave ? `<div class="card"><h2>Servidor multijugador · ${esc(r.clave.replace(/_/g, ' '))} (máximo por hora, 48 h)</h2>${graficoBarras(horas.map((h) => String(h)), [{ nombre: r.clave.replace(/_/g, ' '), clase: 's1', valores: porHora }], { titulo: 'Jugadores en el servidor por hora', etiqueta: (h) => `${new Date(Number(h)).getHours()}h`, periodo: (h) => fts(Number(h)), formato: (v) => NUM.format(v), cadaN: 6 })}
        ${r.ultM && Object.keys(r.ultM.datos).length > 1 ? `<p class="small">Último reporte: ${Object.entries(r.ultM.datos).map(([k, v]) => `<b>${esc(k.replace(/_/g, ' '))}</b> ${NUM.format(v)}`).join(' · ')}</p>` : ''}</div>` : ''}
      ${a.ga.retencion.length ? `<div class="card"><h2>Retención por cohorte</h2><p class="small muted">Cada fila son las personas que abrieron el juego por primera vez ese día, y qué porcentaje volvió al día siguiente y a la semana.</p>
        <div class="tabla-wrap"><table><thead><tr><th>Primer día</th><th class="num">Jugadores nuevos</th><th class="num">Volvieron día 1</th><th class="num">Volvieron día 7</th></tr></thead><tbody>
        ${[...a.ga.retencion].reverse().map((c) => `<tr><td>${esc(fdate(c.cohorte))}</td><td class="num">${NUM.format(c.d0)}</td><td class="num">${pct(c.d1 / c.d0)}</td><td class="num">${pct(c.d7 / c.d0)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
    $('#sync', el)?.addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Actualizando…';
      try { const x = await api('POST', '/api/analitica/sincronizar', {}); const errs = [x.ga && !x.ga.ok ? x.ga.error : '', x.servidor && !x.servidor.ok ? x.servidor.error : ''].filter(Boolean); toast(errs.length ? errs.join(' · ') : 'Actualizado', errs.length > 0); } catch (err) { fallo(err); }
      router();
    });
  }

  async function vistaPlay(el) {
    const d = await api('GET', '/api/play/estadisticas?dias=400');
    await cargar('juegos');
    if (!d.configurado && !d.estadisticas.length) {
      el.innerHTML = `<div class="card"><h2>📱 Google Play</h2><p>Aún no está conectado con Google Play. ${S.yo.admin ? 'Configúrelo en <a href="#/configuracion/integraciones">Configuración → Integraciones</a>.' : 'Pídale al administrador que lo configure en Configuración → Integraciones.'}</p></div>`;
      return;
    }
    const nombre = (pkg) => { const j = S.cache.juegos.find((x) => String(x.paquete || '').trim() === pkg); return j ? j.nombre : pkg; };
    const paquetes = [...new Set([...d.estadisticas.map((r) => r.paquete), ...d.resenas.map((r) => r.paquete)])];
    el.innerHTML = `<div class="toolbar"><label class="check">Periodo <select id="dias"><option value="7">7 días</option><option value="30" selected>30 días</option><option value="90">90 días</option><option value="365">12 meses</option></select></label>
      ${paquetes.length > 1 ? `<label class="check">Juego <select id="pkg"><option value="">Todos</option>${paquetes.map((p) => `<option value="${esc(p)}">${esc(nombre(p))}</option>`).join('')}</select></label>` : ''}
      <span class="grow"></span><span class="small muted">Datos de ${esc(haceCuanto(d.ultima_sync))} · Google publica con 1–3 días de retraso</span>${S.yo.admin ? '<button id="sync">🔄 Sincronizar ahora</button>' : ''}</div>
      ${d.ultimo_error ? `<div class="alerta bad">Último error al sincronizar: ${esc(d.ultimo_error)}</div>` : ''}<div id="pv"></div>`;
    const pintar = () => {
      const n = Number($('#dias', el).value), pk = $('#pkg', el) ? $('#pkg', el).value : '';
      const f = (rows) => (pk ? rows.filter((r) => r.paquete === pk) : rows);
      const dd = { estadisticas: f(d.estadisticas), ventas: f(d.ventas), resenas: f(d.resenas) };
      const r = resumenPlay(dd, n);
      const fechas = Array.from({ length: n }, (_, i) => diasAtras(n - 1 - i));
      const serie = (k) => fechas.map((x) => sum(dd.estadisticas.filter((e) => e.fecha === x), k));
      const desde = diasAtras(n - 1);
      const prod = {};
      for (const v of dd.ventas.filter((x) => x.fecha >= desde)) { const k = `${v.paquete}|${v.producto}|${v.moneda}`; const a = (prod[k] ||= { ...v, pedidos: 0, monto: 0 }); a.pedidos += v.pedidos; a.monto += v.monto; }
      const prods = Object.values(prod).sort((a, b) => b.pedidos - a.pedidos);
      const dist = [5, 4, 3, 2, 1].map((e) => [e, dd.resenas.filter((x) => x.estrellas === e).length]);
      const maxDist = Math.max(1, ...dist.map((x) => x[1]));
      $('#pv', el).innerHTML = `<div class="kpis">
          ${kpi('Instalaciones', NUM.format(r.inst), `Desinstalaciones: ${NUM.format(r.desinst)}`, 'ok')}
          ${kpi('Crecimiento neto', NUM.format(r.inst - r.desinst), 'Instalaciones − desinstalaciones', r.inst - r.desinst >= 0 ? 'ok' : 'bad')}
          ${kpi('Dispositivos activos', r.activos ? NUM.format(r.activos) : '—', r.ultimaFecha ? `Al ${esc(fdate(r.ultimaFecha))}` : '')}
          ${kpi('Calificación', r.calificacion ? `${NUM.format(r.calificacion)} ★` : '—', r.calificacion ? estrellas(r.calificacion) : '')}
          ${kpi('Compras en la app', String(r.pedidos), Object.entries(r.porMoneda).map(([m, v]) => `${esc(m)} ${NUM.format(Math.round(v * 100) / 100)}`).join(' · ') || 'Sin ventas en el periodo')}
        </div>
        <div class="card"><h2>Instalaciones y desinstalaciones por día</h2>${graficoBarras(fechas, [{ nombre: 'Instalaciones', clase: 's1', valores: serie('instalaciones') }, { nombre: 'Desinstalaciones', clase: 's2', valores: serie('desinstalaciones') }], { titulo: 'Instalaciones y desinstalaciones diarias en Google Play', etiqueta: (x) => String(Number(x.slice(8))), periodo: fdate, formato: (v) => NUM.format(v), cadaN: n > 31 ? Math.ceil(n / 15) : n > 14 ? 2 : 0 })}
          <p class="small muted">Pase el cursor sobre una barra para ver el valor. Los últimos días pueden aparecer vacíos hasta que Google publique el informe.</p></div>
        <div class="cols-2">
          <div class="card"><h2>🛒 Compras dentro de la app</h2>${prods.length ? `<div class="tabla-wrap"><table><thead><tr><th>Producto</th><th class="num">Pedidos</th><th class="num">Monto</th></tr></thead><tbody>
            ${prods.map((v) => `<tr><td>${esc(v.producto)}${paquetes.length > 1 ? `<br><span class="small muted">${esc(nombre(v.paquete))}</span>` : ''}</td><td class="num">${NUM.format(v.pedidos)}</td><td class="num">${esc(v.moneda)} ${NUM.format(Math.round(v.monto * 100) / 100)}</td></tr>`).join('')}</tbody></table></div>
            <p class="small muted">Montos en la moneda del comprador, antes de la comisión de Google. El valor neto en pesos llega a Contabilidad con el informe mensual de ganancias.</p>` : '<p class="muted">Sin compras en este periodo.</p>'}</div>
          <div class="card"><h2>⭐ Reseñas recientes</h2>
            ${dd.resenas.length ? `<div class="grid" style="grid-template-columns:auto 1fr auto;gap:4px 10px;align-items:center;margin-bottom:12px">${dist.map(([e, c]) => `<span class="small">${e} ★</span><div class="bar"><span style="width:${(c / maxDist) * 100}%"></span></div><span class="small muted">${c}</span>`).join('')}</div>
            <ul class="lista" id="resenas">${dd.resenas.slice(0, 15).map((x) => `<li style="display:block" data-id="${esc(x.id)}"><div><b>${esc(estrellas(x.estrellas))}</b> <span class="small muted">${esc(x.autor)} · ${esc(x.fecha ? fts(Date.parse(x.fecha)) : '')}${x.version ? ` · v${esc(x.version)}` : ''}${x.dispositivo ? ` · ${esc(x.dispositivo)}` : ''}</span> ${x.respondida ? '<span class="badge ok">Respondida</span>' : '<span class="badge warn">Sin responder</span>'}
              ${puede('juegos', 'editar') ? `<button class="sm" data-responder>${x.respondida ? '✏️ Editar respuesta' : '💬 Responder'}</button>` : ''}</div><div>${esc(x.texto)}</div>
              ${x.respuesta ? `<div class="small" style="margin:6px 0 0 14px;padding-left:10px;border-left:3px solid var(--border)"><b>Su respuesta:</b> ${esc(x.respuesta)}</div>` : ''}</li>`).join('')}</ul>
            <p class="small muted">Google solo entrega por API las reseñas de los últimos 7 días; el sistema las va guardando para que tenga el historial.</p>` : '<p class="muted">No hay reseñas recientes (Google solo entrega las de la última semana).</p>'}</div>
        </div>`;
    };
    pintar();
    $('#dias', el).addEventListener('change', pintar);
    $('#pkg', el)?.addEventListener('change', pintar);
    $('#pv', el).addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-responder]'); if (!b) return;
      const rv = d.resenas.find((x) => x.id === b.closest('li').dataset.id);
      const nombre1 = String(rv.autor || '').split(' ')[0];
      const PLANTILLAS = [
        ['Agradecer', `¡Gracias, ${nombre1}! Nos alegra mucho que disfrutes Último Refugio. Seguimos trabajando en nuevas actualizaciones. 🧟`],
        ['Problema técnico', `Hola ${nombre1}, lamentamos el inconveniente. ¿Nos escribes a impulsocapitalciudadano@gmail.com con el modelo de tu celular? Lo revisamos para la próxima actualización.`],
        ['Anuncios', `Hola ${nombre1}, gracias por tu opinión. Puedes quitar los anuncios con la compra «Sin anuncios» en la Tienda, y estamos ajustando su frecuencia.`],
      ];
      const m = modal(`Responder a ${rv.autor}`, `<p><b>${esc(estrellas(rv.estrellas))}</b> ${esc(rv.texto)}</p>
        <div class="toolbar">${PLANTILLAS.map(([n], i) => `<button type="button" class="sm" data-pl="${i}">${esc(n)}</button>`).join('')}</div>
        <label><span>Su respuesta (pública en Google Play)</span><textarea id="rt" maxlength="350">${esc(rv.respuesta || '')}</textarea></label><p class="small muted" id="rc"></p>`,
        { pie: '<button data-cerrar>Cancelar</button><button class="primary" id="r-ok">Publicar respuesta</button>' });
      const ta = $('#rt', m.el), rc = $('#rc', m.el);
      const contar = () => { rc.textContent = `${ta.value.length} / 350 caracteres`; };
      ta.addEventListener('input', contar); contar();
      $$('[data-pl]', m.el).forEach((x) => x.addEventListener('click', () => { ta.value = PLANTILLAS[Number(x.dataset.pl)][1].slice(0, 350); contar(); ta.focus(); }));
      $('#r-ok', m.el).addEventListener('click', async () => {
        try { const r = await api('POST', `/api/play/resenas/${encodeURIComponent(rv.id)}/responder`, { texto: ta.value }); rv.respondida = 1; rv.respuesta = r.respuesta; m.cerrar(); toast('Respuesta publicada en Google Play'); pintar(); } catch (err) { fallo(err); }
      });
    });
    $('#sync', el)?.addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Sincronizando…';
      try { const r = await api('POST', '/api/integraciones/play/sincronizar', {}); toast(`Google Play: ${r.estadisticas} días, ${r.ventas} ventas, ${r.resenas} reseñas`); router(); } catch (err) { fallo(err); e.target.disabled = false; e.target.textContent = '🔄 Sincronizar ahora'; }
    });
  }

  async function vistaUnity(el) {
    const d = await api('GET', '/api/unity/estadisticas?dias=400');
    await cargar('juegos');
    if (!d.configurado && !d.filas.length) {
      el.innerHTML = `<div class="card"><h2>📈 Ingresos de Unity Ads</h2><p>Aún no está conectado con Unity. ${S.yo.admin ? 'Configúrelo en <a href="#/configuracion/integraciones">Configuración → Integraciones</a>.' : 'Pídale al administrador que lo configure en Configuración → Integraciones.'}</p></div>`;
      return;
    }
    const nombreJuego = (gid) => { const j = S.cache.juegos.find((x) => String(x.unity_game_id || '').trim() === gid); return j ? j.nombre : gid ? `Game ID ${gid}` : 'Sin identificar'; };
    el.innerHTML = `<div class="toolbar"><label class="check">Periodo <select id="dias"><option value="7">7 días</option><option value="30" selected>30 días</option><option value="90">90 días</option><option value="365">12 meses</option></select></label>
      <span class="grow"></span><span class="small muted">Datos de ${esc(haceCuanto(d.ultima_sync))} · T. C. ${esc(NUM.format(d.trm))}</span>${S.yo.admin ? '<button id="sync">🔄 Sincronizar ahora</button>' : ''}</div>
      ${d.ultimo_error ? `<div class="alerta bad">Último error al sincronizar: ${esc(d.ultimo_error)}</div>` : ''}
      <div id="uv"></div>`;
    const pintar = () => {
      const n = Number($('#dias', el).value), desde = diasAtras(n - 1);
      const rows = d.filas.filter((f) => f.fecha >= desde);
      const fechas = Array.from({ length: n }, (_, i) => diasAtras(n - 1 - i));
      const porDia = fechas.map((f) => sum(rows.filter((r) => r.fecha === f), 'ingresos'));
      const tot = { usd: sum(rows, 'ingresos'), vistas: sum(rows, 'vistas') };
      const grupos = {};
      for (const r of rows) { const k = `${r.game_id}|${r.plataforma}`; const g = (grupos[k] ||= { game_id: r.game_id, plataforma: r.plataforma, usd: 0, vistas: 0, inicios: 0, solicitudes: 0, disponibles: 0 }); g.usd += r.ingresos; g.vistas += r.vistas; g.inicios += r.inicios; g.solicitudes += r.solicitudes; g.disponibles += r.disponibles; }
      const lista = Object.values(grupos).sort((a, b) => b.usd - a.usd);
      const relleno = (g) => (g.solicitudes ? pct(g.disponibles / g.solicitudes) : '—');
      $('#uv', el).innerHTML = `<div class="kpis">${kpi('Ingresos', usd(tot.usd), `≈ ${money(tot.usd * d.trm)}`, 'ok')}${kpi('Promedio diario', usd(tot.usd / n))}${kpi('Anuncios vistos', NUM.format(tot.vistas))}${kpi('eCPM', ecpm(tot), 'Ingreso por cada 1.000 anuncios vistos')}</div>
        <div class="card"><h2>Ingresos por día (US$)</h2>${graficoBarras(fechas, [{ nombre: 'Ingresos Unity Ads', clase: 's1', valores: porDia }], { titulo: 'Ingresos diarios de Unity Ads', etiqueta: (f) => String(Number(f.slice(8))), periodo: fdate, formato: usd, eje: (v) => 'US$ ' + NUM.format(Math.round(v * 100) / 100), cadaN: n > 31 ? Math.ceil(n / 15) : n > 14 ? 2 : 0 })}<p class="small muted">Pase el cursor sobre una barra para ver el valor. Unity reporta en dólares; el valor en pesos es aproximado con la TRM configurada.</p></div>
        <div class="tabla-wrap"><table><thead><tr><th>Juego</th><th>Plataforma</th><th class="num">Ingresos (US$)</th><th class="num">≈ MXN</th><th class="num">Vistas</th><th class="num">Inicios</th><th class="num">eCPM</th><th class="num">Tasa de relleno</th></tr></thead>
        <tbody>${lista.map((g) => `<tr><td><b>${esc(nombreJuego(g.game_id))}</b></td><td>${esc(g.plataforma)}</td><td class="num">${usd(g.usd)}</td><td class="num">${money(g.usd * d.trm)}</td><td class="num">${NUM.format(g.vistas)}</td><td class="num">${NUM.format(g.inicios)}</td><td class="num">${ecpm(g)}</td><td class="num">${relleno(g)}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Sin datos en este periodo.</td></tr>'}</tbody></table></div>
        ${lista.some((g) => !S.cache.juegos.some((j) => String(j.unity_game_id || '').trim() === g.game_id)) ? '<p class="small muted">Para ver el nombre del juego en vez del número, escriba su «Game ID de Unity» en Juegos → Portafolio → ✏️ Editar.</p>' : ''}`;
    };
    pintar();
    $('#dias', el).addEventListener('change', pintar);
    $('#sync', el)?.addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Sincronizando…';
      try { const r = await api('POST', '/api/integraciones/unity/sincronizar', {}); toast(`Sincronizado: ${r.filas} registros`); router(); } catch (err) { fallo(err); e.target.disabled = false; e.target.textContent = '🔄 Sincronizar ahora'; }
    });
  }
  const vistaJuegos = (el) => vistaRecurso(el, 'juegos', {
    resumen: (rows) => `<div class="kpis">${kpi('Juegos y proyectos', String(rows.length))}${kpi('Publicados', String(rows.filter((j) => j.estado === 'Publicado').length))}${kpi('Descargas totales', NUM.format(sum(rows, 'descargas')))}${kpi('Usuarios activos / mes', NUM.format(sum(rows, 'usuarios_activos')))}</div>`,
    extraCols: [{ label: 'Tienda', html: (j) => (j.enlace ? `<a href="${esc(j.enlace)}" target="_blank" rel="noopener noreferrer">Ver ↗</a>` : '') }],
  });

  // ───────────────────────── Marketing ─────────────────────────
  VISTAS.marketing = async (el, [sub = 'campanas']) => {
    el.innerHTML = tabs(el, 'marketing', [['campanas', 'Campañas'], ['calendario', 'Calendario de contenido']], sub) + '<div id="mv"></div>';
    const mv = $('#mv', el);
    if (sub === 'calendario') {
      return vistaRecurso(mv, 'publicaciones', {
        toolbarExtra: '<label class="check small"><input type="checkbox" id="prox" data-refiltrar checked> Solo próximas y sin publicar</label>',
        filtrar: (rows, c) => ($('#prox', c).checked ? rows.filter((p) => p.estado !== 'Publicada' || (p.fecha && diasHasta(p.fecha) >= 0)) : rows),
        resumen: (rows) => `<div class="kpis">${kpi('Esta semana', String(rows.filter((p) => p.fecha && diasHasta(p.fecha) >= 0 && diasHasta(p.fecha) <= 7).length))}${kpi('Programadas', String(rows.filter((p) => p.estado === 'Programada').length))}${kpi('Ideas pendientes', String(rows.filter((p) => p.estado === 'Idea').length))}</div>`,
        acciones: [{ label: '✔ Publicada', edita: true, si: (p) => p.estado !== 'Publicada', fn: async (p, re) => { try { await api('PUT', `/api/r/publicaciones/${p.id}`, { estado: 'Publicada' }); re(); } catch (e) { fallo(e); } } }],
      });
    }
    const div = (a, b) => (b ? a / b : NaN);
    return vistaRecurso(mv, 'campanas', {
      resumen: (rows) => {
        const g = sum(rows, 'gastado'), ins = sum(rows, 'instalaciones'), ingr = sum(rows, 'ingresos');
        return `<div class="kpis">${kpi('Invertido', money(g), `Presupuesto: ${money(sum(rows, 'presupuesto'))}`)}${kpi('Instalaciones', NUM.format(ins))}${kpi('CPI promedio', ins ? money(g / ins) : '—', 'Costo por instalación')}${kpi('ROAS', g ? pct(ingr / g) : '—', `Ingresos atribuidos: ${money(ingr)}`)}</div>`;
      },
      extraCols: [
        { label: 'Uso presupuesto', html: (c) => { const u = div(c.gastado || 0, c.presupuesto); return Number.isFinite(u) ? `<div class="bar" title="${pct(u)}"><span class="${u > 1 ? 'over' : ''}" style="width:${Math.min(100, u * 100)}%"></span></div><span class="small muted">${pct(u)}</span>` : ''; }, csv: (c) => (c.presupuesto ? (c.gastado || 0) / c.presupuesto : '') },
        { label: 'CTR', num: true, html: (c) => pct(div(c.clics, c.impresiones)), csv: (c) => div(c.clics, c.impresiones) || '' },
        { label: 'CPI', num: true, html: (c) => (c.instalaciones ? money(c.gastado / c.instalaciones) : '—'), csv: (c) => (c.instalaciones ? c.gastado / c.instalaciones : '') },
        { label: 'ROAS', num: true, html: (c) => pct(div(c.ingresos, c.gastado)), csv: (c) => div(c.ingresos, c.gastado) || '' },
      ],
    });
  };

  // ───────────────────────── Configuración ─────────────────────────
  VISTAS.configuracion = async (el, [sub = 'empresa']) => {
    S.config = await api('GET', '/api/config');
    const c = S.config;
    el.innerHTML = tabs(el, 'configuracion', [['empresa', 'Datos de la empresa'], ['nomina', 'Parámetros de nómina'], ...(S.yo.admin ? [['integraciones', '🔌 Integraciones'], ['alertas', '🔔 Alertas'], ['respaldo', 'Respaldo de datos']] : [])], sub) + '<div id="cf"></div>';
    if (['respaldo', 'integraciones', 'alertas'].includes(sub) && !S.yo.admin) sub = 'empresa';
    const edCfg = puede('configuracion', 'editar');
    const cf = $('#cf', el);
    if (sub === 'integraciones') return integraciones(cf);
    if (sub === 'alertas') return vistaAlertas(cf);
    const inp = (k, l, t = 'text', extra = '') => `<label>${esc(l)}<input type="${t}" name="${k}" value="${esc(c[k])}" ${extra}></label>`;
    const guardar = async (form) => {
      const body = {};
      for (const x of form.elements) if (x.name) body[x.name] = x.type === 'checkbox' ? (x.checked ? '1' : '0') : x.value;
      try { S.config = await api('PUT', '/api/config', body); toast('Configuración guardada'); } catch (e) { fallo(e); }
    };
    if (sub === 'empresa') {
      cf.innerHTML = `<div class="card"><form class="form-grid" id="fc">
        ${inp('razon_social', 'Razón social')}${inp('nit', 'RFC de la empresa (también es el número de empresa para entrar)', 'text', 'maxlength="13" spellcheck="false"')}${inp('representante', 'Representante legal')}${inp('representante_doc', 'Identificación del representante (INE / poder notarial)')}
        ${inp('direccion', 'Domicilio fiscal (calle, número, colonia)')}${inp('ciudad', 'Municipio o alcaldía')}<label>Estado<select name="estado"><option value="">—</option>${ESTADOS_MX.map((o) => `<option ${o === c.estado ? 'selected' : ''}>${o}</option>`).join('')}</select></label>${inp('codigo_postal', 'Código postal', 'text', 'maxlength="5" inputmode="numeric"')}
        ${inp('telefono', 'Teléfono')}${inp('email', 'Correo', 'email')}
        ${inp('actividad', 'Actividad económica')}<label>Régimen fiscal<select name="regimen">${[...new Set([c.regimen, ...def('terceros').fields.find((f) => f.k === 'regimen_fiscal').options])].filter(Boolean).map((o) => `<option ${o === c.regimen ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
        ${inp('registro_patronal', 'Registro patronal ante el IMSS', 'text', 'maxlength="11" spellcheck="false"')}${inp('prefijo_factura', 'Serie de las notas de cobro')}
        <h3 class="wide" style="margin:8px 0 0">Datos para el pago provisional de ISR</h3>
        ${inp('coeficiente_utilidad', 'Coeficiente de utilidad (de la última declaración anual; 0 en el primer año)', 'number', 'step="0.0001" min="0" max="0.9999"')}${inp('perdidas_fiscales', 'Pérdidas fiscales de años anteriores por amortizar', 'number', 'step="0.01" min="0"')}
        ${inp('ptu_pagada', 'PTU pagada este año (se resta de mayo a diciembre)', 'number', 'step="0.01" min="0"')}${inp('sesion_minutos', 'Cerrar sesión tras (minutos sin uso)', 'number', 'min="5" max="480"')}
        <div class="wide"><button class="primary" type="submit">Guardar</button></div></form></div>`;
    } else if (sub === 'nomina') {
      cf.innerHTML = `<div class="card"><div class="alerta warn">Actualice estos valores cada año: salario mínimo (CONASAMI, vigente desde el 1 de enero), UMA (INEGI, desde el 1 de febrero), prima de riesgo de trabajo (desde marzo, según su determinación anual) y la tasa del impuesto sobre nómina de su estado. Los valores por defecto corresponden a 2026; verifíquelos con su contador.</div>
        <form class="form-grid" id="fc">
        ${inp('salario_minimo', 'Salario mínimo diario general', 'number', 'step="0.01"')}${inp('salario_minimo_frontera', 'Salario mínimo diario de la Zona Libre de la Frontera Norte', 'number', 'step="0.01"')}
        <label class="check wide"><input type="checkbox" name="zona_frontera" ${c.zona_frontera === '1' ? 'checked' : ''}> La empresa opera en la Zona Libre de la Frontera Norte (aplica el salario mínimo de la frontera)</label>
        ${inp('uma', 'Valor diario de la UMA', 'number', 'step="0.01"')}${inp('prima_riesgo', 'Prima de riesgo de trabajo del IMSS (%)', 'number', 'step="0.00001"')}
        ${inp('isn_tasa', 'Impuesto sobre nómina de su estado (%)', 'number', 'step="0.01"')}${inp('subsidio_mensual', 'Subsidio para el empleo (mensual)', 'number', 'step="0.01"')}
        ${inp('subsidio_tope', 'Ingreso mensual máximo para recibir subsidio', 'number', 'step="0.01"')}${inp('horas_dia', 'Horas de la jornada diaria', 'number', 'min="1" max="12"')}
        ${inp('aguinaldo_dias', 'Días de aguinaldo (mínimo legal 15)', 'number', 'min="15"')}${inp('prima_vacacional', 'Prima vacacional (%, mínimo legal 25)', 'number', 'min="25"')}
        <label>Periodicidad de pago de la nómina<select name="periodicidad_nomina">${['Mensual', 'Quincenal'].map((o) => `<option ${o === (c.periodicidad_nomina || 'Mensual') ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
        <label class="check wide"><input type="checkbox" name="sabado_habil" ${c.sabado_habil === '1' ? 'checked' : ''}> El sábado es día laboral (cuenta como día de vacaciones)</label>
        <div class="wide"><button class="primary" type="submit">Guardar</button></div></form></div>`;
    } else if (sub === 'respaldo') {
      return vistaRespaldos(cf);
    }
    if (!edCfg) {
      $$('#fc input, #fc select', cf).forEach((x) => { x.disabled = true; });
      $('#fc button[type=submit]', cf).replaceWith(Object.assign(document.createElement('span'), { className: 'badge info', textContent: '👁️ Solo lectura' }));
    }
    $('#fc', cf).addEventListener('submit', (e) => { e.preventDefault(); if (edCfg) guardar(e.target); });
  };

  // ───────────────────────── Mi cuenta y seguridad ─────────────────────────
  const ETQ_BITACORA = { acceso: '✅ Acceso', acceso_fallido: '⛔ Acceso fallido', instalacion: '🛠️ Instalación', cambio_clave: '🔑 Cambio de clave', cambio_clave_fallido: '⛔ Cambio de clave fallido', restablecer_clave: '🔑 Restablecimiento', integraciones: '🔌 Integraciones', integracion_error: '⚠️ Error de integración', crear: '➕ Crear', editar: '✏️ Editar', eliminar: '🗑️ Eliminar', nomina: '💵 Nómina', configuracion: '⚙️ Configuración', respaldo: '💾 Respaldo', sesiones: '🔒 Sesiones', usuarios: '👤 Usuarios' };

  async function tarjetaVentas(el) {
    const c = await api('GET', '/api/ventas/config');
    const ejemplo = `// En el servidor del juego: GET /tienda/ventas?desde=ISO&hasta=ISO
app.get('/tienda/ventas', (req, res) => {
  if (req.headers.authorization !== 'Bearer ' + process.env.CLAVE_TIENDA) return res.sendStatus(401);
  const desde = new Date(req.query.desde), hasta = new Date(req.query.hasta);
  res.json({
    moneda_virtual: 'Monedas',                 // nombre de su moneda (como los RP de LoL)
    ventas: compras.filtrar(desde, hasta).map((c) => ({
      id: c.id,                                 // único y fijo
      fecha: c.fecha.toISOString(),
      producto: c.nombre,                       // "Paquete 1.000 Monedas", "Pase de batalla"
      categoria: c.tipo,                        // "Moneda virtual", "Skin", "Pase"
      precio: c.precio, moneda: 'USD',          // precio unitario en dinero real
      cantidad: 1,
      moneda_virtual: c.monedasEntregadas || 0, // si fue un paquete de moneda
      jugador: c.idAnonimo,                     // SIN nombre ni correo
      plataforma: c.plataforma,                 // "android", "pc"…
      metodo: c.metodo,                         // "stripe", "google_play"…
      estado: c.reembolsada ? 'reembolsada' : 'pagada',
    })),
    consumos: canjes.filtrar(desde, hasta).map((g) => ({
      id: g.id, fecha: g.fecha.toISOString(),
      producto: g.objeto, categoria: g.tipo,    // "Traje Ceniza", "Skin"
      costo: g.monedasGastadas, jugador: g.idAnonimo,
    })),
  });
});`;
    el.innerHTML = `<h2>💳 Ventas en línea — Stripe y tienda del juego</h2>
      <form class="form-grid" id="fv2" autocomplete="off">
        <label><span>Clave restringida de Stripe (solo lectura) ${c.stripe_configurado ? `<span class="badge ok">guardada · ${esc(c.stripe_tipo)}…</span>` : ''}</span><input name="stripe_clave" type="password" autocomplete="new-password" placeholder="${c.stripe_configurado ? 'Déjelo vacío para conservarla' : 'rk_live_…'}" spellcheck="false"></label>
        <label class="check" style="align-self:end"><input type="checkbox" name="stripe_contabilizar" ${c.stripe_contabilizar ? 'checked' : ''}> Registrar en Contabilidad las ventas y comisiones de Stripe de cada mes</label>
        <label><span>Dirección de ventas de la tienda del servidor</span><input name="tienda_url" value="${esc(c.tienda_url)}" placeholder="https://su-servidor.ts.net/tienda/ventas" spellcheck="false"></label>
        <label><span>Clave de la tienda ${c.tienda_token ? '<span class="badge ok">guardada</span>' : ''}</span><input name="tienda_token" type="password" autocomplete="new-password" placeholder="${c.tienda_token ? 'Déjelo vacío para conservarla' : 'Se envía como «Authorization: Bearer …»'}"></label>
        <div class="wide toolbar"><button class="primary" type="submit">Guardar</button><button type="button" id="fv2-sync">🔄 Probar ahora</button>${c.stripe_configurado ? '<button type="button" class="danger" id="fv2-borrar">Quitar clave de Stripe</button>' : ''}</div></form>
      <details><summary class="small"><b>Stripe: ¿cómo creo la clave de solo lectura?</b></summary><ol class="small">
        <li>En <b>dashboard.stripe.com</b> → <b>Desarrolladores → Claves de API → Crear clave restringida</b>.</li>
        <li>Nombre: «Sistema de gestión». En permisos, deje todo en <b>Ninguno</b> excepto <b>Balance</b> y <b>Balance transactions</b> (y si aparece, <b>Payouts</b>) en <b>Lectura</b>.</li>
        <li>Cree la clave (empieza por <code>rk_live_</code>), cópiela y péguela arriba. <b>No use la clave secreta <code>sk_</code></b>: esa puede mover dinero.</li>
        <li>Para probar sin dinero real, haga lo mismo en el modo de prueba (clave <code>rk_test_</code>).</li></ol></details>
      <details><summary class="small"><b>Tienda del servidor: ¿qué debe responder?</b></summary>
        <p class="small">El sistema llama cada 15 minutos a esa dirección pidiendo los últimos 40 días (parámetros <code>desde</code> y <code>hasta</code>). Si una venta vuelve a llegar con el mismo <code>id</code>, se actualiza (por ejemplo, si se reembolsó). Ejemplo para Node.js:</p>
        <pre class="small" style="overflow:auto;background:var(--panel-2);padding:10px;border-radius:8px;border:1px solid var(--border)">${esc(ejemplo)}</pre>
        <p class="small muted">🔒 Envíe solo el identificador anónimo del jugador (nunca nombre, correo ni datos de pago); además, el sistema lo vuelve a cifrar al guardarlo. Use una clave larga y aleatoria en CLAVE_TIENDA.</p></details>`;
    const f = $('#fv2', el);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await api('PUT', '/api/ventas/config', { stripe_clave: f.stripe_clave.value || undefined, stripe_contabilizar: f.stripe_contabilizar.checked, tienda_url: f.tienda_url.value, tienda_token: f.tienda_token.value || undefined });
        toast(r.aviso || 'Guardado', !!r.aviso);
        tarjetaVentas(el);
      } catch (err) { fallo(err); }
    });
    $('#fv2-sync', el).addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Probando…';
      try {
        const x = await api('POST', '/api/ventas/sincronizar', {});
        const m = [];
        if (x.stripe) m.push(x.stripe.ok ? `Stripe ✅ ${x.stripe.movimientos} movimientos` : `Stripe ⛔ ${x.stripe.error}`);
        if (x.tienda) m.push(x.tienda.ok ? `Tienda ✅ ${x.tienda.ventas} ventas, ${x.tienda.consumos} canjes` : `Tienda ⛔ ${x.tienda.error}`);
        toast(m.join(' · ') || 'Configure Stripe o la tienda', !m.length || m.some((z) => z.includes('⛔')));
      } catch (err) { fallo(err); }
      e.target.disabled = false; e.target.textContent = '🔄 Probar ahora';
    });
    $('#fv2-borrar', el)?.addEventListener('click', async () => { if (await confirmar('¿Quitar la clave de Stripe?', { ok: 'Quitar' })) { try { await api('PUT', '/api/ventas/config', { borrar_stripe: true }); toast('Clave quitada'); tarjetaVentas(el); } catch (err) { fallo(err); } } });
  }

  async function tarjetaJugadores(el) {
    const c = await api('GET', '/api/analitica/config');
    const ejemplo = `// En el servidor de Último Refugio (Node.js / Express)
app.get('/estado', (req, res) => {
  if (req.headers.authorization !== 'Bearer ' + process.env.CLAVE_ESTADO) return res.sendStatus(401);
  res.json({
    jugadores_en_linea: jugadores.size,   // números: el sistema los grafica solos
    salas_activas: salas.size,
    salas_pvp: [...salas.values()].filter((s) => s.pvp).length,
  });
});`;
    el.innerHTML = `<h2>📊 Jugadores — Google Analytics / Firebase y servidor multijugador</h2>
      <form class="form-grid" id="fj" autocomplete="off">
        <label><span>ID de propiedad de Google Analytics (Firebase)</span><input name="ga4_propiedad" value="${esc(c.ga4_propiedad)}" placeholder="412345678" inputmode="numeric"></label>
        <p class="small muted" style="align-self:end">${c.cuenta_google ? '✅ Usa la misma cuenta de servicio de Google Play.' : '⚠️ Primero suba la cuenta de servicio en la sección de Google Play.'}</p>
        <label><span>Dirección de estado del servidor multijugador</span><input name="servidor_url" value="${esc(c.servidor_url)}" placeholder="https://su-servidor.ts.net/estado" spellcheck="false"></label>
        <label><span>Clave del servidor (opcional) ${c.token_guardado ? '<span class="badge ok">guardada</span>' : ''}</span><input name="servidor_token" type="password" autocomplete="new-password" placeholder="${c.token_guardado ? 'Déjelo vacío para conservarla' : 'Se envía como «Authorization: Bearer …»'}"></label>
        <div class="wide toolbar"><button class="primary" type="submit">Guardar</button><button type="button" id="fj-sync">🔄 Probar ahora</button>${c.token_guardado ? '<button type="button" class="danger" id="fj-borrar">Quitar clave</button>' : ''}</div></form>
      <details><summary class="small"><b>Google Analytics / Firebase: ¿cómo lo conecto?</b></summary><ol class="small">
        <li>Si Último Refugio usa Firebase Analytics, ya tiene una propiedad de Google Analytics 4 vinculada. Entre a <b>analytics.google.com</b> → <b>Administrar</b> (engranaje) → <b>Configuración de la propiedad</b> y copie el <b>ID de la propiedad</b> (solo números).</li>
        <li>En <b>Administrar → Gestión de acceso a la propiedad → ＋ Agregar usuarios</b>, pegue el correo de la cuenta de servicio (el de Google Play) con el rol <b>Lector</b>.</li>
        <li>En Google Cloud, en el mismo proyecto de la cuenta de servicio, active <b>«Google Analytics Data API»</b> (APIs y servicios → Biblioteca).</li>
        <li>Si el juego no usa Firebase todavía, hay que agregar el SDK de Firebase Analytics en Unity; con eso se obtiene la retención, que Google Play no da.</li></ol></details>
      <details><summary class="small"><b>Servidor multijugador: ¿qué debe responder?</b></summary>
        <p class="small">Agregue a su servidor una dirección que responda un JSON con números. El sistema la consulta cada 5 minutos, grafica cada número y le avisa si el servidor deja de responder. Ejemplo:</p>
        <pre class="small" style="overflow:auto;background:var(--panel-2);padding:10px;border-radius:8px;border:1px solid var(--border)">${esc(ejemplo)}</pre>
        <p class="small muted">Use una clave larga y aleatoria en CLAVE_ESTADO y escríbala arriba. No incluya datos personales de jugadores en esa respuesta.</p></details>`;
    const f = $('#fj', el);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('PUT', '/api/analitica/config', { ga4_propiedad: f.ga4_propiedad.value, servidor_url: f.servidor_url.value, servidor_token: f.servidor_token.value || undefined }); toast('Guardado'); tarjetaJugadores(el); } catch (err) { fallo(err); }
    });
    $('#fj-sync', el).addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Probando…';
      try {
        const x = await api('POST', '/api/analitica/sincronizar', {});
        const msgs = [];
        if (x.ga) msgs.push(x.ga.ok ? `Analytics ✅ ${x.ga.dias} días` : `Analytics ⛔ ${x.ga.error}`);
        if (x.servidor) msgs.push(x.servidor.ok ? `Servidor ✅ ${Object.keys(x.servidor.datos).join(', ') || 'responde'}` : `Servidor ⛔ ${x.servidor.error}`);
        toast(msgs.join(' · ') || 'Configure al menos una de las dos opciones', msgs.some((m) => m.includes('⛔')) || !msgs.length);
      } catch (err) { fallo(err); }
      e.target.disabled = false; e.target.textContent = '🔄 Probar ahora';
    });
    $('#fj-borrar', el)?.addEventListener('click', async () => { try { await api('PUT', '/api/analitica/config', { borrar_token: true }); toast('Clave quitada'); tarjetaJugadores(el); } catch (err) { fallo(err); } });
  }

  async function vistaAlertas(el) {
    const a = await api('GET', '/api/alertas');
    const t = a.telegram, c = a.correo;
    el.innerHTML = `<div class="cols-2">
      <div class="card"><h2>📱 Telegram (recomendado)</h2>
        <div class="alerta ${t.chat ? 'info' : 'warn'}">${t.chat ? `✅ Enviando a: <b>${esc(t.chat_nombre || t.chat)}</b>` : t.configurado ? 'Bot guardado. Escríbale «hola» al bot en Telegram y pulse «Detectar mi chat».' : 'Sin configurar.'}</div>
        <form class="grid" id="ft" autocomplete="off">
          <label><span>Token del bot ${t.configurado ? '<span class="badge ok">guardado</span>' : ''}</span><input name="token" type="password" autocomplete="new-password" placeholder="${t.configurado ? 'Déjelo vacío para conservar el actual' : '123456789:AAH…'}" spellcheck="false"></label>
          <div class="toolbar"><button class="primary" type="submit">Guardar</button><button type="button" id="t-det" ${t.configurado ? '' : 'disabled'}>🔍 Detectar mi chat</button>${t.configurado ? '<button type="button" class="danger" id="t-borrar">Quitar</button>' : ''}</div>
        </form>
        <details><summary class="small"><b>¿Cómo creo el bot? (2 minutos)</b></summary><ol class="small">
          <li>En Telegram busque <b>@BotFather</b> (tiene la palomita azul) y escríbale <code>/newbot</code>.</li>
          <li>Póngale un nombre, por ejemplo «Alertas Impulso», y un usuario que termine en <code>bot</code>, por ejemplo <code>impulso_alertas_bot</code>.</li>
          <li>BotFather le da un <b>token</b> (números, dos puntos y letras). Péguelo aquí y pulse Guardar. <b>No lo comparta</b>: quien lo tenga puede escribir como su bot.</li>
          <li>Abra su bot nuevo en Telegram, pulse <b>Iniciar</b> y escríbale «hola». Luego pulse <b>Detectar mi chat</b>.</li>
          <li>Para que lo reciban varias personas: cree un grupo, agregue el bot, escriba algo en el grupo y pulse Detectar.</li></ol></details></div>
      <div class="card"><h2>✉️ Correo</h2>
        <form class="form-grid" id="fco" autocomplete="off">
          <label><span>Servidor SMTP</span><input name="smtp_host" value="${esc(c.host)}" placeholder="smtp.gmail.com" spellcheck="false"></label>
          <label><span>Puerto</span><select name="smtp_puerto"><option ${c.puerto === '465' ? 'selected' : ''}>465</option><option ${c.puerto === '587' ? 'selected' : ''}>587</option></select></label>
          <label><span>Usuario (correo que envía)</span><input name="smtp_usuario" value="${esc(c.usuario)}" placeholder="impulsocapitalciudadano@gmail.com" spellcheck="false"></label>
          <label><span>Contraseña de aplicación ${c.clave_guardada ? '<span class="badge ok">guardada</span>' : ''}</span><input name="smtp_clave" type="password" autocomplete="new-password" placeholder="${c.clave_guardada ? 'Déjelo vacío para conservar la actual' : '16 letras de Google'}"></label>
          <label class="wide"><span>Enviar a (separe varios con comas)</span><input name="smtp_para" value="${esc(c.para)}" placeholder="gerencia@…, contabilidad@…"></label>
          <div class="wide toolbar"><button class="primary" type="submit">Guardar</button>${c.clave_guardada ? '<button type="button" class="danger" id="c-borrar">Quitar contraseña</button>' : ''}</div>
        </form>
        <p class="small muted">Gmail: active la verificación en 2 pasos de la cuenta y cree una <b>contraseña de aplicación</b> en myaccount.google.com → Seguridad → Contraseñas de aplicaciones. No use su contraseña normal.</p></div>
    </div>
    <div class="card"><h2>¿De qué quiere enterarse?</h2>
      <form id="fr">${a.reglas.map((r) => `<label class="check"><input type="checkbox" name="${r.clave}" ${r.activa ? 'checked' : ''}> ${esc(r.nombre)}</label>`).join('')}
        <label style="max-width:260px;margin-top:8px"><span>Hora del resumen diario (0–23)</span><input type="number" name="resumen_hora" min="0" max="23" value="${a.resumen_hora}"></label>
        <div class="toolbar" style="margin-top:12px"><button class="primary" type="submit">Guardar</button><button type="button" id="prueba">🔔 Enviar mensaje de prueba</button></div></form>
      <p class="small muted">Cada aviso llega una sola vez. Los vencimientos se agrupan en un solo mensaje. El sistema revisa cada 15 minutos mientras esté encendido.</p></div>
    <div class="card"><h2>Últimos avisos enviados</h2>${a.log.length ? `<div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Mensaje</th><th>Estado</th></tr></thead><tbody>${a.log.map((l) => `<tr><td class="small">${esc(fts(Date.parse(l.fecha)))}</td><td>${esc(l.tipo)}</td><td class="small" style="white-space:pre-wrap">${esc(l.texto.slice(0, 300))}</td><td>${l.ok ? '<span class="badge ok">Enviado</span>' : `<span class="badge bad" title="${esc(l.error)}">Falló</span><br><span class="small muted">${esc(l.error)}</span>`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Todavía no se ha enviado ningún aviso.</p>'}</div>`;
    const re = () => vistaAlertas(el);
    const enviar = async (body, msg) => { try { await api('PUT', '/api/alertas', body); toast(msg || 'Guardado'); re(); } catch (e) { fallo(e); } };
    $('#ft', el).addEventListener('submit', (e) => { e.preventDefault(); const v = e.target.token.value.trim(); if (!v) return toast('Pegue el token del bot', true); enviar({ telegram_token: v }, 'Bot guardado. Ahora escríbale «hola» y pulse Detectar mi chat.'); });
    $('#t-det', el).addEventListener('click', async () => { try { const ch = await api('POST', '/api/alertas/detectar-chat', {}); toast(`Chat detectado: ${ch.nombre}`); re(); } catch (e) { fallo(e); } });
    $('#t-borrar', el)?.addEventListener('click', () => enviar({ borrar_telegram: true }, 'Telegram desconectado'));
    $('#fco', el).addEventListener('submit', (e) => { e.preventDefault(); const f = e.target, b = {}; for (const x of f.elements) if (x.name) b[x.name] = x.value; if (!b.smtp_clave) delete b.smtp_clave; enviar(b, 'Correo guardado'); });
    $('#c-borrar', el)?.addEventListener('click', () => enviar({ borrar_correo: true }, 'Contraseña de correo quitada'));
    $('#fr', el).addEventListener('submit', (e) => { e.preventDefault(); const f = e.target, reglas = {}; for (const r of a.reglas) reglas[r.clave] = f[r.clave].checked; enviar({ reglas, resumen_hora: f.resumen_hora.value }); });
    $('#prueba', el).addEventListener('click', async (e) => {
      e.target.disabled = true;
      try { const r = await api('POST', '/api/alertas/prueba', {}); const m = Object.entries(r).map(([k, v]) => `${k === 'telegram' ? 'Telegram' : 'Correo'}: ${v === 'ok' ? '✅ enviado' : '⛔ ' + v}`).join(' · '); toast(m, Object.values(r).some((v) => v !== 'ok')); } catch (err) { fallo(err); }
      re();
    });
  }

  async function vistaRespaldos(el) {
    const r = await api('GET', '/api/respaldos');
    const tam = (b) => (b > 1048576 ? NUM.format(Math.round(b / 104857.6) / 10) + ' MB' : NUM.format(Math.ceil(b / 1024)) + ' KB');
    el.innerHTML = `<div class="card"><h2>💾 Respaldo automático</h2>
      <div class="alerta ${r.error ? 'bad' : r.ultimo ? 'info' : 'warn'}">${r.error ? `⛔ ${esc(r.error)}` : r.ultimo ? `✅ Último respaldo: ${esc(fts(Date.parse(r.ultimo)))}` : 'Todavía no se ha hecho ningún respaldo. Pulse «Respaldar ahora».'}</div>
      <form class="form-grid" id="fr">
        <label class="check wide"><input type="checkbox" name="activo" ${r.activo ? 'checked' : ''}> Hacer un respaldo automático todos los días</label>
        <label><span>A partir de la hora (0–23)</span><input type="number" name="hora" min="0" max="23" value="${r.hora}"></label>
        <label><span>Copias a conservar</span><input type="number" name="conservar" min="3" max="365" value="${r.conservar}"></label>
        <label class="wide"><span>Carpeta de destino (ruta completa)</span><input name="carpeta" value="${esc(r.carpeta)}" placeholder="${esc(r.carpeta_efectiva)}" spellcheck="false"></label>
        <p class="wide small muted">Ahora se guarda en: <code>${esc(r.carpeta_efectiva)}</code>. <b>Recomendado:</b> una USB o disco externo (ej. <code>E:\\Respaldos-Impulso</code>) o la carpeta de Google Drive / OneDrive de su computadora (ej. <code>C:\\Users\\Usted\\Google Drive\\Respaldos-Impulso</code>), para que una copia quede fuera del equipo.</p>
        <div class="wide toolbar"><button class="primary" type="submit">Guardar</button><button type="button" id="ya">💾 Respaldar ahora</button><button type="button" id="json">⬇️ Descargar copia en JSON</button></div>
      </form></div>
      <div class="card"><h2>Copias disponibles (${r.lista.length})</h2>
        ${r.lista.length ? `<div class="tabla-wrap"><table><thead><tr><th>Archivo</th><th>Fecha</th><th class="num">Tamaño</th></tr></thead><tbody>${r.lista.map((x) => `<tr><td><code>${esc(x.archivo)}</code></td><td>${esc(fts(Date.parse(x.fecha)))}</td><td class="num">${tam(x.tamano)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Aún no hay copias.</p>'}
        <h3 style="margin-top:16px">¿Cómo restaurar una copia?</h3>
        <ol class="small"><li>Detenga el sistema (cierre la ventana negra, o use <code>desactivar-inicio-automatico.bat</code>).</li><li>En la carpeta del sistema ejecute <code>restaurar.bat</code> (o <code>npm run restaurar</code>) y elija la copia por número.</li><li>Los datos actuales se guardan aparte antes de restaurar, por si acaso.</li></ol>
        <p class="small muted">🔒 Las copias no incluyen las claves de Unity, Google ni de alertas (habría que volver a ingresarlas), ni las sesiones abiertas. Sí incluyen datos de empleados y nómina: guárdelas en un lugar privado.</p></div>`;
    const f = $('#fr', el);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('PUT', '/api/respaldos/config', { activo: f.activo.checked, hora: f.hora.value, conservar: f.conservar.value, carpeta: f.carpeta.value }); toast('Configuración guardada'); vistaRespaldos(el); } catch (err) { fallo(err); }
    });
    $('#ya', el).addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Respaldando…';
      try { const x = await api('POST', '/api/respaldos', {}); toast(`Respaldo creado: ${x.archivo}`); } catch (err) { fallo(err); }
      vistaRespaldos(el);
    });
    $('#json', el).addEventListener('click', () => { window.location.href = '/api/respaldo'; });
  }

  async function integraciones(el) {
    const { unity: u, play: g } = await api('GET', '/api/integraciones');
    el.innerHTML = `<div class="card"><h2>📱 Google Play — instalaciones, calificación, ventas y reseñas</h2>
      <p>Lee los informes diarios de Play Console (se revisan cada 3 horas) y las reseñas de la última semana. Las ganancias reales de cada mes, con la comisión de Google, se registran en Contabilidad.</p>
      <div class="alerta ${g.ultimo_error ? 'bad' : g.ultima_sync ? 'info' : 'warn'}">${g.ultimo_error ? `⛔ ${esc(g.ultimo_error)}` : g.ultima_sync ? `✅ Conectado. Última sincronización: ${esc(fts(Date.parse(g.ultima_sync)))}` : g.cuenta_email ? 'Cuenta guardada. Pulse «Sincronizar ahora» para probar la conexión.' : 'Sin configurar.'}</div>
      ${g.avisos.length ? `<div class="alerta warn small">${g.avisos.map((a) => `• ${esc(a)}`).join('<br>')}</div>` : ''}
      <form class="form-grid" id="fg" autocomplete="off">
        <label><span>Cloud Storage URI de los informes <span class="req">*</span></span><input name="play_bucket" value="${esc(g.bucket ? 'gs://' + g.bucket : '')}" placeholder="gs://pubsite_prod_rev_01234567890987654321" spellcheck="false"></label>
        <label><span>Clave JSON de la cuenta de servicio ${g.cuenta_email ? '<span class="badge ok">guardada</span>' : '<span class="req">*</span>'}</span><input name="play_cuenta" type="file" accept=".json,application/json"></label>
        ${g.cuenta_email ? `<p class="wide small">Cuenta de servicio: <code>${esc(g.cuenta_email)}</code> — este es el correo que debe invitar en Play Console.</p>` : ''}
        <p class="wide small">Juegos que se consultarán: ${g.paquetes.length ? g.paquetes.map((x) => `<b>${esc(x.nombre)}</b> (<code>${esc(x.paquete)}</code>)`).join(', ') : '<span class="badge warn">ninguno</span> — escriba el «ID del paquete» de cada juego en <a href="#/juegos">Juegos → Portafolio</a>.'}</p>
        <label class="check wide"><input type="checkbox" name="play_contabilizar" ${g.contabilizar ? 'checked' : ''}> Registrar en Contabilidad las ganancias mensuales de Google Play y la comisión de Google</label>
        <div class="wide toolbar"><button class="primary" type="submit">Guardar</button><button type="button" id="fg-sync" ${g.cuenta_email ? '' : 'disabled'}>🔄 Sincronizar ahora</button>${g.cuenta_email ? '<button type="button" class="danger" id="fg-borrar">Borrar cuenta</button>' : ''}</div>
      </form>
      <details><summary class="small"><b>¿Cómo lo configuro? (una sola vez, unos 10 minutos)</b></summary><ol class="small">
        <li><b>Cree la cuenta de servicio:</b> en <b>console.cloud.google.com</b>, elija o cree un proyecto → <b>IAM y administración → Cuentas de servicio → Crear cuenta de servicio</b>. No necesita roles de Google Cloud.</li>
        <li>Abra la cuenta creada → pestaña <b>Claves → Agregar clave → Crear clave nueva → JSON</b>. Se descarga un archivo <code>.json</code>: súbalo aquí arriba y <b>no lo comparta por chat ni correo</b>.</li>
        <li>Para las reseñas: en el mismo proyecto, active <b>«Google Play Android Developer API»</b> (APIs y servicios → Biblioteca).</li>
        <li><b>Dele permiso en Play Console:</b> <b>Usuarios y permisos → Invitar usuarios nuevos</b>, pegue el correo de la cuenta de servicio y marque en <b>Permisos de la cuenta</b>: «Ver información de la app y descargar informes masivos», «Ver datos financieros, pedidos y respuestas de cancelación» y «Responder a reseñas». Pulse <b>Invitar</b>.</li>
        <li><b>Copie el URI de los informes:</b> en Play Console → <b>Descargar informes → Estadísticas</b>, pulse <b>«Copiar URI de Cloud Storage»</b> y péguelo arriba (empieza por <code>gs://pubsite_prod</code>).</li>
        <li>En <b>Juegos → Portafolio</b>, escriba el <b>ID del paquete</b> de cada juego (el que aparece en el enlace de la tienda después de <code>id=</code>).</li>
        <li>Pulse <b>Sincronizar ahora</b>. Si dice que no tiene permiso, espere: Google puede tardar <b>hasta 24 horas</b> en activar los permisos de una cuenta nueva.</li></ol>
        <p class="small muted">🔒 El archivo se guarda solo en esta computadora (carpeta data/), no se vuelve a mostrar, no llega al navegador de los usuarios y no se incluye en los respaldos. Si sospecha que se filtró, elimine esa clave en Google Cloud y cree otra.</p></details></div>
      <div class="card" id="c-ventas"><div class="cargando">…</div></div>
      <div class="card" id="c-jug"><h2>📊 Jugadores — Google Analytics / Firebase y servidor multijugador</h2><div class="cargando">…</div></div>
      <div class="card"><h2>📈 Unity Ads — ingresos por anuncios</h2>
      <p>Descarga cada hora los ingresos, vistas e inicios de anuncios de tus juegos y los muestra en el Panel y en Juegos → Ingresos Unity Ads.</p>
      <div class="alerta ${u.ultimo_error ? 'bad' : u.ultima_sync ? 'info' : 'warn'}">${u.ultimo_error ? `⛔ ${esc(u.ultimo_error)}` : u.ultima_sync ? `✅ Conectado. Última sincronización: ${esc(fts(Date.parse(u.ultima_sync)))}` : u.clave_configurada ? 'Clave guardada. Pulse «Sincronizar ahora» para probar la conexión.' : 'Sin configurar.'}</div>
      <form class="form-grid" id="fi" autocomplete="off">
        <label><span>Organization core ID <span class="req">*</span></span><input name="unity_org_id" value="${esc(u.org_id)}" placeholder="Ej.: 1234567890123" spellcheck="false"></label>
        <label><span>Clave de «Monetization Stats API» ${u.clave_configurada ? '<span class="badge ok">guardada</span>' : '<span class="req">*</span>'}</span><input name="unity_clave" type="password" autocomplete="new-password" spellcheck="false" placeholder="${u.clave_configurada ? 'Déjelo vacío para conservar la actual' : 'Pegue aquí la clave'}"></label>
        <label><span>Tipo de cambio (pesos por dólar)</span><input name="trm" type="number" step="any" min="1" value="${esc(u.trm)}"></label>
        <label class="check"><input type="checkbox" name="unity_contabilizar" ${u.contabilizar ? 'checked' : ''}> Registrar el ingreso estimado de cada mes en Contabilidad</label>
        <div class="wide toolbar"><button class="primary" type="submit">Guardar</button><button type="button" id="fi-sync" ${u.clave_configurada || u.org_id ? '' : 'disabled'}>🔄 Sincronizar ahora</button>${u.clave_configurada ? '<button type="button" class="danger" id="fi-borrar">Borrar clave</button>' : ''}</div>
      </form>
      <details><summary class="small"><b>¿Dónde encuentro estos datos?</b></summary><ol class="small">
        <li>Entre a <b>Unity Cloud Dashboard</b> → menú <b>Monetization</b> → <b>Settings / Configuración</b> → <b>API management / Gestión de API</b>.</li>
        <li>En <b>«Acceso a la API de Monetization Stats»</b> pulse <b>Crear</b> (o regenerar) y copie la clave. <i>No use la «API pública de Publisher» ni una cuenta de servicio.</i></li>
        <li>El <b>Organization core ID</b> está en la configuración de su organización en el mismo dashboard (<b>Administration → Organization settings</b>).</li>
        <li>Opcional: en Juegos → Portafolio, escriba el <b>Game ID de Unity</b> de cada juego para ver su nombre en los reportes.</li></ol>
        <p class="small muted">🔒 La clave se guarda solo en esta computadora, nunca se muestra de nuevo, no viaja al navegador de los usuarios ni se incluye en los respaldos. No la comparta por chat o correo.</p></details></div>`;
    tarjetaJugadores($('#c-jug', el));
    tarjetaVentas($('#c-ventas', el));
    const fg = $('#fg', el);
    fg.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const archivo = fg.play_cuenta.files[0];
        const cuenta = archivo ? await archivo.text() : undefined;
        if (archivo && archivo.size > 20000) return toast('Ese archivo no parece una clave de cuenta de servicio', true);
        await api('PUT', '/api/integraciones', { play_bucket: fg.play_bucket.value, play_cuenta: cuenta, play_contabilizar: fg.play_contabilizar.checked });
        toast('Google Play guardado');
        if (cuenta) {
          try { const r = await api('POST', '/api/integraciones/play/sincronizar', {}); toast(`¡Conectado con Google Play! ${r.estadisticas} días de datos, ${r.resenas} reseñas`); } catch (err) { fallo(err); }
        }
        integraciones(el);
      } catch (err) { fallo(err); }
    });
    $('#fg-sync', el).addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Sincronizando…';
      try { const r = await api('POST', '/api/integraciones/play/sincronizar', {}); toast(`Google Play: ${r.estadisticas} días, ${r.ventas} ventas, ${r.resenas} reseñas`); } catch (err) { fallo(err); }
      integraciones(el);
    });
    $('#fg-borrar', el)?.addEventListener('click', async () => {
      if (!(await confirmar('¿Borrar la cuenta de servicio de Google Play? La sincronización se detendrá hasta que suba una nueva.', { ok: 'Borrar' }))) return;
      try { await api('PUT', '/api/integraciones', { borrar_play: true }); toast('Cuenta borrada'); integraciones(el); } catch (err) { fallo(err); }
    });

    const f = $('#fi', el);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('PUT', '/api/integraciones', { unity_org_id: f.unity_org_id.value, unity_clave: f.unity_clave.value || undefined, trm: f.trm.value, unity_contabilizar: f.unity_contabilizar.checked });
        toast('Integración guardada');
        if (f.unity_clave.value) {
          f.unity_clave.value = '';
          try { const r = await api('POST', '/api/integraciones/unity/sincronizar', {}); toast(`¡Conectado con Unity! ${r.filas} registros descargados`); } catch (err) { fallo(err); }
        }
        integraciones(el);
      } catch (err) { fallo(err); }
    });
    $('#fi-sync', el).addEventListener('click', async (e) => {
      e.target.disabled = true; e.target.textContent = 'Sincronizando…';
      try { const r = await api('POST', '/api/integraciones/unity/sincronizar', {}); toast(`Sincronizado: ${r.filas} registros`); } catch (err) { fallo(err); }
      integraciones(el);
    });
    $('#fi-borrar', el)?.addEventListener('click', async () => {
      if (!(await confirmar('¿Borrar la clave de Unity? La sincronización se detendrá hasta que guarde una nueva.', { ok: 'Borrar' }))) return;
      try { await api('PUT', '/api/integraciones', { borrar_clave: true }); toast('Clave borrada'); integraciones(el); } catch (err) { fallo(err); }
    });
  }

  VISTAS.seguridad = async (el) => {
    const s = await api('GET', '/api/seguridad');
    const fallidos = s.bitacora.filter((b) => b.accion === 'acceso_fallido' && Date.now() - Date.parse(b.fecha) < 7 * 864e5).length;
    const propias = s.sesiones.filter((x) => x.usuario === S.yo.usuario).length;
    el.innerHTML = `
      <div class="kpis">
        ${kpi('Usuario', esc(S.yo.principal ? 'admin (principal)' : S.yo.usuario), esc(S.yo.rol))}
        ${s.principal ? kpi('Número de empresa', esc(s.cuenta.numero)) : ''}
        ${kpi('Contraseña cambiada', s.cuenta.clave_cambiada ? esc(fts(Date.parse(s.cuenta.clave_cambiada))) : '—')}
        ${kpi(s.admin ? 'Sesiones abiertas (todos)' : 'Mis sesiones abiertas', String(s.admin ? s.sesiones.length : propias))}
        ${s.admin ? kpi('Accesos fallidos (7 días)', String(fallidos), '', fallidos ? 'bad' : 'ok') : ''}
      </div>
      <div class="cols-2">
        <div class="card"><h2>🔑 ${s.principal ? 'Cambiar credenciales' : 'Cambiar mi contraseña'}</h2>
          <form class="grid" id="fk" autocomplete="off">
            <label><span>Contraseña actual <span class="req">*</span></span><input type="password" name="actual" required autocomplete="current-password"></label>
            ${s.principal ? `<label>Nuevo número de empresa (opcional)<input name="numero" placeholder="${esc(s.cuenta.numero)}"></label>` : ''}
            <label>Nueva contraseña${s.principal ? ' (opcional)' : ''}<input type="password" name="nueva" autocomplete="new-password" minlength="10"></label>
            <label>Repita la nueva contraseña<input type="password" name="nueva2" autocomplete="new-password"></label>
            <button class="primary" type="submit">Actualizar</button></form>
          <p class="small muted">Al cambiar la contraseña se cierran sus demás sesiones. ${s.principal ? 'Si la olvida, ejecute <code>npm run restablecer-clave</code> en la computadora donde está instalado el sistema.' : 'Si la olvida, pídale al administrador que se la restablezca.'}</p></div>
        <div class="card"><h2>💻 ${s.admin ? 'Sesiones abiertas' : 'Mis sesiones'}</h2>
          <ul class="lista">${s.sesiones.map((x) => `<li><span>${x.actual ? '<b>Esta sesión</b>' : 'Otra sesión'}${s.admin ? ` · 👤 ${esc(x.usuario)}` : ''} · ${esc(x.ip)}<br><span class="small muted">${esc(x.agente.slice(0, 70))}</span></span><span class="small muted">${esc(fts(x.ultimo))}</span></li>`).join('')}</ul>
          ${s.sesiones.length > 1 ? `<button class="danger" id="cerrar-otras">${s.admin ? 'Cerrar todas las demás sesiones' : 'Cerrar mis demás sesiones'}</button>` : ''}
          <div id="c2fa" style="margin-top:18px"></div>
          <h3 style="margin-top:18px">Medidas de seguridad activas</h3>
          <ul class="small">
            <li>Contraseñas cifradas con scrypt y sal aleatoria (no reversibles).</li>
            <li>Cada persona entra con su propio usuario y solo ve los módulos que el administrador le permite.</li>
            <li>Bloqueo de 15 min tras 5 intentos fallidos por equipo y por usuario.</li>
            <li>Cierre automático tras ${esc(S.config.sesion_minutos)} min sin uso y máximo 12 h por sesión.</li>
            <li>Cookies HttpOnly + SameSite=Strict y protección contra CSRF y XSS (CSP).</li>
            <li>Bitácora de todas las acciones, con el usuario que las hizo.</li></ul></div>
      </div>
      <div class="card"><h2>📜 ${s.admin ? 'Bitácora de seguridad y actividad' : 'Mi actividad reciente'}</h2>
        <div class="toolbar"><input type="search" id="qb" placeholder="Filtrar por usuario, evento o detalle…"></div>
        <div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Usuario</th><th>Evento</th><th>Detalle</th><th>IP</th></tr></thead>
        <tbody id="tb-bit">${s.bitacora.map((b) => `<tr><td class="small">${esc(fts(Date.parse(b.fecha)))}</td><td>${esc(b.usuario || '')}</td><td>${esc(ETQ_BITACORA[b.accion] || b.accion)}</td><td>${esc(b.detalle)}</td><td class="small muted">${esc(b.ip)}</td></tr>`).join('')}</tbody></table></div></div>`;
    tarjeta2fa($('#c2fa', el));
    $('#qb', el).addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase();
      $$('#tb-bit tr', el).forEach((tr) => { tr.hidden = q && !tr.textContent.toLowerCase().includes(q); });
    });
    $('#fk', el).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      if (f.nueva.value !== f.nueva2.value) return toast('Las contraseñas nuevas no coinciden', true);
      if (!f.nueva.value && !(f.numero && f.numero.value)) return toast(s.principal ? 'Escriba un nuevo número o una nueva contraseña' : 'Escriba la nueva contraseña', true);
      try { await api('POST', '/api/cambiar-clave', { actual: f.actual.value, numero: (f.numero && f.numero.value) || null, nueva: f.nueva.value || null }); toast('Credenciales actualizadas'); router(); } catch (err) { fallo(err); }
    });
    $('#cerrar-otras', el)?.addEventListener('click', async () => { try { await api('POST', '/api/cerrar-otras', {}); toast('Sesiones cerradas'); router(); } catch (e) { fallo(e); } });
  };

  async function tarjeta2fa(el) {
    const s = await api('GET', '/api/2fa');
    el.innerHTML = `<h3>📱 Verificación en dos pasos ${s.activo ? '<span class="badge ok">Activa</span>' : '<span class="badge warn">Inactiva</span>'}</h3>
      <p class="small">${s.activo ? `Además de la contraseña, se pide un código del celular. Le quedan <b>${s.respaldo_restantes}</b> código(s) de respaldo.` : 'Proteja su cuenta: aunque alguien conozca su contraseña, no podrá entrar sin su celular.'}</p>
      <div class="toolbar">${s.activo ? `<button id="a2-resp">🔁 Nuevos códigos de respaldo</button>${s.exigido && S.yo.admin ? '' : '<button class="danger" id="a2-off">Desactivar</button>'}` : '<button class="primary" id="a2-on">Activar</button>'}</div>
      ${S.yo.admin ? `<label class="check small" style="margin-top:8px"><input type="checkbox" id="a2-exigir" ${s.exigido ? 'checked' : ''}> Obligatoria para todos los administradores</label>` : ''}`;
    const pedirClave = (titulo, fn) => {
      const m = modal(titulo, '<form id="fc2" class="grid"><label>Confirme su contraseña<input type="password" name="clave" required autocomplete="current-password"></label></form>', { tam: 'sm', pie: '<button data-cerrar>Cancelar</button><button class="primary" id="c2-ok">Continuar</button>' });
      $('#c2-ok', m.el).addEventListener('click', () => fn($('#fc2', m.el).clave.value, m));
    };
    $('#a2-on', el)?.addEventListener('click', () => { const m = modal('Activar verificación en dos pasos', '<div id="as2"></div>', { tam: 'sm' }); asistente2fa($('#as2', m.el), () => { m.cerrar(); tarjeta2fa(el); }); });
    $('#a2-off', el)?.addEventListener('click', () => pedirClave('Desactivar verificación en dos pasos', async (clave, m) => { try { await api('POST', '/api/2fa/desactivar', { clave }); m.cerrar(); toast('Desactivada'); tarjeta2fa(el); } catch (e) { fallo(e); } }));
    $('#a2-resp', el)?.addEventListener('click', () => pedirClave('Nuevos códigos de respaldo', async (clave, m) => { try { const r = await api('POST', '/api/2fa/respaldo', { clave }); mostrarRespaldo($('.body', m.el), r.codigos, () => { m.cerrar(); tarjeta2fa(el); }); $('footer', m.el)?.remove(); } catch (e) { fallo(e); } }));
    $('#a2-exigir', el)?.addEventListener('change', async (e) => { try { await api('PUT', '/api/2fa/politica', { exigir: e.target.checked }); toast(e.target.checked ? 'Ahora es obligatoria para los administradores' : 'Ahora es opcional'); } catch (err) { e.target.checked = !e.target.checked; fallo(err); } });
  }

  // ───────────────────────── Usuarios y permisos ─────────────────────────
  const NIV_TXT = { no: '—', ver: '👁️ Ver', editar: '✏️ Editar' };
  function claveAleatoria() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
    const dig = '23456789';
    const todos = abc + dig;
    const r = new Uint32Array(12);
    crypto.getRandomValues(r);
    let c = [...r].map((x) => todos[x % todos.length]).join('');
    // garantiza letras y números
    c = abc[r[0] % abc.length] + dig[r[1] % dig.length] + c.slice(2);
    return c;
  }
  const sugerirUsuario = (nombre) => {
    const p = String(nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z\s]/g, '').trim().split(/\s+/).filter(Boolean);
    return p.length > 1 ? `${p[0]}.${p[p.length > 2 ? 2 : 1]}` : p[0] || '';
  };
  function mostrarCredenciales(u, clave) {
    const m = modal('Datos de acceso', `<p>Entregue estos datos a <b>${esc(u.nombre)}</b> en persona o por un medio privado. Al entrar por primera vez el sistema le pedirá crear su propia contraseña.</p>
      <div class="tabla-wrap"><table><tbody>
        <tr><th>Número de empresa</th><td><b>${esc(S.config.nit || '(el RFC de la empresa)')}</b></td></tr>
        <tr><th>Usuario</th><td><b>${esc(u.usuario)}</b></td></tr>
        <tr><th>Contraseña temporal</th><td><b><code id="cred-clave">${esc(clave)}</code></b></td></tr>
      </tbody></table></div>
      <p class="small muted">Por seguridad, esta contraseña no se volverá a mostrar.</p>`,
      { tam: 'sm', pie: '<button id="cred-copiar">📋 Copiar</button><button class="primary" data-cerrar>Listo</button>' });
    $('#cred-copiar', m.el).addEventListener('click', async () => {
      const txt = `Sistema de gestión ${S.config.razon_social}\nNúmero de empresa: ${S.config.nit}\nUsuario: ${u.usuario}\nContraseña temporal: ${clave}`;
      try { await navigator.clipboard.writeText(txt); toast('Copiado'); } catch { toast('No se pudo copiar; selecciónelo manualmente', true); }
    });
  }

  async function formUsuario(u, re, empleado) {
    try { await cargarOpc('usuarios', 'empleados'); } catch (e) { return fallo(e); }
    const roles = S.yo.roles, mods = S.yo.modulos;
    const d = u ? { ...u } : { nombre: empleado ? `${empleado.nombres} ${empleado.apellidos}` : '', empleado_id: empleado ? empleado.id : null, rol: 'Consulta', activo: 1 };
    if (!u) d.usuario = sugerirUsuario(d.nombre);
    const permisos = { ...(u ? u.permisos : roles[d.rol].permisos) };
    const m = modal(u ? `Editar usuario · ${u.usuario}` : 'Nuevo usuario', `<form class="form-grid" id="fu" autocomplete="off">
      <label><span>Nombre completo <span class="req">*</span></span><input name="nombre" value="${esc(d.nombre)}" required maxlength="120"></label>
      <label><span>Usuario para entrar <span class="req">*</span></span><input name="usuario" value="${esc(d.usuario)}" required maxlength="40" autocapitalize="none" spellcheck="false" placeholder="ej.: laura.martinez"></label>
      <label>Empleado vinculado<select name="empleado_id"><option value="">— Ninguno (externo) —</option>${(S.opc.empleados || []).map((e) => `<option value="${e.id}" ${e.id === d.empleado_id ? 'selected' : ''}>${esc(titulo('empleados', e))}</option>`).join('')}</select></label>
      <label><span>Rol <span class="req">*</span></span><select name="rol">${Object.keys(roles).map((r) => `<option ${r === d.rol ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
      <p class="wide small muted" id="rol-desc"></p>
      <div class="wide"><b class="small">Permisos por módulo</b>
        <div class="tabla-wrap" style="margin-top:6px"><table><thead><tr><th>Módulo</th><th>Sin acceso</th><th>Ver</th><th>Editar</th></tr></thead>
        <tbody id="matriz">${Object.entries(mods).map(([k, l]) => `<tr><td>${esc(l)}</td>${['no', 'ver', 'editar'].map((n) => `<td><input type="radio" name="p_${k}" value="${n}" aria-label="${esc(l)}: ${n}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <p class="small muted">«Ver» permite consultar e imprimir; «Editar» además crear, modificar y eliminar. Para elegir los permisos uno a uno, use el rol «Personalizado».</p></div>
      <label><span>${u ? 'Nueva contraseña temporal (opcional)' : 'Contraseña temporal <span class="req">*</span></span>'}<input name="clave" value="${u ? '' : esc(claveAleatoria())}" maxlength="200" autocomplete="off"></label>
      <div style="align-self:end"><button type="button" id="gen-clave">🎲 Generar contraseña</button></div>
      ${u ? `<label class="check wide"><input type="checkbox" name="activo" ${u.activo ? 'checked' : ''}> Usuario activo (puede entrar al sistema)</label>` : ''}
    </form>`, { pie: '<button data-cerrar>Cancelar</button><button class="primary" id="fu-ok">Guardar</button>' });
    const f = $('#fu', m.el);
    const pintarMatriz = () => {
      const rol = f.rol.value, pers = rol === 'Personalizado';
      $('#rol-desc', m.el).textContent = roles[rol].descripcion;
      const base = pers ? permisos : roles[rol].permisos;
      for (const k of Object.keys(mods)) {
        for (const r of f.querySelectorAll(`[name=p_${k}]`)) { r.checked = r.value === (base[k] || 'no'); r.disabled = !pers; }
      }
    };
    f.rol.addEventListener('change', () => {
      if (f.rol.value === 'Personalizado') {
        // parte de lo que estaba marcado para no empezar de cero
        for (const k of Object.keys(mods)) { const sel = f.querySelector(`[name=p_${k}]:checked`); permisos[k] = sel ? sel.value : 'no'; }
      }
      pintarMatriz();
    });
    f.addEventListener('change', (e) => { if (e.target.name && e.target.name.startsWith('p_')) permisos[e.target.name.slice(2)] = e.target.value; });
    pintarMatriz();
    f.empleado_id.addEventListener('change', () => {
      const e = (S.opc.empleados || []).find((x) => x.id === Number(f.empleado_id.value));
      if (e && !f.nombre.value) f.nombre.value = titulo('empleados', e);
      if (e && !u && !f.usuario.dataset.tocado) f.usuario.value = sugerirUsuario(titulo('empleados', e));
    });
    f.nombre.addEventListener('input', () => { if (!u && !f.usuario.dataset.tocado) f.usuario.value = sugerirUsuario(f.nombre.value); });
    f.usuario.addEventListener('input', () => { f.usuario.dataset.tocado = '1'; });
    $('#gen-clave', m.el).addEventListener('click', () => { f.clave.value = claveAleatoria(); });
    $('#fu-ok', m.el).addEventListener('click', async () => {
      const body = { nombre: f.nombre.value, usuario: f.usuario.value, empleado_id: f.empleado_id.value || null, rol: f.rol.value, permisos };
      if (f.clave.value) body.clave = f.clave.value;
      if (u) body.activo = f.activo.checked;
      const btn = $('#fu-ok', m.el); btn.disabled = true;
      try {
        const r = u ? await api('PUT', `/api/usuarios/${u.id}`, body) : await api('POST', '/api/usuarios', body);
        m.cerrar(); toast('Usuario guardado'); re && re();
        if (body.clave) mostrarCredenciales(r, body.clave);
      } catch (e) { fallo(e); btn.disabled = false; }
    });
  }

  VISTAS.usuarios = async (el) => {
    const [lista] = await Promise.all([api('GET', '/api/usuarios'), cargarOpc('usuarios', 'empleados')]);
    const mods = S.yo.modulos;
    const re = () => VISTAS.usuarios(el);
    el.innerHTML = `
      <div class="toolbar"><input type="search" id="q" placeholder="Buscar usuario…"><span class="grow"></span><button class="primary" id="nuevo">＋ Nuevo usuario</button></div>
      <div class="alerta info">El <b>administrador principal</b> entra con el número de empresa y la contraseña maestra, dejando el campo «Usuario» vacío (o escribiendo <code>admin</code>). Cada empleado entra con el número de empresa + su propio usuario y contraseña, y solo ve los módulos que usted le permita.</div>
      <div class="kpis">${kpi('Usuarios activos', String(lista.filter((u) => u.activo).length))}${kpi('Administradores', String(lista.filter((u) => u.activo && u.rol === 'Administrador').length + 1), 'Incluye al principal')}${kpi('Con contraseña temporal', String(lista.filter((u) => u.debe_cambiar && u.activo).length), 'Aún no han entrado')}</div>
      <div class="tabla-wrap" id="tabla">${lista.length ? `<table><thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Empleado</th><th>Acceso a</th><th>Estado</th><th>Último acceso</th><th></th></tr></thead><tbody>
        ${lista.map((u) => `<tr data-id="${u.id}"><td><b>${esc(u.nombre)}</b></td><td><code>${esc(u.usuario)}</code></td><td><span class="badge ${u.rol === 'Administrador' ? 'bad' : 'info'}">${esc(u.rol)}</span></td>
          <td>${esc(refLabel('empleados', u.empleado_id))}</td>
          <td class="small">${u.rol === 'Administrador' ? 'Todo' : Object.entries(u.permisos).filter(([, n]) => n !== 'no').map(([k, n]) => `<span title="${n === 'editar' ? 'Puede editar' : 'Solo ver'}">${n === 'editar' ? '✏️' : '👁️'} ${esc(mods[k])}</span>`).join(' · ') || '<span class="muted">Ningún módulo</span>'}</td>
          <td>${u.activo ? (u.debe_cambiar ? '<span class="badge warn">Clave temporal</span>' : '<span class="badge ok">Activo</span>') : '<span class="badge">Desactivado</span>'}${u.tiene_2fa ? ' <span class="badge info" title="Verificación en dos pasos activa">📱 2 pasos</span>' : ''}</td>
          <td class="small muted">${u.ultimo_acceso ? esc(fts(Date.parse(u.ultimo_acceso))) : 'Nunca'}</td>
          <td class="acciones">${u.tiene_2fa ? '<button class="sm" data-a="q2fa" title="Quitar verificación en dos pasos (perdió el celular)">📵</button> ' : ''}<button class="sm" data-a="editar">✏️ Editar</button> <button class="sm" data-a="clave" title="Restablecer contraseña">🔑</button> <button class="sm" data-a="activo">${u.activo ? '⏸️ Desactivar' : '▶️ Activar'}</button> <button class="sm danger" data-a="borrar" title="Eliminar">🗑️</button></td></tr>`).join('')}
        </tbody></table>` : '<div class="vacio">Aún no hay usuarios. Cree uno para cada persona que vaya a usar el sistema; también puede hacerlo desde Empleados con el botón «👤 Usuario».</div>'}</div>
      <div class="card" style="margin-top:18px"><h2>Roles disponibles</h2><div class="tabla-wrap"><table><thead><tr><th>Rol</th><th>Para quién</th>${Object.values(mods).map((l) => `<th class="small">${esc(l)}</th>`).join('')}</tr></thead><tbody>
        ${Object.entries(S.yo.roles).filter(([r]) => r !== 'Personalizado').map(([r, x]) => `<tr><td><b>${esc(r)}</b></td><td class="small">${esc(x.descripcion)}</td>${Object.keys(mods).map((k) => `<td class="small">${NIV_TXT[x.permisos[k]]}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div></div>`;
    $('#nuevo', el).addEventListener('click', () => formUsuario(null, re));
    $('#q', el).addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase();
      $$('#tabla tbody tr', el).forEach((tr) => { tr.hidden = q && !tr.textContent.toLowerCase().includes(q); });
    });
    $('#tabla', el).addEventListener('click', async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const u = lista.find((x) => x.id === Number(b.closest('tr').dataset.id));
      try {
        if (b.dataset.a === 'editar') formUsuario(u, re);
        else if (b.dataset.a === 'q2fa') {
          if (!(await confirmar(`¿Quitar la verificación en dos pasos de ${u.nombre}? Úselo solo si perdió el celular; podrá activarla de nuevo al entrar.`, { ok: 'Quitar', peligro: false }))) return;
          await api('PUT', `/api/usuarios/${u.id}`, { quitar_2fa: true }); toast('Verificación en dos pasos quitada'); re();
        } else if (b.dataset.a === 'clave') {
          if (!(await confirmar(`¿Restablecer la contraseña de ${u.nombre}? Se cerrarán sus sesiones y deberá crear una nueva al entrar.`, { ok: 'Restablecer', peligro: false }))) return;
          const clave = claveAleatoria();
          const r = await api('PUT', `/api/usuarios/${u.id}`, { clave });
          mostrarCredenciales(r, clave); re();
        } else if (b.dataset.a === 'activo') {
          await api('PUT', `/api/usuarios/${u.id}`, { activo: !u.activo });
          toast(u.activo ? 'Usuario desactivado y sus sesiones cerradas' : 'Usuario activado'); re();
        } else if (b.dataset.a === 'borrar') {
          if (!(await confirmar(`¿Eliminar el usuario «${u.usuario}»? Si solo quiere quitarle el acceso por un tiempo, es mejor desactivarlo.`))) return;
          await api('DELETE', `/api/usuarios/${u.id}`); toast('Usuario eliminado'); re();
        }
      } catch (err) { fallo(err); }
    });
  };

  iniciar();
  // App instalable (celular / escritorio). Requiere HTTPS o localhost.
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* sin instalación: la app funciona igual */ });
  }
})();
