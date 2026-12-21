// =========================================================================
// [CONFIG] KONEKSI SUPABASE & STATE GLOBAL
// =========================================================================
const SUPABASE_URL = "https://rvcqszgjcyvftuxuirsl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ2Y3FzemdqY3l2ZnR1eHVpcnNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NjUyMzksImV4cCI6MjExMjA0MTIzOX0.7z7VrwMd0VvBGtVG-UA4zC4yN0i7f0_4nzrC-jMRiPk";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let authMode = "login";
let profilData = null;
let mapelList = [];
let kaldikList = [];
let jadwalList = [];
let atpList = [];
let allAtpCount = 0;
let perangkatCounts = { rpe: 0, prota: 0 };
let jurnalData = [];
let siswaData = [];
let absensiMap = {};
let nilaiMap = {};

// Konfigurasi Kode Kegiatan Promes (warna solid & kontras untuk web & Word)
const KODE_KEGIATAN = [
  { kode: "EF",   label: "Efektif KBM",            short: "EF",   bg: "#ffffff", color: "#065f46", border: "#6ee7b7" },
  { kode: "MPLS", label: "MPLS / Awal Masuk",      short: "MPLS", bg: "#dbeafe", color: "#1e40af", border: "#93c5fd" },
  { kode: "KGT",  label: "Kegiatan Sekolah / P5",  short: "KGT",  bg: "#f3e8ff", color: "#6b21a8", border: "#d8b4fe" },
  { kode: "LHB",  label: "Libur Hari Besar / Raya",short: "LHB",  bg: "#ffedd5", color: "#9a3412", border: "#fdba74" },
  { kode: "ANBK", label: "ANBK / TKA / Ujian",     short: "ANBK", bg: "#cffafe", color: "#155e75", border: "#67e8f9" },
  { kode: "STS",  label: "STS (Tengah Semester)",  short: "STS",  bg: "#fee2e2", color: "#991b1b", border: "#fca5a5" },
  { kode: "SAS",  label: "SAS / SAT (Akhir Sem.)", short: "SAS",  bg: "#fecaca", color: "#7f1d1d", border: "#f87171" },
  { kode: "RPR",  label: "Ol. Nilai & Rapor",      short: "RPR",  bg: "#fef9c3", color: "#854d0e", border: "#fde047" },
  { kode: "CAD",  label: "Cadangan / Remidi",      short: "CAD",  bg: "#e0e7ff", color: "#3730a3", border: "#a5b4fc" },
  { kode: "LIB",  label: "Libur Semester",         short: "LIB",  bg: "#e2e8f0", color: "#334155", border: "#94a3b8" },
];
const BULAN_GANJIL = ["Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const BULAN_GENAP  = ["Januari", "Februari", "Maret", "April", "Mei", "Juni"];
let activeBrush = "STS";
let promesGridState = getDefaultPromesGrid();
let lastProtaDocHTML = "";

function getKodeMeta(kode) {
  return KODE_KEGIATAN.find((x) => x.kode === kode) || KODE_KEGIATAN[0];
}

function getDefaultPromesGrid() {
  return {
    Juli:      ["LIB", "MPLS", "EF", "EF", "EF"],
    Agustus:   ["EF", "EF", "EF", "EF"],
    September: ["EF", "EF", "EF", "STS"],
    Oktober:   ["EF", "EF", "EF", "EF", "KGT"],
    November:  ["EF", "EF", "EF", "EF"],
    Desember:  ["SAS", "SAS", "RPR", "LIB"],
    Januari:   ["EF", "EF", "EF", "EF"],
    Februari:  ["EF", "EF", "EF", "EF"],
    Maret:     ["STS", "LHB", "EF", "EF"],
    April:     ["EF", "EF", "EF", "EF", "EF"],
    Mei:       ["EF", "EF", "EF", "CAD"],
    Juni:      ["SAS", "SAS", "RPR", "LIB"],
  };
}

if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

function showToast(msg, type = "success") {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = `fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-xl text-white text-xs font-semibold ${type === "error" ? "bg-red-600" : "bg-emerald-700"}`;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 3400);
}

function escapeHTML(str) {
  if (!str) return "";
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// =========================================================================
// [PAGE 0] AUTH, NAVIGASI SIDEBAR & STEPPER PROGRES
// =========================================================================
function switchAuthMode(mode) {
  authMode = mode;
  document.getElementById("nama-field").classList.toggle("hidden", mode === "login");
  document.getElementById("auth-submit-btn").textContent = mode === "login" ? "Masuk ke Dasbor" : "Daftar Akun Baru";
  document.getElementById("tab-login").className = mode === "login"
    ? "py-2 text-xs font-semibold rounded-lg bg-white text-emerald-700 shadow-sm transition"
    : "py-2 text-xs font-semibold rounded-lg text-slate-600 transition";
  document.getElementById("tab-register").className = mode === "register"
    ? "py-2 text-xs font-semibold rounded-lg bg-white text-emerald-700 shadow-sm transition"
    : "py-2 text-xs font-semibold rounded-lg text-slate-600 transition";
}

document.getElementById("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  if (authMode === "register") {
    const fullName = document.getElementById("auth-nama").value.trim();
    const { error } = await supabaseClient.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
    if (error) return showToast(error.message, "error");
    showToast("Pendaftaran berhasil! Silakan masuk.");
    switchAuthMode("login");
  } else {
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) return showToast(error.message, "error");
  }
});

supabaseClient.auth.onAuthStateChange(async (_event, session) => {
  if (session?.user) {
    currentUser = session.user;
    document.getElementById("auth-section").classList.add("hidden");
    document.getElementById("app-section").classList.remove("hidden");
    const nama = currentUser.user_metadata?.full_name || currentUser.email;
    document.getElementById("user-display-name").textContent = nama;
    document.getElementById("welcome-name").textContent = nama.split(",")[0];
    const today = new Date().toISOString().split("T")[0];
    document.getElementById("jurnal-tanggal").value = today;
    document.getElementById("absensi-tanggal").value = today;
    renderPromesBrushBar();
    renderPromesGrids();
    await Promise.all([fetchProfil(), fetchMapel(), fetchKaldik(), fetchJadwal(), fetchProgressStats(), fetchJurnal(), fetchSiswa()]);
    await Promise.all([fetchAbsensi(), fetchNilai()]);
    renderPipelineStepper("beranda");
    lucide.createIcons();
  } else {
    currentUser = null;
    document.getElementById("auth-section").classList.remove("hidden");
    document.getElementById("app-section").classList.add("hidden");
    lucide.createIcons();
  }
});

async function handleLogout() { await supabaseClient.auth.signOut(); }
function toggleSidebar() {
  document.getElementById("sidebar").classList.toggle("-translate-x-full");
  document.getElementById("sidebar-backdrop").classList.toggle("hidden");
}

function switchView(viewName) {
  document.querySelectorAll(".view-section").forEach((el) => el.classList.add("hidden"));
  document.getElementById(`view-${viewName}`)?.classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.className = "nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-emerald-50/60 hover:text-emerald-700";
  });
  const active = document.getElementById(`nav-${viewName}`);
  if (active) active.className = "nav-item nav-active w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700";
  const showStepper = ["beranda", "mapel", "atp", "kaldik", "rpe", "prota"].includes(viewName);
  document.getElementById("pipeline-stepper-wrap").classList.toggle("hidden", !showStepper);
  if (showStepper) renderPipelineStepper(viewName);
  if (window.innerWidth < 1024) {
    document.getElementById("sidebar").classList.add("-translate-x-full");
    document.getElementById("sidebar-backdrop").classList.add("hidden");
  }
  lucide.createIcons();
}

async function fetchProgressStats() {
  const [atpRes, dokRes] = await Promise.all([
    supabaseClient.from("atp_tp").select("id", { count: "exact", head: true }),
    supabaseClient.from("dokumen_perangkat").select("jenis_dokumen"),
  ]);
  allAtpCount = atpRes.count || 0;
  const doks = dokRes.data || [];
  perangkatCounts = {
    rpe: doks.filter((d) => d.jenis_dokumen === "RPE").length,
    prota: doks.filter((d) => d.jenis_dokumen === "PROTA_PROMES").length,
  };
  renderPipelineStepper(currentActiveViewId());
}

function currentActiveViewId() {
  const vis = [...document.querySelectorAll(".view-section")].find((el) => !el.classList.contains("hidden"));
  return vis ? vis.id.replace("view-", "") : "beranda";
}

function renderPipelineStepper(activeView) {
  const steps = [
    { key: "mapel",  num: 1, title: "Upload CP",        done: mapelList.length > 0,                        desc: `${mapelList.length} mapel` },
    { key: "atp",    num: 2, title: "TP & ATP (SOLO)",  done: allAtpCount > 0,                             desc: `${allAtpCount} TP` },
    { key: "kaldik", num: 3, title: "Kaldik & Jadwal",  done: kaldikList.length > 0 && jadwalList.length > 0, desc: `${kaldikList.length} kaldik • ${jadwalList.length} jdwl` },
    { key: "rpe",    num: 4, title: "Susun RPE",        done: perangkatCounts.rpe > 0,                     desc: `${perangkatCounts.rpe} dok.` },
    { key: "prota",  num: 5, title: "Prota & Promes",   done: perangkatCounts.prota > 0,                   desc: `${perangkatCounts.prota} dok.` },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  document.getElementById("pipeline-progress-badge").textContent = `${doneCount}/5 Tahap Selesai`;
  document.getElementById("pipeline-stepper").innerHTML = steps.map((s) => {
    const isAct = activeView === s.key;
    const baseCls = isAct
      ? "bg-emerald-50 border-emerald-500 text-emerald-900 shadow-sm"
      : (s.done ? "bg-emerald-50/40 border-emerald-200 text-emerald-800 hover:bg-emerald-50" : "bg-slate-50 border-slate-200 text-slate-600 hover:border-emerald-300");
    const dotCls = s.done
      ? "bg-emerald-600 text-white"
      : (isAct ? "bg-emerald-600 text-white step-active-ring" : "bg-slate-200 text-slate-600");
    return `
      <button onclick="switchView('${s.key}')" class="card-hover border rounded-xl px-2.5 py-2 flex items-center gap-2 text-left transition ${baseCls}">
        <span class="w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${dotCls}">${s.done ? "✓" : s.num}</span>
        <span class="min-w-0">
          <span class="block text-[11px] font-bold truncate">${s.title}</span>
          <span class="block text-[10px] opacity-75 truncate">${s.desc}</span>
        </span>
      </button>
    `;
  }).join("");
}

function quickAI(jenis) {
  document.getElementById("ai-jenis").value = jenis;
  switchView("ai");
}

// =========================================================================
// [MENU 1] MATA PELAJARAN & UPLOAD DOKUMEN CP
// =========================================================================
async function fetchMapel() {
  const { data } = await supabaseClient.from("mata_pelajaran").select("*").order("created_at", { ascending: true });
  mapelList = data || [];
  renderMapelGrid();
  syncMapelDropdowns();
  renderPipelineStepper(currentActiveViewId());
}

function syncMapelDropdowns() {
  const opts = `<option value="">-- Pilih Mata Pelajaran --</option>` +
    mapelList.map((m) => `<option value="${m.id}">${escapeHTML(m.nama_mapel)} (${escapeHTML(m.fase)} • ${escapeHTML(m.kelas)} • ${m.jp_per_minggu} JP)</option>`).join("");
  ["jadwal-mapel-id", "rpe-mapel-id", "atp-mapel-id", "prota-mapel-id", "ai-mapel-picker"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) { const prev = el.value; el.innerHTML = opts; if (prev) el.value = prev; }
  });
}

