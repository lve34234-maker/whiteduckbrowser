import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import * as cheerio from 'cheerio';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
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
  fetchSafeUrl,
  normalizeTargetUrl,
  parseCookies,
} from './server/security.js';
import { extractHtmlSecuritySignals, runSiteInspection } from './server/inspector.js';
import { generateSecurityAnalysis } from './server/gemini.js';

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
  let adsFiltered = 0;
  let trackersRemoved = 0;

  try {
    const iaUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1&kl=kr-kr`;
    const htmlUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=kr-kr`;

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

    // Remove <base> tags so relative URLs don't hijack routing
    $('base').remove();

    // Strip meta refresh & CSP that would interfere with sandboxed display
    $('meta[http-equiv="refresh" i]').remove();
    $('meta[http-equiv="content-security-policy" i]').remove();
    $('meta[http-equiv="set-cookie" i]').remove();

    // Rewrite scripts: strip ads/trackers and neutralize executable JS inside sandbox preview
    $('script').each((_, el) => {
      const src = $(el).attr('src');
      if (src) {
        try {
          const resolved = new URL(src, fetched.finalUrl).toString();
          const cls = classifyResourceUrl(resolved);
          if (cls && ((cls.category === 'ad' && adBlockEnabled) || (cls.category !== 'ad' && cookieBlockEnabled))) {
            blockedRaw.push(cls);
            $(el).remove();
            return;
          }
        } catch {
          // ignore
        }
      }
      // Neutralize scripts in safe browser preview to prevent untrusted JS execution / cookie theft
      scriptsNeutralized += 1;
      $(el).remove();
    });

    // Strip ad/tracker iframes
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

    // Check images for tracking pixels & convert relative URLs to absolute
    $('img').each((_, el) => {
      const img = $(el);
      const src = img.attr('src') || img.attr('data-src');
      if (!src) return;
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
        img.attr('loading', 'lazy');
      } catch {
        // ignore
      }
    });

    // Rewrite stylesheet links to absolute URLs
    $('link[href]').each((_, el) => {
      const link = $(el);
      const rel = (link.attr('rel') || '').toLowerCase();
      const href = link.attr('href');
      if (!href) return;
      if (rel.includes('preload') || rel.includes('preconnect') || rel.includes('dns-prefetch')) {
        link.remove();
        return;
      }
      try {
        const resolved = new URL(href, fetched.finalUrl).toString();
        link.attr('href', resolved);
        link.attr('referrerpolicy', 'no-referrer');
      } catch {
        link.remove();
      }
    });

    // Strip inline event handler attributes (onclick, onerror, onload, etc.)
    $('*').each((_, el) => {
      const node = el as { attribs?: Record<string, string> };
      if (!node.attribs) return;
      for (const attr of Object.keys(node.attribs)) {
        if (/^on/i.test(attr)) {
          $(el).removeAttr(attr);
        }
      }
    });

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

    // Neutralize forms inside preview so credentials aren't accidentally posted anywhere
    $('form').each((_, el) => {
      $(el).attr('action', '#');
      $(el).attr('data-wh-form-blocked', 'true');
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

    // Inject strict CSP + safe navigation postMessage bridge (runs inside opaque-origin sandbox="allow-scripts" WITHOUT allow-same-origin)
    const bridgeScript = `<script>
document.addEventListener('click', function(e) {
  var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
  if (!a) return;
  var href = a.getAttribute('href');
  if (!href || href.charAt(0) === '#') return;
  if (/^https?:\\/\\//i.test(href)) {
    e.preventDefault();
    window.parent.postMessage({ type: 'WH_NAVIGATE', url: href }, '*');
  }
}, true);
document.addEventListener('submit', function(e) {
  e.preventDefault();
}, true);
</script>`;

    const safetyHead = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https: http:; img-src https: http: data:; font-src https: http: data:; script-src 'unsafe-inline'; connect-src 'none'; frame-src 'none'; form-action 'none';">
<meta name="referrer" content="no-referrer">`;

    if ($('head').length === 0) {
      $('html').prepend('<head></head>');
    }
    $('head').prepend(safetyHead);
    if ($('body').length === 0) {
      $('html').append('<body></body>');
    }
    $('body').append(bridgeScript);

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
      title,
      description,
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
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname);
    app.use(express.static(distPath));
    app.get('*', (_, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WhiteHat Browser server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
