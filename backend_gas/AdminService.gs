/**
 * AdminService.gs — Admin Auth, Dashboard, Summary Report, Config & Two-Factor Safe Reset
 * Lucky Draw 0-100 (Starter Kit Standard v2.1 — Profile A)
 */

var ALLOWED_CONFIG_KEYS_ = {
  game_mode: true,
  draw_pool_mode: true,
  game_status: true,
  max_number: true,
  spin_duration_ms: true,
  fallback_prize_text: true,
  festival_theme: true,
  app_version: true
};

var ALLOWED_THEMES_ = {
  AUTO: true,
  DEFAULT: true,
  NEW_YEAR: true,
  CHINESE_NEW_YEAR: true,
  SONGKRAN: true,
  LOY_KRATHONG: true
};

function getStoredAdminPinHash_(cfg) {
  if (cfg.admin_pin_hash) return cfg.admin_pin_hash.toLowerCase();
  var prop = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN_HASH');
  return prop ? String(prop).trim().toLowerCase() : '';
}

function handleAdminVerify_(payload) {
  var cfg = readConfigMap_();
  var pin = payload && payload.pin ? String(payload.pin).trim() : '';
  if (!pin) return errResponse_('ERR_INVALID_PIN', 'กรุณากรอกรหัส PIN ผู้ดูแลระบบ', null, cfg.app_version);

  var expectedHash = getStoredAdminPinHash_(cfg);
  if (!expectedHash) {
    return errResponse_('ERR_PIN_NOT_CONFIGURED', 'ยังไม่ได้ตั้งค่า admin_pin_hash ในแท็บ Config หรือ Script Properties', null, cfg.app_version);
  }

  var incomingHash = sha256Hex_(pin);
  if (!safeEqual_(incomingHash, expectedHash)) {
    appendSystemLog_('WARN', 'ADMIN_LOGIN_FAILED', 'Invalid admin PIN attempt', {});
    return errResponse_('ERR_UNAUTHORIZED', 'รหัส PIN ไม่ถูกต้อง', null, cfg.app_version);
  }

  var token = Utilities.getUuid() + '-' + Date.now();
  CacheService.getScriptCache().put('ADMIN_TOKEN_' + token, 'VALID', SESSION_TTL_SEC_);
  appendSystemLog_('INFO', 'ADMIN_LOGIN_OK', 'Admin authenticated', {});

  return okResponse_({
    verified: true,
    token: token,
    expiresInSec: SESSION_TTL_SEC_
  }, 'ยืนยันตัวตนสำเร็จ', cfg.app_version);
}

function isValidAdminToken_(token) {
  if (!token) return false;
  return CacheService.getScriptCache().get('ADMIN_TOKEN_' + String(token).trim()) === 'VALID';
}

function handleAdminLogout_(payload) {
  var cfg = readConfigMap_();
  var token = payload && payload.token ? String(payload.token).trim() : '';
  if (token) {
    CacheService.getScriptCache().remove('ADMIN_TOKEN_' + token);
    appendSystemLog_('INFO', 'ADMIN_LOGOUT', 'Admin session revoked on server', {});
  }
  return okResponse_({ loggedOut: true }, 'ออกจากระบบเรียบร้อยแล้ว', cfg.app_version);
}

