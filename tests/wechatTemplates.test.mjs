import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const bundled = await build({ entryPoints: ['src/data/wechatTemplates.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { createWechatTemplates, WECHAT_CATEGORIES } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);

test('six distinct communication scenarios interpolate the selected student and teacher in every script', () => {
  const student = Object.freeze({ name: '林晓', grade: '初三', subject: '英语', remainingLessons: 3 });
  const settings = Object.freeze({ teacherName: '陈老师' });
  const templates = createWechatTemplates(student, settings);
  assert.equal(templates.length, 6);
  assert.equal(new Set(templates.map((item) => item.id)).size, 6);
  assert.deepEqual(templates.map((item) => item.title), [
    '课时不足优雅续费提醒', '试听课后专业跟进', '考前冲刺阶段沟通',
    '进步喜报与自然转介绍', '作业拖拉/分心家校协同', '月度成长报告发送配套开场白',
  ]);
  for (const template of templates) {
    for (const value of ['林晓', '初三', '英语', '剩余 3 课时', '陈老师']) assert.ok(template.text.includes(value));
    assert.doesNotMatch(template.text, /undefined|null|\$\{|保证提分|最后名额|立即续费/);
    assert.match(template.text, /【待填写：/);
    assert.ok(template.text.length > 120);
  }
  assert.deepEqual(createWechatTemplates(student, settings), templates);
});

test('new students, zero lessons and literal punctuation do not leak previous personalization or mutate categories', () => {
  const before = JSON.stringify(WECHAT_CATEGORIES);
  const first = createWechatTemplates({ name: '小明', grade: '小学五年级', subject: '数学', remainingLessons: 12 }, { teacherName: '王老师' });
  first[0].text = '老师的自定义草稿';
  const next = createWechatTemplates({ name: '李$&同学', grade: '高二', subject: '物理', remainingLessons: 0 }, { teacherName: '周「老师」' });
  for (const template of next) {
    for (const value of ['李$&同学', '高二', '物理', '剩余 0 课时', '周「老师」']) assert.ok(template.text.includes(value));
    assert.doesNotMatch(template.text, /小明|小学五年级|王老师|自定义草稿/);
  }
  assert.equal(JSON.stringify(WECHAT_CATEGORIES), before);
});
