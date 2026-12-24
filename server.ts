import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as cheerio from 'cheerio';
import { z } from 'zod';
import type {
  BrowseResponse,
  PublicResourceItem,
  SearchResponse,
  SearchResultItem,
} from './src/types.js';
import {
  AD_ELEMENT_SELECTORS,
  aggregateBlockedItems,
  classifyResourceUrl,
  detectChallengePage,
  fetchSafeUrl,
  normalizeTargetUrl,
  parseCookies,
} from './server/security.js';
import { extractHtmlSecuritySignals, runSiteInspection } from './server/inspector.js';
import { generateSecurityAnalysis } from './server/gemini.js';
import { fetchYouTubePrivacyView, isYouTubeHost } from './server/youtube.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Global defensive headers for the app itself
app.use((_, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const querySchema = z.object({
  q: z.string().trim().min(1).max(200),
});

const urlSchema = z.object({
  url: z.string().trim().min(1).max(2000),
});

function decodeDuckDuckGoRedirect(rawHref: string): string | null {
  if (!rawHref) return null;
  try {
    const normalized = rawHref.startsWith('//') ? `https:${rawHref}` : rawHref;
    const parsed = new URL(normalized, 'https://duckduckgo.com');
    const uddg = parsed.searchParams.get('uddg');
    if (uddg) {
      const target = new URL(uddg);
      if (target.protocol === 'http:' || target.protocol === 'https:') {
        return target.toString();
      }
    }
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      !parsed.hostname.endsWith('duckduckgo.com')
    ) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function formatDisplayUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const trimmedPath = u.pathname === '/' ? '' : u.pathname;
    const combined = `${u.hostname}${trimmedPath}`;
    return combined.length > 68 ? `${combined.slice(0, 65)}...` : combined;
  } catch {
    return rawUrl;
  }
}

function flattenDdgRelatedTopics(
  topics: Array<{ Text?: string; FirstURL?: string; Topics?: Array<{ Text?: string; FirstURL?: string }> }>
): Array<{ text: string; url: string }> {
  const out: Array<{ text: string; url: string }> = [];
  for (const t of topics) {
    if (t.Text && t.FirstURL) {
      out.push({ text: t.Text, url: t.FirstURL });
    } else if (Array.isArray(t.Topics)) {
      for (const sub of t.Topics) {
        if (sub.Text && sub.FirstURL) {
          out.push({ text: sub.Text, url: sub.FirstURL });
        }
      }
    }
    if (out.length >= 8) break;
  }
  return out;
}

// 1. DuckDuckGo API Search (Instant Answer + Ad-Filtered HTML Web Results)
app.get('/api/search', async (req, res) => {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: '검색어를 입력해 주세요 (최대 200자).' });
    return;
  }
  const q = parsed.data.q;
  const rawKp = String(req.query.kp ?? '-1');
  const kp = rawKp === '1' || rawKp === '-2' ? rawKp : '-1';
  let adsFiltered = 0;
  let trackersRemoved = 0;

  try {
    const iaUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1&kl=kr-kr&kp=${kp}`;
    const htmlUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=kr-kr&kp=${kp}`;

    const [iaFetch, htmlFetch] = await Promise.all([
      fetchSafeUrl(iaUrl, { accept: 'application/json', timeoutMs: 7000 }).catch(() => null),
      fetchSafeUrl(htmlUrl, { accept: 'text/html', timeoutMs: 8000 }).catch(() => null),
    ]);

    let instantAnswer: SearchResponse['instantAnswer'] = null;
    let relatedTopics: SearchResponse['relatedTopics'] = [];
    const results: SearchResultItem[] = [];
    const seenUrls = new Set<string>();

    if (iaFetch && iaFetch.response.ok) {
      try {
        const data = JSON.parse(iaFetch.bodyText) as {
          Heading?: string;
          AbstractText?: string;
          AbstractSource?: string;
          AbstractURL?: string;
          Image?: string;
          Answer?: string;
          Definition?: string;
          DefinitionSource?: string;
          RelatedTopics?: Array<{
            Text?: string;
            FirstURL?: string;
            Topics?: Array<{ Text?: string; FirstURL?: string }>;
          }>;
        };

        if (data.AbstractText || data.Answer || data.Definition) {
          instantAnswer = {
            heading: data.Heading || q,
            abstract: data.AbstractText || '',
            abstractSource: data.AbstractSource || '',
            abstractUrl: data.AbstractURL || '',
            image: data.Image
              ? data.Image.startsWith('http')
                ? data.Image
                : `https://duckduckgo.com${data.Image}`
              : '',
            answer: typeof data.Answer === 'string' ? data.Answer : '',
            definition: data.Definition || '',
            definitionSource: data.DefinitionSource || '',
          };
          if (data.AbstractURL && !seenUrls.has(data.AbstractURL)) {
            seenUrls.add(data.AbstractURL);
            results.push({
              title: data.Heading || q,
              url: data.AbstractURL,
              displayUrl: formatDisplayUrl(data.AbstractURL),
              snippet: data.AbstractText || data.Definition || '',
              source: 'instant',
            });
          }
        }
        if (Array.isArray(data.RelatedTopics)) {
          relatedTopics = flattenDdgRelatedTopics(data.RelatedTopics);
        }
      } catch {
        // Ignore IA JSON parse issues
      }
    }

    if (htmlFetch && htmlFetch.response.ok) {
      const $ = cheerio.load(htmlFetch.bodyText);
      $('.result, .web-result').each((_, el) => {
        const node = $(el);
        const classAttr = (node.attr('class') || '').toLowerCase();
        if (classAttr.includes('result--ad') || node.find('.badge--ad').length > 0) {
          adsFiltered += 1;
          return;
        }
        const link = node.find('a.result__a').first();
        const rawHref = link.attr('href') || '';
        if (rawHref.includes('uddg=')) {
          trackersRemoved += 1;
        }
        const cleanUrl = decodeDuckDuckGoRedirect(rawHref);
        if (!cleanUrl || seenUrls.has(cleanUrl)) return;
        const title = link.text().trim();
        const snippet = node.find('.result__snippet').first().text().trim();
        if (!title) return;

        seenUrls.add(cleanUrl);
        results.push({
          title,
          url: cleanUrl,
          displayUrl: formatDisplayUrl(cleanUrl),
          snippet,
          source: 'web',
        });
      });
    }

    // Fallback: include related topics as navigable results if web results empty
    if (results.length === 0 && relatedTopics.length > 0) {
      for (const topic of relatedTopics) {
        if (!seenUrls.has(topic.url)) {
          seenUrls.add(topic.url);
          results.push({
            title: topic.text.split(' - ')[0] || topic.text.slice(0, 60),
            url: topic.url,
            displayUrl: formatDisplayUrl(topic.url),
            snippet: topic.text,
            source: 'related',
          });
        }
      }
    }

    const payload: SearchResponse = {
      query: q,
      instantAnswer,
      relatedTopics,
      results: results.slice(0, 20),
      adsFiltered,
      trackersRemoved,
      searchedAt: new Date().toISOString(),
    };
    res.json(payload);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'DuckDuckGo 검색 요청 중 오류가 발생했습니다.',
    });
  }
});

