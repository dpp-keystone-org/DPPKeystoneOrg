import { execSync } from 'child_process';
import { promises as fs } from 'fs';
import path from 'path';
import { KEYSTONE_VERSION } from '../../src/lib/keystone-version.js';

const PROJECT_ROOT = path.resolve(process.cwd(), '..'); // We are in the testing directory
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const INDEX_HTML_PATH = path.join(DIST_DIR, 'index.html');

describe('index.html generation', () => {
  it('should populate the file lists in index.html', async () => {
    const indexContent = await fs.readFile(INDEX_HTML_PATH, 'utf-8');

    // Check that the placeholders are no longer empty
    const contextsRegex = /<!-- CONTEXTS_LIST_START -->[\s\S]*<li>.*<\/li>[\s\S]*<!-- CONTEXTS_LIST_END -->/;
    const ontologyCoreRegex = /<!-- ONTOLOGY_CORE_LIST_START -->[\s\S]*<li>.*<\/li>[\s\S]*<!-- ONTOLOGY_CORE_LIST_END -->/;
    const ontologySectorsRegex = /<!-- ONTOLOGY_SECTORS_LIST_START -->[\s\S]*<li>.*<\/li>[\s\S]*<!-- ONTOLOGY_SECTORS_LIST_END -->/;
    const examplesRegex = /<!-- EXAMPLES_LIST_START -->[\s\S]*<li>.*<\/li>[\s\S]*<!-- EXAMPLES_LIST_END -->/;
    // const utilsRegex = /<!-- UTILITIES_LIST_START -->[\s\S]*<li>.*<\/li>[\s\S]*<!-- UTILITIES_LIST_END -->/; // Removed in favor of dedicated SDK page
    const dppSchemaRegex = /<!-- DPP_SCHEMA_LIST_START -->[\s\S]*<li>.*<\/li>[\s\S]*<!-- DPP_SCHEMA_LIST_END -->/;
    const contentSpecSchemasRegex = /<!-- CONTENT_SPEC_SCHEMAS_LIST_START -->[\s\S]*<li>.*<\/li>[\s\S]*<!-- CONTENT_SPEC_SCHEMAS_LIST_END -->/;
    const auxSchemasRegex = /<!-- AUX_SCHEMAS_LIST_START -->[\s\S]*<li>.*<\/li>[\s\S]*<!-- AUX_SCHEMAS_LIST_END -->/;
    const shaclShapesRegex = /<!-- SHACL_SHAPES_LIST_START -->[\s\S]*<li>.*<\/li>[\s\S]*<!-- SHACL_SHAPES_LIST_END -->/;

    expect(indexContent).toMatch(contextsRegex);
    expect(indexContent).toMatch(ontologyCoreRegex);
    expect(indexContent).toMatch(ontologySectorsRegex);
    expect(indexContent).toMatch(examplesRegex);
    // expect(indexContent).toMatch(utilsRegex);
    expect(indexContent).toMatch(dppSchemaRegex);
    expect(indexContent).toMatch(contentSpecSchemasRegex);
    expect(indexContent).toMatch(auxSchemasRegex);
    expect(indexContent).toMatch(shaclShapesRegex);

    // Verify new structure and updated regulatory banner strings
    expect(indexContent).toContain('<meta name="description" content="Centralized, harmonized JSON-LD vocabulary, validation schemas, and open-source toolkit for EU Digital Product Passports (DPP), updated in line with upcoming regulations.">');
    expect(indexContent).toContain('<meta property="og:description" content="Centralized, harmonized JSON-LD vocabulary, validation schemas, and open-source toolkit for EU Digital Product Passports (DPP), updated in line with upcoming regulations.">');
    expect(indexContent).toMatch(/<h2[^>]*data-i18n-key="evolving-standard-updated-in"[^>]*>Evolving Standard – Updated in Line with Upcoming Regulations<\/h2>/);
    expect(indexContent).toMatch(/<p[^>]*data-i18n-key="the-dpp-standardization-process-is"[^>]*>The EU Digital Product Passport \(DPP\) standardization process is ongoing\. This project will be updated in line with upcoming regulations and delegated acts\.<\/p>/);
    expect(indexContent).toMatch(/<h3[^>]*data-i18n-key="reference-examples"[^>]*>Reference Examples<\/h3>/);
    expect(indexContent).not.toMatch(/Proof of Concept/i);

    expect(indexContent).toMatch(/<h2[^>]*>DPP Toolkit<\/h2>/);
    expect(indexContent).toMatch(/<a[^>]*href="wizard\/"[^>]*>🚀 DPP Wizard<\/a>/);
    expect(indexContent).toMatch(/<a[^>]*href="validator\/"[^>]*>✅ DPP Validator<\/a>/);
    expect(indexContent).toMatch(/<a[^>]*href="util\/"[^>]*>📦 Developer SDKs<\/a>/);

    // Also check for a specific file to be reasonably sure the content is correct
    expect(indexContent).toContain(`<a href="spec/contexts/${KEYSTONE_VERSION}/dpp-core.context/index.html">Dpp Core Context</a>`);
    // The ontology link should now point to the generated module index page.
    expect(indexContent).toContain(`<a href="spec/ontology/${KEYSTONE_VERSION}/core/Product/index.html">Product</a>`);
    // It should also contain a nested link to a class within that module.
    expect(indexContent).toMatch(new RegExp(`<a href="spec/ontology/${KEYSTONE_VERSION}/core/Product/Product\\.html"><span class="i18n-text".*?>Product or Material</span></a>`));
    expect(indexContent).toContain('<a href="spec/examples/sock-dpp-v2.json">Sock Dpp</a>');
    
    // Utilities are no longer listed directly in index.html, so we don't check for them here.
    // They are checked in the dedicated utility index test below.

    // Check Schemas
    expect(indexContent).toContain('Dpp Schema</a>'); 
    expect(indexContent).toContain('Battery Schema</a>'); 
    expect(indexContent).toContain('Tyre Schema</a>');
    expect(indexContent).toContain('Eprel Schema</a>');
    expect(indexContent).toContain('Related Resource Schema</a>');
    
    // Check Tyre Context, Ontology, Examples & SHACL
    expect(indexContent).toContain(`<a href="spec/contexts/${KEYSTONE_VERSION}/dpp-tyre.context/index.html">Dpp Tyre Context</a>`);
    expect(indexContent).toContain(`<a href="spec/contexts/${KEYSTONE_VERSION}/dpp-eprel.context/index.html">Dpp Eprel Context</a>`);
    expect(indexContent).toContain(`<a href="spec/ontology/${KEYSTONE_VERSION}/sectors/Tyre/index.html">Tyre</a>`);
    expect(indexContent).toContain(`<a href="spec/ontology/${KEYSTONE_VERSION}/core/EPREL/index.html">EPREL</a>`);
    expect(indexContent).toContain('<a href="spec/examples/tyre-dpp-v1.json">Tyre Dpp</a>');
    expect(indexContent).toContain('<a href="spec/examples/tyre-c3-dpp-v1.json">Tyre C3 Dpp</a>');
    expect(indexContent).toContain('Battery Shapes.Shacl</a>');
    expect(indexContent).toContain('Tyre Shapes.Shacl</a>');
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
