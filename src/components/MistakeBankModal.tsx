import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { flushSync } from 'react-dom';
import type { WorkspaceData } from '../data/storage';
import { buildMistakeBank, filterMistakeBank, type MistakeAsset, type MistakeBankFilter } from '../data/mistakeBank';
import { getClassGroups } from '../data/classBatch';
import { Modal } from './Modal';
import { MathText } from './MathText';

export function PreExamPaper({ assets, title, header, includeVariants }: {
  assets: MistakeAsset[]; title: string; header: string; includeVariants: boolean;
}) {
  const questions = assets.flatMap((asset) => [
    { id: asset.id, question: asset.originalQuestion, image: asset.mistakeImage, subject: asset.subject,
      answer: [asset.errorCause, ...asset.solutionSteps].filter(Boolean).join('\n') || '请老师补充解析。' },
    ...(includeVariants && asset.variants[0] ? [{ id: `${asset.id}-variant`, question: `【变式巩固】${asset.variants[0].content}`,
      image: undefined, subject: asset.subject, answer: [asset.variants[0].answer, asset.variants[0].hint].filter(Boolean).join('\n') || '请老师补充答案。' }] : []),
  ]);
  return <article className="pre-exam-paper">
    <header><p>错题复盘 · 独立重做 · 考前巩固</p><h1>{title.trim() || '考前错题清零卷'}</h1><p>{header.trim() || '姓名：____________  班级：____________'}　日期：____________</p></header>
    {questions.map((question, index) => <section className="pre-exam-question" key={question.id}>
      <h2>{index + 1}. <span>〔{question.subject}〕</span><MathText>{question.question || '请根据图片作答。'}</MathText></h2>
      {question.image && <img src={question.image} alt={`第 ${index + 1} 题原图`} />}
      <div className="pre-exam-writing">写出思路与完整步骤</div>
    </section>)}
    <section className="pre-exam-answers"><h2>✂️ 剪裁线 · 参考答案与解析</h2>
      {questions.map((question, index) => <div key={question.id}><strong>{index + 1}.</strong> <MathText>{question.answer}</MathText></div>)}
    </section>
  </article>;
}

