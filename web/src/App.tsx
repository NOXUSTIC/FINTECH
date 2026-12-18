import React, { useEffect, useState } from 'react';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import { AppUser, auth } from './services/auth';
import { Store } from './services/store';
import { UserData } from './types/finance';
import { TopBar } from './components/common/TopBar';
import { BottomNav } from './components/common/BottomNav';
import { FooterDisclaimer } from './components/common/FooterDisclaimer';
import { PinPadModal } from './components/common/PinPadModal';
import { Toasts } from './components/common/Toasts';
import { Spinner, Button } from './components/common/ui';
import { HomeScreen } from './components/home/HomeScreen';
import { ActivityScreen } from './components/activity/ActivityScreen';
import { PurchaseCheckScreen } from './components/check/PurchaseCheckScreen';
import { InsightsScreen } from './components/insights/InsightsScreen';
import { AgentScreen } from './components/agent/AgentScreen';
import { SettingsScreen } from './components/settings/SettingsScreen';
import { SecurityScreen } from './components/security/SecurityScreen';
import { ImportModal } from './components/import/ImportModal';
import { OnboardingScreen } from './components/onboarding/OnboardingScreen';
import { AuthScreen } from './components/auth/AuthScreen';

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex justify-center selection:bg-teal-800 selection:text-white transition-colors">
    <div className="w-full max-w-md min-h-screen bg-slate-50 dark:bg-slate-950 border-x border-slate-200/80 dark:border-slate-800/80 flex flex-col shadow-xl relative">
      {children}
    </div>
  </div>
);

const MainApp: React.FC = () => {
  const { activeTab, data } = useFinance();
  if (!data.profile.onboarded) {
    return (
      <Shell>
        <OnboardingScreen />
        <Toasts />
      </Shell>
    );
  }
  return (
    <Shell>
      <TopBar />
      <main className="flex-1 p-4 overflow-x-hidden">
        {activeTab === 'home' && <HomeScreen />}
        {activeTab === 'activity' && <ActivityScreen />}
        {activeTab === 'check' && <PurchaseCheckScreen />}
        {activeTab === 'insights' && <InsightsScreen />}
        {activeTab === 'agent' && <AgentScreen />}
        {activeTab === 'settings' && <SettingsScreen />}
        {activeTab === 'security' && <SecurityScreen />}
      </main>
      <FooterDisclaimer />
      <BottomNav />
      <ImportModal />
      <PinPadModal />
      <Toasts />
    </Shell>
  );
};

type Session =
  | { state: 'loading' }
  | { state: 'signed_out' }
  | { state: 'recovery' }
  | { state: 'error'; message: string }
  | { state: 'ready'; user: AppUser; store: Store; data: UserData };

export default function App() {
  const [session, setSession] = useState<Session>({ state: 'loading' });

  useEffect(() => {
    // Apply the saved theme before the main app mounts (sign-in screen included).
    try {
      const v = localStorage.getItem('proact:dark');
      const dark = v ? v === '1' : window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      document.documentElement.classList.toggle('dark', !!dark);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let currentId: string | null = null;

    const open = async (user: AppUser | null) => {
      if (!user) {
        currentId = null;
        return setSession({ state: 'signed_out' });
      }
      if (user.id === currentId) return;
      currentId = user.id;
      setSession({ state: 'loading' });
      try {
        const store = auth.storeFor(user);
        const data = await store.load();
        if (!cancelled) setSession({ state: 'ready', user, store, data });
      } catch (e) {
        currentId = null;
        if (!cancelled) setSession({ state: 'error', message: (e as Error).message });
      }
    };

    // While a password-reset link is being handled, stay on the "new password" form
    // even though Supabase also reports the user as signed in.
    let recovering = /type=recovery/.test(window.location.hash);
    const unsub = auth.onChange((event, user) => {
      if (event === 'password_recovery') {
        recovering = true;
        setSession({ state: 'recovery' });
      } else if (!recovering || event === 'signed_out') open(user);
    });
    auth.getUser().then((u) => {
      if (!cancelled && !recovering) open(u);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  if (session.state === 'loading')
    return (
      <Shell>
        <div className="flex-1 flex items-center justify-center">
          <Spinner label="Loading your finances…" />
        </div>
      </Shell>
    );
  if (session.state === 'signed_out' || session.state === 'recovery')
    return (
      <Shell>
        <AuthScreen recovery={session.state === 'recovery'} onRecovered={() => window.location.reload()} />
      </Shell>
    );
  if (session.state === 'error')
    return (
      <Shell>
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <p className="text-sm font-semibold">Could not load your data</p>
          <p className="text-xs text-slate-500 break-words max-w-xs">{session.message}</p>
          <p className="text-xs text-slate-500 max-w-xs">If this is a new Supabase project, run supabase/schema.sql in its SQL editor first.</p>
          <div className="flex gap-2">
            <Button onClick={() => window.location.reload()}>Retry</Button>
            <Button variant="secondary" onClick={() => auth.signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </Shell>
    );

  return (
    <FinanceProvider key={session.user.id} user={session.user} store={session.store} initial={session.data}>
      <MainApp />
    </FinanceProvider>
  );
}
