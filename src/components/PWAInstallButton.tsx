import React, { useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [activeTab, setActiveTab] = useState<'iphone' | 'android'>(() =>
    isIOS ? 'iphone' : 'android'
  );

  // Automatically hide when already launched as an installed app on iPhone or Android
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setActiveTab(isIOS ? 'iphone' : 'android');
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Install NamazRoute on iPhone or Android"
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
        <span>Install App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-install-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile grab handle */}
            <div className="mb-3 flex justify-center sm:hidden">
              <span className="h-1.5 w-10 rounded-full bg-slate-300" aria-hidden="true" />
            </div>

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shrink-0">
                  <Smartphone className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="mobile-install-title" className="text-base font-bold text-slate-900">
                    Install NamazRoute
                  </h3>
                  <p className="text-xs text-slate-500">
                    Full-screen mobile app for iPhone &amp; Android
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Platform Switcher: Android vs iPhone */}
            <div
              className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
              role="tablist"
              aria-label="Choose mobile platform"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'android'}
                onClick={() => setActiveTab('android')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'android'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Android (Chrome)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'iphone'}
                onClick={() => setActiveTab('iphone')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'iphone'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                iPhone / iPad (Safari)
              </button>
            </div>

            {activeTab === 'android' ? (
              <div className="mt-4 space-y-3">
                {isInstallable ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await install();
                      if (ok) setShowGuide(false);
                    }}
                    className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Install Now on Android</span>
                  </button>
                ) : (
                  <ol className="space-y-2.5 text-sm text-slate-600">
                    <li className="flex items-start gap-2.5">
                      <span className="font-mono-tabular mt-0.5 text-xs font-bold text-emerald-700">1.</span>
                      <span>
                        Open this link in <strong className="text-slate-900">Google Chrome</strong> on your Android phone.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="font-mono-tabular mt-0.5 text-xs font-bold text-emerald-700">2.</span>
                      <span>
                        Tap the menu icon <MoreVertical className="inline h-4 w-4 text-slate-800" /> in the top-right corner.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="font-mono-tabular mt-0.5 text-xs font-bold text-emerald-700">3.</span>
                      <span>
                        Tap <strong className="text-slate-900">Install app</strong> (or <strong className="text-slate-900">Add to Home screen</strong>).
                      </span>
                    </li>
                  </ol>
                )}
              </div>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular mt-0.5 text-xs font-bold text-emerald-700">1.</span>
                  <span>
                    Open this link in <strong className="text-slate-900">Safari</strong> on your iPhone.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular mt-0.5 text-xs font-bold text-emerald-700">2.</span>
                  <span>
                    Tap the <strong className="text-slate-900 inline-flex items-center gap-1"><Share className="inline h-3.5 w-3.5" /> Share</strong> button at the bottom of Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular mt-0.5 text-xs font-bold text-emerald-700">3.</span>
                  <span>
                    Scroll down and tap <strong className="text-slate-900 inline-flex items-center gap-1"><PlusSquare className="inline h-3.5 w-3.5" /> Add to Home Screen</strong>, then tap <strong className="text-slate-900">Add</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 min-h-[44px] w-full rounded-xl bg-slate-100 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-200 transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