// 2. Safe Shielded Web Browser Proxy with Ad-Block, Cookie/Tracker Prevention & Public Frontend Resource Tree
app.get('/api/browse', async (req, res) => {
  const parsed = urlSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: '유효한 URL을 입력해 주세요.' });
    return;
  }

  const adBlockEnabled = req.query.adBlock !== 'false';
  const cookieBlockEnabled = req.query.cookieBlock !== 'false';
  const strictNoScript = req.query.strictNoScript === 'true';

  try {
    const fetched = await fetchSafeUrl(parsed.data.url);
    const finalParsed = new URL(fetched.finalUrl);
    const contentType = fetched.headersMap['content-type'] || 'text/plain';
    const isHtml = contentType.toLowerCase().includes('text/html') || contentType.toLowerCase().includes('xhtml');

    const cookies = parseCookies(fetched.setCookies, cookieBlockEnabled);
    const cookiesStripped = cookieBlockEnabled ? cookies.length : 0;

    if (!isHtml) {
      const safeText = fetched.bodyText.slice(0, 200_000);
      const responsePayload: BrowseResponse = {
        finalUrl: fetched.finalUrl,
        originalUrl: parsed.data.url,
        hostname: finalParsed.hostname,
        protocol: finalParsed.protocol.replace(':', '').toUpperCase(),
        statusCode: fetched.response.status,
        statusText: fetched.response.statusText,
        contentType,
        title: finalParsed.hostname,
        description: `콘텐츠 타입: ${contentType}`,
        redirectChain: fetched.redirectChain,
        sanitizedHtml: '',
        publicHtml: safeText,
        publicResources: [],
        readerTitle: finalParsed.pathname || finalParsed.hostname,
        readerExcerpt: safeText.slice(0, 300),
        readerParagraphs: safeText.split(/\n{2,}/).slice(0, 80),
        shieldStats: {
          adsBlocked: 0,
          trackersBlocked: 0,
          cookiesStripped,
          scriptsNeutralized: 0,
          blockedItems: [],
        },
        externalScriptDomains: [],
        mixedContentCount: 0,
        cookies,
        forms: [],
        headers: fetched.headersMap,
        fetchedAt: new Date().toISOString(),
      };
      res.json(responsePayload);
      return;
    }

    const htmlSignals = extractHtmlSecuritySignals(fetched.bodyText, fetched.finalUrl);
    const $ = cheerio.load(fetched.bodyText);

    const title = $('title').first().text().trim() || finalParsed.hostname;
    const description = $('meta[name="description"]').attr('content')?.trim() || '';

    // Collect public frontend resources directly referenced by the HTML page (mirrors browser DevTools)
    const publicResources: PublicResourceItem[] = [];
    const seenResources = new Set<string>();
    const addResource = (
      rawRef: string | undefined,
      type: PublicResourceItem['type']
    ) => {
      if (!rawRef || rawRef.startsWith('data:') || rawRef.startsWith('javascript:') || rawRef.startsWith('mailto:') || rawRef.startsWith('#')) {
        return;
      }
      try {
        const resolved = new URL(rawRef, fetched.finalUrl);
        if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
        const full = resolved.toString();
        const key = `${type}:${full}`;
        if (seenResources.has(key) || publicResources.length >= 160) return;
        seenResources.add(key);

        const cls = classifyResourceUrl(full);
        publicResources.push({
          url: full,
          path: (resolved.pathname || '/') + (resolved.search ? resolved.search.slice(0, 60) : ''),
          domain: resolved.hostname,
          type,
          sameOrigin: resolved.origin === finalParsed.origin,
          blockedByShield: Boolean(cls),
          blockReason: cls?.reason,
        });
      } catch {
        // skip invalid URL
      }
    };

    addResource(fetched.finalUrl, 'document');
    $('script[src]').each((_, el) => addResource($(el).attr('src'), 'script'));
    $('link[rel="stylesheet"][href], link[as="style"][href]').each((_, el) => addResource($(el).attr('href'), 'style'));
    $('img[src]').each((_, el) => addResource($(el).attr('src'), 'image'));
    $('iframe[src]').each((_, el) => addResource($(el).attr('src'), 'iframe'));
    $('a[href]').each((_, el) => addResource($(el).attr('href'), 'link'));

    // Extract clean reader mode text BEFORE modifying/removing nodes
    const readerClone = cheerio.load(fetched.bodyText);
    readerClone('script, style, noscript, iframe, svg, nav, footer, header, form, aside').remove();
    for (const sel of AD_ELEMENT_SELECTORS) {
      try {
        readerClone(sel).remove();
      } catch {
        // skip invalid selector
      }
    }
    const readerHeading =
      readerClone('article h1, main h1, h1').first().text().trim() || title;
    const readerParagraphs: string[] = [];
    readerClone('article p, main p, p, article h2, main h2, h2, article li, main li')
      .each((_, el) => {
        const text = readerClone(el).text().replace(/\s+/g, ' ').trim();
        if (text.length >= 25 && readerParagraphs.length < 100) {
          readerParagraphs.push(text);
        }
      });

    // Apply Ad-Block, Cookie/Tracker Prevention & Safe HTML Neutralization
    const blockedRaw: Array<{ domain: string; category: 'ad' | 'tracker' | 'cookie' | 'pixel'; reason: string }> = [];
    let scriptsNeutralized = 0;

    // Remove existing <base> tags, meta refresh, CSP, set-cookie, and permissive referrer meta
    $('base').remove();
    $('meta[http-equiv="refresh" i]').remove();
    $('meta[http-equiv="content-security-policy" i]').remove();
    $('meta[http-equiv="set-cookie" i]').remove();
    $('meta[name="referrer" i]').remove();

    const escapeHtmlAttr = (val: string) =>
      val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const rewriteSrcset = (rawSrcset: string): string => {
      return rawSrcset
        .split(',')
        .map((entry) => {
          const trimmed = entry.trim();
          if (!trimmed) return '';
          const parts = trimmed.split(/\s+/);
          const urlPart = parts[0];
          const descriptor = parts.slice(1).join(' ');
          try {
            const abs = new URL(urlPart, fetched.finalUrl).toString();
            return descriptor ? `${abs} ${descriptor}` : abs;
          } catch {
            return trimmed;
          }
        })
        .filter(Boolean)
        .join(', ');
    };

    // Rewrite scripts: always block ads/trackers; strip all scripts ONLY in strictNoScript mode
    $('script').each((_, el) => {
      const scriptEl = $(el);
      const src = scriptEl.attr('src');
      if (src) {
        try {
          const resolved = new URL(src, fetched.finalUrl).toString();
          const cls = classifyResourceUrl(resolved);
          if (cls && ((cls.category === 'ad' && adBlockEnabled) || (cls.category !== 'ad' && cookieBlockEnabled))) {
            blockedRaw.push(cls);
            scriptEl.remove();
            return;
          }
          if (strictNoScript) {
            scriptsNeutralized += 1;
            scriptEl.remove();
            return;
          }
          scriptEl.attr('src', resolved);
          scriptEl.attr('referrerpolicy', 'no-referrer');
          scriptEl.removeAttr('integrity');
          scriptEl.removeAttr('crossorigin');
          return;
        } catch {
          if (strictNoScript) {
            scriptsNeutralized += 1;
            scriptEl.remove();
          }
          return;
        }
      }

      if (strictNoScript) {
        scriptsNeutralized += 1;
        scriptEl.remove();
        return;
      }

      // Remove inline ad/tracker snippets if cookie/ad blocking enabled
      const inlineContent = (scriptEl.html() || '').toLowerCase();
      if (
        (adBlockEnabled && (inlineContent.includes('adsbygoogle') || inlineContent.includes('googletag.cmd'))) ||
        (cookieBlockEnabled && (inlineContent.includes('fbq(') || inlineContent.includes('gtag(') || inlineContent.includes('wcs_add') || inlineContent.includes('hotjar')))
      ) {
        blockedRaw.push({
          domain: finalParsed.hostname,
          category: inlineContent.includes('adsbygoogle') || inlineContent.includes('googletag') ? 'ad' : 'tracker',
          reason: '인라인 광고/추적 스크립트 차단',
        });
        scriptEl.remove();
      }
    });

    // Strip ad/tracker iframes; allow safe removal of hidden tracking iframes
    $('iframe').each((_, el) => {
      const src = $(el).attr('src');
      if (!src) {
        $(el).remove();
        return;
      }
      try {
        const resolved = new URL(src, fetched.finalUrl).toString();
        const cls = classifyResourceUrl(resolved);
        if (cls && ((cls.category === 'ad' && adBlockEnabled) || (cls.category !== 'ad' && cookieBlockEnabled))) {
          blockedRaw.push(cls);
        }
      } catch {
        // ignore
      }
      $(el).remove();
    });

    // Strip ad elements by selector
    if (adBlockEnabled) {
      for (const selector of AD_ELEMENT_SELECTORS) {
        try {
          $(selector).each((_, el) => {
            blockedRaw.push({
              domain: finalParsed.hostname,
              category: 'ad',
              reason: `광고 DOM 요소 차단 (${selector})`,
            });
            $(el).remove();
          });
        } catch {
          // skip
        }
      }
    }

    // Check images for tracking pixels & convert relative/lazy URLs to absolute
    $('img').each((_, el) => {
      const img = $(el);
      const dataSrc = img.attr('data-src') || img.attr('data-original') || img.attr('data-lazy-src');
      const rawSrc = img.attr('src');
      const src = rawSrc && !rawSrc.startsWith('data:image/gif') && !rawSrc.startsWith('data:image/svg')
        ? rawSrc
        : dataSrc || rawSrc;

      if (src && !src.startsWith('data:')) {
        try {
          const resolved = new URL(src, fetched.finalUrl).toString();
          const w = img.attr('width');
          const h = img.attr('height');
          const isTiny = (w === '1' || w === '0') && (h === '1' || h === '0');
          const cls = classifyResourceUrl(resolved);
          if (cookieBlockEnabled && (cls || (isTiny && new URL(resolved).hostname !== finalParsed.hostname))) {
            blockedRaw.push(
              cls
                ? { ...cls, category: isTiny ? 'pixel' : cls.category }
                : { domain: new URL(resolved).hostname, category: 'pixel', reason: '1x1 외부 추적 픽셀 차단' }
            );
            img.remove();
            return;
          }
          img.attr('src', resolved);
          img.attr('referrerpolicy', 'no-referrer');
        } catch {
          // ignore
        }
      }

      const srcset = img.attr('srcset');
      if (srcset) {
        img.attr('srcset', rewriteSrcset(srcset));
      }
    });

    // Rewrite <source srcset> and <video poster>
    $('source[srcset]').each((_, el) => {
      const ss = $(el).attr('srcset');
      if (ss) $(el).attr('srcset', rewriteSrcset(ss));
    });
    $('video[poster]').each((_, el) => {
      const poster = $(el).attr('poster');
      if (!poster) return;
      try {
        $(el).attr('poster', new URL(poster, fetched.finalUrl).toString());
      } catch {
        // ignore
      }
    });

    // Rewrite stylesheet links & keep preload styles usable
    $('link[href]').each((_, el) => {
      const link = $(el);
      const rel = (link.attr('rel') || '').toLowerCase();
      const asAttr = (link.attr('as') || '').toLowerCase();
      const href = link.attr('href');
      if (!href) return;
      if (rel.includes('preconnect') || rel.includes('dns-prefetch')) {
        link.remove();
        return;
      }
      if (rel.includes('preload') && asAttr !== 'style' && asAttr !== 'font') {
        link.remove();
        return;
      }
      try {
        const resolved = new URL(href, fetched.finalUrl).toString();
        link.attr('href', resolved);
        link.attr('referrerpolicy', 'no-referrer');
        link.removeAttr('integrity');
        link.removeAttr('crossorigin');
        if (rel.includes('preload') && asAttr === 'style') {
          link.attr('rel', 'stylesheet');
        }
      } catch {
        link.remove();
      }
    });

    // Strip inline event handler attributes ONLY in strictNoScript mode
    if (strictNoScript) {
      $('*').each((_, el) => {
        const node = el as { attribs?: Record<string, string> };
        if (!node.attribs) return;
        for (const attr of Object.keys(node.attribs)) {
          if (/^on/i.test(attr)) {
            $(el).removeAttr(attr);
          }
        }
      });
    }

    // Convert anchor hrefs to absolute URLs and neutralize javascript: links
    $('a[href]').each((_, el) => {
      const a = $(el);
      const href = a.attr('href');
      if (!href) return;
      if (/^(javascript:|vbscript:|data:)/i.test(href.trim())) {
        a.removeAttr('href');
        return;
      }
      try {
        const resolved = new URL(href, fetched.finalUrl).toString();
        a.attr('href', resolved);
        a.attr('data-wh-link', resolved);
      } catch {
        // ignore
      }
    });

    // Add blocked cookie records to shield list
    if (cookieBlockEnabled) {
      for (const c of cookies) {
        blockedRaw.push({
          domain: c.domain || finalParsed.hostname,
          category: 'cookie',
          reason: `추적/세션 쿠키 차단 (${c.name})`,
        });
      }
    }

    // Inject safe navigation postMessage bridge (runs inside opaque-origin sandbox="allow-scripts allow-forms" WITHOUT allow-same-origin)
    const bridgeScript = `<script>
document.addEventListener('click', function(e) {
  var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
  if (!a) return;
  var raw = a.getAttribute('href') || '';
  if (!raw || raw.charAt(0) === '#') return;
  var resolved = a.href || raw;
  if (/^https?:\\/\\//i.test(resolved)) {
    e.preventDefault();
    window.parent.postMessage({ type: 'WH_NAVIGATE', url: resolved }, '*');
  }
}, true);
</script>`;

    const baseTag = `<base href="${escapeHtmlAttr(fetched.finalUrl)}">`;
    const storageShim = strictNoScript ? '' : `<script>
(function(){
  try { void window.localStorage; } catch(e) {
    var makeStore = function(){
      var m = Object.create(null);
      return {
        getItem: function(k){ return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
        setItem: function(k, v){ m[k] = String(v); },
        removeItem: function(k){ delete m[k]; },
        clear: function(){ m = Object.create(null); },
        key: function(i){ return Object.keys(m)[i] || null; },
        get length(){ return Object.keys(m).length; }
      };
    };
    try { Object.defineProperty(window, 'localStorage', { value: makeStore(), configurable: true }); } catch(_) {}
    try { Object.defineProperty(window, 'sessionStorage', { value: makeStore(), configurable: true }); } catch(_) {}
  }
  try {
    var origPush = history.pushState.bind(history);
    var origReplace = history.replaceState.bind(history);
    history.pushState = function(s, t, u){ try { return origPush(s, t, u); } catch(_) {} };
    history.replaceState = function(s, t, u){ try { return origReplace(s, t, u); } catch(_) {} };
  } catch(_) {}
})();
</script>`;
    const safetyHead = strictNoScript
      ? `${baseTag}
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https: http: data:; img-src https: http: data: blob:; font-src https: http: data:; script-src 'unsafe-inline'; connect-src 'none'; frame-src 'none'; form-action 'none';">
<meta name="referrer" content="no-referrer">`
      : `${baseTag}
<meta http-equiv="Content-Security-Policy" content="default-src https: http: data: blob: 'unsafe-inline' 'unsafe-eval'; frame-src 'none'; object-src 'none';">
<meta name="referrer" content="no-referrer">
${storageShim}`;

    if ($('head').length === 0) {
      $('html').prepend('<head></head>');
    }
    $('head').prepend(safetyHead);
    if ($('body').length === 0) {
      $('html').append('<body></body>');
    }
    $('body').append(bridgeScript);

    // Detect YouTube pages and extract privacy-enhanced feed/watch data
    const youtubeData = isYouTubeHost(finalParsed)
      ? await fetchYouTubePrivacyView(finalParsed, fetched.bodyText)
      : undefined;

    // Extract OG image if present for preview cards
    let ogImage = $('meta[property="og:image"]').attr('content') || $('meta[name="twitter:image"]').attr('content') || '';
    if (ogImage && !ogImage.startsWith('http')) {
      try {
        ogImage = new URL(ogImage, fetched.finalUrl).toString();
      } catch {
        ogImage = '';
      }
    }

    // Accurate check for whether the site allows direct cross-origin iframe embedding
    const xfo = (fetched.headersMap['x-frame-options'] || '').toLowerCase();
    const cspHeader = (fetched.headersMap['content-security-policy'] || '').toLowerCase();
    const frameAncestorsMatch = cspHeader.match(/frame-ancestors\s+([^;]+)/i);
    const frameAncestorsVal = frameAncestorsMatch ? frameAncestorsMatch[1].trim() : '';
    const blocksFramingByCsp = Boolean(
      frameAncestorsVal && !frameAncestorsVal.includes('*') && !frameAncestorsVal.includes('https:')
    );
    const blocksFraming = xfo.includes('deny') || xfo.includes('sameorigin') || blocksFramingByCsp;
    const allowsFraming = !blocksFraming;

    const challenge = detectChallengePage(
      fetched.response.status,
      fetched.headersMap,
      fetched.bodyText
    );
    const displayTitle = challenge.detected
      ? `${finalParsed.hostname} (보안 확인 필요)`
      : title;

    // Detect JS-only CSR/skeleton pages (like Naver/Daum/Google) where opaque sandbox cannot hydrate
    const visibleBodyTextLen = readerClone('body').text().replace(/\s+/g, ' ').trim().length;
    const totalScriptTags = (fetched.bodyText.match(/<script\b/gi) || []).length;
    const isDynamicSpa = !youtubeData && !challenge.detected && !allowsFraming && (
      (visibleBodyTextLen < 220 && totalScriptTags >= 4) ||
      (finalParsed.hostname.endsWith('naver.com') && finalParsed.pathname === '/' && visibleBodyTextLen < 400) ||
      (finalParsed.hostname.endsWith('daum.net') && finalParsed.pathname === '/' && visibleBodyTextLen < 400) ||
      (visibleBodyTextLen < 120 && readerParagraphs.length === 0)
    );

    const blockedItems = aggregateBlockedItems(blockedRaw);
    const adsBlocked = blockedRaw.filter((i) => i.category === 'ad').length;
    const trackersBlocked = blockedRaw.filter((i) => i.category === 'tracker' || i.category === 'pixel').length;

    const payload: BrowseResponse = {
      finalUrl: fetched.finalUrl,
      originalUrl: parsed.data.url,
      hostname: finalParsed.hostname,
      protocol: finalParsed.protocol.replace(':', '').toUpperCase(),
      statusCode: fetched.response.status,
      statusText: fetched.response.statusText,
      contentType,
      title: displayTitle,
      description,
      ogImage: ogImage || undefined,
      allowsFraming: challenge.detected ? false : allowsFraming,
      isDynamicSpa,
      challengeDetected: challenge.detected,
      challengeProvider: challenge.provider || undefined,
      youtubeData,
      redirectChain: fetched.redirectChain,
      sanitizedHtml: $.html(),
      publicHtml: fetched.bodyText.slice(0, 220_000),
      publicResources,
      readerTitle: readerHeading,
      readerExcerpt: description || readerParagraphs[0]?.slice(0, 180) || '',
      readerParagraphs,
      shieldStats: {
        adsBlocked,
        trackersBlocked,
        cookiesStripped,
        scriptsNeutralized,
        blockedItems,
      },
      externalScriptDomains: htmlSignals.externalScriptDomains,
      mixedContentCount: htmlSignals.mixedContentCount,
      cookies,
      forms: htmlSignals.forms,
      headers: fetched.headersMap,
      fetchedAt: new Date().toISOString(),
    };

    res.json(payload);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : '웹페이지를 불러오는 중 오류가 발생했습니다.',
    });
  }
});

