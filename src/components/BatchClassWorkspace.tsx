import { COMMENT_STYLE_LABELS, getBatchCommentStyle } from '../data/commentStyles';
import React, { useEffect, useRef, useState } from 'react';
import type { BatchStudentOverride, ClassBatchSession, ClassGroup, MistakeItem, Student } from '../types';
import type { WorkspaceData } from '../data/storage';
import { applyPerformanceToPendingStudents, createBatchSession, createMistake, createStudentOverride, getClassGroups, getReportMistakes, publishClassBatch, updateStudentOverride, UNASSIGNED_CLASS_ID } from '../data/classBatch';
import { analyzeMistakeAndGenerateReport } from '../services/aiAnalyzer';
import { compressImage, rotateImage90, whitenDocument } from '../utils/imageEnhance';
import { getSpeechRecognition, startVoiceDictation } from '../utils/voiceDictation';
import { MathText } from './MathText';

type UpdateWorkspace = React.Dispatch<React.SetStateAction<WorkspaceData>>;
export function BatchClassWorkspace({ data, onChange, onOpenPricing }: { data: WorkspaceData; onChange: UpdateWorkspace; onOpenPricing: () => void }) {
  const groups = getClassGroups(data.students, data.classGroups);
  const group = groups.find((item) => item.id === data.selectedClassId) ?? groups[0];
  const session = data.batchSessionsByClass?.[group.id];
  useEffect(() => {
    if (!session) onChange((previous) => ({ ...previous, selectedClassId: group.id,
      batchSessionsByClass: { ...previous.batchSessionsByClass, [group.id]: previous.batchSessionsByClass?.[group.id] ?? createBatchSession(group.id) } }));
  }, [group.id, session, onChange]);
  return <div className="batch-workspace flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
    <div className="batch-form mb-5">
      <label>当前班级<select value={group.id} onChange={(event) => { const id = event.target.value; const selected = groups.find((item) => item.id === id); onChange((previous) => ({ ...previous, selectedClassId: id, selectedStudentId: selected?.studentIds[0] ?? previous.selectedStudentId })); }}>
        {groups.map((item) => <option key={item.id} value={item.id}>{item.name}（{item.studentIds.length} 人）</option>)}
      </select></label>
      {!data.classGroups?.length && <button type="button" className="batch-button" onClick={() => {
        const created: ClassGroup = { ...group, id: `class-${crypto.randomUUID()}`, name: `${data.students[0]?.grade ?? ''}学习小班`,
          grade: data.students[0]?.grade ?? '', teacherName: data.settings.teacherName };
        onChange((previous) => ({ ...previous, classGroups: [...(previous.classGroups ?? []), created], selectedClassId: created.id }));
      }}>一键新建班级 · 纳入未分班学生</button>}
      {group.id === UNASSIGNED_CLASS_ID && <p className="text-xs text-slate-500">未分班学生也可批量生成；当前按{group.subject}整理，其他学科可先新建班级。</p>}
    </div>
    {session && <BatchSessionEditor key={`${group.id}-${session.id}`} group={group} session={session} data={data} onChange={onChange} onOpenPricing={onOpenPricing} />}
  </div>;
}

