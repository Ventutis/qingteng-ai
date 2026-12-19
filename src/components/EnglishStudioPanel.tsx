import { useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Feather, Loader2, Printer } from 'lucide-react';
import type { ReportTheme, Student, StudioSettings } from '../types';
import { getClientId } from '../services/clientId';
import { createDictationItems, DICTATION_MODES, DIMENSION_LIMITS, ESSAY_PRESETS, evaluateEssayLocal, paginateDictation, parseCustomWordList, VOCABULARY_PACKS, type DictationMode, type EnglishLevel, type EssayEvaluation } from '../data/englishStudio';

interface Props {
  student: Student;
  settings: StudioSettings;
  theme: ReportTheme;
  onThemeChange: (theme: ReportTheme) => void;
  onQuotaChange: (quota: Pick<StudioSettings, 'aiCreditsLeft' | 'planName' | 'hideWatermark'>) => void;
  onOpenPricing: () => void;
}
const THEMES = {
  emerald: { name: '书院雅致绿', ink: '#0F5132', accent: '#D1FAE5', paper: '#FAF9F5', soft: '#EDF5EF', border: '#D6DED5' },
  navy: { name: '教研专业蓝', ink: '#1E3A5F', accent: '#DBEAFE', paper: '#F8FAFC', soft: '#EBF1F8', border: '#CDD8E5' },
  amber: { name: '暖纸手账风', ink: '#92400E', accent: '#FEF3C7', paper: '#FFFDF7', soft: '#FBF2DF', border: '#E7DCC6' },
};
const TABS = [{ id: 'essay', label: '作文精批报告' }, { id: 'dictation', label: '高频词默写单' }] as const;

