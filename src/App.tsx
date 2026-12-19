import { MistakeBankModal } from './components/MistakeBankModal';
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildMistakeBank } from './data/mistakeBank';
import { BookMarked, Cloud, CloudOff, Crown, Loader2, MessageCircle, Settings, Sparkles } from 'lucide-react';
import { BatchClassWorkspace } from './components/BatchClassWorkspace';
import { deductBatchLessons, getClassGroups } from './data/classBatch';
import { AiWorkspace } from './components/AiWorkspace';
import { ExportPreview } from './components/ExportPreview';
import { PricingModal } from './components/PricingModal';
import { StudentSidebar } from './components/StudentSidebar';
import { FeedbackHistory } from './components/FeedbackHistory';
import { StudyRoomPanel } from './components/StudyRoomPanel';
import { WechatTemplatesModal } from './components/WechatTemplatesModal';
import { EnglishStudioPanel } from './components/EnglishStudioPanel';
import { LegalPage } from './components/LegalPage';
import { SupportContact } from './components/SupportContact';
import { StorageBackupModal } from './components/StorageBackupModal';
import { fetchServiceHealth, type ServiceHealth } from './services/health';
import { createInitialReport, DEMO_PRESETS, switchReportSubject } from './data/presets';
import type { WorkspaceData } from './data/storage';
import { storageRepository } from './services/storageRepository';
import { getStudentLimit, PLAN_LABELS } from './data/plans';
import { analyzeMistakeAndGenerateReport } from './services/aiAnalyzer';
import { createWorkspaceSync, SyncStatus } from './services/workspaceSync';
import { FeedbackReport, PerformanceScores, Student, StudioSettings, SubjectType } from './types';

const InstitutionDashboardModal = lazy(() => import('./components/InstitutionDashboardModal').then((module) => ({ default: module.InstitutionDashboardModal })));

type Panel = 'students' | 'workspace' | 'export';
const PANELS: { id: Panel; label: string }[] = [
  { id: 'students', label: '学生管理' },
  { id: 'workspace', label: 'AI错题工作台' },
  { id: 'export', label: '家长长图/A4打印单' },
];
const STUDY_SCENE = { id: 'study', label: '晚托伴学核销' } as const;

export function App() {
  const [health, setHealth] = useState<ServiceHealth | null>(null);
  const [healthError, setHealthError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetchServiceHealth(controller.signal).then(setHealth).catch(() => {
      if (!controller.signal.aborted) setHealthError(true);
    });
    return () => controller.abort();
  }, []);
  const pathname = window.location.pathname.replace(/\/$/, '') || '/';
  if (pathname === '/privacy' || pathname === '/terms') return <LegalPage kind={pathname === '/privacy' ? 'privacy' : 'terms'} health={health} />;
  return <WorkspaceApp health={health} healthError={healthError} onDemoMode={() => {
    setHealth((previous) => ({ supportWechatId: '', supportEmail: '', supportQrUrl: '', icpBeian: '', ...previous, llmConfigured: false }));
  }} />;
}

