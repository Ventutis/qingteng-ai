import { formatMathPlainText } from '../utils/mathText';
import { ParentReportCard } from './ParentReportCard';
import { MistakeWorksheet } from './MistakeWorksheet';
import { THEME_STYLES } from './reportThemes';
import { getReportMistakes } from '../data/classBatch';
import { exportClassZip, printClassWorksheets, type BatchExportData } from '../utils/batchExport';
import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Printer,
} from 'lucide-react';
import { FeedbackReport, ReportTheme, Student, StudioSettings } from '../types';
import { buildMonthlySummary } from '../data/monthlySummary';
import { MonthlyProgressReport, formatMonthlyWechatText } from './MonthlyProgressReport';
import { MistakeCompendium } from './MistakeCompendium';
import { LessonBalanceToggle } from './LessonBalanceToggle';
import { buildMomentsPoster, type MomentsPosterData } from '../data/momentsPoster';
import { MomentsPosterModal } from './MomentsPosterModal';

interface ExportPreviewProps {
  onRequireUpgrade?: (reason?: string) => void;
  batch?: BatchExportData;
  onFocusBatchPublish?: () => void;
  student: Student;
  report: FeedbackReport;
  reports: FeedbackReport[];
  settings: StudioSettings;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  theme: ReportTheme;
  onThemeChange: (t: ReportTheme) => void;
}


