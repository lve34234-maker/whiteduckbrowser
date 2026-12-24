import dns from 'dns/promises';
import net from 'net';
import type { CookieAuditItem, HeaderAuditItem, BlockedItem } from '../src/types.js';

export const REQUEST_TIMEOUT_MS = 12_000;
export const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_REDIRECTS = 5;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export const AD_DOMAIN_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /(^|\.)doubleclick\.net$/i, reason: 'Google DoubleClick 광고 네트워크' },
  { pattern: /(^|\.)googlesyndication\.com$/i, reason: 'Google AdSense 광고 스크립트' },
  { pattern: /(^|\.)googleadservices\.com$/i, reason: 'Google 광고 전환 추적' },
  { pattern: /(^|\.)adservice\.google\./i, reason: 'Google 광고 서비스' },
  { pattern: /(^|\.)pagead2\.googlesyndication\.com$/i, reason: 'Google 페이지 광고' },
  { pattern: /(^|\.)criteo\.(com|net)$/i, reason: 'Criteo 리타게팅 광고' },
  { pattern: /(^|\.)taboola\.com$/i, reason: 'Taboola 네이티브 광고' },
  { pattern: /(^|\.)outbrain\.com$/i, reason: 'Outbrain 추천 광고' },
  { pattern: /(^|\.)adnxs\.com$/i, reason: 'AppNexus(Xandr) 광고 익스체인지' },
  { pattern: /(^|\.)rubiconproject\.com$/i, reason: 'Rubicon 광고 플랫폼' },
  { pattern: /(^|\.)pubmatic\.com$/i, reason: 'PubMatic 광고 플랫폼' },
  { pattern: /(^|\.)openx\.net$/i, reason: 'OpenX 광고 플랫폼' },
  { pattern: /(^|\.)casalemedia\.com$/i, reason: 'Index Exchange 광고' },
  { pattern: /(^|\.)amazon-adsystem\.com$/i, reason: 'Amazon 광고 시스템' },
  { pattern: /(^|\.)adfit\.kakao\.com$/i, reason: '카카오 AdFit 광고' },
  { pattern: /(^|\.)t1\.daumcdn\.net$/i, reason: '' }, // checked specifically via path so core CSS/JS loads
  { pattern: /(^|\.)ads-twitter\.com$/i, reason: 'X(Twitter) 광고 네트워크' },
  { pattern: /(^|\.)popads\.net$/i, reason: 'PopAds 팝업 광고' },
  { pattern: /(^|\.)propellerads\.com$/i, reason: 'PropellerAds 광고' },
  { pattern: /(^|\.)moatads\.com$/i, reason: 'Moat 광고 측정' },
  { pattern: /(^|\.)adsrvr\.org$/i, reason: 'The Trade Desk 광고' },
  { pattern: /(^|\.)serving-sys\.com$/i, reason: 'Sizmek 광고 서버' },
  { pattern: /(^|\.)adroll\.com$/i, reason: 'AdRoll 리타게팅 광고' },
  { pattern: /(^|\.)mediavine\.com$/i, reason: 'Mediavine 광고 네트워크' },
  { pattern: /(^|\.)adform\.net$/i, reason: 'Adform 광고 플랫폼' },
  { pattern: /(^|\.)naver\.com$/i, reason: '' }, // checked specifically via path
  { pattern: /(^|\.)(ads?|banner|adserver|pagead)\.[a-z0-9-]+\.[a-z]{2,}$/i, reason: '광고 서브도메인 패턴 일치' },
];