function buildReportSnapshot_() {
  var cfg = readConfigMap_();
  var empTable = readTable_(SHEET_NAMES_.EMPLOYEES);
  var prizeTable = readTable_(SHEET_NAMES_.PRIZES);

  var prizeByNumber = {};
  var prizeByEmpId = {};
  var prizeList = [];
  var tierSet = {};
  var availableTiers = [];
  var totalPrizeAmount = 0;
  var drawnPrizes = 0;

  prizeTable.rows.forEach(function (p) {
    var num = Number(p.number_value);
    var amount = extractPrizeAmount_(p.prize_name, p.prize_amount);
    var isDrawn = toBool_(p.is_drawn);
    var empRef = String(p.drawn_by_emp_id || '').trim();
    var tierLabel = normalizeText_(p.prize_tier);
    totalPrizeAmount += amount;
    if (isDrawn) drawnPrizes++;
    if (tierLabel && !tierSet[tierLabel]) {
      tierSet[tierLabel] = true;
      availableTiers.push(tierLabel);
    }

    var item = {
      id: String(p.id || '').trim(),
      numberValue: isNaN(num) ? null : num,
      prizeName: String(p.prize_name || '').trim(),
      prizeTier: tierLabel,
      amount: amount,
      isDrawn: isDrawn,
      drawnByEmpId: empRef,
      drawnAt: formatCellDateBkk_(p.drawn_at)
    };
    prizeList.push(item);
    if (!isNaN(num) && !prizeByNumber[num]) prizeByNumber[num] = item;
    if (empRef) prizeByEmpId[empRef] = item;
  });

  var playedCount = 0;
  var wonAmount = 0;
  var tierCounts = {};
  var records = [];

  empTable.rows.forEach(function (e) {
    var empId = String(e.id || '').trim();
    var hasPlayed = toBool_(e.has_played);
    var drawnNum = (e.drawn_number !== '' && e.drawn_number !== null && e.drawn_number !== undefined) ? Number(e.drawn_number) : null;
    var prizeWon = String(e.prize_won || '').trim();
    var matchedPrize = prizeByEmpId[empId] || (drawnNum !== null ? prizeByNumber[drawnNum] : null);
    var prizeTier = hasPlayed && matchedPrize ? matchedPrize.prizeTier : '';
    var prizeAmount = hasPlayed ? extractPrizeAmount_(prizeWon, matchedPrize ? matchedPrize.amount : null) : 0;

    if (hasPlayed) {
      playedCount++;
      wonAmount += prizeAmount;
      var tierKey = prizeTier || (prizeWon ? 'อื่นๆ' : 'ไม่ได้รับรางวัล');
      tierCounts[tierKey] = (tierCounts[tierKey] || 0) + 1;
    }

    records.push({
      empId: empId,
      fullName: normalizeText_(e.full_name),
      department: normalizeText_(e.department),
      hasPlayed: hasPlayed,
      playedAt: formatCellDateBkk_(e.played_at),
      drawnNumber: drawnNum,
      prizeWon: prizeWon,
      prizeTier: prizeTier,
      prizeAmount: prizeAmount,
      excludedTiers: parseExcludedTiers_(e.excluded_tiers)
    });
  });

  // Compute exact feasibility of current excluded_tiers constraints against remaining prizes
  var unplayedRows = empTable.rows.filter(function (e) { return !toBool_(e.has_played); });
  var undrawnPrizeRows = prizeTable.rows.filter(function (p) {
    return cfg.game_mode === 'MODE_2_UNIQUE' ? !toBool_(p.is_drawn) : true;
  });
  var restrictedCount = unplayedRows.filter(function (e) { return parseExcludedTiers_(e.excluded_tiers).length > 0; }).length;
  var capMap = buildTierCapacityMap_(undrawnPrizeRows);
  var maxMatchable = unplayedRows.length > 0 ? computeMaxTierMatching_(unplayedRows, capMap) : 0;
  var isFeasible = unplayedRows.length === 0 || maxMatchable >= unplayedRows.length;

  return {
    cfg: cfg,
    prizes: prizeList,
    records: records,
    stats: {
      total: records.length,
      played: playedCount,
      remaining: records.length - playedCount,
      totalPrizes: prizeList.length,
      drawnPrizes: drawnPrizes,
      remainingPrizes: prizeList.length - drawnPrizes,
      totalAmount: totalPrizeAmount,
      wonAmount: wonAmount,
      prizeTierCounts: tierCounts,
      availableTiers: availableTiers,
      restrictedCount: restrictedCount,
      restrictionCheck: {
        feasible: isFeasible,
        maxMatchable: maxMatchable,
        unplayedCount: unplayedRows.length,
        restrictedCount: restrictedCount
      },
      activeUsers: touchPresence_('')
    }
  };
}

function handleGetAdminDashboard_(payload) {
  if (!isValidAdminToken_(payload && payload.token)) {
    return errResponse_('ERR_UNAUTHORIZED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบผู้ดูแลใหม่');
  }
  var snap = buildReportSnapshot_();
  return okResponse_({
    config: getPublicConfig_(snap.cfg),
    stats: snap.stats,
    prizes: snap.prizes,
    results: snap.records
  }, 'โหลดข้อมูลแดชบอร์ดสำเร็จ', snap.cfg.app_version);
}

function handleGetSummaryReport_(payload) {
  if (!isValidAdminToken_(payload && payload.token)) {
    return errResponse_('ERR_UNAUTHORIZED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบผู้ดูแลใหม่');
  }
  var snap = buildReportSnapshot_();
  return okResponse_({
    config: getPublicConfig_(snap.cfg),
    stats: snap.stats,
    records: snap.records
  }, 'โหลดรายงานสรุปสำเร็จ', snap.cfg.app_version);
}

