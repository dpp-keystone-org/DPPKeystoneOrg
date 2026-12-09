import { promises as fs } from 'fs';
import path from 'path';
import jsonld from 'jsonld';
import { KEYSTONE_VERSION } from '../../src/lib/keystone-version.js';
import {
    PROJECT_ROOT,
    localFileDocumentLoader
} from '../scripts/shacl-helpers.mjs';

describe('Simple DPP Expansion', () => {
    const DPPK = `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`;
    const TYRE = `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#`;
    const EPREL = `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/eprel#`;
    const SIG = `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/signature#`;
    const XSD = 'http://www.w3.org/2001/XMLSchema#';

    test('should correctly expand rail-dpp-v1.json using local contexts', async () => {
        const exampleFileName = 'rail-dpp-v1.json';
        const exampleFilePath = path.join(PROJECT_ROOT, 'dist', 'spec', 'examples', exampleFileName);
        const fileContent = await fs.readFile(exampleFilePath, 'utf-8');
        const dppJson = JSON.parse(fileContent);

        // The core test: ensure contexts are wired correctly for expansion.
        const expanded = await jsonld.expand(dppJson, { documentLoader: localFileDocumentLoader });

        // A basic but effective assertion: expansion should produce a non-empty graph.
        expect(Array.isArray(expanded)).toBe(true);
        expect(expanded.length).toBeGreaterThan(0);
    });

    test('should expand tyre-dpp-v1.json with scoped enums, EPREL, SoC, and signature mixin without collisions', async () => {
        const exampleFilePath = path.join(PROJECT_ROOT, 'dist', 'spec', 'examples', 'tyre-dpp-v1.json');
        const dppJson = JSON.parse(await fs.readFile(exampleFilePath, 'utf-8'));

        const expanded = await jsonld.expand(dppJson, {
            documentLoader: localFileDocumentLoader,
            processingMode: 'json-ld-1.1'
        });

        expect(expanded).toHaveLength(1);
        const root = expanded[0];

        // Types
        expect(root['@type']).toEqual(expect.arrayContaining([`${DPPK}DigitalProductPassport`, `${TYRE}Tyre`]));

        // Property-scoped enum collision safety: C1 vs dpp-epd, B label grade vs B noise class
        expect(root[`${TYRE}tyreClass`]).toEqual([{ '@id': `${TYRE}TyreClassC1` }]);
        expect(root[`${TYRE}tyreFuelEfficiencyClass`]).toEqual([{ '@id': `${TYRE}TyreLabelGradeB` }]);
        expect(root[`${TYRE}tyreWetGripClass`]).toEqual([{ '@id': `${TYRE}TyreLabelGradeA` }]);
        expect(root[`${TYRE}tyreExternalRollingNoiseClass`]).toEqual([{ '@id': `${TYRE}TyreNoiseClassB` }]);
        expect(root[`${TYRE}tyreUnrestrictedMobility`]).toEqual([{ '@id': `${TYRE}TyreMobilitySelfSealing` }]);

        // Flat EPREL supplier + nested EPREL registration with inner RelatedResource url
        expect(root[`${EPREL}eprelSupplierOrTrademark`]).toEqual([{ '@value': 'Keystone' }]);
        const eprelReg = root[`${DPPK}eprelRegistration`][0];
        expect(eprelReg[`${EPREL}eprelRegistrationNumber`]).toEqual([{ '@value': '9001234' }]);
        expect(eprelReg[`${EPREL}eprelProductUrl`]).toEqual([
            { '@value': 'https://example.com/eprel/qr/9001234', '@type': `${XSD}anyURI` }
        ]);
        expect(eprelReg[`${EPREL}eprelLabel`][0][`${DPPK}url`]).toEqual([
            { '@value': 'https://example.com/eprel/labels/tyres/Label_9001234.svg', '@type': `${XSD}anyURI` }
        ]);

        // Extended SoC: "Other" scoped cleanly to dppk:SocCategoryOther + nested substanceSafeUseInstructions
        const soc0 = root[`${DPPK}substancesOfConcern`][0];
        expect(soc0[`${DPPK}substanceOfConcernCategory`]).toEqual([{ '@id': `${DPPK}SocCategoryOther` }]);
        expect(soc0[`${DPPK}substanceSafeUseInstructions`][0][`${DPPK}url`]).toEqual([
            { '@value': 'https://example.com/keystone-tyres/docs/soc-6ppd-safe-use.pdf', '@type': `${XSD}anyURI` }
        ]);

        // Lifecycle event + W3C Data Integrity signature mixin expansion
        const event0 = root[`${TYRE}tyreLifecycleEvents`][0];
        expect(event0[`${TYRE}tyreLifecycleEventKind`]).toEqual([{ '@id': `${TYRE}TyrePlacedOnMarket` }]);
        expect(event0[`${SIG}signatory`]).toEqual([{ '@value': 'A. Example' }]);
        const proof = event0[`${SIG}cryptographicProof`][0];
        expect(proof[`${SIG}signatureType`]).toEqual([{ '@value': 'DataIntegrityProof' }]);
        expect(proof[`${SIG}cryptosuite`]).toEqual([{ '@value': 'eddsa-rdfc-2022' }]);
        expect(proof[`${SIG}proofPurpose`]).toEqual([{ '@id': `${SIG}assertionMethod` }]);
        expect(proof[`${SIG}signatureValue`]).toHaveLength(1);
    });

    test('should expand tyre-c3-dpp-v1.json with C3 enums (OnAndOffRoad), localized productName, and structured EPD', async () => {
        const exampleFilePath = path.join(PROJECT_ROOT, 'dist', 'spec', 'examples', 'tyre-c3-dpp-v1.json');
        const dppJson = JSON.parse(await fs.readFile(exampleFilePath, 'utf-8'));

        const expanded = await jsonld.expand(dppJson, {
            documentLoader: localFileDocumentLoader,
            processingMode: 'json-ld-1.1'
        });

        expect(expanded).toHaveLength(1);
        const root = expanded[0];
        expect(root[`${TYRE}tyreClass`]).toEqual([{ '@id': `${TYRE}TyreClassC3` }]);
        expect(root[`${TYRE}tyreIntendedMissions`]).toEqual(
            expect.arrayContaining([{ '@id': `${TYRE}TyreMissionOnOffRoad` }])
        );
        expect(root[`${TYRE}tyreAxlePositions`]).toEqual(
            expect.arrayContaining([{ '@id': `${TYRE}TyreAxleSteer` }, { '@id': `${TYRE}TyreAxleAllPosition` }])
        );
        expect(root[`${DPPK}productName`]).toEqual(
            expect.arrayContaining([
                { '@language': 'en', '@value': 'Keystone Commercial Truck Tyre 315/80 R22.5 156/150L' },
                { '@language': 'de', '@value': 'Keystone Nutzfahrzeugreifen 315/80 R22.5 156/150L' }
            ])
        );
        expect(root[`${DPPK}epd`]).toHaveLength(1);
    });
});
