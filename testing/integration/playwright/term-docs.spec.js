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

test.describe('Step 1.2: Sub-Namespace Property Pages', () => {
    const subNsSamples = [
        {
            path: `${TERMS_BASE}/tyre/tyreSectionWidth.html`,
            curie: 'dppk-tyre:tyreSectionWidth',
            kind: 'DatatypeProperty',
            namespace: 'tyre',
            expectedSections: ['header', 'facts', 'context-mappings', 'sources', 'governing-standards', 'alignments', 'raw-jsonld']
        },
        {
            path: `${TERMS_BASE}/tyre/tyreClass.html`,
            curie: 'dppk-tyre:tyreClass',
            kind: 'ObjectProperty',
            namespace: 'tyre',
            expectedSections: ['header', 'facts', 'context-mappings', 'sources', 'governing-standards', 'alignments', 'raw-jsonld']
        }
    ];

    for (const sample of subNsSamples) {
        test(`renders ${sample.curie} cleanly with nested CSS, shared header, and zero errors`, async ({ page }) => {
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

            await expect(page.locator('#dpp-header-container header')).toBeVisible();
            await expect(page.locator('#language-selector')).toBeVisible();

            const main = page.locator('main.term-page');
            await expect(main).toHaveAttribute('data-term-id', sample.curie);
            await expect(main).toHaveAttribute('data-term-kind', sample.kind);
            await expect(main).toHaveAttribute('data-term-namespace', sample.namespace);

            for (const section of sample.expectedSections) {
                await expect(page.locator(`[data-section="${section}"]`)).toBeVisible();
            }

            const cardBg = await page.locator('.term-card').evaluate((el) => getComputedStyle(el).backgroundColor);
            expect(cardBg).toBe('rgb(255, 255, 255)');

            const bodyText = await page.locator('body').innerText();
            expect(bodyText).not.toContain('[object Object]');

            expect(failedLocalRequests).toEqual([]);
            expect(pageErrors).toEqual([]);
        });
    }

    test('follows cross-namespace link ../visibility.html with HTTP 200 and shows mm unit badge on tyreSectionWidth', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/tyre/tyreSectionWidth.html`);

        const factsSection = page.locator('[data-section="facts"]');
        const unitBadge = factsSection.locator('.term-unit-symbol-badge');
        await expect(unitBadge).toBeVisible();
        await expect(unitBadge).toHaveText('mm');

        const visLink = factsSection.locator('th a[href="../visibility.html"]');
        await expect(visLink).toBeVisible();

        const [navResponse] = await Promise.all([
            page.waitForResponse((res) => res.url().endsWith(`/spec/${KEYSTONE_VERSION}/terms/visibility.html`)),
            visLink.click()
        ]);
        expect(navResponse.status()).toBe(200);
        await expect(page).toHaveURL(new RegExp(`/spec/${KEYSTONE_VERSION}/terms/visibility\\.html$`));
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk:visibility');
    });

    test('dynamically switches language (en -> de -> fr) on sub-namespace property pages', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/tyre/tyreSectionWidth.html`);

        const selector = page.locator('#language-selector');
        const labelEl = page.locator('.term-label-subtitle .i18n-text');
        const commentEl = page.locator('.term-description .i18n-text');

        await expect(selector).toBeVisible();
        const enLabel = await labelEl.innerText();
        const enComment = await commentEl.innerText();

        await selector.selectOption('de');
        await expect(labelEl).not.toHaveText(enLabel);
        await expect(commentEl).not.toHaveText(enComment);
        const deLabel = await labelEl.innerText();

        await selector.selectOption('fr');
        await expect(labelEl).not.toHaveText(deLabel);
        await expect(labelEl).not.toHaveText(enLabel);

        // Reset to English
        await selector.selectOption('en');
        await expect(labelEl).toHaveText(enLabel);
    });
});

