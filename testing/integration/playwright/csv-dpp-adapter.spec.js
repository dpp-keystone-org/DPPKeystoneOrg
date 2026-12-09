import { test, expect } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import { KEYSTONE_VERSION, getSectorSpecId } from '../../../src/lib/keystone-version.js';

test.describe('CSV DPP Adapter E2E', () => {

    // A common setup function for tests that need a valid, post-validation state.
    const loadCsvAndFixValidation = async (page) => {
        const csvPath = path.resolve(process.cwd(), '../src/examples/csv/battery-product.csv');
        await page.locator('#csv-file-input').setInputFiles(csvPath);
        
        // Wait for table to appear
        await expect(page.locator('#mapping-tbody tr').last()).toBeVisible();
    
        // Select battery sector to ensure all fields are available
        await page.getByLabel('Battery (Industrial)').check();
        // Wait for re-render by checking for a battery-specific auto-map
        await expect(page.locator('tr').filter({ has: page.getByText('Hazardous 1 Name', { exact: true }) }).locator('.dpp-field-input')).toHaveValue('hazardousSubstances[0].name');
    
        // Manually map all required fields that the auto-mapper misses to clear validation errors.
        const mappingsToFix = {
            'Product ID': 'uniqueProductIdentifier',
            'Mass (kg)': 'batteryMass',
            'Manufacturer Name': 'manufacturerInfo.name',
            'Manufacturer Street': 'manufacturerInfo.address.streetAddress',
            'Manufacturer City': 'manufacturerInfo.address.addressLocality',
            'Manufacturer Zip': 'manufacturerInfo.address.postalCode',
            'Manufacturer Country': 'manufacturerInfo.address.addressCountry',
            'Category': 'batteryCategory',
            'Status': 'batteryStatus',
            'Chemistry': 'batteryChemistry',
            'Recycled Pre 1 %': 'preConsumerRecycledMaterialComposition[0].percentage',
            'Recycled Post 1 %': 'postConsumerRecycledMaterialComposition[0].percentage',
            'Recycled Post 1 Name': 'postConsumerRecycledMaterialComposition[0].name',
            'Recycled Post 2 %': 'postConsumerRecycledMaterialComposition[1].percentage',
            'Recycled Post 2 Name': 'postConsumerRecycledMaterialComposition[1].name',
            'Separate Collection Symbol': 'separateCollectionSymbol.url',
            'Extinguishing Agent': 'extinguishingAgent',
            'Test Reports': 'testReports.url',
            'Critical Raw Materials': 'criticalRawMaterials',
            'Dismantling Information': 'dismantlingInformation.url',
            'Part Numbers': 'partNumbers.url',
            'Spare Parts Sources': 'sparePartsSources.url',
            'Safety Measures': 'safetyMeasures.url',
            'Waste Prevention Info': 'wastePreventionInfo.url',
            'DoC Title': 'dopc.resourceTitle',
            'Renewable Content %': 'renewableContent',
            'Internal Resistance': 'performance.internalResistance.initial',
            'Temp Idle Min (C)': 'performance.temperature.idleLower',
            'Temp Idle Max (C)': 'performance.temperature.idleUpper'
        };

        for (const [csvHeader, schemaPath] of Object.entries(mappingsToFix)) {
            const input = page.locator('tr').filter({ has: page.getByText(csvHeader, { exact: true }) }).locator('input.dpp-field-input');
            await input.fill(schemaPath);
            await input.blur();
        }
        
        try {
            await expect(page.locator('#show-errors-btn')).toBeHidden({ timeout: 5000 });
            await expect(page.locator('#generate-btn')).toBeVisible();
        } catch (e) {
            if (await page.locator('#show-errors-btn').isVisible()) {
                await page.locator('#show-errors-btn').click();
                const errors = await page.locator('.error-summary-modal ul').innerText();
                console.log('--- VALIDATION ERRORS IN CSV ---');
                console.log(errors);
                console.log('--------------------------------');
                throw new Error(`Validation errors remained: \n${errors}`);
            }
            throw e;
        }
    };
    
    test.beforeEach(async ({ page }) => {
        await page.goto('/csv-dpp-adapter/index.html');
        await page.waitForFunction(() => window.dppSchemaLoaded === true);
    });

    test('Test 1: Page Navigation and Title', async ({ page }) => {
        await expect(page).toHaveTitle(/DPP CSV Adapter/);
        await expect(page.locator('h1').filter({ hasText: 'DPP CSV Adapter' })).toBeVisible();
    });

    test('Test 2: Load Data Section Visibility', async ({ page }) => {
        const loadSection = page.locator('#source-section');
        await expect(loadSection).toBeVisible();
        await expect(loadSection.locator('h2')).toHaveText('1. Load Data');
        
        await expect(page.locator('#drop-area')).toBeVisible();
        await expect(page.locator('#csv-file-input')).toBeAttached();
    });

    test('Test 3: Hidden Sections Initially', async ({ page }) => {
        await expect(page.locator('#mapping-section')).toBeHidden();
        await expect(page.locator('#action-section')).toBeHidden();
    });

    test('Test 4: Default Sector State', async ({ page }) => {
        const checkboxes = page.locator('input[name="sector"]');
        const count = await checkboxes.count();
        for (let i = 0; i < count; ++i) {
            await expect(checkboxes.nth(i)).not.toBeChecked();
        }
    });

    test('Test 5: Battery Sector Loading', async ({ page }) => {
        const consoleMessages = [];
        page.on('console', msg => consoleMessages.push(msg.text()));

        await page.check('input[value="battery-industrial"]');
        
        await expect(async () => {
             const logs = consoleMessages.join('\n');
             expect(logs).toContain('Loading schemas for: dpp, general-product, battery-industrial');
        }).toPass();
    });

    // This group of tests now validates the new error-handling behavior on initial load.
    test('Test 8-13: CSV Upload and Initial Validation', async ({ page }) => {
        const csvPath = path.resolve('../src/examples/csv/battery-product.csv');
        await page.setInputFiles('#csv-file-input', csvPath);

        // Test 9: Verify Loaded message
        await expect(page.locator('#file-name')).toHaveText('battery-product.csv');
        
        // Test 10: Verify Row Count
        await expect(page.locator('#row-count')).not.toBeEmpty();
        
        // Test 11: Sections Visible
        await expect(page.locator('#mapping-section')).toBeVisible();
        await expect(page.locator('#action-section')).toBeVisible();
        
        // Test 12: NEW BEHAVIOR - "Show Errors" button should be visible
        await expect(page.locator('#show-errors-btn')).toBeVisible();
        await expect(page.locator('#generate-btn')).toBeHidden();
        await expect(page.locator('#error-count-badge')).toHaveText('2'); // Now expecting 'uniqueProductIdentifier' and 'contentSpecificationIds'

        // Test 13: NEW BEHAVIOR - Check modal content
        await page.click('#show-errors-btn');
        const modal = page.locator('.error-summary-modal');
        await expect(modal).toBeVisible();
        const errorItems = modal.locator('li');
        await expect(errorItems).toHaveCount(2);

        const errorTexts = await errorItems.allTextContents();
        expect(errorTexts.some(text => text.includes('Empty mapping for required field: uniqueProductIdentifier'))).toBe(true);
        expect(errorTexts.some(text => text.includes('Empty mapping for required field: contentSpecificationIds'))).toBe(true);
    });

    test('Test 14-18: Mapping Logic and Constraints', async ({ page }) => {
        await loadCsvAndFixValidation(page); // Use new helper

        const row1 = page.locator('#mapping-tbody tr').nth(0);
        const input1 = row1.locator('input.dpp-field-input');
        
        const row2 = page.locator('#mapping-tbody tr').nth(2);
        const input2 = row2.locator('input.dpp-field-input');

        await input1.fill('');
        await input1.fill('brand');
        
        await input2.fill(''); 
        await input2.focus();
        
        const dropdown = page.locator('#autocomplete-dropdown');
        await expect(dropdown.locator('li[data-value="brand"]')).toHaveCount(0);
        
        await input1.fill('');
        await input2.focus();
        await expect(dropdown.locator('li[data-value="brand"]')).toHaveCount(1);
    });

    test('Test 19-25: Review Workflow', async ({ page }) => {
        await loadCsvAndFixValidation(page); // Use new helper

        const generateBtn = page.locator('#generate-btn');
        const saveBtn = page.locator('#save-config-btn');
        const checkboxes = page.locator('.review-checkbox');

        // Test 19: After validation fix, Generate should be VISIBLE but DISABLED (pending review)
        await expect(generateBtn).toBeVisible();
        await expect(generateBtn).toBeDisabled();

        // Test 20: Save should be VISIBLE but DISABLED
        await expect(saveBtn).toBeVisible();
        await expect(saveBtn).toBeDisabled();

        // Test 21 & 22
        const firstCheckbox = checkboxes.first();
        await expect(firstCheckbox).not.toBeChecked();
        await firstCheckbox.check();
        await expect(firstCheckbox).toBeChecked();

        // Test 23
        const secondRow = page.locator('#mapping-tbody tr').nth(1);
        const secondInput = secondRow.locator('input.dpp-field-input');
        const secondCheckbox = secondRow.locator('.review-checkbox');
        const originalValue = await secondInput.inputValue();
        await secondInput.fill('something.new');
        await expect(secondCheckbox).toBeChecked();
        await secondInput.fill(originalValue); // Restore original value

        // Test 24: Check All -> Enabled
        await page.click('#approve-all-btn');
        await expect(async () => {
            await expect(generateBtn).toBeEnabled();
            await expect(saveBtn).toBeEnabled();
        }).toPass();

        // Test 25: Uncheck One -> Disabled
        await firstCheckbox.uncheck();
        await expect(generateBtn).toBeDisabled();
        await expect(saveBtn).toBeDisabled();
    });

    test('Test 26-28: Configuration Persistence', async ({ page }) => {
        await loadCsvAndFixValidation(page); // Use new helper

        const firstRow = page.locator('#mapping-tbody tr').nth(0);
        const secondRow = page.locator('#mapping-tbody tr').nth(1);
        const input1 = firstRow.locator('input.dpp-field-input');
        const input2 = secondRow.locator('input.dpp-field-input');
        const saveBtn = page.locator('#save-config-btn');

        // Get original values
        const originalValue1 = await input1.inputValue();
        const originalValue2 = await input2.inputValue();

        // Swap them
        await input1.fill(originalValue2);
        await input2.fill(originalValue1);

        // Approve all and check if save is enabled
        await page.click('#approve-all-btn');
        await expect(async () => {
            await expect(saveBtn).toBeEnabled();
        }).toPass();

        // Test 26: Save Config
        const downloadPromise = page.waitForEvent('download');
        await page.click('#save-config-btn');
        const download = await downloadPromise;

        const configPath = path.resolve(process.cwd(), 'tmp/test-config.json');
        if (!fs.existsSync(path.dirname(configPath))) {
            fs.mkdirSync(path.dirname(configPath), { recursive: true });
        }
        await download.saveAs(configPath);

        const header1 = await firstRow.locator('td').first().textContent();
        const header2 = await secondRow.locator('td').first().textContent();
        const configContent = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        expect(configContent[header1]).toBe(originalValue2);
        expect(configContent[header2]).toBe(originalValue1);

        // Test 27 & 28: Load Config (Round Trip)
        await page.reload();
        await page.waitForFunction(() => window.dppSchemaLoaded === true);

        await page.setInputFiles('#csv-file-input', path.resolve(process.cwd(), '../src/examples/csv/battery-product.csv'));
        await expect(page.locator('#mapping-tbody tr').first()).toBeVisible();
        await page.setInputFiles('#config-file-input', configPath);

        await expect(input1).toHaveValue(originalValue2);
        await expect(input2).toHaveValue(originalValue1);
        await expect(firstRow.locator('.review-checkbox')).toBeChecked();
        await expect(secondRow.locator('.review-checkbox')).toBeChecked();
    });

    test('Test 29-30: Generation and Output', async ({ page }) => {
        await loadCsvAndFixValidation(page); // Use new helper

        // Map fields and approve all
        await page.click('#approve-all-btn');

        // Test 29: Generate
        const downloadPromise = page.waitForEvent('download');
        await page.click('#generate-btn');
        const download = await downloadPromise;

        const dppPath = path.resolve(process.cwd(), 'tmp/dpp-output.json');
        await download.saveAs(dppPath);

        // Test 30: Content Verification
        const dpps = JSON.parse(fs.readFileSync(dppPath, 'utf8'));
        expect(Array.isArray(dpps)).toBe(true);
        expect(dpps.length).toBeGreaterThan(0);

        const firstDPP = dpps[0];
        expect(firstDPP['@context']).toContain(`https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-battery.context.jsonld`);
        expect(firstDPP).toHaveProperty('digitalProductPassportId');
    });

    test('Tyre sector CSV mapping, wire-enum validation, and batch export', async ({ page }) => {
        const tyreSpecId = getSectorSpecId('tyre');
        const consoleMessages = [];
        page.on('console', msg => consoleMessages.push(msg.text()));

        // Select Tyre sector and wait for tyre schema + ontology loading to finish
        await page.getByLabel('Tyre').check();
        await expect(async () => {
            const startIdx = consoleMessages.findIndex(m => m.includes('Loading schemas for: dpp, general-product, tyre'));
            expect(startIdx).toBeGreaterThanOrEqual(0);
            expect(consoleMessages.slice(startIdx + 1).some(m => /Loaded \d+ unique fields\./.test(m))).toBe(true);
        }).toPass({ timeout: 15000 });

        // Phase 1: Upload CSV with invalid tyreClass enum value ("C9") to prove wire-enum preservation (C1, C2, C3)
        const invalidEnumCsv = [
            'tyreClass,tyreFuelEfficiencyClass',
            'C9,B'
        ].join('\n');

        await page.locator('#csv-file-input').setInputFiles({
            name: 'tyre-invalid-enum.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from(invalidEnumCsv, 'utf-8')
        });

        await expect(page.locator('#file-name')).toHaveText('tyre-invalid-enum.csv');
        const invalidTyreClassInput = page.locator('#mapping-tbody tr')
            .filter({ has: page.getByText('tyreClass', { exact: true }) })
            .locator('input.dpp-field-input');
        await expect(invalidTyreClassInput).toBeVisible();
        if ((await invalidTyreClassInput.inputValue()) !== 'tyreClass') {
            await invalidTyreClassInput.fill('tyreClass');
            await invalidTyreClassInput.blur();
        }

        await expect(page.locator('#show-errors-btn')).toBeVisible();
        await page.locator('#show-errors-btn').click();

        const errorModal = page.locator('.error-summary-modal');
        await expect(errorModal).toBeVisible();
        const modalErrorTexts = await errorModal.locator('li').allTextContents();
        expect(modalErrorTexts.some(text =>
            text.includes('tyreClass') &&
            text.includes('C9') &&
            text.includes('C1, C2, C3')
        )).toBe(true);

        await errorModal.locator('.modal-close-btn').click();
        await expect(errorModal).toBeHidden();

        // Phase 2: Upload valid 2-row CSV covering all required Core header + all 13 required Tyre fields
        const headers = [
            'digitalProductPassportId',
            'uniqueProductIdentifier',
            'granularity',
            'dppSchemaVersion',
            'dppStatus',
            'lastUpdate',
            'economicOperatorId',
            'contentSpecificationIds',
            'eprelSupplierOrTrademark',
            'tyreTypeIdentifier',
            'tyreClass',
            'tyreSizeDesignation',
            'tyreLoadCapacityIndexSingle',
            'tyreSpeedCategorySymbol',
            'tyreFuelEfficiencyClass',
            'tyreWetGripClass',
            'tyreExternalRollingNoiseClass',
            'tyreDeclaredExternalRollingNoise',
            'severeSnowTyre',
            'iceGripTyre',
            'tyreProductionStartDate'
        ];

        const validRows = [
            [
                'urn:uuid:a4b9c2d1-6e3f-48a2-9c51-7f1e2d3c4b5a',
                'https://example.com/tyres/ks-c1-001',
                'Item',
                'v3.0',
                'Active',
                '2026-04-18T09:15:00Z',
                'urn:gln:4012345000018',
                tyreSpecId,
                'Keystone',
                'KS-C1-2055517-95V',
                'C1',
                '205/55 R17',
                '95',
                'V',
                'B',
                'A',
                'B',
                '70',
                'true',
                'false',
                '2026-01-15'
            ],
            [
                'urn:uuid:7c31f0a8-2b94-4d6e-8120-5e9a4c7b3d12',
                'https://example.com/tyres/ks-c3-002',
                'Item',
                'v3.0',
                'Active',
                '2026-11-12T14:30:00Z',
                'urn:gln:8012345000023',
                tyreSpecId,
                'Keystone',
                'KS-C3-31580225-156L',
                'C3',
                '315/80 R22.5',
                '156',
                'L',
                'A',
                'B',
                'A',
                '71',
                'true',
                'false',
                '2025-09-01'
            ]
        ];

        const validTyreCsv = [headers.join(','), ...validRows.map(r => r.join(','))].join('\n');

        await page.locator('#csv-file-input').setInputFiles({
            name: 'tyre-products.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from(validTyreCsv, 'utf-8')
        });

        await expect(page.locator('#file-name')).toHaveText('tyre-products.csv');
        await expect(page.locator('#row-count')).toHaveText('2');
        await expect(page.locator('#mapping-tbody tr')).toHaveCount(headers.length);

        // Fill any column missed by the auto-mapper
        for (const header of headers) {
            const input = page.locator('#mapping-tbody tr')
                .filter({ has: page.getByText(header, { exact: true }) })
                .locator('input.dpp-field-input');
            const currentVal = await input.inputValue();
            if (!currentVal) {
                const targetPath = header === 'contentSpecificationIds' ? 'contentSpecificationIds[0]' : header;
                await input.fill(targetPath);
                await input.blur();
            }
        }

        // Verify zero validation errors (wire enums C1/C3/A/B validate cleanly)
        try {
            await expect(page.locator('#show-errors-btn')).toBeHidden({ timeout: 5000 });
            await expect(page.locator('#generate-btn')).toBeVisible();
        } catch (e) {
            if (await page.locator('#show-errors-btn').isVisible()) {
                await page.locator('#show-errors-btn').click();
                const errors = await page.locator('.error-summary-modal ul').innerText();
                throw new Error(`Tyre CSV validation errors remained:\n${errors}`);
            }
            throw e;
        }

        // Approve all review checkboxes and generate batch JSON download
        await page.locator('#approve-all-btn').click();
        await expect(page.locator('.review-checkbox:not(:checked)')).toHaveCount(0);
        await expect(page.locator('#generate-btn')).toBeEnabled();

        const downloadPromise = page.waitForEvent('download');
        await page.locator('#generate-btn').click();
        const download = await downloadPromise;

        const dppPath = path.resolve(process.cwd(), 'tmp/tyre-dpp-output.json');
        if (!fs.existsSync(path.dirname(dppPath))) {
            fs.mkdirSync(path.dirname(dppPath), { recursive: true });
        }
        await download.saveAs(dppPath);

        const dpps = JSON.parse(fs.readFileSync(dppPath, 'utf8'));
        expect(Array.isArray(dpps)).toBe(true);
        expect(dpps).toHaveLength(2);

        const expectedTyreContext = `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-tyre.context.jsonld`;

        expect(dpps[0]['@context']).toContain(expectedTyreContext);
        expect(dpps[0].tyreClass).toBe('C1');
        expect(dpps[0].tyreFuelEfficiencyClass).toBe('B');
        expect(dpps[0].tyreWetGripClass).toBe('A');
        expect(dpps[0].tyreExternalRollingNoiseClass).toBe('B');
        expect(dpps[0].tyreLoadCapacityIndexSingle).toBe(95);
        expect(dpps[0].tyreDeclaredExternalRollingNoise).toBe(70);
        expect(dpps[0].severeSnowTyre).toBe(true);
        expect(dpps[0].iceGripTyre).toBe(false);
        expect(dpps[0].contentSpecificationIds).toEqual([tyreSpecId]);

        expect(dpps[1]['@context']).toContain(expectedTyreContext);
        expect(dpps[1].tyreClass).toBe('C3');
        expect(dpps[1].tyreFuelEfficiencyClass).toBe('A');
        expect(dpps[1].tyreWetGripClass).toBe('B');
        expect(dpps[1].tyreExternalRollingNoiseClass).toBe('A');
        expect(dpps[1].tyreLoadCapacityIndexSingle).toBe(156);
        expect(dpps[1].tyreDeclaredExternalRollingNoise).toBe(71);
        expect(dpps[1].contentSpecificationIds).toEqual([tyreSpecId]);
    });
});
