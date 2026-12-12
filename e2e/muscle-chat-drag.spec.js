import { expect, request as playwrightRequest, test } from '@playwright/test';

const API = process.env.E2E_API_URL || 'http://127.0.0.1:4100';
const password = 'Q7m!zR2pL9#x';
const email = `e2e-drag-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const headers = { 'X-Requested-With': 'XMLHttpRequest' };

test.describe.configure({ mode: 'serial' });

test.afterAll(async () => {
  const api = await playwrightRequest.newContext({ baseURL: API });
  const login = await api.post('/api/auth/login', {
    data: { email, password, remember: true },
    headers,
  });
  if (login.ok()) {
    await api.delete('/api/me', { data: { password }, headers });
  }
  await api.dispose();
});

test('nút Hỏi AI khi thu gọn kéo được và mở lại đúng vị trí đã thả', async ({ page }) => {
  const api = await playwrightRequest.newContext({ baseURL: API });
  const registered = await api.post('/api/auth/register', {
    data: { name: 'E2E Drag', email, password, remember: true },
    headers,
  });
  expect(registered.ok()).toBeTruthy();
  const welcomeSeen = await api.post('/api/me/welcome-seen', { headers });
  expect(welcomeSeen.ok()).toBeTruthy();
  await api.dispose();

  await page.goto('/login');
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto('/muscles');
  const pill = page.locator('button[title*="Giữ và kéo để di chuyển"]');
  await pill.waitFor({ state: 'visible', timeout: 15000 });
  await expect(pill).toHaveAttribute('aria-expanded', 'false');

  const before = await pill.boundingBox();
  expect(before).toBeTruthy();
  const cx = before.x + before.width / 2;
  const cy = before.y + before.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 260, cy - 180, { steps: 20 });
  await page.mouse.up();
  await page.waitForTimeout(400);

  // Kéo xong nút nằm đúng chỗ thả, không bật chat và không bị dính ở vị trí cũ.
  await expect(pill).toHaveAttribute('aria-expanded', 'false');
  const afterDrag = await pill.boundingBox();
  expect(afterDrag.x).toBeLessThan(before.x - 150);
  expect(afterDrag.y).toBeLessThan(before.y - 80);

  // Bấm (không kéo) vẫn mở chat như cũ, panel mở ra từ góc của nút vừa thả.
  await page.mouse.click(afterDrag.x + afterDrag.width / 2, afterDrag.y + afterDrag.height / 2);
  await expect(pill).toHaveAttribute('aria-expanded', 'true');
  const dialog = await page.locator('#muscle-chat').boundingBox();
  expect(dialog).toBeTruthy();
  expect(Math.abs(dialog.x + dialog.width - (afterDrag.x + afterDrag.width))).toBeLessThan(6);

  // Thu gọn lại: nút hiện đúng chỗ đã kéo chứ không nhảy về góc dưới-phải mặc định.
  await page.getByRole('button', { name: 'Thu gọn khung chat' }).click();
  await page.waitForTimeout(500);
  await expect(pill).toHaveAttribute('aria-expanded', 'false');
  const afterClose = await pill.boundingBox();
  expect(Math.abs(afterClose.x - afterDrag.x)).toBeLessThan(6);
  expect(Math.abs(afterClose.y - afterDrag.y)).toBeLessThan(6);
});
