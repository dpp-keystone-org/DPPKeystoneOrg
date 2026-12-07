/**
 * @file validate-ontology-integrity.mjs
 * @description A comprehensive validation suite for the Keystone 3-layer architecture.
 * It loads the entire ontology, contexts, and schemas into memory and cross-references them.
 * 
 * AUDITS PERFORMED:
 * 1. Checks type consistency (e.g., owl:Class vs rdfs:Class).
 * 2. Validates ontology metadata (dcterms:title, versionInfo).
 * 3. Enforces that numeric properties have defined units.
 * 4. Ensures schemas map to valid contexts, and contexts map to valid ontology terms.
 * 5. Validates documentation completeness and strict 24-language translation requirements (rdfs:label, rdfs:comment).
 * 6. Detects dead code (unreachable terms) and missing owl:imports.
 * 
 * USE CASE: This is the ultimate gatekeeper script. Run it after making ANY changes to 
 * ontologies, contexts, or schemas to ensure semantic and structural integrity.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { CANONICAL_SPEC_URL, KEYSTONE_VERSION, normalizeSpecUrl } from '../src/lib/keystone-version.js';
import { validateTermTranslations } from '../src/util/js/common/validation/ontology-validator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.join(__dirname, '..');
const SPEC_ROOT = path.join(PROJECT_ROOT, 'dist', 'spec');
const ONTOLOGY_ROOT = path.join(SPEC_ROOT, 'ontology');
const CONTEXT_ROOT = path.join(SPEC_ROOT, 'contexts', KEYSTONE_VERSION);
const SCHEMA_ROOT = path.join(SPEC_ROOT, 'validation', KEYSTONE_VERSION, 'json-schema');
const DPPK_CURIE_REGEX = /^dppk(?:-[A-Za-z0-9_-]+)?:/;
const SPEC_FILE_SECTIONS = new Set(['ontology', 'contexts', 'validation', 'examples']);
const LEGACY_KEYSTONE_HOST_REGEX = /^https?:\/\/(?:keystone\.dpp\.org|keystone\.digitalproductpassport\.org)(?:\/|$)/i;
const TEXT_LITERAL_KEYS = new Set(['@language', '@value', 'rdfs:label', 'rdfs:comment', 'dcterms:title', 'dcterms:description']);

function isExistingFile(filePath) {
    try {
        return fs.statSync(filePath).isFile();
    } catch {
        return false;
    }
}

/**
 * Maps a canonical or preview Keystone spec document URL (under contexts, ontology,
 * validation, or examples) to its expected local file path inside `specRoot`.
 * Returns null for conceptual vocabulary IRIs (e.g. `.../terms#...`), external URLs,
 * CURIEs, or URLs containing parent-directory traversal segments.
 */
export function resolveLocalSpecFile(uri, specRoot = SPEC_ROOT) {
    if (typeof uri !== 'string') return null;
    const cleanUri = uri.split('#')[0].split('?')[0];
    const normalized = normalizeSpecUrl(cleanUri);
    if (!normalized.startsWith(CANONICAL_SPEC_URL)) return null;

    const rel = normalized.slice(CANONICAL_SPEC_URL.length);
    if (!rel) return null;
    const segments = rel.split('/');
    if (!SPEC_FILE_SECTIONS.has(segments[0]) || segments.includes('..')) return null;

    const resolvedRoot = path.resolve(specRoot);
    const resolvedPath = path.resolve(resolvedRoot, rel);
    if (!resolvedPath.startsWith(resolvedRoot + path.sep)) return null;
    return resolvedPath;
}

// --- Reporter Class ---
export class IntegrityReporter {
    constructor() {
        this.violations = {};
        this.hasErrors = false;
    }

    report(auditName, type, message, location) {
        if (!this.violations[auditName]) {
            this.violations[auditName] = [];
        }
        this.violations[auditName].push({ type, message, location });
        if (type === 'FAIL') {
            this.hasErrors = true;
        }
    }

    printSummary() {
        console.log('\n=== Ontology Integrity Report ===\n');
        
        if (Object.keys(this.violations).length === 0) {
            console.log('✅ All checks passed!');
            return;
        }

        for (const [auditName, items] of Object.entries(this.violations)) {
            console.log(`🔍 Audit: ${auditName}`);
            items.forEach(item => {
                const icon = item.type === 'FAIL' ? '❌' : '⚠️';
                console.log(`  ${icon} [${item.type}] ${item.message}`);
                console.log(`      Location: ${item.location}`);
            });
            console.log('');
        }

        if (this.hasErrors) {
            console.log('❌ Integrity check FAILED.');
            process.exit(1);
        } else {
            console.log('✅ Integrity check PASSED (with warnings).');
            process.exit(0);
        }
    }
}

