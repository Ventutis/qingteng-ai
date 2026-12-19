import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReportTheme, StudioSettings } from '../types';
import type { MomentsPosterData } from '../data/momentsPoster';
import { isWechatQrCode } from '../data/wechatQrCode';

const THEMES = {
  emerald: { name: '书院雅致绿', ink: '#0F5132', paper: '#FAF9F5', soft: '#EDF5EF', accent: '#C6DDCF' },
  navy: { name: '教研专业蓝', ink: '#1E3A5F', paper: '#F8FAFC', soft: '#EDF2F8', accent: '#C5D7EB' },
  amber: { name: '暖纸手账风', ink: '#92400E', paper: '#FFFDF7', soft: '#FBF2DF', accent: '#EBD7AF' },
};
type Brand = Pick<StudioSettings, 'teacherName' | 'studioName' | 'slogan' | 'wechatQrCode'>;

/** The complete capture subtree uses explicit colours and has no utility classes. */
export const MomentsPoster = React.forwardRef<HTMLDivElement, {
  data: MomentsPosterData; settings: Brand; theme: ReportTheme;
}>(function MomentsPoster({ data, settings, theme }, ref) {
  const t = THEMES[theme];
  const qr = isWechatQrCode(settings.wechatQrCode) && settings.wechatQrCode;
  const period = data.kind === 'monthly' ? '本月' : '今日';
  return <div ref={ref} data-moments-poster style={{
    boxSizing: 'border-box', width: 420, minHeight: 560, padding: '28px 28px 22px',
    display: 'flex', flexDirection: 'column', backgroundColor: t.paper, color: '#24352D',
    borderTop: `6px solid ${t.ink}`, overflowWrap: 'anywhere', fontSize: 13, lineHeight: 1.6,
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
  }}>
    <header>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span style={{ color: t.ink, fontSize: 11, letterSpacing: '0.12em', fontWeight: 600 }}>{period}成长高光</span>
        <span style={{ color: '#64748B', fontSize: 10, textAlign: 'right' }}>{data.period}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginTop: 22 }}>
        <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.25, letterSpacing: '0.04em', color: t.ink, fontWeight: 750 }}>{data.studentName}</h1>
        <span style={{ backgroundColor: t.soft, color: t.ink, border: `1px solid ${t.accent}`, borderRadius: 20, padding: '3px 12px', fontSize: 11 }}>{data.subject}</span>
      </div>
      <p style={{ margin: '10px 0 0', color: '#64748B', fontSize: 12 }}>每一步成长，都值得珍藏。</p>
    </header>
    <section style={{ marginTop: 26 }}>
      <h2 style={{ color: t.ink, fontSize: 12, fontWeight: 700, margin: '0 0 10px', letterSpacing: '0.08em' }}>{period}高光突破</h2>
      {data.highlights.map((highlight, index) => <div key={highlight} style={{
        backgroundColor: t.soft, borderLeft: `3px solid ${t.ink}`, borderRadius: '0 8px 8px 0',
        padding: '11px 14px', marginTop: 8, display: 'flex', alignItems: 'baseline', gap: 12,
      }}>
        <span style={{ color: t.ink, fontSize: 11, fontWeight: 700 }}>0{index + 1}</span>
        <span style={{ fontSize: 13, color: t.ink, fontWeight: 600 }}>{highlight}</span>
      </div>)}
    </section>
    <section style={{ padding: '22px 0 24px', flex: 1 }}>
      <h2 style={{ fontSize: 11, fontWeight: 600, color: '#64748B', margin: '0 0 8px' }}>老师走心寄语</h2>
      <blockquote style={{ margin: 0, fontSize: 14, lineHeight: 1.9, color: t.ink }}>“{data.teacherMessage}”</blockquote>
    </section>
    <footer style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, borderTop: '1px solid #D8DDD9', paddingTop: 16 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: t.ink }}>{settings.teacherName}</div>
        <div style={{ fontSize: 11, marginTop: 3, color: '#475569' }}>{settings.studioName}</div>
        <p style={{ fontSize: 10, lineHeight: 1.8, color: '#64748B', margin: '8px 0 0' }}>{settings.slogan}</p>
      </div>
      {qr && <div data-moments-qr style={{ flexShrink: 0, textAlign: 'center', width: 112 }}>
        <div style={{ backgroundColor: '#FFFFFF', padding: 10, width: 112, height: 112, boxSizing: 'border-box' }}>
          <img data-qr-image src={qr} alt="老师个人微信二维码" style={{ display: 'block', width: 92, height: 92, objectFit: 'contain', imageRendering: 'pixelated' }} />
        </div>
        <div style={{ fontSize: 9, color: '#64748B', marginTop: 3 }}>扫码与老师聊聊成长</div>
      </div>}
    </footer>
  </div>;
});

