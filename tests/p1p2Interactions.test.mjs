import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import { build } from 'esbuild';
import React from 'react';

// Shallow hook runner: execute the actual component event handlers, replacing only
// React's mounting lifecycle and browser export side effects. No DOM package needed.
let current;
const hooks = {
  ...React,
  useState(initial) {
    const owner = current, index = owner.cursor++;
    if (!(index in owner.slots)) owner.slots[index] = typeof initial === 'function' ? initial() : initial;
    return [owner.slots[index], (value) => { owner.slots[index] = typeof value === 'function' ? value(owner.slots[index]) : value; }];
  },
  useRef(initial) { return hooks.useState(() => ({ current: initial }))[0]; },
  useMemo(fn) { return fn(); },
  useCallback(fn) { return fn; },
  useEffect() {},
};
function mount(component, props) {
  const owner = { slots: [], cursor: 0 };
  return { render(next = props) { props = next; current = owner; owner.cursor = 0; try { return component(props); } finally { current = undefined; } } };
}
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return tree && typeof tree === 'object' && tree.props ? [tree, ...nodes(tree.props.children)] : [];
}
function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join('');
  return tree && typeof tree === 'object' ? text(tree.props?.children) : typeof tree === 'string' || typeof tree === 'number' ? String(tree) : '';
}
const button = (tree, label) => nodes(tree).find((node) => node.type === 'button' && text(node) === label);
const calls = [];
const require = createRequire(import.meta.url);
const bundle = await build({ stdin: { contents: `
  export * from './src/data/storage';
  export * from './src/data/classBatch';
  export * from './src/services/storageRepository';
  export { App } from './src/App';
  export { ExportPreview } from './src/components/ExportPreview';
  export { MistakeBankModal } from './src/components/MistakeBankModal';
  export { StudentSidebar } from './src/components/StudentSidebar';
  export { InstitutionDashboardModal } from './src/components/InstitutionDashboardModal';
  export { StorageBackupModal } from './src/components/StorageBackupModal';
`, resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'cjs',
external: ['react', 'react-dom', 'react-dom/server'], plugins: [{ name: 'export-side-effects', setup(build) {
  build.onResolve({ filter: /utils\/batchExport$/ }, () => ({ path: 'test:batch-export', external: true }));
} }] });
const mod = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)((id) => {
  if (id === 'react') return hooks;
  if (id === 'react-dom') return { flushSync: (fn) => fn(), createPortal: (node) => node };
  if (id === 'test:batch-export') return {
    exportClassZip: async (...args) => calls.push(['zip', ...args]),
    printClassWorksheets: async (...args) => calls.push(['print', ...args]),
  };
  return require(id);
}, mod, mod.exports);
const { createWorkspace, createStorageRepository, STORAGE_KEY, App, ExportPreview, MistakeBankModal, StudentSidebar,
  InstitutionDashboardModal, StorageBackupModal, deductBatchLessons } = mod.exports;
