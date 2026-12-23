import { loadOntology } from './ontology-loader.js?v=1798016104091';
import { KEYSTONE_VERSION } from './keystone-version.js?v=1798016104091';

const DPPK_CURIE_REGEX = /^dppk(?:-([A-Za-z0-9_-]+))?:(.+)$/;

/**
 * Resolves a Keystone term reference (CURIE or localName) to its canonical term
 * documentation URL relative to `/explorer/index.html`.
 * Returns `null` for external terms (e.g. `xsd:decimal`) or unknown/orphan terms.
 *
 * @param {string|null|undefined} rawRef
 * @param {Map<string, any>} ontologyMap
 * @returns {string|null}
 */
function resolveCanonicalTermDocUrl(rawRef, ontologyMap) {
    if (!rawRef || typeof rawRef !== 'string') return null;
    const trimmed = rawRef.trim();
    if (!trimmed) return null;

    const curieMatch = trimmed.match(DPPK_CURIE_REGEX);
    if (curieMatch) {
        const ns = curieMatch[1] || '';
        const localName = curieMatch[2];
        const entry = ontologyMap.get(localName);
        if (!entry) return null;
        const effectiveNs = (entry.curie === trimmed && typeof entry.namespace === 'string')
            ? entry.namespace
            : ns;
        return effectiveNs
            ? `../spec/${KEYSTONE_VERSION}/terms/${effectiveNs}/${localName}.html`
            : `../spec/${KEYSTONE_VERSION}/terms/${localName}.html`;
    }

    // External prefixed CURIE or URL (e.g. xsd:decimal, rdfs:Resource)
    if (trimmed.includes(':') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        return null;
    }

    // Bare localName fallback (e.g. unit test mocks or domain strings without prefix)
    const entry = ontologyMap.get(trimmed);
    if (!entry) return null;

    if (typeof entry.namespace === 'string') {
        return entry.namespace
            ? `../spec/${KEYSTONE_VERSION}/terms/${entry.namespace}/${trimmed}.html`
            : `../spec/${KEYSTONE_VERSION}/terms/${trimmed}.html`;
    }
    if (typeof entry.curie === 'string') {
        const entryMatch = entry.curie.match(DPPK_CURIE_REGEX);
        if (entryMatch) {
            const ns = entryMatch[1] || '';
            return ns
                ? `../spec/${KEYSTONE_VERSION}/terms/${ns}/${entryMatch[2]}.html`
                : `../spec/${KEYSTONE_VERSION}/terms/${entryMatch[2]}.html`;
        }
    }
    if (entry.definedIn) {
        return `../spec/${KEYSTONE_VERSION}/terms/${trimmed}.html`;
    }
    return null;
}

/**
 * Resolves the canonical URL for a term entry itself.
 */
function resolveOwnTermDocUrl(key, value) {
    if (typeof value.namespace === 'string') {
        return value.namespace
            ? `../spec/${KEYSTONE_VERSION}/terms/${value.namespace}/${key}.html`
            : `../spec/${KEYSTONE_VERSION}/terms/${key}.html`;
    }
    if (typeof value.curie === 'string') {
        const match = value.curie.match(DPPK_CURIE_REGEX);
        if (match) {
            const ns = match[1] || '';
            return ns
                ? `../spec/${KEYSTONE_VERSION}/terms/${ns}/${match[2]}.html`
                : `../spec/${KEYSTONE_VERSION}/terms/${match[2]}.html`;
        }
    }
    if (value.definedIn) {
        return `../spec/${KEYSTONE_VERSION}/terms/${key}.html`;
    }
    return null;
}

/**
 * Builds a flat, searchable index of all ontology terms with canonical term
 * documentation links under `../spec/v3/terms/`.
 * @returns {Promise<Array<object>>}
 */
