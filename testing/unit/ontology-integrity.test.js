import fs from 'fs';
import os from 'os';
import path from 'path';
import {
    auditContextMappings,
    auditDocumentUriResolvability,
    auditTermCollisions,
    auditUnimportedOntologyFiles,
    IntegrityReporter,
    ontologyGraph,
    processContextBlock,
    registerOntologyTerm,
    resetIntegrityState,
    resolveLocalSpecFile
} from '../../scripts/validate-ontology-integrity.mjs';
import { KEYSTONE_VERSION } from '../../src/lib/keystone-version.js';

describe('ontology integrity: context mapping to JSON-LD keywords', () => {
    beforeEach(() => {
        resetIntegrityState();
    });

    it('does not fail when a context term maps to a JSON-LD keyword', () => {
        processContextBlock({
            type: '@type',
            id: '@id'
        }, 'src/contexts/v3/dpp-core.context.jsonld');

        const reporter = new IntegrityReporter();
        auditContextMappings(reporter);

        expect(reporter.hasErrors).toBe(false);
        expect(reporter.violations['Context Mapping Integrity']).toBeUndefined();
    });

    it('still fails other unmapped terms in the same context as keyword aliases', () => {
        processContextBlock({
            type: '@type',
            id: '@id',
            ghostTerm: 'dppk:ghostTerm'
        }, 'src/contexts/v3/dpp-core.context.jsonld');

        const reporter = new IntegrityReporter();
        auditContextMappings(reporter);

        expect(reporter.hasErrors).toBe(true);
        const failures = reporter.violations['Context Mapping Integrity'];
        expect(failures).toHaveLength(1);
        expect(failures[0].message).toContain("Context maps term 'ghostTerm'");
        expect(failures[0].message).not.toContain("'type'");
        expect(failures[0].message).not.toContain("'id'");
    });

    it('still fails when a context term maps to an IRI that is not in the ontology', () => {
        processContextBlock({
            ghostTerm: 'dppk:ghostTerm'
        }, 'src/contexts/v3/dpp-core.context.jsonld');

        const reporter = new IntegrityReporter();
        auditContextMappings(reporter);

        expect(reporter.hasErrors).toBe(true);
        const failures = reporter.violations['Context Mapping Integrity'];
        expect(failures).toHaveLength(1);
        expect(failures[0].message).toContain("Context maps term 'ghostTerm'");
        expect(failures[0].message).toContain('NOT defined anywhere in the Ontology');
    });

    it('passes when a context term maps to an IRI that is defined in the ontology', () => {
        ontologyGraph.set('dppk:DigitalProductPassport', {
            '@id': 'dppk:DigitalProductPassport',
            _definedIn: 'src/ontology/v3/core/Header.jsonld'
        });

        processContextBlock({
            DigitalProductPassport: 'dppk:DigitalProductPassport'
        }, 'src/contexts/v3/dpp-core.context.jsonld');

        const reporter = new IntegrityReporter();
        auditContextMappings(reporter);

        expect(reporter.hasErrors).toBe(false);
        expect(reporter.violations['Context Mapping Integrity']).toBeUndefined();
    });

    it('passes when a bridge context maps terms to declared external vocabulary prefixes or @nest', () => {
        processContextBlock({
            bat: 'https://repository.product-passport.ec.europa.eu/product/batteries/vocabs/battery-vocabulary#',
            dpp: 'https://repository.product-passport.ec.europa.eu/core/vocabs/core-vocabulary#',
            performance: '@nest',
            batteryWeight: 'bat:batteryWeight',
            manufacturerIdentification: {
                '@id': 'bat:manufacturerIdentification',
                '@context': {
                    manufacturerName: 'bat:manufacturerName'
                }
            }
        }, 'src/contexts/v3/dpp-keystone-to-ec.context.jsonld');

        const reporter = new IntegrityReporter();
        auditContextMappings(reporter);

        expect(reporter.hasErrors).toBe(false);
        expect(reporter.violations['Context Mapping Integrity']).toBeUndefined();
    });

    it('still fails when a context maps a term to an undeclared prefix or nonexistent dppk IRI', () => {
        processContextBlock({
            bat: 'https://repository.product-passport.ec.europa.eu/product/batteries/vocabs/battery-vocabulary#',
            validExternal: 'bat:batteryWeight',
            undeclaredExternal: 'undeclaredPrefix:someTerm',
            badKeystoneTerm: 'dppk:nonExistentBridgeTerm'
        }, 'src/contexts/v3/dpp-ec-to-keystone.context.jsonld');

        const reporter = new IntegrityReporter();
        auditContextMappings(reporter);

        expect(reporter.hasErrors).toBe(true);
        const failures = reporter.violations['Context Mapping Integrity'];
        expect(failures).toHaveLength(2);
        expect(failures.map(f => f.message).join('\n')).toContain("'undeclaredExternal'");
        expect(failures.map(f => f.message).join('\n')).toContain("'badKeystoneTerm'");
    });

    it('passes when context terms map to single-segment and nested dppk-* sub-namespace IRIs defined in the ontology', () => {
        ontologyGraph.set('dppk-tyre:TyreProduct', {
            '@id': 'dppk-tyre:TyreProduct',
            _definedIn: `src/ontology/${KEYSTONE_VERSION}/sectors/Tyre.jsonld`
        });
        ontologyGraph.set('dppk-cement-dopc:CementDoPC', {
            '@id': 'dppk-cement-dopc:CementDoPC',
            _definedIn: `src/ontology/${KEYSTONE_VERSION}/sectors/cement/DoPC.jsonld`
        });

        processContextBlock({
            'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`,
            'dppk-cement-dopc': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/cement/dopc#`,
            TyreProduct: 'dppk-tyre:TyreProduct',
            CementDoPC: 'dppk-cement-dopc:CementDoPC'
        }, `src/contexts/${KEYSTONE_VERSION}/dpp-tyre.context.jsonld`);

        const reporter = new IntegrityReporter();
        auditContextMappings(reporter);

        expect(reporter.hasErrors).toBe(false);
        expect(reporter.violations['Context Mapping Integrity']).toBeUndefined();
    });

    it('fails with hyphen-normalized compact IRIs when single-segment or nested dppk-* terms are missing from the ontology', () => {
        processContextBlock({
            'dppk-tyre': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`,
            'dppk-cement-dopc': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/cement/dopc#`,
            missingTyreTerm: 'dppk-tyre:missingTerm',
            missingNestedTerm: 'dppk-cement-dopc:missingTerm'
        }, `src/contexts/${KEYSTONE_VERSION}/dpp-tyre.context.jsonld`);

        const reporter = new IntegrityReporter();
        auditContextMappings(reporter);

        expect(reporter.hasErrors).toBe(true);
        const failures = reporter.violations['Context Mapping Integrity'];
        expect(failures).toHaveLength(2);
        expect(failures[0].message).toContain("'dppk-tyre:missingTerm'");
        expect(failures[1].message).toContain("'dppk-cement-dopc:missingTerm'");
    });
});