function renderMapelGrid() {
  const grid = document.getElementById("mapel-grid");
  if (!mapelList.length) {
    grid.innerHTML = `<div class="col-span-full bg-white p-8 rounded-2xl border border-dashed border-slate-300 text-center text-xs text-slate-400">Belum ada mata pelajaran. Klik <strong>+ Tambah Mapel</strong> di kanan atas untuk memulai Tahap 1.</div>`;
    return;
  }
  grid.innerHTML = mapelList.map((m) => `
    <div class="card-hover glow-card bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-3">
      <div class="space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">${escapeHTML(m.fase)} • ${escapeHTML(m.jp_per_minggu)} JP/Minggu</span>
            <h3 class="text-sm font-bold text-slate-900 mt-1">${escapeHTML(m.nama_mapel)}</h3>
            <p class="text-[11px] text-slate-500">Kelas: ${escapeHTML(m.kelas)} &bull; TA ${escapeHTML(m.tahun_ajaran || "2026/2027")}</p>
          </div>
          <div class="flex items-center gap-1">
            <button onclick="openMapelModal('${m.id}')" class="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50"><i data-lucide="pencil" class="w-4 h-4"></i></button>
            <button onclick="deleteMapel('${m.id}')" class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
          </div>
        </div>
        <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px] text-slate-500 line-clamp-3">${escapeHTML(m.isi_cp)}</div>
      </div>
      <button onclick="jumpMapelToATP('${m.id}')" class="btn-fx w-full py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold">Lanjut Susun TP & ATP →</button>
    </div>
  `).join("");
  lucide.createIcons();
}

function jumpMapelToATP(id) {
  switchView("atp");
  document.getElementById("atp-mapel-id").value = id;
  onSelectATPMapel();
}

function openMapelModal(id = null) {
  document.getElementById("mapel-form").reset();
  document.getElementById("mapel-id").value = "";
  document.getElementById("mapel-modal-title").textContent = id ? "Edit Mata Pelajaran & CP" : "Tambah Mata Pelajaran & CP";
  if (id) {
    const m = mapelList.find((x) => x.id === id);
    if (m) {
      document.getElementById("mapel-id").value = m.id;
      document.getElementById("mapel-nama").value = m.nama_mapel;
      document.getElementById("mapel-fase").value = m.fase;
      document.getElementById("mapel-kelas").value = m.kelas;
      document.getElementById("mapel-jp").value = m.jp_per_minggu;
      document.getElementById("mapel-ta").value = m.tahun_ajaran || "2026/2027";
      document.getElementById("mapel-nama-file").value = m.nama_file_cp || "";
      document.getElementById("mapel-isi-cp").value = m.isi_cp;
    }
  }
  document.getElementById("mapel-modal").classList.remove("hidden");
  lucide.createIcons();
}
function closeMapelModal() { document.getElementById("mapel-modal").classList.add("hidden"); }

async function extractTextFromFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".txt")) return await file.text();
  if (name.endsWith(".docx") && window.mammoth) {
    const res = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return res.value;
  }
  if (name.endsWith(".pdf") && window.pdfjsLib) {
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    let text = "";
    for (let i = 1; i <= Math.min(pdf.numPages, 35); i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      text += content.items.map((it) => it.str).join(" ") + "\n";
    }
    return text;
  }
  return "";
}

async function handleCPFileUpload(e) {
  const file = e.target.files[0]; if (!file) return;
  showToast("Membaca dokumen CP...");
  const text = await extractTextFromFile(file);
  if (text.trim()) {
    document.getElementById("mapel-nama-file").value = file.name;
    document.getElementById("mapel-isi-cp").value = text.trim();
    showToast("Teks CP berhasil diekstrak!");
  } else showToast("Gagal membaca file.", "error");
}

document.getElementById("mapel-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("mapel-id").value;
  const payload = {
    user_id: currentUser.id,
    nama_mapel: document.getElementById("mapel-nama").value.trim(),
    fase: document.getElementById("mapel-fase").value,
    kelas: document.getElementById("mapel-kelas").value.trim(),
    jp_per_minggu: Number(document.getElementById("mapel-jp").value) || 2,
    tahun_ajaran: document.getElementById("mapel-ta").value.trim(),
    nama_file_cp: document.getElementById("mapel-nama-file").value || "Input Manual",
    isi_cp: document.getElementById("mapel-isi-cp").value.trim(),
  };
  const { error } = id
    ? await supabaseClient.from("mata_pelajaran").update(payload).eq("id", id)
    : await supabaseClient.from("mata_pelajaran").insert([payload]);
  if (error) return showToast(error.message, "error");
  closeMapelModal(); showToast("Mapel & CP tersimpan!"); fetchMapel();
});

async function deleteMapel(id) {
  if (!confirm("Hapus mata pelajaran ini?")) return;
  await supabaseClient.from("mata_pelajaran").delete().eq("id", id);
  fetchMapel();
}

// =========================================================================
// [MENU 2] TAHAP 2 — TP & ATP (ELEMEN > CP > TP > ATP, TAKSONOMI SOLO)
// =========================================================================
async function onSelectATPMapel() {
  const mapelId = document.getElementById("atp-mapel-id").value;
  if (!mapelId) { atpList = []; renderATPView(); return; }
  const { data } = await supabaseClient.from("atp_tp").select("*").eq("mapel_id", mapelId).order("urutan", { ascending: true });
  atpList = data || [];
  renderATPView();
}

document.getElementById("atp-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelObj = mapelList.find((m) => m.id === document.getElementById("atp-mapel-id").value);
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu!", "error");
  if (atpList.length && !confirm("Analisis ulang akan mengganti daftar ATP mapel ini. Lanjutkan?")) return;
  const btn = document.getElementById("btn-generate-atp");
  btn.disabled = true; btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Mengaudit CP...</span>`;
  lucide.createIcons();
  try {
    const res = await fetch("/api/ai", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "ATP",
        mapel: mapelObj.nama_mapel,
        kelas: mapelObj.kelas,
        fase: mapelObj.fase,
        jpPerMinggu: mapelObj.jp_per_minggu,
        referensiCP: mapelObj.isi_cp,
        topik: document.getElementById("atp-topik-konteks").value.trim(),
        jumlahTP: document.getElementById("atp-jumlah-tp").value.trim(),
        detail: document.getElementById("atp-catatan").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    await supabaseClient.from("atp_tp").delete().eq("mapel_id", mapelObj.id);
    const rows = (data.items || []).map((it, idx) => ({
      user_id: currentUser.id,
      mapel_id: mapelObj.id,
      urutan: idx + 1,
      kode_tp: it.kode_tp || `TP-${String(idx + 1).padStart(2, "0")}`,
      semester: it.semester === "Genap" ? "Genap" : "Ganjil",
      elemen: it.elemen || "-",
      capaian_pembelajaran: it.capaian_pembelajaran || "-",
      level_solo: it.level_solo || "Relational",
      tujuan_pembelajaran: it.tujuan_pembelajaran || "-",
      topik_materi: it.topik_materi || "-",
      strategi_model: it.strategi_model || "PjBL",
      metode_pembelajaran: it.metode_pembelajaran || "Diskusi & Praktik",
      alokasi_jp: Number(it.alokasi_jp) || mapelObj.jp_per_minggu || 4,
    }));
    const { error } = await supabaseClient.from("atp_tp").insert(rows);
    if (error) throw new Error(error.message);
    showToast(`Berhasil menyusun ${rows.length} TP (${(data.ringkasan_elemen || []).length || "terdeteksi"} elemen resmi)!`);
    await Promise.all([onSelectATPMapel(), fetchProgressStats()]);
  } catch (err) { showToast(err.message, "error"); }
  finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Analisis Kritis CP → ATP</span>`;
    lucide.createIcons();
  }
});

