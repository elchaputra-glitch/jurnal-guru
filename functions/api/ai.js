// =========================================================================
// [API] CLOUDFLARE PAGES FUNCTION — /api/ai
// Mendukung: RPE, ATP (7 Kolom JSON), PROTA & PROMES (Dinamis 4/5 Minggu),
//            dan Dokumen Perangkat Ajar Lainnya (RPP, LKPD, Asesmen)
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
      atpItems,
      konfigMinggu,
      topik,
      jumlahTP,
      detail,
    } = body;

    let prompt = "";
    let isJsonOutput = false;

    // ---------------------------------------------------------------------
    // [PROMPT 1] GENERATOR RPE (Rincian Pekan Efektif)
    // ---------------------------------------------------------------------
    if (jenis === "RPE") {
      prompt = `Anda adalah asisten administrasi guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
Buatkan dokumen resmi RINCIAN PEKAN EFEKTIF (RPE):
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran / Semester: ${tahunAjaran || "2026/2027"} / Semester ${semester || "Ganjil"}
- Alokasi Waktu: ${jpPerMinggu || 2} JP per minggu
- Jadwal Mengajar Guru: ${jadwalTeks || "Sesuai jadwal reguler"}
- Referensi Kaldik: ${kaldikTeks || "Gunakan kalender pendidikan standar Kemendikdasmen semester berjalan"}
- Catatan Guru: ${detail || "-"}

SUSUNAN WAJIB (HTML BERSIH):
1. Identitas Mata Pelajaran (Mapel, Fase/Kelas, Semester, Tahun Ajaran, JP/Minggu).
2. Tabel I: Perhitungan Jumlah Pekan (No, Bulan, Jumlah Pekan, Pekan Tidak Efektif, Pekan Efektif, Keterangan).
3. Tabel II: Rincian Pekan Tidak Efektif (No, Bulan, Kegiatan/Libur/MPLS/STS/SAS, Jumlah Pekan).
4. Tabel III: Perhitungan JP Efektif (Pekan Efektif x ${jpPerMinggu || 2} JP, Cadangan, JP Efektif Materi Pokok).
5. Distribusi Alokasi Waktu Materi Berdasarkan CP:
${referensiCP ? referensiCP.slice(0, 10000) : "Sesuaikan dengan ruang lingkup materi umum."}

Tulis langsung HTML bersih (<h3>, <p>, <table>, <thead>, <tbody>, <tr>, <th>, <td>) tanpa markdown \`\`\`html dan tanpa kop surat.`;
    }

    // ---------------------------------------------------------------------
    // [PROMPT 2] GENERATOR ATP (Alur Tujuan Pembelajaran — Output JSON)
    // ---------------------------------------------------------------------
    else if (jenis === "ATP") {
      isJsonOutput = true;
      prompt = `Anda adalah pakar kurikulum SMK/SMA/SMP Indonesia.
Analisis teks Capaian Pembelajaran (CP) berikut menjadi daftar Tujuan Pembelajaran (TP) yang terstruktur menggunakan Taksonomi SOLO (Unistructural, Multistructural, Relational, Extended Abstract).
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- JP per Minggu: ${jpPerMinggu || 2}
- Topik / Tema Terapan Jurusan: ${topik || "-"}
- Target Jumlah TP: ${jumlahTP || "6 sampai 10 TP"}
- Catatan Tambahan: ${detail || "-"}

TEKS CP:
"""
${(referensiCP || "").slice(0, 20000)}
"""

KEMBALIKAN HANYA JSON VALID dengan struktur persis seperti ini (tanpa teks pengantar atau markdown):
{
  "items": [
    {
      "kode_tp": "TP-01",
      "semester": "Ganjil",
      "elemen": "Nama Elemen",
      "capaian_pembelajaran": "Ringkasan CP elemen terkait",
      "level_solo": "Unistructural",
      "tujuan_pembelajaran": "Rumusan TP lengkap",
      "topik_materi": "Topik / Tema Terapan",
      "strategi_model": "Project Based Learning (PjBL)",
      "metode_pembelajaran": "Diskusi, Observasi, Praktik",
      "alokasi_jp": 4
    }
  ]
}`;
    }

    // ---------------------------------------------------------------------
    // [PROMPT 3] GENERATOR PROTA & PROMES (Dinamis 4/5 Minggu per Bulan)
    // ---------------------------------------------------------------------
    else if (jenis === "PROTA_PROMES") {
      const daftarAtpText = (atpItems || [])
        .map(
          (x, i) =>
            `${i + 1}. [${x.kode_tp || "TP-" + (i + 1)}] (${x.semester}, ${x.alokasi_jp} JP) | Elemen: ${x.elemen} | Materi: ${x.topik_materi} | TP: ${x.tujuan_pembelajaran}`
        )
        .join("\n");

      const aturanMinggu = konfigMinggu
        ? Object.entries(konfigMinggu)
            .map(([bulan, jml]) => `- ${bulan}: ${jml} minggu (tampilkan kolom 1 s.d. ${jml})`)
            .join("\n")
        : "Gunakan 4 atau 5 minggu sesuai kalender bulan berjalan.";

      prompt = `Anda adalah asisten kurikulum guru profesional di Indonesia.
Buatkan dokumen resmi **PROGRAM TAHUNAN (PROTA) & PROGRAM SEMESTER (PROMES)** yang saling terhubung:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran: ${tahunAjaran || "2026/2027"}
- Alokasi Waktu: ${jpPerMinggu || 2} JP per minggu
- Fokus Semester Promes: ${semester || "Ganjil & Genap"}
- Jadwal Guru: ${jadwalTeks || "Sesuai jadwal reguler"}
- Referensi Kaldik / Pekan Tidak Efektif: ${kaldikTeks || "Tandai MPLS (Juli M1-M2), STS, SAS/SAT, dan Libur Semester"}
- Catatan Tambahan Guru: ${detail || "-"}

ATURAN KHUSUS JUMLAH MINGGU PER BULAN (WAJIB DIPATUHI PADA KOLOM TABEL PROMES):
${aturanMinggu}

DAFTAR ATP & TUJUAN PEMBELAJARAN (WAJIB DIGUNAKAN SEMUA):
${daftarAtpText || "Belum ada ATP, buat estimasi berdasarkan CP."}

SUSUNAN WAJIB DOKUMEN (HTML BERSIH):
1. Judul: <h3>PROGRAM TAHUNAN (PROTA)</h3> beserta identitas singkat mapel, kelas, fase, dan tahun ajaran.
2. Tabel Prota dengan kolom: No, Semester, Kode TP, Elemen, Tujuan Pembelajaran (TP), Materi Pokok, Alokasi Waktu (JP). Akhiri dengan baris **Total JP** per semester dan 1 tahun.
3. Judul: <h3>PROGRAM SEMESTER (PROMES) — ${semester || "GANJIL & GENAP"}</h3>
4. Buat tabel matriks horizontal Promes untuk masing-masing semester:
   - Header baris 1 menggunakan \`colspan\` sesuai **jumlah minggu aktual** setiap bulan di atas (contoh: \`<th colspan="4">Agustus</th>\` atau \`<th colspan="5">Juli</th>\`).
   - Header baris 2 menampilkan nomor minggu **persis** sesuai jumlah minggu bulan tersebut (misal hanya \`1, 2, 3, 4\` untuk bulan 4 minggu, atau \`1, 2, 3, 4, 5\` untuk bulan 5 minggu).
   - Isi sel minggu dengan angka JP saat TP diajarkan, atau blok warna CSS (\`style="background:#fee2e2;color:#991b1b;font-weight:bold;text-align:center;"\`) berisi label singkat seperti **MPLS**, **STS**, **SAS**, atau **LIB** untuk pekan tidak efektif.
5. Jangan gunakan markdown \`\`\`html dan jangan membuat kop surat di paling atas.`;
    }

    // ---------------------------------------------------------------------
    // [PROMPT 4] DOKUMEN UMUM LAINNYA (RPP, LKPD, Asesmen)
    // ---------------------------------------------------------------------
    else {
      prompt = `Anda adalah asisten administrasi guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam / 8 Dimensi Profil Lulusan).
Buatkan dokumen "${jenis}" untuk:
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas || ""} ${fase || ""}
- Topik / Materi: ${topik || "-"}
- Catatan Tambahan: ${detail || "-"}
${referensiCP ? `\nREFERENSI CP:\n"""\n${referensiCP.slice(0, 15000)}\n"""` : ""}
Tulis langsung dalam HTML bersih tanpa markdown \`\`\`html dan tanpa kop surat.`;
    }

    // Jalur Pemanggilan Gemini API (Primary: gemini-3.5-flash-lite, Fallback: gemini-3.5-flash)
    const callGemini = async (modelName) => {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: isJsonOutput
              ? { responseMimeType: "application/json", temperature: 0.4 }
              : { temperature: 0.5 },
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
