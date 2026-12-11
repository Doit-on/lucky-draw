/**
 * admin-restrictions.js — Per-Employee Excluded Prize Tiers Editor & Feasibility Check
 * Lucky Draw 0-50 (Starter Kit Standard v2.1 — Profile A)
 */
(function (global) {
  'use strict';

  var LuckyApp = global.LuckyApp = global.LuckyApp || {};
  var Api = LuckyApp.Api;
  var Cfg = LuckyApp.Config;

  var state = {
    employees: [],
    availableTiers: [],
    restrictionCheck: null,
    draftMap: {}, // empId -> Set/Array of excluded tier strings
    getToken: null,
    onDirty: null,
    onSaved: null,
    onToast: null
  };

  function renderFeasibilityBox() {
    var box = document.getElementById('restriction-feasibility-box');
    if (!box) return;
    var chk = state.restrictionCheck;
    if (!chk) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    if (chk.feasible) {
      box.className = 'rounded-xl border p-3.5 text-sm bg-emerald-50 border-emerald-200 text-emerald-900 flex flex-wrap items-center justify-between gap-2';
      box.innerHTML = '<span class="font-semibold">โควตารางวัลและข้อจำกัดสิทธิ์สมดุล (Smart Reservation พร้อมทำงานอัตโนมัติ)</span>'
        + '<span class="text-xs font-bold">มีข้อจำกัดสิทธิ์: ' + Api.formatNumber(chk.restrictedCount || 0) + ' คน</span>';
    } else {
      box.className = 'rounded-xl border p-3.5 text-sm bg-red-50 border-red-200 text-red-800 flex flex-wrap items-center justify-between gap-2';
      box.innerHTML = '<span class="font-bold">คำเตือน: โควตารางวัลที่อนุญาตไม่เพียงพอ (จับคู่ได้สูงสุด '
        + Api.formatNumber(chk.maxMatchable) + ' / ' + Api.formatNumber(chk.unplayedCount)
        + ' คนที่ยังไม่เล่น) กรุณาเพิ่มรางวัลในระดับที่อนุญาตหรือลดข้อจำกัด</span>';
    }
  }

  function renderTable() {
    var tbody = document.getElementById('emp-restrictions-tbody');
    var searchEl = document.getElementById('emp-restriction-search');
    if (!tbody) return;

    var q = (searchEl ? searchEl.value : '').trim().toLowerCase();
    var rows = state.employees.filter(function (e) {
      if (!q) return true;
      return (e.empId + ' ' + e.fullName + ' ' + e.department).toLowerCase().indexOf(q) !== -1;
    });

    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="p-4 text-center text-slate-500 text-sm">ไม่พบรายชื่อพนักงาน</td></tr>';
      return;
    }

    var tiers = state.availableTiers || [];
    tbody.innerHTML = rows.map(function (emp) {
      var curExcluded = state.draftMap[emp.empId] || [];
      var tierControls = '';

      if (tiers.length === 0) {
        tierControls = '<span class="text-xs text-slate-400">ยังไม่มีระดับรางวัลในแท็บ Prizes</span>';
      } else {
        tierControls = '<div class="flex flex-wrap gap-2">' + tiers.map(function (tier) {
          var checked = curExcluded.indexOf(tier) !== -1 ? 'checked' : '';
          var disabled = emp.hasPlayed ? 'disabled' : '';
          var labelCls = emp.hasPlayed
            ? 'opacity-50 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-500'
            : (checked ? 'bg-red-50 border-red-300 text-red-800 font-bold' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50');
          return '<label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs cursor-pointer select-none ' + labelCls + '">'
            + '<input type="checkbox" ' + checked + ' ' + disabled
            + ' data-res-emp="' + Api.escapeHtml(emp.empId) + '" data-res-tier="' + Api.escapeHtml(tier) + '" class="min-h-0 h-4 w-4 accent-red-600">'
            + '<span>ห้ามได้ ' + Api.escapeHtml(tier) + '</span>'
            + '</label>';
        }).join('') + '</div>';
      }

      var statusTag = emp.hasPlayed
        ? '<span class="ml-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">เล่นแล้ว</span>'
        : '';

      return '<tr class="border-b border-slate-100">'
        + '<td class="p-2.5 text-xs font-mono text-slate-600 whitespace-nowrap">' + Api.escapeHtml(emp.empId) + '</td>'
        + '<td class="p-2.5 text-sm font-semibold text-slate-900">' + Api.escapeHtml(emp.fullName) + statusTag + '</td>'
        + '<td class="p-2.5 text-xs text-slate-600">' + Api.escapeHtml(emp.department) + '</td>'
        + '<td class="p-2.5">' + tierControls + '</td>'
        + '</tr>';
    }).join('');
  }

  function saveRestrictions() {
    var updates = [];
    state.employees.forEach(function (emp) {
      if (emp.hasPlayed) return;
      updates.push({
        empId: emp.empId,
        excludedTiers: state.draftMap[emp.empId] || []
      });
    });

    if (updates.length === 0) {
      state.onToast('warn', 'ไม่มีพนักงานที่ยังไม่เล่นสำหรับบันทึกข้อจำกัด');
      return;
    }

    var btn = document.getElementById('btn-save-restrictions');
    btn.disabled = true;
    btn.textContent = 'กำลังบันทึกข้อจำกัดสิทธิ์...';

    Api.call(Cfg.ACTIONS.UPDATE_EMPLOYEE_RESTRICTIONS, {
      token: state.getToken(),
      updates: updates
    }).then(function (res) {
      btn.disabled = false;
      btn.textContent = 'บันทึกข้อจำกัดสิทธิ์รางวัล';
      if (!res.ok) {
        state.onToast('error', res.message + ' [' + res.code + ']');
        return;
      }
      state.onToast('success', 'บันทึกข้อจำกัดสิทธิ์รางวัลสำเร็จ (' + Api.formatNumber(res.data.updatedCount) + ' คน)');
      if (state.onSaved) state.onSaved();
    });
  }

  function bindEvents() {
    var tbody = document.getElementById('emp-restrictions-tbody');
    var searchEl = document.getElementById('emp-restriction-search');
    var btnSave = document.getElementById('btn-save-restrictions');

    if (searchEl) searchEl.addEventListener('input', renderTable);
    if (btnSave) btnSave.addEventListener('click', saveRestrictions);

    if (tbody) {
      tbody.addEventListener('change', function (ev) {
        var empId = ev.target.getAttribute('data-res-emp');
        var tier = ev.target.getAttribute('data-res-tier');
        if (!empId || !tier) return;
        var list = (state.draftMap[empId] || []).slice();
        var idx = list.indexOf(tier);
        if (ev.target.checked && idx === -1) list.push(tier);
        else if (!ev.target.checked && idx !== -1) list.splice(idx, 1);
        state.draftMap[empId] = list;
        if (state.onDirty) state.onDirty(true);
        renderTable();
      });
    }
  }

  function setData(records, availableTiers, restrictionCheck) {
    state.employees = (records || []).slice();
    state.availableTiers = (availableTiers || []).slice();
    state.restrictionCheck = restrictionCheck || null;
    state.draftMap = {};
    state.employees.forEach(function (e) {
      state.draftMap[e.empId] = Array.isArray(e.excludedTiers) ? e.excludedTiers.slice() : [];
    });
    renderFeasibilityBox();
    renderTable();
  }

  function init(opts) {
    state.getToken = opts.getToken;
    state.onDirty = opts.onDirty;
    state.onSaved = opts.onSaved;
    state.onToast = opts.onToast;
    bindEvents();
  }

  LuckyApp.AdminRestrictions = {
    init: init,
    setData: setData
  };
})(window);