function renderATPView() {
  const flowEl = document.getElementById("atp-flow-container");
  const tbody = document.getElementById("atp-tbody");
  const auditWrap = document.getElementById("atp-elemen-audit");
  const badgesEl = document.getElementById("atp-elemen-badges");

  const totalJP = atpList.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const ganjilJP = atpList.filter((x) => x.semester === "Ganjil").reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const genapJP = atpList.filter((x) => x.semester === "Genap").reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  document.getElementById("atp-stat-total").textContent = `Total: ${atpList.length} TP (${totalJP} JP)`;
  document.getElementById("atp-stat-ganjil").textContent = `Ganjil: ${ganjilJP} JP`;
  document.getElementById("atp-stat-genap").textContent = `Genap: ${genapJP} JP`;
  document.getElementById("btn-word-atp").disabled = atpList.length === 0;

  if (!atpList.length) {
    auditWrap.classList.add("hidden");
    flowEl.innerHTML = `<p class="text-slate-400">Belum ada alur TP.</p>`;
    tbody.innerHTML = `<tr><td colspan="9" class="p-6 text-center text-slate-400">Belum ada data ATP. Pilih mapel lalu klik <strong>Analisis Kritis CP → ATP</strong>.</td></tr>`;
    return;
  }

  // Audit elemen unik agar guru langsung lihat jumlah elemen sebenarnya
  const uniqueElemen = [...new Set(atpList.map((x) => (x.elemen || "-").trim()))];
  auditWrap.classList.remove("hidden");
  badgesEl.innerHTML = uniqueElemen.map((el) => `<span class="px-2.5 py-1 rounded-full bg-white border border-emerald-300 text-emerald-900 font-semibold text-[11px]">${escapeHTML(el)}</span>`).join("") +
    `<span class="px-2 py-1 text-[11px] font-bold text-emerald-700">(${uniqueElemen.length} elemen unik)</span>`;

  // Flowchart Grid 3 Kolom dengan Kotak & Anak Panah
  let gridHtml = `<table class="w-full border-separate" style="border-spacing:6px"><tbody>`;
  for (let i = 0; i < atpList.length; i += 3) {
    const chunk = atpList.slice(i, i + 3);
    gridHtml += `<tr>`;
    chunk.forEach((it, idx) => {
      const bg = it.semester === "Ganjil" ? "bg-emerald-50 border-emerald-300" : "bg-teal-50 border-teal-300";
      gridHtml += `<td class="border-2 rounded-xl p-2.5 align-top w-[30%] ${bg}">
        <div class="text-[10px] font-bold text-slate-700 flex justify-between"><span>${escapeHTML(it.kode_tp)} • ${escapeHTML(it.semester)}</span><span>${it.alokasi_jp} JP</span></div>
        <div class="text-[11px] font-semibold text-slate-900 mt-1">${escapeHTML(it.topik_materi)}</div>
        <div class="text-[10px] text-slate-600 mt-0.5">${escapeHTML(it.elemen)} &bull; <strong>${escapeHTML(it.level_solo)}</strong></div>
      </td>`;
      if (idx < chunk.length - 1) gridHtml += `<td class="text-center font-bold text-emerald-600 text-base w-[5%]">➔</td>`;
    });
    gridHtml += `</tr>`;
    if (i + 3 < atpList.length) gridHtml += `<tr><td colspan="5" class="text-center text-emerald-600 font-bold text-sm">⬇</td></tr>`;
  }
  gridHtml += `</tbody></table>`;
  flowEl.innerHTML = gridHtml;

  // Tabel Matriks 7 Kolom
  tbody.innerHTML = atpList.map((it, idx) => `
    <tr class="hover:bg-slate-50 align-top">
      <td class="p-2.5 font-bold whitespace-nowrap">#${idx + 1}
        <button onclick="moveATPItem(${idx},-1)" ${idx===0?"disabled":""} class="px-0.5 hover:text-emerald-700 disabled:opacity-30">↑</button>
        <button onclick="moveATPItem(${idx},1)" ${idx===atpList.length-1?"disabled":""} class="px-0.5 hover:text-emerald-700 disabled:opacity-30">↓</button>
        <br><span class="text-[10px] px-1.5 py-0.5 rounded font-bold ${it.semester==="Ganjil"?"bg-emerald-100 text-emerald-800":"bg-teal-100 text-teal-800"}">${escapeHTML(it.semester)}</span>
      </td>
      <td class="p-2.5 font-semibold text-emerald-900">${escapeHTML(it.elemen)}</td>
      <td class="p-2.5 text-[11px] text-slate-600">${escapeHTML(it.capaian_pembelajaran)}</td>
      <td class="p-2.5"><strong>${escapeHTML(it.kode_tp)}</strong> <span class="text-[10px] bg-amber-100 text-amber-800 px-1.5 rounded font-semibold">${escapeHTML(it.level_solo)}</span><p class="mt-1">${escapeHTML(it.tujuan_pembelajaran)}</p></td>
      <td class="p-2.5">${escapeHTML(it.topik_materi)}</td>
      <td class="p-2.5">${escapeHTML(it.strategi_model)}</td>
      <td class="p-2.5">${escapeHTML(it.metode_pembelajaran)}</td>
      <td class="p-2.5 text-center font-bold whitespace-nowrap">${it.alokasi_jp} JP</td>
      <td class="p-2.5 text-center whitespace-nowrap">
        <button onclick="openATPModal('${it.id}')" class="text-amber-600 font-semibold mr-1.5">Edit</button>
        <button onclick="deleteATPItem('${it.id}')" class="text-red-600 font-semibold">Hapus</button>
      </td>
    </tr>
  `).join("");
}

function openATPModal(id = null) {
  const mapelId = document.getElementById("atp-mapel-id").value;
  if (!mapelId) return showToast("Pilih mata pelajaran dulu.", "error");
  document.getElementById("atp-item-form").reset();
  document.getElementById("atp-item-id").value = "";
  document.getElementById("atp-item-kode").value = `TP-${String(atpList.length + 1).padStart(2, "0")}`;
  document.getElementById("atp-item-urutan").value = atpList.length + 1;
  document.getElementById("atp-item-jp").value = mapelList.find((m) => m.id === mapelId)?.jp_per_minggu || 4;
  if (id) {
    const it = atpList.find((x) => x.id === id);
    if (it) {
      document.getElementById("atp-item-id").value = it.id;
      document.getElementById("atp-item-kode").value = it.kode_tp;
      document.getElementById("atp-item-urutan").value = it.urutan;
      document.getElementById("atp-item-semester").value = it.semester;
      document.getElementById("atp-item-jp").value = it.alokasi_jp;
      document.getElementById("atp-item-elemen").value = it.elemen;
      document.getElementById("atp-item-solo").value = it.level_solo;
      document.getElementById("atp-item-cp").value = it.capaian_pembelajaran;
      document.getElementById("atp-item-tp").value = it.tujuan_pembelajaran;
      document.getElementById("atp-item-materi").value = it.topik_materi;
      document.getElementById("atp-item-strategi").value = it.strategi_model;
      document.getElementById("atp-item-metode").value = it.metode_pembelajaran;
    }
  }
  document.getElementById("atp-modal").classList.remove("hidden");
}
function closeATPModal() { document.getElementById("atp-modal").classList.add("hidden"); }

document.getElementById("atp-item-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("atp-item-id").value;
  const payload = {
    user_id: currentUser.id, mapel_id: document.getElementById("atp-mapel-id").value,
    kode_tp: document.getElementById("atp-item-kode").value.trim(),
    urutan: Number(document.getElementById("atp-item-urutan").value) || 1,
    semester: document.getElementById("atp-item-semester").value,
    alokasi_jp: Number(document.getElementById("atp-item-jp").value) || 2,
    elemen: document.getElementById("atp-item-elemen").value.trim(),
    level_solo: document.getElementById("atp-item-solo").value,
    capaian_pembelajaran: document.getElementById("atp-item-cp").value.trim(),
    tujuan_pembelajaran: document.getElementById("atp-item-tp").value.trim(),
    topik_materi: document.getElementById("atp-item-materi").value.trim(),
    strategi_model: document.getElementById("atp-item-strategi").value.trim(),
    metode_pembelajaran: document.getElementById("atp-item-metode").value.trim(),
  };
  const { error } = id
    ? await supabaseClient.from("atp_tp").update(payload).eq("id", id)
    : await supabaseClient.from("atp_tp").insert([payload]);
  if (error) return showToast(error.message, "error");
  closeATPModal(); showToast("TP disimpan!"); await Promise.all([onSelectATPMapel(), fetchProgressStats()]);
});

async function moveATPItem(idx, dir) {
  const t = idx + dir; if (t < 0 || t >= atpList.length) return;
  await Promise.all([
    supabaseClient.from("atp_tp").update({ urutan: t + 1 }).eq("id", atpList[idx].id),
    supabaseClient.from("atp_tp").update({ urutan: idx + 1 }).eq("id", atpList[t].id),
  ]);
  await onSelectATPMapel();
}
async function deleteATPItem(id) {
  if (!confirm("Hapus TP ini?")) return;
  await supabaseClient.from("atp_tp").delete().eq("id", id);
  await Promise.all([onSelectATPMapel(), fetchProgressStats()]);
}

function downloadATPWord() {
  const mapelObj = mapelList.find((m) => m.id === document.getElementById("atp-mapel-id").value);
  if (!mapelObj || !atpList.length) return;
  const totalJP = atpList.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const flowRows = [];
  for (let i = 0; i < atpList.length; i += 3) {
    const chunk = atpList.slice(i, i + 3);
    let tr = "<tr>";
    chunk.forEach((it, idx) => {
      const bg = it.semester === "Ganjil" ? "#ecfdf5" : "#f0fdfa";
      tr += `<td style="border:1.5px solid #059669;background:${bg};padding:6px;width:30%;vertical-align:top;"><strong>${escapeHTML(it.kode_tp)} (${escapeHTML(it.semester)}, ${it.alokasi_jp} JP)</strong><br>${escapeHTML(it.topik_materi)}<br><em>${escapeHTML(it.elemen)} • ${escapeHTML(it.level_solo)}</em></td>`;
      if (idx < chunk.length - 1) tr += `<td style="border:none;text-align:center;font-weight:bold;width:5%;">➔</td>`;
    });
    tr += "</tr>";
    flowRows.push(tr);
    if (i + 3 < atpList.length) flowRows.push(`<tr><td colspan="5" style="border:none;text-align:center;font-weight:bold;">⬇</td></tr>`);
  }
  const bodyRows = atpList.map((it) => `<tr>
    <td>${escapeHTML(it.elemen)}</td><td>${escapeHTML(it.capaian_pembelajaran)}</td>
    <td><strong>${escapeHTML(it.kode_tp)}</strong> (${escapeHTML(it.level_solo)})<br>${escapeHTML(it.tujuan_pembelajaran)}</td>
    <td>${escapeHTML(it.topik_materi)}</td><td>${escapeHTML(it.strategi_model)}</td>
    <td>${escapeHTML(it.metode_pembelajaran)}</td><td style="text-align:center;">${it.alokasi_jp} JP<br><em>(${escapeHTML(it.semester)})</em></td>
  </tr>`).join("");
  const htmlBody = `<h3 style="text-align:center;">ALUR TUJUAN PEMBELAJARAN (ATP)</h3>
    <p><strong>Mata Pelajaran:</strong> ${escapeHTML(mapelObj.nama_mapel)} &nbsp;|&nbsp; <strong>Fase/Kelas:</strong> ${escapeHTML(mapelObj.fase)}/${escapeHTML(mapelObj.kelas)} &nbsp;|&nbsp; <strong>Total:</strong> ${totalJP} JP</p>
    <h4>I. VISUAL ALUR TUJUAN PEMBELAJARAN (1 FASE)</h4>
    <table style="border-collapse:separate;border-spacing:4px;">${flowRows.join("")}</table>
    <h4>II. MATRIKS RINCIAN 7 KOLOM (ELEMEN → CP → TP → ATP)</h4>
    <table><thead><tr><th>Elemen</th><th>CP</th><th>Kode & TP (SOLO)</th><th>Materi</th><th>Strategi/Model</th><th>Metode</th><th>Alokasi JP</th></tr></thead><tbody>${bodyRows}</tbody></table>`;
  exportRawWord(htmlBody, `ATP_${mapelObj.nama_mapel.replace(/\s+/g, "_")}`, true);
}

// =========================================================================
// [MENU 3] TAHAP 3 — KALDIK & JADWAL MENGAJAR GURU
// =========================================================================
async function fetchKaldik() {
  const { data } = await supabaseClient.from("dokumen_kaldik").select("*").order("created_at", { ascending: false });
  kaldikList = data || [];
  document.getElementById("rpe-kaldik-id").innerHTML = `<option value="">-- Kaldik Standar --</option>` +
    kaldikList.map((k) => `<option value="${k.id}">${escapeHTML(k.nama_kaldik)}</option>`).join("");
  document.getElementById("kaldik-list").innerHTML = kaldikList.length
    ? kaldikList.map((k) => `<div class="flex justify-between items-center p-2 rounded-xl bg-slate-50"><a href="${escapeHTML(k.link_drive)}" target="_blank" class="text-blue-600 font-semibold truncate">🔗 ${escapeHTML(k.nama_kaldik)}</a><button onclick="deleteKaldik('${k.id}')" class="text-red-500"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button></div>`).join("")
    : `<p class="text-slate-400">Belum ada Kaldik.</p>`;
  renderPipelineStepper(currentActiveViewId());
  lucide.createIcons();
}

