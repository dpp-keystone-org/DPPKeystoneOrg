import {
    generateSpecDocs,
    generateCanonicalTermPages,
    generateMermaidDiagram,
    parseOntologyMetadata,
    parseContextMetadata,
    generateIndividualContextPageHtml,
    buildTermDictionary,
    getI18nData,
    renderI18nSpan
} from '../../scripts/generate-spec-docs.mjs';
import {
    resolveTermPathInfo,
    classifyTermKind,
    buildTermRegistry,
    isPropertyKind,
    isClassKind
} from '../../scripts/spec-docs/term-registry.mjs';
import {
    COLLAPSE_THRESHOLD,
    escapeHtml,
    renderI18nSpan as renderSafeI18nSpan,
    resolveTermHref,
    renderTermLink,
    formatPredicateValue,
    projectJsonLdToEnglish,
    renderCollapsibleList,
    renderPropertyTable,
    renderTermHeaderCard,
    renderUniversalSections,
    renderTermPageShell
} from '../../scripts/spec-docs/html-helpers.mjs';
import {
    renderContextDirectoryIndexPage,
    renderValidationHubPage,
    renderExamplesHubPage
} from '../../scripts/spec-docs/render-hub-pages.mjs';
import { dirname, join, resolve } from 'path';
import { promises as fs } from 'fs';
import { setupTestEnvironment, PROJECT_ROOT } from '../scripts/test-helpers.mjs';
import { KEYSTONE_VERSION } from '../../src/lib/keystone-version.js';

