import { Readable } from 'stream';
import Environment from '@rdfjs/environment';
import N3Parser from '@rdfjs/parser-n3';
import DatasetFactory from '@rdfjs/dataset/Factory.js';
import DataFactory from '@rdfjs/data-model/Factory.js';

import { createShaclValidator } from '../../../api/src/lib/ec-validator-service.js';

const factory = new Environment([DataFactory, DatasetFactory, N3Parser]);

async function parseTurtle(ttl) {
    const parser = new N3Parser({ factory });
    const stream = parser.import(Readable.from([ttl]));
    const dataset = factory.dataset();
    return new Promise((resolve, reject) => {
        stream.on('data', (quad) => dataset.add(quad));
        stream.on('end', () => resolve(dataset));
        stream.on('error', reject);
    });
}

describe('SHACL Engine Conformance - PropertyShape with sh:and wrapping nested sh:path', () => {
    const shapesTtl = `
        @prefix sh: <http://www.w3.org/ns/shacl#> .
        @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
        @prefix ex: <http://example.org/> .

        ex:PassportShape a sh:NodeShape ;
            sh:targetNode ex:passport ;
            sh:property [ sh:path ex:weight ; sh:and ( ex:ValueShape ) ] .

        ex:ValueShape sh:path ex:value ; sh:datatype xsd:double .
    `;

    it('conforms when nested sh:and shape follows its own sh:path (ex:value) on the value node', async () => {
        const validDataTtl = `
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            @prefix ex: <http://example.org/> .

            ex:passport ex:weight ex:w .
            ex:w ex:value "450.0"^^xsd:double .
        `;

        const [shapesDataset, dataDataset] = await Promise.all([
            parseTurtle(shapesTtl),
            parseTurtle(validDataTtl)
        ]);

        const validator = createShaclValidator(shapesDataset);
        const report = await validator.validate(dataDataset);

        expect(report.conforms).toBe(true);
        expect(report.results).toEqual([]);
    });

    it('reports a violation when the nested ex:value literal has a non-numeric datatype', async () => {
        const invalidDataTtl = `
            @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
            @prefix ex: <http://example.org/> .

            ex:passport ex:weight ex:w .
            ex:w ex:value "not-a-number"^^xsd:string .
        `;

        const [shapesDataset, dataDataset] = await Promise.all([
            parseTurtle(shapesTtl),
            parseTurtle(invalidDataTtl)
        ]);

        const validator = createShaclValidator(shapesDataset);
        const report = await validator.validate(dataDataset);

        expect(report.conforms).toBe(false);
        expect(report.results.length).toBeGreaterThan(0);
    });
});
