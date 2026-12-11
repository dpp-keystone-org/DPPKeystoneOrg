import { transform, buildDictionary } from '../common/transformation/dpp-schema-logic.js?v=1797003536350';

// Version-keyed dictionary cache with in-flight promise deduplication
const dictionariesByVersion = new Map();
const dictionaryPromisesByVersion = new Map();

/**
 * Loader function for the client-side environment using fetch.
 * @param {string} path - The URL path to the ontology file.
 * @returns {Promise<object>} - A promise that resolves to the JSON content.
 */
async function loader(path) {
    const resp = await fetch(path);
    if (resp && resp.ok === false) {
        throw new Error(`Failed to fetch ontology at ${path}: ${resp.status}`);
    }
    return resp.json();
}

/**
 * The client-side DPP transformer. It uses a profile-based engine to transform DPP data.
 * @param {object} productDoc - The raw DPP JSON document.
 * @param {object} options - The transformation options.
 * @param {string} options.profile - The name of the target profile (e.g., 'schema.org').
 * @param {string[]} options.ontologyPaths - An array of paths to ontology files.
 * @param {Function} options.documentLoader - The JSON-LD document loader.
 * @param {string} [options.version] - The Keystone specification version (e.g., 'v3').
 * @returns {Promise<Array>} A promise that resolves to an array of transformed objects.
 */
export async function transformDpp(productDoc, options) {
    const { ontologyPaths, documentLoader, version } = options;
    const cacheKey = version || 'default';
    let dictionary = dictionariesByVersion.get(cacheKey);
    if (!dictionary) {
        dictionary = {};
        dictionariesByVersion.set(cacheKey, dictionary);
    }
    if (Object.keys(dictionary).length === 0) {
        let pending = dictionaryPromisesByVersion.get(cacheKey);
        if (!pending) {
            console.log("DPP Adapter Debug: Building dictionary with paths:", ontologyPaths);
            pending = buildDictionary(ontologyPaths, loader, documentLoader, dictionary, version)
                .catch((err) => {
                    dictionaryPromisesByVersion.delete(cacheKey);
                    throw err;
                });
            dictionaryPromisesByVersion.set(cacheKey, pending);
        }
        await pending;
        console.log("DPP Adapter Debug: Dictionary built. Transforming...");
    }
    
    return transform(productDoc, options, dictionary);
}
