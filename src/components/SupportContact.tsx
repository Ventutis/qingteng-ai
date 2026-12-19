import type { ServiceHealth } from '../services/health';

/** Public operator configuration shared by purchase, legal and workspace surfaces. */
export function SupportContact({ health, compact = false }: {
  health?: ServiceHealth | null;
  compact?: boolean;
}) {
  const hasContact = health?.supportWechatId || health?.supportEmail || health?.supportQrUrl;
  return <div aria-label="官方联系方式" className={compact
    ? 'mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 break-all'
    : 'mt-3 space-y-2 text-sm break-words'}>
    {health?.supportWechatId && <p>官方微信：<strong className="select-all">{health.supportWechatId}</strong></p>}
    {health?.supportEmail && <p>客服邮箱：<a href={`mailto:${health.supportEmail}`} className="underline text-emerald-800">{health.supportEmail}</a></p>}
    {health?.supportQrUrl && (compact
      ? <a href={health.supportQrUrl} target="_blank" rel="noreferrer" className="underline text-emerald-800">客服二维码</a>
      : <a href={health.supportQrUrl} target="_blank" rel="noreferrer" aria-label="查看官方客服微信二维码">
          <img src={health.supportQrUrl} alt="官方客服微信二维码" className="h-36 w-36 rounded-lg border bg-white object-contain" />
        </a>)}
    {!hasContact && <p>{health ? '官方联系方式暂未提供' : '官方联系方式暂未获取'}</p>}
    {health?.icpBeian && <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer" className="underline">{health.icpBeian}</a>}
  </div>;
}
