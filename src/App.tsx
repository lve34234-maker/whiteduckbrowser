import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Home,
  Lock,
  Unlock,
  ShieldCheck,
  ShieldOff,
  Bookmark,
  Plus,
  X,
  PanelTopOpen,
  BookOpen,
  Globe,
  Moon,
  Sun,
  AlertTriangle,
  LayoutDashboard,
  ExternalLink,
  Search,
} from 'lucide-react';
import type {
  AiAnalysisReport,
  BlockedLogEntry,
  BookmarkEntry,
  BrowseResponse,
  BrowserTab,
  HistoryEntry,
  InspectResponse,
  SearchResponse,
  ShieldPreferences,
} from './types';
import { BrowserHomeView } from './components/BrowserHomeView';
import { SearchResultsView } from './components/SearchResultsView';
import { ShieldPopover } from './components/ShieldPopover';
import { IpDomainDashboard } from './components/IpDomainDashboard';
import { BlockedLogView } from './components/BlockedLogView';
import { HistoryBookmarksView } from './components/HistoryBookmarksView';
import { SiteDetailWindow, type DetailWindowTab } from './components/SiteDetailWindow';
import { YouTubePrivacyView } from './components/YouTubePrivacyView';

type WorkspaceView = 'browser' | 'dashboard' | 'logs' | 'history';

const STORAGE_KEYS = {
  theme: 'wh_theme',
  prefs: 'wh_shield_prefs_v2',
  bookmarks: 'wh_bookmarks',
  history: 'wh_history',
  logs: 'wh_blocked_logs',
};

const DEFAULT_PREFS: ShieldPreferences = {
  adBlockEnabled: true,
  cookieBlockEnabled: true,
  strictNoScript: false,
  safeReaderDefault: false,
  safeSearch: '-1',
};