// --- Ontology Loader (Node.js version) ---
export const ontologyGraph = new Map();
export const termDefinitions = new Map(); // normalizedId -> Array<{ term, filePath }>
const loadedFiles = new Set();
const ontologyFileContents = new Map();
const contextMap = new Map(); // term -> expanded IRI
const fileImports = new Map(); // filePath -> Set of imported filePaths
const fileDefinedTerms = new Map(); // filePath -> Set of term IDs defined in it

export function isDeprecated(term) {
    if (!term || typeof term !== 'object') return false;
    return term['owl:deprecated'] === true || term['owl:deprecated'] === 'true';
}

export function registerOntologyTerm(term, filePath) {
    if (!term || !term['@id']) return;
    const termId = term['@id'];
    const normalizedId = getCompactIRI(termId);
    if (!termDefinitions.has(normalizedId)) {
        termDefinitions.set(normalizedId, []);
    }
    termDefinitions.get(normalizedId).push({
        term,
        filePath
    });
    ontologyGraph.set(termId, {
        ...term,
        _definedIn: filePath
    });
}

function resolveImportPath(currentFile, importUrl) {
    const normalizedUrl = normalizeSpecUrl(importUrl);
    // Handle standard project URLs
    if (normalizedUrl.startsWith('https://dpp-keystone.org/spec/ontology/')) {
        const relativePath = normalizedUrl.replace('https://dpp-keystone.org/spec/ontology/', '');
        return path.join(ONTOLOGY_ROOT, relativePath);
    }
    // Handle relative paths (if any exist in the source)
    if (importUrl.startsWith('.')) {
        return path.resolve(path.dirname(currentFile), importUrl);
    }
    return null;
}

