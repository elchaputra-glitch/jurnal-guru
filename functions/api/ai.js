// =========================================================================
// FILE: functions/api/ai.js  (Cloudflare Pages Function)
// Kotak Digital Pak El — Backend AI (Gemini) versi ANTI "HIGH DEMAND"
//
// PERBAIKAN UTAMA:
// 1. Retry otomatis + jeda (backoff) + pindah model otomatis saat Gemini
//    "high demand / overloaded / 429 / 5xx / timeout".
// 2. Model yang tidak tersedia (404) otomatis dilewati.
// 3. Jika JSON AI terpotong / rusak, otomatis dicoba ulang.
// 4. Field dari app.js (namaGuru, sekolah, totalJpTp, jumlahPertemuan,
//    tujuanPembelajaran, daftarTP, dst.) sekarang BENAR-BENAR dipakai.
// 5. Prota/Promes: panggilan AI untuk kalender hanya jika ada Kaldik,
//    dan jika gagal otomatis memakai kalender standar (tidak error).
// 6. Mengembalikan prosemMap + modelUsed agar sinkron Prosem -> RPP jalan.
// 7. Menit pada Pengalaman Belajar otomatis dinormalkan = JP x menit/JP.
//
// Opsional: tambah variabel lingkungan GEMINI_MODELS (pisah koma) di
// Cloudflare untuk mengatur urutan model sendiri.
// =========================================================================

// =========================================================================
// HELPER UMUM
// =========================================================================
function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function formatText(val, fallback = "-") {
  if (Array.isArray(val)) {
    const clean = val
      .map((x) => esc(typeof x === "object" ? JSON.stringify(x) : String(x || "").trim()))
      .filter(Boolean);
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
      .map((x) => {
        if (x && typeof x === "object") {
          const no = x.pertemuan ?? x.ke ?? "";
          const jp = x.jp ? ` (${x.jp} JP)` : "";
          const fokus = x.fokus || x.topik || "";
          const keg = x.kegiatan || x.kegiatan_singkat || x.ringkasan || "";
          return `Pertemuan ${no}${jp}: ${fokus}${keg ? " — " + keg : ""}`.trim();
        }
        return String(x ?? "");
      })
      .map((x) => x.replace(/^\d+[.)]\s*/, "").replace(/^[-•]\s*/, "").trim())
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

function normalizeKode(kode, idx = 0) {
  const s = String(kode || "").trim().toUpperCase();
  const m = s.match(/TP[-_\s]*0*(\d+)/i);
  if (m) return `TP-${String(Number(m[1])).padStart(2, "0")}`;
  return s || `TP-${String(idx + 1).padStart(2, "0")}`;
}

function extractJson(raw, openChar = "{", closeChar = "}") {
  const cleaned = String(raw || "").replace(/```json|```/gi, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf(openChar);
    const end = cleaned.lastIndexOf(closeChar);
    if (start === -1 || end === -1 || end < start) {
      throw new Error("Respons AI belum terbaca sebagai format terstruktur.");
    }
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// =========================================================================
// GEMINI: RETRY + BACKOFF + FALLBACK MODEL
// =========================================================================
const DEFAULT_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
];

/**
 * Memanggil Gemini dengan ketahanan tinggi.
 * parseFn (opsional): fungsi (text) => hasil. Jika melempar error (mis. JSON
 * terpotong), percobaan diulang otomatis (model/attempt berikutnya).
 * Return: { text, parsed, model }
 */
async function callGemini(env, payload, parseFn = null) {
  const apiKey = env.GEMINI_API_KEY;
  const models = env.GEMINI_MODELS
    ? String(env.GEMINI_MODELS).split(",").map((s) => s.trim()).filter(Boolean)
    : DEFAULT_MODELS;

  const deadline = Date.now() + 85000; // batas total agar tidak kena timeout Cloudflare
  let lastError = "Gagal menghubungi layanan Gemini AI.";
  let sawOverload = false;

  outer: for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < 6000) break outer;

      const body = JSON.parse(JSON.stringify(payload));
      // Matikan "thinking" pada 2.5-flash agar cepat & hemat token JSON
      if (/^gemini-2\.5-flash/.test(model)) {
        body.generationConfig = body.generationConfig || {};
        body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(50000, remaining - 1000));

      let response, rawBody;
      try {
        response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify(body),
            signal: controller.signal,
          }
        );
        rawBody = await response.text();
      } catch (err) {
        clearTimeout(timer);
        sawOverload = true;
        lastError = err?.name === "AbortError" ? `Model ${model} terlalu lama merespons.` : String(err?.message || err);
        await sleep(1200 + Math.random() * 800);
        continue;
      }
      clearTimeout(timer);

      let data = {};
      try {
        data = JSON.parse(rawBody);
      } catch (_) {
        data = {};
      }

      if (response.ok) {
        const cand = data.candidates?.[0];
        const text = (cand?.content?.parts || [])
          .filter((p) => !p.thought)
          .map((p) => p.text || "")
          .join("")
          .trim();

        if (!text) {
          lastError = data.promptFeedback?.blockReason
            ? `Permintaan diblokir oleh filter AI (${data.promptFeedback.blockReason}).`
            : "AI mengembalikan respons kosong.";
          await sleep(800);
          continue;
        }

        if (parseFn) {
          try {
            const parsed = parseFn(text);
            return { text, parsed, model };
          } catch (err) {
            lastError =
              cand?.finishReason === "MAX_TOKENS"
                ? "Jawaban AI terpotong karena terlalu panjang."
                : err.message || "Format JSON AI tidak valid.";
            await sleep(600);
            continue; // coba lagi
          }
        }
        return { text, parsed: null, model };
      }

      // ---- Respons error dari Gemini ----
      const msg = data?.error?.message || `HTTP ${response.status}`;
      lastError = msg;
      const status = response.status;

      if (status === 401 || status === 403 || (status === 400 && /api key/i.test(msg))) {
        throw new Error("GEMINI_API_KEY tidak valid / ditolak. Periksa kembali di pengaturan Cloudflare Pages.");
      }
      if (status === 404 || /not found|not supported/i.test(msg)) {
        break; // model tidak ada -> langsung model berikutnya
      }
      const transient =
        [429, 500, 502, 503, 504].includes(status) || /high demand|overloaded|unavailable|quota|try again/i.test(msg);
      if (transient) {
        sawOverload = true;
        if (attempt === 0) {
          await sleep(1500 + Math.random() * 1000);
          continue; // coba lagi model yang sama sekali lagi
        }
        break; // lanjut model berikutnya
      }
      // Error 400 lain (mis. parameter tidak didukung model ini) -> model berikutnya
      break;
    }
  }

  if (sawOverload) {
    throw new Error(
      "Server Gemini sedang penuh (high demand). Sistem sudah mencoba beberapa model otomatis. Mohon tunggu 1–2 menit lalu klik Generate lagi."
    );
  }
  throw new Error(lastError);
}

