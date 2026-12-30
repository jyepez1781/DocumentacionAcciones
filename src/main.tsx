import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {db} from './services/db';
import './index.css';

const root = createRoot(document.getElementById('root')!);

async function start() {
  root.render(<p className="p-10 text-center text-sm text-slate-500">Cargando datos…</p>);
  try {
    await db.load();
  } catch (err: any) {
    root.render(
      <div role="alert" className="max-w-md mx-auto mt-24 p-6 bg-white border border-rose-200 rounded-xl shadow-xs text-center space-y-3">
        <h1 className="text-sm font-bold text-slate-900">No se pudieron cargar los datos</h1>
        <p className="text-xs text-slate-600">{err?.message}</p>
        <button
          type="button"
          onClick={start}
          className="px-4 py-2 text-xs font-bold text-white bg-[#1B3B82] rounded-lg cursor-pointer"
        >
          Reintentar
        </button>
      </div>
    );
    return;
  }
  db.startAutoRefresh();
  root.render(<App />);
}

void start();
