/**
 * AdminDataService.gs — Prize Mappings, Quota Auto-Assign 0-100 & Employee Import
 * Lucky Draw 0-100 (Starter Kit Standard v2.1 — Profile A)
 */

function hasAnyEmployeePlayed_() {
  var empTable = readTable_(SHEET_NAMES_.EMPLOYEES);
  return empTable.rows.some(function (r) { return toBool_(r.has_played); });
}

function writePrizesRows_(prizeSh, items) {
  var now = nowIsoBkk_();
  var lastRow = prizeSh.getLastRow();
  if (lastRow > 1) {
    prizeSh.getRange(2, 1, lastRow - 1, Math.max(9, prizeSh.getLastColumn())).clearContent();
  }
  if (items.length === 0) return;
  var rows = items.map(function (item, idx) {
    var id = item.id || ('PRZ-' + ('000' + (idx + 1)).slice(-3));
    return [
      asTextCell_(id),
      Number(item.numberValue),
      String(item.prizeName || '').trim(),
      String(item.prizeTier || '').trim(),
      false,
      '',
      '',
      asTextCell_(now),
      asTextCell_(now)
    ];
  });
  prizeSh.getRange(2, 1, rows.length, 9).setValues(rows);
}

function handleSavePrizeMappings_(payload) {
  if (!isValidAdminToken_(payload && payload.token)) {
    return errResponse_('ERR_UNAUTHORIZED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบผู้ดูแลใหม่');
  }
  var list = payload && Array.isArray(payload.prizes) ? payload.prizes : null;
  if (!list) return errResponse_('ERR_INVALID_INPUT', 'รูปแบบรายการรางวัลไม่ถูกต้อง');

  var cfgPre = readConfigMap_();
  var maxNum = cfgPre.max_number || 50;
  var seenNums = {};
  for (var i = 0; i < list.length; i++) {
    var num = Number(list[i].numberValue);
    if (!Number.isInteger(num) || num < 0 || num > maxNum) {
      return errResponse_('ERR_INVALID_NUMBER', 'หมายเลขรางวัลต้องเป็นจำนวนเต็ม 0–' + maxNum + ' เท่านั้น');
    }
    if (seenNums[num]) {
      return errResponse_('ERR_DUPLICATE_NUMBER', 'พบหมายเลขรางวัลซ้ำกัน: ' + num);
    }
    seenNums[num] = true;
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS_)) {
    return errResponse_('ERR_SERVER_BUSY', 'ระบบกำลังทำงาน กรุณาลองใหม่');
  }
  try {
    if (hasAnyEmployeePlayed_()) {
      return errResponse_('ERR_ROUND_IN_PROGRESS', 'ไม่สามารถแก้ไขตารางรางวัลได้เนื่องจากมีพนักงานเริ่มเสี่ยงทายแล้ว กรุณารีเซ็ตรอบก่อน');
    }
    var prizeSh = getRequiredSheet_(SHEET_NAMES_.PRIZES);
    writePrizesRows_(prizeSh, list);
    appendSystemLog_('INFO', 'ADMIN_SAVE_PRIZE_MAPPINGS', 'Saved ' + list.length + ' prize mappings', { count: list.length });
    var cfg = readConfigMap_();
    return okResponse_({ savedCount: list.length }, 'บันทึกตารางเลขรางวัลสำเร็จ', cfg.app_version);
  } finally {
    lock.releaseLock();
  }
}