export function MistakeBankModal({ data, onClose, onRequireUpgrade }: {
  data: WorkspaceData; onClose: () => void; onRequireUpgrade?: (reason?: string) => void;
}) {
  const assets = useMemo(() => buildMistakeBank(data.reportsByStudent, data.students, data.classGroups), [data.reportsByStudent, data.students, data.classGroups]);
  const [filter, setFilter] = useState<MistakeBankFilter>({});
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [includeVariants, setIncludeVariants] = useState(false);
  const [title, setTitle] = useState('考前错题清零卷');
  const [header, setHeader] = useState('姓名：____________  班级：____________');
  const [printing, setPrinting] = useState(false);
  const [printAssets, setPrintAssets] = useState<MistakeAsset[]>([]);
  const [message, setMessage] = useState('');
  const printRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const filtered = filterMistakeBank(assets, filter);
  const chosen = assets.filter((asset) => selected.has(asset.id));
  const allSelected = filtered.length > 0 && filtered.every((asset) => selected.has(asset.id));
  const setField = (key: keyof MistakeBankFilter, value: string) => setFilter((current) => ({ ...current, [key]: value }));
  const print = async () => {
    if (!chosen.length || busy.current) return;
    if (data.settings.planName === '免费体验版') {
      const reason = '批量考前组卷《考前错题清零卷》需开通付费版，可先浏览错题库与试卷预览。';
      setMessage(reason); onRequireUpgrade?.(reason); return;
    }
    busy.current = true; setPrinting(true); setMessage('');
    flushSync(() => setPrintAssets(structuredClone(chosen)));
    try {
      await document.fonts.ready;
      await Promise.all(Array.from(printRef.current?.querySelectorAll('img') ?? []).map((img) => img.decode()));
      window.print();
    } catch { setMessage('题目图片未能加载，暂未打印。请检查图片后重试。'); }
    finally { setPrinting(false); busy.current = false; }
  };
  const options = [
    { key: 'subject' as const, label: '学科', values: ['数学', '英语', '物理', '化学', '语文'].map((s) => [s, s]) },
    { key: 'grade' as const, label: '年级', values: [...new Set(assets.flatMap((a) => a.grades))].map((s) => [s, s]) },
    { key: 'classId' as const, label: '班级', values: getClassGroups(data.students, data.classGroups).map((g) => [g.id, g.name]) },
    { key: 'studentId' as const, label: '学生', values: data.students.map((s) => [s.id, s.name]) },
    { key: 'knowledgeTag' as const, label: '知识点标签', values: [...new Set(assets.flatMap((a) => a.knowledgeTags))].sort().map((s) => [s, s]) },
  ];
  return <>
    <Modal label="错题库" onClose={onClose} wide><div className="mistake-bank batch-form">
      <div className="flex items-center justify-between"><h1 className="text-xl font-bold text-emerald-900">错题库</h1><button className="batch-button" onClick={onClose}>关闭</button></div>
      <p className="text-sm text-slate-500">汇总已保存的错题，按出错人数优先排序。草稿不入库。</p>
      <div className="mistake-bank-filters">{options.map(({ key, label, values }) => <label key={key}>{label}<select value={filter[key] ?? ''} onChange={(e) => setField(key, e.target.value)}><option value="">全部{label}</option>{values.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>)}</div>
      <label>搜索题干 / 错因 / 知识点<input value={filter.search ?? ''} onChange={(e) => setField('search', e.target.value)} placeholder="输入关键词" /></label>
      <label className="batch-check"><input type="checkbox" checked={allSelected} onChange={(e) => setSelected((current) => { const next = new Set(current); filtered.forEach((a) => e.target.checked ? next.add(a.id) : next.delete(a.id)); return next; })} />全选当前筛选（{filtered.length} 题）</label>
      <div className="mistake-bank-list">{filtered.map((asset) => <label className="mistake-bank-item" key={asset.id}>
        <input type="checkbox" aria-label={`选择错题：${asset.originalQuestion || '图片题'}`} checked={selected.has(asset.id)} onChange={(e) => setSelected((current) => { const next = new Set(current); if (e.target.checked) next.add(asset.id); else next.delete(asset.id); return next; })} />
        <div><div className="flex gap-3 items-center text-xs text-slate-500"><strong className="text-amber-800">出错 {asset.errorStudentCount} 人</strong><span>{asset.subject} · {asset.grades.join(' / ')} · {asset.latestDate}</span></div>
          <p><MathText>{asset.originalQuestion || '图片题'}</MathText></p>{asset.mistakeImage && <img src={asset.mistakeImage} alt="错题原图" />}
          <small>{asset.knowledgeTags.join(' · ')}</small></div>
      </label>)}{!filtered.length && <p className="study-empty">暂无符合条件的已保存错题。</p>}</div>
      <label>试卷标题<input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>学生 / 班级抬头<input value={header} onChange={(e) => setHeader(e.target.value)} /></label>
      <label className="batch-check"><input type="checkbox" checked={includeVariants} onChange={(e) => setIncludeVariants(e.target.checked)} />附带每题 1 道变式巩固题</label>
      {includeVariants && chosen.some((a) => !a.variants.length) && <p className="text-xs text-amber-800">部分错题尚无变式，将仅打印原题。</p>}
      <div className="flex flex-wrap gap-3 items-center"><button className="batch-button batch-primary" disabled={!chosen.length || printing} onClick={() => void print()}>{printing ? '正在准备…' : '一键生成《考前错题清零卷》(A4 打印)'}</button><span className="text-xs">已选 {chosen.length} 题（跨筛选保留）</span><button className="batch-button" onClick={() => setSelected(new Set())}>清空选择</button></div>
      {message && <p role="alert">{message}</p>}
      {chosen.length > 0 && <details><summary>试卷预览</summary><PreExamPaper assets={chosen} title={title} header={header} includeVariants={includeVariants} /></details>}
    </div></Modal>
    {printAssets.length > 0 && typeof document !== 'undefined' && createPortal(<div ref={printRef} className="pre-exam-print-root"><PreExamPaper assets={printAssets} title={title} header={header} includeVariants={includeVariants} /></div>, document.body)}
  </>;
}
