/* ============================================================
   points.js — 课堂积分功能域模块
   通过 window.__CAS__ 共享命名空间读写共享状态、调用核心与其它模块。
   采用普通 <script> 加载（无构建工具），与 app.js / core.js 协同。

   迁移约定：
   - 积分汇总纯逻辑 aggregatePoints 已下沉 core.js，由 node test 兜底。
   - 本文件承载积分加减 / 流水 / 导出的运行时逻辑，通过 __CAS__ 暴露。
   - 迁移进行中的函数仍可由 __CAS__.applyPoints / exportPoints / recountPoints 等直接引用。

   当前挂载（已从 core / app.js 下沉到命名空间的积分能力）：
   - 纯函数：aggregatePoints（在 core.js）
   - 运行时：applyPoints / exportPoints / exportPointsJson / recountPoints
   ============================================================ */
(function () {
  'use strict';
  var C = window.__CAS__;
  if (!C) return;

  C.pointsDomain = {
    label: 'points',
    aggregate: function (log) { return window.__core__.aggregatePoints(log || []); }
  };
})();
