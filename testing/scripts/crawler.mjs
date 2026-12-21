import fs from 'fs/promises';
import path from 'path';
import * as cheerio from 'cheerio';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../../');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const ONTOLOGY_DIR = path.join(PROJECT_ROOT, 'dist', 'spec', 'ontology');
const START_PAGE = 'index.html';
const STYLESHEET_NAME = 'keystone-style.css';

const stats = {
  html: { good: 0, broken: 0 },
  json: { good: 0, broken: 0 },
  jsonld: { good: 0, broken: 0 },
  external: { good: 0, broken: 0 },
};

let firstBrokenLinkDetails = null;
const pagesToCrawl = new Set([path.join(DIST_DIR, START_PAGE)]);
const crawledPages = new Set();
const pagesWithCssIssues = [];
const pagesWithImageIssues = [];
const pagesWithObjectObjectIssues = [];
const untranslatedStrings = new Map(); // normalizedText -> Set<relPath>
const brokenExternalLinks = [];
const externalLinksToCheck = new Set();

const SKIP_I18N_TAGS = new Set([
  'script', 'style', 'noscript', 'code', 'pre', 'svg', 'title', 'template', 'option'
]);

/**
 * Returns true if a visible text node is non-prose technical data (numbers, punctuation,
 * version tags, CURIEs, URLs, filenames, or standalone brand/standard acronyms) rather
 * than a translatable UI chrome string.
 */
function isIgnorableNonProseText(text) {
  if (!text || !/[A-Za-z]/.test(text)) return true;
  const stripped = text.replace(/^[\s()[\]{}:;,./|—–-]+|[\s()[\]{}:;,./|—–-]+$/g, '');
  if (!stripped || !/[A-Za-z]/.test(stripped)) return true;
  if (/^v\d+(?:\.\d+)*$/i.test(stripped)) return true;
  if (/^[a-z][a-z0-9_-]*:[A-Za-z0-9_.-]+$/i.test(stripped)) return true;
  if (/^(?:https?:\/\/|urn:|mailto:|\/|\.\/|\.\.\/)/i.test(stripped)) return true;
  if (/^[\w./-]+\.(?:json|jsonld|html|js|mjs|css|yml|yaml|xml|pdf|png|jpg|svg)$/i.test(stripped)) return true;
  if (/^(?:DPP Keystone|JSON-LD|SHACL|OWL|RDFS|RDF|URI|IRI|URL|UUID|GTIN|EPREL|EPD|DoPC|MTC|EPCIS(?:\s+2\.0)?|EU|EC|EN|ISO|GS1|W3C)$/i.test(stripped)) return true;
  return false;
}

/**
 * Walks visible DOM nodes under <body> on LanguageManager-enabled pages and records any
 * prose text not covered by [data-i18n-key], [data-i18n], [translate="no"], or non-prose tags.
 */
function collectUntranslatedStrings($, relPath) {
  const record = (rawText) => {
    const normalized = rawText.replace(/\s+/g, ' ').trim();
    if (isIgnorableNonProseText(normalized)) return;
    if (!untranslatedStrings.has(normalized)) {
      untranslatedStrings.set(normalized, new Set());
    }
    untranslatedStrings.get(normalized).add(relPath);
  };

  function walk(node) {
    if (!node) return;
    if (node.type === 'text') {
      record(node.data || '');
      return;
    }
    if (node.type === 'script' || node.type === 'style') return;
    if (node.type !== 'tag') {
      if (Array.isArray(node.children)) {
        for (const child of node.children) walk(child);
      }
      return;
    }

    const tagName = (node.name || '').toLowerCase();
    if (SKIP_I18N_TAGS.has(tagName)) return;

    const attribs = node.attribs || {};
    if (
      Object.prototype.hasOwnProperty.call(attribs, 'data-i18n-key') ||
      Object.prototype.hasOwnProperty.call(attribs, 'data-i18n') ||
      attribs.translate === 'no'
    ) {
      return;
    }

    const classes = (attribs.class || '').split(/\s+/);
    if (classes.includes('term-unit-symbol-badge') || classes.includes('term-curie')) {
      return;
    }

    if ((tagName === 'input' || tagName === 'textarea') && attribs.placeholder) {
      record(attribs.placeholder);
    }

    if (Array.isArray(node.children)) {
      for (const child of node.children) walk(child);
    }
  }

  const body = $('body')[0];
  if (body) walk(body);
}

