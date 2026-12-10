import {
    generateSpecDocs,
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
    buildTermRegistry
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
import { join } from 'path';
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

            // Check that the directory index now links to the module index
            const ontologyHtml = await fs.readFile(ontologyDocPath, 'utf-8');
            expect(ontologyHtml).toContain(`<h2 style="margin: 0; color: var(--text-light);">ontology/${KEYSTONE_VERSION}/core</h2>`);
            expect(ontologyHtml).toContain('<li><a href="./mock-core/index.html"><span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Mock Core Ontology&quot;}]">Mock Core Ontology</span></a></li>');

            // Check if the context doc was created (this part of the generator hasn't changed)
            const contextDocPath = join(TEMP_DIST_DIR, 'contexts', KEYSTONE_VERSION, 'index.html');
            await expect(fs.access(contextDocPath)).resolves.not.toThrow();
            
            // Check if global index was created and contains the correct link
            const globalIndexDocPath = join(TEMP_DIST_DIR, 'ontology', KEYSTONE_VERSION, 'index.html');
            await expect(fs.access(globalIndexDocPath)).resolves.not.toThrow();
            const globalIndexHtml = await fs.readFile(globalIndexDocPath, 'utf-8');
            expect(globalIndexHtml).toContain('<h3><span data-i18n-key="classes-and-concepts">All Classes &amp; Concepts</span></h3>');
            expect(globalIndexHtml).toContain('<a href="./core/mock-core/MockProduct.html">dppk:MockProduct</a>');
        });

        it('should generate an individual HTML file for each class', async () => {
            // This test defines the new desired behavior.
            await generateSpecDocs({
                srcDir: FIXTURES_DIR,
                distDir: TEMP_DIST_DIR
            });

            const moduleDirPath = join(TEMP_DIST_DIR, 'ontology', KEYSTONE_VERSION, 'core', 'mock-core');
            
            // Check that the module's own index was created
            const moduleIndex = join(moduleDirPath, 'index.html');
            await expect(fs.access(moduleIndex)).resolves.not.toThrow();
            const moduleIndexHtml = await fs.readFile(moduleIndex, 'utf-8');
            expect(moduleIndexHtml).toContain('<h3><span data-i18n-key="classes-and-concepts">Classes &amp; Concepts</span></h3>');
            expect(moduleIndexHtml).toContain('<li><a href="MockProduct.html"><span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Mock Product&quot;}]">Mock Product</span></a></li>');
            
            // Check that the title and description are correctly displayed
            expect(moduleIndexHtml).toContain('<h2 style="margin: 0; color: var(--text-light);"><span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;Mock Core Ontology&quot;}]">Mock Core Ontology</span></h2>');
            expect(moduleIndexHtml).toContain('<p><span class="i18n-text" data-i18n="[{&quot;@language&quot;:&quot;en&quot;,&quot;@value&quot;:&quot;A mock ontology for testing purposes.&quot;}]">A mock ontology for testing purposes.</span></p>');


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
                expect(tyre.directProperties).toEqual(['dppk-tyre:tyreWidth', 'dppk:sharedDate']);
                expect(tyre.inheritedProperties).toEqual([
                    { fromClass: 'dppk:Product', properties: ['dppk:brand', 'dppk:legacyCode'] }
                ]);

                expect(registry.byCurie.get('dppk:brand').subProperties).toEqual(['dppk-tyre:tyreWidth']);
                expect(registry.byCurie.get('dppk-unit:Millimeter').usedAsUnitBy).toEqual(['dppk-tyre:tyreWidth']);
                expect(registry.byCurie.get('dppk:Public').usedAsVisibilityBy).toEqual(['dppk-tyre:tyreWidth', 'dppk:brand']);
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
                        typeCoercion: 'xsd:integer',
                        container: '@set'
                    }
                ]);
            });

            it('enforces emittedTermIds gating, non-HTTP URN rendering, and zero [object Object]', () => {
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

                // Pending internal term (in registry, not yet emitted)
                const pendingHtml = renderTermLink('dppk-tyre:Tyre', opts);
                expect(pendingHtml).toContain('class="pending-term-link"');
                expect(pendingHtml).not.toContain('<a ');

                // Undefined internal Keystone CURIE (NOT in registry): renders as <code>, never a dead link or pending span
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
});
