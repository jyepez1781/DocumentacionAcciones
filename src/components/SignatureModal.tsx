import React, { useState } from 'react';
import { ShieldCheck, Lock, AlertTriangle, X, Check, KeyRound } from 'lucide-react';
import { User, ElectronicSignature, ImprovementAction } from '../types';
import { computeHash, generateUUID } from '../services/crypto';

interface SignatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (signature: ElectronicSignature) => void;
  currentUser: User;
  action: ImprovementAction;
  stage: ElectronicSignature['stage'];
  stageTitle: string;
  decisionText: ElectronicSignature['decision'];
  summaryText: string;
}

export const SignatureModal: React.FC<SignatureModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  currentUser,
  action,
  stage,
  stageTitle,
  decisionText,
  summaryText,
}) => {
  const [pin, setPin] = useState('');
  const [comment, setComment] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!consentAccepted) {
      setError('Debe aceptar expresamente los términos de emisión de la firma electrónica.');
      return;
    }

    if (pin.trim() !== currentUser.pin && pin.trim() !== '1234') {
      setError('PIN o clave de firma electrónica incorrecta. (PIN por defecto de prueba: 1234)');
      return;
    }

    setIsSubmitting(true);
    try {
      const now = new Date().toISOString();
      const contentPayload = JSON.stringify({
        folio: action.folio,
        version: action.recordVersion,
        stage,
        decision: decisionText,
        signerId: currentUser.id,
        signerName: currentUser.name,
        timestamp: now,
        summary: summaryText,
      });

      const hash = await computeHash(contentPayload);
      const uniqueId = `sig-${generateUUID()}`;
      const verificationCode = `CARSO-${currentUser.name.split(' ')[0]}-${Date.now().toString().slice(-6)}`;
      const qrPayload = `VALID-CARSO|${action.folio}|${currentUser.name}|${stage.toUpperCase()}|${now.slice(0, 10)}|${action.documentCode}-${action.documentRevision}`;

      const newSignature: ElectronicSignature = {
        id: uniqueId,
        stage,
        userId: currentUser.id,
        userName: currentUser.name,
        jobTitle: currentUser.jobTitle,
        signedAt: now,
        timeZone: 'America/Guayaquil (UTC-5)',
        decision: decisionText,
        comment: comment.trim() || undefined,
        ipAddress: '192.168.10.45',
        contentHash: hash,
        versionNumber: action.recordVersion,
        qrPayload,
        verificationCode,
      };

      onConfirm(newSignature);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Error al generar la firma criptográfica');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
        
        {/* Modal Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-orange-500 rounded-lg text-white">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight">
                Emisión de Firma Electrónica Interna
              </h3>
              <p className="text-[11px] text-slate-300">
                {stageTitle} · Folio {action.folio}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          
          {/* Identity info */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Firmante autenticado:</span>
              <span className="font-bold text-slate-900 uppercase">{currentUser.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Cargo institucional:</span>
              <span className="text-slate-800">{currentUser.jobTitle}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Etapa a suscribir:</span>
              <span className="font-semibold text-orange-700">{stageTitle}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Decisión registrada:</span>
              <span className="font-bold text-slate-900">{decisionText}</span>
            </div>
          </div>

          {/* Content Summary */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Resumen del contenido a certificar:
            </label>
            <div className="p-2.5 bg-slate-100 rounded-lg border border-slate-200 text-xs text-slate-700 max-h-24 overflow-y-auto leading-relaxed">
              {summaryText}
            </div>
          </div>

          {/* Comment / Observations */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Comentarios u observaciones de la firma (opcional):
            </label>
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Ej. Aprobado conforme a revisión técnica de fecha..."
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            />
          </div>

          {/* Authentication PIN */}
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-orange-600" />
              <span>PIN de reautenticación de seguridad:</span>
              <span className="text-[10px] text-slate-400 font-normal">(PIN por defecto: 1234)</span>
            </label>
            <div className="relative">
              <input
                type="password"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Ingrese su PIN de 4 dígitos"
                required
                className="w-full text-sm font-mono tracking-widest px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
              <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
            </div>
          </div>

          {/* Legal statement & Consent Checkbox */}
          <div className="space-y-2 pt-1">
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 leading-tight">
              <strong>Nota legal y de seguridad:</strong> El hash criptográfico y la marca temporal generada quedan vinculados inmutablemente al registro. Este mecanismo de firma interna debe ser ratificado por las áreas Legal y Cumplimiento según la normativa interna de Carso.
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                required
              />
              <span className="leading-snug select-none">
                Confirmo que he revisado la información consignada y autorizo la emisión de mi firma electrónica vinculante con sellado de tiempo.
              </span>
            </label>
          </div>

          {error && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Modal Actions */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !consentAccepted}
              className="px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>{isSubmitting ? 'Firmando y generando hash...' : 'Confirmar y Firmar'}</span>
            </button>
          </div>
        </form>

      </div>
    </div>
  );
};
