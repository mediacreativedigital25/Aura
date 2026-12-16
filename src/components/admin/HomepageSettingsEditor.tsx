import React, { useState, useEffect } from 'react';
import { HomepageConfig, HomepageSectionKey, MUAProfile, SectionStyleConfig } from '../../types/mua';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { isSectionStyleCustomized } from '../../lib/homepageStyles';
import { SectionStyleEditor } from './SectionStyleEditor';
import {
  Eye,
  EyeOff,
  Save,
  RotateCcw,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  ExternalLink,
  Upload,
  SlidersHorizontal,
  Palette,
  FileText,
} from 'lucide-react';

interface HomepageSettingsEditorProps {
  homepageConfig: HomepageConfig;
  profile: MUAProfile;
  onSaveHomepageConfig: (config: HomepageConfig) => void;
  onSaveProfile: (profile: MUAProfile) => void;
  onResetHomepageConfig: () => void;
  onPreviewHomepage: () => void;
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
  { key: 'whyChooseUs', number: '03', label: 'Alasan Memilih Kami', desc: 'Pilar keunggulan & standar studio' },
  { key: 'services', number: '04', label: 'Layanan Kami', desc: 'Daftar spesialisasi & kategori rias' },
  { key: 'reviews', number: '05', label: 'Apa Kata Mereka', desc: 'Header ulasan & izin kirim testimoni' },
  { key: 'pricing', number: '06', label: 'Harga dan Paket', desc: 'Header daftar harga & catatan kaki' },
  { key: 'blog', number: '07', label: 'Blog', desc: 'Header & artikel wawasan kecantikan' },
  { key: 'faq', number: '08', label: 'FAQ', desc: 'Daftar tanya jawab & CTA WhatsApp' },
  { key: 'footer', number: '09', label: 'Footer', desc: 'Tentang studio, kontak & hak cipta' },
];