async function handleKaldikFileRead(e) {
  const file = e.target.files[0]; if (!file) return;
  const text = await extractTextFromFile(file);
  if (text.trim()) { document.getElementById("kaldik-catatan").value = text.trim().slice(0, 6000); showToast("Teks Kaldik terbaca!"); }
}

document.getElementById("kaldik-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser.id,
    nama_kaldik: document.getElementById("kaldik-nama").value.trim(),
    tahun_ajaran: document.getElementById("kaldik-ta").value.trim(),
    semester: document.getElementById("kaldik-semester").value,
    link_drive: document.getElementById("kaldik-link").value.trim(),
    catatan_minggu_efektif: document.getElementById("kaldik-catatan").value.trim(),
  };
  const { error } = await supabaseClient.from("dokumen_kaldik").insert([payload]);
  if (error) return showToast(error.message, "error");
  document.getElementById("kaldik-form").reset(); showToast("Kaldik disimpan!"); fetchKaldik();
});
async function deleteKaldik(id) { await supabaseClient.from("dokumen_kaldik").delete().eq("id", id); fetchKaldik(); }

async function fetchJadwal() {
  const { data } = await supabaseClient.from("jadwal_guru").select("*").order("created_at", { ascending: true });
  jadwalList = data || [];
  const totalJP = jadwalList.reduce((acc, j) => acc + (Number(j.jumlah_jam) || 0), 0);
  document.getElementById("jadwal-total-jp").textContent = `Total: ${totalJP} JP`;
  document.getElementById("jadwal-list").innerHTML = jadwalList.length
    ? jadwalList.map((j) => `<div class="flex justify-between items-center p-2 rounded-xl bg-slate-50"><div><p class="font-bold">${escapeHTML(j.hari)} (${escapeHTML(j.jam_ke)}) • ${j.jumlah_jam} JP</p><p class="text-[10px] text-slate-500">${escapeHTML(j.nama_mapel)} — ${escapeHTML(j.kelas)}</p></div><button onclick="deleteJadwal('${j.id}')" class="text-red-500"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button></div>`).join("")
    : `<p class="text-slate-400">Belum ada jadwal.</p>`;
  renderPipelineStepper(currentActiveViewId());
  lucide.createIcons();
}

document.getElementById("jadwal-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelObj = mapelList.find((m) => m.id === document.getElementById("jadwal-mapel-id").value);
  if (!mapelObj) return showToast("Pilih mapel!", "error");
  const { error } = await supabaseClient.from("jadwal_guru").insert([{
    user_id: currentUser.id, mapel_id: mapelObj.id, nama_mapel: mapelObj.nama_mapel,
    kelas: document.getElementById("jadwal-kelas").value.trim(),
    hari: document.getElementById("jadwal-hari").value,
    jam_ke: document.getElementById("jadwal-jam-ke").value.trim(),
    jumlah_jam: Number(document.getElementById("jadwal-jumlah-jp").value) || 2,
  }]);
  if (error) return showToast(error.message, "error");
  document.getElementById("jadwal-form").reset(); showToast("Jadwal ditambah!"); fetchJadwal();
});
async function deleteJadwal(id) { await supabaseClient.from("jadwal_guru").delete().eq("id", id); fetchJadwal(); }

// =========================================================================
// [MENU 4] TAHAP 4 — RPE (RINCIAN PEKAN EFEKTIF)
// =========================================================================
document.getElementById("rpe-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelObj = mapelList.find((m) => m.id === document.getElementById("rpe-mapel-id").value);
  if (!mapelObj) return showToast("Pilih mapel!", "error");
  const kaldikObj = kaldikList.find((k) => k.id === document.getElementById("rpe-kaldik-id").value) || kaldikList[0];
  const { data: tpData } = await supabaseClient.from("atp_tp").select("*").eq("mapel_id", mapelObj.id).order("urutan", { ascending: true });
  const atpRingkas = (tpData || []).map((x) => `${x.kode_tp} (${x.semester}, ${x.alokasi_jp} JP): ${x.topik_materi}`).join("\n");

  const btn = document.getElementById("btn-generate-rpe");
  btn.disabled = true; btn.textContent = "Memproses RPE...";
  try {
    const res = await fetch("/api/ai", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "RPE", mapel: mapelObj.nama_mapel, kelas: mapelObj.kelas, fase: mapelObj.fase,
        jpPerMinggu: mapelObj.jp_per_minggu, semester: document.getElementById("rpe-semester").value,
        tahunAjaran: mapelObj.tahun_ajaran,
        jadwalTeks: jadwalList.filter((j) => j.mapel_id === mapelObj.id).map((j) => `${j.hari} (${j.kelas}, ${j.jumlah_jam} JP)`).join("; "),
        kaldikTeks: kaldikObj?.catatan_minggu_efektif || "", referensiCP: mapelObj.isi_cp, atpRingkas,
        detail: document.getElementById("rpe-catatan").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    document.getElementById("rpe-output").innerHTML = data.result;
    document.getElementById("btn-word-rpe").disabled = false;
    await supabaseClient.from("dokumen_perangkat").insert([{
      user_id: currentUser.id, mapel_id: mapelObj.id, jenis_dokumen: "RPE",
      judul_dokumen: `RPE ${mapelObj.nama_mapel}`, konten_html: data.result,
    }]);
    await fetchProgressStats();
    showToast("RPE berhasil dibuat!");
  } catch (err) { showToast(err.message, "error"); }
  finally { btn.disabled = false; btn.textContent = "Proses RPE Sekarang"; }
});

// =========================================================================
// [MENU 5] TAHAP 5 — PROTA & PROMES 1 TAHUN (ENGINE DETERMINISTIK PRESISI)
// =========================================================================
const jpPerMingguAktif = ambilJPPerMingguGuru(mapelTerpilih, jadwalMapelTerpilih);
const kapasitasKBM = jumlahPekanEfektif * jpPerMingguAktif;
const hasilFit = paskanAlokasiTPKeKapasitas(daftarTPSemester, kapasitasKBM, jpPerMingguAktif);

if (hasilFit.error) {
  alert(hasilFit.error);
  return;
}
// Render baris matriks memakai hasilFit.tpAktif (tampilkan tp.catatan_penyesuaian sebagai badge kecil)
// Jika hasilFit.tpDikeluarkan.length > 0, tampilkan kotak info daftar TP yang dikurangi/digeser ke semester berikut
/**
 * Mengambil JP per minggu aktif murni dari input pengajar
 * (prioritas: total jadwal_guru untuk mapel tsb -> kolom jp_per_minggu di mata_pelajaran).
 * Tidak mengasumsikan angka tetap (mis. 6 JP).
 */
function ambilJPPerMingguGuru(mapelObj, daftarJadwalMapel = []) {
  const jpJadwal = Array.isArray(daftarJadwalMapel)
    ? daftarJadwalMapel.reduce((sum, item) => sum + (Number(item.jumlah_jp) || 0), 0)
    : 0;
  if (jpJadwal > 0) return jpJadwal;

  const jpMapel = Number(mapelObj?.jp_per_minggu) || 0;
  return jpMapel > 0 ? jpMapel : 0;
}

/**
 * Menyeimbangkan alokasi JP daftar TP per semester agar PAS dengan Kapasitas KBM.
 * - Kelebihan JP (total < kapasitas): tambah JP tiap TP merata kelipatan jpInputGuru.
 * - Kekurangan JP (total > kapasitas): pangkas TP terbesar dulu (sisakan min 1 pertemuan),
 *   lalu keluarkan TP paling akhir jika kapasitas tetap tidak cukup agar KBM tidak berat.
 */
function paskanAlokasiTPKeKapasitas(daftarTP, kapasitasJP, jpInputGuru) {
  const step = Number(jpInputGuru);
  if (!Number.isFinite(step) || step <= 0) {
    return {
      error: "Jumlah JP per minggu belum diisi. Lengkapi dulu di Submenu 1 (Mapel) atau Submenu 2b (Jadwal Guru).",
      tpAktif: [],
      tpDikeluarkan: [],
      totalAwal: 0,
      totalAkhir: 0,
      selisihAwal: 0,
      selisihAkhir: 0,
    };
  }

  const target = Math.max(0, Number(kapasitasJP) || 0);
  const rawList = Array.isArray(daftarTP) ? daftarTP : [];
  const totalAwal = rawList.reduce((acc, tp) => acc + (Number(tp.alokasi_jp) || 0), 0);

  const aktif = rawList.map((tp, idx) => {
    const nilaiAwal = Number(tp.alokasi_jp) || 0;
    return {
      ...tp,
      _urutanAsli: idx,
      alokasi_jp_awal: nilaiAwal,
      alokasi_jp: nilaiAwal > 0 ? nilaiAwal : step,
      catatan_penyesuaian: "",
    };
  });

  const dikeluarkan = [];
  if (!aktif.length || target === 0) {
    return {
      error: null,
      tpAktif: aktif,
      tpDikeluarkan: dikeluarkan,
      totalAwal,
      totalAkhir: 0,
      selisihAwal: target - totalAwal,
      selisihAkhir: target,
    };
  }

  let total = aktif.reduce((acc, tp) => acc + tp.alokasi_jp, 0);

  // KASUS 1: KELEBIHAN JP -> Tambah JP tiap TP merata per kelipatan input guru
  if (total < target) {
    let sisa = target - total;
    while (sisa >= step) {
      let idxPilih = 0;
      for (let i = 1; i < aktif.length; i++) {
        // Prioritaskan TP ber-JP terkecil; jika seri, pilih TP lebih akhir (aplikasi/proyek)
        if (aktif[i].alokasi_jp <= aktif[idxPilih].alokasi_jp) {
          idxPilih = i;
        }
      }
      aktif[idxPilih].alokasi_jp += step;
      total += step;
      sisa -= step;
    }
    if (sisa > 0) {
      let idxSisa = 0;
      for (let i = 1; i < aktif.length; i++) {
        if (aktif[i].alokasi_jp <= aktif[idxSisa].alokasi_jp) {
          idxSisa = i;
        }
      }
      aktif[idxSisa].alokasi_jp += sisa;
      total += sisa;
    }
  }
  // KASUS 2: KEKURANGAN JP -> Kurangi JP dari TP terbesar dulu, lalu kurangi TP bila masih kurang
  else if (total > target) {
    let kurang = total - target;

    // 2a. Pangkas TP terbesar (sisakan minimal 1 pertemuan = step JP)
    while (kurang > 0) {
      let idxMax = -1;
      for (let i = 0; i < aktif.length; i++) {
        if (aktif[i].alokasi_jp > step) {
          if (idxMax === -1 || aktif[i].alokasi_jp >= aktif[idxMax].alokasi_jp) {
            idxMax = i;
          }
        }
      }
      if (idxMax === -1) break;
      const potong = Math.min(step, aktif[idxMax].alokasi_jp - step, kurang);
      aktif[idxMax].alokasi_jp -= potong;
      total -= potong;
      kurang -= potong;
    }

    // 2b. Jika semua TP sudah 1 pertemuan namun masih kurang, keluarkan TP paling akhir
    while (kurang > 0 && aktif.length > 0) {
      const lepas = aktif.pop();
      lepas.catatan_penyesuaian = `Dikurangi/digeser (${lepas.alokasi_jp_awal} JP awal) karena kapasitas KBM tidak mencukupi.`;
      dikeluarkan.unshift(lepas);
      total -= lepas.alokasi_jp;
      kurang = total - target;
    }

    // Ratakan jika ada selisih kecil akibat kapasitas bukan kelipatan step
    if (total < target && aktif.length > 0) {
      aktif[aktif.length - 1].alokasi_jp += target - total;
      total = target;
    }
  }

  aktif.forEach((tp) => {
    const delta = tp.alokasi_jp - tp.alokasi_jp_awal;
    if (delta > 0) tp.catatan_penyesuaian = `+${delta} JP (awal ${tp.alokasi_jp_awal} JP)`;
    else if (delta < 0) tp.catatan_penyesuaian = `${delta} JP (awal ${tp.alokasi_jp_awal} JP)`;
  });

  return {
    error: null,
    tpAktif: aktif,
    tpDikeluarkan: dikeluarkan,
    totalAwal,
    totalAkhir: total,
    selisihAwal: target - totalAwal,
    selisihAkhir: target - total,
  };
}
function renderPromesBrushBar() {
  document.getElementById("prota-brush-bar").innerHTML = KODE_KEGIATAN.map((k) => {
    const isAct = activeBrush === k.kode;
    return `<button type="button" onclick="selectPromesBrush('${k.kode}')"
      style="background:${k.bg};color:${k.color};border-color:${isAct ? "#0f172a" : k.border};"
      class="px-2.5 py-1 rounded-lg border-2 text-[10px] font-bold transition ${isAct ? "ring-2 ring-emerald-500 scale-105 shadow-sm" : "opacity-85 hover:opacity-100"}">
      ${k.short} — ${k.label}
    </button>`;
  }).join("");
}

