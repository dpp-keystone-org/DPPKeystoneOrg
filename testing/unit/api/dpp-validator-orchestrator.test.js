import { promises as fs, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse as jsoncParse } from 'jsonc-parser';
import { validateDppPayload } from '../../../api/src/lib/dpp-validator-service.js';
import { KEYSTONE_VERSION } from '../../../src/lib/keystone-version.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../../../');

async function loadExample(filename) {
    const distExample = path.join(PROJECT_ROOT, 'dist/spec/examples', filename);
    const srcExample = path.join(PROJECT_ROOT, 'src/examples', filename);
    const examplePath = existsSync(distExample) ? distExample : srcExample;
    const content = (await fs.readFile(examplePath, 'utf-8')).replace(/\{\{VERSION\}\}/g, KEYSTONE_VERSION);
    return jsoncParse(content, [], { allowComments: true, allowTrailingComma: true });
}

describe('DPP Validator Orchestrator (Unit Test)', () => {
    let validBatteryDpp;
    let validTyreC1Dpp;
    let validTyreC3Dpp;

    beforeAll(async () => {
        validBatteryDpp = await loadExample('battery-dpp-v1.json');
        validTyreC1Dpp = await loadExample('tyre-dpp-v1.json');
        validTyreC3Dpp = await loadExample('tyre-c3-dpp-v1.json');
    });

    it('should successfully validate a complete, valid battery DPP example', async () => {
        const result = await validateDppPayload(validBatteryDpp);
        if (!result.valid) {
            console.error('Validation errors for battery example:', JSON.stringify(result.errors, null, 2));
        }
        expect(result.valid).toBe(true);
        expect(result.errors).toBeNull();
    });

    it('should fail validation when mandatory DPP header fields are missing', async () => {
        const invalidPayload = {
            ...validBatteryDpp,
            digitalProductPassportId: undefined // delete mandatory header ID
        };
        delete invalidPayload.digitalProductPassportId;

        const result = await validateDppPayload(invalidPayload);
        expect(result.valid).toBe(false);
        expect(Array.isArray(result.errors)).toBe(true);
        expect(result.errors.length).toBeGreaterThan(0);
        
        const hasHeaderError = result.errors.some(err => 
            (err.params && err.params.missingProperty === 'digitalProductPassportId') ||
            err.message.includes('digitalProductPassportId')
        );
        expect(hasHeaderError).toBe(true);
    });

    it('should fail validation when sector-specific fields have invalid data types', async () => {
        const invalidPayload = {
            ...validBatteryDpp,
            batteryMass: "NOT_A_NUMBER" // batteryMass is defined as numeric in battery schema
        };

        const result = await validateDppPayload(invalidPayload);
        expect(result.valid).toBe(false);
        expect(Array.isArray(result.errors)).toBe(true);
        
        const hasTypeError = result.errors.some(err => 
            err.instancePath.includes('batteryMass') ||
            (err.message && err.message.includes('batteryMass')) ||
            (err.params && err.params.type === 'number')
        );
        expect(hasTypeError).toBe(true);
    });

    it('should fail validation when invalid country codes or malformed dates are passed', async () => {
        const invalidPayload = {
            ...validBatteryDpp,
            lastUpdate: "invalid-date-string"
        };

        const result = await validateDppPayload(invalidPayload);
        expect(result.valid).toBe(false);
        expect(Array.isArray(result.errors)).toBe(true);
    });

    it('should reject non-object or null input gracefully', async () => {
        const resultNull = await validateDppPayload(null);
        expect(resultNull.valid).toBe(false);
        expect(resultNull.errors).toBeDefined();

        const resultString = await validateDppPayload("string-payload");
        expect(resultString.valid).toBe(false);
        expect(resultString.errors).toBeDefined();
    });

    it('should successfully validate both C1 and C3 Tyre DPP examples', async () => {
        const resultC1 = await validateDppPayload(validTyreC1Dpp);
        if (!resultC1.valid) {
            console.error('Validation errors for Tyre C1 example:', JSON.stringify(resultC1.errors, null, 2));
        }
        expect(resultC1.valid).toBe(true);
        expect(resultC1.errors).toBeNull();

        const resultC3 = await validateDppPayload(validTyreC3Dpp);
        if (!resultC3.valid) {
            console.error('Validation errors for Tyre C3 example:', JSON.stringify(resultC3.errors, null, 2));
        }
        expect(resultC3.valid).toBe(true);
        expect(resultC3.errors).toBeNull();
    });

    it('should reject an invalid Tyre DPP with missing mandatory fields or invalid enum values', async () => {
        const invalidTyre = structuredClone(validTyreC1Dpp);
        delete invalidTyre.tyreTypeIdentifier;
        invalidTyre.tyreClass = 'C9';

        const result = await validateDppPayload(invalidTyre);
        expect(result.valid).toBe(false);
        expect(Array.isArray(result.errors)).toBe(true);
        expect(result.errors.length).toBeGreaterThan(0);

        const hasMissingTypeId = result.errors.some(err =>
            (err.params && err.params.missingProperty === 'tyreTypeIdentifier') ||
            (err.message && err.message.includes('tyreTypeIdentifier'))
        );
        const hasInvalidTyreClass = result.errors.some(err =>
            (err.instancePath && err.instancePath.includes('tyreClass')) ||
            (err.message && err.message.includes('tyreClass'))
        );
        expect(hasMissingTypeId).toBe(true);
        expect(hasInvalidTyreClass).toBe(true);
    });

    it('should validate plain-JSON Tyre DPPs without @context via the tyre ontology fallback', async () => {
        const plainValidTyre = structuredClone(validTyreC1Dpp);
        delete plainValidTyre['@context'];

        const validResult = await validateDppPayload(plainValidTyre);
        if (!validResult.valid) {
            console.error('Validation errors for plain-JSON Tyre DPP:', JSON.stringify(validResult.errors, null, 2));
        }
        expect(validResult.valid).toBe(true);
        expect(validResult.errors).toBeNull();

        const plainInvalidDateTyre = structuredClone(validTyreC1Dpp);
        delete plainInvalidDateTyre['@context'];
        plainInvalidDateTyre.tyreProductionStartDate = 'not-a-date';

        const invalidResult = await validateDppPayload(plainInvalidDateTyre);
        expect(invalidResult.valid).toBe(false);
        expect(Array.isArray(invalidResult.errors)).toBe(true);
        const hasOntologyDateError = invalidResult.errors.some(err =>
            err.instancePath &&
            err.instancePath.includes('tyreProductionStartDate') &&
            err.message &&
            err.message.includes('YYYY-MM-DD')
        );
        expect(hasOntologyDateError).toBe(true);
    });
});
