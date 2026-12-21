// =============================================================================
// FILE: functions/api/ai.js
// Kotak Digital Pak El — Cloudflare Pages Function (Backend Gemini AI)
// =============================================================================

// =============================================================================
// HELPER KEAMANAN, FORMATTER, JSON PARSER & FALLBACK GEMINI
// =============================================================================
function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatText(val, fallback = "-") {
  if (Array.isArray(val)) {
    const clean = val.map((x) => esc(String(x ?? "").trim())).filter(Boolean);
    return clean.length ? clean.join("<br>") : fallback;
  }
  const txt = String(val ?? "").trim();
  if (!txt) return fallback;
  return esc(txt).replace(/\r?\n/g, "<br>");
}

function formatPayloadValue(val) {
  if (val === undefined || val === null) return "";
  if (typeof val === "string") return val.trim();
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val).trim();
  }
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
      .split(/\r?\n|,/)
      .map((x) => x.replace(/^\d+[.)]\s*/, "").replace(/^[-•]\s*/, "").trim())
      .filter(Boolean);
  }
  return [];
}

function toLineList(val) {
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
  const items = toLineList(val);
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
  return `<span style="font-size:13px;">${box}</span> ${checked ? `<strong>${esc(label)}</strong>` : esc(label)}`;
}

function stripCodeFences(raw, lang = "") {
  const pattern = lang ? new RegExp("```" + lang + "|```", "gi") : /```(?:html|json|txt)?|```/gi;
  return String(raw || "").replace(pattern, "").trim();
}

function extractGeminiText(data, { expectJson = false } = {}) {
  const blockReason = data?.promptFeedback?.blockReason;
  if (blockReason) {
    throw new Error(`Permintaan diblokir oleh filter keamanan AI (${blockReason}). Ubah atau ringkas teks input lalu coba lagi.`);
  }

  const candidate = data?.candidates?.[0];
  if (!candidate) {
    throw new Error("AI tidak mengembalikan kandidat jawaban. Silakan coba proses ulang.");
  }

  const finishReason = String(candidate.finishReason || "STOP").toUpperCase();
  if (["SAFETY", "PROHIBITED_CONTENT", "SPII", "BLOCKLIST"].includes(finishReason)) {
    throw new Error(`Respons AI dihentikan oleh filter keamanan (${finishReason}). Sesuaikan kata kunci input Anda.`);
  }
  if (finishReason === "RECITATION") {
    throw new Error("Respons AI dihentikan karena terdeteksi pengulangan sumber asli (RECITATION). Beri konteks tambahan lalu coba ulang.");
  }

  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const text = parts
    .filter((p) => !p?.thought && typeof p?.text === "string")
    .map((p) => p.text)
    .join("")
    .trim();

  const truncated = finishReason === "MAX_TOKENS";
  if (truncated && expectJson) {
    throw new Error(
      "Respons AI terpotong karena melewati batas panjang maksimal (MAX_TOKENS). Kurangi jumlah TP/soal atau ringkas catatan input lalu coba ulang."
    );
  }
  if (!text) {
    throw new Error(`AI tidak mengembalikan isi teks (finishReason: ${finishReason}). Silakan coba proses ulang.`);
  }

  return { text, truncated, finishReason };
}

function extractJson(raw, openChar = "{", closeChar = "}") {
  const cleaned = stripCodeFences(raw, "json");
  if (!cleaned) {
    throw new Error("Respons AI kosong atau belum berbentuk JSON. Silakan coba proses ulang.");
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf(openChar);
    const end = cleaned.lastIndexOf(closeChar);
    if (start === -1 || end === -1 || end < start) {
      throw new Error("Respons AI belum terbaca sebagai format JSON terstruktur. Silakan klik Proses ulang.");
    }
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      throw new Error("Data JSON dari AI terpotong atau tidak valid. Kurangi jumlah item/soal atau klik Proses ulang.");
    }
  }
}

function cleanAnswerKey(rawKey, tipeSoal = "PG") {
  const stripped = String(rawKey ?? "")
    .trim()
    .replace(/^(?:kunci(?:\s*jawaban)?|jawaban)\s*[:=\-]\s*/i, "")
    .trim();
  if (!stripped) return "";

  const upper = stripped.toUpperCase();
  const tipeNorm = String(tipeSoal || "")
    .toUpperCase()
    .replace(/[\s-]+/g, "_");

  const isBSType =
    tipeNorm.includes("BENAR_SALAH") ||
    tipeNorm.includes("TRUE_FALSE") ||
    tipeNorm === "BS";

  // 1. Cek khusus Benar/Salah SEBELUM regex [A-E] ("BENAR" != "E", "SALAH" != "A")
  if (isBSType) {
    if (/^(?:A[.)\s]+)?(?:BENAR|TRUE)\b/.test(upper)) return "A";
    if (/^(?:B[.)\s]+)?(?:SALAH|FALSE)\b/.test(upper)) return "B";
    if (/^A(?:[.)\s]|$)/.test(upper) || upper === "T") return "A";
    if (/^B(?:[.)\s]|$)/.test(upper) || upper === "F") return "B";
    return "";
  }

  // 2. Uraian / Isian dikembalikan apa adanya
  if (tipeNorm.includes("URAIAN") || tipeNorm.includes("ESSAY") || tipeNorm.includes("ISIAN")) {
    return stripped;
  }

  // 3. Pilihan Ganda Kompleks
  if (tipeNorm.includes("KOMPLEKS")) {
    const matches = upper.match(/\b[A-E]\b/g) || [];
    return [...new Set(matches)].join(", ");
  }

  // 4. Kata tunggal Benar/Salah/True/False tanpa penanda tipe eksplisit
  if (/^(?:A[.)\s]+)?(?:BENAR|TRUE)$/.test(upper)) return "A";
  if (/^(?:B[.)\s]+)?(?:SALAH|FALSE)$/.test(upper)) return "B";

  // 5. Pilihan Ganda biasa (cocokkan huruf awal / batas kata)
  const leadingMatch = upper.match(/^([A-E])(?:[.)\s:,]|$)/);
  if (leadingMatch) return leadingMatch[1];

  const wordMatch = upper.match(/\b([A-E])\b/);
  return wordMatch ? wordMatch[1] : "";
}

function cleanOptionText(text) {
  return String(text ?? "")
    .trim()
    .replace(/^[A-Ea-e][.)]\s*/, "")
    .trim();
}

function normalizeExamLine(text) {
  return String(text ?? "").replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim();
}

async function callGeminiWithFallback(apiKey, payload) {
  const models = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
  let lastError = "Gagal menghubungi layanan Gemini AI.";

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (networkErr) {
      lastError = `Koneksi ke model ${model} gagal: ${networkErr?.message || "network error"}`;
      if (i === models.length - 1) throw new Error(lastError);
      continue;
    }

    const rawText = await response.text();
    let data = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }

    if (response.ok && data) {
      return { data, modelUsed: model };
    }

    if (response.ok && !data) {
      lastError = `Respons model ${model} bukan JSON valid.`;
    } else {
      const snippet = rawText
        ? rawText.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140)
        : "";
      lastError =
        data?.error?.message ||
        `HTTP ${response.status} dari ${model}${snippet ? `: ${snippet}` : ""}`;
    }

    const isTransient =
      [404, 429, 500, 502, 503, 504].includes(response.status) ||
      !data ||
      /high demand|overloaded|unavailable|quota|rate limit|not found|timeout/i.test(lastError);

    if (!isTransient || i === models.length - 1) {
      throw new Error(lastError);
    }
  }

  throw new Error(lastError);
}

