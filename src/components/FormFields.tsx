import React from 'react';

const CONTROL = 'w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500';

/** Bloque del formato, con el título en la franja amarilla. */
export const FormatSection: React.FC<{ title: string; aside?: React.ReactNode; children: React.ReactNode }> = ({
  title, aside, children,
}) => (
  <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
    <div className="bg-[#FEF08A] px-4 py-2.5 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xs font-black text-slate-900 uppercase">{title}</h2>
      {aside && <div className="text-xs font-bold text-slate-800">{aside}</div>}
    </div>
    <div className="p-5 space-y-4">{children}</div>
  </section>
);

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  type?: 'text' | 'date';
  /** Con filas se muestra como texto largo. */
  rows?: number;
  list?: string;
}

export const Field: React.FC<FieldProps> = ({ label, value, onChange, required, placeholder, type = 'text', rows, list }) => (
  <label className="block text-xs font-semibold text-slate-700">
    <span className="block mb-1">{label}{required && ' *'}</span>
    {rows ? (
      <textarea
        rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)}
        className={`${CONTROL} font-normal leading-relaxed`}
      />
    ) : (
      <input
        type={type} value={value} placeholder={placeholder} list={list} onChange={(e) => onChange(e.target.value)}
        className={`${CONTROL} font-normal`}
      />
    )}
  </label>
);

interface SelectFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  children: React.ReactNode;
}

export const SelectField: React.FC<SelectFieldProps> = ({ label, value, onChange, required, children }) => (
  <label className="block text-xs font-semibold text-slate-700">
    <span className="block mb-1">{label}{required && ' *'}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${CONTROL} font-normal`}>
      {children}
    </select>
  </label>
);

/** Casillas Sí / No de los formatos. `null` mientras no se elige. */
export const YesNoField: React.FC<{ label: string; value: boolean | null; onChange: (value: boolean) => void }> = ({
  label, value, onChange,
}) => {
  const name = React.useId();
  return (
    <fieldset className="text-xs">
      <legend className="font-semibold text-slate-700 mb-1">{label} *</legend>
      <div className="flex gap-5">
        {[true, false].map((option) => (
          <label key={String(option)} className="flex items-center gap-1.5 font-bold text-slate-900 cursor-pointer">
            <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />
            {option ? 'SÍ' : 'NO'}
          </label>
        ))}
      </div>
    </fieldset>
  );
};

/** Texto ya registrado. Conserva los saltos de línea. */
export const ReadValue: React.FC<{ label?: string; value?: string }> = ({ label, value }) => (
  <div className="text-xs">
    {label && <div className="font-bold text-slate-700 mb-1">{label}</div>}
    <p className={`whitespace-pre-wrap leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200 ${value ? 'text-slate-800' : 'text-slate-400 italic'}`}>
      {value || 'Sin registrar'}
    </p>
  </div>
);