// =========================================================================
// TEMPLATE TERKUNCI 1: PPM / RPP / MODUL AJAR (FORMAT M5.LK2)
// =========================================================================
function normalizeMinutes(pb, target) {
  target = Math.round(Number(target) || 0);
  if (target <= 0 || !pb) return;
  pb.awal = pb.awal || {};
  pb.inti = pb.inti || {};
  pb.inti.memahami = pb.inti.memahami || {};
  pb.inti.mengaplikasi = pb.inti.mengaplikasi || {};
  pb.inti.merefleksi = pb.inti.merefleksi || {};
  pb.penutup = pb.penutup || {};
  const refs = [pb.awal, pb.inti.memahami, pb.inti.mengaplikasi, pb.inti.merefleksi, pb.penutup];
  let raw = refs.map((r) => Number(String(r.menit ?? "").replace(/[^\d]/g, "")) || 0);
  if (raw.some((v) => v <= 0)) raw = [0.1, 0.25, 0.35, 0.2, 0.1].map((w) => w * target);
  const sum = raw.reduce((a, b) => a + b, 0);
  const scaled = raw.map((v) => Math.max(1, Math.round((v * target) / sum)));
  scaled[2] += target - scaled.reduce((a, b) => a + b, 0);
  if (scaled[2] < 1) scaled[2] = 1;
  refs.forEach((r, i) => { r.menit = scaled[i]; });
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

  const rencanaItems = toList(data?.rencana_pertemuan);
  const rencanaBlock = rencanaItems.length
    ? `
  <table style="${tblStyle}">
    <colgroup>
      <col style="width:18%;" />
      <col style="width:82%;" />
    </colgroup>
    <tbody>
      <tr>
        <td style="${tdLabel}">Rencana Tiap Pertemuan</td>
        <td style="${tdBase}">${renderOrderedList(rencanaItems)}</td>
      </tr>
    </tbody>
  </table>`
    : "";

  return `
<div class="ppm-locked-doc" style="font-family:Arial,sans-serif; color:#000;">
  <div style="text-align:center; margin-bottom:12px;">
    <h3 style="margin:0 0 2px 0; font-size:14px; font-weight:bold; text-transform:uppercase; color:#000;">PERENCANAAN PEMBELAJARAN MENDALAM</h3>
    <p style="margin:0 0 2px 0; font-size:13px; font-weight:bold;">(PPM)</p>
    <p style="margin:0; font-size:12px; font-weight:bold;">&ldquo;Tema/Projek ${esc(judulTema)}&rdquo;</p>
  </div>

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

  <table style="${tblStyle}">
    <colgroup>
      <col style="width:18%;" />
      <col style="width:41%;" />
      <col style="width:41%;" />
    </colgroup>
    <tbody>
      <tr>
        <td rowspan="7" style="${tdLabel}">Identifikasi</td>
        <td colspan="2" style="${tdBase}"><strong>Peserta Didik:</strong><br />${formatText(ident.peserta_didik)}</td>
      </tr>
      <tr>
        <td colspan="2" style="${tdBase}"><strong>Materi Pelajaran:</strong><br />${formatText(ident.materi_pelajaran)}</td>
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
  ${rencanaBlock}

  <table style="${tblStyle}">
    <colgroup>
      <col style="width:18%;" />
      <col style="width:66%;" />
      <col style="width:9%;" />
      <col style="width:7%;" />
    </colgroup>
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

  <table class="ppm-ttd" style="width:100%; border-collapse:collapse; border:none; margin-top:22px; font-family:Arial,sans-serif; font-size:11.5px; color:#000;">
    <tbody>
      <tr><td colspan="3" style="border:none; text-align:right; padding:0 12px 10px 0;">${esc(tanggalTtd)}</td></tr>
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

  <div style="margin-top:22px;">
    <h3 style="margin:0 0 8px 0; font-size:13px; font-weight:bold; text-transform:uppercase; color:#000;">Lampiran</h3>
    <p style="margin:0 0 4px 0; font-size:11.5px;"><strong>1. Instrumen Asesmen (Awal, Proses, dan Akhir)</strong></p>
    <p style="margin:0 0 10px 0; font-size:11.5px;">${formatText(lamp.instrumen_asesmen)}</p>
    <p style="margin:0 0 4px 0; font-size:11.5px;"><strong>2. Rubrik Penilaian (Skala 1&ndash;4)</strong></p>
    <table style="${tblStyle}">
      <colgroup>
        <col style="width:20%;" /><col style="width:20%;" /><col style="width:20%;" /><col style="width:20%;" /><col style="width:20%;" />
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
// TEMPLATE TERKUNCI 2: PROTA & PROMES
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
      kode_tp: kodeMatch ? normalizeKode(kodeMatch[1], i) : `TP-${String(i + 1).padStart(2, "0")}`,
      semester: semMatch && semMatch[1].toLowerCase() === "genap" ? "Genap" : "Ganjil",
      elemen: elemMatch ? elemMatch[1].trim() : "-",
      tujuan_pembelajaran: tpMatch ? tpMatch[1].trim() : line,
      topik_materi: matMatch ? matMatch[1].trim() : "-",
      alokasi_jp: jpMatch ? Math.max(1, Number(jpMatch[1])) : Math.max(2, Number(defaultJp) || 4),
    });
  }
  return result;
}

// daftarTP dikirim app.js sebagai array objek (jp_prosem sudah dikondisikan guru)
function mapDaftarTP(daftarTP, defaultJp) {
  if (!Array.isArray(daftarTP)) return [];
  return daftarTP
    .map((t, i) => {
      const jpProsem = Number(t.jp_prosem);
      const jpAtp = Number(t.alokasi_jp);
      return {
        kode_tp: normalizeKode(t.kode_tp, i),
        semester: String(t.semester || "").toLowerCase().includes("genap") ? "Genap" : "Ganjil",
        elemen: String(t.elemen || "-").trim(),
        tujuan_pembelajaran: String(t.tujuan_pembelajaran || "-").trim(),
        topik_materi: String(t.topik_materi || "-").trim(),
        alokasi_jp: jpProsem > 0 ? jpProsem : jpAtp > 0 ? jpAtp : Math.max(2, Number(defaultJp) || 4),
      };
    })
    .filter((t) => t.tujuan_pembelajaran || t.topik_materi);
}

function normalizeMonths(rawMonths, defaults) {
  return defaults.map((def, idx) => {
    const found = Array.isArray(rawMonths)
      ? rawMonths.find((m) => String(m?.nama || "").toLowerCase().startsWith(def.nama.toLowerCase().slice(0, 3))) ||
        rawMonths[idx]
      : null;

    const jumlahPekanRaw = Number(found?.jumlah_pekan);
    const jumlah_pekan = jumlahPekanRaw === 5 ? 5 : jumlahPekanRaw === 4 ? 4 : def.jumlah_pekan;

    const rawNonEff = Array.isArray(found?.pekan_tidak_efektif) ? found.pekan_tidak_efektif : def.pekan_tidak_efektif;

    const pekan_tidak_efektif = [
      ...new Set(
        rawNonEff.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= jumlah_pekan)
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

  // Penyesuaian proporsional bila kebutuhan TP melebihi kapasitas KBM semester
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

  // Distribusi JP berurutan per pekan efektif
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
    return {
      ...tp,
      pertemuan: Math.max(1, Math.ceil(tp.final_jp / jpPert)),
      grid,
    };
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
  const tdStyle = "border:1px solid #94a3b8; vertical-align:middle; padding:4px 3px; font-size:7.8pt; color:#0f172a;";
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

          return `
        <tr>
          <td style="${tdStyle} text-align:center; width:3%;">${idx + 1}</td>
          <td style="${tdStyle} text-align:left; vertical-align:top; width:26.5%; padding:4px 5px; line-height:1.3;"><strong>[${esc(tp.kode_tp)}]</strong> ${labelMateri}</td>
          <td style="${tdStyle} text-align:center; font-weight:bold; width:6.5%;">${tp.final_jp} JP</td>
          ${weekCells}
        </tr>`;
        })
        .join("")
    : `<tr><td colspan="${3 + sched.totalPekan}" style="${tdStyle} text-align:center; padding:10px; color:#64748b;">Belum ada Tujuan Pembelajaran untuk semester ini.</td></tr>`;

  return `
  <div style="margin-top:14px;">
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
          (tp, idx) => `
      <tr>
        <td style="${tdProta} text-align:center; width:4%;">${idx + 1}</td>
        <td style="${tdProta} text-align:center; width:8.5%;">${esc(tp.semester)}</td>
        <td style="${tdProta} text-align:left; width:42.5%;"><strong>[${esc(tp.kode_tp)}]</strong> ${esc(tp.tujuan_pembelajaran)}</td>
        <td style="${tdProta} text-align:left; width:26%;">${esc(tp.topik_materi)}</td>
        <td style="${tdProta} text-align:center; width:10%;">
          <strong>${tp.final_jp} JP</strong>${tp.selisih_jp < 0 ? `<br /><span style="font-size:7pt; color:#0284c7;">${tp.selisih_jp} JP (awal ${tp.awal_jp} JP)</span>` : ""}
        </td>
        <td style="${tdProta} text-align:center; width:9%;">${tp.pertemuan} pert</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="6" style="${tdProta} text-align:center; padding:10px; color:#64748b;">Belum ada Tujuan Pembelajaran untuk ditampilkan.</td></tr>`;

  const promesBlocks = [];
  if (showGanjil) {
    promesBlocks.push(
      renderPromesMatrixBlock("II. PROGRAM SEMESTER (PROMES) — SEMESTER GANJIL (JULI – DESEMBER)", ganjilSched, jpMinggu)
    );
  }
  if (showGenap) {
    const nomorPromes = showGanjil ? "III" : "II";
    promesBlocks.push(
      renderPromesMatrixBlock(
        `${nomorPromes}. PROGRAM SEMESTER (PROMES) — SEMESTER GENAP (JANUARI – JUNI)`,
        genapSched,
        jpMinggu
      )
    );
  }

  return `
<div class="prota-promes-locked-doc" style="font-family:'Times New Roman',serif; color:#0f172a;">
  <div style="text-align:center; margin-bottom:10px;">
    <h3 style="margin:0 0 3px 0; font-size:12.5pt; font-weight:bold; text-transform:uppercase; color:#0f172a;">PROGRAM TAHUNAN &amp; PROGRAM SEMESTER</h3>
    <p style="margin:0; font-size:9pt; color:#1e293b;">
      Mata Pelajaran: <strong>${esc(meta.mapel || "-")}</strong> |
      Fase/Kelas: <strong>${esc(meta.fase || "-")} / ${esc(meta.kelas || "-")}</strong> |
      Alokasi: <strong>${jpMinggu} JP/minggu</strong> (${esc(meta.jpPerPertemuan || "-")} JP/pertemuan) |
      TA <strong>${esc(meta.tahunAjaran || "2026/2027")}</strong>
    </p>
  </div>

  <h4 style="margin:8px 0 5px 0; font-size:10.5pt; font-weight:bold; text-transform:uppercase; color:#0f172a;">I. PROGRAM TAHUNAN (PROTA)</h4>
  <table style="width:100%; border-collapse:collapse; table-layout:fixed; margin:0 0 10px 0; font-family:'Times New Roman',serif;">
    <colgroup>
      <col style="width:4%;" />
      <col style="width:8.5%;" />
      <col style="width:42.5%;" />
      <col style="width:26%;" />
      <col style="width:10%;" />
      <col style="width:9%;" />
    </colgroup>
    <thead>
      <tr>
        <th style="${thProta} width:4%;">No</th>
        <th style="${thProta} width:8.5%;">Semester</th>
        <th style="${thProta} width:42.5%;">Kode &amp; Tujuan Pembelajaran (TP)</th>
        <th style="${thProta} width:26%;">Materi Pokok</th>
        <th style="${thProta} width:10%;">Alokasi (JP)</th>
        <th style="${thProta} width:9%;">Pertemuan</th>
      </tr>
    </thead>
    <tbody>
      ${protaRows}
      <tr>
        <td colspan="4" style="${tdProta} text-align:right; font-weight:bold; background-color:#f8fafc;">Total Alokasi Waktu</td>
        <td style="${tdProta} text-align:center; font-weight:bold; background-color:#f8fafc;">${totalProtaJP} JP</td>
        <td style="${tdProta} text-align:center; font-weight:bold; background-color:#f8fafc;">${totalProtaPert} pert</td>
      </tr>
    </tbody>
  </table>

  ${promesBlocks.join("\n")}
</div>`.trim();
}