function handleUpdateConfig_(payload) {
  if (!isValidAdminToken_(payload && payload.token)) {
    return errResponse_('ERR_UNAUTHORIZED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบผู้ดูแลใหม่');
  }
  var settings = payload && payload.settings ? payload.settings : {};
  var clean = {};
  Object.keys(settings).forEach(function (k) {
    if (!ALLOWED_CONFIG_KEYS_[k]) return;
    var v = settings[k];
    if (k === 'game_mode') clean[k] = normalizeGameMode_(v);
    else if (k === 'draw_pool_mode') clean[k] = normalizePoolMode_(v);
    else if (k === 'game_status') clean[k] = normalizeGameStatus_(v);
    else if (k === 'max_number') clean[k] = Math.max(10, Math.min(100, parseInt(v, 10) || 50));
    else if (k === 'spin_duration_ms') clean[k] = Math.max(1000, Math.min(15000, Number(v) || 5000));
    else if (k === 'festival_theme') {
      var themeUp = String(v || 'AUTO').trim().toUpperCase();
      clean[k] = ALLOWED_THEMES_[themeUp] ? themeUp : 'AUTO';
    } else {
      clean[k] = String(v || '').trim();
    }
  });

  if (Object.keys(clean).length === 0) {
    return errResponse_('ERR_INVALID_INPUT', 'ไม่มีค่าคอนฟิกที่อนุญาตให้อัปเดต');
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS_)) {
    return errResponse_('ERR_SERVER_BUSY', 'ระบบกำลังทำงาน กรุณาลองใหม่');
  }
  try {
    upsertConfigValues_(clean);
    appendSystemLog_('INFO', 'ADMIN_UPDATE_CONFIG', 'Updated config keys', clean);
    var cfg = readConfigMap_();
    return okResponse_({ success: true, config: getPublicConfig_(cfg) }, 'บันทึกการตั้งค่าเรียบร้อย', cfg.app_version);
  } finally {
    lock.releaseLock();
  }
}

function handleResetRoundWithBackup_(payload) {
  if (!isValidAdminToken_(payload && payload.token)) {
    return errResponse_('ERR_UNAUTHORIZED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบผู้ดูแลใหม่');
  }
  var confirmToken = payload && payload.confirmToken ? String(payload.confirmToken).trim() : '';
  if (confirmToken !== 'CONFIRM_RESET') {
    return errResponse_('ERR_CONFIRM_REQUIRED', 'กรุณาพิมพ์ CONFIRM_RESET เพื่อยืนยันการรีเซ็ตรอบ');
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS_)) {
    return errResponse_('ERR_SERVER_BUSY', 'ระบบกำลังทำงาน กรุณาลองใหม่');
  }
  try {
    var ss = getSpreadsheet_();
    var stamp = nowStampBkk_();
    var empSh = getRequiredSheet_(SHEET_NAMES_.EMPLOYEES);
    var przSh = getRequiredSheet_(SHEET_NAMES_.PRIZES);

    var empBkpName = 'BKP_EMP_' + stamp;
    var przBkpName = 'BKP_PRZ_' + stamp;
    empSh.copyTo(ss).setName(empBkpName);
    przSh.copyTo(ss).setName(przBkpName);

    var now = nowIsoBkk_();
    var empLast = empSh.getLastRow();
    if (empLast > 1) {
      var empReset = [];
      var empUpdated = [];
      for (var i = 2; i <= empLast; i++) {
        empReset.push([false, '', '', '', '']);
        empUpdated.push([asTextCell_(now)]);
      }
      empSh.getRange(2, 5, empReset.length, 5).setValues(empReset);
      empSh.getRange(2, 11, empUpdated.length, 1).setValues(empUpdated);
    }

    var przLast = przSh.getLastRow();
    if (przLast > 1) {
      var przReset = [];
      var przUpdated = [];
      for (var j = 2; j <= przLast; j++) {
        przReset.push([false, '', '']);
        przUpdated.push([asTextCell_(now)]);
      }
      przSh.getRange(2, 5, przReset.length, 3).setValues(przReset);
      przSh.getRange(2, 9, przUpdated.length, 1).setValues(przUpdated);
    }

    SpreadsheetApp.flush();
    appendSystemLog_('INFO', 'ADMIN_RESET_ROUND', 'Reset round with backup: ' + empBkpName + ', ' + przBkpName, {
      backupEmployees: empBkpName,
      backupPrizes: przBkpName
    });

    var cfg = readConfigMap_();
    return okResponse_({
      backupSheetName: empBkpName + ' / ' + przBkpName,
      backupEmployeesSheet: empBkpName,
      backupPrizesSheet: przBkpName
    }, 'สำรองข้อมูลและรีเซ็ตรอบใหม่เรียบร้อยแล้ว', cfg.app_version);
  } finally {
    lock.releaseLock();
  }
}
