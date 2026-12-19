import { getReportMistakes } from '../data/classBatch';
import { MathText } from './MathText';
import type { FeedbackReport, Student, StudioSettings } from '../types';
import { sortReportsByDate } from '../data/monthlySummary';

interface Props {
  student: Student;
  reports: readonly FeedbackReport[];
  settings: StudioSettings;
}

export function MistakeCompendium({ student, reports, settings }: Props) {
  // Include every saved question, including drafts; never truncate to monthly highlights.
  const entries = sortReportsByDate(reports).flatMap((report) => getReportMistakes(report).map((mistake) => ({ ...report, ...mistake, id: `${report.id}-${mistake.id}` }))).filter((report) =>
    report.originalQuestion.trim() || report.mistakeImage || report.variants.length);
  const originalCount = entries.filter((report) => report.originalQuestion.trim() || report.mistakeImage).length;
  const variantCount = entries.reduce((sum, report) => sum + report.variants.length, 0);
  return (
    <article className="compendium-sheet" aria-label="考前错题合集卷">
      <header className="compendium-header">
        <div>{settings.studioName} · {settings.teacherName}</div>
        <h1>{student.name} · 考前错题合集卷</h1>
        <p>{student.grade} · {entries.length ? `${entries[0].date} 至 ${entries[entries.length - 1].date}` : '暂无错题记录'}</p>
        <p>原题 {originalCount} 道 / 变式 {variantCount} 道 · 作答日期：____________</p>
      </header>
      <p>先独立重做，再完成变式练习。参考解析另页附后，可由家长或老师留存核对。</p>
      {!entries.length && <p>暂无可汇编题目，添加错题反馈后即可打印。</p>}
      {entries.map((report, index) => (
        <section key={report.id} className="compendium-session">
          <h2>第 {index + 1} 组 · {report.date} · {report.subject}{report.isDraft ? '（草稿 · 待确认）' : ''}</h2>
          {report.knowledgeTags.length > 0 && <p className="compendium-meta">知识点：{report.knowledgeTags.join(' / ')}</p>}
          {(report.originalQuestion.trim() || report.mistakeImage) && <div className="compendium-question">
            <h3>{index + 1}.0 原题重做</h3>
            {report.originalQuestion && <p><MathText>{report.originalQuestion}</MathText></p>}
            {report.mistakeImage && <img src={report.mistakeImage} alt={`第 ${index + 1} 组原题图片`} />}
            <div className="compendium-answer-space">作答区 · 请写出完整步骤</div>
          </div>}
          {report.variants.map((variant, variantIndex) => (
            <div key={`${variant.id}-${variantIndex}`} className="compendium-question">
              <h3>{index + 1}.{variantIndex + 1} {variant.title || '同类变式'}</h3>
              <p><MathText>{variant.content}</MathText></p>
              <div className="compendium-answer-space">作答区</div>
            </div>
          ))}
        </section>
      ))}
      {entries.length > 0 && <section className="compendium-solutions">
        <h2>参考解析与答案 · 家长 / 教师留存</h2>
        {entries.map((report, index) => (
          <div key={report.id} className="compendium-solution">
            <h3>第 {index + 1} 组 · {report.date} · {report.subject}{report.isDraft ? '（草稿 · 待确认）' : ''}</h3>
            {report.errorCause && <p>错因：<MathText>{report.errorCause}</MathText></p>}
            {(report.originalQuestion.trim() || report.mistakeImage) && <div>
              <strong>{index + 1}.0 原题解析</strong>
              {report.solutionSteps.length ? <ol>{report.solutionSteps.map((step, stepIndex) => <li key={stepIndex}><MathText>{step}</MathText></li>)}</ol> : <p>解析待老师补充。</p>}
            </div>}
            {report.variants.map((variant, variantIndex) => (
              <div key={`${variant.id}-${variantIndex}`}>
                <p><strong>{index + 1}.{variantIndex + 1} 答案：</strong><MathText>{variant.answer || '待老师补充。'}</MathText></p>
                {variant.hint && <p>思路提示：<MathText>{variant.hint}</MathText></p>}
              </div>
            ))}
          </div>
        ))}
      </section>}
    </article>
  );
}
