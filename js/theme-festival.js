/**
 * theme-festival.js — Pure CSS3 + HTML5 Canvas Seasonal Theme & Celebration Engine
 * Lucky Draw 0-100 (Starter Kit Standard v2.1 — Profile A, Zero External CDN)
 */
(function (global) {
  'use strict';

  var LuckyApp = global.LuckyApp = global.LuckyApp || {};

  var THEME_META = {
    DEFAULT: {
      label: 'ธีมมาตรฐานบริษัท',
      colors: ['#1e3a8a', '#2563eb', '#60a5fa', '#f59e0b'],
      ambient: 'NONE'
    },
    NEW_YEAR: {
      label: 'เทศกาลคริสต์มาส & ปีใหม่',
      colors: ['#0f766e', '#0284c7', '#fbbf24', '#ef4444', '#ffffff'],
      ambient: 'SNOW'
    },
    CHINESE_NEW_YEAR: {
      label: 'เทศกาลตรุษจีน',
      colors: ['#dc2626', '#f59e0b', '#fbbf24', '#991b1b'],
      ambient: 'SPARKS'
    },
    SONGKRAN: {
      label: 'เทศกาลสงกรานต์',
      colors: ['#0284c7', '#06b6d4', '#38bdf8', '#f8fafc'],
      ambient: 'DROPS'
    },
    LOY_KRATHONG: {
      label: 'เทศกาลลอยกระทง',
      colors: ['#4338ca', '#f59e0b', '#fde047', '#fb923c'],
      ambient: 'LANTERNS'
    }
  };

  var state = {
    activeTheme: 'DEFAULT',
    canvas: null,
    ctx: null,
    rafId: null,
    ambientParticles: [],
    burstParticles: [],
    reducedMotion: false
  };

  function getBangkokMonthDay() {
    try {
      var fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Bangkok',
        month: '2-digit',
        day: '2-digit'
      });
      var parts = fmt.format(new Date()).split('-');
      return { month: Number(parts[0]), day: Number(parts[1]) };
    } catch (e) {
      var d = new Date();
      return { month: d.getMonth() + 1, day: d.getDate() };
    }
  }

  function detectAutoTheme() {
    var md = getBangkokMonthDay();
    var m = md.month;
    var d = md.day;
    if ((m === 12 && d >= 10) || (m === 1 && d <= 10)) return 'NEW_YEAR';
    if ((m === 1 && d >= 20) || (m === 2 && d <= 25)) return 'CHINESE_NEW_YEAR';
    if (m === 4 && d >= 1 && d <= 20) return 'SONGKRAN';
    if (m === 11 && d >= 1 && d <= 30) return 'LOY_KRATHONG';
    return 'DEFAULT';
  }

  function resolveTheme(inputKey) {
    var key = String(inputKey || 'AUTO').trim().toUpperCase();
    if (key === 'AUTO') return detectAutoTheme();
    return THEME_META[key] ? key : 'DEFAULT';
  }

  function ensureCanvas() {
    if (state.canvas) return state.canvas;
    var el = document.getElementById('festival-canvas');
    if (!el) return null;
    state.canvas = el;
    state.ctx = el.getContext('2d');
    resizeCanvas();
    global.addEventListener('resize', resizeCanvas);
    document.addEventListener('visibilitychange', handleVisibility);
    return el;
  }

  function resizeCanvas() {
    if (!state.canvas) return;
    state.canvas.width = global.innerWidth;
    state.canvas.height = global.innerHeight;
  }

  function handleVisibility() {
    if (document.hidden) {
      stopLoop();
    } else if (!state.reducedMotion && (state.ambientParticles.length > 0 || state.burstParticles.length > 0)) {
      startLoop();
    }
  }

  function seedAmbient(themeKey) {
    state.ambientParticles = [];
    var meta = THEME_META[themeKey] || THEME_META.DEFAULT;
    if (state.reducedMotion || meta.ambient === 'NONE') return;

    var w = global.innerWidth || 1024;
    var h = global.innerHeight || 768;
    var count = w < 640 ? 18 : 30;
    for (var i = 0; i < count; i++) {
      state.ambientParticles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 2 + Math.random() * 4,
        vx: (Math.random() - 0.5) * 0.6,
        vy: meta.ambient === 'LANTERNS' ? -(0.35 + Math.random() * 0.55) : (0.5 + Math.random() * 0.9),
        alpha: 0.25 + Math.random() * 0.45,
        color: meta.colors[i % meta.colors.length],
        type: meta.ambient
      });
    }
  }

  function celebrate() {
    if (state.reducedMotion || !ensureCanvas()) return;
    var meta = THEME_META[state.activeTheme] || THEME_META.DEFAULT;
    var cx = state.canvas.width * 0.5;
    var cy = state.canvas.height * 0.35;
    var count = state.canvas.width < 640 ? 55 : 90;

    for (var i = 0; i < count; i++) {
      var angle = Math.random() * Math.PI * 2;
      var speed = 2.5 + Math.random() * 7.5;
      state.burstParticles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.5,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 4,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 0.25,
        life: 1,
        decay: 0.008 + Math.random() * 0.009,
        color: meta.colors[i % meta.colors.length]
      });
    }
    startLoop();
  }

  function startLoop() {
    if (state.rafId || state.reducedMotion || document.hidden) return;
    if (!ensureCanvas()) return;
    state.rafId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  function tick() {
    state.rafId = null;
    if (!state.ctx || !state.canvas) return;
    var ctx = state.ctx;
    var w = state.canvas.width;
    var h = state.canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Draw ambient particles
    for (var i = 0; i < state.ambientParticles.length; i++) {
      var p = state.ambientParticles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (p.y > h + 10) { p.y = -10; p.x = Math.random() * w; }
      if (p.y < -12) { p.y = h + 10; p.x = Math.random() * w; }
      if (p.x < -10) p.x = w + 10;
      if (p.x > w + 10) p.x = -10;

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      if (p.type === 'LANTERNS') {
        ctx.roundRect ? ctx.roundRect(p.x - p.r, p.y - p.r * 1.3, p.r * 2, p.r * 2.6, 3) : ctx.rect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2.4);
      } else {
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    }

    // Draw celebration burst particles
    for (var j = state.burstParticles.length - 1; j >= 0; j--) {
      var b = state.burstParticles[j];
      b.x += b.vx;
      b.y += b.vy;
      b.vy += 0.14;
      b.vx *= 0.99;
      b.rot += b.vrot;
      b.life -= b.decay;
      if (b.life <= 0) {
        state.burstParticles.splice(j, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, b.life);
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.fillStyle = b.color;
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      ctx.restore();
    }

    if (state.ambientParticles.length > 0 || state.burstParticles.length > 0) {
      state.rafId = requestAnimationFrame(tick);
    }
  }

  function apply(themeSetting) {
    state.reducedMotion = Boolean(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var resolved = resolveTheme(themeSetting);
    state.activeTheme = resolved;
    document.documentElement.setAttribute('data-festival-theme', resolved);

    if (ensureCanvas()) {
      seedAmbient(resolved);
      if (state.ambientParticles.length > 0) {
        startLoop();
      } else if (state.burstParticles.length === 0) {
        stopLoop();
        state.ctx.clearRect(0, 0, state.canvas.width, state.canvas.height);
      }
    }
    return {
      resolved: resolved,
      label: (THEME_META[resolved] || THEME_META.DEFAULT).label
    };
  }

  LuckyApp.Theme = {
    apply: apply,
    celebrate: celebrate,
    getActiveTheme: function () { return state.activeTheme; },
    getLabel: function (key) {
      var r = resolveTheme(key);
      return (THEME_META[r] || THEME_META.DEFAULT).label;
    }
  };
})(window);
