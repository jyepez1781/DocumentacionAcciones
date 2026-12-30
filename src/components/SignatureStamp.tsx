import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ShieldCheck, CheckCircle2 } from 'lucide-react';
import { ElectronicSignature } from '../types';

interface SignatureStampProps {
  signature?: ElectronicSignature;
  signerName?: string;
  stageName?: string;
  showSecurityBadge?: boolean;
  className?: string;
}

export const SignatureStamp: React.FC<SignatureStampProps> = ({
  signature,
  signerName,
  stageName,
  showSecurityBadge = true,
  className = '',
}) => {
  const [qrUrl, setQrUrl] = useState<string>('');

  const nameToDisplay = signature?.userName || signerName || 'Firma Electrónica';
  const qrData = signature
    ? signature.qrPayload || `CARSO|VERIFICACION|${nameToDisplay}|${signature.signedAt}`
    : '';

  useEffect(() => {
    if (!qrData) return;
    let isMounted = true;
    QRCode.toDataURL(qrData, {
      width: 110,
      margin: 1,
      color: {
        dark: '#1e293b',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (isMounted) setQrUrl(url);
      })
      .catch((err) => {
        console.error('Error rendering QR', err);
      });
    return () => {
      isMounted = false;
    };
  }, [qrData]);

  // Sin firma no se muestra sello ni QR: el documento parecería firmado.
  if (!signature) {
    return (
      <div className={`p-2 text-[10px] italic text-slate-500 ${className}`}>Pendiente de firma</div>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-2.5 p-2 bg-white border border-slate-300 rounded shadow-xs print:border-slate-800 ${className}`}
      title={signature ? `Firmado: ${signature.signedAt} | Hash: ${signature.contentHash.slice(0, 16)}...` : undefined}
    >
      {/* QR Code Container */}
      <div className="shrink-0 w-16 h-16 bg-slate-50 border border-slate-200 flex items-center justify-center p-0.5">
        {qrUrl ? (
          <img
            src={qrUrl}
            alt={`QR ${nameToDisplay}`}
            className="w-full h-full object-contain"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full bg-slate-200 animate-pulse" />
        )}
      </div>

      {/* Signature Details / Official Legal Stamp Text */}
      <div className="text-[10px] leading-tight text-slate-800 flex flex-col justify-center min-w-[130px]">
        <div className="text-[8px] text-slate-500 font-mono tracking-tighter uppercase mb-0.5">
          Validez en FirmaEC / SGAD
        </div>
        <div className="text-[9px] text-slate-600 font-medium">
          Firmado electrónicamente por:
        </div>
        <div className="font-bold text-slate-900 uppercase tracking-tight text-[11px] my-0.5">
          {nameToDisplay}
        </div>
        {signature?.jobTitle && (
          <div className="text-[8px] text-slate-500 truncate max-w-[170px]">
            {signature.jobTitle}
          </div>
        )}

        {showSecurityBadge && (
          <div className="mt-1 flex items-center gap-1 text-[8px] text-emerald-800 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 w-fit">
            <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
            <span>Time Stamping Security Data</span>
          </div>
        )}

        {signature?.signedAt && (
          <div className="text-[8px] text-slate-400 font-mono mt-0.5">
            {new Date(signature.signedAt).toLocaleDateString('es-EC', {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        )}
      </div>
    </div>
  );
};