test.describe('Step 1.3: Default dppk: Class & Datatype Pages', () => {
    const classSamples = [
        {
            path: `${TERMS_BASE}/Product.html`,
            curie: 'dppk:Product',
            kind: 'Class',
            expectedSections: ['header', 'properties', 'subtypes', 'context-mappings', 'alignments', 'facts', 'raw-jsonld']
        },
        {
            path: `${TERMS_BASE}/DigitalProductPassport.html`,
            curie: 'dppk:DigitalProductPassport',
            kind: 'Class',
            expectedSections: ['header', 'properties', 'context-mappings', 'sources', 'alignments', 'facts', 'raw-jsonld']
        },
        {
            path: `${TERMS_BASE}/Unit.html`,
            curie: 'dppk:Unit',
            kind: 'Class',
            expectedSections: ['header', 'properties', 'instances', 'used-as-range', 'alignments', 'facts', 'raw-jsonld']
        },
        {
            path: `${TERMS_BASE}/KgWeightLiteral.html`,
            curie: 'dppk:KgWeightLiteral',
            kind: 'Datatype',
            expectedSections: ['header', 'facts', 'used-as-range', 'alignments', 'raw-jsonld']
        }
    ];

    for (const sample of classSamples) {
        test(`renders ${sample.curie} cleanly with CSS, shared header, expected sections, and zero Mermaid`, async ({ page }) => {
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

            await expect(page.locator('#dpp-header-container header')).toBeVisible();
            await expect(page.locator('#language-selector')).toBeVisible();

            const main = page.locator('main.term-page');
            await expect(main).toHaveAttribute('data-term-id', sample.curie);
            await expect(main).toHaveAttribute('data-term-kind', sample.kind);
            await expect(main).toHaveAttribute('data-term-namespace', 'default');

            for (const section of sample.expectedSections) {
                await expect(page.locator(`[data-section="${section}"]`)).toBeVisible();
            }

            // No Mermaid diagrams on any term page
            await expect(page.locator('[data-section="diagram"]')).toHaveCount(0);

            const cardBg = await page.locator('.term-card').evaluate((el) => getComputedStyle(el).backgroundColor);
            expect(cardBg).toBe('rgb(255, 255, 255)');

            const bodyText = await page.locator('body').innerText();
            expect(bodyText).not.toContain('[object Object]');

            expect(failedLocalRequests).toEqual([]);
            expect(pageErrors).toEqual([]);
        });
    }

    test('sorts Product.html properties alphabetically by localName and places Class Details directly above JSON-LD', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/Product.html`);

        const sectionOrder = await page.locator('main.term-page > section[data-section]').evaluateAll(
            (els) => els.map((el) => el.getAttribute('data-section'))
        );
        expect(sectionOrder[0]).toBe('header');
        expect(sectionOrder[1]).toBe('properties');
        expect(sectionOrder.slice(-2)).toEqual(['facts', 'raw-jsonld']);
        expect(sectionOrder).not.toContain('diagram');

        const propLocalNames = await page.locator('[data-section="properties"] tbody[data-property-group="direct"] tr td:first-child code').evaluateAll(
            (els) => els.map((el) => {
                const match = el.textContent.match(/\([^:]+:([^)]+)\)/);
                return match ? match[1] : '';
            })
        );
        expect(propLocalNames.length).toBeGreaterThan(20);
        const sorted = [...propLocalNames].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
        expect(propLocalNames).toEqual(sorted);
        const addCertIdx = propLocalNames.indexOf('additionalCertification');
        const gtinIdx = propLocalNames.indexOf('gtin');
        expect(addCertIdx).toBeGreaterThanOrEqual(0);
        expect(gtinIdx).toBeGreaterThan(addCertIdx);
    });

    test('renders Unit.html Instances table with symbols and translates instance labels on language switch', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/Unit.html`);

        const instancesSection = page.locator('[data-section="instances"]');
        await expect(instancesSection).toBeVisible();
        await expect(instancesSection.locator('h2')).toHaveText('Instances');
        await expect(instancesSection.locator('th', { hasText: 'Symbol' })).toBeVisible();

        const percentRow = instancesSection.locator('tr', { has: page.locator('a[href="unit/Percent.html"]') });
        const kgRow = instancesSection.locator('tr', { has: page.locator('a[href="unit/Kilogram.html"]') });
        const kwhRow = instancesSection.locator('tr', { has: page.locator('a[href="unit/KilowattHour.html"]') });

        await expect(percentRow.locator('.term-unit-symbol-badge')).toHaveText('%');
        await expect(kgRow.locator('.term-unit-symbol-badge')).toHaveText('kg');
        await expect(kwhRow.locator('.term-unit-symbol-badge')).toHaveText('kWh');

        // Verify language switching translates instance label and description inside the Instances table
        const percentLabelEl = percentRow.locator('a[href="unit/Percent.html"] .i18n-text');
        const percentDescEl = percentRow.locator('td:last-child .i18n-text');
        const enPercentLabel = await percentLabelEl.innerText();
        const enPercentDesc = await percentDescEl.innerText();
        await page.locator('#language-selector').selectOption('de');
        await expect(percentLabelEl).not.toHaveText(enPercentLabel);
        await expect(percentDescEl).not.toHaveText(enPercentDesc);
        await page.locator('#language-selector').selectOption('en');
        await expect(percentLabelEl).toHaveText(enPercentLabel);
    });

    test('navigates from Product.html to property page gtin.html with language selection persisting', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/Product.html`);

        const selector = page.locator('#language-selector');
        const labelEl = page.locator('.term-label-subtitle .i18n-text');
        const enProductLabel = await labelEl.innerText();

        // Switch to German on Product.html
        await selector.selectOption('de');
        await expect(labelEl).not.toHaveText(enProductLabel);

        // Click direct property link dppk:gtin
        const gtinLink = page.locator('[data-section="properties"] a[href="gtin.html"]');
        await expect(gtinLink).toBeVisible();
        await gtinLink.click();

        await expect(page).toHaveURL(new RegExp(`/spec/${KEYSTONE_VERSION}/terms/gtin\\.html$`));
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk:gtin');
        await expect(page.locator('#language-selector')).toHaveValue('de');

        const deGtinComment = await page.locator('.term-description .i18n-text').innerText();
        await page.locator('#language-selector').selectOption('en');
        await expect(page.locator('.term-description .i18n-text')).not.toHaveText(deGtinComment);
    });
});

test.describe('Step 1.4: Sub-Namespace Class Pages', () => {
    const subClassSamples = [
        {
            path: `${TERMS_BASE}/tyre/Tyre.html`,
            curie: 'dppk-tyre:Tyre',
            kind: 'Class',
            namespace: 'tyre',
            expectedSections: ['header', 'properties', 'context-mappings', 'sources', 'alignments', 'facts', 'raw-jsonld']
        },
        {
            path: `${TERMS_BASE}/eprel/EprelRegistration.html`,
            curie: 'dppk-eprel:EprelRegistration',
            kind: 'Class',
            namespace: 'eprel',
            expectedSections: ['header', 'properties', 'used-as-range', 'context-mappings', 'sources', 'alignments', 'facts', 'raw-jsonld']
        },
        {
            path: `${TERMS_BASE}/signature/CryptographicProof.html`,
            curie: 'dppk-signature:CryptographicProof',
            kind: 'Class',
            namespace: 'signature',
            expectedSections: ['header', 'properties', 'used-as-range', 'context-mappings', 'governing-standards', 'alignments', 'facts', 'raw-jsonld']
        }
    ];

    for (const sample of subClassSamples) {
        test(`renders ${sample.curie} cleanly with nested CSS, shared header, expected sections, and zero Mermaid`, async ({ page }) => {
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

            await expect(page.locator('#dpp-header-container header')).toBeVisible();
            await expect(page.locator('#language-selector')).toBeVisible();

            const main = page.locator('main.term-page');
            await expect(main).toHaveAttribute('data-term-id', sample.curie);
            await expect(main).toHaveAttribute('data-term-kind', sample.kind);
            await expect(main).toHaveAttribute('data-term-namespace', sample.namespace);

            for (const section of sample.expectedSections) {
                await expect(page.locator(`[data-section="${section}"]`)).toBeVisible();
            }

            await expect(page.locator('[data-section="diagram"]')).toHaveCount(0);

            const sectionOrder = await page.locator('main.term-page > section[data-section]').evaluateAll(
                (els) => els.map((el) => el.getAttribute('data-section'))
            );
            expect(sectionOrder[0]).toBe('header');
            expect(sectionOrder.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            const cardBg = await page.locator('.term-card').evaluate((el) => getComputedStyle(el).backgroundColor);
            expect(cardBg).toBe('rgb(255, 255, 255)');

            const bodyText = await page.locator('body').innerText();
            expect(bodyText).not.toContain('[object Object]');

            expect(failedLocalRequests).toEqual([]);
            expect(pageErrors).toEqual([]);
        });
    }

    test('renders cross-namespace hierarchy breadcrumb on tyre/Tyre.html and navigates to ../Product.html with HTTP 200', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/tyre/Tyre.html`);

        const breadcrumbs = page.locator('.term-breadcrumbs');
        await expect(breadcrumbs).toContainText('dppk:Product');
        await expect(breadcrumbs).toContainText('dppk-tyre:Tyre');

        const inheritedGroup = page.locator('[data-section="properties"] tbody[data-property-group="inherited"][data-from-class="dppk:Product"]');
        await expect(inheritedGroup).toBeVisible();
        await expect(inheritedGroup.locator('tr.spec-table-group-row th', { hasText: 'Properties from dppk:Product' })).toBeVisible();

        const productLink = breadcrumbs.locator('a[href="../Product.html"]');
        await expect(productLink).toBeVisible();

        const [navResponse] = await Promise.all([
            page.waitForResponse((res) => res.url().endsWith(`/spec/${KEYSTONE_VERSION}/terms/Product.html`)),
            productLink.click()
        ]);
        expect(navResponse.status()).toBe(200);
        await expect(page).toHaveURL(new RegExp(`/spec/${KEYSTONE_VERSION}/terms/Product\\.html$`));
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk:Product');
    });

    test('dynamically switches language (en -> de -> en) on sub-namespace class page tyre/Tyre.html', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/tyre/Tyre.html`);

        const selector = page.locator('#language-selector');
        const labelEl = page.locator('.term-label-subtitle .i18n-text');
        const commentEl = page.locator('.term-description .i18n-text');

        await expect(selector).toBeVisible();
        const enLabel = await labelEl.innerText();
        const enComment = await commentEl.innerText();

        await selector.selectOption('de');
        await expect(labelEl).not.toHaveText(enLabel);
        await expect(commentEl).not.toHaveText(enComment);

        await selector.selectOption('en');
        await expect(labelEl).toHaveText(enLabel);
        await expect(commentEl).toHaveText(enComment);
    });
});

test.describe('Step 1.5: Enumeration Class Pages (Default & Sub-Namespaces)', () => {
    const enumSamples = [
        {
            path: `${TERMS_BASE}/VisibilityValue.html`,
            curie: 'dppk:VisibilityValue',
            namespace: 'default',
            expectedSections: ['header', 'enum-values', 'used-as-range', 'facts', 'raw-jsonld'],
            expectedMemberHrefs: ['Public.html', 'LegitimateInterest.html', 'LegitimateInterestOrAuthority.html', 'AuthorityOnly.html']
        },
        {
            path: `${TERMS_BASE}/GranularityValue.html`,
            curie: 'dppk:GranularityValue',
            namespace: 'default',
            expectedSections: ['header', 'enum-values', 'used-as-range', 'alignments', 'facts', 'raw-jsonld'],
            expectedMemberHrefs: ['Model.html', 'Batch.html', 'Item.html']
        },
        {
            path: `${TERMS_BASE}/tyre/TyreClassValue.html`,
            curie: 'dppk-tyre:TyreClassValue',
            namespace: 'tyre',
            expectedSections: ['header', 'enum-values', 'used-as-range', 'sources', 'governing-standards', 'alignments', 'facts', 'raw-jsonld'],
            expectedMemberHrefs: ['TyreClassC1.html', 'TyreClassC2.html', 'TyreClassC3.html']
        },
        {
            path: `${TERMS_BASE}/tyre/TyreLabelGradeValue.html`,
            curie: 'dppk-tyre:TyreLabelGradeValue',
            namespace: 'tyre',
            expectedSections: ['header', 'enum-values', 'used-as-range', 'sources', 'governing-standards', 'alignments', 'facts', 'raw-jsonld'],
            expectedMemberHrefs: ['TyreLabelGradeA.html', 'TyreLabelGradeB.html', 'TyreLabelGradeC.html', 'TyreLabelGradeD.html', 'TyreLabelGradeE.html']
        }
    ];

    for (const sample of enumSamples) {
        test(`renders ${sample.curie} with Enumeration Class badge, ordered enum-values table, Class Details before JSON-LD, and zero Mermaid`, async ({ page }) => {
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

            await expect(page.locator('#dpp-header-container header')).toBeVisible();
            await expect(page.locator('#language-selector')).toBeVisible();

            const main = page.locator('main.term-page');
            await expect(main).toHaveAttribute('data-term-id', sample.curie);
            await expect(main).toHaveAttribute('data-term-kind', 'EnumerationClass');
            await expect(main).toHaveAttribute('data-term-namespace', sample.namespace);

            const enumBadge = page.locator('.term-badge--enum');
            await expect(enumBadge).toBeVisible();
            await expect(enumBadge).toHaveText('Enumeration Class');

            for (const section of sample.expectedSections) {
                await expect(page.locator(`[data-section="${section}"]`)).toBeVisible();
            }

            await expect(page.locator('[data-section="diagram"]')).toHaveCount(0);
            await expect(page.locator('[data-section="instances"]')).toHaveCount(0);

            const sectionOrder = await page.locator('main.term-page > section[data-section]').evaluateAll(
                (els) => els.map((el) => el.getAttribute('data-section'))
            );
            expect(sectionOrder[0]).toBe('header');
            expect(sectionOrder[1]).toBe('enum-values');
            expect(sectionOrder.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            const rowHrefs = await page.locator('[data-section="enum-values"] tbody tr td:first-child a').evaluateAll(
                (els) => els.map((el) => el.getAttribute('href'))
            );
            expect(rowHrefs).toEqual(sample.expectedMemberHrefs);

            const cardBg = await page.locator('.term-card').evaluate((el) => getComputedStyle(el).backgroundColor);
            expect(cardBg).toBe('rgb(255, 255, 255)');

            const bodyText = await page.locator('body').innerText();
            expect(bodyText).not.toContain('[object Object]');

            expect(failedLocalRequests).toEqual([]);
            expect(pageErrors).toEqual([]);
        });
    }

    test('dynamically translates enum member labels and descriptions on VisibilityValue.html and tyre/TyreLabelGradeValue.html', async ({ page }) => {
        // Default namespace: VisibilityValue.html (both member label and description translate)
        await page.goto(`${TERMS_BASE}/VisibilityValue.html`);
        const selector = page.locator('#language-selector');
        const publicRow = page.locator('[data-section="enum-values"] tbody tr', { has: page.locator('a[href="Public.html"]') });
        const publicLabelEl = publicRow.locator('a[href="Public.html"] .i18n-text');
        const publicDescEl = publicRow.locator('td:last-child .i18n-text');

        const enPublicLabel = await publicLabelEl.innerText();
        const enPublicDesc = await publicDescEl.innerText();

        await selector.selectOption('de');
        await expect(publicLabelEl).not.toHaveText(enPublicLabel);
        await expect(publicDescEl).not.toHaveText(enPublicDesc);

        await selector.selectOption('en');
        await expect(publicLabelEl).toHaveText(enPublicLabel);
        await expect(publicDescEl).toHaveText(enPublicDesc);

        // Sub-namespace: tyre/TyreLabelGradeValue.html (page label + member description translate)
        await page.goto(`${TERMS_BASE}/tyre/TyreLabelGradeValue.html`);
        const subSelector = page.locator('#language-selector');
        const pageLabelEl = page.locator('.term-label-subtitle .i18n-text');
        const gradeARow = page.locator('[data-section="enum-values"] tbody tr', { has: page.locator('a[href="TyreLabelGradeA.html"]') });
        const gradeADescEl = gradeARow.locator('td:last-child .i18n-text');

        const enGradePageLabel = await pageLabelEl.innerText();
        const enGradeADesc = await gradeADescEl.innerText();

        await subSelector.selectOption('de');
        await expect(pageLabelEl).not.toHaveText(enGradePageLabel);
        await expect(gradeADescEl).not.toHaveText(enGradeADesc);

        await subSelector.selectOption('en');
        await expect(pageLabelEl).toHaveText(enGradePageLabel);
        await expect(gradeADescEl).toHaveText(enGradeADesc);
    });
});

test.describe('Step 1.6: Individual & Unit Pages + End-to-End Round-Trip Navigation', () => {
    const individualSamples = [
        {
            path: `${TERMS_BASE}/unit/Millimeter.html`,
            curie: 'dppk-unit:Millimeter',
            kind: 'Unit',
            namespace: 'unit',
            badgeSelector: '.term-badge--unit',
            expectedSections: ['header', 'facts', 'used-by-properties', 'alignments', 'raw-jsonld']
        },
        {
            path: `${TERMS_BASE}/Public.html`,
            curie: 'dppk:Public',
            kind: 'EnumerationMember',
            namespace: 'default',
            badgeSelector: '.term-badge--individual',
            expectedSections: ['header', 'facts', 'used-by-properties', 'raw-jsonld']
        },
        {
            path: `${TERMS_BASE}/tyre/TyreClassC1.html`,
            curie: 'dppk-tyre:TyreClassC1',
            kind: 'EnumerationMember',
            namespace: 'tyre',
            badgeSelector: '.term-badge--individual',
            expectedSections: ['header', 'facts', 'raw-jsonld']
        }
    ];

    for (const sample of individualSamples) {
        test(`renders ${sample.curie} cleanly with CSS, shared header, zero errors, and dynamic language switching (en -> de -> en)`, async ({ page }) => {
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

            await expect(page.locator('#dpp-header-container header')).toBeVisible();
            await expect(page.locator('#language-selector')).toBeVisible();

            const main = page.locator('main.term-page');
            await expect(main).toHaveAttribute('data-term-id', sample.curie);
            await expect(main).toHaveAttribute('data-term-kind', sample.kind);
            await expect(main).toHaveAttribute('data-term-namespace', sample.namespace);
            await expect(page.locator(sample.badgeSelector)).toBeVisible();

            for (const section of sample.expectedSections) {
                await expect(page.locator(`[data-section="${section}"]`)).toBeVisible();
            }

            await expect(page.locator('[data-section="diagram"]')).toHaveCount(0);

            const cardBg = await page.locator('.term-card').evaluate((el) => getComputedStyle(el).backgroundColor);
            expect(cardBg).toBe('rgb(255, 255, 255)');

            const bodyText = await page.locator('body').innerText();
            expect(bodyText).not.toContain('[object Object]');

            // Dynamic LanguageManager switching (en -> de -> en) on localized description
            const selector = page.locator('#language-selector');
            const descEl = page.locator('.term-description .i18n-text');
            const enDesc = await descEl.innerText();
            expect(enDesc.length).toBeGreaterThan(0);

            await selector.selectOption('de');
            await expect(descEl).not.toHaveText(enDesc);

            await selector.selectOption('en');
            await expect(descEl).toHaveText(enDesc);

            expect(failedLocalRequests).toEqual([]);
            expect(pageErrors).toEqual([]);
        });
    }

    test('expands collapsible Used as Visibility By list on high-fan-in Public.html to reveal linked .pill-link items', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/Public.html`);

        const usedBySection = page.locator('[data-section="used-by-properties"]');
        const details = usedBySection.locator('details.term-collapsible');
        const pillLinks = details.locator('a.pill-link');
        const upiPill = details.locator('a.pill-link[href="uniqueProductIdentifier.html"]');

        await expect(details).toBeVisible();
        await expect(upiPill).toBeHidden();

        await details.locator('summary').click();
        await expect(details).toHaveAttribute('open', '');
        await expect(upiPill).toBeVisible();
        expect(await pillLinks.count()).toBeGreaterThan(12);
    });

    test('round-trip navigation 1: Tyre (Class) -> tyreClass (Property) -> TyreClassValue (Enum Class) -> TyreClassC1 (Enum Member) -> TyreClassValue', async ({ page }) => {
        const pageErrors = [];
        const failedLocalRequests = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('response', (res) => {
            if (res.url().startsWith('http://127.0.0.1:8080') && res.status() >= 400) {
                failedLocalRequests.push(`${res.status()} ${res.url()}`);
            }
        });

        // Hop 1: Class -> tyre/Tyre.html
        const startRes = await page.goto(`${TERMS_BASE}/tyre/Tyre.html`);
        expect(startRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk-tyre:Tyre');

        // Hop 2: Direct Property -> tyre/tyreClass.html
        const [propRes] = await Promise.all([
            page.waitForResponse((res) => res.url().endsWith(`${TERMS_BASE}/tyre/tyreClass.html`)),
            page.locator('[data-section="properties"] tbody[data-property-group="direct"] a[href="tyreClass.html"]').click()
        ]);
        expect(propRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk-tyre:tyreClass');

        // Hop 3: Expected value type -> tyre/TyreClassValue.html
        const [enumClassRes] = await Promise.all([
            page.waitForResponse((res) => res.url().endsWith(`${TERMS_BASE}/tyre/TyreClassValue.html`)),
            page.locator('[data-section="facts"] a[href="TyreClassValue.html"]').click()
        ]);
        expect(enumClassRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk-tyre:TyreClassValue');

        // Hop 4: Enum Value -> tyre/TyreClassC1.html (deduplicated Enumeration + Valid Value For: tyreClass)
        const [memberRes] = await Promise.all([
            page.waitForResponse((res) => res.url().endsWith(`${TERMS_BASE}/tyre/TyreClassC1.html`)),
            page.locator('[data-section="enum-values"] a[href="TyreClassC1.html"]').click()
        ]);
        expect(memberRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk-tyre:TyreClassC1');
        await expect(page.locator('[data-section="facts"] th', { hasText: 'Instance of' })).toHaveCount(0);
        await expect(page.locator('[data-section="facts"] tr', { hasText: 'Used as value of' }).locator('a[href="tyreClass.html"]')).toBeVisible();

        // Hop 5: Back to Parent Enumeration -> tyre/TyreClassValue.html
        const [backRes] = await Promise.all([
            page.waitForResponse((res) => res.url().endsWith(`${TERMS_BASE}/tyre/TyreClassValue.html`)),
            page.locator('[data-section="facts"] tr', { hasText: 'Enumeration' }).locator('a[href="TyreClassValue.html"]').click()
        ]);
        expect(backRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk-tyre:TyreClassValue');

        expect(failedLocalRequests).toEqual([]);
        expect(pageErrors).toEqual([]);
    });

    test('round-trip navigation 2: tyreSectionWidth (Property) -> Millimeter (Unit) -> Unit (Class) -> Percent (Unit) with language persistence', async ({ page }) => {
        const pageErrors = [];
        const failedLocalRequests = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('response', (res) => {
            if (res.url().startsWith('http://127.0.0.1:8080') && res.status() >= 400) {
                failedLocalRequests.push(`${res.status()} ${res.url()}`);
            }
        });

        // Start on tyre/tyreSectionWidth.html and switch language to German
        const startRes = await page.goto(`${TERMS_BASE}/tyre/tyreSectionWidth.html`);
        expect(startRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk-tyre:tyreSectionWidth');
        await page.locator('#language-selector').selectOption('de');

        // Hop 1: Property -> ../unit/Millimeter.html
        const [mmRes] = await Promise.all([
            page.waitForResponse((res) => res.url().endsWith(`${TERMS_BASE}/unit/Millimeter.html`)),
            page.locator('[data-section="facts"] a[href="../unit/Millimeter.html"]').click()
        ]);
        expect(mmRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk-unit:Millimeter');
        await expect(page.locator('[data-section="facts"] .term-unit-symbol-badge')).toBeVisible();
        await expect(page.locator('[data-section="facts"] .term-unit-symbol-badge')).toHaveText('mm');
        await expect(page.locator('#language-selector')).toHaveValue('de');

        // Hop 2: Unit Individual -> ../Unit.html
        const [unitClassRes] = await Promise.all([
            page.waitForResponse((res) => res.url().endsWith(`${TERMS_BASE}/Unit.html`)),
            page.locator('[data-section="facts"] a[href="../Unit.html"]').click()
        ]);
        expect(unitClassRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk:Unit');
        await expect(page.locator('#language-selector')).toHaveValue('de');

        // Hop 3: Unit Class Instances table -> unit/Percent.html
        const [percentRes] = await Promise.all([
            page.waitForResponse((res) => res.url().endsWith(`${TERMS_BASE}/unit/Percent.html`)),
            page.locator('[data-section="instances"] a[href="unit/Percent.html"]').click()
        ]);
        expect(percentRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk-unit:Percent');
        await expect(page.locator('[data-section="facts"] .term-unit-symbol-badge')).toBeVisible();
        await expect(page.locator('[data-section="facts"] .term-unit-symbol-badge')).toHaveText('%');
        await expect(page.locator('#language-selector')).toHaveValue('de');

        // Reset back to English and verify description updates
        const deDesc = await page.locator('.term-description .i18n-text').innerText();
        await page.locator('#language-selector').selectOption('en');
        await expect(page.locator('.term-description .i18n-text')).not.toHaveText(deDesc);

        expect(failedLocalRequests).toEqual([]);
        expect(pageErrors).toEqual([]);
    });
});

test.describe('Step 1.8: Table Layout Polish', () => {
    test('keeps every Unit symbol badge on a single unwrapped line on Unit.html', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/Unit.html`);

        const badges = page.locator('[data-section="instances"] .col-symbol-cell .term-unit-symbol-badge');
        const count = await badges.count();
        expect(count).toBeGreaterThan(10);

        for (let i = 0; i < count; i++) {
            const box = await badges.nth(i).boundingBox();
            expect(box).not.toBeNull();
            // Single-line inline badge must never wrap onto 2+ lines
            expect(box.height).toBeLessThanOrEqual(28);
        }
    });

    test('aligns direct and inherited properties in one clean 3-column table on BatteryProduct.html', async ({ page }) => {
        await page.goto(`${TERMS_BASE}/BatteryProduct.html`);

        const propsSection = page.locator('[data-section="properties"]');
        const table = propsSection.locator('table.spec-table[data-table-id="class-properties"]');
        await expect(table).toHaveCount(1);
        await expect(propsSection.locator('.spec-table-toolbar')).toHaveCount(0);

        // Strictly 3 headers (Property, Expected Type, Description)
        await expect(table.locator('thead th')).toHaveCount(3);
        await expect(table.locator('thead th', { hasText: 'Unit' })).toHaveCount(0);
        await expect(table.locator('thead th', { hasText: 'Visibility' })).toHaveCount(0);

        const directCells = table.locator('tbody[data-property-group="direct"] tr').first().locator('td');
        const inheritedCells = table.locator('tbody[data-property-group="inherited"] tr:not(.spec-table-group-row)').first().locator('td');

        // Property label and (dppk:...) CURIE are stacked on separate lines
        const firstPropCell = directCells.nth(0);
        const labelBox = await firstPropCell.locator('.i18n-text').boundingBox();
        const curieBox = await firstPropCell.locator('code').boundingBox();
        expect(curieBox.y).toBeGreaterThan(labelBox.y);

        // Direct and inherited rows share pixel-identical column alignment
        for (let col = 0; col < 3; col++) {
            const dBox = await directCells.nth(col).boundingBox();
            const iBox = await inheritedCells.nth(col).boundingBox();
            expect(Math.abs(dBox.x - iBox.x)).toBeLessThanOrEqual(1);
            expect(Math.abs(dBox.width - iBox.width)).toBeLessThanOrEqual(1);
        }
    });

    test('keeps standard hyphenated CURIEs single-line at desktop width without horizontal overflow on tyre/Tyre.html', async ({ page }) => {
        for (const viewport of [{ width: 1280, height: 800 }, { width: 900, height: 800 }]) {
            await page.setViewportSize(viewport);
            await page.goto(`${TERMS_BASE}/tyre/Tyre.html`);

            const wrapperMetrics = await page.locator('[data-section="properties"] .table-scroll-wrapper').evaluate((el) => ({
                scrollWidth: el.scrollWidth,
                clientWidth: el.clientWidth
            }));
            expect(
                wrapperMetrics.scrollWidth,
                `tyre/Tyre.html (${viewport.width}x${viewport.height}) must have zero horizontal overflow`
            ).toBeLessThanOrEqual(wrapperMetrics.clientWidth + 1);
        }

        // At desktop 1280x800, verify balanced Property column width and unwrapped standard short hyphenated CURIEs
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(`${TERMS_BASE}/tyre/Tyre.html`);

        const table = page.locator('[data-section="properties"] table.spec-table[data-table-id="class-properties"]');
        const tableBox = await table.boundingBox();
        const propHeaderBox = await table.locator('thead th[data-col-key="property"]').boundingBox();
        // Property column should not be crushed narrow by Description prose
        expect(propHeaderBox.width / tableBox.width).toBeGreaterThanOrEqual(0.28);

        // Standard short hyphenated CURIE in column 1 remains single-line
        const tyreClassCurie = table.locator('tbody tr:not(.spec-table-group-row) td:nth-child(1) code', {
            hasText: /\bdppk-tyre:tyreClass\b/
        });
        await expect(tyreClassCurie).toHaveCount(1);
        const tyreClassBox = await tyreClassCurie.boundingBox();
        expect(tyreClassBox).not.toBeNull();
        expect(tyreClassBox.height).toBeLessThanOrEqual(28);

        // Standard short hyphenated Expected Type CURIEs in column 2 remain single-line
        for (const typeCurie of ['dppk-tyre:TyreClassValue', 'dppk-tyre:TyreLabelGradeValue']) {
            const typeLinks = table.locator('tbody tr:not(.spec-table-group-row) td:nth-child(2) a', {
                hasText: new RegExp(`^${typeCurie}$`)
            });
            const typeCount = await typeLinks.count();
            expect(typeCount, `Expected at least one ${typeCurie} link in Expected Type column`).toBeGreaterThan(0);
            for (let i = 0; i < typeCount; i++) {
                const box = await typeLinks.nth(i).boundingBox();
                expect(box).not.toBeNull();
                expect(box.height, `${typeCurie}[${i}] should stay on a single line at 1280x800`).toBeLessThanOrEqual(28);
            }
        }
    });

    test('prevents horizontal table overflow and right-edge clipping across key spec pages at 1280x800 and 900x800', async ({ page }) => {
        const pagesToCheck = [
            `/spec/ontology/${KEYSTONE_VERSION}/index.html`,
            `/spec/ontology/${KEYSTONE_VERSION}/sectors/Tyre/index.html`,
            `/spec/ontology/${KEYSTONE_VERSION}/core/EPREL/index.html`,
            `${TERMS_BASE}/tyre/Tyre.html`,
            `${TERMS_BASE}/Product.html`,
            `/spec/contexts/${KEYSTONE_VERSION}/dpp-tyre.context/index.html`
        ];
        const viewports = [
            { width: 1280, height: 800 },
            { width: 900, height: 800 }
        ];

        for (const viewport of viewports) {
            await page.setViewportSize(viewport);
            for (const url of pagesToCheck) {
                const res = await page.goto(url);
                expect(res.status(), `Expected HTTP 200 for ${url}`).toBe(200);

                const metrics = await page.evaluate(() => {
                    const wrappers = Array.from(document.querySelectorAll('.table-scroll-wrapper'));
                    return wrappers.map((wrapper, index) => {
                        const table = wrapper.querySelector('table.spec-table');
                        const wrapperRect = wrapper.getBoundingClientRect();
                        const tableRect = table ? table.getBoundingClientRect() : null;
                        return {
                            index,
                            tableId: table?.getAttribute('data-table-id') || null,
                            hasTable: Boolean(table),
                            scrollOverflow: wrapper.scrollWidth - wrapper.clientWidth,
                            rightClip: tableRect ? Math.round(tableRect.right - wrapperRect.right) : null
                        };
                    });
                });

                expect(metrics.length, `Expected at least one .table-scroll-wrapper on ${url}`).toBeGreaterThan(0);

                for (const m of metrics) {
                    const label = `${url} (${viewport.width}x${viewport.height}) table[${m.index}] (${m.tableId})`;
                    expect(m.hasTable, `${label} missing table.spec-table`).toBe(true);
                    expect(m.scrollOverflow, `${label} horizontal scroll overflow`).toBeLessThanOrEqual(1);
                    expect(m.rightClip, `${label} right-edge clipping`).toBeLessThanOrEqual(1);
                }
            }
        }

        // Explicitly guard against long-CURIE and long-URL <td> cell overflow in Global Vocabulary Index #properties at 1280x800
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(`/spec/ontology/${KEYSTONE_VERSION}/index.html`);

        for (const propName of ['tyreRecyclingHindranceRemovalInstructions', 'eprelProductInformationSheet']) {
            const row = page.locator('#properties tbody tr', {
                has: page.locator('code', { hasText: propName })
            });
            await expect(row, `Expected #properties row for ${propName}`).toHaveCount(1);

            const cellMetrics = await row.locator('td').evaluateAll((cells) =>
                cells.map((td, idx) => ({
                    col: idx + 1,
                    scrollWidth: td.scrollWidth,
                    clientWidth: td.clientWidth
                }))
            );
            expect(cellMetrics.length).toBe(3);
            for (const cell of cellMetrics) {
                expect(
                    cell.scrollWidth,
                    `#properties row "${propName}" col ${cell.col} overflows its <td>`
                ).toBeLessThanOrEqual(cell.clientWidth + 1);
            }
        }
    });
});

test.describe('Step 2.1: Context Description Pages', () => {
    test('renders dpp-tyre.context with shared header, CSS, language switching, and bidirectional navigation to canonical term pages', async ({ page }) => {
        const pageErrors = [];
        const failedLocalRequests = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('response', (res) => {
            if (res.url().startsWith('http://127.0.0.1:8080') && res.status() >= 400) {
                failedLocalRequests.push(`${res.status()} ${res.url()}`);
            }
        });

        const ctxUrl = `/spec/contexts/${KEYSTONE_VERSION}/dpp-tyre.context/index.html`;
        const res = await page.goto(ctxUrl);
        expect(res.status()).toBe(200);

        await expect(page.locator('#dpp-header-container header')).toBeVisible();
        await expect(page.locator('#language-selector')).toBeVisible();
        await expect(page.locator('[data-section="imports"]')).toBeVisible();
        await expect(page.locator('[data-section="prefixes"]')).toBeVisible();
        await expect(page.locator('[data-section="term-mappings"]')).toBeVisible();

        const cardBg = await page.locator('.term-card').evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(cardBg).toBe('rgb(255, 255, 255)');

        // Language switching updates mapped term Labels dynamically (e.g. Tyre Class -> Reifenklasse)
        const tyreClassRow = page.locator('[data-section="term-mappings"] tbody tr', {
            has: page.locator('code', { hasText: /^tyreClass$/ })
        });
        const labelEl = tyreClassRow.locator('td:last-child .i18n-text');
        const enLabel = await labelEl.innerText();
        await page.locator('#language-selector').selectOption('de');
        await expect(labelEl).not.toHaveText(enLabel);
        await page.locator('#language-selector').selectOption('en');
        await expect(labelEl).toHaveText(enLabel);

        // Navigate Context Description -> Canonical Term Page (tyre/tyreClass.html)
        const [termRes] = await Promise.all([
            page.waitForResponse((r) => r.url().endsWith(`${TERMS_BASE}/tyre/tyreClass.html`)),
            tyreClassRow.locator(`a[href="../../../${KEYSTONE_VERSION}/terms/tyre/tyreClass.html"]`).click()
        ]);
        expect(termRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk-tyre:tyreClass');

        // Navigate back from Canonical Term Page -> Context Description (dpp-tyre.context/index.html)
        const [backCtxRes] = await Promise.all([
            page.waitForResponse((r) => r.url().endsWith(ctxUrl)),
            page.locator('[data-section="context-mappings"] a[href*="dpp-tyre.context/index.html"]').first().click()
        ]);
        expect(backCtxRes.status()).toBe(200);
        await expect(page.locator('[data-section="term-mappings"]')).toBeVisible();

        expect(failedLocalRequests).toEqual([]);
        expect(pageErrors).toEqual([]);
    });
});

test.describe('Step 2.2: Module & Sector Overview Pages', () => {
    test('renders sectors/Tyre/index.html with shared header, CSS, language switching, and bidirectional navigation to canonical term pages', async ({ page }) => {
        const pageErrors = [];
        const failedLocalRequests = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('response', (res) => {
            if (res.url().startsWith('http://127.0.0.1:8080') && res.status() >= 400) {
                failedLocalRequests.push(`${res.status()} ${res.url()}`);
            }
        });

        const tyreModUrl = `/spec/ontology/${KEYSTONE_VERSION}/sectors/Tyre/index.html`;
        const res = await page.goto(tyreModUrl);
        expect(res.status()).toBe(200);

        await expect(page.locator('#dpp-header-container header')).toBeVisible();
        await expect(page.locator('#language-selector')).toBeVisible();
        await expect(page.locator('main.term-page')).toHaveAttribute('data-page-kind', 'module-overview');
        await expect(page.locator('[data-section="classes"]')).toBeVisible();
        await expect(page.locator('[data-section="enumerations"]')).toBeVisible();
        await expect(page.locator('[data-section="properties"]')).toBeVisible();
        await expect(page.locator('[data-section="imports"]')).toBeVisible();

        const cardBg = await page.locator('.term-card').evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(cardBg).toBe('rgb(255, 255, 255)');

        // Language switching updates module title and property labels dynamically
        const titleEl = page.locator('.term-title .i18n-text').first();
        const enTitle = await titleEl.innerText();
        await page.locator('#language-selector').selectOption('de');
        await expect(titleEl).not.toHaveText(enTitle);
        await page.locator('#language-selector').selectOption('en');
        await expect(titleEl).toHaveText(enTitle);

        // Navigate Module Overview -> Canonical Term Page (tyre/tyreClass.html)
        const [termRes] = await Promise.all([
            page.waitForResponse((r) => r.url().endsWith(`${TERMS_BASE}/tyre/tyreClass.html`)),
            page.locator(`[data-section="properties"] a[href="../../../../${KEYSTONE_VERSION}/terms/tyre/tyreClass.html"]`).first().click()
        ]);
        expect(termRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk-tyre:tyreClass');

        // Navigate back from Canonical Term Page -> Module Overview via Defined in:
        const [backModRes] = await Promise.all([
            page.waitForResponse((r) => r.url().endsWith(tyreModUrl)),
            page.locator('.term-defined-in a[href*="sectors/Tyre/index.html"]').first().click()
        ]);
        expect(backModRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-page-kind', 'module-overview');

        expect(failedLocalRequests).toEqual([]);
        expect(pageErrors).toEqual([]);
    });

    test('renders core/Unit/index.html with dedicated Units table and single-line symbol badges', async ({ page }) => {
        const res = await page.goto(`/spec/ontology/${KEYSTONE_VERSION}/core/Unit/index.html`);
        expect(res.status()).toBe(200);

        await expect(page.locator('[data-section="classes"]')).toBeVisible();
        await expect(page.locator('[data-section="properties"]')).toBeVisible();
        const unitsSection = page.locator('[data-section="units"]');
        await expect(unitsSection).toBeVisible();

        const badges = unitsSection.locator('.term-unit-symbol-badge');
        const count = await badges.count();
        expect(count).toBeGreaterThan(20);
        for (let i = 0; i < count; i++) {
            const box = await badges.nth(i).boundingBox();
            expect(box).not.toBeNull();
            expect(box.height).toBeLessThanOrEqual(28);
        }
    });
});

test.describe('Step 2.3: Global Vocabulary Index', () => {
    test('loads dist/spec/ontology/v3/index.html with zero 404 assets, shared header, language switching, and live navigation to canonical term pages', async ({ page }) => {
        const pageErrors = [];
        const failedLocalRequests = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('response', (res) => {
            if (res.url().startsWith('http://127.0.0.1:8080') && res.status() >= 400) {
                failedLocalRequests.push(`${res.status()} ${res.url()}`);
            }
        });

        const indexUrl = `/spec/ontology/${KEYSTONE_VERSION}/index.html`;
        const res = await page.goto(indexUrl);
        expect(res.status()).toBe(200);

        await expect(page.locator('#dpp-header-container header')).toBeVisible();
        await expect(page.locator('#language-selector')).toBeVisible();
        await expect(page.locator('main.term-page')).toHaveAttribute('data-page-kind', 'global-vocabulary-index');
        await expect(page.locator('[data-section="modules"]')).toBeVisible();
        await expect(page.locator('[data-section="classes"]')).toBeVisible();
        await expect(page.locator('[data-section="enumerations"]')).toBeVisible();
        await expect(page.locator('[data-section="properties"]')).toBeVisible();
        await expect(page.locator('[data-section="units"]')).toBeVisible();

        const cardBg = await page.locator('.term-card').evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(cardBg).toBe('rgb(255, 255, 255)');

        // Language switching updates localized labels dynamically
        const productLink = page.locator(`[data-section="classes"] a[href="../../${KEYSTONE_VERSION}/terms/Product.html"] .i18n-text`).first();
        const enLabel = await productLink.innerText();
        await page.locator('#language-selector').selectOption('de');
        await expect(productLink).not.toHaveText(enLabel);
        await page.locator('#language-selector').selectOption('en');
        await expect(productLink).toHaveText(enLabel);

        // Live click-through from Global Vocabulary Index -> Canonical sub-namespace property page
        const [termRes] = await Promise.all([
            page.waitForResponse((r) => r.url().endsWith(`${TERMS_BASE}/tyre/tyreClass.html`)),
            page.locator(`[data-section="properties"] a[href="../../${KEYSTONE_VERSION}/terms/tyre/tyreClass.html"]`).first().click()
        ]);
        expect(termRes.status()).toBe(200);
        await expect(page.locator('main.term-page')).toHaveAttribute('data-term-id', 'dppk-tyre:tyreClass');

        expect(failedLocalRequests).toEqual([]);
        expect(pageErrors).toEqual([]);
    });
});

test.describe('Step 3.1: Styled Hub Index Pages', () => {
    test('loads Ontology Core/Sector, Context Descriptions, Latest Contexts, Validation Rules, and Reference Examples hubs with shared header, CSS, clean text, and zero 404 assets', async ({ page }) => {
        const pageErrors = [];
        const failedLocalRequests = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('response', (res) => {
            if (res.url().startsWith('http://127.0.0.1:8080') && res.status() >= 400) {
                failedLocalRequests.push(`${res.status()} ${res.url()}`);
            }
        });

        const hubUrls = [
            { url: `/spec/ontology/${KEYSTONE_VERSION}/core/index.html`, expectedKind: 'ontology-directory-index' },
            { url: `/spec/ontology/${KEYSTONE_VERSION}/sectors/index.html`, expectedKind: 'ontology-directory-index' },
            { url: `/spec/contexts/${KEYSTONE_VERSION}/index.html`, expectedKind: 'context-directory-index' },
            { url: '/spec/contexts/index.html', expectedKind: 'latest-contexts-index' },
            { url: `/spec/validation/${KEYSTONE_VERSION}/index.html`, expectedKind: 'validation-hub' },
            { url: '/spec/examples/index.html', expectedKind: 'examples-hub' }
        ];

        for (const { url, expectedKind } of hubUrls) {
            const res = await page.goto(url);
            expect(res.status(), `Expected HTTP 200 for ${url}`).toBe(200);
            await expect(page.locator('#dpp-header-container header')).toBeVisible();
            await expect(page.locator('#language-selector')).toBeVisible();
            await expect(page.locator('main.term-page')).toHaveAttribute('data-page-kind', expectedKind);
            const cardBg = await page.locator('.term-card').evaluate((el) => getComputedStyle(el).backgroundColor);
            expect(cardBg).toBe('rgb(255, 255, 255)');

            // Guard against JS template-string / placeholder leaks in rendered text
            const bodyText = await page.locator('body').innerText();
            expect(bodyText, `${url} must not leak escapeHtml/escapeAttr`).not.toMatch(/escape(?:Html|Attr)\(/);
            expect(bodyText, `${url} must not leak JS string concatenation`).not.toContain("' + ");
            expect(bodyText, `${url} must not contain [object Object]`).not.toContain('[object Object]');
            expect(bodyText, `${url} must not leak {{VERSION}}`).not.toContain('{{VERSION}}');
        }

        // Verify language switching updates localized module titles on Core Modules directory
        await page.goto(`/spec/ontology/${KEYSTONE_VERSION}/core/index.html`);
        const unitTitle = page.locator('a[href="./Unit/index.html"] .i18n-text').first();
        const enText = await unitTitle.innerText();
        await page.locator('#language-selector').selectOption('de');
        await expect(unitTitle).not.toHaveText(enText);
        await page.locator('#language-selector').selectOption('en');
        await expect(unitTitle).toHaveText(enText);

        expect(failedLocalRequests).toEqual([]);
        expect(pageErrors).toEqual([]);
    });

    test('navigates from Context Descriptions hub to Global Vocabulary Index cleanly', async ({ page }) => {
        const res = await page.goto(`/spec/contexts/${KEYSTONE_VERSION}/index.html`);
        expect(res.status()).toBe(200);

        const vocabLink = page.locator('a', { hasText: `Global Vocabulary Index (${KEYSTONE_VERSION})` });
        await expect(vocabLink).toBeVisible();

        const [vocabRes] = await Promise.all([
            page.waitForResponse((r) => r.url().endsWith(`/spec/ontology/${KEYSTONE_VERSION}/index.html`)),
            vocabLink.click()
        ]);
        expect(vocabRes.status()).toBe(200);
        await expect(page.locator('main[data-page-kind="global-vocabulary-index"]')).toBeVisible();
    });

    test('links Global Vocabulary Index to Core and Sector ontology directory hubs', async ({ page }) => {
        const res = await page.goto(`/spec/ontology/${KEYSTONE_VERSION}/index.html`);
        expect(res.status()).toBe(200);

        const coreDirLink = page.locator('a[href="./core/index.html"]').first();
        const sectorsDirLink = page.locator('a[href="./sectors/index.html"]').first();
        await expect(coreDirLink).toBeVisible();
        await expect(sectorsDirLink).toBeVisible();

        const [coreDirRes] = await Promise.all([
            page.waitForResponse((r) => r.url().endsWith(`/spec/ontology/${KEYSTONE_VERSION}/core/index.html`)),
            coreDirLink.click()
        ]);
        expect(coreDirRes.status()).toBe(200);
        await expect(page.locator('main[data-page-kind="ontology-directory-index"]')).toBeVisible();
    });

    test('aligns stacked validation hub tables and displays Deprecated badge for battery.schema.json', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        const res = await page.goto(`/spec/validation/${KEYSTONE_VERSION}/index.html`);
        expect(res.status()).toBe(200);

        const tables = page.locator('table.spec-table');
        const tableCount = await tables.count();
        expect(tableCount).toBeGreaterThanOrEqual(4);

        const col1Widths = await tables.evaluateAll((els) =>
            els.map((tbl) => {
                const firstHeader = tbl.querySelector('thead th:first-child');
                return firstHeader ? firstHeader.getBoundingClientRect().width : 0;
            })
        );
        const firstWidth = col1Widths[0];
        expect(firstWidth).toBeGreaterThan(100);
        for (let i = 1; i < col1Widths.length; i++) {
            expect(
                Math.abs(col1Widths[i] - firstWidth),
                `Stacked validation table[${i}] Col 1 width (${col1Widths[i]}) must match table[0] (${firstWidth})`
            ).toBeLessThanOrEqual(2);
        }

        const batteryRow = page.locator('table.spec-table tbody tr', {
            has: page.locator('code', { hasText: /^battery\.schema\.json$/ })
        });
        await expect(batteryRow).toHaveCount(1);
        const deprecatedBadge = batteryRow.locator('.term-badge--deprecated');
        await expect(deprecatedBadge).toBeVisible();
        await expect(deprecatedBadge).toHaveText('Deprecated');
    });
});

test.describe('Step 3.2: Streamlined Front Page Hub Navigation', () => {
    test('loads streamlined front page with 3-layer hub links, zero raw file list dumps, and navigates cleanly to Global Vocabulary Index', async ({ page }) => {
        const pageErrors = [];
        const consoleErrors = [];
        const failedLocalRequests = [];
        page.on('pageerror', (err) => pageErrors.push(err.message));
        page.on('console', (msg) => {
            if (msg.type() === 'error') {
                consoleErrors.push(msg.text());
            }
        });
        page.on('response', (res) => {
            if (res.url().startsWith('http://127.0.0.1:8080') && res.status() >= 400) {
                failedLocalRequests.push(`${res.status()} ${res.url()}`);
            }
        });

        const res = await page.goto('/');
        expect(res.status()).toBe(200);

        await expect(page.locator('#dpp-header-container header')).toBeVisible();
        await expect(page.locator('#language-selector')).toBeVisible();

        const expectedHubHrefs = [
            `spec/ontology/${KEYSTONE_VERSION}/index.html`,
            `spec/contexts/${KEYSTONE_VERSION}/index.html`,
            `spec/validation/${KEYSTONE_VERSION}/index.html`,
            'spec/examples/index.html'
        ];
        for (const href of expectedHubHrefs) {
            await expect(page.locator(`a[href="${href}"]`).first()).toBeVisible();
        }

        const html = await page.content();
        expect(html).not.toContain('<!-- ONTOLOGY_CORE_LIST_START -->');
        expect(html).not.toContain('{{VERSION}}');

        const vocabIndexLink = page.locator(`a[href="spec/ontology/${KEYSTONE_VERSION}/index.html"]`).first();
        const [vocabRes] = await Promise.all([
            page.waitForResponse((r) => r.url().endsWith(`/spec/ontology/${KEYSTONE_VERSION}/index.html`)),
            vocabIndexLink.click()
        ]);
        expect(vocabRes.status()).toBe(200);
        await expect(page.locator('main[data-page-kind="global-vocabulary-index"]')).toBeVisible();

        expect(failedLocalRequests).toEqual([]);
        expect(consoleErrors).toEqual([]);
        expect(pageErrors).toEqual([]);
    });
});

test.describe('Step 4: 24-Language UI Chrome Internationalization', () => {
    const pagesToVerify = [
        {
            name: 'Root index (/)',
            url: '/',
            selectors: [
                '[data-i18n-key="spec-global-vocab-index"]',
                '[data-i18n-key="spec-context-index"]',
                '[data-i18n-key="spec-index-validation-link"]'
            ]
        },
        {
            name: `Canonical term page (${TERMS_BASE}/tyre/Tyre.html)`,
            url: `${TERMS_BASE}/tyre/Tyre.html`,
            selectors: [
                '[data-i18n-key="spec-col-expected-type"]',
                '[data-i18n-key="spec-sec-class-details"]',
                '[data-i18n-key="spec-sec-jsonld-definition"]'
            ]
        },
        {
            name: `Context Index (/spec/contexts/${KEYSTONE_VERSION}/index.html)`,
            url: `/spec/contexts/${KEYSTONE_VERSION}/index.html`,
            selectors: [
                '[data-i18n-key="spec-context-index"]',
                '[data-i18n-key="spec-col-latest-alias"]'
            ]
        },
        {
            name: `Validation Rules Hub (/spec/validation/${KEYSTONE_VERSION}/index.html)`,
            url: `/spec/validation/${KEYSTONE_VERSION}/index.html`,
            selectors: [
                '[data-i18n-key="validation-rules"]',
                '[data-i18n-key="spec-hub-dpp-root-schema"]',
                '.term-badge--deprecated[data-i18n-key="spec-badge-deprecated"]'
            ]
        }
    ];

    for (const target of pagesToVerify) {
        test(`dynamically translates UI chrome across en -> de -> fr -> en on ${target.name}`, async ({ page }) => {
            const pageErrors = [];
            const failedLocalRequests = [];
            page.on('pageerror', (err) => pageErrors.push(err.message));
            page.on('response', (res) => {
                if (res.url().startsWith('http://127.0.0.1:8080') && res.status() >= 400) {
                    failedLocalRequests.push(`${res.status()} ${res.url()}`);
                }
            });

            const res = await page.goto(target.url);
            expect(res.status()).toBe(200);

            const selector = page.locator('#language-selector');
            await expect(selector).toBeVisible();
            await expect(selector).toHaveValue('en');

            // Capture baseline English UI chrome strings
            const enTexts = [];
            for (const cssSelector of target.selectors) {
                const el = page.locator(cssSelector).first();
                await expect(el, `${target.url} missing ${cssSelector}`).toBeVisible();
                const text = (await el.innerText()).trim();
                expect(text.length, `${target.url} empty text for ${cssSelector}`).toBeGreaterThan(0);
                enTexts.push(text);
            }

            // Switch to German (de) and verify every UI chrome string translates away from English
            await selector.selectOption('de');
            for (let i = 0; i < target.selectors.length; i++) {
                const el = page.locator(target.selectors[i]).first();
                await expect(el, `${target.url} ${target.selectors[i]} did not translate to German`).not.toHaveText(enTexts[i]);
            }

            // Switch to French (fr) and verify every UI chrome string translates away from English
            await selector.selectOption('fr');
            for (let i = 0; i < target.selectors.length; i++) {
                const el = page.locator(target.selectors[i]).first();
                await expect(el, `${target.url} ${target.selectors[i]} did not translate to French`).not.toHaveText(enTexts[i]);
            }

            // Revert back to English (en) and verify clean restoration
            await selector.selectOption('en');
            for (let i = 0; i < target.selectors.length; i++) {
                const el = page.locator(target.selectors[i]).first();
                await expect(el, `${target.url} ${target.selectors[i]} did not revert to English`).toHaveText(enTexts[i]);
            }

            expect(failedLocalRequests).toEqual([]);
            expect(pageErrors).toEqual([]);
        });
    }
});
