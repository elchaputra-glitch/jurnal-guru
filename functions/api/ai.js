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

  throw new Error(
    "Server Gemini AI sedang sangat padat (high demand). Silakan tunggu 1-2 menit lalu klik proses ulang."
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
      menitPerJP,
      alokasiJPTP,
      jumlahPertemuan,
      semester,
      tahunAjaran,
      namaSekolah,
      namaGuru,
      nipGuru,
      jadwalTeks,
      kaldikTeks,
      referensiCP,
      referensiRPE,
      daftarATP,
      kodeTP,
      elemen,
      cpElemen,
      tujuanPembelajaran,
      strategiModel,
      metodePembelajaran,
      dimensiDPL,
      topik,
      jumlahTP,
      detail,
    } = body;

    const jpInput = Number(jpPerMinggu) || 0;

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
      if (jpInput <= 0) {
        return new Response(
          JSON.stringify({ error: "Jumlah JP per minggu wajib diisi terlebih dahulu pada data Mata Pelajaran." }),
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
- Alokasi Waktu (input pengajar): ${jpInput} JP per minggu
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
5. Isi properti dengan ringkas dan padat:
   - "elemen": Nama Elemen / Aspek CP.
   - "capaian_pembelajaran": Kutipan inti CP pada elemen tersebut (maksimal 2 kalimat ringkas).
   - "tujuan_pembelajaran": Rumusan lengkap TP.
   - "topik_materi": Materi pokok & tema terapan kontekstualnya.
   - "strategi_model": Model pembelajaran (misal: Project Based Learning, Problem Based Learning, Discovery Learning, Inquiry Learning).
   - "metode_pembelajaran": Metode pembelajaran konkret (misal: Observasi, Eksperimen, Diskusi, Studi Kasus, Presentasi).
   - "alokasi_jp": Angka kelipatan ${jpInput}.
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
      if (Array.isArray(parsed)) items = parsed;
      else if (parsed && typeof parsed === "object") {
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
    // MODE 2: MODUL AJAR / RPP PEMBELAJARAN MENDALAM (SIAP VERIFIKASI LK 2 & LK 3)
    // =========================================================================
    if (jenis === "MODUL_AJAR" || jenis === "RPP") {
      const jpTotalTP = Number(alokasiJPTP) || jpInput;
      if (jpTotalTP <= 0) {
        return new Response(
          JSON.stringify({ error: "Alokasi JP TP atau JP per minggu belum diisi. Lengkapi input JP terlebih dahulu." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }

      const durasiPerJP = Number(menitPerJP) > 0 ? Number(menitPerJP) : 45;
      const jmlPertemuan = Number(jumlahPertemuan) > 0
        ? Number(jumlahPertemuan)
        : (jpInput > 0 ? Math.max(1, Math.ceil(jpTotalTP / jpInput)) : 1);
      const totalMenit = jpTotalTP * durasiPerJP;
      const menitPerPertemuan = Math.round(totalMenit / jmlPertemuan);
      const sekolahFinal = namaSekolah || "[Nama Satuan Pendidikan dari Profil]";
      const penyusunFinal = namaGuru || "[Nama Guru dari Profil]";
      const daftarDPL = Array.isArray(dimensiDPL) && dimensiDPL.length
        ? dimensiDPL.join(", ")
        : "Pilih dimensi yang paling relevan dari 8 DPL (Keimanan & Ketakwaan terhadap Tuhan YME, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi)";

      const promptModul = `Anda adalah ahli kurikulum nasional Indonesia dan pendamping supervisi Pembelajaran Mendalam (Deep Learning).
Susun **MODUL AJAR / RPP PEMBELAJARAN MENDALAM** yang operasional, mendalam, dan **SIAP DIVERIFIKASI** sesuai instrumen **LK 2 (Umpan Balik OJT Pembelajaran Mendalam)** dan **LK 3 (Observasi Implementasi & Refleksi Perencanaan Pembelajaran)** — **TANPA poin/skor/bobot angka penilaian** pada instrumen verifikasi.

DATA UTAMA (WAJIB DIGUNAKAN PERSIS, JANGAN MENGGANTI NAMA SEKOLAH):
- Satuan Pendidikan: ${sekolahFinal}
- Nama Penyusun: ${penyusunFinal} ${nipGuru ? `(NIP. ${nipGuru})` : ""}
- Tahun Ajaran / Semester: ${tahunAjaran || "2026/2027"} / Semester ${semester || "Ganjil"}
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Kode TP: ${kodeTP || "-"}
- Elemen / Aspek: ${elemen || "-"}
- Capaian Pembelajaran (CP — acuan Kepka BSKAP No. 046/H/KR/2025): ${cpElemen || (referensiCP ? referensiCP.slice(0, 3000) : "-")}
- Tujuan Pembelajaran (TP): ${tujuanPembelajaran || topik || "-"}
- Topik / Tema Terapan Kontekstual: ${topik || "-"}
- Model / Strategi Pembelajaran: ${strategiModel || "Sesuaikan karakteristik TP & materi"}
- Metode Pembelajaran: ${metodePembelajaran || "Diskusi, Observasi, Praktik/Eksperimen, Presentasi"}
- Dimensi Profil Lulusan (8 DPL — Permendikdasmen No. 10/2025): ${daftarDPL}
- Alokasi Waktu (berdasarkan input pengajar): **${jpTotalTP} JP** (${jmlPertemuan} pertemuan × ±${menitPerPertemuan} menit, @ ${durasiPerJP} menit/JP, total **${totalMenit} menit**)
- Catatan Tambahan / Konteks Jurusan / Kebutuhan Kelas: ${detail || "-"}

ATURAN MUTLAK:
1. DILARANG mencantumkan "SMAN 1 Lawang" atau nama sekolah lain selain "${sekolahFinal}".
2. DILARANG mencantumkan angka skor/poin (misal 32/32, 1–4, persentase skor) pada daftar verifikasi LK 2, LK 3, maupun panduan observasi.
3. Pembagian menit di Kegiatan Awal + Inti + Penutup pada setiap pertemuan WAJIB tepat berjumlah ${menitPerPertemuan} menit (total seluruh pertemuan = ${totalMenit} menit).
4. Semua aktivitas harus nyata, operasional, kontekstual, dan tidak normatif/klise.

STRUKTUR WAJIB DOKUMEN (FORMAT HTML BERSIH):
<h3>MODUL AJAR / RPP PEMBELAJARAN MENDALAM</h3>

<h4>A. IDENTIFIKASI</h4>
<p>Sajikan dalam tabel 2 kolom berisi:</p>
<ul>
  <li><strong>Identitas Umum:</strong> Satuan Pendidikan (${sekolahFinal}), Penyusun, Tahun Ajaran/Semester, Mata Pelajaran, Fase/Kelas, Kode TP, Alokasi Waktu (${jpTotalTP} JP / ${jmlPertemuan} pertemuan @ ${durasiPerJP} menit/JP = ${totalMenit} menit).</li>
  <li><strong>8 Dimensi Profil Lulusan (DPL) yang Dikuatkan:</strong> Cantumkan dimensi yang relevan disertai penjelasan konkret bagaimana dimensi tersebut dikuatkan dalam aktivitas belajar.</li>
  <li><strong>Analisis Peserta Didik:</strong> (1) Pengetahuan awal, (2) Keterampilan dasar, (3) Potensi kesulitan belajar dan strategi antisipasinya.</li>
  <li><strong>Materi Esensial, Media, & Sumber Belajar:</strong> Spesifik dan relevan dengan topik/tema terapan.</li>
</ul>

<h4>B. DESAIN PEMBELAJARAN</h4>
<p>Sajikan dalam tabel 2 kolom berisi:</p>
<ul>
  <li><strong>Elemen & Capaian Pembelajaran (CP):</strong> Kutipan CP terkait.</li>
  <li><strong>Tujuan Pembelajaran (TP):</strong> Rumusan utuh yang memuat Kompetensi + Lingkup Materi.</li>
  <li><strong>Topik Pembelajaran & Lintas Disiplin Ilmu:</strong> Keterkaitan konkret dengan mata pelajaran/konsentrasi keahlian lain.</li>
  <li><strong>Praktik Pedagogis:</strong> Model pembelajaran dan metode yang selaras dengan TP dan karakteristik materi.</li>
  <li><strong>Kemitraan Pembelajaran:</strong> Kolaborasi nyata (orang tua, komunitas, praktisi/DU-DI, atau guru lintas mapel) dalam kegiatan/asesmen.</li>
  <li><strong>Lingkungan Pembelajaran:</strong> Rinci (1) Ruang fisik, (2) Ruang virtual (bila dipakai), dan (3) Budaya belajar yang dibangun.</li>
  <li><strong>Pemanfaatan Digital:</strong> Perangkat/aplikasi spesifik dalam langkah belajar maupun asesmen.</li>
</ul>

<h4>C. PENGALAMAN BELAJAR (LANGKAH PEMBELAJARAN)</h4>
<p>Rinci per pertemuan (Pertemuan 1 s.d. ${jmlPertemuan}, masing-masing tepat ${menitPerPertemuan} menit) dalam tabel berkolom: <strong>Tahap & Alokasi Waktu (menit)</strong>, <strong>Deskripsi Aktivitas Guru & Murid</strong>, dan <strong>Penanda PM & Prinsip</strong>. Setiap pertemuan wajib memuat:</p>
<ol>
  <li><strong>Kegiatan Awal (±10–15% waktu):</strong> Orientasi hangat, apersepsi kontekstual, motivasi, asesmen awal singkat, dan penyampaian TP serta manfaatnya.</li>
  <li><strong>Kegiatan Inti (±70–75% waktu):</strong> Mengikuti sintaks model pembelajaran terpilih dan secara eksplisit menandai tiga pengalaman belajar:
    <ul>
      <li><strong>[MEMAHAMI]</strong> — mengonstruksi pengetahuan dari sumber/fenomena nyata.</li>
      <li><strong>[MENGAPLIKASI]</strong> — menerapkan konsep untuk memecahkan persoalan kontekstual.</li>
      <li><strong>[MEREFLEKSI]</strong> — mengevaluasi dan memaknai proses serta hasil belajar.</li>
    </ul>
    Serta wajib memberi penanda eksplisit penerapan prinsip <strong>[Berkesadaran / Mindful]</strong>, <strong>[Bermakna / Meaningful]</strong>, dan <strong>[Menggembirakan / Joyful]</strong>, juga mencontohkan interaksi <strong>saling memuliakan</strong> (Guru–Murid, Murid–Guru, Murid–Murid dalam bahasa verbal maupun nonverbal yang menghargai martabat & pendapat).
  </li>
  <li><strong>Kegiatan Penutup (±10–15% waktu):</strong> Refleksi bersama murid & guru, simpulan materi esensial, umpan balik penguatan, dan tindak lanjut.</li>
</ol>

<h4>D. ASESMEN PEMBELAJARAN & KKTP</h4>
<ol>
  <li><strong>Asesmen Diagnostik (Awal):</strong> Bentuk instrumen dan contoh pertanyaan pemetaan kesiapan awal.</li>
  <li><strong>Asesmen Formatif (Proses — KKTP Deskripsi Kriteria):</strong> Aktivitas pengamatan/umpan balik selama belajar beserta tabel <strong>Checklist Deskripsi Kriteria</strong> (kolom: Kriteria Bukti Ketercapaian, Tercapai, Belum Tercapai, Umpan Balik / Tindak Lanjut).</li>
  <li><strong>Asesmen Sumatif (Akhir — KKTP Interval Nilai 0–100):</strong> Bentuk tes/produk/unjuk kerja beserta tabel <strong>Interval Nilai</strong> (0–40: Belum mencapai / remedial seluruh bagian; 41–60: Hampir mencapai / remedial bagian diperlukan; 61–80: Sudah mencapai TP; 81–100: Sudah mencapai TP / pengayaan). Jika tugas berupa projek/unjuk kerja, tambahkan panduan kriteria singkat (Baru Berkembang, Layak, Cakap, Mahir).</li>
</ol>

<h4>E. LAMPIRAN VERIFIKASI KESIAPAN MENGAJAR (TANPA POIN / SKOR)</h4>
<p><strong>1. Checklist Kesiapan Umpan Balik (Acuan LK 2 — Siap Diverifikasi):</strong> Buat tabel berkolom <em>No, Aspek / Indikator Pengamatan (Desain Pembelajaran, Kerangka Pembelajaran, Langkah Memahami–Mengaplikasi–Merefleksi, Prinsip Berkesadaran–Bermakna–Menggembirakan, Interaksi Saling Memuliakan Verbal & Nonverbal, dan Asesmen), Status Kesiapan (Siap), Bukti / Lokasi di RPP</em>.</p>
<p><strong>2. Lembar Observasi Implementasi & Refleksi (Acuan LK 3 — Siap Pakai Observer):</strong> Buat tabel kosong berkolom <em>Aspek Pengamatan (Keselarasan, Kerangka Pembelajaran, Langkah & Prinsip PM, Asesmen), Bukti Pembelajaran (Diisi Observer), Catatan / Umpan Balik</em> diikuti tabel refleksi guru (<em>Pelajaran & Faktor Pendukung, Hal Belum Memuaskan & Penghambat, Rencana Tindak Lanjut</em>).</p>
<p><strong>3. Pengingat Saku Saat Mengajar di Kelas:</strong> 6–8 poin praktis tindakan guru agar pelaksanaan kelas selaras dengan modul ajar ini.</p>

ATURAN OUTPUT:
Langsung tulis tag HTML bersih (<h3>, <h4>, <p>, <ul>, <ol>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <strong>, <em>) tanpa pembungkus markdown dan tanpa Kop Surat.`;

      const data = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptModul }] }],
        generationConfig: {
          temperature: 0.45,
          maxOutputTokens: 8192,
        },
      });

      let htmlResult = data.candidates?.[0]?.content?.parts?.[0]?.text || "<p>Tidak ada hasil.</p>";
      htmlResult = htmlResult.replace(/```html|```/gi, "").trim();

      return new Response(JSON.stringify({ result: htmlResult }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // =========================================================================
    // MODE 3: GENERATOR DOKUMEN HTML (RPE, PROTA/PROMES, LKPD, ASESMEN)
    // =========================================================================
    let instruksiKhusus = "";

    if (jenis === "RPE") {
      const jpTeks = jpInput > 0 ? `${jpInput} JP per minggu` : "Sesuai input jadwal pengajar";
      instruksiKhusus = `
Buatkan dokumen resmi **RINCIAN PEKAN EFEKTIF (RPE)** dengan spesifikasi:
- Satuan Pendidikan: ${namaSekolah || "-"}
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran / Semester: ${tahunAjaran || "2026/2027"} / Semester ${semester || "Ganjil"}
- Alokasi Waktu (input pengajar): ${jpTeks}
- Jadwal Mengajar Guru: ${jadwalTeks || "Sesuai jadwal reguler"}
- Referensi Kalender Pendidikan (Kaldik): ${kaldikTeks || "Gunakan kalender pendidikan standar Kemendikdasmen semester berjalan"}
- Catatan Tambahan Guru: ${detail || "-"}

SUSUNAN WAJIB DOKUMEN RPE (DALAM TABEL HTML RAPI):
1. **Identitas Mata Pelajaran** (Mapel, Fase/Kelas, Semester, Tahun Ajaran, Jumlah JP/Minggu).
2. **Tabel I: Perhitungan Jumlah Pekan dalam Satu Semester** (Kolom: No, Nama Bulan, Jumlah Pekan, Pekan Tidak Efektif, Pekan Efektif, Keterangan).
3. **Tabel II: Rincian Pekan Tidak Efektif** (Kolom: No, Bulan, Kegiatan / Libur / Ujian / MPLS / Asesmen, Jumlah Pekan).
4. **Tabel III: Perhitungan Jam Pelajaran (JP) Efektif** menggunakan tepat ${jpInput > 0 ? jpInput : "[JP input guru]"} JP per minggu.
5. **Distribusi Alokasi Waktu Materi Berdasarkan CP**:
${referensiCP ? referensiCP.slice(0, 10000) : "Sesuaikan dengan ruang lingkup materi umum."}`;
    } else if (
      jenis === "PROTA_PROMES" ||
      jenis === "PROTA" ||
      jenis === "PROMES_GANJIL" ||
      jenis === "PROMES_GENAP"
    ) {
      if (jpInput <= 0) {
        return new Response(
          JSON.stringify({ error: "Jumlah JP per minggu belum diisi. Lengkapi dulu di Submenu 1 (Mapel) atau Submenu 2b (Jadwal Guru)." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }

      const daftarTPText = Array.isArray(daftarATP) && daftarATP.length
        ? daftarATP
            .map(
              (tp, i) =>
                `${i + 1}. [${tp.kode_tp || `TP-${i + 1}`}] (Semester ${tp.semester}, ${tp.alokasi_jp} JP) | Elemen: ${tp.elemen} | Materi: ${tp.topik_materi} | TP: ${tp.tujuan_pembelajaran}`
            )
            .join("\n")
        : "Belum ada data ATP tersimpan, turunkan sementara dari CP.";

      const bagianDiminta =
        jenis === "PROTA"
          ? "Susun **PROGRAM TAHUNAN (PROTA)** saja secara lengkap."
          : jenis === "PROMES_GANJIL"
          ? "Susun **PROGRAM SEMESTER (PROMES) SEMESTER GANJIL (Juli – Desember)** saja secara lengkap."
          : jenis === "PROMES_GENAP"
          ? "Susun **PROGRAM SEMESTER (PROMES) SEMESTER GENAP (Januari – Juni)** saja secara lengkap."
          : "Susun dokumen lengkap berisi **BAGIAN I: PROGRAM TAHUNAN (PROTA)** diikuti **BAGIAN II: PROGRAM SEMESTER (PROMES) GANJIL (Juli – Desember)** dan **BAGIAN III: PROGRAM SEMESTER (PROMES) GENAP (Januari – Juni)**.";

      instruksiKhusus = `
${bagianDiminta}

IDENTITAS MATA PELAJARAN:
- Satuan Pendidikan: ${namaSekolah || "-"}
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran: ${tahunAjaran || "2026/2027"}
- Alokasi Waktu per Minggu (input pengajar): ${jpInput} JP
- Jadwal Mengajar Guru: ${jadwalTeks || "Sesuai jadwal reguler"}
- Referensi Kaldik & Pekan Tidak Efektif: ${kaldikTeks || "Gunakan kalender pendidikan nasional (MPLS Juli, STS Okt/Mar, SAS Des, SAT Jun, Libur Semester)"}
- Catatan Tambahan Guru: ${detail || "-"}

DATA ALUR TUJUAN PEMBELAJARAN (ATP) YANG WAJIB DIJADIKAN DASAR UTAMA:
${daftarTPText}

${referensiRPE ? `RINGKASAN RPE TERSIMPAN SEBAGAI ACUAN PAGU JP:\n${referensiRPE.slice(0, 4000)}\n` : ""}

ATURAN WAJIB KESEIMBANGAN JP & FORMAT TABEL:
1. Gunakan tepat **${jpInput} JP** per minggu efektif (jangan mengasumsikan angka lain).
2. **PASKAN TOTAL JP:** Total alokasi JP seluruh TP dalam 1 semester WAJIB sama dengan kapasitas KBM (Pekan Efektif × ${jpInput} JP). Tidak boleh ada satu pun pekan efektif yang kosong/bernilai 0. Jika kelebihan JP, tambahkan ke JP tiap TP secara merata; jika kekurangan JP, pangkas JP dari TP terbesar atau kurangi TP terakhir dan beri catatan singkat.
3. **Untuk Tabel Prota:** Kolom No, Semester, Kode & Tujuan Pembelajaran (TP), Materi Pokok, Alokasi Waktu (JP), Jumlah Pertemuan (Alokasi JP ÷ ${jpInput} JP), serta baris jumlah total.
4. **Untuk Tabel Matriks Promes:** Kolom No, Kode & TP / Materi, Alokasi JP, Jml Pertemuan, dan 6 bulan (masing-masing colspan="5" untuk minggu 1–5). Isi sel minggu efektif dengan ${jpInput} (kecuali penyesuaian sisa akhir), beri latar #fee2e2 untuk pekan tidak efektif (MPLS, STS, SAS, LHB, LIB) beserta legenda.`;
    } else {
      instruksiKhusus = `
Buatkan dokumen "${jenis}" dengan rincian:
- Satuan Pendidikan: ${namaSekolah || "-"}
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas || ""} ${fase || ""}
- Alokasi Waktu: ${jpInput > 0 ? `${jpInput} JP/minggu` : "-"}
- Topik / Materi Pokok: ${topik || "-"}
- Catatan Tambahan: ${detail || "Sesuaikan dengan standar kurikulum terbaru"}
${referensiCP ? `\nWAJIB MENGACU PADA CP BERIKUT:\n"""\n${referensiCP.slice(0, 15000)}\n"""` : ""}`;
    }

    const prompt = `Anda adalah asisten administrasi dan kurikulum guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
${instruksiKhusus}

ATURAN FORMAT OUTPUT (SANGAT PENTING):
1. Tulis langsung isi dokumen dalam format HTML bersih menggunakan tag <h3>, <h4>, <p>, <ul>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>.
2. JANGAN gunakan tanda markdown seperti \`\`\`html atau ** atau #.
3. Jangan membuat Kop Surat di bagian paling atas karena Kop Surat Gambar akan dipasang otomatis saat dicetak/diunduh ke Word. Mulai langsung dari judul dokumen.`;

    const data = await callGeminiWithFallback(apiKey, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 8192,
      },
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