describe('ontology integrity: collision detection', () => {
    beforeEach(() => {
        resetIntegrityState();
    });

    it('fails when two non-deprecated terms share the exact same IRI across files', () => {
        registerOntologyTerm({ '@id': 'dppk:carbonFootprintClass' }, 'src/ontology/v3/sectors/Battery.jsonld');
        registerOntologyTerm({ '@id': 'dppk:carbonFootprintClass' }, 'src/ontology/v3/sectors/Textile.jsonld');

        const reporter = new IntegrityReporter();
        auditTermCollisions(reporter);

        expect(reporter.hasErrors).toBe(true);
        const failures = reporter.violations['Ontology Collision Integrity'];
        expect(failures).toHaveLength(1);
        expect(failures[0].message).toContain("Term 'dppk:carbonFootprintClass' is defined multiple times");
    });

    it('passes when terms share the same local name but have different namespaces', () => {
        registerOntologyTerm({ '@id': 'dppk:compressiveStrength' }, 'src/ontology/v3/core/Product.jsonld');
        registerOntologyTerm({ '@id': 'dppk-cement:compressiveStrength' }, 'src/ontology/v3/sectors/Cement.jsonld');

        const reporter = new IntegrityReporter();
        auditTermCollisions(reporter);

        expect(reporter.hasErrors).toBe(false);
        expect(reporter.violations['Ontology Collision Integrity']).toBeUndefined();
    });

    it('ignores collisions when duplicate terms are marked owl:deprecated', () => {
        registerOntologyTerm({ '@id': 'dppk:carbonFootprintClass', 'owl:deprecated': true }, 'src/ontology/v3/sectors/Battery.jsonld');
        registerOntologyTerm({ '@id': 'dppk:carbonFootprintClass', 'owl:deprecated': true }, 'src/ontology/v3/sectors/Textile.jsonld');

        const reporter = new IntegrityReporter();
        auditTermCollisions(reporter);

        expect(reporter.hasErrors).toBe(false);
        expect(reporter.violations['Ontology Collision Integrity']).toBeUndefined();
    });

    it('ignores collisions when one duplicate term is active and one is marked owl:deprecated', () => {
        registerOntologyTerm({ '@id': 'dppk:legacyTerm', 'owl:deprecated': true }, 'src/ontology/v3/core/Legacy.jsonld');
        registerOntologyTerm({ '@id': 'dppk:legacyTerm' }, 'src/ontology/v3/core/Current.jsonld');

        const reporter = new IntegrityReporter();
        auditTermCollisions(reporter);

        expect(reporter.hasErrors).toBe(false);
        expect(reporter.violations['Ontology Collision Integrity']).toBeUndefined();
    });

    it('detects collisions between compact and expanded nested dppk-* sub-namespace IRIs', () => {
        registerOntologyTerm(
            { '@id': 'dppk-cement-dopc:CementDoPC' },
            `src/ontology/${KEYSTONE_VERSION}/sectors/cement/DoPC.jsonld`
        );
        registerOntologyTerm(
            { '@id': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/cement/dopc#CementDoPC` },
            `src/ontology/${KEYSTONE_VERSION}/sectors/cement/Duplicate.jsonld`
        );

        const reporter = new IntegrityReporter();
        auditTermCollisions(reporter);

        expect(reporter.hasErrors).toBe(true);
        const failures = reporter.violations['Ontology Collision Integrity'];
        expect(failures).toHaveLength(1);
        expect(failures[0].message).toContain("Term 'dppk-cement-dopc:CementDoPC' is defined multiple times");
    });
});

describe('ontology integrity: document URI resolvability', () => {
    let tempRoot;
    let specRoot;
    let ontologyRoot;
    let headerPath;
    let samplePath;

    beforeEach(() => {
        tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'keystone-uri-test-'));
        specRoot = path.join(tempRoot, 'dist', 'spec');
        ontologyRoot = path.join(specRoot, 'ontology');
        headerPath = path.join(ontologyRoot, KEYSTONE_VERSION, 'core', 'Header.jsonld');
        samplePath = path.join(ontologyRoot, KEYSTONE_VERSION, 'sectors', 'Sample.jsonld');
        fs.mkdirSync(path.dirname(headerPath), { recursive: true });
        fs.mkdirSync(path.dirname(samplePath), { recursive: true });
        // Simulate generated HTML spec-docs directory matching the extensionless ontology name
        fs.mkdirSync(path.join(ontologyRoot, KEYSTONE_VERSION, 'sectors', 'Sample'), { recursive: true });
        fs.writeFileSync(headerPath, '{}');
        fs.writeFileSync(samplePath, '{}');
    });

    afterEach(() => {
        fs.rmSync(tempRoot, { recursive: true, force: true });
    });

    it('rewrites canonical and preview spec document URLs while ignoring term IRIs and traversal', () => {
        expect(resolveLocalSpecFile(`https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Sample.jsonld`, specRoot))
            .toBe(samplePath);
        expect(resolveLocalSpecFile(`https://dpp-keystone.org/preview/feat/tyre/spec/ontology/${KEYSTONE_VERSION}/sectors/Sample.jsonld#frag`, specRoot))
            .toBe(samplePath);
        expect(resolveLocalSpecFile(`https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#Product`, specRoot))
            .toBeNull();
        expect(resolveLocalSpecFile(`https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/../../etc/passwd`, specRoot))
            .toBeNull();
    });

    it('passes for canonical and preview root @id and owl:imports that resolve to built .jsonld files', () => {
        const files = new Map([
            [samplePath, JSON.stringify({
                '@id': `https://dpp-keystone.org/preview/feat/tyre/spec/ontology/${KEYSTONE_VERSION}/sectors/Sample.jsonld`,
                '@type': 'owl:Ontology',
                'owl:imports': [
                    { '@id': `https://dpp-keystone.org/preview/feat/tyre/spec/ontology/${KEYSTONE_VERSION}/core/Header.jsonld` },
                    { '@id': 'http://www.w3.org/ns/prov-o#' }
                ],
                '@graph': [
                    {
                        '@id': `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#SampleClass`,
                        'rdfs:isDefinedBy': { '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Sample.jsonld` }
                    }
                ]
            })]
        ]);

        const reporter = new IntegrityReporter();
        auditDocumentUriResolvability(reporter, { files, specRoot, ontologyRoot });

        expect(reporter.hasErrors).toBe(false);
        expect(reporter.violations['URI Resolvability']).toBeUndefined();
    });

    it('fails for root @id missing .jsonld even when a matching HTML doc directory exists', () => {
        const files = new Map([
            [samplePath, JSON.stringify({
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Sample`,
                '@type': 'owl:Ontology',
                '@graph': []
            })]
        ]);

        const reporter = new IntegrityReporter();
        auditDocumentUriResolvability(reporter, { files, specRoot, ontologyRoot });

        expect(reporter.hasErrors).toBe(true);
        const failures = reporter.violations['URI Resolvability'];
        expect(failures).toHaveLength(1);
        expect(failures[0].message).toContain('does not match its resolvable document URI');
        expect(failures[0].message).toContain('Sample.jsonld');
    });

    it('fails for unresolvable owl:imports, legacy Keystone hosts, and extensionless document references', () => {
        const files = new Map([
            [samplePath, JSON.stringify({
                '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Sample.jsonld`,
                '@type': 'owl:Ontology',
                'owl:imports': [
                    { '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Missing.jsonld` },
                    { '@id': `https://keystone.dpp.org/ontology/${KEYSTONE_VERSION}/core/Header.jsonld` }
                ],
                '@graph': [
                    {
                        '@id': 'dppk:SampleClass',
                        'rdfs:isDefinedBy': { '@id': `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/sectors/Sample` },
                        'rdfs:seeAlso': `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/missing.context.jsonld`
                    }
                ]
            })]
        ]);

        const reporter = new IntegrityReporter();
        auditDocumentUriResolvability(reporter, { files, specRoot, ontologyRoot });

        expect(reporter.hasErrors).toBe(true);
        const failures = reporter.violations['URI Resolvability'];
        expect(failures).toHaveLength(4);
        const combined = failures.map(f => f.message).join('\n');
        expect(combined).toContain('Missing.jsonld');
        expect(combined).toContain('legacy Keystone host');
        expect(combined).toContain(`sectors/Sample'`);
        expect(combined).toContain('missing.context.jsonld');
    });
});

describe('ontology integrity: unimported ontology files', () => {
    let tempRoot;
    let versionOntologyRoot;
    let entryPath;
    let corePath;

    beforeEach(() => {
        tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'keystone-orphan-test-'));
        versionOntologyRoot = path.join(tempRoot, 'dist', 'spec', 'ontology', KEYSTONE_VERSION);
        entryPath = path.join(versionOntologyRoot, 'dpp-ontology.jsonld');
        corePath = path.join(versionOntologyRoot, 'core', 'Header.jsonld');
        fs.mkdirSync(path.dirname(corePath), { recursive: true });
        fs.mkdirSync(path.join(versionOntologyRoot, 'sectors'), { recursive: true });
        fs.writeFileSync(entryPath, '{}');
        fs.writeFileSync(corePath, '{}');
        fs.writeFileSync(path.join(versionOntologyRoot, 'index.html'), '<html></html>');
    });

    afterEach(() => {
        fs.rmSync(tempRoot, { recursive: true, force: true });
    });

    it('passes when every .jsonld file under the version ontology root is loaded (ignoring non-.jsonld files)', () => {
        const reporter = new IntegrityReporter();
        auditUnimportedOntologyFiles(reporter, {
            versionOntologyRoot,
            loaded: new Set([entryPath, corePath])
        });

        expect(reporter.hasErrors).toBe(false);
        expect(reporter.violations['Unimported Ontology Files']).toBeUndefined();
    });

    it('fails when a dangling .jsonld ontology file is not transitively imported', () => {
        const orphanPath = path.join(versionOntologyRoot, 'sectors', 'Orphan.jsonld');
        fs.writeFileSync(orphanPath, '{}');

        const reporter = new IntegrityReporter();
        auditUnimportedOntologyFiles(reporter, {
            versionOntologyRoot,
            loaded: new Set([entryPath, corePath])
        });

        expect(reporter.hasErrors).toBe(true);
        const failures = reporter.violations['Unimported Ontology Files'];
        expect(failures).toHaveLength(1);
        expect(failures[0].message).toContain("'sectors/Orphan.jsonld'");
    });
});

