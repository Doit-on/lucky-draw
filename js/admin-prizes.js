/**
 * admin-prizes.js — Prize Quota Settings, Auto-Assign 0-100 & Number Mappings Module
 * Lucky Draw 0-100 (Starter Kit Standard v2.1 — Profile A)
 */
(function (global) {
  'use strict';

  var LuckyApp = global.LuckyApp = global.LuckyApp || {};
  var Api = LuckyApp.Api;
  var Cfg = LuckyApp.Config;

  var state = {
    prizeGroups: [],   // [{ prizeTier, prizeName, quota }]
    prizeMappings: [], // [{ id, numberValue, prizeName, prizeTier, isDrawn, drawnByEmpId }]
    totalEmployees: 0,
    maxNumber: Cfg.MAX_NUMBER_DEFAULT || 50,
    roundStarted: false,
    getToken: null,
    onDirty: null,
    onSaved: null,
    onToast: null
  };

  function parseAmountFromName(name) {
    var s = String(name || '');
    var m = s.match(/(\d{1,3}(?:,\d{3})+|\d+)\s*บาท/);
    if (m) return Number(m[1].replace(/,/g, ''));
    var nums = s.match(/(\d{1,3}(?:,\d{3})+|\d{2,})/g);
    return nums ? Number(nums[nums.length - 1].replace(/,/g, '')) : 0;
  }

  function groupPrizesFromMappings(mappings) {
    var map = {};
    var order = [];
    (mappings || []).forEach(function (p) {
      var key = (p.prizeTier || '') + '||' + (p.prizeName || '');
      if (!map[key]) {
        map[key] = { prizeTier: p.prizeTier || '', prizeName: p.prizeName || '', quota: 0 };
        order.push(map[key]);
      }
      map[key].quota += 1;
    });
    return order;
  }

  function renderQuotaValidator() {
    var box = document.getElementById('quota-validator-box');
    if (!box) return;
    var totalSlots = 0;
    var totalBudget = 0;
    state.prizeGroups.forEach(function (g) {
      var q = Math.max(0, parseInt(g.quota, 10) || 0);
      totalSlots += q;
      totalBudget += q * parseAmountFromName(g.prizeName);
    });

    var empCount = state.totalEmployees;
    var maxSlots = state.maxNumber + 1;
    var cls = 'bg-emerald-50 border-emerald-200 text-emerald-900';
    var msg = 'โควตารางวัลรวมตรงกับจำนวนพนักงาน (' + Api.formatNumber(totalSlots) + ' / ' + Api.formatNumber(empCount) + ' สิทธิ์)';

    if (totalSlots > maxSlots) {
      cls = 'bg-red-50 border-red-200 text-red-800';
      msg = 'จำนวนรางวัลรวม (' + Api.formatNumber(totalSlots) + ') เกินขีดจำกัดเลข 0–' + state.maxNumber + ' (สูงสุด ' + maxSlots + ' สิทธิ์)';
    } else if (totalSlots === 0) {
      cls = 'bg-amber-50 border-amber-200 text-amber-900';
      msg = 'ยังไม่ได้กำหนดรายการรางวัล กรุณาเพิ่มประเภทของรางวัล';
    } else if (empCount > 0 && totalSlots !== empCount) {
      cls = 'bg-amber-50 border-amber-200 text-amber-900';
      msg = 'แจ้งเตือน: จำนวนรางวัลรวม (' + Api.formatNumber(totalSlots) + ' สิทธิ์) ไม่เท่ากับจำนวนพนักงาน (' + Api.formatNumber(empCount) + ' คน)';
    }

    box.className = 'rounded-xl border p-3.5 text-sm flex flex-wrap items-center justify-between gap-2 ' + cls;
    box.innerHTML = '<span class="font-semibold">' + Api.escapeHtml(msg) + '</span>'
      + '<span class="font-extrabold">งบประมาณรวม: ' + Api.escapeHtml(Api.formatCurrency(totalBudget)) + '</span>';
  }

  function renderQuotaRows() {
    var tbody = document.getElementById('prize-quota-tbody');
    if (!tbody) return;
    if (state.prizeGroups.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center text-slate-500 text-sm">ยังไม่มีประเภทรางวัล กด "+ เพิ่มประเภทรางวัล" เพื่อเริ่มต้น</td></tr>';
      renderQuotaValidator();
      return;
    }

    tbody.innerHTML = state.prizeGroups.map(function (g, idx) {
      var unitAmt = parseAmountFromName(g.prizeName);
      var subTotal = unitAmt * (parseInt(g.quota, 10) || 0);
      return '<tr class="border-b border-slate-100">'
        + '<td class="p-2"><input type="text" data-q-field="prizeTier" data-q-idx="' + idx + '" value="' + Api.escapeHtml(g.prizeTier) + '" placeholder="เช่น รางวัลที่ 1" class="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"></td>'
        + '<td class="p-2"><input type="text" data-q-field="prizeName" data-q-idx="' + idx + '" value="' + Api.escapeHtml(g.prizeName) + '" placeholder="เช่น รางวัลเงินสด 1,000 บาท" class="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"></td>'
        + '<td class="p-2 w-28"><input type="number" min="1" max="' + (state.maxNumber + 1) + '" data-q-field="quota" data-q-idx="' + idx + '" value="' + Api.escapeHtml(g.quota) + '" class="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-right font-semibold"></td>'
        + '<td class="p-2 text-right text-sm font-semibold text-slate-700 whitespace-nowrap">' + Api.escapeHtml(Api.formatCurrency(subTotal)) + '</td>'
        + '<td class="p-2 text-center"><button type="button" data-q-del="' + idx + '" class="px-3 py-1.5 rounded-lg text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100">ลบ</button></td>'
        + '</tr>';
    }).join('');
    renderQuotaValidator();
  }

  function renderMappingRows() {
    var tbody = document.getElementById('prize-mapping-tbody');
    if (!tbody) return;
    if (state.prizeMappings.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center text-slate-500 text-sm">ยังไม่มีรายการจับคู่เลข 0–100</td></tr>';
      return;
    }

    tbody.innerHTML = state.prizeMappings.map(function (p, idx) {
      var disabledAttr = state.roundStarted ? 'disabled' : '';
      var statusBadge = p.isDrawn
        ? '<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">ออกแล้ว (' + Api.escapeHtml(p.drawnByEmpId || '-') + ')</span>'
        : '<span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">รอสุ่ม</span>';
      return '<tr class="border-b border-slate-100">'
        + '<td class="p-2 text-xs text-slate-500 font-mono">' + Api.escapeHtml(p.id || ('PRZ-' + (idx + 1))) + '</td>'
        + '<td class="p-2 w-24"><input type="number" min="0" max="' + state.maxNumber + '" ' + disabledAttr + ' data-m-field="numberValue" data-m-idx="' + idx + '" value="' + Api.escapeHtml(p.numberValue) + '" class="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-bold text-center"></td>'
        + '<td class="p-2"><input type="text" ' + disabledAttr + ' data-m-field="prizeTier" data-m-idx="' + idx + '" value="' + Api.escapeHtml(p.prizeTier) + '" class="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"></td>'
        + '<td class="p-2"><input type="text" ' + disabledAttr + ' data-m-field="prizeName" data-m-idx="' + idx + '" value="' + Api.escapeHtml(p.prizeName) + '" class="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"></td>'
        + '<td class="p-2 text-center whitespace-nowrap">' + statusBadge + '</td>'
        + '</tr>';
    }).join('');
  }

  function saveAutoAssign() {
    if (state.roundStarted) {
      state.onToast('error', 'ไม่สามารถปรับโควตารางวัลระหว่างรอบที่มีผู้เล่นแล้ว กรุณารีเซ็ตรอบก่อน');
      return;
    }
    var clean = state.prizeGroups.map(function (g) {
      return {
        prizeTier: String(g.prizeTier || '').trim(),
        prizeName: String(g.prizeName || '').trim(),
        quota: parseInt(g.quota, 10) || 0
      };
    }).filter(function (g) { return g.prizeName && g.quota > 0; });

    if (clean.length === 0) {
      state.onToast('warn', 'กรุณากรอกชื่อรางวัลและจำนวนสิทธิ์อย่างน้อย 1 รายการ');
      return;
    }

    var btn = document.getElementById('btn-auto-assign-prizes');
    btn.disabled = true;
    btn.textContent = 'กำลังสุ่มจับคู่เลข 0–' + state.maxNumber + '...';

    Api.call(Cfg.ACTIONS.SAVE_PRIZE_SETTINGS, {
      token: state.getToken(),
      prizeConfigs: clean,
      autoAssign: true
    }).then(function (res) {
      btn.disabled = false;
      btn.textContent = 'สุ่มจับคู่เลข 0–' + state.maxNumber + ' อัตโนมัติและบันทึก';
      if (!res.ok) {
        state.onToast('error', res.message + ' [' + res.code + ']');
        return;
      }
      state.onToast('success', 'บันทึกโควตาและสุ่มเลข 0–' + state.maxNumber + ' จำนวน ' + Api.formatNumber(res.data.totalPrizes) + ' สิทธิ์เรียบร้อย');
      if (state.onSaved) state.onSaved();
    });
  }

  function saveManualMappings() {
    if (state.roundStarted) {
      state.onToast('error', 'ไม่สามารถแก้ไขตารางเลขรางวัลระหว่างรอบที่มีผู้เล่นแล้ว กรุณารีเซ็ตรอบก่อน');
      return;
    }
    var btn = document.getElementById('btn-save-prize-mappings');
    btn.disabled = true;
    btn.textContent = 'กำลังบันทึก...';

    Api.call(Cfg.ACTIONS.SAVE_PRIZE_MAPPINGS, {
      token: state.getToken(),
      prizes: state.prizeMappings
    }).then(function (res) {
      btn.disabled = false;
      btn.textContent = 'บันทึกการแก้ไขเลขรายตัว';
      if (!res.ok) {
        state.onToast('error', res.message + ' [' + res.code + ']');
        return;
      }
      state.onToast('success', 'บันทึกตารางจับคู่เลขรางวัล (' + Api.formatNumber(res.data.savedCount) + ' รายการ) สำเร็จ');
      if (state.onSaved) state.onSaved();
    });
  }

  function bindEvents() {
    var quotaBody = document.getElementById('prize-quota-tbody');
    var mapBody = document.getElementById('prize-mapping-tbody');
    var btnAdd = document.getElementById('btn-add-prize-tier');
    var btnAuto = document.getElementById('btn-auto-assign-prizes');
    var btnSaveMap = document.getElementById('btn-save-prize-mappings');

    if (btnAdd) {
      btnAdd.addEventListener('click', function () {
        state.prizeGroups.push({ prizeTier: '', prizeName: '', quota: 1 });
        renderQuotaRows();
        if (state.onDirty) state.onDirty(true);
      });
    }
    if (btnAuto) btnAuto.addEventListener('click', saveAutoAssign);
    if (btnSaveMap) btnSaveMap.addEventListener('click', saveManualMappings);

    if (quotaBody) {
      quotaBody.addEventListener('input', function (ev) {
        var field = ev.target.getAttribute('data-q-field');
        var idx = Number(ev.target.getAttribute('data-q-idx'));
        if (!field || isNaN(idx) || !state.prizeGroups[idx]) return;
        state.prizeGroups[idx][field] = field === 'quota' ? Number(ev.target.value) : ev.target.value;
        renderQuotaValidator();
        if (state.onDirty) state.onDirty(true);
      });
      quotaBody.addEventListener('click', function (ev) {
        var delIdx = ev.target.getAttribute('data-q-del');
        if (delIdx === null) return;
        state.prizeGroups.splice(Number(delIdx), 1);
        renderQuotaRows();
        if (state.onDirty) state.onDirty(true);
      });
    }

    if (mapBody) {
      mapBody.addEventListener('input', function (ev) {
        var field = ev.target.getAttribute('data-m-field');
        var idx = Number(ev.target.getAttribute('data-m-idx'));
        if (!field || isNaN(idx) || !state.prizeMappings[idx]) return;
        state.prizeMappings[idx][field] = field === 'numberValue' ? Number(ev.target.value) : ev.target.value;
        if (state.onDirty) state.onDirty(true);
      });
    }
  }

  function setData(prizes, totalEmployees, playedCount, maxNumber) {
    state.prizeMappings = (prizes || []).map(function (p) { return Object.assign({}, p); });
    state.prizeGroups = groupPrizesFromMappings(state.prizeMappings);
    state.totalEmployees = Number(totalEmployees) || 0;
    state.maxNumber = Math.max(10, Math.min(100, Number(maxNumber) || Cfg.MAX_NUMBER_DEFAULT || 50));
    state.roundStarted = Number(playedCount) > 0;

    var lockNote = document.getElementById('prize-lock-notice');
    if (lockNote) lockNote.classList.toggle('hidden', !state.roundStarted);
    var btnAuto = document.getElementById('btn-auto-assign-prizes');
    if (btnAuto) btnAuto.textContent = 'สุ่มจับคู่เลข 0–' + state.maxNumber + ' อัตโนมัติและบันทึก';
    renderQuotaRows();
    renderMappingRows();
  }

  function init(opts) {
    state.getToken = opts.getToken;
    state.onDirty = opts.onDirty;
    state.onSaved = opts.onSaved;
    state.onToast = opts.onToast;
    bindEvents();
  }

  LuckyApp.AdminPrizes = {
    init: init,
    setData: setData
  };
})(window);
