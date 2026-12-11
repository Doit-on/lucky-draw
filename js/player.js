/**
 * player.js — Stateless Player Lucky Draw Controller (Zero Local/Session History)
 * Lucky Draw 0-100 (Starter Kit Standard v2.1 — Profile A)
 */
(function (global) {
  'use strict';

  var LuckyApp = global.LuckyApp = global.LuckyApp || {};
  var Api = LuckyApp.Api;
  var Cfg = LuckyApp.Config;

  var state = {
    selectedEmployee: null, // { empId, fullName, department }
    suggestions: [],
    activeIndex: -1,
    isSpinning: false,
    pendingRequestId: null,
    maxNumber: Cfg.MAX_NUMBER_DEFAULT || 50,
    spinDurationMs: Cfg.SPIN_DURATION_DEFAULT_MS,
    gameStatus: 'OPEN',
    searchTimer: null,
    presenceTimer: null
  };

  var el = {};

  function cacheDom() {
    el.healthBadge = document.getElementById('health-badge');
    el.presenceBadge = document.getElementById('presence-badge');
    el.themeBadge = document.getElementById('theme-badge');
    el.rangeBadge = document.getElementById('range-badge');
    el.versionBanner = document.getElementById('version-banner');
    el.closedBanner = document.getElementById('closed-banner');
    el.searchInput = document.getElementById('employee-search');
    el.autocompleteBox = document.getElementById('autocomplete-box');
    el.selectedCard = document.getElementById('selected-employee-card');
    el.selectedName = document.getElementById('selected-name');
    el.selectedDept = document.getElementById('selected-dept');
    el.btnClearSelection = document.getElementById('btn-clear-selection');
    el.btnVerify = document.getElementById('btn-verify-employee');
    el.stageSection = document.getElementById('stage-section');
    el.numberDisplay = document.getElementById('number-display');
    el.spinStatusText = document.getElementById('spin-status-text');
    el.btnSpin = document.getElementById('btn-spin');
    el.resultBox = document.getElementById('result-box');
    el.resultMessage = document.getElementById('result-message');
    el.resultMeta = document.getElementById('result-meta');
    el.alertBox = document.getElementById('alert-box');
    el.alertText = document.getElementById('alert-text');
    el.btnRetryAction = document.getElementById('btn-retry-action');
    el.btnRecoverResult = document.getElementById('btn-recover-result');
  }

  function showAlert(type, message, opts) {
    el.alertBox.className = 'rounded-xl p-4 text-sm border ';
    if (type === 'error') {
      el.alertBox.className += 'bg-red-50 border-red-200 text-red-800';
    } else if (type === 'warn') {
      el.alertBox.className += 'bg-amber-50 border-amber-200 text-amber-900';
    } else {
      el.alertBox.className += 'bg-emerald-50 border-emerald-200 text-emerald-900';
    }
    el.alertText.textContent = message;
    el.btnRetryAction.classList.toggle('hidden', !(opts && opts.onRetry));
    el.btnRecoverResult.classList.toggle('hidden', !(opts && opts.showRecover));
    el.btnRetryAction.onclick = opts && opts.onRetry ? opts.onRetry : null;
    el.alertBox.classList.remove('hidden');
  }

  function hideAlert() {
    el.alertBox.classList.add('hidden');
  }

  function pingServer(isSilent) {
    if (!isSilent) {
      el.healthBadge.textContent = 'กำลังตรวจสอบระบบ...';
    }
    return Api.call(Cfg.ACTIONS.PING_HEALTH, { clientId: Api.getClientId() }).then(function (res) {
      if (!res.ok) {
        el.healthBadge.textContent = '🔴 เชื่อมต่อไม่ได้ (' + res.code + ')';
        el.healthBadge.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200';
        if (!isSilent) {
          showAlert('error', res.message + ' [' + res.code + ']', { onRetry: function () { pingServer(false); } });
        }
        return;
      }
      var d = res.data || {};
      state.spinDurationMs = Number(d.spinDurationMs) || Cfg.SPIN_DURATION_DEFAULT_MS;
      state.maxNumber = Math.max(10, Math.min(100, Number(d.maxNumber) || Cfg.MAX_NUMBER_DEFAULT || 50));
      state.gameStatus = d.gameStatus || 'OPEN';
      if (el.rangeBadge) {
        el.rangeBadge.textContent = 'หมายเลข 0 – ' + state.maxNumber + ' • สิทธิ์ 1 ท่าน / 1 ครั้ง';
      }

      el.healthBadge.textContent = d.sheetReady ? '🟢 พร้อมทำงาน' : '🟡 ระบบไม่สมบูรณ์';
      el.healthBadge.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200';
      el.presenceBadge.textContent = 'ออนไลน์ ' + Api.formatNumber(d.activeUsers || 1) + ' คน';
      el.presenceBadge.classList.remove('hidden');

      var applied = LuckyApp.Theme.apply(d.festivalTheme || 'AUTO');
      el.themeBadge.textContent = applied.label;
      el.themeBadge.classList.remove('hidden');

      el.closedBanner.classList.toggle('hidden', state.gameStatus === 'OPEN');
      if (state.gameStatus !== 'OPEN' && el.btnSpin) {
        el.btnSpin.disabled = true;
      }
      if (!isSilent) hideAlert();
    });
  }

  function fetchSuggestions(query) {
    var minChars = Cfg.AUTOCOMPLETE_MIN_CHARS || 2;
    if (!query || query.length < minChars) {
      state.suggestions = [];
      if (query && query.length > 0) {
        el.autocompleteBox.innerHTML = '<div class="p-3 text-sm text-slate-500">พิมพ์อย่างน้อย ' + minChars + ' ตัวอักษรเพื่อค้นหารายชื่อของคุณ</div>';
        el.autocompleteBox.classList.remove('hidden');
      } else {
        el.autocompleteBox.classList.add('hidden');
      }
      return;
    }

    el.autocompleteBox.innerHTML = '<div class="p-3 text-sm text-slate-500 flex items-center gap-2"><span class="spinner"></span> กำลังค้นหารายชื่อ...</div>';
    el.autocompleteBox.classList.remove('hidden');

    Api.call(Cfg.ACTIONS.SEARCH_EMPLOYEES, { query: query }).then(function (res) {
      if (!res.ok) {
        el.autocompleteBox.innerHTML = '<div class="p-3 text-sm text-red-600">' + Api.escapeHtml(res.message) + '</div>';
        return;
      }
      var list = (res.data && res.data.employees) || [];
      state.suggestions = list;
      state.activeIndex = -1;
      if (list.length === 0) {
        el.autocompleteBox.innerHTML = '<div class="p-3 text-sm text-slate-500">ไม่พบรายชื่อที่ยังไม่ใช้สิทธิ์</div>';
        return;
      }
      el.autocompleteBox.innerHTML = list.map(function (emp, idx) {
        return '<button type="button" data-idx="' + idx + '" class="autocomplete-item w-full text-left px-4 py-2.5 flex items-center justify-between gap-2 border-b border-slate-100 last:border-b-0">'
          + '<span class="font-semibold text-slate-800">' + Api.escapeHtml(emp.fullName) + '</span>'
          + '<span class="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">' + Api.escapeHtml(emp.department || '-') + '</span>'
          + '</button>';
      }).join('');
    });
  }

  function selectEmployee(emp) {
    state.selectedEmployee = emp;
    state.pendingRequestId = null;
    el.searchInput.value = emp.fullName;
    el.autocompleteBox.classList.add('hidden');
    el.selectedName.textContent = emp.fullName;
    el.selectedDept.textContent = 'แผนก: ' + (emp.department || '-') + ' (' + emp.empId + ')';
    el.selectedCard.classList.remove('hidden');
    el.resultBox.classList.add('hidden');
    hideAlert();
    verifySelectedEmployee();
  }

  function clearSelection() {
    if (state.isSpinning) return;
    state.selectedEmployee = null;
    state.pendingRequestId = null;
    el.searchInput.value = '';
    el.selectedCard.classList.add('hidden');
    el.stageSection.classList.add('hidden');
    el.resultBox.classList.add('hidden');
    el.numberDisplay.textContent = '00';
    el.numberDisplay.className = 'number-digit';
    hideAlert();
    el.searchInput.focus();
  }

  function verifySelectedEmployee() {
    var typed = el.searchInput.value.trim();
    var payload = state.selectedEmployee
      ? { empId: state.selectedEmployee.empId, fullName: state.selectedEmployee.fullName }
      : { fullName: typed };

    if (!payload.empId && !payload.fullName) {
      showAlert('warn', 'กรุณาพิมพ์หรือเลือกชื่อ-นามสกุลของคุณจากรายการแนะนำ');
      return;
    }

    el.btnVerify.disabled = true;
    el.btnVerify.textContent = 'กำลังตรวจสอบสิทธิ์...';
    hideAlert();

    Api.call(Cfg.ACTIONS.CHECK_EMPLOYEE, payload).then(function (res) {
      el.btnVerify.disabled = false;
      el.btnVerify.textContent = 'ตรวจสอบสิทธิ์';
      if (!res.ok) {
        showAlert('error', res.message + ' [' + res.code + ']', { onRetry: verifySelectedEmployee });
        return;
      }
      var d = res.data || {};
      if (!d.found) {
        el.stageSection.classList.add('hidden');
        showAlert('warn', 'ไม่พบรายชื่อในระบบผู้มีสิทธิ์ กรุณาเลือกชื่อจากรายการแนะนำ');
        return;
      }
      state.selectedEmployee = { empId: d.empId, fullName: d.fullName, department: d.department };
      el.selectedName.textContent = d.fullName;
      el.selectedDept.textContent = 'แผนก: ' + (d.department || '-') + ' (' + d.empId + ')';
      el.selectedCard.classList.remove('hidden');

      if (d.hasPlayed) {
        el.stageSection.classList.add('hidden');
        showAlert('warn', 'คุณ ' + d.fullName + ' ได้ใช้สิทธิ์เสี่ยงทายในรอบนี้ไปแล้ว');
        return;
      }

      if (d.gameStatus && d.gameStatus !== 'OPEN') {
        state.gameStatus = d.gameStatus;
        el.closedBanner.classList.remove('hidden');
        el.stageSection.classList.add('hidden');
        showAlert('warn', 'ขณะนี้ระบบปิดรับการเสี่ยงทายชั่วคราว');
        return;
      }

      el.stageSection.classList.remove('hidden');
      el.resultBox.classList.add('hidden');
      el.numberDisplay.textContent = '??';
      el.numberDisplay.className = 'number-digit';
      el.spinStatusText.textContent = 'กดปุ่มด้านล่างเพื่อเริ่มสุ่มหมายเลข 0–' + state.maxNumber;
      el.btnSpin.disabled = false;
      el.btnSpin.classList.remove('hidden');
    });
  }

  function startSpin() {
    if (state.isSpinning || !state.selectedEmployee) return;
    if (state.gameStatus !== 'OPEN') {
      showAlert('warn', 'ขณะนี้ระบบปิดรับการเสี่ยงทายชั่วคราว');
      return;
    }

    state.isSpinning = true;
    state.pendingRequestId = Api.generateUuid();
    el.btnSpin.disabled = true;
    el.btnClearSelection.disabled = true;
    el.searchInput.disabled = true;
    el.resultBox.classList.add('hidden');
    hideAlert();

    el.numberDisplay.className = 'number-digit is-rolling';
    el.spinStatusText.textContent = 'กำลังเสี่ยงทายหมายเลข 0–' + state.maxNumber + ' ...';

    var startTs = Date.now();
    var targetDuration = Math.max(2500, state.spinDurationMs || 5000);
    var rollInterval = setInterval(function () {
      var rnd = Math.floor(Math.random() * (state.maxNumber + 1));
      el.numberDisplay.textContent = String(rnd).padStart(2, '0');
    }, 65);

    var reqPayload = {
      empId: state.selectedEmployee.empId,
      requestId: state.pendingRequestId,
      clientInfo: (navigator.userAgent || '').slice(0, 150)
    };

    Api.call(Cfg.ACTIONS.SPIN_DRAW, reqPayload).then(function (res) {
      var elapsed = Date.now() - startTs;
      var waitMore = res.ok ? Math.max(0, targetDuration - elapsed) : 0;

      setTimeout(function () {
        clearInterval(rollInterval);
        state.isSpinning = false;
        el.btnClearSelection.disabled = false;
        el.searchInput.disabled = false;

        if (!res.ok) {
          el.numberDisplay.className = 'number-digit';
          el.numberDisplay.textContent = '--';
          el.spinStatusText.textContent = 'การเชื่อมต่อขัดข้องระหว่างสุ่ม';
          var isNetworkIssue = res.code === 'ERR_TIMEOUT' || res.code === 'ERR_NETWORK' || res.code === 'ERR_OFFLINE';
          showAlert('error', res.message + ' [' + res.code + ']', {
            showRecover: isNetworkIssue,
            onRetry: isNetworkIssue ? null : verifySelectedEmployee
          });
          if (!isNetworkIssue && res.code !== 'ERR_ALREADY_PLAYED' && res.code !== 'ERR_POOL_EMPTY') {
            el.btnSpin.disabled = false;
          }
          return;
        }

        revealOfficialResult(res.data);
      }, waitMore);
    });
  }

  function recoverInterruptedSpin() {
    if (!state.selectedEmployee || !state.pendingRequestId) return;
    el.btnRecoverResult.disabled = true;
    el.btnRecoverResult.textContent = 'กำลังตรวจสอบผลลัพธ์...';

    Api.call(Cfg.ACTIONS.CHECK_EMPLOYEE, {
      empId: state.selectedEmployee.empId,
      requestId: state.pendingRequestId
    }).then(function (res) {
      el.btnRecoverResult.disabled = false;
      el.btnRecoverResult.textContent = 'ตรวจสอบผลลัพธ์ของฉันอีกครั้ง';
      if (!res.ok) {
        showAlert('error', res.message + ' [' + res.code + ']', { showRecover: true });
        return;
      }
      var d = res.data || {};
      if (d.hasPlayed && d.recovered) {
        hideAlert();
        revealOfficialResult({
          drawnNumber: d.drawnNumber,
          prizeName: d.prizeName,
          fullName: d.fullName,
          playedAt: d.playedAt
        });
      } else if (!d.hasPlayed) {
        showAlert('warn', 'ยังไม่มีการบันทึกผลบนเซิร์ฟเวอร์ คุณสามารถกดปุ่มสุ่มใหม่อีกครั้งได้');
        el.btnSpin.disabled = false;
      } else {
        showAlert('warn', 'รายการของคุณถูกบันทึกในระบบแล้ว กรุณาตรวจสอบผลกับผู้ดูแลระบบ');
      }
    });
  }

  function revealOfficialResult(data) {
    var numStr = String(data.drawnNumber).padStart(2, '0');
    el.numberDisplay.textContent = numStr;
    el.numberDisplay.className = 'number-digit is-revealed';
    el.spinStatusText.textContent = 'บันทึกผลลงระบบเรียบร้อยแล้ว';
    el.btnSpin.classList.add('hidden');

    el.resultMessage.textContent = 'คุณได้เลข ' + data.drawnNumber + ' และรางวัลคือ ' + (data.prizeName || '-');
    el.resultMeta.textContent = 'ผู้รับสิทธิ์: ' + (data.fullName || '') + (data.playedAt ? ' • เวลาบันทึก: ' + data.playedAt : '');
    el.resultBox.classList.remove('hidden');
    LuckyApp.Theme.celebrate();
  }

  function bindEvents() {
    el.searchInput.addEventListener('input', function () {
      state.selectedEmployee = null;
      el.selectedCard.classList.add('hidden');
      el.stageSection.classList.add('hidden');
      clearTimeout(state.searchTimer);
      var q = el.searchInput.value.trim();
      state.searchTimer = setTimeout(function () { fetchSuggestions(q); }, 250);
    });

    el.searchInput.addEventListener('focus', function () {
      var q = el.searchInput.value.trim();
      var minChars = Cfg.AUTOCOMPLETE_MIN_CHARS || 2;
      if (!state.selectedEmployee && q.length >= minChars && state.suggestions.length > 0) {
        el.autocompleteBox.classList.remove('hidden');
      }
    });

    el.autocompleteBox.addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-idx]');
      if (!btn) return;
      var emp = state.suggestions[Number(btn.getAttribute('data-idx'))];
      if (emp) selectEmployee(emp);
    });

    document.addEventListener('click', function (ev) {
      if (!ev.target.closest('#autocomplete-wrapper')) {
        el.autocompleteBox.classList.add('hidden');
      }
    });

    el.btnClearSelection.addEventListener('click', clearSelection);
    el.btnVerify.addEventListener('click', verifySelectedEmployee);
    el.btnSpin.addEventListener('click', startSpin);
    el.btnRecoverResult.addEventListener('click', recoverInterruptedSpin);

    Api.onVersionMismatch(function (latest, current) {
      if (el.versionBanner) {
        el.versionBanner.querySelector('[data-ver-text]').textContent =
          'มีระบบเวอร์ชันใหม่ (' + latest + ' เทียบกับ ' + current + ') กรุณารีเฟรชเพื่อใช้งานล่าสุด';
        el.versionBanner.classList.remove('hidden');
      }
    });
  }

  function init() {
    Api.renderDevBannerIfNeeded();
    cacheDom();
    LuckyApp.Theme.apply('AUTO');
    bindEvents();
    pingServer(false);
    state.presenceTimer = setInterval(function () {
      if (!document.hidden) pingServer(true);
    }, Cfg.PRESENCE_INTERVAL_MS);
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
