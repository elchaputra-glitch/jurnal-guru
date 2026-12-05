export async function onRequestPost(context) {
  const { request, env } = context;

  // Pastikan API Key tersedia di Environment Variables Cloudflare
  if (!env.GEMINI_API_KEY) {
    return new Response(
      JSON.stringify({ error: "GEMINI_API_KEY belum dikonfigurasi di server." }),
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

    // Penyusunan Prompt Spesifik Berdasarkan Jenis Administrasi
    let instruksiKhusus = "";
    switch (jenis) {
      case "Soal Pilihan Ganda":
        instruksiKhusus = `Buatkan soal pilihan ganda (opsi A, B, C, D, E jika SMA/SMK atau A, B, C, D jika SD/SMP) yang HOTS, lengkap dengan Kunci Jawaban dan Pembahasan singkat di bagian paling bawah.`;
        break;
      case "Kisi-kisi":
        instruksiKhusus = `Buatkan Kisi-Kisi Penulisan Soal dalam format tabel HTML rapi (kolom: No, Tujuan Pembelajaran/CP, Materi, Indikator Soal, Level Kognitif, Bentuk Soal, Nomor Soal).`;
        break;
      case "Modul Ajar":
        instruksiKhusus = `Buatkan Modul Ajar Kurikulum Merdeka lengkap namun ringkas: Informasi Umum, Tujuan Pembelajaran, Pemahaman Bermakna, Pertanyaan Pemantik, Kegiatan Pembelajaran (Pendahuluan, Inti, Penutup), serta Asesmen.`;
        break;
      case "Rubrik Penilaian":
        instruksiKhusus = `Buatkan Rubrik Penilaian kinerja/produk/sikap dalam format tabel HTML yang jelas dengan kriteria penilaian dan skala skor (1 sampai 4: Perlu Bimbingan, Cukup, Baik, Sangat Baik).`;
        break;
      default:
        instruksiKhusus = `Buatkan dokumen administrasi guru yang terstruktur rapi.`;
    }

    const prompt = `Anda adalah Konsultan Pendidikan dan Ahli Kurikulum di Indonesia.
Tugas Anda: Membuat dokumen "${jenis}".
- Mata Pelajaran: ${mapel}
- Jenjang/Kelas: ${kelas || "Umum"}
- Topik/Materi: ${topik}
- Catatan/Jumlah/Detail Tambahan: ${detail || "Sesuaikan dengan standar Kurikulum Merdeka"}

Instruksi:
${instruksiKhusus}

Aturan Output:
Gunakan format HTML bersih (seperti <h3>, <p>, <ul>, <li>, <table>, <tr>, <th>, <td>, <strong>) agar langsung rapi saat dirender di web maupun saat diunduh ke Microsoft Word (.doc). JANGAN gunakan markdown block seperti \`\`\`html. Langsung berikan isi dokumennya saja.`;

    // Panggil Google Gemini API (gemini-3.5-flash-lite)
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${env.GEMINI_API_KEY}`;

    const geminiResponse = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 4096,
        },
      }),
    });

    const data = await geminiResponse.json();

    if (!geminiResponse.ok) {
      throw new Error(data.error?.message || "Gagal mendapatkan respons dari Gemini API.");
    }

    let generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    // Bersihkan jika model masih menyertakan backtick markdown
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
