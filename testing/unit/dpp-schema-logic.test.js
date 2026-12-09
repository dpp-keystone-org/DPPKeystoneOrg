
import { transform, buildDictionary } from '../../dist/util/js/common/transformation/dpp-schema-logic.js';
import { KEYSTONE_VERSION } from '../../src/lib/keystone-version.js';
import * as jsonld from 'jsonld';
import { parse as jsoncParse } from 'jsonc-parser';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { localFileDocumentLoader } from '../scripts/shacl-helpers.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const customDocumentLoader = localFileDocumentLoader;


// --- Step 1.b: Define mockLoader ---
const mockOntologyStore = {
    'http://mock/ontology/product': {
        "@context": { 
            "dppk": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`, 
            "dppk-unit": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/units#`,
            "rdfs": "http://www.w3.org/2000/01/rdf-schema#" 
        },
        "@graph": [
            {
                "@id": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/dopc#tearStrength`,
                "dppk:unit": [{ "@id": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#Newton` }],
                "rdfs:label": [{ "@value": "Tear Strength", "@language": "en" }]
            },
            {
                "@id": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#Newton`,
                "dppk:unitSymbol": [{ "@value": "N" }]
            }
        ]
    }
};

const mockLoader = async (path) => {
    if (mockOntologyStore[path]) {
        return mockOntologyStore[path];
    }
    throw new Error(`Mock ontology not found: ${path}`);
};

// --- Step 1.c: Define dpp-full-example fixture ---
const fullExampleDpp = {
  "@context": [
      `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-core.context.jsonld`,
      `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-textile.context.jsonld`,
      `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-general-product.context.jsonld`,
      `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-epd.context.jsonld`,
      `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-dopc.context.jsonld`
  ],
  "@type": "DigitalProductPassport",
  "digitalProductPassportId": "urn:uuid:1234-5678-90ab-cdef",
  "uniqueProductIdentifier": "https://example.com/product/123",
  "productName": { "en": "Eco-Friendly T-Shirt" },
  "description": "A sustainable t-shirt made from recycled cotton.",
  "gtin": "01234567890123",
  "brand": "EcoWear",
  "model": "T-100",
  "manufacturer": {
      "organizationName": "EcoWear Inc.",
      "address": {
          "streetAddress": "123 Green Way",
          "addressCountry": "US"
      }
  },
  // Images (RelatedResource)
  "image": [
      {
          "@type": "RelatedResource",
          "url": "https://example.com/t-shirt-front.jpg",
          "contentType": "image/jpeg",
          "resourceTitle": "Front View"
      }
  ],
  // Dimensions
  "netWeight": { "value": 0.2, "unitCode": "KGM" },
  
  // EPD Data
  "epd": {
      [`https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/epd#gwp`]: {
          [`https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/epd#a1-a3`]: 5.5
      }
  },

  // Textile Specific
  "fibreComposition": [
      {
          "name": "Cotton",
          "percentage": 100
      }
  ],
  
  // Generic / DOPC
  [`https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#dopc`]: {
      [`https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/dopc#tearStrength`]: 50
  }
};


describe('DPP Schema Logic (Unit)', () => {

    // --- Step 1.d: Smoke Test ---
    test('buildDictionary populates metadata from mock ontology', async () => {
        const dictionary = {};
        await buildDictionary(['http://mock/ontology/product'], mockLoader, customDocumentLoader, dictionary, KEYSTONE_VERSION);

        expect(dictionary[`https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/dopc#tearStrength`]).toBeDefined();
        expect(dictionary[`https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/dopc#tearStrength`].unit).toBe('N');
    });

    test('transform returns transformed objects (Basic Smoke Test)', async () => {
        const dictionary = {}; 
        const result = await transform(fullExampleDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        expect(Array.isArray(result)).toBe(true);
        expect(result.length).toBeGreaterThan(0);
    });

    // --- Step 2: Enforce Single Root (Failing Test) ---
    test('transform returns a single unified root object', async () => {
        const dictionary = {}; 
        const result = await transform(fullExampleDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        // Expectation: A single Product graph, not disjoint objects
        expect(result.length).toBe(1);
        expect(result[0]['@type']).toBe('Product');
    });

    // --- Step 4: Nest EPD (Failing Test) ---
    test('Product has nested EPD certification', async () => {
        const dictionary = {}; 
        const result = await transform(fullExampleDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];
        // Expectation: EPD is now nested inside the product
        expect(product.hasCertification).toBeDefined();
        expect(Array.isArray(product.hasCertification)).toBe(true);
        expect(product.hasCertification[0]['@type']).toBe('Certification');
        expect(product.hasCertification[0].name).toBe('Environmental Product Declaration');
    });

    // --- Step 6: Core Fields & Dimensions (Failing Test) ---
    test('Product has core fields and dimensions', async () => {
        const dictionary = {}; 
        const result = await transform(fullExampleDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];
        // Core fields
        expect(product.brand).toBe('EcoWear');
        expect(product.gtin).toBe('01234567890123');
        // Dimensions (QuantitativeValue)
        expect(product.weight).toBeDefined();
        expect(product.weight['@type']).toBe('QuantitativeValue');
        expect(product.weight.value).toBe(0.2);
        expect(product.weight.unitCode).toBe('KGM');
    });

    // --- Step 8: Image Handling (Failing Test) ---
    test('Product has image property from RelatedResource', async () => {
        const dictionary = {}; 
        const result = await transform(fullExampleDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];
        // Image handling
        expect(product.image).toBeDefined();
        expect(Array.isArray(product.image)).toBe(true);
        expect(product.image[0]).toBe('https://example.com/t-shirt-front.jpg');
    });

    // --- Step 10: Generic Mapping Helper (Design/Test) ---
    test('Product maps generic generic/DOPC properties using dictionary', async () => {
        const dictionary = {};
        // Pre-load dictionary as the adapter wrapper normally handles this
        await buildDictionary(['http://mock/ontology/product'], mockLoader, customDocumentLoader, dictionary, KEYSTONE_VERSION);

        const result = await transform(fullExampleDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];
        
        // Expectation: tearStrength should be in additionalProperty
        expect(product.additionalProperty).toBeDefined();
        const tearStrength = product.additionalProperty.find(p => p.name === 'Tear Strength');
        expect(tearStrength).toBeDefined();
        expect(tearStrength.value).toBe(50);
        expect(tearStrength.unitText).toBe('N');
    });

    // --- Step 12: Core Parity (Design 019-b) ---
    test('Product maps extended Core fields (Components, Characteristics, Recycled, HSCode)', async () => {
        const coreDpp = {
            "@context": `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-core.context.jsonld`,
            "@type": "DigitalProductPassport",
            "digitalProductPassportId": "urn:uuid:core-test",
            "uniqueProductIdentifier": "urn:gtin:core-test",
            "hsCode": "8507.60",
            "recycledContentPercentage": 45.5,
            "productCharacteristics": [
                { "characteristicName": "Color", "characteristicValue": "Matte Black" }
            ],
            "components": [
                { "name": "Casing", "percentage": 15.0 }
            ]
        };

        const dictionary = {}; 
        const result = await transform(coreDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];

        // 1. HS Code -> identifier
        const hsCode = Array.isArray(product.identifier) 
            ? product.identifier.find(i => i.propertyID === 'HS Code')
            : (product.identifier?.propertyID === 'HS Code' ? product.identifier : null);
        
        // Note: Implementation might vary (array vs single object), assuming we push to identifier array or create one.
        // For now, let's expect the adapter to create an identifier object or simple property. 
        // Based on analysis, we want schema:identifier with propertyID.
        expect(hsCode).toBeDefined();
        expect(hsCode.value).toBe('8507.60');

        // 2. Recycled Content -> additionalProperty
        const recycled = product.additionalProperty?.find(p => p.name === 'Recycled Content');
        expect(recycled).toBeDefined();
        expect(recycled.value).toBe(45.5);
        expect(recycled.unitText).toBe('%');

        // 3. Product Characteristics -> additionalProperty
        const color = product.additionalProperty?.find(p => p.name === 'Color');
        expect(color).toBeDefined();
        expect(color.value).toBe('Matte Black');

        // 4. Components -> hasPart
        expect(product.hasPart).toBeDefined();
        expect(product.hasPart[0].name).toBe('Casing');
        // Check if percentage is preserved? Schema.org doesn't have a standard "percentage of parent" on Product.
        // Maybe in description or additionalProperty of the part.
        // For now, just checking presence.
    });

    // --- Step 2.3: Battery Parity ---
    test('Product maps Battery specific fields (Mass, Performance, Dates)', async () => {
        const batteryDpp = {
            "@context": [
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-core.context.jsonld`,
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-battery.context.jsonld`
            ],
            "@type": ["DigitalProductPassport", "BatteryProduct"],
            "digitalProductPassportId": "urn:uuid:battery-test",
            "uniqueProductIdentifier": "urn:gtin:battery-test",
            "manufacturingDate": "2023-01-15",
            "warrantyPeriod": "5 Years",
            "batteryMass": 450.5,
            "performance": {
                "capacity": {
                    "rated": 100
                }
            }
        };

        const dictionary = {}; 
        const result = await transform(batteryDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];

        // 1. Manufacturing Date -> productionDate
        expect(product.productionDate).toBe('2023-01-15');

        // 2. Warranty -> warranty
        // schema:warranty is usually a Thing (WarrantyPromise). 
        // If we map string to string, verify behavior. 
        // Some processors accept string. Schema.org says "WarrantyPromise".
        // Let's assume we map it to additionalProperty or try mapping to warranty object if easy.
        // Design doc said: "dppk:warrantyPeriod" -> "schema:warranty".
        // Let's expect it as a property for now.
        expect(product.warranty).toBe('5 Years');

        // 3. Battery Mass -> weight
        expect(product.weight).toBeDefined();
        expect(product.weight.value).toBe(450.5);

        // 4. Performance -> additionalProperty (Recursive)
        // Should be "Capacity - Rated" or similar
        const capacity = product.additionalProperty?.find(p => p.name.includes('Rated'));
        expect(capacity).toBeDefined();
        expect(capacity.value).toBe(100);
    });

    // --- Step 3.3: Construction Parity ---
    test('Product maps Construction specific fields (Notified Body, DoP ID)', async () => {
        const constructionDpp = {
            "@context": [
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-core.context.jsonld`,
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-construction.context.jsonld`
            ],
            "@type": ["DigitalProductPassport", "ConstructionProduct"],
            "digitalProductPassportId": "urn:uuid:const-test",
            "uniqueProductIdentifier": "urn:gtin:const-test",
            [`https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#dopc`]: {
                [`https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/dopc#declarationCode`]: "DOP-1234"
            },
            "harmonisedStandardReference": "EN 12345:2020",
            "notifiedBody": {
                "organizationName": "Safety Corp"
            }
        };

        const dictionary = {}; 
        const result = await transform(constructionDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];

        // 1. DoP Identifier -> identifier
        const dopId = Array.isArray(product.identifier)
            ? product.identifier.find(i => i.propertyID === 'DoP ID')
            : (product.identifier?.propertyID === 'DoP ID' ? product.identifier : null);
        
        expect(dopId).toBeDefined();
        expect(dopId.value).toBe('DOP-1234');

        // 2. Harmonised Standard -> additionalProperty
        const standard = product.additionalProperty?.find(p => p.name === 'Harmonised Standard Reference');
        expect(standard).toBeDefined();
        expect(standard.value).toBe('EN 12345:2020');

        // 3. Notified Body -> additionalProperty
        const notifiedBody = product.additionalProperty?.find(p => p.name === 'Notified Body');
        expect(notifiedBody).toBeDefined();
        expect(notifiedBody.value).toBe('Safety Corp');
    });

    // --- Step 5.3: Electronics Parity ---
    test('Product maps Electronics specific fields (IP Rating, Voltage)', async () => {
        const electronicsDpp = {
            "@context": [
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-core.context.jsonld`,
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-electronics.context.jsonld`
            ],
            "@type": ["DigitalProductPassport", "ElectronicDevice"],
            "digitalProductPassportId": "urn:uuid:elec-test",
            "uniqueProductIdentifier": "urn:gtin:elec-test",
            "ipRating": "IP67",
            "voltage": "220V"
        };

        const dictionary = {}; 
        const result = await transform(electronicsDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];

        // 1. IP Rating
        const ip = product.additionalProperty?.find(p => p.name === 'IP Rating');
        expect(ip).toBeDefined();
        expect(ip.value).toBe('IP67');

        // 2. Voltage
        const voltage = product.additionalProperty?.find(p => p.name === 'Voltage');
        expect(voltage).toBeDefined();
        expect(voltage.value).toBe('220V');
    });

    // --- Step 7.3: General Product Parity ---
    test('Product maps General Product specific fields (Color, Country, Length, Certs)', async () => {
        const generalDpp = {
            "@context": [
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-core.context.jsonld`,
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-general-product.context.jsonld`
            ],
            "@type": "DigitalProductPassport",
            "digitalProductPassportId": "urn:uuid:gen-test",
            "uniqueProductIdentifier": "urn:gtin:gen-test",
            "color": "Red",
            "countryOfOrigin": "Germany",
            "length": 1.5,
            "grossWeight": 5.0,
            "components": [
                { "name": "Wheel" },
                { "name": "Axle" }
            ],
            "additionalCertifications": [
                { "certificationBodyName": "TUV" }
            ]
        };

        const dictionary = {}; 
        const result = await transform(generalDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];

        // 1. Color -> color
        expect(product.color).toBe('Red');

        // 2. Country of Origin -> countryOfOrigin
        expect(product.countryOfOrigin).toBeDefined();
        // It might be an object or string depending on implementation. 
        // Schema.org prefers Country object, but string is allowed.
        // We'll verify the value is present.
        if (typeof product.countryOfOrigin === 'string') {
            expect(product.countryOfOrigin).toBe('Germany');
        } else {
            expect(product.countryOfOrigin.name).toBe('Germany');
        }

        // 3. Length -> depth
        expect(product.depth).toBeDefined();
        expect(product.depth.value).toBe(1.5);

        // 4. Gross Weight -> additionalProperty
        const gross = product.additionalProperty?.find(p => p.name === 'Gross Weight');
        expect(gross).toBeDefined();
        expect(gross.value).toBe(5.0);

        // 5. Components -> hasPart (merged check if logic merges, but here just check presence)
        expect(product.hasPart).toBeDefined();
        // Should find Wheel and Axle
        const names = product.hasPart.map(p => p.name);
        expect(names).toContain('Wheel');
        expect(names).toContain('Axle');

        // 6. Additional Certifications -> hasCertification
        // Core parity already had EPD certs, this adds to the list or creates it.
        expect(product.hasCertification).toBeDefined();
        const tuv = product.hasCertification.find(c => c.issuedBy?.name === 'TUV' || c.name === 'TUV'); // Check how we map it
        // Mapping plan says: "Name: Body Name".
        // Let's verify we have a certification entry.
        expect(product.hasCertification.length).toBeGreaterThan(0);
    });

    // --- Step 8.3: Packaging Parity ---
    test('Product maps Packaging details to hasPart', async () => {
        const packagingDpp = {
            "@context": [
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-core.context.jsonld`,
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-packaging.context.jsonld`
            ],
            "@type": "DigitalProductPassport",
            "digitalProductPassportId": "urn:uuid:pack-test",
            "uniqueProductIdentifier": "urn:gtin:pack-test",
            "packagingMaterials": [
                {
                    "packagingMaterialType": "Cardboard",
                    "packagingRecycledContent": 80.0,
                    "packagingMaterialCompositionQuantity": 0.5
                }
            ]
        };

        const dictionary = {}; 
        const result = await transform(packagingDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];

        // Expect Packaging to be in hasPart
        expect(product.hasPart).toBeDefined();
        const packPart = product.hasPart.find(p => p.name.includes('Packaging'));
        expect(packPart).toBeDefined();
        
        // Name should include material
        expect(packPart.name).toContain('Cardboard');

        // Recycled content -> additionalProperty
        const recycled = packPart.additionalProperty?.find(p => p.name === 'Recycled Content');
        expect(recycled).toBeDefined();
        expect(recycled.value).toBe(80.0);

        // Quantity -> weight
        expect(packPart.weight).toBeDefined();
        expect(packPart.weight.value).toBe(0.5);
    });

    // --- Step 9.3: Textile Parity ---
    test('Product maps Textile specific fields (Fibres, Size, Animal Origin)', async () => {
        const textileDpp = {
            "@context": [
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-core.context.jsonld`,
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-textile.context.jsonld`
            ],
            "@type": ["DigitalProductPassport", "TextileProduct"],
            "digitalProductPassportId": "urn:uuid:text-test",
            "uniqueProductIdentifier": "urn:gtin:text-test",
            "fibreComposition": [
                { "name": "Cotton", "percentage": 80 },
                { "name": "Polyester", "percentage": 20 }
            ],
            "apparelSize": "L",
            "apparelSizeSystem": "EU",
            "animalOriginNonTextile": false,
            "robustnessScore": 8.5,
            "dimensionalChange": -2.0
        };

        const dictionary = {}; 
        const result = await transform(textileDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];

        // 1. Fibre Composition -> material
        expect(product.material).toBeDefined();
        expect(product.material).toContain('80% Cotton');
        expect(product.material).toContain('20% Polyester');

        // 2. Size -> size
        expect(product.size).toBeDefined();
        expect(product.size).toContain('L');
        expect(product.size).toContain('EU');

        // 3. Animal Origin -> additionalProperty
        const animal = product.additionalProperty?.find(p => p.name.includes('Animal Origin'));
        expect(animal).toBeDefined();
        expect(animal.value).toBe(false);

        // 4. Robustness Score -> additionalProperty
        const robustness = product.additionalProperty?.find(p => p.name === 'Robustness Score');
        expect(robustness).toBeDefined();
        expect(robustness.value).toBe(8.5);

        // 5. Dimensional Change -> additionalProperty
        const dimChange = product.additionalProperty?.find(p => p.name === 'Dimensional Change');
        expect(dimChange).toBeDefined();
        expect(dimChange.value).toBe(-2.0);
    });

    // --- Step 9.4: Textile ESPR Parity ---
    test('Product maps Textile ESPR specific fields (Apparel Size, Production Steps, Scores, Instructions)', async () => {
        const textileEsprDpp = {
            "@context": [
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-core.context.jsonld`,
                `https://dpp-keystone.org/spec/contexts/${KEYSTONE_VERSION}/dpp-textile.context.jsonld`
            ],
            "@type": ["DigitalProductPassport", "TextileProduct"],
            "digitalProductPassportId": "urn:uuid:espr-test",
            "uniqueProductIdentifier": "urn:gtin:espr-test",
            "brand": "Keystone Wear",
            "color": "Midnight Blue",
            "euApparelSize": {
                "@type": "EuApparelSizeObject",
                "sizeDesignation": "42",
                "primaryDimension": "Chest girth",
                "primaryDimensionValue": "100-104 cm",
                "secondaryDimensions": [
                    { "dimension": "Height", "value": "180-184 cm" }
                ]
            },
            "productionSteps": [
                { "@type": "ProductionStep", "step": "Spinning", "countryCode": "ITA" },
                { "@type": "ProductionStep", "step": "Assembly", "countryCode": "PRT" }
            ],
            "careInstructions": [
                {
                    "@type": "RelatedResource",
                    "resourceTitle": "Washing and Care Guide",
                    "contentType": "application/pdf",
                    "url": "https://example.com/care.pdf"
                }
            ],
            "repairInstructions": [
                {
                    "@type": "RelatedResource",
                    "resourceTitle": "Repair Guide",
                    "url": "https://example.com/repair"
                }
            ],
            "warrantyDuration": "P2Y",
            "robustnessScore": 8.5,
            "recyclabilityScore": 9.0,
            "carbonFootprint": 12.5,
            "spirality": 1.2,
            "dimensionalChange": -2.0,
            "visualInspection": "Pass"
        };

        const dictionary = {}; 
        // Mocking the ontology so buildDictionary can find the labels
        const customMockOntologyStore = {
            'http://mock/ontology/product': {
                "@context": { "dppk": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`, "rdfs": "http://www.w3.org/2000/01/rdf-schema#" },
                "@graph": [
                    { "@id": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#robustnessScore`, "rdfs:label": [{ "@value": "Robustness Score", "@language": "en" }] },
                    { "@id": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#recyclabilityScore`, "rdfs:label": [{ "@value": "Recyclability Score", "@language": "en" }] }
                ]
            }
        };
        const customMockLoader = async (path) => {
            if (customMockOntologyStore[path]) return customMockOntologyStore[path];
            throw new Error(`Mock ontology not found: ${path}`);
        };

        await buildDictionary(['http://mock/ontology/product'], customMockLoader, customDocumentLoader, dictionary, KEYSTONE_VERSION);

        const result = await transform(textileEsprDpp, { 
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const product = result[0];

        // 1. Basic Fields
        expect(product.brand).toBe('Keystone Wear');
        expect(product.color).toBe('Midnight Blue');

        // 2. Scores -> additionalProperty
        const robustness = product.additionalProperty?.find(p => p.name === 'Robustness Score' || p.name === 'robustnessScore');
        expect(robustness).toBeDefined();
        expect(robustness.value).toBe(8.5);

        const recyclability = product.additionalProperty?.find(p => p.name === 'Recyclability Score' || p.name === 'recyclabilityScore');
        expect(recyclability).toBeDefined();
        expect(recyclability.value).toBe(9.0);

        // 3. Warranty
        expect(product.warranty).toBeDefined();
        expect(product.warranty).toBe('P2Y');

        // 4. Instructions -> subjectOf (RelatedResource mapping in schema.org)
        expect(product.subjectOf).toBeDefined();
        expect(Array.isArray(product.subjectOf)).toBe(true);
        const careGuide = product.subjectOf.find(s => s.name === 'Washing and Care Guide');
        expect(careGuide).toBeDefined();
        expect(careGuide.url).toBe('https://example.com/care.pdf');

        // 5. Production Steps -> potential additional properties or hasPart
        // Assuming the transformer handles nested arrays of objects (this will likely fail initially)
        expect(product.additionalProperty?.some(p => p.name === 'productionSteps' || p.value === 'Spinning')).toBe(true);

        // 6. Apparel Size -> size or SizeSpecification
        // Assuming complex object maps to size property
        expect(product.size).toBeDefined();
    });

    // --- Step 9.3c: Recursive owl:imports Dictionary & Tyre Sector Schema.org Tests ---
    const loadExampleDpp = async (filename) => {
        const examplePath = path.resolve(__dirname, '../../src/examples', filename);
        const raw = await fs.readFile(examplePath, 'utf-8');
        const resolved = raw.replace(/\{\{VERSION\}\}/g, KEYSTONE_VERSION);
        return jsoncParse(resolved, [], { allowComments: true, allowTrailingComma: true });
    };

    const loadBuiltOntology = async (filePath) => {
        const raw = await fs.readFile(filePath, 'utf-8');
        return JSON.parse(raw);
    };

    test('buildDictionary recursively follows Keystone owl:imports and resolves EPD & Tyre units', async () => {
        const distOntologyEntry = path.resolve(
            __dirname,
            `../../dist/spec/ontology/${KEYSTONE_VERSION}/dpp-ontology.jsonld`
        );
        const dictionary = {};

        await buildDictionary(
            [distOntologyEntry],
            loadBuiltOntology,
            customDocumentLoader,
            dictionary,
            KEYSTONE_VERSION
        );

        const gwpIri = `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/epd#gwp`;
        expect(dictionary[gwpIri]).toBeDefined();
        expect(dictionary[gwpIri].label).toBe('Global Warming Potential');
        expect(dictionary[gwpIri].unit).toBe('kg CO₂ eq');
        expect(dictionary[gwpIri].unit).not.toBe('Unknown');

        const noiseIri = `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/tyre#tyreDeclaredExternalRollingNoise`;
        expect(dictionary[noiseIri]).toBeDefined();
        expect(dictionary[noiseIri].unit).toBe('dB(A)');
    });

    test('buildDictionary ignores external non-Keystone and traversal owl:imports and handles missing optional imports gracefully', async () => {
        const loadedPaths = [];
        const mockStore = {
            'http://mock/ontology/v3/dpp-ontology.jsonld': {
                "@context": {
                    "owl": "http://www.w3.org/2002/07/owl#",
                    "dppk": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`
                },
                "@id": `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/dpp-ontology.jsonld`,
                "@type": "owl:Ontology",
                "owl:imports": [
                    { "@id": `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/Sub.jsonld` },
                    { "@id": "http://www.w3.org/2004/02/skos/core" },
                    { "@id": `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/../escape.jsonld` },
                    { "@id": `https://dpp-keystone.org/spec/ontology/${KEYSTONE_VERSION}/core/MissingOptional.jsonld` }
                ]
            },
            'http://mock/ontology/v3/core/Sub.jsonld': {
                "@context": {
                    "dppk": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`,
                    "dppk-unit": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/unit#`,
                    "rdfs": "http://www.w3.org/2000/01/rdf-schema#"
                },
                "@graph": [
                    {
                        "@id": `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/epd#testMetric`,
                        "dppk:unit": { "@id": "dppk-unit:TestUnit" },
                        "rdfs:label": [{ "@value": "Test Metric", "@language": "en" }]
                    },
                    {
                        "@id": "dppk-unit:TestUnit",
                        "dppk:unitSymbol": "tu"
                    }
                ]
            }
        };

        const spyLoader = async (targetPath) => {
            loadedPaths.push(targetPath);
            if (mockStore[targetPath]) return mockStore[targetPath];
            throw new Error(`Not found: ${targetPath}`);
        };

        const dictionary = {};
        await buildDictionary(
            ['http://mock/ontology/v3/dpp-ontology.jsonld'],
            spyLoader,
            customDocumentLoader,
            dictionary,
            KEYSTONE_VERSION
        );

        expect(loadedPaths).toContain('http://mock/ontology/v3/core/Sub.jsonld');
        expect(loadedPaths).not.toContain('http://www.w3.org/2004/02/skos/core');
        expect(loadedPaths.some(p => p.includes('escape.jsonld'))).toBe(false);
        expect(dictionary[`https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/epd#testMetric`]).toEqual({
            label: 'Test Metric',
            unit: 'tu'
        });
    });

    test('C1 Tyre example maps public Core/EPREL/Tyre fields, merges certifications, links EPD to subjectOf, and excludes non-public fields', async () => {
        const tyreC1 = await loadExampleDpp('tyre-dpp-v1.json');
        const dictionary = {};

        const result = await transform(tyreC1, {
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        expect(result).toHaveLength(1);
        const product = result[0];

        // Direct schema:Product fields
        expect(product['@type']).toBe('Product');
        expect(product.name).toBe('Keystone AllSeason Passenger Tyre 205/55 R17 95V XL');
        expect(product.model).toBe('KS-C1-2055517-95V');
        expect(product.category).toBe('C1');
        expect(product.size).toBe('205/55 R17');
        expect(product.width).toEqual({ '@type': 'QuantitativeValue', value: 205, unitCode: 'MMT' });
        expect(product.weight).toEqual({ '@type': 'QuantitativeValue', value: 9.4, unitCode: 'KGM' });
        expect(product.serialNumber).toBe('KS-2055517-2610-00084192');
        expect(product.productionDate).toBe('2026-03-10');

        // Batch Number in identifier
        const batchId = product.identifier?.find(i => i.propertyID === 'Batch Number');
        expect(batchId).toBeDefined();
        expect(batchId.value).toBe('KS-2026-W10-042');

        // Manufacturer website (@id) & customerCareService ContactPoint
        expect(product.manufacturer?.url).toBe('https://example.com/keystone-tyres');
        expect(product.manufacturer?.contactPoint).toEqual({
            '@type': 'ContactPoint',
            contactType: 'customer service',
            name: 'Keystone Technical Customer Support',
            email: 'support@example.com',
            telephone: '+49-511-555-0199',
            url: 'https://example.com/keystone-tyres/support'
        });

        // Linked RelatedResource EPD -> subjectOf (NOT broken hasCertification)
        expect(Array.isArray(product.subjectOf)).toBe(true);
        const epdDoc = product.subjectOf.find(d => d.url === 'https://example.com/keystone-tyres/docs/epd-ks-c1-2055517.pdf');
        expect(epdDoc).toEqual({
            '@type': 'DigitalDocument',
            name: 'Verified Product EPD - Keystone AllSeason Passenger Tyre C1',
            url: 'https://example.com/keystone-tyres/docs/epd-ks-c1-2055517.pdf',
            encodingFormat: 'application/pdf',
            inLanguage: 'en'
        });

        // EPREL registration + material content certification BOTH present (merge, not overwrite)
        expect(Array.isArray(product.hasCertification)).toBe(true);
        expect(product.hasCertification.some(c => c.name === 'Environmental Product Declaration')).toBe(false);

        const eprelCert = product.hasCertification.find(c => c.name === 'EPREL Registration');
        expect(eprelCert).toEqual({
            '@type': 'Certification',
            name: 'EPREL Registration',
            certificationIdentification: '9001234',
            url: 'https://example.com/eprel/qr/9001234',
            issuedBy: {
                '@type': 'Organization',
                name: 'European Product Registry for Energy Labelling (EPREL)'
            },
            validFrom: '2026-02-01'
        });

        const isccCert = product.hasCertification.find(c => c.certificationIdentification === 'ISCC-PLUS-CERT-DE-2026-00419');
        expect(isccCert).toEqual({
            '@type': 'Certification',
            name: 'ISCC PLUS Circular Carbon Black Certificate',
            certificationIdentification: 'ISCC-PLUS-CERT-DE-2026-00419',
            url: 'https://example.com/certs/iscc/2026-00419',
            issuedBy: {
                '@type': 'Organization',
                name: 'Keystone Example Certification Body GmbH'
            },
            validFrom: '2026-01-01',
            expires: '2027-01-01'
        });

        // SubjectOf documents: EPREL label/PIS/icon, DoC, safeUseInstructions, cert PDF
        const subjectUrls = product.subjectOf.map(d => d.url);
        expect(subjectUrls).toContain('https://example.com/eprel/labels/tyres/Label_9001234.svg');
        expect(subjectUrls).toContain('https://example.com/eprel/fiches/tyres/Fiche_9001234_EN.pdf');
        expect(subjectUrls).toContain('https://example.com/eprel/assets/images/label/thumbnails/tyres/B.svg');
        expect(subjectUrls).toContain('https://example.com/keystone-tyres/docs/doc-ks-c1-2055517.pdf');
        expect(subjectUrls).toContain('https://example.com/keystone-tyres/docs/safe-use-c1.pdf');
        expect(subjectUrls).toContain('https://example.com/certs/iscc/2026-00419.pdf');

        // Public Tyre PropertyValues
        const findProp = (name) => product.additionalProperty?.find(p => p.name === name);
        expect(findProp('Tyre Aspect Ratio')).toEqual({ '@type': 'PropertyValue', name: 'Tyre Aspect Ratio', value: 55, unitText: '%' });
        expect(findProp('Tyre Rim Diameter')).toEqual({ '@type': 'PropertyValue', name: 'Tyre Rim Diameter', value: 17, unitText: 'in' });
        expect(findProp('Tyre Load Capacity Index (Single)')?.value).toBe(95);
        expect(findProp('Tyre Speed Category Symbol')?.value).toBe('V');
        expect(findProp('Tyre Load Capacity Indicator')?.value).toBe('XL');
        expect(findProp('Tyre Fuel Efficiency Class')?.value).toBe('B');
        expect(findProp('Tyre Wet Grip Class')?.value).toBe('A');
        expect(findProp('Tyre External Rolling Noise Class')?.value).toBe('B');
        expect(findProp('Tyre Declared External Rolling Noise')).toEqual({
            '@type': 'PropertyValue',
            name: 'Tyre Declared External Rolling Noise',
            value: 70,
            unitText: 'dB(A)'
        });
        expect(findProp('Severe Snow Tyre')?.value).toBe(true);
        expect(findProp('Ice Grip Tyre')?.value).toBe(false);
        expect(findProp('Mud and Snow (M+S) Tyre')?.value).toBe(true);
        expect(findProp('Tyre Original Equipment Marking')?.value).toBe('OE-K1');
        expect(findProp('Tyre Unrestricted Mobility')?.value).toBe('Self-sealing');
        expect(findProp('Tyre Intended Missions')?.value).toBe('Regional, Winter');
        expect(findProp('Euro 7 Tyre Abrasion Class')?.value).toBe('A');
        expect(findProp('Tyre Retreadable')?.value).toBe(false);
        expect(findProp('Tyre Recycled Share (Carbon black)')).toEqual({
            '@type': 'PropertyValue',
            name: 'Tyre Recycled Share (Carbon black)',
            value: 18,
            unitText: '%'
        });
        expect(findProp('Tyre Bio-Based Share (Elastomer compound)')).toEqual({
            '@type': 'PropertyValue',
            name: 'Tyre Bio-Based Share (Elastomer compound)',
            value: 12,
            unitText: '%'
        });
        expect(findProp('Tyre Allocation Methodology (Carbon black)')?.value).toBe('Mass balance (ISCC PLUS)');

        // STRICT NEGATIVE ASSERTIONS: Zero LegitimateInterestOrAuthority / LegitimateInterest leakage
        const serialized = JSON.stringify(product);
        expect(serialized).not.toContain('0.88');                  // euro7AbrasionIndex
        expect(serialized).not.toContain('24.5');                  // tyreSilicaContent
        expect(serialized).not.toContain('Polyester');             // tyreReinforcementTextileClass
        expect(serialized).not.toContain('Self-sealing butyl');    // tyreRecyclingHindrances
        expect(serialized).not.toContain('Polyurethane acoustic'); // tyreRecyclingHindrances
        expect(serialized).not.toContain('sealant-removal-guide'); // tyreRecyclingHindranceRemovalInstructions
        expect(serialized).not.toContain('PlacedOnMarket');        // tyreLifecycleEvents
        expect(serialized).not.toContain('eddsa-rdfc-2022');       // lifecycle event proof
        expect(serialized).not.toContain('Natural Rubber');        // composition screening flags
        expect(serialized).not.toContain('Bromobutyl');
        expect(serialized).not.toContain('Chlorobutyl');
        expect(serialized).not.toContain('Cadmium');
    });

    test('C3 Tyre example prefers English productName, merges structured EPD with EPREL, maps dual/fitment ratings, and excludes all restricted fields', async () => {
        const tyreC3 = await loadExampleDpp('tyre-c3-dpp-v1.json');
        const distOntologyEntry = path.resolve(
            __dirname,
            `../../dist/spec/ontology/${KEYSTONE_VERSION}/dpp-ontology.jsonld`
        );
        const dictionary = {};
        await buildDictionary(
            [distOntologyEntry],
            loadBuiltOntology,
            customDocumentLoader,
            dictionary,
            KEYSTONE_VERSION
        );

        const result = await transform(tyreC3, {
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        expect(result).toHaveLength(1);
        const product = result[0];

        // Localized productName prefers English over German
        expect(product.name).toBe('Keystone Commercial Truck Tyre 315/80 R22.5 156/150L');
        expect(product.name).not.toContain('Nutzfahrzeugreifen');

        // Direct fields
        expect(product.model).toBe('KS-C3-31580225-156L');
        expect(product.category).toBe('C3');
        expect(product.size).toBe('315/80 R22.5');
        expect(product.width).toEqual({ '@type': 'QuantitativeValue', value: 315, unitCode: 'MMT' });
        expect(product.weight).toEqual({ '@type': 'QuantitativeValue', value: 68.2, unitCode: 'KGM' });

        // Structured EPD AND EPREL Registration BOTH present in hasCertification
        expect(Array.isArray(product.hasCertification)).toBe(true);
        const eprelCert = product.hasCertification.find(c => c.name === 'EPREL Registration');
        const epdCert = product.hasCertification.find(c => c.name === 'Environmental Product Declaration');
        expect(eprelCert).toBeDefined();
        expect(eprelCert.certificationIdentification).toBe('9005678');
        expect(eprelCert.validFrom).toBe('2025-10-01');
        expect(eprelCert.expires).toBe('2029-12-31');

        expect(epdCert).toBeDefined();
        const gwpA1 = epdCert.hasMeasurement?.find(m => m.name === 'Global Warming Potential (a1)');
        expect(gwpA1).toBeDefined();
        expect(gwpA1.value).toBe(210.4);
        expect(gwpA1.unitText).toBe('kg CO₂ eq');

        // Dual & supplementary load/speed ratings and fitment enums
        const findProp = (name) => product.additionalProperty?.find(p => p.name === name);
        expect(findProp('Tyre Load Capacity Index (Single)')?.value).toBe(156);
        expect(findProp('Tyre Load Capacity Index (Dual)')?.value).toBe(150);
        expect(findProp('Tyre Speed Category Symbol')?.value).toBe('L');
        expect(findProp('Tyre Additional Load Capacity Index (Single)')?.value).toBe(154);
        expect(findProp('Tyre Additional Load Capacity Index (Dual)')?.value).toBe(150);
        expect(findProp('Tyre Additional Speed Category Symbol')?.value).toBe('M');
        expect(findProp('Tyre Axle Positions')?.value).toBe('Steer, All-position');
        expect(findProp('Tyre Intended Missions')?.value).toBe('Long-haul, Regional, On/off-road');
        expect(findProp('Tyre Production End Date')?.value).toBe('2028-12-31');
        expect(findProp('Euro 7 Tyre Abrasion Class')?.value).toBe('B');
        expect(findProp('Tyre Retreadable')?.value).toBe(true);

        // STRICT NEGATIVE ASSERTIONS: Zero AuthorityOnly, LegitimateInterestOrAuthority, or LegitimateInterest leakage
        const serialized = JSON.stringify(product);
        // AuthorityOnly (Reg. (EU) 2020/740 Annex VII pt. 2)
        expect(serialized).not.toContain('4.82');                      // rollingResistanceCoefficient
        expect(serialized).not.toContain('1.28');                      // wetGripIndex
        expect(serialized).not.toContain('70.6');                      // tyreMeasuredExternalRollingNoise
        expect(serialized).not.toContain('1.19');                      // snowGripIndex
        expect(serialized).not.toContain('KS-C3-31580225-156L-OEM');   // equivalentTyreTypeIdentifiers
        expect(serialized).not.toContain('msa-vault');                 // testingProtocols / specificPrecautions / parameterCalculations
        // LegitimateInterestOrAuthority
        expect(serialized).not.toContain('0.94');                      // euro7AbrasionIndex
        // LegitimateInterest
        expect(serialized).not.toContain('610');                       // tyreBuffingRadius
        expect(serialized).not.toContain('252');                       // tyreTreadWidth
        expect(serialized).not.toContain('11.5');                      // tyreOptimalBuffingDepth
        expect(serialized).not.toContain('All-steel radial');          // tyreReinforcementTextileClass
        expect(serialized).not.toContain('9.8');                       // tyreSilicaContent
        expect(serialized).not.toContain('RFID');                      // tyreRecyclingHindrances
        expect(serialized).not.toContain('Retreaded');                 // tyreLifecycleState / tyreLifecycleEvents
        expect(serialized).not.toContain('shearography');              // tyreLifecycleEvents notes
        expect(serialized).not.toContain('eddsa-rdfc-2022');           // lifecycle proof

        // Fallback & localized productName test: English preferred over German in language-map payloads,
        // productionDate falls back to tyreProductionStartDate, brand falls back to eprelSupplierOrTrademark,
        // customerCareService falls back to additionalProperty when manufacturer is omitted, and @type inferred from contentSpecificationIds
        const c3Fallback = await loadExampleDpp('tyre-c3-dpp-v1.json');
        c3Fallback.productName = {
            de: 'Keystone Nutzfahrzeugreifen 315/80 R22.5 156/150L',
            en: 'Keystone Commercial Truck Tyre 315/80 R22.5 156/150L'
        };
        delete c3Fallback.manufacturingDate;
        delete c3Fallback.brand;
        delete c3Fallback.manufacturer;
        delete c3Fallback['@type'];

        const fallbackResult = await transform(c3Fallback, {
            profile: 'schema.org',
            documentLoader: customDocumentLoader,
            version: KEYSTONE_VERSION
        }, dictionary);

        const fallbackProduct = fallbackResult[0];
        expect(fallbackProduct['@type']).toBe('Product');
        expect(fallbackProduct.name).toBe('Keystone Commercial Truck Tyre 315/80 R22.5 156/150L');
        expect(fallbackProduct.productionDate).toBe('2025-09-01');
        expect(fallbackProduct.brand).toBe('Keystone');
        const careProp = fallbackProduct.additionalProperty?.find(p => p.name === 'Customer Care Service');
        expect(careProp).toBeDefined();
        expect(careProp.value).toContain('Keystone Fleet Technical Desk');
    });

});
