import React, { useState } from 'react';
import { KeyRound, Lock, LogOut } from 'lucide-react';
import { api } from '../services/api';
import { SessionInfo } from '../types/state';

const inputClass =
  'w-full text-sm px-3 py-2.5 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[#1B3B82]';
const primaryButtonClass =
  'w-full px-4 py-2.5 text-xs font-bold text-white bg-[#1B3B82] hover:bg-[#152E68] disabled:opacity-50 rounded-lg cursor-pointer transition-colors';

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
}

const Field: React.FC<FieldProps> = ({ label, hint, ...input }) => (
  <label className="block text-xs font-bold text-slate-700 space-y-1">
    <span>{label}</span>
    <input className={inputClass} {...input} />
    {hint && <span className="block text-[11px] font-normal text-slate-500">{hint}</span>}
  </label>
);

const ErrorMessage: React.FC<{ text: string | null }> = ({ text }) =>
  text ? (
    <p role="alert" className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">{text}</p>
  ) : null;

const Page: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({ title, subtitle, children }) => (
  <main className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-4 font-sans">
    <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      <div className="px-6 py-5 bg-[#1B3B82] text-white">
        <div className="text-[10px] font-bold tracking-wider uppercase text-blue-200">
          SGAD · Sistema de Gestión de Acciones Documental
        </div>
        <h1 className="text-base font-bold mt-1">{title}</h1>
        <p className="text-xs text-blue-100 mt-0.5">{subtitle}</p>
      </div>
      <div className="p-6">{children}</div>
    </div>
  </main>
);

/** Ejecuta el envío de un formulario y guarda su estado de error y espera. */
function useSubmit(send: () => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSending) return;
    setError(null);
    setIsSending(true);
    try {
      await send();
    } catch (err: any) {
      setError(err?.message || 'No se pudo completar la operación.');
    } finally {
      setIsSending(false);
    }
  };
  return { error, isSending, onSubmit };
}

export const LoginScreen: React.FC<{ notice?: string; onLogin: (session: SessionInfo) => void }> = ({ notice, onLogin }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { error, isSending, onSubmit } = useSubmit(async () => {
    onLogin(await api<SessionInfo>('POST', '/auth/login', { email, password }));
  });

  return (
    <Page title="Iniciar sesión" subtitle="Ingrese con su cuenta institucional.">
      <form onSubmit={onSubmit} className="space-y-4">
        {notice && !error && (
          <p role="status" className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">{notice}</p>
        )}
        <Field label="Correo institucional" type="email" autoComplete="username" required autoFocus
          value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="Contraseña" type="password" autoComplete="current-password" required
          value={password} onChange={(e) => setPassword(e.target.value)} />
        <ErrorMessage text={error} />
        <button type="submit" disabled={isSending} className={primaryButtonClass}>
          {isSending ? 'Ingresando…' : 'Ingresar'}
        </button>
        <p className="text-[11px] text-slate-500 text-center">
          ¿Olvidó su contraseña? Pida una temporal al administrador del sistema.
        </p>
      </form>
    </Page>
  );
};

