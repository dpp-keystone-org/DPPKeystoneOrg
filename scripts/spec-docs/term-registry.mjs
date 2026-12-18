/**
 * @file term-registry.mjs
 * @description Unified ontology Term Registry, path resolver, term classifier,
 * JSON-LD context reverse-indexer, and cross-reference graph builder for
 * Schema.org-style DPP Keystone term documentation.
 *
 * Implements Contracts 1, 2, and 4 of
 * `designs/2026-12-10-schema-org-style-term-documentation.md`.
 */
import { readdir, readFile } from 'fs/promises';
import { join, relative } from 'path';
import { parse as jsoncParse } from 'jsonc-parser';
import { KEYSTONE_VERSION } from '../../src/lib/keystone-version.js';

export const STANDARD_PREFIX_MAP = Object.freeze({
    rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
    rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
    owl: 'http://www.w3.org/2002/07/owl#',
    xsd: 'http://www.w3.org/2001/XMLSchema#',
    schema: 'https://schema.org/',
    gs1: 'https://ref.gs1.org/voc/',
    skos: 'http://www.w3.org/2004/02/skos/core#',
    dcterms: 'http://purl.org/dc/terms/',
    unece: 'https://vocabulary.uncefact.org/',
    qudt: 'http://qudt.org/schema/qudt/',
    sec: 'https://w3id.org/security#',
    eudpp: 'https://w3id.org/eudpp/',
    cencpr: 'urn:cen:cpr:'
});

const DPPK_CURIE_REGEX = /^dppk(?:-([A-Za-z0-9_-]+))?:(.+)$/;
const DPPK_IRI_REGEX = /^https:\/\/dpp-keystone\.org(?:\/preview\/.+?)?\/spec\/(?:[^/]+\/)?terms(?:\/([A-Za-z0-9_-]+))?#(.+)$/;
const LEGACY_DPPK_IRI_REGEX = /^https?:\/\/(?:keystone\.dpp\.org|keystone\.digitalproductpassport\.org)\/keystone\/ontology\/[^/]+\/(.+)$/;
const LEGACY_CORE_ONTOLOGY_IRI_REGEX = /^https:\/\/dpp-keystone\.org(?:\/preview\/.+?)?\/spec\/ontology\/[^/]+\/core#(.+)$/;

export const PROPERTY_KINDS = Object.freeze(new Set([
    'ObjectProperty',
    'DatatypeProperty',
    'AnnotationProperty',
    'Property'
]));

export const CLASS_KINDS = Object.freeze(new Set([
    'Class',
    'EnumerationClass',
    'Datatype'
]));

const HANDLED_NODE_KEYS = new Set([
    '@id',
    '@type',
    'rdf:type',
    'rdfs:label',
    'rdfs:comment',
    'owl:deprecated',
    'rdfs:domain',
    'schema:domainIncludes',
    'rdfs:range',
    'schema:rangeIncludes',
    'rdfs:subClassOf',
    'rdfs:subPropertyOf',
    'owl:equivalentClass',
    'owl:equivalentProperty',
    'owl:inverseOf',
    'owl:sameAs',
    'owl:oneOf',
    'dppk:unit',
    'dppk:unitSymbol',
    'dppk:visibility',
    'dppk:governedBy',
    'dcterms:source',
    'skos:exactMatch',
    'skos:closeMatch',
    'skos:broadMatch',
    'skos:narrowMatch',
    'skos:relatedMatch',
    'rdfs:seeAlso'
]);

/**
 * Extracts English default text and full raw language-tagged array from a JSON-LD text value.
 * @param {string|object|Array|null|undefined} value
 * @param {string} [fallback='']
 * @returns {{ text: string, raw: Array<{ '@language': string, '@value': string }> | null }}
 */
export function extractI18nText(value, fallback = '') {
    if (value == null) {
        return { text: fallback, raw: null };
    }
    if (typeof value === 'string') {
        return { text: value, raw: [{ '@language': 'en', '@value': value }] };
    }
    if (Array.isArray(value)) {
        const langEntries = value.filter(
            (item) => item && typeof item === 'object' && typeof item['@value'] === 'string'
        );
        if (langEntries.length > 0) {
            const en = langEntries.find((l) => l['@language'] === 'en');
            return {
                text: en ? en['@value'] : langEntries[0]['@value'],
                raw: langEntries
            };
        }
        if (value.length > 0 && typeof value[0] === 'string') {
            return { text: value[0], raw: [{ '@language': 'en', '@value': value[0] }] };
        }
        return { text: fallback, raw: null };
    }
    if (typeof value === 'object') {
        if (typeof value['@value'] === 'string') {
            const entry = value['@language']
                ? value
                : { '@language': 'en', '@value': value['@value'] };
            return { text: value['@value'], raw: [entry] };
        }
        if (typeof value['@id'] === 'string') {
            return { text: fallback || value['@id'], raw: null };
        }
    }
    return { text: fallback || String(value), raw: null };
}

/**
 * Resolves a Keystone term CURIE or full IRI into canonical path and namespace metadata.
 * Returns `null` for non-Keystone terms (e.g. `schema:Product`, `xsd:string`, `dppkfoo:Bar`).
 *
 * @param {string} termId
 * @param {Record<string, string>} [context={}]
 * @param {string} [version=KEYSTONE_VERSION]
 * @returns {{ curie: string, canonicalIri: string, namespace: string, localName: string, relativeOutputPath: string } | null}
 */
