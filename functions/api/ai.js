// =========================================================================
// HELPER KEAMANAN, JSON PARSER & FALLBACK GEMINI (GRATIS)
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

function extractJson(raw, openChar = "{", closeChar = "}") {
  const cleaned = String(raw || "").replace(/```json|```/gi, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf(openChar);
    const end = cleaned.lastIndexOf(closeChar);
    if (start === -1 || end === -1 || end < start) {
      throw new Error(
        "Respons AI belum terbaca sebagai JSON utuh (kemungkinan jumlah soal terlalu banyak dalam 1 proses). Coba kurangi jumlah soal menjadi 10–20 lalu ulangi."
      );
    }
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}

async function callGeminiWithFallback(apiKey, payload) {
  const models = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
  let lastError = "Gagal menghubungi layanan Gemini AI.";

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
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
    const isTransient =
      [429, 500, 502, 503, 504].includes(response.status) ||
      /high demand|overloaded|unavailable|quota/i.test(lastError);

    if (!isTransient || i === models.length - 1) {
      throw new Error(lastError);
    }
  }
  throw new Error(lastError);
}

// =========================================================================
// TEMPLATE TERKUNCI 1: PPM / RPP / MODUL AJAR (FORMAT M5.LK2)
// =========================================================================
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

  const tblStyle =
    "width:100%; border-collapse:collapse; table-layout:fixed; margin:0 0 2px 0; font-family:Arial,sans-serif; font-size:11.5px; color:#000; line-height:1.4;";
  const tdBase = "border:1px solid #000; padding:6px 8px; vertical-align:top; text-align:left;";
  const tdLabel = `${tdBase} font-weight:bold; background-color:#f8fafc;`;
  const thBar =
    "border:1px solid #000; padding:6px 8px; text-align:center; font-weight:bold; background-color:#e2e8f0;";
  const tdSubBar = `${tdBase} font-weight:bold; background-color:#f1f5f9;`;
  const tdTtd = "border:none; padding:2px 6px; text-align:center; vertical-align:top;";

  const kelasFase = [meta.kelas, meta.fase].filter(Boolean).join(" / ") || "-";
  const alokasiDisplay =
    meta.alokasiWaktu || id.prediksi_alokasi_waktu || (meta.jpPerMinggu ? `${meta.jpPerMinggu} JP` : "-");

  const rubrikList =
    Array.isArray(lamp.rubrik_penilaian) && lamp.rubrik_penilaian.length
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

  <table style="${tblStyle}">
    <colgroup>
      <col style="width:18%;" /><col style="width:27%;" /><col style="width:55%;" />
    </colgroup>
    <tbody>
      <tr>
        <td rowspan="10" style="${tdLabel}">Identitas</td>
        <td style="${tdBase}">Nama Penyusun</td>
        <td style="${tdBase}">: ${esc(meta.namaPenyusun || "-")}</td>
      </tr>
      <tr><td style="${tdBase}">Satuan Pendidikan</td><td style="${tdBase}">: ${esc(satuanPendidikan || "-")}</td></tr>
      <tr><td style="${tdBase}">Bidang Keahlian</td><td style="${tdBase}">: ${esc(meta.bidangKeahlian || id.bidang_keahlian || "-")}</td></tr>
      <tr><td style="${tdBase}">Program Keahlian</td><td style="${tdBase}">: ${esc(meta.programKeahlian || id.program_keahlian || "-")}</td></tr>
      <tr><td style="${tdBase}">Konsentrasi Keahlian</td><td style="${tdBase}">: ${esc(meta.konsentrasiKeahlian || id.konsentrasi_keahlian || "-")}</td></tr>
      <tr><td style="${tdBase}">Kelas / Fase</td><td style="${tdBase}">: ${esc(kelasFase)}</td></tr>
      <tr><td style="${tdBase}">Mata Pelajaran</td><td style="${tdBase}">: ${esc(meta.mapel || "-")}</td></tr>
      <tr><td style="${tdBase}">Aspek IPAS</td><td style="${tdBase}">: ${esc(meta.aspekIpas || id.aspek_ipas || "-")}</td></tr>
      <tr><td style="${tdBase}">Tema/Projek</td><td style="${tdBase}">: ${esc(judulTema)}</td></tr>
      <tr><td style="${tdBase}">Prediksi Alokasi Waktu</td><td style="${tdBase}">: ${esc(alokasiDisplay)}</td></tr>
    </tbody>
  </table>

  <table style="${tblStyle}">
    <colgroup>
      <col style="width:18%;" /><col style="width:41%;" /><col style="width:41%;" />
    </colgroup>
    <tbody>
      <tr>
        <td rowspan="7" style="${tdLabel}">Identifikasi</td>
        <td colspan="2" style="${tdBase}"><strong>Peserta Didik:</strong><br />${formatText(ident.peserta_didik)}</td>
      </tr>
      <tr><td colspan="2" style="${tdBase}"><strong>Materi Pelajaran:</strong><br />${formatText(ident.materi_pelajaran)}</td></tr>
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

  <table style="${tblStyle}">
    <colgroup><col style="width:18%;" /><col style="width:82%;" /></colgroup>
    <tbody>
      <tr>
        <td rowspan="8" style="${tdLabel}">Desain Pembelajaran</td>
        <td style="${tdBase}"><strong>Capaian Pembelajaran:</strong><br />${formatText(desain.capaian_pembelajaran)}</td>
      </tr>
      <tr><td style="${tdBase}"><strong>Lintas Disiplin Ilmu:</strong><br />${formatText(desain.lintas_disiplin_ilmu)}</td></tr>
      <tr><td style="${tdBase}"><strong>Tujuan Pembelajaran:</strong>${renderOrderedList(desain.tujuan_pembelajaran)}</td></tr>
      <tr><td style="${tdBase}"><strong>Topik Pembelajaran:</strong><br />${formatText(desain.topik_pembelajaran)}</td></tr>
      <tr><td style="${tdBase}"><strong>Praktik Pedagogis:</strong><br />${formatText(desain.praktik_pedagogis)}</td></tr>
      <tr><td style="${tdBase}"><strong>Kemitraan Pembelajaran:</strong><br />${formatText(desain.kemitraan_pembelajaran)}</td></tr>
      <tr><td style="${tdBase}"><strong>Lingkungan Pembelajaran:</strong><br />${formatText(desain.lingkungan_pembelajaran)}</td></tr>
      <tr><td style="${tdBase}"><strong>Pemanfaatan Digital:</strong><br />${formatText(desain.pemanfaatan_digital)}</td></tr>
    </tbody>
  </table>

  <table style="${tblStyle}">
    <colgroup><col style="width:18%;" /><col style="width:66%;" /><col style="width:9%;" /><col style="width:7%;" /></colgroup>
    <tbody>
      <tr><th colspan="4" style="${thBar}">Langkah-Langkah Pembelajaran</th></tr>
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
      <tr><td colspan="3" style="${tdSubBar}">PENUTUP</td></tr>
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

  <table style="${tblStyle}">
    <colgroup><col style="width:18%;" /><col style="width:82%;" /></colgroup>
    <tbody>
      <tr>
        <td rowspan="3" style="${tdLabel}">Asesmen Pembelajaran</td>
        <td style="${tdBase}"><strong>Asesmen pada Awal Pembelajaran:</strong><br />${formatText(ases.awal)}</td>
      </tr>
      <tr><td style="${tdBase}"><strong>Asesmen pada Proses Pembelajaran:</strong><br />${formatText(ases.proses)}</td></tr>
      <tr><td style="${tdBase}"><strong>Asesmen pada Akhir Pembelajaran:</strong><br />${formatText(ases.akhir)}</td></tr>
    </tbody>
  </table>

  <table class="ppm-ttd" style="width:100%; border-collapse:collapse; border:none; margin-top:22px; font-family:Arial,sans-serif; font-size:11.5px; color:#000;">
    <tbody>
      <tr><td colspan="3" style="border:none; text-align:right; padding:0 12px 10px 0;">${esc(tanggalTtd)}</td></tr>
      <tr>
        <td style="${tdTtd} width:33.3%;">${labelKepala}</td>
        <td style="${tdTtd} width:33.3%;">Waka. Kurikulum</td>
        <td style="${tdTtd} width:33.4%;">Guru</td>
      </tr>
      <tr><td style="${tdTtd} height:56px;">&nbsp;</td><td style="${tdTtd} height:56px;">&nbsp;</td><td style="${tdTtd} height:56px;">&nbsp;</td></tr>
      <tr>
        <td style="${tdTtd}"><strong style="text-decoration:underline;">${esc(meta.kepalaSekolah || "Nama")}</strong><br />NIP. ${esc(meta.nipKepsek || "............................")}</td>
        <td style="${tdTtd}"><strong style="text-decoration:underline;">${esc(meta.wakaKurikulum || "Nama")}</strong><br />NIP. ${esc(meta.nipWaka || "............................")}</td>
        <td style="${tdTtd}"><strong style="text-decoration:underline;">${esc(meta.namaPenyusun || "Nama")}</strong><br />NIP. ${esc(meta.nipGuru || "............................")}</td>
      </tr>
    </tbody>
  </table>

  <div style="margin-top:22px;">
    <h3 style="margin:0 0 8px 0; font-size:13px; font-weight:bold; text-transform:uppercase; color:#000;">Lampiran</h3>
    <p style="margin:0 0 4px 0; font-size:11.5px;"><strong>1. Instrumen Asesmen (Awal, Proses, dan Akhir)</strong></p>
    <p style="margin:0 0 10px 0; font-size:11.5px;">${formatText(lamp.instrumen_asesmen)}</p>
    <p style="margin:0 0 4px 0; font-size:11.5px;"><strong>2. Rubrik Penilaian (Skala 1&ndash;4)</strong></p>
    <table style="${tblStyle}">
      <colgroup><col style="width:20%;" /><col style="width:20%;" /><col style="width:20%;" /><col style="width:20%;" /><col style="width:20%;" /></colgroup>
      <thead>
        <tr>
          <th style="${thBar}">Aspek / Kriteria</th><th style="${thBar}">Sangat Baik (4)</th><th style="${thBar}">Baik (3)</th><th style="${thBar}">Cukup (2)</th><th style="${thBar}">Kurang (1)</th>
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
// TEMPLATE TERKUNCI 2: PROTA & PROMES (FORMAT FIX)
// =========================================================================
const DEFAULT_MONTHS_GANJIL = [
  { nama: "Juli", jumlah_pekan: 4, pekan_tidak_efektif: [1, 2, 3], keterangan: "Libur Kenaikan Kelas & MPLS" },
  { nama: "Agustus", jumlah_pekan: 4, pekan_tidak_efektif: [], keterangan: "" },
  { nama: "September", jumlah_pekan: 4, pekan_tidak_efektif: [], keterangan: "" },
  { nama: "Oktober", jumlah_pekan: 5, pekan_tidak_efektif: [], keterangan: "" },
  { nama: "November", jumlah_pekan: 4, pekan_tidak_efektif: [], keterangan: "" },
  { nama: "Desember", jumlah_pekan: 4, pekan_tidak_efektif: [1, 2, 3, 4], keterangan: "SAS, Pengolahan Nilai & Libur Semester" },
];

