'use strict';
/*
 * 1L Connect móvil: ver y operar las plantas desde el iPhone.
 * Usa la misma nube que la app de escritorio. Lo que cada usuario ve u opera lo decide la base (RLS);
 * las órdenes pasan por la placa de la planta, igual que desde el computador.
 */
const VERSION = '1.2.1';
const CFG = window.JETCONTROL || {};
const sb = window.supabase.createClient(CFG.url, CFG.anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'jetcontrol-movil-auth' },
  global: { headers: { 'x-client-info': `jetcontrol-movil/${VERSION}` } },
});

const ROLE_TEXT = { admin: 'Administrador', tecnico: 'Técnico', cliente: 'Cliente', gateway: 'Placa', pendiente: 'Sin rol asignado' };
const ONLINE_MS = 3 * 60000;
const S = {
  me: null, fleet: null, tab: 'equipos', filter: null, sel: null, detail: null, detailFor: null, detailError: false, days: 7,
  busy: {}, error: null, booting: true, loadedAt: 0, recentErrors: null, push: null,
};

/* ------------------------------------------------------------------ utilidades */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtN = (n) => (n == null || n === '' || Number.isNaN(Number(n)) ? '—' : Number(n).toLocaleString('es-CL'));
const fmtD = (iso) => (iso ? new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtT = (iso) => (iso ? new Date(iso).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const pct = (v) => (v == null ? '—' : `${Math.round(Number(v) * (Number(v) <= 1 ? 100 : 1))} %`);
const daysUntil = (iso) => (iso ? Math.floor((Date.parse(iso) - Date.now()) / 86400000) : null);
function relDays(n) {
  if (n == null) return '—';
  if (n < 0) return `hace ${fmtN(-n)} día${n === -1 ? '' : 's'}`;
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  if (n < 60) return `en ${n} días`;
  return `en ${Math.round(n / 30)} meses`;
}
const dueTag = (iso) => { const d = daysUntil(iso); const cls = d == null ? 'plain' : d <= 7 ? 'err' : d <= 30 ? 'warn' : 'plain'; return `<span class="tag ${cls}">${esc(relDays(d))}</span>`; };
const cleanErr = (e) => String(e?.message || e || 'Error desconocido');

let toastTimer = null;
function toast(msg, kind = '') {
  const t = $('#toast');
  t.textContent = msg; t.className = `toast ${kind}`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), kind === 'err' ? 5000 : 3000);
}
function sheet(html) {
  const w = $('#sheet');
  w.innerHTML = `<div class="sheet"><div class="grab"></div>${html}</div>`;
  w.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}
function closeSheet() { $('#sheet').classList.add('hidden'); $('#sheet').innerHTML = ''; document.body.style.overflow = ''; }
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });

/* ------------------------------------------------------------------ íconos (trazo 2, 24×24) */
const sv = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
const I = {
  chev: sv('<path d="m9 6 6 6-6 6"/>', ' class="chev"'),
  back: sv('<path d="m15 6-6 6 6 6"/>'),
  fleet: sv('<rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
  bell: sv('<path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  wrench: sv('<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 0-2-2Z"/><path d="M14.5 6.5 17 4"/>'),
  user: sv('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  drop: sv('<path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11Z"/>'),
  flask: sv('<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3"/>'),
  play: sv('<path d="M7 4.5v15l12-7.5Z" fill="currentColor"/>'),
  stop: sv('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>'),
  check: sv('<path d="m5 12.5 4.5 4.5L19 7"/>'),
  power: sv('<path d="M12 3v8"/><path d="M6.3 7.3a8 8 0 1 0 11.4 0"/>'),
  folder: sv('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>'),
  text: sv('<path d="M5 6h14M12 6v13M9 19h6"/>'),
  more: sv('<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>'),
  refresh: sv('<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16"/><path d="M20 21v-5h-5"/>'),
  open: sv('<path d="M4 12h16"/><path d="M12 4v16"/>'),
  close: sv('<path d="M5 12h14"/>'),
  lock: sv('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  info: sv('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  ok: sv('<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>'),
  offline: sv('<path d="M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 10.7 5M5 12.6a10 10 0 0 1 3.4-2.1M19 12.6a10 10 0 0 0-3-2M8.5 16.4a5 5 0 0 1 6.2-.5M12 20h.01M3 3l18 18"/>'),
};
const DROP_D = 'M50 5C63 22 93 42 93 67A43 43 0 0 1 7 67C7 42 37 22 50 5Z';
const drop = (sig) => `<svg class="drop s-${sig}" viewBox="0 0 100 112" aria-hidden="true"><path class="fill" d="${DROP_D}" transform="translate(50 67) scale(.72) translate(-50 -67)"/><path d="${DROP_D}"/></svg>`;

/* ------------------------------------------------------------------ textos de los códigos de error */
const ERR_TEXT = {};
try { Object.assign(ERR_TEXT, JSON.parse(localStorage.getItem('jetcontrol.errtexts') || '{}')); } catch { /* sin caché */ }
async function loadErrTexts() {
  const { data, error } = await sb.from('error_texts').select('code,text');
  if (error || !data?.length) return;
  const map = Object.fromEntries(data.map((r) => [Number(r.code), String(r.text)]));
  Object.assign(ERR_TEXT, map);
  try { localStorage.setItem('jetcontrol.errtexts', JSON.stringify(map)); } catch { /* */ }
}
const errText = (code, notes) => ERR_TEXT[Number(code)] || notes?.[Number(code)] || '';
const ERR_TIME = { 21311: 'solvent' };
function errTimeText(code, forecast) {
  const what = ERR_TIME[Number(code)];
  const iso = what === 'solvent' ? forecast?.solvent_until : what ? forecast?.ink_until : null;
  if (!iso) return '';
  const min = Math.round((Date.parse(iso) - Date.now()) / 60000);
  if (min <= 0) return 'Tiempo agotado';
  if (min < 60) return `Quedan ${min} min`;
  return `Quedan ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

/* ------------------------------------------------------------------ estado de cada equipo (igual que en el escritorio) */
const plantOnline = (p) => !!p?.last_seen && Date.now() - Date.parse(p.last_seen) < ONLINE_MS;
const liveFresh = (l) => !!l?.updated_at && Date.now() - Date.parse(l.updated_at) < ONLINE_MS;
const isStaff = () => ['admin', 'tecnico'].includes(S.me?.role);
/* Planes: los hace cumplir la nube; aquí solo se muestran. Personal propio: todo. Cliente: según el plan de su cliente. */
const PLAN_NAME = { interno: 'Interno', basico: 'Básico', avanzado: 'Avanzado', pro: 'Pro' };
const canOperate = (p) => isStaff() || (S.me?.role === 'cliente' && !!p?.plan?.orders);
const planLive = (p) => isStaff() || !p?.plan || !!p.plan.live;
const ALERT_KIND = { error: 'Error', warning: 'Advertencia', printer_offline: 'Impresora desconectada', plant_offline: 'Planta sin conexión' };
function planBanner(p) {
  const pl = p.plan;
  if (!pl || isStaff()) return '';
  if (pl.status === 'gracia') return `<div class="banner">${I.bell}<span>El plan venció el ${esc(fmtD(pl.valid_until))}. Durante 15 días sigue recibiendo los avisos; para renovarlo, contacte a su servicio técnico.</span></div>`;
  if (pl.status === 'suspendido') return `<div class="banner err">${I.lock}<span>El plan está suspendido: no se envían avisos. Sus datos se conservan. Contacte a su servicio técnico para reactivarlo.</span></div>`;
  return '';
}
function signal(p, x) {
  const l = x.live;
  if (!plantOnline(p) || !l?.connected || !liveFresh(l)) return 'off';
  if (l.alarm === 'error') return 'stop';
  if (l.alarm === 'warning') return 'warn';
  if (l.printing) return 'run';
  if (l.state === 5) return 'ready';
  return 'warn';
}
function stateText(p, x) {
  const l = x.live || {};
  if (!plantOnline(p)) return 'Planta sin conexión';
  if (!l.connected || !liveFresh(l)) return 'Sin conexión';
  if (l.alarm === 'error') return 'Error';
  if (l.alarm === 'warning') return 'Advertencia';
  return ({ 1: 'Standby', 2: 'Inicializando', 3: 'Intervalo de servicio', 4: 'Boquilla cerrada', 5: 'Lista', 6: 'Imprimiendo' })[l.state] || l.state_text || '—';
}
/** Código de la alarma activa (los datos técnicos solo llegan al personal propio). */
function alarmErr(x) {
  const l = x.live; const t = x.tech;
  if (!l?.alarm) return null;
  // clientes (o sin datos técnicos al día): el código que la nube copia al estado en vivo
  if (!liveFresh(t)) return l.alarm_code != null ? { code: l.alarm_code, source: l.alarm_source || null, severity: l.alarm } : null;
  const err = t.error;
  if (!err || err.active === false || (err.severity && err.severity !== l.alarm)) return null;
  return err;
}
const hasLevelSensor = (model) => !/neo/i.test(String(model || ''));
function supplyData(x) {
  const f = x.forecast || {}; const t = x.tech || {};
  const secs = (iso) => (iso ? Math.max(0, (Date.parse(iso) - Date.now()) / 1000) : null);
  const model = t.info?.VS?.type || x.model;
  const sensor = hasLevelSensor(model);
  const lv = sensor ? t.hydraulics?.HS : { inkLevel: t.info?.TAG?.ink ?? null, solventLevel: t.info?.TAG?.solvent ?? null };
  return [
    { icon: 'drop', label: 'Tinta', secs: secs(f.ink_until), level: lv?.inkLevel ?? null, approx: !sensor },
    { icon: 'flask', label: 'Solvente', secs: secs(f.solvent_until), level: lv?.solventLevel ?? null, approx: !sensor },
  ].filter((s) => s.secs != null || s.level != null);
}
function supHtml(s) {
  const d = s.secs == null ? null : s.secs / 86400;
  const cls = (d != null && d <= 3) || (s.level != null && s.level < 10) ? 'low' : d != null && d <= 7 ? 'mid' : '';
  const left = d == null ? (s.level != null ? `${s.approx ? '≈ ' : ''}${s.level} %` : '—') : d < 1 ? `${Math.round(s.secs / 3600)} h` : `${Math.round(d)} d`;
  const bar = s.level != null ? `<span class="bar" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${s.level}" aria-label="${s.label}"><i style="width:${Math.max(3, s.level)}%"></i></span>` : '';
  return `<span class="sup ${cls}">${I[s.icon]}<span>${s.label}</span>${bar}<b>${esc(left)}</b></span>`;
}

/* vista previa de lo que imprime (mapa de bits por columnas, bit 0 = punto de abajo) */
const PV = new Map();
function previewSrc(pv) {
  if (!pv?.data || !pv.w || !pv.h) return null;
  const key = `${pv.at || pv.updated_at || ''}|${pv.w}x${pv.h}|${pv.data.length}`;
  if (PV.has(key)) return PV.get(key);
  let url = null;
  try {
    const bytes = Uint8Array.from(atob(pv.data), (c) => c.charCodeAt(0));
    const bpc = pv.bpc || Math.ceil(pv.h / 8);
    const c = document.createElement('canvas'); c.width = pv.w; c.height = pv.h;
    const ctx = c.getContext('2d'); const img = ctx.createImageData(pv.w, pv.h);
    for (let x = 0; x < pv.w; x++) {
      for (let yb = 0; yb < pv.h; yb++) {
        if (!((bytes[x * bpc + (yb >> 3)] >> (yb & 7)) & 1)) continue;
        const o = ((pv.h - 1 - yb) * pv.w + x) * 4;
        img.data[o] = 27; img.data[o + 1] = 26; img.data[o + 2] = 23; img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0); url = c.toDataURL();
  } catch { url = null; }
  if (PV.size > 40) PV.delete(PV.keys().next().value);
  PV.set(key, url);
  return url;
}

/* ------------------------------------------------------------------ nube */
async function loadMe() {
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) { S.me = null; return; }
  const { data, error } = await sb.from('profiles').select('id,email,full_name,role').eq('id', u.user.id).maybeSingle();
  if (error) throw error;
  S.me = data || { id: u.user.id, email: u.user.email, role: 'pendiente' };
}

async function loadFleet() {
  const staff = isStaff();
  const q = (t, s = '*') => sb.from(t).select(s);
  const [plants, printers, live, forecast, tech, clients, preview] = await Promise.all([
    q('plants', 'id,name,location,client_id,remote_control_allowed,last_seen,gateway_version').order('name'),
    q('printers', 'id,plant_id,local_id,name,line,model,serial,removed_at').is('removed_at', null).order('name'),
    q('printer_live'), q('printer_forecast'),
    staff ? q('printer_live_tech') : Promise.resolve({ data: [] }),
    q('clients', 'id,name'),
    q('printer_preview').then((r) => (r.error ? { data: [] } : r)),
  ]);
  for (const r of [plants, printers, live, forecast, tech, clients]) if (r.error) throw r.error;
  const by = (arr) => new Map((arr || []).map((x) => [x.printer_id, x]));
  const L = by(live.data); const F = by(forecast.data); const T = by(tech.data); const V = by(preview.data);
  const C = new Map((clients.data || []).map((c) => [c.id, c.name]));
  // plan de cada cliente (nube anterior a los planes: sin my_plans, todo como antes)
  const plans = await sb.rpc('my_plans').then((r) => (r.error ? [] : r.data || []), () => []);
  const PL = new Map(plans.map((x) => [x.client_id, x]));
  // cliente sin estado en vivo (Básico, vencido o suspendido): sus últimos avisos
  const needAlerts = !staff && plants.data.some((p) => PL.get(p.client_id) && !PL.get(p.client_id).live);
  const alerts = needAlerts
    ? await sb.from('alerts').select('id,plant_id,printer_id,kind,started_at,resolved_at,detail').order('started_at', { ascending: false }).limit(100).then((r) => (r.error ? [] : r.data), () => [])
    : [];
  S.fleet = plants.data.map((p) => ({
    ...p, client: C.get(p.client_id) || '', plan: PL.get(p.client_id) || null, alerts: alerts.filter((a) => a.plant_id === p.id),
    printers: printers.data.filter((x) => x.plant_id === p.id).map((x) => ({ ...x, live: L.get(x.id) || null, forecast: F.get(x.id) || null, tech: T.get(x.id) || null, preview: V.get(x.id) || null })),
  }));
  S.loadedAt = Date.now();
  S.error = null;
}

async function loadDetail(id = S.sel) {
  if (!id) return;
  const days = S.days;
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const staff = isStaff();
  const empty = Promise.resolve({ data: [] });
  try {
    const [prod, errors, notes, cmds] = await Promise.all([
      sb.from('production_hourly').select('hour,prints').eq('printer_id', id).gte('hour', since).order('hour').limit(5000),
      staff ? sb.from('printer_errors').select('ts,code,severity,source').eq('printer_id', id).gte('ts', since).order('ts', { ascending: false }).limit(60) : empty,
      staff ? sb.from('error_notes').select('code,text') : empty,
      staff || canOperate(find(id).p) ? sb.from('commands').select('id,command,args,status,result,created_at,requested_by,requested_name').eq('printer_id', id).order('created_at', { ascending: false }).limit(12) : empty,
    ]);
    for (const r of [prod, errors, notes, cmds]) if (r.error) throw r.error;
    if (S.sel !== id || S.days !== days) return;
    S.detail = { days, since, production: prod.data, errors: errors.data, notes: Object.fromEntries((notes.data || []).map((n) => [n.code, n.text])), commands: cmds.data };
    S.detailFor = id; S.detailError = false;
  } catch { if (S.sel === id) S.detailError = true; }
}

async function loadRecentErrors() {
  if (!isStaff()) { S.recentErrors = []; return; }
  const since = new Date(Date.now() - 86400000).toISOString();
  const { data, error } = await sb.from('printer_errors').select('printer_id,ts,code,severity,source').gte('ts', since).order('ts', { ascending: false }).limit(80);
  S.recentErrors = error ? [] : data;
}

function find(id) {
  for (const p of S.fleet || []) { const x = p.printers.find((y) => y.id === id); if (x) return { p, x }; }
  return {};
}

/* órdenes: la placa las ejecuta; vencen solas a los 30 s */
const CMD_TEXT = {
  nozzle_open: 'Abrir boquilla', nozzle_close: 'Cerrar boquilla', start: 'Imprimir', stop: 'Parar', quit_errors: 'Confirmar errores',
  power_on: 'Encender', power_off: 'Standby', reset_counters: 'Reiniciar contadores', product_counter: 'Fijar contador',
  stop_after: 'Parar después de N', extern_text: 'Texto externo', load_job: 'Cargar mensaje', apply_message: 'Enviar texto externo',
  list_jobs: 'Leer mensajes', refresh_info: 'Actualizar datos', create_order: 'Crear orden', finish_order: 'Cerrar orden',
  read_job: 'Abrir mensaje', save_job: 'Guardar mensaje', start_mailing: 'Iniciar mailing', cancel_mailing: 'Cancelar mailing',
};
const CMD_MIN_VERSION = { list_jobs: '1.9.9', refresh_info: '1.10.1' };
const verLess = (a, b) => { const pa = String(a).split('.').map(Number); const pb = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0); return false; };

/** Envía la orden y espera la respuesta de la placa. Devuelve el resultado o lanza el error de la planta. */
async function order(id, command, args = {}) {
  const { p } = find(id);
  const need = CMD_MIN_VERSION[command];
  if (need && p?.gateway_version && verLess(p.gateway_version, need)) throw new Error(`La placa de ${p.name} tiene la versión ${p.gateway_version}: hay que actualizarla para esto.`);
  const { data, error } = await sb.from('commands').insert({ printer_id: id, command, args }).select('id').single();
  if (error) throw new Error(/row-level security|permission/i.test(error.message) ? 'Su usuario no puede operar esta impresora' : error.message);
  const until = Date.now() + 35000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 800));
    const { data: c } = await sb.from('commands').select('status,result').eq('id', data.id).single();
    if (c && c.status !== 'pending') {
      if (c.status === 'done') return c.result || {};
      const e = c.result?.error || 'La placa no ejecutó la orden';
      throw new Error(c.status === 'expired' ? 'La orden venció sin ejecutarse' : /^Comando no permitido/.test(e) ? 'La placa tiene una versión anterior: actualícela para esto' : e);
    }
  }
  throw new Error('La placa no respondió a tiempo: la orden vence sola en 30 s');
}