function loadOntologyFile(filePath) {
    if (loadedFiles.has(filePath)) return;
    loadedFiles.add(filePath);

    if (!isExistingFile(filePath)) {
        console.warn(`Warning: Could not find ontology file: ${filePath}`);
        return;
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    ontologyFileContents.set(filePath, content);
    const json = JSON.parse(content);
    
    fileDefinedTerms.set(filePath, new Set());
    fileImports.set(filePath, new Set());
    
    // Process Graph
    const graph = json['@graph'] || [];
    graph.forEach(term => {
        if (term['@id']) {
            registerOntologyTerm(term, filePath);
            fileDefinedTerms.get(filePath).add(term['@id']);
        }
    });

    // Process Imports
    if (json['owl:imports']) {
        const imports = Array.isArray(json['owl:imports']) ? json['owl:imports'] : [json['owl:imports']];
        imports.forEach(imp => {
            const importUrl = typeof imp === 'string' ? imp : imp['@id'];
            const resolvedPath = resolveImportPath(filePath, importUrl);
            if (resolvedPath) {
                fileImports.get(filePath).add(resolvedPath);
                loadOntologyFile(resolvedPath);
            }
        });
    }
}

function loadContexts() {
    if (!fs.existsSync(CONTEXT_ROOT)) {
        console.warn('Warning: Context directory not found.');
        return;
    }
    
    fs.readdirSync(CONTEXT_ROOT).forEach(file => {
        if (!file.endsWith('.jsonld')) return;
        const filePath = path.join(CONTEXT_ROOT, file);
        const content = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        const ctx = content['@context'];
        
        processContextBlock(ctx, filePath);
    });
}

export function resetIntegrityState() {
    ontologyGraph.clear();
    termDefinitions.clear();
    loadedFiles.clear();
    ontologyFileContents.clear();
    contextMap.clear();
    fileImports.clear();
    fileDefinedTerms.clear();
}

export function processContextBlock(ctxBlock, filePath, inheritedPrefixes = {}) {
    if (!ctxBlock) return;

    // Handle array of contexts
    if (Array.isArray(ctxBlock)) {
        ctxBlock.forEach(part => processContextBlock(part, filePath, inheritedPrefixes));
        return;
    }

    // Handle string (external context URL) - we skip these for now as we can't load them easily synchronously 
    // and they usually point to standard things like schema.org
    if (typeof ctxBlock === 'string') {
        return;
    }

    // Handle object
    if (typeof ctxBlock === 'object') {
        const activePrefixes = { ...inheritedPrefixes };
        for (const [term, mapping] of Object.entries(ctxBlock)) {
            if (term.startsWith('@')) continue;
            if (typeof mapping === 'string' && (mapping.startsWith('http://') || mapping.startsWith('https://') || mapping.startsWith('urn:'))) {
                if (mapping.endsWith('/') || mapping.endsWith('#') || mapping.endsWith(':')) {
                    activePrefixes[term] = mapping;
                }
            }
        }

        for (const [term, mapping] of Object.entries(ctxBlock)) {
            // Skip keywords
            if (term.startsWith('@')) continue;
            // Skip prefix definitions (values starting with http/urn that define namespaces)
            if (typeof mapping === 'string' && (mapping.startsWith('http://') || mapping.startsWith('https://') || mapping.startsWith('urn:')) && (mapping.endsWith('/') || mapping.endsWith('#') || mapping.endsWith(':'))) continue;

            let id = null;
            let nestedContext = null;

            if (typeof mapping === 'string') {
                id = mapping;
            } else if (typeof mapping === 'object' && mapping !== null) {
                id = mapping['@id'];
                nestedContext = mapping['@context'];
            }

            if (id) {
                // Expand CURIE prefixes dynamically (supporting both dppk* and declared external bridge prefixes)
                const parts = id.split(':');
                if (parts.length === 2 && !id.startsWith('http://') && !id.startsWith('https://') && !id.startsWith('urn:')) {
                    if (parts[0] === 'dppk' || parts[0].startsWith('dppk-')) {
                        const prefixUrl = activePrefixes[parts[0]] || `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms${parts[0] === 'dppk' ? '' : '/' + parts[0].replace('dppk-', '')}#`;
                        id = prefixUrl + parts[1];
                    } else if (activePrefixes[parts[0]]) {
                        id = activePrefixes[parts[0]] + parts[1];
                    }
                }
                if (!contextMap.has(term)) {
                    contextMap.set(term, []);
                }
                const list = contextMap.get(term);
                if (!list.find(m => m.iri === id && m.file === filePath)) {
                    list.push({ iri: id, file: filePath });
                }
            }

            // Recurse into scoped context if present
            if (nestedContext) {
                processContextBlock(nestedContext, filePath, activePrefixes);
            }
        }
    }
}

// --- Utilities ---

function isJsonLdKeyword(value) {
    return typeof value === 'string' && value.startsWith('@');
}

function getCompactIRI(iri) {
    const normalizedIri = normalizeSpecUrl(iri);
    const termsSlashPrefix = `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/`;
    const termsHashPrefix = `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#`;
    if (normalizedIri.startsWith(termsSlashPrefix)) {
        const hashIndex = normalizedIri.indexOf('#');
        if (hashIndex > termsSlashPrefix.length) {
            const sub = normalizedIri.slice(termsSlashPrefix.length, hashIndex).replace(/\//g, '-');
            return `dppk-${sub}:${normalizedIri.slice(hashIndex + 1)}`;
        }
    } else if (normalizedIri.startsWith(termsHashPrefix)) {
        return `dppk:${normalizedIri.slice(termsHashPrefix.length)}`;
    }
    return normalizedIri;
}

function isDppkTerm(id) {
    return typeof id === 'string' && (DPPK_CURIE_REGEX.test(id) || id.startsWith('https://dpp-keystone.org/'));
}

function reportTranslationIssues(reporter, entityIdentifier, transResult, relativePath) {
    if (!transResult.valid) {
        transResult.errors.forEach(err => {
            reporter.report(
                'Translation Integrity',
                'FAIL',
                `[${entityIdentifier}] Translation issue: ${err}`,
                relativePath
            );
        });
    }
}

// --- Audits ---

function auditInconsistentTypes(reporter) {
    ontologyGraph.forEach((term, id) => {
        if (!term['@type']) return;
        const types = Array.isArray(term['@type']) ? term['@type'] : [term['@type']];
        const relativePath = path.relative(PROJECT_ROOT, term._definedIn);

        if (types.includes('owl:Class')) {
            reporter.report(
                'Inconsistent Type Usage',
                'FAIL',
                `Term '${id}' is typed as 'owl:Class' instead of 'rdfs:Class'.`,
                relativePath
            );
        }
        if (types.includes('rdf:Property')) {
            reporter.report(
                'Inconsistent Type Usage',
                'FAIL',
                `Term '${id}' is typed as 'rdf:Property'. Use 'owl:ObjectProperty', 'owl:DatatypeProperty', or 'owl:AnnotationProperty' instead.`,
                relativePath
            );
        }
    });
}

function auditOntologyMetadata(reporter) {
    ontologyFileContents.forEach((content, filePath) => {
        const json = JSON.parse(content);
        const relativePath = path.relative(PROJECT_ROOT, filePath);

        let ontologyInfo = null;

        if (json['@type'] === 'owl:Ontology') {
            ontologyInfo = json;
        } else {
            const graphOntologyInfo = (json['@graph'] || []).find(node => node['@type'] === 'owl:Ontology');
            if (graphOntologyInfo) {
                reporter.report(
                    'Ontology Metadata',
                    'FAIL',
                    `The 'owl:Ontology' declaration must be at the root of the JSON-LD document, not inside the '@graph' array.`,
                    relativePath
                );
                ontologyInfo = graphOntologyInfo;
            }
        }

        if (!ontologyInfo) {
            reporter.report(
                'Ontology Metadata',
                'FAIL',
                `File is missing the main 'owl:Ontology' declaration.`,
                relativePath
            );
            return; // Skip to the next file
        }

        if (ontologyInfo['rdfs:label'] || ontologyInfo['rdfs:comment']) {
            reporter.report(
                'Ontology Metadata',
                'FAIL',
                `Ontology root uses 'rdfs:label' or 'rdfs:comment'. Use 'dcterms:title' and 'dcterms:description' instead.`,
                relativePath
            );
        }

        if (!ontologyInfo['dcterms:title'] || (typeof ontologyInfo['dcterms:title'] === 'string' && String(ontologyInfo['dcterms:title']).trim() === '')) {
            reporter.report(
                'Ontology Metadata',
                'FAIL',
                `The 'owl:Ontology' declaration is missing a 'dcterms:title'.`,
                relativePath
            );
        }
        
        if (!ontologyInfo['dcterms:description'] || (typeof ontologyInfo['dcterms:description'] === 'string' && String(ontologyInfo['dcterms:description']).trim() === '')) {
            reporter.report(
                'Ontology Metadata',
                'WARN',
                `The 'owl:Ontology' declaration is missing a 'dcterms:description'.`,
                relativePath
            );
        }

        const transResult = validateTermTranslations(ontologyInfo, undefined, ['dcterms:title', 'dcterms:description']);
        reportTranslationIssues(reporter, 'Ontology Root', transResult, relativePath);

        if (!ontologyInfo['owl:versionInfo']) {
            reporter.report(
                'Ontology Metadata',
                'FAIL',
                `The 'owl:Ontology' declaration is missing an 'owl:versionInfo'.`,
                relativePath
            );
        }
    });
}

function collectDocumentUriRefs(value, refs = new Set()) {
    if (typeof value === 'string') {
        if (!/\s/.test(value) && (value.startsWith('https://dpp-keystone.org/') || LEGACY_KEYSTONE_HOST_REGEX.test(value))) {
            refs.add(value);
        }
        return refs;
    }
    if (Array.isArray(value)) {
        value.forEach(item => collectDocumentUriRefs(item, refs));
        return refs;
    }
    if (!value || typeof value !== 'object') return refs;

    if (typeof value['@id'] === 'string') {
        refs.add(value['@id']);
    }
    for (const [key, nested] of Object.entries(value)) {
        if (key === '@context' || key === '@id' || key === 'owl:imports' || TEXT_LITERAL_KEYS.has(key)) continue;
        collectDocumentUriRefs(nested, refs);
    }
    return refs;
}

export function auditDocumentUriResolvability(
    reporter,
    { files = ontologyFileContents, specRoot = SPEC_ROOT, ontologyRoot = ONTOLOGY_ROOT } = {}
) {
    const specRootLabel = path.relative(PROJECT_ROOT, specRoot) || specRoot;

    files.forEach((content, filePath) => {
        const json = typeof content === 'string' ? JSON.parse(content) : content;
        const relativePath = path.relative(PROJECT_ROOT, filePath);
        const expectedRel = path.relative(ontologyRoot, filePath).split(path.sep).join('/');
        const expectedCanonicalId = `${CANONICAL_SPEC_URL}ontology/${expectedRel}`;

        // 1. Validate ontology root @id matches its built document URI and exists as a file
        const rootId = json['@id'];
        if (!rootId || typeof rootId !== 'string') {
            reporter.report(
                'URI Resolvability',
                'FAIL',
                `Ontology root is missing an '@id' URI (expected '${expectedCanonicalId}').`,
                relativePath
            );
        } else if (normalizeSpecUrl(rootId) !== expectedCanonicalId) {
            reporter.report(
                'URI Resolvability',
                'FAIL',
                `Ontology root '@id' is '${rootId}', which does not match its resolvable document URI '${expectedCanonicalId}'.`,
                relativePath
            );
        } else {
            const resolvedRoot = resolveLocalSpecFile(rootId, specRoot);
            if (!resolvedRoot || !isExistingFile(resolvedRoot)) {
                reporter.report(
                    'URI Resolvability',
                    'FAIL',
                    `Ontology root '@id' '${rootId}' does not resolve to an existing file in '${specRootLabel}'.`,
                    relativePath
                );
            }
        }

        // 2. Validate owl:imports targets resolve locally for Keystone/relative URIs
        if (json['owl:imports'] !== undefined) {
            const imports = Array.isArray(json['owl:imports']) ? json['owl:imports'] : [json['owl:imports']];
            imports.forEach(imp => {
                const importUrl = typeof imp === 'string' ? imp : imp?.['@id'];
                if (!importUrl || typeof importUrl !== 'string') {
                    reporter.report(
                        'URI Resolvability',
                        'FAIL',
                        `Ontology 'owl:imports' contains an entry without a valid URI '@id'.`,
                        relativePath
                    );
                    return;
                }
                if (importUrl.startsWith('.')) {
                    const resolvedRel = path.resolve(path.dirname(filePath), importUrl);
                    if (!isExistingFile(resolvedRel)) {
                        reporter.report(
                            'URI Resolvability',
                            'FAIL',
                            `Relative owl:import '${importUrl}' does not resolve to an existing local file.`,
                            relativePath
                        );
                    }
                    return;
                }
                const normalizedImport = normalizeSpecUrl(importUrl);
                if (LEGACY_KEYSTONE_HOST_REGEX.test(normalizedImport)) {
                    reporter.report(
                        'URI Resolvability',
                        'FAIL',
                        `owl:import '${importUrl}' uses a legacy Keystone host; expected a URI under '${CANONICAL_SPEC_URL}ontology/'.`,
                        relativePath
                    );
                    return;
                }
                if (normalizedImport.startsWith('https://dpp-keystone.org/')) {
                    const resolvedImport = resolveLocalSpecFile(importUrl, specRoot);
                    if (!resolvedImport || !isExistingFile(resolvedImport)) {
                        reporter.report(
                            'URI Resolvability',
                            'FAIL',
                            `owl:import '${importUrl}' does not resolve to an existing file in '${specRootLabel}'.`,
                            relativePath
                        );
                    }
                }
            });
        }

        // 3. Validate any other Keystone document URI references (outside @context, root @id, owl:imports)
        const refs = new Set();
        for (const [key, value] of Object.entries(json)) {
            if (key === '@context' || key === '@id' || key === 'owl:imports' || TEXT_LITERAL_KEYS.has(key)) continue;
            collectDocumentUriRefs(value, refs);
        }
        refs.forEach(ref => {
            if (LEGACY_KEYSTONE_HOST_REGEX.test(ref)) {
                reporter.report(
                    'URI Resolvability',
                    'FAIL',
                    `Reference '${ref}' uses a legacy Keystone host.`,
                    relativePath
                );
                return;
            }
            const resolvedRef = resolveLocalSpecFile(ref, specRoot);
            if (resolvedRef && !isExistingFile(resolvedRef)) {
                reporter.report(
                    'URI Resolvability',
                    'FAIL',
                    `Keystone document URI '${ref}' does not resolve to an existing file in '${specRootLabel}'.`,
                    relativePath
                );
            }
        });
    });
}

function collectJsonLdFiles(dir, results = []) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            collectJsonLdFiles(fullPath, results);
        } else if (entry.isFile() && entry.name.endsWith('.jsonld')) {
            results.push(fullPath);
        }
    }
    return results;
}