function selectPromesBrush(kode) {
  activeBrush = kode;
  renderPromesBrushBar();
}

function savePromesGridToLocal() {
  const mapelId = document.getElementById("prota-mapel-id").value;
  if (mapelId) localStorage.setItem(`promes_grid_${mapelId}`, JSON.stringify(promesGridState));
}

function onSelectProtaMapel() {
  const mapelId = document.getElementById("prota-mapel-id").value;
  const saved = mapelId ? localStorage.getItem(`promes_grid_${mapelId}`) : null;
  promesGridState = saved ? JSON.parse(saved) : getDefaultPromesGrid();
  renderPromesGrids();
}

function renderPromesGrids() {
  const buildMonthCards = (list) => list.map((bulan) => {
    const arr = promesGridState[bulan] || ["EF", "EF", "EF", "EF"];
    const pills = arr.map((kode, idx) => {
      const m = getKodeMeta(kode);
      return `<button type="button" onclick="paintPromesWeek('${bulan}', ${idx})"
        title="M${idx + 1}: ${m.label} (klik untuk ubah ke ${activeBrush})"
        style="background:${m.bg};color:${m.color};border-color:${m.border};"
        class="week-cell-btn flex-1 min-w-[30px] border rounded-md py-1 text-[9.5px] font-extrabold leading-tight">
        <span class="block opacity-60 text-[8px]">M${idx + 1}</span>
        <span>${kode === "EF" ? "✓" : m.short}</span>
      </button>`;
    }).join("");
    return `
      <div class="bg-white border border-slate-200 rounded-xl p-2 space-y-1.5">
        <div class="flex items-center justify-between gap-1">
          <span class="text-[11px] font-bold text-slate-800">${bulan}</span>
          <select onchange="changeMonthWeekCount('${bulan}', Number(this.value))" class="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1 py-0.5">
            <option value="4" ${arr.length === 4 ? "selected" : ""}>4 Mgg</option>
            <option value="5" ${arr.length === 5 ? "selected" : ""}>5 Mgg</option>
          </select>
        </div>
        <div class="flex gap-1">${pills}</div>
      </div>`;
  }).join("");

  document.getElementById("prota-grid-ganjil").innerHTML = buildMonthCards(BULAN_GANJIL);
  document.getElementById("prota-grid-genap").innerHTML = buildMonthCards(BULAN_GENAP);
}

function paintPromesWeek(bulan, idx) {
  promesGridState[bulan][idx] = activeBrush;
  savePromesGridToLocal();
  renderPromesGrids();
}

function changeMonthWeekCount(bulan, count) {
  const arr = [...(promesGridState[bulan] || ["EF", "EF", "EF", "EF"])];
  if (count === 5 && arr.length < 5) arr.push("EF");
  if (count === 4 && arr.length > 4) arr.pop();
  promesGridState[bulan] = arr;
  savePromesGridToLocal();
  renderPromesGrids();
}

function applyDefaultPromesPreset() {
  promesGridState = getDefaultPromesGrid();
  savePromesGridToLocal();
  renderPromesGrids();
  showToast("Preset Kaldik Standar diterapkan!");
}

function clearAllWeeksToEffective() {
  [...BULAN_GANJIL, ...BULAN_GENAP].forEach((b) => {
    promesGridState[b] = Array(promesGridState[b]?.length || 4).fill("EF");
  });
  savePromesGridToLocal();
  renderPromesGrids();
  showToast("Semua minggu diatur Efektif KBM.");
}

async function scanKaldikForPromes() {
  const kaldikObj = kaldikList[0];
  if (!kaldikObj?.catatan_minggu_efektif) {
    return showToast("Upload/isi ringkasan Kaldik di menu 3 terlebih dahulu.", "error");
  }
  const btn = document.getElementById("btn-scan-kaldik-ai");
  btn.disabled = true; btn.textContent = "Membaca Kaldik...";
  try {
    const res = await fetch("/api/ai", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jenis: "SCAN_KALDIK", tahunAjaran: kaldikObj.tahun_ajaran, kaldikTeks: kaldikObj.catatan_minggu_efektif }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    if (data.bulan) {
      [...BULAN_GANJIL, ...BULAN_GENAP].forEach((b) => {
        if (Array.isArray(data.bulan[b]) && (data.bulan[b].length === 4 || data.bulan[b].length === 5)) {
          promesGridState[b] = data.bulan[b].map((c) => (KODE_KEGIATAN.some((k) => k.kode === c) ? c : "EF"));
        }
      });
      savePromesGridToLocal();
      renderPromesGrids();
      showToast("Saran minggu & kegiatan dari Kaldik berhasil diterapkan! Silakan cek ulang.");
    }
  } catch (err) { showToast(err.message, "error"); }
  finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="wand-2" class="w-4 h-4"></i><span>Scan Kaldik via AI</span>`;
    lucide.createIcons();
  }
}

// Engine Distribusi Deterministik: 0 Tabrakan, 0 Kolom Terpotong!
function buildSemesterPromesTable(title, bulanNames, tpItems, jpPerMinggu) {
  const slots = [];
  bulanNames.forEach((b) => {
    const arr = promesGridState[b] || ["EF", "EF", "EF", "EF"];
    arr.forEach((status, wIdx) => slots.push({ bulan: b, minggu: wIdx + 1, status }));
  });
  const totalCols = slots.length;
  const slotTerpakai = Array(totalCols).fill(0);
  const effectiveWeeks = slots.filter((s) => s.status === "EF").length;
  const capacityJP = effectiveWeeks * jpPerMinggu;

  // Distribusikan JP setiap TP HANYA ke slot dengan status === "EF"
  let slotIdx = 0;
  const tpRowsData = tpItems.map((tp) => {
    const targetJP = Number(tp.alokasi_jp) || 0;
    const cells = Array(totalCols).fill(0);
    let sisa = targetJP;
    while (sisa > 0 && slotIdx < totalCols) {
      if (slots[slotIdx].status !== "EF") { slotIdx++; continue; }
      const ruang = jpPerMinggu - slotTerpakai[slotIdx];
      if (ruang <= 0) { slotIdx++; continue; }
      const pakai = Math.min(sisa, ruang);
      cells[slotIdx] = pakai;
      slotTerpakai[slotIdx] += pakai;
      sisa -= pakai;
      if (slotTerpakai[slotIdx] >= jpPerMinggu) slotIdx++;
    }
    return { tp, targetJP, cells, sisaTakTerjadwal: sisa };
  });

  const totalTPJP = tpRowsData.reduce((s, r) => s + r.targetJP, 0);
  const totalTakTerjadwal = tpRowsData.reduce((s, r) => s + r.sisaTakTerjadwal, 0);
  const totalScheduledJP = slotTerpakai.reduce((s, n) => s + n, 0);

  // Header Bulan & Nomor Minggu (jumlah kolom selalu persis totalCols!)
  const monthHeaders = bulanNames.map((b) => {
    const len = (promesGridState[b] || ["EF", "EF", "EF", "EF"]).length;
    return `<th colspan="${len}" style="background:#e2e8f0;text-align:center;">${b}</th>`;
  }).join("");
  const weekHeaders = slots.map((s) => `<th style="background:#f8fafc;text-align:center;min-width:22px;">${s.minggu}</th>`).join("");

  // Baris TP (selain EF dijamin "-" agar tidak pernah tabrakan!)
  const tpBodyHtml = tpRowsData.length ? tpRowsData.map((row, idx) => {
    const tdCells = slots.map((s, cIdx) => {
      if (s.status !== "EF") {
        return `<td style="text-align:center;background:#f8fafc;color:#cbd5e1;">-</td>`;
      }
      const val = row.cells[cIdx];
      return val > 0
        ? `<td style="text-align:center;background:#ecfdf5;color:#065f46;font-weight:bold;">${val}</td>`
        : `<td style="text-align:center;color:#94a3b8;">-</td>`;
    }).join("");
    const sisaNote = row.sisaTakTerjadwal > 0 ? `<br><span style="color:#b91c1c;font-weight:bold;font-size:9px;">(Sisa ${row.sisaTakTerjadwal} JP belum muat!)</span>` : "";
    return `<tr>
      <td style="text-align:center;font-weight:bold;">${idx + 1}</td>
      <td><strong>[${escapeHTML(row.tp.kode_tp)}]</strong> ${escapeHTML(row.tp.topik_materi)}${sisaNote}</td>
      <td style="text-align:center;font-weight:bold;">${row.targetJP} JP</td>
      ${tdCells}
    </tr>`;
  }).join("") : `<tr><td colspan="${3 + totalCols}" style="text-align:center;padding:8px;color:#64748b;">Belum ada TP pada semester ini di menu ATP.</td></tr>`;

  // Baris Kegiatan Tidak Efektif (TAMPILKAN SEMUA kode kegiatan yang ada di semester ini)
  const usedKodes = KODE_KEGIATAN.filter((k) => k.kode !== "EF" && slots.some((s) => s.status === k.kode));
  const nonEfRowsHtml = usedKodes.map((k) => {
    const countMgg = slots.filter((s) => s.status === k.kode).length;
    const tdCells = slots.map((s) => s.status === k.kode
      ? `<td style="text-align:center;background:${k.bg};color:${k.color};font-weight:bold;font-size:9px;">${k.short}</td>`
      : `<td style="text-align:center;color:#cbd5e1;">-</td>`).join("");
    return `<tr>
      <td style="text-align:center;font-weight:bold;background:${k.bg};color:${k.color};">${k.short}</td>
      <td style="font-weight:bold;color:${k.color};">${k.label}</td>
      <td style="text-align:center;font-weight:bold;">${countMgg} Mgg</td>
      ${tdCells}
    </tr>`;
  }).join("");

  // Baris Total JP per Minggu (memverifikasi keseimbangan!)
  const sumCells = slots.map((s, i) => {
    if (s.status !== "EF") {
      const m = getKodeMeta(s.status);
      return `<td style="text-align:center;background:${m.bg};color:${m.color};font-weight:bold;font-size:8.5px;">0</td>`;
    }
    const jp = slotTerpakai[i];
    return `<td style="text-align:center;font-weight:bold;background:${jp > 0 ? "#d1fae5" : "#fef9c3"};color:#0f172a;">${jp}</td>`;
  }).join("");

  const legendHtml = usedKodes.map((k) =>
    `<span style="display:inline-block;margin-right:8px;margin-top:3px;font-size:10px;"><span style="display:inline-block;padding:1px 5px;border:1px solid ${k.border};background:${k.bg};color:${k.color};font-weight:bold;border-radius:3px;">${k.short}</span> ${k.label}</span>`
  ).join("");

  const html = `
    <h3 style="margin-top:18px;">${title}</h3>
    <p style="font-size:11px;margin:2px 0 6px;">
      Total Pekan: <strong>${totalCols} mgg</strong> &nbsp;|&nbsp;
      Pekan Efektif: <strong>${effectiveWeeks} mgg</strong> &nbsp;|&nbsp;
      Pekan Tidak Efektif: <strong>${totalCols - effectiveWeeks} mgg</strong> &nbsp;|&nbsp;
      Kapasitas KBM: <strong>${capacityJP} JP</strong> &nbsp;|&nbsp;
      Kebutuhan TP: <strong>${totalTPJP} JP</strong>
    </p>
    <table class="promes-table" style="width:100%;border-collapse:collapse;">
      <thead>
        <tr>
          <th rowspan="2" style="width:30px;background:#e2e8f0;">No</th>
          <th rowspan="2" style="min-width:210px;background:#e2e8f0;">Tujuan Pembelajaran / Materi & Kegiatan</th>
          <th rowspan="2" style="width:58px;background:#e2e8f0;">Alokasi</th>
          ${monthHeaders}
        </tr>
        <tr>${weekHeaders}</tr>
      </thead>
      <tbody>
        ${tpBodyHtml}
        ${nonEfRowsHtml ? `<tr><td colspan="${3 + totalCols}" style="background:#f1f5f9;font-weight:bold;font-size:10px;padding:3px 6px;">RINCIAN KEGIATAN TIDAK EFEKTIF / AGENDA SEKOLAH / ASESMEN</td></tr>${nonEfRowsHtml}` : ""}
        <tr style="background:#e2e8f0;">
          <td colspan="2" style="text-align:right;font-weight:bold;">Jumlah JP Efektif KBM Terjadwal</td>
          <td style="text-align:center;font-weight:bold;">${totalScheduledJP} JP</td>
          ${sumCells}
        </tr>
      </tbody>
    </table>
    <div style="margin-top:4px;font-size:10px;"><strong>Keterangan Kode:</strong> ${legendHtml || "Seluruh minggu efektif."}</div>
  `;

  return { html, totalCols, effectiveWeeks, capacityJP, totalTPJP, totalScheduledJP, totalTakTerjadwal };
}

