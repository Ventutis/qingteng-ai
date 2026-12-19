import { VOCABULARY_PACKS } from '../data/englishStudio';
import { MathText } from './MathText';
import { getStudyMistakeOptions } from '../data/studyRoom';
import React, { useRef, useState } from 'react';
import { Check, ClipboardCheck, Copy, Download, Loader2, Plus, Trash2 } from 'lucide-react';
import type { FeedbackReport, HomeworkTask, ReportTheme, Student, StudioSettings, StudyRoomLog } from '../types';
import { computeCompletionStats, createDefaultStudyLog, FOCUS_TAGS, formatWechatSummary, HOMEWORK_STATUS_LABELS } from '../data/studyRoom';
import { LessonBalanceToggle } from './LessonBalanceToggle';

interface Props {
  reports?: FeedbackReport[];
  currentReport?: FeedbackReport;
  student: Student;
  logs: StudyRoomLog[];
  date: string;
  onDateChange: (date: string) => void;
  settings: StudioSettings;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  theme: ReportTheme;
  onThemeChange: (theme: ReportTheme) => void;
  onUpdateLog: (log: StudyRoomLog) => void;
}

const THEMES = {
  emerald: { name: '书院雅致绿', ink: '#0F5132', accent: '#D1FAE5', paper: '#FAF9F5', soft: '#EDF5EF', border: '#D6DED5' },
  navy: { name: '教研专业蓝', ink: '#1E3A5F', accent: '#DBEAFE', paper: '#F8FAFC', soft: '#EBF1F8', border: '#CDD8E5' },
  amber: { name: '暖纸手账风', ink: '#92400E', accent: '#FEF3C7', paper: '#FFFDF7', soft: '#FBF2DF', border: '#E7DCC6' },
};
const NEXT_STATUS: Record<HomeworkTask['status'], HomeworkTask['status']> = { todo: 'revising', revising: 'done', done: 'todo' };
const SUBJECTS: HomeworkTask['subject'][] = ['综合', '语文', '数学', '英语', '物理', '化学'];

