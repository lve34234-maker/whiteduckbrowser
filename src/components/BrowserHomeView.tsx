import React, { useState } from 'react';
import { Search, ShieldCheck, Globe, ArrowRight, LayoutDashboard, Lock } from 'lucide-react';
import type { ShieldPreferences } from '../types';

interface BrowserHomeViewProps {
  onSearch: (query: string) => void;
  onNavigate: (url: string) => void;
  onInspect: (url: string) => void;
  sessionTotals: {
    adsBlocked: number;
    trackersBlocked: number;
    cookiesStripped: number;
    pagesScanned: number;
  };
  preferences: ShieldPreferences;
  onTogglePreference: (key: 'adBlockEnabled' | 'cookieBlockEnabled' | 'strictNoScript' | 'safeReaderDefault') => void;
}

const QUICK_SITES = [
  { name: 'GitHub', domain: 'github.com', url: 'https://github.com', desc: '오픈소스 코드 저장소' },
  { name: 'MDN Web Docs', domain: 'developer.mozilla.org', url: 'https://developer.mozilla.org', desc: '웹 표준·보안 문서' },
  { name: 'Wikipedia', domain: 'ko.wikipedia.org', url: 'https://ko.wikipedia.org', desc: '자유 백과사전' },
  { name: 'Cloudflare', domain: 'www.cloudflare.com', url: 'https://www.cloudflare.com', desc: 'DNS·CDN·보안 인프라' },
  { name: 'OWASP', domain: 'owasp.org', url: 'https://owasp.org', desc: '웹 보안 표준 재단' },
  { name: 'Example.com', domain: 'example.com', url: 'https://example.com', desc: '테스트용 기본 도메인' },
];

export const BrowserHomeView: React.FC<BrowserHomeViewProps> = ({
  onSearch,
  onNavigate,
  onInspect,
  sessionTotals,
  preferences,
  onTogglePreference,
}) => {
  const [input, setInput] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    if (/^https?:\/\//i.test(trimmed) || (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed) && !trimmed.includes(' '))) {
      onNavigate(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    } else {
      onSearch(trimmed);
    }
  };

  return (
    <div className="min-h-full flex flex-col justify-center items-center px-6 py-12 lg:py-16 bg-slate-50 dark:bg-[#0D1117] text-slate-900 dark:text-slate-100">
      <div className="w-full max-w-3xl space-y-10">
        {/* Clean typographic header */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] mb-1">
            <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            화이트햇 보안 브라우저
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
            DuckDuckGo 기반의 추적 없는 검색, 자동 광고·쿠키 차단, 실시간 IP·도메인 대시보드 및 AI 한글 보안 진단을 한 화면에서 이용하세요.
          </p>
        </div>

        {/* Main Omnibox Search */}
        <form onSubmit={handleSubmit} className="w-full">
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-white dark:bg-[#161B22] border border-slate-300 dark:border-slate-700 focus-within:border-emerald-600 dark:focus-within:border-emerald-500 transition-colors">
            <Search className="w-5 h-5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="DuckDuckGo로 검색하거나 분석할 도메인/URL을 입력하세요 (예: github.com)"
              className="flex-1 bg-transparent text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none min-w-0"
              autoFocus
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
            >
              <span>검색·이동</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => onTogglePreference('adBlockEnabled')}
              className={`flex items-center gap-1.5 cursor-pointer transition-colors ${
                preferences.adBlockEnabled
                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                  : 'text-slate-400 line-through'
              }`}
            >
              <span>광고 차단 {preferences.adBlockEnabled ? '활성' : '해제'}</span>
            </button>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
            <button
              type="button"
              onClick={() => onTogglePreference('cookieBlockEnabled')}
              className={`flex items-center gap-1.5 cursor-pointer transition-colors ${
                preferences.cookieBlockEnabled
                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                  : 'text-slate-400 line-through'
              }`}
            >
              <span>쿠키·추적기 방지 {preferences.cookieBlockEnabled ? '활성' : '해제'}</span>
            </button>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
            <span className="inline-flex items-center gap-1">
              <Lock className="w-3 h-3" />
              DNT 및 Sec-GPC 신호 자동 전송
            </span>
          </div>
        </form>

        {/* Session Protection Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-y border-slate-200 dark:border-slate-800 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 py-5">
          <div className="px-4 py-2 sm:py-0 text-center">
            <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {sessionTotals.adsBlocked.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">차단한 광고</div>
          </div>
          <div className="px-4 py-2 sm:py-0 text-center">
            <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {sessionTotals.trackersBlocked.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">차단한 추적기·픽셀</div>
          </div>
          <div className="px-4 py-2 sm:py-0 text-center">
            <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {sessionTotals.cookiesStripped.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">제거한 쿠키 헤더</div>
          </div>
          <div className="px-4 py-2 sm:py-0 text-center">
            <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {sessionTotals.pagesScanned.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">점검한 페이지</div>
          </div>
        </div>

        {/* Quick Safe Targets Grid */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">빠른 접속 및 보안 점검 대상</span>
            <span>클릭하여 안전 브라우징 · 아이콘으로 IP·도메인 대시보드 열기</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {QUICK_SITES.map((site) => (
              <div
                key={site.domain}
                className="group flex items-center justify-between gap-3 p-3.5 rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onNavigate(site.url)}
                  className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-md bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    <Globe className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {site.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {site.desc}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onInspect(site.url)}
                  title="IP·도메인 대시보드에서 점검"
                  className="p-2 rounded-md text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                >
                  <LayoutDashboard className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
