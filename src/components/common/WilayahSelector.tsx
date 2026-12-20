import React, { useState, useEffect } from 'react';
import {
  getProvinces,
  getRegencies,
  getDistricts,
  getVillages,
  generateGoogleMapsUrl,
  calculateDistanceKm,
  formatDistanceKm,
  WilayahProvince,
  WilayahRegency,
  WilayahDistrict,
  WilayahVillage,
} from '../../lib/wilayah';
import { MapPin, Check, Loader2, Navigation, Route } from 'lucide-react';

interface WilayahSelectorProps {
  province?: string;
  city?: string;
  district?: string;
  village?: string;
  variant?: 'public' | 'admin';
  originLat?: number | string;
  originLng?: number | string;
  originLabel?: string;
  onSelect: (result: {
    province: string;
    city: string;
    district: string;
    village: string;
    latitude?: string;
    longitude?: string;
    mapsUrl?: string;
    postalCode?: string;
    distanceKm?: number;
  }) => void;
}

export const WilayahSelector: React.FC<WilayahSelectorProps> = ({
  province = '',
  city = '',
  district = '',
  village = '',
  variant = 'public',
  originLat,
  originLng,
  originLabel,
  onSelect,
}) => {
  const [provinces, setProvinces] = useState<WilayahProvince[]>([]);
  const [regencies, setRegencies] = useState<WilayahRegency[]>([]);
  const [districts, setDistricts] = useState<WilayahDistrict[]>([]);
  const [villages, setVillages] = useState<WilayahVillage[]>([]);

  const [selectedProvinceId, setSelectedProvinceId] = useState<string>('');
  const [selectedRegencyId, setSelectedRegencyId] = useState<string>('');
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>('');
  const [selectedVillageId, setSelectedVillageId] = useState<string>('');

  const [loadingProvinces, setLoadingProvinces] = useState(false);
  const [loadingRegencies, setLoadingRegencies] = useState(false);
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [loadingVillages, setLoadingVillages] = useState(false);

  // 1. Initial Load: Fetch Provinces
  useEffect(() => {
    let isMounted = true;
    setLoadingProvinces(true);
    getProvinces()
      .then((data) => {
        if (!isMounted) return;
        setProvinces(data);

        // Auto-match initial province name
        if (province) {
          const match = data.find(
            (p) => p.name.toLowerCase() === province.toLowerCase() || province.toLowerCase().includes(p.name.toLowerCase())
          );
          if (match) {
            setSelectedProvinceId(match.id);
          }
        }
      })
      .finally(() => {
        if (isMounted) setLoadingProvinces(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // 2. Load Regencies when Province changes
  useEffect(() => {
    if (!selectedProvinceId) {
      setRegencies([]);
      setSelectedRegencyId('');
      return;
    }

    let isMounted = true;
    setLoadingRegencies(true);
    getRegencies(selectedProvinceId)
      .then((data) => {
        if (!isMounted) return;
        setRegencies(data);

        // Auto-match regency/city name
        if (city) {
          const match = data.find(
            (r) =>
              r.name.toLowerCase() === city.toLowerCase() ||
              r.name.toLowerCase().includes(city.toLowerCase()) ||
              city.toLowerCase().includes(r.name.toLowerCase())
          );
          if (match) {
            setSelectedRegencyId(match.id);
          }
        }
      })
      .finally(() => {
        if (isMounted) setLoadingRegencies(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedProvinceId]);

  // 3. Load Districts when Regency changes
  useEffect(() => {
    if (!selectedRegencyId) {
      setDistricts([]);
      setSelectedDistrictId('');
      return;
    }

    let isMounted = true;
    setLoadingDistricts(true);
    getDistricts(selectedRegencyId)
      .then((data) => {
        if (!isMounted) return;
        setDistricts(data);

        if (district) {
          const match = data.find(
            (d) =>
              d.name.toLowerCase() === district.toLowerCase() ||
              district.toLowerCase().includes(d.name.toLowerCase())
          );
          if (match) {
            setSelectedDistrictId(match.id);
          }
        }
      })
      .finally(() => {
        if (isMounted) setLoadingDistricts(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedRegencyId]);

  // 4. Load Villages when District changes
  useEffect(() => {
    if (!selectedDistrictId) {
      setVillages([]);
      setSelectedVillageId('');
      return;
    }

    let isMounted = true;
    setLoadingVillages(true);
    getVillages(selectedDistrictId)
      .then((data) => {
        if (!isMounted) return;
        setVillages(data);

        if (village) {
          const match = data.find(
            (v) =>
              v.name.toLowerCase() === village.toLowerCase() ||
              village.toLowerCase().includes(v.name.toLowerCase())
          );
          if (match) {
            setSelectedVillageId(match.id);
          }
        }
      })
      .finally(() => {
        if (isMounted) setLoadingVillages(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedDistrictId]);

  // Handle Selection Updates
  const handleProvinceChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const provId = e.target.value;
    setSelectedProvinceId(provId);
    setSelectedRegencyId('');
    setSelectedDistrictId('');
    setSelectedVillageId('');

    const provObj = provinces.find((p) => p.id === provId);
    if (provObj) {
      const lat = provObj.lat ? String(provObj.lat) : undefined;
      const lng = provObj.lng ? String(provObj.lng) : undefined;
      onSelect({
        province: provObj.name,
        city: '',
        district: '',
        village: '',
        latitude: lat,
        longitude: lng,
        mapsUrl: generateGoogleMapsUrl(lat, lng, provObj.name),
        distanceKm: calculateDistanceKm(originLat, originLng, lat, lng),
      });
    }
  };

  const handleRegencyChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const regId = e.target.value;
    setSelectedRegencyId(regId);
    setSelectedDistrictId('');
    setSelectedVillageId('');

    const provObj = provinces.find((p) => p.id === selectedProvinceId);
    const regObj = regencies.find((r) => r.id === regId);

    if (regObj) {
      const lat = regObj.lat ? String(regObj.lat) : provObj?.lat ? String(provObj.lat) : undefined;
      const lng = regObj.lng ? String(regObj.lng) : provObj?.lng ? String(provObj.lng) : undefined;
      onSelect({
        province: provObj?.name || province,
        city: regObj.name,
        district: '',
        village: '',
        latitude: lat,
        longitude: lng,
        mapsUrl: generateGoogleMapsUrl(lat, lng, `${regObj.name}, ${provObj?.name || ''}`),
        distanceKm: calculateDistanceKm(originLat, originLng, lat, lng),
      });
    }
  };

  const handleDistrictChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const distId = e.target.value;
    setSelectedDistrictId(distId);
    setSelectedVillageId('');

    const provObj = provinces.find((p) => p.id === selectedProvinceId);
    const regObj = regencies.find((r) => r.id === selectedRegencyId);
    const distObj = districts.find((d) => d.id === distId);

    if (distObj) {
      const lat = distObj.lat ? String(distObj.lat) : regObj?.lat ? String(regObj.lat) : undefined;
      const lng = distObj.lng ? String(distObj.lng) : regObj?.lng ? String(regObj.lng) : undefined;
      onSelect({
        province: provObj?.name || province,
        city: regObj?.name || city,
        district: distObj.name,
        village: '',
        latitude: lat,
        longitude: lng,
        mapsUrl: generateGoogleMapsUrl(lat, lng, `Kecamatan ${distObj.name}, ${regObj?.name || ''}`),
        distanceKm: calculateDistanceKm(originLat, originLng, lat, lng),
      });
    }
  };

  const handleVillageChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const vilId = e.target.value;
    setSelectedVillageId(vilId);

    const provObj = provinces.find((p) => p.id === selectedProvinceId);
    const regObj = regencies.find((r) => r.id === selectedRegencyId);
    const distObj = districts.find((d) => d.id === selectedDistrictId);
    const vilObj = villages.find((v) => v.id === vilId);

    if (vilObj) {
      const lat = vilObj.lat ? String(vilObj.lat) : distObj?.lat ? String(distObj.lat) : undefined;
      const lng = vilObj.lng ? String(vilObj.lng) : distObj?.lng ? String(distObj.lng) : undefined;
      onSelect({
        province: provObj?.name || province,
        city: regObj?.name || city,
        district: distObj?.name || district,
        village: vilObj.name,
        postalCode: vilObj.postal_code,
        latitude: lat,
        longitude: lng,
        mapsUrl: generateGoogleMapsUrl(lat, lng, `${vilObj.name}, ${distObj?.name || ''}, ${regObj?.name || ''}`),
        distanceKm: calculateDistanceKm(originLat, originLng, lat, lng),
      });
    }
  };

  const isAdmin = variant === 'admin';
  const selectClass = isAdmin
    ? 'w-full h-9 px-3 text-xs border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none focus:ring-1 focus:ring-[#1677FF]/25 focus:border-[#1677FF] disabled:bg-[#F5F5F5] disabled:text-[#8C8C8C]'
    : 'w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400 disabled:bg-stone-50 disabled:text-stone-400';
  const labelClass = isAdmin
    ? 'block text-[11px] font-semibold text-[#595959] mb-1'
    : 'block text-[11px] font-semibold text-stone-600 mb-1';
  const spinnerColor = isAdmin ? 'text-[#1677FF]' : 'text-amber-700';

  const currentProv = provinces.find((p) => p.id === selectedProvinceId);
  const currentReg = regencies.find((r) => r.id === selectedRegencyId);
  const currentDist = districts.find((d) => d.id === selectedDistrictId);
  const currentVil = villages.find((v) => v.id === selectedVillageId);

  const activeLat = currentVil?.lat || currentDist?.lat || currentReg?.lat || currentProv?.lat;
  const activeLng = currentVil?.lng || currentDist?.lng || currentReg?.lng || currentProv?.lng;
  const activeDistanceKm = calculateDistanceKm(originLat, originLng, activeLat, activeLng);
  const hasOriginCoords =
    originLat !== undefined &&
    originLat !== '' &&
    originLng !== undefined &&
    originLng !== '' &&
    Number.isFinite(Number(originLat)) &&
    Number.isFinite(Number(originLng));

  return (
    <div
      className={
        isAdmin
          ? 'bg-[#FAFAFA] border border-[#E6EBF1] rounded-xl p-4 space-y-3'
          : 'bg-stone-50/70 border border-stone-200/80 rounded-xl p-4 space-y-3'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Navigation className={`w-4 h-4 ${isAdmin ? 'text-[#1677FF]' : 'text-amber-700'}`} />
          <span className={`text-xs font-semibold ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
            Pencarian Otomatis Wilayah Indonesia (API Kemendagri / Emsifa)
          </span>
        </div>
        <span className={`text-[11px] ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
          Provinsi → Kota → Kecamatan → Kelurahan
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* 1. PROVINSI */}
        <div>
          <label className={labelClass}>
            1. Provinsi {loadingProvinces && <Loader2 className={`w-3 h-3 animate-spin inline ml-1 ${spinnerColor}`} />}
          </label>
          <select
            value={selectedProvinceId}
            onChange={handleProvinceChange}
            disabled={loadingProvinces}
            className={selectClass}
          >
            <option value="">-- Pilih Provinsi --</option>
            {provinces.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* 2. KABUPATEN / KOTA */}
        <div>
          <label className={labelClass}>
            2. Kabupaten / Kota {loadingRegencies && <Loader2 className={`w-3 h-3 animate-spin inline ml-1 ${spinnerColor}`} />}
          </label>
          <select
            value={selectedRegencyId}
            onChange={handleRegencyChange}
            disabled={!selectedProvinceId || loadingRegencies}
            className={selectClass}
          >
            <option value="">
              {!selectedProvinceId ? '-- Pilih Provinsi Dulu --' : '-- Pilih Kabupaten / Kota --'}
            </option>
            {regencies.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        {/* 3. KECAMATAN */}
        <div>
          <label className={labelClass}>
            3. Kecamatan {loadingDistricts && <Loader2 className={`w-3 h-3 animate-spin inline ml-1 ${spinnerColor}`} />}
          </label>
          <select
            value={selectedDistrictId}
            onChange={handleDistrictChange}
            disabled={!selectedRegencyId || loadingDistricts}
            className={selectClass}
          >
            <option value="">
              {!selectedRegencyId ? '-- Pilih Kota Dulu --' : '-- Pilih Kecamatan --'}
            </option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        {/* 4. KELURAHAN / DESA */}
        <div>
          <label className={labelClass}>
            4. Kelurahan / Desa {loadingVillages && <Loader2 className={`w-3 h-3 animate-spin inline ml-1 ${spinnerColor}`} />}
          </label>
          <select
            value={selectedVillageId}
            onChange={handleVillageChange}
            disabled={!selectedDistrictId || loadingVillages}
            className={selectClass}
          >
            <option value="">
              {!selectedDistrictId ? '-- Pilih Kecamatan Dulu --' : '-- Pilih Kelurahan / Desa --'}
            </option>
            {villages.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} {v.postal_code ? `(${v.postal_code})` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Selected Result & Distance Badge */}
      {(currentProv || currentReg || currentDist || currentVil) && (
        <div
          className={`pt-2.5 flex flex-wrap items-center justify-between gap-2 border-t text-xs ${
            isAdmin ? 'border-[#E6EBF1]' : 'border-stone-200/60'
          }`}
        >
          <div className={`flex items-center gap-1.5 ${isAdmin ? 'text-[#262626]' : 'text-stone-700'}`}>
            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="font-medium">
              {[currentProv?.name, currentReg?.name, currentDist?.name, currentVil?.name].filter(Boolean).join(' → ')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            {activeDistanceKm !== undefined && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold tabular-nums border ${
                  isAdmin
                    ? 'bg-[#E6F4FF] text-[#0958D9] border-[#91CAFF]'
                    : 'bg-amber-50 text-amber-900 border-amber-200'
                }`}
              >
                <Route className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Estimasi Jarak: ± {formatDistanceKm(activeDistanceKm)}
                  {originLabel ? ` dari ${originLabel}` : ' dari studio'}
                </span>
              </span>
            )}
            {activeLat && activeLng && (
              <span className={`inline-flex items-center gap-1 font-mono ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
                <MapPin className={`w-3.5 h-3.5 shrink-0 ${isAdmin ? 'text-[#1677FF]' : 'text-amber-700'}`} />
                <span>
                  {activeLat}, {activeLng}
                </span>
              </span>
            )}
          </div>
        </div>
      )}

      {!hasOriginCoords && isAdmin && (
        <p className="text-[11px] text-[#AD6800] bg-[#FFFBE6] border border-[#FFE58F] rounded-lg px-3 py-1.5">
          Titik koordinat studio belum diatur. Lengkapi di menu <strong>Profil &amp; Alamat → Alamat &amp; Lokasi</strong> agar estimasi jarak otomatis terhitung.
        </p>
      )}
    </div>
  );
};
