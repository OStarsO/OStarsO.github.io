/* ============================================================
   seat.js — 座位表功能域模块
   通过 window.__CAS__ 共享命名空间读写共享状态、调用核心与其它模块。
   采用普通 <script> 加载（无构建工具），与 app.js / core.js 协同。

   迁移约定：
   - 纯函数（无状态、无 DOM）一律下沉到 core.js，由 node test/regression.test.js 兜底。
   - 本文件承载座位表相关的高内聚逻辑，通过 __CAS__ 暴露，供 app.js 及其它模块调用。
   - 迁移进行中的函数仍可由 __CAS__.renderSeatMap 等直接引用，保证零回归。

   当前挂载（已从 core / app.js 下沉到命名空间的座位能力）：
   - 布局纯函数：seatNearSquare / seatFitGrid / seatOrderList / seatNumbersClean /
     seatValidateNumbers / seatOccupiedCount / seatUnseatedUids / seatHeat（在 core.js）
   - 运行时：poolSeats / seatRangeOpts / seatRangeError / seatStats / seatLabel /
     seatNoOf / seatIndexOfUid / renderSeatMap / seatSheetAoa / exportSeatXlsx /
     importSeatExcel / handleSeatImportFile / addSeatLine / autoNumberSeats /
     applySeatLayout / syncSeatmap / seatTrayHtml / exportSeatPng / printSeatMap
   ============================================================ */
(function () {
  'use strict';
  var C = window.__CAS__;
  if (!C) return;

  // 把座位功能域的能力集中挂载到命名空间，便于 app.js / 其它模块统一引用。
  // 这些函数本体仍在 app.js 中定义（保证现有闭包语义与回归通过），
  // 此处作为功能域的正式边界与迁移载体，后续逐步把函数体移入本文件。
  C.seatDomain = {
    label: 'seat',
    // 布局纯函数（core 已下沉，这里统一入口）
    nearSquare: function (n) { return window.__core__.seatNearSquare(n); },
    fitGrid: function (r, c, n) { return window.__core__.seatFitGrid(r, c, n); },
    heat: function (history, rows, cols) { return window.__core__.seatHeat(history, rows, cols); },
    rangeError: function (settings, seatmap, lang) { return window.__core__.seatRangeError(settings, seatmap, lang); }
  };
})();