// 3. Read-only Public Frontend Resource Viewer (Strictly blocks sensitive/backend/private paths)
const SENSITIVE_PATH_REGEX = /(\/\.env|\/\.git|\/\.htaccess|\/\.htpasswd|wp-config|config\.php|database\.yml|id_rsa|\.sql$|\.bak$|\.swp$|\/etc\/|\/proc\/|\/admin|\/wp-admin|\/phpmyadmin|\/api\/|\/graphql)/i;

app.get('/api/resource', async (req, res) => {
  const parsed = urlSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: '유효한 리소스 URL이 필요합니다.' });
    return;
  }

  try {
    const target = normalizeTargetUrl(parsed.data.url);
    let decodedPath = target.pathname;
    try {
      decodedPath = decodeURIComponent(target.pathname);
    } catch {
      // keep raw pathname if malformed encoding
    }
    if (SENSITIVE_PATH_REGEX.test(target.pathname) || SENSITIVE_PATH_REGEX.test(decodedPath)) {
      res.status(403).json({
        error: '보안 정책상 서버 설정·인증·관리자 경로는 조회할 수 없습니다. 브라우저에 공개된 프론트엔드 파일(HTML/CSS/JS)만 열람할 수 있습니다.',
      });
      return;
    }

    const fetched = await fetchSafeUrl(target.toString(), {
      accept: 'text/css, text/javascript, application/javascript, text/plain, text/html, */*;q=0.5',
      timeoutMs: 7000,
    });
    const ct = (fetched.headersMap['content-type'] || '').toLowerCase();
    const isTextual =
      ct.includes('text/') ||
      ct.includes('javascript') ||
      ct.includes('json') ||
      ct.includes('xml') ||
      ct.includes('svg');

    if (!isTextual) {
      res.json({
        url: fetched.finalUrl,
        contentType: ct || 'binary',
        sizeBytes: fetched.bodyText.length,
        truncated: false,
        content: `[바이너리/미디어 리소스: ${ct || 'unknown'}] 텍스트 코드 미리보기는 공개 HTML, CSS, JavaScript, XML, SVG 파일만 지원합니다.`,
      });
      return;
    }

    const maxChars = 160_000;
    const truncated = fetched.bodyText.length > maxChars;
    res.json({
      url: fetched.finalUrl,
      contentType: ct,
      sizeBytes: fetched.bodyText.length,
      truncated,
      content: truncated ? fetched.bodyText.slice(0, maxChars) : fetched.bodyText,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : '리소스를 불러오지 못했습니다.',
    });
  }
});

