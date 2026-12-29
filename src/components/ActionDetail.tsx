import React, { useState } from 'react';
import { 
  ImprovementAction, 
  User, 
  ActionStatus, 
  ActivityItem, 
  ElectronicSignature,
  ChangeRequest
} from '../types';
import { db } from '../services/db';
import { getActionTypeBadgeClasses } from '../services/actionTypeUtils';
import { SignatureStamp } from './SignatureStamp';
import { SignatureModal } from './SignatureModal';
import { ChangeRequestModal } from './ChangeRequestModal';
import { ActivityModal } from './ActivityModal';
import { ShareActionModal } from './ShareActionModal';
import { RequestSignatureModal } from './RequestSignatureModal';
import { 
  ArrowLeft, 
  Printer, 
  Send, 
  ShieldCheck, 
  CheckCircle, 
  XCircle, 
  RotateCcw, 
  Plus, 
  Edit3, 
  Lock, 
  AlertCircle, 
  CheckSquare, 
  Paperclip, 
  Calendar, 
  History, 
  GitPullRequest, 
  ChevronRight,
  TrendingUp,
  FileCheck2,
  Trash2,
  HelpCircle,
  Share2,
  Eye,
  PenTool,
  Users,
  Clock
} from 'lucide-react';

interface ActionDetailProps {
  action: ImprovementAction;
  currentUser: User;
  onBack: () => void;
  onOpenOfficialView: (action: ImprovementAction) => void;
  onUpdateAction: (updated: ImprovementAction, summary: string) => void;
}

