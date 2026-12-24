import React from 'react';
import { ShieldCheck, ShieldOff, X } from 'lucide-react';
import type { BrowseResponse, ShieldPreferences } from '../types';

interface ShieldPopoverProps {
  open: boolean;
  onClose: () => void;
  preferences: ShieldPreferences;
  onTogglePreference: (key: 'adBlockEnabled' | 'cookieBlockEnabled' | 'strictNoScript' | 'safeReaderDefault') => void;
  onSetSafeSearch: (value: ShieldPreferences['safeSearch']) => void;
  browseData: BrowseResponse | null;
  onOpenDetailWindow: (tab: 'ai' | 'resources' | 'headers' | 'blocked') => void;
}

export const ShieldPopover: React.FC<ShieldPopoverProps> = ({
  open,
  onClose,
  preferences,
  onTogglePreference,
  onSetSafeSearch,
  browseData,
  onOpenDetailWindow,
}) => {
  if (!open) return null;

  const stats = browseData?.shieldStats;
  const totalBlocked = (stats?.adsBlocked ?? 0) + (stats?.trackersBlocked ?? 0) + (stats?.cookiesStripped ?? 0);

  return (
    <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-xl bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-700 shadow-xl z-50 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2">
          {preferences.adBlockEnabled || preferences.cookieBlockEnabled ? (
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <ShieldOff className="w-4 h-4 text-slate-400" />
          )}
          <span className="text-sm font-semibold text-slate-900 dark:text-white">
            화이트햇 방패 설정
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          aria-label="닫기"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Current Page Counts */}
      <div className="px-4 py-3.5 bg-slate-50 dark:bg-[#0D1117] border-b border-slate-200 dark:border-slate-800">
        <div className="text-xs text-slate-500 dark:text-slate-400 mb-2 truncate">
          {browseData ? browseData.hostname : '현재 열린 웹페이지 없음'}
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {stats?.adsBlocked ?? 0}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">광고 차단</div>
          </div>
          <div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {stats?.trackersBlocked ?? 0}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">추적기 차단</div>
          </div>
          <div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {stats?.cookiesStripped ?? 0}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">쿠키 제거</div>
          </div>
        </div>
      </div>

      {/* Toggles */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {[
          {
            key: 'adBlockEnabled' as const,
            title: '광고 차단',
            desc: '광고 스크립트·배너·아이프레임 자동 제거',
          },
          {
            key: 'cookieBlockEnabled' as const,
            title: '쿠키 및 추적기 방지',
            desc: 'Set-Cookie 제거 및 추적 픽셀·분석기 차단',
          },
          {
            key: 'strictNoScript' as const,
            title: '스크립트 전체 차단 (고급)',
            desc: '켬: 최대 보안 / 끔: 동적 웹페이지 정상 렌더링',
          },
          {
            key: 'safeReaderDefault' as const,
            title: '클린 리더 모드 기본값',
            desc: '웹페이지를 순수 본문 위주로 안전하게 표시',
          },
        ].map((item) => {
          const active = preferences[item.key];
          return (
            <div key={item.key} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-800 dark:text-slate-200">{item.title}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{item.desc}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={active}
                onClick={() => onTogglePreference(item.key)}
                className={`relative w-10 h-5 rounded-full transition-colors shrink-0 cursor-pointer ${
                  active ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow transform transition-transform ${
                    active ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          );
        })}
        {/* DuckDuckGo SafeSearch Level */}
        <div className="px-4 py-3 space-y-2">
          <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
            DuckDuckGo 세이프서치
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0D1117]">
            {[
              { value: '1' as const, label: '엄격' },
              { value: '-1' as const, label: '보통' },
              { value: '-2' as const, label: '끄기' },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onSetSafeSearch(opt.value)}
                className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  preferences.safeSearch === opt.value
                    ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Top blocked domains preview */}
      {stats && stats.blockedItems.length > 0 && (
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1117]/60 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              차단된 항목 ({totalBlocked}건)
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDetailWindow('blocked');
              }}
              className="text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              전체 상세 보기
            </button>
          </div>
          <ul className="space-y-1 max-h-28 overflow-y-auto">
            {stats.blockedItems.slice(0, 4).map((b) => (
              <li key={`${b.category}-${b.domain}`} className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-slate-700 dark:text-slate-300 truncate">{b.domain}</span>
                <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                  {b.category === 'ad' ? '광고' : b.category === 'cookie' ? '쿠키' : b.category === 'pixel' ? '픽셀' : '추적'} · {b.count}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