export function resolveTermPathInfo(termId, context = {}, version = KEYSTONE_VERSION) {
    if (typeof termId !== 'string' || !termId.trim()) return null;
    const trimmed = termId.trim().replace(/\{\{VERSION\}\}/g, version);

    // 1. Direct CURIE match: dppk:LocalName or dppk-<ns>:LocalName
    const curieMatch = trimmed.match(DPPK_CURIE_REGEX);
    if (curieMatch) {
        const ns = curieMatch[1] || '';
        const localName = curieMatch[2];
        const curie = ns ? `dppk-${ns}:${localName}` : `dppk:${localName}`;
        const canonicalIri = ns
            ? `https://dpp-keystone.org/spec/${version}/terms/${ns}#${localName}`
            : `https://dpp-keystone.org/spec/${version}/terms#${localName}`;
        const relativeOutputPath = ns ? `${ns}/${localName}.html` : `${localName}.html`;
        return { curie, canonicalIri, namespace: ns, localName, relativeOutputPath };
    }

    // 2. Canonical or preview Keystone term IRI
    const iriMatch = trimmed.match(DPPK_IRI_REGEX);
    if (iriMatch) {
        const ns = iriMatch[1] || '';
        const localName = iriMatch[2];
        const curie = ns ? `dppk-${ns}:${localName}` : `dppk:${localName}`;
        const canonicalIri = ns
            ? `https://dpp-keystone.org/spec/${version}/terms/${ns}#${localName}`
            : `https://dpp-keystone.org/spec/${version}/terms#${localName}`;
        const relativeOutputPath = ns ? `${ns}/${localName}.html` : `${localName}.html`;
        return { curie, canonicalIri, namespace: ns, localName, relativeOutputPath };
    }

    // 3. Legacy Keystone IRIs (core/Identifier.jsonld & sectors/EUApparelSizeSystem.jsonld)
    const legacyMatch = trimmed.match(LEGACY_DPPK_IRI_REGEX) || trimmed.match(LEGACY_CORE_ONTOLOGY_IRI_REGEX);
    if (legacyMatch) {
        const localName = legacyMatch[1];
        return {
            curie: `dppk:${localName}`,
            canonicalIri: `https://dpp-keystone.org/spec/${version}/terms#${localName}`,
            namespace: '',
            localName,
            relativeOutputPath: `${localName}.html`
        };
    }

    // 4. Custom prefix in local context that expands to a Keystone terms IRI
    if (trimmed.includes(':') && !trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('urn:')) {
        const colonIdx = trimmed.indexOf(':');
        const prefix = trimmed.slice(0, colonIdx);
        const local = trimmed.slice(colonIdx + 1);
        const base = context && typeof context[prefix] === 'string'
            ? context[prefix].replace(/\{\{VERSION\}\}/g, version)
            : null;
        if (base) {
            return resolveTermPathInfo(`${base}${local}`, {}, version);
        }
    }

    return null;
}

/**
 * Classifies an ontology node's `@type` array into a single canonical TermKind.
 *
 * @param {string|string[]|null|undefined} types
 * @param {object} [node={}]
 * @returns {'Class'|'EnumerationClass'|'ObjectProperty'|'DatatypeProperty'|'AnnotationProperty'|'Property'|'Unit'|'EnumerationMember'|'NamedIndividual'}
 */
export function classifyTermKind(types, node = {}) {
    const typeList = (Array.isArray(types) ? types : (types ? [types] : []))
        .map((t) => (typeof t === 'object' && t !== null ? t['@id'] : t))
        .filter((t) => typeof t === 'string');

    // Properties take precedence (a property may carry marker types alongside its OWL property type)
    if (typeList.includes('owl:ObjectProperty')) return 'ObjectProperty';
    if (typeList.includes('owl:DatatypeProperty')) return 'DatatypeProperty';
    if (typeList.includes('owl:AnnotationProperty')) return 'AnnotationProperty';
    if (typeList.includes('rdf:Property')) return 'Property';

    // Datatypes (e.g. dppk:KgWeightLiteral, dppk:MetersLengthLiteral)
    if (typeList.includes('rdfs:Datatype')) return 'Datatype';

    // Classes (distinguishing owl:oneOf Enumeration Classes)
    if (typeList.includes('rdfs:Class') || typeList.includes('owl:Class')) {
        const oneOfItems = extractOneOfIds(node?.['owl:oneOf']);
        return oneOfItems.length > 0 ? 'EnumerationClass' : 'Class';
    }

    // Units
    if (typeList.includes('dppk:Unit')) return 'Unit';

    // Enumeration values / individuals typed by a dppk* class
    if (typeList.some((t) => DPPK_CURIE_REGEX.test(t) || DPPK_IRI_REGEX.test(t))) {
        return 'EnumerationMember';
    }

    return 'NamedIndividual';
}

/**
 * Checks whether a TermKind represents a property.
 * @param {string} kind
 * @returns {boolean}
 */
export function isPropertyKind(kind) {
    return PROPERTY_KINDS.has(kind);
}

