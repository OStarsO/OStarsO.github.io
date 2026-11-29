/* ============================================================
   draw.js — 抽签功能域模块（名字 / 学号 / 座位号 / 座位四种模式）
   通过 window.__CAS__ 共享命名空间读写共享状态、调用核心与其它模块。
   采用普通 <script> 加载（无构建工具），与 app.js / core.js 协同。

   迁移约定：
   - 概率 / 保底 / 种子 / 候选池纯逻辑已下沉 core.js，由 node test 兜底。
   - 本文件承载抽签演出与结果落盘的运行时逻辑，通过 __CAS__ 暴露。
   - 迁移进行中的函数仍可由 __CAS__.drawSingle / drawTen / registerDraw 等直接引用。

   当前挂载（已从 core / app.js 下沉到命名空间的抽签能力）：
   - 纯函数：clamp100 / normalizeStars / percentOf / applyPity / luckBonus /
     hashStr / createRng / seedSeq / poolFilter（在 core.js）
   - 运行时：pool / poolIds / poolSeats / poolNumbers / drawSingle / drawTen /
     registerDraw / rollStar / rnd / startSeed / syncDrawModeUI / renderStageNote
   ============================================================ */
(function () {
  'use strict';
  var C = window.__CAS__;
  if (!C) return;

  // 抽签功能域的正式边界与迁移载体。概率/保底/候选池过滤统一走 core 纯函数，
  // 保证「四种抽取模式共用同一套 drawn/excluded/分组/unique 过滤」这一约束在测试层可验证。
  C.drawDomain = {
    label: 'draw',
    modes: ['name', 'id', 'number', 'seat'],
    poolFilter: function (list, opts) { return window.__core__.poolFilter(list, opts); },
    applyPity: function (c5, star, fiftyFive) { return window.__core__.applyPity(c5, star, fiftyFive); },
    luckBonus: function (c5, lucky, step) { return window.__core__.luckBonus(c5, lucky, step); }
  };
})();
