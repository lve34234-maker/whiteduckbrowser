import dns from 'dns/promises';
import tls from 'tls';
import * as cheerio from 'cheerio';
import type {
  DnsRecords,
  DomainRdapInfo,
  FormFinding,
  InspectResponse,
  IpInfo,
  TlsInfo,
} from '../src/types.js';
import {
  aggregateBlockedItems,
  assertPublicHostname,
  auditSecurityHeaders,
  classifyResourceUrl,
  detectChallengePage,
  extractRootDomain,
  fetchSafeUrl,
  isPrivateOrReservedIp,
  normalizeTargetUrl,
  parseCookies,
} from './security.js';

async function resolveDnsRecords(hostname: string, ipList: string[]): Promise<DnsRecords> {
  const safeCall = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch {
      return fallback;
    }
  };

  const root = extractRootDomain(hostname);
  const [a, aaaa, mx, ns, txt, cname, dmarcTxt, ptr] = await Promise.all([
    safeCall(() => dns.resolve4(hostname), []),
    safeCall(() => dns.resolve6(hostname), []),
    safeCall(() => dns.resolveMx(root), []),
    safeCall(() => dns.resolveNs(root), []),
    safeCall(() => dns.resolveTxt(root), []),
    safeCall(() => dns.resolveCname(hostname), []),
    safeCall(() => dns.resolveTxt(`_dmarc.${root}`), []),
    ipList[0] ? safeCall(() => dns.reverse(ipList[0]), []) : Promise.resolve([]),
  ]);

  const flatTxt = txt.map((parts) => parts.join(''));
  const spfRecord = flatTxt.find((t) => t.toLowerCase().startsWith('v=spf1')) ?? null;
  const flatDmarc = dmarcTxt.map((parts) => parts.join(''));
  const dmarcRecord = flatDmarc.find((t) => t.toLowerCase().startsWith('v=dmarc1')) ?? null;

  return {
    a: a.length ? a : ipList.filter((ip) => ip.includes('.')),
    aaaa: aaaa.length ? aaaa : ipList.filter((ip) => ip.includes(':')),
    mx: mx.sort((x, y) => x.priority - y.priority),
    ns,
    txt: flatTxt.slice(0, 12),
    cname,
    ptr,
    hasSpf: Boolean(spfRecord),
    spfRecord,
    hasDmarc: Boolean(dmarcRecord),
    dmarcRecord,
  };
}

async function inspectTls(hostname: string, isHttps: boolean): Promise<TlsInfo> {
  if (!isHttps) {
    return {
      enabled: false,
      authorized: false,
      protocol: null,
      cipher: null,
      issuer: null,
      subject: null,
      validFrom: null,
      validTo: null,
      daysRemaining: null,
      altNames: [],
      error: '평문 HTTP 연결로 TLS 인증서가 적용되어 있지 않습니다.',
    };
  }

  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: hostname,
        port: 443,
        servername: hostname,
        rejectUnauthorized: false,
        timeout: 6000,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate(true);
          const protocol = socket.getProtocol() || null;
          const cipherInfo = socket.getCipher();
          const authorized = socket.authorized;
          const authError = socket.authorizationError ? String(socket.authorizationError) : null;

          let daysRemaining: number | null = null;
          if (cert?.valid_to) {
            const diffMs = new Date(cert.valid_to).getTime() - Date.now();
            daysRemaining = Math.floor(diffMs / (1000 * 60 * 60 * 24));
          }

          const altNames = cert?.subjectaltname
            ? cert.subjectaltname
                .split(',')
                .map((s) => s.trim().replace(/^DNS:/i, ''))
                .slice(0, 12)
            : [];

          const firstStr = (val: string | string[] | undefined): string | null =>
            Array.isArray(val) ? (val[0] ?? null) : (val ?? null);

          socket.end();
          resolve({
            enabled: true,
            authorized,
            protocol,
            cipher: cipherInfo?.name ?? null,
            issuer: firstStr(cert?.issuer?.O) || firstStr(cert?.issuer?.CN),
            subject: firstStr(cert?.subject?.CN),
            validFrom: cert?.valid_from || null,
            validTo: cert?.valid_to || null,
            daysRemaining,
            altNames,
            error: authorized ? null : authError || '인증서 신뢰 체인 검증 경고',
          });
        } catch (err) {
          socket.destroy();
          resolve({
            enabled: true,
            authorized: false,
            protocol: null,
            cipher: null,
            issuer: null,
            subject: null,
            validFrom: null,
            validTo: null,
            daysRemaining: null,
            altNames: [],
            error: err instanceof Error ? err.message : 'TLS 분석 중 오류 발생',
          });
        }
      }
    );

    socket.on('timeout', () => {
      socket.destroy();
      resolve({
        enabled: true,
        authorized: false,
        protocol: null,
        cipher: null,
        issuer: null,
        subject: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        altNames: [],
        error: 'TLS 핸드셰이크 시간 초과',
      });
    });

    socket.on('error', (err) => {
      resolve({
        enabled: false,
        authorized: false,
        protocol: null,
        cipher: null,
        issuer: null,
        subject: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        altNames: [],
        error: err.message || 'TLS 연결 실패',
      });
    });
  });
}