/**
 * Checks whether a TermKind represents a class.
 * @param {string} kind
 * @returns {boolean}
 */
export function isClassKind(kind) {
    return CLASS_KINDS.has(kind);
}

/**
 * Expands a CURIE using the provided context map and standard fallback prefixes.
 * @param {string} value
 * @param {Record<string, string>} [context={}]
 * @param {string} [version=KEYSTONE_VERSION]
 * @returns {string}
 */
export function expandTermRef(value, context = {}, version = KEYSTONE_VERSION) {
    if (typeof value !== 'string') return '';
    const replaced = value.replace(/\{\{VERSION\}\}/g, version);
    if (replaced.startsWith('http://') || replaced.startsWith('https://') || replaced.startsWith('urn:')) {
        return replaced;
    }
    const colonIdx = replaced.indexOf(':');
    if (colonIdx > 0) {
        const prefix = replaced.slice(0, colonIdx);
        const local = replaced.slice(colonIdx + 1);
        const rawBase = (context && typeof context[prefix] === 'string' ? context[prefix] : null)
            || STANDARD_PREFIX_MAP[prefix];
        if (rawBase) {
            return `${rawBase.replace(/\{\{VERSION\}\}/g, version)}${local}`;
        }
    }
    return replaced;
}

/**
 * Normalizes a term reference value into a canonical CURIE (for Keystone terms)
 * or preserves its CURIE/IRI string (for external terms).
 */
function normalizeRef(rawRef, context, version) {
    if (rawRef == null) return null;
    const id = typeof rawRef === 'object' ? rawRef['@id'] : rawRef;
    if (typeof id !== 'string' || !id.trim()) return null;
    const pathInfo = resolveTermPathInfo(id, context, version);
    if (pathInfo) return pathInfo.curie;
    return id.trim().replace(/\{\{VERSION\}\}/g, version);
}

/**
 * Extracts a deduplicated array of normalized reference strings from a JSON-LD property value.
 */
function extractRefList(value, context, version) {
    if (value == null) return [];
    const items = Array.isArray(value) ? value : [value];
    const result = [];
    for (const item of items) {
        const ref = normalizeRef(item, context, version);
        if (ref && !result.includes(ref)) {
            result.push(ref);
        }
    }
    return result;
}

/**
 * Extracts member IDs from `owl:oneOf` (supporting both direct arrays and `{ '@list': [...] }`).
 */
function extractOneOfIds(oneOfValue, context = {}, version = KEYSTONE_VERSION) {
    if (!oneOfValue) return [];
    const rawList = Array.isArray(oneOfValue)
        ? oneOfValue
        : (Array.isArray(oneOfValue['@list']) ? oneOfValue['@list'] : [oneOfValue]);
    return extractRefList(rawList, context, version);
}

/**
 * Extracts `dppk:governedBy` values as clean strings.
 */
function extractStringList(value) {
    if (value == null) return [];
    const items = Array.isArray(value) ? value : [value];
    const result = [];
    for (const item of items) {
        let str = null;
        if (typeof item === 'string') {
            str = item.trim();
        } else if (item && typeof item === 'object') {
            if (typeof item['@value'] === 'string') str = item['@value'].trim();
            else if (typeof item['@id'] === 'string') str = item['@id'].trim();
        }
        if (str && !result.includes(str)) {
            result.push(str);
        }
    }
    return result;
}

/**
 * Extracts `dcterms:source` entries into normalized `{ id, label }` objects.
 */
function extractSources(value) {
    if (value == null) return [];
    const items = Array.isArray(value) ? value : [value];
    const sources = [];
    for (const item of items) {
        if (typeof item === 'string') {
            const trimmed = item.trim();
            if (!trimmed) continue;
            if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
                sources.push({ id: trimmed, label: null });
            } else {
                sources.push({ id: null, label: extractI18nText(trimmed) });
            }
        } else if (item && typeof item === 'object') {
            if (item['@value'] && !item['@id']) {
                sources.push({ id: null, label: extractI18nText(item) });
            } else {
                const id = typeof item['@id'] === 'string' ? item['@id'].trim() : null;
                const label = item['rdfs:label'] ? extractI18nText(item['rdfs:label']) : null;
                if (id || label) {
                    sources.push({ id, label });
                }
            }
        }
    }
    return sources;
}

function mergeUniqueStrings(target, incoming) {
    for (const val of incoming) {
        if (!target.includes(val)) {
            target.push(val);
        }
    }
}

function mergeI18nText(existing, incoming) {
    const existingCount = existing?.raw?.length || 0;
    const incomingCount = incoming?.raw?.length || 0;
    if (incomingCount > existingCount) return incoming;
    if (!existing?.text && incoming?.text) return incoming;
    return existing;
}

function mergeSources(existing, incoming) {
    const seen = new Set(existing.map((s) => `${s.id || ''}::${s.label?.text || ''}`));
    for (const src of incoming) {
        const key = `${src.id || ''}::${src.label?.text || ''}`;
        if (!seen.has(key)) {
            seen.add(key);
            existing.push(src);
        }
    }
}

/**
 * Recursively collects all `.jsonld` files under a directory.
 * @param {string} dir
 * @returns {Promise<string[]>}
 */
