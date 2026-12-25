import React, { useState, useEffect, useMemo } from 'react';
import { MUAProfile } from '../../types/mua';
import {
  Building2,
  Save,
  RotateCcw,
  ExternalLink,
  MapPin,
  Phone,
  CheckCircle2,
  AlertCircle,
  Upload,
  Route,
  Trash2,
  Info,
  ChevronDown,
  ChevronUp,
  FileText,
  Plus,
} from 'lucide-react';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { WilayahSelector } from '../common/WilayahSelector';
import { generateGoogleMapsUrl } from '../../lib/wilayah';
import { getSafeHref } from '../../lib/safeUrl';
import { useConfirm } from '../common/ConfirmDialog';
import {
  INDONESIA_TIMEZONE_OPTIONS,
  IndonesiaTimezone,
  detectIndonesiaTimezoneFromLocation,
  getTimezoneAbbr,
  isValidIndonesiaTimezone,
  resolveTenantTimezone,
} from '../../lib/timezone';

interface StudioProfileEditorProps {
  profile: MUAProfile;
  onSaveProfile: (profile: MUAProfile) => void;
  onPreviewHomepage: () => void;
}

type ProfileTabKey = 'profile' | 'address';

interface ProfileDraft {
  atelierName: string;
  artistName: string;
  brandLogo: string;
  tagline: string;
  bio: string;
  whatsappNumber: string;
  ownerNotificationPhone: string;
  instagramHandle: string;
  operationalHours: string;
  dpPercentage: number;
  portraitImage: string;
  heroImage: string;
  termsAndConditions: string[];
}

interface AddressDraft {
  province: string;
  city: string;
  district: string;
  village: string;
  studioAddress: string;
  latitude: string;
  longitude: string;
  mapsUrl: string;
  timezone: IndonesiaTimezone | '';
}

const pickProfileDraft = (p: MUAProfile): ProfileDraft => ({
  atelierName: p.atelierName || '',
  artistName: p.artistName || '',
  brandLogo: p.brandLogo || '',
  tagline: p.tagline || '',
  bio: p.bio || '',
  whatsappNumber: p.whatsappNumber || '',
  ownerNotificationPhone: p.ownerNotificationPhone || '',
  instagramHandle: p.instagramHandle || '',
  operationalHours: p.operationalHours || '',
  dpPercentage: p.dpPercentage ?? 30,
  portraitImage: p.portraitImage || '',
  heroImage: p.heroImage || '',
  termsAndConditions: Array.isArray(p.termsAndConditions)
    ? p.termsAndConditions.map((t) => String(t || ''))
    : [],
});

const pickAddressDraft = (p: MUAProfile): AddressDraft => ({
  province: p.province || '',
  city: p.city || '',
  district: p.district || '',
  village: p.village || '',
  studioAddress: p.studioAddress || '',
  latitude: p.latitude || '',
  longitude: p.longitude || '',
  mapsUrl: p.mapsUrl || '',
  timezone: isValidIndonesiaTimezone(p.timezone) ? p.timezone : '',
});

