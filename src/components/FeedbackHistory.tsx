import { formatMathPlainText } from '../utils/mathText';
import { History, Plus } from 'lucide-react';
import { FeedbackReport, Student } from '../types';

interface FeedbackHistoryProps {
  student: Student;
  reports: FeedbackReport[];
  selectedReportId: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onToggleMastery: (id: string) => void;
}

export function FeedbackHistory({ student, reports, selectedReportId, onSelect, onNew, onToggleMastery }: FeedbackHistoryProps) {
  const savedCount = reports.filter((report) => !report.isDraft).length;
  return (
    <div className="no-print shrink-0 bg-white border-b border-stone-200/80 px-3 sm:px-5 py-2.5 flex flex-wrap items-center gap-2 xl:gap-3">
      <label htmlFor="feedback-history" className="flex items-center gap-1.5 text-xs text-slate-600">
        <History className="w-4 h-4 text-emerald-700" />
        <strong className="text-slate-800">{student.name}</strong>
        <span>反馈历史 · {savedCount} 份</span>
      </label>
      <div className="flex items-center gap-2 w-full sm:w-auto sm:flex-1 min-w-0">
        <select
          id="feedback-history"
          value={selectedReportId}
          onChange={(event) => onSelect(event.target.value)}
          className="min-w-0 flex-1 sm:max-w-md min-h-10 px-2 rounded-lg border border-stone-200 bg-white text-xs text-slate-700"
        >
          {reports.map((report, index) => (
            <option key={report.id} value={report.id}>
              {report.isDraft ? '草稿 / 样题' : '已生成'} · {report.date} · {report.subject} · #{reports.length - index} · {formatMathPlainText(report.originalQuestion).slice(0, 24)}
            </option>
          ))}
        </select>
        <button type="button" onClick={onNew} className="shrink-0 inline-flex items-center justify-center gap-1 min-h-10 px-3 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold cursor-pointer">
          <Plus className="w-3.5 h-3.5" />新建反馈
        </button>
      </div>
      <span className="hidden 2xl:inline text-[11px] text-slate-400">切换查看与导出 · 编辑自动保存在本机</span>
      {savedCount > 0 && <div className="flex w-full gap-2 overflow-x-auto pb-1" aria-label="已保存反馈与错题掌握状态">
        {reports.filter((item) => !item.isDraft).map((item) => (
          <div key={item.id} className={`relative shrink-0 w-64 rounded-xl border p-2.5 ${
            item.id === selectedReportId ? 'border-emerald-600 bg-emerald-50' : 'border-stone-200 bg-white'
          }`}>
            <button type="button" aria-pressed={item.mastery_status === 'mastered'}
              onClick={(event) => { event.stopPropagation(); onToggleMastery(item.id); }}
              className={`absolute right-2 top-2 z-10 rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                item.mastery_status === 'mastered' ? 'bg-emerald-600 text-white' : 'bg-stone-100 text-slate-600 hover:bg-emerald-100'
              }`}>
              {item.mastery_status === 'mastered' ? '[✓] 已攻克' : '[ ] 已掌握'}
            </button>
            <button type="button" onClick={() => onSelect(item.id)} aria-pressed={item.id === selectedReportId}
              className="block w-full text-left text-xs cursor-pointer">
              <span className="block pr-20 text-slate-500">{item.date} · {item.subject}</span>
              <span className="block truncate mt-2 text-slate-800">{formatMathPlainText(item.originalQuestion) || '图片错题'}</span>
            </button>
          </div>
        ))}
      </div>}
    </div>
  );
}
