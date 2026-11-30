#!/usr/bin/env node
/* ============================================================
   regression.test.js — 核心纯函数回归测试（Node 直接运行）
   运行方式：node test/regression.test.js
   覆盖：概率合计、保底计数、幸运值、种子复现一致性、
        积分汇总、名单导入解析、按学号更新三模式。
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'core.js'), 'utf8');
const ctx = { console };
vm.createContext(ctx);
vm.runInContext(src, ctx, { filename: 'core.js' });
const T = ctx.__core__;
if (!T) { console.error('FAIL: core.js 未挂载 __core__'); process.exit(1); }

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.error('  FAIL ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
function eq(name, actual, expected) {
  ok(name, JSON.stringify(actual) === JSON.stringify(expected), { actual, expected });
}

console.log('== 概率 ==');
const d = T.defaultStars();
eq('默认概率合计 100', T.starsTotal(d), 100);
eq('负值钳制为 0', T.normalizeStars({ 5: -5, 4: 8, 3: 20, 2: 30, 1: 40 })[5], 0);
eq('超过 100 钳制为 100', T.normalizeStars({ 5: 250, 4: 8, 3: 20, 2: 30, 1: 40 })[5], 100);
eq('小数四舍五入', T.normalizeStars({ 5: 2.4, 4: 8, 3: 20, 2: 30, 1: 39.6 })[5], 2);
const pct = T.percentOf({ 5: 5, 4: 4, 3: 3, 2: 2, 1: 1 });
const pctSum = [5, 4, 3, 2, 1].reduce(function (a, k) { return a + pct[k]; }, 0);
ok('权重换算百分比合计 100（±0.001）', Math.abs(pctSum - 100) < 0.001, pctSum);
eq('权重 5★ 百分比', pct[5], 33.3333);
eq('空权重百分比全 0', T.percentOf({}), { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 });

console.log('== 保底计数 ==');
eq('未达 49 抽、未出 5★ → 计数 +1', T.applyPity(10, 3, true).c5, 11);
eq('抽出 5★ → 计数清零', T.applyPity(10, 5, true).c5, 0);
eq('49 抽未出 5★ → 下一抽强制 5★', T.applyPity(49, 3, true), { c5: 0, forced: true });
eq('强制后计数归零', T.applyPity(49, 5, true).c5, 0);
eq('关闭保底 → 计数不变', T.applyPity(10, 3, false), { c5: 10, forced: false });
/* 模拟 55 连抽全 3★：第 50 抽（c5=49）强制 5★ 并清零 */
let c5 = 0, forcedAt = -1;
for (let i = 0; i < 55; i++) {
  const r = T.applyPity(c5, 3, true);
  c5 = r.c5;
  if (r.forced) forcedAt = i + 1;
}
ok('55 连 3★ 时第 50 抽触发强制', forcedAt === 50, { forcedAt });
eq('触发后重新计数', c5, 5);

console.log('== 幸运值 ==');
eq('未开启 → 0', T.luckBonus(30, false, 1), 0);
eq('步长 0 → 0', T.luckBonus(30, true, 0), 0);
eq('按未出 5★ 计数累加', T.luckBonus(30, true, 1), 30);
eq('封顶 60', T.luckBonus(80, true, 1), 60);

console.log('== 种子复现一致性 ==');
const a1 = T.seedSeq('class-2026', 8), a2 = T.seedSeq('class-2026', 8);
eq('相同种子两次序列完全一致', a1, a2);
const b = T.seedSeq('another-seed', 8);
ok('不同种子序列不同', JSON.stringify(a1) !== JSON.stringify(b));
ok('哈希稳定（FNV-1a 32 位）', /^[0-9a-f]{8}$/.test(T.hashStr('class-2026')));
eq('哈希值可复现', T.hashStr('class-2026'), T.hashStr('class-2026'));
ok('随机数落在 [0,1)', a1.every(function (x) { return x >= 0 && x < 1; }));

console.log('== 积分汇总 ==');
const log = [
  { uid: 'p1', delta: 3 },
  { uid: 'p1', delta: -1 },
  { uid: 'p4', delta: 2 },
  { uid: 'p9', delta: 0 },          // 0 分应忽略
  { uid: '', delta: 5 },            // 无 uid 应忽略
  { uid: 'p4', delta: -2 }
];
const agg = T.aggregatePoints(log);
eq('p1 净分 +2', agg.net.p1, 2);
eq('p4 净分 0', agg.net.p4, 0);
eq('p1 加分合计 3', agg.byUid.p1.pos, 3);
eq('p1 扣分合计 -1', agg.byUid.p1.neg, -1);
eq('p1 加分次数 1', agg.byUid.p1.posN, 1);
eq('p1 扣分次数 1', agg.byUid.p1.negN, 1);
eq('总加分 5', agg.pos, 5);
eq('总扣分 -3', agg.neg, -3);
const empty = T.aggregatePoints([]);
eq('空流水 → 空汇总', empty.net, {});