export const TRACKER_DOMAIN_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /(^|\.)google-analytics\.com$/i, reason: 'Google Analytics 사용자 추적' },
  { pattern: /(^|\.)googletagmanager\.com$/i, reason: 'Google Tag Manager 태그 수집' },
  { pattern: /(^|\.)analytics\.google\.com$/i, reason: 'Google 분석 수집기' },
  { pattern: /(^|\.)connect\.facebook\.net$/i, reason: 'Meta Pixel/SDK 행동 추적' },
  { pattern: /(^|\.)facebook\.com$/i, reason: '' }, // path checked separately
  { pattern: /(^|\.)hotjar\.com$/i, reason: 'Hotjar 세션 리코딩/히트맵' },
  { pattern: /(^|\.)mixpanel\.com$/i, reason: 'Mixpanel 이벤트 추적' },
  { pattern: /(^|\.)amplitude\.com$/i, reason: 'Amplitude 사용자 행동 분석' },
  { pattern: /(^|\.)segment\.(io|com)$/i, reason: 'Segment CDP 데이터 수집' },
  { pattern: /(^|\.)clarity\.ms$/i, reason: 'Microsoft Clarity 세션 추적' },
  { pattern: /(^|\.)fullstory\.com$/i, reason: 'FullStory 세션 녹화' },
  { pattern: /(^|\.)scorecardresearch\.com$/i, reason: 'Comscore 웹 추적' },
  { pattern: /(^|\.)quantserve\.com$/i, reason: 'Quantcast 오디언스 추적' },
  { pattern: /(^|\.)nr-data\.net$/i, reason: 'New Relic 브라우저 텔레메트리' },
  { pattern: /(^|\.)bam\.nr-data\.net$/i, reason: 'New Relic 텔레메트리' },
  { pattern: /(^|\.)tiara\.kakao\.com$/i, reason: '카카오 Tiara 행동 분석' },
  { pattern: /(^|\.)wcs\.naver\.com$/i, reason: '네이버 WCS 로그 추적' },
  { pattern: /(^|\.)analytics\.tiktok\.com$/i, reason: 'TikTok 추적 픽셀' },
  { pattern: /(^|\.)bat\.bing\.com$/i, reason: 'Bing UET 추적 태그' },
  { pattern: /(^|\.)snap\.licdn\.com$/i, reason: 'LinkedIn Insight 추적' },
  { pattern: /(^|\.)px\.ads\.linkedin\.com$/i, reason: 'LinkedIn 전환 픽셀' },
  { pattern: /(^|\.)sentry\.io$/i, reason: 'Sentry 오류/세션 텔레메트리' },
  { pattern: /(^|\.)browser-intake-datadoghq\.com$/i, reason: 'Datadog RUM 추적' },
  { pattern: /(^|\.)optimizely\.com$/i, reason: 'Optimizely A/B 추적' },
  { pattern: /(^|\.)intercom\.io$/i, reason: 'Intercom 사용자 추적 위젯' },
  { pattern: /(^|\.)heapanalytics\.com$/i, reason: 'Heap 이벤트 추적' },
  { pattern: /(^|\.)demdex\.net$/i, reason: 'Adobe Audience Manager 추적' },
  { pattern: /(^|\.)omtrdc\.net$/i, reason: 'Adobe Analytics 추적' },
  { pattern: /(^|\.)statcounter\.com$/i, reason: 'StatCounter 방문자 추적' },
  { pattern: /(^|\.)yandex\.ru$/i, reason: '' }, // path checked separately
];

export const AD_ELEMENT_SELECTORS = [
  'ins.adsbygoogle',
  '[id^="google_ads_"]',
  '[id^="div-gpt-ad"]',
  '[data-ad-slot]',
  '[data-ad-client]',
  '[data-google-query-id]',
  'iframe[src*="doubleclick.net"]',
  'iframe[src*="googlesyndication"]',
  'iframe[src*="adfit.kakao"]',
  'iframe[src*="taboola"]',
  'iframe[src*="outbrain"]',
  '.ad-banner',
  '.ad-container',
  '.ad-wrapper',
  '.ad-slot',
  '.advertisement',
  '.sponsored-content',
];

