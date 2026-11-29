import React, { useState } from 'react';
import { BellRing, Send } from 'lucide-react';
import { marketplaceTelegram, Profile } from '../services/marketplaceAuth';

// Nút tùy chọn "Nhận thông báo qua Telegram": mở bot với mã liên kết 1 lần, bấm Start là xong
export const TelegramNotifyCard: React.FC<{ profile: Profile; onChanged: () => void }> = ({ profile, onChanged }) => {
  const [busy, setBusy] = useState(false);
  // Đường dẫn mở bot; người dùng tự bấm (mở cửa sổ sau khi chờ máy chủ dễ bị chặn trên điện thoại)
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const linked = !!profile.telegram_chat_id;
  const what = profile.kind === 'CARRIER' ? 'khi chủ hàng chọn xe của bạn' : 'khi có xe muốn nhận đơn của bạn';

  const link = async () => {
    setBusy(true);
    setError(null);
    const r = await marketplaceTelegram({ action: 'link' });
    setBusy(false);
    if (!r.ok || !r.url) return setError(r.error || 'Chưa bật được, thử lại sau');
    setUrl(r.url);
  };

  const unlink = async () => {
    setBusy(true);
    await marketplaceTelegram({ action: 'unlink' });
    setBusy(false);
    onChanged();
  };

  if (linked) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
        <BellRing className="w-4 h-4 text-sky-600 shrink-0" />
        <span className="flex-1">Đã bật thông báo Telegram {what}.</span>
        <button type="button" disabled={busy} onClick={unlink} className="font-bold text-slate-500 hover:text-rose-600">
          Tắt
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50/60 px-3 py-2.5 space-y-2 text-xs text-sky-900">
      <div className="flex items-start gap-2">
        <Send className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <span>
          Không muốn bỏ lỡ? Nhận tin Telegram {what}. <span className="text-sky-700/70">(Tùy chọn)</span>
        </span>
      </div>
      {error && <div className="font-semibold text-rose-700">{error}</div>}
      {url ? (
        <div className="space-y-2">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-bold text-center"
          >
            Mở Telegram
          </a>
          <div className="flex flex-wrap items-center gap-2">
            <span>Trong Telegram bấm <b>Start</b> (Bắt đầu), rồi quay lại đây.</span>
            <button type="button" onClick={onChanged} className="font-bold text-sky-700 hover:underline">
              Tôi đã bấm Start
            </button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={link} className="w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-bold">
          {busy ? 'Đang mở...' : 'Nhận thông báo qua Telegram'}
        </button>
      )}
    </div>
  );
};