/* ------------------------------------------------------------------ tiempo real */
let channel = null; let renderTimer = null;
function scheduleRender() { clearTimeout(renderTimer); renderTimer = setTimeout(render, 250); }
function subscribe() {
  if (channel) return;
  channel = sb.channel('jetcontrol-movil');
  for (const table of ['printer_live', 'printer_live_tech', 'printer_forecast', 'printer_preview', 'plants', 'commands']) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, (msg) => {
      const row = msg.new && Object.keys(msg.new).length ? msg.new : msg.old;
      if (!S.fleet || !row) return;
      if (table === 'plants') { const p = S.fleet.find((y) => y.id === row.id); if (p) Object.assign(p, row); }
      else if (table === 'commands') { if (row.printer_id === S.sel) { loadDetail().then(scheduleRender); } return; }
      else {
        const key = { printer_live: 'live', printer_live_tech: 'tech', printer_forecast: 'forecast', printer_preview: 'preview' }[table];
        const { x } = find(row.printer_id);
        if (x && key) x[key] = row;
      }
      scheduleRender();
    });
  }
  channel.subscribe();
}
async function unsubscribe() { if (channel) { try { await sb.removeChannel(channel); } catch { /* */ } channel = null; } }

/* ------------------------------------------------------------------ pantallas */
/** Impresoras con estado en vivo (las de un plan solo con avisos no cuentan en los resúmenes). */
function allPrinters() { return (S.fleet || []).filter(planLive).flatMap((p) => p.printers.map((x) => ({ p, x, sig: signal(p, x) }))); }

/** Planta de un cliente sin estado en vivo: sus equipos, sin abrir el detalle. */
function alertsOnlyList(p) {
  return `<div class="rows">${p.printers.map((x) => `<div class="row"><span class="k">${esc(x.name)}<small>${esc([x.line, x.model].filter(Boolean).join(' · ') || 'Equipo vigilado')}</small></span><span class="tag plain">Avisos</span></div>`).join('')
    || '<div class="row"><span class="k">La placa todavía no informó impresoras</span></div>'}</div>
    ${p.plan?.status === 'activo' ? `<p class="subtitle" style="margin:6px 4px 0;font-size:13px">Plan ${esc(PLAN_NAME[p.plan.plan] || '')}: recibe los avisos de fallas. El estado en vivo, la tinta, la producción y las órdenes están en el plan Avanzado.</p>` : ''}`;
}

function renderLogin(err = '') {
  $('#tabs').classList.add('hidden');
  $('#app').innerHTML = `<div class="login">
    <div class="login-brand"><img class="login-art" src="arte-inicio.svg" alt="" aria-hidden="true"><img class="login-icon" src="icons/icon-180.png" alt=""><h1>1L Connect</h1><p>Sus impresoras, en cualquier lugar.</p><div class="lime"></div></div>
    <form class="login-form" id="loginForm" novalidate>
      <label class="field"><span>Correo</span><input name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" required></label>
      <label class="field"><span>Contraseña</span><input name="password" type="password" autocomplete="current-password" required></label>
      ${err ? `<div class="form-error" role="alert">${esc(err)}</div>` : ''}
      <button class="btn primary wide" style="width:100%" type="submit">Iniciar sesión</button>
      <p class="fine">El mismo usuario de la app 1L Connect del computador.</p>
    </form></div>`;
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const email = String(f.get('email') || '').trim(); const password = String(f.get('password') || '');
    if (!email || !password) return renderLogin('Complete correo y contraseña');
    const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Entrando…';
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return renderLogin(error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos' : 'No se pudo conectar con la nube. Revise su conexión.');
    await afterLogin();
  });
}

function tabbar() {
  const n = allPrinters().filter((r) => r.sig === 'stop' || r.sig === 'warn' && r.x.live?.alarm).length;
  const tabs = [['equipos', 'Equipos', I.fleet], ['alertas', 'Alertas', I.bell], ['manten', 'Mantenimiento', I.wrench], ['cuenta', 'Cuenta', I.user]];
  $('#tabs').innerHTML = tabs.map(([k, label, ic]) => `<button class="tab${S.tab === k && !S.sel ? ' on' : ''}" data-act="tab" data-tab="${k}" aria-label="${label}"${S.tab === k ? ' aria-current="page"' : ''}>${ic}<span>${label}</span>${k === 'alertas' && n ? `<span class="badge">${n}</span>` : ''}</button>`).join('');
  $('#tabs').classList.remove('hidden');
}