export function auditUnimportedOntologyFiles(
    reporter,
    { versionOntologyRoot = path.join(ONTOLOGY_ROOT, KEYSTONE_VERSION), loaded = loadedFiles } = {}
) {
    if (!fs.existsSync(versionOntologyRoot)) return;
    const resolvedLoaded = new Set(Array.from(loaded, f => path.resolve(f)));
    const allFiles = collectJsonLdFiles(versionOntologyRoot).sort();
    allFiles.forEach(filePath => {
        if (!resolvedLoaded.has(path.resolve(filePath))) {
            const relFromVersion = path.relative(versionOntologyRoot, filePath).split(path.sep).join('/');
            reporter.report(
                'Unimported Ontology Files',
                'FAIL',
                `Ontology file '${relFromVersion}' is not imported (directly or transitively) from dpp-ontology.jsonld.`,
                path.relative(PROJECT_ROOT, filePath)
            );
        }
    });
}

function auditNumericUnits(reporter) {
    const numericRanges = [
        'xsd:decimal', 
        'xsd:float', 
        'xsd:double', 
        'xsd:integer',
        'http://www.w3.org/2001/XMLSchema#decimal',
        'http://www.w3.org/2001/XMLSchema#float',
        'http://www.w3.org/2001/XMLSchema#double',
        'http://www.w3.org/2001/XMLSchema#integer'
    ];

    ontologyGraph.forEach((term, id) => {
        // Resolve range (handle object or string form)
        let range = term['rdfs:range'];
        if (range && typeof range === 'object' && range['@id']) {
            range = range['@id'];
        }

        // Check if it's a numeric property
        if (range && numericRanges.includes(range)) {
            // Check for unit
            const unit = term['dppk:unit'];
            const unitInherited = term['dppk:unitInherited'];

            if (unit === 'unitless') {
                return; // Explicitly no unit
            }

            if (unitInherited === true || unitInherited === 'true') {
                return; // Unit is inherited from container
            }

            if (!unit) {
                const relativePath = path.relative(PROJECT_ROOT, term._definedIn);
                reporter.report(
                    'Numeric Unit Check',
                    'FAIL',
                    `Property '${id}' is numeric (${range}) but missing 'dppk:unit'.`,
                    relativePath
                );
            }
        }
    });
}

