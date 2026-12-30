import {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AccountModal, FirstAccessScreen, LoginScreen} from './components/AuthScreens';
import {ApiError, api} from './services/api';
import {db} from './services/db';
import {SessionInfo} from './types/state';
import './index.css';

type Screen =
  | {name: 'loading'}
  | {name: 'login'; notice?: string}
  | {name: 'first-access'; session: SessionInfo}
  | {name: 'app'}
  | {name: 'error'; message: string};

let isRefreshing = false;

function Root() {
  const [screen, setScreen] = useState<Screen>({name: 'loading'});
  const [isAccountOpen, setIsAccountOpen] = useState(false);

  const openSession = async (known?: SessionInfo) => {
    setScreen({name: 'loading'});
    try {
      const session = known ?? await api<SessionInfo>('GET', '/auth/session');
      if (session.setupRequired) {
        setScreen({name: 'first-access', session});
        return;
      }
      await db.load();
      if (!isRefreshing) {
        isRefreshing = true;
        db.startAutoRefresh();
      }
      setScreen({name: 'app'});
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 401) setScreen({name: 'login'});
      else setScreen({name: 'error', message: err?.message});
    }
  };

  // Al recargar la página no queda en memoria ningún dato de la sesión anterior.
  const logout = async () => {
    try {
      await api('POST', '/auth/logout', {});
    } catch (err: any) {
      if (!(err instanceof ApiError && err.status === 401)) {
        window.alert(`No se pudo cerrar la sesión: ${err?.message}`);
        return;
      }
    }
    window.location.reload();
  };

  useEffect(() => {
    db.onSessionEnd(() => {
      setIsAccountOpen(false);
      setScreen((current) =>
        current.name === 'app' ? {name: 'login', notice: 'Su sesión terminó. Ingrese de nuevo para continuar.'} : current);
    });
    void openSession();
  }, []);

  switch (screen.name) {
    case 'loading':
      return <p className="p-10 text-center text-sm text-slate-500">Cargando datos…</p>;
    case 'login':
      return <LoginScreen notice={screen.notice} onLogin={(session) => void openSession(session)} />;
    case 'first-access':
      return <FirstAccessScreen session={screen.session} onReady={() => void openSession()} onLogout={logout} />;
    case 'error':
      return (
        <div role="alert" className="max-w-md mx-auto mt-24 p-6 bg-white border border-rose-200 rounded-xl shadow-xs text-center space-y-3">
          <h1 className="text-sm font-bold text-slate-900">No se pudieron cargar los datos</h1>
          <p className="text-xs text-slate-600">{screen.message}</p>
          <button
            type="button"
            onClick={() => void openSession()}
            className="px-4 py-2 text-xs font-bold text-white bg-[#1B3B82] rounded-lg cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      );
    case 'app':
      return (
        <>
          <App onOpenAccount={() => setIsAccountOpen(true)} onLogout={logout} />
          {isAccountOpen && <AccountModal onClose={() => setIsAccountOpen(false)} />}
        </>
      );
  }
}

createRoot(document.getElementById('root')!).render(<Root />);
