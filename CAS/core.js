/* ============================================================
   core.js — 纯函数集合（无 DOM / 无全局 state 依赖）
   供 app.js 与 Node 回归测试（test/regression.test.js）共用；
   通过 window.__core__ / globalThis.__core__ 暴露，
   并在 app.js 内挂到 window.__test__ 供浏览器控制台调试。
   ============================================================ */
(function () {
  'use strict';

  var api = {};

  /* ---------- 概率 ---------- */
  function clamp100(v) {
    v = Math.round(Number(v) || 0);
    if (v < 0) return 0;
    if (v > 100) return 100;
    return v;
  }
  function normalizeStars(o) {
    var out = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    if (o && typeof o === 'object') {
      for (var k = 5; k >= 1; k--) out[k] = clamp100(o[k]);
    } else {
      out = { 5: 2, 4: 8, 3: 20, 2: 30, 1: 40 };
    }
    return out;
  }
  function defaultStars() { return { 5: 2, 4: 8, 3: 20, 2: 30, 1: 40 }; }
  function starsTotal(stars) {
    var s = 0, st = normalizeStars(stars);
    for (var k = 5; k >= 1; k--) s += st[k];
    return s;
  }
  /* 把权重换算为 1–5★ 百分比（保留 4 位小数），空权重返回全 0 */
  function percentOf(weights) {
    var w = normalizeStars(weights), total = starsTotal(w), out = {};
    for (var k = 5; k >= 1; k--) out[k] = total > 0 ? Number((w[k] / total * 100).toFixed(4)) : 0;
    return out;
  }

  /* ---------- 保底 / 幸运值 ---------- */
  /* 五星保底：c5 为当前未出 5★ 计数；返回 {c5: 新计数, forced: 是否触发 50 抽保底} */
  function applyPity(c5, star, fiftyFive) {
    c5 = Math.max(0, Math.min(999, Math.round(Number(c5) || 0)));
    if (!fiftyFive) return { c5: c5, forced: false };
    if (c5 >= 49) return { c5: 0, forced: true };
    if (star === 5) return { c5: 0, forced: false };
    return { c5: Math.min(999, c5 + 1), forced: false };
  }
  /* 幸运值加成：每连续未出 5★ 一抽，5★ 权重 +luckyStep，封顶 60 */
  function luckBonus(c5, lucky, step) {
    if (!lucky || !(step > 0)) return 0;
    return Math.min(60, step * Math.max(0, Number(c5) || 0));
  }

  /* ---------- 种子随机（mulberry32，与 app.js startSeed/seedRng 完全一致） ---------- */
  function hashStr(s) {
    var h = 2166136261 >>> 0;
    s = String(s == null ? '' : s);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }
  function createRng(seed) {
    var state = parseInt(hashStr(seed), 16) >>> 0;
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /* 便捷：给定种子生成 n 个随机数（复现验证用） */
  function seedSeq(seed, n) {
    var rng = createRng(seed), out = [];
    for (var i = 0; i < n; i++) out.push(rng());
    return out;
  }

  /* ---------- 积分汇总 ---------- */
  /* log: [{uid, delta, ...}]；返回 {byUid:{uid:{pos,neg,posN,negN,n}}, net:{uid:净值}, pos, neg} */
  function aggregatePoints(log) {
    var byUid = {}, net = {}, pos = 0, neg = 0;
    (log || []).forEach(function (r) {
      if (!r || !r.uid) return;
      var d = Math.round(Number(r.delta) || 0);
      if (!d) return;
      var a = byUid[r.uid] || (byUid[r.uid] = { pos: 0, neg: 0, posN: 0, negN: 0, n: 0 });
      a.n++;
      if (d > 0) { a.pos += d; a.posN++; pos += d; }
      else { a.neg += d; a.negN++; neg += d; }
      net[r.uid] = (net[r.uid] || 0) + d;
    });
    return { byUid: byUid, net: net, pos: pos, neg: neg };
  }

  /* ---------- 名单导入解析（CSV / TSV / 空格分隔，纯文本） ---------- */
  function cleanCell(s) {
    var t = String(s == null ? '' : s).trim();
    t = t.replace(/^[\s"'“”‘’「」『』]+/, '').replace(/[\s"'“”‘’「」『』]+$/, '');
    return t.trim();
  }
  var HEAD_WORDS = /^(姓名|名字|学生|学生姓名|学号|编号|序号|班级|分组|组别|备注|name|names|student|students|id|ids|no|no\.|number|group|class|team)$/i;
  function isHeaderRow(parts) {
    var filled = parts.filter(function (x) { return String(x || '').trim() !== ''; });
    if (!filled.length) return false;
    return filled.every(function (x) { return HEAD_WORDS.test(String(x).trim()); });
  }
  function parseImportLines(text, existingIds, existingNames) {
    var rows = [], dupeIds = [], dupeNames = [], bad = [], blank = 0;
    var seen = {}, nameCount = {};
    (existingIds || []).forEach(function (id) { if (id) seen[String(id).toLowerCase()] = 1; });
    (existingNames || []).forEach(function (nm) {
      var k = String(nm || '').trim();
      if (k) nameCount[k] = (nameCount[k] || 0) + 1;
    });
    String(text || '')
      .replace(/\u00a0/g, ' ')
      .replace(/[\u200b-\u200d\ufeff]/g, '')
      .split(/\r?\n/)
      .forEach(function (line, li) {
        var raw = line.trim();
        if (!raw) { blank++; return; }
        var s = raw.replace(/[,，;；、\t]+$/, '');
        var parts;
        if (/\t/.test(s)) {
          parts = s.split('\t').map(function (x) { return x.trim(); });
        } else {
          parts = s.split(/[,，;；、]+/);
          if (parts.length <= 1) {
            var t2 = s.trim();
            if (/\s{2,}/.test(t2)) {
              parts = t2.split(/\s{2,}/);
            } else {
              var sp = t2.split(/\s+/);
              if (sp.length >= 2 && /^\d{2,}$/.test(sp[1])) parts = [sp[0], sp[1], sp.slice(2).join(' ')];
              else if (sp.length === 3) parts = sp;
            }
          }
        }
        if (isHeaderRow(parts)) return;
        var name = cleanCell(parts[0] || '');
        var id = cleanCell(parts[1] || '');
        var group = cleanCell(parts[2] || '');
        if (!name) { bad.push({ line: li + 1, raw: raw }); return; }
        if (name.length > 20) name = name.slice(0, 20);
        if (id) {
          var key = id.toLowerCase();
          if (seen[key]) { dupeIds.push({ line: li + 1, name: name, id: id }); return; }
          seen[key] = 1;
        }
        if (nameCount[name]) dupeNames.push({ line: li + 1, name: name });
        nameCount[name] = (nameCount[name] || 0) + 1;
        if (group.length > 12) group = group.slice(0, 12);
        rows.push({ name: name, id: id, group: group });
      });
    return { rows: rows, dupeIds: dupeIds, dupeNames: dupeNames, bad: bad, blank: blank };
  }

  /* ---------- 按学号更新（三种模式：空学号追加 / 已存在更新 / 新学号追加） ---------- */
  function planBySidUpdate(rows, participants) {
    var byId = {}, nameMap = {};
    (participants || []).forEach(function (p) {
      if (p.id) byId[String(p.id).toLowerCase()] = p;
      (nameMap[p.name] = nameMap[p.name] || []).push(p);
    });
    var updates = [], adds = [], dupNames = [];
    (rows || []).forEach(function (row) {
      var hit = row.id ? byId[String(row.id).toLowerCase()] : null;
      if (hit) {
        updates.push({ uid: hit.uid, sid: hit.id || '', name: row.name || '', group: row.group || '' });
        return;
      }
      adds.push({ name: row.name || '', id: row.id || '', group: row.group || '' });
      var list = nameMap[row.name] || [];
      var dup = list.some(function (x) {
        return !row.id || String(x.id || '').toLowerCase() !== String(row.id).toLowerCase();
      });
      if (dup) dupNames.push(row.name);
    });
    return { updates: updates, adds: adds, dupNames: dupNames };
  }

  /* ---------- 候选池过滤（三层：未抽中 / 未排除 / 分组范围） ---------- */
  /* list: [{uid, drawn, excluded, group}]；opts: {mode, scope, group} */
  function poolFilter(list, opts) {
    opts = opts || {};
    var arr = (list || []).slice();
    if (opts.mode === 'unique') arr = arr.filter(function (p) { return p && !p.drawn; });
    arr = arr.filter(function (p) { return p && !p.excluded; });
    var g = opts.group;
    if (opts.scope === 'group' && g && g !== 'all') {
      arr = arr.filter(function (p) { return g === '__none' ? !p.group : p.group === g; });
    }
    return arr;
  }

  /* ---------- 座位网格（纯函数） ---------- */
  /* 近方阵：n 人默认的行列 */
  function seatNearSquare(n) {
    n = Math.max(1, Math.round(Number(n) || 1));
    var cols = Math.ceil(Math.sqrt(n));
    var rows = Math.ceil(n / cols);
    return { rows: rows, cols: cols };
  }
  /* 自动扩容：行列容不下 n 人时行优先扩张（列 ≤ 行 加列，否则加行） */
  function seatFitGrid(rows, cols, n) {
    rows = Math.max(1, Math.round(Number(rows) || 1));
    cols = Math.max(1, Math.round(Number(cols) || 1));
    n = Math.max(0, Math.round(Number(n) || 0));
    if (!n) return { rows: 1, cols: 1 };
    while (rows * cols < n) {
      if (cols <= rows) cols++; else rows++;
      if (rows > n) { rows = n; cols = Math.ceil(n / rows); break; }
    }
    return { rows: rows, cols: cols };
  }
  /* 排序：先按座位号（有号在前，按号升序），再按旧网格位置，最后按录入顺序 */
  function seatOrderList(persons, numbers, oldGrid) {
    var pos = {};
    (oldGrid || []).forEach(function (u, i) { if (u && pos[u] == null) pos[u] = i; });
    var arr = (persons || []).slice();
    arr.sort(function (a, b) {
      var na = Number(numbers && numbers[a.uid]) || 0;
      var nb = Number(numbers && numbers[b.uid]) || 0;
      if (na && nb && na !== nb) return na - nb;
      if (na && !nb) return -1;
      if (!na && nb) return 1;
      var pa = pos[a.uid] == null ? 1e9 : pos[a.uid];
      var pb = pos[b.uid] == null ? 1e9 : pos[b.uid];
      return pa - pb || (Number(a.order) || 0) - (Number(b.order) || 0);
    });
    return arr.map(function (p) { return p.uid; });
  }
  /* 座位号清洗：只保留 1..9999 的唯一整数，同一号码先到先得 */
  function seatNumbersClean(numbers, uids) {
    var keep = null;
    if (Array.isArray(uids)) {
      keep = {};
      uids.forEach(function (u) { if (u) keep[u] = 1; });
    }
    var out = {}, used = {};
    var src = numbers && typeof numbers === 'object' ? numbers : {};
    Object.keys(src).forEach(function (uid) {
      if (keep && !keep[uid]) return;
      var no = Math.round(Number(src[uid]));
      if (!(no >= 1 && no <= 9999) || used[no]) return;
      used[no] = 1;
      out[uid] = no;
    });
    return out;
  }
  /* 座位号校验（导入前用）：entries [{uid, no}]
     返回 {ok, dup:[重复号], invalid:[非法号], empty:[缺号], max} */
  function seatValidateNumbers(entries) {
    var seen = {}, dup = [], invalid = [], empty = [], max = 0;
    (entries || []).forEach(function (e) {
      var raw = e && e.no;
      if (raw === '' || raw == null) { empty.push(e && e.uid); return; }
      var no = Math.round(Number(raw));
      if (!(no >= 1 && no <= 9999)) { invalid.push(raw); return; }
      if (seen[no]) dup.push(no); else seen[no] = 1;
      if (no > max) max = no;
    });
    return { ok: !dup.length && !invalid.length && !empty.length, dup: dup, invalid: invalid, empty: empty, max: max };
  }
  /* 网格里已入座且仍在校名单中的 uid 数（空格/失效 uid 不计） */
  function seatOccupiedCount(grid, validUids) {
    var seen = {}, n = 0;
    (grid || []).forEach(function (u) {
      if (!u || seen[u]) return;
      if (Array.isArray(validUids) && validUids.indexOf(u) < 0) return;
      seen[u] = 1; n++;
    });
    return n;
  }
  /* 不在网格中的 uid（未入座） */
  function seatUnseatedUids(uids, grid) {
    var inGrid = {};
    (grid || []).forEach(function (u) { if (u) inGrid[u] = 1; });
    return (uids || []).filter(function (u) { return !inGrid[u]; });
  }

  /* 座位热度：按历史里的 seat 索引聚合。返回 {counts, max, covered, capacity, total} */
  function seatHeat(history, rows, cols) {
    rows = Math.max(1, Math.round(Number(rows) || 1));
    cols = Math.max(1, Math.round(Number(cols) || 1));
    var cap = rows * cols;
    var counts = new Array(cap);
    for (var i = 0; i < cap; i++) counts[i] = 0;
    var max = 0, covered = 0, total = 0;
    (history || []).forEach(function (h) {
      if (!h || h.seat == null || h.seat === '') return;
      var idx = Math.round(Number(h.seat));
      if (!(idx >= 0 && idx < cap)) return;
      counts[idx]++;
      total++;
      if (counts[idx] > max) max = counts[idx];
    });
    counts.forEach(function (c) { if (c > 0) covered++; });
    return { counts: counts, max: max, covered: covered, capacity: cap, total: total };
  }

  /* ---------- 抽签 / 座位表 UI 纯逻辑（供 app.js 与回归测试共用） ---------- */
  /* 座位范围越界提示：返回具体文案，null 表示合法 */
  function seatRangeError(settings, seatmap, lang) {
    var S = settings || {};
    var sm = seatmap || {};
    var rows = Math.max(1, Number(sm.rows) || 1);
    var cols = Math.max(1, Number(sm.cols) || 1);
    if (S.seatRange === 'row' && Number(S.seatRangeIdx) > rows) {
      return lang === 'en'
        ? ('Row ' + S.seatRangeIdx + ' does not exist — there are ' + rows + ' rows.')
        : ('第 ' + S.seatRangeIdx + ' 排不存在，当前共 ' + rows + ' 排');
    }
    if (S.seatRange === 'col' && Number(S.seatRangeIdx) > cols) {
      return lang === 'en'
        ? ('Column ' + S.seatRangeIdx + ' does not exist — there are ' + cols + ' columns.')
        : ('第 ' + S.seatRangeIdx + ' 列不存在，当前共 ' + cols + ' 列');
    }
    return null;
  }
  /* 动画名解析：ANIMS 为 { id: {zh,en} } */
  function animName(map, id, lang) {
    var a = (map && map[id]) || (map && map.hsr) || (map && map.normal) || (map && map.classic) || { zh: '', en: '' };
    return lang === 'en' ? a.en : a.zh;
  }

  /* 名称→星效映射：集中配置表命中则用配置星级，未命中（或值非法）回退默认星级 */
  function starForName(map, name, fallback) {
    var key = name == null ? '' : String(name);
    if (map && key && Object.prototype.hasOwnProperty.call(map, key)) {
      var v = Number(map[key]);
      if (v >= 1 && v <= 5) return Math.floor(v);
    }
    return fallback;
  }

  /* 崩铁动画选片：5★ 传说 / 4★ 特殊 / 其余 普通；非法星级一律普通 */
  function hsrVideoFor(star) {
    var s = Number(star) || 0;
    if (s >= 5) return 'legend';
    if (s === 4) return 'special';
    return 'normal';
  }

  /* 抽卡开场视频选片键：anim = 'hsr' | 'genshin'，multi = 是否十连
     原神：5★ 分单抽/十连，4★ 分单抽/十连，3★ 共用一段；保底出 5★（单抽）走「捕获明光」 */
  function introKey(anim, star, multi, pity) {
    var s = Number(star) || 0;
    if (anim === 'genshin') {
      if (s >= 5) {
        if (!multi && (pity === '50' || pity === 'five')) return 'radiance';
        return multi ? 'fiveTen' : 'five';
      }
      if (s === 4) return multi ? 'fourTen' : 'four';
      return 'three';
    }
    return hsrVideoFor(s);
  }

  api.clamp100 = clamp100;
  api.normalizeStars = normalizeStars;
  api.defaultStars = defaultStars;
  api.starsTotal = starsTotal;
  api.percentOf = percentOf;
  api.applyPity = applyPity;
  api.luckBonus = luckBonus;
  api.hashStr = hashStr;
  api.createRng = createRng;
  api.seedSeq = seedSeq;
  api.aggregatePoints = aggregatePoints;
  api.cleanCell = cleanCell;
  api.isHeaderRow = isHeaderRow;
  api.parseImportLines = parseImportLines;
  api.planBySidUpdate = planBySidUpdate;
  api.poolFilter = poolFilter;
  api.seatNearSquare = seatNearSquare;
  api.seatFitGrid = seatFitGrid;
  api.seatOrderList = seatOrderList;
  api.seatNumbersClean = seatNumbersClean;
  api.seatValidateNumbers = seatValidateNumbers;
  api.seatOccupiedCount = seatOccupiedCount;
  api.seatUnseatedUids = seatUnseatedUids;
  api.seatHeat = seatHeat;
  api.seatRangeError = seatRangeError;
  api.animName = animName;
  api.starForName = starForName;
  api.hsrVideoFor = hsrVideoFor;
  api.introKey = introKey;

  var g = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this);
  g.__core__ = api;
})();
