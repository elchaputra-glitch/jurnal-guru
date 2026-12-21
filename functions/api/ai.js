// =========================================================================
// HELPER KEAMANAN & FORMATTER TEMPLATE TERKUNCI (PPM M5.LK2)
// =========================================================================
function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatText(val, fallback = "-") {
  if (Array.isArray(val)) {
    const clean = val.map((x) => esc(String(x || "").trim())).filter(Boolean);
    return clean.length ? clean.join("<br>") : fallback;
  }
  const txt = String(val ?? "").trim();
  if (!txt) return fallback;
  return esc(txt).replace(/\r?\n/g, "<br>");
}

function formatMenit(val) {
  if (val === undefined || val === null || val === "") return "....";
  const cleaned = String(val).replace(/menit|mnt/gi, "").trim();
  return esc(cleaned || "....");
}

function toList(val) {
  if (Array.isArray(val)) {
    return val
      .map((x) => String(x ?? "").replace(/^\d+[.)]\s*/, "").replace(/^[-•]\s*/, "").trim())
      .filter(Boolean);
  }
  if (typeof val === "string") {
    return val
      .split(/\r?\n/)
      .map((x) => x.replace(/^\d+[.)]\s*/, "").replace(/^[-•]\s*/, "").trim())
      .filter(Boolean);
  }
  return [];
}

function renderOrderedList(val) {
  const items = toList(val);
  if (!items.length) {
    return `<p style="margin:4px 0;">1. ...<br>2. ...</p>`;
  }
  return `<ol style="margin:4px 0 2px 18px; padding:0;">${items
    .map((item) => `<li style="margin-bottom:2px;">${esc(item)}</li>`)
    .join("")}</ol>`;
}

function renderCheckbox(selectedNormalized, keyword, label) {
  const checked = selectedNormalized.some((item) => item.includes(keyword));
  const box = checked ? "&#9745;" : "&#9744;";
  return `<span style="font-size:13px;">${box}</span> ${checked ? `<strong>${label}</strong>` : label}`;
}

