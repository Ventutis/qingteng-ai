import React, { useRef, useState } from 'react';
import { Check, Crown, KeyRound, Loader2, Sparkles, Ticket, X } from 'lucide-react';
import { Modal } from './Modal';
import { SupportContact } from './SupportContact';
import type { ServiceHealth } from '../services/health';
import { StudioSettings } from '../types';
import { compressWechatQrCode } from '../data/wechatQrCode';

interface PricingModalProps {
  upgradePrompt?: string;
  settings: StudioSettings;
  health?: ServiceHealth | null;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onRedeemed: () => void;
  onClose: () => void;
}

export const PricingModal: React.FC<PricingModalProps> = ({
  settings,
  health,
  onUpdateSettings,
  onRedeemed,
  onClose,
  upgradePrompt,
}) => {
  const [selectedPlan, setSelectedPlan] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const guideRef = useRef<HTMLElement>(null);
  const orderMessage = `您好，我想开通青藤学情 AI「${selectedPlan}」。请确认套餐期限、付款方式、激活码交付、7 日未正式使用退款规则及电子普通发票申请方式。`;
  const choosePlan = (plan: string) => {
    setSelectedPlan(plan); setCopyStatus('');
    requestAnimationFrame(() => { guideRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); guideRef.current?.focus(); });
  };
  const [tab, setTab] = useState<'pricing' | 'studio'>('pricing');
  const [codeInput, setCodeInput] = useState(settings.activationCode || '');
  const qrInput = useRef<HTMLInputElement>(null);
  const [qrUploading, setQrUploading] = useState(false);
  const [qrError, setQrError] = useState('');
  const uploadQrCode = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setQrUploading(true);
    setQrError('');
    try {
      onUpdateSettings({ wechatQrCode: await compressWechatQrCode(file) });
    } catch (error) {
      setQrError(error instanceof Error ? error.message : '二维码上传失败，请重试。');
    } finally {
      setQrUploading(false);
    }
  };
  const [redeemState, setRedeemState] = useState<{
    loading: boolean;
    error: string | null;
    success: string | null;
  }>({ loading: false, error: null, success: null });

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = codeInput.trim().toUpperCase();
    if (!trimmed) return;

    setRedeemState({ loading: true, error: null, success: null });
    try {
      const res = await fetch('/api/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: trimmed }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setRedeemState({
          loading: false,
          error: data?.error || '激活码验证失败，请确认后端服务已启动或激活码正确',
          success: null,
        });
        return;
      }

      onUpdateSettings({
        activationCode: data.code,
        planName: data.planName,
        aiCreditsLeft: data.remainingCredits,
        hideWatermark: Boolean(data.hideWatermark),
      });
      onRedeemed();
      setRedeemState({
        loading: false,
        error: null,
        success: `激活成功！已解锁【${data.planName}】。`,
      });
    } catch {
      setRedeemState({
        loading: false,
        error: '无法连接激活服务器，请稍后重试或联系官方客服。',
        success: null,
      });
    }
  };

  return (
    <Modal label="订阅套餐与设置" onClose={onClose} wide>
        {/* Top Bar */}
        <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between bg-stone-50/70">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('pricing')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === 'pricing'
                  ? 'bg-[#0F5132] text-white'
                  : 'text-slate-600 hover:bg-stone-200/70'
              }`}
            >
              订阅套餐
            </button>
            <button
              type="button"
              onClick={() => setTab('studio')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === 'studio'
                  ? 'bg-[#0F5132] text-white'
                  : 'text-slate-600 hover:bg-stone-200/70'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              工作室品牌与真实 API 设置
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {tab === 'pricing' ? (
          <div className="p-6">
            {upgradePrompt && <section role="status" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-950">
              <h2 className="font-bold">{upgradePrompt}</h2>
              <p className="mt-2">个人小班年费版（¥599/年 · 50 名学生）：解锁小班批量反馈与全班长图 ZIP / A4 批量打印、错题资产库、去水印全套主题与跨端云同步。</p>
              <p className="mt-2">小型机构工作室版（¥1999/年 · 100+ 名学生）：额外解锁机构交付与续费看板正式管理、批量考前组卷（《考前错题清零卷》）、晚托与学科融合日报、专属品牌抬头与多端协同。</p>
              <p className="mt-2 text-xs">免费体验版可浏览机构看板、切换主讲 / 助教视图并体验晚托伴学核销。首月体验卡、个体老师版与工作室版均可使用批量导出与考前卷打印。</p>
            </section>}
            {/* Activation Code Redemption Bar */}
            <form
              onSubmit={handleRedeem}
              className="mb-6 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 mt-0.5">
                    <Ticket className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-emerald-950">
                      已有微信购买的激活码？立即输入解锁
                    </div>
                    <div className="text-[11px] text-emerald-800/80 mt-0.5">
                      购买后由官方提供体验卡 / 年费版激活码
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    aria-label="激活码"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    placeholder="输入激活码，如 QT-TRIAL-XXXX"
                    className="w-full sm:w-52 px-3 py-2 text-xs font-mono uppercase rounded-lg bg-white border border-emerald-200 focus:outline-none focus:border-emerald-600"
                  />
                  <button
                    type="submit"
                    disabled={redeemState.loading}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F5132] hover:bg-[#14653F] disabled:opacity-60 text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    {redeemState.loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    立即激活
                  </button>
                </div>
              </div>
              {redeemState.error && (
                <div className="mt-2.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
                  {redeemState.error}
                </div>
              )}
              {redeemState.success && (
                <div className="mt-2.5 text-xs text-emerald-800 bg-white border border-emerald-200 rounded-lg px-3 py-1.5 font-medium">
                  {redeemState.success}
                </div>
              )}
            </form>

            <div className="text-center mb-6">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full mb-2">
                <Sparkles className="w-3.5 h-3.5" />
                按在读学生人数，选择适合您的套餐
              </div>
              <h3 className="text-xl font-bold text-slate-900">选择适合您的青藤学情套餐</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Free Trial */}
              <div className="rounded-2xl border border-stone-200 p-5 flex flex-col">
                <div className="text-xs font-semibold text-slate-500">轻松开始</div>
                <div className="text-lg font-bold text-slate-900 mt-1">免费体验版</div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-slate-900">¥0</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">零门槛跑通首张高清反馈长图与 A4 错题卷</p>
                <ul className="mt-4 space-y-2 text-xs text-slate-600 flex-1">
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    限 3 名在读学生
                  </li>
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    免费体验 10 次 AI 生成
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={onClose}
                  className="mt-5 w-full py-2 rounded-xl border border-stone-200 text-slate-700 hover:bg-stone-50 text-xs font-semibold transition cursor-pointer"
                >
                  返回工作台
                </button>
              </div>

              {/* First Month Trial */}
              <div className="rounded-2xl border border-stone-200 p-5 flex flex-col">
                <div className="text-xs font-semibold text-slate-500">先体验，再决定</div>
                <div className="text-lg font-bold text-slate-900 mt-1">首月体验卡</div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-slate-900">¥19.9</span>
                  <span className="text-xs text-slate-500">/ 首月</span>
                </div>
                <p className="text-[11px] text-emerald-700 mt-1 font-medium">
                  升级年费时可全额抵扣 ¥19.9
                </p>
                <ul className="mt-4 space-y-2 text-xs text-slate-600 flex-1">
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    限 50 名在读学生
                  </li>
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    日常教学不限次使用（遵循合理使用原则）
                  </li>
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    班级批量反馈 + 去水印主题 + 跨端云同步
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={() => choosePlan('首月体验卡 ¥19.9')}
                  className="mt-5 w-full py-2 rounded-xl border border-emerald-700 text-emerald-800 hover:bg-emerald-50 text-xs font-semibold transition cursor-pointer"
                >
                  选择首月体验卡 ¥19.9
                </button>
              </div>

              {/* Solo Teacher Pro */}
              <div className="rounded-2xl border-2 border-[#0F5132] bg-emerald-50/30 p-5 flex flex-col relative">
                <span className="absolute -top-3 right-4 bg-[#0F5132] text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                  主推 · 个人小班
                </span>
                <div className="text-xs font-semibold text-emerald-800">适合长期教学</div>
                <div className="text-lg font-bold text-slate-900 mt-1">个人小班年费版</div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-[#0F5132]">¥599</span>
                  <span className="text-xs text-slate-500">/ 年</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">按年订阅，日均约 ¥1.64</p>
                <ul className="mt-4 space-y-2 text-xs text-slate-700 flex-1">
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    限 50 名在读学生
                  </li>
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    日常教学不限次使用（遵循合理使用原则）
                  </li>
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    去水印全套主题 + 跨端云同步
                  </li>
                  <li className="flex items-start gap-1.5 leading-relaxed"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />班级批量共性错题反馈</li>
                  <li className="flex items-start gap-1.5 leading-relaxed"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />全班长图 ZIP / A4 批量导出</li>
                  <li className="flex items-start gap-1.5 leading-relaxed"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />错题资产库</li>
                </ul>
                <button
                  type="button"
                  onClick={() => choosePlan('个人小班年费版 ¥599')}
                  className="mt-5 w-full py-2.5 rounded-xl bg-[#0F5132] hover:bg-[#14653F] text-white text-xs font-semibold shadow-sm transition cursor-pointer"
                >
                  选择个人小班年费版 ¥599
                </button>
              </div>

              {/* Boutique Studio */}
              <div className="rounded-2xl border border-stone-200 p-5 flex flex-col">
                <div className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                  <Crown className="w-3.5 h-3.5" />
                  适合更多在读学生
                </div>
                <div className="text-lg font-bold text-slate-900 mt-1">小型机构工作室版</div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-slate-900">¥1999</span>
                  <span className="text-xs text-slate-500">/ 年</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">管理更多学生，统一机构抬头</p>
                <ul className="mt-4 space-y-2 text-xs text-slate-700 flex-1">
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    100+ 名在读学生
                  </li>
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    日常教学不限次使用（遵循合理使用原则）
                  </li>
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    专属品牌抬头与二维码
                  </li>
                  <li className="flex items-start gap-1.5 leading-relaxed">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    批量考前错题清零组卷
                  </li>
                  <li className="flex items-start gap-1.5 leading-relaxed"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />机构交付与续费看板</li>
                  <li className="flex items-start gap-1.5 leading-relaxed"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />晚托与学科融合日报</li>
                  <li className="flex items-start gap-1.5 leading-relaxed"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />多端协同 / 主讲助教双视图</li>
                </ul>
                <button
                  type="button"
                  onClick={() => choosePlan('小型机构工作室版 ¥1999')}
                  className="mt-5 w-full py-2.5 rounded-xl border border-emerald-700 text-emerald-800 hover:bg-emerald-50 text-xs font-semibold shadow-sm transition cursor-pointer"
                >
                  选择小型机构工作室版 ¥1999
                </button>
              </div>
            </div>
            {selectedPlan && <section ref={guideRef} tabIndex={-1} aria-label="如何开通与获取激活码"
              className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3 text-sm text-slate-700">
              <h3 className="font-bold text-emerald-950">如何开通与获取激活码</h3>
              <p>已选择：<strong>{selectedPlan}</strong>。选择套餐不会扣款；请与官方确认订单后付款。</p>
              <ol className="list-decimal pl-5 space-y-3">
                <li>复制预填订单消息
                  <textarea readOnly aria-label="预填订单消息" value={orderMessage} rows={3} className="mt-2 w-full rounded-lg border border-stone-200 bg-white p-3 text-xs" />
                  <button type="button" className="mt-2 rounded-lg bg-emerald-800 px-4 py-2 text-white hover:bg-emerald-900"
                    onClick={async () => { try { await navigator.clipboard.writeText(orderMessage); setCopyStatus('订单消息已复制'); }
                      catch { setCopyStatus('复制失败，请手动选择上方订单消息复制'); } }}>复制订单消息</button>
                  <span role="status" className="ml-2 text-xs">{copyStatus}</span>
                </li>
                <li>联系官方确认付款与激活码交付
                  <SupportContact health={health} />
                </li>
                <li>收到激活码后，粘贴到上方兑换框，点击“立即激活”。</li>
              </ol>
            </section>}
            <div className="mt-5 border-t border-stone-200 pt-4 text-xs leading-6 text-slate-600">
              <p><strong>退款规则：</strong>开通 7 日内未正式使用可全额退。</p>
              <p><strong>发票说明：</strong>支持开具电子普通发票。</p>
              <p><strong>数据所有权：</strong>教学数据由您管理，支持随时导出 JSON/长图/PDF。</p>
              <p>日常教学按合理使用原则提供服务；如触发服务额度限制，请联系官方核实与续额。<a href="/terms" target="_blank" rel="noreferrer" className="underline">查看服务协议与办理说明</a></p>
              <SupportContact health={health} />
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  工作室 / 老师品牌抬头（实时显示在长图与打印单顶部）
                </label>
                <input
                  value={settings.studioName}
                  onChange={(e) => onUpdateSettings({ studioName: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  授课老师称呼
                </label>
                <input
                  value={settings.teacherName}
                  onChange={(e) => onUpdateSettings({ teacherName: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                长图副标题标语
              </label>
              <input
                value={settings.slogan}
                onChange={(e) => onUpdateSettings({ slogan: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <section className="rounded-xl border border-stone-200 p-4" aria-labelledby="wechat-qr-label">
              <h4 id="wechat-qr-label" className="text-xs font-semibold text-slate-700">
                个人微信二维码（选填，用于成长高光分享卡底部联系方式）
              </h4>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {settings.wechatQrCode && <div style={{ width: 104, height: 104, padding: 8, backgroundColor: '#FFFFFF', border: '1px solid #D6DED5' }}>
                  <img src={settings.wechatQrCode} alt="个人微信二维码预览"
                    style={{ width: '100%', height: '100%', objectFit: 'contain', imageRendering: 'pixelated' }} />
                </div>}
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-slate-500 leading-relaxed">请上传清晰的二维码原图，保留四周白边。图片会自动压缩并随工作室设置同步。</p>
                  <input ref={qrInput} type="file" accept="image/png,image/jpeg,image/webp" aria-label="上传个人微信二维码"
                    className="hidden" onChange={uploadQrCode} disabled={qrUploading} />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={qrUploading} onClick={() => qrInput.current?.click()}
                      className="px-3 py-2 rounded-lg text-xs font-semibold border border-emerald-700 text-emerald-800 cursor-pointer disabled:opacity-50">
                      {qrUploading ? '正在处理…' : '上传/更换二维码'}
                    </button>
                    {settings.wechatQrCode && <button type="button" disabled={qrUploading}
                      onClick={() => { onUpdateSettings({ wechatQrCode: '' }); setQrError(''); }}
                      className="px-3 py-2 rounded-lg text-xs text-slate-600 border border-stone-200 cursor-pointer disabled:opacity-50">移除二维码</button>}
                  </div>
                </div>
              </div>
              {qrError && <p role="alert" className="mt-2 text-xs text-rose-700">{qrError}</p>}
            </section>

            <div className="pt-4 border-t border-stone-100 space-y-3">
              <div>
                <h4 className="text-xs font-bold text-slate-800">
                  可选：接入真实大模型 API（兼容 OpenAI / DeepSeek / 通义千问 / Gemini）
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  留空时使用服务端配置；服务端未配置模型时显示本地样例演示。填入 Key 后直接调用您指定的模型接口，图片识别需模型支持。Key 仅保存在当前浏览器本地。
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">API Base URL</label>
                  <input
                    value={settings.apiBaseUrl}
                    onChange={(e) => onUpdateSettings({ apiBaseUrl: e.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">模型名称</label>
                  <input
                    value={settings.apiModel}
                    onChange={(e) => onUpdateSettings({ apiModel: e.target.value })}
                    placeholder="gpt-4o-mini"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">API Key</label>
                  <input
                    type="password"
                    value={settings.apiKey}
                    onChange={(e) => onUpdateSettings({ apiKey: e.target.value })}
                    placeholder="sk-..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-[#0F5132] text-white text-xs font-semibold hover:bg-[#14653F] cursor-pointer"
              >
                保存并返回
              </button>
            </div>
          </div>
        )}
    </Modal>
  );
};
