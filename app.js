// =============================================================================
// FILE: app.js
// Aplikasi: Kotak Digital Pak El — Portal Administrasi & Kurikulum Guru
// CATATAN PENTING:
// Ganti nilai SUPABASE_ANON_KEY di baris ke-11 dengan Publishable / Anon Key
// milik Bapak dari Supabase (Project Settings -> API Keys).
// File ini HANYA berisi logika JavaScript (TIDAK ada tag <!DOCTYPE html>).
// =============================================================================

const SUPABASE_URL = "https://rvcqszgjcyvftuxuirsl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ2Y3FzemdqY3l2ZnR1eHVpcnNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NjUyMzksImV4cCI6MjExMjA0MTIzOX0.7z7VrwMd0VvBGtVG-UA4zC4yN0i7f0_4nzrC-jMRiPk";

let supabaseClient = null;
try {
  if (window.supabase && typeof window.supabase.createClient === "function") {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
} catch (err) {
  console.error("Gagal inisialisasi Supabase:", err);
}

// Konfigurasi Worker PDF.js (dipasang dari app.js agar index.html murni HTML/CSS)
if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

// =============================================================================
// [STATE GLOBAL]
// =============================================================================
let authMode = "login";
let currentUser = null;
let currentView = "dashboard";

let profilSekolah = null;
let kopSuratBase64 = "";

let mapelList = [];
let kaldikList = [];
let jadwalList = [];
let allATPList = [];
let dokumenList = [];
let jurnalList = [];
let siswaList = [];
let absensiList = [];
let nilaiList = [];

// Cache spesifik per halaman
let activeATPList = [];
let cacheMapelModul = [];
let cacheATPModul = [];
let cacheHasilModulHTML = "";
let cacheProtaAutoFit = null;
let cacheProtaTPList = [];
let lkpdAtpList = [];
let asesmenAtpList = [];
let asesmenActiveTab = "all";
let currentAsesmenBundle = {
  fullHtml: "",
  kisiHtml: "",
  kartuHtml: "",
  naskahHtml: "",
  examviewTxt: "",
};

// =============================================================================
// [HELPER AMAN DOM & UTILITAS]
// =============================================================================
function el(id) {
  return document.getElementById(id);
}

function setHTML(id, html) {
  const node = el(id);
  if (node) node.innerHTML = html;
}

function setText(id, text) {
  const node = el(id);
  if (node) node.textContent = text;
}

function escapeHTML(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(message, type = "success") {
  const toast = el("toast");
  if (!toast) return;
  const colorMap = {
    success: "bg-emerald-600",
    error: "bg-red-600",
    warning: "bg-amber-600",
    info: "bg-slate-800",
  };
  toast.className = `fixed bottom-5 right-5 z-[100] flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl text-white text-xs sm:text-sm font-medium transition-all no-print ${colorMap[type] || colorMap.success}`;
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => toast.classList.add("hidden"), 3800);
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

function checkSupabaseKeyReady() {
  if (!supabaseClient || SUPABASE_ANON_KEY.includes("TEMPEL_PUBLISHABLE_KEY")) {
    showToast("Isi SUPABASE_ANON_KEY di baris ke-11 file app.js terlebih dahulu.", "warning");
    return false;
  }
  return true;
}

function readLocalStore(key, fallback = []) {
  try {
    const raw = localStorage.getItem(`kdpe_${currentUser?.id || "anon"}_${key}`);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalStore(key, value) {
  try {
    localStorage.setItem(`kdpe_${currentUser?.id || "anon"}_${key}`, JSON.stringify(value));
  } catch {
    // Abaikan jika quota penuh
  }
}

function csvEscape(val) {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

function downloadTextFile(filename, content, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

// =============================================================================
// [HELPER JP DINAMIS — MURNI DARI INPUT PENGAJAR, TANPA ANGKA PATEN]
// =============================================================================
function ambilJPPerMingguGuru(mapelId) {
  const mId = String(mapelId || "");
  const jadwalMapel = jadwalList.filter((j) => String(j.mapel_id) === mId);
  const totalDariJadwal = jadwalMapel.reduce(
    (sum, j) => sum + (Number(j.jumlah_jam) || Number(j.jumlah_jp) || 0),
    0
  );
  if (totalDariJadwal > 0) return totalDariJadwal;
  const mapelObj = mapelList.find((m) => String(m.id) === mId);
  return Number(mapelObj?.jp_per_minggu) || 0;
}

function getNamaMapelById(mapelId) {
  const m = mapelList.find((x) => String(x.id) === String(mapelId));
  return m ? `${m.nama_mapel}${m.kelas ? ` (${m.kelas})` : ""}` : "-";
}

// =============================================================================
// [EKSTRAKSI FILE PDF / DOCX / TXT KE TEXTAREA]
// =============================================================================
async function handleExtractFileToTextarea(inputEl, targetTextareaId) {
  const file = inputEl?.files?.[0];
  if (!file) return;
  const target = el(targetTextareaId);
  if (!target) return;

  const ext = file.name.split(".").pop().toLowerCase();
  showToast(`Membaca file ${file.name}...`, "info");

  try {
    let text = "";
    if (ext === "txt") {
      text = await file.text();
    } else if (ext === "pdf") {
      if (!window.pdfjsLib) throw new Error("Library PDF.js belum termuat.");
      const arrayBuf = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: arrayBuf }).promise;
      const pages = [];
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        pages.push(content.items.map((it) => it.str).join(" "));
      }
      text = pages.join("\n\n");
    } else if (ext === "docx") {
      if (!window.mammoth) throw new Error("Library Mammoth.js belum termuat.");
      const arrayBuf = await file.arrayBuffer();
      const res = await window.mammoth.extractRawText({ arrayBuffer: arrayBuf });
      text = res.value || "";
    } else {
      throw new Error("Format didukung: .pdf, .docx, atau .txt");
    }

    target.value = text.trim();
    showToast("Teks file berhasil diekstrak!");
  } catch (err) {
    showToast(`Gagal membaca file: ${err.message}`, "error");
  } finally {
    inputEl.value = "";
  }
}

// =============================================================================
// [AUTH & NAVIGASI UTAMA]
// =============================================================================
function switchAuthMode(mode) {
  authMode = mode;
  const isReg = mode === "register";
  const tabLogin = el("tab-login");
  const tabReg = el("tab-register");
  const namaField = el("nama-field");
  const submitBtn = el("auth-submit-btn");

  if (tabLogin && tabReg) {
    tabLogin.className = !isReg
      ? "py-2 text-sm font-semibold rounded-lg bg-white text-emerald-700 shadow-sm transition"
      : "py-2 text-sm font-semibold rounded-lg text-slate-600 hover:text-slate-900 transition";
    tabReg.className = isReg
      ? "py-2 text-sm font-semibold rounded-lg bg-white text-emerald-700 shadow-sm transition"
      : "py-2 text-sm font-semibold rounded-lg text-slate-600 hover:text-slate-900 transition";
  }
  if (namaField) namaField.classList.toggle("hidden", !isReg);
  if (el("auth-nama")) el("auth-nama").required = isReg;
  if (submitBtn) {
    submitBtn.innerHTML = isReg
      ? `<span>Daftar Akun Baru</span><i data-lucide="user-plus" class="w-4 h-4"></i>`
      : `<span>Masuk ke Aplikasi</span><i data-lucide="arrow-right" class="w-4 h-4"></i>`;
  }
  refreshIcons();
}

el("auth-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!checkSupabaseKeyReady()) return;

  const email = el("auth-email")?.value?.trim() || "";
  const password = el("auth-password")?.value || "";
  const nama = el("auth-nama")?.value?.trim() || "";
  const btn = el("auth-submit-btn");
  if (btn) btn.disabled = true;

  try {
    if (authMode === "register") {
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { nama_lengkap: nama } },
      });
      if (error) throw error;
      if (data?.user) {
        showToast("Akun berhasil dibuat! Mengarahkan ke aplikasi...");
        await onUserSignedIn(data.user);
      } else {
        showToast("Pendaftaran berhasil. Silakan login.");
        switchAuthMode("login");
      }
    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await onUserSignedIn(data.user);
    }
  } catch (err) {
    showToast(err.message || "Gagal autentikasi.", "error");
  } finally {
    if (btn) btn.disabled = false;
  }
});

async function handleLogout() {
  if (supabaseClient) await supabaseClient.auth.signOut();
  currentUser = null;
  el("app-section")?.classList.add("hidden");
  el("auth-section")?.classList.remove("hidden");
  showToast("Berhasil keluar.", "info");
}

function toggleMobileSidebar(open) {
  const sidebar = el("sidebar");
  const backdrop = el("sidebar-backdrop");
  if (!sidebar || !backdrop) return;
  if (open) {
    sidebar.classList.remove("-translate-x-full");
    backdrop.classList.remove("hidden");
  } else {
    sidebar.classList.add("-translate-x-full");
    backdrop.classList.add("hidden");
  }
}

const VIEW_META = {
  dashboard: ["Dashboard", "Ringkasan perencanaan & kegiatan mengajar Anda"],
  mapel: ["1. Mapel & Dokumen CP", "Kelola mata pelajaran beserta teks Capaian Pembelajaran"],
  kaldik: ["2. Kaldik & Jadwal Guru", "Atur kalender pendidikan dan jadwal jam mengajar"],
  rpe: ["3. Rincian Pekan Efektif (RPE)", "Hitung pekan efektif dan alokasi JP semester"],
  atp: ["4. Alur Tujuan Pembelajaran (ATP)", "Analisis CP ke TP linier dengan progresi SOLO"],
  prota: ["5. Prota & Promes", "Susun program tahunan & semester (4/5 minggu dinamis)"],
  rpp: ["6. Modul Ajar / RPP (PPM)", "Format M5.LK2 & Checklist Verifikasi LK 2 / LK 3"],
  lkpd: ["7. Generator LKPD", "Lembar kerja peserta didik selaras ATP & RPP"],
  asesmen: ["8. Asesmen & ExamView", "Kisi-kisi, kartu soal & naskah siap impor ExamView"],
  jurnal: ["Jurnal Mengajar Harian", "Catatan KBM, refleksi, ekspor CSV & cetak PDF"],
  absensi: ["Absensi Siswa", "Daftar peserta didik & presensi harian kelas"],
  nilai: ["Nilai & Leger", "Rekap penilaian formatif/sumatif & indikator KKTP"],
  arsip: ["Arsip Dokumen", "Kumpulan seluruh perangkat ajar tersimpan"],
  profil: ["Profil & Kop Surat", "Identitas sekolah, tanda tangan & gambar kop resmi"],
};

function switchView(viewName) {
  currentView = viewName;
  document.querySelectorAll(".view-section").forEach((sec) => sec.classList.add("hidden"));
  const target = el(`view-${viewName}`);
  if (target) target.classList.remove("hidden");

  document.querySelectorAll(".nav-item").forEach((btn) => {
    const active = btn.id === `nav-${viewName}`;
    if (btn.id === "nav-dashboard") {
      btn.className = active
        ? "nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-semibold bg-emerald-50 text-emerald-700 transition"
        : "nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition";
    } else {
      btn.className = active
        ? "nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700 transition"
        : "nav-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 transition";
    }
  });

  const meta = VIEW_META[viewName] || ["Kotak Digital Pak El", ""];
  setText("header-page-title", meta[0]);
  setText("header-page-subtitle", meta[1]);
  toggleMobileSidebar(false);

  // Hook inisialisasi tiap halaman
  if (viewName === "dashboard") renderDashboard();
  if (viewName === "prota") {
    renderPengaturanMingguBulan();
    onSelectProtaMapel();
  }
  if (viewName === "rpp") {
    muatOpsiMapelModulAjar();
    renderChecklistKesiapanLK();
  }
  if (viewName === "lkpd") {
    populateTahap7Dropdowns();
    if (el("lkpd-mapel-id")?.value) onSelectLKPDMapel();
  }
  if (viewName === "asesmen") {
    populateTahap7Dropdowns();
    if (el("asesmen-mapel-id")?.value) onSelectAsesmenMapel();
  }
  if (viewName === "arsip") renderArsipList();
  if (viewName === "absensi") renderAbsensiTable();
  if (viewName === "nilai") renderNilaiTable();
  refreshIcons();
}

async function onUserSignedIn(user) {
  currentUser = user;
  el("auth-section")?.classList.add("hidden");
  el("app-section")?.classList.remove("hidden");

  const displayName = user?.user_metadata?.nama_lengkap || user?.email || "Guru";
  setText("user-display-name", displayName);
  setText("user-display-email", user?.email || "");

  // Set default tanggal hari ini
  const today = new Date().toISOString().slice(0, 10);
  if (el("jurnal-tanggal") && !el("jurnal-tanggal").value) el("jurnal-tanggal").value = today;
  if (el("absensi-tanggal") && !el("absensi-tanggal").value) el("absensi-tanggal").value = today;

  await reloadAllData();
  switchView("dashboard");
}

