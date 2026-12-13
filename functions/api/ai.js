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
      topik,
      jumlahTP,
      detail,
    } = body;

    // =========================================================================
    // MODE 1: ANALISIS CP -> ATP (PRINSIP KURIKULUM NASIONAL & TAKSONOMI SOLO)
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
        : `Pecah seluruh ruang lingkup CP secara proporsional menjadi 6 sampai 12 Tujuan Pembelajaran (TP) yang menuntaskan 1 fase secara utuh (Semester Ganjil dan Genap).`;

      const promptATP = `Anda adalah pakar kurikulum nasional Indonesia (Kepka BSKAP No. 046/H/KR/2025 & Panduan Pembelajaran dan Asesmen).
Susun Alur Tujuan Pembelajaran (ATP) untuk:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Alokasi Waktu: ${jpPerMinggu || 2} JP per minggu
- Tema Terapan / Fokus Konteks per Elemen (dari Guru): ${topik || "Sesuaikan konteks lingkungan & kehidupan peserta didik"}
- Catatan Tambahan Guru: ${detail || "-"}

TEKS CAPAIAN PEMBELAJARAN (CP):
"""
${referensiCP.slice(0, 22000)}
"""

PRINSIP & ATURAN WAJIB PENYUSUNAN ATP:
1. ${targetJumlah}
2. ATP bersifat SATU alur linier yang logis (dari kemampuan sederhana ke kompleks), tuntas satu fase (tidak terpotong di tengah jalan), dan tidak bercabang.
3. Setiap TP wajib diberi "kode_tp" berurutan (TP-01, TP-02, TP-03, dst.).
4. Penulisan "tujuan_pembelajaran" wajib merupakan tujuan unit pembelajaran (goals, bukan objectives harian) dan memuat 2 KOMPONEN UTAMA:
   - Kompetensi (kemampuan konkret & tahap berpikir sesuai progresi Taksonomi SOLO: Unistructural -> Multistructural -> Relational -> Extended Abstract).
   - Lingkup Materi (konsep utama CP yang dipadukan dengan konteks/tema terapan jurusan jika diberikan guru).
5. Isi setiap kolom secara ringkas, jelas, dan operasional:
   - "elemen": Nama Elemen / Aspek dari CP.
   - "capaian_pembelajaran": Kutipan inti CP pada elemen tersebut yang dituju TP ini.
   - "tujuan_pembelajaran": Rumusan lengkap TP (Kompetensi + Lingkup Materi).
   - "topik_materi": Pokok materi & tema terapan kontekstualnya.
   - "strategi_model": Strategi atau Model pembelajaran yang relevan (misal: Project Based Learning, Problem Based Learning, Discovery Learning, Inquiry Learning).
   - "metode_pembelajaran": Metode pembelajaran konkret (misal: Observasi lapangan, eksperimen, diskusi kelompok, studi kasus, demonstrasi, presentasi).
   - "alokasi_jp": Angka kelipatan ${jpPerMinggu || 2} JP.
   - "semester": "Ganjil" untuk paruh awal fase, "Genap" untuk paruh akhir fase.

FORMAT OUTPUT WAJIB:
Kembalikan HANYA array JSON murni tanpa teks pengantar dan tanpa pembungkus \`\`\`json:
[
  {
    "urutan": 1,
    "kode_tp": "TP-01",
    "semester": "Ganjil",
    "elemen": "Nama Elemen / Aspek",
    "capaian_pembelajaran": "Ringkasan bunyi CP pada elemen terkait...",
    "level_solo": "Unistructural",
    "tujuan_pembelajaran": "Peserta didik mampu ...",
    "topik_materi": "Materi Pokok (Konteks/Tema Terapan)",
    "strategi_model": "Discovery Learning",
    "metode_pembelajaran": "Observasi, Diskusi, Studi Literatur",
    "alokasi_jp": 4
  }
]`;

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptATP }] }],
            generationConfig: { temperature: 0.35 },
          }),
        }
      );

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error?.message || "Gagal menghubungi layanan Gemini AI.");
      }

      let rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
      rawText = rawText.replace(/```json|```/gi, "").trim();
      const firstBracket = rawText.indexOf("[");
      const lastBracket = rawText.lastIndexOf("]");
      if (firstBracket !== -1 && lastBracket !== -1) {
        rawText = rawText.slice(firstBracket, lastBracket + 1);
      }

      let items = [];
      try {
        items = JSON.parse(rawText);
      } catch (parseErr) {
        throw new Error("Respons AI belum terbaca sebagai daftar TP. Silakan klik Proses ulang.");
      }

      return new Response(JSON.stringify({ items }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // =========================================================================
    // MODE 2: GENERATOR DOKUMEN HTML (RPE, PROTA/PROMES, RPP, LKPD, ASESMEN)
    // =========================================================================
    let instruksiKhusus = "";

    if (jenis === "RPE") {
      instruksiKhusus = `
Buatkan dokumen resmi **RINCIAN PEKAN EFEKTIF (RPE)** dengan spesifikasi:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase \vert{}\vert{} "-"} / ${kelas || "-"}
- Tahun Ajaran / Semester: ${tahunAjaran \vert{}\vert{} "2026/2027"} / Semester ${semester || "Ganjil"}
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
5. **Distribusi Alokasi Waktu Materi Berdasarkan CP** (acu singkat pada CP berikut jika relevan):
${referensiCP ? referensiCP.slice(0, 12000) : "Sesuaikan dengan ruang lingkup materi umum."}`;
    } else {
      instruksiKhusus = `
Buatkan dokumen "${jenis}" dengan rincian:
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas \vert{}\vert{} ""} ${fase || ""}
- Topik / Materi Pokok: ${topik || "-"}
- Catatan Tambahan: ${detail || "Sesuaikan dengan standar kurikulum terbaru"}
${referensiCP ? `\nWAJIB MENGACU PADA CP BERIKUT:\n"""\n${referensiCP.slice(0, 20000)}\n"""` : ""}`;
    }

    const prompt = `Anda adalah asisten administrasi dan kurikulum guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
${instruksiKhusus}

ATURAN FORMAT OUTPUT (SANGAT PENTING):
1. Tulis langsung isi dokumen dalam format HTML bersih menggunakan tag <h3>, <p>, <ul>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>.
2. JANGAN gunakan tanda markdown seperti \`\`\`html atau ** atau #.
3. Jangan membuat Kop Surat di bagian paling atas karena Kop Surat Gambar akan dipasang otomatis oleh sistem saat dicetak/diunduh ke Word. Mulai langsung dari judul dokumen (misalnya <h3>RINCIAN PEKAN EFEKTIF (RPE)</h3>).`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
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