function buildAlokasiWaktuLabel({ alokasiWaktu, jumlahPertemuan, totalJpTp, menitPerJP, jpPerMinggu }) {
  if (alokasiWaktu && String(alokasiWaktu).trim()) return String(alokasiWaktu).trim();
  const jp = Number(totalJpTp) || 0;
  const pert = Number(jumlahPertemuan) || 0;
  const mnt = Number(menitPerJP) || 45;
  if (jp > 0 && pert > 0) {
    return `${pert} Pertemuan (${jp} JP × ${mnt} menit = ${jp * mnt} menit)`;
  }
  if (jp > 0) {
    return `${jp} JP × ${mnt} menit (${jp * mnt} menit)`;
  }
  if (Number(jpPerMinggu) > 0) {
    return `${Number(jpPerMinggu)} JP/minggu`;
  }
  return "";
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// =============================================================================
// TEMPLATE TERKUNCI 1: PPM / RPP / MODUL AJAR (FORMAT M5.LK2)
// =============================================================================
function renderPPMTemplate(data, meta) {
  const id = data?.identitas || {};
  const ident = data?.identifikasi || {};
  const desain = data?.desain_pembelajaran || {};
  const pb = data?.pengalaman_belajar || {};
  const inti = pb?.inti || {};
  const ases = data?.asesmen_pembelajaran || {};
  const lamp = data?.lampiran || {};

  const teacherDpl = toList(meta.dimensiDPL);
  const aiDpl = Array.isArray(ident.dimensi_profil_lulusan) ? ident.dimensi_profil_lulusan : [];
  const selectedDpl = (teacherDpl.length ? teacherDpl : aiDpl).map((x) =>
    String(x || "").toLowerCase()
  );

  const judulTema =
    meta.temaProjek ||
    data?.judul_tema_projek ||
    id.tema_projek ||
    meta.topik ||
    "....................................";

  const satuanPendidikan = meta.satuanPendidikan || "";
  const labelKepala = satuanPendidikan ? `Kepala ${esc(satuanPendidikan)}` : "Kepala Sekolah";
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
    meta.alokasiWaktu ||
    id.prediksi_alokasi_waktu ||
    (meta.jpPerMinggu ? `${meta.jpPerMinggu} JP/minggu` : "-");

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

  const tujuanList = toLineList(meta.tujuanPembelajaran).length
    ? toLineList(meta.tujuanPembelajaran)
    : desain.tujuan_pembelajaran;
  const cpText = meta.cpElemen || desain.capaian_pembelajaran;

  return `
<div class="ppm-locked-doc" style="font-family:Arial,sans-serif; color:#000;">
  <div style="text-align:center; margin-bottom:12px;">
    <h3 style="margin:0 0 2px 0; font-size:14px; font-weight:bold; text-transform:uppercase; color:#000;">PERENCANAAN PEMBELAJARAN MENDALAM</h3>
    <p style="margin:0 0 2px 0; font-size:13px; font-weight:bold;">(PPM)</p>
    <p style="margin:0; font-size:12px; font-weight:bold;">&ldquo;Tema/Projek ${esc(judulTema)}&rdquo;</p>
  </div>

  <table style="${tblStyle}">
    <colgroup><col style="width:18%;" /><col style="width:27%;" /><col style="width:55%;" /></colgroup>
    <tbody>
      <tr><td rowspan="10" style="${tdLabel}">Identitas</td><td style="${tdBase}">Nama Penyusun</td><td style="${tdBase}">: ${esc(meta.namaPenyusun || "-")}</td></tr>
      <tr><td style="${tdBase}">Satuan Pendidikan</td><td style="${tdBase}">: ${esc(satuanPendidikan || "-")}</td></tr>
      <tr><td style="${tdBase}">Bidang Keahlian</td><td style="${tdBase}">: ${esc(meta.bidangKeahlian || id.bidang_keahlian || "-")}</td></tr>
      <tr><td style="${tdBase}">Program Keahlian</td><td style="${tdBase}">: ${esc(meta.programKeahlian || id.program_keahlian || "-")}</td></tr>
      <tr><td style="${tdBase}">Konsentrasi Keahlian</td><td style="${tdBase}">: ${esc(meta.konsentrasiKeahlian || id.konsentrasi_keahlian || "-")}</td></tr>
      <tr><td style="${tdBase}">Kelas / Fase</td><td style="${tdBase}">: ${esc(kelasFase)}</td></tr>
      <tr><td style="${tdBase}">Mata Pelajaran</td><td style="${tdBase}">: ${esc(meta.mapel || "-")}</td></tr>
      <tr><td style="${tdBase}">Aspek IPAS</td><td style="${tdBase}">: ${esc(meta.aspekIpas || id.aspek_ipas || "-")}</td></tr>
      <tr><td style="${tdBase}">Tema/Projek${meta.kodeTP ? ` (${esc(meta.kodeTP)})` : ""}</td><td style="${tdBase}">: ${esc(judulTema)}</td></tr>
      <tr><td style="${tdBase}">Prediksi Alokasi Waktu</td><td style="${tdBase}">: ${esc(alokasiDisplay)}</td></tr>
    </tbody>
  </table>

  <table style="${tblStyle}">
    <colgroup><col style="width:18%;" /><col style="width:41%;" /><col style="width:41%;" /></colgroup>
    <tbody>
      <tr><td rowspan="7" style="${tdLabel}">Identifikasi</td><td colspan="2" style="${tdBase}"><strong>Peserta Didik:</strong><br />${formatText(ident.peserta_didik)}</td></tr>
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
      <tr><td rowspan="8" style="${tdLabel}">Desain Pembelajaran</td><td style="${tdBase}"><strong>Capaian Pembelajaran:</strong><br />${formatText(cpText)}</td></tr>
      <tr><td style="${tdBase}"><strong>Lintas Disiplin Ilmu:</strong><br />${formatText(desain.lintas_disiplin_ilmu)}</td></tr>
      <tr><td style="${tdBase}"><strong>Tujuan Pembelajaran:</strong>${renderOrderedList(tujuanList)}</td></tr>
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
      <tr><td rowspan="8" style="${tdLabel}">Pengalaman Belajar</td><td colspan="3" style="${tdSubBar}">AWAL</td></tr>
      <tr>
        <td style="${tdBase}"><em>(Prinsip: ${esc(pb?.awal?.prinsip || "berkesadaran, bermakna, menggembirakan")})</em>${renderOrderedList(pb?.awal?.kegiatan)}</td>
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
        <td style="${tdBase}"><strong>Memahami</strong> <em>(Prinsip: ${esc(inti?.memahami?.prinsip || "berkesadaran, bermakna")})</em>${renderOrderedList(inti?.memahami?.kegiatan)}</td>
        <td style="${tdBase} text-align:center;">${formatMenit(inti?.memahami?.menit)}</td>
        <td style="${tdBase} text-align:center;">mnt</td>
      </tr>
      <tr>
        <td style="${tdBase}"><strong>Mengaplikasi</strong> <em>(Prinsip: ${esc(inti?.mengaplikasi?.prinsip || "bermakna, menggembirakan")})</em>${renderOrderedList(inti?.mengaplikasi?.kegiatan)}</td>
        <td style="${tdBase} text-align:center;">${formatMenit(inti?.mengaplikasi?.menit)}</td>
        <td style="${tdBase} text-align:center;">mnt</td>
      </tr>
      <tr>
        <td style="${tdBase}"><strong>Merefleksi</strong> <em>(Prinsip: ${esc(inti?.merefleksi?.prinsip || "berkesadaran, bermakna")})</em>${renderOrderedList(inti?.merefleksi?.kegiatan)}</td>
        <td style="${tdBase} text-align:center;">${formatMenit(inti?.merefleksi?.menit)}</td>
        <td style="${tdBase} text-align:center;">mnt</td>
      </tr>
      <tr><td colspan="3" style="${tdSubBar}">PENUTUP</td></tr>
      <tr>
        <td style="${tdBase}"><em>(Prinsip: ${esc(pb?.penutup?.prinsip || "berkesadaran, bermakna, menggembirakan")})</em>${renderOrderedList(pb?.penutup?.kegiatan)}</td>
        <td style="${tdBase} text-align:center;">${formatMenit(pb?.penutup?.menit)}</td>
        <td style="${tdBase} text-align:center;">mnt</td>
      </tr>
    </tbody>
  </table>

  <table style="${tblStyle}">
    <colgroup><col style="width:18%;" /><col style="width:82%;" /></colgroup>
    <tbody>
      <tr><td rowspan="3" style="${tdLabel}">Asesmen Pembelajaran</td><td style="${tdBase}"><strong>Asesmen pada Awal Pembelajaran:</strong><br />${formatText(ases.awal)}</td></tr>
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
            (r) => `<tr>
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

// =============================================================================
// TEMPLATE TERKUNCI 2: PROTA & PROMES (MENDUKUNG daftarTP ARRAY & daftarATP TEKS)
// =============================================================================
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

function normalizeInputTPs(daftarTP, daftarATP, defaultJp) {
  let rawArr = null;
  if (Array.isArray(daftarTP) && daftarTP.length) {
    rawArr = daftarTP;
  } else if (typeof daftarTP === "string" && daftarTP.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(daftarTP);
      if (Array.isArray(parsed) && parsed.length) rawArr = parsed;
    } catch {
      rawArr = null;
    }
  }

  if (rawArr) {
    return rawArr.map((t, i) => ({
      id: t.id ?? null,
      kode_tp: String(t.kode_tp || t.kodeTP || `TP-${String(i + 1).padStart(2, "0")}`).trim(),
      semester: String(t.semester || "").toLowerCase() === "genap" ? "Genap" : "Ganjil",
      elemen: String(t.elemen || "-").trim(),
      tujuan_pembelajaran: String(t.tujuan_pembelajaran || t.tujuanPembelajaran || t.tp || "-").trim(),
      topik_materi: String(t.topik_materi || t.topikMateri || t.materi || "-").trim(),
      alokasi_jp: Math.max(1, Number(t.alokasi_jp ?? t.alokasiJP ?? defaultJp) || 4),
    }));
  }

  if (typeof daftarTP === "string" && daftarTP.trim()) {
    const parsedFromTP = parseDaftarATP(daftarTP, defaultJp);
    if (parsedFromTP.length) return parsedFromTP;
  }

  return parseDaftarATP(daftarATP, defaultJp);
}

function normalizeMonths(rawMonths, defaults) {
  return defaults.map((def, idx) => {
    const found = Array.isArray(rawMonths)
      ? rawMonths.find((m) =>
          String(m?.nama || "").toLowerCase().startsWith(def.nama.toLowerCase().slice(0, 3))
        ) || rawMonths[idx]
      : null;

    const jumlahPekanRaw = Number(found?.jumlah_pekan);
    const jumlah_pekan = jumlahPekanRaw === 5 ? 5 : jumlahPekanRaw === 4 ? 4 : def.jumlah_pekan;
    const rawNonEff = Array.isArray(found?.pekan_tidak_efektif)
      ? found.pekan_tidak_efektif
      : def.pekan_tidak_efektif;

    const pekan_tidak_efektif = [
      ...new Set(
        rawNonEff
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= jumlah_pekan)
      ),
    ].sort((a, b) => a - b);

    return {
      nama: def.nama,
      jumlah_pekan,
      pekan_tidak_efektif,
      keterangan: String(found?.keterangan ?? def.keterangan ?? "").trim(),
    };
  });
}

