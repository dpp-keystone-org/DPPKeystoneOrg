/**
 * @jest-environment jsdom
 */

import { jest } from '@jest/globals';
import { KEYSTONE_VERSION } from '../../../src/lib/keystone-version.js';

// Define the mock factory
const mockLoadOntology = jest.fn();

// Mock the dependency using unstable_mockModule for ESM support
jest.unstable_mockModule('../dist/lib/ontology-loader.js', () => ({
    loadOntology: mockLoadOntology
}));

// Dynamic import to ensure the mock is applied before the module is loaded
const { buildIndex, searchIndex } = await import('../../../dist/lib/ontology-indexer.js');

describe('Ontology Indexer', () => {
    beforeEach(() => {
        mockLoadOntology.mockClear();
    });

    it('should build an index with context labels and canonical term doc URLs', async () => {
        const mockMap = new Map();
        mockMap.set('TestClass', {
            curie: 'dppk:TestClass',
            namespace: '',
            label: { en: 'Test Class' },
            type: 'rdfs:Class',
            definedIn: { type: 'core', name: 'Product' }
        });
        mockMap.set('testProp', {
            curie: 'dppk:testProp',
            namespace: '',
            label: { en: 'Test Property' },
            type: 'rdf:Property',
            definedIn: { type: 'sectors', name: 'Battery' }
        });

        mockLoadOntology.mockResolvedValue(mockMap);

        const index = await buildIndex();

        expect(index).toHaveLength(2);

        const classItem = index.find(i => i.id === 'TestClass');
        expect(classItem).toBeDefined();
        expect(classItem.curie).toBe('dppk:TestClass');
        expect(classItem.contextLabel).toBe('Core / Product');
        expect(classItem.contextDocUrl).toBe(`../spec/ontology/${KEYSTONE_VERSION}/core/Product/index.html`);
        expect(classItem.docUrl).toBe(`../spec/${KEYSTONE_VERSION}/terms/TestClass.html`);

        const propItem = index.find(i => i.id === 'testProp');
        expect(propItem).toBeDefined();
        expect(propItem.curie).toBe('dppk:testProp');
        expect(propItem.contextLabel).toBe('Sectors / Battery');
        expect(propItem.contextDocUrl).toBe(`../spec/ontology/${KEYSTONE_VERSION}/sectors/Battery/index.html`);
        expect(propItem.docUrl).toBe(`../spec/${KEYSTONE_VERSION}/terms/testProp.html`);
    });

    it('should handle terms without defined source context', async () => {
        const mockMap = new Map();
        mockMap.set('OrphanTerm', {
            label: { en: 'Orphan' },
            type: 'rdfs:Class',
            definedIn: null
        });

        mockLoadOntology.mockResolvedValue(mockMap);

        const index = await buildIndex();
        const item = index[0];

        expect(item.id).toBe('OrphanTerm');
        expect(item.contextLabel).toBe('');
        expect(item.docUrl).toBeNull();
    });

    it('should resolve canonical sub-namespace term, domain, range, unit, and superclass links (Step 2.4)', async () => {
        const mockMap = new Map();
        mockMap.set('Product', {
            curie: 'dppk:Product',
            namespace: '',
            label: { en: 'Product' },
            type: 'rdfs:Class',
            definedIn: { type: 'core', name: 'Product' }
        });
        mockMap.set('Tyre', {
            curie: 'dppk-tyre:Tyre',
            namespace: 'tyre',
            label: { en: 'Tyre' },
            type: ['owl:Class', 'rdfs:Class'],
            rawSubClassOf: ['dppk:Product'],
            definedIn: { type: 'sectors', name: 'Tyre' }
        });
        mockMap.set('TyreClassValue', {
            curie: 'dppk-tyre:TyreClassValue',
            namespace: 'tyre',
            label: { en: 'Tyre Class Value' },
            type: 'rdfs:Class',
            definedIn: { type: 'sectors', name: 'Tyre' }
        });
        mockMap.set('Millimeter', {
            curie: 'dppk-unit:Millimeter',
            namespace: 'unit',
            label: { en: 'Millimeter' },
            unitSymbol: 'mm',
            type: 'dppk:Unit',
            definedIn: { type: 'core', name: 'Unit' }
        });
        mockMap.set('tyreClass', {
            curie: 'dppk-tyre:tyreClass',
            namespace: 'tyre',
            label: { en: 'Tyre Class' },
            type: 'owl:ObjectProperty',
            domain: 'Tyre',
            rawDomain: 'dppk-tyre:Tyre',
            range: 'TyreClassValue',
            rawRange: 'dppk-tyre:TyreClassValue',
            definedIn: { type: 'sectors', name: 'Tyre' }
        });
        mockMap.set('tyreSectionWidth', {
            curie: 'dppk-tyre:tyreSectionWidth',
            namespace: 'tyre',
            label: { en: 'Tyre Section Width' },
            type: 'owl:DatatypeProperty',
            domain: 'Tyre',
            rawDomain: 'dppk-tyre:Tyre',
            range: 'decimal',
            rawRange: 'xsd:decimal',
            unit: 'mm',
            rawUnit: 'dppk-unit:Millimeter',
            definedIn: { type: 'sectors', name: 'Tyre' }
        });

        mockLoadOntology.mockResolvedValue(mockMap);

        const index = await buildIndex();

        const tyreItem = index.find(i => i.id === 'Tyre');
        expect(tyreItem.curie).toBe('dppk-tyre:Tyre');
        expect(tyreItem.docUrl).toBe(`../spec/${KEYSTONE_VERSION}/terms/tyre/Tyre.html`);
        expect(tyreItem.subClassOf).toEqual([
            { label: 'dppk:Product', docUrl: `../spec/${KEYSTONE_VERSION}/terms/Product.html` }
        ]);

        const tyreClassItem = index.find(i => i.id === 'tyreClass');
        expect(tyreClassItem.curie).toBe('dppk-tyre:tyreClass');
        expect(tyreClassItem.docUrl).toBe(`../spec/${KEYSTONE_VERSION}/terms/tyre/tyreClass.html`);
        expect(tyreClassItem.domain).toBe('dppk-tyre:Tyre');
        expect(tyreClassItem.domainDocUrl).toBe(`../spec/${KEYSTONE_VERSION}/terms/tyre/Tyre.html`);
        expect(tyreClassItem.range).toBe('dppk-tyre:TyreClassValue');
        expect(tyreClassItem.rangeDocUrl).toBe(`../spec/${KEYSTONE_VERSION}/terms/tyre/TyreClassValue.html`);

        const widthItem = index.find(i => i.id === 'tyreSectionWidth');
        expect(widthItem.range).toBe('xsd:decimal');
        expect(widthItem.rangeDocUrl).toBeNull();
        expect(widthItem.unit).toBe('mm');
        expect(widthItem.unitDocUrl).toBe(`../spec/${KEYSTONE_VERSION}/terms/unit/Millimeter.html`);
    });

    it('should rank exact name matches above prefix, substring, label, and description matches in searchIndex', () => {
        const items = [
            {
                id: 'eprelLabel',
                curie: 'dppk-eprel:eprelLabel',
                label: 'EPREL Electronic Label',
                comment: 'Reference to the EU energy or tyre label hosted in EPREL.',
                labelMap: { en: 'EPREL Electronic Label', de: 'Elektronisches EPREL-Label' },
                commentMap: { en: 'Reference to the EU energy or tyre label hosted in EPREL.' }
            },
            {
                id: 'iceGripTyre',
                curie: 'dppk-tyre:iceGripTyre',
                label: 'Ice Grip Tyre',
                comment: 'Indicates whether a C1 tyre qualifies as an ice grip tyre.',
                labelMap: { en: 'Ice Grip Tyre', de: 'Eisreifen' },
                commentMap: { en: 'Indicates whether a C1 tyre qualifies as an ice grip tyre.' }
            },
            {
                id: 'tyreClass',
                curie: 'dppk-tyre:tyreClass',
                label: 'Tyre Class',
                comment: 'Regulatory tyre class (C1, C2, or C3).',
                labelMap: { en: 'Tyre Class', de: 'Reifenklasse' },
                commentMap: { en: 'Regulatory tyre class (C1, C2, or C3).' }
            },
            {
                id: 'Tyre',
                curie: 'dppk-tyre:Tyre',
                label: 'Tyre',
                comment: 'A road tyre class.',
                labelMap: { en: 'Tyre', de: 'Reifen' },
                commentMap: { en: 'A road tyre class.', de: 'Ein Reifen der Klasse C1, C2 oder C3.' }
            }
        ];

        const results = searchIndex(items, 'Tyre');
        expect(results.map((r) => r.curie)).toEqual([
            'dppk-tyre:Tyre',
            'dppk-tyre:tyreClass',
            'dppk-tyre:iceGripTyre',
            'dppk-eprel:eprelLabel'
        ]);

        // Localized search in German ranks exact localized label match first
        const deResults = searchIndex(items, 'Reifen', 'de');
        expect(deResults[0].curie).toBe('dppk-tyre:Tyre');
    });
});
