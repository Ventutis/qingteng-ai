import React, { forwardRef } from 'react';
import type { FeedbackReport, ReportTheme, Student, StudioSettings } from '../types';
import { getReportMistakes } from '../data/classBatch';
import { THEME_STYLES } from './reportThemes';
import { MathText } from './MathText';

export const ParentReportCard = forwardRef<HTMLDivElement, {
  student: Student; report: FeedbackReport; settings: StudioSettings; theme: ReportTheme; className?: string;
}>(function ParentReportCard({ student: currentStudent, report, settings: currentSettings, theme, className }, ref) {
  const student = report.studentSnapshot ?? currentStudent;
  const settings = { ...currentSettings, ...report.studioSnapshot };
  const showLessonBalance = currentSettings.showLessonBalanceInReports === true;
  const isLowLesson = student.remainingLessons <= 3;
  const t = THEME_STYLES[theme];
  const mistakes = getReportMistakes(report);
  const perfItems = [
    { label: '课堂专注度', value: report.performance.focus },
    { label: '解题规范性', value: report.performance.standard },
    { label: '互动积极性', value: report.performance.interaction },
    { label: '作业完成度', value: report.performance.homework },
  ];
  return (
            <div
              ref={ref}
              style={{
                backgroundColor: t.cardBg,
                border: `1px solid ${t.border}`,
                borderRadius: '20px',
                overflow: 'hidden',
                boxShadow: '0 10px 30px rgba(15, 23, 42, 0.08)',
                color: '#1E293B',
                overflowWrap: 'anywhere',
                fontFamily:
                  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
              }}
            >
              {/* Top Scholarly Banner */}
              <div
                style={{
                  background: t.headerBg,
                  padding: '22px 22px 20px',
                  color: '#FFFFFF',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                    marginBottom: '12px',
                  }}
                >
                  <span
                    style={{
                      fontSize: '11px',
                      letterSpacing: '0.08em',
                      color: t.headerAccent,
                      fontWeight: 600,
                    }}
                  >
                    {settings.studioName}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      backgroundColor: 'rgba(255,255,255,0.16)',
                      padding: '3px 10px',
                      borderRadius: '999px',
                    }}
                  >
                    {report.date}
                  </span>
                </div>
                <div style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '0.02em' }}>
                  课后专属学情反馈单
                </div>
                <div
                  style={{
                    fontSize: '12px',
                    color: t.headerAccent,
                    marginTop: '6px',
                    opacity: 0.92,
                  }}
                >
                  {settings.slogan}
                </div>
              </div>

              {/* Body */}
              <div style={{ padding: '18px 20px 20px' }}>
                {/* Student Info & Lesson Strip */}
                <div
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: '14px',
                    padding: '14px',
                    border: `1px solid ${t.border}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                    marginBottom: '14px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '16px', fontWeight: 700, color: '#0F172A' }}>
                      {student.name}
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 600,
                          marginLeft: '8px',
                          padding: '2px 8px',
                          borderRadius: '6px',
                          backgroundColor: t.badgeBg,
                          color: t.badgeText,
                        }}
                      >
                        {student.grade} · {report.subject}{className ? ` · ${className}` : ''}
                      </span>
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
                      授课教师：{settings.teacherName}{showLessonBalance && ` · 本次消课 ${report.lessonDeducted} 节`}
                    </div>
                  </div>
                  {showLessonBalance && <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '10px', color: '#64748B' }}>剩余课时</div>
                    <div
                      style={{
                        fontSize: '18px',
                        fontWeight: 800,
                        color: isLowLesson ? '#D97706' : t.accentText,
                      }}
                    >
                      {student.remainingLessons}
                      <span style={{ fontSize: '11px', fontWeight: 500, marginLeft: '2px' }}>
                        节
                      </span>
                    </div>
                  </div>}
                </div>

                {/* Polite Renewal Notice if remainingLessons <= 3 */}
                {showLessonBalance && isLowLesson && (
                  <div
                    style={{
                      backgroundColor: '#FFFBEB',
                      border: '1px solid #FDE68A',
                      borderRadius: '10px',
                      padding: '9px 12px',
                      marginBottom: '14px',
                      fontSize: '11px',
                      color: '#92400E',
                      lineHeight: 1.5,
                    }}
                  >
                    <strong>温馨提示：</strong>
                    {student.name}当前剩余课时为 <strong>{student.remainingLessons} 节</strong>
                    ，为保证下阶段提分节奏不中断，家长可提前沟通续课安排。
                  </div>
                )}

                {/* 4-Dimension Performance Grid */}
                <div style={{ marginBottom: '14px' }}>
                  <div
                    style={{
                      fontSize: '12px',
                      fontWeight: 700,
                      color: t.accentText,
                      marginBottom: '8px',
                    }}
                  >
                    ▎课堂表现四维评估
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '8px',
                    }}
                  >
                    {perfItems.map((item) => (
                      <div
                        key={item.label}
                        style={{
                          backgroundColor: '#FFFFFF',
                          border: `1px solid ${t.border}`,
                          borderRadius: '10px',
                          padding: '9px 11px',
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '4px',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <span style={{ fontSize: '11px', color: '#475569' }}>{item.label}</span>
                        <span style={{ fontSize: '12px', color: '#F59E0B', letterSpacing: '1px' }}>
                          {'★'.repeat(item.value)}
                          <span style={{ color: '#E2E8F0' }}>{'★'.repeat(5 - item.value)}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Teacher's Warm Comment */}
                <div style={{ marginBottom: '14px' }}>
                  <div
                    style={{
                      fontSize: '12px',
                      fontWeight: 700,
                      color: t.accentText,
                      marginBottom: '8px',
                    }}
                  >
                    ▎老师专属点评
                  </div>
                  <div
                    style={{
                      backgroundColor: t.softBg,
                      borderRadius: '12px',
                      padding: '12px 14px',
                      fontSize: '12.5px',
                      lineHeight: 1.7,
                      color: '#1E293B',
                    }}
                  >
                    <MathText>{report.teacherComment}</MathText>
                  </div>
                </div>

                {/* Core Mistake Diagnosis */}
                {mistakes.map((mistake, index) => <div key={mistake.id} style={{ marginBottom: '14px' }}>
                  <div
                    style={{
                      fontSize: '12px',
                      fontWeight: 700,
                      color: t.accentText,
                      marginBottom: '8px',
                    }}
                  >
                    ▎{mistakes.length > 1 ? `错题 ${index + 1} · 精准诊断` : '核心错题精准诊断'}
                  </div>
                  <div
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: `1px solid ${t.border}`,
                      borderRadius: '12px',
                      padding: '12px 14px',
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                      {mistake.knowledgeTags.map((tag) => (
                        <span
                          key={tag}
                          style={{
                            fontSize: '10.5px',
                            padding: '2px 8px',
                            borderRadius: '999px',
                            backgroundColor: t.badgeBg,
                            color: t.badgeText,
                            fontWeight: 600,
                          }}
                        >
                          # {tag}
                        </span>
                      ))}
                    </div>
                    {mistake.mistakeImage && <img src={mistake.mistakeImage} alt={`错题 ${index + 1} 原图`}
                      style={{ display: 'block', maxWidth: '100%', maxHeight: mistakes.length >= 2 ? '160px' : '220px',
                        objectFit: 'contain', borderRadius: '8px', border: '1px solid ' + t.border,
                        backgroundColor: '#FFFFFF', padding: '4px', marginBottom: '8px' }} />}
                    {(mistake.originalQuestion.trim() || !mistake.mistakeImage) && <div
                      style={{
                        fontSize: '12px',
                        color: '#334155',
                        lineHeight: 1.65,
                        marginBottom: '8px',
                      }}
                    >
                      <strong style={{ color: '#0F172A' }}>原题摘要：</strong>
                      <MathText>{mistake.originalQuestion.trim() ? mistake.originalQuestion : '暂未录入原题'}</MathText>
                    </div>}
                    <div
                      style={{
                        fontSize: '12px',
                        color: '#9F1239',
                        backgroundColor: '#FFF1F2',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        lineHeight: 1.6,
                      }}
                    >
                      <strong>错因定位：</strong>
                      <MathText>{mistake.errorCause}</MathText>
                    </div>
                  </div>
                </div>)}
                {mistakes.length >= 2 && <div style={{ fontSize: '11px', lineHeight: 1.6, color: '#475569', backgroundColor: t.softBg, padding: '10px 12px', borderRadius: '10px', marginBottom: '14px' }}>
                  完整分步解析与同类变式巩固题已排版至配套 A4 错题打印单
                </div>}

                {/* Next Step Plan */}
                <div
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: `1px solid ${t.border}`,
                    borderRadius: '12px',
                    padding: '11px 14px',
                    marginBottom: '14px',
                  }}
                >
                  <div
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: t.accentText,
                      marginBottom: '4px',
                    }}
                  >
                    下阶段提分小目标（附同类变式巩固题）
                  </div>
                  <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.6 }}>
                    <MathText>{report.nextStepPlan}</MathText>
                  </div>
                </div>

                {/* Footer Watermark (Monetization Lever) */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingTop: '10px',
                    borderTop: `1px dashed ${t.border}`,
                    fontSize: '10px',
                    color: '#94A3B8',
                  }}
                >
                  <span>{settings.studioName} · 私密家校反馈</span>
                  {!settings.hideWatermark && <span>由「青藤学情 AI」生成</span>}
                </div>
              </div>
            </div>
  );
});