const DEFAULT_MONTHS_GENAP = [
  { nama: "Januari", jumlah_pekan: 4, pekan_tidak_efektif: [], keterangan: "" },
  { nama: "Februari", jumlah_pekan: 4, pekan_tidak_efektif: [], keterangan: "" },
  { nama: "Maret", jumlah_pekan: 4, pekan_tidak_efektif: [3, 4], keterangan: "Libur Hari Raya / STS" },
  { nama: "April", jumlah_pekan: 5, pekan_tidak_efektif: [], keterangan: "" },
  { nama: "Mei", jumlah_pekan: 4, pekan_tidak_efektif: [4], keterangan: "Persiapan SAT / Asesmen" },
  { nama: "Juni", jumlah_pekan: 4, pekan_tidak_efektif: [1, 2, 3, 4], keterangan: "SAT, Rapor & Libur Kenaikan Kelas" },
];

function parseDaftarATP(daftarATPText, defaultJp) {
  if (!daftarATPText || typeof daftarATPText !== "string") return [];
  const lines = daftarATPText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const result = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const kodeMatch = line.match(/\[([^\]]+)\]/);
    const semMatch = line.match(/Semester\s+(Ganjil|Genap)/i);
    const elemMatch = line.match(/Elemen:\s*(.+?)\s*\|\s*TP:/i) || line.match(/Elemen:\s*([^|]+)/i);
    const tpMatch = line.match(/TP:\s*(.+?)\s*\|\s*Materi:/i) || line.match(/TP:\s*([^|]+)/i);
    const matMatch = line.match(/Materi:\s*(.+?)\s*\|\s*Alokasi:/i) || line.match(/Materi:\s*([^|]+)/i);
    const jpMatch = line.match(/Alokasi:\s*(\d+)/i);
    if (!kodeMatch && !tpMatch) continue;
    result.push({
      kode_tp: kodeMatch ? kodeMatch[1].trim() : `TP-${String(i + 1).padStart(2, "0")}`,
      semester: semMatch && semMatch[1].toLowerCase() === "genap" ? "Genap" : "Ganjil",
      elemen: elemMatch ? elemMatch[1].trim() : "-",
      tujuan_pembelajaran: tpMatch ? tpMatch[1].trim() : line,
      topik_materi: matMatch ? matMatch[1].trim() : "-",
      alokasi_jp: jpMatch ? Math.max(1, Number(jpMatch[1])) : Math.max(2, Number(defaultJp) || 4),
    });
  }
  return result;
}

function normalizeMonths(rawMonths, defaults) {
  return defaults.map((def, idx) => {
    const found = Array.isArray(rawMonths)
      ? rawMonths.find((m) => String(m?.nama || "").toLowerCase().startsWith(def.nama.toLowerCase().slice(0, 3))) || rawMonths[idx]
      : null;
    const jumlahPekanRaw = Number(found?.jumlah_pekan);
    const jumlah_pekan = jumlahPekanRaw === 5 ? 5 : jumlahPekanRaw === 4 ? 4 : def.jumlah_pekan;
    const rawNonEff = Array.isArray(found?.pekan_tidak_efektif) ? found.pekan_tidak_efektif : def.pekan_tidak_efektif;
    const pekan_tidak_efektif = [...new Set(
      rawNonEff.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= jumlah_pekan)
    )].sort((a, b) => a - b);
    return { nama: def.nama, jumlah_pekan, pekan_tidak_efektif, keterangan: String(found?.keterangan ?? def.keterangan ?? "").trim() };
  });
}

function buildSemesterSchedule(tpItems, months, jpPerMinggu) {
  const jpMinggu = Math.max(1, Number(jpPerMinggu) || 2);
  const totalPekan = months.reduce((s, m) => s + m.jumlah_pekan, 0);
  const effectiveSlots = [];
  months.forEach((m, mIdx) => {
    const nonEffSet = new Set(m.pekan_tidak_efektif);
    for (let w = 1; w <= m.jumlah_pekan; w++) {
      if (!nonEffSet.has(w)) effectiveSlots.push({ mIdx, weekNum: w });
    }
  });
  const pekanEfektif = effectiveSlots.length;
  const pekanTidakEfektif = totalPekan - pekanEfektif;
  const kapasitasKBM = pekanEfektif * jpMinggu;
  const adjusted = tpItems.map((tp) => ({
    ...tp,
    awal_jp: Math.max(1, Number(tp.alokasi_jp) || jpMinggu),
    final_jp: Math.max(1, Number(tp.alokasi_jp) || jpMinggu),
    selisih_jp: 0,
  }));
  const kebutuhanAwal = adjusted.reduce((s, t) => s + t.awal_jp, 0);

  if (adjusted.length > 0 && kapasitasKBM > 0 && kebutuhanAwal > kapasitasKBM) {
    if (adjusted.length <= pekanEfektif) {
      const weeksArr = adjusted.map((t) => Math.max(1, Math.round(t.awal_jp / jpMinggu)));
      let sumWeeks = weeksArr.reduce((s, w) => s + w, 0);
      if (sumWeeks > pekanEfektif) {
        while (sumWeeks > pekanEfektif) {
          let cutIdx = -1;
          let maxW = 1;
          for (let i = weeksArr.length - 1; i >= 0; i--) {
            if (weeksArr[i] > maxW) { maxW = weeksArr[i]; cutIdx = i; }
          }
          if (cutIdx === -1) break;
          weeksArr[cutIdx] -= 1;
          sumWeeks -= 1;
        }
      }
      adjusted.forEach((t, i) => {
        t.final_jp = weeksArr[i] * jpMinggu;
        t.selisih_jp = t.final_jp - t.awal_jp;
      });
    } else {
      const base = Math.max(1, Math.floor(kapasitasKBM / adjusted.length));
      let rem = Math.max(0, kapasitasKBM - base * adjusted.length);
      adjusted.forEach((t) => {
        const extra = rem > 0 ? 1 : 0;
        if (rem > 0) rem -= 1;
        t.final_jp = base + extra;
        t.selisih_jp = t.final_jp - t.awal_jp;
      });
    }
  }

  const remaining = effectiveSlots.map(() => jpMinggu);
  let slotIdx = 0;
  let terjadwal = 0;
  const scheduledTPs = adjusted.map((tp) => {
    const grid = months.map(() => ({}));
    let need = tp.final_jp;
    while (need > 0 && slotIdx < effectiveSlots.length) {
      const take = Math.min(need, remaining[slotIdx]);
      if (take > 0) {
        const slot = effectiveSlots[slotIdx];
        grid[slot.mIdx][slot.weekNum] = (grid[slot.mIdx][slot.weekNum] || 0) + take;
        need -= take;
        remaining[slotIdx] -= take;
        terjadwal += take;
      }
      if (remaining[slotIdx] <= 0) slotIdx++;
    }
    return { ...tp, pertemuan: Math.max(1, Math.ceil(tp.final_jp / jpMinggu)), grid };
  });

  const nonEffNotes = months
    .filter((m) => m.pekan_tidak_efektif.length > 0 && m.keterangan)
    .map((m) => `${m.nama} mgg ${m.pekan_tidak_efektif.join(",")}: ${m.keterangan}`)
    .join("; ");

  return { months, totalPekan, pekanEfektif, pekanTidakEfektif, kapasitasKBM, kebutuhanAwal, terjadwal, tps: scheduledTPs, nonEffNotes };
}