export const ExportPreview: React.FC<ExportPreviewProps> = ({
  student: currentStudent,
  report,
  reports,
  settings: currentSettings,
  onUpdateSettings,
  theme,
  onThemeChange, batch, onFocusBatchPublish, onRequireUpgrade,
}) => {
  const [activeTab, setActiveTab] = useState<'image' | 'pdf' | 'monthly'>('image');
  const [isExporting, setIsExporting] = useState(false);
  const [batchStatus, setBatchStatus] = useState('');
  const [batchBusy, setBatchBusy] = useState(false);
  const batchBusyRef = useRef(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [momentsPoster, setMomentsPoster] = useState<MomentsPosterData | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const monthlyCardRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const [summaryEdits, setSummaryEdits] = useState<Record<string, { source: string; text: string }>>({});

  // Single-session exports retain their historical snapshots; a stage report uses current details.
  const student = activeTab === 'monthly' ? currentStudent : report.studentSnapshot ?? currentStudent;
  const settings = activeTab === 'monthly' ? currentSettings : { ...currentSettings, ...report.studioSnapshot };
  // Visibility is always live, including when re-exporting a historical snapshot.
  const showLessonBalance = currentSettings.showLessonBalanceInReports === true;
  const studentReports = useMemo(() => reports.filter((item) => item.studentId === currentStudent.id), [reports, currentStudent.id]);
  const monthly = useMemo(() => buildMonthlySummary(studentReports, currentStudent.name), [studentReports, currentStudent.name]);
  const edit = summaryEdits[currentStudent.id];
  const monthlyText = edit?.source === monthly.summaryText ? edit.text : monthly.summaryText;

  const t = THEME_STYLES[theme];
  const momentsButton = <button type="button"
    onClick={() => setMomentsPoster(buildMomentsPoster(
      activeTab === 'monthly' ? { ...monthly, summaryText: monthlyText } : report, student,
    ))}
    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold cursor-pointer hover:bg-amber-100">
    <ImageIcon className="w-3.5 h-3.5" />生成成长高光分享卡
  </button>;

  const handleDownloadPng = async () => {
    const captureCard = activeTab === 'monthly' ? monthlyCardRef.current : cardRef.current;
    if (!captureCard || isExporting) return;
    setIsExporting(true);
    try {
      const { default: html2canvas } = await import('html2canvas');
      await document.fonts.ready;
      await Promise.all(Array.from(captureCard.querySelectorAll('img'))
        .map((image) => image.decode().catch(() => undefined)));
      const canvas = await html2canvas(captureCard, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#FFFFFF',
        logging: false,
        windowWidth: 1280,
        onclone: async (clonedDocument, clonedCard) => {
          // Capture only the explicit HEX/RGB card, at a stable export width.
          // Mobile tabs, scrolling ancestors and Tailwind's OKLCH UI must not
          // affect the exported document or clip its lower sections.
          clonedDocument.body.replaceChildren(clonedCard);
          clonedDocument.body.style.cssText = 'margin:0;padding:0;background:#FFFFFF;';
          clonedCard.style.width = '390px';
          clonedCard.style.maxWidth = 'none';
          clonedDocument.documentElement.style.backgroundColor = '#FFFFFF';
          clonedDocument.documentElement.style.color = '#1E293B';
          await clonedDocument.fonts.ready;
          await Promise.all(Array.from(clonedCard.querySelectorAll('img'))
            .map((image) => image.decode().catch(() => undefined)));
        },
      });
      const link = document.createElement('a');
      link.download = activeTab === 'monthly'
        ? `${currentStudent.name}-月度成长报告-${monthly.periodLabel}.png`
        : `${student.name}-${report.subject}学情反馈-${report.date}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (err) {
      console.error('Export PNG failed:', err);
      alert('导出图片失败，请重试或直接使用截图。');
    } finally {
      setIsExporting(false);
    }
  };

  const handleBatch = async (kind: 'zip' | 'print') => {
    if (!batch?.entries.length || batchBusyRef.current) return;
    if (currentSettings.planName === '免费体验版') {
      const reason = `${kind === 'zip' ? '全班长图 ZIP 导出' : '全班 A4 错题单批量打印'}需开通付费版，可先浏览反馈预览。`;
      setBatchStatus(reason); onRequireUpgrade?.(reason); return;
    }
    batchBusyRef.current = true; setBatchBusy(true); setBatchStatus('正在准备全班导出…');
    try {
      if (kind === 'zip') await exportClassZip(batch, currentSettings, theme, setBatchStatus);
      else await printClassWorksheets(batch, currentSettings);
      setBatchStatus(kind === 'zip' ? '全班长图 ZIP 已生成并开始下载。' : '已打开全班 A4 打印。');
    } catch (error) { setBatchStatus(error instanceof Error ? error.message : '批量导出失败，请重试。'); }
    finally { batchBusyRef.current = false; setBatchBusy(false); }
  };

  const handleCopyWechatText = () => {
    const text = activeTab === 'monthly'
      ? formatMonthlyWechatText(currentStudent, currentSettings, monthly, monthlyText, currentSettings.showLessonBalanceInMonthly !== false)
      : `【${settings.studioName} · 课后学情反馈】\n学生：${student.name}（${student.grade}${report.subject}）\n日期：${report.date}${showLessonBalance ? `（剩余 ${student.remainingLessons} 课时）` : ''}\n\n🌟 今日点评：\n${report.teacherComment}\n\n原题：\n${getReportMistakes(report).map((mistake, index) => `${index + 1}. ${mistake.originalQuestion}\n错因：${mistake.errorCause}`).join('\n\n')}\n\n📌 下阶段目标：\n${report.nextStepPlan}`;
    navigator.clipboard.writeText(activeTab === 'monthly' ? text : formatMathPlainText(text)).then(() => {
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2000);
    }).catch(() => alert('复制失败，请允许浏览器访问剪贴板后重试。'));
  };

  const handlePrintPdf = async () => {
    if (isPrinting) return;
    setIsPrinting(true);
    try {
      await document.fonts.ready;
      await Promise.all(Array.from(previewRef.current?.querySelectorAll<HTMLImageElement>('.compendium-sheet img, .print-only-sheet img') ?? [])
        .map((image) => image.decode().catch(() => undefined)));
      window.print();
    } finally {
      setIsPrinting(false);
    }
  };



  return (
    <aside ref={previewRef} className="export-preview w-full min-w-0 min-h-0 bg-[#EFECE4]/70 border-l border-stone-200/80 flex flex-col h-full">
      {batch && <div className="no-print p-3 bg-white border-b border-stone-200 batch-form">
        <strong className="text-xs">{batch.name} · 本节已同步 {batch.entries.length}/{batch.totalStudents} 人</strong>
        <button type="button" className="batch-button batch-primary" disabled={batchBusy || !batch.entries.length || batch.entries.length !== batch.totalStudents}
          onClick={() => void handleBatch('zip')}>批量导出全班长图 (ZIP)</button>
        <button type="button" className="batch-button" disabled={batchBusy || !batch.entries.length || batch.entries.length !== batch.totalStudents}
          onClick={() => void handleBatch('print')}>批量打印全班 A4 错题单</button>
        {(!batch.entries.length || batch.entries.length !== batch.totalStudents) && <button
          type="button" className="batch-button" onClick={onFocusBatchPublish}>
          去生成并同步全班学情反馈 →
        </button>}
        <p role="status" className="text-xs text-slate-500">{batchStatus || (batch.entries.length !== batch.totalStudents || !batch.entries.length ? '请先生成并同步全班学情反馈。' : '按本节已同步内容导出；修改后请重新同步。')}</p>
      </div>}
      {/* Preview Toolbar */}
      <div className="no-print shrink-0 p-3 sm:p-3.5 bg-white border-b border-stone-200/80 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap rounded-xl bg-stone-100 p-1" aria-label="导出格式">
            <button
              type="button"
              onClick={() => setActiveTab('image')}
              aria-pressed={activeTab === 'image'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === 'image'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              家长反馈长图
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pdf')}
              aria-pressed={activeTab === 'pdf'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === 'pdf'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              A4 错题打印单
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('monthly')}
              aria-pressed={activeTab === 'monthly'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${activeTab === 'monthly' ? 'bg-white text-emerald-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'}`}
            >
              月度成长报告
            </button>
          </div>

          {activeTab === 'image' ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyWechatText}
                title="复制纯文本发微信"
                className="p-2 rounded-lg border border-stone-200 text-slate-600 hover:bg-stone-50 transition cursor-pointer"
              >
                {copiedText ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={handleDownloadPng}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F5132] hover:bg-[#14653F] text-white text-xs font-semibold shadow-xs transition cursor-pointer"
              >
                {isExporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                保存高清长图
              </button>
              {momentsButton}
            </div>
          ) : activeTab === 'monthly' ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleCopyWechatText} className="rounded-lg border border-stone-200 px-3 py-2 text-xs text-slate-700 hover:bg-stone-50">
                {copiedText ? '已复制' : '复制月报微信文本'}
              </button>
              <button type="button" disabled={isExporting} onClick={handleDownloadPng}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F5132] hover:bg-[#14653F] text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60">
                {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                保存月报高清长图
              </button>
              {momentsButton}
              <button type="button" disabled={isPrinting} onClick={handlePrintPdf}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60">
                <Printer className="w-3.5 h-3.5" />打印考前错题合集卷 (A4)
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handlePrintPdf}
              disabled={isPrinting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              打印 / 导出 A4 PDF
            </button>
          )}
        </div>

        {activeTab !== 'pdf' && (
          <LessonBalanceToggle monthly={activeTab === 'monthly'} settings={currentSettings} onUpdateSettings={onUpdateSettings} />
        )}

        {/* Theme Switcher for Parent Long Image */}
        {activeTab !== 'pdf' && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500">长图风格主题：</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(THEME_STYLES) as ReportTheme[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onThemeChange(key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                    theme === key
                      ? 'border-slate-800 bg-slate-900 text-white'
                      : 'border-stone-200 bg-white text-slate-600 hover:bg-stone-50'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: THEME_STYLES[key].dot }}
                  />
                  {THEME_STYLES[key].name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Preview Canvas Container */}
      <div className="export-canvas flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 flex items-start justify-center">
        {activeTab === 'image' ? (
          /* High-Aesthetic Parent Long Image (Explicit HEX colors for 100% reliable html2canvas export) */
          <div className="no-print w-full max-w-[390px]">
            <ParentReportCard ref={cardRef} student={currentStudent} report={report} settings={currentSettings} theme={theme} className={batch?.name} />
          </div>
        ) : activeTab === 'monthly' ? (
          <>
            <div className="no-print w-full max-w-[390px] space-y-4">
              <div className="rounded-xl border border-stone-200 bg-white p-3">
                <label htmlFor="monthly-summary-editor" className="block text-xs font-semibold text-slate-700 mb-2">编辑月度寄语（同步到长图）</label>
                <textarea id="monthly-summary-editor" rows={5} value={monthlyText}
                  onChange={(event) => setSummaryEdits((previous) => ({ ...previous, [currentStudent.id]: { source: monthly.summaryText, text: event.target.value } }))}
                  className="w-full min-w-0 rounded-lg border border-stone-200 p-2 text-sm leading-relaxed text-slate-700 resize-y" />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">本次预览内保留修改</span>
                  <button type="button" className="text-xs text-emerald-800 underline underline-offset-4 cursor-pointer"
                    onClick={() => setSummaryEdits((previous) => { const next = { ...previous }; delete next[currentStudent.id]; return next; })}>
                    恢复自动寄语
                  </button>
                </div>
              </div>
              <MonthlyProgressReport showLessonBalance={currentSettings.showLessonBalanceInMonthly !== false} ref={monthlyCardRef} student={currentStudent} settings={currentSettings}
                summary={monthly} summaryText={monthlyText} palette={t} />
            </div>
            <MistakeCompendium student={currentStudent} settings={currentSettings} reports={studentReports} />
          </>
        ) : (
          <MistakeWorksheet student={currentStudent} report={report} settings={currentSettings} className={batch?.name} />
        )}
      </div>
      {momentsPoster && <MomentsPosterModal data={momentsPoster} settings={currentSettings} theme={theme}
        onClose={() => setMomentsPoster(null)} />}
    </aside>
  );
};