// =============================================================================
// [PEMUATAN DATA UTAMA — AMAN TERHADAP TABEL OPSIONAL]
// =============================================================================
async function reloadAllData() {
  if (!currentUser || !supabaseClient) return;
  const warnings = [];

  // 1. Profil Sekolah
  try {
    const { data, error } = await supabaseClient
      .from("profil_sekolah")
      .select("*")
      .eq("user_id", currentUser.id)
      .maybeSingle();
    if (error && error.code !== "PGRST116") throw error;
    profilSekolah = data || null;
    kopSuratBase64 = profilSekolah?.kop_gambar || "";
    hydrateProfilForm();
  } catch (e) {
    warnings.push("profil_sekolah");
  }

  // 2. Mata Pelajaran
  try {
    const { data, error } = await supabaseClient
      .from("mata_pelajaran")
      .select("*")
      .eq("user_id", currentUser.id)
      .order("created_at", { ascending: true });
    if (error) throw error;
    mapelList = data || [];
  } catch (e) {
    warnings.push("mata_pelajaran");
    mapelList = [];
  }

  // 3. Kaldik (fallback localStorage bila tabel belum ada)
  try {
    const { data, error } = await supabaseClient
      .from("kaldik")
      .select("*")
      .eq("user_id", currentUser.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    kaldikList = data || [];
  } catch {
    kaldikList = readLocalStore("kaldik", []);
  }

  // 4. Jadwal Guru
  try {
    const { data, error } = await supabaseClient
      .from("jadwal_guru")
      .select("*")
      .eq("user_id", currentUser.id)
      .order("hari", { ascending: true });
    if (error) throw error;
    jadwalList = data || [];
  } catch {
    warnings.push("jadwal_guru");
    jadwalList = [];
  }

  // 5. Semua ATP TP (untuk Dashboard, Jurnal quick fill, & Cek Prota)
  try {
    const { data, error } = await supabaseClient
      .from("atp_tp")
      .select("*")
      .eq("user_id", currentUser.id)
      .order("urutan", { ascending: true });
    if (error) throw error;
    allATPList = data || [];
  } catch {
    warnings.push("atp_tp");
    allATPList = [];
  }

  // 6. Dokumen Perangkat
  try {
    const { data, error } = await supabaseClient
      .from("dokumen_perangkat")
      .select("*")
      .eq("user_id", currentUser.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    dokumenList = data || [];
  } catch {
    warnings.push("dokumen_perangkat");
    dokumenList = [];
  }

  // 7. Jurnal Mengajar
  try {
    const { data, error } = await supabaseClient
      .from("jurnal_mengajar")
      .select("*")
      .eq("user_id", currentUser.id)
      .order("tanggal", { ascending: false });
    if (error) throw error;
    jurnalList = data || [];
  } catch {
    warnings.push("jurnal_mengajar");
    jurnalList = [];
  }

  // 8. Siswa, Absensi & Nilai (fallback localStorage bila tabel belum dibuat)
  try {
    const { data, error } = await supabaseClient
      .from("data_siswa")
      .select("*")
      .eq("user_id", currentUser.id)
      .order("nama", { ascending: true });
    if (error) throw error;
    siswaList = data || [];
  } catch {
    siswaList = readLocalStore("data_siswa", []);
  }
  try {
    const { data, error } = await supabaseClient
      .from("absensi_siswa")
      .select("*")
      .eq("user_id", currentUser.id);
    if (error) throw error;
    absensiList = data || [];
  } catch {
    absensiList = readLocalStore("absensi_siswa", []);
  }
  try {
    const { data, error } = await supabaseClient
      .from("nilai_siswa")
      .select("*")
      .eq("user_id", currentUser.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    nilaiList = data || [];
  } catch {
    nilaiList = readLocalStore("nilai_siswa", []);
  }

  // Sinkronisasi seluruh UI & dropdown
  renderMapelGrid();
  renderKaldikList();
  renderJadwalList();
  syncMapelDropdowns();
  syncKaldikDropdowns();
  populateJurnalCPDropdown();
  renderJurnalTable();
  populateSiswaDropdowns();
  renderAbsensiTable();
  renderNilaiTable();
  renderArsipList();
  renderDashboard();
  refreshIcons();

  if (warnings.length) {
    showToast(`Sebagian tabel belum terbaca: ${warnings.join(", ")}. Pastikan tabel & RLS sudah aktif.`, "warning");
  }
}

async function refreshPlanningProgress() {
  if (!currentUser || !supabaseClient) return;
  try {
    const { data } = await supabaseClient
      .from("dokumen_perangkat")
      .select("*")
      .eq("user_id", currentUser.id)
      .order("created_at", { ascending: false });
    dokumenList = data || [];
  } catch {
    // Abaikan error sementara
  }
  renderDashboard();
  renderArsipList();
}

function syncMapelDropdowns() {
  const options = mapelList
    .map((m) => {
      const label = [m.nama_mapel || "-", m.kelas ? `Kelas ${m.kelas}` : "", m.fase ? `Fase ${m.fase}` : ""]
        .filter(Boolean)
        .join(" • ");
      return `<option value="${escapeHTML(String(m.id))}">${escapeHTML(label)}</option>`;
    })
    .join("");

  [
    "jadwal-mapel-id",
    "rpe-mapel-id",
    "atp-mapel-id",
    "prota-mapel-id",
    "modul-mapel",
    "lkpd-mapel-id",
    "asesmen-mapel-id",
  ].forEach((id) => {
    const sel = el(id);
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = `<option value="">-- Pilih Mata Pelajaran --</option>${options}`;
    if (prev && mapelList.some((m) => String(m.id) === String(prev))) sel.value = prev;
  });

  populateTahap7Dropdowns();
}

function syncKaldikDropdowns() {
  const opts = kaldikList
    .map(
      (k) =>
        `<option value="${escapeHTML(String(k.id))}">${escapeHTML(k.judul || k.nama_kaldik || "Kaldik")} (${escapeHTML(k.semester || "-")})</option>`
    )
    .join("");
  ["rpe-kaldik-id", "prota-kaldik-id"].forEach((id) => {
    const sel = el(id);
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = `<option value="">-- Gunakan Kaldik Standar / Manual --</option>${opts}`;
    if (prev) sel.value = prev;
  });
}

// =============================================================================
// [DASHBOARD] STATISTIK, MATRIKS KELENGKAPAN & JADWAL HARI INI
// =============================================================================
function renderDashboard() {
  const totalJP = jadwalList.reduce(
    (s, j) => s + (Number(j.jumlah_jam) || Number(j.jumlah_jp) || 0),
    0
  );
  const ymNow = new Date().toISOString().slice(0, 7);
  const jurnalBulanIni = jurnalList.filter((j) => String(j.tanggal || "").startsWith(ymNow)).length;

  setText("stat-total-mapel", String(mapelList.length));
  setText("stat-total-jp", String(totalJP));
  setText("stat-total-dokumen", String(dokumenList.length));
  setText("stat-total-jurnal", String(jurnalBulanIni));

  // Matriks Kelengkapan
  const badge = (ok) =>
    ok
      ? `<span class="inline-flex w-5 h-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 font-bold">&#10003;</span>`
      : `<span class="inline-flex w-5 h-5 items-center justify-center rounded-full bg-slate-100 text-slate-300">-</span>`;

  if (!mapelList.length) {
    setHTML(
      "dashboard-matrix-tbody",
      `<tr><td colspan="8" class="py-6 text-center text-slate-400">Belum ada mata pelajaran terdaftar.</td></tr>`
    );
  } else {
    const rows = mapelList
      .map((m) => {
        const mId = String(m.id);
        const hasCP = Boolean(m.isi_cp && m.isi_cp.trim().length > 20);
        const hasRPE = dokumenList.some((d) => String(d.mapel_id) === mId && d.jenis_dokumen === "RPE");
        const hasATP = allATPList.some((t) => String(t.mapel_id) === mId);
        const hasProta = dokumenList.some((d) => String(d.mapel_id) === mId && d.jenis_dokumen === "PROTA_PROMES");
        const hasRPP = dokumenList.some((d) => String(d.mapel_id) === mId && d.jenis_dokumen === "RPP");
        const hasLKPD = dokumenList.some((d) => String(d.mapel_id) === mId && d.jenis_dokumen === "LKPD");
        const hasAsesmen = dokumenList.some((d) => String(d.mapel_id) === mId && d.jenis_dokumen === "ASESMEN");
        return `
          <tr>
            <td class="py-2.5 px-3 font-semibold text-slate-800">${escapeHTML(m.nama_mapel)} <span class="font-normal text-slate-400">(${escapeHTML(m.kelas || "-")})</span></td>
            <td class="py-2.5 px-2 text-center">${badge(hasCP)}</td>
            <td class="py-2.5 px-2 text-center">${badge(hasRPE)}</td>
            <td class="py-2.5 px-2 text-center">${badge(hasATP)}</td>
            <td class="py-2.5 px-2 text-center">${badge(hasProta)}</td>
            <td class="py-2.5 px-2 text-center">${badge(hasRPP)}</td>
            <td class="py-2.5 px-2 text-center">${badge(hasLKPD)}</td>
            <td class="py-2.5 px-2 text-center">${badge(hasAsesmen)}</td>
          </tr>`;
      })
      .join("");
    setHTML("dashboard-matrix-tbody", rows);
  }

  // Jadwal Hari Ini
  const hariNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const hariIni = hariNames[new Date().getDay()];
  setText("dashboard-hari-label", hariIni);
  const jadwalHari = jadwalList.filter(
    (j) => String(j.hari || "").toLowerCase() === hariIni.toLowerCase()
  );
  if (!jadwalHari.length) {
    setHTML(
      "dashboard-jadwal-today",
      `<p class="text-slate-400 text-xs py-2">Tidak ada jadwal mengajar untuk hari ${escapeHTML(hariIni)}.</p>`
    );
  } else {
    setHTML(
      "dashboard-jadwal-today",
      jadwalHari
        .map(
          (j) => `
          <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
            <div>
              <p class="font-semibold text-slate-800">${escapeHTML(getNamaMapelById(j.mapel_id))}</p>
              <p class="text-[10px] text-slate-500">Jam ${escapeHTML(j.jam_ke || "-")} • Kelas ${escapeHTML(j.kelas || "-")}</p>
            </div>
            <span class="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 font-bold text-[10px]">${escapeHTML(j.jumlah_jam || j.jumlah_jp || 0)} JP</span>
          </div>`
        )
        .join("")
    );
  }
}

// =============================================================================
// [LOGIC PAGE 1] MATA PELAJARAN & DOKUMEN CP
// =============================================================================
function renderMapelGrid() {
  if (!mapelList.length) {
    setHTML(
      "mapel-grid",
      `<div class="col-span-full bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-400">Belum ada mata pelajaran. Klik <strong>Tambah Mata Pelajaran</strong>.</div>`
    );
    return;
  }

  const html = mapelList
    .map((m) => {
      const jpAktif = ambilJPPerMingguGuru(m.id);
      const cpLen = (m.isi_cp || "").trim().length;
      return `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between gap-4 hover:shadow-sm transition">
          <div class="space-y-2">
            <div class="flex items-start justify-between gap-2">
              <h4 class="text-sm font-bold text-slate-900">${escapeHTML(m.nama_mapel)}</h4>
              <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold shrink-0">Fase ${escapeHTML(m.fase || "-")}</span>
            </div>
            <p class="text-xs text-slate-500">Kelas ${escapeHTML(m.kelas || "-")} • TA ${escapeHTML(m.tahun_ajaran || "-")} • <strong>${jpAktif} JP/mgg</strong></p>
            <p class="text-[11px] ${cpLen > 20 ? "text-emerald-700" : "text-amber-600"}">
              ${cpLen > 20 ? `✓ Dokumen CP tersimpan (${cpLen} karakter)` : "⚠ Teks CP belum diisi"}
            </p>
          </div>
          <div class="flex items-center gap-2 pt-3 border-t border-slate-100">
            <button type="button" onclick="openModalMapel('${escapeHTML(String(m.id))}')" class="flex-1 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700">Edit / CP</button>
            <button type="button" onclick="deleteMapel('${escapeHTML(String(m.id))}')" class="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold">Hapus</button>
          </div>
        </div>`;
    })
    .join("");
  setHTML("mapel-grid", html);
}

function openModalMapel(editId = "") {
  const modal = el("modal-mapel");
  if (!modal) return;
  el("mapel-form")?.reset();
  el("mapel-id").value = "";
  setText("modal-mapel-title", "Tambah Mata Pelajaran");
  if (el("mapel-tahun")) el("mapel-tahun").value = "2026/2027";

  if (editId) {
    const m = mapelList.find((x) => String(x.id) === String(editId));
    if (m) {
      setText("modal-mapel-title", "Edit Mata Pelajaran & CP");
      el("mapel-id").value = m.id;
      el("mapel-nama").value = m.nama_mapel || "";
      el("mapel-kelas").value = m.kelas || "";
      el("mapel-fase").value = m.fase || "E";
      el("mapel-jp").value = m.jp_per_minggu || "";
      el("mapel-tahun").value = m.tahun_ajaran || "2026/2027";
      el("mapel-cp").value = m.isi_cp || "";
    }
  }
  modal.classList.remove("hidden");
  refreshIcons();
}

function closeModalMapel() {
  el("modal-mapel")?.classList.add("hidden");
}

el("mapel-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!checkSupabaseKeyReady()) return;

  const id = el("mapel-id").value;
  const payload = {
    user_id: currentUser.id,
    nama_mapel: el("mapel-nama").value.trim(),
    kelas: el("mapel-kelas").value.trim(),
    fase: el("mapel-fase").value,
    jp_per_minggu: Number(el("mapel-jp").value) || 0,
    tahun_ajaran: el("mapel-tahun").value.trim() || "2026/2027",
    isi_cp: el("mapel-cp").value.trim(),
  };

  try {
    const res = id
      ? await supabaseClient.from("mata_pelajaran").update(payload).eq("id", id)
      : await supabaseClient.from("mata_pelajaran").insert([payload]);
    if (res.error) throw res.error;
    closeModalMapel();
    showToast(id ? "Mata pelajaran diperbarui!" : "Mata pelajaran ditambahkan!");
    await reloadAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
});

async function deleteMapel(id) {
  if (!confirm("Hapus mata pelajaran ini beserta data terkaitnya?")) return;
  try {
    const { error } = await supabaseClient.from("mata_pelajaran").delete().eq("id", id);
    if (error) throw error;
    showToast("Mata pelajaran dihapus.");
    await reloadAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// =============================================================================
// [LOGIC PAGE 2] KALDIK & JADWAL GURU
// =============================================================================
function renderKaldikList() {
  if (!kaldikList.length) {
    setHTML("kaldik-list", `<p class="text-xs text-slate-400 py-2">Belum ada kalender pendidikan tersimpan.</p>`);
    return;
  }
  setHTML(
    "kaldik-list",
    kaldikList
      .map(
        (k) => `
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="text-xs font-bold text-slate-800 truncate">${escapeHTML(k.judul || k.nama_kaldik || "Kaldik")}</p>
            <p class="text-[10px] text-slate-500">${escapeHTML(k.semester || "-")} • TA ${escapeHTML(k.tahun_ajaran || "-")}</p>
            <p class="text-[11px] text-slate-600 line-clamp-2 mt-1">${escapeHTML(k.isi_teks || k.keterangan || "")}</p>
          </div>
          <div class="flex gap-1 shrink-0">
            <button type="button" onclick="editKaldik('${escapeHTML(String(k.id))}')" class="px-2 py-1 rounded bg-white border border-slate-200 text-[10px] font-semibold">Edit</button>
            <button type="button" onclick="deleteKaldik('${escapeHTML(String(k.id))}')" class="px-2 py-1 rounded bg-red-50 text-red-600 text-[10px] font-semibold">Hapus</button>
          </div>
        </div>`
      )
      .join("")
  );
}

function editKaldik(id) {
  const k = kaldikList.find((x) => String(x.id) === String(id));
  if (!k) return;
  el("kaldik-id").value = k.id;
  el("kaldik-judul").value = k.judul || k.nama_kaldik || "";
  el("kaldik-semester").value = k.semester || "Ganjil";
  el("kaldik-tahun").value = k.tahun_ajaran || "2026/2027";
  el("kaldik-isi").value = k.isi_teks || k.keterangan || "";
}

function resetKaldikForm() {
  el("kaldik-form")?.reset();
  if (el("kaldik-id")) el("kaldik-id").value = "";
  if (el("kaldik-tahun")) el("kaldik-tahun").value = "2026/2027";
}

el("kaldik-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = el("kaldik-id").value;
  const payload = {
    user_id: currentUser?.id,
    judul: el("kaldik-judul").value.trim(),
    semester: el("kaldik-semester").value,
    tahun_ajaran: el("kaldik-tahun").value.trim() || "2026/2027",
    isi_teks: el("kaldik-isi").value.trim(),
  };

  try {
    const res = id
      ? await supabaseClient.from("kaldik").update(payload).eq("id", id)
      : await supabaseClient.from("kaldik").insert([payload]);
    if (res.error) throw res.error;
    resetKaldikForm();
    showToast("Kaldik disimpan ke database!");
    await reloadAllData();
  } catch {
    // Fallback localStorage bila tabel kaldik belum ada
    const item = { ...payload, id: id || `local_${Date.now()}` };
    if (id) {
      kaldikList = kaldikList.map((k) => (String(k.id) === String(id) ? item : k));
    } else {
      kaldikList.unshift(item);
    }
    writeLocalStore("kaldik", kaldikList);
    renderKaldikList();
    syncKaldikDropdowns();
    resetKaldikForm();
    showToast("Kaldik disimpan lokal di browser (tabel kaldik belum terdeteksi).", "warning");
  }
});

async function deleteKaldik(id) {
  if (!confirm("Hapus Kaldik ini?")) return;
  try {
    if (!String(id).startsWith("local_")) {
      const { error } = await supabaseClient.from("kaldik").delete().eq("id", id);
      if (error) throw error;
    }
    kaldikList = kaldikList.filter((k) => String(k.id) !== String(id));
    writeLocalStore("kaldik", kaldikList);
    renderKaldikList();
    syncKaldikDropdowns();
    showToast("Kaldik dihapus.");
  } catch (err) {
    showToast(err.message, "error");
  }
}

function renderJadwalList() {
  if (!jadwalList.length) {
    setHTML("jadwal-list", `<p class="text-xs text-slate-400 py-2">Belum ada jadwal mengajar.</p>`);
    return;
  }
  setHTML(
    "jadwal-list",
    jadwalList
      .map(
        (j) => `
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
          <div>
            <p class="text-xs font-bold text-slate-800">${escapeHTML(j.hari)} • ${escapeHTML(getNamaMapelById(j.mapel_id))}</p>
            <p class="text-[11px] text-slate-500">Jam ${escapeHTML(j.jam_ke || "-")} • Kelas ${escapeHTML(j.kelas || "-")} • <strong>${escapeHTML(j.jumlah_jam || j.jumlah_jp || 0)} JP</strong></p>
          </div>
          <div class="flex gap-1 shrink-0">
            <button type="button" onclick="editJadwal('${escapeHTML(String(j.id))}')" class="px-2 py-1 rounded bg-white border border-slate-200 text-[10px] font-semibold">Edit</button>
            <button type="button" onclick="deleteJadwal('${escapeHTML(String(j.id))}')" class="px-2 py-1 rounded bg-red-50 text-red-600 text-[10px] font-semibold">Hapus</button>
          </div>
        </div>`
      )
      .join("")
  );
}

function editJadwal(id) {
  const j = jadwalList.find((x) => String(x.id) === String(id));
  if (!j) return;
  el("jadwal-id").value = j.id;
  el("jadwal-mapel-id").value = j.mapel_id || "";
  el("jadwal-hari").value = j.hari || "Senin";
  el("jadwal-jam-ke").value = j.jam_ke || "";
  el("jadwal-jumlah-jam").value = j.jumlah_jam || j.jumlah_jp || "";
  el("jadwal-kelas").value = j.kelas || "";
}

function resetJadwalForm() {
  el("jadwal-form")?.reset();
  if (el("jadwal-id")) el("jadwal-id").value = "";
}

el("jadwal-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!checkSupabaseKeyReady()) return;

  const id = el("jadwal-id").value;
  const payload = {
    user_id: currentUser.id,
    mapel_id: el("jadwal-mapel-id").value,
    hari: el("jadwal-hari").value,
    jam_ke: el("jadwal-jam-ke").value.trim(),
    jumlah_jam: Number(el("jadwal-jumlah-jam").value) || 0,
    kelas: el("jadwal-kelas").value.trim(),
  };

  try {
    const res = id
      ? await supabaseClient.from("jadwal_guru").update(payload).eq("id", id)
      : await supabaseClient.from("jadwal_guru").insert([payload]);
    if (res.error) throw res.error;
    resetJadwalForm();
    showToast("Jadwal mengajar disimpan!");
    await reloadAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
});

async function deleteJadwal(id) {
  if (!confirm("Hapus jadwal ini?")) return;
  try {
    const { error } = await supabaseClient.from("jadwal_guru").delete().eq("id", id);
    if (error) throw error;
    showToast("Jadwal dihapus.");
    await reloadAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// =============================================================================
// [LOGIC PAGE 3] RINCIAN PEKAN EFEKTIF (RPE)
// =============================================================================
function onSelectRPEMapel() {
  const mapelId = el("rpe-mapel-id")?.value;
  if (!mapelId) return;
  const jp = ambilJPPerMingguGuru(mapelId);
  if (el("rpe-jp") && jp > 0) el("rpe-jp").value = jp;

  const saved = dokumenList.find((d) => String(d.mapel_id) === String(mapelId) && d.jenis_dokumen === "RPE");
  if (saved) {
    setHTML("rpe-output", saved.konten_html || "");
    el("btn-simpan-rpe").disabled = false;
    el("btn-word-rpe").disabled = false;
  }
}

el("rpe-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = el("rpe-mapel-id").value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  if (!mapelObj) return showToast("Pilih mata pelajaran dulu.", "error");

  const kaldikId = el("rpe-kaldik-id").value;
  const kaldikObj = kaldikList.find((k) => String(k.id) === String(kaldikId));
  const jadwalTeks = jadwalList
    .filter((j) => String(j.mapel_id) === String(mapelId))
    .map((j) => `${j.hari} jam ${j.jam_ke || "-"} (${j.jumlah_jam || j.jumlah_jp || 0} JP)`)
    .join("; ");

  const btn = el("btn-generate-rpe");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menyusun RPE...</span>`;
  refreshIcons();

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "RPE",
        mapel: mapelObj.nama_mapel,
        kelas: mapelObj.kelas,
        fase: mapelObj.fase,
        tahunAjaran: mapelObj.tahun_ajaran,
        semester: el("rpe-semester").value,
        jpPerMinggu: Number(el("rpe-jp").value) || ambilJPPerMingguGuru(mapelId),
        jadwalTeks,
        kaldikTeks: kaldikObj?.isi_teks || kaldikObj?.keterangan || "",
        referensiCP: mapelObj.isi_cp || "",
        detail: el("rpe-catatan").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal menyusun RPE.");
    setHTML("rpe-output", data.result || "<p>Tidak ada hasil.</p>");
    el("btn-simpan-rpe").disabled = false;
    el("btn-word-rpe").disabled = false;
    showToast("RPE berhasil disusun!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Proses RPE Sekarang</span>`;
    refreshIcons();
  }
});

async function simpanRPEDokumen() {
  const mapelId = el("rpe-mapel-id")?.value;
  const html = el("rpe-output")?.innerHTML?.trim();
  if (!mapelId || !html) return showToast("Belum ada hasil RPE untuk disimpan.", "error");
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  const sem = el("rpe-semester")?.value || "Ganjil";

  try {
    const { error } = await supabaseClient.from("dokumen_perangkat").insert([{
      user_id: currentUser.id,
      mapel_id: mapelId,
      jenis_dokumen: "RPE",
      judul_dokumen: `RPE ${mapelObj?.nama_mapel || ""} - Semester ${sem}`,
      konten_html: html,
    }]);
    if (error) throw error;
    await refreshPlanningProgress();
    showToast("RPE berhasil disimpan ke Arsip!");
  } catch (err) {
    showToast(err.message, "error");
  }
}

// =============================================================================
// [LOGIC PAGE 4] ALUR TUJUAN PEMBELAJARAN (ATP)
// =============================================================================
async function onSelectATPMapel() {
  const mapelId = el("atp-mapel-id")?.value;
  if (!mapelId) {
    activeATPList = [];
    renderATPView();
    return;
  }
  try {
    const { data, error } = await supabaseClient
      .from("atp_tp")
      .select("*")
      .eq("mapel_id", mapelId)
      .order("urutan", { ascending: true });
    if (error) throw error;
    activeATPList = data || [];
  } catch (err) {
    showToast(err.message, "error");
    activeATPList = [];
  }
  renderATPView();
}

function renderATPView() {
  if (!activeATPList.length) {
    setHTML("atp-flow-container", `<span class="text-slate-400">Belum ada TP untuk mapel ini. Klik <strong>Analisis CP &rarr; ATP</strong> atau <strong>Tambah TP Manual</strong>.</span>`);
    setHTML("atp-tbody", `<tr><td colspan="7" class="py-8 text-center text-slate-400">Belum ada data ATP.</td></tr>`);
    return;
  }

  const flow = activeATPList
    .map(
      (tp, i) => `
      <div class="px-2.5 py-1.5 rounded-lg border ${String(tp.semester).toLowerCase() === "genap" ? "bg-indigo-50 border-indigo-200 text-indigo-800" : "bg-emerald-50 border-emerald-200 text-emerald-800"} flex items-center gap-1.5">
        <span class="font-bold">${escapeHTML(tp.kode_tp || `TP-${i + 1}`)}</span>
        <span class="text-[10px] opacity-80">(${escapeHTML(tp.alokasi_jp || 0)} JP)</span>
      </div>
      ${i < activeATPList.length - 1 ? `<span class="text-slate-300 font-bold">&rarr;</span>` : ""}`
    )
    .join("");
  setHTML("atp-flow-container", flow);

  const rows = activeATPList
    .map(
      (tp, idx) => `
      <tr>
        <td class="py-2.5 px-2 text-center font-semibold text-slate-500">${idx + 1}</td>
        <td class="py-2.5 px-2">
          <span class="font-bold text-slate-900 block">${escapeHTML(tp.kode_tp || "-")}</span>
          <span class="text-[10px] px-1.5 py-0.5 rounded ${String(tp.semester).toLowerCase() === "genap" ? "bg-indigo-100 text-indigo-700" : "bg-emerald-100 text-emerald-700"}">${escapeHTML(tp.semester || "Ganjil")}</span>
        </td>
        <td class="py-2.5 px-2">
          <span class="font-medium text-slate-800 block">${escapeHTML(tp.elemen || "-")}</span>
          <span class="text-[10px] text-slate-500">${escapeHTML(tp.level_solo || "-")}</span>
        </td>
        <td class="py-2.5 px-2 text-slate-700">${escapeHTML(tp.tujuan_pembelajaran || "-")}</td>
        <td class="py-2.5 px-2 text-slate-600">${escapeHTML(tp.topik_materi || "-")}</td>
        <td class="py-2.5 px-2 text-center font-bold text-emerald-700">${escapeHTML(tp.alokasi_jp || 0)} JP</td>
        <td class="py-2.5 px-2 text-center whitespace-nowrap">
          <button type="button" onclick="openModalATP('${escapeHTML(String(tp.id))}')" class="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-semibold mr-1">Edit</button>
          <button type="button" onclick="deleteATPItem('${escapeHTML(String(tp.id))}')" class="px-2 py-1 rounded bg-red-50 hover:bg-red-100 text-red-600 text-[10px] font-semibold">Hapus</button>
        </td>
      </tr>`
    )
    .join("");
  setHTML("atp-tbody", rows);
}

async function generateATPViaAI() {
  const mapelId = el("atp-mapel-id")?.value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  if (!mapelObj) return showToast("Pilih mata pelajaran dulu.", "error");
  if (!mapelObj.isi_cp?.trim()) return showToast("Teks CP di Submenu 1 masih kosong.", "error");

  const btn = el("btn-generate-atp");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menganalisis CP...</span>`;
  refreshIcons();

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "ATP",
        mapel: mapelObj.nama_mapel,
        kelas: mapelObj.kelas,
        fase: mapelObj.fase,
        jpPerMinggu: ambilJPPerMingguGuru(mapelId),
        jumlahTP: el("atp-jumlah-tp").value ? Number(el("atp-jumlah-tp").value) : null,
        topik: el("atp-topik").value.trim(),
        referensiCP: mapelObj.isi_cp,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal menyusun ATP.");
    const items = Array.isArray(data.items) ? data.items : [];
    if (!items.length) throw new Error("AI tidak mengembalikan daftar TP.");

    // Ganti TP lama mapel ini dengan hasil analisis baru
    await supabaseClient.from("atp_tp").delete().eq("mapel_id", mapelId);
    const rowsToInsert = items.map((it, idx) => ({
      user_id: currentUser.id,
      mapel_id: mapelId,
      urutan: Number(it.urutan) || idx + 1,
      kode_tp: it.kode_tp || `TP-${String(idx + 1).padStart(2, "0")}`,
      semester: it.semester || (idx < Math.ceil(items.length / 2) ? "Ganjil" : "Genap"),
      elemen: it.elemen || "",
      capaian_pembelajaran: it.capaian_pembelajaran || "",
      level_solo: it.level_solo || "Multistructural",
      tujuan_pembelajaran: it.tujuan_pembelajaran || "",
      topik_materi: it.topik_materi || "",
      strategi_model: it.strategi_model || "",
      metode_pembelajaran: it.metode_pembelajaran || "",
      alokasi_jp: Number(it.alokasi_jp) || Math.max(2, ambilJPPerMingguGuru(mapelId)),
    }));
    const { error } = await supabaseClient.from("atp_tp").insert(rowsToInsert);
    if (error) throw error;

    await onSelectATPMapel();
    await reloadAllData();
    showToast(`${rowsToInsert.length} TP berhasil disusun & disimpan!`);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Analisis CP &rarr; ATP</span>`;
    refreshIcons();
  }
}

function openModalATP(editId = "") {
  const mapelId = el("atp-mapel-id")?.value;
  if (!mapelId) return showToast("Pilih mata pelajaran di Submenu 4 terlebih dahulu.", "warning");
  el("atp-form")?.reset();
  el("atp-edit-id").value = "";
  el("atp-urutan").value = activeATPList.length + 1;
  el("atp-kode").value = `TP-${String(activeATPList.length + 1).padStart(2, "0")}`;
  el("atp-jp").value = ambilJPPerMingguGuru(mapelId) || 4;

  if (editId) {
    const tp = activeATPList.find((x) => String(x.id) === String(editId));
    if (tp) {
      el("atp-edit-id").value = tp.id;
      el("atp-kode").value = tp.kode_tp || "";
      el("atp-urutan").value = tp.urutan || 1;
      el("atp-semester").value = tp.semester || "Ganjil";
      el("atp-jp").value = tp.alokasi_jp || 4;
      el("atp-elemen").value = tp.elemen || "";
      el("atp-solo").value = tp.level_solo || "Unistructural";
      el("atp-tp-teks").value = tp.tujuan_pembelajaran || "";
      el("atp-materi").value = tp.topik_materi || "";
      el("atp-model").value = tp.strategi_model || "";
      el("atp-metode").value = tp.metode_pembelajaran || "";
      el("atp-cp-elemen").value = tp.capaian_pembelajaran || "";
    }
  }
  el("modal-atp")?.classList.remove("hidden");
  refreshIcons();
}

function closeModalATP() {
  el("modal-atp")?.classList.add("hidden");
}

el("atp-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = el("atp-mapel-id")?.value;
  if (!mapelId) return;
  const editId = el("atp-edit-id").value;
  const payload = {
    user_id: currentUser.id,
    mapel_id: mapelId,
    kode_tp: el("atp-kode").value.trim(),
    urutan: Number(el("atp-urutan").value) || 1,
    semester: el("atp-semester").value,
    alokasi_jp: Number(el("atp-jp").value) || 2,
    elemen: el("atp-elemen").value.trim(),
    level_solo: el("atp-solo").value,
    tujuan_pembelajaran: el("atp-tp-teks").value.trim(),
    topik_materi: el("atp-materi").value.trim(),
    strategi_model: el("atp-model").value.trim(),
    metode_pembelajaran: el("atp-metode").value.trim(),
    capaian_pembelajaran: el("atp-cp-elemen").value.trim(),
  };

  try {
    const res = editId
      ? await supabaseClient.from("atp_tp").update(payload).eq("id", editId)
      : await supabaseClient.from("atp_tp").insert([payload]);
    if (res.error) throw res.error;
    closeModalATP();
    await onSelectATPMapel();
    populateJurnalCPDropdown();
    showToast("TP berhasil disimpan!");
  } catch (err) {
    showToast(err.message, "error");
  }
});

async function deleteATPItem(id) {
  if (!confirm("Hapus Tujuan Pembelajaran ini?")) return;
  try {
    const { error } = await supabaseClient.from("atp_tp").delete().eq("id", id);
    if (error) throw error;
    await onSelectATPMapel();
    showToast("TP dihapus.");
  } catch (err) {
    showToast(err.message, "error");
  }
}

// =============================================================================
// [LOGIC PAGE 5] PROTA & PROMES (MINGGU DINAMIS 4/5 PEKAN + AUTO-FIT JP)
// =============================================================================
function hitungJumlahMingguBulan(tahun, bulanIndex0Sampai11) {
  const lastDay = new Date(tahun, bulanIndex0Sampai11 + 1, 0).getDate();
  let jumlahSenin = 0;
  for (let d = 1; d <= lastDay; d++) {
    if (new Date(tahun, bulanIndex0Sampai11, d).getDay() === 1) jumlahSenin++;
  }
  return jumlahSenin >= 5 ? 5 : 4;
}

function renderPengaturanMingguBulan() {
  const container = el("prota-minggu-container");
  if (!container) return;

  const semester = el("prota-semester-select")?.value || "Ganjil";
  const tahun = parseInt(el("prota-tahun-input")?.value || "2026", 10);
  const daftarBulan =
    semester === "Ganjil"
      ? [
          { nama: "Juli", idx: 6 },
          { nama: "Agustus", idx: 7 },
          { nama: "September", idx: 8 },
          { nama: "Oktober", idx: 9 },
          { nama: "November", idx: 10 },
          { nama: "Desember", idx: 11 },
        ]
      : [
          { nama: "Januari", idx: 0 },
          { nama: "Februari", idx: 1 },
          { nama: "Maret", idx: 2 },
          { nama: "April", idx: 3 },
          { nama: "Mei", idx: 4 },
          { nama: "Juni", idx: 5 },
        ];

  container.innerHTML = daftarBulan
    .map((b) => {
      const jml = hitungJumlahMingguBulan(tahun, b.idx);
      return `
        <div class="bg-white border border-slate-200 rounded-lg p-2 flex flex-col gap-1">
          <span class="text-[11px] font-bold text-slate-700">${b.nama}</span>
          <select data-bulan="${b.nama}" class="prota-minggu-input w-full px-2 py-1 rounded border border-slate-300 text-[11px] bg-white">
            <option value="4" ${jml === 4 ? "selected" : ""}>4 Minggu</option>
            <option value="5" ${jml === 5 ? "selected" : ""}>5 Minggu</option>
          </select>
        </div>`;
    })
    .join("");
}

function getStrukturBulanMinggu() {
  const hasil = [];
  document.querySelectorAll(".prota-minggu-input").forEach((node) => {
    hasil.push({
      bulan: node.getAttribute("data-bulan"),
      jumlahMinggu: parseInt(node.value, 10) || 4,
    });
  });
  return hasil;
}

/**
 * Penyeimbang JP otomatis agar total TP pas dengan kapasitas KBM semester.
 */
function seimbangkanTPUntukProsem(daftarTP, kapasitasJP, jpPerMinggu) {
  const step = Math.max(1, Number(jpPerMinggu) || 2);
  const targetJP = Math.floor(Math.max(0, Number(kapasitasJP) || 0) / step) * step;

  const tpAktif = (daftarTP || []).map((tp) => {
    const jpAsli = Number(tp.alokasi_jp) || step;
    const jpBulat = Math.max(step, Math.round(jpAsli / step) * step);
    return { ...tp, jp_asli: jpAsli, alokasi_jp: jpBulat };
  });

  const tpDikeluarkan = [];
  const totalOf = (arr) => arr.reduce((sum, tp) => sum + (Number(tp.alokasi_jp) || 0), 0);
  const totalAwal = (daftarTP || []).reduce((sum, tp) => sum + (Number(tp.alokasi_jp) || 0), 0);

  if (!tpAktif.length || targetJP === 0) {
    return { tpAktif, tpDikeluarkan, totalAwal, totalAkhir: 0, selisihAwal: targetJP - totalAwal };
  }

  while (totalOf(tpAktif) > targetJP && tpAktif.length > 1) {
    tpDikeluarkan.unshift(tpAktif.pop());
  }
  if (totalOf(tpAktif) > targetJP && tpAktif.length === 1) {
    tpAktif[0].alokasi_jp = targetJP;
  }

  let sisa = targetJP - totalOf(tpAktif);
  while (sisa >= step) {
    let idxTarget = tpAktif.length - 1;
    for (let i = tpAktif.length - 2; i >= 0; i--) {
      if (tpAktif[i].alokasi_jp < tpAktif[idxTarget].alokasi_jp) idxTarget = i;
    }
    tpAktif[idxTarget].alokasi_jp += step;
    sisa -= step;
  }

  return { tpAktif, tpDikeluarkan, totalAwal, totalAkhir: totalOf(tpAktif), selisihAwal: targetJP - totalAwal };
}

async function onSelectProtaMapel() {
  const mapelId = el("prota-mapel-id")?.value;
  if (!mapelId) {
    setText("prota-atp-status", "Pilih mapel untuk memeriksa kapasitas JP & daftar ATP.");
    cacheProtaTPList = [];
    return;
  }

  const jp = ambilJPPerMingguGuru(mapelId);
  if (el("prota-jp-input") && jp > 0) el("prota-jp-input").value = jp;

  try {
    const { data } = await supabaseClient
      .from("atp_tp")
      .select("*")
      .eq("mapel_id", mapelId)
      .order("urutan", { ascending: true });
    cacheProtaTPList = data || [];
  } catch {
    cacheProtaTPList = [];
  }

  const totalATPJP = cacheProtaTPList.reduce((s, t) => s + (Number(t.alokasi_jp) || 0), 0);
  setHTML(
    "prota-atp-status",
    cacheProtaTPList.length
      ? `Ditemukan <strong>${cacheProtaTPList.length} TP</strong> (Total ${totalATPJP} JP) • JP aktif: <strong>${jp || "-"} JP/mgg</strong>`
      : `⚠ Belum ada TP di Submenu 4. AI akan menurunkan TP otomatis dari CP Submenu 1.`
  );

  const saved = dokumenList.find(
    (d) => String(d.mapel_id) === String(mapelId) && d.jenis_dokumen === "PROTA_PROMES"
  );
  if (saved) {
    setHTML("prota-output", saved.konten_html || "");
    el("btn-simpan-prota-arsip").disabled = false;
    el("btn-word-prota").disabled = false;
  }
}

function jalankanAutoFitProsemLokal() {
  const mapelId = el("prota-mapel-id")?.value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu.", "warning");
  if (!cacheProtaTPList.length) return showToast("Belum ada TP di Submenu 4 untuk diseimbangkan.", "warning");

  const semester = el("prota-semester-select")?.value || "Ganjil";
  const jpPerMinggu = Number(el("prota-jp-input")?.value) || ambilJPPerMingguGuru(mapelId) || 2;
  const struktur = getStrukturBulanMinggu();
  const totalPekanKalender = struktur.reduce((s, b) => s + b.jumlahMinggu, 0);
  const pekanEfektifEst = Math.max(1, totalPekanKalender - 7); // estimasi awal 7 pekan non-efektif
  const kapasitasJP = pekanEfektifEst * jpPerMinggu;

  const tpSemester = cacheProtaTPList.filter(
    (t) => String(t.semester || "Ganjil").toLowerCase() === semester.toLowerCase()
  );
  const targetList = tpSemester.length ? tpSemester : cacheProtaTPList;
  const hasil = seimbangkanTPUntukProsem(targetList, kapasitasJP, jpPerMinggu);
  cacheProtaAutoFit = hasil;

  const infoAlert = hasil.tpDikeluarkan.length
    ? `<p style="color:#b45309; background:#fef3c7; border:1px solid #fcd34d; padding:8px; border-radius:6px;">⚠ Kapasitas KBM terbatas: <strong>${hasil.tpDikeluarkan.length} TP akhir</strong> disisihkan sementara (${hasil.tpDikeluarkan.map((t) => escapeHTML(t.kode_tp)).join(", ")}).</p>`
    : `<p style="color:#065f46; background:#ecfdf5; border:1px solid #a7f3d0; padding:8px; border-radius:6px;">✓ Semua TP berhasil diseimbangkan ke kapasitas <strong>${hasil.totalAkhir} JP</strong> (${pekanEfektifEst} pekan efektif &times; ${jpPerMinggu} JP/mgg; total kalender ${totalPekanKalender} pekan).</p>`;

  const rows = hasil.tpAktif
    .map(
      (tp, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td><strong>${escapeHTML(tp.kode_tp)}</strong></td>
        <td>${escapeHTML(tp.tujuan_pembelajaran || tp.topik_materi || "-")}</td>
        <td style="text-align:center;">${tp.jp_asli} JP</td>
        <td style="text-align:center; font-weight:bold; color:#047857;">${tp.alokasi_jp} JP</td>
      </tr>`
    )
    .join("");

  setHTML(
    "prota-output",
    `<h3>Pratinjau Auto-Fit Alokasi JP — ${escapeHTML(mapelObj.nama_mapel)} (${escapeHTML(semester)})</h3>
     ${infoAlert}
     <table>
       <thead>
         <tr><th>No</th><th>Kode</th><th>Tujuan Pembelajaran</th><th>JP Awal</th><th>JP Auto-Fit</th></tr>
       </thead>
       <tbody>${rows}</tbody>
     </table>
     <p><em>Klik <strong>Terapkan Auto-Fit ke ATP</strong> untuk memperbarui JP di database, atau klik <strong>Proses AI</strong> untuk mencetak matriks Prota &amp; Promes lengkap.</em></p>`
  );
  el("btn-simpan-autofit-atp").disabled = !hasil.tpAktif.length;
  el("btn-simpan-prota-arsip").disabled = false;
  el("btn-word-prota").disabled = false;
  showToast("Auto-Fit lokal selesai dihitung!");
}

async function simpanPenyesuaianProsemKeATP() {
  if (!cacheProtaAutoFit?.tpAktif?.length) return showToast("Jalankan Auto-Fit terlebih dahulu.", "warning");
  try {
    for (const tp of cacheProtaAutoFit.tpAktif) {
      await supabaseClient.from("atp_tp").update({ alokasi_jp: tp.alokasi_jp }).eq("id", tp.id);
    }
    showToast("Alokasi JP hasil Auto-Fit berhasil disimpan ke tabel ATP!");
    await onSelectProtaMapel();
    await reloadAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function prosesGenerateProtaPromes() {
  const mapelId = el("prota-mapel-id")?.value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu.", "warning");

  const kaldikId = el("prota-kaldik-id")?.value;
  const kaldikObj = kaldikList.find((k) => String(k.id) === String(kaldikId));
  const semester = el("prota-semester-select")?.value || "Ganjil";
  const jpPerMinggu = Number(el("prota-jp-input")?.value) || ambilJPPerMingguGuru(mapelId) || 2;
  const strukturBulanMinggu = getStrukturBulanMinggu();
  const daftarATPText = cacheProtaTPList
    .map(
      (t) =>
        `[${t.kode_tp}] Semester ${t.semester || "Ganjil"} | Elemen: ${t.elemen || "-"} | TP: ${t.tujuan_pembelajaran} | Materi: ${t.topik_materi || "-"} | Alokasi: ${t.alokasi_jp || jpPerMinggu} JP`
    )
    .join("\n");

  const btn = el("btn-generate-prota");
  btn.disabled = true;
  btn.textContent = "Menyusun...";

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "PROTA_PROMES",
        mapel: mapelObj.nama_mapel,
        kelas: mapelObj.kelas,
        fase: mapelObj.fase,
        tahunAjaran: mapelObj.tahun_ajaran || `${el("prota-tahun-input")?.value || "2026"}/${Number(el("prota-tahun-input")?.value || 2026) + 1}`,
        semester,
        cakupanProta: "Ganjil & Genap",
        jpPerMinggu,
        daftarATP: daftarATPText,
        daftarTP: daftarATPText,
        strukturBulanMinggu,
        kaldikTeks: kaldikObj?.isi_teks || kaldikObj?.keterangan || el("prota-catatan-kaldik")?.value || "",
        catatanKaldik: el("prota-catatan-kaldik")?.value || "",
        referensiCP: mapelObj.isi_cp || "",
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal menyusun Prota & Promes.");
    setHTML("prota-output", data.result || "<p>Tidak ada hasil.</p>");
    el("btn-simpan-prota-arsip").disabled = false;
    el("btn-word-prota").disabled = false;
    showToast("Prota & Promes berhasil disusun!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Proses AI";
  }
}

async function simpanProtaPromesKeArsip() {
  const mapelId = el("prota-mapel-id")?.value;
  const html = el("prota-output")?.innerHTML?.trim();
  if (!mapelId || !html) return showToast("Belum ada hasil Prota & Promes.", "warning");
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  try {
    const { error } = await supabaseClient.from("dokumen_perangkat").insert([{
      user_id: currentUser.id,
      mapel_id: mapelId,
      jenis_dokumen: "PROTA_PROMES",
      judul_dokumen: `Prota & Promes ${mapelObj?.nama_mapel || ""}`,
      konten_html: html,
    }]);
    if (error) throw error;
    await refreshPlanningProgress();
    showToast("Prota & Promes berhasil disimpan ke Arsip!");
  } catch (err) {
    showToast(err.message, "error");
  }
}

// =============================================================================
// [LOGIC PAGE 6] MODUL AJAR / RPP PEMBELAJARAN MENDALAM (M5.LK2 & LK 3)
// =============================================================================
const INDIKATOR_VERIFIKASI_LK = [
  "Identitas satuan pendidikan, guru, kelas, & alokasi JP sesuai input pengajar",
  "8 Dimensi Profil Lulusan relevan & nyata dikuatkan dalam aktivitas",
  "Keselarasan CP (Kepka 046/2025), TP, langkah belajar, dan asesmen",
  "Kerangka PM lengkap: Praktik Pedagogis, Kemitraan, Lingkungan, Digital",
  "Pengalaman belajar eksplisit: Memahami – Mengaplikasi – Merefleksi",
  "Prinsip PM tampak jelas: Berkesadaran, Bermakna, Menggembirakan",
  "Interaksi saling memuliakan (verbal & nonverbal) tergambar di langkah inti",
  "Asesmen lengkap: Diagnostik, Formatif, Sumatif (tanpa skor/poin kaku pada LK 3)",
  "Format Lampiran LK 3 (Bukti, Catatan, & Refleksi Guru) siap dipakai observer",
  "Rincian alokasi menit tiap pertemuan pas sesuai jumlah JP × menit/JP",
];

function renderChecklistKesiapanLK() {
  const box = el("modul-checklist-lk");
  if (!box) return;
  box.innerHTML = INDIKATOR_VERIFIKASI_LK.map(
    (teks, idx) => `
      <label class="flex items-start gap-2 bg-white border border-emerald-100 rounded-lg p-2 cursor-pointer">
        <input type="checkbox" class="mt-0.5 modul-cek-lk" data-idx="${idx}" checked />
        <span>${escapeHTML(teks)}</span>
      </label>`
  ).join("");
}

function muatOpsiMapelModulAjar() {
  cacheMapelModul = [...mapelList];
  const sel = el("modul-mapel");
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML =
    `<option value="">-- Pilih Mapel --</option>` +
    cacheMapelModul
      .map((m) => `<option value="${escapeHTML(String(m.id))}">${escapeHTML(m.nama_mapel)} (${escapeHTML(m.kelas || m.fase || "-")})</option>`)
      .join("");
  if (prev && cacheMapelModul.some((m) => String(m.id) === String(prev))) sel.value = prev;
}

async function muatTPUntukModulAjar() {
  const mapelId = el("modul-mapel")?.value;
  const selTP = el("modul-tp");
  if (!selTP) return;
  selTP.innerHTML = `<option value="">-- Pilih Kode TP --</option>`;
  if (!mapelId) return;

  const jpAktif = ambilJPPerMingguGuru(mapelId);
  if (el("modul-jp-minggu")) el("modul-jp-minggu").value = jpAktif > 0 ? jpAktif : "";

  try {
    const { data, error } = await supabaseClient
      .from("atp_tp")
      .select("*")
      .eq("mapel_id", mapelId)
      .order("urutan", { ascending: true });
    if (error) throw error;
    cacheATPModul = data || [];
    selTP.innerHTML =
      `<option value="">-- Pilih Kode TP --</option>` +
      cacheATPModul
        .map(
          (tp) =>
            `<option value="${escapeHTML(String(tp.id))}">[${escapeHTML(tp.kode_tp || "TP")}] (${escapeHTML(tp.semester || "-")}, ${escapeHTML(tp.alokasi_jp || "-")} JP) — ${escapeHTML((tp.topik_materi || tp.tujuan_pembelajaran || "").slice(0, 65))}</option>`
        )
        .join("");
  } catch (err) {
    showToast("Gagal memuat daftar ATP: " + err.message, "error");
  }
  updateRingkasanMenitModul();
}

function terapkanTPKeFormModul() {
  const tpId = el("modul-tp")?.value;
  const tp = cacheATPModul.find((x) => String(x.id) === String(tpId));
  if (!tp) return;
  el("modul-alokasi-jp").value = tp.alokasi_jp || "";
  el("modul-model").value = tp.strategi_model || "";
  el("modul-metode").value = tp.metode_pembelajaran || "";
  hitungUlangPertemuanModul();
}

function hitungUlangPertemuanModul() {
  const totalJP = Number(el("modul-alokasi-jp")?.value) || 0;
  const jpPerMgg = Number(el("modul-jp-minggu")?.value) || 0;
  if (totalJP > 0 && jpPerMgg > 0 && el("modul-pertemuan")) {
    el("modul-pertemuan").value = Math.max(1, Math.ceil(totalJP / jpPerMgg));
  }
  updateRingkasanMenitModul();
}

function updateRingkasanMenitModul() {
  const totalJP = Number(el("modul-alokasi-jp")?.value) || 0;
  const pertemuan = Number(el("modul-pertemuan")?.value) || 1;
  const menitPerJP = Number(el("modul-menit-jp")?.value) || 45;
  if (totalJP <= 0) {
    setText("modul-ringkasan-menit", "Isi Total JP TP dan JP/minggu untuk menghitung total menit.");
    return;
  }
  const totalMenit = totalJP * menitPerJP;
  const menitPerPertemuan = Math.round(totalMenit / Math.max(1, pertemuan));
  setText(
    "modul-ringkasan-menit",
    `Estimasi: ${totalJP} JP × ${menitPerJP} mnt = ${totalMenit} mnt (${pertemuan} pertemuan @ ±${menitPerPertemuan} mnt).`
  );
}

async function prosesGenerateModulAjar() {
  const mapelId = el("modul-mapel")?.value;
  const tpId = el("modul-tp")?.value;
  const jpPerMinggu = Number(el("modul-jp-minggu")?.value) || 0;
  const alokasiJPTP = Number(el("modul-alokasi-jp")?.value) || 0;
  const jumlahPertemuan = Number(el("modul-pertemuan")?.value) || 1;
  const menitPerJP = Number(el("modul-menit-jp")?.value) || 45;

  if (!mapelId) return showToast("Pilih mata pelajaran terlebih dahulu.", "warning");
  if (alokasiJPTP <= 0 && jpPerMinggu <= 0) return showToast("Isi JP/minggu atau Total JP TP.", "warning");

  const mapelObj = cacheMapelModul.find((m) => String(m.id) === String(mapelId));
  const tpObj = cacheATPModul.find((x) => String(x.id) === String(tpId));
  const dimensiDPL = Array.from(document.querySelectorAll(".modul-dpl:checked")).map((c) => c.value);
  const totalJP = alokasiJPTP || jpPerMinggu;
  const alokasiWaktu = `${jumlahPertemuan} Pertemuan (${totalJP} JP x ${menitPerJP} menit = ${totalJP * menitPerJP} menit)`;

  const btn = el("btn-generate-modul");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menyusun Modul Ajar...</span>`;
  refreshIcons();

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "RPP",
        satuanPendidikan: profilSekolah?.nama_sekolah || "",
        namaSekolah: profilSekolah?.nama_sekolah || "",
        namaPenyusun: profilSekolah?.nama_guru || currentUser?.user_metadata?.nama_lengkap || "",
        namaGuru: profilSekolah?.nama_guru || currentUser?.user_metadata?.nama_lengkap || "",
        nipGuru: profilSekolah?.nip_guru || "",
        kepalaSekolah: profilSekolah?.kepala_sekolah || "",
        nipKepsek: profilSekolah?.nip_kepsek || "",
        wakaKurikulum: profilSekolah?.waka_kurikulum || "",
        nipWaka: profilSekolah?.nip_waka || "",
        kotaTanggal: `${profilSekolah?.kota || "............"}, ${new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}`,
        tahunAjaran: mapelObj?.tahun_ajaran || "2026/2027",
        semester: tpObj?.semester || "Ganjil",
        mapel: mapelObj?.nama_mapel || "",
        fase: mapelObj?.fase || "",
        kelas: mapelObj?.kelas || "",
        jpPerMinggu,
        alokasiJPTP: totalJP,
        jumlahPertemuan,
        menitPerJP,
        alokasiWaktu,
        kodeTP: tpObj?.kode_tp || "",
        elemen: tpObj?.elemen || "",
        cpElemen: tpObj?.capaian_pembelajaran || "",
        tujuanPembelajaran: tpObj?.tujuan_pembelajaran || "",
        temaProjek: tpObj?.topik_materi || el("modul-catatan")?.value || "",
        topik: tpObj?.topik_materi || el("modul-catatan")?.value || "",
        strategiModel: el("modul-model")?.value || "",
        metodePembelajaran: el("modul-metode")?.value || "",
        dimensiDPL,
        referensiCP: mapelObj?.isi_cp || "",
        detail: el("modul-catatan")?.value || "",
      }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal menyusun Modul Ajar.");

    cacheHasilModulHTML = data.result || "";
    setHTML("modul-hasil-preview", cacheHasilModulHTML);
    el("btn-simpan-modul")?.classList.remove("hidden");
    el("btn-word-modul")?.classList.remove("hidden");
    renderChecklistKesiapanLK();
    showToast("Modul Ajar / RPP berhasil disusun!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Generate Modul Ajar / RPP</span>`;
    refreshIcons();
  }
}

async function simpanModulAjarKeDB() {
  if (!cacheHasilModulHTML) return showToast("Belum ada Modul Ajar yang dihasilkan.", "warning");
  const mapelId = el("modul-mapel")?.value;
  const tpId = el("modul-tp")?.value;
  const tpObj = cacheATPModul.find((x) => String(x.id) === String(tpId));

  try {
    const { error } = await supabaseClient.from("dokumen_perangkat").insert([{
      user_id: currentUser.id,
      mapel_id: mapelId,
      jenis_dokumen: "RPP",
      judul_dokumen: `Modul Ajar ${tpObj?.kode_tp || ""} - ${tpObj?.topik_materi || getNamaMapelById(mapelId)}`.trim(),
      konten_html: cacheHasilModulHTML,
    }]);
    if (error) throw error;
    await refreshPlanningProgress();
    showToast("Modul Ajar berhasil disimpan ke arsip!");
  } catch (err) {
    showToast("Gagal menyimpan ke database: " + err.message, "error");
  }
}

function downloadWordModulAjar() {
  if (!cacheHasilModulHTML) return showToast("Belum ada Modul Ajar untuk diunduh.", "warning");
  downloadWordFromElement("modul-hasil-preview", "Modul_Ajar_PM.doc", false);
}

// =============================================================================
// [LOGIC PAGE 7 & 8] LKPD & ASESMEN (EXAMVIEW)
// =============================================================================
function populateTahap7Dropdowns() {
  const list = Array.isArray(mapelList) ? mapelList : [];
  ["lkpd-mapel-id", "asesmen-mapel-id"].forEach((id) => {
    const sel = el(id);
    if (!sel) return;
    const prevVal = sel.value;
    const options = list
      .map((m) => {
        const label = [m.nama_mapel || "-", m.kelas ? `Kelas ${m.kelas}` : "", m.fase ? `Fase ${m.fase}` : ""]
          .filter(Boolean)
          .join(" • ");
        return `<option value="${escapeHTML(String(m.id))}">${escapeHTML(label)}</option>`;
      })
      .join("");
    sel.innerHTML = `<option value="">-- Pilih Mata Pelajaran --</option>${options}`;
    if (prevVal && list.some((m) => String(m.id) === String(prevVal))) sel.value = prevVal;
  });
}

function getFilteredTPBySemester(list, semesterVal) {
  if (!semesterVal || semesterVal === "Semua") return list;
  const target = semesterVal.toLowerCase();
  return list.filter((t) => String(t.semester || "Ganjil").toLowerCase() === target);
}

function buildTPOptionsHTML(filteredTPs, semesterVal) {
  const totalJP = filteredTPs.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const semLabel = semesterVal === "Semua" ? "Ganjil & Genap" : `Semester ${semesterVal}`;
  const allOption = filteredTPs.length
    ? `<option value="ALL_TP">⭐ All TP — Semua TP ${escapeHTML(semLabel)} (${filteredTPs.length} TP • ${totalJP} JP)</option>`
    : `<option value="ALL_TP">⭐ All TP — Otomatis dari CP (${escapeHTML(semLabel)})</option>`;
  const items = filteredTPs
    .map((t) => {
      const judul = String(t.topik_materi || t.tujuan_pembelajaran || "-").slice(0, 75);
      return `<option value="${escapeHTML(String(t.id))}">[${escapeHTML(t.kode_tp || "TP")}] ${escapeHTML(judul)} (${t.alokasi_jp || 0} JP)</option>`;
    })
    .join("");
  return allOption + items;
}

function renderTPPreviewHTML(filteredTPs, selectedVal, semesterVal, extraInfo = "") {
  const semLabel = semesterVal === "Semua" ? "Ganjil & Genap" : `Semester ${semesterVal}`;
  if (!filteredTPs.length) {
    return `<span class="text-amber-700 font-semibold">⚠ Belum ada TP di Submenu 4 untuk ${escapeHTML(semLabel)}.</span> Sistem akan menurunkan materi langsung dari dokumen CP Submenu 1.${extraInfo}`;
  }
  const chosen =
    selectedVal === "ALL_TP" ? filteredTPs : filteredTPs.filter((t) => String(t.id) === String(selectedVal));
  if (!chosen.length) return `Pilih TP pada dropdown di atas.${extraInfo}`;
  const badges = chosen
    .map(
      (t) =>
        `<span class="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold mr-1 mb-1">[${escapeHTML(t.kode_tp || "TP")}] ${escapeHTML(t.topik_materi || "-")}</span>`
    )
    .join("");
  return `<p class="font-semibold text-slate-700 mb-1">Cakupan aktif (${chosen.length} TP • ${escapeHTML(semLabel)}):</p><div>${badges}</div>${extraInfo}`;
}

// --- SUBMENU 7: LKPD ---
async function onSelectLKPDMapel() {
  const mapelId = el("lkpd-mapel-id")?.value;
  if (!mapelId) {
    lkpdAtpList = [];
    setText("lkpd-tp-preview", "Pilih mata pelajaran dan semester untuk melihat daftar TP.");
    return;
  }
  const { data } = await supabaseClient
    .from("atp_tp")
    .select("*")
    .eq("mapel_id", mapelId)
    .order("urutan", { ascending: true });
  lkpdAtpList = data || [];
  onChangeLKPDSemester();

  const savedDoc = dokumenList.find((d) => String(d.mapel_id) === String(mapelId) && d.jenis_dokumen === "LKPD");
  if (savedDoc) {
    setHTML("lkpd-output", savedDoc.konten_html);
    el("btn-word-lkpd").disabled = false;
    el("btn-copy-lkpd").disabled = false;
  } else {
    setHTML(
      "lkpd-output",
      `<p class="text-slate-400 text-center py-12 text-xs">Belum ada LKPD tersimpan untuk mapel ini. Klik <strong>Proses LKPD Sekarang</strong>.</p>`
    );
    el("btn-word-lkpd").disabled = true;
    el("btn-copy-lkpd").disabled = true;
  }
}

function onChangeLKPDSemester() {
  const sem = el("lkpd-semester")?.value || "Ganjil";
  const filtered = getFilteredTPBySemester(lkpdAtpList, sem);
  setHTML("lkpd-tp-select", buildTPOptionsHTML(filtered, sem));
  onChangeLKPDTP();
}

function onChangeLKPDTP() {
  const mapelId = el("lkpd-mapel-id")?.value;
  const sem = el("lkpd-semester")?.value || "Ganjil";
  const tpVal = el("lkpd-tp-select")?.value || "ALL_TP";
  const filtered = getFilteredTPBySemester(lkpdAtpList, sem);
  const hasRPP = dokumenList.some((d) => String(d.mapel_id) === String(mapelId) && d.jenis_dokumen === "RPP");
  const infoRPP = hasRPP
    ? `<p class="text-[11px] text-emerald-700 mt-1">✓ RPP/PPM tersimpan ditemukan — otomatis dijadikan acuan keselarasan.</p>`
    : "";
  setHTML("lkpd-tp-preview", renderTPPreviewHTML(filtered, tpVal, sem, infoRPP));

  const chosen = tpVal === "ALL_TP" ? filtered : filtered.filter((t) => String(t.id) === String(tpVal));
  const totalJP = chosen.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const alokasiInput = el("lkpd-alokasi");
  if (alokasiInput && totalJP > 0 && !alokasiInput.value.trim()) {
    alokasiInput.placeholder = `Otomatis: ${totalJP} JP (atau ketik manual)`;
  }
}

el("lkpd-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = el("lkpd-mapel-id").value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");

  const semester = el("lkpd-semester").value;
  const tpVal = el("lkpd-tp-select").value;
  const filtered = getFilteredTPBySemester(lkpdAtpList, semester);
  const chosenTPs = tpVal === "ALL_TP" ? filtered : filtered.filter((t) => String(t.id) === String(tpVal));
  const rppDoc = dokumenList.find((d) => String(d.mapel_id) === String(mapelId) && d.jenis_dokumen === "RPP");
  const rppPlain = rppDoc
    ? (rppDoc.konten_html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 3500)
    : "";
  const totalJP = chosenTPs.reduce((s, x) => s + (Number(x.alokasi_jp) || 0), 0);
  const alokasiWaktu = el("lkpd-alokasi").value.trim() || (totalJP > 0 ? `${totalJP} JP` : "");

  const btn = el("btn-generate-lkpd");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menyusun LKPD...</span>`;
  refreshIcons();

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "LKPD",
        mapel: mapelObj.nama_mapel,
        kelas: mapelObj.kelas,
        fase: mapelObj.fase,
        jpPerMinggu: ambilJPPerMingguGuru(mapelId),
        semester,
        tahunAjaran: mapelObj.tahun_ajaran,
        cakupanTP: tpVal === "ALL_TP" ? "ALL_TP" : "SINGLE_TP",
        daftarTP: chosenTPs.map((t) => ({
          kode_tp: t.kode_tp,
          semester: t.semester,
          elemen: t.elemen,
          tujuan_pembelajaran: t.tujuan_pembelajaran,
          topik_materi: t.topik_materi,
          alokasi_jp: t.alokasi_jp,
        })),
        alokasiWaktu,
        referensiRPP: rppPlain,
        referensiCP: mapelObj.isi_cp,
        detail: el("lkpd-catatan").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal menyusun LKPD.");

    setHTML("lkpd-output", data.result);
    el("btn-word-lkpd").disabled = false;
    el("btn-copy-lkpd").disabled = false;

    const labelCakupan = tpVal === "ALL_TP" ? `All TP (${semester})` : chosenTPs[0]?.kode_tp || "TP";
    await supabaseClient.from("dokumen_perangkat").insert([{
      user_id: currentUser.id,
      mapel_id: mapelId,
      jenis_dokumen: "LKPD",
      judul_dokumen: `LKPD ${mapelObj.nama_mapel} - ${labelCakupan}`,
      konten_html: data.result,
    }]);
    await refreshPlanningProgress();
    showToast("LKPD berhasil dibuat & disimpan!");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Proses LKPD Sekarang</span>`;
    refreshIcons();
  }
});

