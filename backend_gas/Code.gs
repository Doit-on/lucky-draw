/**
 * Code.gs — Web App Entry Point (doGet / doPost) & Action Router
 * Lucky Draw 0-100 (Starter Kit Standard v2.1 — Profile A)
 *
 * Security Note (Zero-Destruction Lock):
 * Only doGet and doPost are top-level entry points. All internal service helpers
 * use trailing underscores (_) to prevent accidental direct execution in Apps Script Editor.
 */

function doGet() {
  var result;
  try {
    result = handlePingHealth_({});
  } catch (err) {
    result = errResponse_('ERR_INTERNAL', String(err && err.message ? err.message : err));
  }
  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var result;
  try {
    if (!e || !e.postData || !e.postData.contents) {
      result = errResponse_('ERR_EMPTY_BODY', 'ไม่พบข้อมูลคำขอ (Request Body ว่าง)');
    } else {
      var req = JSON.parse(e.postData.contents);
      var action = String(req.action || '').trim();
      var payload = req.payload || {};
      result = routeAction_(action, payload);
    }
  } catch (err) {
    var msg = String(err && err.message ? err.message : err);
    appendSystemLog_('ERROR', 'DOPOST_EXCEPTION', msg, {});
    result = errResponse_('ERR_INTERNAL', 'เกิดข้อผิดพลาดฝั่งเซิร์ฟเวอร์: ' + msg);
  }

  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function routeAction_(action, payload) {
  switch (action) {
    case 'pingHealth':
      return handlePingHealth_(payload);
    case 'searchEmployees':
      return handleSearchEmployees_(payload);
    case 'checkEmployee':
      return handleCheckEmployee_(payload);
    case 'spinDraw':
      return handleSpinDraw_(payload);
    case 'adminVerify':
      return handleAdminVerify_(payload);
    case 'adminLogout':
      return handleAdminLogout_(payload);
    case 'getAdminDashboard':
      return handleGetAdminDashboard_(payload);
    case 'getSummaryReport':
      return handleGetSummaryReport_(payload);
    case 'updateConfig':
      return handleUpdateConfig_(payload);
    case 'savePrizeMappings':
      return handleSavePrizeMappings_(payload);
    case 'savePrizeSettings':
      return handleSavePrizeSettings_(payload);
    case 'importEmployees':
      return handleImportEmployees_(payload);
    case 'updateEmployeeRestrictions':
      return handleUpdateEmployeeRestrictions_(payload);
    case 'updateEmployee':
      return handleUpdateEmployee_(payload);
    case 'deleteEmployee':
      return handleDeleteEmployee_(payload);
    case 'resetRoundWithBackup':
      return handleResetRoundWithBackup_(payload);
    default:
      return errResponse_('ERR_UNKNOWN_ACTION', 'ไม่รู้จักคำสั่ง API: ' + action);
  }
}
