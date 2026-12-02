import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse as jsoncParse } from 'jsonc-parser';
import yaml from 'js-yaml';

import { startTestServer } from '../../scripts/api-test-helper.mjs';
import { KEYSTONE_VERSION } from '../../../src/lib/keystone-version.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../../../');

async function loadJson(relPath) {
    const raw = await fs.readFile(path.join(PROJECT_ROOT, relPath), 'utf-8');
    return jsoncParse(raw.replace(/\{\{VERSION\}\}/g, KEYSTONE_VERSION));
}

describe('HTTP API - EC DPP Validation & Drift Detection (POST /validate/ec)', () => {
    let testServer;
    let baseUrl;

    beforeAll(async () => {
        testServer = await startTestServer();
        baseUrl = testServer.baseUrl;
    });

    afterAll(async () => {
        if (testServer) {
            await testServer.close();
        }
    });

    describe('GET /specifications/ec & Bundle Drift Detection', () => {
        it('should load all patched EC schemas, shapes, and contexts from ec-bundle/', async () => {
            const resp = await fetch(`${baseUrl}/specifications/ec?target=patched`);
            expect(resp.status).toBe(200);
            const body = await resp.json();
            expect(body.target).toBe('patched');
            expect(body.schemaCount).toBeGreaterThanOrEqual(18);
            expect(body.shapeCount).toBeGreaterThanOrEqual(18);
            expect(body.contextCount).toBeGreaterThanOrEqual(5);
            expect(body.recognizedSpecs.length).toBeGreaterThanOrEqual(17);
        });

        it('should load all raw EC schemas, shapes, and contexts from ec-bundle-raw/ without drift', async () => {
            const resp = await fetch(`${baseUrl}/specifications/ec?target=raw`);
            expect(resp.status).toBe(200);
            const body = await resp.json();
            expect(body.target).toBe('raw');
            expect(body.schemaCount).toBeGreaterThanOrEqual(18);
            expect(body.shapeCount).toBeGreaterThanOrEqual(18);
            expect(body.contextCount).toBeGreaterThanOrEqual(5);
            expect(body.recognizedSpecs.length).toBeGreaterThanOrEqual(17);
        });

        it('should reject invalid target parameter with 400', async () => {
            const resp = await fetch(`${baseUrl}/specifications/ec?target=unknown`);
            expect(resp.status).toBe(400);
            const body = await resp.json();
            expect(body.code).toBe('INVALID_TARGET');
        });

        it('GET /openapi.yml should return a valid, parseable OpenAPI 3.1 specification with hierarchical routes', async () => {
            const resp = await fetch(`${baseUrl}/openapi.yml`);
            expect(resp.status).toBe(200);
            expect(resp.headers.get('content-type')).toContain('application/yaml');
            const text = await resp.text();
            const parsed = yaml.load(text);
            expect(parsed.openapi).toBe('3.1.0');
            expect(parsed.paths['/validate/keystone']).toBeDefined();
            expect(parsed.paths['/validate/ec']).toBeDefined();
            expect(parsed.paths['/adapt/ec']).toBeDefined();
            expect(parsed.paths['/specifications/ec']).toBeDefined();
            expect(parsed.paths['/validate']).toBeUndefined();
            expect(parsed.paths['/adapt']).toBeUndefined();
            expect(parsed.paths['/specifications']).toBeUndefined();
        });
    });

    describe('POST /validate/ec (target: patched)', () => {
        let validPatchedEvb;

        beforeAll(async () => {
            // Use the patched EVB conformance fixture from ec-bundle
            const fixturePath = path.join(
                PROJECT_ROOT,
                'ec-bundle/semantics/product/batteries/subgroup/evb/1.0.0/tests/conforms/pub-batteries-evb.json'
            );
            validPatchedEvb = JSON.parse(await fs.readFile(fixturePath, 'utf-8'));
        });

        it('should pass strict validation (schema + shacl) for a valid patched EVB DPP', async () => {
            const resp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: validPatchedEvb,
                    options: { target: 'patched', mode: 'strict' }
                })
            });
            const body = await resp.json();
            if (resp.status !== 200) {
                console.error('Patched strict validation failed:', JSON.stringify(body, null, 2));
            }
            expect(resp.status).toBe(200);
            expect(body.valid).toBe(true);
            expect(body.target).toBe('patched');
            expect(body.mode).toBe('strict');
            expect(body.schemaExecuted).toBe(true);
            expect(body.shaclExecuted).toBe(true);
            expect(body.findings).toEqual([]);
        });

        it('should support schema-only mode without running SHACL', async () => {
            const resp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: validPatchedEvb,
                    options: { target: 'patched', mode: 'schema' }
                })
            });
            expect(resp.status).toBe(200);
            const body = await resp.json();
            expect(body.valid).toBe(true);
            expect(body.schemaExecuted).toBe(true);
            expect(body.shaclExecuted).toBe(false);
        });

        it('should support shacl-only mode without running JSON Schema', async () => {
            const resp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: validPatchedEvb,
                    options: { target: 'patched', mode: 'shacl' }
                })
            });
            expect(resp.status).toBe(200);
            const body = await resp.json();
            expect(body.valid).toBe(true);
            expect(body.schemaExecuted).toBe(false);
            expect(body.shaclExecuted).toBe(true);
        });

        it('should return 422 when a required patched field is missing', async () => {
            const broken = structuredClone(validPatchedEvb);
            delete broken.batteryWeight;

            const resp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: broken,
                    options: { target: 'patched', mode: 'strict' }
                })
            });
            expect(resp.status).toBe(422);
            const body = await resp.json();
            expect(body.valid).toBe(false);
            expect(body.findings.length).toBeGreaterThan(0);
            expect(body.findings.some((f) => f.stage === 'JSON_SCHEMA')).toBe(true);
            expect(body.findings.some((f) => f.stage === 'SHACL')).toBe(true);
        });

        it('should also accept raw DPP JSON body with query parameters', async () => {
            const resp = await fetch(`${baseUrl}/validate/ec?target=patched&mode=schema`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(validPatchedEvb)
            });
            expect(resp.status).toBe(200);
            const body = await resp.json();
            expect(body.valid).toBe(true);
        });

        it('should run SHACL on plain JSON (no @context or type) by inferring EC context with warnings', async () => {
            const plainPatched = structuredClone(validPatchedEvb);
            delete plainPatched['@context'];
            delete plainPatched.type;

            const resp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: plainPatched,
                    options: { target: 'patched', mode: 'strict' }
                })
            });
            const body = await resp.json();
            expect(resp.status).toBe(200);
            expect(body.valid).toBe(true);
            expect(body.schemaExecuted).toBe(true);
            expect(body.shaclExecuted).toBe(true);
            expect(body.findings).toEqual([]);
            expect(body.warnings.some((w) => w.includes('omitted "@context"') && w.includes('batteries-context.jsonld'))).toBe(true);
            expect(body.warnings.some((w) => w.includes('DigitalProductPassport'))).toBe(true);

            // Prove SHACL actually enforces constraints on the plain JSON (not a vacuous pass)
            const brokenPlain = structuredClone(plainPatched);
            delete brokenPlain.batteryWeight;
            const brokenResp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: brokenPlain,
                    options: { target: 'patched', mode: 'shacl' }
                })
            });
            const brokenBody = await brokenResp.json();
            expect(brokenResp.status).toBe(422);
            expect(brokenBody.valid).toBe(false);
            expect(brokenBody.shaclExecuted).toBe(true);
            expect(brokenBody.findings.some((f) => f.stage === 'SHACL' && f.message.includes('SEM-BAT-MSG-000'))).toBe(true);
        });

        it('should still flag SEM-CORE-TYPE-MISSING when explicit JSON-LD (@context present) omits type/@type on target: patched', async () => {
            const missingType = structuredClone(validPatchedEvb);
            delete missingType.type;
            delete missingType['@type'];

            const resp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: missingType,
                    options: { target: 'patched', mode: 'shacl' }
                })
            });
            const body = await resp.json();
            expect(resp.status).toBe(422);
            expect(body.valid).toBe(false);
            expect(body.findings.some((f) => f.code === 'SEM-CORE-TYPE-MISSING')).toBe(true);
        });
    });

    describe('POST /validate/ec (target: raw)', () => {
        let validRawEvb;
        let officialPlainRawEvb;

        beforeAll(async () => {
            // Adapt the Keystone EV battery example into raw EC format to test raw validation
            const keystoneEv = await loadJson('src/examples/battery-dpp-v1.json');
            const adaptResp = await fetch(`${baseUrl}/adapt/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: keystoneEv,
                    options: { target: 'raw' }
                })
            });
            const adaptBody = await adaptResp.json();
            validRawEvb = adaptBody.adaptedDpp;

            // Load the Commission's official plain-JSON EVB conformance fixture (no @context, no @type)
            const officialFixturePath = path.join(
                PROJECT_ROOT,
                'ec-bundle-raw/ec-semantics/product/batteries/subgroup/evb/1.0.0/tests/conforms/pub-batteries-evb.json'
            );
            officialPlainRawEvb = JSON.parse(await fs.readFile(officialFixturePath, 'utf-8'));
        });

        it('should validate a conforming raw EC EVB payload in schema mode', async () => {
            const resp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: validRawEvb,
                    options: { target: 'raw', mode: 'schema' }
                })
            });
            const body = await resp.json();
            if (resp.status !== 200) {
                console.error('Raw schema validation failed:', JSON.stringify(body, null, 2));
            }
            expect(resp.status).toBe(200);
            expect(body.valid).toBe(true);
            expect(body.target).toBe('raw');
            expect(body.schemaExecuted).toBe(true);
            expect(body.shaclExecuted).toBe(false);
        });

        it('should reject a patched-format payload when validated against target: raw', async () => {
            const fixturePath = path.join(
                PROJECT_ROOT,
                'ec-bundle/semantics/product/batteries/subgroup/evb/1.0.0/tests/conforms/pub-batteries-evb.json'
            );
            const patchedDoc = JSON.parse(await fs.readFile(fixturePath, 'utf-8'));

            const resp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: patchedDoc,
                    options: { target: 'raw', mode: 'schema' }
                })
            });
            expect(resp.status).toBe(422);
            const body = await resp.json();
            expect(body.valid).toBe(false);
            expect(body.findings.length).toBeGreaterThan(0);
        });

        it('should return warnings about raw context bugs when SHACL is executed on target: raw', async () => {
            const resp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: validRawEvb,
                    options: { target: 'raw', mode: 'strict' }
                })
            });
            const body = await resp.json();
            expect(body.shaclExecuted).toBe(true);
            expect(body.warnings.length).toBeGreaterThan(0);
        });

        it('should execute SHACL on plain-JSON EC conformance fixtures (no @context or @type) with inferred context/type warnings', async () => {
            expect(officialPlainRawEvb['@context']).toBeUndefined();
            expect(officialPlainRawEvb['@type']).toBeUndefined();

            // 1. Schema mode passes cleanly on the official plain-JSON EVB fixture
            const schemaResp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: officialPlainRawEvb,
                    options: { target: 'raw', mode: 'schema' }
                })
            });
            expect(schemaResp.status).toBe(200);
            expect((await schemaResp.json()).valid).toBe(true);

            // 2. Strict mode runs SHACL with inferred evb-context.jsonld and @type warnings (no MISSING_CONTEXT or unknown# predicates)
            const strictResp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: officialPlainRawEvb,
                    options: { target: 'raw', mode: 'strict' }
                })
            });
            const strictBody = await strictResp.json();
            expect(strictBody.schemaExecuted).toBe(true);
            expect(strictBody.shaclExecuted).toBe(true);
            expect(strictBody.findings.filter((f) => f.code === 'MISSING_CONTEXT')).toEqual([]);
            expect(strictBody.findings.filter((f) => f.code === 'SEM-COM-MSG-013')).toEqual([]);
            expect(strictBody.warnings.some((w) => w.includes('omitted "@context"') && w.includes('evb-context.jsonld'))).toBe(true);
            expect(strictBody.warnings.some((w) => w.includes('omitted "@type"') && w.includes('dpp:DigitalProductPassport'))).toBe(true);

            // 3. Prove SHACL catches real violations (missing batteryWeight + invalid lang tag) on plain JSON AND on @context-only JSON
            const brokenPlain = structuredClone(officialPlainRawEvb);
            delete brokenPlain.batteryWeight;
            brokenPlain.extinguishingAgent = { en: 'Water' };

            const brokenPlainResp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: brokenPlain,
                    options: { target: 'raw', mode: 'shacl' }
                })
            });
            const brokenPlainBody = await brokenPlainResp.json();
            expect(brokenPlainResp.status).toBe(422);
            expect(brokenPlainBody.valid).toBe(false);
            expect(brokenPlainBody.shaclExecuted).toBe(true);
            expect(brokenPlainBody.findings.some((f) => f.code === 'SEM-COM-MSG-012')).toBe(true);
            expect(brokenPlainBody.findings.some((f) => f.stage === 'SHACL' && f.path.includes('batteryWeight'))).toBe(true);

            // 4. Context-only raw payload (no @type) must STILL evaluate sh:targetClass shapes (not vacuously pass)
            const contextOnlyBroken = {
                '@context': 'https://repository.product-passport.ec.europa.eu/product/batteries/subgroup/evb/1.0.0/contexts/evb-context.jsonld',
                ...brokenPlain
            };
            const contextOnlyResp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: contextOnlyBroken,
                    options: { target: 'raw', mode: 'shacl' }
                })
            });
            const contextOnlyBody = await contextOnlyResp.json();
            expect(contextOnlyResp.status).toBe(422);
            expect(contextOnlyBody.shaclExecuted).toBe(true);
            expect(contextOnlyBody.warnings.some((w) => w.includes('omitted "@type"'))).toBe(true);
            expect(contextOnlyBody.findings.some((f) => f.stage === 'SHACL' && f.path.includes('batteryWeight'))).toBe(true);
        });

        it('should evaluate nested sh:and { value, unit } shapes cleanly on the official raw EC EVB fixture (no false positives, catches invalid value or unit)', async () => {
            // 1. Official raw EC EVB conformance fixture must produce zero SHACL findings on valid { value, unit } properties
            const validResp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: officialPlainRawEvb,
                    options: { target: 'raw', mode: 'strict' }
                })
            });
            const validBody = await validResp.json();
            expect(validBody.schemaExecuted).toBe(true);
            expect(validBody.shaclExecuted).toBe(true);
            expect(validBody.findings).toEqual([]);
            expect(validResp.status).toBe(200);
            expect(validBody.valid).toBe(true);

            // 2. Boolean batteryWeight.value (expands to xsd:boolean, not coerced by raw @type: xsd:double)
            //    and missing batteryWeight.value must both fail SHACL via dpp-shapes:value-shape inside sh:and
            const badValue = structuredClone(officialPlainRawEvb);
            badValue.batteryWeight.value = true;
            const badValueResp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: badValue,
                    options: { target: 'raw', mode: 'shacl' }
                })
            });
            const badValueBody = await badValueResp.json();
            expect(badValueResp.status).toBe(422);
            expect(badValueBody.valid).toBe(false);
            expect(
                badValueBody.findings.some(
                    (f) => f.stage === 'SHACL' && (f.path.includes('batteryWeight') || f.message.includes('SEM-BAT-MSG-021'))
                )
            ).toBe(true);

            // Non-numeric string batteryWeight.value is caught in strict mode by JSON Schema
            // (raw EC's `@type: xsd:double` context coerces `"not-a-number"` into `"NaN"^^xsd:double` during JSON-LD expansion)
            const strValue = structuredClone(officialPlainRawEvb);
            strValue.batteryWeight.value = 'not-a-number';
            const strValueResp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: strValue,
                    options: { target: 'raw', mode: 'strict' }
                })
            });
            expect(strValueResp.status).toBe(422);
            expect((await strValueResp.json()).valid).toBe(false);

            // 3. Wrong batteryWeight.unit (volt instead of kilogram/gram) must fail SHACL
            const badUnit = structuredClone(officialPlainRawEvb);
            badUnit.batteryWeight.unit = 'https://repository.product-passport.ec.europa.eu/core/vocabs/measurement-unit#volt';
            const badUnitResp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: badUnit,
                    options: { target: 'raw', mode: 'shacl' }
                })
            });
            const badUnitBody = await badUnitResp.json();
            expect(badUnitResp.status).toBe(422);
            expect(badUnitBody.valid).toBe(false);
            expect(
                badUnitBody.findings.some(
                    (f) => f.stage === 'SHACL' && (f.path.includes('batteryWeight') || f.message.includes('SEM-BAT-MSG-021'))
                )
            ).toBe(true);
        });
    });

    describe('Error Handling & Removed Flat Routes', () => {
        it('should return 405 on GET /validate/ec', async () => {
            const resp = await fetch(`${baseUrl}/validate/ec`);
            expect(resp.status).toBe(405);
        });

        it('should return 400 on invalid mode', async () => {
            const resp = await fetch(`${baseUrl}/validate/ec`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dpp: { a: 1 }, options: { mode: 'invalid' } })
            });
            expect(resp.status).toBe(400);
            const body = await resp.json();
            expect(body.code).toBe('INVALID_MODE');
        });

        it('should return 404 Not Found for removed flat legacy routes (/validate, /adapt, /specifications)', async () => {
            for (const route of ['/validate', '/v1/validate', '/adapt', '/v1/adapt']) {
                const resp = await fetch(`${baseUrl}${route}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ dpp: { a: 1 } })
                });
                expect(resp.status).toBe(404);
                expect((await resp.json()).code).toBe('NOT_FOUND');
            }
            for (const route of ['/specifications', '/v1/specifications']) {
                const resp = await fetch(`${baseUrl}${route}`);
                expect(resp.status).toBe(404);
                expect((await resp.json()).code).toBe('NOT_FOUND');
            }
        });
    });
});
