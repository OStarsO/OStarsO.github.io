/* ============================================================
   importer.js — 导入 / 导出功能域模块（名单 + 座位表 Excel/CSV/JSON）
   通过 window.__CAS__ 共享命名空间读写共享状态、调用核心与其它模块。
   采用普通 <script> 加载（无构建工具），与 app.js / core.js 协同。

   迁移约定：
   - 名单导入解析纯逻辑 parseImportLines / planBySidUpdate 已下沉 core.js，由 node test 兜底。
   - 本文件承载 Excel/CSV/JSON 读取、预览、落盘的运行时逻辑，通过 __CAS__ 暴露。
   - 迁移进行中的函数仍可由 __CAS__.parseImport / renderImportPreview /
     seatSheetAoa / exportSeatXlsx / importSeatExcel / handleSeatImportFile 等直接引用。

   当前挂载（已从 core / app.js 下沉到命名空间的导入/导出能力）：
   - 纯函数：cleanCell / isHeaderRow / parseImportLines / planBySidUpdate（在 core.js）
   - 运行时：parseImport / renderImportPreview / loadSheetJS / sheetNamesOf / sheetToText /
     fillSheetSelect / readFileText / seatSheetAoa / exportSeatXlsx / importSeatExcel /
     handleSeatImportFile
   ============================================================ */
(function () {
  'use strict';
  var C = window.__CAS__;
  if (!C) return;

  C.importerDomain = {
    label: 'importer',
    parseImportLines: function (text, existingIds, existingNames) {
      return window.__core__.parseImportLines(text, existingIds, existingNames);
    },
    planBySidUpdate: function (rows, participants) {
      return window.__core__.planBySidUpdate(rows, participants);
    }
  };
})();
