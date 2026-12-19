import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const PLAN_CATALOG = {
  seed: {
    planName: '个体老师版',
    credits: 100,
    hideWatermark: true,
    label: '视频号种子共创 (免费1年·首批100次)',
  },
  trial: {
    planName: '个体老师版',
    credits: 60,
    hideWatermark: true,
    label: '首月体验卡 (¥19.9)',
  },
  pro: {
    planName: '个体老师版',
    credits: 1200,
    hideWatermark: true,
    label: '个体老师年费版 (¥599)',
  },
  studio: {
    planName: '工作室版',
    credits: 6000,
    hideWatermark: true,
    label: '工作室门店版 (¥1999)',
  },
  pack: {
    planName: '个体老师版',
    credits: 100,
    hideWatermark: true,
    label: 'AI 算力加油包 (¥49)',
  },
};

export function createCodeStore(filePath) {
  const dir = path.dirname(filePath);

  function ensureStore() {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(filePath)) {
      const seed = { codes: {}, freeTrials: {} };
      fs.writeFileSync(filePath, JSON.stringify(seed, null, 2), 'utf8');
    }
  }

  function readData() {
    ensureStore();
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      // Retire the historical public demo credential in existing installations too.
      if (parsed.codes) delete parsed.codes['QT-DEMO-2026'];
      return {
        codes: parsed.codes && typeof parsed.codes === 'object' ? parsed.codes : {},
        freeTrials:
          parsed.freeTrials && typeof parsed.freeTrials === 'object' ? parsed.freeTrials : {},
      };
    } catch {
      return { codes: {}, freeTrials: {} };
    }
  }

  function writeData(data) {
    ensureStore();
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  function normalizeEntry(entry) {
    const total = Number(entry.totalCredits || 0);
    const remaining = Number(entry.remainingCredits || 0);
    const used =
      typeof entry.usedCount === 'number'
        ? entry.usedCount
        : Math.max(0, total - remaining);
    return {
      ...entry,
      totalCredits: total,
      remainingCredits: remaining,
      usedCount: used,
      disabled: Boolean(entry.disabled),
    };
  }

  function generateCodes(tier, count = 1, note = '') {
    const spec = PLAN_CATALOG[tier];
    if (!spec) {
      throw new Error(`Unsupported tier: ${tier}`);
    }
    const data = readData();
    const created = [];
    const prefix = tier.toUpperCase();

    for (let i = 0; i < count; i += 1) {
      const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
      const code = `QT-${prefix}-${rand.slice(0, 4)}-${rand.slice(4, 8)}`;
      const entry = {
        code,
        tier,
        planName: spec.planName,
        totalCredits: spec.credits,
        remainingCredits: spec.credits,
        usedCount: 0,
        disabled: false,
        hideWatermark: spec.hideWatermark,
        createdAt: new Date().toISOString(),
        note,
      };
      data.codes[code] = entry;
      created.push(entry);
    }

    writeData(data);
    return created;
  }

  function lookupCode(rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) return null;
    const data = readData();
    const entry = Object.hasOwn(data.codes, code) ? data.codes[code] : null;
    return entry ? normalizeEntry(entry) : null;
  }

  function listOverview() {
    const data = readData();
    const codes = Object.values(data.codes)
      .map(normalizeEntry)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const freeTrials = Object.values(data.freeTrials);
    const freeTrialUsed = freeTrials.reduce((sum, n) => sum + Number(n || 0), 0);
    const totalUsed = codes.reduce((sum, c) => sum + c.usedCount, 0);
    const activeCodes = codes.filter((c) => !c.disabled && c.usedCount > 0).length;

    return {
      summary: {
        totalCodes: codes.length,
        activeCodes,
        totalUsed,
        freeTrialDevices: freeTrials.length,
        freeTrialUsed,
      },
      codes,
    };
  }

  function updateCode(rawCode, { addCredits, disabled, note } = {}) {
    const code = String(rawCode || '').trim().toUpperCase();
    const data = readData();
    const existing = data.codes[code];
    if (!existing) {
      return null;
    }
    const entry = normalizeEntry(existing);

    if (typeof addCredits === 'number' && Number.isFinite(addCredits) && addCredits !== 0) {
      const delta = Math.trunc(addCredits);
      entry.remainingCredits = Math.max(0, entry.remainingCredits + delta);
      if (delta > 0) {
        entry.totalCredits += delta;
      }
    }
    if (typeof disabled === 'boolean') {
      entry.disabled = disabled;
    }
    if (typeof note === 'string') {
      entry.note = note.slice(0, 120);
    }
    entry.updatedAt = new Date().toISOString();
    data.codes[code] = entry;
    writeData(data);
    return entry;
  }

  function consumeCredit({ rawCode, clientId, freeLimit = 10 }) {
    const data = readData();
    const code = String(rawCode || '').trim().toUpperCase();

    if (code) {
      const existing = data.codes[code];
      if (!existing) {
        return { ok: false, status: 403, error: '激活码无效，请核对后重试' };
      }
      const entry = normalizeEntry(existing);
      if (entry.disabled) {
        return { ok: false, status: 403, error: '该激活码已被停用，请联系管理员' };
      }
      if (entry.remainingCredits <= 0) {
        return { ok: false, status: 402, error: '该激活码 AI 额度已用完，请联系客服续额或购买加油包' };
      }
      entry.remainingCredits -= 1;
      entry.usedCount += 1;
      entry.lastUsedAt = new Date().toISOString();
      data.codes[code] = entry;
      writeData(data);
      return {
        ok: true,
        remainingCredits: entry.remainingCredits,
        planName: entry.planName,
        hideWatermark: entry.hideWatermark,
      };
    }

    const key = String(clientId || 'anonymous').slice(0, 64);
    const used = Number(data.freeTrials[key] || 0);
    if (used >= freeLimit) {
      return {
        ok: false,
        status: 402,
        error: `免费体验额度（${freeLimit}次）已用完，请点击右上角输入激活码解锁更多次数`,
      };
    }
    data.freeTrials[key] = used + 1;
    writeData(data);
    return {
      ok: true,
      remainingCredits: Math.max(0, freeLimit - (used + 1)),
      planName: '免费体验版',
      hideWatermark: false,
    };
  }

  return {
    generateCodes,
    lookupCode,
    listOverview,
    updateCode,
    consumeCredit,
    readData,
  };
}
