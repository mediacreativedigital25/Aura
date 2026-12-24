import React, { useState, useEffect } from 'react';
import {
  HomepageConfig,
  HomepageSectionKey,
  LiveSalesNotificationConfig,
  MUAProfile,
  PlatformSeoConfig,
  SectionStyleConfig,
} from '../../types/mua';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { isSectionStyleCustomized } from '../../lib/homepageStyles';
import { resolveTenantSeoMeta, sanitizeAbsoluteShareImageUrl, sanitizeFaviconUrl } from '../../lib/seo';
import { SectionStyleEditor } from './SectionStyleEditor';
import { useConfirm } from '../common/ConfirmDialog';
import {
  Eye,
  EyeOff,
  Save,
  RotateCcw,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  ExternalLink,
  Upload,
  SlidersHorizontal,
  Palette,
  FileText,
  Globe,
  Image as ImageIcon,
} from 'lucide-react';

interface HomepageSettingsEditorProps {
  homepageConfig: HomepageConfig;
  profile: MUAProfile;
  platformSeo?: PlatformSeoConfig;
  onSaveHomepageConfig: (config: HomepageConfig) => void;
  onResetHomepageConfig: () => void;
  onPreviewHomepage: () => void;
  onOpenProfileSettings?: () => void;
}

type SectionKey =
  | 'hero'
  | 'portfolio'
  | 'whyChooseUs'
  | 'services'
  | 'reviews'
  | 'pricing'
  | 'blog'
  | 'faq'
  | 'footer';

const SECTION_ORDER: { key: SectionKey; number: string; label: string; desc: string }[] = [
  { key: 'hero', number: '01', label: 'Hero', desc: 'Tampilan utama, headline, CTA & cek tanggal' },
  { key: 'portfolio', number: '02', label: 'Portofolio', desc: 'Judul galeri & slider Before/After' },
  { key: 'whyChooseUs', number: '03', label: 'Alasan Memilih Kami', desc: 'Pilar keunggulan & standar layanan' },
  { key: 'services', number: '04', label: 'Layanan Kami', desc: 'Daftar spesialisasi & kategori rias' },
  { key: 'reviews', number: '05', label: 'Apa Kata Mereka', desc: 'Header ulasan & izin kirim testimoni' },
  { key: 'pricing', number: '06', label: 'Harga dan Paket', desc: 'Header daftar harga & catatan kaki' },
  { key: 'blog', number: '07', label: 'Blog', desc: 'Header & artikel wawasan kecantikan' },
  { key: 'faq', number: '08', label: 'FAQ', desc: 'Daftar tanya jawab & CTA WhatsApp' },
  { key: 'footer', number: '09', label: 'Footer', desc: 'Tentang bisnis, kontak & hak cipta' },
];

