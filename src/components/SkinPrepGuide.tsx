import React from 'react';
import { MUAProfile } from '../types/mua';
import { Droplets, Moon, Sun, CheckCircle2 } from 'lucide-react';

interface SkinPrepGuideProps {
  profile: MUAProfile;
}

export const SkinPrepGuide: React.FC<SkinPrepGuideProps> = ({ profile }) => {
  const steps = [
    {
      period: 'H-7 Menjelang Acara',
      icon: Droplets,
      badge: 'Fase Hidrasi',
      title: 'Kunci Hidrasi & Stop Perawatan Keras',
      points: [
        'Konsumsi air putih minimal 2 - 2.5 liter per hari untuk menjaga elastisitas pori-pori kulit.',
        'Hentikan pemakaian serum eksfoliasi berkonsentrasi tinggi (AHA, BHA, Retinol) serta facial ekstraksi jerawat.',
        'Gunakan pelembab (moisturizer) bertekstur gel atau krim yang menenangkan kulit.',
      ],
    },
    {
      period: 'H-3 & H-1 Acara',
      icon: Moon,
      badge: 'Fase Penenangan',
      title: 'Sheet Masking & Tidur Berkualitas',
      points: [
        'Aplikasikan hydrating sheet mask dingin selama 15 menit setiap malam (pilih varian ceramide atau hyaluronic acid).',
        'Cukup tidur 7-8 jam per malam untuk mencegah lingkaran gelap bawah mata dan kondisi kulit dehidrasi.',
        'Hindari mencoba produk skincare atau makeup baru yang belum pernah dipakai sebelumnya.',
      ],
    },
    {
      period: 'Hari-H Saat Tim MUA Tiba',
      icon: Sun,
      badge: 'Pagi Hari Acara',
      title: 'Wajah Bersih & Kesiapan Busana',
      points: [
        'Cuci muka dengan gentle cleanser 30 menit sebelum jadwal rias dimulai.',
        'Jangan kenakan sunscreen tebal ber-SPF tinggi untuk mencegah flashback putih di kamera foto profesional.',
        'Kenakan kemeja atau baju ber-zipper/kancing depan agar riasan dan tatanan rambut tidak rusak saat berganti gaun pengantin.',
      ],
    },
  ];

  return (
    <section id="skin-prep" className="py-20 bg-[#FAF8F5]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <div className="flex items-center justify-center gap-2 text-xs uppercase tracking-widest text-stone-500 font-medium mb-3">
            <span>Rahasia Riasan Menempel Sempurna</span>
            <span aria-hidden="true">·</span>
            <span>Panduan Klien</span>
          </div>
          <h2 className="font-serif text-3xl sm:text-4xl text-stone-900 font-normal tracking-tight [text-wrap:balance]">
            Catatan Skin Preparation Dari Meja Rias Adinda
          </h2>
          <p className="mt-3 text-sm text-stone-600 leading-relaxed">
            Riasan terbaik berawal dari kanvas kulit yang terhidrasi sehat. Ikuti panduan praktis berikut agar makeup tahan hingga 14 jam tanpa crack maupun luntur.
          </p>
        </div>

        {/* 3 Step Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {steps.map((step, idx) => {
            const Icon = step.icon;
            return (
              <div
                key={idx}
                className="bg-white p-7 rounded-2xl border border-stone-200/90 shadow-xs flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-stone-500 mb-4">
                    <span className="font-semibold text-stone-900 flex items-center gap-1.5">
                      <Icon className="w-4 h-4 text-stone-700" />
                      <span>{step.period}</span>
                    </span>
                    <span className="text-[11px] text-stone-400 font-medium">{step.badge}</span>
                  </div>

                  <h3 className="font-serif text-xl font-normal text-stone-900 mb-3">
                    {step.title}
                  </h3>

                  <ul className="space-y-2.5 text-xs text-stone-600">
                    {step.points.map((pt, pIdx) => (
                      <li key={pIdx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-4 border-t border-stone-100 text-[11px] text-stone-400 italic">
                  Notifikasi tips ini juga akan otomatis dikirimkan ke WhatsApp Anda di H-3.
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
