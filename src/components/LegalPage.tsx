import { useEffect } from 'react';
import type { ServiceHealth } from '../services/health';
import { SupportContact } from './SupportContact';

export function LegalPage({ kind, health }: { kind: 'privacy' | 'terms'; health?: ServiceHealth | null }) {
  const title = kind === 'privacy' ? '隐私保护政策' : '用户服务协议、退款、发票与数据导出说明';
  useEffect(() => { document.title = `${title} · 青藤学情 AI`; }, [title]);
  return <div className="min-h-dvh bg-[#F6F5F0] px-5 py-8 sm:py-12 text-slate-700">
    <main className="mx-auto max-w-3xl rounded-2xl border border-stone-200 bg-white p-6 sm:p-10 leading-8">
      <nav className="mb-8 flex flex-wrap gap-5 text-sm text-emerald-800" aria-label="页面导航">
        <a href="https://www.haozhujiao.com" className="underline">官网首页</a>
        <a href="/app" className="underline">返回工作区</a>
        <a href={kind === 'privacy' ? '/terms' : '/privacy'} className="underline">{kind === 'privacy' ? '服务协议' : '隐私政策'}</a>
      </nav>
      <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-slate-900">{title}</h1>
      <p className="mt-3 mb-8 text-sm text-slate-500">更新日期：2026 年 12 月 11 日</p>
      {kind === 'privacy' ? <div className="space-y-6">
        <section><h2 className="text-lg font-bold text-slate-900">我们处理哪些数据</h2>
          <p>青藤学情 AI 用于整理学生课后反馈。您填写的学生姓名、年级、学科、课时、家长备注、题目图片、课堂观察与生成报告，以及工作室名称等设置，构成您的教学工作区。请仅录入教学所必需的信息，优先使用化名，避免上传身份证件、住址等无关敏感信息。</p>
          <p>录入未成年人资料前，请确认您已取得所需的监护人授权，并向其说明用途。请勿上传没有使用权限的个人资料或作品。</p></section>
        <section><h2 className="text-lg font-bold text-slate-900">本地存储与云端同步</h2>
          <p>默认工作区保存在当前浏览器 localStorage 中。清除浏览器数据不会自动删除云端副本，也可能导致未备份的本地资料丢失。配置激活码后，工作区会同步至服务端；相同激活码可读取同一云端工作区，请把它当作访问凭证保管。</p>
          <p>自定义 API Key 保存在当前浏览器，用于向您指定的接口直接发送请求；云端同步会排除该 Key。JSON 导出也排除 API Key 和激活码。服务端会记录激活码使用量及免费体验的浏览器标识，用于控制服务额度。</p></section>
        <section><h2 className="text-lg font-bold text-slate-900">AI 分析和第三方服务</h2>
          <p>点击生成时，题目、图片、学生姓名与年级、学科、四维评分及您输入的课堂观察会发送到服务端；配置实时模型时，必要内容会转发给所配置的模型提供方。使用自定义 API 时，这些内容直接发送到您指定的接口，其数据处理规则由相应提供方决定。</p>
          <p>未连接实时模型时，界面会标明本地样例演示。网页语音录入由浏览器的语音服务完成，可能涉及浏览器提供方处理音频；您也可以直接输入文字。复制、下载或发给家长的资料由您决定分享对象。</p></section>
        <section><h2 className="text-lg font-bold text-slate-900">查询、导出、更正与删除</h2>
          <p>您可在工作区查看、更正资料，通过“数据存储与备份管理”随时导出 JSON，并下载报告长图或通过浏览器打印为 PDF。导入备份会替换当前工作区，已开启同步时也会更新云端内容。</p>
          <p>删除本地副本可在完成备份后清除本站浏览器数据。申请删除云端工作区或处理其他数据问题，请通过下方官方联系方式提交请求并验证工作区归属；处理结果由客服确认。请勿在公开渠道发送激活码或学生资料。</p></section>
        <section><h2 className="text-lg font-bold text-slate-900">联系我们与政策更新</h2>
          <p>隐私问题、监护人请求和云端数据处理申请，请通过<a href="#support-contact" className="underline text-emerald-800">下方官方联系方式</a>联系客服。本页会标明政策更新日期，涉及服务范围或数据用途的变化请在继续使用前阅读。</p></section>
      </div> : <div className="space-y-6">
        <section><h2 className="text-lg font-bold text-slate-900">服务内容与使用责任</h2>
          <p>青藤学情 AI 为老师提供课后错题整理、反馈编辑、学生课时管理和报告导出。AI 生成可能存在错误，发给家长或用于课堂前请核对题目、答案、学生表现与个人信息；样例不代表真实课堂记录，也不承诺分数或续费结果。</p>
          <p>请确保您有权处理上传的资料，不得侵害他人权益或滥用接口。品牌抬头、点评、分享卡和二维码由您自行编辑并负责确认。</p></section>
        <section><h2 className="text-lg font-bold text-slate-900">套餐、开通与合理使用</h2>
          <p>免费体验版支持 3 名学生和 10 次 AI 体验；首月体验卡 ¥19.9 支持 50 名学生；个人小班年费版 ¥599 支持 50 名学生；小型机构工作室版 ¥1999 支持 100+ 名学生（上限 200 名）。年费版按年订阅；体验卡升级年费时可抵扣 ¥19.9。</p>
          <p>在套餐面板选择方案后，复制订单消息并联系官方确认付款、服务起止时间和交付方式。收到激活码后输入兑换框开通。选择套餐本身不产生扣款，不会自动续费。激活码仅供授权工作区使用，不应公开传播。</p>
          <p>付费服务面向正常日常教学，遵循合理使用原则。系统保留服务额度及异常使用控制；如提示额度不足，请联系官方核实与续额。自动批量调用、转售接口等不属于日常教学使用范围。实时 AI 是否可用以工作区状态及实际接口响应为准。</p></section>
        <section><h2 className="text-lg font-bold text-slate-900">退款规则</h2>
          <p>开通 7 日内未正式使用可全额退。正式使用指将已开通服务用于实际教学，例如生成并使用真实学生的课后反馈；仅查看套餐或演示预览不属于正式使用。</p>
          <p>申请时请向官方客服提供订单信息与开通时间，说明使用情况。客服核验后确认退款办理与进度；到账时间取决于原支付渠道。其他退款情形请联系官方按实际订单情况处理；本说明不排除依法享有的权利。</p></section>
        <section><h2 className="text-lg font-bold text-slate-900">发票说明</h2>
          <p>支持开具电子普通发票。付款后可通过官方客服提交订单号、发票抬头、必要的税务信息及接收方式；客服确认开票内容与交付进度。请勿将开票资料填入学生备注。</p></section>
        <section><h2 className="text-lg font-bold text-slate-900">数据所有权、备份与导出</h2>
          <p>您录入的教学资料由您管理，支持随时导出 JSON/长图/PDF。JSON 适合备份与恢复工作区，长图与 PDF 适合分享及归档。PDF 使用浏览器“打印—另存为 PDF”生成。</p>
          <p>本地存储依赖当前浏览器，建议定期下载备份。云端同步使用激活码作为访问凭证，请妥善保管。资料更正、删除与第三方处理规则详见 <a href="/privacy" className="underline text-emerald-800">隐私保护政策</a>。</p></section>
        <section><h2 className="text-lg font-bold text-slate-900">服务支持与争议沟通</h2>
          <p>开通、退款、发票、服务中断或数据问题，请通过<a href="#support-contact" className="underline text-emerald-800">下方官方联系方式</a>联系客服，并保留订单及问题记录。我们会结合订单情况沟通处理，不以本说明限制用户依法享有的权利。</p></section>
      </div>}
      <section id="support-contact" className="mt-8 border-t border-stone-200 pt-4">
        <h2 className="text-lg font-bold text-slate-900">官方联系方式</h2>
        <SupportContact health={health} />
      </section>
    </main>
  </div>;
}