async function copyLKPDText() {
  const txt = el("lkpd-output")?.innerText?.trim();
  if (!txt) return showToast("Belum ada isi LKPD untuk disalin.", "error");
  try {
    await navigator.clipboard.writeText(txt);
    showToast("Isi LKPD disalin ke clipboard!");
  } catch {
    showToast("Gagal menyalin otomatis. Silakan blok teks & tekan Ctrl+C.", "error");
  }
}

// --- SUBMENU 8: ASESMEN & EXAMVIEW ---
function hydrateAsesmenBundleFromHtml(fullHtml) {
  const tmp = document.createElement("div");
  tmp.innerHTML = fullHtml || "";
  const kisiEl = tmp.querySelector(".asesmen-part-kisi");
  const kartuEl = tmp.querySelector(".asesmen-part-kartu");
  const naskahEl = tmp.querySelector(".asesmen-part-naskah");
  const rawEl = tmp.querySelector(".examview-hidden-raw");

  currentAsesmenBundle = {
    fullHtml: fullHtml || "",
    kisiHtml: kisiEl ? kisiEl.outerHTML : fullHtml || "",
    kartuHtml: kartuEl ? kartuEl.outerHTML : "",
    naskahHtml: naskahEl ? naskahEl.outerHTML : "",
    examviewTxt: rawEl
      ? rawEl.textContent.replace(/\r?\n/g, "\r\n").trim()
      : naskahEl
      ? naskahEl.innerText.trim()
      : "",
  };
}

