import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_WORKSPACE_BYTES = 6 * 1024 * 1024;

export function createWorkspaceStore(directory) {
  function fileFor(rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) throw new Error('Activation code is required');
    const hash = crypto.createHash('sha256').update(code).digest('hex').slice(0, 32);
    return path.join(directory, `${hash}.json`);
  }

  function load(code) {
    try {
      return JSON.parse(fs.readFileSync(fileFor(code), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return { workspace: null, updatedAt: null };
      // A damaged archive must not look like a new, empty workspace.
      throw error;
    }
  }

  function save(code, workspace) {
    if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) {
      throw Object.assign(new Error('workspace must be an object'), { status: 400 });
    }
    const updatedAt = new Date().toISOString();
    // Strip keys before any disk write, including the temporary file.
    const serialized = JSON.stringify({ workspace, updatedAt }, (key, value) =>
      key === 'apiKey' ? undefined : value);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_WORKSPACE_BYTES) {
      throw Object.assign(new Error('Workspace exceeds 6 MB'), { status: 413 });
    }
    const target = fileFor(code);
    fs.mkdirSync(directory, { recursive: true });
    const temporary = `${target}.${crypto.randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, serialized, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      fs.renameSync(temporary, target);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
    return { updatedAt };
  }

  return { load, save };
}
