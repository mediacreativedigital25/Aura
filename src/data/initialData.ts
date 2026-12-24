import {
  ServicePackage,
  PortfolioItem,
  ClientReview,
  Booking,
  MUAProfile,
  IntegrationSettings,
  ScheduleBlock,
  HomepageConfig,
  CashBankAccount,
  PaymentTransaction,
  Promotion,
  ServiceCategoryItem,
  EventTypeItem,
} from '../types/mua';
import { DEFAULT_MESSAGE_TEMPLATES } from '../lib/messageTemplates';
import { DEFAULT_CHANGELOG_ENTRIES } from './changelogData';

export const INITIAL_PROFILE: MUAProfile = {
  atelierName: 'Aura Atelier Makeup',
  artistName: 'Adinda Larasati',
  tagline: 'Seni Rias Wajah Intim & Anggun yang Menonjolkan Karakter Alami Anda',
  bio: 'Sejak 2018, saya memfokuskan seni rias pada estetika flawless natural glow yang tahan lama tanpa mengubah keunikan wajah Anda. Menggunakan produk premium internasional dan higienitas alat bersertifikasi.',
  whatsappNumber: '6281234567890',
  ownerNotificationPhone: '6281234567890',
  instagramHandle: '@adindamua.atelier',
  province: 'DKI Jakarta',
  city: 'Jakarta Selatan',
  district: 'Kebayoran Baru',
  village: 'Senayan',
  studioAddress: 'Jl. Senopati No. 42',
  latitude: '-6.2250',
  longitude: '106.8000',
  mapsUrl: 'https://maps.google.com/?q=Senayan+Kebayoran+Baru+Jakarta+Selatan',
  operationalHours: 'Selasa - Minggu: 05:00 - 19:00 WIB',
  dpPercentage: 30,
  portraitImage: '/src/assets/images/mua_artist_portrait_1796544176326.jpg',
  heroImage: '/src/assets/images/mua_hero_bridal_1796544176700.jpg',
  termsAndConditions: [
    'Booking tanggal dianggap sah setelah pembayaran Uang Muka (DP) minimal 30% dan konfirmasi melalui sistem.',
    'Pelunasan dilakukan paling lambat H-3 sebelum waktu acara dimulai.',
    'Biaya sudah termasuk transport tim untuk area hingga 20 km dari lokasi bisnis (Jakarta Selatan & sekitarnya).',
    'Reschedule tanggal diperbolehkan maksimal 1 kali selambatnya H-14, tergantung ketersediaan jadwal kosong.',
    'Klien dianjurkan mengikuti panduan Skin Prep H-3 untuk hasil riasan maksimal yang menempel sempurna.',
  ],
  skinPrepTips: [
    {
      title: 'H-7: Hidrasi & No Peeling',
      advice: 'Perbanyak minum air putih (2L/hari), gunakan hydrating toner & moisturizer. Hindari perawatan laser, chemical peeling, atau facial ekstraksi jerawat keras seminggu menjelang acara.',
    },
    {
      title: 'H-3: Istirahat Cukup & Sheet Mask',
      advice: 'Gunakan sheet mask yang melembabkan (non-exfoliating). Istirahat tidur minimal 7-8 jam untuk mencegah mata sembap dan lingkar hitam.',
    },
    {
      title: 'Hari-H: Wajah Bersih Tanpa Sunscreen Berlebih',
      advice: 'Cuci muka dengan gentle cleanser sebelum tim MUA tiba. Jangan gunakan sunscreen atau krim tebal ber-SPF tinggi agar alas bedak tidak mengalami flashback kamera.',
    },
  ],
};

export const INITIAL_PACKAGES: ServicePackage[] = [];

export const INITIAL_PORTFOLIO: PortfolioItem[] = [];

export const INITIAL_REVIEWS: ClientReview[] = [];

export const INITIAL_BOOKINGS: Booking[] = [];

export const INITIAL_SCHEDULE_BLOCKS: ScheduleBlock[] = [
  {
    date: '2026-12-25',
    reason: 'Libur Hari Raya Natal',
    isFullDayBlocked: true,
  },
  {
    date: '2026-12-31',
    reason: 'Persiapan Event Tahun Baru Khusus',
    isFullDayBlocked: true,
  },
  {
    date: '2027-01-01',
    reason: 'Libur Operasional Tahun Baru',
    isFullDayBlocked: true,
  },
];