async function collectJsonLdFiles(dir) {
    const files = [];
    async function walk(current) {
        let dirents;
        try {
            dirents = await readdir(current, { withFileTypes: true });
        } catch (err) {
            if (err.code === 'ENOENT') return;
            throw err;
        }
        for (const dirent of dirents) {
            const fullPath = join(current, dirent.name);
            if (dirent.isDirectory()) {
                await walk(fullPath);
            } else if (dirent.isFile() && dirent.name.endsWith('.jsonld')) {
                files.push(fullPath);
            }
        }
    }
    await walk(dir);
    return files.sort();
}

/**
 * Extracts a string prefix map from a JSON-LD `@context` block.
 */
function extractPrefixesFromContext(ctx, version = KEYSTONE_VERSION, acc = {}) {
    if (!ctx) return acc;
    if (Array.isArray(ctx)) {
        for (const item of ctx) {
            extractPrefixesFromContext(item, version, acc);
        }
    } else if (typeof ctx === 'object') {
        for (const [key, val] of Object.entries(ctx)) {
            if (key.startsWith('@')) continue;
            if (typeof val === 'string' && (val.endsWith('#') || val.endsWith('/') || val.endsWith(':'))) {
                acc[key] = val.replace(/\{\{VERSION\}\}/g, version);
            }
        }
    }
    return acc;
}

/**
 * Indexes all JSON-LD context files in `contextDir` and populates `term.contextMappings`
 * across the registry, handling nested scoped `@context` blocks and `{{VERSION}}` expansion.
 *
 * @param {string} contextDir
 * @param {{ byCurie: Map<string, any>, byIri: Map<string, any>, prefixMap: Record<string, string> }} registry
 * @param {string} [version=KEYSTONE_VERSION]
 */
export async function indexContextsIntoRegistry(contextDir, registry, version = KEYSTONE_VERSION) {
    const files = await collectJsonLdFiles(contextDir);
    if (files.length === 0) return;

    const parsedFiles = [];
    for (const file of files) {
        const content = await readFile(file, 'utf-8');
        const data = jsoncParse(content);
        if (!data || !data['@context']) continue;
        extractPrefixesFromContext(data['@context'], version, registry.prefixMap);
        parsedFiles.push({
            file,
            relName: relative(contextDir, file).replace(/\\/g, '/'),
            contextValue: data['@context']
        });
    }

    for (const { relName, contextValue } of parsedFiles) {
        const contextDirName = relName.replace(/\.jsonld$/, '');

        function walkContext(ctx, activePrefixes, pathPrefix = '', parentCurie = null) {
            if (!ctx) return;
            if (Array.isArray(ctx)) {
                const merged = { ...activePrefixes };
                for (const item of ctx) {
                    if (typeof item === 'object' && item !== null) {
                        extractPrefixesFromContext(item, version, merged);
                    }
                }
                for (const item of ctx) {
                    if (typeof item === 'object' && item !== null) {
                        walkContext(item, merged, pathPrefix, parentCurie);
                    }
                }
                return;
            }
            if (typeof ctx !== 'object') return;

            const localPrefixes = { ...activePrefixes };
            extractPrefixesFromContext(ctx, version, localPrefixes);

            for (const [key, val] of Object.entries(ctx)) {
                if (key.startsWith('@')) continue;

                let rawId = null;
                let typeCoercion = null;
                let container = null;
                let nestedContext = null;
                const keywords = {};

                if (typeof val === 'string') {
                    if (val.endsWith('#') || val.endsWith('/') || val.endsWith(':')) continue;
                    if (val.startsWith('@')) continue; // JSON-LD keyword alias (e.g. "type": "@type")
                    rawId = val;
                } else if (val && typeof val === 'object') {
                    if (typeof val['@id'] === 'string') {
                        if (val['@id'].endsWith('#') || val['@id'].endsWith('/') || val['@id'].endsWith(':')) continue;
                        if (!val['@id'].startsWith('@')) {
                            rawId = val['@id'];
                        }
                    }
                    if (typeof val['@type'] === 'string') {
                        typeCoercion = val['@type'];
                    }
                    if (val['@container']) {
                        container = Array.isArray(val['@container'])
                            ? val['@container'].join(', ')
                            : String(val['@container']);
                    }
                    if (val['@context']) {
                        nestedContext = val['@context'];
                    }
                    for (const [kw, kwVal] of Object.entries(val)) {
                        if (!kw.startsWith('@') || kw === '@id' || kw === '@context') continue;
                        keywords[kw] = Array.isArray(kwVal) ? kwVal.join(', ') : kwVal;
                    }
                }

                const jsonPath = pathPrefix ? `${pathPrefix}.${key}` : key;
                let resolvedCurie = null;

                if (rawId) {
                    const expanded = expandTermRef(rawId, localPrefixes, version);
                    const pathInfo = resolveTermPathInfo(expanded, localPrefixes, version)
                        || resolveTermPathInfo(rawId, localPrefixes, version);

                    if (pathInfo) {
                        resolvedCurie = pathInfo.curie;
                    }

                    const term = pathInfo
                        ? (registry.byCurie.get(pathInfo.curie) || registry.byIri.get(pathInfo.canonicalIri))
                        : registry.byIri.get(expanded);

                    if (term) {
                        const mappingKey = `${relName}::${jsonPath}`;
                        if (!term._seenContextMappings.has(mappingKey)) {
                            term._seenContextMappings.add(mappingKey);
                            term.contextMappings.push({
                                contextFile: relName,
                                contextDirName,
                                jsonKey: key,
                                jsonPath,
                                scopedUnder: parentCurie,
                                typeCoercion,
                                container,
                                keywords
                            });
                        }
                    }
                }

                if (nestedContext) {
                    walkContext(nestedContext, localPrefixes, jsonPath, resolvedCurie || parentCurie);
                }
            }
        }

        walkContext(contextValue, { ...STANDARD_PREFIX_MAP, ...registry.prefixMap }, '');
    }

    // Sort context mappings deterministically on each term
    for (const term of registry.byCurie.values()) {
        term.contextMappings.sort((a, b) =>
            a.contextFile.localeCompare(b.contextFile) || a.jsonPath.localeCompare(b.jsonPath)
        );
    }
}