/**
 * Recursively finds all files with a given extension in a directory.
 * @param {string} dir - The directory to start in.
 * @param {string} ext - The file extension (e.g., '.jsonld').
 * @returns {Promise<string[]>} A list of file paths.
 */
async function findFilesByExtension(dir, ext) {
    const dirents = await fs.readdir(dir, { withFileTypes: true });
    const files = await Promise.all(dirents.map((dirent) => {
        const res = path.resolve(dir, dirent.name);
        if (dirent.isDirectory()) {
            return findFilesByExtension(res, ext);
        }
        return res.endsWith(ext) ? res : null;
    }));
    return Array.prototype.concat(...files).filter(Boolean);
}

/**
 * Recursively traverses a JSON object to find all `dcterms:source` URLs.
 * @param {any} obj - The object or value to traverse.
 * @param {Set<string>} urls - The Set to store found URLs in.
 */
function findSourceUrls(obj, urls) {
    if (!obj || typeof obj !== 'object') {
        return;
    }

    if (obj['dcterms:source']) {
        const source = obj['dcterms:source'];
        let url;
        if (typeof source === 'string' && source.startsWith('http')) {
            url = source;
        } else if (typeof source === 'object' && source['@id'] && source['@id'].startsWith('http')) {
            url = source['@id'];
        }
        if (url) {
            urls.add(url);
        }
    }

    for (const key in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
            findSourceUrls(obj[key], urls);
        }
    }
}

/**
 * Checks an external URL with a HEAD request.
 * @param {string} url - The URL to check.
 */
async function checkExternalLink(url) {
    try {
        // Use a timeout and a specific user-agent
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000); // 8-second timeout

        const response = await fetch(url, {
            method: 'HEAD',
            signal: controller.signal,
            headers: { 'User-Agent': 'DPP-Keystone-Crawler/1.0' }
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
            // Treat 403, 503, and 429 as "soft" failures that don't break the build for external links,
            // as many corporate and institutional sites (like DIN or the EU Commission) block GitHub Actions IPs or rate-limit requests.
            if (response.status === 403 || response.status === 503 || response.status === 429) {
                 console.log(`\nWarning: External URL ${url} returned ${response.status}. It is likely rate-limiting or blocking automated requests. Treating as valid for CI purposes.`);
                 stats.external.good++;
            } else {
                 brokenExternalLinks.push({ url, status: response.status });
                 stats.external.broken++;
            }
        } else {
            stats.external.good++;
        }
    } catch (error) {
        brokenExternalLinks.push({ url, status: 'Error', reason: error.name === 'AbortError' ? 'Timeout' : error.message });
        stats.external.broken++;
    }
}


async function checkLink(linkInfo) {
  const { href, sourcePage, linkText, absolutePath } = linkInfo;

  const extension = path.extname(absolutePath).substring(1);
  if (!['html', 'json', 'jsonld'].includes(extension)) {
    return;
  }

  try {
    await fs.access(absolutePath, fs.constants.F_OK);
    stats[extension].good++;
    // If it's an HTML file and we haven't crawled it yet, add to the queue
    if (extension === 'html' && !crawledPages.has(absolutePath) && !pagesToCrawl.has(absolutePath)) {
        if(absolutePath.startsWith(DIST_DIR)) {
            pagesToCrawl.add(absolutePath);
        }
    }
  } catch (error) {
    stats[extension].broken++;
    if (!firstBrokenLinkDetails) {
        firstBrokenLinkDetails = {
            sourcePage: path.relative(DIST_DIR, sourcePage),
            linkText,
            href,
            resolvedPath: path.relative(DIST_DIR, absolutePath),
            error: error.message,
        };
    }
  }
}