export const INITIAL_SETTINGS: IntegrationSettings = {
  fonnteDevice: '',
  autoSendConfirmation: true,
  autoSendReminderH3: true,
  autoSendReminderH1: true,
  reminderH3Template: `Halo Kak {clientName} yang cantik! ✨\n\nIni pengingat hangat dari {atelierName} ({artistName}). Acara {serviceName} Kakak tinggal 3 hari lagi lho ({eventDate}).\n\n📌 Tips Skin Prep H-3:\n1. Minum air putih 2 liter/hari agar kulit lembab bercahaya.\n2. Hindari facial ekstraksi komedo & perawatan peeling keras.\n3. Tidur nyenyak malam ini ya Kak agar mata segar.\n\nTim kami siap hadir di {eventLocation} pukul {eventTime} WIB. Jika ada pertanyaan atau arahan lokasi, langsung kabari kami di nomor ini ya! 💖`,
  reminderH1Template: `Selamat malam Kak {clientName}! 🌸\n\nBesok adalah hari istimewa Kakak ({serviceName}). Tim {atelierName} akan tiba sesuai jadwal pukul {eventTime} WIB di {eventLocation}.\n\n📌 Ceklis Terakhir Malam Ini:\n- Bersihkan wajah dengan sabun muka lembut sebelum tidur.\n- Kenakan kemeja/baju berkancing depan saat dirias agar tidak merusak tatanan rambut saat berganti busana.\n- Istirahat yang cukup dan nikmati momen bahagia besok!\n\nSampai jumpa besok pagi Kak! Hubungi kami jika butuh bantuan: {whatsappNumber}`,
  reminderH0Template: `Semangat pagi Kak {clientName}! ☀️\n\nTim MUA {atelierName} sedang dalam perjalanan menuju lokasi Kakak di {eventLocation} untuk sesi {serviceName} pukul {eventTime} WIB.\n\nPastikan ruangan makeup memiliki pencahayaan baik dan stopkontak untuk alat hair styling ya Kak. Let's make you shine today! ✨`,
  messageTemplates: DEFAULT_MESSAGE_TEMPLATES,
  supabaseUrl: '',
  supabaseAnonKey: '',
  supabaseSyncEnabled: false,
  r2AccountId: '',
  r2BucketName: '',
  r2PublicDomain: '',
  changelogs: DEFAULT_CHANGELOG_ENTRIES,
};

