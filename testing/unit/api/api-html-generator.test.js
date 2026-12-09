import { promises as fs, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse as jsoncParse } from 'jsonc-parser';
import { generateDppHtml } from '../../../api/src/lib/html-generator-server.js';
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

function extractEmbeddedJsonLd(html) {
    const match = html.match(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/);
    expect(match).not.toBeNull();
    return {
        raw: match[1],
        parsed: JSON.parse(match[1])
    };
}

describe('Server-Side DPP HTML Generator (Unit Test)', () => {
    let validBatteryDpp;
    let validTyreC1Dpp;
    let validTyreC3Dpp;

    beforeAll(async () => {
        validBatteryDpp = await loadExample('battery-dpp-v1.json');
        validTyreC1Dpp = await loadExample('tyre-dpp-v1.json');
        validTyreC3Dpp = await loadExample('tyre-c3-dpp-v1.json');
    });

    it('should generate a full, standalone HTML document without browser window.fetch', async () => {
        const html = await generateDppHtml(validBatteryDpp, { includeSchema: false });
        
        expect(typeof html).toBe('string');
        expect(html).toContain('<!DOCTYPE html>');
        expect(html).toContain('<html lang="en">');
        expect(html).toContain('Digital Product Passport');
        expect(html).toContain(validBatteryDpp.digitalProductPassportId || 'urn:');
        expect(html).toContain('class="dpp-hero"');
        expect(html).toContain('class="dpp-metadata"');
    });

    it('should embed Schema.org JSON-LD when includeSchema is true', async () => {
        const html = await generateDppHtml(validBatteryDpp, { includeSchema: true });
        
        expect(html).toContain('<script type="application/ld+json">');
        expect(html).toMatch(/"@context":\s*"https?:\/\/schema\.org"/);
        expect(html).toContain('"@type": "Product"');
    });

    it('should not embed Schema.org JSON-LD when includeSchema is false', async () => {
        const html = await generateDppHtml(validBatteryDpp, { includeSchema: false });
        
        expect(html).not.toContain('<script type="application/ld+json">');
    });

    it('should ignore customCssUrl on the server-side HTML generator to prevent external stylesheet injection', async () => {
        const customCssUrl = 'https://example.com/custom-branding.css';
        const html = await generateDppHtml(validBatteryDpp, { customCssUrl });

        expect(html).not.toContain('<link rel="stylesheet"');
        expect(html).not.toContain(customCssUrl);
    });

    it('should localize metadata and labels when a supported language code is requested', async () => {
        const htmlGerman = await generateDppHtml(validBatteryDpp, { language: 'de' });
        
        expect(typeof htmlGerman).toBe('string');
        expect(htmlGerman).toContain('<!DOCTYPE html>');
        // Verify German localized labels resolved from ontology
        expect(htmlGerman).toContain('Herstellungsort');
        expect(htmlGerman).toContain('Batteriemasse');
        expect(htmlGerman).toContain('Batteriestatus');
    });

    it('should throw an error when passed an empty or null DPP payload', async () => {
        await expect(generateDppHtml(null)).rejects.toThrow('DPP JSON is required');
    });

    it('should render Tyre C1 and C3 DPPs with valid public-only Schema.org JSON-LD when includeSchema is true', async () => {
        const htmlC1 = await generateDppHtml(validTyreC1Dpp, { includeSchema: true });
        expect(htmlC1).toContain('<!DOCTYPE html>');
        expect(htmlC1).toContain('<script type="application/ld+json">');

        const { raw: rawC1, parsed: parsedC1 } = extractEmbeddedJsonLd(htmlC1);
        expect(Array.isArray(parsedC1)).toBe(true);
        expect(parsedC1).toHaveLength(1);
        const productC1 = parsedC1[0];
        expect(productC1['@type']).toBe('Product');
        expect(productC1.name).toBe('Keystone AllSeason Passenger Tyre 205/55 R17 95V XL');
        expect(productC1.hasCertification.some(c => c.name === 'EPREL Registration')).toBe(true);
        expect(productC1.subjectOf.some(d => d.url === 'https://example.com/keystone-tyres/docs/epd-ks-c1-2055517.pdf')).toBe(true);
        // Ensure restricted (LegitimateInterest / LegitimateInterestOrAuthority) fields are excluded from C1 JSON-LD
        expect(rawC1).not.toContain('0.88');
        expect(rawC1).not.toContain('24.5');
        expect(rawC1).not.toContain('Polyester');
        expect(rawC1).not.toContain('sealant-removal-guide');
        expect(rawC1).not.toContain('eddsa-rdfc-2022');

        const htmlC3 = await generateDppHtml(validTyreC3Dpp, { includeSchema: true });
        expect(htmlC3).toContain('<!DOCTYPE html>');
        expect(htmlC3).toContain('<script type="application/ld+json">');

        const { raw: rawC3, parsed: parsedC3 } = extractEmbeddedJsonLd(htmlC3);
        expect(Array.isArray(parsedC3)).toBe(true);
        expect(parsedC3).toHaveLength(1);
        const productC3 = parsedC3[0];
        expect(productC3['@type']).toBe('Product');
        expect(productC3.name).toBe('Keystone Commercial Truck Tyre 315/80 R22.5 156/150L');
        expect(productC3.hasCertification.some(c => c.name === 'EPREL Registration')).toBe(true);
        expect(productC3.hasCertification.some(c => c.name === 'Environmental Product Declaration')).toBe(true);
        // Ensure AuthorityOnly / LegitimateInterest / LegitimateInterestOrAuthority fields are excluded from C3 JSON-LD
        expect(rawC3).not.toContain('4.82');
        expect(rawC3).not.toContain('70.6');
        expect(rawC3).not.toContain('0.94');
        expect(rawC3).not.toContain('msa-vault');
        expect(rawC3).not.toContain('shearography');
        expect(rawC3).not.toContain('610');
    });

    it('should render localized German Tyre ontology labels when language is "de"', async () => {
        const htmlGerman = await generateDppHtml(validTyreC3Dpp, { language: 'de' });

        expect(typeof htmlGerman).toBe('string');
        expect(htmlGerman).toContain('<!DOCTYPE html>');
        expect(htmlGerman).toContain('<html lang="de">');
        expect(htmlGerman).toContain('Keystone Nutzfahrzeugreifen 315/80 R22.5 156/150L');
        // Exact German rdfs:label entries from src/ontology/v3/sectors/Tyre.jsonld
        expect(htmlGerman).toContain('Reifentypkennung');
        expect(htmlGerman).toContain('Reifenklasse');
        expect(htmlGerman).toContain('Reifengrößenbezeichnung');
    });
});
