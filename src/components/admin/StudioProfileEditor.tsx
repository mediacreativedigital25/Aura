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
} from 'lucide-react';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { WilayahSelector } from '../common/WilayahSelector';
import { generateGoogleMapsUrl } from '../../lib/wilayah';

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
});

export const StudioProfileEditor: React.FC<StudioProfileEditorProps> = ({
  profile,
  onSaveProfile,
  onPreviewHomepage,
}) => {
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
      setValidationError('Nama Studio / Atelier dan Nama Lead MUA wajib diisi.');
      return;
    }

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
      dpPercentage: Math.min(100, Math.max(10, Number(profileDraft.dpPercentage) || 30)),
      portraitImage: profileDraft.portraitImage,
      heroImage: profileDraft.heroImage,
    });
    setProfileNotice('Perubahan Profil Studio berhasil disimpan.');
    setTimeout(() => setProfileNotice(''), 4000);
  };

  const handleResetProfileTab = () => {
    setProfileDraft(pickProfileDraft(profile));
    setValidationError('');
    setUploadError('');
    setProfileNotice('Draf Profil Studio dikembalikan ke data tersimpan.');
    setTimeout(() => setProfileNotice(''), 3000);
  };

  const handleSaveAddressTab = () => {
    setValidationError('');
    if (!addressDraft.city.trim() || !addressDraft.studioAddress.trim()) {
      setValidationError('Kabupaten / Kota dan Detail Alamat wajib diisi.');
      return;
    }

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
    });
    setAddressNotice('Perubahan Alamat & Lokasi Studio berhasil disimpan.');
    setTimeout(() => setAddressNotice(''), 4000);
  };

  const handleResetAddressTab = () => {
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
            <span>Profil Studio</span>
            {isProfileDirty && (
              <span
                className="w-2 h-2 rounded-full bg-[#FAAD14]"
                title="Ada perubahan Profil Studio yang belum disimpan"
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
                Pengaturan Profil &amp; Branding Studio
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
                <span>Simpan Profil Studio</span>
              </button>
            </div>
          </div>

          {/* Identitas & Logo Brand */}
          <div className="space-y-4">
            <h5 className="font-sans text-sm font-semibold text-[#262626] pb-2 border-b border-[#E6EBF1] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#1677FF]" />
              <span>Identitas &amp; Logo Brand Studio</span>
            </h5>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Nama Studio / Atelier *</label>
                <input
                  type="text"
                  value={profileDraft.atelierName}
                  onChange={(e) => setProfileDraft({ ...profileDraft, atelierName: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Nama Lead MUA / Pemilik *</label>
                <input
                  type="text"
                  value={profileDraft.artistName}
                  onChange={(e) => setProfileDraft({ ...profileDraft, artistName: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Tagline Studio</label>
              <input
                type="text"
                value={profileDraft.tagline}
                onChange={(e) => setProfileDraft({ ...profileDraft, tagline: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Bio / Deskripsi Singkat Studio</label>
              <textarea
                rows={3}
                value={profileDraft.bio}
                onChange={(e) => setProfileDraft({ ...profileDraft, bio: e.target.value })}
                className={inputClass}
              />
            </div>

            {/* Logo Brand (Navbar, Footer, Dashboard & Faktur) */}
            <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-[#262626] block">
                    Logo Brand (Navbar, Footer, Dashboard &amp; Faktur)
                  </span>
                  <span className="text-[11px] text-[#8C8C8C]">
                    Mendukung PNG transparan, SVG, JPG, atau WebP. Tersimpan otomatis ke Cloudflare R2.
                  </span>
                </div>
                {profileDraft.brandLogo && (
                  <button
                    type="button"
                    onClick={() => setProfileDraft({ ...profileDraft, brandLogo: '' })}
                    className="text-[11px] text-[#CF1322] hover:underline font-medium inline-flex items-center gap-1 shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Hapus Logo</span>
                  </button>
                )}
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
                  placeholder="Selasa - Minggu: 05:00 - 19:00 WIB"
                  value={profileDraft.operationalHours}
                  onChange={(e) => setProfileDraft({ ...profileDraft, operationalHours: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Persentase Minimal Uang Muka (DP %)</label>
                <input
                  type="number"
                  min="10"
                  max="100"
                  step="5"
                  value={profileDraft.dpPercentage}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, dpPercentage: Number(e.target.value) || 30 })
                  }
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Foto Profil & Hero Utama */}
          <div>
            <h5 className="font-sans text-sm font-semibold text-[#262626] mb-3 pb-2 border-b border-[#E6EBF1] flex items-center gap-2">
              <Upload className="w-4 h-4 text-[#1677FF]" />
              <span>Foto Portrait MUA &amp; Banner Hero Utama</span>
            </h5>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-2.5">
                <label className="block text-xs font-semibold text-[#262626]">
                  Foto Portrait MUA / Studio
                </label>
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
                <label className="block text-xs font-semibold text-[#262626]">
                  Foto Banner / Hero Utama
                </label>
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
                Pengaturan Alamat &amp; Lokasi Studio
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
                <span>Simpan Alamat Studio</span>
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
                setAddressDraft((prev) => ({
                  ...prev,
                  province: result.province || prev.province,
                  city: result.city || prev.city,
                  district: result.district || prev.district,
                  village: result.village || prev.village,
                  ...(result.latitude ? { latitude: result.latitude } : {}),
                  ...(result.longitude ? { longitude: result.longitude } : {}),
                  ...(result.mapsUrl ? { mapsUrl: result.mapsUrl } : {}),
                }));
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
                    {addressDraft.mapsUrl && (
                      <a
                        href={addressDraft.mapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        title="Buka di Google Maps"
                        className="p-2 text-[#8C8C8C] hover:text-[#1677FF] border border-[#E6EBF1] rounded-lg hover:bg-[#FAFAFA] shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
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