function renderPPMTemplate(data, meta) {
  const id = data?.identitas || {};
  const ident = data?.identifikasi || {};
  const desain = data?.desain_pembelajaran || {};
  const pb = data?.pengalaman_belajar || {};
  const inti = pb?.inti || {};
  const ases = data?.asesmen_pembelajaran || {};
  const lamp = data?.lampiran || {};

  const selectedDpl = (Array.isArray(ident.dimensi_profil_lulusan) ? ident.dimensi_profil_lulusan : [])
    .map((x) => String(x || "").toLowerCase());

  const judulTema =
    meta.temaProjek ||
    data?.judul_tema_projek ||
    id.tema_projek ||
    meta.topik ||
    "....................................";

  const satuanPendidikan = meta.satuanPendidikan || "";
  const labelKepala = satuanPendidikan ? `Kepala ${esc(satuanPendidikan)}` : "Kepala SMK ……";
  const tahunSkrg = new Date().getFullYear();
  const tanggalTtd = meta.kotaTanggal || `..............., ....................... ${tahunSkrg}`;

  // Style inline agar identik di Web Preview, Print PDF, dan Export Word (.doc)
  const tblStyle =
    "width:100%; border-collapse:collapse; table-layout:fixed; margin:0 0 2px 0; font-family:Arial,sans-serif; font-size:11.5px; color:#000; line-height:1.4;";
  const tdBase = "border:1px solid #000; padding:6px 8px; vertical-align:top; text-align:left;";
  const tdLabel = `${tdBase} font-weight:bold; background-color:#f8fafc;`;
  const thBar =
    "border:1px solid #000; padding:6px 8px; text-align:center; font-weight:bold; background-color:#e2e8f0;";
  const tdSubBar = `${tdBase} font-weight:bold; background-color:#f1f5f9;`;
  const tdTtd = "border:none; padding:2px 6px; text-align:center; vertical-align:top;";

  const kelasFase = [meta.kelas, meta.fase].filter(Boolean).join(" / ") || "-";
  const alokasiDisplay = meta.alokasiWaktu || id.prediksi_alokasi_waktu || (meta.jpPerMinggu ? `${meta.jpPerMinggu} JP` : "-");

  const rubrikList = Array.isArray(lamp.rubrik_penilaian) && lamp.rubrik_penilaian.length
    ? lamp.rubrik_penilaian
    : [
        {
          kriteria: "Ketepatan Pemahaman & Aplikasi Konsep",
          skor_4: "Sangat Baik (4): Menguasai dan menerapkan seluruh konsep secara akurat dan kontekstual.",
          skor_3: "Baik (3): Menguasai dan menerapkan sebagian besar konsep dengan tepat.",
          skor_2: "Cukup (2): Mulai memahami konsep dasar namun masih perlu bimbingan dalam penerapan.",
          skor_1: "Kurang (1): Belum menunjukkan pemahaman konsep dasar dan memerlukan pendampingan intensif.",
        },
      ];

  return `
<div class="ppm-locked-doc" style="font-family:Arial,sans-serif; color:#000;">
  <div style="text-align:center; margin-bottom:12px;">
    <h3 style="margin:0 0 2px 0; font-size:14px; font-weight:bold; text-transform:uppercase; color:#000;">PERENCANAAN PEMBELAJARAN MENDALAM</h3>
    <p style="margin:0 0 2px 0; font-size:13px; font-weight:bold;">(PPM)</p>
    <p style="margin:0; font-size:12px; font-weight:bold;">&ldquo;Tema/Projek ${esc(judulTema)}&rdquo;</p>
  </div>

  <!-- TABEL 1: IDENTITAS (10 BARIS TERKUNCI) -->
  <table style="${tblStyle}">
    <colgroup>
      <col style="width:18%;" />
      <col style="width:27%;" />
      <col style="width:55%;" />
    </colgroup>
    <tbody>
      <tr>
        <td rowspan="10" style="${tdLabel}">Identitas</td>
        <td style="${tdBase}">Nama Penyusun</td>
        <td style="${tdBase}">: ${esc(meta.namaPenyusun || "-")}</td>
      </tr>
      <tr>
        <td style="${tdBase}">Satuan Pendidikan</td>
        <td style="${tdBase}">: ${esc(satuanPendidikan || "-")}</td>
      </tr>
      <tr>
        <td style="${tdBase}">Bidang Keahlian</td>
        <td style="${tdBase}">: ${esc(meta.bidangKeahlian || id.bidang_keahlian || "-")}</td>
      </tr>
      <tr>
        <td style="${tdBase}">Program Keahlian</td>
        <td style="${tdBase}">: ${esc(meta.programKeahlian || id.program_keahlian || "-")}</td>
      </tr>
      <tr>
        <td style="${tdBase}">Konsentrasi Keahlian</td>
        <td style="${tdBase}">: ${esc(meta.konsentrasiKeahlian || id.konsentrasi_keahlian || "-")}</td>
      </tr>
      <tr>
        <td style="${tdBase}">Kelas / Fase</td>
        <td style="${tdBase}">: ${esc(kelasFase)}</td>
      </tr>
      <tr>
        <td style="${tdBase}">Mata Pelajaran</td>
        <td style="${tdBase}">: ${esc(meta.mapel || "-")}</td>
      </tr>
      <tr>
        <td style="${tdBase}">Aspek IPAS</td>
        <td style="${tdBase}">: ${esc(meta.aspekIpas || id.aspek_ipas || "-")}</td>
      </tr>
      <tr>
        <td style="${tdBase}">Tema/Projek</td>
        <td style="${tdBase}">: ${esc(judulTema)}</td>
      </tr>
      <tr>
        <td style="${tdBase}">Prediksi Alokasi Waktu</td>
        <td style="${tdBase}">: ${esc(alokasiDisplay)}</td>
      </tr>
    </tbody>
  </table>

  <!-- TABEL 2: IDENTIFIKASI (7 BARIS TERKUNCI + 8 DPL) -->
  <table style="${tblStyle}">
    <colgroup>
      <col style="width:18%;" />
      <col style="width:41%;" />
      <col style="width:41%;" />
    </colgroup>
    <tbody>
      <tr>
        <td rowspan="7" style="${tdLabel}">Identifikasi</td>
        <td colspan="2" style="${tdBase}">
          <strong>Peserta Didik:</strong><br />
          ${formatText(ident.peserta_didik)}
        </td>
      </tr>
      <tr>
        <td colspan="2" style="${tdBase}">
          <strong>Materi Pelajaran:</strong><br />
          ${formatText(ident.materi_pelajaran)}
        </td>
      </tr>
      <tr>
        <td colspan="2" style="${tdBase}">
          <strong>Dimensi Profil Lulusan:</strong> <em>sesuaikan dengan visi misi sekolah (soft skill)</em><br />
          <span style="font-size:10.5px;">Pilihlah dimensi profil lulusan yang akan dicapai dalam pembelajaran:</span>
          ${ident.alasan_dpl ? `<br /><em style="font-size:10.5px;">Penguatan: ${formatText(ident.alasan_dpl, "")}</em>` : ""}
        </td>
      </tr>
      <tr>
        <td style="${tdBase}">${renderCheckbox(selectedDpl, "keimanan", "Keimanan dan Ketakwaan kepada Tuhan YME")}</td>
        <td style="${tdBase}">${renderCheckbox(selectedDpl, "kolabora", "Kolaborasi")}</td>
      </tr>
      <tr>
        <td style="${tdBase}">${renderCheckbox(selectedDpl, "kewargaan", "Kewargaan")}</td>
        <td style="${tdBase}">${renderCheckbox(selectedDpl, "kemandir", "Kemandirian")}</td>
      </tr>
      <tr>
        <td style="${tdBase}">${renderCheckbox(selectedDpl, "penalaran", "Penalaran Kritis")}</td>
        <td style="${tdBase}">${renderCheckbox(selectedDpl, "kesehatan", "Kesehatan")}</td>
      </tr>
      <tr>
        <td style="${tdBase}">${renderCheckbox(selectedDpl, "kreativ", "Kreativitas")}</td>
        <td style="${tdBase}">${renderCheckbox(selectedDpl, "komunikasi", "Komunikasi")}</td>
      </tr>
    </tbody>
  </table>

  <!-- TABEL 3: DESAIN PEMBELAJARAN (8 BARIS TERKUNCI) -->
  <table style="${tblStyle}">
    <colgroup>
      <col style="width:18%;" />
      <col style="width:82%;" />
    </colgroup>
    <tbody>
      <tr>
        <td rowspan="8" style="${tdLabel}">Desain Pembelajaran</td>
        <td style="${tdBase}"><strong>Capaian Pembelajaran:</strong><br />${formatText(desain.capaian_pembelajaran)}</td>
      </tr>
      <tr>
        <td style="${tdBase}"><strong>Lintas Disiplin Ilmu:</strong><br />${formatText(desain.lintas_disiplin_ilmu)}</td>
      </tr>
      <tr>
        <td style="${tdBase}"><strong>Tujuan Pembelajaran:</strong>${renderOrderedList(desain.tujuan_pembelajaran)}</td>
      </tr>
      <tr>
        <td style="${tdBase}"><strong>Topik Pembelajaran:</strong><br />${formatText(desain.topik_pembelajaran)}</td>
      </tr>
      <tr>
        <td style="${tdBase}"><strong>Praktik Pedagogis:</strong><br />${formatText(desain.praktik_pedagogis)}</td>
      </tr>
      <tr>
        <td style="${tdBase}"><strong>Kemitraan Pembelajaran:</strong><br />${formatText(desain.kemitraan_pembelajaran)}</td>
      </tr>
      <tr>
        <td style="${tdBase}"><strong>Lingkungan Pembelajaran:</strong><br />${formatText(desain.lingkungan_pembelajaran)}</td>
      </tr>
      <tr>
        <td style="${tdBase}"><strong>Pemanfaatan Digital:</strong><br />${formatText(desain.pemanfaatan_digital)}</td>
      </tr>
    </tbody>
  </table>

  <!-- TABEL 4: LANGKAH-LANGKAH PEMBELAJARAN (HEADER + 8 BARIS PENGALAMAN BELAJAR) -->
  <table style="${tblStyle}">
    <colgroup>
      <col style="width:18%;" />
      <col style="width:66%;" />
      <col style="width:9%;" />
      <col style="width:7%;" />
    </colgroup>
    <tbody>
      <tr>
        <th colspan="4" style="${thBar}">Langkah-Langkah Pembelajaran</th>
      </tr>
      <tr>
        <td rowspan="8" style="${tdLabel}">Pengalaman Belajar</td>
        <td colspan="3" style="${tdSubBar}">AWAL</td>
      </tr>
      <tr>
        <td style="${tdBase}">
          <em>(Prinsip: ${esc(pb?.awal?.prinsip || "berkesadaran, bermakna, menggembirakan")})</em>
          ${renderOrderedList(pb?.awal?.kegiatan)}
        </td>
        <td style="${tdBase} text-align:center;">${formatMenit(pb?.awal?.menit)}</td>
        <td style="${tdBase} text-align:center;">mnt</td>
      </tr>
      <tr>
        <td colspan="3" style="${tdSubBar}">
          INTI
          <div style="font-weight:normal; font-size:10.5px; margin-top:2px;">
            Pada tahap ini, siswa aktif terlibat dalam pengalaman belajar memahami, mengaplikasi, dan merefleksi. Guru menerapkan prinsip pembelajaran berkesadaran, bermakna, menyenangkan untuk mencapai tujuan pembelajaran. Pengalaman belajar tidak harus dilaksanakan dalam satu kali pertemuan.
          </div>
        </td>
      </tr>
      <tr>
        <td style="${tdBase}">
          <strong>Memahami</strong> <em>(Prinsip: ${esc(inti?.memahami?.prinsip || "berkesadaran, bermakna")})</em>
          ${renderOrderedList(inti?.memahami?.kegiatan)}
        </td>
        <td style="${tdBase} text-align:center;">${formatMenit(inti?.memahami?.menit)}</td>
        <td style="${tdBase} text-align:center;">mnt</td>
      </tr>
      <tr>
        <td style="${tdBase}">
          <strong>Mengaplikasi</strong> <em>(Prinsip: ${esc(inti?.mengaplikasi?.prinsip || "bermakna, menggembirakan")})</em>
          ${renderOrderedList(inti?.mengaplikasi?.kegiatan)}
        </td>
        <td style="${tdBase} text-align:center;">${formatMenit(inti?.mengaplikasi?.menit)}</td>
        <td style="${tdBase} text-align:center;">mnt</td>
      </tr>
      <tr>
        <td style="${tdBase}">
          <strong>Merefleksi</strong> <em>(Prinsip: ${esc(inti?.merefleksi?.prinsip || "berkesadaran, bermakna")})</em>
          ${renderOrderedList(inti?.merefleksi?.kegiatan)}
        </td>
        <td style="${tdBase} text-align:center;">${formatMenit(inti?.merefleksi?.menit)}</td>
        <td style="${tdBase} text-align:center;">mnt</td>
      </tr>
      <tr>
        <td colspan="3" style="${tdSubBar}">PENUTUP</td>
      </tr>
      <tr>
        <td style="${tdBase}">
          <em>(Prinsip: ${esc(pb?.penutup?.prinsip || "berkesadaran, bermakna, menggembirakan")})</em>
          ${renderOrderedList(pb?.penutup?.kegiatan)}
        </td>
        <td style="${tdBase} text-align:center;">${formatMenit(pb?.penutup?.menit)}</td>
        <td style="${tdBase} text-align:center;">mnt</td>
      </tr>
    </tbody>
  </table>

  <!-- TABEL 5: ASESMEN PEMBELAJARAN (3 BARIS TERKUNCI) -->
  <table style="${tblStyle}">
    <colgroup>
      <col style="width:18%;" />
      <col style="width:82%;" />
    </colgroup>
    <tbody>
      <tr>
        <td rowspan="3" style="${tdLabel}">Asesmen Pembelajaran</td>
        <td style="${tdBase}"><strong>Asesmen pada Awal Pembelajaran:</strong><br />${formatText(ases.awal)}</td>
      </tr>
      <tr>
        <td style="${tdBase}"><strong>Asesmen pada Proses Pembelajaran:</strong><br />${formatText(ases.proses)}</td>
      </tr>
      <tr>
        <td style="${tdBase}"><strong>Asesmen pada Akhir Pembelajaran:</strong><br />${formatText(ases.akhir)}</td>
      </tr>
    </tbody>
  </table>

  <!-- BLOK TANDA TANGAN (3 KOLOM: KEPALA, WAKA KURIKULUM, GURU) -->
  <table class="ppm-ttd" style="width:100%; border-collapse:collapse; border:none; margin-top:22px; font-family:Arial,sans-serif; font-size:11.5px; color:#000;">
    <tbody>
      <tr>
        <td colspan="3" style="border:none; text-align:right; padding:0 12px 10px 0;">${esc(tanggalTtd)}</td>
      </tr>
      <tr>
        <td style="${tdTtd} width:33.3%;">${labelKepala}</td>
        <td style="${tdTtd} width:33.3%;">Waka. Kurikulum</td>
        <td style="${tdTtd} width:33.4%;">Guru</td>
      </tr>
      <tr>
        <td style="${tdTtd} height:56px;">&nbsp;</td>
        <td style="${tdTtd} height:56px;">&nbsp;</td>
        <td style="${tdTtd} height:56px;">&nbsp;</td>
      </tr>
      <tr>
        <td style="${tdTtd}"><strong style="text-decoration:underline;">${esc(meta.kepalaSekolah || "Nama")}</strong><br />NIP. ${esc(meta.nipKepsek || "............................")}</td>
        <td style="${tdTtd}"><strong style="text-decoration:underline;">${esc(meta.wakaKurikulum || "Nama")}</strong><br />NIP. ${esc(meta.nipWaka || "............................")}</td>
        <td style="${tdTtd}"><strong style="text-decoration:underline;">${esc(meta.namaPenyusun || "Nama")}</strong><br />NIP. ${esc(meta.nipGuru || "............................")}</td>
      </tr>
    </tbody>
  </table>

  <!-- LAMPIRAN -->
  <div style="margin-top:22px; page-break-before:auto;">
    <h3 style="margin:0 0 8px 0; font-size:13px; font-weight:bold; text-transform:uppercase; color:#000;">Lampiran</h3>
    <p style="margin:0 0 4px 0; font-size:11.5px;"><strong>1. Instrumen Asesmen (Awal, Proses, dan Akhir)</strong></p>
    <p style="margin:0 0 10px 0; font-size:11.5px;">${formatText(lamp.instrumen_asesmen)}</p>

    <p style="margin:0 0 4px 0; font-size:11.5px;"><strong>2. Rubrik Penilaian (Skala 1&ndash;4)</strong></p>
    <table style="${tblStyle}">
      <colgroup>
        <col style="width:20%;" />
        <col style="width:20%;" />
        <col style="width:20%;" />
        <col style="width:20%;" />
        <col style="width:20%;" />
      </colgroup>
      <thead>
        <tr>
          <th style="${thBar}">Aspek / Kriteria</th>
          <th style="${thBar}">Sangat Baik (4)</th>
          <th style="${thBar}">Baik (3)</th>
          <th style="${thBar}">Cukup (2)</th>
          <th style="${thBar}">Kurang (1)</th>
        </tr>
      </thead>
      <tbody>
        ${rubrikList
          .map(
            (r) => `
        <tr>
          <td style="${tdBase}"><strong>${formatText(r.kriteria)}</strong></td>
          <td style="${tdBase}">${formatText(r.skor_4)}</td>
          <td style="${tdBase}">${formatText(r.skor_3)}</td>
          <td style="${tdBase}">${formatText(r.skor_2)}</td>
          <td style="${tdBase}">${formatText(r.skor_1)}</td>
        </tr>`
          )
          .join("")}
      </tbody>
    </table>

    <p style="margin:10px 0 4px 0; font-size:11.5px;"><strong>3. Bahan Bacaan / LKPD Ringkas / Catatan Observasi Kelas</strong></p>
    <p style="margin:0; font-size:11.5px;">${formatText(lamp.bahan_bacaan_catatan)}</p>
  </div>
</div>`.trim();
}