function renderPromesMatrixBlock(sectionTitle, sched, jpMinggu) {
  const thStyle =
    "border:1px solid #64748b; background-color:#e2e8f0; color:#0f172a; font-weight:bold; text-align:center; vertical-align:middle; padding:3px 2px; font-size:7.5pt;";
  const tdStyle =
    "border:1px solid #94a3b8; vertical-align:middle; padding:4px 3px; font-size:7.8pt; color:#0f172a;";
  const weekWidth = (64 / Math.max(1, sched.totalPekan)).toFixed(2);
  const monthHeaders = sched.months
    .map((m) => `<th colspan="${m.jumlah_pekan}" style="${thStyle} width:${(Number(weekWidth) * m.jumlah_pekan).toFixed(2)}%;">${esc(m.nama)}</th>`)
    .join("");
  const weekSubHeaders = sched.months
    .map((m) => {
      let cols = "";
      for (let w = 1; w <= m.jumlah_pekan; w++) {
        cols += `<th style="${thStyle} width:${weekWidth}%; font-size:7pt; padding:2px 1px;">${w}</th>`;
      }
      return cols;
    })
    .join("");
  const bodyRows = sched.tps.length
    ? sched.tps
        .map((tp, idx) => {
          const labelMateri =
            tp.elemen && tp.elemen !== "-" && tp.topik_materi && tp.topik_materi !== "-"
              ? `${tp.elemen} &mdash; ${tp.topik_materi}`
              : tp.topik_materi && tp.topik_materi !== "-"
              ? tp.topik_materi
              : tp.tujuan_pembelajaran;
          const weekCells = sched.months
            .map((m, mIdx) => {
              const nonEffSet = new Set(m.pekan_tidak_efektif);
              let cells = "";
              for (let w = 1; w <= m.jumlah_pekan; w++) {
                if (nonEffSet.has(w)) {
                  cells += `<td style="border:1px solid #94a3b8; background-color:#e2e8f0; text-align:center; vertical-align:middle; padding:2px 1px; font-size:7.5pt; color:#64748b;">&nbsp;</td>`;
                } else if (tp.grid[mIdx][w]) {
                  cells += `<td style="border:1px solid #94a3b8; background-color:#ecfdf5; text-align:center; vertical-align:middle; padding:2px 1px; font-size:7.5pt; font-weight:bold; color:#047857;">${tp.grid[mIdx][w]}</td>`;
                } else {
                  cells += `<td style="border:1px solid #94a3b8; background-color:#ffffff; text-align:center; vertical-align:middle; padding:2px 1px; font-size:7.5pt; color:#94a3b8;">-</td>`;
                }
              }
              return cells;
            })
            .join("");
          return `<tr><td style="${tdStyle} text-align:center; width:3%;">${idx + 1}</td><td style="${tdStyle} text-align:left; vertical-align:top; width:26.5%; padding:4px 5px; line-height:1.3;"><strong>[${esc(tp.kode_tp)}]</strong> ${labelMateri}</td><td style="${tdStyle} text-align:center; font-weight:bold; width:6.5%;">${tp.final_jp} JP</td>${weekCells}</tr>`;
        })
        .join("")
    : `<tr><td colspan="${3 + sched.totalPekan}" style="${tdStyle} text-align:center; padding:10px; color:#64748b;">Belum ada Tujuan Pembelajaran untuk semester ini.</td></tr>`;

  return `
  <div style="margin-top:14px;">
    <h4 style="margin:0 0 3px 0; font-family:'Times New Roman',serif; font-size:10.5pt; font-weight:bold; text-transform:uppercase; color:#0f172a;">${esc(sectionTitle)}</h4>
    <p style="margin:0 0 6px 0; font-family:'Times New Roman',serif; font-size:8.5pt; color:#334155; text-align:center;">
      Total Pekan: <strong>${sched.totalPekan} mgg</strong> | Pekan Efektif: <strong>${sched.pekanEfektif} mgg</strong> | Pekan Tidak Efektif: <strong>${sched.pekanTidakEfektif} mgg</strong> | Kapasitas KBM: <strong>${sched.kapasitasKBM} JP</strong> (${sched.pekanEfektif} &times; ${jpMinggu} JP) | Kebutuhan TP Awal: <strong>${sched.kebutuhanAwal} JP</strong> | Terjadwal: <strong>${sched.terjadwal} JP</strong>
    </p>
    <table style="width:100%; border-collapse:collapse; table-layout:fixed; margin:0 0 4px 0; font-family:'Times New Roman',serif;">
      <thead>
        <tr><th rowspan="2" style="${thStyle} width:3%;">No</th><th rowspan="2" style="${thStyle} width:26.5%;">Tujuan Pembelajaran / Materi &amp; Kegiatan</th><th rowspan="2" style="${thStyle} width:6.5%;">Alokasi</th>${monthHeaders}</tr>
        <tr>${weekSubHeaders}</tr>
      </thead>
      <tbody>${bodyRows}</tbody>
    </table>
    <p style="margin:2px 0 0 0; font-family:'Times New Roman',serif; font-size:7.5pt; color:#475569;">
      <em>Keterangan: Kotak abu-abu = Pekan Tidak Efektif${sched.nonEffNotes ? ` (${esc(sched.nonEffNotes)})` : ""}; Kotak hijau = Alokasi JP KBM Efektif per minggu; (-) = Pekan efektif tidak terjadwal TP terkait.</em>
    </p>
  </div>`.trim();
}

