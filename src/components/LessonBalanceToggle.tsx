import type { StudioSettings } from '../types';

interface Props {
  settings: StudioSettings;
  monthly?: boolean;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
}

export function LessonBalanceToggle({ settings, onUpdateSettings, monthly = false }: Props) {
  const checked = monthly ? settings.showLessonBalanceInMonthly !== false : settings.showLessonBalanceInReports === true;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onUpdateSettings(monthly ? { showLessonBalanceInMonthly: !checked } : { showLessonBalanceInReports: !checked })}
      className="inline-flex min-h-9 items-center gap-2 rounded-lg px-1 text-xs font-medium text-slate-600 cursor-pointer hover:text-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
    >
      <span aria-hidden="true" className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? 'bg-emerald-800' : 'bg-stone-300'}`}>
        <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${checked ? 'translate-x-4' : ''}`} />
      </span>
      {monthly ? '月报显示课时进度' : '显示剩余课时/续费提示'}
    </button>
  );
}
