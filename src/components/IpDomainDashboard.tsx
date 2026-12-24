import React, { useState } from 'react';
import {
  Search,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Globe,
  Server,
  Lock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  PanelTopOpen,
  Cookie,
} from 'lucide-react';
import type { InspectResponse } from '../types';

interface IpDomainDashboardProps {
  data: InspectResponse | null;
  loading: boolean;
  error: string | null;
  onInspect: (url: string) => void;
  onOpenDetailWindow: (tab: 'ai' | 'resources' | 'headers' | 'blocked') => void;
}

function formatDate(iso: string | null): string {
  if (!iso) return '정보 없음';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function gradeColor(grade: InspectResponse['grade']): string {
  if (grade === 'A+' || grade === 'A') return 'text-emerald-600 dark:text-emerald-400';
  if (grade === 'B') return 'text-sky-600 dark:text-sky-400';
  if (grade === 'C') return 'text-amber-600 dark:text-amber-400';
  return 'text-red-600 dark:text-red-400';
}

export const IpDomainDashboard: React.FC<IpDomainDashboardProps> = ({
  data,
  loading,
  error,
  onInspect,
  onOpenDetailWindow,
}) => {
  const [targetInput, setTargetInput] = useState(data?.hostname || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = targetInput.trim();
    if (!trimmed) return;
    onInspect(trimmed);
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      {/* Header + Quick Inspect Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            IP 및 도메인 요약 대시보드
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            서버 IP, 호스팅/ASN, RDAP 등록 정보, TLS 인증서, DNS(SPF·DMARC), HTTP 보안 헤더와 쿠키 상태를 한눈에 요약합니다.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2 w-full md:w-auto">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white dark:bg-[#161B22] border border-slate-300 dark:border-slate-700 focus-within:border-emerald-600 dark:focus-within:border-emerald-500 flex-1 md:w-72">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              placeholder="점검할 도메인 (예: github.com)"
              className="flex-1 bg-transparent text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none min-w-0"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>점검</span>
          </button>
        </form>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-lg bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-64 rounded-lg bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
            <div className="h-64 rounded-lg bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          </div>
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div className="p-6 rounded-lg bg-red-500/5 border border-red-500/30 text-center space-y-2">
          <AlertTriangle className="w-6 h-6 text-red-500 mx-auto" />
          <div className="text-sm font-semibold text-red-700 dark:text-red-400">
            도메인 분석 실패
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">{error}</p>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && !data && (
        <div className="py-16 px-6 text-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#161B22] space-y-4">
          <Globe className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              아직 분석된 도메인이 없습니다
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              브라우저에서 웹사이트를 방문하거나 상단 입력창에 도메인을 입력하면 IP, DNS, TLS, 보안 헤더 요약 정보가 표시됩니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            {['github.com', 'cloudflare.com', 'owasp.org'].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setTargetInput(sample);
                  onInspect(sample);
                }}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D1117] hover:border-emerald-500 text-xs font-mono text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
              >
                {sample} 점검
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Populated Dashboard */}
      {!loading && data && (
        <div className="space-y-8">
          {/* Active Target Context + Action */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold text-sm text-slate-900 dark:text-white">
                {data.hostname}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{data.protocol}</span>
              {data.statusCode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">HTTP {data.statusCode}</span>
                </>
              )}
              {data.responseTimeMs !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{data.responseTimeMs}ms</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => onOpenDetailWindow('ai')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PanelTopOpen className="w-3.5 h-3.5" />
              <span>AI 한글 상세 진단·파일 구조 새 창 열기</span>
            </button>
          </div>

          {/* Challenge Notice Banner */}
          {data.challengeDetected && (
            <div className="flex items-start gap-3 px-4 py-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {data.challengeProvider || 'WAF / 봇 차단'} 보안 확인 응답이 감지되었습니다
                </div>
                <p className="text-amber-700/90 dark:text-amber-300/80 leading-relaxed">
                  서버에서 요청한 페이지가 실제 본문이 아닌 봇 확인 페이지로 응답되었습니다. 아래의 보안 등급, HTTP 헤더, 쿠키 결과는 원본 웹페이지가 아닌 앞단 보호 서비스 응답 기준이므로 참고용으로만 확인하세요. (IP · DNS · RDAP · TLS 정보는 정상 수집됩니다.)
                </p>
              </div>
            </div>
          )}

          {/* 4-Column Summary Strip (Single Elevation) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#161B22] divide-y lg:divide-y-0 divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {data.challengeDetected ? '응답 등급 (보안 확인 페이지 기준)' : '보안 설정 등급'}
              </div>
              <div className="flex items-baseline gap-2">
                <span className={`text-3xl font-semibold font-mono tabular-nums ${gradeColor(data.grade)}`}>
                  {data.grade}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {data.score} / 100
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                양호 {data.summaryCounts.pass} · 주의 {data.summaryCounts.warn} · 미흡 {data.summaryCounts.fail}
              </div>
            </div>

            <div className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">대표 서버 IP</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                {data.ipInfo?.ip || data.dns.a[0] || data.dns.aaaa[0] || '미확인'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {data.ipInfo ? `${data.ipInfo.country} ${data.ipInfo.city ? `· ${data.ipInfo.city}` : ''}` : '위치 정보 없음'}
              </div>
            </div>

            <div className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">TLS 암호화</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {data.tls.enabled ? data.tls.protocol || 'HTTPS' : '미적용 (HTTP)'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {data.tls.enabled
                  ? data.tls.daysRemaining !== null
                    ? `만료까지 ${data.tls.daysRemaining}일 남음`
                    : data.tls.issuer || '인증서 확인됨'
                  : '평문 통신 위험'}
              </div>
            </div>

            <div className="p-5 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">탐지된 광고·추적·쿠키</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {data.blockedPreview.adsBlocked + data.blockedPreview.trackersBlocked + data.blockedPreview.cookiesStripped}건
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                광고 {data.blockedPreview.adsBlocked} · 추적 {data.blockedPreview.trackersBlocked} · 쿠키 {data.blockedPreview.cookiesStripped}
              </div>
            </div>
          </div>

          {/* 2-Column Server IP / RDAP / TLS Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* IP & Hosting Card */}
            <section className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="flex items-center gap-2 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <Server className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">서버 IP 및 네트워크 인프라</h2>
              </div>
              <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {[
                  { label: 'IPv4 주소', value: data.dns.a.join(', ') || '없음', mono: true },
                  { label: 'IPv6 주소', value: data.dns.aaaa.slice(0, 2).join(', ') || '없음', mono: true },
                  { label: '역방향 DNS (PTR)', value: data.dns.ptr[0] || data.ipInfo?.reverseDns || '없음', mono: true },
                  { label: 'ASN 번호', value: data.ipInfo?.asn || '정보 없음', mono: true },
                  { label: 'ISP / 조직', value: data.ipInfo ? `${data.ipInfo.isp} / ${data.ipInfo.org}` : '정보 없음' },
                  {
                    label: '위치 / 시간대',
                    value: data.ipInfo
                      ? `${data.ipInfo.country} ${data.ipInfo.region} ${data.ipInfo.city} (${data.ipInfo.timezone})`
                      : '정보 없음',
                  },
                  {
                    label: '호스팅 / 프록시',
                    value: data.ipInfo
                      ? `${data.ipInfo.isHosting ? '클라우드·호스팅 IP' : '일반 네트워크'} · ${data.ipInfo.isProxy ? '프록시/VPN 감지' : '일반 노출'}`
                      : '정보 없음',
                  },
                  {
                    label: '응답 서버 헤더',
                    value: [data.serverDisclosure.server, data.serverDisclosure.poweredBy].filter(Boolean).join(' / ') || '노출 최소화됨',
                    mono: true,
                  },
                ].map((row) => (
                  <div key={row.label} className="grid grid-cols-3 gap-4 px-5 py-2.5">
                    <dt className="text-xs text-slate-500 dark:text-slate-400 self-center">{row.label}</dt>
                    <dd
                      className={`col-span-2 text-xs text-slate-800 dark:text-slate-200 break-all ${
                        row.mono ? 'font-mono tabular-nums' : ''
                      }`}
                    >
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* RDAP & TLS Certificate */}
            <div className="space-y-6">
              <section className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="flex items-center gap-2 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <Globe className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">도메인 등록 정보 (RDAP)</h2>
                </div>
                <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {[
                    { label: '루트 도메인', value: data.rootDomain, mono: true },
                    { label: '등록기관 (Registrar)', value: data.rdap?.registrar || '비공개 또는 조회 불가' },
                    { label: '등록일', value: formatDate(data.rdap?.registeredAt ?? null), mono: true },
                    { label: '만료일', value: formatDate(data.rdap?.expiresAt ?? null), mono: true },
                    {
                      label: '도메인 상태',
                      value: data.rdap?.status.slice(0, 2).join(', ') || '정보 없음',
                      mono: true,
                    },
                  ].map((row) => (
                    <div key={row.label} className="grid grid-cols-3 gap-4 px-5 py-2.5">
                      <dt className="text-xs text-slate-500 dark:text-slate-400 self-center">{row.label}</dt>
                      <dd
                        className={`col-span-2 text-xs text-slate-800 dark:text-slate-200 break-all ${
                          row.mono ? 'font-mono tabular-nums' : ''
                        }`}
                      >
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>

              <section className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">TLS / SSL 인증서</h2>
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      data.tls.authorized
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {data.tls.authorized ? '신뢰됨' : data.tls.enabled ? '검증 주의' : '미적용'}
                  </span>
                </div>
                <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {[
                    { label: '발급기관 (Issuer)', value: data.tls.issuer || '없음' },
                    { label: '프로토콜 / 암호화', value: [data.tls.protocol, data.tls.cipher].filter(Boolean).join(' · ') || '없음', mono: true },
                    {
                      label: '유효 기간',
                      value: data.tls.validFrom && data.tls.validTo
                        ? `${formatDate(data.tls.validFrom)} ~ ${formatDate(data.tls.validTo)}`
                        : '정보 없음',
                      mono: true,
                    },
                  ].map((row) => (
                    <div key={row.label} className="grid grid-cols-3 gap-4 px-5 py-2.5">
                      <dt className="text-xs text-slate-500 dark:text-slate-400 self-center">{row.label}</dt>
                      <dd
                        className={`col-span-2 text-xs text-slate-800 dark:text-slate-200 break-all ${
                          row.mono ? 'font-mono tabular-nums' : ''
                        }`}
                      >
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
                {data.tls.error && (
                  <div className="px-5 py-2.5 text-xs text-amber-700 dark:text-amber-400 bg-amber-500/5 border-t border-slate-100 dark:border-slate-800">
                    {data.tls.error}
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* DNS Records Summary */}
          <section className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">DNS 레코드 및 이메일 보안 (SPF · DMARC)</h2>
              <div className="flex items-center gap-3 text-xs">
                <span className={data.dns.hasSpf ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                  SPF: {data.dns.hasSpf ? '설정됨' : '누락'}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span className={data.dns.hasDmarc ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                  DMARC: {data.dns.hasDmarc ? '설정됨' : '누락'}
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#0D1117] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-5 font-medium w-28">레코드 타입</th>
                    <th className="py-2.5 px-5 font-medium">값</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {data.dns.ns.length > 0 && (
                    <tr>
                      <td className="py-2.5 px-5 text-slate-500 dark:text-slate-400">NS</td>
                      <td className="py-2.5 px-5 text-slate-800 dark:text-slate-200 break-all">{data.dns.ns.join(', ')}</td>
                    </tr>
                  )}
                  {data.dns.cname.length > 0 && (
                    <tr>
                      <td className="py-2.5 px-5 text-slate-500 dark:text-slate-400">CNAME</td>
                      <td className="py-2.5 px-5 text-slate-800 dark:text-slate-200 break-all">{data.dns.cname.join(', ')}</td>
                    </tr>
                  )}
                  {data.dns.mx.length > 0 && (
                    <tr>
                      <td className="py-2.5 px-5 text-slate-500 dark:text-slate-400">MX</td>
                      <td className="py-2.5 px-5 text-slate-800 dark:text-slate-200 break-all">
                        {data.dns.mx.map((m) => `${m.exchange} (우선순위 ${m.priority})`).join(', ')}
                      </td>
                    </tr>
                  )}
                  {data.dns.spfRecord && (
                    <tr>
                      <td className="py-2.5 px-5 text-emerald-700 dark:text-emerald-400">TXT (SPF)</td>
                      <td className="py-2.5 px-5 text-slate-800 dark:text-slate-200 break-all">{data.dns.spfRecord}</td>
                    </tr>
                  )}
                  {data.dns.dmarcRecord && (
                    <tr>
                      <td className="py-2.5 px-5 text-emerald-700 dark:text-emerald-400">DMARC</td>
                      <td className="py-2.5 px-5 text-slate-800 dark:text-slate-200 break-all">{data.dns.dmarcRecord}</td>
                    </tr>
                  )}
                  {data.dns.a.length === 0 && data.dns.ns.length === 0 && data.dns.mx.length === 0 && !data.dns.spfRecord && (
                    <tr>
                      <td colSpan={2} className="py-4 px-5 text-center text-slate-500 dark:text-slate-400 font-sans">
                        추가 DNS 레코드 정보가 조회되지 않았습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Security Headers Audit Matrix */}
          <section className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">HTTP 보안 헤더 진단</h2>
              </div>
              <button
                type="button"
                onClick={() => onOpenDetailWindow('headers')}
                className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                상세 보기
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#0D1117] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 px-5 font-medium">보안 항목</th>
                    <th className="py-2.5 px-4 font-medium w-32">상태</th>
                    <th className="py-2.5 px-5 font-medium">현재 설정값 / 보완 권장</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.headerAudit.map((h) => (
                    <tr key={h.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {h.name}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            h.status === 'pass'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : h.status === 'warn'
                              ? 'text-amber-600 dark:text-amber-400'
                              : h.status === 'fail'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {h.status === 'pass' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : h.status === 'warn' ? (
                            <ShieldAlert className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          <span>{h.label}</span>
                        </span>
                      </td>
                      <td className="py-3 px-5 font-mono text-slate-600 dark:text-slate-400 break-all max-w-md">
                        {h.value || (
                          <span className="font-sans text-slate-400 dark:text-slate-500">
                            미설정 — 권장: <code className="font-mono text-slate-600 dark:text-slate-300">{h.recommendation}</code>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Cookie Security Snapshot */}
          <section className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="flex items-center gap-2 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <Cookie className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Set-Cookie 보안 속성 검사 ({data.cookies.length}건)
              </h2>
            </div>
            {data.cookies.length === 0 ? (
              <div className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">
                초기 HTTP 응답에서 발급된 Set-Cookie 헤더가 없습니다.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0D1117] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-5 font-medium">쿠키명</th>
                      <th className="py-2.5 px-3 font-medium">Secure</th>
                      <th className="py-2.5 px-3 font-medium">HttpOnly</th>
                      <th className="py-2.5 px-3 font-medium">SameSite</th>
                      <th className="py-2.5 px-5 font-medium">주의 사항</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.cookies.map((c, idx) => (
                      <tr key={`${c.name}-${idx}`}>
                        <td className="py-2.5 px-5 font-mono text-slate-900 dark:text-slate-100">{c.name}</td>
                        <td className={`py-2.5 px-3 ${c.secure ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                          {c.secure ? '예' : '누락'}
                        </td>
                        <td className={`py-2.5 px-3 ${c.httpOnly ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                          {c.httpOnly ? '예' : '누락'}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">{c.sameSite}</td>
                        <td className="py-2.5 px-5 text-slate-600 dark:text-slate-400">
                          {c.issues.length > 0 ? c.issues.join(' · ') : '보안 속성 양호'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
