import { test, expect } from '@playwright/test';
import { KEYSTONE_VERSION } from '../../../src/lib/keystone-version.js';

const TERMS_BASE = `/spec/${KEYSTONE_VERSION}/terms`;

test.describe('Step 1.1: Canonical Property Term Pages (Default dppk: Namespace)', () => {
    const samplePages = [
        {
            path: `${TERMS_BASE}/uniqueProductIdentifier.html`,
            curie: 'dppk:uniqueProductIdentifier',
            kind: 'ObjectProperty',
            expectedSections: ['header', 'facts', 'context-mappings', 'sources', 'governing-standards', 'alignments', 'raw-jsonld']
        },
        {
            path: `${TERMS_BASE}/componentPercentage.html`,
            curie: 'dppk:componentPercentage',
            kind: 'DatatypeProperty',
            expectedSections: ['header', 'facts', 'alignments', 'raw-jsonld']
        },
        {
            path: `${TERMS_BASE}/gtin.html`,
            curie: 'dppk:gtin',
            kind: 'DatatypeProperty',
            expectedSections: ['header', 'facts', 'context-mappings', 'alignments', 'raw-jsonld']
        },
        {
            path: `${TERMS_BASE}/digitalProductPassportId.html`,
            curie: 'dppk:digitalProductPassportId',
            kind: 'ObjectProperty',
            expectedSections: ['header', 'facts', 'context-mappings', 'alignments', 'raw-jsonld']
        }
    ];

    for (const sample of samplePages) {
        test(`renders ${sample.curie} cleanly with CSS, shared header, and all sections`, async ({ page }) => {
            const pageErrors = [];
            const failedLocalRequests = [];
            page.on('pageerror', (err) => pageErrors.push(err.message));
            page.on('response', (res) => {
                if (res.url().startsWith('http://127.0.0.1:8080') && res.status() >= 400) {
                    failedLocalRequests.push(`${res.status()} ${res.url()}`);
                }
            });

            const response = await page.goto(sample.path);
            expect(response.status()).toBe(200);

            // Shared Keystone header and language selector loaded
            await expect(page.locator('#dpp-header-container header')).toBeVisible();
            await expect(page.locator('#language-selector')).toBeVisible();

            // Main term landmarks
            const main = page.locator('main.term-page');
            await expect(main).toHaveAttribute('data-term-id', sample.curie);
            await expect(main).toHaveAttribute('data-term-kind', sample.kind);
            await expect(main).toHaveAttribute('data-term-namespace', 'default');

            for (const section of sample.expectedSections) {
                await expect(page.locator(`[data-section="${section}"]`)).toBeVisible();
            }

            // Collapsible JSON-LD opens and shows valid JSON snippet
            const rawDetails = page.locator('[data-section="raw-jsonld"] details.term-collapsible');
            await rawDetails.locator('summary').click();
            await expect(rawDetails.locator('pre.jsonld-snippet')).toBeVisible();
            await expect(rawDetails.locator('pre.jsonld-snippet')).toContainText(sample.curie);

            // Ensure spec-docs.css actually styled the term card (white background)
            const cardBg = await page.locator('.term-card').evaluate((el) => getComputedStyle(el).backgroundColor);
            expect(cardBg).toBe('rgb(255, 255, 255)');

            // Zero [object Object] in rendered page text
            const bodyText = await page.locator('body').innerText();
            expect(bodyText).not.toContain('[object Object]');

            expect(failedLocalRequests).toEqual([]);
            expect(pageErrors).toEqual([]);
        });
    }

    test('renders baseline-aligned unitSymbol badge and Scoped Under context parent on dppk:componentPercentage', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/componentPercentage.html`);
        const factsSection = page.locator('[data-section="facts"]');
        const unitRow = factsSection.locator('tr', { has: page.locator('a[href="unit/Percent.html"]') });
        const visRow = factsSection.locator('tr', { has: page.locator('th a[href="visibility.html"]') });
        const unitTh = unitRow.locator('th');
        const unitLink = unitRow.locator('a[href="unit/Percent.html"]');
        const unitBadge = unitRow.locator('.term-unit-symbol-badge');

        await expect(unitLink).toBeVisible();
        await expect(unitBadge).toBeVisible();
        await expect(unitBadge).toHaveText('%');

        // Verify Unit row has the same height as sibling Visibility row and text aligns with <th>
        const unitRowBox = await unitRow.boundingBox();
        const visRowBox = await visRow.boundingBox();
        const unitThBox = await unitTh.boundingBox();
        const linkBox = await unitLink.boundingBox();
        const badgeBox = await unitBadge.boundingBox();

        expect(Math.abs(unitRowBox.height - visRowBox.height)).toBeLessThanOrEqual(2);
        expect(Math.abs(badgeBox.y - linkBox.y)).toBeLessThanOrEqual(3);
        expect(Math.abs((linkBox.y - unitRowBox.y) - (unitThBox.y - unitRowBox.y + 10))).toBeLessThanOrEqual(4);

        const ctxSection = page.locator('[data-section="context-mappings"]');
        await expect(ctxSection).toBeVisible();
        await expect(ctxSection.locator('th', { hasText: 'Scoped Under' })).toBeVisible();
        await expect(ctxSection.locator('a[href="postConsumerRecycledMaterialComposition.html"]')).toBeVisible();
    });

    test('renders Legislative Sources (dcterms:source) separately from Governing Standards (dppk:governedBy)', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/uniqueProductIdentifier.html`);

        const sourcesSection = page.locator('[data-section="sources"]');
        const govSection = page.locator('[data-section="governing-standards"]');

        await expect(sourcesSection).toBeVisible();
        await expect(govSection).toBeVisible();

        await expect(sourcesSection.locator('h2')).toHaveText('Legislative Sources');
        await expect(sourcesSection.locator('a[href*="eur-lex.europa.eu"]')).toBeVisible();
        await expect(sourcesSection).not.toContainText('hEN18219');

        await expect(govSection.locator('h2')).toHaveText('Governing Standards');
        await expect(govSection).toContainText('hEN18219');
        await expect(govSection.locator('a')).toHaveCount(0);
    });

    test('renders Used on types as one-per-line links and links Visibility header to dppk:visibility', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/uniqueProductIdentifier.html`);

        const factsSection = page.locator('[data-section="facts"]');

        // Used on types: vertical list with one linked item per line
        const usedOnItems = factsSection.locator('tr', { hasText: 'Used on types' }).locator('ul.term-ref-list > li');
        await expect(usedOnItems).toHaveCount(3);
        await expect(usedOnItems.nth(0).locator('a[href="Component.html"]')).toBeVisible();
        await expect(usedOnItems.nth(1).locator('a[href="DigitalProductPassport.html"]')).toBeVisible();
        await expect(usedOnItems.nth(2).locator('a[href="Product.html"]')).toBeVisible();

        const box0 = await usedOnItems.nth(0).boundingBox();
        const box1 = await usedOnItems.nth(1).boundingBox();
        const box2 = await usedOnItems.nth(2).boundingBox();
        expect(box1.y).toBeGreaterThan(box0.y);
        expect(box2.y).toBeGreaterThan(box1.y);

        // Visibility row: both header (dppk:visibility) and value (dppk:Public) are links
        const visRow = factsSection.locator('tr', { has: page.locator('th a[href="visibility.html"]') });
        await expect(visRow).toBeVisible();
        await expect(visRow.locator('td a[href="Public.html"]')).toBeVisible();

        // Clicking the Visibility header navigates to the live dppk:visibility annotation property page
        await visRow.locator('th a[href="visibility.html"]').click();
        await expect(page).toHaveURL(/\/spec\/v3\/terms\/visibility\.html$/);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk:visibility');
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-kind', 'AnnotationProperty');
    });

    test('dynamically switches rdfs:label and rdfs:comment across languages and persists selection', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/uniqueProductIdentifier.html`);

        const selector = page.locator('#language-selector');
        const labelEl = page.locator('.term-label-subtitle .i18n-text');
        const commentEl = page.locator('.term-description .i18n-text');

        await expect(selector).toBeVisible();
        const enLabel = await labelEl.innerText();
        const enComment = await commentEl.innerText();
        expect(enLabel.length).toBeGreaterThan(0);
        expect(enComment.length).toBeGreaterThan(0);

        // Switch to German
        await selector.selectOption('de');
        await expect(labelEl).not.toHaveText(enLabel);
        await expect(commentEl).not.toHaveText(enComment);
        const deLabel = await labelEl.innerText();

        // Switch to French
        await selector.selectOption('fr');
        await expect(labelEl).not.toHaveText(deLabel);
        await expect(labelEl).not.toHaveText(enLabel);
        const frLabel = await labelEl.innerText();

        // Navigate to another default-namespace property page and verify French persists
        await page.goto(`${TERMS_BASE}/gtin.html`);
        await expect(page.locator('#language-selector')).toHaveValue('fr');
        const gtinFrComment = await page.locator('.term-description .i18n-text').innerText();
        await page.locator('#language-selector').selectOption('en');
        await expect(page.locator('.term-description .i18n-text')).not.toHaveText(gtinFrComment);
        expect(frLabel.length).toBeGreaterThan(0);
    });
});
