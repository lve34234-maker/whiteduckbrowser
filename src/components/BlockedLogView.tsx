import React, { useMemo, useState } from 'react';
import { Trash2, ShieldCheck, Search } from 'lucide-react';
import type { BlockedLogEntry } from '../types';

interface BlockedLogViewProps {
  logs: BlockedLogEntry[];
  onClearLogs: () => void;
}

export const BlockedLogView: React.FC<BlockedLogViewProps> = ({ logs, onClearLogs }) => {
  const [filter, setFilter] = useState<'all' | 'ad' | 'tracker' | 'cookie' | 'pixel'>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    return logs.filter((entry) => {
      if (filter !== 'all' && entry.category !== filter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          entry.domain.toLowerCase().includes(q) ||
          entry.siteHostname.toLowerCase().includes(q) ||
          entry.reason.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [logs, filter, query]);

  const categoryLabel = (cat: BlockedLogEntry['category']) => {
    if (cat === 'ad') return '광고';
    if (cat === 'tracker') return '추적기';
    if (cat === 'cookie') return '쿠키';
    return '추적 픽셀';
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            차단 로그
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            방문한 사이트에서 자동으로 차단된 광고 네트워크, 추적기, 픽셀, 쿠키 내역입니다.
          </p>
        </div>
        {logs.length > 0 && (
          <button
            type="button"
            onClick={onClearLogs}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>로그 비우기</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 w-fit">
          {[
            { id: 'all' as const, label: '전체' },
            { id: 'ad' as const, label: '광고' },
            { id: 'tracker' as const, label: '추적기' },
            { id: 'pixel' as const, label: '픽셀' },
            { id: 'cookie' as const, label: '쿠키' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                filter === tab.id
                  ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="도메인·사유 필터"
            className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-lg bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <ShieldCheck className="w-7 h-7 text-slate-400 mx-auto" />
            <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
              표시할 차단 내역이 없습니다
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              화이트햇 브라우저로 웹사이트를 방문하면 차단된 광고와 추적기가 실시간으로 기록됩니다.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#0D1117] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-medium">시각</th>
                  <th className="py-2.5 px-4 font-medium">분류</th>
                  <th className="py-2.5 px-4 font-medium">차단 도메인</th>
                  <th className="py-2.5 px-4 font-medium">발생 사이트</th>
                  <th className="py-2.5 px-4 font-medium">사유</th>
                  <th className="py-2.5 px-4 font-medium text-right">횟수</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleTimeString('ko-KR')}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap font-medium text-slate-700 dark:text-slate-300">
                      {categoryLabel(entry.category)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100">
                      {entry.domain}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400">
                      {entry.siteHostname}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{entry.reason}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-900 dark:text-white">
                      {entry.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