function handleSavePrizeSettings_(payload) {
  if (!isValidAdminToken_(payload && payload.token)) {
    return errResponse_('ERR_UNAUTHORIZED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบผู้ดูแลใหม่');
  }
  var configs = payload && Array.isArray(payload.prizeConfigs) ? payload.prizeConfigs : null;
  var autoAssign = payload && payload.autoAssign !== false;
  if (!configs || configs.length === 0) {
    return errResponse_('ERR_INVALID_INPUT', 'กรุณากำหนดรายการรางวัลอย่างน้อย 1 รายการ');
  }

  var cfgPre = readConfigMap_();
  var maxNum = cfgPre.max_number || 50;
  var maxSlots = maxNum + 1;
  var totalSlots = 0;
  for (var i = 0; i < configs.length; i++) {
    var q = Number(configs[i].quota);
    if (!Number.isInteger(q) || q < 1) {
      return errResponse_('ERR_INVALID_QUOTA', 'จำนวนสิทธิ์ของแต่ละรางวัลต้องเป็นจำนวนเต็มมากกว่า 0');
    }
    totalSlots += q;
  }
  if (totalSlots > maxSlots) {
    return errResponse_('ERR_QUOTA_EXCEEDED', 'จำนวนรางวัลรวม (' + totalSlots + ') เกินจำนวนหมายเลข 0–' + maxNum + ' (สูงสุด ' + maxSlots + ' สิทธิ์)');
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS_)) {
    return errResponse_('ERR_SERVER_BUSY', 'ระบบกำลังทำงาน กรุณาลองใหม่');
  }
  try {
    if (hasAnyEmployeePlayed_()) {
      return errResponse_('ERR_ROUND_IN_PROGRESS', 'ไม่สามารถปรับโควตารางวัลระหว่างรอบที่เริ่มเล่นแล้วได้ กรุณารีเซ็ตรอบก่อน');
    }

    // Fisher-Yates shuffle 0..maxNum for guaranteed unique numbers
    var pool = [];
    for (var n = 0; n <= maxNum; n++) pool.push(n);
    if (autoAssign) {
      for (var k = pool.length - 1; k > 0; k--) {
        var rIdx = Math.floor(Math.random() * (k + 1));
        var tmp = pool[k];
        pool[k] = pool[rIdx];
        pool[rIdx] = tmp;
      }
    }

    var cursor = 0;
    var generated = [];
    var assignedNumbers = [];
    configs.forEach(function (c) {
      var qty = Number(c.quota);
      var name = String(c.prizeName || '').trim();
      var tier = String(c.prizeTier || '').trim();
      for (var j = 0; j < qty; j++) {
        var assignedNum = pool[cursor++];
        assignedNumbers.push(assignedNum);
        generated.push({
          id: 'PRZ-' + ('000' + (generated.length + 1)).slice(-3),
          numberValue: assignedNum,
          prizeName: name,
          prizeTier: tier
        });
      }
    });

    var prizeSh = getRequiredSheet_(SHEET_NAMES_.PRIZES);
    writePrizesRows_(prizeSh, generated);
    appendSystemLog_('INFO', 'ADMIN_SAVE_PRIZE_SETTINGS', 'Generated ' + generated.length + ' prize slots', { autoAssign: autoAssign, totalPrizes: generated.length });
    var cfg = readConfigMap_();
    return okResponse_({
      totalPrizes: generated.length,
      assignedNumbers: assignedNumbers,
      prizes: generated
    }, 'บันทึกโควตาและจับคู่เลขรางวัลสำเร็จ', cfg.app_version);
  } finally {
    lock.releaseLock();
  }
}

