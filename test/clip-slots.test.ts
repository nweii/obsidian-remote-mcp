// ABOUTME: Exercise the registered tool with synthetic settings and an offline page.
// Run separately so the fetch stub, clipper polyfills and audit log stay isolated.
import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const built = existsSync(join(import.meta.dir, '../node_modules/obsidian-clipper/dist/api.mjs'));
(built || process.env.REQUIRE_CLIPPER === '1' ? test : test.skip)('slots_only sends the article once and preserves the rendered note', async () => {
  const root = await mkdtemp(join(tmpdir(), 'clip-slots-'));
  try {
    const child = Bun.spawn({
      cmd: [process.execPath, join(import.meta.dir, 'clip-fixture.mjs')],
      env: {
        ...process.env, VAULT_PATH: root, LOG_DIR: root, LOG_ENABLED: 'true',
        VAULT_MCP_TEST: '0', WEB_CLIPPER_SETTINGS_PATH: join(root, 'settings.json'),
      },
      stdout: 'pipe', stderr: 'pipe',
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ]);
    expect(code, stderr).toBe(0);
    expect((await readdir(root)).sort()).toEqual(['settings.json', 'tool-calls.jsonl']);
    const log = await readFile(join(root, 'tool-calls.jsonl'), 'utf8');
    expect(log).toContain('vault_clip_url');
    expect(log + stdout + stderr).not.toContain('PRIVATE_');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