/**
 * Computes root-to-class ancestor chains for Schema.org-style breadcrumbs (cycle-safe).
 * @param {string} curie
 * @param {Map<string, any>} byCurie
 * @param {Set<string>} [visited]
 * @returns {string[][]}
 */
function computeAncestorChains(curie, byCurie, visited = new Set()) {
    if (visited.has(curie)) return [[curie]];
    const term = byCurie.get(curie);
    if (!term) return [[curie]];

    const internalParents = term.subClassOf.filter((parentId) => byCurie.has(parentId) && parentId !== curie);
    if (internalParents.length === 0) {
        return [[curie]];
    }

    const nextVisited = new Set(visited);
    nextVisited.add(curie);

    const chains = [];
    for (const parentId of internalParents) {
        const parentChains = computeAncestorChains(parentId, byCurie, nextVisited);
        for (const chain of parentChains) {
            chains.push([...chain, curie]);
        }
    }
    return chains;
}

/**
 * Populates all reverse and inherited cross-reference fields across the registry.
 */
function buildCrossReferences(registry) {
    const { byCurie } = registry;

    for (const term of byCurie.values()) {
        // Subclasses
        for (const parentId of term.subClassOf) {
            const parent = byCurie.get(parentId);
            if (parent && parent.curie !== term.curie) {
                mergeUniqueStrings(parent.subClasses, [term.curie]);
            }
        }

        // Sub-properties
        for (const parentPropId of term.subPropertyOf) {
            const parentProp = byCurie.get(parentPropId);
            if (parentProp && parentProp.curie !== term.curie) {
                mergeUniqueStrings(parentProp.subProperties, [term.curie]);
            }
        }

        // Direct properties & range backlinks
        if (isPropertyKind(term.kind)) {
            for (const domainId of term.domains) {
                const domainClass = byCurie.get(domainId);
                if (domainClass) {
                    mergeUniqueStrings(domainClass.directProperties, [term.curie]);
                }
            }
            for (const rangeId of term.ranges) {
                const rangeTerm = byCurie.get(rangeId);
                if (rangeTerm) {
                    mergeUniqueStrings(rangeTerm.usedAsRangeBy, [term.curie]);
                }
            }
        }

        // Enumeration members (owl:oneOf)
        for (const memberId of term.oneOf) {
            const member = byCurie.get(memberId);
            if (member) {
                mergeUniqueStrings(member.memberOfEnums, [term.curie]);
            }
        }

        // Typed instances (non-class, non-property nodes pointing via @type to a registered class)
        if (!isClassKind(term.kind) && !isPropertyKind(term.kind)) {
            for (const typeId of term.rdfTypes) {
                const typeClass = byCurie.get(typeId);
                if (typeClass && isClassKind(typeClass.kind)) {
                    mergeUniqueStrings(typeClass.instances, [term.curie]);
                }
            }
        }

        // Generic structural predicate backlinks: any registered Keystone predicate on this term
        // whose value references another registered Keystone term (covers dppk:unit, dppk:visibility,
        // and any future ontology-level annotation/object property without hardcoding).
        const recordPredicateBacklink = (predCurie, targetId) => {
            const targetTerm = byCurie.get(targetId);
            if (!targetTerm || targetTerm.curie === term.curie) return;
            if (!targetTerm.referencedByPredicate[predCurie]) {
                targetTerm.referencedByPredicate[predCurie] = [];
            }
            mergeUniqueStrings(targetTerm.referencedByPredicate[predCurie], [term.curie]);
        };

        const mergedContext = { ...registry.prefixMap, ...term.context };
        for (const [predKey, predVal] of Object.entries(term.rawNode || {})) {
            if (predKey.startsWith('@')) continue;
            const predInfo = resolveTermPathInfo(predKey, mergedContext, registry.version);
            if (!predInfo) continue;
            const predTerm = byCurie.get(predInfo.curie);
            if (!predTerm || !isPropertyKind(predTerm.kind)) continue;

            const targetRefs = extractRefList(predVal, mergedContext, registry.version);
            for (const targetId of targetRefs) {
                recordPredicateBacklink(predTerm.curie, targetId);
            }
        }

        // Preserve explicit unit/visibility hooks in case merged duplicate nodes set them
        if (term.unit) {
            recordPredicateBacklink('dppk:unit', term.unit);
        }
        if (term.visibility) {
            recordPredicateBacklink('dppk:visibility', term.visibility);
        }
    }

    const extractSortLocalName = (curie) => {
        const record = byCurie.get(curie);
        if (record?.localName) return record.localName;
        const sepIdx = Math.max(curie.lastIndexOf(':'), curie.lastIndexOf('#'), curie.lastIndexOf('/'));
        return sepIdx >= 0 ? curie.slice(sepIdx + 1) : curie;
    };
    const compareByLocalName = (a, b) => {
        const cmp = extractSortLocalName(a).toLowerCase().localeCompare(extractSortLocalName(b).toLowerCase());
        return cmp !== 0 ? cmp : a.localeCompare(b);
    };

    // Second pass: sort all reverse-index lists by localName (case-insensitive, Schema.org convention)
    for (const term of byCurie.values()) {
        term.subClasses.sort(compareByLocalName);
        term.directProperties.sort(compareByLocalName);
        term.usedAsRangeBy.sort(compareByLocalName);
        term.instances.sort(compareByLocalName);
        term.subProperties.sort(compareByLocalName);
        term.memberOfEnums.sort(compareByLocalName);
        for (const predCurie of Object.keys(term.referencedByPredicate)) {
            term.referencedByPredicate[predCurie].sort(compareByLocalName);
        }
        term.usedAsUnitBy = term.referencedByPredicate['dppk:unit'] || [];
        term.usedAsVisibilityBy = term.referencedByPredicate['dppk:visibility'] || [];
    }

    // Third pass: ancestor chains + inherited properties for classes,
    // and structurally derived validValueForProperties for individuals/units
    for (const term of byCurie.values()) {
        if (!isClassKind(term.kind) && !isPropertyKind(term.kind)) {
            const owningClassIds = new Set([...term.memberOfEnums, ...term.rdfTypes]);
            for (const clsId of owningClassIds) {
                const cls = byCurie.get(clsId);
                if (cls && isClassKind(cls.kind) && cls.usedAsRangeBy.length > 0) {
                    mergeUniqueStrings(term.validValueForProperties, cls.usedAsRangeBy);
                }
            }
            term.validValueForProperties.sort(compareByLocalName);
        }

        if (isClassKind(term.kind)) {
            term.ancestorChain = computeAncestorChains(term.curie, byCurie);

            // BFS over superclasses (closest ancestor first) to collect inherited properties
            const seenProps = new Set(term.directProperties);
            const visitedAncestors = new Set([term.curie]);
            const queue = [...term.subClassOf.filter((id) => byCurie.has(id))];

            while (queue.length > 0) {
                const ancId = queue.shift();
                if (visitedAncestors.has(ancId)) continue;
                visitedAncestors.add(ancId);

                const anc = byCurie.get(ancId);
                if (!anc) continue;

                const uniqueProps = anc.directProperties
                    .filter((propId) => !seenProps.has(propId))
                    .sort(compareByLocalName);
                if (uniqueProps.length > 0) {
                    uniqueProps.forEach((p) => seenProps.add(p));
                    term.inheritedProperties.push({
                        fromClass: anc.curie,
                        properties: uniqueProps
                    });
                }

                for (const nextParent of anc.subClassOf) {
                    if (byCurie.has(nextParent) && !visitedAncestors.has(nextParent)) {
                        queue.push(nextParent);
                    }
                }
            }
        }
    }
}

