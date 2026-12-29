import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

test('window opens with an isolated interface and encrypted storage', async () => {
  // A throwaway profile, so the test never touches real data.
  const profile = mkdtempSync(join(tmpdir(), 'assistant-e2e-'));
  const app = await electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
  try {
    const page = await app.firstWindow();
    await expect(page.getByRole('heading', { name: 'Gmail Office Assistant' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Version 0.1.0');
    await expect(page.getByRole('heading', { name: 'Gmail', exact: true })).toBeVisible();
    // Every screen opens without an error, and settings can be saved through the real IPC path.
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await expect(page.getByRole('heading', { name: 'Sender rules' })).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Saved.')).toBeVisible();
    for (const name of ['Today', 'Mail', 'Preparation']) {
      await page.getByRole('button', { name, exact: true }).click();
      await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
    }
    expect(errors).toEqual([]);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    expect(await page.evaluate(() => [typeof window.require, typeof window.process])).toEqual([
      'undefined',
      'undefined',
    ]);
    const database = readFileSync(join(profile, 'data', 'assistant.db'));
    expect(database.subarray(0, 15).toString()).not.toBe('SQLite format 3');
    expect(readFileSync(join(profile, 'data', 'database.key')).toString()).not.toMatch(/^[0-9a-f]{64}$/);
  } finally {
    await app.close();
    rmSync(profile, { recursive: true, force: true });
  }
});