function unitRow({ p, x, sig }) {
  const l = x.live || {};
  const err = alarmErr(x);
  const txt = err?.code != null ? errText(err.code) : '';
  const val = l.order_id ? l.order_printed : l.product_counter;
  const sups = sig !== 'off' ? supplyData(x).filter((s) => (s.secs != null && s.secs < 7 * 86400) || (s.level != null && s.level < 20)) : [];
  return `<button class="unit s-${sig}" data-act="open" data-id="${x.id}" aria-label="${esc(x.name)}: ${esc(stateText(p, x))}">
    ${drop(sig)}
    <span class="name">${esc(x.name)}</span>
    <span class="right">${sig !== 'off' && val != null ? `<span class="count">${fmtN(val)}</span>` : ''}${I.chev}</span>
    <span class="state"><b>${esc(stateText(p, x))}</b>${[x.line, x.model].filter(Boolean).length ? ` · ${esc([x.line, x.model].filter(Boolean).join(' · '))}` : ''}</span>
    ${l.alarm && sig !== 'off' && (err || l.alarm === 'error') ? `<span class="alarm"><b>${err?.code != null ? `${l.alarm === 'warning' ? 'Advertencia' : 'Error'} ${esc(err.code)}` : 'Alarma activa'}</b>${txt ? ` · ${esc(txt.split('\n')[0])}` : ''}</span>` : ''}
    ${sups.length ? `<span class="mini-sup">${sups.map(supHtml).join('')}</span>` : ''}
  </button>`;
}

function viewEquipos() {
  const rows = allPrinters();
  const count = (k) => rows.filter((r) => r.sig === k || (k === 'run' && r.sig === 'ready')).length;
  const sum = [['stop', 'Error'], ['warn', 'Atención'], ['run', 'En marcha'], ['off', 'Sin conexión']];
  const f = S.filter;
  const match = (r) => !f || r.sig === f || (f === 'run' && r.sig === 'ready');
  const plants = (S.fleet || []).map((p) => {
    if (!planLive(p)) {
      if (f) return '';
      return `<div class="plant-head"><div class="grow"><h2>${esc(p.name)}</h2><div class="meta">${esc([p.client, p.location].filter(Boolean).join(' · '))}</div></div>
        <span class="chip plain">Plan ${esc(PLAN_NAME[p.plan?.plan] || '')}</span></div>${planBanner(p)}${alertsOnlyList(p)}`;
    }
    const list = p.printers.map((x) => ({ p, x, sig: signal(p, x) })).filter(match);
    if (!list.length && f) return '';
    const on = plantOnline(p);
    return `<div class="plant-head"><div class="grow"><h2>${esc(p.name)}</h2><div class="meta">${esc([p.client, p.location].filter(Boolean).join(' · '))}</div></div>
        <span class="chip ${on ? 'ok' : 'bad'}">${on ? 'En línea' : 'Sin conexión'}</span></div>
      ${planBanner(p)}
      ${list.length ? `<div class="list">${list.map(unitRow).join('')}</div>` : '<div class="list"><div class="empty">La placa todavía no informó impresoras.</div></div>'}
      ${!on && p.last_seen ? `<p class="subtitle" style="margin:6px 4px 0;font-size:13px">Último dato ${esc(fmtT(p.last_seen))}</p>` : ''}`;
  }).join('');
  return `<div class="screen">
    <div class="topbar"><div class="grow"></div><button class="iconbtn" data-act="reload" aria-label="Actualizar">${I.refresh}</button></div>
    <h1 class="large-title">Equipos</h1>
    ${S.error ? `<div class="banner err">${I.offline}<span>${esc(S.error)}</span></div>` : ''}
    ${S.fleet ? `<div class="summary" role="group" aria-label="Filtrar por estado">${sum.map(([k, label]) => { const n = count(k); return `<button class="sum ${k}${n ? '' : ' zero'}${f === k ? ' on' : ''}" data-act="filter" data-k="${k}" aria-pressed="${f === k}"><b>${n}</b><span>${label}</span></button>`; }).join('')}</div>` : ''}
    ${!S.fleet ? '<div class="skel"></div><div class="skel"></div><div class="skel"></div>'
      : !S.fleet.length ? `<div class="empty">${I.fleet}<b>Sin plantas</b>Su usuario todavía no tiene plantas asignadas. Pídale acceso al administrador.</div>`
        : plants || `<div class="empty">${I.ok}<b>Nada en este estado</b><button class="btn ghost" data-act="filter" data-k="${f}">Ver todos</button></div>`}
    ${S.loadedAt ? `<div class="updated">En vivo · cargado ${esc(new Date(S.loadedAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }))}</div>` : ''}
  </div>`;
}

function viewAlertas() {
  const rows = allPrinters();
  const now = rows.filter((r) => r.sig === 'stop' || (r.sig === 'warn' && r.x.live?.alarm));
  const off = rows.filter((r) => r.sig === 'off');
  const names = new Map(rows.map((r) => [r.x.id, r.x.name]));
  const recent = S.recentErrors;
  return `<div class="screen"><div class="topbar"></div>
    <h1 class="large-title">Alertas</h1>
    <div class="section-title">Ahora</div>
    ${now.length ? `<div class="list">${now.map(unitRow).join('')}</div>` : `<div class="rows"><div class="row"><span style="color:var(--run)">${I.ok.replace('<svg', '<svg width="22" height="22"')}</span><span class="k">Ningún equipo con alarmas</span></div></div>`}
    ${off.length ? `<div class="section-title">Sin conexión <span class="right">${off.length}</span></div><div class="list">${off.map(unitRow).join('')}</div>` : ''}
    ${isStaff() ? `<div class="section-title">Últimas 24 horas</div>
      ${recent == null ? '<div class="skel"></div>' : recent.length ? `<div class="rows">${recent.slice(0, 40).map((e) => `<button class="row err-row" data-act="open" data-id="${e.printer_id}">
          <span class="code">${esc(e.code)}</span><span class="k">${esc(names.get(e.printer_id) || 'Equipo')} <small>${esc(fmtT(e.ts))} · ${e.severity === 'warning' ? 'Advertencia' : e.severity === 'message' ? 'Mensaje' : 'Error'}${e.source ? ` · ${esc(e.source)}` : ''}</small>${errText(e.code) ? `<div class="desc">${esc(errText(e.code).split('\n')[0])}</div>` : ''}</span>${I.chev}</button>`).join('')}</div>`
        : '<div class="rows"><div class="row"><span class="k">Sin errores registrados en las últimas 24 horas</span></div></div>'}` : ''}
    ${(S.fleet || []).filter((p) => !planLive(p)).map((p) => { const nm = new Map(p.printers.map((x) => [x.id, x.name])); return `<div class="section-title">Avisos · ${esc(p.name)}</div>
      ${(p.alerts || []).length ? `<div class="rows">${p.alerts.slice(0, 40).map((a) => { const code = a.detail?.code; return `<div class="row"><span class="k">${esc(a.printer_id ? nm.get(a.printer_id) || 'Equipo' : 'Toda la planta')} · ${esc(ALERT_KIND[a.kind] || a.kind)}${code != null ? ` ${esc(code)}` : ''}<small>${esc(fmtT(a.started_at))}${a.resolved_at ? ` · resuelto ${esc(fmtT(a.resolved_at))}` : ''}</small>${code != null && errText(code) ? `<div class="desc">${esc(errText(code).split('\n')[0])}</div>` : ''}</span><span class="tag ${a.resolved_at ? 'ok' : 'err'}">${a.resolved_at ? 'Resuelto' : 'Activo'}</span></div>`; }).join('')}</div>`
        : `<div class="rows"><div class="row"><span class="k">Sin avisos en los últimos ${fmtN(p.plan?.alert_days || 30)} días</span></div></div>`}`; }).join('')}
  </div>`;
}

