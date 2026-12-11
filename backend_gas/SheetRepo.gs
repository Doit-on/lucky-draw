/**
 * SheetRepo.gs — Shared repository, schema helpers, CacheService presence & logging
 * Lucky Draw 0-100 (Starter Kit Standard v2.1 — Profile A)
 */

var SHEET_NAMES_ = {
  CONFIG: 'Config',
  PRIZES: 'Prizes',
  EMPLOYEES: 'Employees',
  DRAW_LOGS: 'Draw_Logs',
  SYSTEM_LOGS: 'System_Logs'
};

var TZ_BANGKOK_ = 'Asia/Bangkok';
var LOCK_TIMEOUT_MS_ = 10000;
var SESSION_TTL_SEC_ = 14400; // 4 hours
var PRESENCE_TTL_SEC_ = 180;  // 3 minutes

function getSpreadsheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  var propId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (propId) return SpreadsheetApp.openById(propId);
  throw new Error('ERR_NO_SPREADSHEET: Bind script to Lucky_Draw_0_100_DB or set SPREADSHEET_ID in Script Properties.');
}

function getRequiredSheet_(name) {
  var sh = getSpreadsheet_().getSheetByName(name);
  if (!sh) throw new Error('ERR_MISSING_SHEET:' + name);
  return sh;
}

function nowIsoBkk_() {
  return Utilities.formatDate(new Date(), TZ_BANGKOK_, 'yyyy-MM-dd HH:mm:ss');
}

function nowStampBkk_() {
  return Utilities.formatDate(new Date(), TZ_BANGKOK_, 'yyyyMMdd_HHmmss');
}

function formatCellDateBkk_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, TZ_BANGKOK_, 'yyyy-MM-dd HH:mm:ss');
  }
  return String(val).trim();
}

function toBool_(val) {
  if (val === true || val === 1) return true;
  if (typeof val === 'string') {
    var up = val.trim().toUpperCase();
    return up === 'TRUE' || up === '1' || up === 'YES';
  }
  return false;
}

function normalizeText_(str) {
  return String(str || '').trim().replace(/\s+/g, ' ');
}

function stripThaiPrefix_(name) {
  var s = normalizeText_(name);
  return s.replace(/^(นางสาว|น\.ส\.|นาย|นาง|ดร\.|ผศ\.|รศ\.|ศ\.)\s*/i, '').trim();
}

function normalizeEmpName_(name) {
  return normalizeText_(stripThaiPrefix_(name)).toLowerCase();
}

function parseExcludedTiers_(val) {
  if (Array.isArray(val)) {
    return val.map(function (s) { return normalizeText_(s); }).filter(Boolean);
  }
  var s = String(val || '').trim();
  if (!s) return [];
  return s.split(/[,;|]/).map(function (part) { return normalizeText_(part); }).filter(Boolean);
}

function ensureEmployeesExcludedHeader_(sh) {
  var headerVal = String(sh.getRange(1, 12).getValue() || '').trim();
  if (!headerVal) {
    sh.getRange(1, 12).setValue('excluded_tiers');
  }
}

function isTierExcluded_(prizeTier, excludedList) {
  if (!excludedList || excludedList.length === 0) return false;
  var t = normalizeText_(prizeTier).toLowerCase();
  if (!t) return false;
  for (var i = 0; i < excludedList.length; i++) {
    if (normalizeText_(excludedList[i]).toLowerCase() === t) return true;
  }
  return false;
}

function extractPrizeAmount_(prizeName, explicitAmount) {
  if (explicitAmount !== undefined && explicitAmount !== null && explicitAmount !== '') {
    var num = Number(String(explicitAmount).replace(/,/g, ''));
    if (!isNaN(num) && num >= 0) return num;
  }
  var text = String(prizeName || '');
  var bahtMatch = text.match(/(\d{1,3}(?:,\d{3})+|\d+)\s*บาท/);
  if (bahtMatch) return Number(bahtMatch[1].replace(/,/g, ''));
  var allNums = text.match(/(\d{1,3}(?:,\d{3})+|\d{2,})/g);
  if (allNums && allNums.length > 0) {
    return Number(allNums[allNums.length - 1].replace(/,/g, ''));
  }
  return 0;
}

function sha256Hex_(input) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input || ''), Utilities.Charset.UTF_8);
  return raw.map(function (b) {
    var v = (b < 0) ? b + 256 : b;
    return (v < 16 ? '0' : '') + v.toString(16);
  }).join('');
}

function safeEqual_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  if (sa.length !== sb.length) return false;
  var diff = 0;
  for (var i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function asTextCell_(val) {
  var s = String(val === null || val === undefined ? '' : val);
  return s ? "'" + s : '';
}

function readTable_(sheetName) {
  var sh = getRequiredSheet_(sheetName);
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return { sheet: sh, headers: [], colMap: {}, rows: [] };
  var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) { return String(h || '').trim(); });
  var colMap = {};
  headers.forEach(function (h, idx) { if (h) colMap[h] = idx; });
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var rowArr = values[r];
    var hasAny = rowArr.some(function (c) { return c !== '' && c !== null && c !== undefined; });
    if (!hasAny) continue;
    var obj = { _rowNumber: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      if (headers[c]) obj[headers[c]] = rowArr[c];
    }
    rows.push(obj);
  }
  return { sheet: sh, headers: headers, colMap: colMap, rows: rows };
}