function renderProtaPromesTemplate({ meta, ganjilSched, genapSched, showGanjil, showGenap }) {
  const jpMinggu = Math.max(1, Number(meta.jpPerMinggu) || 2);
  const protaTPs = [
    ...(showGanjil ? ganjilSched.tps.map((t) => ({ ...t, semester: "Ganjil" })) : []),
    ...(showGenap ? genapSched.tps.map((t) => ({ ...t, semester: "Genap" })) : []),
  ];
  const totalProtaJP = protaTPs.reduce((s, t) => s + t.final_jp, 0);
  const totalProtaMgg = protaTPs.reduce((s, t) => s + t.pertemuan, 0);
  const thProta = "border:1px solid #64748b; background-color:#e2e8f0; color:#0f172a; font-weight:bold; text-align:center; vertical-align:middle; padding:5px 4px; font-size:8.5pt;";
  const tdProta = "border:1px solid #94a3b8; vertical-align:top; padding:5px 6px; font-size:8.5pt; color:#0f172a; line-height:1.35;";

  const protaRows = protaTPs.length
    ? protaTPs
        .map(
          (tp, idx) => `
      <tr>
        <td style="${tdProta} text-align:center; width:4%;">${idx + 1}</td>
        <td style="${tdProta} text-align:center; width:8.5%;">${esc(tp.semester)}</td>
        <td style="${tdProta} text-align:left; width:42.5%;"><strong>[${esc(tp.kode_tp)}]</strong> ${esc(tp.tujuan_pembelajaran)}</td>
        <td style="${tdProta} text-align:left; width:26%;">${esc(tp.topik_materi)}</td>
        <td style="${tdProta} text-align:center; width:10%;"><strong>${tp.final_jp} JP</strong>${tp.selisih_jp < 0 ? `<br /><span style="font-size:7pt; color:#0284c7;">${tp.selisih_jp} JP (awal ${tp.awal_jp} JP)</span>` : ""}</td>
        <td style="${tdProta} text-align:center; width:9%;">${tp.pertemuan} mgg</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="6" style="${tdProta} text-align:center; padding:10px; color:#64748b;">Belum ada Tujuan Pembelajaran untuk ditampilkan.</td></tr>`;

  const promesBlocks = [];
  if (showGanjil) promesBlocks.push(renderPromesMatrixBlock("II. PROGRAM SEMESTER (PROMES) — SEMESTER GANJIL (JULI – DESEMBER)", ganjilSched, jpMinggu));
  if (showGenap) promesBlocks.push(renderPromesMatrixBlock(`${showGanjil ? "III" : "II"}. PROGRAM SEMESTER (PROMES) — SEMESTER GENAP (JANUARI – JUNI)`, genapSched, jpMinggu));

  return `
<div class="prota-promes-locked-doc" style="font-family:'Times New Roman',serif; color:#0f172a;">
  <div style="text-align:center; margin-bottom:10px;">
    <h3 style="margin:0 0 3px 0; font-size:12.5pt; font-weight:bold; text-transform:uppercase; color:#0f172a;">PROGRAM TAHUNAN &amp; PROGRAM SEMESTER</h3>
    <p style="margin:0; font-size:9pt; color:#1e293b;">
      Mata Pelajaran: <strong>${esc(meta.mapel || "-")}</strong> | Fase/Kelas: <strong>${esc(meta.fase || "-")} / ${esc(meta.kelas || "-")}</strong> | Alokasi Input Pengajar: <strong>${jpMinggu} JP/minggu</strong> | TA <strong>${esc(meta.tahunAjaran || "2026/2027")}</strong>
    </p>
  </div>
  <h4 style="margin:8px 0 5px 0; font-size:10.5pt; font-weight:bold; text-transform:uppercase; color:#0f172a;">I. PROGRAM TAHUNAN (PROTA)</h4>
  <table style="width:100%; border-collapse:collapse; table-layout:fixed; margin:0 0 10px 0; font-family:'Times New Roman',serif;">
    <colgroup><col style="width:4%;" /><col style="width:8.5%;" /><col style="width:42.5%;" /><col style="width:26%;" /><col style="width:10%;" /><col style="width:9%;" /></colgroup>
    <thead>
      <tr>
        <th style="${thProta} width:4%;">No</th><th style="${thProta} width:8.5%;">Semester</th><th style="${thProta} width:42.5%;">Kode &amp; Tujuan Pembelajaran (TP)</th><th style="${thProta} width:26%;">Materi Pokok</th><th style="${thProta} width:10%;">Alokasi (JP)</th><th style="${thProta} width:9%;">Pertemuan</th>
      </tr>
    </thead>
    <tbody>
      ${protaRows}
      <tr>
        <td colspan="4" style="${tdProta} text-align:right; font-weight:bold; background-color:#f8fafc;">Total Alokasi Waktu</td>
        <td style="${tdProta} text-align:center; font-weight:bold; background-color:#f8fafc;">${totalProtaJP} JP</td>
        <td style="${tdProta} text-align:center; font-weight:bold; background-color:#f8fafc;">${totalProtaMgg} mgg</td>
      </tr>
    </tbody>
  </table>
  ${promesBlocks.join("\n")}
</div>`.trim();
}

// =========================================================================
// TEMPLATE TERKUNCI 3: LKPD (TAHAP 7 — DUKUNG ALL TP & SEMESTER)
// =========================================================================
function renderLKPDTemplate(data, meta) {
  const tbl = "width:100%; border-collapse:collapse; table-layout:fixed; margin:6px 0 10px 0; font-family:Arial,sans-serif; font-size:10pt; color:#000; line-height:1.4;";
  const td = "border:1px solid #000; padding:6px 8px; vertical-align:top; text-align:left;";
  const th = "border:1px solid #000; padding:6px 8px; background-color:#e2e8f0; font-weight:bold; text-align:center; vertical-align:middle;";

  const tpList = Array.isArray(meta.daftarTP) ? meta.daftarTP : [];
  const tpLabelHtml = tpList.length
    ? `<ol style="margin:2px 0 0 18px; padding:0;">${tpList
        .map((t) => `<li style="margin-bottom:2px;"><strong>[${esc(t.kode_tp || "TP")}]</strong> ${esc(t.tujuan_pembelajaran || "-")} <em>(${esc(t.topik_materi || "-")})</em></li>`)
        .join("")}</ol>`
    : formatText(data?.tujuan_pembelajaran);

  const cakupanText =
    meta.cakupanTP === "ALL_TP"
      ? `Seluruh TP Semester ${meta.semester || "Ganjil"} (${tpList.length || "sesuai CP"} TP)`
      : tpList[0]
      ? `[${tpList[0].kode_tp}] ${tpList[0].topik_materi || tpList[0].tujuan_pembelajaran}`
      : meta.topik || "Sesuai CP Mapel";

  const aktivitas = Array.isArray(data?.aktivitas_siswa) ? data.aktivitas_siswa : [];
  const rubrik = Array.isArray(data?.rubrik_lkpd) ? data.rubrik_lkpd : [];

  return `
<div class="lkpd-locked-doc" style="font-family:Arial,sans-serif; color:#000;">
  <div style="text-align:center; margin-bottom:10px;">
    <h3 style="margin:0 0 2px 0; font-size:13.5pt; font-weight:bold; text-transform:uppercase; color:#000;">LEMBAR KERJA PESERTA DIDIK (LKPD)</h3>
    <p style="margin:0; font-size:11pt; font-weight:bold;">${esc(data?.judul_lkpd || `LKPD ${meta.mapel}`)}</p>
  </div>

  <table style="${tbl}">
    <colgroup><col style="width:22%;" /><col style="width:28%;" /><col style="width:22%;" /><col style="width:28%;" /></colgroup>
    <tbody>
      <tr>
        <td style="${td} background:#f8fafc; font-weight:bold;">Mata Pelajaran</td>
        <td style="${td}">${esc(meta.mapel || "-")}</td>
        <td style="${td} background:#f8fafc; font-weight:bold;">Semester / TA</td>
        <td style="${td}">${esc(meta.semester || "-")} / ${esc(meta.tahunAjaran || "2026/2027")}</td>
      </tr>
      <tr>
        <td style="${td} background:#f8fafc; font-weight:bold;">Kelas / Fase</td>
        <td style="${td}">${esc(meta.kelas || "-")} / ${esc(meta.fase || "-")}</td>
        <td style="${td} background:#f8fafc; font-weight:bold;">Alokasi Waktu</td>
        <td style="${td}">${esc(meta.alokasiWaktu || data?.alokasi_waktu || "-")}</td>
      </tr>
      <tr>
        <td style="${td} background:#f8fafc; font-weight:bold;">Cakupan TP</td>
        <td colspan="3" style="${td}">${esc(cakupanText)}</td>
      </tr>
      <tr>
        <td style="${td} background:#f8fafc; font-weight:bold;">Nama / Kelompok</td>
        <td style="${td}">...........................................</td>
        <td style="${td} background:#f8fafc; font-weight:bold;">Tanggal / Kelas</td>
        <td style="${td}">...........................................</td>
      </tr>
    </tbody>
  </table>

  <table style="${tbl}">
    <colgroup><col style="width:100%;" /></colgroup>
    <tbody>
      <tr><th style="${th} text-align:left;">A. Tujuan Pembelajaran</th></tr>
      <tr><td style="${td}">${tpLabelHtml}</td></tr>
      <tr><th style="${th} text-align:left;">B. Petunjuk Belajar (Berkesadaran, Bermakna, Menggembirakan)</th></tr>
      <tr><td style="${td}">${renderOrderedList(data?.petunjuk_belajar)}</td></tr>
      <tr><th style="${th} text-align:left;">C. Stimulus &amp; Pertanyaan Pemantik</th></tr>
      <tr><td style="${td}">${formatText(data?.stimulus_pemantik)}</td></tr>
      <tr><th style="${th} text-align:left;">D. Ringkasan Materi Esensial &amp; Alat/Bahan</th></tr>
      <tr>
        <td style="${td}">
          <strong>Ringkasan Materi:</strong><br />${formatText(data?.ringkasan_materi)}<br /><br />
          <strong>Alat &amp; Bahan / Sumber Belajar:</strong><br />${formatText(data?.alat_bahan)}
        </td>
      </tr>
    </tbody>
  </table>

  <h4 style="margin:10px 0 4px 0; font-size:10.5pt; font-weight:bold;">E. Langkah Aktivitas &amp; Lembar Kerja Peserta Didik</h4>
  ${aktivitas
    .map(
      (akt, i) => `
    <table style="${tbl}">
      <colgroup><col style="width:100%;" /></colgroup>
      <tbody>
        <tr><th style="${th} text-align:left; background:#ecfdf5;">Aktivitas ${i + 1}: ${esc(akt?.judul || "Kegiatan")} ${akt?.tahap ? `<em>(${esc(akt.tahap)})</em>` : ""}</th></tr>
        <tr>
          <td style="${td}">
            <strong>Instruksi Kerja:</strong>${renderOrderedList(akt?.instruksi)}
            ${akt?.pertanyaan_tabel ? `<p style="margin:6px 0 3px 0;"><strong>Fokus Pengamatan / Tugas:</strong> ${formatText(akt.pertanyaan_tabel)}</p>` : ""}
            <div style="border:1px dashed #64748b; padding:8px; margin-top:6px; min-height:58px; background:#fff;">
              <em style="color:#64748b; font-size:8.5pt;">Ruang Jawaban / Hasil Pengamatan / Karya Siswa:</em><br />&nbsp;<br />&nbsp;
            </div>
          </td>
        </tr>
      </tbody>
    </table>`
    )
    .join("")}

  <table style="${tbl}">
    <colgroup><col style="width:100%;" /></colgroup>
    <tbody>
      <tr><th style="${th} text-align:left;">F. Refleksi Diri Peserta Didik</th></tr>
      <tr>
        <td style="${td}">
          ${renderOrderedList(data?.refleksi_siswa)}
          <div style="border:1px dashed #64748b; padding:8px; margin-top:6px; min-height:42px;">
            <em style="color:#64748b; font-size:8.5pt;">Catatan Refleksi Siswa:</em><br />&nbsp;
          </div>
        </td>
      </tr>
    </tbody>
  </table>

  <h4 style="margin:10px 0 4px 0; font-size:10.5pt; font-weight:bold;">G. Rubrik Penilaian LKPD (Skala 1&ndash;4)</h4>
  <table style="${tbl}">
    <colgroup><col style="width:20%;" /><col style="width:20%;" /><col style="width:20%;" /><col style="width:20%;" /><col style="width:20%;" /></colgroup>
    <thead>
      <tr>
        <th style="${th}">Aspek / Kriteria</th><th style="${th}">Sangat Baik (4)</th><th style="${th}">Baik (3)</th><th style="${th}">Cukup (2)</th><th style="${th}">Kurang (1)</th>
      </tr>
    </thead>
    <tbody>
      ${(rubrik.length
        ? rubrik
        : [{ kriteria: "Kelengkapan & Ketepatan Jawaban", skor_4: "Lengkap dan tepat seluruhnya", skor_3: "Sebagian besar tepat", skor_2: "Cukup tepat, perlu revisi", skor_1: "Belum tepat/belum lengkap" }]
      )
        .map(
          (r) => `
      <tr>
        <td style="${td}"><strong>${formatText(r.kriteria)}</strong></td>
        <td style="${td}">${formatText(r.skor_4)}</td>
        <td style="${td}">${formatText(r.skor_3)}</td>
        <td style="${td}">${formatText(r.skor_2)}</td>
        <td style="${td}">${formatText(r.skor_1)}</td>
      </tr>`
        )
        .join("")}
    </tbody>
  </table>
</div>`.trim();
}

// =========================================================================
// TEMPLATE TERKUNCI 4: ASESMEN (KISI-KISI, KARTU SOAL & NASKAH EXAMVIEW)
// =========================================================================
function cleanQuestionStem(val) {
  return String(val ?? "")
    .replace(/^\s*\d+\s*[.)]\s*/, "")
    .replace(/\r?\n/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function cleanOptionText(val) {
  return String(val ?? "")
    .replace(/^\s*[A-Ea-e]\s*[.)]\s*/, "")
    .replace(/\r?\n/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function normalizeBentuk(raw) {
  const s = String(raw || "PG").toUpperCase();
  if (s.includes("BENAR") || s.includes("SALAH") || s === "TF") return "BENAR_SALAH";
  if (s.includes("URAI") || s.includes("ESAI") || s.includes("ESSAY") || s.includes("ISIAN")) return "URAIAN";
  return "PG";
}

function cleanAnswerKey(rawKey, bentuk) {
  if (bentuk === "URAIAN") return String(rawKey ?? "-").trim();
  const stripped = String(rawKey ?? "")
    .toUpperCase()
    .replace(/^(ANS|KUNCI|JAWABAN|OPSI|PILIHAN)\s*[:=\-]?\s*/i, "")
    .replace(/[()]/g, "")
    .trim();
  const leading = stripped.match(/^([A-E])(?:\b|\.|[)])/);
  if (leading) return leading[1];
  const word = stripped.match(/\b([A-E])\b/);
  if (word) return word[1];
  const any = stripped.match(/[A-E]/);
  return any ? any[0] : "A";
}

function renderAsesmenBundle(data, meta) {
  const rawItems = Array.isArray(data?.butir_soal) ? data.butir_soal : [];
  if (!rawItems.length) {
    throw new Error("AI belum mengembalikan butir soal. Silakan klik Generate ulang.");
  }

  const normalized = rawItems.map((item) => {
    const bentuk = normalizeBentuk(item?.bentuk);
    const opsiRaw = item?.opsi && typeof item.opsi === "object" ? item.opsi : {};
    let opsiList = [];
    if (bentuk === "BENAR_SALAH") {
      opsiList = [
        { key: "A", text: cleanOptionText(opsiRaw.A || "Benar") },
        { key: "B", text: cleanOptionText(opsiRaw.B || "Salah") },
      ];
    } else if (bentuk === "PG") {
      ["A", "B", "C", "D", "E"].forEach((k) => {
        const cleaned = cleanOptionText(opsiRaw[k] ?? opsiRaw[k.toLowerCase()] ?? "");
        if (cleaned) opsiList.push({ key: k, text: cleaned });
      });
    }

    return {
      kode_tp: String(item?.kode_tp || "TP-01").trim(),
      tujuan_pembelajaran: String(item?.tujuan_pembelajaran || "-").trim(),
      materi: String(item?.materi || "-").trim(),
      indikator_soal: String(item?.indikator_soal || "-").trim(),
      level_kognitif: String(item?.level_kognitif || "C3 / Relational").trim(),
      bentuk,
      pertanyaan: cleanQuestionStem(item?.pertanyaan || "-"),
      opsiList,
      kunci: cleanAnswerKey(item?.kunci, bentuk),
      pembahasan: String(item?.pembahasan || "-").trim(),
      skor: Number(item?.skor) || (bentuk === "URAIAN" ? 10 : 1),
    };
  });

  const pgItems = normalized.filter((x) => x.bentuk !== "URAIAN").map((x, idx) => ({ ...x, noUrut: idx + 1 }));
  const uraianItems = normalized.filter((x) => x.bentuk === "URAIAN").map((x, idx) => ({ ...x, noUrut: idx + 1 }));
  const allOrdered = [...pgItems, ...uraianItems];

  const tbl = "width:100%; border-collapse:collapse; table-layout:fixed; margin:6px 0 10px 0; font-family:'Times New Roman',serif; font-size:9pt; color:#000; line-height:1.35;";
  const th = "border:1px solid #000; padding:5px 4px; background-color:#e2e8f0; font-weight:bold; text-align:center; vertical-align:middle;";
  const td = "border:1px solid #000; padding:5px 5px; vertical-align:top; text-align:left;";

  const metaLine = `Mata Pelajaran: <strong>${esc(meta.mapel || "-")}</strong> | Kelas/Fase: <strong>${esc(meta.kelas || "-")} / ${esc(meta.fase || "-")}</strong> | Semester: <strong>${esc(meta.semester || "-")}</strong> | TA: <strong>${esc(meta.tahunAjaran || "2026/2027")}</strong> | Jenis: <strong>${esc(meta.jenisAsesmen || "Sumatif")}</strong>`;

  // 1. KISI-KISI SOAL
  const kisiRows = allOrdered
    .map((item, i) => {
      const labelBentuk = item.bentuk === "PG" ? "PG" : item.bentuk === "BENAR_SALAH" ? "Benar/Salah" : "Uraian";
      return `
      <tr>
        <td style="${td} text-align:center; width:4%;">${i + 1}</td>
        <td style="${td} text-align:center; width:8%; font-weight:bold;">${esc(item.kode_tp)}</td>
        <td style="${td} width:20%;">${esc(item.tujuan_pembelajaran)}</td>
        <td style="${td} width:15%;">${esc(item.materi)}</td>
        <td style="${td} width:26%;">${esc(item.indikator_soal)}</td>
        <td style="${td} text-align:center; width:10%;">${esc(item.level_kognitif)}</td>
        <td style="${td} text-align:center; width:9%;">${labelBentuk}</td>
        <td style="${td} text-align:center; width:8%; font-weight:bold;">${item.noUrut}</td>
      </tr>`;
    })
    .join("");

  const kisiHtml = `
<div class="asesmen-part-kisi" style="font-family:'Times New Roman',serif; color:#000;">
  <div style="text-align:center; margin-bottom:8px;">
    <h3 style="margin:0 0 2px 0; font-size:12.5pt; font-weight:bold; text-transform:uppercase;">I. KISI-KISI PENULISAN SOAL ASESMEN</h3>
    <p style="margin:0; font-size:9pt;">${metaLine}</p>
  </div>
  <table style="${tbl}">
    <colgroup>
      <col style="width:4%;" /><col style="width:8%;" /><col style="width:20%;" /><col style="width:15%;" />
      <col style="width:26%;" /><col style="width:10%;" /><col style="width:9%;" /><col style="width:8%;" />
    </colgroup>
    <thead>
      <tr>
        <th style="${th}">No</th><th style="${th}">Kode TP</th><th style="${th}">Tujuan Pembelajaran</th><th style="${th}">Materi Pokok</th>
        <th style="${th}">Indikator Soal</th><th style="${th}">Level</th><th style="${th}">Bentuk</th><th style="${th}">No. Soal</th>
      </tr>
    </thead>
    <tbody>${kisiRows}</tbody>
  </table>
</div>`.trim();

  // 2. KARTU SOAL
  const kartuBlocks = allOrdered
    .map((item) => {
      const labelBentuk = item.bentuk === "PG" ? "Pilihan Ganda" : item.bentuk === "BENAR_SALAH" ? "Benar / Salah" : "Uraian";
      const opsiPreview = item.opsiList.length
        ? item.opsiList.map((o) => `${o.key}. ${esc(o.text)}`).join("<br />")
        : "";
      return `
  <table style="${tbl} margin-bottom:10px; page-break-inside:avoid;">
    <colgroup><col style="width:32%;" /><col style="width:36%;" /><col style="width:32%;" /></colgroup>
    <thead>
      <tr>
        <th colspan="3" style="${th} background:#f1f5f9;">KARTU SOAL &mdash; ${labelBentuk.toUpperCase()} NO. ${item.noUrut} (${esc(item.kode_tp)})</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="${td}"><strong>Mata Pelajaran:</strong> ${esc(meta.mapel || "-")}</td>
        <td style="${td}"><strong>Kelas / Semester:</strong> ${esc(meta.kelas || "-")} / ${esc(meta.semester || "-")}</td>
        <td style="${td}"><strong>Level / Skor:</strong> ${esc(item.level_kognitif)} / ${item.skor} poin</td>
      </tr>
      <tr>
        <td colspan="2" style="${td}"><strong>Tujuan Pembelajaran:</strong><br />${esc(item.tujuan_pembelajaran)}</td>
        <td style="${td}"><strong>Materi Pokok:</strong><br />${esc(item.materi)}</td>
      </tr>
      <tr>
        <td colspan="3" style="${td}"><strong>Indikator Soal:</strong> ${esc(item.indikator_soal)}</td>
      </tr>
      <tr>
        <td colspan="3" style="${td}">
          <strong>Rumusan Butir Soal:</strong><br />
          ${item.noUrut}. ${esc(item.pertanyaan)}${opsiPreview ? `<br />${opsiPreview}` : ""}
        </td>
      </tr>
      <tr>
        <td style="${td} background:#ecfdf5;"><strong>Kunci Jawaban:</strong> ${esc(item.kunci)}</td>
        <td colspan="2" style="${td}"><strong>Pembahasan / Pedoman Penskoran:</strong> ${esc(item.pembahasan)}</td>
      </tr>
    </tbody>
  </table>`;
    })
    .join("");

  const kartuHtml = `
<div class="asesmen-part-kartu" style="font-family:'Times New Roman',serif; color:#000; margin-top:16px; page-break-before:always;">
  <div style="text-align:center; margin-bottom:8px;">
    <h3 style="margin:0 0 2px 0; font-size:12.5pt; font-weight:bold; text-transform:uppercase;">II. KARTU SOAL ASESMEN</h3>
    <p style="margin:0; font-size:9pt;">${metaLine}</p>
  </div>
  ${kartuBlocks}
</div>`.trim();

  // 3. NASKAH SOAL (FORMAT EXAMVIEW MURNI)
  const pgHtmlLines = pgItems.map((item) => {
    const opts = item.opsiList.map((o) => `${o.key}. ${esc(o.text)}`).join("<br />");
    return `<p style="margin:0 0 11px 0; font-family:'Times New Roman',serif; font-size:11pt; line-height:1.45; color:#000;">${item.noUrut}. ${esc(item.pertanyaan)}<br />${opts}<br />ANS: ${esc(item.kunci)}</p>`;
  });

  const uraianHtmlLines = uraianItems.map((item) => {
    return `<p style="margin:0 0 11px 0; font-family:'Times New Roman',serif; font-size:11pt; line-height:1.45; color:#000;">${item.noUrut}. ${esc(item.pertanyaan)}<br />ANS: ${esc(item.kunci)}</p>`;
  });

  const naskahHtml = `
<div class="asesmen-part-naskah" style="font-family:'Times New Roman',serif; color:#000; margin-top:16px; page-break-before:always;">
  <div style="text-align:center; margin-bottom:10px;">
    <h3 style="margin:0 0 2px 0; font-size:12.5pt; font-weight:bold; text-transform:uppercase;">III. NASKAH SOAL (FORMAT EXAMVIEW)</h3>
    <p style="margin:0; font-size:9pt;">${metaLine}</p>
  </div>
  ${
    pgItems.length
      ? `<p style="margin:8px 0 8px 0; font-weight:bold; font-size:11pt;">A. PILIHAN GANDA (${pgItems.length} Soal)</p>${pgHtmlLines.join("\n")}`
      : ""
  }
  ${
    uraianItems.length
      ? `<p style="margin:14px 0 8px 0; font-weight:bold; font-size:11pt;">${pgItems.length ? "B" : "A"}. URAIAN / NON-PILIHAN GANDA (${uraianItems.length} Soal)</p>${uraianHtmlLines.join("\n")}`
      : ""
  }
</div>`.trim();

  // 4. TEKS MURNI EXAMVIEW (.TXT — CRLF WINDOWS)
  const pgPlainBlocks = pgItems.map((item) => {
    const opts = item.opsiList.map((o) => `${o.key}. ${o.text}`).join("\r\n");
    return `${item.noUrut}. ${item.pertanyaan}\r\n${opts}\r\nANS: ${item.kunci}`;
  });
  const uraianPlainBlocks = uraianItems.map((item) => {
    return `${item.noUrut}. ${item.pertanyaan}\r\nANS: ${item.kunci}`;
  });

  let examviewTxt = pgPlainBlocks.join("\r\n\r\n");
  if (uraianPlainBlocks.length) {
    examviewTxt +=
      (examviewTxt ? "\r\n\r\n=== SOAL URAIAN / NON-PILIHAN GANDA ===\r\n\r\n" : "") +
      uraianPlainBlocks.join("\r\n\r\n");
  }

  const fullHtml = `${kisiHtml}\n${kartuHtml}\n${naskahHtml}\n<pre class="examview-hidden-raw" style="display:none;">${esc(examviewTxt)}</pre>`;

  return {
    fullHtml,
    kisiHtml,
    kartuHtml,
    naskahHtml,
    examviewTxt,
    totalSoal: allOrdered.length,
  };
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
      cakupanProta,
      daftarATP,
      cakupanTP,
      daftarTP,
      referensiRPP,
      jenisAsesmen,
      jumlahPG,
      jumlahUraian,
      tingkatKesulitan,
      jadwalTeks,
      kaldikTeks,
      referensiCP,
      topik,
      jumlahTP,
      detail,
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

    const jenisNorm = String(jenis || "").toLowerCase();
    const isPPM = ["rpp", "modul ajar", "ppm", "perencanaan pembelajaran mendalam"].some((k) => jenisNorm.includes(k));
    const isProtaPromes = jenisNorm === "prota_promes" || jenisNorm.includes("prota") || jenisNorm.includes("promes");
    const isLKPD = jenisNorm === "lkpd";
    const isAsesmen = jenisNorm === "asesmen" || jenisNorm.includes("asesmen") || jenisNorm.includes("soal");

    // MODE 1: ATP (ARRAY JSON)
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

      const data = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptATP }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 8192, responseMimeType: "application/json" },
      });

      const parsed = extractJson(data.candidates?.[0]?.content?.parts?.[0]?.text || "[]", "[", "]");
      const items = Array.isArray(parsed)
        ? parsed
        : parsed.items || parsed.tp || parsed.data || parsed.alur_tujuan_pembelajaran || [];
      if (!Array.isArray(items) || items.length === 0) {
        throw new Error("Respons AI belum mengembalikan daftar TP. Silakan klik Proses ulang.");
      }
      return new Response(JSON.stringify({ items }), { headers: { "Content-Type": "application/json" } });
    }

    // MODE 2: RPP / MODUL AJAR / PPM (FORMAT TERKUNCI M5.LK2)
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
3. Pada pengalaman_belajar (awal, inti.memahami, inti.mengaplikasi, inti.merefleksi, penutup), tuliskan prinsip pembelajaran yang relevan (berkesadaran / bermakna / menggembirakan), cantumkan interaksi saling memuliakan, dan konsistenkan total angka "menit" dengan alokasi waktu.
4. Pada asesmen_pembelajaran, selaraskan dengan assessment as learning, assessment for learning, dan assessment of learning.
5. Kembalikan HANYA objek JSON murni:
{
  "judul_tema_projek": "...",
  "identitas": { "bidang_keahlian": "...", "program_keahlian": "...", "konsentrasi_keahlian": "...", "aspek_ipas": "...", "tema_projek": "...", "prediksi_alokasi_waktu": "..." },
  "identifikasi": { "peserta_didik": "...", "materi_pelajaran": "...", "dimensi_profil_lulusan": ["Penalaran Kritis", "Kolaborasi", "Komunikasi"], "alasan_dpl": "..." },
  "desain_pembelajaran": { "capaian_pembelajaran": "...", "lintas_disiplin_ilmu": "...", "tujuan_pembelajaran": ["TP 1", "TP 2"], "topik_pembelajaran": "...", "praktik_pedagogis": "...", "kemitraan_pembelajaran": "...", "lingkungan_pembelajaran": "...", "pemanfaatan_digital": "..." },
  "pengalaman_belajar": {
    "awal": { "prinsip": "berkesadaran, bermakna, menggembirakan", "kegiatan": ["..."], "menit": 15 },
    "inti": {
      "memahami": { "prinsip": "berkesadaran, bermakna", "kegiatan": ["..."], "menit": 45 },
      "mengaplikasi": { "prinsip": "bermakna, menggembirakan", "kegiatan": ["..."], "menit": 75 },
      "merefleksi": { "prinsip": "berkesadaran, bermakna", "kegiatan": ["..."], "menit": 30 }
    },
    "penutup": { "prinsip": "berkesadaran, bermakna, menggembirakan", "kegiatan": ["..."], "menit": 15 }
  },
  "asesmen_pembelajaran": { "awal": "...", "proses": "...", "akhir": "..." },
  "lampiran": {
    "instrumen_asesmen": "...",
    "rubrik_penilaian": [{ "kriteria": "...", "skor_4": "...", "skor_3": "...", "skor_2": "...", "skor_1": "..." }],
    "bahan_bacaan_catatan": "..."
  }
}`;

      const data = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptPPM }] }],
        generationConfig: { temperature: 0.25, maxOutputTokens: 8192, responseMimeType: "application/json" },
      });

      const ppmJson = extractJson(data.candidates?.[0]?.content?.parts?.[0]?.text || "{}", "{", "}");
      const lockedHtml = renderPPMTemplate(ppmJson, {
        mapel, kelas, fase, jpPerMinggu, topik, namaPenyusun, nipGuru, satuanPendidikan, kepalaSekolah, nipKepsek, wakaKurikulum, nipWaka, bidangKeahlian, programKeahlian, konsentrasiKeahlian, aspekIpas, temaProjek, alokasiWaktu, kotaTanggal,
      });
      return new Response(JSON.stringify({ result: lockedHtml }), { headers: { "Content-Type": "application/json" } });
    }

    // MODE 3: PROTA & PROMES (FORMAT TERKUNCI FIX)
    if (isProtaPromes) {
      const jpMinggu = Math.max(1, Number(jpPerMinggu) || 2);
      const cakupanLower = String(cakupanProta || "").toLowerCase();
      const onlyGanjil = cakupanLower.includes("ganjil") && !cakupanLower.includes("genap");
      const onlyGenap = cakupanLower.includes("genap") && !cakupanLower.includes("ganjil");
      const showGanjil = !onlyGenap;
      const showGenap = !onlyGanjil;

      const parsedATP = parseDaftarATP(daftarATP, jpMinggu);
      const needGenerateTP = parsedATP.length === 0;

      const promptProta = `Anda adalah pakar kurikulum nasional Indonesia.
