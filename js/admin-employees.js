/**
 * admin-employees.js — Employee Excel/CSV Upload, Template Generator, Preview & Import
 * Lucky Draw 0-100 / 0-50 (Starter Kit Standard v2.1 — Profile A)
 */
(function (global) {
  'use strict';

  var LuckyApp = global.LuckyApp = global.LuckyApp || {};
  var Api = LuckyApp.Api;
  var Cfg = LuckyApp.Config;

  var state = {
    parsedList: [], // [{ empId, fullName, department }]
    roundStarted: false,
    getToken: null,
    onSaved: null,
    onToast: null
  };

  function cleanCell(v) {
    return String(v === null || v === undefined ? '' : v).trim().replace(/\s+/g, ' ');
  }

  function detectHeaderRow(aoa) {
    if (!aoa || aoa.length === 0) return { hasHeader: false, idIdx: 0, nameIdx: 1, deptIdx: 2, exclIdx: 3 };
    var first = aoa[0].map(function (c) { return cleanCell(c).toLowerCase(); });
    var idIdx = -1;
    var nameIdx = -1;
    var deptIdx = -1;
    var exclIdx = -1;

    first.forEach(function (h, idx) {
      if (/^(รหัส|emp|id|employee_id|emp_id)/.test(h)) idIdx = idx;
      else if (/(ชื่อ|name|full_name|fullname)/.test(h)) nameIdx = idx;
      else if (/(แผนก|สังกัด|ฝ่าย|dept|department)/.test(h)) deptIdx = idx;
      else if (/(ห้าม|จำกัด|exclud|restrict|tier)/.test(h)) exclIdx = idx;
    });

    if (nameIdx !== -1) {
      return { hasHeader: true, idIdx: idIdx, nameIdx: nameIdx, deptIdx: deptIdx, exclIdx: exclIdx };
    }
    // Positional fallback: 4+ cols => id, name, dept, excluded; 3 cols => id, name, dept; 2 cols => name, dept
    var cols = first.length;
    if (cols >= 4) return { hasHeader: false, idIdx: 0, nameIdx: 1, deptIdx: 2, exclIdx: 3 };
    if (cols === 3) return { hasHeader: false, idIdx: 0, nameIdx: 1, deptIdx: 2, exclIdx: -1 };
    if (cols === 2) return { hasHeader: false, idIdx: -1, nameIdx: 0, deptIdx: 1, exclIdx: -1 };
    return { hasHeader: false, idIdx: -1, nameIdx: 0, deptIdx: -1, exclIdx: -1 };
  }

  function mapRowsToEmployees(aoa) {
    var nonEmpty = (aoa || []).filter(function (row) {
      return Array.isArray(row) && row.some(function (c) { return cleanCell(c) !== ''; });
    });
    if (nonEmpty.length === 0) return [];

    var map = detectHeaderRow(nonEmpty);
    var start = map.hasHeader ? 1 : 0;
    var out = [];

    for (var i = start; i < nonEmpty.length; i++) {
      var r = nonEmpty[i];
      var fullName = map.nameIdx >= 0 ? cleanCell(r[map.nameIdx]) : '';
      if (!fullName) continue;
      var exclRaw = map.exclIdx >= 0 ? cleanCell(r[map.exclIdx]) : '';
      out.push({
        empId: map.idIdx >= 0 ? cleanCell(r[map.idIdx]) : '',
        fullName: fullName,
        department: map.deptIdx >= 0 ? (cleanCell(r[map.deptIdx]) || '-') : '-',
        excludedTiers: exclRaw ? exclRaw.split(/[,;|]/).map(cleanCell).filter(Boolean) : []
      });
    }
    return out;
  }

  function parseCsvFallback(text) {
    var cleanText = String(text || '').replace(/^\uFEFF/, '');
    var lines = cleanText.split(/\r?\n/).filter(function (l) { return l.trim() !== ''; });
    return lines.map(function (line) {
      var cols = [];
      var cur = '';
      var inQuotes = false;
      for (var i = 0; i < line.length; i++) {
        var ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
          else inQuotes = !inQuotes;
        } else if ((ch === ',' || ch === '\t') && !inQuotes) {
          cols.push(cur);
          cur = '';
        } else {
          cur += ch;
        }
      }
      cols.push(cur);
      return cols;
    });
  }

  function renderPreview() {
    var wrap = document.getElementById('emp-upload-preview');
    var summary = document.getElementById('emp-preview-summary');
    var tbody = document.getElementById('emp-preview-tbody');
    var btnImport = document.getElementById('btn-import-employees');
    if (!wrap || !tbody) return;

    if (state.parsedList.length === 0) {
      wrap.classList.add('hidden');
      if (btnImport) btnImport.textContent = 'นำเข้ารายชื่อพนักงาน';
      return;
    }

    wrap.classList.remove('hidden');
    var previewRows = state.parsedList.slice(0, 15);
    summary.textContent = 'ตรวจพบรายชื่อพร้อมนำเข้าทั้งหมด ' + Api.formatNumber(state.parsedList.length) + ' คน'
      + (state.parsedList.length > 15 ? ' (แสดงตัวอย่าง 15 รายการแรก)' : '');
    if (btnImport) {
      btnImport.textContent = 'ยืนยันนำเข้ารายชื่อ (' + Api.formatNumber(state.parsedList.length) + ' คน)';
    }

    tbody.innerHTML = previewRows.map(function (emp, idx) {
      var exclTxt = emp.excludedTiers && emp.excludedTiers.length > 0
        ? '<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-200">ห้าม: ' + Api.escapeHtml(emp.excludedTiers.join(', ')) + '</span>'
        : '<span class="text-xs text-slate-400">ทุกรางวัล</span>';
      return '<tr class="border-b border-slate-100">'
        + '<td class="p-2 text-center text-xs text-slate-500">' + (idx + 1) + '</td>'
        + '<td class="p-2 text-xs font-mono text-slate-600">' + Api.escapeHtml(emp.empId || '(สร้างอัตโนมัติ)') + '</td>'
        + '<td class="p-2 text-sm font-semibold text-slate-900">' + Api.escapeHtml(emp.fullName) + '</td>'
        + '<td class="p-2 text-sm text-slate-600">' + Api.escapeHtml(emp.department) + '</td>'
        + '<td class="p-2">' + exclTxt + '</td>'
        + '</tr>';
    }).join('');
  }

  function handleFileChange(ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    var nameLower = file.name.toLowerCase();
    var reader = new FileReader();

    reader.onload = function (e) {
      try {
        var aoa = [];
        if (nameLower.endsWith('.csv') && typeof global.XLSX === 'undefined') {
          aoa = parseCsvFallback(e.target.result);
        } else if (typeof global.XLSX !== 'undefined') {
          var wb = global.XLSX.read(e.target.result, { type: nameLower.endsWith('.csv') ? 'string' : 'array' });
          var firstSheet = wb.Sheets[wb.SheetNames[0]];
          aoa = global.XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
        } else {
          state.onToast('error', 'ไม่สามารถอ่านไฟล์ Excel ได้ขณะออฟไลน์ กรุณาใช้ไฟล์ .csv หรือวางข้อความ');
          return;
        }
        state.parsedList = mapRowsToEmployees(aoa);
        if (state.parsedList.length === 0) {
          state.onToast('warn', 'ไม่พบข้อมูลรายชื่อในไฟล์ กรุณาตรวจสอบคอลัมน์ตามไฟล์แม่แบบ');
        } else {
          state.onToast('success', 'อ่านไฟล์ ' + file.name + ' สำเร็จ (' + Api.formatNumber(state.parsedList.length) + ' คน) — กรุณาตรวจสอบตัวอย่างก่อนกดนำเข้า');
        }
        renderPreview();
      } catch (err) {
        state.onToast('error', 'อ่านไฟล์ไม่สำเร็จ: ' + (err.message || err));
      }
    };

    if (nameLower.endsWith('.csv')) reader.readAsText(file, 'UTF-8');
    else reader.readAsArrayBuffer(file);
  }

  function parseTextareaInput() {
    var txtEl = document.getElementById('emp-import-text');
    var raw = txtEl ? txtEl.value.trim() : '';
    if (!raw) return [];
    var aoa = parseCsvFallback(raw);
    return mapRowsToEmployees(aoa);
  }

  function downloadTemplate() {
    var headers = ['รหัสพนักงาน', 'ชื่อ-นามสกุล', 'แผนก', 'รางวัลที่ห้ามได้ (ไม่บังคับ)'];
    var sample = [
      ['EMP-001', 'นายตัวอย่าง ทดสอบ', 'บริหาร', ''],
      ['EMP-002', 'นางสาวสมหญิง ใจดี', 'บัญชี', 'รางวัลที่ 1, รางวัลที่ 2']
    ];
    if (typeof global.XLSX !== 'undefined') {
      var ws = global.XLSX.utils.aoa_to_sheet([headers].concat(sample));
      ws['!cols'] = [{ wch: 15 }, { wch: 28 }, { wch: 22 }, { wch: 30 }];
      var wb = global.XLSX.utils.book_new();
      global.XLSX.utils.book_append_sheet(wb, ws, 'Employees_Template');
      global.XLSX.writeFile(wb, 'employee-import-template.xlsx');
    } else {
      Api.exportCsvBom('employee-import-template.csv', headers, sample);
    }
  }

  function submitImport() {
    var list = state.parsedList.length > 0 ? state.parsedList : parseTextareaInput();
    if (list.length === 0) {
      state.onToast('warn', 'กรุณาอัปโหลดไฟล์ Excel/CSV หรือวางรายชื่อพนักงานก่อนนำเข้า');
      return;
    }

    var modeEl = document.getElementById('emp-import-mode');
    var mode = modeEl ? modeEl.value : 'APPEND';
    if (mode === 'REPLACE') {
      if (state.roundStarted) {
        state.onToast('error', 'ไม่สามารถแทนที่รายชื่อทั้งหมดได้เนื่องจากมีพนักงานเริ่มเสี่ยงทายแล้ว กรุณารีเซ็ตรอบก่อน');
        return;
      }
      if (!global.confirm('ยืนยันแทนที่รายชื่อพนักงานทั้งหมดด้วยชุดใหม่จำนวน ' + list.length + ' คน?\n(ระบบจะสร้างแท็บสำรอง BKP_EMP_IMPORT อัตโนมัติก่อนแทนที่)')) {
        return;
      }
    }

    var btn = document.getElementById('btn-import-employees');
    btn.disabled = true;
    btn.textContent = 'กำลังนำเข้ารายชื่อ...';

    Api.call(Cfg.ACTIONS.IMPORT_EMPLOYEES, {
      token: state.getToken(),
      list: list,
      mode: mode
    }).then(function (res) {
      btn.disabled = false;
      btn.textContent = 'นำเข้ารายชื่อพนักงาน';
      if (!res.ok) {
        state.onToast('error', res.message + ' [' + res.code + ']');
        return;
      }
      state.parsedList = [];
      var fileEl = document.getElementById('emp-file-input');
      var txtEl = document.getElementById('emp-import-text');
      if (fileEl) fileEl.value = '';
      if (txtEl) txtEl.value = '';
      renderPreview();

      var extra = res.data.backupSheetName ? ' (สำรองเดิมที่แท็บ ' + res.data.backupSheetName + ')' : '';
      state.onToast('success', 'นำเข้าสำเร็จ ' + Api.formatNumber(res.data.importedCount) + ' คน (ข้ามซ้ำ ' + Api.formatNumber(res.data.skippedCount) + ' คน)' + extra);
      if (state.onSaved) state.onSaved();
    });
  }

  function bindEvents() {
    var fileInput = document.getElementById('emp-file-input');
    var btnTemplate = document.getElementById('btn-download-emp-template');
    var btnImport = document.getElementById('btn-import-employees');
    var btnClear = document.getElementById('btn-clear-emp-preview');

    if (fileInput) fileInput.addEventListener('change', handleFileChange);
    if (btnTemplate) btnTemplate.addEventListener('click', downloadTemplate);
    if (btnImport) btnImport.addEventListener('click', submitImport);
    if (btnClear) {
      btnClear.addEventListener('click', function () {
        state.parsedList = [];
        if (fileInput) fileInput.value = '';
        renderPreview();
      });
    }
  }

  function init(opts) {
    state.getToken = opts.getToken;
    state.onSaved = opts.onSaved;
    state.onToast = opts.onToast;
    bindEvents();
  }

  function setRoundState(playedCount) {
    state.roundStarted = Number(playedCount) > 0;
  }

  LuckyApp.AdminEmployees = {
    init: init,
    setRoundState: setRoundState
  };
})(window);
