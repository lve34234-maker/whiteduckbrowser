export interface SearchResultItem {
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
  source: 'web' | 'instant' | 'related';
}

export interface SearchResponse {
  query: string;
  instantAnswer: {
    heading: string;
    abstract: string;
    abstractSource: string;
    abstractUrl: string;
    image: string;
    answer: string;
    definition: string;
    definitionSource: string;
  } | null;
  relatedTopics: Array<{
    text: string;
    url: string;
  }>;
  results: SearchResultItem[];
  adsFiltered: number;
  trackersRemoved: number;
  searchedAt: string;
}

export interface BlockedItem {
  domain: string;
  category: 'ad' | 'tracker' | 'cookie' | 'pixel';
  reason: string;
  count: number;
}

export interface CookieAuditItem {
  name: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite: string;
  domain: string;
  path: string;
  issues: string[];
  stripped: boolean;
}

export interface HeaderAuditItem {
  name: string;
  key: string;
  value: string | null;
  status: 'pass' | 'warn' | 'fail' | 'info';
  label: string;
  description: string;
  recommendation: string;
}

export interface FormFinding {
  action: string;
  method: string;
  hasPasswordInput: boolean;
  isInsecureAction: boolean;
  missingAutocompleteOff: boolean;
  missingCsrfHint: boolean;
}

export interface PublicResourceItem {
  url: string;
  path: string;
  domain: string;
  type: 'document' | 'script' | 'style' | 'image' | 'iframe' | 'link';
  sameOrigin: boolean;
  blockedByShield: boolean;
  blockReason?: string;
}

export interface YouTubeVideoItem {
  videoId: string;
  title: string;
  channel: string;
  views: string;
  published: string;
  duration: string;
  thumbnail: string;
  description: string;
}

export interface YouTubeViewData {
  mode: 'feed' | 'watch';
  query: string;
  videos: YouTubeVideoItem[];
  activeVideoId?: string;
  activeTitle?: string;
  activeChannel?: string;
}

export interface BrowseResponse {
  finalUrl: string;
  originalUrl: string;
  hostname: string;
  protocol: string;
  statusCode: number;
  statusText: string;
  contentType: string;
  title: string;
  description: string;
  ogImage?: string;
  allowsFraming?: boolean;
  isDynamicSpa?: boolean;
  challengeDetected?: boolean;
  challengeProvider?: string;
  youtubeData?: YouTubeViewData;
  redirectChain: string[];
  sanitizedHtml: string;
  publicHtml: string;
  publicResources: PublicResourceItem[];
  readerTitle: string;
  readerExcerpt: string;
  readerParagraphs: string[];
  shieldStats: {
    adsBlocked: number;
    trackersBlocked: number;
    cookiesStripped: number;
    scriptsNeutralized: number;
    blockedItems: BlockedItem[];
  };
  externalScriptDomains: string[];
  mixedContentCount: number;
  cookies: CookieAuditItem[];
  forms: FormFinding[];
  headers: Record<string, string>;
  fetchedAt: string;
}

export interface DnsRecords {
  a: string[];
  aaaa: string[];
  mx: Array<{ exchange: string; priority: number }>;
  ns: string[];
  txt: string[];
  cname: string[];
  ptr: string[];
  hasSpf: boolean;
  spfRecord: string | null;
  hasDmarc: boolean;
  dmarcRecord: string | null;
}

export interface IpInfo {
  ip: string;
  country: string;
  countryCode: string;
  region: string;
  city: string;
  isp: string;
  org: string;
  asn: string;
  timezone: string;
  isHosting: boolean;
  isProxy: boolean;
  latitude: number | null;
  longitude: number | null;
  reverseDns: string | null;
}

export interface DomainRdapInfo {
  domain: string;
  registrar: string | null;
  registeredAt: string | null;
  expiresAt: string | null;
  updatedAt: string | null;
  status: string[];
  nameservers: string[];
}

export interface TlsInfo {
  enabled: boolean;
  authorized: boolean;
  protocol: string | null;
  cipher: string | null;
  issuer: string | null;
  subject: string | null;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  altNames: string[];
  error: string | null;
}

export interface InspectResponse {
  url: string;
  finalUrl: string;
  hostname: string;
  rootDomain: string;
  protocol: string;
  statusCode: number | null;
  responseTimeMs: number | null;
  grade: 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';
  score: number;
  challengeDetected?: boolean;
  challengeProvider?: string;
  summaryCounts: {
    pass: number;
    warn: number;
    fail: number;
  };
  ipInfo: IpInfo | null;
  dns: DnsRecords;
  rdap: DomainRdapInfo | null;
  tls: TlsInfo;
  headerAudit: HeaderAuditItem[];
  serverDisclosure: {
    server: string | null;
    poweredBy: string | null;
    hasVersionLeak: boolean;
  };
  cookies: CookieAuditItem[];
  rawHeaders: Record<string, string>;
  blockedPreview: {
    adsBlocked: number;
    trackersBlocked: number;
    cookiesStripped: number;
    blockedItems: BlockedItem[];
  };
  externalScriptDomains: string[];
  mixedContentCount: number;
  forms: FormFinding[];
  inspectedAt: string;
}

export interface AiVulnerability {
  id: string;
  title: string;
  severity: '높음' | '중간' | '낮음' | '정보';
  category: string;
  evidence: string;
  impact: string;
  remediation: string;
  codeExample: string;
}

export interface AiAnalysisReport {
  overallRisk: '낮음' | '보통' | '높음' | '심각';
  executiveSummary: string;
  strengths: string[];
  vulnerabilities: AiVulnerability[];
  privacyAssessment: string;
  domainIpCommentary: string;
  priorityChecklist: Array<{
    priority: '우선' | '권장' | '장기';
    task: string;
    reason: string;
  }>;
  analyzedAt: string;
  model: string;
}

export interface BlockedLogEntry {
  id: string;
  timestamp: string;
  siteUrl: string;
  siteHostname: string;
  domain: string;
  category: 'ad' | 'tracker' | 'cookie' | 'pixel';
  reason: string;
  count: number;
}

export interface HistoryEntry {
  id: string;
  url: string;
  title: string;
  visitedAt: string;
  adsBlocked: number;
  trackersBlocked: number;
  cookiesStripped: number;
}

export interface BookmarkEntry {
  id: string;
  url: string;
  title: string;
  addedAt: string;
}

export interface BrowserTab {
  id: string;
  title: string;
  mode: 'home' | 'search' | 'browse';
  url: string;
  searchQuery: string;
  history: Array<{ mode: 'home' | 'search' | 'browse'; url: string; searchQuery: string; title: string }>;
  historyIndex: number;
  loading: boolean;
  error: string | null;
  searchData: SearchResponse | null;
  browseData: BrowseResponse | null;
  inspectData: InspectResponse | null;
  aiReport: AiAnalysisReport | null;
  aiLoading: boolean;
  aiError: string | null;
  readerMode: boolean;
}

export interface ShieldPreferences {
  adBlockEnabled: boolean;
  cookieBlockEnabled: boolean;
  strictNoScript: boolean;
  safeReaderDefault: boolean;
  safeSearch: '1' | '-1' | '-2';
}
