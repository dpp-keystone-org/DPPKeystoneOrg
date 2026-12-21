import { execSync } from 'child_process';
import { promises as fs } from 'fs';
import path from 'path';
import { KEYSTONE_VERSION } from '../../src/lib/keystone-version.js';

const PROJECT_ROOT = path.resolve(process.cwd(), '..'); // We are in the testing directory
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const INDEX_HTML_PATH = path.join(DIST_DIR, 'index.html');

describe('index.html generation', () => {
  it('should generate a streamlined hub-based index.html without raw file list dumps', async () => {
    const indexContent = await fs.readFile(INDEX_HTML_PATH, 'utf-8');

    // Verify regulatory banner metadata and strings remain intact
    expect(indexContent).toContain('<meta name="description" content="Centralized, harmonized JSON-LD vocabulary, validation schemas, and open-source toolkit for EU Digital Product Passports (DPP), updated in line with upcoming regulations.">');
    expect(indexContent).toContain('<meta property="og:description" content="Centralized, harmonized JSON-LD vocabulary, validation schemas, and open-source toolkit for EU Digital Product Passports (DPP), updated in line with upcoming regulations.">');
    expect(indexContent).toMatch(/<h2[^>]*data-i18n-key="evolving-standard-updated-in"[^>]*>Evolving Standard – Updated in Line with Upcoming Regulations<\/h2>/);
    expect(indexContent).toMatch(/<p[^>]*data-i18n-key="the-dpp-standardization-process-is"[^>]*>The EU Digital Product Passport \(DPP\) standardization process is ongoing\. This project will be updated in line with upcoming regulations and delegated acts\.<\/p>/);
    expect(indexContent).toMatch(/<h[2-6][^>]*data-i18n-key="reference-examples"[^>]*>Reference Examples<\/h[2-6]>/);
    expect(indexContent).not.toMatch(/Proof of Concept/i);

    // Verify DPP Toolkit links remain intact
    expect(indexContent).toMatch(/<h2[^>]*>DPP Toolkit<\/h2>/);
    expect(indexContent).toMatch(/<a[^>]*href="wizard\/"[^>]*>🚀 DPP Wizard<\/a>/);
    expect(indexContent).toMatch(/<a[^>]*href="validator\/"[^>]*>✅ DPP Validator<\/a>/);
    expect(indexContent).toMatch(/<a[^>]*href="util\/"[^>]*>📦 Developer SDKs<\/a>/);
    expect(indexContent).toContain('href="explorer/"');
    expect(indexContent).toContain('href="csv-dpp-adapter/"');

    // Verify all {{VERSION}} placeholders are resolved
    expect(indexContent).not.toContain('{{VERSION}}');

    // Verify all streamlined hub links are present (without redundant sub-index links)
    const expectedHubHrefs = [
      `href="spec/ontology/${KEYSTONE_VERSION}/index.html"`,
      `href="spec/ontology/${KEYSTONE_VERSION}/dpp-ontology.jsonld"`,
      `href="spec/contexts/${KEYSTONE_VERSION}/index.html"`,
      `href="spec/validation/${KEYSTONE_VERSION}/index.html"`,
      'href="spec/examples/index.html"'
    ];
    for (const expectedHref of expectedHubHrefs) {
      expect(indexContent).toContain(expectedHref);
    }
    expect(indexContent).toMatch(new RegExp(`<span[^>]*data-i18n-key="spec-context-index"[^>]*>Context Index</span>\\s*\\(${KEYSTONE_VERSION}\\)`));
    expect(indexContent).not.toContain(`href="spec/ontology/${KEYSTONE_VERSION}/core/index.html"`);
    expect(indexContent).not.toContain(`href="spec/ontology/${KEYSTONE_VERSION}/sectors/index.html"`);
    expect(indexContent).not.toContain('href="spec/contexts/index.html"');

    // Verify all legacy raw file list placeholders are removed
    const removedPlaceholders = [
      '<!-- CONTEXTS_LIST_START -->',
      '<!-- LATEST_CONTEXTS_LIST_START -->',
      '<!-- ONTOLOGY_CORE_LIST_START -->',
      '<!-- ONTOLOGY_SECTORS_LIST_START -->',
      '<!-- DPP_SCHEMA_LIST_START -->',
      '<!-- CONTENT_SPEC_SCHEMAS_LIST_START -->',
      '<!-- AUX_SCHEMAS_LIST_START -->',
      '<!-- SHACL_SHAPES_LIST_START -->',
      '<!-- EXAMPLES_LIST_START -->'
    ];
    for (const placeholder of removedPlaceholders) {
      expect(indexContent).not.toContain(placeholder);
    }

    // Verify legacy per-module <Class>.html links and raw schema/SHACL/example file list dumps are gone
    expect(indexContent).not.toContain(`spec/ontology/${KEYSTONE_VERSION}/core/Product/Product.html`);
    expect(indexContent).not.toContain('battery-ev.schema.json');
    expect(indexContent).not.toContain('Tyre-shapes.shacl.jsonld');
    expect(indexContent).not.toContain('tyre-dpp-v1.json');
  });

  it('should generate a dedicated utility index at dist/util/index.html', async () => {
    const utilIndexPath = path.join(DIST_DIR, 'util', 'index.html');
    
    // Check if file exists
    try {
        await fs.access(utilIndexPath);
    } catch {
        throw new Error(`Utility index not found at ${utilIndexPath}`);
    }

    const content = await fs.readFile(utilIndexPath, 'utf-8');
    
    // Check title and header
    expect(content).toContain('<title>DPP Utilities</title>');
    expect(content).toContain('<h1 data-i18n-key="developer-sdks">DPP Keystone Utilities</h1>');
    
    // Check for links (relative paths)
    // In dist/util/index.html, the link to js/client/dpp-adapter.js is just "js/client/dpp-adapter.js"
    expect(content).toContain('<a href="js/client/dpp-schema-adapter.js">js/client/dpp-schema-adapter.js</a>');
    expect(content).toContain('<a href="js/server/dpp-schema-adapter.js">js/server/dpp-schema-adapter.js</a>');
    expect(content).toContain('<a href="js/common/rendering/dpp-html-renderer.js">js/common/rendering/dpp-html-renderer.js</a>');
    expect(content).toContain('<a href="js/common/transformation/dpp-schema-logic.js">js/common/transformation/dpp-schema-logic.js</a>');
  });
});
