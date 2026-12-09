/**
 * Common HTML Renderer for Digital Product Passports.
 * Transforms DPP JSON into a visual HTML string.
 */

/**
 * Helper to safely escape HTML special characters to prevent XSS injection.
 * @param {any} str
 * @returns {string}
 */
export function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

const RASTER_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]+$/i;

/**
 * Sanitizes URLs for use in HTML attributes (accepts http, https, relative, or base64 raster data:image).
 * Blocks dangerous URI schemes (javascript:, vbscript:) and executable SVG data: URIs.
 * @param {string} url
 * @returns {string}
 */
export function sanitizeUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (/^(?:javascript|vbscript):/i.test(trimmed)) return '';
    if (/^data:/i.test(trimmed)) {
        return RASTER_DATA_IMAGE_RE.test(trimmed) ? escapeHtml(trimmed) : '';
    }
    return escapeHtml(trimmed);
}

const MAX_TRAVERSAL_DEPTH = 64;

function assertMaxNestingDepth(root, maxDepth = MAX_TRAVERSAL_DEPTH) {
    if (!root || typeof root !== 'object') return;
    const stack = [{ node: root, depth: 0 }];
    while (stack.length > 0) {
        const { node, depth } = stack.pop();
        if (depth > maxDepth) {
            throw new Error(`Maximum nesting depth (${maxDepth}) exceeded`);
        }
        if (Array.isArray(node)) {
            for (let i = 0; i < node.length; i++) {
                const item = node[i];
                if (item && typeof item === 'object') {
                    stack.push({ node: item, depth: depth + 1 });
                }
            }
        } else {
            const values = Object.values(node);
            for (let i = 0; i < values.length; i++) {
                const val = values[i];
                if (val && typeof val === 'object') {
                    stack.push({ node: val, depth: depth + 1 });
                }
            }
        }
    }
}

/**
 * Helper to safely format and escape values for table cells.
 */
function formatCellValue(val, depth = 0) {
    if (depth > MAX_TRAVERSAL_DEPTH) {
        throw new Error(`Maximum nesting depth (${MAX_TRAVERSAL_DEPTH}) exceeded`);
    }
    if (val === undefined || val === null || val === '') return '-';
    if (typeof val === 'object') {
        if (Array.isArray(val)) return val.map((item) => formatCellValue(item, depth + 1)).join(', ');
        // For objects like translated strings {"en": "Value"} or simple key-value pairs
        const vals = Object.values(val);
        if (vals.length > 0 && vals.every(v => typeof v === 'string' || typeof v === 'number')) {
            return vals.map(v => escapeHtml(v)).join(', ');
        }
        return escapeHtml(JSON.stringify(val));
    }
    return escapeHtml(String(val));
}

/**
 * Heuristic to detect if an object should be rendered as a matrix table.
 * Returns true if children are objects sharing significant keys.
 * @param {Object} obj 
 * @returns {boolean}
 */
export function detectTableStructure(obj) {
    if (typeof obj !== 'object' || obj === null) return false;

    const rowKeys = Object.keys(obj).filter(k => !k.startsWith('@'));
    if (rowKeys.length === 0) return false;

    let objectChildCount = 0;
    const allUniqueSubKeys = new Set();

    // Pass 1: Check children type and collect all unique column keys for object children
    for (const key of rowKeys) {
        const val = obj[key];
        if (typeof val === 'object' && val !== null && !Array.isArray(val) && Object.keys(val).length > 0) {
            objectChildCount++;
            Object.keys(val).forEach(k => allUniqueSubKeys.add(k));
        }
    }

    if (objectChildCount === 0) return false;

    // Pass 2: Check density only on object children
    let totalActualCells = 0;
    for (const key of rowKeys) {
        const val = obj[key];
        if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
            totalActualCells += Object.keys(val).length;
        }
    }

    const theoreticalCells = objectChildCount * allUniqueSubKeys.size;
    const density = theoreticalCells === 0 ? 0 : totalActualCells / theoreticalCells;

    if (objectChildCount < 2 && allUniqueSubKeys.size < 3) return false;

    return density > 0.5;
}

const SAFE_BCP47_LANG_RE = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/;
const DANGEROUS_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function normalizeLanguageTag(language) {
    if (typeof language !== 'string') return 'en';
    const trimmed = language.trim();
    if (!trimmed || DANGEROUS_PROTO_KEYS.has(trimmed) || !SAFE_BCP47_LANG_RE.test(trimmed)) {
        return 'en';
    }
    return trimmed;
}

