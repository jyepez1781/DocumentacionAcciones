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
import { 
  FilePlus2, 
  ArrowLeft, 
  Save, 
  Send, 
  Plus, 
  Trash2, 
  Tag, 
  Building2, 
  Layers, 
  CheckCircle2, 
  AlertCircle 
} from 'lucide-react';

interface ActionFormProps {
  currentUser: User;
  initialActionType?: ActionTypeId;
  onCancel: () => void;
  onSaveAction: (action: ImprovementAction, isSendToReview: boolean) => void;
}

export const ActionForm: React.FC<ActionFormProps> = ({
  currentUser,
  initialActionType,
  onCancel,
  onSaveAction,
}) => {
  const processes = db.getProcesses().filter((p) => p.isActive);
  const areas = db.getAreas().filter((a) => a.isActive);
  const sites = db.getSites().filter((s) => s.isActive);
  const benefitTypes = db.getBenefitTypes().filter((b) => b.isActive);
  const actionTypes = db.getActionTypes().filter((t) => t.isActive);
  const docInfo = db.getDocumentInfo();
  const folioConfig = db.getFolioConfig();

  const userAreaInfo = db.getUserAreaInfo(currentUser);
  const defaultAreaCode =
    areas.find((a) => a.code === userAreaInfo.code)?.code || areas[0]?.code || 'SI';

  // Basic info state
  const [selectedActionType, setSelectedActionType] = useState<ActionTypeId>(
    (initialActionType && actionTypes.some((t) => t.id === initialActionType)
      ? initialActionType
      : actionTypes[0]?.id) || 'mejora'
  );
  const selectedTypeMeta = db.getActionTypeMeta(selectedActionType);
  const effectiveDocCode =
    selectedTypeMeta.id === 'mejora'
      ? docInfo.documentCode
      : selectedTypeMeta.documentCode || docInfo.documentCode;
  const effectiveDocRevision =
    selectedTypeMeta.id === 'mejora'
      ? docInfo.documentRevision
      : selectedTypeMeta.documentRevision || docInfo.documentRevision;

  const [title, setTitle] = useState('');
  const [selectedCountry, setSelectedCountry] = useState(currentUser.country || folioConfig.countryCode || 'ECU');
  const [selectedProcess, setSelectedProcess] = useState(processes[0]?.name || 'CALIFICACIÓN DE PROVEEDORES');
  const [selectedArea, setSelectedArea] = useState(defaultAreaCode);
  const [selectedSite, setSelectedSite] = useState(sites[0]?.name || 'Quito - Oficina Matriz');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>(['Proveedores', 'Cero Papel', 'Control Documental']);

  // Section 1.0
  const [date1, setDate1] = useState(new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }));
  const [desc1, setDesc1] = useState('');

  // Section 2.0
  const [desc2, setDesc2] = useState('');
  const [objective2, setObjective2] = useState('');
  const [scope2, setScope2] = useState('');
  const [result2, setResult2] = useState('');

  // Section 3.0
  const [benefitsSummary, setBenefitsSummary] = useState('');
  const [benefitItems, setBenefitItems] = useState<BenefitItem[]>([
    {
      id: 'ben-new-1',
      description: 'Eliminación del uso de papel y digitalización del proceso',
      type: 'Reducción de papel',
      indicator: 'Porcentaje de expedientes digitales',
      expectedValue: '100',
      unit: '%',
      expectedEvidence: 'Módulo web de gestión documental',
    },
  ]);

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
        indicator: newBenIndicator.trim() || 'Indicador de cumplimiento',
        expectedValue: newBenValue.trim() || '100',
        unit: newBenUnit.trim() || '%',
        expectedEvidence: 'Reporte del sistema',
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

  const handleSubmit = async (sendToReview: boolean) => {
    if (isSaving) return;
    setError(null);
    if (!title.trim()) {
      setError('El título de la acción de mejora es obligatorio.');
      return;
    }
    if (!desc1.trim()) {
      setError('La descripción de la situación actual (Sección 1.0) es obligatoria.');
      return;
    }
    if (!desc2.trim()) {
      setError('La descripción de la situación propuesta (Sección 2.0) es obligatoria.');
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

    const newAction: ImprovementAction = {
      id: `action-${folio.toLowerCase()}`,
      folio,
      actionType: selectedTypeMeta.id,
      actionTypeCode: selectedTypeMeta.code,
      title: title.trim(),
      process: selectedProcess,
      status: sendToReview ? 'enviado_revision' : 'borrador',
      createdAt: new Date().toISOString(),
      createdByUserId: currentUser.id,
      recordVersion: '1.0',
      documentCode: effectiveDocCode,
      documentRevision: effectiveDocRevision,
      country: countryCode,
      area: areaCode,
      site: selectedSite,
      tags,
      customData: {},
      sharedWith: [],
      signatureRequests: [],
      section1: {
        date: date1,
        description: desc1.trim(),
        relatedProcesses: [selectedProcess],
        area: areas.find(a => a.code === areaCode)?.name || 'Sistemas',
        site: selectedSite,
        proponentName: currentUser.name,
        proponentJobTitle: currentUser.jobTitle,
        attachments: [],
        keywords: tags,
      },
      section2: {
        description: desc2.trim(),
        expectedObjective: objective2.trim(),
        scope: scope2.trim(),
        expectedResult: result2.trim(),
        attachments: [],
      },
      section3: {
        benefitsSummaryText: benefitsSummary.trim() || 'Beneficios operativos, reducción de reprocesos y disminución progresiva del uso de papel.',
        items: benefitItems,
      },
      section4: {
        decision: null,
        whyJustification: '',
        authorizerName: 'JORGE LLERENA ARIAS',
        authorizerJobTitle: 'Gerente General / Director de Operaciones',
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
    };

    if (sendToReview) newAction.signatureRequests = db.buildReviewRequests(newAction, currentUser);
    onSaveAction(newAction, sendToReview);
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
              <span>Formulario de Creación · {selectedTypeMeta.name}</span>
              <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${getActionTypeBadgeClasses(selectedTypeMeta.badgeColor)}`}>
                {selectedTypeMeta.code}
              </span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Conforme al formato institucional Carso {effectiveDocCode} {effectiveDocRevision}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => handleSubmit(false)}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Guardar Borrador</span>
          </button>
          <button
            onClick={() => handleSubmit(true)}
            className="px-4 py-2 text-xs font-bold text-white bg-[#F25C05] hover:bg-[#D94E04] rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Crear y Enviar a Revisión</span>
          </button>
        </div>
      </div>

      {/* SELECTOR DE TIPO DE ACCIÓN (MEJORA / PREVENTIVA / CORRECTIVA) */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Tipo de Acción Institucional
            </h2>
            <p className="text-[11px] text-slate-500">
              Seleccione el tipo de acción para asignar su prefijo de folio, código documental y plantilla correspondiente.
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

        {!selectedTypeMeta.hasCustomTemplate && (
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-[11px] text-blue-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <strong>Plantilla base activa para {selectedTypeMeta.name}:</strong> Este registro ya utiliza el prefijo de folio independiente <strong className="font-mono">{selectedTypeMeta.code}</strong> y código documental <strong className="font-mono">{effectiveDocCode}</strong>. Cuando se cargue el formato específico de {selectedTypeMeta.name}, sus campos dedicados se integrarán sobre este tipo.
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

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
            placeholder="Ej. Implementación de Herramienta Web para Calificación de Proveedores..."
            className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-medium focus:outline-hidden focus:ring-2 focus:ring-orange-500"
          />
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-slate-500 font-medium">Próximo folio a asignar ({selectedTypeMeta.name} · área </span>
            <strong className="font-mono text-slate-800">{selectedArea}</strong>
            <span className="text-slate-500 font-medium">):</span>
          </div>
          <span className="font-mono font-extrabold text-sm text-orange-700 bg-white px-2.5 py-1 rounded border border-orange-200 tabular-nums">
            {db.previewNextFolio(selectedCountry, selectedArea, selectedTypeMeta.id)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              País (1er bloque): *
            </label>
            <input
              type="text"
              maxLength={4}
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
              {processes.map((p) => (
                <option key={p.id} value={p.name}>{p.name}</option>
              ))}
            </select>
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

      {/* 1.0 DESCRIPCION DE LA SITUACIÓN ACTUAL */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-[#FEF08A] px-4 py-2.5 border-b border-slate-300 flex items-center justify-between">
          <h2 className="text-xs font-black text-slate-900 uppercase">
            1.0.- DESCRIPCION DE LA SITUACIÓN ACTUAL
          </h2>
          <span className="text-xs font-mono font-bold text-slate-800">
            FECHA: {date1}
          </span>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Descripción del Problema o Situación Actual: *
            </label>
            <textarea
              rows={4}
              required
              value={desc1}
              onChange={(e) => setDesc1(e.target.value)}
              placeholder="Describa cómo se ejecuta actualmente el proceso, canales manuales dispersos, problemas de trazabilidad o reprocesos..."
              className="w-full text-xs p-3 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500 leading-relaxed"
            />
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs flex items-center justify-between">
            <div>
              <span className="text-slate-500">Proponente / Creador:</span>
              <span className="font-bold text-slate-900 uppercase ml-2">{currentUser.name}</span>
            </div>
            <span className="text-slate-500">{currentUser.jobTitle}</span>
          </div>
        </div>
      </div>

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
              placeholder="Implementar herramienta web que permita crear grupos de documentación requeridos, definir plazos de entrega, habilitar interfaz para carga de archivos..."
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
              Resumen de Beneficios (Texto de Formato Oficial):
            </label>
            <textarea
              rows={3}
              value={benefitsSummary}
              onChange={(e) => setBenefitsSummary(e.target.value)}
              placeholder="Centralización de la documentación, mayor trazabilidad, control de plazos de entrega, reducción de reprocesos, disminución progresiva del uso de papel..."
              className="w-full text-xs p-3 border border-slate-300 rounded-lg leading-relaxed"
            />
          </div>

          {/* Structured benefits list */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="text-xs font-bold text-slate-800">
              Desglose de Beneficios Medibles ({benefitItems.length}):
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

      {/* Bottom submit strip */}
      <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex items-center justify-end gap-2">
        <button
          onClick={onCancel}
          className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-300 rounded-lg cursor-pointer"
        >
          Cancelar
        </button>
        <button
          onClick={() => handleSubmit(false)}
          className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
        >
          Guardar como Borrador
        </button>
        <button
          onClick={() => handleSubmit(true)}
          className="px-5 py-2 text-xs font-bold text-white bg-[#F25C05] hover:bg-[#D94E04] rounded-lg shadow-xs flex items-center gap-1.5 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Guardar y Enviar a Revisión</span>
        </button>
      </div>

    </div>
  );
};