export function classifyResourceUrl(rawUrl: string): { category: 'ad' | 'tracker' | 'pixel'; domain: string; reason: string } | null {
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const fullPath = (parsed.pathname + parsed.search).toLowerCase();

  // Specific path-based matches for multi-purpose domains
  if (host.endsWith('t1.daumcdn.net') && (fullPath.includes('/adfit') || fullPath.includes('/kas/') || fullPath.includes('/display'))) {
    return { category: 'ad', domain: host, reason: '카카오/다음 광고 리소스' };
  }
  if (host.endsWith('naver.com') && (fullPath.includes('wcs') || fullPath.includes('nam/ad') || fullPath.includes('glad') || host.includes('siape') || host.includes('ad.'))) {
    return { category: 'ad', domain: host, reason: '네이버 광고/로그 스크립트' };
  }
  if (host.endsWith('facebook.com') && (fullPath.includes('/tr') || fullPath.includes('pixel'))) {
    return { category: 'pixel', domain: host, reason: 'Meta 추적 픽셀' };
  }
  if (host.endsWith('yandex.ru') && fullPath.includes('metrika')) {
    return { category: 'tracker', domain: host, reason: 'Yandex Metrika 추적' };
  }

  for (const entry of AD_DOMAIN_PATTERNS) {
    if (entry.reason && entry.pattern.test(host)) {
      return { category: 'ad', domain: host, reason: entry.reason };
    }
  }
  for (const entry of TRACKER_DOMAIN_PATTERNS) {
    if (entry.reason && entry.pattern.test(host)) {
      return { category: 'tracker', domain: host, reason: entry.reason };
    }
  }

  if (/(\/pixel|\/beacon|\/telemetry|\/collect|\/gtag\/js|\/fbevents\.js|\/adsbygoogle\.js|\/prebid)/i.test(fullPath)) {
    return { category: 'tracker', domain: host, reason: '추적 스크립트/비콘 경로 패턴 감지' };
  }

  return null;
}

export function normalizeTargetUrl(raw: string): URL {
  let candidate = raw.trim();
  if (!candidate) {
    throw new Error('유효한 URL을 입력해 주세요.');
  }
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('올바르지 않은 URL 형식입니다.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('http:// 또는 https:// 주소만 탐색할 수 있습니다.');
  }
  if (!parsed.hostname || parsed.hostname.length > 253) {
    throw new Error('올바르지 않은 도메인입니다.');
  }
  return parsed;
}

export function extractRootDomain(hostname: string): string {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  if (net.isIP(lower)) return lower;
  const parts = lower.split('.');
  if (parts.length <= 2) return lower;
  const twoLevelTlds = new Set([
    'co.kr', 'or.kr', 'ne.kr', 'go.kr', 'ac.kr', 're.kr', 'pe.kr', 'hs.kr', 'ms.kr', 'es.kr', 'sc.kr', 'kg.kr',
    'co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'co.jp', 'ne.jp', 'or.jp', 'go.jp', 'ac.jp',
    'com.au', 'net.au', 'org.au', 'com.br', 'com.cn', 'com.tw', 'com.hk', 'co.nz', 'co.in',
  ]);
  const lastTwo = parts.slice(-2).join('.');
  if (twoLevelTlds.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, octet) => ((acc << 8) + parseInt(octet, 10)) >>> 0, 0);
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) {
    const n = ipv4ToInt(ip);
    const ranges: Array<[string, string]> = [
      ['0.0.0.0', '0.255.255.255'],
      ['10.0.0.0', '10.255.255.255'],
      ['100.64.0.0', '100.127.255.255'],
      ['127.0.0.0', '127.255.255.255'],
      ['169.254.0.0', '169.254.255.255'],
      ['172.16.0.0', '172.31.255.255'],
      ['192.0.0.0', '192.0.0.255'],
      ['192.0.2.0', '192.0.2.255'],
      ['192.168.0.0', '192.168.255.255'],
      ['198.18.0.0', '198.19.255.255'],
      ['198.51.100.0', '198.51.100.255'],
      ['203.0.113.0', '203.0.113.255'],
      ['224.0.0.0', '255.255.255.255'],
    ];
    return ranges.some(([start, end]) => n >= ipv4ToInt(start) && n <= ipv4ToInt(end));
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    // IPv4-mapped IPv6 address (e.g. ::ffff:127.0.0.1)
    if (lower.startsWith('::ffff:')) {
      const v4 = lower.slice(7);
      if (net.isIP(v4) === 4) {
        return isPrivateOrReservedIp(v4);
      }
      // Hex form ::ffff:7f00:1
      const hexParts = v4.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const dotted = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
          return isPrivateOrReservedIp(dotted);
        }
      }
      return true;
    }
    if (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb') ||
      lower.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function assertPublicHostname(hostname: string): Promise<string[]> {
  const clean = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    clean === 'localhost' ||
    clean.endsWith('.localhost') ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal')
  ) {
    throw new Error('내부/로컬 주소는 보안상 접근이 차단됩니다.');
  }

  if (net.isIP(clean)) {
    if (isPrivateOrReservedIp(clean)) {
      throw new Error('사설 또는 예약된 IP 주소는 보안상 접근이 차단됩니다.');
    }
    return [clean];
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(clean, { all: true, verbatim: true });
  } catch {
    throw new Error(`도메인 DNS 확인에 실패했습니다: ${clean}`);
  }
  if (!records.length) {
    throw new Error(`도메인의 IP 주소를 찾을 수 없습니다: ${clean}`);
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('내부망/사설 IP로 해석되는 도메인은 보안상 접근이 차단됩니다.');
    }
  }
  return records.map((r) => r.address);
}