console.log('== 导入解析 ==');
const text = [
  '姓名,学号,分组',
  '张三,2024001,一班',
  '李四，2024002，二班',
  '',
  '王五 2024003 三班',
  '张三,2024001,一班',            // 文件内学号重复 → 跳过
  '赵六,2024009,C',               // 新学号 → 追加
  '2024004',                      // 仅一个词 → 视为姓名（与 app 行为一致）
  '   '                           // 空白行
].join('\n');
const parsed = T.parseImportLines(text, [], []);
eq('有效行数 5', parsed.rows.length, 5);
eq('文件内学号重复跳过 1', parsed.dupeIds.length, 1);
eq('无姓名行 0（单词行视为姓名）', parsed.bad.length, 0);
eq('空行 2（空串与纯空白）', parsed.blank, 2);
eq('首行姓名', parsed.rows[0].name, '张三');
eq('中文逗号分隔', parsed.rows[1].name, '李四');
eq('空格分隔三列', parsed.rows[2].name, '王五');
eq('新学号行分组', parsed.rows[3].group, 'C');
eq('单词行视为姓名', parsed.rows[4].name, '2024004');

console.log('== 按学号更新（三模式） ==');
const roster = [
  { uid: 'p1', name: '张三旧', id: '2024001', group: '旧组', order: 1 },
  { uid: 'p2', name: '李四', id: '2024002', group: 'A', order: 2 }
];
const rows = [
  { name: '张三新', id: '2024001', group: '新组' },   // 模式 1：学号已存在 → 更新
  { name: '王五', id: '2024009', group: 'B' },        // 模式 2：新学号 → 追加
  { name: '李四', id: '' },                           // 模式 3：空学号 → 追加（且与名单同名 → 重名提示）
  { name: '李四', id: '2024002' }                     // 同名同学号 → 更新（不算重名）
];
const plan = T.planBySidUpdate(rows, roster);
eq('更新 2 条', plan.updates.length, 2);
eq('追加 2 条', plan.adds.length, 2);
eq('重名提示 1（李四空学号且同名已存在）', plan.dupNames.length, 1);
eq('更新目标 uid', plan.updates[0].uid, 'p1');
eq('更新姓名', plan.updates[0].name, '张三新');
eq('更新分组', plan.updates[0].group, '新组');
eq('追加保留学号', plan.adds[0].id, '2024009');
eq('空学号追加为空', plan.adds[1].id, '');
eq('空学号追加姓名', plan.adds[1].name, '李四');
/* 应用计划，验证与 handler 行为一致 */
const after = roster.map(function (p) { return Object.assign({}, p); });
plan.updates.forEach(function (u) {
  const p = after.find(function (x) { return x.uid === u.uid; });
  if (u.name) p.name = u.name;
  if (u.group) p.group = u.group;
});
plan.adds.forEach(function (a2) {
  after.push({ uid: 'new' + after.length, name: a2.name, id: a2.id, group: a2.group, drawn: false, count: 0, order: after.length + 1 });
});
eq('应用后人数 4', after.length, 4);
eq('应用后张三姓名', after[0].name, '张三新');
eq('应用后张三分组', after[0].group, '新组');
eq('新增王五在末尾', after[2].name, '王五');
eq('新增李四无学号', after[3].id, '');
eq('新增李四姓名', after[3].name, '李四');

console.log('== 候选池过滤（三层） ==');
const seatRoster = [
  { uid: 'a', id: 'A1', group: 'G1', drawn: false, excluded: false },
  { uid: 'b', id: 'A2', group: 'G1', drawn: true, excluded: false },
  { uid: 'c', id: 'A3', group: 'G2', drawn: false, excluded: false },
  { uid: 'd', id: 'A4', group: 'G2', drawn: false, excluded: true },
  { uid: 'e', id: '', group: '', drawn: false, excluded: false },
];
eq('unique 过滤已抽中', T.poolFilter(seatRoster, { mode: 'unique' }).map(p => p.uid), ['a', 'c', 'e']);
eq('过滤已排除', T.poolFilter(seatRoster, { mode: 'repeat' }).map(p => p.uid), ['a', 'b', 'c', 'e']);
eq('分组范围 G1', T.poolFilter(seatRoster, { mode: 'repeat', scope: 'group', group: 'G1' }).map(p => p.uid), ['a', 'b']);
eq('分组范围 __none', T.poolFilter(seatRoster, { mode: 'repeat', scope: 'group', group: '__none' }).map(p => p.uid), ['e']);
eq('unique + 分组 + 排除 叠加', T.poolFilter(seatRoster, { mode: 'unique', scope: 'group', group: 'G1' }).map(p => p.uid), ['a']);
eq('空名单返回空', T.poolFilter([], { mode: 'unique' }), []);