function handleImportEmployees_(payload) {
  if (!isValidAdminToken_(payload && payload.token)) {
    return errResponse_('ERR_UNAUTHORIZED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบผู้ดูแลใหม่');
  }
  var list = payload && Array.isArray(payload.list) ? payload.list : null;
  var mode = String((payload && payload.mode) || 'APPEND').trim().toUpperCase();
  var isReplace = mode === 'REPLACE';
  if (!list || list.length === 0) {
    return errResponse_('ERR_INVALID_INPUT', 'กรุณาระบุรายชื่อพนักงานอย่างน้อย 1 รายการ');
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS_)) {
    return errResponse_('ERR_SERVER_BUSY', 'ระบบกำลังทำงาน กรุณาลองใหม่');
  }
  try {
    var empTable = readTable_(SHEET_NAMES_.EMPLOYEES);
    var backupSheetName = '';
    var existingIds = {};
    var existingNames = {};
    var seq = empTable.rows.length;

    if (isReplace) {
      if (hasAnyEmployeePlayed_()) {
        return errResponse_('ERR_ROUND_IN_PROGRESS', 'ไม่สามารถแทนที่รายชื่อทั้งหมดได้เนื่องจากมีพนักงานเริ่มเสี่ยงทายแล้ว กรุณารีเซ็ตรอบก่อน');
      }
      var ss = getSpreadsheet_();
      backupSheetName = 'BKP_EMP_IMPORT_' + nowStampBkk_();
      empTable.sheet.copyTo(ss).setName(backupSheetName);
      seq = 0;
    } else {
      empTable.rows.forEach(function (r) {
        existingIds[String(r.id || '').trim()] = true;
        existingNames[normalizeEmpName_(r.full_name)] = true;
      });
    }

    var now = nowIsoBkk_();
    var toWrite = [];
    var skipped = 0;

    list.forEach(function (item) {
      var fullName = normalizeText_(item.fullName || item.full_name || '');
      if (!fullName) { skipped++; return; }
      var normName = stripThaiPrefix_(fullName);
      var normKey = normName.toLowerCase();
      var empId = normalizeText_(item.empId || item.id || '');
      if (!empId) {
        seq++;
        empId = 'EMP-' + ('000' + seq).slice(-3);
        while (existingIds[empId]) {
          seq++;
          empId = 'EMP-' + ('000' + seq).slice(-3);
        }
      }
      if (existingIds[empId] || existingNames[normKey]) {
        skipped++;
        return;
      }
      var excludedArr = parseExcludedTiers_(item.excludedTiers || item.excluded_tiers || '');
      existingIds[empId] = true;
      existingNames[normKey] = true;
      toWrite.push([
        asTextCell_(empId),
        fullName,
        normName,
        normalizeText_(item.department || '-'),
        false,
        '',
        '',
        '',
        '',
        asTextCell_(now),
        asTextCell_(now),
        excludedArr.join(', ')
      ]);
    });

    var sh = empTable.sheet;
    ensureEmployeesExcludedHeader_(sh);
    if (isReplace) {
      var lastRow = sh.getLastRow();
      if (lastRow > 1) {
        sh.getRange(2, 1, lastRow - 1, Math.max(12, sh.getLastColumn())).clearContent();
      }
      if (toWrite.length > 0) {
        sh.getRange(2, 1, toWrite.length, 12).setValues(toWrite);
      }
    } else if (toWrite.length > 0) {
      sh.getRange(sh.getLastRow() + 1, 1, toWrite.length, 12).setValues(toWrite);
    }

    SpreadsheetApp.flush();
    appendSystemLog_('INFO', 'ADMIN_IMPORT_EMPLOYEES', 'Imported employees (' + mode + ')', {
      mode: mode,
      imported: toWrite.length,
      skipped: skipped,
      backupSheet: backupSheetName
    });
    var cfg = readConfigMap_();
    return okResponse_({
      mode: mode,
      importedCount: toWrite.length,
      skippedCount: skipped,
      backupSheetName: backupSheetName,
      totalEmployees: isReplace ? toWrite.length : (empTable.rows.length + toWrite.length)
    }, 'นำเข้ารายชื่อพนักงานเรียบร้อย', cfg.app_version);
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateEmployeeRestrictions_(payload) {
  if (!isValidAdminToken_(payload && payload.token)) {
    return errResponse_('ERR_UNAUTHORIZED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบผู้ดูแลใหม่');
  }
  var updates = payload && Array.isArray(payload.updates) ? payload.updates : null;
  if (!updates || updates.length === 0) {
    return errResponse_('ERR_INVALID_INPUT', 'ไม่มีรายการข้อจำกัดรางวัลที่จะบันทึก');
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS_)) {
    return errResponse_('ERR_SERVER_BUSY', 'ระบบกำลังทำงาน กรุณาลองใหม่');
  }
  try {
    var empTable = readTable_(SHEET_NAMES_.EMPLOYEES);
    var sh = empTable.sheet;
    ensureEmployeesExcludedHeader_(sh);

    var rowById = {};
    empTable.rows.forEach(function (r) {
      rowById[String(r.id || '').trim()] = r;
    });

    var now = nowIsoBkk_();
    var updatedCount = 0;
    var skippedPlayed = 0;

    updates.forEach(function (u) {
      var empId = String(u.empId || '').trim();
      var row = rowById[empId];
      if (!row) return;
      if (toBool_(row.has_played)) {
        skippedPlayed++;
        return;
      }
      var cleanTiers = parseExcludedTiers_(u.excludedTiers || []);
      sh.getRange(row._rowNumber, 11).setValue(asTextCell_(now));
      sh.getRange(row._rowNumber, 12).setValue(cleanTiers.join(', '));
      updatedCount++;
    });

    SpreadsheetApp.flush();
    appendSystemLog_('INFO', 'ADMIN_UPDATE_RESTRICTIONS', 'Updated employee prize restrictions', {
      updatedCount: updatedCount,
      skippedPlayed: skippedPlayed
    });
    var cfg = readConfigMap_();
    return okResponse_({
      updatedCount: updatedCount,
      skippedPlayedCount: skippedPlayed
    }, 'บันทึกข้อจำกัดสิทธิ์รางวัลเรียบร้อยแล้ว', cfg.app_version);
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateEmployee_(payload) {
  if (!isValidAdminToken_(payload && payload.token)) {
    return errResponse_('ERR_UNAUTHORIZED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบผู้ดูแลใหม่');
  }
  var empId = String((payload && payload.empId) || '').trim();
  var fullName = normalizeText_(payload && payload.fullName ? payload.fullName : '');
  var department = normalizeText_(payload && payload.department ? payload.department : '-') || '-';
  if (!empId || !fullName) {
    return errResponse_('ERR_INVALID_INPUT', 'กรุณาระบุรหัสพนักงานและชื่อ-นามสกุล');
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS_)) {
    return errResponse_('ERR_SERVER_BUSY', 'ระบบกำลังทำงาน กรุณาลองใหม่');
  }
  try {
    var empTable = readTable_(SHEET_NAMES_.EMPLOYEES);
    var targetRow = null;
    var normName = stripThaiPrefix_(fullName);
    var normKey = normName.toLowerCase();

    for (var i = 0; i < empTable.rows.length; i++) {
      var r = empTable.rows[i];
      var rid = String(r.id || '').trim();
      if (rid === empId) {
        targetRow = r;
      } else if (normalizeEmpName_(r.full_name) === normKey) {
        return errResponse_('ERR_DUPLICATE_EMPLOYEE', 'พบชื่อพนักงานซ้ำกับรายชื่อที่มีอยู่ในระบบ (' + rid + ')');
      }
    }
    if (!targetRow) {
      return errResponse_('ERR_EMP_NOT_FOUND', 'ไม่พบข้อมูลพนักงานรหัส ' + empId);
    }
    if (toBool_(targetRow.has_played)) {
      return errResponse_('ERR_ALREADY_PLAYED', 'ไม่สามารถแก้ไขข้อมูลพนักงานที่ใช้สิทธิ์เสี่ยงทายไปแล้วได้');
    }

    var sh = empTable.sheet;
    var now = nowIsoBkk_();
    sh.getRange(targetRow._rowNumber, 2, 1, 3).setValues([[fullName, normName, department]]);
    sh.getRange(targetRow._rowNumber, 11).setValue(asTextCell_(now));
    if (payload.excludedTiers !== undefined) {
      ensureEmployeesExcludedHeader_(sh);
      sh.getRange(targetRow._rowNumber, 12).setValue(parseExcludedTiers_(payload.excludedTiers).join(', '));
    }
    SpreadsheetApp.flush();

    appendSystemLog_('INFO', 'ADMIN_UPDATE_EMPLOYEE', 'Updated employee ' + empId, {
      empId: empId,
      oldName: normalizeText_(targetRow.full_name),
      newName: fullName,
      department: department
    });
    var cfg = readConfigMap_();
    return okResponse_({ empId: empId, fullName: fullName, department: department }, 'แก้ไขข้อมูลพนักงานเรียบร้อย', cfg.app_version);
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteEmployee_(payload) {
  if (!isValidAdminToken_(payload && payload.token)) {
    return errResponse_('ERR_UNAUTHORIZED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบผู้ดูแลใหม่');
  }
  var empId = String((payload && payload.empId) || '').trim();
  if (!empId) {
    return errResponse_('ERR_INVALID_INPUT', 'กรุณาระบุรหัสพนักงานที่ต้องการลบ');
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS_)) {
    return errResponse_('ERR_SERVER_BUSY', 'ระบบกำลังทำงาน กรุณาลองใหม่');
  }
  try {
    var empTable = readTable_(SHEET_NAMES_.EMPLOYEES);
    var targetRow = null;
    for (var i = 0; i < empTable.rows.length; i++) {
      if (String(empTable.rows[i].id || '').trim() === empId) {
        targetRow = empTable.rows[i];
        break;
      }
    }
    if (!targetRow) {
      return errResponse_('ERR_EMP_NOT_FOUND', 'ไม่พบข้อมูลพนักงานรหัส ' + empId);
    }
    if (toBool_(targetRow.has_played)) {
      return errResponse_('ERR_ALREADY_PLAYED', 'ไม่สามารถลบพนักงานที่ใช้สิทธิ์เสี่ยงทายไปแล้วได้');
    }

    var deletedInfo = {
      empId: empId,
      fullName: normalizeText_(targetRow.full_name),
      department: normalizeText_(targetRow.department),
      excludedTiers: parseExcludedTiers_(targetRow.excluded_tiers)
    };
    appendSystemLog_('WARN', 'ADMIN_DELETE_EMPLOYEE', 'Deleted unplayed employee ' + empId, deletedInfo);
    empTable.sheet.deleteRow(targetRow._rowNumber);
    SpreadsheetApp.flush();

    var cfg = readConfigMap_();
    return okResponse_(deletedInfo, 'ลบรายชื่อพนักงานเรียบร้อยแล้ว', cfg.app_version);
  } finally {
    lock.releaseLock();
  }
}