export interface SafeFetchResult {
  response: Response;
  finalUrl: string;
  redirectChain: string[];
  bodyText: string;
  responseTimeMs: number;
  setCookies: string[];
  headersMap: Record<string, string>;
}

export async function fetchSafeUrl(
  rawUrl: string,
  options?: { accept?: string; timeoutMs?: number }
): Promise<SafeFetchResult> {
  let currentUrl = normalizeTargetUrl(rawUrl);
  const redirectChain: string[] = [];
  const startedAt = Date.now();
  const timeoutMs = options?.timeoutMs ?? REQUEST_TIMEOUT_MS;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHostname(currentUrl.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: options?.accept ?? 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
          'DNT': '1',
          'Sec-GPC': '1',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) {
        break;
      }
      redirectChain.push(currentUrl.toString());
      const nextUrl = new URL(location, currentUrl);
      if (nextUrl.protocol !== 'http:' && nextUrl.protocol !== 'https:') {
        throw new Error('허용되지 않은 리다이렉트 프로토콜이 감지되었습니다.');
      }
      currentUrl = nextUrl;
      continue;
    }

    // Read body with strict size cap
    const reader = response.body?.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_RESPONSE_BYTES) {
            await reader.cancel();
            break;
          }
          chunks.push(value);
        }
      }
    }
    const merged = new Uint8Array(totalBytes > MAX_RESPONSE_BYTES ? chunks.reduce((a, b) => a + b.byteLength, 0) : totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const headersMap: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headersMap[key.toLowerCase()] = value;
    });

    // Decode with charset awareness (supports legacy Korean EUC-KR / CP949 pages)
    const contentTypeHeader = headersMap['content-type'] || '';
    const charsetMatch = contentTypeHeader.match(/charset\s*=\s*["']?([^;"'\s]+)/i);
    let bodyText: string;
    const detectedCharset = (charsetMatch?.[1] || '').toLowerCase();
    if (detectedCharset === 'euc-kr' || detectedCharset === 'ks_c_5601-1987' || detectedCharset === 'cp949') {
      try {
        bodyText = new TextDecoder('euc-kr', { fatal: false }).decode(merged);
      } catch {
        bodyText = new TextDecoder('utf-8', { fatal: false }).decode(merged);
      }
    } else {
      bodyText = new TextDecoder('utf-8', { fatal: false }).decode(merged);
    }

    const getSetCookie = (response.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
    const setCookies: string[] = typeof getSetCookie === 'function'
      ? getSetCookie.call(response.headers)
      : (response.headers.get('set-cookie') ? [response.headers.get('set-cookie') as string] : []);

    return {
      response,
      finalUrl: currentUrl.toString(),
      redirectChain,
      bodyText,
      responseTimeMs: Date.now() - startedAt,
      setCookies,
      headersMap,
    };
  }

  throw new Error('리다이렉트 횟수가 너무 많습니다 (최대 5회 초과).');
}

export function parseCookies(setCookies: string[], stripEnabled: boolean): CookieAuditItem[] {
  return setCookies.map((raw) => {
    const parts = raw.split(';').map((p) => p.trim());
    const [nameVal, ...attrs] = parts;
    const eqIdx = nameVal.indexOf('=');
    const name = eqIdx > -1 ? nameVal.slice(0, eqIdx).trim() : nameVal.trim();

    let secure = false;
    let httpOnly = false;
    let sameSite = '미지정';
    let domain = '';
    let path = '/';

    for (const attr of attrs) {
      const lower = attr.toLowerCase();
      if (lower === 'secure') secure = true;
      else if (lower === 'httponly') httpOnly = true;
      else if (lower.startsWith('samesite=')) sameSite = attr.split('=')[1]?.trim() || '미지정';
      else if (lower.startsWith('domain=')) domain = attr.split('=')[1]?.trim() || '';
      else if (lower.startsWith('path=')) path = attr.split('=')[1]?.trim() || '/';
    }

    const issues: string[] = [];
    if (!secure) issues.push('Secure 속성 누락 (HTTP 평문 전송 위험)');
    if (!httpOnly) issues.push('HttpOnly 속성 누락 (JS 접근/XSS 탈취 위험)');
    if (sameSite === '미지정') issues.push('SameSite 속성 누락 (CSRF 위험)');
    else if (sameSite.toLowerCase() === 'none' && !secure) issues.push('SameSite=None 사용 시 Secure 필수');

    return {
      name: name || '(unnamed)',
      secure,
      httpOnly,
      sameSite,
      domain,
      path,
      issues,
      stripped: stripEnabled,
    };
  });
}

export function auditSecurityHeaders(headers: Record<string, string>, isHttps: boolean): HeaderAuditItem[] {
  const items: HeaderAuditItem[] = [];

  const hsts = headers['strict-transport-security'] ?? null;
  items.push({
    name: 'HSTS (HTTPS 강제)',
    key: 'strict-transport-security',
    value: hsts,
    status: !isHttps ? 'fail' : hsts ? (/max-age=\d{7,}/i.test(hsts) ? 'pass' : 'warn') : 'fail',
    label: !isHttps ? '미지원 (HTTP)' : hsts ? (/max-age=\d{7,}/i.test(hsts) ? '양호' : '보강 필요') : '누락',
    description: '브라우저가 항상 암호화된 HTTPS 연결만 사용하도록 강제하여 다운그레이드 공격을 방지합니다.',
    recommendation: 'Strict-Transport-Security: max-age=31536000; includeSubDomains; preload',
  });

  const csp = headers['content-security-policy'] ?? null;
  let cspStatus: 'pass' | 'warn' | 'fail' = 'fail';
  let cspLabel = '누락';
  if (csp) {
    const hasUnsafeInline = /'unsafe-inline'|'unsafe-eval'/i.test(csp);
    if (hasUnsafeInline) {
      cspStatus = 'warn';
      cspLabel = '주의 (unsafe 허용)';
    } else {
      cspStatus = 'pass';
      cspLabel = '양호';
    }
  }
  items.push({
    name: 'CSP (콘텐츠 보안 정책)',
    key: 'content-security-policy',
    value: csp,
    status: cspStatus,
    label: cspLabel,
    description: '허용된 스크립트·스타일·이미지 출처만 실행하도록 제한해 XSS 및 데이터 유출을 차단합니다.',
    recommendation: "Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'self'",
  });

  const xcto = headers['x-content-type-options'] ?? null;
  const xctoOk = xcto?.toLowerCase().includes('nosniff') ?? false;
  items.push({
    name: 'X-Content-Type-Options',
    key: 'x-content-type-options',
    value: xcto,
    status: xctoOk ? 'pass' : 'fail',
    label: xctoOk ? '양호' : '누락',
    description: '브라우저의 MIME 타입 추측(스니핑)을 차단해 악성 파일이 스크립트로 실행되는 것을 방지합니다.',
    recommendation: 'X-Content-Type-Options: nosniff',
  });

  const xfo = headers['x-frame-options'] ?? null;
  const hasFrameAncestors = Boolean(csp && /frame-ancestors/i.test(csp));
  const xfoOk = Boolean(xfo && /^(deny|sameorigin)$/i.test(xfo.trim())) || hasFrameAncestors;
  items.push({
    name: '클릭재킹 방어 (X-Frame-Options)',
    key: 'x-frame-options',
    value: xfo ?? (hasFrameAncestors ? '(CSP frame-ancestors 적용됨)' : null),
    status: xfoOk ? 'pass' : 'warn',
    label: xfoOk ? '양호' : '누락',
    description: '외부 사이트가 페이지를 숨겨진 iframe에 삽입해 클릭을 유도하는 클릭재킹 공격을 차단합니다.',
    recommendation: "X-Frame-Options: DENY (또는 CSP frame-ancestors 'none')",
  });

  const rp = headers['referrer-policy'] ?? null;
  const weakRp = rp ? /unsafe-url|no-referrer-when-downgrade/i.test(rp) : false;
  items.push({
    name: 'Referrer-Policy',
    key: 'referrer-policy',
    value: rp,
    status: !rp ? 'warn' : weakRp ? 'warn' : 'pass',
    label: !rp ? '누락' : weakRp ? '완화됨' : '양호',
    description: '외부 링크 이동 시 민감한 URL 쿼리나 경로 정보가 Referer 헤더로 유출되는 것을 줄입니다.',
    recommendation: 'Referrer-Policy: strict-origin-when-cross-origin',
  });

  const pp = headers['permissions-policy'] ?? headers['feature-policy'] ?? null;
  items.push({
    name: 'Permissions-Policy',
    key: 'permissions-policy',
    value: pp,
    status: pp ? 'pass' : 'warn',
    label: pp ? '양호' : '누락',
    description: '카메라, 마이크, 위치정보 등 민감한 브라우저 API 접근 권한을 명시적으로 제한합니다.',
    recommendation: 'Permissions-Policy: geolocation=(), microphone=(), camera=()',
  });

  const coop = headers['cross-origin-opener-policy'] ?? null;
  items.push({
    name: 'COOP (교차 출처 격리)',
    key: 'cross-origin-opener-policy',
    value: coop,
    status: coop ? 'pass' : 'info',
    label: coop ? '적용됨' : '미설정',
    description: '교차 출처 팝업/탭과의 프로세스 및 window 참조를 격리합니다.',
    recommendation: 'Cross-Origin-Opener-Policy: same-origin',
  });

  const serverHeader = headers['server'] ?? null;
  const poweredBy = headers['x-powered-by'] ?? null;
  const versionLeak = Boolean((serverHeader && /\d+\.\d+/.test(serverHeader)) || poweredBy);
  items.push({
    name: '서버 정보 노출 여부',
    key: 'server / x-powered-by',
    value: [serverHeader ? `Server: ${serverHeader}` : null, poweredBy ? `X-Powered-By: ${poweredBy}` : null]
      .filter(Boolean)
      .join(' | ') || null,
    status: versionLeak ? 'warn' : 'pass',
    label: versionLeak ? '버전/스택 노출' : '양호 (최소화)',
    description: '서버 소프트웨어 버전이나 프레임워크명이 노출되면 공격자가 알려진 취약점 매칭에 악용할 수 있습니다.',
    recommendation: 'Nginx: server_tokens off; / Express: app.disable("x-powered-by");',
  });

  return items;
}

export function aggregateBlockedItems(items: Array<{ domain: string; category: 'ad' | 'tracker' | 'cookie' | 'pixel'; reason: string }>): BlockedItem[] {
  const map = new Map<string, BlockedItem>();
  for (const item of items) {
    const key = `${item.category}:${item.domain}`;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, { ...item, count: 1 });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

export function detectChallengePage(
  statusCode: number | null,
  headers: Record<string, string>,
  bodyText: string
): { detected: boolean; provider: string | null } {
  const cfMitigated = (headers['cf-mitigated'] || '').toLowerCase();
  const serverHdr = (headers['server'] || '').toLowerCase();
  const sample = bodyText.slice(0, 12_000).toLowerCase();

  if (
    cfMitigated.includes('challenge') ||
    (sample.includes('just a moment...') && (sample.includes('cloudflare') || sample.includes('_cf_chl_opt') || sample.includes('turnstile'))) ||
    sample.includes('attention required! | cloudflare') ||
    sample.includes('cf-browser-verification')
  ) {
    return { detected: true, provider: 'Cloudflare 봇 보호 (보안 확인 페이지)' };
  }

  if (sample.includes('ddos-guard') || serverHdr.includes('ddos-guard')) {
    if (statusCode === 403 || statusCode === 503 || sample.includes('checking your browser')) {
      return { detected: true, provider: 'DDoS-Guard 보안 확인' };
    }
  }

  if (
    (statusCode === 403 || statusCode === 429 || statusCode === 503) &&
    (sample.includes('access denied') || sample.includes('reference #') || sample.includes('akamai') || sample.includes('bot protection') || sample.includes('enable javascript and cookies to continue'))
  ) {
    const provider = sample.includes('akamai')
      ? 'Akamai WAF 접근 차단'
      : `보안 방화벽/봇 차단 (HTTP ${statusCode})`;
    return { detected: true, provider };
  }

  if (statusCode === 403 || statusCode === 429) {
    return { detected: true, provider: `접근 제한 응답 (HTTP ${statusCode})` };
  }

  return { detected: false, provider: null };
}