export const HomepageSettingsEditor: React.FC<HomepageSettingsEditorProps> = ({
  homepageConfig,
  profile,
  platformSeo,
  onSaveHomepageConfig,
  onResetHomepageConfig,
  onPreviewHomepage,
  onOpenProfileSettings,
}) => {
  const confirm = useConfirm();
  const [draftConfig, setDraftConfig] = useState<HomepageConfig>(homepageConfig);
  const [activeSection, setActiveSection] = useState<SectionKey>('hero');
  const [editorTab, setEditorTab] = useState<'content' | 'style'>('content');
  const [savedNotice, setSavedNotice] = useState<string>('');
  const [uploadError, setUploadError] = useState<string>('');
  const [previewSliderPos, setPreviewSliderPos] = useState<number>(50);
  const [isSeoExpanded, setIsSeoExpanded] = useState<boolean>(false);
  const [isUploadingSeoImage, setIsUploadingSeoImage] = useState<boolean>(false);
  const [isUploadingFavicon, setIsUploadingFavicon] = useState<boolean>(false);
  const [seoUploadError, setSeoUploadError] = useState<string>('');

  useEffect(() => {
    setDraftConfig(homepageConfig);
  }, [homepageConfig]);

  const currentIdx = SECTION_ORDER.findIndex((s) => s.key === activeSection);
  const currentMeta = SECTION_ORDER[currentIdx] || SECTION_ORDER[0];

  const handleSave = () => {
    onSaveHomepageConfig(draftConfig);
    setSavedNotice('Pengaturan tampilan beranda berhasil disimpan dan langsung aktif di halaman utama.');
    setTimeout(() => setSavedNotice(''), 4000);
  };

  const handleReset = async () => {
    const ok = await confirm({
      title: 'Reset Pengaturan Beranda?',
      description: 'Seluruh teks, urutan, dan gaya tampilan beranda akan dikembalikan ke pengaturan awal (default).',
      variant: 'warning',
      confirmLabel: 'Ya, Reset',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;
    onResetHomepageConfig();
    setSavedNotice('Pengaturan beranda dikembalikan ke tampilan awal (default).');
    setTimeout(() => setSavedNotice(''), 4000);
  };

  const toggleSectionVisibility = (key: SectionKey) => {
    const nextConfig: HomepageConfig = {
      ...draftConfig,
      [key]: {
        ...draftConfig[key],
        visible: !draftConfig[key].visible,
      },
    };
    setDraftConfig(nextConfig);
    onSaveHomepageConfig(nextConfig);
  };

  const toggleClientAuth = () => {
    const nextEnabled = !(draftConfig.showClientAuth === true);
    const nextConfig: HomepageConfig = {
      ...draftConfig,
      showClientAuth: nextEnabled,
    };
    setDraftConfig(nextConfig);
    onSaveHomepageConfig(nextConfig);
    setSavedNotice(
      nextEnabled
        ? 'Tombol Login / Daftar & pendaftaran akun Client diaktifkan di halaman publik.'
        : 'Tombol Login / Daftar & pendaftaran akun Client disembunyikan (OFF). Admin dapat masuk lewat alamat /auth/login.'
    );
    setTimeout(() => setSavedNotice(''), 4000);
  };

  const toggleFooterAdminLink = () => {
    const nextEnabled = !(draftConfig.footer?.showAdminLink === true);
    const nextConfig: HomepageConfig = {
      ...draftConfig,
      footer: {
        ...draftConfig.footer,
        showAdminLink: nextEnabled,
      },
    };
    setDraftConfig(nextConfig);
    onSaveHomepageConfig(nextConfig);
    setSavedNotice(
      nextEnabled
        ? 'Tautan Dashboard Admin di footer ditampilkan (mengarah ke /auth/login).'
        : 'Tautan Dashboard Admin di footer disembunyikan (OFF). Admin tetap dapat masuk lewat /auth/login.'
    );
    setTimeout(() => setSavedNotice(''), 4000);
  };

  const liveSalesConfig: LiveSalesNotificationConfig = {
    enabled: draftConfig.liveSalesNotification?.enabled !== false,
    sourceFilter:
      draftConfig.liveSalesNotification?.sourceFilter === 'all_active'
        ? 'all_active'
        : 'confirmed_only',
    nameFormat:
      draftConfig.liveSalesNotification?.nameFormat === 'first_last_initial'
        ? 'first_last_initial'
        : 'first_name',
  };

  const updateLiveSalesConfig = (
    partial: Partial<LiveSalesNotificationConfig>,
    notice: string
  ) => {
    const nextConfig: HomepageConfig = {
      ...draftConfig,
      liveSalesNotification: {
        ...liveSalesConfig,
        ...partial,
      },
    };
    setDraftConfig(nextConfig);
    onSaveHomepageConfig(nextConfig);
    setSavedNotice(notice);
    setTimeout(() => setSavedNotice(''), 4000);
  };

  const updateSectionStyle = (key: HomepageSectionKey, nextStyle: SectionStyleConfig | undefined) => {
    setDraftConfig((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        style: nextStyle,
      },
    }));
  };

  const getSectionPreviewSample = (key: HomepageSectionKey) => {
    switch (key) {
      case 'hero':
        return {
          kicker: draftConfig.hero.kicker,
          heading: draftConfig.hero.headline,
          body: draftConfig.hero.subtitle,
          buttonText: draftConfig.hero.primaryCtaText,
        };
      case 'portfolio':
        return {
          kicker: draftConfig.portfolio.kicker,
          heading: draftConfig.portfolio.title,
          body: draftConfig.portfolio.subtitle,
        };
      case 'whyChooseUs':
        return {
          kicker: draftConfig.whyChooseUs.kicker,
          heading: draftConfig.whyChooseUs.title,
          body: draftConfig.whyChooseUs.subtitle,
        };
      case 'services':
        return {
          kicker: draftConfig.services.kicker,
          heading: draftConfig.services.title,
          body: draftConfig.services.subtitle,
          buttonText: 'Booking Jadwal',
        };
      case 'reviews':
        return {
          kicker: draftConfig.reviews.kicker,
          heading: draftConfig.reviews.title,
          body: draftConfig.reviews.subtitle,
          buttonText: draftConfig.reviews.allowSubmitReview ? 'Tulis Ulasan' : undefined,
        };
      case 'pricing':
        return {
          kicker: draftConfig.pricing.kicker,
          heading: draftConfig.pricing.title,
          body: draftConfig.pricing.subtitle,
          buttonText: 'Detail & Add-on',
        };
      case 'blog':
        return {
          kicker: draftConfig.blog.kicker,
          heading: draftConfig.blog.title,
          body: draftConfig.blog.subtitle,
        };
      case 'faq':
        return {
          kicker: draftConfig.faq.kicker,
          heading: draftConfig.faq.title,
          body: draftConfig.faq.subtitle,
          buttonText: draftConfig.faq.showWhatsappCta ? 'Chat WhatsApp Resmi' : undefined,
        };
      case 'footer':
        return {
          kicker: profile.artistName ? `Lead Artist: ${profile.artistName}` : undefined,
          heading: profile.atelierName,
          body: profile.tagline || draftConfig.footer.description,
          buttonText: draftConfig.footer.ctaButtonText,
        };
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-xs border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none focus:ring-1 focus:ring-[#1677FF]/25 focus:border-[#1677FF]';
  const labelClass = 'block text-xs font-semibold text-[#595959] mb-1';

  return (
    <div className="space-y-5">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            className="h-9 px-4 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
          >
            <Save className="w-3.5 h-3.5 text-white" />
            <span>Simpan Perubahan</span>
          </button>

          <button
            type="button"
            onClick={onPreviewHomepage}
            className="h-9 px-3.5 text-xs font-medium text-[#595959] hover:text-[#1677FF] bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Lihat Beranda</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="h-9 px-3.5 text-xs font-medium text-[#595959] hover:text-[#1677FF] bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default</span>
          </button>
        </div>
      </div>

      {/* Saved Toast */}
      {savedNotice && (
        <div className="p-3.5 bg-[#F6FFED] border border-[#B7EB8F] rounded-xl text-[#389E0D] text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Public Access Toggles (Header Client Auth & Footer Admin Link) */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] divide-y divide-[#F0F0F0]">
        <div className="p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5 max-w-2xl">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-[#262626]">
                Tombol Login &amp; Pendaftaran Akun Client
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                  draftConfig.showClientAuth === true
                    ? 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]'
                    : 'bg-[#F5F5F5] text-[#595959] border-[#D9D9D9]'
                }`}
              >
                {draftConfig.showClientAuth === true ? 'Aktif (ON)' : 'Nonaktif (OFF)'}
              </span>
            </div>
            <p className="text-[11px] text-[#595959] leading-relaxed">
              Saat <strong>Nonaktif</strong>, tombol <em>Login / Daftar</em> di header publik dan formulir pendaftaran Client disembunyikan. Pelanggan tetap dapat memesan &amp; melacak pesanan lewat <strong>Cek Pesanan</strong>.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draftConfig.showClientAuth === true}
            onClick={toggleClientAuth}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#1677FF] focus:ring-offset-2 ${
              draftConfig.showClientAuth === true ? 'bg-[#1677FF]' : 'bg-slate-300'
            }`}
            title={
              draftConfig.showClientAuth === true
                ? 'Matikan tombol Login & Daftar Client'
                : 'Aktifkan tombol Login & Daftar Client'
            }
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                draftConfig.showClientAuth === true ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5 max-w-2xl">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-[#262626]">
                Tautan Dashboard Admin di Footer
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                  draftConfig.footer?.showAdminLink === true
                    ? 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]'
                    : 'bg-[#F5F5F5] text-[#595959] border-[#D9D9D9]'
                }`}
              >
                {draftConfig.footer?.showAdminLink === true ? 'Aktif (ON)' : 'Nonaktif (OFF)'}
              </span>
            </div>
            <p className="text-[11px] text-[#595959] leading-relaxed">
              Saat <strong>Nonaktif</strong>, tautan <em>Dashboard Admin</em> di pojok kanan bawah footer disembunyikan dari pengunjung. Owner, Admin, dan Super Admin tetap dapat masuk langsung lewat alamat <strong>/auth/login</strong>.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draftConfig.footer?.showAdminLink === true}
            onClick={toggleFooterAdminLink}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#1677FF] focus:ring-offset-2 ${
              draftConfig.footer?.showAdminLink === true ? 'bg-[#1677FF]' : 'bg-slate-300'
            }`}
            title={
              draftConfig.footer?.showAdminLink === true
                ? 'Sembunyikan tautan Dashboard Admin di footer'
                : 'Tampilkan tautan Dashboard Admin di footer'
            }
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                draftConfig.footer?.showAdminLink === true ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5 max-w-2xl">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold text-[#262626]">
                  Notifikasi Live Booking (Pojok Layar)
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    liveSalesConfig.enabled
                      ? 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]'
                      : 'bg-[#F5F5F5] text-[#595959] border-[#D9D9D9]'
                  }`}
                >
                  {liveSalesConfig.enabled ? 'Aktif (ON)' : 'Nonaktif (OFF)'}
                </span>
              </div>
              <p className="text-[11px] text-[#595959] leading-relaxed">
                Menampilkan pop-up ringkas di pojok layar dari pesanan asli terbaru (contoh: <em>&ldquo;Iklas baru saja booking Paket 1&rdquo;</em>) untuk menjaga kepercayaan pengunjung tanpa membocorkan kontak, alamat, atau nominal transaksi klien.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={liveSalesConfig.enabled}
              onClick={() =>
                updateLiveSalesConfig(
                  { enabled: !liveSalesConfig.enabled },
                  !liveSalesConfig.enabled
                    ? 'Notifikasi Live Booking diaktifkan di halaman publik.'
                    : 'Notifikasi Live Booking dinonaktifkan (OFF).'
                )
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#1677FF] focus:ring-offset-2 ${
                liveSalesConfig.enabled ? 'bg-[#1677FF]' : 'bg-slate-300'
              }`}
              title={
                liveSalesConfig.enabled
                  ? 'Nonaktifkan Notifikasi Live Booking'
                  : 'Aktifkan Notifikasi Live Booking'
              }
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  liveSalesConfig.enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {liveSalesConfig.enabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#262626]">
                  Sumber Data Booking
                </span>
                <select
                  value={liveSalesConfig.sourceFilter}
                  onChange={(e) =>
                    updateLiveSalesConfig(
                      {
                        sourceFilter:
                          e.target.value === 'all_active' ? 'all_active' : 'confirmed_only',
                      },
                      'Filter sumber data Notifikasi Live Booking diperbarui.'
                    )
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-[#D9D9D9] bg-white text-xs text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]"
                >
                  <option value="confirmed_only">
                    Sudah DP / BL / Terkonfirmasi (Direkomendasikan)
                  </option>
                  <option value="all_active">
                    Semua Pesanan Aktif (termasuk SO baru)
                  </option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#262626]">
                  Format Nama Klien
                </span>
                <select
                  value={liveSalesConfig.nameFormat}
                  onChange={(e) =>
                    updateLiveSalesConfig(
                      {
                        nameFormat:
                          e.target.value === 'first_last_initial'
                            ? 'first_last_initial'
                            : 'first_name',
                      },
                      'Format tampilan nama klien Notifikasi Live Booking diperbarui.'
                    )
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-[#D9D9D9] bg-white text-xs text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]"
                >
                  <option value="first_name">
                    Nama Depan Saja (contoh: Iklas)
                  </option>
                  <option value="first_last_initial">
                    Nama Depan + Inisial (contoh: Iklas P.)
                  </option>
                </select>
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Optional SEO & Social Share Image Card */}
      {(() => {
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        const host = typeof window !== 'undefined' ? window.location.host : 'domain-anda.com';
        const seo = draftConfig.seo || {};
        const resolvedMeta = resolveTenantSeoMeta({
          profile,
          homepageConfig: draftConfig,
          platformSeo,
          origin,
          pathname: '/',
        });
        const customImg = sanitizeAbsoluteShareImageUrl(seo.ogImage, origin);
        const defaultPlatformImg = sanitizeAbsoluteShareImageUrl(
          platformSeo?.defaultOgImage,
          origin
        );
        const heroObj = draftConfig.hero as { heroImage?: string; image?: string } | undefined;
        const heroImg = sanitizeAbsoluteShareImageUrl(
          heroObj?.heroImage || heroObj?.image,
          origin
        );
        const imageSourceLabel = customImg
          ? 'Gambar khusus bisnis Anda'
          : defaultPlatformImg
            ? 'Gambar default platform (Super Admin)'
            : heroImg
              ? 'Otomatis dari foto Hero beranda'
              : resolvedMeta.ogImage
                ? 'Otomatis dari Logo bisnis'
                : 'Belum ada gambar share publik';

        const customFavicon = sanitizeFaviconUrl(seo.faviconUrl, origin);
        const brandLogoFavicon = sanitizeFaviconUrl(profile?.brandLogo, origin);
        const faviconSourceLabel = customFavicon
          ? 'Favicon khusus bisnis Anda'
          : brandLogoFavicon
            ? 'Otomatis dari Logo Brand bisnis'
            : 'Ikon bawaan platform';

        const updateSeoField = (
          field: 'title' | 'description' | 'keywords' | 'ogImage' | 'faviconUrl',
          val: string
        ) => {
          setDraftConfig((prev) => ({
            ...prev,
            seo: {
              ...(prev.seo || {}),
              [field]: val,
            },
          }));
        };

        const handleUploadSeoImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setSeoUploadError('');
          setIsUploadingSeoImage(true);
          try {
            const uploaded = await uploadMediaAsset(file, {
              folder: 'hero',
              maxWidth: 1200,
              quality: 0.85,
            });
            if (!uploaded.url || /^data:/i.test(uploaded.url)) {
              throw new Error(
                'Gambar belum memiliki tautan publik. Pastikan layanan media aktif atau tempel URL HTTPS.'
              );
            }
            updateSeoField('ogImage', uploaded.url);
          } catch (err) {
            setSeoUploadError(
              err instanceof Error ? err.message : 'Gagal mengunggah gambar share.'
            );
          } finally {
            setIsUploadingSeoImage(false);
          }
        };

        const handleUploadFavicon = async (e: React.ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setSeoUploadError('');
          setIsUploadingFavicon(true);
          try {
            const uploaded = await uploadMediaAsset(file, {
              folder: 'logos',
              maxWidth: 192,
              quality: 0.9,
              preserveTransparency: true,
            });
            if (!uploaded.url || /^data:/i.test(uploaded.url)) {
              throw new Error(
                'Favicon belum memiliki tautan publik. Pastikan layanan media aktif atau tempel URL HTTPS.'
              );
            }
            updateSeoField('faviconUrl', uploaded.url);
          } catch (err) {
            setSeoUploadError(
              err instanceof Error ? err.message : 'Gagal mengunggah ikon favicon.'
            );
          } finally {
            setIsUploadingFavicon(false);
          }
        };

        const handleSaveSeoOnly = () => {
          const trimmedImg = String(seo.ogImage || '').trim();
          if (trimmedImg && !sanitizeAbsoluteShareImageUrl(trimmedImg)) {
            setSeoUploadError(
              'URL gambar share harus diawali https:// atau berupa hasil unggah media yang valid.'
            );
            return;
          }
          const trimmedFav = String(seo.faviconUrl || '').trim();
          if (trimmedFav && !sanitizeFaviconUrl(trimmedFav)) {
            setSeoUploadError(
              'URL favicon harus diawali https:// atau berupa hasil unggah ikon yang valid.'
            );
            return;
          }
          setSeoUploadError('');
          onSaveHomepageConfig(draftConfig);
          setSavedNotice('Pengaturan SEO, Favicon & tampilan share media sosial berhasil disimpan.');
          setTimeout(() => setSavedNotice(''), 4000);
        };

        const hasCustomSeo = Boolean(
          String(seo.title || '').trim() ||
            String(seo.description || '').trim() ||
            String(seo.keywords || '').trim() ||
            String(seo.ogImage || '').trim() ||
            String(seo.faviconUrl || '').trim()
        );

        return (
          <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden">
            <button
              type="button"
              onClick={() => setIsSeoExpanded((v) => !v)}
              className="w-full p-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-[#FAFAFA] transition-colors"
            >
              <div className="space-y-0.5 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <Globe className="w-4 h-4 text-[#1677FF] shrink-0" />
                  <h3 className="text-xs font-bold text-[#262626]">
                    SEO &amp; Tampilan Share Medsos (Opsional)
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      hasCustomSeo
                        ? 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]'
                        : 'bg-[#F5F5F5] text-[#595959] border-[#D9D9D9]'
                    }`}
                  >
                    {hasCustomSeo ? 'Kustom Aktif' : 'Otomatis'}
                  </span>
                </div>
                <p className="text-[11px] text-[#595959] leading-relaxed">
                  Biarkan kosong agar sistem mengisi otomatis dari profil bisnis Anda &amp; gambar share default. Isi kolom ini jika ingin judul, deskripsi, atau gambar khusus saat dibagikan ke WhatsApp &amp; media sosial.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1677FF] shrink-0">
                <span>{isSeoExpanded ? 'Tutup' : 'Atur SEO'}</span>
                {isSeoExpanded ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            </button>

            {isSeoExpanded && (
              <div className="p-4 pt-3 border-t border-[#F0F0F0] grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-7 space-y-3 text-xs">
                  {seoUploadError && (
                    <div className="p-2.5 rounded-lg bg-[#FFF2F0] border border-[#FFCCC7] text-[#CF1322] text-[11px]">
                      {seoUploadError}
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">
                      Judul Google &amp; Share (Opsional)
                    </label>
                    <input
                      type="text"
                      maxLength={70}
                      value={seo.title || ''}
                      onChange={(e) => updateSeoField('title', e.target.value)}
                      placeholder={resolvedMeta.title}
                      className="w-full h-9 px-3 rounded-lg border border-[#D9D9D9] bg-white text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
                    />
                    <p className="text-[10px] text-[#8C8C8C] mt-1">
                      {(seo.title || '').length}/70 karakter. Jika kosong, otomatis memakai nama bisnis &amp; tagline.
                    </p>
                  </div>

                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">
                      Deskripsi Singkat (Opsional)
                    </label>
                    <textarea
                      rows={3}
                      maxLength={165}
                      value={seo.description || ''}
                      onChange={(e) => updateSeoField('description', e.target.value)}
                      placeholder={resolvedMeta.description}
                      className="w-full p-2.5 rounded-lg border border-[#D9D9D9] bg-white text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15 resize-none"
                    />
                    <p className="text-[10px] text-[#8C8C8C] mt-1">
                      {(seo.description || '').length}/165 karakter. Tampil di bawah judul pada Google &amp; WhatsApp.
                    </p>
                  </div>

                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">
                      Kata Kunci Pencarian (Opsional)
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={seo.keywords || ''}
                      onChange={(e) => updateSeoField('keywords', e.target.value)}
                      placeholder="contoh: makeup pengantin jakarta, jasa rias wisuda, studio makeup"
                      className="w-full h-9 px-3 rounded-lg border border-[#D9D9D9] bg-white text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">
                      Gambar Share Medsos (Opsional, rasio 1200×630)
                    </label>
                    <div className="flex flex-wrap sm:flex-nowrap gap-2">
                      <input
                        type="url"
                        value={seo.ogImage || ''}
                        onChange={(e) => updateSeoField('ogImage', e.target.value)}
                        placeholder="Kosong = pakai default platform / foto Hero"
                        className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[#D9D9D9] bg-white text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
                      />
                      <label
                        className={`h-9 px-3 rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] hover:bg-[#F0F5FF] hover:border-[#91CAFF] text-[#262626] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                          isUploadingSeoImage ? 'opacity-60 pointer-events-none' : ''
                        }`}
                      >
                        <Upload className="w-3.5 h-3.5 text-[#1677FF]" />
                        <span>{isUploadingSeoImage ? 'Mengunggah...' : 'Unggah'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleUploadSeoImage}
                          className="hidden"
                        />
                      </label>
                      {seo.ogImage && (
                        <button
                          type="button"
                          onClick={() => updateSeoField('ogImage', '')}
                          className="h-9 px-2.5 rounded-lg border border-[#FFCCC7] bg-[#FFF2F0] text-[#CF1322] hover:bg-[#FFE4E0] inline-flex items-center justify-center shrink-0"
                          title="Kembali ke gambar otomatis"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">
                      Favicon / Ikon Tab Browser (Opsional, rasio kotak 1:1)
                    </label>
                    <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
                      <div
                        className="w-9 h-9 rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] flex items-center justify-center overflow-hidden shrink-0"
                        title={`Aktif: ${faviconSourceLabel}`}
                      >
                        <img
                          src={resolvedMeta.faviconUrl || '/favicon.svg'}
                          alt="Pratinjau favicon"
                          className="w-6 h-6 object-contain rounded"
                        />
                      </div>
                      <input
                        type="url"
                        value={seo.faviconUrl || ''}
                        onChange={(e) => updateSeoField('faviconUrl', e.target.value)}
                        placeholder="Kosong = otomatis pakai Logo Brand / ikon bawaan"
                        className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[#D9D9D9] bg-white text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
                      />
                      <label
                        className={`h-9 px-3 rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] hover:bg-[#F0F5FF] hover:border-[#91CAFF] text-[#262626] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                          isUploadingFavicon ? 'opacity-60 pointer-events-none' : ''
                        }`}
                      >
                        <Upload className="w-3.5 h-3.5 text-[#1677FF]" />
                        <span>{isUploadingFavicon ? 'Mengunggah...' : 'Unggah'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={handleUploadFavicon}
                          className="hidden"
                        />
                      </label>
                      {seo.faviconUrl && (
                        <button
                          type="button"
                          onClick={() => updateSeoField('faviconUrl', '')}
                          className="h-9 px-2.5 rounded-lg border border-[#FFCCC7] bg-[#FFF2F0] text-[#CF1322] hover:bg-[#FFE4E0] inline-flex items-center justify-center shrink-0"
                          title="Kembali ke favicon otomatis"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveSeoOnly}
                      disabled={isUploadingSeoImage || isUploadingFavicon}
                      className="h-9 px-4 rounded-lg bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 shadow-xs transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Simpan SEO &amp; Share</span>
                    </button>
                    {hasCustomSeo && (
                      <button
                        type="button"
                        onClick={() => {
                          setSeoUploadError('');
                          const nextConfig: HomepageConfig = {
                            ...draftConfig,
                            seo: { title: '', description: '', keywords: '', ogImage: '', faviconUrl: '' },
                          };
                          setDraftConfig(nextConfig);
                          onSaveHomepageConfig(nextConfig);
                          setSavedNotice('SEO & favicon dikembalikan ke pengisian otomatis.');
                          setTimeout(() => setSavedNotice(''), 4000);
                        }}
                        className="h-9 px-3 rounded-lg border border-[#E6EBF1] bg-white hover:bg-[#FAFAFA] text-[#595959] text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Kembali Otomatis</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Preview Card */}
                <div className="lg:col-span-5">
                  <div className="rounded-xl border border-[#E6EBF1] bg-[#F8FAFC] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#595959]">
                        Pratinjau Share WhatsApp / Medsos
                      </span>
                    </div>
                    <div className="rounded-lg border border-[#E6EBF1] bg-white px-2.5 py-1.5 flex items-center gap-2">
                      <img
                        src={resolvedMeta.faviconUrl || '/favicon.svg'}
                        alt="Tab browser preview"
                        className="w-4 h-4 rounded-xs object-contain shrink-0"
                      />
                      <span className="text-[11px] font-medium text-slate-800 truncate">
                        {resolvedMeta.title}
                      </span>
                    </div>
                    <div className="rounded-lg overflow-hidden border border-[#E6EBF1] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                      <div className="aspect-[1200/630] bg-slate-100 flex items-center justify-center overflow-hidden">
                        {resolvedMeta.ogImage ? (
                          <img
                            src={resolvedMeta.ogImage}
                            alt="Pratinjau gambar share"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="text-center text-slate-400 px-4">
                            <ImageIcon className="w-7 h-7 mx-auto mb-1 opacity-60" />
                            <p className="text-[11px]">Belum ada gambar share</p>
                          </div>
                        )}
                      </div>
                      <div className="p-3 space-y-0.5">
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
                          {host}
                        </p>
                        <p className="text-xs font-semibold text-slate-900 line-clamp-1">
                          {resolvedMeta.title}
                        </p>
                        <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                          {resolvedMeta.description}
                        </p>
                      </div>
                    </div>
                    <div className="space-y-0.5 text-[10px] text-[#8C8C8C]">
                      <p>
                        Sumber gambar share: <strong className="text-[#595959]">{imageSourceLabel}</strong>
                      </p>
                      <p>
                        Sumber favicon tab: <strong className="text-[#595959]">{faviconSourceLabel}</strong>
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 2-Column Layout: Left Ordered Section Outline (1-9), Right Form Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN: Ordered Section List (Hero -> Footer) */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E6EBF1] bg-[#FAFAFA]">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#595959]">
              Urutan Section Beranda (1 – 9)
            </span>
          </div>
          <div className="divide-y divide-[#F0F0F0]">
            {SECTION_ORDER.map((sec) => {
              const isActive = activeSection === sec.key;
              const isVisible = draftConfig[sec.key].visible;
              const hasCustomStyle = isSectionStyleCustomized(draftConfig[sec.key]?.style);
              return (
                <div
                  key={sec.key}
                  className={`flex items-center justify-between gap-2 px-3.5 py-3 transition-colors ${
                    isActive
                      ? 'bg-[#E6F4FF] text-[#1677FF] border-r-3 border-[#1677FF]'
                      : 'hover:bg-[#FAFAFA] text-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSection(sec.key)}
                    className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                  >
                    <span
                      className={`font-mono text-[11px] mt-0.5 shrink-0 font-semibold ${
                        isActive ? 'text-[#1677FF]' : 'text-[#8C8C8C]'
                      }`}
                    >
                      {sec.number}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{sec.label}</p>
                      <p
                        className={`text-[11px] truncate ${
                          isActive ? 'text-[#0958D9]/80' : 'text-[#8C8C8C]'
                        }`}
                      >
                        {sec.desc}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {hasCustomStyle && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSection(sec.key);
                          setEditorTab('style');
                        }}
                        title="Section ini memiliki gaya visual kustom"
                        className={`p-1.5 rounded-md transition-colors ${
                          isActive
                            ? 'text-[#1677FF] hover:bg-[#BAE0FF]/60'
                            : 'text-[#D48806] hover:bg-[#FFFBE6]'
                        }`}
                      >
                        <Palette className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleSectionVisibility(sec.key)}
                      title={isVisible ? 'Sembunyikan section ini' : 'Tampilkan section ini'}
                      className={`p-1.5 rounded-md transition-colors shrink-0 ${
                        isActive
                          ? isVisible
                            ? 'text-[#1677FF] hover:bg-[#BAE0FF]/60'
                            : 'text-[#8C8C8C] hover:bg-[#BAE0FF]/40'
                          : isVisible
                          ? 'text-[#389E0D] hover:bg-[#F6FFED]'
                          : 'text-[#8C8C8C] hover:bg-[#F5F5F5]'
                      }`}
                    >
                      {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT COLUMN: Section Form Editor */}
        <div className="lg:col-span-8 bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden">
          {/* Active Section Header */}
          <div className="px-4 py-3.5 border-b border-[#E6EBF1] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FAFAFA]">
            <div>
              <span className="text-[11px] font-mono font-semibold text-slate-600 uppercase tracking-wider">
                Section {currentMeta.number} dari 09
              </span>
              <h4 className="font-sans text-base sm:text-lg font-semibold tracking-tight text-[#262626]">
                {currentMeta.label}
              </h4>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-[#595959] bg-white px-3 py-1.5 rounded-lg border border-[#E6EBF1]">
              <input
                type="checkbox"
                checked={draftConfig[activeSection]?.visible ?? true}
                onChange={(e) =>
                  setDraftConfig({
                    ...draftConfig,
                    [activeSection]: {
                      ...draftConfig[activeSection],
                      visible: e.target.checked,
                    },
                  })
                }
                className="rounded border-[#D9D9D9] text-[#262626] focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
              />
              <span>
                {draftConfig[activeSection]?.visible ? 'Tampil di Beranda' : 'Disembunyikan'}
              </span>
            </label>
          </div>

          {/* Section Mode Switcher: Isi & Konten vs Font, Warna & Ukuran */}
          <div className="px-5 py-2.5 border-b border-[#E6EBF1] bg-white flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-[#F5F5F5] rounded-lg">
              <button
                type="button"
                onClick={() => setEditorTab('content')}
                className={`h-8 px-3 text-xs font-medium rounded-md transition-all inline-flex items-center gap-1.5 whitespace-nowrap ${
                  editorTab === 'content'
                    ? 'bg-[#1677FF] text-white shadow-xs'
                    : 'text-[#595959] hover:text-[#1677FF]'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>Isi &amp; Konten</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorTab('style')}
                className={`h-8 px-3 text-xs font-medium rounded-md transition-all inline-flex items-center gap-1.5 whitespace-nowrap ${
                  editorTab === 'style'
                    ? 'bg-[#1677FF] text-white shadow-xs'
                    : 'text-[#595959] hover:text-[#1677FF]'
                }`}
              >
                <Palette className="w-3.5 h-3.5 shrink-0" />
                <span>Font, Warna &amp; Ukuran</span>
                {isSectionStyleCustomized(draftConfig[activeSection]?.style) && (
                  <span className={`text-[10px] font-semibold ${editorTab === 'style' ? 'text-blue-100' : 'text-[#1677FF]'}`}>· Kustom</span>
                )}
              </button>
            </div>

            <span className="text-[11px] text-[#8C8C8C]">
              {editorTab === 'style'
                ? `Mengatur gaya visual khusus section ${currentMeta.label}`
                : `Mengatur teks, gambar & daftar isi section ${currentMeta.label}`}
            </span>
          </div>

          {/* Section Specific Forms or Style Editor */}
          <div className="p-4 sm:p-5 space-y-4">
            {editorTab === 'style' && (
              <SectionStyleEditor
                sectionKey={activeSection}
                sectionLabel={currentMeta.label}
                style={draftConfig[activeSection]?.style}
                previewSample={getSectionPreviewSample(activeSection)}
                onChange={(nextStyle) => updateSectionStyle(activeSection, nextStyle)}
              />
            )}

            {/* 1. HERO */}
            {editorTab === 'content' && activeSection === 'hero' && (
              <>
                <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {profile.brandLogo ? (
                      <img
                        src={profile.brandLogo}
                        alt={profile.atelierName}
                        className="w-11 h-11 rounded-lg object-contain border border-[#E6EBF1] bg-white p-1 shrink-0"
                      />
                    ) : (
                      <img
                        src={profile.heroImage}
                        alt={profile.atelierName}
                        className="w-11 h-11 rounded-lg object-cover border border-[#E6EBF1] bg-white shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#262626] truncate">
                        {profile.atelierName} · Lead MUA: {profile.artistName}
                      </p>
                      <p className="text-[11px] text-[#8C8C8C]">
                        Nama bisnis, logo brand, foto portrait, &amp; foto hero dikelola terpusat di menu <strong>Profil &amp; Alamat</strong>.
                      </p>
                    </div>
                  </div>
                  {onOpenProfileSettings && (
                    <button
                      type="button"
                      onClick={onOpenProfileSettings}
                      className="h-8 px-3 text-xs font-medium text-[#1677FF] bg-white hover:bg-[#E6F4FF] border border-[#91CAFF] rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Atur Profil Bisnis →
                    </button>
                  )}
                </div>

                <div>
                  <label className={labelClass}>Teks Kicker Atas Judul</label>
                  <input
                    type="text"
                    value={draftConfig.hero.kicker}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        hero: { ...draftConfig.hero, kicker: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Headline Utama Hero</label>
                  <textarea
                    rows={2}
                    value={draftConfig.hero.headline}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        hero: { ...draftConfig.hero, headline: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Subjudul / Deskripsi Pembuka</label>
                  <textarea
                    rows={3}
                    value={draftConfig.hero.subtitle}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        hero: { ...draftConfig.hero, subtitle: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelClass}>Teks Tombol Utama</label>
                    <input
                      type="text"
                      value={draftConfig.hero.primaryCtaText}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: { ...draftConfig.hero, primaryCtaText: e.target.value },
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Teks Tombol Paket</label>
                    <input
                      type="text"
                      value={draftConfig.hero.secondaryCtaText}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: { ...draftConfig.hero, secondaryCtaText: e.target.value },
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Teks Link WhatsApp</label>
                    <input
                      type="text"
                      value={draftConfig.hero.whatsappCtaText}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: { ...draftConfig.hero, whatsappCtaText: e.target.value },
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Peran di Kartu Foto Artist</label>
                    <input
                      type="text"
                      value={draftConfig.hero.artistBadgeRole}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: { ...draftConfig.hero, artistBadgeRole: e.target.value },
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Label Rating di Kartu Artist</label>
                    <input
                      type="text"
                      value={draftConfig.hero.artistRatingLabel}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: { ...draftConfig.hero, artistRatingLabel: e.target.value },
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* Date Checker & Proof Bar controls */}
                <div className="p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftConfig.hero.showDateChecker}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: { ...draftConfig.hero, showDateChecker: e.target.checked },
                        })
                      }
                    />
                    <span>Tampilkan Widget Cek Ketersediaan Tanggal di Hero</span>
                  </label>
                  {draftConfig.hero.showDateChecker && (
                    <div>
                      <label className={labelClass}>Judul Widget Cek Tanggal</label>
                      <input
                        type="text"
                        value={draftConfig.hero.dateCheckerTitle}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            hero: { ...draftConfig.hero, dateCheckerTitle: e.target.value },
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                  )}
                </div>

                <div className="p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftConfig.hero.showProofBar}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: { ...draftConfig.hero, showProofBar: e.target.checked },
                        })
                      }
                    />
                    <span>Tampilkan 4 Poin Keunggulan Bawah Hero</span>
                  </label>

                  {draftConfig.hero.showProofBar && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {draftConfig.hero.proofItems.map((item, idx) => (
                        <div key={idx} className="p-3 bg-white rounded-lg border border-[#E6EBF1] space-y-2">
                          <input
                            type="text"
                            value={item.title}
                            placeholder="Judul singkat"
                            onChange={(e) => {
                              const next = [...draftConfig.hero.proofItems];
                              next[idx] = { ...next[idx], title: e.target.value };
                              setDraftConfig({
                                ...draftConfig,
                                hero: { ...draftConfig.hero, proofItems: next },
                              });
                            }}
                            className={inputClass}
                          />
                          <input
                            type="text"
                            value={item.desc}
                            placeholder="Deskripsi singkat"
                            onChange={(e) => {
                              const next = [...draftConfig.hero.proofItems];
                              next[idx] = { ...next[idx], desc: e.target.value };
                              setDraftConfig({
                                ...draftConfig,
                                hero: { ...draftConfig.hero, proofItems: next },
                              });
                            }}
                            className={inputClass}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 2. PORTOFOLIO */}
            {editorTab === 'content' && activeSection === 'portfolio' && (
              <>
                <div>
                  <label className={labelClass}>Teks Kicker Section</label>
                  <input
                    type="text"
                    value={draftConfig.portfolio.kicker}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        portfolio: { ...draftConfig.portfolio, kicker: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Judul Section Portofolio</label>
                  <input
                    type="text"
                    value={draftConfig.portfolio.title}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        portfolio: { ...draftConfig.portfolio, title: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Deskripsi Singkat</label>
                  <textarea
                    rows={3}
                    value={draftConfig.portfolio.subtitle}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        portfolio: { ...draftConfig.portfolio, subtitle: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>

                <div className="p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] space-y-4">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftConfig.portfolio.showBeforeAfterSlider}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          portfolio: {
                            ...draftConfig.portfolio,
                            showBeforeAfterSlider: e.target.checked,
                          },
                        })
                      }
                    />
                    <span>Tampilkan Slider Pembanding Before & After</span>
                  </label>

                  {draftConfig.portfolio.showBeforeAfterSlider && (
                    <div className="space-y-4 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className={labelClass}>Label Kicker Slider</label>
                          <input
                            type="text"
                            value={draftConfig.portfolio.sliderKicker}
                            onChange={(e) =>
                              setDraftConfig({
                                ...draftConfig,
                                portfolio: { ...draftConfig.portfolio, sliderKicker: e.target.value },
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Judul Transformasi Before & After</label>
                          <input
                            type="text"
                            value={draftConfig.portfolio.sliderTitle || ''}
                            placeholder="Akad Nikah Modern Sundanese Siger"
                            onChange={(e) =>
                              setDraftConfig({
                                ...draftConfig,
                                portfolio: { ...draftConfig.portfolio, sliderTitle: e.target.value },
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div>
                        <label className={labelClass}>Deskripsi Slider Transformasi</label>
                        <textarea
                          rows={2}
                          value={draftConfig.portfolio.sliderDesc}
                          onChange={(e) =>
                            setDraftConfig({
                              ...draftConfig,
                              portfolio: { ...draftConfig.portfolio, sliderDesc: e.target.value },
                            })
                          }
                          className={inputClass}
                        />
                      </div>

                      {uploadError && (
                        <p className="text-xs text-[#CF1322] font-medium">{uploadError}</p>
                      )}

                      {/* Upload Gambar Before & After Side-by-Side */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* BEFORE IMAGE UPLOAD */}
                        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-800">
                              Gambar Sebelum Rias (Before)
                            </span>
                            {draftConfig.portfolio.sliderBeforeImage && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftConfig({
                                    ...draftConfig,
                                    portfolio: {
                                      ...draftConfig.portfolio,
                                      sliderBeforeImage: '',
                                    },
                                  })
                                }
                                className="text-[11px] text-[#CF1322] hover:underline"
                              >
                                Hapus
                              </button>
                            )}
                          </div>

                          <div className="aspect-4/3 rounded-lg overflow-hidden bg-[#F5F5F5] border border-[#E6EBF1] flex items-center justify-center">
                            {draftConfig.portfolio.sliderBeforeImage ? (
                              <img
                                src={draftConfig.portfolio.sliderBeforeImage}
                                alt="Preview Before"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-[11px] text-[#8C8C8C]">Belum ada gambar Before</span>
                            )}
                          </div>

                          <label className="w-full py-2 px-3 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5 transition-colors">
                            <Upload className="w-3.5 h-3.5 text-white" />
                            <span>Upload Gambar Before</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                try {
                                  setUploadError('');
                                  const uploaded = await uploadMediaAsset(file, {
                                    folder: 'portfolio',
                                  });
                                  setDraftConfig((prev) => ({
                                    ...prev,
                                    portfolio: {
                                      ...prev.portfolio,
                                      sliderBeforeImage: uploaded.url,
                                    },
                                  }));
                                } catch (err: unknown) {
                                  setUploadError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Gagal mengunggah gambar Before.'
                                  );
                                } finally {
                                  e.target.value = '';
                                }
                              }}
                            />
                          </label>

                          <input
                            type="text"
                            value={draftConfig.portfolio.sliderBeforeImage || ''}
                            placeholder="Atau tempel URL gambar Before..."
                            onChange={(e) =>
                              setDraftConfig({
                                ...draftConfig,
                                portfolio: {
                                  ...draftConfig.portfolio,
                                  sliderBeforeImage: e.target.value,
                                },
                              })
                            }
                            className={`${inputClass} font-sans text-xs`}
                          />
                        </div>

                        {/* AFTER IMAGE UPLOAD */}
                        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-800">
                              Gambar Setelah Rias (After)
                            </span>
                            {draftConfig.portfolio.sliderAfterImage && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftConfig({
                                    ...draftConfig,
                                    portfolio: {
                                      ...draftConfig.portfolio,
                                      sliderAfterImage: '',
                                    },
                                  })
                                }
                                className="text-[11px] text-[#CF1322] hover:underline"
                              >
                                Hapus
                              </button>
                            )}
                          </div>

                          <div className="aspect-4/3 rounded-lg overflow-hidden bg-[#F5F5F5] border border-[#E6EBF1] flex items-center justify-center">
                            {draftConfig.portfolio.sliderAfterImage ? (
                              <img
                                src={draftConfig.portfolio.sliderAfterImage}
                                alt="Preview After"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-[11px] text-[#8C8C8C]">Belum ada gambar After</span>
                            )}
                          </div>

                          <label className="w-full py-2 px-3 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5 transition-colors">
                            <Upload className="w-3.5 h-3.5 text-white" />
                            <span>Upload Gambar After</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                try {
                                  setUploadError('');
                                  const uploaded = await uploadMediaAsset(file, {
                                    folder: 'portfolio',
                                  });
                                  setDraftConfig((prev) => ({
                                    ...prev,
                                    portfolio: {
                                      ...prev.portfolio,
                                      sliderAfterImage: uploaded.url,
                                    },
                                  }));
                                } catch (err: unknown) {
                                  setUploadError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Gagal mengunggah gambar After.'
                                  );
                                } finally {
                                  e.target.value = '';
                                }
                              }}
                            />
                          </label>

                          <input
                            type="text"
                            value={draftConfig.portfolio.sliderAfterImage || ''}
                            placeholder="Atau tempel URL gambar After..."
                            onChange={(e) =>
                              setDraftConfig({
                                ...draftConfig,
                                portfolio: {
                                  ...draftConfig.portfolio,
                                  sliderAfterImage: e.target.value,
                                },
                              })
                            }
                            className={`${inputClass} font-sans text-xs`}
                          />
                        </div>
                      </div>

                      {/* Mini Live Interactive Slider Preview */}
                      {(draftConfig.portfolio.sliderBeforeImage || draftConfig.portfolio.sliderAfterImage) && (
                        <div className="pt-2 space-y-2">
                          <span className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                            Pratinjau Langsung Slider Before & After
                          </span>
                          <div className="relative w-full max-w-md aspect-4/3 rounded-xl overflow-hidden border border-[#E6EBF1] select-none bg-[#F5F5F5]">
                            <img
                              src={draftConfig.portfolio.sliderAfterImage || draftConfig.portfolio.sliderBeforeImage}
                              alt="Pratinjau After"
                              className="absolute inset-0 w-full h-full object-cover"
                            />
                            <div className="absolute top-2.5 right-2.5 bg-slate-900/75 text-white text-[10px] font-medium px-2 py-0.5 rounded z-10">
                              After
                            </div>
                            <div
                              className="absolute inset-0"
                              style={{ clipPath: `inset(0 ${100 - previewSliderPos}% 0 0)` }}
                            >
                              <img
                                src={draftConfig.portfolio.sliderBeforeImage || draftConfig.portfolio.sliderAfterImage}
                                alt="Pratinjau Before"
                                className="absolute inset-0 w-full h-full object-cover"
                              />
                              <div className="absolute top-2.5 left-2.5 bg-slate-900/75 text-white text-[10px] font-medium px-2 py-0.5 rounded z-10">
                                Before
                              </div>
                            </div>
                            <div
                              className="absolute top-0 bottom-0 w-0.5 bg-white shadow pointer-events-none z-10"
                              style={{ left: `${previewSliderPos}%` }}
                            >
                              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 bg-white rounded-full shadow flex items-center justify-center text-slate-800 border border-[#E6EBF1]">
                                <SlidersHorizontal className="w-3 h-3" />
                              </div>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="100"
                              value={previewSliderPos}
                              onChange={(e) => setPreviewSliderPos(Number(e.target.value))}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-20"
                              aria-label="Pratinjau Slider Before & After"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 3. ALASAN MEMILIH KAMI */}
            {editorTab === 'content' && activeSection === 'whyChooseUs' && (
              <>
                <div>
                  <label className={labelClass}>Teks Kicker</label>
                  <input
                    type="text"
                    value={draftConfig.whyChooseUs.kicker}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        whyChooseUs: { ...draftConfig.whyChooseUs, kicker: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Judul Section</label>
                  <input
                    type="text"
                    value={draftConfig.whyChooseUs.title}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        whyChooseUs: { ...draftConfig.whyChooseUs, title: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Deskripsi Pengantar</label>
                  <textarea
                    rows={2}
                    value={draftConfig.whyChooseUs.subtitle}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        whyChooseUs: { ...draftConfig.whyChooseUs, subtitle: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>

                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      Daftar Poin Keunggulan ({draftConfig.whyChooseUs.items.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftConfig({
                          ...draftConfig,
                          whyChooseUs: {
                            ...draftConfig.whyChooseUs,
                            items: [
                              ...draftConfig.whyChooseUs.items,
                              {
                                id: `why-${Date.now()}`,
                                title: 'Keunggulan Baru',
                                desc: 'Tuliskan penjelasan singkat keunggulan bisnis Anda di sini.',
                              },
                            ],
                          },
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-800 rounded-lg inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Poin</span>
                    </button>
                  </div>

                  {draftConfig.whyChooseUs.items.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      className="p-3.5 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono text-[#8C8C8C]">
                          Pilar #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = draftConfig.whyChooseUs.items.filter((_, i) => i !== idx);
                            setDraftConfig({
                              ...draftConfig,
                              whyChooseUs: { ...draftConfig.whyChooseUs, items: next },
                            });
                          }}
                          className="p-1 text-[#8C8C8C] hover:text-[#CF1322] rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) => {
                          const next = [...draftConfig.whyChooseUs.items];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setDraftConfig({
                            ...draftConfig,
                            whyChooseUs: { ...draftConfig.whyChooseUs, items: next },
                          });
                        }}
                        className={inputClass}
                        placeholder="Judul keunggulan"
                      />
                      <textarea
                        rows={2}
                        value={item.desc}
                        onChange={(e) => {
                          const next = [...draftConfig.whyChooseUs.items];
                          next[idx] = { ...next[idx], desc: e.target.value };
                          setDraftConfig({
                            ...draftConfig,
                            whyChooseUs: { ...draftConfig.whyChooseUs, items: next },
                          });
                        }}
                        className={inputClass}
                        placeholder="Penjelasan"
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* 4. LAYANAN KAMI */}
            {editorTab === 'content' && activeSection === 'services' && (
              <>
                <div>
                  <label className={labelClass}>Teks Kicker</label>
                  <input
                    type="text"
                    value={draftConfig.services.kicker}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        services: { ...draftConfig.services, kicker: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Judul Section Layanan</label>
                  <input
                    type="text"
                    value={draftConfig.services.title}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        services: { ...draftConfig.services, title: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Deskripsi Pengantar</label>
                  <textarea
                    rows={2}
                    value={draftConfig.services.subtitle}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        services: { ...draftConfig.services, subtitle: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>

                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      Daftar Kartu Layanan ({draftConfig.services.items.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftConfig({
                          ...draftConfig,
                          services: {
                            ...draftConfig.services,
                            items: [
                              ...draftConfig.services.items,
                              {
                                id: `srv-${Date.now()}`,
                                title: 'Layanan Baru',
                                subtitle: 'Konsep & Gaya Riasan',
                                desc: 'Deskripsi layanan tata rias terbaru Anda.',
                                tag: 'Baru',
                              },
                            ],
                          },
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-800 rounded-lg inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Layanan</span>
                    </button>
                  </div>

                  {draftConfig.services.items.map((srv, idx) => (
                    <div
                      key={srv.id || idx}
                      className="p-3.5 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono text-[#8C8C8C]">
                          Layanan #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = draftConfig.services.items.filter((_, i) => i !== idx);
                            setDraftConfig({
                              ...draftConfig,
                              services: { ...draftConfig.services, items: next },
                            });
                          }}
                          className="p-1 text-[#8C8C8C] hover:text-[#CF1322] rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={srv.title}
                          placeholder="Judul Layanan"
                          onChange={(e) => {
                            const next = [...draftConfig.services.items];
                            next[idx] = { ...next[idx], title: e.target.value };
                            setDraftConfig({
                              ...draftConfig,
                              services: { ...draftConfig.services, items: next },
                            });
                          }}
                          className={inputClass}
                        />
                        <input
                          type="text"
                          value={srv.tag}
                          placeholder="Label Kanan (mis. Populer)"
                          onChange={(e) => {
                            const next = [...draftConfig.services.items];
                            next[idx] = { ...next[idx], tag: e.target.value };
                            setDraftConfig({
                              ...draftConfig,
                              services: { ...draftConfig.services, items: next },
                            });
                          }}
                          className={inputClass}
                        />
                      </div>
                      <input
                        type="text"
                        value={srv.subtitle}
                        placeholder="Subjudul"
                        onChange={(e) => {
                          const next = [...draftConfig.services.items];
                          next[idx] = { ...next[idx], subtitle: e.target.value };
                          setDraftConfig({
                            ...draftConfig,
                            services: { ...draftConfig.services, items: next },
                          });
                        }}
                        className={inputClass}
                      />
                      <textarea
                        rows={2}
                        value={srv.desc}
                        placeholder="Deskripsi layanan"
                        onChange={(e) => {
                          const next = [...draftConfig.services.items];
                          next[idx] = { ...next[idx], desc: e.target.value };
                          setDraftConfig({
                            ...draftConfig,
                            services: { ...draftConfig.services, items: next },
                          });
                        }}
                        className={inputClass}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* 5. APA KATA MEREKA (ULASAN) */}
            {editorTab === 'content' && activeSection === 'reviews' && (
              <>
                <div>
                  <label className={labelClass}>Teks Kicker</label>
                  <input
                    type="text"
                    value={draftConfig.reviews.kicker}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        reviews: { ...draftConfig.reviews, kicker: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Judul Section Testimoni</label>
                  <input
                    type="text"
                    value={draftConfig.reviews.title}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        reviews: { ...draftConfig.reviews, title: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Deskripsi Singkat</label>
                  <textarea
                    rows={2}
                    value={draftConfig.reviews.subtitle}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        reviews: { ...draftConfig.reviews, subtitle: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>

                <div className="p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1]">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftConfig.reviews.allowSubmitReview}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          reviews: {
                            ...draftConfig.reviews,
                            allowSubmitReview: e.target.checked,
                          },
                        })
                      }
                    />
                    <span>Tampilkan Tombol "Tulis Ulasan" untuk Pengunjung Website</span>
                  </label>
                </div>
              </>
            )}

            {/* 6. HARGA DAN PAKET */}
            {editorTab === 'content' && activeSection === 'pricing' && (
              <>
                <div>
                  <label className={labelClass}>Teks Kicker</label>
                  <input
                    type="text"
                    value={draftConfig.pricing.kicker}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        pricing: { ...draftConfig.pricing, kicker: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Judul Section Harga & Paket</label>
                  <input
                    type="text"
                    value={draftConfig.pricing.title}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        pricing: { ...draftConfig.pricing, title: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Deskripsi Pengantar</label>
                  <textarea
                    rows={3}
                    value={draftConfig.pricing.subtitle}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        pricing: { ...draftConfig.pricing, subtitle: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Catatan Kaki (Di Bawah Kartu Paket)</label>
                  <input
                    type="text"
                    value={draftConfig.pricing.footnoteText}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        pricing: { ...draftConfig.pricing, footnoteText: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
              </>
            )}

            {/* 7. BLOG */}
            {editorTab === 'content' && activeSection === 'blog' && (
              <>
                <div>
                  <label className={labelClass}>Teks Kicker</label>
                  <input
                    type="text"
                    value={draftConfig.blog.kicker}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        blog: { ...draftConfig.blog, kicker: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Judul Section Blog</label>
                  <input
                    type="text"
                    value={draftConfig.blog.title}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        blog: { ...draftConfig.blog, title: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Deskripsi Pengantar</label>
                  <textarea
                    rows={2}
                    value={draftConfig.blog.subtitle}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        blog: { ...draftConfig.blog, subtitle: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>

                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      Daftar Artikel Blog ({draftConfig.blog.posts.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftConfig({
                          ...draftConfig,
                          blog: {
                            ...draftConfig.blog,
                            posts: [
                              ...draftConfig.blog.posts,
                              {
                                id: `blog-${Date.now()}`,
                                title: 'Tips Makeup Pengantin Terbaru',
                                category: 'Tips Kecantikan',
                                readTime: '3 Menit Baca',
                                date: 'Desember 2026',
                                image: '/src/assets/images/mua_hero_bridal_1796544176700.jpg',
                                snippet: 'Ringkasan singkat artikel terbaru untuk calon pengantin.',
                                content: ['Paragraf isi artikel dapat ditulis di sini.'],
                              },
                            ],
                          },
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-800 rounded-lg inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Artikel</span>
                    </button>
                  </div>

                  {draftConfig.blog.posts.map((post, idx) => (
                    <div
                      key={post.id || idx}
                      className="p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono text-[#8C8C8C]">
                          Artikel #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = draftConfig.blog.posts.filter((_, i) => i !== idx);
                            setDraftConfig({
                              ...draftConfig,
                              blog: { ...draftConfig.blog, posts: next },
                            });
                          }}
                          className="p-1 text-[#8C8C8C] hover:text-[#CF1322] rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={post.title}
                        placeholder="Judul Artikel"
                        onChange={(e) => {
                          const next = [...draftConfig.blog.posts];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setDraftConfig({
                            ...draftConfig,
                            blog: { ...draftConfig.blog, posts: next },
                          });
                        }}
                        className={inputClass}
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={post.category}
                          placeholder="Kategori"
                          onChange={(e) => {
                            const next = [...draftConfig.blog.posts];
                            next[idx] = { ...next[idx], category: e.target.value };
                            setDraftConfig({
                              ...draftConfig,
                              blog: { ...draftConfig.blog, posts: next },
                            });
                          }}
                          className={inputClass}
                        />
                        <input
                          type="text"
                          value={post.date}
                          placeholder="Tanggal"
                          onChange={(e) => {
                            const next = [...draftConfig.blog.posts];
                            next[idx] = { ...next[idx], date: e.target.value };
                            setDraftConfig({
                              ...draftConfig,
                              blog: { ...draftConfig.blog, posts: next },
                            });
                          }}
                          className={inputClass}
                        />
                        <input
                          type="text"
                          value={post.readTime}
                          placeholder="Durasi baca"
                          onChange={(e) => {
                            const next = [...draftConfig.blog.posts];
                            next[idx] = { ...next[idx], readTime: e.target.value };
                            setDraftConfig({
                              ...draftConfig,
                              blog: { ...draftConfig.blog, posts: next },
                            });
                          }}
                          className={inputClass}
                        />
                      </div>

                      <input
                        type="text"
                        value={post.image}
                        placeholder="URL Gambar Cover"
                        onChange={(e) => {
                          const next = [...draftConfig.blog.posts];
                          next[idx] = { ...next[idx], image: e.target.value };
                          setDraftConfig({
                            ...draftConfig,
                            blog: { ...draftConfig.blog, posts: next },
                          });
                        }}
                        className={`${inputClass} font-sans`}
                      />

                      <textarea
                        rows={2}
                        value={post.snippet}
                        placeholder="Ringkasan pendek"
                        onChange={(e) => {
                          const next = [...draftConfig.blog.posts];
                          next[idx] = { ...next[idx], snippet: e.target.value };
                          setDraftConfig({
                            ...draftConfig,
                            blog: { ...draftConfig.blog, posts: next },
                          });
                        }}
                        className={inputClass}
                      />

                      <textarea
                        rows={3}
                        value={post.content.join('\n\n')}
                        placeholder="Isi artikel (pisahkan paragraf dengan baris kosong)"
                        onChange={(e) => {
                          const next = [...draftConfig.blog.posts];
                          next[idx] = {
                            ...next[idx],
                            content: e.target.value
                              .split(/\n\s*\n/)
                              .map((p) => p.trim())
                              .filter(Boolean),
                          };
                          setDraftConfig({
                            ...draftConfig,
                            blog: { ...draftConfig.blog, posts: next },
                          });
                        }}
                        className={inputClass}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* 8. FAQ */}
            {editorTab === 'content' && activeSection === 'faq' && (
              <>
                <div>
                  <label className={labelClass}>Teks Kicker</label>
                  <input
                    type="text"
                    value={draftConfig.faq.kicker}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        faq: { ...draftConfig.faq, kicker: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Judul Section FAQ</label>
                  <input
                    type="text"
                    value={draftConfig.faq.title}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        faq: { ...draftConfig.faq, title: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Deskripsi Singkat</label>
                  <textarea
                    rows={2}
                    value={draftConfig.faq.subtitle}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        faq: { ...draftConfig.faq, subtitle: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>

                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      Daftar Tanya Jawab ({draftConfig.faq.items.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftConfig({
                          ...draftConfig,
                          faq: {
                            ...draftConfig.faq,
                            items: [
                              ...draftConfig.faq.items,
                              {
                                id: `faq-${Date.now()}`,
                                q: 'Pertanyaan baru?',
                                a: 'Jawaban lengkap untuk calon klien Anda.',
                              },
                            ],
                          },
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-800 rounded-lg inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah FAQ</span>
                    </button>
                  </div>

                  {draftConfig.faq.items.map((faq, idx) => (
                    <div
                      key={faq.id || idx}
                      className="p-3.5 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono text-[#8C8C8C]">
                          FAQ #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = draftConfig.faq.items.filter((_, i) => i !== idx);
                            setDraftConfig({
                              ...draftConfig,
                              faq: { ...draftConfig.faq, items: next },
                            });
                          }}
                          className="p-1 text-[#8C8C8C] hover:text-[#CF1322] rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={faq.q}
                        placeholder="Pertanyaan"
                        onChange={(e) => {
                          const next = [...draftConfig.faq.items];
                          next[idx] = { ...next[idx], q: e.target.value };
                          setDraftConfig({
                            ...draftConfig,
                            faq: { ...draftConfig.faq, items: next },
                          });
                        }}
                        className={inputClass}
                      />
                      <textarea
                        rows={2}
                        value={faq.a}
                        placeholder="Jawaban"
                        onChange={(e) => {
                          const next = [...draftConfig.faq.items];
                          next[idx] = { ...next[idx], a: e.target.value };
                          setDraftConfig({
                            ...draftConfig,
                            faq: { ...draftConfig.faq, items: next },
                          });
                        }}
                        className={inputClass}
                      />
                    </div>
                  ))}
                </div>

                <div className="p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftConfig.faq.showWhatsappCta}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          faq: { ...draftConfig.faq, showWhatsappCta: e.target.checked },
                        })
                      }
                    />
                    <span>Tampilkan Box Bantuan Chat WhatsApp di Bawah FAQ</span>
                  </label>
                  {draftConfig.faq.showWhatsappCta && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={draftConfig.faq.whatsappCtaTitle}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            faq: { ...draftConfig.faq, whatsappCtaTitle: e.target.value },
                          })
                        }
                        className={inputClass}
                        placeholder="Judul ajakan"
                      />
                      <input
                        type="text"
                        value={draftConfig.faq.whatsappCtaSubtitle}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            faq: { ...draftConfig.faq, whatsappCtaSubtitle: e.target.value },
                          })
                        }
                        className={inputClass}
                        placeholder="Subjudul ajakan"
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 9. FOOTER */}
            {editorTab === 'content' && activeSection === 'footer' && (
              <>
                <div>
                  <label className={labelClass}>Deskripsi Bisnis di Footer</label>
                  <textarea
                    rows={3}
                    value={draftConfig.footer.description}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        footer: { ...draftConfig.footer, description: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Teks Tombol CTA Footer</label>
                    <input
                      type="text"
                      value={draftConfig.footer.ctaButtonText}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          footer: { ...draftConfig.footer, ctaButtonText: e.target.value },
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Catatan Kecil Bawah Kanan</label>
                    <input
                      type="text"
                      value={draftConfig.footer.bottomNote}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          footer: { ...draftConfig.footer, bottomNote: e.target.value },
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelClass}>Teks Hak Cipta (Copyright)</label>
                  <input
                    type="text"
                    value={draftConfig.footer.copyrightText}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        footer: { ...draftConfig.footer, copyrightText: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </div>

                <div className="pt-3 border-t border-[#F0F0F0] space-y-3">
                  <div className="p-3.5 bg-[#FFFBE6] rounded-xl border border-[#FFE58F] text-xs text-[#AD6800] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#FAAD14] inline-block"></span>
                        <span>Terhubung dengan Menu Profil &amp; Alamat Bisnis</span>
                      </div>
                      {onOpenProfileSettings && (
                        <button
                          type="button"
                          onClick={onOpenProfileSettings}
                          className="text-[11px] font-semibold text-[#1677FF] hover:underline"
                        >
                          Edit Profil &amp; Alamat →
                        </button>
                      )}
                    </div>
                    <p className="text-[#D48806] text-[11px] leading-relaxed">
                      Informasi identitas bisnis, nomor WhatsApp publik, Instagram, jam operasional, serta alamat lengkap (Provinsi, Kota, Kecamatan, Desa, koordinat GPS) otomatis diambil dari menu <strong>Pengaturan Sistem → Profil &amp; Alamat</strong>.
                    </p>
                    <div className="pt-1.5 border-t border-[#FFE58F] text-[11px] font-mono text-slate-600 space-y-0.5">
                      <p><span className="text-[#8C8C8C]">Bisnis:</span> {profile.atelierName} ({profile.artistName})</p>
                      <p><span className="text-[#8C8C8C]">Alamat:</span> {[profile.studioAddress, profile.village ? `Kel. ${profile.village}` : null, profile.district ? `Kec. ${profile.district}` : null, profile.city, profile.province].filter(Boolean).join(', ') || 'Belum diatur'}</p>
                      {profile.latitude && profile.longitude && (
                        <p><span className="text-[#8C8C8C]">GPS:</span> {profile.latitude}, {profile.longitude}</p>
                      )}
                      <p><span className="text-[#8C8C8C]">WhatsApp:</span> +{profile.whatsappNumber || '-'} | <span className="text-[#8C8C8C]">Instagram:</span> {profile.instagramHandle || '-'}</p>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Section Stepper Footer */}
          <div className="px-5 py-4 border-t border-[#F0F0F0] bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIdx <= 0}
                onClick={() =>
                  currentIdx > 0 && setActiveSection(SECTION_ORDER[currentIdx - 1].key)
                }
                className="px-3 py-1.5 text-xs font-medium text-[#595959] bg-white border border-[#E6EBF1] rounded-lg hover:bg-[#F5F5F5] disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Sebelumnya</span>
              </button>

              <button
                type="button"
                disabled={currentIdx >= SECTION_ORDER.length - 1}
                onClick={() =>
                  currentIdx < SECTION_ORDER.length - 1 &&
                  setActiveSection(SECTION_ORDER[currentIdx + 1].key)
                }
                className="px-3 py-1.5 text-xs font-medium text-[#595959] bg-white border border-[#E6EBF1] rounded-lg hover:bg-[#F5F5F5] disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1"
              >
                <span>Selanjutnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg transition-colors inline-flex items-center gap-1.5 shadow-xs"
            >
              <Save className="w-3.5 h-3.5 text-white" />
              <span>Simpan Perubahan</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
