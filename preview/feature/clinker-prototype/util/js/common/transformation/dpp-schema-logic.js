import * as jsonldEngine from 'jsonld';
import { getSectorSpecId, normalizeSpecUrl } from '../../../../lib/keystone-version.js?v=1798016104091';

// Robustly resolve the jsonld library instance across different environments
let jsonld = jsonldEngine.default || jsonldEngine;

// Search for the object that has the 'expand' method
if (typeof jsonld.expand !== 'function') {
    if (jsonld.default && typeof jsonld.default.expand === 'function') {
        jsonld = jsonld.default;
    } else if (typeof jsonldEngine.expand === 'function') {
        jsonld = jsonldEngine;
    } else if (jsonld.jsonld && typeof jsonld.jsonld.expand === 'function') {
        jsonld = jsonld.jsonld;
    } else if (typeof globalThis.jsonld !== 'undefined' && typeof globalThis.jsonld.expand === 'function') {
        // Fallback for UMD builds in browser that attach to window/globalThis
        jsonld = globalThis.jsonld;
    }
}

import { profile as schemaOrgProfile } from './profiles/schema.org.js?v=1798016104091';
import { profile as ecBatteryProfile } from './profiles/ec-battery.js?v=1798016104091';

const profiles = {
    'schema.org': schemaOrgProfile,
    'ec-battery': ecBatteryProfile,
};

function normalizeExpanded(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) {
        return obj.map(normalizeExpanded);
    }
    const result = {};
    for (const [key, value] of Object.entries(obj)) {
        const normKey = normalizeSpecUrl(key);
        if (normKey === '@id' || normKey === '@type') {
            if (typeof value === 'string') {
                result[normKey] = normalizeSpecUrl(value);
            } else if (Array.isArray(value)) {
                result[normKey] = value.map(v => typeof v === 'string' ? normalizeSpecUrl(v) : normalizeExpanded(v));
            } else {
                result[normKey] = normalizeExpanded(value);
            }
        } else {
            result[normKey] = normalizeExpanded(value);
        }
    }
    return result;
}

/**
 * Extracts a safe relative ontology path from a Keystone owl:imports IRI.
 * Accepts canonical and preview-branch URLs for the target version or v3.
 * Rejects external URLs and path-traversal segments to preserve 100% offline execution.
 * @param {string} importIri
 * @param {string} [version]
 * @returns {string|null}
 */
function resolveKeystoneImportRelPath(importIri, version) {
    if (typeof importIri !== 'string') return null;

    const normalized = importIri.replace(
        /^https:\/\/dpp-keystone\.org\/preview\/(?:(?!\.\.)[A-Za-z0-9._/-])+\/spec\//,
        'https://dpp-keystone.org/spec/'
    );

    const allowedPrefixes = ['https://dpp-keystone.org/spec/ontology/v3/'];
    if (version) {
        allowedPrefixes.unshift(`https://dpp-keystone.org/spec/ontology/${version}/`);
    }

    let relPath = null;
    for (const prefix of allowedPrefixes) {
        if (normalized.startsWith(prefix)) {
            relPath = normalized.slice(prefix.length);
            break;
        }
    }

    if (!relPath) return null;
    if (
        relPath.includes('..') ||
        relPath.startsWith('/') ||
        relPath.includes('\\') ||
        relPath.includes(':')
    ) {
        return null;
    }

    return relPath;
}

/**
 * Builds a flat CURIE prefix map from a JSON-LD @context object or array.
 * @param {object|Array|null} context
 * @returns {Record<string, string>}
 */
function extractPrefixMap(context) {
    const prefixes = {};
    const merge = (ctx) => {
        if (!ctx) return;
        if (Array.isArray(ctx)) {
            ctx.forEach(merge);
            return;
        }
        if (typeof ctx === 'object') {
            for (const [key, val] of Object.entries(ctx)) {
                if (!key.startsWith('@') && typeof val === 'string' && /^(?:https?:\/\/|urn:)/i.test(val)) {
                    prefixes[key] = val;
                }
            }
        }
    };
    merge(context);
    return prefixes;
}

