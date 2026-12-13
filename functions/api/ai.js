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
      jenis = "",
      mapel = "-",
      kelas = "-",
      fase = "-",
      jpPerMinggu = 2,
      semester = "Ganjil",
      tahunAjaran = "2026/2027",
      jadwalTeks = "",
      kaldikTeks = "",
      referensiCP = "",
      topik = "-",
      detail = "",
    } = body;

    const jenisLower = jenis.toLowerCase();
    const blokCP = referensiCP
      ? `\nWAJIB MENGACU PADA CAPAIAN PEMBELAJARAN (CP) BERIKUT:\n"""\n${referensiCP.slice(0, 18000)}\n"""`
      : "\nSesuaikan dengan ruang lingkup materi pokok Kurikulum Nasional terbaru.";

    let instruksiKhusus = "";

    // 1. CABANG RINCIAN PEKAN EFEKTIF (RPE)
    if (jenisLower.includes("rpe") || jenisLower.includes("pekan efektif")) {
      instruksiKhusus = `
Buatkan dokumen resmi **RINCIAN PEKAN EFEKTIF (RPE)** dengan spesifikasi:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran / Semester: ${tahunAjaran || "2026/2027"} / Semester ${semester || "Ganjil"}
- Alokasi Waktu: ${jpPerMinggu || 2} JP per minggu
- Jadwal Mengajar Guru: ${jadwalTeks || "Sesuai jadwal reguler"}
- Referensi Kalender Pendidikan (Kaldik): ${kaldikTeks || "Gunakan kalender pendidikan standar Kemendikdasmen semester berjalan"}
- Catatan Tambahan Guru: ${detail || "-"}

SUSUNAN WAJIB DOKUMEN RPE (DALAM TABEL HTML RAPI):
1. **Identitas Mata Pelajaran** (Mapel, Fase/Kelas, Semester, Tahun Ajaran, Jumlah JP/Minggu).
2. **Tabel I: Perhitungan Jumlah Pekan dalam Satu Semester** (Kolom: No, Nama Bulan, Jumlah Pekan, Pekan Tidak Efektif, Pekan Efektif, Keterangan). Hitung totalnya secara akurat.
3. **Tabel II: Rincian Pekan Tidak Efektif** (Kolom: No, Bulan, Kegiatan / Libur / Ujian / MPLS / Asesmen, Jumlah Pekan).
4. **Tabel III: Perhitungan Jam Pelajaran (JP) Efektif**:
   - Jumlah Pekan Efektif = ... pekan
   - Jumlah Jam Pelajaran Efektif = (Jumlah Pekan Efektif × ${jpPerMinggu || 2} JP) = ... JP
   - Cadangan / Remedial / Pengayaan = ... JP
   - Jam Efektif untuk Materi Pokok = ... JP
5. **Distribusi Alokasi Waktu Materi Berdasarkan CP**:
${blokCP}`;

    // 2. CABANG ALUR TUJUAN PEMBELAJARAN (ATP) TAKSONOMI SOLO
    } else if (jenisLower.includes("atp") || jenisLower.includes("solo")) {
      instruksiKhusus = `
Buatkan dokumen **ALUR TUJUAN PEMBELAJARAN (ATP) BERBASIS TAKSONOMI SOLO** dengan spesifikasi:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran: ${tahunAjaran || "2026/2027"}
- Alokasi Waktu: ${jpPerMinggu || 2} JP per minggu
- Fokus Topik / Lingkup: ${topik || "Seluruh elemen pada CP"}
- Catatan Tambahan Guru: ${detail || "-"}
${blokCP}

SUSUNAN WAJIB DOKUMEN ATP SOLO (DALAM TABEL HTML RAPI):
1. **Identitas Dokumen & Rasional Singkat Alur** (Mapel, Fase/Kelas, Tahun Ajaran, dan uraian singkat alur logika pengurutan tujuan pembelajaran).
2. **Tabel Matriks ATP Taksonomi SOLO** dengan kolom wajib:
   - **Elemen CP**
   - **Kode TP** (contoh: TP.1, TP.2, dst.)
   - **Rumusan Tujuan Pembelajaran (TP)** (menggunakan kata kerja operasional terukur)
   - **Level Taksonomi SOLO** (petakan bertahap dari *Unistructural*, *Multistructural*, *Relational*, hingga *Extended Abstract*)
   - **Materi Pokok / Konten Esensial**
   - **Dimensi Profil Lulusan (8 DPL)** yang relevan
   - **Alokasi Waktu (JP)**`;

    // 3. CABANG PROGRAM TAHUNAN (PROTA) & PROGRAM SEMESTER (PROSEM)
    } else if (jenisLower.includes("prota") || jenisLower.includes("prosem") || jenisLower.includes("program")) {
      instruksiKhusus = `
Buatkan dokumen lengkap **PROGRAM TAHUNAN (PROTA) DAN PROGRAM SEMESTER (PROSEM)** dengan spesifikasi:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran: ${tahunAjaran || "2026/2027"}
- Semester Fokus Prosem: ${semester || "Ganjil & Genap"}
- Alokasi Waktu: ${jpPerMinggu || 2} JP per minggu
- Referensi Kaldik / Pekan Efektif: ${kaldikTeks || "Sesuai kalender pendidikan tahun berjalan"}
- Catatan Tambahan Guru: ${detail || "-"}
${blokCP}

SUSUNAN WAJIB DOKUMEN PROTA & PROSEM (DALAM TABEL HTML RAPI):
1. **BAGIAN A: PROGRAM TAHUNAN (PROTA)**
   - Identitas (Mapel, Fase/Kelas, Tahun Ajaran, JP/Minggu).
   - Tabel Prota dengan kolom: **No**, **Semester** (Ganjil/Genap), **Kode & Tujuan Pembelajaran / Materi Pokok**, **Alokasi Waktu (JP)**, dan **Keterangan**. Sertakan baris jumlah total JP Semester Ganjil, Genap, dan Total Setahun.
2. **BAGIAN B: PROGRAM SEMESTER (PROSEM)**
   - Tabel Distribusi Mingguan Semester ${semester || "Ganjil"} dengan kolom: **No**, **Kode TP / Materi Pokok**, **Alokasi JP**, diikuti kolom **Bulan dan Pekan ke- (1 s.d. 5)** untuk 6 bulan dalam semester tersebut.
   - Beri tanda jumlah JP pada pekan efektif pembelajaran, dan beri keterangan/arsiran teks untuk pekan tidak efektif (MPLS, STS/PTS, SAS/PAS, Libur Semester).`;

    // 4. CABANG MODUL AJAR / RPP PEMBELAJARAN MENDALAM & 8 DPL
    } else if (jenisLower.includes("rpp") || jenisLower.includes("modul ajar") || jenisLower.includes("8 dpl")) {
      instruksiKhusus = `
Buatkan dokumen resmi **MODUL AJAR / RPP PEMBELAJARAN MENDALAM (DEEP LEARNING)** dengan spesifikasi:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Semester / Tahun Pelajaran: ${semester || "Ganjil"} / ${tahunAjaran || "2026/2027"}
- Topik / Materi Pokok: ${topik || "-"}
- Alokasi Waktu: ${detail || `${jpPerMinggu || 2} JP (1 Pertemuan)`}
${blokCP}

SUSUNAN WAJIB MODUL AJAR / RPP PEMBELAJARAN MENDALAM (GUNAKAN TABEL HTML RAPI):
1. **A. Identitas Modul** (Tabel: Nama Penyusun, Satuan Pendidikan, Mata Pelajaran, Fase/Kelas, Semester/Tahun Ajaran, Topik/Materi, Alokasi Waktu).
2. **B. Identifikasi Peserta Didik & Desain Pembelajaran**:
   - **8 Dimensi Profil Lulusan (8 DPL)**: Pilih dan jelaskan dimensi yang ditargetkan dari (1) Keimanan & Ketakwaan terhadap Tuhan YME, (2) Kewargaan, (3) Penalaran Kritis, (4) Kreativitas, (5) Kolaborasi, (6) Kemandirian, (7) Kesehatan, (8) Komunikasi.
   - **Tujuan Pembelajaran (TP)** & **Kriteria Ketercapaian Tujuan Pembelajaran (KKTP)**.
   - **Praktik Pedagogis, Kemitraan Pembelajaran, Lingkungan Belajar, dan Pemanfaatan Digital**.
3. **C. Pengalaman Belajar (Langkah-Langkah Pembelajaran Mendalam)**:
   Sajikan dalam **Tabel Langkah Pembelajaran** (Kolom: Tahap & Alokasi Waktu, Aktivitas Guru & Peserta Didik, Prinsip Pembelajaran Mendalam):
   - **Kegiatan Awal**: Apersepsi kontekstual & asesmen awal/diagnostik singkat.
   - **Kegiatan Inti**: Wajib memuat tiga pengalaman belajar berkesadaran (*Mindful*), bermakna (*Meaningful*), dan menggembirakan (*Joyful*) melalui tahapan:
     1) **Memahami** (eksplorasi konsep esensial & kontekstual)
     2) **Mengaplikasi** (pemecahan masalah nyata / proyek / eksperimen / studi kasus)
     3) **Merefleksi** (evaluasi diri, metakognisi, dan rencana tindak lanjut)
   - **Kegiatan Penutup**: Simpulan kolaboratif, umpan balik, dan informasi pertemuan berikutnya.
4. **D. Asesmen Pembelajaran**:
   - Bentuk asesmen awal, proses (formatif), dan akhir (sumatif) beserta **Tabel Rubrik Penilaian** (Kriteria, Perlu Bimbingan, Cukup, Baik, Sangat Baik).`;

    // 5. CABANG DEFAULT UNTUK JENIS DOKUMEN LAINNYA (LKPD, ASESMEN, KISI-KISI, DLL.)
    } else {
      instruksiKhusus = `
Buatkan dokumen "${jenis}" dengan rincian:
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas || ""} ${fase || ""}
- Semester / Tahun Ajaran: ${semester || "-"} / ${tahunAjaran || "2026/2027"}
- Topik / Materi Pokok: ${topik || "-"}
- Catatan Tambahan: ${detail || "Sesuaikan dengan standar kurikulum terbaru"}
${blokCP}`;
    }

    const prompt = `Anda adalah asisten administrasi dan kurikulum guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
${instruksiKhusus}

ATURAN FORMAT OUTPUT (SANGAT PENTING):
1. Tulis langsung isi dokumen dalam format HTML bersih menggunakan tag <h3>, <h4>, <p>, <ul>, <ol>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <strong>.
2. Tambahkan atribut border="1" cellpadding="6" cellspacing="0" style="width:100%; border-collapse:collapse;" pada setiap tag <table> agar tampilan pratinjau di layar maupun hasil ekspor ke file Word (.doc) langsung rapi bergaris.
3. JANGAN gunakan tanda markdown seperti \`\`\`html atau ** atau #.
4. Jangan membuat Kop Surat di bagian paling atas karena Kop Surat Gambar akan dipasang otomatis oleh sistem saat dicetak/diunduh ke Word. Mulai langsung dari judul dokumen (misalnya <h3>RINCIAN PEKAN EFEKTIF (RPE)</h3>).`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      }
    );

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error?.message || "Gagal menghubungi layanan Gemini AI.");
    }

    let htmlResult = data.candidates?.[0]?.content?.parts?.[0]?.text || "<p>Tidak ada hasil.</p>";
    htmlResult = htmlResult.replace(/```html|```/gi, "").trim();

    return new Response(JSON.stringify({ result: htmlResult }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