export async function buildIndex() {
    const ontologyMap = await loadOntology('dpp');
    if (!ontologyMap) {
        console.error("Failed to load ontology for index.");
        return [];
    }

    const index = [];
    for (const [key, value] of ontologyMap.entries()) {
        let contextLabel = '';
        let contextDocUrl = null;

        if (value.definedIn) {
            const { type: modType, name: modName } = value.definedIn;
            // Format context label (e.g. "Core / Product")
            const prettyType = modType.charAt(0).toUpperCase() + modType.slice(1);
            contextLabel = `${prettyType} / ${modName}`;
            contextDocUrl = `../spec/ontology/${KEYSTONE_VERSION}/${modType}/${modName}/index.html`;
        }

        const curie = value.curie || key;
        const docUrl = resolveOwnTermDocUrl(key, value);

        // Resolve Domain Link
        let domainLabel = value.rawDomain || '';
        if (!domainLabel && value.domain) {
            domainLabel = typeof value.domain === 'string' ? value.domain : (value.domain['@id'] || '');
        }
        const domainDocUrl = resolveCanonicalTermDocUrl(domainLabel, ontologyMap);

        // Resolve Range Link
        const rangeLabel = value.rawRange || value.range || '';
        const rangeDocUrl = resolveCanonicalTermDocUrl(rangeLabel, ontologyMap);

        // Resolve Unit Link (keeps human-friendly symbol in `unit`, links via `rawUnit`)
        const unitDocUrl = resolveCanonicalTermDocUrl(value.rawUnit || value.unit, ontologyMap);

        // Resolve Superclass Links
        const subClassOf = (value.rawSubClassOf || []).map((sc) => ({
            label: sc,
            docUrl: resolveCanonicalTermDocUrl(sc, ontologyMap)
        }));

        index.push({
            id: key,
            curie,
            // Prefer English, fall back to first available, or empty string
            label: value.label?.en || (value.label ? Object.values(value.label)[0] : '') || key,
            comment: value.comment?.en || (value.comment ? Object.values(value.comment)[0] : '') || '',
            labelMap: value.label || {},
            commentMap: value.comment || {},
            unit: value.unit,
            unitDocUrl,
            source: value.source,
            domain: domainLabel,
            domainDocUrl,
            range: rangeLabel,
            rangeDocUrl,
            subClassOf,
            governedBy: value.governedBy,
            contextLabel,
            contextDocUrl,
            docUrl
        });
    }

    // Sort alphabetically by ID for consistency
    return index.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Computes a relevance tier for an indexed ontology term against a normalized
 * lowercase query string (lower score = higher relevance; `Infinity` = no match).
 *
 * Tiers:
 *   0: Exact match on localName (`id`) or full CURIE (`curie`)
 *   1: Exact match on active-language or English label
 *   2: Prefix match on localName (`id`) or full CURIE (`curie`)
 *   3: Prefix match on active-language or English label
 *   4: Substring match on localName (`id`)
 *   5: Substring match on full CURIE (`curie`, e.g. namespace prefix)
 *   6: Substring match on active-language or English label
 *   7: Substring match on active-language or English comment/description
 */
function scoreTermMatch(item, lowerQuery, preferredLang) {
    const idLower = (item.id || '').toLowerCase();
    const curieLower = (item.curie || '').toLowerCase();

    if (idLower === lowerQuery || curieLower === lowerQuery) return 0;

    const labels = [];
    const activeLabel = item.labelMap?.[preferredLang];
    if (activeLabel) labels.push(activeLabel.toLowerCase());
    if (item.label) labels.push(item.label.toLowerCase());

    if (labels.some((l) => l === lowerQuery)) return 1;
    if (idLower.startsWith(lowerQuery) || curieLower.startsWith(lowerQuery)) return 2;
    if (labels.some((l) => l.startsWith(lowerQuery))) return 3;
    if (idLower.includes(lowerQuery)) return 4;
    if (curieLower.includes(lowerQuery)) return 5;
    if (labels.some((l) => l.includes(lowerQuery))) return 6;

    const comments = [];
    const activeComment = item.commentMap?.[preferredLang];
    if (activeComment) comments.push(activeComment.toLowerCase());
    if (item.comment) comments.push(item.comment.toLowerCase());

    if (comments.some((c) => c.includes(lowerQuery))) return 7;

    return Infinity;
}

/**
 * Filters and ranks indexed ontology terms by match relevance, prioritizing
 * exact and prefix name matches over label and description matches.
 *
 * @param {Array<object>} items
 * @param {string} query
 * @param {string} [preferredLang='en']
 * @returns {Array<object>}
 */
export function searchIndex(items, query, preferredLang = 'en') {
    const lowerQuery = String(query || '').toLowerCase().trim();
    if (!lowerQuery) {
        return items;
    }

    return items
        .map((item) => ({ item, score: scoreTermMatch(item, lowerQuery, preferredLang) }))
        .filter((entry) => entry.score !== Infinity)
        .sort((a, b) => a.score - b.score || a.item.id.localeCompare(b.item.id))
        .map((entry) => entry.item);
}
