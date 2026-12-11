/**
 * DrawService.gs — Player health check, autocomplete, verification & locked spin draw
 * Lucky Draw 0-100 (Starter Kit Standard v2.1 — Profile A)
 */

function handlePingHealth_(payload) {
  var cfg = readConfigMap_();
  var clientId = payload && payload.clientId ? String(payload.clientId) : '';
  var activeUsers = touchPresence_(clientId);
  var required = [SHEET_NAMES_.CONFIG, SHEET_NAMES_.PRIZES, SHEET_NAMES_.EMPLOYEES, SHEET_NAMES_.DRAW_LOGS, SHEET_NAMES_.SYSTEM_LOGS];
  var ss = getSpreadsheet_();
  var missing = required.filter(function (n) { return !ss.getSheetByName(n); });
  return okResponse_({
    status: missing.length === 0 ? 'UP' : 'DEGRADED',
    timestamp: nowIsoBkk_(),
    appVersion: cfg.app_version,
    festivalTheme: cfg.festival_theme,
    gameStatus: cfg.game_status,
    gameMode: cfg.game_mode,
    drawPoolMode: cfg.draw_pool_mode,
    maxNumber: cfg.max_number,
    spinDurationMs: cfg.spin_duration_ms,
    activeUsers: activeUsers,
    sheetReady: missing.length === 0,
    missingSheets: missing
  }, 'ระบบพร้อมทำงาน', cfg.app_version);
}

function handleSearchEmployees_(payload) {
  var cfg = readConfigMap_();
  var rawQuery = normalizeText_(payload && payload.query ? payload.query : '');
  // Privacy guard: require at least 2 typed characters before revealing suggestions
  if (rawQuery.length < 2) {
    return okResponse_({ employees: [], minCharsRequired: 2 }, 'กรุณาพิมพ์อย่างน้อย 2 ตัวอักษร', cfg.app_version);
  }
  var normQuery = normalizeEmpName_(rawQuery);
  var rawLower = rawQuery.toLowerCase();
  var empTable = readTable_(SHEET_NAMES_.EMPLOYEES);
  var matches = [];

  for (var i = 0; i < empTable.rows.length; i++) {
    var r = empTable.rows[i];
    if (toBool_(r.has_played)) continue; // Stateless: only unplayed employees in autocomplete
    var fullName = normalizeText_(r.full_name);
    var normCol = normalizeText_(r.normalized_name || stripThaiPrefix_(fullName)).toLowerCase();
    var fullLower = fullName.toLowerCase();
    var dept = normalizeText_(r.department);

    if (fullLower.indexOf(rawLower) !== -1 || normCol.indexOf(normQuery) !== -1 || normCol.indexOf(rawLower) !== -1) {
      matches.push({
        empId: String(r.id || '').trim(),
        fullName: fullName,
        department: dept
      });
    }
    if (matches.length >= 25) break;
  }

  return okResponse_({ employees: matches }, 'ค้นหารายชื่อสำเร็จ', cfg.app_version);
}

function findEmployeeRow_(empRows, empId, fullName) {
  var targetId = String(empId || '').trim();
  var targetRaw = normalizeText_(fullName).toLowerCase();
  var targetNorm = normalizeEmpName_(fullName);

  for (var i = 0; i < empRows.length; i++) {
    var r = empRows[i];
    if (targetId && String(r.id || '').trim() === targetId) return r;
  }
  if (targetRaw) {
    for (var j = 0; j < empRows.length; j++) {
      var row = empRows[j];
      var rFull = normalizeText_(row.full_name).toLowerCase();
      var rNorm = normalizeText_(row.normalized_name || stripThaiPrefix_(row.full_name)).toLowerCase();
      if (rFull === targetRaw || (targetNorm && rNorm === targetNorm)) return row;
    }
  }
  return null;
}