console.log('== 座位网格纯函数 ==');
eq('7 人近方阵', T.seatNearSquare(7), { rows: 3, cols: 3 });
eq('47 人近方阵', T.seatNearSquare(47), { rows: 7, cols: 7 });
eq('1 人近方阵', T.seatNearSquare(1), { rows: 1, cols: 1 });
eq('0 人兜底 1×1', T.seatNearSquare(0), { rows: 1, cols: 1 });
eq('1×4 容不下 7 人 → 2×4', T.seatFitGrid(1, 4, 7), { rows: 2, cols: 4 });
eq('3×3 容得下 7 人 → 不变', T.seatFitGrid(3, 3, 7), { rows: 1 * 3, cols: 3 });
eq('2×5 容得下 9 人 → 不变', T.seatFitGrid(2, 5, 9), { rows: 2, cols: 5 });
eq('0 人 → 1×1', T.seatFitGrid(0, 0, 0), { rows: 1, cols: 1 });
eq('10 人 1×1 → 4×3 或更大且容量≥10', T.seatFitGrid(1, 1, 10).rows * T.seatFitGrid(1, 1, 10).cols >= 10, true);
eq('按座位号升序', T.seatOrderList([{ uid: 'x', order: 1 }, { uid: 'y', order: 2 }], { x: 5, y: 2 }, []), ['y', 'x']);
eq('无号时按旧网格位置', T.seatOrderList([{ uid: 'x', order: 1 }, { uid: 'y', order: 2 }], {}, ['y', 'x']), ['y', 'x']);
eq('有号优先于无号', T.seatOrderList([{ uid: 'x', order: 1 }, { uid: 'y', order: 2 }], { x: 3 }, []), ['x', 'y']);
eq('同号按录入顺序', T.seatOrderList([{ uid: 'x', order: 2 }, { uid: 'y', order: 1 }], {}, []), ['y', 'x']);
eq('座位号去重（先到先得）', T.seatNumbersClean({ x: 1, y: 1, z: 2 }, ['x', 'y', 'z']), { x: 1, z: 2 });
eq('座位号剔除非法值', T.seatNumbersClean({ x: 0, y: -3, z: 'abc', w: 7 }, ['x', 'y', 'z', 'w']), { w: 7 });
eq('座位号剔除已离名单的 uid', T.seatNumbersClean({ x: 1, gone: 2 }, ['x']), { x: 1 });
eq('座位号允许大于人数（留缺口）', T.seatNumbersClean({ x: 9 }, ['x']), { x: 9 });
const bad = T.seatValidateNumbers([{ uid: 'x', no: 1 }, { uid: 'y', no: 1 }]);
eq('重复号码被标记', bad.dup, [1]);
eq('重复 → 校验失败', bad.ok, false);
eq('合法号码通过', T.seatValidateNumbers([{ uid: 'x', no: 1 }, { uid: 'y', no: 3 }]).ok, true);
eq('非法号码被标记', T.seatValidateNumbers([{ uid: 'x', no: 0 }]).invalid, [0]);
eq('缺号被标记', T.seatValidateNumbers([{ uid: 'x', no: '' }]).empty, ['x']);
eq('已入座计数（重复/失效不计）', T.seatOccupiedCount(['a', 'b', 'a', null, 'zz'], ['a', 'b']), 2);
eq('未入座 uid', T.seatUnseatedUids(['a', 'b', 'c'], ['a', null, 'c']), ['b']);

console.log('== 座位热度（seatHeat） ==');
const heat1 = T.seatHeat([{ seat: 0 }, { seat: 0 }, { seat: 8 }, { seat: 99 }, {}], 3, 3);
eq('空格与越界不计入', heat1.total, 3);
eq('最高次数', heat1.max, 2);
eq('覆盖座位数', heat1.covered, 2);
eq('容量', heat1.capacity, 9);
eq('按格计数', heat1.counts, [2, 0, 0, 0, 0, 0, 0, 0, 1]);
eq('空历史不报错', T.seatHeat([], 2, 2), { counts: [0, 0, 0, 0], max: 0, covered: 0, capacity: 4, total: 0 });
eq('字符串 seat 兼容', T.seatHeat([{ seat: '4' }], 2, 2).counts[0], 0);
eq('字符串 seat 计数', T.seatHeat([{ seat: '0' }], 2, 2).counts[0], 1);
eq('未入座 uid 过滤', T.seatUnseatedUids(['a', 'b'], ['a']), ['b']);