Petakan kalender pekan efektif untuk Program Tahunan (Prota) dan Program Semester (Promes):
- Mata Pelajaran: ${mapel || "-"}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran: ${tahunAjaran || "2026/2027"}
- Alokasi Waktu: ${jpMinggu} JP/minggu
- Referensi Kalender Pendidikan (Kaldik): ${kaldikTeks ? kaldikTeks.slice(0, 6000) : "Gunakan kalender pendidikan standar Kemendikdasmen (Ganjil 25 pekan / 18 pekan efektif; Genap 25 pekan / 18 pekan efektif)."}
- Catatan Tambahan Guru: ${detail || "-"}
${needGenerateTP ? `\nDATA ATP BELUM ADA. Turunkan 6 sampai 8 TP terukur dari CP berikut:\n"""\n${(referensiCP || "").slice(0, 15000)}\n"""` : `\nDaftar ATP sudah tersedia, kosongkan "tp_list" ([]).`}

Kembalikan HANYA objek JSON murni:
{
  "ganjil": [
    { "nama": "Juli", "jumlah_pekan": 4, "pekan_tidak_efektif": [1, 2, 3], "keterangan": "Libur & MPLS" },
    { "nama": "Agustus", "jumlah_pekan": 4, "pekan_tidak_efektif": [], "keterangan": "" },
    { "nama": "September", "jumlah_pekan": 4, "pekan_tidak_efektif": [], "keterangan": "" },
    { "nama": "Oktober", "jumlah_pekan": 5, "pekan_tidak_efektif": [], "keterangan": "" },
    { "nama": "November", "jumlah_pekan": 4, "pekan_tidak_efektif": [], "keterangan": "" },
    { "nama": "Desember", "jumlah_pekan": 4, "pekan_tidak_efektif": [1, 2, 3, 4], "keterangan": "SAS, Rapor & Libur" }
  ],
  "genap": [
    { "nama": "Januari", "jumlah_pekan": 4, "pekan_tidak_efektif": [], "keterangan": "" },
    { "nama": "Februari", "jumlah_pekan": 4, "pekan_tidak_efektif": [], "keterangan": "" },
    { "nama": "Maret", "jumlah_pekan": 4, "pekan_tidak_efektif": [3, 4], "keterangan": "Libur Hari Raya / STS" },
    { "nama": "April", "jumlah_pekan": 5, "pekan_tidak_efektif": [], "keterangan": "" },
    { "nama": "Mei", "jumlah_pekan": 4, "pekan_tidak_efektif": [4], "keterangan": "Persiapan SAT" },
    { "nama": "Juni", "jumlah_pekan": 4, "pekan_tidak_efektif": [1, 2, 3, 4], "keterangan": "SAT, Rapor & Libur" }
  ],
  "tp_list": ${needGenerateTP ? `[{ "kode_tp": "TP-01", "semester": "Ganjil", "elemen": "...", "tujuan_pembelajaran": "Peserta didik mampu ...", "topik_materi": "...", "alokasi_jp": ${jpMinggu * 3} }]` : "[]"}
}`;

      const data = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptProta }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 6144, responseMimeType: "application/json" },
      });

      const parsed = extractJson(data.candidates?.[0]?.content?.parts?.[0]?.text || "{}", "{", "}");
      const ganjilMonths = normalizeMonths(parsed?.ganjil, DEFAULT_MONTHS_GANJIL);
      const genapMonths = normalizeMonths(parsed?.genap, DEFAULT_MONTHS_GENAP);
      const finalTPList = parsedATP.length
        ? parsedATP
        : (Array.isArray(parsed?.tp_list) ? parsed.tp_list : []).map((t, i) => ({
            kode_tp: String(t.kode_tp || `TP-${String(i + 1).padStart(2, "0")}`).trim(),
            semester: String(t.semester || "").toLowerCase() === "genap" ? "Genap" : "Ganjil",
            elemen: String(t.elemen || "-").trim(),
            tujuan_pembelajaran: String(t.tujuan_pembelajaran || "-").trim(),
            topik_materi: String(t.topik_materi || "-").trim(),
            alokasi_jp: Math.max(1, Number(t.alokasi_jp) || jpMinggu * 3),
          }));

      const ganjilSched = buildSemesterSchedule(finalTPList.filter((t) => t.semester !== "Genap"), ganjilMonths, jpMinggu);
      const genapSched = buildSemesterSchedule(finalTPList.filter((t) => t.semester === "Genap"), genapMonths, jpMinggu);
      const lockedProtaHtml = renderProtaPromesTemplate({
        meta: { mapel, kelas, fase, jpPerMinggu: jpMinggu, tahunAjaran: tahunAjaran || "2026/2027" },
        ganjilSched, genapSched, showGanjil, showGenap,
      });
      return new Response(JSON.stringify({ result: lockedProtaHtml }), { headers: { "Content-Type": "application/json" } });
    }

    // MODE 4: LKPD (TERKUNCI — MENDUKUNG ALL TP & SEMESTER + CATATAN TAMBAHAN)
    if (isLKPD) {
      const tpArr = Array.isArray(daftarTP) ? daftarTP : [];
      const tpContextText = tpArr.length
        ? tpArr
            .map((t, idx) => `${idx + 1}. [${t.kode_tp || `TP-${idx + 1}`}] (Semester ${t.semester || semester || "-"}) ${t.tujuan_pembelajaran || "-"} | Materi: ${t.topik_materi || "-"} | Alokasi: ${t.alokasi_jp || "-"} JP`)
            .join("\n")
        : `Belum ada daftar ATP spesifik; turunkan aktivitas langsung dari CP berikut:\n${(referensiCP || "-").slice(0, 14000)}`;

      const promptLKPD = `Anda adalah pakar kurikulum nasional Indonesia (Pembelajaran Mendalam / Deep Learning).
