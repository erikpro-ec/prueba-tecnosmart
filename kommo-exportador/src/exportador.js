/*!
 * TECNOSMART · Exportador de conversaciones Kommo (bookmarklet)
 * Corre dentro de tu sesión abierta de Kommo (Chrome Android o escritorio).
 * No envía datos a ningún servidor externo: todo queda en tu teléfono (IndexedDB)
 * y se descarga como .xlsx (+ .zip de imágenes).
 */
(function () {
  'use strict';
  if (window.__TSKX) { window.__TSKX.show(); return; }

  var VERSION = '1.3.0';
  var DB_NAME = 'tsk_kommo_export';
  var UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
  var rawFetch = window.fetch.bind(window);
  function nativeFetch(url, opts, ms) { // fetch con tiempo límite: una conexión colgada en el celular ya no congela el proceso
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, ms || 45000);
    return rawFetch(url, Object.assign({}, opts || {}, { signal: ctl.signal })).finally(function () { clearTimeout(t); });
  }
  var DAY = 86400;

  /* ------------------------------------------------------------------ utilidades */
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function nowS() { return Math.floor(Date.now() / 1000); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDate(ts) { // ts en segundos → hora local del teléfono
    if (!ts) return '';
    var d = new Date(ts * 1000);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function dateInputToTs(v, endOfDay) {
    if (!v) return null;
    var p = v.split('-').map(Number);
    var d = endOfDay ? new Date(p[0], p[1] - 1, p[2], 23, 59, 59) : new Date(p[0], p[1] - 1, p[2], 0, 0, 0);
    return Math.floor(d.getTime() / 1000);
  }
  function tsToDateInput(ts) { var d = new Date(ts * 1000); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function toTs(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v > 1e12 ? Math.floor(v / 1000) : Math.floor(v);
    if (/^\d+$/.test(v)) return toTs(Number(v));
    var t = Date.parse(v); return isNaN(t) ? 0 : Math.floor(t / 1000);
  }
  function deepFind(obj, keys, depth) {
    depth = depth || 0;
    if (!obj || typeof obj !== 'object' || depth > 6) return undefined;
    for (var i = 0; i < keys.length; i++) if (obj[keys[i]] != null && obj[keys[i]] !== '') return obj[keys[i]];
    for (var k in obj) {
      if (obj[k] && typeof obj[k] === 'object') { var r = deepFind(obj[k], keys, depth + 1); if (r !== undefined) return r; }
    }
    return undefined;
  }
  function originLabel(o) {
    var s = String(o || '').toLowerCase();
    if (!s) return 'Desconocido';
    if (/whats|waba|amocrmwa|wazzup|(^|[^a-z])wa([^a-z]|$)/.test(s)) return 'WhatsApp';
    if (/insta/.test(s)) return 'Instagram';
    if (/tiktok/.test(s)) return 'TikTok';
    if (/facebook|messenger|(^|[^a-z])fb/.test(s)) return 'Facebook';
    if (/telegram|(^|[^a-z])tg/.test(s)) return 'Telegram';
    if (/viber/.test(s)) return 'Viber';
    if (/mail/.test(s)) return 'Email';
    if (/web|widget|site|livechat|form|button/.test(s)) return 'Web';
    return s;
  }

  /* ------------------------------------------------------------------ IndexedDB */
  var dbp = new Promise(function (res, rej) {
    var rq = indexedDB.open(DB_NAME, 1);
    rq.onupgradeneeded = function () {
      var db = rq.result;
      db.createObjectStore('kv');
      db.createObjectStore('chats');
      db.createObjectStore('imgs');
    };
    rq.onsuccess = function () { res(rq.result); };
    rq.onerror = function () { rej(rq.error); };
  });
  function idb(store, mode, fn) {
    return dbp.then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(store, mode), st = tx.objectStore(store), out;
        var r = fn(st);
        if (r && 'onsuccess' in r) r.onsuccess = function () { out = r.result; };
        tx.oncomplete = function () { res(out); };
        tx.onerror = function () { rej(tx.error); };
        tx.onabort = function () { rej(tx.error || new Error('IndexedDB abortado (¿sin espacio?)')); };
      });
    });
  }
  var kvGet = function (k) { return idb('kv', 'readonly', function (s) { return s.get(k); }); };
  var kvSet = function (k, v) { return idb('kv', 'readwrite', function (s) { return s.put(v, k); }); };
  var kvDel = function (k) { return idb('kv', 'readwrite', function (s) { return s.delete(k); }); };
  var chatGet = function (k) { return idb('chats', 'readonly', function (s) { return s.get(k); }); };
  var chatSet = function (k, v) { return idb('chats', 'readwrite', function (s) { return s.put(v, k); }); };
  var allOf = function (store) { return idb(store, 'readonly', function (s) { return s.getAll(); }); };
  var clearStore = function (store) { return idb(store, 'readwrite', function (s) { return s.clear(); }); };
  var imgSet = function (k, v) { return idb('imgs', 'readwrite', function (s) { return s.put(v, k); }); };

  /* ------------------------------------------------------------------ estado */
  var DEFAULT_CFG = {
    scanFrom: tsToDateInput(nowS() - 180 * DAY), scanTo: '',
    minText: 3, maxText: 20,
    firstFrom: '', firstTo: '', lastFrom: '', lastTo: '',
    maxConv: 500, batchSize: 50, pauseMin: 3,
    delayMin: 4, delayMax: 8, images: true, excludeExported: true
  };
  var S = {
    cfg: null, job: null, template: null, exported: {}, amojoId: null,
    running: false, stopReq: false, logs: [], status: '', view: 'home', wake: null, countdown: ''
  };
  function log(msg) {
    S.lastBeat = Date.now();
    var line = new Date().toTimeString().slice(0, 8) + ' ' + msg;
    S.logs.push(line); if (S.logs.length > 300) S.logs.shift();
    try { console.log('[TSKX]', msg); } catch (e) {}
    renderLog();
  }
  function saveJob() { return kvSet('job', S.job); }

  /* ------------------------------------------------------------------ red: API de Kommo (cookies de tu sesión) */
  var lastReq = 0;
  async function throttle(minGap) {
    var gap = (minGap || 1200) + rnd(0, 600);
    var wait = lastReq + gap - Date.now();
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
  }
  function checkStop() { if (S.stopReq) { var e = new Error('STOP'); e.stop = true; throw e; } }
  async function waitWithCountdown(sec, label) {
    for (var i = sec; i > 0; i--) {
      checkStop();
      S.countdown = label + ' ' + Math.floor(i / 60) + ':' + pad(i % 60); S.lastBeat = Date.now();
      renderStatus();
      await sleep(1000);
    }
    S.countdown = ''; renderStatus();
  }
  setInterval(function () {
    var el = shadow && shadow.querySelector('#beat');
    if (!el) return;
    if (!S.running) { el.textContent = ''; return; }
    var s = Math.round((Date.now() - (S.lastBeat || Date.now())) / 1000);
    el.textContent = s < 90 ? '● activo' : '⚠ sin avance hace ' + Math.floor(s / 60) + ' min ' + (s % 60) + ' s: ¿pantalla apagada o Kommo en segundo plano? Si sigue así, toca Pausar y luego Continuar sesión.';
    el.style.color = s < 90 ? '#0a7a35' : '#b3261e';
  }, 3000);
  async function api(path, soft403) {
    for (var attempt = 0; attempt < 7; attempt++) {
      checkStop();
      await throttle();
      var r;
      try {
        r = await nativeFetch(location.origin + path, { credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' } });
      } catch (e) {
        log((e && e.name === 'AbortError' ? 'Kommo no respondió en 45 s' : 'Red inestable') + ', reintento en 20 s…'); await waitWithCountdown(20, 'Reintento en'); continue;
      }
      if (r.status === 204) return null;
      if (r.status === 404) return null;
      if (r.status === 403 && soft403) return { __forbidden: true };
      if (r.status === 401 || r.status === 403) { var ae = new Error('Kommo rechazó el acceso (' + r.status + '). Verifica que sigas con sesión iniciada.'); ae.auth = true; throw ae; }
      if (r.status === 429 || r.status >= 500) {
        var w = Math.min(600, 45 * Math.pow(2, attempt));
        log('Kommo pidió bajar el ritmo (' + r.status + '). Espero ' + w + ' s.');
        await waitWithCountdown(w, 'Kommo pidió pausa:'); continue;
      }
      if (!r.ok) throw new Error('Error ' + r.status + ' en ' + path);
      var t = await r.text();
      return t ? JSON.parse(t) : null;
    }
    throw new Error('Demasiados reintentos en ' + path);
  }

  /* ------------------------------------------------------------------ captura de la petición de mensajes (amojo) */
  function isMsgUrl(url) { return /messag|history|amojo|\/chats?\b|talk/i.test(String(url)); }
  function headersToObj(h) {
    var o = {};
    if (!h) return o;
    try {
      if (typeof Headers !== 'undefined' && h instanceof Headers) h.forEach(function (v, k) { o[k] = v; });
      else if (Array.isArray(h)) h.forEach(function (p) { o[p[0]] = p[1]; });
      else for (var k in h) o[k] = h[k];
    } catch (e) {}
    return o;
  }
  S.seen = [];
  function onCapture(url, method, headers, text, status, cred, body) {
    method = String(method || 'GET').toUpperCase();
    body = typeof body === 'string' ? body : '';
    var json; try { json = JSON.parse(text); } catch (e) { json = null; }
    var arr = json && findMsgArray(json);
    S.seen.push({ u: String(url).replace(UUID_RE, '<uuid>').slice(0, 200), m: method, st: status, msgs: arr ? arr.length : -1, keys: json && typeof json === 'object' ? Object.keys(json).slice(0, 12) : null, bodyKeys: body ? body.replace(UUID_RE, '<uuid>').slice(0, 160) : '' });
    if (S.seen.length > 40) S.seen.shift();
    if (status !== 200 || !arr || (method !== 'GET' && method !== 'POST')) return;
    if (/\/ajax\/v2\/talks|inbox\/list|\/templates|\/leads\/\d+\/chats|\/read\b/.test(url)) return; // listados de chats, no historial
    var good = arr.slice(0, 10).map(normalizeMsg).filter(function (m) { return m.ts > 0 && (m.text || m.media || m.aid); }).length;
    if (good < Math.max(1, Math.ceil(Math.min(arr.length, 10) / 2))) return;
    var abs = new URL(url, location.href).href;
    var uuids = (abs + ' ' + body).match(UUID_RE) || [];
    var chatId = null;
    for (var i = uuids.length - 1; i >= 0; i--) {
      if (!S.amojoId || uuids[i].toLowerCase() !== String(S.amojoId).toLowerCase()) { chatId = uuids[i]; break; }
    }
    if (!chatId) return;
    var tpl = abs.split(chatId).join('{CHAT_ID}');
    var bodyTpl = body ? body.split(chatId).join('{CHAT_ID}') : '';
    if (tpl === abs && bodyTpl === body) return;
    var sample = arr.slice(0, 5);
    S.template = { url: tpl, method: method, body: bodyTpl, headers: headers, cred: cred || 'include', capturedAt: nowS(), sampleChat: chatId, sample: sample, count: arr.length };
    kvSet('template', S.template);
    log('✔ Plantilla de mensajes capturada (' + arr.length + ' mensajes en el chat abierto).');
    if (S.view === 'capture' || S.view === 'home' || S.view === 'hidden') { S.view = S.running ? 'run' : 'home'; render(); }
    if (S.waitingTemplate) { var w = S.waitingTemplate; S.waitingTemplate = null; w.res(); }
  }
  var probed = {};
  async function probeResources() { // por si Kommo usa una referencia a fetch guardada antes de que cargáramos
    var list = [];
    try { list = performance.getEntriesByType('resource'); } catch (e) { return; }
    for (var i = list.length - 1; i >= 0 && i > list.length - 150; i--) {
      var u = list[i].name;
      if (probed[u] || !/xmlhttprequest|fetch/.test(list[i].initiatorType)) continue;
      UUID_RE.lastIndex = 0;
      if (!UUID_RE.test(u) || !/messag|history|chat/i.test(u)) continue;
      probed[u] = 1;
      try {
        var r = await nativeFetch(u, { credentials: 'include' }, 15000);
        onCapture(u, 'GET', {}, await r.text(), r.status, 'include', '');
        if (S.template) return;
      } catch (e) {}
    }
  }
  function noteAmojo(url, headers, cred) {
    try {
      var u = new URL(url, location.href);
      if (!/amojo\./.test(u.host)) return;
      var h = {}; for (var k in headers) if (!/content-type|content-length/i.test(k)) h[k] = headers[k];
      var st = u.searchParams.get('stand');
      var had = !!S.amojoAuth;
      S.amojoAuth = { origin: u.origin, headers: h, cred: cred || 'include', stand: st || (S.amojoAuth && S.amojoAuth.stand) || 'v16', at: nowS() };
      if (!had) { log('Credenciales del servidor de chats detectadas.'); if (S.waitingTemplate) autoProbe(); }
    } catch (e) {}
  }
  // Prueba direcciones conocidas del historial de amojo con las credenciales que usa la propia pantalla de Kommo
  S.probes = [];
  async function sampleChatId() {
    var job = S.job; if (!job || !job.queue) return null;
    var tmap = (await kvGet('talkmap')) || {};
    for (var i = job.cursor || 0; i < Math.min(job.queue.length, (job.cursor || 0) + 8); i++) {
      var talks = job.queue[i].talks.slice(-2);
      for (var j = 0; j < talks.length; j++) {
        if (tmap[talks[j]]) return tmap[talks[j]].chat_id;
        var t = await api('/api/v4/talks/' + talks[j], true);
        if (t && t.chat_id) { tmap[talks[j]] = { chat_id: t.chat_id, contact_id: t.contact_id, entity_id: t.entity_id, entity_type: t.entity_type }; await kvSet('talkmap', tmap); return t.chat_id; }
      }
    }
    return null;
  }
  async function autoProbe() {
    if (S.probing || S.template || !S.amojoAuth || !S.amojoId) return;
    S.probing = true;
    try {
      var cid = await sampleChatId();
      if (!cid) return;
      var a = S.amojoAuth, A = S.amojoId, st = a.stand;
      var cands = [
        a.origin + '/messages/' + A + '/merge?stand=' + st + '&offset=0&limit=50&chat_id%5B%5D=' + cid + '&get_tags=true&lang=es',
        a.origin + '/v1/chats/' + A + '/' + cid + '/messages?with_video=true&stand=' + st + '&offset=0&limit=50',
        a.origin + '/v2/chats/' + A + '/' + cid + '/messages?stand=' + st + '&offset=0&limit=50',
        a.origin + '/messages/' + A + '/' + cid + '?stand=' + st + '&offset=0&limit=50'
      ];
      for (var i = 0; i < cands.length && !S.template; i++) {
        var r = null, txt = '';
        try { r = await nativeFetch(cands[i], { headers: a.headers, credentials: a.cred }, 20000); txt = await r.text(); } catch (e) {}
        var keys = null; try { var j = JSON.parse(txt); keys = Object.keys(j).slice(0, 10); } catch (e) {}
        S.probes.push({ u: cands[i].replace(UUID_RE, '<uuid>'), st: r ? r.status : 'error', keys: keys, len: txt.length });
        if (r && r.ok) onCapture(cands[i], 'GET', a.headers, txt, r.status, a.cred, '');
        await sleep(1500);
      }
      if (!S.template) log('No encontré el historial con las direcciones conocidas. Envíame el diagnóstico.');
    } finally { S.probing = false; }
  }
  function installInterceptor() {
    if (window.__tskxHooked) return;
    window.__tskxHooked = true;
    var of = window.fetch;
    window.fetch = function (input, init) {
      var p = of.apply(this, arguments);
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || String(input);
        if (/amojo\./.test(url)) noteAmojo(url, Object.assign({}, headersToObj(input && input.headers), headersToObj(init && init.headers)), (init && init.credentials) || 'include');
        if (isMsgUrl(url)) {
          var h = Object.assign({}, headersToObj(input && input.headers), headersToObj(init && init.headers));
          var m = (init && init.method) || (input && input.method) || 'GET';
          var cr = (init && init.credentials) || (input && input.credentials) || 'same-origin';
          var bd = (init && typeof init.body === 'string') ? init.body : '';
          p.then(function (r) { r.clone().text().then(function (t) { onCapture(url, m, h, t, r.status, cr, bd); }); }).catch(function () {});
        }
      } catch (e) {}
      return p;
    };
    var XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send, XH = XMLHttpRequest.prototype.setRequestHeader;
    XMLHttpRequest.prototype.open = function (m, u) { this.__tsk = { m: m, u: String(u), h: {} }; return XO.apply(this, arguments); };
    XMLHttpRequest.prototype.setRequestHeader = function (k, v) { if (this.__tsk) this.__tsk.h[k] = v; return XH.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (bd) {
      var x = this, c = x.__tsk;
      if (c) c.b = typeof bd === 'string' ? bd : '';
      if (c && /amojo\./.test(c.u)) noteAmojo(c.u, c.h, x.withCredentials ? 'include' : 'same-origin');
      if (c && isMsgUrl(c.u)) {
        x.addEventListener('load', function () {
          try { var t = (x.responseType === '' || x.responseType === 'text') ? x.responseText : (x.responseType === 'json' ? JSON.stringify(x.response) : ''); onCapture(c.u, c.m, c.h, t, x.status, x.withCredentials ? 'include' : 'same-origin', c.b); } catch (e) {}
        });
      }
      return XS.apply(this, arguments);
    };
  }

  /* ------------------------------------------------------------------ normalización de mensajes */
  function looksLikeMsg(o) {
    if (!o || typeof o !== 'object') return false;
    var k = Object.keys(o).join(' ');
    return /created|timestamp|date|time/.test(k) && /text|message|content|body|media|author|sender/.test(k);
  }
  function findMsgArray(json, depth) {
    depth = depth || 0;
    if (depth > 4 || !json) return null;
    if (Array.isArray(json)) {
      if (json.length === 0) return depth > 0 ? json : null;
      var ok = json.slice(0, 5).filter(looksLikeMsg).length;
      if (ok >= Math.min(2, json.length)) return json;
      return null;
    }
    if (typeof json === 'object') {
      var keys = Object.keys(json);
      var pref = keys.filter(function (k) { return /messag|items|data|result|history|_embedded/i.test(k); });
      var rest = keys.filter(function (k) { return pref.indexOf(k) < 0; });
      var all = pref.concat(rest);
      for (var i = 0; i < all.length; i++) { var r = findMsgArray(json[all[i]], depth + 1); if (r) return r; }
    }
    return null;
  }
  function findMediaUrl(m) {
    var direct = deepFind(m, ['media', 'media_url', 'file_url', 'image', 'picture', 'url', 'link', 'src']);
    if (typeof direct === 'string' && /^https?:\/\//.test(direct)) return direct;
    var found = null;
    (function walk(o, d) {
      if (found || !o || typeof o !== 'object' || d > 5) return;
      for (var k in o) {
        var v = o[k];
        if (typeof v === 'string' && /^https?:\/\/\S+\.(jpe?g|png|gif|webp|heic)(\?|$)/i.test(v)) { found = v; return; }
        if (v && typeof v === 'object') walk(v, d + 1);
      }
    })(m, 0);
    return found;
  }
  function dirFromString(s) {
    s = String(s || '').toLowerCase();
    if (!s) return null;
    if (/^(in|incoming|inbound|received|client|contact|customer|external|lead)$/.test(s)) return 'cliente';
    if (/^(out|outgoing|outbound|sent|user|manager|operator|agent|bot|system|amocrm|internal)$/.test(s)) return 'agente';
    return null;
  }
  function normalizeMsg(m) {
    var inner = (m && typeof m.message === 'object' && m.message) || {};
    var author = m.author || m.sender || m.from || m.user || inner.author || inner.sender || {};
    if (typeof author !== 'object') author = { name: String(author) };
    var text = [m.text, inner.text, typeof m.message === 'string' ? m.message : null, m.content && m.content.text, typeof m.content === 'string' ? m.content : null, m.body]
      .filter(function (x) { return typeof x === 'string'; })[0] || '';
    var type = String(inner.type || m.message_type || m.msg_type || (typeof m.type === 'string' && !dirFromString(m.type) ? m.type : '') || '').toLowerCase();
    var media = findMediaUrl(Object.assign({}, inner, { media: m.media || inner.media, attachments: m.attachments || inner.attachments, files: m.files }));
    if (!type) type = text ? 'text' : (media ? 'file' : 'otro');
    var isImage = /pic|image|photo|img/.test(type) || (!!media && /\.(jpe?g|png|gif|webp|heic)(\?|$)/i.test(media) && !/sticker/.test(type));
    var dir = null;
    if (m.direction) dir = dirFromString(m.direction);
    if (!dir && typeof m.type === 'string') dir = dirFromString(m.type);
    if (!dir && (m.is_incoming === true || m.incoming === true || m.is_inbound === true)) dir = 'cliente';
    if (!dir && (m.is_outgoing === true || m.outgoing === true || m.is_incoming === false)) dir = 'agente';
    if (!dir && author.type) dir = dirFromString(author.type);
    if (!dir && author.is_bot) dir = 'agente';
    return {
      id: String(m.id || m.msgid || m.message_id || inner.id || ''),
      ts: toTs(m.created_at || m.timestamp || m.date || m.time || m.sent_at || inner.created_at || inner.timestamp),
      text: text,
      type: type,
      img: isImage,
      media: media || '',
      aid: String(author.id || author.uuid || author.user_id || m.author_id || m.sender_id || ''),
      aname: String(author.name || author.full_name || [author.first_name, author.last_name].filter(Boolean).join(' ') || m.author_name || m.sender_name || ''),
      dir: dir
    };
  }

  /* ------------------------------------------------------------------ descarga de mensajes de un chat usando la plantilla */
  async function fetchChatMessages(chatId) {
    var tpl = S.template;
    var base = new URL(tpl.url.split('{CHAT_ID}').join(chatId));
    var p = base.searchParams;
    // la paginación puede venir en la URL o en el cuerpo JSON (peticiones POST)
    var bodyObj = null;
    if (tpl.body && (tpl.method || 'GET') !== 'GET') { try { bodyObj = JSON.parse(tpl.body.split('{CHAT_ID}').join(chatId)); } catch (e) { bodyObj = null; } }
    if (bodyObj && typeof bodyObj === 'object' && !p.has('offset') && !p.has('page')) {
      p = { has: function (k) { return k in bodyObj; }, get: function (k) { return bodyObj[k]; }, set: function (k, v) { bodyObj[k] = typeof bodyObj[k] === 'number' ? Number(v) : v; } };
    } else bodyObj = null;
    var mode = p.has('offset') ? 'offset' : (p.has('page') ? 'page' : 'single');
    var limit = Number(p.get('limit')) || 0;
    var offset = 0, page = Number(p.get('page')) || 1;
    var out = [], seen = {}, raw0 = null;
    for (var n = 0; n < 80; n++) {
      checkStop();
      if (mode === 'offset') p.set('offset', String(offset));
      if (mode === 'page') p.set('page', String(page));
      await throttle(1500);
      var r;
      try {
        var h = Object.assign({}, tpl.headers); delete h['content-length'];
        var opt = { headers: h, credentials: tpl.cred || 'include', method: tpl.method || 'GET' };
        if (tpl.body && opt.method !== 'GET') opt.body = bodyObj ? JSON.stringify(bodyObj) : tpl.body.split('{CHAT_ID}').join(chatId);
        r = await nativeFetch(base.href, opt);
      } catch (e) { log('Red inestable al leer chat; reintento en 20 s'); await waitWithCountdown(20, 'Reintento en'); n--; continue; }
      if (r.status === 401 || r.status === 403) { var te = new Error('La plantilla de mensajes venció. Abre cualquier chat en Kommo para renovarla.'); te.template = true; throw te; }
      if (r.status === 429 || r.status >= 500) { log('Pausa pedida por Kommo (' + r.status + ')'); await waitWithCountdown(90, 'Kommo pidió pausa:'); n--; continue; }
      if (r.status === 404 || r.status === 204) break;
      if (!r.ok) throw new Error('Error ' + r.status + ' leyendo mensajes');
      var json = await r.json();
      if (!raw0) raw0 = json;
      var arr = findMsgArray(json) || [];
      var fresh = 0;
      arr.forEach(function (m) {
        var nm = normalizeMsg(m);
        var key = nm.id || (nm.ts + '|' + nm.text.slice(0, 40) + '|' + nm.aid);
        if (!seen[key]) { seen[key] = 1; out.push(nm); fresh++; }
      });
      if (mode === 'single' || arr.length === 0 || fresh === 0) break;
      if (limit && arr.length < limit) break;
      if (mode === 'offset') offset += arr.length; else page++;
    }
    out.sort(function (a, b) { return a.ts - b.ts; });
    return out;
  }

  /* ------------------------------------------------------------------ clasificación cliente / agente */
  function countAuthors(chats, acc) {
    acc = acc || {};
    chats.forEach(function (c) {
      var seen = {};
      (c.msgs || []).forEach(function (m) { if (m.aid && !seen[m.aid]) { seen[m.aid] = 1; acc[m.aid] = (acc[m.aid] || 0) + 1; } });
    });
    return acc;
  }
  function buildClassifier(authorChats, nChats, staffNames) {
    var staff = {};
    (staffNames || []).forEach(function (n) { if (n) staff[n.trim().toLowerCase()] = 1; });
    var minRecur = nChats >= 10 ? 3 : 2;
    return function (m) {
      if (m.dir) return m.dir;
      var nm = (m.aname || '').trim().toLowerCase();
      if (nm && staff[nm]) return 'agente';
      if (/salesbot|\bbot\b|sistema|system|automat/i.test(nm)) return 'agente';
      if (m.aid && authorChats[m.aid] >= minRecur && nChats > 1) return 'agente';
      return 'cliente';
    };
  }
  function chatStats(c, classify) {
    var st = { cliText: 0, cli: 0, agt: 0, imgs: 0, first: 0, last: 0 };
    (c.msgs || []).forEach(function (m) {
      var who = classify(m);
      if (who === 'cliente') { st.cli++; if (m.text && m.text.trim() && !m.img && /text|^$|otro/.test(m.type || 'text')) st.cliText++; }
      else st.agt++;
      if (m.img) st.imgs++;
      if (m.ts) { if (!st.first || m.ts < st.first) st.first = m.ts; if (m.ts > st.last) st.last = m.ts; }
    });
    return st;
  }
  function passesFinal(st, cfg) {
    if (st.cliText < cfg.minText || st.cliText > cfg.maxText) return false;
    var f1 = dateInputToTs(cfg.firstFrom), f2 = dateInputToTs(cfg.firstTo, true);
    var l1 = dateInputToTs(cfg.lastFrom), l2 = dateInputToTs(cfg.lastTo, true);
    if (f1 && st.first < f1) return false;
    if (f2 && st.first > f2) return false;
    if (l1 && st.last < l1) return false;
    if (l2 && st.last > l2) return false;
    return true;
  }

  /* ------------------------------------------------------------------ fase 1: escaneo de eventos de chat */
  async function loadRefs() {
    if (!S.job.refs) {
      log('Leyendo cuenta, usuarios y embudos…');
      var acc = await api('/api/v4/account?with=amojo_id');
      var users = [], pg = 1, ur;
      do { ur = await api('/api/v4/users?limit=250&page=' + pg); (ur && ur._embedded && ur._embedded.users || []).forEach(function (u) { users.push({ id: u.id, name: u.name }); }); pg++; } while (ur && ur._links && ur._links.next && pg < 10);
      var pipes = await api('/api/v4/leads/pipelines');
      var statuses = {};
      (pipes && pipes._embedded && pipes._embedded.pipelines || []).forEach(function (p) {
        (p._embedded && p._embedded.statuses || []).forEach(function (s) { statuses[s.id] = p.name + ' › ' + s.name; });
      });
      S.job.refs = { amojoId: acc && acc.amojo_id, account: acc && acc.name, users: users, statuses: statuses };
      await saveJob();
    }
    S.amojoId = S.job.refs.amojoId;
  }

  // Semanas fijas (lunes 00:00 hora local) para que el caché sirva entre sesiones
  function weekStart(ts) { var d = new Date(ts * 1000); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return Math.floor(d.getTime() / 1000); }
  function nextWeek(ws) { return weekStart(ws + 7 * DAY + 4 * 3600); }
  function addEvents(groups, evs, from, to) {
    evs.forEach(function (e) { // e = [ts, entrante 1/0, entity_type, entity_id, origen, talk_id]
      var t = e[0]; if (t < from || t > to) return;
      var o = originLabel(e[4]), key = (e[2] || 'x') + ':' + e[3] + ':' + o;
      var g = groups[key] || (groups[key] = { key: key, et: e[2], eid: e[3], origin: o, originRaw: e[4] || '', first: 0, last: 0, inc: 0, out: 0, talks: [] });
      if (!g.first || t < g.first) g.first = t;
      if (t > g.last) g.last = t;
      if (e[1]) g.inc++; else g.out++;
      if (e[5] && g.talks.indexOf(e[5]) < 0) g.talks.push(e[5]);
    });
  }
  async function phaseScan() {
    var cfg = S.job.cfg, sc = S.job.scan;
    var from = dateInputToTs(cfg.scanFrom) || (nowS() - 180 * DAY);
    var to = dateInputToTs(cfg.scanTo, true) || nowS();
    var cover = (await kvGet('evcover')) || {};
    if (!sc.win) { sc.win = weekStart(from); sc.page = 1; sc.events = 0; sc.reused = 0; await kvSet('evbuf', []); }
    while (sc.win <= to) {
      checkStop();
      var winEnd = nextWeek(sc.win) - 1;
      if (cover[sc.win]) {                      // semana ya descargada en una sesión anterior
        var cached = (await kvGet('ev:' + sc.win)) || [];
        sc.events += cached.length; sc.reused++;
        sc.win = nextWeek(sc.win); sc.page = 1;
        S.status = 'Escaneando: ' + fmtDate(Math.min(sc.win, to)).slice(0, 10) + ' · ' + sc.events + ' eventos · ' + sc.reused + ' semanas reutilizadas';
        renderStatus(); await saveJob(); continue;
      }
      var qEnd = Math.min(winEnd, nowS());
      var r = await api('/api/v4/events?limit=100&page=' + sc.page +
        '&filter[type]=incoming_chat_message,outgoing_chat_message' +
        '&filter[created_at][from]=' + sc.win + '&filter[created_at][to]=' + qEnd);
      var evs = (r && r._embedded && r._embedded.events) || [];
      var buf = (await kvGet('evbuf')) || [];
      evs.forEach(function (ev) {
        var talk = deepFind(ev.value_after || ev, ['talk_id']);
        var orig = deepFind(ev.value_after || ev, ['origin', 'source']);
        buf.push([ev.created_at, /incoming/.test(ev.type) ? 1 : 0, ev.entity_type, ev.entity_id, orig || '', talk || null]);
      });
      sc.events += evs.length;
      if (r && r._links && r._links.next && evs.length) { sc.page++; await kvSet('evbuf', buf); }
      else {
        await kvSet('ev:' + sc.win, buf);
        if (winEnd < nowS() - 3600) { cover[sc.win] = 1; await kvSet('evcover', cover); } // semana cerrada: queda en caché
        await kvSet('evbuf', []);
        sc.win = nextWeek(sc.win); sc.page = 1;
      }
      S.status = 'Escaneando: ' + fmtDate(Math.min(sc.win, to)).slice(0, 10) + ' · ' + sc.events + ' eventos' + (sc.reused ? ' · ' + sc.reused + ' semanas reutilizadas' : '');
      renderStatus();
      await saveJob();
    }
    var groups = {};
    for (var w = weekStart(from); w <= to; w = nextWeek(w)) addEvents(groups, (await kvGet('ev:' + w)) || [], from, to);
    await kvSet('groups', groups);
    S.job.phase = 'select';
    await saveJob();
    log('Escaneo completo: ' + sc.events + ' eventos, ' + Object.keys(groups).length + ' conversaciones' + (sc.reused ? ' (' + sc.reused + ' semanas tomadas de sesiones anteriores)' : '') + '.');
  }

  /* ------------------------------------------------------------------ fase 2: selección (origen + prefiltros) */
  function prefilter(groups, cfg, origins) {
    var f1 = dateInputToTs(cfg.firstFrom), l1 = dateInputToTs(cfg.lastFrom), l2 = dateInputToTs(cfg.lastTo, true);
    return Object.keys(groups).map(function (k) { return groups[k]; }).filter(function (g) {
      if (origins.indexOf(g.origin) < 0) return false;
      if (g.inc < cfg.minText) return false;          // el cliente no escribió lo suficiente ni contando todo
      if (f1 && g.first < f1) return false;            // ya había conversado antes del rango de primera interacción
      if (l1 && g.last < l1) return false;
      if (l2 && g.last > l2) return false;
      if (cfg.excludeExported && S.exported['g:' + g.key]) return false;
      return true;
    }).sort(function (a, b) { return b.last - a.last; });
  }

  /* ------------------------------------------------------------------ fase 3: descarga */
  async function phaseDownload() {
    var job = S.job, cfg = job.cfg;
    if (!S.template) {
      S.view = 'capture'; render();
      log('Falta la plantilla de mensajes: abre cualquier chat en Kommo.');
      await new Promise(function (res, rej) { S.waitingTemplate = { res: res, rej: rej }; });
      S.view = 'run'; render();
    }
    var staffNames = job.refs.users.map(function (u) { return u.name; });
    if (job.tplUrl !== S.template.url) {
      if (job.tplUrl || job.processed) log('Plantilla de mensajes nueva: se reinicia la cola para leer los chats con ella.');
      job.cursor = 0; job.ok = 0; job.processed = 0; job.nextPause = 0; job.inJob = {}; job.ac = {}; job.nChats = 0;
      job.tplUrl = S.template.url; await saveJob();
    }
    job.ac = job.ac || {}; job.nChats = job.nChats || 0;
    while (job.cursor < job.queue.length && job.ok < cfg.maxConv) {
      checkStop();
      var g = job.queue[job.cursor];
      S.status = 'Conversación ' + (job.cursor + 1) + ' de ' + job.queue.length + ' · válidas ' + job.ok + '/' + cfg.maxConv;
      renderStatus();
      var talks = g.talks.slice(-3).reverse(), chatIds = {}, info = null;
      var tmap = (await kvGet('talkmap')) || {};
      for (var i = 0; i < talks.length; i++) {
        var t = tmap[talks[i]];
        if (!t) {
          t = await api('/api/v4/talks/' + talks[i], true);
          if (t && t.__forbidden) { t = null; job.forbidden = (job.forbidden || 0) + 1; log('  Kommo no permite leer el talk ' + talks[i] + ' (403); se omite.'); }
          if (t && t.chat_id) { tmap[talks[i]] = { chat_id: t.chat_id, contact_id: t.contact_id, entity_id: t.entity_id, entity_type: t.entity_type }; await kvSet('talkmap', tmap); }
        }
        if (t && t.chat_id) { chatIds[t.chat_id] = 1; if (!info) info = t; }
      }
      var ids = Object.keys(chatIds);
      if (!ids.length) log('Sin chat asociado: ' + g.key);
      for (var j = 0; j < ids.length; j++) {
        var cid = ids[j];
        if (cfg.excludeExported && S.exported[cid] && S.exported[cid].job !== job.id) continue;
        job.inJob = job.inJob || {};
        if (job.inJob[cid]) continue;
        var existing = await chatGet(cid), reused = false, msgs;
        if (existing && existing.tplUrl === S.template.url && existing.fetchedAt >= g.last + 60) { msgs = existing.msgs; reused = true; } // sin mensajes nuevos desde la última descarga
        else {
          msgs = await fetchChatMessages(cid);
          if (existing) { var old = {}; existing.msgs.forEach(function (m) { if (m.id && m.file) old[m.id] = m.file; }); msgs.forEach(function (m) { if (old[m.id]) m.file = old[m.id]; }); }
        }
        var chat = {
          chat_id: cid, group: g.key, origin: g.origin, originRaw: g.originRaw,
          contact_id: info && info.contact_id, entity_id: info && info.entity_id, entity_type: info && info.entity_type,
          lead_id: g.et === 'lead' ? g.eid : (info && info.entity_type === 'lead' ? info.entity_id : null),
          msgs: msgs, fetchedAt: reused ? existing.fetchedAt : nowS(), tplUrl: S.template.url
        };
        job.inJob[cid] = 1;
        countAuthors([chat], job.ac); job.nChats++;
        var st = chatStats(chat, buildClassifier(job.ac, job.nChats, staffNames));
        chat.provisional = passesFinal(st, cfg);
        if (chat.provisional) {
          job.ok++;
          if (cfg.images) await downloadImages(chat);
        }
        await chatSet(cid, chat);
        log((reused ? '♻ ' : '') + (chat.provisional ? '✔ ' : '· ') + g.origin + ' · ' + msgs.length + ' msgs · cliente(texto) ' + st.cliText + (chat.provisional ? '' : ' → no cumple'));
        if (reused) S.lastWasReuse = true; else job.processed++;
      }
      job.cursor++;
      await saveJob();
      if (S.lastWasReuse) { S.lastWasReuse = false; continue; }
      if (job.processed && job.processed >= (job.nextPause || cfg.batchSize)) {
        job.nextPause = job.processed + cfg.batchSize; await saveJob();
        log('Pausa de lote (' + cfg.pauseMin + ' min) para no saturar Kommo.');
        await waitWithCountdown(Math.round(cfg.pauseMin * 60), 'Pausa de lote:');
        continue;
      }
      await waitWithCountdown(Math.round(rnd(cfg.delayMin, cfg.delayMax)), 'Siguiente en');
    }
    job.phase = 'done';
    await saveJob();
    log('Descarga terminada: ' + job.ok + ' conversaciones válidas.');
  }

  async function downloadImages(chat) {
    var n = 0;
    for (var i = 0; i < chat.msgs.length; i++) {
      var m = chat.msgs[i];
      if (!m.img || !m.media || m.file) continue;
      checkStop();
      var key = chat.chat_id + '_' + (m.id || i);
      try {
        await sleep(rnd(700, 1300));
        var r = await nativeFetch(m.media, { credentials: 'omit' }).catch(function () { return null; });
        if (!r || !r.ok) r = await nativeFetch(m.media, { credentials: 'include' }).catch(function () { return null; });
        if (r && r.ok) {
          var b = await r.blob();
          var ext = (b.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '').slice(0, 4) || 'jpg';
          m.file = 'imagenes/' + chat.chat_id.replace(/-/g, '').slice(-10) + '_' + (m.id || i).toString().replace(/[^\w-]/g, '').slice(-24) + '.' + ext;
          await imgSet(key, { name: m.file, blob: b, chat: chat.chat_id });
          n++;
        } else m.fileErr = 'no se pudo descargar';
      } catch (e) { m.fileErr = 'no se pudo descargar'; }
    }
    if (n) log('  ' + n + ' imágenes guardadas');
  }

  /* ------------------------------------------------------------------ enriquecimiento (contacto, teléfono, lead) */
  async function enrich(chats) {
    var cache = (await kvGet('crmcache')) || { contacts: {}, leads: {} };
    var needC = [], needL = [];
    chats.forEach(function (c) {
      if (c.contact_id && !cache.contacts[c.contact_id] && needC.indexOf(c.contact_id) < 0) needC.push(c.contact_id);
    });
    for (var i = 0; i < needC.length; i += 50) {
      S.status = 'Leyendo contactos ' + i + '/' + needC.length; renderStatus();
      var q = '/api/v4/contacts?with=leads&limit=50&' + needC.slice(i, i + 50).map(function (id) { return 'filter[id][]=' + id; }).join('&');
      var r = await api(q);
      (r && r._embedded && r._embedded.contacts || []).forEach(function (ct) {
        var phone = '';
        (ct.custom_fields_values || []).forEach(function (f) { if (f.field_code === 'PHONE' && f.values && f.values[0]) phone = f.values.map(function (v) { return v.value; }).join(' / '); });
        var leads = (ct._embedded && ct._embedded.leads || []).map(function (l) { return l.id; });
        cache.contacts[ct.id] = { name: ct.name, phone: phone, leads: leads };
      });
      await kvSet('crmcache', cache);
    }
    chats.forEach(function (c) {
      if (!c.lead_id && c.contact_id && cache.contacts[c.contact_id]) { var ls = cache.contacts[c.contact_id].leads; c.lead_id = ls[ls.length - 1] || null; }
      if (c.lead_id && !cache.leads[c.lead_id] && needL.indexOf(c.lead_id) < 0) needL.push(c.lead_id);
    });
    for (var k = 0; k < needL.length; k += 50) {
      S.status = 'Leyendo leads ' + k + '/' + needL.length; renderStatus();
      var q2 = '/api/v4/leads?limit=50&' + needL.slice(k, k + 50).map(function (id) { return 'filter[id][]=' + id; }).join('&');
      var r2 = await api(q2);
      (r2 && r2._embedded && r2._embedded.leads || []).forEach(function (l) {
        cache.leads[l.id] = { name: l.name, price: l.price, status_id: l.status_id, user: l.responsible_user_id };
      });
      await kvSet('crmcache', cache);
    }
    return cache;
  }

  /* ------------------------------------------------------------------ ZIP + XLSX (sin librerías) */
  var CRC_T = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  async function deflateRaw(u8) {
    if (typeof CompressionStream === 'undefined') return null;
    try { var s = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); } catch (e) { return null; }
  }
  async function makeZip(files, mime) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0;
    var d = new Date(), dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var name = enc.encode(f.name);
      var data = typeof f.data === 'string' ? enc.encode(f.data) : (f.data instanceof Blob ? new Uint8Array(await f.data.arrayBuffer()) : f.data);
      var crc = crc32(data);
      var comp = f.store ? null : await deflateRaw(data);
      var method = comp ? 8 : 0, body = comp || data;
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
      lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, body.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, body);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true);
      ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true); ch.setUint32(20, body.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + body.length;
    }
    var csize = central.reduce(function (a, b) { return a + b.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: mime || 'application/zip' });
  }
  function xmlText(s) {
    s = String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
    if (s.length > 32000) s = s.slice(0, 32000) + ' …[recortado]';
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function sheetXml(sheet) {
    var cols = sheet.cols, rows = sheet.rows;
    var x = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'];
    x.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');
    x.push('<cols>' + cols.map(function (c, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (c.w || 14) + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>');
    x.push('<row r="1">' + cols.map(function (c, i) { return '<c r="' + colName(i) + '1" t="inlineStr" s="1"><is><t>' + xmlText(c.h) + '</t></is></c>'; }).join('') + '</row>');
    rows.forEach(function (row, ri) {
      var r = ri + 2, cells = '';
      row.forEach(function (v, ci) {
        if (v === null || v === undefined || v === '') return;
        var ref = colName(ci) + r;
        if (typeof v === 'number' && isFinite(v)) cells += '<c r="' + ref + '"><v>' + v + '</v></c>';
        else cells += '<c r="' + ref + '" t="inlineStr"' + (cols[ci].wrap ? ' s="2"' : '') + '><is><t xml:space="preserve">' + xmlText(v) + '</t></is></c>';
      });
      x.push('<row r="' + r + '">' + cells + '</row>');
    });
    x.push('</sheetData>');
    if (rows.length) x.push('<autoFilter ref="A1:' + colName(cols.length - 1) + (rows.length + 1) + '"/>');
    x.push('</worksheet>');
    return x.join('');
  }
  async function buildXlsx(sheets) {
    var files = [];
    files.push({ name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>' });
    files.push({ name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' });
    files.push({ name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map(function (s, i) { return '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets>' + '<definedNames>' + sheets.map(function (s, i) { return s.rows.length ? '<definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">\'' + esc(s.name) + '\'!$A$1:$' + colName(s.cols.length - 1) + '$' + (s.rows.length + 1) + '</definedName>' : ''; }).join('') + '</definedNames></workbook>' });
    files.push({ name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' });
    files.push({ name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F4E79"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' });
    sheets.forEach(function (s, i) { files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(s) }); });
    return makeZip(files, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }
  function downloadBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
  }

  /* ------------------------------------------------------------------ exportación */
  async function doExport() {
    var job = S.job, cfg = job.cfg;
    S.running = true; S.stopReq = false; render();
    try {
      var inJob = job.inJob || {};
      var chats = (await allOf('chats')).filter(function (c) { return inJob[c.chat_id]; });
      if (!chats.length) { alert('Aún no hay conversaciones descargadas.'); return; }
      var staffNames = job.refs.users.map(function (u) { return u.name; });
      var classify = buildClassifier(countAuthors(chats), chats.length, staffNames);
      var keep = [];
      chats.forEach(function (c) {
        if (cfg.excludeExported && S.exported[c.chat_id] && S.exported[c.chat_id].job !== job.id) return;
        var st = chatStats(c, classify);
        if (passesFinal(st, cfg)) { c.st = st; keep.push(c); }
      });
      if (!keep.length) { alert('Ninguna conversación descargada cumple los filtros.'); return; }
      log('Exportando ' + keep.length + ' conversaciones…');
      var cache = await enrich(keep);
      var users = {}; job.refs.users.forEach(function (u) { users[u.id] = u.name; });
      var base = 'https://' + location.host;
      keep.sort(function (a, b) { return b.st.last - a.st.last; });
      var conv = [], msgs = [];
      keep.forEach(function (c, i) {
        var ct = cache.contacts[c.contact_id] || {}, ld = cache.leads[c.lead_id] || {};
        var lines = c.msgs.map(function (m) {
          var who = classify(m) === 'cliente' ? 'CLIENTE' : ('AGENTE' + (m.aname ? ' (' + m.aname + ')' : ''));
          var body = m.text || (m.img ? '[imagen' + (m.file ? ': ' + m.file : '') + ']' : '[' + (m.type || 'adjunto') + ']');
          return '[' + fmtDate(m.ts) + '] ' + who + ': ' + body;
        });
        conv.push([i + 1, c.origin, ct.name || '', ct.phone || '', c.lead_id || '', ld.name || '', job.refs.statuses[ld.status_id] || '', users[ld.user] || '', ld.price != null ? ld.price : '',
          fmtDate(c.st.first), fmtDate(c.st.last), c.st.cliText, c.st.cli, c.st.agt, c.st.imgs, c.msgs.length,
          c.lead_id ? base + '/leads/detail/' + c.lead_id : (c.contact_id ? base + '/contacts/detail/' + c.contact_id : ''), c.chat_id, c.originRaw, lines.join('\n')]);
        c.msgs.forEach(function (m, k) {
          msgs.push([i + 1, c.chat_id, c.origin, ct.name || '', fmtDate(m.ts), classify(m) === 'cliente' ? 'Cliente' : 'Agente', m.aname, m.type, m.text, m.file || m.fileErr || '', m.media || '']);
        });
      });
      var resumen = [
        ['Generado', fmtDate(nowS())], ['Cuenta Kommo', job.refs.account || location.host], ['Herramienta', 'Exportador TECNOSMART v' + VERSION],
        ['Conversaciones exportadas', keep.length], ['Mensajes', msgs.length],
        ['Orígenes', job.origins.join(', ')], ['Mensajes de texto del cliente', cfg.minText + ' a ' + cfg.maxText],
        ['Primera interacción', (cfg.firstFrom || '—') + ' a ' + (cfg.firstTo || '—')], ['Última interacción', (cfg.lastFrom || '—') + ' a ' + (cfg.lastTo || '—')],
        ['Actividad escaneada', cfg.scanFrom + ' a ' + (cfg.scanTo || 'hoy')], ['Excluye descargadas antes', cfg.excludeExported ? 'Sí' : 'No']
      ];
      var stamp = fmtDate(nowS()).replace(/[-: ]/g, '').slice(0, 12);
      var xlsx = await buildXlsx([
        { name: 'Conversaciones', cols: [{ h: 'N°', w: 6 }, { h: 'Origen', w: 11 }, { h: 'Contacto', w: 24 }, { h: 'Teléfono', w: 16 }, { h: 'Lead ID', w: 11 }, { h: 'Lead', w: 22 }, { h: 'Etapa', w: 26 }, { h: 'Responsable', w: 18 }, { h: 'Valor', w: 9 }, { h: 'Primera interacción', w: 17 }, { h: 'Última interacción', w: 17 }, { h: 'Msgs texto cliente', w: 10 }, { h: 'Msgs cliente (todos)', w: 10 }, { h: 'Msgs agente', w: 10 }, { h: 'Imágenes', w: 9 }, { h: 'Total msgs', w: 9 }, { h: 'Enlace Kommo', w: 30 }, { h: 'Chat ID', w: 20 }, { h: 'Origen (técnico)', w: 14 }, { h: 'Conversación completa', w: 90, wrap: true }], rows: conv },
        { name: 'Mensajes', cols: [{ h: 'N° conv', w: 8 }, { h: 'Chat ID', w: 20 }, { h: 'Origen', w: 11 }, { h: 'Contacto', w: 24 }, { h: 'Fecha', w: 17 }, { h: 'Remitente', w: 10 }, { h: 'Nombre remitente', w: 20 }, { h: 'Tipo', w: 9 }, { h: 'Texto', w: 70, wrap: true }, { h: 'Archivo imagen', w: 30 }, { h: 'URL media', w: 30 }], rows: msgs },
        { name: 'Resumen', cols: [{ h: 'Dato', w: 30 }, { h: 'Valor', w: 60 }], rows: resumen }
      ]);
      downloadBlob(xlsx, 'kommo_conversaciones_' + stamp + '.xlsx');
      log('✔ XLSX generado (' + Math.round(xlsx.size / 1024) + ' KB).');
      if (cfg.images) {
        var keepIds = {}; keep.forEach(function (c) { keepIds[c.chat_id] = 1; });
        var imgs = (await allOf('imgs')).filter(function (im) { return keepIds[im.chat]; });
        if (imgs.length) {
          S.status = 'Comprimiendo ' + imgs.length + ' imágenes…'; renderStatus();
          await sleep(1500);
          var zip = await makeZip(imgs.map(function (im) { return { name: im.name, data: im.blob, store: true }; }));
          downloadBlob(zip, 'kommo_conversaciones_' + stamp + '_imagenes.zip');
          log('✔ ZIP de imágenes (' + imgs.length + ' archivos, ' + Math.round(zip.size / 1048576) + ' MB).');
        }
      }
      var when = new Date().toISOString();
      keep.forEach(function (c) { S.exported[c.chat_id] = { job: job.id, at: when }; S.exported['g:' + c.group] = { job: job.id, at: when }; });
      await kvSet('exported', S.exported);
      S.status = 'Exportadas ' + keep.length + ' conversaciones.';
    } catch (e) { log('✖ ' + e.message); alert(e.message); }
    finally { S.running = false; render(); }
  }

  /* ------------------------------------------------------------------ orquestación */
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !S.wake) { S.wake = await navigator.wakeLock.request('screen'); S.wake.addEventListener('release', function () { S.wake = null; }); } } catch (e) {}
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && S.running) keepAwake(); });

  async function run() {
    if (S.running) return;
    S.running = true; S.stopReq = false; S.view = 'run'; render();
    await keepAwake();
    try {
      await loadRefs();
      if (S.job.phase === 'scan') await phaseScan();
      if (S.job.phase === 'select') { S.running = false; S.view = 'select'; render(); return; }
      if (S.job.phase === 'download') await phaseDownload();
      if (S.job.phase === 'done') { S.status = 'Listo. Toca «Exportar XLSX».'; }
    } catch (e) {
      if (e.stop) log('⏸ Pausado. Puedes continuar cuando quieras (incluso después de cerrar Chrome).');
      else if (e.template) { log('⚠ ' + e.message); S.template = null; await kvDel('template'); }
      else { log('✖ ' + e.message); }
    } finally {
      S.running = false; S.countdown = '';
      if (S.wake) { try { S.wake.release(); } catch (e) {} S.wake = null; }
      if (S.view === 'run') S.view = 'home';
      render();
    }
  }

  async function startNew(cfg) {
    await kvDel('groups'); // el caché de eventos, chats e imágenes se conserva para reutilizarlo
    S.job = { id: 'J' + Date.now(), created: nowS(), cfg: cfg, phase: 'scan', scan: {}, queue: [], cursor: 0, ok: 0, processed: 0, origins: [] };
    await kvSet('cfg', cfg);
    await saveJob();
    log('Nueva sesión creada.');
    run();
  }

  /* ------------------------------------------------------------------ interfaz */
  var root, shadow;
  function css() {
    return ':host{all:initial}*{box-sizing:border-box;font-family:system-ui,-apple-system,Roboto,sans-serif}' +
      '.p{position:fixed;left:0;right:0;bottom:0;max-height:88vh;overflow:auto;background:#fff;color:#1a1a1a;z-index:2147483647;border-radius:16px 16px 0 0;box-shadow:0 -6px 30px rgba(0,0,0,.35);padding:14px 16px 20px;font-size:15px;line-height:1.4}' +
      '@media(min-width:700px){.p{left:auto;right:16px;bottom:16px;width:420px;border-radius:16px}}' +
      '.hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}.hd b{font-size:16px;color:#1F4E79}' +
      '.x{background:none;border:0;font-size:22px;padding:4px 8px;color:#666}' +
      'button.b{display:block;width:100%;padding:13px;margin:8px 0;border:0;border-radius:10px;background:#1F4E79;color:#fff;font-size:15px;font-weight:600}' +
      'button.s{background:#e8eef5;color:#1F4E79}button.w{background:#b3261e}button:disabled{opacity:.5}' +
      'label{display:block;margin:8px 0 2px;font-size:13px;color:#444}input[type=number],input[type=date]{width:100%;padding:9px;border:1px solid #bbb;border-radius:8px;font-size:15px;background:#fff;color:#111}' +
      '.row{display:flex;gap:8px}.row>div{flex:1}.ck{display:flex;align-items:center;gap:8px;margin:8px 0;font-size:14px}.ck input{width:20px;height:20px}' +
      '.st{background:#f3f6fa;border-radius:10px;padding:10px;margin:8px 0;font-size:14px}.cd{color:#b35c00;font-weight:600}' +
      '.lg{background:#111;color:#cfe;font:12px/1.35 monospace;padding:8px;border-radius:8px;max-height:150px;overflow:auto;white-space:pre-wrap;margin-top:8px}' +
      '.big{background:#fff4d6;border:2px solid #e0a100;border-radius:12px;padding:12px;margin:6px 0 10px}.big label{font-size:16px;font-weight:700;color:#7a4b00;margin:0 0 6px}.big input{font-size:22px!important;font-weight:700;padding:10px!important;border:2px solid #e0a100!important}' +
      'h4{margin:12px 0 4px;font-size:14px;color:#1F4E79}.hint{font-size:12px;color:#666}.org{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #eee}';
  }
  function mount() {
    root = document.createElement('div'); root.id = 'tskx-root';
    shadow = root.attachShadow({ mode: 'open' });
    document.body.appendChild(root);
  }
  function h(html) { shadow.innerHTML = '<style>' + css() + '</style><div class="p">' + html + '</div>'; }
  function q(sel) { return shadow.querySelector(sel); }
  function on(sel, fn) { var el = q(sel); if (el) el.addEventListener('click', fn); }
  function statusHtml() {
    return '<div class="st" id="st">' + esc(S.status || '—') + (S.countdown ? '<div class="cd">' + esc(S.countdown) + '</div>' : '') + '<div class="hint" id="beat"></div></div>';
  }
  function renderStatus() { S.lastBeat = Date.now(); var el = q('#st'); if (el) el.outerHTML = statusHtml(); }
  function renderLog() { var el = q('#lg'); if (el) { el.textContent = S.logs.slice(-60).join('\n'); el.scrollTop = 1e9; } }
  function header(t) { return '<div class="hd"><b>' + esc(t) + '</b><button class="x" id="min">▾</button></div>'; }

  function render() {
    if (!shadow) return;
    if (S.waitingTemplate && (S.view === 'home' || S.view === 'run')) S.view = 'capture';
    var v = S.view, job = S.job;
    if (v === 'hidden') { h('<button class="b" id="show" style="position:fixed;right:12px;bottom:12px;width:auto;padding:10px 14px;border-radius:24px">TSK Kommo</button>'); q('.p').style.cssText = 'background:none;box-shadow:none;padding:0;left:auto;width:auto'; on('#show', function () { S.view = 'home'; render(); }); return; }
    if (v === 'capture') {
      h(header('Paso necesario: abrir un chat') +
        '<p>Para leer los mensajes uso la misma conexión que usa Kommo. <b>Toca cualquier conversación de la lista de chats</b> (en esta misma pestaña). En cuanto se cargue, la herramienta continúa sola.</p>' +
        '<p class="hint">Si después de 1 minuto no avanza, abre la <b>tarjeta de un lead</b> que tenga chat (Leads › cualquier lead) y desplázate por su historial.</p>' +
        '<p class="hint">Si no estás en la sección Chats, ve a <b>' + esc(location.host) + '/chats/</b> desde el menú de Kommo, sin recargar la página.</p>' +
        '<div class="st" id="capwait">Esperando que abras un chat…</div>' +
        '<button class="b s" id="hide">Ocultar panel para tocar el chat</button><button class="b s" id="diag2">Diagnóstico (si no avanza)</button><button class="b w" id="cancel">Cancelar</button>' + '<div class="lg" id="lg"></div>');
      on('#diag2', diagnose);
      var t0 = Date.now(), iv = setInterval(function () {
        var el = q('#capwait'); if (!el || S.view !== 'capture') return clearInterval(iv);
        var sec = Math.round((Date.now() - t0) / 1000);
        S.lastBeat = Date.now();
        if (sec % 9 < 3) { probeResources(); autoProbe(); }
        if (sec > 60) el.innerHTML = '⚠ Ya pasaron ' + sec + ' s. Abre otro chat distinto, deslízate hacia arriba dentro del chat para cargar mensajes antiguos o recarga la página y vuelve a tocar KX. Si sigue igual, toca «Diagnóstico» y envíame el archivo.';
      }, 3000);
      on('#hide', function () { S.view = 'hidden'; render(); });
      on('#cancel', function () { var w = S.waitingTemplate; S.waitingTemplate = null; S.view = 'home'; if (w) { var e = new Error('STOP'); e.stop = true; w.rej(e); } else render(); });
      renderLog(); return;
    }
    if (v === 'config') return renderConfig();
    if (v === 'select') return renderSelect();
    // home / run
    var phaseTxt = !job ? 'Sin sesión' : ({ scan: 'Escaneando actividad', select: 'Elegir orígenes', download: 'Descargando', done: 'Descarga completa' })[job.phase];
    var prog = job && job.phase !== 'scan' && job.queue.length ? (' · procesadas ' + job.cursor + '/' + job.queue.length + ' · válidas ' + job.ok + '/' + job.cfg.maxConv) : '';
    var html = header('Exportador Kommo · TECNOSMART') +
      '<div class="hint">Sesión: ' + esc(phaseTxt) + esc(prog) + ' · Plantilla de mensajes: ' + (S.template ? '✔' : 'pendiente') + ' · Ya descargadas antes: ' + Object.keys(S.exported).filter(function (k) { return k.indexOf('g:') !== 0; }).length + '</div>' +
      statusHtml();
    if (S.running) {
      html += '<button class="b w" id="stop">Pausar</button><p class="hint">Mantén esta pestaña abierta y la pantalla encendida. Si se interrumpe, vuelve a abrir Kommo, ejecuta el marcador y toca «Continuar sesión».</p>';
    } else {
      if (job && job.phase !== 'done') html += '<button class="b" id="cont">Continuar sesión</button>';
      if (job && job.phase === 'select') html += '<button class="b s" id="sel">Elegir orígenes</button>';
      if (job && (job.phase === 'download' || job.phase === 'done') && job.ok > 0) html += '<button class="b" id="exp">Exportar XLSX' + (job.cfg.images ? ' + imágenes' : '') + '</button>';
      html += '<button class="b s" id="new">Nueva descarga…</button>' +
        '<button class="b s" id="cap">' + (S.template ? 'Renovar' : 'Capturar') + ' plantilla de mensajes</button>' +
        '<button class="b s" id="diag">Diagnóstico (para soporte)</button>' +
        '<button class="b s" id="reg">Respaldar registro de descargadas</button>' +
        '<button class="b s" id="imp">Importar registro de descargadas</button>' +
        '<button class="b s" id="clr">Borrar caché (liberar espacio)</button>';
    }
    html += '<div class="lg" id="lg"></div><div class="hint">v' + VERSION + ' · los datos no salen de este teléfono</div>';
    h(html);
    on('#min', function () { S.view = 'hidden'; render(); });
    on('#stop', function () { S.stopReq = true; log('Pausando al terminar el paso actual…'); });
    on('#cont', run);
    on('#sel', function () { S.view = 'select'; render(); });
    on('#exp', doExport);
    on('#new', function () { if (S.job && S.job.phase !== 'done' && !confirm('Hay una sesión sin terminar. ¿Descartarla y empezar otra? (El registro de descargadas se conserva.)')) return; S.view = 'config'; render(); });
    on('#cap', function () { S.view = 'capture'; render(); });
    on('#diag', diagnose);
    on('#reg', function () { downloadBlob(new Blob([JSON.stringify(S.exported)], { type: 'application/json' }), 'kommo_registro_descargadas.json'); });
    on('#imp', importRegistry);
    on('#clr', async function () {
      if (S.job && S.job.phase !== 'done' && !confirm('Hay una sesión sin terminar; también se descartará. ¿Continuar?')) return;
      if (!confirm('Se borran los eventos, chats e imágenes guardados en este teléfono. El registro de conversaciones ya exportadas se conserva. ¿Borrar?')) return;
      await clearStore('chats'); await clearStore('imgs');
      var keys = await idb('kv', 'readonly', function (st) { return st.getAllKeys(); });
      for (var i = 0; i < keys.length; i++) if (/^(ev:|evcover|evbuf|groups|talkmap|crmcache|job)/.test(keys[i])) await kvDel(keys[i]);
      S.job = null; log('Caché borrado.'); render();
    });
    renderLog();
  }

  function renderConfig() {
    var c = Object.assign({}, DEFAULT_CFG, S.cfg || {});
    h(header('Nueva descarga') +
      '<div class="big"><label for="maxConv">¿Cuántas conversaciones descargar?</label><input type="number" id="maxConv" min="1" value="' + c.maxConv + '"><div class="hint">Se detiene al juntar esta cantidad de conversaciones que cumplan todos los filtros.</div></div>' +
      '<h4>Mensajes de texto del cliente</h4><div class="row"><div><label>Mínimo</label><input type="number" id="minText" min="0" value="' + c.minText + '"></div><div><label>Máximo</label><input type="number" id="maxText" min="0" value="' + c.maxText + '"></div></div>' +
      '<h4>Primera interacción (opcional)</h4><div class="row"><div><label>Desde</label><input type="date" id="firstFrom" value="' + c.firstFrom + '"></div><div><label>Hasta</label><input type="date" id="firstTo" value="' + c.firstTo + '"></div></div>' +
      '<h4>Última interacción (opcional)</h4><div class="row"><div><label>Desde</label><input type="date" id="lastFrom" value="' + c.lastFrom + '"></div><div><label>Hasta</label><input type="date" id="lastTo" value="' + c.lastTo + '"></div></div>' +
      '<h4>Actividad a revisar</h4><div class="row"><div><label>Buscar chats desde</label><input type="date" id="scanFrom" value="' + c.scanFrom + '"></div><div><label>Hasta (vacío = hoy)</label><input type="date" id="scanTo" value="' + c.scanTo + '"></div></div>' +
      '<div class="hint">Se ajusta solo a tus filtros: 30 días antes de «primera interacción» (para detectar clientes que ya habían escrito antes) o el inicio de «última interacción». Más meses = escaneo más largo.</div>' +
      '<h4>Ritmo (anti-bloqueo)</h4><div class="row"><div><label>Pausa cada (conversaciones)</label><input type="number" id="batchSize" value="' + c.batchSize + '"></div><div><label>Minutos pausa</label><input type="number" id="pauseMin" step="0.5" value="' + c.pauseMin + '"></div></div>' +
      '<div class="row"><div><label>Espera mín. (s)</label><input type="number" id="delayMin" value="' + c.delayMin + '"></div><div><label>Espera máx. (s)</label><input type="number" id="delayMax" value="' + c.delayMax + '"></div></div>' +
      '<label class="ck"><input type="checkbox" id="images"' + (c.images ? ' checked' : '') + '> Descargar imágenes (ZIP aparte)</label>' +
      '<label class="ck"><input type="checkbox" id="excludeExported"' + (c.excludeExported ? ' checked' : '') + '> Excluir conversaciones descargadas en sesiones anteriores</label>' +
      '<div class="hint">Los orígenes (WhatsApp, Instagram, etc.) se eligen después del escaneo, con el conteo de cada uno.</div>' +
      '<button class="b" id="go">Escanear actividad</button><button class="b s" id="back">Volver</button>');
    on('#back', function () { S.view = 'home'; render(); });
    function autoScan() {
      var f = q('#firstFrom').value, l = q('#lastFrom').value, c = [];
      if (f) c.push(dateInputToTs(f) - 30 * DAY);
      if (l) c.push(dateInputToTs(l));
      if (c.length) q('#scanFrom').value = tsToDateInput(Math.min.apply(null, c));
    }
    ['#firstFrom', '#lastFrom'].forEach(function (id) { q(id).addEventListener('change', autoScan); });
    on('#go', function () {
      var cfg = {};
      Object.keys(DEFAULT_CFG).forEach(function (k) {
        var el = q('#' + k); if (!el) return;
        cfg[k] = el.type === 'checkbox' ? el.checked : (el.type === 'number' ? Number(el.value) : el.value);
      });
      if (cfg.maxText < cfg.minText) return alert('El máximo debe ser mayor o igual al mínimo.');
      if (!cfg.scanFrom) return alert('Indica desde cuándo buscar actividad.');
      var sf = dateInputToTs(cfg.scanFrom);
      if ((cfg.firstFrom && dateInputToTs(cfg.firstFrom) < sf) || (cfg.lastFrom && dateInputToTs(cfg.lastFrom) < sf)) {
        if (!confirm('Tus filtros de fecha empiezan antes de «Buscar chats desde». ¿Ajustar el escaneo para cubrirlos?')) return;
        cfg.scanFrom = [cfg.firstFrom, cfg.lastFrom, cfg.scanFrom].filter(Boolean).sort()[0];
      }
      if (cfg.delayMax < cfg.delayMin) cfg.delayMax = cfg.delayMin;
      cfg.batchSize = Math.max(1, cfg.batchSize || 50);
      S.cfg = cfg; startNew(cfg);
    });
  }

  async function renderSelect() {
    var groups = (await kvGet('groups')) || {}, cfg = S.job.cfg;
    var byO = {};
    Object.keys(groups).forEach(function (k) { var g = groups[k]; (byO[g.origin] = byO[g.origin] || { all: 0, raw: {} }).all++; byO[g.origin].raw[g.originRaw || '?'] = 1; });
    var names = Object.keys(byO).sort(function (a, b) { return byO[b].all - byO[a].all; });
    var prev = S.job.origins.length ? S.job.origins : names;
    var html = header('Elige orígenes') + '<div class="hint">Conversaciones con actividad en el periodo escaneado. «Candidatas» = las que pasan los filtros previos.</div>';
    names.forEach(function (n) {
      var cand = prefilter(groups, cfg, [n]).length;
      html += '<div class="org"><label class="ck" style="margin:0"><input type="checkbox" class="o" value="' + esc(n) + '"' + (prev.indexOf(n) >= 0 ? ' checked' : '') + '> <span><b>' + esc(n) + '</b><br><span class="hint">' + esc(Object.keys(byO[n].raw).join(', ')) + '</span></span></label><span>' + byO[n].all + ' · <b>' + cand + '</b></span></div>';
    });
    html += '<div class="st" id="sum"></div><button class="b" id="go">Descargar conversaciones</button><button class="b s" id="back">Volver</button>';
    h(html);
    function sum() {
      var sel = Array.prototype.map.call(shadow.querySelectorAll('.o:checked'), function (x) { return x.value; });
      var n = prefilter(groups, cfg, sel).length;
      var est = Math.min(n, cfg.maxConv);
      var mins = Math.round(est * ((cfg.delayMin + cfg.delayMax) / 2 + 6) / 60 + Math.floor(est / cfg.batchSize) * cfg.pauseMin);
      q('#sum').innerHTML = '<b>' + n + '</b> candidatas. Se guardarán hasta <b>' + cfg.maxConv + '</b> que cumplan exactamente los filtros. Tiempo estimado: ~' + mins + ' min (más si hay imágenes).';
      return sel;
    }
    shadow.querySelectorAll('.o').forEach(function (x) { x.addEventListener('change', sum); });
    sum();
    on('#min', function () { S.view = 'hidden'; render(); });
    on('#back', function () { S.view = 'home'; render(); });
    on('#go', async function () {
      var sel = sum();
      if (!sel.length) return alert('Elige al menos un origen.');
      S.job.origins = sel;
      S.job.queue = prefilter(groups, cfg, sel).map(function (g) { return { key: g.key, et: g.et, eid: g.eid, origin: g.origin, originRaw: g.originRaw, talks: g.talks, last: g.last }; });
      S.job.cursor = 0; S.job.ok = 0; S.job.processed = 0; S.job.nextPause = 0;
      S.job.phase = 'download';
      await saveJob();
      log(S.job.queue.length + ' conversaciones en cola.');
      run();
    });
  }

  async function diagnose() {
    var out = { version: VERSION, host: location.host, ua: navigator.userAgent, when: new Date().toISOString() };
    S.status = 'Ejecutando diagnóstico…'; render();
    try {
      var acc = await api('/api/v4/account?with=amojo_id'); out.account = { ok: !!acc, hasAmojo: !!(acc && acc.amojo_id) };
      var ev = await api('/api/v4/events?limit=3&filter[type]=incoming_chat_message,outgoing_chat_message');
      out.events = ev && ev._embedded ? ev._embedded.events.map(function (e) { return { type: e.type, entity_type: e.entity_type, value_after: e.value_after }; }) : ev;
      var tid = out.events && out.events[0] && deepFind(out.events[0].value_after, ['talk_id']);
      if (tid) { var t = await api('/api/v4/talks/' + tid); out.talk = t ? Object.keys(t) : null; out.talkHasChat = !!(t && t.chat_id); }
    } catch (e) { out.error = e.message; }
    out.template = S.template ? { url: S.template.url.replace(UUID_RE, '<uuid>'), headerNames: Object.keys(S.template.headers || {}), count: S.template.count, sampleKeys: (S.template.sample || []).map(function (m) { return Object.keys(m); }), sampleNormalized: (S.template.sample || []).map(function (m) { var n = normalizeMsg(m); n.text = n.text.slice(0, 15) + '…'; n.media = n.media ? 'sí' : ''; return n; }) } : null;
    out.seen = S.seen;
    out.amojoAuth = S.amojoAuth ? { origin: S.amojoAuth.origin, headerNames: Object.keys(S.amojoAuth.headers), cred: S.amojoAuth.cred, stand: S.amojoAuth.stand } : null;
    if (!S.template && S.amojoAuth) await autoProbe();
    out.probes = S.probes;
    try { out.resources = performance.getEntriesByType('resource').map(function (r) { return r.name.replace(UUID_RE, '<uuid>').split('?')[0]; }).filter(function (u) { return /amojo|messag|talk|chat/i.test(u); }).slice(-30); } catch (e) {}
    downloadBlob(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), 'kommo_diagnostico.json');
    S.status = 'Diagnóstico descargado (no incluye tokens ni textos completos).'; render();
  }

  function importRegistry() {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = function () {
      var f = inp.files[0]; if (!f) return;
      f.text().then(function (t) {
        var o = JSON.parse(t), n = 0;
        Object.keys(o).forEach(function (k) { if (!S.exported[k]) { S.exported[k] = o[k]; n++; } });
        return kvSet('exported', S.exported).then(function () { log('Registro importado: ' + n + ' entradas nuevas.'); render(); });
      }).catch(function (e) { alert('Archivo no válido: ' + e.message); });
    };
    inp.click();
  }

  /* ------------------------------------------------------------------ arranque */
  async function boot() {
    if (!/kommo\.com|amocrm\.(ru|com)/.test(location.host)) { alert('Abre primero tu cuenta de Kommo (crmtecnosmart.kommo.com) y luego toca el marcador.'); return; }
    installInterceptor();
    mount();
    S.cfg = await kvGet('cfg'); S.job = await kvGet('job'); S.template = await kvGet('template');
    if (S.template && /\/ajax\/v2\/talks|inbox\/list|\/templates/.test(S.template.url)) { S.template = null; await kvDel('template'); log('Se descartó la plantilla anterior (no era el historial de mensajes).'); }
    S.amojoAuth = null; S.exported = (await kvGet('exported')) || {};
    if (S.job && S.job.refs) S.amojoId = S.job.refs.amojoId;
    if (S.template && nowS() - S.template.capturedAt > 6 * 3600) log('La plantilla de mensajes tiene más de 6 h; si falla, se pedirá renovarla.');
    S.status = S.job ? 'Sesión guardada encontrada. Puedes continuar donde quedó.' : 'Listo. Toca «Nueva descarga».';
    render();
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  }
  window.__TSKX = { show: function () { if (S.view === 'hidden') S.view = 'home'; render(); }, version: VERSION };
  boot().catch(function (e) { alert('Exportador: ' + e.message); });
})();