function BatchSessionEditor({ group, session, data, onChange, onOpenPricing }: {
  group: ClassGroup; session: ClassBatchSession; data: WorkspaceData; onChange: UpdateWorkspace; onOpenPricing: () => void;
}) {
  const members = data.students.filter((student) => group.studentIds.includes(student.id));
  const [activeId, setActiveId] = useState(members.find((student) => student.id === data.selectedStudentId)?.id ?? members[0]?.id ?? '');
  const active = members.find((student) => student.id === activeId) ?? members[0];
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const [imageBusy, setImageBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [deduct, setDeduct] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const update = (fn: (current: ClassBatchSession) => ClassBatchSession) => onChange((previous) => {
    const current = previous.batchSessionsByClass?.[group.id];
    if (!current || current.id !== session.id) return previous;
    return { ...previous, batchSessionsByClass: { ...previous.batchSessionsByClass, [group.id]: fn(current) } };
  });
  const updateOverride = (id: string, patch: Partial<BatchStudentOverride>) => update((current) => ({ ...current,
    studentOverrides: { ...current.studentOverrides, [id]: updateStudentOverride(current.studentOverrides[id] ?? createStudentOverride(), patch) } }));
  const analyze = async (personal = false) => {
    if (busyRef.current || !active || imageBusy || recording) return;
    const input = personal ? [session.studentOverrides[active.id]?.personalExtraMistake].filter((item): item is MistakeItem => !!item) : session.sharedMistakes;
    if (input.some((item) => !item.mistakeImage && !item.originalQuestion.trim())) { setMessage('请先上传、粘贴错题图片，或在高级编辑中输入题干。'); return; }
    if (data.settings.planName === '免费体验版' && data.settings.aiCreditsLeft < input.length) { onOpenPricing(); return; }
    busyRef.current = true; setBusy(true); setMessage('正在逐题解析，请稍候…');
    try {
      for (const item of input) {
        const generated = await analyzeMistakeAndGenerateReport({ student: active, subject: group.subject,
          mistakeText: item.originalQuestion, mistakeImage: item.mistakeImage, deductLesson: 0,
          performance: session.studentOverrides[active.id]?.performance ?? createStudentOverride().performance,
          teacherVoiceNote: session.studentOverrides[active.id]?.teacherVoiceNote,
          commentStyle: getBatchCommentStyle(group.studentIds.indexOf(active.id)), settings: data.settings });
        if (!mounted.current) return;
        const result = { ...getReportMistakes(generated)[0], id: item.id };
        onChange((previous) => {
          const current = previous.batchSessionsByClass?.[group.id];
          if (!current || current.id !== session.id) return previous;
          const demo = current.generationMode === 'demo' || generated.generationMode === 'demo';
          const next: ClassBatchSession = { ...current, generationMode: demo ? 'demo' : 'llm',
            ...(personal ? { studentOverrides: { ...current.studentOverrides, [active.id]: {
              ...(current.studentOverrides[active.id] ?? createStudentOverride()), status: 'edited', personalExtraMistake: result,
            } } } : { sharedMistakes: current.sharedMistakes.map((old) => old.id === item.id ? result : old) }) };
          return { ...previous, settings: { ...previous.settings, aiCreditsLeft: Math.max(0, previous.settings.aiCreditsLeft - 1) },
            batchSessionsByClass: { ...previous.batchSessionsByClass, [group.id]: next } };
        });
      }
      setMessage('解析已完成，请核对题干、错因和分步解析后同步。演示内容仅生成草稿。');
    } catch (error) { if (mounted.current) setMessage(error instanceof Error ? error.message : '解析失败，已保留已完成的内容。'); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  const override = active ? session.studentOverrides[active.id] ?? createStudentOverride() : undefined;
  const locked = busy || imageBusy || recording;
  const editedCount = members.filter((student) => session.studentOverrides[student.id]?.status === 'edited').length;
  const pendingOthers = members.filter((student) => student.id !== active?.id && session.studentOverrides[student.id]?.status !== 'edited').length;
  return <div className="space-y-5">
    <div className="flex flex-wrap gap-2 items-center justify-between">
      <span className="text-xs text-slate-500">本节日期 · {session.date}</span>
      <button type="button" className="batch-button" disabled={locked} onClick={() => {
        if (!window.confirm('开始新一节课？本节已同步的报告会保留，未同步的编辑将清空。')) return;
        update(() => createBatchSession(group.id));
      }}>开始新一节课</button>
    </div>
    <section className="batch-section">
      <h2>本节全班共性内容 <span>录 1 次全班复用</span></h2>
      <p className="batch-description">拍照或粘贴错题，最多 3 道。解析完成后可逐题核对。</p>
      {session.sharedMistakes.map((mistake, index) => <MistakeEditor key={mistake.id} item={mistake} title={`共性错题 ${index + 1}`}
        disabled={busy || recording || imageBusy} onBusy={setImageBusy} onChange={(patch) => update((current) => ({ ...current,
          sharedMistakes: current.sharedMistakes.map((item) => item.id === mistake.id ? { ...item, ...patch } : item) }))}
        onDelete={session.sharedMistakes.length > 1 ? () => update((current) => ({ ...current, sharedMistakes: current.sharedMistakes.filter((item) => item.id !== mistake.id) })) : undefined} />)}
      <div className="flex flex-wrap gap-2 mt-3">
        <button type="button" className="batch-button" disabled={locked || session.sharedMistakes.length >= 3}
          onClick={() => update((current) => ({ ...current, sharedMistakes: [...current.sharedMistakes, createMistake()] }))}>＋ 添加共性错题（{session.sharedMistakes.length}/3）</button>
        <button type="button" className="batch-button batch-primary" disabled={locked || !members.length} onClick={() => void analyze()}>{busy ? '正在解析…' : 'AI 解析共性错题'}</button>
      </div>
    </section>
    <section className="batch-section">
      <h2>学生个体差异 <span>横向标签快速微调 · 已微调 {editedCount} / {members.length} 人</span></h2>
      {!members.length && <p className="batch-description">班级暂无学生，请在左侧编辑班级并添加学生。</p>}
      <div className="batch-student-tabs" role="tablist" aria-label="学生个体差异">
        {members.map((student) => <button type="button" role="tab" key={student.id} disabled={locked} aria-selected={active?.id === student.id}
          onClick={() => { setActiveId(student.id); onChange((previous) => ({ ...previous, selectedStudentId: student.id })); }}>
          {student.name}<small>{COMMENT_STYLE_LABELS[getBatchCommentStyle(group.studentIds.indexOf(student.id))]}</small>
          <small className={`batch-edit-badge ${session.studentOverrides[student.id]?.status === 'edited' ? 'is-edited' : ''}`}>
            {session.studentOverrides[student.id]?.status === 'edited' ? '✓ 已微调' : '待补充'}
          </small>
        </button>)}
      </div>
      {active && override && <div role="tabpanel" aria-label={`${active.name}个体差异`}>
        <StudentDifferences key={active.id} student={active} override={override} disabled={busy || imageBusy} onRecording={setRecording}
          baselineDisabled={locked || pendingOthers === 0} onApplyBaseline={() => {
            if (locked || pendingOthers === 0) return;
            update((current) => applyPerformanceToPendingStudents(current, members, active.id));
            setMessage(`已将当前四维评分应用到其余 ${pendingOthers} 位未微调学生。`);
          }}
          onChange={(patch) => updateOverride(active.id, patch)} />
        <label className="batch-check mt-4"><input type="checkbox" disabled={locked} checked={!!override.personalExtraMistake}
          onChange={(event) => updateOverride(active.id, { personalExtraMistake: event.target.checked ? createMistake() : undefined })} />额外追加 1 道个人专属错题</label>
        {override.personalExtraMistake && <>
          <MistakeEditor key={override.personalExtraMistake.id} title={`${active.name}的个人错题`} item={override.personalExtraMistake}
            disabled={locked} onBusy={setImageBusy} onChange={(patch) => updateOverride(active.id, { personalExtraMistake: { ...override.personalExtraMistake!, ...patch } })} />
          <button type="button" className="batch-button mt-2" disabled={locked} onClick={() => void analyze(true)}>AI 解析个人错题</button>
        </>}
      </div>}
    </section>
    <section className="batch-section batch-form">
      <h2>全班反馈与课时</h2>
      <fieldset disabled={locked}><legend className="text-sm mb-2">实到名单（取消勾选即为缺席 / 请假）</legend>
        <div className="batch-checklist">{members.map((student) => <label key={student.id}><input type="checkbox"
          checked={session.studentOverrides[student.id]?.attended ?? true} onChange={(event) => updateOverride(student.id, { attended: event.target.checked })} />
          {student.name} · {student.remainingLessons} 课时</label>)}</div>
      </fieldset>
      <label className="batch-check"><input type="checkbox" disabled={locked || session.generationMode === 'demo'} checked={deduct}
        onChange={(event) => setDeduct(event.target.checked)} />同步扣减实到学生 1 课时</label>
      {session.generationMode === 'demo' && <p className="text-sm text-amber-800">当前含本地演示内容：同步为草稿，不扣课时。连接实时模型后请开始新一节课。</p>}
      <button id="batch-publish-sync-btn" type="button" className="batch-button batch-primary w-full" disabled={locked || !members.length} onClick={async () => {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true);
        try {
          // Validate all questions before charging for any per-student commentary.
          publishClassBatch(data, group, session, deduct);
          const pending = session.generationMode === 'llm' ? members.filter((member) => !session.studentOverrides[member.id]?.teacherComment.trim()) : [];
          if (data.settings.planName === '免费体验版' && data.settings.aiCreditsLeft < pending.length) { onOpenPricing(); return; }
          for (const member of pending) {
            const personal = session.studentOverrides[member.id] ?? createStudentOverride();
            setMessage(`正在生成 ${member.name} 的${COMMENT_STYLE_LABELS[getBatchCommentStyle(group.studentIds.indexOf(member.id))]}点评…`);
            const generated = await analyzeMistakeAndGenerateReport({ student: member, subject: group.subject,
              mistakeText: [...session.sharedMistakes, ...(personal.personalExtraMistake ? [personal.personalExtraMistake] : [])].map((item) => `${item.originalQuestion.trim() || '图片错题'}\n错因：${item.errorCause}`).join('\n\n'),
              performance: personal.performance, teacherVoiceNote: personal.teacherVoiceNote,
              commentStyle: getBatchCommentStyle(group.studentIds.indexOf(member.id)), deductLesson: 0, settings: data.settings });
            if (!mounted.current) return;
            onChange((previous) => {
              const current = previous.batchSessionsByClass?.[group.id];
              if (!current || current.id !== session.id) return previous;
              return { ...previous, settings: { ...previous.settings, aiCreditsLeft: Math.max(0, previous.settings.aiCreditsLeft - 1) },
                batchSessionsByClass: { ...previous.batchSessionsByClass, [group.id]: { ...current,
                  generationMode: generated.generationMode === 'demo' ? 'demo' : current.generationMode,
                  studentOverrides: { ...current.studentOverrides, [member.id]: { ...(current.studentOverrides[member.id] ?? createStudentOverride()), teacherComment: generated.teacherComment, commentGenerated: true } } } } };
            });
          }
          onChange((previous) => {
            const current = previous.batchSessionsByClass?.[group.id];
            if (!current || current.id !== session.id) return previous;
            return publishClassBatch(previous, group, current, deduct);
          });
          setMessage(`已同步 ${members.length} 位学生的学情反馈，可在右侧批量导出。演示内容仅保存草稿；同一节课重复同步不会重复扣课时。`);
        } catch (error) { setMessage(error instanceof Error ? error.message : '同步失败，已保留完成的点评，请重试。'); }
        finally { busyRef.current = false; if (mounted.current) setBusy(false); }
      }}>生成并同步全班学情反馈</button>
      {message && <p role="status" className="text-sm leading-relaxed text-emerald-900">{message}</p>}
    </section>
  </div>;
}

function StudentDifferences({ student, override, disabled, onChange, onRecording, baselineDisabled, onApplyBaseline }: {
  student: Student; override: BatchStudentOverride; disabled: boolean;
  baselineDisabled: boolean; onApplyBaseline: () => void;
  onChange: (patch: Partial<BatchStudentOverride>) => void; onRecording: (value: boolean) => void;
}) {
  const voice = useRef<ReturnType<typeof startVoiceDictation> | null>(null);
  const [state, setState] = useState<'idle' | 'recording' | 'stopping'>('idle');
  const [error, setError] = useState('');
  useEffect(() => () => { voice.current?.cancel(); onRecording(false); }, []);
  const start = () => {
    const Recognition = getSpeechRecognition();
    if (!Recognition) return;
    setError(''); setState('recording'); onRecording(true);
    try {
      voice.current = startVoiceDictation(Recognition, { initialText: override.teacherVoiceNote,
        onText: (teacherVoiceNote) => onChange({ teacherVoiceNote }), onStopping: () => setState('stopping'),
        onEnd: () => { setState('idle'); onRecording(false); }, onError: setError });
    } catch { setState('idle'); onRecording(false); setError('无法开启麦克风，请直接输入课堂观察。'); }
  };
  return <div className="batch-form">
    <div className="batch-ratings">{([['focus', '课堂专注'], ['standard', '解题规范'], ['interaction', '互动积极'], ['homework', '作业完成']] as const).map(([key, title]) =>
      <div key={key}><span>{title}</span><div role="group" aria-label={`${student.name}${title}`}>
        {[1, 2, 3, 4, 5].map((score) => <button type="button" key={score} disabled={disabled} aria-label={`${score}星`} aria-pressed={override.performance[key] === score}
          style={{ color: score <= override.performance[key] ? '#D97706' : '#CBD5E1' }}
          onClick={() => onChange({ performance: { ...override.performance, [key]: score } })}>★</button>)}
      </div></div>)}</div>
    <button type="button" className="batch-button" disabled={baselineDisabled} onClick={onApplyBaseline}>
      将当前四维评分应用到其余未微调学生
    </button>
    <div className="flex flex-wrap justify-between items-center gap-2"><strong className="text-sm">老师口述 30 秒 / 个性化表扬</strong>
      <button type="button" className="batch-button" disabled={disabled || !getSpeechRecognition() || state === 'stopping'}
        onClick={() => state === 'recording' ? voice.current?.stop() : start()}>{state === 'recording' ? '停止录音' : state === 'stopping' ? '正在收尾…' : '开始口述（30 秒）'}</button>
    </div>
    {!getSpeechRecognition() && <p className="text-xs text-slate-500">当前浏览器不支持网页语音，可使用输入法语音转文字。</p>}
    <label>课堂观察<textarea rows={3} disabled={disabled || state !== 'idle'} value={override.teacherVoiceNote} onChange={(event) => onChange({ teacherVoiceNote: event.target.value })} placeholder="例如：今天主动检查了两次计算，进步很明显。" /></label>
    <label>老师专属点评<textarea rows={3} disabled={disabled} value={override.teacherComment} onChange={(event) => onChange({ teacherComment: event.target.value })} placeholder="选填；未填写时采用上方课堂观察。" /></label>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </div>;
}

function MistakeEditor({ item, title, disabled, onChange, onDelete, onBusy }: {
  item: MistakeItem; title: string; disabled: boolean; onChange: (patch: Partial<MistakeItem>) => void;
  onDelete?: () => void; onBusy: (busy: boolean) => void;
}) {
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false), mounted = useRef(true);
  const original = useRef(item.mistakeImage);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const process = async (action: 'upload' | 'rotate' | 'whiten' | 'restore', file?: File) => {
    if (disabled || busy.current) return;
    busy.current = true; setProcessing(true); onBusy(true); setError('');
    try {
      const image = action === 'upload' && file ? await compressImage(file) : action === 'rotate' && item.mistakeImage
        ? await rotateImage90(item.mistakeImage) : action === 'whiten' && item.mistakeImage ? await whitenDocument(item.mistakeImage) : original.current;
      if (!mounted.current) return;
      if (action === 'upload') original.current = image;
      onChange({ mistakeImage: image });
    } catch (error) { if (mounted.current) setError(error instanceof Error ? error.message : '图片处理失败，请重试'); }
    finally { busy.current = false; if (mounted.current) { setProcessing(false); onBusy(false); } }
  };
  return <fieldset disabled={disabled || processing} className="batch-mistake batch-form" onPaste={(event) => {
    const image = Array.from(event.clipboardData.items).find((entry) => entry.type.startsWith('image/'))?.getAsFile();
    if (image) { event.preventDefault(); void process('upload', image); }
  }}>
    <div className="flex items-center justify-between"><h3>{title}</h3>{onDelete && <button type="button" className="batch-link" onClick={onDelete}>删除此题</button>}</div>
    <label className="batch-upload" tabIndex={disabled ? -1 : 0}>
      {item.mistakeImage ? <img src={item.mistakeImage} alt={`${title}原题`} /> : <span>＋ 上传错题图片<br /><small>点击选择图片，或在此处 Ctrl / Cmd + V 粘贴</small></span>}
      <input type="file" accept="image/*" aria-label={`${title}上传图片`} onChange={(event) => { const file = event.target.files?.[0]; if (file) void process('upload', file); event.target.value = ''; }} />
    </label>
    {item.mistakeImage && <div className="flex flex-wrap gap-2">
      <button type="button" className="batch-button" onClick={() => void process('rotate')}>旋转 90°</button>
      <button type="button" className="batch-button" onClick={() => void process('whiten')}>扫描增白</button>
      <button type="button" className="batch-button" onClick={() => void process('restore')}>恢复原图</button>
      <button type="button" className="batch-link" onClick={() => onChange({ mistakeImage: undefined })}>移除图片</button>
    </div>}
    {processing && <p role="status">正在处理图片…</p>}{error && <p role="alert" className="text-red-700 text-sm">{error}</p>}
    <details><summary>高级公式/文字编辑</summary><label className="mt-2">原题题干<textarea rows={3} value={item.originalQuestion} onChange={(event) => onChange({ originalQuestion: event.target.value })} /></label></details>
    {item.originalQuestion && <div className="text-sm leading-relaxed"><MathText>{item.originalQuestion}</MathText></div>}
    <details open={!!item.errorCause}><summary>核对与微调解析（也可手动填写）</summary>
      <div className="batch-form mt-3">
        <label>错因诊断<textarea rows={2} value={item.errorCause} onChange={(event) => onChange({ errorCause: event.target.value })} /></label>
        <label>知识标签（逗号分隔）<input value={item.knowledgeTags.join('，')} onChange={(event) => onChange({ knowledgeTags: event.target.value.split(/[,，]/) })} /></label>
        <label>分步解析（每行一步）<textarea rows={4} value={item.solutionSteps.join('\n')} onChange={(event) => onChange({ solutionSteps: event.target.value.split('\n') })} /></label>
        {item.variants.map((variant, index) => <div className="batch-form border-t border-stone-200 pt-2" key={variant.id}>
          <strong className="text-xs">变式 {index + 1}</strong>
          {([['title', '标题'], ['content', '题目'], ['hint', '思路提示'], ['answer', '参考答案']] as const).map(([key, label]) => <label key={key}>{label}
            <textarea rows={2} value={variant[key]} onChange={(event) => onChange({ variants: item.variants.map((old) => old.id === variant.id ? { ...old, [key]: event.target.value } : old) })} />
          </label>)}
          <button type="button" className="batch-link" onClick={() => onChange({ variants: item.variants.filter((old) => old.id !== variant.id) })}>删除变式 {index + 1}</button>
        </div>)}
        <button type="button" className="batch-button" onClick={() => onChange({ variants: [...item.variants, { id: `variant-${crypto.randomUUID()}`, title: `变式题 ${item.variants.length + 1}`, content: '', hint: '', answer: '' }] })}>＋ 添加变式题</button>
      </div>
    </details>
  </fieldset>;
}
