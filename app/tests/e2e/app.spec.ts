import { _electron as electron, expect, test } from '@playwright/test';

test('window opens with an isolated interface', async () => {
  const app = await electron.launch({ args: ['.'] });
  try {
    const page = await app.firstWindow();
    await expect(page.getByRole('heading', { name: 'Gmail Office Assistant' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Version 0.1.0');
    expect(await page.evaluate(() => [typeof window.require, typeof window.process])).toEqual([
      'undefined',
      'undefined',
    ]);
  } finally {
    await app.close();
  }
});