// =========================================================================
// HANDLER UTAMA CLOUDFLARE PAGES FUNCTION
// =========================================================================
export async function onRequestPost(context) {
  try {
    const env = context.env;
    if (!env.GEMINI_API_KEY) {
      return jsonResponse({ error: "GEMINI_API_KEY belum dipasang di pengaturan Cloudflare Pages." }, 500);
    }

    let body;
    try {
      body = await context.request.json();
    } catch (_) {
      return jsonResponse({ error: "Permintaan tidak valid (bukan JSON)." }, 400);
    }

    const {
      jenis,
      mapel,
      kelas,
      fase,
      jpPerMinggu,
      jpPerPertemuan,
      menitPerJp,
      semester,
      tahunAjaran,
      cakupanProta,
      daftarATP,
      daftarTP,
      jadwalTeks,
      kaldikTeks,
      referensiCP,
      topik,
      jumlahTP,
      detail,
      catatanKonteks,
      rpeTeks,
      // Identitas & tanda tangan
      namaGuru,
      sekolah,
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
      // Khusus RPP
      kodeTp,
      elemen,
      tujuanPembelajaran,
      levelSolo,
      strategiModel,
      metodePembelajaran,
      frekuensiMinggu,
      polaPertemuan,
      totalJpTp,
      jpAtpAsli,
      sumberJp,
      jumlahPertemuan,
      rincianPertemuanTeks,
      // Khusus LKPD / Asesmen / Analisis
      rppKonteks,
      bentukAsesmen,
      pendekatanKktp,
      jumlahSoal,
      kktpNilai,
      ringkasanNilai,
    } = body;

    const jenisNorm = String(jenis || "").toLowerCase();
    const isPPM = jenisNorm === "rpp" || jenisNorm.includes("modul ajar") || jenisNorm === "ppm" || jenisNorm.includes("perencanaan pembelajaran mendalam");
    const isProtaPromes = jenisNorm === "prota_promes" || jenisNorm.includes("prota") || jenisNorm.includes("promes");

    // =====================================================================
    // MODE 1: ATP (ARRAY JSON)
    // =====================================================================
    if (jenis === "ATP") {
      if (!referensiCP || !String(referensiCP).trim()) {
        return jsonResponse({ error: "Dokumen CP untuk mata pelajaran ini masih kosong. Lengkapi dulu di Submenu 1." }, 400);
      }
      const jpMinggu = Math.max(1, Number(jpPerMinggu) || 2);
      const jpPert = Math.max(1, Number(jpPerPertemuan) || jpMinggu);

      const targetJumlah = jumlahTP
        ? `Buat tepat ${jumlahTP} Tujuan Pembelajaran (TP).`
        : `Pecah seluruh ruang lingkup CP secara proporsional menjadi 6 sampai 12 Tujuan Pembelajaran (TP) yang menuntaskan 1 fase secara utuh (Semester Ganjil dan Genap).`;

      const promptATP = `Anda adalah pakar kurikulum nasional Indonesia (Kepka BSKAP No. 046/H/KR/2025 & Panduan Pembelajaran dan Asesmen).
Susun Alur Tujuan Pembelajaran (ATP) untuk:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Alokasi Waktu: ${jpMinggu} JP per minggu, ${jpPert} JP per pertemuan
- Tema Terapan / Fokus Konteks (dari Guru): ${catatanKonteks || topik || "Sesuaikan konteks lingkungan & kehidupan peserta didik"}
- Catatan Tambahan Guru: ${detail || "-"}
${rpeTeks ? `- Ringkasan RPE (pekan efektif): ${String(rpeTeks).slice(0, 2500)}` : ""}

TEKS CAPAIAN PEMBELAJARAN (CP):
"""
${String(referensiCP).slice(0, 22000)}
"""

ATURAN WAJIB:
1. ${targetJumlah}
2. ATP bersifat SATU alur linier yang logis (sederhana -> kompleks), tuntas satu fase, tidak bercabang.
3. Setiap TP diberi "kode_tp" berurutan (TP-01, TP-02, dst.).
4. "tujuan_pembelajaran" memuat 2 komponen: Kompetensi (progresi Taksonomi SOLO: Unistructural -> Multistructural -> Relational -> Extended Abstract) + Lingkup Materi.
5. "alokasi_jp" harus kelipatan ${jpPert} (JP per pertemuan). Total JP seluruh TP pada satu semester sebaiknya mendekati ${jpMinggu} JP x 16 pekan efektif = ${jpMinggu * 16} JP.
6. Kembalikan HANYA array JSON murni tanpa teks pengantar:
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
    "alokasi_jp": ${jpPert * 2}
  }
]`;

      const r = await callGemini(
        env,
        {
          contents: [{ parts: [{ text: promptATP }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 8192, responseMimeType: "application/json" },
        },
        (text) => {
          const parsed = extractJson(text, "[", "]");
          const items = Array.isArray(parsed)
            ? parsed
            : parsed.items || parsed.tp || parsed.data || parsed.alur_tujuan_pembelajaran || [];
          if (!Array.isArray(items) || items.length === 0) throw new Error("Daftar TP kosong.");
          return items;
        }
      );
      return jsonResponse({ items: r.parsed, modelUsed: r.model });
    }

    // =====================================================================
    // MODE 2: RPP / MODUL AJAR / PPM (FORMAT TERKUNCI M5.LK2)
    // =====================================================================
    if (isPPM) {
      const jpp = Math.max(1, Number(jpPerPertemuan) || Number(jpPerMinggu) || 2);
      const mnt = Math.max(25, Number(menitPerJp) || 45);
      const totalJp = Number(totalJpTp) || 0;
      const nPert = Number(jumlahPertemuan) || 0;
      const menitSatuPertemuan = jpp * mnt;
      const tema = temaProjek || topik || "";

      const alokasiFinal =
        alokasiWaktu ||
        (totalJp && nPert
          ? `${nPert} Pertemuan (${totalJp} JP x ${mnt} menit = ${totalJp * mnt} menit; @ ${jpp} JP = ${menitSatuPertemuan} menit/pertemuan)`
          : "");

      const promptPPM = `Anda adalah pakar kurikulum nasional Indonesia (Pembelajaran Mendalam / Deep Learning).
Isi konten Perencanaan Pembelajaran Mendalam (PPM) untuk:
- Mata Pelajaran: ${mapel || "-"}
- Kelas / Fase: ${kelas || "-"} / ${fase || "-"}
- Kode & Tujuan Pembelajaran (WAJIB dijadikan acuan): [${kodeTp || "-"}] ${tujuanPembelajaran || "-"}
- Level Taksonomi SOLO: ${levelSolo || "-"}
- Elemen: ${elemen || "-"}
- Topik / Tema / Projek: ${tema || "-"}
- Model / Strategi: ${strategiModel || "-"}; Metode: ${metodePembelajaran || "-"}
- Alokasi Waktu: ${alokasiFinal || (jpPerMinggu ? `${jpPerMinggu} JP/minggu` : "-")}
- Rincian Pertemuan:
${rincianPertemuanTeks || "-"}
- Semester / Tahun Ajaran: ${semester || "-"} / ${tahunAjaran || "2026/2027"}
- Bidang / Program / Konsentrasi Keahlian (jika SMK): ${bidangKeahlian || "-"} / ${programKeahlian || "-"} / ${konsentrasiKeahlian || "-"}
- Aspek IPAS (jika mapel Projek IPAS): ${aspekIpas || "-"}
- Catatan Tambahan Guru: ${detail || "-"}
${referensiCP ? `\nACUAN CP:\n"""\n${String(referensiCP).slice(0, 12000)}\n"""` : ""}

ATURAN WAJIB:
1. Isi semua kunci JSON secara operasional dan konkret (JANGAN gunakan markdown seperti ** atau # di dalam nilai teks). RINGKAS: setiap butir kegiatan maksimal 30 kata, 3 sampai 5 butir per bagian.
2. dimensi_profil_lulusan HANYA dipilih dari 8 opsi persis ini:
   ["Keimanan dan Ketakwaan kepada Tuhan YME", "Kewargaan", "Penalaran Kritis", "Kreativitas", "Kolaborasi", "Kemandirian", "Kesehatan", "Komunikasi"]
3. Bagian pengalaman_belajar menggambarkan SATU PERTEMUAN TIPIKAL berdurasi ${menitSatuPertemuan} menit (${jpp} JP x ${mnt} menit). Jumlah "menit" awal + memahami + mengaplikasi + merefleksi + penutup HARUS = ${menitSatuPertemuan}. Cantumkan prinsip (berkesadaran / bermakna / menggembirakan) dan interaksi saling memuliakan.
4. ${nPert > 1 ? `Isi "rencana_pertemuan" dengan TEPAT ${Math.min(nPert, 24)} butir (satu per pertemuan), masing-masing berupa objek {"pertemuan": nomor, "jp": angka, "fokus": "fokus pembelajaran", "kegiatan": "ringkasan kegiatan maks 20 kata"} yang berurutan dan progresif sampai TP tercapai.` : `"rencana_pertemuan" boleh berupa array kosong [].`}
5. asesmen_pembelajaran selaraskan dengan assessment as/for/of learning (diagnostik, formatif dengan umpan balik, sumatif).
6. Kembalikan HANYA objek JSON murni dengan struktur persis:
{
  "judul_tema_projek": "...",
  "identitas": {
    "bidang_keahlian": "isi jika SMK/relevan, atau '-'",
    "program_keahlian": "isi jika SMK/relevan, atau '-'",
    "konsentrasi_keahlian": "isi jika SMK/relevan, atau '-'",
    "aspek_ipas": "isi jika mapel Projek IPAS, atau '-'",
    "tema_projek": "...",
    "prediksi_alokasi_waktu": "${alokasiFinal || "..."}"
  },
  "identifikasi": {
    "peserta_didik": "pengetahuan awal, minat, kebutuhan belajar, potensi kesulitan dan antisipasinya",
    "materi_pelajaran": "jenis pengetahuan, relevansi kehidupan nyata, tingkat kesulitan, media/sumber belajar, integrasi nilai",
    "dimensi_profil_lulusan": ["Penalaran Kritis", "Kolaborasi", "Komunikasi"],
    "alasan_dpl": "penjelasan singkat bagaimana DPL terpilih dikuatkan"
  },
  "desain_pembelajaran": {
    "capaian_pembelajaran": "...",
    "lintas_disiplin_ilmu": "...",
    "tujuan_pembelajaran": ["TP 1 (kompetensi + lingkup materi)", "TP 2 ..."],
    "topik_pembelajaran": "...",
    "praktik_pedagogis": "model, strategi, dan metode pembelajaran",
    "kemitraan_pembelajaran": "kolaborasi dengan guru, murid, orang tua, komunitas, atau dunia kerja",
    "lingkungan_pembelajaran": "ruang fisik, ruang virtual, budaya belajar",
    "pemanfaatan_digital": "teknologi/aplikasi digital spesifik"
  },
  "rencana_pertemuan": [],
  "pengalaman_belajar": {
    "awal": { "prinsip": "berkesadaran, bermakna, menggembirakan", "kegiatan": ["..."], "menit": 15 },
    "inti": {
      "memahami": { "prinsip": "berkesadaran, bermakna", "kegiatan": ["..."], "menit": 30 },
      "mengaplikasi": { "prinsip": "bermakna, menggembirakan", "kegiatan": ["..."], "menit": 50 },
      "merefleksi": { "prinsip": "berkesadaran, bermakna", "kegiatan": ["..."], "menit": 25 }
    },
    "penutup": { "prinsip": "berkesadaran, bermakna, menggembirakan", "kegiatan": ["..."], "menit": 15 }
  },
  "asesmen_pembelajaran": { "awal": "...", "proses": "...", "akhir": "..." },
  "lampiran": {
    "instrumen_asesmen": "ringkasan contoh pertanyaan/tugas asesmen awal, proses, akhir",
    "rubrik_penilaian": [
      { "kriteria": "...", "skor_4": "...", "skor_3": "...", "skor_2": "...", "skor_1": "..." }
    ],
    "bahan_bacaan_catatan": "ringkasan bahan ajar/LKPD singkat/daftar periksa observasi"
  }
}`;

      const r = await callGemini(
        env,
        {
          contents: [{ parts: [{ text: promptPPM }] }],
          generationConfig: { temperature: 0.25, maxOutputTokens: 8192, responseMimeType: "application/json" },
        },
        (text) => {
          const obj = extractJson(text, "{", "}");
          if (!obj || typeof obj !== "object" || !obj.desain_pembelajaran) {
            throw new Error("Struktur PPM dari AI belum lengkap.");
          }
          return obj;
        }
      );

      const ppmJson = r.parsed;
      ppmJson.pengalaman_belajar = ppmJson.pengalaman_belajar || {};
      normalizeMinutes(ppmJson.pengalaman_belajar, menitSatuPertemuan);

      const lockedHtml = renderPPMTemplate(ppmJson, {
        mapel,
        kelas,
        fase,
        jpPerMinggu,
        topik,
        namaPenyusun: namaPenyusun || namaGuru,
        nipGuru,
        satuanPendidikan: satuanPendidikan || sekolah,
        kepalaSekolah,
        nipKepsek,
        wakaKurikulum,
        nipWaka,
        bidangKeahlian,
        programKeahlian,
        konsentrasiKeahlian,
        aspekIpas,
        temaProjek: temaProjek || topik,
        alokasiWaktu: alokasiFinal,
        kotaTanggal,
      });

      return jsonResponse({ result: lockedHtml, modelUsed: r.model });
    }

    // =====================================================================
    // MODE 3: PROTA & PROMES
    // =====================================================================
    if (isProtaPromes) {
      const jpMinggu = Math.max(1, Number(jpPerMinggu) || 2);
      const jpPert = Math.max(1, Number(jpPerPertemuan) || jpMinggu);
      const cakupanLower = String(cakupanProta || semester || "").toLowerCase();
      const onlyGanjil = cakupanLower.includes("ganjil") && !cakupanLower.includes("genap");
      const onlyGenap = cakupanLower.includes("genap") && !cakupanLower.includes("ganjil");
      const showGanjil = !onlyGenap;
      const showGenap = !onlyGanjil;

      // Sumber TP: daftarTP (dari app) -> teks daftarATP -> AI
      let finalTPList = mapDaftarTP(daftarTP, jpMinggu);
      if (!finalTPList.length) finalTPList = parseDaftarATP(daftarATP, jpMinggu);
      const needGenerateTP = finalTPList.length === 0;
      const hasKaldik = kaldikTeks && String(kaldikTeks).replace(/[:\s\n]/g, "").length > 15;

      let ganjilMonths = normalizeMonths(null, DEFAULT_MONTHS_GANJIL);
      let genapMonths = normalizeMonths(null, DEFAULT_MONTHS_GENAP);
      let modelUsed = "kalender standar";

      // Panggil AI hanya bila perlu (ada Kaldik, atau TP harus dibuat)
      if (hasKaldik || needGenerateTP) {
        const promptProta = `Anda adalah pakar kurikulum nasional Indonesia.
Petakan kalender pekan efektif untuk Program Tahunan (Prota) dan Program Semester (Promes):
- Mata Pelajaran: ${mapel || "-"}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran: ${tahunAjaran || "2026/2027"}
- Alokasi Waktu: ${jpMinggu} JP/minggu
- Referensi Kalender Pendidikan (Kaldik): ${hasKaldik ? String(kaldikTeks).slice(0, 6000) : "Gunakan kalender pendidikan standar Kemendikdasmen."}
- Catatan Tambahan Guru: ${detail || "-"}
${
  needGenerateTP
    ? `\nDATA ATP BELUM ADA. Turunkan 6 sampai 8 Tujuan Pembelajaran (TP) terukur dari CP berikut (seimbang Ganjil dan Genap):\n"""\n${String(referensiCP || "").slice(0, 12000)}\n"""`
    : `\nDaftar ATP sudah ada di sistem, jadi kosongkan "tp_list" ([]). Fokus memetakan bulan & pekan tidak efektif dari Kaldik.`
}

ATURAN WAJIB:
1. Ganjil wajib 6 bulan berurutan: Juli, Agustus, September, Oktober, November, Desember.
2. Genap wajib 6 bulan berurutan: Januari, Februari, Maret, April, Mei, Juni.
3. "jumlah_pekan" bernilai 4 atau 5.
4. "pekan_tidak_efektif" berupa array nomor minggu (mis. [1,2,3]) untuk libur / MPLS / STS / SAS / SAT / bagi rapor sesuai Kaldik.
5. Kembalikan HANYA objek JSON murni:
{
  "ganjil": [ { "nama": "Juli", "jumlah_pekan": 4, "pekan_tidak_efektif": [1,2,3], "keterangan": "Libur & MPLS" } ],
  "genap":  [ { "nama": "Januari", "jumlah_pekan": 4, "pekan_tidak_efektif": [], "keterangan": "" } ],
  "tp_list": ${
    needGenerateTP
      ? `[ { "kode_tp": "TP-01", "semester": "Ganjil", "elemen": "Nama Elemen", "tujuan_pembelajaran": "Peserta didik mampu ...", "topik_materi": "Materi pokok", "alokasi_jp": ${jpMinggu * 3} } ]`
      : "[]"
  }
}
(Isi array "ganjil" dan "genap" lengkap 6 bulan masing-masing.)`;

        try {
          const r = await callGemini(
            env,
            {
              contents: [{ parts: [{ text: promptProta }] }],
              generationConfig: { temperature: 0.2, maxOutputTokens: 6144, responseMimeType: "application/json" },
            },
            (text) => extractJson(text, "{", "}")
          );
          const parsed = r.parsed;
          ganjilMonths = normalizeMonths(parsed?.ganjil, DEFAULT_MONTHS_GANJIL);
          genapMonths = normalizeMonths(parsed?.genap, DEFAULT_MONTHS_GENAP);
          modelUsed = r.model;

          if (needGenerateTP) {
            finalTPList = (Array.isArray(parsed?.tp_list) ? parsed.tp_list : []).map((t, i) => ({
              kode_tp: normalizeKode(t.kode_tp, i),
              semester: String(t.semester || "").toLowerCase() === "genap" ? "Genap" : "Ganjil",
              elemen: String(t.elemen || "-").trim(),
              tujuan_pembelajaran: String(t.tujuan_pembelajaran || "-").trim(),
              topik_materi: String(t.topik_materi || "-").trim(),
              alokasi_jp: Math.max(1, Number(t.alokasi_jp) || jpMinggu * 3),
            }));
          }
        } catch (err) {
          // Jika TP harus dibuat AI tapi gagal -> lempar error. Jika hanya kalender -> pakai standar.
          if (needGenerateTP) throw err;
        }
      }

      if (!finalTPList.length) {
        return jsonResponse({ error: "Belum ada Tujuan Pembelajaran. Susun ATP di Submenu 4 terlebih dahulu." }, 400);
      }

      const ganjilTPs = finalTPList.filter((t) => t.semester !== "Genap");
      const genapTPs = finalTPList.filter((t) => t.semester === "Genap");

      const ganjilSched = buildSemesterSchedule(ganjilTPs, ganjilMonths, jpMinggu, jpPert);
      const genapSched = buildSemesterSchedule(genapTPs, genapMonths, jpMinggu, jpPert);

      const lockedProtaHtml = renderProtaPromesTemplate({
        meta: { mapel, kelas, fase, jpPerMinggu: jpMinggu, jpPerPertemuan: jpPert, tahunAjaran: tahunAjaran || "2026/2027" },
        ganjilSched,
        genapSched,
        showGanjil,
        showGenap,
      });

      const prosemMap = [
        ...(showGanjil ? ganjilSched.tps : []),
        ...(showGenap ? genapSched.tps : []),
      ].map((t) => ({
        kode_tp: t.kode_tp,
        semester: t.semester,
        jp_prosem: t.final_jp,
        pertemuan_prosem: t.pertemuan,
        catatan: t.selisih_jp !== 0 ? `Disesuaikan otomatis dari ${t.awal_jp} JP ke ${t.final_jp} JP (pekan efektif)` : "Sesuai input guru",
      }));

      return jsonResponse({ result: lockedProtaHtml, prosemMap, modelUsed });
    }

    // =====================================================================
    // MODE 4: DOKUMEN HTML LAIN (RPE, LKPD, ASESMEN, ANALISIS_NILAI)
    // =====================================================================
    let instruksiKhusus = "";
    const jpMingguGen = Number(jpPerMinggu) || 2;

    if (jenis === "RPE") {
      instruksiKhusus = `
Buatkan dokumen resmi **RINCIAN PEKAN EFEKTIF (RPE)** dengan spesifikasi:
- Mata Pelajaran: ${mapel}
- Fase / Kelas: ${fase || "-"} / ${kelas || "-"}
- Tahun Ajaran / Semester: ${tahunAjaran || "2026/2027"} / Semester ${semester || "Ganjil"}
- Alokasi Waktu: ${jpMingguGen} JP per minggu (${jpPerPertemuan || jpMingguGen} JP per pertemuan; ${frekuensiMinggu || "-"})
- Jadwal Mengajar Guru: ${jadwalTeks || "Sesuai jadwal reguler"}
- Referensi Kalender Pendidikan (Kaldik): ${kaldikTeks ? String(kaldikTeks).slice(0, 6000) : "Gunakan kalender pendidikan standar Kemendikdasmen semester berjalan"}
- Catatan Tambahan Guru: ${detail || "-"}

SUSUNAN WAJIB DOKUMEN RPE (TABEL HTML RAPI):
1. Identitas Mata Pelajaran (Mapel, Fase/Kelas, Semester, Tahun Ajaran, JP/Minggu).
2. Tabel I: Perhitungan Jumlah Pekan dalam Satu Semester (Kolom: No, Nama Bulan, Jumlah Pekan, Pekan Tidak Efektif, Pekan Efektif, Keterangan). Hitung totalnya akurat.
3. Tabel II: Rincian Pekan Tidak Efektif (Kolom: No, Bulan, Kegiatan / Libur / Ujian / MPLS / Asesmen, Jumlah Pekan).
4. Tabel III: Perhitungan JP Efektif:
   - Jumlah Pekan Efektif = ... pekan
   - Jumlah JP Efektif = (Pekan Efektif x ${jpMingguGen} JP) = ... JP
   - Cadangan / Remedial / Pengayaan = ... JP
   - JP Efektif untuk Materi Pokok = ... JP
   - Estimasi jumlah pertemuan = JP efektif / ${jpPerPertemuan || jpMingguGen} JP per pertemuan
5. Distribusi alokasi waktu materi berdasarkan CP (acu singkat):
${referensiCP ? String(referensiCP).slice(0, 10000) : "Sesuaikan dengan ruang lingkup materi umum."}`;
    } else if (jenis === "LKPD") {
      instruksiKhusus = `
Buatkan **LEMBAR KERJA PESERTA DIDIK (LKPD)** siap cetak:
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas || ""} / ${fase || ""}
- Judul / Topik Aktivitas: ${topik || "-"}
- Tujuan Pembelajaran: ${tujuanPembelajaran || "-"}
- Durasi: ${jpPerPertemuan || 2} JP x ${menitPerJp || 45} menit
- Konteks dari Modul Ajar / RPP: ${rppKonteks ? String(rppKonteks).replace(/\s+/g, " ").slice(0, 6000) : "-"}
- Catatan Tambahan Guru: ${detail || "-"}

SUSUNAN: Identitas (Nama, Kelas, Kelompok, Tanggal), Tujuan, Petunjuk Belajar, Alat/Bahan, Langkah Kegiatan bertahap (Memahami, Mengaplikasi, Merefleksi), Tabel Pengamatan/Isian, Pertanyaan Pemantik HOTS, Kesimpulan, Refleksi Diri, dan Rubrik Penilaian singkat.`;
    } else if (jenis === "ASESMEN") {
      instruksiKhusus = `
Buatkan **PAKET ASESMEN LENGKAP** dengan rincian:
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas || ""} / ${fase || ""}
- Semester / Tahun Ajaran: ${semester || "-"} / ${tahunAjaran || "2026/2027"}
- Topik / Judul: ${topik || "-"}
- Tujuan Pembelajaran Acuan: ${tujuanPembelajaran || "-"}
- Bentuk Asesmen: ${bentukAsesmen || "Tes Tulis"}
- Pendekatan KKTP: ${pendekatanKktp || "Interval Nilai (0-100)"}
- Jumlah Soal/Butir: ${jumlahSoal || 10}
- Catatan Tambahan Guru: ${detail || "-"}

SUSUNAN WAJIB: (A) Kisi-kisi (tabel: No, TP/Indikator, Materi, Level Kognitif, Bentuk, No Soal), (B) Soal/instrumen sebanyak ${jumlahSoal || 10} butir, (C) Kunci jawaban / pedoman penskoran / rubrik, (D) Tabel KKTP sesuai pendekatan yang dipilih beserta tindak lanjut remedial & pengayaan.`;
    } else if (jenis === "ANALISIS_NILAI") {
      instruksiKhusus = `
Buatkan **ANALISIS HASIL BELAJAR** untuk guru:
- Sekolah: ${sekolah || "-"}
- Mata Pelajaran: ${mapel || "-"}
- Kelas: ${kelas || "-"}
- Batas KKTP: ${kktpNilai || 75}

DATA NILAI SISWA:
${ringkasanNilai ? String(ringkasanNilai).slice(0, 12000) : "-"}

REFLEKSI MENGAJAR TERBARU GURU:
${detail || "-"}

SUSUNAN: 1) Ringkasan statistik (rata-rata, tertinggi, terendah, jumlah tuntas/belum), 2) Kekuatan kelas, 3) Kelemahan / pola kesulitan, 4) Daftar siswa perlu pendampingan (nama saja), 5) Rekomendasi tindak lanjut (remedial, pengayaan, perbaikan strategi mengajar) yang konkret.`;
    } else {
      instruksiKhusus = `
Buatkan dokumen "${jenis}" dengan rincian:
- Mata Pelajaran: ${mapel}
- Kelas / Fase: ${kelas || ""} ${fase || ""}
- Topik / Materi Pokok: ${topik || "-"}
- Catatan Tambahan: ${detail || "Sesuaikan dengan standar kurikulum terbaru"}
${referensiCP ? `\nACUAN CP:\n"""\n${String(referensiCP).slice(0, 15000)}\n"""` : ""}`;
    }

    const prompt = `Anda adalah asisten administrasi dan kurikulum guru profesional di Indonesia (Kurikulum Nasional / Pembelajaran Mendalam).
${instruksiKhusus}

ATURAN FORMAT OUTPUT (SANGAT PENTING):
1. Tulis langsung isi dokumen dalam format HTML bersih menggunakan tag <h3>, <h4>, <p>, <ul>, <ol>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>.
2. JANGAN gunakan markdown seperti \`\`\`html atau ** atau #.
3. Jangan membuat Kop Surat di bagian atas karena Kop Surat Gambar dipasang otomatis oleh sistem. Mulai langsung dari judul dokumen.`;

    const r = await callGemini(env, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 8192 },
    });

    const htmlResult = r.text.replace(/```html|```/gi, "").trim() || "<p>Tidak ada hasil.</p>";
    return jsonResponse({ result: htmlResult, modelUsed: r.model });
  } catch (err) {
    const msg = err?.message || "Terjadi kesalahan pada server.";
    const overloaded = /high demand|penuh/i.test(msg);
    return jsonResponse({ error: msg }, overloaded ? 503 : 500);
  }
}
