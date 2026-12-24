import React, { useState } from 'react';
import { Search, Play, ExternalLink, ShieldCheck } from 'lucide-react';
import type { YouTubeViewData } from '../types';

interface YouTubePrivacyViewProps {
  data: YouTubeViewData;
  onNavigate: (url: string) => void;
}

export const YouTubePrivacyView: React.FC<YouTubePrivacyViewProps> = ({ data, onNavigate }) => {
  const [searchInput, setSearchInput] = useState(data.query === '인기 뉴스 음악' ? '' : data.query);
  const [useStandardEmbed, setUseStandardEmbed] = useState(false);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    onNavigate(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`);
  };

  const embedHost = useStandardEmbed ? 'www.youtube.com' : 'www.youtube-nocookie.com';
  const embedSrc = data.activeVideoId
    ? `https://${embedHost}/embed/${encodeURIComponent(data.activeVideoId)}?rel=0&feature=oembed`
    : '';

  return (
    <div className="min-h-full bg-slate-50 dark:bg-[#0D1117] text-slate-900 dark:text-slate-100">
      <div className="max-w-6xl mx-auto px-5 py-6 space-y-6">
        {/* Privacy YouTube Header + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>YouTube 개인정보 보호 모드</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              추적 쿠키를 줄인 공식 <code className="font-mono">{embedHost}</code> 플레이어로 재생합니다.
            </p>
          </div>

          <form onSubmit={handleSearch} className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-[#161B22] border border-slate-300 dark:border-slate-700 focus-within:border-emerald-600 flex-1 sm:w-72">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="YouTube 영상 검색..."
                className="flex-1 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none min-w-0"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              검색
            </button>
          </form>
        </div>

        {/* Active Watch Player */}
        {data.mode === 'watch' && data.activeVideoId && (
          <div className="space-y-3">
            <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-slate-200 dark:border-slate-800">
              <iframe
                key={`${data.activeVideoId}-${embedHost}`}
                title={data.activeTitle || 'YouTube Video'}
                src={embedSrc}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="absolute inset-0 w-full h-full border-0"
              />
            </div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <h1 className="text-lg font-semibold text-slate-900 dark:text-white leading-snug">
                  {data.activeTitle || 'YouTube 동영상'}
                </h1>
                {data.activeChannel && (
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {data.activeChannel}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0 text-xs">
                <button
                  type="button"
                  onClick={() => setUseStandardEmbed((v) => !v)}
                  className="text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 underline cursor-pointer whitespace-nowrap"
                >
                  {useStandardEmbed ? '쿠키 방지 모드로 전환' : '재생 오류 시 호환 플레이어 전환'}
                </button>
                <a
                  href={`https://www.youtube.com/watch?v=${encodeURIComponent(data.activeVideoId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 whitespace-nowrap"
                >
                  <span>원본 열기</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        )}

        {/* Feed / Related Videos Grid */}
        {data.videos.length > 0 ? (
          <div className="space-y-3">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {data.mode === 'watch' ? '추천 및 관련 검색 영상' : `"${data.query}" 검색 결과 (${data.videos.length}개)`}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {data.videos.map((v) => (
                <button
                  key={v.videoId}
                  type="button"
                  onClick={() => onNavigate(`https://www.youtube.com/watch?v=${encodeURIComponent(v.videoId)}`)}
                  className="group text-left rounded-xl overflow-hidden bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-colors flex flex-col cursor-pointer"
                >
                  <div className="relative aspect-video w-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <img
                      src={v.thumbnail}
                      alt={v.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                      <div className="w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
                      </div>
                    </div>
                    {v.duration && (
                      <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-white font-mono text-[11px] tabular-nums">
                        {v.duration}
                      </span>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1.5 flex-1 flex flex-col justify-between">
                    <h2 className="text-sm font-medium text-slate-900 dark:text-white line-clamp-2 leading-snug">
                      {v.title}
                    </h2>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                      <span className="truncate max-w-[160px]">{v.channel || 'YouTube'}</span>
                      {v.views && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{v.views}</span>
                        </>
                      )}
                      {v.published && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{v.published}</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="py-16 text-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              표시할 동영상을 찾지 못했습니다. 위 검색창에 키워드를 입력해 영상을 검색해 보세요.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
