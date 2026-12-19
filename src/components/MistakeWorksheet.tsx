import type { FeedbackReport, Student, StudioSettings } from '../types';
import { getReportMistakes } from '../data/classBatch';
import { MathText } from './MathText';

export function MistakeWorksheet({ student: currentStudent, report, settings: currentSettings, className }: {
  student: Student; report: FeedbackReport; settings: StudioSettings; className?: string;
}) {
  const student = report.studentSnapshot ?? currentStudent;
  const settings = { ...currentSettings, ...report.studioSnapshot };
  const mistakes = getReportMistakes(report);
  return <article className="print-only-sheet mistake-worksheet" style={{ background: '#FFFFFF', color: '#0F172A', padding: '24px', maxWidth: '720px', width: '100%', fontSize: '12px', lineHeight: 1.7, overflowWrap: 'anywhere' }}>
    <header style={{ textAlign: 'center', borderBottom: '2px solid #0F172A', paddingBottom: '12px', marginBottom: '16px' }}>
      <div>{settings.studioName} · 个性化提分资料</div>
      <h1 style={{ fontSize: '20px', fontWeight: 700 }}>{student.grade}{report.subject}错题举一反三巩固单</h1>
      <div>姓名：{student.name}　{className && `班级：${className}　`}日期：{report.date}　教师：{settings.teacherName}</div>
      <div>复测结果：☐ 过关　☐ 需再练</div>
    </header>
    {mistakes.map((mistake, index) => <section className="worksheet-mistake" key={mistake.id}>
      {index > 0 && <div className="worksheet-page-meta" style={{ borderBottom: '1px solid #CBD5E1', paddingBottom: '8px', paddingTop: '8px', color: '#475569' }}>
        姓名：{student.name}　{className && `班级：${className}　`}日期：{report.date}　教师：{settings.teacherName}
      </div>}
      <h2 style={{ fontWeight: 700, fontSize: '15px', margin: '18px 0 8px' }}>错题 {index + 1} · {mistake.knowledgeTags.join(' / ')}</h2>
      {mistake.mistakeImage && <img src={mistake.mistakeImage} alt={`错题 ${index + 1} 原图`} style={{ display: 'block', maxWidth: '100%', maxHeight: '240px', objectFit: 'contain', margin: '8px 0' }} />}
      {(mistake.originalQuestion.trim() || !mistake.mistakeImage) && <p><strong>原题：</strong><MathText>{mistake.originalQuestion.trim() ? mistake.originalQuestion : '暂未录入原题'}</MathText></p>}
      <div className="worksheet-answer" style={{ border: '1px dashed #94A3B8', minHeight: '100px', padding: '8px', margin: '10px 0', color: '#64748B' }}>【原题重做区】请写出完整规范步骤：</div>
      {mistake.variants.map((variant, i) => <div key={variant.id} className="worksheet-variant">
        <h3 style={{ fontWeight: 700, marginTop: '12px' }}>变式 {i + 1} · {variant.title}</h3>
        <p><MathText>{variant.content}</MathText></p>
        <p style={{ color: '#475569' }}>思路提示：<MathText>{variant.hint}</MathText></p>
        <div className="worksheet-answer" style={{ border: '1px dashed #94A3B8', minHeight: '90px', padding: '8px', margin: '10px 0', color: '#64748B' }}>【变式作答区】</div>
      </div>)}
      <div className="worksheet-solutions" style={{ borderTop: '1px dashed #64748B', paddingTop: '10px', marginTop: '16px' }}>
        <h3 style={{ fontWeight: 700 }}>✂ 剪裁线 · 错题 {index + 1} 参考解析与答案（老师 / 家长留存）</h3>
        <p><strong>错因定位：</strong><MathText>{mistake.errorCause}</MathText></p>
        <ol style={{ listStyle: 'decimal', paddingLeft: '20px' }}>{mistake.solutionSteps.map((step, i) => <li key={i}><MathText>{step}</MathText></li>)}</ol>
        {mistake.variants.map((variant, i) => <p key={variant.id}><strong>变式 {i + 1} 答案：</strong><MathText>{variant.answer}</MathText></p>)}
      </div>
    </section>)}
  </article>;
}