export const StudioProfileEditor: React.FC<StudioProfileEditorProps> = ({
  profile,
  onSaveProfile,
  onPreviewHomepage,
}) => {
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<ProfileTabKey>('profile');
  const [profileDraft, setProfileDraft] = useState<ProfileDraft>(() => pickProfileDraft(profile));
  const [addressDraft, setAddressDraft] = useState<AddressDraft>(() => pickAddressDraft(profile));
  const [profileNotice, setProfileNotice] = useState<string>('');
  const [addressNotice, setAddressNotice] = useState<string>('');
  const [validationError, setValidationError] = useState<string>('');
  const [uploadError, setUploadError] = useState<string>('');
  const [isUploadingLogo, setIsUploadingLogo] = useState<boolean>(false);
  const [isUploadingPortrait, setIsUploadingPortrait] = useState<boolean>(false);
  const [isUploadingHero, setIsUploadingHero] = useState<boolean>(false);
  const [showLogoGuide, setShowLogoGuide] = useState<boolean>(true);

  // Sinkronkan hanya bagian profil saat field profil berubah, tanpa menghapus draf alamat yang belum disimpan
  useEffect(() => {
    setProfileDraft(pickProfileDraft(profile));
  }, [
    profile.atelierName,
    profile.artistName,
    profile.brandLogo,
    profile.tagline,
    profile.bio,
    profile.whatsappNumber,
    profile.ownerNotificationPhone,
    profile.instagramHandle,
    profile.operationalHours,
    profile.dpPercentage,
    profile.portraitImage,
    profile.heroImage,
    JSON.stringify(profile.termsAndConditions || []),
  ]);

  // Sinkronkan hanya bagian alamat saat field alamat berubah, tanpa menghapus draf profil yang belum disimpan
  useEffect(() => {
    setAddressDraft(pickAddressDraft(profile));
  }, [
    profile.province,
    profile.city,
    profile.district,
    profile.village,
    profile.studioAddress,
    profile.latitude,
    profile.longitude,
    profile.mapsUrl,
    profile.timezone,
  ]);

  const isProfileDirty = useMemo(() => {
    const saved = pickProfileDraft(profile);
    return JSON.stringify(profileDraft) !== JSON.stringify(saved);
  }, [profileDraft, profile]);

  const isAddressDirty = useMemo(() => {
    const saved = pickAddressDraft(profile);
    return JSON.stringify(addressDraft) !== JSON.stringify(saved);
  }, [addressDraft, profile]);

  const handleSaveProfileTab = () => {
    setValidationError('');
    if (!profileDraft.atelierName.trim() || !profileDraft.artistName.trim()) {
      setValidationError('Nama Bisnis / Brand dan Nama Pemilik / Lead wajib diisi.');
      return;
    }

    const cleanedTerms = profileDraft.termsAndConditions
      .map((item) => item.trim())
      .filter(Boolean);

    onSaveProfile({
      ...profile,
      atelierName: profileDraft.atelierName.trim(),
      artistName: profileDraft.artistName.trim(),
      brandLogo: profileDraft.brandLogo.trim() || undefined,
      tagline: profileDraft.tagline,
      bio: profileDraft.bio,
      whatsappNumber: profileDraft.whatsappNumber.trim(),
      ownerNotificationPhone: profileDraft.ownerNotificationPhone.trim() || undefined,
      instagramHandle: profileDraft.instagramHandle.trim(),
      operationalHours: profileDraft.operationalHours,
      dpPercentage: Math.min(100, Math.max(1, Number(profileDraft.dpPercentage) || 30)),
      portraitImage: profileDraft.portraitImage,
      heroImage: profileDraft.heroImage,
      termsAndConditions: cleanedTerms,
    });
    setProfileNotice('Perubahan Profil Bisnis berhasil disimpan.');
    setTimeout(() => setProfileNotice(''), 4000);
  };

  const handleResetProfileTab = async () => {
    const ok = await confirm({
      title: 'Reset Draf Profil Bisnis?',
      description: 'Perubahan yang belum disimpan pada tab Profil Bisnis akan dibuang dan dikembalikan ke data tersimpan.',
      variant: 'warning',
      confirmLabel: 'Ya, Reset',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;
    setProfileDraft(pickProfileDraft(profile));
    setValidationError('');
    setUploadError('');
    setProfileNotice('Draf Profil Bisnis dikembalikan ke data tersimpan.');
    setTimeout(() => setProfileNotice(''), 3000);
  };

  const handleSaveAddressTab = () => {
    setValidationError('');
    if (!addressDraft.city.trim() || !addressDraft.studioAddress.trim()) {
      setValidationError('Kabupaten / Kota dan Detail Alamat wajib diisi.');
      return;
    }

    const resolvedTz = isValidIndonesiaTimezone(addressDraft.timezone)
      ? addressDraft.timezone
      : detectIndonesiaTimezoneFromLocation(addressDraft.province, addressDraft.city);

    onSaveProfile({
      ...profile,
      province: addressDraft.province.trim() || undefined,
      city: addressDraft.city.trim(),
      district: addressDraft.district.trim() || undefined,
      village: addressDraft.village.trim() || undefined,
      studioAddress: addressDraft.studioAddress.trim(),
      latitude: addressDraft.latitude.trim() || undefined,
      longitude: addressDraft.longitude.trim() || undefined,
      mapsUrl: addressDraft.mapsUrl.trim() || undefined,
      timezone: resolvedTz,
    });
    setAddressNotice(
      `Perubahan Alamat & Zona Waktu (${getTimezoneAbbr(resolvedTz)}) berhasil disimpan.`
    );
    setTimeout(() => setAddressNotice(''), 4000);
  };

  const handleResetAddressTab = async () => {
    const ok = await confirm({
      title: 'Reset Draf Alamat & Lokasi?',
      description: 'Perubahan yang belum disimpan pada tab Alamat & Lokasi akan dibuang dan dikembalikan ke data tersimpan.',
      variant: 'warning',
      confirmLabel: 'Ya, Reset',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;
    setAddressDraft(pickAddressDraft(profile));
    setValidationError('');
    setAddressNotice('Draf Alamat & Lokasi dikembalikan ke data tersimpan.');
    setTimeout(() => setAddressNotice(''), 3000);
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    targetField: 'portraitImage' | 'heroImage' | 'brandLogo'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (targetField === 'brandLogo') setIsUploadingLogo(true);
    if (targetField === 'portraitImage') setIsUploadingPortrait(true);
    if (targetField === 'heroImage') setIsUploadingHero(true);
    setUploadError('');

    try {
      const uploaded = await uploadMediaAsset(
        file,
        targetField === 'brandLogo'
          ? { folder: 'logos', maxWidth: 480, quality: 0.92, preserveTransparency: true }
          : { folder: 'hero' }
      );
      if (uploaded?.url) {
        setProfileDraft((prev) => ({
          ...prev,
          [targetField]: uploaded.url,
        }));
      } else {
        throw new Error('Gagal mengunggah gambar.');
      }
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Terjadi kesalahan saat mengunggah.');
    } finally {
      if (targetField === 'brandLogo') setIsUploadingLogo(false);
      if (targetField === 'portraitImage') setIsUploadingPortrait(false);
      if (targetField === 'heroImage') setIsUploadingHero(false);
      e.target.value = '';
    }
  };

  const switchTab = (tab: ProfileTabKey) => {
    setActiveTab(tab);
    setValidationError('');
  };

  const inputClass =
    'w-full px-3 py-2 text-xs border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none focus:ring-1 focus:ring-[#1677FF]/25 focus:border-[#1677FF]';
  const labelClass = 'block text-xs font-semibold text-[#595959] mb-1';

  const currentNotice = activeTab === 'profile' ? profileNotice : addressNotice;
  const formattedFullAddress = [
    addressDraft.studioAddress.trim(),
    addressDraft.village.trim() ? `Kel. ${addressDraft.village.trim()}` : '',
    addressDraft.district.trim() ? `Kec. ${addressDraft.district.trim()}` : '',
    addressDraft.city.trim(),
    addressDraft.province.trim(),
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="space-y-4">
      {/* Tab Navigation Header */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] px-3 sm:px-4 pt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Pengaturan Profil dan Alamat">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            onClick={() => switchTab('profile')}
            className={`relative px-4 py-3 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors ${
              activeTab === 'profile'
                ? 'border-[#1677FF] text-[#1677FF]'
                : 'border-transparent text-[#595959] hover:text-[#262626]'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Profil Bisnis</span>
            {isProfileDirty && (
              <span
                className="w-2 h-2 rounded-full bg-[#FAAD14]"
                title="Ada perubahan Profil Bisnis yang belum disimpan"
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'address'}
            onClick={() => switchTab('address')}
            className={`relative px-4 py-3 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors ${
              activeTab === 'address'
                ? 'border-[#1677FF] text-[#1677FF]'
                : 'border-transparent text-[#595959] hover:text-[#262626]'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Alamat &amp; Lokasi</span>
            {isAddressDirty && (
              <span
                className="w-2 h-2 rounded-full bg-[#FAAD14]"
                title="Ada perubahan Alamat & Lokasi yang belum disimpan"
              />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={onPreviewHomepage}
          className="mb-2 h-8 px-3 text-xs font-medium text-[#595959] hover:text-[#1677FF] bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Lihat Website</span>
        </button>
      </div>

      {currentNotice && (
        <div className="p-3 bg-[#F6FFED] border border-[#B7EB8F] text-[#237804] rounded-xl text-xs font-medium flex items-center gap-2 shadow-xs">
          <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0" />
          <span>{currentNotice}</span>
        </div>
      )}

      {validationError && (
        <div className="p-3 bg-[#FFF1F0] border border-[#FFA39E] text-[#A8071A] rounded-xl text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-[#CF1322] shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {uploadError && activeTab === 'profile' && (
        <div className="p-3 bg-[#FFF1F0] border border-[#FFA39E] text-[#A8071A] rounded-xl text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-[#CF1322] shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* TAB 1: PROFIL STUDIO */}
      {activeTab === 'profile' && (
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-6">
          {/* Header Simpan Khusus Tab Profil */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#F0F0F0]">
            <div>
              <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                Pengaturan Profil &amp; Branding Bisnis
              </h4>
              <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                {isProfileDirty
                  ? 'Ada perubahan profil yang belum disimpan.'
                  : 'Sumber data utama identitas, logo brand, kontak WhatsApp, jam operasional, dan foto utama.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetProfileTab}
                disabled={!isProfileDirty}
                className="h-9 px-3.5 text-xs font-medium text-[#595959] hover:text-[#1677FF] disabled:opacity-40 disabled:pointer-events-none bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Batalkan</span>
              </button>
              <button
                type="button"
                onClick={handleSaveProfileTab}
                className="h-9 px-4 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
              >
                <Save className="w-3.5 h-3.5 text-white" />
                <span>Simpan Profil Bisnis</span>
              </button>
            </div>
          </div>

          {/* Identitas & Logo Brand */}
          <div className="space-y-4">
            <h5 className="font-sans text-sm font-semibold text-[#262626] pb-2 border-b border-[#E6EBF1] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#1677FF]" />
              <span>Identitas &amp; Logo Brand Bisnis</span>
            </h5>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Nama Bisnis / Brand *</label>
                <input
                  type="text"
                  value={profileDraft.atelierName}
                  onChange={(e) => setProfileDraft({ ...profileDraft, atelierName: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Nama Pemilik / Penanggung Jawab *</label>
                <input
                  type="text"
                  value={profileDraft.artistName}
                  onChange={(e) => setProfileDraft({ ...profileDraft, artistName: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Tagline Bisnis</label>
              <input
                type="text"
                value={profileDraft.tagline}
                onChange={(e) => setProfileDraft({ ...profileDraft, tagline: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Bio / Deskripsi Singkat Bisnis</label>
              <textarea
                rows={3}
                value={profileDraft.bio}
                onChange={(e) => setProfileDraft({ ...profileDraft, bio: e.target.value })}
                className={inputClass}
              />
            </div>

            {/* Logo Brand (Navbar, Footer, Dashboard & Faktur) */}
            <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-[#262626] block">
                    Logo Brand (Navbar, Footer, Dashboard &amp; Faktur)
                  </span>
                  <span className="text-[11px] text-[#8C8C8C]">
                    Mendukung gambar PNG transparan atau JPG. Otomatis dioptimalkan &amp; disimpan ke penyimpanan media cloud.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowLogoGuide((prev) => !prev)}
                    aria-expanded={showLogoGuide}
                    className="text-[11px] text-[#1677FF] hover:text-[#0958D9] font-medium inline-flex items-center gap-1"
                  >
                    <Info className="w-3.5 h-3.5" />
                    <span>{showLogoGuide ? 'Sembunyikan Panduan' : 'Panduan Ukuran Logo'}</span>
                    {showLogoGuide ? (
                      <ChevronUp className="w-3 h-3" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                  </button>
                  {profileDraft.brandLogo && (
                    <button
                      type="button"
                      onClick={() => setProfileDraft({ ...profileDraft, brandLogo: '' })}
                      className="text-[11px] text-[#CF1322] hover:underline font-medium inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus Logo</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <div className="w-20 h-20 rounded-xl border border-[#E6EBF1] bg-white flex items-center justify-center p-2 shrink-0 overflow-hidden">
                  {profileDraft.brandLogo ? (
                    <img
                      src={profileDraft.brandLogo}
                      alt={`Logo ${profileDraft.atelierName}`}
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-[#8C8C8C] text-center leading-tight">
                      Belum ada logo
                    </span>
                  )}
                </div>

                <div className="flex-1 w-full space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3.5 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                      <Upload className="w-3.5 h-3.5 text-white" />
                      <span>
                        {isUploadingLogo
                          ? 'Mengunggah Logo...'
                          : profileDraft.brandLogo
                          ? 'Ganti Gambar Logo'
                          : 'Upload Gambar Logo'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleFileUpload(e, 'brandLogo')}
                      />
                    </label>
                  </div>

                  <input
                    type="text"
                    value={profileDraft.brandLogo}
                    placeholder="Atau tempel URL gambar logo (https://...)"
                    onChange={(e) => setProfileDraft({ ...profileDraft, brandLogo: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Pratinjau Mini Langsung (Navbar, Sidebar, Footer) */}
              {profileDraft.brandLogo && (
                <div className="space-y-2 pt-2 border-t border-[#E6EBF1]">
                  <span className="text-[11px] font-semibold text-[#595959] block">
                    Pratinjau Tampilan Logo (sebelum disimpan)
                  </span>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="rounded-lg border border-[#E6EBF1] bg-white px-3 py-2.5 space-y-1.5 min-w-0">
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-[#8C8C8C] block">
                        Navbar Publik (Terang)
                      </span>
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={profileDraft.brandLogo}
                          alt="Pratinjau Navbar"
                          className="h-7 sm:h-8 w-auto max-w-20 sm:max-w-28 object-contain shrink-0 rounded"
                        />
                        <span className="font-serif text-base text-stone-900 truncate">
                          {profileDraft.atelierName || 'Nama Bisnis'}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-lg border border-[#E6EBF1] bg-white px-3 py-2.5 space-y-1.5 min-w-0">
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-[#8C8C8C] block">
                        Sidebar Dashboard (Ringkas)
                      </span>
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={profileDraft.brandLogo}
                          alt="Pratinjau Sidebar"
                          className="h-8 w-auto max-w-14 object-contain shrink-0 rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] p-0.5"
                        />
                        <span className="font-semibold text-xs text-slate-900 truncate">
                          {profileDraft.atelierName || 'Nama Bisnis'}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-lg border border-stone-800 bg-stone-900 px-3 py-2.5 space-y-1.5 min-w-0">
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-stone-400 block">
                        Footer Publik (Gelap)
                      </span>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={profileDraft.brandLogo}
                          alt="Pratinjau Footer"
                          className="h-10 w-auto max-w-36 object-contain shrink-0 rounded-md bg-white/95 p-1"
                        />
                        <span className="font-serif text-sm text-white truncate">
                          {profileDraft.atelierName || 'Nama Bisnis'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Panduan Pemasangan & Ukuran Logo */}
              {showLogoGuide && (
                <div className="rounded-xl bg-white border border-[#D6E4FF] p-3.5 sm:p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#1677FF]">
                    <Info className="w-4 h-4 shrink-0" />
                    <span>Panduan Ukuran &amp; Pemasangan Logo</span>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-[#F0F0F0]">
                    <table className="w-full text-left text-[11px] min-w-[420px]">
                      <thead className="bg-[#FAFAFA] text-[#595959] font-semibold border-b border-[#F0F0F0]">
                        <tr>
                          <th className="px-3 py-2">Lokasi Tampil</th>
                          <th className="px-3 py-2">Ukuran Tampil</th>
                          <th className="px-3 py-2">Catatan Latar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F5F5F5] text-[#595959]">
                        <tr>
                          <td className="px-3 py-1.5 font-medium text-[#262626]">Navbar Publik (HP / Desktop)</td>
                          <td className="px-3 py-1.5 tabular-nums">Tinggi 28–32 px · Lebar maks 80–112 px</td>
                          <td className="px-3 py-1.5">Latar terang (sebelah nama studio)</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-1.5 font-medium text-[#262626]">Footer Publik</td>
                          <td className="px-3 py-1.5 tabular-nums">Tinggi 40 px · Lebar maks 144 px</td>
                          <td className="px-3 py-1.5">Latar gelap (otomatis kotak putih tipis)</td>
                        </tr>
                        <tr className="bg-[#FFFBE6]/40">
                          <td className="px-3 py-1.5 font-medium text-[#262626]">Sidebar Dashboard</td>
                          <td className="px-3 py-1.5 tabular-nums font-medium text-[#AD6800]">
                            Tinggi 32 px · Lebar maks 56 px (paling sempit)
                          </td>
                          <td className="px-3 py-1.5">Latar abu muda + border tipis</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-1.5 font-medium text-[#262626]">Halaman Login</td>
                          <td className="px-3 py-1.5 tabular-nums">Tinggi 32 px · Lebar maks 96 px</td>
                          <td className="px-3 py-1.5">Latar terang (sebelah nama studio)</td>
                        </tr>
                        <tr>
                          <td className="px-3 py-1.5 font-medium text-[#262626]">Faktur / Invoice</td>
                          <td className="px-3 py-1.5 tabular-nums">Tinggi 48 px · Lebar maks 112 px</td>
                          <td className="px-3 py-1.5">Latar putih (kop &amp; cetak)</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#595959]">
                    <div className="rounded-lg bg-[#FAFAFA] border border-[#F0F0F0] p-2.5 leading-relaxed">
                      <span className="font-semibold text-[#262626] block mb-0.5">
                        Rasio &amp; Ukuran Kanvas Ideal
                      </span>
                      Gunakan ikon/monogram <strong>1:1</strong> (ideal <strong>256×256 – 480×480 px</strong>) agar tajam di semua titik. Jika logo horizontal, batasi rasio maks <strong>2:1</strong> (ideal <strong>480×240 px</strong>) agar tidak terlalu kecil di sidebar.
                    </div>
                    <div className="rounded-lg bg-[#FAFAFA] border border-[#F0F0F0] p-2.5 leading-relaxed">
                      <span className="font-semibold text-[#262626] block mb-0.5">
                        Format, Padding &amp; Warna
                      </span>
                      Pakai <strong>PNG transparan</strong> tanpa ruang kosong berlebih di pinggir gambar. Gunakan warna <strong>gelap atau berwarna</strong> (hindari putih polos) karena mayoritas area berlatar terang.
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Komunikasi & Operasional */}
          <div>
            <h5 className="font-sans text-sm font-semibold text-[#262626] mb-3 pb-2 border-b border-[#E6EBF1] flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#1677FF]" />
              <span>Kontak WhatsApp, Media Sosial &amp; Operasional</span>
            </h5>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelClass}>No. WhatsApp Publik (Klien)</label>
                <input
                  type="text"
                  placeholder="6281234567890"
                  value={profileDraft.whatsappNumber}
                  onChange={(e) => setProfileDraft({ ...profileDraft, whatsappNumber: e.target.value })}
                  className={`${inputClass} font-sans tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>No. WhatsApp Notifikasi Owner</label>
                <input
                  type="text"
                  placeholder="6281234567890"
                  value={profileDraft.ownerNotificationPhone}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, ownerNotificationPhone: e.target.value })
                  }
                  className={`${inputClass} font-sans tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Handle Instagram</label>
                <input
                  type="text"
                  placeholder="@studio.mua"
                  value={profileDraft.instagramHandle}
                  onChange={(e) => setProfileDraft({ ...profileDraft, instagramHandle: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
              <div>
                <label className={labelClass}>Jam Operasional</label>
                <input
                  type="text"
                  placeholder={`Selasa - Minggu: 05:00 - 19:00 ${getTimezoneAbbr(
                    resolveTenantTimezone(profile)
                  )}`}
                  value={profileDraft.operationalHours}
                  onChange={(e) => setProfileDraft({ ...profileDraft, operationalHours: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Persentase Minimal Uang Muka (DP %)</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  step="1"
                  value={profileDraft.dpPercentage || ''}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      dpPercentage:
                        e.target.value === ''
                          ? 0
                          : Math.min(100, Math.max(0, Number(e.target.value))),
                    })
                  }
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Syarat & Ketentuan Layanan (Invoice & Checkout) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E6EBF1]">
              <div>
                <h5 className="font-sans text-sm font-semibold text-[#262626] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#1677FF]" />
                  <span>Syarat &amp; Ketentuan Layanan (Invoice &amp; Checkout)</span>
                </h5>
                <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                  Tampil dinamis pada blok <strong>Ketentuan Layanan</strong> di Invoice Klien dan halaman Checkout reservasi.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const dp = Math.min(100, Math.max(1, Number(profileDraft.dpPercentage) || 30));
                    setProfileDraft((prev) => ({
                      ...prev,
                      termsAndConditions: [
                        `Booking tanggal dianggap sah setelah pembayaran Uang Muka (DP) minimal ${dp}% dan terkonfirmasi di sistem.`,
                        'Pelunasan wajib dilakukan selambat-lambatnya H-3 sebelum jadwal acara dimulai.',
                        'Reschedule diperkenankan maksimal 1x hingga H-14 sebelum acara sesuai ketersediaan jadwal.',
                        'Pencatatan transaksi dan faktur resmi hanya berlaku melalui sistem administrasi bisnis.',
                      ],
                    }));
                  }}
                  className="h-8 px-3 text-[11px] font-medium text-[#595959] hover:text-[#1677FF] bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg transition-colors"
                >
                  Muat Template Default
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setProfileDraft((prev) => ({
                      ...prev,
                      termsAndConditions: [...prev.termsAndConditions, ''],
                    }))
                  }
                  className="h-8 px-3 text-[11px] font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg transition-colors inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Poin</span>
                </button>
              </div>
            </div>

            {profileDraft.termsAndConditions.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#FAFAFA] border border-dashed border-[#D9D9D9] text-center space-y-2">
                <p className="text-xs text-[#595959]">
                  Belum ada poin ketentuan khusus. Saat kosong, sistem menggunakan ketentuan standar layanan pada Invoice &amp; Checkout.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setProfileDraft((prev) => ({
                        ...prev,
                        termsAndConditions: [''],
                      }))
                    }
                    className="h-8 px-3 text-xs font-medium text-[#1677FF] bg-[#E6F4FF] hover:bg-[#BAE0FF] rounded-lg transition-colors inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Buat Poin Pertama</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {profileDraft.termsAndConditions.map((term, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2 p-2.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]"
                  >
                    <span className="w-6 h-8 flex items-center justify-center text-xs font-mono font-semibold text-[#8C8C8C] shrink-0 tabular-nums">
                      {idx + 1}.
                    </span>
                    <textarea
                      rows={2}
                      value={term}
                      placeholder="Contoh: Pelunasan wajib dilakukan maksimal H-3 sebelum hari acara."
                      onChange={(e) => {
                        const val = e.target.value;
                        setProfileDraft((prev) => {
                          const next = [...prev.termsAndConditions];
                          next[idx] = val;
                          return { ...prev, termsAndConditions: next };
                        });
                      }}
                      className={`${inputClass} flex-1 resize-y min-h-[38px]`}
                    />
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setProfileDraft((prev) => {
                            if (idx === 0) return prev;
                            const next = [...prev.termsAndConditions];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return { ...prev, termsAndConditions: next };
                          })
                        }
                        className="w-7 h-6 rounded border border-[#E6EBF1] bg-white hover:border-[#1677FF] hover:text-[#1677FF] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center text-[#595959]"
                        title="Geser ke atas"
                        aria-label="Geser poin ke atas"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === profileDraft.termsAndConditions.length - 1}
                        onClick={() =>
                          setProfileDraft((prev) => {
                            if (idx >= prev.termsAndConditions.length - 1) return prev;
                            const next = [...prev.termsAndConditions];
                            [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                            return { ...prev, termsAndConditions: next };
                          })
                        }
                        className="w-7 h-6 rounded border border-[#E6EBF1] bg-white hover:border-[#1677FF] hover:text-[#1677FF] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center text-[#595959]"
                        title="Geser ke bawah"
                        aria-label="Geser poin ke bawah"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setProfileDraft((prev) => ({
                          ...prev,
                          termsAndConditions: prev.termsAndConditions.filter((_, i) => i !== idx),
                        }))
                      }
                      className="w-8 h-8 rounded-lg border border-[#E6EBF1] bg-white hover:bg-[#FFF1F0] hover:border-[#FFA39E] text-[#8C8C8C] hover:text-[#CF1322] flex items-center justify-center shrink-0 transition-colors"
                      title="Hapus poin ketentuan"
                      aria-label="Hapus poin ketentuan"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Foto Profil & Hero Utama */}
          <div>
            <h5 className="font-sans text-sm font-semibold text-[#262626] mb-3 pb-2 border-b border-[#E6EBF1] flex items-center gap-2">
              <Upload className="w-4 h-4 text-[#1677FF]" />
              <span>Foto Portrait MUA &amp; Banner Hero Utama</span>
            </h5>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#262626]">
                    Foto Profil Brand / Tim Utama
                  </label>
                  <p className="text-[10.5px] text-[#8C8C8C] mt-0.5">
                    Rasio 1:1 (ideal 400×400 px). Tampil bulat 36–40 px pada kartu profil hero; pastikan wajah di tengah.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <img
                    src={profileDraft.portraitImage}
                    alt="Portrait"
                    className="w-16 h-16 rounded-lg object-cover border border-[#E6EBF1] bg-white shrink-0"
                  />
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1677FF] hover:bg-[#0958D9] text-white text-xs font-medium cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isUploadingPortrait ? 'Mengunggah...' : 'Pilih Foto Portrait'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleFileUpload(e, 'portraitImage')}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="text"
                      value={profileDraft.portraitImage}
                      placeholder="URL Foto Portrait"
                      onChange={(e) => setProfileDraft({ ...profileDraft, portraitImage: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#262626]">
                    Foto Banner / Hero Utama
                  </label>
                  <p className="text-[10.5px] text-[#8C8C8C] mt-0.5">
                    Rasio 3:4 (ideal 900×1200 px) di desktop / 4:3 di HP. Posisikan subjek di atas–tengah agar tidak terpotong.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <img
                    src={profileDraft.heroImage}
                    alt="Hero"
                    className="w-24 h-16 rounded-lg object-cover border border-[#E6EBF1] bg-white shrink-0"
                  />
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1677FF] hover:bg-[#0958D9] text-white text-xs font-medium cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isUploadingHero ? 'Mengunggah...' : 'Pilih Foto Hero'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleFileUpload(e, 'heroImage')}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="text"
                      value={profileDraft.heroImage}
                      placeholder="URL Foto Hero Utama"
                      onChange={(e) => setProfileDraft({ ...profileDraft, heroImage: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ALAMAT & LOKASI */}
      {activeTab === 'address' && (
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-5">
          {/* Header Simpan Khusus Tab Alamat */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#F0F0F0]">
            <div>
              <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                Pengaturan Alamat &amp; Lokasi Operasional
              </h4>
              <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                {isAddressDirty
                  ? 'Ada perubahan alamat yang belum disimpan.'
                  : 'Alamat administratif lengkap, koordinat GPS titik asal jarak, dan tautan Google Maps.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetAddressTab}
                disabled={!isAddressDirty}
                className="h-9 px-3.5 text-xs font-medium text-[#595959] hover:text-[#1677FF] disabled:opacity-40 disabled:pointer-events-none bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Batalkan</span>
              </button>
              <button
                type="button"
                onClick={handleSaveAddressTab}
                className="h-9 px-4 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
              >
                <Save className="w-3.5 h-3.5 text-white" />
                <span>Simpan Alamat Bisnis</span>
              </button>
            </div>
          </div>

          {/* Info Koordinat Sebagai Titik Asal Jarak */}
          <div className="p-3 bg-[#E6F4FF] border border-[#91CAFF] rounded-xl text-[11px] text-[#0958D9] flex items-start gap-2.5">
            <Route className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Koordinat GPS (<strong>Latitude &amp; Longitude</strong>) pada tab ini dipakai sebagai <strong>titik asal hitung estimasi jarak otomatis</strong> ke lokasi acara klien di form Reservasi publik, Checkout, dan Buat SO Baru.
            </span>
          </div>

          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#E6EBF1]">
              <h5 className="font-sans text-sm font-semibold text-[#262626] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#1677FF]" />
                <span>Alamat Administratif &amp; Titik Koordinat GPS</span>
              </h5>
              <span className="text-[11px] text-[#8C8C8C]">
                Pilih wilayah bertingkat untuk mengisi alamat &amp; koordinat otomatis
              </span>
            </div>

            {/* Wilayah Indonesia Cascaded Selector */}
            <WilayahSelector
              variant="admin"
              province={addressDraft.province}
              city={addressDraft.city}
              district={addressDraft.district}
              village={addressDraft.village}
              onSelect={(result) => {
                setAddressDraft((prev) => {
                  const nextProv = result.province || prev.province;
                  const nextCity = result.city || prev.city;
                  return {
                    ...prev,
                    province: nextProv,
                    city: nextCity,
                    district: result.district || prev.district,
                    village: result.village || prev.village,
                    timezone: detectIndonesiaTimezoneFromLocation(nextProv, nextCity),
                    ...(result.latitude ? { latitude: result.latitude } : {}),
                    ...(result.longitude ? { longitude: result.longitude } : {}),
                    ...(result.mapsUrl ? { mapsUrl: result.mapsUrl } : {}),
                  };
                });
              }}
            />

            {/* Form Fields: Editable & Overridable */}
            <div className="pt-2 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelClass}>Provinsi</label>
                  <input
                    type="text"
                    placeholder="Contoh: DKI Jakarta"
                    value={addressDraft.province}
                    onChange={(e) => setAddressDraft({ ...addressDraft, province: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Kabupaten / Kota *</label>
                  <input
                    type="text"
                    placeholder="Contoh: Jakarta Selatan"
                    value={addressDraft.city}
                    onChange={(e) => setAddressDraft({ ...addressDraft, city: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Kecamatan</label>
                  <input
                    type="text"
                    placeholder="Contoh: Kebayoran Baru"
                    value={addressDraft.district}
                    onChange={(e) => setAddressDraft({ ...addressDraft, district: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Kelurahan / Desa</label>
                  <input
                    type="text"
                    placeholder="Contoh: Senayan"
                    value={addressDraft.village}
                    onChange={(e) => setAddressDraft({ ...addressDraft, village: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Detail Alamat (Nama Jalan &amp; No. Bangunan) *</label>
                  <input
                    type="text"
                    placeholder="Contoh: Jl. Senopati No. 42"
                    value={addressDraft.studioAddress}
                    onChange={(e) => setAddressDraft({ ...addressDraft, studioAddress: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelClass}>Latitude GPS</label>
                  <input
                    type="text"
                    placeholder="-6.2250"
                    value={addressDraft.latitude}
                    onChange={(e) => setAddressDraft({ ...addressDraft, latitude: e.target.value })}
                    className={`${inputClass} font-sans tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Longitude GPS</label>
                  <input
                    type="text"
                    placeholder="106.8000"
                    value={addressDraft.longitude}
                    onChange={(e) => setAddressDraft({ ...addressDraft, longitude: e.target.value })}
                    className={`${inputClass} font-sans tabular-nums`}
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-[#595959]">Tautan Google Maps</label>
                    {addressDraft.latitude && addressDraft.longitude && (
                      <button
                        type="button"
                        onClick={() => {
                          const generated = generateGoogleMapsUrl(
                            addressDraft.latitude,
                            addressDraft.longitude
                          );
                          setAddressDraft({ ...addressDraft, mapsUrl: generated });
                        }}
                        className="text-[11px] text-[#1677FF] hover:underline font-medium"
                      >
                        Perbarui URL
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="https://maps.google.com/?q=..."
                      value={addressDraft.mapsUrl}
                      onChange={(e) => setAddressDraft({ ...addressDraft, mapsUrl: e.target.value })}
                      className={`${inputClass} font-sans flex-1`}
                    />
                    {getSafeHref(addressDraft.mapsUrl, { allowImageDataUrl: false, allowMedia: false }) && (
                      <a
                        href={getSafeHref(addressDraft.mapsUrl, { allowImageDataUrl: false, allowMedia: false })}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Buka di Google Maps"
                        className="p-2 text-[#8C8C8C] hover:text-[#1677FF] border border-[#E6EBF1] rounded-lg hover:bg-[#FAFAFA] shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Zona Waktu Tenant (otomatis dari wilayah, dapat diubah manual) */}
              {(() => {
                const detectedTz = detectIndonesiaTimezoneFromLocation(
                  addressDraft.province,
                  addressDraft.city
                );
                const activeTz = resolveTenantTimezone({
                  timezone: addressDraft.timezone || undefined,
                  province: addressDraft.province,
                  city: addressDraft.city,
                });
                const liveNow = new Intl.DateTimeFormat('id-ID', {
                  timeZone: activeTz,
                  weekday: 'short',
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                }).format(new Date());
                return (
                  <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <label className="text-xs font-semibold text-[#262626] block">
                          Zona Waktu Bisnis (Time Zone)
                        </label>
                        <p className="text-[11px] text-[#8C8C8C]">
                          Otomatis mengikuti provinsi/kota alamat tenant. Berlaku untuk tanggal
                          transaksi, invoice, pesan WhatsApp, dan audit log.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAddressDraft({ ...addressDraft, timezone: detectedTz })}
                        className="text-[11px] text-[#1677FF] hover:underline font-medium whitespace-nowrap"
                      >
                        Ikuti Alamat ({getTimezoneAbbr(detectedTz)})
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                      <select
                        value={addressDraft.timezone || activeTz}
                        onChange={(e) =>
                          setAddressDraft({
                            ...addressDraft,
                            timezone: e.target.value as IndonesiaTimezone,
                          })
                        }
                        className={inputClass}
                      >
                        {INDONESIA_TIMEZONE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <div className="text-[11px] text-[#595959]">
                        Waktu aktif saat ini:{' '}
                        <strong className="text-[#262626] tabular-nums">
                          {liveNow} {getTimezoneAbbr(activeTz)}
                        </strong>
                        {addressDraft.timezone && addressDraft.timezone !== detectedTz && (
                          <span className="ml-1.5 text-[#AD6800]">(Manual)</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {formattedFullAddress && (
              <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] text-[11px] text-[#595959] flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-[#262626]">Pratinjau Alamat Publik:</strong> {formattedFullAddress}
                </span>
                {addressDraft.latitude && addressDraft.longitude && (
                  <span className="font-mono text-[#8C8C8C]">
                    ({addressDraft.latitude}, {addressDraft.longitude})
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