function auditSchemaMappings(reporter) {
    const usedIRIs = new Set();
    if (!fs.existsSync(SCHEMA_ROOT)) return usedIRIs;

    function checkSchemaProperties(schemaObj, schemaFile) {
        if (!schemaObj || typeof schemaObj !== 'object') return;

        // Check properties block
        if (schemaObj.properties) {
            for (const propName of Object.keys(schemaObj.properties)) {
                // Skip JSON-LD keywords that might be in properties (e.g. @type)
                if (propName.startsWith('@')) continue;

                if (!contextMap.has(propName)) {
                    reporter.report(
                        'Schema Mapping Integrity',
                        'FAIL',
                        `Schema property '${propName}' is not defined in any loaded Context.`,
                        path.relative(PROJECT_ROOT, schemaFile)
                    );
                } else {
                    const mappings = contextMap.get(propName);
                    mappings.forEach(mapping => {
                        const iri = mapping.iri;
                        if (isJsonLdKeyword(iri)) return;
                        if (isExternalVocabularyIRI(iri)) return;
                        const compactIRI = getCompactIRI(iri);
                        
                        if (ontologyGraph.has(iri)) {
                            usedIRIs.add(iri);
                        } else if (ontologyGraph.has(compactIRI)) {
                            usedIRIs.add(compactIRI);
                        } else {
                             reporter.report(
                                'Schema Mapping Integrity',
                                'FAIL',
                                `Schema property '${propName}' maps to '${compactIRI}' which is NOT defined in the Ontology.`,
                                path.relative(PROJECT_ROOT, schemaFile)
                            );
                        }
                    });
                }
            }
        }

        // Recurse into definitions/properties/items
        for (const key of Object.keys(schemaObj)) {
            if (typeof schemaObj[key] === 'object') {
                checkSchemaProperties(schemaObj[key], schemaFile);
            }
        }
    }

    function getFiles(dir) {
        let results = [];
        const list = fs.readdirSync(dir);
        list.forEach(file => {
            file = path.join(dir, file);
            const stat = fs.statSync(file);
            if (stat && stat.isDirectory()) {
                results = results.concat(getFiles(file));
            } else if (file.endsWith('.schema.json')) {
                results.push(file);
            }
        });
        return results;
    }

    const files = getFiles(SCHEMA_ROOT);
    files.forEach(filePath => {
        const content = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        checkSchemaProperties(content, filePath);
    });

    return usedIRIs;
}

