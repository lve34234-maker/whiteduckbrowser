import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Maximize2,
  Minimize2,
  RefreshCw,
  Copy,
  Check,
  ShieldAlert,
  ShieldCheck,
  FileCode2,
  FolderTree,
  Server,
  Lock,
  Info,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Ban,
} from 'lucide-react';
import type {
  AiAnalysisReport,
  BrowseResponse,
  InspectResponse,
  PublicResourceItem,
} from '../types';

export type DetailWindowTab = 'ai' | 'resources' | 'headers' | 'blocked';

interface SiteDetailWindowProps {
  open: boolean;
  activeTab: DetailWindowTab;
  onTabChange: (tab: DetailWindowTab) => void;
  onClose: () => void;
  browseData: BrowseResponse | null;
  inspectData: InspectResponse | null;
  inspectLoading: boolean;
  inspectError: string | null;
  aiReport: AiAnalysisReport | null;
  aiLoading: boolean;
  aiError: string | null;
  onRunAiAnalysis: () => void;
  onRefreshInspect: () => void;
}

export const SiteDetailWindow: React.FC<SiteDetailWindowProps> = ({
  open,
  activeTab,
  onTabChange,
  onClose,
  browseData,
  inspectData,
  inspectLoading,
  inspectError,
  aiReport,
  aiLoading,
  aiError,
  onRunAiAnalysis,
  onRefreshInspect,
}) => {
  const [maximized, setMaximized] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedResourceUrl, setSelectedResourceUrl] = useState<string>('__html__');
  const [resourceCode, setResourceCode] = useState<string>('');
  const [resourceMeta, setResourceMeta] = useState<{ contentType: string; sizeBytes: number; truncated: boolean } | null>(null);
  const [resourceLoading, setResourceLoading] = useState(false);
  const [resourceError, setResourceError] = useState<string | null>(null);
  const [resourceFilter, setResourceFilter] = useState<'all' | 'script' | 'style' | 'image' | 'link'>('all');

  // Reset selected resource when site changes
  useEffect(() => {
    setSelectedResourceUrl('__html__');
    setResourceCode('');
    setResourceMeta(null);
    setResourceError(null);
  }, [browseData?.finalUrl, inspectData?.finalUrl]);

  const handleCopy = (id: string, text: string) => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    }).catch(() => {
      // ignore clipboard errors
    });
  };

  const handleSelectResource = async (item: PublicResourceItem | '__html__') => {
    if (item === '__html__') {
      setSelectedResourceUrl('__html__');
      setResourceError(null);
      setResourceMeta(null);
      return;
    }
    setSelectedResourceUrl(item.url);
    setResourceLoading(true);
    setResourceError(null);
    setResourceCode('');
    setResourceMeta(null);
    try {
      const res = await fetch(`/api/resource?url=${encodeURIComponent(item.url)}`);
      const json = await res.json() as {
        content?: string;
        contentType?: string;
        sizeBytes?: number;
        truncated?: boolean;
        error?: string;
      };
      if (!res.ok || json.error) {
        setResourceError(json.error || '리소스 코드를 불러올 수 없습니다.');
      } else {
        setResourceCode(json.content || '');
        setResourceMeta({
          contentType: json.contentType || 'text/plain',
          sizeBytes: json.sizeBytes || 0,
          truncated: Boolean(json.truncated),
        });
      }
    } catch (err) {
      setResourceError(err instanceof Error ? err.message : '요청 실패');
    } finally {
      setResourceLoading(false);
    }
  };

  const groupedResources = useMemo(() => {
    const all = browseData?.publicResources || [];
    const filtered = resourceFilter === 'all'
      ? all
      : all.filter((r) => r.type === resourceFilter || (resourceFilter === 'link' && r.type === 'iframe'));
    return {
      total: all.length,
      counts: {
        script: all.filter((r) => r.type === 'script').length,
        style: all.filter((r) => r.type === 'style').length,
        image: all.filter((r) => r.type === 'image').length,
        link: all.filter((r) => r.type === 'link' || r.type === 'iframe').length,
      },
      items: filtered,
    };
  }, [browseData?.publicResources, resourceFilter]);

  const buildMarkdownReport = (): string => {
    if (!aiReport || !inspectData) return '';
    const lines: string[] = [
      `# ${inspectData.hostname} 보안 취약점 및 보완 진단 리포트`,
      `- 점검 URL: ${inspectData.finalUrl}`,
      `- 대표 서버 IP: ${inspectData.ipInfo?.ip || inspectData.dns.a[0] || '미확인'}`,
      `- 보안 설정 등급: ${inspectData.grade} (${inspectData.score}/100)`,
      `- 전반적 위험도: ${aiReport.overallRisk}`,
      '',
      '## 요약',
      aiReport.executiveSummary,
      '',
      '## 잘 적용된 보안 요소',
      ...aiReport.strengths.map((s) => `- ${s}`),
      '',
      '## 발견된 취약점 및 보완 방법',
      ...aiReport.vulnerabilities.flatMap((v) => [
        `### [${v.severity}] ${v.id}. ${v.title} (${v.category})`,
        `- 근거: ${v.evidence}`,
        `- 영향: ${v.impact}`,
        `- 보완 방법: ${v.remediation}`,
        ...(v.codeExample ? ['```', v.codeExample, '```'] : []),
        '',
      ]),
      '## 개인정보 및 추적 평가',
      aiReport.privacyAssessment,
      '',
      '## IP·도메인·인프라 코멘트',
      aiReport.domainIpCommentary,
    ];
    return lines.join('\n');
  };

  if (!open) return null;

  const targetHost = inspectData?.hostname || browseData?.hostname || '선택된 사이트 없음';
  const serverIp = inspectData?.ipInfo?.ip || inspectData?.dns.a[0] || inspectData?.dns.aaaa[0] || '조회 중/미확인';
  const displayedCode = selectedResourceUrl === '__html__'
    ? browseData?.publicHtml || ''
    : resourceCode;
  const codeLines = displayedCode ? displayedCode.split('\n').slice(0, 600) : [];
  const blockedItems = browseData?.shieldStats.blockedItems || inspectData?.blockedPreview.blockedItems || [];

  const severityBadgeColor = (sev: string) => {
    if (sev === '높음' || sev === '심각') return 'text-red-600 dark:text-red-400';
    if (sev === '중간' || sev === '보통') return 'text-amber-600 dark:text-amber-400';
    if (sev === '낮음') return 'text-sky-600 dark:text-sky-400';
    return 'text-slate-500 dark:text-slate-400';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-2 sm:p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="사이트 상세 보안 분석 창"
        className={`flex flex-col bg-white dark:bg-[#0D1117] border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden transition-all ${
          maximized
            ? 'w-full h-full rounded-none'
            : 'w-full max-w-6xl h-[88vh] rounded-xl'
        }`}
      >
        {/* Window Title Bar */}
        <div className="flex items-center justify-between gap-4 px-4 py-2.5 bg-slate-100 dark:bg-[#161B22] border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                사이트 상세 보안 진단 창
              </span>
              <span aria-hidden="true" className="text-slate-400 hidden sm:inline">·</span>
              <span className="font-mono text-xs text-slate-600 dark:text-slate-300 truncate hidden sm:inline">
                {targetHost}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onRefreshInspect}
              title="정보 다시 조회"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${inspectLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setMaximized((prev) => !prev)}
              title={maximized ? '창 크기로 복원' : '최대화'}
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              {maximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="창 닫기"
              className="p-1.5 rounded-md text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Always-Visible Server IP & Infrastructure Context Strip */}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-2.5 bg-slate-50 dark:bg-[#11161D] border-b border-slate-200 dark:border-slate-800 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-500 dark:text-slate-400">서버 IP:</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                {serverIp}
              </span>
            </span>
            {inspectData?.ipInfo?.isp && (
              <span className="truncate max-w-xs">
                {inspectData.ipInfo.country} · {inspectData.ipInfo.asn} ({inspectData.ipInfo.isp})
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-mono">
                {inspectData?.tls.enabled ? inspectData.tls.protocol || 'HTTPS' : inspectData ? 'HTTP' : '미확인'}
              </span>
            </span>
          </div>

          {inspectData && (
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span className="text-slate-500 dark:text-slate-400">
                등급 <strong className="text-slate-900 dark:text-white">{inspectData.grade}</strong> ({inspectData.score}점)
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span className="text-emerald-700 dark:text-emerald-400">
                차단 {blockedItems.reduce((sum, i) => sum + i.count, 0)}건
              </span>
            </div>
          )}
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex items-center gap-1 px-4 pt-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1117] overflow-x-auto shrink-0">
          {[
            { id: 'ai' as const, label: 'AI 취약점·보완 가이드' },
            { id: 'resources' as const, label: `공개 파일 구조·코드 (${groupedResources.total})` },
            { id: 'headers' as const, label: '보안 헤더·쿠키 상세' },
            { id: 'blocked' as const, label: `차단된 광고·트래커 (${blockedItems.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`px-3.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-slate-50/50 dark:bg-[#0D1117]">
          {!inspectData && !browseData && !inspectLoading && (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              먼저 브라우저에서 웹사이트를 방문하거나 대시보드에서 도메인을 점검해 주세요.
            </div>
          )}

          {inspectError && !inspectData && (
            <div className="p-4 rounded-lg border border-red-500/30 bg-red-500/5 text-xs text-red-600 dark:text-red-400">
              {inspectError}
            </div>
          )}

          {/* TAB 1: AI Vulnerability & Remediation Report (Korean) */}
          {activeTab === 'ai' && (inspectData || inspectLoading) && (
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    AI 한국어 취약점 및 보완 가이드
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    실제 수집된 수동 보안 점검 데이터(헤더·쿠키·TLS·DNS·광고·추적기)만을 근거로 방어적 보완책을 제시합니다.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {aiReport && (
                    <button
                      type="button"
                      onClick={() => handleCopy('md-report', buildMarkdownReport())}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#161B22] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {copiedId === 'md-report' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 'md-report' ? '복사됨' : '리포트 복사'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onRunAiAnalysis}
                    disabled={aiLoading || inspectLoading || !inspectData}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
                    <span>{aiReport ? '다시 분석' : 'AI 분석 시작'}</span>
                  </button>
                </div>
              </div>

              {aiLoading && (
                <div className="p-8 rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <RefreshCw className="w-4 h-4 animate-spin text-emerald-600 dark:text-emerald-400" />
                    <span>Gemini AI가 보안 헤더, 쿠키, TLS, DNS 및 추적기 현황을 한글로 분석하고 있습니다...</span>
                  </div>
                  <div className="space-y-2.5">
                    <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                    <div className="h-4 w-full rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                    <div className="h-24 w-full rounded bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
                  </div>
                </div>
              )}

              {aiError && !aiLoading && (
                <div className="p-5 rounded-lg border border-red-500/30 bg-red-500/5 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-red-600 dark:text-red-400">
                    <AlertTriangle className="w-4 h-4" />
                    <span>AI 분석 요청 중 오류가 발생했습니다</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{aiError}</p>
                </div>
              )}

              {!aiLoading && !aiError && !aiReport && inspectData && (
                <div className="py-12 px-6 text-center rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 space-y-3">
                  <ShieldAlert className="w-7 h-7 text-slate-400 mx-auto" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    우측 상단 <strong>AI 분석 시작</strong> 버튼을 누르면 해당 사이트의 취약점 위치와 보완 방법을 한글로 정리해 드립니다.
                  </p>
                </div>
              )}

              {!aiLoading && aiReport && (
                <div className="space-y-6">
                  {/* Executive Summary */}
                  <div className="p-5 rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-500 dark:text-slate-400">종합 보안 진단 요약</span>
                      <span className={`font-semibold ${severityBadgeColor(aiReport.overallRisk)}`}>
                        전반적 위험도: {aiReport.overallRisk}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                      {aiReport.executiveSummary}
                    </p>
                    {aiReport.strengths.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                        <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-1.5">
                          잘 적용된 보안 항목
                        </div>
                        <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                          {aiReport.strengths.map((s, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                              <span>{s}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Vulnerabilities & Remediations */}
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      취약점 및 개선 필요 항목 ({aiReport.vulnerabilities.length}건)
                    </h3>
                    {aiReport.vulnerabilities.map((v) => (
                      <article
                        key={v.id}
                        className="p-5 rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-mono text-slate-400">{v.id}</span>
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{v.title}</h4>
                          </div>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-slate-500 dark:text-slate-400">{v.category}</span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                            <span className={`font-semibold ${severityBadgeColor(v.severity)}`}>
                              위험도 {v.severity}
                            </span>
                          </div>
                        </div>

                        <dl className="grid grid-cols-1 gap-2.5 text-xs">
                          <div>
                            <dt className="font-medium text-slate-500 dark:text-slate-400 mb-0.5">탐지 근거</dt>
                            <dd className="text-slate-800 dark:text-slate-200 leading-relaxed">{v.evidence}</dd>
                          </div>
                          <div>
                            <dt className="font-medium text-slate-500 dark:text-slate-400 mb-0.5">예상 보안 위험</dt>
                            <dd className="text-slate-700 dark:text-slate-300 leading-relaxed">{v.impact}</dd>
                          </div>
                          <div>
                            <dt className="font-medium text-emerald-700 dark:text-emerald-400 mb-0.5">권장 보완 방법</dt>
                            <dd className="text-slate-800 dark:text-slate-100 leading-relaxed">{v.remediation}</dd>
                          </div>
                        </dl>

                        {v.codeExample && (
                          <div className="relative rounded-md bg-slate-900 text-slate-100 border border-slate-800 overflow-hidden">
                            <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-800 text-[11px] text-slate-400">
                              <span>보완 설정 예시</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(v.id, v.codeExample)}
                                className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                              >
                                {copiedId === v.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedId === v.id ? '복사됨' : '복사'}</span>
                              </button>
                            </div>
                            <pre className="p-3 text-xs font-mono overflow-x-auto leading-relaxed">
                              {v.codeExample}
                            </pre>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>

                  {/* Privacy & Domain Commentary */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-5 rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 space-y-2">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                        광고·쿠키·추적기 개인정보 평가
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {aiReport.privacyAssessment}
                      </p>
                    </div>
                    <div className="p-5 rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 space-y-2">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                        IP·도메인·DNS·TLS 코멘트
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {aiReport.domainIpCommentary}
                      </p>
                    </div>
                  </div>

                  {/* Priority Checklist */}
                  {aiReport.priorityChecklist.length > 0 && (
                    <div className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
                      <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white">
                        우선순위별 보완 체크리스트
                      </div>
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {aiReport.priorityChecklist.map((c, idx) => (
                          <li key={idx} className="grid grid-cols-12 gap-3 px-5 py-3">
                            <span
                              className={`col-span-2 sm:col-span-1 font-semibold ${
                                c.priority === '우선'
                                  ? 'text-red-600 dark:text-red-400'
                                  : c.priority === '권장'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {c.priority}
                            </span>
                            <div className="col-span-10 sm:col-span-11 space-y-0.5">
                              <div className="font-medium text-slate-900 dark:text-white">{c.task}</div>
                              <div className="text-slate-500 dark:text-slate-400">{c.reason}</div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Public Client Resource Tree & Code Viewer (DevTools-Safe) */}
          {activeTab === 'resources' && (
            <div className="space-y-4 h-full flex flex-col">
              {/* Honest Security Boundary Notice */}
              <div className="p-4 rounded-lg bg-sky-500/5 border border-sky-500/25 flex items-start gap-3 shrink-0">
                <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    공개 프론트엔드 리소스 및 서버 정보 열람 범위 안내
                  </div>
                  <p>
                    이 창은 일반 웹 브라우저가 정상적으로 수신하는 <strong>공개 HTML, 연결된 JS/CSS/이미지 리소스 구조, 그리고 서버 IP·DNS 정보</strong>만 표시합니다.
                    비공개 서버 내부 파일 목록, 백엔드 소스 코드, 관리자 인증/접근 조건(계정·비밀번호·권한 우회 등)은 보안 및 접근 권한 정책상 조회하거나 추출할 수 없습니다.
                  </p>
                </div>
              </div>

              {!browseData ? (
                <div className="py-14 text-center rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  브라우저 탭에서 해당 웹페이지를 열면 공개 HTML 코드와 참조된 프론트엔드 파일 트리가 여기에 표시됩니다.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-[420px]">
                  {/* Left Resource Tree */}
                  <div className="lg:col-span-4 flex flex-col rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                        <FolderTree className="w-3.5 h-3.5 text-slate-400" />
                        <span>공개 리소스 트리</span>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {groupedResources.total}개
                      </span>
                    </div>

                    <div className="flex items-center gap-1 p-2 border-b border-slate-100 dark:border-slate-800 overflow-x-auto">
                      {[
                        { id: 'all' as const, label: '전체' },
                        { id: 'script' as const, label: `JS ${groupedResources.counts.script}` },
                        { id: 'style' as const, label: `CSS ${groupedResources.counts.style}` },
                        { id: 'image' as const, label: `IMG ${groupedResources.counts.image}` },
                        { id: 'link' as const, label: `링크 ${groupedResources.counts.link}` },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setResourceFilter(f.id)}
                          className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                            resourceFilter === f.id
                              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                              : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
                      {/* Primary HTML source entry */}
                      <button
                        type="button"
                        onClick={() => handleSelectResource('__html__')}
                        className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          selectedResourceUrl === '__html__'
                            ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-mono font-medium truncate">
                            index.html (수신 원본)
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {browseData.hostname} · document
                          </div>
                        </div>
                      </button>

                      {groupedResources.items
                        .filter((r) => r.type !== 'document')
                        .map((item, idx) => (
                          <button
                            key={`${item.type}-${item.url}-${idx}`}
                            type="button"
                            onClick={() => handleSelectResource(item)}
                            className={`w-full text-left px-3.5 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              selectedResourceUrl === item.url
                                ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-mono truncate">{item.path}</div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {item.type.toUpperCase()} · {item.domain}
                                {item.sameOrigin ? ' (동일 출처)' : ' (외부)'}
                              </div>
                            </div>
                            {item.blockedByShield && (
                              <Ban className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            )}
                          </button>
                        ))}
                    </div>
                  </div>

                  {/* Right Code Preview Panel */}
                  <div className="lg:col-span-8 flex flex-col rounded-lg bg-[#0B0F14] border border-slate-800 text-slate-200 overflow-hidden">
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#121820] border-b border-slate-800">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileCode2 className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="text-xs font-mono text-slate-200 truncate">
                          {selectedResourceUrl === '__html__' ? `${browseData.finalUrl} (HTML)` : selectedResourceUrl}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {resourceMeta && (
                          <span className="text-[11px] font-mono text-slate-400 tabular-nums hidden sm:inline">
                            {Math.round(resourceMeta.sizeBytes / 1024)} KB{resourceMeta.truncated ? ' (일부 표시)' : ''}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopy('code-viewer', displayedCode)}
                          className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white cursor-pointer"
                        >
                          {copiedId === 'code-viewer' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedId === 'code-viewer' ? '복사됨' : '복사'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 overflow-auto p-3 font-mono text-xs leading-5">
                      {resourceLoading ? (
                        <div className="py-12 text-center text-slate-400 flex items-center justify-center gap-2">
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>공개 리소스 코드를 불러오는 중...</span>
                        </div>
                      ) : resourceError ? (
                        <div className="p-4 text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-md">
                          {resourceError}
                        </div>
                      ) : codeLines.length === 0 ? (
                        <div className="py-12 text-center text-slate-500">표시할 텍스트 코드가 없습니다.</div>
                      ) : (
                        <table className="w-full border-collapse">
                          <tbody>
                            {codeLines.map((line, i) => (
                              <tr key={i} className="hover:bg-slate-800/40">
                                <td className="select-none pr-4 text-right text-slate-600 align-top tabular-nums w-10">
                                  {i + 1}
                                </td>
                                <td className="whitespace-pre text-slate-200">{line}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                      {displayedCode.split('\n').length > 600 && (
                        <div className="mt-3 pt-3 border-t border-slate-800 text-center text-slate-500 text-[11px]">
                          성능을 위해 상위 600줄만 표시했습니다. (전체 코드는 복사 버튼으로 확인할 수 있습니다.)
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Defensive Admin Access Hardening Guide */}
              <div className="p-4 rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 shrink-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                  방어적 관점: 안전한 관리자 접근 조건 설계 원칙
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  실제 서비스 운영 시 관리자 권한 검증은 절대 클라이언트(브라우저 JS·숨겨진 URL)에 의존하면 안 되며,
                  <strong> 서버 측 세션/토큰 기반 RBAC 검증 · 다중 인증(MFA) · 허용 IP/VPN 제한 · 로그인 시도 횟수 제한(Rate Limit) · 감사 로그 기록</strong>으로 보호해야 합니다.
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: Security Headers & Cookies Detail */}
          {activeTab === 'headers' && inspectData && (
            <div className="space-y-6 max-w-5xl mx-auto">
              <div className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white">
                  보안 헤더 상세 진단
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {inspectData.headerAudit.map((h) => (
                    <div key={h.key} className="p-4 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">{h.name}</span>
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            h.status === 'pass'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : h.status === 'warn'
                              ? 'text-amber-600 dark:text-amber-400'
                              : h.status === 'fail'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {h.status === 'pass' ? <CheckCircle2 className="w-3.5 h-3.5" /> : h.status === 'warn' ? <ShieldAlert className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                          <span>{h.label}</span>
                        </span>
                      </div>
                      <p className="text-slate-500 dark:text-slate-400">{h.description}</p>
                      <div className="font-mono text-[11px] bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 rounded px-3 py-2 text-slate-700 dark:text-slate-300 break-all">
                        현재값: {h.value || '(없음)'}
                      </div>
                      {h.status !== 'pass' && (
                        <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 break-all">
                          권장: {h.recommendation}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Raw Response Headers */}
              <div className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white">
                  수신된 원본 HTTP 응답 헤더
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {Object.entries(inspectData.rawHeaders).map(([k, v]) => (
                        <tr key={k}>
                          <td className="py-2 px-5 text-slate-500 dark:text-slate-400 whitespace-nowrap align-top">{k}</td>
                          <td className="py-2 px-5 text-slate-800 dark:text-slate-200 break-all">{v}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Blocked Ads & Trackers */}
          {activeTab === 'blocked' && (
            <div className="max-w-4xl mx-auto rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white">
                현재 사이트에서 탐지·차단된 광고, 추적기, 픽셀, 쿠키
              </div>
              {blockedItems.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  탐지된 광고나 추적기, 쿠키 항목이 없습니다.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0D1117] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-5 font-medium">분류</th>
                      <th className="py-2.5 px-4 font-medium">도메인</th>
                      <th className="py-2.5 px-4 font-medium">사유</th>
                      <th className="py-2.5 px-5 font-medium text-right">횟수</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {blockedItems.map((item, idx) => (
                      <tr key={`${item.category}-${item.domain}-${idx}`}>
                        <td className="py-2.5 px-5 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {item.category === 'ad' ? '광고' : item.category === 'cookie' ? '쿠키' : item.category === 'pixel' ? '추적 픽셀' : '추적기'}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100">{item.domain}</td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{item.reason}</td>
                        <td className="py-2.5 px-5 font-mono tabular-nums text-right text-slate-900 dark:text-white">
                          {item.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