async function generateProtaPromes() {
  const mapelId = document.getElementById("prota-mapel-id").value;
  const mapelObj = mapelList.find((m) => m.id === mapelId);
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu!", "error");

  const { data: tpData } = await supabaseClient.from("atp_tp").select("*").eq("mapel_id", mapelId).order("urutan", { ascending: true });
  const tpAll = tpData || [];
  if (!tpAll.length) return showToast("Belum ada data TP di menu 2 (TP & ATP). Susun TP & ATP terlebih dahulu!", "error");

  const tpGanjil = tpAll.filter((x) => x.semester !== "Genap");
  const tpGenap = tpAll.filter((x) => x.semester === "Genap");
  const jpPerMinggu = Number(mapelObj.jp_per_minggu) || 2;

  // Bagian I: PROTA 1 Tahun (Ganjil + Genap)
  const buildProtaRows = (items) => items.map((it, i) => `
    <tr>
      <td style="text-align:center;">${i + 1}</td>
      <td style="text-align:center;font-weight:bold;">${escapeHTML(it.kode_tp)}</td>
      <td>${escapeHTML(it.elemen)}</td>
      <td>${escapeHTML(it.tujuan_pembelajaran)}</td>
      <td>${escapeHTML(it.topik_materi)}</td>
      <td style="text-align:center;font-weight:bold;">${it.alokasi_jp} JP</td>
    </tr>`).join("");

  const jpGanjil = tpGanjil.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const jpGenap = tpGenap.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);

  const protaHtml = `
    <h3 style="text-align:center;margin-top:0;">I. PROGRAM TAHUNAN (PROTA) — TA ${escapeHTML(mapelObj.tahun_ajaran || "2026/2027")}</h3>
    <p style="text-align:center;font-size:11px;margin-bottom:8px;">
      <strong>Mata Pelajaran:</strong> ${escapeHTML(mapelObj.nama_mapel)} &nbsp;|&nbsp;
      <strong>Fase / Kelas:</strong> ${escapeHTML(mapelObj.fase)} / ${escapeHTML(mapelObj.kelas)} &nbsp;|&nbsp;
      <strong>Alokasi Waktu:</strong> ${jpPerMinggu} JP / Minggu
    </p>
    <table>
      <thead><tr><th>No</th><th>Kode</th><th>Elemen Resmi</th><th>Tujuan Pembelajaran (TP)</th><th>Materi / Aspek Terapan</th><th>JP</th></tr></thead>
      <tbody>
        <tr><td colspan="6" style="background:#ecfdf5;font-weight:bold;color:#065f46;">SEMESTER GANJIL</td></tr>
        ${buildProtaRows(tpGanjil)}
        <tr style="background:#f1f5f9;"><td colspan="5" style="text-align:right;font-weight:bold;">Total JP Semester Ganjil</td><td style="text-align:center;font-weight:bold;">${jpGanjil} JP</td></tr>
        <tr><td colspan="6" style="background:#f0fdfa;font-weight:bold;color:#115e59;">SEMESTER GENAP</td></tr>
        ${buildProtaRows(tpGenap)}
        <tr style="background:#f1f5f9;"><td colspan="5" style="text-align:right;font-weight:bold;">Total JP Semester Genap</td><td style="text-align:center;font-weight:bold;">${jpGenap} JP</td></tr>
        <tr style="background:#d1fae5;"><td colspan="5" style="text-align:right;font-weight:bold;">TOTAL JP 1 TAHUN AJARAN</td><td style="text-align:center;font-weight:bold;">${jpGanjil + jpGenap} JP</td></tr>
      </tbody>
    </table>
  `;

  // Bagian II & III: PROMES GANJIL (ATAS) & GENAP (BAWAH)
  const promesGanjil = buildSemesterPromesTable("II. PROGRAM SEMESTER (PROMES) — SEMESTER GANJIL (JULI – DESEMBER)", BULAN_GANJIL, tpGanjil, jpPerMinggu);
  const promesGenap = buildSemesterPromesTable("III. PROGRAM SEMESTER (PROMES) — SEMESTER GENAP (JANUARI – JUNI)", BULAN_GENAP, tpGenap, jpPerMinggu);

  // Bagian IV: Rekapitulasi 1 Tahun
  const rekapHtml = `
    <h4 style="margin-top:16px;">IV. REKAPITULASI KESEIMBANGAN JP 1 TAHUN AJARAN</h4>
    <table>
      <thead><tr><th>Semester</th><th>Pekan Efektif</th><th>Kapasitas KBM (JP)</th><th>Kebutuhan TP (JP)</th><th>Selisih (Cadangan / Kurang)</th></tr></thead>
      <tbody>
        <tr><td>Ganjil (Jul–Des)</td><td style="text-align:center;">${promesGanjil.effectiveWeeks} mgg</td><td style="text-align:center;">${promesGanjil.capacityJP} JP</td><td style="text-align:center;">${promesGanjil.totalTPJP} JP</td><td style="text-align:center;font-weight:bold;">${promesGanjil.capacityJP - promesGanjil.totalTPJP} JP</td></tr>
        <tr><td>Genap (Jan–Jun)</td><td style="text-align:center;">${promesGenap.effectiveWeeks} mgg</td><td style="text-align:center;">${promesGenap.capacityJP} JP</td><td style="text-align:center;">${promesGenap.totalTPJP} JP</td><td style="text-align:center;font-weight:bold;">${promesGenap.capacityJP - promesGenap.totalTPJP} JP</td></tr>
        <tr style="background:#d1fae5;font-weight:bold;"><td>TOTAL 1 TAHUN</td><td style="text-align:center;">${promesGanjil.effectiveWeeks + promesGenap.effectiveWeeks} mgg</td><td style="text-align:center;">${promesGanjil.capacityJP + promesGenap.capacityJP} JP</td><td style="text-align:center;">${promesGanjil.totalTPJP + promesGenap.totalTPJP} JP</td><td style="text-align:center;">${(promesGanjil.capacityJP + promesGenap.capacityJP) - (promesGanjil.totalTPJP + promesGenap.totalTPJP)} JP</td></tr>
      </tbody>
    </table>
  `;

  // Kotak Peringatan Validasi
  const warnBox = document.getElementById("prota-warning-box");
  const msgs = [];
  if (promesGanjil.totalTakTerjadwal > 0) msgs.push(`Semester Ganjil kelebihan ${promesGanjil.totalTakTerjadwal} JP dari kapasitas minggu efektif!`);
  if (promesGenap.totalTakTerjadwal > 0) msgs.push(`Semester Genap kelebihan ${promesGenap.totalTakTerjadwal} JP dari kapasitas minggu efektif!`);
  if (msgs.length) {
    warnBox.className = "p-3 rounded-xl border border-red-300 bg-red-50 text-red-800 text-xs font-semibold";
    warnBox.innerHTML = "⚠️ Perlu Penyesuaian: " + msgs.join(" | ") + " — kurangi JP TP di menu ATP atau tambahkan minggu Efektif.";
    warnBox.classList.remove("hidden");
  } else {
    warnBox.className = "p-3 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold";
    warnBox.innerHTML = `✅ Validasi Aman! Tidak ada tabrakan TP dengan STS/SAS/Libur. Sisa cadangan Ganjil: ${promesGanjil.capacityJP - promesGanjil.totalTPJP} JP, Genap: ${promesGenap.capacityJP - promesGenap.totalTPJP} JP.`;
    warnBox.classList.remove("hidden");
  }

  // Simpan HTML untuk pratinjau & Word (dengan page-break rapi di Word)
  const webHtml = protaHtml + `<hr style="margin:18px 0;border:none;border-top:2px dashed #cbd5e1;" />` +
    promesGanjil.html + `<hr style="margin:18px 0;border:none;border-top:2px dashed #cbd5e1;" />` +
    promesGenap.html + rekapHtml;

  lastProtaDocHTML = protaHtml +
    `<br style="page-break-before:always;">` + promesGanjil.html +
    `<br style="page-break-before:always;">` + promesGenap.html + rekapHtml;

  document.getElementById("prota-output").innerHTML = webHtml;
  document.getElementById("btn-word-prota").disabled = false;

  await supabaseClient.from("dokumen_perangkat").insert([{
    user_id: currentUser.id, mapel_id: mapelId, jenis_dokumen: "PROTA_PROMES",
    judul_dokumen: `Prota & Promes 1 Tahun ${mapelObj.nama_mapel}`, konten_html: webHtml,
  }]);
  await fetchProgressStats();
  showToast("Prota & Promes 1 Tahun berhasil disusun dengan presisi!");
}