export const INITIAL_HOMEPAGE_CONFIG: HomepageConfig = {
  liveSalesNotification: {
    enabled: true,
    sourceFilter: 'confirmed_only',
    nameFormat: 'first_name',
  },
  hero: {
    visible: true,
    kicker: 'Atelier Dekorasi & Tata Rias Privat · Jakarta Selatan · Sejak 2018',
    headline: 'Menyatukan keharmonisan dekorasi ruang acara dan tata rias wajah yang intim & berkarakter.',
    subtitle:
      'Layanan terpadu spesialis dekorasi pelaminan, backdrop lamaran, dan tata rias pengantin (Akad, Resepsi & Wisuda) yang serasi dalam satu konsep warna. Tahan lama hingga 14 jam dan tertata rapi dari instalasi hingga selesai acara.',
    primaryCtaText: 'Lihat Jadwal & Reservasi',
    secondaryCtaText: 'Daftar Paket & Harga',
    whatsappCtaText: 'Konsultasi Cepat WA',
    showDateChecker: true,
    dateCheckerTitle: 'Cek Ketersediaan Tanggal Acara Anda',
    artistBadgeRole: 'Founder · Lead MUA & Decor Director',
    artistRatingLabel: '4.9 (120+ Klien)',
    showProofBar: true,
    proofItems: [
      {
        title: 'Tata Rias 14 Jam',
        desc: 'Complexion tahan keringat & air mata haru.',
      },
      {
        title: 'Dekorasi Custom',
        desc: 'Backdrop, bunga segar & lighting serasi.',
      },
      {
        title: 'Produk & Tim Steril',
        desc: 'Kosmetik high-end & instalasi tepat waktu.',
      },
      {
        title: 'WhatsApp Reminder',
        desc: 'Notifikasi jadwal, survei & skin prep H-3.',
      },
    ],
  },
  portfolio: {
    visible: true,
    kicker: 'Galeri Karya Terpadu · Dekorasi & Tata Rias',
    title: 'Koleksi Dekorasi Acara & Tata Rias Pengantin',
    subtitle:
      'Lihat harmoni hasil karya kami—mulai dari penataan pelaminan dan backdrop lamaran hingga sapuan rias wajah yang bercahaya di bawah lampu sorot maupun cahaya alami.',
    showBeforeAfterSlider: true,
    sliderKicker: 'Transformasi Riasan Nyata',
    sliderTitle: 'Akad Nikah Modern Sundanese Siger',
    sliderDesc:
      'Geser garis pembanding untuk melihat langsung bagaimana teknik skin prep dan complexion velvet kami mampu meratakan warna kulit dan menyamarkan pori tanpa menimbun lapisan tebal.',
    sliderBeforeImage: '/src/assets/images/mua_artist_portrait_1796544176326.jpg',
    sliderAfterImage: '/src/assets/images/portfolio_flawless_sundanese_1796544175807.jpg',
  },
  whyChooseUs: {
    visible: true,
    kicker: 'Standar Kualitas Layanan · Dekorasi & Tata Rias',
    title: 'Alasan Pengantin Mempercayakan Dekorasi & Rias Kepada Kami',
    subtitle:
      'Satu mitra untuk dua elemen terpenting hari bahagia Anda. Kami menghadirkan ketenangan melalui keselarasan palet warna, ketelitian teknik, dan tim instalasi yang rapi.',
    items: [
      {
        id: 'why-1',
        title: '100% Produk Rias Premium',
        desc: 'Kami menggunakan kosmetik high-end internasional teruji (Dior, Charlotte Tilbury, NARS, Chanel) yang aman bagi kulit sensitif tanpa risiko iritasi.',
      },
      {
        id: 'why-2',
        title: 'Desain Dekorasi & Bunga Kurasi',
        desc: 'Backdrop custom dengan perpaduan bunga segar dan silk premium yang palet warnanya disesuaikan langsung dengan nuansa busana dan riasan pengantin.',
      },
      {
        id: 'why-3',
        title: 'Complexion Tahan 14 Jam',
        desc: 'Teknik layering skin prep mikro memastikan riasan tetap halus, tahan keringat, dan tidak retak di smile line dari akad pagi hingga malam resepsi.',
      },
      {
        id: 'why-4',
        title: 'Instalasi Rapi & Tepat Waktu',
        desc: 'Tim dekorasi bekerja sesuai jadwal loading venue dengan konstruksi kokoh, penataan kabel lighting tersembunyi, dan pembersihan area usai acara.',
      },
      {
        id: 'why-5',
        title: 'Steril & Higienitas Terjaga',
        desc: 'Seluruh kuas rias disterilkan dengan UV-C box sebelum sesi, sementara properti kursi, karpet, dan kain pelaminan selalu dicuci bersih setiap acara.',
      },
      {
        id: 'why-6',
        title: 'Keselarasan Konsep One-Stop',
        desc: 'Tidak perlu repot menyamakan tone warna antar vendor terpisah—tim dekorasi dan MUA kami berkoordinasi dalam satu atap agar foto acara tampak serasi.',
      },
      {
        id: 'why-7',
        title: 'Pengingat WhatsApp Otomatis',
        desc: 'Sistem WhatsApp terintegrasi mengirimkan panduan persiapan kulit (Skin Prep), konfirmasi jadwal loading dekorasi, dan pengingat H-3 serta H-1.',
      },
      {
        id: 'why-8',
        title: 'Pendampingan Touch-Up & Standby',
        desc: 'Tim kami siaga mendampingi pergantian busana, touch-up riasan pengantin, serta pengecekan pencahayaan area pelaminan sepanjang acara berlangsung.',
      },
    ],
  },
  services: {
    visible: true,
    kicker: 'Layanan Terpadu · Dekorasi & Tata Rias',
    title: 'Layanan Dekorasi Acara & Tata Rias Profesional',
    subtitle:
      'Pilih layanan satuan maupun paket gabungan serasi untuk pernikahan, lamaran, pengajian, hingga momen kelulusan dalam satu koordinasi rapi.',
    items: [
      {
        id: 'wedding',
        title: 'Tata Rias Pengantin / Bridal',
        subtitle: 'Akad Nikah, Resepsi, Adat & Modern',
        desc: 'Layanan rias eksklusif pengantin dengan ganti look riasan, pendampingan touch-up, pemasangan paes/siger/veil, dan free rias ibu pengantin.',
        tag: 'MUA Utama',
      },
      {
        id: 'decor-wedding',
        title: 'Dekorasi Pelaminan Wedding',
        subtitle: 'Backdrop 6–8m, Bunga Segar & Lighting',
        desc: 'Penataan pelaminan pernikahan elegan dengan lengkungan bunga mix fresh-silk, sofa pengantin, kursi keluarga, standing flower, dan sorot hangat.',
        tag: 'Dekorasi Utama',
      },
      {
        id: 'engagement',
        title: 'Rias Lamaran & Engagement',
        subtitle: 'Soft Glam Romantis & Fresh Glow',
        desc: 'Konsep riasan berkarakter peach-rose bronze yang memancarkan aura bahagia tanpa terkesan berlebihan di hadapan kedua keluarga besar.',
        tag: 'MUA Populer',
      },
      {
        id: 'decor-lamaran',
        title: 'Dekorasi Backdrop Lamaran',
        subtitle: 'Panel Arched 3–4m & Welcome Sign',
        desc: 'Dekorasi lamaran intim untuk rumah maupun restoran dengan panel modern, inisial pasangan, kursi rotan/velvet, dan rangkaian bunga asimetris.',
        tag: 'Dekorasi Favorit',
      },
      {
        id: 'decor-syukuran',
        title: 'Dekorasi Pengajian & Syukuran',
        subtitle: 'Backdrop Minimalis & Area Lesehan',
        desc: 'Penataan khidmat untuk pengajian pranikah, siraman, atau syukuran keluarga lengkap dengan karpet tenun, bantal duduk rapi, dan lentera hangat.',
        tag: 'Dekorasi Intimate',
      },
      {
        id: 'graduation',
        title: 'Wisuda & Graduation Makeup',
        subtitle: 'Fresh Youthful Glass Skin',
        desc: 'Formula complexion ultra-ringan yang tahan panas di area kampus dan tetap fotogenik saat sesi foto toga bersama keluarga.',
        tag: 'Favorit Mahasiswi',
      },
      {
        id: 'photoshoot',
        title: 'Pre-wedding & Sesi Foto',
        subtitle: 'Outdoor & Indoor Standby',
        desc: 'Pendampingan rias on-location selama 4–5 jam dengan 2 kali pergantian look pakaian, disesuaikan dengan pencahayaan kamera fotografer.',
        tag: 'Sesi Kreatif',
      },
      {
        id: 'event',
        title: 'Bundling & Rias Keluarga',
        subtitle: 'Paket Serasi + Rombongan Pesta',
        desc: 'Gabungan paket Dekorasi + MUA dalam satu keranjang pesanan sekaligus penataan rias ibu, mertua, dan bridesmaid agar palet acara selaras.',
        tag: 'Layanan Terpadu',
      },
    ],
  },
  reviews: {
    visible: true,
    kicker: 'Kepercayaan & Testimoni · Klien Dekorasi & MUA',
    title: 'Kisah Bahagia Para Pengantin & Tuan Rumah',
    subtitle:
      'Ketulusan ulasan dari pengantin, tuan rumah lamaran, dan wisudawati yang telah mempercayakan dekorasi maupun riasan hari istimewa mereka kepada tim kami.',
    allowSubmitReview: true,
  },
  pricing: {
    visible: true,
    kicker: 'Daftar Harga Transparan · Dekorasi & Tata Rias',
    title: 'Paket Dekorasi & Tata Rias Tanpa Biaya Tersembunyi',
    subtitle:
      'Pilih paket khusus Tata Rias, paket Dekorasi Acara, atau gabungkan keduanya ke Keranjang dalam satu pemesanan untuk tampilan acara yang serasi.',
    footnoteText: 'Memerlukan ukuran backdrop khusus, lokasi luar Jabodetabek, atau paket bundling keluarga besar?',
  },
  blog: {
    visible: true,
    kicker: 'Catatan & Panduan Persiapan · Atelier Blog',
    title: 'Inspirasi Dekorasi Acara & Tips Tata Rias Pengantin',
    subtitle:
      'Kumpulan panduan praktis dari tim dekorasi dan meja rias kami untuk membantu persiapan hari bahagia Anda berjalan tenang dan terarah.',
    posts: [
      {
        id: 'blog-1',
        title: 'Panduan Lengkap Skin Prep H-7 Menuju Hari Pernikahan',
        category: 'Tips Tata Rias',
        readTime: '4 Menit Baca',
        date: '15 November 2026',
        image: '/src/assets/images/mua_hero_bridal_1796544176700.jpg',
        snippet:
          'Rahasia complexion mulus tanpa retak di smile line dimulai dari kanvas kulit yang terhidrasi sehat seminggu sebelum hari-H.',
        content: [
          'Banyak calon pengantin mengira kunci riasan tahan lama semata-mata berasal dari foundation tebal atau bedak tabur berlapis-lapis. Padahal, rahasia sesungguhnya terletak pada kondisi sel kulit (skin prep) yang terhidrasi dengan baik.',
          'Mulai dari H-7, pastikan asupan air putih minimal 2 liter per hari. Hentikan pemakaian produk eksfoliasi keras seperti AHA/BHA tinggi atau retinol yang dapat memicu pengelupasan mikro saat hari-H.',
          'Di H-3, gunakan sheet mask berbahan dasar Hyaluronic Acid atau Ceramide setiap malam selama 15 menit. Ini akan mengunci kelembaban alami kulit sehingga alas bedak menempel dengan elastis dan tidak mengalami "crack" saat Anda tersenyum menyapa ratusan tamu.',
          'Pada pagi hari-H, cuci wajah dengan gentle cleanser bebas alkohol. Hindari memakai sunscreen tebal dengan SPF tinggi karena dapat memicu efek flashback putih saat terkena lampu kilat kamera fotografer.',
        ],
      },
      {
        id: 'blog-2',
        title: 'Cara Memilih Ukuran & Konsep Backdrop Lamaran di Rumah',
        category: 'Panduan Dekorasi',
        readTime: '4 Menit Baca',
        date: '02 November 2026',
        image: '/src/assets/images/decor_lamaran_backdrop_1797433002723.jpg',
        snippet:
          'Tips mengukur bidang dinding ruang tamu, jarak kursi, serta memilih panel lengkung agar ruangan rumah terasa lega di kamera.',
        content: [
          'Menyelenggarakan lamaran di rumah memberikan kehangatan tersendiri, namun pemilihan lebar backdrop sangat menentukan kelegaan ruang foto keluarga.',
          'Untuk ruang keluarga standar, ukuran backdrop lebar 3 hingga 4 meter dengan tinggi 2,4 meter adalah proporsi paling ideal. Hindari ornamen yang terlalu menonjol ke depan agar ruang gerak pembawa acara tetap leluasa.',
          'Pilihlah panel warna netral seperti krem bertekstur atau linen ivory agar memantulkan cahaya alami jendela dan membuat warna kebaya atau jas tampil lebih menonjol.',
          'Pastikan jalur akses pintu masuk rumah minimal selebar 80 cm dan bebas dari barang mudah pecah saat jadwal loading tim dekorasi tiba.',
        ],
      },
      {
        id: 'blog-3',
        title: 'Menyelaraskan Warna Pelaminan dengan Nuansa Rias Pengantin',
        category: 'Konsep Bundling',
        readTime: '5 Menit Baca',
        date: '28 Oktober 2026',
        image: '/src/assets/images/decor_wedding_pelaminan_1797433002385.jpg',
        snippet:
          'Mengapa palet bunga backdrop, suhu lampu sorot, dan tone riasan wajah harus dirancang bersamaan sejak awal.',
        content: [
          'Sering kali pengantin kaget melihat hasil foto pelaminan terasa kurang menyatu karena warna lampu dekorasi terlalu kuning atau latar bunga bertabrakan dengan warna lipstik dan kebaya.',
          'Kunci harmoni visual adalah menetapkan 1 warna jangkar (seperti Warm Ivory) dan 2 warna aksen (seperti Blush Rose & Sage) untuk seluruh elemen—mulai dari mawar pelaminan hingga rona perona pipi pengantin.',
          'Di Aura Atelier, tim dekorasi menyetel suhu lampu sorot di kisaran warm neutral (3200K–4000K) yang ramah kamera sehingga complexion satin glow pengantin terlihat cerah alami tanpa bayangan keras.',
          'Memesan paket gabungan Dekorasi dan Tata Rias dalam satu manajemen memudahkan proses uji warna sebelum hari-H sekaligus menghemat biaya koordinasi.',
        ],
      },
      {
        id: 'blog-4',
        title: 'Adat Siger & Paes vs Modern Soft Glam: Menentukan Gaya Acara',
        category: 'Konsep & Budaya',
        readTime: '5 Menit Baca',
        date: '10 Oktober 2026',
        image: '/src/assets/images/portfolio_flawless_sundanese_1796544175807.jpg',
        snippet:
          'Memadukan mahkota tradisional dan dekorasi pengajian bernuansa tenang agar seluruh rangkaian acara tetap terasa modern dan personal.',
        content: [
          'Rangkaian pernikahan Indonesia umumnya diawali pengajian yang khidmat di rumah, lalu berlanjut pada akad nikah adat dan resepsi modern.',
          'Untuk acara pengajian dan syukuran, dekorasi lesehan dengan karpet tenun netral, bantal velvet, serta bunga sudut putih-sage memberikan suasana teduh yang nyaman bagi tamu senior maupun keluarga.',
          'Saat memasuki prosesi Akad, modifikasi riasan Sunda Siger maupun Paes Jawa dengan complexion satin modern menjaga wajah tetap segar, awet muda, dan serasi dengan latar pelaminan modern.',
          'Kombinasi paket pengajian, dekorasi pelaminan, dan tata rias dua look memungkinkan seluruh rangkaian acara Anda memiliki benang merah estetika yang konsisten.',
        ],
      },
    ],
  },
  faq: {
    visible: true,
    kicker: 'Bantuan & Informasi Penting · Tanya Jawab',
    title: 'Pertanyaan Seputar Dekorasi & Tata Rias (FAQ)',
    subtitle:
      'Temukan jawaban cepat seputar prosedur booking, paket bundling Dekorasi + MUA, akses loading gedung, serta ketentuan jadwal.',
    items: [
      {
        id: 'faq-1',
        q: 'Apakah saya bisa memesan paket Dekorasi sekaligus Tata Rias (Bundling)?',
        a: 'Tentu saja! Anda bisa memasukkan paket Tata Rias dan paket Dekorasi ke dalam Keranjang sekaligus sebelum Checkout, atau memilih opsi Bundling. Pemesanan gabungan mendapatkan kemudahan koordinasi satu tim serta promo khusus bundling.',
      },
      {
        id: 'faq-2',
        q: 'Bagaimana prosedur untuk mengunci tanggal jadwal acara?',
        a: 'Pilih paket melalui Katalog Harga atau formulir Reservasi di website ini. Tanggal Anda resmi terkunci setelah pembayaran Uang Muka (DP) minimal 30% dan bukti transfer dikonfirmasi pada halaman Cek Pesanan.',
      },
      {
        id: 'faq-3',
        q: 'Kapan tim dekorasi melakukan pemasangan (loading) di rumah atau gedung?',
        a: 'Untuk dekorasi rumah (lamaran/pengajian), pemasangan umumnya dilakukan H-1 sore atau subuh hari-H sekitar 3–4 jam sebelum acara. Untuk venue/gedung resepsi, kami mengikuti jadwal loading resmi pengelola gedung (biasanya malam H-1).',
      },
      {
        id: 'faq-4',
        q: 'Apakah ukuran backdrop dan warna bunga dekorasi bisa disesuaikan?',
        a: 'Ya, lebar pelaminan maupun backdrop lamaran dapat disesuaikan dengan luas ruangan Anda, begitu pula pemilihan warna bunga (ivory, blush, sage, terracotta, atau pastel) agar serasi dengan kebaya dan riasan.',
      },
      {
        id: 'faq-5',
        q: 'Apakah biaya paket sudah termasuk transportasi dan bongkar pasang?',
        a: 'Seluruh paket sudah termasuk biaya transportasi tim serta jasa pemasangan dan pembongkaran untuk radius hingga 20 km dari lokasi operasional kami di Jakarta Selatan (Jakarta, Tangerang Selatan, Depok). Lokasi di luar radius disesuaikan secara transparan.',
      },
      {
        id: 'faq-6',
        q: 'Apakah tersedia sesi uji coba rias (Trial Makeup) dan konsultasi desain dekorasi?',
        a: 'Untuk paket Bridal Signature dan Dekorasi Pelaminan, tersedia sesi konsultasi desain palet warna serta 1 sesi trial makeup bersama tim kami selambatnya H-14 sebelum hari acara.',
      },
      {
        id: 'faq-7',
        q: 'Bagaimana jika ada keluarga atau bridesmaid yang ingin ikut dirias?',
        a: 'Anda dapat menambahkan rias keluarga/bridesmaid tambahan langsung di formulir booking atau checkout dengan biaya Rp 400.000 per orang (sudah termasuk complexion tahan lama, hairdo/hijab styling, dan bulu mata).',
      },
      {
        id: 'faq-8',
        q: 'Kapan pelunasan dilakukan dan apakah tanggal bisa di-reschedule?',
        a: 'Pelunasan sisa biaya dilakukan paling lambat H-3 sebelum acara. Reschedule diperbolehkan maksimal 1 kali selambatnya H-14 selama tanggal pengganti masih tersedia di kalender kami.',
      },
    ],
    showWhatsappCta: true,
    whatsappCtaTitle: 'Butuh konsultasi paket Dekorasi & MUA khusus acara Anda?',
    whatsappCtaSubtitle: 'Tim atelier kami siap membantu menyusun konsep warna dan penawaran via WhatsApp.',
  },
  footer: {
    visible: true,
    showAdminLink: false,
    description:
      'Layanan terpadu Dekorasi Acara & Tata Rias Pengantin yang menghadirkan harmoni ruang dan riasan personal yang hangat di Jakarta, Tangerang, Bogor, dan sekitarnya.',
    ctaButtonText: 'Booking Jadwal Anda',
    bottomNote: 'Dekorasi, Tata Rias & Reservasi Privat',
    copyrightText: 'Aura Atelier. Seluruh Hak Cipta Dilindungi.',
  },
  showClientAuth: false,
};