describe('generate-spec-docs.mjs', () => {

    let FIXTURES_DIR;
    let TEMP_DIR;
    let TEMP_DIST_DIR;

    beforeAll(async () => {
        const { fixturesDir, tempDir, distSpecDir } = await setupTestEnvironment('spec-docs-output');
        FIXTURES_DIR = fixturesDir;
        TEMP_DIR = tempDir;
        TEMP_DIST_DIR = distSpecDir;
    });

    afterAll(async () => {
        await fs.rm(TEMP_DIR, { recursive: true, force: true });
    });

    describe('Unit Tests', () => {
        it('should parse ontology metadata correctly', async () => {
            const content = await fs.readFile(join(FIXTURES_DIR, 'ontology', KEYSTONE_VERSION, 'core', 'mock-core.jsonld'), 'utf-8');
            const { title, description, classes, properties } = parseOntologyMetadata(content);

            expect(title.text).toBe('Mock Core Ontology');
            expect(description.text).toBe('A mock ontology for testing purposes.');
            expect(classes).toHaveLength(5);
            expect(properties).toHaveLength(4);

            const mockProduct = classes.find(c => c.label.text === 'Mock Product');
            expect(mockProduct).toBeDefined();
            // Mock Product has 'Mock Property' (explicit domain), 'Generic Indicator' (no domain), and 'Domain Includes Property'
            expect(mockProduct.properties).toHaveLength(3);
            
            const mockProperty = mockProduct.properties.find(p => p.label.text === 'Mock Property');
            expect(mockProperty).toBeDefined();
            expect(mockProperty.annotations['owl:equivalentProperty']['@id']).toBe('schema:name');
            expect(mockProperty.annotations['rdfs:subPropertyOf']['@id']).toBe('dppk:genericIndicator');
            expect(mockProperty.comment.text).toBe('A test property for the Mock Product.');

            const genericIndicator = mockProduct.properties.find(p => p.label.text === 'Generic Indicator');
            expect(genericIndicator).toBeDefined();
            expect(genericIndicator.comment.text).toBe('A generic indicator for testing sub-property relationships.');

            const domainIncludesProperty = mockProduct.properties.find(p => p.label.text === 'Domain Includes Property');
            expect(domainIncludesProperty).toBeDefined();
            expect(domainIncludesProperty.comment.text).toBe('A test property using schema:domainIncludes.');

            expect(mockProduct.attributes['rdfs:subClassOf']).toHaveLength(2);
            expect(mockProduct.attributes['owl:equivalentClass']).toHaveLength(2);
            expect(mockProduct.attributes['dppk:governedBy']).toEqual(['ISO 9001']);

            const mockBase = classes.find(c => c.label.text === 'Mock Base');
            expect(mockBase).toBeDefined();
            // Mock Base should inherit the domain-less 'Generic Indicator'
            expect(mockBase.properties).toHaveLength(1);
            expect(mockBase.properties[0].label.text).toBe('Generic Indicator');

            const mockThing = classes.find(c => c.label.text === 'Mock Thing');
            expect(mockThing).toBeDefined();
            // Mock Thing should inherit the domain-less 'Generic Indicator'
            expect(mockThing.properties).toHaveLength(1);
            expect(mockThing.properties[0].label.text).toBe('Generic Indicator');

            // Check for enum and concepts
            const mockEnumCat = classes.find(c => c.label.text === 'Mock Enum Category');
            expect(mockEnumCat).toBeDefined();
            expect(mockEnumCat.attributes['owl:oneOf']).toEqual([{ "@id": "dppk:MockEnumValue1" }]);

            const mockEnumValue1 = classes.find(c => c.label.text === 'Mock Enum Value 1');
            expect(mockEnumValue1).toBeDefined();
            expect(mockEnumValue1.attributes['type']).toBe('dppk:MockEnumCategory');
            expect(mockEnumValue1.comment.text).toBe('The first mock enum value.');
        });

        it('should include dppk-* typed enum individuals and emit Mermaid range edges for dppk-* ranges', () => {
            const content = JSON.stringify({
                "@context": {
                    "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
                    "owl": "http://www.w3.org/2002/07/owl#",
                    "xsd": "http://www.w3.org/2001/XMLSchema#",
                    "dcterms": "http://purl.org/dc/terms/",
                    "dppk-sample": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/sample#`,
                    "dppkfoo": "https://example.org/other#"
                },
                "@id": `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Sample.jsonld`,
                "@type": "owl:Ontology",
                "dcterms:title": [{ "@language": "en", "@value": "Sample Ontology" }],
                "dcterms:description": [{ "@language": "en", "@value": "Sample description." }],
                "@graph": [
                    {
                        "@id": "dppk-sample:SampleProduct",
                        "@type": "rdfs:Class",
                        "rdfs:label": [{ "@language": "en", "@value": "Sample Product" }]
                    },
                    {
                        "@id": "dppk-sample:SampleGradeValue",
                        "@type": "rdfs:Class",
                        "rdfs:label": [{ "@language": "en", "@value": "Sample Grade Value" }],
                        "owl:oneOf": [
                            { "@id": "dppk-sample:SampleGradeA" },
                            { "@id": "dppk-sample:SampleGradeB" }
                        ]
                    },
                    {
                        "@id": "dppk-sample:SampleGradeA",
                        "@type": "dppk-sample:SampleGradeValue",
                        "rdfs:label": [{ "@language": "en", "@value": "Grade A" }]
                    },
                    {
                        "@id": "dppk-sample:SampleGradeB",
                        "@type": ["owl:NamedIndividual", "dppk-sample:SampleGradeValue"],
                        "rdfs:label": [{ "@language": "en", "@value": "Grade B" }]
                    },
                    {
                        "@id": "dppk-sample:sampleGrade",
                        "@type": "owl:ObjectProperty",
                        "rdfs:label": [{ "@language": "en", "@value": "Sample Grade" }],
                        "rdfs:domain": { "@id": "dppk-sample:SampleProduct" },
                        "rdfs:range": { "@id": "dppk-sample:SampleGradeValue" }
                    },
                    {
                        "@id": "dppk-sample:sampleCode",
                        "@type": ["owl:DatatypeProperty", "dppk-sample:SomeMarker"],
                        "rdfs:label": [{ "@language": "en", "@value": "Sample Code" }],
                        "rdfs:domain": { "@id": "dppk-sample:SampleProduct" },
                        "rdfs:range": { "@id": "xsd:string" }
                    },
                    {
                        "@id": "dppkfoo:ExternalThing",
                        "@type": "dppkfoo:ExternalType",
                        "rdfs:label": [{ "@language": "en", "@value": "External Thing" }]
                    }
                ]
            });

            const { classes, properties } = parseOntologyMetadata(content);
            expect(properties).toHaveLength(2);
            expect(classes.map(c => c.id)).toEqual([
                'dppk-sample:SampleProduct',
                'dppk-sample:SampleGradeValue',
                'dppk-sample:SampleGradeA',
                'dppk-sample:SampleGradeB'
            ]);

            const sampleProduct = classes.find(c => c.id === 'dppk-sample:SampleProduct');
            const diagram = generateMermaidDiagram(sampleProduct);
            expect(diagram).toContain('  SampleProduct : +sampleGrade\n');
            expect(diagram).toContain('  SampleProduct --|> SampleGradeValue : sampleGrade\n');
            expect(diagram).toContain('  SampleProduct : +sampleCode\n');
            expect(diagram).not.toContain('SampleProduct --|> string');
        });

        it('should parse context metadata correctly', async () => {
            const content = await fs.readFile(join(FIXTURES_DIR, 'contexts', KEYSTONE_VERSION, 'mock-core.context.jsonld'), 'utf-8');
            const mockTermDictionary = {
                ['https://dpp-keystone.org/spec/{{VERSION}}/terms#mockProperty']: {
                    description: { text: "A test property for the Mock Product." },
                    module: "core",
                    fileName: "mock-core.jsonld"
                }
            };
            const { imports, localTerms } = parseContextMetadata(content, mockTermDictionary);

            expect(imports).toHaveLength(1);
            expect(imports[0]).toBe('https://dpp-keystone.org/spec/{{VERSION}}/contexts/dpp-core.context.jsonld');
            expect(localTerms).toHaveLength(2);
            expect(localTerms[1].term).toBe('mockProp');
            expect(localTerms[1].uri).toBe('https://dpp-keystone.org/spec/{{VERSION}}/terms#mockProperty');
            expect(localTerms[1].description.text).toBe('A test property for the Mock Product.');
        });

        it('describes JSON-LD keyword aliases instead of looking them up in the ontology', () => {
            const content = JSON.stringify({
                "@context": {
                    "type": "@type",
                    "id": "@id",
                    "mockProp": {
                        "@id": "https://dpp-keystone.org/spec/{{VERSION}}/terms#mockProperty"
                    }
                }
            });
            const mockTermDictionary = {
                ['https://dpp-keystone.org/spec/{{VERSION}}/terms#mockProperty']: {
                    description: { text: 'A test property for the Mock Product.' },
                    module: 'core',
                    fileName: 'mock-core.jsonld'
                }
            };

            const { localTerms } = parseContextMetadata(content, mockTermDictionary);

            const typeTerm = localTerms.find(t => t.term === 'type');
            expect(typeTerm).toBeDefined();
            expect(typeTerm.uri).toBe('@type');
            expect(typeTerm.description.text).toBe('JSON-LD keyword alias for @type');
            expect(typeTerm.module).toBeUndefined();

            const idTerm = localTerms.find(t => t.term === 'id');
            expect(idTerm).toBeDefined();
            expect(idTerm.uri).toBe('@id');
            expect(idTerm.description.text).toBe('JSON-LD keyword alias for @id');
            expect(idTerm.module).toBeUndefined();

            const mockProp = localTerms.find(t => t.term === 'mockProp');
            expect(mockProp).toBeDefined();
            expect(mockProp.description.text).toBe('A test property for the Mock Product.');
        });

        it('renders JSON-LD keyword aliases in context documentation HTML', () => {
            const content = JSON.stringify({
                "@context": {
                    "type": "@type",
                    "id": "@id"
                }
            });
            const { imports, localTerms } = parseContextMetadata(content, {});
            const html = generateIndividualContextPageHtml(
                { name: 'dpp-core.context.jsonld', imports, localTerms },
                `/dist/spec/contexts/${KEYSTONE_VERSION}/dpp-core.context/index.html`,
                `/dist/spec/ontology/${KEYSTONE_VERSION}`,
                '/dist/spec',
                []
            );

            expect(html).toContain('<strong>type</strong> - <em>JSON-LD keyword alias for @type</em>');
            expect(html).toContain('<strong>id</strong> - <em>JSON-LD keyword alias for @id</em>');
        });

        it('should parse ontology metadata from the top level', async () => {
            const content = await fs.readFile(join(FIXTURES_DIR, 'ontology', KEYSTONE_VERSION, 'core', 'mock-core-toplevel.jsonld'), 'utf-8');
            const { title, description } = parseOntologyMetadata(content);

            expect(title.text).toBe('Mock Toplevel Title');
            expect(description.text).toBe('Mock Toplevel Description.');
        });

        it('should build a term dictionary with type and domain', async () => {
            const sourceOntologyDir = join(FIXTURES_DIR, 'ontology', KEYSTONE_VERSION);
            const termDict = await buildTermDictionary(sourceOntologyDir);
            
            const mockProperty = termDict['https://dpp-keystone.org/spec/{{VERSION}}/terms#mockProperty'];
            expect(mockProperty).toBeDefined();
            expect(mockProperty.type).toContain('owl:DatatypeProperty');
            expect(mockProperty.domain['@id']).toBe('dppk:MockProduct');
        });

        it('should handle complex rdfs:comment values in term dictionary', async () => {
            const sourceOntologyDir = join(FIXTURES_DIR, 'ontology', KEYSTONE_VERSION);
            const termDict = await buildTermDictionary(sourceOntologyDir);

            const complexTerm = termDict['https://dpp-keystone.org/spec/{{VERSION}}/terms#ComplexTerm'];
            expect(complexTerm).toBeDefined();
            expect(complexTerm.description.text).toBe('This is a complex comment.');
        });

        it('should handle complex rdfs:comment values in parseOntologyMetadata', async () => {
            const content = await fs.readFile(join(FIXTURES_DIR, 'ontology', KEYSTONE_VERSION, 'core', 'mock-complex-comment.jsonld'), 'utf-8');
            const { properties } = parseOntologyMetadata(content);

            expect(properties).toHaveLength(1);
            expect(properties[0].id).toBe('dppk:ComplexTerm');
            expect(properties[0].comment.text).toBe('This is a complex comment.');
        });

        describe('i18n helpers', () => {
            it('should extract plain string correctly', () => {
                const result = getI18nData('Plain English');
                expect(result.text).toBe('Plain English');
                expect(result.raw).toEqual([{ "@language": "en", "@value": "Plain English" }]);
            });

            it('should extract single language object correctly', () => {
                const label = { "@language": "de", "@value": "Farbe" };
                const result = getI18nData(label);
                expect(result.text).toBe('Farbe');
                expect(result.raw).toEqual([{ "@language": "de", "@value": "Farbe" }]);
            });

            it('should extract array and fallback to English text correctly', () => {
                const label = [
                    { "@language": "de", "@value": "Farbe" },
                    { "@language": "en", "@value": "Color" }
                ];
                const result = getI18nData(label);
                expect(result.text).toBe('Color');
                expect(result.raw).toEqual(label); // should preserve full array
            });

            it('should render HTML span with escaped JSON', () => {
                const data = {
                    text: 'Color',
                    raw: [
                        { "@language": "de", "@value": "Farbe" },
                        { "@language": "en", "@value": "Color" }
                    ]
                };
                const html = renderI18nSpan(data);
                expect(html).toBe('<span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;de&quot;,&quot;@value&quot;:&quot;Farbe&quot;},{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Color&quot;}]">Color</span>');
            });
        });
    });

    describe('Integration Test', () => {
        it('should generate correct module and global index files', async () => {
            // Run the script with our test directories
            await generateSpecDocs({
                srcDir: FIXTURES_DIR,
                distDir: TEMP_DIST_DIR
            });

            // Check if the main directory index for 'core' was created
            const ontologyDocPath = join(TEMP_DIST_DIR, 'ontology', KEYSTONE_VERSION, 'core', 'index.html');
            await expect(fs.access(ontologyDocPath)).resolves.not.toThrow();

            // Check that the directory index uses the upgraded Step 3.1 hub layout and links to module overview + raw JSON-LD
            const ontologyHtml = await fs.readFile(ontologyDocPath, 'utf-8');
            expect(ontologyHtml).toContain('data-page-kind="ontology-directory-index"');
            expect(ontologyHtml).toContain('href="../../../../branding/css/spec-docs.css"');
            expect(ontologyHtml).toContain('href="./mock-core/index.html"');
            expect(ontologyHtml).toContain('href="./mock-core.jsonld"');
            expect(ontologyHtml).toContain('<span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Mock Core Ontology&quot;}]">Mock Core Ontology</span>');

            // Check if the context doc was created (this part of the generator hasn't changed)
            const contextDocPath = join(TEMP_DIST_DIR, 'contexts', KEYSTONE_VERSION, 'index.html');
            await expect(fs.access(contextDocPath)).resolves.not.toThrow();
            
            // Check if global vocabulary index was created using Step 2.3 renderer and links to canonical term pages
            const globalIndexDocPath = join(TEMP_DIST_DIR, 'ontology', KEYSTONE_VERSION, 'index.html');
            await expect(fs.access(globalIndexDocPath)).resolves.not.toThrow();
            const globalIndexHtml = await fs.readFile(globalIndexDocPath, 'utf-8');
            expect(globalIndexHtml).toContain('data-page-kind="global-vocabulary-index"');
            expect(globalIndexHtml).toContain('href="../../../branding/css/spec-docs.css"');
            expect(globalIndexHtml).not.toContain('href="../../branding/');
            expect(globalIndexHtml).toContain(`href="../../${KEYSTONE_VERSION}/terms/MockProduct.html"`);
            expect(globalIndexHtml).toContain(`href="../../${KEYSTONE_VERSION}/terms/mockProperty.html"`);
        });

        it('should generate an individual HTML file for each class', async () => {
            // This test defines the new desired behavior.
            await generateSpecDocs({
                srcDir: FIXTURES_DIR,
                distDir: TEMP_DIST_DIR
            });

            const moduleDirPath = join(TEMP_DIST_DIR, 'ontology', KEYSTONE_VERSION, 'core', 'mock-core');
            
            // Check that the module's own index was created using the upgraded Step 2.2 overview renderer
            const moduleIndex = join(moduleDirPath, 'index.html');
            await expect(fs.access(moduleIndex)).resolves.not.toThrow();
            const moduleIndexHtml = await fs.readFile(moduleIndex, 'utf-8');
            expect(moduleIndexHtml).toContain('data-page-kind="module-overview"');
            expect(moduleIndexHtml).toContain('href="../../../../../branding/css/spec-docs.css"');
            expect(moduleIndexHtml).not.toContain('<style>');
            expect(moduleIndexHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/MockProduct.html"`);
            expect(moduleIndexHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/mockProperty.html"`);

            // Check that the localized title and description are correctly displayed
            expect(moduleIndexHtml).toContain('<span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Mock Core Ontology&quot;}]">Mock Core Ontology</span>');
            expect(moduleIndexHtml).toContain('<p class="term-description"><span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;A mock ontology for testing purposes.&quot;}]">A mock ontology for testing purposes.</span></p>');


            // Check for the individual class file, using the name derived from its ID
            const classFilePath = join(moduleDirPath, 'MockProduct.html');
            await expect(fs.access(classFilePath)).resolves.not.toThrow();

            // Check for key content in the class file
            const classHtml = await fs.readFile(classFilePath, 'utf-8');
            expect(classHtml).toContain('<h2 style="margin: 0; color: var(--text-light);">Class: <span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Mock Product&quot;}]">Mock Product</span> (dppk:MockProduct)</h2>');
            expect(classHtml).toContain('<p><span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Represents a generic product for testing.&quot;}]">Represents a generic product for testing.</span></p>');
            expect(classHtml).toContain('<p><strong>subClassOf:</strong> <a href="MockBase.html">dppk:MockBase</a>, <a href="MockThing.html">dppk:MockThing</a></p>')
            
            // Check for properties
            expect(classHtml).toContain('<a href="index.html#mockProperty"><span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Mock Property&quot;}]">Mock Property</span></a> (dppk:mockProperty)');
            expect(classHtml).toContain('<a href="index.html#genericIndicator"><span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Generic Indicator&quot;}]">Generic Indicator</span></a> (dppk:genericIndicator)');

            // Check for correct CSS path
            expect(classHtml).toContain('<link rel="stylesheet" href="../../../../../branding/css/keystone-style.css">');

            // Check for enum table generation
            const enumHtmlPath = join(moduleDirPath, 'MockEnumCategory.html');
            await expect(fs.access(enumHtmlPath)).resolves.not.toThrow();
            const enumHtml = await fs.readFile(enumHtmlPath, 'utf-8');
            expect(enumHtml).toContain('<h4>Enum Values (oneOf)</h4>');
            expect(enumHtml).toContain('<th>Value ID</th><th>Label</th>');
            expect(enumHtml).toContain('<td><span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Mock Enum Value 1&quot;}]">Mock Enum Value 1</span></td>');
        });

        it('should include properties defined in other modules in the class documentation', async () => {
            // Setup: Create two files, one with a class, one with a property for that class
            // generateSpecDocs reads from 'dist' for generation, and 'src' for term dictionary.
            // We need to ensure files exist in both or are copied.
            
            const srcOntologyDir = join(TEMP_DIST_DIR, '..', '..', 'src', 'ontology', KEYSTONE_VERSION, 'core');
            const distOntologyDir = join(TEMP_DIST_DIR, 'ontology', KEYSTONE_VERSION, 'core');
            
            await fs.mkdir(srcOntologyDir, { recursive: true });
            await fs.mkdir(distOntologyDir, { recursive: true });

            const mainClassContent = JSON.stringify({
                "@context": { "dppk": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`, "rdfs": "http://www.w3.org/2000/01/rdf-schema#" },
                "@graph": [{
                    "@id": "dppk:MainClass",
                    "@type": "rdfs:Class",
                    "rdfs:label": "Main Class"
                }]
            });

            const subPropContent = JSON.stringify({
                "@context": { "dppk": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`, "rdfs": "http://www.w3.org/2000/01/rdf-schema#" },
                "@graph": [{
                    "@id": "dppk:subProperty",
                    "@type": "owl:DatatypeProperty",
                    "rdfs:label": "Sub Property",
                    "rdfs:domain": { "@id": "dppk:MainClass" },
                    "rdfs:range": "xsd:string"
                }]
            });

            await fs.writeFile(join(srcOntologyDir, 'mock-main.jsonld'), mainClassContent);
            await fs.writeFile(join(distOntologyDir, 'mock-main.jsonld'), mainClassContent);

            await fs.writeFile(join(srcOntologyDir, 'mock-sub.jsonld'), subPropContent);
            await fs.writeFile(join(distOntologyDir, 'mock-sub.jsonld'), subPropContent);

            // Ensure contexts directory exists to avoid console warning
            await fs.mkdir(join(TEMP_DIST_DIR, '..', '..', 'src', 'contexts', KEYSTONE_VERSION), { recursive: true });

            // Run generation
            await generateSpecDocs({
                srcDir: join(TEMP_DIST_DIR, '..', '..', 'src'),
                distDir: TEMP_DIST_DIR
            });

            // Verify
            const mainClassHtmlPath = join(TEMP_DIST_DIR, 'ontology', KEYSTONE_VERSION, 'core', 'mock-main', 'MainClass.html');
            await expect(fs.access(mainClassHtmlPath)).resolves.not.toThrow();
            
            const html = await fs.readFile(mainClassHtmlPath, 'utf-8');
            expect(html).toContain('Main Class');
            // 'Sub Property' is defined in 'mock-sub.jsonld' but shown on 'MainClass' page.
            // It should be linked back to the mock-sub module index.
            expect(html).toContain('<a href="../mock-sub/index.html#subProperty"><span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Sub Property&quot;}]">Sub Property</span></a>');
        });

        it('should render individual pages, oneOf links, stripped type headings, and Mermaid range links for dppk-* ontologies', async () => {
            const subNsRoot = join(TEMP_DIR, 'dppk-subnamespace-test');
            const subNsSrcDir = join(subNsRoot, 'src');
            const subNsDistDir = join(subNsRoot, 'dist', 'spec');

            const srcSectorsDir = join(subNsSrcDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const distSectorsDir = join(subNsDistDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const srcCoreDir = join(subNsSrcDir, 'ontology', KEYSTONE_VERSION, 'core');
            const distCoreDir = join(subNsDistDir, 'ontology', KEYSTONE_VERSION, 'core');

            await fs.mkdir(srcSectorsDir, { recursive: true });
            await fs.mkdir(distSectorsDir, { recursive: true });
            await fs.mkdir(srcCoreDir, { recursive: true });
            await fs.mkdir(distCoreDir, { recursive: true });
            await fs.mkdir(join(subNsSrcDir, 'contexts', KEYSTONE_VERSION), { recursive: true });
            await fs.mkdir(join(subNsDistDir, 'contexts', KEYSTONE_VERSION), { recursive: true });

            const refOntology = JSON.stringify({
                "@context": {
                    "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
                    "owl": "http://www.w3.org/2002/07/owl#",
                    "dcterms": "http://purl.org/dc/terms/",
                    "dppk-ref": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/ref#`
                },
                "@id": `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/mock-ref.jsonld`,
                "@type": "owl:Ontology",
                "dcterms:title": [{ "@language": "en", "@value": "Mock Ref Ontology" }],
                "dcterms:description": [{ "@language": "en", "@value": "Reference sub-namespace module." }],
                "@graph": [
                    {
                        "@id": "dppk-ref:RefObject",
                        "@type": "rdfs:Class",
                        "rdfs:label": [{ "@language": "en", "@value": "Reference Object" }],
                        "rdfs:comment": [{ "@language": "en", "@value": "A referenced class in another dppk-* namespace." }]
                    }
                ]
            });

            const sectorOntology = JSON.stringify({
                "@context": {
                    "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
                    "owl": "http://www.w3.org/2002/07/owl#",
                    "dcterms": "http://purl.org/dc/terms/",
                    "dppk-sample": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/sample#`,
                    "dppk-ref": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/ref#`
                },
                "@id": `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/mock-subns.jsonld`,
                "@type": "owl:Ontology",
                "dcterms:title": [{ "@language": "en", "@value": "Mock Sub-Namespace Ontology" }],
                "dcterms:description": [{ "@language": "en", "@value": "Tests dppk-* prefixed terms." }],
                "@graph": [
                    {
                        "@id": "dppk-sample:SampleProduct",
                        "@type": "rdfs:Class",
                        "rdfs:label": [{ "@language": "en", "@value": "Sample Product" }],
                        "rdfs:comment": [{ "@language": "en", "@value": "Root class for sub-namespace test." }]
                    },
                    {
                        "@id": "dppk-sample:SampleGradeValue",
                        "@type": "rdfs:Class",
                        "rdfs:label": [{ "@language": "en", "@value": "Sample Grade Value" }],
                        "rdfs:comment": [{ "@language": "en", "@value": "Controlled grades." }],
                        "owl:oneOf": [{ "@id": "dppk-sample:SampleGradeA" }]
                    },
                    {
                        "@id": "dppk-sample:SampleGradeA",
                        "@type": "dppk-sample:SampleGradeValue",
                        "rdfs:label": [{ "@language": "en", "@value": "Grade A" }],
                        "rdfs:comment": [{ "@language": "en", "@value": "Top sample grade." }]
                    },
                    {
                        "@id": "dppk-sample:sampleGrade",
                        "@type": "owl:ObjectProperty",
                        "rdfs:label": [{ "@language": "en", "@value": "Sample Grade" }],
                        "rdfs:comment": [{ "@language": "en", "@value": "Assigned grade." }],
                        "rdfs:domain": { "@id": "dppk-sample:SampleProduct" },
                        "rdfs:range": { "@id": "dppk-sample:SampleGradeValue" }
                    },
                    {
                        "@id": "dppk-sample:sampleRef",
                        "@type": "owl:ObjectProperty",
                        "rdfs:label": [{ "@language": "en", "@value": "Sample Reference" }],
                        "rdfs:comment": [{ "@language": "en", "@value": "Linked reference object." }],
                        "rdfs:domain": { "@id": "dppk-sample:SampleProduct" },
                        "rdfs:range": { "@id": "dppk-ref:RefObject" }
                    }
                ]
            });

            await fs.writeFile(join(srcCoreDir, 'mock-ref.jsonld'), refOntology);
            await fs.writeFile(join(distCoreDir, 'mock-ref.jsonld'), refOntology);
            await fs.writeFile(join(srcSectorsDir, 'mock-subns.jsonld'), sectorOntology);
            await fs.writeFile(join(distSectorsDir, 'mock-subns.jsonld'), sectorOntology);

            await generateSpecDocs({ srcDir: subNsSrcDir, distDir: subNsDistDir });

            const sectorDocDir = join(subNsDistDir, 'ontology', KEYSTONE_VERSION, 'sectors', 'mock-subns');
            const productHtml = await fs.readFile(join(sectorDocDir, 'SampleProduct.html'), 'utf-8');
            expect(productHtml).toContain('SampleProduct --|> SampleGradeValue : sampleGrade');
            expect(productHtml).toContain('click SampleGradeValue href "SampleGradeValue.html" "dppk-sample:SampleGradeValue"');
            expect(productHtml).toContain('SampleProduct --|> RefObject : sampleRef');
            expect(productHtml).toContain('click RefObject href "../../core/mock-ref/RefObject.html" "dppk-ref:RefObject"');

            const enumHtml = await fs.readFile(join(sectorDocDir, 'SampleGradeValue.html'), 'utf-8');
            expect(enumHtml).toContain('<td><a href="SampleGradeA.html">dppk-sample:SampleGradeA</a></td>');
            expect(enumHtml).toContain('<td><span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Grade A&quot;}]">Grade A</span></td>');

            const individualHtmlPath = join(sectorDocDir, 'SampleGradeA.html');
            await expect(fs.access(individualHtmlPath)).resolves.not.toThrow();
            const individualHtml = await fs.readFile(individualHtmlPath, 'utf-8');
            expect(individualHtml).toContain('<title>SampleGradeValue: Grade A</title>');
            expect(individualHtml).toContain('<h2 style="margin: 0; color: var(--text-light);">SampleGradeValue: <span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Grade A&quot;}]">Grade A</span> (dppk-sample:SampleGradeA)</h2>');
        });

        it('should successfully generate documentation for the full real project', async () => {
            // Since tests run after the project is built, we can just verify the generated files directly in dist/spec
            const outputDir = join(PROJECT_ROOT, 'dist', 'spec');

            // Verify EPD module index exists
            const epdIndexHtml = join(outputDir, 'ontology', KEYSTONE_VERSION, 'core', 'EPD', 'index.html');
            await expect(fs.access(epdIndexHtml)).resolves.not.toThrow();

            // Verify DoPC module index exists
            const dopcIndexHtml = join(outputDir, 'ontology', KEYSTONE_VERSION, 'core', 'DoPC', 'index.html');
            await expect(fs.access(dopcIndexHtml)).resolves.not.toThrow();

            // Verify Unit module index exists
            const unitIndexHtml = join(outputDir, 'ontology', KEYSTONE_VERSION, 'core', 'Unit', 'index.html');
            await expect(fs.access(unitIndexHtml)).resolves.not.toThrow();
            
            // Verify an individual unit page exists
            const kilogramHtml = join(outputDir, 'ontology', KEYSTONE_VERSION, 'core', 'Unit', 'Kilogram.html');
            await expect(fs.access(kilogramHtml)).resolves.not.toThrow();
        });
    });

    describe('Step 1.0: Term Registry & HTML Helpers (Contracts 1-7)', () => {
        describe('resolveTermPathInfo', () => {
            it('resolves default dppk: CURIEs to root terms/<LocalName>.html', () => {
                expect(resolveTermPathInfo('dppk:Product', {}, 'v3')).toEqual({
                    curie: 'dppk:Product',
                    canonicalIri: 'https://dpp-keystone.org/spec/v3/terms#Product',
                    namespace: '',
                    localName: 'Product',
                    relativeOutputPath: 'Product.html'
                });
                expect(resolveTermPathInfo('dppk:Unit', {}, 'v3').relativeOutputPath).toBe('Unit.html');
            });

            it('resolves sub-namespace dppk-<ns>: CURIEs to terms/<ns>/<LocalName>.html', () => {
                expect(resolveTermPathInfo('dppk-tyre:tyreClass', {}, 'v3')).toEqual({
                    curie: 'dppk-tyre:tyreClass',
                    canonicalIri: 'https://dpp-keystone.org/spec/v3/terms/tyre#tyreClass',
                    namespace: 'tyre',
                    localName: 'tyreClass',
                    relativeOutputPath: 'tyre/tyreClass.html'
                });
                expect(resolveTermPathInfo('dppk-unit:Kilogram', {}, 'v3').relativeOutputPath).toBe('unit/Kilogram.html');
            });

            it('resolves canonical IRIs, {{VERSION}} placeholders, preview IRIs, and legacy Identifier IRIs', () => {
                expect(resolveTermPathInfo('https://dpp-keystone.org/spec/{{VERSION}}/terms/epd#gwpTotal', {}, 'v3')).toEqual({
                    curie: 'dppk-epd:gwpTotal',
                    canonicalIri: 'https://dpp-keystone.org/spec/v3/terms/epd#gwpTotal',
                    namespace: 'epd',
                    localName: 'gwpTotal',
                    relativeOutputPath: 'epd/gwpTotal.html'
                });
                expect(resolveTermPathInfo('https://dpp-keystone.org/preview/feat-docs/spec/v3/terms/tyre#Tyre', {}, 'v3')?.curie)
                    .toBe('dppk-tyre:Tyre');
                expect(resolveTermPathInfo('https://keystone.digitalproductpassport.org/keystone/ontology/v3/identifier', {}, 'v3')).toEqual({
                    curie: 'dppk:identifier',
                    canonicalIri: 'https://dpp-keystone.org/spec/v3/terms#identifier',
                    namespace: '',
                    localName: 'identifier',
                    relativeOutputPath: 'identifier.html'
                });
                expect(resolveTermPathInfo('https://dpp-keystone.org/spec/ontology/v3/core#EUApparelSize', {}, 'v3')?.curie)
                    .toBe('dppk:EUApparelSize');
            });

            it('returns null for non-Keystone CURIEs and external IRIs', () => {
                expect(resolveTermPathInfo('schema:Product', {}, 'v3')).toBeNull();
                expect(resolveTermPathInfo('xsd:string', {}, 'v3')).toBeNull();
                expect(resolveTermPathInfo('dppkfoo:ExternalThing', {}, 'v3')).toBeNull();
                expect(resolveTermPathInfo('https://schema.org/Product', {}, 'v3')).toBeNull();
            });
        });

        describe('classifyTermKind', () => {
            it('classifies every ontology node type accurately', () => {
                expect(classifyTermKind('owl:ObjectProperty')).toBe('ObjectProperty');
                expect(classifyTermKind(['owl:DatatypeProperty', 'dppk-sample:Marker'])).toBe('DatatypeProperty');
                expect(classifyTermKind('owl:AnnotationProperty')).toBe('AnnotationProperty');
                expect(classifyTermKind('rdf:Property')).toBe('Property');
                expect(classifyTermKind('rdfs:Class', {})).toBe('Class');
                expect(classifyTermKind('rdfs:Datatype', {})).toBe('Datatype');
                expect(classifyTermKind('rdfs:Class', { 'owl:oneOf': [{ '@id': 'dppk:Public' }] })).toBe('EnumerationClass');
                expect(classifyTermKind('rdfs:Class', { 'owl:oneOf': { '@list': [{ '@id': 'dppk:Public' }] } })).toBe('EnumerationClass');
                expect(classifyTermKind('dppk:Unit')).toBe('Unit');
                expect(classifyTermKind('dppk-tyre:TyreClassValue')).toBe('EnumerationMember');
                expect(classifyTermKind(['owl:NamedIndividual', 'dppk-tyre:TyreClassValue'])).toBe('EnumerationMember');
                expect(classifyTermKind('owl:NamedIndividual')).toBe('NamedIndividual');
            });
        });

        describe('buildTermRegistry & HTML Helpers Integration', () => {
            let regRoot;
            let registry;

            beforeAll(async () => {
                regRoot = join(TEMP_DIR, 'step-1-0-registry-fixture');
                const coreDir = join(regRoot, 'dist', 'spec', 'ontology', 'v3', 'core');
                const sectorsDir = join(regRoot, 'dist', 'spec', 'ontology', 'v3', 'sectors');
                const contextsDir = join(regRoot, 'dist', 'spec', 'contexts', 'v3');
                await fs.mkdir(coreDir, { recursive: true });
                await fs.mkdir(sectorsDir, { recursive: true });
                await fs.mkdir(contextsDir, { recursive: true });

                await fs.writeFile(join(coreDir, 'Core.jsonld'), JSON.stringify({
                    '@context': {
                        rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                        owl: 'http://www.w3.org/2002/07/owl#',
                        xsd: 'http://www.w3.org/2001/XMLSchema#',
                        dcterms: 'http://purl.org/dc/terms/',
                        skos: 'http://www.w3.org/2004/02/skos/core#',
                        schema: 'https://schema.org/',
                        cencpr: 'urn:cen:cpr:',
                        dppk: 'https://dpp-keystone.org/spec/v3/terms#',
                        'dppk-unit': 'https://dpp-keystone.org/spec/v3/terms/unit#'
                    },
                    '@id': 'https://dpp-keystone.org/spec/ontology/v3/core/Core.jsonld',
                    '@type': 'owl:Ontology',
                    'dcterms:title': [
                        { '@language': 'en', '@value': 'Core Test Ontology' },
                        { '@language': 'de', '@value': 'Kern-Testontologie' }
                    ],
                    '@graph': [
                        {
                            '@id': 'dppk:Product',
                            '@type': 'rdfs:Class',
                            'rdfs:label': [
                                { '@language': 'en', '@value': 'Product' },
                                { '@language': 'de', '@value': 'Produkt' }
                            ],
                            'rdfs:comment': [
                                { '@language': 'en', '@value': 'A base product.' },
                                { '@language': 'de', '@value': 'Ein Basisprodukt.' }
                            ],
                            'skos:exactMatch': { '@id': 'schema:Product' }
                        },
                        {
                            '@id': 'dppk:Unit',
                            '@type': 'rdfs:Class',
                            'rdfs:label': [{ '@language': 'en', '@value': 'Unit' }],
                            'rdfs:comment': [{ '@language': 'en', '@value': 'A unit of measurement.' }]
                        },
                        {
                            '@id': 'dppk-unit:Millimeter',
                            '@type': 'dppk:Unit',
                            'dppk:unitSymbol': 'mm',
                            'rdfs:label': [{ '@language': 'en', '@value': 'Millimeter' }],
                            'rdfs:comment': [{ '@language': 'en', '@value': 'One thousandth of a meter.' }],
                            'skos:exactMatch': { '@id': 'http://qudt.org/vocab/unit/MilliM' }
                        },
                        {
                            '@id': 'dppk:VisibilityValue',
                            '@type': 'rdfs:Class',
                            'rdfs:label': [{ '@language': 'en', '@value': 'Visibility Value' }],
                            'owl:oneOf': [{ '@id': 'dppk:Public' }]
                        },
                        {
                            '@id': 'dppk:Public',
                            '@type': 'dppk:VisibilityValue',
                            'rdfs:label': [
                                { '@language': 'en', '@value': 'Public' },
                                { '@language': 'de', '@value': 'Öffentlich' }
                            ],
                            'rdfs:comment': [{ '@language': 'en', '@value': 'Publicly visible.' }]
                        },
                        {
                            '@id': 'dppk:governedBy',
                            '@type': 'owl:AnnotationProperty',
                            'rdfs:label': [{ '@language': 'en', '@value': 'Governed By' }],
                            'rdfs:comment': [{ '@language': 'en', '@value': 'Standard governing a term.' }],
                            'rdfs:range': { '@id': 'xsd:string' }
                        },
                        {
                            '@id': 'dppk:brand',
                            '@type': 'owl:DatatypeProperty',
                            'rdfs:label': [{ '@language': 'en', '@value': 'Brand' }],
                            'rdfs:comment': [{ '@language': 'en', '@value': 'Brand name.' }],
                            'rdfs:domain': { '@id': 'dppk:Product' },
                            'rdfs:range': { '@id': 'xsd:string' },
                            'dppk:visibility': { '@id': 'dppk:Public' }
                        },
                        {
                            '@id': 'dppk:sharedDate',
                            '@type': 'owl:DatatypeProperty',
                            'rdfs:label': [{ '@language': 'en', '@value': 'Shared Date' }],
                            'rdfs:domain': { '@id': 'dppk:Product' },
                            'rdfs:range': { '@id': 'xsd:date' }
                        },
                        {
                            '@id': 'dppk:legacyCode',
                            '@type': 'owl:DatatypeProperty',
                            'owl:deprecated': true,
                            'rdfs:label': [{ '@language': 'en', '@value': 'Legacy <Code>' }],
                            'rdfs:comment': [{ '@language': 'en', '@value': 'Old code & ref.' }],
                            'rdfs:domain': { '@id': 'dppk:Product' },
                            'rdfs:range': { '@id': 'xsd:string' },
                            'skos:relatedMatch': { '@id': 'cencpr:legacy-1' },
                            'dppk:customFlag': { nested: true }
                        },
                        {
                            '@id': 'dppkfoo:IgnoredNode',
                            '@type': 'rdfs:Class',
                            'rdfs:label': [{ '@language': 'en', '@value': 'Ignored' }]
                        }
                    ]
                }));

                await fs.writeFile(join(sectorsDir, 'Tyre.jsonld'), JSON.stringify({
                    '@context': {
                        rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                        owl: 'http://www.w3.org/2002/07/owl#',
                        xsd: 'http://www.w3.org/2001/XMLSchema#',
                        dcterms: 'http://purl.org/dc/terms/',
                        skos: 'http://www.w3.org/2004/02/skos/core#',
                        schema: 'https://schema.org/',
                        dppk: 'https://dpp-keystone.org/spec/v3/terms#',
                        'dppk-tyre': 'https://dpp-keystone.org/spec/v3/terms/tyre#',
                        'dppk-unit': 'https://dpp-keystone.org/spec/v3/terms/unit#'
                    },
                    '@id': 'https://dpp-keystone.org/spec/ontology/v3/sectors/Tyre.jsonld',
                    '@type': 'owl:Ontology',
                    'dcterms:title': [{ '@language': 'en', '@value': 'Tyre Sector Ontology' }],
                    '@graph': [
                        {
                            '@id': 'dppk-tyre:Tyre',
                            '@type': 'rdfs:Class',
                            'rdfs:subClassOf': { '@id': 'dppk:Product' },
                            'rdfs:label': [
                                { '@language': 'en', '@value': 'Tyre' },
                                { '@language': 'de', '@value': 'Reifen' }
                            ],
                            'rdfs:comment': [
                                { '@language': 'en', '@value': 'A road tyre.' },
                                { '@language': 'de', '@value': 'Ein Straßenreifen.' }
                            ]
                        },
                        {
                            '@id': 'dppk-tyre:tyreWidth',
                            '@type': 'owl:DatatypeProperty',
                            'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Width' }],
                            'rdfs:comment': [{ '@language': 'en', '@value': 'Section width in mm.' }],
                            'rdfs:domain': { '@id': 'dppk-tyre:Tyre' },
                            'rdfs:range': { '@id': 'xsd:integer' },
                            'dppk:unit': { '@id': 'dppk-unit:Millimeter' },
                            'dppk:visibility': { '@id': 'dppk:Public' },
                            'dppk:governedBy': 'UNECE R30',
                            'dcterms:source': {
                                '@id': 'https://eur-lex.europa.eu/eli/reg/2020/740/2020-06-05/eng',
                                'rdfs:label': [
                                    { '@language': 'en', '@value': 'Regulation (EU) 2020/740' },
                                    { '@language': 'de', '@value': 'Verordnung (EU) 2020/740' }
                                ]
                            },
                            'rdfs:subPropertyOf': { '@id': 'dppk:brand' }
                        },
                        {
                            '@id': 'dppk:sharedDate',
                            '@type': 'owl:DatatypeProperty',
                            'rdfs:label': [
                                { '@language': 'en', '@value': 'Shared Date' },
                                { '@language': 'de', '@value': 'Gemeinsames Datum' }
                            ],
                            'rdfs:domain': { '@id': 'dppk-tyre:Tyre' },
                            'rdfs:range': { '@id': 'xsd:date' }
                        }
                    ]
                }));

                await fs.writeFile(join(contextsDir, 'dpp-tyre.context.jsonld'), JSON.stringify({
                    '@context': {
                        dppk: 'https://dpp-keystone.org/spec/{{VERSION}}/terms#',
                        'dppk-tyre': 'https://dpp-keystone.org/spec/{{VERSION}}/terms/tyre#',
                        xsd: 'http://www.w3.org/2001/XMLSchema#',
                        Tyre: 'dppk-tyre:Tyre',
                        dimensions: {
                            '@id': 'dppk-tyre:Tyre',
                            '@context': {
                                width: {
                                    '@id': 'dppk-tyre:tyreWidth',
                                    '@type': 'xsd:integer',
                                    '@container': '@set'
                                }
                            }
                        }
                    }
                }));

                registry = await buildTermRegistry({
                    ontologyDir: join(regRoot, 'dist', 'spec', 'ontology', 'v3'),
                    contextDir: contextsDir,
                    version: 'v3'
                });
            });

            it('registers AnnotationProperties, skips non-Keystone nodes, and merges duplicate @ids across modules', () => {
                expect(registry.byCurie.has('dppk:governedBy')).toBe(true);
                expect(registry.byCurie.get('dppk:governedBy').kind).toBe('AnnotationProperty');
                expect(registry.byCurie.has('dppkfoo:IgnoredNode')).toBe(false);

                const shared = registry.byCurie.get('dppk:sharedDate');
                expect(shared.definedInModules).toHaveLength(2);
                expect(shared.domains).toEqual(['dppk:Product', 'dppk-tyre:Tyre']);
                expect(shared.label.raw).toHaveLength(2);
            });

            it('preserves extraPredicates, deprecated flag, and builds complete cross-references', () => {
                const legacy = registry.byCurie.get('dppk:legacyCode');
                expect(legacy.deprecated).toBe(true);
                expect(legacy.extraPredicates).toEqual({ 'dppk:customFlag': { nested: true } });

                const product = registry.byCurie.get('dppk:Product');
                expect(product.subClasses).toEqual(['dppk-tyre:Tyre']);
                expect(product.directProperties).toEqual(['dppk:brand', 'dppk:legacyCode', 'dppk:sharedDate']);

                const tyre = registry.byCurie.get('dppk-tyre:Tyre');
                expect(tyre.ancestorChain).toEqual([['dppk:Product', 'dppk-tyre:Tyre']]);
                // Sorted alphabetically by localName (sharedDate before tyreWidth), not raw CURIE ('-' < ':')
                expect(tyre.directProperties).toEqual(['dppk:sharedDate', 'dppk-tyre:tyreWidth']);
                expect(tyre.inheritedProperties).toEqual([
                    { fromClass: 'dppk:Product', properties: ['dppk:brand', 'dppk:legacyCode'] }
                ]);

                expect(registry.byCurie.get('dppk:brand').subProperties).toEqual(['dppk-tyre:tyreWidth']);
                expect(registry.byCurie.get('dppk-unit:Millimeter').usedAsUnitBy).toEqual(['dppk-tyre:tyreWidth']);
                expect(registry.byCurie.get('dppk:Public').usedAsVisibilityBy).toEqual(['dppk:brand', 'dppk-tyre:tyreWidth']);
                expect(registry.byCurie.get('dppk:Public').memberOfEnums).toEqual(['dppk:VisibilityValue']);
                expect(registry.byCurie.get('dppk:Unit').instances).toEqual(['dppk-unit:Millimeter']);
            });

            it('indexes nested scoped JSON-LD contexts even when {{VERSION}} is present', () => {
                const tyreWidth = registry.byCurie.get('dppk-tyre:tyreWidth');
                expect(tyreWidth.contextMappings).toEqual([
                    {
                        contextFile: 'dpp-tyre.context.jsonld',
                        contextDirName: 'dpp-tyre.context',
                        jsonKey: 'width',
                        jsonPath: 'dimensions.width',
                        scopedUnder: 'dppk-tyre:Tyre',
                        typeCoercion: 'xsd:integer',
                        container: '@set',
                        keywords: {
                            '@type': 'xsd:integer',
                            '@container': '@set'
                        }
                    }
                ]);
            });

            it('links all registered internal terms directly, keeps undefined internal CURIEs as <code>, and formats non-HTTP URNs without [object Object]', () => {
                const termsRootDir = join(regRoot, 'dist', 'spec', 'v3', 'terms');
                const currentHtmlPath = join(termsRootDir, 'tyre', 'tyreWidth.html');
                const emittedTermIds = new Set(['dppk-tyre:tyreWidth', 'dppk:brand']);
                const opts = {
                    context: registry.byCurie.get('dppk-tyre:tyreWidth').context,
                    currentHtmlPath,
                    termsRootDir,
                    ontologyDir: join(regRoot, 'dist', 'spec', 'ontology', 'v3'),
                    distDir: join(regRoot, 'dist', 'spec'),
                    registry,
                    emittedTermIds
                };

                // Emitted internal cross-namespace link
                const brandRes = resolveTermHref('dppk:brand', opts);
                expect(brandRes.kind).toBe('internal');
                expect(brandRes.href).toBe('../brand.html');

                // Registered internal term NOT yet emitted in current slice STILL emits a real canonical <a> link (Contract 5)
                const registeredUnemittedHtml = renderTermLink('dppk-tyre:Tyre', opts);
                expect(registeredUnemittedHtml).toContain('<a href="Tyre.html">');
                expect(registeredUnemittedHtml).not.toContain('pending-term-link');

                // Undefined internal Keystone CURIE (NOT in registry): renders as <code>, never a dead link
                const unresolvedRes = resolveTermHref('dppk:MockUndefinedPerson', opts);
                expect(unresolvedRes.kind).toBe('unresolved');
                const unresolvedHtml = renderTermLink('dppk:MockUndefinedPerson', opts);
                expect(unresolvedHtml).toBe('<code>dppk:MockUndefinedPerson</code>');
                expect(unresolvedHtml).not.toContain('pending-term-link');

                // External HTTP CURIE
                const extRes = resolveTermHref('schema:Product', opts);
                expect(extRes.kind).toBe('external');
                expect(extRes.href).toBe('https://schema.org/Product');

                // Non-HTTP URN CURIE renders as <code>, never a broken <a>
                const urnHtml = renderTermLink('cencpr:legacy-1', opts);
                expect(urnHtml).toBe('<code>cencpr:legacy-1</code>');

                // formatPredicateValue never produces [object Object]
                const unknownObjHtml = formatPredicateValue({ nested: true, count: 3 }, opts);
                expect(unknownObjHtml).not.toContain('[object Object]');
                expect(unknownObjHtml).toContain('&quot;nested&quot;:true');
            });

            it('projects 24-language arrays to English in JSON-LD snippets and collapses lists > 12 items', () => {
                const projected = projectJsonLdToEnglish({
                    '@id': 'dppk:Product',
                    'rdfs:label': [
                        { '@language': 'de', '@value': 'Produkt' },
                        { '@language': 'en', '@value': 'Product' }
                    ]
                });
                expect(projected['rdfs:label']).toEqual([{ '@language': 'en', '@value': 'Product' }]);

                const shortList = renderCollapsibleList(Array.from({ length: COLLAPSE_THRESHOLD }, (_, i) => `<a>Item ${i}</a>`));
                expect(shortList).not.toContain('<details');

                const longList = renderCollapsibleList(
                    Array.from({ length: COLLAPSE_THRESHOLD + 1 }, (_, i) => `<a>Item ${i}</a>`),
                    { summaryLabel: 'properties' }
                );
                expect(longList).toContain('<details class="term-collapsible">');
                expect(longList).toContain(`Show all ${COLLAPSE_THRESHOLD + 1} properties`);
            });

            it('renders complete escaped shell with keystone-style.css, spec-docs.css, header before LanguageManager, and universal sections', () => {
                const termsRootDir = join(regRoot, 'dist', 'spec', 'v3', 'terms');
                const legacy = registry.byCurie.get('dppk:legacyCode');
                const currentHtmlPath = join(termsRootDir, legacy.relativeOutputPath);
                const opts = {
                    context: legacy.context,
                    currentHtmlPath,
                    termsRootDir,
                    ontologyDir: join(regRoot, 'dist', 'spec', 'ontology', 'v3'),
                    distDir: join(regRoot, 'dist', 'spec'),
                    registry,
                    emittedTermIds: new Set(registry.allTerms.map((t) => t.curie))
                };

                const bodyHtml = [
                    renderTermHeaderCard(legacy, opts),
                    renderPropertyTable(['dppk:brand'], opts),
                    renderUniversalSections(legacy, opts)
                ].join('\n');

                const pageHtml = renderTermPageShell({
                    term: legacy,
                    bodyHtml,
                    currentHtmlPath,
                    distDir: join(regRoot, 'dist', 'spec'),
                    includeMermaid: false
                });

                expect(pageHtml).toContain('href="../../../branding/css/keystone-style.css"');
                expect(pageHtml).toContain('href="../../../branding/css/spec-docs.css"');
                expect(pageHtml).toContain('data-term-id="dppk:legacyCode"');
                expect(pageHtml).toContain('data-term-kind="DatatypeProperty"');
                expect(pageHtml).toContain('term-deprecated-banner');
                expect(pageHtml).toContain('Legacy &lt;Code&gt;');
                expect(pageHtml).toContain('data-section="additional-annotations"');
                expect(pageHtml).toContain('dppk:customFlag');
                expect(pageHtml).toContain('<code>cencpr:legacy-1</code>');
                expect(pageHtml).not.toContain('[object Object]');
                expect(pageHtml).not.toContain('mermaid');
                expect(pageHtml.indexOf("loadHeader('dpp-header-container'")).toBeLessThan(
                    pageHtml.indexOf("LanguageManager.init('../../../index.i18n.json')")
                );
                expect(escapeHtml('<script>')).toBe('&lt;script&gt;');
                expect(renderSafeI18nSpan({ text: 'A & B', raw: [{ '@language': 'en', '@value': 'A & B' }] })).toContain('A &amp; B');
            });

            it('throws a noisy error if a term localName would clobber namespace redirect index.html', async () => {
                const badRoot = join(TEMP_DIR, 'step-1-0-index-collision');
                const badCore = join(badRoot, 'ontology', 'v3', 'core');
                await fs.mkdir(badCore, { recursive: true });
                await fs.writeFile(join(badCore, 'Bad.jsonld'), JSON.stringify({
                    '@context': { dppk: 'https://dpp-keystone.org/spec/v3/terms#' },
                    '@graph': [{ '@id': 'dppk:index', '@type': 'rdfs:Class' }]
                }));
                await expect(buildTermRegistry({
                    ontologyDir: join(badRoot, 'ontology', 'v3'),
                    version: 'v3'
                })).rejects.toThrow(/Reserved term localName/);
            });
        });
    });

    describe('Step 1.1: Default dppk: Property Canonical Pages', () => {
        it('generates canonical pages for default dppk: properties only (including AnnotationProperty, deprecated, extraPredicates, and emittedTermIds gating)', async () => {
            const propRoot = join(TEMP_DIR, 'step-1-1-default-props');
            const distSpecDir = join(propRoot, 'dist', 'spec');
            const coreDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'core');
            const sectorsDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const contextsDir = join(distSpecDir, 'contexts', KEYSTONE_VERSION);
            const termsRootDir = join(distSpecDir, KEYSTONE_VERSION, 'terms');

            await fs.mkdir(coreDir, { recursive: true });
            await fs.mkdir(sectorsDir, { recursive: true });
            await fs.mkdir(contextsDir, { recursive: true });
            await fs.mkdir(termsRootDir, { recursive: true });

            // Existing namespace redirect index.html must remain untouched
            const redirectStub = '<meta http-equiv="refresh" content="0; url=/spec/ontology/v3/dpp-ontology.jsonld">';
            await fs.writeFile(join(termsRootDir, 'index.html'), redirectStub);

            await fs.writeFile(join(coreDir, 'Props.jsonld'), JSON.stringify({
                '@context': {
                    rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    dcterms: 'http://purl.org/dc/terms/',
                    skos: 'http://www.w3.org/2004/02/skos/core#',
                    schema: 'https://schema.org/',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-unit': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Props.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Props Test Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk:Product',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Product' }]
                    },
                    {
                        '@id': 'dppk:Component',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Component' }]
                    },
                    {
                        '@id': 'dppk:visibility',
                        '@type': 'owl:AnnotationProperty',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Visibility' },
                            { '@language': 'de', '@value': 'Sichtbarkeit' }
                        ],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Access tier for a property.' }],
                        'rdfs:range': { '@id': 'dppk:VisibilityValue' }
                    },
                    {
                        '@id': 'dppk:Public',
                        '@type': 'dppk:VisibilityValue',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Public' },
                            { '@language': 'de', '@value': 'Öffentlich' }
                        ]
                    },
                    {
                        '@id': 'dppk-unit:Percent',
                        '@type': 'dppk:Unit',
                        'dppk:unitSymbol': '%',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Percent' }]
                    },
                    {
                        '@id': 'dppk:baseMetric',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Base Metric' },
                            { '@language': 'de', '@value': 'Basismetrik' }
                        ],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'A base metric property.' },
                            { '@language': 'de', '@value': 'Eine Basismetrik-Eigenschaft.' }
                        ],
                        'rdfs:domain': { '@id': 'dppk:Product' },
                        'rdfs:range': { '@id': 'xsd:double' }
                    },
                    {
                        '@id': 'dppk:recycledRatio',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Recycled Ratio' },
                            { '@language': 'de', '@value': 'Recyclinganteil' }
                        ],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'Percentage of recycled material.' },
                            { '@language': 'de', '@value': 'Prozentsatz an recyceltem Material.' }
                        ],
                        'schema:domainIncludes': [
                            { '@id': 'dppk:Product' },
                            { '@id': 'dppk:Component' }
                        ],
                        'rdfs:range': { '@id': 'xsd:double' },
                        'rdfs:subPropertyOf': { '@id': 'dppk:baseMetric' },
                        'dppk:unit': { '@id': 'dppk-unit:Percent' },
                        'dppk:visibility': { '@id': 'dppk:Public' },
                        'dppk:governedBy': 'ISO 14021',
                        'dcterms:source': {
                            '@id': 'https://eur-lex.europa.eu/eli/reg/2024/1781/oj',
                            'rdfs:label': [
                                { '@language': 'en', '@value': 'ESPR Regulation (EU) 2024/1781' },
                                { '@language': 'de', '@value': 'ESPR-Verordnung (EU) 2024/1781' }
                            ]
                        },
                        'skos:exactMatch': { '@id': 'schema:value' },
                        'rdfs:seeAlso': { '@id': 'https://example.org/recycled-spec' },
                        'dppk:experimentalNote': 'Draft ESPR indicator'
                    },
                    {
                        '@id': 'dppk:hasParent',
                        '@type': 'owl:ObjectProperty',
                        'owl:deprecated': true,
                        'owl:inverseOf': { '@id': 'dppk:baseMetric' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Has Parent' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Deprecated parent relation.' }],
                        'rdfs:domain': { '@id': 'dppk:Product' },
                        'rdfs:range': { '@id': 'dppk:Product' }
                    },
                    {
                        '@id': 'dppk:governedBy',
                        '@type': 'owl:AnnotationProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Governed By' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Normative standard name.' }],
                        'rdfs:range': { '@id': 'xsd:string' }
                    }
                ]
            }));

            await fs.writeFile(join(sectorsDir, 'SubNs.jsonld'), JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/SubNs.jsonld`,
                '@type': 'owl:Ontology',
                '@graph': [
                    {
                        '@id': 'dppk-tyre:tyreProp',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Prop' }],
                        'rdfs:range': { '@id': 'xsd:string' }
                    }
                ]
            }));

            await fs.writeFile(join(contextsDir, 'dpp-core.context.jsonld'), JSON.stringify({
                '@context': {
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    recycledRatio: {
                        '@id': 'dppk:recycledRatio',
                        '@type': 'xsd:double'
                    }
                }
            }));

            const { generatedFiles } = await generateCanonicalTermPages({
                ontologyDir: join(distSpecDir, 'ontology', KEYSTONE_VERSION),
                contextDir: contextsDir,
                termsRootDir,
                distDir: distSpecDir,
                version: KEYSTONE_VERSION,
                filter: (term) => isPropertyKind(term.kind) && term.namespace === ''
            });

            // Emitted: baseMetric, recycledRatio, hasParent, governedBy, visibility (5 default dppk: properties)
            expect(generatedFiles).toHaveLength(5);
            // Must NOT emit classes or sub-namespace properties yet in Step 1.1
            await expect(fs.access(join(termsRootDir, 'Product.html'))).rejects.toThrow();
            await expect(fs.access(join(termsRootDir, 'tyre', 'tyreProp.html'))).rejects.toThrow();
            // Redirect index.html preserved untouched
            expect(await fs.readFile(join(termsRootDir, 'index.html'), 'utf-8')).toBe(redirectStub);

            // Inspect recycledRatio.html (full DatatypeProperty)
            const ratioHtml = await fs.readFile(join(termsRootDir, 'recycledRatio.html'), 'utf-8');
            expect(ratioHtml).toContain('data-term-id="dppk:recycledRatio"');
            expect(ratioHtml).toContain('data-term-kind="DatatypeProperty"');
            expect(ratioHtml).toContain('data-term-namespace="default"');
            expect(ratioHtml).toContain('term-badge--property');
            expect(ratioHtml).toContain('Datatype Property');
            expect(ratioHtml).toContain('href="../../../branding/css/keystone-style.css"');
            expect(ratioHtml).toContain('href="../../../branding/css/spec-docs.css"');
            // Direct canonical links for all registered terms (no .pending-term-link), multi-item Used on types as vertical list, and linked Visibility annotation header
            expect(ratioHtml).toContain('<a href="baseMetric.html">');
            expect(ratioHtml).not.toContain('pending-term-link');
            expect(ratioHtml).toContain('<ul class="term-ref-list">');
            expect(ratioHtml).toContain('<li><a href="Product.html">');
            expect(ratioHtml).toContain('<li><a href="Component.html">');
            expect(ratioHtml).toContain('<a href="unit/Percent.html">');
            expect(ratioHtml).toContain('<th scope="row"><a href="visibility.html">');
            expect(ratioHtml).toContain('<a href="Public.html">');
            expect(ratioHtml).toContain('term-unit-symbol-badge">%</span>');
            // Legislative sources (dcterms:source) and governing technical standards (dppk:governedBy) must be separate sections
            const sourcesSectionMatch = ratioHtml.match(/<section class="term-section" data-section="sources">[\s\S]*?<\/section>/);
            const govSectionMatch = ratioHtml.match(/<section class="term-section" data-section="governing-standards">[\s\S]*?<\/section>/);
            expect(sourcesSectionMatch).not.toBeNull();
            expect(govSectionMatch).not.toBeNull();
            expect(sourcesSectionMatch[0]).toContain('<h2>Legislative Sources</h2>');
            expect(sourcesSectionMatch[0]).toContain('https://eur-lex.europa.eu/eli/reg/2024/1781/oj');
            expect(sourcesSectionMatch[0]).toContain('ESPR-Verordnung (EU) 2024/1781');
            expect(sourcesSectionMatch[0]).not.toContain('ISO 14021');
            expect(govSectionMatch[0]).toContain('<h2>Governing Standards</h2>');
            expect(govSectionMatch[0]).toContain('ISO 14021');
            expect(govSectionMatch[0]).not.toContain('<a ');
            expect(govSectionMatch[0]).not.toContain('eur-lex.europa.eu');
            expect(ratioHtml).toContain('https://schema.org/value');
            expect(ratioHtml).toContain('https://example.org/recycled-spec');
            expect(ratioHtml).toContain('dppk:experimentalNote');
            expect(ratioHtml).toContain('Draft ESPR indicator');
            expect(ratioHtml).toContain('dpp-core.context.jsonld');
            expect(ratioHtml).toContain('<code>recycledRatio</code>');
            expect(ratioHtml).toContain('Recyclinganteil');
            expect(ratioHtml).toContain('Prozentsatz an recyceltem Material.');
            expect(ratioHtml).not.toContain('[object Object]');

            // Inspect baseMetric.html (reverse subProperties pill link to recycledRatio.html)
            const baseHtml = await fs.readFile(join(termsRootDir, 'baseMetric.html'), 'utf-8');
            expect(baseHtml).toContain('Sub-properties');
            expect(baseHtml).toContain('<a href="recycledRatio.html" class="pill-link">dppk:recycledRatio</a>');

            // Inspect hasParent.html (deprecated + inverseOf)
            const deprecatedHtml = await fs.readFile(join(termsRootDir, 'hasParent.html'), 'utf-8');
            expect(deprecatedHtml).toContain('term-deprecated-banner');
            expect(deprecatedHtml).toContain('term-badge--deprecated');
            expect(deprecatedHtml).toContain('Inverse of');
            expect(deprecatedHtml).toContain('<a href="baseMetric.html">');

            // Inspect governedBy.html (AnnotationProperty)
            const annotHtml = await fs.readFile(join(termsRootDir, 'governedBy.html'), 'utf-8');
            expect(annotHtml).toContain('data-term-kind="AnnotationProperty"');
            expect(annotHtml).toContain('Annotation Property');
        });

        it('emits real default dppk: property pages in dist/spec/v3/terms/ with valid i18n keys and zero [object Object]', async () => {
            const termsDir = join(PROJECT_ROOT, 'dist', 'spec', KEYSTONE_VERSION, 'terms');

            // Verify meta-refresh redirect at terms/index.html is preserved
            const redirectHtml = await fs.readFile(join(termsDir, 'index.html'), 'utf-8');
            expect(redirectHtml).toContain('http-equiv="refresh"');

            // Verify key real default-namespace properties exist and render expected rich content
            const upiHtml = await fs.readFile(join(termsDir, 'uniqueProductIdentifier.html'), 'utf-8');
            expect(upiHtml).toContain('data-term-id="dppk:uniqueProductIdentifier"');
            expect(upiHtml).toContain('data-term-kind="ObjectProperty"');
            expect(upiHtml).toContain('<ul class="term-ref-list">');
            expect(upiHtml).toContain('<li><a href="Component.html">');
            expect(upiHtml).toContain('<li><a href="DigitalProductPassport.html">');
            expect(upiHtml).toContain('<li><a href="Product.html">');
            expect(upiHtml).toContain('<th scope="row"><a href="visibility.html">');
            expect(upiHtml).toContain('<a href="Public.html">');
            const upiSourcesMatch = upiHtml.match(/<section class="term-section" data-section="sources">[\s\S]*?<\/section>/);
            const upiGovMatch = upiHtml.match(/<section class="term-section" data-section="governing-standards">[\s\S]*?<\/section>/);
            expect(upiSourcesMatch).not.toBeNull();
            expect(upiGovMatch).not.toBeNull();
            expect(upiSourcesMatch[0]).toContain('https://eur-lex.europa.eu/');
            expect(upiSourcesMatch[0]).not.toContain('hEN18219');
            expect(upiGovMatch[0]).toContain('hEN18219');
            expect(upiGovMatch[0]).not.toContain('<a ');
            expect(upiHtml).toContain('https://schema.org/productID');
            expect(upiHtml).toContain('dpp-core.context.jsonld');
            expect(upiHtml).toContain('data-i18n=');

            const pctHtml = await fs.readFile(join(termsDir, 'componentPercentage.html'), 'utf-8');
            expect(pctHtml).toContain('data-term-id="dppk:componentPercentage"');
            expect(pctHtml).toContain('data-term-kind="DatatypeProperty"');
            expect(pctHtml).toContain('<a href="unit/Percent.html">');
            expect(pctHtml).toContain('term-unit-symbol-badge">%</span>');
            // Scoped context mappings show linked Scoped Under parent and never show the old Container (@container) column
            const pctCtxMatch = pctHtml.match(/<section class="term-section" data-section="context-mappings">[\s\S]*?<\/section>/);
            expect(pctCtxMatch).not.toBeNull();
            expect(pctCtxMatch[0]).toContain('<th data-col-key="scoped-under">Scoped Under</th>');
            expect(pctCtxMatch[0]).toContain('<a href="postConsumerRecycledMaterialComposition.html">dppk:postConsumerRecycledMaterialComposition</a>');
            expect(pctCtxMatch[0]).not.toContain('Container (<code>@container</code>)');

            const gtinHtml = await fs.readFile(join(termsDir, 'gtin.html'), 'utf-8');
            expect(gtinHtml).toContain('data-term-id="dppk:gtin"');
            expect(gtinHtml).toContain('https://schema.org/gtin');
            expect(gtinHtml).not.toContain('>Expanded By</th>');

            const dppIdHtml = await fs.readFile(join(termsDir, 'digitalProductPassportId.html'), 'utf-8');
            expect(dppIdHtml).toContain('data-term-id="dppk:digitalProductPassportId"');
            expect(dppIdHtml).toContain('<th data-col-key="expanded-by">Expanded By</th>');
            expect(dppIdHtml).toContain('<code>@type: @id</code>');

            // Verify all generated .html files in dist/spec/v3/terms/ have zero [object Object], zero .pending-term-link, and valid root i18n keys
            const rootI18n = JSON.parse(await fs.readFile(join(PROJECT_ROOT, 'index.i18n.json'), 'utf-8'));
            const validRootKeys = new Set(Object.keys(rootI18n));
            const entries = await fs.readdir(termsDir, { withFileTypes: true });
            const generatedPropHtmls = entries.filter((e) => e.isFile() && e.name.endsWith('.html') && e.name !== 'index.html');
            expect(generatedPropHtmls.length).toBeGreaterThan(50);

            const i18nKeyRegex = /data-i18n-key=["']([^"']+)["']/g;
            for (const entry of generatedPropHtmls) {
                const html = await fs.readFile(join(termsDir, entry.name), 'utf-8');
                expect(html).not.toContain('[object Object]');
                expect(html).not.toContain('pending-term-link');
                let match;
                while ((match = i18nKeyRegex.exec(html)) !== null) {
                    expect(validRootKeys.has(match[1])).toBe(true);
                }
            }
        });

        it('contains no paid-standard storefront URLs (e.g. dinmedia.de) in dcterms:source and records DIN DKE SPEC 99100 in dppk:governedBy', async () => {
            const realRegistry = await buildTermRegistry({
                ontologyDir: join(PROJECT_ROOT, 'dist', 'spec', 'ontology', KEYSTONE_VERSION),
                contextDir: join(PROJECT_ROOT, 'dist', 'spec', 'contexts', KEYSTONE_VERSION),
                version: KEYSTONE_VERSION
            });

            const paidStandardHostRegex = /(?:dinmedia\.de|beuth\.de|webstore\.iec\.ch|iso\.org\/standard)/i;
            const offendingTerms = [];
            for (const term of realRegistry.allTerms) {
                for (const src of term.sources) {
                    if (src.id && paidStandardHostRegex.test(src.id)) {
                        offendingTerms.push(`${term.curie} -> ${src.id}`);
                    }
                }
            }
            expect(offendingTerms).toEqual([]);

            const batteryDinTerms = [
                'dppk:carbonFootprintAbsolute',
                'dppk:supplyChainIndices',
                'dppk:certifiedUsableEnergy',
                'dppk:remainingUsableEnergy',
                'dppk:selfDischargeInitial',
                'dppk:selfDischargeCurrent',
                'dppk:eventsOvercharge'
            ];
            for (const curie of batteryDinTerms) {
                const term = realRegistry.byCurie.get(curie);
                expect(term).toBeDefined();
                expect(term.governedBy).toContain('DIN DKE SPEC 99100');
            }
        });
    });

    describe('Step 1.2: Sub-Namespace dppk-<ns>: Property Canonical Pages', () => {
        it('generates canonical pages for sub-namespace properties with nested relative paths, cross-namespace links, and preserved redirects', async () => {
            const subPropRoot = join(TEMP_DIR, 'step-1-2-subns-props');
            const distSpecDir = join(subPropRoot, 'dist', 'spec');
            const coreDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'core');
            const sectorsDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const contextsDir = join(distSpecDir, 'contexts', KEYSTONE_VERSION);
            const termsRootDir = join(distSpecDir, KEYSTONE_VERSION, 'terms');
            const tyreTermsDir = join(termsRootDir, 'tyre');

            await fs.mkdir(coreDir, { recursive: true });
            await fs.mkdir(sectorsDir, { recursive: true });
            await fs.mkdir(contextsDir, { recursive: true });
            await fs.mkdir(tyreTermsDir, { recursive: true });

            // Existing namespace redirects must remain untouched
            const rootRedirectStub = '<meta http-equiv="refresh" content="0; url=/spec/ontology/v3/dpp-ontology.jsonld">';
            const tyreRedirectStub = '<meta http-equiv="refresh" content="0; url=/spec/ontology/v3/sectors/Tyre.jsonld">';
            await fs.writeFile(join(termsRootDir, 'index.html'), rootRedirectStub);
            await fs.writeFile(join(tyreTermsDir, 'index.html'), tyreRedirectStub);

            await fs.writeFile(join(coreDir, 'Core.jsonld'), JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-unit': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Core.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Core Test Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk:Product',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Product' }]
                    },
                    {
                        '@id': 'dppk:baseProp',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Base Property' }],
                        'rdfs:range': { '@id': 'xsd:integer' }
                    },
                    {
                        '@id': 'dppk:visibility',
                        '@type': 'owl:AnnotationProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Visibility' }]
                    },
                    {
                        '@id': 'dppk:unit',
                        '@type': 'owl:ObjectProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Unit of Measurement' }]
                    },
                    {
                        '@id': 'dppk:Public',
                        '@type': 'dppk:VisibilityValue',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Public' }]
                    },
                    {
                        '@id': 'dppk-unit:Millimeter',
                        '@type': 'dppk:Unit',
                        'dppk:unitSymbol': 'mm',
                        'rdfs:label': [{ '@language': 'en', '@value': 'mm' }]
                    }
                ]
            }));

            await fs.writeFile(join(sectorsDir, 'Tyre.jsonld'), JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    dcterms: 'http://purl.org/dc/terms/',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`,
                    'dppk-unit': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Tyre.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Tyre Test Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk-tyre:Tyre',
                        '@type': 'rdfs:Class',
                        'rdfs:subClassOf': { '@id': 'dppk:Product' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre' }]
                    },
                    {
                        '@id': 'dppk-tyre:tyreProp',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Tyre Width' },
                            { '@language': 'de', '@value': 'Reifenbreite' }
                        ],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'Section width in millimetres.' },
                            { '@language': 'de', '@value': 'Querschnittsbreite in Millimetern.' }
                        ],
                        'rdfs:domain': { '@id': 'dppk-tyre:Tyre' },
                        'rdfs:range': { '@id': 'xsd:integer' },
                        'rdfs:subPropertyOf': { '@id': 'dppk:baseProp' },
                        'dppk:unit': { '@id': 'dppk-unit:Millimeter' },
                        'dppk:visibility': { '@id': 'dppk:Public' },
                        'dppk:governedBy': 'UNECE Regulation No 30',
                        'dcterms:source': {
                            '@id': 'https://eur-lex.europa.eu/eli/reg/2020/740/2020-06-05/eng',
                            'rdfs:label': [{ '@language': 'en', '@value': 'Regulation (EU) 2020/740' }]
                        }
                    }
                ]
            }));

            await fs.writeFile(join(contextsDir, 'dpp-tyre.context.jsonld'), JSON.stringify({
                '@context': {
                    'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`,
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    tyreProp: {
                        '@id': 'dppk-tyre:tyreProp',
                        '@type': 'xsd:integer'
                    }
                }
            }));

            const { generatedFiles } = await generateCanonicalTermPages({
                ontologyDir: join(distSpecDir, 'ontology', KEYSTONE_VERSION),
                contextDir: contextsDir,
                termsRootDir,
                distDir: distSpecDir,
                version: KEYSTONE_VERSION,
                filter: (term) => isPropertyKind(term.kind)
            });

            // baseProp, visibility, unit, tyreProp
            expect(generatedFiles).toHaveLength(4);
            // Preserved redirects untouched
            expect(await fs.readFile(join(termsRootDir, 'index.html'), 'utf-8')).toBe(rootRedirectStub);
            expect(await fs.readFile(join(tyreTermsDir, 'index.html'), 'utf-8')).toBe(tyreRedirectStub);

            const tyrePropHtml = await fs.readFile(join(tyreTermsDir, 'tyreProp.html'), 'utf-8');
            expect(tyrePropHtml).toContain('data-term-id="dppk-tyre:tyreProp"');
            expect(tyrePropHtml).toContain('data-term-kind="DatatypeProperty"');
            expect(tyrePropHtml).toContain('data-term-namespace="tyre"');
            // Nested 4-level relative asset paths from dist/spec/v3/terms/tyre/tyreProp.html
            expect(tyrePropHtml).toContain('href="../../../../branding/css/keystone-style.css"');
            expect(tyrePropHtml).toContain('href="../../../../branding/css/spec-docs.css"');
            expect(tyrePropHtml).toContain("loadHeader('dpp-header-container', '../../../..')");
            expect(tyrePropHtml).toContain("LanguageManager.init('../../../../index.i18n.json')");
            // Namespace breadcrumb: terms / tyre / tyreProp
            expect(tyrePropHtml).toContain('<span>terms</span><span class="term-breadcrumb-sep">/</span><span>tyre</span><span class="term-breadcrumb-sep">/</span><span>tyreProp</span>');
            // Cross-namespace and same-namespace links
            expect(tyrePropHtml).toContain('href="Tyre.html"');
            expect(tyrePropHtml).toContain('href="../baseProp.html"');
            expect(tyrePropHtml).toContain('href="../visibility.html"');
            expect(tyrePropHtml).toContain('href="../Public.html"');
            expect(tyrePropHtml).toContain('href="../unit.html"');
            expect(tyrePropHtml).toContain('href="../unit/Millimeter.html"');
            expect(tyrePropHtml).toContain('term-unit-symbol-badge">mm</span>');
            expect(tyrePropHtml).toContain('dpp-tyre.context.jsonld');
            expect(tyrePropHtml).toContain('Reifenbreite');
            expect(tyrePropHtml).toContain('Querschnittsbreite in Millimetern.');
            expect(tyrePropHtml).not.toContain('[object Object]');
            expect(tyrePropHtml).not.toContain('pending-term-link');
        });

        it('emits real sub-namespace property pages in dist/spec/v3/terms/<ns>/ and preserves namespace redirects', async () => {
            const termsDir = join(PROJECT_ROOT, 'dist', 'spec', KEYSTONE_VERSION, 'terms');

            // Namespace meta-refresh redirects preserved
            for (const ns of ['tyre', 'epd', 'signature']) {
                const redirectHtml = await fs.readFile(join(termsDir, ns, 'index.html'), 'utf-8');
                expect(redirectHtml).toContain('http-equiv="refresh"');
            }

            // dppk-tyre:tyreClass
            const tyreClassHtml = await fs.readFile(join(termsDir, 'tyre', 'tyreClass.html'), 'utf-8');
            expect(tyreClassHtml).toContain('data-term-id="dppk-tyre:tyreClass"');
            expect(tyreClassHtml).toContain('data-term-kind="ObjectProperty"');
            expect(tyreClassHtml).toContain('data-term-namespace="tyre"');
            expect(tyreClassHtml).toContain('href="../../../../branding/css/keystone-style.css"');
            expect(tyreClassHtml).toContain('href="../../../../branding/css/spec-docs.css"');
            expect(tyreClassHtml).toContain('href="Tyre.html"');
            expect(tyreClassHtml).toContain('href="TyreClassValue.html"');
            expect(tyreClassHtml).toContain('href="../visibility.html"');
            expect(tyreClassHtml).toContain('href="../Public.html"');
            expect(tyreClassHtml).toContain('dpp-tyre.context.jsonld');
            expect(tyreClassHtml).toContain('https://eur-lex.europa.eu/');
            expect(tyreClassHtml).toContain('UNECE Regulation No 117');

            // dppk-tyre:tyreSectionWidth
            const widthHtml = await fs.readFile(join(termsDir, 'tyre', 'tyreSectionWidth.html'), 'utf-8');
            expect(widthHtml).toContain('data-term-id="dppk-tyre:tyreSectionWidth"');
            expect(widthHtml).toContain('data-term-kind="DatatypeProperty"');
            expect(widthHtml).toContain('href="../unit/Millimeter.html"');
            expect(widthHtml).toContain('term-unit-symbol-badge">mm</span>');
            expect(widthHtml).toContain('href="../Public.html"');
            expect(widthHtml).toContain('href="../visibility.html"');
            expect(widthHtml).toContain('https://eur-lex.europa.eu/');
            expect(widthHtml).toContain('dpp-tyre.context.jsonld');

            // dppk-epd:gwp (core/EPDIndicators.jsonld)
            const gwpHtml = await fs.readFile(join(termsDir, 'epd', 'gwp.html'), 'utf-8');
            expect(gwpHtml).toContain('data-term-id="dppk-epd:gwp"');
            expect(gwpHtml).toContain('data-term-kind="ObjectProperty"');
            expect(gwpHtml).toContain('data-term-namespace="epd"');
            expect(gwpHtml).toContain('href="../EPDBlock.html"');
            expect(gwpHtml).toContain('href="indicator.html"');
            expect(gwpHtml).toContain('href="../unit/KilogramCO2Equivalent.html"');
            expect(gwpHtml).toContain('EN 15804:2012+A2:2019');

            // dppk-signature:cryptosuite (core/Signature.jsonld)
            const suiteHtml = await fs.readFile(join(termsDir, 'signature', 'cryptosuite.html'), 'utf-8');
            expect(suiteHtml).toContain('data-term-id="dppk-signature:cryptosuite"');
            expect(suiteHtml).toContain('data-term-kind="DatatypeProperty"');
            expect(suiteHtml).toContain('data-term-namespace="signature"');
            expect(suiteHtml).toContain('href="CryptographicProof.html"');
            expect(suiteHtml).toContain('https://w3id.org/security#cryptosuite');
            expect(suiteHtml).toContain('W3C Verifiable Credential Data Integrity 1.0');

            // Verify every sub-namespace HTML file has zero [object Object], zero pending-term-link, and valid root i18n keys
            const rootI18n = JSON.parse(await fs.readFile(join(PROJECT_ROOT, 'index.i18n.json'), 'utf-8'));
            const validRootKeys = new Set(Object.keys(rootI18n));
            const i18nKeyRegex = /data-i18n-key=["']([^"']+)["']/g;
            let totalSubNsPages = 0;

            const topEntries = await fs.readdir(termsDir, { withFileTypes: true });
            for (const dirent of topEntries) {
                if (!dirent.isDirectory()) continue;
                const subFiles = await fs.readdir(join(termsDir, dirent.name), { withFileTypes: true });
                for (const file of subFiles) {
                    if (!file.isFile() || !file.name.endsWith('.html') || file.name === 'index.html') continue;
                    totalSubNsPages++;
                    const html = await fs.readFile(join(termsDir, dirent.name, file.name), 'utf-8');
                    expect(html).not.toContain('[object Object]');
                    expect(html).not.toContain('pending-term-link');
                    let match;
                    while ((match = i18nKeyRegex.exec(html)) !== null) {
                        expect(validRootKeys.has(match[1])).toBe(true);
                    }
                }
            }
            expect(totalSubNsPages).toBeGreaterThan(50);
        });
    });

    describe('Step 1.3: Default dppk: Class & Datatype Canonical Pages', () => {
        it('renders Class and Datatype pages with localName-sorted properties, Instances tables, Class Details above JSON-LD, zero Mermaid, and excludes Enum/sub-ns classes', async () => {
            const classRoot = join(TEMP_DIR, 'step-1-3-default-classes');
            const distSpecDir = join(classRoot, 'dist', 'spec');
            const coreDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'core');
            const sectorsDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const contextsDir = join(distSpecDir, 'contexts', KEYSTONE_VERSION);
            const termsRootDir = join(distSpecDir, KEYSTONE_VERSION, 'terms');

            await fs.mkdir(coreDir, { recursive: true });
            await fs.mkdir(sectorsDir, { recursive: true });
            await fs.mkdir(contextsDir, { recursive: true });
            await fs.mkdir(termsRootDir, { recursive: true });

            await fs.writeFile(join(coreDir, 'Classes.jsonld'), JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    skos: 'http://www.w3.org/2004/02/skos/core#',
                    schema: 'https://schema.org/',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-eprel': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/eprel#`,
                    'dppk-unit': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Classes.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Classes Test Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk:Product',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Product' },
                            { '@language': 'de', '@value': 'Produkt' }
                        ],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Base product class.' }],
                        'skos:exactMatch': { '@id': 'schema:Product' }
                    },
                    {
                        '@id': 'dppk:SubProduct',
                        '@type': 'rdfs:Class',
                        'rdfs:subClassOf': { '@id': 'dppk:Product' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Sub Product' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Specialized product.' }]
                    },
                    {
                        '@id': 'dppk:Component',
                        '@type': 'rdfs:Class',
                        'dppk:visibility': { '@id': 'dppk:Public' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Component' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'A product component.' }]
                    },
                    {
                        '@id': 'dppk:Unit',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Unit' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'A unit of measurement.' }]
                    },
                    {
                        '@id': 'dppk:Standalone',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Standalone' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Class with non-unit typed instances.' }]
                    },
                    {
                        '@id': 'dppk:SampleInstanceB',
                        '@type': 'dppk:Standalone',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Sample B' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Second sample instance.' }]
                    },
                    {
                        '@id': 'dppk:SampleInstanceA',
                        '@type': 'dppk:Standalone',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Sample A' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'First sample instance.' }]
                    },
                    {
                        '@id': 'dppk:KgWeightLiteral',
                        '@type': 'rdfs:Datatype',
                        'rdfs:subClassOf': { '@id': 'xsd:double' },
                        'dppk:unit': { '@id': 'dppk-unit:Kilogram' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Kilogram Weight Literal' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Weight in kilograms.' }]
                    },
                    {
                        '@id': 'dppk:VisibilityValue',
                        '@type': 'rdfs:Class',
                        'owl:oneOf': [{ '@id': 'dppk:Public' }],
                        'rdfs:label': [{ '@language': 'en', '@value': 'Visibility Value' }]
                    },
                    {
                        '@id': 'dppk:Public',
                        '@type': 'dppk:VisibilityValue',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Public' }]
                    },
                    {
                        '@id': 'dppk:visibility',
                        '@type': 'owl:AnnotationProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Visibility' }]
                    },
                    {
                        '@id': 'dppk:unit',
                        '@type': 'owl:ObjectProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Unit of Measurement' }]
                    },
                    {
                        '@id': 'dppk-unit:Percent',
                        '@type': 'dppk:Unit',
                        'dppk:unitSymbol': '%',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Percent' },
                            { '@language': 'de', '@value': 'Prozent' }
                        ],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Parts per hundred.' }]
                    },
                    {
                        '@id': 'dppk-unit:Kilogram',
                        '@type': 'dppk:Unit',
                        'dppk:unitSymbol': 'kg',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Kilogram' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'SI base unit of mass.' }]
                    },
                    {
                        '@id': 'dppk:zetaProp',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Zeta Property' }],
                        'rdfs:domain': { '@id': 'dppk:Product' },
                        'rdfs:range': { '@id': 'xsd:string' }
                    },
                    {
                        '@id': 'dppk-eprel:eprelStartDate',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'EPREL Start Date' }],
                        'rdfs:domain': { '@id': 'dppk:Product' },
                        'rdfs:range': { '@id': 'xsd:date' }
                    },
                    {
                        '@id': 'dppk:alphaProp',
                        '@type': 'owl:ObjectProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Alpha Component' }],
                        'rdfs:domain': { '@id': 'dppk:Product' },
                        'rdfs:range': { '@id': 'dppk:Component' }
                    },
                    {
                        '@id': 'dppk:subProp',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Sub Property' }],
                        'rdfs:domain': { '@id': 'dppk:SubProduct' },
                        'rdfs:range': { '@id': 'xsd:string' }
                    }
                ]
            }));

            await fs.writeFile(join(sectorsDir, 'Tyre.jsonld'), JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Tyre.jsonld`,
                '@type': 'owl:Ontology',
                '@graph': [
                    {
                        '@id': 'dppk-tyre:Tyre',
                        '@type': 'rdfs:Class',
                        'rdfs:subClassOf': { '@id': 'dppk:Product' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre' }]
                    }
                ]
            }));

            const { generatedFiles } = await generateCanonicalTermPages({
                ontologyDir: join(distSpecDir, 'ontology', KEYSTONE_VERSION),
                contextDir: contextsDir,
                termsRootDir,
                distDir: distSpecDir,
                version: KEYSTONE_VERSION,
                filter: (term) => (term.kind === 'Class' || term.kind === 'Datatype') && term.namespace === ''
            });

            // Product, SubProduct, Component, Unit, Standalone, KgWeightLiteral
            expect(generatedFiles).toHaveLength(6);
            // Must NOT emit EnumerationClass or sub-namespace classes yet in Step 1.3
            await expect(fs.access(join(termsRootDir, 'VisibilityValue.html'))).rejects.toThrow();
            await expect(fs.access(join(termsRootDir, 'tyre', 'Tyre.html'))).rejects.toThrow();

            // Product.html: direct properties sorted by localName (alphaProp -> eprelStartDate -> zetaProp),
            // subtypes, ZERO Mermaid, and Class Details (facts) directly above raw-jsonld
            const productHtml = await fs.readFile(join(termsRootDir, 'Product.html'), 'utf-8');
            expect(productHtml).toContain('data-term-id="dppk:Product"');
            expect(productHtml).toContain('data-term-kind="Class"');
            expect(productHtml).toContain('data-section="properties"');
            expect(productHtml).toContain('<span data-i18n-key="properties-header">Properties</span>');
            expect(productHtml).toContain('data-section="subtypes"');
            expect(productHtml).toContain('<h2>More Specific Types</h2>');
            expect(productHtml).toContain('<a href="SubProduct.html" class="pill-link">dppk:SubProduct</a>');
            expect(productHtml).toContain('<a href="tyre/Tyre.html" class="pill-link">dppk-tyre:Tyre</a>');
            expect(productHtml).not.toContain('data-section="diagram"');
            expect(productHtml).not.toContain('mermaid.esm.min.mjs');

            const directPropsMatch = productHtml.match(/<tbody data-property-group="direct">[\s\S]*?<\/tbody>/);
            expect(directPropsMatch).not.toBeNull();
            const alphaIdx = directPropsMatch[0].indexOf('href="alphaProp.html"');
            const eprelIdx = directPropsMatch[0].indexOf('href="eprel/eprelStartDate.html"');
            const zetaIdx = directPropsMatch[0].indexOf('href="zetaProp.html"');
            expect(alphaIdx).toBeGreaterThan(-1);
            expect(eprelIdx).toBeGreaterThan(alphaIdx);
            expect(zetaIdx).toBeGreaterThan(eprelIdx);

            // Section order on Class page: properties -> ... -> alignments -> facts (Class Details) -> raw-jsonld
            const productSections = [...productHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(productSections[0]).toBe('header');
            expect(productSections[1]).toBe('properties');
            expect(productSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            // SubProduct.html: hierarchy breadcrumb, unified direct + inherited properties table (sorted by localName), zero Mermaid
            const subHtml = await fs.readFile(join(termsRootDir, 'SubProduct.html'), 'utf-8');
            expect(subHtml).toContain('<a href="Product.html">dppk:Product</a><span class="term-breadcrumb-sep">&gt;</span><strong>dppk:SubProduct</strong>');
            expect(subHtml).toContain('data-section="properties"');
            expect(subHtml).toContain('<tbody data-property-group="direct">');
            expect(subHtml).toContain('href="subProp.html"');
            const inheritedMatch = subHtml.match(/<tbody data-property-group="inherited" data-from-class="dppk:Product">[\s\S]*?<\/tbody>/);
            expect(inheritedMatch).not.toBeNull();
            expect(inheritedMatch[0]).toContain('<th colspan="3" scope="colgroup">Properties from <a href="Product.html">dppk:Product</a></th>');
            expect(inheritedMatch[0].indexOf('href="alphaProp.html"')).toBeLessThan(
                inheritedMatch[0].indexOf('href="eprel/eprelStartDate.html"')
            );
            expect(subHtml).not.toContain('data-section="diagram"');
            expect(subHtml).not.toContain('mermaid.esm.min.mjs');
            const subSections = [...subHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(subSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            // Unit.html: renders data-section="instances" with Symbol column, sorted by localName (Kilogram before Percent)
            const unitHtml = await fs.readFile(join(termsRootDir, 'Unit.html'), 'utf-8');
            const unitInstancesMatch = unitHtml.match(/<section class="term-section" data-section="instances">[\s\S]*?<\/section>/);
            expect(unitInstancesMatch).not.toBeNull();
            expect(unitInstancesMatch[0]).toContain('<h2>Instances</h2>');
            expect(unitInstancesMatch[0]).toContain('<th data-col-key="symbol">Symbol</th>');
            expect(unitInstancesMatch[0]).toContain('href="unit/Kilogram.html"');
            expect(unitInstancesMatch[0]).toContain('term-unit-symbol-badge">kg</span>');
            expect(unitInstancesMatch[0]).toContain('href="unit/Percent.html"');
            expect(unitInstancesMatch[0]).toContain('term-unit-symbol-badge">%</span>');
            expect(unitInstancesMatch[0]).toContain('Prozent');
            expect(unitInstancesMatch[0]).toContain('SI base unit of mass.');
            expect(unitInstancesMatch[0].indexOf('href="unit/Kilogram.html"')).toBeLessThan(
                unitInstancesMatch[0].indexOf('href="unit/Percent.html"')
            );
            const unitSections = [...unitHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(unitSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            // Standalone.html: non-unit typed instances render WITHOUT Symbol column, sorted alphabetically by localName
            const standaloneHtml = await fs.readFile(join(termsRootDir, 'Standalone.html'), 'utf-8');
            const standaloneInstancesMatch = standaloneHtml.match(/<section class="term-section" data-section="instances">[\s\S]*?<\/section>/);
            expect(standaloneInstancesMatch).not.toBeNull();
            expect(standaloneInstancesMatch[0]).not.toContain('>Symbol</th>');
            expect(standaloneInstancesMatch[0].indexOf('href="SampleInstanceA.html"')).toBeLessThan(
                standaloneInstancesMatch[0].indexOf('href="SampleInstanceB.html"')
            );
            expect(standaloneHtml).not.toContain('data-section="diagram"');
            expect(standaloneHtml).not.toContain('mermaid.esm.min.mjs');

            // Component.html: Visibility row in Class Details (above JSON-LD) + Referenced as Value Type By + zero Mermaid
            const compHtml = await fs.readFile(join(termsRootDir, 'Component.html'), 'utf-8');
            expect(compHtml).toContain('<th scope="row"><a href="visibility.html">');
            expect(compHtml).toContain('<a href="Public.html">');
            expect(compHtml).toContain('data-section="used-as-range"');
            expect(compHtml).toContain('<h2>Referenced as Value Type By</h2>');
            expect(compHtml).toContain('<a href="alphaProp.html" class="pill-link">dppk:alphaProp</a>');
            expect(compHtml).not.toContain('data-section="diagram"');
            expect(compHtml).not.toContain('mermaid.esm.min.mjs');
            const compSections = [...compHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(compSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            // KgWeightLiteral.html: Datatype badge, Datatype Details stays right below header (index 1), xsd:double, linked Unit with kg badge, no Mermaid
            const dtHtml = await fs.readFile(join(termsRootDir, 'KgWeightLiteral.html'), 'utf-8');
            expect(dtHtml).toContain('data-term-id="dppk:KgWeightLiteral"');
            expect(dtHtml).toContain('data-term-kind="Datatype"');
            expect(dtHtml).toContain('term-badge--datatype');
            expect(dtHtml).toContain('<h2>Datatype Details</h2>');
            expect(dtHtml).toContain('http://www.w3.org/2001/XMLSchema#double');
            expect(dtHtml).toContain('<th scope="row"><a href="unit.html">');
            expect(dtHtml).toContain('<a href="unit/Kilogram.html">');
            expect(dtHtml).toContain('term-unit-symbol-badge">kg</span>');
            expect(dtHtml).not.toContain('data-section="diagram"');
            expect(dtHtml).not.toContain('mermaid.esm.min.mjs');
            const dtSections = [...dtHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(dtSections[0]).toBe('header');
            expect(dtSections[1]).toBe('facts');
        });

        it('emits real default dppk: Class & Datatype pages in dist/spec/v3/terms/ with localName sorting, Unit instances, Class Details above JSON-LD, zero Mermaid, valid i18n keys, and zero [object Object]', async () => {
            const termsDir = join(PROJECT_ROOT, 'dist', 'spec', KEYSTONE_VERSION, 'terms');

            // dppk:Product
            const productHtml = await fs.readFile(join(termsDir, 'Product.html'), 'utf-8');
            expect(productHtml).toContain('data-term-id="dppk:Product"');
            expect(productHtml).toContain('data-term-kind="Class"');
            expect(productHtml).toContain('data-section="properties"');
            expect(productHtml).toContain('href="gtin.html"');
            expect(productHtml).toContain('data-section="subtypes"');
            expect(productHtml).toContain('href="tyre/Tyre.html"');
            expect(productHtml).not.toContain('data-section="diagram"');
            expect(productHtml).not.toContain('mermaid.esm.min.mjs');
            expect(productHtml).toContain('https://schema.org/Product');

            // Verify Product.html direct properties are sorted alphabetically by localName (case-insensitive)
            const prodDirectMatch = productHtml.match(/<tbody data-property-group="direct">[\s\S]*?<\/tbody>/);
            expect(prodDirectMatch).not.toBeNull();
            const prodPropCuries = [...prodDirectMatch[0].matchAll(/<code>\((dppk(?:-[a-z0-9]+)?:([^)]+))\)<\/code>/g)].map((m) => m[2]);
            expect(prodPropCuries.length).toBeGreaterThan(20);
            const sortedLocalNames = [...prodPropCuries].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
            expect(prodPropCuries).toEqual(sortedLocalNames);
            // Specifically: additionalCertification comes before eprelOnMarketEndDate
            expect(prodPropCuries.indexOf('additionalCertification')).toBeLessThan(
                prodPropCuries.indexOf('eprelOnMarketEndDate')
            );

            // Product.html section order: header -> properties -> ... -> facts -> raw-jsonld
            const realProdSections = [...productHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(realProdSections[0]).toBe('header');
            expect(realProdSections[1]).toBe('properties');
            expect(realProdSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            // dppk:DigitalProductPassport
            const dppHtml = await fs.readFile(join(termsDir, 'DigitalProductPassport.html'), 'utf-8');
            expect(dppHtml).toContain('data-term-id="dppk:DigitalProductPassport"');
            expect(dppHtml).toContain('data-term-kind="Class"');
            expect(dppHtml).toContain('data-section="properties"');
            expect(dppHtml).toContain('href="digitalProductPassportId.html"');
            expect(dppHtml).toContain('href="uniqueProductIdentifier.html"');
            expect(dppHtml).not.toContain('data-section="diagram"');
            expect(dppHtml).not.toContain('mermaid.esm.min.mjs');
            expect(dppHtml).toContain('https://eur-lex.europa.eu/');
            expect(dppHtml).toContain('dpp-core.context.jsonld');

            // dppk:Organization
            const orgHtml = await fs.readFile(join(termsDir, 'Organization.html'), 'utf-8');
            expect(orgHtml).toContain('data-term-id="dppk:Organization"');
            expect(orgHtml).toContain('data-term-kind="Class"');
            expect(orgHtml).toContain('data-section="properties"');
            expect(orgHtml).toContain('href="organizationName.html"');
            expect(orgHtml).toContain('data-section="used-as-range"');
            expect(orgHtml).toContain('href="manufacturer.html"');
            expect(orgHtml).not.toContain('data-section="diagram"');
            expect(orgHtml).not.toContain('mermaid.esm.min.mjs');

            // dppk:Unit coexists cleanly with terms/unit/ directory and lists all @type dppk:Unit instances
            const unitHtml = await fs.readFile(join(termsDir, 'Unit.html'), 'utf-8');
            expect(unitHtml).toContain('data-term-id="dppk:Unit"');
            expect(unitHtml).toContain('data-term-kind="Class"');
            expect(unitHtml).toContain('href="unitSymbol.html"');
            expect(unitHtml).toContain('href="unit.html"');
            expect(unitHtml).not.toContain('mermaid.esm.min.mjs');
            const realUnitInstances = unitHtml.match(/<section class="term-section" data-section="instances">[\s\S]*?<\/section>/);
            expect(realUnitInstances).not.toBeNull();
            expect(realUnitInstances[0]).toContain('<h2>Instances</h2>');
            expect(realUnitInstances[0]).toContain('<th data-col-key="symbol">Symbol</th>');
            expect(realUnitInstances[0]).toContain('href="unit/Percent.html"');
            expect(realUnitInstances[0]).toContain('term-unit-symbol-badge">%</span>');
            expect(realUnitInstances[0]).toContain('href="unit/Kilogram.html"');
            expect(realUnitInstances[0]).toContain('term-unit-symbol-badge">kg</span>');
            expect(realUnitInstances[0]).toContain('href="unit/KilowattHour.html"');
            expect(realUnitInstances[0]).toContain('term-unit-symbol-badge">kWh</span>');
            const unitSectionsReal = [...unitHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(unitSectionsReal.slice(-2)).toEqual(['facts', 'raw-jsonld']);
            const unitDirRedirect = await fs.readFile(join(termsDir, 'unit', 'index.html'), 'utf-8');
            expect(unitDirRedirect).toContain('http-equiv="refresh"');

            // dppk:Component (with Visibility row in Class Details above JSON-LD)
            const compHtml = await fs.readFile(join(termsDir, 'Component.html'), 'utf-8');
            expect(compHtml).toContain('data-term-id="dppk:Component"');
            expect(compHtml).toContain('<th scope="row"><a href="visibility.html">');
            expect(compHtml).toContain('<a href="Public.html">');
            expect(compHtml).toContain('href="componentPercentage.html"');
            expect(compHtml).toContain('data-section="used-as-range"');
            const compSectionsReal = [...compHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(compSectionsReal.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            // dppk:KgWeightLiteral (Datatype with kg badge and Datatype Details right after header)
            const kgHtml = await fs.readFile(join(termsDir, 'KgWeightLiteral.html'), 'utf-8');
            expect(kgHtml).toContain('data-term-id="dppk:KgWeightLiteral"');
            expect(kgHtml).toContain('data-term-kind="Datatype"');
            expect(kgHtml).toContain('term-badge--datatype');
            expect(kgHtml).toContain('<h2>Datatype Details</h2>');
            expect(kgHtml).toContain('http://www.w3.org/2001/XMLSchema#double');
            expect(kgHtml).toContain('href="unit/Kilogram.html"');
            expect(kgHtml).toContain('term-unit-symbol-badge">kg</span>');
            expect(kgHtml).not.toContain('mermaid.esm.min.mjs');
            const kgSectionsReal = [...kgHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(kgSectionsReal[0]).toBe('header');
            expect(kgSectionsReal[1]).toBe('facts');

            // Recursive scan across ALL generated .html files under dist/spec/v3/terms/
            const rootI18n = JSON.parse(await fs.readFile(join(PROJECT_ROOT, 'index.i18n.json'), 'utf-8'));
            const validRootKeys = new Set(Object.keys(rootI18n));
            const i18nKeyRegex = /data-i18n-key=["']([^"']+)["']/g;

            async function verifyAllHtmlUnder(dir) {
                let count = 0;
                const entries = await fs.readdir(dir, { withFileTypes: true });
                for (const entry of entries) {
                    const fullPath = join(dir, entry.name);
                    if (entry.isDirectory()) {
                        count += await verifyAllHtmlUnder(fullPath);
                    } else if (entry.isFile() && entry.name.endsWith('.html') && entry.name !== 'index.html') {
                        count++;
                        const html = await fs.readFile(fullPath, 'utf-8');
                        expect(html).not.toContain('[object Object]');
                        expect(html).not.toContain('pending-term-link');
                        expect(html).not.toContain('data-section="diagram"');
                        expect(html).not.toContain('mermaid.esm.min.mjs');
                        let match;
                        while ((match = i18nKeyRegex.exec(html)) !== null) {
                            expect(validRootKeys.has(match[1])).toBe(true);
                        }
                    }
                }
                return count;
            }

            const totalTermPages = await verifyAllHtmlUnder(termsDir);
            expect(totalTermPages).toBeGreaterThan(200);
        });
    });

    describe('Step 1.4: Sub-Namespace dppk-<ns>: Class & Datatype Canonical Pages', () => {
        it('renders sub-namespace Class & Datatype pages with 4-level paths, cross-namespace breadcrumbs, inherited properties sorted by localName, Class Details before JSON-LD, zero Mermaid, and preserved redirects', async () => {
            const subClassRoot = join(TEMP_DIR, 'step-1-4-subns-classes');
            const distSpecDir = join(subClassRoot, 'dist', 'spec');
            const coreDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'core');
            const sectorsDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const contextsDir = join(distSpecDir, 'contexts', KEYSTONE_VERSION);
            const termsRootDir = join(distSpecDir, KEYSTONE_VERSION, 'terms');
            const tyreTermsDir = join(termsRootDir, 'tyre');

            await fs.mkdir(coreDir, { recursive: true });
            await fs.mkdir(sectorsDir, { recursive: true });
            await fs.mkdir(contextsDir, { recursive: true });
            await fs.mkdir(tyreTermsDir, { recursive: true });

            const rootRedirectStub = '<meta http-equiv="refresh" content="0; url=/spec/ontology/v3/dpp-ontology.jsonld">';
            const tyreRedirectStub = '<meta http-equiv="refresh" content="0; url=/spec/ontology/v3/sectors/Tyre.jsonld">';
            await fs.writeFile(join(termsRootDir, 'index.html'), rootRedirectStub);
            await fs.writeFile(join(tyreTermsDir, 'index.html'), tyreRedirectStub);

            await fs.writeFile(join(coreDir, 'Core.jsonld'), JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-eprel': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/eprel#`,
                    'dppk-unit': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Core.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Core Test Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk:Product',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Product' },
                            { '@language': 'de', '@value': 'Produkt' }
                        ],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Base product class.' }]
                    },
                    {
                        '@id': 'dppk:zetaCore',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Zeta Core' }],
                        'rdfs:domain': { '@id': 'dppk:Product' },
                        'rdfs:range': { '@id': 'xsd:string' }
                    },
                    {
                        '@id': 'dppk-eprel:eprelStartDate',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'EPREL Start Date' }],
                        'rdfs:domain': { '@id': 'dppk:Product' },
                        'rdfs:range': { '@id': 'xsd:date' }
                    },
                    {
                        '@id': 'dppk:alphaCore',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Alpha Core' }],
                        'rdfs:domain': { '@id': 'dppk:Product' },
                        'rdfs:range': { '@id': 'xsd:string' }
                    },
                    {
                        '@id': 'dppk:unit',
                        '@type': 'owl:ObjectProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Unit of Measurement' }]
                    },
                    {
                        '@id': 'dppk-unit:Millimeter',
                        '@type': 'dppk:Unit',
                        'dppk:unitSymbol': 'mm',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Millimetre' }]
                    }
                ]
            }));

            await fs.writeFile(join(sectorsDir, 'Tyre.jsonld'), JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`,
                    'dppk-unit': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Tyre.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Tyre Test Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk-tyre:Tyre',
                        '@type': 'rdfs:Class',
                        'rdfs:subClassOf': { '@id': 'dppk:Product' },
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Tyre' },
                            { '@language': 'de', '@value': 'Reifen' }
                        ],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'A pneumatic tyre.' },
                            { '@language': 'de', '@value': 'Ein Luftreifen.' }
                        ]
                    },
                    {
                        '@id': 'dppk-tyre:tyreWidth',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Width' }],
                        'rdfs:domain': { '@id': 'dppk-tyre:Tyre' },
                        'rdfs:range': { '@id': 'xsd:integer' },
                        'dppk:unit': { '@id': 'dppk-unit:Millimeter' }
                    },
                    {
                        '@id': 'dppk-tyre:tyreClass',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Class' }],
                        'rdfs:domain': { '@id': 'dppk-tyre:Tyre' },
                        'rdfs:range': { '@id': 'xsd:string' }
                    },
                    {
                        '@id': 'dppk-tyre:TyreWidthLiteral',
                        '@type': 'rdfs:Datatype',
                        'rdfs:subClassOf': { '@id': 'xsd:integer' },
                        'dppk:unit': { '@id': 'dppk-unit:Millimeter' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Width Literal' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Tyre width in millimetres.' }]
                    }
                ]
            }));

            const { generatedFiles } = await generateCanonicalTermPages({
                ontologyDir: join(distSpecDir, 'ontology', KEYSTONE_VERSION),
                contextDir: contextsDir,
                termsRootDir,
                distDir: distSpecDir,
                version: KEYSTONE_VERSION,
                filter: (term) => (term.kind === 'Class' || term.kind === 'Datatype') && term.namespace !== ''
            });

            // dppk-tyre:Tyre and dppk-tyre:TyreWidthLiteral
            expect(generatedFiles).toHaveLength(2);
            expect(await fs.readFile(join(termsRootDir, 'index.html'), 'utf-8')).toBe(rootRedirectStub);
            expect(await fs.readFile(join(tyreTermsDir, 'index.html'), 'utf-8')).toBe(tyreRedirectStub);

            // Inspect tyre/Tyre.html
            const tyreHtml = await fs.readFile(join(tyreTermsDir, 'Tyre.html'), 'utf-8');
            expect(tyreHtml).toContain('data-term-id="dppk-tyre:Tyre"');
            expect(tyreHtml).toContain('data-term-kind="Class"');
            expect(tyreHtml).toContain('data-term-namespace="tyre"');
            // 4-level relative asset paths
            expect(tyreHtml).toContain('href="../../../../branding/css/keystone-style.css"');
            expect(tyreHtml).toContain('href="../../../../branding/css/spec-docs.css"');
            expect(tyreHtml).toContain("loadHeader('dpp-header-container', '../../../..')");
            expect(tyreHtml).toContain("LanguageManager.init('../../../../index.i18n.json')");
            // Namespace breadcrumb AND cross-namespace hierarchy breadcrumb
            expect(tyreHtml).toContain('<span>terms</span><span class="term-breadcrumb-sep">/</span><span>tyre</span><span class="term-breadcrumb-sep">/</span><span>Tyre</span>');
            expect(tyreHtml).toContain('<a href="../Product.html">dppk:Product</a><span class="term-breadcrumb-sep">&gt;</span><strong>dppk-tyre:Tyre</strong>');
            // Direct properties sorted alphabetically by localName (tyreClass before tyreWidth) inside unified properties table
            const directMatch = tyreHtml.match(/<tbody data-property-group="direct">[\s\S]*?<\/tbody>/);
            expect(directMatch).not.toBeNull();
            expect(directMatch[0].indexOf('href="tyreClass.html"')).toBeGreaterThan(-1);
            expect(directMatch[0].indexOf('href="tyreClass.html"')).toBeLessThan(
                directMatch[0].indexOf('href="tyreWidth.html"')
            );
            // Inherited properties from ../Product.html inside the SAME unified table, sorted alphabetically by localName (alphaCore -> eprelStartDate -> zetaCore)
            const inheritedMatch = tyreHtml.match(/<tbody data-property-group="inherited" data-from-class="dppk:Product">[\s\S]*?<\/tbody>/);
            expect(inheritedMatch).not.toBeNull();
            expect(inheritedMatch[0]).toContain('<th colspan="3" scope="colgroup">Properties from <a href="../Product.html">dppk:Product</a></th>');
            const alphaIdx = inheritedMatch[0].indexOf('href="../alphaCore.html"');
            const eprelIdx = inheritedMatch[0].indexOf('href="../eprel/eprelStartDate.html"');
            const zetaIdx = inheritedMatch[0].indexOf('href="../zetaCore.html"');
            expect(alphaIdx).toBeGreaterThan(-1);
            expect(eprelIdx).toBeGreaterThan(alphaIdx);
            expect(zetaIdx).toBeGreaterThan(eprelIdx);
            // Class Details (facts) directly before raw-jsonld, zero Mermaid
            const tyreSections = [...tyreHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(tyreSections[0]).toBe('header');
            expect(tyreSections[1]).toBe('properties');
            expect(tyreSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);
            expect(tyreHtml).not.toContain('data-section="diagram"');
            expect(tyreHtml).not.toContain('mermaid.esm.min.mjs');
            expect(tyreHtml).not.toContain('[object Object]');
            expect(tyreHtml).not.toContain('pending-term-link');
            expect(tyreHtml).toContain('Reifen');
            expect(tyreHtml).toContain('Ein Luftreifen.');

            // Inspect tyre/TyreWidthLiteral.html (sub-namespace Datatype)
            const dtHtml = await fs.readFile(join(tyreTermsDir, 'TyreWidthLiteral.html'), 'utf-8');
            expect(dtHtml).toContain('data-term-id="dppk-tyre:TyreWidthLiteral"');
            expect(dtHtml).toContain('data-term-kind="Datatype"');
            expect(dtHtml).toContain('term-badge--datatype');
            expect(dtHtml).toContain('<h2>Datatype Details</h2>');
            expect(dtHtml).toContain('href="../unit/Millimeter.html"');
            expect(dtHtml).toContain('term-unit-symbol-badge">mm</span>');
            const dtSections = [...dtHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(dtSections[0]).toBe('header');
            expect(dtSections[1]).toBe('facts');
        });

        it('emits real sub-namespace Class pages in dist/spec/v3/terms/<ns>/ with cross-namespace hierarchy, inherited properties, localName sorting, zero Mermaid, and preserved redirects', async () => {
            const termsDir = join(PROJECT_ROOT, 'dist', 'spec', KEYSTONE_VERSION, 'terms');

            for (const ns of ['tyre', 'eprel', 'signature', 'epd']) {
                const redirectHtml = await fs.readFile(join(termsDir, ns, 'index.html'), 'utf-8');
                expect(redirectHtml).toContain('http-equiv="refresh"');
            }

            // dppk-tyre:Tyre (subclasses dppk:Product)
            const tyreHtml = await fs.readFile(join(termsDir, 'tyre', 'Tyre.html'), 'utf-8');
            expect(tyreHtml).toContain('data-term-id="dppk-tyre:Tyre"');
            expect(tyreHtml).toContain('data-term-kind="Class"');
            expect(tyreHtml).toContain('data-term-namespace="tyre"');
            expect(tyreHtml).toContain('href="../../../../branding/css/spec-docs.css"');
            expect(tyreHtml).toContain('<a href="../Product.html">dppk:Product</a><span class="term-breadcrumb-sep">&gt;</span><strong>dppk-tyre:Tyre</strong>');
            expect(tyreHtml).toContain('href="tyreClass.html"');
            expect(tyreHtml).toContain('href="tyreSectionWidth.html"');
            expect(tyreHtml).toContain('<th colspan="3" scope="colgroup">Properties from <a href="../Product.html">dppk:Product</a></th>');
            expect(tyreHtml).toContain('href="../gtin.html"');
            expect(tyreHtml).toContain('href="../productName.html"');
            expect(tyreHtml).toContain('href="../uniqueProductIdentifier.html"');
            expect(tyreHtml).not.toContain('data-section="diagram"');
            expect(tyreHtml).not.toContain('mermaid.esm.min.mjs');
            expect(tyreHtml).not.toContain('[object Object]');
            expect(tyreHtml).not.toContain('pending-term-link');

            // Verify Tyre.html direct properties are sorted alphabetically by localName inside unified properties table
            const tyreDirectMatch = tyreHtml.match(/<tbody data-property-group="direct">[\s\S]*?<\/tbody>/);
            expect(tyreDirectMatch).not.toBeNull();
            const tyreDirectLocalNames = [...tyreDirectMatch[0].matchAll(/<code>\((dppk(?:-[a-z0-9]+)?:([^)]+))\)<\/code>/g)].map((m) => m[2]);
            expect(tyreDirectLocalNames.length).toBeGreaterThan(10);
            expect(tyreDirectLocalNames).toEqual(
                [...tyreDirectLocalNames].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
            );
            const tyreSections = [...tyreHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(tyreSections[0]).toBe('header');
            expect(tyreSections[1]).toBe('properties');
            expect(tyreSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            // dppk-eprel:EprelRegistration (multi-level cross-namespace hierarchy: RelatedResource > Certification > EprelRegistration)
            const eprelHtml = await fs.readFile(join(termsDir, 'eprel', 'EprelRegistration.html'), 'utf-8');
            expect(eprelHtml).toContain('data-term-id="dppk-eprel:EprelRegistration"');
            expect(eprelHtml).toContain('data-term-kind="Class"');
            expect(eprelHtml).toContain('data-term-namespace="eprel"');
            expect(eprelHtml).toContain('<a href="../RelatedResource.html">dppk:RelatedResource</a><span class="term-breadcrumb-sep">&gt;</span><a href="../Certification.html">dppk:Certification</a><span class="term-breadcrumb-sep">&gt;</span><strong>dppk-eprel:EprelRegistration</strong>');
            expect(eprelHtml).toContain('href="eprelRegistrationNumber.html"');
            expect(eprelHtml).toContain('href="eprelProductUrl.html"');
            expect(eprelHtml).toContain('Properties from <a href="../Certification.html">dppk:Certification</a>');
            expect(eprelHtml).toContain('Properties from <a href="../RelatedResource.html">dppk:RelatedResource</a>');
            expect(eprelHtml).toContain('data-section="used-as-range"');
            expect(eprelHtml).toContain('href="../eprelRegistration.html"');
            expect(eprelHtml).not.toContain('mermaid.esm.min.mjs');
            const eprelSections = [...eprelHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(eprelSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            // dppk-signature:CryptographicProof
            const proofHtml = await fs.readFile(join(termsDir, 'signature', 'CryptographicProof.html'), 'utf-8');
            expect(proofHtml).toContain('data-term-id="dppk-signature:CryptographicProof"');
            expect(proofHtml).toContain('data-term-kind="Class"');
            expect(proofHtml).toContain('data-term-namespace="signature"');
            expect(proofHtml).toContain('href="cryptosuite.html"');
            expect(proofHtml).toContain('href="proofPurpose.html"');
            expect(proofHtml).toContain('href="signatureValue.html"');
            expect(proofHtml).toContain('data-section="used-as-range"');
            expect(proofHtml).toContain('href="cryptographicProof.html"');
            expect(proofHtml).toContain('W3C Verifiable Credential Data Integrity 1.0');
            expect(proofHtml).toContain('https://w3id.org/security#DataIntegrityProof');
            expect(proofHtml).toContain('dpp-signature.context.jsonld');
            expect(proofHtml).not.toContain('mermaid.esm.min.mjs');
            const proofSections = [...proofHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(proofSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            // dppk-epd:ImpactValues
            const impactHtml = await fs.readFile(join(termsDir, 'epd', 'ImpactValues.html'), 'utf-8');
            expect(impactHtml).toContain('data-term-id="dppk-epd:ImpactValues"');
            expect(impactHtml).toContain('data-term-kind="Class"');
            expect(impactHtml).toContain('data-term-namespace="epd"');
            expect(impactHtml).not.toContain('mermaid.esm.min.mjs');
            const impactSections = [...impactHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(impactSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);
        });
    });

    describe('Step 1.5: Enumeration Class Canonical Pages (Default & Sub-Namespaces)', () => {
        it('renders EnumerationClass pages in default and sub-namespaces with enum-values preserving owl:oneOf order, appending extra typed instances, localized member rows, and excluding individuals', async () => {
            const enumRoot = join(TEMP_DIR, 'step-1-5-enum-classes');
            const distSpecDir = join(enumRoot, 'dist', 'spec');
            const coreDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'core');
            const sectorsDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const contextsDir = join(distSpecDir, 'contexts', KEYSTONE_VERSION);
            const termsRootDir = join(distSpecDir, KEYSTONE_VERSION, 'terms');

            await fs.mkdir(coreDir, { recursive: true });
            await fs.mkdir(sectorsDir, { recursive: true });
            await fs.mkdir(contextsDir, { recursive: true });
            await fs.mkdir(termsRootDir, { recursive: true });

            await fs.writeFile(join(coreDir, 'Visibility.jsonld'), JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Visibility.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Visibility Test Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk:VisibilityValue',
                        '@type': 'rdfs:Class',
                        'rdfs:subClassOf': { '@id': 'rdfs:Resource' },
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Visibility Value' },
                            { '@language': 'de', '@value': 'Sichtbarkeitswert' }
                        ],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Allowed visibility levels.' }],
                        'owl:oneOf': [
                            { '@id': 'dppk:Public' },
                            { '@id': 'dppk:AuthorityOnly' }
                        ]
                    },
                    {
                        '@id': 'dppk:Public',
                        '@type': 'dppk:VisibilityValue',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Public' },
                            { '@language': 'de', '@value': 'Öffentlich' }
                        ],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'Publicly accessible.' },
                            { '@language': 'de', '@value': 'Öffentlich zugänglich.' }
                        ]
                    },
                    {
                        '@id': 'dppk:AuthorityOnly',
                        '@type': 'dppk:VisibilityValue',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Authority Only' },
                            { '@language': 'de', '@value': 'Nur Behörden' }
                        ],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'Restricted to authorities.' },
                            { '@language': 'de', '@value': 'Auf Behörden beschränkt.' }
                        ]
                    },
                    {
                        '@id': 'dppk:ExtraTier',
                        '@type': 'dppk:VisibilityValue',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Extra Tier' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Additional typed instance not listed in owl:oneOf.' }]
                    },
                    {
                        '@id': 'dppk:visibility',
                        '@type': 'owl:AnnotationProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Visibility' }],
                        'rdfs:range': { '@id': 'dppk:VisibilityValue' }
                    }
                ]
            }));

            await fs.writeFile(join(sectorsDir, 'TyreEnum.jsonld'), JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/TyreEnum.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Tyre Enum Test Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk-tyre:TyreGrade',
                        '@type': 'rdfs:Class',
                        'rdfs:subClassOf': { '@id': 'rdfs:Resource' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Grade' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Ordered tyre label grades.' }],
                        'owl:oneOf': [
                            { '@id': 'dppk-tyre:GradeZ' },
                            { '@id': 'dppk-tyre:GradeA' },
                            { '@id': 'dppk-tyre:GradeM' }
                        ]
                    },
                    {
                        '@id': 'dppk-tyre:GradeZ',
                        '@type': 'dppk-tyre:TyreGrade',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Grade Z' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'First in owl:oneOf order.' }]
                    },
                    {
                        '@id': 'dppk-tyre:GradeA',
                        '@type': 'dppk-tyre:TyreGrade',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Grade A' },
                            { '@language': 'de', '@value': 'Klasse A' }
                        ],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'Second in owl:oneOf order.' },
                            { '@language': 'de', '@value': 'Zweiter Wert in owl:oneOf.' }
                        ]
                    },
                    {
                        '@id': 'dppk-tyre:GradeM',
                        '@type': 'dppk-tyre:TyreGrade',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Grade M' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Third in owl:oneOf order.' }]
                    },
                    {
                        '@id': 'dppk-tyre:GradeBonus',
                        '@type': 'dppk-tyre:TyreGrade',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Grade Bonus' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Typed instance appended after owl:oneOf.' }]
                    },
                    {
                        '@id': 'dppk-tyre:grade',
                        '@type': 'owl:ObjectProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Grade' }],
                        'rdfs:range': { '@id': 'dppk-tyre:TyreGrade' }
                    }
                ]
            }));

            // Exercise Step 1.5 scope filter (all properties + all class kinds, excluding individuals)
            const { generatedFiles } = await generateCanonicalTermPages({
                ontologyDir: join(distSpecDir, 'ontology', KEYSTONE_VERSION),
                contextDir: contextsDir,
                termsRootDir,
                distDir: distSpecDir,
                version: KEYSTONE_VERSION,
                filter: (term) => isPropertyKind(term.kind) || isClassKind(term.kind)
            });

            // Emitted: VisibilityValue, visibility, tyre/TyreGrade, tyre/grade (4 terms)
            expect(generatedFiles).toHaveLength(4);
            // Individuals must NOT be emitted by the Step 1.5 scope filter (emitted in Step 1.6)
            await expect(fs.access(join(termsRootDir, 'Public.html'))).rejects.toThrow();
            await expect(fs.access(join(termsRootDir, 'AuthorityOnly.html'))).rejects.toThrow();
            await expect(fs.access(join(termsRootDir, 'ExtraTier.html'))).rejects.toThrow();
            await expect(fs.access(join(termsRootDir, 'tyre', 'GradeA.html'))).rejects.toThrow();

            // Default-namespace VisibilityValue.html
            const visHtml = await fs.readFile(join(termsRootDir, 'VisibilityValue.html'), 'utf-8');
            expect(visHtml).toContain('data-term-id="dppk:VisibilityValue"');
            expect(visHtml).toContain('data-term-kind="EnumerationClass"');
            expect(visHtml).toContain('data-term-namespace="default"');
            expect(visHtml).toContain('term-badge--enum');
            expect(visHtml).toContain('Enumeration Class');
            expect(visHtml).not.toContain('data-section="instances"');
            expect(visHtml).not.toContain('data-section="diagram"');
            expect(visHtml).not.toContain('mermaid.esm.min.mjs');

            const visEnumMatch = visHtml.match(/<section class="term-section" data-section="enum-values">[\s\S]*?<\/section>/);
            expect(visEnumMatch).not.toBeNull();
            expect(visEnumMatch[0]).toContain('<h2>Enumeration Values</h2>');
            expect(visEnumMatch[0]).toContain('<th data-col-key="value">Value</th>');
            expect(visEnumMatch[0]).toContain('data-i18n-key="description-column"');
            // Preserves owl:oneOf order (Public -> AuthorityOnly) and appends ExtraTier without duplicates
            const pubIdx = visEnumMatch[0].indexOf('href="Public.html"');
            const authIdx = visEnumMatch[0].indexOf('href="AuthorityOnly.html"');
            const extraIdx = visEnumMatch[0].indexOf('href="ExtraTier.html"');
            expect(pubIdx).toBeGreaterThan(-1);
            expect(authIdx).toBeGreaterThan(pubIdx);
            expect(extraIdx).toBeGreaterThan(authIdx);
            expect([...visEnumMatch[0].matchAll(/href="Public\.html"/g)]).toHaveLength(1);
            expect(visEnumMatch[0]).toContain('Öffentlich');
            expect(visEnumMatch[0]).toContain('Öffentlich zugänglich.');
            expect(visEnumMatch[0]).toContain('Nur Behörden');

            expect(visHtml).toContain('data-section="used-as-range"');
            expect(visHtml).toContain('href="visibility.html"');
            const visSections = [...visHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(visSections[0]).toBe('header');
            expect(visSections[1]).toBe('enum-values');
            expect(visSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);

            // Sub-namespace tyre/TyreGrade.html
            const gradeHtml = await fs.readFile(join(termsRootDir, 'tyre', 'TyreGrade.html'), 'utf-8');
            expect(gradeHtml).toContain('data-term-id="dppk-tyre:TyreGrade"');
            expect(gradeHtml).toContain('data-term-kind="EnumerationClass"');
            expect(gradeHtml).toContain('data-term-namespace="tyre"');
            expect(gradeHtml).toContain('term-badge--enum');
            expect(gradeHtml).toContain('href="../../../../branding/css/spec-docs.css"');

            const gradeEnumMatch = gradeHtml.match(/<section class="term-section" data-section="enum-values">[\s\S]*?<\/section>/);
            expect(gradeEnumMatch).not.toBeNull();
            const zIdx = gradeEnumMatch[0].indexOf('href="GradeZ.html"');
            const aIdx = gradeEnumMatch[0].indexOf('href="GradeA.html"');
            const mIdx = gradeEnumMatch[0].indexOf('href="GradeM.html"');
            const bonusIdx = gradeEnumMatch[0].indexOf('href="GradeBonus.html"');
            expect(zIdx).toBeGreaterThan(-1);
            expect(aIdx).toBeGreaterThan(zIdx);
            expect(mIdx).toBeGreaterThan(aIdx);
            expect(bonusIdx).toBeGreaterThan(mIdx);
            expect(gradeEnumMatch[0]).toContain('Klasse A');
            expect(gradeEnumMatch[0]).toContain('Zweiter Wert in owl:oneOf.');

            expect(gradeHtml).toContain('data-section="used-as-range"');
            expect(gradeHtml).toContain('href="grade.html"');
            expect(gradeHtml).not.toContain('data-section="instances"');
            expect(gradeHtml).not.toContain('mermaid.esm.min.mjs');
            expect(gradeHtml).not.toContain('[object Object]');
            const gradeSections = [...gradeHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(gradeSections[0]).toBe('header');
            expect(gradeSections[1]).toBe('enum-values');
            expect(gradeSections.slice(-2)).toEqual(['facts', 'raw-jsonld']);
        });

        it('emits real default & sub-namespace EnumerationClass pages in dist/spec/v3/terms/ with ordered enum-values, used-as-range, Class Details before JSON-LD, zero Mermaid, and valid root i18n keys', async () => {
            const termsDir = join(PROJECT_ROOT, 'dist', 'spec', KEYSTONE_VERSION, 'terms');
            const rootI18n = JSON.parse(await fs.readFile(join(PROJECT_ROOT, 'index.i18n.json'), 'utf-8'));
            const validRootKeys = new Set(Object.keys(rootI18n));
            const i18nKeyRegex = /data-i18n-key=["']([^"']+)["']/g;

            const enumChecks = [
                {
                    relPath: 'VisibilityValue.html',
                    curie: 'dppk:VisibilityValue',
                    namespace: 'default',
                    orderedMemberHrefs: ['Public.html', 'LegitimateInterest.html', 'LegitimateInterestOrAuthority.html', 'AuthorityOnly.html'],
                    usedAsRangeHrefs: ['visibility.html']
                },
                {
                    relPath: 'GranularityValue.html',
                    curie: 'dppk:GranularityValue',
                    namespace: 'default',
                    orderedMemberHrefs: ['Model.html', 'Batch.html', 'Item.html'],
                    usedAsRangeHrefs: ['granularity.html']
                },
                {
                    relPath: 'tyre/TyreClassValue.html',
                    curie: 'dppk-tyre:TyreClassValue',
                    namespace: 'tyre',
                    orderedMemberHrefs: ['TyreClassC1.html', 'TyreClassC2.html', 'TyreClassC3.html'],
                    usedAsRangeHrefs: ['tyreClass.html']
                },
                {
                    relPath: 'tyre/TyreLabelGradeValue.html',
                    curie: 'dppk-tyre:TyreLabelGradeValue',
                    namespace: 'tyre',
                    orderedMemberHrefs: [
                        'TyreLabelGradeA.html',
                        'TyreLabelGradeB.html',
                        'TyreLabelGradeC.html',
                        'TyreLabelGradeD.html',
                        'TyreLabelGradeE.html'
                    ],
                    usedAsRangeHrefs: ['tyreFuelEfficiencyClass.html', 'tyreWetGripClass.html']
                },
                {
                    relPath: 'signature/ProofPurposeValue.html',
                    curie: 'dppk-signature:ProofPurposeValue',
                    namespace: 'signature',
                    orderedMemberHrefs: [
                        'assertionMethod.html',
                        'authentication.html',
                        'keyAgreement.html',
                        'capabilityInvocation.html',
                        'capabilityDelegation.html'
                    ],
                    usedAsRangeHrefs: ['proofPurpose.html']
                }
            ];

            for (const check of enumChecks) {
                const html = await fs.readFile(join(termsDir, check.relPath), 'utf-8');
                expect(html).toContain(`data-term-id="${check.curie}"`);
                expect(html).toContain('data-term-kind="EnumerationClass"');
                expect(html).toContain(`data-term-namespace="${check.namespace}"`);
                expect(html).toContain('term-badge--enum');
                expect(html).toContain('Enumeration Class');
                expect(html).not.toContain('data-section="instances"');
                expect(html).not.toContain('data-section="diagram"');
                expect(html).not.toContain('mermaid.esm.min.mjs');
                expect(html).not.toContain('[object Object]');
                expect(html).not.toContain('pending-term-link');

                const sections = [...html.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
                expect(sections[0]).toBe('header');
                expect(sections[1]).toBe('enum-values');
                expect(sections.slice(-2)).toEqual(['facts', 'raw-jsonld']);

                const enumMatch = html.match(/<section class="term-section" data-section="enum-values">[\s\S]*?<\/section>/);
                expect(enumMatch).not.toBeNull();
                let prevIdx = -1;
                for (const href of check.orderedMemberHrefs) {
                    const idx = enumMatch[0].indexOf(`href="${href}"`);
                    expect(idx).toBeGreaterThan(prevIdx);
                    prevIdx = idx;
                }

                const rangeMatch = html.match(/<section class="term-section" data-section="used-as-range">[\s\S]*?<\/section>/);
                expect(rangeMatch).not.toBeNull();
                for (const propHref of check.usedAsRangeHrefs) {
                    expect(rangeMatch[0]).toContain(`href="${propHref}"`);
                }

                let match;
                while ((match = i18nKeyRegex.exec(html)) !== null) {
                    expect(validRootKeys.has(match[1])).toBe(true);
                }
            }
        });
    });

    describe('Step 1.6: Enumeration Values, Units & Individual Canonical Pages', () => {
        it('renders Unit, default & sub-namespace EnumerationMember, and NamedIndividual pages via the default 100% filter with collapsible reverse lists and preserved redirects', async () => {
            const indRoot = join(TEMP_DIR, 'step-1-6-individuals');
            const distSpecDir = join(indRoot, 'dist', 'spec');
            const coreDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'core');
            const sectorsDir = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const contextsDir = join(distSpecDir, 'contexts', KEYSTONE_VERSION);
            const termsRootDir = join(distSpecDir, KEYSTONE_VERSION, 'terms');
            const unitTermsDir = join(termsRootDir, 'unit');
            const tyreTermsDir = join(termsRootDir, 'tyre');

            await fs.mkdir(coreDir, { recursive: true });
            await fs.mkdir(sectorsDir, { recursive: true });
            await fs.mkdir(contextsDir, { recursive: true });
            await fs.mkdir(unitTermsDir, { recursive: true });
            await fs.mkdir(tyreTermsDir, { recursive: true });

            const rootRedirectStub = '<meta http-equiv="refresh" content="0; url=/spec/ontology/v3/dpp-ontology.jsonld">';
            const unitRedirectStub = '<meta http-equiv="refresh" content="0; url=/spec/ontology/v3/core/Unit.jsonld">';
            const tyreRedirectStub = '<meta http-equiv="refresh" content="0; url=/spec/ontology/v3/sectors/Tyre.jsonld">';
            await fs.writeFile(join(termsRootDir, 'index.html'), rootRedirectStub);
            await fs.writeFile(join(unitTermsDir, 'index.html'), unitRedirectStub);
            await fs.writeFile(join(tyreTermsDir, 'index.html'), tyreRedirectStub);

            // 14 properties referencing dppk-unit:Millimeter (> COLLAPSE_THRESHOLD = 12)
            const millimeterProps = Array.from({ length: 14 }, (_, idx) => {
                const num = String(idx + 1).padStart(2, '0');
                return {
                    '@id': `dppk:dim${num}`,
                    '@type': 'owl:DatatypeProperty',
                    'rdfs:label': [{ '@language': 'en', '@value': `Dimension ${num}` }],
                    'rdfs:range': { '@id': 'xsd:double' },
                    'dppk:unit': { '@id': 'dppk-unit:Millimeter' },
                    ...(idx < 2 ? { 'dppk:visibility': { '@id': 'dppk:Public' } } : {}),
                    ...(idx < 2 ? { 'dppk:dataSensitivity': { '@id': 'dppk:HighSensitivity' } } : {})
                };
            });

            await fs.writeFile(join(coreDir, 'Core.jsonld'), JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    skos: 'http://www.w3.org/2004/02/skos/core#',
                    schema: 'https://schema.org/',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-unit': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Core.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Core Individuals Fixture' }],
                '@graph': [
                    {
                        '@id': 'dppk:Unit',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Unit' }]
                    },
                    {
                        '@id': 'dppk:unitSymbol',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:domain': { '@id': 'dppk:Unit' },
                        'rdfs:range': { '@id': 'xsd:string' },
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Unit Symbol' },
                            { '@language': 'de', '@value': 'Einheitensymbol' }
                        ]
                    },
                    {
                        '@id': 'dppk:unit',
                        '@type': 'owl:ObjectProperty',
                        'rdfs:range': { '@id': 'dppk:Unit' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Unit of Measurement' }]
                    },
                    {
                        '@id': 'dppk-unit:Millimeter',
                        '@type': 'dppk:Unit',
                        'dppk:unitSymbol': 'mm',
                        'skos:exactMatch': { '@id': 'http://qudt.org/vocab/unit/MilliM' },
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Millimetre' },
                            { '@language': 'de', '@value': 'Millimeter' }
                        ],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'One thousandth of a meter.' },
                            { '@language': 'de', '@value': 'Ein Tausendstel Meter.' }
                        ]
                    },
                    {
                        '@id': 'dppk:VisibilityValue',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Visibility Value' }],
                        'owl:oneOf': [{ '@id': 'dppk:Public' }]
                    },
                    {
                        '@id': 'dppk:Public',
                        '@type': 'dppk:VisibilityValue',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Public' },
                            { '@language': 'de', '@value': 'Öffentlich' }
                        ],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'Publicly accessible without restriction.' },
                            { '@language': 'de', '@value': 'Ohne Einschränkung öffentlich zugänglich.' }
                        ]
                    },
                    {
                        '@id': 'dppk:visibility',
                        '@type': 'owl:AnnotationProperty',
                        'rdfs:range': { '@id': 'dppk:VisibilityValue' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Visibility' }]
                    },
                    {
                        '@id': 'dppk:SensitivityValue',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Sensitivity Value' }],
                        'owl:oneOf': [{ '@id': 'dppk:HighSensitivity' }]
                    },
                    {
                        '@id': 'dppk:HighSensitivity',
                        '@type': ['dppk:SensitivityValue', 'owl:NamedIndividual'],
                        'rdfs:label': [{ '@language': 'en', '@value': 'High Sensitivity' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Sensitive attribute classification.' }]
                    },
                    {
                        '@id': 'dppk:dataSensitivity',
                        '@type': 'owl:AnnotationProperty',
                        'rdfs:range': { '@id': 'dppk:SensitivityValue' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Data Sensitivity' }]
                    },
                    {
                        '@id': 'dppk:SampleIndividual',
                        '@type': ['owl:NamedIndividual', 'schema:Thing'],
                        'rdfs:label': [{ '@language': 'en', '@value': 'Sample Individual' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'A standalone named individual.' }]
                    },
                    ...millimeterProps
                ]
            }));

            await fs.writeFile(join(sectorsDir, 'Tyre.jsonld'), JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Tyre.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Tyre Individuals Fixture' }],
                '@graph': [
                    {
                        '@id': 'dppk-tyre:TyreClassValue',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Class Value' }],
                        'owl:oneOf': [{ '@id': 'dppk-tyre:TyreClassC1' }]
                    },
                    {
                        '@id': 'dppk-tyre:tyreClass',
                        '@type': 'owl:ObjectProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Class' }],
                        'rdfs:range': { '@id': 'dppk-tyre:TyreClassValue' }
                    },
                    {
                        '@id': 'dppk-tyre:TyreClassC1',
                        '@type': 'dppk-tyre:TyreClassValue',
                        'rdfs:label': [{ '@language': 'en', '@value': 'C1' }],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'Class C1 passenger car tyre.' },
                            { '@language': 'de', '@value': 'Reifen der Klasse C1 für Personenkraftwagen.' }
                        ]
                    }
                ]
            }));

            // Exercise the default filter (() => true) — 100% of registered terms emitted!
            const { registry, generatedFiles } = await generateCanonicalTermPages({
                ontologyDir: join(distSpecDir, 'ontology', KEYSTONE_VERSION),
                contextDir: contextsDir,
                termsRootDir,
                distDir: distSpecDir,
                version: KEYSTONE_VERSION
            });

            expect(generatedFiles).toHaveLength(registry.allTerms.length);
            // Preserved namespace redirects untouched
            expect(await fs.readFile(join(termsRootDir, 'index.html'), 'utf-8')).toBe(rootRedirectStub);
            expect(await fs.readFile(join(unitTermsDir, 'index.html'), 'utf-8')).toBe(unitRedirectStub);
            expect(await fs.readFile(join(tyreTermsDir, 'index.html'), 'utf-8')).toBe(tyreRedirectStub);

            // 1. Unit page: unit/Millimeter.html (structural referencedByPredicate + Valid Value For)
            const mmHtml = await fs.readFile(join(unitTermsDir, 'Millimeter.html'), 'utf-8');
            expect(mmHtml).toContain('data-term-id="dppk-unit:Millimeter"');
            expect(mmHtml).toContain('data-term-kind="Unit"');
            expect(mmHtml).toContain('data-term-namespace="unit"');
            expect(mmHtml).toContain('term-badge--unit');
            expect(mmHtml).toContain('href="../../../../branding/css/spec-docs.css"');
            expect(mmHtml).toContain('<span>terms</span><span class="term-breadcrumb-sep">/</span><span>unit</span><span class="term-breadcrumb-sep">/</span><span>Millimeter</span>');
            expect(mmHtml).toContain('<h2>Unit Details</h2>');
            expect(mmHtml).toContain('<th scope="row">Instance of</th>');
            expect(mmHtml).toContain('href="../Unit.html"');
            expect(mmHtml).toContain('<th scope="row"><a href="../unitSymbol.html">');
            expect(mmHtml).toContain('<span class="term-unit-symbol-badge">mm</span>');
            expect(mmHtml).toContain('<th scope="row">Used as value of</th>');
            expect(mmHtml).toContain('href="../unit.html"');
            // 14 referencing properties (> COLLAPSE_THRESHOLD = 12) wrapped in collapsible details via generic referencedByPredicate
            const usedByMatch = mmHtml.match(/<section class="term-section" data-section="used-by-properties" data-predicate="dppk:unit">[\s\S]*?<\/section>/);
            expect(usedByMatch).not.toBeNull();
            expect(usedByMatch[0]).toContain('<h2>Used as <a href="../unit.html">');
            expect(usedByMatch[0]).toContain('Unit of Measurement');
            expect(usedByMatch[0]).toContain('in definitions of:</h2>');
            expect(usedByMatch[0]).toContain('<details class="term-collapsible"><summary>Show all 14 terms</summary>');
            expect(usedByMatch[0]).toContain('<a href="../dim01.html" class="pill-link">dppk:dim01</a>');
            expect(usedByMatch[0]).toContain('<a href="../dim14.html" class="pill-link">dppk:dim14</a>');
            // QUDT alignment
            expect(mmHtml).toContain('data-section="alignments"');
            expect(mmHtml).toContain('http://qudt.org/vocab/unit/MilliM');
            expect(mmHtml).not.toContain('data-section="diagram"');
            expect(mmHtml).not.toContain('mermaid.esm.min.mjs');
            expect(mmHtml).not.toContain('[object Object]');
            const mmSections = [...mmHtml.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
            expect(mmSections[0]).toBe('header');
            expect(mmSections[1]).toBe('facts');
            expect(mmSections[2]).toBe('used-by-properties');

            // 2. Default-namespace EnumerationMember: Public.html (deduplicated Enumeration + Valid Value For + structural Visibility backlink)
            const pubHtml = await fs.readFile(join(termsRootDir, 'Public.html'), 'utf-8');
            expect(pubHtml).toContain('data-term-id="dppk:Public"');
            expect(pubHtml).toContain('data-term-kind="EnumerationMember"');
            expect(pubHtml).toContain('data-term-namespace="default"');
            expect(pubHtml).toContain('term-badge--individual');
            expect(pubHtml).toContain('Enumeration Value');
            expect(pubHtml).toContain('<h2>Enumeration Value Details</h2>');
            expect(pubHtml).toContain('<th scope="row">Enumeration</th>');
            expect(pubHtml).not.toContain('<th scope="row">Instance of</th>');
            expect(pubHtml).not.toContain('<th scope="row">Part of Enumeration</th>');
            expect(pubHtml).toContain('href="VisibilityValue.html"');
            expect(pubHtml).toContain('<th scope="row">Used as value of</th>');
            expect(pubHtml).toContain('href="visibility.html"');
            // Only 2 references (<= COLLAPSE_THRESHOLD) -> not collapsed; generic predicate section
            const pubUsedMatch = pubHtml.match(/<section class="term-section" data-section="used-by-properties" data-predicate="dppk:visibility">[\s\S]*?<\/section>/);
            expect(pubUsedMatch).not.toBeNull();
            expect(pubUsedMatch[0]).toContain('<h2>Used as <a href="visibility.html">');
            expect(pubUsedMatch[0]).toContain('<a href="dim01.html" class="pill-link">dppk:dim01</a>');
            expect(pubUsedMatch[0]).toContain('<a href="dim02.html" class="pill-link">dppk:dim02</a>');
            expect(pubUsedMatch[0]).not.toContain('<details class="term-collapsible">');
            expect(pubHtml).toContain('Öffentlich');
            expect(pubHtml).not.toContain('[object Object]');

            // 2b. Arbitrary future annotation property (dppk:dataSensitivity) automatically gets a structural reverse section
            // AND extra @type beyond EnumerationClass (owl:NamedIndividual) renders in Instance of without duplicating SensitivityValue
            const sensHtml = await fs.readFile(join(termsRootDir, 'HighSensitivity.html'), 'utf-8');
            expect(sensHtml).toContain('<th scope="row">Enumeration</th>');
            expect(sensHtml).toContain('href="SensitivityValue.html"');
            expect(sensHtml).toContain('<th scope="row">Instance of</th>');
            expect(sensHtml).toContain('http://www.w3.org/2002/07/owl#NamedIndividual');
            expect(sensHtml).toContain('<th scope="row">Used as value of</th>');
            expect(sensHtml).toContain('href="dataSensitivity.html"');
            const sensUsedMatch = sensHtml.match(/<section class="term-section" data-section="used-by-properties" data-predicate="dppk:dataSensitivity">[\s\S]*?<\/section>/);
            expect(sensUsedMatch).not.toBeNull();
            expect(sensUsedMatch[0]).toContain('<h2>Used as <a href="dataSensitivity.html">');
            expect(sensUsedMatch[0]).toContain('Data Sensitivity');
            expect(sensUsedMatch[0]).toContain('in definitions of:</h2>');
            expect(sensUsedMatch[0]).toContain('<a href="dim01.html" class="pill-link">dppk:dim01</a>');
            expect(sensUsedMatch[0]).toContain('<a href="dim02.html" class="pill-link">dppk:dim02</a>');

            // 3. Sub-namespace EnumerationMember: tyre/TyreClassC1.html (deduplicated Enumeration + Valid Value For: tyreClass)
            const c1Html = await fs.readFile(join(tyreTermsDir, 'TyreClassC1.html'), 'utf-8');
            expect(c1Html).toContain('data-term-id="dppk-tyre:TyreClassC1"');
            expect(c1Html).toContain('data-term-kind="EnumerationMember"');
            expect(c1Html).toContain('data-term-namespace="tyre"');
            expect(c1Html).toContain('href="../../../../branding/css/keystone-style.css"');
            expect(c1Html).toContain('href="../../../../branding/css/spec-docs.css"');
            expect(c1Html).toContain('<span>terms</span><span class="term-breadcrumb-sep">/</span><span>tyre</span><span class="term-breadcrumb-sep">/</span><span>TyreClassC1</span>');
            expect(c1Html).toContain('<h2>Enumeration Value Details</h2>');
            expect(c1Html).toContain('<th scope="row">Enumeration</th>');
            expect(c1Html).not.toContain('<th scope="row">Instance of</th>');
            expect(c1Html).toContain('href="TyreClassValue.html"');
            expect(c1Html).toContain('<th scope="row">Used as value of</th>');
            expect(c1Html).toContain('href="tyreClass.html"');
            expect(c1Html).toContain('Reifen der Klasse C1 für Personenkraftwagen.');
            expect(c1Html).not.toContain('[object Object]');

            // 4. NamedIndividual: SampleIndividual.html
            const sampleIndHtml = await fs.readFile(join(termsRootDir, 'SampleIndividual.html'), 'utf-8');
            expect(sampleIndHtml).toContain('data-term-id="dppk:SampleIndividual"');
            expect(sampleIndHtml).toContain('data-term-kind="NamedIndividual"');
            expect(sampleIndHtml).toContain('term-badge--individual');
            expect(sampleIndHtml).toContain('Named Individual');
            expect(sampleIndHtml).toContain('<h2>Individual Details</h2>');
            expect(sampleIndHtml).toContain('<ul class="term-ref-list">');
            expect(sampleIndHtml).toContain('http://www.w3.org/2002/07/owl#NamedIndividual');
            expect(sampleIndHtml).toContain('https://schema.org/Thing');
            expect(sampleIndHtml).not.toContain('data-section="diagram"');
            expect(sampleIndHtml).not.toContain('[object Object]');
        });

        it('emits real EnumerationMember and Unit pages in dist/spec/v3/terms/ with deduplicated Enumeration, Valid Value For, structural predicate backlinks, QUDT alignments, and 4-level sub-namespace paths', async () => {
            const termsDir = join(PROJECT_ROOT, 'dist', 'spec', KEYSTONE_VERSION, 'terms');

            // 1. Default-namespace EnumerationMember: Public.html (high-fan-in structural Visibility backlink)
            const publicHtml = await fs.readFile(join(termsDir, 'Public.html'), 'utf-8');
            expect(publicHtml).toContain('data-term-id="dppk:Public"');
            expect(publicHtml).toContain('data-term-kind="EnumerationMember"');
            expect(publicHtml).toContain('data-term-namespace="default"');
            expect(publicHtml).toContain('term-badge--individual');
            expect(publicHtml).toContain('<h2>Enumeration Value Details</h2>');
            expect(publicHtml).toContain('<th scope="row">Enumeration</th>');
            expect(publicHtml).not.toContain('<th scope="row">Instance of</th>');
            expect(publicHtml).toContain('href="VisibilityValue.html"');
            expect(publicHtml).toContain('<th scope="row">Used as value of</th>');
            expect(publicHtml).toContain('href="visibility.html"');
            const publicUsedMatch = publicHtml.match(/<section class="term-section" data-section="used-by-properties" data-predicate="dppk:visibility">[\s\S]*?<\/section>/);
            expect(publicUsedMatch).not.toBeNull();
            expect(publicUsedMatch[0]).toContain('<h2>Used as <a href="visibility.html">');
            expect(publicUsedMatch[0]).toContain('in definitions of:</h2>');
            expect(publicUsedMatch[0]).toContain('<details class="term-collapsible"><summary>Show all ');
            expect(publicUsedMatch[0]).toContain('href="uniqueProductIdentifier.html"');

            // 2. Default-namespace EnumerationMember: AuthorityOnly.html
            const authHtml = await fs.readFile(join(termsDir, 'AuthorityOnly.html'), 'utf-8');
            expect(authHtml).toContain('data-term-id="dppk:AuthorityOnly"');
            expect(authHtml).toContain('data-term-kind="EnumerationMember"');
            expect(authHtml).toContain('<h2>Enumeration Value Details</h2>');
            expect(authHtml).toContain('<th scope="row">Enumeration</th>');
            expect(authHtml).not.toContain('<th scope="row">Instance of</th>');
            expect(authHtml).toContain('href="VisibilityValue.html"');
            expect(authHtml).toContain('<th scope="row">Used as value of</th>');
            expect(authHtml).toContain('href="visibility.html"');

            // 3. Default-namespace EnumerationMember: Model.html (GranularityValue -> granularity + schema:ProductModel alignment)
            const modelHtml = await fs.readFile(join(termsDir, 'Model.html'), 'utf-8');
            expect(modelHtml).toContain('data-term-id="dppk:Model"');
            expect(modelHtml).toContain('data-term-kind="EnumerationMember"');
            expect(modelHtml).toContain('<th scope="row">Enumeration</th>');
            expect(modelHtml).not.toContain('<th scope="row">Instance of</th>');
            expect(modelHtml).toContain('href="GranularityValue.html"');
            expect(modelHtml).toContain('<th scope="row">Used as value of</th>');
            expect(modelHtml).toContain('href="granularity.html"');
            expect(modelHtml).toContain('https://schema.org/ProductModel');

            // 4. Sub-namespace EnumerationMember: tyre/TyreClassC1.html (TyreClassValue -> tyreClass)
            const c1Html = await fs.readFile(join(termsDir, 'tyre', 'TyreClassC1.html'), 'utf-8');
            expect(c1Html).toContain('data-term-id="dppk-tyre:TyreClassC1"');
            expect(c1Html).toContain('data-term-kind="EnumerationMember"');
            expect(c1Html).toContain('data-term-namespace="tyre"');
            expect(c1Html).toContain('href="../../../../branding/css/spec-docs.css"');
            expect(c1Html).toContain('<span>terms</span><span class="term-breadcrumb-sep">/</span><span>tyre</span><span class="term-breadcrumb-sep">/</span><span>TyreClassC1</span>');
            expect(c1Html).toContain('<th scope="row">Enumeration</th>');
            expect(c1Html).not.toContain('<th scope="row">Instance of</th>');
            expect(c1Html).toContain('href="TyreClassValue.html"');
            expect(c1Html).toContain('<th scope="row">Used as value of</th>');
            expect(c1Html).toContain('href="tyreClass.html"');

            // 4b. Multi-property Valid Value For: tyre/TyreLabelGradeA.html (fuel efficiency + wet grip)
            const gradeAHtml = await fs.readFile(join(termsDir, 'tyre', 'TyreLabelGradeA.html'), 'utf-8');
            expect(gradeAHtml).toContain('<th scope="row">Enumeration</th>');
            expect(gradeAHtml).not.toContain('<th scope="row">Instance of</th>');
            expect(gradeAHtml).toContain('href="TyreLabelGradeValue.html"');
            expect(gradeAHtml).toContain('<th scope="row">Used as value of</th>');
            expect(gradeAHtml).toContain('href="tyreFuelEfficiencyClass.html"');
            expect(gradeAHtml).toContain('href="tyreWetGripClass.html"');

            // 5. Sub-namespace EnumerationMember: signature/assertionMethod.html (ProofPurposeValue -> proofPurpose)
            const assertHtml = await fs.readFile(join(termsDir, 'signature', 'assertionMethod.html'), 'utf-8');
            expect(assertHtml).toContain('data-term-id="dppk-signature:assertionMethod"');
            expect(assertHtml).toContain('data-term-kind="EnumerationMember"');
            expect(assertHtml).toContain('data-term-namespace="signature"');
            expect(assertHtml).toContain('<th scope="row">Enumeration</th>');
            expect(assertHtml).not.toContain('<th scope="row">Instance of</th>');
            expect(assertHtml).toContain('href="ProofPurposeValue.html"');
            expect(assertHtml).toContain('<th scope="row">Used as value of</th>');
            expect(assertHtml).toContain('href="proofPurpose.html"');
            expect(assertHtml).toContain('https://w3id.org/security#assertionMethod');

            // 6. Real Unit pages: unit/Kilogram.html, unit/Millimeter.html, unit/Percent.html
            const unitChecks = [
                {
                    file: 'Kilogram.html',
                    curie: 'dppk-unit:Kilogram',
                    symbol: 'kg',
                    qudt: 'http://qudt.org/vocab/unit/KiloGM',
                    expectedUsageHref: '../KgWeightLiteral.html'
                },
                {
                    file: 'Millimeter.html',
                    curie: 'dppk-unit:Millimeter',
                    symbol: 'mm',
                    qudt: 'http://qudt.org/vocab/unit/MilliM',
                    expectedUsageHref: '../tyre/tyreSectionWidth.html'
                },
                {
                    file: 'Percent.html',
                    curie: 'dppk-unit:Percent',
                    symbol: '%',
                    qudt: 'http://qudt.org/vocab/unit/PERCENT',
                    expectedUsageHref: '../componentPercentage.html'
                }
            ];

            for (const u of unitChecks) {
                const html = await fs.readFile(join(termsDir, 'unit', u.file), 'utf-8');
                expect(html).toContain(`data-term-id="${u.curie}"`);
                expect(html).toContain('data-term-kind="Unit"');
                expect(html).toContain('data-term-namespace="unit"');
                expect(html).toContain('term-badge--unit');
                expect(html).toContain('<h2>Unit Details</h2>');
                expect(html).toContain('<th scope="row">Instance of</th>');
                expect(html).toContain('href="../Unit.html"');
                expect(html).toContain('<th scope="row"><a href="../unitSymbol.html">');
                expect(html).toContain(`<span class="term-unit-symbol-badge">${u.symbol}</span>`);
                expect(html).toContain('<th scope="row">Used as value of</th>');
                expect(html).toContain('href="../unit.html"');
                expect(html).toContain('data-section="used-by-properties" data-predicate="dppk:unit"');
                expect(html).toContain('<h2>Used as <a href="../unit.html">');
                expect(html).toContain('in definitions of:</h2>');
                expect(html).toContain(`href="${u.expectedUsageHref}"`);
                expect(html).toContain(u.qudt);
                expect(html).not.toContain('data-section="diagram"');
                expect(html).not.toContain('mermaid.esm.min.mjs');
                expect(html).not.toContain('[object Object]');
                expect(html).not.toContain('pending-term-link');
            }
        });
    });

    describe('Step 1.7: Full-Build 100% Coverage & Link-Integrity Invariants', () => {
        it('emits 100% of registered ontology terms with zero broken internal links, preserved redirects, valid root i18n keys, and zero cleanliness regressions', async () => {
            const ontologyDir = join(PROJECT_ROOT, 'dist', 'spec', 'ontology', KEYSTONE_VERSION);
            const contextDir = join(PROJECT_ROOT, 'dist', 'spec', 'contexts', KEYSTONE_VERSION);
            const termsDir = join(PROJECT_ROOT, 'dist', 'spec', KEYSTONE_VERSION, 'terms');

            const registry = await buildTermRegistry({
                ontologyDir,
                contextDir,
                version: KEYSTONE_VERSION
            });

            expect(registry.allTerms.length).toBeGreaterThan(250);

            // 1. 100% coverage: every single registered term exists on disk
            const missingTerms = [];
            for (const term of registry.allTerms) {
                const targetFile = join(termsDir, term.relativeOutputPath);
                try {
                    await fs.access(targetFile);
                } catch {
                    missingTerms.push(`${term.curie} -> ${term.relativeOutputPath}`);
                }
            }
            expect(missingTerms).toEqual([]);

            // 2. Preserved namespace meta-refresh redirects
            const rootRedirect = await fs.readFile(join(termsDir, 'index.html'), 'utf-8');
            expect(rootRedirect).toContain('http-equiv="refresh"');

            const expectedRedirectNamespaces = ['dopc', 'epd', 'eprel', 'signature', 'tyre', 'unit'];
            for (const ns of expectedRedirectNamespaces) {
                const nsRedirect = await fs.readFile(join(termsDir, ns, 'index.html'), 'utf-8');
                expect(nsRedirect).toContain('http-equiv="refresh"');
            }

            // Collect all generated term HTML files recursively (excluding index.html redirects)
            const allGeneratedHtmlFiles = [];
            async function collectTermHtmlFiles(dir) {
                const entries = await fs.readdir(dir, { withFileTypes: true });
                for (const entry of entries) {
                    const fullPath = join(dir, entry.name);
                    if (entry.isDirectory()) {
                        // If a subdirectory has an index.html, ensure it remains a redirect
                        try {
                            const subRedirect = await fs.readFile(join(fullPath, 'index.html'), 'utf-8');
                            expect(subRedirect).toContain('http-equiv="refresh"');
                        } catch {
                            // Subdirectory without redirect stub (if any future namespace is added)
                        }
                        await collectTermHtmlFiles(fullPath);
                    } else if (entry.isFile() && entry.name.endsWith('.html') && entry.name !== 'index.html') {
                        allGeneratedHtmlFiles.push(fullPath);
                    }
                }
            }
            await collectTermHtmlFiles(termsDir);
            expect(allGeneratedHtmlFiles).toHaveLength(registry.allTerms.length);

            // 3 & 4. 100% internal link integrity + cleanliness & i18n invariants across EVERY term page
            const rootI18n = JSON.parse(await fs.readFile(join(PROJECT_ROOT, 'index.i18n.json'), 'utf-8'));
            const validRootKeys = new Set(Object.keys(rootI18n));
            const hrefRegex = /href="([^"]+)"/g;
            const i18nKeyRegex = /data-i18n-key=["']([^"']+)["']/g;

            const brokenLinks = [];
            const invalidI18nKeys = [];
            const cleanlinessViolations = [];
            const checkedTargets = new Map();

            for (const fullPath of allGeneratedHtmlFiles) {
                const html = await fs.readFile(fullPath, 'utf-8');
                const relFile = fullPath.slice(termsDir.length + 1);

                if (html.includes('[object Object]')) {
                    cleanlinessViolations.push(`${relFile}: contains [object Object]`);
                }
                if (html.includes('pending-term-link')) {
                    cleanlinessViolations.push(`${relFile}: contains pending-term-link`);
                }
                if (html.includes('data-section="diagram"')) {
                    cleanlinessViolations.push(`${relFile}: contains data-section="diagram"`);
                }
                if (html.includes('mermaid.esm.min.mjs')) {
                    cleanlinessViolations.push(`${relFile}: contains mermaid.esm.min.mjs`);
                }

                let i18nMatch;
                while ((i18nMatch = i18nKeyRegex.exec(html)) !== null) {
                    if (!validRootKeys.has(i18nMatch[1])) {
                        invalidI18nKeys.push(`${relFile}: ${i18nMatch[1]}`);
                    }
                }

                let hrefMatch;
                while ((hrefMatch = hrefRegex.exec(html)) !== null) {
                    const href = hrefMatch[1];
                    if (
                        href.startsWith('http://')
                        || href.startsWith('https://')
                        || href.startsWith('#')
                        || href.startsWith('mailto:')
                        || href.startsWith('javascript:')
                    ) {
                        continue;
                    }
                    const cleanHref = href.split('#')[0].split('?')[0];
                    if (!cleanHref) continue;

                    const resolvedTarget = resolve(dirname(fullPath), cleanHref);
                    let exists = checkedTargets.get(resolvedTarget);
                    if (exists === undefined) {
                        try {
                            await fs.access(resolvedTarget);
                            exists = true;
                        } catch {
                            exists = false;
                        }
                        checkedTargets.set(resolvedTarget, exists);
                    }
                    if (!exists) {
                        brokenLinks.push(`${relFile} -> ${href}`);
                    }
                }
            }

            expect(cleanlinessViolations).toEqual([]);
            expect(invalidI18nKeys).toEqual([]);
            expect(brokenLinks).toEqual([]);
        });
    });

    describe('Step 1.8: Table Layout Polish', () => {
        it('renders 3-column Schema.org property tables unified across direct and inherited groups, nowrap unit symbols, scroll wrappers, and zero table-control JS chrome', async () => {
            const termsDir = join(PROJECT_ROOT, 'dist', 'spec', KEYSTONE_VERSION, 'terms');

            // 1. BatteryProduct.html: unified single <table> with strictly 3 columns (Property, Expected Type, Description — NO Unit or Visibility)
            const batteryHtml = await fs.readFile(join(termsDir, 'BatteryProduct.html'), 'utf-8');
            const batteryPropsMatch = batteryHtml.match(/<section class="term-section" data-section="properties">[\s\S]*?<\/section>/);
            expect(batteryPropsMatch).not.toBeNull();
            expect(batteryPropsMatch[0]).toContain('<div class="table-scroll-wrapper">');
            expect(batteryPropsMatch[0]).toContain('<table class="spec-table" data-table-id="class-properties">');
            expect(batteryPropsMatch[0]).toContain('<col class="col-property">');
            expect(batteryPropsMatch[0]).toContain('<col class="col-type">');
            expect(batteryPropsMatch[0]).toContain('<col class="col-description">');
            // Strictly 1 table inside data-section="properties" containing both direct & inherited tbodies
            expect([...batteryPropsMatch[0].matchAll(/<table\b/g)]).toHaveLength(1);
            expect(batteryPropsMatch[0]).toContain('<tbody data-property-group="direct">');
            expect(batteryPropsMatch[0]).toContain('</span><br><code>(dppk:');
            expect(batteryPropsMatch[0]).toContain('<tbody data-property-group="inherited" data-from-class="dppk:Product">');
            expect(batteryPropsMatch[0]).toContain('<tr class="spec-table-group-row"><th colspan="3" scope="colgroup">Properties from <a href="Product.html">dppk:Product</a></th></tr>');
            // Strictly 3 column headers in <thead> — no Unit or Visibility columns
            const batteryTheadMatch = batteryPropsMatch[0].match(/<thead>[\s\S]*?<\/thead>/);
            expect(batteryTheadMatch).not.toBeNull();
            expect([...batteryTheadMatch[0].matchAll(/<th\b/g)]).toHaveLength(3);
            expect(batteryTheadMatch[0]).toContain('data-col-key="property"');
            expect(batteryTheadMatch[0]).toContain('data-col-key="expected-type"');
            expect(batteryTheadMatch[0]).toContain('data-col-key="description"');
            expect(batteryTheadMatch[0]).not.toContain('>Unit</th>');
            expect(batteryTheadMatch[0]).not.toContain('>Visibility</th>');
            // No legacy separate direct-properties / inherited-properties sections and no table-controls JS
            expect(batteryHtml).not.toContain('data-section="direct-properties"');
            expect(batteryHtml).not.toContain('data-section="inherited-properties"');
            expect(batteryHtml).not.toContain('spec-table-controls');

            // 2. Sub-namespace multi-ancestor class (eprel/EprelRegistration.html): 1 unified table, 2 inherited tbodies
            const eprelHtml = await fs.readFile(join(termsDir, 'eprel', 'EprelRegistration.html'), 'utf-8');
            const eprelPropsMatch = eprelHtml.match(/<section class="term-section" data-section="properties">[\s\S]*?<\/section>/);
            expect(eprelPropsMatch).not.toBeNull();
            expect([...eprelPropsMatch[0].matchAll(/<table\b/g)]).toHaveLength(1);
            expect(eprelPropsMatch[0]).toContain('<tbody data-property-group="direct">');
            expect(eprelPropsMatch[0]).toContain('<tbody data-property-group="inherited" data-from-class="dppk:Certification">');
            expect(eprelPropsMatch[0]).toContain('<tbody data-property-group="inherited" data-from-class="dppk:RelatedResource">');
            expect(eprelHtml).not.toContain('spec-table-controls');

            // 3. Unit.html Instances table: wrapped in .table-scroll-wrapper with .col-symbol & .col-symbol-cell
            const unitHtml = await fs.readFile(join(termsDir, 'Unit.html'), 'utf-8');
            const unitInstancesMatch = unitHtml.match(/<section class="term-section" data-section="instances">[\s\S]*?<\/section>/);
            expect(unitInstancesMatch).not.toBeNull();
            expect(unitInstancesMatch[0]).toContain('<div class="table-scroll-wrapper">');
            expect(unitInstancesMatch[0]).toContain('<col class="col-symbol">');
            expect(unitInstancesMatch[0]).toContain('<td class="col-symbol-cell">');

            // 4. Shared CSS contains nowrap rules for unit symbols, scroll wrapper, and group-row styling
            const css = await fs.readFile(join(PROJECT_ROOT, 'src', 'branding', 'css', 'spec-docs.css'), 'utf-8');
            expect(css).toContain('.table-scroll-wrapper');
            expect(css).toContain('.col-symbol-cell');
            expect(css).toContain('.spec-table-group-row');
            expect(css).toMatch(/\.term-unit-symbol-badge[\s\S]*?white-space:\s*nowrap/);
            expect(css).not.toContain('.spec-table-toolbar');
            expect(css).not.toContain('.spec-col-resizer');
        });
    });

    describe('Step 2.1: Context Description Pages Linked to Canonical Term Pages', () => {
        it('renders Context Description pages with canonical term links, sibling context imports, prefixes, nested paths, Expanded By directives, keyword aliases, and localized descriptions', async () => {
            const ctxRoot = join(TEMP_DIR, 'step-2-1-context-descriptions');
            const srcDir = join(ctxRoot, 'src');
            const distSpecDir = join(ctxRoot, 'dist', 'spec');
            const srcCoreOnt = join(srcDir, 'ontology', KEYSTONE_VERSION, 'core');
            const distCoreOnt = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'core');
            const distSectorsOnt = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const srcCtxDir = join(srcDir, 'contexts', KEYSTONE_VERSION);
            const distCtxDir = join(distSpecDir, 'contexts', KEYSTONE_VERSION);

            await fs.mkdir(srcCoreOnt, { recursive: true });
            await fs.mkdir(distCoreOnt, { recursive: true });
            await fs.mkdir(distSectorsOnt, { recursive: true });
            await fs.mkdir(srcCtxDir, { recursive: true });
            await fs.mkdir(distCtxDir, { recursive: true });

            const coreOntContent = JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Core.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Core Test Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk:Product',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Product' },
                            { '@language': 'de', '@value': 'Produkt' }
                        ],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'A general product.' },
                            { '@language': 'de', '@value': 'Ein allgemeines Produkt.' }
                        ]
                    },
                    {
                        '@id': 'dppk:gtin',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:domain': { '@id': 'dppk:Product' },
                        'rdfs:range': { '@id': 'xsd:string' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'GTIN' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Global Trade Item Number.' }]
                    }
                ]
            });

            const tyreOntContent = JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Tyre.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Tyre Test Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk-tyre:Tyre',
                        '@type': 'rdfs:Class',
                        'rdfs:subClassOf': { '@id': 'dppk:Product' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'A road tyre.' }]
                    },
                    {
                        '@id': 'dppk-tyre:TyreClassValue',
                        '@type': 'rdfs:Class',
                        'owl:oneOf': [{ '@id': 'dppk-tyre:TyreClassC1' }],
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Class Value' }]
                    },
                    {
                        '@id': 'dppk-tyre:TyreClassC1',
                        '@type': 'dppk-tyre:TyreClassValue',
                        'rdfs:label': [{ '@language': 'en', '@value': 'C1' }],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'Class C1 passenger tyre.' },
                            { '@language': 'de', '@value': 'Pkw-Reifen der Klasse C1.' }
                        ]
                    },
                    {
                        '@id': 'dppk-tyre:tyreClass',
                        '@type': 'owl:ObjectProperty',
                        'rdfs:domain': { '@id': 'dppk-tyre:Tyre' },
                        'rdfs:range': { '@id': 'dppk-tyre:TyreClassValue' },
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Tyre Class' },
                            { '@language': 'de', '@value': 'Reifenklasse' }
                        ],
                        'rdfs:comment': [
                            { '@language': 'en', '@value': 'Regulatory tyre class.' },
                            { '@language': 'de', '@value': 'Regulatorische Reifenklasse.' }
                        ]
                    }
                ]
            });

            const coreCtxContent = JSON.stringify({
                '@context': {
                    type: '@type',
                    id: '@id',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    Product: 'dppk:Product',
                    gtin: 'dppk:gtin'
                }
            });

            const tyreCtxContent = JSON.stringify({
                '@context': [
                    `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-core.context.jsonld`,
                    {
                        '@version': 1.1,
                        dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                        'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`,
                        schema: 'https://schema.org/',
                        Tyre: 'dppk-tyre:Tyre',
                        tyreClass: {
                            '@id': 'dppk-tyre:tyreClass',
                            '@type': '@vocab',
                            '@context': {
                                '@vocab': 'https://example.org/ignored-vocab#',
                                C1: 'dppk-tyre:TyreClassC1'
                            }
                        },
                        externalLabel: {
                            '@id': 'schema:name',
                            '@container': '@language'
                        }
                    }
                ]
            });

            await fs.writeFile(join(srcCoreOnt, 'Core.jsonld'), coreOntContent);
            await fs.writeFile(join(distCoreOnt, 'Core.jsonld'), coreOntContent);
            await fs.writeFile(join(distSectorsOnt, 'Tyre.jsonld'), tyreOntContent);
            await fs.writeFile(join(srcCtxDir, 'dpp-core.context.jsonld'), coreCtxContent);
            await fs.writeFile(join(distCtxDir, 'dpp-core.context.jsonld'), coreCtxContent);
            await fs.writeFile(join(srcCtxDir, 'dpp-tyre.context.jsonld'), tyreCtxContent);
            await fs.writeFile(join(distCtxDir, 'dpp-tyre.context.jsonld'), tyreCtxContent);

            await generateSpecDocs({ srcDir, distDir: distSpecDir });

            const tyreCtxHtml = await fs.readFile(join(distCtxDir, 'dpp-tyre.context', 'index.html'), 'utf-8');
            expect(tyreCtxHtml).toContain('href="../../../../branding/css/keystone-style.css"');
            expect(tyreCtxHtml).toContain('href="../../../../branding/css/spec-docs.css"');
            expect(tyreCtxHtml).toContain("loadHeader('dpp-header-container', '../../../..')");
            expect(tyreCtxHtml).toContain("LanguageManager.init('../../../../index.i18n.json')");
            expect(tyreCtxHtml).toContain('data-section="header"');
            expect(tyreCtxHtml).toContain('data-section="imports"');
            // Sibling import links to local Context Description + raw file
            expect(tyreCtxHtml).toContain('href="../dpp-core.context/index.html"');
            expect(tyreCtxHtml).toContain('href="../dpp-core.context.jsonld"');
            // Namespace prefixes section
            expect(tyreCtxHtml).toContain('data-section="prefixes"');
            expect(tyreCtxHtml).toContain('<code>dppk-tyre</code>');
            // Term mappings table linking to canonical term pages under ../../../v3/terms/ with CURIE + localized Label columns
            const mappingsMatch = tyreCtxHtml.match(/<section class="term-section" data-section="term-mappings">[\s\S]*?<\/section>/);
            expect(mappingsMatch).not.toBeNull();
            expect(mappingsMatch[0]).toContain('<th data-col-key="expanded-by">Expanded By</th>');
            expect(mappingsMatch[0]).toContain('<th data-col-key="label">Label</th>');
            expect(mappingsMatch[0]).not.toContain('data-col-key="description"');
            expect(mappingsMatch[0]).toContain('<code>Tyre</code>');
            expect(mappingsMatch[0]).toContain(`<td><a href="../../../${KEYSTONE_VERSION}/terms/tyre/Tyre.html">dppk-tyre:Tyre</a></td>`);
            expect(mappingsMatch[0]).toContain('<code>tyreClass</code>');
            expect(mappingsMatch[0]).toContain(`<td><a href="../../../${KEYSTONE_VERSION}/terms/tyre/tyreClass.html">dppk-tyre:tyreClass</a></td>`);
            expect(mappingsMatch[0]).toContain('<code>@type: @vocab</code>');
            expect(mappingsMatch[0]).toContain('Reifenklasse');
            expect(mappingsMatch[0]).toContain('<code>tyreClass.C1</code>');
            expect(mappingsMatch[0]).toContain(`<td><a href="../../../${KEYSTONE_VERSION}/terms/tyre/TyreClassC1.html">dppk-tyre:TyreClassC1</a></td>`);
            expect(mappingsMatch[0]).toContain('<code>externalLabel</code>');
            expect(mappingsMatch[0]).toContain('href="https://schema.org/name"');
            expect(mappingsMatch[0]).toContain('<code>@container: @language</code>');
            // Long rdfs:comment descriptions are omitted from Context Description tables (kept on canonical term pages)
            expect(mappingsMatch[0]).not.toContain('Pkw-Reifen der Klasse C1.');
            // Context-level @version and @vocab must NOT appear as mapped JSON keys
            expect(mappingsMatch[0]).not.toContain('<code>@version</code>');
            expect(mappingsMatch[0]).not.toContain('<code>tyreClass.@vocab</code>');
            expect(tyreCtxHtml).not.toContain('[object Object]');

            // Core context: keyword aliases (type, id) and default-namespace canonical term links
            const coreCtxHtml = await fs.readFile(join(distCtxDir, 'dpp-core.context', 'index.html'), 'utf-8');
            expect(coreCtxHtml).toContain('<code>type</code>');
            expect(coreCtxHtml).toContain('JSON-LD keyword alias for @type');
            expect(coreCtxHtml).toContain('<code>id</code>');
            expect(coreCtxHtml).toContain('JSON-LD keyword alias for @id');
            expect(coreCtxHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/Product.html"`);
            expect(coreCtxHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/gtin.html"`);
        });

        it('emits upgraded Context Description pages in dist/spec/contexts/v3/ with valid canonical term links, sibling imports, and zero broken links', async () => {
            const contextsDir = join(PROJECT_ROOT, 'dist', 'spec', 'contexts', KEYSTONE_VERSION);

            // 1. dpp-core.context/index.html
            const coreHtml = await fs.readFile(join(contextsDir, 'dpp-core.context', 'index.html'), 'utf-8');
            expect(coreHtml).toContain('href="../../../../branding/css/spec-docs.css"');
            expect(coreHtml).toContain('href="../dpp-general-product.context/index.html"');
            expect(coreHtml).toContain('href="../dpp-packaging.context/index.html"');
            expect(coreHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/DigitalProductPassport.html"`);
            expect(coreHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/uniqueProductIdentifier.html"`);
            expect(coreHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/Model.html"`);
            expect(coreHtml).toContain('<code>@type: @id</code>');
            expect(coreHtml).toContain('<code>@container: @set</code>');
            expect(coreHtml).toContain('JSON-LD keyword alias for @type');

            // 2. dpp-battery.context/index.html
            const batteryHtml = await fs.readFile(join(contextsDir, 'dpp-battery.context', 'index.html'), 'utf-8');
            expect(batteryHtml).toContain('href="../dpp-core.context/index.html"');
            expect(batteryHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/BatteryProduct.html"`);
            expect(batteryHtml).toContain('<code>materialComposition.percentage</code>');
            expect(batteryHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/componentPercentage.html"`);

            // 3. dpp-tyre.context/index.html
            const tyreHtml = await fs.readFile(join(contextsDir, 'dpp-tyre.context', 'index.html'), 'utf-8');
            expect(tyreHtml).toContain('href="../dpp-core.context/index.html"');
            expect(tyreHtml).toContain('href="../dpp-eprel.context/index.html"');
            expect(tyreHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/tyre/Tyre.html"`);
            expect(tyreHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/tyre/tyreClass.html"`);
            expect(tyreHtml).toContain('<code>tyreClass.C1</code>');
            expect(tyreHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/tyre/TyreClassC1.html"`);
            expect(tyreHtml).toContain('<code>tyreFuelEfficiencyClass.A</code>');
            expect(tyreHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/tyre/TyreLabelGradeA.html"`);
            expect(tyreHtml).toContain(`href="../../../${KEYSTONE_VERSION}/terms/tyre/tyreSectionWidth.html"`);

            // 4. dpp-keystone-to-ec.context/index.html (external EC IRIs + @version/@vocab excluded)
            const ecHtml = await fs.readFile(join(contextsDir, 'dpp-keystone-to-ec.context', 'index.html'), 'utf-8');
            expect(ecHtml).toContain('https://repository.product-passport.ec.europa.eu/core/vocabs/core-vocabulary#DigitalProductPassport');
            expect(ecHtml).not.toContain('<code>@version</code>');
            expect(ecHtml).not.toContain('<code>granularity.@vocab</code>');

            // 5. Link integrity & cleanliness across ALL generated Context Description pages
            const rootI18n = JSON.parse(await fs.readFile(join(PROJECT_ROOT, 'index.i18n.json'), 'utf-8'));
            const validRootKeys = new Set(Object.keys(rootI18n));
            const hrefRegex = /href="([^"]+)"/g;
            const i18nKeyRegex = /data-i18n-key=["']([^"']+)["']/g;
            const brokenLinks = [];
            const invalidI18nKeys = [];

            const entries = await fs.readdir(contextsDir, { withFileTypes: true });
            const ctxDirs = entries.filter((e) => e.isDirectory());
            expect(ctxDirs.length).toBeGreaterThan(5);

            for (const dir of ctxDirs) {
                const fullPath = join(contextsDir, dir.name, 'index.html');
                const html = await fs.readFile(fullPath, 'utf-8');
                expect(html).not.toContain('[object Object]');
                expect(html).not.toContain('pending-term-link');

                let i18nMatch;
                while ((i18nMatch = i18nKeyRegex.exec(html)) !== null) {
                    if (!validRootKeys.has(i18nMatch[1])) {
                        invalidI18nKeys.push(`${dir.name}: ${i18nMatch[1]}`);
                    }
                }

                let hrefMatch;
                while ((hrefMatch = hrefRegex.exec(html)) !== null) {
                    const href = hrefMatch[1];
                    if (
                        href.startsWith('http://')
                        || href.startsWith('https://')
                        || href.startsWith('#')
                        || href.startsWith('mailto:')
                        || href.startsWith('javascript:')
                    ) {
                        continue;
                    }
                    const cleanHref = href.split('#')[0].split('?')[0];
                    if (!cleanHref) continue;
                    const resolvedTarget = resolve(dirname(fullPath), cleanHref);
                    try {
                        await fs.access(resolvedTarget);
                    } catch {
                        brokenLinks.push(`${dir.name}/index.html -> ${href}`);
                    }
                }
            }

            expect(invalidI18nKeys).toEqual([]);
            expect(brokenLinks).toEqual([]);
        });
    });

    describe('Step 2.2: Module & Sector Overview Pages', () => {
        it('renders cohesive linked Module & Sector overview pages (classes, datatypes, enumerations with values, 3-column properties, annotation properties, units, imports, sources)', async () => {
            const modRoot = join(TEMP_DIR, 'step22-module-overviews');
            const srcDir = join(modRoot, 'src');
            const distSpecDir = join(modRoot, 'dist', 'spec');

            const srcCoreOnt = join(srcDir, 'ontology', KEYSTONE_VERSION, 'core');
            const distCoreOnt = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'core');
            const srcSectorsOnt = join(srcDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const distSectorsOnt = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const srcCtxDir = join(srcDir, 'contexts', KEYSTONE_VERSION);
            const distCtxDir = join(distSpecDir, 'contexts', KEYSTONE_VERSION);

            await fs.mkdir(srcCoreOnt, { recursive: true });
            await fs.mkdir(distCoreOnt, { recursive: true });
            await fs.mkdir(srcSectorsOnt, { recursive: true });
            await fs.mkdir(distSectorsOnt, { recursive: true });
            await fs.mkdir(srcCtxDir, { recursive: true });
            await fs.mkdir(distCtxDir, { recursive: true });

            const unitOntContent = JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    dcterms: 'http://purl.org/dc/terms/',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-unit': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Unit.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [
                    { '@language': 'en', '@value': 'Core Units Ontology' },
                    { '@language': 'de', '@value': 'Kern-Einheitenontologie' }
                ],
                'dcterms:description': [
                    { '@language': 'en', '@value': 'Standard units of measurement.' },
                    { '@language': 'de', '@value': 'Standard-Maßeinheiten.' }
                ],
                '@graph': [
                    {
                        '@id': 'dppk:Unit',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Unit' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Base class for measurement units.' }]
                    },
                    {
                        '@id': 'dppk:unit',
                        '@type': 'owl:AnnotationProperty',
                        'rdfs:range': { '@id': 'dppk:Unit' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Unit of Measurement' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Annotates a property with its measurement unit.' }]
                    },
                    {
                        '@id': 'dppk-unit:Kilogram',
                        '@type': 'dppk:Unit',
                        'dppk:unitSymbol': 'kg',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Kilogram' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'SI base unit of mass.' }]
                    },
                    {
                        '@id': 'dppk-unit:AmpereHour',
                        '@type': 'dppk:Unit',
                        'dppk:unitSymbol': 'Ah',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Ampere-hour' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Unit of electric charge.' }]
                    }
                ]
            });

            const sectorOntContent = JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    dcterms: 'http://purl.org/dc/terms/',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`,
                    'dppk-unit': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Tyre.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [
                    { '@language': 'en', '@value': 'Tyre Sector Ontology' },
                    { '@language': 'de', '@value': 'Reifen-Sektorontologie' }
                ],
                'dcterms:description': [
                    { '@language': 'en', '@value': 'Sector model for road tyres.' },
                    { '@language': 'de', '@value': 'Sektormodell für Straßenreifen.' }
                ],
                'dcterms:source': 'Based on EU Tyre Labelling Regulation (EU) 2020/740.',
                'owl:imports': [
                    { '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Unit.jsonld` }
                ],
                '@graph': [
                    {
                        '@id': 'dppk-tyre:Tyre',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'A pneumatic road tyre.' }]
                    },
                    {
                        '@id': 'dppk-tyre:TyreCodeLiteral',
                        '@type': 'rdfs:Datatype',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Code Literal' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Formatted tyre designation literal.' }]
                    },
                    {
                        '@id': 'dppk-tyre:TyreClassValue',
                        '@type': 'rdfs:Class',
                        'owl:oneOf': [
                            { '@id': 'dppk-tyre:TyreClassC1' },
                            { '@id': 'dppk-tyre:TyreClassC2' }
                        ],
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Class Value' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Allowed regulatory tyre classes.' }]
                    },
                    {
                        '@id': 'dppk-tyre:TyreClassC1',
                        '@type': 'dppk-tyre:TyreClassValue',
                        'rdfs:label': [{ '@language': 'en', '@value': 'C1' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Passenger car tyre.' }]
                    },
                    {
                        '@id': 'dppk-tyre:TyreClassC2',
                        '@type': 'dppk-tyre:TyreClassValue',
                        'rdfs:label': [{ '@language': 'en', '@value': 'C2' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Light commercial vehicle tyre.' }]
                    },
                    {
                        '@id': 'dppk-tyre:tyreWidth',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:domain': { '@id': 'dppk-tyre:Tyre' },
                        'rdfs:range': { '@id': 'xsd:decimal' },
                        'dppk:unit': { '@id': 'dppk-unit:Kilogram' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Width' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Nominal section width.' }]
                    },
                    {
                        '@id': 'dppk-tyre:tyreClass',
                        '@type': 'owl:ObjectProperty',
                        'rdfs:domain': { '@id': 'dppk-tyre:Tyre' },
                        'rdfs:range': { '@id': 'dppk-tyre:TyreClassValue' },
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Tyre Class' },
                            { '@language': 'de', '@value': 'Reifenklasse' }
                        ],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Assigned regulatory class.' }]
                    }
                ]
            });

            await fs.writeFile(join(srcCoreOnt, 'Unit.jsonld'), unitOntContent);
            await fs.writeFile(join(distCoreOnt, 'Unit.jsonld'), unitOntContent);
            await fs.writeFile(join(srcSectorsOnt, 'Tyre.jsonld'), sectorOntContent);
            await fs.writeFile(join(distSectorsOnt, 'Tyre.jsonld'), sectorOntContent);

            await generateSpecDocs({ srcDir, distDir: distSpecDir });

            // 1. Verify Core Unit module overview page
            const unitHtml = await fs.readFile(join(distCoreOnt, 'Unit', 'index.html'), 'utf-8');
            expect(unitHtml).toContain('data-page-kind="module-overview"');
            expect(unitHtml).toContain('href="../../../../../branding/css/keystone-style.css"');
            expect(unitHtml).toContain('href="../../../../../branding/css/spec-docs.css"');
            expect(unitHtml).toContain("loadHeader('dpp-header-container', '../../../../..')");
            expect(unitHtml).toContain("LanguageManager.init('../../../../../index.i18n.json')");
            expect(unitHtml).not.toContain('<style>');
            expect(unitHtml).toContain('Core Module');
            expect(unitHtml).toContain('Kern-Einheitenontologie');
            expect(unitHtml).toContain('href="../Unit.jsonld"');

            // Classes section has Unit ONLY (not Kilogram/AmpereHour!) and uses core heading
            const unitClassesSection = unitHtml.match(/<section class="term-section" data-section="classes">[\s\S]*?<\/section>/);
            expect(unitClassesSection).not.toBeNull();
            expect(unitClassesSection[0]).toContain('<h2>Classes</h2>');
            expect(unitClassesSection[0]).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/Unit.html"`);
            expect(unitClassesSection[0]).not.toContain('Kilogram');

            // Annotation Properties section has dppk:unit linked to canonical page
            const unitAnnotSection = unitHtml.match(/<section class="term-section" data-section="annotation-properties">[\s\S]*?<\/section>/);
            expect(unitAnnotSection).not.toBeNull();
            expect(unitAnnotSection[0]).toContain('<h2>Annotation Properties</h2>');
            expect(unitAnnotSection[0]).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/unit.html"`);

            // Units section lists AmpereHour before Kilogram (alphabetical by localName) with symbol badges
            const unitUnitsSection = unitHtml.match(/<section class="term-section" data-section="units">[\s\S]*?<\/section>/);
            expect(unitUnitsSection).not.toBeNull();
            expect(unitUnitsSection[0]).toContain('<h2>Units</h2>');
            expect(unitUnitsSection[0]).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/unit/AmpereHour.html"`);
            expect(unitUnitsSection[0]).toContain('<span class="term-unit-symbol-badge">Ah</span>');
            expect(unitUnitsSection[0]).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/unit/Kilogram.html"`);
            expect(unitUnitsSection[0]).toContain('<span class="term-unit-symbol-badge">kg</span>');
            expect(unitUnitsSection[0].indexOf('AmpereHour')).toBeLessThan(unitUnitsSection[0].indexOf('Kilogram'));

            // 2. Verify Sector Tyre module overview page
            const tyreHtml = await fs.readFile(join(distSectorsOnt, 'Tyre', 'index.html'), 'utf-8');
            expect(tyreHtml).toContain('data-page-kind="module-overview"');
            expect(tyreHtml).toContain('Sector Module');
            expect(tyreHtml).toContain('Reifen-Sektorontologie');
            expect(tyreHtml).toContain('href="../Tyre.jsonld"');

            // Imported Modules links to ../../core/Unit/index.html + raw JSON-LD
            const importsSection = tyreHtml.match(/<section class="term-section" data-section="imports">[\s\S]*?<\/section>/);
            expect(importsSection).not.toBeNull();
            expect(importsSection[0]).toContain('href="../../core/Unit/index.html"');
            expect(importsSection[0]).toContain('href="../../core/Unit.jsonld"');
            expect(importsSection[0]).toContain('Core Units Ontology');

            // Sources section preserves module-level dcterms:source
            const sourcesSection = tyreHtml.match(/<section class="term-section" data-section="sources">[\s\S]*?<\/section>/);
            expect(sourcesSection).not.toBeNull();
            expect(sourcesSection[0]).toContain('EU Tyre Labelling Regulation (EU) 2020/740');

            // Classes & Datatypes section includes Tyre and TyreCodeLiteral, NOT TyreClassC1/C2
            const tyreClassesSection = tyreHtml.match(/<section class="term-section" data-section="classes">[\s\S]*?<\/section>/);
            expect(tyreClassesSection).not.toBeNull();
            expect(tyreClassesSection[0]).toContain('<h2>Sector-Specific Classes &amp; Datatypes</h2>');
            expect(tyreClassesSection[0]).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/tyre/Tyre.html"`);
            expect(tyreClassesSection[0]).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/tyre/TyreCodeLiteral.html"`);
            expect(tyreClassesSection[0]).not.toContain('TyreClassC1');

            // Enumerations section groups TyreClassValue with inline linked C1, C2 in owl:oneOf order
            const tyreEnumsSection = tyreHtml.match(/<section class="term-section" data-section="enumerations">[\s\S]*?<\/section>/);
            expect(tyreEnumsSection).not.toBeNull();
            expect(tyreEnumsSection[0]).toContain('<h2>Sector-Specific Enumerations</h2>');
            expect(tyreEnumsSection[0]).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/tyre/TyreClassValue.html"`);
            expect(tyreEnumsSection[0]).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/tyre/TyreClassC1.html"`);
            expect(tyreEnumsSection[0]).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/tyre/TyreClassC2.html"`);
            expect(tyreEnumsSection[0].indexOf('TyreClassC1')).toBeLessThan(tyreEnumsSection[0].indexOf('TyreClassC2'));

            // Properties section uses 3-column Schema.org table linking every property to canonical term page, sorted alphabetically
            const tyrePropsSection = tyreHtml.match(/<section class="term-section" data-section="properties">[\s\S]*?<\/section>/);
            expect(tyrePropsSection).not.toBeNull();
            expect(tyrePropsSection[0]).toContain('<h2>Sector-Specific Properties</h2>');
            expect(tyrePropsSection[0]).toContain('data-table-id="class-properties"');
            expect(tyrePropsSection[0]).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/tyre/tyreClass.html"`);
            expect(tyrePropsSection[0]).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/tyre/tyreWidth.html"`);
            expect(tyrePropsSection[0]).toContain('Reifenklasse');
            expect(tyrePropsSection[0]).toContain('id="tyreClass"');
            expect(tyrePropsSection[0].indexOf('tyreClass.html')).toBeLessThan(tyrePropsSection[0].indexOf('tyreWidth.html'));
            // Must NOT include old extra annotation columns (Unit / Visibility)
            expect(tyrePropsSection[0]).not.toContain('<th>unit</th>');
            expect(tyreHtml).not.toContain('[object Object]');
        });

        it('emits upgraded Module & Sector overview pages across dist/spec/ontology/v3/ with 100% link integrity and zero inline styles', async () => {
            const ontologyDir = join(PROJECT_ROOT, 'dist', 'spec', 'ontology', KEYSTONE_VERSION);

            // 1. Tyre sector overview: sector-specific headings, classes, enumerations (with inline C1/C2/C3), 3-column linked properties, core imports
            const tyreHtml = await fs.readFile(join(ontologyDir, 'sectors', 'Tyre', 'index.html'), 'utf-8');
            expect(tyreHtml).toContain('data-page-kind="module-overview"');
            expect(tyreHtml).toContain('<h2>Sector-Specific Classes');
            expect(tyreHtml).toContain('<h2>Sector-Specific Enumerations</h2>');
            expect(tyreHtml).toContain('<h2>Sector-Specific Properties</h2>');
            expect(tyreHtml).toContain('href="../../../../../branding/css/spec-docs.css"');
            expect(tyreHtml).toContain('href="../../core/Product/index.html"');
            expect(tyreHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/tyre/Tyre.html"`);
            expect(tyreHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/tyre/TyreClassValue.html"`);
            expect(tyreHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/tyre/TyreClassC1.html"`);
            expect(tyreHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/tyre/tyreClass.html"`);

            // 2. IronSteel sector overview: preserves JRC dcterms:source attribution
            const ironHtml = await fs.readFile(join(ontologyDir, 'sectors', 'IronSteel', 'index.html'), 'utf-8');
            expect(ironHtml).toContain('data-section="sources"');
            expect(ironHtml).toContain('Joint Research Centre (JRC)');
            expect(ironHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/IronSteelProduct.html"`);

            // 3. Unit core overview: separates Units with symbols from Unit class & unitSymbol property
            const unitHtml = await fs.readFile(join(ontologyDir, 'core', 'Unit', 'index.html'), 'utf-8');
            expect(unitHtml).toContain('data-section="classes"');
            expect(unitHtml).toContain('data-section="properties"');
            expect(unitHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/unitSymbol.html"`);
            expect(unitHtml).toContain('data-section="units"');
            expect(unitHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/unit/Kilogram.html"`);
            expect(unitHtml).toContain('<span class="term-unit-symbol-badge">kg</span>');
            const unitClasses = unitHtml.match(/<section class="term-section" data-section="classes">[\s\S]*?<\/section>/);
            expect(unitClasses[0]).not.toContain('Kilogram');

            // 4. Visibility core overview: separates VisibilityValue enumeration from dppk:visibility annotation property
            const visHtml = await fs.readFile(join(ontologyDir, 'core', 'Visibility', 'index.html'), 'utf-8');
            expect(visHtml).toContain('data-section="enumerations"');
            expect(visHtml).toContain('data-section="annotation-properties"');
            expect(visHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/VisibilityValue.html"`);
            expect(visHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/Public.html"`);
            expect(visHtml).toContain(`href="../../../../${KEYSTONE_VERSION}/terms/visibility.html"`);

            // 5. Full sweep across ALL core/ and sectors/ module overview pages
            const rootI18n = JSON.parse(await fs.readFile(join(PROJECT_ROOT, 'index.i18n.json'), 'utf-8'));
            const validRootKeys = new Set(Object.keys(rootI18n));
            const hrefRegex = /href="([^"]+)"/g;
            const i18nKeyRegex = /data-i18n-key=["']([^"']+)["']/g;
            const brokenLinks = [];
            const invalidI18nKeys = [];
            let moduleCount = 0;

            for (const moduleType of ['core', 'sectors']) {
                const subDir = join(ontologyDir, moduleType);
                const entries = await fs.readdir(subDir, { withFileTypes: true });
                for (const entry of entries) {
                    if (!entry.isDirectory()) continue;
                    const fullPath = join(subDir, entry.name, 'index.html');
                    const html = await fs.readFile(fullPath, 'utf-8');
                    moduleCount++;

                    expect(html).toContain('data-page-kind="module-overview"');
                    expect(html).not.toContain('<style>');
                    expect(html).not.toContain('[object Object]');
                    expect(html).not.toContain('pending-term-link');

                    let i18nMatch;
                    while ((i18nMatch = i18nKeyRegex.exec(html)) !== null) {
                        if (!validRootKeys.has(i18nMatch[1])) {
                            invalidI18nKeys.push(`${moduleType}/${entry.name}: ${i18nMatch[1]}`);
                        }
                    }

                    let hrefMatch;
                    while ((hrefMatch = hrefRegex.exec(html)) !== null) {
                        const href = hrefMatch[1];
                        if (
                            href.startsWith('http://')
                            || href.startsWith('https://')
                            || href.startsWith('#')
                            || href.startsWith('mailto:')
                            || href.startsWith('javascript:')
                        ) {
                            continue;
                        }
                        const cleanHref = href.split('#')[0].split('?')[0];
                        if (!cleanHref) continue;
                        const resolvedTarget = resolve(dirname(fullPath), cleanHref);
                        try {
                            await fs.access(resolvedTarget);
                        } catch {
                            brokenLinks.push(`${moduleType}/${entry.name}/index.html -> ${href}`);
                        }
                    }
                }
            }

            expect(moduleCount).toBeGreaterThan(15);
            expect(invalidI18nKeys).toEqual([]);
            expect(brokenLinks).toEqual([]);
        });
    });

    describe('Step 2.3: Global Vocabulary Index', () => {
        it('renders Global Vocabulary Index with fixed 3-level root paths, module links, jump nav, and categorized canonical links across all namespaces', async () => {
            const idxRoot = join(TEMP_DIR, 'step23-global-index');
            const srcDir = join(idxRoot, 'src');
            const distSpecDir = join(idxRoot, 'dist', 'spec');

            const srcCoreOnt = join(srcDir, 'ontology', KEYSTONE_VERSION, 'core');
            const distCoreOnt = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'core');
            const srcSectorsOnt = join(srcDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const distSectorsOnt = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const srcCtxDir = join(srcDir, 'contexts', KEYSTONE_VERSION);
            const distCtxDir = join(distSpecDir, 'contexts', KEYSTONE_VERSION);

            await fs.mkdir(srcCoreOnt, { recursive: true });
            await fs.mkdir(distCoreOnt, { recursive: true });
            await fs.mkdir(srcSectorsOnt, { recursive: true });
            await fs.mkdir(distSectorsOnt, { recursive: true });
            await fs.mkdir(srcCtxDir, { recursive: true });
            await fs.mkdir(distCtxDir, { recursive: true });

            const coreOntContent = JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    dcterms: 'http://purl.org/dc/terms/',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-unit': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Core.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Core Test Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk:Product',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Product' },
                            { '@language': 'de', '@value': 'Produkt' }
                        ],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'A physical product.' }]
                    },
                    {
                        '@id': 'dppk:Unit',
                        '@type': 'rdfs:Class',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Unit' }]
                    },
                    {
                        '@id': 'dppk:visibility',
                        '@type': 'owl:AnnotationProperty',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Visibility' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Visibility tier.' }]
                    },
                    {
                        '@id': 'dppk:gtin',
                        '@type': 'owl:DatatypeProperty',
                        'rdfs:domain': { '@id': 'dppk:Product' },
                        'rdfs:range': { '@id': 'xsd:string' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'GTIN' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Global Trade Item Number.' }]
                    },
                    {
                        '@id': 'dppk-unit:Kilogram',
                        '@type': 'dppk:Unit',
                        'dppk:unitSymbol': 'kg',
                        'rdfs:label': [{ '@language': 'en', '@value': 'Kilogram' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'SI unit of mass.' }]
                    }
                ]
            });

            const tyreOntContent = JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    xsd: 'http://www.w3.org/2001/XMLSchema#',
                    dcterms: 'http://purl.org/dc/terms/',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Tyre.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'Tyre Sector Ontology' }],
                '@graph': [
                    {
                        '@id': 'dppk-tyre:Tyre',
                        '@type': 'rdfs:Class',
                        'rdfs:subClassOf': { '@id': 'dppk:Product' },
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre' }],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'A road tyre.' }]
                    },
                    {
                        '@id': 'dppk-tyre:TyreClassValue',
                        '@type': 'rdfs:Class',
                        'owl:oneOf': [{ '@id': 'dppk-tyre:TyreClassC1' }],
                        'rdfs:label': [{ '@language': 'en', '@value': 'Tyre Class Value' }]
                    },
                    {
                        '@id': 'dppk-tyre:TyreClassC1',
                        '@type': 'dppk-tyre:TyreClassValue',
                        'rdfs:label': [{ '@language': 'en', '@value': 'C1' }]
                    },
                    {
                        '@id': 'dppk-tyre:tyreClass',
                        '@type': 'owl:ObjectProperty',
                        'rdfs:domain': { '@id': 'dppk-tyre:Tyre' },
                        'rdfs:range': { '@id': 'dppk-tyre:TyreClassValue' },
                        'rdfs:label': [
                            { '@language': 'en', '@value': 'Tyre Class' },
                            { '@language': 'de', '@value': 'Reifenklasse' }
                        ],
                        'rdfs:comment': [{ '@language': 'en', '@value': 'Regulatory tyre class.' }]
                    }
                ]
            });

            await fs.writeFile(join(srcCoreOnt, 'Core.jsonld'), coreOntContent);
            await fs.writeFile(join(distCoreOnt, 'Core.jsonld'), coreOntContent);
            await fs.writeFile(join(srcSectorsOnt, 'Tyre.jsonld'), tyreOntContent);
            await fs.writeFile(join(distSectorsOnt, 'Tyre.jsonld'), tyreOntContent);

            await generateSpecDocs({ srcDir, distDir: distSpecDir });

            const html = await fs.readFile(join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'index.html'), 'utf-8');
            expect(html).toContain('data-page-kind="global-vocabulary-index"');
            // Fixed 3-level relative paths to dist/ root (no broken ../../branding/ or ../../lib/)
            expect(html).toContain('href="../../../branding/css/keystone-style.css"');
            expect(html).toContain('href="../../../branding/css/spec-docs.css"');
            expect(html).toContain("loadHeader('dpp-header-container', '../../..')");
            expect(html).toContain("LanguageManager.init('../../../index.i18n.json')");
            expect(html).not.toContain('href="../../branding/');
            expect(html).not.toContain("'../../lib/");
            expect(html).not.toContain('<style>');
            expect(html).not.toContain('[object Object]');

            // Jump navigation links
            expect(html).toContain('href="#modules"');
            expect(html).toContain('href="#classes"');
            expect(html).toContain('href="#enumerations"');
            expect(html).toContain('href="#properties"');
            expect(html).toContain('href="#annotation-properties"');
            expect(html).toContain('href="#units"');

            // Modules section links both core and sectors overviews + raw JSON-LD
            const modSection = html.match(/<section class="term-section" id="modules" data-section="modules">[\s\S]*?<\/section>/);
            expect(modSection).not.toBeNull();
            expect(modSection[0]).toContain('href="./core/Core/index.html"');
            expect(modSection[0]).toContain('href="./sectors/Tyre/index.html"');

            // Classes section includes Product, Tyre, Unit sorted alphabetically by localName (NOT Kilogram or TyreClassC1)
            const clsSection = html.match(/<section class="term-section" id="classes" data-section="classes">[\s\S]*?<\/section>/);
            expect(clsSection).not.toBeNull();
            expect(clsSection[0]).toContain(`href="../../${KEYSTONE_VERSION}/terms/Product.html"`);
            expect(clsSection[0]).toContain(`href="../../${KEYSTONE_VERSION}/terms/tyre/Tyre.html"`);
            expect(clsSection[0]).toContain(`href="../../${KEYSTONE_VERSION}/terms/Unit.html"`);
            expect(clsSection[0]).toContain('Produkt');
            expect(clsSection[0]).not.toContain('Kilogram');
            expect(clsSection[0]).not.toContain('TyreClassC1');
            expect(clsSection[0].indexOf('Product.html')).toBeLessThan(clsSection[0].indexOf('Tyre.html'));
            expect(clsSection[0].indexOf('Tyre.html')).toBeLessThan(clsSection[0].indexOf('Unit.html'));

            // Enumerations section includes TyreClassValue + inline linked C1
            const enumSection = html.match(/<section class="term-section" id="enumerations" data-section="enumerations">[\s\S]*?<\/section>/);
            expect(enumSection).not.toBeNull();
            expect(enumSection[0]).toContain(`href="../../${KEYSTONE_VERSION}/terms/tyre/TyreClassValue.html"`);
            expect(enumSection[0]).toContain(`href="../../${KEYSTONE_VERSION}/terms/tyre/TyreClassC1.html"`);

            // Properties section links gtin and tyreClass via 3-column Schema.org table
            const propSection = html.match(/<section class="term-section" id="properties" data-section="properties">[\s\S]*?<\/section>/);
            expect(propSection).not.toBeNull();
            expect(propSection[0]).toContain(`href="../../${KEYSTONE_VERSION}/terms/gtin.html"`);
            expect(propSection[0]).toContain(`href="../../${KEYSTONE_VERSION}/terms/tyre/tyreClass.html"`);
            expect(propSection[0]).toContain('Reifenklasse');
            expect(propSection[0].indexOf('gtin.html')).toBeLessThan(propSection[0].indexOf('tyreClass.html'));

            // Annotation Properties & Units sections
            const annotSection = html.match(/<section class="term-section" id="annotation-properties" data-section="annotation-properties">[\s\S]*?<\/section>/);
            expect(annotSection).not.toBeNull();
            expect(annotSection[0]).toContain(`href="../../${KEYSTONE_VERSION}/terms/visibility.html"`);

            const unitsSection = html.match(/<section class="term-section" id="units" data-section="units">[\s\S]*?<\/section>/);
            expect(unitsSection).not.toBeNull();
            expect(unitsSection[0]).toContain(`href="../../${KEYSTONE_VERSION}/terms/unit/Kilogram.html"`);
            expect(unitsSection[0]).toContain('<span class="term-unit-symbol-badge">kg</span>');
        });

        it('emits upgraded Global Vocabulary Index in dist/spec/ontology/v3/index.html linking 100% of registered terms with zero broken links', async () => {
            const ontologyDir = join(PROJECT_ROOT, 'dist', 'spec', 'ontology', KEYSTONE_VERSION);
            const contextDir = join(PROJECT_ROOT, 'dist', 'spec', 'contexts', KEYSTONE_VERSION);
            const globalIndexPath = join(ontologyDir, 'index.html');
            const html = await fs.readFile(globalIndexPath, 'utf-8');

            expect(html).toContain('data-page-kind="global-vocabulary-index"');
            expect(html).toContain('href="../../../branding/css/keystone-style.css"');
            expect(html).toContain('href="../../../branding/css/spec-docs.css"');
            expect(html).not.toContain('href="../../branding/');
            expect(html).not.toContain("'../../lib/");
            expect(html).not.toContain('<style>');
            expect(html).not.toContain('[object Object]');
            expect(html).not.toContain('pending-term-link');

            // 100% coverage: every single registered term across all namespaces is linked from the Global Vocabulary Index
            const registry = await buildTermRegistry({ ontologyDir, contextDir, version: KEYSTONE_VERSION });
            const missingTermLinks = [];
            for (const term of registry.allTerms) {
                const expectedHref = `href="../../${KEYSTONE_VERSION}/terms/${term.relativeOutputPath}"`;
                if (!html.includes(expectedHref)) {
                    missingTermLinks.push(`${term.curie} (${expectedHref})`);
                }
            }
            expect(missingTermLinks).toEqual([]);

            // Valid root i18n keys
            const rootI18n = JSON.parse(await fs.readFile(join(PROJECT_ROOT, 'index.i18n.json'), 'utf-8'));
            const validRootKeys = new Set(Object.keys(rootI18n));
            const i18nKeyRegex = /data-i18n-key=["']([^"']+)["']/g;
            const invalidI18nKeys = [];
            let i18nMatch;
            while ((i18nMatch = i18nKeyRegex.exec(html)) !== null) {
                if (!validRootKeys.has(i18nMatch[1])) {
                    invalidI18nKeys.push(i18nMatch[1]);
                }
            }
            expect(invalidI18nKeys).toEqual([]);

            // 100% local link integrity
            const hrefRegex = /href="([^"]+)"/g;
            const brokenLinks = [];
            let hrefMatch;
            while ((hrefMatch = hrefRegex.exec(html)) !== null) {
                const href = hrefMatch[1];
                if (
                    href.startsWith('http://')
                    || href.startsWith('https://')
                    || href.startsWith('#')
                    || href.startsWith('mailto:')
                    || href.startsWith('javascript:')
                ) {
                    continue;
                }
                const cleanHref = href.split('#')[0].split('?')[0];
                if (!cleanHref) continue;
                const resolvedTarget = resolve(dirname(globalIndexPath), cleanHref);
                try {
                    await fs.access(resolvedTarget);
                } catch {
                    brokenLinks.push(href);
                }
            }
            expect(brokenLinks).toEqual([]);
        });
    });

    describe('Step 3.1: Dedicated Styled Hub Index Pages', () => {
        const findRowByHref = (html, href) => {
            const rows = html.match(/<tr\b[\s\S]*?<\/tr>/g) || [];
            return rows.find((row) => row.includes(`href="${href}"`)) || null;
        };

        const getTableById = (html, tableId) => {
            const tables = html.match(/<table\b[\s\S]*?<\/table>/g) || [];
            return tables.find((t) => t.includes(`data-table-id="${tableId}"`)) || null;
        };

        const assertNoTemplateLeaks = (html) => {
            expect(html).not.toContain('escapeHtml(');
            expect(html).not.toContain('escapeAttr(');
            expect(html).not.toContain("' + ");
            expect(html).not.toContain('{{VERSION}}');
        };

        const assertContextFirstColHasNoCode = (ctxHtml) => {
            const ctxTable = getTableById(ctxHtml, 'hub-contexts');
            expect(ctxTable).not.toBeNull();
            const tbodyMatch = ctxTable.match(/<tbody>[\s\S]*?<\/tbody>/);
            expect(tbodyMatch).not.toBeNull();
            const rows = tbodyMatch[0].match(/<tr\b[\s\S]*?<\/tr>/g) || [];
            expect(rows.length).toBeGreaterThan(0);
            for (const row of rows) {
                const firstTdMatch = row.match(/<td\b[^>]*>[\s\S]*?<\/td>/);
                expect(firstTdMatch).not.toBeNull();
                expect(firstTdMatch[0]).not.toContain('<code');
            }
        };

        const assertValidationSchemaOrder = (valHtml) => {
            const jsonSchemasSection = valHtml.match(/<section class="term-section" id="json-schemas" data-section="json-schemas">[\s\S]*?<\/section>/);
            expect(jsonSchemasSection).not.toBeNull();
            const schemasHtml = jsonSchemasSection[0];
            const rootIdx = schemasHtml.indexOf('DPP Root Schema');
            const sharedIdx = schemasHtml.indexOf('Shared');
            const sectorIdx = schemasHtml.indexOf('Sector');
            expect(rootIdx).toBeGreaterThan(-1);
            expect(sharedIdx).toBeGreaterThan(rootIdx);
            expect(sectorIdx).toBeGreaterThan(sharedIdx);

            const shaclSection = valHtml.match(/<section class="term-section" id="shacl-shapes" data-section="shacl-shapes">[\s\S]*?<\/section>/);
            expect(shaclSection).not.toBeNull();
            const coreShaclIdx = shaclSection[0].indexOf('Core SHACL Shapes');
            const sectorShaclIdx = shaclSection[0].indexOf('Sector SHACL Shapes');
            expect(coreShaclIdx).toBeGreaterThan(-1);
            expect(sectorShaclIdx).toBeGreaterThan(coreShaclIdx);
        };

        it('enforces CSS table overflow & scoped table-layout contracts in src/branding/css/spec-docs.css', async () => {
            const css = await fs.readFile(join(PROJECT_ROOT, 'src', 'branding', 'css', 'spec-docs.css'), 'utf-8');
            const strippedCss = css.replace(/\/\*[\s\S]*?\*\//g, '');
            const cssRules = [];
            const ruleRegex = /([^{}]+)\{([^{}]+)\}/g;
            let ruleMatch;
            while ((ruleMatch = ruleRegex.exec(strippedCss)) !== null) {
                const selectors = ruleMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
                cssRules.push({ selectors, body: ruleMatch[2] });
            }

            // 1. .spec-table td (or shared .fact-table td, .spec-table td block) allows breaking long tokens anywhere
            const hasOverflowAnywhereOnSpecTd = cssRules.some(
                (r) => r.selectors.includes('.spec-table td') && /overflow-wrap\s*:\s*anywhere\s*;/.test(r.body)
            );
            expect(hasOverflowAnywhereOnSpecTd).toBe(true);

            // 2. table-layout: fixed is scoped to class-properties & context-term-mappings, NOT global .spec-table
            const hasFixedLayoutFor = (selector) => cssRules.some(
                (r) => r.selectors.includes(selector) && /table-layout\s*:\s*fixed\s*;/.test(r.body)
            );
            expect(hasFixedLayoutFor('.spec-table[data-table-id="class-properties"]')).toBe(true);
            expect(hasFixedLayoutFor('.spec-table[data-table-id="context-term-mappings"]')).toBe(true);
            expect(hasFixedLayoutFor('.spec-table')).toBe(false);

            // 3. white-space: nowrap is NOT applied to class-properties or context-term-mappings cells,
            //    while td.col-symbol-cell retains white-space: nowrap
            const nowrapSelectors = cssRules
                .filter((r) => /white-space\s*:\s*nowrap\b/.test(r.body))
                .flatMap((r) => r.selectors);
            expect(nowrapSelectors.some((s) => s.includes('data-table-id="class-properties"'))).toBe(false);
            expect(nowrapSelectors.some((s) => s.includes('data-table-id="context-term-mappings"'))).toBe(false);
            expect(nowrapSelectors.some((s) => s.includes('td.col-symbol-cell'))).toBe(true);
        });

        it('formats artifact titles cleanly, orders Validation schemas General -> Specific, surfaces Deprecated badges, and avoids triple filenames in rendered hub HTML', () => {
            const fakeDistSpecDir = join(TEMP_DIR, 'step31-renderer-unit', 'dist', 'spec');

            // 1. Examples hub: non-trailing version token stripping (drill-dpp-v1-private.json)
            const exHtml = renderExamplesHubPage({
                exampleFiles: ['drill-dpp-v1-private.json', 'tyre-dpp-v1.json'],
                htmlPreviewSet: new Set(['tyre-dpp-v1.html']),
                epcisFiles: ['epcis-publishing-event.json'],
                currentHtmlPath: join(fakeDistSpecDir, 'examples', 'index.html'),
                distDir: fakeDistSpecDir
            });
            assertNoTemplateLeaks(exHtml);
            expect(exHtml).toContain('Drill DPP Private');
            expect(exHtml).not.toContain('Drill DPP V1 Private');
            const exTable = getTableById(exHtml, 'hub-examples');
            expect(exTable).not.toBeNull();
            expect(exTable).toContain('<colgroup>');

            // 2. Validation hub: SHACL Shapes + CamelCase + Iron & Steel + DoPC + LMV/LMT + ordering + Deprecated badge
            const valHtml = renderValidationHubPage({
                dppSchemas: ['dpp.schema.json'],
                sharedSchemas: ['organization.schema.json'],
                sectorSchemas: ['battery.schema.json', 'battery-lmv.schema.json', 'battery-lmt.schema.json', 'tyre.schema.json'],
                deprecatedSchemas: new Set(['sector/battery.schema.json']),
                coreShacl: [
                    'EPDIndicators-shapes.shacl.jsonld',
                    'EPDLifecycle-shapes.shacl.jsonld',
                    'EPDMetadata-shapes.shacl.jsonld',
                    'RelatedResource-shapes.shacl.jsonld',
                    'DoPC-shapes.shacl.jsonld'
                ],
                sectorShacl: [
                    'EUApparelSizeSystem-shapes.shacl.jsonld',
                    'IronSteel-shapes.shacl.jsonld'
                ],
                currentHtmlPath: join(fakeDistSpecDir, 'validation', KEYSTONE_VERSION, 'index.html'),
                distDir: fakeDistSpecDir,
                version: KEYSTONE_VERSION
            });
            assertNoTemplateLeaks(valHtml);
            expect(valHtml).not.toContain('Shapes SHACL');
            expect(valHtml).toContain('EPD Indicators SHACL Shapes');
            expect(valHtml).not.toContain('EPDIndicators Shapes SHACL');
            expect(valHtml).toContain('EPD Lifecycle SHACL Shapes');
            expect(valHtml).toContain('EPD Metadata SHACL Shapes');
            expect(valHtml).toContain('Related Resource SHACL Shapes');
            expect(valHtml).toContain('EU Apparel Size System SHACL Shapes');
            expect(valHtml).toContain('Iron &amp; Steel SHACL Shapes');
            expect(valHtml).toContain('DoPC SHACL Shapes');
            expect(valHtml).toContain('Battery LMV Schema');
            expect(valHtml).toContain('Battery LMT Schema');

            assertValidationSchemaOrder(valHtml);

            const batteryRow = findRowByHref(valHtml, './json-schema/sector/battery.schema.json');
            expect(batteryRow).not.toBeNull();
            expect(batteryRow).toContain('term-badge--deprecated');
            expect(batteryRow).toContain('Deprecated');

            const tyreRow = findRowByHref(valHtml, './json-schema/sector/tyre.schema.json');
            expect(tyreRow).not.toBeNull();
            expect(tyreRow).not.toContain('term-badge--deprecated');
            expect(tyreRow).not.toContain('Deprecated');

            const valTables = (valHtml.match(/<table\b[\s\S]*?<\/table>/g) || [])
                .filter((t) => /class="[^"]*\bspec-table\b/.test(t));
            expect(valTables.length).toBeGreaterThanOrEqual(5);
            for (const tbl of valTables) {
                expect(tbl).toContain('data-table-id="hub-artifacts"');
                expect(tbl).toContain('<colgroup>');
            }

            // 3. Context Descriptions hub: lowercase "to", Iron & Steel, Vocabulary Index link, no template leaks, no 3rd filename
            const ctxFiles = [
                { name: 'dpp-ec-to-keystone.context.jsonld' },
                { name: 'dpp-keystone-to-ec.context.jsonld' },
                { name: 'dpp-iron-steel.context.jsonld' }
            ];
            const ctxHtml = renderContextDirectoryIndexPage({
                files: ctxFiles,
                latestFilesSet: new Set(ctxFiles.map((f) => f.name)),
                currentHtmlPath: join(fakeDistSpecDir, 'contexts', KEYSTONE_VERSION, 'index.html'),
                distDir: fakeDistSpecDir,
                version: KEYSTONE_VERSION
            });
            assertNoTemplateLeaks(ctxHtml);
            expect(ctxHtml).toContain(`href="../../ontology/${KEYSTONE_VERSION}/index.html"`);
            expect(ctxHtml).toContain(`Global Vocabulary Index (${KEYSTONE_VERSION})`);
            expect(ctxHtml).toContain('DPP EC to Keystone Context');
            expect(ctxHtml).toContain('DPP Keystone to EC Context');
            expect(ctxHtml).toContain('DPP Iron &amp; Steel Context');
            assertContextFirstColHasNoCode(ctxHtml);
            expect(ctxHtml).toContain(`<code>contexts/${KEYSTONE_VERSION}/dpp-iron-steel.context.jsonld</code>`);
            expect(ctxHtml).toContain('<code>contexts/dpp-iron-steel.context.jsonld</code>');
            expect(ctxHtml).toContain(`spec/contexts/${KEYSTONE_VERSION}/...`);
            const ctxTable = getTableById(ctxHtml, 'hub-contexts');
            expect(ctxTable).toContain('<colgroup>');
        });

        it('renders styled Ontology Directory, Context Descriptions, Validation Rules, and Reference Examples hubs from synthetic fixtures', async () => {
            const hubRoot = join(TEMP_DIR, 'step31-hub-pages');
            const srcDir = join(hubRoot, 'src');
            const distSpecDir = join(hubRoot, 'dist', 'spec');

            const srcCoreOnt = join(srcDir, 'ontology', KEYSTONE_VERSION, 'core');
            const distCoreOnt = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'core');
            const srcSectorsOnt = join(srcDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const distSectorsOnt = join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'sectors');
            const srcCtxDir = join(srcDir, 'contexts', KEYSTONE_VERSION);
            const distCtxDir = join(distSpecDir, 'contexts', KEYSTONE_VERSION);
            const distLatestCtxDir = join(distSpecDir, 'contexts');
            const distSchemaRoot = join(distSpecDir, 'validation', KEYSTONE_VERSION, 'json-schema');
            const distSchemaSector = join(distSchemaRoot, 'sector');
            const distSchemaShared = join(distSchemaRoot, 'shared');
            const distShaclCore = join(distSpecDir, 'validation', KEYSTONE_VERSION, 'shacl', 'core');
            const distShaclSectors = join(distSpecDir, 'validation', KEYSTONE_VERSION, 'shacl', 'sectors');
            const distExamples = join(distSpecDir, 'examples');
            const distExamplesEpcis = join(distExamples, 'epcis');

            await Promise.all([
                fs.mkdir(srcCoreOnt, { recursive: true }),
                fs.mkdir(distCoreOnt, { recursive: true }),
                fs.mkdir(srcSectorsOnt, { recursive: true }),
                fs.mkdir(distSectorsOnt, { recursive: true }),
                fs.mkdir(srcCtxDir, { recursive: true }),
                fs.mkdir(distCtxDir, { recursive: true }),
                fs.mkdir(distSchemaSector, { recursive: true }),
                fs.mkdir(distSchemaShared, { recursive: true }),
                fs.mkdir(distShaclCore, { recursive: true }),
                fs.mkdir(distShaclSectors, { recursive: true }),
                fs.mkdir(distExamplesEpcis, { recursive: true })
            ]);

            const ontJson = JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    dcterms: 'http://purl.org/dc/terms/',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Product.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [
                    { '@language': 'en', '@value': 'DPP Core Product' },
                    { '@language': 'de', '@value': 'DPP-Kernprodukt' }
                ],
                'dcterms:description': [{ '@language': 'en', '@value': 'Core product model.' }],
                '@graph': [{
                    '@id': 'dppk:Product',
                    '@type': 'rdfs:Class',
                    'rdfs:label': [{ '@language': 'en', '@value': 'Product' }]
                }]
            });
            const sectorOntJson = JSON.stringify({
                '@context': {
                    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
                    owl: 'http://www.w3.org/2002/07/owl#',
                    dcterms: 'http://purl.org/dc/terms/',
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`
                },
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Tyre.jsonld`,
                '@type': 'owl:Ontology',
                'dcterms:title': [{ '@language': 'en', '@value': 'DPP Tyre Sector' }],
                'dcterms:description': [{ '@language': 'en', '@value': 'Tyre sector model.' }],
                '@graph': [{
                    '@id': 'dppk-tyre:Tyre',
                    '@type': 'rdfs:Class',
                    'rdfs:subClassOf': { '@id': 'dppk:Product' },
                    'rdfs:label': [{ '@language': 'en', '@value': 'Tyre' }]
                }]
            });
            const ctxJson = JSON.stringify({
                '@context': {
                    dppk: `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    Product: 'dppk:Product'
                }
            });

            await fs.writeFile(join(srcCoreOnt, 'Product.jsonld'), ontJson);
            await fs.writeFile(join(distCoreOnt, 'Product.jsonld'), ontJson);
            await fs.writeFile(join(srcSectorsOnt, 'Tyre.jsonld'), sectorOntJson);
            await fs.writeFile(join(distSectorsOnt, 'Tyre.jsonld'), sectorOntJson);
            await fs.writeFile(join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'dpp-ontology.jsonld'), '{}');
            await fs.writeFile(join(srcCtxDir, 'dpp-core.context.jsonld'), ctxJson);
            await fs.writeFile(join(distCtxDir, 'dpp-core.context.jsonld'), ctxJson);
            await fs.writeFile(join(distLatestCtxDir, 'dpp-core.context.jsonld'), ctxJson);
            await fs.writeFile(join(distSchemaRoot, 'dpp.schema.json'), '{}');
            await fs.writeFile(join(distSchemaSector, 'battery.schema.json'), JSON.stringify({ deprecated: true }));
            await fs.writeFile(join(distSchemaSector, 'tyre.schema.json'), '{}');
            await fs.writeFile(join(distSchemaShared, 'organization.schema.json'), '{}');
            await fs.writeFile(join(distShaclCore, 'Product-shapes.shacl.jsonld'), '{}');
            await fs.writeFile(join(distShaclSectors, 'Tyre-shapes.shacl.jsonld'), '{}');
            await fs.writeFile(join(distExamples, 'tyre-dpp-v1.json'), '{}');
            await fs.writeFile(join(distExamples, 'drill-dpp-v1-private.json'), '{}');
            await fs.writeFile(join(distExamplesEpcis, 'epcis-publishing-event.json'), '{}');

            await generateSpecDocs({ srcDir, distDir: distSpecDir });

            // 1. Core & Sector ontology directory indexes + cross-hub links + colgroup
            const coreIdxHtml = await fs.readFile(join(distCoreOnt, 'index.html'), 'utf-8');
            assertNoTemplateLeaks(coreIdxHtml);
            expect(coreIdxHtml).toContain('data-page-kind="ontology-directory-index"');
            expect(coreIdxHtml).toContain('href="../../../../branding/css/spec-docs.css"');
            expect(coreIdxHtml).toContain("loadHeader('dpp-header-container', '../../../..')");
            expect(coreIdxHtml).not.toContain('<style>');
            expect(coreIdxHtml).toContain('href="../index.html"');
            expect(coreIdxHtml).toContain('href="../sectors/index.html"');
            expect(coreIdxHtml).toContain('href="./Product/index.html"');
            expect(coreIdxHtml).toContain('href="./Product.jsonld"');
            expect(coreIdxHtml).toContain('DPP-Kernprodukt');
            expect(getTableById(coreIdxHtml, 'hub-modules')).toContain('<colgroup>');

            const sectorsIdxHtml = await fs.readFile(join(distSectorsOnt, 'index.html'), 'utf-8');
            assertNoTemplateLeaks(sectorsIdxHtml);
            expect(sectorsIdxHtml).toContain('data-page-kind="ontology-directory-index"');
            expect(sectorsIdxHtml).toContain('href="../index.html"');
            expect(sectorsIdxHtml).toContain('href="../core/index.html"');
            expect(sectorsIdxHtml).toContain('href="./Tyre/index.html"');
            expect(getTableById(sectorsIdxHtml, 'hub-modules')).toContain('<colgroup>');

            // 2. Context Descriptions index (v3) — renamed from "Context Explorer", unified links, fixed Vocabulary Index link, no triple filename
            const ctxIdxHtml = await fs.readFile(join(distCtxDir, 'index.html'), 'utf-8');
            assertNoTemplateLeaks(ctxIdxHtml);
            expect(ctxIdxHtml).toContain('data-page-kind="context-directory-index"');
            expect(ctxIdxHtml).toContain('Context Descriptions');
            expect(ctxIdxHtml).not.toContain('Context Explorer');
            expect(ctxIdxHtml).toContain('href="../../../branding/css/spec-docs.css"');
            expect(ctxIdxHtml).toContain(`href="../../ontology/${KEYSTONE_VERSION}/index.html"`);
            expect(ctxIdxHtml).toContain(`Global Vocabulary Index (${KEYSTONE_VERSION})`);
            expect(ctxIdxHtml).toContain('href="./dpp-core.context/index.html"');
            expect(ctxIdxHtml).toContain('href="./dpp-core.context.jsonld"');
            expect(ctxIdxHtml).toContain('href="../dpp-core.context.jsonld"');
            assertContextFirstColHasNoCode(ctxIdxHtml);
            expect(getTableById(ctxIdxHtml, 'hub-contexts')).toContain('<colgroup>');

            // 3. Latest Contexts index
            const latestCtxHtml = await fs.readFile(join(distLatestCtxDir, 'index.html'), 'utf-8');
            assertNoTemplateLeaks(latestCtxHtml);
            expect(latestCtxHtml).toContain('data-page-kind="latest-contexts-index"');
            expect(latestCtxHtml).not.toContain('Context Explorer');
            expect(latestCtxHtml).toContain('href="../../branding/css/spec-docs.css"');
            expect(latestCtxHtml).toContain('href="./dpp-core.context.jsonld"');
            expect(latestCtxHtml).toContain(`href="./${KEYSTONE_VERSION}/dpp-core.context/index.html"`);
            expect(getTableById(latestCtxHtml, 'hub-latest-contexts')).toContain('<colgroup>');

            // 4. Validation Rules hub: General -> Specific ordering, Deprecated badge, colgroup + data-table-id
            const valHubHtml = await fs.readFile(join(distSpecDir, 'validation', KEYSTONE_VERSION, 'index.html'), 'utf-8');
            assertNoTemplateLeaks(valHubHtml);
            expect(valHubHtml).toContain('data-page-kind="validation-hub"');
            expect(valHubHtml).toContain('href="../../../branding/css/spec-docs.css"');
            expect(valHubHtml).toContain("loadHeader('dpp-header-container', '../../..')");
            expect(valHubHtml).not.toContain('<style>');
            expect(valHubHtml).toContain('href="./json-schema/dpp.schema.json"');
            expect(valHubHtml).toContain('href="./json-schema/sector/tyre.schema.json"');
            expect(valHubHtml).toContain('href="./json-schema/sector/battery.schema.json"');
            expect(valHubHtml).toContain('href="./json-schema/shared/organization.schema.json"');
            expect(valHubHtml).toContain('href="./shacl/core/Product-shapes.shacl.jsonld"');
            expect(valHubHtml).toContain('href="./shacl/sectors/Tyre-shapes.shacl.jsonld"');
            expect(valHubHtml).not.toContain('Shapes SHACL');
            assertValidationSchemaOrder(valHubHtml);

            const synBatteryRow = findRowByHref(valHubHtml, './json-schema/sector/battery.schema.json');
            expect(synBatteryRow).not.toBeNull();
            expect(synBatteryRow).toContain('term-badge--deprecated');
            expect(synBatteryRow).toContain('Deprecated');
            const synTyreRow = findRowByHref(valHubHtml, './json-schema/sector/tyre.schema.json');
            expect(synTyreRow).not.toBeNull();
            expect(synTyreRow).not.toContain('term-badge--deprecated');
            expect(synTyreRow).not.toContain('Deprecated');

            const synValTables = (valHubHtml.match(/<table\b[\s\S]*?<\/table>/g) || [])
                .filter((t) => /class="[^"]*\bspec-table\b/.test(t));
            expect(synValTables.length).toBeGreaterThanOrEqual(5);
            for (const tbl of synValTables) {
                expect(tbl).toContain('data-table-id="hub-artifacts"');
                expect(tbl).toContain('<colgroup>');
            }

            // 5. Reference Examples hub
            const exHubHtml = await fs.readFile(join(distExamples, 'index.html'), 'utf-8');
            assertNoTemplateLeaks(exHubHtml);
            expect(exHubHtml).toContain('data-page-kind="examples-hub"');
            expect(exHubHtml).toContain('href="../../branding/css/spec-docs.css"');
            expect(exHubHtml).toContain("loadHeader('dpp-header-container', '../..')");
            expect(exHubHtml).not.toContain('<style>');
            expect(exHubHtml).toContain('href="./tyre-dpp-v1.json"');
            expect(exHubHtml).toContain('href="./drill-dpp-v1-private.json"');
            expect(exHubHtml).toContain('Drill DPP Private');
            expect(exHubHtml).not.toContain('Drill DPP V1 Private');
            expect(exHubHtml).toContain('href="./epcis/epcis-publishing-event.json"');
            const synExTable = getTableById(exHubHtml, 'hub-examples');
            expect(synExTable).not.toBeNull();
            expect(synExTable).toContain('<colgroup>');

            // 6. Global Vocabulary Index links master dpp-ontology.jsonld + core/ & sectors/ hubs
            const globalIdxHtml = await fs.readFile(join(distSpecDir, 'ontology', KEYSTONE_VERSION, 'index.html'), 'utf-8');
            expect(globalIdxHtml).toContain('href="./dpp-ontology.jsonld"');
            expect(globalIdxHtml).toContain('href="./core/index.html"');
            expect(globalIdxHtml).toContain('href="./sectors/index.html"');

            // 7. Module overview pages have 3-step breadcrumbs linking BOTH Vocabulary Index and Core/Sector Modules
            const productModHtml = await fs.readFile(join(distCoreOnt, 'Product', 'index.html'), 'utf-8');
            const productBreadcrumbs = productModHtml.match(/<nav class="term-breadcrumbs"[\s\S]*?<\/nav>/);
            expect(productBreadcrumbs).not.toBeNull();
            expect(productBreadcrumbs[0]).toContain('href="../../index.html"');
            expect(productBreadcrumbs[0]).toContain('Vocabulary Index');
            expect(productBreadcrumbs[0]).toContain('href="../index.html"');
            expect(productBreadcrumbs[0]).toContain('Core Ontology Modules');

            const tyreModHtml = await fs.readFile(join(distSectorsOnt, 'Tyre', 'index.html'), 'utf-8');
            const tyreBreadcrumbs = tyreModHtml.match(/<nav class="term-breadcrumbs"[\s\S]*?<\/nav>/);
            expect(tyreBreadcrumbs).not.toBeNull();
            expect(tyreBreadcrumbs[0]).toContain('href="../../index.html"');
            expect(tyreBreadcrumbs[0]).toContain('Vocabulary Index');
            expect(tyreBreadcrumbs[0]).toContain('href="../index.html"');
            expect(tyreBreadcrumbs[0]).toContain('Sector Ontology Modules');
        });

        it('emits all Step 3.1 hub pages in dist/spec/ with 100% file coverage and zero broken links', async () => {
            const specDir = join(PROJECT_ROOT, 'dist', 'spec');
            const coreHubPath = join(specDir, 'ontology', KEYSTONE_VERSION, 'core', 'index.html');
            const sectorsHubPath = join(specDir, 'ontology', KEYSTONE_VERSION, 'sectors', 'index.html');
            const ctxHubPath = join(specDir, 'contexts', KEYSTONE_VERSION, 'index.html');
            const latestCtxHubPath = join(specDir, 'contexts', 'index.html');
            const valHubPath = join(specDir, 'validation', KEYSTONE_VERSION, 'index.html');
            const exHubPath = join(specDir, 'examples', 'index.html');
            const hubPaths = [
                coreHubPath,
                sectorsHubPath,
                ctxHubPath,
                latestCtxHubPath,
                valHubPath,
                exHubPath
            ];

            const rootI18n = JSON.parse(await fs.readFile(join(PROJECT_ROOT, 'index.i18n.json'), 'utf-8'));
            const validRootKeys = new Set(Object.keys(rootI18n));
            const hrefRegex = /href="([^"]+)"/g;
            const i18nKeyRegex = /data-i18n-key=["']([^"']+)["']/g;
            const brokenLinks = [];
            const invalidI18nKeys = [];

            for (const hubPath of hubPaths) {
                await expect(fs.access(hubPath)).resolves.not.toThrow();
                const html = await fs.readFile(hubPath, 'utf-8');
                expect(html).toContain('spec-docs.css');
                expect(html).toContain('loadHeader(');
                expect(html).not.toContain('<style>');
                expect(html).not.toContain('[object Object]');
                assertNoTemplateLeaks(html);

                let i18nMatch;
                while ((i18nMatch = i18nKeyRegex.exec(html)) !== null) {
                    if (!validRootKeys.has(i18nMatch[1])) {
                        invalidI18nKeys.push(`${hubPath}: ${i18nMatch[1]}`);
                    }
                }

                let hrefMatch;
                while ((hrefMatch = hrefRegex.exec(html)) !== null) {
                    const href = hrefMatch[1];
                    if (
                        href.startsWith('http://')
                        || href.startsWith('https://')
                        || href.startsWith('#')
                        || href.startsWith('mailto:')
                        || href.startsWith('javascript:')
                    ) {
                        continue;
                    }
                    const cleanHref = href.split('#')[0].split('?')[0];
                    if (!cleanHref) continue;
                    const resolvedTarget = resolve(dirname(hubPath), cleanHref);
                    try {
                        await fs.access(resolvedTarget);
                    } catch {
                        brokenLinks.push(`${hubPath} -> ${href}`);
                    }
                }
            }

            const [coreHtml, sectorsHtml, ctxHtml, latestCtxHtml, valHtml, exHtml, globalIdxHtml] = await Promise.all([
                fs.readFile(coreHubPath, 'utf-8'),
                fs.readFile(sectorsHubPath, 'utf-8'),
                fs.readFile(ctxHubPath, 'utf-8'),
                fs.readFile(latestCtxHubPath, 'utf-8'),
                fs.readFile(valHubPath, 'utf-8'),
                fs.readFile(exHubPath, 'utf-8'),
                fs.readFile(join(specDir, 'ontology', KEYSTONE_VERSION, 'index.html'), 'utf-8')
            ]);

            // 1. Validation hub: General -> Specific ordering, Deprecated badge, formatArtifactTitle, colgroup & data-table-id
            assertValidationSchemaOrder(valHtml);
            expect(valHtml).not.toContain('Shapes SHACL');
            expect(valHtml).toContain('EPD Indicators SHACL Shapes');
            expect(valHtml).toContain('EPD Lifecycle SHACL Shapes');
            expect(valHtml).toContain('EPD Metadata SHACL Shapes');
            expect(valHtml).toContain('Related Resource SHACL Shapes');
            expect(valHtml).toContain('EU Apparel Size System SHACL Shapes');
            expect(valHtml).toContain('Iron &amp; Steel SHACL Shapes');
            expect(valHtml).toContain('DoPC SHACL Shapes');
            expect(valHtml).toContain('Battery LMV Schema');

            const batteryRow = findRowByHref(valHtml, './json-schema/sector/battery.schema.json');
            expect(batteryRow).not.toBeNull();
            expect(batteryRow).toContain('term-badge--deprecated');
            expect(batteryRow).toContain('Deprecated');
            const tyreRow = findRowByHref(valHtml, './json-schema/sector/tyre.schema.json');
            expect(tyreRow).not.toBeNull();
            expect(tyreRow).not.toContain('term-badge--deprecated');
            expect(tyreRow).not.toContain('Deprecated');

            const valTables = (valHtml.match(/<table\b[\s\S]*?<\/table>/g) || [])
                .filter((t) => /class="[^"]*\bspec-table\b/.test(t));
            expect(valTables.length).toBeGreaterThanOrEqual(5);
            for (const tbl of valTables) {
                expect(tbl).toContain('data-table-id="hub-artifacts"');
                expect(tbl).toContain('<colgroup>');
            }

            // 2. Examples hub: non-trailing version stripping + hub-examples colgroup
            expect(exHtml).toContain('Drill DPP Private');
            expect(exHtml).not.toContain('Drill DPP V1 Private');
            const exTable = getTableById(exHtml, 'hub-examples');
            expect(exTable).not.toBeNull();
            expect(exTable).toContain('<colgroup>');

            // 3. Context hubs: Vocabulary Index link, titles, no redundant 3rd filename, colgroups
            expect(ctxHtml).toContain(`href="../../ontology/${KEYSTONE_VERSION}/index.html"`);
            expect(ctxHtml).toContain(`Global Vocabulary Index (${KEYSTONE_VERSION})`);
            expect(ctxHtml).toContain('DPP EC to Keystone Context');
            expect(ctxHtml).toContain('DPP Keystone to EC Context');
            expect(ctxHtml).toContain('DPP Iron &amp; Steel Context');
            assertContextFirstColHasNoCode(ctxHtml);
            expect(ctxHtml).toContain(`<code>contexts/${KEYSTONE_VERSION}/dpp-core.context.jsonld</code>`);
            expect(ctxHtml).toContain('<code>contexts/dpp-core.context.jsonld</code>');
            expect(ctxHtml).toContain(`spec/contexts/${KEYSTONE_VERSION}/...`);
            expect(getTableById(ctxHtml, 'hub-contexts')).toContain('<colgroup>');
            expect(getTableById(latestCtxHtml, 'hub-latest-contexts')).toContain('<colgroup>');

            // 4. Cross-hub navigation & 3-step module breadcrumbs
            expect(globalIdxHtml).toContain('href="./core/index.html"');
            expect(globalIdxHtml).toContain('href="./sectors/index.html"');
            expect(coreHtml).toContain('href="../sectors/index.html"');
            expect(sectorsHtml).toContain('href="../core/index.html"');
            expect(getTableById(coreHtml, 'hub-modules')).toContain('<colgroup>');
            expect(getTableById(sectorsHtml, 'hub-modules')).toContain('<colgroup>');

            const [productModHtml, tyreModHtml] = await Promise.all([
                fs.readFile(join(specDir, 'ontology', KEYSTONE_VERSION, 'core', 'Product', 'index.html'), 'utf-8'),
                fs.readFile(join(specDir, 'ontology', KEYSTONE_VERSION, 'sectors', 'Tyre', 'index.html'), 'utf-8')
            ]);
            const productBreadcrumbs = productModHtml.match(/<nav class="term-breadcrumbs"[\s\S]*?<\/nav>/);
            expect(productBreadcrumbs).not.toBeNull();
            expect(productBreadcrumbs[0]).toContain('href="../../index.html"');
            expect(productBreadcrumbs[0]).toContain('Vocabulary Index');
            expect(productBreadcrumbs[0]).toContain('href="../index.html"');
            expect(productBreadcrumbs[0]).toContain('Core Ontology Modules');

            const tyreBreadcrumbs = tyreModHtml.match(/<nav class="term-breadcrumbs"[\s\S]*?<\/nav>/);
            expect(tyreBreadcrumbs).not.toBeNull();
            expect(tyreBreadcrumbs[0]).toContain('href="../../index.html"');
            expect(tyreBreadcrumbs[0]).toContain('Vocabulary Index');
            expect(tyreBreadcrumbs[0]).toContain('href="../index.html"');
            expect(tyreBreadcrumbs[0]).toContain('Sector Ontology Modules');

            // 5. True 100% on-disk file coverage across every Step 3.1 hub
            const listMatchingFiles = async (dir, predicate) => {
                const entries = await fs.readdir(dir, { withFileTypes: true });
                return entries
                    .filter((e) => e.isFile() && !e.name.startsWith('.') && predicate(e.name))
                    .map((e) => e.name)
                    .sort((a, b) => a.localeCompare(b));
            };

            const [
                coreOntFiles,
                sectorOntFiles,
                versionedCtxFiles,
                latestCtxFiles,
                rootSchemaFiles,
                sharedSchemaFiles,
                sectorSchemaFiles,
                coreShaclFiles,
                sectorShaclFiles,
                exampleJsonFiles,
                epcisJsonFiles
            ] = await Promise.all([
                listMatchingFiles(join(specDir, 'ontology', KEYSTONE_VERSION, 'core'), (n) => n.endsWith('.jsonld')),
                listMatchingFiles(join(specDir, 'ontology', KEYSTONE_VERSION, 'sectors'), (n) => n.endsWith('.jsonld')),
                listMatchingFiles(join(specDir, 'contexts', KEYSTONE_VERSION), (n) => n.endsWith('.jsonld')),
                listMatchingFiles(join(specDir, 'contexts'), (n) => n.endsWith('.jsonld')),
                listMatchingFiles(join(specDir, 'validation', KEYSTONE_VERSION, 'json-schema'), (n) => n.endsWith('.json')),
                listMatchingFiles(join(specDir, 'validation', KEYSTONE_VERSION, 'json-schema', 'shared'), (n) => n.endsWith('.json')),
                listMatchingFiles(join(specDir, 'validation', KEYSTONE_VERSION, 'json-schema', 'sector'), (n) => n.endsWith('.json')),
                listMatchingFiles(join(specDir, 'validation', KEYSTONE_VERSION, 'shacl', 'core'), (n) => n.endsWith('.jsonld')),
                listMatchingFiles(join(specDir, 'validation', KEYSTONE_VERSION, 'shacl', 'sectors'), (n) => n.endsWith('.jsonld')),
                listMatchingFiles(join(specDir, 'examples'), (n) => n.endsWith('.json') || n.endsWith('.jsonld')),
                listMatchingFiles(join(specDir, 'examples', 'epcis'), (n) => n.endsWith('.json') || n.endsWith('.jsonld'))
            ]);

            expect(coreOntFiles.length).toBeGreaterThan(0);
            expect(sectorOntFiles.length).toBeGreaterThan(0);
            expect(versionedCtxFiles.length).toBeGreaterThan(0);
            expect(latestCtxFiles.length).toBeGreaterThan(0);
            expect(rootSchemaFiles.length).toBeGreaterThan(0);
            expect(sharedSchemaFiles.length).toBeGreaterThan(0);
            expect(sectorSchemaFiles.length).toBeGreaterThan(0);
            expect(coreShaclFiles.length).toBeGreaterThan(0);
            expect(sectorShaclFiles.length).toBeGreaterThan(0);
            expect(exampleJsonFiles.length).toBeGreaterThan(0);
            expect(epcisJsonFiles.length).toBeGreaterThan(0);

            const missingHubLinks = [];
            for (const f of coreOntFiles) {
                const stem = f.replace(/\.jsonld$/, '');
                if (!coreHtml.includes(`href="./${f}"`)) missingHubLinks.push(`ontology/core: ./${f}`);
                if (!coreHtml.includes(`href="./${stem}/index.html"`)) missingHubLinks.push(`ontology/core: ./${stem}/index.html`);
            }
            for (const f of sectorOntFiles) {
                const stem = f.replace(/\.jsonld$/, '');
                if (!sectorsHtml.includes(`href="./${f}"`)) missingHubLinks.push(`ontology/sectors: ./${f}`);
                if (!sectorsHtml.includes(`href="./${stem}/index.html"`)) missingHubLinks.push(`ontology/sectors: ./${stem}/index.html`);
            }
            for (const f of versionedCtxFiles) {
                const stem = f.replace(/\.jsonld$/, '');
                if (!ctxHtml.includes(`href="./${f}"`)) missingHubLinks.push(`contexts/${KEYSTONE_VERSION}: ./${f}`);
                if (!ctxHtml.includes(`href="./${stem}/index.html"`)) missingHubLinks.push(`contexts/${KEYSTONE_VERSION}: ./${stem}/index.html`);
            }
            for (const f of latestCtxFiles) {
                if (!latestCtxHtml.includes(`href="./${f}"`)) missingHubLinks.push(`contexts/latest: ./${f}`);
            }
            for (const f of rootSchemaFiles) {
                if (!valHtml.includes(`href="./json-schema/${f}"`)) missingHubLinks.push(`validation: ./json-schema/${f}`);
            }
            for (const f of sharedSchemaFiles) {
                if (!valHtml.includes(`href="./json-schema/shared/${f}"`)) missingHubLinks.push(`validation: ./json-schema/shared/${f}`);
            }
            for (const f of sectorSchemaFiles) {
                if (!valHtml.includes(`href="./json-schema/sector/${f}"`)) missingHubLinks.push(`validation: ./json-schema/sector/${f}`);
            }
            for (const f of coreShaclFiles) {
                if (!valHtml.includes(`href="./shacl/core/${f}"`)) missingHubLinks.push(`validation: ./shacl/core/${f}`);
            }
            for (const f of sectorShaclFiles) {
                if (!valHtml.includes(`href="./shacl/sectors/${f}"`)) missingHubLinks.push(`validation: ./shacl/sectors/${f}`);
            }
            for (const f of exampleJsonFiles) {
                if (!exHtml.includes(`href="./${f}"`)) missingHubLinks.push(`examples: ./${f}`);
            }
            for (const f of epcisJsonFiles) {
                if (!exHtml.includes(`href="./epcis/${f}"`)) missingHubLinks.push(`examples: ./epcis/${f}`);
            }

            expect(missingHubLinks).toEqual([]);
            expect(invalidI18nKeys).toEqual([]);
            expect(brokenLinks).toEqual([]);
        });
    });
});
