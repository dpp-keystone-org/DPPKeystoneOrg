import { promises as fs } from 'fs';
import path from 'path';
import { generateSpecDocs } from '../../scripts/generate-spec-docs.mjs';
import { KEYSTONE_VERSION } from '../../src/lib/keystone-version.js';
import { setupTestEnvironment } from '../scripts/test-helpers.mjs';

describe('Context documentation page link generation', () => {

    let TEMP_DIR;
    let TEMP_DIST_SPEC_DIR;
    let FIXTURES_DIR;
    let content;

    beforeAll(async () => {
        const { tempDir, distSpecDir, fixturesDir } = await setupTestEnvironment('context-docs-links-dist');
        TEMP_DIR = tempDir;
        TEMP_DIST_SPEC_DIR = distSpecDir;
        FIXTURES_DIR = fixturesDir;
        
        await generateSpecDocs({ srcDir: FIXTURES_DIR, distDir: TEMP_DIST_SPEC_DIR });
        
        const indexPath = path.join(TEMP_DIST_SPEC_DIR, 'contexts', KEYSTONE_VERSION, 'mock-core.context', 'index.html');
        content = await fs.readFile(indexPath, 'utf-8');
    });

    afterAll(async () => {
        await fs.rm(TEMP_DIR, { recursive: true, force: true });
    });

    it('should link a Class term to its canonical term page', async () => {
        const expectedLink = `../../../${KEYSTONE_VERSION}/terms/MockProduct.html`;
        expect(content).toContain('<td><code>mockProduct</code></td>');
        expect(content).toContain(`<td><a href="${expectedLink}">dppk:MockProduct</a></td>`);
        expect(content).toContain('Mock Product');
    });

    it('should link a Property term to its own canonical term page', async () => {
        const expectedLink = `../../../${KEYSTONE_VERSION}/terms/mockProperty.html`;
        expect(content).toContain('<td><code>mockProp</code></td>');
        expect(content).toContain(`<td><a href="${expectedLink}">dppk:mockProperty</a></td>`);
        expect(content).toContain('Mock Property');
    });
});