function downloadProtaPromesWord() {
  if (!lastProtaDocHTML) return;
  const mapelObj = mapelList.find((m) => m.id === document.getElementById("prota-mapel-id").value);
  exportRawWord(lastProtaDocHTML, `Prota_Promes_${(mapelObj?.nama_mapel || "1Tahun").replace(/\s+/g, "_")}`, true);
}

// =========================================================================
// [MENU 6] GENERATOR PERANGKAT AJAR AI LAINNYA (MODUL, LKPD, SOAL, DLL)
// =========================================================================
function fillAIFromMapel() {
  const m = mapelList.find((x) => x.id === document.getElementById("ai-mapel-picker").value);
  if (!m) return;
  document.getElementById("ai-mapel").value = m.nama_mapel;
  document.getElementById("ai-kelas").value = `${m.kelas} / ${m.fase}`;
}

document.getElementById("ai-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pickerId = document.getElementById("ai-mapel-picker").value;
  const mapelObj = mapelList.find((x) => x.id === pickerId);
  let atpRingkas = "";
  if (pickerId) {
    const { data } = await supabaseClient.from("atp_tp").select("kode_tp,semester,tujuan_pembelajaran,alokasi_jp").eq("mapel_id", pickerId).order("urutan");
    atpRingkas = (data || []).map((x) => `${x.kode_tp} (${x.semester}, ${x.alokasi_jp} JP): ${x.tujuan_pembelajaran}`).join("\n");
  }
  const btn = document.getElementById("btn-generate-ai");
  btn.disabled = true; btn.textContent = "Menyusun Dokumen...";
  try {
    const res = await fetch("/api/ai", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: document.getElementById("ai-jenis").value,
        mapel: document.getElementById("ai-mapel").value.trim(),
        kelas: document.getElementById("ai-kelas").value.trim(),
        topik: document.getElementById("ai-topik").value.trim(),
        detail: document.getElementById("ai-detail").value.trim(),
        referensiCP: mapelObj?.isi_cp || "",
        atpRingkas,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    document.getElementById("ai-output-container").innerHTML = data.result;
    document.getElementById("btn-copy-ai").disabled = false;
    document.getElementById("btn-word-ai").disabled = false;
    showToast("Dokumen selesai dibuat!");
  } catch (err) { showToast(err.message, "error"); }
  finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Buat Dokumen Sekarang</span>`;
    lucide.createIcons();
  }
});

function copyAIResult() {
  navigator.clipboard.writeText(document.getElementById("ai-output-container").innerText);
  showToast("Teks disalin!");
}

// =========================================================================
// [MENU 8, 9, 10, 11] JURNAL, ABSENSI, NILAI, PROFIL & EXPORT WORD
// =========================================================================
async function fetchProfil() {
  const { data } = await supabaseClient.from("profil_sekolah").select("*").single();
  profilData = data || null;
  if (data) {
    document.getElementById("prof-sekolah").value = data.nama_sekolah || "";
    document.getElementById("prof-alamat").value = data.alamat_sekolah || "";
    document.getElementById("prof-nip-guru").value = data.nip_guru || "";
    document.getElementById("prof-kepsek").value = data.nama_kepsek || "";
    document.getElementById("prof-nip-kepsek").value = data.nip_kepsek || "";
    document.getElementById("user-school-display").textContent = data.nama_sekolah || "Atur Kop Surat";
    document.getElementById("stat-kop").textContent = data.nama_sekolah || "Belum Diatur";
    if (data.kop_gambar) document.getElementById("kop-preview-box").innerHTML = `<img src="${data.kop_gambar}" class="max-h-24 mx-auto object-contain" />`;
  }
}

function handleKopUpload(e) {
  const file = e.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      const scale = Math.min(1, 1100 / img.width);
      c.width = img.width * scale; c.height = img.height * scale;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const out = c.toDataURL("image/png", 0.85);
      profilData = { ...(profilData || {}), kop_gambar: out };
      document.getElementById("kop-preview-box").innerHTML = `<img src="${out}" class="max-h-24 mx-auto object-contain" />`;
    };
    img.src = r.result;
  };
  r.readAsDataURL(file);
}

document.getElementById("profil-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await supabaseClient.from("profil_sekolah").upsert({
    user_id: currentUser.id,
    nama_sekolah: document.getElementById("prof-sekolah").value.trim(),
    alamat_sekolah: document.getElementById("prof-alamat").value.trim(),
    nip_guru: document.getElementById("prof-nip-guru").value.trim(),
    nama_kepsek: document.getElementById("prof-kepsek").value.trim(),
    nip_kepsek: document.getElementById("prof-nip-kepsek").value.trim(),
    kop_gambar: profilData?.kop_gambar || null,
  });
  if (error) return showToast(error.message, "error");
  showToast("Profil & Kop Surat disimpan!"); fetchProfil();
});

function buildKopHTML() {
  if (profilData?.kop_gambar) {
    return `<div style="text-align:center;margin-bottom:10px;"><img src="${profilData.kop_gambar}" style="max-width:100%;height:auto;" /></div>`;
  }
  if (profilData?.nama_sekolah) {
    return `<div style="text-align:center;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:12px;">
      <h2 style="margin:0;font-size:14pt;">${escapeHTML(profilData.nama_sekolah)}</h2>
      <p style="margin:2px 0 0;font-size:9.5pt;">${escapeHTML(profilData.alamat_sekolah || "")}</p>
    </div>`;
  }
  return "";
}

function buildSignatureHTML() {
  const namaGuru = currentUser?.user_metadata?.full_name || "Guru Mata Pelajaran";
  return `<table style="width:100%;border:none;margin-top:22px;">
    <tr>
      <td style="border:none;width:50%;text-align:center;">Mengetahui,<br>Kepala Sekolah<br><br><br><br><strong><u>${escapeHTML(profilData?.nama_kepsek || "Kepala Sekolah")}</u></strong><br>NIP. ${escapeHTML(profilData?.nip_kepsek || "-")}</td>
      <td style="border:none;width:50%;text-align:center;">Guru Mata Pelajaran,<br>&nbsp;<br><br><br><br><strong><u>${escapeHTML(namaGuru)}</u></strong><br>NIP. ${escapeHTML(profilData?.nip_guru || "-")}</td>
    </tr>
  </table>`;
}

function exportRawWord(contentHtml, fileName, landscape = false) {
  const pageCSS = landscape ? "@page { size: landscape; margin: 1.1cm; }" : "@page { margin: 1.5cm; }";
  const html = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word'>
    <head><meta charset='utf-8'><style>${pageCSS} body{font-family:'Times New Roman',serif;font-size:10pt;} table{width:100%;border-collapse:collapse;margin:6px 0;} th,td{border:1px solid #334155;padding:3px 4px;font-size:8.5pt;vertical-align:top;} th{background:#e2e8f0;font-weight:bold;}</style></head>
    <body>${buildKopHTML()}${contentHtml}${buildSignatureHTML()}</body></html>`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff", html], { type: "application/msword" }));
  a.download = `${fileName}.doc`; a.click();
}

function downloadWordFromElement(elementId, prefix, landscape = false) {
  exportRawWord(document.getElementById(elementId).innerHTML, prefix, landscape);
}

// --- JURNAL ---
async function fetchJurnal() {
  const { data } = await supabaseClient.from("jurnal_mengajar").select("*").order("tanggal", { ascending: false });
  jurnalData = data || [];
  document.getElementById("stat-total-jurnal").textContent = jurnalData.length;
  renderJurnalTable();
  document.getElementById("recent-jurnal-list").innerHTML = jurnalData.length
    ? jurnalData.slice(0, 4).map((j) => `<div class="p-3 rounded-xl bg-slate-50 border border-slate-100 flex justify-between gap-2"><div><p class="font-bold text-slate-800">${escapeHTML(j.mata_pelajaran)} — ${escapeHTML(j.kelas)}</p><p class="text-slate-600">${escapeHTML(j.materi)}</p></div><span class="text-[11px] font-semibold text-emerald-700 whitespace-nowrap">${escapeHTML(j.tanggal)}</span></div>`).join("")
    : `<p class="text-slate-400">Belum ada aktivitas jurnal.</p>`;
}

function renderJurnalTable() {
  const b = document.getElementById("filter-bulan").value;
  const list = b ? jurnalData.filter((j) => j.tanggal?.startsWith(b)) : jurnalData;
  document.getElementById("jurnal-tbody").innerHTML = list.length
    ? list.map((j) => `<tr>
      <td class="p-2.5">${escapeHTML(j.tanggal)}</td><td class="p-2.5">${escapeHTML(j.jam_ke)}</td>
      <td class="p-2.5 font-bold">${escapeHTML(j.kelas)}</td><td class="p-2.5">${escapeHTML(j.mata_pelajaran)}</td>
      <td class="p-2.5">${escapeHTML(j.materi)} ${j.foto_url ? `<a href="${escapeHTML(j.foto_url)}" target="_blank" class="text-blue-600 underline ml-1">[Foto]</a>` : ""}</td>
      <td class="p-2.5">${escapeHTML(j.kehadiran)}</td><td class="p-2.5">${escapeHTML(j.refleksi || "-")}</td>
      <td class="p-2.5 text-center no-print whitespace-nowrap">
        <button onclick="editJurnal('${j.id}')" class="text-amber-600 font-semibold mr-2">Edit</button>
        <button onclick="deleteJurnal('${j.id}')" class="text-red-600 font-semibold">Hapus</button>
      </td></tr>`).join("")
    : `<tr><td colspan="8" class="p-6 text-center text-slate-400">Belum ada catatan jurnal.</td></tr>`;
}

document.getElementById("jurnal-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("jurnal-id").value;
  const payload = {
    user_id: currentUser.id, tanggal: document.getElementById("jurnal-tanggal").value,
    jam_ke: document.getElementById("jurnal-jam").value.trim(), kelas: document.getElementById("jurnal-kelas").value.trim(),
    mata_pelajaran: document.getElementById("jurnal-mapel").value.trim(), materi: document.getElementById("jurnal-materi").value.trim(),
    kehadiran: document.getElementById("jurnal-kehadiran").value.trim(), foto_url: document.getElementById("jurnal-foto").value.trim(),
    refleksi: document.getElementById("jurnal-refleksi").value.trim(),
  };
  const { error } = id
    ? await supabaseClient.from("jurnal_mengajar").update(payload).eq("id", id)
    : await supabaseClient.from("jurnal_mengajar").insert([payload]);
  if (error) return showToast(error.message, "error");
  resetJurnalForm(); showToast("Jurnal disimpan!"); fetchJurnal();
});