function setAsesmenButtonsEnabled(enabled) {
  ["btn-word-asesmen", "btn-txt-examview", "btn-copy-examview"].forEach((id) => {
    const node = el(id);
    if (node) node.disabled = !enabled;
  });
}

function switchAsesmenTab(tab) {
  asesmenActiveTab = tab;
  ["all", "kisi", "kartu", "naskah"].forEach((t) => {
    const btn = el(`asesmen-tab-${t}`);
    if (!btn) return;
    btn.className =
      t === tab
        ? "px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white"
        : "px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200";
  });

  if (!currentAsesmenBundle.fullHtml) return;
  if (tab === "kisi") {
    setHTML("asesmen-output", currentAsesmenBundle.kisiHtml);
  } else if (tab === "kartu") {
    setHTML("asesmen-output", currentAsesmenBundle.kartuHtml || "<p class='text-slate-400 text-xs p-4'>Kartu soal belum tersedia.</p>");
  } else if (tab === "naskah") {
    setHTML("asesmen-output", currentAsesmenBundle.naskahHtml || "<p class='text-slate-400 text-xs p-4'>Naskah soal belum tersedia.</p>");
  } else {
    const tmp = document.createElement("div");
    tmp.innerHTML = currentAsesmenBundle.fullHtml;
    tmp.querySelectorAll(".examview-hidden-raw").forEach((n) => n.remove());
    setHTML("asesmen-output", tmp.innerHTML);
  }
}