async function crawlPage(pagePath) {
  crawledPages.add(pagePath);
  pagesToCrawl.delete(pagePath);

  const pageContent = await fs.readFile(pagePath, 'utf-8');
  const $ = cheerio.load(pageContent);

  // Helper to strip query strings/hashes
  const cleanUrl = (url) => url ? url.split('?')[0].split('#')[0] : url;

  // --- CSS Link Check ---
  const relPath = path.relative(DIST_DIR, pagePath).replace(/\\/g, '/');
  if (relPath.startsWith('spec/examples/html/')) {
      // Standalone rendered DPP HTML examples inline self-contained product-page CSS rather than linking keystone-style.css.
      if ($('style').length === 0) {
          pagesWithCssIssues.push(`${relPath} (Inline <style> tag not found)`);
      }
  } else {
      const stylesheetLink = $(`link[rel="stylesheet"][href*="${STYLESHEET_NAME}"]`);
      if (stylesheetLink.length === 0) {
          pagesWithCssIssues.push(`${path.relative(DIST_DIR, pagePath)} (Stylesheet tag not found)`);
      } else {
          const cssHref = cleanUrl(stylesheetLink.attr('href'));
          const absoluteCssPath = path.resolve(path.dirname(pagePath), cssHref);
          try {
              await fs.access(absoluteCssPath, fs.constants.F_OK);
          } catch {
            pagesWithCssIssues.push(`${path.relative(DIST_DIR, pagePath)} (Stylesheet link is broken)`);
          }
      }
  }

  // --- Untranslated UI String Check (LanguageManager-enabled pages) ---
  if (pageContent.includes('LanguageManager') && !relPath.startsWith('spec/examples/html/')) {
    collectUntranslatedStrings($, relPath);
  }

  // --- Image Link Check ---
  const imagePromises = [];
  $('img[src]').each((i, el) => {
    const imgSrc = cleanUrl($(el).attr('src'));
    if (!imgSrc || imgSrc.startsWith('http')) {
        return; // Skip external images
    }
    const absoluteImgPath = path.resolve(path.dirname(pagePath), imgSrc);
    const imageCheck = fs.access(absoluteImgPath, fs.constants.F_OK)
        .catch(() => {
            pagesWithImageIssues.push(`${path.relative(DIST_DIR, pagePath)} (Image src is broken: ${imgSrc})`);
        });
    imagePromises.push(imageCheck);
  });
  await Promise.all(imagePromises);


  // --- Broken Link Check ---
  const linkPromises = [];
  $('a[href]').each((i, el) => {
    let href = $(el).attr('href');
    if (!href || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('#')) {
      return; // Skip external links, mailto links, and anchors
    }
    
    const linkText = $(el).text().trim();
    if (linkText.includes('[object Object]')) {
        pagesWithObjectObjectIssues.push({
            sourcePage: path.relative(DIST_DIR, pagePath),
            linkText,
            href,
        });
    }

    href = cleanUrl(href);

    linkPromises.push(checkLink({
        href,
        sourcePage: pagePath,
        linkText: linkText,
        absolutePath: path.resolve(path.dirname(pagePath), href),
    }));
  });

  await Promise.all(linkPromises);
}