function handleCheckEmployee_(payload) {
  var cfg = readConfigMap_();
  var empId = payload && payload.empId ? String(payload.empId).trim() : '';
  var fullName = payload && payload.fullName ? String(payload.fullName) : '';
  var requestId = payload && payload.requestId ? String(payload.requestId).trim() : '';

  if (!empId && !normalizeText_(fullName)) {
    return errResponse_('ERR_INVALID_INPUT', 'กรุณาระบุชื่อ-นามสกุลพนักงาน', null, cfg.app_version);
  }

  var empTable = readTable_(SHEET_NAMES_.EMPLOYEES);
  var found = findEmployeeRow_(empTable.rows, empId, fullName);
  if (!found) {
    return okResponse_({ found: false, hasPlayed: false, empId: '' }, 'ไม่พบรายชื่อในระบบ', cfg.app_version);
  }

  var played = toBool_(found.has_played);
  var res = {
    found: true,
    hasPlayed: played,
    empId: String(found.id || '').trim(),
    fullName: normalizeText_(found.full_name),
    department: normalizeText_(found.department),
    gameStatus: cfg.game_status,
    spinDurationMs: cfg.spin_duration_ms
  };

  // Recovery only when player presents the exact matching requestId from an interrupted spin
  if (played && requestId && String(found.request_id || '').trim() === requestId) {
    res.recovered = true;
    res.drawnNumber = Number(found.drawn_number);
    res.prizeName = String(found.prize_won || '');
    res.playedAt = formatCellDateBkk_(found.played_at);
  }

  return okResponse_(res, played ? 'พนักงานใช้สิทธิ์ไปแล้ว' : 'พร้อมเสี่ยงทาย', cfg.app_version);
}

function handleSpinDraw_(payload) {
  var empId = payload && payload.empId ? String(payload.empId).trim() : '';
  var requestId = payload && payload.requestId ? String(payload.requestId).trim() : '';
  var clientInfo = payload && payload.clientInfo ? String(payload.clientInfo) : '';

  if (!empId || !requestId) {
    return errResponse_('ERR_INVALID_INPUT', 'ข้อมูลคำขอไม่ครบถ้วน (empId/requestId)');
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS_)) {
    return errResponse_('ERR_SERVER_BUSY', 'มีผู้ใช้งานพร้อมกันจำนวนมาก กรุณากดลองใหม่อีกครั้ง');
  }

  try {
    var cfg = readConfigMap_();
    if (cfg.game_status !== 'OPEN') {
      return errResponse_('ERR_GAME_CLOSED', 'ขณะนี้ระบบปิดรับการเสี่ยงทายชั่วคราว', null, cfg.app_version);
    }

    var empTable = readTable_(SHEET_NAMES_.EMPLOYEES);
    var emp = findEmployeeRow_(empTable.rows, empId, '');
    if (!emp) {
      return errResponse_('ERR_EMP_NOT_FOUND', 'ไม่พบข้อมูลพนักงานผู้มีสิทธิ์', null, cfg.app_version);
    }

    // Idempotency & replay guard
    if (toBool_(emp.has_played)) {
      if (String(emp.request_id || '').trim() === requestId) {
        return okResponse_({
          drawnNumber: Number(emp.drawn_number),
          prizeName: String(emp.prize_won || ''),
          empId: String(emp.id || '').trim(),
          fullName: normalizeText_(emp.full_name),
          playedAt: formatCellDateBkk_(emp.played_at),
          gameMode: cfg.game_mode,
          alreadyPlayed: true
        }, 'ดึงผลลัพธ์เดิมสำเร็จ', cfg.app_version);
      }
      return errResponse_('ERR_ALREADY_PLAYED', 'คุณได้ใช้สิทธิ์เสี่ยงทายไปแล้วในรอบนี้', null, cfg.app_version);
    }

    var prizeTable = readTable_(SHEET_NAMES_.PRIZES);
    var selected = resolveDrawResult_(cfg, prizeTable.rows);
    if (!selected.ok) {
      return errResponse_(selected.code, selected.message, null, cfg.app_version);
    }

    var now = nowIsoBkk_();
    var empRow = emp._rowNumber;
    var empSh = empTable.sheet;
    empSh.getRange(empRow, 5, 1, 5).setValues([[
      true,
      selected.drawnNumber,
      selected.prizeName,
      asTextCell_(now),
      requestId
    ]]);
    empSh.getRange(empRow, 11).setValue(asTextCell_(now));

    if (selected.prizeRow && cfg.game_mode === 'MODE_2_UNIQUE') {
      var pRow = selected.prizeRow._rowNumber;
      var pSh = prizeTable.sheet;
      pSh.getRange(pRow, 5, 1, 3).setValues([[
        true,
        asTextCell_(empId),
        asTextCell_(now)
      ]]);
      pSh.getRange(pRow, 9).setValue(asTextCell_(now));
    }

    appendDrawLog_({
      empId: empId,
      fullName: normalizeText_(emp.full_name),
      drawnNumber: selected.drawnNumber,
      prizeWon: selected.prizeName,
      gameMode: cfg.game_mode,
      requestId: requestId,
      clientInfo: clientInfo,
      createdAt: now
    });

    SpreadsheetApp.flush();

    return okResponse_({
      drawnNumber: selected.drawnNumber,
      prizeName: selected.prizeName,
      prizeTier: selected.prizeTier,
      prizeAmount: selected.prizeAmount,
      empId: empId,
      fullName: normalizeText_(emp.full_name),
      playedAt: now,
      gameMode: cfg.game_mode,
      alreadyPlayed: false
    }, 'เสี่ยงทายสำเร็จ', cfg.app_version);
  } finally {
    lock.releaseLock();
  }
}

