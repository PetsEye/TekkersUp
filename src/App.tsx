import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { BookOpen, Clock, Dumbbell, Settings, Sparkles, type LucideIcon } from 'lucide-react';
import { getDrill } from './lib/drills';
import { loadConfig, loadSessions, pendingDeletes, setPendingDeletes, type Config } from './lib/storage';
import { useCloudSync } from './lib/useCloudSync';
import { cloudEnabled } from './lib/supabase';
import { NewPasswordScreen } from './screens/NewPassword';
import type { SessionRecord } from './lib/analyzer';
import { FocusScreen } from './screens/Focus';
import { LibraryScreen } from './screens/Library';
import { HistoryScreen } from './screens/History';
import { ConfigScreen } from './screens/Config';
import { SessionScreen } from './screens/Session';
import { ReportScreen } from './screens/Report';
import { BattleScreen } from './screens/Battle';
import { AuthFlow } from './screens/AuthFlow';
import { CoachScreen } from './screens/Coach';
import { currentUser, signOut } from './lib/auth';
import { activatePro, deactivatePro, isPro } from './lib/pro';

type Tab = 'focus' | 'coach' | 'library' | 'history' | 'config';
type View =
  | { kind: 'tab'; tab: Tab }
  | { kind: 'session'; drillId: string; from: Tab }
  | { kind: 'battle' }
  | { kind: 'report'; sessionId: string; from: Tab; fresh?: boolean };

const NAV: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'focus', label: 'Train', icon: Dumbbell },
  { id: 'coach', label: 'Coach', icon: Sparkles },
  { id: 'library', label: 'Library', icon: BookOpen },
  { id: 'history', label: 'Log', icon: Clock },
  { id: 'config', label: 'Settings', icon: Settings },
];

const HOME: View = { kind: 'tab', tab: 'focus' };

function Page({ children }: { children: ReactNode }) {
  return (
    <div className="app">
      <main className="content">{children}</main>
    </div>
  );
}

/**
 * Screen state lives in browser history so the phone's back gesture moves between screens
 * instead of leaving the app.
 */