function viewManten() {
  const items = [];
  for (const { p, x } of allPrinters()) {
    const f = x.forecast || {};
    for (const [what, at] of [['Servicio', f.service_due], ['Tinta', f.ink_until], ['Solvente', f.solvent_until], ['Caducidad tinta', f.ink_best_before], ['Caducidad solvente', f.solvent_best_before]]) {
      if (at) items.push({ p, x, what, at });
    }
  }
  items.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const soon = items.filter((i) => daysUntil(i.at) <= 30);
  const later = items.filter((i) => daysUntil(i.at) > 30);
  const row = (i) => `<button class="row" data-act="open" data-id="${i.x.id}"><span class="k">${esc(i.what)} · ${esc(i.x.name)}<small>${esc(i.p.name)} · ${esc(fmtD(i.at))}</small></span>${dueTag(i.at)}${I.chev}</button>`;
  return `<div class="screen"><div class="topbar"></div>
    <h1 class="large-title">Mantenimiento</h1>
    <p class="subtitle">Lo que viene, según el uso real de cada equipo.</p>
    ${!S.fleet ? '<div class="skel"></div>' : !items.length ? `<div class="empty">${I.wrench}<b>Sin fechas todavía</b>Las placas publican los pronósticos a medida que los equipos trabajan.</div>` : `
    ${soon.length ? `<div class="section-title">Próximos 30 días</div><div class="rows">${soon.map(row).join('')}</div>` : ''}
    ${later.length ? `<div class="section-title">Más adelante</div><div class="rows">${later.map(row).join('')}</div>` : ''}`}
  </div>`;
}

function viewCuenta() {
  const me = S.me || {};
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const pushText = !CFG.vapidPublicKey ? 'Pronto disponible'
    : !('PushManager' in window) ? (standalone ? 'Este iPhone no permite avisos (requiere iOS 16.4 o posterior)' : 'Agregue 1L Connect a la pantalla de inicio primero')
      : S.push === 'on' ? 'Activados' : S.push === 'denied' ? 'Bloqueados en Ajustes del iPhone' : 'Desactivados';
  return `<div class="screen"><div class="topbar"></div>
    <h1 class="large-title">Cuenta</h1>
    <div class="rows">
      <div class="row"><span class="k"><b>${esc(me.full_name || me.email || '')}</b><small>${esc(me.email || '')}</small></span><span class="tag plain">${esc(ROLE_TEXT[me.role] || me.role || '')}</span></div>
    </div>
    ${me.role === 'cliente' ? (() => { const seen = new Map(); for (const p of S.fleet || []) if (p.plan) seen.set(p.plan.client_id, p.plan); return seen.size ? `<div class="section-title">Plan</div>
    <div class="rows">${[...seen.values()].map((pl) => `<div class="row"><span class="k">${esc(pl.client)}<small>${pl.status === 'suspendido' ? 'Suspendido' : pl.status === 'gracia' ? `Venció el ${esc(fmtD(pl.valid_until))}` : pl.valid_until ? `Vigente hasta el ${esc(fmtD(pl.valid_until))}` : 'Sin vencimiento'}</small></span><span class="tag ${pl.status === 'activo' ? 'ok' : pl.status === 'gracia' ? 'warn' : 'err'}">${esc(PLAN_NAME[pl.plan] || pl.plan)}</span></div>`).join('')}</div>` : ''; })() : ''}
    <div class="section-title">Avisos al teléfono</div>
    <div class="rows">
      <button class="row" data-act="push" ${CFG.vapidPublicKey ? '' : 'disabled'}><span class="k">Alarmas y desconexiones<small>${esc(pushText)}</small></span>${CFG.vapidPublicKey ? I.chev : ''}</button>
    </div>
    ${!standalone ? `<div class="section-title">Instalar en el iPhone</div>
    <div class="rows"><div class="row"><span class="k">En Safari toque <b>Compartir</b> y luego <b>Agregar a pantalla de inicio</b>.<small>Así 1L Connect se abre como una app y puede recibir avisos.</small></span></div></div>` : ''}
    <div class="section-title">Sesión</div>
    <div class="rows"><button class="row" data-act="logout"><span class="k" style="color:var(--stop)">Cerrar sesión</span></button></div>
    <div class="updated">1L Connect móvil ${VERSION}</div>
  </div>`;
}

