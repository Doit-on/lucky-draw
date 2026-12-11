/**
 * api.js — Centralized GAS Fetch Client, Timeout/Offline Guard, Formatters & CSV BOM Export
 * Lucky Draw 0-100 (Starter Kit Standard v2.1 — Profile A)
 */
(function (global) {
  'use strict';

  var LuckyApp = global.LuckyApp = global.LuckyApp || {};
  var runtimeClientId = null;
  var versionMismatchCallback = null;

  function generateUuid() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function getClientId() {
    if (!runtimeClientId) runtimeClientId = 'cli-' + generateUuid();
    return runtimeClientId;
  }

  function resolveApiUrl() {
    var cfg = LuckyApp.Config;
    if (cfg && cfg.API_URL && String(cfg.API_URL).trim()) {
      return String(cfg.API_URL).trim();
    }
    return '';
  }

  function isNewerSemver(latestVer, currentVer) {
    var a = String(latestVer || '').trim().split('.').map(function (n) { return parseInt(n, 10) || 0; });
    var b = String(currentVer || '').trim().split('.').map(function (n) { return parseInt(n, 10) || 0; });
    var len = Math.max(a.length, b.length, 3);
    for (var i = 0; i < len; i++) {
      var av = a[i] || 0;
      var bv = b[i] || 0;
      if (av > bv) return true;
      if (av < bv) return false;
    }
    return false;
  }

  function onVersionMismatch(fn) {
    versionMismatchCallback = fn;
  }

  function callApi(action, payload, options) {
    var cfg = LuckyApp.Config;
    var url = resolveApiUrl();
    if (!url) {
      return Promise.resolve({
        ok: false,
        code: 'ERR_NOT_CONFIGURED',
        message: 'ยังไม่ได้กำหนด GAS Web App URL ในไฟล์ js/config.js (กรุณา Deploy GAS แล้วนำ URL มาใส่)',
        data: null
      });
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.resolve({
        ok: false,
        code: 'ERR_OFFLINE',
        message: 'อุปกรณ์ไม่ได้เชื่อมต่ออินเทอร์เน็ต กรุณาตรวจสอบสัญญาณแล้วลองใหม่',
        data: null
      });
    }

    var timeoutMs = (options && options.timeoutMs) || cfg.FETCH_TIMEOUT_MS || 30000;
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timerId = null;
    if (controller) {
      timerId = setTimeout(function () { controller.abort(); }, timeoutMs);
    }

    var fetchOpts = {
      method: 'POST',
      // text/plain;charset=utf-8 prevents CORS preflight OPTIONS failure on GAS Web Apps
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, payload: payload || {} }),
      redirect: 'follow'
    };
    if (controller) fetchOpts.signal = controller.signal;

    return fetch(url, fetchOpts)
      .then(function (resp) {
        if (timerId) clearTimeout(timerId);
        if (!resp.ok) {
          return {
            ok: false,
            code: 'ERR_HTTP_' + resp.status,
            message: 'เซิร์ฟเวอร์ตอบกลับผิดพลาด (HTTP ' + resp.status + ')',
            data: null
          };
        }
        return resp.text().then(function (txt) {
          try {
            var parsed = JSON.parse(txt);
            if (parsed && parsed.meta && parsed.meta.appVersion && cfg.APP_VERSION) {
              if (isNewerSemver(parsed.meta.appVersion, cfg.APP_VERSION)) {
                if (typeof versionMismatchCallback === 'function') {
                  versionMismatchCallback(parsed.meta.appVersion, cfg.APP_VERSION);
                }
              }
            }
            return parsed;
          } catch (parseErr) {
            return {
              ok: false,
              code: 'ERR_INVALID_JSON',
              message: 'รูปแบบข้อมูลตอบกลับไม่ถูกต้อง กรุณาตรวจสอบสิทธิ์การเข้าถึง GAS Web App (Anyone)',
              data: null
            };
          }
        });
      })
      .catch(function (err) {
        if (timerId) clearTimeout(timerId);
        var isTimeout = err && err.name === 'AbortError';
        return {
          ok: false,
          code: isTimeout ? 'ERR_TIMEOUT' : 'ERR_NETWORK',
          message: isTimeout
            ? 'การเชื่อมต่อหมดเวลา (เกิน ' + Math.round(timeoutMs / 1000) + ' วินาที) กรุณาลองใหม่อีกครั้ง'
            : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',
          data: null
        };
      });
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNumber(val) {
    var n = Number(val);
    if (isNaN(n)) return '0';
    return n.toLocaleString('th-TH');
  }

  function formatCurrency(val) {
    var n = Number(val);
    if (isNaN(n)) return '0 บาท';
    return n.toLocaleString('th-TH') + ' บาท';
  }

  function formatNowThai() {
    try {
      var d = new Date();
      var fmt = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Bangkok',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hour12: false
      });
      return fmt.format(d);
    } catch (e) {
      return new Date().toISOString().replace('T', ' ').slice(0, 19);
    }
  }

  function csvCell(val) {
    var s = String(val === null || val === undefined ? '' : val);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportCsvBom(filename, headers, rows) {
    var lines = [headers.map(csvCell).join(',')];
    rows.forEach(function (r) {
      lines.push(r.map(csvCell).join(','));
    });
    // Mandatory UTF-8 BOM (\uFEFF) so Microsoft Excel renders Thai cleanly
    var csvContent = '\uFEFF' + lines.join('\r\n');
    var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function renderDevBannerIfNeeded() {
    if (LuckyApp.Config && LuckyApp.Config.ENV && LuckyApp.Config.ENV !== 'PROD') {
      var bar = document.createElement('div');
      bar.className = 'no-print bg-amber-500 text-slate-950 text-center text-xs font-bold py-1 px-2';
      bar.textContent = '[DEV MODE] กำลังเชื่อมต่อสภาพแวดล้อมทดสอบ (' + LuckyApp.Config.ENV + ')';
      document.body.insertBefore(bar, document.body.firstChild);
    }
  }

  function createIdleGuard(timeoutMs, onIdle) {
    var timer = null;
    var active = false;
    var events = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    var lastReset = 0;

    function reset() {
      if (!active) return;
      var now = Date.now();
      if (now - lastReset < 1000) return;
      lastReset = now;
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (active && typeof onIdle === 'function') onIdle();
      }, timeoutMs);
    }

    return {
      start: function () {
        if (active) return;
        active = true;
        lastReset = 0;
        events.forEach(function (ev) { global.addEventListener(ev, reset, { passive: true }); });
        reset();
      },
      stop: function () {
        active = false;
        clearTimeout(timer);
        events.forEach(function (ev) { global.removeEventListener(ev, reset); });
      }
    };
  }

  LuckyApp.Api = {
    call: callApi,
    generateUuid: generateUuid,
    getClientId: getClientId,
    onVersionMismatch: onVersionMismatch,
    escapeHtml: escapeHtml,
    formatNumber: formatNumber,
    formatCurrency: formatCurrency,
    formatNowThai: formatNowThai,
    exportCsvBom: exportCsvBom,
    renderDevBannerIfNeeded: renderDevBannerIfNeeded,
    createIdleGuard: createIdleGuard
  };
})(window);