function useHistoryView(): [View, (next: View, opts?: { replace?: boolean }) => void] {
  const [view, setView] = useState<View>(() => (window.history.state as { view?: View } | null)?.view ?? HOME);

  useEffect(() => {
    if (!(window.history.state as { view?: View } | null)?.view) window.history.replaceState({ view }, '');
    const onPop = (e: PopStateEvent) => setView((e.state as { view?: View } | null)?.view ?? HOME);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navigate = useCallback((next: View, opts?: { replace?: boolean }) => {
    if (opts?.replace) window.history.replaceState({ view: next }, '');
    else window.history.pushState({ view: next }, '');
    setView(next);
    window.scrollTo(0, 0);
  }, []);

  return [view, navigate];
}

export default function App() {
  const [view, navigate] = useHistoryView();
  const [config, setConfig] = useState<Config>(loadConfig);
  const [sessions, setSessions] = useState<SessionRecord[]>(loadSessions);
  const [user, setUser] = useState<string | null>(currentUser);
  const [recovery, setRecovery] = useState(false);
  const [planVersion, setPlanVersion] = useState(0);
  const [pro, setPro] = useState(isPro);

  // Saves to the device and, with cloud accounts on, syncs across devices.
  const { status: syncStatus, syncNow } = useCloudSync({
    sessions,
    config,
    setSessions,
    setConfig,
    onAuth: (email, isRecovery) => {
      setUser(email);
      if (isRecovery) setRecovery(true);
    },
    onPlanChanged: () => setPlanVersion((v) => v + 1),
  });

  if (recovery && user) {
    return (
      <Page>
        <NewPasswordScreen onDone={() => setRecovery(false)} />
      </Page>
    );
  }

  if (!user) {
    return (
      <Page>
        <AuthFlow
          side={config.kickingSide}
          onSideChange={(kickingSide) => setConfig((c) => ({ ...c, kickingSide }))}
          onAuthed={(email) => {
            setUser(email);
            navigate(HOME, { replace: true });
          }}
        />
      </Page>
    );
  }

  const playerName = user.split('@')[0];
  const goTab = (tab: Tab) => navigate({ kind: 'tab', tab });
  const startDrill = (drillId: string, from: Tab) => navigate({ kind: 'session', drillId, from });
  const setVoice = (voiceCues: boolean) => setConfig((c) => ({ ...c, voiceCues }));
  /** Removes sessions here and queues the deletion for the cloud, so other devices drop them too. */
  const removeSessions = (ids: string[]) => {
    if (cloudEnabled) setPendingDeletes([...new Set([...pendingDeletes(), ...ids])]);
    setSessions((prev) => prev.filter((s) => !ids.includes(s.id)));
  };
  const deleteSession = (id: string) => removeSessions([id]);

  if (view.kind === 'session') {
    return (
      <Page>
        <SessionScreen
          key={view.drillId}
          drill={getDrill(view.drillId)}
          side={config.kickingSide}
          playerName={playerName}
          voice={config.voiceCues}
          onVoiceChange={setVoice}
          repTarget={config.repTarget}
          onRepTargetChange={(repTarget) => setConfig((c) => ({ ...c, repTarget }))}
          onExit={() => goTab(view.from)}
          onFinish={(record) => {
            setSessions((prev) => [record, ...prev]);
            // Replace the camera screen so "back" from the report doesn't reopen the camera.
            navigate({ kind: 'report', sessionId: record.id, from: view.from, fresh: true }, { replace: true });
          }}
        />
      </Page>
    );
  }

  if (view.kind === 'battle') {
    return (
      <Page>
        <BattleScreen
          defaultName={playerName}
          side={config.kickingSide}
          voice={config.voiceCues}
          onVoiceChange={setVoice}
          onSave={(records) => setSessions((prev) => [...records, ...prev])}
          onExit={() => goTab('focus')}
        />
      </Page>
    );
  }

  const report = view.kind === 'report' ? sessions.find((s) => s.id === view.sessionId) : undefined;
  if (view.kind === 'report' && report) {
    return (
      <Page>
        <ReportScreen
          session={report}
          sessions={sessions}
          backLabel={view.from === 'history' ? 'Log' : 'Done'}
          announceCoach={!!view.fresh && config.voiceCues}
          onBack={() => goTab(view.from)}
          onRetry={() => startDrill(report.drillId, view.from)}
          onCoach={(note) =>
            setSessions((prev) => prev.map((s) => (s.id === report.id ? { ...s, coach: note } : s)))
          }
          onDelete={() => {
            deleteSession(report.id);
            navigate({ kind: 'tab', tab: view.from }, { replace: true });
          }}
        />
      </Page>
    );
  }

  const tab = view.kind === 'tab' ? view.tab : 'focus';

  return (
    <div className="app">
      <main className="content">
        {tab === 'focus' && (
          <FocusScreen
            sessions={sessions}
            playerName={playerName}
            side={config.kickingSide}
            weeklyGoal={config.weeklyGoal}
            planVersion={planVersion}
            onSideChange={(kickingSide) => setConfig((c) => ({ ...c, kickingSide }))}
            onStart={(drillId) => startDrill(drillId, 'focus')}
            onStartPlanned={(drillId, repTarget) => {
              setConfig((c) => ({ ...c, repTarget }));
              startDrill(drillId, 'focus');
            }}
            onOpenReport={(sessionId) => navigate({ kind: 'report', sessionId, from: 'focus' })}
            onBattle={() => navigate({ kind: 'battle' })}
          />
        )}
        {tab === 'coach' && (
          <CoachScreen
            pro={pro}
            sessions={sessions}
            side={config.kickingSide}
            weeklyGoal={config.weeklyGoal}
            onActivatePro={() => {
              activatePro('preview');
              setPro(true);
            }}
            onStartDrill={(drillId) => startDrill(drillId, 'coach')}
          />
        )}
        {tab === 'library' && <LibraryScreen onStart={(drillId) => startDrill(drillId, 'library')} />}
        {tab === 'history' && (
          <HistoryScreen
            sessions={sessions}
            onOpen={(sessionId) => navigate({ kind: 'report', sessionId, from: 'history' })}
            onStart={() => goTab('focus')}
          />
        )}
        {tab === 'config' && (
          <ConfigScreen
            config={config}
            onChange={setConfig}
            onClear={() => removeSessions(sessions.map((s) => s.id))}
            sessionCount={sessions.length}
            email={user}
            sync={syncStatus}
            onSyncNow={() => void syncNow()}
            pro={pro}
            onOpenCoach={() => goTab('coach')}
            onDeactivatePro={() => {
              deactivatePro();
              setPro(false);
            }}
            onSignOut={() => {
              void signOut();
              setUser(null);
              navigate(HOME, { replace: true });
            }}
          />
        )}
      </main>

      <nav className="bottom-nav">
        {NAV.map((item) => (
          <button
            key={item.id}
            className={`nav-item${tab === item.id ? ' active' : ''}`}
            aria-current={tab === item.id ? 'page' : undefined}
            onClick={() => (tab === item.id ? window.scrollTo({ top: 0, behavior: 'smooth' }) : goTab(item.id))}
          >
            <item.icon size={22} strokeWidth={2} />
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