async function onSelectAsesmenMapel() {
  const mapelId = el("asesmen-mapel-id")?.value;
  if (!mapelId) {
    asesmenAtpList = [];
    setText("asesmen-tp-preview", "Pilih mata pelajaran dan semester untuk melihat daftar TP.");
    return;
  }
  const { data } = await supabaseClient
    .from("atp_tp")
    .select("*")
    .eq("mapel_id", mapelId)
    .order("urutan", { ascending: true });
  asesmenAtpList = data || [];
  onChangeAsesmenSemester();

  const savedDoc = dokumenList.find((d) => String(d.mapel_id) === String(mapelId) && d.jenis_dokumen === "ASESMEN");
  if (savedDoc) {
    hydrateAsesmenBundleFromHtml(savedDoc.konten_html);
    switchAsesmenTab(asesmenActiveTab);
    setAsesmenButtonsEnabled(true);
  } else {
    currentAsesmenBundle = { fullHtml: "", kisiHtml: "", kartuHtml: "", naskahHtml: "", examviewTxt: "" };
    setHTML(
      "asesmen-output",
      `<p class="text-slate-400 text-center py-12 text-xs">Belum ada asesmen tersimpan untuk mapel ini. Klik <strong>Generate Kisi-Kisi, Kartu &amp; Naskah Soal</strong>.</p>`
    );
    setAsesmenButtonsEnabled(false);
  }
}

