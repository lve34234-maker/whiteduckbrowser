import React from 'react';
import { ExternalLink, LayoutDashboard, Search, ShieldCheck, FileSearch } from 'lucide-react';
import type { SearchResponse } from '../types';

interface SearchResultsViewProps {
  data: SearchResponse | null;
  loading: boolean;
  error: string | null;
  query: string;
  onNavigate: (url: string) => void;
  onInspect: (url: string) => void;
  onSearch: (query: string) => void;
}

export const SearchResultsView: React.FC<SearchResultsViewProps> = ({
  data,
  loading,
  error,
  query,
  onNavigate,
  onInspect,
  onSearch,
}) => {
  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        <div className="h-4 w-56 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="space-y-2 py-4 border-b border-slate-200 dark:border-slate-800">
            <div className="h-3 w-48 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
            <div className="h-5 w-96 max-w-full rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
            <div className="h-3.5 w-full max-w-2xl rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-16 text-center space-y-4">
        <div className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400">
          <Search className="w-5 h-5" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          DuckDuckGo 검색 결과를 가져오지 못했습니다
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">{error}</p>
        <button
          type="button"
          onClick={() => onSearch(query)}
          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors cursor-pointer"
        >
          다시 검색
        </button>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-8">
      {/* Unboxed Metadata Line */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-800 dark:text-slate-200">
            DuckDuckGo 개인정보 보호 검색
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">결과 {data.results.length}건</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
            <ShieldCheck className="w-3.5 h-3.5" />
            광고 {data.adsFiltered}건 제거 · 추적 리다이렉트 {data.trackersRemoved}건 해제
          </span>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-400">
          "{data.query}"
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6">
        {/* Main Results Column */}
        <div className="lg:col-span-8 space-y-1">
          {data.results.length === 0 ? (
            <div className="py-12 text-center space-y-3 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#161B22]">
              <FileSearch className="w-6 h-6 text-slate-400 mx-auto" />
              <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                검색 결과가 없습니다
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                다른 키워드로 검색하거나, 상단 주소창에 도메인(예: github.com)을 직접 입력해 보세요.
              </p>
            </div>
          ) : (
            data.results.map((item) => (
              <article
                key={item.url}
                className="py-4 border-b border-slate-200/80 dark:border-slate-800/80 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {item.displayUrl}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onInspect(item.url)}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 transition-colors cursor-pointer whitespace-nowrap"
                      title="IP·도메인·보안 점검 대시보드 열기"
                    >
                      <LayoutDashboard className="w-3.5 h-3.5" />
                      <span>보안 분석</span>
                    </button>
                  </div>
                </div>
                <h2 className="text-base font-semibold leading-snug">
                  <button
                    type="button"
                    onClick={() => onNavigate(item.url)}
                    className="text-left text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {item.title}
                  </button>
                </h2>
                {item.snippet && (
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                    {item.snippet}
                  </p>
                )}
              </article>
            ))
          )}
        </div>

        {/* Side Instant Answer & Related Column */}
        <aside className="lg:col-span-4 space-y-6">
          {data.instantAnswer && (
            <div className="p-5 rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                DuckDuckGo 즉답 요약
                {data.instantAnswer.abstractSource ? ` · ${data.instantAnswer.abstractSource}` : ''}
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {data.instantAnswer.heading}
              </h3>
              {data.instantAnswer.image && (
                <div className="rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 max-h-40 flex items-center justify-center">
                  <img
                    src={data.instantAnswer.image}
                    alt={data.instantAnswer.heading}
                    referrerPolicy="no-referrer"
                    className="max-h-40 object-contain"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                </div>
              )}
              {(data.instantAnswer.answer || data.instantAnswer.abstract || data.instantAnswer.definition) && (
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {data.instantAnswer.answer || data.instantAnswer.abstract || data.instantAnswer.definition}
                </p>
              )}
              {data.instantAnswer.abstractUrl && (
                <button
                  type="button"
                  onClick={() => onNavigate(data.instantAnswer!.abstractUrl)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  <span>안전 브라우저로 원문 열기</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {data.relatedTopics.length > 0 && (
            <div className="p-5 rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                연관 주제
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.relatedTopics.slice(0, 6).map((topic) => (
                  <li key={topic.url} className="py-2 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => onNavigate(topic.url)}
                      className="text-left text-xs text-slate-600 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-400 leading-relaxed transition-colors cursor-pointer line-clamp-2"
                    >
                      {topic.text}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