export function StudyRoomPanel({ reports = [], currentReport, student, logs, date, onDateChange, settings, onUpdateSettings, theme, onThemeChange, onUpdateLog }: Props) {
  const log = logs.find((item) => item.date === date) ?? createDefaultStudyLog(student, date);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<HomeworkTask['subject']>(student.subject);
  const [isExporting, setIsExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const exportBusy = useRef(false);
  const t = THEMES[theme];
  const mistakeOptions = getStudyMistakeOptions(student.id, date, reports, currentReport);
  const linked = log.linkedStudyItem;
  const linkedPack = linked?.kind === 'vocab' ? VOCABULARY_PACKS.find((pack) => pack.name === linked.title) : undefined;
  const linkedOption = linked?.kind === 'mistake' ? mistakeOptions.find((option) => option.item.question === linked.question && option.item.subject === linked.subject && option.item.errorCause === linked.errorCause) : undefined;
  const stats = computeCompletionStats(log.tasks);
  const verified = log.tasks.filter((task) => task.checkedByTeacher).length;
  const update = (patch: Partial<StudyRoomLog>) => { setFeedback(null); onUpdateLog({ ...log, ...patch }); };
  const updateTask = (id: string, patch: Partial<HomeworkTask>) => update({ tasks: log.tasks.map((task) => task.id === id ? { ...task, ...patch } : task) });

  const stamp = (field: 'checkInTime' | 'checkOutTime') => {
    const now = new Date();
    update({ [field]: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` });
  };
  const addTask = (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    update({ tasks: [...log.tasks, { id: `task-${crypto.randomUUID()}`, subject, title: title.trim(), status: 'todo', checkedByTeacher: false }] });
    setTitle('');
  };
  const download = async () => {
    if (!cardRef.current || exportBusy.current) return;
    exportBusy.current = true;
    setIsExporting(true);
    setFeedback(null);
    const filename = `${student.name}-晚托安心日报-${date}.png`;
    // Freeze this student's current preview before awaiting the library/fonts.
    const snapshot = cardRef.current.cloneNode(true) as HTMLDivElement;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:420px;pointer-events:none;';
    host.append(snapshot);
    document.body.append(host);
    try {
      const { default: html2canvas } = await import('html2canvas');
      await document.fonts.ready;
      const canvas = await html2canvas(snapshot, {
        scale: 2, backgroundColor: '#FFFFFF', logging: false, windowWidth: 1280,
        onclone: async (doc, card) => {
          doc.body.replaceChildren(card);
          // Only the inline HEX/RGB report is captured; no Tailwind colour functions.
          // Retain KaTeX stylesheet/font rules; the card's colors are all explicit HEX/RGB.
          doc.documentElement.style.cssText = 'background:#FFFFFF;color:#1E293B;';
          doc.body.style.cssText = 'margin:0;padding:0;background:#FFFFFF;';
          card.style.width = '420px';
          card.style.maxWidth = 'none';
          await doc.fonts.ready;
        },
      });
      const link = document.createElement('a');
      link.download = filename;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setFeedback({ error: false, text: '安心日报图片已生成，请在浏览器下载中查看。' });
    } catch {
      setFeedback({ error: true, text: '图片导出失败，请重试。您也可以先复制微信文本。' });
    } finally {
      host.remove();
      exportBusy.current = false;
      setIsExporting(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(formatWechatSummary(student, log, settings));
      setFeedback({ error: false, text: '微信文本已复制，可粘贴发送给家长。' });
    } catch {
      setFeedback({ error: true, text: '复制失败，请允许浏览器访问剪贴板后重试。' });
    }
  };
  const sectionStyle: React.CSSProperties = { padding: '22px 0', borderBottom: `1px solid ${t.border}` };
  const headingStyle: React.CSSProperties = { color: t.ink, fontSize: '14px', fontWeight: 700, margin: '0 0 14px' };

  return (
    <div className="study-room-panel">
      <section className="study-editor" aria-label="晚托伴学记录">
        <div className="study-title-row">
          <div><div className="study-eyebrow">工作室版 · ¥1999 / 年</div><h1>晚托伴学核销</h1></div>
          <ClipboardCheck size={24} color="#0F5132" aria-hidden="true" />
        </div>
        <p className="study-intro">记录到离校、作业进度与核验结果，把今天的陪伴交给家长。</p>
        <div className="study-student-row">
          <div><strong>{student.name}</strong><span>{student.grade} · 剩余 {student.remainingLessons} 节</span></div>
          <label className="study-date">记录日期<input aria-label="记录日期" type="date" value={date} onChange={(event) => { if (event.target.value) { setFeedback(null); onDateChange(event.target.value); } }} /></label>
        </div>
        <section className="study-editor-section">
          <h2><span>01</span>到离校记录</h2>
          <div className="study-attendance">
            {([{ field: 'checkInTime', label: '到校' }, { field: 'checkOutTime', label: '离校' }] as const).map(({ field, label }) => (
              <div key={field}>
                <button type="button" className="study-button" onClick={() => stamp(field)}>{label}打卡</button>
                <label>{label}时间<input type="time" aria-label={`${label}时间`} value={log[field]} onChange={(event) => update({ [field]: event.target.value })} /></label>
              </div>
            ))}
          </div>
          <p className="study-hint">打卡填入当前时间，可手动修改；课时余额在学生管理中调整。</p>
        </section>
        <section className="study-editor-section">
          <h2><span>02</span>作业核销清单 <small>{stats.done} / {stats.total} 完成</small></h2>
          <p className="study-hint">点击状态依次切换：待完成 → 订正中 → 已完成。老师核验单独记录。</p>
          <div className="study-task-list">
            {log.tasks.map((task) => (
              <div className="study-task" key={task.id}>
                <div className="study-task-heading"><span>{task.subject}</span><input aria-label={`${task.subject}作业内容`} value={task.title} onChange={(event) => updateTask(task.id, { title: event.target.value })} /><button type="button" className="study-icon-button" aria-label={`删除作业：${task.title}`} onClick={() => update({ tasks: log.tasks.filter((item) => item.id !== task.id) })}><Trash2 size={15} /></button></div>
                <div className="study-task-actions">
                  <button type="button" className={`study-status study-status-${task.status}`} aria-label={`${task.title}：${HOMEWORK_STATUS_LABELS[task.status]}，点击切换为${HOMEWORK_STATUS_LABELS[NEXT_STATUS[task.status]]}`} onClick={() => updateTask(task.id, { status: NEXT_STATUS[task.status] })}>{HOMEWORK_STATUS_LABELS[task.status]}</button>
                  <button type="button" className="study-verify" aria-pressed={task.checkedByTeacher} aria-label={`${task.title}：老师核验`} onClick={() => updateTask(task.id, { checkedByTeacher: !task.checkedByTeacher })}><Check size={14} />{task.checkedByTeacher ? '老师已核验' : '待老师核验'}</button>
                </div>
              </div>
            ))}
            {!log.tasks.length && <div className="study-empty">今天有哪些作业？添加第一项，开始记录。</div>}
          </div>
          <form className="study-add-task" onSubmit={addTask}>
            <label>科目<select value={subject} onChange={(event) => setSubject(event.target.value as HomeworkTask['subject'])}>{SUBJECTS.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label>作业内容<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="如：练习册第 24 页" /></label>
            <button type="submit" className="study-button study-primary" disabled={!title.trim()}><Plus size={16} />添加</button>
          </form>
        </section>
        <section className="study-editor-section">
          <h2><span>03</span>专注表现与老师寄语</h2>
          <div className="study-tags">{FOCUS_TAGS.map((tag) => <button type="button" key={tag} aria-pressed={log.focusTags.includes(tag)} onClick={() => update({ focusTags: log.focusTags.includes(tag) ? log.focusTags.filter((item) => item !== tag) : [...log.focusTags, tag] })}>{tag}</button>)}</div>
          <label className="study-note">简短寄语<textarea rows={4} value={log.note} placeholder="写下今天观察到的进步，以及需要家长配合的小事。" onChange={(event) => update({ note: event.target.value })} /></label>
        </section>
        <section className="study-editor-section">
          <h2><span>04</span>关联今日错题 / 英语词单（选填，合并为一张日报）</h2>
          <label>今日巩固内容<select value={!linked ? '' : linked.kind === 'vocab' ? `vocab:${linkedPack?.id ?? 'saved'}` : linkedOption?.id ?? 'saved-mistake'} onChange={(event) => {
            const value = event.target.value;
            if (!value) { update({ linkedStudyItem: undefined }); return; }
            const pack = VOCABULARY_PACKS.find((item) => `vocab:${item.id}` === value);
            if (pack) { update({ linkedStudyItem: { kind: 'vocab', title: pack.name, words: pack.words.slice(0, 6).map((word) => ({ ...word })) } }); return; }
            const option = mistakeOptions.find((item) => item.id === value);
            if (option) update({ linkedStudyItem: structuredClone(option.item) });
          }}>
            <option value="">不关联</option>
            {linked?.kind === 'mistake' && !linkedOption && <option value="saved-mistake">已保存的关联错题：{linked.question.slice(0, 40)}</option>}
            {linked?.kind === 'vocab' && !linkedPack && <option value="vocab:saved">已保存词单：{linked.title}</option>}
            <optgroup label="关联该生近期/今日重点错题">{mistakeOptions.map((option) => <option key={option.id} value={option.id}>{option.date} · {option.item.subject} · {option.item.question.slice(0, 60)}</option>)}</optgroup>
            <optgroup label="关联今日英语高频词单">{VOCABULARY_PACKS.map((pack) => <option key={pack.id} value={`vocab:${pack.id}`}>{pack.name}</option>)}</optgroup>
          </select></label>
          {!mistakeOptions.length && <p className="study-hint">该生暂无可关联题干，可先保存错题或选择英语词单。</p>}
          {linked?.kind === 'vocab' && linkedPack && <fieldset style={{ marginTop: '16px' }}><legend>选择 5–8 个核心词（已选 {linked.words.length}）</legend><div className="study-vocab-choices">{linkedPack.words.map((word) => {
            const checked = linked.words.some((item) => item.word === word.word);
            return <label key={word.word}><input type="checkbox" checked={checked} disabled={checked ? linked.words.length <= 5 : linked.words.length >= 8} onChange={(event) => update({ linkedStudyItem: { ...linked, words: event.target.checked ? [...linked.words, { ...word }] : linked.words.filter((item) => item.word !== word.word) } })} />{word.word} · {word.meaning}</label>;
          })}</div></fieldset>}
        </section>
      </section>

      <section className="study-preview" aria-label="安心日报预览与导出">
        <div className="study-preview-toolbar"><h2>家长日报预览</h2><div className="study-themes" aria-label="日报主题">{(Object.keys(THEMES) as ReportTheme[]).map((key) => <button type="button" key={key} aria-label={THEMES[key].name} title={THEMES[key].name} aria-pressed={theme === key} onClick={() => onThemeChange(key)}><span style={{ backgroundColor: THEMES[key].ink }}>{theme === key && <Check size={13} color="#FFFFFF" />}</span></button>)}</div></div>
        <div className="study-preview-toolbar">
          <LessonBalanceToggle settings={settings} onUpdateSettings={onUpdateSettings} />
        </div>
        <div className="study-report-wrap">
          {/* Capture subtree: all colours are explicit HEX/RGB and there are no utility classes. */}
          <div ref={cardRef} data-study-report style={{ boxSizing: 'border-box', width: '100%', backgroundColor: t.paper, color: '#1E293B', border: `1px solid ${t.border}`, borderRadius: '18px', overflow: 'hidden', overflowWrap: 'anywhere', fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif', fontSize: '13px', lineHeight: 1.7, boxShadow: '0 12px 36px rgba(15,23,42,0.08)' }}>
            <header style={{ backgroundColor: t.ink, color: '#FFFFFF', padding: '26px 24px 22px' }}>
              <div style={{ color: t.accent, fontSize: '12px', marginBottom: '24px' }}>{settings.studioName}</div>
              <div style={{ color: t.accent, fontSize: '10px', letterSpacing: '0.16em' }}>放学后的每一步，都有回应</div>
              <h2 style={{ margin: '8px 0 20px', fontSize: '24px', fontWeight: 700, lineHeight: 1.4 }}>今日晚托安心日报</h2>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'baseline', gap: '8px', paddingTop: '16px', borderTop: '1px solid rgba(255,255,255,0.25)' }}><strong style={{ fontSize: '21px' }}>{student.name}<span style={{ fontSize: '12px', fontWeight: 400, marginLeft: '10px', color: t.accent }}>{student.grade}</span></strong><span style={{ color: t.accent, fontSize: '12px' }}>{log.date}</span></div>
            </header>
            <div style={{ padding: '0 24px 24px' }}>
              <div style={{ display: 'flex', gap: '10px', paddingTop: '22px' }}>
                {[{ label: '到校打卡', time: log.checkInTime }, { label: '离校打卡', time: log.checkOutTime }].map(({ label, time }) => <div key={label} style={{ flex: 1, minWidth: 0, backgroundColor: t.soft, borderRadius: '10px', padding: '12px' }}><div style={{ color: '#526275', fontSize: '11px' }}>{label}</div><strong style={{ color: t.ink, fontSize: time ? '24px' : '18px', fontVariantNumeric: 'tabular-nums' }}>{time || '未打卡'}</strong></div>)}
              </div>
              <section style={sectionStyle}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px' }}><h3 style={headingStyle}>01 / 今日作业进度</h3><strong style={{ fontSize: '28px', color: t.ink, lineHeight: 1 }}>{stats.percent}<span style={{ fontSize: '13px' }}>%</span></strong></div>
                <div role="progressbar" aria-label="作业完成进度" aria-valuenow={stats.percent} aria-valuemin={0} aria-valuemax={100} style={{ backgroundColor: t.border, height: '8px', borderRadius: '8px', overflow: 'hidden' }}><div style={{ backgroundColor: t.ink, width: `${stats.percent}%`, height: '8px', borderRadius: '8px' }} /></div>
                <p style={{ margin: '10px 0 0', fontSize: '11px', color: '#526275' }}>已完成 {stats.done} / {stats.total} 项 · 老师已核验 {verified} 项</p>
                <div style={{ marginTop: '16px' }}>
                  {log.tasks.map((task, index) => <div key={task.id} style={{ display: 'flex', gap: '10px', padding: '12px 0', borderTop: `1px solid ${t.border}` }}>
                    <span style={{ flexShrink: 0, color: t.ink, fontSize: '11px', paddingTop: '3px' }}>{String(index + 1).padStart(2, '0')}</span>
                    <div style={{ flex: 1, minWidth: 0 }}><div style={{ color: '#1E293B', whiteSpace: 'pre-wrap' }}><strong style={{ color: t.ink }}>{task.subject}</strong> · {task.title || '作业内容待补充'}</div><div style={{ marginTop: '5px', display: 'flex', flexWrap: 'wrap', gap: '6px 12px', fontSize: '11px' }}><span style={{ color: task.status === 'revising' ? '#92400E' : task.status === 'done' ? t.ink : '#526275', fontWeight: 600 }}>{HOMEWORK_STATUS_LABELS[task.status]}</span><span style={{ color: task.checkedByTeacher ? t.ink : '#526275' }}>{task.checkedByTeacher ? '✓ 老师已核验' : '待老师核验'}</span></div></div>
                  </div>)}
                  {!log.tasks.length && <p style={{ margin: 0, color: '#526275' }}>暂未添加作业，等待老师记录。</p>}
                </div>
              </section>
              <section style={sectionStyle}><h3 style={headingStyle}>02 / 今天的专注表现</h3><div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>{log.focusTags.length ? log.focusTags.map((tag) => <span key={tag} style={{ color: t.ink, backgroundColor: t.soft, border: `1px solid ${t.border}`, padding: '5px 10px', borderRadius: '6px', fontSize: '12px' }}>{tag}</span>) : <span style={{ color: '#526275' }}>待老师记录</span>}</div></section>
              <section style={{ padding: '22px 0' }}><h3 style={headingStyle}>03 / 老师想对您说</h3><p style={{ margin: 0, color: '#334155', lineHeight: 1.9, whiteSpace: 'pre-wrap' }}>{log.note.trim() || '待老师补充今天的观察与寄语。'}</p><div style={{ textAlign: 'right', marginTop: '14px', color: t.ink, fontSize: '12px' }}>—— {settings.teacherName}</div></section>
              {linked && <section data-linked-study-item style={{ ...sectionStyle, marginBottom: '18px', borderTop: `1px solid ${t.border}` }}>
                <h3 style={headingStyle}>今日重点学情巩固</h3>
                {linked.kind === 'mistake' ? <div style={{ backgroundColor: t.soft, color: '#334155', padding: '14px', borderRadius: '10px' }}>
                  <strong style={{ color: t.ink }}>{linked.subject} · 重点错题</strong>
                  <p style={{ margin: '10px 0', whiteSpace: 'pre-wrap' }}><MathText>{linked.question}</MathText></p>
                  <p style={{ margin: '8px 0', color: '#92400E', whiteSpace: 'pre-wrap' }}>巩固方向：<MathText>{linked.errorCause}</MathText></p>
                  <div style={{ color: t.ink, fontSize: '11px' }}><MathText>{linked.knowledgeTags.join(' · ')}</MathText></div>
                </div> : <div style={{ backgroundColor: t.soft, color: '#334155', padding: '14px', borderRadius: '10px' }}>
                  <strong style={{ color: t.ink }}>{linked.title} · 今日 {linked.words.length} 词</strong>
                  {linked.words.map((word) => <div key={word.word} style={{ padding: '7px 0', borderBottom: `1px solid ${t.border}`, display: 'flex', justifyContent: 'space-between', gap: '12px' }}><strong style={{ color: t.ink }}>{word.word}</strong><span style={{ color: '#475569' }}>{word.meaning}</span></div>)}
                </div>}
              </section>}
              {settings.showLessonBalanceInReports && <div style={{ color: t.ink, fontSize: '12px', marginBottom: '14px' }}>剩余课时：{student.remainingLessons} 节</div>}
              {settings.showLessonBalanceInReports && student.remainingLessons <= 3 && <div style={{ backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E', padding: '14px', borderRadius: '10px', marginBottom: '22px', fontSize: '12px' }}><strong>续课温馨提醒</strong><p style={{ margin: '5px 0 0' }}>当前剩余 {student.remainingLessons} 节课。如需继续伴学，欢迎提前与老师沟通续课与到校安排。</p></div>}
              <footer style={{ borderTop: `1px dashed ${t.border}`, paddingTop: '16px', color: '#526275', fontSize: '10px' }}><div>{settings.slogan}</div><div style={{ marginTop: '5px' }}>私密家校反馈 · 感谢您的信任与配合{!settings.hideWatermark && ' · 青藤学情 AI'}</div></footer>
            </div>
          </div>
        </div>
        <div className="study-export-actions"><button type="button" className="study-button study-primary" disabled={isExporting} onClick={() => void download()}>{isExporting ? <Loader2 size={17} className="animate-spin" /> : <Download size={17} />}{isExporting ? '正在生成长图…' : '保存安心日报长图 (PNG)'}</button><button type="button" className="study-button" onClick={() => void copy()}><Copy size={16} />复制微信文本</button></div>
        {feedback && <p role={feedback.error ? 'alert' : 'status'} className={`study-export-feedback ${feedback.error ? 'study-error' : ''}`}>{feedback.text}</p>}
      </section>
    </div>
  );
}
