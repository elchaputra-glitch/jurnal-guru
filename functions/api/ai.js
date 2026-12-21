// =========================================================================
// [API] CLOUDFLARE PAGES FUNCTION — /api/ai
// Modul:
//   [PROMPT 1] ATP          -> Kritis Elemen vs Aspek + Taksonomi SOLO (JSON)
//   [PROMPT 2] RPE          -> Rincian Pekan Efektif 1 Tahun / per Semester
//   [PROMPT 3] SCAN_KALDIK  -> Ekstrak saran minggu 4/5 & kode kegiatan Promes
//   [PROMPT 4] MODUL_AJAR   -> RPP Pembelajaran Mendalam Siap Verifikasi LK 2 & LK 3 (Tanpa Poin)
//   [PROMPT 5] DOKUMEN_UMUM -> LKPD, Asesmen & Kisi-kisi, Soal, Rubrik, Catatan Wali Kelas
// =========================================================================

async function callGeminiWithFallback(apiKey, payload) {
  const models = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
  let lastError = "Server AI sedang sibuk.";

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    for (let attempt = 1; attempt <= 2; attempt++) {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (response.ok) return data;

      lastError = data.error?.message || lastError;
      const isBusy =
        response.status === 503 ||
        response.status === 429 ||
        /high demand|overloaded|unavailable|try again/i.test(lastError);

      if (!isBusy) throw new Error(lastError);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  throw new Error("Server Gemini AI sedang padat. Tunggu 1 menit lalu coba proses kembali.");
}

export async function onRequestPost(context) {
  try {
    const apiKey = context.env.GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "GEMINI_API_KEY belum dipasang di pengaturan Cloudflare Pages." }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    const body = await context.request.json();
    const {
      jenis,
      mapel,
      kelas,
      fase,
      jpPerMinggu,
      jpTotal,
      jumlahPertemuan,
      menitPerJP,
      semester,
      tahunAjaran,
      namaSekolah,
      namaGuru,
      jadwalTeks,
      kaldikTeks,
      referensiCP,
      atpRingkas,
      kodeTP,
      elemen,
      rumusanTP,
      topik,
      strategiModel,
      metode,
      kemitraan,
      lingkungan,
      pemanfaatanDigital,
      jumlahTP,
      detail,
    } = body;

    const jpMingguNum = Number(jpPerMinggu) > 0 ? Number(jpPerMinggu) : 2;
    let prompt = "";
    let isJsonOutput = false;
    let maxTokens = 8192;
    let temperature = 0.4;

    // ---------------------------------------------------------------------
    // [PROMPT 1] GENERATOR TP & ATP (KRITIS ELEMEN vs ASPEK + TAKSONOMI SOLO)
    // ---------------------------------------------------------------------
    if (jenis === "ATP") {
      isJsonOutput = true;
      temperature = 0.35;
      prompt = `Anda adalah pakar kurikulum SMK/SMA/SMP Indonesia (Kepka BSKAP No. 046/H/KR/2025 & Panduan Pembelajaran dan Asesmen).

TUGAS UTAMA:
Analisis teks CP di bawah ini mengikuti rantai berpikir wajib:
**ELEMEN RESMI -> CP -> TP (Taksonomi SOLO) -> ATP (Satu Alur Linier 1 Fase)**

IDENTITAS MAPEL:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Alokasi Waktu Input Pengajar: ${jpMingguNum} JP per minggu
- Konteks / Tema Terapan Jurusan: ${topik || "-"}
- Target Jumlah TP: ${jumlahTP || "6 sampai 12 TP (proporsional untuk 1 tahun ajaran / 1 fase)"}
- Catatan Tambahan Guru: ${detail || "-"}

ATURAN KRITIS PEMISAHAN "ELEMEN" vs "ASPEK/MATERI":
1. Identifikasi **ELEMEN RESMI** persis sebagaimana tertulis pada heading/tabel "Elemen" di dokumen CP. DILARANG membuat elemen baru dari sub-topik atau daftar aspek!
2. **KHUSUS MATA PELAJARAN PROJEK IPAS (SMK/MAK):**
   - Projek IPAS HANYA memiliki **3 ELEMEN RESMI**:
     (a) "Menjelaskan fenomena secara ilmiah"
     (b) "Mendesain dan mengevaluasi penyelidikan ilmiah"
     (c) "Menerjemahkan data dan bukti-bukti secara ilmiah"
   - 7 Aspek IPAS (*Makhluk hidup dan lingkungannya*; *Zat dan perubahannya*; *Energi dan perubahannya*; *Bumi dan antariksa*; *Keruangan dan konektivitas antarruang dan waktu*; *Interaksi, komunikasi, sosialisasi, institusi sosial dan dinamika sosial*; *Perilaku ekonomi dan kesejahteraan*) **BUKAN ELEMEN!** Aspek-aspek tersebut WAJIB dilebur ke dalam \`topik_materi\` dan konteks \`tujuan_pembelajaran\`.
3. Untuk mata pelajaran lain selain Projek IPAS, terapkan sikap kritis yang sama: hanya pakai nama Elemen resmi CP; topik/aspek masuk ke \`topik_materi\`.
4. **Rumusan TP (2 Komponen Wajib):** Kompetensi (selaras progresi Taksonomi SOLO: Unistructural -> Multistructural -> Relational -> Extended Abstract) + Lingkup Materi/Konteks Terapan.
5. **Alokasi JP:** Setiap \`alokasi_jp\` WAJIB menggunakan kelipatan **${jpMingguNum} JP** (sesuai input JP/minggu pengajar: ${jpMingguNum}, ${jpMingguNum * 2}, ${jpMingguNum * 3}, dst.) dan terbagi seimbang ke semester "Ganjil" dan "Genap".

TEKS CP:
"""
${(referensiCP || "").slice(0, 22000)}
"""

KEMBALIKAN HANYA JSON VALID:
{
  "ringkasan_elemen": ["Nama Elemen Resmi 1", "Nama Elemen Resmi 2"],
  "catatan_analisis": "Penjelasan singkat pemisahan elemen resmi dari aspek/materi CP",
  "items": [
    {
      "kode_tp": "TP-01",
      "semester": "Ganjil",
      "elemen": "Nama Elemen Resmi Persis dari CP",
      "capaian_pembelajaran": "Ringkasan esensial CP elemen terkait",
      "level_solo": "Unistructural",
      "tujuan_pembelajaran": "Rumusan TP lengkap (kompetensi + lingkup materi & konteks)",
      "topik_materi": "Aspek (jika ada) — Topik / Tema Terapan",
      "strategi_model": "Project Based Learning (PjBL)",
      "metode_pembelajaran": "Diskusi, Observasi, Praktik, Presentasi",
      "alokasi_jp": ${jpMingguNum * 3}
    }
  ]
}`;
    }

    // ---------------------------------------------------------------------
    // [PROMPT 2] GENERATOR RPE (RINCIAN PEKAN EFEKTIF)
    // ---------------------------------------------------------------------
    else if (jenis === "RPE") {
      temperature = 0.35;
      prompt = `Anda adalah asisten administrasi guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
Buatkan dokumen resmi **RINCIAN PEKAN EFEKTIF (RPE)** berdasarkan input pengajar berikut:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran / Semester: ${tahunAjaran || "2026/2027"} / ${semester || "Ganjil & Genap"}
- Alokasi Waktu Input Pengajar: **${jpMingguNum} JP per minggu** (gunakan angka ${jpMingguNum} ini secara konsisten!)
- Jadwal Mengajar Guru: ${jadwalTeks || "Sesuai jadwal reguler"}
- Referensi Kaldik: ${kaldikTeks || "Gunakan kalender pendidikan standar tahun ajaran berjalan"}
- Catatan Tambahan Guru: ${detail || "-"}

RINGKASAN TP & ATP TERSIMPAN:
${atpRingkas || "Belum ada ATP tersimpan; estimasikan distribusi materi dari CP."}

REFERENSI CP (ringkas):
${referensiCP ? referensiCP.slice(0, 7000) : "-"}

SUSUNAN WAJIB (HTML BERSIH):
Jika semester "Ganjil & Genap", buat bagian terpisah untuk **Semester Ganjil (Juli–Desember)** dan **Semester Genap (Januari–Juni)**, lalu Rekap 1 Tahun.
Untuk setiap semester sertakan:
1. Identitas Mata Pelajaran & Semester.
2. **Tabel I: Perhitungan Jumlah Pekan** (No, Bulan, Jumlah Pekan, Pekan Tidak Efektif, Pekan Efektif, Keterangan).
3. **Tabel II: Rincian Pekan Tidak Efektif** (No, Bulan, Uraian Kegiatan seperti MPLS/STS/SAS/Libur Hari Besar/Kegiatan Sekolah/Rapor/Libur Semester/Cadangan, Jumlah Pekan).
4. **Tabel III: Perhitungan JP Efektif** (Pekan Efektif × ${jpMingguNum} JP, cadangan/asesmen bila ada, JP Efektif Inti).
5. **Tabel IV: Distribusi Alokasi Waktu per TP / Materi** (jumlah JP disesuaikan dengan total JP efektif).

Tulis langsung HTML bersih tanpa markdown \`\`\`html dan tanpa kop surat.`;
    }

    // ---------------------------------------------------------------------
    // [PROMPT 3] SCAN KALDIK OTOMATIS UNTUK KONFIGURASI MINGGU PROMES (JSON)
    // ---------------------------------------------------------------------
    else if (jenis === "SCAN_KALDIK") {
      isJsonOutput = true;
      temperature = 0.25;
      prompt = `Analisis teks Kalender Pendidikan (Kaldik) berikut untuk memetakan jumlah minggu (4 atau 5) dan status kegiatan tiap minggu selama 1 tahun ajaran (Ganjil: Juli–Desember; Genap: Januari–Juni).
Tahun Ajaran: ${tahunAjaran || "2026/2027"}

TEKS KALDIK:
"""
${(kaldikTeks || "").slice(0, 18000)}
${detail ? "\nCATATAN TAMBAHAN: " + detail : ""}
"""

Gunakan HANYA kode status berikut:
- "EF"   : Pekan Efektif KBM
- "MPLS" : MPLS / Awal Masuk
- "STS"  : Sumatif Tengah Semester (PTS/STS)
- "SAS"  : Sumatif Akhir Semester / SAT / PSAS
- "LHB"  : Libur Hari Besar / Keagamaan / Nasional
- "KGT"  : Kegiatan Sekolah / Kokurikuler / Class Meeting
- "ANBK" : Asesmen Nasional / TKA / Ujian Sekolah
- "RPR"  : Pengolahan Nilai & Pembagian Rapor
- "LIB"  : Libur Semester
- "CAD"  : Cadangan / Remidi / Pengayaan

KEMBALIKAN HANYA JSON VALID (semua 12 bulan wajib ada, array panjangnya 4 atau 5 sesuai jumlah minggu bulan tersebut):
{
  "bulan": {
    "Juli": ["LIB","MPLS","EF","EF","EF"],
    "Agustus": ["EF","EF","EF","EF"],
    "September": ["EF","EF","EF","STS"],
    "Oktober": ["EF","EF","EF","EF","KGT"],
    "November": ["EF","EF","EF","EF"],
    "Desember": ["SAS","SAS","RPR","LIB"],
    "Januari": ["EF","EF","EF","EF"],
    "Februari": ["EF","EF","EF","EF"],
    "Maret": ["STS","LHB","EF","EF"],
    "April": ["EF","EF","EF","EF","EF"],
    "Mei": ["EF","EF","EF","CAD"],
    "Juni": ["SAS","SAS","RPR","LIB"]
  },
  "catatan": "Ringkasan singkat asumsi kaldik"
}`;
    }

    // ---------------------------------------------------------------------
    // [PROMPT 4] TAHAP 6 — MODUL AJAR / RPP PEMBELAJARAN MENDALAM
    //            SIAP VERIFIKASI LK 2 & LK 3 (KUALITATIF, TANPA SKOR/POIN)
    // ---------------------------------------------------------------------
    else if (jenis === "MODUL_AJAR") {
      temperature = 0.45;
      const totalJPNum = Number(jpTotal) > 0 ? Number(jpTotal) : jpMingguNum;
      const jmlPertemuanNum = Number(jumlahPertemuan) > 0 ? Number(jumlahPertemuan) : Math.max(1, Math.round(totalJPNum / jpMingguNum));
      const menitJPNum = Number(menitPerJP) > 0 ? Number(menitPerJP) : 45;
      const totalMenit = totalJPNum * menitJPNum;
      const menitPerPertemuan = Math.round(totalMenit / jmlPertemuanNum);

      prompt = `Anda adalah Konsultan Kurikulum Nasional & Fasilitator Pembelajaran Mendalam (Deep Learning) Kemendikdasmen Indonesia.

TUGAS UTAMA:
Susun **MODUL AJAR / RPP PEMBELAJARAN MENDALAM** yang operasional, mendalam, autentik, dan **SIAP DIVERIFIKASI** menggunakan:
1. **ACUAN UTAMA: LK 2 (Instrumen Umpan Balik OJT Pembelajaran Mendalam)** — bersifat **kualitatif, TANPA poin/angka skor**.
2. **ACUAN UTAMA: LK 3 (Instrumen Observasi Implementasi dan Refleksi Perencanaan Pembelajaran)** — berisi *Keselarasan, Implementasi Kerangka Pembelajaran, Langkah & Prinsip Pembelajaran Mendalam, Asesmen (Bukti & Catatan), serta Refleksi* — **TANPA poin/angka skor**.
3. **Panduan Pembelajaran & Asesmen (PPA)**, **8 Dimensi Profil Lulusan (Permendikdasmen No. 10/2025)**, dan **Kepka BSKAP No. 046/H/KR/2