/**
 * Resolves a human-readable display label for a property key.
 * Prioritizes localized ontology labels matching the specified language.
 * @param {string} key Property path or key.
 * @param {Map} [ontologyMap] Map of ontology definitions.
 * @param {string} [language] 2-letter language code.
 * @returns {string}
 */
export function getDisplayLabel(key, ontologyMap = null, language = 'en', defaultFallback = null) {
    const safeLang = normalizeLanguageTag(language);
    if (ontologyMap && ontologyMap.has(key)) {
        const info = ontologyMap.get(key);
        if (info && info.label) {
            if (typeof info.label === 'object') {
                if (
                    Object.prototype.hasOwnProperty.call(info.label, safeLang) &&
                    typeof info.label[safeLang] === 'string' &&
                    info.label[safeLang]
                ) {
                    return info.label[safeLang];
                }
                if (
                    Object.prototype.hasOwnProperty.call(info.label, 'en') &&
                    typeof info.label.en === 'string' &&
                    info.label.en
                ) {
                    return info.label.en;
                }
            } else if (typeof info.label === 'string') {
                return info.label;
            }
        }
    }
    return defaultFallback !== null ? defaultFallback : key;
}

/**
 * Recursive helper to render a single value.
 * @param {string} key 
 * @param {any} value 
 * @returns {string} HTML string
 */
function renderValue(key, value, ontologyMap = null, language = 'en', depth = 0) {
    if (depth > MAX_TRAVERSAL_DEPTH) {
        throw new Error(`Maximum nesting depth (${MAX_TRAVERSAL_DEPTH}) exceeded`);
    }
    if (value === null || value === undefined) return '';

    const rawLabel = getDisplayLabel(key, ontologyMap, language);
    const displayLabel = escapeHtml(rawLabel);

    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        let displayValue = escapeHtml(value);
        if (ontologyMap && ontologyMap.has(key)) {
            const info = ontologyMap.get(key);
            if (info && info.unit && String(info.unit).toLowerCase() !== 'unitless') {
                displayValue = `${displayValue} ${escapeHtml(info.unit)}`;
            }
        }
        return `<div class="dpp-field"><span class="dpp-label">${displayLabel}:</span> <span class="dpp-value">${displayValue}</span></div>`;
    }

    if (typeof value === 'object' && !Array.isArray(value)) {
        // Check for Table Structure
        if (detectTableStructure(value)) {
            // Separate scalar and object children
            const scalarKeys = [];
            const objectKeys = [];
            Object.keys(value).forEach(k => {
                if (k.startsWith('@')) return;
                const v = value[k];
                if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
                    objectKeys.push(k);
                } else {
                    scalarKeys.push(k);
                }
            });

            let scalarContent = '';
            scalarKeys.forEach(k => {
                scalarContent += renderValue(k, value[k], ontologyMap, language, depth + 1);
            });

            // Collect all unique columns from object rows
            const allColumns = new Set();
            objectKeys.forEach(rowKey => {
                const row = value[rowKey];
                Object.keys(row).forEach(k => {
                    if (!k.startsWith('@')) allColumns.add(k);
                });
            });
            const sortedCols = Array.from(allColumns).sort();

            const headers = ['Metric', ...sortedCols].map(h => `<th>${escapeHtml(h)}</th>`).join('');

            const rows = objectKeys.map(rowKey => {
                const rowData = value[rowKey];
                let rowUnit = '';
                if (ontologyMap && ontologyMap.has(rowKey)) {
                    const info = ontologyMap.get(rowKey);
                    if (info && info.unit && info.unit !== 'unitless') rowUnit = ` (${escapeHtml(info.unit)})`;
                }
                const cells = sortedCols.map(col => `<td>${formatCellValue(rowData[col])}</td>`).join('');
                return `<tr><td><strong>${escapeHtml(rowKey)}${rowUnit}</strong></td>${cells}</tr>`;
            }).join('');

            return `
                <div class="dpp-card">
                    <h4>${displayLabel}</h4>
                    ${scalarContent ? `<div class="dpp-card-content" style="margin-bottom: 1rem;">${scalarContent}</div>` : ''}
                    <table>
                        <thead><tr>${headers}</tr></thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            `;
        }

        // Recursive Standard Object Rendering
        let childContent = '';
        Object.keys(value).forEach(k => {
            if (!k.startsWith('@')) {
                childContent += renderValue(k, value[k], ontologyMap, language, depth + 1);
            }
        });

        let cardUnit = '';
        if (ontologyMap && ontologyMap.has(key)) {
            const info = ontologyMap.get(key);
            if (info && info.unit && info.unit !== 'unitless') cardUnit = ` <span class="dpp-unit">(${escapeHtml(info.unit)})</span>`;
        }

        return `
            <div class="dpp-card">
                <h4>${displayLabel}${cardUnit}</h4>
                <div class="dpp-card-content">
                    ${childContent}
                </div>
            </div>
        `;
    }

    if (Array.isArray(value)) {
        if (value.length === 0) return '';

        // Check for Array of Objects (Potential Table)
        const isArrayOfObjects = value.every(item => typeof item === 'object' && item !== null && !Array.isArray(item));

        if (isArrayOfObjects) {
            // Collect all keys, ignoring JSON-LD @ keys
            const allKeys = new Set();
            value.forEach(item => {
                Object.keys(item).forEach(k => {
                    if (!k.startsWith('@')) allKeys.add(k);
                });
            });
            const sortedKeys = Array.from(allKeys).sort();

            const headers = sortedKeys.map(h => {
                let cellUnit = '';
                if (ontologyMap && ontologyMap.has(h)) {
                    const info = ontologyMap.get(h);
                    if (info && info.unit && info.unit !== 'unitless') cellUnit = ` (${escapeHtml(info.unit)})`;
                }
                return `<th>${escapeHtml(h)}${cellUnit}</th>`;
            }).join('');

            const rows = value.map(item => {
                const cells = sortedKeys.map(key => `<td>${formatCellValue(item[key])}</td>`).join('');
                return `<tr>${cells}</tr>`;
            }).join('');

            return `
                <div class="dpp-card">
                    <h4>${displayLabel}</h4>
                    <table>
                        <thead><tr>${headers}</tr></thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            `;
        }

        // Array of Primitives
        const listItems = value.map(item => `<li>${escapeHtml(item)}</li>`).join('');
        return `
            <div class="dpp-field dpp-field-list">
                <span class="dpp-label">${displayLabel}:</span>
                <span class="dpp-value"><ul>${listItems}</ul></span>
            </div>
        `;
    }

    return `<div class="dpp-field"><span class="dpp-label">${displayLabel}:</span> (Unknown Type)</div>`;
}