const noop = () => {};
function fixture(planName = '免费体验版') {
  const data = createWorkspace(), student = data.students[0], report = data.reportsByStudent[student.id][0];
  data.settings.planName = planName;
  report.isDraft = false;
  return { data, student, report };
}
function browser(t, values = {}) {
  for (const [key, value] of Object.entries(values)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
}

test('free batch ZIP/A4 clicks request contextual upgrades; paid plans execute, regardless of historical snapshot or omitted callback', async () => {
  for (const planName of ['免费体验版', '个体老师版', '工作室版']) {
    for (const callback of [true, false]) {
      const { data, student, report } = fixture(planName), reasons = [];
      // Entitlements must come from current settings, never a historical report snapshot.
      report.studioSnapshot = { ...data.settings, planName: '免费体验版' };
      const batch = { name: '数学班', date: report.date, totalStudents: 1, entries: [{ student, report }] };
      const ui = mount(ExportPreview, { student, report, reports: [report], settings: data.settings, batch,
        theme: 'emerald', onThemeChange: noop, onUpdateSettings: noop,
        ...(callback ? { onRequireUpgrade: (reason) => reasons.push(reason) } : {}) });
      calls.length = 0;
      for (const label of ['批量导出全班长图 (ZIP)', '批量打印全班 A4 错题单']) {
        const action = button(ui.render(), label);
        assert.equal(action.props.disabled, false);
        action.props.onClick();
        await setImmediate();
      }
      if (planName === '免费体验版') {
        assert.equal(calls.length, 0);
        assert.equal(reasons.length, callback ? 2 : 0);
        assert.match(text(ui.render()), /需开通付费版/);
      } else {
        assert.deepEqual(calls.map((call) => call[0]), ['zip', 'print']);
        assert.ok(calls.every((call) => call[1] === batch && call[2] === data.settings));
        assert.equal(reasons.length, 0);
      }
    }
  }
});

test('pre-exam selection and preview remain open to Free; only paid print reaches window.print, optional callbacks are safe', async (t) => {
  let prints = 0;
  browser(t, { document: { fonts: { ready: Promise.resolve() }, body: {} }, window: { print: () => prints++ } });
  for (const planName of ['免费体验版', '个体老师版', '工作室版']) {
    for (const callback of [true, false]) {
      const { data } = fixture(planName), reasons = [];
      const ui = mount(MistakeBankModal, { data, onClose: noop, ...(callback ? { onRequireUpgrade: (reason) => reasons.push(reason) } : {}) });
      let tree = ui.render();
      nodes(tree).find((node) => node.type === 'input' && node.props['aria-label']?.startsWith('选择错题：')).props.onChange({ target: { checked: true } });
      tree = ui.render();
      assert.match(text(tree), /试卷预览/);
      const action = button(tree, '一键生成《考前错题清零卷》(A4 打印)');
      assert.equal(action.props.disabled, false);
      const before = prints;
      action.props.onClick();
      await setImmediate();
      assert.equal(prints - before, planName === '免费体验版' ? 0 : 1);
      assert.equal(reasons.length, planName === '免费体验版' && callback ? 1 : 0);
    }
  }
});

test('student cap clicks open contextual pricing at 3/50 and permit adding below each limit', () => {
  for (const [planName, limit] of [['免费体验版', 3], ['个体老师版', 50]]) {
    for (const count of [limit - 1, limit]) {
      const { data, student } = fixture(planName), reasons = [];
      const ui = mount(StudentSidebar, { settings: data.settings, students: Array.from({ length: count }, (_, i) => ({ ...student, id: `s${i}` })),
        selectedStudentId: 's0', onOpenPricing: (reason) => reasons.push(reason) });
      const action = nodes(ui.render()).find((node) => node.type === 'button' && text(node).includes('新增'));
      action.props.onClick();
      assert.equal(reasons.length, count === limit ? 1 : 0);
      if (count === limit) assert.ok(reasons[0].includes(`${limit} 名学生上限`));
      else assert.ok(nodes(ui.render()).some((node) => node.type === 'form'));
    }
  }
});

test('Free institution dashboard switches both views without any upgrade gate', () => {
  const { data } = fixture(), ui = mount(InstitutionDashboardModal, { data, onClose: noop, onBatchDelivery: noop, onRenewal: noop });
  assert.match(text(ui.render()), /主讲老师视图/);
  button(ui.render(), '助教视图').props.onClick();
  assert.match(text(ui.render()), /教务助教视图/);
  button(ui.render(), '主讲视图').props.onClick();
  assert.match(text(ui.render()), /主讲老师视图/);
});

test('attendance modal deduction re-renders the selected low-lesson list and count immediately', () => {
  const { data, student } = fixture();
  let students = [{ ...student, id: 's0', name: '即将低课时', remainingLessons: 3 }, { ...student, id: 's1', name: '尚有课时', remainingLessons: 4 }];
  const props = () => ({ settings: data.settings, students, selectedStudentId: 's0', onOpenPricing: noop,
    onBatchDeduct: (ids) => { students = deductBatchLessons(students, ids); } });
  const ui = mount(StudentSidebar, props());
  button(ui.render(), '低课时预警（≤2 课时）· 0').props.onClick();
  button(ui.render(), '批量消课').props.onClick();
  button(ui.render(), '确认扣减 2 位实到学生').props.onClick();
  const tree = ui.render(props());
  assert.ok(button(tree, '低课时预警（≤2 课时）· 1'));
  assert.match(text(tree), /即将低课时/);
  assert.doesNotMatch(text(tree), /尚有课时/);
  assert.equal(students[0].remainingLessons, 2);
});

test('JSON backup download records the actual workspace and immediately clears the count and reminder', (t) => {
  const { data, student, report } = fixture();
  data.reportsByStudent[student.id] = Array.from({ length: 5 }, (_, i) => ({ ...report, id: `r${i}` }));
  const entries = new Map(), repository = createStorageRepository({ storage: { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) } });
  let downloads = 0, notifications = 0;
  browser(t, { document: { createElement: () => ({ click: () => downloads++ }) } });
  const ui = mount(StorageBackupModal, { data, repository, status: { state: 'local' }, onClose: noop, onBackupExported: () => notifications++ });
  assert.match(text(ui.render()), /累计新增 5 份正式反馈/);
  button(ui.render(), '导出本地 JSON 备份').props.onClick();
  assert.equal(downloads, 1);
  assert.equal(notifications, 1);
  assert.equal(repository.getUnbackedReportCount(data), 0);
  assert.doesNotMatch(text(ui.render()), /累计新增 5 份正式反馈|立即导出完整备份包/);
});

test('App derives live archive and backup badges, forwards cap reasons, and leaves study/dashboard entry points open', (t) => {
  const { data, student, report } = fixture();
  data.reportsByStudent[student.id] = Array.from({ length: 5 }, (_, i) => ({ ...report, id: `r${i}`, originalQuestion: `题目${i}` }));
  data.selectedReportIds[student.id] = 'r0';
  const entries = new Map([[STORAGE_KEY, JSON.stringify(data)]]);
  browser(t, { window: { location: { pathname: '/', search: '' } }, localStorage: { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) } });
  const root = mount(App, {}).render(), ui = mount(root.type, root.props);
  let tree = ui.render();
  assert.ok(button(tree, '错题库(5)'));
  assert.match(text(tree), /新增 5 份未备份/);
  const sidebar = nodes(tree).find((node) => node.type === StudentSidebar);
  sidebar.props.onOpenPricing('达到学生上限');
  tree = ui.render();
  const pricing = nodes(tree).find((node) => node.props.upgradePrompt === '达到学生上限');
  assert.ok(pricing);
  pricing.props.onClose();
  button(ui.render(), '机构看板').props.onClick();
  assert.ok(nodes(ui.render()).some((node) => typeof node.props.onBatchDelivery === 'function'));
  const more = nodes(ui.render()).find((node) => node.type === 'button' && text(node).includes('更多场景'));
  more.props.onClick();
  const study = nodes(ui.render()).find((node) => node.type === 'button' && text(node).includes('晚托伴学核销'));
  study.props.onClick();
  assert.ok(nodes(ui.render()).some((node) => node.props['aria-label'] === '晚托记录与日报'));
});
