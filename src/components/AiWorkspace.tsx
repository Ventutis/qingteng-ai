import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Mic,
  Square,
  Sparkles,
  Star,
  Trash2,
  Wand2,
} from 'lucide-react';
import { getSubjectPreset } from '../data/presets';
import { MathText } from './MathText';
import { compressImage, rotateImage90, whitenDocument } from '../utils/imageEnhance';
import { getSpeechRecognition, startVoiceDictation } from '../utils/voiceDictation';
import { FeedbackReport, PerformanceScores, Student, SubjectType } from '../types';

interface AiWorkspaceProps {
  student: Student;
  aiModeLabel?: string;
  subjectNotice?: string;
  subject: SubjectType;
  mistakeText: string;
  mistakeImage?: string;
  deductLesson: boolean;
  isGenerating: boolean;
  report: FeedbackReport;
  onSubjectChange: (s: SubjectType) => void;
  onMistakeTextChange: (val: string) => void;
  onMistakeImageChange: (dataUrl?: string) => void;
  onDeductLessonChange: (val: boolean) => void;
  onLoadPreset: (presetKey: string) => void;
  onGenerate: () => void;
  onUpdateReport: (patch: Partial<FeedbackReport>) => void;
  onUpdatePerformance: (key: keyof PerformanceScores, score: number) => void;
}

const SUBJECTS: SubjectType[] = ['数学', '英语', '物理', '化学', '语文'];

const PERF_LABELS: { key: keyof PerformanceScores; label: string }[] = [
  { key: 'focus', label: '课堂专注度' },
  { key: 'standard', label: '解题规范性' },
  { key: 'interaction', label: '互动积极性' },
  { key: 'homework', label: '作业完成度' },
];

