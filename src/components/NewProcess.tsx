import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { db } from '../services/db';

interface NewProcessProps {
  /** Muestra el campo desde el inicio, para quien aún no tiene procesos. */
  startOpen?: boolean;
  onCreate: (name: string) => void;
}

/** Crea un proceso en la lista de la persona que está registrando la acción. */
export const NewProcess: React.FC<NewProcessProps> = ({ startOpen = false, onCreate }) => {
  const [isOpen, setIsOpen] = useState(startOpen);
  const [name, setName] = useState('');

  const handleCreate = () => {
    if (!name.trim()) return;
    onCreate(db.createProcess(name));
    setName('');
    setIsOpen(false);
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:underline cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Crear proceso</span>
      </button>
    );
  }

  return (
    <div className="mt-1.5 flex gap-1.5 max-w-md">
      <input
        type="text"
        autoFocus={!startOpen}
        maxLength={255}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); handleCreate(); }
          if (e.key === 'Escape') setIsOpen(false);
        }}
        placeholder="Nombre del proceso"
        aria-label="Nombre del proceso nuevo"
        className="flex-1 min-w-0 text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
      />
      <button
        type="button"
        onClick={handleCreate}
        disabled={!name.trim()}
        className="px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg cursor-pointer"
      >
        Crear
      </button>
    </div>
  );
};
