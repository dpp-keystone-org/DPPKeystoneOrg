import { KEYSTONE_VERSION, isSpecUrl, specUrlToRelativePath } from './keystone-version.js?v=1798016104091';
import { SECTOR_ONTOLOGY_MAP, SECTOR_CONTEXT_MAP } from './sector-mappings.js?v=1798016104091';

const DPPK_CURIE_REGEX = /^dppk(?:-([A-Za-z0-9_-]+))?:(.+)$/;
const DPPK_IRI_REGEX = /^https:\/\/dpp-keystone\.org(?:\/preview\/.+?)?\/spec\/(?:[^/]+\/)?terms(?:\/([A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*))?#(.+)$/;
const LEGACY_DPPK_IRI_REGEX = /^https?:\/\/(?:keystone\.dpp\.org|keystone\.digitalproductpassport\.org)\/keystone\/ontology\/[^/]+\/(.+)$/;
const LEGACY_CORE_ONTOLOGY_IRI_REGEX = /^https:\/\/dpp-keystone\.org(?:\/preview\/.+?)?\/spec\/ontology\/[^/]+\/core#(.+)$/;

/**
 * Extracts canonical CURIE, sub-namespace ('' for default dppk:, '<ns>' for dppk-<ns>:,
 * null for non-Keystone), and localName from a raw JSON-LD term ID.
 * @param {string} rawId
 * @param {Record<string, any>} [context={}]
 * @returns {{ curie: string, namespace: string|null, localName: string }}
 */
function extractTermIdentity(rawId, context = {}) {
    const trimmed = String(rawId || '').trim();

    if (context && typeof context === 'object' && !Array.isArray(context) && trimmed.includes(':') && !trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
        const colonIdx = trimmed.indexOf(':');
        const prefix = trimmed.slice(0, colonIdx);
        const local = trimmed.slice(colonIdx + 1);
        const base = typeof context[prefix] === 'string' ? context[prefix] : null;
        if (base) {
            const expanded = `${base}${local}`;
            const iriMatch = expanded.match(DPPK_IRI_REGEX);
            if (iriMatch) {
                const ns = iriMatch[1] || '';
                const localName = iriMatch[2];
                const curie = DPPK_CURIE_REGEX.test(trimmed)
                    ? trimmed
                    : (ns ? `dppk-${ns.replace(/\//g, '-')}:${localName}` : `dppk:${localName}`);
                return { curie, namespace: ns, localName };
            }
        }
    }

    const curieMatch = trimmed.match(DPPK_CURIE_REGEX);
    if (curieMatch) {
        const ns = curieMatch[1] || '';
        const localName = curieMatch[2];
        return {
            curie: ns ? `dppk-${ns}:${localName}` : `dppk:${localName}`,
            namespace: ns,
            localName
        };
    }

    const iriMatch = trimmed.match(DPPK_IRI_REGEX);
    if (iriMatch) {
        const ns = iriMatch[1] || '';
        const localName = iriMatch[2];
        return {
            curie: ns ? `dppk-${ns.replace(/\//g, '-')}:${localName}` : `dppk:${localName}`,
            namespace: ns,
            localName
        };
    }

    const legacyMatch = trimmed.match(LEGACY_DPPK_IRI_REGEX) || trimmed.match(LEGACY_CORE_ONTOLOGY_IRI_REGEX);
    if (legacyMatch) {
        const localName = legacyMatch[1];
        return {
            curie: `dppk:${localName}`,
            namespace: '',
            localName
        };
    }

    let localName = trimmed;
    if (trimmed.includes('#')) {
        localName = trimmed.split('#').pop();
    } else if (trimmed.includes(':')) {
        localName = trimmed.split(':').slice(1).join(':');
    }
    return { curie: trimmed, namespace: null, localName };
}

/**
 * Extracts raw `@id` or string references from an RDF predicate value, normalizing
 * Keystone IRIs into CURIEs while preserving external CURIEs/IRIs.
 * @param {string|object|Array} prop
 * @returns {string[]}
 */
function extractRawRefIds(prop, context = {}) {
    if (!prop) return [];
    const items = Array.isArray(prop) ? prop : [prop];
    const result = [];
    for (const item of items) {
        const raw = typeof item === 'string'
            ? item.trim()
            : (item && typeof item === 'object' && typeof item['@id'] === 'string' ? item['@id'].trim() : '');
        if (!raw) continue;
        const identity = extractTermIdentity(raw, context);
        const normalized = identity.namespace !== null ? identity.curie : raw;
        if (!result.includes(normalized)) {
            result.push(normalized);
        }
    }
    return result;
}

/**
 * Robustly extracts a single string value from an RDFS property, preferring English.
 * @param {string|object|Array} property - The RDFS property from the JSON-LD graph.
 * @returns {string} The extracted string value, or an empty string if not found.
 */
function getSingleRdfsValue(property) {
    if (!property) return '';
    if (typeof property === 'string') return property;

    // Handle language-tagged array
    if (Array.isArray(property)) {
        const enEntry = property.find(entry => entry && entry['@language'] === 'en');
        if (enEntry && enEntry['@value']) {
            return enEntry['@value'];
        }
        // Fallback to the first available value if no 'en' entry is found
        if (property[0] && property[0]['@value']) {
            return property[0]['@value'];
        }
    }

    // Handle single language-tagged object or literal
    if (property['@value'] !== undefined) return property['@value'];
    
    // Handle IRI references (e.g. for units)
    if (property['@id']) {
        let idStr = property['@id'];
        if (idStr.includes('#')) {
            const parts = idStr.split('#');
            return parts[parts.length - 1];
        } else if (idStr.includes(':')) {
            const parts = idStr.split(':');
            return parts[parts.length - 1];
        }
        return idStr;
    }

    return '';
}

/**
 * Parses an rdfs:label or rdfs:comment property and returns a language-keyed object.
 * @param {string|object|Array} property - The RDF property.
 * @returns {Object<string, string>} A map of language codes to text values.
 */
function parseLangTaggedProperty(property) {
    const langMap = {};
    if (!property) return langMap;

    if (typeof property === 'string') {
        langMap.en = property; // Assume string is English
        return langMap;
    }

    if (Array.isArray(property)) {
        for (const entry of property) {
            if (entry['@language'] && entry['@value']) {
                langMap[entry['@language']] = entry['@value'];
            }
        }
    } else if (property['@value']) {
        const lang = property['@language'] || 'en';
        langMap[lang] = property['@value'];
    }

    return langMap;
}

/**
 * Rewrites production URLs to local relative paths for local development/testing.
 * @param {string} url - The URL to rewrite.
 * @returns {string} The rewritten URL or the original if no match.
 */
export function rewriteUrl(url) {
    if (isSpecUrl(url)) {
        return specUrlToRelativePath(url, '../spec/');
    }
    return url;
}

const rawOntologyJsonCache = new Map();
const ontologyCache = new Map();

/**
 * Clears the internal ontology caches. Primarily used for unit testing.
 */
export function clearOntologyCache() {
    rawOntologyJsonCache.clear();
    ontologyCache.clear();
}

/**
 * Internal recursive function to fetch, parse, and process an ontology file, including its imports.
 * @param {string} url - The URL of the ontology to load.
 * @param {Map<string, {label: Object<string, string>, comment: Object<string, string>, unit: string, governedBy: string}>} ontologyMap - The map to populate.
 * @param {Set<string>} loadedUrls - A set to track already loaded URLs to prevent infinite loops.
 * @param {boolean} isInitialCall - Flag to indicate if this is the first call in the recursion.
 * @returns {Promise<void>}
 */
async function loadAndParseOntology(url, ontologyMap, loadedUrls, isInitialCall = false) {
    // Resolve URL rewriting for imports
    const fetchUrl = rewriteUrl(url);

    if (loadedUrls.has(fetchUrl)) {
        return; // Avoid infinite loops and redundant fetches
    }
    loadedUrls.add(fetchUrl);

    try {
        let jsonPromise = rawOntologyJsonCache.get(fetchUrl);
        if (!jsonPromise) {
            jsonPromise = (async () => {
                const response = await fetch(fetchUrl);
                if (!response.ok) {
                    throw new Error(`HTTP error! status: ${response.status} for URL: ${fetchUrl}`);
                }
                return await response.json();
            })().catch((err) => {
                rawOntologyJsonCache.delete(fetchUrl);
                throw err;
            });
            rawOntologyJsonCache.set(fetchUrl, jsonPromise);
        }

        const ontology = await jsonPromise;

        // Extract module info from URL
        let definedIn = null;
        const urlMatch = fetchUrl.match(new RegExp(`ontology/${KEYSTONE_VERSION}/(.+?)/(.+?)\\.jsonld`));
        if (urlMatch) {
            definedIn = { type: urlMatch[1], name: urlMatch[2] };
        }

        // Process the graph of the current ontology
        const localContext = (ontology['@context'] && typeof ontology['@context'] === 'object' && !Array.isArray(ontology['@context']))
            ? ontology['@context']
            : {};
        if (ontology['@graph']) {
            for (const term of ontology['@graph']) {
                const rawTermId = term['@id'];
                if (!rawTermId) continue;

                const identity = extractTermIdentity(rawTermId, localContext);
                const key = identity.localName;

                const rawSubPropertyOf = extractRawRefIds(term['rdfs:subPropertyOf'], localContext);
                const subPropertyOf = rawSubPropertyOf[0]
                    ? extractTermIdentity(rawSubPropertyOf[0], localContext).localName
                    : getSingleRdfsValue(term['rdfs:subPropertyOf']);
                const existing = ontologyMap.get(key) || {};
                const mergedSubPropertyOf = [...(existing.rawSubPropertyOf || [])];
                for (const sp of rawSubPropertyOf) {
                    if (!mergedSubPropertyOf.includes(sp)) {
                        mergedSubPropertyOf.push(sp);
                    }
                }

                const label = parseLangTaggedProperty(term['rdfs:label']);
                const comment = parseLangTaggedProperty(term['rdfs:comment']);
                const unit = getSingleRdfsValue(term['dppk:unit']);
                const unitSymbol = getSingleRdfsValue(term['dppk:unitSymbol']);
                const governedBy = getSingleRdfsValue(term['dppk:governedBy']);
                const visibility = getSingleRdfsValue(term['dppk:visibility']);
                const rawUnitRefs = extractRawRefIds(term['dppk:unit'], localContext);
                const rawUnit = rawUnitRefs[0] || '';

                let source;
                const rawSource = term['dcterms:source'];
                if (rawSource && typeof rawSource === 'object' && rawSource['@id']) {
                    source = rawSource; // It's a link object, preserve it.
                } else {
                    source = getSingleRdfsValue(rawSource); // It's likely a literal, get the string value.
                }

                const domain = getSingleRdfsValue(term['rdfs:domain'] || term['schema:domainIncludes']);
                const rawDomainRefs = [
                    ...extractRawRefIds(term['rdfs:domain'], localContext),
                    ...extractRawRefIds(term['schema:domainIncludes'], localContext)
                ];
                const rawDomain = rawDomainRefs[0] || '';
                const rdfType = term['@type'] || term['rdf:type'];

                const rawRangeRefs = [
                    ...extractRawRefIds(term['rdfs:range'], localContext),
                    ...extractRawRefIds(term['schema:rangeIncludes'], localContext)
                ];
                const rawRange = rawRangeRefs[0] || '';
                let range = term['rdfs:range'] || term['schema:rangeIncludes'];
                if (range && range['@id']) {
                    range = range['@id'];
                } else {
                    range = getSingleRdfsValue(range);
                }
                if (range && typeof range === 'string' && range.includes(':')) {
                    range = range.split(':')[1];
                }

                const rawSubClassOf = extractRawRefIds(term['rdfs:subClassOf'], localContext);
                const mergedSubClassOf = [...(existing.rawSubClassOf || [])];
                for (const sc of rawSubClassOf) {
                    if (!mergedSubClassOf.includes(sc)) {
                        mergedSubClassOf.push(sc);
                    }
                }

                let oneOf = null;
                if (term['owl:oneOf']) {
                    const oneOfRaw = Array.isArray(term['owl:oneOf']) ? term['owl:oneOf'] : [term['owl:oneOf']];
                    oneOf = oneOfRaw.map(item => (item && item['@id'] ? (item['@id'].split(':')[1] || item['@id']) : null)).filter(Boolean);
                }

                const hasLabel = label && Object.keys(label).length > 0;
                const hasComment = comment && Object.keys(comment).length > 0;
                const hasUnit = unit && unit.length > 0;
                const hasGov = governedBy && governedBy.length > 0;
                const hasRange = range && range.length > 0;
                const hasSource = (typeof source === 'string' && source.length > 0) || (typeof source === 'object' && source !== null);
                const hasDomain = domain && domain.length > 0;
                const hasOneOf = oneOf && oneOf.length > 0;
                const hasUnitSymbol = unitSymbol && unitSymbol.length > 0;
                const hasSubPropertyOf = subPropertyOf && subPropertyOf.length > 0;
                const hasVisibility = visibility && visibility.length > 0;

                const termHasAnyMetadata = hasLabel || hasComment || hasUnit || hasGov || hasRange || hasSource || hasDomain || hasOneOf || hasUnitSymbol || hasSubPropertyOf || hasVisibility;

                if (termHasAnyMetadata) {
                    ontologyMap.set(key, {
                        ...existing,
                        curie: identity.curie || existing.curie,
                        namespace: identity.namespace !== null ? identity.namespace : (existing.namespace ?? null),
                        label: hasLabel ? label : (existing.label || {}),
                        comment: hasComment ? comment : (existing.comment || {}),
                        unit: hasUnit ? unit : (existing.unit || ''),
                        rawUnit: rawUnit || existing.rawUnit || '',
                        governedBy: hasGov ? governedBy : (existing.governedBy || ''),
                        visibility: hasVisibility ? visibility : (existing.visibility || ''),
                        range: hasRange ? range : (existing.range || ''),
                        rawRange: rawRange || existing.rawRange || '',
                        source: hasSource ? source : (existing.source || null),
                        domain: hasDomain ? domain : (existing.domain || null),
                        rawDomain: rawDomain || existing.rawDomain || '',
                        rawSubClassOf: mergedSubClassOf,
                        definedIn: definedIn ?? existing.definedIn,
                        type: rdfType || existing.type,
                        'enum': hasOneOf ? oneOf : (existing.enum || null),
                        unitSymbol: hasUnitSymbol ? unitSymbol : (existing.unitSymbol || null),
                        ...(hasSubPropertyOf ? { subPropertyOf } : {}),
                        ...(mergedSubPropertyOf.length > 0 ? { rawSubPropertyOf: mergedSubPropertyOf } : {})
                    });
                }
            }
        }

        // Recursively process imports
        if (ontology['owl:imports']) {
            const imports = Array.isArray(ontology['owl:imports']) ? ontology['owl:imports'] : [ontology['owl:imports']];
            for (const importDef of imports) {
                const importUrl = typeof importDef === 'string' ? importDef : importDef['@id'];
                if (importUrl) {
                    const DUMMY_BASE = 'http://localhost';
                    const baseUrl = new URL(url, DUMMY_BASE).href;
                    const absoluteUrl = new URL(importUrl, baseUrl).href;
                    await loadAndParseOntology(absoluteUrl, ontologyMap, loadedUrls, false);
                }
            }
        }
    } catch (error) {
        // Only re-throw if it's the initial call. Otherwise, just log and continue.
        if (isInitialCall) {
            throw error;
        } else {
            console.error(`Failed to load or parse imported ontology at ${url}`, error);
        }
    }
}


/**
 * Fetches and parses a JSON-LD ontology file and its imports to extract metadata.
 * @param {string} sector - The sector whose ontology needs to be loaded (e.g., 'construction').
 * @returns {Promise<Map<string, {label: string, comment: string}>|null>} A map of term metadata, or null on failure.
 */
export async function loadOntology(sector) {
    if (!sector) {
        console.error("loadOntology called with no sector.");
        return null;
    }

    let initialUrl;
    const ontologyFile = SECTOR_ONTOLOGY_MAP[sector];
    if (ontologyFile) {
        initialUrl = `../spec/ontology/${KEYSTONE_VERSION}/${ontologyFile}`;
    } else {
        const sectorPascalCase = sector.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('');
        initialUrl = `../spec/ontology/${KEYSTONE_VERSION}/sectors/${sectorPascalCase}.jsonld`;
    }

    if (ontologyCache.has(initialUrl)) {
        return ontologyCache.get(initialUrl);
    }

    const ontologyMap = new Map();
    const loadedUrls = new Set();

    try {
        await loadAndParseOntology(initialUrl, ontologyMap, loadedUrls, true);

        // Pass 1.5: resolve multi-hop rdfs:subPropertyOf inheritance (with cycle guard)
        const collectSubPropertyParents = (node) => {
            const parents = [];
            if (Array.isArray(node.rawSubPropertyOf)) {
                parents.push(...node.rawSubPropertyOf);
            }
            if (Array.isArray(node.subPropertyOf)) {
                parents.push(...node.subPropertyOf);
            } else if (node.subPropertyOf) {
                parents.push(node.subPropertyOf);
            }
            return parents;
        };

        for (const [key, term] of ontologyMap.entries()) {
            const initialParents = collectSubPropertyParents(term);
            if (initialParents.length === 0) continue;

            const visited = new Set([key]);
            const queue = [...initialParents];

            while (queue.length > 0) {
                let rawParent = queue.shift();
                if (rawParent && typeof rawParent === 'object') {
                    rawParent = rawParent['@id'] || '';
                }
                if (typeof rawParent !== 'string' || !rawParent) continue;

                let parentKey = rawParent;
                if (!ontologyMap.has(parentKey) && (parentKey.includes(':') || parentKey.includes('#'))) {
                    parentKey = extractTermIdentity(parentKey).localName;
                }
                if (!parentKey || visited.has(parentKey)) continue;
                visited.add(parentKey);

                const parentTerm = ontologyMap.get(parentKey);
                if (!parentTerm) continue;

                if ((!term.label || Object.keys(term.label).length === 0) && parentTerm.label && Object.keys(parentTerm.label).length > 0) {
                    term.label = parentTerm.label;
                }
                if ((!term.comment || Object.keys(term.comment).length === 0) && parentTerm.comment && Object.keys(parentTerm.comment).length > 0) {
                    term.comment = parentTerm.comment;
                }
                if (!term.unit && parentTerm.unit) term.unit = parentTerm.unit;
                if (!term.rawUnit && parentTerm.rawUnit) term.rawUnit = parentTerm.rawUnit;
                if (!term.governedBy && parentTerm.governedBy) term.governedBy = parentTerm.governedBy;
                if (!term.visibility && parentTerm.visibility) term.visibility = parentTerm.visibility;
                if (!term.range && parentTerm.range) term.range = parentTerm.range;
                if (!term.rawRange && parentTerm.rawRange) term.rawRange = parentTerm.rawRange;
                if (!term.source && parentTerm.source) term.source = parentTerm.source;
                if (!term.enum && parentTerm.enum) term.enum = parentTerm.enum;
                if (!term.unitSymbol && parentTerm.unitSymbol) term.unitSymbol = parentTerm.unitSymbol;

                for (const nextParent of collectSubPropertyParents(parentTerm)) {
                    queue.push(nextParent);
                }
            }
        }

        // Second pass: resolve unit symbols
        for (const [key, term] of ontologyMap.entries()) {
            if (term.unit && typeof term.unit === 'string') {
                const unitTerm = ontologyMap.get(term.unit);
                if (unitTerm && unitTerm.unitSymbol) {
                    term.unit = unitTerm.unitSymbol;
                }
            }
        }

        ontologyCache.set(initialUrl, ontologyMap);
        return ontologyMap;
    } catch (error) {
        console.error(`Failed to execute ontology loading for sector: ${sector}`, error);
        return null;
    }
}

/**
 * Fetches and parses JSON-LD contexts to build a property-to-ontology-ID mapping.
 * @param {string} sector - The sector whose context needs to be loaded.
 * @returns {Promise<Map<string, string>>} A map of schema property paths to ontology IDs.
 */
export async function loadContext(sector) {
    if (!sector) return new Map();

    const contextMap = new Map();
    const loadedUrls = new Set();
    
    const contextFile = SECTOR_CONTEXT_MAP[sector] || `dpp-${sector}.context.jsonld`;
    let initialUrl = `../spec/contexts/${KEYSTONE_VERSION}/${contextFile}`;

    async function processContext(url) {
        if (loadedUrls.has(url)) return;
        loadedUrls.add(url);

        try {
            // Rewrite URL for local relative path
            let fetchUrl = specUrlToRelativePath(url, '../spec/');
            
            // Handle v3 replacement
            fetchUrl = fetchUrl.replace('v3', KEYSTONE_VERSION);

            const response = await fetch(fetchUrl);
            if (!response.ok) return;
            const data = await response.json();

            async function flattenContext(ctxObj, prefix = '') {
                if (!ctxObj) return;

                // If @context is an array, process each item
                if (Array.isArray(ctxObj)) {
                    for (const item of ctxObj) {
                        if (typeof item === 'string') {
                            await processContext(item);
                        } else if (typeof item === 'object') {
                            await flattenContext(item, prefix);
                        }
                    }
                    return;
                }

                // If it's a standard object context
                for (const [key, value] of Object.entries(ctxObj)) {
                    if (key === '@context') {
                        if (typeof value === 'string') {
                            await processContext(value);
                        } else {
                            await flattenContext(value, prefix);
                        }
                        continue;
                    }
                    if (key.startsWith('@')) continue;

                    const fullKey = prefix ? `${prefix}.${key}` : key;

                    if (typeof value === 'string') {
                        let ontologyId = value;
                        if (ontologyId.includes(':')) ontologyId = ontologyId.split(':')[1];
                        contextMap.set(fullKey, ontologyId);
                        if (!contextMap.has(key)) contextMap.set(key, ontologyId); // global fallback if not set
                    } else if (typeof value === 'object') {
                        if (value['@id']) {
                            let ontologyId = value['@id'];
                            if (ontologyId.includes(':')) ontologyId = ontologyId.split(':')[1];
                            contextMap.set(fullKey, ontologyId);
                            if (!contextMap.has(key)) contextMap.set(key, ontologyId); // global fallback if not set
                        }
                        // Recurse into scoped contexts
                        if (value['@context']) {
                            await flattenContext(value['@context'], fullKey);
                        }
                    }
                }
            }

            if (data['@context']) {
                await flattenContext(data['@context']);
            }
        } catch (error) {
            console.error(`Failed to load context: ${url}`, error);
        }
    }

    await processContext(initialUrl);
    return contextMap;
}