function viewDetail() {
  const { p, x } = find(S.sel);
  if (!x) return `<div class="screen"><button class="back" data-act="back">${I.back}Equipos</button><div class="empty"><b>El equipo ya no está en la lista</b></div></div>`;
  const l = x.live || {}; const f = x.forecast || {}; const t = x.tech || {};
  const sig = signal(p, x);
  const on = sig !== 'off';
  const err = alarmErr(x);
  const full = err?.code != null ? errText(err.code, S.detail?.notes) : '';
  const left = err?.code != null ? errTimeText(err.code, f) : '';
  const qty = l.order_quantity || l.stop_after;
  const val = l.order_id ? l.order_printed : l.product_counter;
  const pv = previewSrc(x.preview);
  const sups = supplyData(x);
  const d = S.detailFor === x.id ? S.detail : null;
  const staff = isStaff();

  // acciones (solo personal propio, con la planta en línea y la operación remota habilitada en la placa)
  const why = !canOperate(p) ? '' : !plantOnline(p) ? 'La planta no está conectada' : !on ? 'La impresora no responde en la planta' : !p.remote_control_allowed ? 'La operación remota está deshabilitada en la placa de la planta' : '';
  const dis = why ? 'disabled' : '';
  const asleep = !why && l.state === 1; // apagado (standby): solo se puede encender
  const disAwake = dis || (asleep ? 'disabled' : '');
  const busy = S.busy[x.id];
  const main = l.state === 1 ? `<button class="btn go" ${dis} data-act="cmd" data-id="${x.id}" data-cmd="power_on">${I.power}Encender</button>`
    : l.alarm ? `<button class="btn primary" ${dis} data-act="cmd" data-id="${x.id}" data-cmd="quit_errors">${I.check}Confirmar errores</button>`
      : l.printing ? `<button class="btn stop" ${dis} data-act="cmd" data-id="${x.id}" data-cmd="stop">${I.stop}Parar</button>`
        : `<button class="btn go" ${why || l.state !== 5 ? 'disabled' : ''} data-act="cmd" data-id="${x.id}" data-cmd="start">${I.play}Imprimir</button>`;
  const actions = canOperate(p) ? `
    <div class="actions">${main.replace('class="btn ', 'class="btn wide ')}</div>
    <div class="quick">
      ${l.state === 4 || l.state === 1 ? `<button class="qa" ${disAwake} data-act="cmd" data-id="${x.id}" data-cmd="nozzle_open">${I.open}<span>Abrir boquilla</span></button>`
        : `<button class="qa" ${dis} data-act="cmd" data-id="${x.id}" data-cmd="nozzle_close">${I.close}<span>Cerrar boquilla</span></button>`}
      <button class="qa" ${disAwake} data-act="jobs" data-id="${x.id}">${I.folder}<span>Mensaje</span></button>
      <button class="qa" ${disAwake} data-act="text" data-id="${x.id}">${I.text}<span>Texto externo</span></button>
      <button class="qa" ${disAwake} data-act="more" data-id="${x.id}">${I.more}<span>Más</span></button>
    </div>
    ${busy ? `<div class="busy" role="status">${esc(busy)}</div>` : ''}
    ${why ? `<div class="why">${I.lock}<span>${esc(why)}</span></div>` : asleep ? `<div class="why">${I.power}<span>El equipo está apagado (standby): enciéndalo para usar las demás acciones.</span></div>` : ''}` : '';

  // producción por día
  let prodHtml = '';
  if (d) {
    const keyOf = (dt) => `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`;
    const days = []; for (let i = d.days - 1; i >= 0; i--) days.push(keyOf(new Date(Date.now() - i * 86400000)));
    const per = Object.fromEntries(days.map((k) => [k, 0]));
    for (const h of d.production) { const k = keyOf(new Date(h.hour)); if (k in per) per[k] += h.prints; }
    const vals = days.map((k) => per[k]); const max = Math.max(1, ...vals); const total = vals.reduce((a, b) => a + b, 0);
    prodHtml = `<div class="tile"><span class="label">Impresiones · ${d.days} días</span><b>${fmtN(total)}</b>
      <div class="bars" role="img" aria-label="Impresiones por día, máximo ${fmtN(max)}">${vals.map((v) => `<i class="${v ? '' : 'zero'}" style="height:${Math.max(2, (v / max) * 100)}%"></i>`).join('')}</div></div>`;
  }
  const due = [['Servicio', f.service_due], ['Tinta', f.ink_until], ['Solvente', f.solvent_until], ['Caducidad tinta', f.ink_best_before], ['Caducidad solvente', f.solvent_best_before]]
    .filter(([, at]) => at).sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]));
  const HS = t.hydraulics?.HS || {};
  const VS = t.info?.VS || {};
  const STATUS = { done: ['ok', 'Ejecutada'], rejected: ['warn', 'Rechazada'], failed: ['err', 'Falló'], expired: ['plain', 'Vencida'], pending: ['plain', 'Pendiente'] };

  return `<div class="screen">
    <div class="topbar"><button class="back" data-act="back">${I.back}${S.tab === 'alertas' ? 'Alertas' : S.tab === 'manten' ? 'Mantenimiento' : 'Equipos'}</button><div class="grow"></div>
      ${staff && on ? `<button class="iconbtn" data-act="refreshInfo" data-id="${x.id}" aria-label="Pedir datos nuevos a la placa">${I.refresh}</button>` : ''}</div>
    <h1 class="large-title">${esc(x.name)}</h1>
    <p class="subtitle">${esc([p.name, x.line, VS.type || x.model, x.serial ? `SN ${x.serial}` : ''].filter(Boolean).join(' · '))}</p>

    <div class="hero s-${sig}">
      <div class="hero-top">${drop(sig)}<div><div class="hero-state">${esc(stateText(p, x))}</div>
        <div class="hero-sub">${on ? esc(l.nozzle_text ? `Boquilla ${String(l.nozzle_text).toLowerCase()}` : 'Conectada') : p.last_seen ? `Último dato ${esc(fmtT(l.updated_at || p.last_seen))}` : 'Sin datos'}</div></div></div>
      ${l.alarm && on ? `<div class="errbox ${esc(l.alarm)}"><b>${err?.code != null ? `${l.alarm === 'warning' ? 'Advertencia' : 'Error'} ${esc(err.code)}${err.source ? ` · ${esc(err.source)}` : ''}` : 'Alarma activa'}</b>${full ? `<span class="t">${esc(full)}</span>` : ''}${left ? `<span class="time">${esc(left)}</span>` : ''}</div>` : ''}
      <div class="counter"><div class="main"><span class="label">${l.order_id ? `Orden ${esc(l.order_id)}` : 'Contador de producto'}</span>
        <div class="value">${fmtN(val)}${qty ? ` <span class="of">de ${fmtN(qty)}</span>` : ''}</div></div>
        <div class="side"><span class="label">Velocidad</span><div class="v">${l.printing ? `${fmtN(l.speed)} <span class="of" style="font-size:14px">m/min</span>` : '—'}</div></div></div>
      ${qty ? `<div class="progress"><i style="width:${Math.min(100, (100 * (val || 0)) / qty).toFixed(1)}%"></i></div>` : ''}
      ${pv || l.print_text ? `<div class="label-sample">${pv ? `<img src="${pv}" alt="Vista previa de lo que imprime" style="width:${Math.min(600, x.preview.w * 2)}px">` : `<span class="txt">${esc(l.print_text)}</span>`}</div>` : ''}
      ${l.job || (pv && l.print_text) ? `<div class="label-cap"><span>${l.job ? `Mensaje ${esc(String(l.job).split('\\').pop())}` : ''}</span><span>${pv && l.print_text ? `Texto: ${esc(l.print_text)}` : ''}</span></div>` : ''}
      ${sups.length ? `<div class="sup-row">${sups.map(supHtml).join('')}</div>` : ''}
      ${actions}
    </div>

    <div class="section-title">Mantenimiento</div>
    <div class="tiles">
      <div class="tile"><span class="label">Disponibilidad</span><b>${pct(f.availability)}</b><small>${f.utilization != null ? `imprimiendo ${pct(f.utilization)}` : '—'}</small></div>
      <div class="tile"><span class="label">Horas de uso</span><b>${fmtN(f.operating_hours)}</b><small>${f.hours_since_service != null ? `${fmtN(f.hours_since_service)} h desde el servicio` : '—'}</small></div>
    </div>
    ${due.length ? `<div class="rows" style="margin-top:10px">${due.map(([w, at]) => `<div class="row"><span class="k">${esc(w)}<small>${esc(fmtD(at))}</small></span>${dueTag(at)}</div>`).join('')}</div>` : ''}

    <div class="section-title">Producción <span class="right"><span class="seg" role="group" aria-label="Período">${[7, 30].map((n) => `<button class="${S.days === n ? 'on' : ''}" data-act="days" data-d="${n}">${n} días</button>`).join('')}</span></span></div>
    ${S.detailError ? `<div class="banner err">No se pudo cargar el detalle. <button class="btn sm" data-act="retry">Reintentar</button></div>` : d ? prodHtml : '<div class="skel"></div>'}

    ${staff ? `<div class="section-title">Datos del equipo${t.updated_at ? `<span class="right">${esc(fmtT(t.info?.readAt || t.updated_at))}</span>` : ''}</div>
    <div class="rows">
      <div class="row"><span class="k">Presión</span><span class="v strong">${HS.pressure != null ? `${fmtN(HS.pressure)} mbar` : '—'}</span></div>
      <div class="row"><span class="k">Viscosidad (tiempo de caída)</span><span class="v strong">${HS.fallTime != null ? `${fmtN(HS.fallTime)} ms` : HS.viscosity != null ? fmtN(HS.viscosity) : '—'}</span></div>
      <div class="row"><span class="k">Total de impresiones</span><span class="v">${fmtN(l.total_prints)}</span></div>
      <div class="row"><span class="k">Firmware</span><span class="v">${esc(VS.ljVersion || '—')}</span></div>
      <div class="row"><span class="k">Nº de serie</span><span class="v mono">${esc(VS.serial || x.serial || '—')}</span></div>
    </div>
    <div class="section-title">Errores · ${S.days} días</div>
    ${!d ? '<div class="skel"></div>' : d.errors.length ? `<div class="rows">${d.errors.slice(0, 30).map((e) => `<button class="row err-row" data-act="note" data-code="${e.code}">
        <span class="code">${esc(e.code)}</span><span class="k">${e.severity === 'warning' ? 'Advertencia' : e.severity === 'message' ? 'Mensaje' : 'Error'}<small>${esc(fmtT(e.ts))}${e.source ? ` · ${esc(e.source)}` : ''}</small>
        ${errText(e.code) ? `<div class="desc">${esc(errText(e.code))}</div>` : ''}${d.notes[e.code] && d.notes[e.code] !== errText(e.code) ? `<div class="note">Nota: ${esc(d.notes[e.code])}</div>` : ''}</span></button>`).join('')}</div>`
      : '<div class="rows"><div class="row"><span class="k">Sin errores en el período</span></div></div>'}
    <div class="section-title">Órdenes remotas</div>
    ${!d ? '<div class="skel"></div>' : d.commands.length ? `<div class="rows">${d.commands.map((c) => { const [cls, txt] = STATUS[c.status] || ['plain', c.status]; return `<div class="row"><span class="k">${esc(CMD_TEXT[c.command] || c.command)}<small>${esc(fmtT(c.created_at))}${c.requested_name ? ` · ${esc(c.requested_name)}` : ''}${c.result?.error ? ` · ${esc(c.result.error)}` : ''}</small></span><span class="tag ${cls}">${txt}</span></div>`; }).join('')}</div>`
      : '<div class="rows"><div class="row"><span class="k">Todavía no se enviaron órdenes a esta impresora</span></div></div>'}` : ''}
    ${!staff && canOperate(p) ? `<div class="section-title">Sus órdenes a distancia</div>
    ${!d ? '<div class="skel"></div>' : d.commands.length ? `<div class="rows">${d.commands.map((c) => { const [cls, txt] = STATUS[c.status] || ['plain', c.status]; return `<div class="row"><span class="k">${esc(CMD_TEXT[c.command] || c.command)}<small>${esc(fmtT(c.created_at))}${c.result?.error ? ` · ${esc(c.result.error)}` : ''}</small></span><span class="tag ${cls}">${txt}</span></div>`; }).join('')}</div>`
      : '<div class="rows"><div class="row"><span class="k">Todavía no envía órdenes a esta impresora</span></div></div>'}` : ''}
  </div>`;
}