export function MomentsPosterModal({ data, settings, theme: initialTheme, onClose }: {
  data: MomentsPosterData; settings: Brand; theme: ReportTheme; onClose: () => void;
}) {
  const [theme, setTheme] = useState(initialTheme);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState('');
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(560);
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const poster = useRef<HTMLDivElement>(null);
  const t = THEMES[theme];
  useEffect(() => {
    dialog.current?.showModal();
    const observer = new ResizeObserver(() => {
      if (preview.current) setScale(Math.min(1, preview.current.clientWidth / 420));
      if (poster.current) setHeight(poster.current.offsetHeight);
    });
    if (preview.current) observer.observe(preview.current);
    if (poster.current) observer.observe(poster.current);
    return () => observer.disconnect();
  }, []);

  const download = async () => {
    if (!poster.current || exporting) return;
    setExporting(true);
    setMessage('');
    try {
      await document.fonts.ready;
      const element = poster.current;
      const qr = element.querySelector<HTMLImageElement>('[data-qr-image]');
      if (qr) await qr.decode();
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(element, {
        scale: 3, backgroundColor: t.paper, logging: false, windowWidth: 1280,
        onclone: async (doc, card) => {
          // Remove the modal and scaled mobile ancestors, including all Tailwind OKLCH styles.
          doc.body.replaceChildren(card);
          doc.body.style.cssText = 'margin:0;padding:0;background:#FFFFFF;color:#24352D;';
          doc.documentElement.style.cssText = 'background:#FFFFFF;color:#24352D;';
          card.style.transform = 'none';
          card.style.position = 'static';
          await doc.fonts.ready;
        },
      });
      if (qr) {
        // html2canvas does not honor image-rendering. Repaint the embedded raster with
        // nearest-neighbour sampling at export resolution, preserving object-fit and white padding.
        const cardBox = element.getBoundingClientRect();
        const box = qr.getBoundingClientRect();
        const ratio = canvas.width / cardBox.width;
        const fit = Math.min(box.width / qr.naturalWidth, box.height / qr.naturalHeight);
        const width = qr.naturalWidth * fit;
        const height = qr.naturalHeight * fit;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas unavailable');
        // html2canvas leaves its scale transform on the context; the coordinates below
        // are already in output pixels, so reset it before repainting the QR.
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.fillStyle = '#FFFFFF';
        context.fillRect((box.x - cardBox.x) * ratio, (box.y - cardBox.y) * ratio, box.width * ratio, box.height * ratio);
        context.imageSmoothingEnabled = false;
        context.drawImage(qr, Math.round((box.x - cardBox.x + (box.width - width) / 2) * ratio),
          Math.round((box.y - cardBox.y + (box.height - height) / 2) * ratio), Math.round(width * ratio), Math.round(height * ratio));
      }
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('PNG unavailable')), 'image/png'));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `${data.studentName}-${data.kind === 'monthly' ? '本月' : '今日'}成长高光-${data.period}.png`;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage('高清海报已生成，请在下载中查看。');
    } catch {
      setMessage('海报保存失败，请检查二维码图片后重试。');
    } finally {
      setExporting(false);
    }
  };
  const button: React.CSSProperties = { minHeight: 40, padding: '8px 12px', borderRadius: 8, fontSize: 12, cursor: 'pointer' };
  return createPortal(<dialog ref={dialog} aria-labelledby="moments-title"
    onCancel={(event) => { if (exporting) event.preventDefault(); else onClose(); }}
    onClick={(event) => { if (event.target === dialog.current && !exporting) onClose(); }}
    style={{ width: 'min(500px, calc(100vw - 24px))', maxWidth: 'none', maxHeight: 'calc(100dvh - 24px)', padding: 0,
      border: '1px solid #D6DED5', borderRadius: 16, margin: 'auto', backgroundColor: '#F1F3EF', color: '#24352D', overflowY: 'auto' }}>
    <div style={{ padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <h2 id="moments-title" style={{ fontSize: 16, fontWeight: 700 }}>成长高光分享卡</h2>
        <button type="button" onClick={onClose} disabled={exporting} aria-label="关闭晒娃海报"
          style={{ ...button, color: '#475569', opacity: exporting ? 0.5 : 1 }}>关闭</button>
      </div>
      <p style={{ fontSize: 11, color: '#64748B', margin: '4px 0 12px' }}>珍藏成长高光 · 寄语已提炼为正向鼓励</p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
        {(Object.keys(THEMES) as ReportTheme[]).map((key) => <button key={key} type="button" aria-pressed={key === theme}
          onClick={() => setTheme(key)} disabled={exporting} style={{ ...button, flex: 1, padding: '8px 6px', fontSize: 11,
            border: `1px solid ${THEMES[key].ink}`, backgroundColor: key === theme ? THEMES[key].ink : '#FFFFFF', color: key === theme ? '#FFFFFF' : THEMES[key].ink }}>
          {THEMES[key].name}
        </button>)}
      </div>
      <div ref={preview} style={{ width: '100%', overflow: 'hidden' }}>
        <div style={{ width: 420 * scale, height: height * scale, margin: '0 auto', position: 'relative' }}>
          <div style={{ width: 420, transform: `scale(${scale})`, transformOrigin: 'top left', position: 'absolute', left: 0, top: 0 }}>
            <MomentsPoster ref={poster} data={data} settings={settings} theme={theme} />
          </div>
        </div>
      </div>
      <button type="button" onClick={download} disabled={exporting} style={{ ...button, width: '100%', marginTop: 16,
        backgroundColor: t.ink, color: '#FFFFFF', fontWeight: 600, opacity: exporting ? 0.6 : 1 }}>
        {exporting ? '正在生成高清海报…' : '保存高清晒娃海报 (PNG)'}
      </button>
      {message && <p role="status" style={{ fontSize: 12, marginTop: 10, color: '#475569' }}>{message}</p>}
    </div>
  </dialog>, document.body);
}