function resolveDrawResult_(cfg, prizeRows) {
  var isUnique = cfg.game_mode === 'MODE_2_UNIQUE';

  if (cfg.draw_pool_mode === 'PRIZES_ONLY') {
    var pool = prizeRows.filter(function (p) {
      if (p.number_value === '' || p.number_value === null || p.number_value === undefined) return false;
      return isUnique ? !toBool_(p.is_drawn) : true;
    });
    if (pool.length === 0) {
      return { ok: false, code: 'ERR_POOL_EMPTY', message: 'ของรางวัลในรอบนี้ถูกสุ่มออกครบหมดแล้ว' };
    }
    var picked = pool[Math.floor(Math.random() * pool.length)];
    return {
      ok: true,
      drawnNumber: Number(picked.number_value),
      prizeName: String(picked.prize_name || cfg.fallback_prize_text),
      prizeTier: String(picked.prize_tier || ''),
      prizeAmount: extractPrizeAmount_(picked.prize_name, picked.prize_amount),
      prizeRow: picked
    };
  }

  // FULL_0_100 (0..max_number) mode: Mode 2 excludes ONLY numbers bound to already-drawn prizes
  var maxNum = cfg.max_number || 50;
  var excludedSet = {};
  var availablePrizeByNum = {};
  prizeRows.forEach(function (p) {
    var num = Number(p.number_value);
    if (isNaN(num) || num < 0 || num > maxNum) return;
    var drawn = toBool_(p.is_drawn);
    if (isUnique && drawn) {
      excludedSet[num] = true;
    } else if (!availablePrizeByNum[num]) {
      availablePrizeByNum[num] = p;
    }
  });

  var candidates = [];
  for (var n = 0; n <= maxNum; n++) {
    if (!excludedSet[n]) candidates.push(n);
  }
  if (candidates.length === 0) {
    return { ok: false, code: 'ERR_POOL_EMPTY', message: 'ไม่มีหมายเลขว่างเหลือให้สุ่มแล้ว' };
  }

  var chosenNum = candidates[Math.floor(Math.random() * candidates.length)];
  var matchedPrize = availablePrizeByNum[chosenNum] || null;
  if (matchedPrize) {
    return {
      ok: true,
      drawnNumber: chosenNum,
      prizeName: String(matchedPrize.prize_name || cfg.fallback_prize_text),
      prizeTier: String(matchedPrize.prize_tier || ''),
      prizeAmount: extractPrizeAmount_(matchedPrize.prize_name, matchedPrize.prize_amount),
      prizeRow: matchedPrize
    };
  }

  return {
    ok: true,
    drawnNumber: chosenNum,
    prizeName: cfg.fallback_prize_text,
    prizeTier: '',
    prizeAmount: 0,
    prizeRow: null
  };
}
