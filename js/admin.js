/**
 * admin.js — Admin Back-Office Controller (Auth, Dashboard, Config, Employees, Safe Reset)
 * Lucky Draw 0-100 (Starter Kit Standard v2.1 — Profile A)
 */
(function (global) {
  'use strict';

  var LuckyApp = global.LuckyApp = global.LuckyApp || {};
  var Api = LuckyApp.Api;
  var Cfg = LuckyApp.Config;
  var TOKEN_KEY = 'lucky_draw_admin_token';

  var state = {
    token: '',
    isDirty: false,
    dashboard: null,
    idleGuard: null
  };

  var el = {};

  function cacheDom() {
    el.loginSection = document.getElementById('admin-login-section');
    el.appSection = document.getElementById('admin-app-section');
    el.pinInput = document.getElementById('admin-pin-input');
    el.btnLogin = document.getElementById('btn-admin-login');
    el.loginError = document.getElementById('admin-login-error');
    el.toast = document.getElementById('admin-toast');
    el.lastSync = document.getElementById('last-sync-text');
    el.activeUsers = document.getElementById('admin-presence-badge');
    el.versionBanner = document.getElementById('version-banner');
    el.logoutModal = document.getElementById('logout-modal');
    el.logoutDirtyWarn = document.getElementById('logout-dirty-warn');
    el.searchResults = document.getElementById('dashboard-search');
    el.filterStatus = document.getElementById('dashboard-status-filter');
  }

  function setDirty(flag) {
    state.isDirty = Boolean(flag);
    var badge = document.getElementById('unsaved-badge');
    if (badge) badge.classList.toggle('hidden', !state.isDirty);
  }

  function showToast(type, message) {
    var cls = 'mb-4 rounded-xl border px-4 py-3 text-sm font-semibold ';
    if (type === 'error') cls += 'bg-red-50 border-red-200 text-red-800';
    else if (type === 'warn') cls += 'bg-amber-50 border-amber-200 text-amber-900';
    else cls += 'bg-emerald-50 border-emerald-200 text-emerald-900';
    el.toast.className = cls;
    el.toast.textContent = message;
    el.toast.classList.remove('hidden');
  }

  function setAuthToken(token) {
    state.token = token || '';
    try {
      if (state.token) sessionStorage.setItem(TOKEN_KEY, state.token);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch (e) { /* ignore storage restrictions */ }
  }

  function loadStoredToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }

  function handleLogin(ev) {
    if (ev) ev.preventDefault();
    var pin = el.pinInput.value.trim();
    if (!pin) {
      el.loginError.textContent = 'กรุณากรอกรหัส PIN ผู้ดูแลระบบ';
      el.loginError.classList.remove('hidden');
      return;
    }

    el.btnLogin.disabled = true;
    el.btnLogin.textContent = 'กำลังตรวจสอบ...';
    el.loginError.classList.add('hidden');

    Api.call(Cfg.ACTIONS.ADMIN_VERIFY, { pin: pin }).then(function (res) {
      el.btnLogin.disabled = false;
      el.btnLogin.textContent = 'เข้าสู่ระบบผู้ดูแล';
      if (!res.ok) {
        el.loginError.textContent = res.message + ' [' + res.code + ']';
        el.loginError.classList.remove('hidden');
        return;
      }
      el.pinInput.value = '';
      setAuthToken(res.data.token);
      enterAdminApp();
    });
  }

  function enterAdminApp() {
    el.loginSection.classList.add('hidden');
    el.appSection.classList.remove('hidden');
    if (state.idleGuard) state.idleGuard.start();
    loadDashboard(false);
  }

  function forceLogout(reasonMsg) {
    var oldToken = state.token;
    if (state.idleGuard) state.idleGuard.stop();
    setDirty(false);
    setAuthToken('');
    if (oldToken) {
      Api.call(Cfg.ACTIONS.ADMIN_LOGOUT, { token: oldToken });
    }
    el.logoutModal.classList.add('hidden');
    el.appSection.classList.add('hidden');
    el.loginSection.classList.remove('hidden');
    if (reasonMsg) {
      el.loginError.textContent = reasonMsg;
      el.loginError.classList.remove('hidden');
    } else {
      el.loginError.classList.add('hidden');
    }
  }

  function loadDashboard(checkDirtyGuard) {
    if (checkDirtyGuard && state.isDirty) {
      if (!global.confirm('คุณมีการแก้ไขที่ยังไม่ได้บันทึก ต้องการดึงข้อมูลล่าสุดจาก Sheet และล้างค่าที่ยังไม่บันทึกหรือไม่?')) {
        return;
      }
    }
    var btnPull = document.getElementById('btn-pull-latest');
    if (btnPull) {
      btnPull.disabled = true;
      btnPull.textContent = 'กำลังดึงข้อมูล...';
    }

    Api.call(Cfg.ACTIONS.GET_ADMIN_DASHBOARD, { token: state.token }).then(function (res) {
      if (btnPull) {
        btnPull.disabled = false;
        btnPull.textContent = 'ดึงข้อมูลล่าสุด';
      }
      if (!res.ok) {
        if (res.code === 'ERR_UNAUTHORIZED') {
          forceLogout();
          el.loginError.textContent = res.message;
          el.loginError.classList.remove('hidden');
          return;
        }
        showToast('error', res.message + ' [' + res.code + ']');
        return;
      }

      state.dashboard = res.data;
      setDirty(false);
      el.lastSync.textContent = 'ซิงค์ล่าสุด: ' + Api.formatNowThai();
      renderDashboard(res.data);
    });
  }

  function renderDashboard(data) {
    var s = data.stats || {};
    var c = data.config || {};
    LuckyApp.Theme.apply(c.festival_theme || 'AUTO');

    document.getElementById('kpi-total-emp').textContent = Api.formatNumber(s.total);
    document.getElementById('kpi-played-emp').textContent = Api.formatNumber(s.played);
    document.getElementById('kpi-remain-emp').textContent = Api.formatNumber(s.remaining);
    document.getElementById('kpi-total-budget').textContent = Api.formatCurrency(s.totalAmount);
    el.activeUsers.textContent = 'ออนไลน์ ' + Api.formatNumber(s.activeUsers || 1) + ' คน';

    // Populate Config Form
    document.getElementById('cfg-game-status').value = c.game_status || 'OPEN';
    document.getElementById('cfg-game-mode').value = c.game_mode || 'MODE_2_UNIQUE';
    document.getElementById('cfg-pool-mode').value = c.draw_pool_mode || 'PRIZES_ONLY';
    document.getElementById('cfg-max-number').value = c.max_number || Cfg.MAX_NUMBER_DEFAULT || 50;
    document.getElementById('cfg-spin-ms').value = c.spin_duration_ms || 5000;
    document.getElementById('cfg-fallback-prize').value = c.fallback_prize_text || '';
    document.getElementById('cfg-festival-theme').value = c.festival_theme || 'AUTO';

    renderResultsTable();
    renderEmployeeList(data.results || []);
    LuckyApp.AdminPrizes.setData(data.prizes || [], s.total, s.played, c.max_number || 50);
    if (LuckyApp.AdminEmployees) LuckyApp.AdminEmployees.setRoundState(s.played);
    if (LuckyApp.AdminRestrictions) {
      LuckyApp.AdminRestrictions.setData(data.results || [], s.availableTiers || [], s.restrictionCheck || null);
    }
  }

  function renderResultsTable() {
    var tbody = document.getElementById('dashboard-results-tbody');
    if (!tbody || !state.dashboard) return;
    var q = (el.searchResults.value || '').trim().toLowerCase();
    var st = el.filterStatus.value || 'ALL';

    var filtered = (state.dashboard.results || []).filter(function (r) {
      if (st === 'PLAYED' && !r.hasPlayed) return false;
      if (st === 'UNPLAYED' && r.hasPlayed) return false;
      if (q) {
        var hay = (r.empId + ' ' + r.fullName + ' ' + r.department + ' ' + r.prizeWon).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="p-6 text-center text-slate-500 text-sm">ไม่พบข้อมูลพนักงานตามเงื่อนไขที่เลือก</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (r, idx) {
      var badge = r.hasPlayed
        ? '<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">เล่นแล้ว</span>'
        : '<span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">ยังไม่เล่น</span>';
      return '<tr class="border-b border-slate-100 hover:bg-slate-50">'
        + '<td class="p-2.5 text-center text-xs text-slate-500">' + (idx + 1) + '</td>'
        + '<td class="p-2.5 text-xs font-mono text-slate-600">' + Api.escapeHtml(r.empId) + '</td>'
        + '<td class="p-2.5 text-sm font-semibold text-slate-900">' + Api.escapeHtml(r.fullName) + '</td>'
        + '<td class="p-2.5 text-sm text-slate-600">' + Api.escapeHtml(r.department) + '</td>'
        + '<td class="p-2.5 text-center">' + badge + '</td>'
        + '<td class="p-2.5 text-center font-extrabold text-base">' + (r.hasPlayed && r.drawnNumber !== null ? Api.escapeHtml(r.drawnNumber) : '-') + '</td>'
        + '<td class="p-2.5 text-sm">' + (r.hasPlayed ? '<div class="font-semibold text-slate-900">' + Api.escapeHtml(r.prizeWon) + '</div><div class="text-xs text-slate-500">' + Api.escapeHtml(r.playedAt) + '</div>' : '-') + '</td>'
        + '</tr>';
    }).join('');
  }

  function renderEmployeeList(records) {
    var countEl = document.getElementById('emp-total-count');
    if (countEl) countEl.textContent = Api.formatNumber(records.length);
  }

  function saveConfigSettings(ev) {
    if (ev) ev.preventDefault();
    var btn = document.getElementById('btn-save-config');
    btn.disabled = true;
    btn.textContent = 'กำลังบันทึก...';

    var settings = {
      game_status: document.getElementById('cfg-game-status').value,
      game_mode: document.getElementById('cfg-game-mode').value,
      draw_pool_mode: document.getElementById('cfg-pool-mode').value,
      max_number: Number(document.getElementById('cfg-max-number').value) || 50,
      spin_duration_ms: Number(document.getElementById('cfg-spin-ms').value) || 5000,
      fallback_prize_text: document.getElementById('cfg-fallback-prize').value.trim(),
      festival_theme: document.getElementById('cfg-festival-theme').value
    };

    Api.call(Cfg.ACTIONS.UPDATE_CONFIG, { token: state.token, settings: settings }).then(function (res) {
      btn.disabled = false;
      btn.textContent = 'บันทึกการตั้งค่าระบบ';
      if (!res.ok) {
        showToast('error', res.message + ' [' + res.code + ']');
        return;
      }
      setDirty(false);
      LuckyApp.Theme.apply(settings.festival_theme);
      showToast('success', 'บันทึกการตั้งค่าระบบเรียบร้อยแล้ว');
      loadDashboard(false);
    });
  }

  function handleResetRound() {
    var confirmInput = document.getElementById('reset-confirm-input');
    var tokenTxt = (confirmInput.value || '').trim();
    if (tokenTxt !== 'CONFIRM_RESET') {
      showToast('warn', 'กรุณาพิมพ์คำว่า CONFIRM_RESET ให้ถูกต้องก่อนกดรีเซ็ต');
      return;
    }
    var btn = document.getElementById('btn-reset-round');
    btn.disabled = true;
    btn.textContent = 'กำลังสำรองข้อมูลและรีเซ็ต...';

    Api.call(Cfg.ACTIONS.RESET_ROUND_WITH_BACKUP, {
      token: state.token,
      confirmToken: tokenTxt
    }).then(function (res) {
      btn.disabled = false;
      btn.textContent = 'สำรองข้อมูลและรีเซ็ตรอบใหม่';
      if (!res.ok) {
        showToast('error', res.message + ' [' + res.code + ']');
        return;
      }
      confirmInput.value = '';
      showToast('success', 'รีเซ็ตสำเร็จ! สร้างแท็บสำรองแล้ว: ' + res.data.backupSheetName);
      loadDashboard(false);
    });
  }

  function exportDashboardCsv() {
    if (!state.dashboard || !state.dashboard.results) return;
    var headers = ['ลำดับ', 'รหัสพนักงาน', 'ชื่อ-นามสกุล', 'แผนก', 'สถานะการเล่น', 'วันเวลาที่เล่น', 'เลขที่ได้', 'ระดับรางวัล', 'รางวัลที่ได้รับ', 'มูลค่า (บาท)'];
    var rows = state.dashboard.results.map(function (r, i) {
      return [
        i + 1, r.empId, r.fullName, r.department,
        r.hasPlayed ? 'เล่นแล้ว' : 'ยังไม่เล่น',
        r.playedAt || '-',
        r.hasPlayed && r.drawnNumber !== null ? r.drawnNumber : '-',
        r.prizeTier || '-',
        r.prizeWon || '-',
        r.prizeAmount || 0
      ];
    });
    Api.exportCsvBom('lucky-draw-dashboard-' + Api.formatNowThai().slice(0, 10) + '.csv', headers, rows);
  }

  function switchTab(tabName) {
    document.querySelectorAll('[data-tab-panel]').forEach(function (panel) {
      panel.classList.toggle('hidden', panel.getAttribute('data-tab-panel') !== tabName);
    });
    document.querySelectorAll('[data-tab-btn]').forEach(function (btn) {
      var active = btn.getAttribute('data-tab-btn') === tabName;
      btn.className = active
        ? 'px-4 py-2.5 rounded-xl text-sm font-bold btn-accent'
        : 'px-4 py-2.5 rounded-xl text-sm font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50';
    });
  }

  function bindEvents() {
    document.getElementById('admin-login-form').addEventListener('submit', handleLogin);
    document.getElementById('btn-pull-latest').addEventListener('click', function () { loadDashboard(true); });
    document.getElementById('config-form').addEventListener('submit', saveConfigSettings);
    document.getElementById('config-form').addEventListener('input', function () { setDirty(true); });
    document.getElementById('cfg-festival-theme').addEventListener('change', function (ev) {
      LuckyApp.Theme.apply(ev.target.value);
    });
    document.getElementById('btn-reset-round').addEventListener('click', handleResetRound);
    document.getElementById('btn-export-csv').addEventListener('click', exportDashboardCsv);
    el.searchResults.addEventListener('input', renderResultsTable);
    el.filterStatus.addEventListener('change', renderResultsTable);

    document.querySelectorAll('[data-tab-btn]').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab-btn')); });
    });

    document.getElementById('btn-open-logout').addEventListener('click', function () {
      el.logoutDirtyWarn.classList.toggle('hidden', !state.isDirty);
      el.logoutModal.classList.remove('hidden');
    });
    document.getElementById('btn-cancel-logout').addEventListener('click', function () {
      el.logoutModal.classList.add('hidden');
    });
    document.getElementById('btn-confirm-logout').addEventListener('click', function () {
      forceLogout('');
    });

    global.addEventListener('beforeunload', function (ev) {
      if (state.isDirty) {
        ev.preventDefault();
        ev.returnValue = '';
      }
    });

    Api.onVersionMismatch(function (latest, current) {
      if (el.versionBanner) {
        el.versionBanner.querySelector('[data-ver-text]').textContent =
          'มีระบบเวอร์ชันใหม่ (' + latest + ' เทียบกับ ' + current + ') กรุณาบันทึกงานก่อนรีเฟรช';
        el.versionBanner.classList.remove('hidden');
      }
    });
  }

  function init() {
    Api.renderDevBannerIfNeeded();
    cacheDom();
    LuckyApp.Theme.apply('AUTO');
    LuckyApp.AdminPrizes.init({
      getToken: function () { return state.token; },
      onDirty: setDirty,
      onSaved: function () { setDirty(false); loadDashboard(false); },
      onToast: showToast
    });
    if (LuckyApp.AdminEmployees) {
      LuckyApp.AdminEmployees.init({
        getToken: function () { return state.token; },
        onSaved: function () { loadDashboard(false); },
        onToast: showToast
      });
    }
    if (LuckyApp.AdminRestrictions) {
      LuckyApp.AdminRestrictions.init({
        getToken: function () { return state.token; },
        onDirty: setDirty,
        onSaved: function () { setDirty(false); loadDashboard(false); },
        onToast: showToast
      });
    }
    state.idleGuard = Api.createIdleGuard(Cfg.ADMIN_IDLE_TIMEOUT_MS || 900000, function () {
      forceLogout('ออกจากระบบอัตโนมัติเนื่องจากไม่มีการใช้งานเกิน 15 นาที');
    });
    bindEvents();
    switchTab('dashboard');

    var stored = loadStoredToken();
    if (stored) {
      state.token = stored;
      enterAdminApp();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