/**
 * Parses a single ontology JSON-LD document and registers all Keystone `@graph` terms into `registry`.
 *
 * @param {string} content - Raw JSON/JSONC ontology content
 * @param {{ module: 'core'|'sectors', dirName: string, fileName: string, relativeOntologyPath: string }} fileMeta
 * @param {{ byCurie: Map<string, any>, byIri: Map<string, any>, prefixMap: Record<string, string> }} registry
 * @param {string} [version=KEYSTONE_VERSION]
 */
export function registerOntologyDocument(content, fileMeta, registry, version = KEYSTONE_VERSION) {
    const data = jsoncParse(content);
    if (!data || typeof data !== 'object') return;

    const localContext = extractPrefixesFromContext(data['@context'], version, {});
    Object.assign(registry.prefixMap, localContext);

    const graph = Array.isArray(data['@graph']) ? data['@graph'] : [];
    let ontologyInfo = graph.find((node) => node && node['@type'] === 'owl:Ontology');
    if (!ontologyInfo && data['@type'] === 'owl:Ontology') {
        ontologyInfo = data;
    }

    const moduleRef = {
        module: fileMeta.module,
        dirName: fileMeta.dirName,
        fileName: fileMeta.fileName,
        title: extractI18nText(ontologyInfo?.['dcterms:title'], fileMeta.dirName),
        relativeOntologyPath: fileMeta.relativeOntologyPath
    };

    if (!registry.modules) {
        registry.modules = new Map();
    }
    const rawOntologyId = typeof ontologyInfo?.['@id'] === 'string'
        ? ontologyInfo['@id'].replace(/\{\{VERSION\}\}/g, version)
        : `https://dpp-keystone.org/spec/ontology/${version}/${fileMeta.relativeOntologyPath}`;
    const rawImports = ontologyInfo?.['owl:imports'];
    const importItems = rawImports == null ? [] : (Array.isArray(rawImports) ? rawImports : [rawImports]);
    const imports = [];
    for (const imp of importItems) {
        const impId = typeof imp === 'string' ? imp : (imp && typeof imp === 'object' ? imp['@id'] : null);
        if (typeof impId === 'string' && impId.trim()) {
            const expandedImp = impId.trim().replace(/\{\{VERSION\}\}/g, version);
            if (!imports.includes(expandedImp)) {
                imports.push(expandedImp);
            }
        }
    }
    const moduleRecord = {
        ...moduleRef,
        canonicalIri: rawOntologyId,
        description: extractI18nText(ontologyInfo?.['dcterms:description'] || ontologyInfo?.['rdfs:comment'], ''),
        imports,
        sources: extractSources(ontologyInfo?.['dcterms:source']),
        governedBy: extractStringList(ontologyInfo?.['dppk:governedBy']),
        termCuries: []
    };
    registry.modules.set(fileMeta.relativeOntologyPath, moduleRecord);

    for (const node of graph) {
        if (!node || typeof node !== 'object' || !node['@id']) continue;
        if (typeof node['@id'] !== 'string' || node['@id'].startsWith('_:')) continue;
        if (node['@type'] === 'owl:Ontology') continue;

        const pathInfo = resolveTermPathInfo(node['@id'], localContext, version);
        if (!pathInfo) continue; // Skip non-Keystone external nodes (e.g. dppkfoo:ExternalThing)
        if (pathInfo.localName.toLowerCase() === 'index') {
            throw new Error(`Reserved term localName "${pathInfo.localName}" (${pathInfo.curie}) would overwrite namespace redirect index.html`);
        }
        if (!moduleRecord.termCuries.includes(pathInfo.curie)) {
            moduleRecord.termCuries.push(pathInfo.curie);
        }

        const rawTypes = node['@type'] ?? node['rdf:type'];
        const rdfTypes = extractRefList(rawTypes, localContext, version);
        const oneOf = extractOneOfIds(node['owl:oneOf'], localContext, version);
        const kind = classifyTermKind(rdfTypes, node);
        const deprecated = node['owl:deprecated'] === true || node['owl:deprecated'] === 'true';

        const domains = [
            ...extractRefList(node['rdfs:domain'], localContext, version),
            ...extractRefList(node['schema:domainIncludes'], localContext, version)
        ].filter((val, idx, arr) => arr.indexOf(val) === idx);

        const ranges = [
            ...extractRefList(node['rdfs:range'], localContext, version),
            ...extractRefList(node['schema:rangeIncludes'], localContext, version)
        ].filter((val, idx, arr) => arr.indexOf(val) === idx);

        const unitRefs = extractRefList(node['dppk:unit'], localContext, version);
        const visibilityRefs = extractRefList(node['dppk:visibility'], localContext, version);
        const unitSymbolList = extractStringList(node['dppk:unitSymbol']);

        const extraPredicates = {};
        for (const [key, val] of Object.entries(node)) {
            if (!HANDLED_NODE_KEYS.has(key)) {
                extraPredicates[key] = val;
            }
        }

        const extracted = {
            curie: pathInfo.curie,
            canonicalIri: pathInfo.canonicalIri,
            namespace: pathInfo.namespace,
            localName: pathInfo.localName,
            relativeOutputPath: pathInfo.relativeOutputPath,
            kind,
            rdfTypes,
            isEnumeration: oneOf.length > 0,
            deprecated,
            label: extractI18nText(node['rdfs:label'], pathInfo.localName),
            comment: extractI18nText(node['rdfs:comment'], ''),
            definedInModules: [moduleRef],
            context: { ...localContext },
            rawNode: { ...node },
            domains,
            ranges,
            subClassOf: extractRefList(node['rdfs:subClassOf'], localContext, version),
            subPropertyOf: extractRefList(node['rdfs:subPropertyOf'], localContext, version),
            equivalentClasses: extractRefList(node['owl:equivalentClass'], localContext, version),
            equivalentProperties: extractRefList(node['owl:equivalentProperty'], localContext, version),
            inverseOf: extractRefList(node['owl:inverseOf'], localContext, version),
            sameAs: extractRefList(node['owl:sameAs'], localContext, version),
            oneOf,
            unit: unitRefs[0] || null,
            unitSymbol: unitSymbolList[0] || null,
            visibility: visibilityRefs[0] || null,
            governedBy: extractStringList(node['dppk:governedBy']),
            sources: extractSources(node['dcterms:source']),
            skosMatches: {
                exactMatch: extractRefList(node['skos:exactMatch'], localContext, version),
                closeMatch: extractRefList(node['skos:closeMatch'], localContext, version),
                broadMatch: extractRefList(node['skos:broadMatch'], localContext, version),
                narrowMatch: extractRefList(node['skos:narrowMatch'], localContext, version),
                relatedMatch: extractRefList(node['skos:relatedMatch'], localContext, version)
            },
            seeAlso: extractRefList(node['rdfs:seeAlso'], localContext, version),
            extraPredicates,
            ancestorChain: [],
            subClasses: [],
            directProperties: [],
            inheritedProperties: [],
            usedAsRangeBy: [],
            instances: [],
            subProperties: [],
            memberOfEnums: [],
            validValueForProperties: [],
            referencedByPredicate: {},
            usedAsUnitBy: [],
            usedAsVisibilityBy: [],
            contextMappings: [],
            _seenContextMappings: new Set()
        };

        const existing = registry.byCurie.get(pathInfo.curie);
        if (!existing) {
            registry.byCurie.set(pathInfo.curie, extracted);
            registry.byIri.set(pathInfo.canonicalIri, extracted);
        } else {
            // Merge duplicate @id across modules (Contract 4)
            if (!existing.definedInModules.some((m) => m.relativeOntologyPath === moduleRef.relativeOntologyPath)) {
                existing.definedInModules.push(moduleRef);
            }
            Object.assign(existing.context, localContext);
            mergeUniqueStrings(existing.rdfTypes, extracted.rdfTypes);
            mergeUniqueStrings(existing.domains, extracted.domains);
            mergeUniqueStrings(existing.ranges, extracted.ranges);
            mergeUniqueStrings(existing.subClassOf, extracted.subClassOf);
            mergeUniqueStrings(existing.subPropertyOf, extracted.subPropertyOf);
            mergeUniqueStrings(existing.equivalentClasses, extracted.equivalentClasses);
            mergeUniqueStrings(existing.equivalentProperties, extracted.equivalentProperties);
            mergeUniqueStrings(existing.inverseOf, extracted.inverseOf);
            mergeUniqueStrings(existing.sameAs, extracted.sameAs);
            mergeUniqueStrings(existing.oneOf, extracted.oneOf);
            mergeUniqueStrings(existing.governedBy, extracted.governedBy);
            mergeUniqueStrings(existing.seeAlso, extracted.seeAlso);
            mergeUniqueStrings(existing.skosMatches.exactMatch, extracted.skosMatches.exactMatch);
            mergeUniqueStrings(existing.skosMatches.closeMatch, extracted.skosMatches.closeMatch);
            mergeUniqueStrings(existing.skosMatches.broadMatch, extracted.skosMatches.broadMatch);
            mergeUniqueStrings(existing.skosMatches.narrowMatch, extracted.skosMatches.narrowMatch);
            mergeUniqueStrings(existing.skosMatches.relatedMatch, extracted.skosMatches.relatedMatch);
            mergeSources(existing.sources, extracted.sources);

            existing.label = mergeI18nText(existing.label, extracted.label);
            existing.comment = mergeI18nText(existing.comment, extracted.comment);
            existing.deprecated = existing.deprecated || extracted.deprecated;
            existing.unit = existing.unit || extracted.unit;
            existing.unitSymbol = existing.unitSymbol || extracted.unitSymbol;
            existing.visibility = existing.visibility || extracted.visibility;
            existing.isEnumeration = existing.oneOf.length > 0;
            existing.kind = classifyTermKind(existing.rdfTypes, { 'owl:oneOf': existing.oneOf.length > 0 ? existing.oneOf : undefined });
            Object.assign(existing.extraPredicates, extracted.extraPredicates);
            existing.rawNode = { ...existing.rawNode, ...extracted.rawNode };
        }
    }
}