export const INITIAL_CASH_ACCOUNTS: CashBankAccount[] = [];

export const INITIAL_PAYMENT_TRANSACTIONS: PaymentTransaction[] = [];

export const INITIAL_PROMOTIONS: Promotion[] = [];

export const INITIAL_SERVICE_CATEGORIES: ServiceCategoryItem[] = [
  {
    id: 'makeup',
    name: 'Makeup (Tata Rias)',
    description: 'Layanan tata rias pengantin, wisuda, lamaran, dan acara khusus.',
    isActive: true,
  },
  {
    id: 'decor',
    name: 'Decor (Dekorasi)',
    description: 'Layanan dekorasi pelaminan, backdrop lamaran, dan penataan venue.',
    isActive: true,
  },
];

export const INITIAL_EVENT_TYPES: EventTypeItem[] = [
  {
    id: 'wedding',
    name: 'Wedding / Bridal',
    description: 'Akad nikah, resepsi pernikahan, serta tata rias adat tradisional.',
    isActive: true,
  },
  {
    id: 'engagement',
    name: 'Lamaran / Engagement',
    description: 'Acara pertunangan dan lamaran resmi keluarga.',
    isActive: true,
  },
  {
    id: 'graduation',
    name: 'Wisuda',
    description: 'Acara kelulusan sekolah, sarjana, maupun pascasarjana.',
    isActive: true,
  },
  {
    id: 'photoshoot',
    name: 'Prewedding / Foto',
    description: 'Sesi pemotretan indoor maupun lokasi luar ruangan.',
    isActive: true,
  },
  {
    id: 'event',
    name: 'Syukuran / Acara',
    description: 'Pesta, kondangan, syukuran, dan acara keluarga.',
    isActive: true,
  },
];

