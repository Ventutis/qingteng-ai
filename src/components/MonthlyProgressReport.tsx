import { formatMathPlainText } from '../utils/mathText';
import { MathText } from './MathText';
import React, { forwardRef } from 'react';
import type { Student, StudioSettings } from '../types';
import { PERFORMANCE_DIMENSIONS, type MonthlySummary } from '../data/monthlySummary';

interface Props {
  /** Explicit monthly opt-in; omitted by legacy callers to retain their daily visibility contract. */
  showLessonBalance?: boolean;
  student: Student;
  settings: StudioSettings;
  summary: MonthlySummary;
  summaryText: string;
  palette: {
    cardBg: string; border: string; headerBg: string; headerAccent: string;
    accentText: string; softBg: string;
  };
}

// Keep this entire capture subtree free of utility classes and CSS colour variables.
// The editor lives outside it so long text is exported in full, without textarea clipping.
export const MonthlyProgressReport = forwardRef<HTMLDivElement, Props>(function MonthlyProgressReport(
  { student, settings, summary, summaryText, palette: t, showLessonBalance = settings.showLessonBalanceInReports === true }, ref,
) {
  const heading: React.CSSProperties = { margin: '0 0 12px', fontSize: '15px', fontWeight: 700, color: t.accentText };
  const section: React.CSSProperties = { padding: '20px 0', borderBottom: `1px solid ${t.border}` };
  const topTags = summary.knowledgeTagRanking.slice(0, 5);

  return (
    <div ref={ref} data-monthly-report style={{
      backgroundColor: t.cardBg, color: '#1E293B', border: `1px solid ${t.border}`,
      borderRadius: '20px', overflow: 'hidden', overflowWrap: 'anywhere',
      boxShadow: '0 10px 30px rgba(15,23,42,0.08)', fontSize: '13px', lineHeight: 1.7,
      fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
    }}>
      <header style={{ background: t.headerBg, color: '#FFFFFF', padding: '24px' }}>
        <div style={{ color: t.headerAccent, fontSize: '12px', marginBottom: '20px' }}>{settings.studioName} · {settings.teacherName}</div>
        <div style={{ color: t.headerAccent, fontSize: '11px', letterSpacing: '0.12em' }}>每一步积累，都值得被看见</div>
        <h1 style={{ fontSize: '26px', lineHeight: 1.3, margin: '8px 0 12px', fontWeight: 700 }}>月度成长报告</h1>
        <div style={{ color: t.headerAccent, fontSize: '12px' }}>{summary.periodLabel}</div>
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.24)', paddingTop: '12px', marginTop: '20px' }}>
          <strong style={{ fontSize: '18px' }}>{student.name}</strong>
          <span style={{ color: t.headerAccent, marginLeft: '12px', fontSize: '12px' }}>{student.grade} · {summary.subjectLabel}</span>
        </div>
      </header>
      <div style={{ padding: '0 24px 20px' }}>
        <section style={section}>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'space-between' }}>
            {[
              { label: '反馈次数', value: summary.sessionCount, unit: '次' },
              { label: '累计消课', value: summary.totalLessonsDeducted, unit: '节' },
              ...(showLessonBalance ? [{ label: '当前剩余', value: student.remainingLessons, unit: '节' }] : []),
            ].map(({ label, value, unit }) => (
              <div key={label} style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: '#64748B', fontSize: '11px' }}>{label}</div>
                <strong style={{ color: t.accentText, fontSize: '26px', fontVariantNumeric: 'tabular-nums' }}>{value}</strong>
                <span style={{ color: '#64748B', marginLeft: '4px', fontSize: '11px' }}>{unit}</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: '12px', fontSize: '11px', color: '#64748B' }}>
            {summary.sessionCount === 0 ? '当前为演示预览（尚无已保存课后记录）' : '阶段统计 · 汇总全部非草稿反馈'}
          </div>
        </section>

        {showLessonBalance && <section data-lesson-progress style={section}>
          <p style={{ margin: '0 0 10px', color: t.accentText }}>当前课时进度：剩余 {student.remainingLessons} / 共 {student.totalLessons} 节</p>
          <div aria-label="课时使用进度" style={{ height: '8px', backgroundColor: '#E2E8F0', borderRadius: '6px', overflow: 'hidden' }}>
            <div style={{ height: '8px', backgroundColor: t.accentText, width: `${student.totalLessons > 0 ? Math.max(0, Math.min(100, (student.totalLessons - student.remainingLessons) / student.totalLessons * 100)) : 0}%` }} />
          </div>
          <p style={{ margin: '8px 0 0', fontSize: '11px', color: '#64748B' }}>记录已完成的陪伴，按自己的节奏安排下一阶段学习。</p>
        </section>}

        {summary.masteryStats.masteredCount > 0 && <section data-mastery-progress style={section}>
          <h2 style={heading}>错题消灭进度条</h2>
          <p style={{ margin: '0 0 12px', color: '#334155', fontSize: '13px' }}>
            本月错题攻克进度：已彻底消灭 {summary.masteryStats.masteredCount} / {summary.masteryStats.totalMistakes} 道高频错题（掌握率 {summary.masteryStats.masteryRate}%）
          </p>
          <div role="progressbar" aria-label="错题掌握率" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={summary.masteryStats.masteryRate}
            style={{ height: '12px', borderRadius: '6px', backgroundColor: '#E2E8F0', overflow: 'hidden' }}>
            <div style={{ width: `${summary.masteryStats.masteryRate}%`, height: '12px', borderRadius: '6px', backgroundColor: t.accentText }} />
          </div>
        </section>}

        <section style={section}>
          <h2 style={heading}>01 / 课堂表现四维评估</h2>
          <svg viewBox="0 0 320 160" role="img" aria-label="课堂表现四维平均分，满分 5 分" style={{ display: 'block', width: '100%', height: 'auto' }}>
            {PERFORMANCE_DIMENSIONS.map(({ key, label }, index) => {
              const value = summary.averagePerformance[key];
              const y = index * 40;
              return (
                <g key={key}>
                  <text x="0" y={y + 17} fill="#475569" fontSize="12">{label}</text>
                  <rect x="74" y={y + 6} width="194" height="12" rx="6" fill="#E2E8F0" />
                  <rect x="74" y={y + 6} width={194 * Math.max(0, Math.min(5, value)) / 5} height="12" rx="6" fill={t.accentText} />
                  <text x="320" y={y + 17} textAnchor="end" fill={t.accentText} fontSize="12" fontWeight="700">
                    {summary.sessionCount ? `${value.toFixed(1)}/5` : '暂无'}
                  </text>
                </g>
              );
            })}
          </svg>
        </section>

        <section style={section}>
          <h2 style={heading}>02 / 优先巩固的知识点</h2>
          {topTags.length ? topTags.map(({ tag, count }, index) => (
            <div key={tag} style={{ marginBottom: index === topTags.length - 1 ? 0 : '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginBottom: '6px' }}>
                <span style={{ color: '#334155' }}>{String(index + 1).padStart(2, '0')} · {tag}</span>
                <span style={{ color: '#64748B', fontSize: '11px', flexShrink: 0 }}>{count} 次反馈</span>
              </div>
              <div style={{ height: '5px', borderRadius: '4px', backgroundColor: '#E2E8F0', overflow: 'hidden' }}>
                <div style={{ width: `${count / summary.sessionCount * 100}%`, height: '5px', backgroundColor: t.accentText }} />
              </div>
            </div>
          )) : <p style={{ color: '#64748B', margin: 0 }}>暂未记录知识点，后续将随课堂反馈补充。</p>}
          {topTags.length > 0 && <p style={{ color: '#64748B', fontSize: '11px', margin: '12px 0 0' }}>按涉及反馈次数排序，展示前五项；频次不代表错误率。</p>}
        </section>

        <section style={section}>
          <h2 style={heading}>03 / 最近的错题回顾</h2>
          {summary.recentMistakes.length ? summary.recentMistakes.map((mistake, index) => (
            <div key={mistake.id} style={{ marginTop: index ? '16px' : 0, borderLeft: `2px solid ${t.border}`, paddingLeft: '12px' }}>
              <div style={{ fontSize: '11px', color: '#64748B', marginBottom: '4px' }}>{mistake.date} · {mistake.subject}</div>
              <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}><MathText>{mistake.originalQuestion || (mistake.mistakeImage ? '图片题，原题见考前错题合集。' : '原题待补充。')}</MathText></p>
              {mistake.errorCause && <p style={{ margin: '6px 0 0', color: '#92400E', whiteSpace: 'pre-wrap' }}>巩固方向：<MathText>{mistake.errorCause}</MathText></p>}
            </div>
          )) : <p style={{ color: '#64748B', margin: 0 }}>暂无错题记录，期待下一次学习反馈。</p>}
        </section>

        <section style={section}>
          <h2 style={heading}>04 / 老师的阶段寄语</h2>
          <div data-monthly-summary style={{ backgroundColor: t.softBg, borderRadius: '12px', padding: '16px', whiteSpace: 'pre-wrap', lineHeight: 1.9 }}><MathText>{summaryText}</MathText></div>
        </section>

        <section style={{ padding: '20px 0' }}>
          <h2 style={heading}>下一阶段，继续稳步向前</h2>
          <p style={{ margin: 0, color: '#475569' }}>{showLessonBalance
            ? summary.renewalRecommendation
            : '建议结合本阶段课堂表现与错题回顾，与老师共同商量下一阶段的学习目标，按孩子的节奏稳步巩固。'}</p>
          {showLessonBalance && student.remainingLessons <= 3 && (
            <div style={{ marginTop: '16px', padding: '12px', border: '1px solid #FDE68A', borderRadius: '10px', backgroundColor: '#FFFBEB', color: '#92400E', fontSize: '12px' }}>
              <strong>续课温馨提醒</strong><br />
              当前剩余 {student.remainingLessons} 节课。如您希望继续下一阶段的学习，可提前与老师沟通续课与排课安排，按孩子的节奏从容规划。
            </div>
          )}
        </section>
        <footer style={{ paddingTop: '16px', borderTop: `1px dashed ${t.border}`, color: '#64748B', fontSize: '11px' }}>
          <div>{settings.slogan}</div>
          <div style={{ marginTop: '4px' }}>{settings.studioName} · 私密家校反馈{!settings.hideWatermark && ' · 青藤学情 AI'}</div>
        </footer>
      </div>
    </div>
  );
});

/** The monthly clipboard uses the same saved-report aggregation as the card. */
export function formatMonthlyWechatText(student: Student, settings: StudioSettings, summary: MonthlySummary, summaryText: string, showLessonBalance = settings.showLessonBalanceInReports === true): string {
  return formatMathPlainText([
    `【${settings.studioName} · 月度成长报告】`,
    `学生：${student.name}（${student.grade} · ${summary.subjectLabel}）`, summary.periodLabel,
    summary.sessionCount === 0 ? '当前为演示预览（尚无已保存课后记录）' : `反馈次数：${summary.sessionCount} 次`,
    `累计消课：${summary.totalLessonsDeducted} 节`,
    ...(showLessonBalance ? [`当前剩余：${student.remainingLessons} 节`] : []),
    '', '老师的阶段寄语：', summaryText,
    ...summary.recentMistakes.flatMap((item) => ['', `${item.date} · ${item.subject}`, item.originalQuestion || '图片错题', item.errorCause]),
    '', showLessonBalance ? summary.renewalRecommendation : '建议与老师共同商量下一阶段学习目标。',
  ].join('\n'));
}