function onChangeAsesmenSemester() {
  const sem = el("asesmen-semester")?.value || "Ganjil";
  const filtered = getFilteredTPBySemester(asesmenAtpList, sem);
  setHTML("asesmen-tp-select", buildTPOptionsHTML(filtered, sem));
  onChangeAsesmenTP();
}

function onChangeAsesmenTP() {
  const sem = el("asesmen-semester")?.value || "Ganjil";
  const tpVal = el("asesmen-tp-select")?.value || "ALL_TP";
  const filtered = getFilteredTPBySemester(asesmenAtpList, sem);
  setHTML("asesmen-tp-preview", renderTPPreviewHTML(filtered, tpVal, sem));
}

el("asesmen-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const mapelId = el("asesmen-mapel-id").value;
  const mapelObj = mapelList.find((m) => String(m.id) === String(mapelId));
  if (!mapelObj) return showToast("Pilih mata pelajaran terlebih dahulu.", "error");

  const semester = el("asesmen-semester").value;
  const tpVal = el("asesmen-tp-select").value;
  const filtered = getFilteredTPBySemester(asesmenAtpList, semester);
  const chosenTPs = tpVal === "ALL_TP" ? filtered : filtered.filter((t) => String(t.id) === String(tpVal));
  const jenisAsesmen = el("asesmen-jenis").value;
  const pgRaw = el("asesmen-jumlah-pg").value;
  const uraianRaw = el("asesmen-jumlah-uraian").value;
  const jumlahPG = pgRaw === "" ? 0 : Math.max(0, Number(pgRaw) || 0);
  const jumlahUraian = uraianRaw === "" ? 0 : Math.max(0, Number(uraianRaw) || 0);
  const detail = el("asesmen-catatan").value.trim();

  if (jumlahPG === 0 && jumlahUraian === 0 && !detail) {
    return showToast("Isi jumlah soal PG/Uraian atau tuliskan jenis soal pada Catatan.", "error");
  }

  const btn = el("btn-generate-asesmen");
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Menyusun Paket Asesmen...</span>`;
  refreshIcons();

  try {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jenis: "ASESMEN",
        mapel: mapelObj.nama_mapel,
        kelas: mapelObj.kelas,
        fase: mapelObj.fase,
        semester,
        tahunAjaran: mapelObj.tahun_ajaran,
        jenisAsesmen,
        jumlahPG,
        jumlahUraian,
        tingkatKesulitan: el("asesmen-kesulitan").value,
        cakupanTP: tpVal === "ALL_TP" ? "ALL_TP" : "SINGLE_TP",
        daftarTP: chosenTPs.map((t) => ({
          kode_tp: t.kode_tp,
          semester: t.semester,
          elemen: t.elemen,
          tujuan_pembelajaran: t.tujuan_pembelajaran,
          topik_materi: t.topik_materi,
          alokasi_jp: t.alokasi_jp,
        })),
        referensiCP: mapelObj.isi_cp,
        detail,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Gagal menyusun asesmen.");

    currentAsesmenBundle = {
      fullHtml: data.result || "",
      kisiHtml: data.kisi_html || "",
      kartuHtml: data.kartu_html || "",
      naskahHtml: data.naskah_html || "",
      examviewTxt: data.examview_txt || "",
    };
    if (!currentAsesmenBundle.kisiHtml) hydrateAsesmenBundleFromHtml(currentAsesmenBundle.fullHtml);

    switchAsesmenTab("all");
    setAsesmenButtonsEnabled(true);

    const labelCakupan = tpVal === "ALL_TP" ? `All TP (${semester})` : chosenTPs[0]?.kode_tp || "TP";
    await supabaseClient.from("dokumen_perangkat").insert([{
      user_id: currentUser.id,
      mapel_id: mapelId,
      jenis_dokumen: "ASESMEN",
      judul_dokumen: `Asesmen ${jenisAsesmen} ${mapelObj.nama_mapel} - ${labelCakupan}`,
      konten_html: data.result,
    }]);
    await refreshPlanningProgress();
    showToast(`Paket asesmen berhasil disusun (${data.total_soal || "siap pakai"})!`);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Generate Kisi-Kisi, Kartu &amp; Naskah Soal</span>`;
    refreshIcons();
  }
});