/**
 * Expands a CURIE or full IRI using a prefix map and optional @base.
 * @param {string} term
 * @param {Record<string, string>} prefixes
 * @param {string} [base]
 * @returns {string}
 */
function expandCompactIri(term, prefixes, base) {
    if (typeof term !== 'string' || !term) return term;
    if (/^(?:https?:\/\/|urn:)/i.test(term)) return term;
    const colonIdx = term.indexOf(':');
    if (colonIdx > 0) {
        const prefix = term.slice(0, colonIdx);
        if (Object.prototype.hasOwnProperty.call(prefixes, prefix)) {
            return prefixes[prefix] + term.slice(colonIdx + 1);
        }
        return term;
    }
    if (base) return `${base}${term}`;
    return term;
}

/**
 * Extracts English (or fallback) label string from a compact or expanded rdfs:label value.
 * @param {*} rawLabel
 * @param {string} fallback
 * @returns {string}
 */
function extractEnglishLabel(rawLabel, fallback) {
    if (!rawLabel) return fallback;
    if (typeof rawLabel === 'string') return rawLabel;
    const arr = Array.isArray(rawLabel) ? rawLabel : [rawLabel];
    const en = arr.find(l => l && typeof l === 'object' && l['@language'] === 'en' && l['@value'] !== undefined);
    if (en) return en['@value'];
    const first = arr[0];
    if (typeof first === 'string') return first;
    if (first && typeof first === 'object' && first['@value'] !== undefined) return first['@value'];
    return fallback;
}

/**
 * Parses ontology files to build a dictionary of indicator metadata.
 * Recursively follows local/Keystone owl:imports while ignoring external URIs.
 * Uses direct @context CURIE expansion on @graph ontologies to avoid expanding
 * 24-language comments/sources via jsonld.expand during server cold starts.
 * @param {string[]} ontologyPaths - An array of paths or URLs to ontology files.
 * @param {Function} loader - An async function that takes a path and returns the JSON content.
 * @param {Function} documentLoader - The JSON-LD document loader.
 * @param {object} dictionary - The dictionary object to populate.
 * @param {string} [version] - The Keystone specification version (e.g., 'v3').
 */
