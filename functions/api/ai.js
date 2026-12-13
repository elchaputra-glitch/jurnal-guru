export async function onRequestPost(context) {
  try {
    const apiKey = context.env.GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "GEMINI_API_KEY belum dipasang di pengaturan Cloudflare Pages." }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    const { jenis, mapel, kelas, topik, detail, referensiCP } = await context.request.json();

    const bagianCP = referensiCP
      ? `\n\nWAJIB MENGACU PADA DOKUMEN CAPAIAN PEMBELAJARAN (CP) BERIKUT:\n"""\n${referensiCP.slice(0, 25000)}\n"""\nPastikan Tujuan Pembelajaran (TP), materi, dan asesmen selaras dengan rumusan CP di atas.`
      : "";

    const prompt = `Anda adalah asisten administrasi dan kurikulum guru profesional di Indonesia (Kurikulum Merdeka / Pembelajaran Mendalam).
Buatkan dokumen "${jenis}" dengan rincian:
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas}
- Topik / Materi Pokok: ${topik}
- Catatan Tambahan: ${detail || "Sesuaikan dengan standar kurikulum terbaru"}${bagianCP}

ATURAN FORMAT OUTPUT:
1. Tulis langsung isi dokumen dalam format HTML bersih menggunakan tag <h3>, <p>, <ul>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>.
2. JANGAN gunakan tanda markdown seperti \`\`\`html atau ** atau #.
3. Buat struktur yang lengkap, sistematis, formal, dan siap dicetak ke Microsoft Word.`;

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
