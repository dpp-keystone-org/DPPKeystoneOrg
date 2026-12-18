import { test, expect } from '@playwright/test';
import { KEYSTONE_VERSION } from '../../../src/lib/keystone-version.js';

test('has title', async ({ page }) => {
  await page.goto('/explorer/index.html');
  await expect(page).toHaveTitle(/DPP Ontology Explorer/);
});

test('loads ontology index and performs search', async ({ page }) => {
  await page.goto('/explorer/index.html');

  // Wait for loading to finish (results-count changes from "Loading..." to "Showing X terms")
  const countLabel = page.locator('#results-count');
  await expect(countLabel).not.toContainText('Loading', { timeout: 10000 });
  await expect(countLabel).toContainText('Showing');

  // Search for a known term
  const searchBox = page.locator('#search-box');
  await searchBox.fill('Product');

  // Verify results grid is populated
  const resultsGrid = page.locator('#results-grid');
  await expect(resultsGrid).not.toBeEmpty();

  // Check the first result card
  const firstCard = resultsGrid.locator('.term-card').first();
  await expect(firstCard).toBeVisible();

  // Verify it has the new Context Badge
  const badge = firstCard.locator('.context-badge');
  await expect(badge).toBeVisible();
  // We expect "Core / Product" or similar for the term "Product"
  // But searching "Product" matches many things.
  // Let's check that *some* badge exists and has text.
  const badgeText = await badge.textContent();
  expect(badgeText).not.toBe('');

  // Verify the ID is a link to canonical term documentation
  const idLink = firstCard.locator('a.term-id');
  await expect(idLink).toBeVisible();
  await expect(idLink).toHaveAttribute('href', new RegExp(`\\.\\./spec/${KEYSTONE_VERSION}/terms/`));
});

test('discovers and searches Tyre and EPREL ontology terms with canonical term, domain, range, unit, and superclass links', async ({ page }) => {
  await page.goto('/explorer/index.html');

  const countLabel = page.locator('#results-count');
  await expect(countLabel).not.toContainText('Loading', { timeout: 10000 });
  await expect(countLabel).toContainText('Showing');

  const searchBox = page.locator('#search-box');
  const resultsGrid = page.locator('#results-grid');

  // 1. Search Tyre sector property (preserves dppk-tyre: prefix and links term, domain, range to canonical pages)
  await searchBox.fill('tyreFuelEfficiencyClass');
  const tyreCard = resultsGrid.locator('.term-card').filter({
    has: page.locator('a.term-id', { hasText: /^dppk-tyre:tyreFuelEfficiencyClass$/ })
  });
  await expect(tyreCard).toBeVisible();

  const tyreBadge = tyreCard.locator('.context-badge');
  await expect(tyreBadge).toBeVisible();
  await expect(tyreBadge).toContainText('Sectors / Tyre');

  const tyreLink = tyreCard.locator('a.term-id');
  await expect(tyreLink).toHaveAttribute(
    'href',
    `../spec/${KEYSTONE_VERSION}/terms/tyre/tyreFuelEfficiencyClass.html`
  );
  // Linked domain & range pointing to canonical term pages
  await expect(tyreCard.locator(`a[href="../spec/${KEYSTONE_VERSION}/terms/tyre/Tyre.html"]`)).toBeVisible();
  await expect(tyreCard.locator(`a[href="../spec/${KEYSTONE_VERSION}/terms/tyre/TyreLabelGradeValue.html"]`)).toBeVisible();

  // 2. Search Tyre property with unit (links unit symbol to canonical unit page)
  await searchBox.fill('tyreSectionWidth');
  const widthCard = resultsGrid.locator('.term-card').filter({
    has: page.locator('a.term-id', { hasText: /^dppk-tyre:tyreSectionWidth$/ })
  });
  await expect(widthCard).toBeVisible();
  await expect(widthCard.locator(`a[href="../spec/${KEYSTONE_VERSION}/terms/unit/Millimeter.html"]`)).toBeVisible();

  // 3. Search Tyre class (links Sub-class of to canonical Product page)
  await searchBox.fill('dppk-tyre:Tyre');
  const tyreClassCard = resultsGrid.locator('.term-card').filter({
    has: page.locator('a.term-id', { hasText: /^dppk-tyre:Tyre$/ })
  });
  await expect(tyreClassCard).toBeVisible();
  await expect(tyreClassCard.locator(`a[href="../spec/${KEYSTONE_VERSION}/terms/Product.html"]`)).toBeVisible();

  // 4. Search EPREL core term (preserves dppk-eprel: prefix and links to canonical page)
  await searchBox.fill('eprelRegistrationNumber');
  const eprelCard = resultsGrid.locator('.term-card').filter({
    has: page.locator('a.term-id', { hasText: /^dppk-eprel:eprelRegistrationNumber$/ })
  });
  await expect(eprelCard).toBeVisible();

  const eprelBadge = eprelCard.locator('.context-badge');
  await expect(eprelBadge).toBeVisible();
  await expect(eprelBadge).toContainText('Core / EPREL');

  const eprelLink = eprelCard.locator('a.term-id');
  await expect(eprelLink).toHaveAttribute(
    'href',
    `../spec/${KEYSTONE_VERSION}/terms/eprel/eprelRegistrationNumber.html`
  );

  // Verify canonical URL resolves cleanly with HTTP 200
  const termRes = await page.request.get(`/spec/${KEYSTONE_VERSION}/terms/eprel/eprelRegistrationNumber.html`);
  expect(termRes.status()).toBe(200);
});

test('renders term-id links in Keystone blue and ranks exact name matches first when searching short terms like Tyre', async ({ page }) => {
  await page.goto('/explorer/index.html');

  const countLabel = page.locator('#results-count');
  await expect(countLabel).not.toContainText('Loading', { timeout: 10000 });

  const searchBox = page.locator('#search-box');
  await searchBox.fill('Tyre');

  const firstIdLink = page.locator('#results-grid .term-card').first().locator('a.term-id');
  await expect(firstIdLink).toBeVisible();
  await expect(firstIdLink).toHaveText('dppk-tyre:Tyre');

  // Verify term-id link uses --keystone-blue (#0d6efd -> rgb(13, 110, 253))
  const linkColor = await firstIdLink.evaluate((el) => getComputedStyle(el).color);
  expect(linkColor).toBe('rgb(13, 110, 253)');
});