function auditDocumentation(reporter) {
    ontologyGraph.forEach((term, id) => {
        const relativePath = path.relative(PROJECT_ROOT, term._definedIn);

        // Check Label
        let hasLabel = false;
        if (term['rdfs:label']) {
            if (typeof term['rdfs:label'] === 'string') hasLabel = true;
            else if (Array.isArray(term['rdfs:label'])) {
                // Check for English label
                if (term['rdfs:label'].some(l => l['@language'] === 'en')) hasLabel = true;
            } else if (term['rdfs:label']['@value']) {
                 hasLabel = true; // Simplified check
            }
        }

        if (!hasLabel) {
            reporter.report(
                'Documentation Completeness',
                'FAIL',
                `Term '${id}' is missing an English rdfs:label.`,
                relativePath
            );
        }

        // Check Comment
        if (!term['rdfs:comment']) {
            reporter.report(
                'Documentation Completeness',
                'FAIL',
                `Term '${id}' is missing an rdfs:comment.`,
                relativePath
            );
        }
    });
}

function auditDeadCode(reporter, schemaUsedIRIs, contextMappedIRIs) {
    // Mark-and-Sweep Reachability Analysis
    // 1. Roots: Terms used in Schemas (schemaUsedIRIs) AND terms mapped in Contexts (contextMappedIRIs)
    // 2. Edges: References within Ontology Terms (predicates, objects)
    
    const aliveIRIs = new Set([...schemaUsedIRIs, ...contextMappedIRIs]);
    const queue = Array.from(aliveIRIs);

    // Add specific roots that might not be in schemas but are entry points
    const extraRoots = [
        'dppk:DigitalProductPassport', // Root class
    ];
    
    extraRoots.forEach(root => {
        if (ontologyGraph.has(root) && !aliveIRIs.has(root)) {
            aliveIRIs.add(root);
            queue.push(root);
        }
    });

    while (queue.length > 0) {
        const currentId = queue.shift();
        const term = ontologyGraph.get(currentId);

        if (!term) continue; // Should not happen if graph is consistent, but safety first

        // Find all references *out* from this term
        // (i.e., this term uses X, so X is alive)
        for (const [key, value] of Object.entries(term)) {
            // Check the key (predicate) - e.g. "dppk:unit"
            if (isDppkTerm(key)) {
                const resolvedKey = ontologyGraph.has(key) ? key : getCompactIRI(key);
                if (ontologyGraph.has(resolvedKey) && !aliveIRIs.has(resolvedKey)) {
                    aliveIRIs.add(resolvedKey);
                    queue.push(resolvedKey);
                }
            }

            // Check the values (objects)
            const values = Array.isArray(value) ? value : [value];
            values.forEach(item => {
                let target = null;
                if (typeof item === 'string') {
                    target = item;
                } else if (item && typeof item === 'object' && item['@id']) {
                    target = item['@id'];
                }

                if (target) {
                    // Check if target is a dppk term
                    if (isDppkTerm(target)) {
                        const resolvedTarget = ontologyGraph.has(target) ? target : getCompactIRI(target);
                        if (ontologyGraph.has(resolvedTarget) && !aliveIRIs.has(resolvedTarget)) {
                            aliveIRIs.add(resolvedTarget);
                            queue.push(resolvedTarget);
                        }
                    }
                }
            });
        }
    }

    // 3. Report dead terms
    ontologyGraph.forEach((term, id) => {
        // Skip some common infrastructure terms if needed
        if (DPPK_CURIE_REGEX.test(id)) {
            if (isDeprecated(term)) return;
            if (!aliveIRIs.has(id)) {
                 const relativePath = path.relative(PROJECT_ROOT, term._definedIn);
                 reporter.report(
                    'Dead Code Detection',
                    'WARN',
                    `Term '${id}' is defined in Ontology but is unreachable from Schemas.`,
                    relativePath
                );
            }
        }
    });
}