export const AiWorkspace: React.FC<AiWorkspaceProps> = ({
  student,
  aiModeLabel = '模型连接状态待确认',
  subjectNotice,
  subject,
  mistakeText,
  mistakeImage,
  deductLesson,
  isGenerating,
  report,
  onSubjectChange,
  onMistakeTextChange,
  onMistakeImageChange,
  onDeductLessonChange,
  onLoadPreset,
  onGenerate,
  onUpdateReport,
  onUpdatePerformance,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [imageError, setImageError] = useState('');
  const [isWhitened, setIsWhitened] = useState(false);
  const photoRef = useRef({ original: mistakeImage, base: mistakeImage, current: mistakeImage, whitened: false });
  const operationRef = useRef(0);
  const imageBusyRef = useRef(false);
  const voiceRef = useRef<ReturnType<typeof startVoiceDictation> | null>(null);
  const [voiceState, setVoiceState] = useState<'idle' | 'recording' | 'stopping'>('idle');
  const [voiceError, setVoiceError] = useState('');
  const supportsVoice = !!getSpeechRecognition();

  useEffect(() => {
    setVoiceState('idle');
    setVoiceError('');
    return () => {
      voiceRef.current?.cancel();
      voiceRef.current = null;
    };
  }, [student.id, report.id]);

  const startRecording = () => {
    const Recognition = getSpeechRecognition();
    if (!Recognition || voiceState !== 'idle' || isGenerating) return;
    setVoiceError('');
    setVoiceState('recording');
    try {
      voiceRef.current = startVoiceDictation(Recognition, {
        initialText: report.teacherVoiceNote ?? '',
        onText: (text) => onUpdateReport({ teacherVoiceNote: text }),
        onStopping: () => setVoiceState('stopping'),
        onEnd: () => setVoiceState('idle'),
        onError: setVoiceError,
      });
    } catch {
      setVoiceState('idle');
      setVoiceError('语音录入启动失败，可直接输入课堂观察或稍后重试。');
    }
  };

  useEffect(() => {
    // Switching reports invalidates in-flight decoding, including on unmount.
    operationRef.current++;
    imageBusyRef.current = false;
    photoRef.current = { original: mistakeImage, base: mistakeImage, current: mistakeImage, whitened: false };
    setIsWhitened(false);
    setIsProcessingImage(false);
    setImageError('');
    return () => { operationRef.current++; };
  }, [student.id, report.id]);

  useEffect(() => {
    // A cloud restore or preset may replace the image without changing report ID.
    if (photoRef.current.current === mistakeImage) return;
    operationRef.current++;
    imageBusyRef.current = false;
    photoRef.current = { original: mistakeImage, base: mistakeImage, current: mistakeImage, whitened: false };
    setIsWhitened(false);
    setIsProcessingImage(false);
    setImageError('');
  }, [mistakeImage]);

  const processImage = async (action: 'upload' | 'rotate' | 'whiten' | 'restore', file?: File) => {
    if (imageBusyRef.current || isGenerating) return;
    const previous = photoRef.current;
    if (action !== 'upload' && !previous.base) return;
    const operation = ++operationRef.current;
    imageBusyRef.current = true;
    setIsProcessingImage(true);
    setImageError('');
    try {
      let { original, base, whitened } = previous;
      if (action === 'upload' && file) {
        // The reversible baseline is the resized upload, before any enhancement.
        original = base = await compressImage(file);
        whitened = false;
      } else if (action === 'rotate') {
        base = await rotateImage90(base!);
      } else if (action === 'whiten') {
        whitened = !whitened;
      } else if (action === 'restore') {
        base = original;
        whitened = false;
      }
      const current = whitened ? await whitenDocument(base!) : base;
      if (operation !== operationRef.current) return;
      photoRef.current = { original, base, current, whitened };
      setIsWhitened(whitened);
      onMistakeImageChange(current);
    } catch {
      if (operation === operationRef.current) setImageError('图片处理失败，请重试或选择 JPG / PNG 图片。');
    } finally {
      if (operation === operationRef.current) {
        imageBusyRef.current = false;
        setIsProcessingImage(false);
      }
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void processImage('upload', file);
  };

  return (
    <section className="no-print min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6 space-y-5" onPaste={(event) => {
      const file = Array.from(event.clipboardData.items).find((item) => item.type.startsWith('image/'))?.getAsFile();
      if (file) { event.preventDefault(); void processImage('upload', file); }
    }}>
      {(report.mistakes?.length ?? 0) > 1 && <p className="text-xs text-emerald-900 bg-emerald-50 rounded-lg p-3">此报告含 {report.mistakes!.length} 道错题。单人精编修改第 1 题；其他题目可在小班批量中微调后重新同步。</p>}
      {/* Top Input Card */}
      <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs p-3 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-700" />
              课后错题采集与 AI 生成
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              当前学生：<strong className="text-slate-700">{student.name}</strong>（{student.grade} · 剩余 {student.remainingLessons} 课时）
            </p>
          </div>

        </div>

        {/* Subject Pills */}
        <div className="flex items-center gap-2 mb-3.5 overflow-x-auto pb-1">
          {SUBJECTS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={isProcessingImage || isGenerating}
              onClick={() => onSubjectChange(s)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer shrink-0 ${
                subject === s
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-stone-100 text-slate-600 hover:bg-stone-200/70'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        {subjectNotice && <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <span>{subjectNotice}</span>
          <button type="button" disabled={isProcessingImage || isGenerating}
            onClick={() => onLoadPreset(getSubjectPreset(subject).id)}
            className="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-2 font-medium disabled:opacity-50 cursor-pointer">
            载入该科示例
          </button>
        </div>}

        {/* Photo Upload + Text Area */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Upload box */}
          <div>
            <div
              className="relative rounded-xl border-2 border-dashed border-stone-200 hover:border-emerald-400 bg-stone-50/70 flex flex-col items-center justify-center p-3 min-h-[120px] cursor-pointer transition overflow-hidden"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                disabled={isProcessingImage || isGenerating}
                onChange={handleFileUpload}
                className="hidden"
              />
              {mistakeImage ? (
                <>
                  <button type="button" className="w-full cursor-pointer" disabled={isProcessingImage || isGenerating}
                    aria-label="更换错题照片" onClick={() => fileInputRef.current?.click()}>
                  <img
                    src={mistakeImage}
                    alt="上传的错题"
                    className="w-full h-28 object-contain rounded-lg"
                  />
                  </button>
                  <button
                    type="button"
                    aria-label="删除错题照片"
                    disabled={isProcessingImage || isGenerating}
                    onClick={(e) => {
                      e.stopPropagation();
                      photoRef.current = { original: undefined, base: undefined, current: undefined, whitened: false };
                      setIsWhitened(false);
                      setImageError('');
                      onMistakeImageChange(undefined);
                    }}
                    className="absolute top-2 right-2 p-1 rounded-full bg-slate-900/70 text-white hover:bg-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <button type="button" className="flex flex-col items-center cursor-pointer" disabled={isProcessingImage || isGenerating}
                  onClick={() => fileInputRef.current?.click()}>
                  <div className="w-9 h-9 rounded-full bg-emerald-100/80 text-emerald-700 flex items-center justify-center mb-2">
                    <Camera className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-medium text-slate-700">拍照 / 上传错题</span>
                  <span className="text-[11px] text-slate-400 mt-0.5 text-center">
                    支持手机直接拍作业本
                  </span>
                </button>
              )}
            </div>
            {mistakeImage && <div className="mt-2 flex flex-wrap gap-1.5" aria-label="照片增强">
              <button type="button" disabled={isProcessingImage || isGenerating} onClick={() => void processImage('rotate')}
                className="rounded-lg border border-stone-200 bg-white px-2 py-2 text-[11px] text-slate-700 disabled:opacity-50 cursor-pointer">旋转90°</button>
              <button type="button" disabled={isProcessingImage || isGenerating} aria-pressed={isWhitened} onClick={() => void processImage('whiten')}
                className={`rounded-lg border px-2 py-2 text-[11px] disabled:opacity-50 cursor-pointer ${isWhitened ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-stone-200 bg-white text-slate-700'}`}>去阴影增白</button>
              <button type="button" disabled={isProcessingImage || isGenerating} onClick={() => void processImage('restore')}
                className="rounded-lg border border-stone-200 bg-white px-2 py-2 text-[11px] text-slate-700 disabled:opacity-50 cursor-pointer">恢复原图</button>
            </div>}
            {isProcessingImage && <p role="status" className="mt-2 text-[11px] text-slate-500">正在处理照片…</p>}
            {imageError && <p role="alert" className="mt-2 text-[11px] text-rose-700">{imageError}</p>}
          </div>

          {/* Textarea */}
          <div className="sm:col-span-2">
            <textarea
              rows={4}
              value={mistakeText}
              onChange={(e) => onMistakeTextChange(e.target.value)}
              placeholder="也可以直接粘贴或输入错题题干、学生卡壳点（例如：二次函数区间最值漏算顶点）..."
              className="w-full min-h-[120px] rounded-xl border border-stone-200 p-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 resize-none"
            />
            {mistakeText.includes('$') && <div aria-label="公式排版预览" className="mt-2 max-h-36 overflow-auto rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-slate-700">
              <div className="mb-1 font-medium text-slate-500">公式排版预览</div>
              <MathText text={mistakeText} />
            </div>}
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label htmlFor="teacher-voice-note" className="text-sm font-semibold text-emerald-900">
              老师口述 30 秒（选填，让反馈更有温度）
            </label>
            <button type="button" disabled={!supportsVoice || isGenerating || voiceState === 'stopping'}
              onClick={() => voiceState === 'recording' ? voiceRef.current?.stop() : startRecording()}
              aria-pressed={voiceState !== 'idle'}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer ${voiceState !== 'idle' ? 'bg-rose-600' : 'bg-emerald-700 hover:bg-emerald-800'}`}>
              {voiceState === 'idle' ? <Mic className="w-4 h-4" /> : <Square className="w-4 h-4" />}
              {voiceState === 'recording' ? '停止录音' : voiceState === 'stopping' ? '正在收尾…' : '开始口述'}
            </button>
          </div>
          {!supportsVoice && <p className="mt-2 text-xs text-slate-600">
            当前浏览器不支持网页语音录入，可直接点击下方输入框用手机输入法语音转文字
          </p>}
          {voiceState !== 'idle' && <p role="status" className="mt-2 flex items-center gap-1.5 text-xs text-rose-700">
            <span className="h-2 w-2 rounded-full bg-rose-600 animate-pulse" />
            {voiceState === 'recording' ? '录音中 · 30 秒自动停止，也可手动停止' : '正在整理最后一句…'}
          </p>}
          <textarea id="teacher-voice-note" rows={3} value={report.teacherVoiceNote ?? ''} disabled={isGenerating}
            onChange={(event) => {
              // Manual editing takes precedence over late/interim speech results.
              voiceRef.current?.cancel();
              voiceRef.current = null;
              setVoiceState('idle');
              onUpdateReport({ teacherVoiceNote: event.target.value });
            }}
            placeholder="说说今天的真实小进步：例如，孩子主动检查出了符号错误，还给同桌讲清了解题思路…"
            className="mt-3 w-full rounded-lg border border-emerald-200 bg-white p-3 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500" />
          <p className="mt-1 text-[11px] text-slate-500">可直接编辑文字；编辑时会结束本次录音。</p>
          {voiceError && <p role="alert" className="mt-2 text-xs text-rose-700">{voiceError}</p>}
        </div>

        {/* Performance 4-Dimension Rating */}
        <div className="mt-4 pt-4 border-t border-stone-100">
          <div className="text-xs font-semibold text-slate-700 mb-2.5">课堂四维表现快评</div>
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4 gap-2.5">
            {PERF_LABELS.map(({ key, label }) => (
              <div
                key={key}
                className="min-w-0 rounded-xl bg-stone-50 border border-stone-200/60 px-2 py-2 flex flex-col gap-1"
              >
                <span className="text-[11px] text-slate-500">{label}</span>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => onUpdatePerformance(key, star)}
                      aria-label={`${label} ${star}分`}
                      aria-pressed={star === report.performance[key]}
                      className="cursor-pointer p-0.5"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          star <= report.performance[key]
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-stone-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-slate-600">{report.performance[key]}分·{['', '重点关注', '需加强', '达标', '良好', '突出'][report.performance[key]]}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Action Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={deductLesson}
              onChange={(e) => onDeductLessonChange(e.target.checked)}
              className="rounded border-stone-300 text-emerald-700 focus:ring-emerald-600"
            />
            生成时同步扣减 <strong>1 课时</strong>（当前剩 {student.remainingLessons} 节）
          </label>

          <p role="status" className="text-xs text-amber-800 rounded-lg bg-amber-50 px-3 py-2">{aiModeLabel}</p>
          <button
            type="button"
            disabled={isGenerating || isProcessingImage || voiceState !== 'idle'}
            onClick={onGenerate}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F5132] hover:bg-[#14653F] disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                AI 教研解析中...
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                一键生成错题解析与家长反馈
              </>
            )}
          </button>
        </div>
      </div>

      {/* Editable AI Output Panel */}
      <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            AI 生成内容微调（修改实时同步至右侧长图与打印单）
          </h3>
          <span className="text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
            {report.variants.length ? `${report.variants.length} 道同类变式题${report.isDraft ? "（草稿）" : ""}` : '待生成解析'}
          </span>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl bg-stone-50 p-3 text-xs text-slate-700 leading-relaxed">
            <div className="font-medium text-slate-500 mb-1">原题与解析预览</div>
            <p><MathText>{report.originalQuestion}</MathText></p>
            <ol className="list-decimal pl-4 mt-2 space-y-1">
              {report.solutionSteps.map((step, index) => <li key={index}><MathText>{step}</MathText></li>)}
            </ol>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              错因诊断（发给家长看，直击痛点）
            </label>
            <textarea
              rows={2}
              value={report.errorCause}
              onChange={(e) => onUpdateReport({ errorCause: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-emerald-500"
            />
            <p className="mt-1 text-xs text-slate-700 leading-relaxed"><MathText>{report.errorCause}</MathText></p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              老师课堂点评（可直接编辑发给家长）
            </label>
            <textarea
              rows={3}
              value={report.teacherComment}
              onChange={(e) => onUpdateReport({ teacherComment: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-emerald-500 leading-relaxed"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              下阶段提分小目标
            </label>
            <input
              value={report.nextStepPlan}
              onChange={(e) => onUpdateReport({ nextStepPlan: e.target.value })}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Variant Questions Preview */}
          <div className="pt-2">
            <div className="text-xs font-medium text-slate-500 mb-2">
              举一反三 · 同考点变式题（自动排版进 A4 打印单）
            </div>
            <div className="space-y-2">
              {report.variants.map((v, idx) => (
                <div
                  key={v.id}
                  className="rounded-xl bg-stone-50 border border-stone-200/80 p-3 text-xs space-y-1"
                >
                  <div className="font-semibold text-emerald-900">
                    {idx + 1}. {v.title}
                  </div>
                  <p className="text-slate-700 leading-relaxed"><MathText>{v.content}</MathText></p>
                  <p className="text-[11px] text-slate-500">思路提示：<MathText>{v.hint}</MathText></p>
                  <p className="text-[11px] text-slate-500">
                    <span className="font-medium text-slate-600">参考答案：</span>
                    <MathText>{v.answer}</MathText>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
