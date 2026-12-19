#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCodeStore, PLAN_CATALOG } from './codeStore.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataFile = process.env.CODES_FILE || path.join(__dirname, 'data', 'codes.json');
const store = createCodeStore(dataFile);

const tier = process.argv[2] || 'trial';
const count = Math.min(100, Math.max(1, Number(process.argv[3] || 5)));
const note = process.argv[4] || '';

if (!PLAN_CATALOG[tier]) {
  console.error(`用法: node server/gen-codes.mjs <trial|pro|studio|pack> [数量] [备注]`);
  console.error(`可选档位: ${Object.keys(PLAN_CATALOG).join(', ')}`);
  process.exit(1);
}

const created = store.generateCodes(tier, count, note);
console.log(`\n✅ 已生成 ${created.length} 个【${PLAN_CATALOG[tier].label}】激活码：\n`);
for (const item of created) {
  console.log(`  ${item.code}   (${item.planName} · ${item.totalCredits}次AI额度)`);
}
console.log(`\n已写入: ${dataFile}\n`);