function auditTranslations(reporter) {
    ontologyGraph.forEach((term, id) => {
        // Only validate our own terms
        if (DPPK_CURIE_REGEX.test(id)) {
            const result = validateTermTranslations(term);
            const relativePath = path.relative(PROJECT_ROOT, term._definedIn);
            reportTranslationIssues(reporter, id, result, relativePath);
        }
    });
}

function getTransitiveImports(filePath, visited = new Set()) {
    if (visited.has(filePath)) return visited;
    visited.add(filePath);
    const imports = fileImports.get(filePath) || new Set();
    imports.forEach(imp => {
        getTransitiveImports(imp, visited);
    });
    return visited;
}

function extractReferences(termObj, refs = new Set()) {
    for (const [key, value] of Object.entries(termObj)) {
        if (key.startsWith('@') && key !== '@type') continue;

        if (isDppkTerm(key)) {
            refs.add(key);
        }

        const values = Array.isArray(value) ? value : [value];
        values.forEach(item => {
            if (typeof item === 'string') {
                if (isDppkTerm(item)) {
                    refs.add(item);
                }
            } else if (typeof item === 'object' && item !== null) {
                if (item['@id'] && isDppkTerm(item['@id'])) {
                    refs.add(item['@id']);
                }
                extractReferences(item, refs);
            }
        });
    }
    return refs;
}

function auditSelfContainedImports(reporter) {
    ontologyFileContents.forEach((content, filePath) => {
        const json = JSON.parse(content);
        const relativePath = path.relative(PROJECT_ROOT, filePath);
        
        const allowedFiles = getTransitiveImports(filePath, new Set());
        
        const allowedTerms = new Set();
        allowedFiles.forEach(file => {
            const definedHere = fileDefinedTerms.get(file);
            if (definedHere) {
                definedHere.forEach(t => allowedTerms.add(t));
            }
        });

        const fileContext = (json['@context'] && typeof json['@context'] === 'object' && !Array.isArray(json['@context']))
            ? json['@context']
            : {};

        const graph = json['@graph'] || [];
        graph.forEach(term => {
            const termId = term['@id'] || 'unknown';
            const refs = new Set();
            extractReferences(term, refs);

            refs.forEach(ref => {
                let expanded = ref;
                if (DPPK_CURIE_REGEX.test(ref)) {
                    const colonIndex = ref.indexOf(':');
                    const prefix = ref.slice(0, colonIndex);
                    const localName = ref.slice(colonIndex + 1);
                    const declaredBase = fileContext[prefix];
                    if (typeof declaredBase === 'string' && (declaredBase.endsWith('#') || declaredBase.endsWith('/'))) {
                        expanded = `${declaredBase}${localName}`;
                    } else if (prefix === 'dppk') {
                        expanded = `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms#${localName}`;
                    } else {
                        const sub = prefix.slice('dppk-'.length);
                        expanded = `https://dpp-keystone.org/spec/${KEYSTONE_VERSION}/terms/${sub}#${localName}`;
                    }
                }
                
                const compact = getCompactIRI(expanded);
                const resolvedTerm = ontologyGraph.get(ref) || ontologyGraph.get(expanded) || ontologyGraph.get(compact);
                
                if (resolvedTerm) {
                    if (!allowedTerms.has(ref) && !allowedTerms.has(expanded) && !allowedTerms.has(compact)) {
                        const definingFile = resolvedTerm._definedIn;
                        const definingFileName = definingFile ? path.basename(definingFile) : 'an unknown file';
                        
                        reporter.report(
                            'Self-Contained Imports',
                            'FAIL',
                            `Term '${termId}' references '${ref}' but it is not defined locally or in any imported ontology. Please add an owl:import for ${definingFileName}.`,
                            relativePath
                        );
                    }
                }
            });
        });
    });
}

