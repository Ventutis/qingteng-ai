import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Modal } from './Modal';
import { backupAssetSummary } from '../data/backup';
import { storageRepository, type StorageRepository } from '../services/storageRepository';
import type { WorkspaceData } from '../data/storage';
import type { SyncStatus } from '../services/workspaceSync';

export function StorageBackupModal({ data, status, storageError, onRestore, onSync, onActivate, onClose, repository = storageRepository, remindBackup, onBackupExported }: {
  repository?: StorageRepository; remindBackup?: boolean; onBackupExported?: () => void;
  data: WorkspaceData; status: SyncStatus; storageError: string | null;
  onRestore: (data: WorkspaceData) => void; onSync: () => void; onActivate: () => void; onClose: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [exported, setExported] = useState(false);
  const unbackedCount = repository.getUnbackedReportCount(data);
  const reminder = (!exported && (remindBackup ?? repository.shouldRemindBackup(data))) || unbackedCount >= 5;
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<WorkspaceData | null>(null);
  const [reading, setReading] = useState(false);
  const download = () => {
    try {
      const url = URL.createObjectURL(new Blob([repository.exportBackupPackage(data)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url; link.download = `青藤学情-本地备份-${new Date().toISOString().slice(0, 10)}.json`;
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      const recorded = repository.recordBackupTimestamp(data);
      setExported(recorded); onBackupExported?.();
      setMessage(`已发起 JSON 备份下载，请检查浏览器下载记录。${recorded ? '' : '备份提醒时间未能保存，下次可能再次提醒。'}`);
    } catch { setMessage('导出失败，请检查浏览器下载权限后重试。'); }
  };
  return <Modal label="数据存储与备份管理" onClose={onClose}>
    <div className="p-5 sm:p-6 space-y-5 text-sm text-slate-700">
      <header className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-bold text-slate-900">数据存储与备份管理</h2>
        <button type="button" aria-label="关闭备份管理" onClick={onClose} className="p-2 rounded-lg hover:bg-stone-100"><X size={20} /></button>
      </header>
      <p className="font-semibold text-slate-900">{backupAssetSummary(data)}</p>
      <p className="text-xs leading-6 text-slate-500">完整备份包含班级、学生、全部反馈与错题图片、批量课次、晚托学习记录、品牌设置、主题与更新时间。</p>
      {reminder && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3 text-amber-950">
        <p>{unbackedCount >= 5
          ? `距离上次导出 JSON 备份已累计新增 ${unbackedCount} 份正式反馈，建议立即导出工作区 JSON 备份包防丢失。`
          : '您已有正式反馈，仅保存在本机。尚未导出备份或距离上次备份已满 7 天，建议现在保存一份完整备份。'}</p>
        <button type="button" onClick={download} className="rounded-lg bg-amber-900 px-4 py-3 text-white hover:bg-amber-950">立即导出完整备份包</button>
      </div>}
      <div className="rounded-xl bg-stone-50 p-4 leading-7">
        <p>学生、课时、课后反馈和工作室设置保存在当前浏览器的本地存储中。清理浏览器数据、使用无痕窗口或更换设备可能无法找回，请定期下载备份。</p>
        <p className="mt-2">{status.state === 'synced' ? '云端已同步：此工作区也已保存到服务端，使用相同激活码可跨设备恢复。'
          : status.state === 'syncing' ? '正在同步云端；完成前请保留当前页面。'
          : data.settings.activationCode ? '已配置激活码，但当前未确认云端同步成功。请先导出本地备份。'
          : '当前仅本地存储，尚未开启云端同步。'}</p>
        <p className="mt-2">激活码是云端工作区的访问凭证，请勿公开分享。JSON 备份包含学生资料，请妥善保管；备份不包含 API Key、激活码或可导入的会员权益。</p>
      </div>
      {(storageError || status.error) && <p role="alert" className="text-amber-800">{storageError || status.error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={download} className="rounded-lg bg-emerald-800 px-4 py-3 text-white hover:bg-emerald-900">导出本地 JSON 备份</button>
        <button type="button" disabled={reading} onClick={() => input.current?.click()} className="rounded-lg border border-stone-300 px-4 py-3 hover:bg-stone-50 disabled:opacity-50">导入恢复备份</button>
        <input ref={input} type="file" accept=".json,application/json" aria-label="选择 JSON 备份文件" className="hidden"
          onChange={async (event) => {
            const file = event.target.files?.[0]; event.target.value = ''; setPending(null);
            if (!file) return;
            if (file.size > 20 * 1024 * 1024) { setMessage('文件超过 20 MB，请选择较小的备份。'); return; }
            setReading(true);
            try { setPending(repository.importBackupPackage(await file.text(), data.settings)); setMessage('备份格式校验通过，请确认恢复范围。'); }
            catch { setMessage('无法导入：备份格式不正确或版本不受支持。当前数据未改变。'); }
            finally { setReading(false); }
          }} />
      </div>
      {pending && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
        <p className="font-semibold">{backupAssetSummary(pending)}</p>
        <p>将恢复 {pending.students.length} 名学生及 {Object.values(pending.reportsByStudent).flat().filter((report) => !report.isDraft).length} 份已保存反馈，替换当前工作区。{data.settings.activationCode ? '恢复后也会同步到此激活码对应的云端工作区。' : ''}请先导出当前备份。</p>
        <div className="flex gap-3">
          <button type="button" onClick={() => { onRestore(pending); setPending(null); setMessage('已恢复备份。'); }} className="rounded-lg bg-amber-900 px-4 py-2 text-white">确认替换并恢复</button>
          <button type="button" onClick={() => setPending(null)} className="rounded-lg border px-4 py-2">取消</button>
        </div>
      </div>}
      <p role="status" className="text-xs leading-6">{message}</p>
      <div className="border-t border-stone-200 pt-4">
        <button type="button" onClick={data.settings.activationCode ? onSync : onActivate} className="text-emerald-800 underline py-2">
          {data.settings.activationCode ? '立即同步云端' : '通过激活码开启云端同步'}
        </button>
        <p className="mt-2 text-xs">长图与 PDF 可在工作区的“家长长图/A4打印单”中导出。<a className="underline" href="/privacy" target="_blank" rel="noreferrer">隐私政策</a></p>
      </div>
    </div>
  </Modal>;
}
