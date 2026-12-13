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
      if (response.ok) {
        return data;
      }

      lastError = data.error?.message || lastError;
      const isBusy =
        response.status === 503 ||
        response.status === 429 ||
        /high demand|overloaded|unavailable|try again/i.test(lastError);

      if (!isBusy) {
        throw new Error(lastError);
      }

      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  throw new Error(
    "Server Gemini AI sedang padat sementara. Silakan tunggu 1 menit lalu klik Proses ulang."
  );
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
      semester,
      tahunAjaran,
      jadwalTeks,
      kaldikTeks,
      referensiCP,
      daftarATP,
      cakupanProta,
      topik,
      jumlahTP,
      detail,
    } = body;

    // =========================================================================
    // MODE 1: ANALISIS CP -> ATP (JSON TERSTRUKTUR 7 KOLOM)
    // =========================================================================
    if (jenis === "ATP") {
      if (!referensiCP || !referensiCP.trim()) {
        return new Response(
          JSON.stringify({ error: "Dokumen CP untuk mata pelajaran ini masih kosong. Lengkapi dulu di Submenu 1." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }

      const targetJumlah = jumlahTP
        ? `Buat tepat ${jumlahTP} Tujuan Pembelajaran (TP).`
        : `Pecah seluruh ruang lingkup CP secara proporsional menjadi 6 sampai 10 Tujuan Pembelajaran (TP) yang menuntaskan 1 fase secara utuh (Semester Ganjil dan Genap).`;

      const promptATP = `Anda adalah pakar kurikulum nasional Indonesia (Kepka BSKAP No. 046/H/KR/2025 & Panduan Pembelajaran dan Asesmen).
Susun Alur Tujuan Pembelajaran (ATP) untuk:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Alokasi Waktu: ${jpPerMinggu || 2} JP per minggu
- Tema Terapan / Fokus Konteks per Elemen: ${topik || "Sesuaikan konteks lingkungan & kehidupan peserta didik"}
- Catatan Tambahan Guru: ${detail || "-"}

TEKS CAPAIAN PEMBELAJARAN (CP):
"""
${referensiCP.slice(0, 12000)}
"""

ATURAN PENYUSUNAN ATP:
1. ${targetJumlah}
2. ATP bersifat SATU alur linier yang logis (dari sederhana ke kompleks), tuntas satu fase, dan tidak bercabang.
3. Beri "kode_tp" berurutan (TP-01, TP-02, dst.).
4. "tujuan_pembelajaran" wajib memuat 2 komponen utama: Kompetensi (kemampuan konkret + tahap berpikir Taksonomi SOLO: Unistructural, Multistructural, Relational, Extended Abstract) dan Lingkup Materi (konsep utama CP + tema terapan jurusan).
5. Buat ringkas dan padat agar seluruh item lengkap:
   - "elemen": Nama Elemen / Aspek CP.
   - "capaian_pembelajaran": Kutipan inti CP pada elemen tersebut (maksimal 2 kalimat ringkas).
   - "tujuan_pembelajaran": Rumusan lengkap TP.
   - "topik_materi": Materi pokok & tema terapan kontekstualnya.
   - "strategi_model": Model pembelajaran (misal: Project Based Learning, Problem Based Learning, Discovery Learning, Inquiry Learning).
   - "metode_pembelajaran": Metode pembelajaran konkret (misal: Observasi, Eksperimen, Diskusi, Studi Kasus, Presentasi).
   - "alokasi_jp": Angka kelipatan ${jpPerMinggu || 2}.
   - "semester": "Ganjil" atau "Genap".

Kembalikan array JSON berisi objek dengan properti: urutan, kode_tp, semester, elemen, capaian_pembelajaran, level_solo, tujuan_pembelajaran, topik_materi, strategi_model, metode_pembelajaran, alokasi_jp.`;

      const data = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptATP }] }],
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: 8192,
          responseMimeType: "application/json",
        },
      });

      let rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
      rawText = rawText.replace(/```json|```/gi, "").trim();

      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (e) {
        const firstBracket = rawText.indexOf("[");
        const lastBracket = rawText.lastIndexOf("]");
        if (firstBracket !== -1 && lastBracket !== -1) {
          parsed = JSON.parse(rawText.slice(firstBracket, lastBracket + 1));
        } else {
          throw new Error("Respons AI tidak berbentuk JSON valid. Coba isi Target Jumlah TP dengan angka 6 atau 8 lalu klik Proses ulang.");
        }
      }

      let items = [];
      if (Array.isArray(parsed)) {
        items = parsed;
      } else if (parsed && typeof parsed === "object") {
        const foundArray = Object.values(parsed).find((val) => Array.isArray(val));
        if (foundArray) items = foundArray;
      }

      if (!items.length) {
        throw new Error("AI tidak menemukan butir TP dari teks CP. Pastikan teks CP di Submenu 1 sudah terisi lengkap.");
      }

      return new Response(JSON.stringify({ items }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // =========================================================================
    // MODE 2: GENERATOR DOKUMEN HTML (RPE, PROTA_PROMES, RPP, LKPD, ASESMEN)
    // =========================================================================
    let instruksiKhusus = "";

    if (jenis === "RPE") {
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
${referensiCP ? referensiCP.slice(0, 10000) : "Sesuaikan dengan ruang lingkup materi umum."}`;
    } else if (jenis === "PROTA_PROMES") {
      instruksiKhusus = `
Buatkan dokumen resmi **PROGRAM TAHUNAN (PROTA) DAN PROGRAM SEMESTER (PROMES)** dengan spesifikasi:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran: ${tahunAjaran || "2026/2027"}
- Alokasi Waktu: ${jpPerMinggu || 2} JP per minggu
- Cakupan Dokumen Diminta: ${cakupanProta || "Prota + Promes Semester Ganjil & Genap"}
- Referensi Kalender Pendidikan (Kaldik): ${kaldikTeks || "Gunakan kalender pendidikan standar Kemendikdasmen"}
- Catatan Tambahan Guru: ${detail || "-"}

DAFTAR TUJUAN PEMBELAJARAN (TP) DARI ATP YANG WAJIB DIPETAKAN:
"""
${daftarATP || "Turunkan dari CP berikut: " + (referensiCP || "").slice(0, 8000)}
"""

ATURAN PENYUSUNAN TABEL HTML PROTA & PROMES (SANGAT PENTING):
1. **Bagian I: PROGRAM TAHUNAN (PROTA)**
   - Buat tabel identitas singkat (Mapel, Fase/Kelas, Tahun Ajaran, JP/Minggu).
   - Buat tabel Prota dengan kolom: No, Semester, Elemen, Kode & Tujuan Pembelajaran (TP), Lingkup Materi, Alokasi Waktu (JP). Hitung baris Total JP Semester Ganjil, Total JP Semester Genap, dan Total JP 1 Tahun.
2. **Bagian II: PROGRAM SEMESTER (PROMES) — MATRIKS MINGGUAN**
   - Buat tabel matriks horizontal untuk **Semester Ganjil (Juli – Desember)** dan **Semester Genap (Januari – Juni)** sesuai cakupan diminta.
   - Struktur kolom tabel matriks Promes:
     * Baris Header 1: No (rowspan=2), Kode & Tujuan Pembelajaran / Materi (rowspan=2), Jml JP (rowspan=2), lalu 6 nama bulan (masing-masing colspan=5 untuk Pekan 1–5).
     * Baris Header 2: angka 1, 2, 3, 4, 5 di bawah masing-masing bulan.
   - Distribusikan angka JP (misal: ${jpPerMinggu || 2}) secara berurutan pada pekan-pekan efektif sesuai total alokasi JP setiap TP.
   - Untuk pekan tidak efektif (MPLS, STS, SAS/SAT, Libur Semester, Libur Hari Besar), beri style latar berwarna pada sel tersebut (misal: style="background-color:#fee2e2;text-align:center;font-weight:bold;") dan tulis kode singkatnya (MPLS / STS / SAS / LS / LHB), lalu sertakan daftar keterangan singkatan di bawah tabel.`;
    } else {
      instruksiKhusus = `
Buatkan dokumen "${jenis}" dengan rincian:
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas || ""} ${fase || ""}
- Topik / Materi Pokok: ${topik || "-"}
- Catatan Tambahan: ${detail || "Sesuaikan dengan standar kurikulum terbaru"}
${referensiCP ? `\nWAJIB MENGACU PADA CP BERIKUT:\n"""\n${referensiCP.slice(0, 15000)}\n"""` : ""}`;
    }

    const prompt = `Anda adalah asisten administrasi dan kurikulum guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
${instruksiKhusus}

ATURAN FORMAT OUTPUT (SANGAT PENTING):
1. Tulis langsung isi dokumen dalam format HTML bersih menggunakan tag <h3>, <h4>, <p>, <ul>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>.
2. JANGAN gunakan tanda markdown seperti \`\`\`html atau ** atau #.
3. Jangan membuat Kop Surat di bagian paling atas karena Kop Surat Gambar akan dipasang otomatis oleh sistem saat dicetak/diunduh ke Word. Mulai langsung dari judul dokumen.`;

    const data = await callGeminiWithFallback(apiKey, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192 },
    });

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
