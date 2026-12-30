import React, { useState } from 'react';
import {
  ImprovementAction,
  User,
  BenefitItem,
  BenefitType,
  ActionTypeId
} from '../types';
import { db } from '../services/db';
import { generateUUID } from '../services/crypto';
import { getActionTypeBadgeClasses, getActionTypeCardBorderActive } from '../services/actionTypeUtils';
import { FormatData, formatData, formatOfType } from '../services/actionFormats';
import { Field, FormatSection, SelectField, YesNoField } from './FormFields';
import { NewProcess } from './NewProcess';
import { FilePlus2, ArrowLeft, Save, Trash2, Layers, AlertCircle } from 'lucide-react';

interface ActionFormProps {
  currentUser: User;
  initialActionType?: ActionTypeId;
  /** Borrador o acción devuelta que se va a corregir. Sin ella, se crea una nueva. */
  actionToEdit?: ImprovementAction;
  onCancel: () => void;
  onSaveAction: (action: ImprovementAction) => void;
}

const longDate = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' });
const today = () => new Date().toLocaleDateString('en-CA');

export const ActionForm: React.FC<ActionFormProps> = ({
  currentUser,
  initialActionType,
  actionToEdit,
  onCancel,
  onSaveAction,
}) => {
  const ownProcesses = db.getProcesses();
  const areas = db.getAreas().filter((a) => a.isActive);
  const sites = db.getSites().filter((s) => s.isActive || s.name === actionToEdit?.site);
  const benefitTypes = db.getBenefitTypes().filter((b) => b.isActive);
  const actionTypes = db.getActionTypes().filter((t) => t.isActive);
  const signers = db.getUsers().filter((u) => db.canBeAskedToSign(u, 'auditado'));
  const docInfo = db.getDocumentInfo();
  const folioConfig = db.getFolioConfig();

  const userAreaInfo = db.getUserAreaInfo(currentUser);
  const defaultAreaCode =
    areas.find((a) => a.code === userAreaInfo.code)?.code || areas[0]?.code || 'SI';

  // Basic info state
  const [selectedActionType, setSelectedActionType] = useState<ActionTypeId>(
    (actionToEdit && db.getActionTypeMeta(actionToEdit).id)
      || (initialActionType && actionTypes.some((t) => t.id === initialActionType)
        ? initialActionType
        : actionTypes[0]?.id) || 'mejora'
  );
  const selectedTypeMeta = db.getActionTypeMeta(selectedActionType);
  const format = formatOfType(selectedTypeMeta.id);
  const effectiveDocCode = actionToEdit?.documentCode
    ?? (selectedTypeMeta.id === 'mejora' ? docInfo.documentCode : selectedTypeMeta.documentCode || docInfo.documentCode);
  const effectiveDocRevision = actionToEdit?.documentRevision
    ?? (selectedTypeMeta.id === 'mejora' ? docInfo.documentRevision : selectedTypeMeta.documentRevision || docInfo.documentRevision);

  const [title, setTitle] = useState(actionToEdit?.title ?? '');
  const [selectedCountry, setSelectedCountry] = useState(actionToEdit?.country || currentUser.country || folioConfig.countryCode || 'ECU');
  const [selectedProcess, setSelectedProcess] = useState(actionToEdit?.process ?? '');
  const [otherProcesses, setOtherProcesses] = useState<string[]>(
    (actionToEdit?.section1.relatedProcesses ?? []).filter((p) => p !== actionToEdit?.process));
  // Los propios, más los que ya tiene la acción aunque los haya creado otra persona
  const processNames = [...new Set([
    ...ownProcesses.map((p) => p.name),
    ...(actionToEdit ? [actionToEdit.process, ...(actionToEdit.section1.relatedProcesses ?? [])] : []),
    ...otherProcesses, selectedProcess,
  ])].filter(Boolean);
  const canCreateProcess = db.canCreateAction(currentUser);
  const [selectedArea, setSelectedArea] = useState(actionToEdit?.area ?? defaultAreaCode);
  const [selectedSite, setSelectedSite] = useState(actionToEdit?.site ?? sites[0]?.name ?? '');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>(actionToEdit?.tags ?? []);

  // Contenido común. La fecha de una acción existente se conserva mientras no se elija otra.
  const [date1, setDate1] = useState(actionToEdit ? '' : today());
  const [desc1, setDesc1] = useState(actionToEdit?.section1.description ?? '');
  const [desc2, setDesc2] = useState(actionToEdit?.section2.description ?? '');
  const [objective2, setObjective2] = useState(actionToEdit?.section2.expectedObjective ?? '');
  const [scope2, setScope2] = useState(actionToEdit?.section2.scope ?? '');
  const [result2, setResult2] = useState(actionToEdit?.section2.expectedResult ?? '');
  const [benefitsSummary, setBenefitsSummary] = useState(actionToEdit?.section3.benefitsSummaryText ?? '');
  const [benefitItems, setBenefitItems] = useState<BenefitItem[]>(actionToEdit?.section3.items ?? []);

  // Campos propios de la preventiva y la correctiva
  const [data, setData] = useState<FormatData>(actionToEdit ? formatData(actionToEdit) : { detectadoPor: currentUser.name });
  const setField = (key: keyof FormatData) => (value: string) => setData((d) => ({ ...d, [key]: value }));

  // Benefit item modal inputs
  const [newBenDesc, setNewBenDesc] = useState('');
  const [newBenType, setNewBenType] = useState<BenefitType>('Operativo');
  const [newBenIndicator, setNewBenIndicator] = useState('');
  const [newBenValue, setNewBenValue] = useState('');
  const [newBenUnit, setNewBenUnit] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleAddTag = () => {
    if (!tagInput.trim()) return;
    if (!tags.includes(tagInput.trim())) {
      setTags([...tags, tagInput.trim()]);
    }
    setTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  const handleAddBenefit = () => {
    if (!newBenDesc.trim()) return;
    setBenefitItems([
      ...benefitItems,
      {
        id: `ben-${generateUUID()}`,
        description: newBenDesc.trim(),
        type: newBenType,
        indicator: newBenIndicator.trim(),
        expectedValue: newBenValue.trim(),
        unit: newBenUnit.trim(),
        expectedEvidence: '',
      },
    ]);
    setNewBenDesc('');
    setNewBenIndicator('');
    setNewBenValue('');
    setNewBenUnit('');
  };

  const handleRemoveBenefit = (id: string) => {
    setBenefitItems(benefitItems.filter((b) => b.id !== id));
  };

  const handleSubmit = async () => {
    if (isSaving) return;
    setError(null);
    if (!title.trim()) {
      setError('El título de la acción es obligatorio.');
      return;
    }
    if (!selectedProcess) {
      setError('Cree o elija el proceso relacionado con la acción.');
      return;
    }

    const content = {
      title: title.trim(),
      process: selectedProcess,
      site: selectedSite,
      tags,
      customData: format === 'mejora' ? actionToEdit?.customData ?? {} : { ...data },
    };
    const section1 = {
      description: desc1.trim(),
      relatedProcesses: [selectedProcess, ...otherProcesses.filter((p) => p !== selectedProcess)],
      site: selectedSite,
      keywords: tags,
      ...(date1 && { date: longDate(date1) }),
    };
    const section2 = {
      description: desc2.trim(),
      expectedObjective: objective2.trim(),
      scope: scope2.trim(),
      expectedResult: result2.trim(),
    };
    const section3 = { benefitsSummaryText: benefitsSummary.trim(), items: benefitItems };

    if (actionToEdit) {
      onSaveAction({
        ...actionToEdit,
        ...content,
        section1: { ...actionToEdit.section1, ...section1 },
        section2: { ...actionToEdit.section2, ...section2 },
        section3,
        historyLogs: [
          ...actionToEdit.historyLogs,
          {
            date: new Date().toISOString().slice(0, 16).replace('T', ' '),
            userName: currentUser.name,
            action: 'Edición del Formato',
            details: `Contenido actualizado en ${actionToEdit.folio}.`,
          },
        ],
      });
      return;
    }

    // Generate atomic next folio per action type & area: [PAÍS]-[ÁREA]-[TIPO]-[AÑO]-[SECUENCIAL]
    const areaCode = (selectedArea || 'SI').trim().toUpperCase();
    const countryCode = (selectedCountry || folioConfig.countryCode || 'ECU').trim().toUpperCase();
    let folio: string;
    setIsSaving(true);
    try {
      folio = await db.generateNextFolio(countryCode, areaCode, selectedTypeMeta.id);
    } catch (err: any) {
      setError(err?.message || 'No se pudo reservar el folio.');
      return;
    } finally {
      setIsSaving(false);
    }

    const authorizer = format === 'mejora'
      ? db.getUsers().find((u) => db.canBeAskedToSign(u, 'autorizacion') && !db.hasActiveRole(u, 'admin'))
      : undefined;
    onSaveAction({
      ...content,
      id: `action-${folio.toLowerCase()}`,
      folio,
      actionType: selectedTypeMeta.id,
      actionTypeCode: selectedTypeMeta.code,
      status: 'borrador',
      createdAt: new Date().toISOString(),
      createdByUserId: currentUser.id,
      recordVersion: '1.0',
      documentCode: effectiveDocCode,
      documentRevision: effectiveDocRevision,
      country: countryCode,
      area: areaCode,
      sharedWith: [],
      signatureRequests: [],
      section1: {
        date: longDate(today()),
        ...section1,
        area: areas.find((a) => a.code === areaCode)?.name || areaCode,
        proponentName: currentUser.name,
        proponentJobTitle: currentUser.jobTitle,
        attachments: [],
      },
      section2: { ...section2, attachments: [] },
      section3,
      section4: {
        decision: null,
        whyJustification: '',
        authorizerName: authorizer?.name ?? '',
        authorizerJobTitle: authorizer?.jobTitle ?? '',
        returnHistory: [],
      },
      section5: {
        activities: [],
        generalProgress: 0,
      },
      changeRequests: [],
      historyLogs: [
        {
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          userName: currentUser.name,
          action: `Creación de ${selectedTypeMeta.name}`,
          details: `${selectedTypeMeta.name} (${selectedTypeMeta.code}) creada con folio institucional ${folio} en formato ${effectiveDocCode} ${effectiveDocRevision}`,
        },
      ],
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in duration-150 pb-12">
      
      {/* Top Header */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onCancel}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-base font-bold text-slate-900 flex items-center gap-2 flex-wrap">
              <FilePlus2 className="w-5 h-5 text-orange-600" />
              <span>{actionToEdit ? `Editar ${actionToEdit.folio}` : `Nueva ${selectedTypeMeta.name}`}</span>
              <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${getActionTypeBadgeClasses(selectedTypeMeta.badgeColor)}`}>
                {selectedTypeMeta.code}
              </span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Conforme al formato institucional Carso {effectiveDocCode} {effectiveDocRevision}
            </p>
          </div>
        </div>
      </div>

      {/* SELECTOR DE TIPO DE ACCIÓN (MEJORA / PREVENTIVA / CORRECTIVA) */}
      {!actionToEdit && <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Tipo de Acción Institucional
            </h2>
            <p className="text-[11px] text-slate-500">
              Seleccione el tipo de acción para asignar su folio y los campos de su formato.
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-500 bg-slate-50 px-2.5 py-1 rounded border border-slate-200">
            Código: <strong>{effectiveDocCode}</strong> · {effectiveDocRevision}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {actionTypes.map((typeItem) => {
            const isSelected = selectedTypeMeta.id === typeItem.id;
            return (
              <button
                key={typeItem.id}
                type="button"
                onClick={() => setSelectedActionType(typeItem.id)}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer space-y-1.5 ${
                  isSelected
                    ? getActionTypeCardBorderActive(typeItem.badgeColor)
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-mono font-extrabold px-2 py-0.5 rounded border ${getActionTypeBadgeClasses(typeItem.badgeColor)}`}>
                    {typeItem.code}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    {typeItem.id === 'mejora' ? docInfo.documentCode : typeItem.documentCode}
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-900">{typeItem.name}</div>
                <p className="text-[11px] text-slate-500 line-clamp-2 leading-snug">
                  {typeItem.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>}

      {/* METADATOS Y ENCABEZADO */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-4">
        <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-2">
          <Layers className="w-4 h-4 text-orange-600" />
          <span>Encabezado Institucional</span>
        </h2>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Título Descriptivo de la {selectedTypeMeta.name}: *
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Nombre corto para identificar la acción"
            className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-medium focus:outline-hidden focus:ring-2 focus:ring-orange-500"
          />
        </div>

        {!actionToEdit && <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-slate-500 font-medium">Próximo folio a asignar ({selectedTypeMeta.name} · área </span>
            <strong className="font-mono text-slate-800">{selectedArea}</strong>
            <span className="text-slate-500 font-medium">):</span>
          </div>
          <span className="font-mono font-extrabold text-sm text-orange-700 bg-white px-2.5 py-1 rounded border border-orange-200 tabular-nums">
            {db.previewNextFolio(selectedCountry, selectedArea, selectedTypeMeta.id)}
          </span>
        </div>}

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              País (1er bloque): *
            </label>
            <input
              type="text"
              maxLength={4}
              disabled={Boolean(actionToEdit)}
              value={selectedCountry}
              onChange={(e) => setSelectedCountry(e.target.value.toUpperCase())}
              placeholder="ECU"
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono uppercase focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Área / Abreviatura (2do bloque): *
            </label>
            <select
              value={selectedArea}
              disabled={Boolean(actionToEdit)}
              onChange={(e) => setSelectedArea(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            >
              {areas.map((a) => (
                <option key={a.id} value={a.code}>{a.code} - {a.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Proceso Relacionado: *
            </label>
            <select
              value={selectedProcess}
              onChange={(e) => setSelectedProcess(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            >
              <option value="" disabled>{processNames.length > 0 ? 'Elija un proceso...' : 'Cree su primer proceso...'}</option>
              {processNames.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            {canCreateProcess && <NewProcess startOpen={processNames.length === 0} onCreate={(name) => {
              setSelectedProcess(name);
              setOtherProcesses(otherProcesses.filter((p) => p !== name));
            }} />}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Sede o Ubicación: *
            </label>
            <select
              value={selectedSite}
              onChange={(e) => setSelectedSite(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            >
              {sites.map((s) => (
                <option key={s.id} value={s.name}>{s.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* El formato dice PROCESO(S): puede abarcar más de uno */}
        <details className="text-xs" open={otherProcesses.length > 0}>
          <summary className="font-semibold text-slate-700 cursor-pointer">Otros procesos involucrados</summary>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-2">
            {processNames.filter((name) => name !== selectedProcess).map((name) => {
              const own = ownProcesses.find((p) => p.name === name);
              return (
                <div key={name} className="flex items-center gap-2">
                  <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={otherProcesses.includes(name)}
                      onChange={(e) => setOtherProcesses(e.target.checked
                        ? [...otherProcesses, name]
                        : otherProcesses.filter((p) => p !== name))}
                    />
                    <span>{name}</span>
                  </label>
                  {own && canCreateProcess && !otherProcesses.includes(name) && (
                    <button
                      type="button"
                      onClick={() => db.deleteProcess(own.id)}
                      title="Quitar de mi lista. Las acciones que ya lo usan no cambian."
                      aria-label={`Quitar ${name} de mi lista`}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {canCreateProcess && <NewProcess onCreate={(name) => {
            if (name !== selectedProcess && !otherProcesses.includes(name)) setOtherProcesses([...otherProcesses, name]);
          }} />}
        </details>

        {/* Tags */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Etiquetas o Palabras Clave:
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddTag(); } }}
              placeholder="Escriba una etiqueta y presione Agregar..."
              className="flex-1 text-xs px-3 py-1.5 border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={handleAddTag}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Agregar
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {tags.map((t) => (
              <span key={t} className="inline-flex items-center gap-1 text-[11px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                <span>{t}</span>
                <button type="button" onClick={() => handleRemoveTag(t)} className="hover:text-rose-600 font-bold">×</button>
              </span>
            ))}
          </div>
        </div>
      </div>

      {format === 'preventiva' && (
        <FormatSection title="Fila de la bitácora de acciones preventivas">
          <Field label="Causa potencial o motivo de la acción" required rows={4} value={desc1} onChange={setDesc1} />
          <Field label="Acción a tomar" required rows={4} value={desc2} onChange={setDesc2} />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Responsable" required list="personas" value={data.responsable ?? ''} onChange={setField('responsable')} />
            <Field label="Fecha de inicio" required type="date" value={data.fechaInicio ?? ''} onChange={setField('fechaInicio')} />
            <Field label="Fecha compromiso" required type="date" value={data.fechaCompromiso ?? ''} onChange={setField('fechaCompromiso')} />
          </div>
          <p className="text-xs text-slate-500">
            El avance, la fecha de cierre y la evaluación de eficacia se completan durante el seguimiento.
          </p>
        </FormatSection>
      )}

      {format === 'correctiva' && (
        <>
          <FormatSection title="Descripción del problema, problema potencial o no conformidad">
            <Field label="Motivo de la acción" required value={data.motivo ?? ''} onChange={setField('motivo')} />
            <Field label="Descripción" required rows={5} value={desc1} onChange={setDesc1} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Field
            label={actionToEdit ? `Fecha (registrada: ${actionToEdit.section1.date})` : 'Fecha'}
            type="date" value={date1} onChange={setDate1}
          />
              <Field label="Detectó / Auditor" required list="personas" value={data.detectadoPor ?? ''} onChange={setField('detectadoPor')} />
              <SelectField
                label="Auditado / Responsable del área" required value={data.auditadoUserId ?? ''}
                onChange={(id) => setData((d) => ({ ...d, auditadoUserId: id, auditado: signers.find((u) => u.id === id)?.name ?? '' }))}
              >
                <option value="">Otra persona (sin firma en el sistema)</option>
                {signers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </SelectField>
            </div>
            {!data.auditadoUserId && (
              <Field label="Nombre del auditado o responsable" required value={data.auditado ?? ''} onChange={setField('auditado')} />
            )}
          </FormatSection>

          <FormatSection title="Corrección inmediata">
            <Field label="Corrección aplicada" required rows={3} value={data.correccionInmediata ?? ''} onChange={setField('correccionInmediata')} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Field label="Fecha" required type="date" value={data.fechaCorreccion ?? ''} onChange={setField('fechaCorreccion')} />
            </div>
            <YesNoField
              label="¿Requiere una acción correctiva?"
              value={data.requiereAccion ? data.requiereAccion === 'SI' : null}
              onChange={(yes) => setField('requiereAccion')(yes ? 'SI' : 'NO')}
            />
            {data.requiereAccion === 'NO' && (
              <p className="text-xs text-slate-600">Se dará seguimiento a la implementación de la corrección.</p>
            )}
            <Field
              label="Justificación" required={data.requiereAccion === 'NO'} rows={2}
              value={data.justificacion ?? ''} onChange={setField('justificacion')}
            />
          </FormatSection>

          {data.requiereAccion !== 'NO' && (
            <FormatSection title="Causa raíz del problema">
              <Field
                label="Todas las causas raíces encontradas" required rows={5}
                value={data.causaRaiz ?? ''} onChange={setField('causaRaiz')}
              />
              <Field
                label="Resultado del análisis: nombre o enlace del documento"
                value={data.causaRaizAnexo ?? ''} onChange={setField('causaRaizAnexo')}
              />
            </FormatSection>
          )}
        </>
      )}

      <datalist id="personas">
        {signers.map((u) => <option key={u.id} value={u.name} />)}
      </datalist>

      {format === 'mejora' && <>
      {/* 1.0 DESCRIPCION DE LA SITUACIÓN ACTUAL */}
      <FormatSection title="1.0.- Descripción de la situación actual">
        <Field label="Descripción" required rows={4} value={desc1} onChange={setDesc1} />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field
            label={actionToEdit ? `Fecha (registrada: ${actionToEdit.section1.date})` : 'Fecha'}
            type="date" value={date1} onChange={setDate1}
          />
        </div>
        <p className="text-xs text-slate-500">
          Propone acción: <strong className="text-slate-900 uppercase">{actionToEdit?.section1.proponentName ?? currentUser.name}</strong>
        </p>
      </FormatSection>

      {/* 2.0 SITUACIÓN PROPUESTA O DESEADA */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-[#FEF08A] px-4 py-2.5 border-b border-slate-300">
          <h2 className="text-xs font-black text-slate-900 uppercase">
            2.0.- SITUACIÓN PROPUESTA O DESEADA
          </h2>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Descripción de la Solución Propuesta: *
            </label>
            <textarea
              rows={4}
              required
              value={desc2}
              onChange={(e) => setDesc2(e.target.value)}
              placeholder="Describa cómo debe quedar el proceso"
              className="w-full text-xs p-3 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500 leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Objetivo Esperado:
              </label>
              <input
                type="text"
                value={objective2}
                onChange={(e) => setObjective2(e.target.value)}
                placeholder="Ej. Reducir tiempos y lograr 100% digital..."
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alcance:
              </label>
              <input
                type="text"
                value={scope2}
                onChange={(e) => setScope2(e.target.value)}
                placeholder="Ej. Proveedores de obra civil a nivel nacional..."
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Resultado Esperado:
              </label>
              <input
                type="text"
                value={result2}
                onChange={(e) => setResult2(e.target.value)}
                placeholder="Ej. Eliminación del papel en calificación..."
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3.0 BENEFICIOS A OBTENER */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-[#FEF08A] px-4 py-2.5 border-b border-slate-300">
          <h2 className="text-xs font-black text-slate-900 uppercase">
            3.0.- BENEFICIOS A OBTENER
          </h2>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Beneficios a obtener: *
            </label>
            <textarea
              rows={3}
              value={benefitsSummary}
              onChange={(e) => setBenefitsSummary(e.target.value)}
              placeholder="Beneficios que se esperan obtener"
              className="w-full text-xs p-3 border border-slate-300 rounded-lg leading-relaxed"
            />
          </div>

          {/* Structured benefits list */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="text-xs font-bold text-slate-800">
              Beneficios medibles, opcional ({benefitItems.length}):
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
              <div className="sm:col-span-3">
                <select
                  value={newBenType}
                  onChange={(e) => setNewBenType(e.target.value as any)}
                  className="w-full text-xs p-1.5 border border-slate-300 rounded bg-white"
                >
                  {benefitTypes.map((b) => (
                    <option key={b.id} value={b.name}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <input
                  type="text"
                  value={newBenDesc}
                  onChange={(e) => setNewBenDesc(e.target.value)}
                  placeholder="Descripción del beneficio..."
                  className="w-full text-xs p-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div className="sm:col-span-3">
                <input
                  type="text"
                  value={newBenIndicator}
                  onChange={(e) => setNewBenIndicator(e.target.value)}
                  placeholder="Indicador (ej. Horas de espera)..."
                  className="w-full text-xs p-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div className="sm:col-span-2 flex gap-1">
                <input
                  type="text"
                  value={newBenValue}
                  onChange={(e) => setNewBenValue(e.target.value)}
                  placeholder="Meta..."
                  className="w-12 text-xs p-1.5 border border-slate-300 rounded bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddBenefit}
                  className="px-2 py-1.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded shrink-0"
                >
                  +
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {benefitItems.map((b) => (
                <div key={b.id} className="flex items-center justify-between p-2 bg-white border border-slate-200 rounded text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-orange-700">[{b.type}]</span>
                    <span className="text-slate-800">{b.description}</span>
                    <span className="text-slate-400">· {b.indicator}: <strong>{b.expectedValue} {b.unit}</strong></span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveBenefit(b.id)}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      </>}

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-wrap items-center justify-end gap-2">
        <p className="text-xs text-slate-500 mr-auto">Después de guardar podrá firmar y enviar a revisión.</p>
        <button
          onClick={onCancel}
          className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-300 rounded-lg cursor-pointer"
        >
          Cancelar
        </button>
        <button
          onClick={handleSubmit}
          disabled={isSaving}
          className="px-5 py-2 text-xs font-bold text-white bg-[#F25C05] hover:bg-[#D94E04] disabled:opacity-50 rounded-lg shadow-xs flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{actionToEdit ? 'Guardar cambios' : 'Guardar'}</span>
        </button>
      </div>

    </div>
  );
};
