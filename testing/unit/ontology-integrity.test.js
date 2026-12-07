import {
    auditContextMappings,
    auditTermCollisions,
    IntegrityReporter,
    ontologyGraph,
    processContextBlock,
    registerOntologyTerm,
    resetIntegrityState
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

