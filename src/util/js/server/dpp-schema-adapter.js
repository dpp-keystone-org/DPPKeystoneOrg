import { parse as jsoncParse } from 'jsonc-parser';
import { promises as fs } from 'fs';
import { transform, buildDictionary } from '../common/transformation/dpp-schema-logic.js';

// Version-keyed dictionary cache with memoization to avoid re-building on every call
const dictionariesByVersion = new Map();

/**
 * Loader function for the server-side environment using fs.
 * @param {string} filePath - The file system path to the ontology file.
 * @param {string} [version] - Optional specification version to substitute for {{VERSION}} placeholders.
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
    await buildDictionary(ontologyPaths, (p) => loader(p, version), documentLoader, dictionary, version);
    
    return transform(productDoc, options, dictionary);
}