export const HomepageSettingsEditor: React.FC<HomepageSettingsEditorProps> = ({
  homepageConfig,
  profile,
  onSaveHomepageConfig,
  onSaveProfile,
  onResetHomepageConfig,
  onPreviewHomepage,
}) => {
  const [draftConfig, setDraftConfig] = useState<HomepageConfig>(homepageConfig);
  const [draftProfile, setDraftProfile] = useState<MUAProfile>(profile);
  const [activeSection, setActiveSection] = useState<SectionKey>('hero');
  const [editorTab, setEditorTab] = useState<'content' | 'style'>('content');
  const [savedNotice, setSavedNotice] = useState<string>('');
  const [uploadError, setUploadError] = useState<string>('');
  const [previewSliderPos, setPreviewSliderPos] = useState<number>(50);

  useEffect(() => {
    setDraftConfig(homepageConfig);
  }, [homepageConfig]);

  useEffect(() => {
    setDraftProfile(profile);
  }, [profile]);

  const currentIdx = SECTION_ORDER.findIndex((s) => s.key === activeSection);
  const currentMeta = SECTION_ORDER[currentIdx] || SECTION_ORDER[0];

  const handleSave = () => {
    onSaveHomepageConfig(draftConfig);
    onSaveProfile(draftProfile);
    setSavedNotice('Pengaturan tampilan beranda berhasil disimpan dan langsung aktif di halaman utama.');
    setTimeout(() => setSavedNotice(''), 4000);
  };

  const handleReset = () => {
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
          buttonText: draftConfig.faq.showWhatsappCta ? 'Chat WhatsApp Studio' : undefined,
        };
      case 'footer':
        return {
          kicker: draftProfile.artistName ? `Lead Artist: ${draftProfile.artistName}` : undefined,
          heading: draftProfile.atelierName,
          body: draftProfile.tagline || draftConfig.footer.description,
          buttonText: draftConfig.footer.ctaButtonText,
        };
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400';
  const labelClass = 'block text-xs font-semibold text-stone-700 mb-1';

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200/90 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-serif text-lg sm:text-xl font-normal text-stone-950">
            Pengaturan Tampilan Beranda Per Section
          </h3>
          <p className="text-xs text-stone-600 mt-1">
            Kelola visibilitas, judul, teks, gambar, dan konten setiap bagian beranda dari urutan pertama hingga akhir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="px-3 py-2 text-xs font-medium text-stone-600 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default</span>
          </button>

          <button
            type="button"
            onClick={onPreviewHomepage}
            className="px-3 py-2 text-xs font-medium text-stone-700 hover:text-stone-950 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Lihat Beranda</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
          >
            <Save className="w-3.5 h-3.5 text-amber-200" />
            <span>Simpan Perubahan</span>
          </button>
        </div>
      </div>

      {/* Saved Toast */}
      {savedNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* 2-Column Layout: Left Ordered Section Outline (1-9), Right Form Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Ordered Section List (Hero -> Footer) */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-stone-200/90 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-200/80 bg-stone-100/70">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-700">
              Urutan Section Beranda (1 – 9)
            </span>
          </div>
          <div className="divide-y divide-stone-100">
            {SECTION_ORDER.map((sec) => {
              const isActive = activeSection === sec.key;
              const isVisible = draftConfig[sec.key].visible;
              const hasCustomStyle = isSectionStyleCustomized(draftConfig[sec.key]?.style);
              return (
                <div
                  key={sec.key}
                  className={`flex items-center justify-between gap-2 px-3.5 py-3 transition-colors ${
                    isActive ? 'bg-stone-900 text-white' : 'hover:bg-stone-50 text-stone-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSection(sec.key)}
                    className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                  >
                    <span
                      className={`font-mono text-[11px] mt-0.5 shrink-0 ${
                        isActive ? 'text-amber-200' : 'text-stone-400'
                      }`}
                    >
                      {sec.number}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{sec.label}</p>
                      <p
                        className={`text-[11px] truncate ${
                          isActive ? 'text-stone-300' : 'text-stone-500'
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
                            ? 'text-amber-300 hover:bg-stone-800'
                            : 'text-amber-700 hover:bg-amber-50'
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
                            ? 'text-emerald-300 hover:bg-stone-800'
                            : 'text-stone-400 hover:bg-stone-800'
                          : isVisible
                          ? 'text-emerald-700 hover:bg-emerald-50'
                          : 'text-stone-400 hover:bg-stone-100'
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
        <div className="lg:col-span-8 bg-white rounded-xl border border-stone-200/90 shadow-xs overflow-hidden">
          {/* Active Section Header */}
          <div className="px-5 py-4 border-b border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-stone-50/60">
            <div>
              <span className="text-[11px] font-mono font-semibold text-stone-600 uppercase tracking-wider">
                Section {currentMeta.number} dari 09
              </span>
              <h4 className="font-serif text-xl font-normal text-stone-950">
                {currentMeta.label}
              </h4>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-stone-700 bg-white px-3 py-1.5 rounded-lg border border-stone-200">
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
                className="rounded border-stone-300 text-stone-900 focus:ring-stone-400"
              />
              <span>
                {draftConfig[activeSection]?.visible ? 'Tampil di Beranda' : 'Disembunyikan'}
              </span>
            </label>
          </div>

          {/* Section Mode Switcher: Isi & Konten vs Font, Warna & Ukuran */}
          <div className="px-5 py-2.5 border-b border-stone-200/80 bg-white flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
              <button
                type="button"
                onClick={() => setEditorTab('content')}
                className={`h-8 px-3 text-xs font-medium rounded-md transition-all inline-flex items-center gap-1.5 whitespace-nowrap ${
                  editorTab === 'content'
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'text-stone-700 hover:text-stone-900'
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
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'text-stone-700 hover:text-stone-900'
                }`}
              >
                <Palette className="w-3.5 h-3.5 shrink-0" />
                <span>Font, Warna &amp; Ukuran</span>
                {isSectionStyleCustomized(draftConfig[activeSection]?.style) && (
                  <span className="text-[10px] font-semibold text-amber-300">· Kustom</span>
                )}
              </button>
            </div>

            <span className="text-[11px] text-stone-500">
              {editorTab === 'style'
                ? `Mengatur gaya visual khusus section ${currentMeta.label}`
                : `Mengatur teks, gambar & daftar isi section ${currentMeta.label}`}
            </span>
          </div>

          {/* Section Specific Forms or Style Editor */}
          <div className="p-5 sm:p-6 space-y-5">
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Nama Brand / Atelier</label>
                    <input
                      type="text"
                      value={draftProfile.atelierName}
                      onChange={(e) => setDraftProfile({ ...draftProfile, atelierName: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Nama Lead MUA</label>
                    <input
                      type="text"
                      value={draftProfile.artistName}
                      onChange={(e) => setDraftProfile({ ...draftProfile, artistName: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* LOGO BRAND UPLOAD */}
                <div className="p-4 rounded-xl bg-stone-50 border border-stone-200/90 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-stone-800 block">
                        Logo Brand (Navbar, Footer, Dashboard &amp; Faktur)
                      </span>
                      <span className="text-[11px] text-stone-500">
                        Unggah gambar logo (PNG transparan, SVG, JPG, WebP) atau tempel URL gambar logo.
                      </span>
                    </div>
                    {draftProfile.brandLogo && (
                      <button
                        type="button"
                        onClick={() => setDraftProfile({ ...draftProfile, brandLogo: '' })}
                        className="text-[11px] text-rose-600 hover:underline font-medium shrink-0"
                      >
                        Hapus Logo
                      </button>
                    )}
                  </div>

                  {uploadError && (
                    <p className="text-xs text-rose-600 font-medium">{uploadError}</p>
                  )}

                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                    <div className="w-20 h-20 rounded-xl border border-stone-200 bg-white flex items-center justify-center p-2 shrink-0 overflow-hidden">
                      {draftProfile.brandLogo ? (
                        <img
                          src={draftProfile.brandLogo}
                          alt={`Logo ${draftProfile.atelierName}`}
                          className="max-w-full max-h-full object-contain"
                        />
                      ) : (
                        <span className="text-[10px] text-stone-400 text-center leading-tight">
                          Belum ada logo
                        </span>
                      )}
                    </div>

                    <div className="flex-1 w-full space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="px-3.5 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                          <Upload className="w-3.5 h-3.5 text-amber-200" />
                          <span>{draftProfile.brandLogo ? 'Ganti Gambar Logo' : 'Upload Gambar Logo'}</span>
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
                                  folder: 'logos',
                                  maxWidth: 480,
                                  quality: 0.92,
                                  preserveTransparency: true,
                                });
                                setDraftProfile((prev) => ({
                                  ...prev,
                                  brandLogo: uploaded.url,
                                }));
                              } catch (err: unknown) {
                                setUploadError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Gagal mengunggah gambar logo.'
                                );
                              } finally {
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>
                      </div>

                      <input
                        type="text"
                        value={draftProfile.brandLogo || ''}
                        placeholder="Atau tempel URL gambar logo (https://...)"
                        onChange={(e) => setDraftProfile({ ...draftProfile, brandLogo: e.target.value })}
                        className={`${inputClass} font-mono text-[11px]`}
                      />
                    </div>
                  </div>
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
                    <label className={labelClass}>URL Foto Utama Hero</label>
                    <input
                      type="text"
                      value={draftProfile.heroImage}
                      onChange={(e) => setDraftProfile({ ...draftProfile, heroImage: e.target.value })}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>URL Foto Profil MUA</label>
                    <input
                      type="text"
                      value={draftProfile.portraitImage}
                      onChange={(e) => setDraftProfile({ ...draftProfile, portraitImage: e.target.value })}
                      className={`${inputClass} font-mono`}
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
                <div className="p-4 bg-stone-50 rounded-xl border border-stone-200/80 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-stone-800 cursor-pointer">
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

                <div className="p-4 bg-stone-50 rounded-xl border border-stone-200/80 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-stone-800 cursor-pointer">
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
                        <div key={idx} className="p-3 bg-white rounded-lg border border-stone-200 space-y-2">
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

                <div className="p-4 bg-stone-50 rounded-xl border border-stone-200/80 space-y-4">
                  <label className="flex items-center gap-2 text-xs font-semibold text-stone-800 cursor-pointer">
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
                        <p className="text-xs text-rose-600 font-medium">{uploadError}</p>
                      )}

                      {/* Upload Gambar Before & After Side-by-Side */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* BEFORE IMAGE UPLOAD */}
                        <div className="bg-white p-3.5 rounded-xl border border-stone-200 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-stone-800">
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
                                className="text-[11px] text-rose-600 hover:underline"
                              >
                                Hapus
                              </button>
                            )}
                          </div>

                          <div className="aspect-4/3 rounded-lg overflow-hidden bg-stone-100 border border-stone-200 flex items-center justify-center">
                            {draftConfig.portfolio.sliderBeforeImage ? (
                              <img
                                src={draftConfig.portfolio.sliderBeforeImage}
                                alt="Preview Before"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-[11px] text-stone-400">Belum ada gambar Before</span>
                            )}
                          </div>

                          <label className="w-full py-2 px-3 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5 transition-colors">
                            <Upload className="w-3.5 h-3.5 text-amber-200" />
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
                            className={`${inputClass} font-mono text-[11px]`}
                          />
                        </div>

                        {/* AFTER IMAGE UPLOAD */}
                        <div className="bg-white p-3.5 rounded-xl border border-stone-200 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-stone-800">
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
                                className="text-[11px] text-rose-600 hover:underline"
                              >
                                Hapus
                              </button>
                            )}
                          </div>

                          <div className="aspect-4/3 rounded-lg overflow-hidden bg-stone-100 border border-stone-200 flex items-center justify-center">
                            {draftConfig.portfolio.sliderAfterImage ? (
                              <img
                                src={draftConfig.portfolio.sliderAfterImage}
                                alt="Preview After"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-[11px] text-stone-400">Belum ada gambar After</span>
                            )}
                          </div>

                          <label className="w-full py-2 px-3 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium cursor-pointer flex items-center justify-center gap-1.5 transition-colors">
                            <Upload className="w-3.5 h-3.5 text-amber-200" />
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
                            className={`${inputClass} font-mono text-[11px]`}
                          />
                        </div>
                      </div>

                      {/* Mini Live Interactive Slider Preview */}
                      {(draftConfig.portfolio.sliderBeforeImage || draftConfig.portfolio.sliderAfterImage) && (
                        <div className="pt-2 space-y-2">
                          <span className="block text-[11px] font-semibold text-stone-600 uppercase tracking-wider">
                            Pratinjau Langsung Slider Before & After
                          </span>
                          <div className="relative w-full max-w-md aspect-4/3 rounded-xl overflow-hidden border border-stone-200 select-none bg-stone-100">
                            <img
                              src={draftConfig.portfolio.sliderAfterImage || draftConfig.portfolio.sliderBeforeImage}
                              alt="Pratinjau After"
                              className="absolute inset-0 w-full h-full object-cover"
                            />
                            <div className="absolute top-2.5 right-2.5 bg-stone-900/80 text-white text-[10px] font-medium px-2 py-0.5 rounded z-10">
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
                              <div className="absolute top-2.5 left-2.5 bg-stone-900/80 text-white text-[10px] font-medium px-2 py-0.5 rounded z-10">
                                Before
                              </div>
                            </div>
                            <div
                              className="absolute top-0 bottom-0 w-0.5 bg-white shadow pointer-events-none z-10"
                              style={{ left: `${previewSliderPos}%` }}
                            >
                              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 bg-white rounded-full shadow flex items-center justify-center text-stone-800 border border-stone-200">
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
                    <span className="text-xs font-semibold text-stone-800">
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
                                desc: 'Tuliskan penjelasan singkat keunggulan studio Anda di sini.',
                              },
                            ],
                          },
                        })
                      }
                      className="px-2.5 py-1.5 text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Poin</span>
                    </button>
                  </div>

                  {draftConfig.whyChooseUs.items.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/80 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono text-stone-400">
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
                          className="p-1 text-stone-400 hover:text-rose-600 rounded"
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
                    <span className="text-xs font-semibold text-stone-800">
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
                      className="px-2.5 py-1.5 text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Layanan</span>
                    </button>
                  </div>

                  {draftConfig.services.items.map((srv, idx) => (
                    <div
                      key={srv.id || idx}
                      className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/80 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono text-stone-400">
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
                          className="p-1 text-stone-400 hover:text-rose-600 rounded"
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

                <div className="p-4 bg-stone-50 rounded-xl border border-stone-200/80">
                  <label className="flex items-center gap-2 text-xs font-semibold text-stone-800 cursor-pointer">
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
                    <span className="text-xs font-semibold text-stone-800">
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
                      className="px-2.5 py-1.5 text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Artikel</span>
                    </button>
                  </div>

                  {draftConfig.blog.posts.map((post, idx) => (
                    <div
                      key={post.id || idx}
                      className="p-4 bg-stone-50 rounded-xl border border-stone-200/80 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono text-stone-400">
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
                          className="p-1 text-stone-400 hover:text-rose-600 rounded"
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
                        className={`${inputClass} font-mono`}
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
                    <span className="text-xs font-semibold text-stone-800">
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
                      className="px-2.5 py-1.5 text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah FAQ</span>
                    </button>
                  </div>

                  {draftConfig.faq.items.map((faq, idx) => (
                    <div
                      key={faq.id || idx}
                      className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/80 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono text-stone-400">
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
                          className="p-1 text-stone-400 hover:text-rose-600 rounded"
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

                <div className="p-4 bg-stone-50 rounded-xl border border-stone-200/80 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-stone-800 cursor-pointer">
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
                  <label className={labelClass}>Deskripsi Studio di Footer</label>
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

                <div className="pt-3 border-t border-stone-100 space-y-3">
                  <div className="p-3.5 bg-amber-50/60 rounded-xl border border-amber-200/80 text-xs text-amber-900 space-y-1.5">
                    <div className="font-semibold flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-600 inline-block"></span>
                      <span>Terhubung dengan Menu Profil &amp; Alamat (Owner)</span>
                    </div>
                    <p className="text-amber-800 text-[11px] leading-relaxed">
                      Informasi identitas studio, nomor WhatsApp publik, Instagram, jam operasional, serta alamat lengkap (dari Provinsi, Kota, Kecamatan, Desa, hingga koordinat GPS) otomatis diambil dari menu <strong>Setting → Profil &amp; Alamat</strong> agar selalu konsisten di seluruh halaman.
                    </p>
                    <div className="pt-1.5 border-t border-amber-200/60 text-[11px] font-mono text-stone-600 space-y-0.5">
                      <p><span className="text-stone-400">Studio:</span> {draftProfile.atelierName} ({draftProfile.artistName})</p>
                      <p><span className="text-stone-400">Alamat:</span> {[draftProfile.studioAddress, draftProfile.village ? `Kel. ${draftProfile.village}` : null, draftProfile.district ? `Kec. ${draftProfile.district}` : null, draftProfile.city, draftProfile.province].filter(Boolean).join(', ') || 'Belum diatur'}</p>
                      {draftProfile.latitude && draftProfile.longitude && (
                        <p><span className="text-stone-400">GPS:</span> {draftProfile.latitude}, {draftProfile.longitude}</p>
                      )}
                      <p><span className="text-stone-400">WhatsApp:</span> +{draftProfile.whatsappNumber || '-'} | <span className="text-stone-400">Instagram:</span> {draftProfile.instagramHandle || '-'}</p>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Section Stepper Footer */}
          <div className="px-5 py-4 border-t border-stone-100 bg-stone-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIdx <= 0}
                onClick={() =>
                  currentIdx > 0 && setActiveSection(SECTION_ORDER[currentIdx - 1].key)
                }
                className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-100 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1"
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
                className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-200 rounded-lg hover:bg-stone-100 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1"
              >
                <span>Selanjutnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors inline-flex items-center gap-1.5 shadow-xs"
            >
              <Save className="w-3.5 h-3.5 text-amber-200" />
              <span>Simpan Perubahan</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