function buildSemesterSchedule(tpItems, months, jpPerMinggu, jpPerPertemuan) {
  const jpMinggu = Math.max(1, Number(jpPerMinggu) || 2);
  const jpPert = Math.max(1, Number(jpPerPertemuan) || jpMinggu);
  const totalPekan = months.reduce((s, m) => s + m.jumlah_pekan, 0);

  const effectiveSlots = [];
  months.forEach((m, mIdx) => {
    const nonEffSet = new Set(m.pekan_tidak_efektif);
    for (let w = 1; w <= m.jumlah_pekan; w++) {
      if (!nonEffSet.has(w)) effectiveSlots.push({ mIdx, weekNum: w, bulan: m.nama });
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
      while (sumWeeks > pekanEfektif) {
        let cutIdx = -1;
        let maxW = 1;
        for (let i = weeksArr.length - 1; i >= 0; i--) {
          if (weeksArr[i] > maxW) {
            maxW = weeksArr[i];
            cutIdx = i;
          }
        }
        if (cutIdx === -1) break;
        weeksArr[cutIdx] -= 1;
        sumWeeks -= 1;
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
    const distribusi = [];
    let need = tp.final_jp;
    while (need > 0 && slotIdx < effectiveSlots.length) {
      const take = Math.min(need, remaining[slotIdx]);
      if (take > 0) {
        const slot = effectiveSlots[slotIdx];
        grid[slot.mIdx][slot.weekNum] = (grid[slot.mIdx][slot.weekNum] || 0) + take;
        distribusi.push({ bulan: slot.bulan, minggu: slot.weekNum, jp: take });
        need -= take;
        remaining[slotIdx] -= take;
        terjadwal += take;
      }
      if (remaining[slotIdx] <= 0) slotIdx++;
    }
    return {
      ...tp,
      pertemuan: Math.max(1, Math.ceil(tp.final_jp / jpPert)),
      grid,
      distribusi,
    };
  });

  const nonEffNotes = months
    .filter((m) => m.pekan_tidak_efektif.length > 0 && m.keterangan)
    .map((m) => `${m.nama} mgg ${m.pekan_tidak_efektif.join(",")}: ${m.keterangan}`)
    .join("; ");

  return { months, totalPekan, pekanEfektif, pekanTidakEfektif, kapasitasKBM, kebutuhanAwal, terjadwal, tps: scheduledTPs, nonEffNotes };
}

function buildProsemMap(ganjilSched, genapSched, showGanjil, showGenap) {
  const byKodeTP = {};
  const addItems = (sched, semLabel) => {
    sched.tps.forEach((tp) => {
      byKodeTP[tp.kode_tp] = {
        kode_tp: tp.kode_tp,
        semester: semLabel,
        awal_jp: tp.awal_jp,
        final_jp: tp.final_jp,
        selisih_jp: tp.selisih_jp,
        pertemuan: tp.pertemuan,
        distribusi: tp.distribusi,
      };
    });
  };
  if (showGanjil) addItems(ganjilSched, "Ganjil");
  if (showGenap) addItems(genapSched, "Genap");

  const pack = (s) => ({
    totalPekan: s.totalPekan,
    pekanEfektif: s.pekanEfektif,
    pekanTidakEfektif: s.pekanTidakEfektif,
    kapasitasKBM: s.kapasitasKBM,
    kebutuhanAwal: s.kebutuhanAwal,
    terjadwal: s.terjadwal,
    months: s.months,
  });

  return {
    ganjil: showGanjil ? pack(ganjilSched) : null,
    genap: showGenap ? pack(genapSched) : null,
    byKodeTP,
  };
}

function renderPromesMatrixBlock(sectionTitle, sched, jpMinggu) {
  const thStyle =
    "border:1px solid #64748b; background-color:#e2e8f0; color:#0f172a; font-weight:bold; text-align:center; vertical-align:middle; padding:3px 2px; font-size:7.5pt;";
  const tdStyle =
    "border:1px solid #94a3b8; vertical-align:middle; padding:4px 3px; font-size:7.8pt; color:#0f172a;";
  const weekWidth = (64 / Math.max(1, sched.totalPekan)).toFixed(2);

  const monthHeaders = sched.months
    .map(
      (m) =>
        `<th colspan="${m.jumlah_pekan}" style="${thStyle} width:${(Number(weekWidth) * m.jumlah_pekan).toFixed(2)}%;">${esc(m.nama)}</th>`
    )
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
          // Escape seluruh nilai teks TP/elemen/materi agar bebas XSS dan tag rusak
          const labelMateri =
            tp.elemen && tp.elemen !== "-" && tp.topik_materi && tp.topik_materi !== "-"
              ? `${esc(tp.elemen)} &mdash; ${esc(tp.topik_materi)}`
              : tp.topik_materi && tp.topik_materi !== "-"
              ? esc(tp.topik_materi)
              : esc(tp.tujuan_pembelajaran);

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

          return `<tr>
          <td style="${tdStyle} text-align:center; width:3%;">${idx + 1}</td>
          <td style="${tdStyle} text-align:left; vertical-align:top; width:26.5%; padding:4px 5px; line-height:1.3;"><strong>[${esc(tp.kode_tp)}]</strong> ${labelMateri}</td>
          <td style="${tdStyle} text-align:center; font-weight:bold; width:6.5%;">${tp.final_jp} JP</td>
          ${weekCells}
        </tr>`;
        })
        .join("")
    : `<tr><td colspan="${3 + sched.totalPekan}" style="${tdStyle} text-align:center; padding:10px; color:#64748b;">Belum ada Tujuan Pembelajaran untuk semester ini.</td></tr>`;

  return `<div style="margin-top:14px;">
    <h4 style="margin:0 0 3px 0; font-family:'Times New Roman',serif; font-size:10.5pt; font-weight:bold; text-transform:uppercase; color:#0f172a;">${esc(sectionTitle)}</h4>
    <p style="margin:0 0 6px 0; font-family:'Times New Roman',serif; font-size:8.5pt; color:#334155; text-align:center;">
      Total Pekan: <strong>${sched.totalPekan} mgg</strong> |
      Pekan Efektif: <strong>${sched.pekanEfektif} mgg</strong> |
      Pekan Tidak Efektif: <strong>${sched.pekanTidakEfektif} mgg</strong> |
      Kapasitas KBM: <strong>${sched.kapasitasKBM} JP</strong> (${sched.pekanEfektif} &times; ${jpMinggu} JP) |
      Kebutuhan TP Awal: <strong>${sched.kebutuhanAwal} JP</strong> |
      Terjadwal: <strong>${sched.terjadwal} JP</strong>
    </p>
    <table style="width:100%; border-collapse:collapse; table-layout:fixed; margin:0 0 4px 0; font-family:'Times New Roman',serif;">
      <thead>
        <tr>
          <th rowspan="2" style="${thStyle} width:3%;">No</th>
          <th rowspan="2" style="${thStyle} width:26.5%;">Tujuan Pembelajaran / Materi &amp; Kegiatan</th>
          <th rowspan="2" style="${thStyle} width:6.5%;">Alokasi</th>
          ${monthHeaders}
        </tr>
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
  const jpPert = Math.max(1, Number(meta.jpPerPertemuan) || jpMinggu);
  const unitPert = jpPert !== jpMinggu ? "pert" : "mgg";

  const protaTPs = [
    ...(showGanjil ? ganjilSched.tps.map((t) => ({ ...t, semester: "Ganjil" })) : []),
    ...(showGenap ? genapSched.tps.map((t) => ({ ...t, semester: "Genap" })) : []),
  ];

  const totalProtaJP = protaTPs.reduce((s, t) => s + t.final_jp, 0);
  const totalProtaPert = protaTPs.reduce((s, t) => s + t.pertemuan, 0);

  const thProta =
    "border:1px solid #64748b; background-color:#e2e8f0; color:#0f172a; font-weight:bold; text-align:center; vertical-align:middle; padding:5px 4px; font-size:8.5pt;";
  const tdProta =
    "border:1px solid #94a3b8; vertical-align:top; padding:5px 6px; font-size:8.5pt; color:#0f172a; line-height:1.35;";

  const protaRows = protaTPs.length
    ? protaTPs
        .map(
          (tp, idx) => `<tr>
        <td style="${tdProta} text-align:center; width:4%;">${idx + 1}</td>
        <td style="${tdProta} text-align:center; width:8.5%;">${esc(tp.semester)}</td>
        <td style="${tdProta} text-align:left; width:42.5%;"><strong>[${esc(tp.kode_tp)}]</strong> ${esc(tp.tujuan_pembelajaran)}</td>
        <td style="${tdProta} text-align:left; width:26%;">${esc(tp.topik_materi)}</td>
        <td style="${tdProta} text-align:center; width:10%;"><strong>${tp.final_jp} JP</strong>${tp.selisih_jp < 0 ? `<br /><span style="font-size:7pt; color:#0284c7;">${tp.selisih_jp} JP (awal ${tp.awal_jp} JP)</span>` : ""}</td>
        <td style="${tdProta} text-align:center; width:9%;">${tp.pertemuan} ${unitPert}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="6" style="${tdProta} text-align:center; padding:10px; color:#64748b;">Belum ada Tujuan Pembelajaran untuk ditampilkan.</td></tr>`;

  const promesBlocks = [];
  if (showGanjil) {
    promesBlocks.push(renderPromesMatrixBlock("II. PROGRAM SEMESTER (PROMES) — SEMESTER GANJIL (JULI – DESEMBER)", ganjilSched, jpMinggu));
  }
  if (showGenap) {
    const nomorPromes = showGanjil ? "III" : "II";
    promesBlocks.push(renderPromesMatrixBlock(`${nomorPromes}. PROGRAM SEMESTER (PROMES) — SEMESTER GENAP (JANUARI – JUNI)`, genapSched, jpMinggu));
  }

  return `<div class="prota-promes-locked-doc" style="font-family:'Times New Roman',serif; color:#0f172a;">
  <div style="text-align:center; margin-bottom:10px;">
    <h3 style="margin:0 0 3px 0; font-size:12.5pt; font-weight:bold; text-transform:uppercase; color:#0f172a;">PROGRAM TAHUNAN &amp; PROGRAM SEMESTER</h3>
    <p style="margin:0; font-size:9pt; color:#1e293b;">
      Mata Pelajaran: <strong>${esc(meta.mapel || "-")}</strong> |
      Fase/Kelas: <strong>${esc(meta.fase || "-")} / ${esc(meta.kelas || "-")}</strong> |
      Alokasi: <strong>${jpMinggu} JP/minggu</strong>${jpPert !== jpMinggu ? ` (${jpPert} JP/pertemuan)` : ""} |
      TA <strong>${esc(meta.tahunAjaran || "2026/2027")}</strong>
    </p>
  </div>
  <h4 style="margin:8px 0 5px 0; font-size:10.5pt; font-weight:bold; text-transform:uppercase; color:#0f172a;">I. PROGRAM TAHUNAN (PROTA)</h4>
  <table style="width:100%; border-collapse:collapse; table-layout:fixed; margin:0 0 10px 0; font-family:'Times New Roman',serif;">
    <colgroup><col style="width:4%;" /><col style="width:8.5%;" /><col style="width:42.5%;" /><col style="width:26%;" /><col style="width:10%;" /><col style="width:9%;" /></colgroup>
    <thead>
      <tr>
        <th style="${thProta} width:4%;">No</th><th style="${thProta} width:8.5%;">Semester</th>
        <th style="${thProta} width:42.5%;">Kode &amp; Tujuan Pembelajaran (TP)</th><th style="${thProta} width:26%;">Materi Pokok</th>
        <th style="${thProta} width:10%;">Alokasi (JP)</th><th style="${thProta} width:9%;">Pertemuan</th>
      </tr>
    </thead>
    <tbody>
      ${protaRows}
      <tr>
        <td colspan="4" style="${tdProta} text-align:right; font-weight:bold; background-color:#f8fafc;">Total Alokasi Waktu</td>
        <td style="${tdProta} text-align:center; font-weight:bold; background-color:#f8fafc;">${totalProtaJP} JP</td>
        <td style="${tdProta} text-align:center; font-weight:bold; background-color:#f8fafc;">${totalProtaPert} ${unitPert}</td>
      </tr>
    </tbody>
  </table>
  ${promesBlocks.join("\n")}
</div>`.trim();
}

// =============================================================================
// TEMPLATE TERKUNCI 3: ASESMEN (PG, BENAR/SALAH, URAIAN + EXAMVIEW TXT)
// =============================================================================
function renderAsesmenTemplate(parsed, meta) {
  const letters = ["A", "B", "C", "D", "E"];
  const pgList = (Array.isArray(parsed?.pilihan_ganda) ? parsed.pilihan_ganda : []).map((s, idx) => ({
    no: idx + 1,
    kode_tp: String(s.kode_tp || meta.cakupanTP || "").trim(),
    level: String(s.level || "").trim(),
    pertanyaan: String(s.pertanyaan || "").trim(),
    opsi: (Array.isArray(s.opsi) ? s.opsi : []).slice(0, 5).map(cleanOptionText),
    kunci: cleanAnswerKey(s.kunci, "PG"),
    pembahasan: String(s.pembahasan || "").trim(),
  }));

  const bsList = (Array.isArray(parsed?.benar_salah) ? parsed.benar_salah : []).map((s, idx) => ({
    no: idx + 1,
    kode_tp: String(s.kode_tp || meta.cakupanTP || "").trim(),
    level: String(s.level || "").trim(),
    pernyataan: String(s.pernyataan || s.pertanyaan || "").trim(),
    kunci: cleanAnswerKey(s.kunci, "BENAR_SALAH"),
    pembahasan: String(s.pembahasan || "").trim(),
  }));

  const uraianList = (Array.isArray(parsed?.uraian) ? parsed.uraian : []).map((s, idx) => ({
    no: idx + 1,
    kode_tp: String(s.kode_tp || meta.cakupanTP || "").trim(),
    level: String(s.level || "").trim(),
    pertanyaan: String(s.pertanyaan || "").trim(),
    kunci: cleanAnswerKey(s.kunci || s.rubrik_jawaban, "URAIAN"),
    skor: Number(s.skor) || 10,
  }));

  const kisiList = Array.isArray(parsed?.kisi_kisi) ? parsed.kisi_kisi : [];

  const examLines = [];
  let examNo = 1;
  pgList.forEach((s) => {
    examLines.push(`${examNo}. ${normalizeExamLine(s.pertanyaan)}`);
    s.opsi.forEach((op, oi) => examLines.push(`${letters[oi]}. ${normalizeExamLine(op)}`));
    if (s.kunci) examLines.push(`ANS: ${s.kunci}`);
    examLines.push("");
    examNo++;
  });
  bsList.forEach((s) => {
    examLines.push(`${examNo}. ${normalizeExamLine(s.pernyataan)}`);
    examLines.push("A. Benar");
    examLines.push("B. Salah");
    if (s.kunci) examLines.push(`ANS: ${s.kunci}`);
    examLines.push("");
    examNo++;
  });
  const examViewText = examLines.join("\n").trim();

  const tblStyle = "width:100%; border-collapse:collapse; margin:8px 0; font-family:Arial,sans-serif; font-size:10.5pt; color:#000;";
  const thStyle = "border:1px solid #334155; padding:6px; background:#e2e8f0; text-align:center; font-weight:bold;";
  const tdStyle = "border:1px solid #64748b; padding:6px; vertical-align:top;";

  const romans = ["I", "II", "III", "IV", "V"];
  let rIdx = 0;
  const nextRoman = () => romans[rIdx++] || String(rIdx);
  const sections = [];

  if (kisiList.length) {
    sections.push(`<h4 style="margin:12px 0 6px 0; font-size:11pt; text-transform:uppercase;">${nextRoman()}. Kisi-Kisi Singkat</h4>
    <table style="${tblStyle}">
      <thead><tr><th style="${thStyle} width:6%;">No</th><th style="${thStyle} width:16%;">Kode TP</th><th style="${thStyle} width:48%;">Indikator Soal</th><th style="${thStyle} width:15%;">Bentuk</th><th style="${thStyle} width:15%;">Level</th></tr></thead>
      <tbody>${kisiList
        .map(
          (k, i) => `<tr><td style="${tdStyle} text-align:center;">${i + 1}</td><td style="${tdStyle} text-align:center;">${esc(k.kode_tp || "-")}</td><td style="${tdStyle}">${formatText(k.indikator)}</td><td style="${tdStyle} text-align:center;">${esc(k.bentuk || "-")}</td><td style="${tdStyle} text-align:center;">${esc(k.level || "-")}</td></tr>`
        )
        .join("")}</tbody>
    </table>`);
  }

  if (pgList.length) {
    sections.push(`<h4 style="margin:14px 0 6px 0; font-size:11pt; text-transform:uppercase;">${nextRoman()}. Soal Pilihan Ganda</h4>
    <ol style="margin:0 0 8px 18px; padding:0;">${pgList
      .map(
        (s) => `<li style="margin-bottom:10px;"><div>${formatText(s.pertanyaan)}</div><ol type="A" style="margin:4px 0 0 18px; padding:0;">${s.opsi
          .map((op) => `<li style="margin-bottom:2px;">${esc(op)}</li>`)
          .join("")}</ol></li>`
      )
      .join("")}</ol>`);
  }

  if (bsList.length) {
    sections.push(`<h4 style="margin:14px 0 6px 0; font-size:11pt; text-transform:uppercase;">${nextRoman()}. Soal Benar / Salah</h4>
    <table style="${tblStyle}">
      <thead><tr><th style="${thStyle} width:7%;">No</th><th style="${thStyle} width:71%;">Pernyataan</th><th style="${thStyle} width:11%;">Benar</th><th style="${thStyle} width:11%;">Salah</th></tr></thead>
      <tbody>${bsList
        .map(
          (s) => `<tr><td style="${tdStyle} text-align:center;">${s.no}</td><td style="${tdStyle}">${formatText(s.pernyataan)}</td><td style="${tdStyle} text-align:center;">&#9744;</td><td style="${tdStyle} text-align:center;">&#9744;</td></tr>`
        )
        .join("")}</tbody>
    </table>`);
  }

  if (uraianList.length) {
    sections.push(`<h4 style="margin:14px 0 6px 0; font-size:11pt; text-transform:uppercase;">${nextRoman()}. Soal Uraian</h4>
    <ol style="margin:0 0 8px 18px; padding:0;">${uraianList
      .map((s) => `<li style="margin-bottom:10px;">${formatText(s.pertanyaan)} <em>(Skor maks: ${s.skor})</em></li>`)
      .join("")}</ol>`);
  }

  const kunciRows = [];
  pgList.forEach((s) =>
    kunciRows.push(`<tr><td style="${tdStyle} text-align:center;">PG ${s.no}</td><td style="${tdStyle} text-align:center; font-weight:bold;">${esc(s.kunci || "-")}</td><td style="${tdStyle}">${formatText(s.pembahasan)}</td></tr>`)
  );
  bsList.forEach((s) => {
    const labelBS = s.kunci === "A" ? "Benar (A)" : s.kunci === "B" ? "Salah (B)" : "-";
    kunciRows.push(`<tr><td style="${tdStyle} text-align:center;">BS ${s.no}</td><td style="${tdStyle} text-align:center; font-weight:bold;">${esc(labelBS)}</td><td style="${tdStyle}">${formatText(s.pembahasan)}</td></tr>`);
  });
  uraianList.forEach((s) =>
    kunciRows.push(`<tr><td style="${tdStyle} text-align:center;">Uraian ${s.no}</td><td style="${tdStyle} text-align:center;">Skor ${s.skor}</td><td style="${tdStyle}">${formatText(s.kunci)}</td></tr>`)
  );

  if (kunciRows.length) {
    sections.push(`<h4 style="margin:16px 0 6px 0; font-size:11pt; text-transform:uppercase;">${nextRoman()}. Kunci Jawaban &amp; Pedoman Penskoran</h4>
    <table style="${tblStyle}">
      <thead><tr><th style="${thStyle} width:16%;">Nomor</th><th style="${thStyle} width:18%;">Kunci / Bobot</th><th style="${thStyle} width:66%;">Pembahasan / Rubrik Jawaban</th></tr></thead>
      <tbody>${kunciRows.join("")}</tbody>
    </table>`);
  }

  const html = `<div class="asesmen-locked-doc" style="font-family:Arial,sans-serif; color:#000; font-size:10.5pt; line-height:1.45;">
  <div style="text-align:center; margin-bottom:12px;">
    <h3 style="margin:0 0 2px 0; font-size:13.5pt; font-weight:bold; text-transform:uppercase;">${esc(parsed?.judul || meta.jenisAsesmen || "INSTRUMEN ASESMEN PEMBELAJARAN")}</h3>
    <p style="margin:0; font-size:10pt;">
      Mata Pelajaran: <strong>${esc(meta.mapel || "-")}</strong> |
      Kelas/Fase: <strong>${esc([meta.kelas, meta.fase].filter(Boolean).join(" / ") || "-")}</strong> |
      Semester: <strong>${esc(meta.semester || "-")}</strong> |
      TA: <strong>${esc(meta.tahunAjaran || "2026/2027")}</strong>
    </p>
  </div>
  ${sections.join("\n")}
  ${examViewText ? `<pre class="examview-hidden-raw" style="display:none; mso-hide:all;">${esc(examViewText)}</pre>` : ""}
</div>`.trim();

  return { html, examViewText, soalItems: { pilihan_ganda: pgList, benar_salah: bsList, uraian: uraianList } };
}

// =============================================================================
// HANDLER UTAMA CLOUDFLARE PAGES FUNCTION
// =============================================================================
export async function onRequestPost(context) {
  try {
    const apiKey = context.env.GEMINI_API_KEY;
    if (!apiKey) {
      return jsonResponse({ error: "GEMINI_API_KEY belum dipasang di pengaturan Cloudflare Pages." }, 500);
    }

    let body;
    try {
      body = await context.request.json();
    } catch {
      return jsonResponse({ error: "Payload request bukan JSON yang valid." }, 400);
    }

    // Sinkronisasi seluruh alias nama field dari berbagai versi frontend
    const jenis = String(body.jenis || body.jenisDokumen || "").trim();
    const mapel = String(body.mapel || body.mataPelajaran || body.namaMapel || "").trim();
    const kelas = String(body.kelas || "").trim();
    const fase = String(body.fase || "").trim();
    const semester = String(body.semester || "").trim();
    const tahunAjaran = String(body.tahunAjaran || body.tahun_ajaran || body.tahunPelajaran || "2026/2027").trim();
    const jpPerMinggu = Number(body.jpPerMinggu || body.jp_per_minggu || body.jpMinggu) || 0;
    const jpPerPertemuan = Number(body.jpPerPertemuan || body.jp_per_pertemuan) || jpPerMinggu || 0;

    const namaPenyusun = String(body.namaPenyusun || body.namaGuru || body.nama_guru || "").trim();
    const nipGuru = String(body.nipGuru || body.nip_guru || "").trim();
    const satuanPendidikan = String(body.satuanPendidikan || body.namaSekolah || body.sekolah || body.nama_sekolah || "").trim();
    const kepalaSekolah = String(body.kepalaSekolah || body.namaKepsek || body.nama_kepsek || "").trim();
    const nipKepsek = String(body.nipKepsek || body.nip_kepsek || "").trim();
    const wakaKurikulum = String(body.wakaKurikulum || body.namaWaka || body.nama_waka || "").trim();
    const nipWaka = String(body.nipWaka || body.nip_waka || "").trim();
    const kotaTanggal = String(body.kotaTanggal || body.kota_tanggal || "").trim();

    const bidangKeahlian = String(body.bidangKeahlian || "").trim();
    const programKeahlian = String(body.programKeahlian || "").trim();
    const konsentrasiKeahlian = String(body.konsentrasiKeahlian || "").trim();
    const aspekIpas = String(body.aspekIpas || "").trim();

    const referensiCP = String(body.referensiCP || body.cp || body.isiCP || "").trim();
    const topik = String(body.topik || body.judulTopik || body.topikMateri || "").trim();
    const temaProjek = String(body.temaProjek || body.tema_projek || "").trim();
    const detail = String(body.detail || body.catatanKonteks || body.catatan || "").trim();
    const jumlahTP = body.jumlahTP || body.jumlah_tp || "";

    const jadwalTeks = String(body.jadwalTeks || "").trim();
    const kaldikTeks = String(body.kaldikTeks || "").trim();
    const rpeTeks = String(body.rpeTeks || "").trim();

    const kodeTP = String(body.kodeTP || body.kode_tp || "").trim();
    const elemen = String(body.elemen || "").trim();
    const cpElemen = String(body.cpElemen || body.capaianPembelajaran || "").trim();
    const tujuanPembelajaran = String(body.tujuanPembelajaran || body.tujuan_pembelajaran || "").trim();
    const strategiModel = String(body.strategiModel || body.modelPembelajaran || "").trim();
    const metodePembelajaran = String(body.metodePembelajaran || "").trim();
    const dimensiDPL = body.dimensiDPL || body.dimensi_dpl || [];

    const totalJpTp = body.totalJpTp || body.alokasiJPTP || body.alokasi_jp || "";
    const jumlahPertemuan = body.jumlahPertemuan || body.jumlah_pertemuan || "";
    const menitPerJP = Number(body.menitPerJP || body.menit_per_jp) || 45;
    const rincianPertemuanTeks = String(body.rincianPertemuanTeks || body.rincian_pertemuan || "").trim();
    const alokasiWaktu = buildAlokasiWaktuLabel({
      alokasiWaktu: body.alokasiWaktu,
      jumlahPertemuan,
      totalJpTp,
      menitPerJP,
      jpPerMinggu,
    });

    const cakupanProta = String(body.cakupanProta || "").trim();
    const daftarTP = body.daftarTP;
    const daftarATP = body.daftarATP;

    const referensiRPP = formatPayloadValue(body.referensiRPP || body.rppKonteks);
    const jenisAsesmen = String(body.jenisAsesmen || body.bentukAsesmen || "Asesmen Sumatif / Latihan Soal").trim();
    const jenisAsesmenLower = jenisAsesmen.toLowerCase();
    const jumlahSoalRaw = Number(body.jumlahSoal ?? body.jumlah_soal);
    const hasExplicitCounts =
      body.jumlahPG !== undefined ||
      body.jumlah_pg !== undefined ||
      body.jumlahBS !== undefined ||
      body.jumlah_bs !== undefined ||
      body.jumlahBenarSalah !== undefined ||
      body.jumlahUraian !== undefined ||
      body.jumlah_uraian !== undefined;

    let jumlahPG = 5;
    let jumlahBS = 0;
    let jumlahUraian = 2;
    if (hasExplicitCounts) {
      jumlahPG = Math.max(0, Number(body.jumlahPG ?? body.jumlah_pg) || 0);
      jumlahBS = Math.max(0, Number(body.jumlahBS ?? body.jumlah_bs ?? body.jumlahBenarSalah) || 0);
      jumlahUraian = Math.max(0, Number(body.jumlahUraian ?? body.jumlah_uraian) || 0);
    } else if (Number.isFinite(jumlahSoalRaw) && jumlahSoalRaw > 0) {
      if (jenisAsesmenLower.includes("benar") && jenisAsesmenLower.includes("salah")) {
        jumlahPG = 0; jumlahBS = jumlahSoalRaw; jumlahUraian = 0;
      } else if (jenisAsesmenLower.includes("uraian") || jenisAsesmenLower.includes("essay")) {
        jumlahPG = 0; jumlahBS = 0; jumlahUraian = jumlahSoalRaw;
      } else {
        jumlahPG = jumlahSoalRaw; jumlahBS = 0; jumlahUraian = 0;
      }
    }

    const tingkatKesulitan = String(body.tingkatKesulitan || body.levelKesulitan || "Campuran (LOTs & HOTs proporsional)").trim();
    const cakupanTP = String(body.cakupanTP || kodeTP || "").trim();

    const ringkasanNilai = formatPayloadValue(body.ringkasanNilai || body.ringkasan_nilai);
    const kktpNilai = Number(body.kktpNilai ?? body.kktp_nilai ?? body.kktp) || 75;

    // Normalisasi jenis: case-insensitive + underscore/strip -> spasi
    const jenisNorm = jenis.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

    const isATP = jenisNorm === "atp" || jenisNorm === "alur tujuan pembelajaran";
    const isAnalisisNilai = jenisNorm.includes("analisis nilai") || jenisNorm.includes("evaluasi nilai");
    const isProtaPromes = jenisNorm.includes("prota") || jenisNorm.includes("promes");
    const isPPM = ["rpp", "modul ajar", "ppm", "perencanaan pembelajaran mendalam"].some((k) => jenisNorm.includes(k));
    const isLKPD = jenisNorm.includes("lkpd");
    const isAsesmen = jenisNorm.includes("asesmen") || jenisNorm.includes("bank soal") || jenisNorm === "soal";
    const isRPE = jenisNorm === "rpe" || jenisNorm.includes("pekan efektif");

    // =========================================================================
    // MODE 1: ANALISIS CP -> ATP (ARRAY JSON)
    // =========================================================================
    if (isATP) {
      if (!referensiCP) {
        return jsonResponse({ error: "Dokumen CP untuk mata pelajaran ini masih kosong. Lengkapi dulu di Submenu 1." }, 400);
      }

      const targetJumlah = jumlahTP
        ? `Buat tepat ${jumlahTP} Tujuan Pembelajaran (TP).`
        : `Pecah seluruh ruang lingkup CP secara proporsional menjadi 6 sampai 12 Tujuan Pembelajaran (TP) yang menuntaskan 1 fase secara utuh (Semester Ganjil dan Genap).`;

      const promptATP = `Anda adalah pakar kurikulum nasional Indonesia (Kepka BSKAP No. 046/H/KR/2025 & Panduan Pembelajaran dan Asesmen).
Susun Alur Tujuan Pembelajaran (ATP) untuk:
- Mata Pelajaran: ${mapel || "-"}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Alokasi Waktu: ${jpPerMinggu || 2} JP per minggu
- Tema Terapan / Fokus Konteks per Elemen: ${topik || "Sesuaikan konteks lingkungan & kehidupan peserta didik"}
- Catatan Tambahan / Konteks Guru: ${detail || "-"}
${rpeTeks ? `- Referensi RPE / Kapasitas JP Efektif:\n${rpeTeks.slice(0, 4000)}` : ""}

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

      const { data, modelUsed } = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptATP }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 8192, responseMimeType: "application/json" },
      });

      const { text: rawText } = extractGeminiText(data, { expectJson: true });
      const parsed = extractJson(rawText, "[", "]");
      const items = Array.isArray(parsed)
        ? parsed
        : parsed?.items || parsed?.tp || parsed?.data || parsed?.alur_tujuan_pembelajaran || [];

      if (!Array.isArray(items) || items.length === 0) {
        throw new Error("Respons AI belum mengembalikan daftar TP. Silakan klik Proses ulang.");
      }
      return jsonResponse({ items, modelUsed });
    }

    // =========================================================================
    // MODE 2: ANALISIS NILAI & KETUNTASAN KKTP
    // =========================================================================
    if (isAnalisisNilai) {
      if (!ringkasanNilai) {
        return jsonResponse({ error: "Data ringkasanNilai masih kosong. Pastikan data nilai siswa sudah dimuat sebelum analisis." }, 400);
      }

      const promptAnalisis = `Anda adalah asisten evaluator pendidikan dan guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
Susun laporan **ANALISIS HASIL PENILAIAN & TINDAK LANJUT KKTP** dengan data berikut:
- Mata Pelajaran: ${mapel || "-"}
- Kelas / Fase: ${kelas || "-"} / ${fase || "-"}
- Semester / Tahun Ajaran: ${semester || "-"} / ${tahunAjaran}
- Kriteria Ketercapaian Tujuan Pembelajaran (KKTP): ${kktpNilai}
- Catatan Tambahan Guru: ${detail || "-"}

RINGKASAN DATA NILAI:
"""
${ringkasanNilai.slice(0, 18000)}
"""
${referensiCP ? `\nACUAN CP SINGKAT:\n"""\n${referensiCP.slice(0, 6000)}\n"""` : ""}

SUSUNAN WAJIB LAPORAN (FORMAT HTML RAPI):
1. Judul dokumen & identitas singkat (Mapel, Kelas/Fase, Semester, TA, Batas KKTP = ${kktpNilai}).
2. Tabel I: Ringkasan Statistik & Ketuntasan (Rata-rata, Nilai Tertinggi, Terendah, Jumlah/Persentase Tuntas vs Belum Tuntas sesuai data — JANGAN mengarang angka di luar data).
3. Analisis Capaian & Sebaran Kompetensi (kekuatan, area perlu penguatan, pola kesenjangan).
4. Rencana Program Remedial (strategi konkret untuk peserta didik belum mencapai KKTP ${kktpNilai}).
5. Rencana Program Pengayaan (tantangan mendalam untuk peserta didik tuntas/melampaui KKTP).
6. Rekomendasi Tindak Lanjut & Refleksi Guru untuk pertemuan berikutnya.

ATURAN FORMAT OUTPUT:
1. Tulis langsung isi dokumen dalam format HTML bersih menggunakan tag <h3>, <h4>, <p>, <ul>, <ol>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>.
2. JANGAN gunakan markdown seperti \`\`\`html, **, atau #.
3. Jangan membuat Kop Surat di bagian atas.`;

      const { data, modelUsed } = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptAnalisis }] }],
        generationConfig: { temperature: 0.25, maxOutputTokens: 8192 },
      });

      const { text: rawHtml, truncated } = extractGeminiText(data, { expectJson: false });
      let htmlResult = stripCodeFences(rawHtml, "html");
      if (truncated) {
        htmlResult += `<p style="color:#b45309;"><em>Catatan: Output AI mencapai batas panjang maksimal (MAX_TOKENS). Periksa kelengkapan bagian akhir dokumen.</em></p>`;
      }
      return jsonResponse({ result: htmlResult, modelUsed, truncated });
    }

    // =========================================================================
    // MODE 3: PROTA & PROMES (TERKUNCI + SINKRON prosemMap)
    // =========================================================================
    if (isProtaPromes) {
      const jpMinggu = Math.max(1, jpPerMinggu || jpPerPertemuan || 2);
      const jpPert = Math.max(1, jpPerPertemuan || jpMinggu);

      const scopeRef = (cakupanProta || semester || "").toLowerCase();
      const onlyGanjil = scopeRef.includes("ganjil") && !scopeRef.includes("genap");
      const onlyGenap = scopeRef.includes("genap") && !scopeRef.includes("ganjil");
      const showGanjil = !onlyGenap;
      const showGenap = !onlyGanjil;

      const parsedATP = normalizeInputTPs(daftarTP, daftarATP, jpMinggu);
      const needGenerateTP = parsedATP.length === 0;

      const combinedKalender = [
        kaldikTeks ? `Kaldik:\n${kaldikTeks.slice(0, 4500)}` : "",
        rpeTeks ? `Rincian Pekan Efektif (RPE):\n${rpeTeks.slice(0, 3500)}` : "",
      ].filter(Boolean).join("\n\n");

      const promptProta = `Anda adalah pakar kurikulum nasional Indonesia.
Petakan kalender pekan efektif untuk Program Tahunan (Prota) dan Program Semester (Promes):
- Mata Pelajaran: ${mapel || "-"}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran: ${tahunAjaran}
- Alokasi Waktu: ${jpMinggu} JP/minggu (${jpPert} JP/pertemuan)
- Referensi Kalender Pendidikan & RPE: ${
        combinedKalender ||
        "Gunakan kalender pendidikan standar Kemendikdasmen (Ganjil 25 pekan / 18 pekan efektif; Genap 25 pekan / 18 pekan efektif)."
      }
- Catatan Tambahan Guru: ${detail || "-"}
${
  needGenerateTP
    ? `\nDATA ATP BELUM ADA. Turunkan 6 sampai 8 Tujuan Pembelajaran (TP) terukur dari CP berikut (seimbang antara Semester Ganjil dan Genap):\n"""\n${referensiCP.slice(0, 15000)}\n"""`
    : `\nDaftar ATP sudah tersedia di sistem, jadi kosongkan "tp_list" ([]). Fokus memetakan bulan & pekan tidak efektif dari Kaldik/RPE.`
}

ATURAN WAJIB:
1. Ganjil berisi 6 bulan berurutan: Juli, Agustus, September, Oktober, November, Desember.
2. Genap berisi 6 bulan berurutan: Januari, Februari, Maret, April, Mei, Juni.
3. "jumlah_pekan" bernilai 4 atau 5 (standar 25 pekan per semester).
4. "pekan_tidak_efektif" berupa array nomor minggu libur / MPLS / STS / SAS / SAT / bagi rapor sesuai Kaldik/RPE.
5. Kembalikan HANYA objek JSON murni dengan struktur persis:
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
  "tp_list": ${
    needGenerateTP
      ? `[
    { "kode_tp": "TP-01", "semester": "Ganjil", "elemen": "Nama Elemen", "tujuan_pembelajaran": "Peserta didik mampu ...", "topik_materi": "Materi pokok...", "alokasi_jp": ${jpMinggu * 3} }
  ]`
      : "[]"
  }
}`;

      const { data, modelUsed } = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptProta }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 6144, responseMimeType: "application/json" },
      });

      const { text: rawText } = extractGeminiText(data, { expectJson: true });
      const parsed = extractJson(rawText, "{", "}");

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

      const ganjilSched = buildSemesterSchedule(finalTPList.filter((t) => t.semester !== "Genap"), ganjilMonths, jpMinggu, jpPert);
      const genapSched = buildSemesterSchedule(finalTPList.filter((t) => t.semester === "Genap"), genapMonths, jpMinggu, jpPert);

      const lockedProtaHtml = renderProtaPromesTemplate({
        meta: { mapel, kelas, fase, jpPerMinggu: jpMinggu, jpPerPertemuan: jpPert, tahunAjaran },
        ganjilSched, genapSched, showGanjil, showGenap,
      });

      const prosemMap = buildProsemMap(ganjilSched, genapSched, showGanjil, showGenap);
      return jsonResponse({ result: lockedProtaHtml, prosemMap, modelUsed });
    }

    // =========================================================================
    // MODE 4: RPP / MODUL_AJAR / PPM (FORMAT TERKUNCI M5.LK2)
    // =========================================================================
    if (isPPM) {
      const selectedDplPrompt = toList(dimensiDPL).join(", ");
      const promptPPM = `Anda adalah pakar kurikulum nasional Indonesia (Pembelajaran Mendalam / Deep Learning).
Isi konten Perencanaan Pembelajaran Mendalam (PPM) untuk:
- Mata Pelajaran: ${mapel || "-"}
- Satuan Pendidikan: ${satuanPendidikan || "-"}
- Nama Penyusun / Guru: ${namaPenyusun || "-"}
- Kelas / Fase: ${kelas || "-"} / ${fase || "-"}
- Topik / Tema / Projek: ${temaProjek || topik || "-"}
- Alokasi Waktu / JP: ${alokasiWaktu || (jpPerMinggu ? `${jpPerMinggu} JP/minggu` : "-")}
- Semester / Tahun Ajaran: ${semester || "-"} / ${tahunAjaran}
- Bidang / Program / Konsentrasi Keahlian (jika SMK): ${bidangKeahlian || "-"} / ${programKeahlian || "-"} / ${konsentrasiKeahlian || "-"}
- Aspek IPAS (jika mapel Projek IPAS): ${aspekIpas || "-"}
${kodeTP ? `- Kode TP: ${kodeTP}` : ""}
${elemen ? `- Elemen: ${elemen}` : ""}
${tujuanPembelajaran ? `- Tujuan Pembelajaran (Acuan Guru): ${tujuanPembelajaran}` : ""}
${strategiModel ? `- Model / Strategi Pembelajaran: ${strategiModel}` : ""}
${metodePembelajaran ? `- Metode Pembelajaran: ${metodePembelajaran}` : ""}
${selectedDplPrompt ? `- Dimensi Profil Lulusan Pilihan Guru (WAJIB DIPAKAI): ${selectedDplPrompt}` : ""}
${rincianPertemuanTeks ? `- Rincian Pertemuan dari Guru:\n${rincianPertemuanTeks.slice(0, 4000)}` : ""}
- Catatan Tambahan Guru: ${detail || "-"}
${cpElemen ? `\nCP ELEMEN TERKAIT:\n"""\n${cpElemen.slice(0, 6000)}\n"""` : ""}
${referensiCP ? `\nWAJIB MENGACU PADA CP BERIKUT:\n"""\n${referensiCP.slice(0, 16000)}\n"""` : ""}

ATURAN WAJIB:
1. Isi semua kunci JSON secara mendalam, operasional, dan konkret (JANGAN gunakan markdown seperti ** atau # di dalam nilai teks).
2. dimensi_profil_lulusan HANYA dipilih dari 8 opsi persis ini:
   ["Keimanan dan Ketakwaan kepada Tuhan YME", "Kewargaan", "Penalaran Kritis", "Kreativitas", "Kolaborasi", "Kemandirian", "Kesehatan", "Komunikasi"]
3. Pada pengalaman_belajar (awal, inti.memahami, inti.mengaplikasi, inti.merefleksi, penutup), tuliskan prinsip relevan (berkesadaran / bermakna / menggembirakan), cantumkan interaksi saling memuliakan, dan pastikan total angka "menit" konsisten dengan alokasi waktu.
4. Pada asesmen_pembelajaran, selaraskan dengan konsep assessment as/for/of learning.
5. Kembalikan HANYA objek JSON murni dengan struktur persis:
{
  "judul_tema_projek": "...",
  "identitas": { "bidang_keahlian": "-", "program_keahlian": "-", "konsentrasi_keahlian": "-", "aspek_ipas": "-", "tema_projek": "...", "prediksi_alokasi_waktu": "..." },
  "identifikasi": { "peserta_didik": "...", "materi_pelajaran": "...", "dimensi_profil_lulusan": ["Penalaran Kritis", "Kolaborasi", "Komunikasi"], "alasan_dpl": "..." },
  "desain_pembelajaran": { "capaian_pembelajaran": "...", "lintas_disiplin_ilmu": "...", "tujuan_pembelajaran": ["TP 1 ...", "TP 2 ..."], "topik_pembelajaran": "...", "praktik_pedagogis": "...", "kemitraan_pembelajaran": "...", "lingkungan_pembelajaran": "...", "pemanfaatan_digital": "..." },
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

      const { data, modelUsed } = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptPPM }] }],
        generationConfig: { temperature: 0.25, maxOutputTokens: 8192, responseMimeType: "application/json" },
      });

      const { text: rawText } = extractGeminiText(data, { expectJson: true });
      const ppmJson = extractJson(rawText, "{", "}");

      const lockedHtml = renderPPMTemplate(ppmJson, {
        mapel, kelas, fase, jpPerMinggu, topik, kodeTP, cpElemen, tujuanPembelajaran, dimensiDPL,
        namaPenyusun, nipGuru, satuanPendidikan, kepalaSekolah, nipKepsek, wakaKurikulum, nipWaka,
        bidangKeahlian, programKeahlian, konsentrasiKeahlian, aspekIpas, temaProjek, alokasiWaktu, kotaTanggal,
      });

      return jsonResponse({ result: lockedHtml, modelUsed });
    }

    // =========================================================================
    // MODE 5: LKPD
    // =========================================================================
    if (isLKPD) {
      const promptLKPD = `Anda adalah asisten kurikulum dan perancang pembelajaran mendalam Indonesia.
Buatkan **LEMBAR KERJA PESERTA DIDIK (LKPD)** siap cetak dengan rincian:
- Mata Pelajaran: ${mapel || "-"}
- Kelas / Fase: ${kelas || "-"} / ${fase || "-"}
- Semester / Tahun Ajaran: ${semester || "-"} / ${tahunAjaran}
- Satuan Pendidikan / Guru: ${satuanPendidikan || "-"} / ${namaPenyusun || "-"}
- Kode TP / Tujuan Pembelajaran: ${kodeTP || "-"} — ${tujuanPembelajaran || "-"}
- Topik / Materi Pokok: ${topik || "-"}
- Alokasi Waktu: ${alokasiWaktu || "-"}
- Catatan Tambahan Guru: ${detail || "-"}
${referensiRPP ? `\nREFERENSI MODUL AJAR / RPP:\n"""\n${referensiRPP.slice(0, 10000)}\n"""` : ""}
${referensiCP ? `\nACUAN CP:\n"""\n${referensiCP.slice(0, 10000)}\n"""` : ""}

SUSUNAN WAJIB LKPD (FORMAT HTML RAPI):
1. Judul LKPD & Tabel Identitas (Nama/Kelompok, Kelas, Hari/Tanggal, Mapel, Tujuan Pembelajaran, Alokasi Waktu).
2. Petunjuk Belajar Peserta Didik.
3. Ringkasan Konsep Kunci / Stimulus Kontekstual.
4. Aktivitas Belajar Terstruktur (Memahami -> Mengaplikasi -> Merefleksi) lengkap dengan tabel/ruang jawaban untuk ditulis siswa.
5. Pertanyaan Refleksi Diri & Kriteria Penilaian Ringkas (skala 1–4).

ATURAN FORMAT OUTPUT:
1. Tulis langsung isi dokumen dalam format HTML bersih menggunakan tag <h3>, <h4>, <p>, <ul>, <ol>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>.
2. JANGAN gunakan markdown seperti \`\`\`html, **, atau #.
3. Jangan membuat Kop Surat di bagian atas.`;

      const { data, modelUsed } = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptLKPD }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 8192 },
      });

      const { text: rawHtml, truncated } = extractGeminiText(data, { expectJson: false });
      let htmlResult = stripCodeFences(rawHtml, "html");
      if (truncated) {
        htmlResult += `<p style="color:#b45309;"><em>Catatan: Output AI mencapai batas panjang maksimal (MAX_TOKENS). Periksa kelengkapan bagian akhir dokumen.</em></p>`;
      }
      return jsonResponse({ result: htmlResult, modelUsed, truncated });
    }

    // =========================================================================
    // MODE 6: ASESMEN (JSON -> HTML + EXAMVIEW TXT + cleanAnswerKey)
    // =========================================================================
    if (isAsesmen) {
      const daftarTPText = formatPayloadValue(daftarTP || daftarATP);
      const promptAsesmen = `Anda adalah pakar evaluasi dan penyusun soal Kurikulum Nasional Indonesia.
Susun instrumen asesmen dalam format JSON dengan rincian:
- Jenis / Bentuk Asesmen: ${jenisAsesmen}
- Mata Pelajaran: ${mapel || "-"}
- Kelas / Fase: ${kelas || "-"} / ${fase || "-"}
- Semester / Tahun Ajaran: ${semester || "-"} / ${tahunAjaran}
- Cakupan TP: ${cakupanTP || "-"}
- Topik / Materi Pokok: ${topik || "-"}
- Tingkat Kesulitan: ${tingkatKesulitan}
- Komposisi Wajib:
  * Pilihan Ganda (PG): tepat ${jumlahPG} butir
  * Benar/Salah: tepat ${jumlahBS} butir
  * Uraian: tepat ${jumlahUraian} butir
- Catatan Tambahan Guru: ${detail || "-"}
${daftarTPText ? `\nDAFTAR TP:\n"""\n${daftarTPText.slice(0, 6000)}\n"""` : ""}
${referensiRPP ? `\nREFERENSI MODUL AJAR / RPP:\n"""\n${referensiRPP.slice(0, 8000)}\n"""` : ""}
${referensiCP ? `\nACUAN CP:\n"""\n${referensiCP.slice(0, 10000)}\n"""` : ""}

ATURAN WAJIB:
1. Untuk Pilihan Ganda: opsi berisi 4–5 pilihan tanpa duplikasi, dan "kunci" HANYA satu huruf kapital ("A"–"E").
2. Untuk Benar/Salah: "kunci" diisi "A" untuk Benar atau "B" untuk Salah (atau kata "Benar"/"Salah").
3. Untuk Uraian: sertakan "rubrik_jawaban" operasional dan "skor".
4. Jangan gunakan markdown (** atau #) di dalam nilai teks.
5. Jika suatu jenis soal berjumlah 0, kembalikan array kosong [].
6. Kembalikan HANYA objek JSON murni dengan struktur persis:
{
  "judul": "...",
  "kisi_kisi": [{ "kode_tp": "TP-01", "indikator": "...", "bentuk": "PG", "level": "C3 / Relational" }],
  "pilihan_ganda": [{ "kode_tp": "TP-01", "level": "C2", "pertanyaan": "...", "opsi": ["Pilihan A", "Pilihan B", "Pilihan C", "Pilihan D", "Pilihan E"], "kunci": "A", "pembahasan": "..." }],
  "benar_salah": [{ "kode_tp": "TP-01", "level": "C2", "pernyataan": "...", "kunci": "Benar", "pembahasan": "..." }],
  "uraian": [{ "kode_tp": "TP-01", "level": "C4", "pertanyaan": "...", "rubrik_jawaban": "...", "skor": 10 }]
}`;

      const { data, modelUsed } = await callGeminiWithFallback(apiKey, {
        contents: [{ parts: [{ text: promptAsesmen }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 8192, responseMimeType: "application/json" },
      });

      const { text: rawText } = extractGeminiText(data, { expectJson: true });
      const parsed = extractJson(rawText, "{", "}");

      const { html, examViewText, soalItems } = renderAsesmenTemplate(parsed, {
        mapel, kelas, fase, semester: semester || "-", tahunAjaran, jenisAsesmen, cakupanTP,
      });

      return jsonResponse({ result: html, examViewText, soalItems, modelUsed });
    }

    // =========================================================================
    // MODE 7: RPE & DOKUMEN UMUM LAINNYA
    // =========================================================================
    let instruksiKhusus = "";
    if (isRPE) {
      const jpRpe = jpPerMinggu || 2;
      instruksiKhusus = `
Buatkan dokumen resmi **RINCIAN PEKAN EFEKTIF (RPE)** dengan spesifikasi:
- Mata Pelajaran: ${mapel || "-"}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran / Semester: ${tahunAjaran} / Semester ${semester || "Ganjil"}
- Alokasi Waktu: ${jpRpe} JP per minggu
- Jadwal Mengajar Guru: ${jadwalTeks || "Sesuai jadwal reguler"}
- Referensi Kalender Pendidikan (Kaldik): ${kaldikTeks || "Gunakan kalender pendidikan standar Kemendikdasmen semester berjalan"}
- Catatan Tambahan Guru: ${detail || "-"}

SUSUNAN WAJIB DOKUMEN RPE (DALAM TABEL HTML RAPI):
1. Identitas Mata Pelajaran (Mapel, Fase/Kelas, Semester, Tahun Ajaran, Jumlah JP/Minggu).
2. Tabel I: Perhitungan Jumlah Pekan dalam Satu Semester (Kolom: No, Nama Bulan, Jumlah Pekan, Pekan Tidak Efektif, Pekan Efektif, Keterangan).
3. Tabel II: Rincian Pekan Tidak Efektif (Kolom: No, Bulan, Kegiatan / Libur / Ujian / MPLS / Asesmen, Jumlah Pekan).
4. Tabel III: Perhitungan Jam Pelajaran (JP) Efektif:
   - Jumlah Pekan Efektif = ... pekan
   - Jumlah Jam Pelajaran Efektif = (Jumlah Pekan Efektif × ${jpRpe} JP) = ... JP
   - Cadangan / Remedial / Pengayaan = ... JP
   - Jam Efektif untuk Materi Pokok = ... JP
5. Distribusi Alokasi Waktu Materi Berdasarkan CP:
${referensiCP ? referensiCP.slice(0, 12000) : "Sesuaikan dengan ruang lingkup materi umum."}`;
    } else {
      instruksiKhusus = `
Buatkan dokumen "${jenis || "Perangkat Pembelajaran"}" dengan rincian:
- Mata Pelajaran: ${mapel || "-"}
- Kelas / Fase: ${kelas || "-"} / ${fase || "-"}
- Topik / Materi Pokok: ${topik || "-"}
- Catatan Tambahan: ${detail || "Sesuaikan dengan standar kurikulum terbaru"}
${referensiCP ? `\nWAJIB MENGACU PADA CP BERIKUT:\n"""\n${referensiCP.slice(0, 20000)}\n"""` : ""}`;
    }

    const prompt = `Anda adalah asisten administrasi dan kurikulum guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
${instruksiKhusus}

ATURAN FORMAT OUTPUT (SANGAT PENTING):
1. Tulis langsung isi dokumen dalam format HTML bersih menggunakan tag <h3>, <h4>, <p>, <ul>, <ol>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>.
2. JANGAN gunakan markdown seperti \`\`\`html atau ** atau #.
3. Jangan membuat Kop Surat di bagian paling atas karena Kop Surat Gambar akan dipasang otomatis oleh sistem saat dicetak/diunduh ke Word. Mulai langsung dari judul dokumen.`;

    const { data, modelUsed } = await callGeminiWithFallback(apiKey, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192 },
    });

    const { text: rawHtml, truncated } = extractGeminiText(data, { expectJson: false });
    let htmlResult = stripCodeFences(rawHtml, "html");
    if (truncated) {
      htmlResult += `<p style="color:#b45309;"><em>Catatan: Output AI mencapai batas panjang maksimal (MAX_TOKENS). Periksa kelengkapan bagian akhir dokumen.</em></p>`;
    }
    return jsonResponse({ result: htmlResult, modelUsed, truncated });
  } catch (err) {
    return jsonResponse({ error: err?.message || "Terjadi kesalahan pada server AI." }, 500);
  }
}
