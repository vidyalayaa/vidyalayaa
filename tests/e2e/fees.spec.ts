import { createHmac } from 'node:crypto';
import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { fixtureToken } from './fixtures/platform-app';
import { test } from './fixtures/school-admin-app';
test.describe.configure({ mode: 'serial' });
test.setTimeout(120000);
test('School Admin configures class fees, assesses a student, records and reverses payment, prints and exports', async ({
  page,
  authAppURL,
  platformApp,
}, testInfo) => {
  const f = platformApp.records;
  await page.goto(authAppURL + '/admin/r/fee_records');
  await expect(page.getByRole('heading', { name: 'Fees, clearly accounted for.' })).toBeVisible({
    timeout: 30000,
  });
  await page.getByRole('combobox', { name: 'Academic year', exact: true }).selectOption(f.session);
  await page.getByRole('combobox', { name: 'Class', exact: true }).selectOption('8');
  await page.getByRole('combobox', { name: 'Section', exact: true }).selectOption(f.classId);
  await page.getByRole('combobox', { name: 'Student', exact: true }).selectOption(f.student);
  await page.getByRole('button', { name: 'Class fee structures', exact: true }).click();
  await page.getByRole('button', { name: 'Configure fees', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Add fee category', exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Fee label', exact: true }).fill('Browser tuition');
  await dialog
    .getByRole('spinbutton', { name: 'Amount per installment (INR)', exact: true })
    .fill('100');
  await dialog.getByRole('combobox', { name: 'Schedule', exact: true }).selectOption('ONE_TIME');
  await dialog.getByLabel('First due date', { exact: true }).fill('2026-01-01');
  await dialog.getByRole('button', { name: 'Save new version', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Preview & assess fees', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('1 installments assessed');
  await page.getByRole('button', { name: 'Student fees', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: 'Browser tuition' });
  await expect(row).toContainText('₹100.00');
  await page.getByRole('button', { name: 'Record payment', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('spinbutton', { name: /Amount for Browser tuition/ }).fill('40');
  await dialog
    .getByRole('textbox', { name: 'Remarks / notes', exact: true })
    .fill('Verified browser payment');
  await dialog
    .getByRole('textbox', { name: /^Receipt number/ })
    .fill('BROWSER-REC-' + testInfo.project.name);
  await dialog.getByRole('combobox', { name: 'Payment method', exact: true }).selectOption('UPI');
  await dialog
    .getByRole('textbox', { name: 'Transaction / reference number', exact: true })
    .fill('BROWSER-UPI-123');
  await dialog.getByRole('button', { name: 'Review payment', exact: true }).click();
  await expect(dialog).toContainText('No payment has been recorded yet');
  await dialog.getByRole('button', { name: 'Confirm payment', exact: true }).click();
  await expect(dialog).toContainText('Fee payment receipt');
  await expect(dialog).toContainText('STU001');
  await expect(dialog).toContainText('Verified browser payment');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.fee-receipt')).toBeVisible();
  await expect(page.locator('#root')).not.toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(row).toContainText('₹60.00');
  const paid = (
    await platformApp.db.query<{ receipt_no: string }>(
      "SELECT receipt_no FROM fee_payments WHERE note='Verified browser payment' ORDER BY created_at DESC LIMIT 1",
    )
  ).rows[0];
  const history = page.getByRole('article').filter({ hasText: paid.receipt_no });
  await history.getByRole('button', { name: 'Reverse', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('textbox', { name: 'Reason', exact: true })
    .fill('Incorrect reference; replace with verified receipt');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Confirm correction', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(history).toContainText('Reversed:');
  await expect(row).toContainText('₹100.00');
  await page.getByRole('button', { name: 'Dashboard & reports', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Excel / CSV', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('vidyalayaa-fees.csv');
  const audit = await new AxeBuilder({ page }).include('main').analyze();
  expect(audit.violations.filter((v) => ['serious', 'critical'].includes(v.impact || ''))).toEqual(
    [],
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `tmp/qa/fees-${testInfo.project.name}.png`, fullPage: true });
});
test('School Admin adds routes and bills transport only for the selected student', async ({
  page,
  authAppURL,
  platformApp,
}) => {
  const f = platformApp.records;
  await page.goto(authAppURL + '/admin/r/fee_records');
  await page.getByRole('button', { name: 'Transport routes', exact: true }).click();
  await page.getByRole('button', { name: 'Add route', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('textbox', { name: 'Route / service name', exact: true })
    .fill('Browser bus route');
  await page.getByRole('dialog').getByRole('button', { name: 'Save route', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Student fees', exact: true }).click();
  await page.getByRole('combobox', { name: 'Class', exact: true }).selectOption('8');
  await page.getByRole('combobox', { name: 'Section', exact: true }).selectOption(f.classId);
  await page.getByRole('combobox', { name: 'Student', exact: true }).selectOption(f.student);
  await page.getByRole('button', { name: 'Assign transport', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const route = (
    await platformApp.db.query<{ id: string }>(
      "SELECT id FROM fee_transport_routes WHERE name='Browser bus route'",
    )
  ).rows[0];
  await dialog
    .getByRole('combobox', { name: 'Route / service', exact: true })
    .selectOption(route.id);
  await dialog
    .getByRole('spinbutton', { name: 'Bus fee per installment (INR)', exact: true })
    .fill('25');
  await dialog
    .getByRole('combobox', { name: 'Billing frequency', exact: true })
    .selectOption('ONE_TIME');
  page.on('dialog', (d) => d.accept());
  await dialog.getByRole('button', { name: 'Assign and assess transport', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('row').filter({ hasText: 'Transport · Browser bus route' }),
  ).toContainText('₹25.00');
});

test('School Admin configures different section fees and edits a route without repricing history', async ({
  page,
  authAppURL,
  platformApp,
}) => {
  const f = platformApp.records,
    newSection = crypto.randomUUID();
  await platformApp.db.query(
    "INSERT INTO classes(id,school_id,academic_session_id,grade,section) VALUES($1,$2,$3,'8','B')",
    [newSection, f.schoolA, f.session],
  );
  await page.goto(authAppURL + '/admin/r/fee_records');
  await page.getByRole('combobox', { name: 'Class', exact: true }).selectOption('8');
  await page.getByRole('button', { name: 'Class fee structures', exact: true }).click();
  await page.getByRole('button', { name: 'Edit as new version', exact: true }).click();
  const dialog = page.getByRole('dialog');
  page.on('dialog', (d) => d.accept());
  await dialog
    .getByRole('combobox', { name: 'Section fee configuration', exact: true })
    .selectOption('SECTION');
  for (const [section, amount] of [
    ['A', '120'],
    ['B', '150'],
  ]) {
    // Native sections without an accessible name are scoped by their heading.
    const panel = dialog
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Section ' + section, exact: true }) });
    await panel.getByRole('button', { name: 'Add fee category', exact: true }).click();
    await panel
      .getByRole('textbox', { name: 'Fee label', exact: true })
      .fill('Section tuition ' + section);
    await panel
      .getByRole('spinbutton', { name: 'Amount per installment (INR)', exact: true })
      .fill(amount);
    await panel.getByRole('combobox', { name: 'Schedule', exact: true }).selectOption('ONE_TIME');
  }
  await dialog.getByRole('button', { name: 'Save new version', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/Different fees by section/)).toBeVisible();
  const latest = await platformApp.request(
    '/fees/structures?academic_session_id=' + f.session + '&grade=8',
    'GET',
    undefined,
    f.admin,
    f.schoolA,
  );
  expect(
    latest.body.data[0].items
      .map((i: { amount: string }) => Number(i.amount))
      .sort((a: number, b: number) => a - b),
  ).toEqual([120, 150]);
  expect(
    (
      await platformApp.db.query<{ amount_due: string }>(
        "SELECT amount_due FROM fee_records WHERE fee_type='Browser tuition' AND student_id=$1",
        [f.student],
      )
    ).rows[0].amount_due,
  ).toBe('100.00');
  await page.getByRole('button', { name: 'Transport routes', exact: true }).click();
  const route = page.getByRole('article').filter({ hasText: 'Browser bus route' });
  await route.getByRole('button', { name: 'Edit route', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('checkbox', { name: 'Available for new assignments', exact: true })
    .uncheck();
  await page.getByRole('dialog').getByRole('button', { name: 'Save route', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(route).toContainText('Unavailable for new assignments');
  expect(
    (
      await platformApp.db.query<{ amount: string }>(
        'SELECT amount FROM fee_transport_assignments WHERE student_id=$1',
        [f.student],
      )
    ).rows[0].amount,
  ).toBe('25.00');
});

test('Complete fee lifecycle across Admin and Parent dashboards including concessions, gateway verification, live update and PDF receipt', async ({
  page,
  browser,
  authAppURL,
  platformApp,
}) => {
  const f = platformApp.records;
  const gwSecret = 'pw_gateway_secret_9876';

  await page.goto(authAppURL + '/admin/r/fee_records');
  await expect(page.getByRole('heading', { name: 'Fees, clearly accounted for.' })).toBeVisible({
    timeout: 30000,
  });

  // 1. Configure online payment gateway & verify dark mode surfaces/contrast
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Gateway & automation', exact: true }).click();
  const gatewayForm = page.locator('main form').filter({
    hasText: 'Online payment gateway & automation',
  });
  await expect(gatewayForm).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  const gwDarkAudit = await new AxeBuilder({ page }).include('main').analyze();
  expect(
    gwDarkAudit.violations.filter((v) => ['serious', 'critical'].includes(v.impact || '')),
  ).toEqual([]);
  await page
    .getByRole('combobox', { name: 'Payment provider', exact: true })
    .selectOption('SIGNED_CHECKOUT');
  await page
    .getByRole('checkbox', { name: 'Enable parent online fee payments', exact: true })
    .check();
  await page
    .getByRole('textbox', { name: 'Secret Key (leave blank to keep existing)', exact: true })
    .fill(gwSecret);
  await page
    .getByRole('button', { name: 'Save gateway & automation settings', exact: true })
    .click();
  await expect(page.getByRole('status')).toContainText('Online payment gateway');

  // 2. Create student-wise fee plan with auto-generation, add scholarship concession & partial payment
  await page.getByRole('button', { name: 'Student fees', exact: true }).click();
  await page.getByRole('combobox', { name: 'Academic year', exact: true }).selectOption(f.session);
  await page.getByRole('combobox', { name: 'Class', exact: true }).selectOption('8');
  await page.getByRole('combobox', { name: 'Section', exact: true }).selectOption(f.classId);
  await page.getByRole('combobox', { name: 'Student', exact: true }).selectOption(f.student);

  await page.getByRole('button', { name: 'Student plan', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Plan name', exact: true }).fill('E2E Stem Plan');
  await dialog.getByRole('textbox', { name: 'Label', exact: true }).fill('E2E Lab Fee');
  await dialog.getByRole('spinbutton', { name: 'Amount', exact: true }).fill('500');
  await dialog.getByRole('combobox', { name: 'Schedule', exact: true }).selectOption('ONE_TIME');
  await dialog.getByLabel('First due date', { exact: true }).fill('2027-04-15');
  await dialog.getByRole('button', { name: 'Save student plan', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  const feeRow = page.getByRole('row').filter({ hasText: 'E2E Lab Fee' });
  await expect(feeRow).toContainText('₹500.00');

  await page.getByRole('button', { name: 'Add concession', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('spinbutton', { name: 'Rate (%)', exact: true }).fill('20');
  await dialog.getByRole('textbox', { name: 'Title', exact: true }).fill('E2E Merit Scholarship');
  await dialog
    .getByRole('textbox', { name: 'Approval reason', exact: true })
    .fill('Approved STEM scholarship');
  await dialog.getByRole('button', { name: 'Save concession', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(feeRow).toContainText('₹400.00');

  await page.getByRole('button', { name: 'Record payment', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('spinbutton', { name: /Amount for E2E Lab Fee/ }).fill('150');
  await dialog.getByRole('combobox', { name: 'Payment method', exact: true }).selectOption('CASH');
  await dialog.getByRole('textbox', { name: 'Remarks / notes', exact: true }).fill('E2E partial pay');
  await dialog.getByRole('button', { name: 'Review payment', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirm payment', exact: true }).click();
  await expect(dialog).toContainText('Fee payment receipt');
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(feeRow).toContainText('₹250.00');
  await expect(page.getByText('Apr 2027')).toBeVisible();
  await expect(page.getByText('Partially Paid').first()).toBeVisible();
  await expect(page.getByRole('article', { name: 'Monthly fee card Apr 2027' })).toHaveCSS(
    'background-color',
    'rgb(0, 0, 0)',
  );

  // 3. Open Parent session: verify live dashboard status, verified-only online checkout, immediate update & PDF receipt
  const parentContext = await browser.newContext();
  const parentUser = {
    id: f.parent,
    email: `${f.parent}@example.invalid`,
    aud: 'authenticated',
    role: 'authenticated',
    factors: [],
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-01-01T00:00:00Z',
  };
  await parentContext.addInitScript(
    ({ user, token, school }) => {
      sessionStorage.setItem('vidyalayaa.school', school);
      sessionStorage.setItem('vidyalayaa.identity', user.id);
      localStorage.setItem(
        'sb-mfa-qr-auth-token',
        JSON.stringify({
          user,
          access_token: token,
          refresh_token: 'isolated-parent-fee-refresh',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        }),
      );
    },
    { user: parentUser, token: fixtureToken(f.parent), school: f.schoolA },
  );
  await parentContext.route('https://mfa-qr.test/auth/v1/user', (route) =>
    route.fulfill({ json: parentUser }),
  );
  await parentContext.route('https://mfa-qr.test/auth/v1/logout**', (route) =>
    route.fulfill({ status: 204 }),
  );
  await parentContext.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: platformApp.url + url.pathname + url.search });
    await route.fulfill({ response });
  });

  const parentPage = await parentContext.newPage();
  const parentErrors: string[] = [];
  parentPage.on('pageerror', (e) => parentErrors.push(e.message));
  try {
    await parentPage.goto(authAppURL + '/parent');
    await expect(parentPage.getByText('Apr 2027: Partially Paid')).toBeVisible({ timeout: 30000 });
    await expect(parentPage.getByText('Total fees').first()).toBeVisible();

    // Open Parent fee ledger and pay ONLY the Apr 2027 balance via its monthly card
    await parentPage.goto(authAppURL + '/parent/r/fee_records');
    await expect(
      parentPage.getByRole('article', { name: 'Monthly fee card Apr 2027' }),
    ).toContainText('Partially Paid', { timeout: 15000 });
    await parentPage
      .getByRole('article', { name: 'Monthly fee card Apr 2027' })
      .getByRole('button', { name: 'Pay online', exact: true })
      .click();

    const payDlg = parentPage.getByRole('dialog', { name: 'Pay fees online' });
    await payDlg.getByRole('button', { name: 'Proceed to checkout', exact: true }).click();
    await expect(payDlg).toContainText('awaiting verified confirmation');
    const orderHeading = await payDlg.getByText(/^Order /).textContent();
    const gatewayOrderId = (orderHeading || '').replace(/^Order\s+/, '').trim();
    expect(gatewayOrderId).toBeTruthy();

    // Never marked paid before verified confirmation
    expect(
      (
        await platformApp.db.query<{ status: string }>(
          "SELECT status FROM fee_records WHERE student_id=$1 AND fee_type='E2E Lab Fee'",
          [f.student],
        )
      ).rows[0].status,
    ).toBe('PARTIAL');

    await payDlg.getByRole('textbox', { name: 'Gateway payment ID', exact: true }).fill('pay_pw_live_1');
    await payDlg
      .getByRole('textbox', { name: 'Gateway signature', exact: true })
      .fill('0'.repeat(64));
    await payDlg.getByRole('button', { name: 'Verify & complete payment', exact: true }).click();
    await expect(payDlg.getByRole('alert')).toBeVisible();

    const sig = createHmac('sha256', gwSecret)
      .update(`${gatewayOrderId}|pay_pw_live_1|250.00|INR`)
      .digest('hex');
    await payDlg.getByRole('textbox', { name: 'Gateway signature', exact: true }).fill(sig);
    await payDlg.getByRole('button', { name: 'Verify & complete payment', exact: true }).click();
    await expect(payDlg).toHaveCount(0);

    // Switch parent workspace to dark mode and verify cards/badges/contrast update cleanly
    await parentPage.emulateMedia({ colorScheme: 'dark' });
    await expect(parentPage.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Monthly card and table update immediately to Paid and ₹0.00 balance; PDF receipt downloads
    await expect(
      parentPage.getByRole('article', { name: 'Monthly fee card Apr 2027' }),
    ).toContainText('Paid', { timeout: 15000 });
    await expect(
      parentPage.getByRole('article', { name: 'Monthly fee card Apr 2027' }),
    ).toContainText('₹0.00');
    await expect(
      parentPage.getByRole('article', { name: 'Monthly fee card Apr 2027' }),
    ).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    await expect(
      parentPage.getByRole('row').filter({ hasText: 'E2E Lab Fee' }),
    ).toContainText('Paid');
    await expect(
      parentPage.getByRole('button', { name: /Record payment|Add concession|Student plan|Reverse/i }),
    ).toHaveCount(0);
    const parentFeeDarkAudit = await new AxeBuilder({ page: parentPage }).include('main').analyze();
    expect(
      parentFeeDarkAudit.violations.filter((v) => ['serious', 'critical'].includes(v.impact || '')),
    ).toEqual([]);

    await parentPage.getByRole('button', { name: 'Payment history & receipts', exact: true }).click();
    const pdfDownload = parentPage.waitForEvent('download');
    await parentPage.getByRole('button', { name: 'Download PDF', exact: true }).first().click();
    expect((await pdfDownload).suggestedFilename()).toMatch(/\.pdf$/);

    // Parent main dashboard reflects Paid status immediately and renders cleanly in dark mode
    await parentPage.goto(authAppURL + '/parent');
    await expect(parentPage.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(parentPage.getByText('Apr 2027: Paid')).toBeVisible({ timeout: 15000 });
    const parentDarkAudit = await new AxeBuilder({ page: parentPage }).include('main').analyze();
    expect(
      parentDarkAudit.violations.filter((v) => ['serious', 'critical'].includes(v.impact || '')),
    ).toEqual([]);

    expect(parentErrors).toEqual([]);
  } finally {
    await parentContext.close();
  }
});
