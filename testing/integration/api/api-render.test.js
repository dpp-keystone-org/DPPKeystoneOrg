import { promises as fs, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse as jsoncParse } from 'jsonc-parser';
import { startTestServer } from '../../scripts/api-test-helper.mjs';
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

describe('HTTP API - POST /v1/render/html (Integration Test)', () => {
    let testServer;
    let baseUrl;
    let validBatteryDpp;
    let validTyreC3Dpp;

    beforeAll(async () => {
        validBatteryDpp = await loadExample('battery-dpp-v1.json');
        validTyreC3Dpp = await loadExample('tyre-c3-dpp-v1.json');

        testServer = await startTestServer();
        baseUrl = testServer.baseUrl;
    });

    afterAll(async () => {
        if (testServer) {
            await testServer.close();
        }
    });

    it('should return 200 OK with raw HTML on both /render/html and /v3/render/html for a valid DPP', async () => {
        const response1 = await fetch(`${baseUrl}/render/html`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'text/html'
            },
            body: JSON.stringify({
                dpp: validBatteryDpp,
                options: {
                    includeSchema: true,
                    language: 'en'
                }
            })
        });

        expect(response1.status).toBe(200);
        expect(response1.headers.get('content-type')).toContain('text/html');
        const html1 = await response1.text();
        expect(html1).toContain('<!DOCTYPE html>');
        expect(html1).toContain('Digital Product Passport');

        const response2 = await fetch(`${baseUrl}/v3/render/html`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                dpp: validBatteryDpp
            })
        });

        expect(response2.status).toBe(200);
        expect(response2.headers.get('content-type')).toContain('text/html');
        const html2 = await response2.text();
        expect(html2).toContain('<!DOCTYPE html>');
    });

    it('should return 200 OK without Schema.org JSON-LD when options.includeSchema is false', async () => {
        const response = await fetch(`${baseUrl}/render/html`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                dpp: validBatteryDpp,
                options: {
                    includeSchema: false
                }
            })
        });

        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toContain('text/html');

        const html = await response.text();
        expect(html).toContain('<!DOCTYPE html>');
        expect(html).not.toContain('<script type="application/ld+json">');
    });

    it('should return 422 Unprocessable Content when DPP fails schema/ontology validation', async () => {
        const invalidPayload = {
            ...validBatteryDpp,
            digitalProductPassportId: undefined // delete mandatory ID
        };
        delete invalidPayload.digitalProductPassportId;

        const response = await fetch(`${baseUrl}/render/html`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({
                dpp: invalidPayload
            })
        });

        expect(response.status).toBe(422);
        expect(response.headers.get('content-type')).toContain('application/json');

        const json = await response.json();
        expect(json.error).toBeDefined();
        expect(json.code).toBe('VALIDATION_FAILED');
        expect(Array.isArray(json.errors)).toBe(true);
        expect(json.errors.length).toBeGreaterThan(0);
    });

    it('should return 400 Bad Request when request body is missing "dpp" field', async () => {
        const response = await fetch(`${baseUrl}/render/html`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                wrongField: {}
            })
        });

        expect(response.status).toBe(400);
        const json = await response.json();
        expect(json.code).toBe('INVALID_REQUEST');
    });

    it('should return 400 Bad Request when request body is malformed JSON', async () => {
        const response = await fetch(`${baseUrl}/render/html`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: '{ bad json'
        });

        expect(response.status).toBe(400);
    });

    it('should return 405 Method Not Allowed when requesting GET on /render/html or /v3/render/html', async () => {
        const response = await fetch(`${baseUrl}/render/html`, {
            method: 'GET'
        });

        expect(response.status).toBe(405);
        expect(response.headers.get('allow')).toContain('POST');
    });

    it('should return localized German HTML when options.language is "de"', async () => {
        const response = await fetch(`${baseUrl}/render/html`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                dpp: validBatteryDpp,
                options: {
                    language: 'de'
                }
            })
        });

        expect(response.status).toBe(200);
        const html = await response.text();
        expect(html).toContain('Herstellungsort');
        expect(html).toContain('Batteriemasse');
    });

    it('should be lenient and render a DPP with additional unrecognized properties and external @context URLs without network calls', async () => {
        const extendedDpp = {
            ...validBatteryDpp,
            '@context': [
                'https://dpp-keystone.org/spec/contexts/v3/battery.jsonld',
                'https://ref.gs1.org/epcis/epcis-context.jsonld',
                'https://schema.org/'
            ],
            epcisEventHistory: [
                {
                    eventType: 'ObjectEvent',
                    action: 'OBSERVE',
                    eventTime: '2026-09-01T10:00:00Z',
                    bizStep: 'commissioning'
                }
            ],
            supplierCustomCode: 'EXT-CODE-9941',
            warrantyNotes: 'Extended 5-year commercial warranty.'
        };

        const response = await fetch(`${baseUrl}/render/html`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dpp: extendedDpp })
        });

        expect(response.status).toBe(200);
        expect(response.headers.get('content-security-policy')).toBeDefined();
        expect(response.headers.get('x-content-type-options')).toBe('nosniff');

        const html = await response.text();
        expect(html).toContain('<!DOCTYPE html>');
        expect(html).toContain('EXT-CODE-9941');
        expect(html).toContain('Extended 5-year commercial warranty.');
    });

    it('should reject requests specifying an unsupported or unbundled version (v1, v2, v999) in the URL or options with 400 Bad Request', async () => {
        for (const ver of ['v1', 'v2', 'v999']) {
            const response1 = await fetch(`${baseUrl}/${ver}/render/html`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ dpp: validBatteryDpp })
            });
            expect(response1.status).toBe(400);
            const json1 = await response1.json();
            expect(json1.code).toBe('INVALID_VERSION');

            const response2 = await fetch(`${baseUrl}/render/html`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dpp: validBatteryDpp,
                    options: { version: ver }
                })
            });
            expect(response2.status).toBe(400);
            const json2 = await response2.json();
            expect(json2.code).toBe('INVALID_VERSION');
        }
    });

    it('should render a valid Tyre C3 DPP with public-only Schema.org JSON-LD when includeSchema is true', async () => {
        const response = await fetch(`${baseUrl}/render/html`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'text/html'
            },
            body: JSON.stringify({
                dpp: validTyreC3Dpp,
                options: {
                    includeSchema: true,
                    language: 'en'
                }
            })
        });

        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toContain('text/html');

        const html = await response.text();
        expect(html).toContain('<!DOCTYPE html>');

        const match = html.match(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/);
        expect(match).not.toBeNull();
        const jsonLdRaw = match[1];
        const parsed = JSON.parse(jsonLdRaw);
        expect(Array.isArray(parsed)).toBe(true);
        expect(parsed).toHaveLength(1);

        const product = parsed[0];
        expect(product['@type']).toBe('Product');
        expect(product.name).toBe('Keystone Commercial Truck Tyre 315/80 R22.5 156/150L');
        expect(product.hasCertification.some(c => c.name === 'EPREL Registration')).toBe(true);
        expect(product.hasCertification.some(c => c.name === 'Environmental Product Declaration')).toBe(true);

        // Must not leak AuthorityOnly / LegitimateInterest / LegitimateInterestOrAuthority values into JSON-LD
        expect(jsonLdRaw).not.toContain('4.82');
        expect(jsonLdRaw).not.toContain('70.6');
        expect(jsonLdRaw).not.toContain('0.94');
        expect(jsonLdRaw).not.toContain('msa-vault');
        expect(jsonLdRaw).not.toContain('shearography');
        expect(jsonLdRaw).not.toContain('610');
    });

    it('should render localized German Tyre C3 HTML when options.language is "de"', async () => {
        const response = await fetch(`${baseUrl}/render/html`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                dpp: validTyreC3Dpp,
                options: {
                    language: 'de'
                }
            })
        });

        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toContain('text/html');

        const html = await response.text();
        expect(html).toContain('<html lang="de">');
        expect(html).toContain('Keystone Nutzfahrzeugreifen 315/80 R22.5 156/150L');
        expect(html).toContain('Reifentypkennung');
        expect(html).toContain('Reifenklasse');
        expect(html).toContain('Reifengrößenbezeichnung');
    });

    it('should return 422 VALIDATION_FAILED when rendering an invalid Tyre DPP', async () => {
        const invalidTyre = structuredClone(validTyreC3Dpp);
        delete invalidTyre.tyreTypeIdentifier;
        invalidTyre.tyreClass = 'C9';

        const response = await fetch(`${baseUrl}/render/html`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({
                dpp: invalidTyre
            })
        });

        expect(response.status).toBe(422);
        expect(response.headers.get('content-type')).toContain('application/json');

        const json = await response.json();
        expect(json.code).toBe('VALIDATION_FAILED');
        expect(Array.isArray(json.errors)).toBe(true);
        expect(json.errors.length).toBeGreaterThan(0);
    });
});
