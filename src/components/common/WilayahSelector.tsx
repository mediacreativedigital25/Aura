import React, { useState, useEffect } from 'react';
import {
  getProvinces,
  getRegencies,
  getDistricts,
  getVillages,
  generateGoogleMapsUrl,
  WilayahProvince,
  WilayahRegency,
  WilayahDistrict,
  WilayahVillage,
} from '../../lib/wilayah';
import { MapPin, Check, Loader2, Navigation } from 'lucide-react';

interface WilayahSelectorProps {
  province?: string;
  city?: string;
  district?: string;
  village?: string;
  onSelect: (result: {
    province: string;
    city: string;
    district: string;
    village: string;
    latitude?: string;
    longitude?: string;
    mapsUrl?: string;
    postalCode?: string;
  }) => void;
}

export const WilayahSelector: React.FC<WilayahSelectorProps> = ({
  province = '',
  city = '',
  district = '',
  village = '',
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
      });
    }
  };

  const selectClass =
    'w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400 disabled:bg-stone-50 disabled:text-stone-400';
  const labelClass = 'block text-[11px] font-semibold text-stone-600 mb-1';

  const currentProv = provinces.find((p) => p.id === selectedProvinceId);
  const currentReg = regencies.find((r) => r.id === selectedRegencyId);
  const currentDist = districts.find((d) => d.id === selectedDistrictId);
  const currentVil = villages.find((v) => v.id === selectedVillageId);

  return (
    <div className="bg-stone-50/70 border border-stone-200/80 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Navigation className="w-4 h-4 text-amber-700" />
          <span className="text-xs font-semibold text-stone-900">
            Pencarian Otomatis Wilayah Indonesia (API Kemendagri / Emsifa)
          </span>
        </div>
        <span className="text-[11px] text-stone-500 font-mono">
          Hierarchy: Provinsi → Kota → Kecamatan → Kelurahan
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* 1. PROVINSI */}
        <div>
          <label className={labelClass}>
            1. Provinsi {loadingProvinces && <Loader2 className="w-3 h-3 animate-spin inline ml-1 text-amber-700" />}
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
            2. Kabupaten / Kota {loadingRegencies && <Loader2 className="w-3 h-3 animate-spin inline ml-1 text-amber-700" />}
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
            3. Kecamatan {loadingDistricts && <Loader2 className="w-3 h-3 animate-spin inline ml-1 text-amber-700" />}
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
            4. Kelurahan / Desa {loadingVillages && <Loader2 className="w-3 h-3 animate-spin inline ml-1 text-amber-700" />}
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

      {/* Selected Result Badge */}
      {(currentProv || currentReg || currentDist || currentVil) && (
        <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/60 text-xs">
          <div className="flex items-center gap-1.5 text-stone-700">
            <Check className="w-3.5 h-3.5 text-emerald-600" />
            <span className="font-medium">
              {[currentProv?.name, currentReg?.name, currentDist?.name, currentVil?.name].filter(Boolean).join(' → ')}
            </span>
          </div>

          {(currentVil?.lat || currentDist?.lat || currentReg?.lat || currentProv?.lat) && (
            <div className="flex items-center gap-2 text-[11px] font-mono text-stone-500">
              <MapPin className="w-3.5 h-3.5 text-amber-700" />
              <span>
                Koordinat Terpilih:{' '}
                {currentVil?.lat || currentDist?.lat || currentReg?.lat || currentProv?.lat},{' '}
                {currentVil?.lng || currentDist?.lng || currentReg?.lng || currentProv?.lng}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