Buatkan Lembar Kerja Peserta Didik (LKPD) siap cetak dengan spesifikasi:
- Mata Pelajaran: ${mapel || "-"}
- Kelas / Fase: ${kelas || "-"} / ${fase || "-"}
- Semester / Tahun Ajaran: ${semester || "Ganjil"} / ${tahunAjaran || "2026/2027"}
- Cakupan TP: ${cakupanTP === "ALL_TP" ? `SEMUA TP (All TP) pada Semester ${semester || "Ganjil"}` : "TP Spesifik"}
- Alokasi Waktu: ${alokasiWaktu || (jpPerMinggu ? `${jpPerMinggu} JP` : "-")}
- Catatan Tambahan / Permintaan Khusus Guru: ${detail || "Sesuaikan dengan konteks kehidupan nyata peserta didik dan alat/bahan sederhana di sekolah."}

DAFTAR TUJUAN PEMBELAJARAN YANG WAJIB DICAKUP:
${tpContextText}
${referensiRPP ? `\nACUAN RPP / PPM YANG SUDAH TERSIMPAN (JAGA KESELARASAN):\n${String(referensiRPP).slice(0, 3500)}` : ""}

ATURAN WAJIB:
1. JANGAN gunakan tanda markdown (** atau #) di dalam nilai teks JSON.
2. Jika Cakupan TP adalah All TP, rancang rangkaian aktivitas yang merangkum SELURUH TP tersebut secara berurutan (minimal 3 aktivitas: tahap Memahami, Mengaplikasi, dan Merefleksi; jika TP > 3, buat 1 aktivitas terpadu per kelompok TP atau per TP sehingga semua TP tersentuh).
3. Prioritaskan instruksi khusus pada Catatan Tambahan Guru (misal kerja kelompok, praktik lapangan, studi kasus, proyek mini, atau konteks jurusan SMK).
4. Kembalikan HANYA objek JSON murni:
{
  "judul_lkpd": "...",
  "alokasi_waktu": "...",
  "tujuan_pembelajaran": ["..."],
  "petunjuk_belajar": ["Langkah 1...", "Langkah 2...", "Langkah 3..."],
  "stimulus_pemantik": "Wacana kontekstual singkat dan pertanyaan pemantik...",
  "ringkasan_materi": "Ringkasan konsep esensial yang jelas dan padat...",
  "alat_bahan": "Daftar alat, bahan, dan sumber belajar...",
  "aktivitas_siswa": [
    {
      "tahap": "Memahami",
      "judul": "...",
      "instruksi": ["1...", "2..."],
      "pertanyaan_tabel": "Pertanyaan analisis atau aspek yang harus diamati/diisi siswa..."
    },
    {
      "tahap": "Mengaplikasi",
      "judul": "...",
      "instruksi": ["1...", "2..."],
      "pertanyaan_tabel": "..."
    },
    {
      "tahap": "Merefleksi",
      "judul": "...",
      "instruksi": ["1...", "2..."],
      "pertanyaan_tabel": "..."
    }
  ],
  "refleksi_siswa": ["Apa hal baru terpenting yang kamu pelajari hari ini?", "Bagian mana yang masih membingungkan dan bagaimana rencanamu?", "Bagaimana penerapan materi ini dalam kehidupanmu?"],
  "rubrik_lkpd": [
    { "kriteria": "...", "skor_4": "...", "skor_3": "...", "skor_2": "...", "skor_1": "..." }
  ]
}`;

      const data = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptLKPD }] }],
        generationConfig: { temperature: 0.35, maxOutputTokens: 8192, responseMimeType: "application/json" },
      });

      const lkpdJson = extractJson(data.candidates?.[0]?.content?.parts?.[0]?.text || "{}", "{", "}");
      const lockedHtml = renderLKPDTemplate(lkpdJson, {
        mapel, kelas, fase, semester: semester || "Ganjil", tahunAjaran: tahunAjaran || "2026/2027",
        cakupanTP, daftarTP: tpArr, alokasiWaktu, topik,
      });
      return new Response(JSON.stringify({ result: lockedHtml }), { headers: { "Content-Type": "application/json" } });
    }

    // MODE 5: ASESMEN (KISI-KISI + KARTU SOAL + NASKAH SOAL EXAMVIEW)
    if (isAsesmen) {
      const tpArr = Array.isArray(daftarTP) ? daftarTP : [];
      const tpContextText = tpArr.length
        ? tpArr
            .map((t, idx) => `${idx + 1}. [${t.kode_tp || `TP-${idx + 1}`}] (Semester ${t.semester || semester || "-"}) ${t.tujuan_pembelajaran || "-"} | Materi: ${t.topik_materi || "-"}`)
            .join("\n")
        : `Belum ada daftar ATP spesifik; turunkan soal langsung dari CP berikut:\n${(referensiCP || "-").slice(0, 14000)}`;

      const targetPG = jumlahPG !== undefined && jumlahPG !== "" ? Math.max(0, Number(jumlahPG)) : 10;
      const targetUraian = jumlahUraian !== undefined && jumlahUraian !== "" ? Math.max(0, Number(jumlahUraian)) : 0;

      const promptAsesmen = `Anda adalah ahli evaluasi & penulis soal profesional Kurikulum Nasional Indonesia.
Susun satu paket asesmen terpadu (bahan baku otomatis untuk Kisi-Kisi, Kartu Soal, dan Naskah Soal ExamView) dengan spesifikasi:
- Mata Pelajaran: ${mapel || "-"}
- Kelas / Fase: ${kelas || "-"} / ${fase || "-"}
- Semester / Tahun Ajaran: ${semester || "Ganjil"} / ${tahunAjaran || "2026/2027"}
- Jenis Asesmen: ${jenisAsesmen || "Sumatif"}
- Cakupan TP: ${cakupanTP === "ALL_TP" ? `SEMUA TP (All TP) pada Semester ${semester || "Ganjil"} — sebarkan soal secara proporsional ke seluruh TP` : "TP Spesifik"}
- Target Jumlah Soal Default: ${targetPG} Pilihan Ganda (PG) dan ${targetUraian} Uraian/Esai
- Distribusi Tingkat Kesulitan: ${tingkatKesulitan || "Proporsional (Mudah 30%, Sedang 50%, HOTS/Sukar 20%)"}
- CATATAN OPSIONAL / PERINTAH KHUSUS GURU (PRIORITAS UTAMA): ${detail || "Tidak ada catatan tambahan."}

DAFTAR TUJUAN PEMBELAJARAN YANG WAJIB DIUJI:
${tpContextText}

ATURAN WAJIB (SANGAT PENTING):
1. Jika CATATAN OPSIONAL GURU menyebutkan instruksi spesifik tentang tipe/jenis soal (misalnya: ubah jadi Pilihan Ganda 4 opsi, tambahkan Benar-Salah, fokus HOTS/studi kasus/AKM, sesuaikan konteks jurusan SMK, atau ubah jumlah soal), PRIORITASKAN instruksi guru tersebut.
2. Untuk setiap soal Pilihan Ganda ("bentuk": "PG"):
   - WAJIB memiliki 5 opsi jawaban (A, B, C, D, E), kecuali guru meminta 4 opsi di catatan tambahan.
   - Teks opsi TIDAK boleh diawali huruf "A. ", "B. ", dst. (tulis teks murninya saja).
   - "kunci" WAJIB berupa 1 huruf kapital saja: "A", "B", "C", "D", atau "E".
   - Variasikan posisi kunci jawaban secara acak & merata (jangan selalu A atau B).
3. Untuk soal Benar-Salah (jika diminta guru): "bentuk": "BENAR_SALAH", "opsi": {"A": "Benar", "B": "Salah"}, "kunci": "A" atau "B".
4. Untuk soal Uraian/Esai (jika target > 0 atau diminta guru): "bentuk": "URAIAN", "opsi": {}, "kunci": ringkasan kunci jawaban & pedoman penskoran.
5. Buat "materi", "indikator_soal", dan "pembahasan" padat & jelas (masing-masing 1 kalimat efektif) agar seluruh butir soal selesai tanpa terpotong.
6. JANGAN gunakan tanda markdown (** atau #) di dalam nilai teks JSON, dan JANGAN awali "pertanyaan" dengan nomor urut ("1. ").
7. Kembalikan HANYA objek JSON murni:
{
  "judul_asesmen": "...",
  "butir_soal": [
    {
      "kode_tp": "TP-01",
      "tujuan_pembelajaran": "Ringkasan TP terkait",
      "materi": "Materi pokok ringkas",
      "indikator_soal": "Disajikan ..., peserta didik dapat ...",
      "level_kognitif": "C4 / Relational",
      "bentuk": "PG",
      "pertanyaan": "Pertanyaan jelas tanpa nomor urut...",
      "opsi": {
        "A": "Teks opsi A tanpa awalan huruf",
        "B": "Teks opsi B",
        "C": "Teks opsi C",
        "D": "Teks opsi D",
        "E": "Teks opsi E"
      },
      "kunci": "B",
      "pembahasan": "Penjelasan singkat mengapa kunci benar.",
      "skor": 1
    }
  ]
}`;

      const data = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptAsesmen }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 8192, responseMimeType: "application/json" },
      });

      const asesmenJson = extractJson(data.candidates?.[0]?.content?.parts?.[0]?.text || "{}", "{", "}");
      const bundle = renderAsesmenBundle(asesmenJson, {
        mapel, kelas, fase, semester: semester || "Ganjil", tahunAjaran: tahunAjaran || "2026/2027",
        jenisAsesmen: jenisAsesmen || "Sumatif",
      });

      return new Response(
        JSON.stringify({
          result: bundle.fullHtml,
          kisi_html: bundle.kisiHtml,
          kartu_html: bundle.kartuHtml,
          naskah_html: bundle.naskahHtml,
          examview_txt: bundle.examviewTxt,
          total_soal: bundle.totalSoal,
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    }

    // MODE 6: RPE & DOKUMEN HTML UMUM LAINNYA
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
2. Tabel I: Perhitungan Jumlah Pekan dalam Satu Semester (No, Nama Bulan, Jumlah Pekan, Pekan Tidak Efektif, Pekan Efektif, Keterangan).
3. Tabel II: Rincian Pekan Tidak Efektif (No, Bulan, Kegiatan/Libur/Ujian/MPLS/Asesmen, Jumlah Pekan).
4. Tabel III: Perhitungan Jam Pelajaran (JP) Efektif.
5. Distribusi Alokasi Waktu Materi Berdasarkan CP:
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
3. Jangan membuat Kop Surat di bagian paling atas karena Kop Surat Gambar akan dipasang otomatis oleh sistem saat dicetak/diunduh ke Word.`;

    const data = await callGeminiWithFallback(apiKey, { contents: [{ parts: [{ text: prompt }] }] });
    let htmlResult = data.candidates?.[0]?.content?.parts?.[0]?.text || "<p>Tidak ada hasil.</p>";
    htmlResult = htmlResult.replace(/```html|```/gi, "").trim();

    return new Response(JSON.stringify({ result: htmlResult }), { headers: { "Content-Type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
}
