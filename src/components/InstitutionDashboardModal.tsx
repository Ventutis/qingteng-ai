import { useState } from 'react';
import { X } from 'lucide-react';
import { Modal } from './Modal';
import { MathText } from './MathText';
import { buildInstitutionDashboard, type InstitutionRole } from '../data/institutionDashboard';
import type { WorkspaceData } from '../data/storage';

export function InstitutionDashboardModal({ data, onClose, onBatchDelivery, onRenewal }: {
  data: WorkspaceData; onClose: () => void; onBatchDelivery: (classId: string) => void; onRenewal: (studentId: string) => void;
}) {
  const [role, setRole] = useState<InstitutionRole>('lecturer');
  const dashboard = buildInstitutionDashboard(data, new Date(), role);
  return <Modal label="机构交付与续费看板" onClose={onClose} wide>
    <div className="p-5 sm:p-7 space-y-6 text-sm text-slate-700">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs text-emerald-800 font-semibold">机构看板</p><h2 className="text-xl font-bold text-slate-900 mt-1">交付与续费看板</h2></div>
        <div className="flex items-center gap-3">
          <div className="batch-mode-switch" role="group" aria-label="看板角色视图">
            <button type="button" aria-pressed={role === 'lecturer'} onClick={() => setRole('lecturer')}>主讲视图</button>
            <button type="button" aria-pressed={role === 'assistant'} onClick={() => setRole('assistant')}>助教视图</button>
          </div>
          <button type="button" aria-label="关闭机构看板" className="p-2 rounded-lg hover:bg-stone-100" onClick={onClose}><X size={20} /></button>
        </div>
      </header>
      {data.settings.planName === '免费体验版' && <p className="text-xs text-slate-500">免费体验版 · 正在预览机构看板，可自由切换主讲 / 助教视图。</p>}
      <div className="rounded-xl bg-emerald-50 p-4" aria-live="polite">
        <h3 className="font-semibold text-emerald-950">{dashboard.summary.title}</h3>
        <p className="mt-1 text-emerald-900">{dashboard.summary.description}</p>
      </div>
      <section aria-label="班级交付进度">
        <h3 className="text-base font-bold text-slate-900">本周各班课后反馈交付进度</h3>
        <p className="text-xs text-slate-500 mt-1">{dashboard.startDate} 至 {dashboard.endDate} · 按已保存的正式反馈统计，微信发送状态需老师确认。</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          {dashboard.classProgress.map((progress) => <article key={progress.group.id} className="rounded-xl border border-stone-200 p-4 space-y-3">
            <div className="flex justify-between gap-3"><h4 className="font-semibold text-slate-900">{progress.group.name}</h4><span className="text-emerald-800 tabular-nums">{progress.completionPercent}%</span></div>
            <div role="progressbar" aria-label={`${progress.group.name}交付完成率`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.completionPercent}
              className="h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: '#E7EBE8' }}>
              <div className="h-full rounded-full" style={{ width: `${progress.completionPercent}%`, backgroundColor: '#047857' }} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2"><span>{progress.deliveredStudentsCount} / {progress.totalStudentsCount} 名学生已交付</span>
              <button type="button" disabled={!progress.totalStudentsCount} className="batch-button disabled:opacity-50" onClick={() => onBatchDelivery(progress.group.id)}>去批量交付</button></div>
            {role === 'assistant' && <p className="text-xs leading-6 text-amber-900">待交付：{progress.undeliveredStudents.map((student) => student.name).join('、') || '本班已全部完成'}</p>}
          </article>)}
        </div>
        {!dashboard.classProgress.length && <p className="py-5 text-slate-500">添加学生与班级后即可查看交付进度。</p>}
      </section>
      <section aria-label="全机构续费队列">
        <h3 className="text-base font-bold text-slate-900">全机构低课时待续费学生汇总表（≤2 课时）</h3>
        <p className="text-xs text-slate-500 mt-1">共 {dashboard.renewalQueue.length} 名学生 · 按剩余课时从少到多排列</p>
        <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200">
          <table className="w-full text-left min-w-[540px]"><thead className="bg-stone-50 text-xs"><tr>{['学生', '所在班级', '剩余课时', '最近反馈', '续费跟进'].map((label) => <th key={label} className="p-3 font-medium">{label}</th>)}</tr></thead>
            <tbody>{dashboard.renewalQueue.map((student) => <tr key={student.id} className="border-t border-stone-100">
              <th scope="row" className="p-3 font-semibold">{student.name}</th><td className="p-3">{student.className}</td><td className="p-3 font-semibold text-amber-800">{student.remainingLessons} 课时</td><td className="p-3 whitespace-nowrap">{student.lastFeedbackDate}</td>
              <td className="p-3"><button type="button" aria-label={`为${student.name}发续费话术`} className="batch-button whitespace-nowrap" onClick={() => onRenewal(student.id)}>发续费话术</button></td>
            </tr>)}</tbody>
          </table>
          {!dashboard.renewalQueue.length && <p className="p-5 text-slate-500">暂无低课时学生，本周可专注教学交付。</p>}
        </div>
      </section>
      {role === 'lecturer' && <section aria-label="近期错题重点">
        <h3 className="text-base font-bold text-slate-900">本周错题重点</h3>
        <div className="mt-3 divide-y divide-stone-100">{dashboard.recentMistakeHighlights.map((mistake) => <div key={`${mistake.studentId}-${mistake.reportId}-${mistake.id}`} className="py-3">
          <p className="text-xs text-slate-500 mb-1">{mistake.studentName} · {mistake.date} · {mistake.knowledgeTags.join(' / ')}</p>
          <MathText text={mistake.errorCause || mistake.originalQuestion} />
        </div>)}</div>
        {!dashboard.recentMistakeHighlights.length && <p className="mt-3 text-slate-500">本周暂无已保存的错题反馈。</p>}
      </section>}
    </div>
  </Modal>;
}
