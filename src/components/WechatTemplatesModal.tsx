import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, MessageCircle, X } from 'lucide-react';
import { createWechatTemplates, type WechatCategory } from '../data/wechatTemplates';
import type { Student, StudioSettings } from '../types';

interface Props { student: Student; settings: StudioSettings; onClose: () => void }

export function WechatTemplatesModal({ student, settings, onClose }: Props) {
  const [templates] = useState(() => createWechatTemplates(student, settings));
  const [active, setActive] = useState<WechatCategory>('renewal');
  const [drafts, setDrafts] = useState(() => Object.fromEntries(templates.map((item) => [item.id, item.text])));
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const current = templates.find((item) => item.id === active)!;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current!;
    dialog.showModal();
    return () => { dialog.close(); previous?.focus(); };
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(drafts[active]);
      setFeedback({ error: false, text: '已复制，可粘贴到微信，检查后发送。' });
    } catch {
      setFeedback({ error: true, text: '复制失败，请在文本框中选中话术手动复制。' });
    }
  }

  return createPortal(<dialog ref={dialogRef} aria-labelledby="wechat-title" onCancel={onClose}
    className="no-print m-auto w-[calc(100%-2rem)] max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-stone-200 bg-[#FAF9F5] p-0 text-slate-800 shadow-xl backdrop:bg-slate-950/40"
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="p-4 sm:p-6">
      <header className="flex items-start justify-between gap-3">
        <div><h2 id="wechat-title" className="flex items-center gap-2 text-lg font-bold text-emerald-900"><MessageCircle size={20} />家校沟通 · 续费话术</h2>
          <p className="mt-1 text-xs text-slate-500">{student.name} · {student.grade} · {student.subject} · 剩余 {student.remainingLessons} 课时</p></div>
        <button type="button" autoFocus onClick={onClose} aria-label="关闭话术库" className="rounded-lg p-2 hover:bg-stone-200"><X size={18} /></button>
      </header>
      <div role="tablist" aria-label="沟通场景" className="my-5 grid grid-cols-3 gap-2">
        {templates.map((item, index) => <button type="button" role="tab" id={`wechat-tab-${item.id}`} key={item.id}
          aria-selected={active === item.id} aria-controls="wechat-panel" tabIndex={active === item.id ? 0 : -1}
          onClick={() => { setActive(item.id); setFeedback(null); }}
          onKeyDown={(event) => {
            let next = index;
            if (event.key === 'ArrowRight') next = (index + 1) % templates.length;
            else if (event.key === 'ArrowLeft') next = (index + templates.length - 1) % templates.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = templates.length - 1;
            else return;
            event.preventDefault();
            setActive(templates[next].id); setFeedback(null);
            document.getElementById(`wechat-tab-${templates[next].id}`)?.focus();
          }}
          className={`min-h-10 rounded-lg border px-2 py-2 text-xs font-medium ${active === item.id ? 'border-emerald-800 bg-emerald-800 text-white' : 'border-stone-200 bg-white hover:bg-stone-100'}`}>{item.label}</button>)}
      </div>
      <section id="wechat-panel" role="tabpanel" aria-labelledby={`wechat-tab-${active}`}>
        <label htmlFor="wechat-draft" className="text-sm font-semibold">{current.title}</label>
        <p id="wechat-hint" className="my-2 text-xs leading-relaxed text-slate-500">请将【待填写】替换为真实观察，也可以按家长的沟通习惯调整。切换分类会保留本次编辑，关闭后不保存。</p>
        <textarea id="wechat-draft" aria-describedby="wechat-hint" rows={12} value={drafts[active]}
          onChange={(event) => { setDrafts((prev) => ({ ...prev, [active]: event.target.value })); setFeedback(null); }}
          className="w-full resize-y rounded-xl border border-stone-300 bg-white p-3 text-sm leading-7 outline-none focus:border-emerald-700" />
      </section>
      <footer className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p role={feedback?.error ? 'alert' : 'status'} className={`text-xs ${feedback?.error ? 'text-red-700' : 'text-emerald-800'}`}>{feedback?.text || '先聊孩子的成长，再谈后续安排。'}</p>
        <button type="button" disabled={!drafts[active].trim()} onClick={() => void copy()}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {feedback && !feedback.error ? <Check size={16} /> : <Copy size={16} />}一键复制
        </button>
      </footer>
    </div>
  </dialog>, document.body);
}
