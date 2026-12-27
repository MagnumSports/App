/* ms-native.js - Capacitor native layer for the solver editions (5 Dec 2026).
   Loaded as the first script of www/index.html by scripts/make-app.mjs. Does nothing in a normal browser.
   1 storage: mirrors ALL localStorage into native Preferences; if the web view's storage comes up empty
     (data cleared, iOS purge), restores the last snapshot and reloads once.
   2 downloads + print: same window.Android {saveFile, print} bridge the old APKs had (blob/data download links
     are caught). Android: MSNative plugin (Downloads folder, system print). iOS: share sheet.
   3 QR scanner: the in-app "Scan QR code" button uses the native ML Kit scanner (web BarcodeDetector is not
     available in app web views).
   4 Garmin (Impact editions, Android): window.MSWatch {status, send} over the GarminLink plugin; events go to
     window.__msWatch like the old APK.
   6 Bluetooth: navigator.bluetooth (the small part of Web Bluetooth the solver's Calypso wind meter screen uses) over the
     BluetoothLe plugin, because app web views have no Web Bluetooth.
   5 iOS: haptics for navigator.vibrate, outside links open in an in-app Safari sheet. */
(function () {
  var C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  var OS = C.getPlatform();
  function P(n) { try { return C.registerPlugin(n); } catch (e) { return null; } }
  function has(n) { try { return C.isPluginAvailable(n); } catch (e) { return false; } }
  var Pr = P('Preferences'), Sh = P('Share'), Br = P('Browser'), Hp = P('Haptics'), Fs = P('Filesystem');
  var Nat = has('MSNative') ? P('MSNative') : null;
  var BS = has('BarcodeScanner') ? P('BarcodeScanner') : null;
  var GL = has('GarminLink') ? P('GarminLink') : null;
  window.MSNativeApp = { platform: OS, version: '2026-12-05' };

  /* ---------- 1 storage mirror ---------- */
  var SNAP = 'ms_ls_snapshot_v1', ls = window.localStorage, timer = 0, ready = false;
  function snapshot() {
    timer = 0;
    if (!ready || !Pr) return;
    var o = {};
    try { for (var i = 0; i < ls.length; i++) { var k = ls.key(i); o[k] = ls.getItem(k); } } catch (e) { return; }
    if (!Object.keys(o).length) return;          /* never overwrite a good snapshot with an empty one */
    try { Pr.set({ key: SNAP, value: JSON.stringify({ t: Date.now(), d: o }) }); } catch (e) {}
  }
  function later() { if (!timer) timer = setTimeout(snapshot, 1500); }
  if (Pr && ls) {
    var emptyAtStart = false;
    try { emptyAtStart = ls.length === 0; } catch (e) {}
    var set0 = Storage.prototype.setItem, rem0 = Storage.prototype.removeItem, clr0 = Storage.prototype.clear;
    Storage.prototype.setItem = function (k, v) { set0.call(this, k, v); if (this === ls) later(); };
    Storage.prototype.removeItem = function (k) { rem0.call(this, k); if (this === ls) later(); };
    Storage.prototype.clear = function () { clr0.call(this); if (this === ls) later(); };
    document.addEventListener('visibilitychange', function () { if (document.hidden) snapshot(); });
    window.addEventListener('pagehide', snapshot);
    Pr.get({ key: SNAP }).then(function (r) {
      var s = null; try { s = r && r.value ? JSON.parse(r.value) : null; } catch (e) {}
      if (emptyAtStart && s && s.d && Object.keys(s.d).length) {
        var once = false; try { once = sessionStorage.getItem('ms_restored'); } catch (e) {}
        if (!once) {
          Object.keys(s.d).forEach(function (k) { try { set0.call(ls, k, s.d[k]); } catch (e) {} });
          try { sessionStorage.setItem('ms_restored', '1'); } catch (e) {}
          location.reload(); return;
        }
      }
      ready = true; snapshot();
    }, function () { ready = true; snapshot(); });
  }

  /* ---------- 2 downloads + print ---------- */
  function b64ToBlob(b64, mime) { var s = atob(b64), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return new Blob([a], { type: mime }); }
  function toast(t) {
    var n = document.createElement('div'); n.textContent = t;
    n.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:2147483646;background:#1c1f22;color:#fff;padding:12px 16px;border-radius:12px;font:600 14px/1.3 system-ui,sans-serif;max-width:90vw;box-shadow:0 6px 20px rgba(0,0,0,.3)';
    (document.body || document.documentElement).appendChild(n); setTimeout(function () { n.remove(); }, 3500);
  }
  function saveFile(name, mime, b64) {
    var safe = String(name || 'download').replace(/[^A-Za-z0-9._ -]/g, '_');
    if (Nat && OS === 'android') { return Nat.saveFile({ name: safe, mime: mime || 'application/octet-stream', data: b64 }).then(function () { toast('Saved to Downloads: ' + safe); }, function (e) { toast('Could not save: ' + (e && e.message || e)); }); }
    if (Fs && Sh) {
      return Fs.writeFile({ path: safe, data: b64, directory: 'CACHE' }).then(function (w) { return Sh.share({ title: safe, files: [w.uri] }); })
        .catch(function (e) { if (!/cancel/i.test(String(e && e.message))) toast('Could not save: ' + (e && e.message || e)); });
    }
  }
  function sendHref(h, n) {
    fetch(h).then(function (r) { return r.blob(); }).then(function (b) {
      var f = new FileReader();
      f.onload = function () { var s = String(f.result); saveFile(n || 'download', b.type || 'application/octet-stream', s.substring(s.indexOf(',') + 1)); };
      f.readAsDataURL(b);
    });
  }
  function want(a) { return a && a.hasAttribute && a.hasAttribute('download') && /^(blob:|data:)/.test(a.href); }
  var oc = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (want(this)) { sendHref(this.href, this.getAttribute('download')); return; } return oc.apply(this, arguments); };
  document.addEventListener('click', function (e) { var a = e.target && e.target.closest ? e.target.closest('a') : null; if (want(a)) { e.preventDefault(); sendHref(a.href, a.getAttribute('download')); } }, true);
  function printPage() {
    if (Nat) { Nat.print({ title: document.title || 'Ballistics' }).catch(function (e) { toast('Printing is not available: ' + (e && e.message || e)); }); return; }
    /* iOS without the native print plugin: share the card as text */
    var b = document.getElementById('cardOut') || document.querySelector('.rd-card, #card, table'), t = '';
    if (b) b.querySelectorAll('tr').forEach(function (r) { var c = []; r.querySelectorAll('th,td').forEach(function (x) { c.push(x.innerText.replace(/\s+/g, ' ').trim()); }); t += c.join('\t') + '\n'; });
    if (Sh) Sh.share({ title: document.title, text: t || document.title }).catch(function () {});
  }
  window.print = printPage;
  if (!window.Android) window.Android = { saveFile: saveFile, print: printPage };

  /* ---------- 3 QR scanner ---------- */
  if (BS) {
    if (!('BarcodeDetector' in window)) window.BarcodeDetector = function () { this.detect = function () { return Promise.resolve([]); }; };
    var scanning = false;
    function scanMsg(t, bad) { var m = document.getElementById('msRcM'); if (m) { m.textContent = t; m.style.color = bad ? '#d0312a' : ''; } }
    function ensureModule() {
      if (OS !== 'android' || !BS.isGoogleBarcodeScannerModuleAvailable) return Promise.resolve();
      return BS.isGoogleBarcodeScannerModuleAvailable().then(function (r) {
        if (r && r.available) return;
        scanMsg('Getting the scanner ready (one-off download from Google Play)...');
        return new Promise(function (ok, bad) {
          var h; BS.addListener('googleBarcodeScannerModuleInstallProgress', function (ev) {
            if (ev.state === 4) { try { h && h.remove(); } catch (e) {} ok(); }
            if (ev.state === 5 || ev.state === 3) { try { h && h.remove(); } catch (e) {} bad(new Error('The scanner could not be installed. Paste the link instead.')); }
          }).then(function (x) { h = x; });
          BS.installGoogleBarcodeScannerModule().catch(bad);
        });
      });
    }
    function ensurePerm() {
      if (OS === 'android') return Promise.resolve();   /* Google code scanner needs no camera permission */
      return BS.checkPermissions().then(function (p) { return p.camera === 'granted' ? p : BS.requestPermissions(); })
        .then(function (p) { if (p.camera !== 'granted' && p.camera !== 'limited') throw new Error('The camera was blocked. Allow camera access in Settings, or paste the link instead.'); });
    }
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('#msRcS') : null;
      if (!b) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (scanning) return; scanning = true;
      ensureModule().then(ensurePerm).then(function () { return BS.scan({ formats: ['QR_CODE'] }); }).then(function (r) {
        scanning = false;
        var code = r && r.barcodes && r.barcodes[0] ? (r.barcodes[0].rawValue || r.barcodes[0].displayValue) : '';
        if (!code) { scanMsg('No QR code read. Try again or paste the link.', true); return; }
        var ta = document.getElementById('msRcT'), add = document.getElementById('msRcA');
        if (ta) ta.value = code; if (add) add.click();
      }, function (err) {
        scanning = false;
        var m = String(err && err.message || err || '');
        if (!/cancel/i.test(m)) scanMsg(m || 'Scanning failed. Paste the link instead.', true);
      });
    }, true);
  }

  /* ---------- 4 Garmin watch link ---------- */
  if (GL) {
    var wState = 'Looking for your Garmin watch...';
    GL.addListener('watch', function (ev) { if (ev && ev.type === 'status') wState = ev.msg || wState; try { window.__msWatch && window.__msWatch(ev); } catch (e) {} });
    window.MSWatch = {
      status: function () { GL.status().then(function (r) { if (r && r.state) { wState = r.state; try { window.__msWatch && window.__msWatch({ type: 'status', msg: r.state }); } catch (e) {} } }, function () {}); return wState; },
      send: function (json) { GL.send({ card: String(json) }).catch(function (e) { try { window.__msWatch && window.__msWatch({ type: 'error', msg: e && e.message || String(e) }); } catch (x) {} }); }
    };
  }

  /* ---------- 5 iOS niceties ---------- */
  if (OS === 'ios') {
    if (Hp) try { Object.defineProperty(navigator, 'vibrate', { configurable: true, value: function () { try { Hp.impact({ style: 'LIGHT' }); } catch (e) {} return true; } }); } catch (e) {}
    if (Br) document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null; if (!a || want(a)) return;
      var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
      if (/^https?:$/.test(u.protocol) && u.origin !== location.origin) { e.preventDefault(); Br.open({ url: u.href }).catch(function () {}); }
    }, true);
  }

  /* ---------- 6 Bluetooth (27 Dec 2026): Calypso wind meters ---------- */
  var BL = has('BluetoothLe') ? P('BluetoothLe') : null;
  if (BL && !navigator.bluetooth) (function () {
    var ready = null, devs = {};
    function uuid(u) { return typeof u === 'number' ? '0000' + ('000' + u.toString(16)).slice(-4) + '-0000-1000-8000-00805f9b34fb' : String(u).toLowerCase(); }
    function err(name, msg) { try { return new DOMException(msg, name); } catch (e) { var x = new Error(msg); x.name = name; return x; } }
    function view(v) {   /* the plugin sends notification bytes as a hex string */
      if (v && v.getUint8) return v;
      var h = String(v || '').replace(/[^0-9a-f]/gi, ''), a = new Uint8Array(h.length >> 1);
      for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16);
      return new DataView(a.buffer);
    }
    function init() {
      if (!ready) { ready = BL.initialize({}); ready.catch(function () { ready = null; }); }
      return ready.then(function () { return BL.isEnabled(); }, function () { throw err('NotAllowedError', 'Bluetooth permission refused'); })
        .then(function (r) { if (!r || !r.value) throw err('NotFoundError', 'Bluetooth adapter not available.'); });
    }
    /* look for named meters for a few seconds: exactly one -> use it, otherwise the phone's own list */
    function scan(prefixes) {
      var found = {}, lis = null, done;
      var wait = new Promise(function (ok) { done = ok; }), t = setTimeout(done, 6000), soon = 0;
      return Promise.resolve(BL.addListener('onScanResult', function (r) {
        var d = r && r.device, n = (d && d.name) || (r && r.localName) || '';
        if (!d || !prefixes.some(function (p) { return n.indexOf(p) === 0; })) return;
        found[d.deviceId] = { deviceId: d.deviceId, name: n };
        if (!soon) soon = setTimeout(done, 1500);   /* leave time for a second meter to show up */
      })).then(function (l) { lis = l; return BL.requestLEScan({}); }).then(function () { return wait; }).then(end, function (e) { end(); throw e; });
      function end() {
        clearTimeout(t); clearTimeout(soon); if (lis) lis.remove();
        return Promise.resolve(BL.stopLEScan()).catch(function () {}).then(function () { return Object.keys(found).map(function (k) { return found[k]; }); });
      }
    }
    function pick(prefix) {
      var o = { displayMode: 'list' }; if (prefix) o.namePrefix = prefix;
      return BL.requestDevice(o).catch(function () { throw err('NotFoundError', 'User cancelled the device list.'); });
    }
    function wrap(d) {
      if (devs[d.deviceId]) return devs[d.deviceId];
      var id = d.deviceId, ls = {}, off = null, svcs = null, seen = [], used = false;
      var dev = { id: id, name: d.name || '', addEventListener: function (n, f) { (ls[n] = ls[n] || []).push(f); }, gatt: null };
      function down() { if (!dev.gatt.connected) return; dev.gatt.connected = false; svcs = null; (ls.gattserverdisconnected || []).forEach(function (f) { f({ target: dev }); }); }
      function ch(s, c) {
        var fs = [], h = null;
        return {
          uuid: c, addEventListener: function (n, f) { if (n === 'characteristicvaluechanged') fs.push(f); },
          startNotifications: function () {
            used = true; var me = this, key = 'notification|' + id + '|' + s + '|' + c;
            if (subs[key]) subs[key].remove();
            return Promise.resolve(BL.addListener(key, function (e) { var v = view(e && e.value); fs.forEach(function (f) { f({ target: { value: v } }); }); }))
              .then(function (l) { subs[key] = l; return BL.startNotifications({ deviceId: id, service: s, characteristic: c }); }).then(function () { return me; });
          }
        };
      }
      var subs = {};
      dev.gatt = {
        connected: false,
        connect: function () {
          return (off ? Promise.resolve() : Promise.resolve(BL.addListener('disconnected|' + id, down)).then(function (l) { off = l; }))
            .then(function () { return BL.connect({ deviceId: id, timeout: 10000 }); })
            .then(function () { return BL.getServices({ deviceId: id }); })
            .then(function (r) { svcs = seen = (r && r.services) || []; used = false; dev.gatt.connected = true; return dev.gatt; });
        },
        disconnect: function () { if (dev.gatt.connected && !used && /^(WDOT|ULTRASONIC|CALYPSO)/i.test(dev.name)) details(dev.describe()); BL.disconnect({ deviceId: id }).catch(function () {}); down(); },
        getPrimaryService: function (u) {
          var k = uuid(u), s = (svcs || []).filter(function (x) { return uuid(x.uuid) === k; })[0];
          if (!s) return Promise.reject(err('NotFoundError', 'No service ' + k));
          return Promise.resolve({
            uuid: k, getCharacteristic: function (cu) {
              var ck = uuid(cu);
              return (s.characteristics || []).some(function (x) { return uuid(x.uuid) === ck; }) ? Promise.resolve(ch(k, ck)) : Promise.reject(err('NotFoundError', 'No characteristic ' + ck));
            }
          });
        }
      };
      /* what the meter offers, so an unsupported model can be identified */
      dev.describe = function () { return dev.name + ': ' + seen.map(function (s) { return s.uuid + ' [' + (s.characteristics || []).map(function (c) { return c.uuid + (c.properties && c.properties.notify ? ' notify' : ''); }).join(', ') + ']'; }).join('; '); };
      return (devs[id] = dev);
    }
    /* a Calypso meter with a data format the solver does not know: offer the technical details so support can be added */
    function details(t) {
      var old = document.getElementById('msBleD'); if (old) old.remove();
      var n = document.createElement('div'), q = document.createElement('p'), c = document.createElement('p'), a = document.createElement('button'), x = document.createElement('button');
      n.id = 'msBleD'; n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', 'Meter details');
      n.style.cssText = 'position:fixed;left:16px;right:16px;top:calc(16px + env(safe-area-inset-top));z-index:2147483646;background:#1c1f22;color:#fff;padding:16px;border-radius:14px;font:15px/1.4 system-ui,sans-serif;max-height:60vh;overflow:auto';
      q.textContent = 'This Calypso meter sends its readings in a format the app can\u2019t read yet. Share these details with Magnum Sports so it can be added.'; q.style.margin = '0 0 8px';
      c.textContent = t; c.style.cssText = 'margin:0 0 12px;font:12px/1.4 ui-monospace,monospace;overflow-wrap:anywhere;-webkit-user-select:text;user-select:text';
      [[a, 'Share details'], [x, 'Close']].forEach(function (b) { b[0].type = 'button'; b[0].textContent = b[1]; b[0].style.cssText = 'min-height:44px;padding:0 16px;margin-right:8px;border:0;border-radius:10px;font:700 15px system-ui,sans-serif;background:#fff;color:#1c1f22'; });
      a.onclick = function () { if (Sh) Promise.resolve(Sh.share({ title: 'Wind meter details', text: t })).catch(function () {}); };
      x.onclick = function () { n.remove(); };
      n.appendChild(q); n.appendChild(c); n.appendChild(a); n.appendChild(x); document.body.appendChild(n);
    }
    var api = {
      requestDevice: function (o) {
        o = o || {};
        var pre = (o.filters || []).map(function (f) { return f.namePrefix; }).filter(Boolean);
        return init().then(function () {
          if (o.acceptAllDevices || !pre.length) return pick();
          return scan(pre).then(function (l) {
            if (l.length === 1) return l[0];
            return pick(l.length ? pre.filter(function (p) { return l[0].name.indexOf(p) === 0; })[0] : null);
          });
        }).then(function (d) { return (window.MSBluetoothDevice = wrap(d)); });
      }
    };
    try { Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: api }); } catch (e) {}
  })();
})();
