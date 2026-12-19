import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { FeedbackReport, ReportTheme, Student, StudioSettings } from '../types';
import { ParentReportCard } from '../components/ParentReportCard';
import { MistakeWorksheet } from '../components/MistakeWorksheet';
import { buildZip, type ZipFile } from './zipBuilder';

export interface BatchExportData {
  name: string; date: string; totalStudents: number;
  entries: { student: Student; report: FeedbackReport }[];
}
export const safeFilename = (value: string) => value.replace(/[<>:"/\\|?*\x00-\x1F]/g, '-').replace(/[. ]+$/g, '').slice(0, 80) || '未命名';
async function ready(node: HTMLElement) {
  await document.fonts.ready;
  await Promise.all(Array.from(node.querySelectorAll('img')).map((image) => image.decode()));
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export async function exportClassZip(batch: BatchExportData, settings: StudioSettings, theme: ReportTheme, onProgress: (text: string) => void) {
  const { default: html2canvas } = await import('html2canvas');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:390px;background:#FFFFFF;color:#1E293B;';
  host.setAttribute('aria-hidden', 'true'); document.body.append(host);
  const root = createRoot(host), files: ZipFile[] = [], names = new Set<string>();
  try {
    for (const [index, entry] of batch.entries.entries()) {
      onProgress(`正在导出 ${index + 1}/${batch.entries.length} · ${entry.student.name}`);
      flushSync(() => root.render(<ParentReportCard {...entry} settings={settings} theme={theme} className={batch.name} />));
      await ready(host);
      const card = host.firstElementChild as HTMLElement;
      const canvas = await html2canvas(card, {
        scale: 2, useCORS: true, backgroundColor: '#FFFFFF', logging: false, windowWidth: 1280,
        onclone: async (document, clonedCard) => {
          document.body.replaceChildren(clonedCard);
          document.body.style.cssText = 'margin:0;padding:0;background:#FFFFFF;color:#1E293B;';
          document.documentElement.style.cssText = 'background:#FFFFFF;color:#1E293B;';
          clonedCard.style.width = '390px'; clonedCard.style.maxWidth = 'none';
          await document.fonts.ready;
        },
      });
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('无法生成图片')), 'image/png'));
      const base = `${safeFilename(batch.name)}-${safeFilename(entry.student.name)}-${safeFilename(batch.date)}`;
      let name = `${base}.png`, duplicate = 2;
      while (names.has(name)) name = `${base}-${duplicate++}.png`;
      names.add(name); files.push({ name, data: new Uint8Array(await blob.arrayBuffer()) });
      canvas.width = canvas.height = 0;
    }
    download(buildZip(files), `${safeFilename(batch.name)}-课后学情长图-${safeFilename(batch.date)}.zip`);
  } finally { root.unmount(); host.remove(); }
}
let cleanupPrint: (() => void) | undefined;
export async function printClassWorksheets(batch: BatchExportData, settings: StudioSettings) {
  cleanupPrint?.();
  const host = document.createElement('div'); host.className = 'batch-print-root'; document.body.append(host);
  const root = createRoot(host);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cleanup = () => { clearTimeout(timer); window.removeEventListener('afterprint', cleanup); root.unmount(); host.remove(); if (cleanupPrint === cleanup) cleanupPrint = undefined; };
  cleanupPrint = cleanup;
  try {
    flushSync(() => root.render(<>{batch.entries.map((entry) => <MistakeWorksheet key={entry.student.id} {...entry} settings={settings} className={batch.name} />)}</>));
    await ready(host);
    window.addEventListener('afterprint', cleanup, { once: true });
    window.print();
    // Browsers without afterprint still eventually release the temporary print DOM.
    if (host.isConnected) timer = setTimeout(cleanup, 60_000);
  } catch (error) { cleanup(); throw error; }
}