export async function buildDictionary(ontologyPaths, loader, documentLoader, dictionary, version) {
    if (Object.keys(dictionary).length > 0) return;

    const termsBase = `https://dpp-keystone.org/spec/${version}/terms#`;
    const unitBase = `https://dpp-keystone.org/spec/${version}/terms/unit#`;
    const normalizeUnitId = (rawId) => {
        const norm = normalizeSpecUrl(rawId);
        if (typeof norm === 'string' && norm.startsWith('dppk-unit:')) {
            return `${unitBase}${norm.slice('dppk-unit:'.length)}`;
        }
        return norm;
    };

    const unitMap = {};
    const pendingUnits = [];
    const visited = new Set();
    const queue = [];

    for (const ontologyPath of ontologyPaths) {
        if (typeof ontologyPath !== 'string') continue;
        const lastSep = Math.max(ontologyPath.lastIndexOf('/'), ontologyPath.lastIndexOf('\\'));
        const baseDir = lastSep >= 0 ? ontologyPath.slice(0, lastSep + 1) : '';
        queue.push({ path: ontologyPath, baseDir, isImport: false });
    }

    const recordUnitAndIndicator = (rawId, unitSymbolVal, unitEntry, rawLabel, prefixes, base) => {
        const id = normalizeSpecUrl(rawId);
        if (!id) return;
        if (unitSymbolVal !== undefined) {
            unitMap[normalizeUnitId(id)] = unitSymbolVal;
        }
        if (unitEntry) {
            const label = extractEnglishLabel(rawLabel, id);
            let unitStr = typeof unitEntry === 'string' ? undefined : unitEntry['@value'];
            let unitId = null;
            if (unitStr === undefined) {
                const rawUnitId = typeof unitEntry === 'string' ? unitEntry : unitEntry['@id'];
                if (rawUnitId) {
                    unitId = normalizeUnitId(prefixes ? expandCompactIri(rawUnitId, prefixes, base) : rawUnitId);
                    if (unitMap[unitId]) {
                        unitStr = unitMap[unitId];
                    } else {
                        pendingUnits.push({ id, unitId });
                        const parts = unitId.split('#');
                        unitStr = parts[parts.length - 1];
                    }
                }
            }
            dictionary[id] = {
                unit: unitStr,
                label: label
            };
        }
    };

    while (queue.length > 0) {
        const { path: currentPath, baseDir, isImport } = queue.shift();
        if (visited.has(currentPath)) continue;
        visited.add(currentPath);

        let ontology;
        try {
            ontology = await loader(currentPath);
        } catch (err) {
            if (isImport) continue;
            throw err;
        }
        if (!ontology || typeof ontology !== 'object') continue;

        const rawImports =
            ontology['owl:imports'] ??
            ontology['http://www.w3.org/2002/07/owl#imports'];
        const importList = Array.isArray(rawImports) ? rawImports : (rawImports ? [rawImports] : []);
        for (const entry of importList) {
            const importIri = typeof entry === 'string' ? entry : (entry?.['@id'] || entry?.['@value']);
            const relPath = resolveKeystoneImportRelPath(importIri, version);
            if (!relPath) continue;
            const resolvedPath = `${baseDir}${relPath}`;
            if (!visited.has(resolvedPath)) {
                queue.push({ path: resolvedPath, baseDir, isImport: true });
            }
        }

        // Fast path: standard compact JSON-LD ontology with @graph (or header-only owl:imports file)
        if (Array.isArray(ontology['@graph']) || importList.length > 0) {
            const graphNodes = Array.isArray(ontology['@graph']) ? ontology['@graph'] : [];
            if (graphNodes.length === 0) continue;

            const prefixes = extractPrefixMap(ontology['@context']);
            const base = typeof ontology['@context']?.['@base'] === 'string' ? ontology['@context']['@base'] : undefined;

            for (const node of graphNodes) {
                if (!node || typeof node !== 'object' || !node['@id']) continue;
                const id = expandCompactIri(node['@id'], prefixes, base);

                const rawUnitSymbol = node['dppk:unitSymbol'] ?? node[`${termsBase}unitSymbol`];
                let unitSymbolVal;
                if (typeof rawUnitSymbol === 'string') {
                    unitSymbolVal = rawUnitSymbol;
                } else if (Array.isArray(rawUnitSymbol) && rawUnitSymbol[0]) {
                    unitSymbolVal = typeof rawUnitSymbol[0] === 'string' ? rawUnitSymbol[0] : rawUnitSymbol[0]['@value'];
                } else if (rawUnitSymbol && typeof rawUnitSymbol === 'object') {
                    unitSymbolVal = rawUnitSymbol['@value'];
                }

                const rawUnit = node['dppk:unit'] ?? node[`${termsBase}unit`];
                const unitEntry = Array.isArray(rawUnit) ? rawUnit[0] : rawUnit;
                const rawLabel = node['rdfs:label'] ?? node['http://www.w3.org/2000/01/rdf-schema#label'];

                recordUnitAndIndicator(id, unitSymbolVal, unitEntry, rawLabel, prefixes, base);
            }
            continue;
        }

        // Fallback for non-@graph JSON-LD documents
        let expanded;
        try {
            const rawExpanded = await jsonld.expand(ontology, { documentLoader });
            expanded = normalizeExpanded(rawExpanded);
        } catch (err) {
            if (isImport) continue;
            throw err;
        }

        const nodes = expanded[0]?.['@graph'] || expanded;
        nodes.forEach(node => {
            const id = node['@id'];
            const unitSymbolArr = node[`${termsBase}unitSymbol`];
            const unitSymbolVal = unitSymbolArr?.[0]?.['@value'];
            const unitArr = node[`${termsBase}unit`];
            const labelArr = node['http://www.w3.org/2000/01/rdf-schema#label'];
            recordUnitAndIndicator(id, unitSymbolVal, unitArr?.[0], labelArr, null, null);
        });
    }

    // Second pass to resolve units that were parsed before their Unit node was loaded
    pendingUnits.forEach(({ id, unitId }) => {
        if (unitMap[unitId] && dictionary[id]) {
            dictionary[id].unit = unitMap[unitId];
        }
    });
}