export function auditTermCollisions(reporter) {
    for (const [termId, defs] of termDefinitions.entries()) {
        const activeDefs = defs.filter(d => !isDeprecated(d.term));
        if (activeDefs.length > 1) {
            const files = activeDefs.map(d => path.relative(PROJECT_ROOT, d.filePath)).join(', ');
            reporter.report(
                'Ontology Collision Integrity',
                'FAIL',
                `Term '${termId}' is defined multiple times across active (non-deprecated) ontology files: ${files}`,
                activeDefs[0].filePath
            );
        }
    }
}

function isExternalVocabularyIRI(iri) {
    if (isDppkTerm(iri)) return false;
    return iri.startsWith('http://') || iri.startsWith('https://') || iri.startsWith('urn:');
}

export function auditContextMappings(reporter) {
    contextMap.forEach((mappings, term) => {
        mappings.forEach(mapping => {
            const iri = mapping.iri;
            if (isJsonLdKeyword(iri)) return;
            if (isExternalVocabularyIRI(iri)) return;
            const compactIRI = getCompactIRI(iri);
            
            if (!ontologyGraph.has(iri) && !ontologyGraph.has(compactIRI)) {
                reporter.report(
                    'Context Mapping Integrity',
                    'FAIL',
                    `Context maps term '${term}' to '${compactIRI}', but this IRI is NOT defined anywhere in the Ontology.`,
                    path.relative(PROJECT_ROOT, mapping.file)
                );
            }
        });
    });
}

// --- Main Execution ---
async function run() {
    console.log('🚀 Starting Ontology Integrity Suite...');
    const reporter = new IntegrityReporter();

    // 1. Load Main Ontology
    const entryPoint = path.join(ONTOLOGY_ROOT, KEYSTONE_VERSION, 'dpp-ontology.jsonld');
    console.log(`📂 Loading ontologies starting from: ${path.relative(PROJECT_ROOT, entryPoint)}`);
    loadOntologyFile(entryPoint);
    console.log(`   Loaded ${ontologyGraph.size} terms from ${loadedFiles.size} files.`);

    // 2. Load Contexts
    console.log(`📂 Loading contexts from: ${path.relative(PROJECT_ROOT, CONTEXT_ROOT)}`);
    loadContexts();
    console.log(`   Loaded ${contextMap.size} context mappings.`);

    // 3. Run Audits
    console.log('🕵️  Running audits...');
    auditTermCollisions(reporter);
    auditInconsistentTypes(reporter);
    auditOntologyMetadata(reporter);
    auditDocumentUriResolvability(reporter);
    auditUnimportedOntologyFiles(reporter);
    auditNumericUnits(reporter);
    const usedIRIs = auditSchemaMappings(reporter);
    
    // Collect all IRIs mapped in Contexts
    const contextMappedIRIs = new Set();
    contextMap.forEach((mappings) => {
        mappings.forEach(mapping => {
            const iri = mapping.iri;
            if (isJsonLdKeyword(iri)) return;
            contextMappedIRIs.add(iri);
            const compactIRI = getCompactIRI(iri);
            contextMappedIRIs.add(compactIRI);
        });
    });

    auditDocumentation(reporter);
    auditTranslations(reporter);
    auditDeadCode(reporter, usedIRIs, contextMappedIRIs);
    auditSelfContainedImports(reporter);
    auditContextMappings(reporter);

    // 4. Report
    reporter.printSummary();
}

if (path.resolve(process.argv[1] || '') === path.resolve(__filename)) {
    run().catch(err => {
        console.error('Fatal Error:', err);
        process.exit(1);
    });
}
