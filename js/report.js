/**
 * report.js — Committee Summary Report Controller (Summary Cards, Filters, A4 Print, CSV/Excel)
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
    records: [],
    filtered: [],
    stats: null,
    idleGuard: null
  };

  var el = {};

  function cacheDom() {
    el.loginSection = document.getElementById('report-login-section');
    el.reportSection = document.getElementById('report-main-section');
    el.pinInput = document.getElementById('report-pin-input');
    el.btnLogin = document.getElementById('btn-report-login');
    el.loginError = document.getElementById('report-login-error');
    el.errorBanner = document.getElementById('report-error-banner');
    el.filterStatus = document.getElementById('filter-status');
    el.filterDept = document.getElementById('filter-dept');
    el.filterTier = document.getElementById('filter-tier');
    el.tbody = document.getElementById('report-tbody');
    el.tierSummary = document.getElementById('tier-breakdown-list');
    el.printedAt = document.getElementById('report-printed-at');
    el.tableFootTotal = document.getElementById('report-tfoot-total');
  }

  function getStoredToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }

  function saveStoredToken(tok) {
    state.token = tok || '';
    try {
      if (tok) sessionStorage.setItem(TOKEN_KEY, tok);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch (e) { /* ignore */ }
  }

  function showError(msg) {
    el.errorBanner.textContent = msg;
    el.errorBanner.classList.remove('hidden');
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
      el.btnLogin.textContent = 'เข้าดูรายงานสรุป';
      if (!res.ok) {
        el.loginError.textContent = res.message + ' [' + res.code + ']';
        el.loginError.classList.remove('hidden');
        return;
      }
      el.pinInput.value = '';
      saveStoredToken(res.data.token);
      openReportView();
    });
  }

  function openReportView() {
    el.loginSection.classList.add('hidden');
    el.reportSection.classList.remove('hidden');
    if (state.idleGuard) state.idleGuard.start();
    loadReport();
  }

  function logoutReport(reasonMsg) {
    var oldToken = state.token;
    if (state.idleGuard) state.idleGuard.stop();
    saveStoredToken('');
    if (oldToken) {
      Api.call(Cfg.ACTIONS.ADMIN_LOGOUT, { token: oldToken });
    }
    el.reportSection.classList.add('hidden');
    el.loginSection.classList.remove('hidden');
    if (reasonMsg) {
      el.loginError.textContent = reasonMsg;
      el.loginError.classList.remove('hidden');
    } else {
      el.loginError.classList.add('hidden');
    }
  }

  function loadReport() {
    el.errorBanner.classList.add('hidden');
    el.tbody.innerHTML = '<tr><td colspan="9" class="p-6 text-center text-slate-500">กำลังโหลดข้อมูลรายงาน...</td></tr>';

    Api.call(Cfg.ACTIONS.GET_SUMMARY_REPORT, { token: state.token }).then(function (res) {
      if (!res.ok) {
        if (res.code === 'ERR_UNAUTHORIZED') {
          saveStoredToken('');
          el.reportSection.classList.add('hidden');
          el.loginSection.classList.remove('hidden');
          el.loginError.textContent = res.message;
          el.loginError.classList.remove('hidden');
          return;
        }
        showError(res.message + ' [' + res.code + ']');
        el.tbody.innerHTML = '<tr><td colspan="9" class="p-6 text-center text-red-600">ไม่สามารถโหลดข้อมูลได้</td></tr>';
        return;
      }

      var data = res.data || {};
      state.records = data.records || [];
      state.stats = data.stats || {};
      if (data.config && data.config.festival_theme) {
        LuckyApp.Theme.apply(data.config.festival_theme);
      }
      el.printedAt.textContent = Api.formatNowThai() + ' (เวลาประเทศไทย)';
      populateDynamicFilters();
      renderSummaryCards();
      applyFiltersAndRender();
    });
  }

  function populateDynamicFilters() {
    var depts = {};
    var tiers = {};
    state.records.forEach(function (r) {
      if (r.department) depts[r.department] = true;
      if (r.prizeTier) tiers[r.prizeTier] = true;
    });

    var deptOpts = '<option value="ALL">แผนก: ทั้งหมด</option>' + Object.keys(depts).sort().map(function (d) {
      return '<option value="' + Api.escapeHtml(d) + '">' + Api.escapeHtml(d) + '</option>';
    }).join('');
    el.filterDept.innerHTML = deptOpts;

    var tierOpts = '<option value="ALL">ระดับรางวัล: ทั้งหมด</option>' + Object.keys(tiers).sort().map(function (t) {
      return '<option value="' + Api.escapeHtml(t) + '">' + Api.escapeHtml(t) + '</option>';
    }).join('');
    el.filterTier.innerHTML = tierOpts;
  }

  function renderSummaryCards() {
    var s = state.stats || {};
    document.getElementById('sum-played').textContent = Api.formatNumber(s.played || 0) + ' / ' + Api.formatNumber(s.total || 0) + ' คน';
    document.getElementById('sum-remaining').textContent = Api.formatNumber(s.remaining || 0) + ' คน';
    document.getElementById('sum-won-amount').textContent = Api.formatCurrency(s.wonAmount || 0);
    document.getElementById('sum-total-budget').textContent = Api.formatCurrency(s.totalAmount || 0);

    var counts = s.prizeTierCounts || {};
    var keys = Object.keys(counts);
    if (keys.length === 0) {
      el.tierSummary.innerHTML = '<span class="text-xs text-slate-500">ยังไม่มีผู้ได้รับรางวัลในรอบนี้</span>';
      return;
    }
    el.tierSummary.innerHTML = keys.map(function (k) {
      return '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-800 border border-slate-300">'
        + Api.escapeHtml(k) + ': <strong>' + Api.formatNumber(counts[k]) + '</strong> รางวัล</span>';
    }).join('');
  }

  function applyFiltersAndRender() {
    var st = el.filterStatus.value;
    var dept = el.filterDept.value;
    var tier = el.filterTier.value;

    state.filtered = state.records.filter(function (r) {
      if (st === 'PLAYED' && !r.hasPlayed) return false;
      if (st === 'UNPLAYED' && r.hasPlayed) return false;
      if (dept !== 'ALL' && r.department !== dept) return false;
      if (tier !== 'ALL' && r.prizeTier !== tier) return false;
      return true;
    });

    if (state.filtered.length === 0) {
      el.tbody.innerHTML = '<tr><td colspan="9" class="p-6 text-center text-slate-500 text-sm">ไม่พบข้อมูลตามตัวกรองที่เลือก</td></tr>';
      el.tableFootTotal.textContent = Api.formatCurrency(0);
      return;
    }

    var sumAmt = 0;
    el.tbody.innerHTML = state.filtered.map(function (r, idx) {
      var amt = r.hasPlayed ? (Number(r.prizeAmount) || 0) : 0;
      sumAmt += amt;
      return '<tr class="border-b border-slate-200">'
        + '<td class="p-2 text-center">' + (idx + 1) + '</td>'
        + '<td class="p-2 font-mono text-xs">' + Api.escapeHtml(r.empId) + '</td>'
        + '<td class="p-2 font-semibold">' + Api.escapeHtml(r.fullName) + '</td>'
        + '<td class="p-2">' + Api.escapeHtml(r.department) + '</td>'
        + '<td class="p-2 text-center">' + (r.hasPlayed ? 'เล่นแล้ว' : 'ยังไม่เล่น') + '</td>'
        + '<td class="p-2 text-center text-xs whitespace-nowrap">' + Api.escapeHtml(r.playedAt || '-') + '</td>'
        + '<td class="p-2 text-center font-bold">' + (r.hasPlayed && r.drawnNumber !== null ? Api.escapeHtml(r.drawnNumber) : '-') + '</td>'
        + '<td class="p-2">' + Api.escapeHtml(r.hasPlayed ? (r.prizeTier ? '[' + r.prizeTier + '] ' + r.prizeWon : r.prizeWon) : '-') + '</td>'
        + '<td class="p-2 text-right font-semibold whitespace-nowrap">' + (amt > 0 ? Api.formatNumber(amt) : '-') + '</td>'
        + '</tr>';
    }).join('');

    el.tableFootTotal.textContent = Api.formatCurrency(sumAmt);
  }

  function buildExportRows() {
    return state.filtered.map(function (r, i) {
      return [
        i + 1,
        r.empId,
        r.fullName,
        r.department,
        r.hasPlayed ? 'เล่นแล้ว' : 'ยังไม่เล่น',
        r.playedAt || '-',
        r.hasPlayed && r.drawnNumber !== null ? Number(r.drawnNumber) : '',
        r.prizeTier || '-',
        r.prizeWon || '-',
        r.hasPlayed ? (Number(r.prizeAmount) || 0) : 0
      ];
    });
  }

  function exportCsv() {
    var headers = ['ลำดับ', 'รหัสพนักงาน', 'ชื่อ-นามสกุล', 'แผนก', 'สถานะการเล่น', 'วันและเวลาที่กดเลือก', 'เลขที่ได้', 'ระดับรางวัล', 'รางวัลที่ได้รับ', 'มูลค่า (บาท)'];
    Api.exportCsvBom('lucky-draw-committee-report-' + Api.formatNowThai().slice(0, 10) + '.csv', headers, buildExportRows());
  }

  function exportExcel() {
    var headers = ['ลำดับ', 'รหัสพนักงาน', 'ชื่อ-นามสกุล', 'แผนก', 'สถานะการเล่น', 'วันและเวลาที่กดเลือก', 'เลขที่ได้', 'ระดับรางวัล', 'รางวัลที่ได้รับ', 'มูลค่า (บาท)'];
    if (typeof global.XLSX === 'undefined') {
      exportCsv();
      return;
    }
    var aoa = [headers].concat(buildExportRows());
    var ws = global.XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 6 }, { wch: 12 }, { wch: 26 }, { wch: 22 }, { wch: 12 },
      { wch: 20 }, { wch: 10 }, { wch: 14 }, { wch: 28 }, { wch: 14 }
    ];
    var wb = global.XLSX.utils.book_new();
    global.XLSX.utils.book_append_sheet(wb, ws, 'Summary_Report');
    global.XLSX.writeFile(wb, 'lucky-draw-committee-report-' + Api.formatNowThai().slice(0, 10) + '.xlsx');
  }

  function handlePrint() {
    el.printedAt.textContent = Api.formatNowThai() + ' (เวลาประเทศไทย)';
    global.print();
  }

  function bindEvents() {
    document.getElementById('report-login-form').addEventListener('submit', handleLogin);
    document.getElementById('btn-refresh-report').addEventListener('click', loadReport);
    document.getElementById('btn-print-a4').addEventListener('click', handlePrint);
    document.getElementById('btn-export-report-csv').addEventListener('click', exportCsv);
    document.getElementById('btn-export-report-xlsx').addEventListener('click', exportExcel);
    document.getElementById('btn-report-logout').addEventListener('click', function () {
      if (global.confirm('ยืนยันการออกจากระบบผู้ดูแล?')) logoutReport('');
    });
    el.filterStatus.addEventListener('change', applyFiltersAndRender);
    el.filterDept.addEventListener('change', applyFiltersAndRender);
    el.filterTier.addEventListener('change', applyFiltersAndRender);
  }

  function init() {
    Api.renderDevBannerIfNeeded();
    cacheDom();
    LuckyApp.Theme.apply('AUTO');
    state.idleGuard = Api.createIdleGuard(Cfg.ADMIN_IDLE_TIMEOUT_MS || 900000, function () {
      logoutReport('ออกจากระบบอัตโนมัติเนื่องจากไม่มีการใช้งานเกิน 15 นาที');
    });
    bindEvents();

    var stored = getStoredToken();
    if (stored) {
      state.token = stored;
      openReportView();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
