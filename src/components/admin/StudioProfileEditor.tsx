import React, { useState, useEffect } from 'react';
import { MUAProfile } from '../../types/mua';
import { Building2, Save, RotateCcw, ExternalLink, MapPin, Phone, Instagram, Clock, ShieldCheck, Sparkles, Upload, Navigation } from 'lucide-react';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { WilayahSelector } from '../common/WilayahSelector';
import { generateGoogleMapsUrl } from '../../lib/wilayah';

interface StudioProfileEditorProps {
  profile: MUAProfile;
  onSaveProfile: (profile: MUAProfile) => void;
  onPreviewHomepage: () => void;
}

export const StudioProfileEditor: React.FC<StudioProfileEditorProps> = ({
  profile,
  onSaveProfile,
  onPreviewHomepage,
}) => {
  const [draftProfile, setDraftProfile] = useState<MUAProfile>(profile);
  const [savedNotice, setSavedNotice] = useState<string>('');
  const [uploadError, setUploadError] = useState<string>('');
  const [isUploadingPortrait, setIsUploadingPortrait] = useState<boolean>(false);
  const [isUploadingHero, setIsUploadingHero] = useState<boolean>(false);

  useEffect(() => {
    setDraftProfile(profile);
  }, [profile]);

  const handleSave = () => {
    onSaveProfile(draftProfile);
    setSavedNotice('Profil dan alamat studio berhasil disimpan dan langsung diperbarui di seluruh sistem.');
    setTimeout(() => setSavedNotice(''), 4000);
  };

  const handleReset = () => {
    setDraftProfile(profile);
    setSavedNotice('Form dikembalikan ke data terakhir.');
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, targetField: 'portraitImage' | 'heroImage' | 'brandLogo') => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (targetField === 'portraitImage') setIsUploadingPortrait(true);
    if (targetField === 'heroImage') setIsUploadingHero(true);
    setUploadError('');

    try {
      const uploaded = await uploadMediaAsset(file);
      if (uploaded?.url) {
        setDraftProfile((prev) => ({
          ...prev,
          [targetField]: uploaded.url,
        }));
      } else {
        throw new Error('Gagal mengunggah gambar.');
      }
    } catch (err: any) {
      setUploadError(err.message || 'Terjadi kesalahan saat mengunggah.');
    } finally {
      if (targetField === 'portraitImage') setIsUploadingPortrait(false);
      if (targetField === 'heroImage') setIsUploadingHero(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400';
  const labelClass = 'block text-xs font-semibold text-stone-700 mb-1';

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200/90 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-amber-100 text-amber-800 font-bold text-xs">
              00
            </span>
            <h3 className="font-serif text-lg sm:text-xl font-normal text-stone-950">
              Profil &amp; Alamat Studio (Owner)
            </h3>
          </div>
          <p className="text-xs text-stone-600 mt-1">
            Kelola identitas atelier, wilayah administratif (Provinsi hingga Desa), koordinat GPS, WhatsApp notifikasi Fonnte, dan jam operasional.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="px-3 py-2 text-xs font-medium text-stone-600 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Batalkan</span>
          </button>

          <button
            type="button"
            onClick={onPreviewHomepage}
            className="px-3 py-2 text-xs font-medium text-stone-700 hover:text-stone-950 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Lihat Website</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
          >
            <Save className="w-3.5 h-3.5 text-amber-200" />
            <span>Simpan Perubahan Profil</span>
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-medium flex items-center gap-2 shadow-xs">
          <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {uploadError && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-900 rounded-xl text-xs font-medium">
          {uploadError}
        </div>
      )}

      {/* Form Body */}
      <div className="bg-white p-5 sm:p-6 rounded-xl border border-stone-200/90 shadow-xs space-y-6">
        {/* Identitas Atelier */}
        <div>
          <h4 className="font-serif text-base font-semibold text-stone-950 mb-3 pb-2 border-b border-stone-200/80 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-amber-700" />
            <span>Identitas &amp; Informasi Utama Studio</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Nama Studio / Atelier *</label>
              <input
                type="text"
                value={draftProfile.atelierName}
                onChange={(e) => setDraftProfile({ ...draftProfile, atelierName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Nama Lead MUA / Pemilik *</label>
              <input
                type="text"
                value={draftProfile.artistName}
                onChange={(e) => setDraftProfile({ ...draftProfile, artistName: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="mt-3">
            <label className={labelClass}>Tagline Studio</label>
            <input
              type="text"
              value={draftProfile.tagline}
              onChange={(e) => setDraftProfile({ ...draftProfile, tagline: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="mt-3">
            <label className={labelClass}>Bio / Deskripsi Singkat Studio</label>
            <textarea
              rows={3}
              value={draftProfile.bio}
              onChange={(e) => setDraftProfile({ ...draftProfile, bio: e.target.value })}
              className={inputClass}
            />
          </div>
        </div>

        {/* Alamat Administratif Lengkap */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-stone-200/80">
            <h4 className="font-serif text-base font-semibold text-stone-950 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-amber-700" />
              <span>Alamat Administratif &amp; Titik Koordinat GPS</span>
            </h4>
            <span className="text-[11px] text-stone-600">
              Terintegrasi dengan SKILL Database Wilayah Indonesia (Kemendagri / Emsifa)
            </span>
          </div>

          {/* Wilayah Indonesia Cascaded Selector */}
          <WilayahSelector
            province={draftProfile.province}
            city={draftProfile.city}
            district={draftProfile.district}
            village={draftProfile.village}
            onSelect={(result) => {
              setDraftProfile((prev) => ({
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
                  value={draftProfile.province || ''}
                  onChange={(e) => setDraftProfile({ ...draftProfile, province: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Kabupaten / Kota *</label>
                <input
                  type="text"
                  placeholder="Contoh: Jakarta Selatan"
                  value={draftProfile.city}
                  onChange={(e) => setDraftProfile({ ...draftProfile, city: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Kecamatan</label>
                <input
                  type="text"
                  placeholder="Contoh: Kebayoran Baru"
                  value={draftProfile.district || ''}
                  onChange={(e) => setDraftProfile({ ...draftProfile, district: e.target.value })}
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
                  value={draftProfile.village || ''}
                  onChange={(e) => setDraftProfile({ ...draftProfile, village: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Detail Alamat (Nama Jalan &amp; No. Bangunan) *</label>
                <input
                  type="text"
                  placeholder="Contoh: Jl. Senopati No. 42"
                  value={draftProfile.studioAddress}
                  onChange={(e) => setDraftProfile({ ...draftProfile, studioAddress: e.target.value })}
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
                  value={draftProfile.latitude || ''}
                  onChange={(e) => setDraftProfile({ ...draftProfile, latitude: e.target.value })}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className={labelClass}>Longitude GPS</label>
                <input
                  type="text"
                  placeholder="106.8000"
                  value={draftProfile.longitude || ''}
                  onChange={(e) => setDraftProfile({ ...draftProfile, longitude: e.target.value })}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-stone-700">Tautan Google Maps</label>
                  {draftProfile.latitude && draftProfile.longitude && (
                    <button
                      type="button"
                      onClick={() => {
                        const generated = generateGoogleMapsUrl(draftProfile.latitude, draftProfile.longitude);
                        setDraftProfile({ ...draftProfile, mapsUrl: generated });
                      }}
                      className="text-[11px] text-amber-700 hover:underline"
                    >
                      Perbarui URL
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="https://maps.google.com/?q=..."
                    value={draftProfile.mapsUrl || ''}
                    onChange={(e) => setDraftProfile({ ...draftProfile, mapsUrl: e.target.value })}
                    className={`${inputClass} font-mono flex-1`}
                  />
                  {draftProfile.mapsUrl && (
                    <a
                      href={draftProfile.mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      title="Buka di Google Maps"
                      className="p-2 text-stone-500 hover:text-stone-900 border border-stone-200 rounded-lg hover:bg-stone-50 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Komunikasi & Operasional */}
        <div>
          <h4 className="font-serif text-base font-semibold text-stone-950 mb-3 pb-2 border-b border-stone-200/80 flex items-center gap-2">
            <Phone className="w-4 h-4 text-amber-700" />
            <span>Kontak WhatsApp (Fonnte), Media Sosial &amp; Operasional</span>
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>No. WhatsApp Publik (Klien)</label>
              <input
                type="text"
                placeholder="6281234567890"
                value={draftProfile.whatsappNumber}
                onChange={(e) => setDraftProfile({ ...draftProfile, whatsappNumber: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>No. WhatsApp Notifikasi Owner</label>
              <input
                type="text"
                placeholder="6281234567890"
                value={draftProfile.ownerNotificationPhone || ''}
                onChange={(e) => setDraftProfile({ ...draftProfile, ownerNotificationPhone: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Handle Instagram</label>
              <input
                type="text"
                placeholder="@studio.mua"
                value={draftProfile.instagramHandle}
                onChange={(e) => setDraftProfile({ ...draftProfile, instagramHandle: e.target.value })}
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
                value={draftProfile.operationalHours}
                onChange={(e) => setDraftProfile({ ...draftProfile, operationalHours: e.target.value })}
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
                value={draftProfile.dpPercentage}
                onChange={(e) => setDraftProfile({ ...draftProfile, dpPercentage: Number(e.target.value) || 30 })}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {/* Foto Profil & Hero Utama */}
        <div>
          <h4 className="font-serif text-base font-semibold text-stone-950 mb-3 pb-2 border-b border-stone-200/80 flex items-center gap-2">
            <Upload className="w-4 h-4 text-amber-700" />
            <span>Foto &amp; Aset Visual Utama Studio</span>
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Foto Portrait MUA / Studio</label>
              <div className="flex items-center gap-3">
                <img
                  src={draftProfile.portraitImage}
                  alt="Portrait"
                  className="w-16 h-16 rounded-lg object-cover border border-stone-200 shrink-0"
                />
                <div className="space-y-1.5 flex-1">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleFileUpload(e, 'portraitImage')}
                    className="text-xs text-stone-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-stone-900 file:text-white hover:file:bg-stone-800"
                  />
                  {isUploadingPortrait && <p className="text-xs text-amber-700">Mengunggah...</p>}
                </div>
              </div>
            </div>

            <div>
              <label className={labelClass}>Foto Banner / Hero Utama</label>
              <div className="flex items-center gap-3">
                <img
                  src={draftProfile.heroImage}
                  alt="Hero"
                  className="w-24 h-16 rounded-lg object-cover border border-stone-200 shrink-0"
                />
                <div className="space-y-1.5 flex-1">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleFileUpload(e, 'heroImage')}
                    className="text-xs text-stone-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-stone-900 file:text-white hover:file:bg-stone-800"
                  />
                  {isUploadingHero && <p className="text-xs text-amber-700">Mengunggah...</p>}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Save Action */}
        <div className="pt-4 border-t border-stone-100 flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-2.5 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg transition-colors inline-flex items-center gap-2 shadow-xs"
          >
            <Save className="w-4 h-4 text-amber-200" />
            <span>Simpan Perubahan Profil &amp; Alamat Studio</span>
          </button>
        </div>
      </div>
    </div>
  );
};
