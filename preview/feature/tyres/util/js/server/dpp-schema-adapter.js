import { parse as jsoncParse } from 'jsonc-parser';
import { promises as fs } from 'fs';
import { transform, buildDictionary } from '../common/transformation/dpp-schema-logic.js?v=1796828198708';

// Version-keyed dictionary cache with in-flight promise deduplication
const dictionariesByVersion = new Map();
const dictionaryPromisesByVersion = new Map();

/**
 * Loader function for the server-side environment using fs.
 * @param {string} filePath - The file system path to the ontology file.
 * @param {string} [version] - Optional specification version to substitute for v3 placeholders.
 * @returns {Promise<object>} - A promise that resolves to the JSON content.
 */
async function loader(filePath, version) {
    let content = await fs.readFile(filePath, 'utf-8');
    if (version) {
        content = content.replace(/\{\{VERSION\}\}/g, version);
    }
    return jsoncParse(content);
}

/**
 * The server-side DPP transformer. It uses a profile-based engine to transform DPP data.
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
            pending = buildDictionary(ontologyPaths, (p) => loader(p, version), documentLoader, dictionary, version)
                .catch((err) => {
                    dictionaryPromisesByVersion.delete(cacheKey);
                    throw err;
                });
            dictionaryPromisesByVersion.set(cacheKey, pending);
        }
        await pending;
    }
    
    return transform(productDoc, options, dictionary);
}
