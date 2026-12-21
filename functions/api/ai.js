// =========================================================================
// [API] CLOUDFLARE PAGES FUNCTION — /api/ai
// Modul:
//   [PROMPT 1] ATP          -> Kritis Elemen vs Aspek + Taksonomi SOLO (JSON)
//   [PROMPT 2] RPE          -> Rincian Pekan Efektif 1 Tahun / per Semester
//   [PROMPT 3] SCAN_KALDIK  -> Ekstrak saran minggu 4/5 & kode kegiatan Promes
//   [PROMPT 4] DOKUMEN_UMUM -> Modul Ajar, LKPD, Soal, Kisi-kisi, Rubrik, dll.
// =========================================================================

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
      semester,
      tahunAjaran,
      jadwalTeks,
      kaldikTeks,
      referensiCP,
      atpRingkas,
      topik,
      jumlahTP,
      detail,
    } = body;

    let prompt = "";
    let isJsonOutput = false;

    // ---------------------------------------------------------------------
    // [PROMPT 1] GENERATOR TP & ATP (KRITIS ELEMEN vs ASPEK + TAKSONOMI SOLO)
    // ---------------------------------------------------------------------
    if (jenis === "ATP") {
      isJsonOutput = true;
      prompt = `Anda adalah pakar kurikulum SMK/SMA/SMP Indonesia (Kemendikdasmen) yang sangat kritis dan teliti dalam membedah dokumen Capaian Pembelajaran (CP).

TUGAS UTAMA:
Analisis teks CP di bawah ini mengikuti rantai berpikir wajib:
**ELEMEN RESMI -> CP -> TP (Taksonomi SOLO) -> ATP (Urutan Linier 1 Fase)**

IDENTITAS MAPEL:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Alokasi Waktu: ${jpPerMinggu || 2} JP per minggu
- Konteks / Tema Terapan Jurusan: ${topik || "-"}
- Target Jumlah TP: ${jumlahTP || "6 sampai 12 TP (proporsional untuk 1 tahun ajaran / 1 fase)"}
- Catatan Tambahan Guru: ${detail || "-"}

ATURAN KRITIS PEMISAHAN "ELEMEN" vs "ASPEK/MATERI" (WAJIB DIPATUHI!):
1. Identifikasi **ELEMEN RESMI** persis sebagaimana tertulis di bagian/tabel "Elemen" pada dokumen CP. DILARANG mengarang elemen baru dari daftar sub-topik, materi, atau aspek!
2. **KHUSUS MATA PELAJARAN PROJEK IPAS (SMK/MAK):**
   - Projek IPAS HANYA memiliki **3 ELEMEN RESMI**, yaitu:
     (a) "Menjelaskan fenomena secara ilmiah"
     (b) "Mendesain dan mengevaluasi penyelidikan ilmiah"
     (c) "Menerjemahkan data dan bukti-bukti secara ilmiah"
   - 7 Aspek IPAS (*Makhluk hidup dan lingkungannya*; *Zat dan perubahannya*; *Energi dan perubahannya*; *Bumi dan antariksa*; *Keruangan dan konektivitas antarruang dan waktu*; *Interaksi, komunikasi, sosialisasi, institusi sosial dan dinamika sosial*; *Perilaku ekonomi dan kesejahteraan*) **BUKAN ELEMEN!** Aspek-aspek tersebut WAJIB dilebur ke dalam kolom \`topik_materi\` dan konteks \`tujuan_pembelajaran\`, sedangkan kolom \`elemen\` HANYA boleh berisi salah satu dari 3 Elemen resmi di atas!
3. Untuk mata pelajaran selain Projek IPAS, lakukan pemeriksaan kritis yang sama: hanya gunakan nama heading Elemen resmi yang ada di CP. Materi/tema/aspek/konteks wajib masuk ke \`topik_materi\`, bukan ke \`elemen\`.
4. **Rumusan TP (2 Komponen Wajib):** setiap TP wajib memuat **Kompetensi** (selaras Taksonomi SOLO: Unistructural -> Multistructural -> Relational -> Extended Abstract) + **Lingkup Materi/Aspek & Konteks Terapan**.
5. **Pengurutan ATP:** susun TP secara linier logis dari kemampuan sederhana ke kompleks (Unistructural/Multistructural -> Relational -> Extended Abstract), dan distribusikan seimbang ke semester "Ganjil" dan "Genap".
6. **Alokasi JP:** pastikan \`alokasi_jp\` tiap TP merupakan kelipatan ${jpPerMinggu || 2} JP (misal ${(jpPerMinggu || 2) * 2}, ${(jpPerMinggu || 2) * 3}, dst.) dan realistis untuk 1 tahun ajaran (sekitar 18–20 pekan efektif per semester × ${jpPerMinggu || 2} JP).

TEKS CP:
"""
${(referensiCP || "").slice(0, 22000)}
"""

KEMBALIKAN HANYA JSON VALID dengan struktur persis seperti ini (tanpa teks pengantar atau markdown):
{
  "ringkasan_elemen": [
    "Nama Elemen Resmi 1",
    "Nama Elemen Resmi 2"
  ],
  "catatan_analisis": "Penjelasan singkat bagaimana elemen resmi dipisahkan dari aspek/lingkup materi CP",
  "items": [
    {
      "kode_tp": "TP-01",
      "semester": "Ganjil",
      "elemen": "Nama Elemen Resmi Persis dari CP",
      "capaian_pembelajaran": "Ringkasan esensial CP pada elemen terkait",
      "level_solo": "Unistructural",
      "tujuan_pembelajaran": "Rumusan TP lengkap (kompetensi + lingkup materi & konteks terapan)",
      "topik_materi": "Nama Aspek (jika IPAS) — Topik / Tema Terapan Jurusan",
      "strategi_model": "Project Based Learning (PjBL)",
      "metode_pembelajaran": "Diskusi, Observasi, Eksperimen, Presentasi",
      "alokasi_jp": ${(jpPerMinggu || 2) * 3}
    }
  ]
}`;
    }

    // ---------------------------------------------------------------------
    // [PROMPT 2] GENERATOR RPE (RINCIAN PEKAN EFEKTIF)
    // ---------------------------------------------------------------------
    else if (jenis === "RPE") {
      prompt = `Anda adalah asisten administrasi guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
Buatkan dokumen resmi **RINCIAN PEKAN EFEKTIF (RPE)** berdasarkan Kaldik, Jadwal Mengajar, dan daftar ATP/TP berikut:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran / Semester: ${tahunAjaran || "2026/2027"} / ${semester || "Ganjil & Genap"}
- Alokasi Waktu: ${jpPerMinggu || 2} JP per minggu
- Jadwal Mengajar Guru: ${jadwalTeks || "Sesuai jadwal reguler"}
- Referensi Kaldik: ${kaldikTeks || "Gunakan kalender pendidikan standar Kemendikdasmen tahun ajaran berjalan"}
- Catatan Tambahan Guru: ${detail || "-"}

RINGKASAN TP & ATP YANG SUDAH DISUSUN GURU:
${atpRingkas || "Belum ada ATP tersimpan; gunakan estimasi distribusi materi dari CP."}

REFERENSI CP (ringkas):
${referensiCP ? referensiCP.slice(0, 7000) : "-"}

SUSUNAN WAJIB (HTML BERSIH):
Jika semester "Ganjil & Genap", buat bagian lengkap terpisah untuk **Semester Ganjil (Juli–Desember)** dan **Semester Genap (Januari–Juni)**, lalu Rekap 1 Tahun!
Untuk setiap semester sertakan:
1. Identitas Mata Pelajaran & Semester.
2. **Tabel I: Perhitungan Jumlah Pekan** (No, Bulan, Jumlah Pekan, Pekan Tidak Efektif, Pekan Efektif, Keterangan).
3. **Tabel II: Rincian Pekan Tidak Efektif** (No, Bulan, Uraian Kegiatan seperti MPLS/STS/SAS/Libur Hari Besar/Kegiatan Sekolah/Rapor/Libur Semester/Cadangan, Jumlah Pekan).
4. **Tabel III: Perhitungan Jam Pelajaran (JP) Efektif** (Pekan Efektif × ${jpPerMinggu || 2} JP, dikurangi cadangan/asesmen bila ada, JP Efektif Inti).
5. **Tabel IV: Distribusi Alokasi Waktu per TP / Materi** (sesuaikan jumlah JP-nya agar pas dengan total JP efektif).

Tulis langsung HTML bersih (<h3>, <h4>, <p>, <table>, <thead>, <tbody>, <tr>, <th>, <td>) tanpa markdown \`\`\`html dan tanpa kop surat.`;
    }

    // ---------------------------------------------------------------------
    // [PROMPT 3] SCAN KALDIK OTOMATIS UNTUK KONFIGURASI MINGGU PROMES (JSON)
    // ---------------------------------------------------------------------
    else if (jenis === "SCAN_KALDIK") {
      isJsonOutput = true;
      prompt = `Analisis teks Kalender Pendidikan (Kaldik) dan catatan guru berikut untuk memetakan jumlah minggu (4 atau 5) serta kegiatan pada setiap minggu selama 1 tahun ajaran (Ganjil: Juli–Desember; Genap: Januari–Juni).
Tahun Ajaran: ${tahunAjaran || "2026/2027"}

TEKS KALDIK / CATATAN:
"""
${(kaldikTeks || "").slice(0, 18000)}
${detail ? "\nCATATAN TAMBAHAN: " + detail : ""}
"""

Gunakan HANYA kode status minggu berikut ini:
- "EF"   : Pekan Efektif KBM (untuk mengajar TP)
- "MPLS" : Masa Pengenalan Lingkungan Sekolah / Awal Masuk
- "STS"  : Sumatif Tengah Semester (PTS/STS)
- "SAS"  : Sumatif Akhir Semester / SAT / PSAS
- "LHB"  : Libur Hari Besar / Keagamaan / Nasional / Idul Fitri
- "KGT"  : Kegiatan Sekolah / Class Meeting / Kokurikuler / HUT / Pesantren Kilat
- "ANBK" : Asesmen Nasional / TKA / Ujian Sekolah
- "RPR"  : Pengolahan Nilai & Pembagian Rapor
- "LIB"  : Libur Semester (Ganjil / Genap)
- "CAD"  : Pekan Cadangan / Remidi / Pengayaan

KEMBALIKAN HANYA JSON VALID dengan struktur tepat seperti berikut (semua 12 bulan wajib ada, array minggu panjangnya persis 4 atau 5 sesuai jumlah minggu bulan tersebut):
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
  "catatan": "Ringkasan singkat asumsi kaldik yang dipetakan"
}`;
    }

    // ---------------------------------------------------------------------
    // [PROMPT 4] DOKUMEN UMUM LAINNYA (Modul Ajar/RPP, LKPD, Soal, dll.)
    // ---------------------------------------------------------------------
    else {
      prompt = `Anda adalah asisten administrasi guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam / 8 Dimensi Profil Lulusan Permendikdasmen).
Buatkan dokumen "${jenis}" yang lengkap, rapi, dan siap cetak untuk:
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas || "-"} ${fase || ""}
- Topik / Materi: ${topik || "-"}
- Catatan / Alokasi JP / Format Tambahan: ${detail || "-"}
${atpRingkas ? `\nREFERENSI TP/ATP TERKAIT:\n${atpRingkas}\n` : ""}
${referensiCP ? `\nREFERENSI CP:\n"""\n${referensiCP.slice(0, 12000)}\n"""` : ""}
Jika membuat Modul Ajar / RPP, wajib cantumkan 8 Dimensi Profil Lulusan (Keimanan & Ketakwaan, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi) dan prinsip Pembelajaran Mendalam (Berkesadaran, Bermakna, Menggembirakan) serta pengalaman belajar (Memahami, Mengaplikasi, Merefleksi).
Tulis langsung dalam HTML bersih (<h3>, <h4>, <p>, <ul>, <ol>, <table>) tanpa markdown \`\`\`html dan tanpa kop surat.`;
    }

    // Pemanggilan Gemini API (Primary: gemini-3.5-flash-lite, Fallback: gemini-3.5-flash)
    const callGemini = async (modelName) => {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: isJsonOutput
              ? { responseMimeType: "application/json", temperature: 0.35 }
              : { temperature: 0.45 },
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `Error ${modelName}`);
      return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    };

    let rawText = "";
    try {
      rawText = await callGemini("gemini-3.5-flash-lite");
    } catch (_err) {
      rawText = await callGemini("gemini-3.5-flash");
    }

    if (isJsonOutput) {
      const cleaned = rawText.replace(/```json|```/gi, "").trim();
      const parsed = JSON.parse(cleaned);
      return new Response(JSON.stringify(parsed), {
        headers: { "Content-Type": "application/json" },
      });
    }

    const cleanHtml = rawText.replace(/```html|```/gi, "").trim();
    return new Response(JSON.stringify({ result: cleanHtml }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