/** Cambio de contraseña y PIN. En el primer ingreso la contraseña nueva es obligatoria. */
const CredentialsForm: React.FC<{
  requirePassword: boolean;
  requirePin: boolean;
  onSaved: () => void;
  children?: React.ReactNode;
}> = ({ requirePassword, requirePin, onSaved, children }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [newPin, setNewPin] = useState('');
  const [repeatPin, setRepeatPin] = useState('');
  const { error, isSending, onSubmit } = useSubmit(async () => {
    if (newPassword !== repeatPassword) throw new Error('Las contraseñas nuevas no coinciden.');
    if (newPin !== repeatPin) throw new Error('Los PIN no coinciden.');
    await api('PUT', '/auth/credentials', { currentPassword, newPassword, newPin });
    onSaved();
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label={requirePassword ? 'Contraseña temporal que recibió' : 'Contraseña actual'} type="password"
        autoComplete="current-password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
      <Field label="Contraseña nueva" type="password" autoComplete="new-password" minLength={10} required={requirePassword}
        hint={requirePassword ? 'Al menos 10 caracteres.' : 'Al menos 10 caracteres. Déjela vacía para no cambiarla.'}
        value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
      <Field label="Repita la contraseña nueva" type="password" autoComplete="new-password" required={requirePassword}
        value={repeatPassword} onChange={(e) => setRepeatPassword(e.target.value)} />
      <Field label="PIN de firma" type="password" inputMode="numeric" autoComplete="off" maxLength={8} required={requirePin}
        hint={requirePin ? 'De 4 a 8 dígitos. Se lo pediremos cada vez que firme.' : 'De 4 a 8 dígitos. Déjelo vacío para no cambiarlo.'}
        value={newPin} onChange={(e) => setNewPin(e.target.value)} />
      <Field label="Repita el PIN de firma" type="password" inputMode="numeric" autoComplete="off" maxLength={8} required={requirePin}
        value={repeatPin} onChange={(e) => setRepeatPin(e.target.value)} />
      <ErrorMessage text={error} />
      <button type="submit" disabled={isSending} className={primaryButtonClass}>
        {isSending ? 'Guardando…' : 'Guardar'}
      </button>
      {children}
    </form>
  );
};

export const FirstAccessScreen: React.FC<{ session: SessionInfo; onReady: () => void; onLogout: () => void }> = ({
  session,
  onReady,
  onLogout,
}) => (
  <Page title="Proteja su cuenta" subtitle={session.userName}>
    <CredentialsForm requirePassword requirePin={session.needsPin} onSaved={onReady}>
      <button type="button" onClick={onLogout}
        className="w-full text-xs text-slate-500 hover:text-slate-800 flex items-center justify-center gap-1.5 cursor-pointer">
        <LogOut className="w-3.5 h-3.5" /> Salir
      </button>
    </CredentialsForm>
  </Page>
);

export const AccountModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [isSaved, setIsSaved] = useState(false);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="account-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="w-full max-w-sm bg-white rounded-xl shadow-2xl border border-slate-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <h2 id="account-title" className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#1B3B82]" /> Cambiar contraseña o PIN
        </h2>
        {isSaved ? (
          <>
            <p role="status" className="text-xs text-slate-700">Sus cambios quedaron guardados.</p>
            <button type="button" onClick={onClose} className={primaryButtonClass}>Cerrar</button>
          </>
        ) : (
          <CredentialsForm requirePassword={false} requirePin={false} onSaved={() => setIsSaved(true)}>
            <button type="button" onClick={onClose} className="w-full text-xs text-slate-500 hover:text-slate-800 cursor-pointer">
              Cancelar
            </button>
          </CredentialsForm>
        )}
      </div>
    </div>
  );
};

/** Muestra la contraseña temporal una única vez. */
export const TemporaryPasswordModal: React.FC<{ userName: string; password: string; onClose: () => void }> = ({
  userName,
  password,
  onClose,
}) => (
  <div role="dialog" aria-modal="true" aria-labelledby="temporary-title"
    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
    <div className="w-full max-w-sm bg-white rounded-xl shadow-2xl border border-slate-200 p-6 space-y-4">
      <h2 id="temporary-title" className="text-sm font-bold text-slate-900 flex items-center gap-2">
        <Lock className="w-4 h-4 text-[#1B3B82]" /> Contraseña temporal
      </h2>
      <p className="text-xs text-slate-600">
        Entréguela a <strong>{userName}</strong> por un medio seguro. No se podrá volver a ver. Al entrar deberá
        crear su propia contraseña.
      </p>
      <p className="p-3 text-center font-mono text-base font-bold tracking-wider bg-slate-50 border border-slate-200 rounded-lg select-all">
        {password}
      </p>
      <button type="button" onClick={onClose} className={primaryButtonClass}>Listo, ya la copié</button>
    </div>
  </div>
);