async function lookupIpInfo(ip: string | undefined, ptr: string[]): Promise<IpInfo | null> {
  if (!ip || isPrivateOrReservedIp(ip)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = await res.json() as {
      success?: boolean;
      ip?: string;
      country?: string;
      country_code?: string;
      region?: string;
      city?: string;
      connection?: { asn?: number; org?: string; isp?: string; domain?: string };
      timezone?: { id?: string };
      security?: { hosting?: boolean; proxy?: boolean; vpn?: boolean };
      latitude?: number;
      longitude?: number;
    };
    if (data.success === false) return null;

    return {
      ip: data.ip || ip,
      country: data.country || '알 수 없음',
      countryCode: data.country_code || '',
      region: data.region || '',
      city: data.city || '',
      isp: data.connection?.isp || data.connection?.org || '알 수 없음',
      org: data.connection?.org || data.connection?.isp || '알 수 없음',
      asn: data.connection?.asn ? `AS${data.connection.asn}` : '정보 없음',
      timezone: data.timezone?.id || '정보 없음',
      isHosting: Boolean(data.security?.hosting),
      isProxy: Boolean(data.security?.proxy || data.security?.vpn),
      latitude: typeof data.latitude === 'number' ? data.latitude : null,
      longitude: typeof data.longitude === 'number' ? data.longitude : null,
      reverseDns: ptr[0] || null,
    };
  } catch {
    return {
      ip,
      country: '조회 실패',
      countryCode: '',
      region: '',
      city: '',
      isp: '외부 조회 시간 초과',
      org: '정보 없음',
      asn: '정보 없음',
      timezone: '정보 없음',
      isHosting: false,
      isProxy: false,
      latitude: null,
      longitude: null,
      reverseDns: ptr[0] || null,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function lookupRdap(rootDomain: string): Promise<DomainRdapInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(rootDomain)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/rdap+json, application/json' },
    });
    if (!res.ok) return null;
    const data = await res.json() as {
      ldhName?: string;
      status?: string[];
      nameservers?: Array<{ ldhName?: string }>;
      events?: Array<{ eventAction?: string; eventDate?: string }>;
      entities?: Array<{
        roles?: string[];
        vcardArray?: [string, Array<[string, Record<string, unknown>, string, unknown]>];
      }>;
    };

    const findEvent = (action: string) =>
      data.events?.find((e) => e.eventAction?.toLowerCase() === action)?.eventDate ?? null;

    let registrar: string | null = null;
    const registrarEntity = data.entities?.find((e) => e.roles?.includes('registrar'));
    if (registrarEntity?.vcardArray?.[1]) {
      const fnEntry = registrarEntity.vcardArray[1].find((item) => item[0] === 'fn');
      if (fnEntry && typeof fnEntry[3] === 'string') {
        registrar = fnEntry[3];
      }
    }

    return {
      domain: data.ldhName || rootDomain,
      registrar,
      registeredAt: findEvent('registration'),
      expiresAt: findEvent('expiration'),
      updatedAt: findEvent('last changed') || findEvent('last update of rdap database'),
      status: (data.status || []).slice(0, 6),
      nameservers: (data.nameservers || []).map((ns) => ns.ldhName || '').filter(Boolean).slice(0, 8),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function extractHtmlSecuritySignals(html: string, baseUrl: string) {
  const $ = cheerio.load(html);
  const baseParsed = new URL(baseUrl);
  const isHttps = baseParsed.protocol === 'https:';
  const externalScriptDomains = new Set<string>();
  const blockedRaw: Array<{ domain: string; category: 'ad' | 'tracker' | 'cookie' | 'pixel'; reason: string }> = [];
  let mixedContentCount = 0;

  $('script[src]').each((_, el) => {
    const src = $(el).attr('src');
    if (!src) return;
    try {
      const resolved = new URL(src, baseUrl);
      if (isHttps && resolved.protocol === 'http:') mixedContentCount++;
      if (resolved.hostname !== baseParsed.hostname) {
        externalScriptDomains.add(resolved.hostname);
      }
      const cls = classifyResourceUrl(resolved.toString());
      if (cls) blockedRaw.push(cls);
    } catch {
      // ignore invalid URL
    }
  });

  $('iframe[src]').each((_, el) => {
    const src = $(el).attr('src');
    if (!src) return;
    try {
      const resolved = new URL(src, baseUrl);
      if (isHttps && resolved.protocol === 'http:') mixedContentCount++;
      const cls = classifyResourceUrl(resolved.toString());
      if (cls) blockedRaw.push(cls);
    } catch {
      // ignore
    }
  });

  $('img[src]').each((_, el) => {
    const src = $(el).attr('src');
    if (!src) return;
    try {
      const resolved = new URL(src, baseUrl);
      if (isHttps && resolved.protocol === 'http:') mixedContentCount++;
      const w = $(el).attr('width');
      const h = $(el).attr('height');
      const isTinyPixel = (w === '1' || w === '0') && (h === '1' || h === '0');
      const cls = classifyResourceUrl(resolved.toString());
      if (cls) {
        blockedRaw.push({ ...cls, category: isTinyPixel ? 'pixel' : cls.category });
      } else if (isTinyPixel && resolved.hostname !== baseParsed.hostname) {
        blockedRaw.push({
          domain: resolved.hostname,
          category: 'pixel',
          reason: '1x1 외부 추적 픽셀 의심',
        });
      }
    } catch {
      // ignore
    }
  });

  const forms: FormFinding[] = [];
  $('form').each((_, el) => {
    const form = $(el);
    const actionRaw = form.attr('action') || '';
    const method = (form.attr('method') || 'GET').toUpperCase();
    let actionResolved = baseUrl;
    let isInsecureAction = false;
    try {
      actionResolved = new URL(actionRaw || baseUrl, baseUrl).toString();
      isInsecureAction = actionResolved.startsWith('http://');
    } catch {
      actionResolved = actionRaw;
    }

    const passwordInputs = form.find('input[type="password"]');
    const hasPasswordInput = passwordInputs.length > 0;
    const missingAutocompleteOff = hasPasswordInput &&
      passwordInputs.toArray().some((inp) => {
        const ac = ($(inp).attr('autocomplete') || '').toLowerCase();
        return ac !== 'off' && ac !== 'new-password' && ac !== 'current-password';
      });
    const hasCsrfField = form.find('input[name*="csrf" i], input[name*="token" i], input[name*="nonce" i], input[name="_token" i]').length > 0;
    const missingCsrfHint = method === 'POST' && !hasCsrfField;

    forms.push({
      action: actionResolved,
      method,
      hasPasswordInput,
      isInsecureAction,
      missingAutocompleteOff,
      missingCsrfHint,
    });
  });

  const blockedItems = aggregateBlockedItems(blockedRaw);
  const adsBlocked = blockedRaw.filter((i) => i.category === 'ad').length;
  const trackersBlocked = blockedRaw.filter((i) => i.category === 'tracker' || i.category === 'pixel').length;

  return {
    externalScriptDomains: Array.from(externalScriptDomains).slice(0, 25),
    mixedContentCount,
    forms: forms.slice(0, 10),
    blockedPreview: {
      adsBlocked,
      trackersBlocked,
      blockedItems,
    },
  };
}

function calculateSecurityGrade(params: {
  isHttps: boolean;
  tls: TlsInfo;
  headerAudit: ReturnType<typeof auditSecurityHeaders>;
  cookies: ReturnType<typeof parseCookies>;
  dns: DnsRecords;
  mixedContentCount: number;
  forms: FormFinding[];
}): { grade: InspectResponse['grade']; score: number; summaryCounts: InspectResponse['summaryCounts'] } {
  let score = 100;
  if (!params.isHttps) score -= 35;
  else {
    if (!params.tls.authorized) score -= 18;
    if (params.tls.daysRemaining !== null && params.tls.daysRemaining < 15) score -= 12;
    if (params.tls.protocol === 'TLSv1' || params.tls.protocol === 'TLSv1.1') score -= 20;
  }

  for (const h of params.headerAudit) {
    if (h.status === 'fail') score -= 9;
    else if (h.status === 'warn') score -= 4;
  }

  const insecureCookies = params.cookies.filter((c) => c.issues.length > 0).length;
  score -= Math.min(insecureCookies * 4, 16);

  if (!params.dns.hasSpf) score -= 4;
  if (!params.dns.hasDmarc) score -= 4;
  if (params.mixedContentCount > 0) score -= Math.min(params.mixedContentCount * 3, 12);
  if (params.forms.some((f) => f.isInsecureAction)) score -= 15;

  score = Math.max(0, Math.min(100, Math.round(score)));

  let grade: InspectResponse['grade'] = 'F';
  if (score >= 92) grade = 'A+';
  else if (score >= 82) grade = 'A';
  else if (score >= 70) grade = 'B';
  else if (score >= 55) grade = 'C';
  else if (score >= 40) grade = 'D';

  const summaryCounts = {
    pass: params.headerAudit.filter((h) => h.status === 'pass').length + (params.tls.authorized ? 1 : 0) + (params.dns.hasSpf ? 1 : 0) + (params.dns.hasDmarc ? 1 : 0),
    warn: params.headerAudit.filter((h) => h.status === 'warn').length + (insecureCookies > 0 ? 1 : 0) + (!params.dns.hasSpf ? 1 : 0) + (!params.dns.hasDmarc ? 1 : 0),
    fail: params.headerAudit.filter((h) => h.status === 'fail').length + (!params.isHttps ? 1 : 0) + (params.mixedContentCount > 0 ? 1 : 0),
  };

  return { grade, score, summaryCounts };
}

export async function runSiteInspection(rawUrl: string): Promise<InspectResponse> {
  const targetUrl = normalizeTargetUrl(rawUrl);
  const ipList = await assertPublicHostname(targetUrl.hostname);
  const rootDomain = extractRootDomain(targetUrl.hostname);

  const [fetchResult, dnsRecords, rdap] = await Promise.all([
    fetchSafeUrl(targetUrl.toString()).catch(() => null),
    resolveDnsRecords(targetUrl.hostname, ipList),
    lookupRdap(rootDomain),
  ]);

  const finalUrl = fetchResult?.finalUrl || targetUrl.toString();
  const finalParsed = new URL(finalUrl);
  const isHttps = finalParsed.protocol === 'https:';

  const [tlsInfo, ipInfo] = await Promise.all([
    inspectTls(finalParsed.hostname, isHttps),
    lookupIpInfo(dnsRecords.a[0] || ipList[0], dnsRecords.ptr),
  ]);

  const rawHeaders = fetchResult?.headersMap || {};
  const headerAudit = auditSecurityHeaders(rawHeaders, isHttps);
  const cookies = parseCookies(fetchResult?.setCookies || [], true);

  const contentType = rawHeaders['content-type'] || '';
  const htmlSignals = fetchResult && contentType.includes('text/html')
    ? extractHtmlSecuritySignals(fetchResult.bodyText, finalUrl)
    : {
        externalScriptDomains: [],
        mixedContentCount: 0,
        forms: [],
        blockedPreview: { adsBlocked: 0, trackersBlocked: 0, blockedItems: [] },
      };

  const serverHeader = rawHeaders['server'] || null;
  const poweredBy = rawHeaders['x-powered-by'] || null;

  const { grade, score, summaryCounts } = calculateSecurityGrade({
    isHttps,
    tls: tlsInfo,
    headerAudit,
    cookies,
    dns: dnsRecords,
    mixedContentCount: htmlSignals.mixedContentCount,
    forms: htmlSignals.forms,
  });

  const challenge = detectChallengePage(
    fetchResult?.response.status ?? null,
    rawHeaders,
    fetchResult?.bodyText || ''
  );

  return {
    url: targetUrl.toString(),
    finalUrl,
    hostname: finalParsed.hostname,
    rootDomain,
    protocol: finalParsed.protocol.replace(':', '').toUpperCase(),
    statusCode: fetchResult?.response.status ?? null,
    responseTimeMs: fetchResult?.responseTimeMs ?? null,
    grade,
    score,
    challengeDetected: challenge.detected,
    challengeProvider: challenge.provider || undefined,
    summaryCounts,
    ipInfo,
    dns: dnsRecords,
    rdap,
    tls: tlsInfo,
    headerAudit,
    serverDisclosure: {
      server: serverHeader,
      poweredBy,
      hasVersionLeak: Boolean((serverHeader && /\d+\.\d+/.test(serverHeader)) || poweredBy),
    },
    cookies,
    rawHeaders,
    blockedPreview: {
      adsBlocked: htmlSignals.blockedPreview.adsBlocked,
      trackersBlocked: htmlSignals.blockedPreview.trackersBlocked,
      cookiesStripped: cookies.length,
      blockedItems: htmlSignals.blockedPreview.blockedItems,
    },
    externalScriptDomains: htmlSignals.externalScriptDomains,
    mixedContentCount: htmlSignals.mixedContentCount,
    forms: htmlSignals.forms,
    inspectedAt: new Date().toISOString(),
  };
}