export function EnglishStudioPanel({ student, settings, theme, onThemeChange, onQuotaChange, onOpenPricing }: Props) {
  const [tab, setTab] = useState<'essay' | 'dictation'>('essay');
  const [level, setLevel] = useState<EnglishLevel>('中考');
  const [presetId, setPresetId] = useState(ESSAY_PRESETS[0].id);
  const [topic, setTopic] = useState(ESSAY_PRESETS[0].topic);
  const [essayText, setEssayText] = useState(ESSAY_PRESETS[0].essayText);
  const [report, setReport] = useState<{ evaluation: EssayEvaluation; topic: string; level: EnglishLevel; essayText: string; mode: 'demo' | 'llm' } | null>(null);
  const [generating, setGenerating] = useState(false);
  const generatingRef = useRef(false);
  const [quotaError, setQuotaError] = useState(false);
  const [packId, setPackId] = useState(VOCABULARY_PACKS[0].id);
  const [customWords, setCustomWords] = useState('');
  const [dictationMode, setDictationMode] = useState<DictationMode>('看中文写英文');
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const exportBusy = useRef(false);
  const cardRef = useRef<HTMLElement>(null);
  const t = THEMES[theme];
  const evaluation = report?.evaluation;
  const stale = !!report && (report.level !== level || report.topic !== topic || report.essayText !== essayText);
  const pack = VOCABULARY_PACKS.find((item) => item.id === packId);
  const words = pack?.words ?? parseCustomWordList(customWords);
  const pages = paginateDictation(createDictationItems(words, dictationMode));
  const packName = pack?.name ?? '自定义词表';
  const sectionStyle: CSSProperties = { padding: '24px 0', borderBottom: `1px solid ${t.border}` };
  const headingStyle: CSSProperties = { margin: '0 0 16px', fontSize: '15px', color: t.ink, fontWeight: 700 };

  async function generate() {
    if (!/[a-z]/i.test(essayText) || generatingRef.current) return;
    generatingRef.current = true;
    setGenerating(true);
    setFeedback(null);
    setQuotaError(false);
    try {
      const clientId = getClientId();
      const response = await fetch('/api/analyze-essay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Client-Id': clientId },
        body: JSON.stringify({ student, level, topic, essayText, activationCode: settings.activationCode || '', clientId }),
      });
      const data = await response.json().catch(() => null);
      if (response.status === 402 || response.status === 403) {
        setQuotaError(true);
        throw new Error(data?.error || 'AI 额度不足或激活码无效，请查看套餐或输入激活码。');
      }
      if (!response.ok || !data?.ok) throw new Error(data?.error || '作文评分服务暂不可用，请确认后端服务已启动。');
      if (!['demo', 'llm'].includes(data.mode) || (data.mode === 'llm' && !data.result)
        || !Number.isFinite(data.quota?.remainingCredits)) throw new Error('作文评分返回格式异常，请稍后重试。');
      onQuotaChange({ aiCreditsLeft: data.quota.remainingCredits, planName: data.quota.planName, hideWatermark: data.quota.hideWatermark });
      setReport({ evaluation: data.mode === 'demo' ? evaluateEssayLocal(student, level, topic, essayText) : data.result,
        level, topic, essayText, mode: data.mode });
      setFeedback({ error: false, text: `${data.mode === 'demo' ? '本地演示' : 'AI'}精批报告已生成，请复核后分享给家长。` });
    } catch (error) {
      setFeedback({ error: true, text: error instanceof Error ? error.message : '无法连接作文评分服务，请稍后重试。' });
    } finally {
      generatingRef.current = false;
      setGenerating(false);
    }
  }
  async function copy() {
    if (!report || stale) return;
    try {
      await navigator.clipboard.writeText(`${settings.studioName} · 英语作文精批报告\n${report.evaluation.parentComment}\n—— ${settings.teacherName}\n${settings.slogan}`);
      setFeedback({ error: false, text: '微信点评已复制。' });
    } catch { setFeedback({ error: true, text: '复制失败，请允许剪贴板访问，或手动复制报告中的家长点评。' }); }
  }
  async function download() {
    if (!cardRef.current || !report || stale || exportBusy.current) return;
    exportBusy.current = true;
    setExporting(true);
    setFeedback(null);
    const filename = `${student.name}-${report.level}-英语作文精批报告.png`;
    const snapshot = cardRef.current.cloneNode(true) as HTMLElement;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:520px;pointer-events:none;';
    host.append(snapshot);
    document.body.append(host);
    try {
      const { default: html2canvas } = await import('html2canvas');
      await document.fonts.ready;
      const canvas = await html2canvas(snapshot, {
        scale: 2, backgroundColor: '#FFFFFF', logging: false, windowWidth: 1280,
        onclone: async (doc, card) => {
          doc.body.replaceChildren(card);
          doc.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => node.remove());
          doc.documentElement.style.cssText = 'background:#FFFFFF;color:#1E293B;';
          doc.body.style.cssText = 'margin:0;padding:0;background:#FFFFFF;';
          card.style.width = '520px';
          card.style.maxWidth = 'none';
          await doc.fonts.ready;
        },
      });
      const link = document.createElement('a');
      link.download = filename;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setFeedback({ error: false, text: '精批长图已生成，请在浏览器下载中查看。' });
    } catch { setFeedback({ error: true, text: '图片导出失败，请重试或先复制微信点评。' }); }
    finally { host.remove(); exportBusy.current = false; setExporting(false); }
  }

  const sheets = pages.map((page, pageIndex) => <article key={pageIndex} className="english-dictation-sheet" aria-label={`默写单第 ${pageIndex + 1} 页`}>
    <header className="english-sheet-header">
      <div>{settings.studioName} · ENGLISH PRACTICE</div>
      <h2>高频词默写单</h2>
      <p>{packName} · {dictationMode}</p>
      <div className="english-sheet-meta"><span>姓名：{student.name}</span><span>班级：________</span><span>日期：________</span><span>得分：____ / {page.length}</span></div>
    </header>
    <p className="english-sheet-instruction">根据提示完成默写，每空 1 分。混合模式按题号交替填写英文、中文。</p>
    <ol className="english-word-grid">
      {page.map((item) => <li key={item.number}><div><b>{String(item.number).padStart(2, '0')}</b><span>{item.prompt}</span></div><div className="english-writing-line" aria-label={`第 ${item.number} 题作答区`} /></li>)}
    </ol>
    <section className="english-answer-key">
      <div className="english-cut-line">沿虚线裁下 · 教师答案留存</div>
      <ol>{page.map((item) => <li key={item.number}><b>{item.number}.</b> {item.answer}</li>)}</ol>
    </section>
    <footer>{settings.teacherName} · 先独立默写，再订正巩固<span>第 {pageIndex + 1} / {pages.length} 页</span></footer>
  </article>);

  return <div className="english-studio-panel">
    <header className="english-heading no-print"><div><div className="study-eyebrow">ENGLISH STUDIO · 写得更好，记得更牢</div><h1>英语词文精批</h1><p>{student.name} · {student.grade} · 从逐句订正到词汇积累</p></div><Feather size={28} color="#0F5132" aria-hidden="true" /></header>
    <div className="english-tabs no-print" role="tablist" aria-label="英语学习工具">{TABS.map((item, index) => <button key={item.id} id={`english-tab-${item.id}`} type="button" role="tab" aria-selected={tab === item.id} aria-controls={`english-panel-${item.id}`} tabIndex={tab === item.id ? 0 : -1} onClick={() => { setTab(item.id); setFeedback(null); }} onKeyDown={(event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index;
      setTab(TABS[next].id); setFeedback(null);
      document.getElementById(`english-tab-${TABS[next].id}`)?.focus();
    }}>{item.label}</button>)}</div>
    {tab === 'essay' ? <div id="english-panel-essay" role="tabpanel" aria-labelledby="english-tab-essay" className="english-layout no-print">
      <section className="english-editor" aria-label="作文编辑">
        <h2>01 / 准备学生作文</h2>
        <label>评分学段<select value={level} onChange={(event) => { setLevel(event.target.value as EnglishLevel); setPresetId(''); setFeedback(null); }}><option value="中考">中考（15分）</option><option value="高考">高考（25分）</option></select></label>
        <label>示例作文<select value={presetId} onChange={(event) => setPresetId(event.target.value)}><option value="">选择示例作文</option>{ESSAY_PRESETS.filter((preset) => preset.level === level).map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></label>
        <button type="button" className="study-button" disabled={!presetId} onClick={() => { const preset = ESSAY_PRESETS.find((item) => item.id === presetId); if (preset) { setTopic(preset.topic); setEssayText(preset.essayText); setFeedback(null); } }}>载入示例作文</button>
        <label>作文题目<input value={topic} maxLength={160} placeholder="如：My meaningful school life" onChange={(event) => { setTopic(event.target.value); setFeedback(null); }} /></label>
        <label>学生原文<textarea rows={15} maxLength={8000} value={essayText} placeholder="粘贴学生的英文作文…" onChange={(event) => { setEssayText(event.target.value); setFeedback(null); }} /></label>
        <div className="english-input-meta"><span>{(essayText.match(/\b[A-Za-z]+(?:'[A-Za-z]+)?\b/g) ?? []).length} 词</span><span>最多 8,000 字符</span></div>
        <button type="button" className="study-button study-primary english-full" disabled={generating || !/[a-z]/i.test(essayText)} onClick={() => void generate()}>{generating ? <Loader2 size={16} className="animate-spin" /> : <Feather size={16} />}{generating ? '正在评阅…' : '生成精批报告'}</button>
        <p className="study-hint">每次生成扣除 1 次额度。未启用在线模型时生成本地演示参考报告；评分与修改建议请老师复核。</p>
      </section>
      <section className="english-preview" aria-label="精批报告预览">
        <div className="english-preview-toolbar"><h2>精批报告预览</h2><div className="study-themes" aria-label="报告主题">{(Object.keys(THEMES) as ReportTheme[]).map((key) => <button type="button" key={key} title={THEMES[key].name} aria-label={THEMES[key].name} aria-pressed={theme === key} onClick={() => onThemeChange(key)}><span style={{ backgroundColor: THEMES[key].ink }}>{key === theme && <Check size={13} color="#FFFFFF" />}</span></button>)}</div></div>
        {stale && <p role="status" className="english-stale">作文或学段已修改，请重新生成报告后导出。</p>}
        {!report || !evaluation ? <div className="english-empty"><Feather size={32} color="#0F5132" /><h3>让每一次修改都有收获</h3><p>载入示例或粘贴学生原文，生成逐句订正、表达升级与家长点评。</p><span>01 逐句订正 → 02 表达升级 → 03 润色范文</span></div> : <>
          {/* Self-contained inline HEX/RGB styles also render without Tailwind during PNG export. */}
          <article ref={cardRef} data-english-report style={{ boxSizing: 'border-box', width: '100%', backgroundColor: t.paper, color: '#1E293B', border: `1px solid ${t.border}`, borderRadius: '16px', overflow: 'hidden', overflowWrap: 'anywhere', fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif', fontSize: '13px', lineHeight: 1.8, boxShadow: '0 12px 36px rgba(15,23,42,0.08)' }}>
            <header style={{ backgroundColor: t.ink, color: '#FFFFFF', padding: '28px' }}>
              <div style={{ fontSize: '12px', color: t.accent }}>{settings.studioName}</div>
              <div style={{ marginTop: '26px', letterSpacing: '0.14em', fontSize: '10px', color: t.accent }}>ENGLISH WRITING REVIEW</div>
              <h2 style={{ margin: '6px 0 20px', fontSize: '25px', fontWeight: 700, lineHeight: 1.5 }}>英语作文精批报告</h2>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}><div><strong style={{ fontSize: '20px' }}>{student.name}</strong><div style={{ color: t.accent, fontSize: '12px' }}>{student.grade} · {report.level}写作</div></div><div style={{ padding: '10px 18px', border: '1px solid rgba(255,255,255,0.35)', borderRadius: '12px', textAlign: 'center', flexShrink: 0 }}><strong style={{ fontSize: '34px', lineHeight: 1.2 }}>{evaluation.totalScore}</strong><span style={{ color: t.accent }}> / {evaluation.maxScore}</span><div style={{ fontSize: '10px', color: t.accent }}>{report.mode === 'demo' ? '本地演示参考分' : 'AI 评阅参考分'}</div></div></div>
            </header>
            <div style={{ padding: '0 28px 24px' }}>
              <section style={sectionStyle}><p style={{ margin: '0 0 16px', color: '#526275' }}>写作主题 · {report.topic || '自由写作'}</p><div style={{ display: 'flex', gap: '8px' }}>{([{ key: 'content', label: '内容组织' }, { key: 'grammar', label: '语法准确' }, { key: 'expression', label: '语言表达' }] as const).map(({ key, label }) => <div key={key} style={{ flex: 1, minWidth: 0, padding: '12px 6px', textAlign: 'center', backgroundColor: t.soft, borderRadius: '8px' }}><div style={{ fontSize: '11px', color: '#526275' }}>{label}</div><strong style={{ fontSize: '21px', color: t.ink }}>{evaluation.dimensionScores[key]}<span style={{ fontSize: '11px', fontWeight: 400 }}> / {DIMENSION_LIMITS[report.level][key]}</span></strong></div>)}</div><p style={{ margin: '12px 0 0', fontSize: '10px', color: '#526275' }}>{report.mode === 'demo' ? '规则演示' : 'AI 评阅'} · 非正式考试评分，内容切题性与未检出问题请老师复核。</p></section>
              <section style={sectionStyle}><h3 style={headingStyle}>01 / 逐句订正</h3>{evaluation.corrections.length ? evaluation.corrections.map((item, index) => <div key={index} style={{ marginTop: '18px' }}><div style={{ fontSize: '10px', color: '#526275' }}>句子 {String(index + 1).padStart(2, '0')}</div><p style={{ margin: '5px 0', color: '#9F3225' }}>原句 · {item.original}</p><p style={{ margin: '5px 0', color: t.ink, fontWeight: 600 }}>订正 · {item.corrected}</p><p style={{ margin: '8px 0 0', padding: '10px 12px', backgroundColor: t.soft, borderRadius: '6px', fontSize: '11px', color: '#526275' }}>{item.reason}</p></div>) : <p style={{ margin: 0, color: '#526275' }}>{report.mode === 'demo' ? '暂未命中内置语法规则' : '本次未给出语法订正'}，不代表全文无误，请老师继续逐句检查。</p>}</section>
              <section style={sectionStyle}><h3 style={headingStyle}>02 / 高阶表达升级</h3>{evaluation.upgrades.length ? evaluation.upgrades.map((item, index) => <div key={index} style={{ marginTop: '14px' }}><div><span style={{ color: '#526275' }}>{item.basic}</span><span style={{ color: t.ink, fontWeight: 700 }}> → {item.advanced}</span></div><p style={{ margin: '5px 0 0', fontSize: '11px', color: '#526275' }}>{item.note}</p></div>) : <p style={{ margin: 0, color: '#526275' }}>暂未匹配到可替换的基础表达。可在保留原意的基础上补充具体细节。</p>}</section>
              <section style={sectionStyle}><h3 style={headingStyle}>03 / 润色范文</h3><p style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'Georgia, "Times New Roman", serif', fontSize: '15px', lineHeight: 2 }}>{evaluation.polishedEssay}</p><p style={{ margin: '12px 0 0', fontSize: '10px', color: '#526275' }}>在学生原文上应用以上订正与表达升级，供师生共同复核。</p></section>
              <section style={{ padding: '24px 0' }}><h3 style={headingStyle}>给家长的一段话</h3><p style={{ margin: 0, whiteSpace: 'pre-wrap', color: '#334155' }}>{evaluation.parentComment}</p><div style={{ textAlign: 'right', marginTop: '12px', color: t.ink }}>—— {settings.teacherName}</div></section>
              <footer style={{ borderTop: `1px dashed ${t.border}`, paddingTop: '16px', color: '#526275', fontSize: '10px' }}>{settings.slogan}<div>私密家校反馈{!settings.hideWatermark && ' · 青藤学情 AI'}</div></footer>
            </div>
          </article>
          <div className="english-export-actions"><button type="button" className="study-button study-primary" disabled={exporting || stale} onClick={() => void download()}>{exporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}{exporting ? '正在生成长图…' : '保存精批长图 (PNG)'}</button><button type="button" className="study-button" disabled={stale} onClick={() => void copy()}><Copy size={16} />复制微信点评</button></div>
        </>}
        {quotaError && <button type="button" className="study-button" onClick={onOpenPricing}>查看套餐 / 输入激活码</button>}
        {feedback && <p role={feedback.error ? 'alert' : 'status'} className={`study-hint ${feedback.error ? 'study-error' : ''}`}>{feedback.text}</p>}
      </section>
    </div> : <div id="english-panel-dictation" role="tabpanel" aria-labelledby="english-tab-dictation" className="english-layout english-dictation-layout no-print">
      <section className="english-editor" aria-label="默写单设置"><h2>01 / 准备本次默写</h2>
        <label>词汇来源<select value={packId} onChange={(event) => setPackId(event.target.value)}>{VOCABULARY_PACKS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}<option value="custom">自定义词表</option></select></label>
        {packId === 'custom' && <><label>自定义单词<textarea rows={12} value={customWords} onChange={(event) => setCustomWords(event.target.value)} placeholder={'environment - 环境\nprotect 保护\nlook after - 照顾'} /></label><p className="study-hint">每行一词，支持「word - 释义」或「word 释义」。无效行会跳过；重复词保留首条释义。</p></>}
        <label>默写模式<select value={dictationMode} onChange={(event) => setDictationMode(event.target.value as DictationMode)}>{DICTATION_MODES.map((mode) => <option key={mode}>{mode}</option>)}</select></label>
        <p className="study-hint">已识别 {words.length} 词 · 共 {pages.length} 页<br />每页最多 20 词，双栏留白书写，底部附本页教师答案。</p>
        <button type="button" className="study-button study-primary english-full" disabled={!words.length} onClick={() => window.print()}><Printer size={16} />打印 A4 默写单 (PDF)</button>
        <p className="study-hint">在打印对话框中选择「另存为 PDF」。建议纸张 A4、缩放 100%，关闭浏览器页眉页脚。</p>
      </section>
      <section className="english-sheet-preview" aria-label="A4 默写单预览"><div className="english-preview-toolbar"><h2>A4 默写单预览</h2><span>{words.length} 词 / {pages.length} 页</span></div>{pages.length ? sheets : <div className="english-empty"><h3>从第一组单词开始</h3><p>输入单词和释义，即可预览默写单。</p></div>}</section>
      {pages.length > 0 && createPortal(<div className="english-print-root">{sheets}</div>, document.body)}
    </div>}
  </div>;
}