// =========================================================================
// HANDLER UTAMA CLOUDFLARE PAGES FUNCTION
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
      topik,
      jumlahTP,
      detail,
      // Field opsional khusus Identitas & Tanda Tangan PPM (M5.LK2)
      namaPenyusun,
      nipGuru,
      satuanPendidikan,
      kepalaSekolah,
      nipKepsek,
      wakaKurikulum,
      nipWaka,
      bidangKeahlian,
      programKeahlian,
      konsentrasiKeahlian,
      aspekIpas,
      temaProjek,
      alokasiWaktu,
      kotaTanggal,
    } = body;

    const jenisNorm = (jenis || "").toLowerCase();
    const isPPM = ["rpp", "modul ajar", "ppm", "perencanaan pembelajaran mendalam"].some((k) =>
      jenisNorm.includes(k)
    );

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;

    // =========================================================================
    // MODE 1: ANALISIS CP -> ATP (ARRAY JSON)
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
2. ATP bersifat SATU alur linier yang logis (sederhana -> kompleks), tuntas satu fase, dan tidak bercabang.
3. Setiap TP diberi "kode_tp" berurutan (TP-01, TP-02, dst.).
4. "tujuan_pembelajaran" memuat 2 komponen: Kompetensi (progresi Taksonomi SOLO: Unistructural -> Multistructural -> Relational -> Extended Abstract) + Lingkup Materi.
5. Kembalikan HANYA array JSON murni tanpa teks pengantar:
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

      const response = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptATP }] }],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 8192,
            responseMimeType: "application/json",
          },
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error?.message || "Gagal menghubungi layanan Gemini AI.");
      }

      let rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
      rawText = rawText.replace(/```json|```/gi, "").trim();
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const start = rawText.indexOf("[");
        const end = rawText.lastIndexOf("]");
        if (start === -1 || end === -1) {
          throw new Error("Respons AI belum terbaca sebagai daftar TP. Silakan klik Proses ulang.");
        }
        parsed = JSON.parse(rawText.slice(start, end + 1));
      }

      const items = Array.isArray(parsed)
        ? parsed
        : parsed.items || parsed.tp || parsed.data || parsed.alur_tujuan_pembelajaran || [];

      if (!Array.isArray(items) || items.length === 0) {
        throw new Error("Respons AI belum mengembalikan daftar TP. Silakan klik Proses ulang.");
      }

      return new Response(JSON.stringify({ items }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // =========================================================================
    // MODE 2: RPP / MODUL AJAR / PPM (FORMAT TERKUNCI M5.LK2 VIA JSON -> TEMPLATE)
    // =========================================================================
    if (isPPM) {
      const promptPPM = `Anda adalah pakar kurikulum nasional Indonesia (Pembelajaran Mendalam / Deep Learning).
Isi konten Perencanaan Pembelajaran Mendalam (PPM) untuk:
- Mata Pelajaran: ${mapel || "-"}
- Kelas / Fase: ${kelas || "-"} / ${fase || "-"}
- Topik / Tema / Projek: ${temaProjek || topik || "-"}
- Alokasi Waktu / JP: ${alokasiWaktu || (jpPerMinggu ? `${jpPerMinggu} JP` : "-")}
- Semester / Tahun Ajaran: ${semester || "-"} / ${tahunAjaran || "2026/2027"}
- Bidang / Program / Konsentrasi Keahlian (jika SMK): ${bidangKeahlian || "-"} / ${programKeahlian || "-"} / ${konsentrasiKeahlian || "-"}
- Aspek IPAS (jika mapel Projek IPAS): ${aspekIpas || "-"}
- Catatan Tambahan Guru: ${detail || "-"}
${referensiCP ? `\nWAJIB MENGACU PADA CP BERIKUT:\n"""\n${referensiCP.slice(0, 20000)}\n"""` : ""}

ATURAN WAJIB:
1. Isi semua kunci JSON secara mendalam, operasional, dan konkret (JANGAN gunakan markdown seperti ** atau # di dalam nilai teks).
2. Pastikan dimensi_profil_lulusan HANYA dipilih dari 8 opsi persis ini:
   ["Keimanan dan Ketakwaan kepada Tuhan YME", "Kewargaan", "Penalaran Kritis", "Kreativitas", "Kolaborasi", "Kemandirian", "Kesehatan", "Komunikasi"]
3. Pada pengalaman_belajar (awal, inti.memahami, inti.mengaplikasi, inti.merefleksi, penutup), tuliskan prinsip pembelajaran yang relevan (berkesadaran / bermakna / menggembirakan), cantumkan interaksi saling memuliakan (guru-murid, murid-murid), dan pastikan total angka "menit" konsisten dengan alokasi waktu.
4. Pada asesmen_pembelajaran, selaraskan dengan konsep assessment as learning, assessment for learning, dan assessment of learning (diagnostik/awal, formatif/proses dengan umpan balik, sumatif/akhir).
5. Kembalikan HANYA objek JSON murni dengan struktur persis berikut:
{
  "judul_tema_projek": "...",
  "identitas": {
    "bidang_keahlian": "Isi jika SMK/relevan, atau '-'",
    "program_keahlian": "Isi jika SMK/relevan, atau '-'",
    "konsentrasi_keahlian": "Isi jika SMK/relevan, atau '-'",
    "aspek_ipas": "Isi jika mapel Projek IPAS, atau '-'",
    "tema_projek": "...",
    "prediksi_alokasi_waktu": "Contoh: 2 Pertemuan (4 JP x 45 menit = 180 menit)"
  },
  "identifikasi": {
    "peserta_didik": "Pengetahuan awal, minat, latar belakang, kebutuhan belajar, keterampilan dasar, serta potensi kesulitan dan antisipasinya",
    "materi_pelajaran": "Jenis pengetahuan, relevansi kehidupan nyata, tingkat kesulitan, struktur materi, media/sumber belajar, serta integrasi nilai dan karakter",
    "dimensi_profil_lulusan": ["Penalaran Kritis", "Kolaborasi", "Komunikasi"],
    "alasan_dpl": "Penjelasan singkat bagaimana DPL terpilih dikuatkan"
  },
  "desain_pembelajaran": {
    "capaian_pembelajaran": "...",
    "lintas_disiplin_ilmu": "...",
    "tujuan_pembelajaran": ["TP 1 (kompetensi + lingkup materi)", "TP 2 ..."],
    "topik_pembelajaran": "...",
    "praktik_pedagogis": "Model, strategi, dan metode pembelajaran",
    "kemitraan_pembelajaran": "Kolaborasi dengan guru lain, murid, orang tua, komunitas, atau dunia kerja/industri",
    "lingkungan_pembelajaran": "Integrasi ruang fisik, ruang virtual, dan budaya belajar",
    "pemanfaatan_digital": "Teknologi/aplikasi digital spesifik"
  },
  "pengalaman_belajar": {
    "awal": {
      "prinsip": "berkesadaran, bermakna, menggembirakan",
      "kegiatan": ["Orientasi bermakna...", "Apersepsi kontekstual...", "Motivasi menggembirakan dan penyampaian TP..."],
      "menit": 15
    },
    "inti": {
      "memahami": {
        "prinsip": "berkesadaran, bermakna",
        "kegiatan": ["Langkah 1...", "Langkah 2..."],
        "menit": 45
      },
      "mengaplikasi": {
        "prinsip": "bermakna, menggembirakan",
        "kegiatan": ["Langkah 1...", "Langkah 2..."],
        "menit": 75
      },
      "merefleksi": {
        "prinsip": "berkesadaran, bermakna",
        "kegiatan": ["Langkah 1...", "Langkah 2..."],
        "menit": 30
      }
    },
    "penutup": {
      "prinsip": "berkesadaran, bermakna, menggembirakan",
      "kegiatan": ["Umpan balik konstruktif...", "Kesimpulan pembelajaran...", "Perencanaan pembelajaran selanjutnya..."],
      "menit": 15
    }
  },
  "asesmen_pembelajaran": {
    "awal": "...",
    "proses": "...",
    "akhir": "..."
  },
  "lampiran": {
    "instrumen_asesmen": "Ringkasan contoh pertanyaan/tugas untuk asesmen awal, proses, dan akhir",
    "rubrik_penilaian": [
      {
        "kriteria": "...",
        "skor_4": "...",
        "skor_3": "...",
        "skor_2": "...",
        "skor_1": "..."
      }
    ],
    "bahan_bacaan_catatan": "Ringkasan bahan ajar/LKPD singkat/daftar periksa observasi kelas"
  }
}`;

      const response = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptPPM }] }],
          generationConfig: {
            temperature: 0.25,
            maxOutputTokens: 8192,
            responseMimeType: "application/json",
          },
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error?.message || "Gagal menghubungi layanan Gemini AI.");
      }

      let rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
      rawText = rawText.replace(/```json|```/gi, "").trim();

      let ppmJson;
      try {
        ppmJson = JSON.parse(rawText);
      } catch {
        const start = rawText.indexOf("{");
        const end = rawText.lastIndexOf("}");
        if (start === -1 || end === -1) {
          throw new Error("Respons AI untuk PPM belum terbaca dengan benar. Silakan klik Buat ulang.");
        }
        ppmJson = JSON.parse(rawText.slice(start, end + 1));
      }

      const lockedHtml = renderPPMTemplate(ppmJson, {
        mapel,
        kelas,
        fase,
        jpPerMinggu,
        topik,
        namaPenyusun,
        nipGuru,
        satuanPendidikan,
        kepalaSekolah,
        nipKepsek,
        wakaKurikulum,
        nipWaka,
        bidangKeahlian,
        programKeahlian,
        konsentrasiKeahlian,
        aspekIpas,
        temaProjek,
        alokasiWaktu,
        kotaTanggal,
      });

      return new Response(JSON.stringify({ result: lockedHtml }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // =========================================================================
    // MODE 3: GENERATOR DOKUMEN HTML LAINNYA (RPE, PROTA/PROMES, LKPD, ASESMEN)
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
1. Identitas Mata Pelajaran (Mapel, Fase/Kelas, Semester, Tahun Ajaran, Jumlah JP/Minggu).
2. Tabel I: Perhitungan Jumlah Pekan dalam Satu Semester (Kolom: No, Nama Bulan, Jumlah Pekan, Pekan Tidak Efektif, Pekan Efektif, Keterangan). Hitung totalnya secara akurat.
3. Tabel II: Rincian Pekan Tidak Efektif (Kolom: No, Bulan, Kegiatan / Libur / Ujian / MPLS / Asesmen, Jumlah Pekan).
4. Tabel III: Perhitungan Jam Pelajaran (JP) Efektif:
   - Jumlah Pekan Efektif = ... pekan
   - Jumlah Jam Pelajaran Efektif = (Jumlah Pekan Efektif × ${jpPerMinggu || 2} JP) = ... JP
   - Cadangan / Remedial / Pengayaan = ... JP
   - Jam Efektif untuk Materi Pokok = ... JP
5. Distribusi Alokasi Waktu Materi Berdasarkan CP (acu singkat pada CP berikut jika relevan):
${referensiCP ? referensiCP.slice(0, 12000) : "Sesuaikan dengan ruang lingkup materi umum."}`;
    } else {
      instruksiKhusus = `
Buatkan dokumen "${jenis}" dengan rincian:
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas || ""} ${fase || ""}
- Topik / Materi Pokok: ${topik || "-"}
- Catatan Tambahan: ${detail || "Sesuaikan dengan standar kurikulum terbaru"}
${referensiCP ? `\nWAJIB MENGACU PADA CP BERIKUT:\n"""\n${referensiCP.slice(0, 20000)}\n"""` : ""}`;
    }

    const prompt = `Anda adalah asisten administrasi dan kurikulum guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
${instruksiKhusus}

ATURAN FORMAT OUTPUT (SANGAT PENTING):
1. Tulis langsung isi dokumen dalam format HTML bersih menggunakan tag <h3>, <p>, <ul>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>.
2. JANGAN gunakan tanda markdown seperti \`\`\`html atau ** atau #.
3. Jangan membuat Kop Surat di bagian paling atas karena Kop Surat Gambar akan dipasang otomatis oleh sistem saat dicetak/diunduh ke Word. Mulai langsung dari judul dokumen.`;

    const response = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
    });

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