async function copyAsesmenExamView() {
  if (!currentAsesmenBundle.examviewTxt) return showToast("Belum ada naskah ExamView.", "error");
  try {
    await navigator.clipboard.writeText(currentAsesmenBundle.examviewTxt);
    showToast("Naskah format ExamView disalin!");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = currentAsesmenBundle.examviewTxt;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    showToast("Naskah format ExamView disalin!");
  }
}

function downloadAsesmenExamViewTxt() {
  if (!currentAsesmenBundle.examviewTxt) return showToast("Belum ada naskah ExamView.", "error");
  const mapelObj = mapelList.find((m) => String(m.id) === String(el("asesmen-mapel-id")?.value));
  const sem = el("asesmen-semester")?.value || "Ganjil";
  const safeName = (mapelObj?.nama_mapel || "Asesmen").replace(/\s+/g, "_");
  downloadTextFile(`Naskah_ExamView_${safeName}_${sem}.txt`, currentAsesmenBundle.examviewTxt);
}

function downloadAsesmenWord() {
  if (!currentAsesmenBundle.fullHtml) return showToast("Belum ada paket asesmen.", "error");
  const tmp = document.createElement("div");
  tmp.innerHTML = currentAsesmenBundle.fullHtml;
  tmp.querySelectorAll(".examview-hidden-raw").forEach((n) => n.remove());
  const mapelObj = mapelList.find((m) => String(m.id) === String(el("asesmen-mapel-id")?.value));
  const safeName = (mapelObj?.nama_mapel || "Asesmen").replace(/\s+/g, "_");
  exportRawHTMLAsWord(tmp.innerHTML, `Asesmen_Lengkap_${safeName}.doc`, false);
}

// =============================================================================
// [LOGIC JURNAL MENGAJAR]
// =============================================================================
function populateJurnalCPDropdown() {
  const sel = el("jurnal-pilih-cp");
  if (!sel) return;
  const opts = allATPList
    .map((tp) => {
      const m = mapelList.find((x) => String(x.id) === String(tp.mapel_id));
      const label = `[${tp.kode_tp || "TP"}] ${m?.nama_mapel || "-"} — ${(tp.topik_materi || tp.tujuan_pembelajaran || "").slice(0, 60)}`;
      return `<option value="${escapeHTML(String(tp.id))}">${escapeHTML(label)}</option>`;
    })
    .join("");
  sel.innerHTML = `<option value="">-- Pilih TP / Materi dari ATP --</option>${opts}`;
}

function applyCPToJurnal() {
  const tpId = el("jurnal-pilih-cp")?.value;
  const tp = allATPList.find((x) => String(x.id) === String(tpId));
  if (!tp) return;
  const m = mapelList.find((x) => String(x.id) === String(tp.mapel_id));
  if (m) {
    el("jurnal-mapel").value = m.nama_mapel || "";
    if (!el("jurnal-kelas").value) el("jurnal-kelas").value = m.kelas || "";
  }
  el("jurnal-materi").value = tp.topik_materi || tp.tujuan_pembelajaran || "";
}

function resetJurnalForm() {
  el("jurnal-form")?.reset();
  if (el("jurnal-id")) el("jurnal-id").value = "";
  if (el("jurnal-tanggal")) el("jurnal-tanggal").value = new Date().toISOString().slice(0, 10);
  setText("form-jurnal-title", "Catat Jurnal Mengajar Baru");
  el("btn-cancel-edit")?.classList.add("hidden");
}

el("jurnal-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!checkSupabaseKeyReady()) return;

  const id = el("jurnal-id").value;
  const payload = {
    user_id: currentUser.id,
    tanggal: el("jurnal-tanggal").value,
    jam_ke: el("jurnal-jam").value.trim(),
    kelas: el("jurnal-kelas").value.trim(),
    mapel: el("jurnal-mapel").value.trim(),
    materi: el("jurnal-materi").value.trim(),
    kehadiran: el("jurnal-kehadiran").value.trim(),
    refleksi: el("jurnal-refleksi").value.trim(),
  };

  // Optional: kompres foto kecil jika dipilih (disimpan hanya jika kolom foto_url tersedia)
  const fotoInput = el("jurnal-foto");
  const fotoFile = fotoInput?.files?.[0];
  let fotoBase64 = null;
  if (fotoFile) {
    try {
      fotoBase64 = await compressImageToDataURL(fotoFile, 640, 0.7);
    } catch {
      fotoBase64 = null;
    }
  }

  try {
    let res;
    if (fotoBase64) {
      res = id
        ? await supabaseClient.from("jurnal_mengajar").update({ ...payload, foto_url: fotoBase64 }).eq("id", id)
        : await supabaseClient.from("jurnal_mengajar").insert([{ ...payload, foto_url: fotoBase64 }]);
      if (res.error) {
        // Retry tanpa foto_url bila kolom belum ada di tabel
        res = id
          ? await supabaseClient.from("jurnal_mengajar").update(payload).eq("id", id)
          : await supabaseClient.from("jurnal_mengajar").insert([payload]);
      }
    } else {
      res = id
        ? await supabaseClient.from("jurnal_mengajar").update(payload).eq("id", id)
        : await supabaseClient.from("jurnal_mengajar").insert([payload]);
    }
    if (res.error) throw res.error;
    resetJurnalForm();
    showToast(id ? "Jurnal diperbarui!" : "Jurnal berhasil disimpan!");
    await reloadAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
});

function renderJurnalTable() {
  const filterBulan = el("filter-bulan")?.value || "";
  const filtered = filterBulan
    ? jurnalList.filter((j) => String(j.tanggal || "").startsWith(filterBulan))
    : jurnalList;

  setText("print-periode", filterBulan || "Semua Data");
  setText("print-nama-guru", profilSekolah?.nama_guru || currentUser?.user_metadata?.nama_lengkap || "-");
  setText("print-ttd-guru", profilSekolah?.nama_guru || "( ........................ )");
  setText("print-ttd-kepsek", profilSekolah?.kepala_sekolah || "( ........................ )");
  setHTML("print-kop-area", buildKopHTML());

  if (!filtered.length) {
    setHTML(
      "jurnal-tbody",
      `<tr><td colspan="9" class="py-8 text-center text-slate-400">Belum ada catatan jurnal untuk periode ini.</td></tr>`
    );
    return;
  }

  setHTML(
    "jurnal-tbody",
    filtered
      .map(
        (j, i) => `
        <tr>
          <td class="py-2.5 px-2 text-center">${i + 1}</td>
          <td class="py-2.5 px-2 whitespace-nowrap">${escapeHTML(j.tanggal || "-")}</td>
          <td class="py-2.5 px-2 whitespace-nowrap">${escapeHTML(j.jam_ke || "-")}</td>
          <td class="py-2.5 px-2">${escapeHTML(j.kelas || "-")}</td>
          <td class="py-2.5 px-2 font-medium text-slate-800">${escapeHTML(j.mapel || "-")}</td>
          <td class="py-2.5 px-2">${escapeHTML(j.materi || "-")}</td>
          <td class="py-2.5 px-2">${escapeHTML(j.kehadiran || "-")}</td>
          <td class="py-2.5 px-2 text-slate-500">${escapeHTML(j.refleksi || "-")}</td>
          <td class="py-2.5 px-2 text-center whitespace-nowrap no-print">
            <button type="button" onclick="editJurnal('${escapeHTML(String(j.id))}')" class="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-semibold mr-1">Edit</button>
            <button type="button" onclick="deleteJurnal('${escapeHTML(String(j.id))}')" class="px-2 py-1 rounded bg-red-50 hover:bg-red-100 text-red-600 text-[10px] font-semibold">Hapus</button>
          </td>
        </tr>`
      )
      .join("")
  );
}

function editJurnal(id) {
  const j = jurnalList.find((x) => String(x.id) === String(id));
  if (!j) return;
  el("jurnal-id").value = j.id;
  el("jurnal-tanggal").value = j.tanggal || "";
  el("jurnal-jam").value = j.jam_ke || "";
  el("jurnal-kelas").value = j.kelas || "";
  el("jurnal-mapel").value = j.mapel || "";
  el("jurnal-materi").value = j.materi || "";
  el("jurnal-kehadiran").value = j.kehadiran || "";
  el("jurnal-refleksi").value = j.refleksi || "";
  setText("form-jurnal-title", "Edit Jurnal Mengajar");
  el("btn-cancel-edit")?.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function deleteJurnal(id) {
  if (!confirm("Hapus catatan jurnal ini?")) return;
  try {
    const { error } = await supabaseClient.from("jurnal_mengajar").delete().eq("id", id);
    if (error) throw error;
    showToast("Jurnal dihapus.");
    await reloadAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function exportJurnalCSV() {
  const filterBulan = el("filter-bulan")?.value || "";
  const data = filterBulan ? jurnalList.filter((j) => String(j.tanggal || "").startsWith(filterBulan)) : jurnalList;
  if (!data.length) return showToast("Tidak ada data jurnal untuk diekspor.", "warning");
  const header = ["No", "Tanggal", "Jam Ke", "Kelas", "Mata Pelajaran", "Materi", "Kehadiran", "Refleksi"];
  const rows = data.map((j, i) => [
    i + 1, j.tanggal, j.jam_ke, j.kelas, j.mapel, j.materi, j.kehadiran, j.refleksi,
  ].map(csvEscape).join(","));
  downloadTextFile(`Jurnal_Mengajar_${filterBulan || "Semua"}.csv`, [header.join(","), ...rows].join("\n"), "text/csv;charset=utf-8");
}

function printLaporanPDF() {
  window.print();
}

// =============================================================================
// [LOGIC ABSENSI & NILAI SISWA]
// =============================================================================
function populateSiswaDropdowns() {
  const classes = [...new Set(siswaList.map((s) => s.kelas).filter(Boolean))].sort();
  const selKelas = el("absensi-filter-kelas");
  if (selKelas) {
    const prev = selKelas.value;
    selKelas.innerHTML = `<option value="">Semua Kelas</option>` + classes.map((c) => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join("");
    if (prev) selKelas.value = prev;
  }

  const selSiswa = el("nilai-siswa-id");
  if (selSiswa) {
    selSiswa.innerHTML =
      `<option value="">-- Pilih Siswa --</option>` +
      siswaList.map((s) => `<option value="${escapeHTML(String(s.id))}">${escapeHTML(s.nama)} (${escapeHTML(s.kelas || "-")})</option>`).join("");
  }
}

el("siswa-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser?.id,
    nama: el("siswa-nama").value.trim(),
    nis: el("siswa-nis").value.trim(),
    kelas: el("siswa-kelas").value.trim(),
  };
  try {
    const { error } = await supabaseClient.from("data_siswa").insert([payload]);
    if (error) throw error;
    el("siswa-form").reset();
    showToast("Siswa ditambahkan!");
    await reloadAllData();
  } catch {
    siswaList.push({ ...payload, id: `local_${Date.now()}` });
    writeLocalStore("data_siswa", siswaList);
    el("siswa-form").reset();
    populateSiswaDropdowns();
    renderAbsensiTable();
    showToast("Siswa disimpan lokal di browser.", "warning");
  }
});

async function deleteSiswa(id) {
  if (!confirm("Hapus data siswa ini?")) return;
  try {
    if (!String(id).startsWith("local_")) {
      const { error } = await supabaseClient.from("data_siswa").delete().eq("id", id);
      if (error) throw error;
    }
    siswaList = siswaList.filter((s) => String(s.id) !== String(id));
    writeLocalStore("data_siswa", siswaList);
    populateSiswaDropdowns();
    renderAbsensiTable();
    showToast("Siswa dihapus.");
  } catch (err) {
    showToast(err.message, "error");
  }
}

function renderAbsensiTable() {
  const tgl = el("absensi-tanggal")?.value || new Date().toISOString().slice(0, 10);
  const kelasFilter = el("absensi-filter-kelas")?.value || "";
  const list = kelasFilter ? siswaList.filter((s) => s.kelas === kelasFilter) : siswaList;

  if (!list.length) {
    setHTML("absensi-tbody", `<tr><td colspan="5" class="py-6 text-center text-slate-400">Belum ada data siswa.</td></tr>`);
    return;
  }

  setHTML(
    "absensi-tbody",
    list
      .map((s, i) => {
        const rec = absensiList.find((a) => String(a.siswa_id) === String(s.id) && a.tanggal === tgl);
        const st = rec?.status || "H";
        const btnCls = (code) =>
          st === code
            ? code === "H"
              ? "bg-emerald-600 text-white"
              : code === "S"
              ? "bg-amber-500 text-white"
              : code === "I"
              ? "bg-blue-600 text-white"
              : "bg-red-600 text-white"
            : "bg-slate-100 text-slate-600 hover:bg-slate-200";
        return `
          <tr>
            <td class="py-2 px-2">${i + 1}</td>
            <td class="py-2 px-2 font-medium text-slate-800">${escapeHTML(s.nama)}</td>
            <td class="py-2 px-2 text-slate-500">${escapeHTML(s.kelas || "-")}</td>
            <td class="py-2 px-2 text-center whitespace-nowrap">
              ${["H", "S", "I", "A"].map((c) => `<button type="button" onclick="setAbsensiStatus('${escapeHTML(String(s.id))}', '${tgl}', '${c}')" class="w-7 h-7 rounded-md text-[11px] font-bold mx-0.5 ${btnCls(c)}">${c}</button>`).join("")}
            </td>
            <td class="py-2 px-2 text-center">
              <button type="button" onclick="deleteSiswa('${escapeHTML(String(s.id))}')" class="text-red-500 hover:underline text-[10px] font-semibold">Hapus</button>
            </td>
          </tr>`;
      })
      .join("")
  );
}

async function setAbsensiStatus(siswaId, tanggal, status) {
  const existing = absensiList.find((a) => String(a.siswa_id) === String(siswaId) && a.tanggal === tanggal);
  try {
    if (existing && !String(existing.id).startsWith("local_")) {
      const { error } = await supabaseClient.from("absensi_siswa").update({ status }).eq("id", existing.id);
      if (error) throw error;
      existing.status = status;
    } else if (!existing) {
      const { data, error } = await supabaseClient
        .from("absensi_siswa")
        .insert([{ user_id: currentUser.id, siswa_id: siswaId, tanggal, status }])
        .select()
        .single();
      if (error) throw error;
      absensiList.push(data);
    }
  } catch {
    if (existing) existing.status = status;
    else absensiList.push({ id: `local_${Date.now()}`, siswa_id: siswaId, tanggal, status });
    writeLocalStore("absensi_siswa", absensiList);
  }
  renderAbsensiTable();
}

function exportAbsensiCSV() {
  if (!absensiList.length) return showToast("Belum ada data absensi.", "warning");
  const header = ["Tanggal", "Siswa", "Kelas", "Status"];
  const rows = absensiList.map((a) => {
    const s = siswaList.find((x) => String(x.id) === String(a.siswa_id));
    return [a.tanggal, s?.nama || "-", s?.kelas || "-", a.status].map(csvEscape).join(",");
  });
  downloadTextFile("Rekap_Absensi_Siswa.csv", [header.join(","), ...rows].join("\n"), "text/csv;charset=utf-8");
}

el("nilai-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    user_id: currentUser?.id,
    siswa_id: el("nilai-siswa-id").value,
    mapel: el("nilai-mapel").value.trim(),
    jenis_penilaian: el("nilai-jenis").value.trim(),
    nilai: Number(el("nilai-skor").value) || 0,
  };
  try {
    const { data, error } = await supabaseClient.from("nilai_siswa").insert([payload]).select().single();
    if (error) throw error;
    nilaiList.unshift(data);
    showToast("Nilai disimpan!");
  } catch {
    nilaiList.unshift({ ...payload, id: `local_${Date.now()}` });
    writeLocalStore("nilai_siswa", nilaiList);
    showToast("Nilai disimpan lokal di browser.", "warning");
  }
  el("nilai-form").reset();
  renderNilaiTable();
});

