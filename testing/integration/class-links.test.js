import {
    generateSpecDocs,
} from '../../scripts/generate-spec-docs.mjs';
import { join } from 'path';
import { promises as fs } from 'fs';
import { setupTestEnvironment } from '../scripts/test-helpers.mjs';
import { KEYSTONE_VERSION } from '../../src/lib/keystone-version.js';

describe('class-links', () => {

    let FIXTURES_DIR;
    let TEMP_DIR;
    let TEMP_DIST_DIR;

    beforeAll(async () => {
        const { fixturesDir, tempDir, distSpecDir } = await setupTestEnvironment('class-links-output');
        FIXTURES_DIR = fixturesDir;
        TEMP_DIR = tempDir;
        TEMP_DIST_DIR = distSpecDir;
    });

    afterAll(async () => {
        await fs.rm(TEMP_DIR, { recursive: true, force: true });
    });

    it('should generate class links without dppk_ prefix', async () => {
        // Run the script with our test directories
        await generateSpecDocs({
            srcDir: FIXTURES_DIR,
            distDir: TEMP_DIST_DIR
        });

        const moduleDirPath = join(TEMP_DIST_DIR, 'ontology', KEYSTONE_VERSION, 'core', 'mock-core');
        
        // Check that the module's own index was created and links to canonical term pages without dppk_ prefix
        const moduleIndex = join(moduleDirPath, 'index.html');
        await expect(fs.access(moduleIndex)).resolves.not.toThrow();
        const moduleIndexHtml = await fs.readFile(moduleIndex, 'utf-8');
        expect(moduleIndexHtml).toContain('data-page-kind="module-overview"');
        expect(moduleIndexHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/MockProduct.html"`);
        expect(moduleIndexHtml).not.toContain('dppk_MockProduct');
        
        // Verify legacy duplicate per-module class HTML file is no longer generated
        const classFilePath = join(moduleDirPath, 'MockProduct.html');
        await expect(fs.access(classFilePath)).rejects.toThrow();

        // Verify canonical term page exists without dppk_ prefix
        const canonicalTermPath = join(TEMP_DIST_DIR, KEYSTONE_VERSION, 'terms', 'MockProduct.html');
        await expect(fs.access(canonicalTermPath)).resolves.not.toThrow();

        // Check if global vocabulary index was created and links to canonical term pages without dppk_ prefix
        const globalIndexDocPath = join(TEMP_DIST_DIR, 'ontology', KEYSTONE_VERSION, 'index.html');
        await expect(fs.access(globalIndexDocPath)).resolves.not.toThrow();
        const globalIndexHtml = await fs.readFile(globalIndexDocPath, 'utf-8');
        expect(globalIndexHtml).toContain('data-page-kind="global-vocabulary-index"');
        // The link in the global index should point to canonical terms/ without the dppk_ prefix
        expect(globalIndexHtml).toContain(`href="../../${KEYSTONE_VERSION}/terms/MockProduct.html"`);
        expect(globalIndexHtml).not.toContain('dppk_MockProduct');
    });
});
