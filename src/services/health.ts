export interface ServiceHealth {
  llmConfigured: boolean;
  supportWechatId: string;
  supportEmail: string;
  supportQrUrl: string;
  icpBeian: string;
}

export async function fetchServiceHealth(signal?: AbortSignal): Promise<ServiceHealth> {
  const response = await fetch('/api/health', { signal });
  if (!response.ok) throw new Error('无法确认服务状态');
  const data = await response.json();
  if (typeof data.llmConfigured !== 'boolean') throw new Error('服务状态格式异常');
  return {
    llmConfigured: data.llmConfigured,
    supportWechatId: typeof data.supportWechatId === 'string' ? data.supportWechatId : '',
    supportEmail: typeof data.supportEmail === 'string' ? data.supportEmail : '',
    supportQrUrl: typeof data.supportQrUrl === 'string' && /^https:\/\//i.test(data.supportQrUrl) ? data.supportQrUrl : '',
    icpBeian: typeof data.icpBeian === 'string' ? data.icpBeian : '',
  };
}