function render() {
  if (!S.me) return;
  if (S.me.role === 'pendiente') {
    $('#tabs').classList.add('hidden');
    $('#app').innerHTML = `<div class="screen"><div class="empty" style="padding-top:30vh">${I.lock}<b>Su usuario está pendiente</b>Un administrador debe asignarle un rol y sus plantas.<br><br><button class="btn" data-act="logout">Cerrar sesión</button></div></div>`;
    return;
  }
  const y = window.scrollY;
  const html = S.sel ? viewDetail() : S.tab === 'alertas' ? viewAlertas() : S.tab === 'manten' ? viewManten() : S.tab === 'cuenta' ? viewCuenta() : viewEquipos();
  $('#app').innerHTML = html;
  tabbar();
  window.scrollTo(0, y);
}

/* ------------------------------------------------------------------ acciones */
function go(state, push = true) {
  Object.assign(S, state);
  if (push) history.pushState({ tab: S.tab, sel: S.sel }, '');
  render();
  window.scrollTo(0, 0);
}
window.addEventListener('popstate', (e) => {
  const st = e.state || { tab: 'equipos', sel: null };
  closeSheet();
  Object.assign(S, { tab: st.tab || 'equipos', sel: st.sel || null });
  render();
});

const ACT = {
  tab: ({ tab }) => { if (tab === 'alertas') loadRecentErrors().then(render); go({ tab, sel: null }); },
  filter: ({ k }) => { S.filter = S.filter === k ? null : k; render(); },
  reload: async () => { await refresh(); toast('Datos actualizados', 'ok'); },
  open: async ({ id }) => {
    if (S.sel !== id) { S.detail = null; S.detailFor = null; S.detailError = false; }
    go({ sel: id });
    await loadDetail(id); if (S.sel === id) render();
  },
  back: () => { if (history.state?.sel) history.back(); else go({ sel: null }); },
  days: async ({ d }) => { S.days = Number(d); S.detail = null; render(); await loadDetail(); render(); },
  retry: async () => { await loadDetail(); render(); },
  logout: async () => {
    if (!confirm('¿Cerrar la sesión en este teléfono?')) return;
    await unsubscribe(); await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    Object.assign(S, { me: null, fleet: null, sel: null, detail: null, tab: 'equipos' });
    renderLogin();
  },
  cmd: async ({ id, cmd }, args = {}) => {
    const { x } = find(id);
    const CONFIRM = { stop: '¿Parar la impresión?', nozzle_close: '¿Cerrar la boquilla?', power_off: '¿Pasar a standby? La hidráulica se detiene.', reset_counters: '¿Reiniciar los contadores del mensaje?', quit_errors: null };
    if (CONFIRM[cmd] && !confirm(`${CONFIRM[cmd]}\n\n${x?.name || ''} · la orden se ejecuta en la planta.`)) return;
    S.busy[id] = `Enviando «${CMD_TEXT[cmd]}» a la planta…`; render();
    try {
      await order(id, cmd, args);
      toast(`${CMD_TEXT[cmd]}: ejecutada en la planta`, 'ok');
    } catch (e) { toast(cleanErr(e), 'err'); }
    delete S.busy[id];
    await loadDetail(id); render();
  },
  refreshInfo: async ({ id }) => {
    S.busy[id] = 'Pidiendo los datos a la placa…'; render();
    try { await order(id, 'refresh_info'); await new Promise((r) => setTimeout(r, 5000)); await loadFleet(); toast('Datos del equipo actualizados', 'ok'); } catch (e) { toast(cleanErr(e), 'err'); }
    delete S.busy[id]; render();
  },
  jobs: async ({ id }) => {
    const { x } = find(id);
    const current = String(x?.live?.job || '').split('\\').pop().toLowerCase();
    sheet(`<h3>Cargar mensaje</h3><p class="sub">${esc(x?.name || '')}</p><div class="skel"></div><div class="skel"></div><p class="sub">Leyendo los mensajes guardados en la impresora…</p>`);
    let jobs;
    try { jobs = (await order(id, 'list_jobs')).jobs || []; } catch (e) {
      if (!$('#sheet .sheet')) return;
      return sheet(`<h3>Cargar mensaje</h3><div class="banner err">${esc(cleanErr(e))}</div><button class="btn wide" style="width:100%" data-act="closeSheet">Cerrar</button>`);
    }
    if (!$('#sheet .sheet')) return;
    const norm = (j) => String(j).split('\\').pop().toLowerCase();
    const list = (q = '') => jobs.filter((j) => norm(j).includes(q.toLowerCase())).map((j) => `<button class="row" data-act="loadJob" data-id="${id}" data-job="${esc(j)}"><span class="k mono">${esc(String(j).split('\\').pop())}</span>${norm(j) === current ? '<span class="tag ok">Cargado</span>' : I.chev}</button>`).join('') || '<div class="row"><span class="k">Ningún mensaje coincide</span></div>';
    sheet(`<h3>Cargar mensaje</h3><p class="sub">${esc(x?.name || '')} · ${jobs.length} mensaje${jobs.length === 1 ? '' : 's'} en la impresora</p>
      ${jobs.length > 6 ? '<input class="search" id="jobQ" type="search" placeholder="Buscar mensaje" autocomplete="off" aria-label="Buscar mensaje">' : ''}
      <div class="rows" id="jobList">${jobs.length ? list() : '<div class="row"><span class="k">La impresora no informó mensajes guardados</span></div>'}</div>`);
    $('#jobQ')?.addEventListener('input', (e) => { $('#jobList').innerHTML = list(e.target.value); });
  },
  loadJob: async ({ id, job }) => {
    const { x } = find(id);
    if (x?.live?.printing && !confirm(`La impresora está imprimiendo. ¿Cargar «${job}» igual? Reemplaza lo que imprime.`)) return;
    closeSheet();
    await ACT.cmd({ id, cmd: 'load_job' }, { job });
  },
  text: ({ id }) => {
    const { x } = find(id);
    sheet(`<h3>Texto externo</h3><p class="sub">${esc(x?.name || '')} · reemplaza el texto variable del mensaje cargado</p>
      <form id="txtForm"><label class="field"><span>Texto</span><input name="t" value="${esc(x?.live?.print_text || '')}" autocomplete="off" enterkeyhint="send"></label>
      <button class="btn primary" style="width:100%" type="submit">Enviar a la impresora</button></form>`);
    const f = $('#txtForm'); f.t.focus(); f.t.select();
    f.addEventListener('submit', (e) => { e.preventDefault(); const v = f.t.value; closeSheet(); ACT.cmd({ id, cmd: 'extern_text' }, { text: v }); });
  },
  more: ({ id }) => {
    const { x } = find(id); const l = x?.live || {};
    sheet(`<h3>Más acciones</h3><p class="sub">${esc(x?.name || '')} · quedan registradas con su usuario</p>
      <div class="rows">
        ${l.state === 1 ? `<button class="row" data-act="cmdS" data-id="${id}" data-cmd="power_on"><span class="k">Encender (salir de standby)</span>${I.chev}</button>`
          : `<button class="row" data-act="cmdS" data-id="${id}" data-cmd="power_off" ${l.printing ? 'disabled' : ''}><span class="k">Standby (reposo)${l.printing ? '<small>Pare la impresión primero</small>' : ''}</span>${I.chev}</button>`}
        <button class="row" data-act="cmdS" data-id="${id}" data-cmd="reset_counters"><span class="k">Reiniciar contadores del mensaje</span>${I.chev}</button>
      </div>
      <form id="numForm">
        <label class="field"><span>Contador de producto</span><input name="pc" type="number" inputmode="numeric" value="${esc(l.product_counter ?? 0)}"></label>
        <button class="btn" style="width:100%;margin-bottom:14px" data-act="numCmd" data-id="${id}" data-cmd="product_counter" data-field="pc" type="button">Fijar contador</button>
        <label class="field"><span>Parar después de N productos (0 = desactivado)</span><input name="sa" type="number" inputmode="numeric" value="${esc(l.stop_after ?? 0)}"></label>
        <button class="btn" style="width:100%" data-act="numCmd" data-id="${id}" data-cmd="stop_after" data-field="sa" type="button">Fijar límite</button>
      </form>`);
  },
  cmdS: ({ id, cmd }) => { closeSheet(); ACT.cmd({ id, cmd }); },
  numCmd: ({ id, cmd, field }) => { const v = Number($('#numForm')[field].value) || 0; closeSheet(); ACT.cmd({ id, cmd }, { value: v }); },
  note: ({ code }) => {
    const cur = S.detail?.notes?.[code] || '';
    sheet(`<h3>Código ${esc(code)}</h3>${errText(code) ? `<p class="sub" style="white-space:pre-line">${esc(errText(code))}</p>` : ''}
      <form id="noteForm"><label class="field"><span>Nota del equipo técnico (descripción y solución)</span><textarea name="text" rows="4">${esc(cur)}</textarea></label>
      <button class="btn primary" style="width:100%" type="submit">Guardar nota</button></form>`);
    $('#noteForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = e.target.text.value.trim();
      const r = text ? await sb.from('error_notes').upsert({ code: Number(code), text, updated_by: S.me.id, updated_at: new Date().toISOString() })
        : await sb.from('error_notes').delete().eq('code', Number(code));
      if (r.error) return toast('No se pudo guardar la nota', 'err');
      closeSheet(); toast('Nota guardada', 'ok'); await loadDetail(); render();
    });
  },
  closeSheet,
  push: () => togglePush(),
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act];
  if (fn) { e.preventDefault(); fn({ ...el.dataset }); }
});

