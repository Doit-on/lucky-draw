/**
 * config.js — Single Source of Truth (SSOT)
 * Lucky Draw 0-100 (Starter Kit Standard v2.1 — Profile A)
 *
 * SECURITY RULE: Never place Sheet IDs, Admin PINs, or secrets in this file.
 */
(function (global) {
  'use strict';

  var LuckyApp = global.LuckyApp = global.LuckyApp || {};

  // Deployed Google Apps Script Web App URL (/exec)
  var DEPLOYED_GAS_WEBAPP_URL = 'https://script.google.com/macros/s/AKfycbziWni5m64Cr3fBeTeE8HXj4Zsbt8I4DJRBS-LjiBYvezU1Bqs32teBhVHUKbdqB8ha/exec';

  LuckyApp.Config = {
    APP_NAME: 'Lucky Draw 0–50',
    APP_VERSION: '1.3.0',
    ENV: 'PROD', // 'DEV' shows visible [DEV MODE] banner
    API_URL: DEPLOYED_GAS_WEBAPP_URL,
    FETCH_TIMEOUT_MS: 30000,
    MAX_NUMBER_DEFAULT: 50,
    AUTOCOMPLETE_MIN_CHARS: 2,
    ADMIN_IDLE_TIMEOUT_MS: 15 * 60 * 1000, // 15 minutes
    SPIN_DURATION_DEFAULT_MS: 5000,
    PRESENCE_INTERVAL_MS: 45000,

    ACTIONS: {
      PING_HEALTH: 'pingHealth',
      SEARCH_EMPLOYEES: 'searchEmployees',
      CHECK_EMPLOYEE: 'checkEmployee',
      SPIN_DRAW: 'spinDraw',
      ADMIN_VERIFY: 'adminVerify',
      ADMIN_LOGOUT: 'adminLogout',
      GET_ADMIN_DASHBOARD: 'getAdminDashboard',
      GET_SUMMARY_REPORT: 'getSummaryReport',
      UPDATE_CONFIG: 'updateConfig',
      SAVE_PRIZE_MAPPINGS: 'savePrizeMappings',
      SAVE_PRIZE_SETTINGS: 'savePrizeSettings',
      IMPORT_EMPLOYEES: 'importEmployees',
      UPDATE_EMPLOYEE_RESTRICTIONS: 'updateEmployeeRestrictions',
      UPDATE_EMPLOYEE: 'updateEmployee',
      DELETE_EMPLOYEE: 'deleteEmployee',
      RESET_ROUND_WITH_BACKUP: 'resetRoundWithBackup'
    },

    GAME_MODES: {
      MODE_1_REUSABLE: 'โหมด 1: ออกซ้ำได้ (Reusable)',
      MODE_2_UNIQUE: 'โหมด 2: ตัดเฉพาะเลขที่ได้รางวัล (Unique)'
    },

    POOL_MODES: {
      PRIZES_ONLY: 'วิธีที่ 1: สุ่มเฉพาะเลขรางวัล (การันตีได้รางวัล 100%)',
      FULL_0_100: 'สุ่มเต็มกระดาน 0–100 (รวมเลขว่าง)'
    },

    GAME_STATUSES: {
      OPEN: 'เปิดให้เสี่ยงทาย (OPEN)',
      CLOSED: 'ปิดระบบชั่วคราว (CLOSED)'
    },

    THEMES: [
      { value: 'AUTO', label: 'อัตโนมัติตามวันเทศกาล (AUTO)' },
      { value: 'DEFAULT', label: 'มาตรฐานบริษัท (Default Navy)' },
      { value: 'NEW_YEAR', label: 'คริสต์มาส & ปีใหม่ (New Year)' },
      { value: 'CHINESE_NEW_YEAR', label: 'ตรุษจีน (Chinese New Year)' },
      { value: 'SONGKRAN', label: 'สงกรานต์ (Songkran)' },
      { value: 'LOY_KRATHONG', label: 'ลอยกระทง (Loy Krathong)' }
    ]
  };
})(window);
