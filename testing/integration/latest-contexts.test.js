import { promises as fs } from 'fs';
import path from 'path';
import { KEYSTONE_VERSION } from '../../src/lib/keystone-version.js';

const DIST_DIR = path.resolve(process.cwd(), '..', 'dist');

describe('Latest Contexts Generation', () => {
    const versionedContextsPath = path.join(DIST_DIR, 'spec', 'contexts', KEYSTONE_VERSION);
    const latestContextsPath = path.join(DIST_DIR, 'spec', 'contexts');

    test('should create shadow copies of context files in the top-level contexts directory', async () => {
        const versionedFiles = await fs.readdir(versionedContextsPath);
        const latestFiles = await fs.readdir(latestContextsPath);

        // Filter to only compare the actual context files, ignoring generated HTML docs/folders.
        const versionedJsonLdFiles = versionedFiles.filter(f => f.endsWith('.jsonld'));
        const latestJsonLdFiles = latestFiles.filter(f => f.endsWith('.jsonld'));

        expect(latestJsonLdFiles.length).toBeGreaterThan(0);
        expect(latestJsonLdFiles).toEqual(expect.arrayContaining(versionedJsonLdFiles));
        expect(versionedJsonLdFiles).toEqual(expect.arrayContaining(latestJsonLdFiles));
    });

    test('should generate an index.html for the latest contexts directory', async () => {
        const indexPath = path.join(latestContextsPath, 'index.html');
        let stats;
        try {
            stats = await fs.stat(indexPath);
        } catch (e) {
            stats = null;
        }

        expect(stats).not.toBeNull();
        expect(stats.isFile()).toBe(true);
        
        const content = await fs.readFile(indexPath, 'utf-8');
        expect(content).toContain('data-page-kind="latest-contexts-index"');
        expect(content).toContain('Latest JSON-LD Context Files');
        expect(content).toContain('href="./dpp-core.context.jsonld"');
    });

    test('main index.html should link to the Context Index which links to latest contexts', async () => {
        const mainIndexPath = path.join(DIST_DIR, 'index.html');
        const content = await fs.readFile(mainIndexPath, 'utf-8');

        // Verify Contexts hub heading and single clean link to Context Index (no redundant latest link)
        expect(content).toMatch(/<h[1-6][^>]*data-i18n-key="contexts-implementation-vocabularies"[^>]*>Contexts \(Implementation Vocabularies\)<\/h[1-6]>/);
        expect(content).toContain(`href="spec/contexts/${KEYSTONE_VERSION}/index.html"`);
        expect(content).toMatch(new RegExp(`<span[^>]*data-i18n-key="spec-context-index"[^>]*>Context Index</span>\\s*\\(${KEYSTONE_VERSION}\\)`));
        expect(content).not.toContain('href="spec/contexts/index.html"');

        // Verify legacy raw list dump placeholder is gone
        expect(content).not.toContain('<!-- LATEST_CONTEXTS_LIST_START -->');
        expect(content).not.toContain('spec/contexts/dpp-core.context.jsonld');

        // Verify the Context Index itself links cleanly to the Latest Contexts directory index
        const versionedIndexContent = await fs.readFile(path.join(versionedContextsPath, 'index.html'), 'utf-8');
        expect(versionedIndexContent).toContain('href="../index.html"');
    });
});