function editJurnal(id) {
  const j = jurnalData.find((x) => x.id === id); if (!j) return;
  document.getElementById("jurnal-id").value = j.id;
  document.getElementById("jurnal-tanggal").value = j.tanggal;
  document.getElementById("jurnal-jam").value = j.jam_ke;
  document.getElementById("jurnal-kelas").value = j.kelas;
  document.getElementById("jurnal-mapel").value = j.mata_pelajaran;
  document.getElementById("jurnal-materi").value = j.materi;
  document.getElementById("jurnal-kehadiran").value = j.kehadiran;
  document.getElementById("jurnal-foto").value = j.foto_url || "";
  document.getElementById("jurnal-refleksi").value = j.refleksi || "";
  document.getElementById("btn-cancel-edit").classList.remove("hidden");
}
function resetJurnalForm() {
  document.getElementById("jurnal-form").reset();
  document.getElementById("jurnal-id").value = "";
  document.getElementById("jurnal-tanggal").value = new Date().toISOString().split("T")[0];
  document.getElementById("btn-cancel-edit").classList.add("hidden");
}
async function deleteJurnal(id) { if (confirm("Hapus jurnal ini?")) { await supabaseClient.from("jurnal_mengajar").delete().eq("id", id); fetchJurnal(); } }
function exportJurnalCSV() {
  const csv = "\uFEFF" + [["Tanggal","Jam","Kelas","Mapel","Materi","Kehadiran","Refleksi"], ...jurnalData.map((j) => [j.tanggal, j.jam_ke, j.kelas, j.mata_pelajaran, j.materi, j.kehadiran, j.refleksi || ""])].map((r) => r.map((c) => `"${String(c).replace(/"/g,'""')}"`).join(",")).join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" })); a.download = "Jurnal_Mengajar.csv"; a.click();
}
function printLaporanPDF() {
  document.getElementById("print-kop-area").innerHTML = buildKopHTML() + `<h3 style="margin:6px 0;font-weight:bold;">LAPORAN JURNAL MENGAJAR GURU</h3>`;
  document.getElementById("print-ttd-area").innerHTML = buildSignatureHTML();
  window.print();
}

// --- ABSENSI & SISWA ---
async function fetchSiswa() {
  const { data } = await supabaseClient.from("data_siswa").select("*").order("kelas").order("nama_siswa");
  siswaData = data || [];
  const kelasSet = [...new Set(siswaData.map((s) => s.kelas))];
  document.getElementById("stat-total-siswa").textContent = siswaData.length;
  document.getElementById("stat-total-kelas").textContent = `Dari ${kelasSet.length} kelas terdaftar`;
  const opts = `<option value="">Semua Kelas</option>` + kelasSet.map((k) => `<option value="${escapeHTML(k)}">${escapeHTML(k)}</option>`).join("");
  document.getElementById("absensi-filter-kelas").innerHTML = opts;
  document.getElementById("nilai-filter-kelas").innerHTML = opts;
  renderAbsensiTable(); renderNilaiTable();
}
document.getElementById("siswa-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await supabaseClient.from("data_siswa").insert([{ user_id: currentUser.id, kelas: document.getElementById("siswa-kelas").value.trim().toUpperCase(), nis: document.getElementById("siswa-nis").value.trim(), nama_siswa: document.getElementById("siswa-nama").value.trim() }]);
  if (error) return showToast(error.message, "error");
  document.getElementById("siswa-nama").value = ""; document.getElementById("siswa-nis").value = ""; showToast("Siswa ditambah!"); fetchSiswa();
});
async function deleteSiswa(id) { if (confirm("Hapus siswa ini?")) { await supabaseClient.from("data_siswa").delete().eq("id", id); fetchSiswa(); } }
async function fetchAbsensi() {
  const { data } = await supabaseClient.from("absensi_siswa").select("*").eq("tanggal", document.getElementById("absensi-tanggal").value);
  absensiMap = {}; (data || []).forEach((a) => { absensiMap[a.siswa_id] = a.status; });
  const total = (data || []).length;
  const hadir = (data || []).filter((a) => a.status === "Hadir").length;
  document.getElementById("stat-kehadiran").textContent = total ? `${Math.round((hadir / total) * 100)}%` : "-";
  renderAbsensiTable();
}
function renderAbsensiTable() {
  const fk = document.getElementById("absensi-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  document.getElementById("absensi-tbody").innerHTML = list.map((s, i) => `<tr>
    <td class="p-2.5">${i + 1}</td><td class="p-2.5 font-semibold">${escapeHTML(s.kelas)}</td><td class="p-2.5">${escapeHTML(s.nama_siswa)}</td>
    <td class="p-2.5">${["Hadir","Sakit","Izin","Alpa"].map((o) => `<button onclick="setAbsensi('${s.id}','${o}')" class="px-2 py-0.5 rounded mr-1 text-[10px] font-bold ${(absensiMap[s.id]||"Hadir")===o?"bg-emerald-600 text-white":"bg-slate-100 text-slate-600"}">${o}</button>`).join("")}</td>
    <td class="p-2.5 text-center"><button onclick="deleteSiswa('${s.id}')" class="text-red-500 text-[11px] font-semibold">Hapus</button></td></tr>`).join("");
}
async function setAbsensi(siswaId, status) {
  await supabaseClient.from("absensi_siswa").upsert({ user_id: currentUser.id, siswa_id: siswaId, tanggal: document.getElementById("absensi-tanggal").value, status }, { onConflict: "siswa_id,tanggal" });
  absensiMap[siswaId] = status; fetchAbsensi();
}

// --- NILAI / LEGER ---
async function fetchNilai() {
  const { data } = await supabaseClient.from("nilai_siswa").select("*").eq("mata_pelajaran", document.getElementById("nilai-mapel").value.trim() || "Projek IPAS");
  nilaiMap = {}; (data || []).forEach((n) => { nilaiMap[n.siswa_id] = n; }); renderNilaiTable();
}
function renderNilaiTable() {
  const fk = document.getElementById("nilai-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  document.getElementById("nilai-tbody").innerHTML = list.map((s, i) => {
    const n = nilaiMap[s.id] || { nilai_tugas: 0, nilai_uh: 0, nilai_sts: 0, nilai_sas: 0 };
    const avg = ((Number(n.nilai_tugas) + Number(n.nilai_uh) + Number(n.nilai_sts) + Number(n.nilai_sas)) / 4).toFixed(1);
    const redCls = Number(avg) > 0 && Number(avg) < 75 ? "text-red-600 bg-red-50 rounded" : "text-slate-800";
    return `<tr><td class="p-2">${i + 1}</td><td class="p-2 font-semibold">${escapeHTML(s.kelas)}</td><td class="p-2">${escapeHTML(s.nama_siswa)}</td>
      <td class="p-1 text-center"><input id="tgs-${s.id}" type="number" value="${n.nilai_tugas}" class="w-12 border rounded text-center"/></td>
      <td class="p-1 text-center"><input id="uh-${s.id}" type="number" value="${n.nilai_uh}" class="w-12 border rounded text-center"/></td>
      <td class="p-1 text-center"><input id="sts-${s.id}" type="number" value="${n.nilai_sts}" class="w-12 border rounded text-center"/></td>
      <td class="p-1 text-center"><input id="sas-${s.id}" type="number" value="${n.nilai_sas}" class="w-12 border rounded text-center"/></td>
      <td class="p-2 text-center font-bold ${redCls}">${avg}</td>
      <td class="p-2 text-center"><button onclick="saveNilai('${s.id}')" class="btn-fx px-2.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold">Simpan</button></td></tr>`;
  }).join("");
}
async function saveNilai(siswaId) {
  await supabaseClient.from("nilai_siswa").upsert({
    user_id: currentUser.id, siswa_id: siswaId, mata_pelajaran: document.getElementById("nilai-mapel").value.trim() || "Projek IPAS",
    nilai_tugas: Number(document.getElementById(`tgs-${siswaId}`).value) || 0, nilai_uh: Number(document.getElementById(`uh-${siswaId}`).value) || 0,
    nilai_sts: Number(document.getElementById(`sts-${siswaId}`).value) || 0, nilai_sas: Number(document.getElementById(`sas-${siswaId}`).value) || 0,
  }, { onConflict: "siswa_id,mata_pelajaran" });
  showToast("Nilai disimpan!"); fetchNilai();
}
function exportNilaiCSV() {
  const fk = document.getElementById("nilai-filter-kelas").value;
  const list = fk ? siswaData.filter((s) => s.kelas === fk) : siswaData;
  const rows = [["No","Kelas","Nama","Tugas","UH","STS","SAS","Rata-rata"], ...list.map((s, i) => {
    const n = nilaiMap[s.id] || { nilai_tugas: 0, nilai_uh: 0, nilai_sts: 0, nilai_sas: 0 };
    const avg = ((Number(n.nilai_tugas)+Number(n.nilai_uh)+Number(n.nilai_sts)+Number(n.nilai_sas))/4).toFixed(1);
    return [i + 1, s.kelas, s.nama_siswa, n.nilai_tugas, n.nilai_uh, n.nilai_sts, n.nilai_sas, avg];
  })];
  const csv = "\uFEFF" + rows.map((r) => r.join(",")).join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" })); a.download = "Leger_Nilai.csv"; a.click();
}
