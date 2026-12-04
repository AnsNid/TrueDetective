import React, { useState, useEffect } from 'react';
import {
  FileText,
  Image,
  Video,
  Mic,
  CheckCircle2,
  Clock,
  ArrowRight,
  Info,
  Check,
  Link as LinkIcon,
} from 'lucide-react';
import { api } from '../../api/client';
import type { AuthenticatedUser } from '../LoginPage';
import { hasPerm } from '../../auth/permissions';
import { useConfirm } from '../ConfirmDialog';
import { OverflowText } from '../OverflowText';

interface CluesViewProps {
  onSuccessSubmit?: (caseId: string, caseTitle: string) => void;
  currentUser?: AuthenticatedUser | null;
}

export const CluesView: React.FC<CluesViewProps> = ({ onSuccessSubmit, currentUser }) => {
  const confirm = useConfirm();
  const [clueType, setClueType] = useState<'text' | 'image' | 'video' | 'audio'>('text');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [translation, setTranslation] = useState('');
  const [platform, setPlatform] = useState('');
  const [account, setAccount] = useState('');
  const [publishTime, setPublishTime] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [priority, setPriority] = useState('中 (常规核查)');
  const [assignee, setAssignee] = useState('');
  const [relatedCase, setRelatedCase] = useState('未关联');
  const [isDraftSaved, setIsDraftSaved] = useState(false);
  const [submittedToast, setSubmittedToast] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  // 图片上传与识图(素材库 aid + 预览 + 多模态识别结果)
  const [imageAid, setImageAid] = useState(0);
  const [imageFileName, setImageFileName] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [isRecognizing, setIsRecognizing] = useState(false);
  const [recognizeError, setRecognizeError] = useState<string | null>(null);
  const [recognizeInfo, setRecognizeInfo] = useState<{ suspected: string; scene: string; model: string } | null>(null);
  // 网页读取(直连 + Tavily Extract 兜底)
  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  const [fetchUrlError, setFetchUrlError] = useState<string | null>(null);
  const [members, setMembers] = useState<{ name: string; role: string; load: number }[]>([]);
  const [recentCases, setRecentCases] = useState<{ id: string; title: string }[]>([]);
  const [recentClues, setRecentClues] = useState<
    { clueNo: string; title: string; submittedBy: string }[]
  >([]);
  const [submitterLabel, setSubmitterLabel] = useState('当前登录账号');

  const draftKey = `detective-clue-draft:${currentUser?.uid ?? 'anonymous'}`;

  // 草稿:本地暂存(标题/内容/译文等),提交成功后清除
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft.title) setTitle(draft.title);
        if (draft.content) setContent(draft.content);
        if (draft.translation) setTranslation(draft.translation);
        if (draft.platform) setPlatform(draft.platform);
        if (draft.account) setAccount(draft.account);
        if (draft.sourceUrl) setSourceUrl(draft.sourceUrl);
        if (draft.imageUrl) setImageUrl(draft.imageUrl);
        if (draft.imageAid) setImageAid(draft.imageAid);
        if (draft.imageFileName) setImageFileName(draft.imageFileName);
        if (draft.clueType === 'image') setClueType('image');
        if (draft.priority) setPriority(draft.priority);
        if (draft.savedAt) setDraftSavedAt(draft.savedAt);
      }
    } catch {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  // 工作室体系:负责人候选取后端成员与实时负载;教学体系负责人固定为本人,不拉取成员列表
  const canAssign = hasPerm(currentUser?.permissions, 'users.view');
  useEffect(() => {
    if (canAssign) {
      api.users().then((res) => {
        if (res.code === 200 && res.data?.list) {
          const list = res.data.list.map((m: any) => ({
            name: m.name,
            role: m.roleLabel || m.role,
            load: m.load ?? 0,
          }));
          setMembers(list);
          // 默认指派给在办最少的成员
          const verifiers = list
            .filter((m) => m.role === '成员')
            .sort((a, b) => a.load - b.load);
          const pick = verifiers[0] ?? list[0];
          if (pick) setAssignee(pick.name);
        }
      });
    }
    api.getUserInfo().then((res) => {
      if (res.code === 200 && res.data) {
        setSubmitterLabel(`${res.data.nickname || res.data.username} (${res.data.roleLabel || '成员'})`);
      }
    });
    api.tasks({ pageSize: 10 }).then((res) => {
      if (res.code === 200 && res.data?.list) {
        setRecentCases(res.data.list.slice(0, 8).map((t) => ({ id: t.id, title: t.title })));
      }
    });
    api.clues(3).then((res) => {
      if (res.code === 200 && res.data?.list) {
        setRecentClues(
          res.data.list.map((c: any) => ({
            clueNo: c.clueNo,
            title: c.title,
            submittedBy: c.submittedBy,
          }))
        );
      }
    });
  }, []);

  const originalText = content.trim();
  const handleTranslateLLM = async () => {
    if (!originalText || isTranslating) return;
    setIsTranslating(true);
    setTranslateError(null);
    try {
      const res = await api.translate(originalText);
      if (res.code === 200 && res.data?.text) {
        setTranslation(res.data.text);
      } else {
        setTranslateError(res.message || '翻译不可用(LLM 未配置或调用失败)');
      }
    } finally {
      setIsTranslating(false);
    }
  };

  /** 平台猜测:按来源域名映射常见平台(读取网页成功后自动填充,可手改) */
  const guessPlatform = (url: string): string => {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
      const map: Record<string, string> = {
        'x.com': 'X(Twitter)', 'twitter.com': 'X(Twitter)', 'facebook.com': 'Facebook',
        'instagram.com': 'Instagram', 'youtube.com': 'YouTube', 'youtu.be': 'YouTube',
        'tiktok.com': 'TikTok', 'reddit.com': 'Reddit', 'telegram.org': 'Telegram',
        't.me': 'Telegram', 'medium.com': 'Medium', 'substack.com': 'Substack',
      };
      if (map[host]) return map[host];
      const base = host.split('.')[0];
      return base ? base.charAt(0).toUpperCase() + base.slice(1) : '';
    } catch {
      return '';
    }
  };

  const handleFetchUrl = async () => {
    const url = sourceUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      setFetchUrlError('请先在「原始链接」填写 http/https 网址');
      return;
    }
    if (isFetchingUrl) return;
    setIsFetchingUrl(true);
    setFetchUrlError(null);
    try {
      const res = await api.fetchUrl(url);
      if (res.code === 200) {
        if (res.data?.content) {
          if (content.trim() && content.trim() !== res.data.content) {
            const overwrite = await confirm({
              title: '覆盖原文内容',
              message: '原文内容已有填写,是否用网页正文覆盖？当前填写的原文将丢失。',
              danger: true,
              confirmText: '覆盖',
            });
            if (!overwrite) return;
          }
          setContent(res.data.content);
        }
        if (res.data?.title) {
          if (!title.trim()) {
            setTitle(res.data.title.slice(0, 100));
          }
        }
        if (!platform.trim()) {
          const guess = guessPlatform(url);
          if (guess) setPlatform(guess);
        }
      } else {
        setFetchUrlError(res.message || '网页读取失败,请稍后重试或手动粘贴正文');
      }
    } finally {
      setIsFetchingUrl(false);
    }
  };

  const handleUploadImage = async (file: File) => {
    if (isUploading) return;
    if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
      setRecognizeError('仅支持 jpg/png/webp/gif 图片');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setRecognizeError('图片大小需在 10MB 以内');
      return;
    }
    setIsUploading(true);
    setRecognizeError(null);
    setRecognizeInfo(null);
    try {
      const res = await api.uploadImage(file);
      if (res.code === 200 && res.data?.aid) {
        setImageAid(res.data.aid);
        setImageUrl(res.data.url || '');
        setImageFileName(file.name);
      } else {
        setRecognizeError(res.message || '图片上传失败');
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleRecognizeImage = async () => {
    if (imageAid <= 0) {
      setRecognizeError('请先上传图片');
      return;
    }
    if (isRecognizing) return;
    setIsRecognizing(true);
    setRecognizeError(null);
    try {
      const res = await api.recognizeImage(imageAid, title.trim());
      if (res.code === 200 && res.data) {
        const d = res.data;
        if (d.text_in_image && (!content.trim() || (await confirm({
          title: '覆盖原文内容',
          message: '原文内容已有填写,是否用识别出的图内文字覆盖？当前填写的原文将丢失。',
          danger: true,
          confirmText: '覆盖',
        })))) {
          setContent(d.text_in_image);
        }
        if (!title.trim() && d.suggested_title) {
          setTitle(d.suggested_title.slice(0, 100));
        }
        setRecognizeInfo({ suspected: d.suspected, scene: d.scene_description, model: d.model });
      } else {
        setRecognizeError(res.message || '识图失败(多模态模型不可用或调用失败)');
      }
    } finally {
      setIsRecognizing(false);
    }
  };

  const SUSPECTED_LABELS: Record<string, string> = {
    real_scene: '真实现场',
    ai_generated: '疑似AI生成',
    ps_edited: '疑似篡改',
    old_image_reuse: '疑似旧图新用',
    unclear: '无法判断',
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (clueType === 'video' || clueType === 'audio') {
      setSubmitError('视频/音频上传尚未接入,请先粘贴转写文本并以文本类型提交');
      return;
    }
    if (clueType === 'image' && imageAid <= 0 && !imageUrl.trim()) {
      setSubmitError('图片核查需要先上传图片(或填写图片公开链接)');
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await api.createClue({
        title: title.trim(),
        content: content.trim(),
        translation: translation.trim(),
        clueType,
        platform: platform.trim(),
        account: account.trim(),
        publishTime: publishTime.trim(),
        sourceUrl: sourceUrl.trim(),
        imageUrl: imageUrl.trim(),
        imageAid: clueType === 'image' ? imageAid : 0,
        priority,
        assignee,
        relatedCase,
      });
      if (res.code === 200 && res.data?.caseNo) {
        // 成功才提示(避免提交期间/失败瞬间闪现"提交成功")
        setSubmittedToast(true);
        localStorage.removeItem(draftKey);
        setDraftSavedAt(null);
        if (onSuccessSubmit) {
          onSuccessSubmit(res.data.caseNo, title.trim());
        }
        setTimeout(() => setSubmittedToast(false), 3500);
      } else {
        setSubmitError(res.message || '线索提交失败,请稍后重试');
        setSubmittedToast(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveDraft = () => {
    const savedAt = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    localStorage.setItem(
      draftKey,
      JSON.stringify({ title, content, translation, platform, account, sourceUrl, imageUrl, imageAid, imageFileName, clueType, priority, savedAt })
    );
    setDraftSavedAt(savedAt);
    setIsDraftSaved(true);
    setTimeout(() => setIsDraftSaved(false), 2500);
  };

  return (
    <div className="space-y-4">
      {/* Toast notifications */}
      {submittedToast && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs rounded-lg flex items-center justify-between shadow-sm">
          <span>✓ 线索提交成功！已自动创建核查任务，可在案件详情查看核查进度。</span>
          <button
            onClick={() => setSubmittedToast(false)}
            className="text-emerald-800 font-semibold underline cursor-pointer"
          >
            知道了
          </button>
        </div>
      )}
      {submitError && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg flex items-center justify-between shadow-sm">
          <span>⚠ {submitError}</span>
          <button
            onClick={() => setSubmitError(null)}
            className="text-red-800 font-semibold underline cursor-pointer"
          >
            知道了
          </button>
        </div>
      )}
      {isDraftSaved && (
        <div className="p-3 bg-blue-50 border border-blue-200 text-blue-700 text-xs rounded-lg flex items-center justify-between shadow-sm">
          <span>✓ 草稿已保存至本地工作台</span>
          <button
            onClick={() => setIsDraftSaved(false)}
            className="text-blue-800 font-semibold underline cursor-pointer"
          >
            关闭
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[18px] sm:text-[20px] font-extrabold text-[#0F172A] tracking-tight leading-tight">
            线索中心 · 新建线索
          </h1>
          <p className="text-[11px] text-slate-400 mt-0.5">
            提交需要核查的海外涉华信息，系统将自动创建核查任务并推进 9 环节流程
          </p>
        </div>
        <div className="text-right text-[11px] text-slate-400">
          <span>{draftSavedAt ? `草稿保存于 ${draftSavedAt} · 本地暂存` : '草稿未保存'}</span>
          <span className="ml-2 text-slate-500">提交后由价值初筛环节自动分级</span>
        </div>
      </div>

      {/* 2-Column Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* Left Form Card (8 cols) */}
        <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-[13px] font-bold text-[#0F172A] flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]"></span>
              线索信息
            </h2>
            <span className="text-[11px] text-slate-400">带 * 为必填项 · 提交后不可修改原文</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-[12px]">
            {/* Title */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                线索标题 <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-[12px] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                placeholder="请输入涉华核查线索标题"
              />
            </div>

            {/* Clue Type */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                核查类型 <span className="text-rose-500">*</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {/* Text */}
                <div
                  onClick={() => setClueType('text')}
                  className={`p-2.5 rounded-lg border cursor-pointer transition-all relative ${
                    clueType === 'text'
                      ? 'border-[#2563EB] bg-blue-50/40 text-blue-900 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5 font-bold text-[12px]">
                      <FileText className="w-3.5 h-3.5 text-blue-600" />
                      文本核查
                    </div>
                    {clueType === 'text' && (
                      <span className="w-4 h-4 rounded-full bg-[#2563EB] text-white flex items-center justify-center text-[10px]">
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 leading-snug">文字 / 链接 / 文字截图</div>
                </div>

                {/* Image */}
                <div
                  onClick={() => setClueType('image')}
                  title="上传图片后自动识图,识别文字照常走核查流程"
                  className={`p-2.5 rounded-lg border cursor-pointer transition-all relative ${
                    clueType === 'image'
                      ? 'border-[#2563EB] bg-blue-50/40 text-blue-900 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5 font-bold text-[12px]">
                      <Image className="w-3.5 h-3.5 text-indigo-600" />
                      图片核查
                    </div>
                    {clueType === 'image' && (
                      <span className="w-4 h-4 rounded-full bg-[#2563EB] text-white flex items-center justify-center text-[10px]">
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 leading-snug">上传识图 · 图像溯源</div>
                </div>

                {/* Video */}
                <div
                  aria-disabled="true"
                  title="请粘贴转写文本并使用文本核查"
                  className={`p-2.5 rounded-lg border cursor-pointer transition-all relative ${
                    clueType === 'video'
                      ? 'border-[#2563EB] bg-blue-50/40 text-blue-900 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5 font-bold text-[12px]">
                      <Video className="w-3.5 h-3.5 text-sky-600" />
                      视频
                    </div>
                    {clueType === 'video' && (
                      <span className="w-4 h-4 rounded-full bg-[#2563EB] text-white flex items-center justify-center text-[10px]">
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 leading-snug">转写后走文字流程</div>
                </div>

                {/* Audio */}
                <div
                  aria-disabled="true"
                  title="请粘贴转写文本并使用文本核查"
                  className={`p-2.5 rounded-lg border cursor-pointer transition-all relative ${
                    clueType === 'audio'
                      ? 'border-[#2563EB] bg-blue-50/40 text-blue-900 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5 font-bold text-[12px]">
                      <Mic className="w-3.5 h-3.5 text-violet-600" />
                      音频
                    </div>
                    {clueType === 'audio' && (
                      <span className="w-4 h-4 rounded-full bg-[#2563EB] text-white flex items-center justify-center text-[10px]">
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 leading-snug">转写后走文字流程</div>
                </div>
              </div>
            </div>

            {/* 图片上传与识图(图片核查类型) */}
            {clueType === 'image' && (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                    <Image className="w-3.5 h-3.5 text-indigo-600" />
                    上传图片 <span className="text-rose-500">*</span>
                    <span className="font-normal text-slate-400">(jpg/png/webp/gif,≤10MB,走素材库)</span>
                  </label>
                  {imageAid > 0 && (
                    <span className="text-[10px] text-emerald-600 font-medium">已上传 · aid {imageAid}</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-blue-400 text-[11.5px] font-semibold text-slate-700 cursor-pointer transition-colors shadow-xs">
                    {imageAid > 0 ? '重新选择图片' : '选择图片'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void handleUploadImage(file);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleRecognizeImage}
                    disabled={isRecognizing || isUploading || imageAid <= 0}
                    className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11.5px] font-semibold cursor-pointer transition-colors shadow-xs"
                  >
                    {isRecognizing ? '识图中(LLM 调用,约 10-30 秒)…' : '识别图中信息(多模态)'}
                  </button>
                  {imageFileName && (
                    <OverflowText text={imageFileName} className="min-w-0 text-[10.5px] text-slate-500 truncate max-w-[220px]" />
                  )}
                </div>
                {isUploading && <div className="text-[10.5px] text-blue-600">图片上传中…</div>}
                {recognizeError && <div className="text-[10.5px] text-amber-600">⚠ {recognizeError}</div>}
                {recognizeInfo && (
                  <div className="text-[10.5px] text-slate-600 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 space-y-1">
                    <div>
                      初判: <span className="font-semibold text-indigo-700">{SUSPECTED_LABELS[recognizeInfo.suspected] ?? recognizeInfo.suspected}</span>
                      {recognizeInfo.scene ? <span className="text-slate-400"> · {recognizeInfo.scene}</span> : null}
                    </div>
                    <div className="text-slate-400">识别文字已填入「原文内容」(可编辑),提交后环节 3-7 照常执行 · 模型 {recognizeInfo.model}</div>
                  </div>
                )}
                {imageAid > 0 && imageUrl && (
                  <img
                    src={imageUrl}
                    alt="线索图片预览"
                    className="max-h-44 rounded-lg border border-slate-200 bg-white object-contain"
                    loading="lazy"
                  />
                )}
              </div>
            )}

            {/* Original Content */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-slate-700">
                  原文内容 (外文原文、识别文字或转写文本) <span className="text-rose-500">*</span>
                </label>
                <span className="text-[10px] text-slate-500">视频/音频请先粘贴转写文本;图片可点上方「识别图中信息」自动填入</span>
              </div>
              <textarea
                rows={3}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-[12px] leading-relaxed focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                placeholder="粘贴待核查的外文原文或音视频转写文本,系统将自动拆解事实主张..."
              />

              <div className="text-[10px] text-slate-400 mt-1">
                粘贴外文原文或音视频转写文本；原始出处链接可与正文一起提交
              </div>
            </div>

            {/* Translation & Image Link */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-700">
                    中文翻译 <span className="text-slate-400 font-normal">(可留空)</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleTranslateLLM}
                    disabled={!originalText || isTranslating}
                    aria-describedby={!originalText ? 'clue-translation-source-hint' : undefined}
                    className="text-[10.5px] text-[#2563EB] enabled:hover:text-blue-800 font-semibold cursor-pointer underline flex items-center gap-1 disabled:text-slate-400 disabled:no-underline disabled:cursor-not-allowed"
                  >
                    {isTranslating ? '正在翻译(LLM 调用中,约 10 秒)…' : '调用 LLM 翻译成中文'}
                  </button>
                </div>
                {!originalText ? (
                  <div id="clue-translation-source-hint" className="text-[10.5px] text-slate-500">请先填写待核查原文</div>
                ) : translateError && (
                  <div className="text-[10.5px] text-amber-600">⚠ {translateError}</div>
                )}
                <input
                  type="text"
                  value={translation}
                  onChange={(e) => setTranslation(e.target.value)}
                  placeholder="(留空时自动翻译)"
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {clueType === 'image' ? '图片地址(上传后自动填充,可手填公网链接)' : '图片公开链接'} <span className="text-slate-400 font-normal">(随线索保存{clueType === 'text' ? ',文本线索仅存链接' : ''})</span>
                </label>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://...（图片核查以上传为准;手填公网链接也可用于识图）"
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                />
              </div>
            </div>

            {/* Platform, Account, Time */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  来源平台
                </label>
                <input
                  type="text"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  来源账号
                </label>
                <input
                  type="text"
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  发布时间
                </label>
                <input
                  type="text"
                  value={publishTime}
                  onChange={(e) => setPublishTime(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                />
              </div>
            </div>

            {/* Original Link & Submitter */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-700">原始链接</label>
                  <button
                    type="button"
                    onClick={handleFetchUrl}
                    disabled={isFetchingUrl}
                    className="text-[10.5px] text-[#2563EB] hover:text-blue-800 font-semibold cursor-pointer underline flex items-center gap-1"
                  >
                    {isFetchingUrl ? '读取中(直连,超时自动换 Tavily)…' : '读取网页标题/正文'}
                  </button>
                </div>
                {fetchUrlError && (
                  <div className="text-[10.5px] text-amber-600 mb-1">⚠ {fetchUrlError}</div>
                )}
                <input
                  type="text"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://...（填写后可一键读取标题与正文）"
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  提交人 <span className="text-slate-400 font-normal">(服务端身份)</span>
                </label>
                <input
                  type="text"
                  value={submitterLabel}
                  disabled
                  className="w-full px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-lg text-slate-500 text-[11.5px] cursor-not-allowed"
                />
              </div>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-700">
              图片核查已支持上传与多模态识图(识别文字自动填入原文,环节 3-7 照常执行);视频/音频上传及反向搜图尚未接入,请先粘贴转写文本。媒体材料不会被静默丢弃。
            </div>

            {/* Priority, Assignee, Related Case */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  建议优先级 <span className="text-slate-400 font-normal">系统预判，可调整</span>
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                >
                  <option value="高 (涉人权组织指控)">高 (涉人权组织指控)</option>
                  <option value="中">中</option>
                  <option value="低">低</option>
                </select>
              </div>
              {canAssign ? (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  指派核查员 <span className="text-slate-400 font-normal">附实时在办负载</span>
                </label>
                <select
                  value={assignee}
                  onChange={(e) => setAssignee(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                >
                  {members.length === 0 && <option value="">(加载中…)</option>}
                  {members.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name}({m.role}) · 当前 {m.load} 件在办
                    </option>
                  ))}
                </select>
              </div>
              ) : (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  任务负责人 <span className="text-slate-400 font-normal">教学实训</span>
                </label>
                <div className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-500 text-[11.5px]">
                  自动指派给本人(教学体系任务)
                </div>
              </div>
              )}
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  关联案件 <span className="text-slate-400 font-normal">可留空</span>
                </label>
                <select
                  value={relatedCase}
                  onChange={(e) => setRelatedCase(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white"
                >
                  <option value="未关联">未关联</option>
                  {recentCases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} · {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Auto Execute steps pills */}
            <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
              <div className="text-[11px] font-bold text-slate-700 mb-2">提交后自动执行</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-600">
                <div className="flex items-center gap-1.5 bg-white p-2 rounded border border-slate-200/70">
                  <span className="w-4 h-4 rounded-full bg-blue-100 text-blue-600 font-bold flex items-center justify-center text-[10px] shrink-0">
                    1
                  </span>
                  <span>拆解主张，生成检索关键词</span>
                </div>
                <div className="flex items-center gap-1.5 bg-white p-2 rounded border border-slate-200/70">
                  <span className="w-4 h-4 rounded-full bg-blue-100 text-blue-600 font-bold flex items-center justify-center text-[10px] shrink-0">
                    2
                  </span>
                  <span>中英文多语种检索，回填候选证据</span>
                </div>
                <div className="flex items-center gap-1.5 bg-white p-2 rounded border border-slate-200/70">
                  <span className="w-4 h-4 rounded-full bg-blue-100 text-blue-600 font-bold flex items-center justify-center text-[10px] shrink-0">
                    3
                  </span>
                  <span>进入 9 环节流程，等待人工推进</span>
                </div>
              </div>
            </div>

            {/* Pre-submit checks:只展示当前表单真实状态 */}
            <div className="bg-slate-50 rounded-lg p-2.5 border border-slate-200/80">
              <div className="text-[11px] font-bold text-slate-700 mb-1.5">提交前自检</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[10.5px] text-slate-600">
                {[
                  [!!content.trim(), '原文或转写文本已填写'],
                  [!!sourceUrl.trim(), '已填写原始链接'],
                  [!!platform.trim() && !!publishTime.trim(), '已填写来源平台与发布时间'],
                ].map(([ok, label]) => (
                  <div key={String(label)} className={`flex items-center gap-1 ${ok ? 'text-emerald-700' : 'text-slate-400'}`}>
                    {ok ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Clock className="w-3.5 h-3.5" />}
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent similar clues (来自最近提交的真实线索) */}
            <div className="border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-slate-700">最近提交的线索</span>
                <span className="text-[10px] text-slate-400">可对照避免重复提交</span>
              </div>
              <div className="space-y-1.5">
                {recentClues.length === 0 ? (
                  <div className="text-[11px] text-slate-400 py-1.5">暂无最近线索记录</div>
                ) : (
                  recentClues.map((c) => (
                    <div
                      key={c.clueNo}
                      className="flex items-center justify-between p-2 bg-slate-50 hover:bg-slate-100/70 rounded text-[11px] transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-slate-400 tabular-nums shrink-0">{c.clueNo}</span>
                        <OverflowText text={c.title} className="min-w-0 text-slate-700 font-medium truncate" />
                      </div>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200 shrink-0 ml-2">
                        {c.submittedBy}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-[#2563EB] hover:bg-blue-700 disabled:bg-blue-400 text-white font-medium rounded-lg text-[12px] shadow-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {submitting ? '正在创建核查任务…' : '提交线索，创建核查任务'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 font-medium border border-slate-300 rounded-lg text-[12px] transition-colors cursor-pointer"
                >
                  存为草稿
                </button>
              </div>
              <div className="text-[10px] text-slate-400">
                提交即视为同意《核查工作规范》，证据不足禁止强下结论
              </div>
            </div>
          </form>
        </div>

        {/* Right Sidebar Columns (4 cols) */}
        <div className="lg:col-span-4 space-y-3">
          {/* Card 1: 核查类型说明 */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-[12.5px] font-bold text-[#0F172A] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]"></span>
                核查类型说明
              </h3>
              <span className="text-[10px] text-slate-400">4 类</span>
            </div>
            <div className="space-y-2.5 text-[11px]">
              <div className="flex items-start gap-2.5">
                <div className="w-6 h-6 rounded bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                  文
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-800">文本核查</span>
                    <span className="px-1 py-0.2 rounded bg-blue-50 text-blue-600 text-[9px] font-medium border border-blue-100">
                      默认
                    </span>
                  </div>
                  <p className="text-slate-500 text-[10.5px] mt-0.5">主张拆解 + 多语种检索，最常用</p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <div className="w-6 h-6 rounded bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                  图
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-800">图片真实性核查</span>
                    <span className="px-1 py-0.2 rounded bg-indigo-50 text-indigo-600 text-[9px] font-medium border border-indigo-100">
                      溯源
                    </span>
                  </div>
                  <p className="text-slate-500 text-[10.5px] mt-0.5">反向搜图比对最早出现时间</p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <div className="w-6 h-6 rounded bg-sky-50 text-sky-600 flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                  视
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-800">视频核查</span>
                    <span className="px-1 py-0.2 rounded bg-sky-50 text-sky-600 text-[9px] font-medium border border-sky-100">
                      转写
                    </span>
                  </div>
                  <p className="text-slate-500 text-[10.5px] mt-0.5">先转写为文字，再走文字流程</p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <div className="w-6 h-6 rounded bg-violet-50 text-violet-600 flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                  音
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-800">音频核查</span>
                    <span className="px-1 py-0.2 rounded bg-violet-50 text-violet-600 text-[9px] font-medium border border-violet-100">
                      转写
                    </span>
                  </div>
                  <p className="text-slate-500 text-[10.5px] mt-0.5">保留原声时间轴，附转写稿</p>
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: 9 环节流程 */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-[12.5px] font-bold text-[#0F172A] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]"></span>
                9 环节流程
              </h3>
              <span className="text-[10px] text-slate-400">预计 18 小时</span>
            </div>

            <div className="relative pl-3.5 border-l-2 border-slate-200 space-y-3 text-[11px]">
              {/* Step 1 */}
              <div className="relative">
                <div className="absolute -left-[19px] top-1 w-2.5 h-2.5 rounded-full bg-blue-600 ring-4 ring-blue-50"></div>
                <div className="font-bold text-slate-800 flex items-center justify-between">
                  <span>线索接收</span>
                  <span className="text-[10px] text-blue-600 font-normal">已提交 · 09:41</span>
                </div>
              </div>

              {/* Step 2 */}
              <div className="relative">
                <div className="absolute -left-[19px] top-1 w-2.5 h-2.5 rounded-full bg-amber-500 ring-4 ring-amber-50"></div>
                <div className="font-bold text-slate-800">价值初筛</div>
                <p className="text-[10px] text-slate-500">自动分级: 涉华指控类 · 优先级 中</p>
              </div>

              {/* Step 3 */}
              <div className="relative">
                <div className="absolute -left-[19px] top-1 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="font-bold text-slate-700">主张拆解</div>
                <p className="text-[10px] text-slate-400">拆出可核查断言，区分事实层与指控层</p>
              </div>

              {/* Step 4 */}
              <div className="relative">
                <div className="absolute -left-[19px] top-1 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="font-bold text-slate-700">多语种检索</div>
                <p className="text-[10px] text-slate-400">中英文关键词分别列，转载不计独立证据</p>
              </div>

              {/* Step 5 */}
              <div className="relative">
                <div className="absolute -left-[19px] top-1 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="font-bold text-slate-700">出处追溯</div>
                <p className="text-[10px] text-slate-400">定位原始出处与最早发布时间</p>
              </div>

              {/* Step 6 */}
              <div className="relative">
                <div className="absolute -left-[19px] top-1 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="font-bold text-slate-700">交叉验证</div>
                <p className="text-[10px] text-slate-400">独立信源互证，主动检索反驳证据</p>
              </div>

              {/* Step 7 */}
              <div className="relative">
                <div className="absolute -left-[19px] top-1 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="font-bold text-slate-700">信源评价</div>
                <p className="text-[10px] text-slate-400">六维评分: 接近度 / 专业性 / 透明度...</p>
              </div>

              {/* Step 8 */}
              <div className="relative">
                <div className="absolute -left-[19px] top-1 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="font-bold text-slate-700">报告生成</div>
                <p className="text-[10px] text-slate-400">结论 + 证据链 + 置信度</p>
              </div>

              {/* Step 9 */}
              <div className="relative">
                <div className="absolute -left-[19px] top-1 w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="font-bold text-slate-700">人工审核</div>
                <p className="text-[10px] text-slate-400">审核员终审定论，AI 不直接判定真假</p>
              </div>
            </div>
          </div>

          {/* Card 3: 提交须知 */}
          <div className="bg-blue-50/50 border border-blue-100 rounded-xl p-3.5 text-[11px] space-y-1.5">
            <div className="font-bold text-blue-900 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-blue-600" />
              提交须知
            </div>
            <p className="text-slate-600 leading-relaxed text-[10.5px]">
              证据链不足时输出“尚待核实 / 无法核查”；官方文件只支持事实层，不能单独支撑指控拉层；外媒定性表述须作为独立核查主线。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
