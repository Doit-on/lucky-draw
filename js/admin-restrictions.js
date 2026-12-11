/**
 * admin-restrictions.js — Employee Management (Add Single, Edit, Delete & Excluded Prize Tiers)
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
    draftMap: {}, // empId -> Array of excluded tier strings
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
      tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center text-slate-500 text-sm">ไม่พบรายชื่อพนักงาน</td></tr>';
      return;
    }

    var tiers = state.availableTiers || [];
    tbody.innerHTML = rows.map(function (emp) {
      var curExcluded = state.draftMap[emp.empId] || [];
      var tierControls = '';

      if (tiers.length === 0) {
        tierControls = '<span class="text-xs text-slate-400">ยังไม่มีระดับรางวัล</span>';
      } else {
        tierControls = '<div class="flex flex-wrap gap-1.5">' + tiers.map(function (tier) {
          var checked = curExcluded.indexOf(tier) !== -1 ? 'checked' : '';
          var disabled = emp.hasPlayed ? 'disabled' : '';
          var labelCls = emp.hasPlayed
            ? 'opacity-50 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-500'
            : (checked ? 'bg-red-50 border-red-300 text-red-800 font-bold' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50');
          return '<label class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-xs cursor-pointer select-none ' + labelCls + '">'
            + '<input type="checkbox" ' + checked + ' ' + disabled
            + ' data-res-emp="' + Api.escapeHtml(emp.empId) + '" data-res-tier="' + Api.escapeHtml(tier) + '" class="min-h-0 h-4 w-4 accent-red-600">'
            + '<span>ห้ามได้ ' + Api.escapeHtml(tier) + '</span>'
            + '</label>';
        }).join('') + '</div>';
      }

      var statusTag = emp.hasPlayed
        ? '<span class="ml-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">เล่นแล้ว</span>'
        : '';

      var actionBtns = emp.hasPlayed
        ? '<span class="text-xs text-slate-400">ล็อก (เล่นแล้ว)</span>'
        : '<div class="flex items-center justify-center gap-1.5">'
          + '<button type="button" data-emp-edit="' + Api.escapeHtml(emp.empId) + '" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 min-h-[36px]">แก้ไข</button>'
          + '<button type="button" data-emp-del="' + Api.escapeHtml(emp.empId) + '" class="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 min-h-[36px]">ลบ</button>'
          + '</div>';

      return '<tr class="border-b border-slate-100">'
        + '<td class="p-2.5 text-xs font-mono text-slate-600 whitespace-nowrap">' + Api.escapeHtml(emp.empId) + '</td>'
        + '<td class="p-2.5 text-sm font-semibold text-slate-900">' + Api.escapeHtml(emp.fullName) + statusTag + '</td>'
        + '<td class="p-2.5 text-xs text-slate-600">' + Api.escapeHtml(emp.department) + '</td>'
        + '<td class="p-2.5">' + tierControls + '</td>'
        + '<td class="p-2.5 text-center whitespace-nowrap">' + actionBtns + '</td>'
        + '</tr>';
    }).join('');
  }

  function renderModalTierCheckboxes(selectedList) {
    var wrap = document.getElementById('emp-crud-tiers-wrap');
    if (!wrap) return;
    var tiers = state.availableTiers || [];
    if (tiers.length === 0) {
      wrap.innerHTML = '<span class="text-xs text-slate-400">ยังไม่มีระดับรางวัลในแท็บ Prizes</span>';
      return;
    }
    var sel = selectedList || [];
    wrap.innerHTML = tiers.map(function (t) {
      var chk = sel.indexOf(t) !== -1 ? 'checked' : '';
      return '<label class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">'
        + '<input type="checkbox" name="crud-excl-tier" value="' + Api.escapeHtml(t) + '" ' + chk + ' class="min-h-0 h-4 w-4 accent-red-600">'
        + '<span>ห้ามได้ ' + Api.escapeHtml(t) + '</span>'
        + '</label>';
    }).join('');
  }

  function openCrudModal(mode, emp) {
    var modal = document.getElementById('emp-crud-modal');
    var titleEl = document.getElementById('emp-crud-title');
    var modeEl = document.getElementById('emp-crud-mode');
    var idEl = document.getElementById('emp-crud-id');
    var nameEl = document.getElementById('emp-crud-name');
    var deptEl = document.getElementById('emp-crud-dept');
    var submitEl = document.getElementById('btn-emp-crud-submit');
    if (!modal) return;

    modeEl.value = mode;
    if (mode === 'EDIT' && emp) {
      titleEl.textContent = 'แก้ไขข้อมูลพนักงาน (' + emp.empId + ')';
      idEl.value = emp.empId;
      idEl.readOnly = true;
      idEl.classList.add('bg-slate-100', 'text-slate-500');
      nameEl.value = emp.fullName || '';
      deptEl.value = emp.department || '';
      submitEl.textContent = 'บันทึกการแก้ไข';
      renderModalTierCheckboxes(state.draftMap[emp.empId] || emp.excludedTiers || []);
    } else {
      titleEl.textContent = 'เพิ่มรายชื่อพนักงานใหม่ (1 คน)';
      idEl.value = '';
      idEl.readOnly = false;
      idEl.classList.remove('bg-slate-100', 'text-slate-500');
      nameEl.value = '';
      deptEl.value = '';
      submitEl.textContent = 'เพิ่มรายชื่อพนักงาน';
      renderModalTierCheckboxes([]);
    }
    modal.classList.remove('hidden');
    nameEl.focus();
  }

  function closeCrudModal() {
    var modal = document.getElementById('emp-crud-modal');
    if (modal) modal.classList.add('hidden');
  }

  function submitCrudForm(ev) {
    if (ev) ev.preventDefault();
    var mode = document.getElementById('emp-crud-mode').value;
    var empId = document.getElementById('emp-crud-id').value.trim();
    var fullName = document.getElementById('emp-crud-name').value.trim();
    var department = document.getElementById('emp-crud-dept').value.trim() || '-';
    var excludedTiers = [];
    document.querySelectorAll('#emp-crud-tiers-wrap input[name="crud-excl-tier"]:checked').forEach(function (cb) {
      excludedTiers.push(cb.value);
    });

    if (!fullName) {
      state.onToast('warn', 'กรุณากรอกชื่อ-นามสกุลพนักงาน');
      return;
    }

    var btn = document.getElementById('btn-emp-crud-submit');
    btn.disabled = true;
    btn.textContent = 'กำลังบันทึก...';

    var reqPromise = mode === 'EDIT'
      ? Api.call(Cfg.ACTIONS.UPDATE_EMPLOYEE, {
        token: state.getToken(),
        empId: empId,
        fullName: fullName,
        department: department,
        excludedTiers: excludedTiers
      })
      : Api.call(Cfg.ACTIONS.IMPORT_EMPLOYEES, {
        token: state.getToken(),
        mode: 'APPEND',
        list: [{ empId: empId, fullName: fullName, department: department, excludedTiers: excludedTiers }]
      });

    reqPromise.then(function (res) {
      btn.disabled = false;
      btn.textContent = mode === 'EDIT' ? 'บันทึกการแก้ไข' : 'เพิ่มรายชื่อพนักงาน';
      if (!res.ok) {
        state.onToast('error', res.message + ' [' + res.code + ']');
        return;
      }
      if (mode === 'ADD' && res.data && res.data.importedCount === 0) {
        state.onToast('warn', 'ไม่สามารถเพิ่มได้ เนื่องจากพบรหัสพนักงานหรือชื่อซ้ำในระบบ');
        return;
      }
      closeCrudModal();
      state.onToast('success', mode === 'EDIT' ? 'แก้ไขข้อมูลพนักงานเรียบร้อยแล้ว' : 'เพิ่มรายชื่อพนักงานใหม่เรียบร้อยแล้ว');
      if (state.onSaved) state.onSaved();
    });
  }

  function confirmDeleteEmployee(empId) {
    var emp = state.employees.find(function (e) { return e.empId === empId; });
    if (!emp || emp.hasPlayed) return;
    if (!global.confirm('ยืนยันลบรายชื่อพนักงานนี้หรือไม่?\n\nรหัส: ' + emp.empId + '\nชื่อ: ' + emp.fullName + '\nแผนก: ' + emp.department + '\n\n(ระบบจะบันทึกประวัติการลบไว้ใน System_Logs)')) {
      return;
    }

    Api.call(Cfg.ACTIONS.DELETE_EMPLOYEE, {
      token: state.getToken(),
      empId: empId
    }).then(function (res) {
      if (!res.ok) {
        state.onToast('error', res.message + ' [' + res.code + ']');
        return;
      }
      state.onToast('success', 'ลบรายชื่อ ' + emp.fullName + ' (' + emp.empId + ') เรียบร้อยแล้ว');
      if (state.onSaved) state.onSaved();
    });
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
    var btnAdd = document.getElementById('btn-open-add-emp');
    var btnCancelCrud = document.getElementById('btn-emp-crud-cancel');
    var crudForm = document.getElementById('emp-crud-form');

    if (searchEl) searchEl.addEventListener('input', renderTable);
    if (btnSave) btnSave.addEventListener('click', saveRestrictions);
    if (btnAdd) btnAdd.addEventListener('click', function () { openCrudModal('ADD', null); });
    if (btnCancelCrud) btnCancelCrud.addEventListener('click', closeCrudModal);
    if (crudForm) crudForm.addEventListener('submit', submitCrudForm);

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

      tbody.addEventListener('click', function (ev) {
        var editBtn = ev.target.closest('button[data-emp-edit]');
        if (editBtn) {
          var eid = editBtn.getAttribute('data-emp-edit');
          var emp = state.employees.find(function (e) { return e.empId === eid; });
          if (emp && !emp.hasPlayed) openCrudModal('EDIT', emp);
          return;
        }
        var delBtn = ev.target.closest('button[data-emp-del]');
        if (delBtn) {
          confirmDeleteEmployee(delBtn.getAttribute('data-emp-del'));
        }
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
