import React, { useState } from 'react';
import { Bookmark, Clock, Trash2, LayoutDashboard, ExternalLink } from 'lucide-react';
import type { BookmarkEntry, HistoryEntry } from '../types';

interface HistoryBookmarksViewProps {
  history: HistoryEntry[];
  bookmarks: BookmarkEntry[];
  onNavigate: (url: string) => void;
  onInspect: (url: string) => void;
  onRemoveBookmark: (id: string) => void;
  onClearHistory: () => void;
}

export const HistoryBookmarksView: React.FC<HistoryBookmarksViewProps> = ({
  history,
  bookmarks,
  onNavigate,
  onInspect,
  onRemoveBookmark,
  onClearHistory,
}) => {
  const [subTab, setSubTab] = useState<'history' | 'bookmarks'>('bookmarks');

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            방문 기록 및 북마크
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            모든 기록은 외부 서버에 전송되지 않고 이 브라우저의 로컬 저장소에만 보관됩니다.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setSubTab('bookmarks')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              subTab === 'bookmarks'
                ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>북마크 ({bookmarks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              subTab === 'history'
                ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>방문 기록 ({history.length})</span>
          </button>
        </div>
      </div>

      {subTab === 'bookmarks' ? (
        <div className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
          {bookmarks.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">
              저장된 북마크가 없습니다. 주소창 우측의 북마크 아이콘으로 사이트를 추가하세요.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {bookmarks.map((bm) => (
                <li key={bm.id} className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <button
                    type="button"
                    onClick={() => onNavigate(bm.url)}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{bm.title}</div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">{bm.url}</div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onInspect(bm.url)}
                      className="p-2 rounded-md text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      title="IP·도메인 대시보드 점검"
                    >
                      <LayoutDashboard className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveBookmark(bm.id)}
                      className="p-2 rounded-md text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      title="북마크 삭제"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {history.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>방문 기록 전체 삭제</span>
              </button>
            </div>
          )}
          <div className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
            {history.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">
                방문 기록이 없습니다.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <button
                      type="button"
                      onClick={() => onNavigate(h.url)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{h.title}</div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-mono truncate max-w-md">{h.url}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {new Date(h.visitedAt).toLocaleString('ko-KR')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                          광고 {h.adsBlocked} · 추적 {h.trackersBlocked} · 쿠키 {h.cookiesStripped} 차단
                        </span>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onNavigate(h.url)}
                        className="p-2 rounded-md text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        title="다시 열기"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onInspect(h.url)}
                        className="p-2 rounded-md text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        title="보안 점검"
                      >
                        <LayoutDashboard className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
