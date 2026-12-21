import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse as jsoncParse } from 'jsonc-parser';

import { startTestServer } from '../../scripts/api-test-helper.mjs';
import { KEYSTONE_VERSION } from '../../../src/lib/keystone-version.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../../../');

async function loadKeystoneExample(filename) {
    const raw = await fs.readFile(path.join(PROJECT_ROOT, 'src/examples', filename), 'utf-8');
    return jsoncParse(raw.replace(/\{\{VERSION\}\}/g, KEYSTONE_VERSION));
}

describe('HTTP API - Keystone DPP Validation (POST /validate/keystone)', () => {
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

    const sectorExamples = [
        { sector: 'battery', file: 'battery-dpp-v1.json' },
        { sector: 'electronics', file: 'drill-dpp-v1.json' },
        {
            sector: 'construction',
            file: 'construction-product-dpp-v1.json',
            patch: (dpp) => {
                // construction-product-dpp-v1.json uses fictional country names ("Nowhereland"/"Stateland")
                dpp.manufacturer.address.addressCountry = 'CH';
                dpp.notifiedBody.address.addressCountry = 'AT';
            }
        },
        { sector: 'tyre (C1)', file: 'tyre-dpp-v1.json' },
        { sector: 'tyre (C3)', file: 'tyre-c3-dpp-v1.json' }
    ];

    test.each(sectorExamples)(
        'validates a conforming Keystone $sector DPP ($file) via wrapped { dpp } body',
        async ({ file, patch }) => {
            const dpp = await loadKeystoneExample(file);
            if (patch) patch(dpp);

            const resp = await fetch(`${baseUrl}/validate/keystone`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dpp })
            });

            const body = await resp.json();
            expect(resp.status).toBe(200);
            expect(body.valid).toBe(true);
            expect(body.version).toBe(KEYSTONE_VERSION);
            expect(body.errors).toEqual([]);
        }
    );

    it('accepts a raw Keystone DPP JSON body directly (ideal for curl --data-binary)', async () => {
        const dpp = await loadKeystoneExample('drill-dpp-v1.json');

        const resp = await fetch(`${baseUrl}/validate/keystone?version=${KEYSTONE_VERSION}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(dpp)
        });

        expect(resp.status).toBe(200);
        const body = await resp.json();
        expect(body.valid).toBe(true);
        expect(body.version).toBe(KEYSTONE_VERSION);
        expect(body.errors).toEqual([]);
    });

    it('supports version-pinned POST /v3/validate/keystone', async () => {
        const dpp = await loadKeystoneExample('battery-dpp-v1.json');

        const resp = await fetch(`${baseUrl}/v3/validate/keystone`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dpp })
        });

        expect(resp.status).toBe(200);
        const body = await resp.json();
        expect(body.valid).toBe(true);
        expect(body.version).toBe('v3');
        expect(body.errors).toEqual([]);
    });

    it('returns 422 with structured errors when a mandatory Keystone field is missing', async () => {
        const invalidDpp = await loadKeystoneExample('drill-dpp-v1.json');
        delete invalidDpp.digitalProductPassportId;

        const resp = await fetch(`${baseUrl}/validate/keystone`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dpp: invalidDpp })
        });

        expect(resp.status).toBe(422);
        const body = await resp.json();
        expect(body.valid).toBe(false);
        expect(body.version).toBe(KEYSTONE_VERSION);
        expect(Array.isArray(body.errors)).toBe(true);
        expect(body.errors.length).toBeGreaterThan(0);
    });

    it('returns 422 with structured errors for an invalid Tyre DPP', async () => {
        const invalidTyre = await loadKeystoneExample('tyre-dpp-v1.json');
        delete invalidTyre.tyreTypeIdentifier;
        invalidTyre.tyreFuelEfficiencyClass = 'Z';

        const resp = await fetch(`${baseUrl}/validate/keystone`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dpp: invalidTyre })
        });

        expect(resp.status).toBe(422);
        const body = await resp.json();
        expect(body.valid).toBe(false);
        expect(body.version).toBe(KEYSTONE_VERSION);
        expect(Array.isArray(body.errors)).toBe(true);
        expect(body.errors.length).toBeGreaterThan(0);

        const hasMissingTypeId = body.errors.some(err =>
            (err.params && err.params.missingProperty === 'tyreTypeIdentifier') ||
            (err.message && err.message.includes('tyreTypeIdentifier'))
        );
        const hasInvalidFuelClass = body.errors.some(err =>
            (err.instancePath && err.instancePath.includes('tyreFuelEfficiencyClass')) ||
            (err.message && err.message.includes('tyreFuelEfficiencyClass'))
        );
        expect(hasMissingTypeId).toBe(true);
        expect(hasInvalidFuelClass).toBe(true);
    });

    describe('Error Handling', () => {
        it('returns 405 Method Not Allowed on GET /validate/keystone', async () => {
            const resp = await fetch(`${baseUrl}/validate/keystone`);
            expect(resp.status).toBe(405);
            expect(resp.headers.get('allow')).toContain('POST');
        });

        it('returns 400 INVALID_REQUEST on empty body or null dpp envelope', async () => {
            const emptyResp = await fetch(`${baseUrl}/validate/keystone`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({})
            });
            expect(emptyResp.status).toBe(400);
            expect((await emptyResp.json()).code).toBe('INVALID_REQUEST');

            const nullDppResp = await fetch(`${baseUrl}/validate/keystone`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dpp: null })
            });
            expect(nullDppResp.status).toBe(400);
            expect((await nullDppResp.json()).code).toBe('INVALID_REQUEST');
        });

        it('returns 400 INVALID_VERSION for unsupported or unbundled Keystone versions (v1, v2, v99) in URL or query', async () => {
            const dpp = await loadKeystoneExample('battery-dpp-v1.json');

            for (const ver of ['v1', 'v2', 'v99']) {
                const badUrlResp = await fetch(`${baseUrl}/${ver}/validate/keystone`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ dpp })
                });
                expect(badUrlResp.status).toBe(400);
                expect((await badUrlResp.json()).code).toBe('INVALID_VERSION');

                const badQueryResp = await fetch(`${baseUrl}/validate/keystone?version=${ver}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ dpp })
                });
                expect(badQueryResp.status).toBe(400);
                expect((await badQueryResp.json()).code).toBe('INVALID_VERSION');
            }
        });
    });
});