function renderNilaiTable() {
  if (!nilaiList.length) {
    setHTML("nilai-tbody", `<tr><td colspan="8" class="py-6 text-center text-slate-400">Belum ada data nilai.</td></tr>`);
    return;
  }
  setHTML(
    "nilai-tbody",
    nilaiList
      .map((n, i) => {
        const s = siswaList.find((x) => String(x.id) === String(n.siswa_id));
        const tuntas = Number(n.nilai) >= 75;
        return `
          <tr>
            <td class="py-2 px-2">${i + 1}</td>
            <td class="py-2 px-2 font-medium text-slate-800">${escapeHTML(s?.nama || "-")}</td>
            <td class="py-2 px-2 text-slate-500">${escapeHTML(s?.kelas || "-")}</td>
            <td class="py-2 px-2">${escapeHTML(n.mapel || "-")}</td>
            <td class="py-2 px-2">${escapeHTML(n.jenis_penilaian || "-")}</td>
            <td class="py-2 px-2 text-center font-bold ${tuntas ? "text-emerald-700" : "text-red-600"}">${escapeHTML(n.nilai)}</td>
            <td class="py-2 px-2 text-center"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${tuntas ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}">${tuntas ? "Tuntas" : "Remedial"}</span></td>
            <td class="py-2 px-2 text-center"><button type="button" onclick="deleteNilai('${escapeHTML(String(n.id))}')" class="text-red-500 hover:underline text-[10px] font-semibold">Hapus</button></td>
          </tr>`;
      })
      .join("")
  );
}

async function deleteNilai(id) {
  if (!confirm("Hapus nilai ini?")) return;
  try {
    if (!String(id).startsWith("local_")) await supabaseClient.from("nilai_siswa").delete().eq("id", id);
  } catch {}
  nilaiList = nilaiList.filter((n) => String(n.id) !== String(id));
  writeLocalStore("nilai_siswa", nilaiList);
  renderNilaiTable();
}

function exportNilaiCSV() {
  if (!nilaiList.length) return showToast("Belum ada data nilai.", "warning");
  const header = ["Siswa", "Kelas", "Mapel", "Jenis", "Nilai", "Status"];
  const rows = nilaiList.map((n) => {
    const s = siswaList.find((x) => String(x.id) === String(n.siswa_id));
    return [s?.nama || "-", s?.kelas || "-", n.mapel, n.jenis_penilaian, n.nilai, Number(n.nilai) >= 75 ? "Tuntas" : "Remedial"].map(csvEscape).join(",");
  });
  downloadTextFile("Rekap_Nilai_Siswa.csv", [header.join(","), ...rows].join("\n"), "text/csv;charset=utf-8");
}

// =============================================================================
// [LOGIC ARSIP DOKUMEN]
// =============================================================================
function renderArsipList() {
  const jenisFilter = el("arsip-filter-jenis")?.value || "";
  const list = jenisFilter ? dokumenList.filter((d) => d.jenis_dokumen === jenisFilter) : dokumenList;
  if (!list.length) {
    setHTML("arsip-list", `<div class="col-span-full py-10 text-center text-xs text-slate-400">Belum ada dokumen tersimpan untuk filter ini.</div>`);
    return;
  }

  setHTML(
    "arsip-list",
    list
      .map(
        (d) => `
        <div class="border border-slate-200 rounded-xl p-4 bg-slate-50/50 flex flex-col justify-between gap-3">
          <div>
            <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">${escapeHTML(d.jenis_dokumen)}</span>
            <h4 class="text-xs font-bold text-slate-900 mt-1.5">${escapeHTML(d.judul_dokumen || "Dokumen")}</h4>
            <p class="text-[10px] text-slate-500 mt-0.5">${escapeHTML(getNamaMapelById(d.mapel_id))} • ${d.created_at ? new Date(d.created_at).toLocaleDateString("id-ID") : "-"}</p>
          </div>
          <div class="flex gap-2">
            <button type="button" onclick="openModalArsip('${escapeHTML(String(d.id))}')" class="flex-1 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-[11px] font-semibold">Lihat</button>
            <button type="button" onclick="deleteArsipDokumen('${escapeHTML(String(d.id))}')" class="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-[11px] font-semibold">Hapus</button>
          </div>
        </div>`
      )
      .join("")
  );
}

function openModalArsip(id) {
  const doc = dokumenList.find((d) => String(d.id) === String(id));
  if (!doc) return;
  setText("modal-arsip-title", doc.judul_dokumen || "Pratinjau Dokumen");
  const tmp = document.createElement("div");
  tmp.innerHTML = doc.konten_html || "";
  tmp.querySelectorAll(".examview-hidden-raw").forEach((n) => n.remove());
  setHTML("modal-arsip-body", tmp.innerHTML);
  el("modal-arsip")?.classList.remove("hidden");
  refreshIcons();
}

function closeModalArsip() {
  el("modal-arsip")?.classList.add("hidden");
}

async function deleteArsipDokumen(id) {
  if (!confirm("Hapus dokumen arsip ini?")) return;
  try {
    const { error } = await supabaseClient.from("dokumen_perangkat").delete().eq("id", id);
    if (error) throw error;
    await refreshPlanningProgress();
    showToast("Dokumen dihapus.");
  } catch (err) {
    showToast(err.message, "error");
  }
}

// =============================================================================
// [LOGIC PROFIL SEKOLAH & KOP SURAT GAMBAR]
// =============================================================================
function hydrateProfilForm() {
  if (el("profil-nama-sekolah")) el("profil-nama-sekolah").value = profilSekolah?.nama_sekolah || "";
  if (el("profil-nama-guru")) el("profil-nama-guru").value = profilSekolah?.nama_guru || currentUser?.user_metadata?.nama_lengkap || "";
  if (el("profil-nip-guru")) el("profil-nip-guru").value = profilSekolah?.nip_guru || "";
  if (el("profil-kepsek")) el("profil-kepsek").value = profilSekolah?.kepala_sekolah || "";
  if (el("profil-nip-kepsek")) el("profil-nip-kepsek").value = profilSekolah?.nip_kepsek || "";
  if (el("profil-waka")) el("profil-waka").value = profilSekolah?.waka_kurikulum || "";
  if (el("profil-nip-waka")) el("profil-nip-waka").value = profilSekolah?.nip_waka || "";
  if (el("profil-kota")) el("profil-kota").value = profilSekolah?.kota || "";
  if (el("profil-alamat")) el("profil-alamat").value = profilSekolah?.alamat || "";

  setText("sidebar-school-name", profilSekolah?.nama_sekolah || "Portal Kang-Guru");
  renderKopPreview();
}

function renderKopPreview() {
  const box = el("kop-preview-box");
  if (!box) return;
  if (kopSuratBase64) {
    box.innerHTML = `<img src="${kopSuratBase64}" alt="Kop Surat" class="max-h-36 mx-auto rounded" />`;
  } else {
    box.textContent = "Belum ada gambar kop surat";
  }
}

function compressImageToDataURL(file, maxWidth = 1000, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function handleUploadKopSurat(inputEl) {
  const file = inputEl?.files?.[0];
  if (!file) return;
  try {
    kopSuratBase64 = await compressImageToDataURL(file, 1000, 0.82);
    renderKopPreview();
    showToast("Gambar kop surat siap. Klik Simpan Profil & Kop Surat.");
  } catch {
    showToast("Gagal memproses gambar kop surat.", "error");
  }
}

function hapusKopSurat() {
  kopSuratBase64 = "";
  renderKopPreview();
  showToast("Gambar kop dikosongkan. Klik Simpan Profil untuk menerapkan.", "info");
}

el("profil-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!checkSupabaseKeyReady()) return;

  const payload = {
    user_id: currentUser.id,
    nama_sekolah: el("profil-nama-sekolah").value.trim(),
    nama_guru: el("profil-nama-guru").value.trim(),
    nip_guru: el("profil-nip-guru").value.trim(),
    kepala_sekolah: el("profil-kepsek").value.trim(),
    nip_kepsek: el("profil-nip-kepsek").value.trim(),
    waka_kurikulum: el("profil-waka").value.trim(),
    nip_waka: el("profil-nip-waka").value.trim(),
    kota: el("profil-kota").value.trim(),
    alamat: el("profil-alamat").value.trim(),
    kop_gambar: kopSuratBase64 || null,
  };

  try {
    let res;
    if (profilSekolah?.id) {
      res = await supabaseClient.from("profil_sekolah").update(payload).eq("id", profilSekolah.id).select().single();
    } else {
      res = await supabaseClient.from("profil_sekolah").insert([payload]).select().single();
    }
    if (res.error) throw res.error;
    profilSekolah = res.data;
    setText("sidebar-school-name", profilSekolah?.nama_sekolah || "Portal Kang-Guru");
    showToast("Profil sekolah & kop surat disimpan!");
  } catch (err) {
    showToast(err.message, "error");
  }
});

// =============================================================================
// [HELPER KOP, TANDA TANGAN & EXPORT WORD (.DOC)]
// =============================================================================
function buildKopHTML() {
  if (kopSuratBase64) {
    return `<div style="margin-bottom:10px;text-align:center;"><img src="${kopSuratBase64}" style="width:100%;max-height:130px;object-fit:contain;" /></div>`;
  }
  if (profilSekolah?.nama_sekolah) {
    return `<div style="text-align:center;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:10px;">
      <strong style="font-size:13pt;text-transform:uppercase;">${escapeHTML(profilSekolah.nama_sekolah)}</strong>
      ${profilSekolah.alamat ? `<div style="font-size:9pt;">${escapeHTML(profilSekolah.alamat)}</div>` : ""}
    </div>`;
  }
  return "";
}

function buildSignatureHTML() {
  const kota = profilSekolah?.kota || "............";
  const tgl = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  return `
    <table style="width:100%;border:none;border-collapse:collapse;margin-top:24px;font-size:10pt;">
      <tr>
        <td style="border:none;width:50%;text-align:center;vertical-align:top;">
          Mengetahui,<br>Kepala ${escapeHTML(profilSekolah?.nama_sekolah || "Sekolah")}<br><br><br><br>
          <strong style="text-decoration:underline;">${escapeHTML(profilSekolah?.kepala_sekolah || "............................")}</strong><br>
          NIP. ${escapeHTML(profilSekolah?.nip_kepsek || "............................")}
        </td>
        <td style="border:none;width:50%;text-align:center;vertical-align:top;">
          ${escapeHTML(kota)}, ${escapeHTML(tgl)}<br>Guru Mata Pelajaran<br><br><br><br>
          <strong style="text-decoration:underline;">${escapeHTML(profilSekolah?.nama_guru || currentUser?.user_metadata?.nama_lengkap || "............................")}</strong><br>
          NIP. ${escapeHTML(profilSekolah?.nip_guru || "............................")}
        </td>
      </tr>
    </table>`;
}

function exportRawHTMLAsWord(innerHtml, filename = "Dokumen.doc", landscape = false) {
  const pageRule = landscape
    ? "@page { size: A4 landscape; margin: 1.2cm; }"
    : "@page { size: A4 portrait; margin: 1.5cm; }";
  const fullHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><style>
      ${pageRule}
      body{font-family:'Times New Roman',serif;font-size:10.5pt;line-height:1.35;color:#000}
      table{width:100%;border-collapse:collapse;margin:8px 0}
      th,td{border:1px solid #000;padding:4px 6px;vertical-align:top;font-size:9pt}
      th{background:#e2e8f0;font-weight:bold}
    </style></head>
    <body>${buildKopHTML()}${innerHtml}${buildSignatureHTML()}</body></html>`;
  downloadTextFile(filename, "\ufeff" + fullHtml, "application/msword");
}

function downloadWordFromElement(containerId, filename = "Dokumen.doc", landscape = false) {
  const node = el(containerId);
  if (!node) return showToast("Elemen dokumen tidak ditemukan.", "error");
  const clone = node.cloneNode(true);
  clone.querySelectorAll(".examview-hidden-raw, .no-print").forEach((n) => n.remove());
  exportRawHTMLAsWord(clone.innerHTML, filename, landscape);
}

// =============================================================================
// [BOOTSTRAP SAAT HALAMAN DIMUAT]
// =============================================================================
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeModalMapel();
    closeModalATP();
    closeModalArsip();
    toggleMobileSidebar(false);
  }
});

document.addEventListener("DOMContentLoaded", async () => {
  refreshIcons();
  renderPengaturanMingguBulan();
  renderChecklistKesiapanLK();

  if (!supabaseClient) return;
  if (SUPABASE_ANON_KEY.includes("TEMPEL_PUBLISHABLE_KEY")) {
    showToast("Buka app.js baris ke-11 & tempel SUPABASE_ANON_KEY Anda sebelum login.", "warning");
    return;
  }

  try {
    const { data } = await supabaseClient.auth.getSession();
    if (data?.session?.user) {
      await onUserSignedIn(data.session.user);
    }
  } catch (err) {
    console.warn("Session check:", err.message);
  }
});