// 4. Passive IP, Domain, DNS, TLS, Header & Cookie Security Inspection
app.get('/api/inspect', async (req, res) => {
  const parsed = urlSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: '검사할 URL 또는 도메인을 입력해 주세요.' });
    return;
  }

  try {
    const report = await runSiteInspection(parsed.data.url);
    res.json(report);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : '도메인 보안 분석에 실패했습니다.',
    });
  }
});

// 5. Server-side Gemini AI Korean Vulnerability & Remediation Report
app.post('/api/analyze', async (req, res) => {
  const body = req.body as { inspection?: unknown; url?: string };
  try {
    let inspection = body?.inspection as Parameters<typeof generateSecurityAnalysis>[0] | undefined;
    if (!inspection && typeof body?.url === 'string' && body.url.trim()) {
      inspection = await runSiteInspection(body.url.trim());
    }
    if (!inspection || !inspection.hostname) {
      res.status(400).json({ error: '분석할 사이트의 보안 점검 데이터가 없습니다.' });
      return;
    }
    const report = await generateSecurityAnalysis(inspection);
    res.json(report);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI 보안 분석 중 오류가 발생했습니다.';
    res.status(502).json({ error: message });
  }
});

// Vite dev middleware vs static production serving
async function startServer() {
  const candidateDistDir = fs.existsSync(path.join(__dirname, 'assets'))
    ? __dirname
    : path.resolve(__dirname, 'dist');
  const hasDistBuild =
    fs.existsSync(path.join(candidateDistDir, 'index.html')) &&
    fs.existsSync(path.join(candidateDistDir, 'assets'));
  const isBundledServer = path.basename(__filename) === 'server.js';
  const useProductionStatic =
    hasDistBuild && (process.env.NODE_ENV === 'production' || isBundledServer);

  if (useProductionStatic) {
    app.use(
      express.static(candidateDistDir, {
        index: 'index.html',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API 엔드포인트를 찾을 수 없습니다.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(candidateDistDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: __dirname,
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WhiteHat Browser server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