console.log('== 抽签 / 座位表 UI 纯逻辑 ==');
// 已抽中判定：unique 模式过滤 drawn（poolFilter）
const drawRoster = [
  { uid: 'a', drawn: true, excluded: false, group: 'G1' },
  { uid: 'b', drawn: false, excluded: false, group: 'G1' },
  { uid: 'c', drawn: false, excluded: true, group: 'G2' },
];
eq('unique 过滤已抽中', T.poolFilter(drawRoster, { mode: 'unique' }).map(p => p.uid), ['b']);
eq('repeat 不过滤已抽中', T.poolFilter(drawRoster, { mode: 'repeat' }).map(p => p.uid), ['a', 'b']);
// 越界提示
eq('排越界提示（中文）', T.seatRangeError({ seatRange: 'row', seatRangeIdx: 30 }, { rows: 6, cols: 4 }, 'zh'), '第 30 排不存在，当前共 6 排');
eq('列越界提示（英文）', T.seatRangeError({ seatRange: 'col', seatRangeIdx: 9 }, { rows: 6, cols: 4 }, 'en'), 'Column 9 does not exist — there are 4 columns.');
eq('范围合法返回 null', T.seatRangeError({ seatRange: 'row', seatRangeIdx: 3 }, { rows: 6, cols: 4 }, 'zh'), null);
eq('全量范围返回 null', T.seatRangeError({ seatRange: 'all' }, { rows: 6, cols: 4 }, 'zh'), null);
// 动画名解析（只有 普通/崩铁 两种）
const animMap = { normal: { zh: '🎬 普通', en: '🎬 Normal' }, hsr: { zh: '🌌 崩铁', en: '🌌 HSR' } };
eq('动画名中文', T.animName(animMap, 'hsr', 'zh'), '🌌 崩铁');
eq('动画名英文', T.animName(animMap, 'normal', 'en'), '🎬 Normal');
eq('动画名回退 hsr', T.animName(animMap, 'nope', 'en'), '🌌 HSR');
// 名称→星效映射：命中用配置星级，未命中/非法值回退默认星级
const fxMap = { '张三': 5, '李四': 4, '坏值': 9 };
eq('名称星效命中5星', T.starForName(fxMap, '张三', 2), 5);
eq('名称星效命中4星', T.starForName(fxMap, '李四', 2), 4);
eq('名称星效未命中回退', T.starForName(fxMap, '王五', 3), 3);
eq('名称星效非法值回退', T.starForName(fxMap, '坏值', 3), 3);
eq('名称星效空名回退', T.starForName(fxMap, '', 1), 1);
eq('名称星效空表回退', T.starForName({}, '张三', 4), 4);
// 崩铁选片：5★ 传说 / 4★ 特殊 / 其余 普通
eq('崩铁选片5星传说', T.hsrVideoFor(5), 'legend');
eq('崩铁选片4星特殊', T.hsrVideoFor(4), 'special');
eq('崩铁选片3星普通', T.hsrVideoFor(3), 'normal');
eq('崩铁选片非法星级普通', T.hsrVideoFor(0), 'normal');
// 开场视频选片（崩铁 / 原神，区分单抽与十连、保底明光）
eq('崩铁5星传说', T.introKey('hsr', 5, false), 'legend');
eq('崩铁4星十连特殊', T.introKey('hsr', 4, true), 'special');
eq('崩铁3星普通', T.introKey('hsr', 3, false), 'normal');
eq('原神5星单抽', T.introKey('genshin', 5, false), 'five');
eq('原神5星十连', T.introKey('genshin', 5, true), 'fiveTen');
eq('原神5星单抽保底走明光', T.introKey('genshin', 5, false, '50'), 'radiance');
eq('原神5星十连不走明光', T.introKey('genshin', 5, true, '50'), 'fiveTen');
eq('原神4星单抽', T.introKey('genshin', 4, false), 'four');
eq('原神4星十连', T.introKey('genshin', 4, true), 'fourTen');
eq('原神3星单抽', T.introKey('genshin', 3, false), 'three');
eq('原神3星十连共用', T.introKey('genshin', 3, true), 'three');
eq('原神缺省星级按3星', T.introKey('genshin', 0, false), 'three');

console.log('');
console.log('结果：' + pass + ' 通过，' + fail + ' 失败');
process.exit(fail ? 1 : 0);
