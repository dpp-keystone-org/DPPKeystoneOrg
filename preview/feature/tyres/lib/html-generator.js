import { renderProductPage, detectTableStructure } from '../util/js/common/rendering/dpp-html-renderer.js?v=1796840269629';
import { KEYSTONE_VERSION, isSpecUrl, specUrlToRelativePath } from './keystone-version.js?v=1796840269629';
import { SPEC_URL_TO_SECTOR_MAP } from './sector-mappings.js?v=1796840269629';

// Re-export for testing compatibility
export { detectTableStructure };

/**
 * Generates a standalone HTML product page from a DPP JSON object.
 * Orchestrates CSS fetching, JSON-LD generation, and HTML rendering.
 * 
 * @param {Object} dppJson - The Digital Product Passport data.
 * @param {string|Object} [optionsOrCssUrl] - Optional URL for a custom stylesheet OR an options object { customCssUrl, includeSchema }.
 * @returns {Promise<string>} The complete HTML string.
 */
export async function generateHTML(dppJson, optionsOrCssUrl) {
  if (!dppJson) {
    throw new Error("DPP JSON is required");
  }

  const options = typeof optionsOrCssUrl === 'string'
    ? { customCssUrl: optionsOrCssUrl }
    : (optionsOrCssUrl || {});

  const { customCssUrl, includeSchema = true } = options;

  // 1. Fetch CSS
  let cssContent = '';
  try {
    const response = await fetch('../branding/css/dpp-product-page.css');
    if (response.ok) {
      cssContent = await response.text();
    } else {
      console.warn("Failed to load DPP CSS, using default styles.");
    }
  } catch (e) {
    console.warn("Could not fetch CSS (likely running in non-browser env without fetch polyfill), using default styles.", e);
  }

  // 2. Generate JSON-LD (Schema.org)
  let jsonLdString = null;
  if (includeSchema) {
    try {
      // Dynamically import the adapter
      const { transformDpp } = await import('../util/js/client/dpp-schema-adapter.js?v=1796840269629');

      // Determine correct ontology path
      let ontologyPath = `../ontology/${KEYSTONE_VERSION}/dpp-ontology.jsonld`;
      try {
        const specCheck = await fetch(`../spec/ontology/${KEYSTONE_VERSION}/dpp-ontology.jsonld`, { method: 'HEAD' });
        if (specCheck.ok) {
          ontologyPath = `../spec/ontology/${KEYSTONE_VERSION}/dpp-ontology.jsonld`;
        }
      } catch (ignore) { }

      const ontologyPaths = [ontologyPath];

      // Custom Document Loader
      const localDocumentLoader = async (url) => {
        if (isSpecUrl(url)) {
          const isDist = ontologyPath.includes('/spec/');
          const relativePath = specUrlToRelativePath(url, isDist ? '../spec/' : '../');
          try {
            const response = await fetch(relativePath);
            if (!response.ok) throw new Error('404');
            const document = await response.json();
            return { contextUrl: null, documentUrl: url, document: document };
          } catch (e) {
            console.warn(`Failed to fetch local context for ${url}, falling back to network.`);
          }
        }
        const response = await fetch(url, { headers: { 'Accept': 'application/ld+json, application/json' } });
        const document = await response.json();
        return { contextUrl: null, documentUrl: url, document: document };
      };

      console.log("DPP HTML Generator Debug: Calling transformDpp with:", dppJson);
      const transformed = await transformDpp(dppJson, {
        profile: 'schema.org',
        ontologyPaths: ontologyPaths,
        documentLoader: localDocumentLoader,
        version: KEYSTONE_VERSION
      });
      console.log("DPP HTML Generator Debug: Result from transformDpp:", transformed);

      if (transformed) {
        jsonLdString = JSON.stringify(transformed, null, 2);
      }
    } catch (e) {
      console.warn("Failed to generate JSON-LD:", e);
      console.log("DPP HTML Generator Debug: JSON-LD generation error:", e);
    }
  }

  // 3. Render Page
  let ontologyMap = null;
  try {
    const { loadOntology } = await import('./ontology-loader.js?v=1796840269629');
    let sector = 'dpp';
    if (Array.isArray(dppJson.contentSpecificationIds) && dppJson.contentSpecificationIds.length > 0) {
      for (const specId of dppJson.contentSpecificationIds) {
        if (typeof specId === 'string' && Object.prototype.hasOwnProperty.call(SPEC_URL_TO_SECTOR_MAP, specId)) {
          sector = SPEC_URL_TO_SECTOR_MAP[specId];
          break;
        }
      }
      if (sector === 'dpp') {
        for (const specId of dppJson.contentSpecificationIds) {
          if (typeof specId !== 'string') continue;
          const match = specId.match(/^([a-zA-Z0-9\-]+)-product-dpp/);
          if (match) {
            sector = match[1];
            break;
          }
          const lowerSpecId = specId.toLowerCase();
          if (lowerSpecId.includes('battery')) {
            sector = 'battery-ev';
            break;
          } else if (lowerSpecId.includes('textile')) {
            sector = 'textile';
            break;
          } else if (lowerSpecId.includes('steel') || lowerSpecId.includes('iron')) {
            sector = 'iron-steel';
            break;
          } else if (lowerSpecId.includes('construction')) {
            sector = 'construction';
            break;
          } else if (lowerSpecId.includes('electronic')) {
            sector = 'electronics';
            break;
          } else if (lowerSpecId.includes('tyre')) {
            sector = 'tyre';
            break;
          }
        }
      }
    }
    ontologyMap = await loadOntology(sector);
  } catch (e) {
    console.warn("Could not load ontology for HTML rendering", e);
  }

  return renderProductPage({
    dppData: dppJson,
    css: cssContent,
    jsonLd: jsonLdString,
    customCssUrl: customCssUrl,
    ontologyMap: ontologyMap,
    language: options.language || 'en'
  });
}