function resolveLocalizedString(value, safeLanguage) {
    if (typeof value === 'string') {
        return value;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const baseLang = safeLanguage.includes('-') ? safeLanguage.split('-')[0] : null;
        const candidates = [safeLanguage, ...(baseLang ? [baseLang] : []), 'en'];
        for (const lang of candidates) {
            if (
                Object.prototype.hasOwnProperty.call(value, lang) &&
                typeof value[lang] === 'string' &&
                value[lang].trim() !== ''
            ) {
                return value[lang];
            }
        }
        for (const key of Object.keys(value)) {
            if (typeof value[key] === 'string' && value[key].trim() !== '') {
                return value[key];
            }
        }
    }
    return '';
}

/**
 * Generates a complete HTML string for the product page.
 * @param {object} options
 * @param {object} options.dppData - The raw DPP JSON.
 * @param {string} [options.css] - The CSS string to embed.
 * @param {string} [options.jsonLd] - The JSON-LD string to embed (without script tags).
 * @param {string} [options.customCssUrl] - Optional external CSS URL (must use https://).
 * @returns {string} The full HTML document.
 */
export function renderProductPage({ dppData, css, jsonLd, customCssUrl, ontologyMap, language = 'en', cspNonce = null }) {
    if (!dppData) throw new Error("DPP JSON is required");
    assertMaxNestingDepth(dppData, MAX_TRAVERSAL_DEPTH);
    const safeLanguage = normalizeLanguageTag(language);

    // Prevent </script> breakout injection in embedded JSON-LD
    const jsonLdScript = jsonLd
        ? `<script type="application/ld+json">
${jsonLd.replace(/</g, '\\u003c')}
</script>`
        : '';

    const rawCssContent = css || `
        body { font-family: sans-serif; padding: 20px; }
        pre { background: #f4f4f4; padding: 10px; overflow-x: auto; }
    `;
    // Prevent </style> breakout injection inside embedded stylesheet
    const cssContent = String(rawCssContent).replace(/<\/style/gi, '<\\/style');

    const rawProductName = resolveLocalizedString(dppData.productName, safeLanguage);
    const productName = escapeHtml(rawProductName || "Untitled Product");
    const uniqueId = escapeHtml(dppData.uniqueProductIdentifier || dppData.id || "N/A");

    // Extract & sanitize Images
    let images = [];
    if (dppData.image && Array.isArray(dppData.image)) {
        images = dppData.image.filter(img => img && img.url).map(img => ({
            url: sanitizeUrl(img.url),
            title: escapeHtml(img.resourceTitle || img.name || rawProductName || "Product Image")
        })).filter(img => img.url.length > 0);
    }

    // --- Hero Section Generation ---
    let heroImageHtml = '';
    let carouselScript = '';

    if (images.length === 0) {
        heroImageHtml = '<div class="dpp-hero-placeholder">No Image Available</div>';
    } else if (images.length === 1) {
        heroImageHtml = `
            <div class="dpp-hero-image">
                <img src="${images[0].url}" alt="${images[0].title}" style="max-width: 100%; height: auto;">
            </div>`;
    } else {
        // Carousel Logic
        const slidesHtml = images.map((img, index) => `
            <div class="dpp-carousel-slide ${index === 0 ? 'active' : ''}" data-index="${index}">
                <img src="${img.url}" alt="${img.title}">
                <div class="dpp-carousel-caption">${img.title}</div>
            </div>
        `).join('');

        const indicatorsHtml = images.map((_, index) => `
            <span class="dpp-indicator ${index === 0 ? 'active' : ''}" data-slide-index="${index}"></span>
        `).join('');

        heroImageHtml = `
            <div class="dpp-carousel-container" id="heroCarousel">
                <div class="dpp-carousel-slides">
                    ${slidesHtml}
                </div>
                <button class="dpp-carousel-btn prev" type="button">&#10094;</button>
                <button class="dpp-carousel-btn next" type="button">&#10095;</button>
                <div class="dpp-carousel-indicators">
                    ${indicatorsHtml}
                </div>
            </div>
        `;

        const nonceAttr = cspNonce && typeof cspNonce === 'string'
            ? ` nonce="${escapeHtml(cspNonce)}"`
            : '';

        carouselScript = `
          <script${nonceAttr}>
              (function() {
                  let currentSlide = 0;
                  const totalSlides = ${images.length};

                  function showSlide(index) {
                      if (index >= totalSlides) currentSlide = 0;
                      else if (index < 0) currentSlide = totalSlides - 1;
                      else currentSlide = index;

                      const slides = document.querySelectorAll('.dpp-carousel-slide');
                      slides.forEach(slide => slide.classList.remove('active'));
                      if (slides[currentSlide]) slides[currentSlide].classList.add('active');

                      const indicators = document.querySelectorAll('.dpp-indicator');
                      indicators.forEach(ind => ind.classList.remove('active'));
                      if (indicators[currentSlide]) indicators[currentSlide].classList.add('active');
                  }

                  function moveSlide(step) {
                      showSlide(currentSlide + step);
                  }

                  function setSlide(index) {
                      showSlide(index);
                  }

                  const prevBtn = document.querySelector('#heroCarousel .dpp-carousel-btn.prev');
                  const nextBtn = document.querySelector('#heroCarousel .dpp-carousel-btn.next');
                  if (prevBtn) prevBtn.addEventListener('click', () => moveSlide(-1));
                  if (nextBtn) nextBtn.addEventListener('click', () => moveSlide(1));
                  document.querySelectorAll('#heroCarousel .dpp-indicator').forEach(ind => {
                      ind.addEventListener('click', () => {
                          const idx = Number(ind.getAttribute('data-slide-index'));
                          if (!Number.isNaN(idx)) setSlide(idx);
                      });
                  });
              })();
          </script>
        `;
    }

    // Product Title
    let productTitle = "Digital Product Passport";
    const brand = dppData.brand || "";
    const model = dppData.model || "";
    if (brand && model) productTitle = `${brand} ${model}`;
    else if (model) productTitle = model;
    else if (rawProductName) productTitle = rawProductName;
    const safeProductTitle = escapeHtml(productTitle);

    const heroHtml = `
      <header class="dpp-hero">
          ${heroImageHtml}
          <div class="dpp-hero-content">
              <h1>${safeProductTitle}</h1>
              <p><strong>ID:</strong> ${uniqueId}</p>
          </div>
      </header>
    `;

    // --- Metadata Section ---
    const dppStatus = escapeHtml(dppData.dppStatus || "Unknown");
    let lastUpdate = escapeHtml(dppData.lastUpdate || "N/A");
    const safeDppId = escapeHtml(dppData.digitalProductPassportId || "N/A");
    const safeSchemaVersion = escapeHtml(dppData.dppSchemaVersion || "N/A");
    const safeEconomicOperatorId = escapeHtml(dppData.economicOperatorId || "N/A");
    const safeGranularity = escapeHtml(dppData.granularity || "N/A");
    const safeContentSpecIds = (dppData.contentSpecificationIds || []).map(id => escapeHtml(id)).join(', ') || "N/A";

    const metadataHtml = `
      <section class="dpp-metadata">
          <div class="dpp-field"><span class="dpp-label">${escapeHtml(getDisplayLabel('dppStatus', ontologyMap, safeLanguage, 'Passport Status'))}:</span> <span class="dpp-value">${dppStatus}</span></div>
          <div class="dpp-field"><span class="dpp-label">${escapeHtml(getDisplayLabel('lastUpdate', ontologyMap, safeLanguage, 'Last Updated'))}:</span> <span class="dpp-value">${lastUpdate}</span></div>
          <div class="dpp-field"><span class="dpp-label">${escapeHtml(getDisplayLabel('digitalProductPassportId', ontologyMap, safeLanguage, 'Passport ID'))}:</span> <span class="dpp-value">${safeDppId}</span></div>
          <div class="dpp-field"><span class="dpp-label">${escapeHtml(getDisplayLabel('dppSchemaVersion', ontologyMap, safeLanguage, 'Schema Version'))}:</span> <span class="dpp-value">${safeSchemaVersion}</span></div>
          <div class="dpp-field"><span class="dpp-label">${escapeHtml(getDisplayLabel('economicOperatorId', ontologyMap, safeLanguage, 'Economic Operator ID'))}:</span> <span class="dpp-value">${safeEconomicOperatorId}</span></div>
          <div class="dpp-field"><span class="dpp-label">${escapeHtml(getDisplayLabel('granularity', ontologyMap, safeLanguage, 'Granularity'))}:</span> <span class="dpp-value">${safeGranularity}</span></div>
          <div class="dpp-field"><span class="dpp-label">${escapeHtml(getDisplayLabel('contentSpecificationIds', ontologyMap, safeLanguage, 'Content Specification IDs'))}:</span> <span class="dpp-value">${safeContentSpecIds}</span></div>
      </section>
    `;

    // --- Content Body ---
    const EXCLUDED_KEYS = new Set([
        'productName', 'manufacturer', 'uniqueProductIdentifier', 'id', 'images', 'productImage', 'image',
        'dppStatus', 'lastUpdate', 'digitalProductPassportId', 'dppSchemaVersion', 'economicOperatorId', 'granularity',
        '@context', '@type', 'contentSpecificationIds', '__proto__', 'constructor', 'prototype'
    ]);

    let contentHtml = '';
    Object.keys(dppData).forEach(key => {
        if (!EXCLUDED_KEYS.has(key)) {
            contentHtml += renderValue(key, dppData[key], ontologyMap, safeLanguage);
        }
    });

    // Custom CSS URL - accept https:// (or http:// for localhost/127.0.0.1 in local testing)
    let customCssTag = '';
    if (customCssUrl && typeof customCssUrl === 'string') {
        const trimmedCss = customCssUrl.trim();
        if (/^https:\/\//i.test(trimmedCss) || /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//i.test(trimmedCss)) {
            customCssTag = `<link rel="stylesheet" href="${escapeHtml(trimmedCss)}">`;
        }
    }

    return `<!DOCTYPE html>
<html lang="${escapeHtml(safeLanguage)}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${productName} - Digital Product Passport</title>
    ${jsonLdScript}
    <style>
        ${cssContent}
    </style>
    ${customCssTag}
</head>
<body>
    <div class="dpp-container">
        ${heroHtml}
        ${metadataHtml}
        
        <section class="dpp-section">
            <h3>Product Attributes</h3>
            ${contentHtml}
        </section>
    </div>
    ${carouselScript}
</body>
</html>`;
}