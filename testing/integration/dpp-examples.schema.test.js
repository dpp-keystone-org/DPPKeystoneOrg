import fs from 'fs';
import path from 'path';
import { KEYSTONE_VERSION, getSectorSpecId } from '../../src/lib/keystone-version.js';
import { PROJECT_ROOT } from '../scripts/shacl-helpers.mjs';
import { validateDpp } from '../../src/util/js/common/validation/schema-validator.js';

// --- Configuration ---

const SCHEMA_DIR = path.join(PROJECT_ROOT, 'dist', 'spec', 'validation', KEYSTONE_VERSION, 'json-schema');
const EXAMPLES_DIR = path.join(PROJECT_ROOT, 'dist', 'spec', 'examples');

// --- Test Cases ---
const testCases = [
    'drill-dpp-v1.json',
    'drill-dpp-v1-private.json',
    'battery-dpp-v1.json',
    'battery-lmv-dpp-v1.json',
    'battery-industrial-dpp-v1.json',
    'sock-dpp-v2.json',
    'rail-dpp-v1.json',
    'construction-product-dpp-v1.json',
    'tyre-dpp-v1.json',
    'tyre-c3-dpp-v1.json',
];

describe('DPP JSON Schema Validation', () => {
    let schemaContext = {
        baseSchema: null,
        sectorSchemas: {},
        commonSchemas: []
    };

    beforeAll(async () => {
        // Load common schemas
        const loadSchema = async (filename) => {
            const schemaPath = path.join(SCHEMA_DIR, filename);
            return JSON.parse(await fs.promises.readFile(schemaPath, 'utf-8'));
        };

        // Load common schemas dynamically
        const sharedDir = path.join(SCHEMA_DIR, 'shared');
        const sharedFiles = await fs.promises.readdir(sharedDir);
        for (const file of sharedFiles) {
            if (file.endsWith('.schema.json')) {
                schemaContext.commonSchemas.push(await loadSchema(path.join('shared', file)));
            }
        }

        // Load the base schema
        schemaContext.baseSchema = await loadSchema('dpp.schema.json');

        // Load all sector schemas dynamically
        const sectorDir = path.join(SCHEMA_DIR, 'sector');
        
        const loadNestedSchemas = async (dirPath, prefix) => {
            const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.isDirectory()) {
                    await loadNestedSchemas(path.join(dirPath, entry.name), path.join(prefix, entry.name));
                } else if (entry.name.endsWith('.schema.json')) {
                    schemaContext.commonSchemas.push(await loadSchema(path.join(prefix, entry.name)));
                }
            }
        };

        const sectorFiles = await fs.promises.readdir(sectorDir, { withFileTypes: true });
        for (const entry of sectorFiles) {
            if (entry.isDirectory()) {
                await loadNestedSchemas(path.join(sectorDir, entry.name), path.join('sector', entry.name));
            } else if (entry.name.endsWith('.schema.json')) {
                schemaContext.sectorSchemas[entry.name] = await loadSchema(path.join('sector', entry.name));
            }
        }
    });

    test.each(testCases)('%s should be valid', async (exampleFile) => {
        // Load the example data
        const exampleFilePath = path.join(EXAMPLES_DIR, exampleFile);
        const exampleContent = await fs.promises.readFile(exampleFilePath, 'utf-8');
        const data = JSON.parse(exampleContent);

        // Validate using the shared library
        const result = validateDpp(data, schemaContext);

        // Provide detailed error logging if validation fails
        if (!result.valid) {
            console.log(`Validation errors for ${exampleFile}:`);
            console.log(JSON.stringify(result.errors, null, 2));
        }

        expect(result.valid).toBe(true);
    });

    const createBatteryTests = (exampleFile, specId) => {
        test(`${exampleFile} should activate and be INVALID if batteryCategory is missing`, async () => {
            const exampleFilePath = path.join(EXAMPLES_DIR, exampleFile);
            const data = JSON.parse(await fs.promises.readFile(exampleFilePath, 'utf-8'));

            delete data.batteryCategory;
            const result = validateDpp(data, schemaContext);
            expect(result.valid).toBe(false);
            expect(result.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        keyword: 'required',
                        params: { missingProperty: 'batteryCategory' },
                    }),
                ])
            );
        });

        test(`${exampleFile} should inactivate and be VALID if batteryCategory is missing but specId is removed`, async () => {
            const exampleFilePath = path.join(EXAMPLES_DIR, exampleFile);
            const data = JSON.parse(await fs.promises.readFile(exampleFilePath, 'utf-8'));

            delete data.batteryCategory;
            data.contentSpecificationIds = data.contentSpecificationIds.filter(id => id !== specId);
            
            const result = validateDpp(data, schemaContext);
            if (!result.valid) {
                console.log(result.errors);
            }
            expect(result.valid).toBe(true);
        });
    };

    createBatteryTests('battery-dpp-v1.json', getSectorSpecId('battery-ev'));
    createBatteryTests('battery-lmv-dpp-v1.json', getSectorSpecId('battery-lmv'));
    createBatteryTests('battery-industrial-dpp-v1.json', getSectorSpecId('battery-industrial'));

    describe('Tyre sector conditional schema, EPREL & Signature mixin assertions', () => {
        const tyreSpecId = getSectorSpecId('tyre');
        const loadExample = async (exampleFile) => {
            const exampleFilePath = path.join(EXAMPLES_DIR, exampleFile);
            return JSON.parse(await fs.promises.readFile(exampleFilePath, 'utf-8'));
        };

        test.each(['tyre-dpp-v1.json', 'tyre-c3-dpp-v1.json'])(
            '%s should activate and be INVALID if tyreClass is missing',
            async (exampleFile) => {
                const data = await loadExample(exampleFile);
                delete data.tyreClass;

                const result = validateDpp(data, schemaContext);
                expect(result.valid).toBe(false);
                expect(result.errors).toEqual(
                    expect.arrayContaining([
                        expect.objectContaining({
                            keyword: 'required',
                            params: { missingProperty: 'tyreClass' },
                        }),
                    ])
                );
            }
        );

        test.each(['tyre-dpp-v1.json', 'tyre-c3-dpp-v1.json'])(
            '%s should inactivate and be VALID if tyreClass is missing and tyre specId is removed',
            async (exampleFile) => {
                const data = await loadExample(exampleFile);
                delete data.tyreClass;
                data.contentSpecificationIds = data.contentSpecificationIds.filter(id => id !== tyreSpecId);

                const result = validateDpp(data, schemaContext);
                expect(result.valid).toBe(true);
            }
        );

        test('tyre-dpp-v1.json should allow omitting optional eprelRegistration but fail if eprelRegistration lacks registrationNumber', async () => {
            const withoutEprel = await loadExample('tyre-dpp-v1.json');
            delete withoutEprel.eprelRegistration;
            expect(validateDpp(withoutEprel, schemaContext).valid).toBe(true);

            const brokenEprel = await loadExample('tyre-dpp-v1.json');
            delete brokenEprel.eprelRegistration.registrationNumber;
            const res = validateDpp(brokenEprel, schemaContext);
            expect(res.valid).toBe(false);
            expect(res.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        keyword: 'required',
                        params: { missingProperty: 'registrationNumber' },
                    }),
                ])
            );
        });

        test('tyre.schema.json should reject invalid epd objects under mutually exclusive oneOf', async () => {
            const data = await loadExample('tyre-dpp-v1.json');
            data.epd = { url: 123 };
            expect(validateDpp(data, schemaContext).valid).toBe(false);
        });

        test('shared/signature.schema.json mixin on tyreLifecycleEvents should accept single or array proof and reject empty proof array', async () => {
            const data = await loadExample('tyre-dpp-v1.json');
            const singleProof = data.tyreLifecycleEvents[0].proof;
            data.tyreLifecycleEvents[0].proof = [singleProof, { ...singleProof, domain: 'example.com' }];
            expect(validateDpp(data, schemaContext).valid).toBe(true);

            data.tyreLifecycleEvents[0].proof = [];
            expect(validateDpp(data, schemaContext).valid).toBe(false);
        });

        test('shared/signature.schema.json should require cryptosuite when type is DataIntegrityProof and allow omitting it for other proof types', async () => {
            const missingSuite = await loadExample('tyre-dpp-v1.json');
            delete missingSuite.tyreLifecycleEvents[0].proof.cryptosuite;
            const failed = validateDpp(missingSuite, schemaContext);
            expect(failed.valid).toBe(false);
            expect(failed.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        keyword: 'required',
                        params: { missingProperty: 'cryptosuite' },
                    }),
                ])
            );

            const legacySuite = await loadExample('tyre-dpp-v1.json');
            legacySuite.tyreLifecycleEvents[0].proof.type = 'Ed25519Signature2020';
            delete legacySuite.tyreLifecycleEvents[0].proof.cryptosuite;
            expect(validateDpp(legacySuite, schemaContext).valid).toBe(true);
        });

        test('shared/signature.schema.json should reject invalid proofPurpose and missing required proofValue', async () => {
            const badPurpose = await loadExample('tyre-dpp-v1.json');
            badPurpose.tyreLifecycleEvents[0].proof.proofPurpose = 'notAValidPurpose';
            expect(validateDpp(badPurpose, schemaContext).valid).toBe(false);

            const missingProofValue = await loadExample('tyre-dpp-v1.json');
            delete missingProofValue.tyreLifecycleEvents[0].proof.proofValue;
            const res = validateDpp(missingProofValue, schemaContext);
            expect(res.valid).toBe(false);
            expect(res.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        keyword: 'required',
                        params: { missingProperty: 'proofValue' },
                    }),
                ])
            );
        });
    });
});