function WorkspaceApp({ health, healthError, onDemoMode }: {
  health: ServiceHealth | null; healthError: boolean; onDemoMode: () => void;
}) {
  const [initial] = useState(storageRepository.loadLocal);
  const [data, setWorkspaceData] = useState(initial.data);
  const setData = useCallback((update: React.SetStateAction<WorkspaceData>) => {
    setWorkspaceData((previous) => {
      const next = typeof update === 'function' ? update(previous) : update;
      return next === previous ? previous : { ...next, updatedAt: new Date().toISOString() };
    });
  }, []);
  const handleUpdateSettings = useCallback((patch: Partial<StudioSettings>) => {
    // Redeeming on a new device must not make an untouched workspace newer than cloud teaching data.
    const update = (previous: WorkspaceData) => ({ ...previous, settings: { ...previous.settings, ...patch } });
    if (patch.activationCode !== undefined) setWorkspaceData(update);
    else setData(update);
  }, [setData]);
  const [showInstitutionDashboard, setShowInstitutionDashboard] = useState(false);
  const [backupClock, setBackupClock] = useState(() => new Date());
  const remindBackup = storageRepository.shouldRemindBackup(data, backupClock);
  const unbackedCount = storageRepository.getUnbackedReportCount(data);
  const mistakeCount = useMemo(() => buildMistakeBank(data.reportsByStudent, data.students, data.classGroups).length,
    [data.reportsByStudent, data.students, data.classGroups]);
  useEffect(() => {
    const timer = window.setInterval(() => setBackupClock(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const [canPersist, setCanPersist] = useState(!initial.error);
  const [showMistakeBank, setShowMistakeBank] = useState(false);
  const [showStorageModal, setShowStorageModal] = useState(false);
  const [storageError, setStorageError] = useState(initial.error);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const { students, settings, theme, selectedStudentId } = data;
  const selectedStudent = students.find((student) => student.id === selectedStudentId) ?? students[0];
  const reports = data.reportsByStudent[selectedStudent.id];
  const report = reports.find((item) => item.id === data.selectedReportIds[selectedStudent.id]) ?? reports[0];
  const [subject, setSubject] = useState<SubjectType>(report.subject);
  const [mistakeText, setMistakeText] = useState(report.originalQuestion);
  const [mistakeImage, setMistakeImage] = useState(report.mistakeImage);
  const [mistakeMode, setMistakeMode] = useState<'single' | 'batch'>('single');
  const activeClass = getClassGroups(students, data.classGroups).find((group) => group.id === data.selectedClassId) ?? getClassGroups(students, data.classGroups)[0];
  const batchSession = data.batchSessionsByClass?.[activeClass.id];
  const batchEntries = students.filter((student) => activeClass.studentIds.includes(student.id)).flatMap((student) => {
    const saved = data.reportsByStudent[student.id]?.find((report) => report.id === batchSession?.publishedReportIds?.[student.id]);
    return saved ? [{ student, report: saved }] : [];
  });
  const [deductLesson, setDeductLesson] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const generatingRef = useRef(false);
  const [activePanel, setActivePanel] = useState<Panel>('workspace');
  const [mode, setMode] = useState<'mistakes' | 'study' | 'english'>(() =>
    new URLSearchParams(window.location.search).get('mode') === 'study' ? 'study' : 'mistakes');
  const [showMoreScenes, setShowMoreScenes] = useState(false);
  const moreScenesRef = useRef<HTMLDivElement>(null);
  const moreScenesButtonRef = useRef<HTMLButtonElement>(null);
  const [studyDate, setStudyDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const panels = mode === 'study'
    ? [{ id: 'students' as const, label: '学生管理' }, { id: 'workspace' as const, label: '晚托记录与日报' }]
    : mode === 'english'
      ? [{ id: 'students' as const, label: '学生管理' }, { id: 'workspace' as const, label: '英语精批与默写' }]
      : PANELS;
  const [showWechatTemplates, setShowWechatTemplates] = useState(false);
  const [showPricingModal, setShowPricingModal] = useState(false);
  const [upgradePrompt, setUpgradePrompt] = useState<string>();
  const openPricing = (reason?: string) => {
    setUpgradePrompt(reason);
    setShowMistakeBank(false);
    setShowPricingModal(true);
  };
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ state: 'local' });
  const [redemption, setRedemption] = useState(0);
  const dataRef = useRef(data);
  dataRef.current = data;
  const syncRef = useRef<ReturnType<typeof createWorkspaceSync> | null>(null);
  const backupRestoreRef = useRef(false);
  const masterySyncRequestedRef = useRef(false);



  useEffect(() => {
    if (!showMoreScenes) return;
    const dismissOutside = (event: PointerEvent) => {
      if (!moreScenesRef.current?.contains(event.target as Node)) setShowMoreScenes(false);
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowMoreScenes(false);
        moreScenesButtonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, [showMoreScenes]);

  useEffect(() => {
    if (!settings.activationCode) {
      setSyncStatus({ state: 'local' });
      return;
    }
    const sync = createWorkspaceSync({
      repository: storageRepository,
      code: settings.activationCode,
      replaceCloud: backupRestoreRef.current,
      getWorkspace: () => dataRef.current,
      restore: (cloud) => {
        dataRef.current = cloud;
        setWorkspaceData(cloud);
        const selected = cloud.reportsByStudent[cloud.selectedStudentId]
          .find((item) => item.id === cloud.selectedReportIds[cloud.selectedStudentId])!;
        // The same report ID may have newer image/text content on another device.
        setSubject(selected.subject);
        setMistakeText(selected.originalQuestion);
        setMistakeImage(selected.mistakeImage);
      },
      onStatus: setSyncStatus,
    });
    backupRestoreRef.current = false;
    syncRef.current = sync;
    void sync.start();
    const reconnect = () => { void sync.syncNow(); };
    window.addEventListener('online', reconnect);
    return () => {
      sync.dispose();
      syncRef.current = null;
      window.removeEventListener('online', reconnect);
    };
  }, [settings.activationCode, redemption]);

  useEffect(() => {
    if (masterySyncRequestedRef.current) {
      masterySyncRequestedRef.current = false;
      void syncRef.current?.syncNow();
    } else syncRef.current?.changed();
  }, [data]);

  useEffect(() => {
    // Do not overwrite an unreadable/unsupported archive with fallback demo data.
    if (canPersist) setStorageError(storageRepository.saveLocal(data, { preserveTimestamp: true }).error);
  }, [data, canPersist]);

  useEffect(() => {
    setSubject(report.subject);
    setMistakeText(report.originalQuestion);
    setMistakeImage(report.mistakeImage);
    // Input drafts follow the selected report, not every report-field edit.
  }, [report.id]);

  const handleUpdateReport = (patch: Partial<FeedbackReport>) => {
    setData((prev) => ({
      ...prev,
      reportsByStudent: {
        ...prev.reportsByStudent,
        [selectedStudent.id]: prev.reportsByStudent[selectedStudent.id].map((item) =>
          item.id === report.id ? { ...item, ...patch,
            ...(item.mistakes?.length && !Object.prototype.hasOwnProperty.call(patch, 'mistakes') ? { mistakes: item.mistakes.map((mistake, index) => index === 0 ? {
              ...mistake, ...Object.fromEntries(Object.entries(patch).filter(([key]) => ['mistakeImage', 'originalQuestion', 'errorCause', 'knowledgeTags', 'solutionSteps', 'variants'].includes(key))),
            } : mistake) } : {}),
          } : item),
      },
    }));
  };

  const handleSelectStudent = (id: string) => {
    setData((prev) => {
      const groups = getClassGroups(prev.students, prev.classGroups);
      const group = groups.find((group) => group.id === prev.selectedClassId && group.studentIds.includes(id)) ?? groups.find((group) => group.studentIds.includes(id));
      return { ...prev, selectedStudentId: id, ...(group ? { selectedClassId: group.id } : {}) };
    });
    setActivePanel('workspace');
  };

  const handleToggleMastery = (id: string) => {
    masterySyncRequestedRef.current = true;
    setData((prev) => ({
      ...prev,
      reportsByStudent: {
        ...prev.reportsByStudent,
        [selectedStudent.id]: prev.reportsByStudent[selectedStudent.id].map((item) =>
          item.id === id && !item.isDraft ? {
            ...item, mastery_status: item.mastery_status === 'mastered' ? 'pending' : 'mastered',
          } : item),
      },
    }));
  };

  const handleAddStudent = (newStudent: Omit<Student, 'id' | 'lastFeedbackDate'>, classId?: string) => {
    const limit = getStudentLimit(settings.planName);
    if (students.length >= limit) { openPricing(`当前${PLAN_LABELS[settings.planName]}已达到 ${limit} 名学生上限，升级后可继续添加学生。`); return; }
    const created: Student = { ...newStudent, id: `stu-${crypto.randomUUID()}`, lastFeedbackDate: '暂无反馈' };
    const draft = createInitialReport(created);
    setData((prev) => ({
      ...prev,
      students: [created, ...prev.students],
      classGroups: (prev.classGroups ?? []).map((group) => group.id === classId ? { ...group, studentIds: [...group.studentIds, created.id] } : group),
      selectedStudentId: created.id,
      reportsByStudent: { ...prev.reportsByStudent, [created.id]: [draft] },
      selectedReportIds: { ...prev.selectedReportIds, [created.id]: draft.id },
    }));
    setActivePanel('workspace');
  };

  const handleAdjustLesson = (id: string, delta: number) => {
    setData((prev) => ({
      ...prev,
      students: prev.students.map((student) => student.id === id ? {
        ...student,
        remainingLessons: Math.max(0, student.remainingLessons + delta),
        totalLessons: Math.max(student.totalLessons, student.remainingLessons + delta),
      } : student),
    }));
  };

  const startDraft = (draft = createInitialReport(selectedStudent)) => {
    setData((prev) => ({
      ...prev,
      reportsByStudent: {
        ...prev.reportsByStudent,
        [selectedStudent.id]: [draft, ...prev.reportsByStudent[selectedStudent.id]],
      },
      selectedReportIds: { ...prev.selectedReportIds, [selectedStudent.id]: draft.id },
    }));
    setActivePanel('workspace');
  };

  const handleLoadPreset = (presetKey: string) => {
    const preset = DEMO_PRESETS[presetKey];
    if (!preset) return;
    const draft: FeedbackReport = {
      ...createInitialReport(selectedStudent),
      subject: preset.subject,
      originalQuestion: preset.originalQuestion,
      errorCause: preset.errorCause,
      knowledgeTags: [...preset.knowledgeTags],
      solutionSteps: [...preset.solutionSteps],
      variants: preset.variants.map((variant) => ({ ...variant })),
      teacherComment: preset.teacherComment.replace(/子轩|语桐|明远/, selectedStudent.name.slice(-2)),
      nextStepPlan: preset.nextStepPlan,
    };
    // Loading a sample must not overwrite a previously generated report.
    startDraft(draft);
  };

  const handleSubjectChange = (value: SubjectType) => {
    if (value === subject) return;
    const updated = switchReportSubject(report, value, mistakeText, mistakeImage);
    if (report.isDraft) handleUpdateReport(updated);
    else startDraft({ ...updated, id: `rep-${crypto.randomUUID()}`, date: new Date().toLocaleDateString('sv-SE') });
    setSubject(value); setMistakeText(updated.originalQuestion); setMistakeImage(updated.mistakeImage);
  };

  const handleGenerate = async () => {
    if (generatingRef.current) return;
    if (settings.planName === '免费体验版' && settings.aiCreditsLeft <= 0) {
      setShowPricingModal(true);
      return;
    }
    generatingRef.current = true;
    setIsGenerating(true);
    setGenerationError(null);
    try {
      const lessonDelta = deductLesson && selectedStudent.remainingLessons > 0 ? 1 : 0;
      const generated = await analyzeMistakeAndGenerateReport({
        student: selectedStudent, subject, mistakeText, mistakeImage,
        teacherVoiceNote: report.teacherVoiceNote,
        performance: report.performance, deductLesson: lessonDelta, settings,
      });
      setData((prev) => {
        // The request belongs to its original student even if selection changed while awaiting AI.
        const currentStudent = prev.students.find((student) => student.id === selectedStudent.id);
        // A backup import may have replaced the request's workspace while AI was pending.
        if (!currentStudent || !prev.reportsByStudent[selectedStudent.id]?.some((item) => item.id === report.id)) return prev;
        const isDemo = generated.generationMode === 'demo';
        const deducted = isDemo ? 0 : Math.min(lessonDelta, currentStudent.remainingLessons);
        const updatedStudent = {
          ...currentStudent,
          remainingLessons: currentStudent.remainingLessons - deducted,
          lastFeedbackDate: isDemo ? currentStudent.lastFeedbackDate : generated.date,
        };
        const saved: FeedbackReport = {
          ...generated,
          id: `rep-${crypto.randomUUID()}`,
          isDraft: isDemo,
          lessonDeducted: deducted,
          studentSnapshot: updatedStudent,
          studioSnapshot: {
            studioName: settings.studioName,
            teacherName: settings.teacherName,
            slogan: settings.slogan,
            hideWatermark: settings.hideWatermark,
          },
        };
        return {
          ...prev,
          students: prev.students.map((student) => student.id === selectedStudent.id ? updatedStudent : student),
          settings: { ...prev.settings, aiCreditsLeft: Math.max(0, prev.settings.aiCreditsLeft - 1) },
          reportsByStudent: {
            ...prev.reportsByStudent,
            [selectedStudent.id]: [saved, ...prev.reportsByStudent[selectedStudent.id]
              .filter((item) => !(item.id === report.id && item.isDraft))],
          },
          selectedReportIds: { ...prev.selectedReportIds, [selectedStudent.id]: saved.id },
        };
      });
      if (generated.generationMode === 'demo') {
        onDemoMode();
        setGenerationError('已生成本地演示草稿，未扣课时，也未计入正式课后记录。连接实时模型后可生成正式反馈。');
      }
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : '生成失败，请重试。本次未扣课时。');
    } finally {
      generatingRef.current = false;
      setIsGenerating(false);
    }
  };

  const handleUpdatePerformance = (key: keyof PerformanceScores, score: number) => {
    handleUpdateReport({ performance: { ...report.performance, [key]: score } });
  };

  return (
    <div className="app-shell h-dvh flex flex-col overflow-hidden bg-[#F6F5F0]">
      {/* Top Navigation */}
      <header className="no-print min-h-14 py-2 bg-white border-b border-stone-200/80 px-3 sm:px-4 lg:px-6 flex flex-wrap gap-y-2 items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-xl bg-[#0F5132] text-white flex items-center justify-center shadow-xs">
            <BookMarked className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-slate-900 tracking-tight">
                青藤学情 AI
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/70">
                <Sparkles className="w-2.5 h-2.5" />
                课后学情与错题整理工具
              </span>
            </div>
          </div>
        </div>

        <div className="app-mode-switch" role="group" aria-label="业务模式">
          {([{ id: 'mistakes', label: '课后错题提分' }, { id: 'english', label: '英语词文精批' }] as const).map((item) => (
            <button type="button" key={item.id} aria-pressed={mode === item.id} onClick={() => { setMode(item.id); setActivePanel('workspace'); setShowMoreScenes(false); }}>{item.label}</button>
          ))}
          <div
            ref={moreScenesRef}
            className="relative flex"
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setShowMoreScenes(false);
            }}
          >
            <button
              ref={moreScenesButtonRef}
              type="button"
              aria-pressed={mode === 'study'}
              aria-expanded={showMoreScenes}
              aria-controls="more-scenes"
              aria-label={mode === STUDY_SCENE.id ? `更多场景，当前：${STUDY_SCENE.label}` : '更多场景'}
              onClick={() => setShowMoreScenes((open) => !open)}
              className="whitespace-nowrap"
            >
              更多场景 <span aria-hidden="true">▾</span>
            </button>
            {showMoreScenes && (
              <div id="more-scenes" className="absolute right-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg">
                <button
                  type="button"
                  aria-pressed={mode === 'study'}
                  className="w-full text-left hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-700"
                  onClick={() => {
                    setMode(STUDY_SCENE.id);
                    setActivePanel('workspace');
                    setShowMoreScenes(false);
                    moreScenesButtonRef.current?.focus();
                  }}
                >
                  晚托/自习室专用 · {STUDY_SCENE.label}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap w-full sm:w-auto items-center gap-1 sm:gap-2">
          <button type="button" className="batch-button" onClick={() => setShowInstitutionDashboard(true)}>机构看板</button>
          <button type="button" className="batch-button" onClick={() => setShowMistakeBank(true)}>错题库{mistakeCount > 0 && <span className="ml-1 rounded-full bg-stone-100 px-1.5 text-xs text-slate-600" aria-live="polite">({mistakeCount})</span>}</button>
          <button type="button" onClick={() => setShowWechatTemplates(true)}
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 px-2 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-900 hover:bg-emerald-100">
            <MessageCircle className="w-3.5 h-3.5" />续费话术
          </button>
          <button
            type="button"
            onClick={() => setShowStorageModal(true)}
            title="数据存储与备份管理"
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full px-2 py-1.5 text-[10px] sm:text-xs text-slate-500 hover:bg-stone-100 transition cursor-pointer"
          >
            {syncStatus.state === 'syncing' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> :
              syncStatus.state === 'synced' ? <Cloud className="w-3.5 h-3.5 text-emerald-700" /> :
                <CloudOff className="w-3.5 h-3.5" />}
            {remindBackup && <span role="img" aria-label="建议导出完整备份" className="h-2 w-2 rounded-full bg-amber-500" />}
            <span aria-live="polite">
              {syncStatus.state === 'syncing' ? '同步中...' : syncStatus.state === 'synced' ?
                `云端已同步 ${syncStatus.updatedAt ? new Date(syncStatus.updatedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }) : ''}` :
                '仅本地存储'}
            </span>
            {!settings.activationCode && unbackedCount >= 5 && <span aria-live="polite" className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900">新增 {unbackedCount} 份未备份</span>}
          </button>
          <button
            type="button"
            onClick={() => setShowPricingModal(true)}
            aria-label="品牌抬头 / API 设置"
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-xs font-medium text-slate-700 transition cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">品牌抬头 / API</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPricingModal(true)}
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] sm:text-xs font-semibold transition cursor-pointer"
          >
            <Crown className="w-3.5 h-3.5 text-amber-600" />
            {settings.planName === '免费体验版' ? `免费体验（余 ${settings.aiCreditsLeft} 次）` : `${PLAN_LABELS[settings.planName]} · 合理使用`}
          </button>
        </div>
      </header>

      {(storageError || generationError) && (
        <div role="alert" className="no-print shrink-0 px-4 py-2 text-xs bg-amber-50 text-amber-900 border-b border-amber-200">
          {storageError || generationError}
        </div>
      )}

      {mode === 'mistakes' && <FeedbackHistory
        student={selectedStudent}
        reports={reports}
        selectedReportId={report.id}
        onSelect={(id) => setData((prev) => ({
          ...prev, selectedReportIds: { ...prev.selectedReportIds, [selectedStudent.id]: id },
        }))}
        onNew={() => startDraft()}
        onToggleMastery={handleToggleMastery}
      />}

      <nav className="no-print xl:hidden shrink-0 px-3 pb-3 bg-white" aria-label="工作区切换">
        <div role="tablist" aria-label="工作区" className={`grid ${mode === 'mistakes' ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 rounded-xl bg-stone-100`}>
          {panels.map((panel, index) => (
            <button
              key={panel.id}
              id={`tab-${panel.id}`}
              type="button"
              role="tab"
              aria-selected={activePanel === panel.id}
              aria-controls={`panel-${panel.id}`}
              tabIndex={activePanel === panel.id ? 0 : -1}
              onClick={() => setActivePanel(panel.id)}
              onKeyDown={(event) => {
                let next = index;
                if (event.key === 'ArrowRight') next = (index + 1) % panels.length;
                else if (event.key === 'ArrowLeft') next = (index + panels.length - 1) % panels.length;
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = panels.length - 1;
                else return;
                event.preventDefault();
                setActivePanel(panels[next].id);
                document.getElementById(`tab-${panels[next].id}`)?.focus();
              }}
              className={`min-h-11 rounded-lg px-1 text-[11px] sm:text-sm font-semibold transition cursor-pointer ${
                activePanel === panel.id ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {panel.label}
            </button>
          ))}
        </div>
      </nav>

      <main className="app-main flex-1 min-h-0 flex overflow-hidden">
        <div id="panel-students" role="tabpanel" aria-label="学生管理" className={`no-print workspace-panel w-full xl:w-[290px] shrink-0 h-full min-h-0 ${activePanel === 'students' ? 'flex' : 'hidden'} xl:flex flex-col`}>
          <StudentSidebar
            students={students}
            classGroups={data.classGroups}
            onSaveClass={(group) => setData((previous) => ({ ...previous, classGroups: previous.classGroups?.some((item) => item.id === group.id)
              ? previous.classGroups.map((item) => item.id === group.id ? group : item) : [...(previous.classGroups ?? []), group] }))}
            onBatchDeduct={(ids) => setData((previous) => ({ ...previous, students: deductBatchLessons(previous.students, ids) }))}
            selectedStudentId={selectedStudent.id}
            settings={settings}
            onSelectStudent={handleSelectStudent}
            onAddStudent={handleAddStudent}
            onAdjustLesson={handleAdjustLesson}
            onOpenWechatTemplates={(id) => { handleSelectStudent(id); setShowWechatTemplates(true); }}
            onOpenPricing={openPricing}
          />
        </div>

        {mode === 'study' ? (
          <div id="panel-workspace" role="tabpanel" aria-label="晚托记录与日报" className={`no-print flex-1 min-w-0 min-h-0 h-full flex-col ${activePanel === 'workspace' ? 'flex' : 'hidden'} xl:flex`}>
            <StudyRoomPanel
              key={`${selectedStudent.id}-${studyDate}`}
              student={selectedStudent}
              reports={reports}
              currentReport={report}
              logs={data.studyLogsByStudent?.[selectedStudent.id] ?? []}
              date={studyDate}
              onDateChange={setStudyDate}
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              theme={theme}
              onThemeChange={(nextTheme) => setData((prev) => ({ ...prev, theme: nextTheme }))}
              onUpdateLog={(log) => setData((prev) => ({
                ...prev,
                studyLogsByStudent: {
                  ...prev.studyLogsByStudent,
                  [log.studentId]: [log, ...(prev.studyLogsByStudent?.[log.studentId] ?? []).filter((item) => item.date !== log.date)]
                    .sort((a, b) => b.date.localeCompare(a.date)),
                },
              }))}
            />
          </div>
        ) : mode === 'english' ? (
          <div id="panel-workspace" role="tabpanel" aria-label="英语精批与默写" className={`no-print flex-1 min-w-0 min-h-0 h-full flex-col ${activePanel === 'workspace' ? 'flex' : 'hidden'} xl:flex`}>
            <EnglishStudioPanel
              key={selectedStudent.id}
              student={selectedStudent}
              settings={settings}
              onQuotaChange={(patch) => setData((prev) => prev.settings.activationCode === settings.activationCode
                ? { ...prev, settings: { ...prev.settings, ...patch } } : prev)}
              onOpenPricing={() => setShowPricingModal(true)}
              theme={theme}
              onThemeChange={(nextTheme) => setData((prev) => ({ ...prev, theme: nextTheme }))}
            />
          </div>
        ) : <>
        <div id="panel-workspace" role="tabpanel" aria-label="AI错题工作台" className={`no-print workspace-panel flex-1 min-w-0 min-h-0 h-full flex-col ${activePanel === 'workspace' ? 'flex' : 'hidden'} xl:flex`}>
          <div className="shrink-0 p-3 border-b border-stone-200 bg-white">
            <div className="batch-mode-switch" role="group" aria-label="错题工作模式">
              <button type="button" aria-pressed={mistakeMode === 'single'} onClick={() => setMistakeMode('single')}>单人精编</button>
              <button type="button" aria-pressed={mistakeMode === 'batch'} onClick={() => setMistakeMode('batch')}>小班批量</button>
            </div>
          </div>
          {mistakeMode === 'batch' ? <BatchClassWorkspace data={data} onChange={setData} onOpenPricing={() => setShowPricingModal(true)} /> : <AiWorkspace
            student={selectedStudent}
            subject={subject}
            mistakeText={mistakeText}
            mistakeImage={mistakeImage}
            deductLesson={deductLesson}
            isGenerating={isGenerating}
            report={report}
            onSubjectChange={handleSubjectChange}
            subjectNotice={report.subjectInputPreserved
              ? `已切换学科为【${subject}】，保留您已录入的题干（如需替换为该科示例题，可点右侧载入示例）`
              : undefined}
            aiModeLabel={settings.apiKey.trim() ? '使用自定义实时模型 API'
              : health?.llmConfigured === false ? '当前为本地样例演示（未连接实时大模型）'
              : health?.llmConfigured ? '已配置实时大模型（生成结果请核对）'
              : healthError ? '无法确认模型连接状态，请检查服务' : '正在检查模型连接状态…'}
            onMistakeTextChange={(value) => {
              setMistakeText(value);
              if (report.isDraft) handleUpdateReport({ originalQuestion: value });
            }}
            onMistakeImageChange={(value) => {
              setMistakeImage(value);
              if (report.isDraft) handleUpdateReport({ mistakeImage: value });
            }}
            onDeductLessonChange={setDeductLesson}
            onLoadPreset={handleLoadPreset}
            onGenerate={handleGenerate}
            onUpdateReport={handleUpdateReport}
            onUpdatePerformance={handleUpdatePerformance}
          />}

        </div>

        <div id="panel-export" role="tabpanel" aria-label="家长长图/A4打印单" className={`export-panel workspace-panel w-full xl:w-[440px] 2xl:w-[480px] shrink-0 min-w-0 min-h-0 h-full flex-col ${activePanel === 'export' ? 'flex' : 'hidden'} xl:flex`}>
          <ExportPreview
            onRequireUpgrade={openPricing}
            onFocusBatchPublish={() => {
              setActivePanel('workspace');
              requestAnimationFrame(() => {
                const button = document.getElementById('batch-publish-sync-btn');
                button?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                button?.focus({ preventScroll: true });
              });
            }}
            batch={mistakeMode === 'batch' ? { name: activeClass.name, date: batchSession?.date ?? new Date().toLocaleDateString('sv-SE'), totalStudents: activeClass.studentIds.length, entries: batchEntries } : undefined}
            student={selectedStudent}
            report={report}
            reports={reports}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            theme={theme}
            onThemeChange={(nextTheme) => setData((prev) => ({ ...prev, theme: nextTheme }))}
          />
        </div>
        </>}
      </main>
      <footer className="no-print shrink-0 border-t border-stone-200 bg-white px-3 py-2 text-center text-[11px] text-slate-500">
        <a href="https://www.haozhujiao.com" target="_blank" rel="noreferrer" className="hover:text-emerald-800">官网首页</a>
        <span className="mx-2">·</span><a href="/privacy" target="_blank" rel="noreferrer" className="hover:text-emerald-800">隐私政策</a>
        <span className="mx-2">·</span><a href="/terms" target="_blank" rel="noreferrer" className="hover:text-emerald-800">服务协议</a>
        <SupportContact health={health} compact />
      </footer>

      {showMistakeBank && <MistakeBankModal data={data} onClose={() => setShowMistakeBank(false)} onRequireUpgrade={openPricing} />}
      {showInstitutionDashboard && <Suspense fallback={<div role="status" className="fixed bottom-4 right-4 rounded-lg bg-white p-3 shadow-lg">正在打开机构看板…</div>}><InstitutionDashboardModal data={data} onClose={() => setShowInstitutionDashboard(false)}
        onBatchDelivery={(classId) => {
          setData((previous) => ({ ...previous, selectedClassId: classId }));
          setMode('mistakes'); setMistakeMode('batch'); setActivePanel('workspace'); setShowInstitutionDashboard(false);
        }}
        onRenewal={(studentId) => { handleSelectStudent(studentId); setShowInstitutionDashboard(false); setShowWechatTemplates(true); }} /></Suspense>}
      {showStorageModal && <StorageBackupModal data={data} status={syncStatus} storageError={storageError}
        repository={storageRepository} remindBackup={remindBackup} onBackupExported={() => setBackupClock(new Date())}
        onClose={() => setShowStorageModal(false)}
        onActivate={() => { setShowStorageModal(false); setShowPricingModal(true); }}
        onSync={() => void syncRef.current?.syncNow()}
        onRestore={(restored) => {
          // Stop any in-flight cloud pull before replacing the local workspace.
          syncRef.current?.dispose(); syncRef.current = null;
          backupRestoreRef.current = Boolean(restored.settings.activationCode);
          dataRef.current = restored; setData(restored); setCanPersist(true);
          setStorageError(storageRepository.saveLocal(restored).error);
          const selected = restored.reportsByStudent[restored.selectedStudentId]
            .find((item) => item.id === restored.selectedReportIds[restored.selectedStudentId])!;
          setSubject(selected.subject); setMistakeText(selected.originalQuestion); setMistakeImage(selected.mistakeImage);
          setRedemption((value) => value + 1);
        }} />}

      {showWechatTemplates && <WechatTemplatesModal key={selectedStudent.id} student={selectedStudent} settings={settings}
        onClose={() => setShowWechatTemplates(false)} />}

      {showPricingModal && (
        <PricingModal
          upgradePrompt={upgradePrompt}
          health={health}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onRedeemed={() => setRedemption((value) => value + 1)}
          onClose={() => { setShowPricingModal(false); setUpgradePrompt(undefined); }}
        />
      )}
    </div>
  );
}

export default App;
