import React, { useState, useEffect } from 'react';
import { Globe, Upload, Trash2, Save, CheckCircle2, AlertCircle, Image as ImageIcon } from 'lucide-react';
import { PlatformSeoConfig } from '../../types/mua';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { buildAuthHeaders } from '../../lib/authSession';
import { sanitizeAbsoluteShareImageUrl } from '../../lib/seo';
import { useConfirm, useToast } from '../common/ConfirmDialog';

interface PlatformSeoSettingsCardProps {
  authToken?: string | null;
  initialConfig?: PlatformSeoConfig | null;
  onUpdated?: (next: PlatformSeoConfig) => void;
}

export const PlatformSeoSettingsCard: React.FC<PlatformSeoSettingsCardProps> = ({
  authToken,
  initialConfig,
  onUpdated,
}) => {
  const confirm = useConfirm();
  const toast = useToast();
  const [defaultOgImage, setDefaultOgImage] = useState(initialConfig?.defaultOgImage || '');
  const [defaultTitleSuffix, setDefaultTitleSuffix] = useState(
    initialConfig?.defaultTitleSuffix || ''
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setDefaultOgImage(initialConfig?.defaultOgImage || '');
    setDefaultTitleSuffix(initialConfig?.defaultTitleSuffix || '');
  }, [initialConfig?.defaultOgImage, initialConfig?.defaultTitleSuffix]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!authToken) return;
      setIsLoading(true);
      try {
        const res = await fetch('/api/super-admin/seo', {
          headers: buildAuthHeaders(undefined, authToken),
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = await res.json();
        if (!active || !json?.platformSeo) return;
        setDefaultOgImage(String(json.platformSeo.defaultOgImage || ''));
        setDefaultTitleSuffix(String(json.platformSeo.defaultTitleSuffix || ''));
      } catch {
        // Keep initialConfig
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [authToken]);

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    setIsUploading(true);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'hero',
        maxWidth: 1200,
        quality: 0.85,
      });
      if (!uploaded.url || /^data:/i.test(uploaded.url)) {
        throw new Error(
          'Gambar belum tersimpan sebagai tautan publik. Pastikan penyimpanan media server aktif.'
        );
      }
      setDefaultOgImage(uploaded.url);
      setNotice({
        type: 'ok',
        text: 'Gambar share default berhasil diunggah. Klik "Simpan SEO Default" untuk mengaktifkan.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah gambar share default.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleSave = async () => {
    setNotice(null);
    const trimmedUrl = defaultOgImage.trim();
    if (trimmedUrl && !sanitizeAbsoluteShareImageUrl(trimmedUrl)) {
      setNotice({
        type: 'err',
        text: 'URL gambar share harus diawali https:// atau berupa hasil unggah media yang valid (bukan base64/data URI).',
      });
      return;
    }

    const ok = await confirm({
      title: 'Simpan Pengaturan SEO Default?',
      description: 'Pengaturan gambar share & akhiran judul default untuk semua tenant akan diperbarui.',
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;

    setIsSaving(true);
    try {
      const res = await fetch('/api/super-admin/seo', {
        method: 'PUT',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({
          defaultOgImage: trimmedUrl,
          defaultTitleSuffix: defaultTitleSuffix.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || 'Gagal menyimpan pengaturan SEO default platform.');
      }
      const next: PlatformSeoConfig = json.platformSeo || {
        defaultOgImage: trimmedUrl,
        defaultTitleSuffix: defaultTitleSuffix.trim(),
      };
      setDefaultOgImage(next.defaultOgImage || '');
      setDefaultTitleSuffix(next.defaultTitleSuffix || '');
      onUpdated?.(next);
      const successMsg =
        'Gambar share & SEO default platform berhasil disimpan dan langsung menjadi fallback semua tenant.';
      setNotice({
        type: 'ok',
        text: successMsg,
      });
      toast.success('Pengaturan SEO default platform berhasil disimpan.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan pengaturan SEO default.';
      setNotice({
        type: 'err',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const previewUrl =
    typeof window !== 'undefined'
      ? sanitizeAbsoluteShareImageUrl(defaultOgImage, window.location.origin)
      : sanitizeAbsoluteShareImageUrl(defaultOgImage);
  const displayHost =
    typeof window !== 'undefined' ? window.location.host : 'domain-tenant.com';

  return (
    <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[#262626] font-sans text-base font-semibold tracking-tight">
          <Globe className="w-4 h-4 text-[#1677FF]" />
          <span>SEO &amp; Gambar Share Default Platform</span>
        </div>
        <span className="text-[11px] font-medium text-[#1677FF] bg-[#E6F4FF] border border-[#91CAFF] px-2.5 py-1 rounded-md">
          Berlaku Otomatis Untuk Semua Tenant
        </span>
      </div>

      <p className="text-xs text-slate-600 leading-relaxed">
        Atur gambar preview default (disarankan rasio <strong>1200×630 px</strong>) dan akhiran judul otomatis saat tautan dibagikan ke WhatsApp, Instagram DM, Facebook, atau X. Pengaturan ini dipakai otomatis apabila tenant belum mengunggah gambar share khusus.
      </p>

      {notice && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
            notice.type === 'ok'
              ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#389E0D]'
              : 'bg-[#FFF2F0] border-[#FFCCC7] text-[#CF1322]'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-[#595959] mb-1">
              URL Gambar Share Default (1200×630)
            </label>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="url"
                value={defaultOgImage}
                onChange={(e) => setDefaultOgImage(e.target.value)}
                disabled={isLoading || isSaving}
                placeholder="https://cdn.domain-anda.com/seo-share-default.webp"
                className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[#D9D9D9] bg-white text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
              />
              <label
                className={`h-9 px-3 rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] hover:bg-[#F0F5FF] hover:border-[#91CAFF] text-[#262626] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                  isUploading ? 'opacity-60 pointer-events-none' : ''
                }`}
              >
                <Upload className="w-3.5 h-3.5 text-[#1677FF]" />
                <span>{isUploading ? 'Mengunggah...' : 'Unggah'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadImage}
                  className="hidden"
                />
              </label>
              {defaultOgImage && (
                <button
                  type="button"
                  onClick={() => setDefaultOgImage('')}
                  className="h-9 px-2.5 rounded-lg border border-[#FFCCC7] bg-[#FFF2F0] text-[#CF1322] hover:bg-[#FFE4E0] inline-flex items-center justify-center shrink-0"
                  title="Hapus gambar share default"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#8C8C8C] mt-1">
              Harus berupa URL publik (HTTPS) atau hasil unggah media agar dapat dibaca bot WhatsApp &amp; media sosial.
            </p>
          </div>

          <div>
            <label className="block font-semibold text-[#595959] mb-1">
              Akhiran Judul Otomatis (Opsional)
            </label>
            <input
              type="text"
              maxLength={80}
              value={defaultTitleSuffix}
              onChange={(e) => setDefaultTitleSuffix(e.target.value)}
              disabled={isLoading || isSaving}
              placeholder="Reservasi & Layanan Privat"
              className="w-full h-9 px-3 rounded-lg border border-[#D9D9D9] bg-white text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
            />
            <p className="text-[11px] text-[#8C8C8C] mt-1">
              Dipakai bila tenant belum mengisi tagline maupun judul SEO khusus.
            </p>
          </div>

          <div className="pt-1 flex justify-end sm:justify-start">
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || isUploading || isLoading}
              className="h-9 px-4 rounded-lg bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Menyimpan...' : 'Simpan SEO Default'}</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-xl border border-[#E6EBF1] bg-[#F8FAFC] p-3 space-y-2">
            <div className="text-[11px] font-semibold text-[#595959]">
              Pratinjau Kartu Share Default
            </div>
            <div className="rounded-lg overflow-hidden border border-[#E6EBF1] bg-white">
              <div className="aspect-[1200/630] bg-slate-100 flex items-center justify-center overflow-hidden">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Pratinjau gambar share default"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center text-slate-400 px-4">
                    <ImageIcon className="w-7 h-7 mx-auto mb-1 opacity-60" />
                    <p className="text-[11px]">Belum ada gambar default</p>
                    <p className="text-[10px]">Fallback ke foto Hero / Logo tenant</p>
                  </div>
                )}
              </div>
              <div className="p-2.5 space-y-0.5">
                <p className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
                  {displayHost}
                </p>
                <p className="text-xs font-semibold text-slate-800 truncate">
                  Nama Bisnis – {defaultTitleSuffix.trim() || 'Reservasi & Layanan Privat'}
                </p>
                <p className="text-[11px] text-slate-500 line-clamp-2">
                  Pesan layanan dengan daftar harga transparan, portofolio lengkap, dan pelacakan pesanan praktis.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
