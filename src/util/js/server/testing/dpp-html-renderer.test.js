/**
 * @jest-environment jsdom
 */

import { jest } from '@jest/globals';
import { getDisplayLabel, renderProductPage } from '../../common/rendering/dpp-html-renderer.js';

describe('DPP HTML Renderer - Pure Localization', () => {
    const mockOntologyMap = new Map([
        ['productName', {
            label: { en: 'Product Name', de: 'Produktname', fr: 'Nom du Produit' }
        }],
        ['dppStatus', {
            label: { en: 'Passport Status', de: 'Pass-Status', fr: 'Statut du Passeport' }
        }],
        ['batteryCapacity', {
            label: { en: 'Battery Capacity', de: 'Batteriekapazität' },
            unit: 'Ah'
        }],
        ['wetGripIndex', {
            label: { en: 'Wet Grip Index', de: 'Nasshaftungsindex' },
            unit: 'unitless'
        }]
    ]);

    describe('getDisplayLabel pure rules', () => {
        it('Case 1: should return key exactly when no label is set in ontologyMap', () => {
            expect(getDisplayLabel('a1', mockOntologyMap, 'de')).toBe('a1');
            expect(getDisplayLabel('gwp', mockOntologyMap, 'fr')).toBe('gwp');
        });

        it('Case 2: should default to English label when target language is missing', () => {
            expect(getDisplayLabel('batteryCapacity', mockOntologyMap, 'fr')).toBe('Battery Capacity');
        });

        it('Case 3: should use label in target language when available', () => {
            expect(getDisplayLabel('productName', mockOntologyMap, 'de')).toBe('Produktname');
            expect(getDisplayLabel('productName', mockOntologyMap, 'fr')).toBe('Nom du Produit');
        });

        it('Case 4: should sanitize unsafe or malformed language tags back to English', () => {
            expect(getDisplayLabel('productName', mockOntologyMap, '__proto__')).toBe('Product Name');
            expect(getDisplayLabel('productName', mockOntologyMap, 'constructor')).toBe('Product Name');
            expect(getDisplayLabel('productName', mockOntologyMap, '../de')).toBe('Product Name');
            expect(getDisplayLabel('productName', mockOntologyMap, '')).toBe('Product Name');
        });
    });

    describe('renderProductPage pure localization', () => {
        const mockDpp = {
            digitalProductPassportId: 'urn:uuid:123',
            dppStatus: 'Active',
            productName: 'Test Phone',
            batteryCapacity: 4500,
            wetGripIndex: 1.42
        };

        it('should render translated labels across metadata and attributes without modifying unmapped shorthand keys', () => {
            const html = renderProductPage({
                dppData: mockDpp,
                ontologyMap: mockOntologyMap,
                language: 'de'
            });

            expect(html).toContain('Pass-Status');
            expect(html).toContain('Batteriekapazität');
            expect(html).toContain('4500 Ah');
            expect(html).not.toContain('Passport Status');
        });

        it('should omit the literal "unitless" suffix while appending physical units', () => {
            const html = renderProductPage({
                dppData: mockDpp,
                ontologyMap: mockOntologyMap,
                language: 'en'
            });

            expect(html).toContain('4500 Ah');
            expect(html).toContain('1.42');
            expect(html).not.toContain('1.42 unitless');
        });
    });

    describe('renderProductPage productName resolution & hero title', () => {
        it('should use the plain string productName when no language map is provided', () => {
            const html = renderProductPage({
                dppData: {
                    digitalProductPassportId: 'urn:uuid:plain',
                    productName: 'Keystone AllSeason Tyre'
                }
            });

            expect(html).toContain('<title>Keystone AllSeason Tyre - Digital Product Passport</title>');
            expect(html).toContain('<h1>Keystone AllSeason Tyre</h1>');
        });

        it('should select the requested language from a localized productName map', () => {
            const html = renderProductPage({
                dppData: {
                    digitalProductPassportId: 'urn:uuid:loc',
                    productName: {
                        en: 'Keystone Commercial Tyre',
                        de: 'Keystone Nutzfahrzeugreifen'
                    }
                },
                language: 'de'
            });

            expect(html).toContain('<title>Keystone Nutzfahrzeugreifen - Digital Product Passport</title>');
            expect(html).toContain('<h1>Keystone Nutzfahrzeugreifen</h1>');
            expect(html).not.toContain('[object Object]');
        });

        it('should match BCP-47 base language subtag (e.g. de-DE -> de) before falling back to English', () => {
            const html = renderProductPage({
                dppData: {
                    digitalProductPassportId: 'urn:uuid:subtag',
                    productName: {
                        en: 'Keystone Commercial Tyre',
                        de: 'Keystone Nutzfahrzeugreifen'
                    }
                },
                language: 'de-DE'
            });

            expect(html).toContain('<title>Keystone Nutzfahrzeugreifen - Digital Product Passport</title>');
            expect(html).toContain('<h1>Keystone Nutzfahrzeugreifen</h1>');
        });

        it('should default to English when no language is specified or when target language is missing', () => {
            const dpp = {
                digitalProductPassportId: 'urn:uuid:en-fallback',
                productName: {
                    en: 'Keystone Commercial Tyre',
                    de: 'Keystone Nutzfahrzeugreifen'
                }
            };

            const defaultHtml = renderProductPage({ dppData: dpp });
            expect(defaultHtml).toContain('<title>Keystone Commercial Tyre - Digital Product Passport</title>');

            const missingLangHtml = renderProductPage({ dppData: dpp, language: 'fr' });
            expect(missingLangHtml).toContain('<title>Keystone Commercial Tyre - Digital Product Passport</title>');
            expect(missingLangHtml).toContain('<h1>Keystone Commercial Tyre</h1>');
        });

        it('should fall back to the only available language when English is absent from the productName map', () => {
            const html = renderProductPage({
                dppData: {
                    digitalProductPassportId: 'urn:uuid:only-lang',
                    productName: {
                        it: 'Pneumatico Commerciale Keystone'
                    }
                },
                language: 'fr'
            });

            expect(html).toContain('<title>Pneumatico Commerciale Keystone - Digital Product Passport</title>');
            expect(html).toContain('<h1>Pneumatico Commerciale Keystone</h1>');
        });

        it('should fall back to Untitled Product and Digital Product Passport when productName is missing or empty', () => {
            const html = renderProductPage({
                dppData: {
                    digitalProductPassportId: 'urn:uuid:empty',
                    productName: { en: '   ' }
                }
            });

            expect(html).toContain('<title>Untitled Product - Digital Product Passport</title>');
            expect(html).toContain('<h1>Digital Product Passport</h1>');
        });

        it('should prefer brand + model over productName for hero heading while keeping productName in <title>', () => {
            const html = renderProductPage({
                dppData: {
                    digitalProductPassportId: 'urn:uuid:brand-model',
                    brand: 'Keystone',
                    model: 'KS-C1-205',
                    productName: { en: 'Keystone AllSeason Passenger Tyre' }
                }
            });

            expect(html).toContain('<title>Keystone AllSeason Passenger Tyre - Digital Product Passport</title>');
            expect(html).toContain('<h1>Keystone KS-C1-205</h1>');
        });

        it('should use the resolved localized productName for image alt fallback and escape HTML special characters', () => {
            const html = renderProductPage({
                dppData: {
                    digitalProductPassportId: 'urn:uuid:xss',
                    productName: { en: 'Keystone <script>alert(1)</script> Tyre' },
                    image: [
                        { url: '/spec/examples/images/tyre.jpg' },
                        { url: 'javascript:alert(2)', resourceTitle: 'Bad Link' }
                    ]
                },
                jsonLd: '{"name":"</script><img src=x>"}'
            });

            expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
            expect(html).not.toContain('<script>alert(1)</script>');
            expect(html).not.toContain('javascript:alert(2)');
            expect(html).not.toContain('</script><img src=x>');
            expect(html).toContain('\\u003c/script>');
        });
    });
});