async function main() {
  console.log('Starting crawler...');

  // --- New: Ontology Link Checking ---
  console.log('\nScanning ontologies for dcterms:source links...');
  const ontologyFiles = await findFilesByExtension(ONTOLOGY_DIR, '.jsonld');
  
  for (const file of ontologyFiles) {
      const content = await fs.readFile(file, 'utf-8');
      try {
          const json = JSON.parse(content);
          findSourceUrls(json, externalLinksToCheck);
      } catch (e) {
          console.error(`\nError parsing JSON in file: ${file}\n`, e);
      }
  }

  console.log(`Found ${externalLinksToCheck.size} unique external source links to check.`);
  if (externalLinksToCheck.size > 0) {
      const externalCheckPromises = [];
      for (const url of externalLinksToCheck) {
          externalCheckPromises.push(checkExternalLink(url));
      }
      await Promise.all(externalCheckPromises);
  }
  // --- End New ---

  // --- Existing HTML Crawling ---
  try {
    await fs.access(DIST_DIR, fs.constants.F_OK);

    while (pagesToCrawl.size > 0) {
        const nextPage = pagesToCrawl.values().next().value;
        await crawlPage(nextPage);
    }
  } catch (error) {
    console.log('\nSkipping internal link check because `dist` directory does not exist.');
  }

  console.log('\n--- Crawler Report ---');
  console.log(`HTML: ${stats.html.good} good, ${stats.html.broken} broken.`);
  console.log(`JSON: ${stats.json.good} good, ${stats.json.broken} broken.`);
  console.log(`JSON-LD: ${stats.jsonld.good} good, ${stats.jsonld.broken} broken.`);
  console.log(`External Source Links: ${stats.external.good} good, ${stats.external.broken} broken.`);

  if (brokenExternalLinks.length > 0) {
    console.log('\n--- Broken External dcterms:source Links ---');
    brokenExternalLinks.forEach(link => {
        console.log(`  -> URL: ${link.url} (Status: ${link.status}${link.reason ? `, Reason: ${link.reason}` : ''})`);
    });
  } else if (stats.external.broken === 0 && stats.external.good > 0) {
      console.log('\nAll external dcterms:source links are valid. ✨');
  }

  if (firstBrokenLinkDetails) {
    console.log('\n--- First Broken Link Details ---');
    console.log(`Source Page:  ${firstBrokenLinkDetails.sourcePage}`);
    console.log(`Link Text:    "${firstBrokenLinkDetails.linkText}"`);
    console.log(`Link Href:    "${firstBrokenLinkDetails.href}"`);
    console.log(`Resolved Path:  "${firstBrokenLinkDetails.resolvedPath}" (Not Found)`);
  } else if (stats.html.broken > 0 || stats.json.broken > 0 || stats.jsonld.broken > 0) {
    console.log('\nBroken internal links were found, but details could not be recorded.');
  } else {
    console.log('\nNo broken internal links found. ✨');
  }

  if (pagesWithCssIssues.length > 0) {
    console.log('\n--- Pages Missing CSS ---');
    pagesWithCssIssues.forEach(page => console.log(`  -> ${page}`));
  }

  if (pagesWithImageIssues.length > 0) {
    console.log('\n--- Pages Missing Images ---');
    pagesWithImageIssues.forEach(page => console.log(`  -> ${page}`));
  }

  if (pagesWithObjectObjectIssues.length > 0) {
    console.log('\n--- Pages with "[object Object]" Links ---');
    pagesWithObjectObjectIssues.forEach(issue => {
      console.log(`  -> Page: ${issue.sourcePage}`);
      console.log(`     Link Text: "${issue.linkText}"`);
      console.log(`     Link Href: "${issue.href}"`);
    });
  }

  if (untranslatedStrings.size > 0) {
    console.log(`\n--- Pages with Untranslated UI Strings (${untranslatedStrings.size} unique string(s)) ---`);
    const sorted = [...untranslatedStrings.entries()].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]));
    for (const [text, pages] of sorted) {
      const pageList = [...pages].sort();
      const sample = pageList.slice(0, 3).join(', ');
      const more = pageList.length > 3 ? ` (+${pageList.length - 3} more)` : '';
      console.log(`  -> "${text}" [${pageList.length} page(s): ${sample}${more}]`);
    }
  }

  const totalBroken = stats.html.broken + stats.json.broken + stats.jsonld.broken + stats.external.broken;
  if (totalBroken > 0) {
      console.error(`\nCrawler finished with ${totalBroken} broken link(s).`);
      // The test will fail based on the output, no need to exit(1) here
  } else {
      console.log('\nCrawler finished successfully.');
  }
}

main().catch(console.error);
