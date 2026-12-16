import {
  Activity,
  ArrowLeft,
  Building2,
  ExternalLink,
  Moon,
  Navigation,
  PhoneCall,
  Radio,
  RotateCcw,
  Sun,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useState } from 'react';
import { hasLiveTriageWebhook } from '../config/webhooks';
import type { ConsoleTab } from '../types/triage';

interface TopHeaderProps {
  activeTab: ConsoleTab;
  onSelectTab: (tab: ConsoleTab) => void;
  briefCount: number;
  onResetDemo: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const TABS: { id: ConsoleTab; desktopLabel: string; mobileLabel: string; icon: 'call' | 'corridor' | 'er' }[] = [
  { id: 'dispatch', desktopLabel: 'Call Receiver', mobileLabel: 'Call Receiver', icon: 'call' },
  { id: 'corridor', desktopLabel: 'Corridor Transit', mobileLabel: 'Corridor', icon: 'corridor' },
  { id: 'er-portal', desktopLabel: 'Hospital ER Portal', mobileLabel: 'ER Portal', icon: 'er' },
];

export function TopHeader({
  activeTab,
  onSelectTab,
  briefCount,
  onResetDemo,
  theme,
  onToggleTheme,
}: TopHeaderProps) {
  const webhookConnected = hasLiveTriageWebhook();
  const [geminiTriageReady, setGeminiTriageReady] = useState(false);

  useEffect(() => {
    if (webhookConnected) return;
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { triageConfigured?: boolean } | null) => {
        if (active && data?.triageConfigured) {
          setGeminiTriageReady(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [webhookConnected]);

  const engineLabel = webhookConnected
    ? 'Webhook Connected'
    : geminiTriageReady
    ? 'Gemini Clinical AI'
    : 'Local Clinical Engine';

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = TABS[(index + 1) % TABS.length];
      onSelectTab(next.id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = TABS[(index - 1 + TABS.length) % TABS.length];
      onSelectTab(prev.id);
    }
  };

  if (activeTab === 'er-portal') {
    return (
      <header className="no-print md:sticky md:top-0 z-30 bg-surface-container-lowest border-b border-outline-variant px-3 md:px-4 py-2">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onSelectTab('dispatch')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-sm bg-surface-container text-on-surface border border-outline-variant hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span className="font-label text-[12px] leading-[16px] font-semibold">Dispatch Console</span>
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-sm bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-headline text-[16px] md:text-[18px] leading-[22px] font-bold text-on-surface tracking-tight whitespace-nowrap">
                    MedNexa · Hospital &amp; ER Portal
                  </span>
                  <span className="font-mono text-[11px] leading-[14px] font-semibold px-1.5 py-0.5 rounded-sm bg-surface-container-low border border-outline-variant text-on-surface-variant">
                    /erhospitalportal
                  </span>
                </div>
                <p className="hidden lg:block font-body text-[11px] leading-[15px] text-on-surface-variant">
                  Real-time synchronized bed management, treatment capabilities &amp; incoming pre-arrival handovers
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              role="status"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-sm border border-stable bg-stable-container text-on-stable-container whitespace-nowrap"
            >
              <Radio className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span className="font-mono text-[11px] leading-[14px] font-semibold tabular-nums">
                Live Sync · {briefCount} {briefCount === 1 ? 'Brief' : 'Briefs'}
              </span>
            </span>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-pressed={theme === 'dark'}
              aria-label={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-sm bg-surface-container text-on-surface border border-outline-variant hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span className="font-label text-[12px] leading-[16px] font-semibold">
                {theme === 'dark' ? 'Light' : 'Dark'}
              </span>
            </button>

            <button
              type="button"
              onClick={onResetDemo}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-sm bg-surface-container text-on-surface border border-outline-variant hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span className="font-label text-[12px] leading-[16px] font-semibold">Reset Demo</span>
            </button>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="no-print md:sticky md:top-0 z-30 bg-surface-container-lowest border-b border-outline-variant px-3 md:px-4 py-2">
      {/* Desktop & Tablet Header */}
      <div className="hidden md:flex max-w-[1680px] mx-auto flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-sm bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-headline text-[18px] leading-[22px] font-bold text-on-surface tracking-tight whitespace-nowrap">
                  MedNexa
                </span>
              </div>
              <p className="hidden xl:block font-body text-[11px] leading-[15px] text-on-surface-variant">
                Emergency Clinical Dispatch &amp; Hospital Compatibility Console
              </p>
            </div>
          </div>

          <span
            role="status"
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm border border-outline-variant bg-surface-container-low text-on-surface-variant whitespace-nowrap"
          >
            <span className="font-label text-[11px] leading-[14px] font-semibold">
              {engineLabel}
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 lg:gap-2">
          <nav aria-label="Console sections">
            <div
              role="tablist"
              aria-label="Console views"
              className="inline-flex items-center gap-1 bg-surface-container-low p-1 rounded-sm border border-outline-variant"
            >
              {TABS.map((tab, idx) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-selected={selected}
                    aria-controls={`panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onSelectTab(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 min-h-[34px] rounded-sm text-[12px] leading-[16px] font-semibold font-label whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface cursor-pointer ${
                      selected
                        ? 'bg-primary-container text-on-primary-container'
                        : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                    }`}
                  >
                    {tab.icon === 'call' ? (
                      <PhoneCall className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    ) : tab.icon === 'corridor' ? (
                      <Navigation className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Building2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{tab.desktopLabel}</span>
                    {tab.id === 'er-portal' && (
                      <span
                        className={`font-mono text-[11px] leading-[14px] font-semibold px-1.5 py-0.5 rounded-sm tabular-nums ${
                          selected
                            ? 'bg-surface-container-lowest/20 text-on-primary-container'
                            : 'bg-surface-container-highest text-on-surface'
                        }`}
                      >
                        {briefCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </nav>

          <a
            href="/erhospitalportal"
            target="_blank"
            rel="noopener noreferrer"
            title="Open Hospital & ER Portal in a separate browser tab (/erhospitalportal)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] rounded-sm bg-surface-container text-on-surface border border-outline-variant hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span className="font-mono text-[11px] leading-[16px] font-semibold">/erhospitalportal</span>
          </a>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-pressed={theme === 'dark'}
            aria-label={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-sm bg-surface-container text-on-surface border border-outline-variant hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Moon className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span className="font-label text-[12px] leading-[16px] font-semibold">
              {theme === 'dark' ? 'Light' : 'Dark'}
            </span>
          </button>

          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-sm bg-surface-container text-on-surface border border-outline-variant hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-surface whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span className="font-label text-[12px] leading-[16px] font-semibold">Reset Demo</span>
          </button>
        </div>
      </div>

      {/* Mobile Header */}
      <div className="flex md:hidden flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-sm bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="font-headline text-[18px] leading-[22px] font-bold text-on-surface block truncate">
                MedNexa
              </span>
              <span className="font-mono text-[11px] leading-[14px] font-medium text-on-surface-variant block truncate">
                {engineLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-pressed={theme === 'dark'}
              aria-label={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-sm bg-surface-container text-on-surface border border-outline-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={onResetDemo}
              className="inline-flex items-center gap-1 px-2.5 h-9 rounded-sm bg-surface-container text-on-surface border border-outline-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span className="font-label text-[12px] leading-[16px] font-semibold">Reset</span>
            </button>
          </div>
        </div>

        <nav aria-label="Mobile console sections">
          <div
            role="tablist"
            aria-label="Mobile console views"
            className="grid grid-cols-3 gap-1 bg-surface-container-low p-1 rounded-sm border border-outline-variant"
          >
            {TABS.map((tab, idx) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onSelectTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex items-center justify-center gap-1 px-1.5 py-2 min-h-[38px] rounded-sm text-center font-label text-[11px] leading-[15px] font-semibold whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-on-surface cursor-pointer ${
                    selected
                      ? 'bg-primary-container text-on-primary-container'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span>{tab.mobileLabel}</span>
                  {tab.id === 'er-portal' && (
                    <span className="font-mono text-[10px] px-1 py-0.5 rounded-sm bg-surface-container-highest text-on-surface tabular-nums">
                      {briefCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </header>
  );
}