export const ActionDetail: React.FC<ActionDetailProps> = ({
  action,
  currentUser,
  onBack,
  onOpenOfficialView,
  onUpdateAction,
}) => {
  const [activeTab, setActiveTab] = useState<'formulario' | 'actividades' | 'cambios' | 'auditoria'>('formulario');
  
  // Modals state
  const [isSignModalOpen, setIsSignModalOpen] = useState(false);
  const [signStage, setSignStage] = useState<ElectronicSignature['stage']>('propuesta');
  const [signStageTitle, setSignStageTitle] = useState('');
  const [signDecisionText, setSignDecisionText] = useState<ElectronicSignature['decision']>('Propuesta');
  const [signSummaryText, setSignSummaryText] = useState('');

  const [isChangeReqModalOpen, setIsChangeReqModalOpen] = useState(false);
  const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
  const [activityToEdit, setActivityToEdit] = useState<ActivityItem | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isReqSigModalOpen, setIsReqSigModalOpen] = useState(false);

  // Rejection / Return prompt
  const [returnReason, setReturnReason] = useState('');
  const [isReturnPromptOpen, setIsReturnPromptOpen] = useState(false);

  // Access & relation context
  const actionTypeMeta = db.getActionTypeMeta(action);
  const relation = db.getActionRelationForUser(action, currentUser);
  const isObserverReadOnly = db.isReadOnlyObserver(action, currentUser);
  const canShare = db.canShareAction(action, currentUser);
  const canManageActivities = db.hasPermission(currentUser, 'gestionar_actividades');
  const canRequestChanges = db.hasPermission(currentUser, 'solicitar_cambios');
  const canApproveChanges = db.hasPermission(currentUser, 'aprobar_cambios');
  const canSendReview = db.hasPermission(currentUser, 'enviar_revision');
  const canReviewQuality = db.hasPermission(currentUser, 'revisar_calidad');
  const canAuthorize = db.hasPermission(currentUser, 'autorizar_directivo');
  const canVerifyEffectiveness = db.hasPermission(currentUser, 'verificar_efectividad');
  const canCreateComplementary = db.hasPermission(currentUser, 'crear_complementaria');
  const canPrintOfficial = db.canPrintOfficial(currentUser);
  const hasAnyMutatingPerm =
    db.hasPermission(currentUser, 'editar_borradores') ||
    canSendReview ||
    canReviewQuality ||
    canAuthorize ||
    canManageActivities ||
    canVerifyEffectiveness ||
    canRequestChanges ||
    canApproveChanges ||
    canCreateComplementary ||
    relation.pendingSignatureStages.length > 0;
  const isReadOnlyMode = isObserverReadOnly || currentUser.isActive === false || !hasAnyMutatingPerm;

  // Check section lock status
  const isSection1To4Locked = action.section4.decision === 'SI' || !!action.section4.signature;
  const isEntireFormLocked = action.status === 'cerrada' || action.status === 'cancelada' || isReadOnlyMode;

  // --- WORKFLOW HANDLERS ---
  const handleSendToReview = () => {
    if (!action.section1.signature) {
      alert('Debe firmar electrónicamente la propuesta en la Sección 1.0 antes de enviarla a revisión.');
      return;
    }
    const existingReqs = action.signatureRequests || [];
    const activeReviewers = db.getUsers().filter((u) => u.isActive && u.roles.includes('reviewer'));
    const newReviewerReqs = activeReviewers
      .filter((u) => !existingReqs.some((r) => r.userId === u.id && r.stage === 'revision' && r.status === 'pendiente'))
      .map((u) => ({
        id: `sigreq-rev-${u.id}-${Date.now()}`,
        stage: 'revision' as const,
        userId: u.id,
        userName: u.name,
        userJobTitle: u.jobTitle,
        userDepartment: db.getUserAreaInfo(u).name,
        requestedByUserId: currentUser.id,
        requestedByUserName: currentUser.name,
        requestedAt: new Date().toISOString(),
        status: 'pendiente' as const,
        note: 'Revisión técnica solicitada automáticamente al enviar propuesta.',
      }));

    const updated: ImprovementAction = {
      ...action,
      status: 'enviado_revision',
      signatureRequests: [...existingReqs, ...newReviewerReqs],
      historyLogs: [
        ...action.historyLogs,
        {
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          userName: currentUser.name,
          action: 'Envío a Revisión',
          details: 'Acción enviada al comité / revisor de calidad.',
        },
      ],
    };
    onUpdateAction(updated, `Acción ${action.folio} enviada a revisión.`);
    for (const rev of activeReviewers) {
      db.addNotification({
        userId: rev.id,
        title: `Revisión Solicitada · ${action.folio}`,
        message: `La acción ${action.folio} ha sido enviada a revisión de calidad.`,
        actionFolio: action.folio,
        type: 'info',
      });
    }
  };

  const handleReviewerApprove = () => {
    const existingReqs = (action.signatureRequests || []).map((r) =>
      r.stage === 'revision' && r.status === 'pendiente'
        ? { ...r, status: 'firmado' as const, signedAt: new Date().toISOString() }
        : r
    );
    const activeAuthorizers = db.getUsers().filter((u) => u.isActive && u.roles.includes('authorizer') && !u.roles.includes('admin'));
    const targetAuth = activeAuthorizers.find((u) => u.name.toUpperCase().includes(action.section4.authorizerName.toUpperCase().split(' ')[0])) || activeAuthorizers[0];
    const newAuthReqs =
      targetAuth && !existingReqs.some((r) => r.userId === targetAuth.id && r.stage === 'autorizacion' && r.status === 'pendiente')
        ? [
            {
              id: `sigreq-auth-${targetAuth.id}-${Date.now()}`,
              stage: 'autorizacion' as const,
              userId: targetAuth.id,
              userName: targetAuth.name,
              userJobTitle: targetAuth.jobTitle,
              userDepartment: db.getUserAreaInfo(targetAuth).name,
              requestedByUserId: currentUser.id,
              requestedByUserName: currentUser.name,
              requestedAt: new Date().toISOString(),
              status: 'pendiente' as const,
              note: 'Firma de autorización directiva requerida.',
            },
          ]
        : [];

    const updated: ImprovementAction = {
      ...action,
      status: 'pendiente_autorizacion',
      signatureRequests: [...existingReqs, ...newAuthReqs],
      section2: {
        ...action.section2,
        reviewComments: `Revisado y conforme por ${currentUser.name} el ${new Date().toLocaleDateString('es-EC')}`,
      },
      historyLogs: [
        ...action.historyLogs,
        {
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          userName: currentUser.name,
          action: 'Revisión Aprobada',
          details: 'Revisión técnica favorable. Pasa a bandeja de autorización directiva.',
        },
      ],
    };
    onUpdateAction(updated, `Acción ${action.folio} revisada y aprobada para autorización.`);
    if (targetAuth) {
      db.addNotification({
        userId: targetAuth.id,
        title: `Firma de Autorización Solicitada · ${action.folio}`,
        message: `La acción ${action.folio} fue revisada y requiere su decisión Sí/No y firma.`,
        actionFolio: action.folio,
        type: 'warning',
      });
    }
  };

  const handleReturnForCorrection = () => {
    if (!returnReason.trim()) {
      alert('El motivo de devolución para corrección es obligatorio.');
      return;
    }
    const updated: ImprovementAction = {
      ...action,
      status: 'en_correccion',
      section4: {
        ...action.section4,
        returnHistory: [
          ...action.section4.returnHistory,
          {
            date: new Date().toISOString().slice(0, 16).replace('T', ' '),
            returnedBy: currentUser.name,
            reason: returnReason.trim(),
          },
        ],
      },
      historyLogs: [
        ...action.historyLogs,
        {
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          userName: currentUser.name,
          action: 'Devolución para Corrección',
          details: `Devuelto por ${currentUser.name}: ${returnReason}`,
        },
      ],
    };
    onUpdateAction(updated, `Acción ${action.folio} devuelta para corrección.`);
    setIsReturnPromptOpen(false);
    setReturnReason('');
  };

  // Launch electronic signature modal
  const triggerSignature = (
    stage: ElectronicSignature['stage'],
    title: string,
    decision: ElectronicSignature['decision'],
    summary: string
  ) => {
    const check = db.canSignStage(action, stage, currentUser);
    if (!check.allowed) {
      alert(`No es posible firmar: ${check.reason}`);
      return;
    }
    setSignStage(stage);
    setSignStageTitle(title);
    setSignDecisionText(decision);
    setSignSummaryText(summary);
    setIsSignModalOpen(true);
  };

  // Execute signed stage
  const handleSignatureConfirmed = (signature: ElectronicSignature) => {
    // Mark matching signature requests as signed
    const updatedSigRequests = (action.signatureRequests || []).map((sr) =>
      sr.stage === signature.stage && (sr.userId === currentUser.id || sr.status === 'pendiente')
        ? { ...sr, status: 'firmado' as const, signedAt: signature.signedAt }
        : sr
    );

    let updated: ImprovementAction = {
      ...action,
      signatureRequests: updatedSigRequests,
    };

    if (signature.stage === 'propuesta') {
      updated = {
        ...updated,
        section1: {
          ...updated.section1,
          signature,
        },
      };
    } else if (signature.stage === 'autorizacion') {
      const isApproved = updated.section4.decision === 'SI';
      updated = {
        ...updated,
        status: isApproved ? 'en_implementacion' : 'rechazado',
        section4: {
          ...updated.section4,
          signature,
          authorizedAt: signature.signedAt,
        },
      };
      if (isApproved && updated.section5.activities.length === 0) {
        // Seed default template activities if none exist
        updated.section5.activities = [
          {
            id: 'act-init-1',
            consecutiveNumber: 1,
            activity: 'Planificación detallada y asignación de recursos operativos',
            description: 'Definición de cronograma fino y equipo ejecutor.',
            responsible: 'Sistemas / Operaciones',
            plannedStartDate: new Date().toISOString().slice(0, 10),
            plannedEndDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
            progressPercentage: 0,
            status: 'pendiente',
            priority: 'Alta',
            attachments: [],
            comments: [],
            updatedBy: currentUser.name,
            updatedAt: new Date().toISOString(),
          },
        ];
      }
    } else if (signature.stage === 'implementacion_cierre') {
      updated = {
        ...updated,
        status: 'pendiente_evaluacion',
        section5: {
          ...updated.section5,
          implementationSignature: signature,
        },
      };
    } else if (signature.stage === 'evaluacion_efectividad') {
      const result = updated.section6?.result || 'Efectiva';
      let nextStatus: ActionStatus = 'cerrada';
      if (result === 'Efectiva') nextStatus = 'efectiva';
      else if (result === 'Parcialmente efectiva') nextStatus = 'parcialmente_efectiva';
      else if (result === 'No efectiva') nextStatus = 'no_efectiva';

      updated = {
        ...updated,
        status: nextStatus,
        section6: {
          ...updated.section6!,
          verifierSignature: signature,
          verifierName: signature.userName,
          evaluationDate: new Date(signature.signedAt).toLocaleDateString('es-EC', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }),
        },
      };
    }

    updated.historyLogs = [
      ...updated.historyLogs,
      {
        date: new Date().toISOString().slice(0, 16).replace('T', ' '),
        userName: currentUser.name,
        action: `Firma Electrónica: ${signature.decision}`,
        details: `Firmado por ${signature.userName} (${signature.jobTitle}). Hash: ${signature.contentHash.slice(0, 16)}...`,
      },
    ];

    onUpdateAction(updated, `Firma electrónica registrada en etapa ${signature.stage} para ${action.folio}`);
  };

  // Activity management
  const handleSaveActivity = (activityItem: ActivityItem) => {
    let activities = [...action.section5.activities];
    const index = activities.findIndex((a) => a.id === activityItem.id);
    if (index >= 0) {
      activities[index] = activityItem;
    } else {
      activities.push(activityItem);
    }

    // Recompute total progress
    const totalProg = activities.reduce((acc, curr) => acc + curr.progressPercentage, 0);
    const avgProg = activities.length > 0 ? Math.round(totalProg / activities.length) : 0;

    const updated: ImprovementAction = {
      ...action,
      section5: {
        ...action.section5,
        activities,
        generalProgress: avgProg,
      },
    };

    onUpdateAction(updated, `Actividad ${activityItem.consecutiveNumber} guardada en ${action.folio}`);
  };

  const handleDeleteActivity = (id: string) => {
    if (!window.confirm('¿Está seguro de eliminar esta actividad?')) return;
    const activities = action.section5.activities.filter((a) => a.id !== id);
    // re-number
    const renumbered = activities.map((a, idx) => ({ ...a, consecutiveNumber: idx + 1 }));
    const totalProg = renumbered.reduce((acc, curr) => acc + curr.progressPercentage, 0);
    const avgProg = renumbered.length > 0 ? Math.round(totalProg / renumbered.length) : 0;

    const updated: ImprovementAction = {
      ...action,
      section5: {
        ...action.section5,
        activities: renumbered,
        generalProgress: avgProg,
      },
    };
    onUpdateAction(updated, `Actividad eliminada en ${action.folio}`);
  };

  // Change request submission
  const handleChangeRequestSubmit = (req: ChangeRequest) => {
    const updated: ImprovementAction = {
      ...action,
      changeRequests: [...action.changeRequests, req],
      historyLogs: [
        ...action.historyLogs,
        {
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          userName: currentUser.name,
          action: 'Solicitud de Cambio Creada',
          details: `Cambio solicitado en sección: ${req.affectedSection}`,
        },
      ],
    };
    onUpdateAction(updated, `Solicitud formal de cambio registrada para ${action.folio}`);
  };

  const handleApproveChangeRequest = (reqId: string) => {
    const req = action.changeRequests.find((r) => r.id === reqId);
    if (!req) return;

    req.status = 'aprobada';
    req.approverId = currentUser.id;
    req.approverName = currentUser.name;
    req.resolvedAt = new Date().toISOString();

    // Increment document version
    const prevVer = parseFloat(action.recordVersion) || 1.0;
    const newVer = (prevVer + 1.0).toFixed(1);

    const updated: ImprovementAction = {
      ...action,
      recordVersion: newVer,
      historyLogs: [
        ...action.historyLogs,
        {
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          userName: currentUser.name,
          action: 'Solicitud de Cambio Aprobada',
          details: `Cambio aprobado en ${req.affectedSection}. Versión incrementada a v${newVer}.`,
        },
      ],
    };

    // Apply value if it matches section
    if (req.affectedSection.startsWith('1.0')) {
      updated.section1.description = req.proposedValue;
    } else if (req.affectedSection.startsWith('2.0')) {
      updated.section2.description = req.proposedValue;
    } else if (req.affectedSection.startsWith('3.0')) {
      updated.section3.benefitsSummaryText = req.proposedValue;
    }

    onUpdateAction(updated, `Cambio formal aprobado para ${action.folio}. Nueva versión v${newVer}.`);
  };

  // Complementary action creation
  const handleCreateComplementaryAction = () => {
    let consecutive = 1;
    while (db.getActionById(`${action.folio}-C${consecutive}`)) consecutive++;
    const nextFolio = `${action.folio}-C${consecutive}`;
    const complementary: ImprovementAction = {
      ...action,
      id: `action-${nextFolio.toLowerCase()}`,
      folio: nextFolio,
      title: `[Acción Complementaria] ${action.title}`,
      status: 'borrador',
      createdAt: new Date().toISOString(),
      recordVersion: '1.0',
      parentActionFolio: action.folio,
      section1: {
        ...action.section1,
        date: new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }),
        description: `Acción complementaria generada a partir del resultado de verificación de la acción padre ${action.folio}. Situación no mitigada plenamente.`,
        signature: undefined,
      },
      section4: {
        decision: null,
        whyJustification: '',
        authorizerName: action.section4.authorizerName,
        authorizerJobTitle: action.section4.authorizerJobTitle,
        returnHistory: [],
      },
      section5: {
        activities: [],
        generalProgress: 0,
      },
      section6: undefined,
      changeRequests: [],
      historyLogs: [
        {
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          userName: currentUser.name,
          action: 'Creación de Acción Complementaria',
          details: `Generada como hija vinculada a ${action.folio}`,
        },
      ],
    };

    db.saveAction(complementary, currentUser, `Acción complementaria ${nextFolio} creada`);
    alert(`Se ha creado con éxito la acción complementaria vinculada con folio: ${nextFolio}`);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      
      {/* Top Breadcrumb & Control Bar */}
      <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            title="Volver"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`text-[10.5px] font-mono font-bold px-2 py-0.5 rounded border ${getActionTypeBadgeClasses(actionTypeMeta.badgeColor)}`}>
                {actionTypeMeta.code} · {actionTypeMeta.name}
              </span>
              <span className="font-mono font-bold text-orange-600 text-sm">{action.folio}</span>
              <span className="text-slate-300">·</span>
              <span className="font-mono text-slate-500">v{action.recordVersion}</span>
              <span className="text-slate-300">·</span>
              <span className="font-semibold text-slate-700 uppercase">{action.process}</span>
            </div>
            <h1 className="text-base font-bold text-slate-900 mt-0.5 max-w-2xl truncate">
              {action.title}
            </h1>
          </div>
        </div>

        {/* Action Header Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {canShare && (
            <>
              <button
                onClick={() => setIsReqSigModalOpen(true)}
                className="px-3 py-1.5 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Solicitar firma electrónica a un usuario"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>Solicitar Firma</span>
              </button>

              <button
                onClick={() => setIsShareModalOpen(true)}
                className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Compartir acción con observadores"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>
                  Compartir {(action.sharedWith?.length || 0) > 0 ? `(${action.sharedWith!.length})` : ''}
                </span>
              </button>
            </>
          )}

          {isSection1To4Locked && !isReadOnlyMode && canRequestChanges && (
            <button
              onClick={() => setIsChangeReqModalOpen(true)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <GitPullRequest className="w-3.5 h-3.5" />
              <span>Solicitar Cambio</span>
            </button>
          )}

          {canPrintOfficial && (
            <button
              onClick={() => onOpenOfficialView(action)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Formato Oficial {action.documentCode || actionTypeMeta.documentCode}</span>
            </button>
          )}
        </div>
      </div>

      {/* Observer Read-Only Banner */}
      {isObserverReadOnly && relation.observerRecord && (
        <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl flex items-start gap-3 text-xs text-blue-900">
          <Eye className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold">
              Modo Observador (Solo lectura) — Acción compartida contigo
            </div>
            <div>
              Compartida por <strong>{relation.observerRecord.sharedByUserName}</strong> el{' '}
              {new Date(relation.observerRecord.sharedAt).toLocaleDateString('es-EC')}. Puedes consultar toda la ficha, actividades, evidencias e imprimir el formato oficial, sin permisos de edición ni firma.
            </div>
            {relation.observerRecord.note && (
              <div className="italic text-blue-800 pt-0.5">
                Nota: “{relation.observerRecord.note}”
              </div>
            )}
          </div>
        </div>
      )}

      {/* Signature Requests & Shared Summary Strip */}
      {((action.signatureRequests && action.signatureRequests.length > 0) ||
        (action.sharedWith && action.sharedWith.length > 0)) && (
        <div className="p-3.5 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
          {action.signatureRequests && action.signatureRequests.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-700 flex items-center gap-1">
                <PenTool className="w-3.5 h-3.5 text-purple-600" />
                Firmas solicitadas:
              </span>
              {action.signatureRequests.map((sr) => (
                <span
                  key={sr.id}
                  className={`px-2 py-0.5 rounded border text-[11px] inline-flex items-center gap-1 ${
                    sr.status === 'firmado'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-purple-50 border-purple-200 text-purple-800 font-semibold'
                  }`}
                >
                  {sr.status === 'firmado' ? (
                    <CheckCircle className="w-3 h-3" />
                  ) : (
                    <Clock className="w-3 h-3" />
                  )}
                  <span>
                    {sr.userName.split(' ')[0]} {sr.userName.split(' ')[1] || ''} ({sr.stage.replace('_', ' ')})
                  </span>
                </span>
              ))}
            </div>
          )}

          {action.sharedWith && action.sharedWith.length > 0 && (
            <div className="flex items-center gap-1.5 text-slate-600">
              <Users className="w-3.5 h-3.5 text-blue-600" />
              <span>
                Observadores: <strong className="text-slate-900">{action.sharedWith.length}</strong>
              </span>
            </div>
          )}
        </div>
      )}

      {/* Workflow Action Banners based on current state & role */}
      {action.status === 'borrador' && !isReadOnlyMode && canSendReview && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-amber-900">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <strong>Estado actual: Borrador.</strong> Complete las secciones 1.0 a 3.0, firme la propuesta y envíela a revisión de calidad.
            </div>
          </div>
          <button
            onClick={handleSendToReview}
            className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Enviar a Revisión</span>
          </button>
        </div>
      )}

      {action.status === 'enviado_revision' && !isReadOnlyMode && (canReviewQuality || relation.pendingSignatureStages.includes('revision')) && (
        <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-blue-900">
            <CheckCircle className="w-5 h-5 text-blue-600 shrink-0" />
            <div>
              <strong>En Revisión de Calidad.</strong> El revisor puede observar y devolver la acción para corrección, o aprobar el envío a la Dirección.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsReturnPromptOpen(true)}
              className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer"
            >
              Devolver para corrección
            </button>
            <button
              onClick={handleReviewerApprove}
              className="px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              Aprobar y Enviar a Autorización
            </button>
          </div>
        </div>
      )}

      {action.status === 'pendiente_autorizacion' && !isReadOnlyMode && (canAuthorize || relation.pendingSignatureStages.includes('autorizacion')) && (
        <div className="p-4 bg-purple-50 border border-purple-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-purple-900">
            <ShieldCheck className="w-5 h-5 text-purple-600 shrink-0" />
            <div>
              <strong>Pendiente de Autorización Directiva.</strong> Registre la decisión (Sí o No), la justificación obligatoria en Sección 4.0 y selle con firma electrónica.
            </div>
          </div>
          <button
            onClick={() => {
              const why = prompt('Ingrese la justificación de la autorización (¿Por qué?):', action.section4.whyJustification || 'Se autoriza la acción de mejora para fortalecer el control y trazabilidad documental.');
              if (why) {
                const updated: ImprovementAction = {
                  ...action,
                  section4: {
                    ...action.section4,
                    decision: 'SI',
                    whyJustification: why,
                    authorizerName: currentUser.name,
                    authorizerJobTitle: currentUser.jobTitle,
                  },
                };
                onUpdateAction(updated, 'Autorización preliminar registrada.');
                triggerSignature('autorizacion', 'Autorización de Acción de Mejora', 'Autorizado', why);
              }
            }}
            className="px-4 py-2 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Emitir Autorización (SI)</span>
          </button>
        </div>
      )}

      {/* Return prompt modal if active */}
      {isReturnPromptOpen && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl space-y-3">
          <h4 className="text-xs font-bold text-rose-900">Registro de Devolución para Corrección:</h4>
          <textarea
            rows={2}
            value={returnReason}
            onChange={(e) => setReturnReason(e.target.value)}
            placeholder="Especifique las observaciones y correcciones requeridas al proponente..."
            className="w-full text-xs p-2.5 border border-rose-300 rounded-lg bg-white"
          />
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setIsReturnPromptOpen(false)}
              className="px-3 py-1.5 text-xs text-slate-600 bg-white border border-slate-300 rounded"
            >
              Cancelar
            </button>
            <button
              onClick={handleReturnForCorrection}
              className="px-4 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded"
            >
              Confirmar Devolución
            </button>
          </div>
        </div>
      )}

      {/* Tabs navigation */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          onClick={() => setActiveTab('formulario')}
          className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'formulario'
              ? 'border-orange-600 text-orange-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Formulario Oficial (Secciones 1.0 a 6.0)
        </button>
        <button
          onClick={() => setActiveTab('actividades')}
          className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'actividades'
              ? 'border-orange-600 text-orange-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>Actividades ({action.section5.activities.length})</span>
          <span className="text-[10px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded">
            {action.section5.generalProgress}%
          </span>
        </button>
        <button
          onClick={() => setActiveTab('cambios')}
          className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'cambios'
              ? 'border-orange-600 text-orange-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>Solicitudes de Cambio</span>
          <span className="text-[10px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded">
            {action.changeRequests.length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('auditoria')}
          className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'auditoria'
              ? 'border-orange-600 text-orange-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Trazabilidad y Auditoría ({action.historyLogs.length})
        </button>
      </div>

      {/* ================= TAB 1: FORMULARIO OFICIAL ================= */}
      {activeTab === 'formulario' && (
        <div className="space-y-6">
          
          {/* Header Box Notice */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between text-xs gap-3">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-700">Código Documental:</span>
              <span className="font-mono bg-white px-2 py-0.5 rounded border border-slate-200">{action.documentCode}</span>
              <span className="font-bold text-slate-700 ml-2">Revisión:</span>
              <span className="font-mono bg-white px-2 py-0.5 rounded border border-slate-200">{action.documentRevision}</span>
            </div>
            {isSection1To4Locked && (
              <div className="flex items-center gap-1.5 text-slate-500">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>Secciones 1.0 a 4.0 bloqueadas por firma de autorización</span>
              </div>
            )}
          </div>

          {/* 1.0 DESCRIPCION DE LA SITUACIÓN ACTUAL */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-[#FEF08A] px-4 py-2.5 border-b border-slate-300 flex items-center justify-between">
              <h2 className="text-xs font-black text-slate-900 uppercase">
                1.0.- DESCRIPCION DE LA SITUACIÓN ACTUAL
              </h2>
              <span className="text-xs font-mono font-bold text-slate-800">
                FECHA: {action.section1.date}
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Descripción Detallada:
                </label>
                <p className="text-xs text-slate-800 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200 text-justify">
                  {action.section1.description}
                </p>
              </div>

              {/* Signature block section 1.0 */}
              <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500">Propone Acción:</div>
                  <div className="text-sm font-bold text-slate-900 uppercase">{action.section1.proponentName}</div>
                  <div className="text-[11px] text-slate-400">{action.section1.proponentJobTitle}</div>
                </div>

                <div>
                  {action.section1.signature ? (
                    <SignatureStamp
                      signature={action.section1.signature}
                      signerName={action.section1.proponentName}
                      stageName="Propuesta"
                    />
                  ) : !isReadOnlyMode && (db.hasPermission(currentUser, 'crear_acciones') || db.hasPermission(currentUser, 'firmar_electronica') || relation.pendingSignatureStages.includes('propuesta')) ? (
                    <button
                      onClick={() => triggerSignature('propuesta', 'Propuesta de Acción de Mejora', 'Propuesta', action.section1.description)}
                      className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-orange-400" />
                      <span>Firmar Propuesta (Sección 1.0)</span>
                    </button>
                  ) : (
                    <div className="text-xs text-slate-400 italic">Pendiente de firma del proponente</div>
                  )}
                </div>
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
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-800 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200 text-justify">
                {action.section2.description}
              </p>
              {action.section2.expectedObjective && (
                <div className="text-xs text-slate-600 bg-slate-50/50 p-2.5 rounded border border-slate-100">
                  <strong>Objetivo esperado:</strong> {action.section2.expectedObjective}
                </div>
              )}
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
              <p className="text-xs text-slate-800 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200 text-justify">
                {action.section3.benefitsSummaryText}
              </p>

              {/* Structured benefits breakdown */}
              {action.section3.items.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="p-2 font-semibold">Tipo de Beneficio</th>
                        <th className="p-2 font-semibold">Descripción</th>
                        <th className="p-2 font-semibold">Indicador</th>
                        <th className="p-2 font-semibold text-right">Meta</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {action.section3.items.map((b) => (
                        <tr key={b.id}>
                          <td className="p-2 font-bold text-orange-700">{b.type}</td>
                          <td className="p-2 text-slate-800">{b.description}</td>
                          <td className="p-2 text-slate-600">{b.indicator}</td>
                          <td className="p-2 text-right font-mono font-bold">{b.expectedValue} {b.unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* 4.0 AUTORIZACIÓN DE LA ACCIÓN DE MEJORA */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-[#FEF08A] px-4 py-2.5 border-b border-slate-300 flex items-center justify-between">
              <h2 className="text-xs font-black text-slate-900 uppercase">
                4.0.- AUTORIZACIÓN DE LA ACCIÓN DE MEJORA
              </h2>
              <div className="flex items-center gap-4 text-xs font-black">
                <span className={`px-2.5 py-0.5 rounded border ${action.section4.decision === 'SI' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-400 border-slate-300'}`}>
                  SI {action.section4.decision === 'SI' && '✓'}
                </span>
                <span className={`px-2.5 py-0.5 rounded border ${action.section4.decision === 'NO' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-400 border-slate-300'}`}>
                  NO {action.section4.decision === 'NO' && '✓'}
                </span>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ¿POR QUÉ? (Justificación Técnica Directiva):
                </label>
                <p className="text-xs text-slate-800 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200 text-justify">
                  {action.section4.whyJustification || '(Pendiente de autorización)'}
                </p>
              </div>

              {/* Authorizer Signature */}
              <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500">Autorizó:</div>
                  <div className="text-sm font-bold text-slate-900 uppercase">{action.section4.authorizerName}</div>
                  <div className="text-[11px] text-slate-400">{action.section4.authorizerJobTitle}</div>
                </div>

                <div>
                  {action.section4.signature ? (
                    <SignatureStamp
                      signature={action.section4.signature}
                      signerName={action.section4.authorizerName}
                      stageName="Autorización"
                    />
                  ) : (
                    <div className="text-xs text-slate-400 italic">Pendiente de firma directiva</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 6.0 EVALUACIÓN DE LA EFECTIVIDAD */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-[#FEF08A] px-4 py-2.5 border-b border-slate-300 flex items-center justify-between">
              <h2 className="text-xs font-black text-slate-900 uppercase">
                6.0.- EVALUACIÓN DE LA EFECTIVIDAD DE LA ACCIÓN DE MEJORA
              </h2>
              {action.section6?.result && (
                <span className="font-bold text-xs bg-white px-2 py-0.5 rounded border border-slate-300 text-slate-900">
                  Resultado: {action.section6.result}
                </span>
              )}
            </div>

            <div className="p-5 space-y-4">
              {action.section6 ? (
                <>
                  <p className="text-xs text-slate-800 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200 text-justify">
                    {action.section6.description}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
                    <div>
                      <span className="text-slate-500 font-medium">Indicadores Evaluados:</span>
                      <p className="font-semibold text-slate-800 mt-0.5">{action.section6.evaluatedIndicators}</p>
                    </div>
                    <div>
                      <span className="text-slate-500 font-medium">Valor Obtenido vs Esperado:</span>
                      <p className="font-semibold text-emerald-800 mt-0.5">{action.section6.obtainedValue}</p>
                    </div>
                  </div>

                  {/* Verifier signature block */}
                  <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-slate-500">Verificó: Nombre y Fecha</div>
                      <div className="text-sm font-bold text-slate-900 uppercase">{action.section6.verifierName}</div>
                      <div className="text-xs font-mono text-slate-500 mt-0.5">{action.section6.evaluationDate}</div>
                    </div>

                    <div>
                      {action.section6.verifierSignature ? (
                        <SignatureStamp
                          signature={action.section6.verifierSignature}
                          signerName={action.section6.verifierName}
                          stageName="Evaluación de Efectividad"
                        />
                      ) : !isReadOnlyMode && (canVerifyEffectiveness || relation.pendingSignatureStages.includes('evaluacion_efectividad')) ? (
                        <button
                          onClick={() => triggerSignature('evaluacion_efectividad', 'Evaluación de Efectividad', 'Efectividad Verificada', action.section6!.description)}
                          className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <CheckCircle className="w-4 h-4" />
                          <span>Firmar Verificación de Efectividad</span>
                        </button>
                      ) : (
                        <div className="text-xs text-slate-400 italic">Pendiente de firma de verificación</div>
                      )}
                    </div>
                  </div>

                  {/* Complementary action button if Partial or Not Effective */}
                  {(action.section6.result === 'Parcialmente efectiva' || action.section6.result === 'No efectiva') && !isReadOnlyMode && canCreateComplementary && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between gap-4">
                      <div className="text-xs text-amber-900">
                        El resultado de efectividad no fue total. Se recomienda aperturar una Acción de Mejora Complementaria vinculada.
                      </div>
                      <button
                        onClick={handleCreateComplementaryAction}
                        className="px-3 py-1.5 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg shrink-0 cursor-pointer"
                      >
                        Crear Acción Complementaria
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="p-6 text-center bg-slate-50 rounded-lg border border-slate-200 space-y-3">
                  <p className="text-xs text-slate-500">
                    La evaluación de efectividad se completará tras la conclusión de las actividades de implementación.
                  </p>
                  {!isReadOnlyMode && (action.status === 'pendiente_evaluacion' || action.status === 'en_implementacion') && canVerifyEffectiveness && (
                    <button
                      onClick={() => {
                        const desc = prompt('Ingrese el informe de evaluación de efectividad:', 'La efectividad se evaluó verificando el cumplimiento de los indicadores y reducción del seguimiento manual.');
                        if (desc) {
                          const updated: ImprovementAction = {
                            ...action,
                            status: 'en_evaluacion',
                            section6: {
                              description: desc,
                              result: 'Efectiva',
                              evaluatedIndicators: 'Cumplimiento de objetivos',
                              expectedValue: '100%',
                              obtainedValue: '100% de efectividad comprobada',
                              evidencesSummary: 'Reportes del sistema',
                              evaluationDate: new Date().toLocaleDateString('es-EC'),
                              verifierName: currentUser.name,
                              complementaryActionRequired: false,
                            },
                          };
                          onUpdateAction(updated, 'Evaluación de efectividad formulada.');
                        }
                      }}
                      className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs"
                    >
                      Registrar Evaluación de Efectividad
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

        </div>
      )}

      {/* ================= TAB 2: ACTIVIDADES DE IMPLEMENTACIÓN (5.0) ================= */}
      {activeTab === 'actividades' && (
        <div className="space-y-6">
          <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CheckSquare className="w-5 h-5 text-orange-600" />
                <span>5.0.- Implementación de la Acción</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Gestión dinámica de actividades, responsables, semáforo de fechas y evidencias adjuntas.
              </p>
            </div>

            <div className="flex items-center gap-3">
              {canManageActivities && (
                <button
                  onClick={() => {
                    setActivityToEdit(null);
                    setIsActivityModalOpen(true);
                  }}
                  disabled={isEntireFormLocked}
                  className="px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Agregar Actividad</span>
                </button>
              )}
            </div>
          </div>

          {/* Progress meter strip */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs space-y-2">
            <div className="flex justify-between text-xs font-semibold text-slate-700">
              <span>Avance Global Ponderado:</span>
              <span className="font-mono text-sm font-bold text-orange-600">
                {action.section5.generalProgress}%
              </span>
            </div>
            <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
              <div
                className="bg-orange-600 h-full rounded-full transition-all duration-300"
                style={{ width: `${action.section5.generalProgress}%` }}
              />
            </div>
          </div>

          {/* Table of Activities */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="w-12 p-3 text-center font-bold">No.</th>
                    <th className="p-3 font-semibold">Actividad y Alcance</th>
                    <th className="w-40 p-3 font-semibold">Responsable</th>
                    <th className="w-28 p-3 font-semibold text-center">Fin Plan</th>
                    <th className="w-24 p-3 font-semibold text-center">Avance</th>
                    <th className="w-28 p-3 font-semibold text-center">Estado</th>
                    <th className="w-24 p-3 text-right font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {action.section5.activities.map((act) => {
                    return (
                      <tr key={act.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-3 text-center font-bold font-mono text-slate-700 align-top">
                          {act.consecutiveNumber}
                        </td>
                        <td className="p-3 align-top space-y-1">
                          <div className="font-bold text-slate-900">{act.activity}</div>
                          {act.description && (
                            <p className="text-[11px] text-slate-500 leading-relaxed">{act.description}</p>
                          )}
                          {act.attachments.length > 0 && (
                            <div className="flex items-center gap-1.5 text-[10px] text-blue-600 pt-1">
                              <Paperclip className="w-3 h-3" />
                              <span>{act.attachments.length} anexo(s) adjuntos</span>
                            </div>
                          )}
                        </td>
                        <td className="p-3 font-medium text-slate-700 align-top">
                          {act.responsible}
                        </td>
                        <td className="p-3 font-mono text-center align-top whitespace-nowrap">
                          {act.plannedEndDate}
                        </td>
                        <td className="p-3 text-center align-top font-mono font-bold">
                          {act.progressPercentage}%
                        </td>
                        <td className="p-3 text-center align-top">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            act.status === 'completada' ? 'bg-emerald-100 text-emerald-800' :
                            act.status === 'en_curso' ? 'bg-blue-100 text-blue-800' :
                            act.status === 'bloqueada' ? 'bg-rose-100 text-rose-800' :
                            'bg-slate-100 text-slate-700'
                          }`}>
                            {act.status}
                          </span>
                        </td>
                        <td className="p-3 text-right align-top space-x-1">
                          {!isEntireFormLocked && canManageActivities && (
                            <>
                              <button
                                onClick={() => {
                                  setActivityToEdit(act);
                                  setIsActivityModalOpen(true);
                                }}
                                className="p-1 text-slate-500 hover:text-slate-900 rounded"
                                title="Editar"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteActivity(act.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                title="Eliminar"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {action.section5.activities.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400 italic">
                        No hay actividades registradas en la sección 5.0 aún.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Close implementation button if 100% and not yet closed */}
          {!isReadOnlyMode && action.status === 'en_implementacion' && action.section5.generalProgress === 100 && (canManageActivities || relation.pendingSignatureStages.includes('implementacion_cierre')) && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
              <div className="text-xs text-emerald-900">
                <strong>Todas las actividades han alcanzado el 100% de avance.</strong> El responsable técnico puede firmar la conclusión de la implementación.
              </div>
              <button
                onClick={() => triggerSignature('implementacion_cierre', 'Conclusión de Implementación Técnica', 'Implementación Concluida', '100% de actividades culminadas satisfactoriamente.')}
                className="px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <CheckCircle className="w-4 h-4" />
                <span>Firmar Cierre de Implementación</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 3: SOLICITUDES DE CAMBIO ================= */}
      {activeTab === 'cambios' && (
        <div className="space-y-6">
          <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <GitPullRequest className="w-5 h-5 text-blue-600" />
                <span>Solicitudes Formales de Cambio Controlado</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Mecanismo estricto para modificar secciones bloqueadas tras la firma de autorización sin romper la inmutabilidad histórica.
              </p>
            </div>

            {!isReadOnlyMode && canRequestChanges && (
              <button
                onClick={() => setIsChangeReqModalOpen(true)}
                className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nueva Solicitud de Cambio</span>
              </button>
            )}
          </div>

          <div className="space-y-3">
            {action.changeRequests.map((req) => (
              <div key={req.id} className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-slate-900">{req.affectedSection}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500 font-mono">{new Date(req.requestedAt).toLocaleDateString('es-EC')}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-600">Por: <strong>{req.requesterName}</strong></span>
                  </div>

                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                    req.status === 'aprobada' ? 'bg-emerald-100 text-emerald-800' :
                    req.status === 'rechazada' ? 'bg-rose-100 text-rose-800' :
                    'bg-amber-100 text-amber-800'
                  }`}>
                    {req.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
                    <div className="text-[10px] font-bold text-slate-500 uppercase mb-1">Valor Anterior:</div>
                    <p className="text-slate-600">{req.previousValue}</p>
                  </div>
                  <div className="p-2.5 bg-blue-50/50 rounded border border-blue-200">
                    <div className="text-[10px] font-bold text-blue-700 uppercase mb-1">Valor Propuesto:</div>
                    <p className="text-slate-900 font-medium">{req.proposedValue}</p>
                  </div>
                </div>

                <div className="text-xs text-slate-600">
                  <strong>Justificación:</strong> {req.justification}
                </div>

                {req.status === 'pendiente' && canApproveChanges && (
                  <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                    <button
                      onClick={() => handleApproveChangeRequest(req.id)}
                      className="px-4 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs"
                    >
                      Aprobar e Incrementar Versión (+1.0)
                    </button>
                  </div>
                )}
              </div>
            ))}

            {action.changeRequests.length === 0 && (
              <div className="p-12 text-center bg-white border border-slate-200 rounded-xl space-y-2">
                <GitPullRequest className="w-8 h-8 text-slate-300 mx-auto" />
                <h4 className="text-sm font-bold text-slate-700">Sin solicitudes de cambio</h4>
                <p className="text-xs text-slate-400">
                  No se han registrado solicitudes de modificación posterior a la firma para esta acción.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 4: AUDITORÍA Y TRAZABILIDAD ================= */}
      {activeTab === 'auditoria' && (
        <div className="space-y-6">
          <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="w-5 h-5 text-orange-600" />
              <span>Bitácora Inmutable de Cambios y Trazabilidad</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Registro secuencial de eventos, firmas electrónicas y transiciones de estado para el folio {action.folio}.
            </p>
          </div>

          <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-4">
            <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
              {action.historyLogs.map((log, index) => (
                <div key={index} className="relative space-y-1">
                  <div className="absolute -left-[23px] top-1 w-3 h-3 rounded-full bg-orange-600 ring-4 ring-white" />
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-slate-500">{log.date}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-semibold text-slate-900">{log.action}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500 font-medium">Por: {log.userName}</span>
                  </div>
                  <p className="text-xs text-slate-700 bg-slate-50 p-2 rounded border border-slate-100">
                    {log.details}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODALS */}
      <SignatureModal
        isOpen={isSignModalOpen}
        onClose={() => setIsSignModalOpen(false)}
        onConfirm={handleSignatureConfirmed}
        currentUser={currentUser}
        action={action}
        stage={signStage}
        stageTitle={signStageTitle}
        decisionText={signDecisionText}
        summaryText={signSummaryText}
      />

      <ChangeRequestModal
        isOpen={isChangeReqModalOpen}
        onClose={() => setIsChangeReqModalOpen(false)}
        onSubmit={handleChangeRequestSubmit}
        currentUser={currentUser}
        action={action}
      />

      <ActivityModal
        isOpen={isActivityModalOpen}
        onClose={() => {
          setIsActivityModalOpen(false);
          setActivityToEdit(null);
        }}
        onSave={handleSaveActivity}
        currentUser={currentUser}
        activityToEdit={activityToEdit}
        nextConsecutive={action.section5.activities.length + 1}
      />

      <ShareActionModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        action={action}
        currentUser={currentUser}
        onActionUpdated={(updated) => onUpdateAction(updated, `Configuración de observadores actualizada en ${action.folio}`)}
      />

      <RequestSignatureModal
        isOpen={isReqSigModalOpen}
        onClose={() => setIsReqSigModalOpen(false)}
        action={action}
        currentUser={currentUser}
        onActionUpdated={(updated) => onUpdateAction(updated, `Solicitud de firma registrada en ${action.folio}`)}
      />

    </div>
  );
};
