import { getStudentLimit, getStudentLimitLabel, PLAN_LABELS } from '../data/plans';
import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Crown,
  Minus,
  Plus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ClassGroup, Student, StudioSettings, SubjectType } from '../types';

import { Modal } from './Modal';
import { filterLowLessonStudents, getClassGroups, UNASSIGNED_CLASS_ID } from '../data/classBatch';

interface StudentSidebarProps {
  students: Student[];
  classGroups?: ClassGroup[];
  onSaveClass?: (group: ClassGroup) => void;
  onBatchDeduct?: (ids: string[]) => void;
  selectedStudentId: string;
  settings: StudioSettings;
  onSelectStudent: (id: string) => void;
  onAddStudent: (student: Omit<Student, 'id' | 'lastFeedbackDate'>, classId?: string) => void;
  onAdjustLesson: (id: string, delta: number) => void;
  onOpenPricing: (reason?: string) => void;
  onOpenWechatTemplates?: (studentId: string) => void;
}

const SUBJECTS: SubjectType[] = ['数学', '英语', '物理', '化学', '语文'];

export const StudentSidebar: React.FC<StudentSidebarProps> = ({
  students, classGroups = [], onSaveClass, onBatchDeduct,
  selectedStudentId,
  settings,
  onSelectStudent,
  onAddStudent,
  onAdjustLesson,
  onOpenPricing,
  onOpenWechatTemplates,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [name, setName] = useState('');
  const [grade, setGrade] = useState('初三');
  const [subject, setSubject] = useState<SubjectType>('数学');
  const [lessons, setLessons] = useState(12);
  const [note, setNote] = useState('');
  const [newClassId, setNewClassId] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [editingClass, setEditingClass] = useState<ClassGroup | null>(null);
  const [attendance, setAttendance] = useState<{ group: ClassGroup; checked: string[] } | null>(null);
  const groups = getClassGroups(students, classGroups);


  const maxFreeStudents = getStudentLimit(settings.planName);
  const isAtLimit = students.length >= maxFreeStudents;
  const requestStudentUpgrade = () => {
    setShowAddModal(false);
    onOpenPricing(`当前${PLAN_LABELS[settings.planName]}已达到 ${maxFreeStudents} 名学生上限，升级后可继续添加学生。`);
  };
  const lowLessonCount = filterLowLessonStudents(students).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (isAtLimit) { requestStudentUpgrade(); return; }
    onAddStudent({
      name: name.trim(),
      grade,
      subject,
      remainingLessons: lessons,
      totalLessons: Math.max(lessons, 12),
      parentWechatNote: note.trim() || undefined,
    }, newClassId || undefined);
    setName('');
    setNote('');
    setShowAddModal(false);
  };

  return (
    <aside className="no-print min-h-0 flex flex-col bg-white border-r border-stone-200/80 h-full">
      {/* Header */}
      <div className="shrink-0 p-4 border-b border-stone-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-emerald-700" />
          <h2 className="font-semibold text-sm text-slate-800">学生与课时</h2>
          <span className="text-xs px-1.5 py-0.5 rounded-full bg-stone-100 text-stone-600 font-medium">
            {students.length}
            /{getStudentLimitLabel(settings.planName)}
          </span>
        </div>
        <button
          onClick={() => (isAtLimit ? requestStudentUpgrade() : setShowAddModal(true))}
          className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" />
          新增
        </button>
      </div>

      <div className="p-3 space-y-2 border-b border-stone-100">
        <div className="flex flex-wrap gap-1" role="group" aria-label="学生筛选">
          <button type="button" className="batch-pill" aria-pressed={!lowOnly} onClick={() => setLowOnly(false)}>全部</button>
          <button type="button" className="batch-pill" aria-pressed={lowOnly} onClick={() => setLowOnly(true)}>低课时预警（≤2 课时）<span className="ml-1" aria-live="polite">· {lowLessonCount}</span></button>
        </div>
        {onSaveClass && <button type="button" className="batch-button w-full" onClick={() => setEditingClass({ id: `class-${crypto.randomUUID()}`,
          name: '', grade: '初三', subject: '数学', teacherName: settings.teacherName, studentIds: [] })}>新建班级</button>}
      </div>
      {/* Student List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {groups.map((group) => {
          const members = students.filter((student) => group.studentIds.includes(student.id));
          const visible = lowOnly ? filterLowLessonStudents(members) : members;
          return <section key={group.id} className="space-y-2">
            <div className="flex flex-wrap items-center gap-1 py-2">
              <button type="button" className="text-sm font-semibold flex-1 text-left min-h-9" aria-expanded={!collapsed[group.id]}
                onClick={() => setCollapsed((previous) => ({ ...previous, [group.id]: !previous[group.id] }))}>
                {collapsed[group.id] ? '▸' : '▾'} {group.name} <span className="text-xs text-slate-500">{visible.length}/{members.length}</span>
              </button>
              {group.id !== UNASSIGNED_CLASS_ID && onSaveClass && <button type="button" className="batch-link" aria-label={`编辑班级 ${group.name}`}
                onClick={() => setEditingClass({ ...group, studentIds: [...group.studentIds] })}>编辑班级</button>}
              {onBatchDeduct && <button type="button" className="batch-link" disabled={!members.length} title="全班批量扣 1 课时"
                onClick={() => setAttendance({ group, checked: members.map((student) => student.id) })}>批量消课</button>}
            </div>
            {!collapsed[group.id] && (visible.length ? visible.map((stu) => {
          const isSelected = stu.id === selectedStudentId;
          const isLowLesson = stu.remainingLessons <= 2;

          return (
            <div
              key={stu.id}
              onClick={() => onSelectStudent(stu.id)}
              className={`group rounded-xl p-3 border transition cursor-pointer ${
                isSelected
                  ? 'bg-emerald-50/70 border-emerald-500/60 shadow-xs'
                  : 'bg-white border-stone-200/80 hover:border-emerald-300 hover:bg-stone-50/60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-sm text-slate-900">{stu.name}</span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">
                      {stu.grade}
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-100/70 text-emerald-800 font-medium">
                      {stu.subject}
                    </span>
                  </div>
                  {stu.isDemo && <p className="mt-1 text-[11px] font-medium text-emerald-700">示例学生</p>}
                  {stu.parentWechatNote && (
                    <p className="text-[11px] text-slate-500 mt-1 truncate max-w-[180px]">
                      {stu.parentWechatNote}
                    </p>
                  )}
                </div>

                {/* Quick lesson adjust */}
                <div
                  className="flex items-center gap-1 bg-white border border-stone-200 rounded-lg px-1 py-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    title="扣减1课时"
                    onClick={() => onAdjustLesson(stu.id, -1)}
                    className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span
                    className={`text-xs font-bold min-w-[24px] text-center ${
                      isLowLesson ? 'text-amber-600' : 'text-emerald-700'
                    }`}
                  >
                    {stu.remainingLessons}
                  </span>
                  <button
                    title="续费+1课时"
                    onClick={() => onAdjustLesson(stu.id, 1)}
                    className="p-0.5 text-slate-400 hover:text-emerald-600 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Renewal warning badge */}
              {isLowLesson ? (
                <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-2 py-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  {onOpenWechatTemplates ? <button type="button" className="text-left hover:underline"
                    onClick={(event) => { event.stopPropagation(); onOpenWechatTemplates(stu.id); }}>
                    仅剩 {stu.remainingLessons} 课时 · 私聊续费话术
                  </button> : <span>仅剩 {stu.remainingLessons} 课时 · 建议附带续费提醒</span>}
                </div>
              ) : (
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="w-3 h-3" />
                    剩余 {stu.remainingLessons}/{stu.totalLessons} 课时
                  </span>
                  <span>上次 {stu.lastFeedbackDate.slice(5)}</span>
                </div>
              )}
            </div>
          );
        }) : <p className="text-xs text-slate-400 px-2 pb-2">{lowOnly ? '暂无低课时学生' : '暂无学生'}</p>)}
          </section>;
        })}
      </div>

      {/* Monetization / Plan Upgrade Footer Card */}
      <div className="p-3 border-t border-stone-100 bg-stone-50/70">
        <div className="rounded-xl bg-gradient-to-br from-[#0F5132] to-[#196F47] p-3 text-white shadow-sm">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-100">
              <Crown className="w-3.5 h-3.5 text-amber-300" />
              {PLAN_LABELS[settings.planName]}
            </span>
            <span className="text-[11px] bg-white/15 px-2 py-0.5 rounded-full">
              {settings.planName === '免费体验版' ? `免费体验（余 ${settings.aiCreditsLeft} 次）` : '日常教学 · 合理使用'}
            </span>
          </div>
          <p className="text-[11px] text-emerald-100/90 mt-1.5 leading-relaxed">
            免费版 3 名；体验卡与个人小班版 50 名；机构工作室版 100+ 名。付费版支持无水印长图。
          </p>
          <button
            onClick={() => onOpenPricing()}
            className="mt-2.5 w-full py-1.5 rounded-lg bg-amber-300 hover:bg-amber-200 text-emerald-950 font-semibold text-xs transition cursor-pointer"
          >
            查看套餐 / 19.9元首月体验
          </button>
        </div>
      </div>

      {editingClass && <Modal label="班级管理" onClose={() => setEditingClass(null)}>
        <form className="batch-form p-5" onSubmit={(event) => { event.preventDefault(); if (!editingClass.name.trim()) return;
          onSaveClass?.({ ...editingClass, name: editingClass.name.trim() }); setEditingClass(null); }}>
          <h3 className="text-lg font-bold">{classGroups.some((group) => group.id === editingClass.id) ? '编辑班级' : '新建班级'}</h3>
          <label>班级名称<input required value={editingClass.name} onChange={(event) => setEditingClass({ ...editingClass, name: event.target.value })} /></label>
          <label>年级<input required value={editingClass.grade} onChange={(event) => setEditingClass({ ...editingClass, grade: event.target.value })} /></label>
          <label>学科<select value={editingClass.subject} onChange={(event) => setEditingClass({ ...editingClass, subject: event.target.value as SubjectType })}>
            {SUBJECTS.map((subject) => <option key={subject}>{subject}</option>)}
          </select></label>
          <label>授课教师<input value={editingClass.teacherName} onChange={(event) => setEditingClass({ ...editingClass, teacherName: event.target.value })} /></label>
          <fieldset><legend>选择班级学生（可多选）</legend><div className="batch-checklist">
            {students.map((student) => <label key={student.id}><input type="checkbox" checked={editingClass.studentIds.includes(student.id)}
              onChange={(event) => setEditingClass({ ...editingClass, studentIds: event.target.checked
                ? [...editingClass.studentIds, student.id] : editingClass.studentIds.filter((id) => id !== student.id) })} />{student.name} · {student.grade}</label>)}
          </div></fieldset>
          <div className="flex justify-end gap-2"><button type="button" className="batch-button" onClick={() => setEditingClass(null)}>取消</button>
            <button className="batch-button batch-primary" type="submit">保存班级</button></div>
        </form>
      </Modal>}
      {attendance && <Modal label="全班批量扣 1 课时" onClose={() => setAttendance(null)}>
        <div className="batch-form p-5"><h3 className="text-lg font-bold">{attendance.group.name} · 全班批量扣 1 课时</h3>
          <p className="text-sm text-slate-500">请取消勾选缺席或请假学生；剩余课时为 0 的学生不会扣减。</p>
          <div className="batch-checklist">{students.filter((student) => attendance.group.studentIds.includes(student.id)).map((student) =>
            <label key={student.id}><input type="checkbox" checked={attendance.checked.includes(student.id)} onChange={(event) => setAttendance({ ...attendance,
              checked: event.target.checked ? [...attendance.checked, student.id] : attendance.checked.filter((id) => id !== student.id) })} />
              {student.name} · 剩余 {student.remainingLessons} 课时</label>)}</div>
          <div className="flex justify-end gap-2"><button type="button" className="batch-button" onClick={() => setAttendance(null)}>取消</button>
            <button type="button" className="batch-button batch-primary" disabled={!attendance.checked.length} onClick={() => {
              onBatchDeduct?.(attendance.checked); setAttendance(null);
            }}>确认扣减 {attendance.checked.length} 位实到学生</button></div>
        </div>
      </Modal>}
      {/* Add Student Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm border border-stone-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
              <h3 className="font-semibold text-slate-900">新增学生档案</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
              <label className="block text-xs font-medium text-slate-600">所属班级（选填）
                <select className="mt-1 w-full border border-stone-200 rounded-lg p-2" value={newClassId} onChange={(event) => setNewClassId(event.target.value)}>
                  <option value="">未分班学生</option>{classGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
                </select>
              </label>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">学生姓名</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：张浩宇"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">年级</label>
                  <select
                    value={grade}
                    onChange={(e) => setGrade(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 bg-white focus:outline-none focus:border-emerald-500"
                  >
                    {['四年级', '五年级', '六年级', '初一', '初二', '初三', '高一', '高二', '高三'].map(
                      (g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">主攻学科</label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value as SubjectType)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 bg-white focus:outline-none focus:border-emerald-500"
                  >
                    {SUBJECTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  当前剩余课时（节）
                </label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={lessons}
                  onChange={(e) => setLessons(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  家长备注（选填）
                </label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="例如：张妈妈（关注计算准确率）"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-stone-200 text-slate-600 hover:bg-stone-50 cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                >
                  保存档案
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </aside>
  );
};
