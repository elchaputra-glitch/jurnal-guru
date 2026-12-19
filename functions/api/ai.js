// =========================================================================
// [API HANDLER] SUBMENU 5: PROTA & PROMES (MINGGU DINAMIS 4/5 PEKAN)
// =========================================================================
if (jenis === "PROTA_PROMES") {
  const {
    mapel,
    kelas,
    fase,
    tahunAjaran,
    semester,
    jpPerMinggu,
    daftarTP,
    strukturBulanMinggu, // Array dinamis: [{ bulan: "Juli", jumlahMinggu: 4 }, ...]
    catatanKaldik
  } = body;

  const infoMinggu = (strukturBulanMinggu || [])
    .map((b) => `- ${b.bulan}: ${b.jumlahMinggu} minggu`)
    .join("\n");

  const prompt = `
Anda adalah ahli kurikulum SMK/SMA/SMP Indonesia.
Buatkan dokumen **Program Tahunan (Prota)** dan **Program Semester (Promes)** dalam format HTML bersih (tanpa tag <html>/<body>/<head>, langsung isi <h3> dan <table>).

Data Input:
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas} / ${fase}
- Tahun Ajaran: ${tahunAjaran}
- Semester Fokus Promes: ${semester}
- Alokasi JP per Minggu: ${jpPerMinggu} JP
- Daftar Tujuan Pembelajaran (TP) dari ATP:
${daftarTP}

- Catatan Kaldik / Pekan Tidak Efektif:
${catatanKaldik || "Sesuaikan dengan agenda umum sekolah (MPLS, STS, SAS/SAT, Libur Semester)."}

ATURAN WAJIB STRUKTUR MINGGU PROMES (DINAMIS):
Gunakan jumlah kolom minggu PERSIS seperti rincian kalender berikut (JANGAN memaksa 5 minggu jika tertulis 4 minggu):
${infoMinggu}

Format Output HTML yang wajib dibuat:
1. <h3>PROGRAM TAHUNAN (PROTA)</h3>
   Tabel dengan kolom: No | Semester | Elemen / Topik | Tujuan Pembelajaran (TP) | Alokasi Waktu (JP).
   Sertakan baris TOTAL JP di paling bawah.
2. <h3>PROGRAM SEMESTER (PROMES) - SEMESTER ${semester.toUpperCase()}</h3>
   Tabel matriks horizontal dengan:
   - Baris header 1: No | Kode & Tujuan Pembelajaran | Alokasi JP | (Nama-nama bulan dengan colspan sesuai jumlahMinggu masing-masing bulan) | Keterangan
   - Baris header 2: sub-kolom angka minggu (1 s.d. jumlahMinggu per bulan).
   - Isi sel minggu dengan angka JP per pertemuan atau tanda blok warna abu-abu/merah untuk pekan tidak efektif (MPLS, STS, SAS, Libur).
   - Gunakan atribut inline style pada <table>, <th>, <td> (border: 1px solid #94a3b8; padding: 6px; border-collapse: collapse; font-size: 12px;) agar rapi saat diunduh ke Word (.doc).
`;

  // Panggil API Gemini seperti alur yang sudah berjalan (gemini-3.5-flash-lite -> fallback gemini-3.5-flash)
  return await panggilGeminiHTML(env, prompt);
}