function normalizeGameMode_(val) {
  var up = String(val || '').trim().toUpperCase();
  if (up === 'MODE_1' || up === 'MODE_1_REUSABLE') return 'MODE_1_REUSABLE';
  return 'MODE_2_UNIQUE';
}

function normalizeGameStatus_(val) {
  var up = String(val || '').trim().toUpperCase();
  if (up === 'CLOSED' || up === 'PAUSED') return 'CLOSED';
  return 'OPEN';
}

function normalizePoolMode_(val) {
  var up = String(val || '').trim().toUpperCase();
  if (up === 'FULL_0_100') return 'FULL_0_100';
  return 'PRIZES_ONLY';
}

function readConfigMap_() {
  var tbl = readTable_(SHEET_NAMES_.CONFIG);
  var raw = {};
  tbl.rows.forEach(function (r) {
    var k = String(r.key || '').trim();
    if (k) raw[k] = r.value;
  });
  return {
    app_version: String(raw.app_version || '1.2.0').trim(),
    game_mode: normalizeGameMode_(raw.game_mode),
    draw_pool_mode: normalizePoolMode_(raw.draw_pool_mode),
    game_status: normalizeGameStatus_(raw.game_status),
    max_number: Math.max(10, Math.min(100, Number(raw.max_number) || 50)),
    spin_duration_ms: Math.max(1000, Math.min(15000, Number(raw.spin_duration_ms) || 5000)),
    fallback_prize_text: String(raw.fallback_prize_text || 'ไม่ได้รับรางวัล').trim(),
    festival_theme: String(raw.festival_theme || 'AUTO').trim().toUpperCase(),
    admin_pin_hash: String(raw.admin_pin_hash || '').trim().toLowerCase()
  };
}

function getPublicConfig_(cfg) {
  return {
    app_version: cfg.app_version,
    game_mode: cfg.game_mode,
    draw_pool_mode: cfg.draw_pool_mode,
    game_status: cfg.game_status,
    max_number: cfg.max_number,
    spin_duration_ms: cfg.spin_duration_ms,
    fallback_prize_text: cfg.fallback_prize_text,
    festival_theme: cfg.festival_theme
  };
}

function upsertConfigValues_(updates) {
  var tbl = readTable_(SHEET_NAMES_.CONFIG);
  var sh = tbl.sheet;
  var now = nowIsoBkk_();
  var existingRowByKey = {};
  tbl.rows.forEach(function (r) {
    var k = String(r.key || '').trim();
    if (k) existingRowByKey[k] = r._rowNumber;
  });
  Object.keys(updates).forEach(function (key) {
    var val = updates[key];
    if (existingRowByKey[key]) {
      var rowNum = existingRowByKey[key];
      sh.getRange(rowNum, 2).setValue(val);
      sh.getRange(rowNum, 4).setValue(asTextCell_(now));
    } else {
      sh.appendRow([key, val, '', asTextCell_(now)]);
    }
  });
}

function appendSystemLog_(level, action, message, metaObj) {
  try {
    var sh = getRequiredSheet_(SHEET_NAMES_.SYSTEM_LOGS);
    var id = 'SYS-' + nowStampBkk_() + '-' + Math.floor(100 + Math.random() * 900);
    var metaStr = metaObj ? JSON.stringify(metaObj) : '{}';
    sh.appendRow([id, String(level || 'INFO'), String(action || ''), String(message || ''), metaStr, asTextCell_(nowIsoBkk_())]);
  } catch (logErr) {
    Logger.log('appendSystemLog_ failed: ' + logErr);
  }
}

function appendDrawLog_(entry) {
  var sh = getRequiredSheet_(SHEET_NAMES_.DRAW_LOGS);
  var id = 'LOG-' + nowStampBkk_() + '-' + Math.floor(100 + Math.random() * 900);
  sh.appendRow([
    id,
    asTextCell_(entry.empId),
    entry.fullName,
    entry.drawnNumber,
    entry.prizeWon,
    entry.gameMode,
    entry.requestId,
    String(entry.clientInfo || '').slice(0, 200),
    asTextCell_(entry.createdAt || nowIsoBkk_())
  ]);
}

function touchPresence_(clientId) {
  try {
    var cache = CacheService.getScriptCache();
    var raw = cache.get('ACTIVE_PRESENCE_MAP');
    var map = raw ? JSON.parse(raw) : {};
    var nowMs = Date.now();
    var cutoff = nowMs - (PRESENCE_TTL_SEC_ * 1000);
    Object.keys(map).forEach(function (k) {
      if (map[k] < cutoff) delete map[k];
    });
    if (clientId) {
      var safeId = String(clientId).slice(0, 64);
      map[safeId] = nowMs;
    }
    cache.put('ACTIVE_PRESENCE_MAP', JSON.stringify(map), PRESENCE_TTL_SEC_ + 60);
    return Object.keys(map).length;
  } catch (e) {
    return 1;
  }
}

function okResponse_(data, message, appVersion) {
  return {
    ok: true,
    code: 'OK',
    message: message || 'สำเร็จ',
    data: data || {},
    meta: {
      appVersion: appVersion || '1.0.0',
      timestamp: nowIsoBkk_()
    }
  };
}

function errResponse_(code, message, data, appVersion) {
  return {
    ok: false,
    code: code || 'ERR_UNKNOWN',
    message: message || 'เกิดข้อผิดพลาดในระบบ',
    data: data || null,
    meta: {
      appVersion: appVersion || '1.0.0',
      timestamp: nowIsoBkk_()
    }
  };
}
