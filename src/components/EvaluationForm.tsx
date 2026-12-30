import React, { useState } from 'react';
import { EffectivenessEvaluation, EffectivenessResult, User } from '../types';
import { FormatId } from '../services/actionFormats';
import { Field, SelectField, YesNoField } from './FormFields';

interface EvaluationFormProps {
  format: FormatId;
  currentUser: User;
  onRegister: (evaluation: EffectivenessEvaluation) => void;
}

/** Evaluación final. Al registrarla queda lista para la firma de quien verifica. */
export const EvaluationForm: React.FC<EvaluationFormProps> = ({ format, currentUser, onRegister }) => {
  const isCorrective = format === 'correctiva';
  const [description, setDescription] = useState('');
  const [result, setResult] = useState<EffectivenessResult | ''>('');
  const [isClosed, setIsClosed] = useState<boolean | null>(null);
  const [indicators, setIndicators] = useState('');
  const [expected, setExpected] = useState('');
  const [obtained, setObtained] = useState('');
  const [evidence, setEvidence] = useState('');
  const isComplete = result !== '' && (isCorrective ? isClosed !== null : description.trim() !== '');

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (result === '' || !isComplete) return;
        onRegister({
          description: description.trim(),
          result,
          evaluatedIndicators: indicators.trim(),
          expectedValue: expected.trim(),
          obtainedValue: obtained.trim(),
          evidencesSummary: evidence.trim(),
          evaluationDate: new Date().toLocaleDateString('es-EC'),
          verifierName: currentUser.name,
          complementaryActionRequired: result !== 'Efectiva',
          nonConformityClosed: isClosed ?? undefined,
        });
      }}
    >
      {isCorrective ? (
        <div className="flex flex-wrap gap-10">
          <YesNoField
            label="Efectiva" value={result === '' ? null : result === 'Efectiva'}
            onChange={(yes) => setResult(yes ? 'Efectiva' : 'No efectiva')}
          />
          <YesNoField label="No conformidad cerrada" value={isClosed} onChange={setIsClosed} />
        </div>
      ) : (
        <SelectField label="Resultado" required value={result} onChange={(v) => setResult(v as EffectivenessResult)}>
          <option value="">Elija el resultado</option>
          <option value="Efectiva">Efectiva</option>
          <option value="Parcialmente efectiva">Parcialmente efectiva</option>
          <option value="No efectiva">No efectiva</option>
        </SelectField>
      )}
      <Field
        label={isCorrective ? 'Observaciones' : 'Evaluación'} required={!isCorrective} rows={3}
        value={description} onChange={setDescription}
      />
      {format === 'mejora' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Indicadores evaluados" value={indicators} onChange={setIndicators} />
          <Field label="Valor esperado" value={expected} onChange={setExpected} />
          <Field label="Valor obtenido" value={obtained} onChange={setObtained} />
        </div>
      )}
      <Field label="Evidencia: nombre o enlace del documento" value={evidence} onChange={setEvidence} />
      <button
        type="submit" disabled={!isComplete}
        className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg shadow-xs cursor-pointer disabled:cursor-not-allowed"
      >
        Registrar evaluación
      </button>
    </form>
  );
};