/**
 * A generic transformation engine for DPP data.
 * @param {object} dpp - The raw DPP JSON-LD document.
 * @param {object} options - The transformation options.
 * @param {string} options.profile - The name of the target profile to use (e.g., 'schema.org').
 * @param {Function} options.documentLoader - The JSON-LD document loader.
 * @param {object} dictionary - The dictionary of indicator metadata.
 * @returns {Promise<Array>} A promise that resolves to an array of transformed objects.
 */
export async function transform(dpp, options, dictionary) {
    const { profile: profileName, documentLoader, version } = options;
    const termsBase = `https://dpp-keystone.org/spec/${version}/terms#`;

    // --- Start: Type Inference Logic ---
    const specIdToType = {
        'draft_construction_specification_id': `${termsBase}ConstructionProduct`,
        [getSectorSpecId('cement', version)]: `${termsBase.replace('#', '/cement#')}CementProduct`,
        [getSectorSpecId('cement-constituents', version)]: `${termsBase.replace('#', '/cement#')}CementProduct`,
        'draft_battery_specification_id': `${termsBase}BatteryProduct`,
        [getSectorSpecId('battery-ev', version)]: `${termsBase}BatteryProduct`,
        [getSectorSpecId('battery-lmv', version)]: `${termsBase}BatteryProduct`,
        [getSectorSpecId('battery-industrial', version)]: `${termsBase}BatteryProduct`,
        'draft_electronics_specification_id': `${termsBase}ElectronicDevice`,
        'draft_textile_espr_specification_id': `${termsBase}TextileProduct`,
        'draft_iron_and_steel_specification_id': `${termsBase}IronSteelProduct`,
        [getSectorSpecId('tyre', version)]: `https://dpp-keystone.org/spec/${version}/terms/tyre#Tyre`
    };
    const DPP_BASE_TYPE = `${termsBase}DigitalProductPassport`;

    // Ensure dpp['@type'] is an array and contains the base DPP type.
    // This allows data providers to omit the @type property if a contentSpecificationId is present.
    if (!dpp['@type']) {
        dpp['@type'] = [];
    } else if (!Array.isArray(dpp['@type'])) {
        dpp['@type'] = [dpp['@type']];
    }
    if (!dpp['@type'].includes(DPP_BASE_TYPE)) {
        dpp['@type'].push(DPP_BASE_TYPE);
    }
    
    // Infer sector-specific types from contentSpecificationIds
    if (Array.isArray(dpp.contentSpecificationIds)) {
        for (const id of dpp.contentSpecificationIds) {
            if (specIdToType[id] && !dpp['@type'].includes(specIdToType[id])) {
                dpp['@type'].push(specIdToType[id]);
            }
        }
    }
    // --- End: Type Inference Logic ---

    const profile = profiles[profileName];
    if (!profile) {
        throw new Error(`Transformation profile "${profileName}" not found.`);
    }

    const rawExpanded = await jsonld.expand(dpp, { documentLoader });
    const expanded = normalizeExpanded(rawExpanded);

    const rootNode = expanded.find(n => {
        if (!n['@type']) return false;
        const types = Array.isArray(n['@type']) ? n['@type'] : [n['@type']];
        return types.includes(DPP_BASE_TYPE);
    });
    if (!rootNode) {
        throw new Error("Could not find the main DigitalProductPassport node in the expanded graph.");
    }
    
    let results = [];
    for (const transformation of profile.transformations) {
        const sourceUri = transformation.source.startsWith('http') ? transformation.source : `${termsBase}${transformation.source}`;
        const sourceData = rootNode[sourceUri]?.[0];
        if (sourceData) {
            const transformedData = transformation.transformer(sourceData, dictionary, rootNode, version, dpp);
            results = results.concat(transformedData);
        }
    }

    return results;
}