/* ------------------------------------------------------------------ avisos push (requieren la clave VAPID de la nube) */
function b64ToBytes(s) { const p = '='.repeat((4 - (s.length % 4)) % 4); const b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, (c) => c.charCodeAt(0)); }
async function pushState() {
  if (!CFG.vapidPublicKey || !('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.ready;
  return (await reg.pushManager.getSubscription()) ? 'on' : 'off';
}
async function togglePush() {
  if (!CFG.vapidPublicKey) return;
  if (!('PushManager' in window)) return toast('Agregue 1L Connect a la pantalla de inicio para recibir avisos', 'err');
  const reg = await navigator.serviceWorker.ready;
  const cur = await reg.pushManager.getSubscription();
  if (cur) {
    if (!confirm('¿Dejar de recibir avisos en este teléfono?')) return;
    await sb.from('push_subscriptions').delete().eq('endpoint', cur.endpoint);
    await cur.unsubscribe(); S.push = 'off'; render(); return toast('Avisos desactivados');
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { S.push = perm === 'denied' ? 'denied' : 'off'; render(); return toast('Sin permiso para avisos: actívelo en Ajustes › Notificaciones › 1L Connect', 'err'); }
  try {
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(CFG.vapidPublicKey) });
    const j = sub.toJSON();
    const { error } = await sb.from('push_subscriptions').upsert({ user_id: S.me.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200) }, { onConflict: 'endpoint' });
    if (error) throw error;
    S.push = 'on'; render(); toast('Avisos activados en este teléfono', 'ok');
  } catch (e) { toast(`No se pudieron activar los avisos: ${cleanErr(e)}`, 'err'); }
}

/* ------------------------------------------------------------------ arranque */
async function refresh() {
  try { await loadFleet(); } catch (e) { S.error = /fetch|network|Failed/i.test(cleanErr(e)) ? 'Sin conexión con la nube. Se muestran los últimos datos.' : cleanErr(e); }
  if (S.sel) await loadDetail();
  if (S.tab === 'alertas') await loadRecentErrors();
  render();
}
async function afterLogin() {
  try { await loadMe(); } catch { return renderLogin('No se pudo cargar su usuario. Intente de nuevo.'); }
  if (!S.me) return renderLogin();
  if (S.me.role === 'gateway') { await sb.auth.signOut({ scope: 'local' }); return renderLogin('Ese usuario es de una placa: use su usuario personal'); }
  history.replaceState({ tab: S.tab, sel: null }, '');
  render();
  loadErrTexts().then(scheduleRender);
  await refresh();
  subscribe();
  pushState().then((st) => { S.push = st; }).catch(() => {});
  // al abrir desde un aviso: directo al equipo
  const p = new URLSearchParams(location.search).get('p');
  if (p && find(p).x) { history.replaceState(null, '', location.pathname); ACT.open({ id: p }); }
}
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.open && S.me && find(e.data.open).x) ACT.open({ id: e.data.open }); });
(async () => {
  if (window.JETCONTROL_SOLO_MOVIL) return; // abierta en un computador: escritorio.js ya mostró el aviso
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const { data } = await sb.auth.getSession();
  if (data?.session) await afterLogin(); else renderLogin();
})();

// al volver a la app (después de bloquear el teléfono) los datos pueden estar viejos: se recargan
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.me && Date.now() - S.loadedAt > 20000) { refresh(); if (!channel) subscribe(); }
});
// «planta en línea» depende del tiempo
setInterval(() => { if (S.me && document.visibilityState === 'visible' && $('#sheet').classList.contains('hidden')) render(); }, 30000);