function createNewTab(id?: string): BrowserTab {
  return {
    id: id || `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: '새 탭',
    mode: 'home',
    url: '',
    searchQuery: '',
    history: [{ mode: 'home', url: '', searchQuery: '', title: '새 탭' }],
    historyIndex: 0,
    loading: false,
    error: null,
    searchData: null,
    browseData: null,
    inspectData: null,
    aiReport: null,
    aiLoading: false,
    aiError: null,
    readerMode: false,
  };
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    return saved ? saved === 'dark' : true;
  });
  const [view, setView] = useState<WorkspaceView>('browser');
  const [tabs, setTabs] = useState<BrowserTab[]>(() => [createNewTab('tab-initial')]);
  const [activeTabId, setActiveTabId] = useState<string>('tab-initial');
  const [omniboxValue, setOmniboxValue] = useState<string>('');
  const [shieldOpen, setShieldOpen] = useState<boolean>(false);

  const [preferences, setPreferences] = useState<ShieldPreferences>(() =>
    loadJson(STORAGE_KEYS.prefs, DEFAULT_PREFS)
  );
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>(() =>
    loadJson(STORAGE_KEYS.bookmarks, [])
  );
  const [history, setHistory] = useState<HistoryEntry[]>(() =>
    loadJson(STORAGE_KEYS.history, [])
  );
  const [blockedLogs, setBlockedLogs] = useState<BlockedLogEntry[]>(() =>
    loadJson(STORAGE_KEYS.logs, [])
  );

  // Separate Dashboard Inspect state (allows inspecting arbitrary domains without changing current tab)
  const [dashboardInspect, setDashboardInspect] = useState<InspectResponse | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState<boolean>(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  // Floating New Window state
  const [detailWindowOpen, setDetailWindowOpen] = useState<boolean>(false);
  const [detailWindowTab, setDetailWindowTab] = useState<DetailWindowTab>('ai');
  const [forceIframeUrl, setForceIframeUrl] = useState<string>('');
  const [preferLiveFrame, setPreferLiveFrame] = useState<boolean>(true);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const shieldContainerRef = useRef<HTMLDivElement | null>(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  // Sync Tailwind dark mode class
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem(STORAGE_KEYS.theme, darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(preferences));
  }, [preferences]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(bookmarks));
  }, [bookmarks]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
  }, [history]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(blockedLogs));
  }, [blockedLogs]);

  // Keep omnibox synced with active tab
  useEffect(() => {
    if (!activeTab) return;
    if (activeTab.mode === 'browse') setOmniboxValue(activeTab.url);
    else if (activeTab.mode === 'search') setOmniboxValue(activeTab.searchQuery);
    else setOmniboxValue('');
  }, [activeTab?.id, activeTab?.mode, activeTab?.url, activeTab?.searchQuery]);

  // Close shield popover when clicking outside
  useEffect(() => {
    if (!shieldOpen) return;
    const onDown = (e: MouseEvent) => {
      if (shieldContainerRef.current && !shieldContainerRef.current.contains(e.target as Node)) {
        setShieldOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [shieldOpen]);

  const updateTab = useCallback((tabId: string, updater: (t: BrowserTab) => BrowserTab) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? updater(t) : t)));
  }, []);

  const runInspectForUrl = useCallback(
    async (rawUrl: string, tabId?: string, focusDashboard = false) => {
      if (focusDashboard) {
        setView('dashboard');
      }
      setDashboardLoading(true);
      setDashboardError(null);
      try {
        const res = await fetch(`/api/inspect?url=${encodeURIComponent(rawUrl)}`);
        const data = (await res.json()) as InspectResponse & { error?: string };
        if (!res.ok || data.error) {
          throw new Error(data.error || '보안 정보를 가져오지 못했습니다.');
        }
        setDashboardInspect(data);
        if (tabId) {
          updateTab(tabId, (t) => ({ ...t, inspectData: data }));
        }
        return data;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '점검 실패';
        setDashboardError(msg);
        return null;
      } finally {
        setDashboardLoading(false);
      }
    },
    [updateTab]
  );

  const runAiAnalysis = useCallback(
    async (tabId: string, inspection: InspectResponse) => {
      updateTab(tabId, (t) => ({ ...t, aiLoading: true, aiError: null }));
      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ inspection }),
        });
        const data = (await res.json()) as AiAnalysisReport & { error?: string };
        if (!res.ok || data.error) {
          throw new Error(data.error || 'AI 분석에 실패했습니다.');
        }
        updateTab(tabId, (t) => ({ ...t, aiReport: data, aiLoading: false }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'AI 분석 요청 오류';
        updateTab(tabId, (t) => ({ ...t, aiError: msg, aiLoading: false }));
      }
    },
    [updateTab]
  );

  const handleSearch = useCallback(
    async (query: string, tabId = activeTabId, pushHistory = true) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      setView('browser');
      setShieldOpen(false);

      updateTab(tabId, (t) => {
        const nextHistory = pushHistory
          ? [...t.history.slice(0, t.historyIndex + 1), { mode: 'search' as const, url: '', searchQuery: trimmed, title: `${trimmed} - DuckDuckGo` }]
          : t.history;
        return {
          ...t,
          mode: 'search',
          searchQuery: trimmed,
          url: '',
          title: `${trimmed} - DuckDuckGo`,
          loading: true,
          error: null,
          history: nextHistory,
          historyIndex: pushHistory ? nextHistory.length - 1 : t.historyIndex,
        };
      });

      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}&kp=${encodeURIComponent(preferences.safeSearch || '-1')}`);
        const data = (await res.json()) as SearchResponse & { error?: string };
        if (!res.ok || data.error) {
          throw new Error(data.error || '검색 실패');
        }
        updateTab(tabId, (t) => ({ ...t, loading: false, searchData: data }));
      } catch (err) {
        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          error: err instanceof Error ? err.message : 'DuckDuckGo 검색 중 오류가 발생했습니다.',
        }));
      }
    },
    [activeTabId, preferences.safeSearch, updateTab]
  );

  const handleNavigate = useCallback(
    async (rawUrl: string, tabId = activeTabId, pushHistory = true) => {
      let target = rawUrl.trim();
      if (!target) return;
      if (!/^https?:\/\//i.test(target)) target = `https://${target}`;

      setView('browser');
      setShieldOpen(false);

      updateTab(tabId, (t) => {
        const nextHistory = pushHistory
          ? [...t.history.slice(0, t.historyIndex + 1), { mode: 'browse' as const, url: target, searchQuery: '', title: target }]
          : t.history;
        return {
          ...t,
          mode: 'browse',
          url: target,
          loading: true,
          error: null,
          browseData: null,
          inspectData: null,
          aiReport: null,
          aiError: null,
          readerMode: preferences.safeReaderDefault,
          history: nextHistory,
          historyIndex: pushHistory ? nextHistory.length - 1 : t.historyIndex,
        };
      });

      try {
        const params = new URLSearchParams({
          url: target,
          adBlock: String(preferences.adBlockEnabled),
          cookieBlock: String(preferences.cookieBlockEnabled),
          strictNoScript: String(preferences.strictNoScript),
        });
        const res = await fetch(`/api/browse?${params.toString()}`);
        const data = (await res.json()) as BrowseResponse & { error?: string };
        if (!res.ok || data.error) {
          throw new Error(data.error || '페이지를 불러올 수 없습니다.');
        }

        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          url: data.finalUrl,
          title: data.title || data.hostname,
          browseData: data,
        }));

        // Update local history
        setHistory((prev) => [
          {
            id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            url: data.finalUrl,
            title: data.title || data.hostname,
            visitedAt: new Date().toISOString(),
            adsBlocked: data.shieldStats.adsBlocked,
            trackersBlocked: data.shieldStats.trackersBlocked,
            cookiesStripped: data.shieldStats.cookiesStripped,
          },
          ...prev.slice(0, 99),
        ]);

        // Update blocked logs
        if (data.shieldStats.blockedItems.length > 0) {
          const now = new Date().toISOString();
          const newEntries: BlockedLogEntry[] = data.shieldStats.blockedItems.map((b, i) => ({
            id: `log-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
            timestamp: now,
            siteUrl: data.finalUrl,
            siteHostname: data.hostname,
            domain: b.domain,
            category: b.category,
            reason: b.reason,
            count: b.count,
          }));
          setBlockedLogs((prev) => [...newEntries, ...prev].slice(0, 250));
        }

        // Trigger passive IP/Domain/TLS/Header inspection in background
        void runInspectForUrl(data.finalUrl, tabId, false);
      } catch (err) {
        updateTab(tabId, (t) => ({
          ...t,
          loading: false,
          error: err instanceof Error ? err.message : '페이지 로드 오류',
        }));
      }
    },
    [activeTabId, preferences.adBlockEnabled, preferences.cookieBlockEnabled, preferences.strictNoScript, preferences.safeReaderDefault, runInspectForUrl, updateTab]
  );

  // Listen for safe link clicks from sandboxed iframe (opaque origin postMessage)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const payload = event.data as { type?: string; url?: string };
      if (payload?.type === 'WH_NAVIGATE' && typeof payload.url === 'string') {
        if (/^https?:\/\//i.test(payload.url)) {
          void handleNavigate(payload.url);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [handleNavigate]);

  const handleOmniboxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = omniboxValue.trim();
    if (!trimmed) return;
    if (
      /^https?:\/\//i.test(trimmed) ||
      (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed) && !trimmed.includes(' '))
    ) {
      void handleNavigate(trimmed);
    } else {
      void handleSearch(trimmed);
    }
  };

  const handleGoBack = () => {
    if (!activeTab || activeTab.historyIndex <= 0) return;
    const prevIdx = activeTab.historyIndex - 1;
    const entry = activeTab.history[prevIdx];
    updateTab(activeTab.id, (t) => ({ ...t, historyIndex: prevIdx }));
    if (entry.mode === 'home') {
      updateTab(activeTab.id, (t) => ({
        ...t,
        mode: 'home',
        title: '새 탭',
        url: '',
        searchQuery: '',
        error: null,
      }));
    } else if (entry.mode === 'search') {
      void handleSearch(entry.searchQuery, activeTab.id, false);
    } else {
      void handleNavigate(entry.url, activeTab.id, false);
    }
  };

  const handleGoForward = () => {
    if (!activeTab || activeTab.historyIndex >= activeTab.history.length - 1) return;
    const nextIdx = activeTab.historyIndex + 1;
    const entry = activeTab.history[nextIdx];
    updateTab(activeTab.id, (t) => ({ ...t, historyIndex: nextIdx }));
    if (entry.mode === 'home') {
      updateTab(activeTab.id, (t) => ({
        ...t,
        mode: 'home',
        title: '새 탭',
        url: '',
        searchQuery: '',
        error: null,
      }));
    } else if (entry.mode === 'search') {
      void handleSearch(entry.searchQuery, activeTab.id, false);
    } else {
      void handleNavigate(entry.url, activeTab.id, false);
    }
  };

  const handleReload = () => {
    if (!activeTab) return;
    if (activeTab.mode === 'search' && activeTab.searchQuery) {
      void handleSearch(activeTab.searchQuery, activeTab.id, false);
    } else if (activeTab.mode === 'browse' && activeTab.url) {
      void handleNavigate(activeTab.url, activeTab.id, false);
    }
  };

  const handleGoHome = () => {
    if (!activeTab) return;
    setView('browser');
    updateTab(activeTab.id, (t) => {
      const nextHistory = [
        ...t.history.slice(0, t.historyIndex + 1),
        { mode: 'home' as const, url: '', searchQuery: '', title: '새 탭' },
      ];
      return {
        ...t,
        mode: 'home',
        url: '',
        searchQuery: '',
        title: '새 탭',
        error: null,
        history: nextHistory,
        historyIndex: nextHistory.length - 1,
      };
    });
  };

  const handleAddTab = () => {
    const nt = createNewTab();
    setTabs((prev) => [...prev, nt]);
    setActiveTabId(nt.id);
    setView('browser');
  };

  const handleCloseTab = (tabId: string) => {
    setTabs((prev) => {
      if (prev.length === 1) {
        const replacement = createNewTab();
        setActiveTabId(replacement.id);
        return [replacement];
      }
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(next[next.length - 1].id);
      }
      return next;
    });
  };

  const handleTogglePreference = (key: 'adBlockEnabled' | 'cookieBlockEnabled' | 'strictNoScript' | 'safeReaderDefault') => {
    setPreferences((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSetSafeSearch = (value: ShieldPreferences['safeSearch']) => {
    setPreferences((prev) => ({ ...prev, safeSearch: value }));
  };

  const isBookmarked = Boolean(
    activeTab?.url && bookmarks.some((b) => b.url === activeTab.url)
  );

  const handleToggleBookmark = () => {
    if (!activeTab?.url) return;
    if (isBookmarked) {
      setBookmarks((prev) => prev.filter((b) => b.url !== activeTab.url));
    } else {
      setBookmarks((prev) => [
        {
          id: `bm-${Date.now()}`,
          url: activeTab.url,
          title: activeTab.title || activeTab.url,
          addedAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    }
  };

  const handleOpenDetailWindow = async (tab: DetailWindowTab = 'ai') => {
    setDetailWindowTab(tab);
    setDetailWindowOpen(true);

    const activeInspection = activeTab?.inspectData || dashboardInspect;
    const urlToInspect = activeTab?.url || dashboardInspect?.finalUrl;

    if (!activeInspection && urlToInspect) {
      const result = await runInspectForUrl(urlToInspect, activeTab?.id, false);
      if (result && tab === 'ai' && !activeTab?.aiReport) {
        void runAiAnalysis(activeTab.id, result);
      }
    } else if (activeInspection && tab === 'ai' && !activeTab?.aiReport && !activeTab?.aiLoading) {
      void runAiAnalysis(activeTab.id, activeInspection);
    }
  };

  const sessionTotals = useMemo(() => {
    return history.reduce(
      (acc, h) => ({
        adsBlocked: acc.adsBlocked + h.adsBlocked,
        trackersBlocked: acc.trackersBlocked + h.trackersBlocked,
        cookiesStripped: acc.cookiesStripped + h.cookiesStripped,
        pagesScanned: acc.pagesScanned + 1,
      }),
      { adsBlocked: 0, trackersBlocked: 0, cookiesStripped: 0, pagesScanned: 0 }
    );
  }, [history]);

  const currentTabBlockedCount = activeTab?.browseData
    ? activeTab.browseData.shieldStats.adsBlocked +
      activeTab.browseData.shieldStats.trackersBlocked +
      activeTab.browseData.shieldStats.cookiesStripped
    : 0;

  const isHttps = activeTab?.url?.startsWith('https://') ?? false;
  const activeInspectionForWindow = activeTab?.inspectData || dashboardInspect;

  return (
    <div className="h-screen flex flex-col bg-slate-50 dark:bg-[#0D1117] text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Zone 1/2/3 Top Navigation Bar (Clean 3-Zone Contract) */}
      <header className="flex items-center justify-between gap-8 px-5 h-13 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] shrink-0">
        <button
          type="button"
          onClick={() => setView('browser')}
          className="text-base font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          WhiteHat Browser
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {[
            { id: 'browser' as const, label: '브라우저' },
            { id: 'dashboard' as const, label: 'IP·도메인 대시보드' },
            { id: 'logs' as const, label: `차단 로그${blockedLogs.length ? ` (${blockedLogs.length})` : ''}` },
            { id: 'history' as const, label: '기록·북마크' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                view === item.id
                  ? 'border-emerald-600 text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title={darkMode ? '라이트 모드로 전환' : '다크 모드로 전환'}
            aria-label="테마 전환"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => void handleOpenDetailWindow('ai')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PanelTopOpen className="w-3.5 h-3.5" />
            <span>상세 진단 새 창</span>
          </button>
        </div>
      </header>

      {/* Mobile Navigation Strip */}
      <div className="flex md:hidden items-center gap-1 px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161B22] overflow-x-auto shrink-0">
        {[
          { id: 'browser' as const, label: '브라우저' },
          { id: 'dashboard' as const, label: 'IP·도메인' },
          { id: 'logs' as const, label: '차단 로그' },
          { id: 'history' as const, label: '기록·북마크' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setView(item.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              view === item.id
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Browser Chrome (Tab Strip + Address Bar) shown when in Browser view */}
      {view === 'browser' && (
        <>
          {/* Tab Bar */}
          <div className="flex items-center gap-1 px-3 pt-1.5 bg-slate-100 dark:bg-[#0B0F14] border-b border-slate-200 dark:border-slate-800 overflow-x-auto shrink-0">
            {tabs.map((tab) => {
              const isActive = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  onClick={() => setActiveTabId(tab.id)}
                  role="tab"
                  aria-selected={isActive}
                  className={`group flex items-center gap-2 max-w-[200px] min-w-[110px] px-3 py-1.5 rounded-t-lg text-xs cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-white border-x border-t border-slate-200 dark:border-slate-800'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <Globe className="w-3 h-3 shrink-0 opacity-70" />
                  <span className="truncate flex-1">{tab.title}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseTab(tab.id);
                    }}
                    className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 opacity-60 hover:opacity-100 shrink-0 cursor-pointer"
                    aria-label="탭 닫기"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={handleAddTab}
              className="p-1.5 mb-0.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
              title="새 탭 열기"
              aria-label="새 탭"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Address / Omnibox Bar */}
          <div className="flex items-center gap-2 px-3 py-2 bg-white dark:bg-[#161B22] border-b border-slate-200 dark:border-slate-800 shrink-0">
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={handleGoBack}
                disabled={!activeTab || activeTab.historyIndex <= 0}
                className="p-2 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                title="뒤로"
                aria-label="뒤로"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleGoForward}
                disabled={!activeTab || activeTab.historyIndex >= activeTab.history.length - 1}
                className="p-2 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                title="앞으로"
                aria-label="앞으로"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleReload}
                className="p-2 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="새로고침"
                aria-label="새로고침"
              >
                <RotateCw className={`w-4 h-4 ${activeTab?.loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={handleGoHome}
                className="p-2 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="홈으로"
                aria-label="홈"
              >
                <Home className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleOmniboxSubmit} className="flex-1 min-w-0">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0D1117] border border-transparent focus-within:border-emerald-600 dark:focus-within:border-emerald-500 focus-within:bg-white dark:focus-within:bg-[#0D1117] transition-colors">
                {activeTab?.mode === 'browse' ? (
                  isHttps ? (
                    <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  )
                ) : (
                  <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <input
                  type="text"
                  value={omniboxValue}
                  onChange={(e) => setOmniboxValue(e.target.value)}
                  placeholder="DuckDuckGo 검색어 또는 https://도메인 입력"
                  className="flex-1 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none min-w-0 font-mono"
                />
                {activeTab?.mode === 'browse' && (
                  <button
                    type="button"
                    onClick={handleToggleBookmark}
                    className={`p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer ${
                      isBookmarked ? 'text-amber-500' : 'text-slate-400'
                    }`}
                    title={isBookmarked ? '북마크 해제' : '북마크 추가'}
                    aria-label="북마크 토글"
                  >
                    <Bookmark className="w-3.5 h-3.5" fill={isBookmarked ? 'currentColor' : 'none'} />
                  </button>
                )}
              </div>
            </form>

            {/* Right Toolbar Actions */}
            <div className="flex items-center gap-1 shrink-0">
              {activeTab?.mode === 'browse' && activeTab.browseData && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      updateTab(activeTab.id, (t) => ({ ...t, readerMode: !t.readerMode }))
                    }
                    className={`p-2 rounded-md transition-colors cursor-pointer ${
                      activeTab.readerMode
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                    title="클린 리더 모드 전환"
                    aria-label="리더 모드"
                  >
                    <BookOpen className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void runInspectForUrl(activeTab.url, activeTab.id, true)}
                    className="p-2 rounded-md text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="IP·도메인 대시보드 열기"
                    aria-label="IP·도메인 대시보드"
                  >
                    <LayoutDashboard className="w-4 h-4" />
                  </button>
                </>
              )}

              <div className="relative" ref={shieldContainerRef}>
                <button
                  type="button"
                  onClick={() => setShieldOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D1117] hover:border-emerald-500 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
                  title="광고 차단 및 쿠키·추적기 방지 설정"
                >
                  {preferences.adBlockEnabled || preferences.cookieBlockEnabled ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <ShieldOff className="w-4 h-4 text-slate-400" />
                  )}
                  <span className="font-mono tabular-nums">{currentTabBlockedCount}</span>
                </button>
                <ShieldPopover
                  open={shieldOpen}
                  onClose={() => setShieldOpen(false)}
                  preferences={preferences}
                  onTogglePreference={handleTogglePreference}
                  onSetSafeSearch={handleSetSafeSearch}
                  browseData={activeTab?.browseData ?? null}
                  onOpenDetailWindow={(tab) => void handleOpenDetailWindow(tab)}
                />
              </div>
            </div>
          </div>
        </>
      )}

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto min-h-0 relative">
        {view === 'browser' && activeTab && (
          <>
            {activeTab.mode === 'home' && (
              <BrowserHomeView
                onSearch={(q) => void handleSearch(q)}
                onNavigate={(url) => void handleNavigate(url)}
                onInspect={(url) => void runInspectForUrl(url, activeTab.id, true)}
                sessionTotals={sessionTotals}
                preferences={preferences}
                onTogglePreference={handleTogglePreference}
              />
            )}

            {activeTab.mode === 'search' && (
              <SearchResultsView
                data={activeTab.searchData}
                loading={activeTab.loading}
                error={activeTab.error}
                query={activeTab.searchQuery}
                onNavigate={(url) => void handleNavigate(url)}
                onInspect={(url) => void runInspectForUrl(url, activeTab.id, true)}
                onSearch={(q) => void handleSearch(q, activeTab.id, false)}
              />
            )}

            {activeTab.mode === 'browse' && (
              <div className="h-full flex flex-col">
                {activeTab.loading && (
                  <div className="flex-1 flex flex-col items-center justify-center gap-3 text-sm text-slate-500 dark:text-slate-400">
                    <RotateCw className="w-6 h-6 animate-spin text-emerald-600 dark:text-emerald-400" />
                    <span>광고·쿠키·추적기를 필터링하며 페이지를 안전하게 불러오는 중...</span>
                  </div>
                )}

                {!activeTab.loading && activeTab.error && (
                  <div className="max-w-lg mx-auto my-16 p-6 rounded-xl bg-white dark:bg-[#161B22] border border-red-500/30 text-center space-y-3">
                    <AlertTriangle className="w-7 h-7 text-red-500 mx-auto" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      페이지를 불러오지 못했습니다
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {activeTab.error}
                    </p>
                    <div className="flex items-center justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={handleReload}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer"
                      >
                        다시 시도
                      </button>
                      <button
                        type="button"
                        onClick={() => void runInspectForUrl(activeTab.url, activeTab.id, true)}
                        className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        IP·도메인만 조회
                      </button>
                    </div>
                  </div>
                )}

                {!activeTab.loading && activeTab.browseData && (
                  <div className="flex-1 flex flex-col min-h-0">
                    {/* Subtle Inline Security Context Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-1.5 bg-slate-100/90 dark:bg-[#11161D] border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 shrink-0 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                        <span className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate max-w-[180px]">
                          {activeTab.browseData.hostname}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          광고 {activeTab.browseData.shieldStats.adsBlocked} · 추적 {activeTab.browseData.shieldStats.trackersBlocked} · 쿠키 {activeTab.browseData.shieldStats.cookiesStripped} 차단
                        </span>
                        {activeTab.inspectData?.ipInfo?.ip && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums whitespace-nowrap">
                              IP {activeTab.inspectData.ipInfo.ip}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 shrink-0">
                        {!activeTab.browseData.youtubeData && activeTab.browseData.allowsFraming && (
                          <button
                            type="button"
                            onClick={() => setPreferLiveFrame((v) => !v)}
                            className={`whitespace-nowrap cursor-pointer transition-colors ${
                              preferLiveFrame && !activeTab.readerMode
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : 'hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {preferLiveFrame ? '실시간 화면 (차단 HTML로 전환)' : '차단 HTML (실시간으로 전환)'}
                          </button>
                        )}
                        <a
                          href={activeTab.browseData.finalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
                        >
                          원본 새 탭
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleOpenDetailWindow('resources')}
                          className="hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          공개 코드
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleOpenDetailWindow('ai')}
                          className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                        >
                          AI 분석
                        </button>
                      </div>
                    </div>

                    {activeTab.browseData.youtubeData ? (
                      <div className="flex-1 overflow-y-auto">
                        <YouTubePrivacyView
                          data={activeTab.browseData.youtubeData}
                          onNavigate={(url) => void handleNavigate(url)}
                        />
                      </div>
                    ) : activeTab.readerMode || !activeTab.browseData.sanitizedHtml ? (
                      <div className="flex-1 overflow-y-auto px-6 py-10 bg-white dark:bg-[#0D1117]">
                        <article className="max-w-3xl mx-auto space-y-5">
                          <div className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                            <div className="text-xs font-mono text-slate-400">
                              클린 리더 모드 · {activeTab.browseData.finalUrl}
                            </div>
                            <h1 className="text-2xl font-semibold text-slate-900 dark:text-white leading-snug">
                              {activeTab.browseData.readerTitle}
                            </h1>
                          </div>
                          {activeTab.browseData.readerParagraphs.length === 0 ? (
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                              추출할 수 있는 본문 텍스트가 충분하지 않습니다. 우측 상단 리더 모드 아이콘을 꺼서 샌드박스 화면으로 전환하세요.
                            </p>
                          ) : (
                            activeTab.browseData.readerParagraphs.map((p, i) => (
                              <p key={i} className="text-[15px] leading-7 text-slate-700 dark:text-slate-300">
                                {p}
                              </p>
                            ))
                          )}
                        </article>
                      </div>
                    ) : activeTab.browseData.challengeDetected ? (
                      <div className="flex-1 overflow-y-auto px-6 py-12 bg-slate-50 dark:bg-[#0D1117]">
                        <div className="max-w-2xl mx-auto rounded-xl bg-white dark:bg-[#161B22] border border-amber-500/35 p-6 space-y-5">
                          <div className="flex items-start gap-3">
                            <ShieldOff className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
                            <div className="space-y-1 min-w-0">
                              <div className="text-xs font-mono text-amber-600 dark:text-amber-400">
                                {activeTab.browseData.challengeProvider || '보안 확인 / 봇 차단 응답'}
                                {activeTab.browseData.statusCode ? ` · HTTP ${activeTab.browseData.statusCode}` : ''}
                              </div>
                              <h1 className="text-xl font-semibold text-slate-900 dark:text-white break-all">
                                {activeTab.browseData.hostname}
                              </h1>
                              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                                {activeTab.browseData.finalUrl}
                              </p>
                            </div>
                          </div>

                          <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-1.5">
                            <p>
                              이 사이트는 서버 프록시(데이터센터 IP) 요청을 자동화 트래픽으로 판단해 <strong>보안 확인 화면(&quot;Just a moment...&quot;)</strong>을 반환했습니다.
                            </p>
                            <p className="text-slate-500 dark:text-slate-400">
                              화이트햇 브라우저는 보안 확인·캡차(Turnstile/WAF)를 자동으로 우회하지 않습니다. 일반 브라우저 새 탭에서 열면 대부분 정상 접속되며, 참고로 표시된 보안 헤더 등급은 원본 페이지가 아닌 방화벽 응답 기준일 수 있습니다.
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5">
                            <a
                              href={activeTab.browseData.finalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>새 브라우저 탭에서 원본 열기</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleSearch(`${activeTab.browseData!.hostname} ${activeTab.browseData!.finalUrl.split('/').filter(Boolean).slice(2).join(' ')}`.trim())}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] hover:border-emerald-500 text-slate-800 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                            >
                              <Search className="w-3.5 h-3.5" />
                              <span>DuckDuckGo에서 관련 정보 검색</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void runInspectForUrl(activeTab.browseData!.finalUrl, activeTab.id, true)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors cursor-pointer"
                            >
                              <LayoutDashboard className="w-3.5 h-3.5" />
                              <span>IP·도메인·DNS 정보 보기</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : activeTab.browseData.isDynamicSpa && forceIframeUrl !== activeTab.browseData.finalUrl ? (
                      <div className="flex-1 overflow-y-auto px-6 py-12 bg-slate-50 dark:bg-[#0D1117]">
                        <div className="max-w-2xl mx-auto rounded-xl bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 overflow-hidden">
                          {activeTab.browseData.ogImage && (
                            <div className="w-full h-48 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 overflow-hidden flex items-center justify-center">
                              <img
                                src={activeTab.browseData.ogImage}
                                alt={activeTab.browseData.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                                }}
                              />
                            </div>
                          )}
                          <div className="p-6 space-y-5">
                            <div className="space-y-1.5">
                              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                                {activeTab.browseData.hostname}
                                {activeTab.inspectData?.ipInfo?.ip ? ` · IP ${activeTab.inspectData.ipInfo.ip}` : ''}
                                {activeTab.inspectData ? ` · 보안 등급 ${activeTab.inspectData.grade}` : ''}
                              </div>
                              <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
                                {activeTab.browseData.title}
                              </h1>
                              {activeTab.browseData.description && (
                                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                                  {activeTab.browseData.description}
                                </p>
                              )}
                            </div>

                            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                              이 사이트는 자체 보안 정책(<strong>iframe 차단 · CORS</strong>)과 동적 JavaScript API에 의존하는 웹 애플리케이션입니다. 샌드박스 내부에서는 본문이 비어 보일 수 있으므로 아래 방식으로 바로 탐색하거나 보안 분석을 확인하세요.
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5">
                              <a
                                href={activeTab.browseData.finalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>새 브라우저 탭에서 원본 열기</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => void handleSearch(`site:${activeTab.browseData!.hostname}`)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] hover:border-emerald-500 text-slate-800 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                              >
                                <Search className="w-3.5 h-3.5" />
                                <span>DuckDuckGo에서 내부 페이지 검색</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleOpenDetailWindow('ai')}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors cursor-pointer"
                              >
                                <span>AI 한글 보안 진단 열기</span>
                              </button>
                            </div>

                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                              <span>IP·도메인·DNS·TLS 정보는 이미 수집되어 있습니다.</span>
                              <button
                                type="button"
                                onClick={() => setForceIframeUrl(activeTab.browseData!.finalUrl)}
                                className="underline hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              >
                                그래도 샌드박스 HTML 미리보기
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : activeTab.browseData.allowsFraming && preferLiveFrame && !preferences.strictNoScript ? (
                      <iframe
                        key={`live-${activeTab.browseData.finalUrl}`}
                        title={activeTab.browseData.title}
                        src={activeTab.browseData.finalUrl}
                        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
                        referrerPolicy="no-referrer"
                        className="flex-1 w-full bg-white border-0"
                      />
                    ) : (
                      <iframe
                        ref={iframeRef}
                        title={activeTab.browseData.title}
                        srcDoc={activeTab.browseData.sanitizedHtml}
                        sandbox="allow-scripts allow-forms"
                        referrerPolicy="no-referrer"
                        className="flex-1 w-full bg-white border-0"
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {view === 'dashboard' && (
          <IpDomainDashboard
            data={dashboardInspect}
            loading={dashboardLoading}
            error={dashboardError}
            onInspect={(url) => void runInspectForUrl(url, activeTab?.id, true)}
            onOpenDetailWindow={(tab) => void handleOpenDetailWindow(tab)}
          />
        )}

        {view === 'logs' && (
          <BlockedLogView logs={blockedLogs} onClearLogs={() => setBlockedLogs([])} />
        )}

        {view === 'history' && (
          <HistoryBookmarksView
            history={history}
            bookmarks={bookmarks}
            onNavigate={(url) => void handleNavigate(url)}
            onInspect={(url) => void runInspectForUrl(url, activeTab?.id, true)}
            onRemoveBookmark={(id) => setBookmarks((prev) => prev.filter((b) => b.id !== id))}
            onClearHistory={() => setHistory([])}
          />
        )}
      </main>

      {/* Floating Detached Window: AI Korean Security Analysis + Public Resource Tree + Headers + Blocked */}
      <SiteDetailWindow
        open={detailWindowOpen}
        activeTab={detailWindowTab}
        onTabChange={(t) => {
          setDetailWindowTab(t);
          if (t === 'ai' && activeInspectionForWindow && !activeTab?.aiReport && !activeTab?.aiLoading) {
            void runAiAnalysis(activeTab.id, activeInspectionForWindow);
          }
        }}
        onClose={() => setDetailWindowOpen(false)}
        browseData={activeTab?.browseData ?? null}
        inspectData={activeInspectionForWindow}
        inspectLoading={dashboardLoading}
        inspectError={dashboardError}
        aiReport={activeTab?.aiReport ?? null}
        aiLoading={activeTab?.aiLoading ?? false}
        aiError={activeTab?.aiError ?? null}
        onRunAiAnalysis={() => {
          if (activeInspectionForWindow && activeTab) {
            void runAiAnalysis(activeTab.id, activeInspectionForWindow);
          }
        }}
        onRefreshInspect={() => {
          const url = activeTab?.url || activeInspectionForWindow?.finalUrl;
          if (url) void runInspectForUrl(url, activeTab?.id, false);
        }}
      />
    </div>
  );
}