/**
 * Builds the complete unified TermRegistry from compiled ontology and context directories.
 *
 * @param {object} options
 * @param {string} options.ontologyDir - Path to `dist/spec/ontology/<version>`
 * @param {string} [options.contextDir] - Path to `dist/spec/contexts/<version>`
 * @param {string} [options.version=KEYSTONE_VERSION]
 * @returns {Promise<{ version: string, byCurie: Map<string, any>, byIri: Map<string, any>, allTerms: any[], prefixMap: Record<string, string> }>}
 */
export async function buildTermRegistry({
    ontologyDir,
    contextDir = null,
    version = KEYSTONE_VERSION
}) {
    const registry = {
        version,
        byCurie: new Map(),
        byIri: new Map(),
        modules: new Map(),
        allTerms: [],
        prefixMap: { ...STANDARD_PREFIX_MAP }
    };

    const ontologySubdirs = ['core', 'sectors'];
    for (const moduleType of ontologySubdirs) {
        const fullDir = join(ontologyDir, moduleType);
        const files = await collectJsonLdFiles(fullDir);
        for (const file of files) {
            const content = await readFile(file, 'utf-8');
            const relFromSubdir = relative(fullDir, file).replace(/\\/g, '/');
            const dirName = relFromSubdir.replace(/\.jsonld$/, '');
            registerOntologyDocument(
                content,
                {
                    module: moduleType,
                    dirName,
                    fileName: relFromSubdir,
                    relativeOntologyPath: `${moduleType}/${relFromSubdir}`
                },
                registry,
                version
            );
        }
    }

    buildCrossReferences(registry);

    if (contextDir) {
        await indexContextsIntoRegistry(contextDir, registry, version);
    }

    // Finalize sorted list and clean internal tracking sets
    registry.allTerms = Array.from(registry.byCurie.values()).sort((a, b) =>
        a.namespace.localeCompare(b.namespace) || a.localName.localeCompare(b.localName)
    );
    for (const term of registry.allTerms) {
        delete term._seenContextMappings;
    }

    return registry;
}
