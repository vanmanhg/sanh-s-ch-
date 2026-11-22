import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { FirebaseAuthProvider } from './context/FirebaseAuthContext';
import { Plant } from './types';
import { Header } from './components/Header';
import { Navigation } from './components/Navigation';
import { MyGardenView } from './components/MyGardenView';
import { PlantIdentifyView } from './components/PlantIdentifyView';
import { DiseaseDiagnosisView } from './components/DiseaseDiagnosisView';
import { ChatbotView } from './components/ChatbotView';
import { WeatherView } from './components/WeatherView';
import { CommunityView } from './components/CommunityView';
import { SeedExchangeView } from './components/SeedExchangeView';
import { MarketView } from './components/MarketView';
import { MarketPriceView } from './components/MarketPriceView';
import { AgriMapView } from './components/AgriMapView';
import { FinancePriceView } from './components/FinancePriceView';
import { LibraryGuidesView } from './components/LibraryGuidesView';
import { ServicesView } from './components/ServicesView';
import { AutoCarePlannerView } from './components/AutoCarePlannerView';
import { ARGardenOverlayView } from './components/ARGardenOverlayView';
import { GrowthJournalView } from './components/GrowthJournalView';
import { GoogleDriveView } from './components/GoogleDriveView';
import { GmailView } from './components/GmailView';
import { GoogleDocsView } from './components/GoogleDocsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SmartIrrigationAlertBanner } from './components/SmartIrrigationAlertBanner';
import { WeatherPestEarlyWarningBanner } from './components/WeatherPestEarlyWarningBanner';
import { AdverseWeatherAlertBanner } from './components/AdverseWeatherAlertBanner';
import {
  Flower2,
  ScanLine,
  Stethoscope,
  CalendarClock,
  TrendingUp,
  WifiOff
} from 'lucide-react';

const MainApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam) return tabParam;
    }
    return 'garden';
  });
  const [chatInitialPrompt, setChatInitialPrompt] = useState<string | undefined>(undefined);
  const [arInitialPlantName, setArInitialPlantName] = useState<string | undefined>(undefined);
  const [expertInitialTab, setExpertInitialTab] = useState<'dm' | 'qa' | 'experts' | 'booking'>('dm');
  const [expertPreselectedPlant, setExpertPreselectedPlant] = useState<Plant | null>(null);
  const [journalInitialPlantId, setJournalInitialPlantId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('plantId');
    }
    return null;
  });
  const [journalScanNonce, setJournalScanNonce] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('plantId') ? 1 : 0;
    }
    return 0;
  });
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState<boolean>(false);
  const { isOffline, t } = useApp();

  React.useEffect(() => {
    const handleQuota = () => setGmpQuotaExceeded(true);
    const handleSwNavigate = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: string }>).detail;
      if (detail?.tab) {
        setActiveTab(detail.tab);
      }
    };
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    window.addEventListener('nongtro-navigate-tab', handleSwNavigate);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', handleQuota);
      window.removeEventListener('nongtro-navigate-tab', handleSwNavigate);
    };
  }, []);

  const handleAskChatbotAboutDisease = (prompt?: string) => {
    setChatInitialPrompt(prompt);
    setActiveTab('chatbot');
  };

  const handleLaunchAR = (plantName?: string) => {
    setArInitialPlantName(plantName);
    setActiveTab('ar');
  };

  const handleAskExpertForPlant = (plant: Plant) => {
    setExpertPreselectedPlant(plant);
    setExpertInitialTab('dm');
    setActiveTab('services');
  };

  const handleOpenGrowthJournal = (plantId?: string, fromQr?: boolean) => {
    setJournalInitialPlantId(plantId || null);
    if (fromQr && plantId) {
      setJournalScanNonce(prev => prev + 1);
    }
    setActiveTab('journal');
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex flex-col font-sans transition-colors duration-200">
      {/* Google Maps Platform Quota Banner */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 dark:bg-amber-950/80 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 dark:text-amber-100 hover:text-amber-800 dark:hover:text-white"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Header */}
      <Header activeTab={activeTab} setActiveTab={setActiveTab} />

      {/* Main Tab Navigation */}
      <Navigation activeTab={activeTab} setActiveTab={setActiveTab} />

      {/* Real-time Adverse Weather Alert & Push Notification Banner + Direct Toast */}
      <AdverseWeatherAlertBanner onNavigateToWeather={() => setActiveTab('weather')} />

      {/* Real-time Soil Moisture & Weather Smart Irrigation Banner */}
      <SmartIrrigationAlertBanner />

      {/* Early Warning Weather-Based Pest & Disease Push Notification Banner */}
      <WeatherPestEarlyWarningBanner
        onAskChatbot={handleAskChatbotAboutDisease}
        onNavigateToDiagnosis={() => setActiveTab('diagnosis')}
      />

      {/* Offline Alert Strip if network disconnected */}
      {isOffline && (
        <div className="bg-amber-500 text-amber-950 px-4 py-1 text-xs font-bold text-center flex items-center justify-center gap-1.5 shadow-inner">
          <WifiOff className="w-3.5 h-3.5" />
          <span>{t('offlineMode')}: {t('offlineDesc')}</span>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 pb-16 sm:pb-8">
        {activeTab === 'garden' && (
          <MyGardenView
            onGoToIdentify={() => setActiveTab('identify')}
            onNavigateToCommunity={() => setActiveTab('community')}
            onLaunchAR={handleLaunchAR}
            onAskExpert={handleAskExpertForPlant}
            onOpenJournal={handleOpenGrowthJournal}
          />
        )}
        {activeTab === 'journal' && (
          <GrowthJournalView
            initialPlantId={journalInitialPlantId}
            scanNonce={journalScanNonce}
            onClearInitialPlantId={() => setJournalInitialPlantId(null)}
          />
        )}
        {activeTab === 'ar' && (
          <ARGardenOverlayView
            initialPlantName={arInitialPlantName}
            onBackToGarden={() => setActiveTab('garden')}
          />
        )}
        {activeTab === 'care-planner' && (
          <AutoCarePlannerView />
        )}
        {activeTab === 'identify' && (
          <PlantIdentifyView onAddedToGarden={() => setActiveTab('garden')} />
        )}
        {activeTab === 'diagnosis' && (
          <DiseaseDiagnosisView
            onGoToChatbot={handleAskChatbotAboutDisease}
            onGoToLibrary={() => setActiveTab('library')}
          />
        )}
        {activeTab === 'chatbot' && (
          <ChatbotView initialPrompt={chatInitialPrompt} />
        )}
        {activeTab === 'weather' && (
          <WeatherView onNavigateToDiagnosis={() => setActiveTab('diagnosis')} />
        )}
        {activeTab === 'community' && (
          <CommunityView />
        )}
        {activeTab === 'seeds' && (
          <SeedExchangeView />
        )}
        {activeTab === 'market' && (
          <MarketView />
        )}
        {activeTab === 'market-prices' && (
          <MarketPriceView />
        )}
        {activeTab === 'map' && (
          <AgriMapView />
        )}
        {activeTab === 'finance' && (
          <FinancePriceView />
        )}
        {activeTab === 'library' && (
          <LibraryGuidesView onGoToDiagnosis={() => setActiveTab('diagnosis')} />
        )}
        {activeTab === 'services' && (
          <ServicesView
            initialSubTab={expertInitialTab}
            preselectedPlant={expertPreselectedPlant}
            onClearPreselectedPlant={() => setExpertPreselectedPlant(null)}
          />
        )}
        {activeTab === 'drive' && <GoogleDriveView />}
        {activeTab === 'gmail' && <GmailView />}
        {activeTab === 'docs' && <GoogleDocsView />}
      </main>

      {/* Mobile Bottom Quick Navigation Bar */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800 px-2 py-1.5 flex items-center justify-around shadow-lg">
        <button
          onClick={() => setActiveTab('garden')}
          className={`flex flex-col items-center gap-0.5 p-1 rounded-xl cursor-pointer ${
            activeTab === 'garden' ? 'text-emerald-600 font-bold' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Flower2 className="w-5 h-5" />
          <span className="text-[10px] truncate max-w-[60px]">{t('navGarden')}</span>
        </button>

        <button
          onClick={() => setActiveTab('care-planner')}
          className={`flex flex-col items-center gap-0.5 p-1 rounded-xl cursor-pointer ${
            activeTab === 'care-planner' ? 'text-emerald-600 font-bold' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <CalendarClock className="w-5 h-5" />
          <span className="text-[10px] truncate max-w-[60px]">{t('navCarePlanner')}</span>
        </button>

        <button
          onClick={() => setActiveTab('identify')}
          className={`flex flex-col items-center gap-0.5 p-1 rounded-xl cursor-pointer ${
            activeTab === 'identify' ? 'text-emerald-600 font-bold' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <ScanLine className="w-5 h-5" />
          <span className="text-[10px] truncate max-w-[60px]">{t('navIdentify')}</span>
        </button>

        <button
          onClick={() => setActiveTab('diagnosis')}
          className={`flex flex-col items-center gap-0.5 p-1 rounded-xl cursor-pointer ${
            activeTab === 'diagnosis' ? 'text-rose-600 font-bold' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Stethoscope className="w-5 h-5" />
          <span className="text-[10px] truncate max-w-[60px]">{t('navDiagnosis')}</span>
        </button>

        <button
          onClick={() => setActiveTab('market-prices')}
          className={`flex flex-col items-center gap-0.5 p-1 rounded-xl cursor-pointer ${
            activeTab === 'market-prices' ? 'text-emerald-600 font-bold' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <TrendingUp className="w-5 h-5" />
          <span className="text-[10px] truncate max-w-[60px]">{t('navMarketPrices')}</span>
        </button>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseAuthProvider>
        <AppProvider>
          <MainApp />
        </AppProvider>
      </FirebaseAuthProvider>
    </ErrorBoundary>
  );
}
