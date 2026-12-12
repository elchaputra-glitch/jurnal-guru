export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env.GEMINI_API_KEY) {
    return new Response(
      JSON.stringify({ error: "GEMINI_API_KEY belum dikonfigurasi di server Cloudflare." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const body = await request.json();
    const { jenis, mapel, kelas, topik, detail } = body;

    if (!jenis || !mapel || !topik) {
      return new Response(
        JSON.stringify({ error: "Jenis dokumen, mata pelajaran, dan topik wajib diisi." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    let instruksiKhusus = "";
    switch (jenis) {
      case "Prota & Promes":
        instruksiKhusus = `Buatkan Program Tahunan (Prota) dan Program Semester (Promes) Kurikulum Merdeka dalam bentuk tabel HTML rapi (kolom: No, Tujuan Pembelajaran/Materi Pokok, Alokasi Waktu JP, dan Sebaran Bulan/Minggu Efektif).`;
        break;
      case "Modul Ajar":
        instruksiKhusus = `Buatkan Modul Ajar Kurikulum Merdeka lengkap: Informasi Umum, Tujuan Pembelajaran, Pemahaman Bermakna, Pertanyaan Pemantik, Langkah Kegiatan Pembelajaran (Pendahuluan, Inti, Penutup), serta Asesmen & Refleksi.`;
        break;
      case "LKPD":
        instruksiKhusus = `Buatkan Lembar Kerja Peserta Didik (LKPD) siap cetak berisi: Identitas Siswa, Tujuan Pembelajaran, Petunjuk Belajar, Ringkasan Materi Singkat, Langkah Kerja/Aktivitas Kelompok, serta Pertanyaan Analisis.`;
        break;
      case "Soal Pilihan Ganda":
        instruksiKhusus = `Buatkan soal pilihan ganda (opsi A, B, C, D/E) berbasis HOTS lengkap dengan Kunci Jawaban dan Pembahasan singkat di bagian bawah.`;
        break;
      case "Kisi-kisi":
        instruksiKhusus = `Buatkan Kisi-Kisi Penulisan Soal dalam format tabel HTML rapi (kolom: No, Tujuan Pembelajaran/CP, Materi, Indikator Soal, Level Kognitif, Bentuk Soal, Nomor Soal).`;
        break;
      case "Rubrik Penilaian":
        instruksiKhusus = `Buatkan Rubrik Penilaian kinerja/produk/sikap dalam format tabel HTML dengan kriteria jelas dan skala skor 1-4 (Perlu Bimbingan, Cukup, Baik, Sangat Baik).`;
        break;
      case "Catatan Wali Kelas":
        instruksiKhusus = `Buatkan variasi kalimat Catatan Wali Kelas / Deskripsi Rapor yang memotivasi, santun, dan personal sesuai kondisi siswa yang dijelaskan pada detail.`;
        break;
      default:
        instruksiKhusus = `Buatkan dokumen administrasi guru yang terstruktur rapi.`;
    }

    const prompt = `Anda adalah Konsultan Pendidikan dan Ahli Kurikulum Nasional di Indonesia.
Tugas: Membuat dokumen "${jenis}".
- Mata Pelajaran: ${mapel}
- Jenjang/Kelas: ${kelas || "Umum"}
- Topik/Materi: ${topik}
- Detail/Catatan Tambahan: ${detail || "Sesuaikan standar Kurikulum Merdeka"}

Instruksi:
${instruksiKhusus}

Aturan Output:
Gunakan tag HTML bersih (<h3>, <p>, <ul>, <ol>, <li>, <table>, <tr>, <th>, <td>, <strong>) agar langsung rapi saat dirender di web maupun saat diunduh ke Microsoft Word (.doc). JANGAN sertakan pembungkus markdown seperti \`\`\`html. Langsung isi dokumennya saja.`;

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${env.GEMINI_API_KEY}`;

    const geminiResponse = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 4096 },
      }),
    });

    const data = await geminiResponse.json();
    if (!geminiResponse.ok) {
      throw new Error(data.error?.message || "Gagal mendapatkan respons dari Gemini API.");
    }

    let generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    generatedText = generatedText.replace(/^```html\s*/i, "").replace(/```\s*$/i, "").trim();

    return new Response(
      JSON.stringify({ result: generatedText }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message || "Terjadi kesalahan pada server AI." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
