// =====================================================================
// FILE: functions/api/ai.js
// Kotak Digital Pak El — Backend AI Cloudflare Pages Function
// Mendukung: RPE, ATP (Taksonomi SOLO), PROTA_PROMES (+ sync JP JSON),
//            RPP (Pembelajaran Mendalam + 8 DPL + LK 2/3), LKPD,
//            ASESMEN (Multi-bentuk + KKTP + Kisi-kisi), ANALISIS_NILAI
// =====================================================================

export async function onRequestPost(context) {
  try {
    const apiKey = context.env.GEMINI_API_KEY;
    if (!apiKey) {
      return jsonResponse(
        { error: "GEMINI_API_KEY belum dipasang di Cloudflare Pages (Settings -> Variables and Secrets)." },
        500
      );
    }

    const body = await context.request.json();
    const {
      jenis,
      mapel,
      kelas,
      fase,
      sekolah,
      namaGuru,
      jpPerMinggu,
      jpPerPertemuan,
      frekuensiMinggu,
      menitPerJp,
      polaPertemuan,
      totalJpTp,
      jpAtpAsli,
      jumlahPertemuan,
      rincianPertemuanTeks,
      sumberJp,
      semester,
      tahunAjaran,
      jadwalTeks,
      kaldikTeks,
      rpeTeks,
      referensiCP,
      catatanKonteks,
      daftarTP,
      kodeTp,
      elemen,
      topik,
      tujuanPembelajaran,
      levelSolo,
      strategiModel,
      metodePembelajaran,
      rppKonteks,
      bentukAsesmen,
      pendekatanKktp,
      jumlahSoal,
      kktpNilai,
      ringkasanNilai,
      detail,
    } = body;

    // Urutan model cadangan otomatis jika salah satu sedang high demand
    const primaryModel = context.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const MODEL_CANDIDATES = [
      primaryModel,
      "gemini-3.5-flash",
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
    ].filter((m, idx, arr) => m && arr.indexOf(m) === idx);

    let prompt = "";
    let wantJson = false;

    // -----------------------------------------------------------------
    // 1. RPE (Rincian Pekan Efektif)
    // -----------------------------------------------------------------
    if (jenis === "RPE") {
      prompt = `Anda adalah asisten administrasi & kurikulum guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
Buatkan dokumen resmi RINCIAN PEKAN EFEKTIF (RPE) dengan data berikut:
- Sekolah: ${sekolah || "-"}
- Nama Guru: ${namaGuru || "-"}
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran / Semester: ${tahunAjaran || "2026/2027"} / Semester ${semester || "Ganjil"}
- JP per Minggu: ${jpPerMinggu || 2} JP
- JP tiap Pertemuan: ${jpPerPertemuan || 2} JP (${frekuensiMinggu || "sesuai jadwal"})
- Durasi 1 JP: ${menitPerJp || 45} menit
- Pola Pertemuan: ${polaPertemuan || "Merata " + (jpPerPertemuan || 2) + " JP/pertemuan"}
- Jadwal Mengajar Guru: ${jadwalTeks || "Sesuai jadwal reguler"}
- Referensi Kalender Pendidikan (Kaldik): ${kaldikTeks || "Gunakan kalender pendidikan standar Kemendikdasmen (Ganjil: Juli-Desember, Genap: Januari-Juni)"}
- Catatan Tambahan: ${detail || "-"}

SUSUNAN WAJIB (dalam tag HTML bersih, tanpa markdown):
1. Judul <h3>RINCIAN PEKAN EFEKTIF (RPE)</h3>
2. Tabel Identitas Mata Pelajaran (Sekolah, Guru, Mapel, Fase/Kelas, Semester, Tahun Ajaran, JP/Minggu, JP/Pertemuan, Durasi/JP).
3. Tabel I: Perhitungan Jumlah Pekan dalam Satu Semester (Kolom: No, Bulan, Jumlah Pekan, Pekan Tidak Efektif, Pekan Efektif, Keterangan). Pastikan penjumlahan tepat.
4. Tabel II: Rincian Pekan Tidak Efektif (Kolom: No, Bulan, Kegiatan / MPLS / STS / SAS / Libur / Agenda Sekolah, Jumlah Pekan).
5. Tabel III: Perhitungan Jam Pelajaran (JP) Efektif & Estimasi Pertemuan:
   - Jumlah Pekan Efektif = ... pekan
   - Total JP Efektif = Pekan Efektif x ${jpPerMinggu || 2} JP = ... JP
   - Estimasi Jumlah Pertemuan Efektif = Total JP Efektif / ${jpPerPertemuan || 2} JP = ... pertemuan
   - Cadangan / Remedial / Pengayaan / Asesmen = ... JP
   - JP Efektif untuk Materi Pokok (ATP/Prosem) = ... JP
6. Distribusi Alokasi Waktu Ringkas Berdasarkan CP berikut:
${referensiCP ? referensiCP.slice(0, 12000) : "Sesuaikan dengan lingkup materi umum."}`;
    }

    // -----------------------------------------------------------------
    // 2. ATP (Analisis CP -> JSON Array 7 Kolom berbasis Taksonomi SOLO)
    // -----------------------------------------------------------------
    else if (jenis === "ATP") {
      wantJson = true;
      prompt = `Anda adalah pakar kurikulum nasional Indonesia (Kepka BSKAP No. 046/H/KR/2025) dan Pembelajaran Mendalam berbasis Taksonomi SOLO.
Analisis teks Capaian Pembelajaran (CP) berikut lalu turunkan menjadi daftar Alur Tujuan Pembelajaran (ATP) yang berurutan secara logis untuk 1 tahun ajaran (Semester Ganjil dan Genap).

DATA INPUT:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- JP per Minggu: ${jpPerMinggu || 2} JP
- JP tiap Pertemuan: ${jpPerPertemuan || 2} JP (${frekuensiMinggu || "-"})
- Durasi per JP: ${menitPerJp || 45} menit
- Catatan Konteks / Tema Terapan Jurusan: ${catatanKonteks || detail || "-"}
- Referensi Pagu RPE: ${rpeTeks ? rpeTeks.slice(0, 3500) : "Gunakan estimasi realistis ~18 pekan efektif per semester (disesuaikan JP/minggu)."}

TEKS CP:
"""
${(referensiCP || "").slice(0, 18000)}
"""

ATURAN PENTING:
1. Total JP per semester harus realistis terhadap pagu JP efektif (sekitar ${Number(jpPerMinggu || 2) * 16} s.d. ${Number(jpPerMinggu || 2) * 18} JP per semester).
2. Alokasi JP tiap TP sebaiknya kelipatan dari JP tiap pertemuan (${jpPerPertemuan || 2} JP) bila memungkinkan agar rapi saat dijadwalkan.
3. Urutkan level Taksonomi SOLO secara bertahap: "Unistructural", "Multistructural", "Relational", "Extended Abstract".
4. Kembalikan HANYA JSON murni valid berbentuk:
{
  "items": [
    {
      "kode_tp": "TP-01",
      "semester": "Ganjil",
      "elemen": "Nama Elemen / Aspek IPAS",
      "capaian_pembelajaran": "Ringkasan kalimat CP elemen terkait",
      "level_solo": "Multistructural",
      "tujuan_pembelajaran": "Peserta didik mampu ...",
      "topik_materi": "Judul materi pokok / tema terapan",
      "strategi_model": "Project Based Learning (PjBL)",
      "metode_pembelajaran": "Diskusi, Observasi, Praktik",
      "alokasi_jp": 12
    }
  ]
}
Jangan sertakan teks di luar JSON.`;
    }

    // -----------------------------------------------------------------
    // 3. PROTA_PROMES (+ output JSON mapping JP Prosem per TP)
    // -----------------------------------------------------------------
    else if (jenis === "PROTA_PROMES") {
      wantJson = true;
      const listTpText = Array.isArray(daftarTP)
        ? daftarTP
            .map(
              (tp, i) =>
                `${i + 1}. [${tp.kode_tp || "TP-0" + (i + 1)}] (${tp.semester || "Ganjil"}) | Alokasi Terkondisi Prosem: ${tp.jp_prosem ?? tp.alokasi_jp} JP (ATP awal: ${tp.alokasi_jp} JP) | JP/pertemuan: ${jpPerPertemuan || 2} JP | Topik: ${tp.topik_materi} | TP: ${tp.tujuan_pembelajaran}`
            )
            .join("\n")
        : "-";

      prompt = `Anda adalah ahli penyusunan Program Tahunan (Prota) dan Program Semester (Promes) Kurikulum Nasional Indonesia.
Buatkan dokumen PROTA & PROMES yang lengkap, rapi, dan 100% konsisten jamnya untuk:
- Sekolah: ${sekolah || "-"}
- Guru: ${namaGuru || "-"}
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran: ${tahunAjaran || "2026/2027"}
- Cakupan Semester: ${semester || "Ganjil & Genap"}
- JP per Minggu: ${jpPerMinggu || 2} JP
- JP tiap Pertemuan: ${jpPerPertemuan || 2} JP (${frekuensiMinggu || "-"})
- Pola Pertemuan: ${polaPertemuan || "Merata " + (jpPerPertemuan || 2) + " JP/pertemuan"}
- Menit per JP: ${menitPerJp || 45} menit
- Jadwal Guru: ${jadwalTeks || "-"}
- Catatan Kaldik / Pekan Tidak Efektif: ${kaldikTeks || "Standar nasional (MPLS, STS, SAS/SAT, Libur Semester, Libur Hari Raya)"}
- Ringkasan RPE: ${rpeTeks ? rpeTeks.slice(0, 3000) : "-"}
- Instruksi Tambahan Guru: ${detail || "-"}

DAFTAR TP & ALOKASI JP (GUNAKAN ANGKA "Alokasi Terkondisi Prosem" SEBAGAI ACUAN UTAMA):
${listTpText}

ATURAN WAJIB:
1. Di dalam HTML ("html"):
   - Jangan buat Kop Surat di atas (dipasang otomatis oleh sistem).
   - Mulai dengan <h3>PROGRAM TAHUNAN (PROTA)</h3> berisi tabel: No, Semester, Elemen/Aspek, Kode TP, Tujuan Pembelajaran, Materi Pokok, Alokasi Waktu (JP), Estimasi Pertemuan (@ ${jpPerPertemuan || 2} JP). Sertakan baris TOTAL JP per semester dan total 1 tahun.
   - Dilanjutkan <h3>PROGRAM SEMESTER (PROMES)</h3> (buat tabel Ganjil Juli-Desember dan/atau Genap Januari-Juni sesuai cakupan). Setiap bulan WAJIB dipecah kolom Minggu ke-1 s.d. ke-5 (M1, M2, M3, M4, M5).
   - Di sel minggu aktif, tuliskan JP yang dijalankan minggu tersebut (contoh: "6" atau "3+3" untuk 2 pertemuan @ 3 JP) sehingga jumlah seluruh angka di baris TP TEPAT sama dengan Alokasi JP Terkondisi Prosem pada TP tersebut!
   - Tandai sel pekan tidak efektif (MPLS, STS, SAS, Libur) dengan style background-color:#fee2e2;text-align:center;color:#991b1b;font-size:10px;.
2. Kembalikan JSON valid dengan struktur:
{
  "html": "<h3>PROGRAM TAHUNAN (PROTA)</h3> ... seluruh tabel HTML tanpa backtick markdown ...",
  "prosemMap": [
    {
      "kode_tp": "TP-01",
      "semester": "Ganjil",
      "jp_prosem": 12,
      "jp_per_pertemuan": ${Number(jpPerPertemuan || 2)},
      "pertemuan_prosem": 4,
      "catatan": "Minggu 2-3 Juli (2x pertemuan/minggu @ 3 JP)"
    }
  ]
}
Pastikan setiap TP pada daftar input masuk ke "prosemMap" dengan angka "jp_prosem" yang 100% IDENTIK dengan angka di tabel HTML Prosem Anda, dan "pertemuan_prosem" = jumlah tatap muka riil sesuai ${jpPerPertemuan || 2} JP/pertemuan!`;
    }

    // -----------------------------------------------------------------
    // 4. RPP / MODUL AJAR PEMBELAJARAN MENDALAM (8 DPL + LK 2 & LK 3)
    // -----------------------------------------------------------------
    else if (jenis === "RPP") {
      const totalJpNum = Number(totalJpTp || 6);
      const jppNum = Number(jpPerPertemuan || 2);
      const jpmNum = Number(jpPerMinggu || jppNum);
      const mntNum = Number(menitPerJp || 45);
      const nPertemuan = Number(jumlahPertemuan || Math.ceil(totalJpNum / jppNum));
      const totalMenit = totalJpNum * mntNum;

      prompt = `Anda adalah pakar perancangan Modul Ajar / RPP Pembelajaran Mendalam (Deep Learning) Kemendikdasmen Indonesia.
Susunlah MODUL AJAR / RPP PEMBELAJARAN MENDALAM lengkap yang memenuhi 100% kriteria Instrumen Penilaian Modul Ajar SMA/SMK (Bagian A-D, 33 Aspek), 8 Dimensi Profil Lulusan (8 DPL), serta LK 2 & LK 3 OJT Pembelajaran Mendalam.

IDENTITAS & ALOKASI WAKTU WAJIB (DIKUNCI DARI PROSEM & PENGATURAN GURU — JANGAN DIUBAH!):
- Satuan Pendidikan: ${sekolah || "-"}
- Nama Guru: ${namaGuru || "-"}
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran / Semester: ${tahunAjaran || "2026/2027"} / Semester ${semester || "Ganjil"}
- Kode TP: ${kodeTp || "-"}
- Elemen / Aspek: ${elemen || "-"}
- Topik / Materi Pokok: ${topik || "-"}
- Tujuan Pembelajaran (TP): ${tujuanPembelajaran || "-"}
- Level Taksonomi SOLO: ${levelSolo || "-"}
- Model / Strategi Pembelajaran: ${strategiModel || "Discovery Learning"}
- Metode Pembelajaran: ${metodePembelajaran || "Diskusi kelompok, observasi, presentasi"}
- Sumber Angka JP: ${sumberJp || "Disinkronkan dari Prosem"} ${jpAtpAsli && Number(jpAtpAsli) !== totalJpNum ? `(ATP awal: ${jpAtpAsli} JP -> Dikondisikan Prosem menjadi ${totalJpNum} JP!)` : ""}
- JP per Minggu: ${jpmNum} JP/minggu (${frekuensiMinggu || "-"})
- JP tiap Pertemuan: ${jppNum} JP/pertemuan
- Pola Pertemuan: ${polaPertemuan || "Standar " + jppNum + " JP/pertemuan"}
- Total Alokasi JP TP: ${totalJpNum} JP
- Durasi 1 JP: ${mntNum} menit
- TOTAL WAKTU: ${totalJpNum} JP x ${mntNum} menit = ${totalMenit} menit
- JUMLAH PERTEMUAN / KEGIATAN PEMBELAJARAN (KP): ${nPertemuan} Pertemuan
- RINCIAN WAJIB TIAP PERTEMUAN:
${rincianPertemuanTeks || `${nPertemuan} pertemuan @ ${jppNum} JP (${jppNum * mntNum} menit/pertemuan)`}
- Catatan Tambahan Guru: ${detail || "-"}

REFERENSI CP:
${referensiCP ? referensiCP.slice(0, 8000) : "Sesuaikan dengan TP yang diberikan."}

ATURAN KETAT KONSISTENSI JP & KEGIATAN PEMBELAJARAN (KP):
1. DILARANG memakai angka JP ATP lama (${jpAtpAsli || totalJpNum} JP) jika berbeda dari Total Alokasi JP TP (${totalJpNum} JP). WAJIB gunakan ${totalJpNum} JP di seluruh bagian dokumen!
2. DILARANG menggabungkan seluruh JP menjadi 1 pertemuan raksasa (seperti 270 menit). Setiap pertemuan WAJIB sesuai rincian di atas (misalnya 3 JP = 135 menit untuk IPAS).
3. Jumlah Kegiatan Pembelajaran (KP) WAJIB TEPAT ${nPertemuan} Pertemuan (Pertemuan 1 sampai Pertemuan ${nPertemuan}). Total menit Awal + Inti + Penutup pada SETIAP pertemuan harus sama persis dengan durasi pertemuan tersebut!

STRUKTUR WAJIB DOKUMEN HTML:
<h3>MODUL AJAR / RPP PEMBELAJARAN MENDALAM</h3>
<h4>A. IDENTIFIKASI</h4>
- Tabel Identitas lengkap (Sekolah, Guru, Mapel, Fase/Kelas, Semester, Tahun Ajaran, Kode TP, Alokasi Waktu: "${totalJpNum} JP (${nPertemuan} Pertemuan; ${jpmNum} JP/minggu, ${jppNum} JP/pertemuan, ${mntNum} menit/JP = ${totalMenit} menit)").
- Kesiapan Peserta Didik (pengetahuan awal, keterampilan dasar, potensi kesulitan belajar).
- Karakteristik Materi Pelajaran (materi esensial, media & sumber belajar).
- 8 Dimensi Profil Lulusan (8 DPL): tandai & jelaskan dimensi yang dikuatkan dari: Keimanan & Ketakwaan terhadap Tuhan YME, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi.

<h4>B. DESAIN PEMBELAJARAN</h4>
- Capaian Pembelajaran (CP) & Elemen/Aspek
- Lintas Disiplin Ilmu
- Tujuan Pembelajaran (TP) terukur + indikator Taksonomi SOLO (${levelSolo || "-"})
- Topik Pembelajaran & Rekap Pemetaan Pertemuan (Tabel ringkas: Pertemuan ke-, Fokus Materi/KP, JP, Durasi Menit) — harus ${nPertemuan} baris!
- Praktik Pedagogis (Model: ${strategiModel || "-"}, Metode: ${metodePembelajaran || "-"})
- Kemitraan Pembelajaran (orang tua/komunitas/DUDI/guru lintas mapel)
- Lingkungan Pembelajaran (ruang fisik, ruang virtual, budaya belajar positif)
- Pemanfaatan Digital konkret

<h4>C. PENGALAMAN BELAJAR (KEGIATAN PEMBELAJARAN / KP — ${nPertemuan} PERTEMUAN)</h4>
Buat subbagian terstruktur untuk SETIAP pertemuan (Pertemuan 1 s.d. Pertemuan ${nPertemuan}) dengan pembagian waktu eksplisit dalam menit:
- Pendahuluan / Kegiatan Awal (orientasi, doa, apersepsi, motivasi, penyampaian TP & asesmen awal)
- Kegiatan Inti (runtut sesuai sintaks ${strategiModel || "model belajar"}, memuat pengalaman belajar Memahami, Mengaplikasi, Merefleksi, tandai eksplisit prinsip Berkesadaran (Mindful), Bermakna (Meaningful), Menggembirakan (Joyful), serta interaksi saling memuliakan Guru-Murid & Murid-Murid)
- Kegiatan Penutup (refleksi peserta didik & guru, kesimpulan, umpan balik, tindak lanjut)
Pastikan jumlah menit Awal + Inti + Penutup tiap pertemuan = durasi riil pertemuan itu!

<h4>D. ASESMEN PEMBELAJARAN & TINDAK LANJUT</h4>
- Asesmen Awal / Diagnostik (sebelum belajar) + instrumen singkat
- Asesmen Formatif (proses belajar + mekanisme umpan balik + Checklist Deskripsi Kriteria Tercapai/Belum Tercapai)
- Asesmen Sumatif (akhir TP + Rubrik / Interval Nilai 0-100 skala 1-4 selaras TP)
- Rencana Remedial & Pengayaan

<h4>E. LAMPIRAN RINGKAS: SAKU OBSERVASI & VERIFIKASI MANDIRI (LK 2 & LK 3)</h4>
- Tabel Checklist Verifikasi Mandiri (Identifikasi, Desain, Pengalaman Belajar Mindful-Meaningful-Joyful, Asesmen & Umpan Balik).
- Tips singkat keterlaksanaan observasi kelas (manajemen waktu ${jppNum} JP = ${jppNum * mntNum} menit per tatap muka).

ATURAN FORMAT OUTPUT:
Tulis langsung dalam HTML bersih (<h3>, <h4>, <p>, <ul>, <ol>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <strong>, <em>). Jangan pakai markdown backtick html atau ** atau #. Jangan buat Kop Surat.`;
    }

    // -----------------------------------------------------------------
    // 5. LKPD (Lembar Kerja Peserta Didik dari RPP)
    // -----------------------------------------------------------------
    else if (jenis === "LKPD") {
      prompt = `Anda adalah desainer media ajar & LKPD kreatif untuk Kurikulum Nasional (Pembelajaran Mendalam).
Buatkan LEMBAR KERJA PESERTA DIDIK (LKPD) siap cetak berdasarkan data berikut:
- Sekolah: ${sekolah || "-"}
- Guru: ${namaGuru || "-"}
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Topik / Judul: ${topik || "-"}
- Tujuan Pembelajaran: ${tujuanPembelajaran || "-"}
- Alokasi Waktu Pertemuan: ${jpPerPertemuan || 2} JP (${Number(jpPerPertemuan || 2) * Number(menitPerJp || 45)} menit)
- Referensi RPP / Materi:
${rppKonteks ? rppKonteks.slice(0, 10000) : "Sesuaikan dengan topik di atas."}
- Catatan Tambahan: ${detail || "-"}

SUSUNAN WAJIB HTML BERSIH:
1. <h3>LEMBAR KERJA PESERTA DIDIK (LKPD)</h3>
2. Kotak Identitas Kelompok / Nama Siswa / Kelas / Tanggal / Alokasi Waktu.
3. Tujuan Pembelajaran & Petunjuk Pengerjaan.
4. Pengantar / Stimulus Kontekstual (Mindful & Meaningful).
5. Aktivitas 1 (Memahami — eksplorasi konsep/observasi/tabel isian).
6. Aktivitas 2 (Mengaplikasi — diskusi kelompok/praktik/pemecahan masalah nyata).
7. Aktivitas 3 (Merefleksi — refleksi diri & kesimpulan kelompok, Joyful).
8. Tabel Rubrik Penilaian Singkat (Skala 1-4 / Tercapai-Belum Tercapai) & Ruang Umpan Balik Guru.

Jangan pakai backtick html atau markdown. Mulai langsung dari <h3>.`;
    }

    // -----------------------------------------------------------------
    // 6. ASESMEN (Multi-bentuk + Kisi-kisi + KKTP + Instrumen)
    // -----------------------------------------------------------------
    else if (jenis === "ASESMEN") {
      prompt = `Anda adalah ahli evaluasi & asesmen pembelajaran Kurikulum Nasional (Panduan Pembelajaran dan Asesmen Kemendikdasmen).
Buatkan paket PERANGKAT ASESMEN lengkap siap pakai:
- Sekolah: ${sekolah || "-"}
- Guru: ${namaGuru || "-"}
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Semester / Tahun Ajaran: ${semester || "Ganjil"} / ${tahunAjaran || "2026/2027"}
- Topik / TP yang Dinilai: ${topik || "-"} | ${tujuanPembelajaran || "-"}
- Bentuk Asesmen: ${bentukAsesmen || "Tes Tulis (Pilihan Ganda & Uraian)"}
- Pendekatan KKTP: ${pendekatanKktp || "Interval Nilai (0-100)"}
- Jumlah Soal / Butir Tugas: ${jumlahSoal || 10}
- Catatan Tambahan / Level Kognitif: ${detail || "Variasikan tingkat kesulitan C2-C5 / SOLO Multistructural hingga Extended Abstract."}

SUSUNAN WAJIB HTML BERSIH:
1. <h3>PERANGKAT ASESMEN PEMBELAJARAN</h3>
2. Identitas Asesmen (Mapel, Kelas/Fase, Topik/TP, Bentuk Tes, Pendekatan KKTP).
3. Tabel Kisi-Kisi Asesmen (No, Tujuan Pembelajaran, Indikator Soal/Tugas, Level Kognitif/SOLO, Bentuk Asesmen, Nomor Soal/Bobot).
4. Naskah Soal / Lembar Tugas / Skenario Projek atau Lisan (lengkap & jelas sesuai bentuk "${bentukAsesmen || "Tes Tulis"}").
5. Kunci Jawaban / Panduan Jawaban / Contoh Produk Ideal.
6. Instrumen Penilaian & Kriteria KKTP (${pendekatanKktp || "Interval Nilai 0-100"}) beserta tabel konversi nilai & rencana tindak lanjut (Remedial & Pengayaan).

Jangan pakai backtick html atau markdown. Mulai langsung dari <h3>.`;
    }

    // -----------------------------------------------------------------
    // 7. ANALISIS_NILAI (Kekuatan, Kelemahan & Tindak Lanjut Pedagogis)
    // -----------------------------------------------------------------
    else if (jenis === "ANALISIS_NILAI") {
      prompt = `Anda adalah konsultan pedagogis & evaluator hasil belajar siswa di Indonesia.
Analisis rekap data penilaian berikut untuk guru:
- Sekolah: ${sekolah || "-"}
- Mata Pelajaran: ${mapel}
- Kelas: ${kelas || "Semua Kelas"}
- Batas KKTP: ${kktpNilai || 75}
- Rekap Data Nilai:
${ringkasanNilai || "-"}
- Catatan Tambahan Guru / Refleksi Jurnal: ${detail || "-"}

Buatkan laporan HTML bersih berisi:
1. <h3>LAPORAN ANALISIS HASIL BELAJAR & TINDAK LANJUT</h3>
2. Ringkasan Statistik Kelas (rata-rata, tertinggi, terendah, persentase ketuntasan).
3. Kekuatan Peserta Didik (aspek/komponen nilai mana yang paling menonjol).
4. Kelemahan / Area yang Perlu Dikuatkan (siswa & komponen nilai di bawah KKTP).
5. Rencana Program Remedial Spesifik (untuk siswa belum tuntas) dan Program Pengayaan (untuk siswa di atas KKTP).
6. Rekomendasi Strategi Pembelajaran Berikutnya (berbasis Pembelajaran Mendalam).
7. Draf Kalimat Deskripsi Capaian Rapor (contoh capaian tertinggi & yang perlu bimbingan).

Jangan pakai backtick html atau markdown.`;
    }

    // -----------------------------------------------------------------
    // FALLBACK UMUM
    // -----------------------------------------------------------------
    else {
      prompt = `Anda adalah asisten administrasi guru profesional di Indonesia.
Buatkan dokumen "${jenis}" dalam format HTML bersih (tanpa markdown) untuk:
- Mapel: ${mapel}
- Kelas/Fase: ${kelas || "-"} / ${fase || "-"}
- Topik: ${topik || "-"}
- Detail: ${detail || "-"}`;
    }

    // Panggil Gemini API dengan fallback otomatis antar model
    let lastError = null;
    for (const modelName of MODEL_CANDIDATES) {
      try {
        const genConfig = {
          temperature: wantJson ? 0.35 : 0.65,
          maxOutputTokens: 16384,
        };
        if (wantJson) {
          genConfig.responseMimeType = "application/json";
        }

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: genConfig,
            }),
          }
        );

        const data = await res.json();
        if (!res.ok) {
          lastError = `[${modelName}] ${data?.error?.message || "HTTP " + res.status}`;
          continue;
        }

        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (!rawText) {
          lastError = `[${modelName}] Respons kosong dari AI.`;
          continue;
        }

        if (jenis === "ATP") {
          const parsed = safeParseJson(rawText);
          let items = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed?.items)
            ? parsed.items
            : Array.isArray(parsed?.atp)
            ? parsed.atp
            : Array.isArray(parsed?.data)
            ? parsed.data
            : [];
          if (!items.length) {
            lastError = `[${modelName}] AI tidak mengembalikan array TP.`;
            continue;
          }
          return jsonResponse({ items, modelUsed: modelName });
        }

        if (jenis === "PROTA_PROMES") {
          const parsed = safeParseJson(rawText);
          if (parsed && parsed.html) {
            return jsonResponse({
              result: stripCodeFences(parsed.html),
              prosemMap: Array.isArray(parsed.prosemMap) ? parsed.prosemMap : [],
              modelUsed: modelName,
            });
          }
          return jsonResponse({
            result: stripCodeFences(rawText),
            prosemMap: [],
            modelUsed: modelName,
          });
        }

        return jsonResponse({
          result: stripCodeFences(rawText),
          modelUsed: modelName,
        });
      } catch (err) {
        lastError = `[${modelName}] ${err.message}`;
      }
    }

    throw new Error(lastError || "Semua model Gemini AI sedang sibuk. Coba lagi sebentar lagi.");
  } catch (err) {
    return jsonResponse({ error: err.message }, 500);
  }
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stripCodeFences(text) {
  return String(text || "")
    .replace(/^```(?:html|json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function safeParseJson(text) {
  const cleaned = stripCodeFences(text);
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const objStart = cleaned.indexOf("{");
    const objEnd = cleaned.lastIndexOf("}");
    if (objStart !== -1 && objEnd > objStart) {
      try {
        return JSON.parse(cleaned.slice(objStart, objEnd + 1));
      } catch (__) {}
    }
    const arrStart = cleaned.indexOf("[");
    const arrEnd = cleaned.lastIndexOf("]");
    if (arrStart !== -1 && arrEnd > arrStart) {
      try {
        return JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
      } catch (___) {}
    }
    return null;
  }
}
